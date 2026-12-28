import { isFunction, isObject, optionalOption, resolveOptionFields } from '@orkestrel/contract'
import type { IntakeInterface } from '@orkestrel/intake'
import { createNarrator } from '@orkestrel/interpret'
import type { NarratorInterface } from '@orkestrel/interpret'
import type { MemoryInterface } from '@orkestrel/memory'
import {
	createCheck,
	createDeductiveReasoner,
	createDefinitionContract,
	createEvaluator,
	createLogicalReasoner,
	createQuantitativeReasoner,
	createReason,
	createSymbolicReasoner,
	projectResult,
	resultContract,
} from '@orkestrel/reason'
import type { Definition, ReasonInterface } from '@orkestrel/reason'
import { CORTEX_CONTRACTS } from '../constants.js'
import { CortexError, refuseCortexOption } from '../errors.js'
import {
	buildReasonPlan,
	buildTabularDefinition,
	evaluateClaimGround,
	normalizeUnit,
	parseNumericValue,
	renderReasonAccount,
	scanOperandCensus,
} from '../helpers.js'
import type {
	CortexClaimPayload,
	CortexClaimResult,
	CortexContractKey,
	CortexContractPayload,
	CortexContractResult,
	CortexDispatchContext,
	CortexDispatcherInterface,
	CortexDispatcherOptions,
	CortexLimitSpec,
	CortexReasonPayload,
	CortexReasonResult,
	CortexRevisionResult,
	CortexTabularPayload,
	CortexTabularResult,
	CortexTurnDecisionResult,
	CortexTurnPayload,
} from '../types.js'
import {
	isCortexClaimPayload,
	isCortexReasonPayload,
	isCortexTabularPayload,
	isCortexTurnPayload,
} from '../validators.js'

