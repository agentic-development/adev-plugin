<!-- partial_schema: plan@1 -->

# Implementation Plan: Amendment: Implement Rigor Ladder rev 9, lite as the shipped default and one review at the end of every run

> **Methodology:** adev
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md (revision 2, amends `implement-rigor-ladder.spec.md` toward revision 9)
> **Review:** PASS_WITH_NOTES (2026-12-06), 0 blockers, 14 warnings
> **Platform:** Node.js (ESM, `.mjs`), zero new dependencies, `node:test`
> **Implementation mode:** agent-default

**Goal:** Make `lite` the value `/adev:init` and the `standard` / `prototype` policy templates ship for `medium` and `low`, and make every full-plan `/adev:implement` run end with one final review that always runs, checks the run against the spec's acceptance criteria, and fixes its Critical and Important findings within a 2-pass cap behind a fail-closed path guard (`adev implement guard-paths`).

**Architecture:** The init verb `lib/cli/init-prompt-implement-rigor.mjs` changes its preset defaults, menu marker, messages and lite-warning condition (Task 1, spec T31); the two templates change values and header comment, with an end-to-end `check-flags` / `resolve-depth` test from the scaffolded policy (Task 2, T32). A new verb `adev implement guard-paths` in `lib/cli/implement.mjs` reuses the tripwire's own predicates (`loadGovernanceAtRunBase` in `lib/implement/run-base.mjs`, `effectiveSensitivePaths`, `isDeclaredGovernancePath`, `isMalformedPath` and the special-entry modes) to refuse a fix that touches governed territory (Task 3, T33). BEH-20 lands as skill text in implement's Step 3 / Step 4 / failure table / `lite-mode.md` §6 (Task 4, T34) and in the build Step 4 `BLOCKED` branch and validate's advisory row (Task 5, T34). The docs sweep and the D1–D4 default-statement test follow (Tasks 6–7, T35), then ADR 0020's revision-9 record and this spec's closing correction (Task 8, T35). The resolver fallback (`default-quick`) is not touched.

**Charter note:** `.context-index/specs/features/implementation/charter.md` has no Capability Map table (the base, rev-5 through rev-8 plans record the same). Every task traces to its Skills entry for `adev:implement` (per-task and final review graded by the rigor ladder), as graded by the base spec `implement-rigor-ladder.spec.md` that this amendment targets. Cross-charter edits are text and value changes only, as the spec's "Cross-charter edits" bullet scopes them: `skills/init/**` and the risk-tier templates (setup charter, Tasks 1–2), `skills/validate/**` (validation charter, Task 5), `docs/` (user-docs charter, Tasks 6–7). No other charter is edited.

**Constitution check:** No task adds a dependency, changes the hook protocol, the CLI install path or the plugin registration, or adds a skill to the lifecycle order. Task 3 adds one CLI subverb (`adev implement guard-paths`) under the existing `implement` verb; adding a subverb inside a module's boundary is autonomous. No planned file is in the effective sensitive set (`adev test-policy show`: the built-ins, which include `.context-index/governance/**` and `.github/workflows/**`, plus `lib/test-strategies/**`, `lib/governance/**`, `lib/lifecycle-events.mjs`, `hooks/**`); `.context-index/governance/risk-policies.yaml` in this repository is not changed. No planned file matches a `boundaries.yaml` rule beyond `no-commonjs` (ESM only) and `no-inline-node-in-skills` (skill text names `adev <verb>` calls only, never inline Node; the BEH-20 text is prose plus `adev` / `git` command lines). The ADR and spec edits in Task 8 are updates driven by code changes, autonomous under the constitution. No task needs human approval.

**Governance declarations (rev-7 BEH-19).** Every governance file a task edits is in that task's `**Files:**` block: Task 8 declares `.context-index/adrs/0020-implement-rigor-ladder.md` and this amendment spec. Tasks 1–7 edit no `.context-index/` file, and the `templates/` files Task 2 edits are scaffold sources outside the governance territory. Paths under `.context-index/` that a task only reads are named in its Context Packet, not its `**Files:**` block. Under rev-8 Task 8's declared ADR and spec-body edits are not bookkeeping, so a `lite` grant on Task 8 escalates at the tripwire to `quick` with leg `declared-governance`. That is expected, not a defect; tell the operator when Task 8 starts.

**Immutability:** `implement-rigor-ladder.spec.md` and the rev-6, rev-7 and rev-8 amendment specs are immutable and must show no diff since the run started, measured against `run_base`. No task touches them; ADR 0020's revision-9 section records what this amendment supersedes in them.

**Test-suite note:** `npm test` does not run `tests/evals/**`. EV-5 and EV-1 are not re-run by this amendment (spec, Evaluation (delta)); no task edits `tests/evals/**`.

---

## File Structure

**Create:**
- `tests/cli/implement-guard-paths.test.mjs`: the `guard-paths` verb against a temporary repository (Task 3)

