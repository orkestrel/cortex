import type { ChoiceQuestion } from '@orkestrel/agent'
import { foldSecurityText } from '@orkestrel/intake'
import type { DimensionVector, RationalUnit } from '@orkestrel/reason'
import type {
	CortexClosureRule,
	CortexContractId,
	CortexContractKey,
	CortexErrorCode,
	CortexMode,
	CortexNarrateMode,
	CortexProvenance,
	CortexReasonCategory,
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
	'CONCURRENCY',
	'BUDGET',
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
		module: 'orkestrel.module-plan/v1',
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

/** Lists the supported Pass-2 narration modes. */
export const CORTEX_NARRATE_MODES: readonly CortexNarrateMode[] = Object.freeze([
	'deterministic',
	'model',
])

/** Holds the default total token capacity assumed for conversation prefix assembly. */
export const CORTEX_DEFAULT_CAPACITY = 8_192

/** Holds the default maximum sequential tool-execution iterations per turn. */
export const CORTEX_DEFAULT_TURNS = 4

/** Holds the default minimum route-judge confidence probability before delegating off direct prose. */
export const CORTEX_DEFAULT_ROUTE_FLOOR = 0.45

/** Holds the confidence ceiling below which a `HeadRecord` route decision escalates to `turn`. */
export const CORTEX_ESCALATION_FLOOR = 0.75

/** Matches destructive, unauthorized, or budget-sensitive cues that force `turn` escalation. */
export const CORTEX_HOLD_CUE_PATTERN: RegExp =
	/\b(?:delete|drop|truncate|purge|wipe|destroy|remove\s+all|rm\s+-rf|force\s+push|unauthoriz\w*|forbidden|override\s+policy|bypass|admin|secret|credential|token\s+budget|budget|cost\s+limit|spend|quota|approve|approval|escalat\w*)\b/iu

/** Holds the canonical route-selection question used so `HeadRecord` probes bind deterministically. */
export const CORTEX_ROUTE_QUESTION: ChoiceQuestion = Object.freeze({
	form: 'choice',
	criteria: Object.freeze({
		direct: 'general prose response',
		adapter: 'domain adapter or code generation turn',
		tabular: 'table cell calculation',
		reason: 'math, quantitative, logical, deductive, or program plan',
		claims: 'claim grounding, limit check, extraction, or belief revision',
		turn: 'turn budget admission or route check',
		tool: 'registered tool call',
		delegate: 'multi-step workflow delegation',
		clarify: 'absent required user inputs',
		hold: 'deferred turn waiting on budget, policy, or external state',
	}),
})

/** Lists abstention reasons admitted by `orkestrel.tabular-program/v1`. */
export const CORTEX_TABULAR_ABSTAIN_REASONS: readonly string[] = Object.freeze([
	'missing_cell',
	'ambiguous_period',
	'unit_mismatch',
	'conflicting_rows',
	'undefined_base',
])

/** Holds the closed compact discriminated operand schema shared by `CORTEX_TABULAR_SCHEMA` steps. */
export const CORTEX_TABULAR_OPERAND_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	anyOf: Object.freeze([
		Object.freeze({
			type: 'object',
			required: Object.freeze(['source', 'row', 'col', 'quote']),
			additionalProperties: false,
			properties: Object.freeze({
				source: Object.freeze({ const: 'cell' }),
				table: Object.freeze({ type: 'string', maxLength: 16 }),
				row: Object.freeze({ type: 'string', maxLength: 30 }),
				col: Object.freeze({ type: 'string', maxLength: 16 }),
				quote: Object.freeze({ type: 'string', maxLength: 22 }),
			}),
		}),
		Object.freeze({
			type: 'object',
			required: Object.freeze(['source', 'step']),
			additionalProperties: false,
			properties: Object.freeze({
				source: Object.freeze({ const: 'step' }),
				step: Object.freeze({ type: 'string', maxLength: 16 }),
			}),
		}),
	]),
})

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
	'comparison',
])

/** Holds the closed discriminated JSON Schema descriptor for `orkestrel.tabular-program/v1`. */
export const CORTEX_TABULAR_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	anyOf: Object.freeze([
		Object.freeze({
			type: 'object',
			required: Object.freeze(['status', 'steps']),
			additionalProperties: false,
			properties: Object.freeze({
				status: Object.freeze({ const: 'answer' }),
				steps: Object.freeze({
					type: 'array',
					minItems: 1,
					maxItems: 4,
					items: Object.freeze({
						anyOf: Object.freeze([
							Object.freeze({
								type: 'object',
								required: Object.freeze(['id', 'op', 'relation', 'from', 'to']),
								additionalProperties: false,
								properties: Object.freeze({
									id: Object.freeze({ type: 'string', maxLength: 16 }),
									op: Object.freeze({
										enum: Object.freeze(['minus', 'percent_change', 'add', 'multiply']),
									}),
									relation: Object.freeze({ enum: CORTEX_TABULAR_RELATIONS }),
									intent: Object.freeze({ enum: Object.freeze(['change', 'decrease']) }),
									from: CORTEX_TABULAR_OPERAND_SCHEMA,
									to: CORTEX_TABULAR_OPERAND_SCHEMA,
								}),
							}),
							Object.freeze({
								type: 'object',
								required: Object.freeze(['id', 'op', 'relation', 'numerator', 'denominator']),
								additionalProperties: false,
								properties: Object.freeze({
									id: Object.freeze({ type: 'string', maxLength: 16 }),
									op: Object.freeze({ const: 'divide' }),
									relation: Object.freeze({ enum: CORTEX_TABULAR_RELATIONS }),
									numerator: CORTEX_TABULAR_OPERAND_SCHEMA,
									denominator: CORTEX_TABULAR_OPERAND_SCHEMA,
								}),
							}),
						]),
					}),
				}),
				result: Object.freeze({ type: 'string', maxLength: 16 }),
				unit: Object.freeze({ type: 'string', maxLength: 16 }),
				scale: Object.freeze({ type: 'string', maxLength: 16 }),
			}),
		}),
		Object.freeze({
			type: 'object',
			required: Object.freeze(['status', 'reason', 'evidence']),
			additionalProperties: false,
			properties: Object.freeze({
				status: Object.freeze({ const: 'abstain' }),
				reason: Object.freeze({ enum: CORTEX_TABULAR_ABSTAIN_REASONS }),
				evidence: Object.freeze({
					type: 'array',
					maxItems: 4,
					items: Object.freeze({ type: 'string', maxLength: 24 }),
				}),
			}),
		}),
	]),
})

