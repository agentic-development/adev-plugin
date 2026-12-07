## Step 5: Write the Plan

### Incremental Authoring (.partial pattern)

Per `incremental-artifact-writes.spec.md`, plan files MUST be authored incrementally to `<plan-path>.partial` and atomically renamed to `<plan-path>` on completion. This protocol survives mid-stream API failures (issue-504) by checkpointing to disk frequently.

Cadence: one section (H2 boundary or coherent block) per append. The first authored chunk MUST begin with a `partial_schema: plan@1` marker placed in an HTML comment so it does not render in the final plan:

```markdown
<!-- partial_schema: plan@1 -->

# Implementation Plan: <Feature Name>

...
```

Section append order matches the plan header → File Structure → Context Packets → Parallelization → Task Summary → Review Notes → Task Structure → Quality Gates flow defined below. Each section, once written, is durable: a kill/crash mid-write leaves the prior sections on disk and only the in-flight section is lost.

**Runaway-write guard (PARTIAL_ARTIFACT_OVERSIZE).** Before each append, run `adev partial check-size --artifact <plan-path>` to verify the in-progress partial has not exceeded `partial_oversize_multiplier × expected` bytes (defaults: 3× max(prior plan size, 50 KB)). The verb exits 2 with `PARTIAL_ARTIFACT_OVERSIZE` when the cap is breached — treat that as a hard stop: do NOT continue appending, do NOT commit the rename, preserve the partial for inspection, and surface the error to the user. This protects against retry loops that re-write prior chunks instead of appending only the new section.

After writing the final Quality Gates section, commit the artifact via atomic rename. Use the CLI verb so the SKILL.md stays markdown-only per the `cli-driver-surface` charter — `adev artifact commit` refuses any source that doesn't start with YAML frontmatter, which the `plan@1` HTML-comment marker above never satisfies, so use `adev partial commit` instead (adev-plugin-eval-harness-xj3k.6):

```bash
adev partial inspect --artifact <plan-path>.partial   # sanity check before commit
adev partial commit --artifact <plan-path>.partial    # atomic rename to <plan-path> (Behavior 2)
```

`.plan.md` carries no frontmatter contract, so `commit` skips the frontmatter guard for this kind and only performs the rename plus lock cleanup. A non-zero exit means the rename did not happen — the `.partial` is left in place for inspection.

**Undeclared governance paths.** Right after the commit, list the governance and sensitive paths each task's body names but its `**Files:**` block does not declare:

```bash
adev plan check-declared --plan <plan-path> --json
```

It prints `{ tasks: [{ task_id, paths }] }` and always exits 0; it is advisory. For each reported path, edit the committed plan to add it to that task's `**Files:**` block when the task will edit it, and leave it when the body names it only as a reference. Do not re-run the check; Step 6 reviews the plan as edited. Declaring a sensitive path settles the task's depth at implement's provisional pass. A declared governance file is still reviewed when a `lite` task changes more than its bookkeeping; declaring it keeps the plan's file list honest, and the leg name (`declared-governance`) shows the plan expected it.

Lock coordination: acquire `<plan-path>.partial.lock` via `adev partial inspect` first (lock_exists must be false OR the lock must be owned by this process). On a stale lock (dead-owner, age > `lifecycle.partial_stale_seconds`), the helper auto-steals — see the spec's Behavior 6 for the full contract.

If `/adev:plan` is interrupted mid-section, the next invocation enters Step 0 Resume Detection and picks up from the last coherent H2 boundary.

### Plan Location

Save the plan adjacent to the spec:
- Spec at `.context-index/specs/features/<module>/<task>.md` gets its plan at `.context-index/specs/features/<module>/<task>.plan.md`
- Cross-cutting spec at `.context-index/specs/cross-cutting/<topic>.spec.md` gets its plan at `.context-index/specs/cross-cutting/<topic>.plan.md`

**Workspace-aware plan save location:** When in workspace-aware Spec Mode, the plan is saved in the workspace `.context-index/`, not in the target repo's `.context-index/`. This keeps workspace-level planning artifacts co-located with the workspace-level specs that produced them.

