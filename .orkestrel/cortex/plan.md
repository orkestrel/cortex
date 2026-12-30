# `@orkestrel/cortex` Hardening Plan

## Scope

Harden `@orkestrel/cortex` (`0.0.1`) across `src/core` and `src/browser` for local consumption by `@orkestrel/hearth` via packed tarball while keeping `@orkestrel/cortex` off npm.

- **Supported hosts:**
  - `src/core` — host-independent TypeScript runtime (Node `>=22.18.0`, no DOM/Node imports).
  - `src/browser` — Chromium browser runtime (`@orkestrel/database/browser` IndexedDB driver, lazy `@orkestrel/probe/browser` TypeScript Web Worker).
- **Exclusions:**
  - Zero dependency on `@orkestrel/infer` or `@orkestrel/toolbox` (cycle prevention).
  - No publication to npm (`private` tarball delivery to `hearth/tmp/tarballs`).
  - No cross-unit conversion in v1 (`CORTEX_UNIT_ALIASES` canonicalizes spellings only; mismatched units defer or return `'mismatch'`).
  - No edits to vendored scaffold-owned files or `hearth/` from the hardening slice.
- **Dirty files at audit baseline (`git status --short`):**
  - Modified: `README.md`, `configs/commands.ts`, `guides/README.md`, `guides/cortex.md`, `package-lock.json`, `package.json`, `src/browser/CortexBrowser.ts`, `src/browser/types.ts`, `src/core/constants.ts`, `src/core/cortex/Cortex.ts`, `src/core/dispatchers/CortexDispatcher.ts`, `src/core/factories.ts`, `src/core/helpers.ts`, `src/core/residencies/CortexResidency.ts`, `src/core/types.ts`, `src/core/validators.ts`, `tests/setup.ts`, `tests/setupBrowser.ts`, `tests/src/browser/CortexBrowser.test.ts`, `tests/src/core/cortex/Cortex.test.ts`, `tests/src/core/dispatchers/CortexDispatcher.test.ts`, `tests/src/core/helpers.test.ts`, `tests/src/core/residencies/CortexResidency.test.ts`, `tests/src/core/validators.test.ts`, `vite.config.ts`.
  - Untracked: `tests/fixtures/`, `tests/guides.test.ts`, `tests/setupBrowser.test.ts`, `tests/setupServer.test.ts`, `tests/setupServer.ts`, `tests/src/browser/integration.test.ts`, `tests/tree.test.ts`.
- **Contract bounds:**
  - Closed deterministic wire contracts: `orkestrel.tabular-program/v1`, `orkestrel.reason-plan/v1`, `orkestrel.claim-set/v1`, `orkestrel.turn-step/v1`.
  - External boundaries marked **not owned**: host `navigator.deviceMemory`, host `AbortSignal.any` internal link storage, Chromium Web Worker scheduling, IndexedDB persistence durability, provider stream fidelity, external `@orkestrel/*` package internals.
- **Stop conditions:**
  - Findings targeting unowned host behavior (e.g., `navigator.deviceMemory` privacy rounding, browser worker memory reclamation timing) open a design question or deferral rather than adding speculative workarounds.
  - Any seam repair requiring public contract redesign or new npm dependencies stops for user/coordinator ruling.
  - `src/` edits wait for `@cortex-docs [done]` and `@coordinator` go-ahead while TSDocs are being edited.

## Discovery and Census Baseline

- `discovery.js` (exit `0`): `config` (1 file, 707 tests), `distribution` (1 file, 12 tests), `guides` (1 file, 20 tests), `policy` (1 file, 216 tests), `probe` (0 files, 0 tests — empty workbench, `gate=test:probe`), `setup` (2 files, 4 tests), `setup:browser` (1 file, 1 test), `src:browser` (6 files, 61 tests), `src:core` (8 files, 29 tests), `tree` (1 file, 12 tests).
  - Markers: `tests/config.test.ts` (`.skipIf×4`, `timeout×1`), `tests/policy.test.ts` (`.skipIf×1`, `timeout×1`), `tests/src/browser/integration.test.ts` (`timeout×2`), `tests/tree.test.ts` (`timeout×1`).
