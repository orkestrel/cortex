import { createAbort, isAbortSignal, linkSignal } from '@orkestrel/abort'
import type { AbortInterface } from '@orkestrel/abort'
import { estimateTokens } from '@orkestrel/agent'
import type {
	JudgeInterface,
	ProviderDelta,
	ProviderInterface,
	ProviderResult,
} from '@orkestrel/agent'
import { isBudget } from '@orkestrel/budget'
import type { BudgetInterface, TokenUsage } from '@orkestrel/budget'
import {
	defaultOption,
	isBoolean,
	isFiniteNumber,
	isFunction,
	isObject,
	isRecord,
	isString,
	optionalOption,
	pickDefined,
	requiredOption,
	resolveOptionFields,
} from '@orkestrel/contract'
import { Emitter } from '@orkestrel/emitter'
import type { EmitterErrorHandler, EmitterHooks, EmitterInterface } from '@orkestrel/emitter'
import type { IntakeInterface } from '@orkestrel/intake'
import { createNarrator } from '@orkestrel/interpret'
import type { NarratorInterface } from '@orkestrel/interpret'
import type { MemoryCommitResult, MemoryForgetOptions, MemoryInterface } from '@orkestrel/memory'
import type { Draft, StageResult } from '@orkestrel/probe'
import {
	createDeductiveReasoner,
	createLogicalReasoner,
	createQuantitativeReasoner,
	createReason,
	createSymbolicReasoner,
	projectResult,
	resultContract,
} from '@orkestrel/reason'
import type { Definition, ReasonInterface, ReasonResult } from '@orkestrel/reason'
import { createToolManager } from '@orkestrel/tool'
import type { ToolManagerInterface } from '@orkestrel/tool'
import type { WorkflowOptions } from '@orkestrel/workflow'
import {
	CORTEX_CONTRACTS,
	CORTEX_FIX_LIMIT,
	CORTEX_HISTORY_BLOCK,
	CORTEX_PREFIX_LIMIT,
	CORTEX_RECALL_LIMIT,
} from '../constants.js'
import { CortexDispatcher } from '../dispatchers/CortexDispatcher.js'
import { CortexError, refuseCortexOption } from '../errors.js'
import { createCortexIntake } from '../factories.js'
import {
	buildPrefixMessages,
	buildReasonPlan,
	computePrefixDigest,
	renderReasonAccount,
	scanOperandCensus,
	scanReadbackText,
	scanThoughtChannel,
} from '../helpers.js'
import { CortexRecallBridge } from '../recalls/CortexRecallBridge.js'
import type {
	CortexContractKey,
	CortexContractPayload,
	CortexContractResult,
	CortexEventMap,
	CortexInterface,
	CortexMode,
	CortexOptions,
	CortexPrefixOptions,
	CortexProbePortInterface,
	CortexReadbackReport,
	CortexReasonPayload,
	CortexReasonResult,
	CortexRecallResult,
	CortexResidencyInterface,
	CortexRouteDecision,
	CortexStage,
	CortexStageRecord,
	CortexState,
	CortexTurnEvent,
	CortexTurnInput,
	CortexTurnOptions,
	CortexTurnResult,
} from '../types.js'
import {
	isCortexContractKey,
	isCortexMode,
	isCortexProbePort,
	isCortexResidency,
} from '../validators.js'

/**
 * Orchestrates the eight-stage cognitive turn cycle over injected `@orkestrel/*` contracts.
 *
 * @remarks
 * Executes `intake -> route -> recall -> interpret -> generate -> prove -> narrate -> file`
 * with prefix-stable message assembly, closed deterministic contract dispatch, bounded probe
 * repair (`fix@3`), narrator read-back fallback to `renderAccount`, and atomic memory filing.
 * Multi-claim `revise` turns requiring an explicit grounded `episode` id execute through
 * `CortexDispatcher.execute('claims', payload, { episode })`.
 *
 * @example
 * ```ts
 * const cortex = new Cortex({ provider, memory })
 * const outcome = await cortex.generate({ conversation, request, system: 'Be concise.' })
 * await cortex.destroy()
 * ```
 */
