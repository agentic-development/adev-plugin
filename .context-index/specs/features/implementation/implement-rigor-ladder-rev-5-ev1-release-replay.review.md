---
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md
verdict: PASS_WITH_NOTES
tier: full
last-reviewed-revision: 2
file-sha: ae7039c285f149c9724a4db2c554622a4dd971a2dacea91895efcfd753c0b78e
date: 2026-11-29
---

# Architecture Review: implement-rigor-ladder-rev-5-ev1-release-replay

> **Date:** 2026-11-29
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (`policies.medium.review_mode`)
> **Registry warnings:** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (no dispatched reviewer uses it)
> **Diff scope:** not scoped (`git-unavailable`); every reviewer received the full spec
> **Dispatch note:** each reviewer prompt (127–324 KB) was written verbatim from the `adev governance dispatch` plan to a file, and the reviewer read it from there, because the prompts are larger than an inline Agent prompt can carry. Each reviewer ran read-only on its plan entry's model.

## Reviewers Dispatched

| ID | Name | Mode | Profile | Prompt/Skill |
|----|------|------|---------|--------------|
| consistency-analyzer | Consistency Analyzer | subagent | reviewer-capable | plugin:review-specs/consistency-analyzer-prompt.md |
| referent-integrity | Referent Integrity Reviewer | subagent | reviewer-reasoning | plugin:review-specs/referent-integrity-prompt.md |
| wiring-reviewer | Wiring Reviewer | subagent | reviewer-capable | plugin:review-specs/wiring-reviewer-prompt.md |
| boundary-reviewer | Boundary Reviewer | subagent | reviewer-capable | plugin:review-specs/boundary-reviewer-prompt.md |

`termination-reviewer` was not dispatched because it was not triggered (score 0 < 1).

## Disabled Reviewers

| ID | Reason |
|----|--------|
| structural-architect | Disabled as part of the reviewer-domain-fit initiative. OWASP/structural scope was retargeted to referent-integrity/wiring-reviewer/consistency-analyzer/boundary-reviewer for the default (Node CLI/plugin) project shape. Prompt retained on disk; still resolvable for any project whose materialized review.yaml already names it. |
| security-reviewer | Disabled as part of the reviewer-domain-fit initiative. OWASP-scoped review relocated to the web-service domain extension (opt-in via adev extension install web-service) where it fits the artifact class. Prompt retained on disk. |

## Prior-round blockers

Both revision-1 blockers are resolved, and every reviewer confirmed this independently.

- `referent-integrity:undocumented-event-field` (`floor_cap` read from an event): the harness now derives `floor_cap` from `floor_legs` and `depth`, the same way `lite-report` derives `capped` (`lib/cli/implement.mjs:349-357`).
- `wiring-reviewer:no-caller` (probe delta by depth had no consumer): it is now read by a `--compare` column and an informational `--evaluate` line, and both have tests.

## Consistency Analyzer (consistency-analyzer)

**Verdict:** PASS_WITH_NOTES

All six revision-1 findings (CON-1 to CON-6) are resolved.

- **CON-1 (warning, contract):** The `FIXTURE_PROBE_DRIFT` Failure Modes row says "the scorer exits 1 ... the run's result is written with `valid: false`". The other "exits 1" rows (`FIXTURE_NOT_PREPARED`, `FIXTURE_PROBE_PATH_INVALID`, `INVALID_COMMIT_ID`) write no result. The harness records invalid runs only through `invalid_reasons` (`run-ab-eval.mjs:1198`). *Recommendation:* pick one. Either drift is an invalid run with `invalid_reasons: ["probe-drift"]` and the process continues, or it exits 1 and writes nothing. Make the acceptance criterion match.
- **CON-2 (warning, pattern):** The spec says too few `full` or plain runs "hits the existing too-few-runs refusal (`MIN_RUNS_PER_ARM`)". In `run-ab-eval.mjs:1326-1328` these are `add('<arm>_runs', ...)` threshold rows for `baseline`, `quick` and `lite` only, and the ratios are computed against `baseline` (`main`), not `full`. *Recommendation:* say T16 adds `full_runs` and `plain_runs` rows and makes `full` the ratio base for this fixture. Say whether a failing row fails `--evaluate`.
- **CON-3 (suggestion, contract):** The release-replay Time threshold uses process wall clock, while base EV-1 and the existing `*_wall_clock_vs_full` thresholds use lifecycle time. Write down that `release-replay-hono` uses process time and `ev1` keeps lifecycle time, and that the two numbers are not comparable.
- **CON-4 (suggestion, naming):** `--prepare-fixture release-replay-hono` takes the fixture name as its own value, but every other selector is `--fixture <name>`. Specify the combination with `--fixture` and a mismatch, and what happens with `ev1` or `nonconvergent`. Alternatively, make it a boolean that reads `--fixture`.
- **CON-5 (suggestion, contract):** The `--compare` columns are printed "for each arm present, including plain", but plain has `review_depths: null` and no lifecycle events. Say that review yield and escalation print `n/a` for plain.
- **CON-6 (suggestion, adr-compliance):** ADR 0020's Consequences still cite EV-1's seeded defects as the release gate. Add a line saying the `ev1` D1–D4 check remains that gate, and note this in ADR 0020 at closing.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

