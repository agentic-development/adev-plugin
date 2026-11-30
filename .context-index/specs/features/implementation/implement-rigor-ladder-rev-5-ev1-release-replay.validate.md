---
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md
plan: .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.plan.md
date: 2026-11-29
tier: full
verdict: PASS_WITH_NOTES
head: f87b6c73
pending_operator: [task-13]
---

# Validation Report: Amendment: Skill Spec: Implement Rigor Ladder (lite / quick / full) (targeting rev 5)

> **Date:** 2026-11-29
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md
> **Plan:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.plan.md
> **Overall Status:** PASS (with notes). Aggregate verdict PASS_WITH_NOTES
> **Rigor tier:** full (risk_level medium, so `validate_mode: full`)
> **Scope:** fa34149b..94043783 (Tasks 1-12), plus f87b6c73 (an operator governance change outside this spec)

The lite-task advisory row is omitted because `adev implement lite-report` returned `count: 0` and `capped: []`.

**Pending operator execution (not implementation defects):** Task 13 is the live EV-1 runs, at least 3 valid runs per arm on `release-replay-hono`. It was routed human-only and recorded as skipped (MANUAL). Three acceptance criteria wait on it: AC 2 (live calibration), AC 13 and AC 14. The spec stays at `status: implemented` until those runs land. It is not moved to `validated`.

---

## Preflight: PASS
- `adev preflight run`: `{"passed":true,"systems":[]}`. The spec declares no infra requirements.
- Heuristics: four `implementation` module heuristics loaded as guidance.

## Check 1: Quality Gates: PASS_WITH_NOTES
- Check 1a (fast): `npm test` (gate `test`): PASS (93.1s). 10888 tests, 10886 pass, 0 fail, 2 todo.
- Check 1a (fast): `npm test` (gate `quality-gate`, same argv and `command_sha`): PASS. It shares that one run.
- Check 1b (integration): `npm run test:evals` (gate `integration-test`, severity warning, required false): FAIL (48.1s). 371 tests, 344 pass, 27 fail. All 27 are known environment failures that have nothing to do with this spec:
  - the Postgres-backed integration-sandbox suites (Postgres not running on 5433);
  - the configurable-governance live suites;
  - the token-budget suites.
  No `release-replay` or `implement-rigor-ladder` test failed.
- Check 1c (e2e): no gates configured, skipped.
- `gate_outcomes` emitted once, with `manifest-sha 86296c4`: test=pass, quality-gate=pass, integration-test=fail.

## Check 1.5: Source Manifest Verification: PASS
- `Check 1.5: PASS — source manifest matches (sha: 86296c4)`.
- All 30 manifest files are committed to git.

## Check 1.6: Code-Side Drift: PASS
- `{"drifted":false,"drift_source":null,"drift_at":null}`.

## Check 2: Spec Compliance: PASS_WITH_NOTES

