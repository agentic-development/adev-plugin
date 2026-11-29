---
charter: agent-reliable-state-artifacts
kind: behavioral
status: review-pending
risk_level: medium
revision: 1
charter-revision: 1
amends: .context-index/specs/features/agent-reliable-state-artifacts/plan-task-events.spec.md
target-revision: 4
created: 2026-11-29
updated: 2026-11-29
---

# Amendment: Plan-Task Events (targeting rev 4)

> This spec **amends** `.context-index/specs/features/agent-reliable-state-artifacts/plan-task-events.spec.md` targeting revision 4.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.

## Amendment Rationale

The base spec closes the `plan_task` payload: "Implementers must not invent new fields … if structured, [it] becomes a new event variant in a follow-up spec." `model-routing-rev-3-tier-dispatch.spec.md` needs to record the model each implementer dispatch ran on (GitHub #450). A new variant was considered and rejected by the operator on 2026-11-29. The record describes the dispatch whose outcome the `done` event already records, and a separate variant would split one dispatch across two events.

## Behavioral Delta

**Naming Conventions (CON-1), amended.** After "`status` (…), and optional `notes`", add: a `done` event for a task whose implementer was dispatched may also carry the optional `dispatch_model` object defined in `lifecycle-event-log-rev-7-dispatch-model.spec.md`.

**Closed-payload clause, amended.** After the sentence discharging the clause for `review_round`, add:

> **One approved exception: `dispatch_model`.** `model-routing-rev-3-tier-dispatch.spec.md` adds the optional `dispatch_model` object to `plan_task`, with operator approval on 2026-11-29 (GitHub #450). The exception covers that one field and is not precedent for others: any further structured metadata still needs its own variant.

**Unchanged:** the required fields, the status enum, the board-granularity contract, and the `currentState(spec).planTasks` projection. `lite` tasks dispatch no implementer and carry no `dispatch_model`.

## Acceptance Criteria

- [ ] `adev report --type plan-task … --status done --model-tier <t> --model <id|none> [--model-reported <id>]` writes `dispatch_model`; the same call without the model flags writes the pre-amendment shape.
- [ ] The closed-payload clause names `dispatch_model` as its only exception.
