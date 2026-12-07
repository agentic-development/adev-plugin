# ADR 0020: A Three-Level Implement Rigor Ladder With `quick` as the Default

## Status

**Accepted** (2026-11-26)

> Proposed on 2026-11-25 and accepted by the operator on 2026-11-26. Amends the `graduated-rigor-tiers.spec.md` invariant ("quick never weakens hard gates") to name `lite`, and supersedes the quick-grant predicate and the `batched-task` floor leg in `graduated-review-depth.spec.md`. Spec: `.context-index/specs/features/implementation/implement-rigor-ladder.spec.md`.
>
> Co-located amendments: `review-provenance-rev-5-lite-exemption.spec.md`, `batched-task-dispatch-rev-2-resolved-depth.spec.md` and `graduated-review-depth-rev-13-rigor-ladder.spec.md` (all in `.context-index/specs/features/implementation/`), and `.context-index/specs/cross-cutting/graduated-rigor-tiers-rev-4-lite-tier.spec.md`.

## Date

2026-11-25 (proposed); 2026-11-26 (accepted)

## Context

`/adev:implement` runs a fresh implementer subagent per task (or per batch) followed by a two-stage review: spec compliance, then code quality, each with up to `max_review_cycles` cycles. Across 99 completed runs in this repository, the median run took 22.3 minutes, the median task about 16 minutes, and every task with review data had two review rounds.

`graduated-review-depth.spec.md` introduced a cheaper `quick` depth (one synthesized reviewer), but it is effectively unreachable:

- The quick-grant predicate requires an additive-only file set.
- The `scope-mismatch` floor fires whenever a touched file is anything other than a newly added declared file.
- The `batched-task` floor forces `full` on every batched task, and batching is on by default.

Of 13 recorded final passes, none resolved `quick`. Twelve were floored by `scope-mismatch`. In practice every task runs the full two-stage review, including medium-risk work whose policy already says `implement_mode: quick`.

Meanwhile the framework comparison eval scored plain Claude at a mean of 81 and adev-built at 82. On routine work the per-task review loop costs a large share of implement time for little measured quality.

## Decision

Replace the two-level implement review depth with a three-level ladder, resolved per task:

> **Revision 4 (2026-11-27).** Items 1 and 3 below state the decision as accepted on 2026-11-26. For runs with `lite` authorized on a spec that is not high-risk, the "Amendment: revision 4" section under Consequences supersedes three parts of them: the "easy" signal is no longer required, the sensitive-path and boundary legs give `quick`, and the diff check escalates only to `quick`. So do that section's notes where they name `routing-scores` or a tripwire escalation to `full`.

> **Revision 6 (2026-12-06).** Item 3's undeclared-file escalation, and the note that `*.spec.md`, `.context-index/` and symlinks stay never exempt, are superseded by the "Amendment: revision 6" section under Consequences: an undeclared ordinary path no longer escalates a `lite` task, and context-index paths and special entries escalate through two content-aware legs instead.

> **Revision 7 (2026-12-06).** The "Amendment: revision 7, tripwire noise sources" section under Consequences removes four mechanical sources of revision 6's `governance-artifact` trips and adds `adev plan check-declared`, so the governance edits that keep escalating are declared at plan time instead of tripping.

> **Revision 8 (2026-12-06).** The "Amendment: revision 8, declared governance edits reviewed at the tripwire" section under Consequences changes what declaring a governance file buys: a declared governance edit that is more than bookkeeping now escalates a `lite` task at the tripwire, with the leg `declared-governance`.

> **Revision 9 (2026-12-06).** The "Amendment: revision 9, `lite` as the shipped default and one review at the end of every run" section under Consequences amends four statements here without rewriting them. The title's "With `quick` as the Default" and item 2's "It becomes the **default**": `lite` is now the default `/adev:init` writes for `medium` and `low` on the `standard` and `prototype` presets, headless runs included; `quick` remains the resolver fallback when no policy value exists and the value for `high`. Item 3's "chosen during `/adev:init` for any preset by a typed choice or `--mode lite`; a non-interactive init never writes `lite`": a non-interactive init now writes `lite` for those levels where no value exists, and still never overwrites an existing value. The "standing authorization" consequence's "the file is operator-authored configuration": a `lite` policy is now usually written by `/adev:init`'s default rather than by a typed choice; it is still committed configuration, reviewable like any other governance diff, and its mitigations gain the final review every full-plan run now ends with.

1. **`full`**: today's two-stage review. Forced by `--tier full` or a floor leg:
   - a sensitive path or governance boundary, on declared files and then on touched files
   - `human-only` routing
   - a high-risk spec on a task not routed `auto-agent`
   - a Critical finding
2. **`quick`**: one synthesized reviewer. It becomes the **default**: what you get unless a floor leg holds. This now includes `assisted-agent` tasks (which keep their human checkpoint) and high-risk tasks routed `auto-agent`. The additive-only grant condition, the `batched-task` leg and the `scope-mismatch` floor are removed.
3. **`lite`**: no per-task reviewer. The task runs inline in the orchestrator's context under the `agent-default` mandate, keeping lifecycle events and per-task commits. It is granted only when all of these hold:
   - **the operator authorized it** (`--lite`, or `implement_mode: lite` for medium or low risk, chosen during `/adev:init` for any preset by a typed choice or `--mode lite`; a non-interactive init never writes `lite` and never overwrites an existing value)
   - **route's existing "easy" signal holds** (auto-agent, no dimension below 3 of 5)
   - the spec is not high-risk, and no floor leg holds

   After the task, a diff check escalates it to `quick` when it touched an undeclared non-test, non-doc file, and to `full` when it touched a sensitive or boundary path. Quality gates run once at the end, and `/adev:validate` reports which tasks ran `lite`.

