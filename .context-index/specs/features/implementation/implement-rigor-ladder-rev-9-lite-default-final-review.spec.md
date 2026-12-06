---
partial_schema: implement@1
charter: implementation
kind: skill
status: implemented
risk_level: medium
revision: 2
charter-revision: 1
amends: .context-index/specs/features/implementation/implement-rigor-ladder.spec.md
target-revision: 9
created: 2026-12-06
updated: 2026-12-06
source-manifest:
  sha: "1ad7f78"
  files:
    - .context-index/adrs/0020-implement-rigor-ladder.md
    - docs/build-phase.md
    - docs/cli-reference.md
    - docs/concepts.md
    - docs/configuration.md
    - docs/getting-started.md
    - docs/governance.md
    - docs/skill-reference.md
    - lib/cli/implement.mjs
    - lib/cli/init-prompt-implement-rigor.mjs
    - lib/implement/review-depth.mjs
    - skills/build/references/pipeline/step-4-implement.md
    - skills/implement/SKILL.md
    - skills/implement/references/failure-path-exit-event.md
    - skills/implement/references/lite-mode.md
    - skills/implement/references/steps/step-3-final-review.md
    - skills/implement/references/steps/step-4-completion.md
    - skills/init/references/behavior-by-project-state.md
    - skills/validate/SKILL.md
    - skills/validate/references/report-format.md
    - templates/risk-policies-template.yaml
    - templates/risk-tiers/prototype/risk-policies.yaml
    - tests/cli/implement-guard-paths.test.mjs
  computed-at: "2026-12-06T23:46:58.026Z"
adr: .context-index/adrs/0020-implement-rigor-ladder.md
relates-to:
  - .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
  - .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
  - .context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md
---

# Amendment: Skill Spec: Implement Rigor Ladder (lite / quick / full) (targeting rev 9)

> This spec **amends** `.context-index/specs/features/implementation/implement-rigor-ladder.spec.md` targeting revision 9.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.
>
> Revisions 6, 7 and 8 are the current tripwire behaviour; this amendment does not change the tripwire. "BEH-N" without a revision means the base spec's BEH-N.

## Amendment Rationale

The base spec made `quick` the shipped default and `lite` opt-in: `lite` is written to `risk-policies.yaml` only when an operator types it at `/adev:init` (BEH-12), and the shipped policy templates set `implement_mode: quick` at every level. That was right when the `lite` tripwire escalated on any undeclared file. Revisions 6–8 made the tripwire precise: ordinary undeclared files stay `lite` and are listed, governance edits escalate by content whether declared or not, and sensitive and boundary paths still floor. The EV-5 replay at revision 8 resolves 64.5% of tasks `lite` with the release target met, and the earlier review-yield study found the second per-task reviewer was the only one to send a task back in 3–6% of tasks.

