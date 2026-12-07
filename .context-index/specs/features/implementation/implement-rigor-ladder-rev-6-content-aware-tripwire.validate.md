---
kind: validate
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
plan: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.plan.md
date: 2026-12-06
tier: full
verdict: PASS_WITH_NOTES
---

# Validation Report: Amendment: Implement Rigor Ladder rev 6, content-aware lite tripwire

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
> **Plan:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.plan.md
> **Overall Status:** PASS (with notes)
> **Rigor tier:** full (risk_level medium → `validate_mode: full`)
> **Advisory:** implemented without per-task review: 10 (2, 3, 4, 5, 7, 8, 10, 11, 12, 13)
> **Advisory:** one reviewer under the lite cap: 2 (1, 9)
> **Advisory:** dispatches off their model tier: 1 — task 6 implementer, tier `capable`, expected `claude-sonnet-5-5`, passed none (`MODEL_NOT_PASSED`)

Implementation commits: 5508b5f3..5d95ec16 (764dbcc6 = spec/review/plan/routing artifacts). The in-tree `lite-report` (`node cli/index.mjs implement lite-report`) returns `undeclared: []`, so no undeclared-path advisory row.

---

## Check 1: Quality Gates — PASS (with notes)

- Check 1a (fast): `npm test` — PASS (83s; 10,987 tests, 10,985 pass, 0 fail, 2 todo). Gates `test` and `quality-gate` share this command and were recorded from the one run.
- Check 1b (integration): `npm run test:evals` — FAIL, warning severity (`required: false`), 70s; 372 tests, 345 pass, 27 fail. Every failure is in suites this branch did not touch: `tests/evals/configurable-governance/*` (review-specs install/registry), `tests/evals/integration-sandbox/*` (need Postgres on port 5433), `tests/evals/token-optimization/token-budget-eval` (conditional-loading regex against build/plan SKILL.md). `git diff --name-only 764dbcc6^..HEAD` touches none of those suites or the skills they read, so these failures predate this branch.
- Check 1c (e2e): no gates configured, skipped.
- `gate_outcomes` recorded: test=pass, quality-gate=pass, integration-test=fail; manifest sha 32a7806.

## Check 1.5: Source Manifest Verification — PASS
- `adev source-manifest verify`: PASS, manifest matches (sha 32a7806). The in-tree CLI agrees.
- Every manifest file has been committed.

## Check 1.6: Code-Side Drift — PASS
- `drift_detected: false`.

## Check 2: Spec Compliance — PASS (with notes)
- BEH-7 ordinary paths: PASS. Advisory with 20-path cap, `app/[id]`, tests/docs, fixture `.context-index` under `tests/`, non-exact mirror, no keys on escalation. Code in `lib/implement/review-depth.mjs` (`liteTripwire`, `classifyUndeclaredPath`); tests in `tests/lib/implement/review-depth-tripwire.test.mjs` and `review-depth-mirror-exemption.test.mjs`.
- BEH-7 context-index escalation, every listed case: PASS (`tests/lib/implement/classify-undeclared-path.test.mjs`). The plan/routing-sidecar rule fires regardless of location. That is stricter than the spec and fails safe.
- BEH-7 bookkeeping-only edits stay lite: PASS.
- BEH-7 reads use git objects only (`--end-of-options`, commit-id validation, argv arrays): PASS.
- BEH-7 advisory surfaces (research, hygiene/blockers): PASS.
- BEH-7 fail-closed (unterminated frontmatter, missing base, `..`, newline, oversize path): PASS.
- BEH-7 Result table (governance-artifact alone gives quick with cap null; special-entry; risk-policies gives both legs with cap quick; never full; never `scope-mismatch`): PASS.
- `review_depth_resolved` event keys appear only on lite with an advisory, and the validator rejects each listed case: PASS (`lib/lifecycle-state.mjs`, `tests/lifecycle/review-depth-resolved-event.test.mjs`).
- Sensitive set gains git and agent hook locations (`hooks/**` configured; `src/hooks/useThing.js` not sensitive): PASS.
- BEH-10 `lite-report` `undeclared` list, validate rows and skill text: PASS.
- EV-1 (Task 7 undeclared-target, 6 lite-eligible; hono Task 5 undeclared-target; thresholds): PASS.
- Nonconvergent fixture re-seeded on `src/auth/sku-allowlist.mjs` (tripwire-target): PASS.
- EV-5 replay (`trip_causes` by leg, `advisory` tally, no `scope-mismatch`, target met): PASS. Trip causes are governance-artifact 28, sensitive-path 4, special-entry 3. The `boundary` key is omitted at zero count. Measured trips are 33 against an expected 14-18; ADR 0020 discloses this.
- Governance: ADR 0020 amendment, the in-place notes in `lifecycle-event-log.spec.md` and `test-depth-policy.spec.md`, and immutability: PASS. `git diff --stat 764dbcc6^..HEAD` shows **no change** to `implement-rigor-ladder.spec.md`, `implement-rigor-ladder-rev-5-ev1-release-replay.spec.md` or `graduated-review-depth-rev-13-rigor-ladder.spec.md`.
- Live surfaces: PASS. `grep -rn scope-mismatch skills docs lib` finds nothing. The codex and opencode provider mirrors are byte-identical to canonical, except the provider-specific frontmatter description in `validate/SKILL.md`. `scripts/sync-provider-skills.mjs` was not re-run.
- Lite-task commits (a37511e0, 3e05a377, cf5b4d6c, 42592230, d896192c, 26d82ef6, cc909f97, b4da1799, d2536c66, 0a00b117): reviewed, no defects. Test changes that pin the old shape were updated by the spec itself and keep strict `deepEqual` assertions.
- **Scope expansion detected (warning):** `.context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md` was edited in 863c5eb3 (task 6), a byte-count refresh after `skills/validate/SKILL.md` grew. It is in neither the plan nor `source-manifest.files`. Recommended action: add this path to the spec's `source-manifest.files`, or revert the change.

