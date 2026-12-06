---
partial_schema: implement@1
charter: implementation
kind: skill
status: implemented
risk_level: medium
revision: 3
charter-revision: 1
amends: .context-index/specs/features/implementation/implement-rigor-ladder.spec.md
target-revision: 7
created: 2026-12-06
updated: 2026-12-06
source-manifest:
  sha: "867bce6"
  files:
    - .context-index/adrs/0020-implement-rigor-ladder.md
    - .context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md
    - cli/index.mjs
    - docs/cli-reference.md
    - docs/concepts.md
    - docs/skill-reference.md
    - lib/cli/implement.mjs
    - lib/cli/plan.mjs
    - lib/implement/review-depth.mjs
    - skills/implement/SKILL.md
    - skills/implement/references/lite-mode.md
    - skills/implement/references/steps/step-2-per-task-loop.md
    - skills/plan/references/plan-reviewer-prompt.md
    - skills/plan/references/steps/step-5-write-the-plan.md
    - tests/cli/implement-land-artifacts.test.mjs
    - tests/cli/plan-check-declared.test.mjs
    - tests/evals/implement-rigor-ladder/replay-distribution.mjs
    - tests/evals/implement-rigor-ladder/results/distribution.json
    - tests/skills/tripwire-noise-skill-text.test.mjs
  computed-at: "2026-12-06T17:53:59.858Z"
adr: .context-index/adrs/0020-implement-rigor-ladder.md
relates-to:
  - .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
  - .context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md
---

# Amendment: Skill Spec: Implement Rigor Ladder (lite / quick / full) (targeting rev 7)

> This spec **amends** `.context-index/specs/features/implementation/implement-rigor-ladder.spec.md` targeting revision 7.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.
>
> Revision 6 (`implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md`) is the current behaviour this amendment changes. Where this text says "rev-6 rule N", it means rule N of rev-6's "Behavioral Delta: BEH-7".

## Amendment Rationale

Revision 6 made the lite tripwire content-aware. Its EV-5 replay still shows 33 tasks escalating from `lite` to `quick` (38 tasks touch an undeclared governance file or special entry; 5 of them were already `quick` through `sensitive-path`). Reading the commit behind each of the 38:

| Source | Tasks | Should a reviewer see it? |
|---|---|---|
| **A test compels a spec edit.** `tests/skills/spec-figures-current.test.mjs` requires `skill-body-progressive-disclosure.spec.md` to state the current byte total of every `SKILL.md`, so any task that changes a `SKILL.md` must also change a number in that spec's body. Rev-6's own Task 6 tripped on it. | 12 | No: a figure moves from 393,605 to 393,599 |
| **A task lands its own spec's lifecycle files.** The spec, `.review.md`, `.routing.json` or lifecycle log were never committed before the run, so a task adds them. | 6 | No |
| **The implemented spec's body is edited** to match the code, as CLAUDE.md requires. | 3 | Yes: the contract the task is checked against changed |
| **Notes or renames in other specs and charters.** | 6 | Sometimes |
| **The CLI appends events to another spec's lifecycle log** (`spec_amended`, `code_drift_detected`). | 2 | No: the CLI writes them, and neither satisfies a gate |
| **The implemented spec's charter**: three `Status` cells go from `—` to `implementing`. Rev-6 allows only `specified`…`implementing` as the old value. | 1 | No |
| **Governance configuration**: `manifest.yaml`, `gates.yaml`, `boundaries.yaml`, `risk-policies.yaml`, ADRs. | 5 | Yes |
| **Gitlinks added** (the migration eval projects). | 3 | Yes |

So about 21 escalations are noise from four mechanical sources, and the rest are edits a reviewer should see. Those remaining edits share one property: the plan knew about them and did not declare them. A declared file never trips the tripwire; its depth is settled at the provisional pass, before the task runs, rather than as a surprise at the end.

This amendment therefore:
1. stops the figures test from compelling spec edits: the spec states bounds and a dated measurement, and the test checks the bounds;
2. lands the spec's lifecycle files in a commit before `run_base`, so no task adds them;
3. treats two CLI-written, scrutiny-only lifecycle events appended to any spec's log as bookkeeping;
4. accepts `—` as the old value of a forward charter `Status` change;
5. gives `/adev:plan` a check that lists governance and sensitive paths a task's body names but its `**Files:**` block does not declare, so the planner declares them.

