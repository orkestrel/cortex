import { createAbort, isAbortSignal, linkSignal } from '@orkestrel/abort'
import type { AbortInterface } from '@orkestrel/abort'
import { estimateTokens, isProviderAbortError } from '@orkestrel/agent'
import type {
	ChoiceQuestion,
	JudgeInterface,
	Message,
	ProviderInterface,
	ProviderResult,
} from '@orkestrel/agent'
import { createTokenMeter, isBudget } from '@orkestrel/budget'
import type { BudgetInterface, TokenUsage } from '@orkestrel/budget'
import {
	defaultOption,
	isArray,
	isBoolean,
	isFunction,
	isNonNegativeInteger,
	isNonNegativeNumber,
	isObject,
	isRecord,
	isString,
	optionalOption,
	parseJSON,
	pickDefined,
	requiredOption,
	resolveOptionFields,
} from '@orkestrel/contract'
import { Emitter } from '@orkestrel/emitter'
import type { EmitterErrorHandler, EmitterHooks, EmitterInterface } from '@orkestrel/emitter'
import { createPatternMatcher } from '@orkestrel/intake'
import type { IntakeInterface } from '@orkestrel/intake'
import { createNarrator } from '@orkestrel/interpret'
import type { InterpretInterface, Interpretation, NarratorInterface } from '@orkestrel/interpret'
import type { MemoryCommitResult, MemoryForgetOptions, MemoryInterface } from '@orkestrel/memory'
import type { Draft, StageResult } from '@orkestrel/probe'
import { createProgramManager } from '@orkestrel/program'
import type { ProgramManagerInterface } from '@orkestrel/program'
import {
	createDeductiveReasoner,
	createEvaluator,
	createLogicalReasoner,
	createQuantitativeReasoner,
	createReason,
	createSymbolicReasoner,
} from '@orkestrel/reason'
import type { Definition, ReasonInterface, ReasonResult } from '@orkestrel/reason'
import { createToolManager } from '@orkestrel/tool'
import type { ToolManagerInterface, ToolResult } from '@orkestrel/tool'
import type {
	WorkflowResult,
	WorkflowRunOptions,
	WorkflowRunnerInterface,
} from '@orkestrel/workflow'
import {
	CORTEX_BASE_CUE_PATTERN,
	CORTEX_CONTRACTS,
	CORTEX_DEFAULT_CAPACITY,
	CORTEX_DEFAULT_ROUTE_FLOOR,
	CORTEX_DEFAULT_TURNS,
	CORTEX_DIRECT_SAMPLER,
	CORTEX_ESCALATION_FLOOR,
	CORTEX_FIX_LIMIT,
	CORTEX_HISTORY_BLOCK,
	CORTEX_HOLD_CUE_PATTERN,
	CORTEX_INJECTION_PATTERNS,
	CORTEX_NEUTRAL_SAMPLER,
	CORTEX_NUMERIC_POLICY_PATTERN,
	CORTEX_PREFIX_LIMIT,
	CORTEX_REASON_BRANCH_SCHEMAS,
	CORTEX_REASON_CLOSURE,
	CORTEX_RECALL_LIMIT,
	CORTEX_ROUTE_QUESTION,
	CORTEX_SCHEMAS,
} from '../constants.js'
import { CortexDispatcher } from '../dispatchers/CortexDispatcher.js'
import { CortexError, isCortexError, refuseCortexOption } from '../errors.js'
import { createCortexIntake } from '../factories.js'
import {
	buildPrefixMessages,
	collectAccountNumbers,
	computePrefixDigest,
	evaluateClaimGround,
	executeReasonPlan,
	extractCodeDrafts,
	formatToolContent,
	inspectPayloadTaint,
	mergeCodeDrafts,
	mergeUsage,
	prepareClaimCommit,
	renderReasonAccount,
	scanReadbackText,
	scanReplyArtifacts,
	scanThoughtChannel,
	settleClaimRevision,
} from '../helpers.js'
import { CortexRecallBridge } from '../recalls/CortexRecallBridge.js'
import type {
	CortexAdapterMap,
	CortexAdmitted,
	CortexClosureRule,
	CortexContractKey,
	CortexContractResult,
	CortexDefinitionRegistry,
	CortexEventMap,
	CortexInterface,
	CortexMode,
	CortexNarrateMode,
	CortexOptions,
	CortexPassRecord,
	CortexPassRole,
	CortexPrefixOptions,
	CortexProbeClaim,
	CortexProbePortInterface,
	CortexProbeVerdict,
	CortexReadbackReport,
	CortexRecallBridgeOptions,
	CortexRecallResult,
	CortexResidencyInterface,
	CortexRouteDecision,
	CortexStage,
	CortexStageRecord,
	CortexState,
	CortexTargetRegistry,
	CortexTurnEvent,
	CortexTurnInput,
	CortexTurnOptions,
	CortexTurnResult,
	CortexTurnRoute,
	CortexWorkflowRegistry,
} from '../types.js'
import {
	isCortexContractKey,
	isCortexMode,
	isCortexNarrateMode,
	isCortexProbePort,
	isCortexResidency,
	isCortexTurnRoute,
} from '../validators.js'

