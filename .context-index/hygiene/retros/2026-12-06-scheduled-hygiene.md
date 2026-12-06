# Scheduled Hygiene Audit — 2026-12-06

**Triggered by:** Automated scheduled task
**Commit audited:** `149ace3` (Merge pull request #462)
**Passes run:** 23 (5 skipped due to missing repo-map artifacts)
**Result:** 10 WARN · 7 PASS · 5 SKIP · 1 INFO

---

## Key Findings

### HIGH — ADR Finalization Gap

4 ADRs have been in `Proposed` status for 4+ months (since August 2026) without
being accepted or superseded. Each is otherwise well-formed with clear decision
rationale and an operator-review date.

| ADR | Proposed | Age |
|-----|----------|-----|
| 0016-portable-state-ownership.md | 2026-08-12 | ~116 days |
| 0017-test-depth-resolution-point.md | 2026-08-10 | ~118 days |
| 0018-per-attempt-review-history.md | 2026-08-13 | ~115 days |
| 0019-check-id-registry-and-aliases.md | 2026-08-13 | ~115 days |

**Recommended action:** Accept or supersede each ADR. All four appear to describe
decisions already implemented in code (ADR 0017 is referenced by the test-depth-policy
spec; ADR 0018 by the per-attempt-review-history spec).

### MEDIUM — Missing Repo Map

`.context-index/hygiene/repo-map.md` does not exist. This prevents:
- Pass 5 (Spec-to-Code Drift)
- Pass 13 (Code Health)
- Pass 17 (Code Drift)

Run `/adev:repomap` to generate it.

### MEDIUM — 14 Review-Pending Specs

14 specs have `status: review-pending` and have not been advanced to
`review-passed` or `validated`. Includes ADR 0020-related amendment specs for
the `implementation` module.

Run `/adev:review-specs` to process them.

### MEDIUM — Governance Registry Drift (8 warnings)

`review.yaml` has 3 entries with `context_pack` diverging from the domain profile
(`structural-architect`, `security-reviewer`, `quick-synthesized-reviewer`).
The disabled entries have `disabled_reason` set (intentional), but the
`context_pack` field drift should be reviewed and either adopted from the profile
or explicitly marked as a local override.

### LOW — Gate Doctor (4 warnings)

- 3 gates: no test runner identified in `npm test` / `npm run test:evals`
- 1 gate (`integration-test`): not invoked in any CI configuration

### ADVISORY — Test Debt (104 candidates)

Scanned 771 test files. Findings are non-blocking:
- 62 APPEND_CHAIN: modules referenced by many test files (highest signal)
- 25 PLAN_TASK_STRUCTURED: tests named after plan tasks, not behaviors
- 17 PROSE_ASSERTION: tests doing prose/markdown containment checks

---

## Passes with PASS/SKIP Outcomes (no action needed)

- Constitution Freshness: **PASS** — CLAUDE.md in sync
- Charter Coverage: **PASS** — 49/49 feature directories chartered
- Golden Sample Validity: **PASS** — all 4 samples valid
- External Reference Freshness: **PASS** — context routing pointers valid
- Milestone Coverage: **PASS** — 4 milestones, all shipped
- Issue Board Audit: **PASS** — 0 open issues; umbrella plans as expected
- Heuristic Index Health: **PASS** — no high-confidence heuristics
- Platform Drift: **PASS** — platform-context.yaml matches package.json
- Recovery Pattern Analysis: **SKIP** — no recoveries directory
- Blocker Frequency Analysis: **SKIP** — no blockers directory
- Code Health: **SKIP** — repo map missing
- Code Drift: **SKIP** — repo map missing
- Session Analysis: **SKIP** — native capture; 939 session files

---

## Manual Checklist (not auto-fixed)

- [ ] Accept or supersede ADR 0016 (`portable-state-ownership`)
- [ ] Accept or supersede ADR 0017 (`test-depth-resolution-point`)
- [ ] Accept or supersede ADR 0018 (`per-attempt-review-history`)
- [ ] Accept or supersede ADR 0019 (`check-id-registry-and-aliases`)
- [ ] Run `/adev:repomap` to generate repo-map artifacts
- [ ] Run `/adev:review-specs` for 14 review-pending specs
- [ ] Review `context_pack` drift in `review.yaml` for 3 entries — adopt or document override
- [ ] Add `integration-test` gate to CI or document exclusion
- [ ] Review top APPEND_CHAIN clusters in test debt report