It does not make the tripwire quieter on governance configuration, gitlinks or the implemented spec's body. Those are what it exists for. The target is no *surprise* escalations, reached by declaring those edits, not by exempting them.

The replay measures history, and history keeps its figures-spec edits and its undeclared files. Only items 3 and 4 change the replayed count. Items 1, 2 and 5 act on future runs; the replay reports how many historical trips each source accounts for, so the ADR can state what each fix removes.

## Behavioral Delta

### Behavioral Delta: BEH-7

These changes apply to rev-6 rule 3 (context-index paths). Every other part of rev-6's BEH-7 stands, including the fail-closed reads and the listing rule.

- **Lifecycle-log appends → no leg, not listed.** A new case is checked first within rev-6 rule 3, before the bookkeeping-only case. It applies when all of the following hold:
  - the path is `<context-index>/lifecycle-state/<name>.jsonl`, directly under `lifecycle-state/`, with `<name>` matching `^[a-z0-9][a-z0-9._-]*$`;
  - the record's status is `A` or `M`;
  - the base content is empty for `A`, or `git show --end-of-options <base-sha>:<path>` for `M`; the new content is `git cat-file blob <dst_sha>`; both reads follow rev-6's sha validation and argv rules;
  - the base content is a byte prefix of the new content, and is empty or ends with `\n`;
  - the appended bytes are one or more lines, each ending in `\n`, and each line parses as a JSON object that passes the payload check below.

  **Payload check.** Each appended object has only the keys listed for its `event`, every listed key present, plus optionally `diagnostic_warnings`, an array of at most 20 strings that the appender adds when a diagnostic fires; each value is of the stated type. A string value contains no C0 or C1 control character or DEL, and is at most 512 bytes of UTF-8.

  | `event` | Keys and types | Further conditions |
  |---|---|---|
  | `spec_amended` | `event`, `amendment_slug` (string), `amendment_path` (string), `target_revision` (integer ≥ 1), `ts` (string) | `amendment_slug` matches `^[a-z0-9][a-z0-9._-]*$`; `amendment_path` passes rev-6 rule 2, ends in `.spec.md`, and its file name without `.spec.md` equals `amendment_slug` |
  | `code_drift_detected` | `event`, `drift_source` (string), `drift_at` (string), `ts` (string) | `drift_source` passes rev-6 rule 2 |

  These are the shapes `reportSpecAmended` in `lib/lifecycle-state.mjs` and `stampDrift` in `lib/spec-drift.mjs` write, and the key sets every such event in this repository's logs carries. Any failed read, invalid sha, non-prefix base, unterminated or unparseable line, failed payload check, or other `event` value makes the case not hold, and the record continues through rev-6 rule 3 unchanged. That means `governance-artifact` for every log except the one Output Contract K excludes.

  Both event types only add information or scrutiny. `spec_amended` adds an entry to the base spec's `specAmendments` list, and `code_drift_detected` sets the projection's `drift` slot. The projection code for both states that neither moves `status` or `currentStep`, so neither satisfies `requireGate` and neither clears state. `code_drift_cleared`, `lifecycle_step`, `review_round` and every other event type stay `governance-artifact`, so a `lite` task still cannot append an event that a gate or projection reads as progress.

- **Charter `Status` cell.** In rev-6's bookkeeping-only check for the implemented spec's `charter.md`, the allowed old values become `—`, `specified`, `review-passed`, `planned` or `implementing`. `—` is the first entry of `CAPABILITY_STATUSES` in `lib/capability-map.mjs` and is what a charter row carries before its spec exists. The new value is still `implementing` or `implemented`, still different from the old, and every other condition of that check is unchanged. A cell that is empty after trimming is not accepted.

