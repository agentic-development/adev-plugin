---
topic: "Can the spec risk_level tag be removed in favour of the routing classification alone?"
date: "2026-12-06"
relates-to: ".context-index/specs/cross-cutting/graduated-rigor-tiers.spec.md"
sources:
  - internal
  - "local:~/Development/fde/fde-core"
  - "local:~/Development/fde/fde-readiness-kit"
status: draft
---

## Summary

**The routing classification can replace `low` and `medium`, but not `high`.**

- **`high` carries information that routing lacks.** In the two projects with enough data, tasks on `high` specs needed far more review rework than `medium` tasks with the same route and the same review depth: 65% vs 40% for `auto-agent`, 78% vs 48% for `assisted-agent` (adev-plugin). fde-readiness-kit shows the same order.
- **`low` and `medium` behave alike.** Their rework rates are close (fde-readiness-kit: 15% vs 18%), and routing's quick signal already covers what the split does.
- **`high` is often the only reason for extra rigor.** Where it is set, it alone forced full review in 42 of the 80 per-task depth decisions logged on `high` specs, and thorough tests in 41 of 41.
- **Routing cannot replace it in one place.** `/adev:review-specs` reads the level before any routing exists.

**Recommendation.** Collapse the three levels into one optional flag that means exactly what `high` means today. Make routing the default for everything else. Delete the two policy fields nothing reads. Guard the flag against overuse: fde-core marks 64% of its specs `high`, and at that rate the flag stops meaning anything.

**On whether full review is worth it** (see that section):
- **Spec review:** full review finds real blockers on first reviews, about three times as often as quick in fde, so it earns its cost there. Its reviewer panel overlaps heavily, and the security reviewer rarely catches anything alone.
- **Implement review:** the two-stage form's extra reviewer was the only one to send a task back in just 3–6% of tasks, about 10% of the tasks forced to full by `high`. So the flag should drive full *spec* review and routing, not two-stage per-task review.

## Where `risk_level` is read

| Consumer | What it decides | Routing data exists then? | Can routing replace it? |
|---|---|---|---|
| `/adev:review-specs` (`review_mode`, `require_review`) | Quick vs full spec review | No: it runs before plan and route | No. Only `/adev:work`'s "easy" judgment or `--tier` is available |
| `/adev:route`, second override rule | `high` → at least `assisted-agent` | Being computed | No: the level is an input to routing |
| Implement depth baseline (`implement_mode`, `lib/governance/rigor-mode.mjs`) | Default review depth per task | Yes | Partly |
| Implement `lite` gate (`liteGrant`, `lib/implement/review-depth.mjs`) | Refuses `lite` on `high` | Yes | Only by redefining what counts as high-risk |
| Implement floor, `risk-level` leg (`lib/implement/review-depth.mjs`) | `high` and not `auto-agent` → full two-stage review | Yes | Not equivalent (see "Costs of removing `high`") |
| Test depth (`lib/test-strategies/depth.mjs`) | Baseline depth, plus `high` floors to `thorough` | Yes | The baseline yes, the floor no |
| `/adev:validate` (`validate_mode`) | Quick vs full validation | Yes | Yes: roll up `quickTierSignal` across the spec's tasks |
| `require_hitl_approval`, `additional_gates` | Declared in `risk-policies.yaml` | — | Nothing reads them. Dead config |

The project-wide `risk_tier` (`prototype` / `standard` / `strict`, `lib/risk-tiers/`) is a separate setting and is out of scope. It picks which policy bundle applies. The bundled `prototype` and `strict` policies set identical rows for `high`, `medium` and `low`, so only `standard` uses the level to change policy values. The hard-coded rules that read the level apply under every tier: the route override, the `lite` refusal and both floors.

## Evidence: specs and routing files

The same pattern holds in all three projects: the higher the level, the fewer tasks were routed `auto-agent`. Routing picks up part of the signal, not all of it.

| Project | Specs | high / medium / low (none set) | Routing files |
|---|---|---|---|
| adev-plugin | 303 | 32 / 141 / 94 (36) | 74 |
| fde-core | 36 | 23 / 10 / 3 | 15 |
| fde-readiness-kit | 42 | 9 / 22 / 10 (1) | 31 |

