import { ProviderAbortError } from '@orkestrel/agent'
import type {
	JudgeInterface,
	Message,
	ProviderDelta,
	ProviderInterface,
	ProviderResult,
} from '@orkestrel/agent'
import type { Draft, StageResult } from '@orkestrel/probe'
import type { EmbedderInterface } from '@orkestrel/vector'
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

export function buildOptionsProvider(reply: string, seenOpts: unknown[]): ProviderInterface {
	return {
		id: 'options-provider',
		name: 'Options Provider',
		model: 'test-1b',
		generate: async (_messages, _signal, _tools, options) => {
			seenOpts.push(options)
			return { content: reply, usage: { prompt: 10, completion: 5, total: 15 } }
		},
		stream: async function* (
			_messages,
			_signal,
			_tools,
			options,
		): AsyncGenerator<ProviderDelta, ProviderResult> {
			seenOpts.push(options)
			yield { channel: 'content', text: reply }
			return { content: reply, usage: { prompt: 10, completion: 5, total: 15 } }
		},
	}
}

export function buildSequenceOptionsProvider(
	replies: readonly string[],
	seenOpts: unknown[],
	seenRoles: string[],
	role: string,
): ProviderInterface {
	const state = { index: 0 }
	return {
		id: `seq-${role}`,
		name: `Seq ${role}`,
		model: 'test-1b',
		generate: async (_messages, _signal, _tools, options) => {
			seenRoles.push(`${role}:generate`)
			seenOpts.push(options)
			const selected = replies[Math.min(state.index, replies.length - 1)] ?? ''
			state.index += 1
			return { content: selected, usage: { prompt: 10, completion: 5, total: 15 } }
		},
		stream: async function* (
			_messages,
			_signal,
			_tools,
			options,
		): AsyncGenerator<ProviderDelta, ProviderResult> {
			seenRoles.push(`${role}:stream`)
			seenOpts.push(options)
			const selected = replies[Math.min(state.index, replies.length - 1)] ?? ''
			state.index += 1
			yield { channel: 'content', text: selected }
			return { content: selected, usage: { prompt: 10, completion: 5, total: 15 } }
		},
	}
}

export function buildToolOptionsProvider(
	state: { step: number },
	seenRoles: string[],
	role: string,
	seenOptions?: unknown[],
): ProviderInterface {
	return {
		id: `tool-${role}`,
		name: `Tool ${role}`,
		model: 'test-1b',
		generate: async () => {
			seenRoles.push(`${role}:generate`)
			return { content: 'unused' }
		},
		stream: async function* (
			_messages,
			_signal,
			_tools,
			options,
		): AsyncGenerator<ProviderDelta, ProviderResult> {
			seenRoles.push(`${role}:stream`)
			if (seenOptions !== undefined) seenOptions.push(options)
			if (state.step === 0) {
				state.step += 1
				return {
					content: '',
					tools: [{ id: 'tc-1', name: 'echo', arguments: { value: 'hi' } }],
				}
			}
			yield { channel: 'content', text: 'Direct tool reply' }
			return { content: 'Direct tool reply' }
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

export function buildChoiceJudge(probabilities: Readonly<Record<string, number>>): JudgeInterface {
	return {
		id: 'choice-judge',
		name: 'Choice Judge',
		model: 'probe',
		ask: async () => ({
			model: 'probe',
			answers: {
				route: { form: 'choice', probabilities },
			},
		}),
	}
}

export function buildDeferredProvider(barrier: {
	entered?: () => void
	release?: () => void
}): ProviderInterface {
	return {
		id: 'slow',
		name: 'Slow',
		model: 'test-1b',
		generate: async () => ({ content: 'ok' }),
		stream: async function* (): AsyncGenerator<ProviderDelta, ProviderResult> {
			yield { channel: 'content', text: 'A' }
			await new Promise<void>((resolve) => {
				barrier.release = resolve
				barrier.entered?.()
			})
			return { content: 'AB' }
		},
	}
}

export function buildBudgetProvider(state: { closed: boolean }): ProviderInterface {
	return {
		id: 'budget-p',
		name: 'Budget',
		model: 'test-1b',
		generate: async () => ({ content: 'ok' }),
		stream: async function* (): AsyncGenerator<ProviderDelta, ProviderResult> {
			try {
				yield { channel: 'content', text: 'x'.repeat(80) }
				yield { channel: 'content', text: 'y'.repeat(80) }
				return { content: 'done' }
			} finally {
				state.closed = true
			}
		},
	}
}

export function buildAbortingProvider(): ProviderInterface {
	return {
		id: 'abort-p',
		name: 'Abort',
		model: 'test-1b',
		generate: async () => ({ content: 'ok' }),
		stream: async function* (): AsyncGenerator<ProviderDelta, ProviderResult> {
			yield { channel: 'content', text: 'PARTIAL_' }
			throw new ProviderAbortError({ content: 'PARTIAL_TEXT' })
		},
	}
}

export function buildClaimReply(op: 'add' | 'supersede', value: string, quote: string): string {
	return JSON.stringify({
		intake: 1,
		contract: 'orkestrel.claim-set/v1',
		value: {
			task: 'revise',
			claims: [
				{
					id: 'c1',
					role: 'update',
					entity: 'bay-alpha',
					attr: 'capacity',
					value,
					unit: 'crates',
					quote,
					op,
					ref: null,
				},
			],
			miss: [],
		},
	})
}

export function buildToolEchoProvider(state: { step: number }): ProviderInterface {
	return {
		id: 'tool-p',
		name: 'Tool',
		model: 'test-1b',
		generate: async () => ({ content: 'unused' }),
		stream: async function* (): AsyncGenerator<ProviderDelta, ProviderResult> {
			if (state.step === 0) {
				state.step += 1
				return {
					content: '',
					tools: [{ id: 'tc-1', name: 'echo', arguments: { value: 'hi' } }],
				}
			}
			yield { channel: 'content', text: 'Tool said echo:hi' }
			return { content: 'Tool said echo:hi' }
		},
	}
}

export function buildDeterministicEmbedder(
	encoder: (text: string) => readonly number[],
	options?: {
		readonly dimension?: number
		readonly revision?: string
		readonly fail?: (inputs: readonly string[]) => Error | undefined
	},
): EmbedderInterface<string> {
	const dimension = options?.dimension ?? 3
	return {
		model: Object.freeze({
			provider: 'test',
			id: 'det-embed',
			revision: options?.revision ?? 'v1',
			dimension,
			precision: 'float32',
		}),
		async embed(inputs, embedOptions) {
			if (embedOptions?.signal?.aborted === true) {
				throw new Error('aborted')
			}
			const fault = options?.fail?.(inputs)
			if (fault !== undefined) throw fault
			return inputs.map((text) => {
				const raw = encoder(text)
				const out = new Float32Array(dimension)
				for (let index = 0; index < dimension; index += 1) {
					const val = raw[index] ?? 0
					out[index] = val === 0 ? 0 : val
				}
				return out
			})
		},
	}
}
