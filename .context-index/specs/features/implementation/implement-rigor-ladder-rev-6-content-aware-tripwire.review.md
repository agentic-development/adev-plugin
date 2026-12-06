---
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
verdict: PASS_WITH_NOTES
tier: full
last-reviewed-revision: 3
file-sha: 84a5894f8b45b8fd6a014da1ddcec2a52449831fa643bd0af1be06b6fb37eada
date: 2026-12-06
---

# Architecture Review: implement-rigor-ladder-rev-6-content-aware-tripwire

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md (revision 3)
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (`policies.medium.review_mode`)
> **Registry warnings:** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (no dispatched reviewer uses it)
> **Diff scope:** not scoped (`git-unavailable`: the spec is uncommitted); every reviewer received the full spec and the revision-2 review as prior-round context
> **Dispatch note:** each reviewer prompt (85–337 KB) was written verbatim from the `adev governance dispatch` plan to a file, and the reviewer read it from there, because the prompts are larger than an inline Agent prompt can carry. Each reviewer ran read-only on its plan entry's model.
> **Prior rounds:** every revision-2 blocker and warning was confirmed resolved by its reviewer. Decisions DEC-1 (nonconvergent re-seed via a sensitive path) and DEC-2 (escalate all four gate artifacts) are honored.

## Reviewers Dispatched

| ID | Name | Mode | Profile | Prompt/Skill |
|----|------|------|---------|--------------|
| consistency-analyzer | Consistency Analyzer | subagent | reviewer-capable | plugin:review-specs/consistency-analyzer-prompt.md |
| referent-integrity | Referent Integrity Reviewer | subagent | reviewer-reasoning | plugin:review-specs/referent-integrity-prompt.md |
| wiring-reviewer | Wiring Reviewer | subagent | reviewer-capable | plugin:review-specs/wiring-reviewer-prompt.md |
| boundary-reviewer | Boundary Reviewer | subagent | reviewer-capable | plugin:review-specs/boundary-reviewer-prompt.md |
| termination-reviewer | Termination Reviewer | subagent | reviewer-fast | plugin:review-specs/termination-reviewer-prompt.md |

`termination-reviewer` was triggered with score 1 (minimum 1).

## Disabled Reviewers

| ID | Reason |
|----|--------|
| structural-architect | Disabled as part of the reviewer-domain-fit initiative. OWASP/structural scope was retargeted to referent-integrity/wiring-reviewer/consistency-analyzer/boundary-reviewer for the default (Node CLI/plugin) project shape. Prompt retained on disk; still resolvable for any project whose materialized review.yaml already names it. |
| security-reviewer | Disabled as part of the reviewer-domain-fit initiative. OWASP-scoped review relocated to the web-service domain extension (opt-in via adev extension install web-service) where it fits the artifact class. Prompt retained on disk. |

## Consistency Analyzer (consistency-analyzer)

**Verdict:** PASS_WITH_NOTES

- **CON-1** (warning, pattern): The spec says amended specs stay immutable (ADR 0009 §8), then adds in-place notes to the validated `lifecycle-event-log.spec.md` and `test-depth-policy.spec.md`, which its own table lists as superseded clauses. ADR 0020 says base specs change through co-located amendments, and `lifecycle-event-log-rev-7-dispatch-model.spec.md` is the precedent for changing that allow-list. Either carry both changes as amendment artifacts (the next free revision of lifecycle-event-log), or state a deliberate "one-line note only" exception in the spec and in the ADR 0020 amendment.
- **CON-2** (suggestion): At first use, cite Output Contract K as "`graduated-review-depth.spec.md` Output Contract K".
- **CON-3** (suggestion): `docs/concepts.md` line 123 also carries the replaced "never exempt" clause, and the `scope-mismatch` grep will not catch it. Name lines 118–123 as the update range.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

- **RI-1** (warning): The BEH-7 Result table omits the `risk-level` leg. `resolveFloor` pushes it (`review-depth.mjs:558`), it is not in `LITE_CAP_LEGS`, and the final pass re-reads risk level from the working-tree spec (`lib/cli/implement.mjs:960,967`). A `lite` task whose spec reads `risk_level: high` at the final pass would resolve `full`. Add `risk-level` to the `full` row, or state why it is unreachable.
- **RI-2** (suggestion): `--base-sha` may be a tree from `snapshotWorkingTree`. State that the sha check is a plain format check that does not resolve the object kind.

All of the spec's referents were verified against the repository, including every line-cited file, symbol and superseded clause.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

- **WR-1** (warning): No test is named for validate building its row from `--json`. Add a skill-text test asserting that Step 0b references the `undeclared` list and that `report-format.md` carries the row format.
- **WR-2** (warning): The `advisory` tally in `distribution.json` has no code reader. Name its human reader explicitly, or add a key-presence shape test.
- **WR-3 to WR-9** (suggestions): Fully wired chains. These cover the `LITE_UNDECLARED_PATHS` echo (advisory only), the event keys, the new legs, the sensitive entries, `planPath`, the threshold key and classifier split, and the documentation deliverables. WR-4 suggests a one-line chain statement for the event keys.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

- **BD-1** (warning, input trust): The hand-rolled frontmatter key-block parser does not say what happens to column-0 lines outside a block (`- item` sequences, comments), quoted or duplicate keys, or CRLF. A real YAML parser could read a non-bookkeeping key as changed while the classifier sees only allowed keys. Fail closed: mask the four allowed key blocks in both versions and require all remaining frontmatter bytes to be identical. Add acceptance cases for a column-0 `- x`, a duplicate `revision:` and a quoted key.
- **BD-2** (warning, privilege posture): The advisory exemption covers every record status under `hygiene/blockers/` and `hygiene/recoveries/`, so a `lite` task could delete or rewrite a stuck-task record unseen. Keep the advisory for `A` under `research/` only, and send other statuses and the hygiene paths to `governance-artifact`, or record why it is safe.
- **BD-3** (warning, privilege posture): Plan-file escalation sits inside rule 3. A plan outside `.context-index/` would fall to rules 4–5 and stay `lite`, which reopens the declared-set widening route. Classify an exact match of `planPath` as `governance-artifact` before rules 3–5, wherever the plan lives. Add an acceptance case for that.
- **BD-4** (suggestion): Treat Unicode bidi and zero-width format characters (U+200B–U+200F, U+202A–U+202E, U+2066–U+2069, U+FEFF) as malformed, and mirror that in the event validator.

## Termination Reviewer (termination-reviewer)

**Verdict:** PASS

No findings. The spec adds no loop, retry or poll construct.

---

## Summary

**Total findings:** 18 (0 blockers, 7 warnings, 11 suggestions)

**Action required:** Proceed to `/adev:plan --spec .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md`. The warnings carry forward into the plan's Review Notes. The highest-leverage ones for the planner to assign to tasks:

| Warning | Task | What to settle |
|---|---|---|
| BD-1 | T18 | Fail-closed frontmatter masking |
| BD-3 | T18 | Exact-match plan-file escalation wherever the plan lives |
| BD-2 | T18 | Hygiene record handling |
| RI-1 | T18 | `risk-level` row in the Result table |
| CON-1 | T21 | Note-versus-amendment choice for the two validated specs |
| WR-1 | T19 | Validate skill-text test |
| WR-2 | T20 | Reader of the advisory tally |
