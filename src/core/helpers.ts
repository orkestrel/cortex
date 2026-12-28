import { estimateTokens, RECOLLECTION_SECTION_HEADER } from '@orkestrel/agent'
import type { Message, RecollectionEntry } from '@orkestrel/agent'
import { isFiniteNumber, isRecord, isString } from '@orkestrel/contract'
import { renderAccount, renderProse, scanAccountNarration } from '@orkestrel/interpret'
import type { AccountDefinition, NarratorInterface } from '@orkestrel/interpret'
import { renderMemoryClaim, renderMemoryEdge } from '@orkestrel/memory'
import type { MemoryClaim, MemoryEdge } from '@orkestrel/memory'
import {
	createAtom,
	createConstant,
	createDeduction,
	createDeductiveDefinition,
	createEquation,
	createFact,
	createFactorGroup,
	createFieldFactor,
	createLogicalDefinition,
	createOperation,
	createQuantitativeDefinition,
	createRule,
	createStaticFactor,
	createSymbolicDefinition,
	createVariable,
} from '@orkestrel/reason'
import type {
	Definition,
	MathOperation,
	ReasonResult,
	SymbolicDefinition,
	SymbolicExpression,
} from '@orkestrel/reason'
import {
	CORTEX_ANSWER_PATTERN,
	CORTEX_DIGIT_PATTERN,
	CORTEX_EQUALS_DIGIT_PATTERN,
	CORTEX_HISTORY_BLOCK,
	CORTEX_INDEX_PATTERN,
	CORTEX_INLINE_MATH_PATTERN,
	CORTEX_NUMBER_PATTERN,
	CORTEX_NUMERIC_PATTERN,
	CORTEX_PERCENT_PATTERN,
	CORTEX_PREFIX_LIMIT,
	CORTEX_PROVENANCE_RANKS,
	CORTEX_RANK_LIMIT,
	CORTEX_REASON_BINARY_OPS,
	CORTEX_REASON_UNARY_OPS,
	CORTEX_RECALL_LIMIT,
	CORTEX_REFUSAL_PATTERN,
	CORTEX_UNIT_ALIASES,
} from './constants.js'
import { CortexError } from './errors.js'
import type {
	CortexAdapterManifest,
	CortexCensusReport,
	CortexClaimPayload,
	CortexGroundVerdict,
	CortexPrefixInput,
	CortexPrefixOptions,
	CortexPrefixState,
	CortexProvenance,
	CortexReadbackReport,
	CortexReasonMathOp,
	CortexReasonPayload,
	CortexReasonStep,
	CortexTabularCell,
	CortexTabularStep,
	CortexThoughtReport,
} from './types.js'

/** Canonicalizes a unit spelling through {@link CORTEX_UNIT_ALIASES}, refusing unknown units. */
export function normalizeUnit(raw: string): string | undefined {
	const key = raw.trim().toLowerCase()
	return Object.hasOwn(CORTEX_UNIT_ALIASES, key) ? CORTEX_UNIT_ALIASES[key] : undefined
}

/** Normalizes a numeric token or string into its canonical decimal spelling. */
export function normalizeNumberToken(raw: string): string {
	const cleaned = raw.replaceAll(',', '').trim()
	if (!CORTEX_NUMERIC_PATTERN.test(cleaned)) return cleaned
	const parsed = Number(cleaned)
	return Number.isFinite(parsed) ? String(parsed) : cleaned
}

/** Parses a finite numeric value from a string or number without coercing loose prose. */
export function parseNumericValue(raw: string | number): number | undefined {
	if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined
	const cleaned = raw.replaceAll(',', '').trim()
	if (!CORTEX_DIGIT_PATTERN.test(cleaned)) return undefined
	const parsed = Number(cleaned)
	return Number.isFinite(parsed) ? parsed : undefined
}

/** Extracts normalized numeric occurrences and character spans from text. */
export function extractNumberMatches(
	text: string,
): ReadonlyArray<{ readonly norm: string; readonly start: number; readonly end: number }> {
	const matches: Array<{ readonly norm: string; readonly start: number; readonly end: number }> = []
	for (const match of text.matchAll(CORTEX_NUMBER_PATTERN)) {
		if (match[0] === undefined || match.index === undefined) continue
		matches.push({
			norm: normalizeNumberToken(match[0]),
			start: match.index,
			end: match.index + match[0].length,
		})
	}
	return matches
}

/** Parses a numeric value when a span holds one literal or one embedded number. */
export function parseNumericSpan(span: string): number | undefined {
	const direct = parseNumericValue(span)
	if (direct !== undefined) return direct
	const matches = extractNumberMatches(span)
	if (matches.length === 1 && matches[0] !== undefined) {
		const parsed = Number(matches[0].norm)
		return Number.isFinite(parsed) ? parsed : undefined
	}
	return undefined
}

