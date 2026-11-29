---
spec: .context-index/specs/features/agent-reliable-state-artifacts/lifecycle-event-log-rev-7-dispatch-model.spec.md
verdict: PASS_WITH_NOTES
rigor-tier: full
last-reviewed-revision: 1
file-sha: 3ef2c294b8ed51ec51bdf7624c72b2c27b2c10930b6ebee61386ca0fa9ae2ef5
reviewed: 2026-11-29
---

# Architecture Review: lifecycle-event-log-rev-7-dispatch-model

> **Date:** 2026-11-29
> **Spec:** .context-index/specs/features/agent-reliable-state-artifacts/lifecycle-event-log-rev-7-dispatch-model.spec.md
> **Charter:** .context-index/specs/features/agent-reliable-state-artifacts/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (risk policy: `risk_level: medium` → `review_mode: full`)
> **Round:** first review of revision 1. Diff scope: `first-review` (full spec).
> **Post-review edits (2026-11-29, re-stamped, not re-reviewed):** Adds the model-id shape refusal and the `done`-only `plan_task` rule (BD-1, CON-2, RI-1), the persistence and trust statement (BD-2), the audit as consumer (WR-1), the `reviewRounds` fold note (CON-1), `none` → `passed: null`, the Naming Conventions extension (CON-3), `pluginRoot?` in the `reportReviewer` signature (RI-2), and `charter-revision: 9` (CON-4). The same change fixed the model matching the Model note below describes: `adev model-tier resolve` and `governance dispatch` print family aliases under Claude Code, an alias matches any id of its family, and this repo's `model_tiers` now name the 5.5 ids.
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

**Verdict:** PASS_WITH_NOTES

Consistency review of lifecycle-event-log-rev-7-dispatch-model.spec.md. No blockers, 2 warnings, 2 suggestions. Read the target spec, both sibling amendments and model-routing-rev-3 Behavior 11 (omitted from the pack); confirmed `assertDispatchModel`, `buildDispatchModel` and `CANONICAL_EVENTS` in code. Consistent: shape matches Behavior 11; the `reportReviewRound` allow-list matches review-provenance rev 6; no other amendment targets rev 7; snake_case naming.

- **CON-1** (warning, pattern) — "No fold change" vs the base AC that `review_round` folds to `reviewRounds` last-wins: a last-wins fold never exposes an earlier round's `dispatch_model`, and the audit reads raw events. Recommendation: state that `reviewRounds` entries need not carry `dispatch_model`, or which event the audit treats as authoritative when a stage has several rounds. Documentation gap, not a contract conflict.
- **CON-2** (warning, contract) — `dispatch_model` is valid only on `plan_task` `done`, but `assertDispatchModel` does not enforce status; no `EVENT_SCHEMA_INVALID` case covers it on a non-`done` `plan_task`. Conflicts with plan-task-events-rev-4 ("a `done` event … may also carry") and base plan-task-events line 46 ("Implementers must not invent new fields"). Recommendation: refuse it on other statuses, or say any status accepts it; test the choice.
- **CON-3** (suggestion, naming) — the base Naming Conventions list of event-only snake_case fields does not gain `dispatch_model`. Recommendation: say the amendment extends that list.
- **CON-4** (suggestion, pattern) — `charter-revision: 1` while `agent-reliable-state-artifacts/charter.md` is at revision 9; module siblings carry `milestone: 0.26.0`. Recommendation: set `charter-revision: 9` (and `milestone` if customary) on this and the two sibling dispatch-model amendments together.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

Referent integrity review of lifecycle-event-log-rev-7-dispatch-model.spec.md. 0 blockers, 1 warning, 1 suggestion. Every named referent checked against source: base at revision 6 (target 7 follows N+1); sibling amendments exist and agree; `assertDispatchModel` (`lib/lifecycle-state.mjs:948-982`) and its refusals; `DISPATCH_MODEL_KEYS` and `KNOWN_TIERS` in `lib/model-tiers.mjs`; writer-side validation rationale; `buildDispatchModel` pins `expected` at write time (null when unconfigured); `adev report` flags limited by `MODEL_FLAG_TYPES`, `--model none` → `passed: null`; skills write `dispatch_model` only through the verb; all three writer signatures add the field only when supplied; `REVIEW_ROUND_KEYS` matches; no fold change; `CANONICAL_EVENTS` unchanged; audit counts missing records as unrecorded; `platform-context.yaml` has all three tiers.

