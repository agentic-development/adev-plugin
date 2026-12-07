---
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md
verdict: PASS_WITH_NOTES
tier: full
last-reviewed-revision: 2
file-sha: f46a99567dd364e17e0d150f0fb444a5b7e1757f2a056aa0a63f6120378d641d
date: 2026-12-06
---

# Architecture Review: implement-rigor-ladder-rev-9-lite-default-final-review

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md (revision 2)
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (`policies.medium.review_mode`)
> **Round:** 2 (re-review of revision 2 after the revision-1 BLOCK)
> **Registry warnings:** BROADEN_TOOL x2 and BROADEN_NETWORK for profile `browser-review` (no dispatched reviewer uses it)
> **Diff scope:** not scoped (`git-unavailable`). Every reviewer received the full spec.
> **Heuristics:** 4 module heuristics (`implementation`) fenced into each reviewer prompt.
> **Dispatch note:** each reviewer prompt, built by `adev governance dispatch`, was too large to pass inline (75-320 KB). Each reviewer read its prompt file verbatim from the session scratchpad and ran it unchanged, on its planned model.

## Reviewers Dispatched

| ID | Name | Mode | Profile | Prompt/Skill |
|----|------|------|---------|--------------|
| consistency-analyzer | Consistency Analyzer | subagent | reviewer-capable | plugin:review-specs/consistency-analyzer-prompt.md |
| referent-integrity | Referent Integrity Reviewer | subagent | reviewer-reasoning | plugin:review-specs/referent-integrity-prompt.md |
| wiring-reviewer | Wiring Reviewer | subagent | reviewer-capable | plugin:review-specs/wiring-reviewer-prompt.md |
| boundary-reviewer | Boundary Reviewer | subagent | reviewer-capable | plugin:review-specs/boundary-reviewer-prompt.md |
| termination-reviewer | Termination Reviewer | subagent | reviewer-fast | plugin:review-specs/termination-reviewer-prompt.md (triggered, score 2) |

## Disabled Reviewers

| ID | Reason |
|----|--------|
| structural-architect | Disabled as part of the reviewer-domain-fit initiative. OWASP/structural scope was retargeted to referent-integrity/wiring-reviewer/consistency-analyzer/boundary-reviewer for the default (Node CLI/plugin) project shape. Prompt retained on disk; still resolvable for any project whose materialized review.yaml already names it. |
| security-reviewer | Disabled as part of the reviewer-domain-fit initiative. OWASP-scoped review relocated to the web-service domain extension (opt-in via adev extension install web-service) where it fits the artifact class. Prompt retained on disk. |

## Prior-Round Resolution

The three revision-1 blockers are resolved:

- `consistency-analyzer:contract:918e1d98` (leaf and `--no-dispatch` runs): settled by DEC-5 and Out of Scope. Not re-raised.
- `referent-integrity:stale-test-scope-claim:a9913313`: Evaluation now lists every pinned test. Referent Integrity checked each cited line.
- `referent-integrity:predicate-misses-named-referent:8b725de2`: D1-D4 are stated with negative controls. Two reviewers ran them over `docs/` and `skills/`, and they match exactly the listed lines (see RI-3 for the count).

One prior warning remains: prior RI-5 and WR-2 (the `undeclared_paths` name) are fixed in the BEH-20 body but not in the Acceptance Criteria. CON-1, RI-1 and WR-2 below all report it.

## Consistency Analyzer (consistency-analyzer)

**Verdict:** PASS_WITH_NOTES

