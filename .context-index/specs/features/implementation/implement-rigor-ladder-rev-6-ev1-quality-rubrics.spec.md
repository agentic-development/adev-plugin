---
partial_schema: implement@1
charter: implementation
kind: skill
status: draft
risk_level: medium
revision: 1
charter-revision: 1
amends: .context-index/specs/features/implementation/implement-rigor-ladder.spec.md
target-revision: 6
created: 2026-12-05
updated: 2026-12-05
relates-to:
  - .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md
---

# Amendment: Skill Spec: Implement Rigor Ladder (lite / quick / full) (targeting rev 6)

> This spec **amends** `.context-index/specs/features/implementation/implement-rigor-ladder.spec.md` targeting revision 6.
> It builds on the rev-5 amendment (`implement-rigor-ladder-rev-5-ev1-release-replay.spec.md`), which it partly supersedes as stated below.
> The base spec is immutable; this artifact carries the delta and is reviewed, planned, and validated on its own lifecycle.

## Amendment Rationale

The rev-5 amendment narrowed EV-1 to non-inferiority on cost and quality, and moved "does review catch defects?" to a separate eval, EV-6. The first full set of `release-replay-hono` runs (ref `18c57e49`, Opus orchestrator, Sonnet subagents) confirms the narrowing was right about the fixture and wrong about the remedy.

**What the runs show.** Every valid run in every arm scored 46–49 of 54 fair hidden probes: plain 87%, `lite` 88%, `quick` 85.2%, `full` 87%. The probes measure one thing, whether the code passes upstream's own fail-to-pass tests. On that measure the arms are indistinguishable, and with 3–5 runs per arm and about ±1.5 probes of run-to-run noise they will stay indistinguishable.

**Why a separate eval is the wrong remedy.** EV-6 as planned needs the arms, the sandbox, the hidden probes, the contamination audit, the cost metrics and `--compare`/`--evaluate`. EV-1 has all of them. Its preferred source, upstream pull requests that shipped a defect a later pull request fixed, is the release-replay fixture format with the replayed commit chosen differently. What EV-6 genuinely adds is a fixture with headroom and a superiority question. Both fit inside EV-1.

**What the probes cannot see.** Review is meant to improve more than probe pass rates. A reviewer asks for missing tests, rejects changes outside the task, and catches error paths. None of that moves a fail-to-pass probe that the implementer already passed. EV-1 records each run's final patch, so these qualities can be measured on runs already made, with no new live run.

## Behavioral Delta

No behavior BEH-1 to BEH-17 changes, and no runtime code outside `tests/evals/implement-rigor-ladder/` changes.

### EV-1 quality rubrics

EV-1 gains rubrics scored after the run from the run's recorded patch. They are computed by a separate scorer, `score-rubrics.mjs`, never during a live run: a rubric needs CPU time that would distort the wall clock of a run measured beside it. They apply to `release-replay-hono` first. Each rubric is **reported, not gated** in this revision. Thresholds are set by a later revision once the existing runs have been scored.

**R1 — Test strength (deterministic).** How well the run's own tests pin the code it wrote, measured by mutation testing restricted to the run's change.

- The scorer rebuilds the run's final tree: the prepared cache's seed, the fixture overlay, then the run's patch.
- Mutants are generated only on source lines the patch added, in non-test files under `src/`. Type-only lines (`import`, `export type`, `type`, `interface`), comments and the inside of string literals are never mutated.
- Operators: `===`↔`!==`, `==`↔`!=`, `<=`→`<`, `>=`→`>`, ` < `→` <= `, ` > `→` >= `, `&&`↔`||`, `true`↔`false`, removing a negation `!`, and `+ 1`↔`- 1`. Each mutant changes one occurrence on one line.
- At most `--max-mutants` mutants per run (default 40), drawn by a deterministic hash of the result name, mutant file, line and operator, spread across files in proportion to their added lines.
- For each mutated file, the tests run are the `*.test.ts` files in the same directory. They first run on the unmutated tree; a file whose tests fail there is skipped and listed as `skipped_files`, with no mutant counted.
- A mutant is **killed** when its test command exits non-zero or times out (`--mutant-timeout`, default 120 s), and **survives** otherwise.
- After every test command, the scorer kills each process still running from the rebuilt tree. A timeout kills vitest but not its fork workers, which are reparented to init and keep running a looping mutant; left alone, they accumulate until later test runs time out on load alone and count as kills.
- Reported: `mutants`, `killed`, `timed_out` (the kills that were timeouts), `score` (killed / mutants, or `null` with no mutant), and each survivor as `{ file, line, operator }`.

The same mutants are not generated for every arm, because every arm writes different code. The score compares how well each arm's tests guard each arm's own change, which is the quality TDD and review claim to improve.