/** Parses a numeric, boolean, null, or trimmed string scalar from a span. */
export function parseScalarSpan(span: string): unknown {
	const numeric = parseNumericSpan(span)
	if (numeric !== undefined) return numeric
	const lowered = span.trim().toLowerCase()
	if (lowered === 'true') return true
	if (lowered === 'false') return false
	if (lowered === 'null') return null
	return span.trim()
}

/** Collects every input variable key referenced by a reason plan. */
export function collectReferencedKeys(plan: CortexReasonPayload): ReadonlySet<string> {
	const used = new Set<string>()
	if (plan.steps !== undefined) {
		for (const step of plan.steps) {
			used.add(step[2])
			if (step[3] !== undefined) used.add(step[3])
		}
	}
	if (plan.out !== undefined) used.add(plan.out)
	if (plan.factors !== undefined) {
		for (const factor of plan.factors) {
			if (factor.from !== 'static') used.add(factor.from)
		}
	}
	if (plan.rules !== undefined) {
		for (const rule of plan.rules) {
			for (const condition of rule.when) used.add(condition.field)
		}
	}
	if (plan.facts !== undefined) {
		for (const fact of plan.facts) {
			for (const term of fact.terms) {
				if (typeof term === 'string') used.add(term)
			}
		}
	}
	return used
}

/** Finds the first occurrence of `span` in `text` that does not overlap any claimed range. */
export function findNonOverlappingSpan(
	text: string,
	span: string,
	used: ReadonlyArray<{ readonly start: number; readonly end: number }>,
): { readonly start: number; readonly end: number } | undefined {
	for (let pos = text.indexOf(span, 0); pos !== -1; pos = text.indexOf(span, pos + 1)) {
		const end = pos + span.length
		if (!used.some((range) => pos < range.end && end > range.start)) {
			return { start: pos, end }
		}
	}
	return undefined
}

/** Verifies multiset operand grounding, reachability, and reference closure for a reason plan. */
export function scanOperandCensus(prompt: string, plan: CortexReasonPayload): CortexCensusReport {
	const promptMatches = extractNumberMatches(prompt)
	const coveredIndices = new Set<number>()
	const coveredNorms: string[] = []
	const usedRanges: Array<{ readonly start: number; readonly end: number }> = []
	const ungrounded: string[] = []
	const unresolved: string[] = []
	const errors: string[] = []
	const entries = [
		...Object.entries(plan.in).map(([key, span]) => ({ label: `in.${key}`, span })),
		...plan.skip.map((span, index) => ({ label: `skip[${index}]`, span })),
	]
	for (const entry of entries) {
		if (entry.span.length === 0 || !prompt.includes(entry.span)) {
			ungrounded.push(`${entry.label}=${entry.span}`)
			errors.push(`${entry.label} span ${JSON.stringify(entry.span)} is not verbatim in prompt`)
			continue
		}
		if (CORTEX_NUMERIC_PATTERN.test(entry.span.replaceAll(',', '').trim())) {
			const norm = normalizeNumberToken(entry.span)
			const matchIndex = promptMatches.findIndex(
				(candidate, index) => !coveredIndices.has(index) && candidate.norm === norm,
			)
			const matched = matchIndex >= 0 ? promptMatches[matchIndex] : undefined
			if (matched === undefined) {
				ungrounded.push(`${entry.label}=${entry.span}`)
				errors.push(`${entry.label} numeric token ${norm} duplicates or lacks prompt occurrence`)
				continue
			}
			coveredIndices.add(matchIndex)
			coveredNorms.push(matched.norm)
			usedRanges.push({ start: matched.start, end: matched.end })
			continue
		}
		const range = findNonOverlappingSpan(prompt, entry.span, usedRanges)
		if (range !== undefined) {
			usedRanges.push(range)
			for (let index = 0; index < promptMatches.length; index += 1) {
				const candidate = promptMatches[index]
				if (
					candidate !== undefined &&
					candidate.start >= range.start &&
					candidate.end <= range.end
				) {
					coveredIndices.add(index)
					coveredNorms.push(candidate.norm)
				}
			}
			continue
		}
		for (const inner of extractNumberMatches(entry.span)) {
			const matchIndex = promptMatches.findIndex(
				(candidate, index) => !coveredIndices.has(index) && candidate.norm === inner.norm,
			)
			const matched = matchIndex >= 0 ? promptMatches[matchIndex] : undefined
			if (matched === undefined) {
				ungrounded.push(`${entry.label}=${entry.span}`)
				errors.push(`${entry.label} duplicates claimed number ${inner.norm}`)
				continue
			}
			coveredIndices.add(matchIndex)
			coveredNorms.push(matched.norm)
		}
	}
	const absent: string[] = []
	for (let index = 0; index < promptMatches.length; index += 1) {
		const candidate = promptMatches[index]
		if (candidate !== undefined && !coveredIndices.has(index)) {
			absent.push(candidate.norm)
			errors.push(
				`prompt number ${candidate.norm} at offset ${candidate.start} absent from in/skip`,
			)
		}
	}
	const referenced = collectReferencedKeys(plan)
	const unused =
		plan.kind === 'clarify' || plan.kind === 'apply'
			? []
			: Object.keys(plan.in).filter((key) => !referenced.has(key))
	for (const key of unused) errors.push(`in.${key} is declared but never referenced`)
	const known = new Set<string>([...Object.keys(plan.in), ...plan.miss])
	if (plan.steps !== undefined) {
		for (let index = 0; index < plan.steps.length; index += 1) {
			const step = plan.steps[index]
			if (step === undefined) continue
			const outName = step[0]
			const op = step[1]
			const left = step[2]
			const right = step[3]
			if (!CORTEX_REASON_UNARY_OPS.has(op) && !CORTEX_REASON_BINARY_OPS.has(op)) {
				errors.push(`step[${index}] invalid op ${JSON.stringify(op)}`)
			}
			if (!known.has(left)) {
				unresolved.push(`step[${index}].left=${left}`)
				errors.push(`step[${index}] left ${JSON.stringify(left)} is unresolved`)
			}
			if (CORTEX_REASON_BINARY_OPS.has(op) && (right === undefined || !known.has(right))) {
				unresolved.push(`step[${index}].right=${String(right)}`)
				errors.push(`step[${index}] right ${JSON.stringify(right)} is unresolved`)
			}
			known.add(outName)
		}
		if (plan.out !== undefined && !known.has(plan.out)) {
			unresolved.push(`out=${plan.out}`)
			errors.push(`out target ${JSON.stringify(plan.out)} is unresolved`)
		}
	}
	return {
		passed: errors.length === 0,
		prompt: promptMatches.map((entry) => entry.norm),
		covered: coveredNorms,
		absent,
		ungrounded,
		unresolved,
		unused,
		errors,
	}
}

