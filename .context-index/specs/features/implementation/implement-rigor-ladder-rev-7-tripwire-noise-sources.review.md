---
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
verdict: PASS_WITH_NOTES
tier: full
last-reviewed-revision: 3
file-sha: 1054d2a5fd1f5fc382826a94b758edd5880e4e71c03b2098ec14cd6efde02dc4
date: 2026-12-06
---

# Architecture Review: implement-rigor-ladder-rev-7-tripwire-noise-sources

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md (revision 3)
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (`policies.medium.review_mode`)
> **Round:** 3 (re-review of revision 3; the two prior rounds reviewed revisions 1 and 2 and blocked)
> **Registry warnings:** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (no dispatched reviewer uses it)
> **Diff scope:** not scoped (`git-unavailable`). The spec file is untracked, so `resolveDiffScope` fails open to the full spec. Every reviewer received the full spec plus the prior-round review.
> **Dispatch note:** each reviewer prompt (78–325 KB) was written verbatim from the `adev governance dispatch` plan to a file, and the reviewer read it from there. Each reviewer ran read-only on its plan entry's model, and each reported that model; no model-mismatch warnings were raised. `termination-reviewer` was dispatched by trigger (score 1 ≥ 1). The harness ran the reviewers in the background despite the synchronous dispatch; the orchestrator waited for all five reports before consolidating.
> **Heuristics:** 4 module heuristics (summary tier) were fenced into each prompt.
> **Orchestrator check:** CON-1 (Failure Modes row at spec line 185 lacks `ignored`) and RI-1 (`readTaskFiles` is exported only by `lib/test-strategies/task-files.mjs:58`; `lib/implement/provisional-inputs.mjs:14` imports it) were spot-verified against the repository. The sidecar-commit predicate matches exactly the four files the Output Contract names.
> **Prior-round blockers:** all resolved. The planning charter is now named as the owner of `adev:plan` (RI-1 r2), `step-1-load-context.md` is out of the sidecar list and the list is now a tested predicate (RI-2 r2), and T26 names `docs/concepts.md`, `docs/cli-reference.md` and `docs/skill-reference.md` instead of `docs/governance.md` (RI-3 r2).
> **Stale sidecar:** none. No `.blockers.md` exists for this spec.

## Reviewers Dispatched

| ID | Name | Mode | Profile | Prompt/Skill |
|----|------|------|---------|--------------|
| consistency-analyzer | Consistency Analyzer | subagent | reviewer-capable | plugin:review-specs/consistency-analyzer-prompt.md |
| referent-integrity | Referent Integrity Reviewer | subagent | reviewer-reasoning | plugin:review-specs/referent-integrity-prompt.md |
| wiring-reviewer | Wiring Reviewer | subagent | reviewer-capable | plugin:review-specs/wiring-reviewer-prompt.md |
| boundary-reviewer | Boundary Reviewer | subagent | reviewer-capable | plugin:review-specs/boundary-reviewer-prompt.md |
| termination-reviewer | Termination Reviewer | subagent | reviewer-fast | plugin:review-specs/termination-reviewer-prompt.md |

## Disabled Reviewers

| ID | Reason |
|----|--------|
| structural-architect | Disabled as part of the reviewer-domain-fit initiative. OWASP/structural scope was retargeted to referent-integrity/wiring-reviewer/consistency-analyzer/boundary-reviewer for the default (Node CLI/plugin) project shape. Prompt retained on disk; still resolvable for any project whose materialized review.yaml already names it. |
| security-reviewer | Disabled as part of the reviewer-domain-fit initiative. OWASP-scoped review relocated to the web-service domain extension (opt-in via adev extension install web-service) where it fits the artifact class. Prompt retained on disk. |

## Consistency Analyzer (consistency-analyzer)

**Verdict:** PASS_WITH_NOTES

Prior round: the three referent blockers (planning-charter attribution, `step-1-load-context.md`, the T26 `docs/governance.md` cell) are resolved. Prior CON-2 and CON-3 are re-raised below because their text is unchanged.

- **CON-1 (warning, contract, anchor `failure-modes-rows-added`).** The Failure Modes row for "`land-artifacts` finds nothing to land" gives the output as `{ landed: [], commit: null }`, with no `ignored` key. BEH-18 Output (`{ landed, ignored, commit }`) and the Acceptance Criteria (`{ "landed": [], "ignored": [], "commit": null }`) use three keys. Revision 3 fixed the criteria but not the row. *Recommendation:* change the row to the three-key form.
- **CON-2 (warning, pattern, anchor `skill-body-figures-cross-spec`).** "Skill-body figures (cross-spec)" and "Superseded clauses" edit the validated cross-cutting `skill-body-progressive-disclosure.spec.md` in place (figures, revision bump, note). `spec-amendment-artifacts.spec.md` (lines 41-54, 210-212) and ADR-0009 §8 (lines 111-113) route changes to a shipped spec through an amendment artifact. *Recommendation:* deliver the figures change as an amendment of that spec, or add one sentence justifying the in-place edit (the CLAUDE.md rule that specs are kept current; behaviour and status untouched).
- **CON-3 (suggestion, contract, anchor `behavioral-delta-beh-7`).** The `spec_amended` payload check accepts `target_revision` ≥ 1, but `reportSpecAmended` (`lib/lifecycle-state.mjs` about line 2108) rejects anything below 2. *Recommendation:* use ≥ 2. (Same point as RI-2.)

