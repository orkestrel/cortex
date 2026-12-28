import { IndexedDBDriver } from '@orkestrel/database/browser'
import { captureError } from '@orkestrel/test'
import {
	CORTEX_BROWSER_IDLE,
	CortexBrowser,
	createBrowserDatabase,
	createCortexBrowser,
} from '@src/browser'
import { isCortexError } from '@src/core'
import { describe, expect, it } from 'vitest'

describe('createBrowserDatabase', () => {
	it('creates an IndexedDBDriver for default and custom names', async () => {
		const defaultDriver = createBrowserDatabase()
		const customDriver = createBrowserDatabase({ name: 'cortex-custom-db' })
		expect(defaultDriver).toBeInstanceOf(IndexedDBDriver)
		expect(customDriver).toBeInstanceOf(IndexedDBDriver)
		await defaultDriver.close()
		await customDriver.close()
	})

	it('returns an injected driver verbatim', async () => {
		const driver = new IndexedDBDriver('cortex-injected-db')
		expect(createBrowserDatabase({ name: 'cortex-injected-db', driver })).toBe(driver)
		await driver.close()
	})

	it('throws a CortexError with code ARGUMENT for blank names', () => {
		const thrown = captureError(() => createBrowserDatabase({ name: '   ' }))
		expect(isCortexError(thrown)).toBe(true)
		expect(thrown).toMatchObject({ code: 'ARGUMENT' })
	})
})

describe('createCortexBrowser', () => {
	it('wires IndexedDB storage and default idle timeout without spawning a probe', async () => {
		const runtime = createCortexBrowser({
			database: { name: 'cortex-factory-db' },
			cortex: {
				provider: {
					id: 'stub-provider',
					name: 'Stub',
					model: 'stub-1',
					generate: async () => ({ content: 'ok' }),
					stream: async function* () {
						yield { channel: 'content', text: 'ok' }
						return { content: 'ok' }
					},
				},
			},
		})
		expect(runtime).toBeInstanceOf(CortexBrowser)
		expect(runtime.driver).toBeInstanceOf(IndexedDBDriver)
		expect(runtime.probe).toBeUndefined()
		expect(runtime.residency).toBeUndefined()
		expect(runtime.idle).toBe(CORTEX_BROWSER_IDLE)
		expect(runtime.cortex.memory).toBe(runtime.memory)
		await runtime.destroy()
	})
})
