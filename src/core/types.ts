import type {
	ConversationInterface,
	JudgeInterface,
	Message,
	ProviderDelta,
	ProviderInterface,
	Recollection,
	RecollectionEntry,
} from '@orkestrel/agent'
import type { BudgetInterface, TokenUsage } from '@orkestrel/budget'
import type { EmitterErrorHandler, EmitterHooks, EmitterInterface } from '@orkestrel/emitter'
import type { IntakeInterface } from '@orkestrel/intake'
import type { Account, NarratorInterface, ReadbackResult } from '@orkestrel/interpret'
import type {
	MemoryClaim,
	MemoryCommitResult,
	MemoryEdge,
	MemoryForgetOptions,
	MemoryInterface,
	MemoryRecall,
	MemoryRecallQuery,
} from '@orkestrel/memory'
import type { Draft, StageResult } from '@orkestrel/probe'
import type {
	Aggregation,
	Comparison,
	Definition,
	MathOperation,
	ReasonInterface,
} from '@orkestrel/reason'
import type { ToolManagerInterface, ToolResult } from '@orkestrel/tool'
import type { LifecycleStatus, WorkflowOptions, WorkflowResult } from '@orkestrel/workflow'

/** Names one stage of the eight-stage cognitive turn cycle. */
export type CortexStage =
	| 'intake'
	| 'route'
	| 'recall'
	| 'interpret'
	| 'generate'
	| 'prove'
	| 'narrate'
	| 'file'

/** Names one exclusive residency mode distinct from {@link CortexStage}. */
export type CortexMode = 'chat' | 'switch' | 'inspect'

/** Names the coarse lifecycle state of a cortex instance. */
export type CortexState = 'idle' | 'active' | 'closed'

/** Names the key selector for one closed deterministic wire contract. */
export type CortexContractKey = 'tabular' | 'reason' | 'claims' | 'turn'

/** Names the versioned identifier of one closed deterministic wire contract. */
export type CortexContractId =
	| 'orkestrel.tabular-program/v1'
	| 'orkestrel.reason-plan/v1'
	| 'orkestrel.claim-set/v1'
	| 'orkestrel.turn-step/v1'

/** Names the trust rank assigned to recalled evidence in descending authority order. */
export type CortexProvenance = 'verified' | 'asserted' | 'inferred'

/** Names a machine-readable failure code carried by a cortex error. */
export type CortexErrorCode =
	| 'ARGUMENT'
	| 'CONTRACT'
	| 'DISPATCH'
	| 'RANK'
	| 'MEMORY'
	| 'PROBE'
	| 'RESIDENCY'
	| 'PREFIX'
	| 'ABORT'
	| 'DESTROYED'

/** Describes structured metadata attached to a cortex error. */
export type CortexErrorContext = Readonly<Record<string, unknown>>

/** Configures construction of a cortex error with its code, context, and cause. */
export interface CortexErrorOptions {
	readonly code: CortexErrorCode
	readonly context?: CortexErrorContext
	readonly cause?: unknown
}

/** Describes one cell reference inside the frozen `orkestrel.tabular-program/v1` wire body. */
export interface CortexTabularCell {
	readonly row: string
	readonly col: string
	readonly quote: string
}

/** Describes one step inside the frozen `orkestrel.tabular-program/v1` wire body. */
export interface CortexTabularStep {
	readonly id: string
	readonly op: 'minus' | 'percent_change' | 'divide' | 'add' | 'multiply'
	readonly relation: 'temporal' | 'part_of_whole' | 'ratio' | 'composite'
	readonly intent?: 'change' | 'decrease'
	readonly from?: CortexTabularCell
	readonly to?: CortexTabularCell
	readonly numerator?: CortexTabularCell
	readonly denominator?: CortexTabularCell
}

/**
 * Describes a decoded payload for the frozen `orkestrel.tabular-program/v1` wire contract.
 *
 * @remarks
 * Field names mirror `orkestrel.tabular-program/v1` verbatim for deterministic execution.
 */
export type CortexTabularPayload =
	| {
			readonly status: 'answer'
			readonly steps: readonly CortexTabularStep[]
			readonly result?: string
			readonly unit?: string
			readonly scale?: string
	  }
	| {
			readonly status: 'abstain'
			readonly reason: string
			readonly evidence: ReadonlyArray<Readonly<Record<string, unknown>>>
	  }

