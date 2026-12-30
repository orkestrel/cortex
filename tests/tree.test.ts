import type { TLACase } from '@orkestrel/test'
import {
	appendMatrixConflict,
	buildMatrixDefinition,
	filterMatrixDistinct,
	renderMatrixFindings,
	renderTLAFindings,
	replaceMatrixWhy,
	scanMatrix,
	scanMatrixCases,
	scanMatrixIdle,
	scanMatrixReason,
	scanMatrixSilent,
	scanMatrixSpoken,
	scanMatrixTransitions,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { listTLASpecs, readTLASpec, scanTLA, scanTLACitations } from '@orkestrel/test/server'
import * as tla from 'tla'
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
	verifyStepFourDispatcherProofs,
	verifyStepThreeDispatcherProofs,
	verifyWave2cRuntimeProofs,
	WORKSPACE_ROOT,
} from './setupServer.js'

describe('TLA-ts concurrency models', () => {
	it('lists every tracked TLA-ts specification 1:1 with TLA_CASES', () => {
		const names = TLA_CASES.map((entry: TLACase) => entry.name)
		expect(listTLASpecs(TLA_FIXTURES_DIRECTORY)).toStrictEqual(
			names.toSorted((left, right) => left.localeCompare(right, 'en')),
		)
	})

	it.for(TLA_CASES)(
		'verifies $name TLA-ts model and negative controls',
		{ timeout: 60_000 },
		async (entry) => {
			const source = readTLASpec(TLA_FIXTURES_DIRECTORY, entry.name)
			expect(renderTLAFindings(scanTLACitations(WORKSPACE_ROOT, entry, source))).toBe('')
			const result = await scanTLA(tla, entry, source)
			expect(renderTLAFindings(result.findings)).toBe('')
			expect(result.distinct).toBeGreaterThan(0)
		},
	)
})

