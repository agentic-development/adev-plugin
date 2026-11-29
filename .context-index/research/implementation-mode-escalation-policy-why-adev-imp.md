---
topic: "Implementation-mode escalation policy: why /adev:implement falls back to quick or full mode too often and too arbitrarily, and how to make escalation evidence-based, faster, and configurable per project"
date: "2026-11-28"
relates-to: ""
sources:
  - internal
  - web
status: draft
---

## Summary

This analysis covers only the shipped resolver: adev 0.28.2-next.1, the rigor ladder from ADR 0020. The installed `lib/implement/review-depth.mjs` is byte-identical to `origin/main`. The evidence comes from the user's ordinary projects (fde-core, portwell-core, mock-jira, mock-servicenow, mock-confluence), not from the adev repo.

**Result 1: the spec-wide risk label drives most escalations, and no project setting can change it.** Replaying the shipped resolver over 379 historical tasks on those projects, with `lite` authorized, escalates 51.7% of tasks. 77% of those escalations come from the spec's `risk_level: high`:
- the `risk-level` floor leg sends 31.4% of all tasks to `full`;
- the high-risk `lite` denial sends 8.4% to `quick`.

The only escape is relabelling the whole spec. That is what happened in today's one real post-ladder run: the user had the fde-core assessment spec lowered from `high` to `medium` just to unlock `lite`.

**Result 2: the post-run tripwire is the second cause, and in real use it fires mostly on noise.** In the live run it escalated 3 of 5 `lite` tasks (60%). All 3 reviews passed on the first cycle with suggestions only. One trip came from plan shorthand paths (`services/approval.py` for `src/fde_core/services/approval.py`), and two came from 2-file, 4- to 10-line edits. Across the replay corpus, 11 of 21 trips are bookkeeping, spec edits or empty boilerplate.

**Result 3: escalation is not where most of the time goes.** In the live run each escalation added about 1.3–2.3 minutes of wall time and 110k–147k tokens. That is about 11% of task wall time and 30% of tokens. The larger time costs were the implementer itself (9.8–15.3 minutes per task) and the human checkpoint on `assisted-agent` tasks.

## Findings

### Internal

#### F0. Scope and evidence base

**Shipped code.**
- `~/.claude-personal/plugins/cache/agentic-development/adev/0.28.2-next.1/lib/implement/review-depth.mjs` (813 lines) is identical to `origin/main:lib/implement/review-depth.mjs`, checked with `diff`.
- The ladder shipped in tag `adev-cli-v0.28.2-next.1` (2026-11-28 14:43Z).
- The plugin was installed for the user at 15:05Z (`~/.claude-personal/plugins/installed_plugins.json`).
- 0.28.1 and 0.28.2-next carry the pre-ladder 375-line resolver and are excluded.

**Evidence sources, by weight:**

| # | Source | What it is | Weight |
|---|---|---|---|
| E1 | `~/Development/fde/fde-core/.claude/worktrees/assessment-v2-core` lifecycle log `assessment-core-rev-4-assessment-v2.jsonl`, and transcript `~/.claude/projects/-Users-dpavancini-Development-fde/bd019025-…jsonl` | The **only post-ladder `/adev:implement` run in any user project**: run started 15:37Z today, 5 tasks complete, Task 6 in flight. `implementation_mode: agent-default`, policy `medium/low: lite` | Highest (real, current) |
| E2 | The shipped EV-5 replay (`origin/main:tests/evals/implement-rigor-ladder/replay-distribution.mjs --project-root …`), run read-only on each project's `HEAD` | Shipped resolver plus historical plans, routing sidecars and task commits from 5 non-adev projects, 379 tasks. Assumes `lite` is authorized | High (shipped rules on real codebases, simulated) |
| E3 | `review_round` events in those 5 projects' lifecycle logs (588 events) | Yield of the full reviews that actually ran, all pre-ladder | Medium (yield proxy) |
| E4 | EV-1 fixture runs at shipped commits (`origin/main:tests/evals/implement-rigor-ladder/results/*.json`) | Synthetic 7-task fixture | Low (synthetic) |

- **Other projects.** No other project has post-ladder events. adev-plugin-github-board, github-prereqs, fix-main, implementation-mode, pr-worktree, mock-* and portwell-core all end on or before 2026-11-27, with pre-ladder `source` values (`predicate-grant` / `predicate-denied`). `agentic-development-platform` has no lifecycle-state directory.
- **Caveat on E2.** E2 is weighted below E1 because it treats every task as `lite`-authorized, and only fde-core's policy authorizes `lite`. fde-core's `risk-policies.yaml` is uncommitted at `HEAD`, so the replay ran with no policy (default `quick`).

