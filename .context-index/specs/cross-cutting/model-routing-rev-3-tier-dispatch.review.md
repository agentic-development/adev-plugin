---
spec: .context-index/specs/cross-cutting/model-routing-rev-3-tier-dispatch.spec.md
verdict: PASS_WITH_NOTES
rigor-tier: full
last-reviewed-revision: 1
file-sha: 41178be44876b83008c8664e0fd7c8aa26b7743c6b6c439b51a5979f905fd6ba
reviewed: 2026-11-29
---

# Architecture Review: model-routing-rev-3-tier-dispatch

> **Date:** 2026-11-29
> **Spec:** .context-index/specs/cross-cutting/model-routing-rev-3-tier-dispatch.spec.md
> **Charter:** (none — cross-cutting)
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (risk policy: `risk_level: medium` → `review_mode: full`)
> **Round:** first review of revision 1. Diff scope: `first-review` (full spec).
> **Post-review edits (2026-11-29, re-stamped, not re-reviewed):** Behavior 1 now states the harness mapping (family alias under Claude Code, id elsewhere; `governance dispatch` likewise). Behavior 3 covers an absent key (RI-2). Behavior 11 states where the record lands, that `reported` is untrusted, the model-id shape refusal and the `done`-only rule (BD-1, BD-2). Behavior 12 states alias-family matching and asks for exact harness ids (CON-2). Behavior 13 records that the report hand-off is prose-checked only (WR-5). The removed clause is attributed to the right rationale bullet (RI-1). The resolve call sites are listed, each echoing the stderr advisory (WR-1, WR-2). Frontmatter gains `mode`, `affects`, `tracker-ref` and `depends-on`, and drops the empty `charter:` (CON-1, CON-3). This repo's `platform-context.yaml` ids and comment were updated (CON-2, CON-4). The same change fixed the model matching the Model note below describes: `adev model-tier resolve` and `governance dispatch` print family aliases under Claude Code, an alias matches any id of its family, and this repo's `model_tiers` now name the 5.5 ids.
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

Consistency review of model-routing-rev-3-tier-dispatch.spec.md. No blockers, 2 warnings, 2 suggestions. Could not check the three lockstep amendments (omitted from the pack); spot-checked implement-rigor-ladder and ADR-0020. Consistent: lite handling, CLI verb naming, event-field naming, Behavior 3 fallback, behavior numbering (amendments excluded from `BEH-<n>`), removal of hardcoded ids, resolver output vs execution-profiles Behavior 15.

- **CON-1** (warning, pattern) — frontmatter has an empty `charter:` and omits `mode: cross-cutting`, `affects:` and `tracker-ref`, although the file sits in `specs/cross-cutting/`. Sibling cross-cutting amendments (graduated-rigor-tiers-rev-4, review-block-auto-retry-rev-2/3) carry `mode: cross-cutting` and `affects:`; meta-tools Behavior 2 says cross-cutting specs have no `charter:`. Recommendation: add `mode: cross-cutting`, `affects: [implementation, validation, assessment, design, review, lifecycle-state]`, a `tracker-ref` for GitHub #450; remove the empty `charter:`.
- **CON-2** (warning, contract) — Behavior 12's matching rule (only `-YYYYMMDD` / `-latest` differ; `claude-sonnet-5` is not `claude-sonnet-5-5`) vs this repo's `platform-context.yaml` (`capable: claude-sonnet-5`, `reasoning: claude-opus-5`) and the ids subagents actually report (`-5-5`). Every dispatch in this repo would warn, and the noise would swamp the Behavior 13 advisory. Recommendation: state that tier values must be the exact ids the harness reports, and update this repo's `platform-context.yaml` in the same change, or record a decision on the matching rule.
- **CON-3** (suggestion, module-boundary) — the amendment relies on three lockstep amendments but declares no `depends-on:`. Recommendation: add `depends-on:` for them.
- **CON-4** (suggestion, naming) — this repo's `.context-index/platform-context.yaml` still points at the non-existent `.context-index/specs/cross-cutting/model-routing.md`; the template already has the new wording. Recommendation: include that comment in the cleanup.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

Referent integrity review of model-routing-rev-3-tier-dispatch.spec.md. No blockers, 2 warnings. Every CLI verb, flag, error code, function, file, event field and step the amendment names exists and does what the spec says (verb banners and registration; the three resolve codes with no hardcoded ids; `resolveReviewerModel` fallback wired into `adev governance dispatch`; write-time `expected`; snapshot/`-latest` equivalence with bare prefix rejected; `adev report` flags, type gating, warnings and help; writer key acceptance; audit event selection and lite skip; sibling amendments and their target revisions; base at revision 2 with Behaviors 4-10 matching; guard test coverage; validate Step 0c and retro Step 1.8b; the `Model:` line in all prompts; implement and review-specs event flags; `adev-plugin-i0z4` exists).

