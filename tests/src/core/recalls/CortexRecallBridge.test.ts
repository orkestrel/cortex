import { createMemory } from '@orkestrel/memory'
import { createCortexRecallBridge } from '@src/core'
import { describe, expect, it } from 'vitest'

describe('CortexRecallBridge', () => {
	it('projects held, contested, and edge records in deterministic provenance order', async () => {
		const memory = createMemory()
		const bridge = createCortexRecallBridge(memory)
		try {
			const c1 = await memory.claims.add({ subject: 'valve-1', field: 'pressure', value: 80 })
			const c2 = await memory.claims.add({ subject: 'valve-1', field: 'pressure', value: 120 })
			await memory.edges.add({ source: 'valve-1', label: 'feeds', target: 'manifold-a' })

			const outcome = await bridge.collect(
				{ subjects: ['valve-1'] },
				{ provenance: { [c1.id]: 'verified', [c2.id]: 'inferred' } },
			)
			expect(outcome.raw.contested.length).toBe(1)
			expect(outcome.recollection.entries.length).toBe(3)
			expect(outcome.recollection.entries[0]?.name).toBe('verified:valve-1:pressure')
			expect(outcome.recollection.entries[0]?.content.startsWith('[verified]')).toBe(true)
			expect(
				outcome.recollection.entries.some((entry) => entry.content.includes('[contested]')),
			).toBe(true)

			const capped = bridge.project(outcome.raw, {
				tokens: 20,
				provenance: outcome.provenance,
			})
			expect(capped.entries.length).toBeLessThan(3)
		} finally {
			await memory.destroy()
		}
	})
})
