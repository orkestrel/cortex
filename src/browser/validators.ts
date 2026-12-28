import { attempt, isFunction, isNonEmptyString, isObject } from '@orkestrel/contract'
import type { DriverInterface } from '@orkestrel/database'
import type { BrowserProbeInterface } from '@orkestrel/probe/browser'

/**
 * Checks whether a value is a string containing at least one non-whitespace character.
 *
 * @param value - Unknown candidate value
 * @returns True when `value` is a non-empty string after trimming whitespace
 *
 * @example
 * ```ts
 * isNonBlankString('cortex') // true
 * isNonBlankString('   ') // false
 * ```
 */
export function isNonBlankString(value: unknown): value is string {
	return isNonEmptyString(value) && value.trim().length > 0
}

/**
 * Checks whether a value satisfies the foreign `@orkestrel/database` driver contract.
 *
 * @param value - Unknown candidate value
 * @returns True when every required driver method exists as a function
 *
 * @example
 * ```ts
 * isDriverInterface({}) // false
 * ```
 */
export function isDriverInterface(value: unknown): value is DriverInterface {
	const result = attempt(
		() =>
			isObject(value) &&
			['open', 'close', 'read', 'write', 'insert', 'delete', 'keys', 'scan', 'clear'].every(
				(method) => isFunction(Reflect.get(value, method)),
			),
	)
	return result.success && result.value
}

/**
 * Checks whether a value satisfies the foreign `@orkestrel/probe/browser` probe contract.
 *
 * @param value - Unknown candidate value
 * @returns True when every required browser probe method exists as a function
 *
 * @example
 * ```ts
 * isBrowserProbeInstance({}) // false
 * ```
 */
export function isBrowserProbeInstance(value: unknown): value is BrowserProbeInterface {
	const result = attempt(
		() =>
			isObject(value) &&
			['start', 'inspect', 'prove', 'destroy'].every((method) =>
				isFunction(Reflect.get(value, method)),
			),
	)
	return result.success && result.value
}
