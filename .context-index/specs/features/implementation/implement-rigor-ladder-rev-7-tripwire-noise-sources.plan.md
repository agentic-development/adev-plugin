<!-- partial_schema: plan@1 -->

# Implementation Plan: Amendment: Implement Rigor Ladder rev 7, tripwire noise sources

> **Methodology:** adev
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md (revision 3, amends `implement-rigor-ladder.spec.md` toward revision 7)
> **Review:** PASS_WITH_NOTES (2026-12-06), full tier, 5 reviewers, 0 blockers, 6 warnings, 7 suggestions
> **Platform:** Node.js (ESM, `.mjs`), zero new dependencies, `node:test`
> **Implementation mode:** agent-default

**Goal:** Remove the four mechanical sources of `lite` tripwire noise (the figures test compelling spec edits, un-landed lifecycle files, CLI-written scrutiny-only log appends, the `—` charter old value) and make `/adev:plan` surface undeclared governance edits so the remaining escalations stop being surprises.

**Architecture:** The figures test moves to bounds first (Task 1, spec T25), so no later task that changes a `SKILL.md` or a companion pointer has to edit `skill-body-progressive-disclosure.spec.md`. `classifyUndeclaredPath` in `lib/implement/review-depth.mjs` gains the lifecycle-append case and the widened charter old-value set with its signature and result shape unchanged (Task 2, T22). `adev implement land-artifacts` is a new subverb in `lib/cli/implement.mjs`, wired into `skills/implement/SKILL.md` ahead of `check-flags` (Task 3, T23); `adev plan check-declared` is a new verb namespace in `lib/cli/plan.mjs`, registered in `cli/index.mjs` and wired into the plan skill's Step 5 (Task 4, T24). Docs and provider mirrors follow (Task 5, T26). The EV-5 replay becomes record-aware and gains `tripSource`, and ADR 0020 records revision 7 with the measured figures (Task 6, T27). All git calls use argv arrays with no shell, matching `blobAtBase` and `computeTouchedFiles`; no YAML or other dependency is added (constitution principle 1).

**Charter note:** `.context-index/specs/features/implementation/charter.md` has no Capability Map table (the base, rev-5 and rev-6 plans record the same). The charter's Key Behaviors list does not name review depth, so every task traces to its Skills entry for `adev:implement` (per-task review of dispatched tasks), as graded by the base spec `implement-rigor-ladder.spec.md` that this amendment targets. Task 4 changes the `adev:plan` skill, owned by the planning module; the spec's "Cross-charter note" scopes that change, and the planning charter is not edited.

**Constitution check:** No task adds a dependency, changes the hook protocol, the CLI install path or the plugin registration, or adds a skill to the lifecycle order. Task 4 adds a new CLI verb namespace (`plan`) to `cli/index.mjs`'s verb table, which is an ordinary CLI addition, not an install-path change. No planned file is in the effective sensitive set (`adev test-policy show`: built-ins plus `lib/test-strategies/**`, `lib/governance/**`, `lib/lifecycle-events.mjs`, `hooks/**`); Task 4 reads `lib/test-strategies/task-files.mjs` but does not modify it. No planned file matches a `boundaries.yaml` content rule beyond `no-commonjs` (ESM only) and `no-inline-node-in-skills` (skill text names `adev <verb>` calls only). Tasks 1 and 6 edit an ADR and two specs; ADR/spec updates driven by code changes are autonomous under the constitution. No task needs human approval.

**Governance declarations (BEH-19).** Every governance file a task edits is in that task's `**Files:**` block: Task 1 declares `skill-body-progressive-disclosure.spec.md`; Task 6 declares ADR 0020 and this amendment spec. Paths under `.context-index/` that a task only reads are named in its Context Packet, not its body.

**Immutability:** `implement-rigor-ladder.spec.md` and `implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md` must show no diff since the run started (spec AC "Governance"), measured against `run_base`, not `main` (the rev-6 spec is on this branch but not yet on `main`). No task touches them.

**Test-suite note:** `npm test` does not run `tests/evals/**`; those suites run under `npm run test:evals`. Task 6 owns `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` and runs it directly.

**Skill-body size note:** `skills/implement/SKILL.md` is 18,527 B against the ~20,400 B guidance enforced by `tests/skills/skill-size-cap.test.mjs`. Task 3's Prerequisites addition must stay under about 1,000 B; anything longer moves to `skills/implement/references/lite-mode.md` behind the existing pointer.

---

## File Structure

**Create:**
- `lib/cli/plan.mjs`: the `adev plan` verb namespace with the `check-declared` subverb (Task 4)
- `tests/cli/implement-land-artifacts.test.mjs`: `land-artifacts` against temporary git repositories, including the end-to-end case (Task 3)
- `tests/cli/plan-check-declared.test.mjs`: `check-declared` against fixture plans, invoked through `cli/index.mjs` (Task 4)
- `tests/skills/tripwire-noise-skill-text.test.mjs`: the skill-text assertions: `land-artifacts` before `check-flags` (Task 3), `check-declared` after `adev partial commit` and the declaration guidance (Task 4), the sidecar-commit predicate over `skills/` (Task 3) and `docs/` (Task 5)

**Modify:**
- `.context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md`: tree-tracking figures to dated measurement plus bounds, `revision` 11 → 12, one-line note (Task 1)
- `tests/skills/spec-figures-current.test.mjs`: rewritten to assert bounds (Task 1)
- `lib/implement/review-depth.mjs:517-560` (`CHARTER_STATUS_FROM`, `charterStatusOnlyChange`), `:611-680` (`classifyUndeclaredPath`, rule 4): the lifecycle-append case and `—`; `isMalformedPath` exported and a new exported `isUnlistablePath` wrapping `UNLISTABLE_RE` (415–430) (Task 2)
- `lib/cli/implement.mjs`: header comment and subverb list (1–80), `USAGE` (142–143), the `run` switch (145–170), a new `land-artifacts` handler, the `--help` text (1184+) (Task 3)
- `skills/implement/SKILL.md:45-60` (Prerequisites lead-in and condition 1 wording) (Task 3)
- `skills/implement/references/lite-mode.md:12`, `skills/implement/references/steps/step-2-per-task-loop.md:72`: sidecar-commit text replaced by a `land-artifacts` pointer (Task 3)
- `cli/index.mjs:2156-2190` (`VERB_REGISTRY`): register `plan` (Task 4)
- `skills/plan/references/steps/step-5-write-the-plan.md`: the `check-declared` step after `adev partial commit` (line 25), the declaration guidance, the file-count limit at line 202 (Task 4)
- `skills/plan/references/plan-reviewer-prompt.md:29`: Task Sizing row excludes `.context-index/` paths (Task 4)
- `docs/cli-reference.md`: a `### \`plan\`` section (Task 4, required by `tests/docs/reference-section.test.mjs`); `land-artifacts` in the `### \`implement\`` section (631+) and the `resolve-depth` final-pass paragraph (737 at plan time; Task 4 shifts it) (Task 5)
- `docs/concepts.md:116,121`: the sidecar sentence and the `governance-artifact` bullet (Task 5)
- `docs/skill-reference.md:317`: the route summary's sidecar sentence (Task 5)
- `providers/*/skills/implement/**`, `providers/*/skills/plan/**`: regenerated with `node scripts/sync-provider-skills.mjs`, never hand-edited (Tasks 3, 4, 5)
- `tests/evals/implement-rigor-ladder/replay-distribution.mjs` (`bookkeepingFilter` 170–179, `tripOutcome` 250–294 including `planPath: null` at 271, the result object 470–490) and `tests/evals/implement-rigor-ladder/results/distribution.json` (Task 6)
- `.context-index/adrs/0020-implement-rigor-ladder.md`: "Amendment: revision 7" section under Consequences, plus a status pointer beside line 35 (Task 6)
- `.context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md`: two text corrections from the review (CON-1 row, RI-1 module path) (Task 6)
- Tests extended: `tests/lib/implement/classify-undeclared-path.test.mjs`, `tests/lib/implement/review-depth-tripwire.test.mjs` (Task 2); `tests/skills/plan-task-sizing.test.mjs` (Task 4); `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` (Task 6)

