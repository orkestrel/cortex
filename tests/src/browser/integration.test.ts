import { createConversation } from '@orkestrel/agent'
import { createCortexBrowser } from '@src/browser'
import { describe, expect, it } from 'vitest'
import { buildClaimReply, buildTestProvider } from '../../setup.js'
import { acquireBrowserCompiler } from '../../setupBrowser.js'

describe('CortexBrowser real Chromium integration', () => {
	it(
		'persists revised and contested claims across IndexedDB reopen with episode provenance',
		{ timeout: 60_000 },
		async () => {
			const dbName = `cortex-idb-${crypto.randomUUID()}`
			const replies = [
				buildClaimReply('add', '120', 'capacity is 120 crates'),
				buildClaimReply('supersede', '180', 'capacity is 180 crates'),
				buildClaimReply('add', '999', 'capacity is 999 crates'),
			]
			const runtime1 = createCortexBrowser({
				database: { name: dbName },
				cortex: { provider: buildTestProvider(replies, []) },
			})
			const episodes: string[] = []
			try {
				const conversation = createConversation({ id: 'conv-idb' })
				const prompts = [
					'capacity is 120 crates',
					'capacity is 180 crates',
					'capacity is 999 crates',
				]
				for (const text of prompts) {
					const request = conversation.add({ role: 'user', content: text })
					const turn = await runtime1.cortex.generate(
						{ conversation, request, system: 'Extract claims.', sources: [text] },
						{ contract: 'claims' },
					)
					expect(turn.status).toBe('completed')
					if (turn.episode === undefined) {
						throw new Error('Expected episode identifier on completed turn')
					}
					episodes.push(turn.episode)
				}
			} finally {
				await runtime1.destroy()
			}

			const runtime2 = createCortexBrowser({
				database: { name: dbName },
				cortex: { provider: buildTestProvider(['ok'], []) },
			})
			try {
				const recall = await runtime2.memory.recall({ subjects: ['bay-alpha'] })
				expect(recall.claims.map((claim) => claim.value)).toStrictEqual([180])
				expect(recall.contested.map((claim) => claim.value)).toStrictEqual([999])
				const held = recall.claims[0]
				if (held === undefined) throw new Error('Expected held claim after IndexedDB reopen')
				const sources = await runtime2.memory.claims.sources(held.id)
				expect(sources.map((entry) => entry.id)).toContain(episodes[1])
			} finally {
				await runtime2.destroy()
			}
		},
	)

	it(
		'runs real TypeScript 6.0.3 worker inspect, relative-import check, prove receipt, and release',
		{ timeout: 60_000 },
		async () => {
			const fixture = await acquireBrowserCompiler()
			const descriptor = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory')
			Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: 8 })
			const runtime = createCortexBrowser({
				database: { name: `cortex-ts6-${crypto.randomUUID()}` },
				probe: {
					idle: 30_000,
					worker: {
						compiler: { url: fixture.compilerUrl },
						library: { url: fixture.libraryUrl },
					},
				},
				cortex: { provider: buildTestProvider(['ok'], []) },
			})
			try {
				const clean = await runtime.inspect([
					{ path: 'src/clean.ts', text: 'export const ANSWER: number = 42\n' },
				])
				expect(clean.issues).toStrictEqual([])

				const broken = await runtime.inspect([
					{ path: 'src/dep.ts', text: 'export const VALUE: number = 10\n' },
					{
						path: 'src/bad.ts',
						text: "import { VALUE } from './dep.js'\nexport const LABEL: string = VALUE\n",
					},
				])
				expect(
					broken.issues.some((issue) => issue.origin === 'claimant' && issue.path === 'src/bad.ts'),
				).toBe(true)

				const verdict = await runtime.prove({
					case: { files: [{ path: 'src/ok.ts', text: 'export const OK: number = 1\n' }] },
					control: {
						files: [{ path: 'src/ok.ts', text: "export const OK: number = 'no'\n" }],
						stage: 'type',
						reason: 'string assigned to number must fail typecheck',
					},
				})
				expect(verdict.receipt).toMatch(/^probe-browser:/u)
				expect(verdict.case[0]?.issues).toStrictEqual([])
				expect(verdict.control[0]?.issues.length).toBeGreaterThan(0)

				await runtime.release()
				expect(runtime.probe).toBeUndefined()
			} finally {
				await runtime.destroy()
				void (descriptor === undefined
					? Reflect.deleteProperty(navigator, 'deviceMemory')
					: Object.defineProperty(navigator, 'deviceMemory', descriptor))
			}
		},
	)
})