/**
 * Names the plan category inside the frozen `orkestrel.reason-plan/v1` wire contract.
 *
 * @remarks
 * Values mirror `orkestrel.reason-plan/v1` verbatim.
 */
export type CortexReasonCategory =
	| 'math'
	| 'quantitative'
	| 'logical'
	| 'deductive'
	| 'apply'
	| 'clarify'

/** Names a symbolic math operator admitted by the frozen `orkestrel.reason-plan/v1` wire contract. */
export type CortexReasonMathOp = MathOperation | 'ratio_percent'

/**
 * Describes one tuple step inside the frozen `orkestrel.reason-plan/v1` wire contract.
 *
 * @remarks
 * Tuple positions mirror `orkestrel.reason-plan/v1` (`[out, op, left, right?]`) verbatim.
 */
export type CortexReasonStep =
	| readonly [out: string, op: CortexReasonMathOp, left: string]
	| readonly [out: string, op: CortexReasonMathOp, left: string, right: string]

/**
 * Describes one flat condition inside the frozen `orkestrel.reason-plan/v1` wire contract.
 *
 * @remarks
 * External key `op` and `null` value absence mirror `orkestrel.reason-plan/v1` verbatim.
 */
export interface CortexReasonCondition {
	readonly field: string
	readonly op: Comparison
	readonly value: string | number | boolean | null
}

/** Describes one flat factor inside the frozen `orkestrel.reason-plan/v1` wire contract. */
export interface CortexReasonFactor {
	readonly id: string
	readonly from: string
	readonly val?: number
	readonly weight?: number
}

/** Describes one flat logical rule inside the frozen `orkestrel.reason-plan/v1` wire contract. */
export interface CortexReasonRule {
	readonly id: string
	readonly when: readonly CortexReasonCondition[]
	readonly then: CortexReasonCondition
}

/** Describes one flat deductive fact inside the frozen `orkestrel.reason-plan/v1` wire contract. */
export interface CortexReasonFact {
	readonly pred: string
	readonly terms: ReadonlyArray<string | number | boolean>
}

/** Describes one flat deduction inside the frozen `orkestrel.reason-plan/v1` wire contract. */
export interface CortexReasonDeduction {
	readonly id: string
	readonly premises: readonly CortexReasonFact[]
	readonly conclusion: CortexReasonFact
}

/**
 * Describes a decoded payload for the frozen `orkestrel.reason-plan/v1` wire contract.
 *
 * @remarks
 * External wire keys (`kind`, `in`, `skip`, `miss`, `steps`, `agg`, `base`, `factors`, `rules`,
 * `facts`, `deductions`, `defId`, `out`, `question`) mirror `orkestrel.reason-plan/v1` verbatim.
 */
export interface CortexReasonPayload {
	readonly kind: CortexReasonCategory
	readonly in: Readonly<Record<string, string>>
	readonly skip: readonly string[]
	readonly miss: readonly string[]
	readonly steps?: readonly CortexReasonStep[]
	readonly agg?: Aggregation
	readonly base?: number
	readonly factors?: readonly CortexReasonFactor[]
	readonly rules?: readonly CortexReasonRule[]
	readonly facts?: readonly CortexReasonFact[]
	readonly deductions?: readonly CortexReasonDeduction[]
	readonly defId?: string
	readonly out?: string
	readonly question?: string
}

/**
 * Names the entry role inside the frozen `orkestrel.claim-set/v1` wire contract.
 *
 * @remarks
 * Values mirror `orkestrel.claim-set/v1` verbatim, including `'reading'` from that frozen schema.
 */
export type CortexClaimRole = 'claim' | 'limit' | 'reading' | 'prior' | 'update'

/** Names the belief operation inside the frozen `orkestrel.claim-set/v1` wire contract. */
export type CortexClaimOperation = 'add' | 'corroborate' | 'contest' | 'supersede' | 'retract'

/** Names the task mode inside the frozen `orkestrel.claim-set/v1` wire contract. */
export type CortexClaimTask = 'ground' | 'limit' | 'revise' | 'extract'