**Reference (read, do not modify):**
- `lib/test-strategies/task-files.mjs:58` (`readTaskFiles`: the declared-set parser; RI-1)
- `lib/lifecycle-state.mjs:70` (`slugFromSpec`), `reportSpecAmended` (about line 2108); `lib/spec-drift.mjs` (`stampDrift`): the event shapes the payload check mirrors
- `lib/capability-map.mjs` (`CAPABILITY_STATUSES`, `capabilityStatusRank`)
- `lib/test-strategies/sensitive-paths.mjs` (`effectiveSensitivePaths`, `loadConfiguredSensitivePaths`)
- `lib/implement/review-depth.mjs:296-330` (`blobAtBase`: the argv-only git read pattern), `isMalformedPath`, `UNLISTABLE_RE` (rev-6 rules 2 and the listing rule)
- `lib/cli/implement.mjs:172-290` (`check-flags`: the argument-parsing and error-print pattern to copy)
- `tests/helpers.mjs` (`createTempDir`, `cleanupTempDir`, `writeFixture`, `PLUGIN_ROOT`)
- `tests/cli/implement-check-flags.test.mjs`, `tests/cli/implement-depth-fixture.mjs` (temp-repo fixture helpers for the end-to-end case)
- `tests/skills/implement-rigor-ladder.test.mjs:30-70` (pins `check-flags` as numbered Prerequisite 1 and "verify all six conditions"; must keep passing)
- `tests/docs/reference-section.test.mjs:264-295` (every `VERB_REGISTRY` verb needs a `### \`<verb>\`` section in `docs/cli-reference.md`)
- `.context-index/adrs/0020-implement-rigor-ladder.md:158-172` (the revision-6 amendment pattern)

---

## Context Packets

Every packet also includes the constitution's Non-Negotiable Principles and Anti-Patterns (ESM only, no provenance or change-narration comments, argv-only subprocesses, no inline Node in `SKILL.md`), the heuristics below, and the spec's "Amendment Rationale". The spec has no `source-manifest`, so primary files come from the File Structure above.

