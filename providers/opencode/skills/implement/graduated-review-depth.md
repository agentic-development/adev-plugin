# Graduated Review Depth

Full contract for the two `adev implement resolve-depth` calls and the
`full` / `quick` / `lite` review ladder anchored in `SKILL.md` (Steps 2a, 2d,
2f-pre). Read this file before running any branch. The verb owns every
decision below; this file says what its output means and what to do with it.

## 1. The ladder

Each task resolves to one of three depths, per task, so one plan can mix them:

| Depth | Per-task execution | Per-task review |
|---|---|---|
| `full` | Fresh implementer subagent (batched or solo) | Stage 1 spec compliance (2f), then Stage 2 code quality (2g) |
| `quick` | Fresh implementer subagent (batched or solo) | One synthesized reviewer |
| `lite` | Inline in your own context, no `Agent` dispatch | None; a post-task tripwire can escalate the task |

The verb resolves the depth in this order:

1. **`--tier full` is absolute.** Every task is `full`, no floor leg is
   consulted and no `lite` is granted.
2. **Baseline.** `quick` is the baseline. `--tier quick` sets it explicitly
   and outranks the policy. Otherwise the project-wide
   `policies.medium.implement_mode` in `risk-policies.yaml` is read, whatever
   the spec's `risk_level`; a policy `full` makes the baseline `full`, and a
   policy `lite` is a `quick` baseline that also authorizes the `lite` grant.
   With no policy value the baseline is `quick`. The `high` and `low` rows'
   `implement_mode` are not read.
3. **Floor.** Any holding floor leg (section 2) raises the task to `full`,
   except under the lite cap (section 3), where a floor holding only
   `boundary` or `sensitive-path` raises it to `quick`. Floors only escalate.
4. **`lite` grant.** Provisional pass only (section 3).
5. **Tripwire.** Final pass only, for a task whose provisional pass resolved
   `lite` (section 5).

Routing scores and the shape of the task's file set never decide a depth.

## 2. Floor legs

Each of these legs forces `full`. Under the lite cap (section 3), `boundary`
and `sensitive-path` give `quick` instead, with `floor_cap: "quick"`:

| Leg | Holds when |
|---|---|
| `routing` | The task's `selected_agent` is `human-only`. An `assisted-agent` task no longer forces `full`; its human checkpoint still applies |
| `boundary` | A path crosses a governance boundary. The provisional pass checks the declared files; the final pass checks the declared and touched paths together |
| `sensitive-path` | A path matches the sensitive-path configuration, on the same paths as `boundary` |
| `critical-finding` | Final pass only: a prior cycle of this task's review loop produced a Critical finding (`--had-critical-finding`) |

On a `lite` task's final pass (the tripwire, section 5), the `boundary` and
`sensitive-path` legs also see gitignored paths written since the task's
`in_progress` event. Such a file can never enter the task's commit, but a task
can still write a secret into one.

`batched-task` is no longer a floor leg, and an undeclared touched path is
never a floor leg on its own. Batch membership does not change a task's depth, so a batched
task is reviewed at its own resolved depth. A touched file outside the
declared set never raises a `quick` task, and in a `lite` task it is
classified by content in the tripwire (section 5).

## 3. Provisional pass (Step 2a, before dispatch)

```bash
adev implement resolve-depth --spec <spec-path> --plan <plan-path> --task-id <task-id> \
  --run-base <run_base> [--tier <t>] [--lite] [--parallel] [--review-cycles <n>] --pass provisional
```

`--run-base` is required on both passes. Pass the `run_base` that
`adev implement check-flags` printed at the start of the run: the verb reads the
risk policies, boundaries, sensitive paths and routing sidecar from that commit.
Pass `--lite`, `--tier` and `--parallel` exactly as the operator passed them.
Batch membership no longer affects a task's depth, so pass no batch flag.

The printed `depth` briefs the implementer (whether elevated scrutiny should be
expected). For `full` and `quick` it decides nothing about which reviewer(s)
dispatch yet; that decision uses the **final** pass below. A provisional
`depth: lite` sends the task to `lite-mode.md` instead of Steps 2b-2g.

**The `lite` grant.** The verb resolves `lite` only when all four of these
hold, checked in this order:

1. The operator authorized `lite`: `--lite` or `--tier lite` on the call, or
   the project-wide `implement_mode: lite` when no `--tier` was
   passed. An explicit `--tier quick` or `--tier full` is the per-run opt-out.
