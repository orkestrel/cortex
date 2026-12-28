import { createBudget } from '@orkestrel/budget'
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
})