- **RI-1** (warning) — Referent: "the 'fallback is hardcoded strings' clause". Location: Behavioral Delta → "Constitution reference, amended". The clause is in the base's "Minimize external dependencies" bullet (`model-routing.spec.md:92`), not the "Skills are primarily markdown" bullet (line 93); the amendment's placement reads as if it belonged to the latter. Recommendation: say the clause is removed from the "Minimize external dependencies" rationale.
- **RI-2** (warning) — Referent: `MODEL_TIER_UNSET` trigger ("a tier key is present but its value is empty or null"). Location: Behavior 3; Error Cases row 2. `loadModelTiers` drops empty values (`lib/model-tiers.mjs:46-51`), so an empty key and a missing key look the same, and `MODEL_TIER_UNSET` fires whenever the requested tier has no value and `capable` does. Neither Behavior 2 nor 3 describes the missing-key case. Recommendation: widen Behavior 3 to "a tier has no configured value (key absent, empty or null) while `capable` does", or add an Error Cases row.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

Wiring review of model-routing-rev-3-tier-dispatch.spec.md. No blockers: every producer has a consumer, a trigger and a test. 2 warnings, 2 suggestions (WR-3 and WR-4 were "fully wired, no action" observations). Checked worktree code; read the full target spec. Did not read the 5 omitted context files or truncated parts of other specs; no blocker rests on them.

- **WR-1** (suggestion) — Producer: `adev model-tier resolve`. Location: Behaviors 1-3. Consumers: every dispatching skill (e.g. implement step-2 line 216, step-1 item 10) and `resolveReviewerModel` via `lib/cli/governance.mjs:203`. Tests: `tests/cli/model-tier.test.mjs`, `tests/skills/tiered-dispatch-model.test.mjs`. The chain is complete but split across sections. Recommendation: add one line listing the resolve call sites.
- **WR-2** (warning) — Producer: `MODEL_TIERS_UNCONFIGURED` / `MODEL_TIER_UNSET` / `MODEL_TIER_UNKNOWN`. Location: Behaviors 2-3, Error Cases. The "skill echoes the advisory once" hop is prose only and untested; a quick grep found no `MODEL_TIERS_UNCONFIGURED` in `skills/`. Recommendation: add a wiring-level check that the skill text instructs the echo, or state the hop is unverified by design; confirm the echo instruction exists.
- **WR-3** (no finding) — `dispatch_model` on plan_task/review_round/reviewer_report is fully wired: producer `lib/cli/report.mjs` + `lib/lifecycle-state.mjs`, consumer `lib/model-tier-audit.mjs`, triggers in implement step-2 and review-specs step-6, tests in `report-dispatch-model.test.mjs` and `tiered-dispatch-model.test.mjs`.
- **WR-4** (no finding beyond WR-2) — `MODEL_NOT_PASSED` / `MODEL_MISMATCH` / `MODEL_REPORTED_MISMATCH` warnings are tested; the skill echo is the same prose-only hop as WR-2.
- **WR-5** (warning) — Producer: audit advisories (Behavior 13). Consumers: `/adev:validate` Step 0c, `/adev:retro` Step 1.8b → step-2 recommendation. The guard test asserts only that the command text appears in the skills; nothing shows retro/validate report the result. Recommendation: acknowledge the gap or add a check on the report-side wording.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

Boundary review of model-routing-rev-3-tier-dispatch. No blockers, 2 warnings, 1 suggestion. Checked the spec and the implemented code (`lib/cli/report.mjs`, `lib/model-tiers.mjs`, `lib/model-tier-audit.mjs`, `lib/cli/model-tier.mjs`). Path containment: no new path resolved from untrusted input (audit reads logs by slug). Subprocess interpolation, privilege posture, destructive operations: no finding.

- **BD-1** (warning) — Location: Behaviors 11, 12. `--model-reported` carries free text from a subagent's `Model:` line (untrusted); `--model` is also a free string. The spec defines no valid model-id shape; the code accepts any non-empty string. The audit echoes values to the terminal and into retro/validate reports, so newlines, control characters, markdown or an injected instruction line could reach those reports and the agent that reads them. Recommendation: refuse a `--model` / `--model-reported` value outside a conservative charset (e.g. `[A-Za-z0-9._:/@-]`) with a length cap, keeping `--model none` valid; refuse rather than escape, with a usage exit. The audit should print only validated ids.
- **BD-2** (warning) — Location: Behavior 11, Postconditions. The spec does not say `dispatch_model` is written to the git-committed lifecycle log, nor that the three model fields are validated before the write. Recommendation: state both; a BD-1 fix at the `adev report` write point covers it.
- **BD-3** (suggestion) — Location: Behavior 12. `model_tiers` values from `platform-context.yaml` are not shape-checked before being passed as Agent `model`. Project-owned, low risk. Recommendation: optionally apply the same id-shape check in `adev model-tier resolve`.

---

## Summary

**Total findings:** 12 (0 blockers, 8 warnings, 4 suggestions)
**Action required:** None blocking. Ready for planning; the warnings carry forward into the plan's Review Notes.
