---
mode: cross-cutting
affects: [implementation, validation, assessment, design, review, lifecycle-state]
tracker-ref: "GitHub #450; adev-plugin-dispatch-drops-tier-model-mob4; adev-plugin-record-dispatch-model-cmau"
depends-on: ["lifecycle-event-log-rev-7-dispatch-model", "plan-task-events-rev-4-dispatch-model", "review-provenance-rev-6-dispatch-model"]
kind: behavioral
status: review-passed
risk_level: medium
revision: 1
charter-revision: 1
amends: .context-index/specs/cross-cutting/model-routing.spec.md
target-revision: 3
created: 2026-11-29
updated: 2026-11-29
---

# Amendment: Live Spec: Model Routing (targeting rev 3)

> This spec **amends** `.context-index/specs/cross-cutting/model-routing.spec.md` targeting revision 3.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.

## Amendment Rationale

GitHub #450: in a full spec → review → plan → implement run, almost every subagent ran on the session model instead of its tier's. The base spec's Behavior 1 says a skill "maps the required tier … to the concrete model ID", but nothing said the model must reach the dispatch. Nine skill dispatch lines named a tier and then said to dispatch with `Agent({description, prompt, run_in_background: false})` "and nothing else", so no `model` was passed. An Agent call without `model` inherits the orchestrator's session model, and nothing fails or warns.

Three further gaps:

- **No resolution surface.** Skills told the agent to read `model_tiers` by hand and fall back to defaults in `.context-index/specs/cross-cutting/model-routing.md`, a path that does not exist. Only reviewer dispatches resolved a model in code (`resolveReviewerModel`, behind `adev governance dispatch`).
- **Hardcoded defaults that no code applied.** Behavior 2's defaults table was never implemented. `lib/model-tiers.mjs` already falls back to the session model when tiers are unset. The listed ids are a generation old, and Claude ids are wrong on the Codex and opencode harnesses (`adev-plugin-i0z4`). They also contradict this spec's postcondition that a provider change touches only `platform-context.yaml`.
- **No detection.** Even with correct instructions, an orchestrator that drops `model` leaves no trace. In #450, a review-specs orchestrator built its reviewer dispatches by hand and skipped the resolved `modelId`.

## Behavioral Delta

**Behavior 1, replaced:**

> **When** a skill dispatches a subagent **then** it resolves the required tier (`fast`, `capable`, or `reasoning`) with `adev model-tier resolve --tier <tier>`, which reads `model_tiers` from `.context-index/platform-context.yaml`, and passes the printed value as the Agent call's `model` argument. The dispatch instruction names `model` in the call shape itself (`Agent({description, prompt, model, run_in_background: false})`). A tier named only in prose is not applied.
>
> **The printed value depends on the harness.** Claude Code's Agent tool accepts only model-family aliases (`haiku`, `sonnet`, `opus`, `fable`), not model ids. Under Claude Code (`--harness claude-code`, or `CLAUDECODE=1` in the environment when `--harness` is absent) the verb prints the configured id's family alias; when the id names no Claude family it prints the id and warns `MODEL_ALIAS_UNKNOWN`. Under any other harness, or when none is detected, it prints the configured id unchanged. `--json` carries both: `model` (the configured id) and `dispatch` (the value to pass). `adev governance dispatch` applies the same mapping for its `--harness`: each dispatch entry's `model` is the value to pass and `model_id` the configured id.

**Behavior 2, replaced:**

> **When** no model is configured for the tier or for `capable` (`model_tiers` absent, all values blank, or `platform-context.yaml` missing or unreadable) **then** `adev model-tier resolve` prints nothing on stdout and `MODEL_TIERS_UNCONFIGURED` on stderr; the skill echoes the advisory once and omits `model`, so the dispatch runs on the session model. No hardcoded model IDs are used: the right default depends on the harness, and `/adev:init` is where defaults are proposed.

**Behavior 3, replaced:**

> **When** a tier has no configured value (its key is absent, empty or null) while `capable` has one **then** the resolver uses the `capable` value and prints `MODEL_TIER_UNSET` on stderr (Behavior 2 applies if `capable` is also unset). `resolveReviewerModel` and the `adev governance dispatch` plan apply the same fallback.

