import {
	arrayShape,
	booleanShape,
	createContract,
	literalShape,
	nullableShape,
	numberShape,
	objectShape,
	optionalShape,
	recordShape,
	stringShape,
	unionShape,
} from '@orkestrel/contract'
import { createIntake } from '@orkestrel/intake'
import type { IntakeInterface } from '@orkestrel/intake'
import type { MemoryInterface } from '@orkestrel/memory'
import {
	CORTEX_CONTRACTS,
	CORTEX_MODULE_FORMS,
	CORTEX_MODULE_OPS,
	CORTEX_MODULE_STEP_IDS,
	CORTEX_TABULAR_ABSTAIN_REASONS,
} from './constants.js'
import { Cortex } from './cortex/Cortex.js'
import { CortexDispatcher } from './dispatchers/CortexDispatcher.js'
import { CortexRecallBridge } from './recalls/CortexRecallBridge.js'
import { CortexResidency } from './residencies/CortexResidency.js'
import type {
	CortexDispatcherInterface,
	CortexDispatcherOptions,
	CortexInterface,
	CortexOptions,
	CortexRecallBridgeInterface,
	CortexRecallBridgeOptions,
	CortexResidencyInterface,
	CortexResidencyOptions,
} from './types.js'
import {
	isCortexClaimPayload,
	isCortexModulePayload,
	isCortexReasonPayload,
	isCortexTabularPayload,
	isCortexTurnPayload,
} from './validators.js'

/**
 * Creates the closed five-contract {@link IntakeInterface} gate used by `@orkestrel/cortex`.
 *
 * @returns Configured fail-closed intake gate covering tabular, reason, claim, turn, and module contracts
 *
 * @example
 * ```ts
 * const intake = createCortexIntake()
 * intake.contracts.length // 5
 * intake.destroy()
 * ```
 */