/**
 * Orchestrates the eight-stage cognitive turn cycle over injected `@orkestrel/*` contracts.
 *
 * @remarks
 * Executes `intake -> route -> recall -> interpret -> generate -> prove -> narrate -> file`
 * with single-turn concurrency protection, live delta streaming, `CORTEX_ROUTE_QUESTION` routing,
 * closed deterministic dispatch (including `@orkestrel/program` `kind: 'apply'` and
 * `@orkestrel/workflow` `route: 'delegate'`), bounded probe inspection and repair (`fix@3`),
 * default deterministic narration (`narrate: 'deterministic'`), and atomic episode filing.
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
	readonly #direct: ProviderInterface | undefined
	readonly #judge: JudgeInterface | undefined
	readonly #memory: MemoryInterface
	readonly #intake: IntakeInterface
	readonly #ownsIntake: boolean
	readonly #interpret: InterpretInterface | undefined
	readonly #programs: ProgramManagerInterface
	readonly #ownsPrograms: boolean
	readonly #reason: ReasonInterface
	readonly #narrator: NarratorInterface
	readonly #tools: ToolManagerInterface
	readonly #ownsTools: boolean
	readonly #runner: WorkflowRunnerInterface | undefined
	readonly #workflows: CortexWorkflowRegistry | undefined
	readonly #registry: CortexDefinitionRegistry | undefined
	readonly #targets: CortexTargetRegistry | undefined
	readonly #residency: CortexResidencyInterface | undefined
	readonly #probe: CortexProbePortInterface | undefined
	readonly #budget: BudgetInterface<TokenUsage> | undefined
	readonly #allowance: BudgetInterface<TokenUsage> | undefined
	readonly #workflow: WorkflowRunOptions | undefined
	readonly #adapters: CortexAdapterMap
	readonly #narration: CortexNarrateMode
	readonly #floor: number
	readonly #turns: number
	readonly #question: ChoiceQuestion
	readonly #prefix: CortexPrefixOptions
	readonly #strict: boolean
	readonly #fix: number
	readonly #dispatcher: CortexDispatcher
	readonly #bridge: CortexRecallBridge
	readonly #hasVectorStore: boolean
	readonly #evaluator = createEvaluator()
	readonly #matcher = createPatternMatcher(CORTEX_INJECTION_PATTERNS, {
		longest: true,
		boundary: true,
	})
	readonly #active = new Set<AbortController>()
	readonly #inflight = new Set<Promise<void>>()
	#residencyQueue: Promise<void> = Promise.resolve()
	#destroyPromise: Promise<void> | undefined
	#lastInterpret: Interpretation | undefined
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
				direct: optionalOption(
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
				interpret: optionalOption(
					(value: unknown): value is InterpretInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'interpret')),
				),
				programs: optionalOption(
					(value: unknown): value is ProgramManagerInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'program')),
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
				runner: optionalOption(
					(value: unknown): value is WorkflowRunnerInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'execute')),
				),
				workflows: optionalOption(
					(value: unknown): value is CortexWorkflowRegistry => value instanceof Map,
				),
				registry: optionalOption(
					(value: unknown): value is CortexDefinitionRegistry => value instanceof Map,
				),
				targets: optionalOption((value: unknown): value is CortexTargetRegistry => isObject(value)),
				residency: optionalOption(isCortexResidency),
				probe: optionalOption(isCortexProbePort),
				budget: optionalOption((value: unknown): value is BudgetInterface<TokenUsage> =>
					isBudget(value),
				),
				allowance: optionalOption((value: unknown): value is BudgetInterface<TokenUsage> =>
					isBudget(value),
				),
				workflow: optionalOption((value: unknown): value is WorkflowRunOptions => isRecord(value)),
				adapters: optionalOption((value: unknown): value is CortexAdapterMap => isRecord(value)),
				narrate: defaultOption(isCortexNarrateMode, 'deterministic'),
				floor: defaultOption(
					(value: unknown): value is number => isNonNegativeNumber(value) && value <= 1,
					CORTEX_DEFAULT_ROUTE_FLOOR,
				),
				turns: defaultOption(
					(value: unknown): value is number => isNonNegativeInteger(value) && value >= 1,
					CORTEX_DEFAULT_TURNS,
				),
				question: optionalOption(
					(value: unknown): value is ChoiceQuestion =>
						isRecord(value) && Reflect.get(value, 'form') === 'choice',
				),
				prefix: optionalOption((value: unknown): value is CortexPrefixOptions => isRecord(value)),
				recall: optionalOption((value: unknown): value is CortexRecallBridgeOptions =>
					isRecord(value),
				),
				signal: optionalOption(isAbortSignal),
				strict: defaultOption(isBoolean, true),
				fix: defaultOption(
					(value: unknown): value is number => isNonNegativeInteger(value) && value >= 1,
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
		this.#direct = resolved.direct
		this.#judge = resolved.judge
		this.#memory = resolved.memory
		this.#ownsIntake = resolved.intake === undefined
		this.#intake = resolved.intake ?? createCortexIntake()
		this.#interpret = resolved.interpret
		this.#ownsPrograms = resolved.programs === undefined
		this.#programs = resolved.programs ?? createProgramManager()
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
		this.#ownsTools = resolved.tools === undefined
		this.#tools = resolved.tools ?? createToolManager()
		this.#runner = resolved.runner
		this.#workflows = resolved.workflows
		this.#registry = resolved.registry
		this.#targets = resolved.targets
		this.#residency = resolved.residency
		this.#probe = resolved.probe
		this.#budget = resolved.budget
		this.#allowance = resolved.allowance
		this.#workflow = resolved.workflow
		this.#adapters = resolved.adapters ?? {}
		this.#narration = resolved.narrate
		this.#floor = resolved.floor
		this.#turns = resolved.turns
		this.#question = resolved.question ?? CORTEX_ROUTE_QUESTION
		this.#prefix = {
			limit: resolved.prefix?.limit ?? CORTEX_PREFIX_LIMIT,
			recall: resolved.prefix?.recall ?? CORTEX_RECALL_LIMIT,
			block: resolved.prefix?.block ?? CORTEX_HISTORY_BLOCK,
			capacity: resolved.prefix?.capacity ?? CORTEX_DEFAULT_CAPACITY,
			...(resolved.prefix?.budget !== undefined ? { budget: resolved.prefix.budget } : {}),
		}
		this.#strict = resolved.strict
		this.#fix = resolved.fix
		this.#mode = resolved.residency?.mode ?? 'chat'
		this.#dispatcher = new CortexDispatcher({
			intake: this.#intake,
			programs: this.#programs,
			reason: this.#reason,
			narrator: this.#narrator,
			memory: this.#memory,
			...(this.#targets !== undefined ? { targets: this.#targets } : {}),
		})
		this.#hasVectorStore = resolved.recall?.store !== undefined
		this.#bridge = new CortexRecallBridge(this.#memory, resolved.recall)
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

	get interpret(): InterpretInterface | undefined {
		return this.#interpret
	}

	get programs(): ProgramManagerInterface {
		return this.#programs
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

	get runner(): WorkflowRunnerInterface | undefined {
		return this.#runner
	}

	get residency(): CortexResidencyInterface | undefined {
		return this.#residency
	}

	get schemas(): Readonly<Record<CortexContractKey, Readonly<Record<string, unknown>>>> {
		return CORTEX_SCHEMAS
	}

	/** Executes one eight-stage cognitive turn and resolves with the final turn result. */
	async generate(input: CortexTurnInput, options?: CortexTurnOptions): Promise<CortexTurnResult> {
		const iterator = this.stream(input, options)
		for (;;) {
			const next = await iterator.next()
			if (next.done) return next.value
		}
	}

	/** Streams events for one eight-stage cognitive turn and returns the final turn result. */
	async *stream(
		input: CortexTurnInput,
		options?: CortexTurnOptions,
	): AsyncGenerator<CortexTurnEvent, CortexTurnResult> {
		this.#assertOpen()
		if (this.#active.size > 0) {
			throw new CortexError('A cognitive turn is already active on this cortex instance.', {
				code: 'CONCURRENCY',
			})
		}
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
		if (options?.narrate !== undefined && !isCortexNarrateMode(options.narrate)) {
			throw new CortexError(`Unsupported narrate mode ${String(options.narrate)}.`, {
				code: 'ARGUMENT',
			})
		}
		if (
			options?.floor !== undefined &&
			(!isNonNegativeNumber(options.floor) || options.floor > 1)
		) {
			throw new CortexError(`Invalid route floor ${String(options.floor)}.`, {
				code: 'ARGUMENT',
			})
		}
		if (
			options?.turns !== undefined &&
			(!isNonNegativeInteger(options.turns) || options.turns < 1)
		) {
			throw new CortexError(`Invalid turn limit ${String(options.turns)}.`, {
				code: 'ARGUMENT',
			})
		}
		if (options?.fix !== undefined && (!isNonNegativeInteger(options.fix) || options.fix < 1)) {
			throw new CortexError(`Invalid fix limit ${String(options.fix)}.`, {
				code: 'ARGUMENT',
			})
		}
		const controller = new AbortController()
		this.#active.add(controller)
		this.#state = 'active'
		const inflightGate: { resolve: (() => void) | undefined } = { resolve: undefined }
		const inflightPromise = new Promise<void>((resolve) => {
			inflightGate.resolve = resolve
		})
		this.#inflight.add(inflightPromise)
		const baseSignal = linkSignal(this.#abort.signal, options?.signal)
		const turnSignal = linkSignal(baseSignal, controller.signal)
		const stages: CortexStageRecord[] = []
		const passes: CortexPassRecord[] = []
		const toolResults: ToolResult[] = []
		const errors: string[] = []
		const startedAt = performance.now()
		const episodeId = crypto.randomUUID()
		const fallbackPrefix = {
			id: `${input.conversation.id}:system`,
			pinned: true,
			digest: computePrefixDigest(input.system),
			tokens: 0,
			evicted: 0,
			recollections: [],
		}
		const tracker: {
			swapped: boolean
			routeDecision: CortexRouteDecision | undefined
			dispatch: CortexContractResult | undefined
			totalUsage: TokenUsage | undefined
			workflowOutcome: WorkflowResult | undefined
			proven: boolean | undefined
			verdict: CortexProbeVerdict | undefined
			partial: boolean
			admissionFailed: boolean
			moduleDrafts: readonly Draft[]
			content: string
			thought: string | undefined
		} = {
			swapped: false,
			routeDecision: undefined,
			dispatch: undefined,
			totalUsage: undefined,
			workflowOutcome: undefined,
			proven: undefined,
			verdict: undefined,
			partial: false,
			admissionFailed: false,
			moduleDrafts: [],
			content: '',
			thought: undefined,
		}
		try {
			this.#appendUserRequest(input)
			this.#emitter.emit('turn', input)

			// Stage 1: intake (route-only for user input; never executed as model payload)
			const intakeStart = performance.now()
			const stageOne = this.#dispatcher.admit(input.request.content, options?.contract)
			const turnHint = stageOne?.key === 'turn' ? stageOne : undefined
			const intakeRecord = this.#recordStage(
				'intake',
				'completed',
				intakeStart,
				turnHint !== undefined ? 'turn' : 'prose',
			)
			stages.push(intakeRecord)
			yield { phase: 'stage', record: intakeRecord }

			// Stage 2: route
			const routeStart = performance.now()
			if (options?.mode !== undefined && this.#residency !== undefined && !tracker.swapped) {
				await this.#enterResidency(options.mode, turnSignal)
				tracker.swapped = true
			}
			const routed = await this.#resolveRoute(input, options, turnHint, turnSignal)
			tracker.routeDecision = routed.decision
			if (routed.dispatch !== undefined) yield { phase: 'dispatch', result: routed.dispatch }
			this.#emitter.emit('route', routed.decision)
			const activeContract = this.#resolveActiveContract(
				routed.decision.route,
				options?.contract ?? routed.contract,
			)
			const activeSchema =
				options?.schema ??
				(activeContract !== undefined ? CORTEX_SCHEMAS[activeContract] : undefined)
			const activeAdapter = this.#resolveActiveAdapter(
				routed.decision.route,
				activeContract,
				options?.adapter,
			)
			if (
				!tracker.swapped &&
				this.#residency !== undefined &&
				activeAdapter !== undefined &&
				(isString(activeAdapter) || activeAdapter.length > 0) &&
				this.mode === 'chat'
			) {
				await this.#enterResidency('switch', turnSignal)
				tracker.swapped = true
				await this.#enterResidency('chat', turnSignal)
			}
			const routeRecord = this.#recordStage('route', 'completed', routeStart, routed.decision.route)
			stages.push(routeRecord)
			yield { phase: 'stage', record: routeRecord }

			// Stage 3: recall
			const recallStart = performance.now()
			const recall = await this.#recall(input, turnSignal)
			const recallRecord = this.#recordStage(
				'recall',
				recall !== undefined ? 'completed' : 'skipped',
				recallStart,
				recall !== undefined ? `${String(recall.recollection.entries.length)} entries` : 'none',
			)
			stages.push(recallRecord)
			yield { phase: 'stage', record: recallRecord }

			// Stage 4: interpret
			const interpretStart = performance.now()
			if (this.#interpret !== undefined && !turnSignal.aborted) {
				this.#lastInterpret = this.#interpret.interpret(
					input.request.content,
					this.#lastInterpret !== undefined ? { previous: this.#lastInterpret } : undefined,
				)
			}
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

			// Stage 5: generate (live unbuffered streaming + workflow delegation + tool loop)
			const generateStart = performance.now()
			const budget = options?.budget ?? this.#budget
			const allowance = options?.allowance ?? this.#allowance
			const maxTurns = options?.turns ?? this.#turns
			const genState: { modelAdmitted: CortexAdmitted | undefined } = { modelAdmitted: undefined }
			if (turnSignal.aborted) {
				tracker.partial = true
			} else if (
				routed.decision.route === 'delegate' &&
				routed.decision.admitted &&
				routed.decision.decision !== 'defer'
			) {
				const delegated = await this.#delegate(input, options, routed.decision, turnSignal, budget)
				tracker.workflowOutcome = delegated.workflow
				if (delegated.content.length > 0) tracker.content = delegated.content
				if (delegated.error !== undefined) errors.push(delegated.error)
			} else {
				const passRole: CortexPassRole = activeContract !== undefined ? 'plan' : 'direct'
				const turnProvider =
					passRole === 'direct' && activeSchema === undefined && this.#direct !== undefined
						? this.#direct
						: this.#provider
				const activeClosure: CortexClosureRule | undefined =
					activeContract === 'reason' && options?.schema === undefined
						? CORTEX_REASON_CLOSURE
						: undefined
				const current: Message[] = [...builtPrompt.messages]
				for (let step = 0; step <= maxTurns; step += 1) {
					const role: CortexPassRole = step === 0 ? passRole : 'tool'
					const passStart = performance.now()
					const passState: {
						firstDelta: number | undefined
						result: ProviderResult | undefined
						aborted: boolean
					} = { firstDelta: undefined, result: undefined, aborted: false }
					const meter =
						allowance !== undefined
							? createTokenMeter({ budget: allowance, estimator: estimateTokens })
							: undefined
					const activeSampler =
						activeSchema !== undefined || activeClosure !== undefined || step > 0
							? CORTEX_NEUTRAL_SAMPLER
							: this.#direct === undefined
								? CORTEX_DIRECT_SAMPLER
								: undefined
					const genOptions = pickDefined({
						think: options?.think,
						adapter: activeAdapter,
						schema: activeSchema,
						closure: activeClosure,
						sampler: activeSampler,
					})
					const generator = turnProvider.stream(
						current,
						turnSignal,
						this.#tools.definitions(),
						Object.keys(genOptions).length > 0 ? genOptions : undefined,
					)
					const genLoop = { done: false }
					try {
						for (;;) {
							const next = await generator.next()
							if (next.done) {
								genLoop.done = true
								passState.result = next.value
								break
							}
							if (passState.firstDelta === undefined) {
								passState.firstDelta = performance.now() - passStart
							}
							yield { phase: 'delta', pass: passes.length, delta: next.value }
							if (meter !== undefined && next.value.channel === 'content') {
								meter.charge(next.value.text)
								if (allowance?.exhausted === true) {
									controller.abort('budget')
									genLoop.done = true
									await generator.return({ content: '' }).catch(() => undefined)
									throw new CortexError('Token allowance exhausted during generation.', {
										code: 'BUDGET',
									})
								}
							}
						}
					} catch (error) {
						if (isProviderAbortError(error)) {
							passState.result = error.partial
							passState.aborted = true
							tracker.partial = true
						} else {
							throw error
						}
					} finally {
						if (!genLoop.done) {
							genLoop.done = true
							await generator.return({ content: '' }).catch(() => undefined)
						}
					}
					const passElapsed = Math.max(0, performance.now() - passStart)
					const served = passState.result?.adapter
					const passUsage = passState.result?.usage
					if (passUsage !== undefined && budget !== undefined) budget.consume(passUsage)
					tracker.totalUsage = mergeUsage(tracker.totalUsage, passUsage)
					const passRecord: CortexPassRecord = {
						index: passes.length,
						role,
						...(activeContract !== undefined ? { contract: activeContract } : {}),
						...(activeAdapter !== undefined ? { adapter: activeAdapter } : {}),
						...(served !== undefined ? { served } : {}),
						...(passState.firstDelta !== undefined ? { first: passState.firstDelta } : {}),
						elapsed: passElapsed,
						...(passUsage !== undefined ? { usage: passUsage } : {}),
					}
					passes.push(passRecord)
					yield { phase: 'pass', pass: passRecord }
					tracker.content = passState.result?.content ?? ''
					tracker.thought = passState.result?.thinking
					if (passState.aborted || turnSignal.aborted) {
						tracker.partial = true
						break
					}
					const calls = passState.result?.tools
					if (calls === undefined || calls.length === 0 || step >= maxTurns) break
					current.push({
						id: `${this.#id}:assistant:${String(step)}`,
						role: 'assistant',
						content: tracker.content,
						calls,
					})
					for (const call of calls) {
						yield { phase: 'call', call }
						const result = await this.#tools.execute(call, { signal: turnSignal })
						toolResults.push(result)
						yield { phase: 'tool', call, result }
						current.push({
							id: `${this.#id}:tool:${call.id}`,
							role: 'tool',
							call: call.id,
							content: formatToolContent(result),
						})
					}
				}
				genState.modelAdmitted = this.#admitFromOutput(tracker.content, activeContract)
				if (genState.modelAdmitted !== undefined) {
					yield {
						phase: 'plan',
						contract: genState.modelAdmitted.key,
						payload: genState.modelAdmitted.payload,
					}
				} else if (activeContract !== undefined && !turnSignal.aborted && !tracker.partial) {
					const reason =
						parseJSON(tracker.content) === undefined
							? `contract ${activeContract} output is not JSON`
							: `contract ${activeContract} output failed admission`
					errors.push(reason)
					tracker.admissionFailed = true
					tracker.content = `Cannot execute ${activeContract}: ${reason}.`
				}
				if (tracker.thought !== undefined && tracker.thought.length > 0) {
					const thoughtCheck = scanThoughtChannel(
						input.request.content,
						tracker.thought,
						genState.modelAdmitted?.key === 'reason' && 'kind' in genState.modelAdmitted.payload
							? genState.modelAdmitted.payload
							: undefined,
					)
					if (!thoughtCheck.passed) errors.push(...thoughtCheck.errors)
				}
			}
			const generateRecord = this.#recordStage(
				'generate',
				tracker.partial ? 'stopped' : 'completed',
				generateStart,
				`${String(estimateTokens(tracker.content))} tok`,
			)
			stages.push(generateRecord)
			yield { phase: 'stage', record: generateRecord }

			// Stage 6: prove (unified dispatcher / executeReasonPlan + 1 bounded reason retry + probe inspection & repair)
			const proveStart = performance.now()
			const initialProved = await this.#dispatch(
				genState.modelAdmitted,
				routed.dispatch,
				input,
				episodeId,
				turnSignal,
				recall,
			)
			const proved =
				initialProved.dispatch?.contract === 'reason' &&
				initialProved.dispatch.category !== 'apply' &&
				!initialProved.dispatch.passed &&
				genState.modelAdmitted?.key === 'reason' &&
				!turnSignal.aborted
					? await this.#retryReasonDispatch({
							category: initialProved.dispatch.category,
							priorErrors: initialProved.dispatch.errors,
							messages: builtPrompt.messages,
							adapter: activeAdapter,
							closure: options?.schema === undefined ? CORTEX_REASON_CLOSURE : undefined,
							think: options?.think,
							input,
							episodeId,
							signal: turnSignal,
							recall,
							passes,
							budget,
							fallback: initialProved,
						})
					: initialProved
			tracker.dispatch = proved.dispatch
			if (proved.dispatch !== undefined && proved.dispatch.errors.length > 0) {
				errors.push(...proved.dispatch.errors)
			}
			if (proved.dispatch?.contract === 'turn' && proved.dispatch !== routed.dispatch) {
				const turnDecision = proved.dispatch.decision
				const floor = options?.floor ?? this.#floor
				const failClosed: CortexRouteDecision =
					(routed.headRoute === 'hold' && (routed.headScore ?? 0) >= floor) ||
					turnDecision.route === 'hold'
						? {
								admitted: false,
								route: 'hold',
								decision: 'defer',
								target:
									turnDecision.route === 'hold' && turnDecision.target !== undefined
										? turnDecision.target
										: 'approval.gate',
								escalated: true,
								errors: turnDecision.errors,
							}
						: (routed.headRoute === 'clarify' && (routed.headScore ?? 0) >= floor) ||
							  turnDecision.route === 'clarify'
							? {
									admitted: false,
									route: 'clarify',
									decision: 'defer',
									escalated: true,
									errors: turnDecision.errors,
								}
							: turnDecision
				tracker.routeDecision = failClosed
				if (
					failClosed.route === 'delegate' &&
					failClosed.admitted &&
					failClosed.decision !== 'defer' &&
					!turnSignal.aborted
				) {
					const delegated = await this.#delegate(input, options, failClosed, turnSignal, budget)
					tracker.workflowOutcome = delegated.workflow
					if (delegated.content.length > 0) tracker.content = delegated.content
					if (delegated.error !== undefined) errors.push(delegated.error)
				}
			}
			if (
				proved.dispatch !== undefined &&
				proved.dispatch !== routed.dispatch &&
				proved.claimPlan === undefined
			) {
				yield { phase: 'dispatch', result: proved.dispatch }
			}
			if (proved.dispatch?.contract === 'module') {
				if (proved.dispatch.errors.length === 0 && proved.dispatch.drafts.ts.text.length > 0) {
					tracker.moduleDrafts = [proved.dispatch.drafts.ts]
				} else if (proved.dispatch.errors.length > 0) {
					tracker.admissionFailed = true
					tracker.content = `Cannot emit module ${proved.dispatch.module}: ${proved.dispatch.errors.join('; ')}.`
				}
			}
			const probeDrafts =
				input.files !== undefined && input.files.length > 0
					? input.files
					: tracker.moduleDrafts.length > 0
						? tracker.moduleDrafts
						: this.#probe !== undefined
							? extractCodeDrafts(tracker.content)
							: []
			const probeOutcome =
				!turnSignal.aborted &&
				this.#probe !== undefined &&
				(probeDrafts.length > 0 || input.claim !== undefined)
					? await this.#attemptProbe({
							files: probeDrafts,
							claim: input.claim,
							messages: builtPrompt.messages,
							attempt: 0,
							limit: Math.max(1, options?.fix ?? this.#fix),
							signal: turnSignal,
							results: [],
							latestContent: undefined,
							passes,
							budget,
						})
					: undefined
			if (probeOutcome !== undefined) {
				tracker.verdict = probeOutcome.verdict
				tracker.proven = probeOutcome.proven
				if (probeOutcome.content !== undefined) tracker.content = probeOutcome.content
				tracker.totalUsage = mergeUsage(tracker.totalUsage, probeOutcome.usage)
				errors.push(...probeOutcome.errors)
				this.#emitter.emit('prove', probeOutcome.results)
				yield {
					phase: 'prove',
					results: probeOutcome.results,
					...(probeOutcome.verdict !== undefined ? { verdict: probeOutcome.verdict } : {}),
				}
			}
			const proveResults = probeOutcome?.results
			const proveStatus =
				proved.dispatch !== undefined || proveResults !== undefined ? 'completed' : 'skipped'
			const proveRecord = this.#recordStage('prove', proveStatus, proveStart, proveStatus)
			stages.push(proveRecord)
			yield { phase: 'stage', record: proveRecord }

			// Stage 7: narrate (default deterministic 0ms; opt-in model pass with non-failing fallback)
			const narrateStart = performance.now()
			const narrateMode = options?.narrate ?? this.#narration
			const narrated = await this.#narrate({
				mode: narrateMode,
				dispatch: proved.dispatch,
				settled: proved.settled,
				hasWorkflow: tracker.workflowOutcome !== undefined,
				hasAdapterOverride: options?.adapter !== undefined,
				content: tracker.content,
				messages: builtPrompt.messages,
				signal: turnSignal,
				passes,
				budget,
			})
			tracker.content = narrated.content
			tracker.totalUsage = mergeUsage(tracker.totalUsage, narrated.usage)
			if (!turnSignal.aborted && !tracker.admissionFailed && tracker.content.length > 0) {
				input.conversation.add({ role: 'assistant', content: tracker.content })
			}
			const narrateRecord = this.#recordStage(
				'narrate',
				narrated.narration !== undefined || proved.dispatch !== undefined ? 'completed' : 'skipped',
				narrateStart,
				narrated.readback !== undefined
					? narrated.readback.passed
						? 'verified'
						: 'fallback'
					: narrateMode,
			)
			stages.push(narrateRecord)
			yield { phase: 'stage', record: narrateRecord }

			// Stage 8: file (single atomic episode + claim commit using pre-minted episodeId)
			const fileStart = performance.now()
			const fileOutcome = await this.#file(
				input,
				episodeId,
				tracker.routeDecision?.route ?? routed.decision.route,
				builtPrompt.state.digest,
				startedAt,
				errors,
				proved.claimPlan,
				proved.dispatch?.contract === 'claims' ? proved.dispatch : undefined,
				turnSignal,
				tracker.partial,
			)
			const filed = fileOutcome.filed
			const settledDispatch =
				fileOutcome.dispatch ?? (proved.claimPlan !== undefined ? proved.dispatch : undefined)
			if (settledDispatch !== undefined) {
				tracker.dispatch = settledDispatch
				this.#emitter.emit('dispatch', settledDispatch)
				yield { phase: 'dispatch', result: settledDispatch }
			}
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
				partial: tracker.partial,
				content: tracker.content,
				thought: tracker.thought,
				route: tracker.routeDecision,
				stages,
				passes,
				tools: toolResults,
				workflow: tracker.workflowOutcome,
				recall,
				dispatch: tracker.dispatch,
				narration: narrated.narration,
				readback: narrated.readback,
				probe: proveResults,
				proven: tracker.proven,
				verdict: tracker.verdict,
				episode: filed !== undefined ? episodeId : undefined,
				filed,
				usage: tracker.totalUsage,
				prefix: builtPrompt.state,
				errors,
			})
			yield { phase: 'complete', result: finalResult }
			return finalResult
		} catch (error) {
			errors.push(error instanceof Error ? error.message : String(error))
			this.#emitter.emit('error', error)
			if (
				this.#strict &&
				(!turnSignal.aborted || (isCortexError(error) && error.code === 'BUDGET'))
			) {
				throw error
			}
			const fallbackResult = this.#buildTurnResult({
				aborted: turnSignal.aborted,
				partial: turnSignal.aborted || tracker.partial,
				content: tracker.content,
				thought: tracker.thought,
				route: tracker.routeDecision,
				stages,
				passes,
				tools: toolResults,
				workflow: tracker.workflowOutcome,
				recall: undefined,
				dispatch: undefined,
				narration: undefined,
				readback: undefined,
				probe: undefined,
				proven: tracker.proven,
				verdict: tracker.verdict,
				episode: undefined,
				filed: undefined,
				usage: tracker.totalUsage,
				prefix: fallbackPrefix,
				errors,
			})
			yield { phase: 'complete', result: fallbackResult }
			return fallbackResult
		} finally {
			this.#active.delete(controller)
			this.#restoreIdle()
			this.#inflight.delete(inflightPromise)
			inflightGate.resolve?.()
		}
	}

	/** Transitions the orchestrator and optional residency controller into the requested mode. */
	async enter(mode: CortexMode, signal?: AbortSignal): Promise<void> {
		this.#assertOpen()
		if (!isCortexMode(mode)) {
			throw new CortexError(`Unsupported residency mode ${String(mode)}.`, { code: 'ARGUMENT' })
		}
		await this.#enterResidency(mode, signal)
	}

	/** Delegates subject erasure to memory and emits a `forget` event. */
	async forget(subject: string, options?: MemoryForgetOptions): Promise<void> {
		this.#assertOpen()
		await this.#memory.forget(subject, options)
		this.#emitter.emit('forget', subject)
	}

	/** Aborts every active cognitive turn controller with the supplied reason. */
	abort(reason?: unknown): void {
		for (const controller of this.#active) {
			controller.abort(reason)
		}
	}

	/** Clears transient interpretation state while preserving stored memory beliefs and emits `clear`. */
	clear(): void {
		this.#assertOpen()
		this.#lastInterpret = undefined
		this.#emitter.emit('clear')
	}

	/** Closes the orchestrator, aborts and drains active turns, and disposes owned dependencies once. */
	destroy(): Promise<void> {
		if (this.#destroyPromise !== undefined) return this.#destroyPromise
		this.#state = 'closed'
		this.abort('destroy')
		this.#abort.abort('destroy')
		this.#destroyPromise = this.#finishDestroy()
		return this.#destroyPromise
	}

	async #finishDestroy(): Promise<void> {
		if (this.#inflight.size > 0) {
			await Promise.allSettled([...this.#inflight])
		}
		await this.#residencyQueue
		this.#active.clear()
		this.#lastInterpret = undefined
		if (this.#ownsIntake) this.#dispatcher.destroy()
		if (this.#ownsPrograms) this.#programs.destroy()
		if (this.#ownsTools) this.#tools.destroy()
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

	#enterResidency(mode: CortexMode, signal?: AbortSignal): Promise<void> {
		if (this.#state === 'closed') {
			return Promise.reject(new CortexError('Cortex instance is closed.', { code: 'DESTROYED' }))
		}
		if (signal?.aborted === true) {
			return Promise.reject(
				new CortexError('Residency transition aborted before start.', {
					code: 'ABORT',
					cause: signal.reason,
				}),
			)
		}
		const run = this.#residencyQueue.then(() => this.#applyResidency(mode, signal))
		this.#residencyQueue = run.catch(() => undefined)
		return run
	}

	async #applyResidency(mode: CortexMode, signal?: AbortSignal): Promise<void> {
		this.#assertOpen()
		if (signal !== undefined && Reflect.get(signal, 'aborted') === true) {
			throw new CortexError('Residency transition aborted.', {
				code: 'ABORT',
				cause: signal.reason,
			})
		}
		if (this.#residency !== undefined) {
			await this.#residency.enter(mode, signal)
		}
		this.#assertOpen()
		if (signal !== undefined && Reflect.get(signal, 'aborted') === true) {
			throw new CortexError('Residency transition aborted.', {
				code: 'ABORT',
				cause: signal.reason,
			})
		}
		this.#mode = mode
		this.#emitter.emit('mode', mode)
	}

	#appendUserRequest(input: CortexTurnInput): void {
		if (input.request.role === 'system') return
		const incumbent = input.conversation.messages()
		const last = incumbent.length > 0 ? incumbent[incumbent.length - 1] : undefined
		if (
			last !== undefined &&
			last.role === input.request.role &&
			last.content === input.request.content
		) {
			return
		}
		input.conversation.add({ role: input.request.role, content: input.request.content })
	}

	#recordStage(
		stage: CortexStage,
		status: CortexStageRecord['status'],
		started: number,
		summary?: string,
	): CortexStageRecord {
		const record: CortexStageRecord = {
			stage,
			status,
			elapsed: Math.max(0, performance.now() - started),
			...(summary !== undefined ? { summary } : {}),
		}
		this.#emitter.emit('stage', record)
		return record
	}

	#admitFromOutput(
		output: string,
		contract: CortexContractKey | undefined,
	): CortexAdmitted | undefined {
		if (contract === undefined) return undefined
		const direct = this.#dispatcher.admit(output, contract)
		if (direct !== undefined) return direct
		const parsed = parseJSON(output)
		if (parsed === undefined) return undefined
		const wrapped = JSON.stringify({
			intake: 1,
			contract: CORTEX_CONTRACTS[contract],
			value: parsed,
		})
		return this.#dispatcher.admit(wrapped, contract)
	}

	#resolveActiveContract(
		route: CortexTurnRoute,
		override: CortexContractKey | undefined,
	): CortexContractKey | undefined {
		if (override !== undefined) return override
		if (route === 'tabular' || route === 'reason' || route === 'claims') {
			return route
		}
		if (route === 'adapter') return 'module'
		return undefined
	}

	#resolveActiveAdapter(
		route: CortexTurnRoute,
		contract: CortexContractKey | undefined,
		override: string | readonly string[] | undefined,
	): string | readonly string[] | undefined {
		if (override !== undefined) return override
		const hasAdapters = Object.keys(this.#adapters).length > 0
		if (contract !== undefined) return this.#adapters[contract] ?? (hasAdapters ? [] : undefined)
		if (route === 'adapter') return this.#adapters.module ?? (hasAdapters ? [] : undefined)
		return hasAdapters ? [] : undefined
	}

	async #resolveRoute(
		input: CortexTurnInput,
		options: CortexTurnOptions | undefined,
		turnHint: CortexAdmitted | undefined,
		signal: AbortSignal,
	): Promise<{
		readonly decision: CortexRouteDecision
		readonly dispatch: CortexContractResult | undefined
		readonly contract?: CortexContractKey
		readonly headRoute?: CortexTurnRoute
		readonly headScore?: number
	}> {
		if (turnHint?.key === 'turn') {
			const targets = input.targets ?? this.#targets
			const routed = await this.#dispatcher.execute('turn', turnHint.payload, {
				prompt: input.request.content,
				...(targets !== undefined ? { targets } : {}),
				signal,
			})
			if (routed.contract === 'turn') {
				return { decision: routed.decision, dispatch: routed }
			}
		}
		if (options?.contract !== undefined && options.contract !== 'turn') {
			return {
				decision: {
					admitted: true,
					route: options.contract === 'module' ? 'adapter' : options.contract,
					decision: 'route',
					errors: [],
				},
				dispatch: undefined,
				...(options.contract === 'module' ? { contract: 'module' } : {}),
			}
		}
		if (this.#judge !== undefined && !signal.aborted) {
			const judged = await this.#judge.ask(
				{
					state: input.request.content,
					questions: { route: this.#question },
				},
				signal,
			)
			const answer = judged.answers['route']
			if (answer?.form === 'choice') {
				const top = Object.entries(answer.probabilities).sort(
					(left, right) => right[1] - left[1],
				)[0]
				const floor = options?.floor ?? this.#floor
				if (top !== undefined && top[1] >= floor) {
					const headLabel = top[0]
					const headScore = top[1]
					const headRoute = isCortexTurnRoute(headLabel) ? headLabel : undefined
					const cueHit = CORTEX_HOLD_CUE_PATTERN.test(input.request.content)
					const escalate =
						headLabel === 'turn' ||
						headScore < CORTEX_ESCALATION_FLOOR ||
						headLabel === 'tool' ||
						headLabel === 'delegate' ||
						headLabel === 'hold' ||
						cueHit
					if (escalate) {
						return {
							decision: {
								admitted: true,
								route: headRoute ?? 'direct',
								decision: 'route',
								escalated: true,
								errors: [],
							},
							dispatch: undefined,
							contract: 'turn',
							...(headRoute !== undefined ? { headRoute, headScore } : {}),
						}
					}
					if (headLabel === 'code' || headLabel === 'adapter') {
						return {
							decision: { admitted: true, route: 'adapter', decision: 'route', errors: [] },
							dispatch: undefined,
							contract: 'module',
						}
					}
					if (headRoute !== undefined) {
						return {
							decision: { admitted: true, route: headRoute, decision: 'route', errors: [] },
							dispatch: undefined,
						}
					}
				}
			}
		}
		return {
			decision: { admitted: true, route: 'direct', decision: 'route', errors: [] },
			dispatch: undefined,
		}
	}

	async #resolveRecallSubjects(
		input: CortexTurnInput,
		signal: AbortSignal,
	): Promise<readonly string[]> {
		if (input.subjects !== undefined && input.subjects.length > 0) return input.subjects
		const text = input.request.content.trim()
		if (text.length === 0) return []
		const search = Reflect.get(this.#memory, 'search')
		if (!isFunction(search)) return []
		const result = await Reflect.apply(search, this.#memory, [{ text, limit: 8, signal }])
		if (!isRecord(result)) return []
		const matches = result['matches']
		if (!isArray(matches)) return []
		const subjects: string[] = []
		const seen = new Set<string>()
		for (const entry of matches) {
			if (!isRecord(entry)) continue
			const subject = entry['subject']
			if (isString(subject) && subject.length > 0 && !seen.has(subject)) {
				seen.add(subject)
				subjects.push(subject)
			}
		}
		return subjects
	}

	async #recall(
		input: CortexTurnInput,
		signal: AbortSignal,
	): Promise<CortexRecallResult | undefined> {
		if (signal.aborted) return undefined
		const subjects = await this.#resolveRecallSubjects(input, signal)
		const text = input.request.content.trim()
		const queryVector = this.#hasVectorStore && text.length > 0
		if ((subjects.length === 0 && !queryVector) || signal.aborted) return undefined
		const recall = await this.#bridge.collect(
			{ subjects, signal },
			{
				tokens: this.#prefix.recall ?? CORTEX_RECALL_LIMIT,
				signal,
				...(queryVector ? { text } : {}),
				...(input.filter !== undefined ? { filter: input.filter } : {}),
			},
		)
		if (recall.recollection.entries.length === 0 && subjects.length === 0) return undefined
		this.#emitter.emit('recall', recall)
		return recall
	}

	async #delegate(
		input: CortexTurnInput,
		options: CortexTurnOptions | undefined,
		decision: CortexRouteDecision,
		signal: AbortSignal,
		budget: BudgetInterface<TokenUsage> | undefined,
	): Promise<{
		readonly workflow: WorkflowResult | undefined
		readonly content: string
		readonly error?: string
	}> {
		if (this.#runner === undefined) {
			return {
				workflow: undefined,
				content: 'Host escalation: workflow runner is unavailable.',
				error: 'workflow runner is unavailable',
			}
		}
		const workflows = input.workflows ?? this.#workflows
		if (workflows === undefined || workflows.size === 0) {
			return {
				workflow: undefined,
				content: 'Host escalation: no workflows registered for delegate.',
				error: 'no workflows registered for delegate',
			}
		}
		const definition =
			decision.target !== undefined
				? workflows.get(decision.target)
				: workflows.size === 1
					? workflows.values().next().value
					: undefined
		if (definition === undefined) {
			const error = `workflow target ${decision.target ?? '<unspecified>'} is absent`
			return {
				workflow: undefined,
				content: `Host escalation: ${error}.`,
				error,
			}
		}
		// Precedence: per-turn options.workflow + turn signal/budget override base this.#workflow.
		const runOptions: WorkflowRunOptions = {
			...this.#workflow,
			...options?.workflow,
			signal,
			...(budget !== undefined ? { budget } : {}),
		}
		const result = await this.#runner.execute(definition, runOptions)
		return {
			workflow: result,
			content: `Workflow ${definition.id}: ${result.status}.`,
		}
	}

	async #dispatch(
		modelAdmitted: CortexAdmitted | undefined,
		priorDispatch: CortexContractResult | undefined,
		input: CortexTurnInput,
		episodeId: string,
		signal: AbortSignal,
		recall?: CortexRecallResult,
	): Promise<{
		readonly dispatch: CortexContractResult | undefined
		readonly settled?: {
			readonly definition: Definition
			readonly subject: Readonly<Record<string, unknown>>
			readonly result: ReasonResult
		}
		readonly claimPlan?: Awaited<ReturnType<typeof prepareClaimCommit>>
	}> {
		if (modelAdmitted === undefined) {
			return { dispatch: priorDispatch }
		}
		if (modelAdmitted.key === 'turn' && priorDispatch?.contract === 'turn') {
			return { dispatch: priorDispatch }
		}
		const registry = input.registry ?? this.#registry
		const conversationSources = input.conversation
			.messages()
			.filter((message) => message.role === 'user')
			.map((message) => message.content)
			.join('\n')
		const fallbackSource =
			conversationSources.length > 0 ? conversationSources : input.request.content
		const targets = input.targets ?? this.#targets
		const recollections = recall?.recollection.entries.map((entry) => entry.content)
		const context = {
			prompt: input.request.content,
			...(input.sources !== undefined ? { sources: input.sources } : {}),
			source: input.sources?.[0] ?? fallbackSource,
			...(recollections !== undefined && recollections.length > 0 ? { recollections } : {}),
			...(input.candidate !== undefined ? { candidate: input.candidate } : {}),
			episode: episodeId,
			...(input.limit !== undefined ? { limit: input.limit } : {}),
			...(registry !== undefined ? { registry } : {}),
			...(targets !== undefined ? { targets } : {}),
			signal,
		}
		const extraSources = [
			...(input.sources ?? []),
			...(context.source !== undefined ? [context.source] : []),
			...(recollections ?? []),
		]
		if (modelAdmitted.key === 'reason' && 'kind' in modelAdmitted.payload) {
			const injection = inspectPayloadTaint(
				input.request.content,
				modelAdmitted.payload,
				this.#matcher,
				extraSources,
			)
			if (injection.tainted) {
				const message = `prompt injection tainted field(s): ${injection.fields.join(', ')}`
				const refusal: CortexContractResult = {
					contract: 'reason',
					passed: false,
					refused: true,
					category: modelAdmitted.payload.kind,
					census: {
						passed: false,
						prompt: [],
						covered: [],
						absent: [],
						ungrounded: [],
						unresolved: [],
						unused: [],
						errors: [message],
					},
					account: '',
					prose: '',
					injection,
					errors: [message],
				}
				this.#emitter.emit('dispatch', refusal)
				return { dispatch: refusal }
			}
			const outcome = executeReasonPlan({
				reason: this.#reason,
				narrator: this.#narrator,
				programs: this.#programs,
				payload: modelAdmitted.payload,
				context,
			})
			const dispatch = injection.flagged ? { ...outcome.dispatch, injection } : outcome.dispatch
			this.#emitter.emit('dispatch', dispatch)
			return { ...outcome, dispatch }
		}
		if (
			modelAdmitted.key === 'claims' &&
			'task' in modelAdmitted.payload &&
			modelAdmitted.payload.task === 'revise'
		) {
			const injection = inspectPayloadTaint(
				input.request.content,
				modelAdmitted.payload,
				this.#matcher,
				extraSources,
			)
			if (injection.tainted) {
				const refusal: CortexContractResult = {
					contract: 'claims',
					verdict: { decision: 'reject', reason: 'prompt_injection_taint' },
					injection,
					errors: [`prompt injection tainted field(s): ${injection.fields.join(', ')}`],
				}
				this.#emitter.emit('dispatch', refusal)
				return { dispatch: refusal }
			}
			const source =
				input.sources !== undefined && input.sources.length > 0
					? input.sources.join('\n')
					: fallbackSource
			const verdict = evaluateClaimGround(source, input.candidate ?? {}, modelAdmitted.payload)
			const injExtra = injection.flagged ? { injection } : {}
			if (verdict.decision !== 'accept') {
				const deferred: CortexContractResult = {
					contract: 'claims',
					verdict,
					revision: { status: 'ambiguous' },
					...injExtra,
					errors: [],
				}
				this.#emitter.emit('dispatch', deferred)
				return { dispatch: deferred }
			}
			const claimPlan = await prepareClaimCommit({
				memory: this.#memory,
				source,
				payload: modelAdmitted.payload,
				episode: episodeId,
				signal,
				...(input.limit !== undefined ? { limit: input.limit } : {}),
				evaluator: this.#evaluator,
			})
			return {
				dispatch: { contract: 'claims', verdict, ...injExtra, errors: [] },
				claimPlan,
			}
		}
		if (modelAdmitted.key === 'module') {
			try {
				const executed = await this.#dispatcher.execute(
					modelAdmitted.key,
					modelAdmitted.payload,
					context,
				)
				this.#emitter.emit('dispatch', executed)
				return { dispatch: executed }
			} catch (error) {
				if (isCortexError(error) && error.code === 'CONTRACT') {
					const moduleName =
						'module' in modelAdmitted.payload && typeof modelAdmitted.payload.module === 'string'
							? modelAdmitted.payload.module
							: 'module'
					const refusal: CortexContractResult = {
						contract: 'module',
						module: moduleName,
						drafts: { ts: { path: '', text: '' }, js: { path: '', text: '' } },
						errors: [error.message],
					}
					this.#emitter.emit('dispatch', refusal)
					return { dispatch: refusal }
				}
				throw error
			}
		}
		const executed = await this.#dispatcher.execute(
			modelAdmitted.key,
			modelAdmitted.payload,
			context,
		)
		this.#emitter.emit('dispatch', executed)
		return { dispatch: executed }
	}

	async #attemptProbe(parts: {
		readonly files: readonly Draft[]
		readonly claim: CortexProbeClaim | undefined
		readonly messages: readonly Message[]
		readonly attempt: number
		readonly limit: number
		readonly signal: AbortSignal
		readonly results: readonly StageResult[]
		readonly latestContent: string | undefined
		readonly passes: CortexPassRecord[]
		readonly budget: BudgetInterface<TokenUsage> | undefined
	}): Promise<{
		readonly results: readonly StageResult[]
		readonly verdict: CortexProbeVerdict | undefined
		readonly proven: boolean
		readonly content: string | undefined
		readonly usage: TokenUsage | undefined
		readonly errors: readonly string[]
	}> {
		if (this.#probe === undefined) {
			return {
				results: parts.results,
				verdict: undefined,
				proven: false,
				content: parts.latestContent,
				usage: undefined,
				errors: [],
			}
		}
		const previous = this.mode
		if (parts.attempt === 0 && this.#residency !== undefined && previous !== 'inspect') {
			await this.#enterResidency('inspect', parts.signal)
		}
		try {
			if (parts.attempt === 0 && parts.claim !== undefined && this.#probe.prove !== undefined) {
				const verdict = await this.#probe.prove(parts.claim, parts.signal)
				const hasInstrument =
					verdict.case.some((stage) =>
						stage.issues.some((issue) => issue.origin === 'instrument'),
					) ||
					verdict.control.some((stage) =>
						stage.issues.some((issue) => issue.origin === 'instrument'),
					)
				const hasClaimant = verdict.case.some((stage) =>
					stage.issues.some((issue) => issue.origin === 'claimant'),
				)
				const proven =
					!hasInstrument &&
					!hasClaimant &&
					verdict.receipt !== undefined &&
					verdict.receipt.length > 0
				return {
					results: [...parts.results, ...verdict.case],
					verdict,
					proven,
					content: parts.latestContent,
					usage: undefined,
					errors: hasInstrument ? ['probe verdict skipped by instrument'] : [],
				}
			}
			if (parts.files.length === 0) {
				return {
					results: parts.results,
					verdict: undefined,
					proven: false,
					content: parts.latestContent,
					usage: undefined,
					errors: [],
				}
			}
			const stage = await this.#probe.inspect(parts.files, parts.signal)
			const nextResults = [...parts.results, stage]
			const instrument = stage.issues.filter((issue) => issue.origin === 'instrument')
			if (instrument.length > 0) {
				return {
					results: nextResults,
					verdict: undefined,
					proven: false,
					content: parts.latestContent,
					usage: undefined,
					errors: instrument.map((issue) => issue.message),
				}
			}
			const claimant = stage.issues.filter((issue) => issue.origin === 'claimant')
			if (claimant.length === 0) {
				return {
					results: nextResults,
					verdict: undefined,
					proven: true,
					content: parts.latestContent,
					usage: undefined,
					errors: [],
				}
			}
			if (parts.attempt + 1 >= parts.limit) {
				return {
					results: nextResults,
					verdict: undefined,
					proven: false,
					content: parts.latestContent,
					usage: undefined,
					errors: [
						`probe exhausted fix@${String(parts.limit)} with ${String(claimant.length)} issues`,
					],
				}
			}
			const repairText = claimant
				.map((issue) =>
					issue.range !== undefined
						? `${issue.path}:${String(issue.range.start.line + 1)} ${issue.message}`
						: `${issue.path} ${issue.message}`,
				)
				.join('\n')
			const repairStart = performance.now()
			const genOptions = pickDefined({ adapter: this.#adapters.module })
			const repaired = await this.#provider.generate(
				[
					...parts.messages,
					{
						id: `${this.#id}:repair:${String(parts.attempt + 1)}`,
						role: 'user',
						content: `Fix these TypeScript issues:\n${repairText}`,
					},
				],
				parts.signal,
				undefined,
				Object.keys(genOptions).length > 0 ? genOptions : undefined,
			)
			const repairElapsed = Math.max(0, performance.now() - repairStart)
			if (repaired.usage !== undefined && parts.budget !== undefined) {
				parts.budget.consume(repaired.usage)
			}
			parts.passes.push({
				index: parts.passes.length,
				role: 'repair',
				...(this.#adapters.module !== undefined ? { adapter: this.#adapters.module } : {}),
				...(repaired.adapter !== undefined ? { served: repaired.adapter } : {}),
				elapsed: repairElapsed,
				...(repaired.usage !== undefined ? { usage: repaired.usage } : {}),
			})
			const extracted = extractCodeDrafts(repaired.content, parts.files)
			const nextFiles = extracted.length > 0 ? mergeCodeDrafts(parts.files, extracted) : parts.files
			const recursive = await this.#attemptProbe({
				...parts,
				files: nextFiles,
				attempt: parts.attempt + 1,
				results: nextResults,
				latestContent: repaired.content,
			})
			return {
				...recursive,
				usage: mergeUsage(repaired.usage, recursive.usage),
			}
		} finally {
			if (parts.attempt === 0 && this.#residency !== undefined && this.mode !== previous) {
				await this.#enterResidency(previous)
			}
		}
	}

	async #retryReasonDispatch(parts: {
		readonly category: keyof typeof CORTEX_REASON_BRANCH_SCHEMAS
		readonly priorErrors: readonly string[]
		readonly messages: readonly Message[]
		readonly adapter: string | readonly string[] | undefined
		readonly closure: CortexClosureRule | undefined
		readonly think: boolean | undefined
		readonly input: CortexTurnInput
		readonly episodeId: string
		readonly signal: AbortSignal
		readonly recall: CortexRecallResult | undefined
		readonly passes: CortexPassRecord[]
		readonly budget: BudgetInterface<TokenUsage> | undefined
		readonly fallback: {
			readonly dispatch: CortexContractResult | undefined
			readonly settled?: {
				readonly definition: Definition
				readonly subject: Readonly<Record<string, unknown>>
				readonly result: ReasonResult
			}
			readonly claimPlan?: Awaited<ReturnType<typeof prepareClaimCommit>>
		}
	}): Promise<{
		readonly dispatch: CortexContractResult | undefined
		readonly settled?: {
			readonly definition: Definition
			readonly subject: Readonly<Record<string, unknown>>
			readonly result: ReasonResult
		}
		readonly claimPlan?: Awaited<ReturnType<typeof prepareClaimCommit>>
	}> {
		const retryStart = performance.now()
		const schema =
			parts.category === 'deductive' &&
			CORTEX_NUMERIC_POLICY_PATTERN.test(parts.input.request.content)
				? CORTEX_REASON_BRANCH_SCHEMAS.logical
				: parts.category === 'math' && CORTEX_BASE_CUE_PATTERN.test(parts.input.request.content)
					? CORTEX_REASON_BRANCH_SCHEMAS.quantitative
					: CORTEX_SCHEMAS.reason
		const genOptions = pickDefined({
			think: parts.think,
			adapter: parts.adapter,
			schema,
			closure: parts.closure,
			sampler: CORTEX_NEUTRAL_SAMPLER,
		})
		const repaired = await this.#provider.generate(
			[
				...parts.messages,
				{
					id: `${this.#id}:reason-retry`,
					role: 'user',
					content: `Repair the ${parts.category} plan. Errors: ${parts.priorErrors.join('; ')}. Return valid JSON matching the branch schema with every prompt number grounded and every input key referenced.`,
				},
			],
			parts.signal,
			undefined,
			Object.keys(genOptions).length > 0 ? genOptions : undefined,
		)
		const elapsed = Math.max(0, performance.now() - retryStart)
		if (repaired.usage !== undefined && parts.budget !== undefined) {
			parts.budget.consume(repaired.usage)
		}
		parts.passes.push({
			index: parts.passes.length,
			role: 'repair',
			contract: 'reason',
			...(parts.adapter !== undefined ? { adapter: parts.adapter } : {}),
			...(repaired.adapter !== undefined ? { served: repaired.adapter } : {}),
			elapsed,
			...(repaired.usage !== undefined ? { usage: repaired.usage } : {}),
		})
		const admitted = this.#admitFromOutput(repaired.content, 'reason')
		if (admitted === undefined) return parts.fallback
		return this.#dispatch(
			admitted,
			undefined,
			parts.input,
			parts.episodeId,
			parts.signal,
			parts.recall,
		)
	}

	async #narrate(parts: {
		readonly mode: CortexNarrateMode
		readonly dispatch: CortexContractResult | undefined
		readonly settled:
			| {
					readonly definition: Definition
					readonly subject: Readonly<Record<string, unknown>>
					readonly result: ReasonResult
			  }
			| undefined
		readonly hasWorkflow: boolean
		readonly hasAdapterOverride: boolean
		readonly content: string
		readonly messages: readonly Message[]
		readonly signal: AbortSignal
		readonly passes: CortexPassRecord[]
		readonly budget: BudgetInterface<TokenUsage> | undefined
	}): Promise<{
		readonly content: string
		readonly narration: CortexTurnResult['narration']
		readonly readback: CortexReadbackReport | undefined
		readonly usage: TokenUsage | undefined
	}> {
		if (parts.dispatch?.contract === 'turn' && !parts.hasWorkflow) {
			const decision = parts.dispatch.decision
			const target = decision.target !== undefined ? ` (${decision.target})` : ''
			const budgetText =
				decision.left !== undefined && decision.need !== undefined
					? `; left: ${String(decision.left)}; need: ${String(decision.need)}`
					: ''
			return {
				content: `Decision: ${decision.decision}; route: ${decision.route}${target}${budgetText}.`,
				narration: undefined,
				readback: undefined,
				usage: undefined,
			}
		}
		if (parts.dispatch?.contract === 'tabular' && parts.dispatch.status === 'answer') {
			if (parts.mode === 'deterministic' && parts.dispatch.value !== undefined) {
				const suffix =
					parts.dispatch.unit !== undefined
						? ` ${parts.dispatch.unit}`
						: parts.dispatch.scale !== undefined
							? ` ${parts.dispatch.scale}`
							: ''
				return {
					content: `${parts.dispatch.value}${suffix}`,
					narration: undefined,
					readback: undefined,
					usage: undefined,
				}
			}
			return { content: parts.content, narration: undefined, readback: undefined, usage: undefined }
		}
		if (parts.dispatch?.contract === 'module') {
			if (
				parts.dispatch.drafts.ts.text.length > 0 &&
				(parts.content.length === 0 || parseJSON(parts.content) !== undefined)
			) {
				return {
					content: `\`\`\`ts\n// File: ${parts.dispatch.drafts.ts.path}\n${parts.dispatch.drafts.ts.text.trimEnd()}\n\`\`\``,
					narration: undefined,
					readback: undefined,
					usage: undefined,
				}
			}
			if (
				parts.dispatch.errors.length > 0 &&
				parts.dispatch.drafts.ts.text.length === 0 &&
				parts.content.length === 0
			) {
				return {
					content: `Cannot emit module ${parts.dispatch.module}: ${parts.dispatch.errors.join('; ')}.`,
					narration: undefined,
					readback: undefined,
					usage: undefined,
				}
			}
			return { content: parts.content, narration: undefined, readback: undefined, usage: undefined }
		}
		if (parts.dispatch?.contract === 'reason' && parts.settled === undefined) {
			if (parts.dispatch.program !== undefined || parts.dispatch.account.length > 0) {
				return {
					content:
						parts.dispatch.account.length > 0 ? parts.dispatch.account : parts.dispatch.prose,
					narration: undefined,
					readback: undefined,
					usage: undefined,
				}
			}
			if (parts.dispatch.prose.length > 0) {
				return {
					content: parts.dispatch.prose,
					narration: undefined,
					readback: undefined,
					usage: undefined,
				}
			}
			if (!parts.dispatch.passed) {
				return {
					content: `Cannot compute: ${parts.dispatch.errors.join('; ')}.`,
					narration: undefined,
					readback: undefined,
					usage: undefined,
				}
			}
			return { content: parts.content, narration: undefined, readback: undefined, usage: undefined }
		}
		if (parts.dispatch?.contract !== 'reason' || parts.settled === undefined) {
			return { content: parts.content, narration: undefined, readback: undefined, usage: undefined }
		}
		const account = this.#narrator.narrate(parts.settled.definition, parts.settled.result)
		const rendered = renderReasonAccount(
			this.#narrator,
			parts.settled.definition,
			parts.settled.result,
		)
		const expected =
			parts.dispatch.passed && !parts.dispatch.refused ? collectAccountNumbers(account) : []
		if (parts.mode === 'deterministic' || parts.signal.aborted || expected.length > 8) {
			const readback = scanReadbackText(
				this.#narrator,
				parts.settled.definition,
				parts.settled.result,
				parts.settled.subject,
				rendered.account,
				expected,
			)
			this.#emitter.emit('narrate', account, readback)
			return { content: rendered.account, narration: account, readback, usage: undefined }
		}
		const narrateStart = performance.now()
		const unadapted = Object.keys(this.#adapters).length > 0 || parts.hasAdapterOverride
		const emptyAdapter: readonly string[] = []
		const narrateOptions = pickDefined({
			adapter: unadapted ? emptyAdapter : undefined,
			sampler: CORTEX_NEUTRAL_SAMPLER,
		})
		const narratePrompt = `State only the facts in this verified account verbatim without inventing numbers:\n${rendered.account}`
		const narrated = await this.#provider.generate(
			[
				...parts.messages,
				{
					id: `${this.#id}:narrate`,
					role: 'user',
					content: narratePrompt,
				},
			],
			parts.signal,
			undefined,
			narrateOptions,
		)
		const narrateElapsed = Math.max(0, performance.now() - narrateStart)
		if (narrated.usage !== undefined && parts.budget !== undefined) {
			parts.budget.consume(narrated.usage)
		}
		parts.passes.push({
			index: parts.passes.length,
			role: 'narrate',
			...(unadapted ? { adapter: emptyAdapter } : {}),
			...(narrated.adapter !== undefined ? { served: narrated.adapter } : {}),
			elapsed: narrateElapsed,
			...(narrated.usage !== undefined ? { usage: narrated.usage } : {}),
		})
		const readback = scanReadbackText(
			this.#narrator,
			parts.settled.definition,
			parts.settled.result,
			parts.settled.subject,
			narrated.content,
			expected,
		)
		const artifacts = scanReplyArtifacts(narrated.content, narratePrompt)
		this.#emitter.emit('narrate', account, readback)
		// Fallback to deterministic account without failing strict mode.
		return {
			content: readback.passed && artifacts.length === 0 ? narrated.content : rendered.account,
			narration: account,
			readback,
			usage: narrated.usage,
		}
	}

	async #file(
		input: CortexTurnInput,
		episodeId: string,
		route: CortexTurnRoute,
		digest: string,
		startedAt: number,
		errors: readonly string[],
		claimPlan: Awaited<ReturnType<typeof prepareClaimCommit>> | undefined,
		claimDispatch: Extract<CortexContractResult, { readonly contract: 'claims' }> | undefined,
		signal: AbortSignal,
		partial = false,
	): Promise<{
		readonly filed: MemoryCommitResult | undefined
		readonly dispatch: CortexContractResult | undefined
	}> {
		if (signal.aborted || partial) return { filed: undefined, dispatch: undefined }
		const canCommitClaims =
			claimPlan !== undefined && claimPlan.valid && claimDispatch?.verdict.decision === 'accept'
		const claims = canCommitClaims ? claimPlan.claims : []
		const revisions = canCommitClaims ? claimPlan.revisions : []
		signal.throwIfAborted()
		const filed = await this.#memory.commit(
			{
				episodes: [
					{
						id: episodeId,
						session: input.conversation.id,
						category: 'turn',
						payload: {
							route,
							digest,
							elapsed: Math.max(0, performance.now() - startedAt),
							errors: [...errors],
						},
					},
				],
				...(claims.length > 0 ? { claims } : {}),
				...(revisions.length > 0 ? { revisions } : {}),
			},
			{ signal },
		)
		this.#emitter.emit('file', filed)
		if (claimPlan === undefined || claimDispatch === undefined) {
			return { filed, dispatch: undefined }
		}
		if (claimDispatch.verdict.decision !== 'accept') {
			return {
				filed,
				dispatch: { ...claimDispatch, revision: { status: 'ambiguous' } },
			}
		}
		if (!claimPlan.valid) {
			return {
				filed,
				dispatch: {
					...claimDispatch,
					revision: claimPlan.limitRefusal ?? { status: 'ambiguous' },
				},
			}
		}
		const allRetracted: Array<{
			readonly id: string
			readonly value: unknown
			readonly unit: string
		}> = [...claimPlan.retractions]
		for (const item of claimPlan.retractions) {
			signal.throwIfAborted()
			await this.#memory.claims.retract(item.id, { signal })
		}
		for (const index of claimPlan.retractClaims) {
			const added = filed.claims[index]
			if (added !== undefined) {
				signal.throwIfAborted()
				await this.#memory.claims.retract(added.id, { signal })
				allRetracted.push({
					id: added.id,
					value: added.value,
					unit: claimPlan.claimUnits[index] ?? '',
				})
			}
		}
		for (const index of claimPlan.retractRevisions) {
			const updated = filed.revisions[index]
			if (updated !== undefined) {
				signal.throwIfAborted()
				await this.#memory.claims.retract(updated.id, { signal })
				allRetracted.push({
					id: updated.id,
					value: updated.value,
					unit: claimPlan.revisionUnits[index] ?? '',
				})
			}
		}
		const revision = settleClaimRevision({
			committed: filed,
			retracted: allRetracted,
			claimUnits: claimPlan.claimUnits,
			revisionUnits: claimPlan.revisionUnits,
			...(input.limit !== undefined ? { limit: input.limit } : {}),
			evaluator: this.#evaluator,
		})
		return {
			filed,
			dispatch: { ...claimDispatch, revision },
		}
	}

	#buildTurnResult(parts: {
		readonly aborted: boolean
		readonly partial: boolean
		readonly content: string
		readonly thought: string | undefined
		readonly route: CortexRouteDecision | undefined
		readonly stages: readonly CortexStageRecord[]
		readonly passes: readonly CortexPassRecord[]
		readonly tools: readonly ToolResult[]
		readonly workflow: WorkflowResult | undefined
		readonly recall: CortexRecallResult | undefined
		readonly dispatch: CortexContractResult | undefined
		readonly narration: CortexTurnResult['narration']
		readonly readback: CortexReadbackReport | undefined
		readonly probe: readonly StageResult[] | undefined
		readonly proven: boolean | undefined
		readonly verdict: CortexProbeVerdict | undefined
		readonly episode: string | undefined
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
			...(parts.route !== undefined ? { route: parts.route } : {}),
			stages: parts.stages,
			passes: parts.passes,
			tools: parts.tools,
			...(parts.workflow !== undefined ? { workflow: parts.workflow } : {}),
			...(parts.recall !== undefined ? { recall: parts.recall } : {}),
			...(parts.dispatch !== undefined ? { dispatch: parts.dispatch } : {}),
			...(parts.narration !== undefined ? { narration: parts.narration } : {}),
			...(parts.readback !== undefined ? { readback: parts.readback } : {}),
			...(parts.probe !== undefined ? { probe: parts.probe } : {}),
			...(parts.proven !== undefined ? { proven: parts.proven } : {}),
			...(parts.verdict !== undefined ? { verdict: parts.verdict } : {}),
			...(parts.episode !== undefined ? { episode: parts.episode } : {}),
			...(parts.filed !== undefined ? { filed: parts.filed } : {}),
			...(parts.usage !== undefined ? { usage: parts.usage } : {}),
			prefix: parts.prefix,
			partial: parts.partial,
			errors: parts.errors,
		}
	}
}
