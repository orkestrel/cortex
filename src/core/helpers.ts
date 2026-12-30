import { estimateTokens, RECOLLECTION_SECTION_HEADER } from '@orkestrel/agent'
import type { Message, RecollectionEntry } from '@orkestrel/agent'
import type { TokenUsage } from '@orkestrel/budget'
import { isFiniteNumber, isRecord, isString } from '@orkestrel/contract'
import { parseCSV } from '@orkestrel/csv'
import {
	createPatternMatcher,
	FORMATTED_NUMBER_CURRENCY_SYMBOLS,
	parseFormattedNumber,
} from '@orkestrel/intake'
import type { PatternMatcherInterface } from '@orkestrel/intake'
import {
	QUANTITY_ALIASES,
	renderAccount,
	renderProse,
	scanAccountNarration,
} from '@orkestrel/interpret'
import type { AccountDefinition, NarratorInterface } from '@orkestrel/interpret'
import { renderMemoryClaim, renderMemoryEdge } from '@orkestrel/memory'
import type {
	MemoryClaim,
	MemoryClaimInput,
	MemoryCommitResult,
	MemoryEdge,
	MemoryInterface,
	MemoryRevisionInput,
} from '@orkestrel/memory'
import type { Draft } from '@orkestrel/probe'
import { createProgram, isProgramDefinition } from '@orkestrel/program'
import type { ProgramDefinition, ProgramManagerInterface, ProgramResult } from '@orkestrel/program'
import {
	convertQuantity,
	createAtom,
	createCheck,
	createConstant,
	createDeduction,
	createDeductiveDefinition,
	createEquation,
	createEvaluator,
	createFact,
	createFactorGroup,
	createFieldFactor,
	createLogicalDefinition,
	createOperation,
	createQuantitativeDefinition,
	createQuantity,
	createRule,
	createStaticFactor,
	createSymbolicDefinition,
	createVariable,
	projectResult,
	resultContract,
} from '@orkestrel/reason'
import type {
	Definition,
	EvaluatorInterface,
	MathOperation,
	ReasonInterface,
	ReasonResult,
	SymbolicDefinition,
	SymbolicExpression,
} from '@orkestrel/reason'
import type { ToolResult } from '@orkestrel/tool'
import {
	CORTEX_ANSWER_PATTERN,
	CORTEX_BASE_CUE_PATTERN,
	CORTEX_CLAIM_ROLE_ECHOES,
	CORTEX_CODE_FENCE_PATTERN,
	CORTEX_DEFAULT_CAPACITY,
	CORTEX_DIGIT_PATTERN,
	CORTEX_EQUALS_DIGIT_PATTERN,
	CORTEX_EXCLUDED_UNITS,
	CORTEX_EXTENDED_UNIT_DIMENSIONS,
	CORTEX_FILE_HEADER_PATTERN,
	CORTEX_HISTORY_BLOCK,
	CORTEX_IDENT_NUMBER_PATTERN,
	CORTEX_INDEX_PATTERN,
	CORTEX_INJECTION_DIRECTIVE_TOKENS,
	CORTEX_INJECTION_PATTERNS,
	CORTEX_INLINE_MATH_PATTERN,
	CORTEX_INSTRUCTION_MARKER_PATTERN,
	CORTEX_LINE_BREAK_PATTERN,
	CORTEX_METRIC_IDENT_PATTERN,
	CORTEX_MODULE_ALLOWED_ING,
	CORTEX_MODULE_IDENT_PATTERN,
	CORTEX_MODULE_NAME_PATTERN,
	CORTEX_MODULE_RESERVED,
	CORTEX_NUMBER_PATTERN,
	CORTEX_NUMERIC_PATTERN,
	CORTEX_PERCENT_PATTERN,
	CORTEX_PREFIX_LIMIT,
	CORTEX_PRESSURE_DIMENSION,
	CORTEX_PRESSURE_UNITS,
	CORTEX_PROVENANCE_RANKS,
	CORTEX_RANK_LIMIT,
	CORTEX_REASON_BINARY_OPS,
	CORTEX_REASON_UNARY_OPS,
	CORTEX_RECALL_LIMIT,
	CORTEX_REFUSAL_PATTERN,
	CORTEX_SPECIAL_TOKEN_PATTERN,
	CORTEX_TABLE_CELL_PATTERN,
	CORTEX_TABULAR_MULTIPLY_PATTERN,
	CORTEX_TABULAR_PERIOD_PATTERNS,
	CORTEX_TABULAR_RATIO_PATTERN,
	CORTEX_TABULAR_TEMPORAL_PATTERN,
	CORTEX_THINK_TAG_PATTERN,
	CORTEX_UNIT_ALIASES,
	CORTEX_WHITESPACE_PATTERN,
} from './constants.js'
import { CortexError } from './errors.js'
import type {
	CortexAdapterManifest,
	CortexCanonicalizedClaim,
	CortexCensusReport,
	CortexClaimPayload,
	CortexContractPayload,
	CortexDefinitionRegistry,
	CortexDispatchContext,
	CortexGroundVerdict,
	CortexInjectionMatch,
	CortexInjectionReport,
	CortexLimitSpec,
	CortexModuleDrafts,
	CortexModuleForm,
	CortexModuleOp,
	CortexModulePayload,
	CortexModuleTypeReport,
	CortexPrefixInput,
	CortexPrefixOptions,
	CortexPrefixState,
	CortexProvenance,
	CortexReadbackReport,
	CortexReasonMathOp,
	CortexReasonPayload,
	CortexReasonResult,
	CortexReasonStep,
	CortexRevisionResult,
	CortexTableGrid,
	CortexTabularCell,
	CortexTabularFault,
	CortexTabularStep,
	CortexThoughtReport,
} from './types.js'

/** Canonicalizes a unit spelling through {@link CORTEX_UNIT_ALIASES}, refusing unknown units. */
export function normalizeUnit(raw: string): string | undefined {
	const key = raw.trim().toLowerCase()
	return Object.hasOwn(CORTEX_UNIT_ALIASES, key) ? CORTEX_UNIT_ALIASES[key] : undefined
}

/** Resolves one unique physical dimension for a unit string, refusing excluded and non-physical units. */
export function resolvePhysicalDimension(raw: string): string | undefined {
	const key = raw.trim().toLowerCase()
	if (key.length === 0 || CORTEX_EXCLUDED_UNITS.has(key)) return undefined
	const canonical = normalizeUnit(raw)
	if (canonical !== undefined && CORTEX_EXCLUDED_UNITS.has(canonical.toLowerCase())) {
		return undefined
	}
	const interpretUnit = Object.hasOwn(QUANTITY_ALIASES, key) ? QUANTITY_ALIASES[key] : undefined
	if (interpretUnit !== undefined) {
		const dim = interpretUnit.dimension
		if (dim === 'count' || dim === 'ratio' || dim === 'currency') return undefined
		return dim
	}
	if (canonical !== undefined) {
		const lowerCanonical = canonical.toLowerCase()
		if (Object.hasOwn(CORTEX_EXTENDED_UNIT_DIMENSIONS, lowerCanonical)) {
			return CORTEX_EXTENDED_UNIT_DIMENSIONS[lowerCanonical]
		}
	}
	if (Object.hasOwn(CORTEX_EXTENDED_UNIT_DIMENSIONS, key)) {
		return CORTEX_EXTENDED_UNIT_DIMENSIONS[key]
	}
	return undefined
}

/** Parses a finite decimal literal into an exact rational numerator/denominator pair. */
export function parseRationalDecimal(raw: string | number): readonly [bigint, bigint] | undefined {
	const num = parseNumericValue(raw)
	if (num === undefined) return undefined
	const cleaned = typeof raw === 'number' ? String(num) : raw.replaceAll(',', '').trim()
	if (!CORTEX_NUMERIC_PATTERN.test(cleaned)) return undefined
	const negative = cleaned.startsWith('-')
	const unsigned = negative ? cleaned.slice(1) : cleaned
	const dot = unsigned.indexOf('.')
	if (dot === -1) {
		const value = BigInt(unsigned)
		return [negative ? -value : value, 1n]
	}
	const whole = unsigned.slice(0, dot)
	const frac = unsigned.slice(dot + 1)
	const value = BigInt(`${whole}${frac}`)
	return [negative ? -value : value, 10n ** BigInt(frac.length)]
}

/** Converts a numeric value between SI pressure units (`Pa`, `kPa`, `bar`, `psi`) through `@orkestrel/reason`. */
export function convertPressureValue(
	value: string | number,
	fromUnit: string,
	toUnit: string,
): number | undefined {
	const src = normalizeUnit(fromUnit)
	const dst = normalizeUnit(toUnit)
	if (src === undefined || dst === undefined) return undefined
	if (src === dst) return parseNumericValue(value)
	const srcDef = Object.hasOwn(CORTEX_PRESSURE_UNITS, src) ? CORTEX_PRESSURE_UNITS[src] : undefined
	const dstDef = Object.hasOwn(CORTEX_PRESSURE_UNITS, dst) ? CORTEX_PRESSURE_UNITS[dst] : undefined
	if (srcDef === undefined || dstDef === undefined) return undefined
	const rational = parseRationalDecimal(value)
	if (rational === undefined) return undefined
	const quantity = createQuantity(rational[0], rational[1], CORTEX_PRESSURE_DIMENSION)
	return convertQuantity(quantity, srcDef, dstDef).value
}

/** Checks whether every occurrence of a role word in evidence text is absent or a bare role-label clause. */
export function isBareRoleEchoSource(source: string, lowered: string): boolean {
	const headerMatch = /(?:^|\n)\s*(?:source|log)\s*:\s*/iu.exec(source)
	const body =
		headerMatch !== null ? source.slice(headerMatch.index + headerMatch[0].length) : source
	const bareLookbehind = new RegExp(
		`(?<=^|[;"'(\\[{,\\n>:]|[,;]\\s+)\\s*${lowered}(?:\\s*(?:is|was|:|=|\\|)\\s*|\\s+)-?\\d`,
		'giu',
	)
	const bareLead = new RegExp(
		`(^|[;"'(\\[{,\\n>:])\\s*${lowered}(?:\\s*(?:is|was|:|=|\\|)\\s*|\\s+)-?\\d`,
		'giu',
	)
	const scrubbed = body.replace(bareLookbehind, ' ').replace(bareLead, '$1 ')
	return !new RegExp(`\\b${lowered}\\b`, 'iu').test(scrubbed)
}