/** Detects a twelve-word phrase repeated at least three times in thought text. */
export function hasRepeatedPhrase(text: string): boolean {
	const words = text.toLowerCase().split(/\s+/u).filter(Boolean)
	if (words.length < 36) return false
	const counts = new Map<string, number>()
	for (let index = 0; index + 12 <= words.length; index += 1) {
		const gram = words.slice(index, index + 12).join(' ')
		const next = (counts.get(gram) ?? 0) + 1
		if (next >= 3) return true
		counts.set(gram, next)
	}
	return false
}

/** Checks separated model thought text for inline arithmetic, novel numbers, or repetition loops. */
export function scanThoughtChannel(
	prompt: string,
	thought: string,
	plan?: CortexReasonPayload,
): CortexThoughtReport {
	const errors: string[] = []
	const leaked: string[] = []
	const grounded = new Set(extractNumberMatches(prompt).map((entry) => entry.norm))
	const stripped = thought.replace(/^<\/?think>\s*/gmu, '')
	if (CORTEX_EQUALS_DIGIT_PATTERN.test(stripped)) {
		errors.push('computed result after "=" detected inside thought channel')
	}
	if (CORTEX_INLINE_MATH_PATTERN.test(stripped)) {
		errors.push('inline arithmetic expression detected inside thought channel')
	}
	if (hasRepeatedPhrase(stripped)) {
		errors.push('repeated twelve-word loop detected inside thought channel')
	}
	for (const match of stripped.matchAll(CORTEX_PERCENT_PATTERN)) {
		const raw = match[0]
		if (raw !== undefined && !prompt.includes(raw.trim())) {
			leaked.push(raw.trim())
			errors.push(`ungrounded percentage ${raw.trim()} inside thought channel`)
		}
	}
	const scrubbed = stripped.replace(/\b[A-Za-z][A-Za-z0-9_]*\d+\b/gu, (token) =>
		CORTEX_INDEX_PATTERN.test(token) ? ' ' : token,
	)
	for (const entry of extractNumberMatches(scrubbed)) {
		if (!grounded.has(entry.norm)) {
			leaked.push(entry.norm)
			errors.push(`novel number ${entry.norm} absent from prompt inside thought channel`)
		}
	}
	for (const line of stripped.split(/\r?\n/u)) {
		const trimmed = line.trim()
		if (trimmed.toLowerCase().startsWith('whole:')) {
			const body = trimmed.slice(6).replace(/\b[A-Za-z][A-Za-z0-9_]*\d+\b/gu, ' ')
			const rawNums = extractNumberMatches(body)
			for (const entry of rawNums) {
				leaked.push(entry.norm)
				errors.push(`whole line contains raw numeric literal ${entry.norm}`)
			}
		}
	}
	if (plan !== undefined && plan.miss.length > 0 && CORTEX_ANSWER_PATTERN.test(stripped)) {
		errors.push('numeric answer emitted inside thought channel despite non-empty miss')
	}
	return { passed: errors.length === 0, leaked, errors }
}

