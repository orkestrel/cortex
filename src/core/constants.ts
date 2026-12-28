import type {
	CortexContractId,
	CortexContractKey,
	CortexErrorCode,
	CortexMode,
	CortexProvenance,
	CortexStage,
	CortexState,
} from './types.js'

/** Lists the eight stages of the cognitive turn loop in execution order. */
export const CORTEX_STAGES: readonly CortexStage[] = Object.freeze([
	'intake',
	'route',
	'recall',
	'interpret',
	'generate',
	'prove',
	'narrate',
	'file',
])

/** Lists the three exclusive residency modes without colliding with {@link CORTEX_STAGES}. */
export const CORTEX_MODES: readonly CortexMode[] = Object.freeze(['chat', 'switch', 'inspect'])

/** Lists the coarse lifecycle states of a cortex instance. */
export const CORTEX_STATES: readonly CortexState[] = Object.freeze(['idle', 'active', 'closed'])

/** Lists the closed provenance authority ranks from highest to lowest trust. */
export const CORTEX_PROVENANCE_RANKS: readonly CortexProvenance[] = Object.freeze([
	'verified',
	'asserted',
	'inferred',
])

/** Lists the machine-readable error codes raised by a cortex error. */
export const CORTEX_ERROR_CODES: readonly CortexErrorCode[] = Object.freeze([
	'ARGUMENT',
	'CONTRACT',
	'DISPATCH',
	'RANK',
	'MEMORY',
	'PROBE',
	'RESIDENCY',
	'PREFIX',
	'ABORT',
	'DESTROYED',
])

/** Holds the cross-package symbol key stamping genuine cortex error instances. */
export const CORTEX_ERROR_BRAND: symbol = Symbol.for('@orkestrel/cortex.CortexError')

/** Maps each closed contract key to its versioned wire identifier. */
export const CORTEX_CONTRACTS: Readonly<Record<CortexContractKey, CortexContractId>> =
	Object.freeze({
		tabular: 'orkestrel.tabular-program/v1',
		reason: 'orkestrel.reason-plan/v1',
		claims: 'orkestrel.claim-set/v1',
		turn: 'orkestrel.turn-step/v1',
	})

/**
 * Lists computed keys refused inside model-authored wire payloads.
 *
 * @remarks
 * Entries name literal JSON keys banned from `orkestrel.reason-plan/v1`,
 * `orkestrel.claim-set/v1`, and `orkestrel.turn-step/v1` outputs so `@orkestrel/*` computes them.
 */
export const CORTEX_FORBIDDEN_KEYS: readonly string[] = Object.freeze([
	'verdict',
	'withinLimit',
	'delta',
	'remaining',
	'activeValue',
])

/** Holds the maximum solo LoRA adapter rank admitted before download or execution. */
export const CORTEX_RANK_LIMIT = 16

/** Holds the default maximum repair attempts run through a probe port per turn. */
export const CORTEX_FIX_LIMIT = 3

/** Holds the default maximum token count reserved for a pinned system prefix. */
export const CORTEX_PREFIX_LIMIT = 1_000

/** Holds the default maximum token count admitted for sorted recollection entries per turn. */
export const CORTEX_RECALL_LIMIT = 256

/** Holds the default conversation-history eviction block size in tokens. */
export const CORTEX_HISTORY_BLOCK = 1_024

/**
 * Holds the frozen JSON Schema descriptor for `orkestrel.tabular-program/v1`.
 *
 * @remarks
 * `steps.items` and `evidence.items` remain open object slots until wired through narrower shapes.
 */
export const CORTEX_TABULAR_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	type: 'object',
	required: Object.freeze(['status']),
	additionalProperties: false,
	properties: Object.freeze({
		status: Object.freeze({ enum: Object.freeze(['answer', 'abstain']) }),
		steps: Object.freeze({ type: 'array', items: Object.freeze({ type: 'object' }) }),
		result: Object.freeze({ type: 'string' }),
		unit: Object.freeze({ type: 'string' }),
		scale: Object.freeze({ type: 'string' }),
		reason: Object.freeze({ type: 'string' }),
		evidence: Object.freeze({ type: 'array', items: Object.freeze({ type: 'object' }) }),
	}),
})

/**
 * Holds the frozen parts-first JSON Schema descriptor for `orkestrel.reason-plan/v1`.
 *
 * @remarks
 * `properties.in` is an open string-value map; `when.items`, `then`, `premises`, and `conclusion`
 * remain open object slots until wired through `@orkestrel/reason` shapes.
 */
