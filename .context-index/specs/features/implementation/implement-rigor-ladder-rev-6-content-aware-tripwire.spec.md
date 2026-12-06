---
partial_schema: implement@1
charter: implementation
kind: skill
status: implemented
risk_level: medium
revision: 3
charter-revision: 1
amends: .context-index/specs/features/implementation/implement-rigor-ladder.spec.md
target-revision: 6
created: 2026-12-06
updated: 2026-12-06
adr: .context-index/adrs/0020-implement-rigor-ladder.md
relates-to:
  - .context-index/research/spec-risk-level-vs-routing-classification.md
  - .context-index/specs/features/implementation/implement-rigor-ladder-rev-5-ev1-release-replay.spec.md
  - .context-index/specs/features/test-strategies/test-depth-policy.spec.md
source-manifest:
  sha: "32a7806"
  files:
    - .context-index/adrs/0020-implement-rigor-ladder.md
    - .context-index/governance/sensitive-paths.yaml
    - .context-index/specs/features/agent-reliable-state-artifacts/lifecycle-event-log.spec.md
    - .context-index/specs/features/test-strategies/test-depth-policy.spec.md
    - docs/cli-reference.md
    - docs/concepts.md
    - docs/governance.md
    - lib/cli/implement.mjs
    - lib/implement/review-depth.mjs
    - lib/lifecycle-state.mjs
    - lib/test-strategies/sensitive-paths.mjs
    - skills/implement/graduated-review-depth.md
    - skills/implement/references/lite-mode.md
    - skills/implement/references/steps/step-2-per-task-loop.md
    - skills/validate/SKILL.md
    - skills/validate/references/report-format.md
    - tests/evals/implement-rigor-ladder/fixture-nonconvergent/README.md
    - tests/evals/implement-rigor-ladder/fixture-nonconvergent/inventory.plan.md
    - tests/evals/implement-rigor-ladder/fixture-nonconvergent/preseed/task-1/src/auth/sku-allowlist.mjs
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/README.md
    - tests/evals/implement-rigor-ladder/fixture/README.md
    - tests/evals/implement-rigor-ladder/release-replay-metrics.mjs
    - tests/evals/implement-rigor-ladder/replay-distribution.mjs
    - tests/evals/implement-rigor-ladder/results/distribution.json
    - tests/evals/implement-rigor-ladder/run-ab-eval.mjs
    - tests/lib/implement/classify-undeclared-path.test.mjs
  computed-at: "2026-12-06T16:08:36.685Z"
---

# Amendment: Skill Spec: Implement Rigor Ladder (lite / quick / full) (targeting rev 6)

> This spec **amends** `.context-index/specs/features/implementation/implement-rigor-ladder.spec.md` targeting revision 6.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.

## Amendment Rationale

The base BEH-7 tripwire escalates a finished `lite` task to `quick` whenever it touched a path outside its declared `Files:` set that is not exempt (`scope-mismatch`). It is the most frequent escalation in practice and the least productive one. Evidence, from `.context-index/research/spec-risk-level-vs-routing-classification.md`:

- **Frequency on real runs.** `scope-mismatch` was the only floor leg on 41% of final-pass decisions in this repository (31 of 76) and 91% in fde-readiness-kit (39 of 43). Projects pinned below 0.28.2-next.1 escalate to `full`, not `quick`, because they predate the lite cap. All 110 logged `scope-mismatch` final passes across the three projects resolved `full`.
- **Yield.** Where the forced review ran, it sent work back in 2 of 10 tasks.
- **Replay (EV-5 corpus, 456 matched tasks, 343 provisionally `lite`).** 67 tasks tripped, 65 by `scope-mismatch` alone. Of those 65:
  - 45 touched only ordinary source paths outside the declared set, typically one file: `lib/cli/**`, `skills/**`, provider mirrors, `cli/index.mjs`.
  - 20 tripped on the never-exempt `.context-index/` and `*.spec.md` shapes. Reading the commits behind them:
    - 4 were test fixtures that carry their own `.context-index/` directory;
    - 6 were lifecycle bookkeeping: spec `status`/`source-manifest` stamps, charter status columns, `drift_detected` flags, the spec's own review and routing artifacts;
    - 4 were refreshed measurements or research notes;
    - 1 was a charter wording change;
    - 5 were edits a reviewer should see: contract amendments to other specs (including a behavioural contract widened inside a `fix(...)` commit), an ADR changed from Proposed to Accepted, and a new `manifest.yaml` section.

An undeclared path tells us the plan's file list was incomplete. That is a planning-accuracy signal, not a risk signal. `lite` already accepts unreviewed edits to declared production files, and the risk of an edit does not depend on whether its path was listed. Risk is carried by the `sensitive-path` and `boundary` legs, which stay as they are. `/adev:validate` still runs over the whole change, and its spec-compliance check already covers the diff of every `lite` task (base BEH-10).

The `.context-index/` exclusion exists for a different reason: integrity. An agent must not move its own goalposts by editing contracts, decisions, gate state or project configuration during implementation without a reviewer seeing it. That concern is real, but the shape-based rule cannot separate a contract change from a status stamp, so most of its escalations were noise.

Removing `scope-mismatch` also removes the only check that caught undeclared edits to code-execution surfaces outside the sensitive list, such as git and agent hooks. Those surfaces go into the sensitive-path set instead, where they escalate whether declared or not.

This amendment therefore:
1. drops the generic `scope-mismatch` escalation, recording undeclared paths of a task that stays `lite` as an advisory instead;
2. replaces the blanket `.context-index/` and `*.spec.md` exclusion with a content-aware `governance-artifact` leg, keeping today's exact exemption for the spec's own lifecycle log and nothing wider;
3. keeps undeclared symlinks escalating, and adds gitlinks, under a `special-entry` leg;
4. adds unambiguous hook and agent-settings locations to the built-in sensitive paths, and this repository's plugin `hooks/**` to its configured sensitive paths.

The decisions behind it are recorded as an amendment to ADR 0020.

## Behavioral Delta

### Behavioral Delta: BEH-7