Checked without conflict: event key sets against `reportSpecAmended`, `stampDrift` and every such event in the logs (including optional `diagnostic_warnings`); `CAPABILITY_STATUSES[0]` is `—`; `slugFromSpec` in `lib/lifecycle-state.mjs`; no existing `plan` verb namespace; `LAND_*` and `PLAN_NOT_FOUND` unused elsewhere; rev-6 rules 2 and 3 and Output Contract K extended without contradiction; naming conventions; ADR 0020 and ADR-0009 references; module boundaries (the planning-module disclosure is stated).

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

Prior round: all five prior findings (RI-1 to RI-5) resolved. The sidecar-commit predicate matches exactly `lite-mode.md:12`, `step-2-per-task-loop.md:72`, `docs/concepts.md:116` and `docs/skill-reference.md:317`. `replay-distribution.mjs:170-178` and `:271` (`planPath: null`) match the spec's "before" description. `slugFromSpec` is pinned to `lib/lifecycle-state.mjs:70`.

- **RI-1 (warning, anchor `beh-19-the-plan-declares-governance-edits`).** BEH-19 names "`readTaskFiles` in `lib/implement/provisional-inputs.mjs`". The function is exported only by `lib/test-strategies/task-files.mjs:58`; `provisional-inputs.mjs` imports it (line 14) and calls it (line 143). An import from the named module would fail at load. The intent is unambiguous. *Recommendation:* write "`readTaskFiles` in `lib/test-strategies/task-files.mjs` (the parser `lib/implement/provisional-inputs.mjs` uses)".
- **RI-2 (suggestion, anchor `behavioral-delta-beh-7`).** The payload table's `target_revision` (integer ≥ 1) is looser than the writer's bound (`lib/lifecycle-state.mjs:2109-2110` requires ≥ 2), although the spec says these are the shapes the writer emits. *Recommendation:* use ≥ 2, or say the check is deliberately looser.

Verified without finding: event shapes and projection behaviour (`specAmendments` push, `drift` slot, `code_drift_cleared`; neither event moves `status` or `currentStep`; all 20 existing `spec_amended` lines pass the proposed check); `classifyUndeclaredPath` (`review-depth.mjs:641`), `liteTripwire` (`:892`), `floor_legs`; `effectiveSensitivePaths` and `loadConfiguredSensitivePaths`; `no-routing-entry`, `ROUTING_SIDECAR_MISSING` and their call sites; the `adev implement` usage string and subverbs; `adev partial commit` in `step-5-write-the-plan.md:25`; the "more than 5 non-test files" text at `step-5-write-the-plan.md:202` and `plan-reviewer-prompt.md:29`; docs anchors in `concepts.md`, `cli-reference.md`, `skill-reference.md`; the figures spec's revision, baseline, sections and the four exact forms with their test regexes; 428,028 = 856,056 / 2; every named file exists.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

Prior round: WR-1 to WR-6 are closed by the current text. Every producer has a named consumer, a concrete trigger and a test: `land-artifacts` (skill Prerequisites, end-to-end CLI case), `check-declared` (step 5 after `adev partial commit`), the classifier changes (two `resolve-depth --pass final` cases), `tripSource` and `trip_sources` (ADR 0020 quotes them; per-source and first-match tests), the record-aware filter, the new error codes, the bound-based figures test, and the sidecar-commit predicate test.

- **WR-1 (suggestion, anchor `beh-18-lifecycle-files-land-before-the-run`).** The `ignored` output field of `land-artifacts` has no named consumer; the skill prints only `landed` and `commit`. *Recommendation:* state that `ignored` is informational, or have the skill echo it.
- **WR-2 (suggestion, anchor `output-contract-delta`).** Nothing says the `check-declared` CLI test invokes the verb through `cli/index.mjs`, which is the only test that would prove the verb-table registration. *Recommendation:* state it in the criteria.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

Finding IDs: the reviewer emitted these as `BD-R3-<n>`; they are recorded as `BD-<n>` so `adev review-notes show` carries them into the plan.