These thresholds were calibrated against this repository's corpus (576 routed tasks, 405 historical task commits) to a target of about 50% `lite` and at most 20% `full` for a project that opts into `lite`. The calibrated rules give about 49% `lite`, 35% `quick` and 16% `full`. The first draft (scores ≥ 0.8, `assisted-agent` and all high-risk tasks forced to `full`) gave 27% / 27% / 46%.

Agents never choose `lite`. Route output is eligibility, not authorization.

**Provenance and contracts.**

- **No `Review-round:` trailer on `lite` commits.** The trailer builder and its grammar (`buildReviewRoundTrailer`, stage enum, `cycles >= 1`) are left untouched. `review-provenance`'s every-commit-carries-a-trailer rule gains an exemption for tasks whose final-pass `review_depth_resolved` is `lite`, and that event pair becomes their provenance. Widening the trailer grammar to `lite=0` was rejected because it would loosen a validated injection-hardened producer for the one path with no reviewer.
- **Batched tasks are reviewed at their own resolved depth.** `batched-task-dispatch` C.3 is amended accordingly, with no reinterpretation by silence.
- **A single first-action verb (`adev implement check-flags`) owns the up-front errors.** It raises the flag conflicts and policy-value validation before any lifecycle event is written. A malformed policy value is now an error everywhere instead of a silent fallback.
- **Every run stops at the review-cycle cap, attended or not.** A loop that reaches the cap gets the existing Step 2g halt: the task is blocked, no later task starts, and the halt message names the task and findings. The halt never waits for input, so it needs no detection of whether an operator is present. A rule keyed to "dispatched as a build or work step" was rejected because headless and scheduled direct runs would have fallen through to a wait for an operator who is not there.
- **Governance inputs come from one commit per run.** `adev implement check-flags` prints the run's `HEAD` as `run_base`, and every depth resolution reads policies, boundaries, sensitive paths and routing from that commit. Commit ids are validated as hex object ids before git sees them.

All four base specs (`review-provenance`, `batched-task-dispatch`, `graduated-review-depth`, `graduated-rigor-tiers`) are changed through co-located amendments, not edited in place.

## Consequences

**Positive**

- `quick` becomes reachable, which roughly halves reviewer dispatches on routine tasks without any new mode.
- Projects that value speed can opt into `lite` once, at onboarding, and get close to harness-native speed on well-specified, low-blast-radius tasks.
- Rigor stays visible. Every task records its resolved depth, `lite` tasks are listed by `/adev:validate`, and escalation only goes upward.

**Negative**

- Fewer defects are caught per task. In the `batched-task-dispatch` run, reviewers drove fixes on 6 of 7 tasks. Under `quick` some of these move to a single reviewer, and under `lite` they move to `/adev:validate` or escape. The eval in the spec (EV-1) measures this directly with seeded defects, and its thresholds gate release.
- `lite` accumulates the whole run in one context. Per the project's token heuristic, cache reads dominate cost, so long plans may cost more tokens than dispatching. EV-1 measures tokens from session JSONL.
- The default changes for every adev project, not only this one. Projects on the `strict` preset keep `full` everywhere.
- **High-risk specs lose the guaranteed two-stage review.** On the `standard` and `prototype` presets, a high-risk task routed `auto-agent` gets one reviewer instead of two. This is the single largest relaxation: without it, `full` stays at about 24%, above the 20% target. Projects that want every high-risk task at `full` set `high.implement_mode: full` or use the `strict` preset.
- **`assisted-agent` tasks lose the second review stage.** The human checkpoint they already carry is treated as compensating oversight.
- **Batching now stacks with `quick`.** `graduated-review-depth` added the `batched-task` floor leg so that batching and a lighter depth would not compound: 15 reviewer dispatches become 6 under batching alone and 2 under both. Removing the leg accepts that stacking for `quick` tasks. EV-1 seeds defects into batched `quick` tasks to measure the cost, and its thresholds gate release. `lite` tasks are never batched.
- **A committed `implement_mode: lite` is standing authorization.** It applies to every later run on that branch, including unattended ones and runs by other contributors, and a branch can grant itself `lite` by editing `risk-policies.yaml`. This is accepted because the file is operator-authored configuration, like every other governance file. A change to it is visible in review like any other diff. The mitigations are visibility and bounds, not a per-run consent prompt:
  - every run that uses it prints `lite authorized via policy`;
  - `/adev:validate` lists the `lite` tasks;
  - an explicit `--tier quick|full` opts a run out;
  - `high` can never be set to `lite`.

  Honoring the policy only when it matches the default branch was considered. It was deferred because it would break the common case of onboarding directly on a new project's first branch.
- The calibration is specific to this corpus. The distribution replay (EV-5) recomputes it with the shipped resolver at release.

### Amendment: revision 4 widens the `lite` grant (2026-11-27)

Decided by the operator on 2026-11-27, after EV-1's four-arm runs added a plain Claude Code arm. On the EV-1 fixture plain Claude took 2.0–2.5 min, `full` 25.6 min and revision-3 `lite` 18.9 min, and all arms caught the four seeded defects at implement. `lite`'s inline tasks ran at about 30 s each. Most of its run went to the tasks the grant excluded, and 43% to the one sensitive-path task at `full`.

