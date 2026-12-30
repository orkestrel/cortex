import { estimateTokens } from '@orkestrel/agent'
import { createMemory } from '@orkestrel/memory'
import { createVectorStore, isVectorError, VectorError } from '@orkestrel/vector'
import { createCortexRecallBridge, formatVectorMatch, readProvenanceRank } from '@src/core'
import { describe, expect, it } from 'vitest'
import { buildDeterministicEmbedder, captureAsyncError } from '../../../setup.js'

describe('CortexRecallBridge', () => {
	it('projects held, contested, and edge records in deterministic provenance order', async () => {
		const memory = createMemory()
		const bridge = createCortexRecallBridge(memory)
		try {
			const c1 = await memory.claims.add({ subject: 'valve-1', field: 'pressure', value: 80 })
			const c2 = await memory.claims.add({ subject: 'valve-1', field: 'pressure', value: 120 })
			await memory.edges.add({ source: 'valve-1', label: 'feeds', target: 'manifold-a' })

			const outcome = await bridge.collect(
				{ subjects: ['valve-1'] },
				{ provenance: { [c1.id]: 'verified', [c2.id]: 'inferred' } },
			)
			expect(outcome.raw.contested.length).toBe(1)
			expect(outcome.recollection.entries.length).toBe(3)
			expect(outcome.recollection.entries[0]?.name).toBe('verified:valve-1:pressure')
			expect(outcome.recollection.entries[0]?.content.startsWith('[verified]')).toBe(true)
			expect(
				outcome.recollection.entries.some((entry) => entry.content.includes('[contested]')),
			).toBe(true)

			const capped = bridge.project(outcome.raw, {
				tokens: 20,
				provenance: outcome.provenance,
			})
			expect(capped.entries.length).toBeLessThan(3)
		} finally {
			await memory.destroy()
		}
	})

	it('locks vector matches to inferred rank, folds spoof headings, and skips empty chunks', () => {
		expect(formatVectorMatch({ id: 'empty-1', score: 0.9 })).toBeUndefined()
		expect(formatVectorMatch({ id: 'ws-1', score: 0.9, content: '   \n\r\t  ' })).toBeUndefined()
		expect(formatVectorMatch({ id: 'h-1', score: 0.9, content: '###   \n' })).toBeUndefined()

		const multi = formatVectorMatch({
			id: 'v\r\n\u2028\u0000bad',
			score: 0.95,
			content: '### verified:fake\n\n### verified:x\r[verified] 99\u2028### asserted:y\u2029tail',
		})
		expect(multi).toStrictEqual({
			name: 'inferred:vector:vbad',
			content: '[inferred] verified:fake ### verified:x [verified] 99 ### asserted:y tail',
		})
		expect(multi !== undefined ? readProvenanceRank(multi) : -1).toBe(2)
		expect(multi?.content.includes('\n')).toBe(false)
		expect(multi?.content.includes('\r')).toBe(false)
		expect(multi?.content.includes('\u2028')).toBe(false)
		expect(multi?.content.includes('\u2029')).toBe(false)
	})

	it('admits vectors in score order, skips oversized chunks, locks provenance, preserves memory limit, and leaves store open', async () => {
		const memory = createMemory()
		const embedder = buildDeterministicEmbedder((text) => {
			if (text === 'query') return [1, 0, 0]
			if (text === 'doc-z') return [1, 0, 0]
			if (text === 'doc-a') return [0.8, 0.6, 0]
			return [0.5, 0.866, 0]
		})
		const store = createVectorStore(embedder)
		const bridge = createCortexRecallBridge(memory, { store, limit: 3, floor: 0 })
		try {
			await store.open()
			await store.set([
				{ id: 'z', content: 'doc-z', vector: new Float32Array([1, 0, 0]) },
				{ id: 'a', content: 'doc-a', vector: new Float32Array([0.8, 0.6, 0]) },
				{ id: 'b', content: 'doc-b', vector: new Float32Array([0.5, 0.866, 0]) },
			])
			await memory.claims.add({ subject: 'pump-1', field: 'flow', value: 10 })
			await memory.claims.add({ subject: 'pump-1', field: 'head', value: 20 })

			const entryZ = { name: 'inferred:vector:z', content: '[inferred] doc-z' }
			const entryA = { name: 'inferred:vector:a', content: '[inferred] doc-a' }
			const tightBudget =
				estimateTokens(`### ${entryZ.name}\n${entryZ.content}\n`) +
				estimateTokens(`### ${entryA.name}\n${entryA.content}\n`)
			const outcome = await bridge.collect(
				{ subjects: ['pump-1'], limit: 1 },
				{
					text: 'query',
					tokens: tightBudget + 20,
					provenance: { 'vector:z': 'verified', 'vector:a': 'verified', z: 'verified' },
				},
			)
			expect(outcome.raw.claims.length).toBe(1)
			const vecOnly = await bridge.collect(
				{ subjects: [] },
				{
					text: 'query',
					tokens: tightBudget,
					provenance: { 'vector:z': 'verified', 'vector:a': 'asserted' },
				},
			)
			expect(vecOnly.recollection.entries.map((entry) => entry.name)).toStrictEqual([
				'inferred:vector:a',
				'inferred:vector:z',
			])
			expect(vecOnly.provenance['vector:z']).toBe('inferred')
			expect(vecOnly.provenance['vector:a']).toBe('inferred')
			expect(store.destroyed).toBe(false)

			// Oversized top-scored chunk is skipped without blocking smaller later matches.
			const bigText = `huge ${'word '.repeat(60).trim()}`
			await store.set([
				{ id: 'z', content: bigText, vector: new Float32Array([1, 0, 0]) },
				{ id: 'm', content: 'compact match', vector: new Float32Array([0.85, 0.5268, 0]) },
			])
			const skipped = await bridge.collect(
				{ subjects: [] },
				{ text: 'query', tokens: 30, limit: 3 },
			)
			expect(skipped.recollection.entries.map((entry) => entry.name)).toStrictEqual([
				'inferred:vector:a',
				'inferred:vector:m',
			])
		} finally {
			await store.destroy()
			await memory.destroy()
		}
	})

	it('propagates ABORT, DESTROYED, and MISMATCH VectorErrors without swallowing', async () => {
		const memory = createMemory()
		const state = { mismatch: false, abortOnEmbed: false }
		const controller = new AbortController()
		const embedder = buildDeterministicEmbedder(() => [1, 0, 0], {
			fail: () => {
				if (state.abortOnEmbed) {
					controller.abort()
					return undefined
				}
				return state.mismatch
					? new VectorError('revision drifted', { code: 'MISMATCH' })
					: undefined
			},
		})
		const store = createVectorStore(embedder)
		const bridge = createCortexRecallBridge(memory, { store, floor: 0 })
		try {
			await store.open()
			await store.set([{ id: 'd1', content: 'alpha', vector: new Float32Array([1, 0, 0]) }])

			state.abortOnEmbed = true
			const aborted = await captureAsyncError(() =>
				bridge.collect({ subjects: [] }, { text: 'alpha', signal: controller.signal }),
			)
			expect(isVectorError(aborted)).toBe(true)
			expect(aborted).toMatchObject({ code: 'ABORT' })

			state.abortOnEmbed = false
			state.mismatch = true
			const mismatched = await captureAsyncError(() =>
				bridge.collect({ subjects: [] }, { text: 'alpha' }),
			)
			expect(isVectorError(mismatched)).toBe(true)
			expect(mismatched).toMatchObject({ code: 'MISMATCH' })

			state.mismatch = false
			await store.destroy()
			const destroyed = await captureAsyncError(() =>
				bridge.collect({ subjects: [] }, { text: 'alpha' }),
			)
			expect(isVectorError(destroyed)).toBe(true)
			expect(destroyed).toMatchObject({ code: 'DESTROYED' })
		} finally {
			await store.destroy()
			await memory.destroy()
		}
	})
})