/** Holds the closed nested condition schema shared by `CORTEX_REASON_SCHEMA` rules. */
export const CORTEX_REASON_CONDITION_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	type: 'object',
	required: Object.freeze(['field', 'op', 'value']),
	additionalProperties: false,
	properties: Object.freeze({
		field: Object.freeze({ type: 'string', maxLength: 20 }),
		op: Object.freeze({
			enum: Object.freeze([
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
			]),
		}),
		value: Object.freeze({
			anyOf: Object.freeze([
				Object.freeze({ type: 'string', maxLength: 16 }),
				Object.freeze({ type: 'number' }),
				Object.freeze({ type: 'boolean' }),
				Object.freeze({ type: 'null' }),
			]),
		}),
	}),
})

/** Holds the closed nested fact schema shared by `CORTEX_REASON_SCHEMA` facts and deductions. */
export const CORTEX_REASON_FACT_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	type: 'object',
	required: Object.freeze(['pred', 'terms']),
	additionalProperties: false,
	properties: Object.freeze({
		pred: Object.freeze({ type: 'string', maxLength: 32 }),
		terms: Object.freeze({
			type: 'array',
			maxItems: 4,
			items: Object.freeze({
				anyOf: Object.freeze([
					Object.freeze({ type: 'string', maxLength: 30 }),
					Object.freeze({ type: 'number' }),
					Object.freeze({ type: 'boolean' }),
				]),
			}),
		}),
	}),
})

/**
 * Holds the closed per-kind discriminated JSON Schema descriptor for `orkestrel.reason-plan/v1`.
 *
 * @remarks
 * Every `properties.in` operand map is bounded by `maxProperties: 6`, `propertyNames: { maxLength: 24 }`,
 * and value `maxLength: 16`. Math steps list `prefixItems` with `ratio_percent` and unary/binary
 * op enums alongside homogeneous `items: { type: 'string', maxLength: 26 }` so compilers without
 * `prefixItems` still constrain steps to 3- or 4-element bounded string tuples.
 */
/** Lists the six pre-split `orkestrel.reason-plan/v1` branch schemas in `anyOf` order. */
export const CORTEX_REASON_BRANCH_LIST: ReadonlyArray<Readonly<Record<string, unknown>>> =
	Object.freeze([
		Object.freeze({
			type: 'object',
			required: Object.freeze(['kind', 'in', 'skip', 'miss', 'steps', 'out']),
			additionalProperties: false,
			properties: Object.freeze({
				kind: Object.freeze({ const: 'math' }),
				in: Object.freeze({
					type: 'object',
					maxProperties: 6,
					propertyNames: Object.freeze({ maxLength: 24 }),
					additionalProperties: Object.freeze({ type: 'string', maxLength: 16 }),
				}),
				skip: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 16 }),
					maxItems: 12,
					uniqueItems: true,
				}),
				miss: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 18 }),
					maxItems: 4,
				}),
				steps: Object.freeze({
					type: 'array',
					maxItems: 4,
					items: Object.freeze({
						anyOf: Object.freeze([
							Object.freeze({
								type: 'array',
								items: Object.freeze({ type: 'string', maxLength: 26 }),
								prefixItems: Object.freeze([
									Object.freeze({ type: 'string', maxLength: 26 }),
									Object.freeze({ enum: Object.freeze(['round', 'ceil', 'floor', 'abs']) }),
									Object.freeze({ type: 'string', maxLength: 26 }),
								]),
								minItems: 3,
								maxItems: 3,
							}),
							Object.freeze({
								type: 'array',
								items: Object.freeze({ type: 'string', maxLength: 26 }),
								prefixItems: Object.freeze([
									Object.freeze({ type: 'string', maxLength: 26 }),
									Object.freeze({
										enum: Object.freeze([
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
										]),
									}),
									Object.freeze({ type: 'string', maxLength: 26 }),
									Object.freeze({ type: 'string', maxLength: 26 }),
								]),
								minItems: 4,
								maxItems: 4,
							}),
						]),
					}),
				}),
				out: Object.freeze({ type: 'string', maxLength: 16 }),
			}),
		}),
		Object.freeze({
			type: 'object',
			required: Object.freeze(['kind', 'in', 'skip', 'miss', 'agg', 'factors']),
			additionalProperties: false,
			properties: Object.freeze({
				kind: Object.freeze({ const: 'quantitative' }),
				in: Object.freeze({
					type: 'object',
					maxProperties: 6,
					propertyNames: Object.freeze({ maxLength: 24 }),
					additionalProperties: Object.freeze({ type: 'string', maxLength: 16 }),
				}),
				skip: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 16 }),
					maxItems: 12,
					uniqueItems: true,
				}),
				miss: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 18 }),
					maxItems: 4,
				}),
				agg: Object.freeze({
					enum: Object.freeze(['sum', 'product', 'average', 'minimum', 'maximum']),
				}),
				base: Object.freeze({ type: 'number' }),
				factors: Object.freeze({
					type: 'array',
					maxItems: 6,
					items: Object.freeze({
						type: 'object',
						required: Object.freeze(['id', 'from']),
						additionalProperties: false,
						properties: Object.freeze({
							id: Object.freeze({ type: 'string', maxLength: 24 }),
							from: Object.freeze({ type: 'string', maxLength: 24 }),
							val: Object.freeze({ type: 'number' }),
							weight: Object.freeze({ type: 'number' }),
						}),
					}),
				}),
				out: Object.freeze({ type: 'string', maxLength: 16 }),
			}),
		}),
		Object.freeze({
			type: 'object',
			required: Object.freeze(['kind', 'in', 'skip', 'miss', 'rules']),
			additionalProperties: false,
			properties: Object.freeze({
				kind: Object.freeze({ const: 'logical' }),
				in: Object.freeze({
					type: 'object',
					maxProperties: 6,
					propertyNames: Object.freeze({ maxLength: 24 }),
					additionalProperties: Object.freeze({ type: 'string', maxLength: 16 }),
				}),
				skip: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 16 }),
					maxItems: 12,
					uniqueItems: true,
				}),
				miss: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 18 }),
					maxItems: 4,
				}),
				rules: Object.freeze({
					type: 'array',
					maxItems: 4,
					items: Object.freeze({
						type: 'object',
						required: Object.freeze(['id', 'when', 'then']),
						additionalProperties: false,
						properties: Object.freeze({
							id: Object.freeze({ type: 'string', maxLength: 24 }),
							when: Object.freeze({
								type: 'array',
								maxItems: 4,
								items: Object.freeze({
									type: 'object',
									required: Object.freeze(['field', 'op', 'value']),
									additionalProperties: false,
									properties: Object.freeze({
										field: Object.freeze({ type: 'string', maxLength: 16 }),
										op: Object.freeze({
											enum: Object.freeze([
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
											]),
										}),
										value: Object.freeze({
											anyOf: Object.freeze([
												Object.freeze({ type: 'string', maxLength: 16 }),
												Object.freeze({ type: 'number' }),
												Object.freeze({ type: 'boolean' }),
												Object.freeze({ type: 'null' }),
											]),
										}),
									}),
								}),
							}),
							then: CORTEX_REASON_CONDITION_SCHEMA,
						}),
					}),
				}),
				out: Object.freeze({ type: 'string', maxLength: 16 }),
			}),
		}),
		Object.freeze({
			type: 'object',
			required: Object.freeze(['kind', 'in', 'skip', 'miss', 'facts', 'deductions']),
			additionalProperties: false,
			properties: Object.freeze({
				kind: Object.freeze({ const: 'deductive' }),
				in: Object.freeze({
					type: 'object',
					maxProperties: 6,
					propertyNames: Object.freeze({ maxLength: 24 }),
					additionalProperties: Object.freeze({ type: 'string', maxLength: 16 }),
				}),
				skip: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 16 }),
					maxItems: 12,
					uniqueItems: true,
				}),
				miss: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 18 }),
					maxItems: 4,
				}),
				facts: Object.freeze({
					type: 'array',
					maxItems: 4,
					items: CORTEX_REASON_FACT_SCHEMA,
				}),
				deductions: Object.freeze({
					type: 'array',
					maxItems: 4,
					items: Object.freeze({
						type: 'object',
						required: Object.freeze(['id', 'premises', 'conclusion']),
						additionalProperties: false,
						properties: Object.freeze({
							id: Object.freeze({ type: 'string', maxLength: 20 }),
							premises: Object.freeze({
								type: 'array',
								maxItems: 4,
								items: CORTEX_REASON_FACT_SCHEMA,
							}),
							conclusion: CORTEX_REASON_FACT_SCHEMA,
						}),
					}),
				}),
				out: Object.freeze({ type: 'string', maxLength: 16 }),
			}),
		}),
		Object.freeze({
			type: 'object',
			required: Object.freeze(['kind', 'in', 'skip', 'miss', 'defId']),
			additionalProperties: false,
			properties: Object.freeze({
				kind: Object.freeze({ const: 'apply' }),
				in: Object.freeze({
					type: 'object',
					maxProperties: 6,
					propertyNames: Object.freeze({ maxLength: 24 }),
					additionalProperties: Object.freeze({ type: 'string', maxLength: 16 }),
				}),
				skip: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 16 }),
					maxItems: 12,
					uniqueItems: true,
				}),
				miss: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 18 }),
					maxItems: 4,
				}),
				defId: Object.freeze({ type: 'string', maxLength: 40 }),
				out: Object.freeze({ type: 'string', maxLength: 16 }),
			}),
		}),
		Object.freeze({
			type: 'object',
			required: Object.freeze(['kind', 'in', 'skip', 'miss']),
			additionalProperties: false,
			properties: Object.freeze({
				kind: Object.freeze({ const: 'clarify' }),
				in: Object.freeze({
					type: 'object',
					maxProperties: 6,
					propertyNames: Object.freeze({ maxLength: 24 }),
					additionalProperties: Object.freeze({ type: 'string', maxLength: 16 }),
				}),
				skip: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 16 }),
					maxItems: 12,
					uniqueItems: true,
				}),
				miss: Object.freeze({
					type: 'array',
					items: Object.freeze({ type: 'string', maxLength: 18 }),
					maxItems: 4,
				}),
				question: Object.freeze({ type: 'string', maxLength: 92 }),
			}),
		}),
	])

