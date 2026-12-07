---
kind: validate
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md
plan: .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.plan.md
date: 2026-12-06
tier: full
verdict: PASS_WITH_NOTES
---

# Validation Report: implement-rigor-ladder rev 10 — routing, not `risk_level`, decides per-task review depth

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md
> **Plan:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.plan.md
> **Overall Status:** PASS (with notes)
> **Rigor tier:** full (spec `risk_level: medium` → `policies.medium.validate_mode: full`; no override)
> **Advisory:** implemented without per-task review: 7 (8, 9, 11, 14, 15, 16, 17)
> **Advisory:** one reviewer under the lite cap: 1 (13)
> **Advisory:** dispatches off their model tier: 1 — task 7 implementer, tier `capable`, expected `claude-sonnet-5-5`, passed none (`MODEL_NOT_PASSED`)
> **Advisory:** dispatches with no recorded model: 3 implementer, 0 review-round, 0 spec-review
> **Registry warnings:** profile `browser-review` broadens posture (BROADEN_TOOL playwright, BROADEN_TOOL web-fetch, BROADEN_NETWORK deny → read-only)
> **Validated tree:** HEAD 9c683f2b (merged with origin/main 14453c6a), not only the original task commits.

---

## Check 1: Quality Gates — PASS (with notes)

- Check 1a (fast): `test` — `npm test` — PASS (86s; 11,242 pass / 0 fail / 2 todo)
- Check 1a (fast): `quality-gate` — `npm test` — PASS (86s; 11,242 pass / 0 fail)
- Check 1b (integration): `integration-test` — `npm run test:evals` — FAIL, severity `warning` (83s; 403 pass / 14 fail of 422)
  - The 14 failures are the integration-sandbox Postgres phases, tier2-dispatch-shape context-pack fencing, token-budget-eval conditional-section loading, and the reality-check fixtures.
  - **Not attributable to this branch.** A detached checkout of origin/main (14453c6a) run the same way produces the identical failing-test set (`diff` of the sorted failure lines is empty; 402 pass / 14 fail of 421 on main).
- Check 1c (e2e): no gates configured, skipped.
- Gate outcomes attested once on `validator_report` with `--manifest-sha 86a066c` (the stamp in force when gates ran).

## Check 1.5: Source Manifest Verification — PASS (with notes)

- At validation start: WARN — manifest drifted (expected sha `86a066c`, actual `573f457`). Cause: the post-merge commits 9e6a7238 (restored `parseFrontmatterFields` import in `lib/cli/implement.mjs`, two test realignments) and 9c683f2b (regenerated EV-5 replay).
- All 54 listed files exist and are committed (none untracked).
- After PASS: re-stamped to sha `dfde543`, adding `tests/lib/implement/review-depth-tripwire.test.mjs` (see Check 2 scope expansion). `adev source-manifest verify` now reports PASS.

## Check 1.6: Code-Side Drift Warning — WARN (advisory)

- `drift_detected: true`; source `lib/cli/implement.mjs` at 2026-12-07T00:57:07Z — the restored import after the merge. The spec's behavior is unaffected; the flag is cleared by the re-stamp.

## Check 2: Spec Compliance — PASS (with notes)

- Same routing gives the same depth at any `risk_level`: PASS — `tests/lib/implement/review-depth.test.mjs:480-503` (4 routing × 3 authorizations × both passes × high/medium/low/undefined, deep-equal on depth, source, floor_legs, lite_denied, floor_cap).
- No `risk-level` floor leg: PASS — `lib/implement/review-depth.mjs:1014-1018` pushes only routing, boundary, sensitive-path, critical-finding; `liteGrant` (`:172-184`) takes no risk level and has no `high-risk` denial; source-grep guard at `tests/skills/implement-rigor-ladder.test.mjs:852-893`.
- Lite cap holds on high-risk specs: PASS — `review-depth.mjs:1282`; `review-depth.test.mjs:506-526`.
- One project-wide policy row: PASS — `lib/governance/rigor-mode.mjs:106-118` (`IMPLEMENT_POLICY_LEVEL = "medium"`, `projectImplementMode`); consumed at `review-depth.mjs:1163, 1252`; tests in `tests/cli/implement-check-flags.test.mjs:158,183`, `tests/lib/implement/review-depth.test.mjs:70,242`.
- `LITE_NOT_ALLOWED_FOR_HIGH` retired, `high.implement_mode: lite` accepted: PASS — no occurrence outside the negative assertion at `tests/specs/implement-rigor-ladder-amendments.test.mjs:242`.
- `batches` authorizes lite without resolving the spec: PASS — `lib/cli/implement.mjs:971-990, 1005-1035`; `LITE_AUTHORIZATION_ASSUMED` / `lite-assumed` gone; `INVALID_SPEC_PATH` kept for explicit `--spec`. Tests: `tests/lib/implement/provisional-inputs-parity.test.mjs:167-187`, `tests/lib/implement/risk-level-unwired.test.mjs`, `tests/cli/implement-batches.test.mjs:422-443`.
- Other `risk_level` consumers unchanged: PASS — `rigor-mode.mjs:165-166` still keys review/validate on `riskLevel`. Test-depth `risk-level` floor mentions (`docs/test-strategies.md:210`, `docs/configuration.md:135`) are intentionally kept.
- Init prompt drops the high-risk special case: PASS — `tests/cli/init-prompt-implement-rigor.test.mjs:410-421`.
- EV-5 replay without the risk-level leg: PASS — `tests/evals/implement-rigor-ladder/results/distribution.json` shares lite 0.7656 / quick 0.2274 / full 0.007; `floor_legs` contain no `risk-level`.
- Docs, skills and provider mirrors reworded: PASS — `tests/skills/implement-rigor-ladder.test.mjs:470, 514-515, 727, 875-893` and docs tests assert the new wording; codex/opencode mirrors in the diff.
- Test suite green: PASS (Check 1).