When the operator authorizes `lite`, on a spec that is not high-risk:

- **The grant no longer reads route scores or rejects `assisted-agent`.** Any task with a routing entry that is not `human-only` and no floor leg is granted `lite`. An `assisted-agent` task keeps its human checkpoint before the commit.
- **The lite cap.** The `sensitive-path` and `boundary` floor legs give `quick`, not `full`, on both passes and in the tripwire, so a tripwire escalation is always to `quick`. `human-only` routing, a Critical finding and `--tier full` still give `full`.
- **Less bookkeeping per inline task.** `adev implement task-begin` folds the provisional pass, `plan_task` `in_progress`, execution state and the snapshot into one call, and a `lite` run loads the Step 2 loop reference only for its `quick` and `full` tasks.

Runs without `lite` authorization, and high-risk specs, are unchanged. The cost is that sensitive-path and boundary work gets one synthesized reviewer, not two stages, once the operator opts into `lite`. The operator accepted that trade: `--tier full` and dropping `--lite` remain the per-run way back to two-stage review. EV-1 and EV-5 re-measure the ladder under these rules.

### Notes for implement-rigor-ladder revision 4

These are inputs for a later `/adev:specify --revise` of `implement-rigor-ladder.spec.md` (revision 3). They were decided or found while planning and implementing it and are not yet applied to the spec.

#### Decisions to ratify

The code already behaves as each note says. Revision 4 should state it.

- **CON-3: explicit `--tier quick` records `source: policy-baseline`.** The flag acts as the run's baseline.
- **RI-6: commit-id validation does not reuse `assertSafeArgvToken`.** `--run-base` and `--base-sha` are checked against `^[0-9a-f]{40}$|^[0-9a-f]{64}$`, which also rules out a leading `-`, and then resolved with `git rev-parse --verify --end-of-options`. The Output Contract sentence naming `assertSafeArgvToken` is wrong.
- **BD-13: uncommitted routing sidecar.** Paths read at `run_base` must be repo-relative (no `..`, no leading `-`, not absolute). A routing sidecar that is not committed at `run_base` fails BEH-5 (b) for every task (`lite_denied: routing-scores`) and adds a `ROUTING_SIDECAR_MISSING` warning naming the run base. Quick/full resolution still reads the working-tree sidecar, so non-lite runs do not regress.
- **The final pass keys the tripwire off the recorded provisional resolution.** It reads the task's provisional `review_depth_resolved` with `depth: lite` instead of re-evaluating authorization, because BEH-7's final-pass command line does not repeat `--lite`. Only events after the latest implement `started` event count, so a resolution from an earlier run never decides this run's final pass.
- **BD-11: ignored-path lower bound.** BEH-7 says ignored files are outside the tripwire. The tripwire's sensitive-path and boundary legs, and only those, also see gitignored untracked paths whose mtime is at or after the task's latest `plan_task` `in_progress` event. A gitignored `.env` written by the task therefore escalates it to `full`.
- **TR-6 / TR-7: review-cycle cap.** `max_review_cycles` has no maximum; that is an accepted operator choice. The cap is per loop, so worst-case reviewer dispatches per task are `2 × cap` under `full` and `1 × cap` under `quick`.
- **BEH-9 / BEH-14 post-task gates.** `lite` tasks still run the Step 2h `post-task` governance gates, because BEH-14 relaxes no hard gate. BEH-9 adds one whole-run constitution quality-gate run at Step 2-post whenever any task resolved `lite`, even when `gates.yaml` declares no `post-implement` gate.
- **BEH-9 under `--task <N>`.** The whole-run quality gates also run on a single-task re-run when that task stayed `lite`.
- **"Resolved `lite`" means the final pass kept `depth: lite`.** A task the tripwire escalated does not count. This applies to BEH-9's gate trigger and Step 3 skip, and to BEH-10's count.
- **New operator-facing codes.** Add these to the spec's codes list:
  - `RUN_BASE_UNAVAILABLE`: `check-flags` cannot capture `run_base` (no git repository, or no `HEAD`).
  - `RUN_BASE_READ_FAILED`: a git read at `run_base` failed for a reason other than the path being absent at that commit.
  - `POLICY_UNCOMMITTED_CHANGES`: an advisory `check-flags` warning when the working-tree `risk-policies.yaml` differs from `run_base`, whose copy is the one the run reads.
  - `LITE_AUTHORIZATION_ASSUMED`: a `batches` advisory when the plan's spec cannot be resolved. Eligible tasks go solo with reason `lite-assumed`.

  `INVALID_COMMIT_KINDS`, thrown by `validateCommitId` for a bad `kinds` argument, is a programming error, not an operator-facing code.
