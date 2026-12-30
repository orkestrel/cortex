import {
	defaultOption,
	groupOption,
	isBoolean,
	isNonEmptyString,
	isNonNegativeNumber,
	isObject,
	optionalGroupOption,
	optionalOption,
	pickDefined,
	requiredOption,
	resolveOptions,
} from '@orkestrel/contract'
import type { DriverInterface } from '@orkestrel/database'
import { createIndexedDBDriver } from '@orkestrel/database/browser'
import type { MemoryInterface } from '@orkestrel/memory'
import { createMemory } from '@orkestrel/memory'
import type { Draft, StageResult } from '@orkestrel/probe'
import type {
	BrowserClaim,
	BrowserInspectionOptions,
	BrowserProbeInterface,
	BrowserProbeOptions,
	BrowserVerdict,
} from '@orkestrel/probe/browser'
import { BROWSER_PROJECT_PATH, createBrowserProbe } from '@orkestrel/probe/browser'
import type { CortexInterface, CortexProbeClaim, CortexResidencyInterface } from '@src/core'
import { CortexError, createCortex, isCortexResidency, refuseCortexOption } from '@src/core'
import { CORTEX_BROWSER_IDLE, CORTEX_BROWSER_MEMORY_FLOOR } from './constants.js'
import {
	buildSkippedStage,
	buildSkippedVerdict,
	readDeviceMemory,
	resolveBrowserSkipReason,
} from './helpers.js'
import type { CortexBrowserOptions, CortexBrowserRuntimeInterface } from './types.js'
import { isBrowserProbeInstance, isDriverInterface, isNonBlankString } from './validators.js'

/**
 * Coordinates a host-independent cortex instance with IndexedDB storage and a lazy browser probe.
 *
 * @remarks
 * The `@orkestrel/probe/browser` TypeScript worker stays unspawned at construction, skips cleanly
 * when disabled, when `navigator.deviceMemory` is at or below `floor` (default `CORTEX_BROWSER_MEMORY_FLOOR`),
 * or when `residency.measure().within` is false with unknown `deviceMemory`, and terminates after
 * `idle` milliseconds once in-flight calls drain so retained memory returns to zero.
 *
 * @example
 * ```ts
 * const runtime = new CortexBrowser({
 * 	database: { name: 'orkestrel-cortex' },
 * 	cortex: { provider },
 * })
 * await runtime.destroy()
 * ```
 */
export class CortexBrowser implements CortexBrowserRuntimeInterface {
	#driver: DriverInterface
	#memory: MemoryInterface
	#residency: CortexResidencyInterface | undefined
	#cortex: CortexInterface
	#worker: BrowserProbeOptions | undefined
	#enabled: boolean
	#idle: number
	#floor: number
	#projectPath: string
	#instance: BrowserProbeInterface | undefined
	#active: BrowserProbeInterface | undefined
	#timer: ReturnType<typeof setTimeout> | undefined
	#inflight = 0
	#idleWaiters: Array<() => void> = []
	#releaseTask: Promise<void> | undefined
	#closeTask: Promise<void> | undefined