The revision-1 findings RI-1 to RI-3 are resolved. The reviewer checked the harness, `lib/implement/review-depth.mjs`, `lib/lifecycle-state.mjs`, `lib/extensions/exec-payload.mjs`, `lib/plan-routing-sidecar.mjs`, the base spec, the fixture README and the research artifact at file:line.

- **RI-1 (warning, referent):** The acceptance criterion for `--evaluate --fixture release-replay-hono` and the T16 row call it the "too-few-runs refusal". No such refusal or error code exists. `run-ab-eval.mjs:1326-1328` adds failing `*_runs` checks, and `runEvaluate` exits 1 (lines 1492-1494). The only refusals are `BASELINE_MISSING` and `NO_ARM_RESULTS`. *Recommendation:* reword both as "fails the `<arm>_runs` check (`MIN_RUNS_PER_ARM`) and exits 1", and name `full_runs` and `plain_runs` as the new check ids.
- **RI-2 (suggestion):** The spec says `seed/package-lock.json` is "about 600 KB". The research artifact (line 503) says about 620 KB. Use that figure, or drop it.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

The revision-1 blocker and warnings are resolved. No `no-caller` or `write-only-state` blocker remains.

- **WR-1 (warning, write-only state):** `.adev-eval-cache.json` (prepare step 10) writes `lockfile_sha256`, `node_major` and `prepared_at`, but only `seed_sha` is read back (`FIXTURE_NOT_PREPARED`). The run-time Node check compares against `fixture.json`, not the marker. *Recommendation:* name a reader for each field, or drop it.
- **WR-2 (warning, untested wiring):** The cache-resolution criterion ("prepare with a non-default `--cache`, then a run finds the cache, no network call") does not say how prepare runs without clone, `npm ci` and calibration in unit tests. The no-op rerun and calibration checks exist only in the live criterion. *Recommendation:* say how the fake upstream stands in, and add tests for end-to-end prepare then run and for the no-op rerun.
- **WR-3 (warning, untested branch):** The post-`npm ci` lockfile SHA-256 check (prepare step 8, `FIXTURE_LOCKFILE_MISMATCH`) has no test. Only the before-install branch is tested. *Recommendation:* add a test where `npm ci` changes the lockfile, or state that only the live prepare covers it.
- **WR-4 (suggestion):** The spec does not say how a `FIXTURE_PROBE_DRIFT` run's `valid: false` reaches `--evaluate`'s valid-run counts. State that a drift run does not count toward `MIN_RUNS_PER_ARM`, and test it.
- **WR-5 (suggestion):** The remaining producer chains (fixture files, `metrics.*`, the `FIXTURE_NAMES` extension, contamination entries, error codes) are complete but spread across sections. A producer, consumer, trigger and test table in T15 or T16 would make them explicit.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

The revision-1 boundary findings are resolved, including path containment, argv-only subprocesses, SHA validation, contamination-record redaction and harness-owned deletion.

- **BD-1 (warning, path-containment):** The `--cache` guard (not `/`, the repository root, or `$HOME`) is stated lexically, so a symlink or a `..` form that resolves to `$HOME` or the repository root passes it. *Recommendation:* realpath the cache directory (or its longest existing ancestor, as the audit does) before comparing it with the realpath'd `/`, repository root and `$HOME`. Add a symlinked `--cache` unit case.
- **BD-2 (warning, destructive-operation):** The marker is written last (step 10), so an interrupted prepare leaves a non-empty, unmarked directory. The next prepare then exits `INVALID_CACHE_DIR`, and the recovery text ("delete only the directory that holds `.adev-eval-cache.json`") cannot be followed. The spec also leaves stale-marker behavior (a different `seed_sha` or fixture) unspecified. *Recommendation:* write a "preparing" marker first, or say that a failed prepare removes only what it created. Define the stale-marker behavior within the marker-bounded directory, and test it.
- **BD-3 (suggestion, artifact-leakage):** `metrics.hidden_probes.by_task.failed` writes hono test-case names into committed result JSON. State that this is intentional (names only, no test bodies).
- **BD-4 (suggestion, privilege-escalation):** The scorer runs vitest over model-written code with the operator's privileges. Note in the README that the harness should run only in a throwaway environment. Optionally require that the generated vitest config is the only one loaded.

---

## Summary

**Total findings:** 19 (0 blockers, 8 warnings, 11 suggestions)
**Action required:** none before planning. Run `/adev:plan --spec .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md`. The 8 warnings carry forward into the plan's Review Notes, where each is assigned to the task that touches its section (mostly T15 and T16).
