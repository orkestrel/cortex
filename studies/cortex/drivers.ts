import type { ProviderInterface } from '@orkestrel/agent'
import type { OllamaMetrics } from '@orkestrel/ollama'
import { StudyError } from '@orkestrel/study'
import type { StudyDriverInterface, StudySessionInterface, StudyTrial } from '@orkestrel/study'
import {
	StudyOllamaTransport,
	buildStudyOllamaModels,
	buildStudyOllamaOptions,
} from '@orkestrel/study/server'
import type {
	StudyDriverOptions,
	StudyOllamaExtractFunction,
	StudyOllamaPolicy,
} from '@orkestrel/study/server'
import { DELEGATION_METADATA_LIMIT } from './constants.js'
import { resolveDelegationSettings } from './helpers.js'
import { CortexStudySession } from './sessions.js'
import {
	isAgentRuntimeModule,
	isCortexSubjectModule,
	isDelegationArm,
	isFiniteScalar,
	isOllamaRuntimeModule,
	isPlainRecord,
	isTextList,
} from './validators.js'

/** Checks whether an optional numeric telemetry field is undefined or finite. */
function isOptionalMetric(value: unknown): value is number | undefined {
	return value === undefined || isFiniteScalar(value)
}

/** Checks whether an unknown telemetry result matches `OllamaMetrics`. */
function isOllamaMetrics(value: unknown): value is OllamaMetrics {
	if (!isPlainRecord(value)) return false
	const durations = value['durations']
	const counts = value['counts']
	const invalid = value['invalid']
	if (!isPlainRecord(durations) || !isPlainRecord(counts) || !isTextList(invalid)) return false
	return (
		isOptionalMetric(durations['total']) &&
		isOptionalMetric(durations['load']) &&
		isOptionalMetric(durations['prompt']) &&
		isOptionalMetric(durations['decode']) &&
		isOptionalMetric(counts['prompt']) &&
		isOptionalMetric(counts['decode']) &&
		isOptionalMetric(counts['cached'])
	)
}

/** Checks whether an unknown runtime value exposes `generate` and `stream`. */
function isProviderLike(value: unknown): value is ProviderInterface {
	return (
		isPlainRecord(value) &&
		typeof value['generate'] === 'function' &&
		typeof value['stream'] === 'function'
	)
}

/** Wraps `StudyOllamaTransport.fetch` under the `agent` role for `@orkestrel/ollama`. */
function createAgentFetchBridge(
	transport: StudyOllamaTransport,
): (input: string | URL | Request, init?: RequestInit) => Promise<Response> {
	return async (input: string | URL | Request, init?: RequestInit): Promise<Response> =>
		transport.fetch('agent', input, init)
}

/** Adapts an admitted `extractMetrics` export to `StudyOllamaExtractFunction`. */
function createMetricsExtractor(
	extract: (record: Readonly<Record<string, unknown>>) => unknown,
): StudyOllamaExtractFunction {
	return (record: Readonly<Record<string, unknown>>) => {
		const metrics = extract(record)
		return isOllamaMetrics(metrics) ? metrics : undefined
	}
}

/** Opens isolated Cortex study sessions bound to the profile's pinned Ollama transport. */
export class CortexStudyDriver implements StudyDriverInterface {
	#options: StudyDriverOptions

	constructor(options: StudyDriverOptions) {
		this.#options = options
	}

	async open(trial: StudyTrial, signal: AbortSignal): Promise<StudySessionInterface> {
		if (!isDelegationArm(trial.arm)) {
			throw new StudyError('CONFIG', `Unsupported delegation arm: ${trial.arm}`)
		}
		if (!isAgentRuntimeModule(this.#options.agent)) {
			throw new StudyError('CONFIG', 'Admitted agent module lacks conversation/request helpers')
		}
		if (!isCortexSubjectModule(this.#options.subject)) {
			throw new StudyError('CONFIG', 'Admitted subject module lacks createCortex')
		}
		if (!isOllamaRuntimeModule(this.#options.provider)) {
			throw new StudyError(
				'CONFIG',
				'Admitted provider module lacks createOllama or extractMetrics',
			)
		}
		const declaredProvider = this.#options.profile.provider
		if (declaredProvider === undefined) {
			throw new StudyError('CONFIG', 'Delegation profile requires a provider declaration')
		}
		const settings = resolveDelegationSettings(this.#options.profile.settings)
		const policy: StudyOllamaPolicy = {
			model: declaredProvider.model,
			options: {
				num_ctx: settings.numCtx,
				num_predict: settings.planTokens,
				temperature: settings.temperature,
				seed: settings.seed,
			},
			think: settings.think,
			strict: settings.strict,
			length: true,
		}
		const transport = new StudyOllamaTransport({
			url: declaredProvider.url,
			models: buildStudyOllamaModels(declaredProvider),
			roles: { agent: policy },
			room: {
				context: this.#options.profile.room.context,
				safety: this.#options.profile.room.safety,
			},
			limit: {
				duration: this.#options.profile.bounds.request.duration,
				bytes: this.#options.profile.bounds.request.bytes,
			},
			metadata: DELEGATION_METADATA_LIMIT,
			signal,
			observe: true,
			extract: createMetricsExtractor(this.#options.provider.extractMetrics),
			...(this.#options.replay !== undefined ? { replay: this.#options.replay } : {}),
			...(this.#options.exchanges !== undefined ? { exchanges: this.#options.exchanges } : {}),
		})
		const wireOptions = buildStudyOllamaOptions(policy)
		const provider = this.#options.provider.createOllama({
			model: wireOptions.model,
			url: declaredProvider.url,
			timeout: this.#options.profile.bounds.request.duration,
			think: wireOptions.think,
			options: wireOptions.options,
			...(wireOptions.truncate !== undefined ? { truncate: wireOptions.truncate } : {}),
			...(wireOptions.shift !== undefined ? { shift: wireOptions.shift } : {}),
			fetch: createAgentFetchBridge(transport),
		})
		if (!isProviderLike(provider)) {
			await transport.close()
			throw new StudyError('CONFIG', 'createOllama returned an incompatible provider')
		}
		return new CortexStudySession({
			trial,
			arm: trial.arm,
			agent: this.#options.agent,
			subject: this.#options.subject,
			provider,
			transport,
			think: settings.think,
		})
	}
}
