import { isRecord, parseJSON } from '@orkestrel/contract'
import { GuideCommand } from '@orkestrel/guide/server'
import { readInventory } from '@orkestrel/test/server'
import type { WorkflowDefinition } from '@orkestrel/workflow'
import { createVitest } from 'vitest/node'

/** Every fence language this package's guides are allowed to use. */
const FENCE_LANGUAGES = Object.freeze(['ts'])
/** The fence language whose blocks count as worked examples. */
const EXAMPLE_LANGUAGE = 'ts'
/** The one guide this package sources, whose tagline the README pitch equals. */
const GUIDE_SPEC = 'guides/cortex.md'
/** The package identity that binds its manifest, module map, and README pitch. */
const PACKAGE_NAME = '@orkestrel/cortex'
/** Each import specifier this package's own guides may resolve against, per published face. */
const MODULES = Object.freeze({
	[PACKAGE_NAME]: 'src/core',
	'@src/core': 'src/core',
	[`${PACKAGE_NAME}/browser`]: 'src/browser',
	'@src/browser': 'src/browser',
})

await new GuideCommand({
	root: new URL('../', import.meta.url),
	patterns: ['src/**/*.ts', 'tests/**/*.ts', 'guides/*.md', '*.md', 'package.json'],
	modules: MODULES,
	languages: FENCE_LANGUAGES,
	language: EXAMPLE_LANGUAGE,
	reader: readInventory,
	runner: createVitest,
}).execute(async ({ files, report, rows }) => {
	const { createConversation } = await import('@orkestrel/agent')
	const { createBudget } = await import('@orkestrel/budget')
	const { createMemory } = await import('@orkestrel/memory')
	const { createProgramManager, buildProgramDefinition } = await import('@orkestrel/program')
	const { createAtom, createLogicalDefinition, createRule } = await import('@orkestrel/reason')
	const { createWorkflowRunner } = await import('@orkestrel/workflow')
	const { computeSymbolKey, findMissingSymbols } = await import('@orkestrel/guide')
	const { requireValue } = await import('@orkestrel/test')
	const {
		buildPrefixMessages,
		checkAdapterRank,
		createCortex,
		createCortexDispatcher,
		createCortexIntake,
		createCortexRecallBridge,
		createCortexResidency,
		isCortexError,
	} = await import('@src/core')
	const { buildTestProvider } = await import('./setup.js')
	const { describe, expect, it } = await import('vitest')

	const manifest = parseJSON(requireValue(files['package.json'], 'Missing inventory: package.json'))
	if (!isRecord(manifest)) throw new Error('Invalid package manifest: package.json')

	it('lists at least one guide in the manifest', () => {
		expect(report.input).toEqual([])
		expect(rows.length).toBeGreaterThan(0)
		expect(rows.map((row) => row.entry.spec)).toContain(GUIDE_SPEC)
	})

	it('opens the README with the guide tagline', () => {
		expect(manifest.name).toBe(PACKAGE_NAME)
		expect(report.pitch).toEqual([])
	})

	describe.for(rows)('$entry.concept', ({ entry, guide, source }) => {
		it('uses only listed fence languages', () => {
			expect(report.fences.filter((finding) => finding.spec === entry.spec)).toEqual([])
		})

		it('extracts a non-empty documented surface', () => {
			expect(guide.surface().length).toBeGreaterThan(0)
		})

		it('carries a summary for every documented and declared symbol', () => {
			expect(guide.surface().filter((symbol) => symbol.summary === undefined)).toEqual([])
			expect(source.surface().filter((symbol) => symbol.summary === undefined)).toEqual([])
		})

		it('re-exports every direct declaration', () => {
			expect(findMissingSymbols(source.exports(), source.surface())).toEqual([])
		})

		it('re-exports only direct declarations', () => {
			expect(findMissingSymbols(source.surface(), source.exports())).toEqual([])
		})

		it('documents every barrel export', () => {
			expect(findMissingSymbols(source.surface(), guide.surface())).toEqual([])
		})

		it('documents only barrel exports', () => {
			expect(findMissingSymbols(guide.surface(), source.surface())).toEqual([])
		})

		it('exposes no hidden module-scope declarations', () => {
			expect(source.hidden().map(computeSymbolKey)).toEqual([])
		})

		it('documents a populated method group', () => {
			expect(report.sections.filter((finding) => finding.spec === entry.spec)).toEqual([])
		})

		it('keeps behavioral interfaces and implementing classes in parity', () => {
			expect(report.methods.filter((finding) => finding.spec === entry.spec)).toEqual([])
			expect(report.declarations.filter((finding) => finding.spec === entry.spec)).toEqual([])
		})

		it('keeps every compared summary and signature equal to its source', () => {
			expect(report.drift.filter((finding) => finding.spec === entry.spec)).toEqual([])
		})

		it('documents an example for every Surface function', () => {
			expect(report.examples.fences.filter((finding) => finding.spec === entry.spec)).toEqual([])
			expect(report.examples.functions.filter((finding) => finding.spec === entry.spec)).toEqual([])
		})

		it('documents an example for every method', () => {
			expect(report.examples.methods.filter((finding) => finding.spec === entry.spec)).toEqual([])
		})

		it('imports only real exports in every ```ts fence', () => {
			expect(report.imports.filter((finding) => finding.spec === entry.spec)).toEqual([])
		})

		it('resolves every relative link', () => {
			expect(report.links.filter((finding) => finding.spec === entry.spec)).toEqual([])
		})

		it('links only to test files that exist', () => {
			expect(report.tests.filter((finding) => finding.spec === entry.spec)).toEqual([])
		})
	})

	describe('flagship examples', () => {
		it('creates the closed five-contract intake, enforces rank limits, and builds prefix-stable messages', () => {
			const intake = createCortexIntake()
			expect(intake.contracts.length).toBe(5)
			intake.destroy()

			expect(() => checkAdapterRank(16)).not.toThrow()
			expect(() => checkAdapterRank(17)).toThrow()
			try {
				checkAdapterRank(17)
			} catch (error) {
				expect(isCortexError(error)).toBe(true)
			}

			const conversation = createConversation({ id: 'guide-conv' })
			const request = conversation.add({ role: 'user', content: 'Hello' })
			const assembled = buildPrefixMessages({
				conversation,
				system: 'Be concise.',
				messages: [request],
			})
			expect(assembled.state.id).toBe('guide-conv:system')
		})

		it('runs an eight-stage turn with deterministic narration, @orkestrel/program apply, and @orkestrel/workflow delegate', async () => {
			const memory = createMemory()
			const programs = createProgramManager()
			const runner = createWorkflowRunner()
			const rule = createRule(
				'allow-licensed',
				[createAtom('licensed', 'equals', true)],
				createAtom('eligible', 'equals', true),
			)
			const gate = createLogicalDefinition('gate-pass', 'Gate', [rule])
			const programDef = buildProgramDefinition('prog-guide', 'Guide Program', {
				id: 'qual-guide',
				name: 'Base Gate',
				passes: [gate],
			})
			const workflowDef: WorkflowDefinition = {
				id: 'wf-guide',
				name: 'Guide Workflow',
				phases: [
					{
						id: 'p1',
						name: 'Phase 1',
						tasks: [{ id: 't1', name: 'Acknowledge' }],
					},
				],
			}
			const applyJson = JSON.stringify({
				intake: 1,
				contract: 'orkestrel.reason-plan/v1',
				value: { kind: 'apply', in: { licensed: 'true' }, skip: [], miss: [], defId: 'prog-guide' },
			})
			const turnJson = JSON.stringify({
				intake: 1,
				contract: 'orkestrel.turn-step/v1',
				value: { budget: null, route: 'delegate', target: 'wf-guide', why: 'agent_policy' },
			})
			const cortex = createCortex({
				provider: buildTestProvider([applyJson, turnJson], []),
				memory,
				programs,
				runner,
				registry: new Map([['prog-guide', programDef]]),
				workflows: new Map([['wf-guide', workflowDef]]),
			})
			try {
				const conversation = createConversation({ id: 'guide-turn' })
				const firstReq = conversation.add({ role: 'user', content: 'Check license true.' })
				const first = await cortex.generate(
					{ conversation, request: firstReq, system: 'Plan.' },
					{ contract: 'reason' },
				)
				expect(first.status).toBe('completed')
				expect(first.dispatch?.contract).toBe('reason')

				const secondReq = conversation.add({ role: 'user', content: 'Delegate wf-guide.' })
				const second = await cortex.generate(
					{ conversation, request: secondReq, system: 'Route.' },
					{ contract: 'turn' },
				)
				expect(second.status).toBe('completed')
				expect(second.workflow?.status).toBe('completed')

				const bridge = createCortexRecallBridge(memory)
				expect((await bridge.collect({ subjects: ['absent'] })).raw.claims).toStrictEqual([])

				const dispatcher = createCortexDispatcher({ memory, programs })
				expect(dispatcher.intake.contracts.length).toBe(5)
				dispatcher.destroy()

				const residency = createCortexResidency({
					budget: createBudget<number>({ max: 100, consumer: (value) => value }),
				})
				await residency.enter('inspect')
				expect(residency.mode).toBe('inspect')
			} finally {
				await cortex.destroy()
				await runner.destroy()
				programs.destroy()
				await memory.destroy()
			}
		})
	})
})