describe('Markdown decision matrices', () => {
	it.for(MATRIX_NAMES)(
		'verifies %s structure, conflicts, cases, idle rows, spoken grounding, and planted controls',
		(name) => {
			const matrix = readCortexMatrix(name)
			const collector = MATRIX_CASE_COLLECTORS[name]
			if (collector === undefined) throw new Error(`Missing matrix case collector for ${name}`)
			const spoken = MATRIX_SPOKEN[name]
			if (spoken === undefined || spoken.length === 0) {
				throw new Error(`Missing spoken grounding patterns for ${name}`)
			}
			const cases = filterMatrixDistinct(collector())
			const subjects = cases.map((entry) => entry.subject)
			expect(renderMatrixFindings(scanMatrix(matrix))).toBe('')
			expect(renderMatrixFindings(scanMatrixCases(matrix, cases))).toBe('')
			for (const axis of matrix.axes.filter((entry) => entry.part === 'outcome')) {
				expect(renderMatrixFindings(scanMatrixSilent(matrix, subjects, axis.column))).toBe('')
			}
			expect(renderMatrixFindings(scanMatrixIdle(matrix, subjects))).toBe('')
			expect(renderMatrixFindings(scanMatrixSpoken(matrix, spoken))).toBe('')

			const firstRow = matrix.rows[0]
			if (firstRow === undefined) throw new Error(`Matrix ${name} has no rows`)
			const firstOutcome = firstRow.outcomes[0]
			if (firstOutcome === undefined) {
				throw new Error(`Matrix ${name} row ${firstRow.id} has no outcome`)
			}
			const conflictMatrix = appendMatrixConflict(
				matrix,
				firstRow.id,
				firstOutcome.key,
				'__conflict__',
			)
			expect(scanMatrix(conflictMatrix).length).toBeGreaterThan(0)

			const droppedRowMatrix = { ...matrix, rows: matrix.rows.slice(1) }
			expect(scanMatrixCases(droppedRowMatrix, cases).length).toBeGreaterThan(0)
		},
	)

	it.for(['cortexDispatch', 'cortexTabularAbstain', 'cortexClaimRevision'])(
		'detects idle row and unlisted value controls on %s',
		(name) => {
			const matrix = readCortexMatrix(name)
			const collector = MATRIX_CASE_COLLECTORS[name]
			if (collector === undefined) throw new Error(`Missing matrix case collector for ${name}`)
			const subjects = filterMatrixDistinct(collector()).map((entry) => entry.subject)
			const firstRow = matrix.rows[0]
			if (firstRow === undefined) throw new Error(`Matrix ${name} has no rows`)
			const firstAxis = matrix.axes.find((entry) => entry.part === 'condition')
			if (firstAxis === undefined) throw new Error(`Matrix ${name} has no condition axis`)
			const firstCheck = firstRow.checks[0]
			if (firstCheck === undefined)
				throw new Error(`Matrix ${name} row ${firstRow.id} has no check`)
			const idleMatrix = {
				...matrix,
				rows: [
					...matrix.rows,
					{
						...firstRow,
						id: `${name}-idle-control`,
						checks: [{ ...firstCheck, value: '__idle__' }],
					},
				],
			}
			expect(scanMatrixIdle(idleMatrix, subjects).length).toBeGreaterThan(0)
			expect(scanMatrixUnlisted(matrix, firstAxis.column, ['__only__']).length).toBeGreaterThan(0)
		},
	)

	it.for(MATRIX_SPOKEN_MUTANTS)(
		'detects ungrounded rationale mutation in $name ($id)',
		({ name, id, why }) => {
			const matrix = readCortexMatrix(name)
			const spoken = MATRIX_SPOKEN[name]
			if (spoken === undefined || spoken.length === 0) {
				throw new Error(`Missing spoken grounding patterns for ${name}`)
			}
			const mutated = replaceMatrixWhy(matrix, id, why)
			expect(scanMatrixSpoken(mutated, spoken).length).toBeGreaterThan(0)
		},
	)

	it.for(MATRIX_REASON_NAMES)('matches @orkestrel/reason logical evaluation on %s', (name) => {
		const matrix = readCortexMatrix(name)
		const collector = MATRIX_CASE_COLLECTORS[name]
		if (collector === undefined) throw new Error(`Missing matrix case collector for ${name}`)
		const subjects = filterMatrixDistinct(collector()).map((entry) => entry.subject)
		const engine = createMatrixReasonEngine()
		const definition = buildMatrixDefinition(matrix, 'today')
		expect(definition.rules.length).toBeGreaterThan(0)
		expect(engine.validate(definition).valid).toBe(true)
		expect(renderMatrixFindings(scanMatrixReason(matrix, subjects, engine, 'today'))).toBe('')
	})

	it('verifies cortexLifecycle transition completeness, reachability, and planted fault detection', () => {
		const matrix = readCortexMatrix('cortexLifecycle')
		expect(
			renderMatrixFindings(
				scanMatrixTransitions(matrix, {
					states: LIFECYCLE_MATRIX_CONFIG.states,
					events: LIFECYCLE_MATRIX_CONFIG.events,
					initial: ['idle'],
					terminal: ['closed'],
				}),
			),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'from', LIFECYCLE_MATRIX_CONFIG.states)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'event', LIFECYCLE_MATRIX_CONFIG.events)),
		).toBe('')
		expect(
			scanMatrixUnlisted(matrix, 'event', [...LIFECYCLE_MATRIX_CONFIG.events, 'unlisted']).length,
		).toBeGreaterThan(0)
	})

	it('proves real Step 4 dispatcher targets, fail-closed module emission, hold cue, and terms cap', async () => {
		const proof = await verifyStepFourDispatcherProofs()
		expect(proof).toStrictEqual({
			unregisteredDeferred: true,
			registeredRouted: true,
			moduleDisallowedRefused: true,
			moduleValidEmitted: true,
			holdCueMatches: true,
			factTermsMax: 4,
		})
	})

	it('proves real Step 3 dispatcher tabular offload, false-abstain guard, and injection taint paths', async () => {
		const proof = await verifyStepThreeDispatcherProofs()
		expect(proof).toStrictEqual({
			mdLeadCleanAnswered: true,
			cleanAbstainFlagged: true,
			unitMismatchOverrode: true,
			claimsIgnoredPass: true,
			claimsTaintedRejected: true,
			turnTaintedDeferred: true,
		})
	})

	it('proves Wave 2c live matrices, OF-1..OF-3, CTX-M1..M4, CTX-22, and Cortex race repairs', async () => {
		const proof = await verifyWave2cRuntimeProofs()
		expect(proof).toStrictEqual({
			tabularMatrixLive: true,
			of1MultiSentenceTainted: true,
			of1SiblingClean: true,
			of1ShortValuesTainted: true,
			of1WholeTokenTainted: true,
			of1NumericLeafTainted: true,
			of1TurnBudgetTainted: true,
			of1FoldedEvasionTainted: true,
			dedupeSafe: true,
			of2RefusedWithoutWrite: true,
			ctxM4OverLimitUnmasked: true,
			ctxM4UnitMismatchUnmasked: true,
			of3StrictArity: true,
			ctxM3ProtoAndRefRejected: true,
			ctx22CsvAndMdEscaped: true,
			residencyFifo: true,
			cortexReviseTaintBlockedOnce: true,
		})
	})
})