- **BEH-7** — **When** a `lite` task finishes, before its commit **then** the orchestrator runs `adev implement resolve-depth --spec <spec-path> --plan <plan-path> --task-id <id> --pass final --run-base <run_base> --base-sha <dispatch-time snapshot> [--tier <t>] [--lite]`, with `--tier` and `--lite` as the operator typed them.
  - **Inputs.** These are unchanged from the base:
    - Governance inputs come from `--run-base`, and `--base-sha` is only the diff range.
    - `--plan` is a required flag of the verb, so the plan path is always present on the final pass.
    - Touched records come from `computeTouchedFiles`. Each record has `path`, `status` (`A`/`M`/`D`/`T`), `mode`, `src_mode` and `dst_sha`.
    - Output Contract K's `excludeOwnLifecycleLogTouch` still removes exactly one record before any rule below runs: a status-`M` touch to the current spec's own `.context-index/lifecycle-state/<slug>.jsonl`, where `<slug>` comes from `slugFromSpec`. Nothing wider is excluded, and this amendment adds no other exemption under `.context-index/`.
    - Gitignored files cannot enter the commit, so they reach only the `sensitive-path` and `boundary` legs. Examples are `.context-index/packets/` and `.context-index/sessions/`.
  - **`sensitive-path` or `boundary`.** These are unchanged from the base:
    - They are evaluated on every touched path, declared or not, under the lite cap.
    - They are evaluated whatever the record's status, `T` included.
    - The sensitive set gains the entries in "Sensitive paths (delta)".
  - **Undeclared paths.** Every touched record whose path is outside the declared set is classified by the first rule below that matches it. Declared paths are subject only to the `sensitive-path` and `boundary` legs. The declared set is read from the plan as in the base. An edit to the plan file is itself a context-index path that rule 3 escalates, so a task cannot widen its own declared set unseen.
    1. **Special entry → `special-entry` leg.** The record's `mode` is `120000` (symlink) or `160000` (gitlink). For a deleted record, `src_mode` is checked instead.
    2. **Malformed path → `governance-artifact` leg.** Any of the following makes a path malformed:
       - a leading `/`;
       - an empty, `.` or `..` segment;
       - any C0 or C1 control character or DEL;
       - a length over 512 bytes of UTF-8.

       This rule fails closed, and a malformed path is never listed.
    3. **Context-index path → classified by content.** This covers any path with a segment that lowercases to `.context-index`, except under the repository-root `tests/`. That includes the root context index and nested ones, such as a monorepo package's. "Exact path" below means byte-equality of repo-relative, `/`-separated paths.
       - **Bookkeeping-only edit → no leg, not listed.** The record's status is `M`, its path is one of the following, and its change from the base blob to the record's `dst_sha` blob is bookkeeping-only for that path, as defined below:
         - the implemented spec (exact path);
         - the `charter.md` in the implemented spec's directory (exact path);
         - any other `*.spec.md`, for which only the `drift_detected` change is allowed.
       - **Research and hygiene records → advisory.** The path is under that context index's `research/`, `hygiene/blockers/` or `hygiene/recoveries/`. It gets no leg and is listed under the listing rule below.
       - **Anything else → `governance-artifact` leg.** This includes:
         - any spec or charter body change, including the implemented spec's;
         - a `revision:` change;
         - an added, deleted or type-changed spec or charter;
         - the run's plan file;
         - the implemented spec's `.review.md`, `.validate.md` and `.blockers.md`, and the plan's `.routing.json`, whether added, modified or deleted;
         - any `lifecycle-state/` record other than the one Output Contract K excludes;
         - `constitution.md`, `manifest.yaml`, `product.md`, `platform-context.yaml`;
         - anything under `adrs/`;
         - any other context-index path.

         `.context-index/governance/**` is also a built-in sensitive path, so it carries both legs.
    4. **Ordinary exempt path → no leg, not listed.** `isTripwireExempt()` or the regenerated-provider-mirror rule exempts it. The tests, docs, test-file and README rules are unchanged from the base. Under the repository-root `tests/`, a `*.spec.md` or a `.context-index` segment is exempt like any other test file. This is the test-fixture case.
    5. **Any other undeclared path → advisory.** It gets no leg and is listed under the listing rule below. A provider-mirror path that is not an exact regeneration falls here, where the base gave `quick`. The mirror-sync test and validate's diff coverage still apply to it.
  - **Bookkeeping-only edit.** The edit qualifies only if all of the following hold.
    - **Reads.** Both versions are read from git objects, never from the working tree:
      - the base version is `git show --end-of-options <base-sha>:<path>`;
      - the new version is `git cat-file blob <dst_sha>`.

      `<path>` is taken only from the touched record, after rule 2 has passed it. Both shas are validated as 40- or 64-character lowercase hex before use (`INVALID_COMMIT_ID`). Every git call takes an argv array, with no shell.
    - **Frontmatter.** Both versions start with a `---` frontmatter block that closes with `---`. A top-level key block is a line at column 0 of the form `<key>:`, plus the indented lines that follow it. Any key block other than the four below that differs disqualifies the edit, `revision` included.
      - **`status`** may change only in the implemented spec, and only from `review-passed` to `implemented`. `SPEC_STATUSES` has no `implementing` value, so no other spec status change qualifies.
      - **`source-manifest`** may change, be added or be removed only in the implemented spec.
      - **`updated`** may change, be added or be removed only in the implemented spec.
      - **`drift_detected`** may be added, or changed to `true`, in any spec. It may never be removed or set to anything else.
    - **Body.** Everything after the closing `---` is byte-identical, with one exception for the implemented spec's `charter.md`:
      - Its body may differ only in markdown table rows whose table header has a cell reading `Status` (trimmed, case-insensitive).
      - The old and new bodies have the same number of lines.
      - Each changed line, paired by position, is a row of such a table whose cells are identical except the `Status` cell.
      - Each `Status` change is forward: old value one of `specified`, `review-passed`, `planned` or `implementing`; new value `implementing` or `implemented`; and new differs from old.
    - **Fail-closed reads.** Any of the following makes the edit not bookkeeping-only, so it escalates as `governance-artifact`:
      - a failed git read;
      - an invalid sha;
      - missing or unterminated frontmatter;
      - a charter table whose header cannot be found.
  - **Result.** The tripwire's depth is decided by the set of holding legs. Legs are recorded in `floor_legs`, as `scope-mismatch` was. ADR 0020's suggested separate `tripwire_legs` field is not adopted here; the ADR 0020 amendment records that choice.

    | Holding legs | Depth | `floor_cap` |
    |---|---|---|
    | none | `lite` | `null` |
    | only `governance-artifact` and/or `special-entry` | `quick` | `null` |
    | `sensitive-path` and/or `boundary`, with or without the two new legs | `quick` | `quick` |
    | any of `routing` or `critical-finding` | `full` | as the base sets it |

    The lite cap (`LITE_CAP_LEGS`) is unchanged: it names `boundary` and `sensitive-path`, which yield `quick` with `floor_cap: quick` under `lite` authorization. The two new legs are tripwire-only legs that `liteTripwire` itself maps to `quick`. They never reach `resolveFloor` and never produce `full`. Only `routing` and `critical-finding`, the legs the base says cannot hold for a `lite` task in practice, make a tripwire escalation `full`.

    The `scope-mismatch` leg no longer exists. On escalation the verb's output is unchanged from the base: `escalated_from: lite`, `source: lite-tripwire`, `floor_legs`, and a `LITE_TRIPWIRE_ESCALATED` warning naming the task and legs.
  - **Listing rule and advisory output.** This applies only when the task's final depth is `lite` and at least one path fell under rule 3's advisory or rule 5.
    - `undeclared_count` is the number of such paths.
    - `undeclared_paths` lists, sorted, at most 20 of them. A path is listed only when it contains none of `|`, backtick, `<`, `>`, `[`, `]`, or the two-character sequence `, ` (comma then space). Such a path is counted but not listed, so it can never break or forge the validate row. It stays `lite` because the character is not a risk signal: Next.js route folders such as `app/[id]/` are common.
    - The verb's JSON output and the final-pass `review_depth_resolved` event carry both keys.
    - The verb also returns a `LITE_UNDECLARED_PATHS` warning naming the task and the count. The orchestrator echoes it to the transcript, as it does `LITE_TRIPWIRE_ESCALATED`.
    - This is not an escalation. `floor_applied` and `floor_legs` are unaffected, and the task keeps `source: lite-grant`.
    - A task that escalates carries neither key, because its reviewer sees the whole task diff.