### Plan Document Header

Every plan starts with this header:

```markdown
# Implementation Plan: <Feature Name>

> **Methodology:** adev
> **Charter:** .context-index/specs/features/<module>/charter.md
> **Spec:** .context-index/specs/features/<module>/<task>.spec.md
> **Review:** <PASS|PASS_WITH_NOTES> (YYYY-MM-DD)
> **Platform:** <framework> <version>, <language>, <key deps>
> **Implementation mode:** <mode>

**Goal:** <One sentence describing what this builds>

**Architecture:** <2-3 sentences about the approach, referencing orientation and ADRs where relevant>

---
```

`<mode>` is the value resolved in Step 2 (`tdd`, `test-required` or `agent-default`).

### Scope Check

If the spec covers multiple independent subsystems that could be built and tested separately, suggest breaking into separate plans. Each plan should produce working, testable software on its own.

### File Structure Section

Before defining tasks, map out all files that will be created or modified:

```markdown
## File Structure

**Create:**
- `src/components/Dashboard.tsx` — Main dashboard component
- `tests/components/Dashboard.test.tsx` — Dashboard unit tests

**Modify:**
- `src/app/layout.tsx:15-20` — Add dashboard route
- `src/lib/api/index.ts:42-50` — Export new endpoint handler

**Reference (read, do not modify):**
- `.context-index/samples/component-sample.md` — Follow this pattern for component structure
- `src/components/ExistingWidget.tsx` — Follow this component's pattern for state management
```

Design units with clear boundaries. Prefer smaller, focused files. Follow existing codebase patterns. If the codebase uses large files, do not unilaterally restructure.

#### Workspace-Aware Repo-Relative File Paths

When in workspace-aware Spec Mode, file paths in the File Structure and Task Structure sections must be repo-relative:

- **When target-repo is a repo slug:** prefix all file paths with the target repo's path relative to the workspace root (e.g., `<repo-slug>/src/module.ts`). This makes paths unambiguous in a multi-repo workspace.
- **When target-repo is `workspace`:** paths are workspace-relative (relative to the workspace root directory).
- **Commit scope:** The commit scope in each task's commit step must include the target repo slug (e.g., `feat(<target-repo-slug>/<module>): ...`). When target-repo is `workspace`, use the workspace name as the scope prefix (e.g., `feat(<workspace-name>/<module>): ...`). Branch naming follows the same convention: `feat/<target-repo-slug>/<short-description>` or `feat/<workspace-name>/<short-description>` for workspace-scoped specs.

### Context Packet Section

After the file structure and before individual tasks, include a context packet manifest per task. This makes subagent context explicit and inspectable.

**Source-manifest-guided loading:** When the spec has a `source-manifest.files[]` in its frontmatter, use those files as the primary relevance signal for context packets:
1. **Primary implementation file** (from source-manifest): include in full — the implementer needs to see existing patterns.
2. **Test file** (from source-manifest): include function signatures only (`grep "^export\|^describe\|^it"`) — shows test structure without full content.
3. **Sibling specs' source-manifest files** (same module): include export signatures only (`grep "^export"`) — shows available APIs.
4. **ADRs referenced in spec**: include decision + rationale sections only, not full ADR.

When no source-manifest exists (new spec), fall back to: charter Dependencies table for module boundaries, sibling specs' source manifests for shared directory patterns, and orientation file for module placement.

```markdown
## Context Packets

### Task 1 Context
- Spec: `.context-index/specs/features/<module>/<task>.spec.md` (criteria 1-3)
- Charter: `.context-index/specs/features/<module>/charter.md` (capability: <name>)
- Source files: <from spec source-manifest.files[], full read for primary, signatures for siblings>
- Sample: `.context-index/samples/<pattern>-sample.md`
- ADR: `.context-index/adrs/<relevant-adr>.md` (decision + rationale only)
- Cross-cutting: `.context-index/specs/cross-cutting/<relevant>.spec.md`
- Boundary rules: `governance/boundaries.yaml` (rules affecting task files)
- Heuristics: <N> entries for module `<M>` (IDs: <id1>, <id2>, ...)

### Task 2 Context
- ...
```

