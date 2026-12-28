import { createConversation } from '@orkestrel/agent'
import type { Message } from '@orkestrel/agent'
import { createBudget, createTokenBudget } from '@orkestrel/budget'
import { createMemory } from '@orkestrel/memory'
import type { Draft } from '@orkestrel/probe'
import { CORTEX_STAGES, createCortex, createCortexResidency, isCortexError } from '@src/core'
import { describe, expect, it } from 'vitest'
import {
	buildTestJudge,
	buildTestProbe,
	buildTestProvider,
	captureAsyncError,
	collectTurnStream,
} from '../../../setup.js'

describe('Cortex', () => {
	it('runs all eight stages in order, preserves pinned messages[0], and files episodes', async () => {
		const memory = createMemory()
		const seen: Array<readonly Message[]> = []
		const provider = buildTestProvider(['Hello from cortex.'], seen)
		const budget = createTokenBudget({ max: 1000, scope: 'total' })
		const allowance = createTokenBudget({ max: 500, scope: 'completion' })
		const cortex = createCortex({
			id: 'cx-1',
			provider,
			judge: buildTestJudge(),
			memory,
			budget,
			allowance,
		})
		try {
			await memory.claims.add({ subject: 'bay-1', field: 'capacity', value: 400 })
			const conversation = createConversation({ id: 'thread-7' })
			const request = conversation.add({ role: 'user', content: 'Summarize bay-1.' })
			const { events, result } = await collectTurnStream(
				cortex.stream({ conversation, request, system: 'Pin me.', subjects: ['bay-1'] }),
			)
			expect(result.status).toBe('completed')
			expect(result.stages.map((record) => record.stage)).toStrictEqual(CORTEX_STAGES)
			expect(result.prefix.id).toBe('thread-7:system')
			expect(result.filed?.episodes.length).toBe(1)
			expect(seen[0]?.[0]?.id).toBe('thread-7:system')
			expect(events.some((event) => event.phase === 'delta')).toBe(true)
			expect(budget.consumed).toBe(15)
			expect(allowance.consumed).toBeGreaterThan(0)

			await cortex.forget('bay-1')
			await cortex.clear()
		} finally {
			await cortex.destroy()
			await memory.destroy()
		}

		const destroyedError = await captureAsyncError(() => cortex.enter('switch'))
		expect(isCortexError(destroyedError)).toBe(true)
		expect(destroyedError).toMatchObject({ code: 'DESTROYED' })
	})

	it('falls back deterministically to renderAccount when reason read-back fails', async () => {
		const memory = createMemory()
		const seen: Array<readonly Message[]> = []
		const planJson = JSON.stringify({
			intake: 1,
			contract: 'orkestrel.reason-plan/v1',
			value: {
				kind: 'math',
				in: { a: '10', b: '5' },
				skip: [],
				miss: [],
				steps: [['sum', 'add', 'a', 'b']],
				out: 'sum',
			},
		})
		const provider = buildTestProvider([planJson], seen)
		const cortex = createCortex({ provider, memory, strict: false })
		try {
			const conversation = createConversation({ id: 'thread-math' })
			const request = conversation.add({ role: 'user', content: 'Add 10 and 5.' })
			const result = await cortex.generate({
				conversation,
				request,
				system: 'Return JSON.',
			})
			expect(result.dispatch?.contract).toBe('reason')
			expect(result.readback?.passed).toBe(false)
			expect(result.content).toContain('15')
			expect(result.content).not.toContain('"intake"')
		} finally {
			await cortex.destroy()
			await memory.destroy()
		}
	})

	it('switches residency to inspect, caps probe repair at fix@3, and restores prior mode', async () => {
		const memory = createMemory()
		const seen: Array<readonly Message[]> = []
		const modes: string[] = []
		const provider = buildTestProvider(['const x: number = "bad"', 'const x: number = 1'], seen)
		const residency = createCortexResidency({
			budget: createBudget<number>({ max: 1316, consumer: (n) => n }),
			transition: (mode) => {
				modes.push(mode)
			},
		})
		const inspectCalls: Draft[][] = []
		const probe = buildTestProbe(inspectCalls)
		const cortex = createCortex({ provider, memory, residency, probe, strict: false, fix: 3 })
		try {
			const conversation = createConversation({ id: 'thread-probe' })
			const request = conversation.add({ role: 'user', content: 'Fix code.' })
			const result = await cortex.generate({
				conversation,
				request,
				system: 'Fix TypeScript.',
				files: [{ path: 'src/index.ts', text: 'const x: number = "bad"' }],
			})
			expect(result.probe?.length).toBe(2)
			expect(inspectCalls.length).toBe(2)
			expect(modes).toStrictEqual(['inspect', 'chat'])
			expect(residency.mode).toBe('chat')
		} finally {
			await cortex.destroy()
			await memory.destroy()
		}
	})

	it('exhausts fix@3 on persistently broken single-file code and stops immediately on multi-file', async () => {
		const memory = createMemory()
		const seen: Array<readonly Message[]> = []
		const provider = buildTestProvider(['const x: number = "bad"'], seen)
		const inspectCalls: Draft[][] = []
		const cortex = createCortex({
			provider,
			memory,
			probe: buildTestProbe(inspectCalls),
			strict: false,
			fix: 3,
		})
		try {
			const conversation = createConversation({ id: 'thread-fix3' })
			const request = conversation.add({ role: 'user', content: 'Fix code.' })
			const single = await cortex.generate({
				conversation,
				request,
				system: 'Fix TS.',
				files: [{ path: 'a.ts', text: 'const x: number = "bad"' }],
			})
			expect(single.probe?.length).toBe(3)
			expect(single.errors.some((entry) => entry.includes('fix@3'))).toBe(true)

			const multiCalls: Draft[][] = []
			const multiCortex = createCortex({
				provider,
				memory,
				probe: buildTestProbe(multiCalls),
				strict: false,
				fix: 3,
			})
			try {
				const multi = await multiCortex.generate({
					conversation,
					request,
					system: 'Fix TS.',
					files: [
						{ path: 'a.ts', text: 'const x: number = "bad"' },
						{ path: 'b.ts', text: 'const y = 1' },
					],
				})
				expect(multi.probe?.length).toBe(1)
				expect(multi.errors.some((entry) => entry.includes('single-file'))).toBe(true)
			} finally {
				await multiCortex.destroy()
			}
		} finally {
			await cortex.destroy()
			await memory.destroy()
		}
	})

	it('scopes abort to active turns, resets state after prefix overflow, and throws in strict mode', async () => {
		const memory = createMemory()
		const seen: Array<readonly Message[]> = []
		const provider = buildTestProvider(['ok'], seen)
		const cortex = createCortex({
			provider,
			memory,
			prefix: { limit: 10 },
			strict: true,
		})
		try {
			const conversation = createConversation({ id: 'thread-strict' })
			const request = conversation.add({ role: 'user', content: 'Ping.' })
			const overflow = await captureAsyncError(() =>
				cortex.generate({ conversation, request, system: 'x'.repeat(200) }),
			)
			expect(isCortexError(overflow)).toBe(true)
			expect(overflow).toMatchObject({ code: 'PREFIX' })
			expect(cortex.state).toBe('idle')

			cortex.abort('cancel-active')
			const next = await cortex.generate({ conversation, request, system: 'Short.' })
			expect(next.status).toBe('completed')
			expect(next.content).toBe('ok')
		} finally {
			await cortex.destroy()
			await memory.destroy()
		}
	})
})