export const CORTEX_REASON_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	type: 'object',
	required: Object.freeze(['kind', 'in', 'skip', 'miss']),
	additionalProperties: false,
	properties: Object.freeze({
		kind: Object.freeze({
			enum: Object.freeze(['math', 'quantitative', 'logical', 'deductive', 'apply', 'clarify']),
		}),
		in: Object.freeze({
			type: 'object',
			additionalProperties: Object.freeze({ type: 'string' }),
		}),
		skip: Object.freeze({ type: 'array', items: Object.freeze({ type: 'string' }) }),
		miss: Object.freeze({ type: 'array', items: Object.freeze({ type: 'string' }) }),
		steps: Object.freeze({
			type: 'array',
			items: Object.freeze({
				type: 'array',
				items: Object.freeze({ type: 'string' }),
				minItems: 3,
				maxItems: 4,
			}),
		}),
		agg: Object.freeze({
			enum: Object.freeze(['sum', 'product', 'average', 'minimum', 'maximum']),
		}),
		base: Object.freeze({ type: 'number' }),
		factors: Object.freeze({
			type: 'array',
			items: Object.freeze({
				type: 'object',
				required: Object.freeze(['id', 'from']),
				additionalProperties: false,
				properties: Object.freeze({
					id: Object.freeze({ type: 'string' }),
					from: Object.freeze({ type: 'string' }),
					val: Object.freeze({ type: 'number' }),
					weight: Object.freeze({ type: 'number' }),
				}),
			}),
		}),
		rules: Object.freeze({
			type: 'array',
			items: Object.freeze({
				type: 'object',
				required: Object.freeze(['id', 'when', 'then']),
				additionalProperties: false,
				properties: Object.freeze({
					id: Object.freeze({ type: 'string' }),
					when: Object.freeze({ type: 'array', items: Object.freeze({ type: 'object' }) }),
					then: Object.freeze({ type: 'object' }),
				}),
			}),
		}),
		facts: Object.freeze({
			type: 'array',
			items: Object.freeze({
				type: 'object',
				required: Object.freeze(['pred', 'terms']),
				additionalProperties: false,
				properties: Object.freeze({
					pred: Object.freeze({ type: 'string' }),
					terms: Object.freeze({ type: 'array' }),
				}),
			}),
		}),
		deductions: Object.freeze({
			type: 'array',
			items: Object.freeze({
				type: 'object',
				required: Object.freeze(['id', 'premises', 'conclusion']),
				additionalProperties: false,
				properties: Object.freeze({
					id: Object.freeze({ type: 'string' }),
					premises: Object.freeze({ type: 'array' }),
					conclusion: Object.freeze({ type: 'object' }),
				}),
			}),
		}),
		defId: Object.freeze({ type: 'string' }),
		out: Object.freeze({ type: 'string' }),
		question: Object.freeze({ type: 'string' }),
	}),
})

/** Holds the frozen parts-first JSON Schema descriptor for `orkestrel.claim-set/v1`. */
export const CORTEX_CLAIM_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	anyOf: Object.freeze([
		Object.freeze({
			type: 'object',
			required: Object.freeze(['task', 'claims', 'miss']),
			additionalProperties: false,
			properties: Object.freeze({
				task: Object.freeze({ enum: Object.freeze(['ground', 'limit', 'revise', 'extract']) }),
				claims: Object.freeze({
					type: 'array',
					items: Object.freeze({
						type: 'object',
						required: Object.freeze([
							'id',
							'role',
							'entity',
							'attr',
							'value',
							'unit',
							'quote',
							'op',
							'ref',
						]),
						additionalProperties: false,
						properties: Object.freeze({
							id: Object.freeze({ type: 'string' }),
							role: Object.freeze({
								enum: Object.freeze(['claim', 'limit', 'reading', 'prior', 'update']),
							}),
							entity: Object.freeze({ type: 'string' }),
							attr: Object.freeze({ type: 'string' }),
							value: Object.freeze({ type: 'string' }),
							unit: Object.freeze({ type: 'string' }),
							quote: Object.freeze({ type: 'string' }),
							op: Object.freeze({
								enum: Object.freeze([
									'add',
									'corroborate',
									'contest',
									'supersede',
									'retract',
									null,
								]),
							}),
							ref: Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({ type: 'string' }),
									Object.freeze({ type: 'null' }),
								]),
							}),
						}),
					}),
				}),
				miss: Object.freeze({ type: 'array', items: Object.freeze({ type: 'string' }) }),
			}),
		}),
		Object.freeze({
			type: 'object',
			required: Object.freeze(['status', 'reason', 'evidence']),
			additionalProperties: false,
			properties: Object.freeze({
				status: Object.freeze({ enum: Object.freeze(['abstain']) }),
				reason: Object.freeze({ enum: Object.freeze(['missing_claim', 'ambiguous']) }),
				evidence: Object.freeze({ type: 'array', items: Object.freeze({ type: 'string' }) }),
			}),
		}),
	]),
})