- **RI-1** (warning) — Referent: `plan_task` (status `done`). Location: Behavioral Delta, "Canonical variants, amended". Neither `reportPlanTask` nor the CLI checks status; a `pending` or `blocked` event with model flags is accepted and written. The done-only rule exists by convention only. Recommendation: reword as "emitted on `done` by convention; the writer does not restrict by status", or add a status check to the writer and CLI plus a refusal acceptance criterion.
- **RI-2** (suggestion) — Referent: `reportReviewer(…, { step, reviewer, verdict, notes?, domain?, revision?, dispatch_model? })`. Location: "Helper signatures, amended". The function also destructures `pluginRoot` (`lib/lifecycle-state.mjs:1002`). Recommendation: add `pluginRoot?`, or say the list shows only the fields relevant to this amendment.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS

Wiring review of lifecycle-event-log-rev-7-dispatch-model.spec.md. No blockers, no warnings. Every producer has a named consumer, trigger and test; where wiring is stated in model-routing-rev-3, the reviewer read it to confirm. Code and tests confirmed in the worktree.

- **WR-1** (suggestion) — Producer: optional `dispatch_model` on `plan_task` (done), `review_round`, `reviewer_report`. Location: Behavioral Delta, "Canonical variants, amended". Consumer: `adev model-tier audit`; trigger: `adev report` model flags from implement and review-specs. This spec's acceptance criteria cover only the writers; the write-to-audit path is tested in `report-dispatch-model.test.mjs`. Recommendation: one line naming `adev model-tier audit` as consumer, and a criterion that the audit observes events written through `adev report`.
- **WR-2** (suggestion, no gap) — `assertDispatchModel`: called by all three writers; tested by "writers refuse a malformed dispatch_model".
- **WR-3** (suggestion) — `buildDispatchModel`: consumed by `adev report`; `expected` pinned at write time. Recommendation: say that the write-time `expected` is what the audit later compares against.
- **WR-4** (suggestion, no gap) — helper signatures and the `reportReviewRound` allow-list change are exercised by the refuse-malformed test.
- **WR-5** (suggestion, no action) — `reported` feeds `MODEL_REPORTED_MISMATCH`; depends on the subagent carrying the `Model:` line, which the sibling already treats as unknown adherence when absent.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

Boundary review of lifecycle-event-log-rev-7-dispatch-model.spec.md. No blockers, 1 warning, 1 suggestion. Read the target spec and constitution; no truncated file was load-bearing.

Checklist: path containment, subprocess interpolation, privilege posture, destructive operations — nothing to flag. Input trust and artifact leakage — BD-1, BD-2.

- **BD-1** (warning) — Location: Behavioral Delta, "Closed key set". `reported` is the subagent's own self-report (untrusted model output); `expected`/`passed` are free strings too. `assertDispatchModel` only refuses an empty string: no length bound, no charset restriction, no refuse-rather-than-sanitize rule (contrast `governance-values.mjs` `assertSafeScalar`). The record is JSON so YAML re-parse is not a direct risk, but `adev model-tier audit`, `/adev:retro` and `/adev:validate` read the strings and may render them into markdown reports or agent prompts. Recommendation: refuse values that are not model-id shaped (e.g. `^[A-Za-z0-9][A-Za-z0-9._:/\[\]-]{0,127}$`) for `expected`, `passed` and `reported` with `EVENT_SCHEMA_INVALID`; state that `reported` is untrusted and must be rendered under the markdown-rendering-layer escaping contract (SEC-5).
- **BD-2** (suggestion) — Location: Behavioral Delta, "Absence" / "Single producer". The spec does not say `dispatch_model` lands in git-committed lifecycle-state JSONL, or that `reported` is the only subagent-authored free text there. Recommendation: one sentence stating both.

---

## Summary

**Total findings:** 10 (0 blockers, 4 warnings, 6 suggestions)
**Action required:** None blocking. Ready for planning; the warnings carry forward into the plan's Review Notes.