**Modify:**
- `lib/cli/init-prompt-implement-rigor.mjs`: header comment (20–31), `PRESET_DEFAULTS` (53), `printLiteWarning` (284–293) and its call site (381), the menu lines (349–350), the removed no-write branch (383–386) and the unreachable `text === null` "Nothing written" branch (415–417), the trailing note (423–425) (Task 1)
- `skills/init/references/behavior-by-project-state.md:758-771`: the implement-rigor step's menu, the "Never supply `lite`" sentence and the verb-ownership paragraph (Task 1)
- `tests/cli/init-prompt-implement-rigor.test.mjs`: 219–245, 261–323, 370–380 and new cases (Task 1)
- `tests/skills/init-implement-rigor-step.test.mjs:66-70` (Task 1)
- `templates/risk-policies-template.yaml`: header comment (14–29) and `medium` / `low` `implement_mode` (Task 2)
- `templates/risk-tiers/prototype/risk-policies.yaml`: header comment (8–11) and `medium` / `low` `implement_mode` (Task 2)
- `tests/risk-tiers/implement-mode-presets.test.mjs:29-69` (Task 2)
- `tests/cli/implement-resolve-depth.test.mjs`: one case in `describe("adev implement resolve-depth: the rigor ladder")` (Task 2)
- `lib/implement/review-depth.mjs`: export `isSpecialEntryMode(mode)` beside `isMalformedPath` (≈417–445), backed by the existing `SPECIAL_ENTRY_MODES` (Task 3)
- `lib/cli/implement.mjs`: header comment verb list (≈31–90), `USAGE` (164–165), the `run` switch (168–193), a new `cmdGuardPaths` with `GUARD_PATHS_USAGE`, the help printer (≈1405–1530) (Task 3)
- `skills/implement/references/steps/step-3-final-review.md` (whole file, 15 lines) (Task 4)
- `skills/implement/references/steps/step-4-completion.md`: the "Report to the user" block (32 onward) (Task 4)
- `skills/implement/references/failure-path-exit-event.md`: a Step 3 row in the abort table (after the Step 2-post row) (Task 4)
- `skills/implement/references/lite-mode.md:81` (§6) (Task 4)
- `tests/skills/implement-rigor-ladder.test.mjs:543-546` and new BEH-20 cases (Task 4)
- `skills/build/references/pipeline/step-4-implement.md:22` (the `BLOCKED` branch) (Task 5)
- `skills/validate/references/report-format.md:27,31` and `skills/validate/SKILL.md:212` (Task 5)
- `tests/skills/build-step4-blocked-halt.test.mjs`: new final-review cases; lines 28–34 unchanged (Task 5)
- `docs/build-phase.md:75`, `docs/concepts.md:93`, `docs/getting-started.md:156`, `docs/governance.md:220-221`, `skills/implement/SKILL.md:3,8` (Task 6)
- `tests/docs/implement-rigor-ladder-docs.test.mjs:194-199` (governance.md's `standard` row) (Task 6)
- `docs/skill-reference.md:23,70,327`, `docs/cli-reference.md:177,179` plus a new `#### \`implement guard-paths\`` section and the `### \`implement\`` purpose line (653), `docs/configuration.md:610,616-617,620` (Task 7)
- `tests/docs/implement-rigor-ladder-docs.test.mjs`: the D1–D4 default-statement test with negative controls, and the `guard-paths` cli-reference section test (Task 7)
- `.context-index/adrs/0020-implement-rigor-ladder.md`: the `> **Revision 9**` note after the revision-8 note in Decision (39), and a revision-9 section under Consequences after the revision-8 one (191–200) (Task 8)
- `.context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md`: the closing text corrections bound in ## Review Notes (Task 8)
- `providers/{codex,opencode}/skills/**` copies of every `skills/**` file above: regenerated with `node scripts/sync-provider-skills.mjs` in the same task that edits the canonical file, never hand-edited (Tasks 1, 4, 5, 6)

**Reference (read, do not modify):**
- `lib/implement/run-base.mjs:179-216` (`loadPoliciesAtRunBase`, `loadGovernanceAtRunBase`: the builder of `sensitivePaths` and `boundaryCheck` at `run_base`)
- `lib/implement/review-depth.mjs:410-500` (`SPECIAL_ENTRY_MODES`, `isMalformedPath`, `isUnlistablePath`, `isDeclaredGovernancePath`), `:802-810` (`classifyUndeclaredPath`'s mode rule: `src_mode` for a `D` record), `:990-993` (`effectiveSensitivePaths` + `matchGlob`, the tripwire's sensitive matcher)
- `lib/cli/test-policy.mjs:150-200` (`boundaryMatcherFor`: regex rules matched against paths)
- `lib/cli/implement.mjs:196-392` (`land-artifacts`: `containedRel`, `isMalformedPath`, `LAND_CHARTER_RE`, the argv-only `git commit --only -F <msgFile>` pattern), `:516-620` (`lite-report` and its `{ count, task_ids, since, capped, undeclared }` output)
- `tests/cli/implement-depth-fixture.mjs` (`makeFixture`, `runVerb`, `okJson`, `commitAll`, `SPEC`, `PLAN`)
- `tests/helpers.mjs` (`createTempGitRepo`, `cleanupTempDir`, `PLUGIN_ROOT`)
- `tests/docs/implement-help.mjs` (`implementHelp`, `helpSynopsisFlags`, `helpExitCodes`)
- `.context-index/adrs/0020-implement-rigor-ladder.md:29-40, 162-200` (Decision notes and the revision-6/7/8 sections: the pattern for revision 9)
- `.context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.review.md` (the fourteen warnings in full)
- `scripts/sync-provider-skills.mjs` (usage only)

---

## Context Packets

Every packet also includes the constitution's Non-Negotiable Principles and Anti-Patterns (ESM only, no provenance or change-narration comments, argv-only subprocesses, no inline Node and no executable fenced JavaScript in skill markdown), the heuristics below, and the spec's "Amendment Rationale". The spec has no `source-manifest`, so primary files come from the File Structure above.

### Task 1 Context
- Spec: "BEH-12 (delta)" (all bullets); Output Contract (delta) → the `lib/cli/init-prompt-implement-rigor.mjs` bullet and the `skills/init/references/behavior-by-project-state.md` bullet; Evaluation (delta) → the `tests/cli/init-prompt-implement-rigor.test.mjs` bullets (new and pinned), the `tests/skills/init-implement-rigor-step.test.mjs:69` bullet; Failure Modes rows 1–2; DEC-4; AC "Init defaults".
- Source: `lib/cli/init-prompt-implement-rigor.mjs` (full); `tests/cli/init-prompt-implement-rigor.test.mjs` (full); `skills/init/references/behavior-by-project-state.md:740-775`; `tests/skills/init-implement-rigor-step.test.mjs` (full).
- Review notes: none

### Task 2 Context
- Spec: "Shipped policy templates"; "Resolver fallback (unchanged …)"; Evaluation (delta) → the `tests/risk-tiers/implement-mode-presets.test.mjs` bullets, the "End to end from the scaffolded policy" bullets, and the pinned `implement-mode-presets.test.mjs:30-69` bullet; AC "Templates", "Fallback unchanged".
- Source: `templates/risk-policies-template.yaml`, `templates/risk-tiers/prototype/risk-policies.yaml`, `templates/risk-tiers/strict/risk-policies.yaml` (read only); `tests/risk-tiers/implement-mode-presets.test.mjs` (full); `tests/cli/implement-depth-fixture.mjs` (full); `tests/cli/implement-resolve-depth.test.mjs` (the `the rigor ladder` describe block and 95–112, the `default-quick` cases).
- Review notes: RI-4 (see ## Review Notes)

### Task 3 Context
- Spec: "BEH-20" → "Fix path guard"; Output Contract (delta) → the `adev implement guard-paths` bullet; Evaluation (delta) → the `tests/cli/implement-guard-paths.test.mjs` bullet; AC "Guard verb".
- Source: `lib/cli/implement.mjs:1-195` (header, imports, `USAGE`, `run`), `:196-392` (`land-artifacts`, the containment / charter-slug / argv-only git pattern to reuse), `:1400-1547` (help printer); `lib/implement/run-base.mjs:1-120, 179-216`; `lib/implement/review-depth.mjs:410-500, 802-810, 985-995`; `lib/cli/test-policy.mjs:150-200`; `tests/cli/implement-lite-report.test.mjs` (a CLI test in the same style: temp repo, `runVerbRaw`).
- Review notes: CON-2, RI-2, BD-1, BD-2 (see ## Review Notes)

### Task 4 Context
- Spec: "BEH-20" (every bullet: Bound, What it reviews, Findings, Fix path guard, Failed dispatch, Final-review halt, Model and dispatch, Events, `--task <N>` runs, Leaf runs), "Completion report"; Output Contract (delta) → the `failure-path-exit-event.md`, `step-3-final-review.md`, `step-4-completion.md` and `lite-mode.md` §6 bullets; Superseded clauses bullets 3–4; Evaluation (delta) → "BEH-20 skill text" bullets and the pinned `implement-rigor-ladder.test.mjs:543-546` bullet; Failure Modes rows 3–6; AC "Final review always runs".
- Source: `skills/implement/references/steps/step-3-final-review.md` (full); `skills/implement/references/steps/step-4-completion.md` (full); `skills/implement/references/failure-path-exit-event.md` (full); `skills/implement/references/lite-mode.md:70-90`; `skills/implement/references/integration-gate.md` (read only: the Step 2-post whole-run quality-gate pass and `QUALITY_GATES_FAILED`); `skills/implement/references/steps/step-1-load-context.md:95-105` (execution-state resume); `tests/skills/implement-rigor-ladder.test.mjs` (helpers at the top, 350–375, 520–560); `lib/cli/implement.mjs` (`guard-paths` and `lite-report`, after Task 3).
- Review notes: CON-1, RI-1, WR-1, WR-2, TR-1, TR-2 (see ## Review Notes)

### Task 5 Context
- Spec: "BEH-20" → "Final-review halt" (the `STEP_RESULT` `BLOCKED` bullet); "Validate"; Output Contract (delta) → the `skills/build/references/pipeline/step-4-implement.md` bullet and the `skills/validate/references/report-format.md` bullet; Evaluation (delta) → "Final-review halt, tested as skill text only" and the unchanged-tests bullet (`rigor-ladder-forwarding.test.mjs:119-136`, `implement-rigor-ladder-docs.test.mjs:55`).
- Source: `skills/build/references/pipeline/step-4-implement.md` (full); `skills/build/references/resume-mode.md` (read only); `skills/validate/references/report-format.md:20-35`; `skills/validate/SKILL.md:205-215`; `tests/skills/build-step4-blocked-halt.test.mjs` (full); `tests/skills/rigor-ladder-forwarding.test.mjs:110-140`.
- Review notes: RI-5, WR-3 (see ## Review Notes)

### Task 6 Context
- Spec: Output Contract (delta) → the `skills/implement/SKILL.md` bullet and the "Docs sweep" bullet (the `build-phase`, `concepts`, `getting-started`, `governance` lines); Evaluation (delta) → the pinned `implement-rigor-ladder-docs.test.mjs:197` bullet.
- Source: `docs/build-phase.md:70-80`; `docs/concepts.md:88-98`; `docs/getting-started.md:150-160`; `docs/governance.md:215-225`; `skills/implement/SKILL.md:1-12`; `tests/docs/implement-rigor-ladder-docs.test.mjs:190-200`.
- Review notes: none

### Task 7 Context
- Spec: Output Contract (delta) → the "Docs sweep" bullet (the `skill-reference`, `cli-reference`, `configuration` lines), the `adev implement guard-paths` bullet (its `docs/cli-reference.md` entry), and the "Default-statement test (the contract)" bullet with D1–D4 and the negative controls; Evaluation (delta) → "Default-statement sweep"; AC "No stale default statements".
- Source: `docs/skill-reference.md:20-25, 65-72, 320-330, 215-220, 438-443`; `docs/cli-reference.md:170-182, 650-655, 819-870`; `docs/configuration.md:605-622`; `tests/docs/implement-rigor-ladder-docs.test.mjs` (full); `tests/docs/implement-help.mjs`; `lib/cli/implement.mjs` help printer (after Task 3).
- Review notes: RI-3 (see ## Review Notes)

### Task 8 Context
- Spec: Output Contract (delta) → "Governance" (all sub-bullets); Superseded clauses (all bullets); Decisions of Record (DEC-1 to DEC-5); "Resolver fallback (unchanged …)"; AC "ADR".
- ADR: `.context-index/adrs/0020-implement-rigor-ladder.md` (full; 1, 29–50 for the title and Decision items, 84 for the "standing authorization" consequence, 162–200 for the amendment-section pattern).
- Review file: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.review.md` (lines 50–105: all findings in full).
- Review notes: the spec-text halves of CON-1, RI-1, WR-2, RI-2, RI-3, RI-5, CON-2, BD-1, BD-2, TR-1, TR-2 (see ## Review Notes, "Spec closing correction")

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

The first heuristic governs Task 7: the "no stale default statement" claim ships as the D1–D4 predicate itself, run over `docs/` and `skills/` only (this plan, the spec and its review quote the stale phrases and sit outside both trees), with negative controls that prove the patterns do not over-match.

---

## Parallelization

- Group A (sequential): Task 1 → Task 2 → Task 3 → Task 4 → Task 5 → Task 6 → Task 7 → Task 8

One chain. Task 4's skill text names the `guard-paths` verb Task 3 ships; Task 5 extends the halt Task 4 defines; Tasks 6 and 7 share `tests/docs/implement-rigor-ladder-docs.test.mjs`, and Task 7's D1–D4 test passes only once Tasks 1 and 6 have fixed their lines and Task 3's help text exists for the `guard-paths` docs section; Task 8 records the whole revision. Tasks 1, 2 and 3 share no file and could run side by side, but the chain keeps the spec's T31 → T35 order and keeps every commit's suite green.

---

## Task Summary

| # | Title | Complexity | Strategy | Depends On | Files |
|---|-------|-----------|----------|------------|-------|
| 1 | Init verb defaults to `lite`; menu, messages, lite-warning condition; init skill step (T31) | small | unit | — | 0 create, 2 modify + 2 mirrors regenerated (+2 tests) |
| 2 | Policy templates ship `lite` for `medium` / `low`; header comment; end-to-end resolve-depth from the template (T32) | small | unit | — | 0 create, 2 modify (+2 tests) |
| 3 | `adev implement guard-paths`, fail-closed fix path guard (T33) | small | unit | — | 0 create, 2 modify (+1 test created) |
| 4 | BEH-20 in implement's Step 3, Step 4, failure table and `lite-mode.md` §6 (T34, implement half) | medium | unit | Task 3 | 0 create, 4 modify + 8 mirrors regenerated (+1 test) |
| 5 | Final-review halt in build Step 4's `BLOCKED` branch; validate advisory row (T34, build and validate half) | small | unit | Task 4 | 0 create, 3 modify + 6 mirrors regenerated (+1 test) |
| 6 | Docs sweep, part 1, and `skills/implement/SKILL.md` description and intro (T35) | small | unit | Task 4 | 0 create, 5 modify + 2 mirrors regenerated (+1 test) |
| 7 | Docs sweep, part 2, `guard-paths` cli-reference entry, D1–D4 default-statement test (T35) | small | unit | Task 1, Task 3, Task 6 | 0 create, 3 modify (+1 test) |
| 8 | ADR 0020 revision 9 and this spec's closing correction (T35) | small | unit | Task 7 | 0 create, 2 governance modify |

The spec's T34 and T35 are each split in two or three: T34 touches seven non-test skill files and T35 nine non-test files plus the ADR, over the 5-file task limit. Each split keeps the suite green at its own commit (Task 7's D1–D4 test lands only after every matching line is fixed).

---

## Review Notes

> Carried forward from the PASS_WITH_NOTES review (`.context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.review.md`). Each open
> warning is assigned to the first task that touches the spec section it cites.

`adev review-notes show` returned all fourteen warnings with `section: null`; the cited sections below are taken from the `.review.md` findings themselves (lines 54–104), which name them. Where the cited section spans a verb and the skill text that consumes it, the warning is assigned to the task that writes the text the warning is about, and the row says so.

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| CON-1 | The AC names `undeclared_paths`; lite-report's key is `undeclared` (`{ task_id, count, paths }`) | Acceptance Criteria ("Final review always runs") | Task 4 |
| CON-2 | `guard-paths` uses territory-only `isDeclaredGovernancePath`, so it blocks more than the tripwire escalates on, and has no `special-entry` leg | BEH-20 → Fix path guard | Task 3 |
| RI-1 | The AC names `undeclared_paths` as reviewer input; lite-report emits `{ count, task_ids, since, capped, undeclared }` | Acceptance Criteria | Task 4 |
| RI-2 | `boundaryCheck` is built by `loadGovernanceAtRunBase` in `lib/implement/run-base.mjs`, not by `provisional-inputs.mjs` | BEH-20 → Fix path guard | Task 3 |
| RI-3 | D1–D4 match 19 lines (21 pattern matches), not "21 lines" | Output Contract → Default-statement test | Task 7 |
| RI-4 | "set only by an operator's choice" is split across a comment line break, so a literal `doesNotMatch` passes vacuously | Evaluation → implement-mode-presets test | Task 2 |
| RI-5 | `build-step4-blocked-halt.test.mjs:30` pins "no implement `step_failed` exists or is emitted"; the final-review halt does emit it | Evaluation / Output Contract → build Step 4 `BLOCKED` branch | Task 5 |
| WR-1 | The guard-blocked branch (unstage, no commit, halt) is checked only as skill text | BEH-20 → Fix path guard (the branch in Step 3 text) | Task 4 |
| WR-2 | The AC's `undeclared_paths` does not match the lite-report key; assert the step-3 text uses the verb's real keys | Acceptance Criteria | Task 4 |
| WR-3 | Halt → `STEP_RESULT` `BLOCKED` → resume is checked only as prose; nothing asserts resume accepts the final-review failure | BEH-20 → Final-review halt (build resume) | Task 5 |
| BD-1 | The guard trusts caller-supplied paths, omits `special-entry` and malformed checks, and does not say what a guard failure does | BEH-20 → Fix path guard | Task 3 |
| BD-2 | The fix-commit subject interpolates the `charter:` slug unchecked and the trailer the spec path; argv-only git is not restated | BEH-20 → Findings (fix commit) | Task 3 |
| TR-1 | A final-review dispatch that never returns is neither a failed dispatch nor a pass | BEH-20 → Bound / Failed dispatch | Task 4 |
| TR-2 | Whether the 2-pass cap is per Step 3 invocation or per spec run, and whether resume resets it, is unstated | BEH-20 → Bound | Task 4 |

WR-1 cites the guard and the Evaluation section; Task 3 ships only the verb, and the branch the warning is about (non-empty `blocked` → unstage → no commit → halt) is Step 3 text written by Task 4. WR-3's unchecked link is the build orchestrator's `BLOCKED` branch and its resume, which Task 5 writes. BD-2's checks run inside the verb (constitution: control-flow logic belongs in the CLI verb, not skill prose), so Task 3 owns it and Task 4's text consumes the verdict.

**How each is settled** (binding on the assigned task; Task 8 then brings the spec text into line, see "Spec closing correction"):

- **CON-1, RI-1, WR-2 (Task 4).** Step 3's reviewer input names lite-report's real keys: the `task_ids` array and each entry of the `undeclared` array as `{ task_id, count, paths }`, with the `count - paths.length` "more paths not listed" rule. The text never says `undeclared_paths`. Task 4's test asserts that `step-3-final-review.md` contains `` `task_ids` `` and `` `undeclared` `` and does not contain `undeclared_paths`.
- **CON-2 (Task 3).** The over-blocking is intended. The guard's `governance` leg is the whole territory `isDeclaredGovernancePath(path, planRel)` selects (a `.context-index` segment outside the repo-root `tests/`, the run's plan file or its `.routing.json` sidecar), with no content classification. Bookkeeping, `research/` and `hygiene/` records are therefore blocked even though the tripwire would let them through: the orchestrator's unreviewed fix must never touch governance at all, and a finding that needs a governance edit is one the operator settles. The verb's doc comment and its `docs/cli-reference.md` entry (Task 7) state this; Task 4's Step 3 text says "the guard refuses every path in the governance territory, bookkeeping included". The guard also gains `special-entry` and `malformed` legs (BD-1). Its `leg` vocabulary is its own: `sensitive-path`, `boundary` and `special-entry` mean what the tripwire's legs of the same name mean; `governance` and `malformed` are guard-only and never appear in `floor_legs`.
- **RI-2 (Task 3).** The verb reads its sensitive set and boundary matcher from `loadGovernanceAtRunBase({ projectRoot, runBase, planPath })` in `lib/implement/run-base.mjs` (`sensitivePaths` and `boundaryCheck`), and applies `effectiveSensitivePaths` + `matchGlob` exactly as `resolveFloor` does. It does not go through `provisional-inputs.mjs`.
- **BD-1 (Task 3 verb, Task 4 orchestrator side).** (a) The verb checks the union of the `--` operands and the index's staged entries, read with `git diff --cached --raw -z --no-renames` through `execFileSync` with an argv array (no shell), operands first in their given order, then staged-only paths in index order; a staged path the caller omitted is still checked. (b) Leg `malformed` for a path `isMalformedPath` rejects (that path gets no other leg, since no classification may trust it); leg `special-entry` for a staged record whose mode (the source mode for a `D` record, as `classifyUndeclaredPath` reads it) is `120000` or `160000`, through a new exported `isSpecialEntryMode(mode)` in `review-depth.mjs` backed by the existing `SPECIAL_ENTRY_MODES`, so the modes live in one place. (c) Fail closed: Task 4's Step 3 text states that a guard exit other than 0, a crash, or stdout that does not parse as `{ blocked: [...] }` is treated exactly as a non-empty `blocked`: the orchestrator unstages the fix (`git restore --staged -- <paths>`, argv-only), commits nothing, and halts with the final-review halt. The working-tree edits are left in place and named in the halt under the listing rule (BD-3's suggestion).
- **BD-2 (Task 3).** Before it reads any governance, the verb validates its inputs and exits 1 with `INVALID_GUARD_INPUT: <reason>` on failure: `--spec` and `--plan` must resolve inside the project root and pass `isMalformedPath` (rev-6 rule 2, the same `containedRel` + `isMalformedPath` pair `land-artifacts` uses), `--spec` must end in `.spec.md`, and the spec's `charter:` frontmatter field must match `^[a-z0-9][a-z0-9-]*$` (`LAND_CHARTER_RE`, rev-7 BEH-18's grammar), with no directory fallback because the fix-commit subject uses that field. `--run-base` goes through `validateCommitId` (`INVALID_COMMIT_ID`, exit 1). Task 4's Step 3 text: the fix commit's `<module>` is the spec's `charter:` value, which the guard has just validated; it is committed argv-only with `git commit -F <tmpfile>` whose message file holds the fixed subject, the grammar-valid `cq-<n>` ids and the `Spec: <spec-path>` trailer, never through a shell string, and the orchestrator never interpolates reviewer text into the subject or the command line.
- **WR-1 (Task 4).** The guard-blocked branch stays skill text; the link from `blocked` to the halt is verified by reading, and by one assertion. Task 4's test asserts that the Step 3 paragraph that names `adev implement guard-paths` also names unstaging, "commits nothing" and the final-review halt, and names the non-zero / unparseable case. The verb's own behaviour is checked mechanically by Task 3's CLI test.
- **TR-1 (Task 4).** Skill text cannot set a timer, so the bound is the harness's: the final-review dispatch is a synchronous `Agent` call (`run_in_background: false`). A call the harness ends with an error, an empty result, or a timeout is a failed dispatch and counts as one pass. A call that never ends at all ends with the session: implement then never writes `step_completed`, its execution state is not `completed`, and the next `/adev:implement` (or `/adev:build --resume`) re-enters Step 3 per TR-2. No unattended loop arises, because nothing re-dispatches without a returned result. Step 3 states this.
- **TR-2 (Task 4).** The 2-pass / 1-fix cap applies per Step 3 invocation. Spent passes are not carried forward: a resumed run (after a final-review halt, every task is already complete, so implement goes straight to Step 2-post and Step 3) starts Step 3 with a fresh allowance. Each resume is operator-triggered, so the total is bounded by the operator. Step 3 states this, and Task 5's build text says resume re-enters implement as for a task halt.
- **RI-4 (Task 2).** The header assertion flattens the template's leading comment block (strip each line's leading `#` and whitespace, join with single spaces) and asserts the flattened text matches neither `/set only by an operator/` nor the never-exempt list (`/never `\*\.spec\.md`/`, `/`\*\.spec\.md`, `\.context-index\/` or symlinks/`). A positive control in the same test runs the same flatten-and-match helper over a string holding the phrase split as at today's lines 27–28 (`# … and is set only\n# by an operator's choice …`) and asserts it matches, so the check cannot pass vacuously again.
- **RI-5 (Task 5).** "no implement `step_failed`" applies to task halts only. The existing `BLOCKED` line keeps its first position and its exact pinned wording, scoped by an opening clause to a task halt ("If `STEP_RESULT` `status` is `BLOCKED` and the halt names a task: …"), so `build-step4-blocked-halt.test.mjs:28-34` passes unchanged. A new bullet directly after it covers the final-review halt and does not contain the phrase "no implement `step_failed` exists or is emitted"; it says that implement has already emitted its own `step_failed` for this whole-skill stop and that the orchestrator still emits nothing. Task 5's new assertions read that second bullet.
- **WR-3 (Task 5).** Task 5's test asserts, across the three mirror roots, that the final-review bullet names phase `final-review`, "no task id", "no `plan_task` `blocked`", `--status failed --verdict BLOCKED`, an `--error` carrying the loop code, the phase and the outstanding finding ids, and that `/adev:build --resume` re-enters at implement. Whether resume then accepts that build state is not asserted mechanically: it is the same `failed` / `BLOCKED` record the task halt writes, which resume already re-enters. The test file's header comment says so.
- **RI-3 (Task 7).** The D1–D4 test asserts the post-sweep result (no line under `docs/` or `skills/` matches any pattern), not a count. Task 7's commit body records that, before the sweep, the four patterns matched 19 distinct lines (21 pattern matches: `docs/cli-reference.md:177` and `skills/init/references/behavior-by-project-state.md:771` each match D3 and D4). Task 8's correction changes the spec's "21 lines" to "19 lines (21 pattern matches)".

**Spec closing correction** (Task 8, body text only; not `revision`, not `status`, which `/adev:implement` Step 5 owns): the AC "Final review always runs" says "the `task_ids` and `undeclared` entries of `lite-report`" instead of `undeclared_paths` (CON-1, RI-1, WR-2); the Fix path guard bullet cites `loadGovernanceAtRunBase` in `lib/implement/run-base.mjs` (RI-2), states the intended over-blocking, the staged-set union, the `special-entry` and `malformed` legs, `INVALID_GUARD_INPUT`, and that any guard failure halts and commits nothing (CON-2, BD-1, BD-2); the fix-commit sub-bullet states argv-only `git commit -F <tmpfile>` (BD-2); the Bound bullet states the per-invocation scope, the fresh allowance on resume and the harness bound on a dispatch that never returns (TR-1, TR-2); "match exactly these 21 lines" becomes "19 lines (21 pattern matches)" (RI-3); the template-header Evaluation bullet says the assertion matches across comment breaks (RI-4); the "Existing tests that stay unchanged" bullet lists `build-step4-blocked-halt.test.mjs:28-34` as unchanged, with "no implement `step_failed`" scoped to task halts (RI-5). Nothing else changes.

---

## Task Structure

Every commit carries the trailers `Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md` and `Plan-task: <n>`. Work stays on the current branch `feat/implementation/content-aware-tripwire`. A task that edits `skills/**` regenerates the provider mirrors with `node scripts/sync-provider-skills.mjs` in the same commit, so the mirror-sync test stays green. No task bumps a version in `package.json` or any plugin manifest. Stage by explicit path only; never stage `output/`, `AGENTS.md`, any `build-leaf-mode.*` file, or untracked lifecycle logs another spec owns. New text in `docs/` or `skills/` written by Tasks 1–6 must not reintroduce a D1–D4 phrase (see Task 7), so Task 7's test passes on the first run.

### Task 1: Init verb defaults to `lite`; menu, messages, lite-warning condition; init skill step [specialist: none]

**Charter capability:** Skills → `adev:implement`, the rigor ladder's `/adev:init` implement-rigor step (BEH-12 delta)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/cli/init-prompt-implement-rigor.mjs`
- Modify: `skills/init/references/behavior-by-project-state.md`
- Test: `tests/cli/init-prompt-implement-rigor.test.mjs`
- Test: `tests/skills/init-implement-rigor-step.test.mjs`

Provider mirrors `providers/{codex,opencode}/skills/init/references/behavior-by-project-state.md` are regenerated by the sync script, never hand-edited.

**Tests:** extend `tests/cli/init-prompt-implement-rigor.test.mjs`, `tests/skills/init-implement-rigor-step.test.mjs`

- [ ] **Implement** (`lib/cli/init-prompt-implement-rigor.mjs`)
  - `PRESET_DEFAULTS` becomes `{ prototype: "lite", standard: "lite", strict: "full" }`. The eligible levels are unchanged: `full` → all three; otherwise `medium` and `low`, so `high` is never written on `standard` or `prototype`.
  - Menu: the `lite` line ends with `(default)`; the `quick` line becomes `one synthesized reviewer per task` with no marker. The prompt, exact matching, `MAX_ATTEMPTS` and `INVALID_IMPLEMENT_RIGOR` are unchanged.
  - Remove the branch `if (nonInteractiveDefault && text === null && chosen === "quick") { targets = []; }` and the `else if (text === null)` "No …; the implement quick fallback applies. Nothing written." branch. With no file every level is missing, so a non-interactive run always has targets; a typed choice or `--mode` always has targets. The remaining `else` prints `Kept: existing implement_mode values; nothing overwritten.`
  - Lite warning: remove `if (chosen === "lite") printLiteWarning();` before the write. Call it inside `if (targets.length > 0)` when `chosen === "lite"`, after the re-parse check (`isDeepStrictEqual`) has passed and before `writeFileSync`, so it prints only when `lite` is written to at least one level, never on `Kept:` and never when the write is refused, and still before the `Wrote:` line (the order assertions at 226–228 and 372–377 stand).
  - `printLiteWarning` text: keep the lines that contain "per-task review is skipped for route-eligible tasks" and "deferred to /adev:validate" (each contiguous on one line; the assertions at 229–230 stand), and add that every full-plan run still ends with one final review (BEH-20) that covers those tasks and fixes its Critical and Important findings. Keep the tripwire and high-risk sentences.
  - Trailing note: `Note: lite is available through --mode lite.` becomes `Note: quick and full are available through --mode.`, printed for every non-interactive default run as today.
  - Header comment (20–31): the non-interactive paragraph states that a missing `implement_mode` gets the preset default (`lite` for `medium` and `low` on `standard` and `prototype`, `full` for every level on `strict`), an existing value is never overwritten, `high` is never written on `standard` or `prototype` and resolves `quick` through the resolver fallback, and a missing `risk-policies.yaml` is created holding only the written levels; the lite warning prints only when `lite` is written. Drop "`lite` is therefore only ever written by a typed choice or an explicit `--mode lite`" and the quick-writes-nothing sentence. No provenance or change-narration comments.
- [ ] **Implement** (`skills/init/references/behavior-by-project-state.md`, implement-rigor step)
  - Menu block (758–765): `(default)` moves from the `quick` line to the `lite` line; the `lite` line's "review is deferred to /adev:validate" may add "and to the run's final review".
  - Line 769: replace "Never supply `lite` on the operator's behalf: it is written only when the operator types it." with: the default for `medium` and `low` on `standard` and `prototype` is `lite`; a headless init (no operator) runs the verb without `--mode` and so writes `lite` for those levels; that write is the project default (DEC-4), not a record of operator consent: the policy file is committed configuration, reviewable like any governance diff, and every run that uses it prints `lite authorized via policy`. With an operator present, pass their typed answer verbatim; do not add `--mode` yourself. Do not write the literal `adev init prompt implement-rigor --mode lite` (the `:68` check stays), "on the operator's behalf", "written only when" or "non-`lite` default" anywhere in the step.
  - Line 771: "a missing one gets the preset's non-`lite` default; when `risk-policies.yaml` does not exist, a non-interactive `quick` default writes nothing, because the implement `quick` fallback already applies" becomes "a missing one gets the preset's default (`lite` for `medium` and `low` on `standard` and `prototype`, `full` for every level on `strict`; `high` is never written on `standard` or `prototype`), and a missing `risk-policies.yaml` is created holding only the written levels".
  - Run `node scripts/sync-provider-skills.mjs`.
- [ ] **Verify**
  - `tests/cli/init-prompt-implement-rigor.test.mjs`:
    - `:261` title → "non-interactive: existing value kept; preset defaults strict→full, standard→lite, prototype→lite; prints the --mode hint".
    - `:269`, `:285`, `:301`: `/lite is available through --mode lite/` (and `:269`'s `/--mode lite/`) → `/quick and full are available through --mode/`.
    - `:274`–`:276`: `standard`, `prototype` and no-`risk_tier` expect `{ high: undefined, medium: "lite", low: "lite" }`; add `assert.match(r.stdout, /\[lite warning\]/)` for those three cases and `assert.equal(r.stdout.indexOf("[lite warning]"), -1)` for the two `full` cases.
    - `:296`–`:302`: "a missing risk-policies.yaml is created for the prototype lite default", expecting exactly `"policies:\n  medium:\n    implement_mode: lite\n  low:\n    implement_mode: lite\n"` and the lite warning; add the same for `standard`.
    - `:314`–`:323`: "per level: medium kept, missing low filled" expects `Wrote: implement_mode: lite (low)`, the lite warning, and `low:\n    implement_mode: lite`.
    - New: on `standard` with every level already set (`withImplementMode(ORIGINAL_TEXT, { high: "quick", medium: "quick", low: "quick" })` or equivalent), the file is byte-identical, stdout has `Kept:` and no `[lite warning]`.
    - New: the interactive menu's `lite` line contains `(default)` and its `quick` line does not (read the two menu lines from stdout of a scripted `quick\n` run). The blank-input tests at 158 and 170 stand.
  - `tests/skills/init-implement-rigor-step.test.mjs:69`: `assert.match(s, /[Nn]ever supply `lite` on the operator's behalf/)` becomes `assert.doesNotMatch(s, /on the operator.s behalf/)`; add `assert.match(s, /project default/)` and `assert.match(s, /`lite` for `medium` and `low`/)`. `:68` stays.
  - Run `node --test tests/cli/init-prompt-implement-rigor.test.mjs tests/skills/init-implement-rigor-step.test.mjs`, re-run `node scripts/sync-provider-skills.mjs` and confirm `git status --porcelain providers` lists only the two regenerated mirrors, then `npm test`.
- [ ] **Commit**

```bash
git add lib/cli/init-prompt-implement-rigor.mjs skills/init/references/behavior-by-project-state.md providers/codex/skills/init/references/behavior-by-project-state.md providers/opencode/skills/init/references/behavior-by-project-state.md tests/cli/init-prompt-implement-rigor.test.mjs tests/skills/init-implement-rigor-step.test.mjs
git commit -m "feat(implementation): default /adev:init implement rigor to lite for medium and low" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
Plan-task: 1"
```

### Task 2: Policy templates ship `lite` for `medium` / `low`; header comment; end-to-end resolve-depth from the template [specialist: none]

**Charter capability:** Skills → `adev:implement`, the rigor ladder's shipped policy (templates)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `templates/risk-policies-template.yaml`
- Modify: `templates/risk-tiers/prototype/risk-policies.yaml`
- Test: `tests/risk-tiers/implement-mode-presets.test.mjs`
- Test: `tests/cli/implement-resolve-depth.test.mjs`

`templates/risk-tiers/strict/risk-policies.yaml` is not changed.

**Tests:** extend `tests/risk-tiers/implement-mode-presets.test.mjs`, `tests/cli/implement-resolve-depth.test.mjs`

- [ ] **Implement**
  - Both templates: `medium.implement_mode: lite`, `low.implement_mode: lite`; `high.implement_mode: quick` stays. No other value changes.
  - `templates/risk-policies-template.yaml` header (14–29): rewrite the `implement_mode` paragraph to the current behaviour: `full | quick | lite`; `lite` is the default for `medium` and `low`; a `lite` task is re-checked after it runs by the tripwire (a sensitive or boundary path, a governance edit that is not bookkeeping whether declared or not, or a symlink or gitlink raises it to `quick`; other undeclared paths are listed, not escalated); every full-plan run ends with one final review that fixes its Critical and Important findings; `lite` is never valid for `high`; absent → `quick`. Keep the `quick` baseline / floor-pass sentences. Remove "set only by an operator's choice" and the never-exempt list naming `*.spec.md` and `.context-index/`.
  - `templates/risk-tiers/prototype/risk-policies.yaml` header (8–11): "every level runs at the lightest graduated-rigor tier" gains that `implement_mode` is `lite` for `medium` and `low` and `quick` for `high`.
- [ ] **Verify**
  - `tests/risk-tiers/implement-mode-presets.test.mjs` (replace `:29-36`, `:43-49`, `:60-69`; keep `:38-41`, `:51-58`, `:71-92` and the repository test):
    - `standard` and `prototype`: `implementModes(...)` deepEquals `{ high: "quick", medium: "lite", low: "lite" }`.
    - `strict`: `full` everywhere (existing test stands).
    - "lite appears only as implement_mode for medium and low": for every preset, every `[level, field, value]` with `value === "lite"` has `field === "implement_mode"` and `level !== "high"`, and `strict` has none.
    - Header (RI-4): a helper `flatHeader(text)` takes the comment lines before `policies:`, strips each line's leading `#` and whitespace and joins them with single spaces. Assert `flatHeader(standard)` does not match `/set only by an operator/`, `/never `\*\.spec\.md`/` or `/`\*\.spec\.md`, `\.context-index\/` or symlinks/`, and matches `/final review/`. Positive control: `flatHeader("# lite is never valid for high, and is set only\n# by an operator's choice (x).\npolicies:\n")` matches `/set only by an operator/`.
  - `tests/cli/implement-resolve-depth.test.mjs`, in `describe("adev implement resolve-depth: the rigor ladder")`: "the scaffolded standard policy grants lite on a low-risk spec". `makeFixture(t, { declared: "lib/a.mjs", policies: readFileSync(join(PLUGIN_ROOT, "templates/risk-policies-template.yaml"), "utf8") })` (the fixture spec is `risk_level: low`); `okJson(runVerb("check-flags", dir, "--spec", SPEC))` has `lite_authorized: true` and `lite_source: "policy"` and gives `run_base`; a provisional `resolve-depth` with `IDS` and `--run-base <run_base>` (the same flags the neighbouring provisional cases pass) gives `depth: "lite"`, `source: "lite-grant"`, `lite_source: "policy"`. Add the `readFileSync` / `PLUGIN_ROOT` imports if the file lacks them.
  - `tests/cli/implement-resolve-depth.test.mjs:95-112` (`default-quick`) and every policy fixture that writes `implement_mode: quick` pass unchanged (AC "Fallback unchanged").
  - Run `node --test tests/risk-tiers/ tests/cli/implement-resolve-depth.test.mjs tests/cli/implement-check-flags.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add templates/risk-policies-template.yaml templates/risk-tiers/prototype/risk-policies.yaml tests/risk-tiers/implement-mode-presets.test.mjs tests/cli/implement-resolve-depth.test.mjs
git commit -m "feat(implementation): ship lite for medium and low in the standard and prototype policy templates" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
Plan-task: 2"
```

### Task 3: `adev implement guard-paths`, fail-closed fix path guard [specialist: none]

**Charter capability:** Skills → `adev:implement`, the final review's fix path guard (BEH-20)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/cli/implement.mjs`
- Modify: `lib/implement/review-depth.mjs`
- Create: `tests/cli/implement-guard-paths.test.mjs`

**Tests:** create `tests/cli/implement-guard-paths.test.mjs`

The `.context-index/` and `.githooks/` paths in this task's Verify step are fixture paths inside the test's temporary repository. This task edits none of them in this repository; `adev plan check-declared` lists them for Task 3, and they are deliberately not declared. The same holds for `lib/test-strategies/sensitive-paths.mjs` and `lib/test-strategies/manifest.mjs` (configured sensitive paths): Task 3 only imports from them and must not edit them.

- [ ] **Implement** (`lib/implement/review-depth.mjs`)
  - `export function isSpecialEntryMode(mode)`: `SPECIAL_ENTRY_MODES.has(mode)`, beside `isMalformedPath`, with a one-line doc comment (a symlink `120000` or gitlink `160000`). `classifyUndeclaredPath` may call it; its behaviour does not change.
- [ ] **Implement** (`lib/cli/implement.mjs`)
  - `GUARD_PATHS_USAGE = "usage: adev implement guard-paths --spec <spec-path> --plan <plan-path> --run-base <sha> [--json] -- <path>..."`; `USAGE`'s subverb list gains `guard-paths`; `run` dispatches `case "guard-paths": return cmdGuardPaths(argv.slice(1), { projectRoot });`.
  - `cmdGuardPaths`: `parseArgs` with `spec`, `plan`, `run-base` (strings), `json` (boolean), `allowPositionals: true`, `strict: true`; the operands are the positionals after `--`. A parse error, or a missing `--spec`, `--plan` or `--run-base`, prints the usage line to stderr and exits 1.
  - Input validation (BD-2), before any governance read, each failure `INVALID_GUARD_INPUT: <reason>` on stderr and exit 1: `--spec` and `--plan` resolve inside the project root and pass `isMalformedPath` (reuse land-artifacts' `containedRel` + `isMalformedPath` pair; hoist a shared helper if that keeps one copy); `--spec` ends in `.spec.md`; the spec's `charter:` field (`parseFrontmatterFields`, `unquote`) matches `LAND_CHARTER_RE` (`^[a-z0-9][a-z0-9-]*$`), with no directory fallback. Each operand that is not a string is refused; a malformed operand is not refused, it is reported (leg `malformed`).
  - Governance (RI-2): `loadGovernanceAtRunBase({ projectRoot, runBase, planPath: planRel })` from `lib/implement/run-base.mjs` (it validates `--run-base` through `validateCommitId`; `INVALID_COMMIT_ID` exits 1). Use its `sensitivePaths` and `boundaryCheck`; ignore its routing entries and warnings. Sensitive matcher: `effectiveSensitivePaths(sensitivePaths ?? [])` with `matchGlob`, exactly as `resolveFloor` builds it; import `effectiveSensitivePaths` from `lib/test-strategies/sensitive-paths.mjs` and `matchGlob` from `lib/test-strategies/manifest.mjs` if `lib/cli/implement.mjs` does not already.
  - Path set (BD-1a): the operands in order, then every path in the index's staged set not already listed. Read the staged set with `execFileSync("git", ["diff", "--cached", "--raw", "-z", "--no-renames"], { cwd: projectRoot, encoding: "utf8", maxBuffer })` (argv-only, no shell); parse each `:<src_mode> <dst_mode> <src_sha> <dst_sha> <status>\0<path>\0` record, keeping `src_mode`, `dst_mode` and `status`. A git failure exits 1 with `GUARD_PATHS_FAILED: <detail>`.
  - Legs per path, one `{ path, leg }` entry per leg in this fixed order: `malformed` (`isMalformedPath`; a malformed path gets no other leg); `special-entry` (a staged record whose mode, `src_mode` for status `D` and `dst_mode` otherwise, passes `isSpecialEntryMode`); `sensitive-path`; `boundary` (`boundaryCheck([path]) === true`); `governance` (`isDeclaredGovernancePath(path, planRel)`, the whole territory: plan file, its `.routing.json`, and any `.context-index` segment outside the repo-root `tests/`, bookkeeping included). A path with no leg is not reported.
  - Output: with `--json`, `JSON.stringify({ blocked })` on one line; without it, one `<leg>\t<path>` line per entry, the path written as `JSON.stringify(path)` when `isMalformedPath` or `isUnlistablePath` holds. Exit 0 whatever `blocked` holds.
  - Doc comments: the module header's verb list gains a `guard-paths` paragraph stating what it guards (the final review's orchestrator fix), that it reads its rules at `--run-base`, that it checks the staged set as well as the operands, that the `governance` leg over-blocks relative to the tripwire on purpose (an unreviewed fix must never touch governance; the operator settles a finding that needs it), that `governance` and `malformed` are guard-only legs, and its exit codes. No provenance comments.
  - Help printer: a `guard-paths --spec <spec-path> --plan <plan-path> --run-base <sha> [--json] -- <path>...` synopsis line and an `Exit codes (guard-paths):` block (`0` always when inputs are valid, whatever is blocked; `1` usage, `INVALID_GUARD_INPUT`, `INVALID_COMMIT_ID`, `GUARD_PATHS_FAILED`) in the format `tests/docs/implement-help.mjs`'s `helpSynopsisFlags` / `helpExitCodes` parse.
- [ ] **Verify** (`tests/cli/implement-guard-paths.test.mjs`, new, using `createTempGitRepo` / `cleanupTempDir` and spawning `cli/index.mjs implement guard-paths` with `NODE_OPTIONS: ""`)
  - Each case starts from a clean index (a fresh temp repo per case, or `git reset -q` before staging), so the staged-set union never carries an earlier case's paths.
  - Fixture: commit `.context-index/governance/sensitive-paths.yaml` with `sensitive_paths: [".githooks/**"]`, `.context-index/governance/boundaries.yaml` with one rule whose `pattern` matches `^vendor/` (regex against the path), `demo/x.spec.md` with `charter: demo`, `demo/x.plan.md` and `demo/x.routing.json`; that commit is `run_base`.
  - Staged `.githooks/pre-commit`, `vendor/lib.mjs`, `.context-index/adrs/0001-x.md`, `lib/x.mjs`, `tests/fixtures/.context-index/x.md`, passed as operands with `--json`: `blocked` holds exactly `{ ".githooks/pre-commit", "sensitive-path" }`, `{ "vendor/lib.mjs", "boundary" }`, `{ ".context-index/adrs/0001-x.md", "governance" }`; exit 0.
  - Bookkeeping over-block: a staged `.context-index/lifecycle-state/x.jsonl` and the plan file `demo/x.plan.md` are each reported `governance`.
  - Staged-set union: a staged `.context-index/manifest.yaml` that is not passed as an operand is reported `governance`.
  - `special-entry`: a staged symlink (`ln -s`, `git add`) is reported `special-entry`; skip the case with `t.skip` where `symlinkSync` throws (`EPERM`).
  - `malformed`: operands `../escape` and `a//b` are reported `malformed` only.
  - Read at `--run-base`: after `run_base`, commit a `sensitive-paths.yaml` that drops `.githooks/**`, then stage `.githooks/pre-commit`: still `sensitive-path` with `--run-base <run_base>`.
  - Empty: only `lib/x.mjs` staged and passed → `{"blocked":[]}`, exit 0.
  - Text mode: without `--json`, stdout is `sensitive-path\t.githooks/pre-commit\n…`, one line per entry.
  - Missing `--spec`, `--plan` or `--run-base` (one case each) → exit 1, stderr contains `usage: adev implement guard-paths`.
  - `INVALID_GUARD_INPUT`: `charter: "Bad Slug"` → exit 1; `--spec ../outside.spec.md` → exit 1; `--spec demo/x.plan.md` (not `.spec.md`) → exit 1. An invalid `--run-base` (`deadbeef`) → exit 1 with `INVALID_COMMIT_ID`.
  - Run `node --test tests/cli/implement-guard-paths.test.mjs tests/lib/implement/classify-undeclared-path.test.mjs tests/lib/implement/review-depth-tripwire.test.mjs tests/docs/implement-rigor-ladder-docs.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add lib/cli/implement.mjs lib/implement/review-depth.mjs tests/cli/implement-guard-paths.test.mjs
git commit -m "feat(implementation): add adev implement guard-paths for the final review's fix" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
Plan-task: 3"
```

### Task 4: BEH-20 in implement's Step 3, Step 4, failure table and `lite-mode.md` §6 [specialist: none]

**Depends on:** Task 3
**Charter capability:** Skills → `adev:implement`, one review at the end of every run (BEH-20)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `skills/implement/references/steps/step-3-final-review.md`
- Modify: `skills/implement/references/steps/step-4-completion.md`
- Modify: `skills/implement/references/failure-path-exit-event.md`
- Modify: `skills/implement/references/lite-mode.md`
- Test: `tests/skills/implement-rigor-ladder.test.mjs`

Provider mirrors of the four skill files under `providers/{codex,opencode}/skills/implement/references/` are regenerated by the sync script, never hand-edited.

**Tests:** extend `tests/skills/implement-rigor-ladder.test.mjs`

- [ ] **Implement** (`step-3-final-review.md`; prose and `adev` / `git` command lines only, no fenced JavaScript, no inline Node)
  - **When it runs.** After every task of a full plan run (not `--task <N>`) and a Step 2-post that did not halt, whichever Step 2-post parts ran (selected integration gates, the whole-run quality-gate pass, both, or neither), and whatever depth the tasks resolved. A Step 2-post halt (`error`-severity integration gate failure, `QUALITY_GATES_FAILED`) stops the run before Step 3. Under `--task <N>` Step 3 does not run. Remove the "When every task resolved `lite`" paragraph, "The final reviewer is a single pass with no review loop", and "including one where the final reviewer was skipped" from the boundary-check line (the boundary check still runs in every run).
  - **What it reviews.** `git diff <run_base>..HEAD`, `run_base` being the HEAD `adev implement check-flags` printed after `land-artifacts`. Under `--parallel`, the same range on the orchestrator branch after `adev worktree merge`, merge commits included; a failed group exits non-zero before Step 2-post, so Step 3 does not run.
  - **Reviewer input.** Today's cross-task consistency, integration and architecture checks, plus: the spec's Acceptance Criteria and the plan's task list, with the instruction to check the diff against them by reading the code, not the task reports; the `task_ids` array from `adev implement lite-report --spec <spec> --json` (tasks whose final-pass `review_depth_resolved` kept `depth: lite`; a task the tripwire escalated is not among them), marked as having had no per-task review, to be read in full; and each entry of that output's `undeclared` array as `{ task_id, count, paths }`, saying when `count` exceeds `paths.length` that `count - paths.length` more paths were not listed (CON-1, RI-1, WR-2: never `undeclared_paths`).
  - **Model and dispatch.** `capable_model` from Step 1 item 10, `Agent({description, prompt, model, run_in_background: false})`, as today.
  - **Findings.** Critical, Important and Minor in the synthesized reviewer's format; every Critical or Important finding carries a `cq-<n>` id matching `^cq-[1-9][0-9]*$`, kept for the same finding across both passes.
  - **Bound (TR-2).** At most 2 passes and 1 orchestrator fix between them, per Step 3 invocation. Passes are not carried forward: a resumed run, whose tasks are all complete, goes to Step 2-post and Step 3 and starts with a fresh allowance; each resume is operator-triggered.
  - **No Critical or Important finding** → Step 4; Minor findings are reported there.
  - **Critical or Important after pass 1** → the orchestrator fixes them in its own context, stages the files it changed by explicit path, then runs `adev implement guard-paths --spec <spec> --plan <plan> --run-base <run_base> --json -- <staged paths>`. Guard paragraph (CON-2, BD-1, WR-1): the guard refuses every path in the governance territory, bookkeeping included, plus sensitive, boundary, special-entry and malformed paths, and checks the whole staged set; when `blocked` is non-empty, or the verb exits non-zero, crashes, or prints stdout that does not parse as `{ blocked: [...] }`, the orchestrator unstages the fix with `git restore --staged -- <paths>`, commits nothing, leaves the working-tree edits in place, and halts with the final-review halt naming the blocked paths. Otherwise it commits argv-only (BD-2): `git commit -F <tmpfile>`, the message file holding the fixed subject `fix(<module>): address final-review findings (pass 1)` with `<module>` the spec's `charter:` value the guard validated, a body listing only the grammar-valid `cq-<n>` ids, and the run's `Spec: <spec-path>` trailer; reviewer text never reaches the subject or the command line. Then it re-runs the constitution's quality gates once, fail-fast (a failure halts as BEH-9 does with `QUALITY_GATES_FAILED`), and dispatches pass 2 over the full `run_base..HEAD` diff.
  - **Failed dispatch (TR-1).** A dispatch that errors, returns nothing, or returns output that cannot be parsed into findings is not a clean pass; it counts as one pass. After a failed pass 1, pass 2 is dispatched with no fix; a failed pass 2 halts. A failed pass never leads to Step 4. The dispatch is a synchronous `Agent` call and skill text sets no timer: a call the harness ends (error, empty result, timeout) is a failed dispatch; a call that never ends ends with the session, and implement then writes no `step_completed`, so the next invocation re-enters Step 3 under the Bound rule.
  - **Final-review halt.** When Critical or Important findings remain after pass 2, when pass 2 failed, or when the guard blocked (or failed on) a fix: execution state is written `blocked` (its blockers name `LOOP_BUDGET_EXHAUSTED` and phase `final-review`), no `step_completed` is written, and implement emits its failure-path exit event (`adev report --type step --spec <spec> --step implement --status failed --verdict FAIL`). The halt message names `LOOP_BUDGET_EXHAUSTED`, phase `final-review`, only the outstanding ids matching `^cq-[1-9][0-9]*$` (others as a count), and blocked paths only when they pass rev-6 rule 2 and hold none of the characters rev-6's listing rule refuses. Under `/adev:build` it is `STEP_RESULT` `status: BLOCKED`. Commits already made are kept. Recovery: fix by hand, then `/adev:build --resume` (or re-run `/adev:implement`).
  - **Events.** No event type is added; `review_round` stays per-task. The passes and verdict are recorded in the Step 4 report and the fix commit.
  - **Leaf runs.** Out of scope: `build-leaf-mode.spec.md` is an unbuilt draft; a future revision of it must define the final review for leaf runs.
- [ ] **Implement** (the other three files)
  - `step-4-completion.md`, "Report to the user" block: a `Final review: <passes> pass(es), <verdict>[, fix commit <sha>][; Minor: <count or list>]` line (passes, verdict, whether a fix commit was made, Minor findings). Nothing is removed (this file never had a "skipped" line).
  - `failure-path-exit-event.md`: a row after the Step 2-post row: `| Step 3 | The final-review halt: Critical or Important findings remain after pass 2, pass 2 failed to dispatch or parse, or \`adev implement guard-paths\` blocked or failed on the fix. It has no \`plan_task\` \`blocked\` terminal, so it is a whole-skill stop. Name \`LOOP_BUDGET_EXHAUSTED\` and phase \`final-review\` in the operator-facing output. |`. The "Already covered — do not double-emit." paragraph stays byte-identical (`implement-rigor-ladder.test.mjs:552`).
  - `lite-mode.md:81` (§6): "for when Step 3's final reviewer runs" becomes "for Step 3's final reviewer, which always runs on a full-plan run, and what it reviews".
  - Run `node scripts/sync-provider-skills.mjs`.
- [ ] **Verify** (`tests/skills/implement-rigor-ladder.test.mjs`)
  - Replace "Step 3 skipped only when every task resolved lite" (543–546) with BEH-20 assertions on `finalReview`: `doesNotMatch` `/only when every task in the run resolved `lite`/`, `/single pass with no review loop/`, `/final reviewer was skipped/`; `match` `/Acceptance Criteria/`, `/adev implement lite-report/`, `/`task_ids`/`, `/`undeclared`/`; `doesNotMatch` `/undeclared_paths/`; `match` `/at most 2 passes/i`, `/per Step 3 invocation/`, `/fresh allowance/`, `/fix\(<module>\): address final-review findings \(pass 1\)/`, `/Spec: /`, `/git commit -F/`, `/once, fail-fast/`, `/QUALITY_GATES_FAILED/`, `/LOOP_BUDGET_EXHAUSTED/`, `/final-review/`, `/status: BLOCKED/`, `/blocked/`, `/\^cq-\[1-9\]\[0-9\]\*\$/`.
  - WR-1: the paragraph of `finalReview` containing `adev implement guard-paths` also matches `/git restore --staged/`, `/commits nothing/`, `/final-review halt/` and `/exits non-zero|non-zero exit/`.
  - TR-1: `finalReview` matches `/never ends/` or `/timeout/` within the Failed dispatch paragraph.
  - `step-4-completion.md` (read with the file's existing `readRef`-style helper): matches `/Final review:/`, and `doesNotMatch` `/final review (was )?skipped/i`.
  - `failure-path-exit-event.md`: matches `/\| Step 3 \|[^\n]*final-review/`.
  - `lite-mode.md` §6: matches `/always runs on a full-plan run/`.
  - Run `node --test tests/skills/implement-rigor-ladder.test.mjs tests/skills/rigor-ladder-forwarding.test.mjs`, re-run `node scripts/sync-provider-skills.mjs` and confirm `git status --porcelain providers` lists only the eight regenerated mirrors, then `npm test`.
- [ ] **Commit**

```bash
git add skills/implement/references/steps/step-3-final-review.md skills/implement/references/steps/step-4-completion.md skills/implement/references/failure-path-exit-event.md skills/implement/references/lite-mode.md tests/skills/implement-rigor-ladder.test.mjs <each regenerated mirror path from git status --porcelain providers>
git commit -m "feat(implementation): end every implement run with one final review and a bounded fix" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
Plan-task: 4"
```

### Task 5: Final-review halt in build Step 4's `BLOCKED` branch; validate advisory row [specialist: none]

**Depends on:** Task 4
**Charter capability:** Skills → `adev:implement`, the final-review halt as a build step result (BEH-15 halt contract, extended)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `skills/build/references/pipeline/step-4-implement.md`
- Modify: `skills/validate/references/report-format.md`
- Modify: `skills/validate/SKILL.md`
- Test: `tests/skills/build-step4-blocked-halt.test.mjs`

Provider mirrors of the three skill files under `providers/{codex,opencode}/skills/` are regenerated by the sync script, never hand-edited.

**Tests:** extend `tests/skills/build-step4-blocked-halt.test.mjs`

- [ ] **Implement**
  - `step-4-implement.md:22` (RI-5): the existing bullet stays first and keeps every pinned phrase ("no implement `step_failed` exists or is emitted", `--status failed --verdict BLOCKED`, "without waiting for input"), with its opening scoped to a task halt: "If `STEP_RESULT` `status` is `BLOCKED` and the halt names a task: …".
  - Directly after it, a new bullet (WR-3): "If `STEP_RESULT` `status` is `BLOCKED` with phase `final-review`: implement's Step 3 final review did not converge within 2 passes, failed to dispatch, or its fix was refused by `adev implement guard-paths`. It has no task id and no `plan_task` `blocked` event; implement has already emitted its own `step_failed` for this whole-skill stop, and the orchestrator still emits no implement step event. Record build state with `--status failed --verdict BLOCKED` and, in `--error`, the loop code `LOOP_BUDGET_EXHAUSTED`, the phase `final-review` and the outstanding finding ids from the `STEP_RESULT`, so `/adev:build --resume` re-enters at implement as for a task halt (implement then re-runs Step 2-post and Step 3 with a fresh allowance). Report the halt to the user and stop the build for this spec, without waiting for input. Do not re-dispatch implement and do not count this against `build.max_retries`." This bullet must not contain the phrase "no implement `step_failed` exists or is emitted". Both bullets stay before the gate-failure bullet.
  - `report-format.md`: the advisory row (27) becomes `implemented without per-task review: <count> (<task_ids>); covered by the run's final review`, and its note (31) adds one sentence: the tasks were not reviewed per task, but the run's final review (implement Step 3) read their changes in full. The "implemented without per-task review" text stays first and unchanged, so `rigor-ladder-forwarding.test.mjs:119-136` and `implement-rigor-ladder-docs.test.mjs:55` pass unchanged.
  - `skills/validate/SKILL.md:212`: the quoted row text changes to match.
  - Run `node scripts/sync-provider-skills.mjs`.
- [ ] **Verify** (`tests/skills/build-step4-blocked-halt.test.mjs`)
  - Lines 28–34 unchanged (they now read the task-halt bullet, still the first BLOCKED line).
  - New, per mirror root: "the final-review halt is a BLOCKED branch with no task id and no plan_task blocked": the line after `**After subagent returns:**` that includes "`STEP_RESULT` `status` is `BLOCKED` with phase `final-review`" exists; matches `/no task id/`, `/no `plan_task` `blocked`/`, `/--status failed --verdict BLOCKED/`, `/LOOP_BUDGET_EXHAUSTED/`, `/finding ids/`, `/\/adev:build --resume` re-enters at implement/`, `/without waiting for input/`; `doesNotMatch` `/no implement `step_failed` exists or is emitted/`; and it sits before "quality gate or integration gate failure".
  - Header comment: add that the final-review halt is checked as skill text only, and that resume's acceptance of the `failed` / `BLOCKED` build record is not asserted mechanically because it is the same record a task halt writes (WR-3).
  - Run `node --test tests/skills/build-step4-blocked-halt.test.mjs tests/skills/rigor-ladder-forwarding.test.mjs tests/docs/implement-rigor-ladder-docs.test.mjs`, re-run `node scripts/sync-provider-skills.mjs` and confirm `git status --porcelain providers` lists only the six regenerated mirrors, then `npm test`.
- [ ] **Commit**

```bash
git add skills/build/references/pipeline/step-4-implement.md skills/validate/references/report-format.md skills/validate/SKILL.md tests/skills/build-step4-blocked-halt.test.mjs <each regenerated mirror path from git status --porcelain providers>
git commit -m "feat(implementation): record the final-review halt as a build BLOCKED result" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
Plan-task: 5"
```

### Task 6: Docs sweep, part 1, and `skills/implement/SKILL.md` description and intro [specialist: none]

**Depends on:** Task 4
**Charter capability:** Skills → `adev:implement`, operator- and agent-facing statements of the default
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `skills/implement/SKILL.md`
- Modify: `docs/build-phase.md`
- Modify: `docs/concepts.md`
- Modify: `docs/getting-started.md`
- Modify: `docs/governance.md`
- Test: `tests/docs/implement-rigor-ladder-docs.test.mjs`

Provider mirrors `providers/{codex,opencode}/skills/implement/SKILL.md` are regenerated by the sync script, never hand-edited.

**Tests:** extend `tests/docs/implement-rigor-ladder-docs.test.mjs`

- [ ] **Implement**
  - `skills/implement/SKILL.md`: frontmatter `description` (3) and intro (8): replace "one synthesized reviewer by default" with the depth set by the project's policy (`lite`, `quick` or `full`; new projects default to `lite` for `medium` and `low`) and that every full-plan run ends with one final review. Keep the description under the frontmatter limits; the body-size test must still pass.
  - `docs/build-phase.md:75`, `docs/concepts.md:93`, `docs/getting-started.md:156`: restate the default as `lite` for `medium` and `low` on new `standard` / `prototype` projects, `quick` for `high` and as the fallback when no policy value exists, and name the final review.
  - `docs/governance.md:220-221`: the `prototype` row's `implement_mode: quick` becomes `implement_mode: lite` for `medium` and `low`, `quick` for `high`; the `standard` row's "`implement_mode: quick` at every level" becomes "`implement_mode: lite` for `medium` and `low` and `quick` for `high`" (keep the `risk-level` floor clause).
  - Run `node scripts/sync-provider-skills.mjs`.
- [ ] **Verify**
  - `tests/docs/implement-rigor-ladder-docs.test.mjs:194-199`: the `standard` row matches `/`implement_mode: lite` for `medium` and `low`/` and `/`quick` for `high`/`, and `doesNotMatch` `/`implement_mode: quick` at every level/` and `/unchanged since before tiers existed/`.
  - If another test under `tests/docs/` or `tests/skills/` pins the old default wording on a line this task edits, update that assertion in this task and name it in the commit body.
  - Run `node --test tests/docs/ tests/skills/skill-size-cap.test.mjs`, re-run `node scripts/sync-provider-skills.mjs` and confirm `git status --porcelain providers` lists only the two regenerated mirrors, then `npm test`.
- [ ] **Commit**

```bash
git add skills/implement/SKILL.md docs/build-phase.md docs/concepts.md docs/getting-started.md docs/governance.md tests/docs/implement-rigor-ladder-docs.test.mjs providers/codex/skills/implement/SKILL.md providers/opencode/skills/implement/SKILL.md
git commit -m "docs(implementation): state lite as the shipped default and the final review" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
Plan-task: 6"
```

### Task 7: Docs sweep, part 2, `guard-paths` cli-reference entry, D1–D4 default-statement test [specialist: none]

**Depends on:** Task 1, Task 3, Task 6
**Charter capability:** Skills → `adev:implement`, operator-facing reference for the default and the guard verb
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `docs/skill-reference.md`
- Modify: `docs/cli-reference.md`
- Modify: `docs/configuration.md`
- Test: `tests/docs/implement-rigor-ladder-docs.test.mjs`

**Tests:** extend `tests/docs/implement-rigor-ladder-docs.test.mjs`

- [ ] **Implement**
  - `docs/skill-reference.md:23,70,327`: the implement default restated as in Task 6. Leave 217 and 441 ("`full` (default)" for review-specs and validate `--tier`) unchanged.
  - `docs/cli-reference.md:177,179` (the `init prompt implement-rigor` entry): the non-interactive default is `lite` for `medium` and `low` on `standard` and `prototype` and `full` on `strict`; the lite warning prints only when `lite` is written; the note names `quick` and `full` through `--mode`. Keep 174 ("requires a typed choice"). The `### \`implement\`` purpose line (653) gains `implement guard-paths` (refuses a final-review fix that touches governed paths).
  - `docs/cli-reference.md`, new `#### \`implement guard-paths\`` section after `implement lite-report`: signature, purpose (BEH-20's fix path guard), inputs read at `--run-base` (`loadGovernanceAtRunBase`), the operands-plus-staged-set rule, the legs (`malformed`, `special-entry`, `sensitive-path`, `boundary`, `governance`) with the intended over-blocking of the whole governance territory and the note that `governance` and `malformed` are guard-only, the `{ blocked: [{ path, leg }] }` output and text form, the exit codes from the help block (`INVALID_GUARD_INPUT`, `INVALID_COMMIT_ID`, `GUARD_PATHS_FAILED`, usage), and that the caller fails closed on any non-zero exit or unparseable output.
  - `docs/configuration.md:610,616-617,620`: the standard-preset example's `medium` / `low` lines become `{ implement_mode: lite }`; `high` stays `{ implement_mode: quick }`; 610 and 620 restate the default and the fallback.
- [ ] **Verify** (`tests/docs/implement-rigor-ladder-docs.test.mjs`)
  - "no line under docs/ or skills/ states a stale implement default": walk every `.md` under `docs/` and `skills/` (recursive `readdirSync`, `providers/` is outside both), split into lines, and assert no line matches D1–D4 exactly as the spec's Output Contract states them; on failure, list `file:line` for every match.
  - Negative controls: assert no pattern matches each of `` `default-quick` (no policy value) ``, "otherwise it is `quick`", "When the field (or the file) is absent, the baseline resolves to `quick`", "absent → quick", "`full` (default)", `` high:   { implement_mode: quick } ``, "The default for a task with no floor leg and no `lite` grant" and "requires a typed choice"; and assert each of those statements still occurs at its cited file (`docs/skill-reference.md` for "`full` (default)", `skills/validate/SKILL.md`, `skills/review-specs/SKILL.md`, `skills/implement/graduated-review-depth.md`, `docs/cli-reference.md` for "requires a typed choice").
  - `skills/init/references/behavior-by-project-state.md` does not contain "Never supply `lite` on the operator's behalf".
  - "cli-reference documents guard-paths": `section(cli, "#### \`implement guard-paths\`")` includes every flag from `helpSynopsisFlags(implementHelp(), "guard-paths")`, every code from `helpExitCodes(implementHelp(), "guard-paths")`, `` `blocked` ``, each of the five legs, and matches `/over-block/i`.
  - Record in the commit body (RI-3): before the sweep the four patterns matched 19 lines (21 pattern matches; `docs/cli-reference.md:177` and `behavior-by-project-state.md:771` each matched D3 and D4); after it, none.
  - Run `node --test tests/docs/`, then `npm test`.
- [ ] **Commit**

```bash
git add docs/skill-reference.md docs/cli-reference.md docs/configuration.md tests/docs/implement-rigor-ladder-docs.test.mjs
git commit -m "docs(implementation): finish the default sweep, document guard-paths, add the default-statement test" -m "Before the sweep, D1-D4 matched 19 lines (21 pattern matches); after it, none.

Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
Plan-task: 7"
```

### Task 8: ADR 0020 revision 9 and this spec's closing correction [specialist: none]

**Depends on:** Task 7
**Charter capability:** Skills → `adev:implement`, the rigor ladder's governance record
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `.context-index/adrs/0020-implement-rigor-ladder.md`
- Modify: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md`

**Tests:** none new; `tests/specs/implement-rigor-ladder-amendments.test.mjs` must pass unchanged.

- [ ] **Implement**
  - ADR 0020, Decision: a `> **Revision 9 (2026-12-06).**` note after the revision-8 note (39). It marks as amended by revision 9, without rewriting them: the title's "With `quick` as the Default"; item 2's "It becomes the **default**"; item 3's "chosen during `/adev:init` for any preset by a typed choice or `--mode lite`; a non-interactive init never writes `lite`" (48); the "standing authorization" consequence's "the file is operator-authored configuration" (84). For each it states the replacement: `lite` is the default `/adev:init` writes for `medium` and `low` on `standard` and `prototype`, including headless; `quick` remains the resolver fallback and `high`'s value; a `lite` policy is now usually written by init's default rather than a typed choice.
  - ADR 0020, Consequences, after the revision-8 section: "### Amendment: revision 9, `lite` as the shipped default and one review at the end of every run (2026-12-06)", naming the spec and recording: the default change and its evidence (the rev-8 EV-5 replay's 64.5% `lite` with the release target met, the review-yield study's 3–6%); the unchanged resolver fallback and why (DEC-1: no unreviewed execution on upgrade without a visible config diff); DEC-4 (a headless init writes the default; the mitigations); BEH-20 (always runs on a full-plan run, reviews against the acceptance criteria, 2-pass cap per Step 3 invocation, the fix commit, `adev implement guard-paths` and its intended over-blocking, the final-review halt as `LOOP_BUDGET_EXHAUSTED` / `final-review`); the superseded clauses; the "standing authorization" mitigations list gains "every run ends with one final review".
  - This spec, the closing correction listed under ## Review Notes → "Spec closing correction", body text only (not `revision`, `status` or other frontmatter; `/adev:implement` Step 5 owns those). Change nothing else.
  - Both files are declared above. Under rev-8 a `lite` grant on this task escalates at the tripwire to `quick` with leg `declared-governance`: tell the operator so when the task starts.
- [ ] **Verify**
  - `node --test tests/specs/implement-rigor-ladder-amendments.test.mjs tests/adrs/`, then `npm test`.
  - `git diff --quiet <run_base> -- .context-index/specs/features/implementation/implement-rigor-ladder.spec.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md` exits 0, with `<run_base>` the commit `check-flags` printed at the start of the run.
- [ ] **Commit**

```bash
git add .context-index/adrs/0020-implement-rigor-ladder.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
git commit -m "docs(implementation): record revision 9 in ADR 0020 and correct the amendment's review notes" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
Plan-task: 8"
```

---

## Quality Gates

After all tasks are complete, `/adev:validate` verifies the full quality gate suite. Results are recorded in the validation report (`.validate.md`), not in this plan. Gates from the project's governance `gates.yaml`:

- `test` / `quality-gate`: `npm test`
- `integration-test`: `npm run test:evals` (no task edits `tests/evals/**`; it must still pass)
- Lint and type check: not configured in `gates.yaml` (commented out); skipped.
- `node scripts/sync-provider-skills.mjs` leaves `providers/` unchanged.
- No line under `docs/` or `skills/` matches D1–D4 (Task 7's test).
- All acceptance criteria from the spec satisfied, including that the base, rev-6, rev-7 and rev-8 specs have no diff since the run started (`git diff --quiet <run_base> -- <the four specs>`).
