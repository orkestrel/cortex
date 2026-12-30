// Traces: src/core/cortex/Cortex.ts:1870-1954

interface CortexStageEightCommitState {
	prepared: boolean
	aborted: boolean
	partial: boolean
	episodeWritten: boolean
	claimsWritten: boolean
	committedOnStop: boolean
	orphanClaims: boolean
}

const state: CortexStageEightCommitState = {
	prepared: false,
	aborted: false,
	partial: false,
	episodeWritten: false,
	claimsWritten: false,
	committedOnStop: false,
	orphanClaims: false,
}

export function prepareClaims(): void {
	if (state.prepared || state.episodeWritten) return
	state.prepared = true
}

export function triggerAbort(): void {
	if (state.aborted || state.episodeWritten) return
	state.aborted = true
}

export function markPartial(): void {
	if (state.partial || state.episodeWritten) return
	state.partial = true
}

export function commitAtomic(): void {
	if (!state.prepared || state.episodeWritten) return
	if (state.aborted || state.partial) return
	state.episodeWritten = true
	state.claimsWritten = true
	if (state.aborted || state.partial) state.committedOnStop = true
	if (state.claimsWritten && !state.episodeWritten) state.orphanClaims = true
}

export function noClaimsWithoutEpisode(): boolean {
	return !state.orphanClaims
}

export function noCommitOnAbortOrPartial(): boolean {
	return !state.committedOnStop
}