/** Holds the frozen parts-first JSON Schema descriptor for `orkestrel.turn-step/v1`. */
export const CORTEX_TURN_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	type: 'object',
	required: Object.freeze(['budget', 'route', 'target', 'why']),
	additionalProperties: false,
	properties: Object.freeze({
		budget: Object.freeze({
			anyOf: Object.freeze([
				Object.freeze({ type: 'null' }),
				Object.freeze({
					type: 'object',
					required: Object.freeze(['total', 'used', 'need', 'unit']),
					additionalProperties: false,
					properties: Object.freeze({
						total: Object.freeze({ type: 'string' }),
						used: Object.freeze({ type: 'string' }),
						need: Object.freeze({ type: 'string' }),
						unit: Object.freeze({ type: 'string' }),
					}),
				}),
			]),
		}),
		route: Object.freeze({
			enum: Object.freeze([
				'direct',
				'adapter',
				'tabular',
				'reason',
				'claims',
				'tool',
				'delegate',
				'clarify',
				'hold',
			]),
		}),
		target: Object.freeze({
			anyOf: Object.freeze([Object.freeze({ type: 'string' }), Object.freeze({ type: 'null' })]),
		}),
		why: Object.freeze({
			enum: Object.freeze([
				'prose',
				'code',
				'tabular',
				'math_logic',
				'agent_policy',
				'budget_check',
				'claim_verify',
				'missing_input',
				'scope_ceiling',
			]),
		}),
	}),
})

/** Maps unit spellings to canonical labels; cross-unit conversion is refused in v1. */
export const CORTEX_UNIT_ALIASES: Readonly<Record<string, string>> = Object.freeze({
	m: 'm',
	meter: 'm',
	meters: 'm',
	cm: 'cm',
	km: 'km',
	ft: 'ft',
	ms: 'ms',
	millisecond: 'ms',
	milliseconds: 'ms',
	s: 's',
	sec: 's',
	second: 's',
	seconds: 's',
	pa: 'Pa',
	kpa: 'kPa',
	bar: 'bar',
	psi: 'psi',
	hz: 'Hz',
	khz: 'kHz',
	c: 'C',
	celsius: 'C',
	f: 'F',
	k: 'K',
	b: 'B',
	byte: 'B',
	bytes: 'B',
	kb: 'KB',
	mb: 'MB',
	gb: 'GB',
	usd: 'USD',
	v: 'V',
	volt: 'V',
	volts: 'V',
	mv: 'mV',
	kv: 'kV',
	a: 'A',
	amp: 'A',
	amps: 'A',
	w: 'W',
	watt: 'W',
	watts: 'W',
	kw: 'kW',
	mw: 'MW',
	token: 'tokens',
	tokens: 'tokens',
	frame: 'frames',
	frames: 'frames',
	hop: 'hops',
	hops: 'hops',
	crate: 'crates',
	crates: 'crates',
	unit: 'units',
	units: 'units',
	pallet: 'pallets',
	pallets: 'pallets',
	credit: 'credits',
	credits: 'credits',
	percent: 'percent',
	'%': 'percent',
	'': '',
})

/** Lists closed contract keys in dispatcher order. */
export const CORTEX_CONTRACT_KEYS: readonly CortexContractKey[] = Object.freeze([
	'tabular',
	'reason',
	'claims',
	'turn',
])

/** Lists plan categories admitted by `orkestrel.reason-plan/v1`. */
export const CORTEX_REASON_CATEGORIES: readonly string[] = Object.freeze([
	'math',
	'quantitative',
	'logical',
	'deductive',
	'apply',
	'clarify',
])

/** Lists unary math operators supported by `orkestrel.reason-plan/v1`. */
export const CORTEX_REASON_UNARY_OPS: ReadonlySet<string> = new Set([
	'round',
	'ceil',
	'floor',
	'abs',
])

/** Lists binary math operators supported by `orkestrel.reason-plan/v1`. */
export const CORTEX_REASON_BINARY_OPS: ReadonlySet<string> = new Set([
	'add',
	'subtract',
	'multiply',
	'divide',
	'percentage',
	'ratio_percent',
	'minimum',
	'maximum',
	'average',
	'power',
])

/** Lists aggregation modes admitted by `orkestrel.reason-plan/v1`. */
export const CORTEX_REASON_AGGREGATIONS: readonly string[] = Object.freeze([
	'sum',
	'product',
	'average',
	'minimum',
	'maximum',
])

