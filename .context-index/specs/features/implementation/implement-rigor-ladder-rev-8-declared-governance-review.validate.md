---
kind: validate
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md
plan: .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.plan.md
date: 2026-12-06
tier: full
verdict: PASS_WITH_NOTES
---

# Validation Report: Amendment: Implement Rigor Ladder rev 8, declared governance edits reviewed at the lite tripwire

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md
> **Plan:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.plan.md
> **Overall Status:** PASS (with notes)
> **Rigor tier:** full (risk_level medium → `validate_mode: full`)
> **Advisory:** implemented without per-task review: 2 (1, 3)
> **Advisory:** dispatches with no recorded model: 1 implementer, 0 review-round, 0 spec-review

Implementation commits: run base 68b2bc27, then 4fd2cb64 (Task 1), 7600f5bf (Task 2), 77ca5292 (Task 3) and eff6597f (marks the spec `implemented`). The lite-task scope comes from anchored `Spec:` + `Plan-task:` greps: Task 1 is 4fd2cb64 and Task 3 is 77ca5292. Both diffs went into Check 2. Task 2 escalated from lite at the tripwire on the `declared-governance` leg, and one synthesized reviewer passed it with notes. `lite-report` returned `capped: []` and `undeclared: []`. The dispatch-model audit recorded 9 dispatches with no mismatches. One implementer dispatch has no recorded model.

---

## Check 1: Quality Gates — PASS (with notes)
- Check 1a (fast): `npm test` (gate `test`) PASS (88s). 11036 tests: 11034 pass, 0 fail.
- Check 1a (fast): `npm test` (gate `quality-gate`, same command) PASS (88s). 11036 tests: 11034 pass, 0 fail.
- Check 1b (integration): `npm run test:evals` (gate `integration-test`, `required: false`, severity warning) FAIL (84s). 382 tests: 355 pass, 27 fail. All 27 are the pre-existing failures that `gates.yaml` documents, in `configurable-governance/*`, `integration-sandbox/*` (no Postgres) and `token-optimization/token-budget-eval`. None is in `implement-rigor-ladder`.
- Check 1c (e2e): no gates configured, skipped.
- Gate outcomes were attested once with `--manifest-sha 1a55ea6`: test pass, quality-gate pass, integration-test fail.
- Note: the first `npm test` run failed one test, `skill-regression-hermeticity.test.mjs` property 11. The cause was `.context-index/.context-preflight-ok` appearing in the worktree root mid-run. That file is gitignored, and `hooks/session-capture.sh` touches it whenever a concurrent tool call reads a context file; the validation subagents were reading context files at that moment. With nothing running concurrently, both re-runs passed. This is environmental test interference, not a defect in this change.

## Check 1.5: Source Manifest Verification — PASS
- `adev source-manifest verify`: source manifest matches (sha: 1a55ea6).
- All 14 manifest files are committed and none has uncommitted changes.

## Check 1.6: Code-Side Drift Warning — PASS
- `drifted: false`.