This amendment makes `lite` the shipped default for `medium` and `low` on the `standard` and `prototype` presets, and pairs it with one guarantee: **every run ends with one review**. Today Step 3 skips the final reviewer when every task resolved `lite` (revision 7's own run had no reviewer at all), and the final reviewer is a single pass whose findings nothing acts on. With `lite` the default, the all-`lite` run becomes the common case, so the final review becomes the review: it always runs, it checks the run against the spec's acceptance criteria as well as cross-task quality, and its Critical and Important findings are fixed before the run completes.

## Behavioral Delta

### BEH-12 (delta): `/adev:init` defaults to `lite`

- **Preset defaults.** `PRESET_DEFAULTS` in `lib/cli/init-prompt-implement-rigor.mjs` becomes `prototype → lite`, `standard → lite`, `strict → full`.
- **Interactive choice.** Unchanged: the prompt still requires one of the three typed tokens, matched exactly, at most 3 attempts. The menu marks `lite` as the default instead of `quick`, and the lite warning (`printLiteWarning`) still prints whenever `lite` is chosen or written.
- **What is written.** Unchanged: `lite` or `quick` is written to `medium` and `low`; `full` to all three levels. `high` is never written `lite`; on `standard` and `prototype` it keeps `quick`.
- **Non-interactive runs** (no TTY and no `--mode`). The verb still never overwrites an existing `implement_mode`. Where none exists it writes the preset default: `lite` for each of `medium` and `low` that has no value, on `standard` and `prototype`, and `full` for every level without a value on `strict`. `high` is never written on `standard` or `prototype`; with no value it resolves `quick` through the resolver fallback. The lite warning prints only when the verb actually writes `lite` to at least one level, never when every level already had a value, and prints that `quick` and `full` are available through `--mode`. The rule that a non-interactive `quick` default writes nothing (because the resolver's fallback is already `quick`) no longer applies to `standard` and `prototype`, whose default is now `lite`.
- **Skill text.** `skills/init/references/behavior-by-project-state.md`'s implement-rigor step drops "Never supply `lite` on the operator's behalf: it is written only when the operator types it" and states the new default. A headless init (no operator) runs the verb without `--mode` and so writes `lite` for `medium` and `low` on `standard` and `prototype`. That write is the project default (DEC-4), not a record of operator consent: the policy file is committed configuration, visible in review like any other governance diff, and every run that uses it prints `lite authorized via policy`.

### Shipped policy templates

- `templates/risk-policies-template.yaml` (the `standard` preset) and `templates/risk-tiers/prototype/risk-policies.yaml` set `implement_mode: lite` for `medium` and `low`. `high` stays `quick`. `templates/risk-tiers/strict/risk-policies.yaml` is unchanged (`full` everywhere).
- The template header comment that describes `implement_mode` is rewritten to the current behaviour: `lite` is the default for `medium` and `low`; a `lite` task is re-checked after it runs by the tripwire (revisions 6–8: a sensitive or boundary path, a governance edit that is not bookkeeping whether declared or not, or a symlink or gitlink raises it to `quick`; other undeclared paths are listed, not escalated); every run ends with one final review (BEH-20); `lite` is never valid for `high`; absent → `quick`. It no longer says `lite` is "set only by an operator's choice", and no longer lists `*.spec.md` and `.context-index/` as never-exempt shapes.

### Resolver fallback (unchanged, stated for the avoidance of doubt)

When a project's `risk-policies.yaml` has no `implement_mode` for the spec's level, or no file exists, `resolveBaseline` in `lib/implement/review-depth.mjs` still gives `quick` (`default-quick`) and `lite` is not authorized. Existing projects are not switched to `lite` on upgrade: only `/adev:init` (new projects, or a re-run whose operator or preset writes it) puts `lite` in a project's policy, where it is visible and reviewable as any other governance diff (ADR 0020's "standing authorization" consequence).

### BEH-20: One review at the end of every run

- **BEH-20** — **When** `/adev:implement` has completed every task of a full plan run (not under `--task <N>`) and Step 2-post has completed without halting, **then** Step 3 dispatches the final reviewer, whatever depth the tasks resolved. This holds whichever Step 2-post parts ran: the selected integration gates, the whole-run quality-gate pass, both, or neither (no gate selected and no task resolved `lite`). A Step 2-post halt (an `error`-severity integration gate failure, or `QUALITY_GATES_FAILED`) stops the run before Step 3. The "When every task resolved `lite`" skip in `skills/implement/references/steps/step-3-final-review.md` is removed.
  - **Bound.** At most 2 final-review passes run, with at most 1 orchestrator fix between them, per Step 3 invocation. Spent passes are not carried forward: a resumed run (after a final-review halt every task is complete, so implement goes straight to Step 2-post and Step 3) starts with a fresh allowance, and each resume is operator-triggered. The final-review dispatch is a synchronous `Agent` call and skill text sets no timer: a call the harness ends (an error, an empty result, a timeout) is a failed dispatch, and a call that never ends ends with the session, so implement writes no `step_completed` and the next invocation re-enters Step 3 under this rule. No other clause of BEH-20 restates this.
  - **What it reviews.** The diff `run_base..HEAD`. `run_base` is the HEAD that `adev implement check-flags` captured after `land-artifacts`, so the range holds exactly the run's commits.
    - Under `--parallel`, the diff is the same range on the orchestrator branch, after the verified groups have been merged back with `adev worktree merge`. Merge commits are included; the reviewer reads the merged result, not the per-group branches. A parallel run with a failed group exits non-zero before Step 2-post, so Step 3 does not run.
    - The prompt keeps today's cross-task consistency, integration and architecture checks, and adds:
      - the spec's Acceptance Criteria and the plan's task list, with the instruction to check the diff against them by reading the code, not the task reports;
      - the `task_ids` array from `adev implement lite-report --spec <spec> --json`: the tasks whose final-pass `review_depth_resolved` kept `depth: lite` (a task the tripwire escalated is not among them), marked as having had no per-task review, so the reviewer reads their changes in full;
      - each entry of that output's `undeclared` array, as `{ task_id, count, paths }`. When `count` exceeds `paths.length`, the prompt says that `count - paths.length` more paths were not listed.
  - **Findings.** The reviewer returns Critical, Important and Minor findings in the synthesized reviewer's format. Every Critical or Important finding carries a `cq-<n>` id, where `<n>` is a positive decimal integer (`^cq-[1-9][0-9]*$`), kept for the same finding across both passes.
    - **No Critical or Important finding:** the run proceeds to Step 4. Minor findings are listed in the completion report.
    - **Critical or Important findings after pass 1:** the orchestrator fixes them in its own context, then:
      - checks the fix with the path guard below;
      - commits it argv-only with `git commit -F <tmpfile>`, never through a shell string, with the fixed subject `fix(<module>): address final-review findings (pass 1)`, where `<module>` is the spec's `charter:` slug that the guard has validated, and the run's `Spec:` trailer. Reviewer text never reaches the subject or the command line; the commit body lists only the finding ids that match the grammar;
      - re-runs the constitution's quality gates once, fail-fast. A failure halts as BEH-9 does, with `QUALITY_GATES_FAILED`;
      - dispatches pass 2 over the full `run_base..HEAD` diff.
    - **Fix path guard.** The fix must not touch a path the lite tripwire escalates on. Before committing, the orchestrator runs `adev implement guard-paths --spec <spec> --plan <plan> --run-base <run_base> --json -- <staged paths>` (new; Output Contract). The verb reuses the tripwire's own predicates: the effective sensitive-path set (`effectiveSensitivePaths` over the configured `sensitive-paths.yaml`, read at `run_base`), the boundary check from `boundaries.yaml` at `run_base` (the `sensitivePaths` and `boundaryCheck` that `loadGovernanceAtRunBase` in `lib/implement/run-base.mjs` builds), and `isDeclaredGovernancePath` from `lib/implement/review-depth.mjs`. It checks the union of its operands and the index's staged set (read argv-only with `git diff --cached --raw -z --no-renames`), so a staged path the caller omitted is still checked. It prints `{ blocked: [{ path, leg }] }` with `leg` one of `malformed` (a path `isMalformedPath` rejects, which gets no other leg), `special-entry` (a staged symlink or gitlink), `sensitive-path`, `boundary` or `governance`, and exits 0 whatever it finds. The `governance` leg is the whole territory `isDeclaredGovernancePath` selects, bookkeeping included: it over-blocks relative to the tripwire on purpose, because an unreviewed fix must never touch governance; `governance` and `malformed` are guard-only legs. Before reading any governance it validates its inputs and exits 1 with `INVALID_GUARD_INPUT` when `--spec` or `--plan` resolves outside the project root or is malformed, `--spec` does not end in `.spec.md`, or the spec's `charter:` does not match `^[a-z0-9][a-z0-9-]*$`; an invalid `--run-base` exits 1 with `INVALID_COMMIT_ID`, and a missing flag exits 1 with the usage line. When `blocked` is non-empty, or the guard exits non-zero, crashes, or prints output that does not parse as `{ blocked: [...] }`, the orchestrator unstages the fix, commits nothing, and halts with the final-review halt, naming the blocked paths.
    - **Failed dispatch.** A final-review dispatch that errors, returns nothing, or returns output that cannot be parsed into findings is not a clean pass. It counts as one pass. If it was pass 1, pass 2 is dispatched with no fix before it. If pass 2 fails the same way, the run halts with the final-review halt. A failed pass never leads to Step 4.
    - **Final-review halt.** The run halts as BEH-15 does for a per-task loop when Critical or Important findings remain after pass 2, when pass 2 failed as described under Failed dispatch, or when the fix path guard blocked a fix.
      - Execution state is written `blocked`, and no `step_completed` is written for implement. Because this halt has no `plan_task` `blocked` terminal, it is a whole-skill stop: implement emits its failure-path exit event (`adev report --type step --step implement --status failed --verdict FAIL`), and `skills/implement/references/failure-path-exit-event.md` gains a Step 3 row for it.
      - The halt message names `LOOP_BUDGET_EXHAUSTED` and the phase `final-review`. It names only the outstanding finding ids that match `^cq-[1-9][0-9]*$`; findings without a valid id are reported only as a count. Blocked paths from the guard are named only when they pass rev-6 rule 2 (not malformed) and contain none of the characters rev-6's listing rule refuses.
      - Under `/adev:build` this is `STEP_RESULT` `status: BLOCKED`. Commits already made are kept.
  - **Model and dispatch.** The final reviewer uses the `capable` tier (`capable_model` from Step 1 item 10) and `run_in_background: false`, as today.
  - **Events.** No event type is added. `review_round`'s stage enum (`spec-compliance`, `code-quality`, `synthesized`, in `lib/lifecycle-state.mjs`) is per-task and stays closed. The final review's passes and verdict are recorded in the Step 4 completion report and in the fix commit.
  - **`--task <N>` runs** keep today's behaviour: Step 3 does not run.
  - **Leaf runs are out of scope.** BEH-20 applies to `/adev:implement` as it exists. `build-leaf-mode.spec.md` (`--no-dispatch`, leaf agents) is an unbuilt draft that is blocked in review; a future revision of that spec must define the final review for leaf runs.
- **Completion report.** Step 4's report states the final review's passes, its verdict, whether a fix commit was made, and any Minor findings.
- **Validate.** `/adev:validate`'s lite advisory row ("Implemented without per-task review") is unchanged. Its text adds that the run's final review covered those tasks.

### Output Contract (delta)

- `lib/cli/init-prompt-implement-rigor.mjs`: `PRESET_DEFAULTS`, the menu's "(default)" marker, the non-interactive message, and the header comment at lines 26-27 ("`lite` is therefore only ever written by a typed choice or an explicit `--mode lite`"). The branch that writes nothing for a non-interactive `quick` default (`text === null && chosen === "quick"`) can no longer be reached from a preset default and is removed with its message. `printLiteWarning` prints only when `lite` is actually written, and its text names the final review (BEH-20) beside `/adev:validate`.
- `adev implement guard-paths --spec <spec-path> --plan <plan-path> --run-base <sha> [--json] -- <path>...`: new, BEH-20's fix path guard. Implemented in `lib/cli/implement.mjs`, listed in its usage string and in `docs/cli-reference.md`. Without `--json` it prints one `<leg>\t<path>` line per blocked path.
- `skills/implement/references/failure-path-exit-event.md`: a Step 3 row for the final-review halt.
- `templates/risk-policies-template.yaml`, `templates/risk-tiers/prototype/risk-policies.yaml`: values and header comment as above. `templates/risk-tiers/strict/risk-policies.yaml` is not changed.
- `skills/implement/references/steps/step-3-final-review.md`: BEH-20. Line 9 ("a single pass with no review loop") becomes the 2-pass fix loop. The line-11 paragraph "When every task resolved `lite`" is removed, along with its instruction to say in the Step 4 report that the final review was skipped. Line 13's clause "including one where the final reviewer was skipped" is removed too.
- `skills/implement/references/steps/step-4-completion.md`: the "Report to the user" block gains a `Final review:` line that gives the passes, the verdict and any Minor findings. This file never had a "skipped" line, so nothing is removed from it.
- `skills/implement/references/lite-mode.md` §6 "End of run" (line 81): "for when Step 3's final reviewer runs" changes to say that Step 3's final reviewer always runs on a full-plan run, and the line still points to `step-3-final-review.md` for what it reviews. §5 and `skills/implement/references/integration-gate.md` have no text that skips Step 3, so neither changes.
- `skills/build/references/pipeline/step-4-implement.md`: the `STEP_RESULT` `BLOCKED` branch (line 22) assumes the halt is a task's review loop with a `plan_task` `blocked` terminal. It gains the final-review halt: phase `final-review`, no task id and no `plan_task` `blocked` event, with `--error` carrying the loop code, the phase and the outstanding finding ids. Resume re-enters implement as for a task halt.
- `skills/init/references/behavior-by-project-state.md`: the implement-rigor step. Line 763 is the menu's `(default)` marker. Line 769 is "Never supply `lite` on the operator's behalf: it is written only when the operator types it". Line 771 has "the preset's non-`lite` default" and "a non-interactive `quick` default writes nothing".
- `skills/implement/SKILL.md`: the frontmatter `description` (line 3) and the intro (line 8), which both say "one synthesized reviewer by default".
- `skills/validate/references/report-format.md`: the advisory row (line 27) and its note (line 31). The row text quoted at `skills/validate/SKILL.md:212` changes to match. The added text says that the run's final review covered those tasks.
- **Docs sweep.** The sweep changes `docs/build-phase.md` (75), `docs/concepts.md` (93), `docs/getting-started.md` (156), `docs/governance.md` (220, 221), `docs/skill-reference.md` (23, 70, 327), `docs/cli-reference.md` (177, 179, in the `init prompt implement-rigor` entry) and `docs/configuration.md` (610, the medium and low lines 616-617 of the standard-preset example, and 620).
- **Default-statement test (the contract).** The test reads every `.md` under `docs/` and `skills/` line by line. `providers/` is outside both trees. After the sweep, no line may match any of these patterns:
  - D1, `quick` labelled as the default: `` /`quick`\**\s+\((the )?default\)/ ``. It catches `` `quick` (default) ``, `` `quick` (the default) `` and `` **`quick`** (the default) ``.
  - D2, quick as the default per-task review: `` /`quick` by default|one synthesized reviewer by default|quick +one synthesized reviewer per task \(default\)/ ``.
  - D3, quick as a preset's shipped value: `` /implement_mode: quick` at every level|\/`implement_mode: quick`|presets start every level at `quick`|^\s*(medium|low): +\{ implement_mode: quick \}|`quick` default writes nothing/ ``.
  - D4, lite written only by an operator: `` /written only (by|when) (an |the )?operator|set only by an operator|never chooses `lite`|on the operator.s behalf|non-`lite` default/ ``.
  - Checked against the tree at revision 2, the four patterns match exactly these 19 lines (21 pattern matches; one line can match two patterns) and nothing else: `docs/build-phase.md:75`; `docs/concepts.md:93`; `docs/getting-started.md:156`; `docs/governance.md:220`, `221`; `docs/skill-reference.md:23`, `70`, `327`; `docs/cli-reference.md:177`, `179`; `docs/configuration.md:610`, `616`, `617`, `620`; `skills/implement/SKILL.md:3`, `8`; `skills/init/references/behavior-by-project-state.md:763`, `769`, `771`.
  - Negative control. The test also asserts that no pattern matches these statements, which must stay:
    - the resolver fallback: `` `default-quick` (no policy value) ``, "otherwise it is `quick`", "When the field (or the file) is absent, the baseline resolves to `quick`" and "absent → quick";
    - the review-specs and validate `--tier` defaults "`full` (default)" (`docs/skill-reference.md:217`, `441`, `skills/validate/SKILL.md:35`, `skills/review-specs/SKILL.md:38`);
    - `` high:   { implement_mode: quick } `` (`high` stays `quick`);
    - "The default for a task with no floor leg and no `lite` grant" (`skills/implement/graduated-review-depth.md:248`);
    - "requires a typed choice" (`docs/cli-reference.md:174`, the interactive prompt).
- Provider mirrors are regenerated with `node scripts/sync-provider-skills.mjs`.
- `.context-index/governance/risk-policies.yaml` in this repository already sets `lite` for `medium` and `low` and is not changed.
- **Governance.** ADR 0020 gains a revision-9 section under Consequences: the default change and its evidence, the unchanged resolver fallback and why, and BEH-20. A `> **Revision 9**` note joins the Revision 4-8 notes at the head of Decision. That note marks the following text as amended by revision 9 and states each replacement; the lines themselves are not rewritten:
  - the title, "A Three-Level Implement Rigor Ladder With `quick` as the Default";
  - item 2's "It becomes the **default**";
  - item 3's "chosen during `/adev:init` for any preset by a typed choice or `--mode lite`; a non-interactive init never writes `lite`" (line 48);
  - the "standing authorization" consequence's "the file is operator-authored configuration" (line 84). A `lite` policy is now usually written by `/adev:init`'s default rather than by a typed choice, and its mitigations list gains "every run ends with one final review".
- **Cross-charter edits.** This spec belongs to the `implementation` charter. `lib/cli/init-prompt-implement-rigor.mjs` was created by this charter's base spec (BEH-12), so editing it stays in charter. The `BLOCKED` branch of `skills/build/references/pipeline/step-4-implement.md` carries the base spec's BEH-15 halt contract, so extending it to the final-review halt also stays in charter. The following files belong to other charters and are edited here as cross-charter text and value changes only; none of those charters is edited:
  - `skills/init/**` and the risk-tier policy templates (`templates/risk-policies-template.yaml`, `templates/risk-tiers/**`) belong to the `setup` charter;
  - `skills/validate/**` belongs to the `validation` charter;
  - `docs/` belongs to the `user-docs` charter.

### Superseded clauses

- Base BEH-12's non-interactive default ("the preset's non-`lite` default … `lite` is therefore written only by a typed choice or an explicit `--mode lite`") and its menu default: replaced as above.
- Base spec's statement that `quick` is the "new default" (Depth Ladder table) and ADR 0020's decision text naming `quick` the default: for projects initialised under this revision, `lite` is the default for `medium` and `low`; `quick` remains the resolver fallback.
- `skills/implement/references/steps/step-3-final-review.md`'s all-`lite` skip, which BEH-9/BEH-10's design relied on ("`/adev:validate` covers those tasks' diff"): the final review now runs; validate's coverage stands in addition.
- The final reviewer's "single pass with no review loop": now at most 2 passes with a fix between them.
- BEH-13 stands unchanged: no skill text adds `--lite` or `--tier lite` on its own judgment. A `lite` value in `risk-policies.yaml` written by `/adev:init`'s default is policy, which BEH-13 already treats as operator input.

The rev-6, rev-7 and rev-8 specs and the base spec are immutable and are not edited in place.

### Evaluation (delta)

- **Tests (new or changed assertions).**
  - `tests/cli/init-prompt-implement-rigor.test.mjs` (the init verb's tests):
    - In non-interactive runs, `standard` and `prototype` with no existing value write `lite` to `medium` and `low`. `high` is left unwritten: it stays absent and resolves `quick` through the resolver fallback (`default-quick`), unless the file already sets it. `strict` writes `full` to all three. An existing value is never overwritten.
    - With no `risk-policies.yaml`, `standard` and `prototype` create the file holding only `medium` and `low`.
    - Required behaviour: a non-interactive run prints the lite warning only when it actually writes `lite` to at least one level. When every eligible level already has a value, it prints `Kept:` and no `[lite warning]`. Today `printLiteWarning` fires whenever the chosen value is `lite`, even when nothing is written, so the verb changes too.
    - In the interactive menu, the `lite` line carries `(default)` and the `quick` line does not. Blank input is still refused and re-prompted (the existing tests at lines 158 and 170 stand).
  - `tests/risk-tiers/implement-mode-presets.test.mjs` is the template test; this amendment changes it rather than adding a new file:
    - `standard` and `prototype` are `{ high: quick, medium: lite, low: lite }`.
    - `strict` is `full` everywhere.
    - `lite` appears only as `implement_mode` for `medium` and `low`. It never appears for `high`, in `review_mode` or `validate_mode`, or in `strict`.
    - The header comment of `templates/risk-policies-template.yaml` no longer contains "set only by an operator's choice", and no longer lists `*.spec.md` or `.context-index/` as never-exempt. The assertion matches across comment line breaks (the comment block is flattened before matching), with a positive control so it cannot pass vacuously.
    - The existing tests that every preset declares `implement_mode` at every level (line 71) and parses with `parseRigorPolicies` (line 82) are unchanged.
  - BEH-20 skill text, in `tests/skills/implement-rigor-ladder.test.mjs`. `step-3-final-review.md`:
    - has no all-`lite` skip and no "single pass with no review loop";
    - names the acceptance criteria, the `lite-report` task list and the undeclared paths as reviewer input;
    - states the 2-pass cap, the fix commit with the `Spec:` trailer, the once-only fail-fast quality-gate re-run (`QUALITY_GATES_FAILED`), and the `LOOP_BUDGET_EXHAUSTED` / `final-review` halt with execution state `blocked` and `STEP_RESULT` `status: BLOCKED`.
    - In addition, `step-4-completion.md` no longer mentions a skipped final review.
  - New `tests/cli/implement-guard-paths.test.mjs` runs the verb against a temporary repository: a path under `.githooks/`, a path `boundaries.yaml` matches, and a `.context-index/adrs/` path are each reported with their `leg`; `lib/x.mjs` and `tests/fixtures/.context-index/x.md` are not; sensitive and boundary rules are read at `--run-base`, so a `sensitive-paths.yaml` edited after it does not change the result; a missing `--spec`, `--plan` or `--run-base` exits 1 with the usage line.
  - Final-review halt, tested as skill text only:
    - No code in `lib/` or `cli/` knows `LOOP_BUDGET_EXHAUSTED`. BEH-15's per-task halt is skill-driven too: `npm test` checks it only as skill text (`tests/skills/implement-rigor-ladder.test.mjs:359` and `:370`, `tests/skills/build-step4-blocked-halt.test.mjs`). It is checked mechanically only by the live non-convergence eval `tests/evals/implement-rigor-ladder/run-nonconvergent.mjs`, which is not part of `npm test`.
    - The final-review halt therefore gets matching skill-text assertions. `tests/skills/build-step4-blocked-halt.test.mjs`, across the three mirror roots it already reads, asserts that the `STEP_RESULT` `BLOCKED` branch of `build/references/pipeline/step-4-implement.md` also covers phase `final-review`: no task id and no `plan_task` `blocked` event, with `--error` carrying the phase and the outstanding finding ids.
    - The live eval is not extended. A final review that fails to converge is not reliably inducible with the current fixture, so this halt has no mechanical test.
  - Default-statement sweep, in `tests/docs/implement-rigor-ladder-docs.test.mjs`: no file under `docs/` or `skills/` matches any of the stale-default patterns stated in the Output Contract (delta), and `behavior-by-project-state.md` no longer contains "Never supply `lite` on the operator's behalf".
  - End to end from the scaffolded policy, in `tests/cli/implement-resolve-depth.test.mjs` under `describe("adev implement resolve-depth: the rigor ladder")`:
    - Setup: `makeFixture(t, { declared: "lib/a.mjs", policies: <text of templates/risk-policies-template.yaml> })`. The fixture spec is `risk_level: low`.
    - `runVerb("check-flags", dir, "--spec", SPEC)` gives `lite_authorized: true` and `lite_source: "policy"`.
    - A provisional `resolve-depth --run-base <head>` gives `depth: lite`, `source: lite-grant` and `lite_source: policy`.
- **Existing tests that pin the old behaviour, each updated to the new value:**
  - `tests/cli/init-prompt-implement-rigor.test.mjs`:
    - `:261`: the test title (`standard→quick, prototype→quick`).
    - `:274`–`:276`: the `standard`, `prototype` and no-`risk_tier` expectations become `medium: lite, low: lite`. `high` stays `undefined`.
    - `:269`, `:285`, `:301`: the `lite is available through --mode lite` hint becomes the new message naming `quick` and `full` through `--mode`.
    - `:296`–`:302`: "not created for a quick default" becomes a test that the prototype `lite` default creates the file holding `medium` and `low` only.
    - `:314`–`:323`: "per level: missing low filled" expects `Wrote: implement_mode: lite (low)` and the lite warning.
  - `tests/risk-tiers/implement-mode-presets.test.mjs:30`–`:36` (standard is quick at every level), `:43`–`:49` (prototype is quick at every level) and `:60`–`:69` ("no preset ships lite"): replaced by the template assertions above.
  - `tests/skills/implement-rigor-ladder.test.mjs:543`–`:546` ("Step 3 skipped only when every task resolved lite"): replaced by the BEH-20 assertions above.
  - `tests/skills/init-implement-rigor-step.test.mjs:69` ("Never supply `lite` on the operator's behalf"): inverted to `doesNotMatch`. The section asserts the new default instead. The check at `:68` that the agent never adds `--mode lite` itself stays.
  - `tests/docs/implement-rigor-ladder-docs.test.mjs:197` (governance.md's `standard` row, "`implement_mode: quick` at every level"): now matches `lite` for `medium` and `low` and `quick` for `high`.
- **Existing tests that stay unchanged.** No other existing test changes. These still pass as written:
  - `tests/skills/rigor-ladder-forwarding.test.mjs:119`–`:136` and `tests/docs/implement-rigor-ladder-docs.test.mjs:55`. Their regexes are unanchored, so they pass as long as validate's added final-review clause follows the pinned "implemented without per-task review" text.
  - `tests/skills/implement-rigor-ladder.test.mjs:552`: its verbatim do-not-double-emit paragraph stays.
  - `tests/skills/build-step4-blocked-halt.test.mjs:28`–`:34`: they read the task-halt `BLOCKED` bullet, which stays first with its wording. Its "no implement `step_failed` exists or is emitted" applies to task halts only; the final-review halt is a separate bullet.
  - `tests/cli/implement-resolve-depth.test.mjs:95`–`:112`: the `default-quick` fallback.
  - Every policy fixture that writes `implement_mode: quick` explicitly. None reads a template.
- **EV-5** is unchanged: it replays with `lite` authorized and does not read templates.
- **EV-1** (release replay) is not re-run by this amendment; its arms name their flags explicitly.

### Failure Modes (rows added)

| Condition | Behavior | Recovery |
|---|---|---|
| Headless `/adev:init` on a `standard` project with no policy file | Writes `lite` for `medium` and `low`; `high` stays unwritten and resolves `quick`; prints the lite warning | Edit `risk-policies.yaml` or re-run init with `--mode quick` |
| Existing project upgrades with no `implement_mode` | Resolves `quick` as before | Set `lite` deliberately, or re-run `/adev:init` |
| All tasks resolve `lite` | Step 3's final reviewer runs | None |
| Final review finds a Critical or Important issue | Orchestrator fixes, commits, re-gates, re-reviews (at most 2 passes) | None if the second pass is clean |
| Final review still has Critical or Important findings after 2 passes | Halt `LOOP_BUDGET_EXHAUSTED`, phase `final-review`; build `STEP_RESULT` `BLOCKED` | Fix by hand, then `/adev:build --resume` |
| The fix breaks a quality gate | Halt `QUALITY_GATES_FAILED` | Fix, then resume |

### Out of Scope

- Changing the resolver fallback for projects with no `implement_mode`.
- Allowing `lite` for `high`, or changing `risk_level` (tracked in `adev-plugin-risk-level-to-high-flag-7a9l`).
- Changing the tripwire, the lite grant's conditions (routing entry, floor legs, `--parallel`), or per-task review at `quick` and `full`.
- Migrating existing projects' `risk-policies.yaml`.
- `build-leaf-mode.spec.md` (an unbuilt, review-blocked draft) and its `--no-dispatch` / leaf-agent runs. BEH-20 applies to `/adev:implement` as it exists; a future revision of build-leaf-mode must define what the final review does for leaf runs.

### Actionable Task Map (rows added)

| Task | Description | Complexity |
|---|---|---|
| T31 | `init-prompt-implement-rigor.mjs` defaults, menu, messages, removed `quick` no-write branch, lite-warning condition and text; its tests; `behavior-by-project-state.md` and its skill-text test | small |
| T32 | Policy templates' values and header comment; `implement-mode-presets.test.mjs`; the end-to-end `resolve-depth` test from the scaffolded policy | small |
| T33 | `adev implement guard-paths` in `lib/cli/implement.mjs` and its CLI test | small |
| T34 | BEH-20 in `step-3-final-review.md`, `lite-mode.md` §6, `step-4-completion.md`, `failure-path-exit-event.md`, `skills/build/references/pipeline/step-4-implement.md`'s `BLOCKED` branch, validate's advisory row; the BEH-20 and build-halt skill-text tests | medium |
| T35 | Docs sweep (including `skills/implement/SKILL.md` description and intro), the D1–D4 default-statement test with its negative controls, `cli-reference.md` entry for `guard-paths`; ADR 0020 revision-9 section and amended-text note; provider mirrors | small |

## Decisions of Record

- **DEC-1** — Change the resolver fallback too, so every project defaults to `lite`? → **No.** It would switch existing projects to unreviewed per-task execution on upgrade without any visible config change. The default lives in what `/adev:init` writes, where it is a reviewable diff.
- **DEC-2** — Should the final review be one pass that only reports, or act on its findings? → **Act, with a 2-pass cap.** When it is the only review a run gets, a review whose findings nothing fixes is not a review. Two passes bound the cost; a halt on non-convergence matches BEH-15.
- **DEC-4** — May a headless `/adev:init` write `lite` with no operator present? → **Yes.** The operator decided `lite` is the default. A default is what a run without an operator gets; requiring a typed choice for it would leave headless projects on `quick` and make `lite` a default in name only. The mitigations are those ADR 0020 already relies on for a committed policy: the file is a reviewable diff, every run prints `lite authorized via policy`, `--tier quick|full` opts a run out, `high` is never `lite`, and BEH-20's final review now runs on every run.
- **DEC-3** — Run the final review also under `--task <N>`? → **No.** A single-task run is not the whole run; Step 3 never ran for it and the next full run's final review covers it.
<!-- adev:decision DEC-5 blockers=consistency-analyzer:contract:918e1d98 -->
- **DEC-5** — Under `/adev:implement --no-dispatch` or a leaf agent, what does BEH-20's mandatory final review do when the `Agent` call is unavailable? → **Out of scope: build-leaf-mode is an unbuilt draft**. The operator chose to leave build-leaf-mode aside. Rev 9 does not define leaf or --no-dispatch behaviour; BEH-20 applies to /adev:implement as it exists. State this in Out of Scope, and say that a future build-leaf-mode revision must define the final review for leaf runs.

## Acceptance Criteria

- [ ] **Init defaults.** Non-interactive `adev init prompt implement-rigor --preset standard` and `--preset prototype` on a project with no `implement_mode` write `lite` to `medium` and `low` and print the lite warning; `high` is left unwritten. With every level already set, nothing is written and no lite warning prints. `--preset strict` writes `full` to all three. An existing value is not overwritten. The interactive menu marks `lite` as default, accepts only `lite`, `quick` or `full`, and still exits `INVALID_IMPLEMENT_RIGOR` after 3 invalid answers.
- [ ] **Templates.** `standard` and `prototype` templates set `lite` for `medium` and `low` and `quick` for `high`; `strict` is `full` everywhere; all parse with `parseRigorPolicies`; the header comment no longer says `lite` is set only by an operator's choice.
- [ ] **Fallback unchanged.** `resolve-depth` with no `implement_mode` for the spec's level resolves `quick` with source `default-quick` and `lite_source: null` (existing tests pass unchanged).
- [ ] **Final review always runs.** `step-3-final-review.md` has no all-`lite` skip; it names the acceptance criteria and the `task_ids` and `undeclared` entries of `lite-report` as reviewer input; states the 2-pass cap, the fixed-subject fix commit, the `guard-paths` check, failed-dispatch handling, the quality-gate re-run, and the `LOOP_BUDGET_EXHAUSTED` / `final-review` halt.
- [ ] **Guard verb.** `adev implement guard-paths` reports sensitive, boundary and `.context-index/` paths with their `leg`, reads its rules at `--run-base`, and exits 0 whatever it finds.
- [ ] **No stale default statements.** No line under `docs/` or `skills/` matches D1–D4 in the Output Contract, and none of the negative-control statements does; `behavior-by-project-state.md` no longer contains "Never supply `lite` on the operator's behalf"; the step-4 completion text no longer mentions a skipped final review.
- [ ] **ADR.** ADR 0020 has a revision-9 section covering the default, the unchanged fallback, and BEH-20.
- [ ] **Mirrors and suite.** Provider mirrors match the regenerated output; `npm test` passes.
