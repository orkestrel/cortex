// Traces: src/browser/CortexBrowser.ts:179-301

interface CortexBrowserProbeLifecycleState {
	closed: boolean
	active: boolean
	inflight: number
	releaseQueued: boolean
	inflightAtDestroy: number
	destroyCount: number
	closedAtAcquire: boolean
	c1Phase: 'idle' | 'active' | 'done'
	c2Phase: 'idle' | 'active' | 'done'
}

const state: CortexBrowserProbeLifecycleState = {
	closed: false,
	active: false,
	inflight: 0,
	releaseQueued: false,
	inflightAtDestroy: 0,
	destroyCount: 0,
	closedAtAcquire: false,
	c1Phase: 'idle',
	c2Phase: 'idle',
}

export function beginCall(caller: 'c1' | 'c2'): void {
	if (state.closed || state.releaseQueued || state.inflight >= 1) return
	if (caller === 'c1') {
		if (state.c1Phase !== 'idle') return
		state.c1Phase = 'active'
	} else {
		if (state.c2Phase !== 'idle') return
		state.c2Phase = 'active'
	}
	if (!state.active) {
		state.closedAtAcquire = state.closed
		state.active = true
		state.destroyCount = 0
	}
	state.inflight += 1
}

export function finishCall(caller: 'c1' | 'c2'): void {
	if (caller === 'c1') {
		if (state.c1Phase !== 'active') return
		state.c1Phase = 'done'
	} else {
		if (state.c2Phase !== 'active') return
		state.c2Phase = 'done'
	}
	state.inflight -= 1
}

export function triggerRelease(): void {
	if (!state.active || state.releaseQueued) return
	state.releaseQueued = true
}

export function finishRelease(): void {
	if (!state.releaseQueued || state.inflight > 0) return
	state.inflightAtDestroy = state.inflight
	state.destroyCount += 1
	state.active = false
	state.releaseQueued = false
}

export function triggerDestroy(): void {
	if (state.closed) return
	state.closed = true
	if (state.active && !state.releaseQueued) {
		state.releaseQueued = true
	}
}

export function noDestroyWhileInflight(): boolean {
	return state.inflightAtDestroy === 0
}

export function noSpawnAfterDestroy(): boolean {
	return !state.closedAtAcquire
}

export function noDoubleDestroy(): boolean {
	return state.destroyCount <= 1
}