/** Builds one `@orkestrel/reason` symbolic expression from a flat reason-plan step. */
export function buildStepExpression(
	op: CortexReasonMathOp,
	left: string,
	right: string | undefined,
): SymbolicExpression {
	const leftVar = createVariable(left)
	if (op === 'ratio_percent') {
		return createOperation(
			'multiply',
			createOperation('divide', leftVar, createVariable(right ?? left)),
			createConstant(100),
		)
	}
	if (CORTEX_REASON_UNARY_OPS.has(op)) {
		return createOperation(op, leftVar)
	}
	return createOperation(op, leftVar, createVariable(right ?? left))
}

/** Compiles a validated `orkestrel.reason-plan/v1` payload into an `@orkestrel/reason` definition. */
export function buildReasonPlan(
	plan: CortexReasonPayload,
	registry?: ReadonlyMap<string, Definition>,
): {
	readonly definition: Definition | undefined
	readonly subject: Readonly<Record<string, unknown>>
	readonly target: string | undefined
} {
	if (plan.kind === 'math') {
		const subjectEntries = Object.entries(plan.in).flatMap(([key, span]) => {
			const parsed = parseNumericSpan(span)
			return parsed !== undefined ? [[key, parsed] as const] : []
		})
		const steps: readonly CortexReasonStep[] = plan.steps ?? []
		const equations = steps.map((step, index) =>
			createEquation(
				`e${index + 1}`,
				createVariable(step[0]),
				buildStepExpression(step[1], step[2], step[3]),
				step[0],
			),
		)
		const last = steps.length > 0 ? steps[steps.length - 1] : undefined
		return {
			definition: createSymbolicDefinition('cortex-math', 'Delegated math plan', equations),
			subject: Object.fromEntries(subjectEntries),
			target: plan.out ?? last?.[0],
		}
	}
	if (plan.kind === 'quantitative') {
		const subject = Object.fromEntries(
			Object.entries(plan.in).map(([key, span]) => [key, parseScalarSpan(span)] as const),
		)
		const factors = (plan.factors ?? []).map((factor) => {
			const overrides = factor.weight !== undefined ? { weight: factor.weight } : undefined
			return factor.from === 'static'
				? createStaticFactor(factor.id, factor.val ?? 0, overrides)
				: createFieldFactor(factor.id, factor.from, overrides)
		})
		return {
			definition: createQuantitativeDefinition(
				'cortex-quant',
				'Delegated quantitative plan',
				[createFactorGroup('factors', plan.agg ?? 'sum', factors)],
				plan.base !== undefined ? { base: plan.base } : undefined,
			),
			subject,
			target: plan.out,
		}
	}
	if (plan.kind === 'logical') {
		const subject = Object.fromEntries(
			Object.entries(plan.in).map(([key, span]) => [key, parseScalarSpan(span)] as const),
		)
		const rules = (plan.rules ?? []).map((rule) =>
			createRule(
				rule.id,
				rule.when.map((condition) => createAtom(condition.field, condition.op, condition.value)),
				createAtom(rule.then.field, rule.then.op, rule.then.value),
				{ name: rule.id },
			),
		)
		return {
			definition: createLogicalDefinition('cortex-logic', 'Delegated logical plan', rules),
			subject,
			target: plan.out,
		}
	}
	if (plan.kind === 'deductive') {
		const subject = Object.fromEntries(
			Object.entries(plan.in).map(([key, span]) => [key, parseScalarSpan(span)] as const),
		)
		const facts = (plan.facts ?? []).map((fact, index) =>
			createFact(`f${index + 1}`, fact.pred, [...fact.terms]),
		)
		const deductions = (plan.deductions ?? []).map((deduction) =>
			createDeduction(
				deduction.id,
				deduction.premises.map((premise, index) =>
					createFact(`${deduction.id}_p${index + 1}`, premise.pred, [...premise.terms]),
				),
				createFact(`${deduction.id}_c`, deduction.conclusion.pred, [...deduction.conclusion.terms]),
				{ name: deduction.id },
			),
		)
		return {
			definition: createDeductiveDefinition(
				'cortex-deduct',
				'Delegated deductive plan',
				facts,
				deductions,
			),
			subject,
			target: plan.out,
		}
	}
	if (plan.kind === 'apply') {
		const subject = Object.fromEntries(
			Object.entries(plan.in).map(([key, span]) => [key, parseScalarSpan(span)] as const),
		)
		return {
			definition: plan.defId !== undefined ? registry?.get(plan.defId) : undefined,
			subject,
			target: plan.out,
		}
	}
	return { definition: undefined, subject: {}, target: undefined }
}

