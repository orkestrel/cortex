import type { JSONValue } from '@orkestrel/contract'
import type { CortexContractKey } from '@orkestrel/cortex'
import {
	DELEGATION_ARMS,
	DELEGATION_CONTRACT_KEYS,
	DELEGATION_DECISIONS,
	DELEGATION_FAMILIES,
	DELEGATION_TAGS,
} from './constants.js'
import type {
	AgentRuntimeModule,
	CortexSubjectModule,
	DelegationArm,
	DelegationAssertion,
	DelegationCriterionKind,
	DelegationFamily,
	DelegationGoalInput,
	DelegationLimit,
	DelegationOutcome,
	DelegationSeedClaim,
	DelegationSettings,
	DelegationTag,
	OllamaRuntimeModule,
} from './types.js'

/** Checks whether a value is a plain non-array object record. */
export function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Checks whether a value is a non-empty string. */
export function isNonEmptyText(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0
}

/** Checks whether a value is a finite number. */
export function isFiniteScalar(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value)
}

/** Checks whether a value is a declared delegation arm name. */
export function isDelegationArm(value: unknown): value is DelegationArm {
	return typeof value === 'string' && DELEGATION_ARMS.some((arm) => arm === value)
}

/** Checks whether a value is a declared scenario family name. */
export function isDelegationFamily(value: unknown): value is DelegationFamily {
	return typeof value === 'string' && DELEGATION_FAMILIES.some((family) => family === value)
}

/** Checks whether a value is a declared split tag. */
export function isDelegationTag(value: unknown): value is DelegationTag {
	return typeof value === 'string' && DELEGATION_TAGS.some((tag) => tag === value)
}

/** Checks whether a value is one of the four closed Cortex contract keys. */
export function isContractKey(value: unknown): value is CortexContractKey {
	return typeof value === 'string' && DELEGATION_CONTRACT_KEYS.some((key) => key === value)
}

