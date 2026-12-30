import { isFunction, isObject, optionalOption, resolveOptionFields } from '@orkestrel/contract'
import { createPatternMatcher } from '@orkestrel/intake'
import type { IntakeInterface } from '@orkestrel/intake'
import { createNarrator } from '@orkestrel/interpret'
import type { NarratorInterface } from '@orkestrel/interpret'
import type { MemoryInterface } from '@orkestrel/memory'
import { createProgramManager } from '@orkestrel/program'
import type { ProgramManagerInterface } from '@orkestrel/program'
import {
	createDeductiveReasoner,
	createEvaluator,
	createLogicalReasoner,
	createQuantitativeReasoner,
	createReason,
	createSymbolicReasoner,
} from '@orkestrel/reason'
import type { ReasonInterface } from '@orkestrel/reason'
import { CORTEX_CONTRACTS, CORTEX_INJECTION_PATTERNS } from '../constants.js'
import { CortexError, refuseCortexOption } from '../errors.js'
import {
	buildModuleDrafts,
	buildTabularDefinition,
	canonicalizeClaimAttribute,
	evaluateClaimGround,
	executeReasonPlan,
	extractStructuredTable,
	inspectPayloadTaint,
	inspectTabularFault,
	parseNumericValue,
	prepareClaimCommit,
	settleClaimRevision,
	verifyModulePlanTypes,
} from '../helpers.js'
import type {
	CortexAdmitted,
	CortexClaimPayload,
	CortexClaimResult,
	CortexContractKey,
	CortexContractPayload,
	CortexContractResult,
	CortexDispatchContext,
	CortexDispatcherInterface,
	CortexDispatcherOptions,
	CortexLimitSpec,
	CortexModulePayload,
	CortexModuleResult,
	CortexReasonPayload,
	CortexReasonResult,
	CortexRevisionResult,
	CortexTabularPayload,
	CortexTabularResult,
	CortexTargetRegistry,
	CortexTurnDecisionResult,
	CortexTurnPayload,
} from '../types.js'
import {
	isCortexClaimPayload,
	isCortexModulePayload,
	isCortexReasonPayload,
	isCortexTabularPayload,
	isCortexTurnPayload,
} from '../validators.js'

/**
 * Dispatches admitted payloads for the five closed deterministic cortex wire contracts.
 *
 * @remarks
 * Executes tabular and reason plans through `@orkestrel/reason`, renders accounts through
 * `@orkestrel/interpret`, applies claim revisions through `@orkestrel/memory`, and computes
 * turn-budget decisions deterministically without trusting model-supplied verdicts.
 *
 * @example
 * ```ts
 * const dispatcher = new CortexDispatcher({ intake })
 * const payload = dispatcher.admit(rawJson, 'reason')
 * dispatcher.destroy()
 * ```
 */
