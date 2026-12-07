### Step 2: Per-Task Execution Loop

For each task in plan order, with batches, solo tasks and inline `lite` tasks interleaved as described below:

Before the loop begins, `adev implement batches --plan <plan-path> --run-base <run_base> [--lite] [--tier <t>] [--max-batch <n>] [--no-batch]` resolves which tasks form a batch and which dispatch solo. `<run_base>` is the value `check-flags` printed (Prerequisites 1), the same for every call in the run. If `batches` already ran this invocation, as it does first in a `lite`-authorized run, do not run it again; keep its result. Pass `--lite` only when the operator typed it, and `--tier` only as the operator passed it. A policy authorization (`implement_mode: lite`) is read by the verb itself. Tasks the verb grants `lite` come back in `solo` with reason `lite`.

Batches, solo tasks and inline `lite` tasks run interleaved in plan order. A batch dispatches when its first member comes up, and one `(sequential)` group can yield more than one batch, because the verb splits a group at its `lite` members (each batch carries a `segment`).

**Task ids.** Pass each task's bare plan number `<n>` as `--task-id` (`3` for `### Task 3`) and use the same spelling for its `task_id` in every event. The `adev implement` verbs normalize ids, so `t<n>`, `task-<n>` and `<n>` all reach the same task, but the lifecycle log records whatever spelling it is given.

> **Conditional loading:** Read `<ADEV_ROOT>/skills/implement/references/batched-mode.md` for the full Batched Task Dispatch instructions.
> Load it only when at least one batch forms; a plan with no eligible `(sequential)` group runs the loop below exactly as written, per task.

#### 2.pre: Implementation Probe

Before dispatching a subagent, check if the task's target files already exist and may be already implemented:

1. Read the task's file list from the plan (Create + Modify + Test files).
2. Check if all listed files already exist on disk.
3. If all files exist AND test files are present:
   - Run the test files: `node --test <test-file>`.
   - If tests pass: the task is likely already implemented.
   - Report: "Task <N> appears already implemented — <file-list> exist and tests pass."
   - Ask the user: "Skip this task and mark it as done with 'Already implemented'?"
   - If user confirms: emit `reportPlanTask(projectRoot, specPath, { plan: planFilePath, task_id, status: "done", notes: "Already implemented (detected by implementation probe)" })`, skip to next task.
   - If user declines: proceed with normal dispatch.
4. If files exist but tests fail (or no test files): proceed with normal dispatch (code exists but may be incomplete).
5. If files don't exist: proceed with normal dispatch (standard case).

This probe prevents re-implementing work that was done outside the lifecycle or in a previous session.

#### 2a. Context Packet Assembly

Before routing or dispatching, assemble the task's context packet:

1. Read the task's `context_packet` section from the plan (if present).
2. For each listed file, read and extract the relevant section. **Source-manifest-guided loading:** When the spec has `source-manifest.files[]`, prioritize those files — read the primary implementation file in full, read test files and siblings as signatures only (`grep "^export"`). This provides targeted context without loading everything.
3. Write the assembled packet to `.context-index/packets/<task-slug>.md` (gitignored). This log enables post-mortem debugging via `/adev:recover`.
4. If no context_packet section exists in the plan, assemble a default packet from: constitution excerpt, spec acceptance criteria for this task, charter capability, and any samples matching the task's file patterns. If the spec has `source-manifest.files[]`, include those as the primary context source.
5. **Heuristics injection:** If heuristics were loaded in Step 1 (count > 0), append a `## Heuristics` section to the context packet with the rendered blocks from Step 1. Prefix the section with the advisory preamble:

   > The following heuristics are lessons learned from past work in this module. Use them as guidance, not as hard rules.

   All tasks in the same plan receive the same heuristic set. If no heuristics are available, omit this section entirely — do not emit an empty placeholder.

6. **Cross-repo reference resolution (workspace mode only):** If workspace state is non-null (from Step 1, item 12), parse the Live Spec's `depends-on` frontmatter for entries matching the `@repo-slug/spec-slug` pattern. For each cross-repo reference found:
   - Call `resolveRef(workspaceRoot, config, ref)` to resolve the reference. `resolveRef` only searches `specs/features/` within the target repo's `.context-index/` directory.
   - If resolution succeeds, read the resolved spec file's Behavioral Contract and Acceptance Criteria sections.
   - If resolution fails (returns `null`), emit a non-blocking warning: "Cross-repo reference '@repo-slug/spec-slug' could not be resolved — skipping." Do not abort the task.
   - Append all successfully resolved content under a `## Cross-Repo Reference Context` heading in the context packet. This section provides the implementer subagent with behavioral contracts from sibling repos that the current task depends on.
   - If no cross-repo references exist in `depends-on`, or if workspace state is null, skip this step entirely.

