import { describe, expect, it } from 'vitest'
import { acquireBrowserCompiler } from './setupBrowser.js'

describe('tests setupBrowser helpers', () => {
	it('acquires loopback URLs for the TypeScript 6 compiler script and library map', async () => {
		const fixture = await acquireBrowserCompiler()
		expect(fixture.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/u)
		expect(fixture.compilerUrl).toBe(`${fixture.origin}/typescript.js`)
		expect(fixture.libraryUrl).toBe(`${fixture.origin}/ts-libs.json`)
	})
})