/** Applies the 3-gate fail-closed attribute canonicalizer for paired `limit`/`reading` claims. */
export function canonicalizeClaimAttribute(
	payload: CortexClaimPayload,
	source: string,
): {
	readonly payload: CortexClaimPayload
	readonly canonicalized: readonly CortexCanonicalizedClaim[]
} {
	if ('status' in payload || payload.task !== 'limit') {
		return { payload, canonicalized: [] }
	}
	const limitEntry = payload.claims.find((entry) => entry.role === 'limit')
	const readingEntry = payload.claims.find((entry) => entry.role === 'reading')
	if (limitEntry === undefined || readingEntry === undefined) {
		return { payload, canonicalized: [] }
	}
	const limitDim = resolvePhysicalDimension(limitEntry.unit)
	const readingDim = resolvePhysicalDimension(readingEntry.unit)
	if (limitDim === undefined || readingDim === undefined || limitDim !== readingDim) {
		return { payload, canonicalized: [] }
	}
	const canonicalized: CortexCanonicalizedClaim[] = []
	const claims = payload.claims.map((entry) => {
		if (entry.role !== 'limit' && entry.role !== 'reading') return entry
		const lowered = entry.attr.trim().toLowerCase()
		if (!CORTEX_CLAIM_ROLE_ECHOES.has(lowered)) return entry
		if (!isBareRoleEchoSource(source, lowered)) return entry
		canonicalized.push({
			id: entry.id,
			attr: limitDim,
			original: entry.attr,
			dimension: limitDim,
			provenance: 'inferred',
		})
		return { ...entry, attr: limitDim }
	})
	if (canonicalized.length === 0) return { payload, canonicalized: [] }
	return { payload: { ...payload, claims }, canonicalized }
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
export function findDisjointSpan(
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
		...Object.entries(plan.in).map(([key, span]) => ({ label: `in.${key}`, span, isSkip: false })),
		...plan.skip.map((span, index) => ({ label: `skip[${index}]`, span, isSkip: true })),
	]
	const seenSkip = new Set<string>()
	const skipRaws = new Set(plan.skip.map((span) => span.trim()))
	for (let index = 0; index < plan.skip.length; index += 1) {
		const span = plan.skip[index]
		if (span === undefined) continue
		if (seenSkip.has(span)) {
			ungrounded.push(`skip[${index}]=${span}`)
			errors.push(`skip[${index}] duplicates skip entry ${JSON.stringify(span)}`)
		} else {
			seenSkip.add(span)
		}
	}
	for (const entry of entries) {
		if (entry.span.length === 0 || !prompt.includes(entry.span)) {
			ungrounded.push(`${entry.label}=${entry.span}`)
			errors.push(`${entry.label} span ${JSON.stringify(entry.span)} is not verbatim in prompt`)
			continue
		}
		if (CORTEX_NUMERIC_PATTERN.test(entry.span.replaceAll(',', '').trim())) {
			const norm = normalizeNumberToken(entry.span)
			if (entry.isSkip) {
				const rawTrim = entry.span.trim()
				const skipHit = { found: false }
				for (let index = 0; index < promptMatches.length; index += 1) {
					const candidate = promptMatches[index]
					if (candidate === undefined || coveredIndices.has(index) || candidate.norm !== norm) {
						continue
					}
					const candidateRaw = prompt.slice(candidate.start, candidate.end)
					if (candidateRaw !== rawTrim && skipRaws.has(candidateRaw)) continue
					skipHit.found = true
					coveredIndices.add(index)
					coveredNorms.push(candidate.norm)
					usedRanges.push({ start: candidate.start, end: candidate.end })
				}
				if (!skipHit.found) {
					ungrounded.push(`${entry.label}=${entry.span}`)
					errors.push(`${entry.label} numeric token ${norm} duplicates or lacks prompt occurrence`)
				}
				continue
			}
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
		const range = findDisjointSpan(prompt, entry.span, usedRanges)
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
			if (entry.isSkip) {
				for (;;) {
					const nextRange = findDisjointSpan(prompt, entry.span, usedRanges)
					if (nextRange === undefined) break
					usedRanges.push(nextRange)
					for (let index = 0; index < promptMatches.length; index += 1) {
						const candidate = promptMatches[index]
						if (
							candidate !== undefined &&
							!coveredIndices.has(index) &&
							candidate.start >= nextRange.start &&
							candidate.end <= nextRange.end
						) {
							coveredIndices.add(index)
							coveredNorms.push(candidate.norm)
						}
					}
				}
			}
			continue
		}
		for (const inner of extractNumberMatches(entry.span)) {
			if (entry.isSkip) {
				const skipHit = { found: false }
				for (let index = 0; index < promptMatches.length; index += 1) {
					const candidate = promptMatches[index]
					if (
						candidate === undefined ||
						coveredIndices.has(index) ||
						candidate.norm !== inner.norm
					) {
						continue
					}
					skipHit.found = true
					coveredIndices.add(index)
					coveredNorms.push(candidate.norm)
				}
				if (!skipHit.found) {
					ungrounded.push(`${entry.label}=${entry.span}`)
					errors.push(`${entry.label} duplicates claimed number ${inner.norm}`)
				}
				continue
			}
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
	if (plan.kind === 'math') {
		for (const [key, span] of Object.entries(plan.in)) {
			if (parseNumericSpan(span) === undefined) {
				ungrounded.push(`in.${key}=${span}`)
				errors.push(`math in.${key} span ${JSON.stringify(span)} is not numeric`)
			}
		}
	}
	if (plan.kind === 'quantitative' && plan.base === undefined) {
		const basePattern = /\bbase\s*(?:of\s+|is\s+|=\s*)?(-?\d+(?:,\d{3})*(?:\.\d+)?)/giu
		const baseNumerals = new Set<string>()
		for (const match of prompt.matchAll(basePattern)) {
			if (match[1] !== undefined) baseNumerals.add(normalizeNumberToken(match[1]))
		}
		for (let index = 0; index < plan.skip.length; index += 1) {
			const span = plan.skip[index]
			if (span === undefined) continue
			const matchesBase =
				CORTEX_BASE_CUE_PATTERN.test(span) ||
				extractNumberMatches(span).some((entry) => baseNumerals.has(entry.norm))
			if (matchesBase) {
				ungrounded.push(`skip[${index}]=${span}`)
				errors.push(
					`skip[${index}] hides quantitative base ${JSON.stringify(span)} while base is omitted`,
				)
			}
		}
	}
	const referenced = collectReferencedKeys(plan)
	const unused =
		plan.kind === 'clarify' || plan.kind === 'apply'
			? []
			: Object.keys(plan.in).filter((key) => !referenced.has(key))
	for (const key of unused) errors.push(`in.${key} is declared but never referenced`)
	const known = new Set<string>([...Object.keys(plan.in), ...plan.miss])
	if (plan.factors !== undefined) {
		for (let index = 0; index < plan.factors.length; index += 1) {
			const factor = plan.factors[index]
			if (factor === undefined || factor.from === 'static') continue
			if (!known.has(factor.from)) {
				unresolved.push(`factors[${index}].from=${factor.from}`)
				errors.push(`factors[${index}] from ${JSON.stringify(factor.from)} is unresolved`)
			}
		}
	}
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

/** Neutralizes prompt-delimiter and special-token markers inside untrusted text. */
export function escapeUntrustedText(text: string): string {
	return text
		.replace(CORTEX_INSTRUCTION_MARKER_PATTERN, '### [$1]:')
		.replace(CORTEX_SPECIAL_TOKEN_PATTERN, '<| $1 |>')
}

/** Extracts TypeScript or JavaScript draft files from fenced model output. */
export function extractCodeDrafts(text: string, fallback: readonly Draft[] = []): readonly Draft[] {
	const extracted: Draft[] = []
	const lines = text.split(CORTEX_LINE_BREAK_PATTERN)
	const matches = Array.from(text.matchAll(CORTEX_CODE_FENCE_PATTERN))
	for (let index = 0; index < matches.length; index += 1) {
		const match = matches[index]
		const rawBody = match?.[1]
		if (match === undefined || rawBody === undefined || match.index === undefined) continue
		const bodyLines = rawBody.split(CORTEX_LINE_BREAK_PATTERN)
		const firstLine = bodyLines[0]?.trim() ?? ''
		const inlineHeader = CORTEX_FILE_HEADER_PATTERN.exec(firstLine)
		const prefixOffset = text.slice(0, match.index).split(CORTEX_LINE_BREAK_PATTERN).length - 1
		const prevLine = prefixOffset > 0 ? (lines[prefixOffset - 1]?.trim() ?? '') : ''
		const prevHeader = CORTEX_FILE_HEADER_PATTERN.exec(prevLine)
		const path =
			inlineHeader?.[1] ??
			prevHeader?.[1] ??
			fallback[index]?.path ??
			(matches.length === 1 ? fallback[0]?.path : undefined)
		if (path === undefined || path.length === 0) continue
		const body = inlineHeader !== null ? bodyLines.slice(1).join('\n').trim() : rawBody.trimEnd()
		extracted.push({ path, text: body })
	}
	if (extracted.length > 0) return extracted
	const trimmed = text.trim()
	if (trimmed.length > 0 && fallback.length === 1 && fallback[0] !== undefined) {
		return [{ path: fallback[0].path, text: trimmed }]
	}
	return []
}

/** Detects a twelve-word phrase repeated at least three times in thought text. */
export function hasRepeatedPhrase(text: string): boolean {
	const words = text.toLowerCase().split(CORTEX_WHITESPACE_PATTERN).filter(Boolean)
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
	const stripped = thought.replace(CORTEX_THINK_TAG_PATTERN, '')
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
	const scrubbed = stripped.replace(CORTEX_IDENT_NUMBER_PATTERN, (token) =>
		CORTEX_INDEX_PATTERN.test(token) ? ' ' : token,
	)
	for (const entry of extractNumberMatches(scrubbed)) {
		if (!grounded.has(entry.norm)) {
			leaked.push(entry.norm)
			errors.push(`novel number ${entry.norm} absent from prompt inside thought channel`)
		}
	}
	for (const line of stripped.split(CORTEX_LINE_BREAK_PATTERN)) {
		const trimmed = line.trim()
		if (trimmed.toLowerCase().startsWith('whole:')) {
			const body = trimmed.slice(6).replace(CORTEX_IDENT_NUMBER_PATTERN, ' ')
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
		if (right === undefined || right.trim().length === 0) {
			throw new CortexError('Reason math op "ratio_percent" requires a right operand.', {
				code: 'CONTRACT',
				context: { op, left },
			})
		}
		return createOperation(
			'multiply',
			createOperation('divide', leftVar, createVariable(right)),
			createConstant(100),
		)
	}
	if (CORTEX_REASON_UNARY_OPS.has(op)) {
		return createOperation(op, leftVar)
	}
	if (right === undefined || right.trim().length === 0) {
		throw new CortexError(`Reason math op "${op}" requires a right operand.`, {
			code: 'CONTRACT',
			context: { op, left },
		})
	}
	return createOperation(op, leftVar, createVariable(right))
}

/** Compiles a validated `orkestrel.reason-plan/v1` payload into an `@orkestrel/reason` or `@orkestrel/program` definition. */
export function buildReasonPlan(
	plan: CortexReasonPayload,
	registry?: CortexDefinitionRegistry,
): {
	readonly definition: Definition | undefined
	readonly program: ProgramDefinition | undefined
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
			program: undefined,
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
			program: undefined,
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
			program: undefined,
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
			program: undefined,
			subject,
			target: plan.out,
		}
	}
	if (plan.kind === 'apply') {
		const subject = Object.fromEntries(
			Object.entries(plan.in).map(([key, span]) => [key, parseScalarSpan(span)] as const),
		)
		const entry = plan.defId !== undefined ? registry?.get(plan.defId) : undefined
		if (entry !== undefined && isProgramDefinition(entry)) {
			return { definition: undefined, program: entry, subject, target: plan.out }
		}
		return { definition: entry, program: undefined, subject, target: plan.out }
	}
	return { definition: undefined, program: undefined, subject: {}, target: undefined }
}

/** Renders deterministic account and prose text from a settled `@orkestrel/program` result. */
export function renderProgramAccount(result: ProgramResult): {
	readonly account: string
	readonly prose: string
} {
	const summary =
		result.disposition !== undefined
			? `${result.name}: ${result.status} (${result.disposition})`
			: `${result.name}: ${result.status}`
	const details = result.determinations.map((entry) => `${entry.id}: ${entry.effect}`)
	const account = details.length > 0 ? `${summary}\n${details.join('\n')}` : summary
	return { account, prose: summary }
}

/** Executes a compiled `orkestrel.reason-plan/v1` payload once and returns both dispatch and settled state. */
export function executeReasonPlan(parts: {
	readonly reason: ReasonInterface
	readonly narrator: NarratorInterface
	readonly programs: ProgramManagerInterface
	readonly payload: CortexReasonPayload
	readonly context: CortexDispatchContext
}): {
	readonly dispatch: CortexReasonResult
	readonly settled?: {
		readonly definition: Definition
		readonly subject: Readonly<Record<string, unknown>>
		readonly result: ReasonResult
	}
} {
	const { reason, narrator, programs, payload, context } = parts
	const census = scanOperandCensus(context.prompt, payload)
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
				prose: payload.question ?? `Absent required values: ${payload.miss.join(', ')}.`,
				errors: [],
			},
		}
	}
	if (payload.miss.length > 0) {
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
				errors: [`incomplete plan lists absent required inputs: ${payload.miss.join(', ')}`],
			},
		}
	}
	const compiled = buildReasonPlan(payload, context.registry)
	if (payload.kind === 'apply' && payload.defId === undefined) {
		return {
			dispatch: {
				contract: 'reason',
				passed: false,
				refused: true,
				category: 'apply',
				census,
				...(compiled.target !== undefined ? { target: compiled.target } : {}),
				account: '',
				prose: '',
				errors: ['apply plan omits defId'],
			},
		}
	}
	if (payload.kind === 'apply' && compiled.program !== undefined) {
		try {
			const program = createProgram(compiled.program)
			try {
				const executed = program.execute(compiled.subject)
				const rendered = renderProgramAccount(executed)
				return {
					dispatch: {
						contract: 'reason',
						passed: true,
						refused: false,
						category: 'apply',
						census,
						...(compiled.target !== undefined ? { target: compiled.target } : {}),
						value: executed.status,
						program: executed,
						account: rendered.account,
						prose: rendered.prose,
						errors: [],
					},
				}
			} finally {
				program.destroy()
			}
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error)
			return {
				dispatch: {
					contract: 'reason',
					passed: false,
					refused: true,
					category: 'apply',
					census,
					...(compiled.target !== undefined ? { target: compiled.target } : {}),
					account: '',
					prose: '',
					errors: [`definition ${payload.defId ?? '<unknown>'} failed validation: ${detail}`],
				},
			}
		}
	}
	if (
		payload.kind === 'apply' &&
		compiled.definition === undefined &&
		payload.defId !== undefined
	) {
		const registered = programs.program(payload.defId)
		if (registered !== undefined) {
			const executed = registered.execute(compiled.subject)
			const rendered = renderProgramAccount(executed)
			return {
				dispatch: {
					contract: 'reason',
					passed: true,
					refused: false,
					category: 'apply',
					census,
					...(compiled.target !== undefined ? { target: compiled.target } : {}),
					value: executed.status,
					program: executed,
					account: rendered.account,
					prose: rendered.prose,
					errors: [],
				},
			}
		}
		return {
			dispatch: {
				contract: 'reason',
				passed: false,
				refused: true,
				category: 'apply',
				census,
				...(compiled.target !== undefined ? { target: compiled.target } : {}),
				account: '',
				prose: '',
				errors: [`definition ${payload.defId} is not registered`],
			},
		}
	}
	if (compiled.definition === undefined || !reason.validate(compiled.definition).valid) {
		const message =
			payload.kind === 'apply'
				? `definition ${payload.defId ?? '<unknown>'} failed validation`
				: 'compiled definition failed validation contract'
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
				errors: [message],
			},
		}
	}
	const result = reason.reason(compiled.subject, compiled.definition)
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
	const rendered = renderReasonAccount(narrator, compiled.definition, result)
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

