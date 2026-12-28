import { createConversation } from '@orkestrel/agent'
import type { Message } from '@orkestrel/agent'
import { isCortexError } from '@src/core'
import { describe, expect, it } from 'vitest'
import {
	buildTestJudge,
	buildTestProbe,
	buildTestProvider,
	captureAsyncError,
	captureSyncError,
	collectTurnStream,
	CustomCortexError,
} from './setup.js'

describe('tests setup helpers', () => {
	it('provides CustomCortexError and sync/async error capture helpers', async () => {
		const sub = new CustomCortexError('Subclass failure.', { code: 'ARGUMENT' })
		expect(isCortexError(sub)).toBe(true)

		const sync = captureSyncError(() => {
			throw sub
		})
		expect(sync).toBe(sub)
		expect(captureSyncError(() => 1)).toBeUndefined()

		const asyncErr = await captureAsyncError(async () => {
			throw sub
		})
		expect(asyncErr).toBe(sub)
		expect(await captureAsyncError(async () => 2)).toBeUndefined()
	})

	it('provides typed provider, judge, probe, and stream collector helpers', async () => {
		const seen: Array<readonly Message[]> = []
		const provider = buildTestProvider(['first'], seen, 'thought text')
		const gen = await provider.generate([], new AbortController().signal)
		expect(gen.content).toBe('first')
		expect(seen.length).toBe(1)

		const judge = buildTestJudge()
		const judged = await judge.ask(
			{
				state: 's',
				questions: { route: { form: 'choice', criteria: { direct: 'd', reason: 'r' } } },
			},
			new AbortController().signal,
		)
		expect(judged.answers['route']?.form).toBe('choice')

		const probeCalls: Array<Array<{ readonly path: string; readonly text: string }>> = []
		const probe = buildTestProbe(probeCalls)
		const stage = await probe.inspect([{ path: 'a.ts', text: 'const x = 1' }])
		expect(stage.issues).toStrictEqual([])
		expect(probeCalls.length).toBe(1)
		await probe.destroy()

		const conversation = createConversation({ id: 'setup-conv' })
		const request = conversation.add({ role: 'user', content: 'hi' })
		expect(request.role).toBe('user')
		expect(typeof collectTurnStream).toBe('function')
	})
})