2. The task is route-eligible: its routing entry is routed `auto-agent` or
   `assisted-agent`. Routing scores are not consulted. A missing entry denies
   with `no-routing-entry`, and a `human-only` entry with `floor:routing`. The
   entry is read from the sidecar committed at `run_base`, not the working tree:
   a routing sidecar not committed at `run_base` denies with `no-routing-entry` and a `ROUTING_SIDECAR_MISSING` warning, for every task.
3. No provisional floor leg holds (`boundary`, `sensitive-path`, `routing`).
4. The run is not `--parallel`.

The spec's `risk_level` is not a condition. An `assisted-agent` task granted
`lite` keeps its human checkpoint, on a high-risk spec as on any other; since
`/adev:route` routes every task of a high-risk spec `assisted-agent` or higher,
that checkpoint is where the level still reaches implement.

**The lite cap.** When `lite` is authorized (condition 1), a holding
`boundary` or `sensitive-path` floor leg gives `quick` instead of `full`, on
both passes and in the `lite` tripwire, and the response carries
`floor_cap: "quick"`. Any other holding leg (`routing`,
`critical-finding`) gives `full`, and `--tier full` stays absolute. `floor_cap`
is `null` whenever the cap did not lower the result.

The JSON response carries two fields for the grant:

- `lite_denied` names the first failing condition: `not-authorized`,
  `no-routing-entry`, `floor:<leg>` or `parallel`, or `null` when
  `lite` was granted. Copy every value other than `not-authorized` into the run
  summary with its task id; a `not-authorized` denial is silent. The field is
  meaningful only on the provisional pass and is always `null` on the final
  pass.
- `lite_source` is `flag`, `policy` or `null`: where the authorization came
  from, whether or not it was granted.

`--review-cycles`, if the operator passed it to `/adev:implement`, is forwarded
here unchanged on every call (both passes); the CLI verb is the single place its
value is validated (`INVALID_REVIEW_CYCLES`) — the SKILL.md does not re-validate
it. The verb's JSON response's `review_cycles` field is the effective cap for
both Step 2f/2g's `full` loops and the `quick` synthesized loop below.

`declared_files` / `additive_only` are never passed by the caller — the verb
derives them itself from the plan's `Files:` block.

This call reports the `review_depth_resolved` event for the provisional pass.

**Warning visibility, provisional pass.** Echo each warning in the response's `warnings` to the operator-facing transcript, by code, in addition to the persisted event the verb already writes — a graduated run must be auditable in the visible transcript, not only in the lifecycle log: `REVIEW_DEPTH_FLOOR_APPLIED` naming its legs and the depth the floor gave; and `ROUTING_SIDECAR_MISSING` naming the run base, telling the operator to commit `<plan>.routing.json` before using `lite` again. `ROUTING_SIDECAR_MISSING` comes from the run-base read, so every `resolve-depth` and `batches` call carries it, whether or not `lite` is authorized. Relay it only when `check-flags` printed `lite_authorized: true`, and only once: on the first provisional `resolve-depth` call of this invocation, or on the `batches` advisory when `batches` runs, whichever comes first. Later calls repeat the same warning for the same `run_base`, so do not echo it again. A batch agent never relays it, and neither does a `--parallel` group agent; the orchestrator already has. With `lite` authorized the provisional call is `adev implement task-begin`, which carries the same warnings; the first one is this relay point.

## 4. Task base (Step 2d, before the implementer dispatch)

`adev implement snapshot-base`, captured immediately before dispatch. It prints
a git tree id recording the worktree as it stands (index plus every non-ignored
file, untracked included) without touching the index. Used only for this task's
final-pass depth resolution; it is not persisted anywhere and does not survive
past this single dispatch. A bare `git rev-parse HEAD` also works, but then
every file that was untracked before the task counts as a task addition.
A `lite` task gets the same snapshot from `adev implement task-begin` (`lite-mode.md` §2).

## 5. Final pass (Step 2f-pre, after the implementer reports, against the real diff)

```bash
adev implement resolve-depth --spec <spec-path> --plan <plan-path> --task-id <task-id> \
  --run-base <run_base> [--tier <t>] [--lite] [--parallel] [--review-cycles <n>] \
  [--had-critical-finding] --base-sha <captured-base> --pass final
```

`--base-sha` is the diff range only: the touched files are computed against
it. Governance inputs still come from `--run-base`.