**Behaviors added:**

11. **When** `/adev:implement` or `/adev:review-specs` dispatches an implementer or reviewer subagent **then** the prompt ends by asking the subagent to state `Model: <the exact model ID you are running on>` (or `Model: unknown`), and the event that records the dispatch carries its model through `adev report --model-tier <t> --model <id|none> [--model-reported <id>]`: the `plan_task` `done` event for the implementer, each `review_round` event for that stage's last reviewer, and each `reviewer_report` event for a spec reviewer. The verb writes the optional `dispatch_model` object (`lifecycle-event-log-rev-7-dispatch-model.spec.md`), with `expected` resolved at write time so a later config change does not re-judge an old run. `lite` tasks dispatch no implementer and record nothing.

    - **Where it lands.** `dispatch_model` is written to the spec's lifecycle log (`.context-index/lifecycle-state/<slug>.jsonl`), which is committed. `reported` is the only field authored by a subagent rather than derived from project config or the orchestrator, so it is untrusted.
    - **Shape.** Every model value (`--model` unless it is `none`, `--model-reported`, and the resolved `expected`) must be one model-id token: `[A-Za-z0-9][A-Za-z0-9._:/@[\]-]{0,127}`. `adev report` refuses anything else with a usage error and the writer refuses it with `EVENT_SCHEMA_INVALID`; neither trims nor escapes. `--model none` is stored as `passed: null`.
    - **`done` only.** On `--type plan-task` the model flags are accepted only with `--status done`, and `reportPlanTask` refuses `dispatch_model` on any other status. Only a `done` event records a finished implementer dispatch, and the audit reads no other status.

12. **When** a recorded dispatch passed no model while its tier resolves to one, passed a different model, or the subagent reported a different model **then** `adev report` prints `MODEL_NOT_PASSED`, `MODEL_MISMATCH` or `MODEL_REPORTED_MISMATCH` to stderr and still writes the event (exit 0); the skill echoes the code to the operator. Ids that differ only by a dated snapshot suffix (`-YYYYMMDD`) or `-latest` count as the same model; a bare prefix does not (`claude-sonnet-5` is not `claude-sonnet-5-5`). A family alias matches any id of its family (`sonnet` matches `claude-sonnet-5-5`), and because an alias cannot pin a version, after an alias dispatch `reported` is compared by family only. After an exact-id dispatch, `reported` must match the id. When `expected` is `null`, nothing is compared. Tier values should therefore be the exact ids the harness reports, so that the audit separates a version change from an off-tier dispatch.

13. **When** `/adev:validate` (Step 0c) or `/adev:retro` (Step 1.8b) runs **then** it calls `adev model-tier audit` (`--spec <p>` for validate; `--since/--until` across every lifecycle log for retro) and reports each off-tier dispatch plus the count of dispatch events with no recorded model. Both are advisories and change no verdict. The hand-off from the audit's output into the validate and retro reports is skill prose, checked only for the command text (`tests/skills/tiered-dispatch-model.test.mjs`); no test asserts the rendered report. A low recorded count is reported as unknown adherence, not as a clean run, because an orchestrator that drops `model` can also drop the flags.

**Postconditions, replaced** (first bullet) **and added:**

- Every subagent dispatch passes a model ID resolved by `adev model-tier resolve`, or omits `model` only after the verb reported `MODEL_TIERS_UNCONFIGURED`.
- Every `Agent({...})` call-shape signature in skill markdown includes `model` (`tests/skills/tiered-dispatch-model.test.mjs`).
- Every implementer and reviewer dispatch in `/adev:implement` and `/adev:review-specs` is recorded with its tier, expected, passed and (when stated) reported model.

**Error Cases, replaced:**

