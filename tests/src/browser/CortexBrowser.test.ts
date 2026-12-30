import { createConversation } from '@orkestrel/agent'
import { createBudget } from '@orkestrel/budget'
import { IndexedDBDriver } from '@orkestrel/database/browser'
import { Emitter } from '@orkestrel/emitter'
import type { BrowserClaim, BrowserProbeEventMap } from '@orkestrel/probe/browser'
import { isBrowserVerdict } from '@orkestrel/probe/browser'
import { captureError, createSignal, waitForCondition, waitForDelay } from '@orkestrel/test'
import { CortexBrowser, createCortexBrowser } from '@src/browser'
import { isCortexError } from '@src/core'
import { describe, expect, it } from 'vitest'

describe('CortexBrowser', () => {
	it('defers probe activation until the first inspect call and reuses the active instance', async () => {
		const counts = { start: 0, inspect: 0, prove: 0, destroy: 0 }
		const emitter = new Emitter<BrowserProbeEventMap>()
		const runtime = createCortexBrowser({
			database: { name: 'cortex-lazy-db' },
			probe: {
				idle: 5_000,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'demo', digest: 'abc123' },
					start: async () => {
						counts.start += 1
					},
					inspect: async () => {
						counts.inspect += 1
						return { stage: 'type', elapsed: 3, issues: [] }
					},
					prove: async () => {
						counts.prove += 1
						return {
							id: 'v-1',
							digest: 'd-1',
							toolchain: { typescript: '6.0.3' },
							project: { path: 'demo', digest: 'abc123' },
							case: [{ stage: 'type', elapsed: 1, issues: [] }],
							control: [{ stage: 'type', elapsed: 1, issues: [] }],
							elapsed: 2,
						}
					},
					destroy: async () => {
						counts.destroy += 1
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
					project: { path: 'demo' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		expect(runtime.probe).toBeUndefined()
		expect(counts).toStrictEqual({ start: 0, inspect: 0, prove: 0, destroy: 0 })

		const first = await runtime.inspect([{ path: 'src/a.ts', text: 'export const A = 1\n' }])
		const active = runtime.probe
		expect(first.issues).toStrictEqual([])
		expect(active).toBeDefined()

		const second = await runtime.inspect([{ path: 'src/b.ts', text: 'export const B = 2\n' }])
		expect(second.issues).toStrictEqual([])
		expect(runtime.probe).toBe(active)
		expect(counts).toStrictEqual({ start: 0, inspect: 2, prove: 0, destroy: 0 })

		await runtime.destroy()
		expect(runtime.probe).toBeUndefined()
		expect(counts.destroy).toBe(1)
	})

	it('skips inspect and prove without spawning when deviceMemory is at or below the floor', async () => {
		const counts = { start: 0, inspect: 0, prove: 0, destroy: 0 }
		const emitter = new Emitter<BrowserProbeEventMap>()
		const descriptor = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory')
		Object.defineProperty(navigator, 'deviceMemory', {
			configurable: true,
			value: 4,
		})
		const runtime = createCortexBrowser({
			database: { name: 'cortex-low-memory-db' },
			probe: {
				idle: 5_000,
				instance: {
					emitter,
					toolchain: undefined,
					project: undefined,
					start: async () => {
						counts.start += 1
					},
					inspect: async () => {
						counts.inspect += 1
						return { stage: 'type', elapsed: 0, issues: [] }
					},
					prove: async () => {
						counts.prove += 1
						return {
							id: 'v-1',
							digest: 'd-1',
							toolchain: { typescript: '6.0.3' },
							project: { path: 'es2022', digest: 'abc' },
							case: [],
							control: [],
							elapsed: 0,
						}
					},
					destroy: async () => {
						counts.destroy += 1
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		try {
			const stage = await runtime.inspect([{ path: 'src/index.ts', text: 'export const X = 1\n' }])
			const verdict = await runtime.prove({
				case: { files: [{ path: 'src/index.ts', text: 'export const X = 1\n' }] },
				control: {
					files: [{ path: 'src/index.ts', text: "export const X: number = 'no'\n" }],
					stage: 'type',
					reason: 'type mismatch',
				},
			})
			expect(stage.issues[0]?.origin).toBe('instrument')
			expect(stage.issues[0]?.message).toContain('skipped')
			expect(isBrowserVerdict(verdict)).toBe(true)
			expect(verdict.receipt).toBeUndefined()
			expect(verdict.toolchain.typescript).toBe('skipped')
			expect(runtime.probe).toBeUndefined()
			expect(counts).toStrictEqual({ start: 0, inspect: 0, prove: 0, destroy: 0 })
		} finally {
			await runtime.destroy()
			void (descriptor === undefined
				? Reflect.deleteProperty(navigator, 'deviceMemory')
				: Object.defineProperty(navigator, 'deviceMemory', descriptor))
		}
	})

	it('skips inspect and prove when probe options are omitted or disabled', async () => {
		const runtime = createCortexBrowser({
			database: { name: 'cortex-disabled-db' },
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		const stage = await runtime.inspect([{ path: 'src/index.ts', text: '' }])
		const verdict = await runtime.prove({
			case: { files: [] },
			control: { files: [], stage: 'type', reason: 'disabled check' },
		})
		expect(stage.issues[0]?.message).toContain('disabled')
		expect(verdict.receipt).toBeUndefined()
		expect(verdict.toolchain.typescript).toBe('skipped')
		await runtime.destroy()
	})

	it('terminates an idle probe after the configured delay while keeping active calls alive', async () => {
		const counts = { inspect: 0, destroy: 0, midFlightDestroy: -1 }
		const emitter = new Emitter<BrowserProbeEventMap>()
		const descriptor = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory')
		Object.defineProperty(navigator, 'deviceMemory', {
			configurable: true,
			value: 8,
		})
		const runtime = createCortexBrowser({
			database: { name: 'cortex-idle-db' },
			probe: {
				idle: 40,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'es2022', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => {
						counts.inspect += 1
						await waitForDelay(60)
						counts.midFlightDestroy = counts.destroy
						await waitForDelay(30)
						return { stage: 'type', elapsed: 90, issues: [] }
					},
					prove: async () => ({
						id: 'v-1',
						digest: 'd-1',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'es2022', digest: 'abc' },
						case: [],
						control: [],
						elapsed: 0,
					}),
					destroy: async () => {
						counts.destroy += 1
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		try {
			await runtime.inspect([{ path: 'src/slow.ts', text: 'export const S = 1\n' }])
			expect(counts.midFlightDestroy).toBe(0)
			expect(counts.destroy).toBe(0)
			expect(runtime.probe).toBeDefined()

			await waitForCondition(
				'idle worker teardown',
				() => counts.destroy === 1 && runtime.probe === undefined,
				{ budget: 1_000 },
			)
			expect(counts.inspect).toBe(1)
			expect(counts.destroy).toBe(1)
			expect(runtime.probe).toBeUndefined()
		} finally {
			await runtime.destroy()
			void (descriptor === undefined
				? Reflect.deleteProperty(navigator, 'deviceMemory')
				: Object.defineProperty(navigator, 'deviceMemory', descriptor))
		}
	})

	it('cancels the idle timer on explicit release and tears down only once', async () => {
		const counts = { destroy: 0 }
		const emitter = new Emitter<BrowserProbeEventMap>()
		const runtime = createCortexBrowser({
			database: { name: 'cortex-release-db' },
			probe: {
				idle: 50,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'es2022', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
					prove: async () => ({
						id: 'v-2',
						digest: 'd-2',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'es2022', digest: 'abc' },
						case: [],
						control: [],
						elapsed: 0,
					}),
					destroy: async () => {
						counts.destroy += 1
						await waitForDelay(20)
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		await runtime.inspect([{ path: 'src/a.ts', text: 'export const A = 1\n' }])
		const firstRelease = runtime.release()
		expect(runtime.probe).toBeUndefined()
		const secondRelease = runtime.release()
		await Promise.all([firstRelease, secondRelease])
		// Wait past the configured idle window to confirm the canceled timer never fires again.
		await waitForDelay(80)
		expect(counts.destroy).toBe(1)
		await runtime.destroy()
		expect(counts.destroy).toBe(1)
	})

	it('propagates probe errors while scheduling idle cleanup and closing remaining resources', async () => {
		const counts = { destroy: 0, close: 0 }
		const probeFault = new Error('probe failed')
		const closeFault = new Error('driver close failed')
		const emitter = new Emitter<BrowserProbeEventMap>()
		const runtime = createCortexBrowser({
			database: {
				name: 'cortex-error-db',
				driver: Object.assign(new IndexedDBDriver('cortex-error-db'), {
					close: async () => {
						counts.close += 1
						throw closeFault
					},
				}),
			},
			probe: {
				idle: 40,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'es2022', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => {
						throw probeFault
					},
					prove: async () => {
						throw probeFault
					},
					destroy: async () => {
						counts.destroy += 1
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		await expect(runtime.inspect([{ path: 'src/a.ts', text: '' }])).rejects.toBe(probeFault)
		await waitForCondition(
			'idle teardown after probe error',
			() => counts.destroy === 1 && runtime.probe === undefined,
			{ budget: 1_000 },
		)
		await expect(runtime.destroy()).rejects.toBe(closeFault)
		expect(counts.close).toBe(1)
	})

	it('surfaces idle teardown failures on the cortex emitter without rejecting unhandled', async () => {
		const emitted: unknown[] = []
		const teardownFault = new Error('idle destroy failed')
		const emitter = new Emitter<BrowserProbeEventMap>()
		const runtime = createCortexBrowser({
			database: { name: 'cortex-idle-error-db' },
			probe: {
				idle: 30,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'es2022', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
					prove: async () => ({
						id: 'v-3',
						digest: 'd-3',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'es2022', digest: 'abc' },
						case: [],
						control: [],
						elapsed: 0,
					}),
					destroy: async () => {
						throw teardownFault
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				on: {
					error: (error) => {
						emitted.push(error)
					},
				},
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		await runtime.inspect([{ path: 'src/a.ts', text: '' }])
		await waitForCondition(
			'idle teardown error event',
			() => emitted.length === 1 && runtime.probe === undefined,
			{ budget: 1_000 },
		)
		expect(emitted).toStrictEqual([teardownFault])
		await runtime.destroy()
	})

	it('refuses aborted signals and calls after destroy with CortexError codes', async () => {
		const runtime = createCortexBrowser({
			database: { name: 'cortex-closed-db', driver: new IndexedDBDriver('cortex-closed-db') },
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		const controller = new AbortController()
		controller.abort('caller stopped')
		await expect(runtime.inspect([], { signal: controller.signal })).rejects.toMatchObject({
			code: 'ABORT',
		})
		await runtime.destroy()
		await expect(runtime.inspect([])).rejects.toSatisfy(
			(error: unknown) => isCortexError(error) && 'code' in error && error.code === 'DESTROYED',
		)
	})

	it('rejects invalid constructor options with CortexError code ARGUMENT', () => {
		const thrown = captureError(() =>
			createCortexBrowser({
				database: { name: 'cortex-invalid-idle-db' },
				probe: {
					idle: -1,
					worker: {
						compiler: { url: '/vendor/typescript.js' },
						library: { url: '/vendor/libs.json' },
					},
				},
				cortex: {
					provider: {
						id: 'stub-provider',
						name: 'Stub',
						model: 'stub-1',
						generate: async () => ({ content: 'ok' }),
						stream: async function* () {
							yield { channel: 'content', text: 'ok' }
							return { content: 'ok' }
						},
					},
				},
			}),
		)
		expect(isCortexError(thrown)).toBe(true)
		expect(thrown).toMatchObject({ code: 'ARGUMENT' })
	})

	it('reads each top-level option getter only once during construction', async () => {
		const reads = { database: 0, probe: 0, memory: 0, cortex: 0 }
		const options = Object.defineProperties(
			{},
			{
				database: {
					enumerable: true,
					get: () => {
						reads.database += 1
						return { name: 'cortex-once-db' }
					},
				},
				probe: {
					enumerable: true,
					get: () => {
						reads.probe += 1
						return {
							idle: 5_000,
							enabled: false,
							worker: {
								compiler: { url: '/vendor/typescript.js' },
								library: { url: '/vendor/libs.json' },
							},
						}
					},
				},
				memory: {
					enumerable: true,
					get: () => {
						reads.memory += 1
						return { limit: 10 }
					},
				},
				cortex: {
					enumerable: true,
					get: () => {
						reads.cortex += 1
						return {
							provider: {
								id: 'stub-provider',
								name: 'Stub',
								model: 'stub-1',
								generate: async () => ({ content: 'ok' }),
								stream: async function* () {
									yield { channel: 'content', text: 'ok' }
									return { content: 'ok' }
								},
							},
						}
					},
				},
			},
		)
		const runtime = Reflect.construct(CortexBrowser, [options])
		expect(reads).toStrictEqual({ database: 1, probe: 1, memory: 1, cortex: 1 })
		await runtime.destroy()
	})

	it('captures synchronous throws from probe destroy inside release', async () => {
		const events: string[] = []
		const syncFault = new Error('sync destroy failed')
		const emitter = new Emitter<BrowserProbeEventMap>()
		const runtime = createCortexBrowser({
			database: { name: 'cortex-sync-release-db' },
			probe: {
				idle: 5_000,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'es2022', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
					prove: async () => ({
						id: 'v-4',
						digest: 'd-4',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'es2022', digest: 'abc' },
						case: [],
						control: [],
						elapsed: 0,
					}),
					destroy: () => {
						events.push('destroy-start')
						throw syncFault
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		await runtime.inspect([{ path: 'src/a.ts', text: '' }])
		await expect(runtime.release()).rejects.toBe(syncFault)
		expect(events).toStrictEqual(['destroy-start'])
		await runtime.destroy()
	})

	it('awaits in-flight release before running the next inspect call', async () => {
		const events: string[] = []
		const emitter = new Emitter<BrowserProbeEventMap>()
		const descriptor = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory')
		Object.defineProperty(navigator, 'deviceMemory', {
			configurable: true,
			value: 8,
		})
		const runtime = createCortexBrowser({
			database: { name: 'cortex-await-release-db' },
			probe: {
				idle: 5_000,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'es2022', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
					prove: async () => ({
						id: 'v-5',
						digest: 'd-5',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'es2022', digest: 'abc' },
						case: [],
						control: [],
						elapsed: 0,
					}),
					destroy: async () => {
						events.push('destroy-start')
						await waitForDelay(60)
						events.push('destroy-end')
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		try {
			await runtime.inspect([{ path: 'src/a.ts', text: '' }])
			const releaseTask = runtime.release()
			Object.defineProperty(navigator, 'deviceMemory', {
				configurable: true,
				value: 4,
			})
			const nextInspect = runtime.inspect([{ path: 'src/b.ts', text: '' }]).then((result) => {
				events.push('next-settled')
				return result
			})
			await Promise.all([releaseTask, nextInspect])
			expect(events).toStrictEqual(['destroy-start', 'destroy-end', 'next-settled'])
			expect(runtime.probe).toBeUndefined()
		} finally {
			await runtime.destroy()
			void (descriptor === undefined
				? Reflect.deleteProperty(navigator, 'deviceMemory')
				: Object.defineProperty(navigator, 'deviceMemory', descriptor))
		}
	})

	it('respects configurable floor, skips when residency.measure().within is false with unknown deviceMemory, guards control.stage === type, and drains in-flight calls on release', async () => {
		const counts = { inspect: 0, destroy: 0 }
		const order: string[] = []
		const emitter = new Emitter<BrowserProbeEventMap>()
		const descriptor = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory')
		Object.defineProperty(navigator, 'deviceMemory', {
			configurable: true,
			value: 6,
		})
		const floorRuntime = createCortexBrowser({
			database: { name: 'cortex-floor-db' },
			probe: {
				floor: 8,
				idle: 5_000,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'demo', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
					prove: async () => ({
						id: 'v-f',
						digest: 'd-f',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'demo', digest: 'abc' },
						case: [],
						control: [],
						elapsed: 0,
					}),
					destroy: async () => undefined,
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		try {
			const skipped = await floorRuntime.inspect([{ path: 'a.ts', text: 'export const A = 1' }])
			expect(skipped.issues[0]?.origin).toBe('instrument')
			expect(skipped.issues[0]?.message).toContain('8 GB')
		} finally {
			await floorRuntime.destroy()
		}

		Object.defineProperty(navigator, 'deviceMemory', {
			configurable: true,
			value: undefined,
		})
		const residencyRuntime = createCortexBrowser({
			database: { name: 'cortex-residency-skip-db' },
			residency: {
				mode: 'chat',
				budget: createBudget<number>({ max: 100, consumer: (n) => n }),
				measure: async () => ({
					total: 150,
					gpu: 100,
					host: 50,
					worker: 0,
					budget: 100,
					within: false,
				}),
				enter: async () => undefined,
			},
			probe: {
				idle: 5_000,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'demo', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
					prove: async () => ({
						id: 'v-r',
						digest: 'd-r',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'demo', digest: 'abc' },
						case: [],
						control: [],
						elapsed: 0,
					}),
					destroy: async () => undefined,
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		try {
			const resSkip = await residencyRuntime.inspect([{ path: 'a.ts', text: 'export const A = 1' }])
			expect(resSkip.issues[0]?.origin).toBe('instrument')
			expect(resSkip.issues[0]?.message).toContain('residency')
		} finally {
			await residencyRuntime.destroy()
		}

		const drainBarrier: { entered?: () => void } = {}
		const drainEntered = new Promise<void>((resolve) => {
			drainBarrier.entered = resolve
		})
		const drainRuntime = createCortexBrowser({
			database: { name: 'cortex-drain-db' },
			probe: {
				idle: 5_000,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'demo', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => {
						counts.inspect += 1
						order.push('inspect-start')
						drainBarrier.entered?.()
						await waitForDelay(50)
						order.push('inspect-end')
						return { stage: 'type', elapsed: 50, issues: [] }
					},
					prove: async () => ({
						id: 'v-d',
						digest: 'd-d',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'demo', digest: 'abc' },
						case: [],
						control: [],
						elapsed: 0,
					}),
					destroy: async () => {
						counts.destroy += 1
						order.push('destroy')
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		try {
			const inflight = drainRuntime.inspect([{ path: 'a.ts', text: 'export const A = 1' }])
			await drainEntered
			const releaseTask = drainRuntime.release()
			await Promise.all([inflight, releaseTask])
			expect(counts).toStrictEqual({ inspect: 1, destroy: 1 })
			expect(order).toStrictEqual(['inspect-start', 'inspect-end', 'destroy'])
			await expect(
				drainRuntime.cortex.generate({
					conversation: createConversation({ id: 'c' }),
					request: { id: 'm1', role: 'user', content: 'hi' },
					system: 's',
					claim: {
						case: { files: [] },
						control: { files: [], stage: 'lint', reason: 'wrong stage' },
					},
				}),
			).rejects.toMatchObject({ code: 'ARGUMENT' })
		} finally {
			await drainRuntime.destroy()
			void (descriptor === undefined
				? Reflect.deleteProperty(navigator, 'deviceMemory')
				: Object.defineProperty(navigator, 'deviceMemory', descriptor))
		}
	})

	it('leaves zero live abort listeners across inspect and prove on settle and abort', async () => {
		const emitter = new Emitter<BrowserProbeEventMap>()
		const runtime = createCortexBrowser({
			database: { name: 'cortex-signal-db' },
			probe: {
				idle: 5_000,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'demo', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
					prove: async () => ({
						id: 'v-sig',
						digest: 'd-sig',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'demo', digest: 'abc' },
						case: [{ stage: 'type', elapsed: 1, issues: [] }],
						control: [{ stage: 'type', elapsed: 1, issues: [] }],
						elapsed: 2,
					}),
					destroy: async () => undefined,
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		try {
			const claim: BrowserClaim = {
				case: { files: [{ path: 'a.ts', text: 'export const A = 1\n' }] },
				control: {
					files: [{ path: 'a.ts', text: "export const A: number = 'no'\n" }],
					stage: 'type',
					reason: 'mismatch',
				},
			}
			const inspectSettle = createSignal()
			await runtime.inspect([{ path: 'a.ts', text: 'export const A = 1\n' }], {
				signal: inspectSettle.signal,
			})
			expect(inspectSettle.count).toBe(0)

			const proveSettle = createSignal()
			await runtime.prove(claim, { signal: proveSettle.signal })
			expect(proveSettle.count).toBe(0)

			const inspectAbort = createSignal()
			inspectAbort.controller.abort('stop-inspect')
			await expect(runtime.inspect([], { signal: inspectAbort.signal })).rejects.toMatchObject({
				code: 'ABORT',
			})
			expect(inspectAbort.count).toBe(0)

			const proveAbort = createSignal()
			proveAbort.controller.abort('stop-prove')
			await expect(runtime.prove(claim, { signal: proveAbort.signal })).rejects.toMatchObject({
				code: 'ABORT',
			})
			expect(proveAbort.count).toBe(0)
		} finally {
			await runtime.destroy()
		}
	})

	it('makes repeated release and destroy idempotent without double teardown', async () => {
		const counts = { destroy: 0 }
		const emitter = new Emitter<BrowserProbeEventMap>()
		const runtime = createCortexBrowser({
			database: { name: 'cortex-idem-db' },
			probe: {
				idle: 5_000,
				instance: {
					emitter,
					toolchain: { typescript: '6.0.3' },
					project: { path: 'demo', digest: 'abc' },
					start: async () => undefined,
					inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
					prove: async () => ({
						id: 'v-idem',
						digest: 'd-idem',
						toolchain: { typescript: '6.0.3' },
						project: { path: 'demo', digest: 'abc' },
						case: [],
						control: [],
						elapsed: 0,
					}),
					destroy: async () => {
						counts.destroy += 1
					},
				},
				worker: {
					compiler: { url: '/vendor/typescript.js' },
					library: { url: '/vendor/libs.json' },
				},
			},
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		await runtime.inspect([{ path: 'a.ts', text: 'export const A = 1\n' }])
		await Promise.all([runtime.release(), runtime.release()])
		await Promise.all([runtime.destroy(), runtime.destroy()])
		await runtime.release()
		await runtime.destroy()
		expect(counts.destroy).toBe(1)
		await expect(runtime.inspect([])).rejects.toMatchObject({ code: 'DESTROYED' })
		await expect(
			runtime.prove({
				case: { files: [] },
				control: { files: [], stage: 'type', reason: 'after destroy' },
			}),
		).rejects.toMatchObject({ code: 'DESTROYED' })
	})

	it.for([
		{ key: 'idle', value: Number.NaN },
		{ key: 'idle', value: Number.POSITIVE_INFINITY },
		{ key: 'idle', value: Number.NEGATIVE_INFINITY },
		{ key: 'idle', value: -0 },
		{ key: 'idle', value: -1 },
		{ key: 'floor', value: Number.NaN },
		{ key: 'floor', value: Number.POSITIVE_INFINITY },
		{ key: 'floor', value: Number.NEGATIVE_INFINITY },
		{ key: 'floor', value: -0 },
		{ key: 'floor', value: -1 },
	])('rejects invalid probe option $key=$value with CortexError ARGUMENT', ({ key, value }) => {
		const thrown = captureError(() =>
			createCortexBrowser({
				database: { name: 'cortex-bad-num-db' },
				probe: {
					[key]: value,
					worker: {
						compiler: { url: '/vendor/typescript.js' },
						library: { url: '/vendor/libs.json' },
					},
				},
				cortex: {
					provider: {
						id: 'stub-provider',
						name: 'Stub',
						model: 'stub-1',
						generate: async () => ({ content: 'ok' }),
						stream: async function* () {
							yield { channel: 'content', text: 'ok' }
							return { content: 'ok' }
						},
					},
				},
			}),
		)
		expect(isCortexError(thrown)).toBe(true)
		expect(thrown).toMatchObject({ code: 'ARGUMENT' })
	})

	it.for(['lint', 'test', ''])(
		'refuses non-type control.stage %j through cortex probe port',
		async (stage) => {
			const runtime = createCortexBrowser({
				database: { name: 'cortex-stage-refusal-db' },
				probe: {
					idle: 5_000,
					worker: {
						compiler: { url: '/vendor/typescript.js' },
						library: { url: '/vendor/libs.json' },
					},
				},
				cortex: {
					provider: {
						id: 'stub-provider',
						name: 'Stub',
						model: 'stub-1',
						generate: async () => ({ content: 'ok' }),
						stream: async function* () {
							yield { channel: 'content', text: 'ok' }
							return { content: 'ok' }
						},
					},
				},
			})
			try {
				await expect(
					runtime.cortex.generate({
						conversation: createConversation({ id: 'stage-guard' }),
						request: { id: 'm1', role: 'user', content: 'check' },
						system: 's',
						claim: {
							case: { files: [] },
							control: { files: [], stage, reason: 'invalid stage' },
						},
					}),
				).rejects.toMatchObject({ code: 'ARGUMENT' })
			} finally {
				await runtime.destroy()
			}
		},
	)
})