- `census.js src configs/commands.ts` (exit `0`): `census/implements` = `1` (`src/core/errors.ts:20` `CortexError`, expected `Error` subclass); `census/arity` = `0`; `census/state` = `0`; `census/compound` = `0`.
- `oxlint --config .oxlintrc.json --deny-warnings src configs/commands.ts` (exit `0`): 0 warnings, 0 errors across 19 files.

## Formal Models and Decision Matrices

- Decision matrices (`tests/fixtures/matrices/`): `cortexBrowserProbeGate.md`, `cortexClaimRevision.md`, `cortexLifecycle.md`, `cortexNarration.md`, `cortexRouting.md`.
- TLA-ts specs (`tests/fixtures/tla/`): `cortexBrowserProbeLifecycle.tla.ts`, `cortexProbeResidency.tla.ts`, `cortexResidencyQueue.tla.ts`, `cortexStageEightCommit.tla.ts`, `cortexTurnConcurrency.tla.ts`.

## Risk and Seam Matrix

| Seam | Owner | Owned? | Invariant | Failure Mode | Observable Result | Proving Test | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `Cortex` constructor options (`floor`, `turns`, `fix`, `strict`, `narrate`) | `src/core/cortex/Cortex.ts` | Yes | Validated once via `resolveOptionFields`; rejects `NaN`, `±Infinity`, negatives, `-0`, fractional `turns`/`fix`, and `0` for `turns`/`fix` | `-0` and fractional `turns`/`fix` accepted; `fix: 0` silently clamped to `1` | Throws `CortexError` (`code: 'ARGUMENT'`) | `tests/src/core/cortex/Cortex.test.ts` | Repaired (red->green) |
| `Cortex.stream` / `generate` per-turn options (`contract`, `mode`, `narrate`, `floor`, `turns`, `fix`) | `src/core/cortex/Cortex.ts` | Yes | Rejects invalid contract/mode/narrate and invalid numeric bounds before starting turn | `floor`/`turns`/`fix` accept `NaN`, `Infinity`, `-1`, `2`, `-0`, `0`, `1.5` silently | Throws `CortexError` (`code: 'ARGUMENT'` or `'CONTRACT'`) | `tests/src/core/cortex/Cortex.test.ts` | Repaired (red->green) |
| `Cortex` concurrency & lifecycle (`generate`, `stream`, `abort`, `clear`, `destroy`) | `src/core/cortex/Cortex.ts` | Yes | Single active turn (`CONCURRENCY`); repeated `destroy()`, `abort()`, `clear()` idempotent; closed calls throw `DESTROYED`; `clear()` preserves memory claims | Reentrant turn clobbers state; double destroy throws; abort leaks listeners | Deterministic error codes, `state === 'closed'`, 0 leaked listeners on `createSignal()` | `tests/src/core/cortex/Cortex.test.ts` | Verified/Retain |
| `Cortex` abort-signal hygiene (`generate`, `stream`) | `src/core/cortex/Cortex.ts` / `@orkestrel/abort` | Partial (`linkSignal` internal) | Zero retained JS abort listeners on caller `createSignal()` after settle or abort | Listener leak across repeated turns | `sig.count === 0` after normal completion and after abort | `tests/src/core/cortex/Cortex.test.ts` | Verified/Retain |
| `Cortex` token `allowance` / `budget` enforcement | `src/core/cortex/Cortex.ts` | Yes | Exhausting `allowance` aborts turn, closes provider generator, throws `BUDGET` even in `strict` | Runaway token spend or unclosed generator | `CortexError('BUDGET')`, `generator.return()` runs | `tests/src/core/cortex/Cortex.test.ts` | Retain |
| `Cortex` prefix stability & prompt injection (`buildPrefixMessages`, `escapeUntrustedText`) | `src/core/helpers.ts`, `src/core/constants.ts` | Yes | Pinned `messages[0]`, recollection block at `messages[1]`, block-aligned eviction, neutralizes `### Instruction:`, `### Response:`, `### System:`, `<\|bos\|>`, `<\|eos\|>`, `<\|im_start\|>`, `<\|im_end\|>`, `<\|endoftext\|>`, `<\|system\|>` | System head evicted or delimiter injection passed raw | `PREFIX` error on head overflow; markers rewritten | `tests/src/core/helpers.test.ts` | Repaired (red->green) |
| `Cortex` Stage-1 route-only & Stage-8 atomic commit | `src/core/cortex/Cortex.ts` | Yes | User-supplied plan payloads never execute as model output; aborted/partial turns skip `memory.commit` | Prompt injection executes plan; partial turn mutates memory | Plain prose fallback; `filed === undefined` on abort | `tests/src/core/cortex/Cortex.test.ts` | Retain |
| `Cortex` narration default & read-back fallback | `src/core/cortex/Cortex.ts`, `src/core/helpers.ts` | Yes | `narrate: 'deterministic'` emits zero model narrate pass; `'model'` falls back on read-back failure without failing `strict: true` | Hallucinated number emitted as final reply | Deterministic account returned, `readback.passed === false` | `tests/src/core/cortex/Cortex.test.ts` | Retain |
| `Cortex` `-ing` naming ruling (2026-12-27) | `src/core/cortex/Cortex.ts` | Yes | Zero disallowed `-ing` declared identifiers outside ordinary nouns and cited frozen wire literals | Local variables `working` (`:571`) and `existing` (`:972`) renamed to `current` and `incumbent` | Clean `-ing` census across `src/` | Audit script + lint | Repaired |
| `CortexDispatcher` (`admit`, `execute`, `destroy`) | `src/core/dispatchers/CortexDispatcher.ts` | Yes | Fail-closed four-contract intake; rejects forbidden keys; idempotent `destroy()`; closed calls throw `DESTROYED`; deterministic turn/claim/tabular/reason execution | Repeated `destroy()` fails; post-destroy call runs; invalid payload accepted | `DESTROYED` error; `admit()` returns `undefined` on forbidden key | `tests/src/core/dispatchers/CortexDispatcher.test.ts` | Verified/Retain |
| `CortexDispatcher` claim grounding & unit mismatch | `src/core/helpers.ts`, `src/core/dispatchers/CortexDispatcher.ts` | Yes | Ungrounded quotes defer (`ungrounded_quote`); value absent from quote defers; cross-unit limits defer (`unit_mismatch`) or settle `'mismatch'` | Cross-unit comparison silently compares raw scalars | `decision: 'defer', reason: 'unit_mismatch'` or `status: 'mismatch'` | `tests/src/core/dispatchers/CortexDispatcher.test.ts`, `tests/src/core/helpers.test.ts` | Verified/Retain |
| `CortexRecallBridge` (`collect`, `project`, `format`, `sort`) | `src/core/recalls/CortexRecallBridge.ts` | Yes | Canonical provenance ordering (`verified > asserted > inferred`), token budget cap without partial entry truncation | Unstable prefix order invalidates KV cache | Identical sorted output independent of input order | `tests/src/core/recalls/CortexRecallBridge.test.ts` | Retain |
| `CortexResidency` (`measure`, `enter`) | `src/core/residencies/CortexResidency.ts` | Yes | Serialized FIFO transitions; mode + hook rollback when `within === false`; rejects invalid mode (`ARGUMENT`) and pre-aborted signal (`ABORT`); zero listener leak | Overlapping transitions race; over-budget transition leaves wrong mode; listener leaked | Serialized log, rollback verified, `sig.count === 0` | `tests/src/core/residencies/CortexResidency.test.ts` | Verified/Retain |
| `CortexBrowser` options & lazy worker gate | `src/browser/CortexBrowser.ts`, `src/browser/factories.ts` | Yes | Single-read `resolveOptions` reusing `refuseCortexOption`; rejects `NaN`/`Infinity`/`-0`/negative `idle` and `floor` via `isNonNegativeNumber`; never spawns worker at construction; skips when disabled, `deviceMemory <= floor`, or unknown memory + `!within` | Worker spawned eagerly; bad bounds accepted | `ARGUMENT` error with `cause`; `probe === undefined`, skipped instrument issue, no receipt | `tests/src/browser/CortexBrowser.test.ts` | Repaired/Verified |
| `CortexBrowser` `inspect`, `prove`, `release`, `destroy` | `src/browser/CortexBrowser.ts` | Yes | Guards `control.stage === 'type'` on probe port; awaits active `release()` and drains in-flight calls; cancels idle timer; idempotent `release()`/`destroy()`; zero leaked abort listeners | Non-`type` stage forwarded; double destroy throws; abort listener leaked | `ARGUMENT` rejection; single `destroy` count; `sig.count === 0` | `tests/src/browser/CortexBrowser.test.ts` | Verified/Retain |
| `CortexError`, `isCortexError`, `refuseCortexOption` | `src/core/errors.ts` | Yes | Own non-enumerable brand rejects plain `Error`, spoofs, and transparent `Proxy`; `refuseCortexOption` raises `ARGUMENT` with `cause: error` | Proxy spoof passes brand check; missing `cause` | `isCortexError` returns `false` for spoofs/proxies; `true` for subclasses | `tests/src/core/errors.test.ts` | Repaired/Retain |
| All 27 `isCortex*` & 3 browser validators | `src/core/validators.ts`, `src/browser/validators.ts` | Yes | Total guards never throw on `createHostileValues()` and reject every hostile input | 8 core sub-validators threw on hostile proxies (15 throws total) | Zero throws, `false` for all hostile entries | `tests/src/core/validators.test.ts`, `tests/src/browser/validators.test.ts` | Repaired (red->green) |
| `isCortexResidency` / `isCortexAdapterManifest` reuse & bounds | `src/core/validators.ts` | Yes | `isCortexResidency` checks `isBudget`; `isCortexAdapterManifest` drops redundant `isNumber` and validates `rank >= 1` integer / `bytes >= 0` finite non-`-0` | Plain `{}` accepted as `budget`; negative/zero `rank` or negative `bytes` accepted | `false` on spoof budget or invalid manifest bounds | `tests/src/core/validators.test.ts` | Repaired (red->green) |
| `hasForbiddenKey` & `hasOnlyAllowedKeys` | `src/core/validators.ts` | Yes | Fail-closed at `depth > 8`; uses `Reflect.ownKeys` so non-enumerable and symbol keys/containers are never bypassed | Non-enumerable nested container or disallowed key bypassed scan | Returns `true` for forbidden/over-depth keys and `false` for disallowed keys | `tests/src/core/validators.test.ts` | Repaired (red->green, D-02 closed) |
| Pure helpers (`checkAdapterRank`, `scanOperandCensus`, `scanThoughtChannel`, `parseNumericValue`, `collectGroundedNumbers`) | `src/core/helpers.ts` | Yes | Rejects non-integer / `<= 0` / `> 16` rank (`RANK`); blocks fake-100, duplicates, dead inputs, inline math, loops; single `Array.isArray(trace)` check | Bad numeric spans coerced loosely | `RANK` error; `passed: false` reports | `tests/src/core/helpers.test.ts` | Repaired/Retain |

