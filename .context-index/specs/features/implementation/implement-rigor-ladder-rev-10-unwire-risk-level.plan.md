<!-- partial_schema: plan@1 -->

# Implementation Plan: Unwire `risk_level` from implement review depth (implement-rigor-ladder rev 10)

> **Methodology:** adev
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md
> **Review:** PASS_WITH_NOTES (2026-12-06)
> **Platform:** Node.js (ESM `.mjs`), npm, `node:test`; zero external dependencies
> **Implementation mode:** agent-default

**Goal:** Make `/adev:implement` decide per-task review depth from flags, one project-wide `implement_mode`, the routing entry, the remaining floor legs and the tripwire, so that the spec's `risk_level` no longer feeds the baseline, the lite grant or the floor.

**Architecture:** Add one reader for the project-wide row (`projectImplementMode()` in `lib/governance/rigor-mode.mjs`, which reads `policies.medium.implement_mode`). `resolveRigorMode({ skill: "implement" })`, `resolveImplementReviewDepth()` and the `batches` authorization pre-check all call it, so the four verbs (`check-flags`, `resolve-depth`, `batches`, `task-begin`) authorize from the same row. The `risk-level` floor leg, the `high-risk` grant denial, `LITE_NOT_ALLOWED_FOR_HIGH`, `LITE_AUTHORIZATION_ASSUMED` and the `lite-assumed` solo reason are deleted, not hidden behind flags. Shipped specs stay immutable: the superseded clauses of `graduated-review-depth-rev-13`, `graduated-rigor-tiers-rev-4` and `batched-task-dispatch-rev-2` are registered in a "Revision 10" note in ADR 0020 (`.context-index/adrs/0020-implement-rigor-ladder.md`) and pinned by `tests/specs/implement-rigor-ladder-amendments.test.mjs`. `risk_level` keeps its effect on `review_mode`, `validate_mode`, `/adev:route` and test depth.

**Decisions recorded for this plan:**
- **BD-1 (`high`/`low` `implement_mode` ignored silently).** Handled with a small non-fatal advisory. `check-flags` adds an `IMPLEMENT_MODE_IGNORED` entry to its existing `warnings` array when `policies.high.implement_mode` or `policies.low.implement_mode` is set and differs from `policies.medium.implement_mode`. It never changes the exit code (Task 3).
- **BD-2 (routing is the only backstop).** Accepted residual risk, as the operator intended ("routing decides"). No new deterministic backstop. Task 16 records this in the ADR 0020 note, together with the confirmation that the human checkpoint for an `assisted-agent` `lite` task is keyed on `selected_agent`.
- **BEH-16 vs BEH-8 (CON-6 / RI-1).** Implemented under the narrower reading: only the tier and policy exits of `check-flags` change. `INVALID_SPEC_PATH`, `INVALID_TEST_DEPTH`, `RUN_BASE_UNAVAILABLE` and `RUN_BASE_READ_FAILED` stay. Task 17 edits only the BEH-16 sentence of the amendment spec to match.
- **Provisional-inputs helpers (WR-1).** `riskLevelFromSpecText`, `readSpecRiskLevel` and `readNamedSpecRiskLevel` are removed outright. Their importers (`lib/cli/implement.mjs` and `tests/evals/implement-rigor-ladder/replay-distribution.mjs`) are migrated in the same task (Task 8).
- **The `implement-lite-refused-high-risk` plugin eval case** (`evals/implement-lite-refused-high-risk/`, defined by the base spec) asserts the retired `high-risk` denial and would become false. It is retired in Task 1, and Task 16 registers the retirement as superseded. The table test in Task 6 covers the behaviour that replaces it: same routing, same result at any level.

---

## File Structure

**Create:**
- `tests/lib/implement/risk-level-unwired.test.mjs`: the source-level guards. No module imports a removed provisional-inputs symbol (WR-1), and no `lib/` code emits `lite-assumed` (WR-3).

**Delete:**
- `evals/implement-lite-refused-high-risk/` (`case.yaml`, `prompt.md`, `fixture.sh`, `graders/*.md`): its outcome, `lite_denied: high-risk`, is retired.

**Modify:**
- `lib/governance/rigor-mode.mjs`: `parseRigorPolicies()` drops `LITE_NOT_ALLOWED_FOR_HIGH`. `resolveRigorMode({ skill: "implement" })` reads the project-wide row. New `projectImplementMode()` and `ignoredImplementModes()`.
- `lib/implement/review-depth.mjs`: `resolveBaseline()` and `lite_source` read the project-wide row. `liteGrant()` drops `riskLevel` and the `high-risk` denial. `resolveFloor()` drops the `risk-level` leg. `liteCap` becomes `lite_source !== null`. The header ladder comment and JSDoc are rewritten.
- `lib/implement/provisional-inputs.mjs`: no `riskLevel` input and no `spec.risk_level`. The three spec-risk helpers are removed.
- `lib/implement/batching.mjs`: `liteAssumed`, `assumedKeys` and the `lite-assumed` solo reason are removed.
- `lib/cli/implement.mjs`: `check-flags` (project-wide row, `IMPLEMENT_MODE_IGNORED` advisory), `batches` (`liteAuthorizableWithoutRunBase`, `liteGrantedAtRunBase`), `resolve-depth` and `task-begin` stop reading the level. `--spec` read validation is kept. The header comment and usage banners are updated.
- `lib/cli/init-prompt-implement-rigor.mjs`: the lite-warning line, the "Replaced illegal" path and the header comment (BEH-12).
- `tests/evals/implement-rigor-ladder/replay-distribution.mjs` + `results/distribution.json`: migrated off `riskLevelFromSpecText`, header comment updated, distribution regenerated. `run-ab-eval.mjs` `classifyTasks()` drops its `highRisk` depth rule.
- `evals/README.md`: drops the retired case.
- `skills/implement/SKILL.md`, `skills/implement/graduated-review-depth.md`, `skills/implement/references/lite-mode.md`, `skills/implement/references/batched-mode.md` + `providers/*/skills/implement/**` (regenerated).
- `templates/risk-policies-template.yaml`, `templates/risk-tiers/prototype/risk-policies.yaml`, `templates/risk-tiers/strict/risk-policies.yaml`, `.context-index/governance/risk-policies.yaml`: header comments only.
- `docs/cli-reference.md`, `docs/skill-reference.md`, `docs/getting-started.md`, `docs/concepts.md`, `docs/configuration.md`, `docs/governance.md`.
- `.context-index/adrs/0020-implement-rigor-ladder.md`: the "Revision 10" note.
- `.context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md`: the BEH-16 sentence only (Task 17).
- Tests: `tests/governance/rigor-mode.test.mjs`, `tests/lib/implement/run-base.test.mjs`, `tests/cli/test-policy.test.mjs`, `tests/cli/implement-check-flags.test.mjs`, `tests/cli/implement-batches.test.mjs`, `tests/cli/implement-resolve-depth.test.mjs`, `tests/cli/implement-task-begin.test.mjs`, `tests/lib/implement/review-depth.test.mjs`, `tests/lib/implement/review-depth-lite-grant.test.mjs`, `tests/lib/implement/provisional-inputs-parity.test.mjs`, `tests/lib/implement/batching.test.mjs`, `tests/lib/evals/plugin-eval-cases-rigor-ladder.test.mjs`, `tests/cli/init-prompt-implement-rigor.test.mjs`, `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`, `tests/skills/implement-rigor-ladder.test.mjs`, `tests/risk-tiers/implement-mode-presets.test.mjs`, `tests/governance/risk-policies-implement-mode.test.mjs`, `tests/docs/implement-resolve-depth-docs.test.mjs`, `tests/docs/implement-rigor-ladder-docs.test.mjs`, `tests/specs/implement-rigor-ladder-amendments.test.mjs`.

**Reference (read, do not modify):**
- `.context-index/specs/features/implementation/implement-rigor-ladder.spec.md`: the base spec. BEH-2, BEH-4, BEH-5, BEH-8, BEH-12 and BEH-16 are the clauses amended.
- `.context-index/specs/features/implementation/graduated-review-depth-rev-13-rigor-ladder.spec.md`, `.context-index/specs/cross-cutting/graduated-rigor-tiers-rev-4-lite-tier.spec.md`, `.context-index/specs/features/implementation/batched-task-dispatch-rev-2-resolved-depth.spec.md`: shipped and immutable. Superseded in part (Task 16).
- `.context-index/research/spec-risk-level-vs-routing-classification.md`: the 3–6% / 10% / 4.5% figures for the ADR note.
- `lib/test-strategies/depth.mjs`: its `risk-level` **test-depth** floor is out of scope and stays.
- `docs/test-strategies.md` and `docs/configuration.md:135`: these name the test-depth `risk-level` floor, which is unchanged. Do not edit them.
- `docs/release-highlights.md`: historical. Do not edit.

## Context Packets

