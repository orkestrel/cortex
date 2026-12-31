import { estimateTokens } from '@orkestrel/agent'
import type { Recollection, RecollectionEntry } from '@orkestrel/agent'
import {
	isFiniteNumber,
	isFunction,
	isNonNegativeInteger,
	isObject,
	optionalOption,
	resolveOptionFields,
} from '@orkestrel/contract'
import { MAXIMUM_MEMORY_HOPS } from '@orkestrel/memory'
import type {
	MemoryClaim,
	MemoryEdge,
	MemoryInterface,
	MemoryRecall,
	MemoryRecallQuery,
} from '@orkestrel/memory'
import type { VectorStoreInterface } from '@orkestrel/vector'
import { CORTEX_RECALL_LIMIT } from '../constants.js'
import { refuseCortexOption } from '../errors.js'
import {
	filterRecollectionBudget,
	formatMemoryEntry,
	formatVectorMatch,
	sortRecollectionEntries,
} from '../helpers.js'
import type {
	CortexProvenance,
	CortexRecallBridgeInterface,
	CortexRecallBridgeOptions,
	CortexRecallOptions,
	CortexRecallResult,
} from '../types.js'

/**
 * Bridges `@orkestrel/memory` recalls into prefix-stable `@orkestrel/agent` recollections.
 *
 * @remarks
 * Keeps `@orkestrel/memory` decoupled from `@orkestrel/agent` while ordering recalled claims and
 * edges canonically by provenance rank (`verified > asserted > inferred`), name, and content.
 *
 * @example
 * ```ts
 * const bridge = new CortexRecallBridge(memory)
 * const outcome = await bridge.collect({ subjects: ['valve-1'] })
 * ```
 */
export class CortexRecallBridge implements CortexRecallBridgeInterface {
	readonly #memory: MemoryInterface
	readonly #store: VectorStoreInterface | undefined
	readonly #limit: number | undefined
	readonly #floor: number | undefined
	readonly #hops: number | undefined
	readonly #ceiling: number | undefined

	constructor(memory: MemoryInterface, options?: CortexRecallBridgeOptions) {
		this.#memory = memory
		if (options === undefined) {
			this.#store = undefined
			this.#limit = undefined
			this.#floor = undefined
			this.#hops = undefined
			this.#ceiling = undefined
			return
		}
		const resolved = resolveOptionFields(
			options,
			{
				store: optionalOption(
					(value: unknown): value is VectorStoreInterface =>
						isObject(value) && isFunction(Reflect.get(value, 'search')),
				),
				limit: optionalOption(
					(value: unknown): value is number => isNonNegativeInteger(value) && value >= 1,
				),
				floor: optionalOption((value: unknown): value is number => isFiniteNumber(value)),
				hops: optionalOption(
					(value: unknown): value is number =>
						isNonNegativeInteger(value) && value <= MAXIMUM_MEMORY_HOPS,
				),
				ceiling: optionalOption(
					(value: unknown): value is number =>
						typeof value === 'number' && !Number.isNaN(value) && value !== Number.NEGATIVE_INFINITY,
				),
			},
			{
				door: 'CortexRecallBridge',
				refuse: (fault) => refuseCortexOption(fault, 'CortexRecallBridge'),
			},
		)
		this.#store = resolved.store
		this.#limit = resolved.limit
		this.#floor = resolved.floor
		this.#hops = resolved.hops
		this.#ceiling =
			resolved.ceiling === undefined ? undefined : resolved.ceiling === 0 ? 0 : resolved.ceiling
	}