7. **Shared test helper injection:** Load the project's existing shared test infrastructure once for the whole plan:

   ```bash
   adev test-helpers inventory --format text
   ```

   Append the output to the context packet under a `## Shared Test Helper Inventory` heading, prefixed with the advisory preamble:

   > These shared test helpers, fixtures, and golden test samples already exist in this project. Reuse them instead of writing your own setup, teardown, or fixture code.

   Follow the same discipline as the Heuristics injection (item 5): all tasks in the same plan receive the same block, and if the output is `No shared test helpers, fixtures, or test samples detected.` — or the verb fails for any reason — omit the section entirely rather than emitting an empty placeholder. The block is language-agnostic: in a Python project it lists `conftest.py` and its pytest fixtures, in this repo it lists `tests/helpers.mjs` and its exports. Without it, a contextless implementer re-derives setup that already exists.

**Routing tag check:** If the task has a routing tag from `/adev:route`:
- `auto-agent`: proceed with standard dispatch
- `assisted-agent`: proceed with dispatch, with one human checkpoint whose position depends on the implementation mode resolved in Step 1:
  - `tdd`: add to the implementer prompt: "Checkpoint: write this task's failing tests, verify they fail, then stop and report the tests. Do not write production code yet." Present the reported tests to the user. On approval, dispatch a new implementer synchronously with the original prompt, the approved tests and their RED output, and the instruction to make them pass without changing them. On rejection, dispatch a new implementer synchronously with the original prompt, the rejected tests and the user's feedback, to write revised tests and stop at the checkpoint again. Never continue the earlier implementer with `SendMessage` (see Dispatch Turn Discipline).
  - `test-required` and `agent-default`: dispatch normally. When the implementer reports DONE or DONE_WITH_CONCERNS (2d), present the diff and any tests it added, and wait for approval before 2e and the reviews. These modes have no tests-before-code point, so this is the earliest checkpoint where there is work to review.
- `human-only`: generate scaffolding only (type stubs, file structure, test shells), present as a manual task checklist, emit `reportPlanTask(projectRoot, specPath, { plan: planFilePath, task_id, status: "skipped", notes: "MANUAL — requires human implementation" })`, skip to next task

**Provisional review depth.** Alongside the routing-tag check, before dispatch: `adev implement resolve-depth --spec <spec> --plan <plan> --task-id <id> --run-base <run_base> [--tier <t>] [--lite] [--parallel] [--review-cycles <n>] --pass provisional`. Pass `--lite`, `--tier` and `--parallel` exactly as the operator passed them to this invocation. It briefs the implementer and reports `review_depth_resolved`; the final pass (2f-pre) decides which reviewer(s) dispatch. Echo its `REVIEW_DEPTH_FLOOR_APPLIED` warning to the operator-facing transcript, by code. Relay `ROUTING_SIDECAR_MISSING`, with a pointer to the Prerequisites landing step (`adev implement land-artifacts`), which lands the sidecar unless it is gitignored, only when `check-flags` printed `lite_authorized: true`, and once: on the first provisional `resolve-depth` call of this invocation, or on the `batches` advisory when `batches` runs, whichever comes first. Every later call repeats it for the same `run_base`; do not echo it again. When `check-flags` printed `lite_authorized: true`, this provisional call is `adev implement task-begin` with the same flags (`lite-mode.md` §2), which writes the same event and prints the same JSON. A task that resolved `quick` or `full` there runs the rest of 2a (the context packet and the routing-tag check) and continues to 2b: do not repeat the provisional `resolve-depth` call. Contract: `graduated-review-depth.md` §3.

On `depth: lite`, follow `<ADEV_ROOT>/skills/implement/references/lite-mode.md` instead of 2b-2g for this task: it runs inline, with no implementer dispatch. When the response's `lite_denied` is a value other than `not-authorized` or `null`, keep it for the run summary.

#### 2b. Specialist Routing

Determine which specialist (if any) should handle this task.

**Match scoring algorithm:**

1. Collect the task's file list (Create + Modify + Test files from the plan).
2. Collect the task's title and description text.
3. For each specialist declared in `manifest.yaml` under the `specialists` key:
   - **Pattern score:** For each `trigger_patterns` glob that matches any file in the task's file list, add 2 points. Add a depth bonus equal to the number of path segments in the pattern beyond the root (e.g., `components/**` = 1 bonus, `src/app/api/**` = 3 bonus). Total per matching pattern = 2 + depth bonus.
   - **Keyword score:** For each `trigger_keywords` entry found (case-insensitive substring match) in the task title or description, add 1 point.
   - Total score = sum of all pattern scores + sum of all keyword scores.