- **CON-1** (warning, contract, Acceptance Criteria "Final review always runs"): the BEH-20 body correctly names lite-report's `undeclared` array (`{ task_id, count, paths }`). The AC still says `undeclared_paths`, which is the `review_depth_resolved` event field, not a lite-report output key (`lib/cli/implement.mjs` ~585-590). Recommendation: say "the `undeclared` entries" in the AC and in the skill-text test.
- **CON-2** (warning, contract, BEH-20 Fix path guard): BEH-20 says the fix "must not touch a path the lite tripwire escalates on". `guard-paths` uses `isDeclaredGovernancePath`, which only selects territory and does not classify by content. Its doc comment says "it does not classify". So the guard blocks more than the tripwire escalates on (bookkeeping, `research/`, `hygiene/blockers|recoveries/`), and it has no `special-entry` (symlink/gitlink) leg. Recommendation: either state that the guard over-blocks on purpose, or have it classify by content and add `special-entry`. Then reword the sentence to match what the guard does.
- **CON-3** (suggestion, naming): the `leg` vocabulary (`sensitive-path`, `boundary`, `governance`) introduces `governance` beside the existing `floor_legs` tokens (`governance-artifact`, `declared-governance`, `special-entry`). Reuse those tokens, or state that the two vocabularies are separate.
- **CON-4** (suggestion, pattern): Decisions of Record are out of order (DEC-1, 2, 4, 3, 5). DEC-5 reads as a drafting instruction rather than a decision. `build-leaf-mode.spec.md` is missing from `relates-to`.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

- **RI-1** (warning, acceptance-criteria): the AC names `undeclared_paths` as reviewer input. lite-report emits `{ count, task_ids, since, capped, undeclared }`. Prior RI-5 is fixed in the body only. Replace it with the `undeclared` entries.
- **RI-2** (warning, BEH-20 Fix path guard): "the same `boundaryCheck` `lib/implement/provisional-inputs.mjs` builds" names the wrong builder. `provisional-inputs.mjs:114,154-155` only receives `governance.boundaryCheck`. It is built by `loadGovernanceAtRunBase` in `lib/implement/run-base.mjs:201`, which also supplies the sensitive-path set at run_base. Cite that function.
- **RI-3** (warning, Output Contract default-statement test): "match exactly these 21 lines" should say 19 lines (21 pattern matches). `docs/cli-reference.md:177` and `behavior-by-project-state.md:771` each match both D3 and D4. The line list itself is exact.
- **RI-4** (warning, Evaluation, implement-mode-presets test): in `templates/risk-policies-template.yaml:27-28`, "set only by an operator's choice" is split across a comment line break. A literal `doesNotMatch` therefore already passes on today's file, so the test checks nothing. Match across comment breaks, for example `/set only\s*(#\s*)?by an operator/`.
- **RI-5** (warning, Evaluation and Output Contract, build step-4 BLOCKED branch): `tests/skills/build-step4-blocked-halt.test.mjs:28-30` asserts that the BLOCKED line says "no implement `step_failed` exists or is emitted". The final-review halt does emit implement's `step_failed`. The spec says neither how the branch is reworded nor whether :30 changes, yet it claims that no other existing test changes. Scope that sentence to task halts, then list :30 as unchanged (with the wording that keeps it passing) or as changed.
- **RI-6** (suggestion, Evaluation, unchanged tests): `tests/docs/implement-rigor-ladder-docs.test.mjs:55` is an `includes` check over the cli-reference lite-report section, not an unanchored regex over validate text. The conclusion (unchanged) holds, but the reason given is wrong.

Verified without findings: the init verb's referents (`PRESET_DEFAULTS:53`, the header :26-27, `printLiteWarning:284`, the no-write branch :384, the menu :350). Also verified: `resolveBaseline`/`default-quick`, `isDeclaredGovernancePath:483`, `effectiveSensitivePaths`, the lite-report keys, `review_round` stages, `capable_model`, every cited skill/doc line number, the negative controls, and the ADR 0020 lines. Every cited test line also checks out.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

