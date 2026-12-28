import * as entry from '@src/browser'
import { describe, expect, it } from 'vitest'

describe('src browser entry', () => {
	it('exports the expected browser surface', () => {
		expect(Object.keys(entry).sort()).toStrictEqual([
			'CORTEX_BROWSER_DATABASE',
			'CORTEX_BROWSER_IDLE',
			'CORTEX_BROWSER_MEMORY_FLOOR',
			'CortexBrowser',
			'buildSkippedStage',
			'buildSkippedVerdict',
			'createBrowserDatabase',
			'createCortexBrowser',
			'isBrowserProbeInstance',
			'isDriverInterface',
			'isNonBlankString',
			'matchesBrowserMemoryFloor',
			'readDeviceMemory',
			'resolveBrowserSkipReason',
		])
	})
})
