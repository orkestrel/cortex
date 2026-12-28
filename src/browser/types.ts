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
	inspect(files: readonly Draft[], options?: BrowserInspectionOptions): Promise<StageResult>
	prove(claim: BrowserClaim, options?: BrowserInspectionOptions): Promise<BrowserVerdict>
	release(): Promise<void>
	destroy(): Promise<void>
}