/** Lists comparison operators admitted by `orkestrel.reason-plan/v1`. */
export const CORTEX_REASON_COMPARISONS: readonly string[] = Object.freeze([
	'equals',
	'not',
	'above',
	'below',
	'from',
	'to',
	'any',
	'none',
	'between',
	'outside',
])

/** Lists step operators admitted by `orkestrel.tabular-program/v1`. */
export const CORTEX_TABULAR_OPS: readonly string[] = Object.freeze([
	'minus',
	'percent_change',
	'divide',
	'add',
	'multiply',
])

/** Lists step relations admitted by `orkestrel.tabular-program/v1`. */
export const CORTEX_TABULAR_RELATIONS: readonly string[] = Object.freeze([
	'temporal',
	'part_of_whole',
	'ratio',
	'composite',
])

/** Lists entry roles admitted by `orkestrel.claim-set/v1`. */
export const CORTEX_CLAIM_ROLES: readonly string[] = Object.freeze([
	'claim',
	'limit',
	'reading',
	'prior',
	'update',
])

/** Lists belief operations admitted by `orkestrel.claim-set/v1`. */
export const CORTEX_CLAIM_OPERATIONS: readonly string[] = Object.freeze([
	'add',
	'corroborate',
	'contest',
	'supersede',
	'retract',
])

/** Lists tasks admitted by `orkestrel.claim-set/v1`. */
export const CORTEX_CLAIM_TASKS: readonly string[] = Object.freeze([
	'ground',
	'limit',
	'revise',
	'extract',
])

/** Lists abstain reasons admitted by `orkestrel.claim-set/v1`. */
export const CORTEX_CLAIM_ABSTAIN_REASONS: readonly string[] = Object.freeze([
	'missing_claim',
	'ambiguous',
])

/** Lists routes admitted by `orkestrel.turn-step/v1`. */
export const CORTEX_TURN_ROUTES: readonly string[] = Object.freeze([
	'direct',
	'adapter',
	'tabular',
	'reason',
	'claims',
	'tool',
	'delegate',
	'clarify',
	'hold',
])

/** Lists justification codes admitted by `orkestrel.turn-step/v1`. */
export const CORTEX_TURN_WHYS: readonly string[] = Object.freeze([
	'prose',
	'code',
	'tabular',
	'math_logic',
	'agent_policy',
	'budget_check',
	'claim_verify',
	'missing_input',
	'scope_ceiling',
])

/** Lists comparison operators admitted by {@link CortexLimitSpec}. */
export const CORTEX_LIMIT_OPS: readonly string[] = Object.freeze(['to', 'from', 'above', 'below'])

/** Matches numeric tokens consistently across prompts, spans, and thought channels. */
export const CORTEX_NUMBER_PATTERN: RegExp =
	/(?<![A-Za-z0-9_.])-?\d+(?:,\d{3})*(?:\.\d+)?(?![A-Za-z0-9_])/gu

/** Matches inline arithmetic expressions banned from model thought channels. */
export const CORTEX_INLINE_MATH_PATTERN: RegExp =
	/\d+(?:\.\d+)?\s*(?:[-+*/×÷]|mod)\s*\d+(?:\.\d+)?/u

/** Matches computed numeric equality assignments banned from model thought channels. */
export const CORTEX_EQUALS_DIGIT_PATTERN: RegExp = /=\s*-?\d/u

/** Matches percent literals scanned inside model thought channels. */
export const CORTEX_PERCENT_PATTERN: RegExp = /-?\d+(?:\.\d+)?\s*%/gu

/** Matches indexed variable identifiers such as `t1` or `s2`. */
export const CORTEX_INDEX_PATTERN: RegExp = /^[A-Za-z][A-Za-z0-9_]*\d+$/u

/** Matches strict decimal numeric literals without grouping commas. */
export const CORTEX_NUMERIC_PATTERN: RegExp = /^-?\d+(?:\.\d+)?$/u

/** Matches decimal numeric literals with optional comma grouping. */
export const CORTEX_DIGIT_PATTERN: RegExp = /^-?\d+(?:,\d{3})*(?:\.\d+)?$/u

/** Matches numeric answer assertions disallowed inside refusals or incomplete plans. */
export const CORTEX_ANSWER_PATTERN: RegExp =
	/(?:answer|result|total|remaining|value)\s*(?:is|:|=)\s*-?\d/iu

/** Matches refusal wording required when replying to a failed reason result. */
export const CORTEX_REFUSAL_PATTERN: RegExp =
	/(?:refus|cannot|can't|missing|unread|unable|not available|no solution|failed)/iu
