---
spec: .context-index/specs/features/agent-reliable-state-artifacts/plan-task-events-rev-4-dispatch-model.spec.md
verdict: PASS_WITH_NOTES
rigor-tier: full
last-reviewed-revision: 1
file-sha: 1d3879a6c8c7f34f36c842f3ecc772d6de3b4a91bd9d0886290ffe7dc076eb91
reviewed: 2026-11-29
---

# Architecture Review: plan-task-events-rev-4-dispatch-model

> **Date:** 2026-11-29
> **Spec:** .context-index/specs/features/agent-reliable-state-artifacts/plan-task-events-rev-4-dispatch-model.spec.md
> **Charter:** .context-index/specs/features/agent-reliable-state-artifacts/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (risk policy: `risk_level: medium` → `review_mode: full`)
> **Round:** first review of revision 1. Diff scope: `first-review` (full spec).
> **Post-review edits (2026-11-29, re-stamped, not re-reviewed):** States that only `done` may carry `dispatch_model`, enforced by the writer and the CLI (RI-1, WR-2), names the trigger and the audit consumer (WR-1), maps `none` to `passed: null` (CON-1), amends CON-8's signature by pointer (CON-2), adds refusal acceptance criteria (BD-2) and names what enforces the closed-payload criterion (WR-3). `charter-revision: 9`. The same change fixed the model matching the Model note below describes: `adev model-tier resolve` and `governance dispatch` print family aliases under Claude Code, an alias matches any id of its family, and this repo's `model_tiers` now name the 5.5 ids.
> **Dispatch note:** each prompt was assembled by `adev governance dispatch --tier full` (75–285 KB, because packs are inlined) and handed to its reviewer as a file reference, unchanged; the reviewer read the whole file. The termination reviewer was not triggered (no keyword match).
> **Model note:** this harness's Agent `model` parameter takes aliases (`sonnet`, `opus`, `haiku`), not model ids, so the planned ids (`claude-sonnet-5`, `claude-opus-5`) were passed as `sonnet` and `opus`. Every reviewer reported `claude-sonnet-5-5` or `claude-opus-5-5`. Each `reviewer_report` event therefore carries `MODEL_MISMATCH` and `MODEL_REPORTED_MISMATCH`: every reviewer ran on its tier's model family, but neither the alias nor the newer reported id matches the configured id. This is a defect in the matching the spec defines (see the Consistency Analyzer's warning on model-routing-rev-3), not a reviewer running above its tier.
> **Warnings (registry):** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (not used by these dispatches).

## Reviewers Dispatched

| ID | Name | Mode | Profile | Prompt/Skill |
|----|------|------|---------|--------------|
| consistency-analyzer | Consistency Analyzer | subagent | reviewer-capable | plugin:review-specs/consistency-analyzer-prompt.md |
| referent-integrity | Referent Integrity Reviewer | subagent | reviewer-reasoning | plugin:review-specs/referent-integrity-prompt.md |
| wiring-reviewer | Wiring Reviewer | subagent | reviewer-capable | plugin:review-specs/wiring-reviewer-prompt.md |
| boundary-reviewer | Boundary Reviewer | subagent | reviewer-capable | plugin:review-specs/boundary-reviewer-prompt.md |

## Disabled Reviewers

| ID | Reason |
|----|--------|
| structural-architect | Disabled as part of the reviewer-domain-fit initiative. OWASP/structural scope was retargeted to referent-integrity/wiring-reviewer/consistency-analyzer/boundary-reviewer for the default (Node CLI/plugin) project shape. Prompt retained on disk; still resolvable for any project whose materialized review.yaml already names it. |
| security-reviewer | Disabled as part of the reviewer-domain-fit initiative. OWASP-scoped review relocated to the web-service domain extension (opt-in via adev extension install web-service) where it fits the artifact class. Prompt retained on disk. |

## Consistency Analyzer (consistency-analyzer)

**Verdict:** PASS

Consistency review of plan-task-events-rev-4-dispatch-model.spec.md. No blockers, no warnings, 2 suggestions. Checked against base plan-task-events (rev 3), lifecycle-event-log-rev-7, and model-routing-rev-3 and review-provenance-rev-6 (read in full). Consistent: naming, quoted anchors, contract, lite handling, unchanged items, precedent wording, ADRs, module boundary.

- **CON-1** (suggestion, naming/contract) — the CLI example says `--model <id|none>`, but neither this spec nor rev-7 states that the literal `none` is stored as `passed: null`; only model-routing-rev-3 Behavior 11 uses the `<id|none>` form. Recommendation: one clause saying `none` maps to `passed: null` (lifecycle-event-log-rev-7 field table).
- **CON-2** (suggestion, contract) — base CON-8 spells the writer as `reportPlanTask(projectRoot, specPath, { plan, task_id, status, notes })`; the new signature lives only in rev-7, so CON-8 reads stale. Recommendation: one-line amendment to CON-8 pointing at rev-7, or state that rev-7 owns the signature.

Note (not raised): `charter-revision: 1` lags the charter's revision 9, uniformly across the sibling amendments.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

Referent integrity review of plan-task-events-rev-4-dispatch-model.spec.md. No blockers; every named referent exists (base at revision 3; closed-payload and discharge sentences at line 46; CON-1 anchor and status enum at line 42; board-granularity at 38; `planTasks` at 43; model-routing-rev-3 Behavior 11 and lockstep list; lifecycle-event-log-rev-7 line 28; `adev report` flags, banner and plan-task path in `lib/cli/report.mjs`; `reportPlanTask` and `DISPATCH_MODEL_KEYS`; lite runs with no Agent dispatch, `skills/implement/SKILL.md:131`).

- **RI-1** (warning) — Referent: "a `done` event … may also carry the optional `dispatch_model` object". Location: Behavioral Delta, "Naming Conventions (CON-1), amended". `reportPlanTask` (`lib/lifecycle-state.mjs:1356-1369`) accepts `dispatch_model` for any status, and `lib/cli/report.mjs:630-636` attaches it on every plan-task status; model-routing-rev-3's failure-mode table lists no refusal either. `--status in_progress --model-tier capable --model none` writes the field. Nothing in the spec is false ("may"), but the restriction exists only in prose. Recommendation: say `done` is a convention, or add a refusal failure-mode row and acceptance criterion (with matching edits to model-routing-rev-3 and lifecycle-event-log-rev-7).

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

Wiring review of plan-task-events-rev-4-dispatch-model.spec.md. No blockers. Read `lib/` and tests directly; did not rely on truncated pack files.

- **WR-1** (suggestion) — Producer: `dispatch_model` on `plan_task` `done`. Location: Behavioral Delta, CON-1 amendment. Producer `reportPlanTask` (`lib/lifecycle-state.mjs`) via `lib/cli/report.mjs`; consumer `lib/model-tier-audit.mjs` behind `adev model-tier audit`; trigger implement step-2 line 396; tests in `tests/cli/report-dispatch-model.test.mjs`. The chain is complete, but this spec only says "may also carry"; a reader reaches the consumer through two other specs. Recommendation: name `adev model-tier audit` as consumer and the Step 2h `adev report` call as trigger.
- **WR-2** (warning) — Producer: `--model-tier` / `--model` / `--model-reported` on `--type plan-task`. Location: Acceptance Criteria 1. The spec says the field is written only for `done`, but the writer accepts `dispatch_model` on a `plan_task` of any status, and the audit skips every non-`done` event, so such a record would be written and never read. No test refuses a non-`done` status or covers the lite exclusion at the writer. Recommendation: refuse `dispatch_model` unless status is `done` (or state it is tolerated but ignored), and test the choice.
- **WR-3** (suggestion) — Producer: the amended closed-payload clause. Location: Behavioral Delta and Acceptance Criteria 2. A prose rule with no runtime consumer and no test asserting the clause names `dispatch_model` as its only exception. Recommendation: name the check that enforces criterion 2 (spec-text assertion or the `assertDispatchModel` key set).

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

Boundary review of plan-task-events-rev-4-dispatch-model.spec.md. No blockers. Read the amendment, the sibling lifecycle-event-log-rev-7 amendment, and the pack's persisted-state specs. Path containment, subprocess interpolation, privilege posture, destructive operations: no conflict.

- **BD-1** (warning) — Location: Behavioral Delta and Acceptance Criteria (constraint defined only in the sibling spec). `dispatch_model.reported` comes from the subagent's own report and `passed`/`expected` from CLI flags; `assertDispatchModel` requires only non-empty strings (no length cap, no charset, no single-line rule). A subagent could write newlines, markdown or very long text into a persisted, git-visible log that `adev model-tier audit`, `/adev:retro` and `adev status --render` read. Recommendation: refuse (`EVENT_SCHEMA_INVALID`) any `expected`/`passed`/`reported` that is not a bounded single-line model-id token (e.g. `[A-Za-z0-9._:/-]` with a length cap); add an acceptance criterion that `adev report` refuses such a `plan_task` `dispatch_model`; state that renderers apply the existing escaping contract.
- **BD-2** (suggestion) — Location: Acceptance Criteria. No criterion here covers refusal at the `plan_task` boundary (invalid `--model-tier`, empty or malformed `--model`), and nothing says the model flags are refused or ignored on non-`done` statuses. Recommendation: add a refusal criterion, and refuse the model flags on `pending`/`in_progress` so the field cannot appear there.

---

## Summary

**Total findings:** 8 (0 blockers, 3 warnings, 5 suggestions)
**Action required:** None blocking. Ready for planning; the warnings carry forward into the plan's Review Notes.