Each packet entry lists the specific file AND the relevant section or criteria within it. `/adev:implement` assembles these packets before dispatching subagents and logs them to `.context-index/packets/` (gitignored) for debugging failed tasks. `/adev:recover` reads packets to diagnose root causes.

### Heuristics Section

If heuristics were loaded in Step 2, add a `## Heuristics` section to the plan after Context Packets and before Parallelization:

```markdown
## Heuristics

> These heuristics are a snapshot from plan generation for review convenience.
> At execution time, `/adev:implement` reads from the live heuristic store.

<rendered heuristic blocks from Step 2>
```

If no heuristics are available, omit this section entirely.

### Parallelization Hints

After context packets, annotate which tasks can run in parallel (no shared file dependencies):

```markdown
## Parallelization

- Group A (sequential): Task 1 → Task 2 (shared files)
- Group B (independent): Task 3 (no file overlap with Group A)
- Group C (independent): Task 4 (no file overlap with A or B)

Groups B and C can run in parallel with Group A.
```

This is informational for `/adev:implement --parallel` (future). Tasks within a group run sequentially; groups run concurrently.

**Group line grammar — required, not stylistic.** `lib/parallel/groups.mjs` parses each group line with a fixed grammar; deviating from it either drops the group silently or corrupts its member list. Each group line MUST be shaped exactly:

```
- Group <id> (independent|sequential): Task <n>[ → Task <n>]...
```

- `<id>` — one or more letters/digits (`A`, `B1`, ...).
- The parenthetical MUST be the literal word `independent` or `sequential` — nothing else (no "the two run in parallel", no extra qualifiers, no synonyms). A group whose parenthetical is anything else is dropped and reported as a parse warning rather than scheduled.
- Each task reference MUST be the literal word `Task` followed by an id starting with a digit (`Task 1`, `Task 3.1`, `Task 8b`) — dotted sub-parts and a single trailing letter are allowed, but the id must start with a digit so free-flowing prose words are never mistaken for a task reference.
- Trailing prose after the task list (rationale, file names, notes) is fine and is ignored by the parser — but do not put additional `Task <n>` references inside that prose unless they really are members of the group, and do not end a task list with punctuation attached to the last id (`Task 6.` parses as task `6`, not `6.`, but keep the task list itself terse rather than folding a full sentence in immediately after the last arrow).
- One group per line. A task that runs alone and unordered relative to every group (e.g., "runs last") does not belong in this grammar at all — say so in prose outside the `- Group ...` lines rather than inventing a line the parser will not recognize.

### Task Summary Table

After the Parallelization section, emit a `## Task Summary` table that provides a quick-glance overview of all tasks. This is the first thing users and `/adev:implement` see before the detailed task sections.

```markdown
## Task Summary

| # | Title | Complexity | Strategy | Depends On | Files |
|---|-------|-----------|----------|------------|-------|
| 1 | ADR for dotenvx dependency | small | unit | — | 2 create, 1 modify |
| 2 | parseInfraRequirements | medium | unit | — | 1 create, 1 modify |
| 3 | dotenvx env file loading | medium | unit | Task 2 | 0 create, 2 modify |
| 4 | Env var presence checks | small | unit | Task 2 | 0 create, 2 modify |
```