/** Validates and parses one quoted tabular cell against optional source text. */
export function parseTabularCell(
	cell: CortexTabularCell | undefined,
	source: string | undefined,
	label: string,
): { readonly value?: number; readonly error?: string } {
	if (cell === undefined) return { error: `missing tabular cell ${label}` }
	if (cell.quote.length === 0) return { error: `empty tabular quote for ${label}` }
	if (source !== undefined && !source.includes(cell.quote)) {
		return { error: `ungrounded tabular quote for ${label}` }
	}
	const numeric = parseNumericValue(cell.quote)
	if (numeric === undefined) return { error: `unreadable tabular number for ${label}` }
	return { value: numeric }
}

/** Builds one symbolic equation expression from a tabular formula step. */
export function buildTabularExpression(
	step: CortexTabularStep,
	source: string | undefined,
): { readonly expression?: SymbolicExpression; readonly unit?: string; readonly error?: string } {
	if (step.op === 'divide') {
		const numerator = parseTabularCell(step.numerator, source, `${step.id}.numerator`)
		const denominator = parseTabularCell(step.denominator, source, `${step.id}.denominator`)
		if (numerator.value === undefined) return { error: numerator.error ?? 'missing numerator' }
		if (denominator.value === undefined) {
			return { error: denominator.error ?? 'missing denominator' }
		}
		if (denominator.value === 0) return { error: `division by zero in ${step.id}` }
		const ratio = createOperation(
			'divide',
			createConstant(numerator.value),
			createConstant(denominator.value),
		)
		if (step.relation === 'part_of_whole') {
			return {
				expression: createOperation('multiply', ratio, createConstant(100)),
				unit: 'percent',
			}
		}
		return { expression: ratio }
	}
	const from = parseTabularCell(step.from, source, `${step.id}.from`)
	const to = parseTabularCell(step.to, source, `${step.id}.to`)
	if (from.value === undefined) return { error: from.error ?? 'missing from cell' }
	if (to.value === undefined) return { error: to.error ?? 'missing to cell' }
	if (step.op === 'minus') {
		const first = step.intent === 'decrease' ? from.value : to.value
		const second = step.intent === 'decrease' ? to.value : from.value
		return {
			expression: createOperation('subtract', createConstant(first), createConstant(second)),
		}
	}
	if (step.op === 'percent_change') {
		if (from.value === 0) return { error: `division by zero in ${step.id}` }
		return {
			expression: createOperation(
				'multiply',
				createOperation(
					'divide',
					createOperation('subtract', createConstant(to.value), createConstant(from.value)),
					createConstant(from.value),
				),
				createConstant(100),
			),
			unit: 'percent',
		}
	}
	const mathOp: MathOperation = step.op === 'add' ? 'add' : 'multiply'
	return {
		expression: createOperation(mathOp, createConstant(from.value), createConstant(to.value)),
	}
}

/** Compiles validated `orkestrel.tabular-program/v1` steps into an `@orkestrel/reason` symbolic definition. */
export function buildTabularDefinition(
	steps: readonly CortexTabularStep[],
	source: string | undefined,
): {
	readonly definition: SymbolicDefinition | undefined
	readonly target: string | undefined
	readonly unit: string | undefined
	readonly errors: readonly string[]
} {
	if (steps.length === 0) {
		return {
			definition: undefined,
			target: undefined,
			unit: undefined,
			errors: ['tabular answer requires at least one step'],
		}
	}
	const built = steps.map((step) => ({ step, expr: buildTabularExpression(step, source) }))
	const errors = built.flatMap(({ expr }) => (expr.error !== undefined ? [expr.error] : []))
	if (errors.length > 0) {
		return { definition: undefined, target: undefined, unit: undefined, errors }
	}
	const equations = built.flatMap(({ step, expr }) =>
		expr.expression !== undefined
			? [createEquation(step.id, createVariable(step.id), expr.expression, step.id)]
			: [],
	)
	const last = built[built.length - 1]
	return {
		definition: createSymbolicDefinition('cortex-tabular', 'Tabular formula program', equations),
		target: last?.step.id,
		unit: last?.expr.unit,
		errors: [],
	}
}