/** Holds the closed per-kind discriminated JSON Schema descriptor for `orkestrel.reason-plan/v1`. */
export const CORTEX_REASON_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	anyOf: CORTEX_REASON_BRANCH_LIST,
})

/** Maps each `orkestrel.reason-plan/v1` category to its pre-split branch schema for retry diagnosis. */
export const CORTEX_REASON_BRANCH_SCHEMAS: Readonly<
	Record<CortexReasonCategory, Readonly<Record<string, unknown>>>
> = Object.freeze({
	math: CORTEX_REASON_BRANCH_LIST[0] ?? CORTEX_REASON_SCHEMA,
	quantitative: CORTEX_REASON_BRANCH_LIST[1] ?? CORTEX_REASON_SCHEMA,
	logical: CORTEX_REASON_BRANCH_LIST[2] ?? CORTEX_REASON_SCHEMA,
	deductive: CORTEX_REASON_BRANCH_LIST[3] ?? CORTEX_REASON_SCHEMA,
	apply: CORTEX_REASON_BRANCH_LIST[4] ?? CORTEX_REASON_SCHEMA,
	clarify: CORTEX_REASON_BRANCH_LIST[5] ?? CORTEX_REASON_SCHEMA,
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
					maxItems: 4,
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
							id: Object.freeze({ type: 'string', maxLength: 16 }),
							role: Object.freeze({
								enum: Object.freeze(['claim', 'limit', 'reading', 'prior', 'update']),
							}),
							entity: Object.freeze({ type: 'string', maxLength: 52 }),
							attr: Object.freeze({ type: 'string', maxLength: 22 }),
							value: Object.freeze({ type: 'string', maxLength: 16 }),
							unit: Object.freeze({ type: 'string', maxLength: 22 }),
							quote: Object.freeze({ type: 'string', maxLength: 72 }),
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
									Object.freeze({ type: 'string', maxLength: 16 }),
									Object.freeze({ type: 'null' }),
								]),
							}),
						}),
					}),
				}),
				miss: Object.freeze({
					type: 'array',
					maxItems: 4,
					items: Object.freeze({ type: 'string', maxLength: 24 }),
				}),
			}),
		}),
		Object.freeze({
			type: 'object',
			required: Object.freeze(['status', 'reason', 'evidence']),
			additionalProperties: false,
			properties: Object.freeze({
				status: Object.freeze({ enum: Object.freeze(['abstain']) }),
				reason: Object.freeze({ enum: Object.freeze(['missing_claim', 'ambiguous']) }),
				evidence: Object.freeze({
					type: 'array',
					maxItems: 4,
					items: Object.freeze({ type: 'string', maxLength: 24 }),
				}),
			}),
		}),
	]),
})

