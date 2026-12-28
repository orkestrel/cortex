import { createConversation } from '@orkestrel/agent'
import {
	buildPrefixMessages,
	checkAdapterRank,
	computePrefixDigest,
	evictHistoryBlocks,
	isCortexError,
	normalizeNumberToken,
	normalizeUnit,
	parseNumericValue,
	scanOperandCensus,
	scanThoughtChannel,
	sortRecollectionEntries,
} from '@src/core'
import { describe, expect, it } from 'vitest'
import { captureSyncError } from '../../setup.js'

describe('core helpers', () => {
	it('normalizes units and numeric literals without cross-unit conversion', () => {
		expect(normalizeUnit('meters')).toBe('m')
		expect(normalizeUnit('kPa')).toBe('kPa')
		expect(normalizeUnit('unknown-unit')).toBeUndefined()
		expect(normalizeNumberToken('2,050.0')).toBe('2050')
		expect(parseNumericValue('1,250.5')).toBe(1250.5)
		expect(parseNumericValue('about 12')).toBeUndefined()
	})

	it('enforces solo adapter rank limit 16', () => {
		expect(() => checkAdapterRank(8)).not.toThrow()
		expect(() => checkAdapterRank(16)).not.toThrow()
		expect(() =>
			checkAdapterRank({ name: 'ok', digest: 'd', rank: 16, bytes: 1, base: 'b' }),
		).not.toThrow()
		for (const bad of [0, -1, 17, 32, 8.5]) {
			expect(() => checkAdapterRank(bad)).toThrow(/exceeds solo limit/u)
		}
		const captured = captureSyncError(() =>
			checkAdapterRank({ name: 'oversize', digest: 'd', rank: 32, bytes: 1, base: 'b' }),
		)
		expect(isCortexError(captured)).toBe(true)
		expect(captured).toMatchObject({ code: 'RANK' })
	})

	it('checks multiset operand census including fake-100, duplicate, and dead inputs', () => {
		const fake100 = scanOperandCensus('40 out of 50 checks passed.', {
			kind: 'math',
			in: { a: '40', b: '50', h: '100' },
			skip: [],
			miss: [],
			steps: [
				['r', 'divide', 'a', 'b'],
				['p', 'multiply', 'r', 'h'],
			],
			out: 'p',
		})
		expect(fake100.passed).toBe(false)
		expect(fake100.ungrounded.length).toBeGreaterThan(0)

		const dup = scanOperandCensus('Pool 10 holds 1000 and 10 credits.', {
			kind: 'math',
			in: { pool: '1000' },
			skip: ['10'],
			miss: [],
			out: 'pool',
		})
		expect(dup.passed).toBe(false)
		expect(dup.absent).toContain('10')

		const dead = scanOperandCensus('Pool holds 1000 and 200 and 50.', {
			kind: 'math',
			in: { a: '1000', b: '200', unused: '50' },
			skip: [],
			miss: [],
			steps: [['t1', 'subtract', 'a', 'b']],
			out: 't1',
		})
		expect(dead.passed).toBe(false)
		expect(dead.unused).toContain('unused')
	})

	it('blocks inline math, novel numbers, percent leaks, loops, and miss answers in thought text', () => {
		const prompt = 'A facility stores 244 units and 126 units across 10 shifts.'
		expect(
			scanThoughtChannel(
				prompt,
				'<think>\nkind: math\nin: 244; 126; 10\nwhole: add(a, b)\n</think>',
			).passed,
		).toBe(true)
		expect(scanThoughtChannel(prompt, '244 + 126').passed).toBe(false)
		expect(scanThoughtChannel(prompt, 'result = 370').passed).toBe(false)
		expect(scanThoughtChannel(prompt, 'intermediate 370').passed).toBe(false)
		expect(scanThoughtChannel(prompt, 'coverage 80%').passed).toBe(false)
		expect(scanThoughtChannel(prompt, 'whole: add(244, 126)').passed).toBe(false)
		expect(
			scanThoughtChannel(
				'one two three four five six seven eight nine ten eleven twelve '.repeat(4),
				'one two three four five six seven eight nine ten eleven twelve '.repeat(4),
			).passed,
		).toBe(false)
		expect(
			scanThoughtChannel(prompt, 'remaining is 120', {
				kind: 'math',
				in: { a: '244' },
				skip: ['126', '10'],
				miss: ['reserve'],
			}).passed,
		).toBe(false)
	})

	it('sorts recollections by provenance, pins messages[0], and evicts history in blocks', () => {
		const sorted = sortRecollectionEntries([
			{ name: 'inferred:z', content: 'z' },
			{ name: 'asserted:b', content: 'b' },
			{ name: 'verified:a', content: 'a' },
			{ name: 'asserted:a', content: 'a' },
		])
		expect(sorted.map((entry) => entry.name)).toStrictEqual([
			'verified:a',
			'asserted:a',
			'asserted:b',
			'inferred:z',
		])

		const conversation = createConversation({ id: 'conv-1' })
		const m1 = conversation.add({ role: 'user', content: 'word '.repeat(200) })
		const m2 = conversation.add({ role: 'assistant', content: 'reply '.repeat(200) })
		const m3 = conversation.add({ role: 'user', content: 'latest question' })
		const built = buildPrefixMessages(
			{
				conversation,
				system: 'Stay grounded.',
				messages: [m1, m2, m3],
				recollection: { entries: sorted },
			},
			{ limit: 1000, recall: 256, block: 128 },
		)
		expect(built.messages[0]).toStrictEqual({
			id: 'conv-1:system',
			role: 'system',
			content: 'Stay grounded.',
		})
		expect(built.state.digest).toBe(computePrefixDigest('Stay grounded.'))
		const recallIndex = built.messages.findIndex((msg) => msg.id === 'conv-1:recollections')
		expect(recallIndex).toBeGreaterThan(0)
		expect(recallIndex).toBe(built.messages.length - 2)
		expect(built.messages[built.messages.length - 1]?.content).toBe('latest question')

		const evicted = evictHistoryBlocks([m1, m2], 60, 128)
		expect(evicted.evicted).toBeGreaterThan(0)
		expect(evicted.kept.length).toBeLessThan(2)

		expect(() =>
			buildPrefixMessages({ conversation, system: 'x'.repeat(2000), messages: [] }, { limit: 10 }),
		).toThrow(/exceeds limit/u)
	})
})
