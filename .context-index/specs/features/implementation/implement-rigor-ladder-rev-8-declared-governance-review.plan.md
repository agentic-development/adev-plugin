<!-- partial_schema: plan@1 -->

# Implementation Plan: Amendment: Implement Rigor Ladder rev 8, declared governance edits reviewed at the lite tripwire

> **Methodology:** adev
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md (revision 2, amends `implement-rigor-ladder.spec.md` toward revision 8)
> **Review:** PASS_WITH_NOTES (2026-12-06), 0 blockers, 6 warnings
> **Platform:** Node.js (ESM, `.mjs`), zero new dependencies, `node:test`
> **Implementation mode:** agent-default

**Goal:** Make the `lite` tripwire classify a task's *declared* context-index records, its plan file and the plan's routing sidecar by content, so a declared governance edit that is more than bookkeeping escalates to `quick` with the new leg `declared-governance`, exactly as an undeclared one does with `governance-artifact`.

**Architecture:** `liteTripwire` in `lib/implement/review-depth.mjs` stops skipping every declared record: a declared record inside the governance territory (a `.context-index` segment outside the repo-root `tests/`, or the run's plan file or its `.routing.json` sidecar) goes through the unchanged `classifyUndeclaredPath`, and a `governance-artifact` or `special-entry` class adds the tripwire-only leg `declared-governance` (Task 1, spec T28). The territory test becomes one exported predicate so the EV-5 replay applies the identical rule; `tripOutcome` is exported, gains the declared-record rule, and `tripSource` gains a seventh source, `declared-governance`, checked first and filtered out of the six rev-7 checks; `results/distribution.json` is regenerated and ADR 0020 records revision 8 (Task 2, T29). Skill text, docs and provider mirrors follow (Task 3, T30). No YAML or other dependency is added; the classifier's name, signature, rules and result shape are unchanged.

**Charter note:** `.context-index/specs/features/implementation/charter.md` has no Capability Map table (the base, rev-5, rev-6 and rev-7 plans record the same). Every task traces to its Skills entry for `adev:implement` (per-task review of dispatched tasks), as graded by the base spec `implement-rigor-ladder.spec.md` that this amendment targets. Task 3 changes one sentence of `skills/plan/references/steps/step-5-write-the-plan.md`, owned by the planning module; the spec's "Cross-charter note" scopes that change, and the planning charter is not edited.

**Constitution check:** No task adds a dependency, changes the hook protocol, the CLI install path or the plugin registration, or adds a skill to the lifecycle order. No new CLI verb or flag: `resolve-depth` output and the `review_depth_resolved` event keep their shape, and no event schema enumerates leg names. No planned file is in the effective sensitive set (`adev test-policy show`: the built-ins, which include `.context-index/governance/**`, plus `lib/test-strategies/**`, `lib/governance/**`, `lib/lifecycle-events.mjs`, `hooks/**`). No planned file matches a `boundaries.yaml` content rule beyond `no-commonjs` (ESM only) and `no-inline-node-in-skills` (skill text names no inline Node). Task 2 edits ADR 0020 and this amendment spec; ADR/spec updates driven by code changes are autonomous under the constitution. No task needs human approval.

**Governance declarations (rev-7 BEH-19).** Every governance file a task edits is in that task's `**Files:**` block: Task 2 declares `.context-index/adrs/0020-implement-rigor-ladder.md` and this amendment spec. Tasks 1 and 3 edit no `.context-index/` file. Paths under `.context-index/` that a task only reads are named in its Context Packet, not its `**Files:**` block. Under this amendment's own rule Task 2's declared ADR and spec-body edits are not bookkeeping, so once Task 1's code is the resolver in use, a `lite` grant on Task 2 escalates at the tripwire to `quick` with leg `declared-governance`. That is the intended dogfood, not a defect; tell the operator when Task 2 starts.

**Immutability:** `implement-rigor-ladder.spec.md`, `implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md` and `implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md` are immutable amendments and must show no diff since the run started, measured against `run_base` (the rev-6 and rev-7 specs are on this branch but not yet on `main`). No task touches them; ADR 0020's revision-8 section records what this amendment supersedes in them.

**Test-suite note:** `npm test` does not run `tests/evals/**`; those suites run under `npm run test:evals`. Task 2 owns `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` and runs it directly.

---

## File Structure

**Create:** none.

**Modify:**
- `lib/implement/review-depth.mjs`: module header step 5 (lines 30–45); a new exported predicate `isDeclaredGovernancePath(path, planRel)` beside `repoRelative` / `routingSidecarFor` (447–460); the `classifyUndeclaredPath` doc comment (737–767); `liteTripwire` and its doc comment (994–1093); the `resolveImplementReviewDepth` doc comment's `plan` parameter and returns (1163–1167) (Task 1)
- `tests/lib/implement/review-depth-tripwire.test.mjs`: the resolver cases from the spec's Acceptance Criteria (Task 1)
- `tests/cli/implement-resolve-depth.test.mjs`: one case in the `adev implement resolve-depth: the rigor ladder` block, after "final pass escalation reports LITE_TRIPWIRE_ESCALATED in warnings and records source lite-tripwire" (423) (Task 1)
- `tests/evals/implement-rigor-ladder/replay-distribution.mjs`: header comment (28–36), the review-depth import (50), `TRIP_SOURCES` (91–98), `tripSource` (233–249), `tripOutcome` (310–356) (Task 2)
- `tests/evals/implement-rigor-ladder/results/distribution.json`: regenerated (Task 2)
- `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`: the import (12), RI-3's allowed `trip_causes` set (373–374), RI-2's key list (426–428), the seven-key rename (472–479), new `tripOutcome` / `tripSource` cases (Task 2)
- `.context-index/adrs/0020-implement-rigor-ladder.md`: a `> **Revision 8 (<date>).**` pointer after the revision-7 note in Decision (37); an "Amendment: revision 8, declared governance edits reviewed at the tripwire" section under Consequences after the revision-7 one (175–188); the revision-7 "Open:" bullet (187) marked resolved (Task 2)
- `.context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md`: the closing text corrections for RI-1, RI-4, WR-3 and WR-6 (Task 2)
- `skills/implement/graduated-review-depth.md`: the tripwire paragraph (150–185) and the `### \`quick\`` destination list (240–244) (Task 3)
- `skills/implement/references/lite-mode.md:51` (§3) and the echo rule at 55 (Task 3)
- `skills/plan/references/steps/step-5-write-the-plan.md:36`: the "A declared file is settled at implement's provisional pass" sentence (Task 3)
- `docs/concepts.md:118-125`: the tripwire bullets (Task 3)
- `docs/cli-reference.md:773` (`floor_legs`) and `:783` (the `resolve-depth` final-pass paragraph) (Task 3)
- `tests/skills/tripwire-noise-skill-text.test.mjs`: the rev-8 skill-text assertions (Task 3)
- `providers/{codex,opencode}/skills/implement/graduated-review-depth.md`, `providers/{codex,opencode}/skills/implement/references/lite-mode.md`, `providers/{codex,opencode}/skills/plan/references/steps/step-5-write-the-plan.md`: regenerated with `node scripts/sync-provider-skills.mjs`, never hand-edited (Task 3)

**Reference (read, do not modify):**
- `lib/implement/review-depth.mjs:860-992` (`excludeOwnLifecycleLogTouch`, `resolveFloor`: Output Contract K's exclusion runs before the tripwire sees any record, and `touchedRecords` order is the first-seen order the legs follow)
- `tests/lib/implement/classify-undeclared-path.test.mjs` (must pass unchanged; AC "Unchanged elsewhere")
- `tests/lib/implement/review-depth-tripwire.test.mjs:24-100` (`write`, `repo`, `withRepo`, `finalPass`, `outcome`, `STAYS_LITE`, `escalated`, `capped`), `:311-320` (the plan-file case via `plan: { planPath }`), `:406-433` (the spec_amended and charter `—` cases: fixture shapes for bookkeeping edits)
- `tests/cli/implement-resolve-depth.test.mjs` (`makeFixture`, `commitAll`, `dispatchTask`, `run`, `okJson`, `readLog`, `IDS`)
- `tests/helpers.mjs` (`createTempGitRepo`, `cleanupTempDir`, `PLUGIN_ROOT`)
- `.context-index/adrs/0020-implement-rigor-ladder.md:160-188` (the revision-6 and revision-7 sections: the pattern for revision 8)
- `.context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md` (BEH-7 "Unchanged" bullet, BEH-19, DEC-1: the clauses this amendment supersedes)
- `.context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.review.md` (the six warnings, full text)
- `scripts/sync-provider-skills.mjs` (usage only)

---

## Context Packets

Every packet also includes the constitution's Non-Negotiable Principles and Anti-Patterns (ESM only, no provenance or change-narration comments, argv-only subprocesses, no inline Node in skill markdown), the heuristics below, and the spec's "Amendment Rationale". The spec has no `source-manifest`, so primary files come from the File Structure above.

### Task 1 Context
- Spec: "Behavioral Delta: BEH-7" (all bullets: the territory, the leg, "Other declared records", "Undeclared records", "Effect", "Bookkeeping stays `lite` when declared", "Unchanged"); Output Contract (delta) bullets 1–3 (`liteTripwire`, the doc comments, `resolve-depth` output unchanged in shape); Superseded clauses (the rev-6 BEH-7 bullets: declared context-index paths now classified; three tripwire-only legs); Failure Modes (all five rows); Out of Scope; Evaluation → Tests (the `review-depth-tripwire.test.mjs` and `implement-resolve-depth.test.mjs` bullets); AC "Declared governance edit escalates", "Declared bookkeeping stays lite", "Declared advisory stays lite and unlisted", "Plan file", "Both legs", "Outside the territory", "Unchanged elsewhere".
- Source: `lib/implement/review-depth.mjs:15-62` (header), `:440-470` (`isMalformedPath`, `repoRelative`, `routingSidecarFor`), `:730-805` (`classifyUndeclaredPath` and its doc comment, full), `:860-1093` (`excludeOwnLifecycleLogTouch`, `resolveFloor`, `liteTripwire`, full), `:1140-1180` (`resolveImplementReviewDepth` doc comment); `tests/lib/implement/review-depth-tripwire.test.mjs:1-100, 222-322, 395-433`; `tests/cli/implement-resolve-depth.test.mjs` (fixture helpers and 400–470).
- ADR: `.context-index/adrs/0020-implement-rigor-ladder.md` (the revision-6 and revision-7 sections, 160–188: decision and rationale only).
- Review notes: none

### Task 2 Context
- Spec: Evaluation (delta) → "EV-5" (all bullets) and "Tests" (the `replay-distribution.test.mjs` bullets); Output Contract (delta) → "Governance"; Superseded clauses (all bullets: the ADR records them); Decisions of Record (DEC-1, DEC-2); AC "Replay" (all bullets).
- Source: `tests/evals/implement-rigor-ladder/replay-distribution.mjs` (full); `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` (full); `tests/evals/implement-rigor-ladder/results/distribution.json` (keys and `shares`, `trip_rate`, `trip_causes`, `trip_sources`, `head`); `lib/implement/review-depth.mjs` (`isDeclaredGovernancePath` and `classifyUndeclaredPath`, after Task 1).
- ADR: `.context-index/adrs/0020-implement-rigor-ladder.md` (full; 29–40 for the Decision pointers, 160–188 for the amendment-section pattern).
- Review file: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.review.md` (lines 60–85: the six warnings in full).
- Review notes: RI-1, RI-2, RI-3, RI-4, WR-3, WR-6 (see ## Review Notes)

### Task 3 Context
- Spec: Output Contract (delta) → the skill-text bullets (`graduated-review-depth.md`, `lite-mode.md` §3), the `step-5-write-the-plan.md` bullet with its replacement statement and Cross-charter note, the `docs/concepts.md` / `docs/cli-reference.md` bullet, "Provider mirrors are regenerated"; Evaluation → Tests (the skill-text assertion bullet); AC "Text".
- Source: `skills/implement/graduated-review-depth.md:145-215, 236-246`; `skills/implement/references/lite-mode.md:45-60`; `skills/plan/references/steps/step-5-write-the-plan.md:20-40`; `docs/concepts.md:110-126`; `docs/cli-reference.md:760-790`; `tests/skills/tripwire-noise-skill-text.test.mjs` (full); `scripts/sync-provider-skills.mjs` (usage only).
- Review notes: none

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

The first heuristic applies to Task 3's skill-text assertion: it names the four files that must carry `declared-governance` and the one sentence that must be gone from `step-5-write-the-plan.md`, rather than claiming the old wording is absent everywhere (this plan, the spec and its review quote it).

---

## Parallelization

- Group A (sequential): Task 1 → Task 2 → Task 3

One chain. Task 2's replay imports `isDeclaredGovernancePath`, which Task 1 exports, and its ADR section and regenerated figures record the rule Task 1 ships. Task 3 shares no file with Task 2 and could run beside it, but it documents the leg Task 1 ships, so it follows; the chain keeps the spec's T28 → T29 → T30 order.

---

## Task Summary

| # | Title | Complexity | Strategy | Depends On | Files |
|---|-------|-----------|----------|------------|-------|
| 1 | `liteTripwire` classifies declared governance records; leg `declared-governance` (T28) | small | unit | — | 0 create, 1 modify (+2 tests) |
| 2 | EV-5 replay `declared-governance`, regenerated distribution, ADR 0020 revision 8 (T29) | small | unit | Task 1 | 0 create, 2 modify + 2 governance (+1 test) |
| 3 | Skill text, docs, the skill-text test and provider mirrors (T30) | small | unit | Task 1 | 0 create, 5 modify + 6 mirrors regenerated (+1 test) |

---

## Review Notes

> Carried forward from the PASS_WITH_NOTES review (`.context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.review.md`). Each open
> warning is assigned to the first task that touches the spec section it cites.

`adev review-notes show` returned all six warnings with `section: null`; the cited sections below are taken from the `.review.md` findings themselves (lines 65–82), which name them.

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| RI-1 | "is settled at the provisional pass instead of tripping" is credited to rev-7 BEH-19 but lives in rev-7 DEC-1 | superseded-clauses | Task 2 |
| RI-2 | `replay-distribution.test.mjs:426-428` deepEquals the six revision-7 `trip_sources` keys; the seventh key breaks it | evaluation-delta | Task 2 |
| RI-3 | `replay-distribution.test.mjs:373-374` allows only four `trip_causes` legs; a regenerated file with `declared-governance` fails it | evaluation-delta | Task 2 |
| RI-4 | The "no lower than about 63.6%" bound ignores the corpus-rate term over the 113 provisionally-`lite` tasks without history; floor is about 61.9% | evaluation-delta | Task 2 |
| WR-3 | The regeneration of `results/distribution.json` names no command or ref; the 63.6% figure has no named check | evaluation-delta (EV-5) | Task 2 |
| WR-6 | DEC-2 says "the EV-5 tally and retros read" the leg name; no retro step reads `floor_legs` | decisions-of-record (DEC-2) | Task 2 |

Task 1 implements BEH-7 and never touches the Superseded clauses, Evaluation or Decisions sections; Task 2 is the first task that does (the replay, its tests, ADR 0020's revision-8 section and this spec's closing correction), so all six go to Task 2. RI-2 and RI-3 name existing tests the `TRIP_SOURCES` change breaks, so they are on the EV-5 task as the review asks.

**How each is settled** (binding on Task 2):

- **RI-1.** ADR 0020's revision-8 section attributes the superseded rationale to rev-7 DEC-1 ("declare them … settled at the provisional pass instead of tripping"), not BEH-19; BEH-19 stays the requirement to declare. In this spec's closing correction, the first Superseded-clauses bullet reads "Rev-7 DEC-1's rationale that a declared file 'is settled at the provisional pass instead of tripping' holds for sensitive paths only…" and is merged with the following DEC-1 bullet into one bullet, so DEC-1 is named once.
- **RI-2.** In "an added own log and a plan-file edit reach the classifier and trip; a modified own log does not", the `Object.keys(result.trip_sources)` list gains `'declared-governance'` as its last key. The fixture's tasks declare only `src/*.mjs`, so its two offending entries and their attributions are unchanged.
- **RI-3.** In "the committed results/distribution.json has a numeric advisory tally and trip causes by leg", the allowed `legs` set gains `'declared-governance'`. The other assertions (integer `advisory`, no `scope-mismatch`, `target.met`) stay.
- **RI-4.** The release target is the only gate: `lite` ≥ 45% and `full` ≤ 20%, enforced by the script's `EV5_TARGET_MISSED` exit and the seven-key test's `shares` assertion. The expected drop is informational: the declaring tasks with history move one-hot, and the raised matched trip rate also reaches the 113 provisionally-`lite` tasks without history through the corpus rate, so `lite` can fall from 69.6% to about 61.9% (about 7.7 points), not 63.6%. The ADR section states the measured figure next to that informational bound. The spec's closing correction rewrites the "Expected:" sentence the same way.
- **WR-3.** The regeneration command is `node tests/evals/implement-rigor-ladder/replay-distribution.mjs --ref HEAD`, run from the repository root with Task 1 committed (so `HEAD` is Task 1's commit) and Task 2's replay change in the working tree; it writes `results/distribution.json` and must exit 0. The regenerated file's `head` field records the sha replayed, and the ADR section quotes it. The informational bound (RI-4) is not checked; 45% / 20% is. The spec's closing correction names the command in the EV-5 bullet "`results/distribution.json` is regenerated".
- **WR-6.** The leg's readers are named and "retros" is dropped: the EV-5 replay's `trip_sources["declared-governance"]` tally (computed from git history by `tripSource`), quoted by ADR 0020's revision-8 section, and the `floor_legs` of each final-pass `review_depth_resolved` event and the `LITE_TRIPWIRE_ESCALATED` warning, which the operator sees at the tripwire. No retro step reads `floor_legs` today; adding one is out of scope. The ADR section and the spec's closing correction to DEC-2 say this.

---

## Task Structure

Every commit carries the trailers `Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md` and `Plan-task: <n>`. Work stays on the current branch `feat/implementation/content-aware-tripwire`. A task that edits `skills/**` regenerates the provider mirrors with `node scripts/sync-provider-skills.mjs` in the same commit, so the mirror-sync test stays green. No task bumps a version in `package.json` or any plugin manifest. Stage by explicit path only.

### Task 1: `liteTripwire` classifies declared governance records; leg `declared-governance` [specialist: none]

**Charter capability:** Skills → `adev:implement`, per-task review graded by the rigor ladder (the `lite` tripwire)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/implement/review-depth.mjs`
- Test: `tests/lib/implement/review-depth-tripwire.test.mjs`
- Test: `tests/cli/implement-resolve-depth.test.mjs`

**Tests:** extend `tests/lib/implement/review-depth-tripwire.test.mjs`, `tests/cli/implement-resolve-depth.test.mjs`

- [ ] **Implement** (`lib/implement/review-depth.mjs`)
  - **The territory predicate.** Add `export function isDeclaredGovernancePath(path, planRel)` beside `repoRelative` / `routingSidecarFor`: `true` when `path` has a `/`-separated segment that lowercases to `.context-index` and `path` does not start with `tests/`, or when `planRel` is non-null and `path` is `planRel` or `routingSidecarFor(planRel)`. `planRel` is repo-relative (the tripwire passes `repoRelative(planPath, projectRoot)`; the replay already holds repo-relative plan paths). One predicate serves both callers, so the live tripwire and the EV-5 replay cannot drift apart. Its doc comment states the constraint: it decides only which declared records reach the classifier; it does not classify.
  - **`liteTripwire`.** Replace `if (declared.has(record.path)) continue;` with: a declared record outside the territory is skipped as before; a declared record inside it is passed to `classifyUndeclaredPath(record, classifyCtx)` with the existing `classifyCtx` (do not build a separate empty-declared context for this branch; the declared set only feeds the mirror rule, which a territory path never reaches), and a `governance-artifact` or `special-entry` class adds `declared-governance` to `tripwireLegs` (once, first-seen); any other declared class (`exempt`, `advisory`) adds nothing and is never counted in `advisoryCount` nor pushed to `listable`. Undeclared records keep their exact current path. Legs stay in first-seen order over `floor.touchedRecords` in one loop, so a declared ADR listed before an undeclared one yields `["declared-governance", "governance-artifact"]`. Nothing else changes: the stays-`lite` branch, `depth = floor.floor_applied ? floor.depth : 'quick'`, `legs = [...floor.floor_legs, ...tripwireLegs]`, `source: 'lite-tripwire'`, `escalated_from: 'lite'`, `floor_cap: floor.floor_cap`, and the `LITE_TRIPWIRE_ESCALATED` warning's `legs`. `declared-governance` never reaches `resolveFloor` or `LITE_CAP_LEGS`.
  - **Comments.** Module header step 5: every touched path outside the declared set, and every declared one in the territory (a context-index path, the run's plan file or its sidecar), is classified; the escalating classes give leg `governance-artifact` / `special-entry` when undeclared and `declared-governance` when declared, `quick`, never `full`. `liteTripwire` doc step 2: the same, and that a declared record is never counted or listed. `classifyUndeclaredPath` doc: keep its rules; add that the tripwire also calls it on declared records in the territory, where the escalating classes map to `declared-governance`. `resolveImplementReviewDepth` doc: the `plan` parameter now reads "escalates as `governance-artifact` when undeclared, or `declared-governance` when declared and changed beyond bookkeeping". No provenance or spec-clause-only citation comments.
- [ ] **Verify**
  - `review-depth-tripwire.test.mjs`, with the existing `withRepo` / `finalPass` / `outcome` / `escalated` / `capped` helpers, passing `task.declared_files` and `targetPaths` per case (the `finalPass` overrides take both):
    - declared `.context-index/adrs/0001-x.md` with a body change → `escalated("quick", ["declared-governance"])` (`floor_cap: null`, `source: lite-tripwire`, `escalated_from: lite`); the same for a declared, modified `.context-index/manifest.yaml`, and for the declared implemented spec (`SPEC_PATH`) whose body changes;
    - declared implemented spec moving only `status: review-passed` → `implemented` with `updated` → `STAYS_LITE`, no `undeclared_count`; declared sibling `charter.md` whose only change is a `Status` cell `—` → `implementing` → `STAYS_LITE`, no `undeclared_count` (reuse the 406–433 fixture shapes);
    - declared, added `.context-index/research/note.md` → `STAYS_LITE`, no `undeclared_count`, no `LITE_UNDECLARED_PATHS`;
    - declared `plans/run.plan.md` modified, with `plan: { planPath: "plans/run.plan.md" }` → `escalated("quick", ["declared-governance"])`;
    - declared `.context-index/adrs/0001-a.md` and undeclared `.context-index/adrs/0002-b.md`, both modified → `escalated("quick", ["declared-governance", "governance-artifact"])` (assert the order the touched records list them; read it from `computeTouchedFiles` if the fixture's path order differs);
    - the same plus a declared, modified `lib/auth/x.mjs` → `capped(["sensitive-path", "declared-governance", "governance-artifact"])`: `floor_cap: "quick"`, `sensitive-path` first;
    - declared, modified `lib/x.mjs` and declared `tests/fixtures/.context-index/specs/x.spec.md` → `STAYS_LITE`;
    - `provisionalDepth: "quick"` with a declared, modified ADR → resolves exactly as it does today (no `declared-governance`, no `lite-tripwire`);
    - unit cases for `isDeclaredGovernancePath`: `.context-index/x`, `a/.Context-Index/y`, the plan and its `.routing.json` → `true`; `tests/.context-index/x`, `lib/x.mjs`, any path with `planRel` null that is not under a context index → `false`.
  - `implement-resolve-depth.test.mjs`, in the `adev implement resolve-depth: the rigor ladder` block after the case at 423: `makeFixture(t, { declared: ".context-index/adrs/0001-x.md" })` (or the fixture's declared-list form if it takes several), write the ADR and `commitAll`, `dispatchTask(dir, head, ["--lite"])`, edit the ADR body, run `--pass final --run-base <head> --base-sha <snap> --lite`. Assert `depth` `quick`, `source` `lite-tripwire`, `floor_legs` `["declared-governance"]`, exactly one `LITE_TRIPWIRE_ESCALATED` whose `legs` includes `declared-governance`, and the one final-pass `review_depth_resolved` event in `readLog(dir)` with `floor_legs` `["declared-governance"]`.
  - `tests/lib/implement/classify-undeclared-path.test.mjs` and every existing tripwire and provisional-pass case pass unchanged (AC "Unchanged elsewhere").
  - Run `node --test tests/lib/implement/review-depth-tripwire.test.mjs tests/lib/implement/classify-undeclared-path.test.mjs tests/cli/implement-resolve-depth.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add lib/implement/review-depth.mjs tests/lib/implement/review-depth-tripwire.test.mjs tests/cli/implement-resolve-depth.test.mjs
git commit -m "feat(implementation): review declared governance edits at the lite tripwire" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md
Plan-task: 1"
```

### Task 2: EV-5 replay `declared-governance`, regenerated distribution, ADR 0020 revision 8 [specialist: none]

**Depends on:** Task 1
**Charter capability:** Skills → `adev:implement`, per-task review graded by the rigor ladder (EV-5 release evidence and its governance record)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/replay-distribution.mjs`
- Modify: `tests/evals/implement-rigor-ladder/results/distribution.json`
- Modify: `.context-index/adrs/0020-implement-rigor-ladder.md`
- Modify: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md`
- Test: `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`

**Tests:** extend `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`

- [ ] **Implement — the replay** (`replay-distribution.mjs`)
  - Import `isDeclaredGovernancePath` from `lib/implement/review-depth.mjs`.
  - `tripOutcome` becomes `export function tripOutcome(...)` (signature unchanged; the `runReplay` call site is unchanged). In its classification loop, a declared record outside the territory (`!isDeclaredGovernancePath(r.path, planPath)`) is skipped as before; a declared record inside it is classified with the same `classifierContext`, and a `governance-artifact` or `special-entry` class pushes `{ path, cause: 'declared-governance', status }` to `offending` and adds the leg `declared-governance` once; any other declared class adds nothing (not advisory). Undeclared handling is unchanged.
  - `tripSource`: return `null` for no offending entries; return `'declared-governance'` when every offending entry has cause `declared-governance`; otherwise run the six rev-7 checks, in their existing order, over only the entries whose cause is not `declared-governance`.
  - `TRIP_SOURCES` gains `'declared-governance'` last. Extend the header comment's `trip_sources` paragraph: the seventh source counts tasks whose only offending edits were declared, and its reader is ADR 0020's revision-8 section.
  - Regenerate (WR-3): with Task 1 committed, run `node tests/evals/implement-rigor-ladder/replay-distribution.mjs --ref HEAD` from the repository root. It must exit 0 (`lite` ≥ 45%, `full` ≤ 20%); an `EV5_TARGET_MISSED` exit stops the task and is reported, never worked around. Record `head`, `shares`, `trip_rate`, `trip_causes` and `trip_sources` from the written file for the ADR.
- [ ] **Implement — the tests** (`replay-distribution.test.mjs`)
  - Import `tripOutcome`.
  - `tripOutcome` on a temp git repo (`createTempGitRepo`): commit an ADR and a charter, then a second commit that changes the ADR's body and only the charter's `Status` cell (`—` → `implementing`). Build the records by hand (`path`, `status: 'M'`, `mode`/`src_mode` `100644`, `dst_sha` from `git rev-parse HEAD:<path>`, `base` from `git rev-parse HEAD~1`), with `governance: { boundaryCheck: () => false }`, `sensitive: []`, `isBookkeeping: () => false`, `liteCap: true`, `specPath` the demo spec in the charter's directory, `planPath` the demo plan. Declared ADR → `outcome: 'quick'`, `legs: ['declared-governance']`, `offending` `[{ path, cause: 'declared-governance', status: 'M' }]`; declared charter status-only → `outcome: 'lite'`, no offending, no advisory.
  - `tripSource`: offending only declared ADR entries (`trippedTask(['.context-index/adrs/0001-x.md', 'declared-governance'])`) → `'declared-governance'`, not `'governance-config'`; a `declared-governance` entry with an undeclared `.context-index/manifest.yaml` `governance-artifact` entry → `'governance-config'`.
  - RI-2: the key list at 426–428 gains `'declared-governance'` last. RI-3: the allowed `trip_causes` set at 373 gains `'declared-governance'`.
  - Rename "the committed results/distribution.json has trip_sources with the six keys" to "… with the seven keys"; its key list gains `'declared-governance'` last; its `shares` release-target assertion stays as is.
  - Check the other end-to-end fixtures (226, 268, 309–352): if any task declares a context-index path it changes beyond bookkeeping, its expected outcome now trips; update only such expectations and say which in the commit body. None is expected (they declare `src/` paths).
- [ ] **Implement — governance**
  - ADR 0020: a `> **Revision 8 (<date>).**` pointer after the revision-7 note in Decision: a declared governance edit that is more than bookkeeping escalates a `lite` task at the tripwire with leg `declared-governance`. Under Consequences after the revision-7 section, "### Amendment: revision 8, declared governance edits reviewed at the tripwire (<date>)", naming the spec and recording: the rule (territory, classifier reuse, the leg, `quick` never `full`, first-seen order, declared records never counted or listed); why fix 1 (deny `lite` provisionally) was rejected (DEC-1: 40 of 503 provisionally-`lite` tasks declare a context-index path, most for bookkeeping, and denying would penalise the declaration rev-7 BEH-19 asks for); DEC-2 and the leg's readers per WR-6; the superseded clauses, with the provisional-pass rationale attributed to rev-7 DEC-1 (RI-1); the measured EV-5 figures from the regenerated file (head sha, shares, trip rate, `trip_causes`, all seven `trip_sources`), beside the informational bound of about 61.9% and the 45% / 20% gate (RI-4, WR-3). Append to the revision-7 "Open: a declared governance edit does not raise depth" bullet: "Resolved by revision 8 (below)."
  - This spec, the closing correction to match the review notes (body text only; not `revision`, not `status`, which `/adev:implement` Step 5 owns): RI-1 (Superseded clauses: cite rev-7 DEC-1 and merge the two bullets), RI-4 and WR-3 (EV-5: name the regeneration command; the expected bound becomes about 61.9% with the corpus-rate term and is stated as informational, the release target being the gate), WR-6 (DEC-2: name the readers, drop "retros"). Change nothing else.
  - Both edits are declared above. Once Task 1's resolver is the one in use, a `lite` grant on this task escalates at the tripwire to `quick` with leg `declared-governance`: tell the operator so when the task starts.
- [ ] **Verify**
  - Run `node --test tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`, then `npm run test:evals`, then `npm test`.
  - `git diff --quiet <run_base> -- .context-index/specs/features/implementation/implement-rigor-ladder.spec.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md` exits 0, with `<run_base>` the commit `check-flags` printed at the start of the run.
- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/replay-distribution.mjs tests/evals/implement-rigor-ladder/results/distribution.json tests/evals/implement-rigor-ladder/replay-distribution.test.mjs .context-index/adrs/0020-implement-rigor-ladder.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md
git commit -m "test(implementation): replay declared governance trips and record revision 8 in ADR 0020" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md
Plan-task: 2"
```

### Task 3: Skill text, docs, the skill-text test and provider mirrors [specialist: none]

**Depends on:** Task 1
**Charter capability:** Skills → `adev:implement`, per-task review graded by the rigor ladder (operator- and agent-facing text)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `skills/implement/graduated-review-depth.md`
- Modify: `skills/implement/references/lite-mode.md`
- Modify: `skills/plan/references/steps/step-5-write-the-plan.md`
- Modify: `docs/concepts.md`
- Modify: `docs/cli-reference.md`
- Test: `tests/skills/tripwire-noise-skill-text.test.mjs`

Provider mirrors under `providers/{codex,opencode}/skills/` for the three skill files are regenerated by the sync script, never hand-edited; an exact regeneration of a declared canonical file is exempt at the tripwire.

**Tests:** extend `tests/skills/tripwire-noise-skill-text.test.mjs`

- [ ] **Implement**
  - `skills/implement/graduated-review-depth.md`: in the tripwire paragraph, after the undeclared classification rules, add that a declared path in the same territory (a context-index path, the run's plan file or its sidecar) is classified by the same rules, and an escalating class gives leg `declared-governance`; declaring a governance file does not exempt its edit, only bookkeeping does; "The two new legs" becomes the three tripwire-only legs (`governance-artifact`, `special-entry`, `declared-governance`). In `### \`quick\``, the destination list gains `declared-governance`. In the warning-visibility paragraph, "a `governance-artifact` or `special-entry` escalation" names `declared-governance` too.
  - `skills/implement/references/lite-mode.md` §3 (line 51): the same statement in one or two sentences, and the line-55 echo rule names `declared-governance` beside the other two legs.
  - `skills/plan/references/steps/step-5-write-the-plan.md:36`: replace "A declared file is settled at implement's provisional pass, while an undeclared one surfaces only when the `lite` tripwire escalates the finished task." with the spec's statement: declaring a sensitive path settles the task's depth at the provisional pass; a declared governance file is still reviewed when a `lite` task changes more than its bookkeeping; declaring it keeps the plan's file list honest and the leg name shows the plan expected it. Change nothing else in that file.
  - `docs/concepts.md` tripwire bullets (118–125): add a bullet after the special-entry one: a **declared governance edit** (a declared context-index file, the plan file or its sidecar) changed beyond allowed bookkeeping escalates to `quick` (leg `declared-governance`); declaring it does not exempt it; declared bookkeeping and declared advisories stay `lite` and are not listed.
  - `docs/cli-reference.md`: the `floor_legs` line (773) names `declared-governance` with the other tripwire legs; the final-pass paragraph (783) adds the declared-record rule in one sentence.
  - Run `node scripts/sync-provider-skills.mjs` and stage the regenerated mirrors it changes (`git status --porcelain providers` lists them; expect the codex and opencode copies of the three skill files).
- [ ] **Verify**
  - `tests/skills/tripwire-noise-skill-text.test.mjs`: a test that `skills/implement/graduated-review-depth.md`, `skills/implement/references/lite-mode.md`, `docs/concepts.md` and `docs/cli-reference.md` each contain `declared-governance`, and that `skills/plan/references/steps/step-5-write-the-plan.md` does not contain "A declared file is settled at implement's provisional pass".
  - Run `node --test tests/skills/tripwire-noise-skill-text.test.mjs tests/docs/reference-section.test.mjs`, re-run `node scripts/sync-provider-skills.mjs` and confirm `git status --porcelain providers` is empty after staging, then `npm test`.
- [ ] **Commit**

```bash
git add skills/implement/graduated-review-depth.md skills/implement/references/lite-mode.md skills/plan/references/steps/step-5-write-the-plan.md docs/concepts.md docs/cli-reference.md tests/skills/tripwire-noise-skill-text.test.mjs <each regenerated mirror path from git status --porcelain providers>
git commit -m "docs(implementation): state that declared governance edits are reviewed at the tripwire" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md
Plan-task: 3"
```

---

## Quality Gates

After all tasks are complete, `/adev:validate` verifies the full quality gate suite. Results are recorded in the validation report (`.validate.md`), not in this plan. Gates from `.context-index/governance/gates.yaml`:

- `test` / `quality-gate`: `npm test`
- `integration-test`: `npm run test:evals` (covers the EV-5 replay suite Task 2 changes)
- Lint and type check: not configured in `gates.yaml` (commented out); skipped.
- `node scripts/sync-provider-skills.mjs` leaves `providers/` unchanged.
- `node tests/evals/implement-rigor-ladder/replay-distribution.mjs --ref HEAD --out <tmp file>` exits 0 (release target met).
- All acceptance criteria from the spec satisfied, including that the base, rev-6 and rev-7 specs have no diff since the run started (`git diff --quiet <run_base> -- <the three specs>`).
