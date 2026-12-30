// Traces: src/core/cortex/Cortex.ts:419-472
// Traces: src/core/cortex/Cortex.ts:1024-1030
// Traces: src/core/cortex/Cortex.ts:1063-1087

interface CortexTurnConcurrencyState {
	phase: 'idle' | 'active' | 'closed'
	activeCount: number
	c1Active: boolean
	c2Active: boolean
	c1Done: boolean
	c2Done: boolean
	startedPhase: 'none' | 'idle' | 'active' | 'closed'
}

const state: CortexTurnConcurrencyState = {
	phase: 'idle',
	activeCount: 0,
	c1Active: false,
	c2Active: false,
	c1Done: false,
	c2Done: false,
	startedPhase: 'none',
}

export function startTurn(caller: 'c1' | 'c2'): void {
	if (state.phase === 'closed' || state.activeCount > 0) return
	if (caller === 'c1') {
		if (state.c1Active || state.c1Done) return
		state.c1Active = true
	} else {
		if (state.c2Active || state.c2Done) return
		state.c2Active = true
	}
	state.startedPhase = state.phase
	state.activeCount += 1
	state.phase = 'active'
}

export function finishTurn(caller: 'c1' | 'c2'): void {
	if (caller === 'c1') {
		if (!state.c1Active) return
		state.c1Active = false
		state.c1Done = true
	} else {
		if (!state.c2Active) return
		state.c2Active = false
		state.c2Done = true
	}
	state.activeCount -= 1
	if (state.activeCount === 0 && state.phase !== 'closed') {
		state.phase = 'idle'
	}
}

export function closeInstance(): void {
	if (state.phase === 'closed') return
	state.phase = 'closed'
}

export function atMostOneActiveTurn(): boolean {
	return state.activeCount <= 1
}

export function noStartAfterClosed(): boolean {
	return state.startedPhase !== 'closed'
}

export function idleAfterLastExit(): boolean {
	return !(state.activeCount === 0 && state.phase === 'active')
}
