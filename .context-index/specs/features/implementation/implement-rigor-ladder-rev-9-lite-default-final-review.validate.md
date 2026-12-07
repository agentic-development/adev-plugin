---
kind: validate
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
plan: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.plan.md
date: 2026-12-06
tier: full
verdict: PASS_WITH_NOTES
---

# Validation Report: Amendment: Implement Rigor Ladder (targeting rev 9) — lite as the shipped default, one review at the end of every run

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
> **Plan:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.plan.md
> **Overall Status:** PASS (with notes)
> **Rigor tier:** full (risk_level medium → `validate_mode: full`)
> **Advisory:** implemented without per-task review: 7 (1, 2, 3, 4, 5, 6, 7); covered by the run's final review
> **Advisory:** dispatches off their model tier: 1 — task 8 implementer (tier `capable`, expected `claude-sonnet-5-5`, passed none): `MODEL_NOT_PASSED`

Infrastructure preflight: PASS (no `infra_requirements`). Gate load: domain `software` (project level), 3 gates, no warnings. Skill extensions: none.

---

## Check 1: Quality Gates — PASS (with notes)

- Check 1a (fast): `npm test` (gate `test`) — PASS. The first run, at 88s, failed 1 of 11,070 tests: `hermeticity property 11` in `tests/lib/evals/skill-regression-hermeticity.test.mjs:1910`. The cause was an ignored `.context-index/.context-preflight-ok` file appearing in the main worktree while a concurrent session was active. Run alone, that file passed 37/37. A full re-run passed 11,068 tests with 0 failures and 2 todo. This is the documented intermittent concurrent-write flake.
- Check 1a (fast): `npm test` (gate `quality-gate`) — PASS. It runs the same command as gate `test` and is covered by the full re-run above.
- Check 1b (integration): `npm run test:evals` (gate `integration-test`, severity warning, `required: false`) — FAIL (warning), 87s. 355 of 382 passed; 27 failed. These are the 27 pre-existing environmental failures. They are in configurable-governance (13), integration-sandbox build-with-db/build-without-db/reality-check (12) and token-budget-eval (2). None touch this amendment's surface.
- Check 1c (e2e): no gates configured, skipped.
- One `validator_report` carries `gate_outcomes`: test=pass, quality-gate=pass, integration-test=fail. Its manifest sha is `1ad7f78`.

## Check 1.5: Source Manifest Verification — PASS

- `adev source-manifest verify`: the source manifest matches (sha `1ad7f78`).
- All 23 manifest files are committed. The latest commits are 44877fe7, 91347ac7, 0c8d1c9a, 5b15ac7e, f21f9623, ec3713b0, d94f6209 and 4ab88f60.

## Check 1.6: Code-Side Drift — PASS

- `adev verify spec --check-drift`: `drifted: false`.

## Check 2: Spec Compliance — PASS (with notes)

- AC1 (init defaults): PASS. In `lib/cli/init-prompt-implement-rigor.mjs`, `PRESET_DEFAULTS` gives lite for prototype and standard and full for strict. The menu marks lite "(default)". The lite warning prints only when lite is written, and it names the final review beside `/adev:validate`. The quick no-write branch is removed. Tests pass: `tests/cli/init-prompt-implement-rigor.test.mjs`.
- AC2 (templates): PASS. `templates/risk-policies-template.yaml` and `templates/risk-tiers/prototype/risk-policies.yaml` set medium and low to lite, and high stays quick. The header comment is rewritten. Tests pass: `tests/risk-tiers/implement-mode-presets.test.mjs`.
- AC3 (fallback unchanged): PASS. `lib/implement/review-depth.mjs` only exports an `isSpecialEntryMode` helper. The default-quick resolver tests pass unchanged, and a new end-to-end test from the scaffolded policy passes.
- AC4 (final review always runs): PASS. `skills/implement/references/steps/step-3-final-review.md` has no all-lite skip. It covers:
  - the 2-pass bound
  - a fix commit with a `Spec:` trailer
  - the guard-paths check
  - a single fail-fast gate re-run
  - the halt, reported as `LOOP_BUDGET_EXHAUSTED` / BLOCKED

  `failure-path-exit-event.md`, `lite-mode.md` §6, `step-4-completion.md` and `skills/build/references/pipeline/step-4-implement.md` are consistent with it.
- AC5 (guard verb): PASS. `cmdGuardPaths` in `lib/cli/implement.mjs`:
  - validates its inputs before it reads governance
  - reads rules at `--run-base`
  - checks the operands together with the staged set
  - reports the legs malformed, special-entry, sensitive-path, boundary and governance
  - always exits 0

  Tests pass: `tests/cli/implement-guard-paths.test.mjs`.