Pass `--had-critical-finding` whenever any prior cycle on this task's own review
loop (tracked in this loop's working state, not read back from disk) produced a
Critical-severity finding — this is what makes the `critical-finding` floor leg
persist for the remainder of the task once triggered. This call also reports the
`review_depth_resolved` event for this pass.

**The `lite` tripwire.** When the task's provisional pass resolved `lite`, the
final pass runs the tripwire in place of the baseline and grant. A `lite` task
runs it from `lite-mode.md` §3, before its commit. The tripwire only
escalates, and always under the lite cap:

- a holding floor leg escalates the task. A `sensitive-path` or `boundary` leg gives `quick` with `floor_cap: "quick"`;
  only a `routing` or `critical-finding` leg gives `full`. `sensitive-path` and
  `boundary` are evaluated on the declared and touched paths together, exempt
  or not, plus gitignored paths written since the task's `in_progress` event;
  `routing` and `critical-finding` are evaluated as on any final pass;
- every touched (never gitignored) path outside the declared set is
  classified by content, by the first rule that matches:
  a symlink or gitlink is a `special-entry` leg; a malformed path (a leading
  `/`, an empty, `.` or `..` segment, a control character, over 512 bytes) is
  a `governance-artifact` leg; the run's plan file or its `.routing.json`
  sidecar, wherever it lives, is a `governance-artifact` leg; a path with a
  segment lowercasing to `.context-index` (outside the repo-root `tests/`) is
  exempt when it is an `M` edit that is bookkeeping-only (the implemented
  spec's `status` going `review-passed` → `implemented`, its `updated` and
  `source-manifest`, `drift_detected: true` on any spec, a forward `Status`
  cell in its charter), an advisory under that context index's `research/`,
  `hygiene/blockers/` or `hygiene/recoveries/`, and otherwise a
  `governance-artifact` leg; an ordinary exempt path (below) or an exact
  provider-mirror regeneration is exempt; anything else is an advisory.
  A declared path in the same territory (a context-index path outside the
  repo-root `tests/`, the run's plan file or its sidecar) is classified by
  the same rules, and an escalating class (`governance-artifact` or
  `special-entry`) gives the leg `declared-governance` instead; its other
  classes add nothing, and a declared path is never counted or listed.
  Declaring a governance file does not exempt its edit; only bookkeeping
  does. The three tripwire-only legs (`governance-artifact`,
  `special-entry`, `declared-governance`) give `quick` with
  `floor_cap: null` and never `full`; each is recorded once, in first-seen
  order, and with a floor leg they follow it in `floor_legs`. Output
  Contract K's own-lifecycle-log `M` touch is removed before any of this.
  A path is an ordinary exempt path when it is under `tests/` or `docs/`,
  or when its basename, anywhere in the tree, is `README.md` or
  `*.test.<ext>` / `*.spec.<ext>` for a source extension (`js`, `mjs`, `cjs`,
  `ts`, `tsx`, `jsx`, `py`, `go`, `rb`, `rs`). A provider mirror
  `providers/<p>/skills/<rest>` is also exempt when it is an exact
  regeneration: `<p>` is a provider `scripts/sync-provider-skills.mjs`
  handles, the sync writes that path (never `agents/`, a nested `SKILL.md` or
  an `adev-*` skill, so a `lite` task that adds a new skill always lists
  those mirror paths), `skills/<rest>` is declared or touched, the mirror is a regular
  file whose content equals the sync's output for `skills/<rest>` as the diff
  sees it, and its mode equals the canonical file's (the sync gives each
  mirror its canonical file's executable bit). A deleted mirror is exempt only when
  `skills/<rest>` was deleted too. When the check cannot be computed (a
  missing, unreadable, symlinked or since-changed canonical file, a generator
  error, or a SHA-256 repository) the mirror is not exempt. The comparison
  uses git's stored blobs, so with `core.autocrlf=true` or `input`, or an
  `eol=crlf` attribute, on CRLF canonical files it also fails closed, and
  mirror regenerations are listed as advisories on such a checkout. This
  exemption covers the undeclared-path classification only: `sensitive-path`
  and `boundary` still see the mirror path. A special entry or a malformed
  path is never exempt;
- otherwise the task stays `lite`. When any path was an advisory, the result
  carries `undeclared_count` (every advisory path), `undeclared_paths` (those
  without `|`, a backtick, `<`, `>`, `[`, `]` or `, `, sorted, at most 20)
  and a `LITE_UNDECLARED_PATHS` warning; the final-pass event records both
  keys and `/adev:validate` shows them as an advisory row. An escalating task
  carries neither key.

An escalation returns `escalated_from: lite`, the holding `floor_legs` and a
`LITE_TRIPWIRE_ESCALATED` warning naming the task and legs. Continue at the
branch for the returned depth (section 6) without a second final pass.
`lite-mode.md` §3 has the escalated task's full procedure.

**Warning visibility, final pass.** Echo each warning in the response's `warnings` to the operator-facing transcript, by code, in addition to the persisted event: `REVIEW_DEPTH_FLOOR_APPLIED` naming its legs, and `LITE_TRIPWIRE_ESCALATED` naming the task and legs. A `ROUTING_SIDECAR_MISSING` warning here repeats the one the provisional pass or the `batches` advisory already handled for this `run_base`, so do not echo it. The final pass raises no routing-score warning. Echo by warning code, never from `floor_applied`: a `governance-artifact`, `special-entry` or `declared-governance` escalation returns `floor_applied: true` and those legs in `floor_legs` with only a `LITE_TRIPWIRE_ESCALATED` warning. Never announce a `governance-artifact`, `special-entry` or `declared-governance` escalation as `REVIEW_DEPTH_FLOOR_APPLIED`. A sensitive-path or boundary escalation carries both warnings, and both are echoed. A task that stays `lite` with an advisory carries `LITE_UNDECLARED_PATHS`; echo it with the task id and count.

**The `source` field.** Each `review_depth_resolved` event records where its
depth came from:

| `source` | Meaning |
|---|---|
| `tier-full-absolute` | `--tier full` |
| `policy-baseline` | `--tier quick`, or the project-wide `implement_mode` |
| `default-quick` | No `--tier` and no policy value: the `quick` fallback |
| `lite-grant` | A `lite` resolution, on either pass |
| `lite-tripwire` | A final-pass escalation from `lite` |

A floor leg keeps the baseline's `source` and sets `floor_applied` and
`floor_legs`. `lite_denied`, `lite_source` and `escalated_from` appear only in
the verb's JSON output, never in the event.

## 6. Branch on the resolved `depth`

### `full`

Reached through `--tier full`, a policy `full` baseline, a floor leg the lite
cap does not lower, or a `lite` tripwire escalation on a `routing` or
`critical-finding` leg. Run Step 2f
(Stage 1: Spec Compliance) then Step 2g (Stage 2: Code Quality) exactly as
written in `SKILL.md`. Behavior on this path is byte-identical to the
pre-graduated flow.

### `quick`

The default for a task with no floor leg and no `lite` grant, a task whose
`boundary` or `sensitive-path` floor the lite cap lowered (`floor_cap:
"quick"`), and the destination of a `governance-artifact`, `special-entry`, `declared-governance`,
`sensitive-path` or `boundary` tripwire escalation. Skip the two-stage path
and dispatch a **single** fresh reviewer subagent carrying the content of
`synthesized-reviewer-prompt.md` from this skill directory, plus the union of
both stages' context:

- Full task requirements from the plan
- The implementer's status report
- The acceptance criteria from the Live Spec
- The git diff (base SHA before task, head SHA after task)
- The Coding Standards section from the constitution
- Any concerns from the implementer (if `DONE_WITH_CONCERNS`)
- Secondary specialist matches from step 2b
- `Implementation mode: <mode>` (resolved in Step 1; `agent-default` for a task escalated from `lite` — see `lite-mode.md` §3), so the reviewer applies the test criterion for the mode the task was implemented under

Apply the same `cq-<n>` id-tagging and `evaluateStopCondition` convergence
discipline Stage 2 uses (`lib/loop-convergence.mjs`, unchanged) — the verdict
table in 2g applies verbatim, including the terminal `LOOP_NO_PROGRESS` /
`LOOP_REGRESSED` / `LOOP_BUDGET_EXHAUSTED` halt — capped at the
effective `review_cycles` value returned by the final pass above.

On completion, call `reportReviewRound(..., { stage: "synthesized", cycles: <n> })`
and add the `Review-round: synthesized=<n>` trailer to the task's single commit,
per `review-provenance.spec.md`. The `synthesized` stage replaces both
`spec-compliance` and `code-quality` on this task's provenance record — do not
also record those two stages.

The `quick` path's worst-case dispatch count is `1 × cap` where `full`'s is
`2 × cap`, because both stages read the same resolved cap.

### `lite`

Follow `<ADEV_ROOT>/skills/implement/references/lite-mode.md`. A task that
stays `lite` through its tripwire has no review loop, no `review_round` event
and no `Review-round:` trailer; its two `review_depth_resolved` events with
`depth: lite` are its review provenance.
