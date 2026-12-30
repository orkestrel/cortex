import { attempt, isRecord, optionFaultToError } from '@orkestrel/contract'
import type { OptionFault } from '@orkestrel/contract'
import { CORTEX_ERROR_BRAND, CORTEX_ERROR_CODES } from './constants.js'
import type { CortexErrorCode, CortexErrorContext, CortexErrorOptions } from './types.js'

/**
 * Reports a classified `@orkestrel/cortex` failure carrying a machine-readable code and optional context.
 *
 * @remarks
 * Stamps the own non-enumerable, non-writable {@link CORTEX_ERROR_BRAND} descriptor with `this`
 * so {@link isCortexError} recognizes instances and subclasses across package copies while rejecting
 * transparent proxies.
 *
 * @example
 * ```ts
 * const error = new CortexError('Adapter rank exceeds limit.', { code: 'RANK', context: { rank: 32 } })
 * error.code // 'RANK'
 * ```
 */
export class CortexError extends Error {
	override readonly name = 'CortexError'
	readonly code: CortexErrorCode
	readonly context: CortexErrorContext | undefined

	constructor(message: string, options: CortexErrorOptions) {
		super(message, options.cause !== undefined ? { cause: options.cause } : undefined)
		this.code = options.code
		this.context = options.context
		Object.defineProperty(this, CORTEX_ERROR_BRAND, {
			value: this,
			enumerable: false,
			writable: false,
			configurable: false,
		})
	}
}

/**
 * Checks whether an unknown value is a genuine branded {@link CortexError} across package copies.
 *
 * @param value - Unknown value to test
 * @returns True if `value` is a branded {@link CortexError}; false otherwise
 *
 * @example
 * ```ts
 * isCortexError(new CortexError('Invalid option.', { code: 'ARGUMENT' })) // true
 * isCortexError(new Error('plain')) // false
 * ```
 */
export function isCortexError(value: unknown): value is CortexError {
	const result = attempt(() => {
		if (!(value instanceof Error)) return false
		if (Object.getPrototypeOf(value) === Error.prototype) return false
		const descriptor = Object.getOwnPropertyDescriptor(value, CORTEX_ERROR_BRAND)
		if (descriptor === undefined || descriptor.value !== value) return false
		const code = Reflect.get(value, 'code')
		if (typeof code !== 'string') return false
		if (!CORTEX_ERROR_CODES.some((entry) => entry === code)) return false
		const context = Reflect.get(value, 'context')
		if (context !== undefined && !isRecord(context)) return false
		return true
	})
	return result.success && result.value
}

/**
 * Converts an `@orkestrel/contract` option fault into an `ARGUMENT`-coded {@link CortexError}.
 *
 * @param fault - Structured fault returned by `resolveOptions` or `resolveOptionFields`
 * @param door - Public entry name cited in the refusal message
 * @returns Never returns; always throws a {@link CortexError}
 * @throws {CortexError} Always thrown with code `'ARGUMENT'`
 *
 * @example
 * ```ts
 * try {
 * 	refuseCortexOption({ reason: 'record', path: [], received: 42 }, 'Cortex')
 * } catch (error) {
 * 	isCortexError(error) // true
 * }
 * ```
 */
export function refuseCortexOption(fault: OptionFault, door = 'Cortex'): never {
	const error = optionFaultToError(fault, door)
	throw new CortexError(error.message, {
		code: 'ARGUMENT',
		cause: error,
		context: { door, fault },
	})
}
