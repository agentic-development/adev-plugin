---
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md
verdict: PASS_WITH_NOTES
tier: full
last-reviewed-revision: 2
file-sha: a1aa9f27146d04c2808a39750dc7ebbfc0224c5d872c767287280379efdb0bb7
date: 2026-12-06
---

# Architecture Review: implement-rigor-ladder-rev-8-declared-governance-review

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md (revision 2)
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (`policies.medium.review_mode`)
> **Round:** 2 (re-review of revision 2 after the revision-1 BLOCK on `referent-integrity:misdescribed-function-behavior:0b13e749`)
> **Registry warnings:** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (no dispatched reviewer uses it)
> **Diff scope:** not scoped (`git-unavailable`: the spec file is untracked, so there is no committed prior revision to diff against). Every reviewer received the full spec plus the prior-round review.
> **Heuristics:** 4 module heuristics (`implementation`) fenced into each reviewer prompt.
> **Dispatch note:** each reviewer prompt (100–295 KB) was written verbatim from the `adev governance dispatch` plan to a file, and the reviewer read it from there. Each reviewer ran read-only on its plan entry's model and reported that model; no model-mismatch warnings were raised. `termination-reviewer` was not triggered (score 0 < 1). The harness ran the reviewers in the background despite the synchronous dispatch; the orchestrator waited for all four reports before consolidating.

## Reviewers Dispatched

| ID | Name | Mode | Profile | Prompt/Skill |
|----|------|------|---------|--------------|
| consistency-analyzer | Consistency Analyzer | subagent | reviewer-capable (capable → sonnet) | plugin:review-specs/consistency-analyzer-prompt.md |
| referent-integrity | Referent Integrity Reviewer | subagent | reviewer-reasoning (reasoning → opus) | plugin:review-specs/referent-integrity-prompt.md |
| wiring-reviewer | Wiring Reviewer | subagent | reviewer-capable (capable → sonnet) | plugin:review-specs/wiring-reviewer-prompt.md |
| boundary-reviewer | Boundary Reviewer | subagent | reviewer-capable (capable → sonnet) | plugin:review-specs/boundary-reviewer-prompt.md |

## Disabled Reviewers

| ID | Reason |
|----|--------|
| structural-architect | Disabled as part of the reviewer-domain-fit initiative. OWASP/structural scope was retargeted to referent-integrity/wiring-reviewer/consistency-analyzer/boundary-reviewer for the default (Node CLI/plugin) project shape. Prompt retained on disk; still resolvable for any project whose materialized review.yaml already names it. |
| security-reviewer | Disabled as part of the reviewer-domain-fit initiative. OWASP-scoped review relocated to the web-service domain extension (opt-in via adev extension install web-service) where it fits the artifact class. Prompt retained on disk. |

## Prior-Round Resolution

| Prior finding | Status this round |
|---|---|
| RI-1 (blocker, `referent-integrity:misdescribed-function-behavior:0b13e749`) tripSource ordering | Resolved: referent-integrity and wiring-reviewer both confirm `declared-governance` is checked first over all-declared offending sets |
| RI-2 `tripOutcome` not exported | Resolved: named export specified |
| CON-1 superseded clauses incomplete | Resolved |
| CON-2 missing cross-charter note | Resolved |
| CON-3 missing `partial_schema` | Open: re-raised as CON-1 (suggestion) |
| CON-4 BEH-19 vs DEC-1 attribution | Open: re-raised as CON-2 (suggestion) and RI-1 (warning) |
| WR-1 to WR-3 | Resolved per wiring-reviewer; WR-3 partially reopened as the unnamed regeneration trigger |
| WR-4, WR-5 | Open: re-raised as suggestions |

## Consistency Analyzer (consistency-analyzer)

**Verdict:** PASS_WITH_NOTES

- **CON-1** (suggestion, pattern, `frontmatter`): Frontmatter has no `partial_schema: implement@1` key, unlike sibling amendments rev-5, rev-6, rev-7 and the base spec. Recommendation: add `partial_schema: implement@1`.
- **CON-2** (suggestion, terminology, `superseded-clauses`): The first superseded clause credits "is settled at the provisional pass instead of tripping" to rev-7 BEH-19; the phrase is in rev-7 DEC-1 (rev-7 spec line 236). Recommendation: cite "rev-7 DEC-1".

Checked and consistent: classifier class names, `declared-governance` leg mapping (`quick`, `floor_cap: null`), Output Contract K ordering, rev-7 bookkeeping items, module boundaries (cross-charter note present), constitution anti-patterns.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