## Check 2: Spec Compliance — PASS (with notes)
- A declared governance edit escalates: PASS. In `lib/implement/review-depth.mjs:1084-1086`, `liteTripwire` classifies declared records in the governance territory and adds the `declared-governance` leg. `tests/lib/implement/review-depth-tripwire.test.mjs:590-601` covers an ADR, `manifest.yaml` and an implemented spec body, asserting quick, `floor_cap` null and legs `["declared-governance"]`. The CLI case in `tests/cli/implement-resolve-depth.test.mjs` asserts depth, source, `floor_legs` and a single `LITE_TRIPWIRE_ESCALATED`.
- Declared bookkeeping stays lite: PASS. A spec status transition and a charter capability status change both give `STAYS_LITE` with no undeclared count.
- A declared advisory record stays lite and unlisted: PASS. `.context-index/research/note.md` gives `STAYS_LITE` with no count, no paths and no `LITE_UNDECLARED_PATHS` warning (`review-depth.mjs:1085-1087`).
- The plan file and routing sidecar count as governance territory: PASS. `isDeclaredGovernancePath` handles this with the `planRel` match (`review-depth.mjs:483-490`).
- Both legs fire: PASS. A declared plus undeclared ADR gives `["declared-governance","governance-artifact"]`. The capped case gives `["sensitive-path","declared-governance","governance-artifact"]` with `floor_cap` quick. `addLeg` adds legs in first-seen order with no duplicates.
- Paths outside the territory stay lite: PASS. `lib/x.mjs` and `tests/fixtures/.context-index/...` stay lite, and a predicate unit test covers `tests/.context-index/x`.
- Behaviour is unchanged elsewhere: PASS. Provisional quick with a declared ADR is unaffected. The base, rev-6 and rev-7 specs are unmodified.
- EV-5 replay: PASS. `tripOutcome` uses the shared predicate, `TRIP_SOURCES` has seven keys, and `results/distribution.json` was regenerated at 4fd2cb64: lite 64.5%, quick 24.8%, full 10.6%, target met, 27 `declared-governance` trips.
- Skill and doc text: PASS. `graduated-review-depth.md`, `lite-mode.md` §3, plan step 5, `docs/concepts.md` and `docs/cli-reference.md` name the leg. ADR 0020 carries revision 8 and closes the revision-7 open item. The provider mirrors match the sync output.
- Scope expansion (warning): the regenerated provider mirrors under `providers/codex/skills/**` and `providers/opencode/skills/**` (commit 77ca5292) are not covered by `source-manifest.files`. The spec requires these generated copies. Recommendation: accept them, or add the mirror globs to the manifest.
- Test integrity: no findings. The two wording assertions Task 3 changed in `tests/skills/implement-rigor-ladder.test.mjs` follow the spec's Superseded clauses, which go from two tripwire-only legs to three. They pin the same literal text and were not weakened. That file is in `source-manifest.files` but missing from Task 3's plan file list, which is a plan omission and not a defect.

## Check 4: Constitution Compliance — PASS (with notes)
- Architecture boundaries: PASS. The range does not touch `package.json`, `plugin.json`, hooks or the lifecycle skill order.
- Non-negotiable principles: PASS. There is no new dependency (the only added import is relative). There is no CommonJS and no inline Node in skill markdown. The version is 0.28.1, unchanged across all three manifests.
- Coding standards: PASS. Function names are camelCase and file names kebab-case. No provenance or change-narration comments were added. The ADR and spec were updated alongside the code.
- Minor note: the comment at `tests/evals/implement-rigor-ladder/replay-distribution.mjs:35` cross-references ADR 0020's revision sections. It also states a real constraint (no threshold reads those values), so it is acceptable, but it could be reworded to the constraint alone.

## Check 8: Boundary Compliance — PASS
- No boundary violations in 10 changed files against 3 rules.
- Disabled: `no-manual-version-bump`. The evaluator matches file content, not diffs, so a version field would trip the rule forever.

## Check 9: Transition Gates — PASS
- Transition: implement-to-validate.
- `test`: pass (recorded-pass, `command_attested: true`).

## Check 11: Visual Verification — N/A
- SKIP: there are no UI files in the implementation diff, so visual verification does not apply.

## Check 14: Gate Executability and Test Collection — PASS (with notes)
- `gate-doctor/runner-unknown` (warning) for gates `test`, `quality-gate` and `integration-test`: test collection cannot be verified for `npm test` or `npm run test:evals`.
- `gate-doctor/ci-gate-not-invoked` (warning): `integration-test` does not appear in any CI workflow.

---

**Summary:** 8 checks passed (4 with notes), 0 failed, 1 skipped (Check 11, no UI files).

---

> **Note for users comparing with historic reports:** Checks 3, 5, 6, 7, 10, 11 (when no UI files), 12, and 13 have been relocated by `check-set-restructure.spec.md`. See `/adev:review-specs` (ADR, cross-cutting, specialist and charter consistency), `/adev:hygiene` Audit Pass 20 (platform drift), `/adev:reconcile` lifecycle-sync (lifecycle reconciliation) and `hooks/post-validate-extract-heuristics.{sh,mjs}` (heuristic extraction).