### Task 1 Context
- Spec: amendment "Decisions recorded for this plan" (eval retirement) and BEH-5 (`high-risk` retired)
- Base spec: `implement-rigor-ladder.spec.md` line ~405 (definition of `implement-lite-refused-high-risk`)
- Source files: `evals/implement-lite-refused-high-risk/**`, `evals/README.md`, `tests/lib/evals/plugin-eval-cases-rigor-ladder.test.mjs` (`CASES`, the case test at ~187, the span rows at ~222-223, block `b` in the fixtures test at ~351-382)
- Heuristics: 4 entries for module `implementation` (see ## Heuristics)

### Task 2 Context
- Spec: BEH-16, Acceptance Criterion "`LITE_NOT_ALLOWED_FOR_HIGH` gone"
- Source files: `lib/governance/rigor-mode.mjs` (full; `parseRigorPolicies` ~50-100), `lib/cli/implement.mjs` (header exit comments ~56-96, usage banners ~1247-1283)
- Tests to update: `tests/governance/rigor-mode.test.mjs` (~256, ~296), `tests/lib/implement/run-base.test.mjs` (~370), `tests/cli/test-policy.test.mjs` (~443), `tests/cli/implement-check-flags.test.mjs` (~86-91, ~201), `tests/cli/implement-batches.test.mjs` (~460-467)
- Review notes: CON-6, RI-1 (see ## Review Notes)

### Task 3 Context
- Spec: BEH-2, BEH-16 "`check-flags` output", Acceptance Criterion "One policy row" (check-flags half)
- Source files: `lib/governance/rigor-mode.mjs` (`resolveRigorMode`/`resolveRawMode` ~118-159), `lib/cli/implement.mjs` (`check-flags` ~170-290)
- Tests to update: `tests/governance/rigor-mode.test.mjs` (~221), `tests/cli/implement-check-flags.test.mjs` ("policy authorization follows the spec's risk level", ~155-161)
- Review notes: BD-1 (see ## Review Notes)

### Task 4 Context
- Spec: BEH-2, BEH-5 (a) ("project-wide `implement_mode: lite`"), Acceptance Criterion "One policy row" (resolver half)
- Source files: `lib/implement/review-depth.mjs` (`resolveBaseline` ~650-667, `resolveImplementReviewDepth` ~740-780)
- Tests to update: `tests/lib/implement/review-depth-lite-grant.test.mjs` (~191), `tests/cli/implement-resolve-depth.test.mjs` (~225-235, which use `low.implement_mode`)

### Task 5 Context
- Spec: BEH-5 (c) and the `lite_denied` value set
- Source files: `lib/implement/review-depth.mjs` (`liteGrant` ~133-170, the `liteGrant(...)` call ~790-800, header comment ~48-56)
- Tests to update: `tests/lib/implement/review-depth-lite-grant.test.mjs` (the table at ~55-75, ~76, ~107, ~126, ~196), `tests/lib/implement/provisional-inputs-parity.test.mjs` (scenario "--lite on a high-risk spec", ~120)

### Task 6 Context
- Spec: BEH-4 (including "The lite cap"), Acceptance Criteria "Same routing, any level", "No `risk-level` leg" and "Lite cap on high specs"
- Source files: `lib/implement/review-depth.mjs` (header ladder ~1-56, `resolveFloor` ~485-600, `liteCap` ~780, JSDoc ~675-735)
- Tests to update: `tests/lib/implement/review-depth.test.mjs` (~201, ~212, ~221, ~234), `tests/lib/implement/review-depth-lite-grant.test.mjs` (~263)

### Task 7 Context
- Spec: BEH-8 (`--run-base` requirement, `LITE_AUTHORIZATION_ASSUMED` retired, unresolvable spec), Acceptance Criterion "`batches` without a resolvable spec"
- Source files: `lib/cli/implement.mjs` (`batches` ~600-690, `liteAuthorizableWithoutRunBase` ~692-725, `liteGrantedAtRunBase` ~727-780, batches usage text ~1194-1215), `lib/implement/batching.mjs` (JSDoc ~60-80, `assumedKeys` ~101, solo reason ~215)
- Tests to update: `tests/cli/implement-batches.test.mjs` (~420-450), `tests/lib/implement/batching.test.mjs` (~605-617)
- Superseded spec text, for reference only: `batched-task-dispatch-rev-2-resolved-depth.spec.md` "Assumed authorization" (~38) and its criterion (~55)
- Review notes: RI-2, WR-3 (see ## Review Notes)

### Task 8 Context
- Spec: BEH-8 ("Unresolvable spec", "Explicit `--spec` is still validated"), Output Contract `provisional-inputs.mjs` row
- Source files: `lib/implement/provisional-inputs.mjs` (full), `lib/cli/implement.mjs` (imports ~129-136, resolve-depth/task-begin spec read ~957-1000), `tests/evals/implement-rigor-ladder/replay-distribution.mjs` (~36, ~290-300)
- Review notes: WR-1 (see ## Review Notes)

### Task 9 Context
- Spec: Acceptance Criteria "One policy row" and "`batches` without a resolvable spec"
- Source files: `tests/lib/implement/provisional-inputs-parity.test.mjs` (full), `tests/cli/implement-task-begin.test.mjs` (fixture helpers), `tests/cli/implement-check-flags.test.mjs` (`fixtureRepo`)
- Review notes: WR-2 (see ## Review Notes)

### Task 10 Context
- Spec: BEH-12, Acceptance Criterion "Init prompt"
- Source files: `lib/cli/init-prompt-implement-rigor.mjs` (header ~15-25, `printLiteWarning` ~284-293, write block ~365-415)
- Tests to update: `tests/cli/init-prompt-implement-rigor.test.mjs` (~355-362, which asserts "Replaced illegal")

### Task 11 Context
- Spec: Acceptance Criterion "Replay"
- Source files: `tests/evals/implement-rigor-ladder/replay-distribution.mjs` (header ~1-27), `tests/evals/implement-rigor-ladder/results/distribution.json`, `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`, `tests/evals/implement-rigor-ladder/run-ab-eval.mjs` (`classifyTasks` ~303-350; `specRiskLevel` ~280), and its callers `tests/evals/implement-rigor-ladder/run-nonconvergent.mjs` and `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`

### Task 12 Context
- Spec: Output Contract skills row, Acceptance Criteria "Docs and skills" (skills half) and "No `risk-level` leg" (source grep)
- Source files: `skills/implement/graduated-review-depth.md` (~20-25, ~43, ~80-105, ~159, ~199), `skills/implement/SKILL.md` (~55), `skills/implement/references/lite-mode.md` (~67), `skills/implement/references/batched-mode.md` (~19), `scripts/sync-provider-skills.mjs`
- Tests to update: `tests/skills/implement-rigor-ladder.test.mjs` (~467, ~511-512, ~680)

### Task 13 Context
- Spec: Output Contract templates row
- Source files: `templates/risk-policies-template.yaml` (header ~1-31), `.context-index/governance/risk-policies.yaml` (header ~1-31), `templates/risk-tiers/{prototype,strict}/risk-policies.yaml` (header only)
- Tests to update: `tests/risk-tiers/implement-mode-presets.test.mjs` (~30, test title), `tests/governance/risk-policies-implement-mode.test.mjs` (~5-15)
- Constraint (review suggestion BD-3): edit comment lines as text only. Never parse and re-serialize the file (see `lib/governance-splice.mjs` for why).

### Task 14 Context
- Spec: Output Contract `docs/` row (cli-reference, skill-reference, getting-started)
- Source files: `docs/cli-reference.md` (~655-770), `docs/skill-reference.md` (~325-345), `docs/getting-started.md` (~157)
- Tests to update: `tests/docs/implement-resolve-depth-docs.test.mjs` (~57)
- Review notes: RI-3 (see ## Review Notes)

### Task 15 Context
- Spec: Output Contract `docs/` row (concepts, configuration, governance), Acceptance Criteria "`LITE_NOT_ALLOWED_FOR_HIGH` gone" (grep) and "Docs and skills"
- Source files: `docs/concepts.md` (~94-115), `docs/configuration.md` (~600-615), `docs/governance.md` (~215-225)
- Tests to update: `tests/docs/implement-rigor-ladder-docs.test.mjs` (~78, ~115, ~133)

### Task 16 Context
- Spec: Output Contract ADR 0020 and `graduated-review-depth-rev-13` rows
- ADR: `.context-index/adrs/0020-implement-rigor-ladder.md` (Decision ~29-60, Consequences ~62-100, which hold the high-risk floor, the high-risk `auto-agent` → `quick` rule and the `high.implement_mode` advice)
- Superseded specs (read only): `graduated-review-depth-rev-13-rigor-ladder.spec.md`, `graduated-rigor-tiers-rev-4-lite-tier.spec.md` (~29, ~31, ~55), `batched-task-dispatch-rev-2-resolved-depth.spec.md` (~38, ~55)
- Research: `.context-index/research/spec-risk-level-vs-routing-classification.md` ("Is full review worth it")
- Source files: `tests/specs/implement-rigor-ladder-amendments.test.mjs` (`section()` and `bullets()` helpers, the ADR tests ~216-240)
- Review notes: CON-1, CON-2, CON-3, BD-2 (see ## Review Notes)

### Task 17 Context
- Spec: BEH-16 (the first sentence only)
- Review notes: CON-6, RI-1 (resolved in code by Task 2; this task aligns the spec text)

## Heuristics

> These heuristics are a snapshot from plan generation for review convenience.
> At execution time, `/adev:implement` reads from the live heuristic store.

### Heuristic: A universal coverage claim must ship with the predicate that checks it (confidence: medium)
- **Pattern:** When closing a coverage gap in a spec or acceptance criterion, state the executable check alongside the claim: the exact command or match, and the paths it runs over. Scope it to live surfaces (skills/, providers/, docs/) and exclude directories that archive review and validate artifacts, since those necessarily quote the pattern being forbidden. Match on the meaningful component rather than an exact string, so equivalent forms are both caught.
- **Anti-pattern:** Answer a repeatedly-missed surface by widening the assertion to "no occurrence anywhere in the repository".
- **Applies to:** the source greps in Tasks 12 and 15, and the import guard in Task 8. Scope each one to `lib/`, `skills/`, `templates/` and `docs/`, minus `docs/release-highlights.md`. Never scan `.context-index/`.

### Heuristic: Use session JSONL for token measurement, not file-size estimates (confidence: medium)
### Heuristic: Cache reads are 71% of session cost — minimize context accumulation (confidence: medium)
### Heuristic: Summarized skill output produces equivalent artifact quality (confidence: medium)

## Parallelization

- Group A (sequential): Task 1 → Task 2 → Task 3 → Task 4 → Task 5 → Task 6 → Task 7 → Task 8 → Task 9 → Task 11 → Task 12
- Group B (independent): Task 10
- Group C (sequential): Task 13 → Task 14
- Group D (sequential): Task 16 → Task 17

Group A is the code chain. Tasks 2–9 share `lib/cli/implement.mjs`, `lib/implement/review-depth.mjs`, `lib/governance/rigor-mode.mjs` and the parity test. Task 11 re-runs the replay against the finished resolver. Task 12's source grep needs every `lib/` change done. Groups B, C and D touch no Group A file.

Task 15 runs last, after every group. Its `LITE_NOT_ALLOWED_FOR_HIGH` absence grep covers `lib/`, `skills/`, `templates/` and `docs/`, so it depends on Tasks 2, 12, 13 and 14.

## Task Summary

| # | Title | Complexity | Strategy | Depends On | Files |
|---|-------|-----------|----------|------------|-------|
| 1 | Retire the `implement-lite-refused-high-risk` eval case | small | unit | — | 0 create, 2 modify, 1 dir delete |
| 2 | Retire `LITE_NOT_ALLOWED_FOR_HIGH` | small | unit | — | 0 create, 7 modify |
| 3 | One project-wide `implement_mode` for `resolveRigorMode` and `check-flags` (+ BD-1 advisory) | medium | unit | Task 2 | 0 create, 4 modify |
| 4 | Resolver baseline and `lite_source` read the project-wide row | small | unit | Task 3 | 0 create, 3 modify |
| 5 | Lite grant drops the `high-risk` condition | small | unit | Task 1, Task 4 | 0 create, 3 modify |
| 6 | Floor drops the `risk-level` leg; lite cap applies to every spec | medium | unit | Task 5 | 0 create, 3 modify |
| 7 | `batches` authorizes without resolving the spec | medium | unit | Task 3, Task 6 | 0 create, 4 modify |
| 8 | Remove the spec risk level from provisional inputs | medium | unit | Task 7 | 1 create, 4 modify |
| 9 | Four-verb authorization parity from one policy file | small | unit | Task 8 | 0 create, 1 modify |
| 10 | Init implement-rigor prompt drops the high-risk special case | small | unit | — | 0 create, 2 modify |
| 11 | Re-run the EV-5 replay and regenerate `distribution.json` | small | unit | Task 8 | 0 create, 5 modify |
| 12 | Implement skill wording + provider mirrors + skill source grep | medium | unit | Task 8, Task 11 | 0 create, 5 modify + mirrors |
| 13 | Risk-policies header comments (text-level) | small | unit | — | 0 create, 6 modify |
| 14 | Docs: cli-reference, skill-reference, getting-started | small | unit | Task 13 | 0 create, 4 modify |
| 15 | Docs: concepts, configuration, governance + absence grep | small | unit | Task 2, Task 12, Task 13, Task 14 | 0 create, 4 modify |
| 16 | ADR 0020 "Revision 10" note and supersession registration | small | unit | — | 0 create, 2 modify |
| 17 | Align the amendment's BEH-16 exit-set sentence | small | unit | Task 16 | 0 create, 1 modify |

## Review Notes

> Carried forward from the PASS_WITH_NOTES review (`.context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.review.md`). `adev review-notes show` returned `section: null` for every warning, so the cited sections below are taken from each finding's own "location" in the `.review.md`. Each warning is assigned to the task that resolves it.

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| CON-1 | `LITE_NOT_ALLOWED_FOR_HIGH` supersession of `graduated-rigor-tiers-rev-4` is unregistered | Output Contract | Task 16 |
| CON-2 | `LITE_AUTHORIZATION_ASSUMED` / `lite-assumed` supersession of `batched-task-dispatch-rev-2` is unregistered (only those items; Segment rule and Batch verification stand) | Output Contract / BEH-8 | Task 16 |
| CON-3 | ADR 0020 note must explicitly supersede the high-risk floor, the high-risk `auto-agent` → `quick` rule and the `high.implement_mode` advice, and name the replacement opt-out | Output Contract (ADR 0020 row) | Task 16 |
| CON-6 | BEH-16 "exits 1 with `CONFLICTING_TIER_FLAGS` or `INVALID_TIER` only" contradicts BEH-8's `INVALID_SPEC_PATH` | BEH-16 | Task 2 |
| RI-1 | Same BEH-16 sentence vs the usage banner exit set; drop `LITE_NOT_ALLOWED_FOR_HIGH` from banners | BEH-16 | Task 2 |
| RI-2 | `lib/implement/batching.mjs` (`assumedKeys`, `lite-assumed`, `liteAssumed`) has no Output Contract row | Output Contract | Task 7 |
| RI-3 | `docs/getting-started.md:157` still describes the `risk-level` leg | Output Contract (`docs/` row) | Task 14 |
| WR-1 | Removal of the spec-risk helpers is conditional; `replay-distribution.mjs` is an unnamed importer | Output Contract (`provisional-inputs.mjs` row) | Task 8 |
| WR-2 | Nothing asserts `batches` and `task-begin` agree with `check-flags`/`resolve-depth` from one policy file | Acceptance Criteria ("One policy row") | Task 9 |
| WR-3 | `batching.mjs` and its tests asserting `lite-assumed` are not covered; add a no-emission test | BEH-8 | Task 7 |
| BD-1 | `high.implement_mode` is ignored with no signal | BEH-2 / BEH-16 | Task 3 |
| BD-2 | Routing is the only backstop for high-risk tasks; record the accepted residual risk | BEH-4 / BEH-5 | Task 16 |

Task 17 also closes CON-6 and RI-1 in the spec text, after Task 2 has implemented the narrower reading. Review suggestion BD-3 (text-level header edits, values byte-identical) is folded into Tasks 11 and 13. CON-7 is folded into Tasks 7 and 8. RI-4 ("has no effect on `batches`" is too broad) is left unedited, because the operator limited spec edits to the BEH-16 sentence. The carry-forward advisory it names is unchanged behaviour, and Task 7's tests do not assert its absence.

## Tasks

> Work on the current branch `spec/implementation/unwire-risk-level`. Do not create a new branch. Every commit carries the trailers `Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md` and `Plan-task: <N>`. Commit hooks in this repository require the `Spec:` trailer on spec-tracked files. Each task leaves `npm test` green at its own commit. Every test the task's change breaks is updated in that same task.

### Task 1: Retire the `implement-lite-refused-high-risk` eval case [specialist: none]

**Charter capability:** adev:implement (depth-graded review per task)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Delete: `evals/implement-lite-refused-high-risk/` (whole directory: `case.yaml`, `prompt.md`, `fixture.sh`, `graders/{forwarded-lite-flag,resolve-depth-with-lite,lite-denied-high-risk,skill-fired,no-lite-depth-event,depth-resolved}.md`)
- Modify: `evals/README.md:25`
- Test: `tests/lib/evals/plugin-eval-cases-rigor-ladder.test.mjs`

**Tests:** `tests/lib/evals/plugin-eval-cases-rigor-ladder.test.mjs`

- [ ] **Implement**
  - Delete the case directory and drop its name from the case list in `evals/README.md`.
  - In the test file, take `'implement-lite-refused-high-risk'` out of `CASES`.
  - Delete the test `implement-lite-refused-high-risk: a high-risk spec, an operator --lite, and no lite event`.
  - Delete the two span rows that read that case's graders. The remaining rows still cover `resolve-depth` and `check-flags` argument spans, through `implement-no-self-selected-lite`. If a `check-flags --lite` span row no longer has a grader to read, drop it rather than inventing one.
  - In the fixtures test (`implement fixtures: ... denied lite on the high-risk spec`), remove scaffold block `b` and retitle the test to describe what remains (the `implement-no-self-selected-lite` checks).
  - This case is retired here, before the grant changes in Task 5. Once `high-risk` is no longer emitted, the scaffolded fixture would resolve `lite`, and the test would fail.
- [ ] **Verify**: `node --test tests/lib/evals/plugin-eval-cases-rigor-ladder.test.mjs` passes. `grep -rn "implement-lite-refused-high-risk" evals tests lib skills docs` returns nothing.
- [ ] **Commit**

```bash
git add -A evals/implement-lite-refused-high-risk evals/README.md tests/lib/evals/plugin-eval-cases-rigor-ladder.test.mjs
git commit -m "test(implementation): retire the implement-lite-refused-high-risk eval case

Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md
Plan-task: 1"
```

### Task 2: Retire `LITE_NOT_ALLOWED_FOR_HIGH` [specialist: none]

**Charter capability:** adev:implement (depth-graded review per task)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/governance/rigor-mode.mjs:50-100` (`parseRigorPolicies` and its header comment)
- Modify: `lib/cli/implement.mjs` (the header exit-code comments at ~58, ~77, ~94; the usage banner lines at ~1249, ~1267, ~1273, ~1281)
- Test: `tests/governance/rigor-mode.test.mjs`, `tests/lib/implement/run-base.test.mjs`, `tests/cli/test-policy.test.mjs`, `tests/cli/implement-check-flags.test.mjs`, `tests/cli/implement-batches.test.mjs`

**Tests:** the five suites above. 7 existing assertions flip. This is within the sizing limit, so all of them are updated here.

**Sensitive path:** `lib/governance/**` is a configured sensitive path, so expect the `sensitive-path` floor leg on this task.

- [ ] **Implement**
  - Delete the `policies.high?.implement_mode === "lite"` throw in `parseRigorPolicies()`, and the `LITE_NOT_ALLOWED_FOR_HIGH` bullet in its comment. `high.implement_mode: lite` is still checked against `RIGOR_MODES`, so `INVALID_TIER` still fires for a value outside the set.
  - Drop `LITE_NOT_ALLOWED_FOR_HIGH` from every exit-code comment and usage banner in `lib/cli/implement.mjs`. Do **not** remove `INVALID_SPEC_PATH`, `INVALID_TEST_DEPTH`, `RUN_BASE_UNAVAILABLE` or `RUN_BASE_READ_FAILED` from the `check-flags` lists. This is the narrower BEH-16 reading (CON-6 / RI-1): only the policy and tier exits change.
- [ ] **Verify**
  - Turn each assertion that expected the throw into an acceptance assertion:
    - `rigor-mode.test.mjs` (~256, ~296): `loadRigorPolicies`/`parseRigorPolicies` returns the map for `high.implement_mode: lite`. Keep the second test's assertion that `lite` stays legal for `review_mode`/`validate_mode` at `high`.
    - `run-base.test.mjs` (~370): loading `high.implement_mode: lite` at run_base succeeds.
    - `test-policy.test.mjs` (~443): drop the `LITE_NOT_ALLOWED_FOR_HIGH` case from its malformed-policy table.
    - `implement-check-flags.test.mjs`: remove the case at ~86-91 from `POLICY_CASES`, and the one at ~201 from the working-tree table. Add one test: `check-flags` exits 0 on a committed `high.implement_mode: lite` file.
    - `implement-batches.test.mjs` (~463): drop the `LITE_NOT_ALLOWED_FOR_HIGH` row from the malformed-policy cases.
  - Run `node --test` on the five suites, then `grep -rn LITE_NOT_ALLOWED_FOR_HIGH lib/`. The grep must return nothing.
- [ ] **Commit**: `feat(implementation): accept high.implement_mode: lite (retire LITE_NOT_ALLOWED_FOR_HIGH)` with the `Spec:` and `Plan-task: 2` trailers.

### Task 3: One project-wide `implement_mode` for `resolveRigorMode` and `check-flags` [specialist: none]

**Depends on:** Task 2
**Charter capability:** adev:implement (depth-graded review per task)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/governance/rigor-mode.mjs:118-159` (`resolveRigorMode`, `resolveRawMode`, the precedence comment), plus two new exports
- Modify: `lib/cli/implement.mjs:170-290` (`check-flags`)
- Test: `tests/governance/rigor-mode.test.mjs`, `tests/cli/implement-check-flags.test.mjs`

**Tests:** `tests/governance/rigor-mode.test.mjs`, `tests/cli/implement-check-flags.test.mjs`

**Sensitive path:** `lib/governance/**`.

- [ ] **Implement**
  - In `rigor-mode.mjs`, add `export const IMPLEMENT_POLICY_LEVEL = "medium"` and `export function projectImplementMode(policies)`, which returns `policies?.medium?.implement_mode ?? null`. This is the single reader of the project-wide row. `review-depth.mjs` (Task 4) and `batches` (Task 7) call it too.
  - In `resolveRawMode`, when `skill === "implement"`, key the policy lookup on `IMPLEMENT_POLICY_LEVEL` whatever `riskLevel` is passed. Every other skill still keys on `riskLevel`, which falls back to `medium` when unknown. Update the precedence comment: "3. policy — review/validate: spec risk_level → risk-policies.yaml; implement: the project-wide `policies.medium.implement_mode`".
  - Add `export function ignoredImplementModes(policies)`. It returns `[{ level, value, effective }]` for each of `high` and `low` whose `implement_mode` is non-null and differs from `projectImplementMode(policies)`. This is the BD-1 signal.
  - In `check-flags`, keep the `--spec` read and its `INVALID_SPEC_PATH` exit, because they are input validation (BEH-8 "Explicit `--spec` is still validated"). Stop parsing `risk_level` from the text, call `resolveRigorMode({ skill: "implement", policies, tierOverride: tier })`, and drop the `parseFrontmatterFields` import if nothing else in the file uses it.
  - In `check-flags`, add one `warnings` entry per `ignoredImplementModes(policies)` result. Use the policies at run_base. The entry has `code: "IMPLEMENT_MODE_IGNORED"` and a message of the form ``IMPLEMENT_MODE_IGNORED: policies.high.implement_mode is 'full' but /adev:implement reads only policies.medium.implement_mode ('lite'); set medium, or pass --tier full for a run``. It is non-fatal, and the exit code stays 0.
- [ ] **Verify**
  - `rigor-mode.test.mjs` (~221): `resolveRigorMode({ skill: "implement", riskLevel: "low", policies: { low: { implement_mode: "lite" } } })` now returns `quick`, because medium is absent. Add these:
    - For every `riskLevel` in `high`, `medium`, `low` and `undefined`, implement resolves `lite` under `{ high: { implement_mode: "full" }, medium: { implement_mode: "lite" }, low: { implement_mode: "quick" } }`.
    - For the same levels, implement resolves `quick` when only `high`/`low` set one.
    - `review` and `validate` still key on the level, so the existing tests at ~31-77 pass unmodified.
    - `ignoredImplementModes` returns the expected rows, and `[]` when they match or are absent.
  - `implement-check-flags.test.mjs`: replace "policy authorization follows the spec's risk level" (~155-161) with "policy authorization reads the project-wide row". Use the One-policy-row fixture: for spec levels `high`, `medium` and `low`, `check-flags` prints `lite_authorized: true` and `lite_source: "policy"`, with `IMPLEMENT_MODE_IGNORED` warnings for `high` and `low`. Add a case where `medium` lacks `implement_mode` and `low` says `lite`: `lite_authorized: false` at every level. Add a case where an unreadable `--spec` still exits 1 with `INVALID_SPEC_PATH`.
  - Run both suites.
- [ ] **Commit**: `feat(implementation): read implement_mode from the project-wide medium row in check-flags` + trailers (`Plan-task: 3`).

### Task 4: Resolver baseline and `lite_source` read the project-wide row [specialist: none]

**Depends on:** Task 3
**Charter capability:** adev:implement (depth-graded review per task)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/implement/review-depth.mjs:650-667` (`resolveBaseline`), `:740-760` (`lite_source`)
- Test: `tests/lib/implement/review-depth-lite-grant.test.mjs`, `tests/cli/implement-resolve-depth.test.mjs`, `tests/lib/implement/review-depth.test.mjs`

**Tests:** the three suites above

- [ ] **Implement**
  - Import `projectImplementMode` and `IMPLEMENT_POLICY_LEVEL` from `../governance/rigor-mode.mjs`.
  - `resolveBaseline(tierFlag, policies)` drops its `riskLevel` parameter and reads `projectImplementMode(policies)`. Its `InvalidTierError` reports `level: IMPLEMENT_POLICY_LEVEL`.
  - `lite_source` is `'policy'` when `projectImplementMode(policies) === 'lite'` and no `--tier` is given.
  - Leave `riskLevel` in use only where Tasks 5 and 6 remove it (the grant and the floor/cap), so this commit changes only the baseline.
- [ ] **Verify**
  - `review-depth-lite-grant.test.mjs` (~191): a policy `low: lite` no longer authorizes, so the result is `lite_source: null`, `lite_denied: 'not-authorized'`. Rewrite the test to assert that, and add the `medium: lite` counterpart for a `spec.risk_level: 'low'` spec, which gives `lite_source: 'policy'`.
  - `implement-resolve-depth.test.mjs` (~225-235): change the fixtures from `low:` to `medium:` (the spec fixture is `risk_level: low`), so they keep testing what they were written for: policy authorization and the committed-versus-working-tree read.
  - Add one test to `review-depth.test.mjs`: with `policies: { high: { implement_mode: "full" } }` and `spec.risk_level: "high"`, the baseline is `quick` / `default-quick`.
  - Update any other suite this change breaks, in this same task.
    - Known candidate: `tests/cli/implement-depth-fixture.mjs`. Its default `policies` is `low: quick` with a `risk_level: low` spec, so `source` moves from `policy-baseline` to `default-quick` while `depth` stays `quick`. Change its default to `medium: quick` so its dependents (`implement-resolve-depth.test.mjs`, `implement-task-begin.test.mjs`, `implement-lite-report.test.mjs`) keep their meaning. Also check `implement-batches.test.mjs` for `low:`/`high:` `implement_mode` fixtures. `batches` still reads the spec level until Task 7, so only resolver-side expectations move here.
    - Then run `node --test tests/cli/implement-*.test.mjs tests/lib/implement/*.test.mjs`.
- [ ] **Commit**: `feat(implementation): resolve the implement baseline from the project-wide implement_mode` + trailers (`Plan-task: 4`).

### Task 5: Lite grant drops the `high-risk` condition [specialist: none]

**Depends on:** Task 1, Task 4
**Charter capability:** adev:implement (depth-graded review per task)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/implement/review-depth.mjs:133-170` (`liteGrant` + JSDoc), `:790-800` (its call), `:48-56` (the `lite_denied` list in the header comment)
- Test: `tests/lib/implement/review-depth-lite-grant.test.mjs`, `tests/lib/implement/provisional-inputs-parity.test.mjs`

**Tests:** the two suites above

- [ ] **Implement**
  - `liteGrant({ authorized, routingEntry, provisionalLegs, parallel, liteUnavailable })` loses `riskLevel` and the `deny('high-risk')` line.
  - Condition (c) in the JSDoc becomes "no provisional floor leg holds (`boundary`, `sensitive-path`, `routing`), else `floor:<first leg>`".
  - The resolver stops passing `riskLevel`.
  - The header's `lite_denied` value list becomes `not-authorized`, `no-routing-entry`, `floor:<leg>`, `parallel`, or null.
- [ ] **Verify**
  - `review-depth-lite-grant.test.mjs`:
    - In the grant truth table (~55-75), drop the `"high-risk"` variant of condition (c), keeping `ok` and `floor:sensitive-path`.
    - ~76 becomes "the first floor leg is named". It keeps the `twoLegs` half and drops `highAndFloor`.
    - ~107: an assertion that relied on `high-risk` ordering now expects `floor:sensitive-path`.
    - ~196 becomes "a high-risk `auto-agent` task with `--lite` resolves `lite`".
    - ~126 is unchanged: `no-routing-entry` still wins.
    - ~263 still asserts `lite_denied: "high-risk"` for a sensitive path. Change it to `floor:sensitive-path`. Its depth assertion stays until Task 6 changes the cap.
  - `provisional-inputs-parity.test.mjs` (~120): for "--lite on a high-risk spec", set `expected` to the tasks the routing and floor allow. Tasks routed `auto-agent` without a floor leg are granted. `assisted-agent` tasks are still denied `floor:risk-level` at this commit. Compute the set from the fixture's routing table. Do not add a comment about the later task: comments must not narrate change history (constitution anti-pattern). Task 6 replaces this expectation.
  - Run both suites, then `grep -rn "'high-risk'" lib/implement`. The grep must return nothing.
- [ ] **Commit**: `feat(implementation): stop denying lite on high-risk specs in the lite grant` + trailers (`Plan-task: 5`).

### Task 6: Floor drops the `risk-level` leg; the lite cap applies to every spec [specialist: none]

**Depends on:** Task 5
**Charter capability:** adev:implement (depth-graded review per task)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/implement/review-depth.mjs:1-56` (the header ladder comment), `:485-560` (`resolveFloor` JSDoc and legs), `:675-735` (the `resolveImplementReviewDepth` JSDoc for `spec` and `routingEntry`), `:780` (`liteCap`)
- Test: `tests/lib/implement/review-depth.test.mjs`, `tests/lib/implement/review-depth-lite-grant.test.mjs`, `tests/lib/implement/provisional-inputs-parity.test.mjs`

**Tests:** the three suites above

- [ ] **Implement**
  - Delete `if (spec?.risk_level === 'high' && selectedAgent !== 'auto-agent') legs.push('risk-level');` and its JSDoc bullet.
  - `const liteCap = lite_source !== null;`, and drop the now-unused `riskLevel` local.
  - Rewrite the header ladder comment's steps 2–4 and the JSDoc. The baseline is the project-wide `policies.medium.implement_mode`. The legs are `routing`, `boundary`, `sensitive-path` and `critical-finding`. The lite cap applies whenever lite is authorized. `spec` is read only for `specPath`, for the own-lifecycle-log exclusion.
  - Leave `REVIEW_DEPTH_RESOLVED_KEYS` and every `floor_legs` reader unchanged. Historic events carrying `risk-level` stay valid on read (BEH-4).
- [ ] **Verify**
  - `review-depth.test.mjs`:
    - ~201 becomes "high-risk: `auto-agent` and `assisted-agent` both resolve `quick` with no floor leg".
    - ~212: with no routing entry on a high-risk spec, `floor_legs` is `[]`.
    - ~221 keeps its assertion over all three levels.
    - ~234: a high-risk `human-only` task gets `floor_legs: ["routing"]` and `full`.
    - Update the file's header comment (~5), which lists the legs.
  - `review-depth-lite-grant.test.mjs` (~263) becomes "lite cap: a high-risk spec is capped like any other". With `--lite` and `targetPaths: ["src/auth/x.ts"]`, the result is `quick` with `floor_cap: "quick"`.
  - Add the **"Same routing, any level"** table test to `review-depth.test.mjs`.
    - Cross `selected_agent` ∈ {`auto-agent`, `assisted-agent`, `human-only`, no entry}, lite authorization ∈ {none, `liteFlag`, policy `medium: lite`} and pass ∈ {provisional, final}.
    - For each cell, `depth`, `source`, `floor_legs`, `lite_denied` and `floor_cap` must be identical for `spec.risk_level` ∈ {`high`, `medium`, `low`, absent}.
    - On the final pass, reuse the file's existing git-fixture helper for `baseSha`/`projectRoot`.
  - Add the **"Lite cap on high specs"** test.
    - With `--lite`, a `risk_level: high` `assisted-agent` task declaring a sensitive path resolves `quick` with `floor_cap: "quick"`, on both passes.
    - With `task.had_critical_finding: true` on the final pass, it resolves `full`.
  - `provisional-inputs-parity.test.mjs`: the "--lite on a high-risk spec" scenario now expects the same set as "--lite on a medium-risk spec".
  - Run the three suites, then `grep -rn "'risk-level'\|\"risk-level\"" lib/implement`. The grep must return nothing.
- [ ] **Commit**: `feat(implementation): remove the risk-level floor leg from implement review depth` + trailers (`Plan-task: 6`).

### Task 7: `batches` authorizes without resolving the spec [specialist: none]

**Depends on:** Task 3, Task 6
**Charter capability:** adev:implement (batched dispatch)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/cli/implement.mjs:640-780` (`batches` call site, `liteAuthorizableWithoutRunBase`, `liteGrantedAtRunBase`), `:1194-1215` (batches usage text), `:60-80` (header comment for batches)
- Modify: `lib/implement/batching.mjs:60-80, 101, 215` (`liteAssumed` option, `assumedKeys`, `lite-assumed` reason)
- Test: `tests/cli/implement-batches.test.mjs`, `tests/lib/implement/batching.test.mjs`

**Tests:** the two suites above

- [ ] **Implement**
  - `liteAuthorizableWithoutRunBase({ projectRoot, tierFlag })` returns true when `tierFlag === "lite"`, or when `projectImplementMode(policies) === "lite"` in the working tree or committed at HEAD. Drop the spec read and the "any level" branch, and rewrite the JSDoc.
  - `liteGrantedAtRunBase()` drops `riskLevel`, `assumeAuthorization`, the `LITE_AUTHORIZATION_ASSUMED` advisory and the `assumed` set. It returns `{ granted, advisories }`.
    - Pass `specPath` through only as a string, for the own-lifecycle-log exclusion. Use `null` when the header names none.
    - Each eligible task is granted or denied from the flags, the policy at run_base, the routing entry and the floor legs.
  - At the `batches` call site, remove `liteAssumed`.
  - In `batching.mjs`, remove the `liteAssumed` option, `assumedKeys` and the `"lite-assumed"` branch of the solo reason. A solo task's lite reason is `"lite"` or null.
  - Rewrite the batches usage text: drop the "assumed" sentences and "at the spec's risk level (any level when the spec cannot be resolved)". `--run-base` is required with `--lite`/`--tier lite`, or with no `--tier` when the project-wide `implement_mode` is `lite` in the working tree or at HEAD.
  - The prior-run carry-forward advisory for a plan with no `Spec:` header is unchanged (review RI-4).
- [ ] **Verify**
  - `implement-batches.test.mjs` (~420-450):
    - The two "fails closed toward exclusion" tests become "an unresolvable spec header grants as a resolvable one does". Do this for no header and for an unreadable spec, both under a committed policy `medium: lite`.
    - In both, `out.solo` equals the resolvable-spec run's solo set, with reason `"lite"`. The exit is 0, there is no `INVALID_SPEC_PATH`, and no advisory has type `LITE_AUTHORIZATION_ASSUMED`.
    - Keep the `--lite` and `--tier quick` unresolvable cases, minus their `LITE_AUTHORIZATION_ASSUMED` assertions.
    - Add: without `--run-base`, `batches` exits 1 when the project-wide row is `lite`. It exits 0 when only `high`/`low` say `lite`.
  - `batching.test.mjs` (~605-617): delete the `liteAssumed` test. Add: no solo entry or `BATCH_SOLO_FORCED` advisory ever carries `reason: "lite-assumed"`, and an unknown `liteAssumed` option is ignored.
  - Run both suites, then `grep -rn "lite-assumed\|LITE_AUTHORIZATION_ASSUMED\|assumedKeys\|liteAssumed" lib/`. The grep must return nothing.
- [ ] **Commit**: `feat(implementation): decide batches lite authorization without resolving the plan's spec` + trailers (`Plan-task: 7`).

### Task 8: Remove the spec risk level from provisional inputs [specialist: none]

**Depends on:** Task 7
**Charter capability:** adev:implement (depth-graded review per task)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/implement/provisional-inputs.mjs` (full)
- Modify: `lib/cli/implement.mjs:129-136` (imports), `:957-1000` (resolve-depth/task-begin)
- Modify: `tests/evals/implement-rigor-ladder/replay-distribution.mjs:36, 290-300`
- Create: `tests/lib/implement/risk-level-unwired.test.mjs`
- Test: `tests/lib/implement/provisional-inputs-parity.test.mjs`, `tests/cli/implement-resolve-depth.test.mjs`, `tests/cli/implement-task-begin.test.mjs`, `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`

**Tests:** `tests/lib/implement/risk-level-unwired.test.mjs` (new), plus the suites above

- [ ] **Implement**
  - In `provisional-inputs.mjs`, delete `riskLevelFromSpecText`, `readSpecRiskLevel` and `readNamedSpecRiskLevel`. Also delete their `readFileSync` and `resolvePath` imports and the `parseFrontmatterFields` and `codedError` imports, if nothing else in the file uses them.
  - `provisionalResolverInputs()` drops the `riskLevel` parameter and its JSDoc, and returns `spec: { specPath }`. The module never opens the spec file.
  - In `lib/cli/implement.mjs`, remove the two helper imports.
    - In resolve-depth/task-begin, keep `readFileSync(specPath)` and its `INVALID_SPEC_PATH` exit as input validation (BEH-8). Drop `const riskLevel = riskLevelFromSpecText(specText)` and the `riskLevel` argument.
    - A plain `readFileSync` whose result is unused reads oddly. Leave a short comment stating the constraint: an unreadable `--spec` must exit 1 `INVALID_SPEC_PATH`.
  - In `replay-distribution.mjs`, drop the `riskLevelFromSpecText` import, the `riskLevel` local at ~295 and the `riskLevel` argument. Keep reading `specText` only if the script still uses it for something else. Otherwise drop it too.
  - The script's header comment is rewritten in Task 11.
- [ ] **Verify**
  - New `risk-level-unwired.test.mjs`:
    - Scan `lib/`, `cli/`, `scripts/` and `tests/` (excluding `tests/fixtures/`) for `.mjs` files that import or reference `riskLevelFromSpecText`, `readSpecRiskLevel` or `readNamedSpecRiskLevel`. The test file itself is excluded by path. Expect none.
    - Assert that `lib/implement/provisional-inputs.mjs` exports none of the three.
    - Scan `lib/` for the literal `"lite-assumed"`. Expect none.
  - `provisional-inputs-parity.test.mjs`: remove any `riskLevel` argument passed to `provisionalResolverInputs` directly (the fixture still writes `risk_level` into the spec, which is intended).
  - `implement-resolve-depth.test.mjs` and `implement-task-begin.test.mjs`: confirm or add a test that an unreadable `--spec` exits 1 with `INVALID_SPEC_PATH` and writes no event.
  - Run all five suites, then `node tests/evals/implement-rigor-ladder/replay-distribution.mjs --out "$TMPDIR/dist.json"` to confirm the script still imports and runs. Delete the output; it is regenerated for real in Task 11.
- [ ] **Commit**: `refactor(implementation): drop the spec risk level from provisional resolver inputs` + trailers (`Plan-task: 8`).

### Task 9: Four-verb authorization parity from one policy file [specialist: none]

**Depends on:** Task 8
**Charter capability:** adev:implement (depth-graded review per task)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `tests/lib/implement/provisional-inputs-parity.test.mjs`

**Tests:** `tests/lib/implement/provisional-inputs-parity.test.mjs`

- [ ] **Implement**: add a `describe("four verbs agree from one policy file")` block.
  - For each spec `risk_level` ∈ {`high`, `medium`, `low`}, commit the One-policy-row fixture: `{ high: { implement_mode: full }, medium: { implement_mode: lite }, low: { implement_mode: quick } }`.
  - Run `check-flags` (no flags) and assert `lite_authorized: true` and `lite_source: "policy"`.
  - Run `batches --run-base <run_base>` and collect the solo-`lite` set.
  - Run `resolve-depth --pass provisional` and `task-begin` per task and collect the tasks with `depth: "lite"`. Use a fresh fixture per `task-begin` call, or reset the execution state, so its side effects do not leak between calls.
  - Assert three things: the solo-`lite` set equals both depth sets; it is identical across the three levels; and `lite_source` is `policy` on every `resolve-depth`/`task-begin` result.
  - Add a second fixture where `medium` has no `implement_mode` and `low: lite`. All four verbs then authorize nothing: `check-flags` gives `lite_authorized: false`, `batches` has no solo-`lite` task, and resolve-depth/task-begin give `lite_source: null` with baseline `default-quick`.
- [ ] **Verify**: run `node --test tests/lib/implement/provisional-inputs-parity.test.mjs`.
- [ ] **Commit**: `test(implementation): assert check-flags, batches, resolve-depth and task-begin authorize from one policy row` + trailers (`Plan-task: 9`).

### Task 10: Init implement-rigor prompt drops the high-risk special case [specialist: none]

**Charter capability:** adev:init → implement-rigor prompt (BEH-12)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/cli/init-prompt-implement-rigor.mjs:15-25, 284-293, 408-413`
- Test: `tests/cli/init-prompt-implement-rigor.test.mjs`

**Tests:** `tests/cli/init-prompt-implement-rigor.test.mjs`

- [ ] **Implement**
  - Rows written are unchanged: `medium` and `low`, plus `high` for `full`.
  - Rewrite the header comment (~18-20). `high` is written only for `full`, so that `quick` never lowers a strict preset's `high` row. Only `medium` drives implement, and the other rows are written for uniformity. Drop "`lite` is never legal for high-risk specs".
  - `printLiteWarning()`: the closing line becomes "boundary paths." Drop "and high-risk specs never resolve lite".
  - Delete the `if (targets.includes("high") && existing.high === "lite")` "Replaced illegal …" branch. An existing `high.implement_mode: lite` is left as it is, unless `full` targets `high`. Then it is overwritten silently, like any other value.
- [ ] **Verify**
  - Update the test at ~355-362: `--mode full` over an existing `high: lite` still writes `high: full`, but stdout no longer matches `/Replaced illegal/`.
  - Add: `--mode lite` over an existing `high: lite` leaves `high: lite` byte-identical and exits 0.
  - Add: no output of any mode matches `/high-risk/`.
  - Confirm that the existing row-writing tests (~152, ~255, ~288, ~458) pass unmodified.
- [ ] **Commit**: `feat(implementation): drop the high-risk special case from the implement-rigor init prompt` + trailers (`Plan-task: 10`).

### Task 11: Re-run the EV-5 replay and regenerate `distribution.json` [specialist: none]

**Depends on:** Task 8
**Charter capability:** adev:implement (rigor-ladder evaluation)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/replay-distribution.mjs:1-27` (header comment)
- Modify: `tests/evals/implement-rigor-ladder/results/distribution.json` (regenerated)
- Modify: `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` (only if an assertion encodes the old distribution)
- Modify: `tests/evals/implement-rigor-ladder/run-ab-eval.mjs:303-350` (`classifyTasks` and its JSDoc)
- Test: `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`

**Tests:** `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`, `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`

- [ ] **Implement**
  - `run-ab-eval.mjs` `classifyTasks()` encodes the retired rule. Its `highRisk` flag makes every non-`auto-agent` task `full` and turns off the lite cap.
    - Drop `highRisk` from the depth expectations. `uncapped` becomes `entry.selected_agent === 'human-only'`, and `provisional` no longer branches on `highRisk`.
    - Rewrite the JSDoc: the lite cap applies on every spec, and only a `human-only` task is `full` in both arms.
    - Keep the exported `specRiskLevel()` and the `specRiskLevel` field in the summary. They are reported metadata, read by `run-nonconvergent.mjs` and the smoke test, not a depth input.
    - All three committed A/B fixture specs are `risk_level: medium`, so the expected depths for the shipped fixtures do not change. Confirm this by running the smoke test.
  - Record the **before** shares first: the `lite`/`quick`/`full` shares and the floor-leg tally from the committed `results/distribution.json`.
  - Rewrite the header comment (~17-21). With `lite` authorized, the lite cap holds for every task and every tripwire, so a touched sensitive or boundary path gives `quick`. Only a `routing` or `critical-finding` leg can still give `full`. Remove the "high-risk spec" sentences.
  - Regenerate the results: `node tests/evals/implement-rigor-ladder/replay-distribution.mjs --ref HEAD`. The script exits 1 with `EV5_TARGET_MISSED` only if lite < 45% or full > 20%. Removing the `risk-level` leg can only move tasks toward `lite`/`quick`, so a miss is unexpected. Stop and report it rather than editing the target.
  - Commit the regenerated `distribution.json` as the script writes it. Never hand-edit it (review suggestion BD-3).
- [ ] **Verify**
  - Assert on the regenerated file that its floor-leg tally has no `risk-level` key and that no task row has `lite_denied: "high-risk"`. Add this to `replay-distribution.test.mjs` as a test over `results/distribution.json`.
  - Add a smoke-test case in which `classifyTasks()` on a `risk_level: high` copy of the fixture spec gives the same `liteArm` and `withoutLite` expectations as the `medium` original.
  - Run `node --test tests/evals/implement-rigor-ladder/replay-distribution.test.mjs tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`.
  - Put the before/after `lite`/`quick`/`full` shares in the commit body. Spec Acceptance Criterion "Replay" asks for them in the PR description, so copy them from there when opening the PR.
- [ ] **Commit**: `test(implementation): regenerate the EV-5 replay distribution without the risk-level leg` + trailers (`Plan-task: 11`).

### Task 12: Implement skill wording, provider mirrors and the skill source grep [specialist: none]

**Depends on:** Task 8, Task 11
**Charter capability:** adev:implement (skill instructions)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `skills/implement/graduated-review-depth.md` (~20-25, ~43, ~80-105, ~159, ~199)
- Modify: `skills/implement/SKILL.md:55`
- Modify: `skills/implement/references/lite-mode.md:67`
- Modify: `skills/implement/references/batched-mode.md:19`
- Modify (generated): `providers/*/skills/implement/**` via `node scripts/sync-provider-skills.mjs`
- Test: `tests/skills/implement-rigor-ladder.test.mjs`

**Tests:** `tests/skills/implement-rigor-ladder.test.mjs`

- [ ] **Implement**
  - `graduated-review-depth.md`:
    - The baseline paragraph reads the project-wide `policies.medium.implement_mode`, not "the spec's risk level".
    - Delete the `risk-level` row of the floor-leg table.
    - Lite-grant condition 3 becomes "No provisional floor leg holds".
    - The lite-cap sentence drops "and the spec is not high-risk".
    - The `lite_denied` value list drops `high-risk`.
    - The final-pass sentence (~159) lists `routing` and `critical-finding`.
    - The `policy-baseline` row reads "the project-wide `implement_mode`".
    - State once that an `assisted-agent` `lite` task on a high-risk spec keeps its human checkpoint.
  - `SKILL.md:55`: drop `LITE_NOT_ALLOWED_FOR_HIGH` from the `check-flags` exit list.
  - `lite-mode.md:67` and `batched-mode.md:19`: remove the `LITE_AUTHORIZATION_ASSUMED` / `lite-assumed` text and any "for the spec's risk level" wording.
  - Keep each SKILL.md and reference within its size cap. These are wording edits, not additions.
  - Run `node scripts/sync-provider-skills.mjs` to regenerate the mirrors. Do not hand-edit `providers/`. Afterwards, `grep -rn "lite-assumed\|LITE_NOT_ALLOWED_FOR_HIGH\|LITE_AUTHORIZATION_ASSUMED" providers/` must return nothing.
- [ ] **Verify**
  - `implement-rigor-ladder.test.mjs`:
    - ~467: the leg list becomes `routing`, `boundary`, `sensitive-path`, `critical-finding`, with `risk-level` absent from the table.
    - ~511-512: assert that `batched-mode.md` does **not** mention `lite-assumed` or `LITE_AUTHORIZATION_ASSUMED`.
    - ~680: `/`routing` and `critical-finding`/`.
  - Add the spec's "No `risk-level` leg" source grep:
    - Scan every `.mjs` under `lib/` with `/['"]risk-level['"]/` and `/['"]high-risk['"]/`. Expect no match.
    - `lib/test-strategies/` is excluded explicitly, because the test-depth floor keeps its own `risk-level` leg.
    - Also scan `tests/evals/implement-rigor-ladder/run-ab-eval.mjs` and `replay-distribution.mjs` for `highRisk` used as a depth input. Neither may contain the identifier after Task 11.
    - `skills/implement/references/steps/step-2-per-task-loop.md:154` ("sensitive-path and risk-level floors") describes the **test-depth** floor, which is unchanged. Leave the file unedited. Scope the skill-side assertion to the floor-leg table and `lite_denied` list in `graduated-review-depth.md`, not to a bare `risk-level` substring across `skills/implement/**`, so this line does not trip it.
    - Scan `skills/implement/**/*.md` for `` `high-risk` `` as a `lite_denied` value and for a `risk-level` floor-leg row.
  - Run the suite and `node --test tests/skills/skill-size-cap.test.mjs`, plus the provider-mirror parity test if one exists (`grep -rl sync-provider-skills tests | head`).
- [ ] **Commit**: `docs(implementation): rewrite implement skill depth rules without the risk-level leg` + trailers (`Plan-task: 12`).

### Task 13: Risk-policies header comments (text-level) [specialist: none]

**Charter capability:** adev:implement (risk policies)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `templates/risk-policies-template.yaml:14-31` (comment lines only)
- Modify: `.context-index/governance/risk-policies.yaml:14-31` (comment lines only)
- Modify: `templates/risk-tiers/prototype/risk-policies.yaml`, `templates/risk-tiers/strict/risk-policies.yaml` (header comment lines only, where they mention implement depth)
- Test: `tests/risk-tiers/implement-mode-presets.test.mjs`, `tests/governance/risk-policies-implement-mode.test.mjs`

**Tests:** the two suites above

**Sensitive path:** `.context-index/governance/**`.

- [ ] **Implement**
  - Edit only lines that start with `#`. The `implement_mode` paragraph says:
    - `implement_mode` is read from `medium` only and applies to every spec.
    - `high` and `low` `implement_mode` are accepted and ignored by `/adev:implement`.
    - `lite` authorizes inline execution for every task routed `auto-agent` or `assisted-agent` with no floor leg and no `--parallel`.
    - The floor raises a task to full when it is routed `human-only` or draws a Critical finding.
    - A boundary or sensitive path raises it to full, except under lite, where it gives quick.
  - Remove "on a non-high-risk spec", "when the spec is high-risk and the task is not routed auto-agent" and "`lite` is never valid for high".
  - Keep the template and the live file's header identical, as they are today.
  - Values are unchanged. Make the edit as a text edit. Never load and re-serialize the YAML (review suggestion BD-3).
- [ ] **Verify**
  - Before committing, run `git diff -U0` on the four files and confirm that every changed line starts with `#` (the BD-3 check, done by hand at authoring time).
  - Add a test to `risk-policies-implement-mode.test.mjs`. For the live file and each template, pin the parsed `policies` map by deep equality against a literal of today's values. Assert that the header comment lines contain neither `high-risk` nor `never valid for high`, and that they say `implement_mode` is read from `medium`. The test does not depend on git history.
  - Retitle `implement-mode-presets.test.mjs` ~30: it currently says "risk-level floor still forces full for non-auto-agent high-risk". Its assertions on values are unchanged.
  - Run both suites.
- [ ] **Commit**: `docs(implementation): state in risk-policies headers that implement_mode is read from medium only` + trailers (`Plan-task: 13`).

### Task 14: Docs: cli-reference, skill-reference, getting-started [specialist: none]

**Depends on:** Task 13
**Charter capability:** adev:implement (end-user docs)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `docs/cli-reference.md` (~659, ~672, ~691, ~694, ~703, ~727-728, ~743, ~768)
- Modify: `docs/skill-reference.md` (~327-345)
- Modify: `docs/getting-started.md:157`
- Test: `tests/docs/implement-resolve-depth-docs.test.mjs`

**Tests:** `tests/docs/implement-resolve-depth-docs.test.mjs`

- [ ] **Implement**
  - `cli-reference.md`:
    - `lite_authorized` reads the project-wide `implement_mode`.
    - Document `IMPLEMENT_MODE_IGNORED` as a `check-flags` warning.
    - Drop `LITE_NOT_ALLOWED_FOR_HIGH` from every exit list, and keep `INVALID_SPEC_PATH`.
    - Delete the `LITE_AUTHORIZATION_ASSUMED`/`lite-assumed` bullet. Rewrite the `--run-base` rule per BEH-8.
    - Remove `risk-level` from the `floor_legs` list and `high-risk` from the `lite_denied` list.
  - `skill-reference.md`: rewrite the review-depth sentence and the `--lite`/`--tier` bullets the same way.
  - `getting-started.md:157`: drop "belongs to a high-risk spec and is not routed `auto-agent`" (RI-3).
- [ ] **Verify**
  - `implement-resolve-depth-docs.test.mjs` (~57): the `lite_denied` value list becomes `not-authorized`, `no-routing-entry`, `floor:<leg>`, `parallel`. Add an assertion that `high-risk` is not listed.
  - Add an assertion that `docs/getting-started.md` does not say "high-risk spec".
  - Run the suite.
- [ ] **Commit**: `docs(implementation): document implement depth without risk_level in the CLI and skill reference` + trailers (`Plan-task: 14`).

### Task 15: Docs: concepts, configuration, governance + absence grep [specialist: none]

**Depends on:** Task 2, Task 12, Task 13, Task 14
**Charter capability:** adev:implement (end-user docs)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `docs/concepts.md` (~96-115)
- Modify: `docs/configuration.md` (~605-615 only; ~135 and ~181 describe test depth and stay)
- Modify: `docs/governance.md` (~221)
- Test: `tests/docs/implement-rigor-ladder-docs.test.mjs`

**Tests:** `tests/docs/implement-rigor-ladder-docs.test.mjs`

- [ ] **Implement**
  - `concepts.md`:
    - The baseline comes from the project-wide `implement_mode` (`policies.medium`).
    - Delete the `risk-level` leg bullet.
    - Grant condition 1 reads "through the project-wide `implement_mode: lite`".
    - Condition 3 becomes "No floor leg holds".
    - Add one sentence: `risk_level` still drives review-specs, validate, route and test depth.
  - `configuration.md` ~609-612:
    - The `quick` row's floor-leg list drops "a high-risk spec on a task not routed `auto-agent`".
    - State that `implement_mode` is read from `medium` only and that `high`/`low` values are ignored (`check-flags` warns `IMPLEMENT_MODE_IGNORED`).
    - Remove any `LITE_NOT_ALLOWED_FOR_HIGH` mention.
  - `governance.md` ~221: the `standard` preset row describes `implement_mode` as project-wide.
- [ ] **Verify**
  - `implement-rigor-ladder-docs.test.mjs`:
    - ~78: assert the batched docs do **not** contain `"lite-assumed"` or `LITE_AUTHORIZATION_ASSUMED`. Keep the `segment` and `"lite"` assertions.
    - ~115: replace "high refuses lite" with an assertion that `docs/configuration.md` says `implement_mode` is read from `medium`.
    - ~133: drop `` `risk-level` `` from the leg list.
  - Add the spec's absence predicate (heuristic: scoped, executable). Walk `lib/`, `skills/`, `templates/` and `docs/`, and read every `.mjs`, `.md` and `.yaml` file except `docs/release-highlights.md`. Assert that none contains `LITE_NOT_ALLOWED_FOR_HIGH`, `LITE_AUTHORIZATION_ASSUMED` or `lite-assumed`. `.context-index/` and `providers/` are out of scope by construction, because mirrors follow `skills/` through the sync and its own test.
  - Run the suite, then `npm test`.
- [ ] **Commit**: `docs(implementation): describe implement depth as routing-driven in concepts, configuration and governance` + trailers (`Plan-task: 15`).

### Task 16: ADR 0020 "Revision 10" note and supersession registration [specialist: none]

**Charter capability:** adev:implement (decision record)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `.context-index/adrs/0020-implement-rigor-ladder.md` (add `### Amendment: revision 10 — routing, not risk_level, decides implement depth (2026-12-06)` inside `## Consequences`, after the revision-4 notes)
- Test: `tests/specs/implement-rigor-ladder-amendments.test.mjs`

**Tests:** `tests/specs/implement-rigor-ladder-amendments.test.mjs`

- [ ] **Implement**: write the note. It must state each of the following, as one bullet per item.
  - **Supersedes in this ADR** (CON-3):
    - The high-risk floor: Decision item 1's "a high-risk spec on a task not routed `auto-agent`".
    - The rule that a high-risk `auto-agent` task resolves `quick` and is never granted `lite` (Decision item 2/3 and the revision-4 amendment's "on a spec that is not high-risk").
    - The Consequences advice to set `high.implement_mode: full`, and "`high` can never be set to `lite`".
    - The replacement opt-out is `policies.medium.implement_mode: full` (project-wide) or `--tier full` (per run).
  - **Supersedes in shipped specs**, whose text is not edited:
    - `graduated-review-depth-rev-13-rigor-ladder.spec.md`: the `risk-level` entry in its floor-leg list, and its lite-grant sentence's high-risk condition.
    - `graduated-rigor-tiers-rev-4-lite-tier.spec.md`: the `LITE_NOT_ALLOWED_FOR_HIGH` policy-validation bullet and its acceptance criterion (CON-1).
    - `batched-task-dispatch-rev-2-resolved-depth.spec.md`: **only** the "Assumed authorization" paragraph, `LITE_AUTHORIZATION_ASSUMED`, the `lite-assumed` solo reason and the "any level when the spec cannot be resolved" qualifier. Its Segment rule and Batch verification paragraphs stand (CON-2).
    - The base spec's `implement-lite-refused-high-risk` plugin eval case, which was retired in Task 1.
  - **Reason:** the study figures from `.context-index/research/spec-risk-level-vs-routing-classification.md`. The second reviewer was the only stage to send a task back in 3–6% of tasks. The figure was 10% (2 of 20) for tasks forced to `full` by `risk-level` alone, and 4.5% on fde-core's 89 full-reviewed `high` tasks.
  - **Accepted residual risk (BD-2):** routing is the only per-task backstop. `/adev:route` puts every task on a `risk_level: high` spec at `assisted-agent` or higher, but that override is LLM-scored and lives in `.routing.json`. A stale or hand-edited sidecar that routes a high-spec task `auto-agent` now runs `lite` with no reviewer, and no deterministic backstop is added. Before writing this bullet, confirm by reading `skills/implement/references/lite-mode.md` and `lib/cli/implement.mjs` that the `assisted-agent` human checkpoint for a `lite` task is keyed on `selected_agent`, and cite the file and line.
  - **BD-1 decision:** `high`/`low` `implement_mode` are ignored by implement, and `check-flags` warns `IMPLEMENT_MODE_IGNORED` when they differ from `medium`.
  - **Unchanged:** `risk_level` still drives `review_mode`, `validate_mode`, `/adev:route`'s secondary override and test depth.
- [ ] **Verify**: add `test('ADR 0020 registers the revision-10 supersessions', …)` to `implement-rigor-ladder-amendments.test.mjs`.
  - Use `section(adr, '### Amendment: revision 9 …')` and assert that it sits inside `## Consequences`.
  - Assert that it matches `/graduated-review-depth-rev-13-rigor-ladder\.spec\.md/`, `/graduated-rigor-tiers-rev-4-lite-tier\.spec\.md/`, `/batched-task-dispatch-rev-2-resolved-depth\.spec\.md/`, `/LITE_NOT_ALLOWED_FOR_HIGH/`, `/LITE_AUTHORIZATION_ASSUMED/`, `/lite-assumed/`, `/Segment rule/`, `/Batch verification/`, `/policies\.medium\.implement_mode: full/`, `/--tier full/`, `/implement-lite-refused-high-risk/`, `/3–6%/`, `/residual risk/i` and `/IMPLEMENT_MODE_IGNORED/`.
  - Add a second test: the three superseded specs match `HEAD` byte for byte, using the existing `sha256` + `git show` pattern from ~206.
  - Confirm that the existing revision-4 ADR tests (~216-240) pass unmodified.
- [ ] **Commit**: `docs(implementation): record the revision-10 risk_level unwiring and its supersessions in ADR 0020` + trailers (`Plan-task: 16`).

### Task 17: Align the amendment's BEH-16 exit-set sentence [specialist: none]

**Depends on:** Task 16
**Charter capability:** adev:implement (spec maintenance)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md`: **only** the first sentence under `### BEH-16`.

**Tests:** none. This is a prose-only edit. Task 3's tests already pin the behaviour.

- [ ] **Implement**: replace "`check-flags` exits 1 with `CONFLICTING_TIER_FLAGS` or `INVALID_TIER` only." with:

  > "Of `check-flags`' tier and policy-validation exits, only `CONFLICTING_TIER_FLAGS` and `INVALID_TIER` remain; its other exits (`INVALID_SPEC_PATH`, `INVALID_TEST_DEPTH`, `RUN_BASE_UNAVAILABLE`, `RUN_BASE_READ_FAILED`) are unchanged."

  Change nothing else in the spec: frontmatter, revision, other sections and the rest of BEH-16 stay as they are. The operator authorized this one edit to resolve CON-6 / RI-1. The `.review.md` `file-sha` will no longer match, and `adev review-notes show` will report `unchangedSinceReview: false`. Both are expected. Do not re-run `/adev:review-specs` for this edit.
- [ ] **Verify**: `git diff --stat` shows a single-line change in the spec. `adev gate require --skill implement --spec <spec>` still exits 0. The gate keys on the lifecycle `review` step verdict, and `file-sha` is read only by `lib/review-notes.mjs`. If the gate does fail, stop and report it instead of reverting the edit.
- [ ] **Commit**: `docs(implementation): scope the BEH-16 exit-set sentence to the tier and policy exits` + trailers (`Plan-task: 17`).

---

## Quality Gates

After all tasks are complete, `/adev:validate` checks the full quality gate suite from `.context-index/governance/gates.yaml`. Results are recorded in the validation report (`.validate.md`), not in this plan.

- Tests pass: `npm test` (gate `test`, deterministic, fast tier, `error` severity)
- No lint or type-check gate is declared for this project.
- All acceptance criteria from the spec are satisfied. The criteria map to tasks as follows:
  - "Same routing, any level": Task 6
  - "No `risk-level` leg": Tasks 6 and 12
  - "Lite cap on high specs": Task 6
  - "One policy row": Tasks 3, 4 and 9
  - "`LITE_NOT_ALLOWED_FOR_HIGH` gone": Tasks 2 and 15
  - "`batches` without a resolvable spec": Tasks 7, 8 and 9
  - "Other `risk_level` consumers unchanged": Task 3 (review/validate tests unmodified). Test-policy and route tests are untouched throughout.
  - "Init prompt": Task 10
  - "Replay": Task 11
  - "Docs and skills": Tasks 12, 14 and 15
  - `npm test`: every task

**Worktree note:** run `npm ci` once in this worktree before the first task. Run `npm test` with an isolated `CLAUDE_CONFIG_DIR`, for example `CLAUDE_CONFIG_DIR="$(mktemp -d)" npm test`, so that tests which install or inspect a Claude config do not touch the operator's real one.
