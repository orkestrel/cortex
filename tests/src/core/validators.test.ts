import { createBudget } from '@orkestrel/budget'
import { createHostileValues } from '@orkestrel/test'
import {
	createCortexResidency,
	hasForbiddenKey,
	hasOnlyAllowedKeys,
	isCortexAdapterManifest,
	isCortexClaimEntry,
	isCortexClaimPayload,
	isCortexContractKey,
	isCortexError,
	isCortexErrorCode,
	isCortexLimitSpec,
	isCortexMode,
	isCortexModuleExport,
	isCortexModuleForm,
	isCortexModuleOp,
	isCortexModuleParam,
	isCortexModulePayload,
	isCortexModuleStep,
	isCortexNarrateMode,
	isCortexProbePort,
	isCortexProvenance,
	isCortexReasonCondition,
	isCortexReasonDeduction,
	isCortexReasonFact,
	isCortexReasonFactor,
	isCortexReasonPayload,
	isCortexReasonRule,
	isCortexReasonStep,
	isCortexResidency,
	isCortexStage,
	isCortexState,
	isCortexTabularCell,
	isCortexTabularPayload,
	isCortexTabularStep,
	isCortexTurnPayload,
	isCortexTurnRoute,
	isCortexTurnSpan,
} from '@src/core'
import { describe, expect, it } from 'vitest'

