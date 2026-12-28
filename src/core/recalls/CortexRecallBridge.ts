import type { Recollection, RecollectionEntry } from '@orkestrel/agent'
import type {
	MemoryClaim,
	MemoryEdge,
	MemoryInterface,
	MemoryRecall,
	MemoryRecallQuery,
} from '@orkestrel/memory'
import { CORTEX_RECALL_LIMIT } from '../constants.js'
import { filterRecollectionBudget, formatMemoryEntry, sortRecollectionEntries } from '../helpers.js'
import type {
	CortexProvenance,
	CortexRecallBridgeInterface,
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

	constructor(memory: MemoryInterface) {
		this.#memory = memory
	}

	async collect(
		query: MemoryRecallQuery,
		options?: CortexRecallOptions,
	): Promise<CortexRecallResult> {
		const limit = options?.limit ?? query.limit
		const signal = options?.signal ?? query.signal
		const raw = await this.#memory.recall({
			subjects: query.subjects,
			...(limit !== undefined ? { limit } : {}),
			...(signal !== undefined ? { signal } : {}),
		})
		const provenance = this.#buildProvenance(raw, options?.provenance)
		const recollection = this.project(raw, {
			...(options?.tokens !== undefined ? { tokens: options.tokens } : {}),
			provenance,
		})
		return { raw, recollection, provenance }
	}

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

	format(entry: MemoryClaim | MemoryEdge, provenance: CortexProvenance): RecollectionEntry {
		return formatMemoryEntry(entry, provenance)
	}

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
