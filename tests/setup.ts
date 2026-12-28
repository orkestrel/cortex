import type {
	JudgeInterface,
	Message,
	ProviderDelta,
	ProviderInterface,
	ProviderResult,
} from '@orkestrel/agent'
import type { Draft, StageResult } from '@orkestrel/probe'
import { CortexError } from '@src/core'
import type { CortexProbePortInterface, CortexTurnEvent, CortexTurnResult } from '@src/core'

export class CustomCortexError extends CortexError {}

export function captureSyncError(action: () => unknown): unknown {
	try {
		action()
		return undefined
	} catch (error) {
		return error
	}
}

export async function captureAsyncError(action: () => Promise<unknown>): Promise<unknown> {
	try {
		await action()
		return undefined
	} catch (error) {
		return error
	}
}

export function buildTestProvider(
	replies: readonly string[],
	seen: Array<readonly Message[]>,
	thinking?: string,
): ProviderInterface {
	const state = { index: 0 }
	return {
		id: 'test-provider',
		name: 'Test Provider',
		model: 'test-1b',
		generate: async (messages) => {
			seen.push(messages)
			const selected = replies[Math.min(state.index, replies.length - 1)] ?? ''
			state.index += 1
			return {
				content: selected,
				usage: { prompt: 10, completion: 5, total: 15 },
			}
		},
		stream: async function* (messages): AsyncGenerator<ProviderDelta, ProviderResult> {
			seen.push(messages)
			const selected = replies[Math.min(state.index, replies.length - 1)] ?? ''
			state.index += 1
			yield { channel: 'content', text: selected }
			return {
				content: selected,
				...(thinking !== undefined ? { thinking } : {}),
				usage: { prompt: 10, completion: 5, total: 15 },
			}
		},
	}
}

export function buildTestJudge(): JudgeInterface {
	return {
		id: 'test-judge',
		name: 'Test Judge',
		model: 'probe-head',
		ask: async () => ({
			model: 'probe-head',
			answers: {
				route: {
					form: 'choice',
					probabilities: { direct: 0.1, tabular: 0.1, reason: 0.7, claims: 0.1 },
				},
			},
		}),
	}
}

export function buildTestProbe(inspectCalls: Draft[][]): CortexProbePortInterface {
	return {
		inspect: async (files): Promise<StageResult> => {
			inspectCalls.push([...files])
			const broken = files[0]?.text.includes('"bad"') === true
			return {
				stage: 'type',
				elapsed: 5,
				issues: broken
					? [
							{
								origin: 'claimant',
								path: 'src/index.ts',
								message: 'Type string is not assignable to number.',
								range: { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } },
							},
						]
					: [],
			}
		},
		destroy: async () => undefined,
	}
}

export async function collectTurnStream(
	generator: AsyncGenerator<CortexTurnEvent, CortexTurnResult>,
): Promise<{ readonly events: readonly CortexTurnEvent[]; readonly result: CortexTurnResult }> {
	const events: CortexTurnEvent[] = []
	for (;;) {
		const step = await generator.next()
		if (step.done) return { events, result: step.value }
		events.push(step.value)
	}
}