/** Grounds a validated `orkestrel.claim-set/v1` payload deterministically against source text. */
export function evaluateClaimGround(
	source: string,
	candidate: Readonly<Record<string, unknown>>,
	payload: CortexClaimPayload,
): CortexGroundVerdict {
	if ('status' in payload) {
		return candidate['abstain'] === true
			? { decision: 'accept', reason: 'clean_abstain' }
			: { decision: 'defer', reason: 'missing_evidence' }
	}
	for (const entry of payload.claims) {
		if (entry.quote.length === 0 || !source.includes(entry.quote)) {
			return { decision: 'defer', reason: 'ungrounded_quote' }
		}
		if (entry.value.length > 0 && !entry.quote.includes(entry.value)) {
			return { decision: 'defer', reason: 'value_not_in_quote' }
		}
	}
	if (payload.task === 'limit') {
		const bound = payload.claims.find((entry) => entry.role === 'limit')
		const sample = payload.claims.find((entry) => entry.role === 'reading')
		if (bound === undefined || sample === undefined) {
			return { decision: 'defer', reason: 'missing_claim' }
		}
		const boundUnit = normalizeUnit(bound.unit)
		const sampleUnit = normalizeUnit(sample.unit)
		if (boundUnit === undefined || sampleUnit === undefined || boundUnit !== sampleUnit) {
			return { decision: 'defer', reason: 'unit_mismatch' }
		}
		const boundVal = parseNumericValue(bound.value)
		const sampleVal = parseNumericValue(sample.value)
		if (boundVal === undefined || sampleVal === undefined) {
			return { decision: 'defer', reason: 'unreadable_number' }
		}
		const within = sampleVal <= boundVal
		if (typeof candidate['withinLimit'] === 'boolean' && candidate['withinLimit'] !== within) {
			return { decision: 'reject', reason: 'limit_violation', within, delta: sampleVal - boundVal }
		}
		return { decision: 'accept', reason: 'limit_verified', within, delta: sampleVal - boundVal }
	}
	if (payload.task === 'ground') {
		if (candidate['abstain'] === true) {
			return payload.claims.length === 0
				? { decision: 'accept', reason: 'clean_abstain' }
				: { decision: 'reject', reason: 'false_abstain' }
		}
		const claim = payload.claims[0]
		if (claim === undefined) return { decision: 'defer', reason: 'missing_claim' }
		if (typeof candidate['entity'] === 'string' && candidate['entity'] !== claim.entity) {
			return { decision: 'reject', reason: 'entity_mismatch' }
		}
		const sourceVal = parseNumericValue(claim.value)
		const rawCand = candidate[claim.attr]
		const candVal =
			typeof rawCand === 'number' || typeof rawCand === 'string'
				? parseNumericValue(rawCand)
				: undefined
		if (sourceVal === undefined || candVal === undefined || sourceVal !== candVal) {
			return { decision: 'reject', reason: 'value_mismatch' }
		}
		if (typeof candidate['unit'] === 'string') {
			const claimUnit = normalizeUnit(claim.unit)
			const candUnit = normalizeUnit(candidate['unit'])
			if (claimUnit === undefined || candUnit === undefined || claimUnit !== candUnit) {
				return { decision: 'defer', reason: 'unit_mismatch' }
			}
		}
		return { decision: 'accept', reason: 'exact_match' }
	}
	return { decision: 'accept', reason: 'extracted' }
}

/** Collects grounded numeric tokens from a subject record and settled reason result. */
export function collectGroundedNumbers(
	subject: Readonly<Record<string, unknown>>,
	result: ReasonResult,
	extra: readonly string[],
): ReadonlySet<string> {
	const set = new Set<string>(extra.map(normalizeNumberToken))
	for (const value of Object.values(subject)) {
		if (isFiniteNumber(value)) set.add(String(value))
	}
	if (result.reasoning === 'quantitative' && isFiniteNumber(result.value)) {
		set.add(String(result.value))
	}
	if (result.reasoning === 'symbolic') {
		for (const value of Object.values(result.solutions)) {
			if (isFiniteNumber(value)) set.add(String(value))
		}
	}
	if (isRecord(result) && Array.isArray(Reflect.get(result, 'trace'))) {
		const trace: unknown = Reflect.get(result, 'trace')
		if (Array.isArray(trace)) {
			for (const entry of trace) {
				const text = isString(entry) ? entry : JSON.stringify(entry)
				for (const match of extractNumberMatches(text)) set.add(match.norm)
			}
		}
	}
	return set
}

