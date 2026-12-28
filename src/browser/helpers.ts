import { attempt, isFiniteNumber, isNonEmptyString, isObject } from '@orkestrel/contract'
import type { Draft, StageResult } from '@orkestrel/probe'
import type { BrowserClaim, BrowserVerdict } from '@orkestrel/probe/browser'
import { BROWSER_PROJECT_PATH, computeBrowserDigest } from '@orkestrel/probe/browser'
import { CORTEX_BROWSER_MEMORY_FLOOR } from './constants.js'

/**
 * Reads `navigator.deviceMemory` safely when the host exposes a finite gigabyte count.
 *
 * @returns The finite device memory value in gigabytes, or `undefined` when unavailable
 *
 * @example
 * ```ts
 * const memory = readDeviceMemory() // number | undefined
 * ```
 */
export function readDeviceMemory(): number | undefined {
	const result = attempt(() => {
		const nav = Reflect.get(globalThis, 'navigator')
		if (!isObject(nav)) return undefined
		const value = Reflect.get(nav, 'deviceMemory')
		return isFiniteNumber(value) ? value : undefined
	})
	return result.success ? result.value : undefined
}

/**
 * Checks whether a device memory reading falls at or below the browser probe floor.
 *
 * @param memory - Reported `navigator.deviceMemory` gigabyte count, or `undefined`
 * @param floor - Minimum floor in gigabytes; defaults to {@link CORTEX_BROWSER_MEMORY_FLOOR}
 * @returns True when `memory` is finite and less than or equal to `floor`
 *
 * @example
 * ```ts
 * matchesBrowserMemoryFloor(4) // true
 * matchesBrowserMemoryFloor(8) // false
 * ```
 */
export function matchesBrowserMemoryFloor(
	memory: number | undefined,
	floor: number = CORTEX_BROWSER_MEMORY_FLOOR,
): boolean {
	return isFiniteNumber(memory) && memory <= floor
}

/**
 * Picks the probe skip message when disabled or under the memory floor, or `undefined` when active.
 *
 * @param enabled - Whether the caller enabled the browser probe
 * @param memory - Reported `navigator.deviceMemory` gigabyte count, or `undefined`
 * @param floor - Minimum floor in gigabytes; defaults to {@link CORTEX_BROWSER_MEMORY_FLOOR}
 * @returns A human-readable skip reason when bypassed, or `undefined` when eligible to spawn
 *
 * @example
 * ```ts
 * resolveBrowserSkipReason(false, 8) // 'Browser probe skipped: probe is disabled'
 * resolveBrowserSkipReason(true, 8) // undefined
 * ```
 */
export function resolveBrowserSkipReason(
	enabled: boolean,
	memory: number | undefined,
	floor: number = CORTEX_BROWSER_MEMORY_FLOOR,
): string | undefined {
	if (!enabled) return 'Browser probe skipped: probe is disabled'
	if (matchesBrowserMemoryFloor(memory, floor)) {
		return `Browser probe skipped: device memory ${memory} GB is at or below the ${floor} GB floor`
	}
	return undefined
}

/**
 * Assembles an instrument-origin skipped stage result so unread checks never masquerade as clean.
 *
 * @param files - Candidate drafts passed to the skipped inspection
 * @param reason - Explanation recorded on the instrument issue
 * @param projectPath - Fallback workspace path when `files` is empty
 * @returns A frozen type-stage result carrying one instrument issue
 *
 * @example
 * ```ts
 * buildSkippedStage([], 'Browser probe skipped: probe is disabled').issues[0]?.origin // 'instrument'
 * ```
 */
export function buildSkippedStage(
	files: readonly Draft[],
	reason: string,
	projectPath: string = BROWSER_PROJECT_PATH,
): StageResult {
	const first = files[0]?.path
	const target = isNonEmptyString(first) ? first : projectPath
	return Object.freeze({
		stage: 'type',
		elapsed: 0,
		issues: Object.freeze([
			Object.freeze({
				origin: 'instrument',
				path: target,
				message: reason,
			}),
		]),
	})
}

/**
 * Assembles an unproven skipped browser verdict without minting a `probe-browser:` receipt.
 *
 * @param claim - Candidate claim whose case and control were skipped
 * @param reason - Explanation recorded on both skipped stage results
 * @param projectPath - Logical project label recorded on the verdict
 * @returns A frozen unproven verdict marked skipped on both toolchain and project digest
 *
 * @example
 * ```ts
 * const verdict = await buildSkippedVerdict(claim, 'Browser probe skipped: probe is disabled')
 * verdict.receipt // undefined
 * ```
 */
export async function buildSkippedVerdict(
	claim: BrowserClaim,
	reason: string,
	projectPath: string = BROWSER_PROJECT_PATH,
): Promise<BrowserVerdict> {
	const digest = await computeBrowserDigest({
		case: { files: claim.case.files },
		control: {
			files: claim.control.files,
			stage: claim.control.stage,
			reason: claim.control.reason,
		},
	})
	const caseResult = buildSkippedStage(claim.case.files, reason, projectPath)
	const controlResult = buildSkippedStage(claim.control.files, reason, projectPath)
	const basis: BrowserVerdict = {
		id: crypto.randomUUID(),
		digest,
		toolchain: Object.freeze({ typescript: 'skipped' }),
		project: Object.freeze({ path: projectPath, digest: 'skipped' }),
		...(isNonEmptyString(claim.control.reason) ? { reason: claim.control.reason } : {}),
		case: Object.freeze([caseResult]),
		control: Object.freeze([controlResult]),
		elapsed: 0,
	}
	return Object.freeze(basis)
}