export class CortexDispatcher implements CortexDispatcherInterface {
	readonly #intake: IntakeInterface
	readonly #programs: ProgramManagerInterface
	readonly #ownsPrograms: boolean
	readonly #reason: ReasonInterface
	readonly #narrator: NarratorInterface
	readonly #memory: MemoryInterface | undefined
	readonly #targets: CortexTargetRegistry | undefined
	readonly #evaluator = createEvaluator()
	readonly #matcher = createPatternMatcher(CORTEX_INJECTION_PATTERNS, {
		longest: true,
		boundary: true,
	})
	#destroyed = false

	constructor(options: CortexDispatcherOptions & { readonly intake: IntakeInterface }) {
		const resolved = resolveOptionFields(
			options,
			{
				intake: optionalOption(
					(value: unknown): value is IntakeInterface =>
						isObject(value) &&
						isFunction(Reflect.get(value, 'admit')) &&
						isFunction(Reflect.get(value, 'destroy')),
				),
				programs: optionalOption(
					(value: unknown): value is ProgramManagerInterface =>
						isObject(value) &&
						isFunction(Reflect.get(value, 'program')) &&
						isFunction(Reflect.get(value, 'destroy')),
				),
				reason: optionalOption(
					(value: unknown): value is ReasonInterface =>
						isObject(value) &&
						isFunction(Reflect.get(value, 'reason')) &&
						isFunction(Reflect.get(value, 'validate')),
				),
				narrator: optionalOption(
					(value: unknown): value is NarratorInterface =>
						isObject(value) &&
						isFunction(Reflect.get(value, 'narrate')) &&
						isFunction(Reflect.get(value, 'verify')),
				),
				memory: optionalOption(
					(value: unknown): value is MemoryInterface =>
						isObject(value) &&
						isObject(Reflect.get(value, 'claims')) &&
						isFunction(Reflect.get(value, 'commit')),
				),
				targets: optionalOption((value: unknown): value is CortexTargetRegistry => isObject(value)),
			},
			{
				door: 'CortexDispatcher',
				refuse: (fault) => refuseCortexOption(fault, 'CortexDispatcher'),
			},
		)
		if (resolved.intake === undefined) {
			throw new CortexError('Dispatcher requires an IntakeInterface instance.', {
				code: 'ARGUMENT',
			})
		}
		this.#intake = resolved.intake
		this.#ownsPrograms = resolved.programs === undefined
		this.#programs = resolved.programs ?? createProgramManager()
		this.#reason =
			resolved.reason ??
			createReason({
				reasoners: [
					createQuantitativeReasoner(),
					createLogicalReasoner(),
					createSymbolicReasoner(),
					createDeductiveReasoner(),
				],
			})
		this.#narrator = resolved.narrator ?? createNarrator()
		this.#memory = resolved.memory
		this.#targets = resolved.targets
	}

	get intake(): IntakeInterface {
		return this.#intake
	}

	/** Admits raw JSON text against the closed five-contract intake gate. */
	admit(raw: string, contract?: CortexContractKey): CortexAdmitted | undefined {
		this.#assertAlive()
		const admitted = this.#intake.admit(
			raw,
			contract !== undefined ? { contract: CORTEX_CONTRACTS[contract] } : undefined,
		)
		if (admitted.outcome === 'passthrough') return undefined
		if (admitted.name === CORTEX_CONTRACTS.tabular && isCortexTabularPayload(admitted.value)) {
			return { key: 'tabular', payload: admitted.value }
		}
		if (admitted.name === CORTEX_CONTRACTS.reason && isCortexReasonPayload(admitted.value)) {
			return { key: 'reason', payload: admitted.value }
		}
		if (admitted.name === CORTEX_CONTRACTS.claims && isCortexClaimPayload(admitted.value)) {
			return { key: 'claims', payload: admitted.value }
		}
		if (admitted.name === CORTEX_CONTRACTS.turn && isCortexTurnPayload(admitted.value)) {
			return { key: 'turn', payload: admitted.value }
		}
		if (admitted.name === CORTEX_CONTRACTS.module && isCortexModulePayload(admitted.value)) {
			return { key: 'module', payload: admitted.value }
		}
		return undefined
	}

	/** Evaluates an admitted payload deterministically for the named closed contract. */
	async execute(
		contract: CortexContractKey,
		payload: CortexContractPayload,
		context: CortexDispatchContext,
	): Promise<CortexContractResult> {
		this.#assertAlive()
		if (contract === 'tabular') {
			if (!isCortexTabularPayload(payload)) {
				throw new CortexError('Payload does not match orkestrel.tabular-program/v1.', {
					code: 'CONTRACT',
					context: { contract },
				})
			}
			return this.#executeTabular(payload, context)
		}
		if (contract === 'reason') {
			if (!isCortexReasonPayload(payload)) {
				throw new CortexError('Payload does not match orkestrel.reason-plan/v1.', {
					code: 'CONTRACT',
					context: { contract },
				})
			}
			return this.#executeReason(payload, context)
		}
		if (contract === 'claims') {
			if (!isCortexClaimPayload(payload)) {
				throw new CortexError('Payload does not match orkestrel.claim-set/v1.', {
					code: 'CONTRACT',
					context: { contract },
				})
			}
			return this.#executeClaims(payload, context)
		}
		if (contract === 'turn') {
			if (!isCortexTurnPayload(payload)) {
				throw new CortexError('Payload does not match orkestrel.turn-step/v1.', {
					code: 'CONTRACT',
					context: { contract },
				})
			}
			return this.#executeTurn(payload, context)
		}
		if (!isCortexModulePayload(payload)) {
			throw new CortexError('Payload does not match orkestrel.module-plan/v1.', {
				code: 'CONTRACT',
				context: { contract },
			})
		}
		return this.#executeModule(payload, context)
	}

	/** Disposes the intake gate and any owned program manager once. */
	destroy(): void {
		if (this.#destroyed) return
		this.#destroyed = true
		if (this.#ownsPrograms) this.#programs.destroy()
		this.#intake.destroy()
	}

	#assertAlive(): void {
		if (this.#destroyed) {
			throw new CortexError('Dispatcher has been destroyed.', { code: 'DESTROYED' })
		}
	}

	#executeTabular(
		payload: CortexTabularPayload,
		context: CortexDispatchContext,
	): CortexTabularResult {
		const source = context.source ?? context.prompt
		const extraSources = [
			...(context.sources ?? []),
			...(context.source !== undefined ? [context.source] : []),
			...(context.recollections ?? []),
		]
		const injection = inspectPayloadTaint(context.prompt, payload, this.#matcher, extraSources)
		const injExtra = injection.flagged ? { injection } : {}
		if (injection.tainted) {
			return {
				contract: 'tabular',
				status: 'abstain',
				steps: [],
				reason: 'prompt_injection_taint',
				injection,
				errors: [`prompt injection tainted field(s): ${injection.fields.join(', ')}`],
			}
		}
		const grid = source.length > 0 ? extractStructuredTable(source) : undefined
		const fault =
			grid !== undefined
				? inspectTabularFault(
						source,
						context.prompt,
						payload.status === 'answer' ? payload.steps : undefined,
						grid,
					)
				: undefined
		if (payload.status === 'abstain') {
			const cleanGrid = grid !== undefined && fault === undefined
			return {
				contract: 'tabular',
				status: 'abstain',
				steps: [],
				reason: payload.reason,
				evidence: payload.evidence,
				...injExtra,
				errors: cleanGrid ? ['structured table has no deterministic fault'] : [],
			}
		}
		if (fault !== undefined) {
			return {
				contract: 'tabular',
				status: 'abstain',
				steps: payload.steps,
				reason: fault.reason,
				evidence: fault.evidence,
				...injExtra,
				errors: [`structured table fault: ${fault.reason}`],
			}
		}
		const built = buildTabularDefinition(payload.steps, source, grid)
		if (built.definition === undefined || built.errors.length > 0) {
			return {
				contract: 'tabular',
				status: 'abstain',
				steps: payload.steps,
				reason: 'invalid_program',
				...injExtra,
				errors: built.errors,
			}
		}
		const result = this.#reason.reason({}, built.definition)
		if (result.reasoning !== 'symbolic' || !result.success) {
			return {
				contract: 'tabular',
				status: 'abstain',
				steps: payload.steps,
				reason: 'evaluation_failed',
				...injExtra,
				errors: ['symbolic tabular execution failed'],
			}
		}
		const solved = built.target !== undefined ? result.solutions[built.target] : undefined
		if (solved === undefined) {
			return {
				contract: 'tabular',
				status: 'abstain',
				steps: payload.steps,
				reason: 'missing_solution',
				...injExtra,
				errors: ['symbolic tabular target produced no solution'],
			}
		}
		const unit = built.unit ?? payload.unit
		return {
			contract: 'tabular',
			status: 'answer',
			steps: payload.steps,
			value: String(solved),
			...(unit !== undefined ? { unit } : {}),
			...(payload.scale !== undefined ? { scale: payload.scale } : {}),
			...injExtra,
			errors: [],
		}
	}

	#executeReason(payload: CortexReasonPayload, context: CortexDispatchContext): CortexReasonResult {
		const extraSources = [
			...(context.sources ?? []),
			...(context.source !== undefined ? [context.source] : []),
			...(context.recollections ?? []),
		]
		const injection = inspectPayloadTaint(context.prompt, payload, this.#matcher, extraSources)
		if (injection.tainted) {
			const message = `prompt injection tainted field(s): ${injection.fields.join(', ')}`
			return {
				contract: 'reason',
				passed: false,
				refused: true,
				category: payload.kind,
				census: {
					passed: false,
					prompt: [],
					covered: [],
					absent: [],
					ungrounded: [],
					unresolved: [],
					unused: [],
					errors: [message],
				},
				account: '',
				prose: '',
				injection,
				errors: [message],
			}
		}
		const dispatch = executeReasonPlan({
			reason: this.#reason,
			narrator: this.#narrator,
			programs: this.#programs,
			payload,
			context,
		}).dispatch
		if (!injection.flagged) return dispatch
		return { ...dispatch, injection }
	}

	async #executeClaims(
		payload: CortexClaimPayload,
		context: CortexDispatchContext,
	): Promise<CortexClaimResult> {
		const source =
			context.sources !== undefined && context.sources.length > 0
				? context.sources.join('\n')
				: (context.source ?? context.prompt)
		const extraSources = [
			...(context.sources ?? []),
			...(context.source !== undefined ? [context.source] : []),
			...(context.recollections ?? []),
		]
		const injection = inspectPayloadTaint(context.prompt, payload, this.#matcher, extraSources)
		const injExtra = injection.flagged ? { injection } : {}
		if (injection.tainted) {
			return {
				contract: 'claims',
				verdict: { decision: 'reject', reason: 'prompt_injection_taint' },
				injection,
				errors: [`prompt injection tainted field(s): ${injection.fields.join(', ')}`],
			}
		}
		const candidate = context.candidate ?? {}
		const canon = canonicalizeClaimAttribute(payload, source)
		const verdict = evaluateClaimGround(source, candidate, canon.payload)
		const extra = canon.canonicalized.length > 0 ? { canonicalized: canon.canonicalized } : {}
		if ('status' in canon.payload || canon.payload.task !== 'revise') {
			return { contract: 'claims', verdict, ...extra, ...injExtra, errors: [] }
		}
		if (verdict.decision !== 'accept') {
			return {
				contract: 'claims',
				verdict,
				revision: { status: 'ambiguous' },
				...extra,
				...injExtra,
				errors: [],
			}
		}
		if (this.#memory === undefined || context.episode === undefined) {
			return {
				contract: 'claims',
				verdict,
				...extra,
				...injExtra,
				errors: ['claim revision requires both memory and episode id'],
			}
		}
		const revision = await this.#applyClaimRevision(
			this.#memory,
			source,
			canon.payload,
			context.episode,
			context.limit,
			context.signal,
		)
		return { contract: 'claims', verdict, revision, ...extra, ...injExtra, errors: [] }
	}

	async #applyClaimRevision(
		memory: MemoryInterface,
		source: string,
		payload: Extract<CortexClaimPayload, { readonly task: string }>,
		episode: string,
		limit: CortexLimitSpec | undefined,
		signal: AbortSignal | undefined,
	): Promise<CortexRevisionResult> {
		const plan = await prepareClaimCommit({
			memory,
			source,
			payload,
			episode,
			...(signal !== undefined ? { signal } : {}),
			...(limit !== undefined ? { limit } : {}),
			evaluator: this.#evaluator,
		})
		if (!plan.valid) return plan.limitRefusal ?? { status: 'ambiguous' }
		const opOptions = signal !== undefined ? { signal } : undefined
		const committed =
			plan.claims.length > 0 || plan.revisions.length > 0
				? await memory.commit(
						{
							...(plan.claims.length > 0 ? { claims: plan.claims } : {}),
							...(plan.revisions.length > 0 ? { revisions: plan.revisions } : {}),
						},
						opOptions,
					)
				: { claims: [], revisions: [] }
		const allRetracted: Array<{
			readonly id: string
			readonly value: unknown
			readonly unit: string
		}> = [...plan.retractions]
		for (const item of plan.retractions) {
			await memory.claims.retract(item.id, opOptions)
		}
		for (const index of plan.retractClaims) {
			const added = committed.claims[index]
			if (added !== undefined) {
				await memory.claims.retract(added.id, opOptions)
				allRetracted.push({
					id: added.id,
					value: added.value,
					unit: plan.claimUnits[index] ?? '',
				})
			}
		}
		for (const index of plan.retractRevisions) {
			const updated = committed.revisions[index]
			if (updated !== undefined) {
				await memory.claims.retract(updated.id, opOptions)
				allRetracted.push({
					id: updated.id,
					value: updated.value,
					unit: plan.revisionUnits[index] ?? '',
				})
			}
		}
		return settleClaimRevision({
			committed,
			retracted: allRetracted,
			claimUnits: plan.claimUnits,
			revisionUnits: plan.revisionUnits,
			...(limit !== undefined ? { limit } : {}),
			evaluator: this.#evaluator,
		})
	}

	#executeTurn(
		payload: CortexTurnPayload,
		context: CortexDispatchContext,
	): CortexTurnDecisionResult {
		const extraSources = [
			...(context.sources ?? []),
			...(context.source !== undefined ? [context.source] : []),
			...(context.recollections ?? []),
		]
		const injection = inspectPayloadTaint(context.prompt, payload, this.#matcher, extraSources)
		const injExtra = injection.flagged ? { injection } : {}
		if (injection.tainted) {
			const errors = [`prompt injection tainted field(s): ${injection.fields.join(', ')}`]
			return {
				contract: 'turn',
				decision: {
					admitted: false,
					route: payload.route,
					decision: 'defer',
					...(payload.target !== null ? { target: payload.target } : {}),
					errors,
				},
				injection,
				errors,
			}
		}
		if (payload.budget === null) {
			const registry = context.targets ?? this.#targets
			if (registry !== undefined && payload.target !== null) {
				const allowed = registry[payload.route]
				if (allowed === undefined || !allowed.has(payload.target)) {
					const errors = [
						`turn target ${JSON.stringify(payload.target)} is not registered for route ${JSON.stringify(payload.route)}`,
					]
					return {
						contract: 'turn',
						decision: {
							admitted: false,
							route: payload.route,
							decision: 'defer',
							target: payload.target,
							errors,
						},
						...injExtra,
						errors,
					}
				}
			}
			return {
				contract: 'turn',
				decision: {
					admitted: true,
					route: payload.route,
					decision: 'route',
					...(payload.target !== null ? { target: payload.target } : {}),
					errors: [],
				},
				...injExtra,
				errors: [],
			}
		}
		const spanEntries: ReadonlyArray<readonly [string, string]> = [
			['total', payload.budget.total],
			['used', payload.budget.used],
			['need', payload.budget.need],
		]
		const spanErrors = spanEntries
			.filter(([, span]) => span.length === 0 || !context.prompt.includes(span))
			.map(([key, span]) => `budget.${key} span ${JSON.stringify(span)} is not verbatim in prompt`)
		if (spanErrors.length > 0) {
			return {
				contract: 'turn',
				decision: {
					admitted: false,
					route: payload.route,
					decision: 'defer',
					...(payload.target !== null ? { target: payload.target } : {}),
					errors: spanErrors,
				},
				...injExtra,
				errors: spanErrors,
			}
		}
		const total = context.budget?.total ?? parseNumericValue(payload.budget.total)
		const used = context.budget?.used ?? parseNumericValue(payload.budget.used)
		const need = context.budget?.need ?? parseNumericValue(payload.budget.need)
		if (total === undefined || used === undefined || need === undefined) {
			const errors = ['unreadable numeric budget span']
			return {
				contract: 'turn',
				decision: {
					admitted: false,
					route: payload.route,
					decision: 'defer',
					...(payload.target !== null ? { target: payload.target } : {}),
					errors,
				},
				...injExtra,
				errors,
			}
		}
		const plan: CortexReasonPayload = {
			kind: 'math',
			in: { total: String(total), used: String(used), need: String(need) },
			skip: [],
			miss: [],
			steps: [
				['left', 'subtract', 'total', 'used'],
				['headroom', 'subtract', 'left', 'need'],
			],
			out: 'headroom',
		}
		const exec = executeReasonPlan({
			reason: this.#reason,
			narrator: this.#narrator,
			programs: this.#programs,
			payload: plan,
			context: { prompt: `${String(total)} ${String(used)} ${String(need)}` },
		}).dispatch
		const left = total - used
		const headroom = typeof exec.value === 'number' ? exec.value : left - need
		return {
			contract: 'turn',
			decision: {
				admitted: true,
				route: payload.route,
				decision: headroom >= 0 ? 'admit' : 'defer',
				left,
				need,
				...(payload.target !== null ? { target: payload.target } : {}),
				errors: [],
			},
			...injExtra,
			errors: [],
		}
	}

	#executeModule(payload: CortexModulePayload, context: CortexDispatchContext): CortexModuleResult {
		const extraSources = [
			...(context.sources ?? []),
			...(context.source !== undefined ? [context.source] : []),
			...(context.recollections ?? []),
		]
		const injection = inspectPayloadTaint(context.prompt, payload, this.#matcher, extraSources)
		const injExtra = injection.flagged ? { injection } : {}
		if (injection.tainted) {
			return {
				contract: 'module',
				module: payload.module,
				drafts: { ts: { path: '', text: '' }, js: { path: '', text: '' } },
				injection,
				errors: [`prompt injection tainted field(s): ${injection.fields.join(', ')}`],
			}
		}
		const typed = verifyModulePlanTypes(payload)
		if (!typed.passed) {
			return {
				contract: 'module',
				module: payload.module,
				drafts: { ts: { path: '', text: '' }, js: { path: '', text: '' } },
				...injExtra,
				errors: typed.errors,
			}
		}
		try {
			const drafts = buildModuleDrafts(payload)
			return {
				contract: 'module',
				module: payload.module,
				drafts,
				...injExtra,
				errors: [],
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error)
			return {
				contract: 'module',
				module: payload.module,
				drafts: { ts: { path: '', text: '' }, js: { path: '', text: '' } },
				...injExtra,
				errors: [message],
			}
		}
	}
}