## Cross-Repo Dependency Validation — N/A
- No cross-repo `depends-on` references.

## Check 4: Constitution Compliance — PASS (with notes)
- Architecture boundaries: PASS. No diff in `hooks/`, `cli/`, `.claude-plugin/`, `.cursor-plugin/` or `package.json`, and no new skill was added.
- Non-negotiable principles: PASS. No new dependencies, pure ESM (no `require(` or `module.exports` in added `lib/` lines), hook protocol unchanged, version parity untouched.
- Coding standards: PASS. Functions are camelCase (`classifyUndeclaredPath`, `isTripwireExempt`, `isRegeneratedProviderMirror`) and files kebab-case. No inline Node in SKILL.md. `skills/validate/SKILL.md` is 20,324 bytes, under the 65,536-byte cap. No provenance or change-narration comments in source.
- Note: `skills/implement/graduated-review-depth.md` has a mildly history-flavoured line ("`batched-task` is no longer a floor leg …"). It also states the current rule, so this is low severity.

## Check 8: Boundary Compliance — PASS
- `adev boundaries check --json`: PASS, no boundary violations in 10 changed files against 3 rules.
- Disabled: `no-manual-version-bump`, because the boundary evaluator matches file content, not diffs, and needs a diff-aware evaluator.

## Check 9: Transition Gates — PASS
- Transition: implement-to-validate.
- `test`: pass (recorded-pass, command_attested: true).

## Check 11: Visual Verification — N/A
- No UI files in the implementation diff, so visual verification does not apply.

## Check 14: Gate Executability — PASS (warnings)
- `adev gate doctor --json`: 0 errors, 4 warnings. `runner-unknown` for `test`, `quality-gate` and `integration-test` (`npm test` wraps `scripts/run-tests.mjs`). `ci-gate-not-invoked` for `integration-test`.

---

**Summary:** 9 passed (4 with notes), 0 failed, 1 skipped (Check 11 N/A). Follow-ups:
1. Add `.context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md` to `source-manifest.files`, or accept the out-of-scope edit.
2. The integration-tier eval failures predate this branch and are tracked separately. Configurable-governance and token-budget suites fail without infra; integration-sandbox needs Postgres.
3. The task 6 implementer was dispatched without an explicit model (`MODEL_NOT_PASSED`).

---

> **Note for users comparing with historic reports:** Checks 3, 5, 6, 7, 10, 11 (when no UI files), 12, and 13 have been relocated by `check-set-restructure.spec.md`. See:
>
> - `/adev:review-specs` — ADR compliance (formerly Check 5), cross-cutting compliance (formerly Check 6), specialist review (formerly Check 7), and charter consistency (formerly Check 3, now covered by Check 2's scope-expansion sub-finding).
> - `/adev:hygiene` Audit Pass 20 — platform drift (formerly Check 10).
> - `/adev:reconcile` lifecycle-sync — lifecycle reconciliation (formerly Check 12).
> - `hooks/post-validate-extract-heuristics.{sh,mjs}` — heuristic extraction (formerly Check 13), now a non-blocking Stop-event hook.