### Sensitive paths (delta)

- **Built-in.** `DEFAULT_SENSITIVE_PATHS` in `lib/test-strategies/sensitive-paths.mjs` gains four root-anchored entries:
  - `.githooks/**`
  - `.husky/**`
  - `.claude/settings*.json`
  - `.claude/hooks/**`

  These are git and agent hook locations, where code runs outside the task's own process. They match nothing else, so every project can carry them without false positives.
- **Not built-in.** A bare `hooks/**` is not added to the built-in list, because it would also match ordinary application folders, such as a React project's `hooks/`.
- **This repository.** It adds `hooks/**` (the plugin's hook scripts and `hooks/hooks.json`) to `.context-index/governance/sensitive-paths.yaml` as a configured entry.
- **Effect.** Like every sensitive path, these entries take effect in three places:
  - the provisional pass denies `lite` with `floor:sensitive-path` when a task declares one;
  - the BEH-7 tripwire escalates a `lite` task that touches one, under the lite cap;
  - the test-depth floor raises such a task to `thorough`.
- **Cross-charter reach.** The built-in set is owned by `test-depth-policy.spec.md` (charter `test-strategies`), and adding to it changes `/adev:write-test` and `adev test-policy` defaults for every project. This amendment makes that change deliberately, and declares it:
  - `test-depth-policy.spec.md` is listed in `relates-to:`;
  - `test-depth-policy.spec.md` gets an in-place note (see "Superseded clauses and cross-spec amendments");
  - the change is recorded in the ADR 0020 amendment.

  The set's semantics, the floor rule and the configured-entry mechanism are unchanged; only four patterns are added.
- **Residual risk.** `.mcp.json`, provider configuration files and dependency manifests are not added. See Out of Scope.

### BEH-10 (delta)

`adev implement lite-report --spec <spec-path>` gains an `undeclared` list. It holds one entry `{ task_id, count, paths }` for each task that meets both conditions:
- the base rule counts it as `lite`, because its latest final-pass event in the window has `depth: lite`;
- that event carries `undeclared_count`.

**Read path.** The verb reads `undeclared_count` and `undeclared_paths` directly from that raw `review_depth_resolved` event, the same event the base rule already reads. It does not use the `reviewDepthResolutions` projection, so no fold drops the keys, and no projection changes. The window and the latest-event rule are unchanged from the base.

**The advisory line.** It has one exact format:

`<task_id> touched <count> undeclared path(s) without per-task review: <paths>`

- `<paths>` is the listed paths joined with `, `.
- When fewer paths are listed than `count`, the line ends with ` (+<n> not listed)`.

**Who renders it.**
- **Text mode** of the verb prints that line once per entry.
- **`/adev:validate`** keeps its existing Step 0b call, `adev implement lite-report --spec <spec-path> --json`, and builds one advisory row per `undeclared` entry from the JSON fields, in the same format. It does not escape or rewrite the paths, which BEH-7's listing rule has already restricted. It omits the rows when the list is empty or the call failed.
- **The row format** is specified in `skills/validate/references/report-format.md`, beside the existing "implemented without per-task review" row.

Validate's spec-compliance check covers every undeclared path, listed or not, as part of the `lite` task's diff. Base BEH-10 already requires this coverage.

### Output Contract (delta)

- **`lib/implement/review-depth.mjs`**
  - **New export: `classifyUndeclaredPath(record, ctx)`.**
    - Returns `{ class: 'exempt' | 'advisory' | 'governance-artifact' | 'special-entry', listable: boolean }` for one touched record outside the declared set. It applies the BEH-7 rules in order. `listable` is the listing rule's character check.
    - `ctx` holds `projectRoot`, `baseSha`, `specPath` (may be null), `planPath`, the declared set, the touched-record map, and the mirror generator, as `isRegeneratedProviderMirror` already takes it.
    - Reads go through `git show --end-of-options` and `git cat-file blob`, as argv arrays.
    - Frontmatter is parsed by top-level key blocks with string operations only, with no YAML dependency.
    - Its only runtime caller is `liteTripwire()`. `replay-distribution.mjs` also calls it, offline.
    - When `specPath` is null, the implemented-spec and implemented-charter cases match nothing, so those files escalate.
  - **`isTripwireExempt(path, mode)`** keeps its tests, docs, test-file and README rules.
  - **`isNeverExempt`** narrows to special entries (`120000`, `160000`) and malformed paths. A `.context-index` segment or a `*.spec.md` basename no longer blocks the exemption; context-index handling moves into `classifyUndeclaredPath`, which runs first.
  - **`liteTripwire()`**
    - It drops the `scope-mismatch` branch.
    - It maps the `governance-artifact` and `special-entry` legs to `quick` itself, per the BEH-7 Result table. It neither adds them to `LITE_CAP_LEGS` nor passes them to `resolveFloor`.
    - It returns `undeclared_count` and `undeclared_paths` only when it resolves `lite`.
  - **`resolveImplementReviewDepth`** gains a `plan: { planPath }` input. Only the final-pass tripwire reads it. The provisional pass and `provisionalResolverInputs` are unchanged.
- **`lib/cli/implement.mjs`**
  - **`resolveDepthPass`.** On the final pass it:
    - passes its existing `planPath` (from the required `--plan`) to the resolver;
    - adds `undeclared_count` and `undeclared_paths` to its `reportReviewDepthResolved` call when the resolver returns them. That call lists its fields explicitly, so this is a code change, not a pass-through;
    - carries the same two fields in its JSON output, along with the `LITE_UNDECLARED_PATHS` warning.
  - **`lite-report`** adds the `undeclared` list, read from the raw final-pass event, and its text-mode lines (BEH-10 delta).
- **`lib/lifecycle-state.mjs`**
  - `REVIEW_DEPTH_RESOLVED_KEYS` gains the optional keys `undeclared_count` and `undeclared_paths`.
  - `reportReviewDepthResolved` validates them when present, and throws `EVENT_SCHEMA_INVALID` when any of these checks fails:
    - `undeclared_count` is a positive integer, at least the length of `undeclared_paths`;
    - `undeclared_paths` is an array of 0–20 strings;
    - each string is non-empty and at most 512 bytes;
    - no string has a leading `/`, or an empty, `.` or `..` segment;
    - no string contains a C0, C1 or DEL character, any of `|`, backtick, `<`, `>`, `[`, `]`, or `, `.

    It refuses rather than escapes, the same discipline as `buildReviewRoundTrailer`. `floor_legs` values are not an enumerated set in this validator, so the new leg names need no change there. `lib/diagnostics/event-schemas.mjs` lists only required fields for this event, and both new keys are optional, so it is unchanged.
- **`lib/test-strategies/sensitive-paths.mjs`** gains the four built-in entries. `.context-index/governance/sensitive-paths.yaml` gains `hooks/**` for this repository.
- **Skill text and docs**
  - `skills/implement/references/lite-mode.md`: names the advisory and the two new legs, and echoes `LITE_UNDECLARED_PATHS`.
  - `skills/implement/graduated-review-depth.md` and `skills/implement/references/steps/step-2-per-task-loop.md`: replace the `scope-mismatch` tripwire text with the new legs.
  - `skills/validate/SKILL.md`: Step 0b builds the undeclared rows from the `--json` `undeclared` list. The call itself is unchanged.
  - `skills/validate/references/report-format.md`: the undeclared row format.
  - `docs/concepts.md` (line 121) and `docs/cli-reference.md` (lines 727 and 736): replace the `scope-mismatch` tripwire text with the new legs and the advisory.
  - `docs/governance.md` (lines 231–234): adds the four built-in sensitive entries.

  Provider mirrors are regenerated with `node scripts/sync-provider-skills.mjs`, not hand-edited.
- **Governance.** ADR 0020 gains an "Amendment (revision 6)" section, in the pattern of its revision-4 amendment. It records:
  - the removal of `scope-mismatch`;
  - the content-aware `governance-artifact` leg replacing the never-exempt `.context-index/` and `*.spec.md` shapes;
  - that no `.context-index/` exemption exists beyond Output Contract K;
  - the `special-entry` leg;
  - the choice to keep tripwire legs in `floor_legs`;
  - the hook entries in the sensitive set, with their cross-charter reach;
  - the residual risk named in Out of Scope.

### Superseded clauses and cross-spec amendments

Each clause below is superseded by this amendment.

- **Amended specs** (the base, rev-5 and graduated-review-depth rev-13) stay immutable, per ADR 0009 §8. Their supersession is carried here and linked through `amends:` and `relates-to:`, never by editing them.
- **Other documents** gain a one-line note naming this amendment beside the clause. That means ADR 0020, `lifecycle-event-log.spec.md` and `test-depth-policy.spec.md`; for ADR 0020 the note is its amendment section.

| Document | Clause | Superseded by | In-place note |
|---|---|---|---|
| `implement-rigor-ladder.spec.md` | BEH-4: "`scope-mismatch` … survives only as the `lite` tripwire in BEH-7" | BEH-7 here: `scope-mismatch` no longer exists | no (immutable base) |
| `implement-rigor-ladder.spec.md` | BEH-4, BEH-5 and the Output Contract: "The event's key set is unchanged", "`REVIEW_DEPTH_RESOLVED_KEYS` is unchanged" | Two optional keys, `undeclared_count` and `undeclared_paths` | no (immutable base) |
| `implement-rigor-ladder.spec.md` | BEH-7 (whole) and its acceptance criterion; the Output Contract's `isTripwireExempt` description; the Failure Modes rows "undeclared, non-exempt path" and "edits a `*.spec.md`, a path under `.context-index/` … or a symlink" | BEH-7, the Output Contract and Failure Modes here | no (immutable base) |
| `implement-rigor-ladder.spec.md` | EV-1 threshold "The tripwire fires on its target task in every `lite` run" | EV-1 here | no (immutable base) |
| `implement-rigor-ladder-rev-5-ev1-release-replay.spec.md` | Task 5's role `tripwire-target`; its `lite` arm cell "`lite`, then `quick` at the final pass"; the paragraph "A new undeclared source file … does escalate it. That is the tripwire working as specified"; the threshold "Task 5's tripwire fires in every `lite` run" | EV-1 here: Task 5 is an undeclared target and stays `lite` | no (immutable amendment) |
| `graduated-review-depth-rev-13-rigor-ladder.spec.md` | "`scope-mismatch` survives only as the `lite` post-task tripwire", including that a sensitive or boundary path escalates it; item J's "key set unchanged" | BEH-7 and the Output Contract here. The sensitive and boundary legs stand on their own | no (immutable amendment) |
| `lifecycle-event-log.spec.md` | The closed key allow-list for `reportReviewDepthResolved` (`plan`, `task_id`, `pass`, `depth`, `source`, `floor_applied`, `floor_legs`) | The allow-list gains the two optional keys, validated as specified in the Output Contract | yes |
| `test-depth-policy.spec.md` | The built-in `DEFAULT_SENSITIVE_PATHS` set | Four added entries (Sensitive paths delta) | yes |
| ADR 0020 | Decision item 3's undeclared-file escalation; the note "`*.spec.md`, `.context-index/`, symlinks … stay never exempt" | The revision-6 amendment section | yes (the section) |

### Evaluation (delta)

- **Harness classification (`classifyTasks` in `run-ab-eval.mjs`).** The tripwire-target rule splits in two. The rules below are applied in this order.
  1. **tripwire-target.** The task body names a backticked path that its `**Files:**` block does not declare, and that path matches the effective sensitive set. The task is expected to resolve `lite`, then `quick` at the final pass, through the `sensitive-path` leg under the lite cap.
     - The effective set is the one `classifyTasks` already builds: `effectiveSensitivePaths(loadConfiguredSensitivePaths(fixture.seed))`. That is the built-ins plus the seed's `sensitive-paths.yaml`, so the hono fixture's configured entries and the nonconvergent fixture's built-in `**/auth/**` are both covered.
  2. **undeclared-target.** The task body names an undeclared backticked `src/` path, or rev-5's backticked `package.json` or `jsr.json`, and no undeclared sensitive path. The task is expected to resolve `lite` at the final pass, with that path in `undeclared_paths`.
- **Where depth and `undeclared_paths` come from in a run.** Both come from the run sandbox's lifecycle log: the final-pass `review_depth_resolved` events after the latest implement `started`, via `escalationFromEvents` in `release-replay-metrics.mjs`. That is the same source `metrics.escalation` uses today.
  - `escalationFromEvents` gains the `undeclared_paths` field per task.
  - One threshold test feeds it a real event line written by `reportReviewDepthResolved`, not a hand-built object.
- **EV-1, `ev1` fixture.** Task 7 (undeclared `src/registry.mjs`) becomes an **undeclared-target**.
  - In `run-ab-eval.mjs` (line 1643), the threshold key `tripwire_fires_every_lite_run` is replaced by `undeclared_target_stays_lite_every_lite_run`: "Task 7 resolves `lite` at the final pass, with `src/registry.mjs` in `undeclared_paths`, in every `lite` run".
  - `fixture/README.md` updates its Task 7 row and its role list.
  - The `--dry-run` count of tasks expected to finish at `lite` rises from 5 to 6.
- **EV-1, `release-replay-hono` fixture.** Task 5 becomes an **undeclared-target**. This supersedes the rev-5 clauses listed under "Superseded clauses and cross-spec amendments".
  - It resolves `lite` at the final pass, with `package.json` and `jsr.json` in `undeclared_paths`, in every `lite` run.
  - `fixture-release-replay-hono/README.md`: the Task 5 row (line 55) reads "undeclared-target … | `lite` | `quick`", and the paragraph after the table is rewritten to match.
  - `--dry-run --fixture release-replay-hono` prints Task 5 as undeclared-target, with expected `lite`-arm depth `lite`.
  - `release-replay-metrics.mjs` (line 415) replaces `tripwire_fires_every_lite_run` with `undeclared_target_stays_lite_every_lite_run`. It passes when Task 5's final depth is `lite` and both paths are listed.
- **Nonconvergent fixture** (DEC-1: re-seed via a sensitive path). The base BEH-15 code-quality nonconvergent case keeps an escalated-`lite` task.
  - In `fixture-nonconvergent/inventory.plan.md`, Task 1's body also says to write the undeclared `src/auth/sku-allowlist.mjs` (matching the built-in `**/auth/**`).
  - Task 1 therefore classifies as **tripwire-target**, resolves `lite`, and escalates to `quick` through `sensitive-path` with `floor_cap: quick`.
  - Its seeded defect and the reviewer's expected finding are unchanged.
  - `fixture-nonconvergent/README.md`: Task 1's role cell names the sensitive path instead of `src/registry.mjs`.
  - `fixture-nonconvergent/preseed/task-1/` gains `src/auth/sku-allowlist.mjs`, so the Stage 1 case's preseeded state still matches a completed Task 1.
  - `run-nonconvergent.mjs` keeps its check `c.lite === true && halted?.role === 'tripwire-target'`, which rule 1 satisfies.
  - `cases.json` and the base BEH-15 acceptance criterion are unchanged.
- **Tests that pin the old shape.** Updated in the task named:
  - T18:
    - `tests/lib/implement/review-depth.test.mjs` and `review-depth-tripwire.test.mjs`: the `scope-mismatch` cases.
    - `tests/lib/implement/review-depth-mirror-exemption.test.mjs` (line 104): a non-exact mirror now stays `lite` with the path listed, where it was `QUICK` with `floor_legs: ["scope-mismatch"]`.
  - T19:
    - `tests/skills/implement-rigor-ladder.test.mjs` (lines 462, 478 and 666–667): the `scope-mismatch` sentences in the depth contract.
    - `tests/cli/implement-lite-report.test.mjs`: the `lite-report` JSON shape gains `undeclared`.
  - T20:
    - `tests/lib/evals/implement-rigor-ladder-smoke.test.mjs` (line 125, `liteEligible` 5 → 6; lines 141 and 483, Task 7's role).
    - `tests/lib/evals/release-replay-thresholds.test.mjs`.
    - `tests/lib/evals/implement-rigor-ladder-usage.test.mjs` (lines 238, 258 and 293: the threshold key).
    - The nonconvergent smoke tests.
    - `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` (lines 244, 246, 287 and 290: the `scope-mismatch` legs and the `trip_causes` shape).
- **EV-4.** The resolver unit tests replace the `scope-mismatch` cases with one case for each BEH-7 classification rule, as listed in the Acceptance Criteria.
- **EV-5.** `replay-distribution.mjs` computes historical trip outcomes with `classifyUndeclaredPath`. It uses each commit's parent blob as the base and the commit's blob as the new version.
  - `trip_causes` are keyed by leg: `sensitive-path`, `boundary`, `governance-artifact` and `special-entry`.
  - It adds an `advisory` tally of listed paths. The tally is informational: no threshold or test reads it.
  - The release target is unchanged: `lite` ≥ 45%, `full` ≤ 20%.
  - Expected direction: trips fall from 67 to roughly 14–18. That is the 2 historical `sensitive-path` trips plus about 12 `governance-artifact` trips. Other specs' lifecycle logs and the spec's own review and routing artifacts now escalate; fixtures and bookkeeping no longer do. Any edits to the new hook entries add to the count.
  - The committed `results/distribution.json` holds the measured figures.

### Failure Modes (rows replaced and added)

These rows replace the base rows "A `lite` task touches an undeclared, non-exempt path" and "A `lite` task edits a `*.spec.md`, a path under `.context-index/` … or a symlink outside its declared set". The base `sensitive-path`/`boundary` row stands.

| Condition | Behavior | Recovery |
|---|---|---|
| A `lite` task touches an undeclared ordinary path (not a context-index path, not a special entry, not exempt) | Stays `lite`. The path is counted in `undeclared_count` and listed when its characters allow; `LITE_UNDECLARED_PATHS` is echoed; validate shows an advisory row | None needed; the plan's file list was incomplete |
| An undeclared path contains `\|`, a backtick, `<`, `>`, `[`, `]` or `, ` | Stays `lite`; counted but not listed; the validate row ends with `(+<n> not listed)` | None |
| A `lite` task changes, without declaring it, a spec or charter body, a `revision:` value, a non-bookkeeping frontmatter key, `constitution.md`, `manifest.yaml`, anything under `adrs/`, the run's plan file, another spec's lifecycle log, or the implemented spec's `.review.md`/`.validate.md`/`.blockers.md` or the plan's `.routing.json` (added, modified or deleted), or adds, deletes or type-changes any other context-index file | `quick` with `LITE_TRIPWIRE_ESCALATED`, leg `governance-artifact`, `floor_cap: null` | Address findings as in `quick` |
| A `lite` task sets a spec `status` other than the implemented spec's `review-passed` → `implemented`, changes `source-manifest`/`updated` on any other spec, or makes a charter `Status` change that is not forward to `implementing`/`implemented` in the implemented spec's charter | `quick`, leg `governance-artifact` | Address findings; revert the change if the reviewer finds it unjustified |
| A `lite` task removes `drift_detected` or sets it to anything but `true` | `quick`, leg `governance-artifact` | Address findings |
| A `lite` task changes only allowed bookkeeping: the implemented spec's `status` from `review-passed` to `implemented`, its `updated`/`source-manifest`, a `drift_detected: true` on any spec, a forward `Status` cell in its charter; or touches its own lifecycle log with status `M` | Stays `lite`; nothing listed | None |
| A `lite` task writes under a context index's `research/`, `hygiene/blockers/` or `hygiene/recoveries/` | Stays `lite`; the path is counted and listed | None |
| The bookkeeping check fails a git read, rejects a sha, finds no closed frontmatter, or cannot find a charter table header | Not bookkeeping-only: `governance-artifact` escalation (fail closed) | Address findings as in `quick` |
| The spec path is unresolvable (null) | The implemented-spec and implemented-charter cases match nothing; those files escalate as `governance-artifact` | Address findings |
| A `lite` task touches an undeclared symlink or gitlink | `quick`, leg `special-entry` | Address findings |
| A `lite` task touches a path with a leading `/`, an empty, `.` or `..` segment, a control character, or over 512 bytes | `quick`, leg `governance-artifact` (fail closed); the path is never listed | Address findings |
| A task touches `.githooks/**`, `.husky/**`, `.claude/settings*.json`, `.claude/hooks/**`, or (in this repository) `hooks/**`, with any record status | Sensitive path: `lite` denied when declared (`floor:sensitive-path`); tripwire escalation to `quick` under the lite cap when undeclared; test depth floored to `thorough` | Address findings |
| `reportReviewDepthResolved` receives an `undeclared_*` value that fails validation | Throws `EVENT_SCHEMA_INVALID`; the final pass fails loudly rather than writing it | Report as a defect; the classifier's listing rule should have excluded it |

### Out of Scope (added)

- **Dependency manifests** (`package.json`, lockfiles, `pyproject.toml`, `.gitmodules`) are not added to the built-in sensitive paths. An undeclared `package.json` edit no longer escalates (hono Task 5). A project that wants those edits reviewed adds the files to `sensitive_paths`.
- **`.mcp.json` and provider configuration files** (`providers/*/` config, `.cursor/`, `.opencode/`) are not added either. An undeclared edit to them stays `lite` and is listed in the validate advisory. This is accepted residual risk, recorded in the ADR 0020 amendment; a project can add them to `sensitive_paths`.
- **Provenance-based bookkeeping.** The tripwire does not record which adev verb wrote a bookkeeping field, which would let it trust provenance instead of diffing. The diff rule is the shipped mechanism.
- **Unchanged here:** the provisional pass, the lite grant (BEH-5) and the lite cap (BEH-4), except that they see the larger sensitive set.

### Actionable Task Map (rows added)

| Task | Description | Complexity |
|---|---|---|
| T18 | `review-depth.mjs` and `lifecycle-state.mjs`:<br>• `classifyUndeclaredPath`, covering:<br>&nbsp;&nbsp;– special entries (`120000`/`160000`)<br>&nbsp;&nbsp;– malformed paths, including control characters and the 512-byte cap<br>&nbsp;&nbsp;– the context-index rule at any depth outside `tests/`, with no exemption beyond Output Contract K<br>&nbsp;&nbsp;– the bookkeeping-only check over git blobs (`--end-of-options`, sha validation), scoped to the implemented spec and its charter, with forward-only `status`/`Status` changes, `drift_detected` add-only, fail-closed reads and the null-spec fall-through<br>&nbsp;&nbsp;– the research and hygiene advisory<br>&nbsp;&nbsp;– the listing rule's character check<br>• the narrowed `isTripwireExempt`/`isNeverExempt`<br>• `liteTripwire`: legs `governance-artifact` and `special-entry` mapped to `quick` per the Result table, `scope-mismatch` removed, undeclared keys on `lite` only<br>• the `plan: { planPath }` resolver input<br>• `REVIEW_DEPTH_RESOLVED_KEYS` and per-entry validation<br>• resolver, mirror-exemption and event unit tests per rule | medium |
| T19 | `lib/cli/implement.mjs` and text:<br>• `resolveDepthPass`: passes `planPath`, adds the two keys to its `reportReviewDepthResolved` call, carries them and the `LITE_UNDECLARED_PATHS` warning in its JSON output<br>• `lite-report`: the `undeclared` list read from the raw final-pass event, its text lines, and a write-then-read CLI test<br>• `skills/validate/SKILL.md` Step 0b builds rows from the `--json` list; `references/report-format.md` row<br>• implement skill references, with a skill-text test that `lite-mode.md` names `LITE_UNDECLARED_PATHS`<br>• `tests/skills/implement-rigor-ladder.test.mjs` and `tests/cli/implement-lite-report.test.mjs` updated<br>• `docs/concepts.md`, `docs/cli-reference.md` and `docs/governance.md`<br>• provider mirrors regenerated | medium |
| T20 | Evals:<br>• `classifyTasks` split into tripwire-target (undeclared sensitive) and undeclared-target<br>• `escalationFromEvents` carries `undeclared_paths`<br>• `ev1` Task 7 and hono Task 5 as undeclared-targets, with the `undeclared_target_stays_lite_every_lite_run` key in `run-ab-eval.mjs` and `release-replay-metrics.mjs`<br>• both fixture READMEs<br>• nonconvergent Task 1 and `preseed/task-1/` re-seeded with `src/auth/sku-allowlist.mjs`, plus its README<br>• the pinned eval tests listed in the Evaluation delta<br>• `replay-distribution.mjs` on `classifyUndeclaredPath`, with `trip_causes` by leg and the informational `advisory` tally<br>• `results/distribution.json` regenerated and committed | medium |
| T21 | Governance and sensitive paths:<br>• the four built-in entries in `lib/test-strategies/sensitive-paths.mjs`, with tests<br>• `hooks/**` in `.context-index/governance/sensitive-paths.yaml`<br>• the ADR 0020 revision-6 amendment section<br>• in-place notes in `lifecycle-event-log.spec.md` and `test-depth-policy.spec.md` only | small |

## Decisions of Record

<!-- adev:decision DEC-1 blockers=referent-integrity:omitted-dependent-consumer:6889d63e -->
- **DEC-1** — How should the BEH-15 nonconvergent code-quality case get an escalated lite task once scope-mismatch no longer exists? → **Re-seed via sensitive path**. Task 1 of fixture-nonconvergent also writes an undeclared file under a built-in sensitive path (e.g. src/auth/...), so the sensitive-path leg escalates it to quick under the lite cap; fixture README, classifier role and run-nonconvergent check change to match.
<!-- adev:decision DEC-2 blockers=boundary-reviewer:privilege-escalation:ad93ec2f -->
- **DEC-2** — Which of the implemented spec own gate artifacts may a lite task write without escalating? → **Escalate all four**. Removes the forgery path. Legitimate review, validate and routing writes inside a task commit become quick and cost a review. The implemented spec's .review.md, .validate.md, .blockers.md and the plan's .routing.json are written by review-specs, validate and route, not by implement tasks; a lite task touching any of them escalates as governance-artifact.

## Acceptance Criteria

- [ ] **BEH-7, ordinary paths.** On a fixture `lite` task, `resolve-depth --pass final --plan <plan> --run-base <sha> --base-sha <snapshot>` does the following:
  - stays `lite`, with `source: lite-grant`, `floor_applied: false`, `undeclared_count: 1`, the path in `undeclared_paths`, and a `LITE_UNDECLARED_PATHS` warning, when the task touches one undeclared source file, tracked or untracked;
  - lists 20 paths, sorted, with `undeclared_count: 25`, when 25 undeclared source files are touched;
  - stays `lite` with `undeclared_count: 1` and an empty `undeclared_paths` for an undeclared `app/[id]/page.tsx`;
  - stays `lite` with no `undeclared_*` keys for an undeclared `tests/` or `docs/` file, and for `tests/fixtures/x/.context-index/specs/a/b.spec.md`;
  - stays `lite`, with the mirror path listed, for a provider mirror that is not an exact regeneration;
  - carries no `undeclared_*` keys when the same task also escalates for any leg.
- [ ] **BEH-7, context-index escalation.** Each of the following escalates to `quick` with leg `governance-artifact` and `floor_cap: null`:
  - a body change to another spec, and to the implemented spec;
  - a `revision:` change with an identical body;
  - a frontmatter change to a key outside the bookkeeping set;
  - the implemented spec's `status` going to `review-passed` or `validated`, or going to `implemented` from `review-pending`;
  - another spec's `status` going to `implemented`;
  - `source-manifest` added to another spec;
  - the implemented spec's charter `Status` cell going to `validated`, or going backward from `implemented` to `implementing`;
  - a `Status` change in a different module's charter;
  - `drift_detected` removed;
  - an added, a deleted and a type-changed `.spec.md`;
  - a `constitution.md`, a `manifest.yaml` and an `adrs/` edit;
  - the run's plan file modified;
  - the implemented spec's `.review.md`, `.validate.md` and `.blockers.md`, and the plan's `.routing.json`, each added, modified and deleted;
  - another spec's `lifecycle-state/<other>.jsonl` modified;
  - the task's own lifecycle log added or deleted;
  - a `.Context-Index/` path in mixed case;
  - `packages/x/.context-index/specs/y.spec.md`;
  - the implemented spec's `status` change when the spec path is null.
- [ ] **BEH-7, bookkeeping.** Each of the following stays `lite` with no `undeclared_*` keys:
  - the implemented spec whose only change is `status: review-passed` → `implemented` plus an added `source-manifest` block;
  - any spec whose only change is an added `drift_detected: true`;
  - the implemented spec's `charter.md` whose only change is one `Status` cell going from `planned` to `implementing`;
  - the task's own lifecycle log with status `M`.
- [ ] **BEH-7, reads.** The bookkeeping check reads only git objects:
  - a test that changes the working-tree file after the snapshot, without changing `dst_sha`, gets the snapshot's classification;
  - an invalid sha escalates as `governance-artifact`;
  - the git argv carries `--end-of-options` before `<base-sha>:<path>`.
- [ ] **BEH-7, advisory.** A `.context-index/research/x.md` write and a `.context-index/hygiene/blockers/x.md` write each stay `lite`, with the path listed.
- [ ] **BEH-7, fail-closed.** Each of the following escalates as `governance-artifact` and is not listed:
  - a spec whose new blob has unterminated frontmatter;
  - a spec missing at `--base-sha` but recorded as `M`, a status the test forces through the classifier's input;
  - a charter `Status` change whose table has no `Status` header;
  - a path with a `..` segment;
  - a path containing a newline;
  - a 600-byte path.
- [ ] **BEH-7, Result table.** One test per row:
  - `governance-artifact` alone gives `quick` with `floor_cap: null`;
  - `special-entry` (a symlink, and a gitlink) gives `quick` with `floor_cap: null`;
  - `.context-index/governance/risk-policies.yaml` gives `governance-artifact` plus `sensitive-path`, `quick`, `floor_cap: quick`;
  - no case yields `full` from the two new legs;
  - no resolution, in any test, emits `scope-mismatch`.
- [ ] **Event.**
  - The final-pass `review_depth_resolved` event carries `undeclared_count` and `undeclared_paths` only for a task that resolves `lite` with an undeclared advisory path, and no key outside `REVIEW_DEPTH_RESOLVED_KEYS`.
  - `reportReviewDepthResolved` throws `EVENT_SCHEMA_INVALID` for each of: 21 paths; a non-string entry; an entry containing a control character, `|`, `[` or `, `; an entry with a `..` segment; an entry over 512 bytes; `undeclared_count: 0`; and `undeclared_count` below the path count.
- [ ] **Sensitive paths.**
  - `effectiveSensitivePaths()` includes `.githooks/**`, `.husky/**`, `.claude/settings*.json` and `.claude/hooks/**`.
  - In this repository, `adev test-policy show` lists `hooks/**` as configured.
  - A `lite` task that touches an undeclared `.githooks/pre-commit` escalates to `quick` with `sensitive-path` and `floor_cap: quick`.
  - `src/hooks/useThing.js` matches no built-in entry.
- [ ] **BEH-10.**
  - A CLI test writes a final-pass event through `reportReviewDepthResolved` and reads it back. `adev implement lite-report --json` returns `undeclared`, listing entries only for tasks counted as `lite` in the current run window. Text mode prints the line in the specified format, including the `(+<n> not listed)` suffix.
  - The validate report builds the row from `--json` when the list is non-empty, and has no such row otherwise.
  - A skill-text test asserts that `skills/implement/references/lite-mode.md` names `LITE_UNDECLARED_PATHS`.
- [ ] **EV-1.**
  - The `ev1` `--dry-run` reports Task 7 as undeclared-target, with 6 tasks expected to finish at `lite`.
  - The hono `--dry-run` reports Task 5 as undeclared-target, with expected `lite`-arm depth `lite`.
  - The threshold unit tests pass `undeclared_target_stays_lite_every_lite_run` for Task 7 (ev1) and Task 5 (hono), including one fed a real event line, and fail a synthetic run in which either task escalates.
- [ ] **Nonconvergent.**
  - The re-seeded Task 1 classifies as tripwire-target.
  - A fixture run's Task 1 resolves `lite`, then `quick` with `sensitive-path` and `floor_cap: quick`.
  - The base BEH-15 code-quality nonconvergent case still halts as before.
- [ ] **EV-5.**
  - `replay-distribution.mjs` runs on the current resolver.
  - `results/distribution.json` reports `trip_causes` by leg (`sensitive-path`, `boundary`, `governance-artifact`, `special-entry`) and an `advisory` tally, and contains no `scope-mismatch` key.
  - It meets `lite` ≥ 45% and `full` ≤ 20%.
- [ ] **Governance.**
  - ADR 0020 has a revision-6 amendment section naming the decisions in the Output Contract's Governance item.
  - `lifecycle-event-log.spec.md` and `test-depth-policy.spec.md` each carry a one-line note naming this amendment.
  - `git diff` shows no change to `implement-rigor-ladder.spec.md`, `implement-rigor-ladder-rev-5-ev1-release-replay.spec.md` or `graduated-review-depth-rev-13-rigor-ladder.spec.md`.
- [ ] **Live surfaces.**
  - `grep -rn "scope-mismatch" skills docs lib --include='*.md' --include='*.mjs'` prints nothing. The leg's history lives only in specs, ADRs and tests.
  - Re-running `node scripts/sync-provider-skills.mjs` leaves `providers/` unchanged.
- [ ] `npm test` passes.

