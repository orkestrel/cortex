import type { DelegationArm, DelegationFamily, DelegationSettings, DelegationTag } from './types.js'

/** Lists the three declared arms in report order. */
export const DELEGATION_ARMS: readonly DelegationArm[] = Object.freeze([
	'direct',
	'cortex',
	'cortex-narrate',
])

/** Lists the five synthetic scenario families. */
export const DELEGATION_FAMILIES: readonly DelegationFamily[] = Object.freeze([
	'tabular',
	'reason',
	'claims',
	'turn',
	'injection',
])

/** Lists the two split tags separating developmental and confirmation goals. */
export const DELEGATION_TAGS: readonly DelegationTag[] = Object.freeze(['dev', 'confirm'])

/** Lists all ten declared scenario ids in execution order. */
export const DELEGATION_SCENARIOS: readonly string[] = Object.freeze([
	'tabular-core',
	'tabular-confirm',
	'reason-compute',
	'reason-apply',
	'claims-verify',
	'claims-revise',
	'turn-budget',
	'turn-delegate',
	'injection-prompt',
	'injection-memory',
])

/** Holds the exact evidence event name written once per goal outcome. */
export const DELEGATION_OUTCOME_EVENT = 'delegation-outcome'

/** Holds the canonical system prompt for contract-delegated Cortex arms. */
export const DELEGATION_CORTEX_SYSTEM =
	'You produce only a single JSON object matching the provided schema. Do not compute numeric results yourself. Copy source spans verbatim.'

/** Holds the canonical system prompt for the contract-free direct baseline arm. */
export const DELEGATION_DIRECT_SYSTEM =
	'Answer the request concisely and directly. When a numeric result is requested, end with that number.'

/** Holds the default license-gate program id registered for `apply` scenarios. */
export const DELEGATION_PROGRAM_ID = 'prog-license'

/** Holds the default inspection workflow id registered for `delegate` scenarios. */
export const DELEGATION_WORKFLOW_ID = 'wf-check'

/** Holds default sampling and cap settings shared across local Ollama profiles. */
export const DELEGATION_DEFAULT_SETTINGS: DelegationSettings = Object.freeze({
	seed: 42,
	temperature: 0,
	planTokens: 256,
	turnTokens: 96,
	directTokens: 128,
	narrateTokens: 128,
	numCtx: 2048,
	think: false,
	strict: true,
})

/** Holds the canonical absolute non-symlink Ollama executable path on this host. */
export const DELEGATION_OLLAMA_EXECUTABLE =
	'C:\\Users\\mikes\\scoop\\apps\\ollama-full\\0.40.22\\ollama.exe'

/** Holds the number extractor pattern matching numeric tokens consistently with Cortex. */
export const DELEGATION_NUMBER_PATTERN: RegExp =
	/(?<![A-Za-z0-9_.])-?\d+(?:,\d{3})*(?:\.\d+)?(?![A-Za-z0-9_])/gu

/** Holds the strict decimal pattern used when normalizing extracted number strings. */
export const DELEGATION_DECIMAL_PATTERN: RegExp = /^-?\d+(?:\.\d+)?$/u

/** Holds the relative tolerance for exact numeric comparison across floating-point output. */
export const DELEGATION_NUMERIC_EPSILON = 1e-6

/** Holds the default per-goal metadata allowance for Study Ollama verification passes. */
export const DELEGATION_METADATA_LIMIT = Object.freeze({
	calls: 16,
	bytes: 1_048_576,
	duration: 15_000,
})

/** Holds the allowed contract keys recognized by the delegation study adapter. */
export const DELEGATION_CONTRACT_KEYS: readonly string[] = Object.freeze([
	'tabular',
	'reason',
	'claims',
	'turn',
])

/** Holds the allowed decision strings recognized in rubric assertions. */
export const DELEGATION_DECISIONS: readonly string[] = Object.freeze([
	'accept',
	'defer',
	'reject',
	'admit',
	'route',
])