- **RI-1** (warning, `superseded-clauses`): The clause "is settled at the provisional pass instead of tripping" is credited to rev-7 BEH-19 (lines 130-142) but lives in rev-7 DEC-1 (line 236); ADR 0020:187 also credits DEC-1. Prior CON-4, still unresolved. Recommendation: cite "Rev-7 DEC-1's rationale" and merge with the next bullet.
- **RI-2** (warning, `evaluation-delta`): `replay-distribution.test.mjs:426-428` deepEquals `Object.keys(result.trip_sources)` to the six revision-7 keys; adding the seventh `TRIP_SOURCES` key breaks this test, but the spec only names the test at :472 for updating. Recommendation: name this test in Tests and say its key list gains `declared-governance` last.
- **RI-3** (warning, `evaluation-delta`): `replay-distribution.test.mjs:373-374` ("the committed results/distribution.json has a numeric advisory tally and trip causes by leg") allows only `sensitive-path`, `boundary`, `governance-artifact`, `special-entry` as `trip_causes` keys; `replay-distribution.mjs:500` tallies every history leg, so a regenerated file with any `declared-governance` trip fails it. Recommendation: add `declared-governance` to that test's allowed set.
- **RI-4** (warning, `evaluation-delta`): The bound "final lite falls ... by at most the 40 declaring tasks (6.0 points), to no lower than about 63.6%" ignores that `replay-distribution.mjs:478-511` applies the matched trip rate to the 113 provisionally-lite tasks without history; each new matched trip raises that rate, so the drop can reach about 7.7 points (floor near 61.9%). The release target still holds. Recommendation: state the bound with the corpus-rate term, or keep only "meets the release target".
- **RI-5** (suggestion, `behavioral-delta-beh-7`): The quotation "every touched path outside the declared set is classified" paraphrases rev-6 line 100 ("Every touched record whose path is outside the declared set is classified by the first rule below"); the quoted wording comes from the `review-depth.mjs:37-39` header. Recommendation: quote exactly or drop the quotation marks.

Not checked: the 40 / 18 / 11 / 9 counts of declaring tasks (computation over plans, outside referent scope).

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

- **WR-1** (suggestion, Behavioral Delta BEH-7; Output Contract): The `declared-governance` leg chain (liteTripwire → `resolve-depth --pass final` `floor_legs`, warning `legs`, `review_depth_resolved` event → orchestrator quick review) is complete and tested; only the class-to-leg mapping covering both `governance-artifact` and `special-entry` is implicit. Optional: state the chain in one sentence.
- **WR-2** (suggestion, Evaluation EV-5): `tripOutcome` export and `tripSource` first-branch change are wired through `runReplay`; the spec leaves implicit that the existing `declaredSet.has` skip in `tripOutcome` is what changes. Optional: say so.
- **WR-3** (warning, Evaluation EV-5): The regeneration of `results/distribution.json` names no command or ref (e.g. `node tests/evals/implement-rigor-ladder/replay-distribution.mjs --ref ...`), so a stale or hand-edited file with seven keys meeting the target would pass; the ~63.6% figure has no named check. Recommendation: name the invocation and ref, and state that 63.6% is informational and 45% / 20% is the gate.
- **WR-4** (suggestion, Output Contract; Tests): `tripwire-noise-skill-text.test.mjs` asserts the old step-5 sentence is gone but not that the replacement statement is present. Recommendation: add a positive assertion. (Prior WR-4.)
- **WR-5** (suggestion, Acceptance Criteria "Text"): "provider mirrors match the regenerated output" names no test. Recommendation: name the existing mirror-sync test. (Prior WR-5.)
- **WR-6** (warning, Decisions of Record DEC-2): DEC-2 says "the EV-5 tally and retros read" the leg name, but the EV-5 tally computes from git history via `tripSource`, not logged events, and no retro step reads `floor_legs` from `review_depth_resolved`. The distinction is write-only in the event log. Recommendation: name the retro reader, or drop "retros" from DEC-2's rationale.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS

- **BD-1** (suggestion, checklist item 1, BEH-7 plan file and routing sidecar match): The spec does not say how a declared record is matched to "the run's plan file or that plan's .routing.json sidecar"; an unnormalized comparison (leading `./`, symlinked plan directory) could miss, leaving the task at `lite`. Failure mode is a missed escalation, not a privilege widening. Recommendation: state that both sides are compared as normalized repo-relative paths.

All six checklist items considered: no new path resolution from untrusted input, no subprocess interpolation, no interpolated YAML values, privilege lowered (lite → quick review), artifact writes stated, no destructive filesystem operations.

---

## Summary

**Total findings:** 14 (0 blockers, 6 warnings, 8 suggestions)
**Action required:** None before planning. Proceed to `/adev:plan --spec .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md`. The six warnings (RI-1 to RI-4, WR-3, WR-6) carry forward into the plan's Review Notes; RI-2 and RI-3 name existing tests that the `TRIP_SOURCES` change will break and should be assigned to the EV-5 task.