describe('core validators', () => {
	it('accepts declared enum literals and rejects unknowns', () => {
		expect(isCortexStage('prove')).toBe(true)
		expect(isCortexStage('verify')).toBe(false)
		expect(isCortexMode('inspect')).toBe(true)
		expect(isCortexMode('prove')).toBe(false)
		expect(isCortexState('active')).toBe(true)
		expect(isCortexState('running')).toBe(false)
		expect(isCortexContractKey('tabular')).toBe(true)
		expect(isCortexContractKey('other')).toBe(false)
		expect(isCortexProvenance('verified')).toBe(true)
		expect(isCortexErrorCode('RANK')).toBe(true)
		expect(isCortexErrorCode('CONCURRENCY')).toBe(true)
		expect(isCortexErrorCode('BUDGET')).toBe(true)
		expect(isCortexNarrateMode('deterministic')).toBe(true)
		expect(isCortexNarrateMode('model')).toBe(true)
		expect(isCortexNarrateMode('verbose')).toBe(false)
		expect(isCortexTurnRoute('delegate')).toBe(true)
		expect(isCortexTurnRoute('hold')).toBe(true)
		expect(isCortexTurnRoute('turn')).toBe(false)
	})

	it('detects forbidden computed keys recursively', () => {
		expect(hasForbiddenKey({ nested: [{ remaining: 5 }] })).toBe(true)
		expect(hasForbiddenKey({ withinLimit: true })).toBe(true)
		expect(hasForbiddenKey({ status: 'answer', steps: [] })).toBe(false)
	})

	it('validates tabular, reason, claim, and turn payloads strictly', () => {
		expect(
			isCortexTabularPayload({
				status: 'answer',
				steps: [
					{
						id: 's1',
						op: 'minus',
						relation: 'temporal',
						intent: 'change',
						from: { row: 'sales', col: '2020', quote: '100' },
						to: { row: 'sales', col: '2021', quote: '120' },
					},
				],
			}),
		).toBe(true)
		expect(
			isCortexTabularPayload({
				status: 'answer',
				steps: [
					{
						id: 's1',
						op: 'divide',
						relation: 'ratio',
						numerator: {
							source: 't1',
							table: 'ops',
							row: 'hits',
							col: 'q1',
							quote: '10',
							period: 'Q1',
							unit: 'count',
							scale: '1',
						},
						denominator: {
							source: 't1',
							table: 'ops',
							row: 'total',
							col: 'q1',
							quote: '20',
						},
					},
				],
			}),
		).toBe(true)
		expect(
			isCortexTabularPayload({
				status: 'abstain',
				reason: 'ambiguous_period',
				evidence: ['cell A'],
			}),
		).toBe(true)
		expect(
			isCortexTabularPayload({ status: 'abstain', reason: 'ambiguous', evidence: ['cell A'] }),
		).toBe(false)
		expect(
			isCortexTabularPayload({
				status: 'answer',
				steps: [
					{
						id: 's1',
						op: 'add',
						relation: 'comparison',
						numerator: { source: 'cell', row: 'a', col: 'q1', quote: '1' },
						denominator: { source: 'cell', row: 'b', col: 'q1', quote: '2' },
					},
				],
			}),
		).toBe(false)
		expect(
			isCortexTabularPayload({
				status: 'answer',
				steps: [
					{
						id: 's1',
						op: 'divide',
						relation: 'ratio',
						from: { source: 'cell', row: 'a', col: 'q1', quote: '1' },
						to: { source: 'cell', row: 'b', col: 'q1', quote: '2' },
					},
				],
			}),
		).toBe(false)
		expect(
			isCortexTabularPayload({
				status: 'answer',
				steps: [
					{
						id: 's1',
						op: 'add',
						relation: 'composite',
						from: { source: 'step', step: 's0' },
						to: { source: 'cell', table: 't1', row: 'b', col: 'q1', quote: '2' },
					},
				],
			}),
		).toBe(true)
		expect(isCortexTabularCell({ source: 'step' })).toBe(false)
		expect(
			isCortexTabularPayload({
				status: 'abstain',
				reason: 'ambiguous_period',
				evidence: [{ bad: 1 }],
			}),
		).toBe(false)
		expect(isCortexTabularPayload({ status: 'answer', steps: [], verdict: 'accept' })).toBe(false)

		expect(
			isCortexReasonPayload({
				kind: 'math',
				in: { a: '10', b: '5' },
				skip: [],
				miss: [],
				steps: [['sum', 'add', 'a', 'b']],
				out: 'sum',
			}),
		).toBe(true)
		expect(
			isCortexReasonPayload({
				kind: 'math',
				in: { a: '10' },
				skip: [],
				miss: [],
				factors: [{ id: 'f1', from: 'a', extra: true }],
			}),
		).toBe(false)

		expect(
			isCortexClaimPayload({
				task: 'ground',
				claims: [
					{
						id: 'c1',
						role: 'claim',
						entity: 'K2',
						attr: 'latency',
						value: '462',
						unit: 'ms',
						quote: 'latency 462 ms',
						op: null,
						ref: null,
					},
				],
				miss: [],
			}),
		).toBe(true)
		expect(
			isCortexClaimPayload({
				task: 'ground',
				claims: [
					{
						id: 'c1',
						role: 'claim',
						entity: 'K2',
						attr: 'latency',
						value: '462',
						unit: 'ms',
						quote: 'latency 462 ms',
						op: 'add',
						ref: null,
					},
				],
				miss: [],
			}),
		).toBe(false)
		expect(
			isCortexClaimPayload({
				task: 'revise',
				claims: [
					{
						id: 'c1',
						role: 'update',
						entity: 'K2',
						attr: 'latency',
						value: '1',
						unit: 'ms',
						quote: '1 ms',
						op: 'supersede',
						ref: 'missing',
					},
				],
				miss: [],
			}),
		).toBe(false)

		expect(
			isCortexTurnPayload({
				budget: { total: '2000', used: '500', need: '100', unit: 'tokens' },
				route: 'tool',
				target: 'skill.load',
				why: 'budget_check',
			}),
		).toBe(true)
		expect(
			isCortexTurnPayload({
				budget: null,
				route: 'direct',
				target: 'unexpected',
				why: 'prose',
			}),
		).toBe(false)
	})

	it('accepts manifests, limits, residency instances, and probe ports', () => {
		expect(
			isCortexAdapterManifest({
				name: 'tabular',
				contract: 'orkestrel.tabular-program/v1',
				digest: 'abc',
				rank: 8,
				bytes: 1024,
				base: 'base1',
			}),
		).toBe(true)
		expect(
			isCortexAdapterManifest({
				name: 'tabular',
				digest: 'abc',
				rank: 8,
				bytes: 1024,
				base: 'base1',
			}),
		).toBe(false)
		expect(
			isCortexAdapterManifest({
				name: 'tabular',
				contract: 'orkestrel.unknown/v1',
				digest: 'abc',
				rank: 8,
				bytes: 1024,
				base: 'base1',
			}),
		).toBe(false)
		expect(
			isCortexAdapterManifest({
				name: 'tabular',
				contract: 'orkestrel.tabular-program/v1',
				digest: 'abc',
				rank: 0,
				bytes: 1024,
				base: 'base1',
			}),
		).toBe(false)
		expect(
			isCortexAdapterManifest({
				name: 'tabular',
				contract: 'orkestrel.tabular-program/v1',
				digest: 'abc',
				rank: 8,
				bytes: -1,
				base: 'base1',
			}),
		).toBe(false)
		expect(isCortexLimitSpec({ field: 'pressure', value: 80, unit: 'kPa', op: 'to' })).toBe(true)
		const residency = createCortexResidency({
			budget: createBudget<number>({ max: 1316, consumer: (n) => n }),
		})
		expect(isCortexResidency(residency)).toBe(true)
		expect(
			isCortexResidency({
				mode: 'chat',
				budget: {},
				measure: async () => ({ total: 0, gpu: 0, host: 0, worker: 0, budget: 1, within: true }),
				enter: async () => undefined,
			}),
		).toBe(false)
		expect(
			isCortexProbePort({
				inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
				destroy: async () => undefined,
			}),
		).toBe(true)
	})

	it.for([
		{ name: 'isCortexError', guard: isCortexError },
		{ name: 'isCortexErrorCode', guard: isCortexErrorCode },
		{ name: 'isCortexStage', guard: isCortexStage },
		{ name: 'isCortexMode', guard: isCortexMode },
		{ name: 'isCortexNarrateMode', guard: isCortexNarrateMode },
		{ name: 'isCortexTurnRoute', guard: isCortexTurnRoute },
		{ name: 'isCortexState', guard: isCortexState },
		{ name: 'isCortexContractKey', guard: isCortexContractKey },
		{ name: 'isCortexProvenance', guard: isCortexProvenance },
		{ name: 'isCortexTabularCell', guard: isCortexTabularCell },
		{ name: 'isCortexTabularStep', guard: isCortexTabularStep },
		{ name: 'isCortexTabularPayload', guard: isCortexTabularPayload },
		{ name: 'isCortexReasonStep', guard: isCortexReasonStep },
		{ name: 'isCortexReasonCondition', guard: isCortexReasonCondition },
		{ name: 'isCortexReasonFactor', guard: isCortexReasonFactor },
		{ name: 'isCortexReasonRule', guard: isCortexReasonRule },
		{ name: 'isCortexReasonFact', guard: isCortexReasonFact },
		{ name: 'isCortexReasonDeduction', guard: isCortexReasonDeduction },
		{ name: 'isCortexReasonPayload', guard: isCortexReasonPayload },
		{ name: 'isCortexClaimEntry', guard: isCortexClaimEntry },
		{ name: 'isCortexClaimPayload', guard: isCortexClaimPayload },
		{ name: 'isCortexTurnSpan', guard: isCortexTurnSpan },
		{ name: 'isCortexTurnPayload', guard: isCortexTurnPayload },
		{ name: 'isCortexAdapterManifest', guard: isCortexAdapterManifest },
		{ name: 'isCortexLimitSpec', guard: isCortexLimitSpec },
		{ name: 'isCortexResidency', guard: isCortexResidency },
		{ name: 'isCortexProbePort', guard: isCortexProbePort },
		{ name: 'isCortexModuleForm', guard: isCortexModuleForm },
		{ name: 'isCortexModuleOp', guard: isCortexModuleOp },
		{ name: 'isCortexModuleParam', guard: isCortexModuleParam },
		{ name: 'isCortexModuleStep', guard: isCortexModuleStep },
		{ name: 'isCortexModuleExport', guard: isCortexModuleExport },
		{ name: 'isCortexModulePayload', guard: isCortexModulePayload },
	])('returns false without throwing on hostile values in $name', ({ name, guard }) => {
		for (const [index, value] of createHostileValues().entries()) {
			const outcome = { accepted: true }
			expect(
				() => {
					outcome.accepted = guard(value)
				},
				`${name} hostile[${String(index)}]`,
			).not.toThrow()
			expect(outcome.accepted, `${name} hostile[${String(index)}]`).toBe(false)
		}
	})

	it('returns booleans without throwing on hostile values in hasForbiddenKey', () => {
		for (const [index, value] of createHostileValues().entries()) {
			const outcome: { result: unknown } = { result: undefined }
			expect(
				() => {
					outcome.result = hasForbiddenKey(value)
				},
				`hasForbiddenKey hostile[${String(index)}]`,
			).not.toThrow()
			expect(typeof outcome.result, `hasForbiddenKey hostile[${String(index)}]`).toBe('boolean')
		}
	})

	it('detects computed, non-enumerable, deeply nested, and over-depth keys in hasForbiddenKey', () => {
		const computedKey = `${'ver'}${'dict'}`
		const deepForbiddenObject = {
			a: { b: { c: { d: { e: { f: { g: { h: { [computedKey]: 'accept' } } } } } } } },
		}
		const deepSafeObject = {
			a: { b: { c: { d: { e: { f: { g: { h: { i: { safe: true } } } } } } } } },
		}
		const deepArray = [[[[[[[[{ remaining: 42 }]]]]]]]]
		const nonEnum = Object.defineProperty({}, `${'del'}${'ta'}`, {
			value: 1,
			enumerable: false,
		})
		const nestedComputed = { wrapper: [{ [computedKey]: 'reject' }] }
		const nonEnumContainer = Object.defineProperty({}, 'box', {
			value: { [computedKey]: 'accept' },
			enumerable: false,
		})
		const nonEnumSafe = Object.defineProperty({}, 'box', {
			value: { safe: true },
			enumerable: false,
		})
		const nonEnumExtra = Object.defineProperty({ status: 'answer', steps: [] }, 'extra', {
			value: 1,
			enumerable: false,
		})
		const symbolExtra = { status: 'answer', steps: [], [Symbol('extra')]: 1 }
		expect(hasForbiddenKey({ [computedKey]: 'accept' })).toBe(true)
		expect(hasForbiddenKey(deepForbiddenObject)).toBe(true)
		expect(hasForbiddenKey(deepSafeObject)).toBe(true)
		expect(hasForbiddenKey(deepArray)).toBe(true)
		expect(hasForbiddenKey(nonEnum)).toBe(true)
		expect(hasForbiddenKey(nestedComputed)).toBe(true)
		expect(hasForbiddenKey(nonEnumContainer)).toBe(true)
		expect(hasForbiddenKey(nonEnumSafe)).toBe(false)
		expect(hasOnlyAllowedKeys(nonEnumExtra, ['status', 'steps'])).toBe(false)
		expect(hasOnlyAllowedKeys(symbolExtra, ['status', 'steps'])).toBe(false)
	})

	it('rejects empty or whitespace delegate targets and accepts tabular comparison relation', () => {
		expect(
			isCortexTurnPayload({
				budget: null,
				route: 'delegate',
				target: '',
				why: 'agent_policy',
			}),
		).toBe(false)
		expect(
			isCortexTurnPayload({
				budget: null,
				route: 'delegate',
				target: '   ',
				why: 'agent_policy',
			}),
		).toBe(false)
		expect(
			isCortexTurnPayload({
				budget: null,
				route: 'delegate',
				target: null,
				why: 'agent_policy',
			}),
		).toBe(false)
		expect(
			isCortexTurnPayload({
				budget: null,
				route: 'clarify',
				target: null,
				why: 'missing_input',
			}),
		).toBe(true)
		expect(
			isCortexTurnPayload({
				budget: null,
				route: 'tool',
				target: null,
				why: 'agent_policy',
			}),
		).toBe(false)
		expect(
			isCortexTurnPayload({
				budget: null,
				route: 'delegate',
				target: 'wf-1',
				why: 'agent_policy',
			}),
		).toBe(true)
		expect(
			isCortexTabularPayload({
				status: 'answer',
				steps: [
					{
						id: 's1',
						op: 'minus',
						relation: 'comparison',
						from: { row: 'a', col: 'q1', quote: '100' },
						to: { row: 'b', col: 'q1', quote: '125' },
					},
				],
			}),
		).toBe(true)
	})

	it('validates module-plan/v1 guards and rejects extra, forbidden, and non-finite fields', () => {
		expect(isCortexContractKey('module')).toBe(true)
		expect(isCortexModuleForm('numbers')).toBe(true)
		expect(isCortexModuleForm('any')).toBe(false)
		expect(isCortexModuleOp('select')).toBe(true)
		expect(isCortexModuleOp('eval')).toBe(false)
		expect(isCortexModuleParam({ name: 'x', form: 'number' })).toBe(true)
		expect(isCortexModuleParam({ name: 'x', form: 'number', extra: 1 })).toBe(false)
		expect(isCortexModuleStep({ id: 's1', op: 'literal', value: 4 })).toBe(true)
		expect(isCortexModuleStep({ id: 's1', op: 'literal', value: 'x'.repeat(32) })).toBe(true)
		expect(isCortexModuleStep({ id: 's1', op: 'literal', value: 'x'.repeat(33) })).toBe(false)
		expect(isCortexModuleStep({ id: 's99', op: 'literal', value: 4 })).toBe(false)
		expect(isCortexModuleStep({ id: 's1', op: 'literal', value: Number.NaN })).toBe(false)
		expect(
			isCortexModuleExport({
				name: 'outOfOrder',
				params: [],
				result: 'number',
				steps: [{ id: 's2', op: 'literal', value: 1 }],
				out: 's2',
			}),
		).toBe(false)
		expect(
			isCortexModuleExport({
				name: 'tooManySteps',
				params: [],
				result: 'number',
				steps: Array.from({ length: 13 }, (_, index) => ({
					id: `s${String(index + 1)}`,
					op: 'literal',
					value: index,
				})),
				out: 's13',
			}),
		).toBe(false)
		expect(
			isCortexModulePayload({
				module: 'clean-mod',
				exports: [
					{
						name: 'addTwo',
						params: [
							{ name: 'a', form: 'number' },
							{ name: 'b', form: 'number' },
						],
						result: 'number',
						steps: [{ id: 's1', op: 'add', left: 'a', right: 'b' }],
						out: 's1',
					},
				],
			}),
		).toBe(true)
		expect(
			isCortexModulePayload({
				module: 'clean-mod',
				exports: Array.from({ length: 3 }, (_, index) => ({
					name: `fn${String(index + 1)}`,
					params: [],
					result: 'number',
					steps: [{ id: 's1', op: 'literal', value: index }],
					out: 's1',
				})),
			}),
		).toBe(false)
		expect(
			isCortexModulePayload({
				module: 'clean-mod',
				exports: [],
			}),
		).toBe(false)
		expect(
			isCortexModulePayload({
				module: 'clean-mod',
				exports: [
					{
						name: 'addTwo',
						params: [],
						result: 'number',
						steps: [{ id: 's1', op: 'literal', value: 1 }],
						out: 's1',
						verdict: 'accept',
					},
				],
			}),
		).toBe(false)
		expect(
			isCortexTabularCell({
				source: 'cell',
				cell: { table: 'rev', row: 'sales', column: '2020' },
			}),
		).toBe(false)
		expect(
			isCortexModulePayload({
				module: 'bad\nmod',
				exports: [
					{
						name: 'addTwo',
						params: [],
						result: 'number',
						steps: [{ id: 's1', op: 'literal', value: 1 }],
						out: 's1',
					},
				],
			}),
		).toBe(false)
		expect(
			isCortexModulePayload({
				module: 'clean-mod',
				exports: [
					{
						name: '1badName',
						params: [],
						result: 'number',
						steps: [{ id: 's1', op: 'literal', value: 1 }],
						out: 's1',
					},
				],
			}),
		).toBe(false)
		expect(
			isCortexModulePayload({
				module: 'clean-mod',
				exports: [
					{
						name: 'addTwo',
						params: [{ name: 'a\\u0000', form: 'number' }],
						result: 'number',
						steps: [{ id: 's1', op: 'literal', value: 1 }],
						out: 's1',
					},
				],
			}),
		).toBe(false)
	})

	it('enforces CORTEX_REASON_IDENT_PATTERN on step ids and numeric/logic in keys without altering other kinds or operands', () => {
		// Step ids must match ASCII identifier syntax.
		expect(isCortexReasonStep(['t1', 'ceil', 'n1'])).toBe(true)
		expect(isCortexReasonStep(['n 1', 'ceil', 'n1'])).toBe(false)
		expect(isCortexReasonStep(['1n', 'ceil', 'n1'])).toBe(false)
		expect(isCortexReasonStep(['n1,', 'ceil', 'n1'])).toBe(false)
		// Operands remain governed by census refusal rather than admission pattern.
		expect(isCortexReasonStep(['t1', 'ceil', 'n1,'])).toBe(true)
		expect(isCortexReasonStep(['t1', 'add', 'n1', 'n 2'])).toBe(true)

		// math / quantitative / logical reject non-identifier `in` keys.
		expect(
			isCortexReasonPayload({
				kind: 'math',
				in: { 'n 1': '10' },
				skip: [],
				miss: [],
				steps: [['t1', 'ceil', 'n 1']],
				out: 't1',
			}),
		).toBe(false)
		expect(
			isCortexReasonPayload({
				kind: 'quantitative',
				in: { '1n': '10' },
				skip: [],
				miss: [],
				agg: 'sum',
				factors: [{ id: 'f-1', from: 'static', val: 1 }],
			}),
		).toBe(false)
		expect(
			isCortexReasonPayload({
				kind: 'logical',
				in: { 'n1,': '10' },
				skip: [],
				miss: [],
				rules: [],
			}),
		).toBe(false)
		// `from: 'static'` and non-ident `factors[*].id` / `rules[*].id` remain admitted.
		expect(
			isCortexReasonPayload({
				kind: 'quantitative',
				in: { alpha: '10' },
				skip: [],
				miss: [],
				agg: 'sum',
				factors: [{ id: 'f-1', from: 'static', val: 1 }],
			}),
		).toBe(true)
		// deductive and apply keep existing non-pattern `in` key admission.
		expect(
			isCortexReasonPayload({
				kind: 'deductive',
				in: { 'door-3': 'open' },
				skip: [],
				miss: [],
				facts: [],
				deductions: [],
			}),
		).toBe(true)
		expect(
			isCortexReasonPayload({
				kind: 'apply',
				in: { 'k-1': '10' },
				skip: [],
				miss: [],
				defId: 'def-1',
			}),
		).toBe(true)
	})
})