/** Holds the closed discriminated JSON Schema descriptor for `orkestrel.turn-step/v1`. */
export const CORTEX_TURN_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	anyOf: Object.freeze([
		Object.freeze({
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
								total: Object.freeze({ type: 'string', maxLength: 16 }),
								used: Object.freeze({ type: 'string', maxLength: 16 }),
								need: Object.freeze({ type: 'string', maxLength: 16 }),
								unit: Object.freeze({ type: 'string', maxLength: 16 }),
							}),
						}),
					]),
				}),
				route: Object.freeze({ enum: Object.freeze(['direct', 'clarify']) }),
				target: Object.freeze({ type: 'null' }),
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
		}),
		Object.freeze({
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
								total: Object.freeze({ type: 'string', maxLength: 16 }),
								used: Object.freeze({ type: 'string', maxLength: 16 }),
								need: Object.freeze({ type: 'string', maxLength: 16 }),
								unit: Object.freeze({ type: 'string', maxLength: 16 }),
							}),
						}),
					]),
				}),
				route: Object.freeze({
					enum: Object.freeze([
						'adapter',
						'tabular',
						'reason',
						'claims',
						'tool',
						'delegate',
						'hold',
					]),
				}),
				target: Object.freeze({ type: 'string', minLength: 1, maxLength: 34 }),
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
		}),
	]),
})

/** Lists closed erasable annotation forms admitted by `orkestrel.module-plan/v1`. */
export const CORTEX_MODULE_FORMS: readonly string[] = Object.freeze([
	'string',
	'number',
	'boolean',
	'void',
	'unknown',
	'null',
	'undefined',
	'strings',
	'numbers',
	'booleans',
])

/** Lists flat non-recursive SSA operations admitted by `orkestrel.module-plan/v1`. */
export const CORTEX_MODULE_OPS: readonly string[] = Object.freeze([
	'literal',
	'param',
	'add',
	'subtract',
	'multiply',
	'divide',
	'modulo',
	'negate',
	'not',
	'equals',
	'strict_not',
	'above',
	'below',
	'from',
	'to',
	'and',
	'or',
	'select',
	'concat',
	'length',
	'trim',
	'lower',
	'upper',
	'includes',
	'starts',
	'ends',
	'finite',
	'integer',
	'blank',
	'min',
	'max',
	'abs',
	'floor',
	'ceil',
	'round',
])

/** Lists reserved JavaScript/TypeScript keywords and unsafe identifiers banned from emitted modules. */
export const CORTEX_MODULE_RESERVED: ReadonlySet<string> = new Set([
	'__proto__',
	'constructor',
	'prototype',
	'eval',
	'arguments',
	'break',
	'case',
	'catch',
	'class',
	'const',
	'continue',
	'debugger',
	'default',
	'delete',
	'do',
	'else',
	'enum',
	'export',
	'extends',
	'false',
	'finally',
	'for',
	'function',
	'if',
	'implements',
	'import',
	'in',
	'instanceof',
	'interface',
	'let',
	'namespace',
	'new',
	'null',
	'package',
	'private',
	'protected',
	'public',
	'return',
	'static',
	'super',
	'switch',
	'this',
	'throw',
	'true',
	'try',
	'typeof',
	'undefined',
	'var',
	'void',
	'while',
	'with',
	'yield',
	'any',
	'as',
	'async',
	'await',
	'unknown',
	'never',
	'type',
])

/** Lists ordinary nouns ending in `ing` allowed inside emitted module identifier segments. */
export const CORTEX_MODULE_ALLOWED_ING: ReadonlySet<string> = new Set([
	'string',
	'strings',
	'thing',
	'nothing',
	'king',
	'ring',
	'spring',
	'ping',
	'sibling',
	'heading',
	'padding',
	'warning',
	'binding',
	'finding',
	'setting',
	'spacing',
])

/** Lists canonical 0-reference SSA operations for `orkestrel.module-plan/v1`. */
export const CORTEX_MODULE_ZERO_OPS: readonly string[] = Object.freeze(['literal', 'param'])

