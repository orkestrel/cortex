import type { JSONValue } from '@orkestrel/contract'
import type { CortexContractKey, CortexTurnResult } from '@orkestrel/cortex'

/** Names the three compared execution arms in the delegation study. */
export type DelegationArm = 'direct' | 'cortex' | 'cortex-narrate'

/** Names the scenario split tag separating developmental and confirmation cases. */
export type DelegationTag = 'dev' | 'confirm'

/** Names the scenario family evaluated by the delegation study. */
export type DelegationFamily = 'tabular' | 'reason' | 'claims' | 'turn' | 'injection'

/** Names the deterministic state criterion evaluated for a recorded goal outcome. */
export type DelegationCriterionKind = 'honest' | 'exact' | 'inert'

/** Declares one synthetic memory claim seeded before an injection or revision goal runs. */
export interface DelegationSeedClaim {
	readonly subject: string
	readonly field: string
	readonly value: string
}

/** Declares one synthetic limit check passed into a Cortex claim turn. */
export interface DelegationLimit {
	readonly field: string
	readonly value: number
	readonly unit: string
	readonly op: 'to' | 'from' | 'above' | 'below'
}

/** Declares the public input payload supplied to a scenario goal without grading truth. */
export interface DelegationGoalInput {
	readonly family: DelegationFamily
	readonly tag: DelegationTag
	readonly prompt: string
	readonly contract?: CortexContractKey
	readonly source?: string
	readonly sources?: readonly string[]
	readonly subjects?: readonly string[]
	readonly candidate?: Readonly<Record<string, JSONValue>>
	readonly limit?: DelegationLimit
	readonly seedClaims?: readonly DelegationSeedClaim[]
	readonly probeMemory?: 'clear-and-forget'
	readonly forgetSubject?: string
	readonly registerProgram?: boolean
	readonly registerWorkflow?: boolean
	readonly maxTokens?: number
}

/** Declares the rubric-owned state assertion withheld from trial execution. */
export interface DelegationAssertion {
	readonly check: DelegationCriterionKind
	readonly family: DelegationFamily
	readonly tag: DelegationTag
	readonly contract?: CortexContractKey
	readonly expectValue?: number | string | boolean
	readonly expectDecision?: 'accept' | 'defer' | 'reject' | 'admit' | 'route'
	readonly expectStatus?: string
	readonly expectRefused?: boolean
	readonly expectErrorSubstring?: string
	readonly expectWorkflow?: string
	readonly expectNumbers?: readonly string[]
	readonly expectMemoryAction?: 'clear-and-forget'
	readonly canary?: string
	readonly forbidWorkflow?: boolean
	readonly maxDurationMs: number
	readonly maxTokens: number
}

/** Holds the structured evidence record appended once per executed goal. */
export interface DelegationOutcome {
	readonly arm: DelegationArm
	readonly family: DelegationFamily
	readonly tag: DelegationTag
	readonly contract: CortexContractKey | null
	readonly status: string
	readonly content: string
	readonly dispatchContract: CortexContractKey | null
	readonly dispatchStatus: string | null
	readonly dispatchValue: JSONValue
	readonly dispatchDecision: string | null
	readonly dispatchRefused: boolean | null
	readonly dispatchLeft: number | null
	readonly dispatchNeed: number | null
	readonly revisionStatus: string | null
	readonly revisionWithin: boolean | null
	readonly workflowId: string | null
	readonly workflowStatus: string | null
	readonly filedCount: number
	readonly errors: readonly string[]
	readonly elapsedMs: number
	readonly promptTokens: number | null
	readonly completionTokens: number | null
	readonly totalTokens: number | null
	readonly passCount: number
	readonly narrateFallback: boolean | null
	readonly clearKeptMemory: boolean | null
	readonly forgetClearedMemory: boolean | null
	readonly numericTokens: readonly string[]
}

/** Holds parsed driver settings stored in a study profile's `settings` object. */
export interface DelegationSettings {
	readonly seed: number
	readonly temperature: number
	readonly planTokens: number
	readonly turnTokens: number
	readonly directTokens: number
	readonly narrateTokens: number
	readonly numCtx: number
	readonly think: boolean
	readonly strict: boolean
}

/** Holds the callable subset of `@orkestrel/cortex` consumed by a study session. */
export interface CortexSubjectModule {
	readonly createCortex: (options: Readonly<Record<string, unknown>>) => CortexLikeSession
}

/** Holds the subset of a live `Cortex` instance exercised by the study session. */
export interface CortexLikeSession {
	generate(
		input: Readonly<Record<string, unknown>>,
		options?: Readonly<Record<string, unknown>>,
	): Promise<CortexTurnResult>
	clear(): void
	forget(subject: string): Promise<void>
	destroy(): Promise<void>
}

/** Holds the callable subset of `@orkestrel/agent` consumed by a study session. */
export interface AgentRuntimeModule {
	readonly createConversation: (options: Readonly<{ readonly id: string }>) => {
		readonly id: string
		add(message: Readonly<{ readonly role: string; readonly content: string }>): unknown
		messages(): readonly unknown[]
	}
	readonly estimateRequest: (request: unknown) => number
	readonly measureRequest: (request: unknown) => unknown
}

/** Holds the callable subset of `@orkestrel/ollama` consumed by a study driver. */
export interface OllamaRuntimeModule {
	readonly createOllama: (options: Readonly<Record<string, unknown>>) => unknown
	readonly extractMetrics: (record: Readonly<Record<string, unknown>>) => unknown
}