#### F1. Live run (E1): what escalated, why, what it found, what it cost

All of the run's tasks were provisionally granted `lite`, via `lite_source: policy`.

| Task | Final depth | Rule | Undeclared touched paths that tripped (diff of the task commit, replayed through the shipped `isTripwireExempt` and `readTaskFiles`) | Justified? | Review result | Added cost |
|---|---|---|---|---|---|---|
| 1 (fde-kit) | lite | none | none in fde-core | n/a | n/a | n/a |
| 2 (fde-kit) | lite | none | none in fde-core | n/a | n/a | n/a |
| 3 | quick | scope-mismatch | `src/fde_core/services/assessment_kit.py` (+6/−3), `tools/e2e_fdekit_ref` (+1/−1) | Benign. Both edits were needed by the pin move; the reviewer wrote: "The pin has to move in `tools/e2e_fdekit_ref`… because each hardcodes it" | 1 cycle, PASS_WITH_NOTES, 3 suggestions, no fix | reviewer 34 s, 110,496 tokens; 1 min 21 s from tripwire to done |
| 4 | quick | scope-mismatch | `src/fde_core/services/assessment.py` (+1/−1), `src/fde_core/services/tree.py` (+1/−1) | Benign. Two one-line ripple edits | 1 cycle, PASS_WITH_NOTES, 7 suggestions, "No blocker or important findings" | reviewer 73 s, 142,713 tokens; 1 min 54 s |
| 5 | quick | scope-mismatch | `src/fde_core/api/engagements.py`, `services/approval.py`, `services/audit.py`, `services/proposals.py` | **False positive.** All four were declared, but in the plan's shorthand (`` `services/approval.py` ``), which `readTaskFiles()` keeps verbatim | 1 cycle, PASS_WITH_NOTES, 3 suggestions, none blocking | reviewer 102 s, 146,885 tokens; 2 min 15 s |

