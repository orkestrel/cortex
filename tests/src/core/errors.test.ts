import { CortexError, isCortexError, refuseCortexOption } from '@src/core'
import { describe, expect, it } from 'vitest'
import { captureSyncError, CustomCortexError } from '../../setup.js'

describe('CortexError', () => {
	it('brands instances and subclasses recognized by isCortexError', () => {
		const base = new CortexError('Rank exceeded.', { code: 'RANK', context: { rank: 32 } })
		const sub = new CustomCortexError('Closed.', { code: 'DESTROYED' })
		expect(base.name).toBe('CortexError')
		expect(base.code).toBe('RANK')
		expect(base.context).toStrictEqual({ rank: 32 })
		expect(isCortexError(base)).toBe(true)
		expect(isCortexError(sub)).toBe(true)
	})

	it('rejects plain errors, look-alikes, and transparent proxies', () => {
		const base = new CortexError('Bad option.', { code: 'ARGUMENT' })
		const proxy = new Proxy(base, {})
		const fake = Object.assign(new Error('fake'), { code: 'ARGUMENT' })
		expect(isCortexError(new Error('plain'))).toBe(false)
		expect(isCortexError(fake)).toBe(false)
		expect(isCortexError(proxy)).toBe(false)
		expect(isCortexError({ code: 'ARGUMENT' })).toBe(false)
		expect(isCortexError(null)).toBe(false)
	})

	it('converts option faults to ARGUMENT-coded CortexError', () => {
		const caught = captureSyncError(() =>
			refuseCortexOption({ reason: 'record', path: [], received: 42 }, 'Cortex'),
		)
		expect(isCortexError(caught)).toBe(true)
		expect(caught).toMatchObject({ code: 'ARGUMENT' })
	})
})
