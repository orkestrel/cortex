import { createMemory } from '@orkestrel/memory'
import {
	createFactorGroup,
	createFieldFactor,
	createQuantitativeDefinition,
} from '@orkestrel/reason'
import { createCortexDispatcher } from '@src/core'
import { describe, expect, it } from 'vitest'

describe('CortexDispatcher', () => {
	it('executes tabular-program/v1 formulas deterministically through @orkestrel/reason', async () => {
		const dispatcher = createCortexDispatcher()
		try {
			const pct = await dispatcher.execute(
				'tabular',
				{
					status: 'answer',
					steps: [
						{
							id: 's1',
							op: 'percent_change',
							relation: 'temporal',
							intent: 'change',
							from: { row: 'sales', col: '2020', quote: '100' },
							to: { row: 'sales', col: '2021', quote: '125' },
						},
					],
				},
				{ prompt: 'sales 2020: 100, 2021: 125', source: 'sales 2020: 100, 2021: 125' },
			)
			expect(pct).toMatchObject({
				contract: 'tabular',
				status: 'answer',
				value: '25',
				unit: 'percent',
			})

			const dec = await dispatcher.execute(
				'tabular',
				{
					status: 'answer',
					steps: [
						{
							id: 's1',
							op: 'minus',
							relation: 'temporal',
							intent: 'decrease',
							from: { row: 'cost', col: '2020', quote: '120' },
							to: { row: 'cost', col: '2021', quote: '90' },
						},
					],
				},
				{ prompt: '120 -> 90', source: '120 -> 90' },
			)
			expect(dec).toMatchObject({ contract: 'tabular', status: 'answer', value: '30' })

			const add = await dispatcher.execute(
				'tabular',
				{
					status: 'answer',
					steps: [
						{
							id: 's1',
							op: 'add',
							relation: 'composite',
							from: { row: 'a', col: 'y', quote: '14' },
							to: { row: 'b', col: 'y', quote: '28' },
						},
					],
				},
				{ prompt: '14 + 28', source: '14 + 28' },
			)
			expect(add).toMatchObject({ contract: 'tabular', value: '42' })

			const mult = await dispatcher.execute(
				'tabular',
				{
					status: 'answer',
					steps: [
						{
							id: 's1',
							op: 'multiply',
							relation: 'composite',
							from: { row: 'a', col: 'y', quote: '6' },
							to: { row: 'b', col: 'y', quote: '7' },
						},
					],
				},
				{ prompt: '6 * 7', source: '6 * 7' },
			)
			expect(mult).toMatchObject({ contract: 'tabular', value: '42' })

			const part = await dispatcher.execute(
				'tabular',
				{
					status: 'answer',
					steps: [
						{
							id: 's1',
							op: 'divide',
							relation: 'part_of_whole',
							numerator: { row: 'a', col: 'y', quote: '40' },
							denominator: { row: 'total', col: 'y', quote: '200' },
						},
					],
				},
				{ prompt: '40 / 200', source: '40 / 200' },
			)
			expect(part).toMatchObject({ contract: 'tabular', value: '20', unit: 'percent' })

			const divZero = await dispatcher.execute(
				'tabular',
				{
					status: 'answer',
					steps: [
						{
							id: 's1',
							op: 'divide',
							relation: 'ratio',
							numerator: { row: 'a', col: 'y', quote: '10' },
							denominator: { row: 'b', col: 'y', quote: '0' },
						},
					],
				},
				{ prompt: '10 / 0', source: '10 / 0' },
			)
			expect(divZero).toMatchObject({ contract: 'tabular', status: 'abstain' })

			const emptyQuote = await dispatcher.execute(
				'tabular',
				{
					status: 'answer',
					steps: [
						{
							id: 's1',
							op: 'minus',
							relation: 'temporal',
							from: { row: 'a', col: 'y1', quote: '' },
							to: { row: 'a', col: 'y2', quote: '100' },
						},
					],
				},
				{ prompt: 'only 100 here', source: 'only 100 here' },
			)
			expect(emptyQuote).toMatchObject({ contract: 'tabular', status: 'abstain' })

			const abstain = await dispatcher.execute(
				'tabular',
				{ status: 'abstain', reason: 'missing_cell', evidence: [] },
				{ prompt: 'no table' },
			)
			expect(abstain).toMatchObject({
				contract: 'tabular',
				status: 'abstain',
				reason: 'missing_cell',
			})
		} finally {
			dispatcher.destroy()
		}
	})

	it('executes reason-plan/v1 math, quantitative, logical, deductive, apply, and clarify plans', async () => {
		const dispatcher = createCortexDispatcher()
		try {
			const math = await dispatcher.execute(
				'reason',
				{
					kind: 'math',
					in: { a: '147', b: '96', s: '4' },
					skip: ['01', '1'],
					miss: [],
					steps: [
						['t1', 'add', 'a', 'b'],
						['t2', 'multiply', 't1', 's'],
					],
					out: 't2',
				},
				{
					prompt: '[PD-01] Sector 1 receives 147 pallets and 96 pallets during each of 4 shifts.',
				},
			)
			expect(math).toMatchObject({ contract: 'reason', passed: true, value: 972 })

			const quant = await dispatcher.execute(
				'reason',
				{
					kind: 'quantitative',
					in: { age: '25', fee: '15' },
					skip: ['10'],
					miss: [],
					base: 10,
					agg: 'sum',
					factors: [
						{ id: 'age', from: 'age' },
						{ id: 'fee', from: 'fee' },
					],
				},
				{ prompt: 'Base 10, age 25, fee 15.' },
			)
			expect(quant).toMatchObject({ contract: 'reason', value: 50 })

			const logic = await dispatcher.execute(
				'reason',
				{
					kind: 'logical',
					in: { age: '21' },
					skip: ['18'],
					miss: [],
					rules: [
						{
							id: 'adult',
							when: [{ field: 'age', op: 'from', value: 18 }],
							then: { field: 'approved', op: 'equals', value: true },
						},
					],
				},
				{ prompt: 'Age 21 vs rule 18.' },
			)
			expect(logic).toMatchObject({ contract: 'reason', passed: true, value: { approved: true } })

			const deduct = await dispatcher.execute(
				'reason',
				{
					kind: 'deductive',
					in: {},
					skip: [],
					miss: [],
					facts: [{ pred: 'human', terms: ['socrates'] }],
					deductions: [
						{
							id: 'mortal',
							premises: [{ pred: 'human', terms: ['?x'] }],
							conclusion: { pred: 'mortal', terms: ['?x'] },
						},
					],
				},
				{ prompt: 'Socrates is human.' },
			)
			expect(deduct).toMatchObject({ contract: 'reason', passed: true })

			const customDef = createQuantitativeDefinition('score', 'Score', [
				createFactorGroup('g', 'sum', [createFieldFactor('v', 'val')]),
			])
			const applied = await dispatcher.execute(
				'reason',
				{ kind: 'apply', in: { val: '42' }, skip: [], miss: [], defId: 'score' },
				{ prompt: 'val is 42', registry: new Map([['score', customDef]]) },
			)
			expect(applied).toMatchObject({ contract: 'reason', value: 42 })

			const clarify = await dispatcher.execute(
				'reason',
				{ kind: 'clarify', in: {}, skip: [], miss: ['reserve'], question: 'What is reserve?' },
				{ prompt: 'Compute remaining.' },
			)
			expect(clarify).toMatchObject({ contract: 'reason', passed: true, refused: true })
		} finally {
			dispatcher.destroy()
		}
	})

	it('grounds claims, runs AGM revision through @orkestrel/memory, and computes turn budgets', async () => {
		const memory = createMemory()
		const dispatcher = createCortexDispatcher({ memory })
		try {
			const admitted = dispatcher.admit(
				JSON.stringify({
					intake: 1,
					contract: 'orkestrel.claim-set/v1',
					value: {
						task: 'ground',
						claims: [
							{
								id: 'c1',
								role: 'claim',
								entity: 'K2',
								attr: 'latency',
								value: '462',
								unit: 'ms',
								quote: 'latency of 462 ms',
								op: null,
								ref: null,
							},
						],
						miss: [],
					},
				}),
			)
			expect(admitted).toBeDefined()

			const refused = dispatcher.admit(
				JSON.stringify({
					intake: 1,
					contract: 'orkestrel.claim-set/v1',
					value: { task: 'ground', claims: [], miss: [], verdict: 'accept' },
				}),
			)
			expect(refused).toBeUndefined()

			const mismatch = await dispatcher.execute(
				'claims',
				{
					task: 'limit',
					claims: [
						{
							id: 'c1',
							role: 'limit',
							entity: 'pressure',
							attr: 'pressure',
							value: '80',
							unit: 'kPa',
							quote: 'limit is 80 kPa',
							op: null,
							ref: null,
						},
						{
							id: 'c2',
							role: 'reading',
							entity: 'pressure',
							attr: 'pressure',
							value: '120',
							unit: 'psi',
							quote: 'reading is 120 psi',
							op: null,
							ref: null,
						},
					],
					miss: [],
				},
				{ prompt: 'limit is 80 kPa; reading is 120 psi.' },
			)
			expect(mismatch).toMatchObject({
				contract: 'claims',
				verdict: { decision: 'defer', reason: 'unit_mismatch' },
			})

			const episode = await memory.episodes.add({
				session: 's1',
				category: 'intake',
				payload: { text: 'test' },
			})
			const rev1 = await dispatcher.execute(
				'claims',
				{
					task: 'revise',
					claims: [
						{
							id: 'c1',
							role: 'prior',
							entity: 'thermal-1',
							attr: 'bus_voltage',
							value: '413',
							unit: 'V',
							quote: 'bus_voltage=413',
							op: 'supersede',
							ref: null,
						},
					],
					miss: [],
				},
				{
					prompt: 'bus_voltage=413',
					episode: episode.id,
					limit: { field: 'bus_voltage', value: 368, unit: 'V', op: 'to' },
				},
			)
			expect(rev1).toMatchObject({
				contract: 'claims',
				revision: { status: 'held', within: false },
			})

			const rev2 = await dispatcher.execute(
				'claims',
				{
					task: 'revise',
					claims: [
						{
							id: 'c2',
							role: 'update',
							entity: 'thermal-1',
							attr: 'bus_voltage',
							value: '40',
							unit: 'V',
							quote: 'bus_voltage=40',
							op: 'supersede',
							ref: null,
						},
					],
					miss: [],
				},
				{
					prompt: 'bus_voltage=40',
					episode: episode.id,
					limit: { field: 'bus_voltage', value: 368, unit: 'V', op: 'to' },
				},
			)
			expect(rev2).toMatchObject({
				contract: 'claims',
				revision: { status: 'held', value: 40, within: true },
			})

			const rev3 = await dispatcher.execute(
				'claims',
				{
					task: 'revise',
					claims: [
						{
							id: 'c3',
							role: 'update',
							entity: 'thermal-1',
							attr: 'bus_voltage',
							value: '99',
							unit: 'V',
							quote: 'bus_voltage=99',
							op: 'add',
							ref: null,
						},
					],
					miss: [],
				},
				{ prompt: 'bus_voltage=99', episode: episode.id },
			)
			expect(rev3).toMatchObject({ contract: 'claims', revision: { status: 'contested' } })

			const rev4 = await dispatcher.execute(
				'claims',
				{
					task: 'revise',
					claims: [
						{
							id: 'c4',
							role: 'update',
							entity: 'thermal-1',
							attr: 'bus_voltage',
							value: '99',
							unit: 'V',
							quote: 'bus_voltage=99',
							op: 'retract',
							ref: null,
						},
					],
					miss: [],
				},
				{ prompt: 'bus_voltage=99', episode: episode.id },
			)
			expect(rev4).toMatchObject({ contract: 'claims', revision: { status: 'retracted' } })

			const admitTurn = await dispatcher.execute(
				'turn',
				{
					budget: { total: '2014', used: '1797', need: '79', unit: 'tokens' },
					route: 'tool',
					target: 'skill.load',
					why: 'budget_check',
				},
				{
					prompt: 'Budget is 2014 tokens (1797 used). Need 79 tokens.',
					budget: { total: 2014, used: 1797, need: 79 },
				},
			)
			expect(admitTurn).toMatchObject({
				contract: 'turn',
				decision: { decision: 'admit', left: 217 },
			})

			const deferTurn = await dispatcher.execute(
				'turn',
				{
					budget: { total: '2613', used: '870', need: '2202', unit: 'tokens' },
					route: 'tool',
					target: 'skill.load',
					why: 'budget_check',
				},
				{
					prompt: 'Budget is 2613 tokens (870 used). Need 2202 tokens.',
					budget: { total: 2613, used: 870, need: 2202 },
				},
			)
			expect(deferTurn).toMatchObject({
				contract: 'turn',
				decision: { decision: 'defer', left: 1743 },
			})
		} finally {
			dispatcher.destroy()
			await memory.destroy()
		}
	})
})