/**
 * Names the abstention reason inside the frozen `orkestrel.claim-set/v1` wire contract.
 *
 * @remarks
 * Values mirror `orkestrel.claim-set/v1` verbatim, including `'missing_claim'`.
 */
export type CortexClaimAbstainReason = 'missing_claim' | 'ambiguous'

/**
 * Describes one extracted claim entry inside the frozen `orkestrel.claim-set/v1` wire contract.
 *
 * @remarks
 * Wire keys (`id`, `role`, `entity`, `attr`, `value`, `unit`, `quote`, `op`, `ref`) and `null`
 * absence mirror `orkestrel.claim-set/v1` verbatim.
 */
export interface CortexClaimEntry {
	readonly id: string
	readonly role: CortexClaimRole
	readonly entity: string
	readonly attr: string
	readonly value: string
	readonly unit: string
	readonly quote: string
	readonly op: CortexClaimOperation | null
	readonly ref: string | null
}

/**
 * Describes a decoded payload for the frozen `orkestrel.claim-set/v1` wire contract.
 *
 * @remarks
 * Key structure mirrors `orkestrel.claim-set/v1` verbatim and excludes computed verdicts.
 */
export type CortexClaimPayload =
	| {
			readonly task: CortexClaimTask
			readonly claims: readonly CortexClaimEntry[]
			readonly miss: readonly string[]
	  }
	| {
			readonly status: 'abstain'
			readonly reason: CortexClaimAbstainReason
			readonly evidence: readonly string[]
	  }

/** Names the route selected by the frozen `orkestrel.turn-step/v1` wire contract. */
export type CortexTurnRoute =
	| 'direct'
	| 'adapter'
	| 'tabular'
	| 'reason'
	| 'claims'
	| 'tool'
	| 'delegate'
	| 'clarify'
	| 'hold'

/**
 * Names the justification code inside the frozen `orkestrel.turn-step/v1` wire contract.
 *
 * @remarks
 * Values mirror `orkestrel.turn-step/v1` verbatim, including `'missing_input'` and
 * `'scope_ceiling'`.
 */
export type CortexTurnWhy =
	| 'prose'
	| 'code'
	| 'tabular'
	| 'math_logic'
	| 'agent_policy'
	| 'budget_check'
	| 'claim_verify'
	| 'missing_input'
	| 'scope_ceiling'

/** Describes verbatim numeric budget spans inside the frozen `orkestrel.turn-step/v1` wire contract. */
export interface CortexTurnSpan {
	readonly total: string
	readonly used: string
	readonly need: string
	readonly unit: string
}

/**
 * Describes a decoded payload for the frozen `orkestrel.turn-step/v1` wire contract.
 *
 * @remarks
 * External keys and `null` absence mirror `orkestrel.turn-step/v1` verbatim and omit computed
 * admission decisions.
 */
export interface CortexTurnPayload {
	readonly budget: CortexTurnSpan | null
	readonly route: CortexTurnRoute
	readonly target: string | null
	readonly why: CortexTurnWhy
}

/** Unions the four closed wire contract payloads admitted by the deterministic dispatcher. */
export type CortexContractPayload =
	| CortexTabularPayload
	| CortexReasonPayload
	| CortexClaimPayload
	| CortexTurnPayload

/** Reports multiset operand-census checks for a compiled reason plan. */
export interface CortexCensusReport {
	readonly passed: boolean
	readonly prompt: readonly string[]
	readonly covered: readonly string[]
	readonly absent: readonly string[]
	readonly ungrounded: readonly string[]
	readonly unresolved: readonly string[]
	readonly unused: readonly string[]
	readonly errors: readonly string[]
}

/** Reports anti-solve inspection results over separated model thought text. */
export interface CortexThoughtReport {
	readonly passed: boolean
	readonly leaked: readonly string[]
	readonly errors: readonly string[]
}

/** Reports deterministic claim-ground check outcomes without trusting model verdicts. */
export interface CortexGroundVerdict {
	readonly decision: 'accept' | 'defer' | 'reject'
	readonly reason: string
	readonly within?: boolean
	readonly delta?: number
}

