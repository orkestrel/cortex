import { isBudget } from '@orkestrel/budget'
import {
	attempt,
	isArray,
	isBoolean,
	isFiniteNumber,
	isFunction,
	isNonEmptyString,
	isNonNegativeInteger,
	isNonNegativeNumber,
	isObject,
	isRecord,
	isString,
} from '@orkestrel/contract'
import {
	CORTEX_CLAIM_ABSTAIN_REASONS,
	CORTEX_CLAIM_OPERATIONS,
	CORTEX_CLAIM_ROLES,
	CORTEX_CLAIM_TASKS,
	CORTEX_CONTRACT_KEYS,
	CORTEX_CONTRACTS,
	CORTEX_ERROR_CODES,
	CORTEX_FORBIDDEN_KEYS,
	CORTEX_LIMIT_OPS,
	CORTEX_MODES,
	CORTEX_MODULE_FORMS,
	CORTEX_MODULE_IDENT_PATTERN,
	CORTEX_MODULE_NAME_PATTERN,
	CORTEX_MODULE_OPS,
	CORTEX_MODULE_RESERVED,
	CORTEX_MODULE_STEP_IDS,
	CORTEX_NARRATE_MODES,
	CORTEX_PROTOTYPE_KEYS,
	CORTEX_PROVENANCE_RANKS,
	CORTEX_REASON_AGGREGATIONS,
	CORTEX_REASON_BINARY_OPS,
	CORTEX_REASON_CATEGORIES,
	CORTEX_REASON_COMPARISONS,
	CORTEX_REASON_IDENT_PATTERN,
	CORTEX_REASON_UNARY_OPS,
	CORTEX_STAGES,
	CORTEX_STATES,
	CORTEX_TABULAR_ABSTAIN_REASONS,
	CORTEX_TABULAR_OPS,
	CORTEX_TABULAR_RELATIONS,
	CORTEX_TURN_ROUTES,
	CORTEX_TURN_WHYS,
} from './constants.js'
import type {
	CortexAdapterManifest,
	CortexClaimEntry,
	CortexClaimPayload,
	CortexContractKey,
	CortexErrorCode,
	CortexLimitSpec,
	CortexMode,
	CortexModuleExport,
	CortexModuleForm,
	CortexModuleOp,
	CortexModuleParam,
	CortexModulePayload,
	CortexModuleStep,
	CortexNarrateMode,
	CortexProbePortInterface,
	CortexTurnRoute,
	CortexProvenance,
	CortexReasonCondition,
	CortexReasonDeduction,
	CortexReasonFact,
	CortexReasonFactor,
	CortexReasonPayload,
	CortexReasonRule,
	CortexReasonStep,
	CortexResidencyInterface,
	CortexStage,
	CortexState,
	CortexTabularCell,
	CortexTabularPayload,
	CortexTabularStep,
	CortexTurnPayload,
	CortexTurnSpan,
} from './types.js'

/** Checks whether an unknown value is a non-empty string excluding prototype keys. */
export function isSafeIdentifier(value: unknown): value is string {
	return isNonEmptyString(value) && !CORTEX_PROTOTYPE_KEYS.has(value)
}

/** Checks whether an unknown value is a string (allowing empty) excluding prototype keys. */
export function isSafeKeyOrEmpty(value: unknown): value is string {
	return isString(value) && !CORTEX_PROTOTYPE_KEYS.has(value)
}

/** Checks whether an unknown value is a valid non-reserved module identifier. */
export function isSafeModuleIdent(value: unknown): value is string {
	return (
		isNonEmptyString(value) &&
		CORTEX_MODULE_IDENT_PATTERN.test(value) &&
		!CORTEX_MODULE_RESERVED.has(value)
	)
}

/** Checks whether an unknown value is a valid non-reserved module name. */
export function isSafeModuleName(value: unknown): value is string {
	return (
		isNonEmptyString(value) &&
		CORTEX_MODULE_NAME_PATTERN.test(value) &&
		!CORTEX_MODULE_RESERVED.has(value)
	)
}

