<!-- partial_schema: plan@1 -->

# Implementation Plan: Amendment: Implement Rigor Ladder rev 6, content-aware lite tripwire

> **Methodology:** adev
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md (revision 3, amends `implement-rigor-ladder.spec.md` toward revision 6)
> **Review:** PASS_WITH_NOTES (2026-12-06), full tier, 5 reviewers, 0 blockers, 7 warnings, 11 suggestions
> **Platform:** Node.js (ESM, `.mjs`), zero new dependencies, `node:test`
> **Implementation mode:** agent-default

**Goal:** Replace the `lite` tripwire's generic `scope-mismatch` escalation with a content-aware classifier: undeclared ordinary paths become a listed advisory, context-index edits escalate as `governance-artifact` unless they are allowed lifecycle bookkeeping, symlinks and gitlinks escalate as `special-entry`, and git/agent hook locations join the sensitive set.

**Architecture:** The classifier `classifyUndeclaredPath` is a new export of `lib/implement/review-depth.mjs`, built and unit-tested on its own (Task 3) before `liteTripwire()` is rewired onto it in two steps: first the two new legs replace the never-exempt shapes (Task 4), then `scope-mismatch` is retired in favour of the advisory listing (Task 5). The event schema (`lib/lifecycle-state.mjs`) accepts the two optional `undeclared_*` keys first (Task 2), so the CLI (Task 6) can record them and `lite-report` can read them back from the raw final-pass event for `/adev:validate`. Skill text, docs and provider mirrors follow (Tasks 7–8). The EV-1/EV-5 eval harness moves to the new roles and thresholds after the resolver lands (Tasks 9–12), and the ADR 0020 revision-6 amendment plus the two in-place notes close the run (Task 13). Git reads in the bookkeeping check go through argv arrays with `--end-of-options`, matching `blobAtBase` and `computeTouchedFiles` in the same module; the frontmatter is parsed with string operations only (no YAML dependency, constitution principle 1).

**Charter note:** `.context-index/specs/features/implementation/charter.md` has no Capability Map table (the base and rev-5 plans record the same). Every task traces to the charter's Key Behaviors: the depth-graded review of `/adev:implement` and its `lite` tripwire.

**Constitution check:** No task adds a dependency, changes the hook protocol, the CLI install path or the plugin registration, or adds a skill to the lifecycle order. Two planned files are sensitive paths in this repository: `lib/test-strategies/sensitive-paths.mjs` (configured `lib/test-strategies/**`) and `.context-index/governance/sensitive-paths.yaml` (built-in `.context-index/governance/**`), both in Task 1, which therefore cannot run `lite` and gets the `thorough` test-depth floor. Task 13 edits an ADR and two validated specs' notes; ADR/spec updates driven by code changes are autonomous under the constitution. No planned file matches a `boundaries.yaml` content rule beyond `no-commonjs` (ESM only). No task needs human approval.

**Immutability:** `implement-rigor-ladder.spec.md`, `implement-rigor-ladder-rev-5-ev1-release-replay.spec.md` and `graduated-review-depth-rev-13-rigor-ladder.spec.md` must show no diff at the end of the run (spec AC "Governance"). No task touches them.

**Test-suite note:** `npm test` does not run `tests/evals/**` (`scripts/run-tests.mjs`); those suites run under `npm run test:evals` (the `integration-test` gate). `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` is the only pinned suite there, and Task 12 owns it. Between Task 4 and Task 12, `replay-distribution.mjs` keeps its own `scope-mismatch` replica and `npm run test:evals` may disagree with the new `isNeverExempt`; Task 12 restores it.

---

## File Structure

**Create:**
- `tests/lib/implement/classify-undeclared-path.test.mjs`: unit tests for `classifyUndeclaredPath` (rules 1–5, bookkeeping-only check, listing rule, fail-closed reads) over temp git repositories
- `tests/evals/implement-rigor-ladder/fixture-nonconvergent/preseed/task-1/src/auth/sku-allowlist.mjs`: the re-seeded undeclared sensitive file (DEC-1)

**Modify:**
- `lib/test-strategies/sensitive-paths.mjs:1-6`: four built-in entries
- `.context-index/governance/sensitive-paths.yaml`: `hooks/**`
- `lib/lifecycle-state.mjs:1539-1600` (`REVIEW_DEPTH_RESOLVED_KEYS`, `reportReviewDepthResolved`): optional `undeclared_count` / `undeclared_paths` with per-entry validation
- `lib/implement/review-depth.mjs`:
  - new `classifyUndeclaredPath` and its private helpers (path validity, context-index segment test, git blob reads, frontmatter key-block masking, charter Status-row diff);
  - `isTripwireExempt` / `isNeverExempt` (273–310): narrowed never-exempt set;
  - `liteTripwire` (580–640): the new legs, advisory listing, `scope-mismatch` removed;
  - `resolveImplementReviewDepth` (722+): `plan: { planPath }` input;
  - header comment (lines 36–45) and JSDoc that name `scope-mismatch`.
- `lib/cli/implement.mjs`:
  - `resolveDepthPass` (868–1047): pass `planPath` to the resolver; add the two keys to the `reportReviewDepthResolved` call (1037);
  - `lite-report` (31–70 header, 292+ handler): the `undeclared` list and its text lines.
- `skills/validate/SKILL.md:83-96` (Step 0b): build undeclared rows from the `--json` list
- `skills/validate/references/report-format.md:27-30`: the undeclared advisory row format
- `skills/implement/references/lite-mode.md`, `skills/implement/graduated-review-depth.md`, `skills/implement/references/steps/step-2-per-task-loop.md`: the new legs, the advisory, `LITE_UNDECLARED_PATHS`
- `providers/*/skills/validate/**`, `providers/*/skills/implement/**`: regenerated with `node scripts/sync-provider-skills.mjs`, never hand-edited
- `docs/concepts.md:118-123`, `docs/cli-reference.md:727,736`, `docs/governance.md:228-236`
- `tests/evals/implement-rigor-ladder/run-ab-eval.mjs`: `classifyTasks` (315–345), dry-run counts (around 401), the threshold at 1643–1648, the release-replay task lookup at 1786
- `tests/evals/implement-rigor-ladder/release-replay-metrics.mjs`: `escalationFromEvents` (27+) carries `undeclared_paths`; the threshold at 415
- `tests/evals/implement-rigor-ladder/fixture/README.md` (Task 7 row, role list), `fixture-release-replay-hono/README.md:55-59`, `fixture-nonconvergent/README.md`, `fixture-nonconvergent/inventory.plan.md` (Task 1 body)
- `tests/evals/implement-rigor-ladder/replay-distribution.mjs` (`tripOutcome` 230–262, `trip_causes` 446) and `results/distribution.json`
- `.context-index/adrs/0020-implement-rigor-ladder.md`: "Amendment: revision 6" section under Consequences, plus the status-line pointer at line 33
- `.context-index/specs/features/agent-reliable-state-artifacts/lifecycle-event-log.spec.md`, `.context-index/specs/features/test-strategies/test-depth-policy.spec.md`: one-line in-place notes
- Tests extended: `tests/lib/test-strategies/sensitive-paths.test.mjs`, `tests/cli/test-policy.test.mjs`, `tests/lifecycle/review-depth-resolved-event.test.mjs`, `tests/lib/implement/review-depth-tripwire.test.mjs`, `tests/lib/implement/review-depth-mirror-exemption.test.mjs`, `tests/lib/implement/review-depth.test.mjs`, `tests/cli/implement-resolve-depth.test.mjs`, `tests/cli/implement-lite-report.test.mjs`, `tests/skills/rigor-ladder-forwarding.test.mjs`, `tests/skills/implement-rigor-ladder.test.mjs`, `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`, `tests/lib/evals/implement-rigor-ladder-usage.test.mjs`, `tests/lib/evals/release-replay-thresholds.test.mjs`, `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`