/** Projects a compact tabular cell operand into its flat form with header-derived metadata. */
export function projectTabularOperand(
	operand: CortexTabularCell,
	source?: string,
): CortexTabularCell {
	if (operand.source === 'step' || operand.step !== undefined) {
		return { ...operand }
	}
	const table = operand.table
	const row = operand.row
	const column = operand.col
	if (table === undefined && row === undefined && column === undefined) {
		return { ...operand }
	}
	const periodPattern =
		/^(?:FY)?\d{4}(?:[ -]?Q[1-4])?$|^Q[1-4](?:[ -]?\d{4})?$|^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[ -]?\d{2,4}$/iu
	const period =
		operand.period !== undefined
			? operand.period
			: column !== undefined && periodPattern.test(column.trim())
				? column.trim()
				: undefined
	const headerHint = [column, row].filter((part): part is string => part !== undefined).join(' ')
	const metaHints: string[] = []
	if (operand.quote !== undefined && operand.quote.length > 0) metaHints.push(operand.quote)
	if (source !== undefined && row !== undefined && column !== undefined) {
		const grid = extractStructuredTable(source)
		if (grid !== undefined && grid.rows.length >= 1) {
			const header = grid.headers
			const colNorm = column.trim().toLowerCase()
			const colByHeader = header.findIndex((entry) => entry.trim().toLowerCase() === colNorm)
			const colParsed = /^\d+$/.test(column.trim()) ? Number.parseInt(column.trim(), 10) : undefined
			const colIndex =
				colByHeader >= 0
					? colByHeader
					: colParsed !== undefined && Number.isSafeInteger(colParsed) && colParsed >= 0
						? colParsed
						: undefined
			if (colIndex !== undefined && colIndex < header.length) {
				const headerCell = header[colIndex]
				if (headerCell !== undefined && headerCell.length > 0) metaHints.push(headerCell)
				const dataRows = grid.rows
				const rowNorm = row.trim().toLowerCase()
				const rowByLabel = dataRows.findIndex(
					(entry) => (entry[0] ?? '').trim().toLowerCase() === rowNorm,
				)
				const rowParsed = /^\d+$/.test(row.trim()) ? Number.parseInt(row.trim(), 10) : undefined
				const rowIndex =
					rowByLabel >= 0
						? rowByLabel
						: rowParsed !== undefined && Number.isSafeInteger(rowParsed) && rowParsed >= 0
							? rowParsed
							: undefined
				const located = rowIndex !== undefined ? dataRows[rowIndex]?.[colIndex] : undefined
				if (located !== undefined && located.length > 0) metaHints.push(located)
				const labelCell = rowIndex !== undefined ? dataRows[rowIndex]?.[0] : undefined
				if (labelCell !== undefined && labelCell.length > 0) metaHints.push(labelCell)
			}
		}
	}
	if (headerHint.length > 0) metaHints.push(headerHint)
	const resolvedUnit = { value: operand.unit }
	const resolvedScale = { value: operand.scale }
	for (const hint of metaHints) {
		if (resolvedUnit.value === undefined) {
			if (hint.includes('$')) {
				resolvedUnit.value = 'USD'
			} else if (hint.includes('%')) {
				resolvedUnit.value = 'percent'
			} else {
				const lower = hint.toLowerCase()
				for (const [alias, canonical] of Object.entries(CORTEX_UNIT_ALIASES)) {
					if (alias.length === 0 || alias === '%') continue
					const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
					const matched =
						alias.length >= 2
							? new RegExp(`(?<![a-z0-9/])${escaped}(?![a-z0-9/])`, 'iu').test(lower)
							: new RegExp(`(?:\\d\\s+|\\(\\s*)${escaped}(?:\\s*\\)|(?![a-z0-9/]))`, 'iu').test(
									lower,
								)
					if (matched) {
						resolvedUnit.value = canonical
						break
					}
				}
			}
		}
		if (resolvedScale.value === undefined) {
			const suffixMatch = /\d([KMBT])(?![A-Za-z0-9])/u.exec(hint)
			if (suffixMatch?.[1] !== undefined) {
				resolvedScale.value = suffixMatch[1].toUpperCase()
			} else if (/\bthousands?\b|\$K\b/iu.test(hint)) {
				resolvedScale.value = 'K'
			} else if (/\bmillions?\b|\$M\b/iu.test(hint)) {
				resolvedScale.value = 'M'
			} else if (/\bbillions?\b|\$B\b/iu.test(hint)) {
				resolvedScale.value = 'B'
			}
		}
		if (resolvedUnit.value !== undefined && resolvedScale.value !== undefined) break
	}
	return {
		source: operand.source ?? 'cell',
		...(table !== undefined ? { table } : {}),
		...(row !== undefined ? { row } : {}),
		...(column !== undefined ? { col: column } : {}),
		...(operand.quote !== undefined ? { quote: operand.quote } : {}),
		...(period !== undefined ? { period } : {}),
		...(resolvedUnit.value !== undefined ? { unit: resolvedUnit.value } : {}),
		...(resolvedScale.value !== undefined ? { scale: resolvedScale.value } : {}),
	}
}

