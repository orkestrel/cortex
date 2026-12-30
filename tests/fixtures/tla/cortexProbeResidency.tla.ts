// Traces: src/core/cortex/Cortex.ts:1478-1610

interface CortexProbeResidencyState {
	mode: 'chat' | 'inspect'
	phase: 'idle' | 'entered' | 'done'
	aborted: boolean
	inspectOutsideMode: boolean
	unrestoredAtEnd: boolean
}

const state: CortexProbeResidencyState = {
	mode: 'chat',
	phase: 'idle',
	aborted: false,
	inspectOutsideMode: false,
	unrestoredAtEnd: false,
}

export function enterInspect(): void {
	if (state.phase !== 'idle') return
	state.mode = 'inspect'
	state.phase = 'entered'
}

export function runInspect(): void {
	if (state.phase !== 'entered') return
	if (state.mode !== 'inspect') state.inspectOutsideMode = true
}

export function abortProbe(): void {
	if (state.phase !== 'entered' || state.aborted) return
	state.aborted = true
}

export function finishProbe(): void {
	if (state.phase !== 'entered') return
	state.mode = 'chat'
	state.phase = 'done'
	if (state.mode !== 'chat') state.unrestoredAtEnd = true
}

export function residencyRestoredOnFinish(): boolean {
	return !state.unrestoredAtEnd
}

export function inspectOnlyInInspectMode(): boolean {
	return !state.inspectOutsideMode
}
