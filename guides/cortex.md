# `@orkestrel/cortex` Guide

Domain-agnostic cognitive orchestration across `@orkestrel/agent`, `@orkestrel/intake`, `@orkestrel/interpret`, `@orkestrel/reason`, `@orkestrel/memory`, `@orkestrel/tool`, `@orkestrel/workflow`, `@orkestrel/budget`, `@orkestrel/database/browser`, and `@orkestrel/probe/browser` without depending on `@orkestrel/infer` or `@orkestrel/toolbox`.

## Environments

- `src/core`: host-independent eight-stage turn loop, prefix-stability helpers, `MemoryRecall` to `Recollection` bridge, exclusive residency controller (`chat | switch | inspect`), and closed four-contract deterministic dispatchers.
- `src/browser`: IndexedDB storage wiring through `@orkestrel/database/browser` and lazy JavaScript TypeScript worker probing through `@orkestrel/probe/browser`.

## Turn cycle and residency

- `CORTEX_STAGES`: `intake -> route -> recall -> interpret -> generate -> prove -> narrate -> file`.
- `CORTEX_MODES`: `chat | switch | inspect` (split cleanly from `CORTEX_STAGES`).
- `buildPrefixMessages`: pins `messages[0].id` to `${conversation.id}:system`, places sorted `## Recollections` ahead of the latest user turn, and evicts oldest history in `>= 1024`-token blocks.
- `checkAdapterRank`: enforces solo adapter rank `<= 16` (`CORTEX_RANK_LIMIT`).

## Closed deterministic wire contracts

- `orkestrel.tabular-program/v1`: executes quoted table cell steps through `@orkestrel/reason` symbolic equations.
- `orkestrel.reason-plan/v1`: scans multiset operand grounding and anti-solve thought constraints before executing through `@orkestrel/reason` and verifying replies through `@orkestrel/interpret` (falling back to `renderAccount` on mismatch).
- `orkestrel.claim-set/v1`: verifies verbatim quotes, rejects cross-unit comparisons without conversion, and applies AGM belief revisions through `@orkestrel/memory` (multi-claim `revise` requires an explicit grounded `episode` id through `CortexDispatcher.execute('claims', payload, { episode })`).
- `orkestrel.turn-step/v1`: verifies verbatim token spans and computes admission headroom through `@orkestrel/reason`.

Model-authored payloads carrying banned computed keys (`CORTEX_FORBIDDEN_KEYS`: `verdict`, `withinLimit`, `delta`, `remaining`, `activeValue`) are rejected at intake and validation.

## Core exports

- Factories: `createCortex`, `createCortexIntake`, `createCortexDispatcher`, `createCortexRecallBridge`, `createCortexResidency`.
- Classes: `Cortex`, `CortexDispatcher`, `CortexRecallBridge`, `CortexResidency`, `CortexError`.
- Constants: `CORTEX_STAGES`, `CORTEX_MODES`, `CORTEX_STATES`, `CORTEX_PROVENANCE_RANKS`, `CORTEX_ERROR_CODES`, `CORTEX_ERROR_BRAND`, `CORTEX_CONTRACTS`, `CORTEX_FORBIDDEN_KEYS`, `CORTEX_RANK_LIMIT`, `CORTEX_FIX_LIMIT`, `CORTEX_PREFIX_LIMIT`, `CORTEX_RECALL_LIMIT`, `CORTEX_HISTORY_BLOCK`, `CORTEX_TABULAR_SCHEMA`, `CORTEX_REASON_SCHEMA`, `CORTEX_CLAIM_SCHEMA`, `CORTEX_TURN_SCHEMA`, `CORTEX_UNIT_ALIASES`.
- Validators & helpers: `isCortexError`, `refuseCortexOption`, `hasForbiddenKey`, `hasOnlyAllowedKeys`, `isCortex*`, `normalizeUnit`, `normalizeNumberToken`, `parseNumericValue`, `scanOperandCensus`, `scanThoughtChannel`, `buildReasonPlan`, `buildTabularDefinition`, `evaluateClaimGround`, `scanReadbackText`, `renderReasonAccount`, `checkAdapterRank`, `computePrefixDigest`, `formatMemoryEntry`, `sortRecollectionEntries`, `filterRecollectionBudget`, `evictHistoryBlocks`, `buildPrefixMessages`.

## Note on `@orkestrel/program`

`@orkestrel/program` models qualification, rating, authority, and aggregate programs rather than quoted-cell tabular formulas. Tabular step execution runs through `@orkestrel/reason` symbolic equations; keep or remove `@orkestrel/program` during release hardening based on whether `apply` routes compile `@orkestrel/program` definitions.