- **Escalation rate.** 3 of 5 tasks: 60%, or 3 of 3 of the fde-core tasks that touched code. The only rule that fired was `scope-mismatch`.
- **Yield.** The three escalated reviews made no code change: every one passed on its first cycle, and every finding was a suggestion.
- **Total escalation cost.** 5.5 minutes of wall time out of 49 minutes for Tasks 3–5 (11%). 400k reviewer tokens against 925k implementer tokens (30% of the escalated tasks' tokens).
- **No trigger paths surfaced.** The resolver output names only the legs: `"warnings":[{"code":"LITE_TRIPWIRE_ESCALATED","message":"lite task 3 escalated to quick (scope-mismatch)","legs":["scope-mismatch"]}]`. The paths above had to be rebuilt by hand from the task commits. The orchestrator's notes could say only "lite escalated to quick (scope-mismatch)".
- **Where the time actually went:**
  - The implementers took 9.8, 13.0 and 15.3 minutes, using 243k, 331k and 351k tokens.
  - Tasks 1–2 are `assisted-agent`. Each stopped for the human checkpoint, and about 8 and 10 minutes passed between "waiting for your approval" and the next step.
  - From Task 3 on, the orchestrator dispatched an implementer subagent for each `lite` task ("Implement Task 3: pin and migration 0024"). `skills/implement/references/lite-mode.md` §2 says a `lite` task runs inline with no `Agent` dispatch.
- **The spec was relabelled to get `lite`.** At 15:07Z the orchestrator reported "the spec is `risk_level: high`, and adev never runs a high-risk task as lite." At 15:16Z the user said "Lower the spec to medium", and `risk_level: high` (commit `08bbc83`) became `medium` (commit `f0c2e5d`). The relabel also changes that spec's `review_mode`/`validate_mode` tier, even though the plan still carries four tasks marked `REQUIRES HUMAN APPROVAL`.
- **Cross-repo blind spot.** Tasks 1–2 edited only the `fde-kit` repository. The tripwire diffs only the fde-core worktree, so it saw nothing and both stayed `lite`. That is under-escalation, not over-escalation.

#### F2. Replay of the shipped resolver on ordinary projects (E2)

| Project | Tasks | Spec risk (high / med / low) | Routing (auto / assisted / human) | Final share (lite / quick / full) | `lite` trip rate |
|---|---|---|---|---|---|
| fde-core | 169 | 118 / 51 / 0 | 56 / 109 / 4 | 20.0 / 26.8 / **53.3%** | 1 of 4 matched |
| portwell-core | 70 | 28 / 28 / 14 | 37 / 33 / 0 | 41.0 / 18.9 / **40.0%** | 10 of 38 |
| mock-jira | 114 | 5 / 27 / 82 | 96 / 17 / 1 | 87.3 / 8.3 / 4.4% | 7 of 100 |
| mock-confluence | 20 | 0 / 20 / 0 | 18 / 2 / 0 | 89.4 / 10.6 / 0% | 1 of 17 |
| mock-servicenow | 6 | 0 / 0 / 6 | 6 / 0 / 0 | 50.0 / 50.0 / 0% | 2 of 4 |
| **All** | **379** | | | **48.3 / 19.3 / 32.5%** | **21 of 163 (12.9%)** |

Escalation causes across all 379 tasks (weighted, as the replay computes them):

| Cause | Tasks | % of tasks | % of escalations | Configurable per project today? |
|---|---|---|---|---|
| `risk-level` floor (high-risk spec, task not `auto-agent`) → full, incl. 10 combined with sensitive-path or routing | 119 | 31.4% | 60.7% | **No.** `policies.high.implement_mode` sets only the baseline, and the floor overrides it. `--tier quick` is overridden too. The only lever is editing the spec's `risk_level` |
| high-risk `lite` denial → quick baseline | 32 | 8.4% | 16.3% | **No.** ADR 0020 says "`lite` is never valid for high", enforced in `liteGrant()` |
| tripwire `scope-mismatch` → quick | 33.1 | 8.7% | 16.9% | **No.** The exemption tables `isTripwireExempt` / `isNeverExempt` are hard-coded |
| `sensitive-path` → quick (lite cap) | 8 | 2.1% | 4.1% | Extend-only (`sensitive-paths.yaml`); defaults cannot be removed |
| `routing` (human-only) → full | 5 | 1.3% | 2.6% | Indirectly, by re-routing |

- **Why the risk leg dominates.** Ordinary projects label most of their specs high: 70% of fde-core's tasks and 40% of portwell-core's. They also route most tasks `assisted-agent`: 109 of 169 in fde-core, and all 28 of portwell-core's high-risk tasks. The `risk-level` leg (`spec?.risk_level === 'high' && selectedAgent !== 'auto-agent'` in `resolveFloor()`) is spec-wide, so every task in such a spec goes to `full`, whatever the task touches.
- **Route's own scores disagree with the label.** Of the tasks in high-risk specs, route scored `blast_radius ≥ 0.6` (no worse than 3 of 5) on 63% in fde-core (97 of 155), 93% in portwell-core (26 of 28) and 5 of 5 in mock-jira.
- **Default sensitive paths are mostly accurate on these codebases.** The hits are `src/fde_core/api/auth.py`, `oauth.py`, `webapp/routers/auth.py` and `.github/workflows/*`. The one clear false positive is fde-core's `.env.example`, matched by `**/.env*`. This is not a material cause of escalation here.

#### F3. What tripped the tripwire on ordinary projects (E1 + E2, 24 trips)

| Class | Trips | Examples (changed lines) | Noise? |
|---|---|---|---|
| Plan shorthand paths not resolved | 1 | live Task 5 (`services/*.py`) | Noise |
| Own or sibling spec and charter edits (`*.spec.md` and `.context-index/` are never exempt) | 5 | mock-jira t1–t3 `issue-comments.spec.md`; mock-servicenow task-3 (+2 other specs' lifecycle logs, 4 lines); portwell `cards` t5 | Noise. The constitution requires spec and ADR updates |
| Hook bookkeeping (`.context-index/.reminder-counter`, `tasks.json`) | 5 (+1 mixed) | portwell sign-in t2, t3, t5, t6, t7 (2 lines each) | Noise. Now gitignored in portwell, so it would not trip live; it is an artefact of the historical record |
| Empty Python boilerplate | 1 | portwell `scripts/__init__.py` (0 lines) | Noise |
| Small, real ripple edits (≤ 2 files, ≤ 20 lines) | 4 | live t3 (10 lines), live t4 (4), mock-servicenow `static/index.html` (2), portwell `app/db.py` (2) | Benign |
| Non-standard test directories (`tests_e2e/`, `tests_webapp/`) | part of 3 | mock-confluence t2, mock-jira t4, portwell t1 | Noise for the test part |
| Real undeclared code or assets > 20 lines | 4 | mock-confluence `static/js/knowledge.js` + e2e (53 lines), mock-jira `static/css/board.css` (24 and 102 lines), `mcp_server/server.py` (23) | Plausible |
| Dependency manifests | 2 | mock-jira `requirements.txt`, portwell `requirements.txt` | Justified |
| Other (`.gitignore`, `src/…/transfer.py`, sizes unknown) | 2 | | Undetermined |

- **Noise count.** 13 of the 24 trips are noise: shorthand, spec/charter edits, bookkeeping, boilerplate. Only 6–8 are trips a reviewer plausibly needed to see.
- **`TEST_BASENAME_RE` misses these layouts.** Python projects keep tests under `tests/`, so Python file naming is not what trips here. What trips is sibling test directories like `tests_e2e/`, because `isTripwireExempt()` exempts only the repo-root `tests/` and `docs/`.

#### F4. Does escalation predict review yield? (E3)

These full reviews ran on the 5 projects before the ladder. Each task is classified by what the shipped resolver would now do with it.

| Shipped classification | Tasks with review data | Needed > 1 review cycle |
|---|---|---|
| `lite` kept | 116 | 12 (10.3%) |
| tripwire → quick | 17 | 6 (35%), but 5 of the 6 were noise-triggered (portwell `.reminder-counter` ×4, mock-jira own-spec edit). The trigger did not point at what the review found |
| `risk-level` → full | 34 | 5 (14.7%) |
| sensitive-path → quick | 7 | 2 (29%) |

- **Per review stage, all 5 projects:**
  - spec-compliance needed a second cycle on 10 of 280 tasks (3.6%) and records no finding counts;
  - code-quality needed a second cycle on 53 of 284 (18.7%), with 152 findings;
  - the synthesized reviewer needed a second cycle on 2 of 24 (8%).
- **Interpretation.** The `risk-level` leg buys a second review stage that has the lowest observed yield. Its tasks needed a second cycle at nearly the same rate as tasks that would stay `lite` (14.7% vs 10.3%). The sample is small and the tasks are not otherwise matched, so this is suggestive only.
- **Missing data.** `review_round` carries no severity, and nothing links a finding to the path that triggered the escalation. Yield per rule cannot be measured rigorously today.

#### F5. Synthetic fixture (E4), for scale only

| Arm | Wall clock | Dispatches | Edge probes | Seeded defects |
|---|---|---|---|---|
| plain Claude Code | 2.2 min | 0 | 53/54 | all 4 caught at implement |
| `lite` (shipped rev 4, `d5a68f2`) | 9.3 min | 4 | 53/54 | 4/4 |
| `quick` | 22.6 min | 17 | 51/54 | 4/4 |
| `full` | 31.6 min | 24 | 53/54 | 4/4 |

On this fixture, escalating from `lite` to `full` triples wall time and catches nothing more.

### Web

- **Meta RADAR.** [arXiv 2605.30208](https://arxiv.org/html/2605.30208)
  - Eligibility is decided in ordered layers: authorship and source, static heuristics, a Diff Risk Score percentile, an LLM reviewer that auto-accepts at confidence ≥ 8/10 with only "safe" change categories, then deterministic checks. Any failure routes the diff to human review.
  - Thresholds are **configurable per organization** (`OrgRADARPolicyConfig`, "configurable thresholds that allow each organization to calibrate its risk appetite") and per runbook.
  - Runbook eligibility rests on a 60-day track record: zero production incidents, low revert and rejection rates, a minimum landed count.
  - Relaxing DRS from p25 to p50 raised approvals to 60.31%. RADAR-reviewed diffs showed 1/3 the revert rate and 1/50 the incident rate of non-RADAR diffs (observational).
- **Meta Diff Risk Score gating.** [arXiv 2410.06351](https://arxiv.org/html/2410.06351v1) and the [Meta engineering blog](https://engineering.fb.com/2025/08/06/developer-tools/diff-risk-score-drs-ai-risk-aware-software-development-meta/)
  - Risk is scored **per change**, not per project area.
  - Gating is a tunable "top X% riskiest" knob.
  - Escalation is judged by yield: the top 5%, 10% and 50% gated captured 18.7%, 27.9% and 84.6% of incidents.
- **Just-in-time defect prediction.** Risk is attached to each change, judged by effort-aware metrics (defects caught per unit of review), and explained to the reviewer. Sources: [Yu et al., EMSE 2024](https://rebels.cs.uwaterloo.ca/papers/emse2024_yu.pdf), [JIT feature sets](https://ar5iv.arxiv.org/html/2209.13978), [effort-aware JIT](https://quarxiv.authorea.com/doi/full/10.36227/techrxiv.171440925.50536437/v1), [large-scale JIT QA study, TSE](https://sail.cs.queensu.ca/data/pdfs/TSE_ALarge-ScaleEmpiricalStudyOfJust-in-TimeQualityAssurance.pdf).
- **LLM reviewer precision.**
  - 60–70% of LLM review comments go unresolved ([arXiv 2510.05450](https://arxiv.org/html/2510.05450v1)).
  - BitsAI-CR reports 75% peak precision and an "Outdated Rate" proxy ([arXiv 2501.15134](https://arxiv.org/pdf/2501.15134)).
  - LLM reviewers over-correct on conformance judgments ([arXiv 2603.00539](https://arxiv.org/pdf/2603.00539)).
  - See also [arXiv 2508.18771](https://arxiv.org/html/2508.18771v2), [arXiv 2412.18531](https://arxiv.org/html/2412.18531v2) and [arXiv 2505.17928](https://arxiv.org/pdf/2505.17928).
  - Implication: a raw finding count, like the 3 and 7 suggestions in F1, is not yield.
- **Policy-as-code thresholds.** Flagger and Argo Rollouts declare promotion and abort thresholds per environment as versioned config. They warn that "too lenient, and you risk promoting broken releases. Too strict, and deployments stall unnecessarily." Sources: [Flagger thresholds](https://oneuptime.com/blog/post/2026-03-06-configure-flagger-canary-promotion-thresholds-flux/view), [Datadog](https://www.datadoghq.com/blog/feedback-loops-progressive-delivery/), [Argo Rollouts](https://kube-dojo.github.io/platform/disciplines/delivery-automation/release-engineering/module-1.2-argo-rollouts/).
- **Google review practice.** Google reviews almost every change and keeps changes small; it does not use risk-based skipping. Sources: [SWE at Google, ch. 9](https://abseil.io/resources/swe-book/html/ch09.html), [arXiv 1702.01715](https://arxiv.org/pdf/1702.01715), [CS846 summary](https://plg.uwaterloo.ca/~migod/846/current/summaries/10-Youssef-GoogleCodeReview-summary.pdf).

## Code Examples

The spec-wide risk leg that no policy can lower (`lib/implement/review-depth.mjs`, `resolveFloor`, shipped 0.28.2-next.1):

```javascript
if (spec?.risk_level === 'high' && selectedAgent !== 'auto-agent') legs.push('risk-level');
// ...
if (floor_applied) finalDepth = capped && depth !== 'full' ? 'quick' : 'full';  // LITE_CAP_LEGS = {boundary, sensitive-path} only
```

The high-risk `lite` denial (`liteGrant`, same file):

```javascript
if (riskLevel === 'high') return deny('high-risk');
```

The live false positive (E1, Task 5). The plan's `Files:` block declares paths in shorthand:

```
- Modify: `src/fde_core/services/assessment.py`, `services/approval.py`, `services/proposals.py`, `services/audit.py`, `api/engagements.py`, …
```

`readTaskFiles()` (shipped `lib/test-strategies/task-files.mjs`) returns `"services/approval.py"` verbatim. The touched file is `src/fde_core/services/approval.py`, so the tripwire counts a declared file as undeclared.

A sketch of a per-project configuration shape, for discussion. It would live in `.context-index/governance/risk-policies.yaml` and be read at `run_base` like every other governance input:

```yaml
policies:
  high:
    implement_mode: quick
    implement_floor: full          # NEW: what the risk-level leg raises to (full | quick); default full = today
    allow_lite: false              # NEW: ADR-0020 currently hard-codes false
implement_escalation:              # NEW section
  risk_scope: spec                 # spec (today) | task: use a per-task `Risk:` plan line, else route's blast_radius
  tripwire:
    exempt_globs: ["tests_*/**", "test/**", "**/__tests__/**"]
    allow_spec_edits: own          # none (today) | own (own spec, its charter, depends-on specs) | all
    bookkeeping_globs: [".context-index/tasks/**"]
    tolerate_undeclared: { max_files: 2, max_changed_lines: 20, never: ["**/requirements*.txt", "**/package.json", "**/pyproject.toml"] }
```

## Recommendations

The projected rates below are for the 379-task replay corpus (E2) and the live run (E1). Projections that stack several changes are additive estimates, not separate replays. Each recommendation says what it needs (an ADR-0020 amendment or a spec revision) and whether projects could configure it.

### 1. Make the high-risk floor task-scoped and configurable

**Impact.** Largest by far: 77% of escalations on ordinary projects.

**Proposal.**
- Let the `risk-level` leg raise a task to `policies.high.implement_floor`, which defaults to `full` so today's behavior is unchanged.
- Add `implement_escalation.risk_scope: task`. Under it, the leg and the `high-risk` grant denial read a per-task `Risk:` line written by `/adev:plan` and checked by `/adev:route`. When there is no such line, they read route's `blast_radius` score: a task scored below 0.6 keeps the spec's high label.
- Keep `sensitive-path`, `boundary` and `routing: human-only` as they are.
- Under `allow_lite: true`, a sensitive-path or boundary hit on a high-risk spec still gives at least `quick`.

**Projected effect.**
- With `high: implement_floor: quick`: `full` falls from 32.5% to 1.3% of tasks. `lite` stays at 48.3%, and `quick` rises to about 50%.
- With `allow_lite: true` on high (an operator opt-in), and the current trip rate applied: about 81% `lite`, 18% `quick`, 1.3% `full`.
- Live run: the user would not have needed to relabel the spec. Tasks carrying `REQUIRES HUMAN APPROVAL` could keep a task-level `Risk: high`.

**Needs.** An ADR-0020 amendment, because it reverses "`lite` is never valid for high" and the spec-wide risk leg. It also needs spec revisions to `implement-rigor-ladder.spec.md` and `graduated-review-depth-rev-13-rigor-ladder.spec.md`, plus a `/adev:plan` output-contract revision for the `Risk:` line.

**Configurable.** Yes, in `risk-policies.yaml`.

**Principles.** Graduated rigor stays per task and auditable. No dependencies are added (Non-Negotiable 1).

### 2. Record why each escalation happened, and what it bought

**Impact.** This is what makes every other change measurable.

**Proposal.**
- Add `trigger_paths` (first 10) and a separate `tripwire_legs` to `review_depth_resolved`.
- Echo them in `LITE_TRIPWIRE_ESCALATED`.
- Add `findings_by_severity` to every `review_round`, including spec-compliance.
- Add a read-only `adev implement escalation-report`. Per rule, it should report escalations, Critical and Important findings, fix cycles, reviewer minutes and tokens.

**Evidence.** In E1 the paths had to be rebuilt by hand from commits, and none of the three escalations recorded a severity.

**Needs.** A spec revision to the event schema and `review-provenance`. ADR 0020 already lists `tripwire_legs` as a follow-up. No ADR needed.

**Configurable.** Not applicable; this is always on.

**Principles.** The logic lives in a CLI verb, not skill prose (Non-Negotiable 2). Node built-ins only.

### 3. Remove the tripwire's noise sources

**Impact.**
- Trip rate falls from 12.9% to 6.1% on the corpus.
- The live run falls from 3 of 5 trips to 2 of 5.
- Combined with recommendation 4, the live run reaches 0 of 5.

**Proposal.**
- **(a) Shorthand paths.** Resolve `Files:` paths against the previous full path's directory. Alternatively, lint them at `/adev:plan` with a `PLAN_PATH_UNRESOLVED` warning; this is a bug-level fix.
- **(b) Spec edits.** Let a task edit its own spec, that spec's charter, and the specs in its `depends-on` without tripping. List those edits in `/adev:validate` instead.
- **(c) Bookkeeping.** Exempt adev's own bookkeeping files: other specs' lifecycle logs, `.context-index/tasks/**` and hook counters. The replay already excludes most of these, so live and replay disagree today.
- **(d) Test directories.** Make test directories configurable, for layouts such as `tests_e2e/`.
- **(e) Empty files.** Ignore zero-line `__init__.py`.

**Needs.**
- (a) is a spec revision of the plan / task-files parser contract.
- (b), (c) and (e) amend ADR 0020's BEH-7 never-exempt list, so they need an ADR-0020 amendment.
- (d) needs a spec revision.

**Configurable.** (b), (c) and (d) via `implement_escalation.tripwire` in `risk-policies.yaml`, pinned at `run_base`. Symlinks, `..` and other structural never-exempt rules stay fixed.

**Principles.** Constitution consistency: spec and ADR updates are mandated, so they should not be penalized.

### 4. Replace single-path trips with a tolerance band

**Impact.**
- Trip rate falls from 6.1% to 4.9% on the corpus, after recommendation 3.
- The live run reaches 0 of 5: Task 3 changed 2 files and 10 lines, Task 4 changed 2 files and 4 lines.

**Proposal.**
- Undeclared, non-sensitive, non-boundary changes within N files and M lines stay `lite` and are listed in `lite-report`. The suggested default is 2 files and 20 lines.
- Dependency manifests never get the tolerance, because both dependency trips (F3) were justified.

**Needs.** An ADR-0020 amendment, because it changes tripwire semantics.

**Configurable.** Yes, via `implement_escalation.tripwire.tolerate_undeclared`.

**Principles.** Escalation proportional to the evidence, as in the effort-aware review literature.

### 5. Scope the escalated review to the trigger

**Impact.** Cost. Each live escalation re-reviewed the entire task, at 110k–147k tokens and 34–102 seconds. Task 3's reviewer read the whole migration to vet two ripple edits.

**Proposal.** For a `scope-mismatch` escalation, give the `quick` reviewer the trigger hunks and their call sites. Floor-leg escalations keep the whole-task review.

**Needs.** A spec revision to `lite-mode.md` §3 and the `graduated-review-depth` contract. No ADR needed.

**Configurable.** Optional: `implement_escalation.tripwire.review_scope: trigger | task`.

### 6. Address the time that isn't escalation

**Impact.** Larger than escalation in E1.

**Proposal.**
- **(a) Inline execution.** Enforce or explicitly allow inline execution for `lite` tasks. The E1 orchestrator dispatched implementer subagents for `lite` Tasks 3–6, contrary to `lite-mode.md` §2, at 9.8–15.3 minutes and 243k–351k tokens each. Either make inline execution a checked step, or add `implement.lite_execution: inline | subagent` and measure both.
- **(b) Human checkpoints.** Count the `assisted-agent` checkpoint wait (about 8 and 10 minutes for Tasks 1–2) as part of the cost a project chooses when it routes `assisted-agent`, and surface it in the run summary.

**Needs.** A spec revision for (a). (b) is a reporting change.

**Configurable.** (a) in the manifest's `implement.*` section.

### 7. Close the cross-repo blind spot

**Impact.** Correctness: under-escalation.

**Problem.** Tasks that edit a sibling repository (E1 Tasks 1–2, in `fde-kit`) pass the tripwire because it diffs only the current worktree.

**Proposal.** Either diff every repository the task's `Files:` names, or deny `lite` for tasks whose declared files sit outside the project root.

**Needs.** A spec revision. It is an ADR-0020 amendment if it adds a grant condition.

**Configurable.** No; this is a safety property.

### 8. Consider folding `full`'s spec-compliance stage

**Impact.** Speed of the `full` path that remains.

**Evidence.** On user projects, spec-compliance needed a second cycle on 3.6% of tasks, against 18.7% for code-quality (F4).

**Proposal.** Run the two stages concurrently, or fold a spec checklist into the synthesized reviewer. Gate this on recommendation 2's data.

**Needs.** A spec revision of implement's two-stage contract. Today's Red Flags forbid starting code quality before spec compliance passes.

**Configurable.** Possibly, as `implement_escalation.full_mode: sequential | concurrent`.

### 9. Minor: narrow `**/.env*`

**Impact.** Small.

**Proposal.** `**/.env*` matches fde-core's `.env.example`. Allow suppressing a default glob only when a narrower replacement is supplied, for example `**/.env` and `**/.env.*` minus `*.example`.

**Needs.** A spec revision to `sensitive-paths`, which is extend-only today.

**Configurable.** Yes, in `sensitive-paths.yaml`.

### Projected escalation rate under the recommendations

Corpus figures are from the 379-task replay; live figures are from the 5 completed E1 tasks.

| Scenario | lite | quick | full | Live run trips |
|---|---|---|---|---|
| Shipped today | 48.3% | 19.3% | 32.5% | 3/5 |
| + recs 3 and 4 (tripwire fixes only) | ≈ 54% | ≈ 13% | 32.5% | 0/5 |
| + rec 1 with `high.implement_floor: quick` | ≈ 54% | ≈ 45% | 1.3% | 0/5 |
| + rec 1 with `high.allow_lite: true` | ≈ 90% | ≈ 9% | 1.3% | 0/5 |

The second row shows that tripwire fixes alone barely move `full` on ordinary projects. The spec-wide risk floor is the lever.

## References

**Internal: shipped code** (`~/.claude-personal/plugins/cache/agentic-development/adev/0.28.2-next.1/`, identical to `origin/main`)
- `lib/implement/review-depth.mjs`: `liteGrant`, `resolveFloor`, `liteTripwire`, `isTripwireExempt`, `isNeverExempt`, `LITE_CAP_LEGS`
- `lib/test-strategies/task-files.mjs`: `readTaskFiles`, which keeps shorthand paths verbatim
- `lib/test-strategies/sensitive-paths.mjs`: `DEFAULT_SENSITIVE_PATHS`, extend-only
- `templates/risk-policies-template.yaml`: the `implement_mode` contract
- `skills/implement/references/lite-mode.md`: inline execution (§2) and the tripwire (§3)
- `origin/main:.context-index/adrs/0020-implement-rigor-ladder.md`
- `origin/main:tests/evals/implement-rigor-ladder/replay-distribution.mjs` (EV-5) and `results/*.json` (EV-1)

**Internal: usage evidence**
- `~/Development/fde/fde-core/.claude/worktrees/assessment-v2-core/.context-index/lifecycle-state/assessment-core-rev-4-assessment-v2.jsonl`
- The same worktree's plan, `.context-index/specs/features/assessment/assessment-core-rev-4-assessment-v2.plan.md`, and commits `f3592bd`, `af63511`, `668cccc`, `08bbc83`, `f0c2e5d`
- `~/.claude/projects/-Users-dpavancini-Development-fde/bd019025-51ac-4148-8d14-5c03d45aafea.jsonl`: resolver outputs, reviewer reports, usage
- `.context-index/lifecycle-state/*.jsonl` in `~/Development/fde/fde-core`, `~/Development/adev-course/{portwell-core,mock-jira,mock-servicenow,mock-confluence}`: 588 `review_round` events
- Replay outputs in the session scratchpad (`ev5/*.json`), not committed

**Web**
- [RADAR, arXiv 2605.30208](https://arxiv.org/html/2605.30208)
- [Moving Faster and Reducing Risk, arXiv 2410.06351](https://arxiv.org/html/2410.06351v1)
- [Meta: Diff Risk Score](https://engineering.fb.com/2025/08/06/developer-tools/diff-risk-score-drs-ai-risk-aware-software-development-meta/)
- [Yu et al., EMSE 2024](https://rebels.cs.uwaterloo.ca/papers/emse2024_yu.pdf)
- [JIT feature sets](https://ar5iv.arxiv.org/html/2209.13978)
- [Effort-aware JIT](https://quarxiv.authorea.com/doi/full/10.36227/techrxiv.171440925.50536437/v1)
- [JIT QA, TSE](https://sail.cs.queensu.ca/data/pdfs/TSE_ALarge-ScaleEmpiricalStudyOfJust-in-TimeQualityAssurance.pdf)
- [arXiv 2510.05450](https://arxiv.org/html/2510.05450v1)
- [arXiv 2508.18771](https://arxiv.org/html/2508.18771v2)
- [arXiv 2412.18531](https://arxiv.org/html/2412.18531v2)
- [BitsAI-CR, arXiv 2501.15134](https://arxiv.org/pdf/2501.15134)
- [arXiv 2505.17928](https://arxiv.org/pdf/2505.17928)
- [arXiv 2603.00539](https://arxiv.org/pdf/2603.00539)
- [SWE at Google, ch. 9](https://abseil.io/resources/swe-book/html/ch09.html)
- [arXiv 1702.01715](https://arxiv.org/pdf/1702.01715)
- [CS846 Google review summary](https://plg.uwaterloo.ca/~migod/846/current/summaries/10-Youssef-GoogleCodeReview-summary.pdf)
- [Flagger thresholds](https://oneuptime.com/blog/post/2026-03-06-configure-flagger-canary-promotion-thresholds-flux/view)
- [Datadog: progressive delivery](https://www.datadoghq.com/blog/feedback-loops-progressive-delivery/)
- [Argo Rollouts analysis](https://kube-dojo.github.io/platform/disciplines/delivery-automation/release-engineering/module-1.2-argo-rollouts/)
