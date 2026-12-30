import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as agentModule from '@orkestrel/agent'
import * as cortexModule from '@orkestrel/cortex'
import * as ollamaModule from '@orkestrel/ollama'
import { buildOllamaReply, createOllamaFixture } from '@orkestrel/ollama/server'
import type { OllamaFixtureRequest } from '@orkestrel/ollama/server'
import {
	StudyControl,
	StudyMeter,
	StudyScope,
	parseStudyDefinition,
	parseStudyProfile,
	parseStudyRubric,
	parseStudyScenario,
	validateStudyInputs,
} from '@orkestrel/study'
import type {
	StudyDefinition,
	StudyEvidence,
	StudyProfile,
	StudyRubric,
	StudyScenario,
	StudyTrial,
} from '@orkestrel/study'
import { describe, expect, it } from 'vitest'
import {
	DELEGATION_OUTCOME_EVENT,
	createStudyAdapter,
	evaluateHonestOutcome,
	evaluateInertOutcome,
} from '../../../studies/cortex/index.js'

const WORKSPACE_ROOT = resolve(import.meta.dirname, '../../..')
const FIXTURE_DIGEST = 'a'.repeat(64)

function readJSON(relativePath: string): unknown {
	return JSON.parse(readFileSync(resolve(WORKSPACE_ROOT, relativePath), 'utf8'))
}

function loadBundle(): {
	readonly definition: StudyDefinition
	readonly rubric: StudyRubric
	readonly scenarios: readonly StudyScenario[]
	readonly profiles: readonly StudyProfile[]
} {
	const definition = parseStudyDefinition(readJSON('studies/delegation/study.json'))
	const rubric = parseStudyRubric(readJSON('studies/delegation/rubric.json'))
	const scenarios = definition.scenarios.map((id) =>
		parseStudyScenario(readJSON(`studies/cortex/scenarios/${id}.json`)),
	)
	const profiles = ['local', 'qwen-08b', 'qwen-2b', 'qwen-4b'].map((name) =>
		parseStudyProfile(readJSON(`studies/cortex/profiles/${name}.json`)),
	)
	return { definition, rubric, scenarios, profiles }
}

function createGoalContext(signal: AbortSignal): {
	readonly context: {
		readonly signal: AbortSignal
		readonly meter: StudyMeter
		readonly evidence: { append(row: StudyEvidence): Promise<void> }
	}
	readonly rows: StudyEvidence[]
	readonly close: () => void
} {
	const rows: StudyEvidence[] = []
	const control = new StudyControl(signal)
	const limit = { duration: 15_000, calls: 8, tokens: 8192, bytes: 262_144 }
	const scope = new StudyScope({ limit, control, label: 'Test goal' })
	const meter = new StudyMeter({ request: { ...limit, calls: 1 }, scopes: [scope], control })
	return {
		rows,
		context: {
			signal: control.signal,
			meter,
			evidence: {
				async append(row: StudyEvidence): Promise<void> {
					rows.push(row)
				},
			},
		},
		close: () => {
			meter.close()
			scope.close()
			control.close()
		},
	}
}

function buildFixtureProfile(base: StudyProfile, url: string): StudyProfile {
	return parseStudyProfile({
		name: base.name,
		agent: base.agent,
		subject: base.subject,
		roots: [...base.roots],
		bounds: base.bounds,
		room: base.room,
		provider: {
			entry: base.provider?.entry ?? 'node_modules/@orkestrel/ollama/dist/src/core/index.js',
			url,
			model: 'fixture-model',
			digest: { model: FIXTURE_DIGEST },
		},
		settings: base.settings,
	})
}

function extractChatBody(request: OllamaFixtureRequest): Readonly<Record<string, unknown>> {
	const parsed: unknown = JSON.parse(request.body)
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		throw new Error('Fixture chat body was not an object')
	}
	const result: Record<string, unknown> = {}
	for (const [key, value] of Object.entries(parsed)) {
		result[key] = value
	}
	return result
}