/** Checks whether a record carries only keys from an explicit allowlist. */
export function hasOnlyAllowedKeys(
	record: Record<string, unknown>,
	allowed: readonly string[],
): boolean {
	const result = attempt(() =>
		Reflect.ownKeys(record).every((key) => typeof key === 'string' && allowed.includes(key)),
	)
	return result.success && result.value
}

/** Checks whether an unknown value carries any key banned from model-authored payloads. */
export function hasForbiddenKey(value: unknown, depth = 0): boolean {
	const result = attempt(() => {
		if (depth > 8) return true
		if (isArray(value)) return value.some((entry) => hasForbiddenKey(entry, depth + 1))
		if (!isRecord(value)) return false
		for (const key of Reflect.ownKeys(value)) {
			if (typeof key === 'string' && CORTEX_FORBIDDEN_KEYS.includes(key)) return true
			if (hasForbiddenKey(Reflect.get(value, key), depth + 1)) return true
		}
		return false
	})
	return !result.success || result.value
}

/** Checks whether an unknown value is a declared {@link CortexErrorCode}. */
export function isCortexErrorCode(value: unknown): value is CortexErrorCode {
	return typeof value === 'string' && CORTEX_ERROR_CODES.some((entry) => entry === value)
}

/** Checks whether an unknown value is a declared {@link CortexStage}. */
export function isCortexStage(value: unknown): value is CortexStage {
	return typeof value === 'string' && CORTEX_STAGES.some((entry) => entry === value)
}

/** Checks whether an unknown value is a declared {@link CortexMode}. */
export function isCortexMode(value: unknown): value is CortexMode {
	return typeof value === 'string' && CORTEX_MODES.some((entry) => entry === value)
}

/** Checks whether an unknown value is a declared {@link CortexNarrateMode}. */
export function isCortexNarrateMode(value: unknown): value is CortexNarrateMode {
	return typeof value === 'string' && CORTEX_NARRATE_MODES.some((entry) => entry === value)
}

/** Checks whether an unknown value is a declared {@link CortexTurnRoute}. */
export function isCortexTurnRoute(value: unknown): value is CortexTurnRoute {
	return typeof value === 'string' && CORTEX_TURN_ROUTES.some((entry) => entry === value)
}

/** Checks whether an unknown value is a declared {@link CortexState}. */
export function isCortexState(value: unknown): value is CortexState {
	return typeof value === 'string' && CORTEX_STATES.some((entry) => entry === value)
}

/** Checks whether an unknown value is a declared {@link CortexContractKey}. */
export function isCortexContractKey(value: unknown): value is CortexContractKey {
	return typeof value === 'string' && CORTEX_CONTRACT_KEYS.some((entry) => entry === value)
}

/** Checks whether an unknown value is a declared {@link CortexProvenance}. */
export function isCortexProvenance(value: unknown): value is CortexProvenance {
	return typeof value === 'string' && CORTEX_PROVENANCE_RANKS.some((entry) => entry === value)
}