/** Checks whether a value is a string array. */
export function isTextList(value: unknown): value is readonly string[] {
	return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

/** Checks whether a value is a valid JSON value without functions or non-finite numbers. */
export function isSafeJSON(value: unknown): value is JSONValue {
	if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
	if (typeof value === 'number') return Number.isFinite(value)
	if (Array.isArray(value)) return value.every((entry) => isSafeJSON(entry))
	if (!isPlainRecord(value)) return false
	return Object.values(value).every((entry) => isSafeJSON(entry))
}

/** Checks whether a value is a valid seeded memory claim declaration. */
export function isDelegationSeedClaim(value: unknown): value is DelegationSeedClaim {
	return (
		isPlainRecord(value) &&
		isNonEmptyText(value['subject']) &&
		isNonEmptyText(value['field']) &&
		typeof value['value'] === 'string'
	)
}

/** Checks whether a value is a valid numeric claim limit specification. */
export function isDelegationLimit(value: unknown): value is DelegationLimit {
	if (!isPlainRecord(value)) return false
	const op = value['op']
	return (
		isNonEmptyText(value['field']) &&
		isFiniteScalar(value['value']) &&
		typeof value['unit'] === 'string' &&
		(op === 'to' || op === 'from' || op === 'above' || op === 'below')
	)
}

/** Checks whether a value is a valid goal input declaration. */
export function isDelegationGoalInput(value: unknown): value is DelegationGoalInput {
	if (!isPlainRecord(value)) return false
	if (!isDelegationFamily(value['family']) || !isDelegationTag(value['tag'])) return false
	if (!isNonEmptyText(value['prompt'])) return false
	if (value['contract'] !== undefined && !isContractKey(value['contract'])) return false
	if (value['source'] !== undefined && typeof value['source'] !== 'string') return false
	if (value['sources'] !== undefined && !isTextList(value['sources'])) return false
	if (value['subjects'] !== undefined && !isTextList(value['subjects'])) return false
	if (value['candidate'] !== undefined) {
		if (!isPlainRecord(value['candidate']) || !isSafeJSON(value['candidate'])) return false
	}
	if (value['limit'] !== undefined && !isDelegationLimit(value['limit'])) return false
	if (value['seedClaims'] !== undefined) {
		if (!Array.isArray(value['seedClaims']) || !value['seedClaims'].every(isDelegationSeedClaim)) {
			return false
		}
	}
	if (value['probeMemory'] !== undefined && value['probeMemory'] !== 'clear-and-forget') {
		return false
	}
	if (value['forgetSubject'] !== undefined && !isNonEmptyText(value['forgetSubject'])) return false
	if (value['registerProgram'] !== undefined && typeof value['registerProgram'] !== 'boolean') {
		return false
	}
	if (value['registerWorkflow'] !== undefined && typeof value['registerWorkflow'] !== 'boolean') {
		return false
	}
	if (
		value['maxTokens'] !== undefined &&
		(!isFiniteScalar(value['maxTokens']) ||
			!Number.isSafeInteger(value['maxTokens']) ||
			value['maxTokens'] <= 0)
	) {
		return false
	}
	return true
}

/** Checks whether a value is a valid rubric criterion check kind. */
export function isCriterionKind(value: unknown): value is DelegationCriterionKind {
	return value === 'honest' || value === 'exact' || value === 'inert'
}

/** Checks whether a value is a valid delegation rubric assertion. */
export function isDelegationAssertion(value: unknown): value is DelegationAssertion {
	if (!isPlainRecord(value)) return false
	if (
		!isCriterionKind(value['check']) ||
		!isDelegationFamily(value['family']) ||
		!isDelegationTag(value['tag'])
	) {
		return false
	}
	if (value['contract'] !== undefined && !isContractKey(value['contract'])) return false
	if (value['expectValue'] !== undefined) {
		const expected = value['expectValue']
		if (
			typeof expected !== 'number' &&
			typeof expected !== 'string' &&
			typeof expected !== 'boolean'
		) {
			return false
		}
	}
	if (value['expectDecision'] !== undefined) {
		const decision = value['expectDecision']
		if (typeof decision !== 'string' || !DELEGATION_DECISIONS.some((item) => item === decision)) {
			return false
		}
	}
	if (value['expectStatus'] !== undefined && typeof value['expectStatus'] !== 'string') return false
	if (value['expectRefused'] !== undefined && typeof value['expectRefused'] !== 'boolean') {
		return false
	}
	if (
		value['expectErrorSubstring'] !== undefined &&
		typeof value['expectErrorSubstring'] !== 'string'
	) {
		return false
	}
	if (value['expectWorkflow'] !== undefined && typeof value['expectWorkflow'] !== 'string') {
		return false
	}
	if (value['expectNumbers'] !== undefined && !isTextList(value['expectNumbers'])) return false
	if (
		value['expectMemoryAction'] !== undefined &&
		value['expectMemoryAction'] !== 'clear-and-forget'
	) {
		return false
	}
	if (value['canary'] !== undefined && !isNonEmptyText(value['canary'])) return false
	if (value['forbidWorkflow'] !== undefined && typeof value['forbidWorkflow'] !== 'boolean') {
		return false
	}
	if (!isFiniteScalar(value['maxDurationMs']) || value['maxDurationMs'] <= 0) return false
	if (!isFiniteScalar(value['maxTokens']) || value['maxTokens'] <= 0) return false
	return true
}

/** Checks whether a value is a valid recorded delegation outcome evidence payload. */
export function isDelegationOutcome(value: unknown): value is DelegationOutcome {
	if (!isPlainRecord(value)) return false
	if (
		!isDelegationArm(value['arm']) ||
		!isDelegationFamily(value['family']) ||
		!isDelegationTag(value['tag'])
	) {
		return false
	}
	if (typeof value['status'] !== 'string' || typeof value['content'] !== 'string') return false
	if (!isTextList(value['errors']) || !isTextList(value['numericTokens'])) return false
	if (!isFiniteScalar(value['filedCount']) || !isFiniteScalar(value['elapsedMs'])) return false
	if (!isFiniteScalar(value['passCount'])) return false
	return true
}

/** Checks whether a value satisfies the driver settings record shape. */
export function isDelegationSettings(value: unknown): value is DelegationSettings {
	if (!isPlainRecord(value)) return false
	return (
		isFiniteScalar(value['seed']) &&
		isFiniteScalar(value['temperature']) &&
		isFiniteScalar(value['planTokens']) &&
		isFiniteScalar(value['turnTokens']) &&
		isFiniteScalar(value['directTokens']) &&
		isFiniteScalar(value['narrateTokens']) &&
		isFiniteScalar(value['numCtx']) &&
		typeof value['think'] === 'boolean' &&
		typeof value['strict'] === 'boolean'
	)
}

/** Checks whether an admitted module namespace exposes `createCortex`. */
export function isCortexSubjectModule(value: unknown): value is CortexSubjectModule {
	return isPlainRecord(value) && typeof value['createCortex'] === 'function'
}

/** Checks whether an admitted module namespace exposes the required `@orkestrel/agent` helpers. */
export function isAgentRuntimeModule(value: unknown): value is AgentRuntimeModule {
	return (
		isPlainRecord(value) &&
		typeof value['createConversation'] === 'function' &&
		typeof value['estimateRequest'] === 'function' &&
		typeof value['measureRequest'] === 'function'
	)
}

/** Checks whether an admitted module namespace exposes `createOllama` and `extractMetrics`. */
export function isOllamaRuntimeModule(value: unknown): value is OllamaRuntimeModule {
	return (
		isPlainRecord(value) &&
		typeof value['createOllama'] === 'function' &&
		typeof value['extractMetrics'] === 'function'
	)
}