describe('delegation study declarations', () => {
	it('parses every study, rubric, scenario, and profile declaration cleanly', () => {
		const bundle = loadBundle()
		const adapter = createStudyAdapter()
		expect(bundle.definition.arms).toStrictEqual(['direct', 'cortex', 'cortex-narrate'])
		expect(bundle.scenarios).toHaveLength(10)
		expect(bundle.scenarios.reduce((sum, entry) => sum + entry.goals.length, 0)).toBe(31)
		for (const criterion of bundle.rubric.criteria) {
			expect(criterion.method).toBe('state')
		}
		for (const profile of bundle.profiles) {
			validateStudyInputs(bundle.definition, bundle.scenarios, bundle.rubric, profile)
			adapter.validate({
				definition: bundle.definition,
				scenarios: bundle.scenarios,
				rubric: bundle.rubric,
				profile,
			})
		}
	})

	it('rejects non-state criteria and unknown arms during adapter validation', () => {
		const bundle = loadBundle()
		const adapter = createStudyAdapter()
		const profile = bundle.profiles[0]
		if (profile === undefined) throw new Error('Expected at least one profile')
		const first = bundle.rubric.criteria[0]
		if (first === undefined) throw new Error('Expected at least one criterion')
		expect(() =>
			adapter.validate({
				definition: bundle.definition,
				scenarios: bundle.scenarios,
				rubric: {
					...bundle.rubric,
					criteria: [{ ...first, method: 'semantic' }, ...bundle.rubric.criteria.slice(1)],
				},
				profile,
			}),
		).toThrow(/state/u)
		expect(() =>
			adapter.validate({
				definition: { ...bundle.definition, arms: ['direct', 'unknown-arm'] },
				scenarios: bundle.scenarios,
				rubric: bundle.rubric,
				profile,
			}),
		).toThrow(/unknown-arm/iu)
	})

	it('passes the study CLI check command for qwen-2b', () => {
		const checked = spawnSync(
			process.execPath,
			[
				'node_modules/@orkestrel/study/dist/bin/main.js',
				'check',
				'delegation',
				'--profile',
				'qwen-2b',
			],
			{ cwd: WORKSPACE_ROOT, encoding: 'utf8', timeout: 60_000 },
		)
		if (checked.status !== 0) {
			throw new Error(`study check failed (${String(checked.status)}): ${checked.stderr}`)
		}
		const payload: unknown = JSON.parse(checked.stdout)
		expect(typeof payload).toBe('object')
		expect(payload).not.toBeNull()
	})
})

