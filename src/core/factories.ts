import {
	arrayShape,
	createContract,
	jsonShape,
	literalShape,
	nullableShape,
	numberShape,
	objectShape,
	optionalShape,
	recordShape,
	stringShape,
	unionShape,
	booleanShape,
} from '@orkestrel/contract'
import { createIntake } from '@orkestrel/intake'
import type { IntakeInterface } from '@orkestrel/intake'
import type { MemoryInterface } from '@orkestrel/memory'
import { CORTEX_CONTRACTS } from './constants.js'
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
	CortexResidencyInterface,
	CortexResidencyOptions,
} from './types.js'
import {
	isCortexClaimPayload,
	isCortexReasonPayload,
	isCortexTabularPayload,
	isCortexTurnPayload,
} from './validators.js'

/**
 * Creates the closed four-contract {@link IntakeInterface} gate used by `@orkestrel/cortex`.
 *
 * @returns Configured fail-closed intake gate covering tabular, reason, claim, and turn contracts
 *
 * @example
 * ```ts
 * const intake = createCortexIntake()
 * intake.contracts.length // 4
 * intake.destroy()
 * ```
 */
export function createCortexIntake(): IntakeInterface {
	const cellShape = objectShape({
		row: stringShape(),
		col: stringShape(),
		quote: stringShape(),
	})
	const tabularStepShape = objectShape({
		id: stringShape(),
		op: literalShape(['minus', 'percent_change', 'divide', 'add', 'multiply']),
		relation: literalShape(['temporal', 'part_of_whole', 'ratio', 'composite']),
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
				reason: stringShape(),
				evidence: arrayShape(recordShape(jsonShape())),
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
		],
	})
}

/**
 * Creates a closed four-contract deterministic dispatcher backed by `@orkestrel/*` engines.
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
 * @returns Configured {@link CortexRecallBridgeInterface}
 */
export function createCortexRecallBridge(memory: MemoryInterface): CortexRecallBridgeInterface {
	return new CortexRecallBridge(memory)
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
