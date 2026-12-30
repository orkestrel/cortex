// Traces: src/core/residencies/CortexResidency.ts:90-140

interface CortexResidencyQueueState {
	mode: 'chat' | 'inspect'
	busy: boolean
	previous: 'chat' | 'inspect'
	c1Phase: 'idle' | 'active' | 'done'
	c2Phase: 'idle' | 'active' | 'done'
	overBudget: boolean
	overlapDetected: boolean
	badRollback: boolean
}

const state: CortexResidencyQueueState = {
	mode: 'chat',
	busy: false,
	previous: 'chat',
	c1Phase: 'idle',
	c2Phase: 'idle',
	overBudget: false,
	overlapDetected: false,
	badRollback: false,
}

export function startCaller(caller: 'c1' | 'c2'): void {
	if (caller === 'c1') {
		if (state.c1Phase !== 'idle' || state.busy) return
		state.previous = state.mode
		state.busy = true
		state.mode = 'inspect'
		state.c1Phase = 'active'
		return
	}
	if (state.c2Phase !== 'idle' || state.busy) return
	state.previous = state.mode
	state.busy = true
	state.mode = 'inspect'
	state.c2Phase = 'active'
}

export function flagOverBudget(): void {
	if (!state.busy || state.overBudget) return
	state.overBudget = true
}

export function finishCaller(caller: 'c1' | 'c2'): void {
	if (caller === 'c1') {
		if (state.c1Phase !== 'active') return
		if (state.c2Phase === 'active') state.overlapDetected = true
		if (state.overBudget) {
			state.mode = state.previous
			if (state.mode !== state.previous) state.badRollback = true
		}
		state.overBudget = false
		state.busy = false
		state.c1Phase = 'done'
		return
	}
	if (state.c2Phase !== 'active') return
	if (state.c1Phase === 'active') state.overlapDetected = true
	if (state.overBudget) {
		state.mode = state.previous
		if (state.mode !== state.previous) state.badRollback = true
	}
	state.overBudget = false
	state.busy = false
	state.c2Phase = 'done'
}

export function noConcurrentTransition(): boolean {
	return !state.overlapDetected
}

export function modeRollbackOnOverBudget(): boolean {
	return !state.badRollback
}