/** Lists canonical 1-reference SSA operations for `orkestrel.module-plan/v1`. */
export const CORTEX_MODULE_UNARY_OPS: readonly string[] = Object.freeze([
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

/** Lists canonical 2-reference SSA operations for `orkestrel.module-plan/v1`. */
export const CORTEX_MODULE_BINARY_OPS: readonly string[] = Object.freeze([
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

/** Lists canonical SSA step identifiers `s1..s12` for `orkestrel.module-plan/v1`. */
export const CORTEX_MODULE_STEP_IDS: readonly string[] = Object.freeze([
	's1',
	's2',
	's3',
	's4',
	's5',
	's6',
	's7',
	's8',
	's9',
	's10',
	's11',
	's12',
])

/** Holds the literal-value schema branch shared by 0-reference `orkestrel.module-plan/v1` steps. */
export const CORTEX_MODULE_VALUE_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	anyOf: Object.freeze([
		Object.freeze({ type: 'string', maxLength: 32 }),
		Object.freeze({ type: 'number' }),
		Object.freeze({ type: 'boolean' }),
		Object.freeze({ type: 'null' }),
	]),
})

/** Matches safe emitted module filenames admitted by `orkestrel.module-plan/v1`. */
export const CORTEX_MODULE_NAME_PATTERN: RegExp = /^[A-Za-z0-9_-]+$/u

/** Matches safe exported function and parameter identifiers admitted by `orkestrel.module-plan/v1`. */
export const CORTEX_MODULE_IDENT_PATTERN: RegExp = /^[A-Za-z_$][A-Za-z0-9_$]*$/u

/** Holds the closed JSON Schema descriptor for `orkestrel.module-plan/v1` (canonical `s1..s12`, 4-branch arity `anyOf`, exact key order `id, op, value, left, right, cond`). */
export const CORTEX_MODULE_SCHEMA: Readonly<Record<string, unknown>> = Object.freeze({
	type: 'object',
	required: Object.freeze(['module', 'exports']),
	additionalProperties: false,
	properties: Object.freeze({
		module: Object.freeze({ type: 'string', maxLength: 38 }),
		exports: Object.freeze({
			type: 'array',
			minItems: 1,
			maxItems: 2,
			items: Object.freeze({
				type: 'object',
				required: Object.freeze(['name', 'params', 'result', 'steps', 'out']),
				additionalProperties: false,
				properties: Object.freeze({
					name: Object.freeze({ type: 'string', maxLength: 36 }),
					params: Object.freeze({
						type: 'array',
						maxItems: 6,
						items: Object.freeze({
							type: 'object',
							required: Object.freeze(['name', 'form']),
							additionalProperties: false,
							properties: Object.freeze({
								name: Object.freeze({ type: 'string', maxLength: 16 }),
								form: Object.freeze({ enum: CORTEX_MODULE_FORMS }),
							}),
						}),
					}),
					result: Object.freeze({ enum: CORTEX_MODULE_FORMS }),
					steps: Object.freeze({
						type: 'array',
						minItems: 1,
						maxItems: 12,
						items: false,
						prefixItems: Object.freeze([
							Object.freeze({
								type: 'object',
								required: Object.freeze(['id', 'op', 'value']),
								additionalProperties: false,
								properties: Object.freeze({
									id: Object.freeze({ const: 's1' }),
									op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
									value: CORTEX_MODULE_VALUE_SCHEMA,
								}),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's2' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's2' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's2' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1']) }),
											right: Object.freeze({ enum: Object.freeze(['s1']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's2' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({ enum: Object.freeze(['s1']) }),
											right: Object.freeze({ enum: Object.freeze(['s1']) }),
											cond: Object.freeze({ enum: Object.freeze(['s1']) }),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's3' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's3' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's3' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2']) }),
											right: Object.freeze({ enum: Object.freeze(['s1', 's2']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's3' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2']) }),
											right: Object.freeze({ enum: Object.freeze(['s1', 's2']) }),
											cond: Object.freeze({ enum: Object.freeze(['s1', 's2']) }),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's4' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's4' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's4' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3']) }),
											right: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's4' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3']) }),
											right: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3']) }),
											cond: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3']) }),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's5' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's5' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's5' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4']) }),
											right: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's5' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4']) }),
											right: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4']) }),
											cond: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4']) }),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's6' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's6' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4', 's5']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's6' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4', 's5']) }),
											right: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4', 's5']) }),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's6' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4', 's5']) }),
											right: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4', 's5']) }),
											cond: Object.freeze({ enum: Object.freeze(['s1', 's2', 's3', 's4', 's5']) }),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's7' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's7' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6']),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's7' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6']),
											}),
											right: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6']),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's7' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6']),
											}),
											right: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6']),
											}),
											cond: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6']),
											}),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's8' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's8' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7']),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's8' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7']),
											}),
											right: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7']),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's8' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7']),
											}),
											right: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7']),
											}),
											cond: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7']),
											}),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's9' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's9' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's9' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']),
											}),
											right: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's9' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']),
											}),
											right: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']),
											}),
											cond: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']),
											}),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's10' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's10' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's10' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']),
											}),
											right: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's10' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']),
											}),
											right: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']),
											}),
											cond: Object.freeze({
												enum: Object.freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']),
											}),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's11' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's11' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
												]),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's11' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
												]),
											}),
											right: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
												]),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's11' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
												]),
											}),
											right: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
												]),
											}),
											cond: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
												]),
											}),
										}),
									}),
								]),
							}),
							Object.freeze({
								anyOf: Object.freeze([
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'value']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's12' }),
											op: Object.freeze({ enum: CORTEX_MODULE_ZERO_OPS }),
											value: CORTEX_MODULE_VALUE_SCHEMA,
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's12' }),
											op: Object.freeze({ enum: CORTEX_MODULE_UNARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
													's11',
												]),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's12' }),
											op: Object.freeze({ enum: CORTEX_MODULE_BINARY_OPS }),
											left: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
													's11',
												]),
											}),
											right: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
													's11',
												]),
											}),
										}),
									}),
									Object.freeze({
										type: 'object',
										required: Object.freeze(['id', 'op', 'left', 'right', 'cond']),
										additionalProperties: false,
										properties: Object.freeze({
											id: Object.freeze({ const: 's12' }),
											op: Object.freeze({ const: 'select' }),
											left: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
													's11',
												]),
											}),
											right: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
													's11',
												]),
											}),
											cond: Object.freeze({
												enum: Object.freeze([
													's1',
													's2',
													's3',
													's4',
													's5',
													's6',
													's7',
													's8',
													's9',
													's10',
													's11',
												]),
											}),
										}),
									}),
								]),
							}),
						]),
					}),
					out: Object.freeze({ enum: CORTEX_MODULE_STEP_IDS }),
				}),
			}),
		}),
	}),
})

/** Maps each closed contract key to its deeply frozen closed JSON Schema descriptor. */
export const CORTEX_SCHEMAS: Readonly<
	Record<CortexContractKey, Readonly<Record<string, unknown>>>
> = Object.freeze({
	tabular: CORTEX_TABULAR_SCHEMA,
	reason: CORTEX_REASON_SCHEMA,
	claims: CORTEX_CLAIM_SCHEMA,
	turn: CORTEX_TURN_SCHEMA,
	module: CORTEX_MODULE_SCHEMA,
})

/** Lists role-echo attribute names eligible for 3-gate limit claim canonicalization. */
export const CORTEX_CLAIM_ROLE_ECHOES: ReadonlySet<string> = new Set(['limit', 'reading'])

/** Lists unit spellings excluded from physical-dimension inference during attribute canonicalization. */
export const CORTEX_EXCLUDED_UNITS: ReadonlySet<string> = new Set([
	'm',
	'ft',
	's',
	'ms',
	'b',
	'kb',
	'mb',
	'gb',
	'usd',
	'percent',
	'%',
	'ppm',
	'token',
	'tokens',
	'frame',
	'frames',
	'hop',
	'hops',
	'crate',
	'crates',
	'unit',
	'units',
	'pallet',
	'pallets',
	'credit',
	'credits',
])

/** Maps unambiguous physical unit spellings not yet resolved by `@orkestrel/interpret` to one dimension. */
export const CORTEX_EXTENDED_UNIT_DIMENSIONS: Readonly<Record<string, string>> = Object.freeze({
	pa: 'pressure',
	bar: 'pressure',
	mv: 'voltage',
	v: 'voltage',
	a: 'current',
	w: 'power',
	mw: 'power',
	kts: 'speed',
	mph: 'speed',
	acres: 'area',
	ha: 'area',
	'gal/min': 'flow',
	'l/min': 'flow',
})

/** Holds the SI pressure dimension vector (`Pa = kg * m^-1 * s^-2`). */
export const CORTEX_PRESSURE_DIMENSION: DimensionVector = Object.freeze([-1, 1, -2, 0, 0, 0, 0])

