// Traces: src/core/cortex/Cortex.ts:1988-2090

interface CortexStageEightCommitState {
	prepared: boolean
	aborted: boolean
	partial: boolean
	filePhase: 'idle' | 'committed' | 'retract1' | 'retract2' | 'settled'
	episodeWritten: boolean
	claimsWritten: boolean
	retractAborted: boolean
	retractFailed: boolean
	retractsDone: 0 | 1 | 2 | 3
	committedWhileStopped: boolean
}

const state: CortexStageEightCommitState = {
	prepared: false,
	aborted: false,
	partial: false,
	filePhase: 'idle',
	episodeWritten: false,
	claimsWritten: false,
	retractAborted: false,
	retractFailed: false,
	retractsDone: 0,
	committedWhileStopped: false,
}

export function prepareClaims(): void {
	if (state.prepared || state.filePhase !== 'idle') return
	state.prepared = true
}

export function triggerAbort(): void {
	if (state.aborted || state.filePhase === 'settled') return
	state.aborted = true
	if (state.filePhase !== 'idle') state.retractAborted = true
}

export function markPartial(): void {
	if (state.partial || state.filePhase !== 'idle') return
	state.partial = true
}

export function commitEpisode(): void {
	if (!state.prepared || state.filePhase !== 'idle') return
	const stoppedBefore = state.aborted || state.partial
	if (state.aborted || state.partial) return
	if (stoppedBefore) state.committedWhileStopped = true
	state.episodeWritten = true
	state.claimsWritten = true
	state.filePhase = 'committed'
}

export function runRetractStep(outcome: 'ok' | 'throws'): void {
	if (state.retractAborted || state.retractFailed) return
	if (state.filePhase === 'committed') {
		if (outcome === 'throws') {
			state.retractFailed = true
			state.filePhase = 'settled'
			return
		}
		state.retractsDone = 1
		state.filePhase = 'retract1'
		return
	}
	if (state.filePhase === 'retract1') {
		if (outcome === 'throws') {
			state.retractFailed = true
			state.filePhase = 'settled'
			return
		}
		state.retractsDone = 2
		state.filePhase = 'retract2'
		return
	}
	if (state.filePhase === 'retract2') {
		if (outcome === 'throws') {
			state.retractFailed = true
			state.filePhase = 'settled'
			return
		}
		state.retractsDone = 3
		state.filePhase = 'settled'
	}
}

export function settleAbortedRetract(): void {
	if (
		(!state.retractAborted && !state.retractFailed) ||
		state.filePhase === 'idle' ||
		state.filePhase === 'settled'
	) {
		return
	}
	state.filePhase = 'settled'
}

export function noCommitOnAbortOrPartial(): boolean {
	return !state.committedWhileStopped
}

export function noClaimsWithoutEpisode(): boolean {
	return !state.claimsWritten || state.episodeWritten
}

export function allRetractsDoneWhenHealthy(): boolean {
	return (
		state.filePhase !== 'settled' ||
		state.retractAborted ||
		state.retractFailed ||
		state.retractsDone === 3
	)
}