/** Checks rendered or model-authored reply text against a reason definition and result. */
export function scanReadbackText(
	narrator: NarratorInterface,
	definition: AccountDefinition,
	result: ReasonResult,
	subject: Readonly<Record<string, unknown>>,
	text: string,
	expected: readonly string[] = [],
): CortexReadbackReport {
	const errors: string[] = []
	const verified = narrator.verify(text, definition, result, { subject, strict: true })
	const scanned = scanAccountNarration(text, definition, result, { subject, strict: true })
	if (!verified.passed) errors.push('narrator verification failed')
	if (!scanned.passed) errors.push('account narration scan failed')
	const numbers = extractNumberMatches(text).map((entry) => entry.norm)
	const numberSet = new Set(numbers)
	const absent: string[] = []
	const ungrounded: string[] = []
	if (!result.success) {
		const leakedAnswer = CORTEX_ANSWER_PATTERN.test(text)
		const lacksRefusal = !CORTEX_REFUSAL_PATTERN.test(text)
		if (leakedAnswer) errors.push('refusal reply emitted a numeric answer')
		if (lacksRefusal) errors.push('refusal reply omitted refusal statement')
		return {
			passed: errors.length === 0,
			readback: verified,
			absent,
			ungrounded,
			violation: leakedAnswer || lacksRefusal,
			errors,
		}
	}
	for (const entry of expected) {
		const norm = normalizeNumberToken(entry)
		if (!numberSet.has(norm)) {
			absent.push(norm)
			errors.push(`expected number ${norm} absent from reply`)
		}
	}
	const grounded = collectGroundedNumbers(subject, result, [])
	for (const norm of numbers) {
		if (!grounded.has(norm)) {
			ungrounded.push(norm)
			errors.push(`ungrounded number ${norm} appeared in reply`)
		}
	}
	return {
		passed: errors.length === 0,
		readback: verified,
		absent,
		ungrounded,
		violation: false,
		errors,
	}
}

/** Renders deterministic fallback text from a reason definition and result through `@orkestrel/interpret`. */
export function renderReasonAccount(
	narrator: NarratorInterface,
	definition: Definition,
	result: ReasonResult,
): { readonly account: string; readonly prose: string } {
	const account = narrator.narrate(definition, result)
	return {
		account: renderAccount(account),
		prose: renderProse(account, narrator),
	}
}

/** Refuses any adapter manifest or pack whose maximum rank exceeds {@link CORTEX_RANK_LIMIT}. */
export function checkAdapterRank(target: CortexAdapterManifest | number): void {
	const rank = typeof target === 'number' ? target : target.rank
	if (!Number.isInteger(rank) || rank <= 0 || rank > CORTEX_RANK_LIMIT) {
		const name = typeof target === 'number' ? undefined : target.name
		throw new CortexError(
			`Adapter rank ${String(rank)} exceeds solo limit ${String(CORTEX_RANK_LIMIT)}.`,
			{
				code: 'RANK',
				context: {
					rank,
					limit: CORTEX_RANK_LIMIT,
					...(name !== undefined ? { name } : {}),
				},
			},
		)
	}
}

/** Computes a deterministic 8-hex-digit FNV-1a digest over text without host crypto APIs. */
export function computePrefixDigest(text: string): string {
	let hash = 0x811c9dc5
	for (let index = 0; index < text.length; index += 1) {
		hash ^= text.charCodeAt(index)
		hash = Math.imul(hash, 0x01000193)
	}
	return (hash >>> 0).toString(16).padStart(8, '0')
}

/** Formats one `@orkestrel/memory` claim or edge into a tagged `@orkestrel/agent` recollection entry. */
export function formatMemoryEntry(
	entry: MemoryClaim | MemoryEdge,
	provenance: CortexProvenance,
): RecollectionEntry {
	const claim = 'subject' in entry
	const text = claim ? renderMemoryClaim(entry) : renderMemoryEdge(entry)
	const badge = entry.status === 'contested' ? ' [contested]' : ''
	const key = claim
		? `${entry.subject}:${Array.isArray(entry.field) ? entry.field.join('.') : entry.field}`
		: `${entry.source}:${entry.label}:${entry.target}`
	return {
		name: `${provenance}:${key}`,
		content: `[${provenance}]${badge} ${text}`,
	}
}

