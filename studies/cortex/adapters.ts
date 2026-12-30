import type { JSONValue } from '@orkestrel/contract'
import { StudyError } from '@orkestrel/study'
import type { StudyDriverInterface, StudyJudgment } from '@orkestrel/study'
import type {
	StudyAdapterInterface,
	StudyAdjudication,
	StudyDriverOptions,
	StudyGradeTarget,
	StudyProgressTarget,
	StudyValidation,
} from '@orkestrel/study/server'
import { buildStudyReference } from '@orkestrel/study/server'
import { DELEGATION_ARMS } from './constants.js'
import { CortexStudyDriver } from './drivers.js'
import { evaluateStudyTarget, projectGoalProgress } from './helpers.js'
import { isDelegationAssertion, isDelegationGoalInput } from './validators.js'

/** Implements deterministic validation, execution, grading, and progress for Cortex studies. */
export class CortexStudyAdapter implements StudyAdapterInterface {
	validate(input: StudyValidation): void {
		if (input.definition.purpose === 'mechanism') {
			for (const criterion of input.rubric.criteria) {
				if (criterion.method !== 'state') {
					throw new StudyError(
						'CONFIG',
						`Delegation criterion ${criterion.id} must use method 'state', received ${criterion.method}`,
					)
				}
			}
		}
		for (const arm of input.definition.arms) {
			if (!DELEGATION_ARMS.some((allowed) => allowed === arm)) {
				throw new StudyError('CONFIG', `Unknown delegation arm: ${arm}`)
			}
		}
		for (const scenario of input.scenarios) {
			for (const goal of scenario.goals) {
				if (!isDelegationGoalInput(goal.input)) {
					throw new StudyError('CONFIG', `Invalid goal input at ${scenario.id}/${goal.id}`)
				}
			}
		}
		for (const criterion of input.rubric.criteria) {
			if (criterion.method !== 'state') {
				throw new StudyError('CONFIG', `Criterion ${criterion.id} must use deterministic 'state'`)
			}
			if (!isDelegationAssertion(criterion.assertion)) {
				throw new StudyError('CONFIG', `Invalid rubric assertion at ${criterion.id}`)
			}
		}
		if (input.profile.provider === undefined) {
			throw new StudyError('CONFIG', `Profile ${input.profile.name} must declare a provider`)
		}
	}

	driver(options: StudyDriverOptions): StudyDriverInterface {
		return new CortexStudyDriver(options)
	}

	grade(input: StudyAdjudication): readonly StudyJudgment[] {
		const judgments: StudyJudgment[] = []
		for (const attempt of input.attempts) {
			const rows = input.evidence[attempt.trial.id] ?? []
			for (const criterion of input.rubric.criteria) {
				if (criterion.scenario !== attempt.trial.scenario) continue
				const target: StudyGradeTarget = {
					trial: attempt.trial,
					criterion,
					attempt,
					evidence: rows,
				}
				const verdict = evaluateStudyTarget(target)
				judgments.push({
					trial: attempt.trial.id,
					criterion: criterion.id,
					verdict: verdict.verdict,
					method: verdict.method,
					reason: verdict.reason,
					references: verdict.references.map((reference) => buildStudyReference(target, reference)),
				})
			}
		}
		return judgments
	}

	progress(target: StudyProgressTarget): JSONValue {
		return projectGoalProgress(target.evidence, target.goal)
	}
}
