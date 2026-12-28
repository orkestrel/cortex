import { createBudget } from '@orkestrel/budget'
import {
	createCortexResidency,
	hasForbiddenKey,
	isCortexAdapterManifest,
	isCortexClaimPayload,
	isCortexContractKey,
	isCortexErrorCode,
	isCortexLimitSpec,
	isCortexMode,
	isCortexProbePort,
	isCortexProvenance,
	isCortexReasonPayload,
	isCortexResidency,
	isCortexStage,
	isCortexState,
	isCortexTabularPayload,
	isCortexTurnPayload,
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
				digest: 'abc',
				rank: 8,
				bytes: 1024,
				base: 'base1',
			}),
		).toBe(true)
		expect(isCortexLimitSpec({ field: 'pressure', value: 80, unit: 'kPa', op: 'to' })).toBe(true)
		const residency = createCortexResidency({
			budget: createBudget<number>({ max: 1316, consumer: (n) => n }),
		})
		expect(isCortexResidency(residency)).toBe(true)
		expect(
			isCortexProbePort({
				inspect: async () => ({ stage: 'type', elapsed: 1, issues: [] }),
				destroy: async () => undefined,
			}),
		).toBe(true)
	})
})
