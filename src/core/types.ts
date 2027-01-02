import type {
	ChoiceQuestion,
	ConversationInterface,
	JudgeInterface,
	Message,
	ProviderDelta,
	ProviderInterface,
	Recollection,
	RecollectionEntry,
} from '@orkestrel/agent'
import type { BudgetInterface, TokenUsage } from '@orkestrel/budget'
import type { Condition } from '@orkestrel/database'
import type { EmitterErrorHandler, EmitterHooks, EmitterInterface } from '@orkestrel/emitter'
import type { IntakeInterface } from '@orkestrel/intake'
import type {
	Account,
	InterpretInterface,
	NarratorInterface,
	ReadbackResult,
} from '@orkestrel/interpret'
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
import type { ProgramDefinition, ProgramManagerInterface, ProgramResult } from '@orkestrel/program'
import type {
	Aggregation,
	Comparison,
	Definition,
	MathOperation,
	ReasonInterface,
} from '@orkestrel/reason'
import type { ToolCall, ToolManagerInterface, ToolResult } from '@orkestrel/tool'
import type { VectorStoreInterface } from '@orkestrel/vector'
import type {
	LifecycleStatus,
	WorkflowDefinition,
	WorkflowResult,
	WorkflowRunOptions,
	WorkflowRunnerInterface,
} from '@orkestrel/workflow'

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
export type CortexContractKey = 'tabular' | 'reason' | 'claims' | 'turn' | 'module'

/** Names the Pass-2 narration strategy for settled structured contract results. */
export type CortexNarrateMode = 'deterministic' | 'model'

/** Names an adapter slot mapped by cortex routing. */
export type CortexAdapterKey = CortexContractKey

/** Maps closed contract slots to adapter labels supplied to the provider. */
export type CortexAdapterMap = Partial<
	Readonly<Record<CortexContractKey, string | readonly string[]>>
>

/** Names the role played by one provider invocation within a cognitive turn. */
export type CortexPassRole = 'direct' | 'plan' | 'tool' | 'repair' | 'narrate'

/** Maps registered ids to `@orkestrel/reason` definitions or `@orkestrel/program` definitions. */
export type CortexDefinitionRegistry = ReadonlyMap<string, Definition | ProgramDefinition>

/** Maps registered workflow ids to `@orkestrel/workflow` definitions for `route: 'delegate'`. */
export type CortexWorkflowRegistry = ReadonlyMap<string, WorkflowDefinition>

/** Maps closed turn routes to sets of caller-registered target names admitted when `budget` is `null`. */
export type CortexTargetRegistry = Readonly<Partial<Record<CortexTurnRoute, ReadonlySet<string>>>>

/** Names the versioned identifier of one closed deterministic wire contract. */
export type CortexContractId =
	| 'orkestrel.tabular-program/v1'
	| 'orkestrel.reason-plan/v1'
	| 'orkestrel.claim-set/v1'
	| 'orkestrel.turn-step/v1'
	| 'orkestrel.module-plan/v1'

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
	| 'CONCURRENCY'
	| 'BUDGET'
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

/** Names the abstention reason inside the frozen `orkestrel.tabular-program/v1` wire contract. */
export type CortexTabularAbstainReason =
	| 'missing_cell'
	| 'ambiguous_period'
	| 'unit_mismatch'
	| 'conflicting_rows'
	| 'undefined_base'

/** Describes one cell or prior-step reference inside the closed `orkestrel.tabular-program/v1` wire body. */
export interface CortexTabularCell {
	readonly source?: string
	readonly step?: string
	readonly table?: string
	readonly row?: string
	readonly col?: string
	readonly quote?: string
	readonly period?: string
	readonly unit?: string
	readonly scale?: string
}

