import * as entry from '@src/core'
import { describe, expect, it } from 'vitest'

describe('src core entry', () => {
	it('exports the ratified core API surface', () => {
		expect(entry.CORTEX_STAGES).toStrictEqual([
			'intake',
			'route',
			'recall',
			'interpret',
			'generate',
			'prove',
			'narrate',
			'file',
		])
		expect(entry.CORTEX_MODES).toStrictEqual(['chat', 'switch', 'inspect'])
		expect(entry.CORTEX_RANK_LIMIT).toBe(16)
		expect(typeof entry.createCortex).toBe('function')
		expect(typeof entry.createCortexIntake).toBe('function')
		expect(typeof entry.createCortexDispatcher).toBe('function')
		expect(typeof entry.createCortexRecallBridge).toBe('function')
		expect(typeof entry.createCortexResidency).toBe('function')
		expect(typeof entry.isCortexError).toBe('function')
	})
})
