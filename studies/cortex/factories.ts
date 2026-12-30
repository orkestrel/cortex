import type { StudyAdapterInterface } from '@orkestrel/study/server'
import { CortexStudyAdapter } from './adapters.js'

/** Creates the deterministic Study adapter for the Cortex delegation study bundle. */
export function createStudyAdapter(): StudyAdapterInterface {
	return new CortexStudyAdapter()
}