- **Unchanged, for the avoidance of doubt.** A `lite` task still escalates as `governance-artifact` when it changes the implemented spec's body, any other spec or charter body, `manifest.yaml`, `constitution.md`, anything under `adrs/` or `governance/`, the run's plan or routing sidecar, or the implemented spec's `.review.md`, `.validate.md` or `.blockers.md`. Undeclared gitlinks and symlinks still escalate as `special-entry`. The remedy for each is to declare the file in the task's `**Files:**` block (BEH-19 below).

### BEH-18: Lifecycle files land before the run

- **BEH-18** — **When** `/adev:implement` starts, before `check-flags` captures `run_base` **then** it runs `adev implement land-artifacts --spec <spec-path> --plan <plan-path>`.
  - **Landing set.** The verb considers exactly these repo-relative paths. `slugFromSpec` here is the export of `lib/lifecycle-state.mjs`, the one that names lifecycle logs.
    - the spec;
    - `<spec-stem>.review.md` and `<spec-stem>.blockers.md`;
    - the plan, and its `<plan-stem>.routing.json` sidecar;
    - `.context-index/lifecycle-state/<slug>.jsonl`, with `<slug>` from `slugFromSpec(spec)`;
    - when the spec's frontmatter has `amends: <base>`, the base spec's lifecycle log, `.context-index/lifecycle-state/<base-slug>.jsonl` with `<base-slug>` from `slugFromSpec(<base>)`.
  - **Containment.** Every path in the set, the derived ones included, must resolve inside the project root after `realpath` of its nearest existing ancestor, and must pass rev-6 rule 2 (not malformed). `<slug>` and `<base-slug>` must match `^[a-z0-9][a-z0-9._-]*$`. Any failure exits 1 with `LAND_PATH_REJECTED`, naming the path, before any git call. A missing `--spec` or `--plan` flag exits 1 with the usage line.
  - **Branch.** When `HEAD` is detached (`git symbolic-ref -q HEAD` fails), the verb exits 1 with `LAND_ARTIFACTS_FAILED` and the reason `detached HEAD`, before any write. A protected branch is not detected by the verb; the repository's own `pre-commit` hook rejects the commit, which the failure path below handles.
  - **Selection.** A path that does not exist is skipped. A path that git ignores (`git check-ignore -q -- <path>` exits 0, which never holds for a tracked path) is skipped and listed under `ignored`. Every other path is landed when it is untracked, or differs from `HEAD` in the working tree or the index.
  - **Commit.** When at least one path is landed, the verb:
    1. marks each untracked landed path with `git add --intent-to-add -- <untracked paths>`, because `git commit --only` refuses pathspecs git does not yet track;
    2. runs `git commit --only -F <message-file> -- <landed paths>`, which commits exactly the landed paths from the working tree and leaves every other staged change staged and uncommitted;
    3. on any failure in step 2, including a hook rejection, runs `git reset -q -- <the paths step 1 marked>` so the index is as it was, then exits 1 with `LAND_ARTIFACTS_FAILED` and git's stderr.

    Every git call takes an argv array, with no shell. The message is `docs(<charter>): land lifecycle artifacts for <slug>`, a blank line, and the trailer `Spec: <spec-path>`, written to a temporary file outside the repository and removed afterward. `<charter>` is the spec's `charter:` frontmatter value when it matches `^[a-z0-9][a-z0-9-]*$`, and otherwise the spec's directory name when that matches; when neither does, the verb exits 1 with `LAND_PATH_REJECTED` before any git call. `<spec-path>` has already passed rev-6 rule 2, so it carries no control character or newline. Git hooks run as for any commit.
  - **Output.** One JSON object on stdout: `{ landed: [<paths>], ignored: [<paths>], commit: <sha>|null }`, paths sorted. `commit` is `null` when nothing needed landing, in which case git is not written to.
  - **Skill handling.** The skill prints `landed <n> lifecycle file(s) in <short-sha>: <paths>` when `commit` is non-null, so the operator sees exactly what entered `run_base`. On exit 1 it stops and surfaces stderr unchanged, exactly as for a `check-flags` failure; no lifecycle event has been written.
  - **Scope of what lands, and consent.** Only the files the specify, review, plan and route steps write for this spec, at the content the operator's working tree already holds. They are the inputs `check-flags` and `resolve-depth` read at `run_base`; landing them changes no authorization input the operator has not already produced, and makes the committed state match the tree the operator is running from. Running `/adev:implement` is the consent, as it is for the per-task commits the skill already makes. The commit is local and is never pushed by this verb.
  - **Why before `run_base`.** `check-flags` captures `run_base` from `HEAD`, and lite authorization reads the routing sidecar committed at `run_base`. A sidecar the route step wrote but nobody committed denies every task `lite` (`no-routing-entry`). Landing first removes that failure as well as the tripwire noise.
  - `/adev:build` Step 4 needs no change: its subagent runs `/adev:implement`, which runs this step.

