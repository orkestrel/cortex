import { createBudget } from '@orkestrel/budget'
import { createSignal } from '@orkestrel/test'
import { createCortexResidency, isCortexError } from '@src/core'
import { describe, expect, it } from 'vitest'
import { captureAsyncError } from '../../../setup.js'

describe('CortexResidency', () => {
	it('transitions between chat, switch, and inspect in serialized order', async () => {
		const log: string[] = []
		const budget = createBudget<number>({ max: 1316, consumer: (n) => n })
		const residency = createCortexResidency({
			budget,
			transition: (mode, previous) => {
				log.push(`${previous}->${mode}`)
			},
		})
		await Promise.all([
			residency.enter('switch'),
			residency.enter('inspect'),
			residency.enter('chat'),
		])
		expect(residency.mode).toBe('chat')
		expect(log).toStrictEqual(['chat->switch', 'switch->inspect', 'inspect->chat'])
	})

	it('refuses transitions over budget or after abort', async () => {
		const budget = createBudget<number>({ max: 100, consumer: (n) => n })
		budget.consume(120)
		const residency = createCortexResidency({ budget })
		const overBudget = await captureAsyncError(() => residency.enter('inspect'))
		expect(isCortexError(overBudget)).toBe(true)
		expect(overBudget).toMatchObject({ code: 'RESIDENCY' })

		const controller = new AbortController()
		controller.abort('stop')
		const aborted = await captureAsyncError(() => residency.enter('switch', controller.signal))
		expect(isCortexError(aborted)).toBe(true)
		expect(aborted).toMatchObject({ code: 'ABORT' })
	})

	it('rolls back mode and transition hook when measure reports over budget', async () => {
		const calls: string[] = []
		const budget = createBudget<number>({ max: 100, consumer: (n) => n })
		const residency = createCortexResidency({
			budget,
			measure: () => ({
				total: 150,
				gpu: 100,
				host: 50,
				worker: 0,
				budget: 100,
				within: false,
			}),
			transition: (mode, previous) => {
				calls.push(`${previous}->${mode}`)
			},
		})
		const err = await captureAsyncError(() => residency.enter('inspect'))
		expect(isCortexError(err)).toBe(true)
		expect(err).toMatchObject({ code: 'RESIDENCY' })
		expect(residency.mode).toBe('chat')
		expect(calls).toStrictEqual(['chat->inspect', 'inspect->chat'])
	})

	it('leaves zero live abort listeners on settle or abort and keeps mode intact after failed transition', async () => {
		const budget = createBudget<number>({ max: 1000, consumer: (n) => n })
		const residency = createCortexResidency({ budget })
		const settledSignal = createSignal()
		await residency.enter('inspect', settledSignal.signal)
		expect(residency.mode).toBe('inspect')
		expect(settledSignal.count).toBe(0)

		const abortedSignal = createSignal()
		abortedSignal.controller.abort('stop')
		const aborted = await captureAsyncError(() => residency.enter('switch', abortedSignal.signal))
		expect(isCortexError(aborted)).toBe(true)
		expect(aborted).toMatchObject({ code: 'ABORT' })
		expect(residency.mode).toBe('inspect')
		expect(abortedSignal.count).toBe(0)

		const afterAbortSignal = createSignal()
		await residency.enter('chat', afterAbortSignal.signal)
		expect(residency.mode).toBe('chat')
		expect(afterAbortSignal.count).toBe(0)
	})
})
