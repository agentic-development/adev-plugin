---
kind: validate
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
plan: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.plan.md
date: 2026-12-06
tier: full
verdict: PASS_WITH_NOTES
---

# Validation Report: Amendment: Implement Rigor Ladder rev 7, tripwire noise sources

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
> **Plan:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.plan.md
> **Overall Status:** PASS (with notes)
> **Rigor tier:** full (risk_level medium → `validate_mode: full`)
> **Advisory:** implemented without per-task review: 6 (1, 2, 3, 4, 5, 6)

Implementation commits: run base 38972fce, commits 1306029a..07e2bd13. Lite-task scope (anchored `Spec:` + `Plan-task:` greps): Task 1 1306029a, Task 2 2294f871, Task 3 ddec9926, Task 4 ceafc789, Task 5 db9619a5, Task 6 3a837a2a and 822378a8; 07e2bd13 stamps the spec `implemented`. Every task resolved `lite`, so the run had no per-task or final reviewer; Check 2 below is the only review of this diff. The in-tree `lite-report` returns `capped: []` and `undeclared: []`. The dispatch-model audit recorded 15 dispatches with no mismatches and no unrecorded dispatches.

---

## Check 1: Quality Gates — PASS (with notes)

- Check 1a (fast): `npm test` — PASS (73s; 11,024 tests, 11,022 pass, 0 fail, 2 todo). Gates `test` and `quality-gate` share this command and were recorded from the one run.
- Check 1b (integration): `npm run test:evals` — FAIL, warning severity (`required: false`), 68s; 379 tests, 352 pass, 27 fail. Every failure is in a suite this diff does not touch: `tests/evals/configurable-governance/*`, `tests/evals/integration-sandbox/*` (Postgres on port 5433), and `tests/evals/token-optimization/token-budget-eval` (plan/build SKILL.md conditional-loading pointers). `git diff --name-only 38972fce..HEAD` has no overlap with those files. The rev-6 validate report records the same 27 failures. This spec's own evals pass, including `replay imports the shipped resolver and is deterministic`, `tripSource attributes each source`, and `the committed results/distribution.json has trip_sources with the six keys`.
- Check 1c (e2e): no gates configured, skipped.
- `gate_outcomes` recorded: test=pass, quality-gate=pass, integration-test=fail; manifest sha 867bce6.

## Check 1.5: Source Manifest Verification — PASS

- `source manifest matches (sha: 867bce6)`. All 19 listed files are committed.

## Check 1.6: Code-Side Drift Warning — PASS

- `drifted: false`.

## Check 14: Gate Executability — PASS (with notes)

- `adev gate doctor --json`: 0 errors and 4 warnings. Three are `runner-unknown` (`npm test` ×2, `npm run test:evals`). One is `ci-gate-not-invoked` (`integration-test`). All four predate this diff.

## Check 2: Spec Compliance — PASS (with notes)

| Acceptance criterion | Verdict | Evidence |
|---|---|---|
| Lifecycle appends | PASS | `lib/implement/review-depth.mjs:624-730` (`isScrutinyOnlyEvent`, `isScrutinyOnlyLogAppend`, `toBuffer`). It runs at :783, before the `M` bookkeeping-only case. Every failure path returns false, so the record stays `governance-artifact`. All 908 real `spec_amended`/`code_drift_detected` lines in the repo's logs classify `exempt`. The cases are in `tests/lib/implement/classify-undeclared-path.test.mjs`. |
| Charter old value | PASS | `CHARTER_STATUS_FROM` now starts at `capabilityStatusRank('—')`, which is 0. Three `—`→`implementing` rows classify exempt. An empty cell and `—`→`validated` classify `governance-artifact`. |
| Through the resolver | PASS | Two new `STAYS_LITE` cases in `tests/lib/implement/review-depth-tripwire.test.mjs`. |
| Rev-6 unchanged | PASS | `git diff` of both existing test files has no removed lines. Output Contract K (`excludeOwnLifecycleLogTouch`) still drops only the `M` own-log record. |
| `land-artifacts` | PASS (minor defect 1) | `lib/cli/implement.mjs:196-387`. Checked in temp repos: symlink escape gives `LAND_PATH_REJECTED`; a missing flag prints the usage line; a staged unrelated file stays staged; a rejecting hook gives `LAND_ARTIFACTS_FAILED` and the paths go back to untracked; the charter fallback works. Detached HEAD is checked before any write, and every git call takes an argv array. 18/18 tests pass in `tests/cli/implement-land-artifacts.test.mjs` and `plan-check-declared.test.mjs`. |
| `check-declared` | PASS | `lib/cli/plan.mjs`, registered in `cli/index.mjs`. `PLAN_NOT_FOUND` exits 1. The text form prints `<task_id>: <path>, <path>`. The scan includes the `**Files:**` block, but the declared-set filter removes those paths, so the output matches what the spec describes. |
| Skill text | PASS | `skills/implement/SKILL.md:49-60` runs `land-artifacts` before `check-flags`. `step-5-write-the-plan.md:25-33` runs `partial commit` then `check-declared`. Both file-count limits exclude `.context-index/`. The sidecar-commit regex matches nothing under `skills/` or `docs/`. |
| Figures | PASS (test-integrity notes) | `tests/skills/spec-figures-current.test.mjs` checks the three bounds against the tree and parses the ceiling (428,028 = 856,056 / 2) from the spec. It keeps the no-suite-total test, and asserts that none of the four exact forms appears. |
| EV-5 | PASS | `trip_sources` is figures-spec 11, own-lifecycle-add 4, special-entry 3, implemented-spec-body 2, governance-config 4, other-context-index 4 (sum 28). lite is 69.6% and full 10.7%. The replay passes a non-null `planPath`, and `bookkeepingFilter` is record-aware. `tripSource` has one test per source, a first-match test, and a status-`A` own-log test. |
| Governance | PASS | The ADR 0020 revision-7 section's figures match `distribution.json` exactly. The diff on `implement-rigor-ladder.spec.md` and the rev-6 spec is empty. 822378a8 corrects the ADR's "Open" bullet: the all-`lite` run had no final reviewer. |
| Provider mirrors | PASS | Re-running `node scripts/sync-provider-skills.mjs` leaves `providers/` unchanged. |
| `npm test` passes | PASS | Check 1a. |