### BEH-19: The plan declares governance edits

- **BEH-19** — **When** `/adev:plan` has committed the plan with `adev partial commit`, and before Step 6's plan review loop **then** it runs `adev plan check-declared --plan <plan-path> --json` on the committed plan.
  - **What it reports.** For each task, the backticked, repo-relative paths named in the task's body, outside its `**Files:**` block, that are not in the task's declared set and that are either:
    - under a segment that lowercases to `.context-index`, outside the repository-root `tests/`, and not under that context index's `research/`, `hygiene/blockers/` or `hygiene/recoveries/`; or
    - matched by the effective sensitive set, `effectiveSensitivePaths(loadConfiguredSensitivePaths(projectRoot))`.

    The declared set is read with the same parser the implement verbs use (`readTaskFiles` in `lib/test-strategies/task-files.mjs`, the parser `lib/implement/provisional-inputs.mjs` uses). A backticked token counts as a path only when it contains a `/` or ends in a file extension, and has no whitespace. A token that rev-6 rule 2 calls malformed, or that contains a character rev-6's listing rule refuses (`|`, backtick, `<`, `>`, `[`, `]`, or `, `), is not reported, so the output never carries a path the validate row could not.
  - **Output.** `{ tasks: [{ task_id, paths: [<sorted paths>] }] }`, listing only tasks with at least one path. Exit 0 whatever it finds; the check is advisory. A plan path that does not exist or cannot be read exits 1 with `PLAN_NOT_FOUND`.
  - **What the planner does.** For each reported path, the planner edits the committed plan to add the path to the task's `**Files:**` block when the task will edit it, and leaves it when the body names it only as a reference. The plan step does not re-run the check after editing. Step 6's plan review then reviews the plan as edited.
  - **Planning guidance.** `skills/plan/references/steps/step-5-write-the-plan.md` gains: a task that updates its own spec, a charter, an ADR, another spec, `manifest.yaml` or any file under `governance/` declares that file in `**Files:**`. A closing task that brings the spec in line with the code is the usual case.
  - **File-count limit.** The "more than 5 non-test files" limit, in `step-5-write-the-plan.md` and in `skills/plan/references/plan-reviewer-prompt.md`'s Task Sizing row, no longer counts paths under `.context-index/`. Declaring a governance file must not push the planner toward leaving it out.
  - **Cross-charter note.** The `adev:plan` skill and its reviewer prompt belong to the planning module (`.context-index/specs/features/planning/charter.md`). This amendment changes them only as stated here, and that charter is not edited.

### Skill-body figures (cross-spec)

- **The spec.** In `.context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md`, each figure that tracks the current tree is replaced by two things:
  - a **dated measurement**, stated as measured at a named commit and date, which nothing checks against the current tree;
  - a **bound**, which the test checks. The bounds are:
    - the total size of every `skills/*/SKILL.md` is at most 428,028 B, half the 856,056 B baseline;
    - each of the canonical, codex and opencode trees has the same number of companion files (the count itself is not stated);
    - every `<ADEV_ROOT>/skills/...` pointer in `skills/**` names a file that exists (the counts are not stated).

  The baseline figures (856,056 B and the 16 per-skill "before" values) are history and stay as they are. The spec's other sections that restate these figures (Improvements table, Changes Catalog, Acceptance Criteria, Known gaps) change to the same form.
