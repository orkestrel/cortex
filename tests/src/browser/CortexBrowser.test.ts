import { IndexedDBDriver } from '@orkestrel/database/browser'
import { Emitter } from '@orkestrel/emitter'
import type { BrowserProbeEventMap } from '@orkestrel/probe/browser'
import { isBrowserVerdict } from '@orkestrel/probe/browser'
import { captureError, waitForCondition, waitForDelay } from '@orkestrel/test'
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
})
