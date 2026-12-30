// Traces: src/core/cortex/Cortex.ts:1063-1089
// Traces: src/core/cortex/Cortex.ts:1101-1145
// Traces: src/core/cortex/Cortex.ts:1582-1740

interface CortexProbeResidencyState {
	mode: 'chat' | 'inspect'
	phase: 'idle' | 'inspecting' | 'retrying' | 'done'
	attempt: 0 | 1
	aborted: boolean
	destroyed: boolean
	restoreFailed: boolean
	restoreCalls: number
}

const state: CortexProbeResidencyState = {
	mode: 'chat',
	phase: 'idle',
	attempt: 0,
	aborted: false,
	destroyed: false,
	restoreFailed: false,
	restoreCalls: 0,
}

export function enterInspect(): void {
	if (state.phase !== 'idle' || state.destroyed) return
	state.mode = 'inspect'
	state.phase = 'inspecting'
}

export function enterRepairRetry(): void {
	if (state.phase !== 'inspecting' || state.attempt !== 0 || state.aborted || state.destroyed)
		return
	state.attempt = 1
	state.phase = 'retrying'
}

export function finishRepairRetry(): void {
	if (state.phase !== 'retrying') return
	state.phase = 'inspecting'
	if (state.attempt === 1) {
		state.attempt = 0
		return
	}
	state.restoreCalls += 1
}

export function abortProbe(): void {
	if ((state.phase !== 'inspecting' && state.phase !== 'retrying') || state.aborted) return
	state.aborted = true
}

export function destroyInstance(): void {
	if (state.destroyed) return
	state.destroyed = true
	state.aborted = true
}

export function finishProbe(restoreOutcome: 'ok' | 'throws'): void {
	if (state.phase !== 'inspecting') return
	if (state.attempt === 0 && state.mode !== 'chat') {
		state.restoreCalls += 1
		if (restoreOutcome === 'throws') {
			state.restoreFailed = true
		} else {
			state.mode = 'chat'
		}
	}
	state.phase = 'done'
}

export function inspectOnlyInInspectMode(): boolean {
	return state.phase !== 'inspecting' || state.mode === 'inspect'
}

export function residencyRestoredWhenHealthy(): boolean {
	return state.phase !== 'done' || state.restoreFailed || state.destroyed || state.mode === 'chat'
}

export function restoreCalledAtMostOnce(): boolean {
	return state.restoreCalls <= 1
}