/** Reports the settled belief-revision outcome produced through `@orkestrel/memory`. */
export interface CortexRevisionResult {
	readonly status: 'held' | 'contested' | 'superseded' | 'retracted' | 'ambiguous' | 'mismatch'
	readonly value?: unknown
	readonly within?: boolean
	readonly id?: string
}

/** Reports the deterministic turn-route and token-budget admission outcome. */
export interface CortexRouteDecision {
	readonly admitted: boolean
	readonly route: CortexTurnRoute
	readonly decision: 'admit' | 'defer' | 'route'
	readonly left?: number
	readonly need?: number
	readonly target?: string
	readonly errors: readonly string[]
}

/** Reports deterministic read-back narration checks through `@orkestrel/interpret`. */
export interface CortexReadbackReport {
	readonly passed: boolean
	readonly readback: ReadbackResult
	readonly absent: readonly string[]
	readonly ungrounded: readonly string[]
	readonly violation: boolean
	readonly errors: readonly string[]
}

/** Reports deterministic evaluation of one `orkestrel.tabular-program/v1` payload. */
export interface CortexTabularResult {
	readonly contract: 'tabular'
	readonly status: 'answer' | 'abstain'
	readonly steps: readonly CortexTabularStep[]
	readonly value?: string
	readonly unit?: string
	readonly scale?: string
	readonly reason?: string
	readonly errors: readonly string[]
}

/** Reports deterministic compilation and execution of one `orkestrel.reason-plan/v1` payload. */
export interface CortexReasonResult {
	readonly contract: 'reason'
	readonly passed: boolean
	readonly refused: boolean
	readonly category: CortexReasonCategory
	readonly census: CortexCensusReport
	readonly target?: string
	readonly value?: unknown
	readonly projected?: unknown
	readonly account: string
	readonly prose: string
	readonly errors: readonly string[]
}

/** Reports deterministic grounding and optional revision of one `orkestrel.claim-set/v1` payload. */
export interface CortexClaimResult {
	readonly contract: 'claims'
	readonly verdict: CortexGroundVerdict
	readonly revision?: CortexRevisionResult
	readonly errors: readonly string[]
}

/** Reports deterministic evaluation of one `orkestrel.turn-step/v1` payload. */
export interface CortexTurnDecisionResult {
	readonly contract: 'turn'
	readonly decision: CortexRouteDecision
	readonly errors: readonly string[]
}

/** Unions outcomes produced by the four closed deterministic contract dispatchers. */
export type CortexContractResult =
	| CortexTabularResult
	| CortexReasonResult
	| CortexClaimResult
	| CortexTurnDecisionResult

/** Configures one deterministic numeric limit check attached to a claim revision turn. */
export interface CortexLimitSpec {
	readonly field: string
	readonly value: number
	readonly unit: string
	readonly op: 'to' | 'from' | 'above' | 'below'
}

/** Carries one host-declared adapter pack manifest admitted before storage download. */
export interface CortexAdapterManifest {
	readonly name: string
	readonly digest: string
	readonly rank: number
	readonly bytes: number
	readonly base: string
}

/** Describes one host-measured tab and GPU memory reading against a byte budget. */
export interface CortexResidencyMeasure {
	readonly total: number
	readonly gpu: number
	readonly host: number
	readonly worker: number
	readonly budget: number
	readonly within: boolean
}

/** Coordinates exclusive residency modes under a caller-supplied `@orkestrel/budget` byte handle. */
export interface CortexResidencyInterface {
	readonly mode: CortexMode
	readonly budget: BudgetInterface<number>
	measure(): Promise<CortexResidencyMeasure>
	enter(mode: CortexMode, signal?: AbortSignal): Promise<void>
}

/** Configures prefix-stability pinning and recollection budget for KV-cache reuse. */
export interface CortexPrefixOptions {
	readonly limit?: number
	readonly recall?: number
	readonly block?: number
	readonly budget?: BudgetInterface<number>
}

/** Carries the pinned system-head message and sorted prompt tail assembled for one turn. */
export interface CortexPrefixInput {
	readonly conversation: ConversationInterface
	readonly system: string
	readonly messages: readonly Message[]
	readonly recollection?: Recollection
}

/** Describes the prefix-stability state verified for one cognitive turn. */
export interface CortexPrefixState {
	readonly id: string
	readonly pinned: boolean
	readonly digest: string
	readonly tokens: number
	readonly evicted: number
	readonly recollections: readonly string[]
}