- **`check-flags` `tier`.** It is the operator's explicit tier (`--lite` reads as `lite`), or `null`. It is never the policy baseline.
- **RI-10 is reversed.** `adev implement batches` accepts `--tier full|quick|lite` as well as `--lite` and `--run-base`, so the BEH-5 (a) per-run opt-out also holds at batch formation. The Arguments `--tier lite` row already lists `batches`, and the `--tier quick` / `--tier full` rows should list it too.
- **Sequential-group segment split.** `lite`-granted members split a `(sequential)` group into segments, which are contiguous runs of the other members. Each segment is gated and sized on its own and carries a 1-based `segment` number, and batches, solo tasks and inline tasks dispatch in plan order. `batched-task-dispatch-rev-2-resolved-depth.spec.md` states the rule, and BEH-8 should cite it.
- **`batches` requires `--run-base` when `lite` can be authorized**: `--lite`, `--tier lite`, or, with no `--tier`, a policy `implement_mode: lite` at the spec's risk level (any level when the spec cannot be resolved) in the working tree or at `HEAD`.
- **BEH-5 (b) cite plus gloss.** BEH-5 (b) says `skills/route/SKILL.md` "cites `liteEligible` instead of restating the rule", while EV-4 tests parity against route's *documented* rule. Route now cites `liteEligible` as the authority and glosses the rule in route's score units. Amend BEH-5 (b) to "cites it as the authority (a gloss in score units is allowed)".
- **The `liteUnavailable` resolver input.** `liteGrant()` and `resolveImplementReviewDepth()` accept `liteUnavailable`, a `lite_denied` reason the caller already knows holds. One example is `routing-scores` when the sidecar is not committed at `run_base`. It denies an authorized grant right after condition (a), without consulting scores. The Output Contract's `liteGrant()` description should name it. Also state that `lite_denied` and `lite_source` are evaluated on the provisional pass only. On the final pass, `null` means "not evaluated".
- **Task-id normalization covers only the `adev implement` verbs.** They accept `t1`, `1` and `Task 1` through `taskIdKey`. `adev test-policy` and the lifecycle projection do not normalize. Revision 4 should state that scope, or a follow-up should extend it.
- **`init prompt implement-rigor` details (BEH-12).**
  - A missing `risk-policies.yaml` is created with only the `implement_mode` keys.
  - A bad `--preset` reuses `INVALID_IMPLEMENT_RIGOR`.
  - The non-interactive no-overwrite rule applies per level.
  - Typed answers are not trimmed.
- **Governance line.** The spec's Output Contract still says ADR 0020 is Proposed. It should say Accepted.
- **BEH-7 gains a second exemption: exact provider-mirror regenerations.** This is an operator decision made on 2026-11-26 to close the EV-5 gap. Mirror regeneration caused most `quick` trips in the offline replay and held `lite` below target. A touched `providers/<p>/skills/<rest>` is outside `scope-mismatch` when all of these hold:
  - `<p>` is a provider `scripts/sync-provider-skills.mjs` handles, and the sync writes that path (never `agents/`, a nested `SKILL.md` or an `adev-*` skill);
  - `skills/<rest>` is declared or touched;
  - the mirror is a regular file. Its blob equals the blob of the sync's output for `skills/<rest>` as the diff sees it (`isRegeneratedProviderMirror()` reuses the script's transform from `lib/sync/provider-skills.mjs`);
  - its git mode equals the canonical file's mode, for added and changed mirrors alike. The sync gives every mirror it writes its canonical file's executable bit, and a mode-only difference is reported as `updated`.

  A deleted mirror is exempt only when `skills/<rest>` was deleted too. The check fails closed: a missing, unreadable, symlinked or since-changed canonical file, a generator error, or a SHA-256 repository means not exempt. Because the comparison uses git's stored blobs, it also fails closed when `core.autocrlf=true` or `input`, or an `eol=crlf` attribute, applies to CRLF canonical files: on such a checkout mirror regenerations always trip to `quick`. It covers `scope-mismatch` only, never `sensitive-path` or `boundary`, which still see the mirror path. `*.spec.md`, `.context-index/`, symlinks and `.`/`..`/empty segments stay never exempt. Revision 4 must amend three places: BEH-7's exemption list, the acceptance criterion that `isTripwireExempt` has unit tests for every exemption rule (extend it to this rule), and the Failure Modes row for an undeclared, non-exempt path. Add a row for a mirror that is not an exact regeneration.

#### Open decisions

- **The `lite-report` window across a BEH-15 resume.** BEH-10 opens the window at the most recent implement `started` event. A BEH-15 recovery re-run (`/adev:implement --task <N>`, or `/adev:build --resume`) emits a new `started` event. `lite` tasks committed before the halt then drop out of the validate advisory and out of validate's spec-compliance coverage. One option is to open the window at the earliest implement `started` event after the last implement `step_completed`. Decide in revision 4.
- **`failure-path-exit-event.md:23` says "Stage-2 convergence terminals".** Stage 1 now halts through the same Step 2g path with the same `LOOP_*` codes (WR-8). CON-1 pins that line unchanged. Revision 4 should decide whether to lift the pin and reword it to "review-loop convergence terminals", or to record the wording as knowingly stale.

#### Code follow-ups

- **Move `lite` task-id normalization and commit selection into `lite-report`.** Today they live in validate prose (`skills/validate/references/checks-orchestration/check-2-spec-compliance.md`). `adev implement lite-report --json` should return normalized task ids and their commit SHAs, so the runtime decision lives in the verb.
- **`ROUTING_SIDECAR_MISSING` is raised even when `lite` is not authorized.** `loadGovernanceAtRunBase` raises it whenever the sidecar is uncommitted, so quick/full runs get the warning too, harmlessly. Raise it only when `lite` is authorized.
- **A scope-mismatch escalation reports `floor_applied: true`.** A tripwire escalation for scope mismatch returns `floor_applied: true` and `floor_legs: ['scope-mismatch']`, although `scope-mismatch` is no longer a floor leg. Consider a distinct field, such as `tripwire_legs`.
- **`verifyPerTaskReviewRounds` is full-only.** `lib/implement/batch-verify.mjs::verifyPerTaskReviewRounds()` requires both stage records. Make it depth-aware, so that a `quick` task expects `synthesized`.

