import {
	defaultOption,
	optionFaultToError,
	optionalOption,
	resolveOptions,
} from '@orkestrel/contract'
import type { DriverInterface } from '@orkestrel/database'
import { createIndexedDBDriver } from '@orkestrel/database/browser'
import { CortexError } from '@src/core'
import { CORTEX_BROWSER_DATABASE } from './constants.js'
import { CortexBrowser } from './CortexBrowser.js'
import type {
	CortexBrowserDatabaseOptions,
	CortexBrowserOptions,
	CortexBrowserRuntimeInterface,
} from './types.js'
import { isDriverInterface, isNonBlankString } from './validators.js'

/**
 * Creates or validates the IndexedDB database driver used by the browser cortex runtime.
 *
 * @param options - Optional database name and injected driver override
 * @returns The validated injected driver, or a new `IndexedDBDriver` named `options.name`
 *
 * @example
 * ```ts
 * const driver = createBrowserDatabase({ name: 'orkestrel-cortex' })
 * await driver.close()
 * ```
 */
export function createBrowserDatabase(
	options?: Partial<CortexBrowserDatabaseOptions>,
): DriverInterface {
	const resolved = resolveOptions(
		options,
		{
			name: defaultOption(isNonBlankString, CORTEX_BROWSER_DATABASE),
			driver: optionalOption(isDriverInterface),
		},
		{
			door: 'createBrowserDatabase',
			refuse: (fault) => {
				const cause = optionFaultToError(fault, 'createBrowserDatabase')
				return new CortexError(cause.message, { code: 'ARGUMENT', cause })
			},
		},
	)
	return resolved.driver ?? createIndexedDBDriver(resolved.name)
}

/**
 * Creates a browser cortex runtime over IndexedDB storage and a lazy Web Worker TypeScript probe.
 *
 * @param options - Database, optional lazy probe, optional residency, memory, and core options
 * @returns The browser cortex runtime contract
 *
 * @example
 * ```ts
 * const runtime = createCortexBrowser({
 * 	database: { name: 'orkestrel-cortex' },
 * 	cortex: { provider },
 * })
 * await runtime.destroy()
 * ```
 */
export function createCortexBrowser(options: CortexBrowserOptions): CortexBrowserRuntimeInterface {
	return new CortexBrowser(options)
}