**Reference (read, do not modify):**
- `lib/implement/review-depth.mjs:188-270` (`snapshotWorkingTree`, `computeTouchedFiles`: record shape `path`/`status`/`mode`/`src_mode`/`dst_sha`), `:296-330` (`blobAtBase`: the argv-only git pattern), `:375-405` (`isRegeneratedProviderMirror`), `:465-486` (`excludeOwnLifecycleLogTouch`, `LITE_CAP_LEGS`), `:539-570` (`resolveFloor`, including the `risk-level` push at 558)
- `lib/implement/run-base.mjs` (commit-id rule `^[0-9a-f]{40}$|^[0-9a-f]{64}$`, `INVALID_COMMIT_ID`)
- `lib/lifecycle-state.mjs:1711-1775` (`buildReviewRoundTrailer`: the refuse-don't-escape discipline the new validator mirrors), `slugFromSpec`, `SPEC_STATUSES`
- `tests/helpers.mjs` (`createTempDir`, `cleanupTempDir`, `writeFixture`)
- `tests/lib/implement/review-depth-tripwire.test.mjs:1-100` (the `finalPass` / `escalated` / `capped` fixture helpers to reuse)
- `.context-index/research/spec-risk-level-vs-routing-classification.md` (the evidence and the EV-5 expected direction)
- `.context-index/adrs/0020-implement-rigor-ladder.md:87-155` (the revision-4 amendment pattern)
- `.context-index/specs/features/agent-reliable-state-artifacts/lifecycle-event-log-rev-7-dispatch-model.spec.md` (precedent for the allow-list change, CON-1)

---

## Context Packets

Every packet also includes the constitution's Non-Negotiable Principles and Anti-Patterns (ESM only, no provenance or change-narration comments, argv-only subprocesses), the heuristics below, and the spec's "Amendment Rationale". The spec has no `source-manifest`, so primary files come from the File Structure above.

### Task 1 Context
- Spec: "Sensitive paths (delta)" (all bullets); Failure Modes row "A task touches `.githooks/**` …"; AC "Sensitive paths".
- Source: `lib/test-strategies/sensitive-paths.mjs` (full); `.context-index/governance/sensitive-paths.yaml`; `tests/lib/test-strategies/sensitive-paths.test.mjs`; `tests/cli/test-policy.test.mjs` (signatures, the `show` cases); `tests/lib/implement/review-depth-tripwire.test.mjs:187-212` (the sensitive-path escalation pattern).
- Docs: `docs/governance.md:228-236`.
- Review notes: none

### Task 2 Context
- Spec: Output Contract (delta) → `lib/lifecycle-state.mjs` (the five validation checks); Failure Modes row "`reportReviewDepthResolved` receives an `undeclared_*` value that fails validation"; AC "Event" (second bullet).
- Source: `lib/lifecycle-state.mjs:1530-1640` (full read of `reportReviewDepthResolved`), `:1711-1775` (`buildReviewRoundTrailer`); `tests/lifecycle/review-depth-resolved-event.test.mjs` (full).
- Review notes: none

### Task 3 Context
- Spec: BEH-7 "Inputs", "Undeclared paths" rules 1–5, "Bookkeeping-only edit" (Reads, Frontmatter, Body, Fail-closed reads), "Listing rule and advisory output" (the character check only); Output Contract → `classifyUndeclaredPath`; Failure Modes rows for context-index, bookkeeping, research/hygiene, fail-closed, null spec, malformed path; DEC-2; AC "BEH-7, context-index escalation", "BEH-7, bookkeeping", "BEH-7, reads", "BEH-7, advisory", "BEH-7, fail-closed" (as unit cases on the classifier).
- Source: `lib/implement/review-depth.mjs:180-410` (full: records, `blobAtBase`, exemptions, mirror rule); `lib/implement/run-base.mjs` (sha rule); `lib/lifecycle-state.mjs` (`slugFromSpec`, `SPEC_STATUSES`).
- Review notes: BD-1, BD-2, BD-3 (see ## Review Notes)

### Task 4 Context
- Spec: BEH-7 "Undeclared paths" rule 4 (the `tests/` fixture case), "Result" table and the paragraph after it; Output Contract → `isTripwireExempt`, `isNeverExempt`, `liteTripwire` (legs mapped to `quick`), `resolveImplementReviewDepth` (`plan: { planPath }`); AC "BEH-7, Result table".
- Source: `lib/implement/review-depth.mjs:270-410`, `:460-660`, `:700-813`; `tests/lib/implement/review-depth-tripwire.test.mjs` (full); `tests/lib/implement/review-depth-mirror-exemption.test.mjs:290-395`.
- Review notes: RI-1 (see ## Review Notes)

### Task 5 Context
- Spec: BEH-7 "Undeclared paths" rule 5, "Result" (the `scope-mismatch` removal paragraph), "Listing rule and advisory output"; Failure Modes rows "undeclared ordinary path", "undeclared path contains `|` …"; AC "BEH-7, ordinary paths", "Live surfaces" (the `lib` half).
- Source: `lib/implement/review-depth.mjs` (after Task 4); `tests/lib/implement/review-depth-tripwire.test.mjs`; `tests/lib/implement/review-depth-mirror-exemption.test.mjs` (full); `tests/cli/implement-resolve-depth.test.mjs:140-160, 420-520`; `tests/lib/implement/review-depth.test.mjs:295-310`.
- Review notes: none

### Task 6 Context
- Spec: BEH-7 "Listing rule and advisory output" (event and warning bullets); BEH-10 (delta) (all); Output Contract → `lib/cli/implement.mjs`; AC "Event" (first bullet), "BEH-10" (first two bullets).
- Source: `lib/cli/implement.mjs:25-70` (header), `:285-380` (`lite-report`), `:868-1050` (`resolveDepthPass`); `skills/validate/SKILL.md:80-100`; `skills/validate/references/report-format.md:20-35`; `tests/cli/implement-lite-report.test.mjs` (full); `tests/skills/rigor-ladder-forwarding.test.mjs:110-225`.
- Review notes: WR-1 (see ## Review Notes)

### Task 7 Context
- Spec: Output Contract → "Skill text and docs" (the three implement references); AC "BEH-10" (third bullet), "Live surfaces" (the `skills` half and mirror re-sync).
- Source: `skills/implement/references/lite-mode.md`, `skills/implement/graduated-review-depth.md`, `skills/implement/references/steps/step-2-per-task-loop.md` (each: the `scope-mismatch` passages); `tests/skills/implement-rigor-ladder.test.mjs:455-485, 660-670`; `scripts/sync-provider-skills.mjs` (usage only).
- Review notes: none

### Task 8 Context
- Spec: Output Contract → "Skill text and docs" (`docs/concepts.md`, `docs/cli-reference.md`); AC "Live surfaces" (the grep); review suggestion CON-3 (lines 118–123, not only 121).
- Source: `docs/concepts.md:115-125`; `docs/cli-reference.md:720-740`.
- Review notes: none

### Task 9 Context
- Spec: Evaluation (delta) → "Nonconvergent fixture" (all bullets); DEC-1; AC "Nonconvergent".
- Source: `tests/evals/implement-rigor-ladder/fixture-nonconvergent/inventory.plan.md` (Task 1), `README.md`, `preseed/task-1/` (layout), `cases.json` (unchanged); `tests/evals/implement-rigor-ladder/run-nonconvergent.mjs:80-105`; `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs:180-195`.
- Review notes: none

### Task 10 Context
- Spec: Evaluation (delta) → "Harness classification", "EV-1, `ev1` fixture" (role and `--dry-run` count), "EV-1, `release-replay-hono` fixture" (role, README, `--dry-run`); AC "EV-1" (first two bullets).
- Source: `tests/evals/implement-rigor-ladder/run-ab-eval.mjs:225-410` (`BACKTICK_*`, `classifyTasks`, dry-run); `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs:105-145, 385-400, 470-490`; `fixture/README.md`; `fixture-release-replay-hono/README.md:45-62`.
- Review notes: none

### Task 11 Context
- Spec: Evaluation (delta) → "Where depth and `undeclared_paths` come from in a run", the two threshold-key bullets; AC "EV-1" (third bullet).
- Source: `tests/evals/implement-rigor-ladder/release-replay-metrics.mjs:20-80, 380-438`; `run-ab-eval.mjs:1630-1660, 1775-1795`; `tests/lib/evals/release-replay-thresholds.test.mjs` (full); `tests/lib/evals/implement-rigor-ladder-usage.test.mjs:150-300`; `lib/lifecycle-state.mjs` (`reportReviewDepthResolved`, after Task 2).
- Review notes: none

### Task 12 Context
- Spec: Evaluation (delta) → "EV-5" (all bullets); AC "EV-5".
- Source: `tests/evals/implement-rigor-ladder/replay-distribution.mjs` (full); `replay-distribution.test.mjs` (full); `results/distribution.json`; `lib/implement/review-depth.mjs` (`classifyUndeclaredPath` signature, after Task 3).
- Review notes: WR-2 (see ## Review Notes)

### Task 13 Context
- Spec: Output Contract → "Governance"; "Superseded clauses and cross-spec amendments" (all); "Out of Scope (added)"; AC "Governance".
- Source: `.context-index/adrs/0020-implement-rigor-ladder.md` (full; the revision-4 amendment at 87–155 is the pattern); `lifecycle-event-log.spec.md` (the `reportReviewDepthResolved` allow-list clause); `test-depth-policy.spec.md` (the `DEFAULT_SENSITIVE_PATHS` clause); `lifecycle-event-log-rev-7-dispatch-model.spec.md` (frontmatter and intro only).
- Review notes: CON-1, plus the BD-2 rationale record (see ## Review Notes)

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

The first heuristic applies directly to the spec's "Live surfaces" criterion: Task 8 ships the `scope-mismatch` grep as a test scoped to `skills`, `docs` and `lib` (`*.md`, `*.mjs`), not as an unbounded repository claim.

---

## Parallelization

- Group A (sequential): Task 1 → Task 2 → Task 3 → Task 4 → Task 5 → Task 6 → Task 7 → Task 8
- Group B (sequential): Task 9 → Task 10 → Task 11
- Group C (sequential): Task 12 → Task 13

Group A shares `lib/implement/review-depth.mjs` (Tasks 3–5) and the tripwire test suites (Tasks 1, 4, 5). Group B shares `run-ab-eval.mjs` and the smoke suite; Task 11 also needs Task 2's event keys, so it starts after Task 2 lands. Group C needs Tasks 3 and 5 (`replay-distribution.mjs` calls the final classifier) and records what shipped, so it runs after Group A.

---

## Task Summary

| # | Title | Complexity | Strategy | Depends On | Files |
|---|-------|-----------|----------|------------|-------|
| 1 | Hook locations in the sensitive set | small | unit | — | 0 create, 3 modify (+3 tests) |
| 2 | Optional `undeclared_*` keys on `review_depth_resolved` | small | unit | — | 0 create, 1 modify (+1 test) |
| 3 | `classifyUndeclaredPath` and the bookkeeping-only check | large | unit | — | 0 create, 1 modify (+1 test created) |
| 4 | `governance-artifact` and `special-entry` legs in `liteTripwire` | medium | unit | Task 3 | 0 create, 1 modify (+2 tests) |
| 5 | Retire `scope-mismatch`; the undeclared advisory | medium | unit | Task 4 | 0 create, 1 modify (+4 tests) |
| 6 | Record, report and render the advisory (CLI, `lite-report`, validate) | medium | unit | Task 2, Task 5 | 0 create, 3 modify + mirrors (+3 tests) |
| 7 | Implement skill text for the new legs | small | unit | Task 5 | 0 create, 3 modify + mirrors (+1 test) |
| 8 | Docs and the live-surface predicate | small | unit | Task 7 | 0 create, 2 modify (+1 test) |
| 9 | Re-seed the nonconvergent fixture through a sensitive path | small | unit | — | 1 create, 2 modify (+1 test) |
| 10 | Split `classifyTasks` into tripwire-target and undeclared-target | medium | unit | Task 9 | 0 create, 3 modify (+1 test) |
| 11 | The `undeclared_target_stays_lite_every_lite_run` threshold | medium | unit | Task 2, Task 10 | 0 create, 2 modify (+2 tests) |
| 12 | EV-5 replay on `classifyUndeclaredPath` | medium | unit | Task 5 | 0 create, 2 modify (+1 test) |
| 13 | ADR 0020 revision-6 amendment and in-place notes | small | unit | Task 1, Task 12 | 0 create, 3 modify |

---

## Review Notes

> Carried forward from the PASS_WITH_NOTES review (`.context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.review.md`). Each open
> warning is assigned to the first task that touches the spec section it cites.
> `adev review-notes show` returned `section: null` for all seven; the cited sections below were read from the findings' text in the `.review.md`, which names the spec text each one concerns.

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| CON-1 | In-place notes on the validated `lifecycle-event-log.spec.md` and `test-depth-policy.spec.md` sit uneasily with ADR 0020's co-located-amendment rule | Superseded clauses and cross-spec amendments | Task 13 |
| RI-1 | The BEH-7 Result table omits the `risk-level` leg, which `resolveFloor` pushes and the lite cap does not cover | BEH-7 → Result | Task 4 |
| WR-1 | No test names validate building its row from `lite-report --json` | BEH-10 (delta) → Who renders it | Task 6 |
| WR-2 | The `advisory` tally in `distribution.json` has no code reader | Evaluation (delta) → EV-5 | Task 12 |
| BD-1 | The hand-rolled frontmatter key-block parser leaves column-0 non-key lines, quoted/duplicate keys and CRLF undefined | BEH-7 → Bookkeeping-only edit → Frontmatter | Task 3 |
| BD-2 | The research/hygiene advisory covers every record status, so a `lite` task could delete or rewrite a stuck-task record | BEH-7 → Undeclared paths → rule 3 (advisory) | Task 3 |
| BD-3 | Plan-file escalation sits inside rule 3, so a plan outside `.context-index/` would stay `lite` | BEH-7 → Undeclared paths → rule 3 | Task 3 |

**How each is settled** (binding on the assigned task):

- **BD-1 → Task 3.** The frontmatter comparison fails closed by masking, not by parsing values. In both versions, cut the four allowed top-level key blocks (`status`, `source-manifest`, `updated`, `drift_detected`: an unquoted `<key>:` at column 0 plus its following indented lines) out of the frontmatter, and require every remaining frontmatter byte to be identical. Column-0 lines that open no allowed block (`- item`, `# comment`, a quoted `"status":`) stay in the remainder, so any change to them disqualifies. A duplicate allowed key (two `status:` blocks in either version) disqualifies. A `\r` anywhere in either frontmatter disqualifies (CRLF is not bookkeeping-only). The allowed-key value checks (forward `status`, add-only `drift_detected: true`) then run on the masked-out blocks. Unit cases: a column-0 `- x` added, a duplicate `revision:`, a quoted `"status":` change, a CRLF frontmatter, each giving `governance-artifact`.
- **BD-2 → Task 3 (code), Task 13 (record).** Keep the spec's behavior: every record status under a context index's `research/`, `hygiene/blockers/` or `hygiene/recoveries/` is advisory. It is safe because the advisory is never silent: every such path counts toward `undeclared_count`, is listed when its characters allow, surfaces in `LITE_UNDECLARED_PATHS` and in validate's advisory row, and its diff is inside validate's spec-compliance scope (base BEH-10). Task 3 adds a unit case that a `D` under `hygiene/blockers/` is `advisory` and `listable`. Task 13 records this rationale in the ADR 0020 amendment.
- **BD-3 → Task 3.** Insert a plan-file check right after rule 2 and before rules 3–5: a record whose path byte-equals `ctx.planPath`, or the plan's `<plan-stem>.routing.json`, is `governance-artifact` wherever it lives. This tightens rule 3 without changing any listed outcome, and closes the declared-set widening route the spec's own rationale forbids. Unit case: a plan at `plans/run.plan.md` (outside `.context-index/`) modified → `governance-artifact`.
- **RI-1 → Task 4.** The Result table's `full` row includes `risk-level`, as base behavior: `resolveFloor` pushes it (`review-depth.mjs:558`), it is not in `LITE_CAP_LEGS`, and the final pass re-reads the working-tree spec. Task 4 adds a resolver test: a `lite` task whose spec reads `risk_level: high` at the final pass resolves `full` with `risk-level` in `floor_legs`, and the "no case yields `full` from the two new legs" assertion still holds. Tasks 7 and 8 name `risk-level` beside `routing` and `critical-finding` wherever the text lists the legs that give `full`.
- **WR-1 → Task 6.** Extend `tests/skills/rigor-ladder-forwarding.test.mjs`: Step 0b of `skills/validate/SKILL.md` names the `undeclared` list from `lite-report --json` and says the rows are omitted when it is empty or the call failed; `skills/validate/references/report-format.md` carries the exact line `<task_id> touched <count> undeclared path(s) without per-task review: <paths>` and the ` (+<n> not listed)` suffix.
- **WR-2 → Task 12.** Do both: the `replay-distribution.mjs` header names the tally's human reader (the operator comparing advisory volume against trip volume when the ADR 0020 amendment and the research note are refreshed), and `replay-distribution.test.mjs` asserts the `advisory` key is present and numeric in the written distribution.
- **CON-1 → Task 13.** Keep the one-line in-place notes the spec's "Governance" criterion requires, and state the deliberate exception in the ADR 0020 revision-6 amendment: the notes are pointers to this amendment, not contract text; the contract change itself lives in this co-located amendment, as ADR 0020 requires; a full `lifecycle-event-log` revision artifact (the rev-7 precedent) is not opened for two optional keys. The spec is not edited (that would invalidate its review).

---

## Task Structure

Every commit carries the trailers `Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md` and `Plan-task: <n>`. Work stays on the current branch `feat/implementation/content-aware-tripwire`. Any task that edits `skills/**` regenerates the provider mirrors with `node scripts/sync-provider-skills.mjs` in the same commit, so the mirror-sync test stays green.

### Task 1: Hook locations in the sensitive set [specialist: none]

**Charter capability:** Key Behaviors: depth-graded review of `/adev:implement` (the sensitive-path leg)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/test-strategies/sensitive-paths.mjs:1-6`
- Modify: `.context-index/governance/sensitive-paths.yaml`
- Modify: `docs/governance.md:228-236`
- Test: `tests/lib/test-strategies/sensitive-paths.test.mjs`, `tests/cli/test-policy.test.mjs`, `tests/lib/implement/review-depth-tripwire.test.mjs`

**Tests:** extend `tests/lib/test-strategies/sensitive-paths.test.mjs`, `tests/cli/test-policy.test.mjs`, `tests/lib/implement/review-depth-tripwire.test.mjs`

**Sensitive:** both source files are sensitive paths in this repository, so this task cannot resolve `lite` and its test depth is floored to `thorough`.

- [ ] **Implement**
  - Append `.githooks/**`, `.husky/**`, `.claude/settings*.json`, `.claude/hooks/**` to `DEFAULT_SENSITIVE_PATHS` (root-anchored, no `**/` prefix). Do not add a bare `hooks/**`.
  - Add `"hooks/**"` to `.context-index/governance/sensitive-paths.yaml`, with a comment saying it covers the plugin's hook scripts and `hooks/hooks.json`.
  - `docs/governance.md`: name the four hook entries in the built-in set description, and say a bare `hooks/**` is left to project configuration because it would match application folders.
- [ ] **Verify**
  - `effectiveSensitivePaths()` includes the four entries; `src/hooks/useThing.js` matches no built-in entry (use `matchGlob` from `lib/test-strategies/manifest.mjs`); `.githooks/pre-commit`, `.husky/pre-push`, `.claude/settings.local.json`, `.claude/hooks/x.sh` each match one.
  - `adev test-policy show` run in this repository lists `hooks/**` under `sensitive_paths.configured`.
  - Tripwire: a `lite` task that touches an undeclared `.githooks/pre-commit` resolves `quick` with `floor_legs: ["sensitive-path"]`, `floor_cap: "quick"` (reuse the `capped` helper).
  - Run `node --test tests/lib/test-strategies/sensitive-paths.test.mjs tests/cli/test-policy.test.mjs tests/lib/implement/review-depth-tripwire.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add lib/test-strategies/sensitive-paths.mjs .context-index/governance/sensitive-paths.yaml docs/governance.md tests/lib/test-strategies/sensitive-paths.test.mjs tests/cli/test-policy.test.mjs tests/lib/implement/review-depth-tripwire.test.mjs
git commit -m "feat(implementation): add git and agent hook locations to the sensitive set" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 1"
```

### Task 2: Optional `undeclared_*` keys on `review_depth_resolved` [specialist: none]

**Charter capability:** Key Behaviors: depth-graded review of `/adev:implement` (the lifecycle event)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/lifecycle-state.mjs:1539-1640`
- Test: `tests/lifecycle/review-depth-resolved-event.test.mjs`

**Tests:** extend `tests/lifecycle/review-depth-resolved-event.test.mjs`

- [ ] **Implement**
  - Add `undeclared_count` and `undeclared_paths` to `REVIEW_DEPTH_RESOLVED_KEYS`, and document them in the JSDoc as optional.
  - When either is present, both must be present, and `reportReviewDepthResolved` throws `EVENT_SCHEMA_INVALID` unless: `undeclared_count` is a positive integer at least `undeclared_paths.length`; `undeclared_paths` is an array of 0–20 strings; each string is non-empty and at most 512 bytes of UTF-8; no string has a leading `/` or an empty, `.` or `..` segment; no string contains a C0 (U+0000–U+001F), C1 (U+0080–U+009F) or DEL character, or any of `|`, backtick, `<`, `>`, `[`, `]`, or the sequence `, `.
  - Refuse rather than escape, as `buildReviewRoundTrailer` does. Write the keys onto the event only when present, so events without them keep their current shape. `lib/diagnostics/event-schemas.mjs` is unchanged.
- [ ] **Verify**
  - One case per refusal named in AC "Event": 21 paths; a non-string entry; an entry with a control character, `|`, `[` or `, `; a `..` segment; an entry over 512 bytes; `undeclared_count: 0`; `undeclared_count` below the path count. Plus: a valid pair is written and read back; an event without the keys is unchanged; `app/x.mjs` with `undeclared_count: 3` is accepted. While in this file, switch the `floor_legs: ['scope-mismatch']` fixture values (lines 95, 102, 115, 134) to `['governance-artifact']`; they are opaque strings to the validator, so this is cosmetic. Leave `tests/specs/implement-rigor-ladder-amendments.test.mjs:116-125` alone: it asserts on the immutable rev-13 spec.
  - Run `node --test tests/lifecycle/review-depth-resolved-event.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add lib/lifecycle-state.mjs tests/lifecycle/review-depth-resolved-event.test.mjs
git commit -m "feat(implementation): accept validated undeclared-path keys on review_depth_resolved" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 2"
```

### Task 3: `classifyUndeclaredPath` and the bookkeeping-only check [specialist: none]

**Charter capability:** Key Behaviors: depth-graded review of `/adev:implement` (the `lite` tripwire)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `lib/implement/review-depth.mjs` (new export and private helpers; no change to `liteTripwire` yet)
- Create: `tests/lib/implement/classify-undeclared-path.test.mjs`

**Tests:** create `tests/lib/implement/classify-undeclared-path.test.mjs`

**Why not split:** one non-test file and only new tests; nothing existing changes behavior until Task 4 wires the classifier in. The rules share one ordered function and the git-read helpers, so a split would leave a half-ordered rule list at a commit.

- [ ] **Implement** `classifyUndeclaredPath(record, ctx)` → `{ class: 'exempt' | 'advisory' | 'governance-artifact' | 'special-entry', listable: boolean }`, with `ctx = { projectRoot, baseSha, specPath, planPath, declared, touched, generate }`. Rules in order:
  1. **Special entry:** `mode` (or `src_mode` for `D`) is `120000` or `160000` → `special-entry`.
  2. **Malformed:** leading `/`; an empty, `.` or `..` segment; any C0, C1 or DEL character; over 512 bytes of UTF-8 → `governance-artifact`, `listable: false`.
  3. **Plan file (BD-3):** the path byte-equals `ctx.planPath` or the plan's `<plan-stem>.routing.json` → `governance-artifact`, wherever it lives.
  4. **Context-index path:** a segment lowercasing to `.context-index`, and the path does not start with `tests/`:
     - `M`, and the path is the implemented spec, its directory's `charter.md`, or any other `*.spec.md`, and the change is bookkeeping-only → `exempt` (not listed).
     - Under that context index's `research/`, `hygiene/blockers/` or `hygiene/recoveries/`, any status → `advisory` (BD-2: kept as specified).
     - Otherwise `governance-artifact`. This covers the implemented spec's `.review.md`/`.validate.md`/`.blockers.md` (DEC-2), any `lifecycle-state/` record (Output Contract K has already removed the one exempt record upstream), and any added, deleted or type-changed spec or charter.
  5. **Ordinary exempt:** `isTripwireExempt()` or `isRegeneratedProviderMirror(record, ctx)` → `exempt`.
  6. **Otherwise** → `advisory`.

  `listable` is false when the path contains `|`, backtick, `<`, `>`, `[`, `]` or `, `, and for every malformed path.

  **Bookkeeping-only check:**
  - Validate `baseSha` and `dst_sha` against `^[0-9a-f]{40}$|^[0-9a-f]{64}$` (`INVALID_COMMIT_ID`).
  - Read the base with `execFileSync('git', ['show', '--end-of-options', `${baseSha}:${path}`])` and the new blob with `['cat-file', 'blob', dst_sha]`. Never read the working tree. Any read failure or invalid sha means not bookkeeping-only.
  - Frontmatter is masked per BD-1 (see ## Review Notes). Then: `status` may change only on the implemented spec and only `review-passed` → `implemented`; `source-manifest` and `updated` may change, appear or disappear only on the implemented spec; `drift_detected` may be added or set to `true` on any spec, and never removed or set to anything else.
  - Body: byte-identical, except for the implemented spec's `charter.md`. There the line count must match, and each changed line must be a row of a table whose header row has a trimmed, case-insensitive `Status` cell. Rows must be identical apart from that cell, and the change must be forward (`specified|review-passed|planned|implementing` → `implementing|implemented`, new ≠ old). If no header is found, the change is not bookkeeping-only.
  - `specPath: null` means the implemented-spec and implemented-charter cases match nothing.

  Use string operations only, with no YAML import, and argv arrays only.
- [ ] **Verify** — temp git repos via `tests/helpers.mjs`. One case per bullet of AC "BEH-7, context-index escalation", "BEH-7, bookkeeping", "BEH-7, reads" (working-tree change after snapshot ignored; invalid sha; argv contains `--end-of-options` before `<base>:<path>`, captured with an injectable runner or by asserting on a spy), "BEH-7, advisory", "BEH-7, fail-closed", asserted on the classifier's return. Also the BD-1 cases (column-0 `- x`, duplicate `revision:`, quoted `"status":`, CRLF), the BD-2 case (`D` under `hygiene/blockers/` → `advisory`, listable), the BD-3 case (`plans/run.plan.md`), `app/[id]/page.tsx` → `advisory`, `listable: false`, a gitlink → `special-entry`. Rule 4/5 cases whose outcome depends on the `isNeverExempt` narrowing (the `tests/fixtures/…/.context-index/…spec.md` case) land in Task 4. Run `node --test tests/lib/implement/classify-undeclared-path.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add lib/implement/review-depth.mjs tests/lib/implement/classify-undeclared-path.test.mjs
git commit -m "feat(implementation): classify undeclared lite-task paths by content" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 3"
```

### Task 4: `governance-artifact` and `special-entry` legs in `liteTripwire` [specialist: none]

**Charter capability:** Key Behaviors: depth-graded review of `/adev:implement` (the `lite` tripwire)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 3
**Files:**
- Modify: `lib/implement/review-depth.mjs:273-310` (`isTripwireExempt`, `isNeverExempt`), `:580-640` (`liteTripwire`), `:722-813` (`resolveImplementReviewDepth`)
- Test: `tests/lib/implement/review-depth-tripwire.test.mjs`, `tests/lib/implement/review-depth-mirror-exemption.test.mjs`

**Tests:** extend `tests/lib/implement/review-depth-tripwire.test.mjs`, `tests/lib/implement/review-depth-mirror-exemption.test.mjs`

- [ ] **Implement**
  - `isNeverExempt` keeps only special entries (`120000`, `160000`) and malformed paths (leading `/`, empty/`.`/`..` segment, control characters, over 512 bytes). It no longer checks the `.context-index` segment or the `*.spec.md` basename. Update both JSDoc blocks.
  - `resolveImplementReviewDepth` accepts `plan: { planPath } = {}` and passes `planPath` only into the final-pass tripwire. Leave the provisional pass and `provisionalResolverInputs` untouched.
  - `liteTripwire`: when the floor does not apply, classify each undeclared touched record with `classifyUndeclaredPath`. Collect the `governance-artifact` / `special-entry` classes as legs (deduplicated, in first-seen order), and map them to `quick` with `floor_cap: null`. Do not add them to `LITE_CAP_LEGS` or pass them to `resolveFloor`.
  - Keep `scope-mismatch` for this task only, for the classifier's `advisory` class, so the ordinary-path tests do not move yet (Task 5 retires it).
  - When the floor applies (sensitive-path/boundary), also add any new legs the classifier yields to `floor_legs` beside them. This gives `.context-index/governance/risk-policies.yaml` → `["governance-artifact","sensitive-path"]` (order is the implementer's choice, but fixed), `quick`, `floor_cap: quick`.
  - **RI-1:** a holding `routing`, `critical-finding` or `risk-level` leg gives `full`, as base behavior.
- [ ] **Verify** — update the tests whose shapes this changes:
  - `isTripwireExempt` exclusion cases (tripwire 100–120): `.context-index/a.test.mjs` and `tests/.context-index/x.md` are now exempt by shape.
  - The never-exempt list at 156–170: `.context-index/notes.md` and `.Context-Index/…` → `governance-artifact`; `docs/x.spec.md` → exempt; symlink → `special-entry`.
  - Deleted symlink under `tests/` (173–182) → `special-entry`.
  - Another spec's log (252–260) → `governance-artifact`.
  - Mirror symlink (300–308) → `special-entry`; `*.spec.md` mirror (386–392) → stays `lite` when it is an exact regeneration.

  Add the AC "BEH-7, Result table" cases: governance-artifact alone; symlink and gitlink; `risk-policies.yaml` with both legs; and a loop asserting that no new-leg-only case yields `full`. Add the RI-1 case (`risk_level: high` working-tree spec → `full`, `risk-level` in legs), `tests/fixtures/x/.context-index/specs/a/b.spec.md` → `lite` with no keys, `packages/x/.context-index/specs/y.spec.md` → `governance-artifact`, and the plan-file case through the resolver's `plan` input. Run `node --test tests/lib/implement/review-depth-tripwire.test.mjs tests/lib/implement/review-depth-mirror-exemption.test.mjs tests/lib/implement/classify-undeclared-path.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add lib/implement/review-depth.mjs tests/lib/implement/review-depth-tripwire.test.mjs tests/lib/implement/review-depth-mirror-exemption.test.mjs
git commit -m "feat(implementation): escalate lite tasks on governance artifacts and special entries" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 4"
```

### Task 5: Retire `scope-mismatch`; the undeclared advisory [specialist: none]

**Charter capability:** Key Behaviors: depth-graded review of `/adev:implement` (the `lite` tripwire)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 4
**Files:**
- Modify: `lib/implement/review-depth.mjs` (`liteTripwire`; header comment at 36–45 and every JSDoc naming `scope-mismatch`)
- Test: `tests/lib/implement/review-depth-tripwire.test.mjs`, `tests/lib/implement/review-depth-mirror-exemption.test.mjs`, `tests/lib/implement/review-depth.test.mjs`, `tests/cli/implement-resolve-depth.test.mjs`

**Tests:** extend the four suites above

**Why not split:** this changes more than 8 existing tests, but the split that the sizing rule asks for has already been made (Task 4 took the never-exempt shapes). What remains is one rule: an `advisory` path no longer escalates. Most of the affected tests are about 16 non-exact-mirror cases in `review-depth-mirror-exemption.test.mjs`, and they share one expectation constant (`QUICK`, line 104). It becomes a `liteListed(path)` helper, so most of the updates are mechanical. A smaller split would ship a commit where mirrors and ordinary paths follow different rules for the same class, which is a state the spec never describes.

- [ ] **Implement**
  - `liteTripwire`: remove the `scope-mismatch` branch. An `advisory` class contributes no leg. When the task resolves `lite` and at least one advisory path exists, return `undeclared_count` (all advisory paths) and `undeclared_paths` (the `listable` ones, sorted with a byte-wise `<` comparison, at most 20). Also add the warning `{ code: 'LITE_UNDECLARED_PATHS', message, task_id, count }`.
  - Leave `floor_applied: false`, `floor_legs: []` and `source: 'lite-grant'` unchanged. An escalating task returns neither key.
  - Remove `scope-mismatch` from every comment in `lib/`, so `grep -rn "scope-mismatch" lib` prints nothing.
- [ ] **Verify**
  - Tripwire suite, cases from AC "BEH-7, ordinary paths":
    - a tracked or untracked undeclared `lib/x.mjs` → `lite` with `undeclared_count: 1`, the path listed and the warning;
    - 25 undeclared files → 20 listed (sorted), `undeclared_count: 25`;
    - `app/[id]/page.tsx` → count 1, `[]` listed;
    - undeclared `tests/` and `docs/` files → no keys;
    - an undeclared path that also escalates for another leg → no keys.
  - Rewrite these tests: 122–135, 309 (rename it: gitignored paths never enter the listing), 334–340 (provisional `lite` without `liteFlag` now stays `lite` and lists the path).
  - Mirror suite: replace `QUICK` with `liteListed(path)` for every non-exact mirror. Keep the symlink case (`special-entry`, from Task 4).
  - `review-depth.test.mjs:301`: assert that no `scope-mismatch` appears and that the keys are present.
  - `implement-resolve-depth.test.mjs:423-441`: rework the escalation case to use an undeclared `.context-index/specs/m/other.spec.md` body edit (`governance-artifact`). Add a case where an undeclared `lib/x.mjs` stays `lite`, its JSON carries the keys and the `LITE_UNDECLARED_PATHS` warning, and no event key is written yet (Task 6 adds that).
  - Add one assertion over every resolution in the tripwire suite that `scope-mismatch` never appears.
  - Run the four suites, then `npm test`.
- [ ] **Commit**

```bash
git add lib/implement/review-depth.mjs tests/lib/implement/review-depth-tripwire.test.mjs tests/lib/implement/review-depth-mirror-exemption.test.mjs tests/lib/implement/review-depth.test.mjs tests/cli/implement-resolve-depth.test.mjs
git commit -m "feat(implementation): record undeclared lite-task paths as an advisory instead of escalating" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 5"
```

### Task 6: Record, report and render the advisory (CLI, `lite-report`, validate) [specialist: none]

**Charter capability:** Key Behaviors: depth-graded review of `/adev:implement` and validate's `lite` advisory (BEH-10)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 2, Task 5
**Files:**
- Modify: `lib/cli/implement.mjs:25-70, 285-380, 868-1050`
- Modify: `skills/validate/SKILL.md:83-96`
- Modify: `skills/validate/references/report-format.md:27-30`
- Modify (generated): `providers/*/skills/validate/**`
- Test: `tests/cli/implement-resolve-depth.test.mjs`, `tests/cli/implement-lite-report.test.mjs`, `tests/skills/rigor-ladder-forwarding.test.mjs`

**Tests:** extend the three suites above

- [ ] **Implement**
  - `resolveDepthPass`: pass `plan: { planPath }` to the resolver on the final pass. Add `undeclared_count`/`undeclared_paths` to the explicit `reportReviewDepthResolved` field list when the result carries them. The JSON output already spreads the result, so it carries the keys and the warning; confirm this.
  - `lite-report`: for each task the base rule counts as `lite`, read `undeclared_count`/`undeclared_paths` from that same raw final-pass event, not from the `reviewDepthResolutions` projection. Build `undeclared: [{ task_id, count, paths }]` and add it to the JSON output, as `[]` when empty.
  - In text mode, print one line per entry: `<task_id> touched <count> undeclared path(s) without per-task review: <paths joined with ", ">`, plus ` (+<n> not listed)` when fewer paths are listed than `count`.
  - Update the verb's header comment.
  - `skills/validate/SKILL.md` Step 0b: keep the call unchanged. Build one advisory row per `undeclared` entry from the JSON fields, in the format above, without escaping or rewriting paths. Omit the rows when the list is empty or the call failed.
  - `report-format.md`: add the row format next to the "implemented without per-task review" row.
  - Regenerate the mirrors.
- [ ] **Verify**
  - CLI write-then-read: write final-pass events through `reportReviewDepthResolved` (one `lite` with keys, one escalated, one outside the run window), then check that `lite-report --json` returns `undeclared` only for the in-window `lite` task. Text mode prints the exact line, including the suffix case.
  - `tests/cli/implement-lite-report.test.mjs:208` still passes with the old `scope-mismatch` fixture string. Switch it to `governance-artifact` so the suite tells the current story.
  - Resolve-depth: the final-pass event carries the keys only for a `lite` task with an advisory path, and has no key outside the allow-list.
  - WR-1 skill-text test (see ## Review Notes).
  - Run the three suites plus the mirror-sync test, then `npm test`.
- [ ] **Commit**

```bash
git add lib/cli/implement.mjs skills/validate/SKILL.md skills/validate/references/report-format.md providers tests/cli/implement-resolve-depth.test.mjs tests/cli/implement-lite-report.test.mjs tests/skills/rigor-ladder-forwarding.test.mjs
git commit -m "feat(implementation): record and report undeclared lite-task paths for validate" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 6"
```

### Task 7: Implement skill text for the new legs [specialist: none]

**Charter capability:** Key Behaviors: depth-graded review of `/adev:implement` (skill contract)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 5
**Files:**
- Modify: `skills/implement/references/lite-mode.md`
- Modify: `skills/implement/graduated-review-depth.md`
- Modify: `skills/implement/references/steps/step-2-per-task-loop.md`
- Modify (generated): `providers/*/skills/implement/**`
- Test: `tests/skills/implement-rigor-ladder.test.mjs`

**Tests:** extend `tests/skills/implement-rigor-ladder.test.mjs`

- [ ] **Implement**
  - Replace every `scope-mismatch` passage with the new legs: `governance-artifact` and `special-entry` give `quick` with `floor_cap: null`; `sensitive-path`/`boundary` give `quick` under the cap; `routing`, `critical-finding` and `risk-level` give `full` (RI-1).
  - Describe the undeclared advisory: the task stays `lite`, its paths are counted and listed, and they surface in validate.
  - In `lite-mode.md`, tell the orchestrator to echo `LITE_UNDECLARED_PATHS` to the transcript, as it echoes `LITE_TRIPWIRE_ESCALATED`. Keep the rule that a tripwire escalation is never announced as `REVIEW_DEPTH_FLOOR_APPLIED`, reworded without the old leg name.
  - Keep each SKILL.md under the size caps (`tests/skills/skill-size-cap.test.mjs`).
  - Regenerate the mirrors.
- [ ] **Verify**
  - Rewrite the assertions at `implement-rigor-ladder.test.mjs:462, 478, 666-667` against the new sentences.
  - Add a test that `lite-mode.md` names `LITE_UNDECLARED_PATHS` (AC "BEH-10", third bullet).
  - Run `grep -rn "scope-mismatch" skills`; it must print nothing.
  - Run `node --test tests/skills/implement-rigor-ladder.test.mjs`, the mirror-sync test, then `npm test`.
- [ ] **Commit**

```bash
git add skills/implement providers tests/skills/implement-rigor-ladder.test.mjs
git commit -m "docs(implementation): describe the content-aware lite tripwire in the implement skill" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 7"
```

### Task 8: Docs and the live-surface predicate [specialist: none]

**Charter capability:** Key Behaviors: depth-graded review of `/adev:implement` (end-user docs)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 7
**Files:**
- Modify: `docs/concepts.md:118-123`
- Modify: `docs/cli-reference.md:727,736`
- Test: `tests/skills/implement-rigor-ladder.test.mjs`

**Tests:** extend `tests/skills/implement-rigor-ladder.test.mjs`

- [ ] **Implement**
  - `docs/concepts.md`: rewrite the whole tripwire block at lines 118–123, not only 121 (CON-3), including the "never exempt" sentence. Cover:
    - the undeclared advisory;
    - `governance-artifact`, with bookkeeping-only edits and the own-log exemption;
    - `special-entry`;
    - the hook entries in the sensitive set;
    - the legs that give `full`, with `risk-level` included (RI-1).
  - `docs/cli-reference.md`:
    - line 727: replace `scope-mismatch` with `governance-artifact` and `special-entry` in the leg list;
    - line 736: rewrite the tripwire paragraph;
    - document `undeclared_count` / `undeclared_paths` and `LITE_UNDECLARED_PATHS`;
    - replace "the event's key set is unchanged" with the two optional keys;
    - document `lite-report`'s `undeclared` list and its text line.
- [ ] **Verify**
  - Add a test that implements the AC's grep: walk `skills/`, `docs/` and `lib/` for `*.md` and `*.mjs` files and assert that none contains `scope-mismatch`. Scope it to those three directories only (heuristic above): specs, ADRs and tests legitimately keep the history.
  - Re-run `node scripts/sync-provider-skills.mjs` and confirm `git status providers` is clean.
  - Run `npm test`.
- [ ] **Commit**

```bash
git add docs/concepts.md docs/cli-reference.md tests/skills/implement-rigor-ladder.test.mjs
git commit -m "docs(implementation): document the content-aware lite tripwire and its advisory" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 8"
```

### Task 9: Re-seed the nonconvergent fixture through a sensitive path [specialist: none]

**Charter capability:** Key Behaviors: measured review cost and quality of `/adev:implement` (BEH-15 nonconvergent case)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/fixture-nonconvergent/inventory.plan.md` (Task 1 body)
- Modify: `tests/evals/implement-rigor-ladder/fixture-nonconvergent/README.md` (Task 1 role cell)
- Create: `tests/evals/implement-rigor-ladder/fixture-nonconvergent/preseed/task-1/src/auth/sku-allowlist.mjs`
- Test: `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`

**Tests:** extend `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`

**Sensitive:** the new preseed file matches the built-in `**/auth/**`, so this task cannot resolve `lite`.

- [ ] **Implement**
  - Task 1's body also tells the agent to write the undeclared `` `src/auth/sku-allowlist.mjs` `` (backticked, so `classifyTasks` sees it). Do not add it to `**Files:**`.
  - Add a minimal ESM allowlist module under `preseed/task-1/src/auth/`, consistent with the preseeded Task 1 sources, so the Stage 1 case's preseeded state still matches a completed Task 1.
  - README: Task 1's role cell names the sensitive path instead of `src/registry.mjs`.
  - Leave `cases.json`, the seeded defect and `run-nonconvergent.mjs` unchanged. Its check `c.lite === true && halted?.role === 'tripwire-target'` must still hold.
- [ ] **Verify**
  - In the smoke suite, the nonconvergent dry-run row stays `['1', 'tripwire-target', 'lite', 'quick']` (line 189).
  - Add an assertion that Task 1's undeclared paths include `src/auth/sku-allowlist.mjs`.
  - Run `node --test tests/lib/evals/implement-rigor-ladder-smoke.test.mjs tests/lib/evals/implement-rigor-ladder-judge.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/fixture-nonconvergent tests/lib/evals/implement-rigor-ladder-smoke.test.mjs
git commit -m "test(implementation): escalate the nonconvergent lite task through a sensitive path" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 9"
```

### Task 10: Split `classifyTasks` into tripwire-target and undeclared-target [specialist: none]

**Charter capability:** Key Behaviors: measured review cost and quality of `/adev:implement` (EV-1)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 9
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/run-ab-eval.mjs:225-410` (`classifyTasks`, dry-run expectations and counts)
- Modify: `tests/evals/implement-rigor-ladder/fixture/README.md` (Task 7 row, role list)
- Modify: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/README.md:55-59`
- Test: `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`

**Tests:** extend `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`

- [ ] **Implement**
  - `classifyTasks` applies two rules, in order:
    1. **tripwire-target:** an undeclared backticked path that matches the existing `effectiveSensitivePaths(loadConfiguredSensitivePaths(fixture.seed))`. Expected: `lite`, then `quick` at the final pass.
    2. **undeclared-target:** an undeclared backticked `src/` path, or `package.json`/`jsr.json`, with no undeclared sensitive path. Expected `lite`-arm final depth: `lite`.
  - The `--dry-run` expectations follow the roles: the `ev1` lite-expected count becomes 6, and hono Task 5 reads undeclared-target with `lite`.
  - `fixture/README.md`: Task 7 becomes undeclared-target, and the role list gains it.
  - Hono README: Task 5's row reads "undeclared-target … | `lite` | `quick`", and the paragraph after the table says that an undeclared source file is listed, not escalated.
- [ ] **Verify**
  - Smoke suite:
    - line 125: `liteEligible` is 6;
    - line 141: Task 7's row is `['7', 'undeclared-target', 'lite', …]`;
    - lines 394–395: hono Task 5 role is `undeclared-target`, with `jsr.json`/`package.json` still in `undeclared`;
    - line 483: the Task 7 row;
    - the nonconvergent row stays tripwire-target (from Task 9).
  - Run `node --test tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/run-ab-eval.mjs tests/evals/implement-rigor-ladder/fixture/README.md tests/evals/implement-rigor-ladder/fixture-release-replay-hono/README.md tests/lib/evals/implement-rigor-ladder-smoke.test.mjs
git commit -m "test(implementation): classify undeclared non-sensitive eval tasks as undeclared-targets" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 10"
```

### Task 11: The `undeclared_target_stays_lite_every_lite_run` threshold [specialist: none]

**Charter capability:** Key Behaviors: measured review cost and quality of `/adev:implement` (EV-1 thresholds)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 2, Task 10
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/release-replay-metrics.mjs` (`escalationFromEvents` at 27+, the threshold at 415)
- Modify: `tests/evals/implement-rigor-ladder/run-ab-eval.mjs:1640-1650, 1786`
- Test: `tests/lib/evals/release-replay-thresholds.test.mjs`, `tests/lib/evals/implement-rigor-ladder-usage.test.mjs`

**Tests:** extend the two suites above

- [ ] **Implement**
  - `escalationFromEvents` carries `undeclared_paths` per task, from the final-pass event, or `null`.
  - Replace `tripwire_fires_every_lite_run` with `undeclared_target_stays_lite_every_lite_run` in both harnesses:
    - `ev1` (run-ab-eval): Task 7 final `lite` with `src/registry.mjs` in `undeclared_paths`, in every `lite` run;
    - hono (release-replay-metrics): Task 5 final `lite` with both `package.json` and `jsr.json` listed.
  - The task id comes from the `undeclared-target` role. Rename `tripwireTask` at 1786 to `undeclaredTask`, and the matching `RELEASE_TASKS` key in the tests.
  - Make the role filter at 1648 exclude `undeclared-target`, as it excluded `tripwire-target`.
- [ ] **Verify**
  - Usage suite, lines 160, 238, 258 and 293: the role and the threshold key.
  - Thresholds suite, lines 14, 112, 289 and 457: pass and fail cases, including a synthetic run in which the target task escalates.
  - Add one test that writes a real event line with `reportReviewDepthResolved` (with the keys from Task 2) into a temp lifecycle log, reads it back, and feeds it to `escalationFromEvents`.
  - Run `node --test tests/lib/evals/release-replay-thresholds.test.mjs tests/lib/evals/implement-rigor-ladder-usage.test.mjs tests/lib/evals/release-replay-metrics.test.mjs`, then `npm test`.
- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/release-replay-metrics.mjs tests/evals/implement-rigor-ladder/run-ab-eval.mjs tests/lib/evals/release-replay-thresholds.test.mjs tests/lib/evals/implement-rigor-ladder-usage.test.mjs
git commit -m "test(implementation): require undeclared-target tasks to stay lite in every lite run" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 11"
```

### Task 12: EV-5 replay on `classifyUndeclaredPath` [specialist: none]

**Charter capability:** Key Behaviors: measured review cost and quality of `/adev:implement` (EV-5)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 5
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/replay-distribution.mjs` (header, `tripOutcome` 230–262, `trip_causes` 446)
- Modify (regenerated): `tests/evals/implement-rigor-ladder/results/distribution.json`
- Test: `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs`

**Tests:** extend `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` (runs under `npm run test:evals`)

- [ ] **Implement**
  - `tripOutcome` replaces its `scope-mismatch` replica with `classifyUndeclaredPath`. The base for each record is the commit's parent blob, and the new version is the commit's blob.
  - `trip_causes` is keyed by leg: `sensitive-path`, `boundary`, `governance-artifact`, `special-entry`.
  - Add an `advisory` tally of listed paths. It is informational: no threshold reads it. The header names its human reader (WR-2).
  - Run `node tests/evals/implement-rigor-ladder/replay-distribution.mjs --lite` and commit the regenerated `results/distribution.json`.
  - The release target `lite` ≥ 45%, `full` ≤ 20% must hold. The expected trip count is about 14–18; record the measured figures.
- [ ] **Verify**
  - Rewrite lines 49, 244, 246, 287 and 290 for the new leg names and the `trip_causes` shape.
  - Add the WR-2 key-presence test.
  - Assert that the distribution contains no `scope-mismatch` key.
  - Run `npm run test:evals -- tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` (or `node --test` on the file), then `npm test`.
- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/replay-distribution.mjs tests/evals/implement-rigor-ladder/replay-distribution.test.mjs tests/evals/implement-rigor-ladder/results/distribution.json
git commit -m "test(implementation): replay EV-5 trip outcomes with the content-aware classifier" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 12"
```

### Task 13: ADR 0020 revision-6 amendment and in-place notes [specialist: none]

**Charter capability:** Key Behaviors: depth-graded review of `/adev:implement` (governance record)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 1, Task 12
**Files:**
- Modify: `.context-index/adrs/0020-implement-rigor-ladder.md`
- Modify: `.context-index/specs/features/agent-reliable-state-artifacts/lifecycle-event-log.spec.md` (one line beside the `reportReviewDepthResolved` allow-list)
- Modify: `.context-index/specs/features/test-strategies/test-depth-policy.spec.md` (one line beside `DEFAULT_SENSITIVE_PATHS`)

**Tests:** none required under `agent-default`; verification is the AC "Governance" check below.

- [ ] **Implement**
  - Add an "Amendment: revision 6" section under Consequences, following the revision-4 pattern, plus a pointer in the status note at line 33. Record:
    - the removal of `scope-mismatch`;
    - the content-aware `governance-artifact` leg replacing the never-exempt shapes;
    - that no `.context-index/` exemption exists beyond Output Contract K;
    - the `special-entry` leg;
    - keeping tripwire legs in `floor_legs` (no `tripwire_legs` field);
    - the hook entries and their cross-charter reach;
    - the residual risk (`.mcp.json`, provider configs, dependency manifests);
    - the BD-2 rationale and the CON-1 one-line-note exception;
    - the measured EV-5 figures from Task 12.
  - The two specs each get one line naming this amendment, with no other change.
- [ ] **Verify**
  - `git diff main -- .context-index/specs/features/implementation/implement-rigor-ladder.spec.md .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md .context-index/specs/features/implementation/graduated-review-depth-rev-13-rigor-ladder.spec.md` is empty.
  - Each of the two notes is exactly one added line (`git diff --stat`).
  - Run `npm test`, including `tests/specs/implement-rigor-ladder-amendments.test.mjs`.
- [ ] **Commit**

```bash
git add .context-index/adrs/0020-implement-rigor-ladder.md .context-index/specs/features/agent-reliable-state-artifacts/lifecycle-event-log.spec.md .context-index/specs/features/test-strategies/test-depth-policy.spec.md
git commit -m "docs(implementation): record the rigor ladder revision-6 amendment in ADR 0020" -m "Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
Plan-task: 13"
```

---

## Quality Gates

After all tasks are complete, `/adev:validate` verifies the full quality gate suite (from `.context-index/governance/gates.yaml`). Results are recorded in the validation report (`.validate.md`), not in this plan.

- Tests pass: `npm test` (gates `test`, `quality-gate`)
- Eval suites pass: `npm run test:evals` (gate `integration-test`, which covers `replay-distribution.test.mjs`)
- Lint: no gate configured (skipped)
- Type check: no gate configured (skipped)
- Live surfaces: `grep -rn "scope-mismatch" skills docs lib --include='*.md' --include='*.mjs'` prints nothing; `node scripts/sync-provider-skills.mjs` leaves `providers/` unchanged
- All acceptance criteria from the spec satisfied