/** Describes one step inside the frozen `orkestrel.tabular-program/v1` wire body. */
export interface CortexTabularStep {
	readonly id: string
	readonly op: 'minus' | 'percent_change' | 'divide' | 'add' | 'multiply'
	readonly relation: 'temporal' | 'part_of_whole' | 'ratio' | 'composite' | 'comparison'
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
			readonly reason: CortexTabularAbstainReason
			readonly evidence: readonly string[]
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

/** Names a unary symbolic math operator admitted by the frozen `orkestrel.reason-plan/v1` wire contract. */
export type CortexReasonUnaryOp = Extract<MathOperation, 'round' | 'ceil' | 'floor' | 'abs'>

/** Names a binary symbolic math operator admitted by the frozen `orkestrel.reason-plan/v1` wire contract. */
export type CortexReasonBinaryOp = Exclude<MathOperation, CortexReasonUnaryOp> | 'ratio_percent'

/** Names a symbolic math operator admitted by the frozen `orkestrel.reason-plan/v1` wire contract. */
export type CortexReasonMathOp = CortexReasonUnaryOp | CortexReasonBinaryOp

/**
 * Describes one tuple step inside the frozen `orkestrel.reason-plan/v1` wire contract.
 *
 * @remarks
 * Tuple positions mirror `orkestrel.reason-plan/v1` (`[out, unaryOp, left]` or
 * `[out, binaryOp, left, right]`) verbatim.
 */
export type CortexReasonStep =
	| readonly [out: string, op: CortexReasonUnaryOp, left: string]
	| readonly [out: string, op: CortexReasonBinaryOp, left: string, right: string]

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

/** Names one closed erasable value annotation emitted by `orkestrel.module-plan/v1`. */
export type CortexModuleForm =
	| 'string'
	| 'number'
	| 'boolean'
	| 'void'
	| 'unknown'
	| 'null'
	| 'undefined'
	| 'strings'
	| 'numbers'
	| 'booleans'

/** Names one flat non-recursive SSA operation admitted by `orkestrel.module-plan/v1`. */
export type CortexModuleOp =
	| 'literal'
	| 'param'
	| 'add'
	| 'subtract'
	| 'multiply'
	| 'divide'
	| 'modulo'
	| 'negate'
	| 'not'
	| 'equals'
	| 'strict_not'
	| 'above'
	| 'below'
	| 'from'
	| 'to'
	| 'and'
	| 'or'
	| 'select'
	| 'concat'
	| 'length'
	| 'trim'
	| 'lower'
	| 'upper'
	| 'includes'
	| 'starts'
	| 'ends'
	| 'finite'
	| 'integer'
	| 'blank'
	| 'min'
	| 'max'
	| 'abs'
	| 'floor'
	| 'ceil'
	| 'round'

/** Describes one named parameter inside an exported `orkestrel.module-plan/v1` function. */
export interface CortexModuleParam {
	readonly name: string
	readonly form: CortexModuleForm
}

/** Describes one flat SSA step inside an exported `orkestrel.module-plan/v1` function. */
export interface CortexModuleStep {
	readonly id: string
	readonly op: CortexModuleOp
	readonly value?: string | number | boolean | null
	readonly left?: string
	readonly right?: string
	readonly cond?: string
}

/** Describes one named exported function inside an `orkestrel.module-plan/v1` module plan. */
export interface CortexModuleExport {
	readonly name: string
	readonly params: readonly CortexModuleParam[]
	readonly result: CortexModuleForm
	readonly steps: readonly CortexModuleStep[]
	readonly out: string
}

/** Describes a decoded payload for the closed `orkestrel.module-plan/v1` dual-emit wire contract. */
export interface CortexModulePayload {
	readonly module: string
	readonly exports: readonly CortexModuleExport[]
}

/** Pairs the emitted erasable TypeScript and executable JavaScript drafts for one module plan. */
export interface CortexModuleDrafts {
	readonly ts: Draft
	readonly js: Draft
}

/** Unions the five closed wire contract payloads admitted by the deterministic dispatcher. */
export type CortexContractPayload =
	| CortexTabularPayload
	| CortexReasonPayload
	| CortexClaimPayload
	| CortexTurnPayload
	| CortexModulePayload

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
	readonly escalated?: boolean
	readonly errors: readonly string[]
}

/** Records one deterministic claim attribute canonicalization produced by the 3-gate limit check. */
export interface CortexCanonicalizedClaim {
	readonly id: string
	readonly attr: string
	readonly original: string
	readonly dimension: string
	readonly provenance: CortexProvenance
}

/** Reports pure-TypeScript type-checking results for an `orkestrel.module-plan/v1` payload. */
export interface CortexModuleTypeReport {
	readonly passed: boolean
	readonly errors: readonly string[]
}

/** Names one model-authored reply artifact class detected by {@link scanReplyArtifacts}. */
export type CortexReplyArtifact = 'think' | 'echo' | 'opener' | 'loop'

/** Reports deterministic read-back narration checks through `@orkestrel/interpret`. */
export interface CortexReadbackReport {
	readonly passed: boolean
	readonly readback: ReadbackResult
	readonly absent: readonly string[]
	readonly ungrounded: readonly string[]
	readonly violation: boolean
	readonly errors: readonly string[]
}