**Defects (minor, non-blocking):**

1. `lib/cli/implement.mjs:378`: the temp message directory leaks on the failure path. `landFail()` calls `process.exit(1)` inside the `try` at :364-383, so the `finally { rmSync(msgDir) }` never runs. Confirmed with a rejecting `pre-commit` hook and an isolated `TMPDIR`: `adev-land-artifacts-*` is left behind. BEH-18 says the message file is "removed afterward". Fix: remove `msgDir` before calling `landFail`, or record the failure and exit after the `finally`.
2. `lib/implement/review-depth.mjs` `isScrutinyOnlyEvent` (~:658): the type of `obj.event` is not checked. `Object.hasOwn(SCRUTINY_ONLY_EVENTS, obj.event)` coerces its key, so `{"event":["spec_amended"], …}` classifies `exempt`. No gate is reachable this way, because readers compare `event` with `===`. It is still looser than the spec's "each value is of the stated type". Fix: require `typeof obj.event === 'string'`.

**Deviations in the fail-closed direction (notes):** the classifier caps an append at 20 lines and 64 KiB, and requires ISO-8601 `ts`/`drift_at`. These caps are stricter than BEH-7, and ADR 0020 BD-2 records them. A CRLF-terminated appended line is admitted (`JSON.parse` accepts a trailing `\r`). That is harmless, because readers parse it the same way.

**Test-integrity notes:**
- `spec-figures-current.test.mjs`: the "fails one byte over the ceiling" case exercises only the local `totalWithinBound` helper (`total <= ceiling`), not the tree check. Only `EXACT_FORMS[0]` has a reintroduction fixture. Nothing asserts that the dated measurement is present.
- `implement-land-artifacts.test.mjs` does not assert temp-dir cleanup on the failure path, which would have caught defect 1.

**Scope expansion sub-finding:** none. Paths outside `source-manifest.files` are regenerated provider mirrors, modified existing test files, the spec itself, and the CLI-written lifecycle log.

**Spec edits by Task 6 / 07e2bd13:** frontmatter status and source-manifest, BEH-19's `readTaskFiles` location, and the nothing-to-land row, which gains `ignored: []` to match BEH-18's Output line. None changes the contract.

## Check 4: Constitution Compliance — PASS

- Architecture boundaries: PASS. The only `cli/index.mjs` change is one verb-table line, `["plan", () => import("../lib/cli/plan.mjs")]`. The diff adds no new skill and touches no hook, plugin registration or `package.json`.
- Non-negotiable principles: PASS. New imports are only `node:*` built-ins and relative modules, and the code is pure ESM. There is no version bump, and no inline Node under `skills/`. The changed SKILL.md bodies are ~19 KB, under the 65,536 B cap.
- Coding standards: PASS. Imports are ordered, functions camelCase and files kebab-case, and fatal errors exit with `process.exit(1)`. Every commit carries a `Spec:` trailer, and each task commit also carries its `Plan-task:` trailer. The diff adds no provenance or change-narration comments. One JSDoc line in `replay-distribution.mjs` cites `BEH-18` and also enumerates the constraint, which CLAUDE.md allows.

## Check 8: Boundary Compliance — PASS

- `no boundary violations in 10 changed file(s) against 3 rule(s)`.
- Disabled: `no-manual-version-bump`. Its reason: the boundary evaluator matches file content, not diffs, so a version field is not a version bump and this rule would fire on package.json forever; it needs a diff-aware evaluator.

## Check 9: Transition Gates — PASS

- Transition: implement-to-validate.
- `test`: pass (recorded-pass, `command_attested: true`).

## Check 11: Visual Verification — N/A

- No UI files in implementation diff — visual verification not applicable.

---

**Summary:** 9 checks dispatched. 9 passed, 4 of them with notes. 0 failed. Check 11 skipped (no UI files).

**Follow-ups:** fix the two minor defects and add a cleanup assertion to the `land-artifacts` failure-path test. Optionally strengthen the figures test with real-tree over-ceiling and per-form reintroduction fixtures.

---

> **Note for users comparing with historic reports:** Checks 3, 5, 6, 7, 10, 11 (when no UI files), 12, and 13 have been relocated by `check-set-restructure.spec.md`. See:
>
> - `/adev:review-specs` — for ADR compliance (formerly Check 5), cross-cutting compliance (formerly Check 6), specialist review (formerly Check 7), and charter consistency (formerly Check 3, now covered by Check 2's scope-expansion sub-finding).
> - `/adev:hygiene` Audit Pass 20 — for platform drift (formerly Check 10).
> - `/adev:reconcile` lifecycle-sync — for lifecycle reconciliation (formerly Check 12, with `--fix` as the default mode).
> - `hooks/post-validate-extract-heuristics.{sh,mjs}` — for heuristic extraction (formerly Check 13 / `check-12-heuristic-extraction`), now a non-blocking Stop-event hook.
>
> Historic `.validate.md` reports continue to use the pre-restructure numbering; the gaps in the surviving inventory (Checks 1, 1.5, 1.6, 2, 4, optionally 8 and 9) are intentional to preserve report readability.