**Column definitions:**
- **#** — sequential task number
- **Title** — short task name (from `### Task N: <title>`)
- **Complexity** — small / medium / large (from spec's Actionable Task Map or inferred from file count and description)
- **Strategy** — test strategy assigned to this task
- **Depends On** — task dependencies (from `Depends on:` annotation) or `—` if none
- **Files** — count of files to create and modify

This table is always emitted, regardless of project complexity or strategy configuration.

### Task Sizing

Size each task before writing it. Split it when either holds:

- **Its `**Files:**` block lists more than 5 non-test files.** Paths under `.context-index/` are not counted, so declaring a governance file never pushes a task over the limit. The plan reviewer flags the same limit.
- **It changes behavior that more than 8 existing tests assert.** Each of those tests must be updated in the same task, so the suite stays green at that task's commit, and that update is work of its own size. In one measured plan, a task that reordered validation checks had to update about 15 existing tests and took as long as the other five tasks combined. Before writing the task, search the test tree for the function, message, or error code it changes to estimate the count. Split the behavior change itself into steps that each break fewer tests. Do not split off the test updates into a later task: that leaves the suite red at the first task's commit.

A task labelled `large` that meets neither condition carries a `**Why not split:**` line saying what keeps it whole. If no reason holds, split it.

**Declare governance edits.** A task that updates its own spec, a charter, an ADR, another spec, `manifest.yaml` or any file under `governance/` declares that file in its `**Files:**` block. A closing task that brings the spec in line with the code is the usual case.

**Machine-dependent fixtures.** Some tests compare against a recorded value that depends on the machine: computed styles, font metrics, screenshots or visual snapshots, OS-specific paths or line endings, locale, or timezone. A task with such tests carries a `**Fixture platform:**` line naming where the fixture is recorded (the CI Linux container unless the project names another), and its steps record the fixture there from the start. A fixture first recorded on the author's machine fails on CI and has to be recorded a second time.

### Review Notes Section

When Step 1's `adev review-notes show` returned a non-empty `warnings` list (a `PASS_WITH_NOTES` review), emit a `## Review Notes` section immediately after the Task Summary. This is how PASS_WITH_NOTES warnings are resolved: in the plan, by the tasks that already touch the cited text, not by another revise-and-review round on the spec. Omit the section when `warnings` is empty.

```markdown
## Review Notes

> Carried forward from the PASS_WITH_NOTES review (`<path to .review.md>`). Each open
> warning is assigned to the first task that touches the spec section it cites.

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| SA-1 | Error row names no exit code for the unreadable-store case | Error Cases | Task 3 |
| SEC-1 | Path containment is not re-asserted for the new `--out` flag | behaviors-3 | Task 2 |
| CON-1 | "floor warning" vs "floor-bypass warning" naming mismatch | — | unassigned — address in Task 1 |
```

One row per warning, in the order the verb returned them:

- **ID** — the warning's `id`; `(no ID)` when it is `null`.
- **Warning** — one line, from `summary`. Do not paste the reviewer's full finding; the `.review.md` stays the record.
- **Cited section** — the warning's `section`, or `—` when it is `null`.
- **Assigned to** — the **first task** (lowest task number) whose work touches that spec section: its Context Packet `Spec:` line cites the section or its criteria, or its files implement the behavior the section describes. When `section` is `null`, or no task touches the section, write exactly `unassigned — address in Task 1`.

For every assigned warning (including the `unassigned` ones, which belong to Task 1), add `- Review notes: <IDs> (see ## Review Notes)` to that task's `### Task N Context` packet, so `/adev:implement` dispatches the task with the warnings it owns.

The section is written during authoring, before Step 7 emits the `plan_task` `pending` events, so it is part of the immutable plan rather than a later edit (see `lib/plan-immutability.mjs`). A warning resolved during implementation is recorded on that task's lifecycle events and commit, never by editing this table afterwards.

### Strategy Assignment

For each task, resolve its test strategy via the CLI, passing the task's file paths:

```bash
adev test-policy strategy --files <comma-separated task file paths> --spec <spec-path>
```

It prints `{ strategy_id, source, confidence, profile_path, warnings }`; write `strategy_id`, `source` and `confidence` into the task's `**Strategy:**` line. The verb applies this priority chain (shown for reference; do not re-derive it):

1. Check if the parent spec declares `test_strategy` in its YAML frontmatter → use it (source: spec-declared, confidence: high)
2. Check if `manifest.yaml` has a `test_strategies` entry whose path globs match the task's file paths → use it (source: manifest, confidence: high)
3. Auto-detect from the task's file paths using `lib/test-strategies/detection.mjs` → use the detected strategy (source: detected, confidence from heuristic)
4. Default to `unit` (source: fallback, confidence: high)

Include the resolved strategy in each task's metadata. If any task uses a non-unit strategy, append a **Strategy Summary** section after the task list:

```markdown
## Strategy Summary

| Strategy | Tasks | Source |
|----------|-------|--------|
| unit | 3 | fallback |
| schema | 2 | manifest |

⚠ Low confidence assignments:
- Task 4: strategy=visual (detected, medium confidence) — verify before proceeding
```

Omit this section entirely when all tasks resolve to `unit` (backward compatible — no noise for projects not using test strategies).

### Granularity Assignment

Resolve granularity **once for the whole plan**, not per task, via the CLI:

```bash
adev test-policy show [--module <module-slug>]
```

It prints the effective policy, including `granularity` (`per-task` | `per-behavior` | `per-spec`) and `granularity_source`.

It resolves from static configuration only — no routing input — in priority order: a
`modules[].test_policy.granularity` override for the task's module (source: module), then
`test_policy.granularity` in `manifest.yaml` (source: manifest), then the domain
`test-config.yaml` default (source: domain), then the built-in fallback `per-behavior`
(source: fallback).

The resolved granularity governs how each task's `**Tests:**` field is emitted:

- **`per-task`** — one new suite path per task (the previously shipped, unchanged behavior):
  every task's `**Tests:**` field names its own new suite.
- **`per-behavior`** (the fallback default) — one suite path per spec behavior statement, so
  several tasks implementing the same behavior share a single suite. Use `resolveSuitePath()`
  (`lib/test-strategies/suite-path.mjs`) per task to check whether the behavior it implements
  is already covered: when it is, the `**Tests:**` field references the existing suite and the
  task instruction reads "extend `<path>`" instead of "create"; when it is not yet covered,
  the field proposes a new suite path and the instruction reads "create `<path>`".
- **`per-spec`** — one suite path for the whole spec, shared by every task the spec produces.
  `resolveSuitePath()` resolves the same way against the spec's canonical suite path: "create"
  for the first task that produces it, "extend" for every task after.

Granularity governs only the `**Tests:**` field. Independent of granularity, every task carries its own **Files:** block (the per-task format under Task
Structure below, unconditionally emitted by `/adev:plan`) — this requirement does not vary by granularity, so
newly authored plans always give depth resolution (owned by `/adev:implement` at
test-authoring time) its path inputs.

### Infrastructure Requirements Section

After the Strategy Summary (or in its place when no non-unit strategies exist), check whether the plan needs a `## Test Infrastructure Requirements` section.

**Emission trigger (either condition):**
- The spec frontmatter contains `infra_requirements:` (regardless of strategy), OR
- One or more tasks are assigned a non-unit strategy

When all tasks are `unit` AND the spec has no `infra_requirements:` field, skip this section entirely (backward compatible — no noise for pure unit-test tasks).

**Derivation:**
For each non-unit task (or for all tasks when `infra_requirements:` is in spec frontmatter):
1. Read `infra_requirements:` from spec frontmatter — **if present, use as authoritative source and skip auto-detection (skip step 3)**
2. Otherwise, auto-detect from task file paths using file-globbing heuristics (e.g., files under `src/adapters/aws/` → AWS credentials likely needed; task paths matching `**/s3-client.*` → AWS S3 credentials likely needed). Detection uses file globbing only — no import scanning or content parsing.
3. Deduplicate requirements across tasks, grouped by external system.

When auto-detection confidence is `low`, prepend an advisory: "⚠ Infrastructure requirements auto-detected with low confidence — review and confirm before proceeding."

When `infra_requirements: unknown` is in spec frontmatter, emit `PLAN_INFRA_UNKNOWN` for all tasks in the spec.

**Section format:**

~~~markdown