/** Describes one parsed structured markdown, TSV, or CSV table extracted from a prompt. */
export interface CortexTableGrid {
	readonly format: 'md' | 'tsv' | 'csv'
	readonly headers: readonly string[]
	readonly rows: ReadonlyArray<readonly string[]>
}

/** Describes one deterministic structured-table fault discovered prior to or during dispatch. */
export interface CortexTabularFault {
	readonly reason: CortexTabularAbstainReason
	readonly evidence: readonly string[]
}

/** Describes one Stage-1 prompt-injection span detected through `@orkestrel/intake`. */
export interface CortexInjectionMatch {
	readonly id: string
	readonly start: number
	readonly end: number
	readonly pattern: string
}

/** Reports Stage-1 prompt-injection detection and output-field taint findings for one dispatch. */
export interface CortexInjectionReport {
	readonly flagged: boolean
	readonly tainted: boolean
	readonly matches: readonly CortexInjectionMatch[]
	readonly fields: readonly string[]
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
	readonly evidence?: readonly string[]
	readonly injection?: CortexInjectionReport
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
	readonly program?: ProgramResult
	readonly account: string
	readonly prose: string
	readonly injection?: CortexInjectionReport
	readonly errors: readonly string[]
}

/** Reports deterministic grounding and optional revision of one `orkestrel.claim-set/v1` payload. */
export interface CortexClaimResult {
	readonly contract: 'claims'
	readonly verdict: CortexGroundVerdict
	readonly revision?: CortexRevisionResult
	readonly canonicalized?: readonly CortexCanonicalizedClaim[]
	readonly injection?: CortexInjectionReport
	readonly errors: readonly string[]
}

/** Reports deterministic evaluation of one `orkestrel.turn-step/v1` payload. */
export interface CortexTurnDecisionResult {
	readonly contract: 'turn'
	readonly decision: CortexRouteDecision
	readonly injection?: CortexInjectionReport
	readonly errors: readonly string[]
}

/** Reports deterministic dual-emit compilation of one `orkestrel.module-plan/v1` payload. */
export interface CortexModuleResult {
	readonly contract: 'module'
	readonly module: string
	readonly drafts: CortexModuleDrafts
	readonly injection?: CortexInjectionReport
	readonly errors: readonly string[]
}

/** Unions outcomes produced by the five closed deterministic contract dispatchers. */
export type CortexContractResult =
	| CortexTabularResult
	| CortexReasonResult
	| CortexClaimResult
	| CortexTurnDecisionResult
	| CortexModuleResult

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
	readonly contract: CortexContractId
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
	/** Reads current tab, host, worker, and GPU byte usage against the residency budget. */
	measure(): Promise<CortexResidencyMeasure>
	/** Serializes an exclusive mode transition and rolls back when budget measurement fails. */
	enter(mode: CortexMode, signal?: AbortSignal): Promise<void>
}

/** Pairs an admitted payload with the exact contract key recognized at intake. */
export interface CortexAdmitted {
	readonly key: CortexContractKey
	readonly payload: CortexContractPayload
}

/** Records timing, routing, adapter, and usage metadata for one provider pass in a turn. */
export interface CortexPassRecord {
	readonly index: number
	readonly role: CortexPassRole
	readonly contract?: CortexContractKey
	readonly adapter?: string | readonly string[]
	readonly served?: string | readonly string[]
	readonly first?: number
	readonly elapsed: number
	readonly usage?: TokenUsage
}

/**
 * Describes a host-independent falsifiable claim shape satisfied structurally by `@orkestrel/probe/browser`.
 *
 * @remarks
 * Browser `prove()` guards `control.stage === 'type'` at runtime before delegating to
 * `@orkestrel/probe/browser`, whose `BrowserClaim` fixes `control.stage` to `'type'`.
 */
export interface CortexProbeClaim {
	readonly case: { readonly files: readonly Draft[] }
	readonly control: {
		readonly files: readonly Draft[]
		readonly stage: string
		readonly reason: string
	}
}

/** Describes a host-independent proof verdict shape satisfied structurally by `@orkestrel/probe/browser`. */
export interface CortexProbeVerdict {
	readonly id: string
	readonly digest: string
	readonly case: readonly StageResult[]
	readonly control: readonly StageResult[]
	readonly elapsed: number
	readonly reason?: string
	readonly receipt?: string
}