| Condition | Expected Behavior | Error Code |
|-----------|-------------------|------------|
| `model_tiers` key missing entirely | Print no model, advise once, omit `model` | `MODEL_TIERS_UNCONFIGURED` (warning) |
| Tier key present but value empty | Use the `capable` value | `MODEL_TIER_UNSET` (warning) |
| `platform-context.yaml` unreadable | Print no model, advise once, omit `model` | `MODEL_TIERS_UNCONFIGURED` (warning) |
| Unknown tier name referenced in skill | Treat as `capable` | `MODEL_TIER_UNKNOWN` (warning) |
| Recorded dispatch passed no model while its tier resolves to one | Write the event, warn; audit lists it | `MODEL_NOT_PASSED` (warning) |
| Recorded dispatch passed a model other than the tier's | Write the event, warn; audit lists it | `MODEL_MISMATCH` (warning) |
| Subagent reported a model other than the tier's | Write the event, warn; audit lists it | `MODEL_REPORTED_MISMATCH` (warning) |
| `--model-tier` without `--model`, a model flag without `--model-tier`, or a model flag on another `--type` | Refuse; write nothing | exit 1 (usage) |
| `--model` or `--model-reported` is not one model-id token | Refuse; write nothing | exit 1 (usage) |
| Model flags on `--type plan-task` with a status other than `done` | Refuse; write nothing | exit 1 (usage) |
| Under Claude Code, the configured id names no Claude family | Print the id unchanged | `MODEL_ALIAS_UNKNOWN` (warning) |

**Integration Point 1, replaced:** every skill that dispatches subagents resolves its tiers through `adev model-tier resolve` before dispatching. `platform-context.yaml` remains the single source of model IDs. `/adev:review-specs` resolves reviewer tiers through `adev governance dispatch` (`resolveReviewerModel`), which reads the same file and applies the same Behavior 3 fallback.

**Constitution reference, amended:** the "Skills are primarily markdown" rationale now reads: resolution lives in `lib/model-tiers.mjs` behind `adev model-tier resolve`, which skills name instead of parsing the YAML themselves. In the "Minimize external dependencies" rationale, the clause "The fallback is hardcoded strings — zero dependencies." is removed.

**Unchanged:** Behaviors 4–10 (tier names only in skills, `/adev:init` scaffolding, tier assignments, return size limits, `ultrathink`, self-check, scope discipline) and the three-tier taxonomy.

**Call sites of `adev model-tier resolve`:** implement Step 1 item 10 (reused by every implement dispatch), plan Step 6, brainstorm Step 6, write-test Step 1, eval Layer 3, validate's subagent-review checks and research. Review-specs resolves through `adev governance dispatch`. Each tells the agent to echo the verb's stderr advisory when it prints nothing.

**Related amendments landing in lockstep:** `lifecycle-event-log-rev-7-dispatch-model.spec.md` (the `dispatch_model` shape), `plan-task-events-rev-4-dispatch-model.spec.md` and `review-provenance-rev-6-dispatch-model.spec.md` (the approved exceptions to those payloads' closed key sets).

## Acceptance Criteria

- [ ] `adev model-tier resolve --tier <fast|capable|reasoning> [--harness <name>] [--json]` prints the family alias under Claude Code and the configured id elsewhere, applies the Behavior 2 and 3 fallbacks with their stderr codes, and never prints a hardcoded id.
- [ ] `adev governance dispatch --harness claude-code` plans each reviewer's `model` as its family alias, with the configured id in `model_id`.
- [ ] `adev report` refuses a model value that is not one model-id token, and model flags on a non-`done` plan task.
- [ ] Every `Agent({...})` dispatch signature in `skills/` passes `model`, and each skill that has one names `adev model-tier resolve` (guard test).
- [ ] No skill tells the agent to fall back to hardcoded defaults from the model-routing spec.
- [ ] `adev report --type plan-task|review-round|reviewer` accepts `--model-tier`, `--model` and `--model-reported`, writes `dispatch_model`, and warns `MODEL_NOT_PASSED` / `MODEL_MISMATCH` / `MODEL_REPORTED_MISMATCH` without refusing the write.
- [ ] `adev model-tier audit [--spec] [--since] [--until] [--json]` lists off-tier dispatches and counts unrecorded dispatch events, skipping `lite` tasks.
- [ ] `/adev:validate` Step 0c and `/adev:retro` Step 1.8b surface the audit as advisories.
- [ ] Every implement and review-specs subagent prompt asks the subagent to state its model.
- [ ] All quality gates pass (`npm test`).
