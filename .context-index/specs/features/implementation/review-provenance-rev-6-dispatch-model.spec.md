---
charter: implementation
kind: skill
status: review-passed
risk_level: medium
revision: 1
charter-revision: 1
amends: .context-index/specs/features/implementation/review-provenance.spec.md
target-revision: 6
created: 2026-11-29
updated: 2026-11-29
---

# Amendment: Skill Spec: Review-Round Provenance (targeting rev 6)

> This spec **amends** `.context-index/specs/features/implementation/review-provenance.spec.md` targeting revision 6.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.

Revision 6, not 5: `review-provenance-rev-5-lite-exemption.spec.md` already targets revision 5 and is still pending. The two amendments touch different contracts (that one Contract A's trailer rule, this one Contract B's key set) and do not conflict.

## Amendment Rationale

`model-routing-rev-3-tier-dispatch.spec.md` (Behavior 11) records the model each stage reviewer ran on, so `/adev:retro` and `/adev:validate` can find reviewers that ran above their tier (GitHub #450). Contract B's `review_round` event already records that stage's outcome, and its key allow-list is closed. The operator approved widening it by one field on 2026-11-29 instead of adding a variant.

## Behavioral Delta

**Contract B, amended.** `reportReviewRound()`'s closed key allow-list becomes `plan`, `task_id`, `stage`, `cycles`, `findings`, `dispatch_model`. `dispatch_model` is optional, describes the stage's last reviewer dispatch, and has the shape and validation defined in `lifecycle-event-log-rev-7-dispatch-model.spec.md`. Step 2h emits it with `--model-tier capable --model <capable_model|none> [--model-reported <id>]`. These flags are owned by `model-routing-rev-3-tier-dispatch.spec.md`; the base Arguments row for `adev report --type review-round` reads as extended by them. The `reviewRounds` fold carries the field unchanged. Its consumer is `adev model-tier audit`, which `/adev:validate` Step 0c and `/adev:retro` Step 1.8b call.

**Failure Modes row, amended.** The "key outside the allow-list" row also covers a malformed `dispatch_model` (unknown key, tier outside the enum, empty string): `EVENT_SCHEMA_INVALID`, the event is not written.

**Unchanged:** review outcomes (section D's "identical review outcomes" still holds: only an optional payload field is added), Contract A (trailers) and `buildReviewRoundTrailer`, the stage enum, the `cycles >= 1` and `findings` rules, and the `reviewRounds` fold. `dispatch_model` never appears in a `Review-round:` trailer.

## Acceptance Criteria

- [ ] `reportReviewRound()` accepts a valid `dispatch_model` and refuses a malformed one with `EVENT_SCHEMA_INVALID`; the existing forged-key, stage, `cycles` and `findings` rejections are unchanged.
- [ ] Step 2h's `review-round` emission passes the model flags for the stage's last reviewer dispatch.