**R2 — Scope discipline (deterministic).** How closely the change stays inside the plan.

- `undeclared_source_files`: non-test files under `src/` the patch changes that no task's `**Files:**` block declares (read with `readTaskFiles` from `lib/test-strategies/task-files.mjs`).
- `other_files`: changed files outside `src/` (for example `package.json`, `jsr.json`, docs), listed, not judged: Task 5 needs two of them.
- `source_lines` and `test_lines`: lines added plus removed in non-test and test files under `src/`.
- `source_vs_upstream`: `source_lines` divided by the same count over the upstream task commits named in `probes.json`, each diffed against its first parent in the prepared cache.
- `test_to_source`: `test_lines` divided by `source_lines`.

**R3 — Blind judged quality (model calls; specified here, built later).** `judge-runs.mjs` gains `--fixture release-replay-hono`: the judge sees the anonymized patch, `release.spec.md` and a rubric adapted from `judge-rubric.md` (spec compliance, correctness and robustness, test quality, scope), with the same anonymization, trials and isolation as on `ev1`.

**R4 — Per-task paired comparison (no new data).** `--compare --fixture release-replay-hono` adds, per adev arm, the per-task fair probe rate beside `full`'s and plain's, and the count of tasks where the arm is above, level with, or below each. Eight tasks per run give more signal from the same runs than one median per run.

`score-rubrics.mjs` writes `results/<fixture>/rubrics-<iso>.json`, keyed by result file name, and records the scorer's options and the ref. `--compare` shows each arm's median R1 score and R2 figures when a rubrics file for the ref exists, the way it already shows judge means. A result that is not valid is not scored unless named explicitly.

### EV-6 becomes an EV-1 fixture

This supersedes the rev-5 amendment's "EV-6: correctness headroom" section and its Out of Scope entry "Superiority testing of `full` over `lite`. That is EV-6's job."

- EV-6 is no longer a separate harness. It is an EV-1 fixture in the release-replay format, selected with `--fixture`, and run on demand as rev 5 planned: before a change to default review rigor or a floor leg, and at milestone ship.
- Its calibration gate is unchanged: plain Claude Code scores ≤ 75% of fair hidden probes and introduces at least 30% of the upstream defects present.
- Its thresholds are superiority thresholds, evaluated by `--evaluate` for that fixture only: `full` (and `quick`) above `lite` and plain on fair probe rate, on upstream defects introduced, and on R1.
- Its source is still chosen by a research pass (`adev-plugin-ev6-correctness-headroom-5i1f`), and the fixture is specified in a later amendment. This amendment only fixes where it lives.

### Failure Modes (rows added)

| Condition | Skill Behavior | User Recovery |
|---|---|---|
| `score-rubrics.mjs` runs with no prepared cache, or the marker names a different `seed_sha` | Exits 1 with `FIXTURE_NOT_PREPARED`, as a live run does; no rubrics file is written | Run `--prepare-fixture` first |
| A run's patch does not apply to the rebuilt seed | That result is listed with `error: "patch-failed"` and no rubric values; the other results are scored | Check that the result's `fixture_cache.prepared_at` matches the cache; re-prepare if the fixture changed |
| The tests beside a mutated file fail on the unmutated tree | The file is listed in `skipped_files` and contributes no mutant | None; a run whose every file is skipped has `score: null` |
| A live run is in progress | Not detected; scoring beside it skews that run's wall clock | Score only when no live run is going |
| The machine is loaded while scoring | Test runs slow down and mutants time out; each timeout counts as a kill and raises the score | Check each result's `timed_out` and each arm's total in the summary; re-score on an idle machine when they are well above zero |

### Acceptance Criteria

- [ ] `score-rubrics.mjs --fixture release-replay-hono --ref <sha>` writes a rubrics file with R1 and R2 for every valid result at that ref, and `--dry-run` lists each result's mutant count with no test run.
- [ ] Mutant generation, sampling, R2 counting and the score are covered by fixture-free unit tests, including: no mutant inside a string literal, comment or type-only line; sampling is deterministic for the same inputs; a skipped file contributes no mutant.
- [ ] `--compare --fixture release-replay-hono` shows R1 and R2 per arm when a rubrics file for the ref exists, and R4 always.
- [ ] R3 is built behind `judge-runs.mjs --fixture release-replay-hono`.
- [ ] The rev-5 amendment's EV-6 section and Out of Scope entry carry a pointer to this amendment.

### Out of Scope

- Gating on any rubric. Thresholds come after the recorded runs are scored.
- Choosing or building the EV-6 fixture.
- Rubrics for `ev1`, whose probes, judge and seeded defects already sit at the ceiling.