## Claim Classes

- **Closed-world claims (enumerable domains; proved by boundary tables, matrices, TLA specs, hostile-value loops, and listener tallies):**
  - Validator totality over `createHostileValues()` and exact schema allowlists / forbidden keys.
  - Option validation bounds (`NaN`, `±Infinity`, `-0`, negative, fractional, blank strings).
  - Eight-stage lifecycle order, concurrency exclusion, idempotent `destroy()`/`abort()`/`clear()`, and `DESTROYED` refusal.
  - Abort-listener hygiene (`createSignal().count === 0`) across `Cortex.generate`, `Cortex.stream`, `CortexResidency.enter`, `CortexBrowser.inspect`, and `CortexBrowser.prove`.
  - Cross-unit comparison refusal, ungrounded quote refusal, non-`type` `control.stage` rejection, and `CORTEX_FORBIDDEN_KEYS` enforcement.
  - Exclusive residency mode serialization and budget-exceeded rollback.
  - Real Chromium probe integration (`tests/src/browser/integration.test.ts`) and `hearth` packed-tarball consumer cutover.
- **Open-ended claims (non-enumerable prose/model domains; bounded to explicit rules and fixed fixtures):**
  - `escapeUntrustedText` covers the declared delimiter regexes (`### Instruction:`, `### Response:`, `<|bos|>`, `<|eos|>`); it does not claim universal jailbreak resistance across arbitrary tokenizers.
  - `scanThoughtChannel` detects inline arithmetic, ungrounded numbers/percentages, repeated 12-word loops, and miss-answer leaks against the declared patterns.