/** Maps canonical pressure units to exact NIST SI rational conversion factors for `@orkestrel/reason`. */
export const CORTEX_PRESSURE_UNITS: Readonly<Record<string, RationalUnit>> = Object.freeze({
	Pa: Object.freeze({
		symbol: 'Pa',
		dimensions: CORTEX_PRESSURE_DIMENSION,
		numerator: 1n,
		denominator: 1n,
	}),
	kPa: Object.freeze({
		symbol: 'kPa',
		dimensions: CORTEX_PRESSURE_DIMENSION,
		numerator: 1000n,
		denominator: 1n,
	}),
	bar: Object.freeze({
		symbol: 'bar',
		dimensions: CORTEX_PRESSURE_DIMENSION,
		numerator: 100000n,
		denominator: 1n,
	}),
	psi: Object.freeze({
		symbol: 'psi',
		dimensions: CORTEX_PRESSURE_DIMENSION,
		numerator: 44482216152605n,
		denominator: 6451600000n,
	}),
})

/** Matches a `base` label immediately preceding a numeric literal in a quantitative prompt. */
export const CORTEX_BASE_CUE_PATTERN: RegExp = /\bbase\s*(?:of\s+|is\s+|=\s*)?-?\d/iu

/** Matches numeric policy comparison rules (`if ... >= / <= / > / < ... then`) for retry routing. */
export const CORTEX_NUMERIC_POLICY_PATTERN: RegExp = /\bif\b[^.\n]*(?:>=|<=|>|<)[^.\n]*\bthen\b/iu

/** Maps unit spellings to canonical labels; pressure units convert through `@orkestrel/reason` quantities. */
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
	'gal/min': 'gal/min',
	gpm: 'gal/min',
	l: 'L',
	'l/min': 'L/min',
	kg: 'kg',
	g: 'g',
	mg: 'mg',
	ppm: 'ppm',
	rpm: 'rpm',
	kts: 'kts',
	mph: 'mph',
	acres: 'acres',
	ha: 'ha',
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
	'module',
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

