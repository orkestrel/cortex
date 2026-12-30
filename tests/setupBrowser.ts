import { isRecord, isString } from '@orkestrel/contract'
import { commands } from 'vitest/browser'

/** Holds the loopback URLs supplied by `configs/commands.ts` for real Chromium probe tests. */
export interface BrowserCompilerFixture {
	readonly origin: string
	readonly compilerUrl: string
	readonly libraryUrl: string
}

/**
 * Starts (or reuses) the loopback TypeScript 6 compiler server registered in `configs/commands.ts`.
 *
 * @returns The served compiler script URL and standard-library JSON map URL
 */
export async function acquireBrowserCompiler(): Promise<BrowserCompilerFixture> {
	const serve: unknown = Reflect.get(commands, 'serveCompiler')
	if (typeof serve !== 'function') {
		throw new Error('Vitest browser command serveCompiler is not registered')
	}
	const raw: unknown = await Reflect.apply(serve, commands, [])
	if (
		!isRecord(raw) ||
		!isString(raw['origin']) ||
		!isString(raw['compilerUrl']) ||
		!isString(raw['libraryUrl'])
	) {
		throw new Error('Vitest browser command serveCompiler returned an invalid fixture record')
	}
	return {
		origin: raw['origin'],
		compilerUrl: raw['compilerUrl'],
		libraryUrl: raw['libraryUrl'],
	}
}