/**
 * Dispatches admitted payloads for the four closed deterministic cortex wire contracts.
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
	readonly #reason: ReasonInterface
	readonly #narrator: NarratorInterface
	readonly #memory: MemoryInterface | undefined
	readonly #definitionContract = createDefinitionContract()
	readonly #evaluator = createEvaluator()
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
	}

	get intake(): IntakeInterface {
		return this.#intake
	}

	admit(raw: string, contract?: CortexContractKey): CortexContractPayload | undefined {
		this.#assertAlive()
		const admitted = this.#intake.admit(
			raw,
			contract !== undefined ? { contract: CORTEX_CONTRACTS[contract] } : undefined,
		)
		if (admitted.outcome === 'passthrough') return undefined
		if (admitted.name === CORTEX_CONTRACTS.tabular && isCortexTabularPayload(admitted.value)) {
			return admitted.value
		}
		if (admitted.name === CORTEX_CONTRACTS.reason && isCortexReasonPayload(admitted.value)) {
			return admitted.value
		}
		if (admitted.name === CORTEX_CONTRACTS.claims && isCortexClaimPayload(admitted.value)) {
			return admitted.value
		}
		if (admitted.name === CORTEX_CONTRACTS.turn && isCortexTurnPayload(admitted.value)) {
			return admitted.value
		}
		return undefined
	}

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
		if (!isCortexTurnPayload(payload)) {
			throw new CortexError('Payload does not match orkestrel.turn-step/v1.', {
				code: 'CONTRACT',
				context: { contract },
			})
		}
		return this.#executeTurn(payload, context)
	}

	destroy(): void {
		if (this.#destroyed) return
		this.#destroyed = true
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
		if (payload.status === 'abstain') {
			return {
				contract: 'tabular',
				status: 'abstain',
				steps: [],
				reason: payload.reason,
				errors: [],
			}
		}
		const built = buildTabularDefinition(payload.steps, context.source)
		if (built.definition === undefined || built.errors.length > 0) {
			return {
				contract: 'tabular',
				status: 'abstain',
				steps: payload.steps,
				reason: 'invalid_program',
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
			errors: [],
		}
	}

	#executeReason(payload: CortexReasonPayload, context: CortexDispatchContext): CortexReasonResult {
		const census = scanOperandCensus(context.prompt, payload)
		if (!census.passed) {
			return {
				contract: 'reason',
				passed: false,
				refused: true,
				category: payload.kind,
				census,
				...(payload.out !== undefined ? { target: payload.out } : {}),
				account: '',
				prose: '',
				errors: census.errors,
			}
		}
		if (payload.kind === 'clarify') {
			return {
				contract: 'reason',
				passed: true,
				refused: true,
				category: 'clarify',
				census,
				projected: { status: 'clarify', miss: payload.miss, question: payload.question ?? '' },
				account: '',
				prose: payload.question ?? `Missing required values: ${payload.miss.join(', ')}.`,
				errors: [],
			}
		}
		const compiled = buildReasonPlan(payload, context.registry)
		if (compiled.definition === undefined || !this.#isValidDefinition(compiled.definition)) {
			return {
				contract: 'reason',
				passed: false,
				refused: true,
				category: payload.kind,
				census,
				...(compiled.target !== undefined ? { target: compiled.target } : {}),
				account: '',
				prose: '',
				errors: ['compiled definition failed validation contract'],
			}
		}
		const validation = this.#reason.validate(compiled.definition)
		if (!validation.valid) {
			return {
				contract: 'reason',
				passed: false,
				refused: true,
				category: payload.kind,
				census,
				...(compiled.target !== undefined ? { target: compiled.target } : {}),
				account: '',
				prose: '',
				errors: validation.errors,
			}
		}
		const result = this.#reason.reason(compiled.subject, compiled.definition)
		const projected = projectResult(result)
		if (!resultContract.is(projected)) {
			return {
				contract: 'reason',
				passed: false,
				refused: true,
				category: payload.kind,
				census,
				...(compiled.target !== undefined ? { target: compiled.target } : {}),
				projected,
				account: '',
				prose: '',
				errors: ['projected result failed resultContract validation'],
			}
		}
		const rendered = renderReasonAccount(this.#narrator, compiled.definition, result)
		const value = this.#extractReasonValue(result, compiled.target)
		const refused = !result.success || (result.reasoning === 'symbolic' && value === undefined)
		return {
			contract: 'reason',
			passed: true,
			refused,
			category: payload.kind,
			census,
			...(compiled.target !== undefined ? { target: compiled.target } : {}),
			...(value !== undefined ? { value } : {}),
			projected,
			account: rendered.account,
			prose: rendered.prose,
			errors: [],
		}
	}

	async #executeClaims(
		payload: CortexClaimPayload,
		context: CortexDispatchContext,
	): Promise<CortexClaimResult> {
		const source = context.source ?? context.prompt
		const candidate = context.candidate ?? {}
		const verdict = evaluateClaimGround(source, candidate, payload)
		if ('status' in payload || payload.task !== 'revise') {
			return { contract: 'claims', verdict, errors: [] }
		}
		if (this.#memory === undefined || context.episode === undefined) {
			return {
				contract: 'claims',
				verdict,
				errors: ['claim revision requires both memory and episode id'],
			}
		}
		const revision = await this.#applyClaimRevision(
			this.#memory,
			source,
			payload,
			context.episode,
			context.limit,
			context.signal,
		)
		return { contract: 'claims', verdict, revision, errors: [] }
	}

	async #applyClaimRevision(
		memory: MemoryInterface,
		source: string,
		payload: Extract<CortexClaimPayload, { readonly task: string }>,
		episode: string,
		limit: CortexLimitSpec | undefined,
		signal: AbortSignal | undefined,
	): Promise<CortexRevisionResult> {
		for (const entry of payload.claims) {
			if (entry.quote.length === 0 || !source.includes(entry.quote)) {
				return { status: 'ambiguous' }
			}
		}
		const opOptions = signal !== undefined ? { signal } : undefined
		const outcomes: Array<{
			readonly id: string
			readonly status: string
			readonly value: unknown
			readonly unit: string
		}> = []
		for (const entry of payload.claims) {
			if (entry.role === 'limit') continue
			const numeric = parseNumericValue(entry.value)
			const value = numeric !== undefined ? numeric : entry.value
			const incumbent = await memory.claims.claims({
				subject: entry.entity,
				field: entry.attr,
				...(opOptions ?? {}),
			})
			const active = incumbent.find(
				(claim) => claim.status === 'held' || claim.status === 'contested',
			)
			if (entry.op === 'retract') {
				if (active !== undefined) {
					await memory.claims.retract(active.id, opOptions)
					outcomes.push({
						id: active.id,
						status: 'retracted',
						value: active.value,
						unit: entry.unit,
					})
				}
				continue
			}
			if (entry.op === 'supersede' && active !== undefined) {
				const updated = await memory.claims.supersede(
					{ subject: entry.entity, field: entry.attr, value, episode },
					opOptions,
				)
				outcomes.push({
					id: updated.id,
					status: updated.status,
					value: updated.value,
					unit: entry.unit,
				})
				continue
			}
			const added = await memory.claims.add(
				{ subject: entry.entity, field: entry.attr, value, episode },
				opOptions,
			)
			outcomes.push({ id: added.id, status: added.status, value: added.value, unit: entry.unit })
		}
		const last = outcomes.length > 0 ? outcomes[outcomes.length - 1] : undefined
		if (last === undefined) return { status: 'ambiguous' }
		if (limit !== undefined && typeof last.value === 'number' && last.status !== 'retracted') {
			const limitUnit = normalizeUnit(limit.unit)
			const valueUnit = normalizeUnit(last.unit)
			if (limitUnit === undefined || valueUnit === undefined || limitUnit !== valueUnit) {
				return { status: 'mismatch', value: last.value, id: last.id }
			}
			const evaluated = this.#evaluator.evaluate(createCheck(limit.field, limit.op, limit.value), {
				[limit.field]: last.value,
			})
			const within =
				evaluated.state === 'met' ? true : evaluated.state === 'unmet' ? false : undefined
			const status = this.#normalizeRevisionStatus(last.status)
			return {
				status,
				value: last.value,
				id: last.id,
				...(within !== undefined ? { within } : {}),
			}
		}
		return { status: this.#normalizeRevisionStatus(last.status), value: last.value, id: last.id }
	}

	#executeTurn(
		payload: CortexTurnPayload,
		context: CortexDispatchContext,
	): CortexTurnDecisionResult {
		if (payload.budget === null) {
			return {
				contract: 'turn',
				decision: {
					admitted: true,
					route: payload.route,
					decision: 'route',
					...(payload.target !== null ? { target: payload.target } : {}),
					errors: [],
				},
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
		const exec = this.#executeReason(plan, {
			prompt: `${String(total)} ${String(used)} ${String(need)}`,
		})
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
			errors: [],
		}
	}

	#isValidDefinition(definition: Definition): boolean {
		return this.#definitionContract.is(definition)
	}

	#extractReasonValue(
		result: ReturnType<ReasonInterface['reason']>,
		target: string | undefined,
	): unknown {
		if (Array.isArray(result) || !result.success) return undefined
		if (result.reasoning === 'symbolic') {
			return target !== undefined ? result.solutions[target] : result.solutions
		}
		if (result.reasoning === 'quantitative') return result.value
		return result.derived
	}

	#normalizeRevisionStatus(status: string): CortexRevisionResult['status'] {
		if (
			status === 'held' ||
			status === 'contested' ||
			status === 'superseded' ||
			status === 'retracted'
		) {
			return status
		}
		return 'ambiguous'
	}
}