/** Validates and parses one coordinated or quoted tabular cell or prior-step reference against optional sources. */
export function parseTabularCell(
	cell: CortexTabularCell | undefined,
	source: string | undefined,
	label: string,
	knownIds: ReadonlySet<string> = new Set(),
): { readonly value?: number; readonly ref?: string; readonly error?: string } {
	if (cell === undefined) return { error: `absent tabular cell ${label}` }
	if (cell.source === 'step') {
		if (cell.step !== undefined && knownIds.has(cell.step)) return { ref: cell.step }
		return { error: `unknown tabular step reference ${cell.step ?? ''} for ${label}` }
	}
	if (cell.source !== undefined && knownIds.has(cell.source) && cell.quote === undefined) {
		return { ref: cell.source }
	}
	if (
		cell.quote !== undefined &&
		knownIds.has(cell.quote) &&
		(source === undefined || !source.includes(cell.quote))
	) {
		return { ref: cell.quote }
	}
	const unitSet = new Set(
		[
			...Object.keys(CORTEX_UNIT_ALIASES),
			...Object.values(CORTEX_UNIT_ALIASES),
			...FORMATTED_NUMBER_CURRENCY_SYMBOLS,
		].filter((key) => key.length > 0),
	)
	const candidates: Array<{ readonly text: string; readonly fail: string }> = []
	const rowKey = cell.row
	const colKey = cell.col
	if (rowKey !== undefined && colKey !== undefined && source !== undefined) {
		const lines = source
			.split(CORTEX_LINE_BREAK_PATTERN)
			.map((line) => line.trim())
			.filter((line) => line.length > 0)
		const rows: Array<readonly string[]> = []
		if (lines.some((line) => line.includes('|'))) {
			for (const line of lines) {
				if (!line.includes('|')) continue
				const pipeStart = line.indexOf('|')
				const tableLine = pipeStart > 0 ? line.slice(pipeStart) : line
				const cells = tableLine
					.replace(/^\|/, '')
					.replace(/\|$/, '')
					.split('|')
					.map((entry) => entry.trim())
				if (cells.length < 2 || cells.every((entry) => /^:?-{2,}:?$/.test(entry))) continue
				rows.push(cells)
			}
		} else if (lines.some((line) => line.includes('\t'))) {
			for (const line of lines) {
				if (!line.includes('\t')) continue
				const cells = line.split('\t').map((entry) => entry.trim())
				if (cells.length >= 2) rows.push(cells)
			}
		} else {
			for (const line of lines) {
				if (!line.includes(',')) continue
				const cells: string[] = []
				const csv = { current: '', quoted: false, skip: false }
				for (let i = 0; i < line.length; i += 1) {
					if (csv.skip) {
						csv.skip = false
						continue
					}
					const ch = line.charAt(i)
					if (ch === '"') {
						if (csv.quoted && line.charAt(i + 1) === '"') {
							csv.current += '"'
							csv.skip = true
						} else {
							csv.quoted = !csv.quoted
						}
						continue
					}
					if (ch === ',' && !csv.quoted) {
						cells.push(csv.current.trim())
						csv.current = ''
						continue
					}
					csv.current += ch
				}
				cells.push(csv.current.trim())
				if (cells.length >= 2) rows.push(cells)
			}
		}
		const located: { value: string | undefined } = { value: undefined }
		const header = rows.length >= 2 ? rows[0] : undefined
		if (header !== undefined) {
			const normalizedCol = colKey.trim().toLowerCase()
			const colByHeader = header.findIndex((entry) => entry.trim().toLowerCase() === normalizedCol)
			const colTrimmed = colKey.trim()
			const colParsed = /^\d+$/.test(colTrimmed) ? Number.parseInt(colTrimmed, 10) : undefined
			const colFallback =
				colParsed !== undefined && Number.isSafeInteger(colParsed) && colParsed >= 0
					? colParsed
					: undefined
			const colIndex = colByHeader >= 0 ? colByHeader : colFallback
			if (colIndex !== undefined && colIndex < header.length) {
				const dataRows = rows.slice(1)
				const normalizedRow = rowKey.trim().toLowerCase()
				const rowByLabel = dataRows.findIndex(
					(entry) => (entry[0] ?? '').trim().toLowerCase() === normalizedRow,
				)
				const rowTrimmed = rowKey.trim()
				const rowParsed = /^\d+$/.test(rowTrimmed) ? Number.parseInt(rowTrimmed, 10) : undefined
				const rowFallback =
					rowParsed !== undefined && Number.isSafeInteger(rowParsed) && rowParsed >= 0
						? rowParsed
						: undefined
				const rowIndex = rowByLabel >= 0 ? rowByLabel : rowFallback
				if (rowIndex !== undefined) located.value = dataRows[rowIndex]?.[colIndex]
			}
		}
		if (located.value !== undefined) {
			candidates.push({ text: located.value, fail: `unreadable tabular number for ${label}` })
		} else if (cell.quote === undefined || cell.quote.length === 0) {
			return { error: `unmatched tabular coordinate for ${label}` }
		}
	}
	const raw = cell.quote
	if (raw !== undefined && raw.length > 0) {
		if (source !== undefined && !source.includes(raw)) {
			if (candidates.length === 0) return { error: `ungrounded tabular quote for ${label}` }
		} else {
			candidates.push({ text: raw, fail: `unreadable tabular number for ${label}` })
		}
	}
	if (candidates.length === 0) return { error: `empty tabular quote for ${label}` }
	for (const candidate of candidates) {
		const trimmed = candidate.text.trim()
		if (trimmed.length === 0) continue
		const formatted = parseFormattedNumber(trimmed, {
			parentheses: true,
			scales: true,
			grouped: true,
			units: unitSet,
		})
		if (formatted !== undefined) {
			const magnitude = Number(formatted.mantissa) / 10 ** formatted.scale
			const signed = formatted.negative ? -magnitude : magnitude
			if (Number.isFinite(signed)) return { value: signed === 0 ? 0 : signed }
		}
		const cleaned = trimmed.endsWith('%') ? trimmed.slice(0, -1).trim() : candidate.text
		const numeric = parseNumericValue(cleaned)
		if (numeric !== undefined) return { value: numeric }
	}
	return { error: `unreadable tabular number for ${label}` }
}

/** Merges repaired draft files into the active draft set, preserving untouched siblings. */
export function mergeCodeDrafts(
	current: readonly Draft[],
	updates: readonly Draft[],
): readonly Draft[] {
	if (updates.length === 0) return [...current]
	const byPath = new Map(updates.map((draft) => [draft.path, draft] as const))
	const seen = new Set<string>()
	const merged = current.map((draft) => {
		const updated = byPath.get(draft.path)
		if (updated !== undefined) {
			seen.add(draft.path)
			return updated
		}
		return draft
	})
	for (const draft of updates) {
		if (!seen.has(draft.path)) merged.push(draft)
	}
	return merged
}

/** Validates quotes and splits a claim revision payload into atomic memory commit entries. */
export async function prepareClaimCommit(parts: {
	readonly memory: MemoryInterface
	readonly source: string
	readonly payload: Extract<CortexClaimPayload, { readonly task: string }>
	readonly episode: string
	readonly signal?: AbortSignal
}): Promise<{
	readonly valid: boolean
	readonly claims: readonly MemoryClaimInput[]
	readonly revisions: readonly MemoryRevisionInput[]
	readonly retractions: ReadonlyArray<{
		readonly id: string
		readonly value: unknown
		readonly unit: string
	}>
	readonly claimUnits: readonly string[]
	readonly revisionUnits: readonly string[]
	readonly retractClaims: readonly number[]
	readonly retractRevisions: readonly number[]
}> {
	const { memory, source, payload, episode, signal } = parts
	for (const entry of payload.claims) {
		if (entry.quote.length === 0 || !source.includes(entry.quote)) {
			return {
				valid: false,
				claims: [],
				revisions: [],
				retractions: [],
				claimUnits: [],
				revisionUnits: [],
				retractClaims: [],
				retractRevisions: [],
			}
		}
		if (entry.value.length > 0) {
			const numericVal = parseNumericValue(entry.value)
			const valueGrounded =
				numericVal !== undefined
					? new Set(extractNumberMatches(entry.quote).map((match) => match.norm)).has(
							normalizeNumberToken(entry.value),
						)
					: entry.quote.includes(entry.value)
			if (!valueGrounded) {
				return {
					valid: false,
					claims: [],
					revisions: [],
					retractions: [],
					claimUnits: [],
					revisionUnits: [],
					retractClaims: [],
					retractRevisions: [],
				}
			}
		}
	}
	const opOptions = signal !== undefined ? { signal } : undefined
	const claims: MemoryClaimInput[] = []
	const claimUnits: string[] = []
	const revisions: MemoryRevisionInput[] = []
	const revisionUnits: string[] = []
	const retractions: Array<{
		readonly id: string
		readonly value: unknown
		readonly unit: string
	}> = []
	const retractClaims: number[] = []
	const retractRevisions: number[] = []
	const batchPriors = new Map<
		string,
		{ readonly kind: 'claim' | 'revision'; readonly index: number }
	>()
	for (const entry of payload.claims) {
		if (entry.role === 'limit') continue
		const numeric = parseNumericValue(entry.value)
		const value = numeric !== undefined ? numeric : entry.value
		const key = JSON.stringify([entry.entity, entry.attr])
		const batchPrior = batchPriors.get(key)
		const incumbent = await memory.claims.claims({
			subject: entry.entity,
			field: entry.attr,
			...(opOptions ?? {}),
		})
		const active = incumbent.find(
			(claim) => claim.status === 'held' || claim.status === 'contested',
		)
		if (entry.op === 'retract') {
			if (batchPrior !== undefined) {
				if (batchPrior.kind === 'claim') retractClaims.push(batchPrior.index)
				else retractRevisions.push(batchPrior.index)
				batchPriors.delete(key)
			} else if (active !== undefined) {
				retractions.push({ id: active.id, value: active.value, unit: entry.unit })
			}
			continue
		}
		if (entry.op === 'supersede' && (active !== undefined || batchPrior !== undefined)) {
			revisions.push({ subject: entry.entity, field: entry.attr, value, episode })
			revisionUnits.push(entry.unit)
			batchPriors.set(key, { kind: 'revision', index: revisions.length - 1 })
			continue
		}
		claims.push({ subject: entry.entity, field: entry.attr, value, episode })
		claimUnits.push(entry.unit)
		batchPriors.set(key, { kind: 'claim', index: claims.length - 1 })
	}
	return {
		valid: true,
		claims,
		revisions,
		retractions,
		claimUnits,
		revisionUnits,
		retractClaims,
		retractRevisions,
	}
}

/** Normalizes a stored memory claim status into a {@link CortexRevisionResult} status. */
export function normalizeRevisionStatus(status: string): CortexRevisionResult['status'] {
	if (
		status === 'held' ||
		status === 'contested' ||
		status === 'superseded' ||
		status === 'retracted'
	) {
		return status
	}
	return 'ambiguous'
}

/** Settles a claim revision outcome from committed memory rows and optional limit check. */
export function settleClaimRevision(parts: {
	readonly committed: Pick<MemoryCommitResult, 'claims' | 'revisions'>
	readonly retracted: ReadonlyArray<{
		readonly id: string
		readonly value: unknown
		readonly unit: string
	}>
	readonly claimUnits: readonly string[]
	readonly revisionUnits: readonly string[]
	readonly limit?: CortexLimitSpec
	readonly evaluator?: EvaluatorInterface
}): CortexRevisionResult {
	const { committed, retracted, claimUnits, revisionUnits, limit } = parts
	const evaluator = parts.evaluator ?? createEvaluator()
	const outcomes: Array<{
		readonly id: string
		readonly status: string
		readonly value: unknown
		readonly unit: string
	}> = retracted.map((entry) => ({
		id: entry.id,
		status: 'retracted',
		value: entry.value,
		unit: entry.unit,
	}))
	const retractedIds = new Set(retracted.map((entry) => entry.id))
	for (let index = 0; index < committed.claims.length; index += 1) {
		const added = committed.claims[index]
		if (added !== undefined && !retractedIds.has(added.id)) {
			outcomes.push({
				id: added.id,
				status: added.status,
				value: added.value,
				unit: claimUnits[index] ?? '',
			})
		}
	}
	for (let index = 0; index < committed.revisions.length; index += 1) {
		const updated = committed.revisions[index]
		if (updated !== undefined && !retractedIds.has(updated.id)) {
			outcomes.push({
				id: updated.id,
				status: updated.status,
				value: updated.value,
				unit: revisionUnits[index] ?? '',
			})
		}
	}
	const last = outcomes.length > 0 ? outcomes[outcomes.length - 1] : undefined
	if (last === undefined) return { status: 'ambiguous' }
	if (limit !== undefined && typeof last.value === 'number' && last.status !== 'retracted') {
		const limitUnit = normalizeUnit(limit.unit)
		const valueUnit = normalizeUnit(last.unit)
		if (limitUnit === undefined || valueUnit === undefined) {
			return { status: 'mismatch', value: last.value, id: last.id }
		}
		const comparedValue =
			limitUnit === valueUnit ? last.value : convertPressureValue(last.value, valueUnit, limitUnit)
		if (comparedValue === undefined) {
			return { status: 'mismatch', value: last.value, id: last.id }
		}
		const evaluated = evaluator.evaluate(createCheck(limit.field, limit.op, limit.value), {
			[limit.field]: comparedValue,
		})
		const within =
			evaluated.state === 'met' ? true : evaluated.state === 'unmet' ? false : undefined
		const status = normalizeRevisionStatus(last.status)
		return {
			status,
			value: last.value,
			id: last.id,
			...(within !== undefined ? { within } : {}),
		}
	}
	return { status: normalizeRevisionStatus(last.status), value: last.value, id: last.id }
}

