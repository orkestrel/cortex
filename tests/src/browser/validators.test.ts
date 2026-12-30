import { IndexedDBDriver } from '@orkestrel/database/browser'
import { createHostileValues } from '@orkestrel/test'
import { isBrowserProbeInstance, isDriverInterface, isNonBlankString } from '@src/browser'
import { describe, expect, it } from 'vitest'

describe('isNonBlankString', () => {
	it.for([
		{ value: 'cortex', expected: true },
		{ value: ' a ', expected: true },
		{ value: '', expected: false },
		{ value: '   \t\n', expected: false },
		{ value: 42, expected: false },
		{ value: null, expected: false },
		{ value: undefined, expected: false },
	])('returns $expected for value $value', ({ value, expected }) => {
		expect(isNonBlankString(value)).toBe(expected)
	})
})

describe('isDriverInterface', () => {
	it('accepts an IndexedDBDriver instance', () => {
		expect(isDriverInterface(new IndexedDBDriver('validator-driver-check'))).toBe(true)
	})

	it('accepts a custom driver carrying extra members', () => {
		expect(
			isDriverInterface({
				extra: 'allowed',
				open: async () => undefined,
				close: async () => undefined,
				read: async () => undefined,
				write: async () => undefined,
				insert: async () => undefined,
				delete: async () => false,
				keys: async () => [],
				scan: async function* () {
					yield* []
				},
				clear: async () => undefined,
			}),
		).toBe(true)
	})

	it.for([null, undefined, 'driver', 42, {}, { open: () => undefined }])(
		'rejects non-driver value %j',
		(value) => {
			expect(isDriverInterface(value)).toBe(false)
		},
	)

	it('returns false when a getter throws', () => {
		expect(
			isDriverInterface(
				Object.defineProperty({}, 'open', {
					get: () => {
						throw new Error('boom')
					},
				}),
			),
		).toBe(false)
	})
})

describe('isBrowserProbeInstance', () => {
	it('accepts a minimal probe instance with extra members', () => {
		expect(
			isBrowserProbeInstance({
				tag: 'custom',
				start: async () => undefined,
				inspect: async () => ({ stage: 'type', elapsed: 0, issues: [] }),
				prove: async () => ({
					id: '1',
					digest: 'd',
					toolchain: { typescript: '6.0.3' },
					project: { path: 'es2022', digest: 'p' },
					case: [],
					control: [],
					elapsed: 0,
				}),
				destroy: async () => undefined,
			}),
		).toBe(true)
	})

	it.for([null, undefined, 0, {}, { start: () => undefined, inspect: () => undefined }])(
		'rejects non-probe value %j',
		(value) => {
			expect(isBrowserProbeInstance(value)).toBe(false)
		},
	)

	it('returns false when reading a probe method throws', () => {
		expect(
			isBrowserProbeInstance(
				Object.defineProperty({}, 'start', {
					get: () => {
						throw new Error('boom')
					},
				}),
			),
		).toBe(false)
	})
})

describe('browser validator totality', () => {
	it.for([
		{ name: 'isNonBlankString', guard: isNonBlankString },
		{ name: 'isDriverInterface', guard: isDriverInterface },
		{ name: 'isBrowserProbeInstance', guard: isBrowserProbeInstance },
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
})