## Release Bar

A finding blocks acceptance if it:
1. Falsifies a public contract promise in `src/core`, `src/browser`, or `guides/cortex.md`;
2. Causes any `isCortex*` or browser validator to throw on hostile input;
3. Leaks an abort listener (`createSignal().count !== 0`) on settle or abort;
4. Violates `AGENTS.md` refusals or the 2026-12-27 `-ing` naming ruling;
5. Fails any gate in the full `@orkestrel/cortex` chain (`format:check`, `lint:check`, `check`, `build`, `test`, `test:distribution`, `scaffold surface`) or the `hearth` cutover chain.

## Red-Then-Green Log

- **Baseline red (`npm run test:src:core` before `src/` repairs):** `75 passed, 34 failed` across 109 cases:
  - 8 sub-validators threw on `createHostileValues()` (`isCortexReasonStep[6]`, `isCortexReasonCondition[2]`, `isCortexReasonFactor[2]`, `isCortexReasonRule[2]`, `isCortexReasonFact[2]`, `isCortexReasonDeduction[2]`, `isCortexClaimEntry[2]`, `isCortexTurnSpan[2]`).
  - `isCortexResidency` accepted `{ budget: {} }`.
  - `escapeUntrustedText` left `### System:`, `<|im_start|>`, `<|im_end|>`, `<|endoftext|>`, and `<|system|>` untouched.
  - `Cortex` constructor accepted `floor: -0`, `turns: -0 | 0 | 1.5`, `fix: -0 | 0 | 1.5`; per-turn `stream()` accepted all invalid `floor`/`turns`/`fix` values.
  - Disallowed `-ing` locals `working` (`src/core/cortex/Cortex.ts:571`) and `existing` (`src/core/cortex/Cortex.ts:972`) renamed to `current` and `incumbent`.
  - `Cortex.ts` `#parseJSONSafe` replaced by `@orkestrel/contract` `parseJSON`; `CortexBrowser.ts` & `factories.ts` reuse `refuseCortexOption` (now carrying `cause: error`); `collectGroundedNumbers` double `Array.isArray(trace)` removed; `tests/src/browser/helpers.test.ts:127` `as const` removed.