Routing results in adev-plugin, for specs that have a routing file:

| `risk_level` | Specs | Tasks routed `auto-agent` | Specs where every task is `auto-agent` |
|---|---|---|---|
| low | 20 | 82% | 65% |
| medium (incl. none set) | 45 | 72% | 36% |
| high | 9 | 44% | 22% |

46 tasks on `high` specs were routed `auto-agent`, and fde-core logs 10 more. All of those routing files predate the "high → at least `assisted-agent`" rule, which was added on 2026-11-18. Without that rule, routing on its own let high-risk work run unattended.

## Evidence: lifecycle logs

**Sources.** The `.context-index/lifecycle-state/*.jsonl` files of adev-plugin (243 logs), fde-core (33) and fde-readiness-kit (38). Each event was joined to its spec's `risk_level` and to its task's routing entry.

**Not included:**
- The fde workspace root has two logs and no specs.
- fde-sim has no `.context-index`.
- Worktree copies under `fde/.worktrees`, `fde/.claude/worktrees` and `fde-core/.worktrees` were skipped as duplicates.

**Rework measure.** "Multi-cycle" means a task needed more than one review cycle in at least one review stage, using the `review_round.cycles` field.

### Rework by risk level, within each route

| Project | Level / route | Tasks | Multi-cycle |
|---|---|---|---|
| adev-plugin | high / auto-agent | 17 | **65%** |
| adev-plugin | medium / auto-agent | 63 | 40% |
| adev-plugin | low / auto-agent | 5 | 20% |
| adev-plugin | high / assisted-agent | 23 | **78%** |
| adev-plugin | medium / assisted-agent | 21 | 48% |
| fde-readiness-kit | high / auto-agent | 13 | **31%** |
| fde-readiness-kit | medium / auto-agent | 29 | 17% |
| fde-readiness-kit | low / auto-agent | 17 | 12% |
| fde-readiness-kit | high / assisted-agent | 19 | **58%** |
| fde-readiness-kit | medium / assisted-agent | 19 | 32% |
| fde-readiness-kit | low / assisted-agent | 10 | 20% |
| fde-core | high / auto-agent | 22 | 9% |
| fde-core | high / assisted-agent | 65 | 29% |
| fde-core | medium / auto-agent | 8 | 63% |
| fde-core | medium / assisted-agent | 6 | 83% |

**Higher review depth doesn't explain the gap.** One could argue that `high` tasks rework more only because they get full review, which has more stages to fail. In adev-plugin that doesn't hold:
- Every `assisted-agent` task got full review, `medium` and `high` alike.
- 20 of the 23 `medium` / `auto-agent` tasks with a logged depth decision got full review too.

So at the same depth, `high` still reworked about 25 points more often. The level carries information that the four routing scores don't.

**fde-core points the other way, and inflation explains it.** 23 of its 36 specs are `high`, and only 14 tasks sit on `medium` specs, too few to compare reliably. fde-core also customised its policy file: it differentiates levels even though its tier is `prototype`. A flag on two thirds of the specs no longer separates anything. This argues for a narrow, guarded flag, not for keeping three levels.

### `low` vs `medium`

The rework rates hardly differ: fde-readiness-kit 15% vs 18% (27 and 73 tasks), adev-plugin 33% vs 43% (only 9 `low` tasks). Spec-level outcomes give the same picture. Debug interventions per spec in adev-plugin: high 0.29, medium 0.23, low 0.17. That is a mild gradient, mostly carried by `high`.

### How often `high` alone decided the rigor

These counts cover each task's last logged depth decision on a `high` spec. "Decisive" means `risk-level` was the only floor leg.

| Project | Review-depth decisions on `high` specs | Full review | Forced by `risk-level` alone | Test-depth decisions on `high` specs | Thorough, forced by `risk-level` alone |
|---|---|---|---|---|---|
| adev-plugin | 40 | 40 | 12 | 28 | 28 |
| fde-core | 24 | 24 | 16 | 10 | 10 |
| fde-readiness-kit | 16 | 16 | 14 | 3 | 3 |