	/** Recalls claims and edges from memory and projects them into a sorted recollection. */
	async collect(
		query: MemoryRecallQuery,
		options?: CortexRecallOptions,
	): Promise<CortexRecallResult> {
		if (
			options?.hops !== undefined &&
			(!isNonNegativeInteger(options.hops) || options.hops > MAXIMUM_MEMORY_HOPS)
		) {
			refuseCortexOption(
				{ reason: 'invalid', path: ['hops'], received: options.hops },
				'CortexRecallBridge',
			)
		}
		const memoryLimit = options?.limit ?? query.limit
		const vectorLimit = options?.limit ?? query.limit ?? this.#limit
		const hops = options?.hops ?? query.hops ?? this.#hops
		const signal = options?.signal ?? query.signal
		const raw = await this.#memory.recall({
			subjects: query.subjects,
			...(memoryLimit !== undefined ? { limit: memoryLimit } : {}),
			...(hops !== undefined && hops > 0 ? { hops } : {}),
			...(signal !== undefined ? { signal } : {}),
		})
		const memoryProvenance = this.#buildProvenance(raw, options?.provenance)
		const tokenBudget = options?.tokens ?? CORTEX_RECALL_LIMIT
		const memoryRecollection = this.project(raw, {
			tokens: tokenBudget,
			provenance: memoryProvenance,
		})
		const text = options?.text
		if (
			this.#store === undefined ||
			text === undefined ||
			text.length === 0 ||
			(this.#ceiling !== undefined && !Number.isFinite(this.#ceiling))
		) {
			return { raw, recollection: memoryRecollection, provenance: memoryProvenance }
		}
		const matches = await this.#store.search(
			{ text },
			{
				...(this.#ceiling !== undefined ? { mode: 'vector' } : {}),
				...(vectorLimit !== undefined ? { limit: vectorLimit } : {}),
				...(this.#floor !== undefined ? { floor: this.#floor } : {}),
				...(options?.filter !== undefined ? { filter: options.filter } : {}),
				...(signal !== undefined ? { signal } : {}),
			},
		)
		const spent = memoryRecollection.entries.reduce(
			(sum, entry) => sum + estimateTokens(`### ${entry.name}\n${entry.content}\n`),
			0,
		)
		const budget = { remaining: Math.max(0, tokenBudget - spent) }
		const admittedVectors: RecollectionEntry[] = []
		const vectorProvenance: Array<readonly [string, CortexProvenance]> = []
		const seenVectorKeys = new Set<string>()
		for (const match of matches) {
			if (this.#ceiling !== undefined && !(match.score > this.#ceiling)) continue
			const entry = formatVectorMatch(match)
			if (entry === undefined) continue
			const cost = estimateTokens(`### ${entry.name}\n${entry.content}\n`)
			if (cost > budget.remaining) continue
			budget.remaining -= cost
			admittedVectors.push(entry)
			const key = entry.name.slice('inferred:'.length)
			if (!seenVectorKeys.has(key)) {
				seenVectorKeys.add(key)
				vectorProvenance.push([key, 'inferred'])
			}
		}
		const lockedProvenance: Readonly<Record<string, CortexProvenance>> = {
			...memoryProvenance,
			...Object.fromEntries(vectorProvenance),
		}
		const merged = this.sort([...memoryRecollection.entries, ...admittedVectors])
		return { raw, recollection: { entries: merged }, provenance: lockedProvenance }
	}

	/** Converts a raw memory recall into a provenance-sorted, budget-filtered recollection. */
	project(recall: MemoryRecall, options?: CortexRecallOptions): Recollection {
		const map = options?.provenance ?? this.#buildProvenance(recall, undefined)
		const claims = recall.claims.map((claim) => this.format(claim, map[claim.id] ?? 'asserted'))
		const contested = recall.contested.map((claim) =>
			this.format(claim, map[claim.id] ?? 'inferred'),
		)
		const edges = recall.edges.map((edge) => this.format(edge, map[edge.id] ?? 'asserted'))
		const sorted = this.sort([...claims, ...contested, ...edges])
		const admitted = filterRecollectionBudget(sorted, options?.tokens ?? CORTEX_RECALL_LIMIT)
		return { entries: admitted }
	}

	/** Formats a single memory claim or edge into a tagged recollection entry. */
	format(entry: MemoryClaim | MemoryEdge, provenance: CortexProvenance): RecollectionEntry {
		return formatMemoryEntry(entry, provenance)
	}

	/** Orders recollection entries deterministically by provenance rank, name, and content. */
	sort(entries: readonly RecollectionEntry[]): readonly RecollectionEntry[] {
		return sortRecollectionEntries(entries)
	}

	#buildProvenance(
		recall: MemoryRecall,
		overrides: Readonly<Record<string, CortexProvenance>> | undefined,
	): Readonly<Record<string, CortexProvenance>> {
		const entries: Array<readonly [string, CortexProvenance]> = [
			...recall.claims.map((claim) => [claim.id, overrides?.[claim.id] ?? 'asserted'] as const),
			...recall.contested.map((claim) => [claim.id, overrides?.[claim.id] ?? 'inferred'] as const),
			...recall.edges.map((edge) => [edge.id, overrides?.[edge.id] ?? 'asserted'] as const),
		]
		return Object.fromEntries(entries)
	}
}