**Lite tasks (implemented without per-task review).** Commits carry the pre-rename trailer `Spec: …/implement-rigor-ladder-rev-9-unwire-risk-level.spec.md`; they were selected by that path plus `Plan-task:`: 8 = 0fb12822, 9 = e54acb73, 11 = 485ab270 (output later regenerated by 9c683f2b), 14 = fb0795ff, 15 = 13fd801c, 16 = 95610990, 17 = fc81a684. All were reviewed against the criteria; no violations.

**Scope expansion detected (warning).**
- `tests/lib/implement/review-depth-tripwire.test.mjs` (post-merge realignment) was outside `source-manifest.files` — **resolved** by adding it in the re-stamp.
- `evals/implement-lite-refused-high-risk/` (case.yaml, fixture.sh, prompt.md, 6 graders) was deleted by plan Task 1 (retiring the high-risk refusal eval). A deleted path cannot be listed in a source manifest; the retirement is intentional and recorded in `evals/README.md` and ADR 0020.

**Other notes.**
- `.context-index/lifecycle-state/implement-rigor-ladder.jsonl` (the base spec's log) gains one `spec_amended` event for this amendment, written by the specify amendment hook. It carries `target_revision: 9` from before the rename to rev 10. The log is append-only; left as is.
- Test integrity: no skips, loose matchers or never-failing assertions found; new tests use exact `deepEqual`/`equal` on deterministic values.

## Cross-Repo Dependency Validation — N/A

- N/A — no cross-repo depends-on references.

## Check 4: Constitution Compliance — PASS

- Architecture boundaries: PASS — no new skill directory; no change under `hooks/`, `cli/`, `.claude-plugin/`, `.cursor-plugin/`; no `package.json`/lockfile change (no new dependency).
- Non-negotiable principles: PASS — versions `0.28.1` in all three manifests, not bumped; no `require(`/`module.exports` in added lines; skill changes are markdown, logic lives in `lib/`.
- Coding standards: PASS — kebab-case files, camelCase functions (`projectImplementMode`); relative imports only; no inline-Node in `skills/implement/**`; `skills/implement/SKILL.md` 19,431 B (codex 19,469 B, opencode 19,490 B), under the 65,536 B cap; progressive-disclosure pointers anchored with `<ADEV_ROOT>`; Load Skill Extensions block retained (`skills/implement/SKILL.md:18-26`); no provenance or change-narration comments in added lib/test lines (`review-depth.mjs:31-33, 1201` state a negative invariant, not history); ADR 0020 gains the revision-10 amendment section.

## Check 8: Boundary Compliance — PASS

- `adev boundaries check --json`: PASS — no boundary violations in 2 changed files against 3 rules.
- Disabled: `no-manual-version-bump` — the boundary evaluator matches file content, not diffs; a version field is not a version bump. Needs a diff-aware evaluator.

## Check 9: Transition Gates — PASS

- Transition: implement-to-validate
- `test`: pass (recorded-pass, command_attested: true)

## Check 11: Visual Verification — N/A

- SKIP — no UI files in the implementation diff; visual verification not applicable.

## Check 14: Gate Executability and Test Collection — PASS (with notes)

- `adev gate doctor --json`: 0 errors, 4 warnings.
- `runner-unknown` × 3 (`test`, `quality-gate`, `integration-test`): no known runner identified in the npm scripts, so collection is not verified.
- `ci-gate-not-invoked`: `integration-test` (`npm run test:evals`) is not invoked by any CI workflow.

---

**Summary:** 9 passed (4 with notes), 0 failed, 1 skipped (Check 11, no UI files).

---

> **Note for users comparing with historic reports:** Checks 3, 5, 6, 7, 10, 11 (when no UI files), 12, and 13 have been relocated by `check-set-restructure.spec.md`. See:
>
> - `/adev:review-specs` — for ADR compliance (formerly Check 5), cross-cutting compliance (formerly Check 6), specialist review (formerly Check 7), and charter consistency (formerly Check 3, now covered by Check 2's scope-expansion sub-finding).
> - `/adev:hygiene` Audit Pass 20 — for platform drift (formerly Check 10).
> - `/adev:reconcile` lifecycle-sync — for lifecycle reconciliation (formerly Check 12, with `--fix` as the default mode).
> - `hooks/post-validate-extract-heuristics.{sh,mjs}` — for heuristic extraction (formerly Check 13 / `check-12-heuristic-extraction`), now a non-blocking Stop-event hook.
>
> Historic `.validate.md` reports continue to use the pre-restructure numbering; the gaps in the surviving inventory (Checks 1, 1.5, 1.6, 2, 4, optionally 8 and 9) are intentional to preserve report readability.