### Amendment: revision 6, a content-aware `lite` tripwire (2026-12-06)

Spec: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md`. The research behind it is `.context-index/research/spec-risk-level-vs-routing-classification.md`: in the EV-5 replay most `scope-mismatch` trips were undeclared ordinary source files, test fixtures and spec bookkeeping, none of which the escalation's extra review was buying anything for, while the edits that do warrant review (a spec body, another spec's lifecycle log, a plan or its routing sidecar) were caught only because every `.context-index/` path was never exempt.

- **`scope-mismatch` is removed.** An undeclared touched path that is not exempt no longer escalates a `lite` task. It is an advisory: the task stays `lite`, the path is counted in `undeclared_count` and listed in `undeclared_paths` (at most 20, sorted, and only when it holds none of `|`, a backtick, `<`, `>`, `[`, `]` or `, `), the verb warns `LITE_UNDECLARED_PATHS`, and `/adev:validate` shows an advisory row. The two keys are optional on the `review_depth_resolved` event and validated by `reportReviewDepthResolved`, which refuses rather than escapes.
- **A content-aware `governance-artifact` leg replaces the never-exempt `.context-index/` and `*.spec.md` shapes.** `classifyUndeclaredPath()` reads both versions of a context-index path from git objects (`git show --end-of-options <base>:<path>` and `git cat-file blob <dst_sha>`) and allows only bookkeeping: the implemented spec's `status` going `review-passed` → `implemented`, its `updated` and `source-manifest`, `drift_detected: true` on any spec, and a forward `Status` cell in the implemented spec's charter. Anything else under a context index, at any depth and matched case-insensitively outside the repository-root `tests/`, escalates to `quick`, as do the run's plan file and its routing sidecar wherever they live, and a malformed path. Reads fail closed.
- **No `.context-index/` exemption exists beyond Output Contract K.** The task's own lifecycle log, touched with status `M`, is still removed before any rule; nothing else is.
- **A `special-entry` leg.** An undeclared symlink or gitlink escalates to `quick`.
- **Tripwire legs stay in `floor_legs`.** The two new legs give `quick` with `floor_cap: null`, never `full`, and are recorded in `floor_legs` beside any floor leg. The separate `tripwire_legs` field this ADR's code follow-ups suggested is not adopted: one field keeps `lite-report` and the event schema unchanged. Only `routing`, `critical-finding` or `risk-level` makes a tripwire escalation `full`.
- **Hook locations join the sensitive set.** `DEFAULT_SENSITIVE_PATHS` gains `.githooks/**`, `.husky/**`, `.claude/settings*.json` and `.claude/hooks/**`, and this repository configures `hooks/**`. The built-in set is owned by `test-depth-policy.spec.md` (charter `test-strategies`), so the change also reaches `/adev:write-test` and `adev test-policy` defaults in every project. It is made deliberately: these paths run code outside the task's own process and match nothing else.
- **Residual risk.** `.mcp.json`, provider configuration files and dependency manifests are not sensitive paths. An undeclared edit to one stays `lite` and is listed in the validate advisory. A project that wants them reviewed adds them to `sensitive_paths`.
- **Research and hygiene records are advisories at every status (BD-2).** A `lite` task can add, rewrite or delete a record under a context index's `research/`, `hygiene/blockers/` or `hygiene/recoveries/` without escalating. That is safe because the advisory is never silent: every such path is counted, listed when its characters allow, echoed as `LITE_UNDECLARED_PATHS`, shown in validate's advisory row, and inside validate's spec-compliance scope as part of the task's diff.
- **The two one-line notes are a deliberate exception (CON-1).** This ADR keeps amendments co-located, and the contract change itself lives in the revision-6 spec. `lifecycle-event-log.spec.md` and `test-depth-policy.spec.md`, both validated, each carry one line that points here and states no contract; a full `lifecycle-event-log` revision artifact (the rev-7 precedent) is not opened for two optional keys.
- **Measured (EV-5).** Replayed at `b4da1799` with the shipped classifier, each commit's parent blob as the base: 661 tasks in 75 plans, `lite` 68.7%, `quick` 20.5%, `full` 10.8%, so the release target (`lite` ≥ 45%, `full` ≤ 20%) holds. Trips from `lite` fell from 67 to 33 of 383 tasks with history: `governance-artifact` 28, `sensitive-path` 4, `special-entry` 3. The spec expected roughly 14–18; the difference is mostly edits to cross-cutting specs and other specs' lifecycle logs, which now escalate as intended. 136 undeclared paths would be listed as advisories.

### Amendment: revision 7, tripwire noise sources (2026-12-06)

Spec: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md`. Reading the commit behind each revision-6 trip showed four sources of escalation that no reviewer needed to see, and that every remaining escalation was an edit the plan knew about and did not declare.

- **The four noise sources.** (1) `tests/skills/spec-figures-current.test.mjs` compelled an edit to `skill-body-progressive-disclosure.spec.md` from any task that changed a `SKILL.md`; that spec now states a dated measurement plus bounds (the `SKILL.md` total is at most half the 856,056 B baseline, the three companion trees have equal counts, every pointer resolves), and the test checks the bounds. (2) Tasks added their own spec's lifecycle files because nobody committed them before the run; `adev implement land-artifacts` now lands them before `check-flags` captures `run_base`. (3) The CLI appends `spec_amended` and `code_drift_detected` events to other specs' logs; an append made only of those events is now bookkeeping. (4) A charter `Status` cell moving from `—` was rejected; `—` is now an accepted old value.
- **Still escalating, by design.** The implemented spec's body, governance configuration (`manifest.yaml`, `constitution.md`, `adrs/`, `governance/`), other specs and charters, and gitlinks keep escalating. The remedy is declaration: `/adev:plan` Step 5 runs `adev plan check-declared` on the committed plan and declares the paths a task will edit, and the plan's file-count limit no longer counts `.context-index/` paths so declaring one never pushes a task toward splitting.
- **The two scrutiny-only events.** `spec_amended` adds an entry to the base spec's `specAmendments` and `code_drift_detected` sets the projection's `drift` slot; neither moves `status` or `currentStep`, so neither satisfies a gate. `code_drift_cleared`, `lifecycle_step`, `review_round` and every other event type stay `governance-artifact`. The append must extend the base blob byte for byte, and every appended line must parse to the exact key set of its event with typed values.
- **Measured (EV-5).** Replayed at `db9619a5` with the record-aware filter (only a status-`M` own-log record is dropped; the plan file and an added own log reach the classifier, which now gets the task's plan path): 667 tasks in 76 plans, `lite` 69.6%, `quick` 19.7%, `full` 10.7%, so the release target holds. 30 of 390 provisionally-`lite` tasks with history trip (revision 6: 33 of 383): `governance-artifact` 25, `sensitive-path` 4, `special-entry` 3. By source, the 28 with an undeclared governance artifact or special entry are `figures-spec` 11, `own-lifecycle-add` 4, `special-entry` 3, `implemented-spec-body` 2, `governance-config` 4, `other-context-index` 4. History keeps its figures-spec edits and own-file adds; fixes 1, 2 and 5 act on future runs, so those 15 trips stop recurring rather than leaving the replay. 136 undeclared paths would be listed as advisories.
- **CON-2: the figures spec is edited in place.** `skill-body-progressive-disclosure.spec.md` is validated, and its edit is made in place rather than through a separate amendment artifact: only the form of its tree-tracking figures changes, its behaviour, status and acceptance criteria stand, the contract change lives in the revision-7 amendment, and CLAUDE.md requires specs to be kept current when code changes their assumptions. Its revision moves to 12 with a one-line note naming the amendment.
- **BD-1: what `land-artifacts` lands.** A tracked landing-set file that differs from `HEAD` lands too, because a spec or sidecar the operator edited and did not commit is exactly what `run_base` must hold for lite authorization to match the tree the run uses. Visibility is the safeguard: the skill prints every landed path before `check-flags` runs. The step runs once per invocation in the checkout the skill runs in, before any `--parallel` group worktree exists, so every group starts from a `HEAD` that holds the landed files. Every git call passes `--literal-pathspecs`, so no landing-set path is read as pathspec magic; `git check-ignore`, which takes plain pathnames and refuses that flag, is the one exception.
- **BD-2: the append case is capped and fails closed.** At most 20 appended lines and 64 KiB; `ts` and `drift_at` must be ISO-8601 timestamps; string values carry no control character and are at most 512 bytes; any failed read or check leaves the record `governance-artifact`. Every existing `spec_amended` and `code_drift_detected` line in this repository's logs passes. Not adopted: requiring the log name to be an existing spec's slug, or `amendment_path` to exist. The classifier reads only the two blobs, the events move no state a gate reads, and every other event type still escalates.
- **BD-4: review files land as written.** `land-artifacts` commits `.review.md` and `.blockers.md` as their producers wrote them and does not re-validate them. The plan gate (`adev gate require --skill implement`) still stops a run whose review did not pass, and landing a BLOCK's `.blockers.md` only commits a record the operator's tree already holds.
- **Open: a declared governance edit does not raise depth.** DEC-1 settles the implemented spec's body by declaration, but the resolver's provisional pass has no floor leg for a declared context-index path, so a task that declares its spec or an ADR is granted `lite` and its edit is not reviewed per task. This amendment's own run shows it: every task, Task 6 included (which edits ADR 0020 and its spec), resolved `lite`, so the run had no per-task reviewer and, by Step 3's rule for an all-`lite` run, no final reviewer; the whole-run quality gates and `/adev:validate`'s spec-compliance check are what cover those edits. A follow-up decides whether a declared governance path should floor the task at `quick`. Resolved by revision 8 (below).

### Amendment: revision 8, declared governance edits reviewed at the tripwire (2026-12-06)

Spec: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-8-declared-governance-review.spec.md`. Revision 7 moved governance edits out of the tripwire by asking plans to declare them, and its open item recorded the cost: a declared edit was never classified, so a `lite` task that declared its spec or an ADR changed it with no per-task review.

- **The rule.** In the tripwire, a declared touched record in the governance territory is classified by the unchanged `classifyUndeclaredPath()`. The territory is a path with a segment lowercasing to `.context-index` outside the repo-root `tests/`, or the run's plan file or its `.routing.json` sidecar; the one predicate `isDeclaredGovernancePath()` decides it for both the live tripwire and the EV-5 replay. A `governance-artifact` or `special-entry` class adds the tripwire-only leg `declared-governance`, which gives `quick` with `floor_cap: null` and never `full`, never reaches `resolveFloor()` or `LITE_CAP_LEGS`, and is recorded once, in first-seen order over the touched records, after any floor leg. A declared record is never counted in `undeclared_count` or listed in `undeclared_paths`, whatever its class, so declared bookkeeping and declared research or hygiene records leave the task `lite` silently. Declared paths outside the territory are still not classified.
- **Why not deny `lite` up front (DEC-1).** Flooring a declared governance path at the provisional pass was rejected: 40 of 503 provisionally-`lite` tasks declare a context-index path, most of them for bookkeeping (a status move, a charter cell), and denying them `lite` would make declaring a file cost a review that leaving it undeclared does not, which pushes plans away from the declaration rev-7 BEH-19 asks for. Classifying by content gives a declared and an undeclared edit the same depth.
- **A new leg name (DEC-2).** `declared-governance`, not a reused `governance-artifact`: the depth is the same, and the name tells a planned governance edit from an unplanned one. Its readers are the EV-5 replay's `trip_sources["declared-governance"]` tally (computed from git history by `tripSource`), quoted below, and the `floor_legs` of each final-pass `review_depth_resolved` event and the `LITE_TRIPWIRE_ESCALATED` warning's `legs`, which the operator sees at the tripwire. No retro step reads `floor_legs` today, and adding one is out of scope.
- **Superseded clauses.** The rationale in rev-7 DEC-1 that a declared file "is settled at the provisional pass instead of tripping" now holds for sensitive paths only; rev-7 BEH-19 stays the requirement to declare, and declaring now keeps a governance edit reviewed and visible as expected rather than moving its review to the provisional pass. Rev-7 BEH-7's "the remedy for each is to declare the file" is no longer a remedy that avoids review. Rev-6 BEH-7's "declared paths are subject only to the `sensitive-path` and `boundary` legs" no longer holds for the territory, and its "two new legs" are now three tripwire-only legs. The rev-6 and rev-7 specs are immutable and are not edited.
- **Measured (EV-5).** Regenerated with `node tests/evals/implement-rigor-ladder/replay-distribution.mjs --ref HEAD` at `4fd2cb64` (the commit that ships the rule): 670 tasks in 77 plans, `lite` 64.5%, `quick` 24.8%, `full` 10.6%, so the release target (`lite` ≥ 45%, `full` ≤ 20%), the only gate, holds. The matched trip rate over the 392 provisionally-`lite` tasks with history rose from 7.69% to 14.54%. Tripwire causes by leg: `declared-governance` 29, `governance-artifact` 25, `sensitive-path` 4, `special-entry` 3. By source: `figures-spec` 11, `own-lifecycle-add` 4, `special-entry` 3, `implemented-spec-body` 2, `governance-config` 4, `other-context-index` 4, `declared-governance` 27. 135 undeclared paths would be listed as advisories. The informational bound was a fall from 69.6% to no lower than about 61.9%: the declaring tasks with history move one-hot, and the raised trip rate also reaches the 113 provisionally-`lite` tasks without history through the corpus rate. The measured 64.5% is inside it.

### Amendment: revision 9, `lite` as the shipped default and one review at the end of every run (2026-12-06)

Spec: `.context-index/specs/features/implementation/implement-rigor-ladder-rev-9-lite-default-final-review.spec.md`. Revisions 6–8 made the tripwire precise enough that `lite` no longer needs to be opt-in: ordinary undeclared files are listed rather than escalated, governance edits escalate by content whether declared or not, and sensitive and boundary paths still floor.

- **The default changes.** `/adev:init`'s implement-rigor step and the `standard` and `prototype` policy templates now ship `implement_mode: lite` for `medium` and `low`; `high` stays `quick` and `strict` stays `full` everywhere. The evidence: the revision-8 EV-5 replay resolves 64.5% of tasks `lite` with the release target (`lite` ≥ 45%, `full` ≤ 20%) met, and the earlier review-yield study found the second per-task reviewer was the only one to send a task back in 3–6% of tasks.
- **The resolver fallback is unchanged (DEC-1).** With no `implement_mode` for the spec's level, or no file, `resolveBaseline` still gives `quick` (`default-quick`) and `lite` is not authorized. Changing the fallback would switch existing projects to unreviewed per-task execution on upgrade with no visible configuration change; the default lives in what `/adev:init` writes, where it is a reviewable diff.
- **A headless init writes the default (DEC-4).** With no operator present, `adev init prompt implement-rigor` writes `lite` for `medium` and `low` on `standard` and `prototype` where no value exists, and never overwrites one. That write is the project default, not a record of operator consent. The mitigations are the ones this ADR already relies on for a committed policy: the file is a reviewable diff, every run that uses it prints `lite authorized via policy`, `--tier quick|full` opts a run out, `high` is never `lite`, and the final review below now runs on every full-plan run. BEH-13 is unchanged: no skill text adds `--lite` or `--tier lite` on its own judgment.
- **One review at the end of every run (BEH-20).** Step 3's final reviewer always runs on a full-plan run (not under `--task <N>`), whatever depth the tasks resolved, after a Step 2-post that did not halt. It reviews `run_base..HEAD` against the spec's acceptance criteria and the plan's task list, reading in full the changes of the tasks `adev implement lite-report` lists as having had no per-task review and naming each one's undeclared paths. Critical and Important findings get at most 2 passes and 1 orchestrator fix per Step 3 invocation; a resumed run starts with a fresh allowance. The fix is checked by `adev implement guard-paths`, which reads the sensitive set and boundary rules at `run_base`, checks the staged set as well as the paths it is given, and over-blocks on purpose: it refuses the whole governance territory, bookkeeping included, because an unreviewed fix must never touch governance. A fix the guard passes is committed argv-only as `fix(<module>): address final-review findings (pass 1)` with the run's `Spec:` trailer, followed by one fail-fast quality-gate re-run. A dispatch that fails counts as a pass. Findings left after pass 2, a failed pass 2, or a guard refusal halt the run as `LOOP_BUDGET_EXHAUSTED` with phase `final-review`: execution state `blocked`, the failure-path exit event, and `STEP_RESULT` `status: BLOCKED` under `/adev:build`, which records it like a task halt so `--resume` re-enters at implement.
- **Superseded clauses.** The base spec's BEH-12 non-interactive default (the preset's non-`lite` value, `lite` written only by a typed choice or `--mode lite`) and its menu default; the base spec's and this ADR's naming of `quick` as the default, for projects initialised under revision 9; Step 3's all-`lite` skip, which revisions 1–8 relied on with `/adev:validate` covering those tasks (validate's coverage now stands in addition); and the final reviewer's single pass with no review loop. The base, rev-6, rev-7 and rev-8 specs are immutable and are not edited.
- **Standing authorization.** The mitigations listed under "A committed `implement_mode: lite` is standing authorization" gain a fifth: every full-plan run ends with one final review.

### Amendment: revision 10 — routing, not risk_level, decides implement depth (2026-12-06)

Recorded by `implement-rigor-ladder-rev-10-unwire-risk-level.spec.md`. `/adev:implement` no longer reads the spec's `risk_level` for per-task review depth. The baseline and the `lite` authorization come from one project-wide `policies.medium.implement_mode`, and the floor legs are `routing`, `boundary`, `sensitive-path` and `critical-finding`.

**Supersedes in this ADR.**

- The high-risk floor: Decision item 1's "a high-risk spec on a task not routed `auto-agent`" leg (`risk-level`) is removed. A task on a high-risk spec resolves as one with the same routing, flags and paths on any other spec.
- The rule that a high-risk `auto-agent` task resolves `quick` and is never granted `lite` (Decision items 2 and 3, and the revision-4 amendment's "on a spec that is not high-risk"). The `lite` grant and the lite cap now apply on every spec.
- The Consequences advice to set `high.implement_mode: full`, and the mitigation "`high` can never be set to `lite`". `high.implement_mode` is no longer read by implement.
- Revision 9's DEC-1 fallback "with no `implement_mode` for the spec's level" now reads the project-wide `medium` row, and its `high` row staying `quick` no longer affects implement.
- The replacement opt-out is `policies.medium.implement_mode: full` for the project, or `--tier full` for one run.

**Supersedes in shipped specs.** Their text is not edited; this note registers the supersession.

- `graduated-review-depth-rev-13-rigor-ladder.spec.md`: the `risk-level` entry in its floor-leg list, and the high-risk condition of its lite-grant sentence and lite cap.
- `graduated-rigor-tiers-rev-4-lite-tier.spec.md`: the `LITE_NOT_ALLOWED_FOR_HIGH` clause of its policy-validation bullet and the matching acceptance criterion. `high.implement_mode: lite` is accepted, and `INVALID_TIER` still fires for a value outside `full | quick | lite`.
- `batched-task-dispatch-rev-2-resolved-depth.spec.md`: only the "Assumed authorization" paragraph, `LITE_AUTHORIZATION_ASSUMED`, the `lite-assumed` solo reason and the "any level when the spec cannot be resolved" qualifier of its `--run-base` rule. Its Segment rule and Batch verification paragraphs stand.
- The base spec's `implement-lite-refused-high-risk` plugin eval case, which asserted the retired `high-risk` denial. It is retired.

**Reason.** The study in `.context-index/research/spec-risk-level-vs-routing-classification.md` found that the second reviewer `full` adds was the only stage to send a task back in 3–6% of tasks. For the 20 tasks forced to `full` by `risk-level` alone the figure was 10% (2 of 20), and on fde-core's 89 full-reviewed `high` tasks it was 4.5%. Routing already carries the level: `/adev:route`'s secondary override puts every task on a `risk_level: high` spec at `assisted-agent` or higher.

**Accepted residual risk (BD-2).** Routing is now the only per-task backstop for a high-risk spec. The route override is LLM-scored and lives in `.routing.json`, so a stale or hand-edited sidecar that routes a high-spec task `auto-agent` runs `lite` with no reviewer, and no deterministic backstop is added. An `assisted-agent` task granted `lite` keeps its human checkpoint: the rule is keyed on `selected_agent` in `skills/implement/references/lite-mode.md:55` ("For a task routed `assisted-agent`, present the diff … and wait for approval"). `lib/cli/implement.mjs` does not enforce that checkpoint; it is a skill rule, not a verb check.

**BD-1.** `policies.high.implement_mode` and `policies.low.implement_mode` stay legal and are ignored by implement. `adev implement check-flags` adds a non-fatal `IMPLEMENT_MODE_IGNORED` warning when either differs from `medium`.

**Unchanged.** `risk_level` still drives `/adev:review-specs` `review_mode`, `/adev:validate` `validate_mode`, `/adev:route`'s secondary override and test depth.

## Alternatives Considered

- **Only fix `scope-mismatch`.** This makes `quick` reachable, but offers no path to harness-native speed. It is included here as one step of the ladder.
- **A whole-plan `--lite` switch without route triage.** Simpler, but it applies to risky tasks too. Per-task grants keep rigor where route and the floors say it matters.
- **Making `lite` reachable only through the `prototype` preset.** Rejected at the operator's direction: any project may choose it during onboarding, because the choice itself is the opt-in.