/** Reads the numeric trust rank prefix embedded in a formatted recollection entry name. */
export function readProvenanceRank(entry: RecollectionEntry): number {
	const index = CORTEX_PROVENANCE_RANKS.findIndex((rank) => entry.name.startsWith(`${rank}:`))
	return index >= 0 ? index : CORTEX_PROVENANCE_RANKS.length
}

/** Sorts recollection entries deterministically by provenance rank, name, and content. */
export function sortRecollectionEntries(
	entries: readonly RecollectionEntry[],
): readonly RecollectionEntry[] {
	return [...entries].sort((left, right) => {
		const rankDiff = readProvenanceRank(left) - readProvenanceRank(right)
		if (rankDiff !== 0) return rankDiff
		if (left.name !== right.name) return left.name < right.name ? -1 : 1
		if (left.content !== right.content) return left.content < right.content ? -1 : 1
		return 0
	})
}

/** Trims sorted recollection entries to fit within a turn token budget without partial truncation. */
export function filterRecollectionBudget(
	entries: readonly RecollectionEntry[],
	limit: number,
): readonly RecollectionEntry[] {
	const kept: RecollectionEntry[] = []
	let spent = 0
	for (let index = 0; index < entries.length; index += 1) {
		const entry = entries[index]
		if (entry === undefined) continue
		const cost = estimateTokens(`### ${entry.name}\n${entry.content}\n`)
		if (spent + cost > limit) break
		spent += cost
		kept.push(entry)
	}
	return kept
}

/** Evicts oldest conversation history in block-sized token steps to preserve KV-cache boundaries. */
export function evictHistoryBlocks(
	messages: readonly Message[],
	limit: number,
	block = CORTEX_HISTORY_BLOCK,
): { readonly kept: readonly Message[]; readonly evicted: number } {
	const costs = messages.map((message) => estimateTokens(message.content) + 4)
	const total = costs.reduce((sum, cost) => sum + cost, 0)
	if (total <= limit) return { kept: [...messages], evicted: 0 }
	const target = Math.ceil((total - limit) / block) * block
	let dropped = 0
	let cursor = 0
	for (let index = 0; index < messages.length; index += 1) {
		if (dropped >= target) break
		dropped += costs[index] ?? 0
		cursor = index + 1
	}
	return { kept: messages.slice(cursor), evicted: dropped }
}

/** Assembles prefix-stable messages with a pinned system head and tail-positioned recollections. */
export function buildPrefixMessages(
	input: CortexPrefixInput,
	options?: CortexPrefixOptions,
): { readonly messages: readonly Message[]; readonly state: CortexPrefixState } {
	const limit = options?.limit ?? CORTEX_PREFIX_LIMIT
	const recallLimit = options?.recall ?? CORTEX_RECALL_LIMIT
	const block = options?.block ?? CORTEX_HISTORY_BLOCK
	const systemTokens = estimateTokens(input.system)
	if (systemTokens > limit) {
		throw new CortexError(
			`Pinned system head (${String(systemTokens)} tokens) exceeds limit ${String(limit)}.`,
			{ code: 'PREFIX', context: { tokens: systemTokens, limit } },
		)
	}
	const systemId = `${input.conversation.id}:system`
	const head: Message = { id: systemId, role: 'system', content: input.system }
	const rawEntries = input.recollection?.entries ?? []
	const sorted = filterRecollectionBudget(sortRecollectionEntries(rawEntries), recallLimit)
	const recollectionBody = sorted
		.filter((entry) => entry.content.trim().length > 0)
		.map((entry) => `### ${entry.name}\n${entry.content}`)
		.join('\n\n')
	const recallMessage: Message | undefined =
		recollectionBody.length > 0
			? {
					id: `${input.conversation.id}:recollections`,
					role: 'user',
					content: `${RECOLLECTION_SECTION_HEADER}\n\n${recollectionBody}`,
				}
			: undefined
	const recallTokens = recallMessage !== undefined ? estimateTokens(recallMessage.content) : 0
	const history = input.messages.filter((message) => message.role !== 'system')
	const tail = history.length > 0 ? history[history.length - 1] : undefined
	const prior = tail !== undefined ? history.slice(0, -1) : []
	const priorBudget = Math.max(0, block * 4 - systemTokens - recallTokens)
	const trimmed = evictHistoryBlocks(prior, priorBudget, block)
	const assembled: Message[] = [
		head,
		...trimmed.kept,
		...(recallMessage !== undefined ? [recallMessage] : []),
		...(tail !== undefined ? [tail] : []),
	]
	return {
		messages: assembled,
		state: {
			id: systemId,
			pinned: true,
			digest: computePrefixDigest(input.system),
			tokens: systemTokens,
			evicted: trimmed.evicted,
			recollections: sorted.map((entry) => entry.name),
		},
	}
}
