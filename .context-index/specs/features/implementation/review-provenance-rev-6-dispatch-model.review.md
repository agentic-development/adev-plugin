---
spec: .context-index/specs/features/implementation/review-provenance-rev-6-dispatch-model.spec.md
verdict: PASS
rigor-tier: full
last-reviewed-revision: 1
file-sha: cd8b36c3d9ee5f5cfe9676a1e8480ef0a7d00f3bee797f5472e554cbb2a96ca1
reviewed: 2026-11-29
---

# Architecture Review: review-provenance-rev-6-dispatch-model

> **Date:** 2026-11-29
> **Spec:** .context-index/specs/features/implementation/review-provenance-rev-6-dispatch-model.spec.md
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Verdict:** PASS
> **Rigor tier:** full (risk policy: `risk_level: medium` → `review_mode: full`)
> **Round:** first review of revision 1. Diff scope: `first-review` (full spec).
> **Post-review edits (2026-11-29, re-stamped, not re-reviewed):** Names the flags' owning spec and the extended base Arguments row (CON-1), the audit consumer and the `reviewRounds` fold (WR-1), and that review outcomes are unchanged (CON-2). The same change fixed the model matching the Model note below describes: `adev model-tier resolve` and `governance dispatch` print family aliases under Claude Code, an alias matches any id of its family, and this repo's `model_tiers` now name the 5.5 ids.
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

Consistency review of review-provenance-rev-6-dispatch-model.spec.md. No blockers, no warnings, 2 suggestions. Read base review-provenance in full, plus lifecycle-event-log-rev-7, model-routing-rev-3 (Behaviors 11-13) and plan-task-events-rev-4; checked implement Step 1 item 10 and Step 2h. Consistent: allow-list matches rev-7 exactly; failure-mode row extends the base row; flags match Behavior 11 and Step 2h; revision-6 numbering note accurate and non-conflicting with rev-5; unchanged items; ADRs 0009, 0010, 0015, 0017, 0018 (0020 not read, not touched).

- **CON-1** (suggestion, pattern) — the base Arguments table lists the full `adev report --type review-round …` signature and ties `docs/cli-reference.md` to it; the new model flags are specified only in model-routing-rev-3. Recommendation: one sentence that model-routing-rev-3 owns the flags and the base Arguments row reads as extended by them.
- **CON-2** (suggestion, pattern) — base section D says the spec produces "identical review outcomes"; outcomes are unchanged but the payload shape changes. Recommendation: optionally note that outcomes are identical and only the optional field is added.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS

Referent integrity review of review-provenance-rev-6-dispatch-model.spec.md. PASS, no findings at any severity. Every named referent exists and behaves as described: base spec at revision 4 with rev 5 claimed by the pending lite-exemption amendment (so targeting 6 is consistent; the two touch different contracts); model-routing-rev-3 Behavior 11 and GitHub #450; Contract B and its closed allow-list (base lines 161, 233, 238); `REVIEW_ROUND_KEYS` at `lib/lifecycle-state.mjs:1404` matching the stated set; `assertDispatchModel` (lines 948-981) and its three refusal classes; the base failure-mode row (line 319); the Step 2h flag string (`step-2-per-task-loop.md:410`); the CLI flags and usage banner in `lib/cli/report.mjs`; reviewers on the capable tier (`step-2-per-task-loop.md:216`); `buildReviewRoundTrailer` taking no model argument; unchanged stage enum, cycles and findings rules; unchanged `reviewRounds` fold; retro/validate consumers via model-routing-rev-3 Behavior 13. Checked against commit 3bcb8a80.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS

Wiring review of review-provenance-rev-6-dispatch-model.spec.md. No blockers; the chain is complete in code.

- **WR-1** (suggestion) — Producer: `dispatch_model` on `review_round` (`reportReviewRound`, in `REVIEW_ROUND_KEYS`, validated by `assertDispatchModel`; built by `dispatchModelFromFlags` in `lib/cli/report.mjs`). Location: Behavioral Delta, "Contract B, amended". Consumer: `auditDispatchModels()` (`DISPATCH_EVENTS` includes `review_round`) behind `adev model-tier audit`, called by retro step-1 and validate Step 0c; the `reviewRounds` fold keeps the field because it stores `{ ...ev }`. Trigger: implement step-2 line 410. Tests: `report-dispatch-model.test.mjs`, `tiered-dispatch-model.test.mjs:80`. The spec names only the producer and the flags. Recommendation: one sentence naming the consumer (audit, and the retro/validate steps that call it) and stating the `reviewRounds` fold carries the field unchanged.
- **WR-2** (suggestion, no action) — Shape and validation are delegated to lifecycle-event-log-rev-7; consumer, trigger and test all present. No change needed.

Coverage note: lite tasks emit no `review_round` (rev-5), so they get no `dispatch_model`; consistent with the audit's lite skip for `plan_task`. No gap.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS

Boundary review of review-provenance-rev-6-dispatch-model.spec.md. No blockers, no warnings, 1 suggestion. The spec adds an optional field to an existing event; shape and validation live in the sibling lifecycle-event-log-rev-7 amendment, which the reviewer read in full. Path containment, subprocess interpolation, privilege posture, destructive operations: not applicable. Artifact leakage: acceptable (committed JSONL; kept out of `Review-round:` trailers).

- **BD-1** (suggestion) — Location: Behavioral Delta, Contract B, and the sibling spec's closed key set. `expected`, `passed` and `reported` are only checked for non-empty: no length cap, no charset check. A newline, control character or very long string would land verbatim in the committed JSONL and in `adev model-tier audit` output. Recommendation: in `assertDispatchModel`, refuse values that are not bounded-length, single-line printable ASCII, as `assertSafeArgvToken` does; do not trim or escape.

---

## Summary

**Total findings:** 4 (0 blockers, 0 warnings, 4 suggestions)
**Action required:** None. Ready for planning.
