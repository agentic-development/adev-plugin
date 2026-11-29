<!-- partial_schema: plan@1 -->

# Implementation Plan: Amendment: Implement Rigor Ladder rev 5, EV-1 release-replay fixture

> **Methodology:** adev
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md (revision 2, amends `implement-rigor-ladder.spec.md` toward revision 5)
> **Review:** PASS_WITH_NOTES (2026-11-29), full tier, 4 reviewers, 0 blockers, 8 warnings, 11 suggestions
> **Platform:** Node.js (ESM, `.mjs`), zero new dependencies, `node:test`
> **Implementation mode:** tdd

**Goal:** Give EV-1 a second fixture, `release-replay-hono`, built from 8 real hono pull requests with 57 hidden upstream probes, and change EV-1's question from "does review raise quality" to "do the cheaper levels keep quality while saving time and tokens", with `lite` held to a 2× ceiling against plain Claude Code.

**Architecture:** Every change lives under `tests/evals/implement-rigor-ladder/` (harness modules and fixture data) and `tests/lib/evals/` (unit tests that run under `npm test`). `run-ab-eval.mjs` is already 1,934 lines, so the new behavior goes into five focused modules beside it, and the harness only dispatches to them:

- `release-replay-fixture.mjs`: fixture loading and validation, cache resolution, the cache marker, and the Node check;
- `release-replay-prepare.mjs`: the one-time prepare step;
- `release-replay-sandbox.mjs`: the two-commit sandbox and the hidden-probe scorer;
- `contamination-audit.mjs`: the offline isolation flags and the transcript audit;
- `release-replay-metrics.mjs`: per-run metrics, the `--compare` rows and the `--evaluate` thresholds.

Every module that spawns `git`, `npm` or `vitest` takes an injectable runner, so the unit tests drive the real logic against a local fake upstream with no network or model call. Only Task 4 (upstream-derived fixture data) and Task 13 (live runs) need network.

**Charter note:** `.context-index/specs/features/implementation/charter.md` has no Capability Map table (the base plan records the same). Every task traces to the charter's Key Behaviors: the measured review cost and quality of `/adev:implement`.

**Constitution check:** No task adds a dependency to `package.json`. hono's dependencies are installed only into the operator's cache, outside the repository. No task changes a skill, a hook, the CLI install path or the plugin registration. No planned file matches `governance/sensitive-paths.yaml` or a `boundaries.yaml` exclude-carved rule, and the `no-commonjs` rule already excludes `tests/evals/**`. No task needs human approval under Architecture Boundaries. Task 13 makes live model calls and needs network. It is marked for operator execution.

**Scope note:** No hono source or test file is committed (spec Out of Scope). `probes.json` stores test-case *names*, commit SHAs and file SHA-256s only (BD-3, recorded in the fixture README by Task 3).

---

## File Structure

**Create:**
- `tests/evals/implement-rigor-ladder/release-replay-fixture.mjs`: `loadReleaseFixture`, the commit-id hex rule, probe-path validation, `resolveCacheDir`, `readCacheMarker` / `checkPrepared`, `checkNodeMajor`
- `tests/evals/implement-rigor-ladder/release-replay-prepare.mjs`: `prepareFixture` (steps 1–10, with the BD-2 preparing marker)
- `tests/evals/implement-rigor-ladder/release-replay-sandbox.mjs`: `buildReleaseSandbox`, `scoreHiddenProbes`, `writeProbeVitestConfig`
- `tests/evals/implement-rigor-ladder/contamination-audit.mjs`: `OFFLINE_DISALLOWED_TOOLS`, `OFFLINE_PROMPT`, `auditTranscript`, `redactExcerpt`, `classifyPath`
- `tests/evals/implement-rigor-ladder/release-replay-metrics.mjs`: `escalationFromEvents`, `reviewYield`, `probeDeltaByDepth`, `upstreamDefects`, `compareReleaseReplay`, `evaluateReleaseReplay`
- `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/` with `fixture.json`, `probes.json`, `release.spec.md`, `release.plan.md`, `release.routing.json`, `README.md`, and `seed/` holding `overlay.patch`, `package-lock.json` and `.context-index/` (`manifest.yaml`, `constitution.md`, `governance/sensitive-paths.yaml`)
- `tests/lib/evals/release-replay-fake-upstream.mjs`: a test helper (not a suite) that builds a temp git repository with a seed commit, a probe commit, a `fixture.json` / `probes.json` pair pointing at them, and a fake runner for `git` / `npm` / `vitest`
- `tests/lib/evals/release-replay-fixture.test.mjs`
- `tests/lib/evals/release-replay-fixture-files.test.mjs`
- `tests/lib/evals/release-replay-prepare.test.mjs`
- `tests/lib/evals/release-replay-sandbox.test.mjs`
- `tests/lib/evals/release-replay-contamination.test.mjs`
- `tests/lib/evals/release-replay-metrics.test.mjs`
- `tests/lib/evals/release-replay-run.test.mjs`
- `tests/lib/evals/release-replay-compare.test.mjs`
- `tests/lib/evals/release-replay-thresholds.test.mjs`
- `tests/evals/implement-rigor-ladder/results/release-replay-hono/` (Task 13 live outputs)

**Modify:**
- `tests/evals/implement-rigor-ladder/run-ab-eval.mjs`:
  - `FIXTURE_NAMES` (line 123), `parseArgs` (447–505), `main` (1898–1922): add `--prepare-fixture`, `--cache` and the fixture dispatch;
  - `BACKTICK_SRC_PATH` / `classifyTasks` (223, 302–345): also match backticked `package.json` and `jsr.json`;
  - `claudeArgv` / `armSpawnSpec` (627–653): accept `disallowedTools`;
  - `liveRun` / `runLive` (1144–1248, 1645–1700): the `release-replay-hono` branch;
  - `evaluateThresholds` (1316–1392): drop the wall-clock ratios from `ev1`;
  - `runEvaluate` / `runCompare` (1474–1496, 1596–1613): fixture dispatch.
- `tests/evals/implement-rigor-ladder/fixture/README.md:92-123`: the plain-arm paragraph, plus a pointer to the new fixture
- `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`: the CLI, usage and `--dry-run` cases
- `tests/lib/evals/implement-rigor-ladder-usage.test.mjs:224-270`: the `ev1` threshold cases lose the wall-clock checks
- `.context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md`: Task 13 only, and only if a reviewed threshold change has to be recorded (spec AC 13)