/** Configures the `MemoryRecall` to `Recollection` bridge without coupling memory to agent. */
export interface CortexRecallOptions {
	readonly limit?: number
	readonly tokens?: number
	readonly signal?: AbortSignal
	readonly provenance?: Readonly<Record<string, CortexProvenance>>
}

/** Bundles raw `@orkestrel/memory` recall data with its sorted `@orkestrel/agent` recollection. */
export interface CortexRecallResult {
	readonly raw: MemoryRecall
	readonly recollection: Recollection
	readonly provenance: Readonly<Record<string, CortexProvenance>>
}

/** Bridges `@orkestrel/memory` recall outputs into prefix-stable `@orkestrel/agent` recollections. */
export interface CortexRecallBridgeInterface {
	collect(query: MemoryRecallQuery, options?: CortexRecallOptions): Promise<CortexRecallResult>
	project(recall: MemoryRecall, options?: CortexRecallOptions): Recollection
	format(entry: MemoryClaim | MemoryEdge, provenance: CortexProvenance): RecollectionEntry
	sort(entries: readonly RecollectionEntry[]): readonly RecollectionEntry[]
}

/** Describes a host-independent probe port implemented by `@orkestrel/probe/browser` in browser builds. */
export interface CortexProbePortInterface {
	inspect(files: readonly Draft[], signal?: AbortSignal): Promise<StageResult>
	destroy(): Promise<void>
}

/** Describes one recorded stage outcome inside an eight-stage cognitive turn. */
export interface CortexStageRecord {
	readonly stage: CortexStage
	readonly status: LifecycleStatus
	readonly elapsed: number
	readonly summary?: string
	readonly error?: unknown
}

/** Carries numeric token budget readings passed to deterministic turn-step dispatch. */
export interface CortexDispatchBudget {
	readonly total: number
	readonly used: number
	readonly need: number
}

/** Carries context supplied to a deterministic contract dispatcher call. */
export interface CortexDispatchContext {
	readonly prompt: string
	readonly source?: string
	readonly candidate?: Readonly<Record<string, unknown>>
	readonly episode?: string
	readonly limit?: CortexLimitSpec
	readonly registry?: ReadonlyMap<string, Definition>
	readonly budget?: CortexDispatchBudget
	readonly signal?: AbortSignal
}

/** Executes the closed four-contract intake, verification, and deterministic dispatch seam. */
export interface CortexDispatcherInterface {
	readonly intake: IntakeInterface
	admit(raw: string, contract?: CortexContractKey): CortexContractPayload | undefined
	execute(
		contract: CortexContractKey,
		payload: CortexContractPayload,
		context: CortexDispatchContext,
	): Promise<CortexContractResult>
	destroy(): void
}

/** Supplies the conversation, request message, system head, and optional evidence for one turn. */
export interface CortexTurnInput {
	readonly conversation: ConversationInterface
	readonly request: Message
	readonly system: string
	readonly subjects?: readonly string[]
	readonly files?: readonly Draft[]
	readonly registry?: ReadonlyMap<string, Definition>
	readonly limit?: CortexLimitSpec
}

/** Configures per-turn overrides reusing `@orkestrel/budget` and `@orkestrel/workflow` contracts. */
export interface CortexTurnOptions {
	readonly signal?: AbortSignal
	readonly budget?: BudgetInterface<TokenUsage>
	readonly allowance?: BudgetInterface<TokenUsage>
	readonly workflow?: WorkflowOptions
	readonly contract?: CortexContractKey
	readonly adapter?: string | readonly string[]
	readonly think?: boolean
	readonly mode?: CortexMode
	readonly fix?: number
}

/** Captures the complete outcome of one eight-stage cognitive turn. */
export interface CortexTurnResult {
	readonly status: LifecycleStatus
	readonly content: string
	readonly thought?: string
	readonly stages: readonly CortexStageRecord[]
	readonly workflow?: WorkflowResult
	readonly recall?: CortexRecallResult
	readonly dispatch?: CortexContractResult
	readonly narration?: Account
	readonly readback?: CortexReadbackReport
	readonly probe?: readonly StageResult[]
	readonly filed?: MemoryCommitResult
	readonly usage?: TokenUsage
	readonly prefix: CortexPrefixState
	readonly partial: boolean
	readonly errors: readonly string[]
}

