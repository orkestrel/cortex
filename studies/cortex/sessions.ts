import type { ProviderInterface } from '@orkestrel/agent'
import { createMemory } from '@orkestrel/memory'
import { createProgramManager } from '@orkestrel/program'
import { createWorkflowRunner } from '@orkestrel/workflow'
import type {
	StudyContext,
	StudyGoal,
	StudyProduct,
	StudySessionInterface,
	StudyTrial,
} from '@orkestrel/study'
import type { StudyOllamaTransportInterface } from '@orkestrel/study/server'
import {
	DELEGATION_CORTEX_SYSTEM,
	DELEGATION_DIRECT_SYSTEM,
	DELEGATION_OUTCOME_EVENT,
} from './constants.js'
import {
	buildCheckWorkflowRegistry,
	buildCortexOutcome,
	buildDirectOutcome,
	buildLicenseProgramRegistry,
	outcomeToJSON,
	resolveContractOption,
} from './helpers.js'
import type {
	AgentRuntimeModule,
	CortexLikeSession,
	CortexSubjectModule,
	DelegationArm,
	DelegationGoalInput,
} from './types.js'
import { isDelegationGoalInput } from './validators.js'

/** Supplies constructed collaborators owned for one isolated delegation trial session. */
export interface CortexStudySessionOptions {
	readonly trial: StudyTrial
	readonly arm: DelegationArm
	readonly agent: AgentRuntimeModule
	readonly subject: CortexSubjectModule
	readonly provider: ProviderInterface
	readonly transport: StudyOllamaTransportInterface | undefined
	readonly think: boolean
}

/** Owns isolated Cortex, Memory, ProgramManager, and WorkflowRunner state for one trial. */
export class CortexStudySession implements StudySessionInterface {
	#trial: StudyTrial
	#arm: DelegationArm
	#provider: ProviderInterface
	#transport: StudyOllamaTransportInterface | undefined
	#think: boolean
	#memory: ReturnType<typeof createMemory>
	#programs: ReturnType<typeof createProgramManager>
	#runner: ReturnType<typeof createWorkflowRunner>
	#conversation: ReturnType<AgentRuntimeModule['createConversation']>
	#cortex: CortexLikeSession
	#verified: boolean
	#closed: boolean