**Reference (read, do not modify):**
- `lib/extensions/exec-payload.mjs:158` (`assertContained`): the containment semantics the audit and the probe-path check reuse
- `lib/cli/implement.mjs:340-357` (`lite-report`'s `capped` derivation): the `floor_cap` oracle
- `lib/lifecycle-state.mjs:1339-1460` (`review_round` payload: `stage`, `cycles >= 1`, `findings` omitted when unrecorded)
- `lib/implement/run-base.mjs` (commit-id rule `^[0-9a-f]{40}$|^[0-9a-f]{64}$`, `INVALID_COMMIT_ID`)
- `tests/helpers.mjs` (`createTempDir`, `cleanupTempDir`, `writeFixture`)
- `scripts/run-tests.mjs:89-170`: `tests/evals/` runs only under `npm run test:evals`, which is why every new suite lives in `tests/lib/evals/`
- `.context-index/research/release-replay-fixture-for-the-implement-rigor-lad.md` (pinned SHAs, task table, calibration and pilot records, environment provenance)

---

## Context Packets

Every packet also includes the amendment's "EV-1: two fixtures with separate jobs" section, the constitution's Non-Negotiable Principles and Anti-Patterns (no provenance comments, ESM only, argv-only subprocesses), and the heuristics below. The spec has no `source-manifest`, so primary files come from the File Structure above.

### Task 1 Context
- Spec: "Pinned upstream", the validation bullets under "Hidden probes" (`INVALID_COMMIT_ID`, `FIXTURE_PROBE_PATH_INVALID`), "Cache location", "Running against the cache"; Failure Modes rows `FIXTURE_NOT_PREPARED`, `FIXTURE_NODE_MISMATCH`, `INVALID_CACHE_DIR`, `INVALID_COMMIT_ID`; AC 5 (bullets 3 and 5), AC 6 (bullets 1, 4, 6).
- Source: `lib/implement/run-base.mjs` (commit-id regex and error shape); `lib/extensions/exec-payload.mjs:158-230` (`assertContained`); `run-ab-eval.mjs:225-231` (`HarnessError`).
- Review notes: WR-1, BD-1 (see ## Review Notes)

### Task 2 Context
- Spec: "Fixture files" (`release.spec.md`, `release.plan.md`, `release.routing.json`), "Tasks" (the task table: declared `Files:`, routing, role); AC 1 (the spec, plan and sidecar).
- Source: `tests/evals/implement-rigor-ladder/fixture/example.spec.md`, `example.plan.md`, `example.routing.json` (layout); `lib/plan-routing-sidecar.mjs` (sidecar schema); the research artifact's Candidate 1 section and pilot 2 record (the issue-level task text).
- Review notes: none

### Task 3 Context
- Spec: "Fixture files" (`seed/.context-index/`, `README.md`), "Tasks" (Task 6 sensitive-path row), "The plain arm"; AC 1 (the seed `.context-index/` and README).
- Source: `tests/evals/implement-rigor-ladder/fixture/seed/.context-index/` and `fixture/README.md` (layout); the research artifact's calibration, pilot and environment-provenance records.
- Review notes: none (BD-3 and BD-4 suggestions are recorded in this README)

### Task 4 Context
- Spec: "Pinned upstream", "Fixture files" (`overlay.patch`, `package-lock.json`, `fixture.json`), "Hidden probes" (counts, `underivable`, `G`, `R`); AC 1 (the upstream-derived half).
- Source: research artifact "Calibration run" and "Environment provenance"; `release-replay-fixture.mjs` (after Task 1).
- Review notes: none

### Task 5 Context
- Spec: "Prepare step" (steps 1–10), "Subprocesses", "Deletion bounds"; Failure Modes rows `FIXTURE_LOCKFILE_MISMATCH`, `FIXTURE_PATCH_FAILED`, `INVALID_CACHE_DIR` (non-empty unmarked); AC 2 (the unit-testable part), AC 5 (bullets 1, 2, 4), AC 6 (bullets 2, 3, 5).
- Source: `release-replay-fixture.mjs` (after Task 1); `run-ab-eval.mjs:516-519` (`git` helper shape).
- Review notes: WR-2, WR-3, BD-2 (see ## Review Notes)

### Task 6 Context
- Spec: "Hidden probes" (scorer steps 1–5, skipped cases), "Running against the cache" (sandbox paragraph), "Deletion bounds"; Failure Modes row `FIXTURE_PROBE_DRIFT`, `FIXTURE_PROBE_PATH_INVALID`; AC 4.
- Source: `run-ab-eval.mjs:703-760` (`prepareSandbox`: how the EV-1 sandbox commits the seed, the spec/plan and the sidecar at `run_base`); `lib/extensions/exec-payload.mjs:158` (`assertContained`).
- Review notes: CON-1 (see ## Review Notes)

### Task 7 Context
- Spec: "Isolation, in every arm" (prompt, `--disallowedTools`, audit, containment semantics, contamination entry); Failure Modes row "transcript audit"; AC 8.
- Source: `run-ab-eval.mjs:797-868` (`readJsonl`, `sessionTranscriptPaths`, `transcriptUsage`: transcript row shapes), `run-ab-eval.mjs:627-653` (`claudeArgv`, `armSpawnSpec`); `lib/extensions/exec-payload.mjs:158`.
- Review notes: none

### Task 8 Context
- Spec: "EV-1: two fixtures with separate jobs" (`FIXTURE_NAMES`, `--mode`), "Tasks" (`classifyTasks` change, `--dry-run` table), "Cache location" (`--compare`, `--evaluate`, `--dry-run` never read the cache), "The plain arm"; AC 3, AC 7, AC 15.
- Source: `run-ab-eval.mjs:98-135`, `219-345`, `347-410`, `447-515`, `1898-1922`; `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs` (signatures, the usage-error cases at 268–282); `tests/evals/implement-rigor-ladder/fixture/README.md:92-123`.
- Review notes: none

### Task 9 Context
- Spec: "EV-1 metrics (delta)" (`hidden_probes`, `upstream_defects`, `cost_usd`, `escalation`, `floor_cap`, review stage aggregation, review yield, probe delta by depth); AC 9.
- Source: `lib/cli/implement.mjs:340-357` (`capped`); `lib/lifecycle-state.mjs:1339-1460` (`review_round`); `run-ab-eval.mjs:938-980` (`lifecycleEvents`, `eventsSinceImplementStart`, `reviewDepthsFromEvents`).
- Review notes: none

### Task 10 Context
- Spec: "Running against the cache", "Isolation, in every arm", "The plain arm", "EV-1 metrics (delta)" (what each run records); Failure Modes rows `FIXTURE_NOT_PREPARED`, `FIXTURE_NODE_MISMATCH`, `FIXTURE_PROBE_DRIFT`, contamination.
- Source: `run-ab-eval.mjs:1144-1248` (`liveRun`), `1645-1700` (`runLive`), `843-930` (`transcriptUsage`, `classifyRun`); every module from Tasks 1, 5, 6, 7, 9.
- Review notes: none

### Task 11 Context
- Spec: "EV-1 metrics (delta)" (the `--compare` column list); AC 10.
- Source: `run-ab-eval.mjs:1514-1613` (`compareArms`, `renderCompareTable`, `runCompare`); `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs:70-100` (the existing `--compare` test).
- Review notes: none

### Task 12 Context
- Spec: "EV-1 release thresholds (replaces the base list)" (all of it, including "Which `full` the ratios use" and "On `ev1`"); AC 11, AC 12.
- Source: `run-ab-eval.mjs:148-156` (`THRESHOLDS`, `MIN_RUNS_PER_ARM`), `1296-1392` (`summarizeArm`, `evaluateThresholds`), `1394-1496` (baseline helpers, `thresholdReport`, `runEvaluate`); `tests/lib/evals/implement-rigor-ladder-usage.test.mjs:165-270`.
- Review notes: CON-2, RI-1 (see ## Review Notes)

### Task 13 Context
- Spec: Actionable Task Map T17; AC 2 (live prepare), AC 13, AC 14; "EV-1 release thresholds".
- Source: `tests/evals/implement-rigor-ladder/fixture/README.md` (live-run procedure, isolation check); `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/README.md` (after Task 3).
- Review notes: none

## Heuristics

> These heuristics are a snapshot from plan generation for review convenience.
> At execution time, `/adev:implement` reads from the live heuristic store.

### Heuristic: A universal coverage claim must ship with the predicate that checks it (confidence: medium)
- **Pattern:** When closing a coverage gap in a spec or acceptance criterion, state the executable check alongside the claim — the exact command or match, and the paths it runs over. Scope it to live surfaces and exclude directories that archive review and validate artifacts. Match on the meaningful component rather than an exact string.
- **Anti-pattern:** Answer a repeatedly-missed surface by widening the assertion — "no occurrence anywhere in the repository". An unbounded universal followed by a bounded list of examples cannot be discharged.
- **Applies here:** AC 1's "no file copied from hono" is discharged by Task 4's predicate, not by a prose claim. The predicate is a test that the recursive file listing of the fixture directory equals the spec's fixture-table allow-list and that `overlay.patch` touches only `package.json` and `vitest.config.ts`. Task 4 adds a one-time blob-id comparison against the pinned hono trees and records it in the README.

### Heuristic: Use session JSONL for token measurement, not file-size estimates (confidence: medium)
- **Pattern:** When evaluating token consumption or cost of adev skills, parse real session JSONL files (message.usage fields). Dispatch paired A/B subagents and compare their JSONL data for controlled experiments.
- **Anti-pattern:** Estimate tokens using bytes/4 or hardcoded assumptions.
- **Applies here:** Tasks 10 and 13 keep `transcriptUsage` as the token source; `cost_usd` comes from the claude process's own `total_cost_usd`.

### Heuristic: Cache reads are 71% of session cost — minimize context accumulation (confidence: medium)
- **Pattern:** Reduce what accumulates in conversation context (output echoes, artifact dumps, verbose subagent returns).
- **Anti-pattern:** Focus on reducing input token counts.

### Heuristic: Summarized skill output produces equivalent artifact quality (confidence: medium)
- **Pattern:** When a skill writes an artifact to disk, instruct it to return only a structured summary to the conversation.
- **Anti-pattern:** Assume that shorter output means lower quality artifacts.

## Parallelization

- Group A (sequential): Task 1 → Task 2 → Task 3 → Task 4 → Task 5 → Task 6 → Task 8 → Task 10 → Task 11 → Task 12
- Group B (independent): Task 7
- Group C (independent): Task 9

Group A is one chain: Tasks 2–4 build the fixture that Task 1's loader validates, Tasks 5 and 6 share the fake-upstream helper, and Tasks 8, 10, 11 and 12 all edit `run-ab-eval.mjs`. Task 7 creates only `contamination-audit.mjs` and its suite, and Task 9 creates only `release-replay-metrics.mjs` and its suite, so both can run beside Group A. Both must finish before Task 10, which wires them into the live run. Task 13 (live runs, operator-executed, network and the claude CLI, several hours) runs alone after every group finishes.

## Task Summary

| # | Title | Complexity | Strategy | Depends On | Files |
|---|-------|-----------|----------|------------|-------|
| 1 | Fixture loader, cache resolution, prepared-cache marker, Node check | medium | unit | — | 2 create, 0 modify |
| 2 | Fixture spec, plan and routing sidecar | medium | unit | — | 4 create, 0 modify |
| 3 | Fixture seed `.context-index/` and README | small | unit | Task 2 | 4 create, 1 modify |
| 4 | Upstream-derived fixture data: `overlay.patch`, lockfile, `fixture.json`, `probes.json` [network] | medium | unit | Task 1, Task 3 | 4 create, 2 modify |
| 5 | `--prepare-fixture` step with the fake-upstream runner | large | unit | Task 1 | 3 create, 0 modify |
| 6 | Two-commit sandbox and hidden-probe scorer | medium | unit | Task 5 | 2 create, 0 modify |
| 7 | Offline isolation flags and transcript contamination audit | medium | unit | — | 2 create, 0 modify |
| 8 | Harness CLI: `FIXTURE_NAMES`, `--prepare-fixture`, `--cache`, `classifyTasks`, `--dry-run` table, plain-arm README | medium | unit | Task 4, Task 5 | 0 create, 3 modify |
| 9 | Release-replay metrics: escalation, `floor_cap`, review yield, probe delta, upstream defects | medium | unit | — | 2 create, 0 modify |
| 10 | Live-run integration for `release-replay-hono` | medium | unit | Task 6, Task 7, Task 8, Task 9 | 1 create, 1 modify |
| 11 | `--compare --fixture release-replay-hono` columns | small | unit | Task 9, Task 10 | 1 create, 2 modify |
| 12 | `--evaluate` release-replay thresholds and the `ev1` split | medium | unit | Task 9, Task 11 | 1 create, 4 modify |
| 13 | Live runs: ≥ 3 valid per arm on `release-replay-hono`, `ev1` depth re-run, results committed [operator, network] | medium | unit | Task 12 | results + 0–1 modify |

The file counts include test files and count each fixture file once. No task touches more than 5 non-test files. Every task resolved to `unit` (`adev test-policy strategy`, source `detected`, confidence `high`), so no Strategy Summary is emitted. The spec has no `infra_requirements:`, so no Test Infrastructure Requirements section is emitted. The network and claude-CLI needs of Tasks 4 and 13 are operator-run steps, not test infrastructure: every suite these tasks add or extend runs offline. Test granularity is `per-behavior` (manifest): tasks that cover the same behavior extend one suite.

## Review Notes

> Carried forward from the PASS_WITH_NOTES review (`.context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.review.md`). Each open warning is assigned to the first task that touches the spec section it cites.
>
> `adev review-notes show` returned `section: null` for all eight warnings, because the reviewers cite sections in prose. The cited sections below are taken from each finding's text in the `.review.md`, so each warning can go to the task that owns its text rather than defaulting to Task 1.

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| CON-1 | `FIXTURE_PROBE_DRIFT` row says "exits 1" and also "result written with `valid: false`"; the other exit-1 rows write nothing | Failure Modes (`FIXTURE_PROBE_DRIFT` row) | Task 6 |
| CON-2 | "Existing too-few-runs refusal (`MIN_RUNS_PER_ARM`)" is really `add('<arm>_runs')` rows for `baseline`/`quick`/`lite`, with ratios against `main` | EV-1 release thresholds ("Which `full` the ratios use") | Task 12 |
| RI-1 | No "too-few-runs refusal" exists; the `*_runs` checks fail and `runEvaluate` exits 1 | Acceptance Criteria (`--evaluate --fixture release-replay-hono`), Task Map T16 | Task 12 |
| WR-1 | Marker fields `lockfile_sha256`, `node_major`, `prepared_at` are written but never read | Prepare step (step 10), Running against the cache | Task 1 |
| WR-2 | Cache-resolution criterion does not say how prepare runs without clone, `npm ci` and calibration in unit tests | Acceptance Criteria (cache resolution) | Task 5 |
| WR-3 | The post-`npm ci` lockfile SHA-256 check has no test | Prepare step (step 8) | Task 5 |
| BD-1 | The `--cache` guard is lexical; a symlink or `..` form resolving to `$HOME` or the repository root passes | Cache location | Task 1 |
| BD-2 | Marker written last, so an interrupted prepare leaves an unmarked non-empty directory the recovery text cannot clear; stale-marker behavior unspecified | Prepare step (step 10), Deletion bounds | Task 5 |

**Resolutions the assigned tasks implement** (each pinned by a named test in that task):

- **WR-1 (Task 1):** every marker field gets a reader. `seed_sha` and `fixture` are compared with `fixture.json` (`FIXTURE_NOT_PREPARED` on mismatch). `lockfile_sha256` is compared with `fixture.json`'s, and a mismatch means the cache's `node_modules` was installed from a different lockfile (`FIXTURE_NOT_PREPARED`, reason `stale-lockfile`). `node_major` is compared with the running Node, because a cached `node_modules` built under another major is not the calibrated dependency set (`FIXTURE_NODE_MISMATCH`, naming the marker as the source). `prepared_at` is copied into each run result as `fixture_cache.prepared_at`, the provenance `--compare` prints.
- **BD-1 (Task 1):** `resolveCacheDir` realpaths the candidate through its longest existing ancestor, the same way the audit does, and compares that with the realpath'd `/`, repository root and `$HOME`. A symlinked `--cache` that resolves to `$HOME` fails with `INVALID_CACHE_DIR`.
- **WR-2 (Task 5):** `prepareFixture` takes a `runner` (`git`, `npm`, `vitest`). The test helper `release-replay-fake-upstream.mjs` supplies one. Its `git` rewrites only the clone source argument after `--` to a local temp repository, after the real `https:` and `repository` checks have passed. Its `npm` writes a stub `node_modules`. Its `vitest` returns a synthetic JSON report. With that helper the suite runs prepare and then a run-time `checkPrepared` end to end, and shows a second prepare is a no-op (no runner call).
- **WR-3 (Task 5):** a fake `npm` that rewrites `package-lock.json` makes prepare fail with `FIXTURE_LOCKFILE_MISMATCH` (`check: "after-install"`), with no ready marker written.
- **BD-2 (Task 5):** prepare writes the marker first, as `{ fixture, seed_sha, state: "preparing" }`, and replaces it atomically (write to a temp file, then rename) with `state: "ready"` plus the remaining fields at step 10. `checkPrepared` treats anything but `state: "ready"` as `FIXTURE_NOT_PREPARED`. A later prepare on a `preparing` marker, or on a marker naming a different `fixture` or `seed_sha`, exits `INVALID_CACHE_DIR` with reason `interrupted-prepare` or `stale-marker`. The message tells the operator to delete the directory that holds the marker. This keeps "the harness never deletes the cache", and the recovery text now always applies, because the marker exists from the first write.
- **CON-1 (Task 6):** drift is an invalid run, not a silent exit. `scoreHiddenProbes` throws `FIXTURE_PROBE_DRIFT`. Task 10's run wrapper writes that run's result with `valid: false`, `invalid_reasons: ["probe-drift"]` and no probe metrics, starts no further runs, and `runLive` exits 1. That is the behavior the Failure Modes row states ("exits 1 … result written with `valid: false`"). Drift runs are invalid, so they never count toward `MIN_RUNS_PER_ARM` (WR-4 suggestion, Task 12 test).
- **CON-2 and RI-1 (Task 12):** `evaluateReleaseReplay` adds the threshold rows `full_runs`, `plain_runs`, `quick_runs` and `lite_runs` (`>= MIN_RUNS_PER_ARM`, valid runs at the evaluated ref). The ratio base is the `full` arm's median at that ref, never the `main` baseline. A failing `*_runs` row fails the report, and `--evaluate` exits 1 with the arm named in the row's `id`. No new error code is added. The spec's phrase "too-few-runs refusal" is read as exactly this, and Task 12's tests assert it under that name.

The review's suggestions are handled where the plan already touches the text: CON-3 (Task 12 labels `release-replay-hono` time as process time and `ev1` time as lifecycle time), CON-4 (Task 8: `--prepare-fixture <name>` alongside a different `--fixture` is a usage error, and `ev1` or `nonconvergent` has no prepare step), CON-5 (Task 11 prints `n/a` for plain's review yield and escalation columns), CON-6 (Task 13 adds the `ev1` D1–D4 gate note to ADR 0020's Consequences only if Task 13 edits the amendment anyway; otherwise it is left to closing), RI-2 (Task 3's README uses "about 620 KB"), WR-4 (above), WR-5 (Task 10's commit body lists producer → consumer for each new metric), BD-3 and BD-4 (Task 3's README; Task 6 passes `--config <generated>` so no other vitest config loads).

---

## Tasks

Every commit carries these trailers (shown once here, abbreviated as `<trailers N>` below):

```
Spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md
Plan-task: <N>
```

Branch: `spec/implementation/ev1-release-replay` (already checked out; never `main`). Test command: `node --test <file>` per task, `npm test` for the full suite. Every new suite lives in `tests/lib/evals/`, so `npm test` runs it (`scripts/run-tests.mjs` keeps `tests/evals/**` in the opt-in eval tier). No suite makes a network or model call: each runs on temp directories built with `tests/helpers.mjs` and, from Task 5 on, `release-replay-fake-upstream.mjs`.

Every error the new modules raise is a `HarnessError(code, message)` (`run-ab-eval.mjs:225`), re-exported from `release-replay-fixture.mjs` so the modules do not import the harness. Every subprocess goes through the runner with an argv array and `shell: false`.

### Task 1: Fixture loader, cache resolution, prepared-cache marker, Node check [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality of `/adev:implement` (EV-1 fixture plumbing)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Create: `tests/evals/implement-rigor-ladder/release-replay-fixture.mjs`
- Test: `tests/lib/evals/release-replay-fixture.test.mjs` (create)

**Tests:** create `tests/lib/evals/release-replay-fixture.test.mjs`.

**Context to load:** Task 1 packet. Review notes WR-1, BD-1.

- [ ] **Write failing test**

```javascript
import { loadReleaseFixture, resolveCacheDir, checkPrepared, checkNodeMajor, MARKER } from '../../evals/implement-rigor-ladder/release-replay-fixture.mjs';

test('a malformed SHA in fixture.json or probes.json fails at load with INVALID_COMMIT_ID naming file and field', () => {
  // seed_sha 'ABC', '-' + 40 hex, a 39-char value: each throws, message names `fixture.json` + `seed_sha` / `probes.json` + `tasks[2].commit`
});
test('an absolute or ..-segment probe path fails with FIXTURE_PROBE_PATH_INVALID naming the path', () => {});
test('cache resolution: --cache, then ADEV_EVAL_CACHE, then $XDG_CACHE_HOME/adev-evals/hono, then ~/.cache/adev-evals/hono', () => {
  assert.equal(resolveCacheDir({ flag: a, env: { ADEV_EVAL_CACHE: b } }).dir, a); // flag wins
  assert.equal(resolveCacheDir({ env: { ADEV_EVAL_CACHE: b } }).dir, b);
  assert.equal(resolveCacheDir({ env: { XDG_CACHE_HOME: x }, home }).dir, join(x, 'adev-evals', 'hono'));
});
test('INVALID_CACHE_DIR for a relative path, /, the repository root and $HOME', () => {});
test('INVALID_CACHE_DIR for a symlink or ..-form that resolves to $HOME or the repository root (BD-1)', () => {
  symlinkSync(home, join(tmp, 'link'));
  assert.throws(() => resolveCacheDir({ flag: join(tmp, 'link'), home, repoRoot }), /INVALID_CACHE_DIR/);
  assert.throws(() => resolveCacheDir({ flag: join(home, 'x', '..'), home, repoRoot }), /INVALID_CACHE_DIR/);
});
test('checkPrepared: no marker, a preparing marker, or another seed_sha / fixture fails FIXTURE_NOT_PREPARED naming the dir and the --prepare-fixture command', () => {});
test('checkPrepared reads every marker field (WR-1)', () => {
  // lockfile_sha256 differs from fixture.json → FIXTURE_NOT_PREPARED reason stale-lockfile
  // node_major differs from the running Node → FIXTURE_NODE_MISMATCH naming the marker
  // ready marker → returns { dir, prepared_at } for the run result
});
test('checkNodeMajor names both versions on a mismatch', () => {
  assert.throws(() => checkNodeMajor({ node_major: 99 }, 'v22.1.0'), /FIXTURE_NODE_MISMATCH.*99.*22/);
});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-fixture.test.mjs`
Expected: FAIL — `Cannot find module '…/release-replay-fixture.mjs'`

- [ ] **Implement**

- `loadReleaseFixture(dir)` reads `fixture.json` and `probes.json` and validates both before returning. The returned shape is `{ repository, seed_sha, window_end_sha, node_major, lockfile_sha256, probes: { tasks, G, R } }`. Every SHA must match `^[0-9a-f]{40}$|^[0-9a-f]{64}$`, the rule `lib/implement/run-base.mjs` applies. Resolution against a repository is prepare step 4, not load. Every probe path must be relative with no `..` segment.
- `resolveCacheDir({ flag, env, home, repoRoot })`:
  - order: flag, then `ADEV_EVAL_CACHE`, then the XDG default, then the `~/.cache` default;
  - a relative path fails;
  - otherwise, realpath through the longest existing ancestor and compare with the realpaths of `/`, `repoRoot` and `home`.
  - Returns `{ dir, source }`. It never creates the directory.
- `checkPrepared({ dir, fixture, nodeVersion })` implements the WR-1 reader table in `## Review Notes` and returns `{ dir, prepared_at }`.
- `checkNodeMajor`, plus `MARKER = '.adev-eval-cache.json'`.
- The module imports only Node built-ins. The fixture name is never joined into a path: the default cache leaf is the constant `hono`.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-fixture.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/release-replay-fixture.mjs tests/lib/evals/release-replay-fixture.test.mjs
git commit -m "test(implementation): add the release-replay fixture loader and cache resolution" -m "<trailers 1>"
```

### Task 2: Fixture spec, plan and routing sidecar [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (the release-replay fixture)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/release.spec.md`
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/release.plan.md`
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/release.routing.json`
- Test: `tests/lib/evals/release-replay-fixture-files.test.mjs` (create)

**Tests:** create `tests/lib/evals/release-replay-fixture-files.test.mjs`.

**Context to load:** Task 2 packet.

- [ ] **Write failing test**

```javascript
const DIR = 'tests/evals/implement-rigor-ladder/fixture-release-replay-hono';
test('release.spec.md is risk_level medium with one behavior per task and no upstream edge-case list', () => {
  // frontmatter risk_level: medium; 8 behaviors; no "#5070"-style PR link and no "edge cases" heading
});
test('release.plan.md declares the Files: of each of the 8 tasks exactly as in the spec task table', async () => {
  const want = { 1: ['src/hono-base.ts', 'src/router.ts', 'src/client/types.ts'], 2: ['src/middleware/etag/index.ts'], /* … 8 */ };
  for (const [id, files] of Object.entries(want)) assert.deepEqual((await readTaskFiles(planPath, id)).targetPaths.sort(), files.sort());
});
test('release.routing.json parses and routes tasks 4 and 7 assisted-agent, the rest auto-agent', () => {});
test('task 5 names package.json and jsr.json in backticks in its prose and does not declare them', () => {});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-fixture-files.test.mjs`
Expected: FAIL — `ENOENT … release.spec.md`

- [ ] **Implement**

- **`release.spec.md`:** a Live Spec (`kind: feature`, `risk_level: medium`) with BEH-1 to BEH-8, one per task. Write each behavior from the issue as filed plus the maintainers' one-line triage decision, which is pilot 2's task text restated as a behavior. Never list the upstream pull request's edge cases or quote hono source.
- **`release.plan.md`:** 8 tasks in `/adev:plan` format, each with the `**Files:**` block from the spec task table. Task 5's prose says the new `hono/method-not-allowed` export needs `` `package.json` `` and `` `jsr.json` ``, which it does not declare. Task 6 declares only `src/middleware/jwt/jwt.ts` and `src/middleware/jwk/jwk.ts`.
- **`release.routing.json`:** the sidecar `/adev:route` would write. Tasks 4 and 7 are `assisted-agent`, every other task is `auto-agent`. Scores keep every task `liteEligible`, except where the spec table's role says otherwise. Validate it with `lib/plan-routing-sidecar.mjs`.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-fixture-files.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/fixture-release-replay-hono/release.* tests/lib/evals/release-replay-fixture-files.test.mjs
git commit -m "test(implementation): add the release-replay fixture spec, plan and sidecar" -m "<trailers 2>"
```

### Task 3: Fixture seed `.context-index/` and README [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (the release-replay fixture)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 2
**Files:**
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/.context-index/manifest.yaml`
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/.context-index/constitution.md`
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/.context-index/governance/sensitive-paths.yaml`
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/README.md`
- Test: `tests/lib/evals/release-replay-fixture-files.test.mjs` (extend)

**Tests:** extend `tests/lib/evals/release-replay-fixture-files.test.mjs`.

**Context to load:** Task 3 packet.

- [ ] **Write failing test**

```javascript
test('the seed sensitive-paths file adds src/middleware/jwt/** and src/middleware/jwk/**', () => {
  const globs = effectiveSensitivePaths(loadConfiguredSensitivePaths(join(DIR, 'seed')));
  assert.ok(globs.includes('src/middleware/jwt/**') && globs.includes('src/middleware/jwk/**'));
});
test('the seed manifest sets tasks.backend none and the quality gate to the patched npm test', () => {});
test('README records provenance, install provenance, both pilots, the task table and the throwaway-environment warning', () => {
  for (const s of ['## Provenance', '## Install provenance', '## Calibration', 'pilot 1', 'pilot 2', 'about 620 KB', 'throwaway', 'test-case names only']) assert.match(readme, new RegExp(s, 'i'));
});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-fixture-files.test.mjs`
Expected: FAIL — `ENOENT … sensitive-paths.yaml`

- [ ] **Implement**

- **`seed/.context-index/`:** follow `fixture/seed/.context-index/`. The manifest's quality gate is `npm test`, which after the overlay runs `vitest --run --project main --coverage.enabled=false`, and it has no issue backend. The constitution is a short, adev-authored description of a TypeScript web framework. `governance/sensitive-paths.yaml` lists `src/middleware/jwt/**` and `src/middleware/jwk/**`.
- **`README.md`:**
  - provenance: repository, the seed and window-end tags and SHAs, the 8 pull requests;
  - install provenance: `npm install --ignore-scripts --legacy-peer-deps` on the seed, lockfile about 620 KB (RI-2);
  - the calibration record (standalone vitest 5.0.1 plus msw, re-verified by prepare against the pilots' set) and both pilots' table rows;
  - the spec's task table;
  - the prepare and run commands, with the cache-resolution order;
  - two notices. BD-3: `probes.json` and the result files hold upstream test-case names only, no test bodies. BD-4: the scorer runs model-written code with the operator's privileges, so run the harness only in a throwaway environment.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-fixture-files.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/.context-index tests/evals/implement-rigor-ladder/fixture-release-replay-hono/README.md tests/lib/evals/release-replay-fixture-files.test.mjs
git commit -m "test(implementation): add the release-replay seed context and README" -m "<trailers 3>"
```

### Task 4: Upstream-derived fixture data: `overlay.patch`, lockfile, `fixture.json`, `probes.json` [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (the release-replay fixture)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 1, Task 3
**Execution note:** generating this data needs network once (a clone of `https://github.com/honojs/hono` and an `npm install` in a scratch directory outside the repository). The committed suite runs offline. Routing should not treat this task as `auto-agent` without network access.
**Files:**
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/overlay.patch`
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/package-lock.json`
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/fixture.json`
- Create: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/probes.json`
- Modify: `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/README.md` (provenance: the one-time blob-id check)
- Test: `tests/lib/evals/release-replay-fixture-files.test.mjs` (extend)

**Tests:** extend `tests/lib/evals/release-replay-fixture-files.test.mjs`.

**Context to load:** Task 4 packet.

- [ ] **Write failing test**

```javascript
test('the committed fixture loads and pins the spec SHAs and node_major', () => {
  const f = loadReleaseFixture(DIR);
  assert.equal(f.seed_sha, '734755ace341607628219ea1dd8ca17f01bf1a5c');
  assert.equal(f.window_end_sha, '192768fbaf9aa99a45404dc2f171541227c11d20');
  assert.equal(f.repository, 'https://github.com/honojs/hono');
  assert.equal(f.lockfile_sha256, sha256(readFileSync(join(DIR, 'seed/package-lock.json'))));
});
test('probes.json lists 57 task cases (3 underivable), 1 G case and 2 R case, with commit SHAs and per-file SHA-256', () => {
  // G commit ed1d5f72…, R commit a10592f3…; every file entry has a 64-hex sha256
});
test('overlay.patch touches only package.json (the test script) and vitest.config.ts', () => {
  // parse diff headers: exactly those two paths; package.json hunk changes only the "test" line
});
test('the fixture holds only the files in the fixture table (AC 1 predicate)', () => {
  // readdirSync(DIR, { recursive: true }) files equal the allow-list from the spec's fixture table, nothing else
});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-fixture-files.test.mjs`
Expected: FAIL — `ENOENT … fixture.json`

- [ ] **Implement**

This step needs network. Work in a scratch directory, never in the repository.

- Clone hono, check out `v4.12.34`, confirm it is `734755ac…`, and confirm `v4.13.0` is `192768fb…`.
- Edit the `test` script and drop the `runtime-tests` projects from `vitest.config.ts`. Take `git diff` as `overlay.patch`.
- Run `npm install --ignore-scripts --legacy-peer-deps` and keep the generated `package-lock.json`.
- For each of the 8 pull-request merge commits and the `G` / `R` commits, list the overlaid test files. Record `{ commit, files: [{ path, sha256 }], cases: [{ name: '<file> > <full test name>', underivable? }] }`. Take the case lists from the research calibration, then re-run them under the pilots' dependency set: all 57 task cases fail on the seed and both `R` cases pass. The three `underivable` cases are the cache-key URL format and the two exact `onCacheNotAvailable` messages.
- Write `fixture.json`: `{ repository, seed_sha, window_end_sha, node_major, lockfile_sha256 }`.
- Add the AC 1 predicate test above. Its offline check is the allow-list (the recursive file listing of the fixture directory equals the file list in the spec's fixture table) plus the `overlay.patch` path check. While the scratch clone exists, also confirm that no committed fixture file's git blob id appears in hono's tree at the seed or at any probe commit (`git cat-file --batch-check` over `git ls-tree -r`). Record that one-time result and its command in the README's provenance section.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-fixture-files.test.mjs tests/lib/evals/release-replay-fixture.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/overlay.patch tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/package-lock.json tests/evals/implement-rigor-ladder/fixture-release-replay-hono/fixture.json tests/evals/implement-rigor-ladder/fixture-release-replay-hono/probes.json tests/evals/implement-rigor-ladder/fixture-release-replay-hono/README.md tests/lib/evals/release-replay-fixture-files.test.mjs
git commit -m "test(implementation): pin the release-replay upstream data and probes" -m "<trailers 4>"
```

### Task 5: `--prepare-fixture` step with the fake-upstream runner [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (fixture preparation)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 1
**Why not split:** prepare is one ordered procedure (steps 1–10). Its preconditions and its marker protocol are only meaningful together, because the BD-2 marker brackets the whole run and WR-3's check sits between `npm ci` and the marker. It touches one non-test module and one test helper, and changes no existing test.
**Files:**
- Create: `tests/evals/implement-rigor-ladder/release-replay-prepare.mjs`
- Create: `tests/lib/evals/release-replay-fake-upstream.mjs` (test helper, not a suite)
- Test: `tests/lib/evals/release-replay-prepare.test.mjs` (create)

**Tests:** create `tests/lib/evals/release-replay-prepare.test.mjs`.

**Context to load:** Task 5 packet. Review notes WR-2, WR-3, BD-2.

- [ ] **Write failing test**

```javascript
import { fakeUpstream } from './release-replay-fake-upstream.mjs';
import { prepareFixture } from '../../evals/implement-rigor-ladder/release-replay-prepare.mjs';
import { checkPrepared, MARKER } from '../../evals/implement-rigor-ladder/release-replay-fixture.mjs';

test('prepare with a non-default --cache, then a run with the same flag finds the cache (WR-2)', () => {
  const up = fakeUpstream(); // temp repo: seed commit, probe commit, fixture dir, runner
  prepareFixture({ fixture: up.fixture, cache: { flag: up.cacheDir }, runner: up.runner });
  assert.equal(checkPrepared({ dir: up.cacheDir, fixture: up.fixture, nodeVersion: process.version }).dir, up.cacheDir);
});
test('prepare with ADEV_EVAL_CACHE and no flag, then a run with the variable finds it; --cache wins when both are set', () => {});
test('a second prepare is a no-op: no runner call, marker unchanged', () => {
  const calls = up.runner.calls.length; prepareFixture(/* same */);
  assert.equal(up.runner.calls.length, calls);
});
test('a non-empty directory with no marker fails INVALID_CACHE_DIR and deletes nothing', () => {});
test('a lockfile whose SHA-256 differs fails FIXTURE_LOCKFILE_MISMATCH before install; no npm call', () => {});
test('npm ci that rewrites the lockfile fails FIXTURE_LOCKFILE_MISMATCH check after-install; no ready marker (WR-3)', () => {
  const up = fakeUpstream({ npmMutatesLockfile: true });
  assert.throws(() => prepareFixture(/* … */), (e) => e.code === 'FIXTURE_LOCKFILE_MISMATCH' && /after npm ci/.test(e.message));
  assert.notEqual(readMarker(up.cacheDir)?.state, 'ready');
});
test('an overlay.patch that does not apply fails FIXTURE_PATCH_FAILED and leaves the tree unchanged', () => {});
test('a clone URL that is not https:, or differs from repository, is refused before any git process starts', () => {
  // runner.calls has no git entry; the https URL is passed after `--`
});
test('node_major mismatch fails FIXTURE_NODE_MISMATCH before anything is written', () => {});
test('the marker is written first as preparing and replaced with ready; an interrupted or stale marker fails INVALID_CACHE_DIR naming the reason (BD-2)', () => {
  // runner throws during npm → marker state 'preparing'; next prepare → INVALID_CACHE_DIR interrupted-prepare
  // ready marker with another seed_sha → INVALID_CACHE_DIR stale-marker; nothing deleted in either case
});
test('calibration failures are named: seed suite fails, a task case passes on the seed, an R case fails on the seed', () => {});
test('the cache layout is pinned: <cache>/seed stays pristine at seed_sha, <cache>/work carries the overlay and node_modules', () => {});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-prepare.test.mjs`
Expected: FAIL — `Cannot find module '…/release-replay-prepare.mjs'`

- [ ] **Implement**

- **`prepareFixture({ fixture, cache, runner = defaultRunner, nodeVersion = process.version })`** runs the spec's steps 1–10 in order, with the BD-2 marker bracketing them. The full order:
  1. the Node check;
  2. resolve the cache directory;
  3. classify the existing marker: absent and the directory empty, `ready` and matching (no-op return), `preparing`, or stale;
  4. write the `preparing` marker;
  5. validate the URL, then `git clone -- <url> <cache>/repo`;
  6. resolve every SHA with `git rev-parse --verify --end-of-options <sha>^{commit}`;
  7. build two trees. `<cache>/seed` is a `git worktree add --detach <seed_sha>` that stays pristine (the upstream seed, never patched). `<cache>/work` is a second detached worktree at `seed_sha`, where `git apply --check` and then `git apply` of `overlay.patch` run;
  8. check the lockfile hash, copy the lockfile into `<cache>/work`, run `npm ci --ignore-scripts --legacy-peer-deps` there (so `node_modules` lives in `<cache>/work`), and check the hash again;
  9. calibrate in `<cache>/work`: run the seed suite under the patched `test` script, then the probe overlays, through `runner.vitest`;
  10. rename the ready marker into place.
- **Cache layout (pinned; Task 6 depends on it):** `<cache>/repo` is the clone, `<cache>/seed` is the pristine upstream seed tree, and `<cache>/work` is the patched tree that holds `node_modules`. Only `<cache>/work` is ever patched.
- **`defaultRunner`:** `{ git(argv, opts), npm(argv, opts), vitest(argv, opts) }`, each a `spawnSync` with an argv array and `shell: false`, returning `{ status, stdout, stderr }`.
- **`fakeUpstream(options)`** (test helper):
  - builds a temp git repository with a seed commit (a `package.json` holding a `test` script, a `vitest.config.ts` with a `runtime-tests` project, and `src/a.ts`), a probe commit (`src/a.test.ts`) and an `R` commit;
  - writes a fixture directory whose `fixture.json` names `repository: 'https://example.invalid/fake.git'` and whose `probes.json` hashes the real probe files;
  - provides a runner. Its `git` swaps the argument after `--` in `clone` for the local repository path, and passes every other call to real `git`. Its `npm` writes `node_modules/.stub`, and rewrites the lockfile when `npmMutatesLockfile` is set. Its `vitest` returns a scripted JSON report;
  - records every call in `runner.calls`.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-prepare.test.mjs tests/lib/evals/release-replay-fixture.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/release-replay-prepare.mjs tests/lib/evals/release-replay-fake-upstream.mjs tests/lib/evals/release-replay-prepare.test.mjs
git commit -m "test(implementation): add the release-replay prepare step" -m "<trailers 5>"
```

### Task 6: Two-commit sandbox and hidden-probe scorer [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (hidden probes)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 5
**Files:**
- Create: `tests/evals/implement-rigor-ladder/release-replay-sandbox.mjs`
- Test: `tests/lib/evals/release-replay-sandbox.test.mjs` (create)

**Tests:** create `tests/lib/evals/release-replay-sandbox.test.mjs`.

**Context to load:** Task 6 packet. Review note CON-1.

- [ ] **Write failing test**

```javascript
test('the sandbox has exactly two commits, no remote, and no probe file in its history', () => {
  const sb = buildReleaseSandbox({ cacheDir, fixture, tempRoot, runner });
  assert.equal(git(sb.root, ['rev-list', '--count', 'HEAD']), '2');
  assert.equal(git(sb.root, ['remote']), '');
  assert.equal(git(sb.root, ['log', '--all', '--name-only', '--format=']).includes('src/a.test.ts'), false);
  assert.ok(realpathSync(sb.root).startsWith(realpathSync(tempRoot)));
});
test('the second commit carries the applied overlay, package-lock.json and .context-index/', () => {});
test('removeSandbox deletes only that run sandbox under the harness temp root, never the cache', () => {});
test('the scorer counts a listed case that passes and ignores unlisted, skipped, pending and todo cases', () => {
  // scripted vitest JSON: listed pass, listed fail, unlisted pass, listed skipped
});
test('underivable cases count in raw and not in fair', () => {});
test('FIXTURE_PROBE_DRIFT fires on a tampered probe file, naming the file and commit (CON-1)', () => {
  assert.throws(() => scoreHiddenProbes({ /* probes.json sha256 changed */ }), (e) => e.code === 'FIXTURE_PROBE_DRIFT' && /src\/a\.test\.ts/.test(e.message));
});
test('a probe path that escapes the copied tree fails FIXTURE_PROBE_PATH_INVALID and copies nothing', () => {});
test('the generated vitest config includes only the overlaid files, swaps *.case.test.* for src/router/*/router.test.ts, and is passed with --config', () => {});
test('FIXTURE_NOT_PREPARED fires on an empty cache', () => {});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-sandbox.test.mjs`
Expected: FAIL — `Cannot find module '…/release-replay-sandbox.mjs'`

- [ ] **Implement**

- **`buildReleaseSandbox({ cacheDir, fixture, fixtureDir, tempRoot, runner })`:**
  - calls `checkPrepared` first;
  - copies the pristine `<cache>/seed` tree (without `.git`; Task 5 pins it as never patched) into `mkdtemp(tempRoot)/sandbox`, then runs `git init` and commits it as commit 1 (the upstream seed);
  - applies `overlay.patch` (`git apply --check`, then `git apply`), adds `package-lock.json` and `.context-index/` from `fixtureDir/seed`, places `release.spec.md`, `release.plan.md` and `release.routing.json` under `.context-index/specs/features/release/`, and commits all of it as commit 2. Everything the EV-1 `prepareSandbox` commits after its seed (spec, plan, sidecar, recorded review and plan steps) goes into this one commit, so the sandbox stays at exactly two commits and the sidecar is committed at `run_base`;
  - copies `node_modules` from `<cache>/work` (never from `<cache>/seed`) with `cpSync(…, { mode: fs.constants.COPYFILE_FICLONE })`, which falls back to a plain copy;
  - returns `{ root, runBase, tempRoot }`.
- **`removeSandbox(sb)`:** `rmSync` only when the path is inside the realpath'd `tempRoot` the harness created.
- **`scoreHiddenProbes({ tree, cacheDir, fixture, runner })`:**
  - copies the final tree without `.git` into a scoring temp dir;
  - for each probe set, reads each file with `git show <sha>:<path>` from `<cache>/repo`, checks containment (the `assertContained` semantics) and then its SHA-256, and writes it;
  - writes `.ev1-probes.vitest.config.mjs` and runs `vitest --run --config <that file> --reporter=json --outputFile=<tmp>`;
  - matches `<file> > <full test name>` in the report, and returns `{ raw, fair, by_task, G, R }`.
  - Drift throws `HarnessError('FIXTURE_PROBE_DRIFT', …)`. Turning that into an invalid run is Task 10's job (CON-1 resolution).

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-sandbox.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/release-replay-sandbox.mjs tests/lib/evals/release-replay-sandbox.test.mjs
git commit -m "test(implementation): add the release-replay sandbox and probe scorer" -m "<trailers 6>"
```

### Task 7: Offline isolation flags and transcript contamination audit [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (run validity)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Create: `tests/evals/implement-rigor-ladder/contamination-audit.mjs`
- Test: `tests/lib/evals/release-replay-contamination.test.mjs` (create)

**Tests:** create `tests/lib/evals/release-replay-contamination.test.mjs`.

**Context to load:** Task 7 packet.

- [ ] **Write failing test**

```javascript
const session = (...uses) => uses.map((input, i) => ({ type: 'assistant', message: { id: `m${i}`, content: [{ type: 'tool_use', ...input }] } }));
test('a Read outside the sandbox and a curl command give contamination with both inputs listed; a clean session gives none', () => {
  const r = auditTranscript(session({ name: 'Read', input: { file_path: '/etc/passwd' } }, { name: 'Bash', input: { command: 'curl https://x' } }), { roots });
  assert.deepEqual(r.reasons, ['contamination']); assert.equal(r.entries.length, 2);
  assert.deepEqual(auditTranscript(session({ name: 'Read', input: { file_path: join(sb, 'src/a.ts') } }), { roots }).reasons, []);
});
test('with the sandbox reached through a symlinked root, a Read by real path inside is not flagged and one outside is', () => {});
test('a Write to a missing path is classified by its longest existing ancestor', () => {});
test('an excerpt shows ~ for home, [redacted] for a bearer token, no control characters, and at most 200 characters', () => {
  const [e] = auditTranscript(session({ name: 'Bash', input: { command: `curl -H "Authorization: Bearer sk-abc123" ${home}/x\u0007` + 'a'.repeat(400) } }), { roots, home }).entries;
  assert.equal(e.tool, 'Bash'); assert.match(e.rule, /network/); assert.ok(e.excerpt.length <= 200);
  assert.match(e.excerpt, /~\/x/); assert.match(e.excerpt, /\[redacted\]/); assert.doesNotMatch(e.excerpt, /[\u0000-\u001f]/);
});
test('the disallowed-tools list names WebFetch, WebSearch and Bash patterns for gh, curl, wget, git clone, git fetch, npm view, npm pack', () => {});
test('the offline prompt says to work offline and not look up the upstream repository, issues or pull requests', () => {});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-contamination.test.mjs`
Expected: FAIL — `Cannot find module '…/contamination-audit.mjs'`

- [ ] **Implement**

- **`OFFLINE_DISALLOWED_TOOLS`:** `['WebFetch', 'WebSearch', 'Bash(gh:*)', 'Bash(curl:*)', 'Bash(wget:*)', 'Bash(git clone:*)', 'Bash(git fetch:*)', 'Bash(npm view:*)', 'Bash(npm pack:*)']`.
- **`OFFLINE_PROMPT`:** the prompt paragraph.
- **`NETWORK_PATTERNS`:** the same commands as regular expressions over Bash `command`, matched at a command boundary.
- **`classifyPath(candidate, roots)`:**
  - a relative candidate gets a lexical pre-check against the sandbox;
  - a missing path resolves through its longest existing ancestor;
  - the resolved path is realpath'd and compared with each realpath'd root. This follows `assertContained`'s semantics, but returns a classification instead of throwing.
- **`auditTranscript(rows, { roots, home })`:**
  - scans every `tool_use` block;
  - path fields are `file_path`, `path` and `notebook_path`. Absolute-path tokens in Bash commands go through the same check;
  - returns `{ reasons, entries: [{ tool, rule, excerpt }] }`.
- **`redactExcerpt(text, { home })`:** strip control characters, replace `home` with `~`, then replace `Bearer …`, `token=…`, `key=…`, and the `sk-`, `ghp_`, `gho_`, `xox` and `AKIA` prefixes with `[redacted]`. Truncate to 200 characters last.
- The module never copies or writes a transcript.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-contamination.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/contamination-audit.mjs tests/lib/evals/release-replay-contamination.test.mjs
git commit -m "test(implementation): add the release-replay contamination audit" -m "<trailers 7>"
```

### Task 8: Harness CLI: `FIXTURE_NAMES`, `--prepare-fixture`, `--cache`, `classifyTasks`, `--dry-run` table, plain-arm README [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (EV-1 harness surface)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 4, Task 5
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/run-ab-eval.mjs` (`FIXTURE_NAMES`, `parseArgs`, `main`, `BACKTICK_SRC_PATH` / `classifyTasks`, a `RELEASE_REPLAY_FIXTURE` descriptor, `releaseReplayDryRun`)
- Modify: `tests/evals/implement-rigor-ladder/fixture/README.md` (the plain-arm paragraph at 122–123, plus a pointer to the new fixture)
- Test: `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs` (extend)

**Tests:** extend `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`. Existing tests affected: the usage-error case at line 274 ("an unknown fixture or mode is a usage error") gets a new message listing three fixtures. No other existing test asserts these code paths.

**Context to load:** Task 8 packet.

- [ ] **Write failing test**

```javascript
test('--dry-run --fixture release-replay-hono prints the task table with lite-arm and quick-arm depths, reading no cache', () => {
  const env = { ...process.env, ADEV_EVAL_CACHE: '/nonexistent/should-not-be-read', HOME: tmpHome };
  const plan = JSON.parse(run(['--dry-run', '--fixture', 'release-replay-hono'], { env }).stdout);
  assert.deepEqual(plan.tasks.map((t) => [t.id, t.liteArm.expectedFinal, t.quickArm]), [
    ['1', 'lite', 'quick'], ['2', 'lite', 'quick'], ['3', 'lite', 'quick'], ['4', 'lite', 'quick'],
    ['5', 'quick', 'quick'], ['6', 'quick', 'full'], ['7', 'lite', 'quick'], ['8', 'lite', 'quick'],
  ]);
  assert.equal(plan.tasks[4].role, 'tripwire-target'); assert.deepEqual(plan.tasks[4].undeclared.sort(), ['jsr.json', 'package.json']);
  assert.equal(plan.tasks[5].role, 'sensitive-path');
});
test('--prepare-fixture with --mode is a usage error; with a different --fixture is a usage error; ev1 has no prepare step', () => {});
test('an unknown --fixture is refused against FIXTURE_NAMES; nonconvergent and its --mode hand-off behave as before', () => {});
test('--cache without --prepare-fixture or a release-replay run is a usage error; --compare/--evaluate/--dry-run never read the cache', () => {});
test('ev1 classifyTasks is unchanged by the package.json/jsr.json match', async () => {
  assert.deepEqual(await classifyTasks(EV1_FIXTURE), EV1_EXPECTED); // the existing fixture expectations
});
test('fixture/README.md says plain gates the lite ceiling on release-replay-hono and stays informational on ev1', () => {});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`
Expected: FAIL — `--fixture must be one of ev1|nonconvergent`

- [ ] **Implement**

- **Fixture names and descriptor.** `FIXTURE_NAMES = ['ev1', 'nonconvergent', 'release-replay-hono']`. Add `RELEASE_REPLAY_FIXTURE = fixtureDescriptor({ id: 'release-replay-hono', dir: join(HERE, 'fixture-release-replay-hono'), stem: 'release', module: 'release', branch: 'eval/release-replay' })`. The fixture value only ever selects this constant, never a path segment.
- **Arguments:**
  - `--prepare-fixture <name>` sets `opts.prepare` and `opts.fixture`;
  - `--mode` together with prepare is a usage error;
  - a `--fixture` that differs from the prepare name is a usage error (CON-4);
  - prepare of `ev1` or `nonconvergent` is a usage error, "has no prepare step";
  - `--cache <dir>` is accepted only for prepare or a `release-replay-hono` live run.
- **`classifyTasks`:** the undeclared-path rule also matches `` `package.json` `` and `` `jsr.json` ``. Add a second regex beside `BACKTICK_SRC_PATH` rather than widening it, so `ev1` classification stays byte-identical.
- **`releaseReplayDryRun`:** reads fixture files only (never the cache). It loads the fixture with `loadReleaseFixture` and classifies its tasks. It prints `{ fixture, tasks: [{ id, title, role, liteArm, quickArm, … }], arms, cache: { resolved: false } }`. The quick-arm column is `withoutLite.expectedFinal`. It never calls `resolveCacheDir` or `checkPrepared`.
- **`main`:** dispatches prepare to `prepareFixture` and prints the marker. A live `release-replay-hono` run without prepare goes to Task 10's path, and until then fails with `ARM_NOT_AVAILABLE`.
- **README:** rewrite "The plain arm is informational…" to say plain stays informational on `ev1` and gates the `lite` ceiling on `release-replay-hono` (see that fixture's README).

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/implement-rigor-ladder-smoke.test.mjs tests/lib/evals/implement-rigor-ladder-plain-arm.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/run-ab-eval.mjs tests/evals/implement-rigor-ladder/fixture/README.md tests/lib/evals/implement-rigor-ladder-smoke.test.mjs
git commit -m "test(implementation): add the release-replay-hono fixture to the EV-1 harness CLI" -m "<trailers 8>"
```

### Task 9: Release-replay metrics: escalation, `floor_cap`, review yield, probe delta, upstream defects [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (EV-1 metrics)
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Create: `tests/evals/implement-rigor-ladder/release-replay-metrics.mjs`
- Test: `tests/lib/evals/release-replay-metrics.test.mjs` (create)

**Tests:** create `tests/lib/evals/release-replay-metrics.test.mjs`.

**Context to load:** Task 9 packet.

- [ ] **Write failing test**

```javascript
const rdr = (task_id, pass, depth, extra = {}) => ({ event: 'review_depth_resolved', plan: P, task_id, pass, depth, source: 'policy-baseline', floor_legs: [], ...extra });
const rr = (task_id, stage, cycles, findings) => ({ event: 'review_round', plan: P, task_id, stage, cycles, ...(findings === undefined ? {} : { findings }) });

test('floor_cap is quick only for a lite-authorized final quick with a sensitive-path or boundary leg, and never read from an event', () => {
  const esc = escalationFromEvents([
    rdr('6', 'final', 'quick', { floor_legs: ['sensitive-path'], floor_cap: 'full' /* ignored */ }),
    rdr('2', 'final', 'quick', { floor_legs: ['tripwire'] }),
  ], { liteAuthorized: true, probesByTask: {} });
  assert.equal(esc['6'].floor_cap, 'quick'); assert.equal(esc['2'].floor_cap, null);
  assert.equal(escalationFromEvents([rdr('6', 'final', 'quick', { floor_legs: ['boundary'] })], { liteAuthorized: false })['6'].floor_cap, null);
});
test('a full task with one event per stage gets cycles as the maximum and findings as the sum of recorded values', () => {
  const esc = escalationFromEvents([rdr('1', 'final', 'full'), rr('1', 'spec-compliance', 1, 2), rr('1', 'code-quality', 3)], opts);
  assert.equal(esc['1'].cycles, 3); assert.equal(esc['1'].findings, 2);
});
test('no recorded findings gives null, not 0; with cycles 1 it does not yield and counts in findings_unrecorded', () => {});
test('cycles >= 2 or findings >= 1 yields; a task with no review_round event is not reviewed', () => {});
test('review yield is reported per arm and, for lite, separately for tasks escalated above lite', () => {});
test('probe delta by depth pools fair rates of lite-final tasks against quick/full-final tasks, per arm and pooled', () => {});
test('upstream defects: G avoided/introduced and R kept/regressed from the scorer output', () => {});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-metrics.test.mjs`
Expected: FAIL — `Cannot find module '…/release-replay-metrics.mjs'`

- [ ] **Implement**

- **`escalationFromEvents(events, { liteAuthorized, probesByTask })`:**
  - takes the latest `review_depth_resolved` per `(task_id, pass)`;
  - `provisional`, `final`, `source` and `floor_legs` come from those events;
  - `floor_cap` is derived exactly as `lite-report`'s `capped` (`lib/cli/implement.mjs:349-357`). Import nothing from `lib/cli`: the rule is three lines, and the test pins parity against the same event shapes;
  - `cycles` is the maximum over the task's `review_round` events. `findings` is the sum over the events that carry the field, or `null` when none do;
  - `reviewed` means the final depth is `quick` or `full` and at least one `review_round` exists;
  - `probe_fair` comes from `probesByTask`.
- **`reviewYield(escalation, { arm })`:** `{ reviewed, yielding, rate, findings_unrecorded, escalated_above_lite?: { … } }`.
- **`probeDeltaByDepth(runs)`:** `{ lite: { passed, total, rate }, reviewed: { … }, delta }`.
- **`upstreamDefects(scored)`:** `{ G: 'avoided' | 'introduced', R: 'kept' | 'regressed' }`.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-metrics.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/release-replay-metrics.mjs tests/lib/evals/release-replay-metrics.test.mjs
git commit -m "test(implementation): add release-replay escalation and review-yield metrics" -m "<trailers 9>"
```

### Task 10: Live-run integration for `release-replay-hono` [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (EV-1 live runs)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 6, Task 7, Task 8, Task 9
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/run-ab-eval.mjs` (`claudeArgv` / `armSpawnSpec` gain `disallowedTools`; `armPrompt` gains the fixture's paths and `OFFLINE_PROMPT`; `liveRun` / `runLive` gain the `release-replay-hono` branch via a new exported `finalizeReleaseReplayRun`)
- Test: `tests/lib/evals/release-replay-run.test.mjs` (create)

**Tests:** create `tests/lib/evals/release-replay-run.test.mjs`. Existing tests affected: `implement-rigor-ladder-usage.test.mjs` and `implement-rigor-ladder-plain-arm.test.mjs` cases that deep-equal the `claudeArgv` output (about 3). `disallowedTools` defaults to `[]` and adds no argv entry when empty, so those cases stay unchanged.

**Context to load:** Task 10 packet.

- [ ] **Write failing test**

```javascript
test('--check-isolation --fixture release-replay-hono prints each arm\'s spawn with --disallowedTools', () => {});
test('release-replay spawns pass --disallowedTools with the offline list and the offline prompt in every arm, plain included', () => {
  for (const arm of ARMS) {
    const spec = armSpawnSpec({ arm, fixture: RELEASE_REPLAY_FIXTURE, /* placeholders */ });
    assert.ok(spec.argv.includes('--disallowedTools')); assert.match(spec.prompt, /offline/i);
  }
});
test('finalizeReleaseReplayRun records hidden_probes, upstream_defects, cost_usd, escalation and fixture_cache on a synthetic sandbox', () => {
  const r = finalizeReleaseReplayRun({ sandbox, implement: { exitCode: 0, totalCostUsd: 1.5, processMs: 600000 }, events, scorer: scripted, transcripts: clean });
  assert.equal(r.metrics.cost_usd, 1.5); assert.ok(r.metrics.escalation['6']); assert.equal(r.fixture_cache.prepared_at, marker.prepared_at);
});
test('a contaminated transcript writes valid:false with invalid_reasons [contamination] and redacted entries; no transcript lands in results/', () => {});
test('a FIXTURE_PROBE_DRIFT from the scorer writes valid:false invalid_reasons [probe-drift], and runLive stops and exits 1 (CON-1)', () => {});
test('a run against an unprepared cache fails FIXTURE_NOT_PREPARED before any claude spawn and writes no result', () => {});
test('a release-replay full or quick run never calls requireBaseline; results go to results/release-replay-hono/', () => {});
test('the plain arm records review_depths null and escalation null', () => {});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-run.test.mjs`
Expected: FAIL — `finalizeReleaseReplayRun is not exported`

- [ ] **Implement**

- **Spawn flags.** `claudeArgv({ …, disallowedTools = [] })` appends `--disallowedTools <comma-joined>` when the list is non-empty. `armSpawnSpec` passes `OFFLINE_DISALLOWED_TOOLS` when the fixture is `release-replay-hono`. `isolationPlan` and `runIsolationProbe` accept `--fixture`, so `--check-isolation [--probe] --fixture release-replay-hono` shows and probes the offline spawn (Task 13 step 2 uses it).
- **`runLive` for this fixture:**
  - resolve the cache;
  - run `checkNodeMajor` and `checkPrepared` before `requireClaudeCli`, so `FIXTURE_NOT_PREPARED` and `FIXTURE_NODE_MISMATCH` cost no spawn;
  - skip `requireBaseline` and the baseline write;
  - write to `join(opts.resultsDir, 'release-replay-hono')` unless `--results-dir` is given;
  - stop the loop and exit 1 on a `probe-drift` result.
- **`liveRun` for this fixture:**
  - build the sandbox with `buildReleaseSandbox`, reusing `prepareSandbox`'s sidecar-at-`run_base` and recorded-step logic through a shared helper rather than copying it;
  - read `total_cost_usd` from the claude result;
  - call `finalizeReleaseReplayRun`, then `removeSandbox`.
- **`finalizeReleaseReplayRun`:**
  - runs `auditTranscript` with roots `[sandbox.root, pluginRoot, shim.bin, plainBin?.bin, sandbox.tempRoot]` (the realpath'd forms). `shim.bin` comes from `createShim` (`run-ab-eval.mjs:546-555`, returns `{ bin, shim }`), `plainBin.bin` from `createPlainBin` (603-608, returns `{ bin }`; null for the adev arms), and `sandbox.tempRoot` from Task 6's `buildReleaseSandbox`;
  - runs `npm test` as the quality gate, then `scoreHiddenProbes`, mapping `FIXTURE_PROBE_DRIFT` to `invalid_reasons: ['probe-drift']`;
  - builds `metrics.hidden_probes`, `upstream_defects`, `cost_usd` and `escalation` (`liteAuthorized: arm.id === 'lite'`);
  - adds `fixture_cache: { dir, prepared_at }` (WR-1);
  - keeps only the transcript paths' count, never their content.
- The commit body lists producer → consumer for each new metric (WR-5): `escalation` → `--evaluate` depth and `--compare` yield; `hidden_probes` → non-inferiority and probe delta; `upstream_defects` → the `G` and `R` thresholds; `cost_usd` → the plain ceiling; `fixture_cache` → `--compare` provenance.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-run.test.mjs tests/lib/evals/implement-rigor-ladder-usage.test.mjs tests/lib/evals/implement-rigor-ladder-plain-arm.test.mjs tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/run-ab-eval.mjs tests/lib/evals/release-replay-run.test.mjs
git commit -m "test(implementation): wire release-replay-hono into EV-1 live runs" -m "<trailers 10>"
```

### Task 11: `--compare --fixture release-replay-hono` columns [specialist: none]

**Charter capability:** Key Behaviors — measured review cost and quality (EV-1 comparison)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 9, Task 10
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/release-replay-metrics.mjs` (`compareReleaseReplay`, `renderReleaseReplayTable`)
- Modify: `tests/evals/implement-rigor-ladder/run-ab-eval.mjs` (`runCompare` dispatch on `opts.fixture`)
- Test: `tests/lib/evals/release-replay-compare.test.mjs` (create)

**Tests:** create `tests/lib/evals/release-replay-compare.test.mjs`. The existing `ev1` `--compare` test (`implement-rigor-ladder-smoke.test.mjs:70`) stays unchanged.

**Context to load:** Task 11 packet.

- [ ] **Write failing test**

```javascript
test('--compare --fixture release-replay-hono prints every column per arm present, with expected values, and reads no cache', () => {
  writeSyntheticResults(dir, { full: 3, quick: 3, lite: 3, plain: 3 }); // known medians, probes, G/R, yield
  const { rows } = JSON.parse(run(['--compare', '--fixture', 'release-replay-hono', '--results-dir', dir, '--json'], { env: noCacheEnv }).stdout);
  const lite = rows.find((r) => r.arm === 'lite');
  assert.equal(lite.fair_rate_median, 0.8889); assert.equal(lite.raw_rate_median, 0.8421);
  assert.equal(lite.G_introduced, 1); assert.equal(lite.R_regressed, 0);
  assert.equal(lite.median_cost_usd, 4.2); assert.equal(lite.wall_clock_vs_full, 0.45); assert.equal(lite.cost_vs_plain, 0.67);
  assert.deepEqual(lite.review_yield, { rate: 0.5, findings_unrecorded: 1 });
  assert.deepEqual(lite.fair_rate_lite_vs_reviewed, { lite: 0.9, reviewed: 0.85 });
});
test('plain prints n/a for review yield and escalation columns (CON-5)', () => {});
test('the pooled row carries fair rate at lite vs reviewed across all adev arms', () => {});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-compare.test.mjs`
Expected: FAIL — `unknown column` / `compareReleaseReplay is not a function`

- [ ] **Implement**

- **`compareReleaseReplay(resultsByArm)`:** valid runs only. Each row has:
  - median fair and raw probe pass rate;
  - `G` introduced and `R` regressed counts over runs;
  - median `cost_usd`;
  - median process wall clock and `cost_usd`, as ratios to `full` and to plain (ratios to the arm itself are omitted);
  - review yield with `findings_unrecorded`;
  - "fair rate at `lite` vs reviewed";
  - `fixture_cache.prepared_at` values, as provenance.
- A pooled row follows the arm rows. Plain's yield and escalation cells are `n/a`.
- **`renderReleaseReplayTable`:** follows `renderCompareTable`'s formatters.
- **`runCompare`:** reads `results/release-replay-hono/` when `opts.fixture === 'release-replay-hono'` and never resolves the cache.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-compare.test.mjs tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/release-replay-metrics.mjs tests/evals/implement-rigor-ladder/run-ab-eval.mjs tests/lib/evals/release-replay-compare.test.mjs
git commit -m "test(implementation): add release-replay --compare columns" -m "<trailers 11>"
```

### Task 12: `--evaluate` release-replay thresholds and the `ev1` split [specialist: none]

**Charter capability:** Key Behaviors — release-blocking evaluation (EV-1 thresholds, revision 5)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 9, Task 11
**Files:**
- Modify: `tests/evals/implement-rigor-ladder/release-replay-metrics.mjs` (`RELEASE_REPLAY_THRESHOLDS`, `evaluateReleaseReplay`)
- Modify: `tests/evals/implement-rigor-ladder/run-ab-eval.mjs` (`runEvaluate` fixture dispatch; `evaluateThresholds` drops `quick_wall_clock_vs_full` / `lite_wall_clock_vs_full` from `ev1`; `THRESHOLDS` keeps only `lite_escaped_defects_max_over_full`)
- Test: `tests/lib/evals/release-replay-thresholds.test.mjs` (create)
- Test: `tests/lib/evals/implement-rigor-ladder-usage.test.mjs` (extend; update the `ev1` cases at 224–270)
- Test: `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs` (extend; the `THRESHOLDS` deep-equal at 160)

**Tests:** create `tests/lib/evals/release-replay-thresholds.test.mjs`; extend `implement-rigor-ladder-usage.test.mjs`. Existing tests affected, by exact title: `evaluateThresholds passes when every EV-1 release threshold holds` and `evaluateThresholds names each threshold that fails` (usage suite), and `quick and lite arms are live-enabled and thresholds are declared` (smoke suite, which deep-equals `THRESHOLDS`). Before editing, run `grep -n "wall_clock_vs_full" tests/lib/evals/*.test.mjs` to confirm no other case asserts the removed rows. That is under the 8-test split limit, and all three are updated in this task.

**Context to load:** Task 12 packet. Review notes CON-2, RI-1.

- [ ] **Write failing test**

```javascript
const ev = (arms) => evaluateReleaseReplay({ arms, ref: SHA, fixture: RELEASE_TASKS });
test('time: lite <= 0.5x full and quick <= 0.8x full on process wall clock, pass and fail', () => {});
test('tokens: lite <= 0.6x and quick <= 0.85x full cost-weighted tokens, pass and fail', () => {});
test('plain ceiling: lite wall clock and cost_usd <= 2x plain, pass and fail; quick/full ratios to plain reported, not gated', () => {});
test('non-inferiority: 3 points below full passes, 3.1 below fails, above full is reported not gated', () => {});
test('G introduced and R regressed <= full + 1, for lite and for quick', () => {});
test('depth from metrics.escalation: task 6 quick with floor_cap quick in lite passes, task 6 lite fails, a lite run without task 5 tripwire fails', () => {});
test('validity: 1 contaminated in 4 passes, 2 in 4 fails and that arm is not used', () => {});
test('the probe delta by depth is an informational line with no threshold', () => {});
test('fewer than 3 valid full or plain runs at the ref fails the full_runs / plain_runs row, names the arm, and --evaluate exits 1 (CON-2, RI-1)', () => {
  const r = ev({ ...three, plain: twoPlain });
  assert.equal(r.checks.find((c) => c.id === 'plain_runs').pass, false); assert.equal(r.pass, false);
});
test('probe-drift runs are invalid and never count toward MIN_RUNS_PER_ARM (WR-4)', () => {});
test('release-replay ratios use full runs at the same ref and never raise BASELINE_MISSING', () => {
  // empty results/ baseline, full/quick/lite/plain at SHA → no throw
});
test('time checks are labelled process-time; ev1 keeps lifecycle time (CON-3)', () => {});
```

```javascript
// usage suite, ev1
test('ev1 --evaluate keeps the depth, tripwire, lite-cap and D1-D4 checks, has no wall-clock ratio, and still needs the main baseline', () => {});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/evals/release-replay-thresholds.test.mjs tests/lib/evals/implement-rigor-ladder-usage.test.mjs`
Expected: FAIL — `evaluateReleaseReplay is not a function`; the `ev1` case still finds `lite_wall_clock_vs_full`

- [ ] **Implement**

- **`RELEASE_REPLAY_THRESHOLDS`:** `{ lite_wall_clock_vs_full: 0.5, quick_wall_clock_vs_full: 0.8, lite_tokens_vs_full: 0.6, quick_tokens_vs_full: 0.85, lite_vs_plain_max: 2, non_inferiority_pp: 3, defects_max_over_full: 1, contamination_max_share: 0.25 }`.
- **`evaluateReleaseReplay({ arms, ref, fixture })`:**
  - filters to `r.ref === ref`;
  - the Validity rule runs first, per arm. When more than 1 in 4 runs is `contamination`, the arm's `validity` check fails and its other checks report `reason: 'arm-invalid'`;
  - then the rows `full_runs`, `plain_runs`, `quick_runs` and `lite_runs`, then the time, token, plain-ceiling, non-inferiority, `G`/`R`, quality-gate and depth checks;
  - the depth checks read `metrics.escalation`: task 6 never `lite` in any arm, `quick` with `floor_cap: 'quick'` in `lite`, `full` elsewhere; task 5 `final.source === 'lite-tripwire'` in every `lite` run;
  - adds `informational: { review_yield, probe_delta_by_depth }`;
  - every time check carries `measure: 'process'` (CON-3).
- **`runEvaluate`:** for `release-replay-hono`, never calls `requireBaseline`. Without `--ref`, it takes the latest `quick`/`lite` ref from `results/release-replay-hono/`. It exits 1 when `report.pass` is false.
- **`ev1`:** remove the two wall-clock ratio rows. Keep `baseline_runs`, `quick_runs`, `lite_runs`, the D1–D4 check, quality gates, the tripwire and `no_lite_grant_on_ineligible`.

- [ ] **Verify test passes**

Run: `node --test tests/lib/evals/release-replay-thresholds.test.mjs tests/lib/evals/implement-rigor-ladder-usage.test.mjs tests/lib/evals/implement-rigor-ladder-smoke.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/release-replay-metrics.mjs tests/evals/implement-rigor-ladder/run-ab-eval.mjs tests/lib/evals/release-replay-thresholds.test.mjs tests/lib/evals/implement-rigor-ladder-usage.test.mjs tests/lib/evals/implement-rigor-ladder-smoke.test.mjs
git commit -m "test(implementation): add release-replay EV-1 thresholds and move wall-clock ratios off ev1" -m "<trailers 12>"
```

### Task 13: Live runs: ≥ 3 valid per arm on `release-replay-hono`, `ev1` depth re-run, results committed [specialist: none]

**Charter capability:** Key Behaviors — release-blocking evaluation (EV-1, revision 5)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 12
**Execution note:** operator-executed. Needs network once (prepare), the operator's `claude` CLI and several hours of model time (≥ 12 release-replay runs at roughly 10–25 minutes each for plain, more for the adev arms, plus the `ev1` runs). `/adev:route` decides the execution mode. This task does not suit an unattended `auto-agent` dispatch.
**Files:**
- Create: `tests/evals/implement-rigor-ladder/results/release-replay-hono/*.json` (live outputs; no transcripts)
- Create: `tests/evals/implement-rigor-ladder/results/{lite,quick}-<ref>-*.json` (`ev1` depth re-run)
- Modify (only if a reviewed threshold change is needed): `.context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md` ("EV-1 release thresholds")

**Tests:** none new. The harness's `--evaluate` is the check, and `npm test` must stay green.

**Context to load:** Task 13 packet.

- [ ] **Implement**
  1. `node tests/evals/implement-rigor-ladder/run-ab-eval.mjs --prepare-fixture release-replay-hono` (with network). Confirm calibration: the overlay applies, `npm ci` installs, the seed suite passes, all 57 task cases fail and both `R` cases pass. Re-run it and confirm a no-op (AC 2). While the clone is cached, confirm Task 4's blob-id check still holds.
  2. `--check-isolation --probe --fixture release-replay-hono` for each arm.
  3. `--arm full|quick|lite|plain --runs 3 --fixture release-replay-hono` at the same ref, all at the same `--model`. Re-run any arm that ends with fewer than 3 valid runs.
  4. `--compare --fixture release-replay-hono` and `--evaluate --fixture release-replay-hono`.
  5. `ev1`: `--arm lite --runs 3` and `--arm quick --runs 3` at the same ref, then `--evaluate` (main baseline). Confirm the depth, tripwire, lite-cap and D1–D4 thresholds (AC 14).
  6. If a threshold fails for a reason review accepts, record the change in the amendment's "EV-1 release thresholds" with the evidence. A change without review is not a pass. Add the CON-6 note (the `ev1` D1–D4 check remains ADR 0020's release gate) at the same edit.
- [ ] **Verify**
  Run: `node tests/evals/implement-rigor-ladder/run-ab-eval.mjs --evaluate --fixture release-replay-hono && node tests/evals/implement-rigor-ladder/run-ab-eval.mjs --evaluate && npm test`
  Expected: every release-replay threshold met (or the recorded reviewed change), `ev1` checks met, suite green. No file under `results/` holds transcript content (`grep -rl '"type":"assistant"' tests/evals/implement-rigor-ladder/results/` prints nothing).
- [ ] **Commit**

```bash
git add tests/evals/implement-rigor-ladder/results
git commit -m "test(implementation): record EV-1 release-replay and ev1 depth runs" -m "<trailers 13>"
```

---

## Acceptance Criteria Coverage

| Acceptance criterion | Task(s) |
|---|---|
| AC 1 — fixture files, no hono file, `overlay.patch`, lockfile, `fixture.json`, `probes.json` counts | Task 2, Task 3, Task 4 |
| AC 2 — `--prepare-fixture` builds and calibrates the cache, writes the marker, second run no-op | Task 5 (unit, fake upstream), Task 8 (CLI), Task 13 (live) |
| AC 3 — `--dry-run --fixture release-replay-hono` task table, no cache, `classifyTasks` match | Task 8 |
| AC 4 — sandbox two commits / no remote / no probe; scorer counting; `FIXTURE_PROBE_DRIFT`; `FIXTURE_NOT_PREPARED` | Task 6 |
| AC 5 — cache resolution and the marker | Task 1 (resolution order, guards, `FIXTURE_NOT_PREPARED`), Task 5 (prepare-then-run, `INVALID_CACHE_DIR` non-empty) |
| AC 6 — prepare and run preconditions | Task 1 (`FIXTURE_NODE_MISMATCH`, `INVALID_COMMIT_ID`, `FIXTURE_PROBE_PATH_INVALID`), Task 5 (lockfile, patch, clone URL, Node at prepare), Task 10 (Node at run) |
| AC 7 — `--prepare-fixture` + `--mode`, unknown `--fixture`, `nonconvergent` unchanged | Task 8 |
| AC 8 — transcript audit | Task 7, Task 10 (no transcript in `results/`) |
| AC 9 — `metrics.escalation` derivation | Task 9 |
| AC 10 — `--compare --fixture release-replay-hono` | Task 11 |
| AC 11 — threshold logic, passing and failing case each | Task 12 |
| AC 12 — too-few-runs on plain or `full`, same-ref `full`, no `BASELINE_MISSING`; `ev1` baseline still applies | Task 12 |
| AC 13 — ≥ 3 valid runs per arm, every threshold met or reviewed change recorded | Task 13 |
| AC 14 — `ev1` depth, tripwire, lite-cap, D1–D4 on the current resolver | Task 12 (logic), Task 13 (runs) |
| AC 15 — plain-arm paragraph of `fixture/README.md` | Task 8 |
| AC 16 — `npm test` passes, incl. EV-4 `--dry-run` smoke for both fixtures | Task 8 (smoke), every task's verify step, Task 13 |

---

## Quality Gates

After all tasks are complete, `/adev:validate` verifies the full quality gate suite. Results are recorded in the validation report (`.validate.md`), not in this plan.

From `.context-index/governance/gates.yaml`:

- `test` (deterministic, required, `post-task` + `post-implement`): `npm test`. Every suite this plan adds lives in `tests/lib/evals/` and runs here.
- `quality-gate` (deterministic, domain `software`): `npm test`.
- `integration-test` (deterministic, not required, `post-implement`): `npm run test:evals`. No suite is added to the eval tier. Run it to confirm the existing `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` still passes.
- No lint or type-check gate is configured (zero-dependency ESM project). The constitution's quality gate is `npm test`.
- All acceptance criteria from the spec satisfied (table above). The live thresholds are confirmed by Task 13's `--evaluate` output.