- AC6 (no stale default statements): PASS. The D1–D4 test and its negative controls pass in `tests/docs/implement-rigor-ladder-docs.test.mjs`. "Never supply lite" is removed from `skills/init/references/behavior-by-project-state.md`.
- AC7 (ADR): PASS. `.context-index/adrs/0020-implement-rigor-ladder.md` has the Revision 9 note at line 41 and the "Amendment: revision 9" section at lines 203–211.
- AC8 (mirrors and suite): PASS. `node scripts/sync-provider-skills.mjs --check` reports 0 updated and 551 up to date. The 9 relevant test files pass: 277 pass, 0 fail.
- Lite tasks 1–7: their commits were selected by the `Spec:` + `Plan-task:` trailers (44877fe7, 91347ac7, 0c8d1c9a, 5b15ac7e, f21f9623, ec3713b0, d94f6209) and reviewed in full. No defects.
- Test integrity: no findings.
- **Scope expansion detected (warning):** 7 test files changed that are not in `source-manifest.files`. Only `tests/cli/implement-guard-paths.test.mjs` is declared. The other seven are:
  - `tests/cli/implement-resolve-depth.test.mjs`
  - `tests/cli/init-prompt-implement-rigor.test.mjs`
  - `tests/docs/implement-rigor-ladder-docs.test.mjs`
  - `tests/risk-tiers/implement-mode-presets.test.mjs`
  - `tests/skills/build-step4-blocked-halt.test.mjs`
  - `tests/skills/implement-rigor-ladder.test.mjs`
  - `tests/skills/init-implement-rigor-step.test.mjs`

  The spec's Evaluation section mandates these edits. Recommended action: add them to `source-manifest.files`. `providers/codex/**` and `providers/opencode/**` are regenerated mirrors of declared skill files.

## Cross-Repo Dependency Validation — N/A

- N/A: there are no cross-repo `depends-on` references.

## Check 4: Constitution Compliance — PASS (with notes)

- Architecture boundaries: PASS.
  - The only added file is `tests/cli/implement-guard-paths.test.mjs`.
  - There is no diff to `hooks/`, `cli/` or `.claude-plugin/`.
  - `package.json`, the plugin manifests and the lockfile are unchanged, so there is no new dependency and no version bump.
  - `adev implement guard-paths` is a subcommand of an existing verb.
- Non-negotiable principles 1–5: PASS. The only new imports in `lib/cli/implement.mjs` are relative (`../test-strategies/sensitive-paths.mjs`, `../test-strategies/manifest.mjs`). The diff adds no `require(` or `module.exports`. Skills stay markdown and name `adev implement guard-paths` at `step-3-final-review.md:27,30`. No hooks or version files changed.
- Coding standards: PASS.
  - Files use kebab-case and functions use camelCase.
  - Fatal CLI paths call `process.exit(1)`.
  - The diff adds no provenance or change-narration comments.
  - No inline Node appears in SKILL.md.
  - SKILL.md sizes are implement 19,460 B, validate 20,359 B and init 8,051 B, all under 65,536.
  - Pointers are anchored with `<ADEV_ROOT>`.
- Note (Minor, informational): the header comment on `guard-paths` in `lib/cli/implement.mjs` is long. It states constraints, so it is not a violation.

## Check 8: Boundary Compliance — PASS

- `adev boundaries check --json`: PASS, with no boundary violations in 10 changed files against 3 rules.
- Disabled: `no-manual-version-bump`. The boundary evaluator matches file content, not diffs, and a version field is not a version bump. The rule needs a diff-aware evaluator.

## Check 9: Transition Gates — PASS

- Transition: implement-to-validate.
- test: pass (recorded-pass, `command_attested: true`).

## Check 11: Visual Verification — N/A

- SKIP: no UI files are in the implementation diff, so visual verification does not apply.

## Check 14: Gate Executability and Test Collection — PASS (with notes)

- `adev gate doctor --json`: 0 errors, 4 warnings.
  - `runner-unknown` on gates `test`, `quality-gate` and `integration-test`: collection was not verified.
  - `ci-gate-not-invoked` on gate `integration-test`.

---

**Summary:** 9 checks passed (4 of them with notes), 0 failed, 1 skipped (Check 11, no UI files).

---

> **Note for users comparing with historic reports:** `check-set-restructure.spec.md` moved Checks 3, 5, 6, 7, 10, 11 (when no UI files are present), 12 and 13 elsewhere:
>
> - `/adev:review-specs` covers ADR compliance (formerly Check 5), cross-cutting compliance (formerly Check 6) and specialist review (formerly Check 7). Charter consistency (formerly Check 3) is now covered by Check 2's scope-expansion sub-finding.
> - `/adev:hygiene` Audit Pass 20 covers platform drift (formerly Check 10).
> - `/adev:reconcile` lifecycle-sync covers lifecycle reconciliation (formerly Check 12), with `--fix` as the default mode.
> - `hooks/post-validate-extract-heuristics.{sh,mjs}` covers heuristic extraction (formerly Check 13 / `check-12-heuristic-extraction`). It is now a non-blocking Stop-event hook.
>
> Historic `.validate.md` reports keep the pre-restructure numbering. The surviving checks (1, 1.5, 1.6, 2, 4, and optionally 8 and 9) keep their original numbers, so the gaps are intentional.