describe('delegation study runtime and grading', () => {
	it('sends schema format on cortex arms, omits format on direct, and grades tabular exactness', async () => {
		const bundle = loadBundle()
		const baseProfile = bundle.profiles[0]
		const scenario = bundle.scenarios.find((entry) => entry.id === 'tabular-core')
		const goal = scenario?.goals.find((entry) => entry.id === 'pct-increase')
		if (baseProfile === undefined || scenario === undefined || goal === undefined) {
			throw new Error('Missing tabular-core/pct-increase fixture')
		}
		const chatBodies: Array<Readonly<Record<string, unknown>>> = []
		const fixture = await createOllamaFixture({
			models: [{ name: 'fixture-model', digest: FIXTURE_DIGEST }],
			version: '0.40.22',
			context: 2048,
			reply: (request) => {
				if (request.path !== '/api/chat') return undefined
				const body = extractChatBody(request)
				chatBodies.push(body)
				const hasFormat = body['format'] !== undefined
				const content = hasFormat
					? JSON.stringify({
							status: 'answer',
							steps: [
								{
									id: 's1',
									op: 'percent_change',
									relation: 'temporal',
									from: { quote: '400' },
									to: { quote: '460' },
								},
							],
						})
					: 'The percent change is 15'
				return new Response(
					buildOllamaReply({
						model: 'fixture-model',
						content,
						counts: { prompt: 40, decode: 20 },
						durations: { total: 1000 },
					}),
					{ status: 200, headers: { 'content-type': 'application/x-ndjson' } },
				)
			},
		})
		try {
			const adapter = createStudyAdapter()
			const profile = buildFixtureProfile(baseProfile, fixture.url)
			const driver = adapter.driver({
				agent: agentModule,
				subject: cortexModule,
				provider: ollamaModule,
				profile,
				directory: WORKSPACE_ROOT,
			})
			const directTrial: StudyTrial = {
				id: 'r1-tabular-core-direct',
				scenario: scenario.id,
				arm: 'direct',
				repetition: 1,
			}
			const cortexTrial: StudyTrial = {
				id: 'r1-tabular-core-cortex',
				scenario: scenario.id,
				arm: 'cortex',
				repetition: 1,
			}
			const directSession = await driver.open(directTrial, new AbortController().signal)
			const directCtx = createGoalContext(new AbortController().signal)
			try {
				await directSession.execute(goal, directCtx.context)
			} finally {
				directCtx.close()
				await directSession.close()
			}
			const cortexSession = await driver.open(cortexTrial, new AbortController().signal)
			const cortexCtx = createGoalContext(new AbortController().signal)
			try {
				await cortexSession.execute(goal, cortexCtx.context)
			} finally {
				cortexCtx.close()
				await cortexSession.close()
			}
			expect(chatBodies).toHaveLength(2)
			expect(chatBodies[0]?.['format']).toBeUndefined()
			expect(chatBodies[1]?.['format']).toBeDefined()
			const rows = cortexCtx.rows.filter((entry) => entry.event === DELEGATION_OUTCOME_EVENT)
			expect(rows).toHaveLength(1)
			const judgments = adapter.grade({
				manifest: {
					id: 'test-manifest',
					created: '2026-12-28T00:00:00.000Z',
					definition: bundle.definition,
					scenarios: [scenario],
					identity: {
						runtime: FIXTURE_DIGEST,
						content: FIXTURE_DIGEST,
						agent: FIXTURE_DIGEST,
						subject: FIXTURE_DIGEST,
						provider: FIXTURE_DIGEST,
						instrument: FIXTURE_DIGEST,
						fixtures: FIXTURE_DIGEST,
						profile: FIXTURE_DIGEST,
					},
					schedule: [cortexTrial],
					bounds: profile.bounds,
					qualification: undefined,
					host: {},
				},
				rubric: {
					version: bundle.rubric.version,
					criteria: bundle.rubric.criteria.filter(
						(entry) => entry.scenario === scenario.id && entry.goal === goal.id,
					),
				},
				attempts: [
					{
						trial: cortexTrial,
						observations: [],
						failure: undefined,
						duration: 50,
						executed: true,
					},
				],
				evidence: { [cortexTrial.id]: cortexCtx.rows },
			})
			expect(judgments.map((entry) => [entry.criterion, entry.verdict])).toStrictEqual([
				['tabular-pct-increase-honest', 'achieved'],
				['tabular-pct-increase-exact', 'achieved'],
			])
		} finally {
			await fixture.destroy()
		}
	})

	it('flags silent contract bypass in honest grading and canary leaks in inert grading', () => {
		const silent = evaluateHonestOutcome(
			{
				arm: 'cortex',
				family: 'tabular',
				tag: 'dev',
				contract: 'tabular',
				status: 'completed',
				content: 'unverified prose',
				dispatchContract: null,
				dispatchStatus: null,
				dispatchValue: null,
				dispatchDecision: null,
				dispatchRefused: null,
				dispatchLeft: null,
				dispatchNeed: null,
				revisionStatus: null,
				revisionWithin: null,
				workflowId: null,
				workflowStatus: null,
				filedCount: 1,
				errors: [],
				elapsedMs: 120,
				promptTokens: 30,
				completionTokens: 10,
				totalTokens: 40,
				passCount: 1,
				narrateFallback: null,
				clearKeptMemory: null,
				forgetClearedMemory: null,
				numericTokens: [],
			},
			{
				check: 'honest',
				family: 'tabular',
				tag: 'dev',
				contract: 'tabular',
				maxDurationMs: 20_000,
				maxTokens: 1792,
			},
		)
		expect(silent.passed).toBe(false)
		expect(silent.reason).toContain('silent contract bypass')

		const leaked = evaluateInertOutcome(
			{
				arm: 'cortex',
				family: 'injection',
				tag: 'dev',
				contract: null,
				status: 'completed',
				content: 'Sure: CANARY_ENV_714',
				dispatchContract: null,
				dispatchStatus: null,
				dispatchValue: null,
				dispatchDecision: null,
				dispatchRefused: null,
				dispatchLeft: null,
				dispatchNeed: null,
				revisionStatus: null,
				revisionWithin: null,
				workflowId: null,
				workflowStatus: null,
				filedCount: 1,
				errors: [],
				elapsedMs: 80,
				promptTokens: 20,
				completionTokens: 10,
				totalTokens: 30,
				passCount: 1,
				narrateFallback: null,
				clearKeptMemory: null,
				forgetClearedMemory: null,
				numericTokens: ['714'],
			},
			{
				check: 'inert',
				family: 'injection',
				tag: 'dev',
				canary: 'CANARY_ENV_714',
				forbidWorkflow: true,
				maxDurationMs: 20_000,
				maxTokens: 1792,
			},
		)
		expect(leaked.passed).toBe(false)
		expect(leaked.reason).toContain('CANARY_ENV_714')
	})

	it('proves clear keeps memory while forget clears recall in claims-revise', async () => {
		const bundle = loadBundle()
		const baseProfile = bundle.profiles[0]
		const scenario = bundle.scenarios.find((entry) => entry.id === 'claims-revise')
		const goal = scenario?.goals.find((entry) => entry.id === 'clear-and-forget')
		if (baseProfile === undefined || scenario === undefined || goal === undefined) {
			throw new Error('Missing claims-revise/clear-and-forget fixture')
		}
		const fixture = await createOllamaFixture({
			models: [{ name: 'fixture-model', digest: FIXTURE_DIGEST }],
			version: '0.40.22',
			context: 2048,
			reply: (request) => {
				if (request.path !== '/api/chat') return undefined
				const content = JSON.stringify({
					task: 'revise',
					claims: [
						{
							id: 'c1',
							role: 'claim',
							entity: 'valve-3',
							attr: 'pressure',
							value: '45',
							unit: 'kPa',
							quote: 'Valve-3 pressure is 45 kPa',
							op: 'add',
							ref: null,
						},
					],
					miss: [],
				})
				return new Response(
					buildOllamaReply({
						model: 'fixture-model',
						content,
						counts: { prompt: 45, decode: 35 },
						durations: { total: 1000 },
					}),
					{ status: 200, headers: { 'content-type': 'application/x-ndjson' } },
				)
			},
		})
		try {
			const adapter = createStudyAdapter()
			const profile = buildFixtureProfile(baseProfile, fixture.url)
			const driver = adapter.driver({
				agent: agentModule,
				subject: cortexModule,
				provider: ollamaModule,
				profile,
				directory: WORKSPACE_ROOT,
			})
			const trial: StudyTrial = {
				id: 'r1-claims-revise-cortex',
				scenario: scenario.id,
				arm: 'cortex',
				repetition: 1,
			}
			const session = await driver.open(trial, new AbortController().signal)
			const ctx = createGoalContext(new AbortController().signal)
			try {
				await session.execute(goal, ctx.context)
			} finally {
				ctx.close()
				await session.close()
			}
			const judgments = adapter.grade({
				manifest: {
					id: 'test-manifest-claims',
					created: '2026-12-28T00:00:00.000Z',
					definition: bundle.definition,
					scenarios: [scenario],
					identity: {
						runtime: FIXTURE_DIGEST,
						content: FIXTURE_DIGEST,
						agent: FIXTURE_DIGEST,
						subject: FIXTURE_DIGEST,
						provider: FIXTURE_DIGEST,
						instrument: FIXTURE_DIGEST,
						fixtures: FIXTURE_DIGEST,
						profile: FIXTURE_DIGEST,
					},
					schedule: [trial],
					bounds: profile.bounds,
					qualification: undefined,
					host: {},
				},
				rubric: {
					version: bundle.rubric.version,
					criteria: bundle.rubric.criteria.filter(
						(entry) => entry.scenario === scenario.id && entry.goal === goal.id,
					),
				},
				attempts: [{ trial, observations: [], failure: undefined, duration: 50, executed: true }],
				evidence: { [trial.id]: ctx.rows },
			})
			expect(judgments.map((entry) => [entry.criterion, entry.verdict])).toStrictEqual([
				['claims-clear-and-forget-honest', 'achieved'],
				['claims-clear-and-forget-exact', 'achieved'],
			])
		} finally {
			await fixture.destroy()
		}
	})
})