Totals: 42 of 80 review-depth decisions and 41 of 41 test-depth decisions on `high` specs were forced by the level alone. The `risk-level` leg appears on 117 of the 326 review-depth decisions logged in total, including provisional passes.

### Operators push back on `high`

Six review and validation reports record the operator passing `--tier quick` explicitly to override `risk_level: high`: four in fde-core and two in adev-plugin. fde-core is also the project with the inflated flag. The flag is sometimes set more heavily than the operator wants, which is a second argument for narrowing it and attaching a reason.

## Is full review worth it, and did the specs flagged for it need it?

Full review means two different things at two lifecycle points, and the answers differ.

### Implement: two-stage per-task review

`full` runs a spec-compliance reviewer and then a code-quality reviewer for each task. `quick` runs one synthesized reviewer. A stage "sent work back" when its `review_round.cycles` is greater than 1.

| Project | Full-reviewed tasks | Sent back by any stage | By code-quality | By spec-compliance | **Spec-compliance was the only stage to send it back** |
|---|---|---|---|---|---|
| adev-plugin | 177 | 42% | 38% | 12% | **4% (7)** |
| fde-core | 102 | 32% | 26% | 8% | **6% (6)** |
| fde-readiness-kit | 104 | 30% | 27% | 8% | **3% (3)** |

- **Almost all of full review's catches come from the code-quality stage.** The spec-compliance stage, the second reviewer that full adds, was the only stage to send work back in 3–6% of tasks. A single synthesized reviewer covers both concerns in one pass, so what full adds over quick is bounded by roughly that 3–6%.
- **For tasks forced to full by `risk_level: high` alone** (20 tasks across the three projects), 7 were sent back. In only 2 of those (10%) was spec-compliance the only stage to object. On fde-core's 89 full-reviewed `high` tasks, that figure is 4 (4.5%).
- **Quick-review catch rates swing too widely to compare:** 72% in adev-plugin (39 tasks), 20% in fde-core (10), 3% in fde-readiness-kit (34). Quick is assigned to easier work, so these numbers say nothing about how much quick misses.
- **No escaped-defect signal either way.** Specs whose tasks all got full review had debug interventions or validate failures at rates indistinguishable from the rest (fde-readiness-kit: zero in every group). The samples are tiny.

**Verdict for implement:** two-stage review is not worth its cost as a floor. It costs one extra reviewer subagent per task for unique catches in about 1 task in 20, including on `high` specs. Most `high`-forced full reviews were not needed.

### Spec review (`/adev:review-specs`): a reviewer panel vs one synthesized reviewer

Each row below counts first reviews only, so later revisions don't skew the rates.

| Project | Full: share of first reviews that FAILed | Quick: share of first reviews that FAILed |
|---|---|---|
| adev-plugin | 40% (90 runs) | 53% (17) |
| fde-core | 67% (18) | 20% (10) |
| fde-readiness-kit | 60% (5) | 20% (30) |

Re-reviews show the same split in fde: full 44–57%, quick 14–18%.