| AC | Verdict | Evidence |
|---|---|---|
| 1. Fixture files, lockfile SHA, 57/3/1/2 probe counts | PASS | `fixture-release-replay-hono/fixture.json:1-7`, `seed/overlay.patch:1-25`, `tests/lib/evals/release-replay-fixture-files.test.mjs:265-345` |
| 2. `--prepare-fixture` builds and calibrates the cache | PASS (unit) / **PENDING** (live calibration against hono, Task 13) | `release-replay-prepare.mjs:266-343`, `release-replay-prepare.test.mjs:77-133` |
| 3. `--dry-run --fixture release-replay-hono` task table | PASS | `run-ab-eval.mjs:315-391`, `implement-rigor-ladder-smoke.test.mjs:372-389` |
| 4. Sandbox and scorer unit test | PASS | `release-replay-sandbox.test.mjs:48-60, 109-121, 203-226, 300-312` |
| 5. Cache resolution and marker | PASS | `release-replay-fixture.test.mjs:163-222, 273-295`, `release-replay-prepare.test.mjs:77-144` |
| 6. Prepare and run preconditions | PASS (minor test gap, see flags) | `release-replay-prepare.test.mjs:154-215`, `release-replay-fixture.test.mjs:88-153, 324-329` |
| 7. `--prepare-fixture` with `--mode`, the `FIXTURE_NAMES` enum, nonconvergent unchanged | PASS | `run-ab-eval.mjs:136, 558-587`, `implement-rigor-ladder-smoke.test.mjs:270-283, 391-404, 500-506` |
| 8. Transcript contamination audit | PASS (unit). The live wiring deviates, see the warning below | `contamination-audit.mjs:60-145`, `release-replay-contamination.test.mjs:32-135` |
| 9. `metrics.escalation` derivation | PASS | `release-replay-metrics.mjs:27-76`, `release-replay-metrics.test.mjs:16-78` |
| 10. `--compare` columns | PASS | `release-replay-compare.test.mjs:81-178` |
| 11. `--evaluate` threshold logic, pass and fail case per threshold | PASS | `release-replay-metrics.mjs:273-438`, `release-replay-thresholds.test.mjs:136-369` |
| 12. Too-few-runs refusal, no `BASELINE_MISSING` on release-replay, `ev1` baseline kept | PASS | `run-ab-eval.mjs:1758-1799`, `release-replay-thresholds.test.mjs:371-387, 464-482`, `implement-rigor-ladder-usage.test.mjs:267-301` |
| 13. `results/` holds 3 or more valid runs per arm and every release threshold is met | **PENDING** (Task 13). `results/release-replay-hono/` does not exist yet | n/a |
| 14. `ev1` depth, tripwire, lite-cap and D1–D4 thresholds met on the current resolver | **PENDING** (Task 13 re-runs). The logic is tested at `run-ab-eval.mjs:1610-1676` | n/a |
| 15. Plain-arm paragraph of `fixture/README.md` | PASS | `fixture/README.md:122-125`, `implement-rigor-ladder-smoke.test.mjs:475-481` |
| 16. `npm test` passes, including the EV-4 `--dry-run` smoke for both fixtures | PASS | Check 1a, and `implement-rigor-ladder-smoke.test.mjs:19, 372` |

### Warning: the live contamination audit allows the whole system temp directory
- The spec (Behavior at spec line 225) allows only "the sandbox, the harness's plugin root, and the temp directories the harness created".
- `tests/evals/implement-rigor-ladder/run-ab-eval.mjs:1380` passes `sandbox.tempRoot` as an allowed root. In a live run, `liveReleaseRun` (`run-ab-eval.mjs:1458`) sets it to `tmpdir()`. `buildReleaseSandbox` creates the run directory one level below that, as `runDir` (`release-replay-sandbox.mjs:71`), and returns both values (`:109`). The orchestrator confirmed this by reading those lines.
- Effect: during a live run, a read of anything under `$TMPDIR` is not flagged. That includes a cached hono clone, which holds the probe commits, when `ADEV_EVAL_CACHE` points under the temp directory.
- Fix: pass `sandbox.runDir` instead of `sandbox.tempRoot`, and add a run test that pins the production allowed roots.
- **This should be fixed before Task 13's live runs**, because the audit is what makes those runs valid or invalid. It does not affect any unit-tested acceptance criterion.

### Test-integrity flags
1. No test drives the run-path `FIXTURE_NODE_MISMATCH` check at `run-ab-eval.mjs:1502`. Only the shared `checkNodeMajor` unit test and the marker `node_major` check cover it.
2. No test pins the production audit roots, so the warning above goes undetected. `release-replay-run.test.mjs:62` uses a synthetic `tempRoot`.
3. No skips, `.only`, loose matchers or vacuous assertions were found. The 10 release-replay, smoke and usage suites: 210 of 210 pass.

### Scope expansion: none detected
- All 30 implementation files in `fa34149b^..94043783` are in `source-manifest.files`.
- INFO: f87b6c73 is an operator-requested change outside this spec. It touches `.context-index/governance/risk-policies.yaml`, `tests/cli/implement-batches.test.mjs`, `tests/governance/risk-policies-implement-mode.test.mjs` and `tests/risk-tiers/implement-mode-presets.test.mjs`. Not a defect.

## Cross-Repo Dependency Validation: N/A
- N/A: no cross-repo `depends-on` references.