- **Stage 2 red-then-green (`npm run test:src:core` before Stage 2 fixes):** `108 passed, 11 failed` across 119 cases (`hasForbiddenKey` non-enum nested container, `turn` `delegate` empty `target`, `parseTabularCell` trailing `'%'`, `executeReasonPlan` `apply` diagnostics, `prepareClaimCommit` batch-local priors, `comparison` tabular relation, 4 silent contract bypasses, and `'stage'` event emission).
- **Resolved deferrals:** `D-01`, `D-02`, `D-03`, `D-04`, and `D-05` were resolved in place on 2026-12-28.

## Deferrals

| ID | Subject | Opened | Trigger | Reviewed | Disposition | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| D-06 | `@orkestrel/markdown` GFM pipe-table extraction | 2026-12-30 | Ragged GFM row padding or pipe-table footnotes appearing in eval fixtures | 2026-12-30 | HOLD (count=1) | `extractStructuredTable` owns pipe, TSV, and CSV parsing (`src/core/helpers.ts`); defer adding `@orkestrel/markdown` until eval fixtures carry ragged GFM padding or footnotes. |
| D-07 | Post-publish `b3` unit-table swap to `@orkestrel/interpret`, `@orkestrel/reason`, and `@orkestrel/intake` | 2026-12-30 | Publication of the Layer 1 `@orkestrel/interpret`, `@orkestrel/reason`, and `@orkestrel/intake` commits on npm | 2026-12-30 | HOLD (count=1) | Wait for npm publication before deleting duplicated local pressure and unit alias tables in `src/core/constants.ts`. |
| D-08 | `inspectTabularFault` dash and `NA` placeholder cells | 2026-12-30 | Dash (`-`) or `NA` placeholder cells appearing in eval tables that must trigger `missing_cell` | 2026-12-30 | HOLD (count=1) | `inspectTabularFault` flags `rawCell.trim().length === 0` only; `#1085` `set2.2d` feeds use blank `''` cells (`blankMissingCell=90`). |
| D-09 | `verifyTabularOutcome` (`totalStatus`) and single tabular retry | 2026-12-30 | Adding a total slot to `orkestrel.tabular-program/v1` and implementing `verifyTabularOutcome` plus targeted retry in `Cortex` (types first through Checkpoint A) | 2026-12-30 | HOLD (count=1) | `cortexTabularAbstain.md` rewritten in Wave 2c against live `CortexDispatcher.#executeTabular` and `inspectTabularFault`; revisit when total verification enters the wire contract (`consensus.md` #10). |