- **WR-1** (warning, BEH-20 Fix path guard and Evaluation): `guard-paths` has a named producer, consumer and trigger. The guard-blocked branch (non-empty `blocked` leads to unstage, no commit, and the final-review halt) is checked only as skill text. Name the assertion that ties `blocked` to the halt, or record that the link is verified only by reading.
- **WR-2** (warning, Acceptance Criteria): the AC's `undeclared_paths` does not match the lite-report key (same as CON-1 and RI-1). Fix the AC and assert that the step-3 text uses the verb's real keys.
- **WR-3** (warning, final-review halt): the chain from halt to `STEP_RESULT` BLOCKED to resume is fully named but checked only as prose. Nothing asserts that resume accepts a build state that failed with the final-review error. Add a skill-text assertion, or state that it is deliberately left unchecked.
- **WR-4** (suggestion): the chain from init write to policy file to `check-flags`/`resolve-depth` is fully wired and tested end to end, but spread across sections. Optionally state it in one sentence.
- **WR-5** (suggestion): no assertion requires the Step 4 `Final review:` line to carry the passes, verdict and Minor findings.
- **WR-6** (suggestion): the template header, D1-D4, the ADR section, the fix-commit trailer and the mirrors are fully wired. No change needed.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

- **BD-1** (warning, BEH-20 Fix path guard, checklist 4/1): the guard is weaker than the tripwire it claims to mirror, in three ways.
  - (a) It trusts the caller-supplied `-- <staged paths>`. The tripwire's contract A computes touched files itself, so a path the caller omits is never checked.
  - (b) It omits rev-6's `special-entry` (symlink 120000, gitlink 160000) rule and rule 2's fail-closed check on malformed paths.
  - (c) It does not say what the orchestrator does when the verb exits non-zero, crashes or prints unparseable output.

  Recommendation: have the verb read the staged set itself (`git diff --cached --name-status -z`, argv-only) and add those legs. Also state that any guard failure halts and commits nothing.
- **BD-2** (warning, BEH-20 fix commit, checklist 3/2): the fixed subject interpolates the `charter:` slug with no grammar check, and the Spec trailer interpolates the spec path. Rev-7 BEH-18 refuses slugs that fail `^[a-z0-9][a-z0-9-]*$` and requires rule 2 on the spec path. The spec also does not restate that the commit uses argv only, with no shell. Apply the land-artifacts rule and state `git commit -F <tmpfile>`/`-m` argv-only.
- **BD-3** (suggestion, checklist 6): on a guard-blocked fix, the spec does not say what happens to the working-tree edits left on protected paths. State that they are left in place and named, or name a scoped argv-only restore.
- **BD-4** (suggestion, checklist 5): Minor findings are reviewer free text printed in the completion report. Pass them through the control-character refusal, or report a count.

Prior BD-1 (headless `lite` write) is settled by DEC-4. Prior BD-2 (reviewer text in commit or halt messages) is resolved by the fixed subject and the grammar-limited ids.

## Termination Reviewer (termination-reviewer)

**Verdict:** PASS_WITH_NOTES

- **TR-1** (warning, BEH-20 Bound and Failed dispatch): the cap counts passes, not time. A final-review dispatch that never returns (no error, no output) is covered by neither failed-dispatch clause, so it never counts as a pass or reaches the halt. State how a non-returning dispatch is classified, or name its time bound.
- **TR-2** (warning, BEH-20 Bound and Failure Modes): the spec does not say whether the 2-pass/1-fix cap applies per Step 3 invocation or per spec run, or whether `/adev:build --resume` re-enters with a fresh allowance. Each resume is operator-triggered, so no unattended loop arises. State the scope, and say whether the spent count carries forward on resume.
- **TR-3** (suggestion): the interactive re-prompt has all three properties (3 attempts, `INVALID_IMPLEMENT_RIGOR`, skipped when headless). No gap.

---

## Summary

**Total findings:** 23 (0 blockers, 14 warnings, 9 suggestions)
**Action required:** none before planning. Run `/adev:plan --spec .context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md`. The warnings carry forward into the plan's Review Notes, each assigned to the task that touches its section. The most concrete ones to settle there:
- the AC `undeclared_paths` name (CON-1, RI-1, WR-2), in T34;
- the guard's scope and its fail-closed handling (CON-2, BD-1), in T33;
- the fix-commit slug validation (BD-2), in T34;
- the `build-step4-blocked-halt.test.mjs:30` wording (RI-5), in T34;
- the cross-line template-header assertion (RI-4), in T32.