/** Checks whether an unknown value is a valid {@link CortexTabularCell}. */
export function isCortexTabularCell(value: unknown): value is CortexTabularCell {
	const result = attempt(() => {
		if (!isRecord(value)) return false
		if (
			!hasOnlyAllowedKeys(value, [
				'source',
				'step',
				'table',
				'row',
				'col',
				'quote',
				'period',
				'unit',
				'scale',
			])
		) {
			return false
		}
		for (const key of [
			'source',
			'step',
			'table',
			'row',
			'col',
			'quote',
			'period',
			'unit',
			'scale',
		]) {
			if (value[key] !== undefined && !isString(value[key])) return false
		}
		if (value['source'] === 'step') {
			return isNonEmptyString(value['step'])
		}
		return (
			value['quote'] !== undefined ||
			value['source'] !== undefined ||
			(value['row'] !== undefined && value['col'] !== undefined)
		)
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexTabularStep}. */
export function isCortexTabularStep(value: unknown): value is CortexTabularStep {
	const result = attempt(() => {
		if (!isRecord(value)) return false
		if (
			!hasOnlyAllowedKeys(value, [
				'id',
				'op',
				'relation',
				'intent',
				'from',
				'to',
				'numerator',
				'denominator',
			])
		) {
			return false
		}
		if (!isNonEmptyString(value['id'])) return false
		if (!isString(value['op']) || !CORTEX_TABULAR_OPS.includes(value['op'])) return false
		if (!isString(value['relation']) || !CORTEX_TABULAR_RELATIONS.includes(value['relation'])) {
			return false
		}
		if (
			value['intent'] !== undefined &&
			value['intent'] !== 'change' &&
			value['intent'] !== 'decrease'
		) {
			return false
		}
		if (value['from'] !== undefined && !isCortexTabularCell(value['from'])) return false
		if (value['to'] !== undefined && !isCortexTabularCell(value['to'])) return false
		if (value['numerator'] !== undefined && !isCortexTabularCell(value['numerator'])) return false
		if (value['denominator'] !== undefined && !isCortexTabularCell(value['denominator'])) {
			return false
		}
		if (value['op'] === 'divide') {
			return (
				value['numerator'] !== undefined &&
				value['denominator'] !== undefined &&
				value['from'] === undefined &&
				value['to'] === undefined &&
				value['intent'] === undefined
			)
		}
		return (
			value['from'] !== undefined &&
			value['to'] !== undefined &&
			value['numerator'] === undefined &&
			value['denominator'] === undefined
		)
	})
	return result.success && result.value
}

/** Checks whether an unknown value conforms to `orkestrel.tabular-program/v1`. */
export function isCortexTabularPayload(value: unknown): value is CortexTabularPayload {
	const result = attempt(() => {
		if (!isRecord(value) || hasForbiddenKey(value)) return false
		if (value['status'] === 'answer') {
			if (!hasOnlyAllowedKeys(value, ['status', 'steps', 'result', 'unit', 'scale'])) return false
			if (!isArray(value['steps']) || !value['steps'].every(isCortexTabularStep)) return false
			if (value['result'] !== undefined && !isString(value['result'])) return false
			if (value['unit'] !== undefined && !isString(value['unit'])) return false
			if (value['scale'] !== undefined && !isString(value['scale'])) return false
			return true
		}
		if (value['status'] === 'abstain') {
			if (!hasOnlyAllowedKeys(value, ['status', 'reason', 'evidence'])) return false
			if (!isString(value['reason']) || !CORTEX_TABULAR_ABSTAIN_REASONS.includes(value['reason'])) {
				return false
			}
			if (!isArray(value['evidence']) || !value['evidence'].every(isString)) return false
			return true
		}
		return false
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexReasonStep}. */
export function isCortexReasonStep(value: unknown): value is CortexReasonStep {
	const result = attempt(() => {
		if (!isArray(value)) return false
		if (
			!isSafeIdentifier(value[0]) ||
			!CORTEX_REASON_IDENT_PATTERN.test(value[0]) ||
			!isString(value[1]) ||
			!isSafeIdentifier(value[2])
		) {
			return false
		}
		if (CORTEX_REASON_UNARY_OPS.has(value[1])) return value.length === 3
		if (CORTEX_REASON_BINARY_OPS.has(value[1])) {
			return value.length === 4 && isSafeIdentifier(value[3])
		}
		return false
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexReasonCondition}. */
export function isCortexReasonCondition(value: unknown): value is CortexReasonCondition {
	const result = attempt(() => {
		if (!isRecord(value) || !hasOnlyAllowedKeys(value, ['field', 'op', 'value'])) return false
		if (!isSafeIdentifier(value['field'])) return false
		if (!isString(value['op']) || !CORTEX_REASON_COMPARISONS.includes(value['op'])) return false
		const target = value['value']
		return target === null || isString(target) || isFiniteNumber(target) || isBoolean(target)
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexReasonFactor}. */
export function isCortexReasonFactor(value: unknown): value is CortexReasonFactor {
	const result = attempt(() => {
		if (!isRecord(value) || !hasOnlyAllowedKeys(value, ['id', 'from', 'val', 'weight']))
			return false
		if (!isSafeIdentifier(value['id']) || !isSafeIdentifier(value['from'])) return false
		if (value['val'] !== undefined && !isFiniteNumber(value['val'])) return false
		if (value['weight'] !== undefined && !isFiniteNumber(value['weight'])) return false
		return true
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexReasonRule}. */
export function isCortexReasonRule(value: unknown): value is CortexReasonRule {
	const result = attempt(() => {
		if (!isRecord(value) || !hasOnlyAllowedKeys(value, ['id', 'when', 'then'])) return false
		if (!isSafeIdentifier(value['id'])) return false
		if (!isArray(value['when']) || !value['when'].every(isCortexReasonCondition)) return false
		return isCortexReasonCondition(value['then'])
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexReasonFact}. */
export function isCortexReasonFact(value: unknown): value is CortexReasonFact {
	const result = attempt(() => {
		if (!isRecord(value) || !hasOnlyAllowedKeys(value, ['pred', 'terms'])) return false
		if (!isSafeIdentifier(value['pred'])) return false
		if (!isArray(value['terms'])) return false
		return value['terms'].every((term) => isString(term) || isFiniteNumber(term) || isBoolean(term))
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexReasonDeduction}. */
export function isCortexReasonDeduction(value: unknown): value is CortexReasonDeduction {
	const result = attempt(() => {
		if (!isRecord(value) || !hasOnlyAllowedKeys(value, ['id', 'premises', 'conclusion'])) {
			return false
		}
		if (!isSafeIdentifier(value['id'])) return false
		if (!isArray(value['premises']) || !value['premises'].every(isCortexReasonFact)) return false
		return isCortexReasonFact(value['conclusion'])
	})
	return result.success && result.value
}

/** Checks whether an unknown value conforms to `orkestrel.reason-plan/v1` and omits banned keys. */
export function isCortexReasonPayload(value: unknown): value is CortexReasonPayload {
	const result = attempt(() => {
		if (!isRecord(value) || hasForbiddenKey(value)) return false
		if (
			!hasOnlyAllowedKeys(value, [
				'kind',
				'in',
				'skip',
				'miss',
				'steps',
				'agg',
				'base',
				'factors',
				'rules',
				'facts',
				'deductions',
				'defId',
				'out',
				'question',
			])
		) {
			return false
		}
		if (!isString(value['kind']) || !CORTEX_REASON_CATEGORIES.includes(value['kind'])) {
			return false
		}
		const requireIdentIn =
			value['kind'] === 'math' || value['kind'] === 'quantitative' || value['kind'] === 'logical'
		if (
			!isRecord(value['in']) ||
			!Object.keys(value['in']).every(
				(key) =>
					isSafeIdentifier(key) && (!requireIdentIn || CORTEX_REASON_IDENT_PATTERN.test(key)),
			) ||
			!Object.values(value['in']).every(isString)
		) {
			return false
		}
		if (!isArray(value['skip']) || !value['skip'].every(isString)) return false
		if (!isArray(value['miss']) || !value['miss'].every(isString)) return false
		if (
			value['steps'] !== undefined &&
			(!isArray(value['steps']) || !value['steps'].every(isCortexReasonStep))
		) {
			return false
		}
		if (
			value['agg'] !== undefined &&
			(!isString(value['agg']) || !CORTEX_REASON_AGGREGATIONS.includes(value['agg']))
		) {
			return false
		}
		if (value['base'] !== undefined && !isFiniteNumber(value['base'])) return false
		if (
			value['factors'] !== undefined &&
			(!isArray(value['factors']) || !value['factors'].every(isCortexReasonFactor))
		) {
			return false
		}
		if (
			value['rules'] !== undefined &&
			(!isArray(value['rules']) || !value['rules'].every(isCortexReasonRule))
		) {
			return false
		}
		if (
			value['facts'] !== undefined &&
			(!isArray(value['facts']) || !value['facts'].every(isCortexReasonFact))
		) {
			return false
		}
		if (
			value['deductions'] !== undefined &&
			(!isArray(value['deductions']) || !value['deductions'].every(isCortexReasonDeduction))
		) {
			return false
		}
		if (value['defId'] !== undefined && !isSafeKeyOrEmpty(value['defId'])) return false
		if (value['out'] !== undefined && !isSafeKeyOrEmpty(value['out'])) return false
		if (value['question'] !== undefined && !isString(value['question'])) return false
		return true
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexClaimEntry}. */
export function isCortexClaimEntry(value: unknown): value is CortexClaimEntry {
	const result = attempt(() => {
		if (!isRecord(value)) return false
		if (
			!hasOnlyAllowedKeys(value, [
				'id',
				'role',
				'entity',
				'attr',
				'value',
				'unit',
				'quote',
				'op',
				'ref',
			])
		) {
			return false
		}
		if (
			!isSafeKeyOrEmpty(value['id']) ||
			!isSafeKeyOrEmpty(value['entity']) ||
			!isSafeKeyOrEmpty(value['attr'])
		) {
			return false
		}
		if (!isString(value['value']) || !isString(value['unit']) || !isString(value['quote'])) {
			return false
		}
		if (!isString(value['role']) || !CORTEX_CLAIM_ROLES.includes(value['role'])) return false
		const op = value['op']
		if (op !== null && (!isString(op) || !CORTEX_CLAIM_OPERATIONS.includes(op))) return false
		return value['ref'] === null || isSafeKeyOrEmpty(value['ref'])
	})
	return result.success && result.value
}

/** Checks whether an unknown value conforms to `orkestrel.claim-set/v1` and omits banned keys. */
export function isCortexClaimPayload(value: unknown): value is CortexClaimPayload {
	const result = attempt(() => {
		if (!isRecord(value) || hasForbiddenKey(value)) return false
		if (Object.hasOwn(value, 'status')) {
			if (!hasOnlyAllowedKeys(value, ['status', 'reason', 'evidence'])) return false
			if (value['status'] !== 'abstain') return false
			if (!isString(value['reason']) || !CORTEX_CLAIM_ABSTAIN_REASONS.includes(value['reason'])) {
				return false
			}
			return isArray(value['evidence']) && value['evidence'].every(isString)
		}
		if (!hasOnlyAllowedKeys(value, ['task', 'claims', 'miss'])) return false
		if (!isString(value['task']) || !CORTEX_CLAIM_TASKS.includes(value['task'])) return false
		if (!isArray(value['claims']) || !value['claims'].every(isCortexClaimEntry)) return false
		if (!isArray(value['miss']) || !value['miss'].every(isString)) return false
		const seen = new Set<string>()
		for (const entry of value['claims']) {
			if (entry.ref !== null && !seen.has(entry.ref)) return false
			if (entry.op !== null && value['task'] !== 'revise') return false
			seen.add(entry.id)
		}
		return true
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexTurnSpan}. */
export function isCortexTurnSpan(value: unknown): value is CortexTurnSpan {
	const result = attempt(() => {
		if (!isRecord(value) || !hasOnlyAllowedKeys(value, ['total', 'used', 'need', 'unit'])) {
			return false
		}
		return (
			isString(value['total']) &&
			isString(value['used']) &&
			isString(value['need']) &&
			isString(value['unit'])
		)
	})
	return result.success && result.value
}

/** Checks whether an unknown value conforms to `orkestrel.turn-step/v1` and omits banned keys. */
export function isCortexTurnPayload(value: unknown): value is CortexTurnPayload {
	const result = attempt(() => {
		if (!isRecord(value) || hasForbiddenKey(value)) return false
		if (!hasOnlyAllowedKeys(value, ['budget', 'route', 'target', 'why'])) return false
		if (value['budget'] !== null && !isCortexTurnSpan(value['budget'])) return false
		if (!isString(value['route']) || !CORTEX_TURN_ROUTES.includes(value['route'])) return false
		if (value['target'] !== null && !isSafeKeyOrEmpty(value['target'])) return false
		if (!isString(value['why']) || !CORTEX_TURN_WHYS.includes(value['why'])) return false
		if ((value['route'] === 'direct' || value['route'] === 'clarify') && value['target'] !== null) {
			return false
		}
		if (
			value['route'] !== 'direct' &&
			value['route'] !== 'clarify' &&
			(!isString(value['target']) || value['target'].trim().length === 0)
		) {
			return false
		}
		return true
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexAdapterManifest}. */
export function isCortexAdapterManifest(value: unknown): value is CortexAdapterManifest {
	const result = attempt(
		() =>
			isRecord(value) &&
			hasOnlyAllowedKeys(value, ['name', 'contract', 'digest', 'rank', 'bytes', 'base']) &&
			isNonEmptyString(value['name']) &&
			isString(value['contract']) &&
			Object.values(CORTEX_CONTRACTS).some((id) => id === value['contract']) &&
			isNonEmptyString(value['digest']) &&
			isNonNegativeInteger(value['rank']) &&
			value['rank'] >= 1 &&
			isNonNegativeNumber(value['bytes']) &&
			isNonEmptyString(value['base']),
	)
	return result.success && result.value
}

/** Checks whether an unknown value is a valid {@link CortexLimitSpec}. */
export function isCortexLimitSpec(value: unknown): value is CortexLimitSpec {
	const result = attempt(
		() =>
			isRecord(value) &&
			hasOnlyAllowedKeys(value, ['field', 'value', 'unit', 'op']) &&
			isNonEmptyString(value['field']) &&
			isFiniteNumber(value['value']) &&
			isString(value['unit']) &&
			isString(value['op']) &&
			CORTEX_LIMIT_OPS.includes(value['op']),
	)
	return result.success && result.value
}

/** Checks whether an unknown value implements {@link CortexResidencyInterface}. */
export function isCortexResidency(value: unknown): value is CortexResidencyInterface {
	const result = attempt(
		() =>
			isObject(value) &&
			isCortexMode(Reflect.get(value, 'mode')) &&
			isBudget(Reflect.get(value, 'budget')) &&
			isFunction(Reflect.get(value, 'measure')) &&
			isFunction(Reflect.get(value, 'enter')),
	)
	return result.success && result.value
}

/** Checks whether an unknown value implements {@link CortexProbePortInterface}. */
export function isCortexProbePort(value: unknown): value is CortexProbePortInterface {
	const result = attempt(
		() =>
			isObject(value) &&
			isFunction(Reflect.get(value, 'inspect')) &&
			isFunction(Reflect.get(value, 'destroy')),
	)
	return result.success && result.value
}

/** Checks whether an unknown value is a closed {@link CortexModuleForm} annotation. */
export function isCortexModuleForm(value: unknown): value is CortexModuleForm {
	return isString(value) && CORTEX_MODULE_FORMS.includes(value)
}

/** Checks whether an unknown value is a closed {@link CortexModuleOp} identifier. */
export function isCortexModuleOp(value: unknown): value is CortexModuleOp {
	return isString(value) && CORTEX_MODULE_OPS.includes(value)
}

/** Checks whether an unknown value is a closed {@link CortexModuleParam} record. */
export function isCortexModuleParam(value: unknown): value is CortexModuleParam {
	const result = attempt(
		() =>
			isRecord(value) &&
			hasOnlyAllowedKeys(value, ['name', 'form']) &&
			!hasForbiddenKey(value) &&
			isSafeModuleIdent(value['name']) &&
			isCortexModuleForm(value['form']),
	)
	return result.success && result.value
}

/** Checks whether an unknown value is a closed {@link CortexModuleStep} SSA record. */
export function isCortexModuleStep(value: unknown): value is CortexModuleStep {
	const result = attempt(() => {
		if (!isRecord(value)) return false
		if (!hasOnlyAllowedKeys(value, ['id', 'op', 'value', 'left', 'right', 'cond'])) return false
		if (hasForbiddenKey(value)) return false
		if (
			!isString(value['id']) ||
			!CORTEX_MODULE_STEP_IDS.includes(value['id']) ||
			!isCortexModuleOp(value['op'])
		) {
			return false
		}
		if (
			value['value'] !== undefined &&
			value['value'] !== null &&
			!(isString(value['value']) && value['value'].length <= 32) &&
			!isFiniteNumber(value['value']) &&
			!isBoolean(value['value'])
		) {
			return false
		}
		if (value['op'] === 'param' && !isSafeModuleIdent(value['value'])) return false
		if (value['left'] !== undefined && !isSafeModuleIdent(value['left'])) return false
		if (value['right'] !== undefined && !isSafeModuleIdent(value['right'])) return false
		if (value['cond'] !== undefined && !isSafeModuleIdent(value['cond'])) return false
		return true
	})
	return result.success && result.value
}

/** Checks whether an unknown value is a closed {@link CortexModuleExport} function record. */
export function isCortexModuleExport(value: unknown): value is CortexModuleExport {
	const result = attempt(() => {
		if (!isRecord(value)) return false
		if (!hasOnlyAllowedKeys(value, ['name', 'params', 'result', 'steps', 'out'])) return false
		if (hasForbiddenKey(value)) return false
		if (!isSafeModuleIdent(value['name']) || !isCortexModuleForm(value['result'])) {
			return false
		}
		if (!isSafeModuleIdent(value['out'])) return false
		if (!isArray(value['params']) || !value['params'].every(isCortexModuleParam)) return false
		if (
			!isArray(value['steps']) ||
			value['steps'].length === 0 ||
			value['steps'].length > CORTEX_MODULE_STEP_IDS.length
		) {
			return false
		}
		const paramNames = new Set(value['params'].map((param) => param.name))
		const defined = new Set<string>(paramNames)
		for (let index = 0; index < value['steps'].length; index += 1) {
			const step: unknown = value['steps'][index]
			if (!isCortexModuleStep(step) || step.id !== CORTEX_MODULE_STEP_IDS[index]) {
				return false
			}
			if (step.op === 'param' && (typeof step.value !== 'string' || !paramNames.has(step.value))) {
				return false
			}
			if (step.left !== undefined && !defined.has(step.left)) return false
			if (step.right !== undefined && !defined.has(step.right)) return false
			if (step.cond !== undefined && !defined.has(step.cond)) return false
			defined.add(step.id)
		}
		return defined.has(value['out'])
	})
	return result.success && result.value
}

/** Checks whether an unknown value satisfies `orkestrel.module-plan/v1`. */
export function isCortexModulePayload(value: unknown): value is CortexModulePayload {
	const result = attempt(() => {
		if (!isRecord(value)) return false
		if (!hasOnlyAllowedKeys(value, ['module', 'exports'])) return false
		if (hasForbiddenKey(value)) return false
		if (!isSafeModuleName(value['module'])) {
			return false
		}
		if (
			!isArray(value['exports']) ||
			value['exports'].length === 0 ||
			value['exports'].length > 2 ||
			!value['exports'].every(isCortexModuleExport)
		) {
			return false
		}
		return true
	})
	return result.success && result.value
}