## Check 4: Constitution Compliance: PASS_WITH_NOTES
- **Architecture boundaries: PASS.**
  - `git diff --name-only fa34149b^..f87b6c73 -- hooks cli .claude-plugin .cursor-plugin lib skills templates package.json package-lock.json` is empty. All changed paths are under `tests/**` or `.context-index/**`.
  - The `seed/package-lock.json` is fixture data for the replayed external project, not a dependency of this project.
- **Non-negotiable principles: PASS.**
  - No new dependencies, and no manifest or version diff.
  - All 21 changed `.mjs` files import only `node:*` or relative modules. A grep for `require(` and `module.exports` found no matches.
  - No SKILL.md or hook was touched.
- **Coding standards: PASS_WITH_NOTES.**
  - Kebab-case file names, imports ordered built-ins first, and no provenance or narration comments (grep of the added lines). No hard-coded `~/.claude/`: `run-ab-eval.mjs:944` was already there and can be overridden through `CLAUDE_CONFIG_DIR`.
  - All 15 commits carry `Spec:` trailers, and Tasks 1-12 carry `Plan-task:`.
  - Minor note: the snake_case locals `by_task` and `fair_by_task` at `release-replay-sandbox.mjs:179,182` exist only to produce the spec's wire keys through object shorthand. `byTask` with an explicit `by_task:` key would follow the camelCase rule strictly.

## Check 8: Boundary Compliance: PASS
- `no boundary violations in 75 changed file(s) against 3 rule(s)`. No findings.
- Disabled: `no-manual-version-bump`. The boundary evaluator matches file content, not diffs, so a version field is not a version bump and the rule would fire on package.json forever. It needs a diff-aware evaluator.

## Check 9: Transition Gates: PASS
- Transition: implement-to-validate.
- `test`: pass (recorded-pass), `command_attested: true`.

## Check 11: Visual Verification: N/A
- SKIP: there are no UI files in the implementation diff, so visual verification does not apply.

## Check 14: Gate Executability: PASS_WITH_NOTES
- `adev gate doctor --json`: 0 errors, 4 warnings.
- `runner-unknown` for `test`, `quality-gate` and `integration-test`: collection could not be verified for `npm test` and `npm run test:evals`.
- `ci-gate-not-invoked` for `integration-test`: `npm run test:evals` is not in any CI workflow.

---

**Summary:** 9 checks dispatched: 5 passed (1.5, 1.6, 8, 9, preflight), 4 passed with notes (1, 2, 4, 14), 0 failed, and 1 skipped (11, no UI files). Three acceptance criteria (AC 2 live calibration, AC 13 and AC 14) are pending operator execution of Task 13.

**Recommended before Task 13:**
- Fix the audit allowed-root deviation at `run-ab-eval.mjs:1380` and pin it with a run test.
- Optionally add a run-path `FIXTURE_NODE_MISMATCH` test.

**Post-validation actions taken:**
- The spec status is left at `implemented`, not moved to `validated`, because AC 13 and AC 14 cannot be met until Task 13 runs.
- Issues on epic epic-hh5ckc were not auto-closed for the same reason.
- Merge policy: open a PR. Do not merge directly to `main`.

---

> **Note for users comparing with historic reports:** Checks 3, 5, 6, 7, 10, 11 (when no UI files), 12, and 13 have been relocated by `check-set-restructure.spec.md`. See:
>
> - `/adev:review-specs`: ADR compliance (formerly Check 5), cross-cutting compliance (formerly Check 6), specialist review (formerly Check 7), and charter consistency (formerly Check 3, now covered by Check 2's scope-expansion sub-finding).
> - `/adev:hygiene` Audit Pass 20: platform drift (formerly Check 10).
> - `/adev:reconcile` lifecycle-sync: lifecycle reconciliation (formerly Check 12, with `--fix` as the default mode).
> - `hooks/post-validate-extract-heuristics.{sh,mjs}`: heuristic extraction (formerly Check 13 / `check-12-heuristic-extraction`), now a non-blocking Stop-event hook.
>
> Historic `.validate.md` reports continue to use the pre-restructure numbering. The gaps in the surviving inventory (Checks 1, 1.5, 1.6, 2, 4, optionally 8 and 9) are intentional, to keep reports readable.
