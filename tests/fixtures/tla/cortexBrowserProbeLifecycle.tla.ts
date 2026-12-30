// Traces: src/browser/CortexBrowser.ts:179-299

interface CortexBrowserProbeLifecycleState {
	closed: boolean
	active: boolean
	inflight: number
	releaseQueued: boolean
	instanceDestroyed: boolean
	c1Phase: 'idle' | 'active' | 'done'
	c2Phase: 'idle' | 'active' | 'done'
	spawnedAfterClose: boolean
	destroyedWhileInflight: boolean
	doubleDestroyed: boolean
}

const state: CortexBrowserProbeLifecycleState = {
	closed: false,
	active: false,
	inflight: 0,
	releaseQueued: false,
	instanceDestroyed: false,
	c1Phase: 'idle',
	c2Phase: 'idle',
	spawnedAfterClose: false,
	destroyedWhileInflight: false,
	doubleDestroyed: false,
}

export function beginCall(caller: 'c1' | 'c2'): void {
	const closedBefore = state.closed
	if (state.closed || state.releaseQueued || state.inflight >= 1) return
	if (caller === 'c1') {
		if (state.c1Phase !== 'idle') return
		state.c1Phase = 'active'
	} else {
		if (state.c2Phase !== 'idle') return
		state.c2Phase = 'active'
	}
	if (!state.active) {
		if (closedBefore) state.spawnedAfterClose = true
		state.active = true
		state.instanceDestroyed = false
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
	const inflightBefore = state.inflight
	if (!state.releaseQueued || state.inflight > 0) return
	if (inflightBefore > 0) state.destroyedWhileInflight = true
	if (state.instanceDestroyed) state.doubleDestroyed = true
	state.active = false
	state.releaseQueued = false
	state.instanceDestroyed = true
}

export function triggerDestroy(): void {
	if (state.closed) return
	state.closed = true
	if (state.active && !state.releaseQueued) {
		state.releaseQueued = true
	}
}

export function noDestroyWhileInflight(): boolean {
	return !state.destroyedWhileInflight
}

export function noSpawnAfterDestroy(): boolean {
	return !state.spawnedAfterClose
}

export function noDoubleDestroy(): boolean {
	return !state.doubleDestroyed
}
