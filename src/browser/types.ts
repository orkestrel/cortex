import type { DriverInterface } from '@orkestrel/database'
import type { MemoryInterface, MemoryOptions } from '@orkestrel/memory'
import type { Draft, StageResult } from '@orkestrel/probe'
import type {
	BrowserClaim,
	BrowserInspectionOptions,
	BrowserProbeInterface,
	BrowserProbeOptions,
	BrowserVerdict,
} from '@orkestrel/probe/browser'
import type { CortexInterface, CortexOptions, CortexResidencyInterface } from '@src/core'

/** Configures IndexedDB storage for the browser cortex runtime. */
export interface CortexBrowserDatabaseOptions {
	readonly name: string
	readonly driver?: DriverInterface
}

/** Configures the lazy JavaScript TypeScript worker probe for the browser cortex runtime. */
export interface CortexBrowserProbeOptions {
	readonly worker: BrowserProbeOptions
	readonly idle?: number
	/** Minimum `navigator.deviceMemory` value in gigabytes before skipping (default `CORTEX_BROWSER_MEMORY_FLOOR`, `4`). */
	readonly floor?: number
	readonly enabled?: boolean
	readonly instance?: BrowserProbeInterface
}

/** Configures construction of a browser cortex runtime over IndexedDB and `@orkestrel/probe/browser`. */
export interface CortexBrowserOptions {
	readonly database: CortexBrowserDatabaseOptions
	readonly probe?: CortexBrowserProbeOptions
	readonly residency?: CortexResidencyInterface
	readonly memory?: Omit<MemoryOptions, 'driver'>
	readonly cortex: Omit<CortexOptions, 'memory' | 'probe' | 'residency'>
}

/** Wires a host-independent cortex instance to IndexedDB storage and a lazy browser TypeScript probe. */
export interface CortexBrowserRuntimeInterface {
	readonly cortex: CortexInterface
	readonly driver: DriverInterface
	readonly memory: MemoryInterface
	readonly probe: BrowserProbeInterface | undefined
	readonly residency: CortexResidencyInterface | undefined
	readonly idle: number
	/** Runs one single-pass type inspection, lazily spawning the worker or skipping under low memory. */
	inspect(files: readonly Draft[], options?: BrowserInspectionOptions): Promise<StageResult>
	/** Proves one browser claim, lazily spawning the worker or returning an unproven skipped verdict. */
	prove(claim: BrowserClaim, options?: BrowserInspectionOptions): Promise<BrowserVerdict>
	/** Cancels the idle timer, waits for in-flight calls to drain, terminates any resident worker, and clears retained probe references. */
	release(): Promise<void>
	/** Tears down any active probe, core cortex instance, and memory instance once. */
	destroy(): Promise<void>
}