	/**
	 * Validates browser runtime options and wires storage and core without spawning any worker.
	 *
	 * @param options - Database, optional lazy probe, optional residency, memory, and core options
	 */
	constructor(options: CortexBrowserOptions) {
		const resolved = resolveOptions(
			options,
			{
				database: groupOption({
					name: requiredOption(isNonBlankString),
					driver: optionalOption(isDriverInterface),
				}),
				probe: optionalGroupOption({
					worker: requiredOption((value): value is BrowserProbeOptions => isObject(value)),
					idle: defaultOption(isNonNegativeNumber, CORTEX_BROWSER_IDLE),
					floor: defaultOption(isNonNegativeNumber, CORTEX_BROWSER_MEMORY_FLOOR),
					enabled: defaultOption(isBoolean, true),
					instance: optionalOption(isBrowserProbeInstance),
				}),
				residency: optionalOption(isCortexResidency),
				memory: optionalOption((value): value is NonNullable<CortexBrowserOptions['memory']> =>
					isObject(value),
				),
				cortex: requiredOption((value): value is CortexBrowserOptions['cortex'] => isObject(value)),
			},
			{
				door: 'CortexBrowser',
				refuse: (fault) => refuseCortexOption(fault, 'CortexBrowser'),
			},
		)
		this.#driver = resolved.database.driver ?? createIndexedDBDriver(resolved.database.name)
		this.#memory = createMemory({
			...pickDefined(resolved.memory),
			driver: this.#driver,
		})
		this.#residency = resolved.residency
		this.#worker = resolved.probe?.worker
		this.#enabled = resolved.probe?.enabled ?? false
		this.#idle = resolved.probe?.idle ?? CORTEX_BROWSER_IDLE
		this.#floor = resolved.probe?.floor ?? CORTEX_BROWSER_MEMORY_FLOOR
		this.#instance = resolved.probe?.instance
		const declaredPath = resolved.probe?.worker.project?.path
		this.#projectPath = isNonEmptyString(declaredPath) ? declaredPath : BROWSER_PROJECT_PATH
		this.#cortex =
			resolved.probe === undefined
				? createCortex({
						...pickDefined(resolved.cortex),
						provider: resolved.cortex.provider,
						memory: this.#memory,
						...(this.#residency === undefined ? {} : { residency: this.#residency }),
					})
				: createCortex({
						...pickDefined(resolved.cortex),
						provider: resolved.cortex.provider,
						memory: this.#memory,
						...(this.#residency === undefined ? {} : { residency: this.#residency }),
						probe: {
							inspect: (files, signal) =>
								this.inspect(files, signal === undefined ? undefined : { signal }),
							prove: (claim, signal) => this.#provePortClaim(claim, signal),
							release: () => this.release(),
							destroy: () => this.release(),
						},
					})
	}

	/** Exposes the wired host-independent cortex orchestrator. */
	get cortex(): CortexInterface {
		return this.#cortex
	}

	/** Exposes the IndexedDB or caller-supplied database driver. */
	get driver(): DriverInterface {
		return this.#driver
	}

	/** Exposes the relational memory instance bound to {@link driver}. */
	get memory(): MemoryInterface {
		return this.#memory
	}

	/** Exposes the resident browser probe while active, or `undefined` before spawn or after teardown. */
	get probe(): BrowserProbeInterface | undefined {
		return this.#active
	}

	/** Exposes the optional residency coordinator passed at construction. */
	get residency(): CortexResidencyInterface | undefined {
		return this.#residency
	}

	/** Exposes the configured idle teardown delay in milliseconds. */
	get idle(): number {
		return this.#idle
	}

	/**
	 * Runs one single-pass type inspection, lazily spawning the worker or skipping under low memory.
	 *
	 * @param files - Workspace-relative candidate drafts to check
	 * @param options - Optional abort control for the inspection call
	 * @returns The stage result, carrying an instrument skip issue when disabled or memory-capped
	 */
	async inspect(files: readonly Draft[], options?: BrowserInspectionOptions): Promise<StageResult> {
		this.#assertOpen(options?.signal)
		await this.#awaitRelease(options?.signal)
		const skip = await this.#resolveSkipReason()
		if (skip !== undefined) return buildSkippedStage(files, skip, this.#projectPath)
		this.#assertOpen(options?.signal)
		await this.#awaitRelease(options?.signal)
		this.#clearIdleTimer()
		const active = this.#acquireProbe()
		this.#inflight += 1
		try {
			return await active.inspect(files, options)
		} finally {
			this.#decrementInflight()
		}
	}

	/**
	 * Proves one browser claim, lazily spawning the worker or returning an unproven skipped verdict.
	 *
	 * @param claim - Candidate case and byte-distinct negative control
	 * @param options - Optional abort control for the proof call
	 * @returns The browser verdict, omitting `receipt` when skipped or unproven
	 */
	async prove(claim: BrowserClaim, options?: BrowserInspectionOptions): Promise<BrowserVerdict> {
		this.#assertOpen(options?.signal)
		await this.#awaitRelease(options?.signal)
		const skip = await this.#resolveSkipReason()
		if (skip !== undefined) return buildSkippedVerdict(claim, skip, this.#projectPath)
		this.#assertOpen(options?.signal)
		await this.#awaitRelease(options?.signal)
		this.#clearIdleTimer()
		const active = this.#acquireProbe()
		this.#inflight += 1
		try {
			return await active.prove(claim, options)
		} finally {
			this.#decrementInflight()
		}
	}

	/**
	 * Cancels the idle timer, waits for in-flight calls to drain, terminates any resident worker,
	 * and clears retained probe references.
	 *
	 * @returns A promise that settles once probe teardown completes
	 */
	release(): Promise<void> {
		this.#clearIdleTimer()
		const active = this.#active
		this.#active = undefined
		if (active === undefined) return this.#releaseTask ?? Promise.resolve()
		const prior = this.#releaseTask
		const next = (
			prior === undefined
				? this.#awaitInflightDrain()
				: prior.then(
						() => this.#awaitInflightDrain(),
						() => this.#awaitInflightDrain(),
					)
		).then(() => active.destroy())
		const tracked = next.finally(() => {
			if (this.#releaseTask === tracked) this.#releaseTask = undefined
		})
		this.#releaseTask = tracked
		return tracked
	}

	/**
	 * Tears down any active probe, core cortex instance, and memory instance once.
	 *
	 * @returns A promise that settles once every owned resource closes
	 */
	destroy(): Promise<void> {
		if (this.#closeTask !== undefined) return this.#closeTask
		this.#clearIdleTimer()
		this.#instance = undefined
		const task = this.#teardown()
		this.#closeTask = task
		return task
	}

	#acquireProbe(): BrowserProbeInterface {
		if (this.#active !== undefined) return this.#active
		if (this.#instance !== undefined) {
			const injected = this.#instance
			this.#instance = undefined
			this.#active = injected
			return injected
		}
		if (this.#worker === undefined) {
			throw new CortexError('Browser probe worker options are absent', { code: 'PROBE' })
		}
		const created = createBrowserProbe(this.#worker)
		this.#active = created
		return created
	}

	#assertOpen(signal?: AbortSignal): void {
		if (this.#closeTask !== undefined) {
			throw new CortexError('The browser cortex runtime has been destroyed', {
				code: 'DESTROYED',
			})
		}
		if (signal?.aborted === true) {
			throw new CortexError('Browser probe aborted', {
				code: 'ABORT',
				cause: signal.reason,
			})
		}
	}

	async #awaitRelease(signal?: AbortSignal): Promise<void> {
		while (this.#releaseTask !== undefined) {
			await this.#releaseTask.then(
				() => undefined,
				() => undefined,
			)
			this.#assertOpen(signal)
		}
	}

	async #resolveSkipReason(): Promise<string | undefined> {
		const deviceMemory = readDeviceMemory()
		const base = resolveBrowserSkipReason(this.#enabled, deviceMemory, this.#floor)
		if (base !== undefined) return base
		if (deviceMemory === undefined && this.#residency !== undefined) {
			const sample = await this.#residency.measure()
			if (!sample.within) {
				return `Browser probe skipped: residency byte budget ${sample.budget} exceeded`
			}
		}
		return undefined
	}

	#provePortClaim(claim: CortexProbeClaim, signal?: AbortSignal): Promise<BrowserVerdict> {
		if (claim.control.stage !== 'type') {
			return Promise.reject(
				new CortexError(
					`Browser probe requires control.stage 'type', received '${claim.control.stage}'.`,
					{ code: 'ARGUMENT', context: { stage: claim.control.stage } },
				),
			)
		}
		const browserClaim: BrowserClaim = {
			case: { files: claim.case.files },
			control: {
				files: claim.control.files,
				stage: 'type',
				reason: claim.control.reason,
			},
		}
		return this.prove(browserClaim, signal === undefined ? undefined : { signal })
	}

	#decrementInflight(): void {
		this.#inflight -= 1
		if (this.#inflight === 0 && this.#idleWaiters.length > 0) {
			const waiters = this.#idleWaiters
			this.#idleWaiters = []
			for (const resolve of waiters) resolve()
		}
		this.#scheduleIdleTimer()
	}

	#awaitInflightDrain(): Promise<void> {
		if (this.#inflight === 0) return Promise.resolve()
		return new Promise<void>((resolve) => {
			this.#idleWaiters.push(resolve)
		})
	}

	#clearIdleTimer(): void {
		if (this.#timer !== undefined) {
			clearTimeout(this.#timer)
			this.#timer = undefined
		}
	}

	#scheduleIdleTimer(): void {
		this.#clearIdleTimer()
		if (this.#closeTask !== undefined || this.#active === undefined || this.#inflight > 0) return
		this.#timer = setTimeout(() => {
			this.#timer = undefined
			this.release().catch((error) => {
				this.#cortex.emitter.emit('error', error)
			})
		}, this.#idle)
	}

	async #teardown(): Promise<void> {
		const errors: unknown[] = []
		try {
			await this.release()
		} catch (error) {
			errors.push(error)
		}
		try {
			await this.#cortex.destroy()
		} catch (error) {
			errors.push(error)
		}
		try {
			await this.#memory.destroy()
		} catch (error) {
			errors.push(error)
		}
		if (errors.length > 0) throw errors[0]
	}
}