export function createCortexIntake(): IntakeInterface {
	const cellShape = objectShape({
		source: optionalShape(stringShape()),
		step: optionalShape(stringShape()),
		table: optionalShape(stringShape()),
		cell: optionalShape(
			objectShape({
				table: optionalShape(stringShape()),
				row: optionalShape(stringShape()),
				column: optionalShape(stringShape()),
			}),
		),
		row: optionalShape(stringShape()),
		col: optionalShape(stringShape()),
		quote: optionalShape(stringShape()),
		period: optionalShape(stringShape()),
		unit: optionalShape(stringShape()),
		scale: optionalShape(stringShape()),
	})
	const tabularStepShape = objectShape({
		id: stringShape(),
		op: literalShape(['minus', 'percent_change', 'divide', 'add', 'multiply']),
		relation: literalShape(['temporal', 'part_of_whole', 'ratio', 'composite', 'comparison']),
		intent: optionalShape(literalShape(['change', 'decrease'])),
		from: optionalShape(cellShape),
		to: optionalShape(cellShape),
		numerator: optionalShape(cellShape),
		denominator: optionalShape(cellShape),
	})
	const tabularContract = createContract(
		unionShape(
			objectShape({
				status: literalShape(['answer']),
				steps: arrayShape(tabularStepShape),
				result: optionalShape(stringShape()),
				unit: optionalShape(stringShape()),
				scale: optionalShape(stringShape()),
			}),
			objectShape({
				status: literalShape(['abstain']),
				reason: literalShape(CORTEX_TABULAR_ABSTAIN_REASONS),
				evidence: arrayShape(stringShape()),
			}),
		),
	)
	const conditionShape = objectShape({
		field: stringShape(),
		op: literalShape([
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
		value: nullableShape(unionShape(stringShape(), numberShape(), booleanShape())),
	})
	const factShape = objectShape({
		pred: stringShape(),
		terms: arrayShape(unionShape(stringShape(), numberShape(), booleanShape())),
	})
	const reasonContract = createContract(
		objectShape({
			kind: literalShape(['math', 'quantitative', 'logical', 'deductive', 'apply', 'clarify']),
			in: recordShape(stringShape()),
			skip: arrayShape(stringShape()),
			miss: arrayShape(stringShape()),
			steps: optionalShape(arrayShape(arrayShape(stringShape()))),
			agg: optionalShape(literalShape(['sum', 'product', 'average', 'minimum', 'maximum'])),
			base: optionalShape(numberShape()),
			factors: optionalShape(
				arrayShape(
					objectShape({
						id: stringShape(),
						from: stringShape(),
						val: optionalShape(numberShape()),
						weight: optionalShape(numberShape()),
					}),
				),
			),
			rules: optionalShape(
				arrayShape(
					objectShape({
						id: stringShape(),
						when: arrayShape(conditionShape),
						then: conditionShape,
					}),
				),
			),
			facts: optionalShape(arrayShape(factShape)),
			deductions: optionalShape(
				arrayShape(
					objectShape({
						id: stringShape(),
						premises: arrayShape(factShape),
						conclusion: factShape,
					}),
				),
			),
			defId: optionalShape(stringShape()),
			out: optionalShape(stringShape()),
			question: optionalShape(stringShape()),
		}),
	)
	const claimEntryShape = objectShape({
		id: stringShape(),
		role: literalShape(['claim', 'limit', 'reading', 'prior', 'update']),
		entity: stringShape(),
		attr: stringShape(),
		value: stringShape(),
		unit: stringShape(),
		quote: stringShape(),
		op: nullableShape(literalShape(['add', 'corroborate', 'contest', 'supersede', 'retract'])),
		ref: nullableShape(stringShape()),
	})
	const claimContract = createContract(
		unionShape(
			objectShape({
				task: literalShape(['ground', 'limit', 'revise', 'extract']),
				claims: arrayShape(claimEntryShape),
				miss: arrayShape(stringShape()),
			}),
			objectShape({
				status: literalShape(['abstain']),
				reason: literalShape(['missing_claim', 'ambiguous']),
				evidence: arrayShape(stringShape()),
			}),
		),
	)
	const turnContract = createContract(
		objectShape({
			budget: nullableShape(
				objectShape({
					total: stringShape(),
					used: stringShape(),
					need: stringShape(),
					unit: stringShape(),
				}),
			),
			route: literalShape([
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
			target: nullableShape(stringShape()),
			why: literalShape([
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
	)
	const moduleContract = createContract(
		objectShape({
			module: stringShape({ min: 1 }),
			exports: arrayShape(
				objectShape({
					name: stringShape({ min: 1 }),
					params: arrayShape(
						objectShape({
							name: stringShape({ min: 1 }),
							form: literalShape(CORTEX_MODULE_FORMS),
						}),
					),
					result: literalShape(CORTEX_MODULE_FORMS),
					steps: arrayShape(
						objectShape({
							id: literalShape(CORTEX_MODULE_STEP_IDS),
							op: literalShape(CORTEX_MODULE_OPS),
							value: optionalShape(
								nullableShape(unionShape(stringShape({ max: 32 }), numberShape(), booleanShape())),
							),
							left: optionalShape(stringShape({ min: 1 })),
							right: optionalShape(stringShape({ min: 1 })),
							cond: optionalShape(stringShape({ min: 1 })),
						}),
						{ min: 1, max: CORTEX_MODULE_STEP_IDS.length },
					),
					out: stringShape({ min: 1 }),
				}),
				{ min: 1, max: 2 },
			),
		}),
	)
	return createIntake({
		contracts: [
			{
				name: CORTEX_CONTRACTS.tabular,
				contract: tabularContract,
				check: isCortexTabularPayload,
			},
			{
				name: CORTEX_CONTRACTS.reason,
				contract: reasonContract,
				check: isCortexReasonPayload,
			},
			{
				name: CORTEX_CONTRACTS.claims,
				contract: claimContract,
				check: isCortexClaimPayload,
			},
			{
				name: CORTEX_CONTRACTS.turn,
				contract: turnContract,
				check: isCortexTurnPayload,
			},
			{
				name: CORTEX_CONTRACTS.module,
				contract: moduleContract,
				check: isCortexModulePayload,
			},
		],
	})
}

/**
 * Creates a closed five-contract deterministic dispatcher backed by `@orkestrel/*` engines.
 *
 * @param options - Optional injected intake, reason, narrator, and memory instances
 * @returns Configured {@link CortexDispatcherInterface}
 */
export function createCortexDispatcher(
	options?: CortexDispatcherOptions,
): CortexDispatcherInterface {
	return new CortexDispatcher({
		...options,
		intake: options?.intake ?? createCortexIntake(),
	})
}

/**
 * Creates a prefix-stable `MemoryRecall` to `@orkestrel/agent` `Recollection` bridge.
 *
 * @param memory - Relational memory instance queried on each recall turn
 * @param options - Optional caller-owned `VectorStoreInterface` and default search bounds
 * @returns Configured {@link CortexRecallBridgeInterface}
 */
export function createCortexRecallBridge(
	memory: MemoryInterface,
	options?: CortexRecallBridgeOptions,
): CortexRecallBridgeInterface {
	return new CortexRecallBridge(memory, options)
}

/**
 * Creates an exclusive residency controller over an `@orkestrel/budget` byte handle.
 *
 * @param options - Byte budget, initial mode, and optional host hooks
 * @returns Configured {@link CortexResidencyInterface}
 */
export function createCortexResidency(options: CortexResidencyOptions): CortexResidencyInterface {
	return new CortexResidency(options)
}

/**
 * Creates a domain-agnostic eight-stage cognitive orchestrator over injected `@orkestrel/*` ports.
 *
 * @param options - Required provider and memory plus optional judges, intake, probe, and budgets
 * @returns Configured {@link CortexInterface}
 */
export function createCortex(options: CortexOptions): CortexInterface {
	return new Cortex(options)
}