- **The test.** `tests/skills/spec-figures-current.test.mjs` stops parsing exact current-tree figures. It asserts the three bounds above against the tree, parses the stated ceiling from the spec so the two cannot disagree, and keeps its "the spec states no suite total" test. It also asserts that the spec contains none of the exact current-tree forms it used to parse (`Total <n> → <n> B (−<n>%)` without a measurement commit, `<n> fewer bytes` without one, `<n> files each in canonical, codex and opencode`, `<n> occurrences naming <n> unique targets`), so an exact figure cannot drift back in.
- **Why this does not reopen the drift the test was written for.** The test exists because exact figures went stale four revisions in a row. A bound cannot go stale when a `SKILL.md` grows by a few bytes, and a dated measurement is true forever. The test still fails when the claim stops holding: a total over half the baseline, mirrored trees that disagree, or a dangling pointer.

### Output Contract (delta)

- `adev implement land-artifacts --spec <spec-path> --plan <plan-path>`: BEH-18. Implemented in `lib/cli/implement.mjs` and listed in its usage string and in `docs/cli-reference.md`. Its new error codes are `LAND_PATH_REJECTED` and `LAND_ARTIFACTS_FAILED`; it does not reuse `INVALID_SPEC_PATH` or `INVALID_PLAN_PATH`.
- `adev plan check-declared --plan <plan-path> [--json]`: BEH-19. A new `plan` verb namespace in `lib/cli/plan.mjs`, registered in `cli/index.mjs`'s verb table and listed in `docs/cli-reference.md`. Without `--json`, it prints one line per reported task: `<task_id>: <path>, <path>`. Its error code is `PLAN_NOT_FOUND`.
- `classifyUndeclaredPath` in `lib/implement/review-depth.mjs` gains the lifecycle-append case, with its payload check, and the widened charter old-value set. Its signature and result shape are unchanged.
- `skills/implement/SKILL.md` Prerequisites gains the `land-artifacts` step before condition 1.
- **No text tells the operator to commit the routing sidecar by hand.** Every such instruction in `skills/**` and `docs/**` is replaced by a pointer to the `land-artifacts` step. A test enforces it (see Evaluation): no file under `skills/` or `docs/` matches `/commit the (routing )?sidecar|sidecar must (therefore )?be committed/i`. At revision 3 the files that match are `skills/implement/references/lite-mode.md`, `skills/implement/references/steps/step-2-per-task-loop.md`, `docs/concepts.md` and `docs/skill-reference.md`; the test, not this list, is the contract. Text that only describes the sidecar being read at `run_base` stays. `ROUTING_SIDECAR_MISSING` and `no-routing-entry` stay, for runs where the sidecar could not be landed (for example, it is gitignored); `step-1-load-context.md`'s and `skills/route/SKILL.md`'s different use of `ROUTING_SIDECAR_MISSING` (no sidecar at all, so run `/adev:route`) is unchanged.
- `skills/plan/references/steps/step-5-write-the-plan.md` gains the `check-declared` step and the guidance in BEH-19; `plan-reviewer-prompt.md` changes its Task Sizing row.
- `docs/concepts.md`, in its lite-tripwire `governance-artifact` bullet, describes the lifecycle-append case and `—` as a charter old value. `docs/cli-reference.md` documents the two new verbs and, in its `resolve-depth` final-pass paragraph, the same two cases. `docs/governance.md` has no tripwire text and is not changed.
- Provider mirrors are regenerated with `node scripts/sync-provider-skills.mjs`.
- **Governance.** ADR 0020 gains a revision-7 section recording: the four noise sources and the per-source replay tally; that the implemented spec's body, governance configuration and gitlinks keep escalating, with declaration as the remedy; the two scrutiny-only event types; and the bound-based figures.

### Superseded clauses and cross-spec amendments

- Rev-6 rule 3's "any `lifecycle-state/` record other than the one Output Contract K excludes" now excludes also the appends BEH-7 above admits.
- Rev-6's bookkeeping-only charter rule's old-value list gains `—`.
- Rev-6's lite-mode instruction to commit the routing sidecar before using `lite` is replaced by BEH-18.
- `skill-body-progressive-disclosure.spec.md`: its tree-tracking figures change form as above. Its frontmatter `revision` is bumped by one and it gets a one-line note naming this amendment. Its behaviour, status and acceptance criteria otherwise stand.

### Evaluation (delta)