Prior round: BD-R2-2 (lifecycle-append input trust), BD-R2-6 (control characters in the `Spec:` trailer) and the detached-HEAD part of BD-R2-1 are resolved. The rest of BD-R2-1, BD-R2-4 and BD-R2-5 are carried below. Path containment, subprocess interpolation (argv arrays, `-F` message file, regex-checked `<charter>` and `<slug>`), input trust (refuse rather than sanitize) and destructive-operation bounds (`--only`, reset limited to intent-to-add paths, closed landing set) are consistent.

- **BD-1 (warning, privilege posture, anchor `beh-18-lifecycle-files-land-before-the-run`).** Selection lands any landing-set path that differs from `HEAD`, including tracked, modified spec (`risk_level`) and `.routing.json` files, which are lite-authorization inputs at `run_base`. "Running `/adev:implement` is the consent" does not cover edits an earlier agent step made, and the spec does not say where the verb runs relative to the branch and destructive-action gates, or whether it runs under `--parallel` group worktrees and `--no-dispatch` leaf runs. *Recommendation:* land only untracked files and list tracked-modified ones, or print their diffstat and require `--allow-tracked`; state the Prerequisites position and the `--parallel` / `--no-dispatch` behaviour.
- **BD-2 (warning, input trust, anchor `behavioral-delta-beh-7`).** The lifecycle-append case does not require `<name>` to be an existing spec's log, does not cap appended lines or bytes, and checks `ts`, `drift_at` and `diagnostic_warnings` only for length and control characters. A `lite` task could create an arbitrary `lifecycle-state/<name>.jsonl`, add a `spec_amended` entry whose `amendment_path` does not exist to a base spec's `specAmendments`, or set another spec's drift slot, all unreviewed. Neither event grants a gate, so this is a scrutiny and noise surface, not a privilege gain. *Recommendation:* admit an `A` record only when `<name>` is the slug of a spec existing at `HEAD`; require `amendment_path` to exist; cap appended lines (for example 20) and bytes; constrain `ts` and `drift_at` to ISO-8601.
- **BD-3 (suggestion, path containment, anchor `beh-18-lifecycle-files-land-before-the-run`).** Pathspec magic and glob characters (`:(`, `*`, `?`) are not refused by rule 2; `check-declared --plan` has no stated realpath containment. *Recommendation:* pass `--literal-pathspecs` to every BEH-18 git call; apply an `assertContained`-style check to `--plan`.
- **BD-4 (warning, artifact leakage, anchor `beh-18-lifecycle-files-land-before-the-run`).** `.blockers.md` and `.review.md` are committed verbatim. The spec does not say whether landing an unresolved-BLOCK `.blockers.md` is intended, or that landed content is not re-validated by the verb. *Recommendation:* state that both land as their producers wrote them and are not re-validated, or drop `.blockers.md` unless the review is non-BLOCK.
- **BD-5 (suggestion, destructive operations, anchor `beh-18-lifecycle-files-land-before-the-run`).** `git commit --only` takes working-tree content, so a partially staged hunk in a landing-set path is committed in full and its staged/unstaged split is lost; how a pre-existing intent-to-add entry counts as "untracked" is unstated. *Recommendation:* refuse partially staged landing-set paths, or list them; record the pre-reset index state for marked paths.
- **BD-6 (suggestion, destructive operations, anchor `skill-body-figures-cross-spec`).** The in-place rewrite of `skill-body-progressive-disclosure.spec.md` is bounded, but unjustified in the text. *Recommendation:* add one sentence justifying it. (Same point as CON-2.)

## Termination Reviewer (termination-reviewer)

**Verdict:** PASS

No findings. `land-artifacts` is a single pass with no retry; its failure path resets the index, exits 1 and stops, and "re-run" is operator-triggered. `check-declared` is a single advisory pass, kept out of the plan review loop. The lifecycle-append validation iterates once over finite appended lines with stated size bounds and falls through to `governance-artifact` on any failure. The EV-5 replay iterates once over history with first-match bucketing. The trigger matched only on "re-run" and "lines".

---

## Summary

**Total findings:** 13 (0 blockers, 6 warnings, 7 suggestions)

| Severity | Findings |
|----------|----------|
| Warning | CON-1, CON-2, RI-1, BD-1, BD-2, BD-4 |
| Suggestion | CON-3, RI-2, WR-1, WR-2, BD-3, BD-5, BD-6 |

CON-3 and RI-2 are the same point (`target_revision` ≥ 2); CON-2 and BD-6 are the same point (in-place edit of the figures spec).

**Action required:** none before planning. Run `/adev:plan --spec .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md`. The six warnings carry forward into the plan's Review Notes, each assigned to the task that touches its section: CON-1 and BD-1, BD-4 to T23 (`land-artifacts`); RI-1 to T24 (`check-declared`); BD-2 to T22 (classifier); CON-2 to T25 (figures).