export class Cortex implements CortexInterface {
	readonly #id: string
	readonly #emitter: Emitter<CortexEventMap>
	readonly #abort: AbortInterface
	readonly #provider: ProviderInterface
	readonly #judge: JudgeInterface | undefined
	readonly #memory: MemoryInterface
	readonly #intake: IntakeInterface
	readonly #reason: ReasonInterface
	readonly #narrator: NarratorInterface
	readonly #tools: ToolManagerInterface
	readonly #residency: CortexResidencyInterface | undefined
	readonly #probe: CortexProbePortInterface | undefined
	readonly #budget: BudgetInterface<TokenUsage> | undefined
	readonly #allowance: BudgetInterface<TokenUsage> | undefined
	readonly #prefix: CortexPrefixOptions
	readonly #strict: boolean
	readonly #fix: number
	readonly #dispatcher: CortexDispatcher
	readonly #bridge: CortexRecallBridge
	readonly #active = new Set<AbortController>()
	#mode: CortexMode
	#state: CortexState = 'idle'

	constructor(options: CortexOptions) {
		const resolved = resolveOptionFields(
			options,
			{
				id: optionalOption(isString),
				on: optionalOption((value: unknown): value is EmitterHooks<CortexEventMap> =>
					isRecord(value),
				),
				error: optionalOption((value: unknown): value is EmitterErrorHandler => isFunction(value)),
				provider: requiredOption(
					(value: unknown): value is ProviderInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'stream')),
				),
				judge: optionalOption(
					(value: unknown): value is JudgeInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'ask')),
				),
				memory: requiredOption(
					(value: unknown): value is MemoryInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'recall')),
				),
				intake: optionalOption(
					(value: unknown): value is IntakeInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'admit')),
				),
				reason: optionalOption(
					(value: unknown): value is ReasonInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'reason')),
				),
				narrator: optionalOption(
					(value: unknown): value is NarratorInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'narrate')),
				),
				tools: optionalOption(
					(value: unknown): value is ToolManagerInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'definitions')),
				),
				residency: optionalOption(isCortexResidency),
				probe: optionalOption(isCortexProbePort),
				budget: optionalOption((value: unknown): value is BudgetInterface<TokenUsage> =>
					isBudget(value),
				),
				allowance: optionalOption((value: unknown): value is BudgetInterface<TokenUsage> =>
					isBudget(value),
				),
				workflow: optionalOption((value: unknown): value is WorkflowOptions => isRecord(value)),
				prefix: optionalOption((value: unknown): value is CortexPrefixOptions => isRecord(value)),
				signal: optionalOption(isAbortSignal),
				strict: defaultOption(isBoolean, true),
				limit: optionalOption(isFiniteNumber),
				fix: defaultOption(
					(value: unknown): value is number => isFiniteNumber(value) && value >= 0,
					CORTEX_FIX_LIMIT,
				),
			},
			{ door: 'Cortex', refuse: (fault) => refuseCortexOption(fault, 'Cortex') },
		)
		this.#id =
			resolved.id !== undefined && resolved.id.length > 0 ? resolved.id : crypto.randomUUID()
		this.#emitter = new Emitter<CortexEventMap>(
			pickDefined({ on: resolved.on, error: resolved.error }),
		)
		this.#abort = createAbort({
			id: this.#id,
			...(resolved.signal !== undefined ? { signal: resolved.signal } : {}),
		})
		this.#provider = resolved.provider
		this.#judge = resolved.judge
		this.#memory = resolved.memory
		this.#intake = resolved.intake ?? createCortexIntake()
		this.#reason =
			resolved.reason ??
			createReason({
				reasoners: [
					createQuantitativeReasoner(),
					createLogicalReasoner(),
					createSymbolicReasoner(),
					createDeductiveReasoner(),
				],
			})
		this.#narrator = resolved.narrator ?? createNarrator()
		this.#tools = resolved.tools ?? createToolManager()
		this.#residency = resolved.residency
		this.#probe = resolved.probe
		this.#budget = resolved.budget
		this.#allowance = resolved.allowance
		this.#prefix = {
			limit: resolved.prefix?.limit ?? CORTEX_PREFIX_LIMIT,
			recall: resolved.prefix?.recall ?? CORTEX_RECALL_LIMIT,
			block: resolved.prefix?.block ?? CORTEX_HISTORY_BLOCK,
			...(resolved.prefix?.budget !== undefined ? { budget: resolved.prefix.budget } : {}),
		}
		this.#strict = resolved.strict
		this.#fix = resolved.fix
		this.#mode = resolved.residency?.mode ?? 'chat'
		this.#dispatcher = new CortexDispatcher({
			intake: this.#intake,
			reason: this.#reason,
			narrator: this.#narrator,
			memory: this.#memory,
		})
		this.#bridge = new CortexRecallBridge(this.#memory)
	}

	get id(): string {
		return this.#id
	}

	get mode(): CortexMode {
		return this.#residency?.mode ?? this.#mode
	}

	get state(): CortexState {
		return this.#state
	}

	get emitter(): EmitterInterface<CortexEventMap> {
		return this.#emitter
	}

	get memory(): MemoryInterface {
		return this.#memory
	}

	get intake(): IntakeInterface {
		return this.#intake
	}

	get reason(): ReasonInterface {
		return this.#reason
	}

	get narrator(): NarratorInterface {
		return this.#narrator
	}

	get tools(): ToolManagerInterface {
		return this.#tools
	}

	get residency(): CortexResidencyInterface | undefined {
		return this.#residency
	}

	async generate(input: CortexTurnInput, options?: CortexTurnOptions): Promise<CortexTurnResult> {
		const iterator = this.stream(input, options)
		for (;;) {
			const next = await iterator.next()
			if (next.done) return next.value
		}
	}

	async *stream(
		input: CortexTurnInput,
		options?: CortexTurnOptions,
	): AsyncGenerator<CortexTurnEvent, CortexTurnResult> {
		this.#assertOpen()
		if (options?.contract !== undefined && !isCortexContractKey(options.contract)) {
			throw new CortexError(`Unsupported contract key ${String(options.contract)}.`, {
				code: 'CONTRACT',
			})
		}
		if (options?.mode !== undefined && !isCortexMode(options.mode)) {
			throw new CortexError(`Unsupported residency mode ${String(options.mode)}.`, {
				code: 'ARGUMENT',
			})
		}
		const controller = new AbortController()
		this.#active.add(controller)
		this.#state = 'active'
		const baseSignal = linkSignal(this.#abort.signal, options?.signal)
		const turnSignal = linkSignal(baseSignal, controller.signal)
		const stages: CortexStageRecord[] = []
		const errors: string[] = []
		const startedAt = Date.now()
		const fallbackPrefix = {
			id: `${input.conversation.id}:system`,
			pinned: true,
			digest: computePrefixDigest(input.system),
			tokens: 0,
			evicted: 0,
			recollections: [],
		}
		try {
			this.#emitter.emit('turn', input)
			// Stage 1: intake
			const intakeStart = Date.now()
			const admitted = this.#admitStageOne(input.request.content, options?.contract)
			const intakeRecord = this.#recordStage(
				'intake',
				'completed',
				intakeStart,
				admitted !== undefined ? admitted.key : 'prose',
			)
			stages.push(intakeRecord)
			yield { phase: 'stage', record: intakeRecord }

			// Stage 2: route
			const routeStart = Date.now()
			const routed = await this.#resolveRoute(input, options, admitted, turnSignal)
			if (routed.dispatch !== undefined) yield { phase: 'dispatch', result: routed.dispatch }
			this.#emitter.emit('route', routed.decision)
			const routeRecord = this.#recordStage('route', 'completed', routeStart, routed.decision.route)
			stages.push(routeRecord)
			yield { phase: 'stage', record: routeRecord }

			// Stage 3: recall
			const recallStart = Date.now()
			const recall = await this.#runRecall(input, turnSignal)
			const recallRecord = this.#recordStage(
				'recall',
				recall !== undefined ? 'completed' : 'skipped',
				recallStart,
				recall !== undefined ? `${String(recall.recollection.entries.length)} entries` : 'none',
			)
			stages.push(recallRecord)
			yield { phase: 'stage', record: recallRecord }

			// Stage 4: interpret
			const interpretStart = Date.now()
			const builtPrompt = buildPrefixMessages(
				{
					conversation: input.conversation,
					system: input.system,
					messages: input.conversation.messages(),
					...(recall !== undefined ? { recollection: recall.recollection } : {}),
				},
				this.#prefix,
			)
			const interpretRecord = this.#recordStage(
				'interpret',
				'completed',
				interpretStart,
				`${builtPrompt.state.id}@${builtPrompt.state.digest}`,
			)
			stages.push(interpretRecord)
			yield { phase: 'stage', record: interpretRecord }

			// Stage 5: generate
			const generateStart = Date.now()
			const allowance = options?.allowance ?? this.#allowance
			const budget = options?.budget ?? this.#budget
			const generated = turnSignal.aborted
				? { content: '', thought: undefined, usage: undefined, partial: true }
				: await this.#consumeGeneration(
						builtPrompt.messages,
						options,
						turnSignal,
						budget,
						allowance,
						input,
						admitted,
						errors,
					)
			if (generated.deltas !== undefined) {
				for (const delta of generated.deltas) yield { phase: 'delta', delta }
			}
			const generateRecord = this.#recordStage(
				'generate',
				generated.partial ? 'stopped' : 'completed',
				generateStart,
				`${String(estimateTokens(generated.content))} tok`,
			)
			stages.push(generateRecord)
			yield { phase: 'stage', record: generateRecord }

			// Stage 6: prove (executes reason once and shares settled outcome with narrate)
			const proveStart = Date.now()
			const modelPayload = admitted ?? this.#admitFromOutput(generated.content, options?.contract)
			const proved = await this.#runContractDispatch(
				modelPayload,
				routed.dispatch,
				input,
				turnSignal,
			)
			if (proved.dispatch !== undefined && proved.dispatch !== routed.dispatch) {
				yield { phase: 'dispatch', result: proved.dispatch }
			}
			const probeOutcome =
				input.files !== undefined && input.files.length > 0 && this.#probe !== undefined
					? await this.#attemptProbe(
							input.files,
							builtPrompt.messages,
							0,
							Math.max(1, options?.fix ?? this.#fix),
							turnSignal,
							[],
							undefined,
						)
					: undefined
			if (probeOutcome !== undefined) {
				errors.push(...probeOutcome.errors)
				this.#emitter.emit('prove', probeOutcome.results)
			}
			const provedContent = probeOutcome?.content ?? generated.content
			const proveStatus =
				proved.dispatch !== undefined || probeOutcome !== undefined ? 'completed' : 'skipped'
			const proveRecord = this.#recordStage('prove', proveStatus, proveStart, proveStatus)
			stages.push(proveRecord)
			yield { phase: 'stage', record: proveRecord }

			// Stage 7: narrate (reuses settled reason result without re-executing)
			const narrateStart = Date.now()
			const narrated = this.#runNarrate(proved.dispatch, proved.settled, provedContent, errors)
			const narrateRecord = this.#recordStage(
				'narrate',
				narrated.narration !== undefined ? 'completed' : 'skipped',
				narrateStart,
				narrated.readback !== undefined
					? narrated.readback.passed
						? 'verified'
						: 'fallback'
					: 'none',
			)
			stages.push(narrateRecord)
			yield { phase: 'stage', record: narrateRecord }

			// Stage 8: file
			const fileStart = Date.now()
			const filed = await this.#runFile(
				input,
				routed.decision.route,
				builtPrompt.state.digest,
				startedAt,
				errors,
				turnSignal,
			)
			const fileRecord = this.#recordStage(
				'file',
				filed !== undefined ? 'completed' : 'skipped',
				fileStart,
				filed !== undefined ? `${String(filed.episodes.length)} episode` : 'aborted',
			)
			stages.push(fileRecord)
			yield { phase: 'stage', record: fileRecord }

			const finalResult = this.#buildTurnResult({
				aborted: turnSignal.aborted,
				partial: generated.partial,
				content: narrated.content,
				thought: generated.thought,
				stages,
				recall,
				dispatch: proved.dispatch,
				narration: narrated.narration,
				readback: narrated.readback,
				probe: probeOutcome?.results,
				filed,
				usage: generated.usage,
				prefix: builtPrompt.state,
				errors,
			})
			yield { phase: 'complete', result: finalResult }
			return finalResult
		} catch (error) {
			errors.push(error instanceof Error ? error.message : String(error))
			this.#emitter.emit('error', error)
			if (this.#strict && !turnSignal.aborted) {
				throw error
			}
			const fallbackResult = this.#buildTurnResult({
				aborted: turnSignal.aborted,
				partial: turnSignal.aborted,
				content: '',
				thought: undefined,
				stages,
				recall: undefined,
				dispatch: undefined,
				narration: undefined,
				readback: undefined,
				probe: undefined,
				filed: undefined,
				usage: undefined,
				prefix: fallbackPrefix,
				errors,
			})
			yield { phase: 'complete', result: fallbackResult }
			return fallbackResult
		} finally {
			this.#active.delete(controller)
			this.#restoreIdle()
		}
	}

	async enter(mode: CortexMode, signal?: AbortSignal): Promise<void> {
		this.#assertOpen()
		if (!isCortexMode(mode)) {
			throw new CortexError(`Unsupported residency mode ${String(mode)}.`, { code: 'ARGUMENT' })
		}
		if (this.#residency !== undefined) {
			await this.#residency.enter(mode, signal)
		}
		this.#mode = mode
		this.#emitter.emit('mode', mode)
	}

	async forget(subject: string, options?: MemoryForgetOptions): Promise<void> {
		this.#assertOpen()
		await this.#memory.forget(subject, options)
		this.#emitter.emit('forget', subject)
	}

	abort(reason?: unknown): void {
		for (const controller of this.#active) {
			controller.abort(reason)
		}
	}

	async clear(): Promise<void> {
		this.#assertOpen()
		await this.#memory.clear()
		this.#emitter.emit('clear')
	}

	async destroy(): Promise<void> {
		if (this.#state === 'closed') return
		this.#state = 'closed'
		this.abort('destroy')
		this.#abort.abort('destroy')
		this.#active.clear()
		this.#dispatcher.destroy()
		this.#tools.destroy()
		if (this.#probe !== undefined) {
			await this.#probe.destroy()
		}
		this.#emitter.emit('destroy')
		this.#emitter.destroy()
	}

	#assertOpen(): void {
		if (this.#state === 'closed') {
			throw new CortexError('Cortex instance is closed.', { code: 'DESTROYED' })
		}
	}

	#restoreIdle(): void {
		if (this.#active.size === 0 && this.#state !== 'closed') {
			this.#state = 'idle'
		}
	}

	#recordStage(
		stage: CortexStage,
		status: CortexStageRecord['status'],
		started: number,
		summary?: string,
	): CortexStageRecord {
		return {
			stage,
			status,
			elapsed: Math.max(0, Date.now() - started),
			...(summary !== undefined ? { summary } : {}),
		}
	}

	#admitStageOne(
		raw: string,
		contract: CortexContractKey | undefined,
	): { readonly key: CortexContractKey; readonly payload: CortexContractPayload } | undefined {
		const payload = this.#dispatcher.admit(raw, contract)
		if (payload === undefined) return undefined
		return { key: this.#identifyPayloadKey(payload), payload }
	}

	#admitFromOutput(
		output: string,
		contract: CortexContractKey | undefined,
	): { readonly key: CortexContractKey; readonly payload: CortexContractPayload } | undefined {
		const direct = this.#admitStageOne(output, contract)
		if (direct !== undefined) return direct
		if (contract === undefined) return undefined
		const wrapped = JSON.stringify({
			intake: 1,
			contract: CORTEX_CONTRACTS[contract],
			value: this.#parseJSONSafe(output),
		})
		return this.#admitStageOne(wrapped, contract)
	}

	#parseJSONSafe(raw: string): unknown {
		try {
			return JSON.parse(raw)
		} catch {
			return undefined
		}
	}

	#identifyPayloadKey(payload: CortexContractPayload): CortexContractKey {
		if ('kind' in payload) return 'reason'
		if ('route' in payload) return 'turn'
		if ('task' in payload) return 'claims'
		if ('reason' in payload && 'evidence' in payload && !('steps' in payload)) {
			return payload.reason === 'missing_claim' || payload.reason === 'ambiguous'
				? 'claims'
				: 'tabular'
		}
		return 'tabular'
	}

	async #resolveRoute(
		input: CortexTurnInput,
		options: CortexTurnOptions | undefined,
		admitted:
			| { readonly key: CortexContractKey; readonly payload: CortexContractPayload }
			| undefined,
		signal: AbortSignal,
	): Promise<{
		readonly decision: CortexRouteDecision
		readonly dispatch: CortexContractResult | undefined
	}> {
		if (options?.mode !== undefined && this.#residency !== undefined) {
			await this.#residency.enter(options.mode, signal)
			this.#mode = options.mode
			this.#emitter.emit('mode', options.mode)
		}
		if (admitted?.key === 'turn') {
			const routed = await this.#dispatcher.execute('turn', admitted.payload, {
				prompt: input.request.content,
				signal,
			})
			if (routed.contract === 'turn') {
				return { decision: routed.decision, dispatch: routed }
			}
		}
		if (options?.contract !== undefined && options.contract !== 'turn') {
			return {
				decision: { admitted: true, route: options.contract, decision: 'route', errors: [] },
				dispatch: undefined,
			}
		}
		if (this.#judge !== undefined && !signal.aborted) {
			const judged = await this.#judge.ask(
				{
					state: input.request.content,
					questions: {
						route: {
							form: 'choice',
							criteria: {
								direct: 'general response',
								tabular: 'table calculation',
								reason: 'math or logic plan',
								claims: 'claim verification',
							},
						},
					},
				},
				signal,
			)
			const answer = judged.answers['route']
			if (answer?.form === 'choice') {
				const top = Object.entries(answer.probabilities).sort(
					(left, right) => right[1] - left[1],
				)[0]?.[0]
				if (top !== undefined && isCortexContractKey(top) && top !== 'turn') {
					return {
						decision: { admitted: true, route: top, decision: 'route', errors: [] },
						dispatch: undefined,
					}
				}
			}
		}
		return {
			decision: { admitted: true, route: 'direct', decision: 'route', errors: [] },
			dispatch: undefined,
		}
	}

	async #runRecall(
		input: CortexTurnInput,
		signal: AbortSignal,
	): Promise<CortexRecallResult | undefined> {
		if (input.subjects === undefined || input.subjects.length === 0 || signal.aborted) {
			return undefined
		}
		const recall = await this.#bridge.collect(
			{ subjects: input.subjects, signal },
			{ tokens: this.#prefix.recall ?? CORTEX_RECALL_LIMIT, signal },
		)
		this.#emitter.emit('recall', recall)
		return recall
	}

	async #consumeGeneration(
		messages: Parameters<ProviderInterface['stream']>[0],
		options: CortexTurnOptions | undefined,
		signal: AbortSignal,
		budget: BudgetInterface<TokenUsage> | undefined,
		allowance: BudgetInterface<TokenUsage> | undefined,
		input: CortexTurnInput,
		admitted:
			| { readonly key: CortexContractKey; readonly payload: CortexContractPayload }
			| undefined,
		errors: string[],
	): Promise<{
		readonly content: string
		readonly thought: string | undefined
		readonly usage: TokenUsage | undefined
		readonly partial: boolean
		readonly deltas?: readonly ProviderDelta[]
	}> {
		const genOptions = pickDefined({ think: options?.think, adapter: options?.adapter })
		const generator = this.#provider.stream(
			messages,
			signal,
			this.#tools.definitions(),
			Object.keys(genOptions).length > 0 ? genOptions : undefined,
		)
		const deltas: ProviderDelta[] = []
		const result = await this.#drainProvider(generator, deltas, allowance)
		if (result.usage !== undefined && budget !== undefined) budget.consume(result.usage)
		if (result.thinking !== undefined && result.thinking.length > 0) {
			const thoughtCheck = scanThoughtChannel(
				input.request.content,
				result.thinking,
				admitted?.key === 'reason' && 'kind' in admitted.payload ? admitted.payload : undefined,
			)
			if (!thoughtCheck.passed) errors.push(...thoughtCheck.errors)
		}
		return {
			content: result.content,
			thought: result.thinking,
			usage: result.usage,
			partial: signal.aborted,
			deltas,
		}
	}

	async #drainProvider(
		generator: AsyncGenerator<ProviderDelta, ProviderResult>,
		deltas: ProviderDelta[],
		allowance: BudgetInterface<TokenUsage> | undefined,
	): Promise<ProviderResult> {
		for (;;) {
			const next = await generator.next()
			if (next.done) return next.value
			deltas.push(next.value)
			if (allowance !== undefined && next.value.channel === 'content') {
				const count = estimateTokens(next.value.text)
				if (count > 0) allowance.consume({ prompt: 0, completion: count, total: count })
			}
		}
	}

	async #runContractDispatch(
		modelPayload:
			| { readonly key: CortexContractKey; readonly payload: CortexContractPayload }
			| undefined,
		priorDispatch: CortexContractResult | undefined,
		input: CortexTurnInput,
		signal: AbortSignal,
	): Promise<{
		readonly dispatch: CortexContractResult | undefined
		readonly settled?: {
			readonly definition: Definition
			readonly subject: Readonly<Record<string, unknown>>
			readonly result: ReasonResult
		}
	}> {
		if (modelPayload === undefined || modelPayload.key === 'turn') {
			return { dispatch: priorDispatch }
		}
		if (modelPayload.key === 'reason' && 'kind' in modelPayload.payload) {
			const outcome = this.#executeReasonOnce(modelPayload.payload, input)
			this.#emitter.emit('dispatch', outcome.dispatch)
			return outcome
		}
		const executed = await this.#dispatcher.execute(modelPayload.key, modelPayload.payload, {
			prompt: input.request.content,
			source: input.request.content,
			...(input.registry !== undefined ? { registry: input.registry } : {}),
			...(input.limit !== undefined ? { limit: input.limit } : {}),
			signal,
		})
		this.#emitter.emit('dispatch', executed)
		return { dispatch: executed }
	}

	#executeReasonOnce(
		payload: CortexReasonPayload,
		input: CortexTurnInput,
	): {
		readonly dispatch: CortexReasonResult
		readonly settled?: {
			readonly definition: Definition
			readonly subject: Readonly<Record<string, unknown>>
			readonly result: ReasonResult
		}
	} {
		const census = scanOperandCensus(input.request.content, payload)
		if (!census.passed) {
			return {
				dispatch: {
					contract: 'reason',
					passed: false,
					refused: true,
					category: payload.kind,
					census,
					...(payload.out !== undefined ? { target: payload.out } : {}),
					account: '',
					prose: '',
					errors: census.errors,
				},
			}
		}
		if (payload.kind === 'clarify') {
			return {
				dispatch: {
					contract: 'reason',
					passed: true,
					refused: true,
					category: 'clarify',
					census,
					projected: { status: 'clarify', miss: payload.miss, question: payload.question ?? '' },
					account: '',
					prose: payload.question ?? `Missing required values: ${payload.miss.join(', ')}.`,
					errors: [],
				},
			}
		}
		const compiled = buildReasonPlan(payload, input.registry)
		if (compiled.definition === undefined || !this.#reason.validate(compiled.definition).valid) {
			return {
				dispatch: {
					contract: 'reason',
					passed: false,
					refused: true,
					category: payload.kind,
					census,
					...(compiled.target !== undefined ? { target: compiled.target } : {}),
					account: '',
					prose: '',
					errors: ['compiled definition failed validation'],
				},
			}
		}
		const result = this.#reason.reason(compiled.subject, compiled.definition)
		const projected = projectResult(result)
		if (!resultContract.is(projected)) {
			return {
				dispatch: {
					contract: 'reason',
					passed: false,
					refused: true,
					category: payload.kind,
					census,
					...(compiled.target !== undefined ? { target: compiled.target } : {}),
					projected,
					account: '',
					prose: '',
					errors: ['projected result failed resultContract validation'],
				},
			}
		}
		const rendered = renderReasonAccount(this.#narrator, compiled.definition, result)
		const value = !result.success
			? undefined
			: result.reasoning === 'symbolic'
				? compiled.target !== undefined
					? result.solutions[compiled.target]
					: result.solutions
				: result.reasoning === 'quantitative'
					? result.value
					: result.derived
		const refused = !result.success || (result.reasoning === 'symbolic' && value === undefined)
		return {
			dispatch: {
				contract: 'reason',
				passed: true,
				refused,
				category: payload.kind,
				census,
				...(compiled.target !== undefined ? { target: compiled.target } : {}),
				...(value !== undefined ? { value } : {}),
				projected,
				account: rendered.account,
				prose: rendered.prose,
				errors: [],
			},
			settled: { definition: compiled.definition, subject: compiled.subject, result },
		}
	}

	async #attemptProbe(
		files: readonly Draft[],
		messages: Parameters<ProviderInterface['generate']>[0],
		attempt: number,
		limit: number,
		signal: AbortSignal,
		results: readonly StageResult[],
		latestContent: string | undefined,
	): Promise<{
		readonly results: readonly StageResult[]
		readonly content: string | undefined
		readonly errors: readonly string[]
	}> {
		if (this.#probe === undefined) return { results, content: latestContent, errors: [] }
		const previous = this.mode
		if (attempt === 0 && this.#residency !== undefined && previous !== 'inspect') {
			await this.#residency.enter('inspect', signal)
			this.#mode = 'inspect'
			this.#emitter.emit('mode', 'inspect')
		}
		try {
			const stage = await this.#probe.inspect(files, signal)
			const nextResults = [...results, stage]
			const claimant = stage.issues.filter((issue) => issue.origin === 'claimant')
			if (claimant.length === 0) {
				return { results: nextResults, content: latestContent, errors: [] }
			}
			if (files.length > 1) {
				return {
					results: nextResults,
					content: latestContent,
					errors: [
						`probe reported ${String(claimant.length)} issues across ${String(files.length)} files; automatic patch applies only to single-file drafts`,
					],
				}
			}
			if (attempt + 1 >= limit) {
				return {
					results: nextResults,
					content: latestContent,
					errors: [`probe exhausted fix@${String(limit)} with ${String(claimant.length)} issues`],
				}
			}
			const repairText = claimant
				.map((issue) =>
					issue.range !== undefined
						? `${issue.path}:${String(issue.range.start.line + 1)} ${issue.message}`
						: `${issue.path} ${issue.message}`,
				)
				.join('\n')
			const repaired = await this.#provider.generate(
				[
					...messages,
					{
						id: `${this.#id}:repair:${String(attempt + 1)}`,
						role: 'user',
						content: `Fix these TypeScript issues:\n${repairText}`,
					},
				],
				signal,
			)
			const nextFiles =
				files[0] !== undefined && repaired.content.length > 0
					? [{ path: files[0].path, text: repaired.content }]
					: files
			return await this.#attemptProbe(
				nextFiles,
				messages,
				attempt + 1,
				limit,
				signal,
				nextResults,
				repaired.content,
			)
		} finally {
			if (
				attempt === 0 &&
				this.#residency !== undefined &&
				this.mode !== previous &&
				!signal.aborted
			) {
				await this.#residency.enter(previous, signal)
				this.#mode = previous
				this.#emitter.emit('mode', previous)
			}
		}
	}

	#runNarrate(
		dispatch: CortexContractResult | undefined,
		settled:
			| {
					readonly definition: Definition
					readonly subject: Readonly<Record<string, unknown>>
					readonly result: ReasonResult
			  }
			| undefined,
		content: string,
		errors: string[],
	): {
		readonly content: string
		readonly narration: CortexTurnResult['narration']
		readonly readback: CortexReadbackReport | undefined
	} {
		if (dispatch?.contract !== 'reason' || settled === undefined) {
			return { content, narration: undefined, readback: undefined }
		}
		const account = this.#narrator.narrate(settled.definition, settled.result)
		const expected =
			dispatch.passed && !dispatch.refused && typeof dispatch.value === 'number'
				? [String(dispatch.value)]
				: []
		const readback = scanReadbackText(
			this.#narrator,
			settled.definition,
			settled.result,
			settled.subject,
			content,
			expected,
		)
		this.#emitter.emit('narrate', account, readback)
		if (!readback.passed) {
			const fallback = renderReasonAccount(this.#narrator, settled.definition, settled.result)
			errors.push(...readback.errors)
			return { content: fallback.account, narration: account, readback }
		}
		return { content, narration: account, readback }
	}

	async #runFile(
		input: CortexTurnInput,
		route: CortexRouteDecision['route'],
		digest: string,
		startedAt: number,
		errors: readonly string[],
		signal: AbortSignal,
	): Promise<MemoryCommitResult | undefined> {
		if (signal.aborted) return undefined
		const filed = await this.#memory.commit(
			{
				episodes: [
					{
						session: input.conversation.id,
						category: 'turn',
						payload: {
							route,
							digest,
							elapsed: Date.now() - startedAt,
							errors: [...errors],
						},
					},
				],
			},
			{ signal },
		)
		this.#emitter.emit('file', filed)
		return filed
	}

	#buildTurnResult(parts: {
		readonly aborted: boolean
		readonly partial: boolean
		readonly content: string
		readonly thought: string | undefined
		readonly stages: readonly CortexStageRecord[]
		readonly recall: CortexRecallResult | undefined
		readonly dispatch: CortexContractResult | undefined
		readonly narration: CortexTurnResult['narration']
		readonly readback: CortexReadbackReport | undefined
		readonly probe: readonly StageResult[] | undefined
		readonly filed: MemoryCommitResult | undefined
		readonly usage: TokenUsage | undefined
		readonly prefix: CortexTurnResult['prefix']
		readonly errors: readonly string[]
	}): CortexTurnResult {
		const status =
			parts.aborted || parts.partial
				? 'stopped'
				: parts.errors.length > 0 && this.#strict
					? 'failed'
					: 'completed'
		return {
			status,
			content: parts.content,
			...(parts.thought !== undefined ? { thought: parts.thought } : {}),
			stages: parts.stages,
			...(parts.recall !== undefined ? { recall: parts.recall } : {}),
			...(parts.dispatch !== undefined ? { dispatch: parts.dispatch } : {}),
			...(parts.narration !== undefined ? { narration: parts.narration } : {}),
			...(parts.readback !== undefined ? { readback: parts.readback } : {}),
			...(parts.probe !== undefined ? { probe: parts.probe } : {}),
			...(parts.filed !== undefined ? { filed: parts.filed } : {}),
			...(parts.usage !== undefined ? { usage: parts.usage } : {}),
			prefix: parts.prefix,
			partial: parts.partial,
			errors: parts.errors,
		}
	}
}