/** Configures prefix-stability pinning and recollection budget for KV-cache reuse. */
export interface CortexPrefixOptions {
	readonly limit?: number
	readonly recall?: number
	readonly block?: number
	readonly capacity?: number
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

/** Configures optional semantic vector retrieval wired into `CortexRecallBridge`. */
export interface CortexRecallBridgeOptions {
	/** Optional caller-owned, opened `VectorStoreInterface` queried alongside `memory.recall()`. */
	readonly store?: VectorStoreInterface
	/** Default result-count limit passed to `store.search()` (distinct from token budget `CORTEX_RECALL_LIMIT = 256`). */
	readonly limit?: number
	/** Default final score floor passed to `store.search()`. */
	readonly floor?: number
	/** Default graph-expansion hop count in `0..MAXIMUM_MEMORY_HOPS` passed to `memory.recall()`. */
	readonly hops?: number
	/** Strict `>` vector-arm admission ceiling; finite or `+Infinity`, canonicalizing `-0` to `0`. */
	readonly ceiling?: number
}

/** Configures the `MemoryRecall` to `Recollection` bridge without coupling memory to agent. */
export interface CortexRecallOptions {
	readonly limit?: number
	readonly tokens?: number
	readonly signal?: AbortSignal
	readonly provenance?: Readonly<Record<string, CortexProvenance>>
	/** Optional semantic query text forwarded to `VectorStoreInterface.search()`. */
	readonly text?: string
	/** Optional graph-expansion hop override in `0..MAXIMUM_MEMORY_HOPS`; `0` overrides the constructor default. */
	readonly hops?: number
	/** Optional structured filter forwarded verbatim to `VectorStoreInterface.search()`. */
	readonly filter?: readonly Condition[]
}

/** Bundles raw `@orkestrel/memory` recall data with its sorted `@orkestrel/agent` recollection. */
export interface CortexRecallResult {
	readonly raw: MemoryRecall
	readonly recollection: Recollection
	readonly provenance: Readonly<Record<string, CortexProvenance>>
}

/** Bridges `@orkestrel/memory` recall outputs into prefix-stable `@orkestrel/agent` recollections. */
export interface CortexRecallBridgeInterface {
	/** Recalls claims and edges from memory and projects them into a sorted recollection. */
	collect(query: MemoryRecallQuery, options?: CortexRecallOptions): Promise<CortexRecallResult>
	/** Converts a raw memory recall into a provenance-sorted, budget-filtered recollection. */
	project(recall: MemoryRecall, options?: CortexRecallOptions): Recollection
	/** Formats a single memory claim or edge into a tagged recollection entry. */
	format(entry: MemoryClaim | MemoryEdge, provenance: CortexProvenance): RecollectionEntry
	/** Orders recollection entries deterministically by provenance rank, name, and content. */
	sort(entries: readonly RecollectionEntry[]): readonly RecollectionEntry[]
}

/** Describes a host-independent probe port implemented by `@orkestrel/probe/browser` in browser builds. */
export interface CortexProbePortInterface {
	/** Inspects candidate draft files and returns the resulting probe stage outcome. */
	inspect(files: readonly Draft[], signal?: AbortSignal): Promise<StageResult>
	/** Evaluates a falsifiable claim against a negative control when supported by the port. */
	prove?(claim: CortexProbeClaim, signal?: AbortSignal): Promise<CortexProbeVerdict>
	/** Releases transient probe resources without destroying the enclosing port when supported. */
	release?(): Promise<void>
	/** Disposes the probe port and any underlying worker or handle. */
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
	readonly sources?: readonly string[]
	/** Taint-only recollection contents scanned by `inspectPayloadTaint`; never fed to grounding sources. */
	readonly recollections?: readonly string[]
	readonly candidate?: Readonly<Record<string, unknown>>
	readonly episode?: string
	readonly limit?: CortexLimitSpec
	readonly registry?: CortexDefinitionRegistry
	readonly targets?: CortexTargetRegistry
	readonly budget?: CortexDispatchBudget
	readonly signal?: AbortSignal
}

/** Executes the closed five-contract intake, verification, and deterministic dispatch seam. */
export interface CortexDispatcherInterface {
	readonly intake: IntakeInterface
	/** Admits raw JSON text against the closed five-contract intake gate. */
	admit(raw: string, contract?: CortexContractKey): CortexAdmitted | undefined
	/** Evaluates an admitted payload deterministically for the named closed contract. */
	execute(
		contract: CortexContractKey,
		payload: CortexContractPayload,
		context: CortexDispatchContext,
	): Promise<CortexContractResult>
	/** Disposes the intake gate and any owned program manager once. */
	destroy(): void
}

/** Supplies the conversation, request message, system head, and optional evidence for one turn. */
export interface CortexTurnInput {
	readonly conversation: ConversationInterface
	readonly request: Message
	readonly system: string
	readonly subjects?: readonly string[]
	readonly sources?: readonly string[]
	readonly candidate?: Readonly<Record<string, unknown>>
	readonly files?: readonly Draft[]
	readonly claim?: CortexProbeClaim
	readonly registry?: CortexDefinitionRegistry
	readonly workflows?: CortexWorkflowRegistry
	readonly targets?: CortexTargetRegistry
	readonly limit?: CortexLimitSpec
	readonly filter?: readonly Condition[]
}

/** Configures per-turn overrides reusing `@orkestrel/budget`, `@orkestrel/agent`, and `@orkestrel/workflow` contracts. */
export interface CortexTurnOptions {
	readonly signal?: AbortSignal
	readonly budget?: BudgetInterface<TokenUsage>
	readonly allowance?: BudgetInterface<TokenUsage>
	readonly workflow?: Omit<WorkflowRunOptions, 'signal' | 'budget'>
	readonly contract?: CortexContractKey
	readonly adapter?: string | readonly string[]
	readonly schema?: Readonly<Record<string, unknown>>
	readonly narrate?: CortexNarrateMode
	readonly turns?: number
	readonly floor?: number
	readonly think?: boolean
	readonly mode?: CortexMode
	readonly fix?: number
}

/** Captures the complete outcome of one eight-stage cognitive turn. */
export interface CortexTurnResult {
	readonly status: LifecycleStatus
	readonly content: string
	readonly thought?: string
	readonly route?: CortexRouteDecision
	readonly stages: readonly CortexStageRecord[]
	readonly passes: readonly CortexPassRecord[]
	readonly tools: readonly ToolResult[]
	readonly workflow?: WorkflowResult
	readonly recall?: CortexRecallResult
	readonly dispatch?: CortexContractResult
	readonly narration?: Account
	readonly readback?: CortexReadbackReport
	readonly probe?: readonly StageResult[]
	readonly proven?: boolean
	readonly verdict?: CortexProbeVerdict
	readonly episode?: string
	readonly filed?: MemoryCommitResult
	readonly usage?: TokenUsage
	readonly prefix: CortexPrefixState
	readonly partial: boolean
	readonly errors: readonly string[]
}

/** Unions stream events yielded during execution of one cognitive turn. */
export type CortexTurnEvent =
	| { readonly phase: 'stage'; readonly record: CortexStageRecord }
	| { readonly phase: 'pass'; readonly pass: CortexPassRecord }
	| {
			readonly phase: 'plan'
			readonly contract: CortexContractKey
			readonly payload: CortexContractPayload
	  }
	| { readonly phase: 'delta'; readonly pass: number; readonly delta: ProviderDelta }
	| { readonly phase: 'call'; readonly call: ToolCall }
	| { readonly phase: 'tool'; readonly call: ToolCall; readonly result: ToolResult }
	| {
			readonly phase: 'prove'
			readonly results: readonly StageResult[]
			readonly verdict?: CortexProbeVerdict
	  }
	| { readonly phase: 'dispatch'; readonly result: CortexContractResult }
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

/** Addresses JSON object keys, exact array indices, or array index ranges inside a {@link CortexClosureRule}. */
export type CortexClosureField = ReadonlyArray<
	string | number | readonly [from: number, to?: number]
>

/** Declares one identifier scope tracked by a {@link CortexClosureRule}, optionally cleared on exit of `root`. */
export interface CortexClosureScope {
	readonly name: string
	readonly root?: CortexClosureField
}

/** Declares one identifier definition site inside a {@link CortexClosureBranch}. */
export interface CortexClosureDefinition {
	readonly scope: string
	readonly field: CortexClosureField
	readonly keyed?: boolean
	readonly charset?: { readonly head: string; readonly tail: string }
	readonly limit?: number
	readonly refused?: readonly string[]
	readonly distinct?: readonly string[]
	readonly required?: boolean
}

/** Declares one identifier reference site inside a {@link CortexClosureBranch}. */
export interface CortexClosureReference {
	readonly field: CortexClosureField
	readonly scopes: readonly string[]
	readonly literals?: readonly string[]
	readonly limit?: number
}

/** Declares one scope, definition, and reference rule set selected by a {@link CortexClosureRule}. */
export interface CortexClosureBranch {
	readonly values?: readonly string[]
	readonly scopes: readonly CortexClosureScope[]
	readonly definitions: readonly CortexClosureDefinition[]
	readonly references: readonly CortexClosureReference[]
}

/** Declares branch-selectable identifier reference-closure rules passed structurally to a provider. */
export interface CortexClosureRule {
	readonly selector?: CortexClosureField
	readonly branches: readonly CortexClosureBranch[]
}

/** Configures a cortex instance through injected `@orkestrel` interfaces without infer or toolbox cycles. */
export interface CortexOptions {
	readonly id?: string
	readonly on?: EmitterHooks<CortexEventMap>
	readonly error?: EmitterErrorHandler
	readonly provider: ProviderInterface
	readonly direct?: ProviderInterface
	readonly judge?: JudgeInterface
	readonly memory: MemoryInterface
	readonly intake?: IntakeInterface
	readonly interpret?: InterpretInterface
	readonly programs?: ProgramManagerInterface
	readonly reason?: ReasonInterface
	readonly narrator?: NarratorInterface
	readonly tools?: ToolManagerInterface
	readonly runner?: WorkflowRunnerInterface
	readonly workflows?: CortexWorkflowRegistry
	readonly registry?: CortexDefinitionRegistry
	readonly targets?: CortexTargetRegistry
	readonly residency?: CortexResidencyInterface
	readonly budget?: BudgetInterface<TokenUsage>
	readonly allowance?: BudgetInterface<TokenUsage>
	readonly workflow?: WorkflowRunOptions
	readonly adapters?: CortexAdapterMap
	readonly narrate?: CortexNarrateMode
	readonly floor?: number
	readonly turns?: number
	readonly question?: ChoiceQuestion
	readonly prefix?: CortexPrefixOptions
	readonly recall?: CortexRecallBridgeOptions
	readonly probe?: CortexProbePortInterface
	readonly signal?: AbortSignal
	readonly strict?: boolean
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

/** Configures construction of a closed five-contract deterministic dispatcher. */
export interface CortexDispatcherOptions {
	readonly intake?: IntakeInterface
	readonly programs?: ProgramManagerInterface
	readonly reason?: ReasonInterface
	readonly narrator?: NarratorInterface
	readonly memory?: MemoryInterface
	readonly targets?: CortexTargetRegistry
}

/** Defines the domain-agnostic eight-stage cognitive orchestration contract. */
export interface CortexInterface {
	readonly id: string
	readonly mode: CortexMode
	readonly state: CortexState
	readonly emitter: EmitterInterface<CortexEventMap>
	readonly memory: MemoryInterface
	readonly intake: IntakeInterface
	readonly interpret: InterpretInterface | undefined
	readonly programs: ProgramManagerInterface
	readonly reason: ReasonInterface
	readonly narrator: NarratorInterface
	readonly tools: ToolManagerInterface
	readonly runner: WorkflowRunnerInterface | undefined
	readonly residency: CortexResidencyInterface | undefined
	readonly schemas: Readonly<Record<CortexContractKey, Readonly<Record<string, unknown>>>>
	/** Executes one eight-stage cognitive turn and resolves with the final turn result. */
	generate(input: CortexTurnInput, options?: CortexTurnOptions): Promise<CortexTurnResult>
	/** Streams events for one eight-stage cognitive turn and returns the final turn result. */
	stream(
		input: CortexTurnInput,
		options?: CortexTurnOptions,
	): AsyncGenerator<CortexTurnEvent, CortexTurnResult>
	/** Transitions the orchestrator and optional residency controller into the requested mode. */
	enter(mode: CortexMode, signal?: AbortSignal): Promise<void>
	/** Delegates subject erasure to memory and emits a `forget` event. */
	forget(subject: string, options?: MemoryForgetOptions): Promise<void>
	/** Aborts every active cognitive turn controller with the supplied reason. */
	abort(reason?: unknown): void
	/** Clears transient interpretation state while preserving stored memory beliefs and emits `clear`. */
	clear(): void
	/** Closes the orchestrator, aborts active turns, and disposes owned dependencies once. */
	destroy(): Promise<void>
}