- **EV-5.**
  - **Replay faithfulness.** In `replay-distribution.mjs`:
    - each replayed task's plan path is passed to `classifyUndeclaredPath` as `planPath`, instead of `null`;
    - `bookkeepingFilter` becomes record-aware. It still drops `.beads/` and `.context-index/sessions/` paths, and drops the spec's own lifecycle log only for a status-`M` record (the Output Contract K case). It stops dropping the plan file, so the classifier sees it, and stops dropping an `A` or `D` record on the own log.
  - `results/distribution.json` gains a `trip_sources` tally of the tasks with an undeclared `governance-artifact` or `special-entry` path, one source per task, by the first that matches. It is computed by an exported `tripSource(task)` function in `replay-distribution.mjs`.
    1. `figures-spec`: an offending path is `.context-index/specs/cross-cutting/skill-body-progressive-disclosure.spec.md`;
    2. `own-lifecycle-add`: an offending record has status `A` and its path is in the task's BEH-18 landing set;
    3. `special-entry`: an offending path's cause is `special-entry`;
    4. `implemented-spec-body`: an offending path is the implemented spec;
    5. `governance-config`: an offending path is `manifest.yaml`, `constitution.md`, or under `adrs/` or `governance/`;
    6. `other-context-index`: anything else.

    No threshold reads the tally's values. ADR 0020's revision-7 section quotes them.
  - The release target is unchanged: `lite` ≥ 45%, `full` ≤ 20%.
  - Expected: the lifecycle-append and charter cases remove about 3 trips. Replaying plan-file edits and own-log adds, which the old filter hid, may add some back. `figures-spec` is about 12 and `own-lifecycle-add` about 6; those trips stop on future runs but stay in history. The committed `results/distribution.json` holds the measured figures.
- **Tests.**
  - `tests/lib/implement/classify-undeclared-path.test.mjs` gains the cases in the Acceptance Criteria for the lifecycle-append case, its payload check, and the charter old value.
  - `tests/lib/implement/review-depth-tripwire.test.mjs` gains two `resolve-depth --pass final` cases through `liteTripwire`: a lite task whose only undeclared record is a valid `spec_amended` append stays `lite`, and one whose only undeclared change is its charter's `—` → `implementing` cell stays `lite`.
  - New `tests/cli/implement-land-artifacts.test.mjs` runs the verb against temporary git repositories, including one end-to-end case: an untracked routing sidecar, `land-artifacts`, then `check-flags --lite` and a provisional `resolve-depth` that grants `lite` with no `ROUTING_SIDECAR_MISSING`.
  - New `tests/cli/plan-check-declared.test.mjs` runs the verb against fixture plans.
  - `tests/skills/spec-figures-current.test.mjs` is rewritten as above.
  - `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` gains one `tripSource` case per source, plus a task matching both `figures-spec` and `governance-config` that is attributed to `figures-spec`, and a status-`A` own-log record that reaches the classifier.
  - A skill-text test asserts that `skills/implement/SKILL.md` runs `adev implement land-artifacts` before `adev implement check-flags`, that `step-5-write-the-plan.md` runs `adev plan check-declared` after `adev partial commit`, and that no file under `skills/` or `docs/` matches the sidecar-commit pattern in the Output Contract.

### Failure Modes (rows added)

| Condition | Behavior | Recovery |
|---|---|---|
| A `lite` task appends only `spec_amended` or `code_drift_detected` events to any spec's lifecycle log | Stays `lite`; nothing listed | None |
| A `lite` task appends any other event type to another spec's log, rewrites or truncates a log, or appends an unparseable line | `quick`, leg `governance-artifact` | Address findings |
| A `lite` task moves its charter's `Status` cell from `—` to `implementing` | Stays `lite` | None |
| `land-artifacts` finds nothing to land | No commit; `{ landed: [], ignored: [], commit: null }`; the run continues | None |
| `land-artifacts` cannot commit (a hook rejects it, or the branch is protected) | Exit 1, `LAND_ARTIFACTS_FAILED`; implement stops before any lifecycle event | Fix the cause, or commit the files by hand, then re-run |
| Other changes are staged when `land-artifacts` runs | They stay staged and are not committed | None |
| `check-declared` reports a path the task only refers to | The planner leaves it undeclared | None |
| A plan still leaves a governance edit undeclared | The tripwire escalates the task, as in rev-6 | Address findings; declare the file next time |
| A `SKILL.md` change pushes the total over half the baseline | `spec-figures-current.test.mjs` fails | Shrink the body by progressive disclosure, or amend the spec's bound deliberately |