4. **Routing decision:**
   - No specialist scores above 0: use generic implementation subagent.
   - Single highest scorer: route to that specialist.
   - Tie between highest scorers: the specialist declared first in `manifest.yaml` wins.
   - Secondary matches (score > 0 but not highest): record them. Pass the list to the code quality reviewer in step 2g so it knows which additional domains to check.

**Example.** Given specialists:

```yaml
specialists:
  frontend-design:
    trigger_patterns: ["*.tsx", "*.css", "components/**"]
    trigger_keywords: ["UI", "layout", "responsive"]
  security:
    trigger_patterns: ["**/auth/**", "**/middleware/**"]
    trigger_keywords: ["authentication", "authorization"]
```

And a task touching `src/components/LoginForm.tsx` and `src/lib/auth/session.ts`:

| Specialist | Pattern Hits | Pattern Score | Keyword Hits | Keyword Score | Total |
|---|---|---|---|---|---|
| frontend-design | `*.tsx` (2+0), `components/**` (2+1) | 5 | 0 | 0 | 5 |
| security | `**/auth/**` (2+1) | 3 | 0 | 0 | 3 |

Primary: frontend-design. Secondary: security (flagged for review).

If `--dry-run` was passed, print the routing table for every task and stop.

#### 2c. Compose Subagent Prompt

Build the implementer subagent prompt with these sections in order:

1. **Role.** "You are implementing Task N: [title]." If routed to a specialist: "You are the [specialist name] specialist implementing Task N: [title]."
1b. **Execution directive.** If `--verbose` is NOT set: "Execute silently — no intermediate narration. Chain all steps without commentary. Use parallel tool calls for multi-file reads. Report ONLY the final result in the Report Format below." If `--verbose` IS set: "VERBOSE: true" (enables step-by-step narration for debugging).
2. **Constitution excerpt.** The Non-Negotiable Principles and Coding Standards sections. Keep under 60 lines. Do not include the full constitution.
3. **Task description.** Full text of the task from the plan. Never make the subagent read the plan file.
4. **Scene-setting context.** Where this task fits in the feature. What prior tasks produced. Dependencies and constraints. Relevant file paths or code snippets the subagent will need. Before implementing, read the actual source files you will modify. Do not assume file contents based on the task description or plan. If a file has changed since the plan was written, work with the current state. If workspace state is non-null and the spec has a `target-repo:` frontmatter field, include an informational advisory: "This task targets repo '<target-repo>' within workspace '<workspace-name>'. All file paths are relative to that repo's root."
5. **Spec excerpt.** The acceptance criteria from the Live Spec that this task addresses.
5b. **Shared Test Helper Inventory.** The `## Shared Test Helper Inventory` section assembled in step 2a item 7, verbatim, when it is non-empty. Omit the section entirely when the inventory is empty. This is what stops a contextless implementer from re-deriving fixtures the project already has.
6. **Scope discipline.** Only make changes directly required by the task. Do not refactor surrounding code, add abstractions, create helper files, or introduce patterns unless the task explicitly requires it. If you notice improvements outside the task scope, note them in your Concerns section but do not implement them. **Cross-repo isolation constraint (workspace mode):** When operating inside a workspace, do NOT modify files in sibling repos. Cross-repo reference context is read-only — it informs your implementation but all changes must be confined to the current repo. If a task requires changes in a sibling repo, report it as NEEDS_CONTEXT with a note identifying the sibling repo and required changes.
7. **Test discipline.** Chosen by the implementation mode resolved in Step 1. Include the full content of the file for that mode:

   | Mode | Include |
   |---|---|
   | `tdd` | `<ADEV_ROOT>/skills/implement/references/tdd-mandate.md` |
   | `test-required` | `<ADEV_ROOT>/skills/implement/references/test-required-mandate.md` |
   | `agent-default` | `<ADEV_ROOT>/skills/implement/references/agent-default-mandate.md` |

   Then include `<ADEV_ROOT>/skills/implement/references/test-integrity.md` in every mode. It governs how existing and new tests may be changed, not whether or when tests are written, so it is not relaxed by `test-required` or `agent-default`.

   **Plan written under another mode:** the task text from item 3 carries the step list of the mode recorded in the plan header. If that mode differs from the resolved one, or the header has no `Implementation mode` line (older plans were written as TDD), add this line to the section: "This project's implementation mode is `<resolved-mode>`. Its test discipline above supersedes the task's step order." Without it, the pasted plan steps would reintroduce the order the project opted out of.

   **Write-test subagent dispatch:** The implementer writes its own tests, so this loop does not dispatch `/adev:write-test` by default. write-test authors failing tests ahead of the code, so dispatch it only under `tdd`, and only when the task or the user asks for a separate test author. When you do, set `ADEV_DISPATCHED_BY=implement` in the subagent environment. write-test then detects dispatch mode and skips its own preflight, because implement has already verified the infrastructure.

   **Test strategy and domain test config (every mode):** Resolve the task's test strategy and load the domain test config via the CLI:

   ```bash
   adev test-policy strategy --plan <plan-path> --task-id <task-id>
   adev domain load-test-config --module <module-slug> [--charter <charter-path>]
   ```

   The first prints `{ strategy_id, source, confidence, profile_path, warnings }`. It uses the task's `**Strategy:**` line when the plan recorded one, and otherwise the spec, manifest and path-detection chain. The second prints `{ domain, config, warnings }`, where `config` holds `permitted_tools`, `skip_patterns` and `max_test_file_size`.

   Add both to the implementer prompt as a `## Test Strategy: <strategy_id>` section: the body of the file at `profile_path` (its `assertion_rules`, `seed_data_rule`, `gaming_blockers` and `permitted_tools`), then the domain `permitted_tools`, `skip_patterns` (patterns that count as skipped tests) and `max_test_file_size`. Under `tdd`, also give the profile's `red_exit_condition` and `green_exit_condition`. Under the other modes, leave both out: there is no RED phase. The implementer writes the tests, so it is the agent these rules must reach. When a write-test subagent is dispatched, pass it the same `strategy_id` and `config` values.

   **Test Depth Resolution (`tdd` and `test-required`):** Before composing the implementer prompt, resolve the task's assigned test depth via the CLI. Do this for every task under these two modes, not only when a write-test subagent is dispatched: the implementer writes the tests itself, so it is the one that needs the depth. Under `agent-default`, run neither `adev test-policy resolve` nor `assert-assigned`, and add no `## Test Depth` section: the mode imposes no test requirement, and the sensitive-path and risk-level floors deliberately do not apply (the trade-off `/adev:init` warns about when the mode is chosen).

   ```bash
   adev test-policy resolve --plan <plan-path> --task-id <task-id>
   ```

   Stdout is a single JSON object carrying a `depth` field (`minimal | standard | thorough`). Pass the resolved depth into the implementer prompt as a `## Test Depth` section naming the depth, plus `floor_legs` when the floor applied, so the implementer knows why a task was raised to `thorough`. If this task also dispatches a write-test subagent, pass the same resolved depth into the write-test subagent's prompt alongside `config.permitted_tools`/`config.skip_patterns`. Never resolve twice for one dispatch: each call appends another `test_depth_assigned` event.

   Under `tdd` and `test-required`, after the implementer reports (DONE or DONE_WITH_CONCERNS in Step 2d), or after a write-test subagent's suite is accepted, verify an assignment was recorded:

   ```bash
   adev test-policy assert-assigned --plan <plan-path> --task-id <task-id>
   ```

   A non-zero exit fails the task's test step with `MISSING_DEPTH_ASSIGNMENT` rather than passing silently. Do not proceed to Stage 1 review or accept the suite.