/** Unions stream events yielded during execution of one cognitive turn. */
export type CortexTurnEvent =
	| { readonly phase: 'stage'; readonly record: CortexStageRecord }
	| { readonly phase: 'delta'; readonly delta: ProviderDelta }
	| { readonly phase: 'dispatch'; readonly result: CortexContractResult }
	| { readonly phase: 'tool'; readonly result: ToolResult }
	| { readonly phase: 'complete'; readonly result: CortexTurnResult }

/** Maps observable events published by a cortex instance to their argument tuples. */
export type CortexEventMap = {
	readonly turn: readonly [input: CortexTurnInput]
	readonly stage: readonly [record: CortexStageRecord]
	readonly route: readonly [decision: CortexRouteDecision]
	readonly recall: readonly [result: CortexRecallResult]
	readonly mode: readonly [mode: CortexMode]
	readonly dispatch: readonly [result: CortexContractResult]
	readonly prove: readonly [results: readonly StageResult[]]
	readonly narrate: readonly [account: Account, readback: CortexReadbackReport]
	readonly file: readonly [result: MemoryCommitResult]
	readonly forget: readonly [subject: string]
	readonly clear: readonly []
	readonly error: readonly [error: unknown]
	readonly destroy: readonly []
}

/** Configures a cortex instance through injected `@orkestrel` interfaces without infer or toolbox cycles. */
export interface CortexOptions {
	readonly id?: string
	readonly on?: EmitterHooks<CortexEventMap>
	readonly error?: EmitterErrorHandler
	readonly provider: ProviderInterface
	readonly judge?: JudgeInterface
	readonly memory: MemoryInterface
	readonly intake?: IntakeInterface
	readonly reason?: ReasonInterface
	readonly narrator?: NarratorInterface
	readonly tools?: ToolManagerInterface
	readonly residency?: CortexResidencyInterface
	readonly budget?: BudgetInterface<TokenUsage>
	readonly allowance?: BudgetInterface<TokenUsage>
	readonly workflow?: WorkflowOptions
	readonly prefix?: CortexPrefixOptions
	readonly probe?: CortexProbePortInterface
	readonly signal?: AbortSignal
	readonly strict?: boolean
	readonly limit?: number
	readonly fix?: number
}

/** Configures construction of a cortex residency controller over an `@orkestrel/budget` byte handle. */
export interface CortexResidencyOptions {
	readonly budget: BudgetInterface<number>
	readonly mode?: CortexMode
	readonly measure?: () => Promise<CortexResidencyMeasure> | CortexResidencyMeasure
	readonly transition?: (
		mode: CortexMode,
		previous: CortexMode,
		signal?: AbortSignal,
	) => Promise<void> | void
}

/** Configures construction of a closed four-contract deterministic dispatcher. */
export interface CortexDispatcherOptions {
	readonly intake?: IntakeInterface
	readonly reason?: ReasonInterface
	readonly narrator?: NarratorInterface
	readonly memory?: MemoryInterface
}

/** Defines the domain-agnostic eight-stage cognitive orchestration contract. */
export interface CortexInterface {
	readonly id: string
	readonly mode: CortexMode
	readonly state: CortexState
	readonly emitter: EmitterInterface<CortexEventMap>
	readonly memory: MemoryInterface
	readonly intake: IntakeInterface
	readonly reason: ReasonInterface
	readonly narrator: NarratorInterface
	readonly tools: ToolManagerInterface
	readonly residency: CortexResidencyInterface | undefined
	generate(input: CortexTurnInput, options?: CortexTurnOptions): Promise<CortexTurnResult>
	stream(
		input: CortexTurnInput,
		options?: CortexTurnOptions,
	): AsyncGenerator<CortexTurnEvent, CortexTurnResult>
	enter(mode: CortexMode, signal?: AbortSignal): Promise<void>
	forget(subject: string, options?: MemoryForgetOptions): Promise<void>
	abort(reason?: unknown): void
	clear(): Promise<void>
	destroy(): Promise<void>
}