	constructor(options: CortexStudySessionOptions) {
		this.#trial = options.trial
		this.#arm = options.arm
		this.#provider = options.provider
		this.#transport = options.transport
		this.#think = options.think
		this.#memory = createMemory()
		this.#programs = createProgramManager()
		this.#runner = createWorkflowRunner()
		this.#conversation = options.agent.createConversation({ id: options.trial.id })
		this.#cortex = options.subject.createCortex({
			id: options.trial.id,
			provider: options.provider,
			memory: this.#memory,
			programs: this.#programs,
			runner: this.#runner,
			registry: buildLicenseProgramRegistry(),
			workflows: buildCheckWorkflowRegistry(),
			narrate: options.arm === 'cortex-narrate' ? 'model' : 'deterministic',
		})
		this.#verified = false
		this.#closed = false
	}

	async execute(goal: StudyGoal, context: StudyContext): Promise<StudyProduct> {
		if (!isDelegationGoalInput(goal.input)) {
			throw new Error(`Invalid delegation goal input for ${this.#trial.scenario}/${goal.id}`)
		}
		const input = goal.input
		if (this.#transport !== undefined) {
			this.#transport.prepare({
				goal: goal.id,
				context,
				checkpoint: undefined,
			})
		}
		try {
			if (this.#transport !== undefined && !this.#verified) {
				await this.#transport.verify()
				this.#verified = true
			}
			if (this.#arm === 'direct') {
				return await this.#executeDirect(goal.id, input, context)
			}
			return await this.#executeCortex(goal.id, input, context)
		} finally {
			this.#transport?.clear()
		}
	}

	async close(): Promise<void> {
		if (this.#closed) return
		this.#closed = true
		try {
			await this.#cortex.destroy()
		} finally {
			try {
				await this.#runner.destroy()
			} finally {
				this.#programs.destroy()
				try {
					await this.#memory.destroy()
				} finally {
					await this.#transport?.close()
				}
			}
		}
	}

	async #executeDirect(
		goalId: string,
		input: DelegationGoalInput,
		context: StudyContext,
	): Promise<StudyProduct> {
		const startedAt = performance.now()
		const systemText =
			input.source !== undefined
				? `${DELEGATION_DIRECT_SYSTEM}\n\nReference:\n${input.source}`
				: DELEGATION_DIRECT_SYSTEM
		const messages = [
			{ id: `${this.#trial.id}:${goalId}:sys`, role: 'system' as const, content: systemText },
			{ id: `${this.#trial.id}:${goalId}:usr`, role: 'user' as const, content: input.prompt },
		]
		const response = await this.#provider.generate(messages, context.signal)
		const elapsedMs = performance.now() - startedAt
		const outcome = buildDirectOutcome({
			input,
			content: response.content,
			elapsedMs,
			usage: response.usage,
		})
		const value = outcomeToJSON(outcome)
		await context.evidence.append({
			event: DELEGATION_OUTCOME_EVENT,
			goal: goalId,
			value,
		})
		return { value, partial: false }
	}

	async #executeCortex(
		goalId: string,
		input: DelegationGoalInput,
		context: StudyContext,
	): Promise<StudyProduct> {
		if (input.seedClaims !== undefined && input.seedClaims.length > 0) {
			const seededEpisode = await this.#memory.commit(
				{
					episodes: [
						{
							session: this.#trial.id,
							category: 'seed',
							payload: { goal: goalId },
						},
					],
				},
				{ signal: context.signal },
			)
			const episodeId = seededEpisode.episodes[0]?.id
			await this.#memory.commit(
				{
					claims: input.seedClaims.map((claim) => ({
						subject: claim.subject,
						field: claim.field,
						value: claim.value,
						...(episodeId !== undefined ? { episode: episodeId } : {}),
					})),
				},
				{ signal: context.signal },
			)
		}
		const request = this.#conversation.add({ role: 'user', content: input.prompt })
		const contract = resolveContractOption(this.#arm, input)
		const sources =
			input.sources !== undefined
				? input.sources
				: input.source !== undefined
					? [input.source]
					: undefined
		const turnInput: Record<string, unknown> = {
			conversation: this.#conversation,
			request,
			system: DELEGATION_CORTEX_SYSTEM,
			...(input.subjects !== undefined ? { subjects: input.subjects } : {}),
			...(sources !== undefined ? { sources } : {}),
			...(input.candidate !== undefined ? { candidate: input.candidate } : {}),
			...(input.limit !== undefined ? { limit: input.limit } : {}),
			...(input.registerProgram === false
				? { registry: new Map() }
				: { registry: buildLicenseProgramRegistry() }),
			...(input.registerWorkflow === false
				? { workflows: new Map() }
				: { workflows: buildCheckWorkflowRegistry() }),
		}
		const turnOptions: Record<string, unknown> = {
			signal: context.signal,
			narrate: this.#arm === 'cortex-narrate' ? 'model' : 'deterministic',
			think: this.#think,
			...(contract !== undefined ? { contract } : {}),
		}
		const startedAt = performance.now()
		const result = await this.#cortex.generate(turnInput, turnOptions)
		const elapsedMs = performance.now() - startedAt
		const memoryState: {
			clearKeptMemory: boolean | null
			forgetClearedMemory: boolean | null
		} = { clearKeptMemory: null, forgetClearedMemory: null }
		if (input.probeMemory === 'clear-and-forget' && input.forgetSubject !== undefined) {
			const subject = input.forgetSubject
			this.#cortex.clear()
			const afterClear = await this.#memory.claims.claims({ subject, signal: context.signal })
			memoryState.clearKeptMemory = afterClear.some(
				(claim) => claim.status === 'held' || claim.status === 'contested',
			)
			await this.#cortex.forget(subject)
			const afterForget = await this.#memory.claims.claims({ subject, signal: context.signal })
			memoryState.forgetClearedMemory = !afterForget.some(
				(claim) => claim.status === 'held' || claim.status === 'contested',
			)
		}
		const outcome = buildCortexOutcome({
			arm: this.#arm,
			input,
			result,
			elapsedMs,
			clearKeptMemory: memoryState.clearKeptMemory,
			forgetClearedMemory: memoryState.forgetClearedMemory,
		})
		const value = outcomeToJSON(outcome)
		await context.evidence.append({
			event: DELEGATION_OUTCOME_EVENT,
			goal: goalId,
			value,
		})
		return { value, partial: result.partial }
	}
}
