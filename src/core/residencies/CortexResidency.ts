import { isBudget } from '@orkestrel/budget'
import type { BudgetInterface } from '@orkestrel/budget'
import {
	isFunction,
	optionalOption,
	requiredOption,
	resolveOptionFields,
} from '@orkestrel/contract'
import { CortexError, refuseCortexOption } from '../errors.js'
import type {
	CortexMode,
	CortexResidencyInterface,
	CortexResidencyMeasure,
	CortexResidencyOptions,
} from '../types.js'
import { isCortexMode } from '../validators.js'

/**
 * Coordinates exclusive residency modes (`chat | switch | inspect`) over an `@orkestrel/budget` byte handle.
 *
 * @example
 * ```ts
 * const residency = new CortexResidency({ budget: createBudget<number>({ max: 1_316, consumer: (n) => n }) })
 * await residency.enter('inspect')
 * ```
 */
export class CortexResidency implements CortexResidencyInterface {
	readonly #budget: BudgetInterface<number>
	readonly #measure: (() => Promise<CortexResidencyMeasure> | CortexResidencyMeasure) | undefined
	readonly #transition:
		| ((mode: CortexMode, previous: CortexMode, signal?: AbortSignal) => Promise<void> | void)
		| undefined
	#mode: CortexMode
	#chain: Promise<void> = Promise.resolve()

	constructor(options: CortexResidencyOptions) {
		const resolved = resolveOptionFields(
			options,
			{
				budget: requiredOption((value: unknown): value is BudgetInterface<number> =>
					isBudget(value),
				),
				mode: optionalOption(isCortexMode),
				measure: optionalOption(
					(
						value: unknown,
					): value is () => Promise<CortexResidencyMeasure> | CortexResidencyMeasure =>
						isFunction(value),
				),
				transition: optionalOption(
					(
						value: unknown,
					): value is (
						mode: CortexMode,
						previous: CortexMode,
						signal?: AbortSignal,
					) => Promise<void> | void => isFunction(value),
				),
			},
			{ door: 'CortexResidency', refuse: (fault) => refuseCortexOption(fault, 'CortexResidency') },
		)
		this.#budget = resolved.budget
		this.#mode = resolved.mode ?? 'chat'
		this.#measure = resolved.measure
		this.#transition = resolved.transition
	}

	get mode(): CortexMode {
		return this.#mode
	}

	get budget(): BudgetInterface<number> {
		return this.#budget
	}

	/** Reads current tab, host, worker, and GPU byte usage against the residency budget. */
	async measure(): Promise<CortexResidencyMeasure> {
		if (this.#measure !== undefined) return this.#measure()
		return {
			total: this.#budget.consumed,
			gpu: 0,
			host: this.#budget.consumed,
			worker: 0,
			budget: this.#budget.max,
			within: !this.#budget.exhausted,
		}
	}

	/** Serializes an exclusive mode transition and rolls back when budget measurement fails. */
	enter(mode: CortexMode, signal?: AbortSignal): Promise<void> {
		if (!isCortexMode(mode)) {
			return Promise.reject(
				new CortexError(`Unsupported residency mode ${String(mode)}.`, {
					code: 'ARGUMENT',
					context: { mode },
				}),
			)
		}
		if (signal?.aborted === true) {
			return Promise.reject(
				new CortexError('Residency transition aborted before start.', {
					code: 'ABORT',
					cause: signal.reason,
				}),
			)
		}
		const run = this.#chain.then(() => this.#applyMode(mode, signal))
		this.#chain = run.catch(() => undefined)
		return run
	}

	async #applyMode(mode: CortexMode, signal?: AbortSignal): Promise<void> {
		if (signal?.aborted === true) {
			throw new CortexError('Residency transition aborted.', {
				code: 'ABORT',
				cause: signal.reason,
			})
		}
		const previous = this.#mode
		if (previous === mode) return
		if (this.#transition !== undefined) {
			await this.#transition(mode, previous, signal)
		}
		const sample = await this.measure()
		if (!sample.within) {
			if (this.#transition !== undefined) {
				try {
					await this.#transition(previous, mode, signal)
				} catch {
					// Keep the primary RESIDENCY error visible if rollback also fails.
				}
			}
			this.#mode = previous
			throw new CortexError(
				`Residency transition to '${mode}' exceeded byte budget ${String(sample.budget)}.`,
				{ code: 'RESIDENCY', context: { mode, total: sample.total, budget: sample.budget } },
			)
		}
		this.#mode = mode
	}
}
