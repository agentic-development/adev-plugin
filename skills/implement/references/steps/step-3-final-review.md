### Step 3: Final Review

**When it runs.** Step 3 runs after every task of a full plan run has completed and Step 2-post did not halt, whatever depth the tasks resolved and whichever Step 2-post parts ran (the selected integration gates, the whole-run quality-gate pass, both, or neither). A Step 2-post halt (an `error`-severity integration gate failure, or `QUALITY_GATES_FAILED`) stops the run before Step 3. Under `--task <N>` Step 3 does not run.

**What it reviews.** The diff `git diff <run_base>..HEAD`, where `run_base` is the HEAD that `adev implement check-flags` printed after `land-artifacts`, so the range holds exactly the run's commits. Under `--parallel` it is the same range on the orchestrator branch after the verified groups were merged back with `adev worktree merge`, merge commits included; a parallel run with a failed group exits non-zero before Step 2-post, so Step 3 does not run.

**Reviewer input.** The prompt carries:

- Cross-task consistency (shared types, naming conventions, import patterns).
- Integration between tasks (do components connect correctly?).
- Overall architecture coherence (does the whole thing match the charter's scope?).
- The spec's Acceptance Criteria and the plan's task list, with the instruction to check the diff against them by reading the code, not the task reports.
- The `task_ids` array from `adev implement lite-report --spec <spec> --json`: the tasks whose final-pass `review_depth_resolved` kept `depth: lite` (a task the tripwire escalated is not among them). Mark them as having had no per-task review, so the reviewer reads their changes in full.
- Each entry of that output's `undeclared` array, as `{ task_id, count, paths }`. When `count` exceeds the length of `paths`, say that `count - paths.length` more paths were not listed.

**Model and dispatch.** `Agent({description, prompt, model, run_in_background: false})` with `model` set to the `capable_model` from Step 1 item 10.

**Findings.** The reviewer returns Critical, Important and Minor findings in the synthesized reviewer's format. Every Critical or Important finding carries a `cq-<n>` id matching `^cq-[1-9][0-9]*$`, kept for the same finding across both passes.

**Bound.** At most 2 passes and 1 orchestrator fix between them, per Step 3 invocation. Spent passes are not carried forward: a resumed run (after a final-review halt every task is already complete, so implement goes straight to Step 2-post and Step 3) starts Step 3 with a fresh allowance. Each resume is operator-triggered, so the operator bounds the total.

**No Critical or Important finding.** Proceed to Step 4. Minor findings are listed in the completion report.

**Critical or Important findings after pass 1.** Fix them in your own context and stage the files you changed by explicit path. Then run the fix path guard:

```bash
adev implement guard-paths --spec <spec> --plan <plan> --run-base <run_base> --json -- <staged paths>
```

`adev implement guard-paths` refuses every path in the governance territory, bookkeeping included, plus sensitive, boundary, special-entry and malformed paths, and it checks the whole staged set, not only the paths you pass. When its `blocked` array is non-empty, or the verb exits non-zero, crashes, or prints stdout that does not parse as `{ blocked: [...] }`, the orchestrator unstages the fix with `git restore --staged -- <paths>`, commits nothing, leaves the working-tree edits in place, and stops with the final-review halt below, naming the blocked paths.

Otherwise commit the fix argv-only: write the message to a temporary file and run `git commit -F <tmpfile>`, never a shell string. The message holds the fixed subject `fix(<module>): address final-review findings (pass 1)`, where `<module>` is the spec's `charter:` value the guard has just validated; a body listing only the grammar-valid `cq-<n>` ids; and the run's `Spec: <spec-path>` trailer. Reviewer text never reaches the subject or the command line. Then re-run the constitution's quality gates once, fail-fast: a failure halts with `QUALITY_GATES_FAILED`, as the Step 2-post gate does. Then dispatch pass 2 over the full `run_base..HEAD` diff.

**Failed dispatch.** A dispatch that errors, returns nothing, or returns output that cannot be parsed into findings is not a clean pass; it counts as one pass. After a failed pass 1, dispatch pass 2 with no fix before it. A failed pass 2 halts. A failed pass never leads to Step 4. The dispatch is a synchronous `Agent` call and this text sets no timer: a call the harness ends (an error, an empty result, a timeout) is a failed dispatch. A call that never ends ends with the session; implement then writes no `step_completed`, and the next `/adev:implement` (or `/adev:build --resume`) re-enters Step 3 under the Bound rule. Nothing re-dispatches without a returned result, so no unattended loop arises.

**Final-review halt.** When Critical or Important findings remain after pass 2, when pass 2 failed, or when the guard blocked (or failed on) a fix:

- Write execution state `blocked`, its blockers naming `LOOP_BUDGET_EXHAUSTED` and phase `final-review`. Write no `step_completed`.
- This halt has no `plan_task` `blocked` terminal, so it is a whole-skill stop: emit the failure-path exit event, `adev report --type step --spec <spec> --step implement --status failed --verdict FAIL`.
- The halt message names `LOOP_BUDGET_EXHAUSTED`, phase `final-review`, and only the outstanding ids matching `^cq-[1-9][0-9]*$` (others as a count). It names blocked paths only when they are not malformed (rev-6 rule 2) and hold none of the characters rev-6's listing rule refuses.
- Under `/adev:build` the step result is `STEP_RESULT` `status: BLOCKED`. Commits already made are kept.
- Recovery: fix by hand, then `/adev:build --resume` (or re-run `/adev:implement`).

**Events.** No event type is added, and `review_round` stays per-task. The passes and verdict are recorded in the Step 4 report and in the fix commit.

**Leaf runs.** Out of scope: `build-leaf-mode.spec.md` is an unbuilt draft, and a future revision of it must define the final review for leaf runs.

If `governance/boundaries.yaml` exists, run final boundary compliance check: grep all changed files against boundary patterns, report violations. This check runs in every run.
