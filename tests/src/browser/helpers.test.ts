import type { BrowserClaim } from '@orkestrel/probe/browser'
import {
	computeBrowserDigest,
	computeBrowserReceipt,
	isBrowserVerdict,
} from '@orkestrel/probe/browser'
import {
	CORTEX_BROWSER_MEMORY_FLOOR,
	buildSkippedStage,
	buildSkippedVerdict,
	matchesBrowserMemoryFloor,
	readDeviceMemory,
	resolveBrowserSkipReason,
} from '@src/browser'
import { describe, expect, it } from 'vitest'

describe('readDeviceMemory', () => {
	it('returns a finite deviceMemory reading from navigator', () => {
		const descriptor = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory')
		Object.defineProperty(navigator, 'deviceMemory', {
			configurable: true,
			value: 8,
		})
		try {
			expect(readDeviceMemory()).toBe(8)
		} finally {
			void (descriptor === undefined
				? Reflect.deleteProperty(navigator, 'deviceMemory')
				: Object.defineProperty(navigator, 'deviceMemory', descriptor))
		}
	})

	it('returns undefined when navigator deviceMemory is non-numeric or throws', () => {
		const descriptor = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory')
		Object.defineProperty(navigator, 'deviceMemory', {
			configurable: true,
			value: Number.NaN,
		})
		const nanReading = readDeviceMemory()
		Object.defineProperty(navigator, 'deviceMemory', {
			configurable: true,
			get: () => {
				throw new Error('restricted')
			},
		})
		try {
			expect(nanReading).toBeUndefined()
			expect(readDeviceMemory()).toBeUndefined()
		} finally {
			void (descriptor === undefined
				? Reflect.deleteProperty(navigator, 'deviceMemory')
				: Object.defineProperty(navigator, 'deviceMemory', descriptor))
		}
	})
})

describe('matchesBrowserMemoryFloor', () => {
	it.for([
		{ memory: undefined, expected: false },
		{ memory: Number.NaN, expected: false },
		{ memory: Number.POSITIVE_INFINITY, expected: false },
		{ memory: 0, expected: true },
		{ memory: -0, expected: true },
		{ memory: CORTEX_BROWSER_MEMORY_FLOOR, expected: true },
		{ memory: CORTEX_BROWSER_MEMORY_FLOOR + 0.5, expected: false },
		{ memory: 8, expected: false },
	])('returns $expected for memory $memory', ({ memory, expected }) => {
		expect(matchesBrowserMemoryFloor(memory)).toBe(expected)
	})

	it('respects an explicit floor override', () => {
		expect(matchesBrowserMemoryFloor(6, 6)).toBe(true)
		expect(matchesBrowserMemoryFloor(7, 6)).toBe(false)
	})
})

describe('resolveBrowserSkipReason', () => {
	it('returns a disabled skip message when probe is disabled', () => {
		expect(resolveBrowserSkipReason(false, 16)).toContain('disabled')
	})

	it('returns a memory skip message at or below the floor', () => {
		const message = resolveBrowserSkipReason(true, 4)
		expect(message).toContain('skipped')
		expect(message).toContain('4 GB')
	})

	it('returns undefined when enabled above the floor or when memory is unknown', () => {
		expect(resolveBrowserSkipReason(true, 8)).toBeUndefined()
		expect(resolveBrowserSkipReason(true, undefined)).toBeUndefined()
	})
})

describe('buildSkippedStage', () => {
	it('returns a frozen instrument issue targeting the first non-empty draft path', () => {
		const result = buildSkippedStage([{ path: 'src/app.ts', text: '' }], 'Browser probe skipped')
		expect(Object.isFrozen(result)).toBe(true)
		expect(result).toStrictEqual({
			stage: 'type',
			elapsed: 0,
			issues: [
				{
					origin: 'instrument',
					path: 'src/app.ts',
					message: 'Browser probe skipped',
				},
			],
		})
	})

	it('falls back to the project path when drafts are empty or blank', () => {
		const empty = buildSkippedStage([], 'skipped', 'virtual-project')
		const blank = buildSkippedStage([{ path: '', text: '' }], 'skipped', 'virtual-project')
		expect(empty.issues[0]?.path).toBe('virtual-project')
		expect(blank.issues[0]?.path).toBe('virtual-project')
	})
})

describe('buildSkippedVerdict', () => {
	it('builds an unproven frozen verdict without minting a receipt', async () => {
		const claim: BrowserClaim = {
			case: { files: [{ path: 'src/a.ts', text: 'export const X = 1\n' }] },
			control: {
				files: [{ path: 'src/a.ts', text: "export const X: number = 'no'\n" }],
				stage: 'type',
				reason: 'type mismatch must fail',
			},
		}
		const verdict = await buildSkippedVerdict(claim, 'Browser probe skipped: low memory', 'demo')
		const expectedDigest = await computeBrowserDigest({
			case: { files: claim.case.files },
			control: {
				files: claim.control.files,
				stage: claim.control.stage,
				reason: claim.control.reason,
			},
		})
		expect(Object.isFrozen(verdict)).toBe(true)
		expect(isBrowserVerdict(verdict)).toBe(true)
		expect(verdict.digest).toBe(expectedDigest)
		expect(verdict.toolchain).toStrictEqual({ typescript: 'skipped' })
		expect(verdict.project).toStrictEqual({ path: 'demo', digest: 'skipped' })
		expect(verdict.reason).toBe('type mismatch must fail')
		expect(verdict.receipt).toBeUndefined()
		expect(computeBrowserReceipt(verdict, 'type')).toBeUndefined()
	})

	it('omits reason when the supplied control reason is empty', async () => {
		const claim = {
			case: { files: [] },
			control: {
				files: [],
				stage: 'type' as const,
				reason: '',
			},
		}
		const verdict = await buildSkippedVerdict(claim, 'Browser probe skipped: disabled')
		expect('reason' in verdict).toBe(false)
		expect(verdict.project.path).toBe('es2022')
	})
})