- **The blockers full review found in fde were real.** Examples: an approval-gate bypass through PUT/POST, a deadlock between `FOR UPDATE` and FK `KEY SHARE`, admin routes stamping the wrong channel for CLI tokens, a revocation racing token rotation, personal names leaking into an export.
- **Quick review also caught real blockers** (path traversal, a revocation race, 10 contract divergences in one run), but it blocked a third as often in fde.
- **The panel is largely redundant.** In 36 of the 47 failing full runs in adev-plugin (77%), and 10 of 23 in fde-core (43%), two or more reviewers blocked. The notes often say so outright: "CON-2 = SA-1", "same order contradiction", "same Participants gap".
- **Which reviewer catches problems no one else does:** consistency-analyzer in adev-plugin (6 of the 11 single-reviewer blocks); structural-architect in fde (11 of 16).
- **The security reviewer was the only blocker in 2 runs across all three projects** (both in adev-plugin, none in fde's 55 runs). It did catch real issues, but each time another reviewer flagged the same problem.
- **Full review of `low` specs found nothing:** 19 full runs on `low` specs in adev-plugin, 0 FAILs.

**Verdict for spec review:** full review earns its cost on first reviews of consequential specs, which is where `high` is set. It is wasted on `low` specs, and the always-on security reviewer adds cost with little unique yield.

### What this changes in the recommendation

- **The high-risk flag should keep only its spec-review effect** (full review) and its routing effect (no `auto-agent`). Its implement-time effect, forcing two-stage review on every task, mostly bought nothing and can go.
- **Make one synthesized reviewer the default for implement review.** Keep the two-stage form only for `human-only` tasks and sensitive or boundary paths.
- **Shrink the spec-review panel to structural and consistency.** Add security only when the spec touches auth, tokens, PII or sensitive paths.
- **Test depth is not evaluated.** The logs record no measure of test effectiveness, so whether the forced `thorough` depth paid off remains open.

### The `lite` tripwire's `scope-mismatch` leg

`lib/implement/review-depth.mjs` → `liteTripwire()` checks each `lite` task after it runs. A task that touched a path outside its declared files is escalated to `quick` (to `full` before f44f5f75, 2026-11-27) unless the path is exempt: `tests/`, `docs/`, test files, READMEs or regenerated provider mirrors. Paths under `.context-index/`, `*.spec.md` files and symlinks are never exempt. The sensitive-path and boundary checks are separate legs, and they escalate on their own.

**How often it fires, on real runs.** These counts are final-pass decisions:

| Project | Final-pass tasks | `scope-mismatch` the only reason | Reviews that sent work back |
|---|---|---|---|
| adev-plugin | 76 | 31 (41%) | 1 of 8 reviewed |
| fde-core | 9 | 3 | – |
| fde-readiness-kit | 43 | **39 (91%)** | 1 of 2 reviewed |

**Escalations went to `full` in both fde projects.** They run adev 0.28.0-next.10, which predates the lite cap (first shipped in 0.28.2-next.1), so every escalation there resolved `full`. All 110 logged `scope-mismatch` final passes in the three projects resolved `full`.

**Replay against the current resolver.** This comes from `tests/evals/implement-rigor-ladder/results/distribution.json`: 456 matched tasks, 343 of them `lite` provisionally.
- 67 tasks tripped. `scope-mismatch` was the only leg on 65 of them; the other 2 tripped on sensitive paths.
- Of those 65, 20 touched a never-exempt shape (`.context-index/`, `*.spec.md`). The other 45 touched only ordinary code: `lib/cli` (16 paths), `skills/review-specs` (11), provider mirrors (16), `lib/evals` (7), `cli/index.mjs` (3) and others. The median such trip involved **one** undeclared path.
- Dropping the generic leg while keeping the never-exempt shapes would let those 45 stay `lite`: final `lite` share 276 → 321 of 456 (61% → 70%). Dropping it entirely would also free the 20.

**Why the generic leg should go.** An undeclared path says the plan's file list was incomplete, which is a planning-quality signal, not a risk signal. `lite` already accepts unreviewed edits to declared production files. Whether an edit sits inside or outside the declared list doesn't change how dangerous it is; sensitive and boundary paths answer that question, and they keep escalating. `/adev:validate` still runs over the whole change. And the reviews this leg forced on real runs rarely found anything (2 of 10).

**Why the never-exempt shapes are different.** An edit to a spec or to `.context-index/` during implementation is how an agent could move the goalposts (spec gaming), so it is an integrity check, not a scope check. They should keep escalating, preferably under their own leg name, for example `governance-artifact`, so the logs say why. Note also that `.gitmodules` appeared among the generic offenders: projects should add files like it to `sensitive_paths`, not rely on `scope-mismatch`.

**What the 20 "never-exempt" escalations actually were.** I read the commit diffs behind each one, matched by `Spec:` and `Plan-task:` trailers. Each task is counted once, under its most significant edit:

| Kind of edit | Tasks | Examples | Moves the goalposts? |
|---|---|---|---|
| **Test fixtures** that contain their own `.context-index/` directory | 4 | `tests/fixtures/plan-immutability/*/.context-index/…`, `tests/evals/skill-regression/project/.context-index/…` (plan-routing-sidecar t4; hermetic-fixture tasks 2–4) | No. A false positive: the matcher flags a `.context-index` segment anywhere in a path, and this exclusion wins over the `tests/` exemption |
| **Lifecycle bookkeeping** | 6 | The task's own spec gets `status: review-pending → implemented` plus a `source-manifest` stamp (rubric-loader t9, configurable-reviewers t14); charter status column `— → implementing` or `specified → implemented` (cursor-provider t1, rubric-loader t9); `drift_detected: true` added to another spec, plus that spec's lifecycle log (governance-opt-in t3); the task's own spec, review and routing artifacts landing (orphan-lock t5); cost-checkpoint t7 (assumed: no matching commit found) | No. adev's own lifecycle writes these |
| **Recorded measurements and research evidence** | 4 | Byte counts refreshed in another spec's results table (skill-body-progressive-disclosure, from review-block-auto-retry t9/t10); token-cost results recorded (check-set-restructure t14); a research run-log arithmetic fix and redo (falsification-gate t4) | Mild: an agent rewriting reported numbers deserves a look, but these were routine refreshes |
| **Decisions and project config** | 2 | ADR-0012 changed from Proposed to Accepted (plan-routing-sidecar t8); a new `heuristics` budget section in `manifest.yaml` (signature-retrieval t8) | Yes, in principle. Accepting an ADR is a decision, and manifest settings change behaviour project-wide |
| **Contract changes to other specs** | 3 | `plan-task-events` CON-8 amended, revision 1 → 2, new "Permitted sidecar peers" section (plan-routing-sidecar t7); `plan-test-mapping-rev-2` Behavior 3 changed from "superseded, conditionally" to "superseded outright, for all granularities" inside a `fix(...)` commit (test-depth-policy t18); `incremental-artifact-writes` revision bump re-pointing a clause (managed-gitignore-block t9b) | **Yes.** The `plan-test-mapping` edit is exactly the case this exclusion exists for: a behavioural contract widened during implementation |
| **Charter wording** | 1 | One capability row reworded in the setup charter (using-adev-help-surface t1) | Borderline |

Only **5 of the 20** (the 3 contract changes, the ADR flip, the manifest section) are clearly edits a reviewer should see; the charter rewording is borderline. The other 14 are fixtures, lifecycle bookkeeping, or refreshed measurements, and escalating them is noise.

**Already covered elsewhere:** `.context-index/governance/**` is in the built-in `sensitive_paths`, so edits to `risk-policies.yaml`, `sensitive-paths.yaml` and the like escalate through the sensitive-path leg regardless of this rule. `constitution.md` and `manifest.yaml` are not covered.

**Refined proposal for the `.context-index` exclusion.** Classify by what changed instead of blanket escalation:
- **Escalate (`governance-artifact`):**
  - any change to a `*.spec.md` or `charter.md` *body* (behaviours, contracts, acceptance criteria, capability text);
  - a `revision:` bump;
  - `constitution.md` and `manifest.yaml`;
  - a status change on an ADR.
- **Don't escalate:**
  - a `.context-index` directory that isn't at the repo root (test fixtures);
  - `lifecycle-state/**`;
  - the task's own spec's sibling artifacts (`.review.md`, `.validate.md`, `.blockers.md`, `.routing.json`);
  - frontmatter-only diffs that touch only bookkeeping keys (`status`, `source-manifest`, `updated`, `drift_detected`);
  - charter-table diffs that change only the status column.
- **Advisory only (listed in `lite-report`):** `research/**` and changes to measurement tables.
- **How bookkeeping is recognised:** the cleanest form is "bookkeeping = written by an adev verb", not diff parsing. Where the lifecycle writes those fields through a verb (spec stamping, charter status), the verb could record the write so the tripwire can tell it apart from hand edits.

**Proposed change** (amends `implement-rigor-ladder.spec.md` BEH-7):
1. Replace the blanket `.context-index/` / `*.spec.md` exclusion with the content-aware `governance-artifact` leg described above. Keep symlinks never-exempt.
2. Keep the sensitive-path and boundary legs unchanged.
3. Stop escalating for any other undeclared path. List those paths in `adev implement lite-report` as an advisory instead, so `/adev:retro` can still track plan accuracy.

### Limits of this evidence

- **Severity is unknown for implement.** Implement's `review_round` events carry only counts. "Sent back" doesn't separate a correctness fix from a style nit.
- **No counterfactual.** No task was reviewed both ways, so the logs can't show what quick would have missed on a full-reviewed task. The `tests/evals/implement-rigor-ladder` A/B harness is the way to measure that directly: run quick as a shadow reviewer on tasks that get full review, and diff the findings.
- **Selection bias.** Quick and full were assigned by policy, not at random.

## Options

### A. Remove `risk_level` entirely

- **Review-specs:** falls back to the project tier's single `review_mode`, `/adev:work`'s "easy" judgment, or `--tier`.
- **Validate:** quick when every task in the spec passes `quickTierSignal`.
- **Implement and tests:** drop the `risk-level` floor leg and the `lite` refusal; keep the `routing`, `boundary` and `sensitive-path` legs.
- **Cost:** loses the one signal the logs show routing does not reproduce. 42 review-depth decisions and 41 test-depth decisions would have resolved lower. Making every `assisted-agent` task full review instead would over-correct, since `medium` / `assisted-agent` is the larger group.

### B. One optional high-risk flag, routing for the rest (recommended)

1. Remove `low` and `medium`. `risk-policies.yaml` becomes a single policy per project tier instead of one row per level.
2. Keep one optional flag: `risk_level: high`, or a rename such as `critical: true`. It keeps today's meaning of `high` in code: route never chooses `auto-agent`, `lite` is refused, review is floored to full and tests to thorough. When the flag is absent, routing decides.
3. Guard it against overuse:
   - Require a one-line reason next to the flag (`critical_reason:`).
   - Set it automatically when a spec's declared files hit `sensitive_paths` or `boundaries.yaml`.
   - Have `/adev:hygiene` warn when more than about a third of a project's specs carry the flag.
4. Delete `require_hitl_approval` and `additional_gates`. Nothing reads them; the harness-simplification study reached the same conclusion.
5. Leave the existing `risk_level:` lines in specs alone. They become inert, except `high`, which maps to the flag. `/adev:hygiene` can flag the leftovers.

### C. Keep the current three levels

This is only justified if a future experiment separates `low` from `medium`. The current logs don't.

## Change surface for option B

- **lib (7 files):** `governance/rigor-mode.mjs`, `cli/test-policy.mjs`, `cli/implement.mjs`, `test-strategies/depth.mjs`, `implement/provisional-inputs.mjs`, `implement/review-depth.mjs`, `specify-amend.mjs`.
- **Skills (~10 files, plus provider mirrors):** route, review-specs (step 2 and api-reference), validate (and its execution-strategy reference), implement (graduated-review-depth), init (behavior-by-project-state).
- **Templates:** 6 spec templates, `risk-policies-template.yaml`, and the 2 tier bundles under `templates/risk-tiers/`.
- **Tests:** 19 test files reference `risk_level` / `riskLevel`.
- **Specs whose behaviours rely on the level (about 7):** `test-depth-policy`, `graduated-review-depth` (and rev 13), `implement-rigor-ladder`, `explicit-governance-registries`, `review-provenance`, `per-issue-attempt-cap`.
- **Docs:** `configuration.md`, `governance.md`, `skill-reference.md`, `test-strategies.md`, `extensions.md`.

## Caveats

- **Rework is a proxy for risk.** Review cycles measure how hard the work was to get right, not how much a defect would cost. No log records the cost of an escaped defect. The debug-intervention gradient is the closest proxy, and it is weak.
- **`low` samples are small** in adev-plugin (9 tasks with review rounds).
- **Task-to-route matching** uses the `task_id`; a few logs mix `t1` and `task-1` forms. Unmatched tasks show as `no-entry`.
- **Logs record the version that was installed at the time.** Rules added later, such as the 2026-11-18 route override, are not reflected in earlier events.
