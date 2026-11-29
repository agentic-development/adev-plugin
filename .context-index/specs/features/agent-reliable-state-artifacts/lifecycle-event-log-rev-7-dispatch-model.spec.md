---
charter: agent-reliable-state-artifacts
kind: behavioral
status: review-pending
risk_level: medium
revision: 1
charter-revision: 1
amends: .context-index/specs/features/agent-reliable-state-artifacts/lifecycle-event-log.spec.md
target-revision: 7
created: 2026-11-29
updated: 2026-11-29
---

# Amendment: Lifecycle Event Log (targeting rev 7)

> This spec **amends** `.context-index/specs/features/agent-reliable-state-artifacts/lifecycle-event-log.spec.md` targeting revision 7.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.

## Amendment Rationale

`model-routing-rev-3-tier-dispatch.spec.md` (Behavior 11) records the model each implementer and reviewer subagent ran on, so `/adev:retro` and `/adev:validate` can find dispatches that ran above their tier (GitHub #450). The record belongs on the event that already records the dispatch's outcome. This amendment defines its shape once, for the three variants that carry it.

The operator chose this over a new `subagent_dispatch` variant on 2026-11-29, accepting the exceptions to the closed `plan_task` and `review_round` payloads recorded in `plan-task-events-rev-4-dispatch-model.spec.md` and `review-provenance-rev-6-dispatch-model.spec.md`.

## Behavioral Delta

**Canonical variants, amended.** The `plan_task` (status `done`), `review_round` and `reviewer_report` variants accept an OPTIONAL `dispatch_model` object:

| Field | Type | Meaning |
|---|---|---|
| `tier` | `fast` \| `capable` \| `reasoning` | The model tier the skill assigned to the dispatch |
| `expected` | string \| `null` | The model that tier resolved to in `platform-context.yaml` when the event was written; `null` when none is configured |
| `passed` | string \| `null` | The Agent `model` argument the orchestrator sent; `null` when it sent none |
| `reported` | string, optional | The model id the subagent's own report stated; absent when it stated none or `unknown` |

- **Closed key set.** `assertDispatchModel` in `lib/lifecycle-state.mjs` refuses any other key, a tier outside the enum, an empty `expected`/`passed` string, or an empty `reported`, with `EVENT_SCHEMA_INVALID`. The event is not written. Validation sits at the writer for the same append-only-log reason as `reportReviewRound`.
- **Single producer.** Skills write it only through `adev report --model-tier/--model/--model-reported`. The verb builds it with `buildDispatchModel` in `lib/model-tiers.mjs`.
- **Absence.** Records written before this amendment, and dispatches that did not record it, have no `dispatch_model`. Consumers treat absence as "not recorded", never as a failure or as a clean dispatch.
- **No fold change.** `currentState` projections are unchanged. `adev model-tier audit` reads the raw events.

**Helper signatures, amended:** `reportPlanTask(…, { plan, task_id, status, notes?, dispatch_model? })`, `reportReviewRound(…, { plan, task_id, stage, cycles, findings?, dispatch_model? })` and `reportReviewer(…, { step, reviewer, verdict, notes?, domain?, revision?, dispatch_model? })`. `reportReviewRound`'s closed key allow-list becomes `plan`, `task_id`, `stage`, `cycles`, `findings`, `dispatch_model`.

**Unchanged:** every other variant, `CANONICAL_EVENTS` (no variant is added), the fold rules, and the `findings` and `revision` rules.

## Acceptance Criteria

- [ ] All three writers accept a valid `dispatch_model` and refuse a malformed one with `EVENT_SCHEMA_INVALID`, writing nothing.
- [ ] An event written without `dispatch_model` has exactly its pre-amendment shape.
- [ ] `CANONICAL_EVENTS` is unchanged.