### Task 1 Context
- Spec: "Skill-body figures (cross-spec)" (all bullets); "Superseded clauses and cross-spec amendments" (the `skill-body-progressive-disclosure.spec.md` bullet); Failure Modes row "A `SKILL.md` change pushes the total over half the baseline"; AC "Figures"; Evaluation → Tests (the `spec-figures-current.test.mjs` bullet).
- Source: `tests/skills/spec-figures-current.test.mjs` (full); `.context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md` frontmatter, line 576–578 (Improvements rows 1 and 3), 596+ (Changes Catalog), 927–960 (Acceptance Criteria and Known gaps), 1003 (the second "fewer bytes" quote); `tests/sync/provider-companion-parity.test.mjs` (the companion and pointer definitions to reuse).
- Review notes: CON-2 (see ## Review Notes)

### Task 2 Context
- Spec: "Behavioral Delta: BEH-7" (the lifecycle-append case, payload check and table, the charter `Status` cell bullet, the "Unchanged" bullet); Output Contract → `classifyUndeclaredPath`; Failure Modes rows 1–3; AC "Lifecycle appends", "Charter old value", "Through the resolver", "Rev-6 unchanged"; Evaluation → Tests (the two `tests/lib/implement/` bullets).
- Source: `lib/implement/review-depth.mjs:440-680` (full: frontmatter masking, `CHARTER_STATUS_FROM`/`TO`, `charterStatusOnlyChange`, `isBookkeepingOnlyEdit`, `classifyUndeclaredPath`), `:296-330` (`blobAtBase`), `:880-960` (`liteTripwire`); `lib/lifecycle-state.mjs` (`reportSpecAmended`); `lib/spec-drift.mjs` (`stampDrift`); `lib/capability-map.mjs` (`CAPABILITY_STATUSES`); `tests/lib/implement/classify-undeclared-path.test.mjs` (full; the lifecycle-state cases at 210–240 and the charter cases); `tests/lib/implement/review-depth-tripwire.test.mjs:1-100` (the `finalPass` helpers).
- Review notes: BD-2 (see ## Review Notes)

### Task 3 Context
- Spec: "BEH-18" (all bullets); DEC-3; Output Contract → `land-artifacts`, `skills/implement/SKILL.md` Prerequisites, "No text tells the operator to commit the routing sidecar by hand"; "Superseded clauses" (the lite-mode bullet); Failure Modes rows "`land-artifacts` finds nothing to land", "cannot commit", "Other changes are staged"; AC "`land-artifacts`" (all bullets), "Skill text" (first and last bullets, the `skills/` half).
- Source: `lib/cli/implement.mjs:1-200` (header, `USAGE`, `run`, `check-flags` handler), `:1180-1311` (`--help` text); `lib/lifecycle-state.mjs:70` (`slugFromSpec`); `lib/implement/review-depth.mjs` (`isMalformedPath`, `isUnlistablePath`, exported by Task 2); `skills/implement/SKILL.md:45-70`; `skills/implement/references/lite-mode.md:1-30`; `skills/implement/references/steps/step-2-per-task-loop.md:72`; `tests/skills/implement-rigor-ladder.test.mjs:30-70`; `tests/cli/implement-check-flags.test.mjs` and `tests/cli/implement-depth-fixture.mjs` (signatures, temp-repo setup); `scripts/sync-provider-skills.mjs` (usage only).
- Review notes: CON-1, BD-1, BD-4 (see ## Review Notes)

### Task 4 Context
- Spec: "BEH-19" (all bullets); Output Contract → `adev plan check-declared`, the `step-5-write-the-plan.md` and `plan-reviewer-prompt.md` bullet; Failure Modes rows "`check-declared` reports a path the task only refers to", "A plan still leaves a governance edit undeclared"; Out of Scope (not a blocking gate); AC "`check-declared`" (all bullets), "Skill text" (second and third bullets).
- Source: `lib/test-strategies/task-files.mjs` (full: `readTaskFiles`, `TASK_HEADING`, `FENCE_LINE`, the region rules); `lib/plan-task-id.mjs`; `lib/test-strategies/sensitive-paths.mjs` (signatures); `lib/implement/review-depth.mjs` (`isMalformedPath`, `isUnlistablePath`, exported by Task 2); `lib/cli/test-policy.mjs:204` (`loadConfiguredSensitivePaths`); `lib/test-strategies/manifest.mjs:20` (`matchGlob`); `cli/index.mjs:2130-2195`; `lib/cli/review-notes.mjs` (a small verb namespace to copy the `run`/`help` shape from); `skills/plan/references/steps/step-5-write-the-plan.md:15-40, 195-215`; `skills/plan/references/plan-reviewer-prompt.md:29`; `tests/skills/plan-task-sizing.test.mjs` (full); `tests/docs/reference-section.test.mjs:264-295`; `docs/cli-reference.md:590-640` (section shape).
- Review notes: RI-1 (see ## Review Notes)

### Task 5 Context
- Spec: Output Contract → the `docs/concepts.md` / `docs/cli-reference.md` bullet, "No text tells the operator to commit the routing sidecar by hand", "Provider mirrors are regenerated"; AC "Skill text" (last bullet, the `docs/` half), "Re-running `node scripts/sync-provider-skills.mjs` leaves `providers/` unchanged".
- Source: `docs/concepts.md:110-125`; `docs/cli-reference.md` (the `### \`implement\`` section and its `resolve-depth` final-pass paragraph, by heading); `docs/skill-reference.md:310-320`; `tests/skills/tripwire-noise-skill-text.test.mjs` (after Task 4).
- Review notes: none

### Task 6 Context
- Spec: Evaluation (delta) → "EV-5" (all bullets); Output Contract → "Governance"; AC "EV-5", "Governance"; Out of Scope (no simulation of fixes 1, 2, 5 against history).
- Source: `tests/evals/implement-rigor-ladder/replay-distribution.mjs` (full); `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` (full); `tests/evals/implement-rigor-ladder/results/distribution.json` (keys only); `lib/implement/review-depth.mjs` (`classifyUndeclaredPath` after Task 2); `.context-index/adrs/0020-implement-rigor-ladder.md` (full; the revision-6 section at 158–172 is the pattern); the spec's Failure Modes table and BEH-19 first sub-bullet (the two text corrections).
- Review notes: none (records the rationale for CON-1, CON-2, RI-1, BD-1, BD-2 and BD-4; see ## Review Notes)

---

## Heuristics

> These heuristics are a snapshot from plan generation for review convenience.
> At execution time, `/adev:implement` reads from the live heuristic store.

### Heuristic: A universal coverage claim must ship with the predicate that checks it (confidence: medium)
- **Pattern:** When closing a coverage gap in a spec or acceptance criterion, state the executable check alongside the claim — the exact command or match, and the paths it runs over. Scope it to live surfaces (skills/, providers/, docs/) and exclude directories that archive review and validate artifacts, since those necessarily quote the pattern being forbidden. Match on the meaningful component rather than an exact string, so equivalent forms (absolute vs repo-relative) are both caught.
- **Anti-pattern:** Answer a repeatedly-missed surface by widening the assertion — "no occurrence anywhere in the repository". An unbounded universal followed by a bounded list of examples cannot be discharged, and reads as coverage while providing none. The failure is self-demonstrating: a criterion forbidding a pattern must quote that pattern to describe itself, so a literal grep fails on the criterion's own document.
- **Evidence:** 1 observations

### Heuristic: Use session JSONL for token measurement, not file-size estimates (confidence: medium)
- **Pattern:** When evaluating token consumption or cost of adev skills, parse real session JSONL files from ~/.claude/projects/ (message.usage fields: input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens). Dispatch paired A/B subagents and compare their JSONL data for controlled experiments.
- **Anti-pattern:** Estimate tokens using bytes/4 or hardcoded assumptions about thinking budgets and cache hit rates. These overstate savings by 2-2.5x vs real measurements.
- **Evidence:** 1 observations

### Heuristic: Cache reads are 71% of session cost — minimize context accumulation (confidence: medium)
- **Pattern:** When optimizing token cost, focus on reducing what accumulates in conversation context (output echoes, artifact dumps, verbose subagent returns). Every output token persists as a cache read on all subsequent turns, creating multiplicative amplification.
- **Anti-pattern:** Focus on reducing input token counts (SKILL.md sizes, context packets). Input is <1% of cost; cache reads at 0.1x pricing dominate due to volume (98% of all tokens processed).
- **Evidence:** 1 observations

### Heuristic: Summarized skill output produces equivalent artifact quality (confidence: medium)
- **Pattern:** When a skill writes an artifact to disk (plan, review, validation report), instruct it to return only a structured summary to the conversation. The artifact on disk will be equally complete — the summarization instruction affects echo volume, not reasoning.
- **Anti-pattern:** Assume that shorter output means lower quality artifacts. The model reasons the same way regardless of how much it echoes back. A/B eval showed 12/12 rubric parity with 36% cost savings.
- **Evidence:** 1 observations

The first heuristic applies to the sidecar-commit predicate: Tasks 3 and 5 ship it as a test scoped to the live `skills/` and `docs/` trees with the spec's exact regex, not as a repository-wide claim (this plan, the spec and its review quote the pattern and are outside that scope).

---

## Parallelization

- Group A (sequential): Task 1 → Task 2 → Task 3 → Task 4 → Task 5 → Task 6

One chain. Task 1 goes first so no later skill edit has to touch the figures spec. Task 2 exports `isMalformedPath` and `isUnlistablePath` from `lib/implement/review-depth.mjs`, which Tasks 3 and 4 import for rev-6 rule 2 and the listing rule. Tasks 3–5 share the skill bodies, their mirrors, `tests/skills/tripwire-noise-skill-text.test.mjs` and `docs/cli-reference.md`. Task 6 replays the classifier from Task 2 and records what Tasks 1–5 shipped.

---

## Task Summary

| # | Title | Complexity | Strategy | Depends On | Files |
|---|-------|-----------|----------|------------|-------|
| 1 | Skill-body figures to bounds plus a dated measurement (T25) | small | unit | — | 0 create, 1 modify (+1 test) |
| 2 | Lifecycle-append case and `—` charter old value in `classifyUndeclaredPath` (T22) | small | unit | Task 1 | 0 create, 1 modify (+2 tests) |
| 3 | `adev implement land-artifacts` and the implement skill text (T23) | medium | unit | Task 1, Task 2 | 0 create, 4 modify + mirrors (+2 tests created) |
| 4 | `adev plan check-declared` and the plan skill guidance (T24) | medium | unit | Task 2, Task 3 | 1 create, 4 modify + mirrors (+1 test created, 2 extended) |
| 5 | Docs and the `docs/` half of the sidecar predicate (T26) | small | unit | Task 3, Task 4 | 0 create, 3 modify (+1 test) |
| 6 | EV-5 replay `tripSource`, regenerated distribution, ADR 0020 revision 7 (T27) | small | unit | Task 2, Task 5 | 0 create, 2 modify + 2 governance (+1 test) |

---

## Review Notes

> Carried forward from the PASS_WITH_NOTES review (`.context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.review.md`). Each open
> warning is assigned to the first task that touches the spec section it cites.

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| CON-1 | The Failure Modes row for "`land-artifacts` finds nothing to land" gives `{ landed: [], commit: null }` with no `ignored` key | failure-modes-rows-added | Task 3 |
| CON-2 | The figures change edits the validated `skill-body-progressive-disclosure.spec.md` in place instead of through an amendment artifact | skill-body-figures-cross-spec | Task 1 |
| RI-1 | BEH-19 names `readTaskFiles` in `lib/implement/provisional-inputs.mjs`; it is exported only by `lib/test-strategies/task-files.mjs` | beh-19-the-plan-declares-governance-edits | Task 4 |
| BD-1 | Selection lands tracked, modified landing-set files (spec, sidecar) that are lite-authorization inputs; Prerequisites position and `--parallel` behaviour unstated | beh-18-lifecycle-files-land-before-the-run | Task 3 |
| BD-2 | The lifecycle-append case has no line or byte cap and checks `ts`/`drift_at` only for length and control characters | behavioral-delta-beh-7 | Task 2 |
| BD-4 | `.blockers.md` and `.review.md` are committed verbatim; whether an unresolved-BLOCK `.blockers.md` lands, and that content is not re-validated, is unstated | beh-18-lifecycle-files-land-before-the-run | Task 3 |

CON-1 cites the Failure Modes section; Task 2 implements the first three rows of that table, but the row CON-1 concerns is `land-artifacts`', so it goes to Task 3, the first task that implements that row.

**How each is settled** (binding on the assigned task):

- **CON-1 → Task 3 (code), Task 6 (spec text).** BEH-18 Output and the AC are authoritative: the verb always prints three keys, and the nothing-to-land case prints `{ "landed": [], "ignored": [], "commit": null }`. Task 3's test asserts that exact object. Task 6 corrects the Failure Modes row to the three-key form, in the closing edit that brings the spec in line with the code.
- **CON-2 → Task 1.** Keep the in-place edit the spec requires; do not open a separate amendment artifact for the figures spec. The one-line note Task 1 adds to that spec states why: the change replaces figures that track the tree with a dated measurement and bounds, its behaviour, status and acceptance criteria stand, the contract change lives in this co-located amendment, and CLAUDE.md requires specs to be kept current when code changes their assumptions. Task 6 records the same rationale in ADR 0020's revision-7 section.
- **RI-1 → Task 4 (code), Task 6 (spec text).** `lib/cli/plan.mjs` imports `readTaskFiles` from `lib/test-strategies/task-files.mjs` (the parser `lib/implement/provisional-inputs.mjs` uses). Task 6 corrects BEH-19's module reference to that wording.
- **BD-1 → Task 3.** Keep the specified selection: tracked, modified landing-set paths land too, because a spec or sidecar the operator edited and did not commit is exactly what `run_base` must hold for lite authorization to match the tree the run uses. Visibility is the safeguard: the skill prints every landed path (BEH-18 Skill handling) before `check-flags` runs. State the position and modes in `skills/implement/SKILL.md`: `land-artifacts` runs once per `/adev:implement` invocation, as an unnumbered step before Prerequisite 1, in the checkout the skill runs in; under `--parallel` it runs before any group worktree exists, so every group worktree starts from a `HEAD` that holds the landed files. (No `--no-dispatch` mode exists in this tree; the build-leaf-mode spec is unimplemented and not in scope.) Also pass `--literal-pathspecs` to every git call the verb makes (review suggestion BD-3), so a landing-set path is never read as pathspec magic. Task 6 records the rationale in ADR 0020.
- **BD-2 → Task 2.** Tighten, failing closed, within the spec's "any failed check makes the case not hold" rule: at most 20 appended lines and at most 64 KiB of appended bytes; `ts` and `drift_at` must match `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$`. All 908 existing `spec_amended` and `code_drift_detected` lines in this repository's logs pass both (checked at plan time), so the replay and every AC case are unaffected. Not adopted: requiring `<name>` to be an existing spec's slug, or `amendment_path` to exist. The classifier reads only the base and new blobs, neither event moves `status` or `currentStep` or satisfies a gate, and every other event type still escalates. Unit cases: 21 appended valid lines, an appended run over 64 KiB, a `ts` of `"yesterday"`, each `governance-artifact`. Task 6 records the decision in ADR 0020.
- **BD-4 → Task 3.** Keep both files in the landing set. `.review.md` and `.blockers.md` land as their producers wrote them, and the verb does not re-validate their content; the plan gate (`adev gate require --skill implement`, Prerequisite 5) still stops a run whose review did not pass, and landing a BLOCK's `.blockers.md` only commits a record the operator's tree already holds. Say so in the verb's header comment and in the `land-artifacts` paragraph of `skills/implement/references/lite-mode.md`. Task 6 records it in ADR 0020.

---

## Task Structure

Every commit carries the trailers `Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md` and `Plan-task: <n>`. Work stays on the current branch `feat/implementation/content-aware-tripwire`. Any task that edits `skills/**` regenerates the provider mirrors with `node scripts/sync-provider-skills.mjs` in the same commit, so the mirror-sync test stays green. No task bumps a version in `package.json` or either plugin manifest.

### Task 1: Skill-body figures to bounds plus a dated measurement [specialist: none]

**Charter capability:** Skills → `adev:implement`, per-task review graded by the rigor ladder (removing the figures-spec tripwire noise source)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `.context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md`
- Test: `tests/skills/spec-figures-current.test.mjs`

**Tests:** rewrite `tests/skills/spec-figures-current.test.mjs`

- [ ] **Implement — the spec** (`skill-body-progressive-disclosure.spec.md`)
  - Record the measurement commit first: `git rev-parse --short HEAD` and today's date. Every figure that tracks the current tree becomes a dated measurement stated as measured at that commit on that date, which nothing checks.
  - Improvements row 1: keep the 856,056 B baseline; replace `Total 856,056 → 393,893 B (−54.0%)` with the baseline, the dated measurement (393,893 B, −54.0%, at the recorded commit), and the bound "the total of every `skills/*/SKILL.md` is at most 428,028 B, half the baseline". Do not keep the `Total <n> → <n> B (−<n>%)` shape.
  - Improvements row 3 and the second quote near line 1003: replace `462,163 fewer bytes` with the dated measurement worded without the `<n> fewer bytes` shape (for example "a saving of 462,163 B measured at `<commit>`, <date>").
  - Acceptance Criteria lines 936–937 and every restatement in the Changes Catalog and Known gaps: replace `213 occurrences naming 197 unique targets` with "every `<ADEV_ROOT>/skills/...` pointer in `skills/**` names a file that exists", and `229 files each in canonical, codex and opencode` with "the canonical, codex and opencode trees have the same number of companion files". Counts are not stated.
  - The 16 per-skill "before" values and the baseline stay as they are.
  - Completeness: the restatements are spread over about 1,000 lines; the exact-form assertion in the rewritten test is the check that none was missed, so run it before committing.
  - Frontmatter: `revision: 11` → `revision: 12`, `updated:` today. Add one line under the title naming this amendment (`implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md`) as the source of the change, and stating the CON-2 rationale: tree-tracking figures become a dated measurement plus bounds, the behaviour, status and acceptance criteria stand, the contract change lives in the amendment, and CLAUDE.md requires specs to be kept current.
- [ ] **Implement — the test** (`tests/skills/spec-figures-current.test.mjs`)
  - Rewrite the header comment for the new scope (bounds, not exact figures); keep the "why this exists" history only as far as it states the constraint.
  - Parse the ceiling from the spec (`/at most ([\d,]+) B/` in the bound sentence) and assert it equals half the 856,056 B baseline the spec states, then assert the current `skills/*/SKILL.md` total is at or below it.
  - Assert the canonical, codex and opencode companion counts are equal (the existing `companions()` walk).
  - Assert every `<ADEV_ROOT>/skills/...` pointer under `skills/**` (the existing regex) names an existing file.
  - Keep "the spec states no suite total".
  - Assert the spec matches none of the four exact forms: `/Total [\d,]+ → [\d,]+ B \(−[\d.]+%\)/`, `/[\d,]{6,} fewer bytes/`, `/[\d,]+ files each in canonical, codex and opencode/`, `/[\d,]+ occurrences naming [\d,]+ unique targets/`.
  - Factor the total check and the exact-form check into small functions in the test file and add negative cases on in-memory fixtures: a total of ceiling + 1 fails the total check; a spec text with `Total 856,056 → 393,893 B (−54.0%)` reintroduced fails the exact-form check.
- [ ] **Verify** — `node --test tests/skills/spec-figures-current.test.mjs tests/skills/skill-size-cap.test.mjs tests/sync/provider-companion-parity.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add .context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md tests/skills/spec-figures-current.test.mjs
git commit -m "test(implementation): check skill-body figures as bounds instead of exact tree values" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
Plan-task: 1"
```

### Task 2: Lifecycle-append case and `—` charter old value in `classifyUndeclaredPath` [specialist: none]

**Charter capability:** Skills → `adev:implement`, per-task review graded by the rigor ladder (the `lite` tripwire)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/implement/review-depth.mjs:415-680`
- Test: `tests/lib/implement/classify-undeclared-path.test.mjs`, `tests/lib/implement/review-depth-tripwire.test.mjs`

**Tests:** extend `tests/lib/implement/classify-undeclared-path.test.mjs`, `tests/lib/implement/review-depth-tripwire.test.mjs`

- [ ] **Implement**
  - **Exports for Tasks 3 and 4.** Export `isMalformedPath` (rev-6 rule 2) and add `export function isUnlistablePath(path)` returning `UNLISTABLE_RE.test(path)`. Behaviour unchanged.
  - **Charter old value.** `CHARTER_STATUS_FROM` gains `—` (`CAPABILITY_STATUSES[0]`): build it from rank 0 through `implementing`, or add `—` explicitly. `CHARTER_STATUS_TO` is unchanged. An old cell that is empty after trimming stays rejected; new ≠ old still required.
  - **Lifecycle-append case.** Inside rule 4 (the context-index branch), before the bookkeeping-only check, a private `isScrutinyOnlyLogAppend(record, ctx)` returns `true` only when all hold:
    1. the path is the context index's `lifecycle-state/` directory plus one segment `<name>.jsonl`, `<name>` matching `^[a-z0-9][a-z0-9._-]*$` (so `lifecycle-state/sub/x.jsonl`, `lifecycle-state/x.json` and `lifecycle-state/X Y.jsonl` fail);
    2. status `A` or `M`;
    3. base content is empty for `A`, or the `blobAtBase` argv read (`git show --end-of-options <base-sha>:<path>`) for `M`; new content is `git cat-file blob <dst_sha>`; both shas pass the existing commit-id rule; any failed read or invalid sha → `false`;
    4. base is a byte prefix of new, and is empty or ends with `\n`;
    5. the appended bytes split into one or more lines, each ending in `\n`; at most 20 lines and at most 65,536 bytes (BD-2);
    6. each line `JSON.parse`s to a plain object (not an array, not null) that passes the payload check.

    **Payload check:** `event` is `spec_amended` or `code_drift_detected`; the key set is exactly the table's keys for that event plus optionally `diagnostic_warnings` (an array of at most 20 strings); every listed key present with the stated type; every string value (including each `diagnostic_warnings` entry) has no C0, C1 or DEL character and is at most 512 bytes of UTF-8. `spec_amended`: `target_revision` is an integer ≥ 1 (`Number.isInteger`; `"1"` and `0` fail); `amendment_slug` matches the slug pattern; `amendment_path` is not malformed (rule 2), ends in `.spec.md`, and its file name without `.spec.md` equals `amendment_slug`. `code_drift_detected`: `drift_source` is not malformed. `ts` and `drift_at` match `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$` (BD-2).

    When it returns `true` the record is `exempt` (not listed). Otherwise the record continues through rule 4 unchanged, so every other log edit stays `governance-artifact`. Update the rule-4 lines of the `classifyUndeclaredPath` JSDoc to name the case; the signature and result shape are unchanged.
- [ ] **Verify**
  - `classify-undeclared-path.test.mjs`, over temp git repos: one case per bullet of AC "Lifecycle appends" (four `exempt`, every listed `governance-artifact`, the three non-admitted paths) and AC "Charter old value" (`—` → `implementing` on three rows `exempt`; empty → `implementing` and `—` → `validated` `governance-artifact`). BD-2 cases: 21 appended valid lines, an append over 65,536 bytes, `ts: "yesterday"`, each `governance-artifact`. Update the existing old-value case this amendment widens (if one asserts `—` → `implementing` is `governance-artifact`); leave every other existing case unchanged (AC "Rev-6 unchanged").
  - `review-depth-tripwire.test.mjs`: two `resolve-depth --pass final` cases through `liteTripwire` (reuse the `finalPass` helpers): a `lite` task whose only undeclared record is a valid `spec_amended` append to another spec's log stays `lite` with no `floor_legs`; one whose only undeclared change is its charter's `—` → `implementing` cell stays `lite`.
  - Run `node --test tests/lib/implement/classify-undeclared-path.test.mjs tests/lib/implement/review-depth-tripwire.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add lib/implement/review-depth.mjs tests/lib/implement/classify-undeclared-path.test.mjs tests/lib/implement/review-depth-tripwire.test.mjs
git commit -m "feat(implementation): treat scrutiny-only lifecycle appends and dash charter cells as bookkeeping" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
Plan-task: 2"
```

### Task 3: `adev implement land-artifacts` and the implement skill text [specialist: none]

**Charter capability:** Skills → `adev:implement`, per-task review graded by the rigor ladder (`run_base` inputs)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/cli/implement.mjs`
- Modify: `skills/implement/SKILL.md:45-60`
- Modify: `skills/implement/references/lite-mode.md:12`
- Modify: `skills/implement/references/steps/step-2-per-task-loop.md:72`
- Modify: `providers/*/skills/implement/**` (regenerated)
- Create: `tests/cli/implement-land-artifacts.test.mjs`
- Create: `tests/skills/tripwire-noise-skill-text.test.mjs`

**Tests:** create `tests/cli/implement-land-artifacts.test.mjs`, `tests/skills/tripwire-noise-skill-text.test.mjs`

**Why not split:** medium, four non-test files. The verb and the skill step that calls it ship together so no commit has a skill naming a missing verb or a verb nothing calls; the sidecar text it replaces points at that step.

- [ ] **Implement — the verb** (`lib/cli/implement.mjs`)
  - Add `land-artifacts` to the header's subverb list and exit-code block, `USAGE`, the `run` switch and the `--help` text. `LAND_ARTIFACTS_USAGE = "usage: adev implement land-artifacts --spec <spec-path> --plan <plan-path>"`; a missing flag exits 1 with that line.
  - **Landing set:** the spec; `<spec-stem>.review.md`; `<spec-stem>.blockers.md`; the plan; `<plan-stem>.routing.json`; the context index's `lifecycle-state/<slug>.jsonl` with `<slug>` from `slugFromSpec(spec)`; when the spec frontmatter has `amends: <base>` (read with string operations, no YAML), the base spec's log via `slugFromSpec(<base>)`.
  - **Containment, before any git call:** each path resolves inside the project root after `realpath` of its nearest existing ancestor, and `isMalformedPath` (Task 2) is false; `<slug>` and `<base-slug>` match `^[a-z0-9][a-z0-9._-]*$`; `<charter>` is the spec's `charter:` value when it matches `^[a-z0-9][a-z0-9-]*$`, else the spec's directory name when that matches. Any failure: exit 1, `LAND_PATH_REJECTED: <path or reason>`.
  - **Branch:** `git symbolic-ref -q HEAD` fails → exit 1, `LAND_ARTIFACTS_FAILED: detached HEAD`, before any write.
  - **Selection:** skip a missing path; a path for which `git check-ignore -q -- <path>` exits 0 goes to `ignored`; land a path that is untracked or differs from `HEAD` in the working tree or the index (for example from `git status --porcelain=v1 -z --untracked-files=all -- <paths>`).
  - **Commit** when at least one path lands: `git add --intent-to-add -- <untracked>`; `git commit --only -F <msgfile> -- <landed>`; on failure, `git reset -q -- <intent-to-add paths>` and exit 1 with `LAND_ARTIFACTS_FAILED` and git's stderr. The message file lives in an `mkdtempSync(join(tmpdir(), ...))` directory removed in a `finally`. Message: `docs(<charter>): land lifecycle artifacts for <slug>`, blank line, `Spec: <spec-path>`. Every git call is `execFileSync('git', ['--literal-pathspecs', ...])` with an argv array (BD-1 / BD-3).
  - **Output:** always `{ landed, ignored, commit }`, arrays sorted, `commit` the new sha or `null` (CON-1). Nothing to land → no git write, `{ "landed": [], "ignored": [], "commit": null }`.
  - Header comment states BD-4: landed `.review.md` and `.blockers.md` are committed as their producers wrote them and not re-validated; the plan gate stops a run whose review did not pass.
- [ ] **Implement — skill text**
  - `skills/implement/SKILL.md` Prerequisites: an unnumbered paragraph between "Before starting, verify all six conditions…" and condition 1, at most about 1,000 B: run `adev implement land-artifacts --spec <spec-path> --plan <plan-path>` once per invocation in the checkout the skill runs in, before `check-flags` and before any `--parallel` group worktree exists; print `landed <n> lifecycle file(s) in <short-sha>: <paths>` when `commit` is non-null; on exit 1 stop and surface stderr unchanged, no lifecycle event having been written. Condition 1 keeps its number, its `check-flags` invocation line and "six conditions"; change "before anything else" to "before anything else except the landing step". `tests/skills/implement-rigor-ladder.test.mjs` must pass unchanged.
  - `skills/implement/references/lite-mode.md:12`: replace the paragraph's commit instruction. The sidecar is read at `run_base`; the Prerequisites landing step lands it before `run_base` is captured; `ROUTING_SIDECAR_MISSING` / `no-routing-entry` now mean it could not be landed (for example, it is gitignored, and `land-artifacts` listed it under `ignored`). Relay the warning with a pointer to the landing step, under the same once-only conditions. Add the BD-4 sentence.
  - `skills/implement/references/steps/step-2-per-task-loop.md:72`: replace "with the instruction to commit the routing sidecar before using `lite` again" with a pointer to the Prerequisites landing step.
  - Avoid any phrasing that matches `/commit the (routing )?sidecar|sidecar must (therefore )?be committed/i`; the test below runs it.
  - `node scripts/sync-provider-skills.mjs`.
- [ ] **Verify**
  - `tests/cli/implement-land-artifacts.test.mjs` (temp git repos via `tests/helpers.mjs`, verb run as a subprocess through `cli/index.mjs`): one case per bullet of AC "`land-artifacts`", including: the five untracked paths in one commit with exactly those paths (`git show --name-only`), the message and trailer; the amendment base log; a staged unrelated file still staged and absent from the commit; a gitignored sidecar under `ignored`; nothing to land → the exact three-key object and an unchanged `HEAD`; a rejecting `pre-commit` hook → exit 1, `LAND_ARTIFACTS_FAILED`, and `git status --porcelain` shows the paths as `??` again; detached `HEAD`; `amends:` outside the root, a bad slug, no valid charter or directory name → `LAND_PATH_REJECTED`, `HEAD` and index unchanged; missing `--spec` / `--plan` → the usage line. A tracked, modified sidecar lands (BD-1). End to end: an untracked sidecar, `land-artifacts`, `check-flags --lite`, then a provisional `resolve-depth` that grants `lite` with no `ROUTING_SIDECAR_MISSING` (reuse `tests/cli/implement-depth-fixture.mjs`).
  - `tests/skills/tripwire-noise-skill-text.test.mjs`: `skills/implement/SKILL.md` names `adev implement land-artifacts` before `adev implement check-flags`; no `*.md` file under `skills/` matches the sidecar-commit regex (Task 5 adds `docs/`).
  - Run `node --test tests/cli/implement-land-artifacts.test.mjs tests/skills/tripwire-noise-skill-text.test.mjs tests/skills/implement-rigor-ladder.test.mjs tests/skills/skill-size-cap.test.mjs tests/skills/spec-figures-current.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add lib/cli/implement.mjs skills/implement providers tests/cli/implement-land-artifacts.test.mjs tests/skills/tripwire-noise-skill-text.test.mjs
git commit -m "feat(implementation): land a spec's lifecycle files before the implement run base" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
Plan-task: 3"
```

### Task 4: `adev plan check-declared` and the plan skill guidance [specialist: none]

**Charter capability:** Skills → `adev:implement`, per-task review graded by the rigor ladder (declaring governance edits at plan time so the tripwire settles them at the provisional pass)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Create: `lib/cli/plan.mjs`
- Modify: `cli/index.mjs:2156-2190`
- Modify: `skills/plan/references/steps/step-5-write-the-plan.md`
- Modify: `skills/plan/references/plan-reviewer-prompt.md:29`
- Modify: `docs/cli-reference.md`
- Modify: `providers/*/skills/plan/**` (regenerated)
- Create: `tests/cli/plan-check-declared.test.mjs`
- Test: `tests/skills/plan-task-sizing.test.mjs`, `tests/skills/tripwire-noise-skill-text.test.mjs`

**Tests:** create `tests/cli/plan-check-declared.test.mjs`; extend `tests/skills/plan-task-sizing.test.mjs`, `tests/skills/tripwire-noise-skill-text.test.mjs`

**Why not split:** medium, five non-test files at the limit. `docs/cli-reference.md` is here only because `tests/docs/reference-section.test.mjs` fails the moment `plan` is registered without a `### \`plan\`` section; the verb, its registration and the step that runs it ship together.

- [ ] **Implement — the verb** (`lib/cli/plan.mjs`, the `run`/`help` shape of `lib/cli/review-notes.mjs`)
  - `adev plan check-declared --plan <plan-path> [--json]`. A missing `--plan` exits 1 with the usage line; a plan that does not exist or cannot be read exits 1 with `PLAN_NOT_FOUND: <path>`.
  - Task regions: every `#{2,4} Task <n>` heading outside fenced blocks that is not a `Task <n> Context` heading opens a region that runs to the next such heading with a different number, the rules `lib/test-strategies/task-files.mjs` uses. Task ids are the heading numbers as strings.
  - Declared set per task: `(await readTaskFiles(planAbs, taskId)).targetPaths` (the function is async), imported from `lib/test-strategies/task-files.mjs` (RI-1). Tokens inside the `**Files:**` block are in that set by construction, so the whole region can be scanned.
  - Candidates: every backticked token in the region with no whitespace that contains `/` or ends in `/\.[A-Za-z0-9_-]+$/`; strip a trailing `:<n>` or `:<n>-<n>` and a leading `./`, as `readTaskFiles` does. Drop a token for which `isMalformedPath` or `isUnlistablePath` (Task 2) is true, or that contains `, `.
  - Report a candidate not in the declared set when either holds: it has a segment lowercasing to `.context-index`, does not start with `tests/`, and the segments after that context index do not start with `research/`, `hygiene/blockers/` or `hygiene/recoveries/`; or `matchGlob(pattern, path)` holds for a pattern in `effectiveSensitivePaths(loadConfiguredSensitivePaths(projectRoot)).paths`.
  - Output: `{ tasks: [{ task_id, paths }] }`, paths sorted and de-duplicated, only tasks with at least one path. Without `--json`, one line per task: `<task_id>: <path>, <path>`. Exit 0 whatever it finds.
  - `cli/index.mjs`: add `["plan", () => import("../lib/cli/plan.mjs")]` to `VERB_REGISTRY`.
  - `docs/cli-reference.md`: a `### \`plan\`` section after `### \`partial\`` documenting `check-declared`: flags, what it reports, the output shapes, exit codes and `PLAN_NOT_FOUND`, and that it is advisory.
- [ ] **Implement — skill text**
  - `step-5-write-the-plan.md`, right after the `adev partial commit` block: run `adev plan check-declared --plan <plan-path> --json`; for each reported path, edit the committed plan to add it to that task's `**Files:**` block when the task will edit it, and leave it when the body names it only as a reference; do not re-run the check; Step 6 then reviews the plan as edited.
  - `step-5-write-the-plan.md`, in Task Sizing or the Task Structure guidance: a task that updates its own spec, a charter, an ADR, another spec, `manifest.yaml` or any file under `governance/` declares that file in `**Files:**`; a closing task that brings the spec in line with the code is the usual case.
  - Both file-count limits (`step-5-write-the-plan.md:202`, `plan-reviewer-prompt.md:29`) keep the phrase "more than 5 non-test files" and add that paths under `.context-index/` are not counted.
  - `node scripts/sync-provider-skills.mjs`.
- [ ] **Verify**
  - `tests/cli/plan-check-declared.test.mjs`, running the verb through `node cli/index.mjs plan check-declared` (proving registration, review suggestion WR-2) against fixture plans written to a temp dir: an undeclared `.context-index/adrs/0001-x.md` and `.githooks/pre-commit` reported, sorted; a declared path, one under `.context-index/research/`, one under root `tests/`, and an undeclared `src/app.mjs` not reported; a token without `/` or extension, with whitespace, with a `..` segment, or containing `[` not reported; a missing plan → exit 1 and `PLAN_NOT_FOUND`; a fenced example `### Task 2:` heading inside Task 1 does not split Task 1's region; the text form prints `<task_id>: <path>, <path>`.
  - `tests/skills/plan-task-sizing.test.mjs`: both limits still match `/more than 5 non-test files/` and now name `.context-index/` as not counted.
  - `tests/skills/tripwire-noise-skill-text.test.mjs`: `step-5-write-the-plan.md` names `adev plan check-declared` after `adev partial commit`, and the declaration guidance (spec, charter, ADR, `manifest.yaml`, `governance/`).
  - Run `node --test tests/cli/plan-check-declared.test.mjs tests/skills/plan-task-sizing.test.mjs tests/skills/tripwire-noise-skill-text.test.mjs tests/docs/reference-section.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add lib/cli/plan.mjs cli/index.mjs skills/plan docs/cli-reference.md providers tests/cli/plan-check-declared.test.mjs tests/skills/plan-task-sizing.test.mjs tests/skills/tripwire-noise-skill-text.test.mjs
git commit -m "feat(implementation): list undeclared governance paths a plan task names" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
Plan-task: 4"
```

### Task 5: Docs and the `docs/` half of the sidecar predicate [specialist: none]

**Charter capability:** Skills → `adev:implement`, per-task review graded by the rigor ladder (operator-facing documentation)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `docs/concepts.md:116-123`
- Modify: `docs/cli-reference.md`
- Modify: `docs/skill-reference.md:317`
- Test: `tests/skills/tripwire-noise-skill-text.test.mjs`

**Tests:** extend `tests/skills/tripwire-noise-skill-text.test.mjs`

- [ ] **Implement**
  - `docs/concepts.md:116`: replace "The routing sidecar must therefore be committed at `run_base`" with: the implement skill's landing step (`adev implement land-artifacts`) commits the spec's lifecycle files, the sidecar among them, before `run_base` is captured; `ROUTING_SIDECAR_MISSING` remains for a sidecar that could not be landed (for example, a gitignored one).
  - `docs/concepts.md:121`, the `governance-artifact` bullet: allowed bookkeeping also covers a lifecycle-log append made only of valid `spec_amended` or `code_drift_detected` events to any spec's log, and a charter `Status` cell moving forward from `—`.
  - Locate every `docs/cli-reference.md` edit by heading, not line number: Task 4's `### \`plan\`` section shifts the line references below it. In `### \`implement\``, document `land-artifacts` (purpose, landing set, selection, commit, output `{ landed, ignored, commit }`, exit codes `LAND_PATH_REJECTED`, `LAND_ARTIFACTS_FAILED`, that it is local and never pushes, and that landed review files are not re-validated). In the `resolve-depth` final-pass paragraph (the one beginning "A final pass on a task that resolved `lite` provisionally"), add the same two bookkeeping cases.
  - `docs/skill-reference.md:317`: replace "Commit the sidecar before an implement run that uses `lite`…" with a pointer to `/adev:implement`'s landing step.
  - Re-run `node scripts/sync-provider-skills.mjs` and confirm `git status --porcelain providers` is empty (AC: the mirrors are already current).
- [ ] **Verify**
  - `tests/skills/tripwire-noise-skill-text.test.mjs`: the sidecar-commit predicate now runs over every `*.md` under `skills/` and `docs/`.
  - Run `node --test tests/skills/tripwire-noise-skill-text.test.mjs tests/docs/reference-section.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add docs/concepts.md docs/cli-reference.md docs/skill-reference.md tests/skills/tripwire-noise-skill-text.test.mjs
git commit -m "docs(implementation): document lifecycle landing, check-declared and the new bookkeeping cases" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
Plan-task: 5"
```

### Task 6: EV-5 replay `tripSource`, regenerated distribution, ADR 0020 revision 7 [specialist: none]

**Charter capability:** Skills → `adev:implement`, per-task review graded by the rigor ladder (EV-5 release evidence and its governance record)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/replay-distribution.mjs`
- Modify: `tests/evals/implement-rigor-ladder/results/distribution.json`
- Modify: `.context-index/adrs/0020-implement-rigor-ladder.md`
- Modify: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md`
- Test: `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`

**Tests:** extend `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`

- [ ] **Implement — the replay** (`replay-distribution.mjs`)
  - `tripOutcome` passes the task's plan path as `planPath` (the form `classifyUndeclaredPath` resolves with `repoRelative`), not `null`.
  - `bookkeepingFilter(specRel)` takes a record: drops `.beads/` and `.context-index/sessions/` paths, and the spec's own lifecycle log only when `status === 'M'`. It no longer drops the plan file or an `A`/`D` own-log record. Update its callers and the `bookkeeping` description array written into the result.
  - Export `tripSource(task)`: for a task whose replay tripped on an undeclared `governance-artifact` or `special-entry` path, the first match of `figures-spec`, `own-lifecycle-add` (an offending `A` record whose path is in the task's BEH-18 landing set, computed from its spec, plan and the spec's `amends:` at the replayed ref), `special-entry`, `implemented-spec-body`, `governance-config` (`manifest.yaml`, `constitution.md`, under `adrs/` or `governance/`), `other-context-index`. Keep each offending record's path, status and class on the task so `tripSource` can read them.
  - The result gains `trip_sources` with all six keys (0 when none). Extend the header comment: name the tally's reader (ADR 0020's revision-7 section) and that no threshold reads it.
  - Run `node tests/evals/implement-rigor-ladder/replay-distribution.mjs` to regenerate `results/distribution.json`; it must exit 0 (`lite` ≥ 45%, `full` ≤ 20%).
- [ ] **Implement — governance**
  - ADR 0020: an "Amendment: revision 7, tripwire noise sources (<date>)" section under Consequences after the revision-6 one, plus a `> **Revision 7 (<date>).**` pointer beside the revision-6 note in Decision. It records: the four noise sources and the measured `trip_sources` figures and total trip count from the regenerated `distribution.json`; that the implemented spec's body, governance configuration and gitlinks keep escalating, with declaration (`check-declared`) as the remedy; the two scrutiny-only event types; the bound-based figures; and the review-note rationales: CON-2 (in-place figures edit), BD-1 (tracked-modified landing, visibility, `--parallel` position, `--literal-pathspecs`), BD-2 (line and byte caps, ISO-8601 timestamps, what was not adopted and why), BD-4 (review files land as written, not re-validated).
  - This amendment spec, the closing correction to match the code: the Failure Modes row "`land-artifacts` finds nothing to land" gives `{ landed: [], ignored: [], commit: null }` (CON-1); BEH-19 names "`readTaskFiles` in `lib/test-strategies/task-files.mjs` (the parser `lib/implement/provisional-inputs.mjs` uses)" (RI-1). Change nothing else: not `revision`, not `status` (the implement skill's Step 5 owns status). This edit is declared above, so the provisional pass settles it; it is an implemented-spec-body change, so a `lite` grant does not hold for this task and it is reviewed at `quick` or above (DEC-1, as intended). Tell the operator so when the task starts.
- [ ] **Verify**
  - `replay-distribution.test.mjs`: one `tripSource` case per source; a task matching both `figures-spec` and `governance-config` attributed to `figures-spec`; a status-`A` own-log record that reaches the classifier (not filtered); a status-`M` own-log record still filtered; the replay passes a non-null `planPath`; `distribution.json` has `trip_sources` with the six keys and meets the target.
  - `git diff --quiet <run_base> -- .context-index/specs/features/implementation/implement-rigor-ladder.spec.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md` exits 0, with `<run_base>` the commit `check-flags` printed at the start of the run (diffing against `main` would report the rev-6 spec, which this branch already carries).
  - Run `node --test tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`, `npm run test:evals`, then `npm test`.
- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/replay-distribution.mjs tests/evals/implement-rigor-ladder/results/distribution.json tests/evals/implement-rigor-ladder/replay-distribution.test.mjs .context-index/adrs/0020-implement-rigor-ladder.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
git commit -m "test(implementation): attribute EV-5 trips to noise sources and record revision 7 in ADR 0020" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
Plan-task: 6"
```

---

## Quality Gates

After all tasks are complete, `/adev:validate` verifies the full quality gate suite. Results are recorded in the validation report (`.validate.md`), not in this plan. Gates from `.context-index/governance/gates.yaml`:

- `test` / `quality-gate`: `npm test`
- `integration-test`: `npm run test:evals` (covers the EV-5 replay suite Task 6 changes)
- Lint and type check: not configured in `gates.yaml` (commented out); skipped.
- `node scripts/sync-provider-skills.mjs` leaves `providers/` unchanged.
- All acceptance criteria from the spec satisfied, including the AC "Governance" check that the base and rev-6 specs have no diff since the run started (`git diff --quiet <run_base> -- <both specs>`).