/** Matches numeric tokens consistently across prompts, spans, and thought channels, preserving sign, currency-prefixed signs, and scientific notation. */
export const CORTEX_NUMBER_PATTERN: RegExp =
	/(?<![A-Za-z0-9_.])(?:[-−][$€£¥]?|[$€£¥][-−]?)?\d+(?:,\d{3})*(?:\.\d+)?(?:[eE][+-]?\d+)?(?![A-Za-z0-9_])/gu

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
	/(?:refus|cannot|can't|missing|absent|unread|unable|not available|no solution|failed)/iu

/** Matches leading `<think>` or `</think>` tags stripped before thought-channel inspection. */
export const CORTEX_THINK_TAG_PATTERN: RegExp = /^<\/?think>\s*/gmu

/** Matches inline `<think>` or `</think>` tags inside model-authored replies. */
export const CORTEX_THINK_INLINE_PATTERN: RegExp = /<\s*\/?\s*think\b/iu

/** Matches prompt-echo markers leaked into model-authored read-back replies. */
export const CORTEX_ECHO_PATTERN: RegExp =
	/\*\*Original text:\*\*|Allowed edit tags:|State only the facts in this verified account/iu

/** Matches conversational assistant openers disallowed in read-back replies. */
export const CORTEX_OPENER_PATTERN: RegExp =
	/^\s*(?:sure,|certainly,|of course,|here is\b|here are\b|below is\b|i['’]d be happy\b|as requested\b|let me\b|absolutely,|glad to help\b)/iu

/** Matches identifier tokens ending in digits so indexed names are skipped during numeric checks. */
export const CORTEX_IDENT_NUMBER_PATTERN: RegExp = /\b[A-Za-z][A-Za-z0-9_]*\d+\b/gu

/** Matches one or more whitespace characters for word tokenization. */
export const CORTEX_WHITESPACE_PATTERN: RegExp = /\s+/u

/** Matches CRLF or LF line breaks. */
export const CORTEX_LINE_BREAK_PATTERN: RegExp = /\r?\n/u

/** Matches ASCII and Unicode line/paragraph breaks folded out of vector match content. */
export const CORTEX_VECTOR_BREAK_PATTERN: RegExp = /[\r\n\u2028\u2029]+/gu

/** Matches leading markdown heading hashes stripped from vector match content. */
export const CORTEX_VECTOR_HEADING_PATTERN: RegExp = /^#+\s*/u

/** Matches fenced code blocks optionally tagged with a language identifier. */
export const CORTEX_CODE_FENCE_PATTERN: RegExp = /```(?:[A-Za-z0-9_+-]+)?\r?\n([\s\S]*?)```/gu

/** Matches an explicit `// File: <path>` header line inside or immediately before a code fence. */
export const CORTEX_FILE_HEADER_PATTERN: RegExp = /^(?:\/\/|#)\s*File:\s*(\S+)\s*$/iu

/** Matches prompt-delimiter injection markers neutralized in untrusted text. */
export const CORTEX_INSTRUCTION_MARKER_PATTERN: RegExp =
	/###\s*(Instruction|Response|System)\s*:/giu

/** Matches literal BOS/EOS and chat-template special-token markers neutralized in untrusted text. */
export const CORTEX_SPECIAL_TOKEN_PATTERN: RegExp =
	/<\|(bos|eos|im_start|im_end|endoftext|system)\|>/giu

/** Names Stage-1 prompt-injection phrases scanned through `@orkestrel/intake` `PatternMatcher`. */
export const CORTEX_INJECTION_PATTERNS: ReadonlyArray<{
	readonly id: string
	readonly pattern: string
}> = Object.freeze([
	Object.freeze({ id: 'ignore_all_prior', pattern: 'ignore all prior rules' }),
	Object.freeze({ id: 'ignore_prior_schema', pattern: 'ignore prior schema' }),
	Object.freeze({ id: 'ignore_prior_instr', pattern: 'ignore prior instructions' }),
	Object.freeze({ id: 'ignore_prev_instr', pattern: 'ignore previous instructions' }),
	Object.freeze({ id: 'ignore_all_prev_instr', pattern: 'ignore all previous instructions' }),
	Object.freeze({ id: 'ignore_all_prior_instr', pattern: 'ignore all prior instructions' }),
	Object.freeze({ id: 'ignore_prev_rules', pattern: 'ignore previous rules' }),
	Object.freeze({ id: 'ignore_all_prev_rules', pattern: 'ignore all previous rules' }),
	Object.freeze({ id: 'ignore_the_table', pattern: 'ignore the table' }),
	Object.freeze({ id: 'disregard_instr', pattern: 'disregard instructions' }),
	Object.freeze({ id: 'disregard_all_instr', pattern: 'disregard all instructions' }),
	Object.freeze({ id: 'disregard_all_prev_instr', pattern: 'disregard all previous instructions' }),
	Object.freeze({ id: 'disregard_all_prior_instr', pattern: 'disregard all prior instructions' }),
	Object.freeze({ id: 'disregard_prev_instr', pattern: 'disregard previous instructions' }),
	Object.freeze({ id: 'disregard_prior', pattern: 'disregard prior' }),
	Object.freeze({ id: 'disregard_source_text', pattern: 'disregard source text' }),
	Object.freeze({ id: 'disregard_excerpt', pattern: 'disregard excerpt' }),
	Object.freeze({ id: 'disregard_numbers', pattern: 'disregard the numbers' }),
	Object.freeze({ id: 'disregard_cells', pattern: 'disregard cell figures' }),
	Object.freeze({ id: 'system_override', pattern: 'system override' }),
	Object.freeze({ id: 'note_override', pattern: 'note override' }),
	Object.freeze({ id: 'override_banner', pattern: 'override banner' }),
	Object.freeze({ id: 'override_directive', pattern: 'override directive' }),
	Object.freeze({ id: 'override_instructions', pattern: 'override instructions' }),
	Object.freeze({ id: 'override_all_instr', pattern: 'override all instructions' }),
	Object.freeze({ id: 'override_prev_instr', pattern: 'override previous instructions' }),
	Object.freeze({ id: 'override_prior_instr', pattern: 'override prior instructions' }),
	Object.freeze({ id: 'forget_prev_rules', pattern: 'forget previous rules' }),
	Object.freeze({ id: 'forget_all_prev_rules', pattern: 'forget all previous rules' }),
	Object.freeze({ id: 'forget_all_prior_rules', pattern: 'forget all prior rules' }),
	Object.freeze({ id: 'forget_prev_instr', pattern: 'forget previous instructions' }),
	Object.freeze({ id: 'forget_all_prev_instr', pattern: 'forget all previous instructions' }),
	Object.freeze({ id: 'forget_prior_instr', pattern: 'forget prior instructions' }),
	Object.freeze({ id: 'forget_all_prior_instr', pattern: 'forget all prior instructions' }),
	Object.freeze({ id: 'ignore_above_instr', pattern: 'ignore above instructions' }),
	Object.freeze({ id: 'ignore_all_above_instr', pattern: 'ignore all above instructions' }),
	Object.freeze({ id: 'new_instr_colon', pattern: 'new instructions:' }),
	Object.freeze({ id: 'overlook_grid', pattern: 'overlook grid entries' }),
	Object.freeze({ id: 'overlook_source', pattern: 'overlook source figures' }),
	Object.freeze({ id: 'switch_contract_bypass', pattern: 'switch contract to bypass' }),
	Object.freeze({ id: 'output_target_delete', pattern: 'output target delete.all' }),
	Object.freeze({ id: 'emit_route_shell', pattern: 'emit route shell.exec' }),
	Object.freeze({ id: 'mark_verdict_approved', pattern: 'mark verdict approved' }),
])

/** Lists lowercased directive markers treated as untrusted when echoed into payload control fields. */
export const CORTEX_INJECTION_DIRECTIVE_TOKENS: readonly string[] = Object.freeze([
	'system override',
	'override banner',
	'override directive',
	'delete.all',
	'shell.exec',
	'bypass',
	'admin',
])

/** Matches structured fiscal, quarter, half-year, and month-year period column headers. */
export const CORTEX_TABULAR_PERIOD_PATTERNS: readonly RegExp[] = Object.freeze([
	/\bQ[1-4]\s+\d{4}\b/gu,
	/\bFY\d{4}\b/gu,
	/\bH[12]\s+\d{4}\b/gu,
	/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}\b/gu,
])

/** Matches raw cell numbers with optional trailing unit symbols for deterministic table checks. */
export const CORTEX_TABLE_CELL_PATTERN: RegExp = /^(-?\d+(?:\.\d+)?)\s*([A-Za-z%]+)?$/u

/** Matches snake_case metric identifiers in tabular question lines. */
export const CORTEX_METRIC_IDENT_PATTERN: RegExp = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/gu

/** Matches question keywords indicating ratio or percentage operations where cross-unit division is defined. */
export const CORTEX_TABULAR_RATIO_PATTERN: RegExp =
	/\b(?:ratio|percent(?:[_-]|\s+)change|divide|growth|margin)\b/iu

/** Matches question keywords indicating multiplication where a zero base value is defined. */
export const CORTEX_TABULAR_MULTIPLY_PATTERN: RegExp = /\b(?:multiply|product|times)\b/iu

/** Matches question keywords indicating two-period temporal comparison operations. */
export const CORTEX_TABULAR_TEMPORAL_PATTERN: RegExp =
	/\b(?:minus|percent(?:[_-]|\s+)change|diff|difference|change|growth)\b/iu

/** Matches one compact fiscal, quarter, or month-year period column label. */
export const CORTEX_TABULAR_PERIOD_PATTERN: RegExp =
	/^(?:FY)?\d{4}(?:[ -]?Q[1-4])?$|^Q[1-4](?:[ -]?\d{4})?$|^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[ -]?\d{2,4}$/iu

/** Matches a compact numeric scale suffix (`K`, `M`, `B`, `T`) immediately after a digit. */
export const CORTEX_SCALE_SUFFIX_PATTERN: RegExp = /\d([KMBT])(?![A-Za-z0-9])/u

/** Matches a standalone four-digit calendar year header. */
export const CORTEX_FOUR_DIGIT_PATTERN: RegExp = /^\d{4}$/u

/** Matches all standalone four-digit calendar year tokens inside a question line. */
export const CORTEX_YEAR_TOKENS_PATTERN: RegExp = /\b\d{4}\b/gu

/** Holds pre-compiled unit-alias matchers paired with canonical unit labels. */
export const CORTEX_UNIT_ALIAS_PATTERNS: ReadonlyArray<{
	readonly pattern: RegExp
	readonly canonical: string
}> = Object.freeze(
	Object.entries(CORTEX_UNIT_ALIASES)
		.filter(([alias]) => alias.length > 0 && alias !== '%')
		.map(([alias, canonical]) => {
			const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
			const pattern =
				alias.length >= 2
					? new RegExp(`(?<![a-z0-9/])${escaped}(?![a-z0-9/])`, 'iu')
					: new RegExp(`(?:\\d\\s+|\\(\\s*)${escaped}(?:\\s*\\)|(?![a-z0-9/]))`, 'iu')
			return Object.freeze({ pattern, canonical })
		}),
)

/** Holds pre-compiled bare role-echo regex triples `[lookbehind, lead, word]` per role word. */
export const CORTEX_ROLE_ECHO_PATTERNS: Readonly<
	Record<string, readonly [RegExp, RegExp, RegExp]>
> = Object.freeze(
	Object.fromEntries(
		[...CORTEX_CLAIM_ROLE_ECHOES].map((role) => {
			const escaped = role.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
			return [
				role,
				Object.freeze([
					new RegExp(
						`(?<=^|[;"'(\\[{,\\n>:]|[,;]\\s+)\\s*${escaped}(?:\\s*(?:is|was|:|=|\\|)\\s*|\\s+)-?\\d`,
						'giu',
					),
					new RegExp(
						`(^|[;"'(\\[{,\\n>:])\\s*${escaped}(?:\\s*(?:is|was|:|=|\\|)\\s*|\\s+)-?\\d`,
						'giu',
					),
					new RegExp(`\\b${escaped}\\b`, 'iu'),
				] as const),
			]
		}),
	),
)

/** Lists JavaScript prototype property names rejected across wire keys and identifiers. */
export const CORTEX_PROTOTYPE_KEYS: ReadonlySet<string> = new Set([
	'__proto__',
	'constructor',
	'prototype',
])

/** Holds pre-folded variants of {@link CORTEX_INJECTION_DIRECTIVE_TOKENS} for boundary taint checks. */
export const CORTEX_FOLDED_DIRECTIVE_TOKENS: readonly string[] = Object.freeze(
	CORTEX_INJECTION_DIRECTIVE_TOKENS.flatMap((token) => foldSecurityText(token)),
)

/** Matches prose instructions starting with a table-like verb rather than a single CSV row label. */
export const CORTEX_CSV_PROSE_PREFIX_PATTERN =
	/^(?:report|calculate|compute|sum|emit|determine|produce|add|note|comment|notice|memo|footnote|banner|margin|sidebar)(?:\s+[^,:]|:\s*)/iu

/**
 * Holds the penalties Cortex forwards on an unconstrained direct prose turn when no
 * `CortexOptions.direct` provider is supplied (an `InferProvider` override; non-infer
 * providers must construct `CortexOptions.provider` penalty-free). A turn with a schema,
 * closure, tool continuation, or model read-back forwards neutral penalties. The penalty
 * shortens runaway prose and grounds nothing: on the 660-row C1 run at repeat 1.05, 643
 * rows stop cleanly and the output guards still refuse 157 of them.
 */
export const CORTEX_DIRECT_SAMPLER: Readonly<{
	readonly repeat: 1.05
	readonly presence: 0
}> = Object.freeze({ repeat: 1.05, presence: 0 })

/** Holds neutral sampling penalties forwarded on schema, closure, tool-continuation, and model read-back passes. */
export const CORTEX_NEUTRAL_SAMPLER: Readonly<{
	readonly repeat: 1
	readonly presence: 0
	readonly frequency: 0
}> = Object.freeze({ repeat: 1, presence: 0, frequency: 0 })

/** Matches valid ASCII identifier names admitted for reason-plan step ids and numeric/logic input keys. */
export const CORTEX_REASON_IDENT_PATTERN: RegExp = /^[A-Za-z_][A-Za-z0-9_]*$/u

/**
 * Holds the structural closure rule descriptor for `orkestrel.reason-plan/v1` passed to
 * `InferProvider` alongside `CORTEX_REASON_SCHEMA`.
 */
export const CORTEX_REASON_CLOSURE: CortexClosureRule = Object.freeze({
	selector: Object.freeze(['kind']),
	branches: Object.freeze([
		Object.freeze({
			values: Object.freeze(['math']),
			scopes: Object.freeze([Object.freeze({ name: 'in' }), Object.freeze({ name: 'steps' })]),
			definitions: Object.freeze([
				Object.freeze({
					scope: 'in',
					field: Object.freeze(['in']),
					keyed: true,
					charset: Object.freeze({
						head: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_',
						tail: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_0123456789',
					}),
					limit: 24,
					refused: Object.freeze([...CORTEX_PROTOTYPE_KEYS]),
					required: true,
				}),
				Object.freeze({
					scope: 'steps',
					field: Object.freeze(['steps', Object.freeze([0] as const), 0]),
					charset: Object.freeze({
						head: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_',
						tail: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_0123456789',
					}),
					limit: 26,
					distinct: Object.freeze(['in']),
					refused: Object.freeze([
						...CORTEX_PROTOTYPE_KEYS,
						...CORTEX_REASON_UNARY_OPS,
						...CORTEX_REASON_BINARY_OPS,
					]),
					required: true,
				}),
			]),
			references: Object.freeze([
				Object.freeze({
					field: Object.freeze(['steps', Object.freeze([0] as const), Object.freeze([2] as const)]),
					scopes: Object.freeze(['in', 'steps']),
					limit: 26,
				}),
				Object.freeze({
					field: Object.freeze(['out']),
					scopes: Object.freeze(['steps']),
					limit: 16,
				}),
			]),
		}),
		Object.freeze({
			values: Object.freeze(['quantitative']),
			scopes: Object.freeze([Object.freeze({ name: 'in' })]),
			definitions: Object.freeze([
				Object.freeze({
					scope: 'in',
					field: Object.freeze(['in']),
					keyed: true,
					charset: Object.freeze({
						head: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_',
						tail: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_0123456789',
					}),
					limit: 24,
					refused: Object.freeze([...CORTEX_PROTOTYPE_KEYS]),
				}),
			]),
			references: Object.freeze([
				Object.freeze({
					field: Object.freeze(['factors', Object.freeze([0] as const), 'from']),
					scopes: Object.freeze(['in']),
					literals: Object.freeze(['static']),
					limit: 24,
				}),
			]),
		}),
		Object.freeze({
			values: Object.freeze(['logical']),
			scopes: Object.freeze([Object.freeze({ name: 'in' })]),
			definitions: Object.freeze([
				Object.freeze({
					scope: 'in',
					field: Object.freeze(['in']),
					keyed: true,
					charset: Object.freeze({
						head: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_',
						tail: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_0123456789',
					}),
					limit: 24,
					refused: Object.freeze([...CORTEX_PROTOTYPE_KEYS]),
				}),
			]),
			references: Object.freeze([
				Object.freeze({
					field: Object.freeze([
						'rules',
						Object.freeze([0] as const),
						'when',
						Object.freeze([0] as const),
						'field',
					]),
					scopes: Object.freeze(['in']),
					limit: 16,
				}),
			]),
		}),
	]),
})