### Out of Scope

- Exempting the implemented spec's body, governance configuration, ADRs or gitlinks from the tripwire.
- Changing what history the EV-5 replay reads, or simulating fixes 1, 2 and 5 against it.
- Landing files outside the BEH-18 set, such as research notes.
- Making `check-declared` a blocking gate, or running it in the plan review loop.

### Actionable Task Map (rows added)

| Task | Description | Complexity |
|---|---|---|
| T22 | `classifyUndeclaredPath`: the lifecycle-append case (prefix check, per-line JSON parse, payload check for the two event types, fall-through on any failure) and `—` as a charter old value; unit tests per Acceptance Criterion and the two `resolve-depth --pass final` tripwire cases | small |
| T23 | `adev implement land-artifacts` in `lib/cli/implement.mjs`, its CLI tests including the end-to-end case, `skills/implement/SKILL.md` Prerequisites, the sidecar-commit text in `lite-mode.md` and `step-2-per-task-loop.md`, the skill-text tests | medium |
| T24 | `adev plan check-declared` in a new `lib/cli/plan.mjs`, registration in `cli/index.mjs`, its CLI test, `step-5-write-the-plan.md` and `plan-reviewer-prompt.md`, the skill-text test | medium |
| T25 | `skill-body-progressive-disclosure.spec.md` figures to bounds plus dated measurement, revision bump and note; `spec-figures-current.test.mjs` rewritten | small |
| T26 | Docs: `docs/concepts.md` (tripwire bullet and the sidecar sentence), `docs/cli-reference.md` (two new verbs and the `resolve-depth` final-pass paragraph), `docs/skill-reference.md` (the route summary's sidecar sentence); provider mirrors regenerated | small |
| T27 | `replay-distribution.mjs`: plan path, record-aware `bookkeepingFilter`, exported `tripSource`, its tests; `results/distribution.json` regenerated; ADR 0020 revision-7 section quoting the measured figures | small |

## Decisions of Record

- **DEC-1** — Should edits to the implemented spec's own body stay `governance-artifact`? → **Yes; declare them.** A task that edits the contract it is reviewed against is exactly what the integrity concern covers. CLAUDE.md requires spec updates when code changes their assumptions; BEH-19 makes the planner declare that file, so the edit is settled at the provisional pass instead of tripping.
- **DEC-2** — How should the figures test stop compelling spec edits? → **Bounds plus a dated measurement.** Pinning figures to a commit and re-deriving them from git history was rejected: it depends on full history in every checkout and still invites edits. Dropping the test was rejected: it caught real staleness four times.
- **DEC-3** — Should `land-artifacts` run inside `check-flags`? → **No; a separate verb.** `check-flags` is read-only and validates flags before anything is written; keeping it so preserves its "no lifecycle event, no side effect on failure" contract.

## Acceptance Criteria

- [ ] **Lifecycle appends.** With `classifyUndeclaredPath`:
  - each of the following classifies `exempt`: an `M` record on another spec's log whose new blob is the base blob plus one valid `spec_amended` line; the same with a valid `code_drift_detected` line; the same with a `diagnostic_warnings` array; an `A` record whose blob is one valid line;
  - each of the following classifies `governance-artifact`: an appended `lifecycle_step` line; an appended `code_drift_cleared` line; one valid line plus one `review_round` line; a line without a trailing `\n`; a non-JSON line; a JSON array line; a `spec_amended` line with an extra key, a missing `ts`, a `target_revision` of `0` or `"1"`, an `amendment_path` with a `..` segment, or an `amendment_slug` that does not match the path's file name; a `code_drift_detected` line whose `drift_source` contains a newline; a string value over 512 bytes; a new blob that is not a byte-prefix extension of the base (a rewritten earlier line, a truncation); a base that does not end with `\n`; an invalid `dst_sha`; a failed base read;
  - a path at `lifecycle-state/sub/x.jsonl`, `lifecycle-state/x.json` or `lifecycle-state/X Y.jsonl` is not admitted by the case.
- [ ] **Charter old value.** The implemented spec's charter with three rows' `Status` cells going from `—` to `implementing` classifies `exempt`; one going from an empty cell to `implementing` classifies `governance-artifact`; one going from `—` to `validated` classifies `governance-artifact`.
- [ ] **Through the resolver.** `resolve-depth --pass final` on a `lite` fixture task stays `lite`, with no `floor_legs`, when its only undeclared record is a valid `spec_amended` append to another spec's log, and when its only undeclared change is its charter's `—` → `implementing` cell.
- [ ] **Rev-6 unchanged.** Every existing `classify-undeclared-path` and `review-depth-tripwire` test passes unchanged, apart from the old-value case this amendment widens.
- [ ] **`land-artifacts`.** Against temporary repositories:
  - an untracked spec, review, plan, routing sidecar and lifecycle log are committed in one commit containing exactly those five paths, with the specified message and `Spec:` trailer, and the output names the commit;
  - an amendment spec's base log, when modified, is included;
  - a staged unrelated file stays staged and is absent from the commit;
  - a gitignored sidecar is listed under `ignored` and not committed;
  - with nothing to land, no commit is made and the output is `{ "landed": [], "ignored": [], "commit": null }`;
  - a rejecting `pre-commit` hook gives exit 1 and `LAND_ARTIFACTS_FAILED`, and afterwards `git status --porcelain` shows the untracked paths as untracked again;
  - a detached `HEAD` gives exit 1 and `LAND_ARTIFACTS_FAILED` with no commit;
  - an `amends:` value that resolves outside the project root, a spec whose slug fails the pattern, and a spec with neither a valid `charter:` nor a valid directory name each give exit 1 and `LAND_PATH_REJECTED` with no git write;
  - a missing `--spec` or `--plan` gives exit 1 and the usage line;
  - end to end: with the routing sidecar untracked, `land-artifacts`, then `check-flags --lite` and a provisional `resolve-depth`, grants `lite` with no `ROUTING_SIDECAR_MISSING`.
- [ ] **`check-declared`.** Against a fixture plan:
  - a task whose body names an undeclared `.context-index/adrs/0001-x.md` and an undeclared `.githooks/pre-commit` reports both, sorted;
  - a declared one, one under `.context-index/research/`, one under root `tests/`, and an undeclared `src/app.mjs` are not reported;
  - a token without `/` or an extension, with whitespace, with a `..` segment, or containing `[` is not reported;
  - a missing plan gives exit 1 and `PLAN_NOT_FOUND`.
- [ ] **Skill text.**
  - `skills/implement/SKILL.md` names `adev implement land-artifacts` before `adev implement check-flags`.
  - `step-5-write-the-plan.md` names `adev plan check-declared` after `adev partial commit`, and the declaration guidance.
  - Both file-count limits exclude `.context-index/` paths.
  - No file under `skills/` or `docs/` matches `/commit the (routing )?sidecar|sidecar must (therefore )?be committed/i`.
- [ ] **Figures.** `skill-body-progressive-disclosure.spec.md` states the dated measurement and the three bounds, and none of the four exact forms; `spec-figures-current.test.mjs` passes on the tree, fails on a fixture total over the ceiling, and fails when one of the exact forms is reintroduced.
- [ ] **EV-5.**
  - `results/distribution.json` has a `trip_sources` object with the six keys; `lite` ≥ 45% and `full` ≤ 20%.
  - The replay passes a non-null `planPath`, and its filter no longer drops the plan file or an `A`/`D` own-log record.
  - `tripSource` has one test per source and the first-match case.
- [ ] **Governance.** ADR 0020 has a revision-7 section with the measured trip count and the `trip_sources` figures. `git diff` shows no change to `implement-rigor-ladder.spec.md` or `implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md`.
- [ ] Re-running `node scripts/sync-provider-skills.mjs` leaves `providers/` unchanged.
- [ ] `npm test` passes.