7. **Specialist context** (if routed). Load the specialist prompt template from `.context-index/specialists/<name>.md` (for `invoke: subagent`) or note the skill to invoke (for `invoke: skill`). Include domain-specific guidelines.
8. **Blocker flag protocol.** If the subagent encounters an unresolvable issue, it must write a structured blocker file to `.context-index/hygiene/blockers/<task-slug>.md` using the blocker template (category, description, what was tried, what is needed) and STOP. The blocker file triggers `/adev:recover` for diagnosis. Never loop on a problem — file a blocker and halt.
9. **Escalation rules.** The subagent must report one of four status codes. It must never silently produce work it is unsure about. It is always acceptable to stop and escalate.
9. **Report format** (subagent reports use the full format regardless of persona; the chat summary presented to the user follows the active persona's output rules):

```
## Report Format

When done, report:
- **Status:** DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED
- **What you implemented** (or attempted, if blocked)
- **Tests written and results** (which tests, pass/fail; under `tdd`, the RED→GREEN cycle count; under `agent-default`, why no tests were added if none were)
- **Files changed** (created, modified, deleted)
- **Self-review findings** (issues found and fixed during self-review)
- **Concerns** (if DONE_WITH_CONCERNS: what you are unsure about)
- **Missing context** (if NEEDS_CONTEXT: what you need and where you looked)
- **Blocker** (if BLOCKED: what prevents progress and what you tried)

End your report with one line: `Model: <the exact model ID you are running on>`, or `Model: unknown` if you cannot tell.
```

Keep your report under 2,000 tokens. List files and results concisely. Do not restate the task description.

**Cleanup before reporting.** Remove any debugging console.log, print, or debugger statements added during development. Remove commented-out exploration code. Verify all imports are used and no temporary files were left behind.

**Update Execution State:** Before dispatching the implementer subagent, write execution state via the CLI:

```bash
adev execution-state write \
  --status active \
  --plan-ref <plan-file-path> \
  --current-task <task-number> \
  [--issue-binding <issue-id>] \
  --next-action "<task description>" \
  --progress-json '<json-array-of-progress-items>'
```

The verb wraps `lib/execution-state.mjs::writeExecutionState`. The state file is shared by every worktree of the repository, so the exit code matters:

- **`2` (`EXECUTION_STATE_CONFLICT`)** — another build owns the live state (stderr names its branch, plan, and `updated` time); nothing was written. Surface the owner to the user, then continue implementation without execution state for this run. Do **not** pass `--force` autonomously — that is another session's resume point. Remember the refusal: Step 4 must then skip `adev execution-state clear`.
- **`1`** — log a warning and continue — do not block implementation.

#### 2d. Dispatch and Handle Status

- **Capture the task's base** immediately before dispatch: `adev implement snapshot-base`. It prints a git tree id recording the worktree as it stands, including untracked and already-modified files, without touching the index. Pass it as `--base-sha` to this task's final-pass depth resolution (2f-pre). Files that predate the task (session logs, other specs' untracked lifecycle logs, uncommitted edits from earlier work) are then not counted as the task's changes by the touched-path legs or the `lite` tripwire's undeclared-path classification. Do not substitute `git rev-parse HEAD`: against a commit, every untracked file in the worktree counts as a task addition. Never persisted.

Dispatch the subagent with `Agent({description, prompt, model, run_in_background: false})` and nothing else, where `model` is the `capable_model` from Step 1 item 10 (`adev model-tier resolve --tier capable`). Omit `model` only when that verb printed nothing. Every reviewer dispatch below (synthesized, 2f, 2g) and the Step 3 final reviewer use this same call shape and the same `model`.



**Do not pass `isolation: "worktree"`.** Implement runs tasks serially against the orchestrator's branch; the subagent must write to the same working tree. From inside an existing worktree (`cwd` contains `.claude/worktrees/`), worktree isolation nests a new worktree inside the parent — the parent then captures it as untracked `.claude/worktrees/agent-<id>/` content, and every per-task dispatch adds another level (8+ deep observed in field reports). Subagents that commit also defeat the harness's auto-cleanup contract, leaving the nested trees on disk forever.

Handle the returned status:

**DONE.** Proceed to visual verification (step 2e), then the review the task's final-pass depth requires (steps 2f-pre to 2g). For an `assisted-agent` task under `test-required` or `agent-default`, hold the human checkpoint from 2a first.

**DONE_WITH_CONCERNS.** Read the concerns carefully.
- Observational concerns (e.g., "this file is getting large", "naming could be improved"): note them and proceed to review. Pass them to the code quality reviewer.
- Correctness or scope concerns (e.g., "unsure this handles the edge case in the spec"): address before review. Re-dispatch with clarification, or ask the user.

**NEEDS_CONTEXT.** The subagent lacks information.
1. Check whether the missing context exists in `.context-index/` (charters, ADRs, samples, orientation, cross-cutting specs).
2. If found: dispatch a new implementer synchronously with the original prompt plus the additional context.
3. If not found: ask the user to provide the missing information.
4. Maximum 2 re-dispatches per task. After the second, escalate to the user regardless.

**BLOCKED.** The subagent cannot proceed.
- Present the blocker description to the user immediately.
- **Emit a `plan_task` blocked event:** `reportPlanTask(projectRoot, specPath, { plan: planFilePath, task_id, status: "blocked", notes: "<≤200-char operator-facing summary>" })`. The `notes` field must NOT contain stack traces, env values, secrets, or full command output — those belong in the blocker file under `.context-index/hygiene/blockers/`, not in the lifecycle log.
- **Update Execution State on Blocker:** Write execution state with `status: "blocked"`, `blockers` set to the blocker description, and `nextAction` set to the recommended resolution, via the CLI:
  ```bash
  adev execution-state write --status blocked \
    --blockers "<blocker description>" \
    --next-action "<recommended resolution>"
  ```
  Skip this write if an earlier write in this run exited `2`; the state belongs to another build.
- The user can: provide guidance (re-dispatch with new info), modify the spec (back to `/adev:specify`), or skip the task.
- Never force a retry without changing something. If the subagent said it is stuck, something needs to change.

#### 2e. Visual Verification (UI tasks)

**Domain-Aware Verification Config:** Before checking UI patterns, resolve the active domain and load verification config via the CLI:

```bash
adev domain load-verification --module <module-slug> [--charter <charter-path>] [--mcp-server <name>]...
```

Pass each active MCP server name as `--mcp-server <name>` (repeat the flag for multiple). Stdout is a single JSON object `{ domain, config, warnings }`. If the verification tool listed in the domain config is not in the active MCP server set, `config` is `null` and a `TOOL_UNAVAILABLE` warning appears in `warnings`.

Based on the verification `type`:
- `visual`: use browser-based snapshot verification (existing Playwright flow below)
- `output`: use output comparison via assertions — no browser, no MCP tool
- `flow`: use assertion-based checks on workflow definitions
If no verification config exists (`config` is null), log a warning and skip domain-specific verification.

**Trigger:** If any file in the task's file list matches UI patterns: `*.tsx`, `*.jsx`, `*.vue`, `*.svelte`, `*.css`, `*.scss`, `components/**`, `app/**/page.*`, `app/**/layout.*`, `pages/**`.

**Playwright MCP required.** Check for the Playwright MCP browser tools (`browser_navigate`, `browser_snapshot`). If they are not available, **STOP the entire implementation** and tell the user:

```
BLOCKED: This task modifies UI files but no browser verification tool is available.

Install the Playwright MCP server so the agent can visually verify UI work:
  npm install -g @anthropic/mcp-playwright

Then add it to your Claude Code MCP config and restart.

Without visual verification, UI tasks cannot be validated one-shot.
The agent will ship broken layouts, invisible elements, and styling regressions.
```

Do not proceed. Do not skip. Do not fall back to code-only review for UI tasks.

**If Playwright is available:**

1. **Dev server.** Ensure the dev server is running. If not, start it (`npm run dev`, `next dev`, or whatever the project uses). Wait for it to be ready.
2. **Navigate.** Use the browser tool to navigate to the route this task affects. Infer the route from the file path (e.g., `app/dashboard/page.tsx` → `/dashboard`). If ambiguous, check the spec for the target URL.
3. **Snapshot and verify.** Take a browser snapshot. Compare against the Visual Expectations section from the Live Spec:
   - Are all described elements visible and correctly positioned?
   - Does text content render (no blank screens, no hydration errors)?
   - Are interactive states working (hover, focus, disabled)?
4. **Responsive check.** If the spec mentions mobile or responsive behavior, resize the viewport to 375px width and re-snapshot. Verify mobile expectations.
5. **Fix loop.** If something is wrong:
   - Identify the issue from the snapshot.
   - IMPORTANT: If a test assertion fails after the visual fix, investigate the
     rendered UI (snapshot) before changing the assertion. The visual result is
     the source of truth. If the snapshot shows the correct behavior but the test
     fails, the test selector or matcher is wrong — fix the selector, not the
     assertion strength. If the snapshot shows incorrect behavior, fix the
     component code.
   - Fix the code.
   - Re-snapshot and verify.
   - Maximum 3 visual fix cycles per task. After the third, report remaining visual issues in the subagent report as DONE_WITH_CONCERNS.
6. **Evidence.** Include a summary of what was visually verified in the subagent report (which pages, which breakpoints, what was checked).

**If the spec has no Visual Expectations section:** Still take a basic snapshot after implementation. Verify the page loads without errors, shows content (not a blank screen), and has no console errors. This is the minimum bar.

#### 2f-pre. Final Review Depth

> **Required reading:** `<ADEV_ROOT>/skills/implement/graduated-review-depth.md`.

Immediately before 2f's dispatch — once the implementer has reported, against the real diff — run `adev implement resolve-depth --spec <spec> --plan <plan> --task-id <id> --run-base <run_base> [--tier <t>] [--lite] [--parallel] [--review-cycles <n>] [--had-critical-finding] --base-sha <captured-base> --pass final`, with `--lite` and `--tier` exactly as the operator passed them to this invocation. The lite cap is evaluated on each pass, so a final pass without them would drop it. Echo its `REVIEW_DEPTH_FLOOR_APPLIED` warning (naming its legs) to the operator-facing transcript, by code, not only to the persisted `review_depth_resolved` event (`graduated-review-depth.md` §5). A `ROUTING_SIDECAR_MISSING` warning here repeats the one Step 2a or the `batches` advisory already handled; do not echo it. Then branch on the resolved `depth`.

An escalated `lite` task enters at the depth branch below, coming from `lite-mode.md`. Do not run a second final pass for it: its tripwire call was its final pass, and `lite-mode.md` §3 has already echoed its `LITE_TRIPWIRE_ESCALATED` warning to the transcript.

- **`full`** — run 2f then 2g below exactly as written.
- **`quick`** — skip both stages; dispatch one synthesized reviewer (`model: capable_model`, the 2d call shape) carrying `synthesized-reviewer-prompt.md` and the union of both stages' context, under the same `cq-<n>` / `evaluateStopCondition` discipline, capped at the returned `review_cycles`. Record `stage: "synthesized"` provenance (`Review-round: synthesized=<n>`) instead of the two stage records.

#### 2f. Stage 1 Review: Spec Compliance

Dispatch a fresh spec reviewer subagent (`model: capable_model`, the 2d call shape) with:

- Full task requirements from the plan
- The implementer's status report (what they claim they built)
- The acceptance criteria from the Live Spec
- Instructions to not trust the report and independently read the actual code

The spec reviewer verifies by reading code, not by trusting the report:
- **Missing requirements:** Was everything requested actually implemented?
- **Extra work:** Was anything built that was not requested?
- **Misunderstandings:** Were requirements interpreted correctly?

**If the reviewer finds issues:** The implementer subagent (same one) fixes them. The spec reviewer reviews again. Maximum `implement.max_review_cycles` review cycles per task (default 3), or the effective `review_cycles` returned by this task's last `adev implement resolve-depth` call when `--review-cycles` was passed.

After the last cycle, Stage 1 has not passed: apply the Step 2g terminal handling. Emit `plan_task` `blocked` with `LOOP_BUDGET_EXHAUSTED`, write execution state with `status: "blocked"`, start no later task, and print a halt message naming the code, the task id and the outstanding findings. The halt never waits for input. Use the 2g message shape, with "spec-compliance review did not converge" in place of "code-quality review did not converge".

**Only proceed to Stage 2 after Stage 1 passes.**

#### 2g. Stage 2 Review: Code Quality

Dispatch a fresh code quality reviewer subagent (`model: capable_model`, the 2d call shape) with:

- The implementer's report
- The task requirements
- The git diff (base SHA before task, head SHA after task)
- The Coding Standards section from the constitution
- Any concerns from the implementer (if DONE_WITH_CONCERNS)
- Secondary specialist matches from step 2a (so the reviewer checks those domains)
- `Implementation mode: <mode>` (resolved in Step 1; `agent-default` for a task escalated from `lite` — see `lite-mode.md` §3), so the reviewer applies the checklist's test criterion for that mode rather than assuming TDD
- Instructions to tag every Critical or Important finding with a stable short id (for example `cq-1`, `cq-2`) and to reuse the same id across cycles for the same underlying finding. The ids are what make the convergence check below meaningful — without them, "the same three issues came back" is indistinguishable from "three different issues".

The code quality reviewer checks the items in `<ADEV_ROOT>/skills/implement/references/code-quality-checklist.md`.

**Minor issues:** Noted but do not block progress.

**Critical or Important issues — bounded fix/review loop.** The implementer subagent (same one) fixes them and the reviewer reviews again, but the loop is capped. **Maximum `implement.max_review_cycles` code-quality review cycles per task** (same effective value as Stage 1's cap above — both stages read the same resolved number, which is what makes the `quick` path's `1 × cap` (vs. `full`'s `2 × cap`) worst-case-dispatch claim true).

Each cycle, compare the reviewer's Critical/Important finding ids against the previous cycle's set the way `/adev:build`'s BLOCK→revise loop does, using the convergence primitive `lib/loop-convergence.mjs` (`partitionBlockers` splits the two id sets into addressed / persistent / new; `evaluateStopCondition` turns that partition plus the cycles remaining into one verdict). Act on the verdict:

| Verdict | Action |
|---------|--------|
| `PASS` | No Critical or Important findings remain. Stage 2 passes; proceed to 2h. |
| `CONTINUE` | Findings were addressed (or this is the first cycle) and cycles remain. Decrement the remaining cycles and dispatch the implementer for another fix pass. |
| `NO_PROGRESS` | The reviewer returned the identical Critical/Important id set — the fix pass changed nothing the reviewer can see. Stop with `LOOP_NO_PROGRESS`. |
| `REGRESSED` | The fix pass introduced more new Critical/Important findings than it resolved. Stop with `LOOP_REGRESSED`. Preserve the work as-is (no rollback); the operator decides whether to revert. |
| `BUDGET_EXHAUSTED` | The third cycle ended with Critical or Important findings still open. Stop with `LOOP_BUDGET_EXHAUSTED`. |

**On any terminal non-PASS verdict, Stage 2 has NOT passed.** Do not fall through to 2h — the task is not marked complete, no `plan_task` `done` event is emitted, no governance gates run, and the next task is not started. Escalate through the existing blocker path from Step 2d: emit the `plan_task` `blocked` event and write execution state with `status: "blocked"`, `blockers` set to the outstanding Critical/Important findings, and `nextAction` set to the recommended fix.

What the operator sees is a halt naming the outcome, not a silent pass:

```text
Task <N> (<task-title>): code-quality review did not converge — LOOP_BUDGET_EXHAUSTED
after 3 cycles. Outstanding: cq-2 (Critical), cq-5 (Important).
The task is NOT marked complete and implementation has stopped here.
Fix the findings and re-run `/adev:implement --task <N>`, or run `/adev:recover`
if the fix loop is stuck.
```

Use the same message shape for `LOOP_NO_PROGRESS` and `LOOP_REGRESSED`, substituting the verdict and (for `LOOP_REGRESSED`) noting which findings are newly introduced.

This halt applies to every run, whoever invoked it: interactive, headless, scheduled, or a `/adev:build` step. It records its terminal state and returns without waiting for input, and when implement runs as a build step, the halt message is its `STEP_RESULT` with `status: BLOCKED`.

#### 2h. Mark Task Complete

After the review the task's depth requires passes (a task that stayed `lite` has none and arrives here from `lite-mode.md`), if `governance/gates.yaml` exists:
1. Read gates where `triggers` includes "post-task". A gate whose `triggers` include `post-implement` but not `post-task` is not a per-task gate: it runs once, after the last task, in Step 2-post. Running it here would run it once per task.
2. A gate that declares `paths` runs only when this task changed a matching file. When any selected gate declares `paths`, run `adev domain load-gates --module <module-slug> --changed-since <captured-base>` (the base captured before this task's dispatch) and log a gate with `applies: false` as "Skipped: <skip_reason>" instead of running it.
3. For each remaining deterministic gate with a non-empty argv `command`, run it. A gate that omits `kind` is `deterministic`, which is the documented default, so never require a literal `kind: deterministic`. A gate that omits `required` is `required: true`. If a required gate fails, the task fails. If a gate with `required: false` fails, log a warning.
4. `kind: probabilistic` → log "Skipped (requires platform runtime)". A deterministic gate with an empty, absent or non-argv `command` → log "Skipped: no runnable command — set it in governance/gates.yaml". Neither is spawned.
5. `approver_role` → log informational note
6. If `governance/gates.yaml` does not exist, skip governance gate checks.

Then, once the gates above pass (or there are none), finish the task in this order:
1. **Do NOT mutate plan file checkboxes.** The `- [ ]` markers in the plan file are authoring guides for human reviewers; they are not authoritative state and are never flipped by skills. Authoritative status lives in `currentState(spec).planTasks` (folded from `plan_task` events in the lifecycle log).
2. **Commit-per-task is MANDATORY.** Per `incremental-artifact-writes.spec.md` Integration Point 2, every plan task MUST produce exactly one git commit before the orchestrator moves on. The commit IS the checkpoint — if a later task fails or a session crashes mid-pipeline, the prior task's work is preserved in git history. Multi-task implementations with a single combined commit are forbidden; they defeat the recovery guarantee.
3. Emit a `plan_task` `done` event, AFTER the commit above (never before — the commit is the durable checkpoint): `adev report --type plan-task --spec <spec> --plan <plan> --task-id <id> --status done [--notes <1-line summary>] --model-tier capable --model <capable_model|none> [--model-reported <id>]`, with the model flags recording the implementer dispatch (Step 1 item 10). This is the **only** task-completion signal — the plan file itself is not modified.
4. **Record review-round provenance on both channels** (`review-provenance.spec.md`
   Output Contract A and B). For each review stage that ran on this task — `spec-compliance` and
   `code-quality` under `full`, `synthesized` under `quick`, and none for a task that stayed `lite`, whose
   commit carries no `Review-round:` trailer:
   - **Trailer.** Add one `Review-round: <stage>=<cycles>` line to this task's single
     commit, built by `buildReviewRoundTrailer(stage, cycles)` in
     `lib/lifecycle-state.mjs`. That helper is the **only** sanctioned producer of the
     line — never compose the text as prose. `cycles` counts reviewer dispatches
     **including the initial review**, so a stage that passed on first look records
     `=1`. Repeated `Review-round:` keys are legal, so two stages produce two lines. The helper
     rejects CR/LF, control/ANSI escapes, over-cap length, an out-of-enum stage, and any
     `cycles` that is not an integer >= 1; a rejection is never coerced into a written line.
   - **Event.** Emit one event per stage:
     `adev report --type review-round --spec <spec> --plan <plan> --task-id <id> --stage <s> --cycles <n> [--findings <m>] --model-tier capable --model <capable_model|none> [--model-reported <id>]`, with the model flags recording the stage's last reviewer dispatch (Step 1 item 10).
     Supply `--findings` only for `code-quality` (and `synthesized`), never for
     `spec-compliance` — step 2f mandates no stable finding-id convention, so distinct
     findings are not countable there. If a stage's cycle count is genuinely unknown
     (for example the run resumed mid-task after a crash), **omit the event for that
     stage** rather than guessing: absence reads as "not recorded", and a fabricated
     count would corrupt the corpus this record exists to create.
   Still record the specialist used (or "generic") and any concerns noted in the
   task report as before. Neither channel gates task completion: a failed
   observability write is a warning naming the task, not a task failure.
5. Move to the next task.