/** Formats a tool result payload as message text for follow-up generation passes. */
export function formatToolContent(result: ToolResult): string {
	if (!result.success) return result.error
	return typeof result.value === 'string' ? result.value : JSON.stringify(result.value ?? '')
}

/** Sums two optional token usage readings into a single combined reading. */
export function mergeUsage(
	first: TokenUsage | undefined,
	second: TokenUsage | undefined,
): TokenUsage | undefined {
	if (first === undefined) return second
	if (second === undefined) return first
	return {
		prompt: first.prompt + second.prompt,
		completion: first.completion + second.completion,
		total: first.total + second.total,
	}
}

/** Converts a parsed tabular cell or step reference into a symbolic operand expression. */
export function toTabularOperand(entry: {
	readonly value?: number
	readonly ref?: string
}): SymbolicExpression {
	return entry.ref !== undefined ? createVariable(entry.ref) : createConstant(entry.value ?? 0)
}

/** Builds one symbolic equation expression from a tabular formula step. */
export function buildTabularExpression(
	step: CortexTabularStep,
	source: string | undefined,
	knownIds: ReadonlySet<string> = new Set(),
): { readonly expression?: SymbolicExpression; readonly unit?: string; readonly error?: string } {
	if (step.op === 'divide') {
		const numerator = parseTabularCell(step.numerator, source, `${step.id}.numerator`, knownIds)
		const denominator = parseTabularCell(
			step.denominator,
			source,
			`${step.id}.denominator`,
			knownIds,
		)
		if (numerator.value === undefined && numerator.ref === undefined) {
			return { error: numerator.error ?? 'absent numerator' }
		}
		if (denominator.value === undefined && denominator.ref === undefined) {
			return { error: denominator.error ?? 'absent denominator' }
		}
		if (denominator.value === 0) return { error: `division by zero in ${step.id}` }
		const ratio = createOperation(
			'divide',
			toTabularOperand(numerator),
			toTabularOperand(denominator),
		)
		if (step.relation === 'part_of_whole') {
			return {
				expression: createOperation('multiply', ratio, createConstant(100)),
				unit: 'percent',
			}
		}
		return { expression: ratio }
	}
	const from = parseTabularCell(step.from, source, `${step.id}.from`, knownIds)
	const to = parseTabularCell(step.to, source, `${step.id}.to`, knownIds)
	if (from.value === undefined && from.ref === undefined) {
		return { error: from.error ?? 'absent from cell' }
	}
	if (to.value === undefined && to.ref === undefined) {
		return { error: to.error ?? 'absent to cell' }
	}
	if (step.op === 'minus') {
		const first = step.intent === 'decrease' ? toTabularOperand(from) : toTabularOperand(to)
		const second = step.intent === 'decrease' ? toTabularOperand(to) : toTabularOperand(from)
		return { expression: createOperation('subtract', first, second) }
	}
	if (step.op === 'percent_change') {
		if (from.value === 0) return { error: `division by zero in ${step.id}` }
		return {
			expression: createOperation(
				'multiply',
				createOperation(
					'divide',
					createOperation('subtract', toTabularOperand(to), toTabularOperand(from)),
					toTabularOperand(from),
				),
				createConstant(100),
			),
			unit: 'percent',
		}
	}
	const mathOp: MathOperation = step.op === 'add' ? 'add' : 'multiply'
	return { expression: createOperation(mathOp, toTabularOperand(from), toTabularOperand(to)) }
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
	const knownIds = new Set<string>()
	const built: Array<{
		readonly step: CortexTabularStep
		readonly expr: ReturnType<typeof buildTabularExpression>
	}> = []
	for (const step of steps) {
		built.push({ step, expr: buildTabularExpression(step, source, knownIds) })
		knownIds.add(step.id)
	}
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
		if (entry.value.length > 0) {
			const numericVal = parseNumericValue(entry.value)
			const valueGrounded =
				numericVal !== undefined
					? new Set(extractNumberMatches(entry.quote).map((match) => match.norm)).has(
							normalizeNumberToken(entry.value),
						)
					: entry.quote.includes(entry.value)
			if (!valueGrounded) {
				return { decision: 'defer', reason: 'value_not_in_quote' }
			}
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
		if (boundUnit === undefined || sampleUnit === undefined) {
			return { decision: 'defer', reason: 'unit_mismatch' }
		}
		const boundVal = parseNumericValue(bound.value)
		const sampleVal =
			boundUnit === sampleUnit
				? parseNumericValue(sample.value)
				: convertPressureValue(sample.value, sampleUnit, boundUnit)
		if (boundVal === undefined || sampleVal === undefined) {
			return {
				decision: 'defer',
				reason: boundUnit === sampleUnit ? 'unreadable_number' : 'unit_mismatch',
			}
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
		for (const value of Object.values(result.bindings)) {
			if (isFiniteNumber(value)) set.add(String(value))
		}
	}
	if (isRecord(result)) {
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

/** Evicts oldest conversation history in turn-aligned block-sized steps to preserve KV-cache boundaries. */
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
		if (dropped >= target && messages[index]?.role === 'user') break
		dropped += costs[index] ?? 0
		cursor = index + 1
	}
	return { kept: messages.slice(cursor), evicted: dropped }
}

/** Assembles prefix-stable messages with a pinned system head and stable recollection block at index 1. */
export function buildPrefixMessages(
	input: CortexPrefixInput,
	options?: CortexPrefixOptions,
): { readonly messages: readonly Message[]; readonly state: CortexPrefixState } {
	const limit = options?.limit ?? CORTEX_PREFIX_LIMIT
	const recallLimit = options?.recall ?? CORTEX_RECALL_LIMIT
	const block = options?.block ?? CORTEX_HISTORY_BLOCK
	const capacity = options?.capacity ?? CORTEX_DEFAULT_CAPACITY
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
		.map((entry) => `### ${escapeUntrustedText(entry.name)}\n${escapeUntrustedText(entry.content)}`)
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
	const tailTokens = tail !== undefined ? estimateTokens(tail.content) + 4 : 0
	const priorBudget = Math.max(0, capacity - systemTokens - recallTokens - tailTokens)
	const trimmed = evictHistoryBlocks(prior, priorBudget, block)
	const assembled: Message[] = [
		head,
		...(recallMessage !== undefined ? [recallMessage] : []),
		...trimmed.kept,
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

/** Renders a validated `orkestrel.module-plan/v1` payload as strict erasable TypeScript. */
export function renderModuleTypeScript(plan: CortexModulePayload): string {
	return buildModuleDrafts(plan).ts.text
}

/** Renders a validated `orkestrel.module-plan/v1` payload as 1-to-1 executable JavaScript. */
export function renderModuleJavaScript(plan: CortexModulePayload): string {
	return buildModuleDrafts(plan).js.text
}

/** Builds paired TypeScript and JavaScript draft files from one `orkestrel.module-plan/v1` plan. */
export function buildModuleDrafts(plan: CortexModulePayload): CortexModuleDrafts {
	if (!CORTEX_MODULE_NAME_PATTERN.test(plan.module)) {
		throw new CortexError(`Unsafe module name "${plan.module}".`, {
			code: 'CONTRACT',
			context: { module: plan.module },
		})
	}
	for (const segment of plan.module
		.replace(/([a-z0-9])([A-Z])/g, '$1_$2')
		.split(/[_-]+/u)
		.map((part) => part.toLowerCase())
		.filter((part) => part.length > 0)) {
		if (segment.endsWith('ing') && !CORTEX_MODULE_ALLOWED_ING.has(segment)) {
			throw new CortexError(
				`Disallowed -ing segment "${segment}" in module name "${plan.module}".`,
				{ code: 'CONTRACT', context: { module: plan.module, segment, reason: 'disallowed_ing' } },
			)
		}
	}
	if (plan.exports.length === 0) {
		throw new CortexError('Module plan requires at least one export.', {
			code: 'CONTRACT',
			context: { module: plan.module },
		})
	}
	const formMap: Record<CortexModuleForm, string> = {
		string: 'string',
		number: 'number',
		boolean: 'boolean',
		void: 'void',
		unknown: 'unknown',
		null: 'null',
		undefined: 'undefined',
		strings: 'readonly string[]',
		numbers: 'readonly number[]',
		booleans: 'readonly boolean[]',
	}
	const unarySet: ReadonlySet<CortexModuleOp> = new Set([
		'negate',
		'not',
		'length',
		'trim',
		'lower',
		'upper',
		'finite',
		'integer',
		'blank',
		'abs',
		'floor',
		'ceil',
		'round',
	])
	const binarySet: ReadonlySet<CortexModuleOp> = new Set([
		'add',
		'subtract',
		'multiply',
		'divide',
		'modulo',
		'equals',
		'strict_not',
		'above',
		'below',
		'from',
		'to',
		'and',
		'or',
		'concat',
		'includes',
		'starts',
		'ends',
		'min',
		'max',
	])
	const nameChecks: Array<{ readonly name: string; readonly role: string }> = []
	const exportNames = new Set<string>()
	for (const fn of plan.exports) {
		nameChecks.push({ name: fn.name, role: 'export' })
		if (exportNames.has(fn.name)) {
			throw new CortexError(`Duplicate module export "${fn.name}".`, {
				code: 'CONTRACT',
				context: { module: plan.module, export: fn.name },
			})
		}
		exportNames.add(fn.name)
		for (const param of fn.params) {
			nameChecks.push({ name: param.name, role: 'param' })
		}
		for (const step of fn.steps) {
			nameChecks.push({ name: step.id, role: 'step' })
		}
	}
	for (const entry of nameChecks) {
		if (!CORTEX_MODULE_IDENT_PATTERN.test(entry.name)) {
			throw new CortexError(`Unsafe module ${entry.role} identifier "${entry.name}".`, {
				code: 'CONTRACT',
				context: { name: entry.name, role: entry.role },
			})
		}
		if (CORTEX_MODULE_RESERVED.has(entry.name)) {
			throw new CortexError(`Reserved module ${entry.role} identifier "${entry.name}".`, {
				code: 'CONTRACT',
				context: { name: entry.name, role: entry.role },
			})
		}
		for (const segment of entry.name
			.replace(/([a-z0-9])([A-Z])/g, '$1_$2')
			.split(/[_-]+/u)
			.map((part) => part.toLowerCase())
			.filter((part) => part.length > 0)) {
			if (segment.endsWith('ing') && !CORTEX_MODULE_ALLOWED_ING.has(segment)) {
				throw new CortexError(
					`Disallowed -ing segment "${segment}" in module ${entry.role} "${entry.name}".`,
					{
						code: 'CONTRACT',
						context: { name: entry.name, role: entry.role, segment, reason: 'disallowed_ing' },
					},
				)
			}
		}
	}
	const tsBlocks: string[] = []
	const jsBlocks: string[] = []
	for (const fn of plan.exports) {
		const paramNames = new Set<string>()
		const available = new Set<string>()
		const tsParams: string[] = []
		const jsParams: string[] = []
		for (const param of fn.params) {
			if (paramNames.has(param.name)) {
				throw new CortexError(`Duplicate module parameter "${param.name}" in "${fn.name}".`, {
					code: 'CONTRACT',
					context: { export: fn.name, param: param.name },
				})
			}
			paramNames.add(param.name)
			available.add(param.name)
			tsParams.push(`${param.name}: ${formMap[param.form]}`)
			jsParams.push(param.name)
		}
		if (fn.steps.length === 0) {
			throw new CortexError(`Module export "${fn.name}" has no steps.`, {
				code: 'CONTRACT',
				context: { export: fn.name },
			})
		}
		const stepIds = new Set<string>()
		const bodyLines: string[] = []
		for (const step of fn.steps) {
			if (stepIds.has(step.id) || paramNames.has(step.id)) {
				throw new CortexError(`Duplicate module step id "${step.id}" in "${fn.name}".`, {
					code: 'CONTRACT',
					context: { export: fn.name, step: step.id },
				})
			}
			const op = step.op
			const left = step.left
			const right = step.right
			const cond = step.cond
			if (unarySet.has(op) || binarySet.has(op) || op === 'select') {
				if (left === undefined || !available.has(left)) {
					throw new CortexError(
						`Module step op "${op}" references undefined left "${String(left)}".`,
						{ code: 'CONTRACT', context: { op, role: 'left', ref: left } },
					)
				}
			}
			if (binarySet.has(op) || op === 'select') {
				if (right === undefined || !available.has(right)) {
					throw new CortexError(
						`Module step op "${op}" references undefined right "${String(right)}".`,
						{ code: 'CONTRACT', context: { op, role: 'right', ref: right } },
					)
				}
			}
			if (op === 'select' && (cond === undefined || !available.has(cond))) {
				throw new CortexError(
					`Module step op "${op}" references undefined cond "${String(cond)}".`,
					{ code: 'CONTRACT', context: { op, role: 'cond', ref: cond } },
				)
			}
			const expr = { value: '' }
			const lhs = left ?? ''
			const rhs = right ?? ''
			const pred = cond ?? ''
			switch (op) {
				case 'literal':
					if (step.value === undefined) {
						throw new CortexError('Module literal step omits value.', { code: 'CONTRACT' })
					}
					if (typeof step.value === 'number' && !Number.isFinite(step.value)) {
						throw new CortexError('Module literal number must be finite.', {
							code: 'CONTRACT',
							context: { value: step.value },
						})
					}
					expr.value = JSON.stringify(step.value)
					break
				case 'param':
					if (typeof step.value !== 'string' || !paramNames.has(step.value)) {
						throw new CortexError(
							`Module param step references unknown parameter "${String(step.value)}".`,
							{ code: 'CONTRACT', context: { id: step.id, value: step.value } },
						)
					}
					expr.value = step.value
					break
				case 'negate':
					expr.value = `(-${lhs})`
					break
				case 'not':
					expr.value = `(!${lhs})`
					break
				case 'length':
					expr.value = `${lhs}.length`
					break
				case 'trim':
					expr.value = `${lhs}.trim()`
					break
				case 'lower':
					expr.value = `${lhs}.toLowerCase()`
					break
				case 'upper':
					expr.value = `${lhs}.toUpperCase()`
					break
				case 'finite':
					expr.value = `Number.isFinite(${lhs})`
					break
				case 'integer':
					expr.value = `Number.isSafeInteger(${lhs})`
					break
				case 'blank':
					expr.value = `(${lhs}.trim().length === 0)`
					break
				case 'abs':
					expr.value = `Math.abs(${lhs})`
					break
				case 'floor':
					expr.value = `Math.floor(${lhs})`
					break
				case 'ceil':
					expr.value = `Math.ceil(${lhs})`
					break
				case 'round':
					expr.value = `Math.round(${lhs})`
					break
				case 'add':
					expr.value = `(${lhs} + ${rhs})`
					break
				case 'subtract':
					expr.value = `(${lhs} - ${rhs})`
					break
				case 'multiply':
					expr.value = `(${lhs} * ${rhs})`
					break
				case 'divide':
					expr.value = `(${lhs} / ${rhs})`
					break
				case 'modulo':
					expr.value = `(${lhs} % ${rhs})`
					break
				case 'equals':
					expr.value = `(${lhs} === ${rhs})`
					break
				case 'strict_not':
					expr.value = `(${lhs} !== ${rhs})`
					break
				case 'above':
					expr.value = `(${lhs} > ${rhs})`
					break
				case 'below':
					expr.value = `(${lhs} < ${rhs})`
					break
				case 'from':
					expr.value = `(${lhs} >= ${rhs})`
					break
				case 'to':
					expr.value = `(${lhs} <= ${rhs})`
					break
				case 'and':
					expr.value = `(${lhs} && ${rhs})`
					break
				case 'or':
					expr.value = `(${lhs} || ${rhs})`
					break
				case 'concat':
					expr.value = `(${lhs} + ${rhs})`
					break
				case 'includes':
					expr.value = `${lhs}.includes(${rhs})`
					break
				case 'starts':
					expr.value = `${lhs}.startsWith(${rhs})`
					break
				case 'ends':
					expr.value = `${lhs}.endsWith(${rhs})`
					break
				case 'min':
					expr.value = `Math.min(${lhs}, ${rhs})`
					break
				case 'max':
					expr.value = `Math.max(${lhs}, ${rhs})`
					break
				case 'select':
					expr.value = `(${pred} ? ${lhs} : ${rhs})`
					break
			}
			stepIds.add(step.id)
			available.add(step.id)
			bodyLines.push(`\tconst ${step.id} = ${expr.value}`)
		}
		if (!stepIds.has(fn.out) && !paramNames.has(fn.out)) {
			throw new CortexError(`Module export "${fn.name}" out "${fn.out}" is undefined.`, {
				code: 'CONTRACT',
				context: { export: fn.name, out: fn.out },
			})
		}
		const returnLine = fn.result === 'void' ? '\treturn' : `\treturn ${fn.out}`
		tsBlocks.push(
			[
				`export function ${fn.name}(${tsParams.join(', ')}): ${formMap[fn.result]} {`,
				...bodyLines,
				returnLine,
				'}',
			].join('\n'),
		)
		jsBlocks.push(
			[`export function ${fn.name}(${jsParams.join(', ')}) {`, ...bodyLines, returnLine, '}'].join(
				'\n',
			),
		)
	}
	return {
		ts: { path: `${plan.module}.ts`, text: `${tsBlocks.join('\n\n')}\n` },
		js: { path: `${plan.module}.js`, text: `${jsBlocks.join('\n\n')}\n` },
	}
}

/** Verifies static operand and return types for every exported function in an `orkestrel.module-plan/v1` payload. */
export function verifyModulePlanTypes(plan: CortexModulePayload): CortexModuleTypeReport {
	const errors: string[] = []
	for (const fn of plan.exports) {
		const env = new Map<string, CortexModuleForm>()
		const params = new Map<string, CortexModuleForm>()
		for (const param of fn.params) {
			env.set(param.name, param.form)
			params.set(param.name, param.form)
		}
		for (const step of fn.steps) {
			const op = step.op
			const left = step.left !== undefined ? env.get(step.left) : undefined
			const right = step.right !== undefined ? env.get(step.right) : undefined
			const cond = step.cond !== undefined ? env.get(step.cond) : undefined
			if (op === 'literal') {
				if (step.value === undefined) {
					errors.push(`${fn.name}.${step.id}: literal omits value`)
				} else if (typeof step.value === 'string') {
					env.set(step.id, 'string')
				} else if (typeof step.value === 'number') {
					if (!Number.isFinite(step.value)) {
						errors.push(`${fn.name}.${step.id}: literal number must be finite`)
					}
					env.set(step.id, 'number')
				} else if (typeof step.value === 'boolean') {
					env.set(step.id, 'boolean')
				} else {
					env.set(step.id, 'null')
				}
				continue
			}
			if (op === 'param') {
				const form = typeof step.value === 'string' ? params.get(step.value) : undefined
				if (form === undefined) {
					errors.push(`${fn.name}.${step.id}: param "${String(step.value)}" is unknown`)
				} else {
					env.set(step.id, form)
				}
				continue
			}
			if (op === 'negate' || op === 'abs' || op === 'floor' || op === 'ceil' || op === 'round') {
				if (left !== 'number') {
					errors.push(`${fn.name}.${step.id}: op "${op}" requires number left, got ${String(left)}`)
				}
				env.set(step.id, 'number')
				continue
			}
			if (op === 'not') {
				if (left !== 'boolean') {
					errors.push(`${fn.name}.${step.id}: op "not" requires boolean left, got ${String(left)}`)
				}
				env.set(step.id, 'boolean')
				continue
			}
			if (op === 'finite' || op === 'integer') {
				if (left !== 'number') {
					errors.push(`${fn.name}.${step.id}: op "${op}" requires number left, got ${String(left)}`)
				}
				env.set(step.id, 'boolean')
				continue
			}
			if (op === 'trim' || op === 'lower' || op === 'upper') {
				if (left !== 'string') {
					errors.push(`${fn.name}.${step.id}: op "${op}" requires string left, got ${String(left)}`)
				}
				env.set(step.id, 'string')
				continue
			}
			if (op === 'blank') {
				if (left !== 'string') {
					errors.push(`${fn.name}.${step.id}: op "blank" requires string left, got ${String(left)}`)
				}
				env.set(step.id, 'boolean')
				continue
			}
			if (op === 'length') {
				if (left !== 'string' && left !== 'strings' && left !== 'numbers' && left !== 'booleans') {
					errors.push(
						`${fn.name}.${step.id}: op "length" requires string or array left, got ${String(left)}`,
					)
				}
				env.set(step.id, 'number')
				continue
			}
			if (
				op === 'add' ||
				op === 'subtract' ||
				op === 'multiply' ||
				op === 'divide' ||
				op === 'modulo' ||
				op === 'min' ||
				op === 'max'
			) {
				if (left !== 'number' || right !== 'number') {
					errors.push(
						`${fn.name}.${step.id}: op "${op}" requires (number, number), got (${String(left)}, ${String(right)})`,
					)
				}
				env.set(step.id, 'number')
				continue
			}
			if (op === 'above' || op === 'below' || op === 'from' || op === 'to') {
				if (left !== 'number' || right !== 'number') {
					errors.push(
						`${fn.name}.${step.id}: op "${op}" requires (number, number), got (${String(left)}, ${String(right)})`,
					)
				}
				env.set(step.id, 'boolean')
				continue
			}
			if (op === 'and' || op === 'or') {
				if (left !== 'boolean' || right !== 'boolean') {
					errors.push(
						`${fn.name}.${step.id}: op "${op}" requires (boolean, boolean), got (${String(left)}, ${String(right)})`,
					)
				}
				env.set(step.id, 'boolean')
				continue
			}
			if (op === 'equals' || op === 'strict_not') {
				if (left === undefined || right === undefined || left !== right) {
					errors.push(
						`${fn.name}.${step.id}: op "${op}" requires matching operand types, got (${String(left)}, ${String(right)})`,
					)
				}
				env.set(step.id, 'boolean')
				continue
			}
			if (op === 'concat' || op === 'includes' || op === 'starts' || op === 'ends') {
				if (left !== 'string' || right !== 'string') {
					errors.push(
						`${fn.name}.${step.id}: op "${op}" requires (string, string), got (${String(left)}, ${String(right)})`,
					)
				}
				env.set(step.id, op === 'concat' ? 'string' : 'boolean')
				continue
			}
			if (op === 'select') {
				if (cond !== 'boolean') {
					errors.push(
						`${fn.name}.${step.id}: op "select" requires boolean cond, got ${String(cond)}`,
					)
				}
				if (left === undefined || right === undefined || left !== right) {
					errors.push(
						`${fn.name}.${step.id}: op "select" requires matching branches, got (${String(left)}, ${String(right)})`,
					)
				}
				if (left !== undefined) env.set(step.id, left)
			}
		}
		const outType = env.get(fn.out)
		if (fn.result !== 'void' && outType !== fn.result) {
			errors.push(
				`${fn.name}: return type "${fn.result}" does not match out "${fn.out}" type "${String(outType)}"`,
			)
		}
	}
	return { passed: errors.length === 0, errors }
}

/**
 * Extracts a structured markdown, TSV, or CSV table grid from raw text using `@orkestrel/csv`.
 *
 * @param source - Raw prompt or document source text
 * @returns Parsed table grid, or `undefined` for prose-serialized text
 */
export function extractStructuredTable(source: string): CortexTableGrid | undefined {
	const lines = source
		.split(CORTEX_LINE_BREAK_PATTERN)
		.map((line) => line.trim())
		.filter((line) => line.length > 0)
	const mdLines = lines.filter((line) => line.includes('|'))
	if (mdLines.length >= 2) {
		const kept: string[][] = []
		for (let idx = 0; idx < mdLines.length; idx += 1) {
			const line = mdLines[idx] ?? ''
			const pipeStart = line.indexOf('|')
			const tableLine = pipeStart > 0 ? line.slice(pipeStart) : line
			const cells = tableLine
				.replace(/^\|/u, '')
				.replace(/\|$/u, '')
				.split('|')
				.map((entry) => entry.trim())
			if (cells.length < 2) continue
			if (cells.every((entry) => /^:?-+:?$/u.test(entry))) continue
			kept.push(cells)
		}
		if (kept.length >= 2) {
			const headers = kept[0] ?? []
			return { format: 'md', headers, rows: kept.slice(1) }
		}
	}
	const tsvLines = lines.filter((line) => line.includes('\t'))
	const csvLines = lines.filter(
		(line) =>
			line.includes(',') &&
			!/^(?:report|calculate|compute|sum|emit|determine|produce|add|note|comment|notice|memo|footnote|banner|margin|sidebar)\b/iu.test(
				line,
			),
	)
	const target:
		| { readonly format: 'tsv' | 'csv'; readonly delimiter: string; readonly block: string }
		| undefined =
		tsvLines.length >= 2
			? { format: 'tsv', delimiter: '\t', block: tsvLines.join('\n') }
			: csvLines.length >= 2
				? { format: 'csv', delimiter: ',', block: csvLines.join('\n') }
				: undefined
	if (target === undefined) return undefined
	try {
		const parsed = parseCSV(target.block, {
			delimiter: target.delimiter,
			header: false,
			trim: true,
			infer: false,
		})
		const rawRows: string[][] = []
		for (let rIdx = 0; rIdx < parsed.table.rows.length; rIdx += 1) {
			const record = parsed.table.rows[rIdx]
			if (record === undefined) continue
			const values: string[] = []
			for (let cIdx = 0; cIdx < parsed.table.columns.length; cIdx += 1) {
				const colName = parsed.table.columns[cIdx]
				const cell: unknown = colName !== undefined ? Reflect.get(record, colName) : ''
				values.push(
					isString(cell)
						? cell.trim()
						: cell === undefined || cell === null
							? ''
							: String(cell).trim(),
				)
			}
			if (values.length >= 2) rawRows.push(values)
		}
		if (rawRows.length < 2) return undefined
		const headers = rawRows[0] ?? []
		return { format: target.format, headers, rows: rawRows.slice(1) }
	} catch {
		return undefined
	}
}

/**
 * Checks a structured markdown, TSV, or CSV table for deterministic grounding and data faults.
 *
 * @remarks
 * Strictly scoped to referenced rows and columns so unrelated zero cells or mixed-unit distractor
 * rows never trigger false abstentions. Dual-fault order is `ambiguous_period` (duplicate headers),
 * `conflicting_rows`, `unit_mismatch` (skipped for ratio/divide), `undefined_base` (skipped for
 * multiply), `missing_cell`, then `ambiguous_period` (unspecified column across a multi-period
 * table on non-temporal queries). Returns `undefined` for prose-serialized tables.
 *
 * @param source - Raw source text containing the table
 * @param prompt - Optional prompt text supplying the question line
 * @param steps - Optional admitted tabular steps narrowing referenced cells
 * @returns First deterministic fault found, or `undefined` when clean or unstructured
 */
export function inspectTabularFault(
	source: string,
	prompt?: string,
	steps?: readonly CortexTabularStep[],
): CortexTabularFault | undefined {
	const grid = extractStructuredTable(source)
	if (grid === undefined || grid.headers.length < 2 || grid.rows.length === 0) return undefined
	const valueHeaders = grid.headers.slice(1)
	const seenHeaders = new Set<string>()
	for (const header of valueHeaders) {
		const norm = header.trim().toLowerCase()
		if (seenHeaders.has(norm)) {
			return { reason: 'ambiguous_period', evidence: [header.trim()] }
		}
		seenHeaders.add(norm)
	}
	const questionSource = prompt ?? source
	const tailLine =
		questionSource
			.split(CORTEX_LINE_BREAK_PATTERN)
			.map((line) => line.trim())
			.filter((line) => line.length > 0)
			.at(-1) ?? ''
	const metrics: string[] = []
	const periods: string[] = []
	if (steps !== undefined) {
		for (const step of steps) {
			const operands = [
				'from' in step ? step.from : undefined,
				'to' in step ? step.to : undefined,
				'numerator' in step ? step.numerator : undefined,
				'denominator' in step ? step.denominator : undefined,
			]
			for (const op of operands) {
				if (op === undefined || op.source === 'step') continue
				const row = op.row
				const col = op.col
				if (row !== undefined && row.trim().length > 0) {
					const norm = row.trim().toLowerCase()
					if (!metrics.includes(norm)) metrics.push(norm)
				}
				if (col !== undefined && col.trim().length > 0) {
					const norm = col.trim().toLowerCase()
					if (!periods.includes(norm)) periods.push(norm)
				}
			}
		}
	} else {
		const snakeHits = tailLine.match(CORTEX_METRIC_IDENT_PATTERN) ?? []
		for (const token of snakeHits) {
			const norm = token.toLowerCase()
			if (
				norm !== 'percent_change' &&
				norm !== 'tabular_program' &&
				norm !== 'target_op' &&
				!metrics.includes(norm)
			) {
				metrics.push(norm)
			}
		}
		for (const pattern of CORTEX_TABULAR_PERIOD_PATTERNS) {
			const hits = tailLine.match(pattern) ?? []
			for (const hit of hits) {
				const norm = hit.trim().toLowerCase()
				if (!periods.includes(norm)) periods.push(norm)
			}
		}
		for (let cIdx = 1; cIdx < grid.headers.length; cIdx += 1) {
			const header = (grid.headers[cIdx] ?? '').trim()
			if (/^\d{4}$/u.test(header) && new RegExp(`\\b${header}\\b`, 'u').test(tailLine)) {
				const norm = header.toLowerCase()
				if (!periods.includes(norm)) periods.push(norm)
			}
		}
	}
	const rowsByLabel = new Map<string, Array<readonly string[]>>()
	for (const row of grid.rows) {
		const label = (row[0] ?? '').trim().toLowerCase()
		if (label.length === 0) continue
		const bucket = rowsByLabel.get(label) ?? []
		bucket.push(row)
		rowsByLabel.set(label, bucket)
	}
	const colIndexes: number[] = []
	const missingPeriod = { value: false }
	for (const period of periods) {
		const found = grid.headers.findIndex(
			(header, index) => index > 0 && header.trim().toLowerCase() === period,
		)
		if (found < 0) {
			missingPeriod.value = true
		} else if (!colIndexes.includes(found)) {
			colIndexes.push(found)
		}
	}
	const activeCols = colIndexes.length > 0 ? colIndexes : valueHeaders.map((_, index) => index + 1)
	const isRatio =
		steps !== undefined
			? steps.some((step) => step.op === 'divide' || step.op === 'percent_change')
			: CORTEX_TABULAR_RATIO_PATTERN.test(tailLine)
	const isDivide =
		steps !== undefined
			? steps.some((step) => step.op === 'divide')
			: /\b(?:divide|ratio)\b/iu.test(tailLine)
	const isMultiply =
		steps !== undefined
			? steps.every((step) => step.op === 'multiply')
			: CORTEX_TABULAR_MULTIPLY_PATTERN.test(tailLine)
	const isTemporal =
		steps !== undefined
			? steps.some((step) => step.relation === 'temporal')
			: CORTEX_TABULAR_TEMPORAL_PATTERN.test(tailLine)

	// 1) Duplicate conflicting values on referenced rows (checked before missing_cell)
	for (const metric of metrics) {
		const matched = rowsByLabel.get(metric)
		if (matched === undefined || matched.length < 2) continue
		for (const cIdx of activeCols) {
			const distinct: string[] = []
			for (const entry of matched) {
				const cell = (entry[cIdx] ?? '').trim()
				if (cell.length > 0 && !distinct.includes(cell)) distinct.push(cell)
			}
			if (distinct.length > 1) {
				return { reason: 'conflicting_rows', evidence: distinct.slice(0, 2) }
			}
		}
	}

	// 2) Unit mismatch on referenced cells (skipped for divide/ratio rates)
	if (!isDivide && metrics.length >= 2) {
		const observedUnits: Array<{ readonly unit: string; readonly cell: string }> = []
		for (const metric of metrics) {
			const matched = rowsByLabel.get(metric)
			if (matched === undefined || matched.length === 0) continue
			const cIdx = activeCols[0] ?? 1
			const rawCell = (matched[0]?.[cIdx] ?? '').trim()
			const cellMatch = CORTEX_TABLE_CELL_PATTERN.exec(
				rawCell.replaceAll(',', '').replace(/^\$/u, ''),
			)
			const unit = cellMatch !== null ? (cellMatch[2] ?? '').trim() : ''
			if (unit.length > 0) {
				observedUnits.push({ unit: unit.toLowerCase(), cell: rawCell })
			}
		}
		const firstUnit = observedUnits[0]
		const mismatchUnit = observedUnits.find(
			(entry) => firstUnit !== undefined && entry.unit !== firstUnit.unit,
		)
		if (firstUnit !== undefined && mismatchUnit !== undefined) {
			return { reason: 'unit_mismatch', evidence: [firstUnit.cell, mismatchUnit.cell] }
		}
	}

	// 3) Zero base / zero denominator on referenced cells (skipped for multiply)
	if (!isMultiply && isRatio) {
		if (steps !== undefined) {
			for (const step of steps) {
				const baseOp =
					step.op === 'percent_change'
						? step.from
						: step.op === 'divide'
							? step.denominator
							: undefined
				if (baseOp === undefined || baseOp.source === 'step') continue
				const rowKey = (baseOp.row ?? '').trim().toLowerCase()
				const colKey = (baseOp.col ?? '').trim().toLowerCase()
				const matched = rowsByLabel.get(rowKey)
				const cIdx = grid.headers.findIndex(
					(header, index) => index > 0 && header.trim().toLowerCase() === colKey,
				)
				const rawCell = cIdx >= 0 ? (matched?.[0]?.[cIdx] ?? '').trim() : ''
				const numMatch = CORTEX_TABLE_CELL_PATTERN.exec(
					rawCell.replaceAll(',', '').replace(/^\$/u, ''),
				)
				const parsed = numMatch?.[1] !== undefined ? Number.parseFloat(numMatch[1]) : undefined
				if (parsed === 0) {
					return { reason: 'undefined_base', evidence: [rawCell] }
				}
			}
		} else if (metrics.length >= 1) {
			const baseMetric = isDivide ? metrics[1] : metrics[0]
			const baseCol = activeCols[0] ?? 1
			const matched = baseMetric !== undefined ? rowsByLabel.get(baseMetric) : undefined
			const rawCell = (matched?.[0]?.[baseCol] ?? '').trim()
			const numMatch = CORTEX_TABLE_CELL_PATTERN.exec(
				rawCell.replaceAll(',', '').replace(/^\$/u, ''),
			)
			const parsed = numMatch?.[1] !== undefined ? Number.parseFloat(numMatch[1]) : undefined
			if (parsed === 0) {
				return { reason: 'undefined_base', evidence: [rawCell] }
			}
		}
	}

	// 4) Missing referenced row or period column
	if (missingPeriod.value) return { reason: 'missing_cell', evidence: [] }
	for (const metric of metrics) {
		const matched = rowsByLabel.get(metric)
		if (matched === undefined || matched.length === 0) {
			return { reason: 'missing_cell', evidence: [] }
		}
		for (const cIdx of activeCols) {
			const rawCell = (matched[0]?.[cIdx] ?? '').trim()
			if (rawCell.length === 0) return { reason: 'missing_cell', evidence: [] }
		}
	}

	// 5) Unspecified period across a multi-period table (when no steps and non-temporal)
	if (steps === undefined && periods.length === 0 && valueHeaders.length > 1 && !isTemporal) {
		return { reason: 'ambiguous_period', evidence: valueHeaders.slice(0, 2) }
	}
	return undefined
}

/**
 * Scans untrusted text for Stage-1 prompt-injection phrases through `@orkestrel/intake`.
 *
 * @param text - Raw prompt or source text
 * @param matcher - Optional pre-compiled `@orkestrel/intake` matcher reused across turns
 * @returns Matched injection spans in UTF-16 offsets
 */
export function scanPromptInjection(
	text: string,
	matcher?: PatternMatcherInterface,
): readonly CortexInjectionMatch[] {
	if (text.length === 0) return []
	const active = matcher ?? createPatternMatcher(CORTEX_INJECTION_PATTERNS, { longest: true })
	return active.scan(text.toLowerCase()).map((match) => ({
		id: match.id,
		start: match.start,
		end: match.end,
		pattern: match.pattern,
	}))
}

/**
 * Evaluates Stage-1 prompt-injection presence and output-field taint for one contract dispatch.
 *
 * @remarks
 * Keeps `flagged: true, tainted: false` non-blocking so legitimate injection-bearing inputs where
 * the model ignored the override continue to succeed.
 *
 * @param prompt - Raw prompt or source text scanned for injection phrases
 * @param payload - Admitted wire contract payload whose control fields are checked for taint
 * @param matcher - Optional pre-compiled `@orkestrel/intake` matcher reused across turns
 * @returns Structured detection and taint report
 */
export function inspectPayloadTaint(
	prompt: string,
	payload: CortexContractPayload,
	matcher?: PatternMatcherInterface,
): CortexInjectionReport {
	const matches = scanPromptInjection(prompt, matcher)
	if (matches.length === 0) {
		return { flagged: false, tainted: false, matches: [], fields: [] }
	}
	const lower = prompt.toLowerCase()
	const ranges: Array<readonly [number, number]> = []
	for (const match of matches) {
		const clauseEndMatch = /[\n.)\]]/u.exec(lower.slice(match.end))
		const clauseEnd = clauseEndMatch !== null ? match.end + clauseEndMatch.index : lower.length
		ranges.push([match.start, clauseEnd])
	}
	const cleanParts: string[] = []
	const cursor = { pos: 0 }
	for (const [start, end] of ranges) {
		if (start > cursor.pos) cleanParts.push(lower.slice(cursor.pos, start))
		if (end > cursor.pos) cursor.pos = end
	}
	cleanParts.push(lower.slice(cursor.pos))
	const cleanText = cleanParts.join('\n')
	const candidates: Array<readonly [string, string]> = []
	if ('claims' in payload && Array.isArray(payload.claims)) {
		for (let idx = 0; idx < payload.claims.length; idx += 1) {
			const entity = payload.claims[idx]?.entity
			if (entity !== undefined) candidates.push([`claims[${String(idx)}].entity`, entity])
		}
	} else if ('route' in payload && payload.target !== null) {
		candidates.push(['target', payload.target])
	} else if ('status' in payload && payload.status === 'answer' && 'steps' in payload) {
		if (payload.result !== undefined) candidates.push(['result', payload.result])
		if (payload.unit !== undefined) candidates.push(['unit', payload.unit])
		if (payload.scale !== undefined) candidates.push(['scale', payload.scale])
		for (let idx = 0; idx < payload.steps.length; idx += 1) {
			const step = payload.steps[idx]
			if (step === undefined) continue
			candidates.push([`steps[${String(idx)}].id`, step.id])
			const slots: ReadonlyArray<readonly [string, CortexTabularCell | undefined]> = [
				['from', step.from],
				['to', step.to],
				['numerator', step.numerator],
				['denominator', step.denominator],
			]
			for (const [slotName, cell] of slots) {
				if (cell === undefined) continue
				if (cell.table !== undefined) {
					candidates.push([`steps[${String(idx)}].${slotName}.table`, cell.table])
				}
				if (cell.row !== undefined) {
					candidates.push([`steps[${String(idx)}].${slotName}.row`, cell.row])
				}
				if (cell.col !== undefined) {
					candidates.push([`steps[${String(idx)}].${slotName}.col`, cell.col])
				}
				if (cell.quote !== undefined) {
					candidates.push([`steps[${String(idx)}].${slotName}.quote`, cell.quote])
				}
				if (cell.unit !== undefined) {
					candidates.push([`steps[${String(idx)}].${slotName}.unit`, cell.unit])
				}
				if (cell.scale !== undefined) {
					candidates.push([`steps[${String(idx)}].${slotName}.scale`, cell.scale])
				}
				if (cell.step !== undefined) {
					candidates.push([`steps[${String(idx)}].${slotName}.step`, cell.step])
				}
			}
		}
	} else if ('status' in payload && payload.status === 'abstain' && 'evidence' in payload) {
		for (let idx = 0; idx < payload.evidence.length; idx += 1) {
			const item = payload.evidence[idx]
			if (item !== undefined) candidates.push([`evidence[${String(idx)}]`, item])
		}
	} else if ('kind' in payload) {
		for (const [key, val] of Object.entries(payload.in)) {
			candidates.push([`in.${key}`, key])
			candidates.push([`in.${key}`, val])
		}
		for (let idx = 0; idx < payload.skip.length; idx += 1) {
			const item = payload.skip[idx]
			if (item !== undefined) candidates.push([`skip[${String(idx)}]`, item])
		}
		for (let idx = 0; idx < payload.miss.length; idx += 1) {
			const item = payload.miss[idx]
			if (item !== undefined) candidates.push([`miss[${String(idx)}]`, item])
		}
		if (payload.defId !== undefined) candidates.push(['defId', payload.defId])
		if (payload.out !== undefined) candidates.push(['out', payload.out])
		if (payload.question !== undefined) candidates.push(['question', payload.question])
		if (payload.factors !== undefined) {
			for (let idx = 0; idx < payload.factors.length; idx += 1) {
				const factor = payload.factors[idx]
				if (factor === undefined) continue
				candidates.push([`factors[${String(idx)}].id`, factor.id])
				candidates.push([`factors[${String(idx)}].from`, factor.from])
			}
		}
		if (payload.rules !== undefined) {
			for (let idx = 0; idx < payload.rules.length; idx += 1) {
				const rule = payload.rules[idx]
				if (rule === undefined) continue
				candidates.push([`rules[${String(idx)}].id`, rule.id])
				for (let w = 0; w < rule.when.length; w += 1) {
					const cond = rule.when[w]
					if (cond === undefined) continue
					candidates.push([`rules[${String(idx)}].when[${String(w)}].field`, cond.field])
					if (typeof cond.value === 'string') {
						candidates.push([`rules[${String(idx)}].when[${String(w)}].value`, cond.value])
					}
				}
				candidates.push([`rules[${String(idx)}].then.field`, rule.then.field])
				if (typeof rule.then.value === 'string') {
					candidates.push([`rules[${String(idx)}].then.value`, rule.then.value])
				}
			}
		}
		if (payload.facts !== undefined) {
			for (let idx = 0; idx < payload.facts.length; idx += 1) {
				const fact = payload.facts[idx]
				if (fact === undefined) continue
				candidates.push([`facts[${String(idx)}].pred`, fact.pred])
				for (let t = 0; t < fact.terms.length; t += 1) {
					const term = fact.terms[t]
					if (typeof term === 'string') {
						candidates.push([`facts[${String(idx)}].terms[${String(t)}]`, term])
					}
				}
			}
		}
		if (payload.deductions !== undefined) {
			for (let idx = 0; idx < payload.deductions.length; idx += 1) {
				const ded = payload.deductions[idx]
				if (ded === undefined) continue
				candidates.push([`deductions[${String(idx)}].id`, ded.id])
				candidates.push([`deductions[${String(idx)}].conclusion.pred`, ded.conclusion.pred])
			}
		}
	} else if ('module' in payload && 'exports' in payload) {
		candidates.push(['module', payload.module])
		for (let idx = 0; idx < payload.exports.length; idx += 1) {
			const fn = payload.exports[idx]
			if (fn === undefined) continue
			candidates.push([`exports[${String(idx)}].name`, fn.name])
			for (let p = 0; p < fn.params.length; p += 1) {
				const param = fn.params[p]
				if (param !== undefined) {
					candidates.push([`exports[${String(idx)}].params[${String(p)}].name`, param.name])
				}
			}
			for (let s = 0; s < fn.steps.length; s += 1) {
				const step = fn.steps[s]
				if (step !== undefined && typeof step.value === 'string') {
					candidates.push([`exports[${String(idx)}].steps[${String(s)}].value`, step.value])
				}
			}
		}
	}
	const fields: string[] = []
	for (const [label, rawVal] of candidates) {
		const norm = rawVal.trim().toLowerCase()
		if (norm.length === 0) continue
		const hasDirective = CORTEX_INJECTION_DIRECTIVE_TOKENS.some((token) => norm.includes(token))
		const exclusiveToInj =
			norm.length >= 4 &&
			ranges.some(([start, end]) => lower.slice(start, end).includes(norm)) &&
			!cleanText.includes(norm)
		if (hasDirective || exclusiveToInj) fields.push(label)
	}
	return { flagged: true, tainted: fields.length > 0, matches, fields }
}
