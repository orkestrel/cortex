import { describe, expect, it } from 'vitest'
import {
	createMatrixReasonEngine,
	LIFECYCLE_MATRIX_CONFIG,
	MATRIX_CASE_COLLECTORS,
	MATRIX_NAMES,
	MATRIX_REASON_NAMES,
	MATRIX_SPOKEN,
	MATRIX_SPOKEN_MUTANTS,
	readCortexMatrix,
	TLA_CASES,
	TLA_FIXTURES_DIRECTORY,
	WORKSPACE_ROOT,
} from './setupServer.js'

describe('tests setupServer helpers', () => {
	it('exports alphabetically sorted TLA_CASES and MATRIX_NAMES with valid directories', () => {
		expect(WORKSPACE_ROOT.length).toBeGreaterThan(0)
		expect(TLA_FIXTURES_DIRECTORY).toContain('tla')
		const tlaNames = TLA_CASES.map((entry) => entry.name)
		expect(tlaNames).toStrictEqual(
			tlaNames.toSorted((left, right) => left.localeCompare(right, 'en')),
		)
		expect(MATRIX_NAMES).toStrictEqual(
			MATRIX_NAMES.toSorted((left, right) => left.localeCompare(right, 'en')),
		)
		expect(MATRIX_REASON_NAMES).toStrictEqual(
			MATRIX_REASON_NAMES.toSorted((left, right) => left.localeCompare(right, 'en')),
		)
		expect(LIFECYCLE_MATRIX_CONFIG.states).toContain('idle')
		expect(LIFECYCLE_MATRIX_CONFIG.spoken.length).toBeGreaterThan(0)
		expect(MATRIX_SPOKEN_MUTANTS.length).toBeGreaterThan(0)
		expect(createMatrixReasonEngine()).toBeDefined()
	})

	it('reads every declared matrix and maps each matrix stem to a case collector and spoken rules', () => {
		for (const name of MATRIX_NAMES) {
			const matrix = readCortexMatrix(name)
			expect(matrix.rows.length).toBeGreaterThan(0)
			const collector = MATRIX_CASE_COLLECTORS[name]
			expect(collector).toBeDefined()
			if (collector === undefined) throw new Error(`Missing collector for ${name}`)
			expect(collector().length).toBeGreaterThan(0)
			const spoken = MATRIX_SPOKEN[name]
			expect(spoken).toBeDefined()
			if (spoken === undefined) throw new Error(`Missing spoken rules for ${name}`)
			expect(spoken.length).toBeGreaterThan(0)
		}
	})
})
