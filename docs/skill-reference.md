[adev docs](README.md) > Reference

# Skill Reference

adev provides skills as slash commands that guide you through each phase of the development lifecycle. Each skill is a structured set of instructions that Claude follows when invoked. For background on how skills fit into the framework, see [Core Concepts](concepts.md).

This page documents every skill in the plugin. Skills are organized by lifecycle phase, matching the order you typically use them. For workflow-oriented guides, see the [Design Phase](design-phase.md), [Build Phase](build-phase.md), [Validate & Debug](validate-debug.md), and [Maintain](maintain.md) guides.

## Summary Table

| Skill | Phase | Purpose | Prerequisites |
|-------|-------|---------|---------------|
| `/adev:init` | Setup | Initialize the `.context-index/` directory | None |
| `/adev:sync` | Setup | Sync constitution to agent files (CLAUDE.md, AGENTS.md) | Constitution exists |
| `/adev:using-adev` | Setup | Gateway overview of the framework and available skills | Context index exists |
| `/adev:work` | Triage | Classify incoming work and route to the correct skill | Context index exists |
| `/adev:brainstorm` | Design | Explore a feature idea and produce a Feature Charter | Context index exists |
| `/adev:specify` | Design | Author a Live Spec within a charter's scope | Feature Charter exists |
| `/adev:review-specs` | Design | Run parallel specialist reviews on Live Specs | Live Spec exists |
| `/adev:prototype` | Design | Rapidly sketch UI screens and flows from charters | Feature Charter exists |
| `/adev:plan` | Build | Decompose reviewed specs into ordered implementation tasks | Reviewed spec exists |
| `/adev:route` | Build | Score tasks for auto/assisted/human execution routing | Plan exists |
| `/adev:implement` | Build | Execute plans under the project's test discipline (TDD by default), specialist routing, and per-task review at a resolved depth (`lite` for medium and low on new projects, `quick` for high and as the fallback), then one final review | Reviewed plan exists |
| `/adev:write-test` | Build | TDD test authoring (RED phase) with gaming detection | Spec or source file exists |
| `/adev:build` | Build | End-to-end pipeline chaining review through validate | Spec exists |
| `/adev:validate` | Validation | Post-implementation validation with 13 ordered checks | Implementation complete |
| `/adev:debug` | Validation | Context-aware systematic debugging | Bug or test failure |
| `/adev:bugfix-loop` | Validation | Self-re-invoking loop draining eligible bugs unattended via `/adev:debug --auto` | Task backend configured |
| `/adev:eval` | Validation | Graduated evaluation harness scoring 0-100 | Implementation complete |
| `/adev:recover` | Validation | Structured diagnosis when agents get stuck | Active implementation |
| `/adev:deploy` | Operations | Run a structured deployment pipeline from deploy.yaml | deploy.yaml exists |
| `/adev:issues` | Maintenance | Manage project issues and epics | Task backend configured |
| `/adev:status` | Maintenance | Query project status dashboard (read-only) | Context index exists |
| `/adev:hygiene` | Maintenance | Audit context for staleness, drift, and coverage gaps | Context index exists |
| `/adev:retro` | Maintenance | Sprint retrospective for agentic development | Git history exists |
| `/adev:codehealth` | Maintenance | Scan for dead exports, orphan files, unused dependencies | Repomap artifacts exist |
| `/adev:repomap` | Maintenance | Generate AST-based symbol index | Source code exists |
| `/adev:reconcile` | Maintenance | Interactive repair for lifecycle mismatches | Hygiene or status report |
| `/adev:sample` | Maintenance | Curate golden sample implementations | Context index exists |
| `/adev:document` | Maintenance | Generate developer documentation from repomap | Repomap artifacts exist |
| `/adev:research` | Meta | Structured research across codebase, web, and GitHub | None |
| `/adev:learn` | Meta | Capture a lesson learned as a heuristic | Context index exists |
| `/adev:assess` | Meta | Assess codebase readiness for agentic development | None |

---

## Setup

### `/adev:init`

**Purpose:** Initialize or diagnose the `.context-index/` directory. An interactive wizard walks through each context layer, explains what it does, and lets you opt in or skip. Supports both greenfield projects and existing codebases.

**Prerequisites:** None. This is the first skill you run on a new project.

**Arguments:**
- No arguments: interactive wizard (auto-detects greenfield vs. existing setup)
- `--brownfield`: adds reverse-chartering, ADR archaeology, and coverage analysis for existing codebases
- `--dry-run`: shows what would be created without writing any files
- `--workspace`: initialize a workspace root that aggregates multiple child repos under one `adev-workspace.yaml`

**Example:**
```
/adev:init
/adev:init --brownfield
/adev:init --dry-run
```

**Expected Output:** A `.context-index/` directory containing `constitution.md`, `manifest.yaml`, `platform-context.yaml`, and the directory structure for specs, ADRs, and other artifacts.

**Implement rigor (Step 8c):** init asks how much per-task review `/adev:implement` gives (`lite`, `quick` or `full`) and records the operator's typed answer as `implement_mode` in `risk-policies.yaml` through `adev init prompt implement-rigor`. The default for `medium` and `low` on `standard` and `prototype` is `lite`, so a headless run writes `lite` for those levels (`full` on `strict`) and leaves an existing value alone. See [Configuration → implement_mode](configuration.md#governancerisk-policiesyaml-implement_mode).

**Related Guides:** [Installation & Setup](installation.md), [Getting Started Tutorial](getting-started.md)

---

### `/adev:sync`

**Purpose:** Sync the constitution to agent configuration files (CLAUDE.md, AGENTS.md, and others declared in `manifest.yaml`). Run this after editing the constitution or when agent files are out of date.

**Prerequisites:** `.context-index/constitution.md` must exist.

**Arguments:**
- No arguments: sync all targets declared in `manifest.yaml`

**Example:**
```
/adev:sync
```

**Expected Output:** Updated agent configuration files matching the current constitution. Detects which AI coding assistant is running (Claude Code, OpenCode, Cursor, GitHub Copilot) and syncs the appropriate files.

**Related Guides:** [Installation & Setup](installation.md), [Configuration Reference](configuration.md)

---

### `/adev:using-adev`

> **Internal skill.** Injected automatically at session start by a hook. You rarely need to invoke this manually.

**Purpose:** Gateway skill for the Agentic Development Framework. Establishes the methodology, lists available skills, and explains context routing. Injected automatically at session start.

**Prerequisites:** `.context-index/` must be initialized.

**Arguments:** None.

**Example:**
```
/adev:using-adev
```

**Expected Output:** An overview of the framework, the context index structure, available skills organized by phase, and guidance on which skill to use for your current task.

**Related Guides:** [Core Concepts](concepts.md), [Getting Started Tutorial](getting-started.md)

---

## Triage

### `/adev:work`

**Purpose:** The **single front door and conductor** for the framework. Classifies incoming work and routes it to the correct `/adev:*` skill, and — once you are inside the lifecycle — projects the next step and can drive the pipeline forward. When in doubt about which skill to run, start here. It scans for in-progress plans, unreviewed specs, and recent sessions before recommending or advancing.

**Prerequisites:** `.context-index/` must be initialized.

**Arguments:**
- No arguments: triage — scans lifecycle state and either projects the next step (e.g., "your spec passed review; next is `/adev:plan`") or asks what you are working on.
- Free-text description: classify and propose a route (e.g., `/adev:work fix the broken test in hooks`)
- `continue` / `resume`: advance the current work to its projected next lifecycle step (conductor mode).
- `--intake [<description>]`: intake mode — classify and triage an incoming work request into an issue
- `--intake --file <path>`: batch intake mode — read a file containing multiple requests

**Example:**
```
/adev:work
/adev:work fix the broken test in hooks
/adev:work continue
/adev:work --intake "Add dark mode support"
```

**Expected Output:** Either a classification of the work type (feature, bug, refactor, etc.) with a recommendation to invoke a specific skill, or — when work is already underway — the projected next lifecycle step, optionally advanced for you (conductor mode). Full-build intents hand off to `/adev:build`.

**Related Guides:** [Getting Started Tutorial](getting-started.md)

---

## Design

### `/adev:brainstorm`

**Purpose:** Explore a feature idea interactively and produce a Feature Charter. The charter defines what a module does and its boundaries, validated against the constitution and existing charters. It does not define how the module is built.

**Prerequisites:** `.context-index/` must be initialized.

**Arguments:**
- No arguments: freeform brainstorm (describe the idea conversationally)
- `--module <name>`: scope brainstorm to an existing module (extends or revises its charter)
- `--from-blueprint <path>`: seed from a blueprint file (skips early clarification)
- `--no-bootstrap`: suppress product.md bootstrap on first-charter scenarios

**Example:**
```
/adev:brainstorm
/adev:brainstorm --module auth
/adev:brainstorm --from-blueprint docs/prd-auth.md
```

**Expected Output:** A Feature Charter at `.context-index/specs/features/<module>/charter.md` defining scope, capabilities, entities, and boundaries.

**Domain-aware:** Loads `charter-overlay` from the resolved domain profile to inject domain-specific charter guidance. See [Domain Profiles](configuration.md#domain-profiles).

**Related Guides:** [Design Phase](design-phase.md), [Core Concepts](concepts.md)

---

### `/adev:specify`

**Purpose:** Author a Live Spec that defines a behavioral contract for implementation, scoped to an existing Feature Charter. The spec becomes the source of truth for what `/adev:plan` decomposes and `/adev:implement` builds.

**Prerequisites:** A Feature Charter must exist for the target module.

**Arguments:**
| Argument | Description |
|----------|-------------|
| *(positional)* | Feature module name or capability hint |
| `--charter <module>` | Explicit parent charter (required when ambiguous) |
| `--title <title>` | Spec title (prompted if omitted) |
| `--extract` | Extract mode: reverse-engineer a spec from existing code |
| `--refactor` | Refactor mode: current state + target state + migration path |
| `--from-diff` | From-diff mode: generate a retroactive spec from a git diff or PR |
| `--cross-cutting` | Cross-cutting mode: spec spans multiple charters |

**Example:**
```
/adev:specify --charter auth --title "Login Flow"
/adev:specify --extract --charter hooks
/adev:specify --from-diff
```

**Expected Output:** A Live Spec at `.context-index/specs/features/<module>/<slug>.spec.md` with behavioral contract, acceptance criteria, and task map.

**Domain-aware:** Loads `spec-overlay` from the resolved domain profile to inject domain-specific spec guidance. See [Domain Profiles](configuration.md#domain-profiles).

**Related Guides:** [Design Phase](design-phase.md)

---

### `/adev:review-specs`

**Purpose:** Run an architecture review on one or more Live Specs using parallel specialist subagents (structural, security, consistency). This is the gate between specification and planning -- no code gets planned until specs pass review.

**Prerequisites:** At least one Live Spec must exist.

**Arguments:**
- No arguments: review all unreviewed specs
- `--spec <path>`: review a specific spec file
- `--charter <module>`: review all specs under a feature charter
- `--tier <full|quick|lite>`: rigor tier (see [Core Concepts → Graduated Rigor Tiers](concepts.md#graduated-rigor-tiers)). `full` (default) dispatches the project's registry reviewer set; `quick` dispatches a single synthesized reviewer. `quick` never skips the gate — it still produces the `.review.md` and the review lifecycle event. `lite` runs as `quick` here and prints one line saying so; `lite` is an implement level. Overrides any routing or risk-policy signal.

- `--defer-decisions`: skip the interactive decision ask round. Decision-classed blockers are written to the `.blockers.md` sidecar and reported in a Decisions Required table for the caller to answer (used by `/adev:build`).

**Decision ask round:** when a BLOCK includes decision-classed findings and `--defer-decisions` is not set, review-specs asks the operator one bounded round (up to 16 question groups, duplicates collapsed) and records the answers with `adev decisions record`. Overflow decisions are left pending. Answers are written into the spec's `## Decisions of Record` by the next revise, and later reviews honor them.

**Example:**
```
/adev:review-specs
/adev:review-specs --spec .context-index/specs/features/auth/login.spec.md
/adev:review-specs --charter auth
/adev:review-specs --spec .context-index/specs/features/auth/login.spec.md --tier quick
```

**Expected Output:** A review file at `<spec-path>.review.md` with PASS, PASS_WITH_NOTES, or BLOCK verdict from each specialist reviewer.

**PASS_WITH_NOTES means plan next.** The report recommends `/adev:plan` and says the warnings carry forward into the plan's `## Review Notes` section. It does not invite another revise-and-review round: warning counts do not converge to zero under re-review, and edits made to clear a warning can regress the spec to BLOCK. Re-running `--spec` on a spec that already passed and is unchanged since (its `.review.md` `file-sha` matches) prints a non-blocking advisory saying so, then reviews as asked.

**Domain-aware:** Loads `reviewers` overlay from the resolved domain profile to configure domain-specific specialist reviewers. See [Domain Profiles](configuration.md#domain-profiles).

**Related Guides:** [Design Phase](design-phase.md), [Governance](governance.md)

---

### `/adev:prototype`

> **Utility skill.** Can be invoked by `/adev:brainstorm` when a visual prototype would help clarify scope. Also available standalone for rapid UI sketching.

**Purpose:** Generates tiered UI prototypes (wireframe, mockup, functional) from an adev Feature Charter stored at `.context-index/specs/features/<module>/charter.md`, serving them via a localhost browser preview for interactive review. Supports conversational iteration across rounds, then a choice to persist the result under `.adev/prototype/<module>/` or discard it.

**Prerequisites:** A Feature Charter must exist for the target module.

**Arguments:**
- `--module <name>`: module name (required when invoked standalone)
- `--tier <wireframe|mockup|functional>`: pre-select tier (skips interactive prompt)
- `--framework <react|vue|svelte|vanilla>`: pre-select framework for functional tier

**Example:**
```
/adev:prototype --module dashboard
/adev:prototype --module auth --tier wireframe
```

**Expected Output:** Prototype files served via localhost for browser preview, with options to iterate or persist the result.

**Related Guides:** [Design Phase](design-phase.md)

---

## Build

### `/adev:plan`

**Purpose:** Decompose a reviewed Live Spec into an ordered task list ready for `/adev:implement`. Every task carries the test steps of the project's `implementation_mode` (under the default `tdd`: write failing test, verify fail, implement, verify pass, commit) and traces back to a charter capability.

**Prerequisites:** A reviewed spec (with passing `.review.md`) must exist.

**Arguments:**
- `--spec <path>`: plan a specific spec
- `--feature <module>`: plan a feature charter
- `--release <name>`: plan a named release
- `--milestone <name>`: create or update a milestone
- `--epic <id>`: decompose an Epic into Features
- `--milestone <name>`: plan all specs matching a phase/milestone
- `--dry-run`: show plan structure without writing

**Example:**
```
/adev:plan --spec .context-index/specs/features/auth/login.spec.md
/adev:plan --feature auth
/adev:plan --milestone v1
```

**Expected Output:** A plan file at `<spec-path>.plan.md` with ordered tasks, file lists, dependencies, test steps for the resolved `implementation_mode`, and context routing. After a PASS_WITH_NOTES review, the plan also carries a `## Review Notes` table: one row per open review warning (ID and one line), each assigned to the first task that touches the spec section it cites, or `unassigned — address in Task 1`. The warnings are read with `adev review-notes show`.

**Related Guides:** [Build Phase](build-phase.md)

---

### `/adev:route`

> **Utility skill.** Primarily invoked by `/adev:build` as part of the end-to-end pipeline. You can also use it standalone to preview routing decisions before implementation.

**Purpose:** Score each task in an implementation plan on four dimensions (spec completeness, pattern coverage, blast radius, novelty) and recommend a routing mode: auto-agent, assisted-agent, or human-only. Decisions are written to the sibling `<plan-stem>.routing.json` sidecar (the plan file itself is read-only after `/adev:plan`), and `/adev:implement` reads them from there to adjust execution per task.

**Prerequisites:** A plan file must exist (produced by `/adev:plan`).

**Arguments:**
- `--plan <path>`: route all tasks in a plan file (required unless `--task` is used)
- `--task <N>`: route a specific task number
- `--dry-run`: show scores without writing the routing sidecar

**Example:**
```
/adev:route --plan .context-index/specs/features/auth/login.plan.md
/adev:route --plan .context-index/specs/features/auth/login.plan.md --task 3
```

**Expected Output:** A routing table showing each task's scores and recommended execution mode, with the decisions written to the sibling `<plan-stem>.routing.json` sidecar. The plan file is not modified. Inspect the sidecar as a markdown table with `adev route render-sidecar --plan <path>`.

The summary also prints `lite-eligible: <count> of <total>`: the tasks that meet `/adev:implement`'s routing condition for `lite` (routed `auto-agent` or `assisted-agent`; scores are not consulted), computed by `liteEligible` in `lib/implement/review-depth.mjs`. It is an eligibility signal, never an authorization: route never passes or recommends `lite`. Implement reads the sidecar from the run's base commit; `/adev:implement`'s landing step (`adev implement land-artifacts`) commits it, with the spec's other lifecycle files, before that commit is captured.

**Related Guides:** [Build Phase](build-phase.md)

---

### `/adev:implement`

**Purpose:** Execute implementation plans by dispatching a fresh subagent per task, routing to domain specialists when applicable, applying the test discipline of the project's `implementation_mode` (TDD by default), and reviewing each task at the depth the rigor ladder resolves for it. This is the core build skill.

**Review depth per task:** `quick` dispatches one synthesized reviewer; it is the fallback when no policy value exists. `full` runs Stage 1 spec compliance, then Stage 2 code quality; a task reaches it through `--tier full` or a floor leg (a sensitive path, a governance boundary, `human-only` routing, or a Critical finding), except that under the lite cap (`lite` authorized) a sensitive path or governance boundary gives `quick`. The spec's `risk_level` does not change a task's review depth. `lite` runs the task inline in the orchestrator with no per-task reviewer, behind a post-task tripwire that can escalate it to `quick` or `full`. It needs authorization (the project-wide policy, which new `standard` and `prototype` projects set to `lite`, or the operator's flag), and it is granted only to route-eligible tasks with no floor leg; an `assisted-agent` task granted `lite` keeps its human checkpoint. Whatever depth the tasks resolve, every full-plan run ends with one final review that reads the whole run against the spec's acceptance criteria and fixes its Critical and Important findings within 2 passes. Every review loop is capped at `implement.max_review_cycles`; a loop that does not converge blocks the task and stops the run without waiting for input. See [Core Concepts → Graduated Rigor Tiers](concepts.md#graduated-rigor-tiers).

**First action:** `adev implement check-flags`, before the plan gate and any lifecycle event. It refuses conflicting tier flags (`CONFLICTING_TIER_FLAGS`) and malformed risk policies (`INVALID_TIER`), warns `IMPLEMENT_MODE_IGNORED` when a `high` or `low` `implement_mode` differs from the project-wide `medium` row, and captures the run base every later depth call reads governance from.

**No self-selection:** the agent never adds `--lite` or `--tier lite` on its own judgment. `lite` comes only from a flag the operator typed or from the project-wide `policies.medium.implement_mode: lite` in `risk-policies.yaml`, and a run authorized by the policy prints `lite authorized via policy`. A `/adev:route` `lite-eligible` count is a signal, not an authorization.

**Prerequisites:** A reviewed plan must exist. The current branch must not be main or master.

**Arguments:**
- `<plan-path>`: path to the plan file (required)
- `--task <N>`: execute only task N
- `--dry-run`: show routing decisions without executing
- `--parallel`: run file-disjoint task groups concurrently in adev-managed worktrees (falls back to serial when the plan has no usable `## Parallelization` section). See [Build Phase → Parallel Execution](build-phase.md#parallel-execution---parallel).
- `--fresh`: with `--parallel`, on a re-run collision auto-remove the retained worktree and continue instead of aborting with `RERUN_COLLISION`. No effect without `--parallel`.
- `--no-batch`: force solo dispatch for every task, restoring today's strict one-subagent-per-task behavior. Rejected with `CONFLICTING_BATCH_FLAGS` when combined with `--parallel`.
- `--max-batch <n>`: per-run override of `implement.max_batch_size` (default 4). `1` is equivalent to `--no-batch`.
- `--lite`: operator authorization for `lite` review depth, the same as `--tier lite`. Each task is still granted `lite` only when it is routed `auto-agent` or `assisted-agent` (scores are not consulted), no floor leg holds and the run is not `--parallel`. Under that authorization, on any spec, a sensitive-path or boundary floor leg gives `quick` instead of `full` (the lite cap). Refused with `CONFLICTING_TIER_FLAGS` together with `--tier full` or `--tier quick`.
- `--tier <full|quick|lite>`: per-run review-depth tier. `full` is absolute: every task gets both review stages, no floor leg is consulted and no `lite` is granted. `quick` is the baseline: a floor leg can still raise a task to `full`, and no `lite` is granted even when `risk-policies.yaml` authorizes it, so it is the per-run opt-out. `lite` is the same as `--lite`. Without `--tier`, the baseline is the project-wide `policies.medium.implement_mode`, else `quick`.
- `--review-cycles <n>`: per-run override of `implement.max_review_cycles`. Must be an integer `>= 1`; `0` is rejected with `INVALID_REVIEW_CYCLES`. Precedence: `--review-cycles` (highest) → `implement.max_review_cycles` (manifest) → `3` (default).
- `--no-infra`: skip infrastructure preflight checks (user-only)
- `--verbose`: enable step-by-step narration for debugging

Batching and `--parallel` operate at different scopes: batching groups cohesive, dependent tasks for sequential dispatch within the orchestrator's own tree, while `--parallel` runs disjoint groups concurrently across separate worktrees — hence `--no-batch` and `--parallel` conflict, since `--parallel`'s unit of dispatch is already the group.

**Example:**
```
/adev:implement .context-index/specs/features/auth/login.plan.md
/adev:implement .context-index/specs/features/auth/login.plan.md --task 3
/adev:implement --dry-run .context-index/specs/features/auth/login.plan.md
/adev:implement --parallel .context-index/specs/features/auth/login.plan.md
/adev:implement --lite .context-index/specs/features/auth/login.plan.md
```

**Expected Output:** Implemented code for each task, with tests per the `implementation_mode` (written first under `tdd`) and each task reviewed at its resolved depth. Commits created per task with Spec and Plan-task trailers (a `lite` task's commit carries no `Review-round:` trailer; its two `review_depth_resolved` events are its review provenance). After a run with any `lite` task, the constitution's quality gates run once over the whole run, and a failure stops it with `QUALITY_GATES_FAILED`.

**Domain-aware:** Loads `gates`, `gate-config`, and `test-config` overlays from the resolved domain profile to configure quality gates and test strategies per domain. See [Domain Profiles](configuration.md#domain-profiles).

**Related Guides:** [Build Phase](build-phase.md), [Test Strategies](test-strategies.md)

---

### `/adev:write-test`

> **Utility skill.** A test-first tool. `/adev:implement` does not dispatch it by default, because the implementer writes its own tests; under `tdd` it may dispatch it for a separate test author. You can also use it standalone when you want to write tests independently of a full implementation cycle.

**Purpose:** TDD test authoring specialist. Writes failing tests (RED phase), produces immutable handoff blocks, and detects specification gaming. Use before implementation to establish the test contract.

**Prerequisites:** A spec or source file must exist to derive tests from.

**Arguments:**
- `--red --spec <path>`: author tests from a Live Spec
- `--red --file <path>`: author tests from a source file's interface
- `--red "<description>"`: author tests from free-form behavioral description
- `--verify --packet <path>`: post-GREEN tamper check against Handoff Block
- `--no-infra`: skip infrastructure preflight checks (user-only)

**Example:**
```
/adev:write-test --red --spec .context-index/specs/features/auth/login.spec.md
/adev:write-test --red --file src/lib/auth.mjs
/adev:write-test --verify --packet .context-index/packets/auth-login.md
```

**Expected Output:** Test files that fail (RED phase), a Handoff Block for tamper detection, and gaming detection analysis.

**Related Guides:** [Build Phase](build-phase.md), [Test Strategies](test-strategies.md)

---

### `/adev:build`

**Purpose:** End-to-end build orchestrator that chains review, plan, route, implement, and validate into a single pipeline. Supports resuming from failure, batch processing by milestone, and dry-run preview.

**Prerequisites:** At least one spec must exist.

**Arguments:**
- `--spec <path>`: build a single spec end-to-end
- `--milestone <name>`: discover and build all specs with matching milestone
- `--resume`: resume an interrupted build from the last successful step
- `--dry-run`: show pipeline plan without executing
- `--no-route`: skip the route step
- `--full`: run the Full Pipeline (specify through validate)
- `--tier <full|quick|lite>`: rigor tier (see [Core Concepts → Graduated Rigor Tiers](concepts.md#graduated-rigor-tiers)), propagated to the `/adev:review-specs`, `/adev:implement` and `/adev:validate` dispatches in the pipeline. `--tier lite` reaches implement as `--lite` and reaches review-specs and validate unchanged, where it runs as `quick`. When omitted, each of those steps resolves its own rigor tier via routing signal / risk policy / default. Distinct from the gate tiers (`fast`/`integration`/`e2e`) used by validate's quality-gate check.
- `--lite`: operator authorization for the `lite` implement level, forwarded to `/adev:implement` only and only when the operator typed it; build never adds it on its own. An explicit `--tier full|quick` typed with it is forwarded too, so implement refuses the pair with `CONFLICTING_TIER_FLAGS`.

**Example:**
```
/adev:build --spec .context-index/specs/features/auth/login.spec.md
/adev:build --milestone v1
/adev:build --resume
```

**Expected Output:** Complete lifecycle execution from review through validation, with each step producing its standard artifacts.

**Decision handling:** when the review BLOCKs on decision-classed findings, the build loop runs one batched ask round itself (reviews dispatch with `--defer-decisions`), records the answers, and revises the spec. Under `--auto` it halts with `DECISION_REQUIRED` instead of asking. `--resume` re-seeds `retries_remaining` from `build.max_review_retries` and re-enters the loop at step 4 (`adev specify group-blockers`); it never re-dispatches review. If `adev decisions record` fails with `BLOCKERS_REVISION_MISMATCH`, the sidecar is stale and needs a fresh review.

The loop checks its retry budget first in any mode, so `--auto` with no retries left exits `LOOP_BUDGET_EXHAUSTED`.

**Related Guides:** [Build Phase](build-phase.md)

---

## Validation

### `/adev:validate`

**Purpose:** Post-implementation validation running 13 ordered checks including lifecycle reconciliation and browser-based visual verification for UI. Fail-fast on quality gates. Produces a structured PASS/FAIL report with file references.

**Prerequisites:** Implementation must be complete (spec status `implemented`).

**Arguments:**
- `--spec <path>`: validate against a specific Live Spec (required)
- `--plan <path>`: cross-reference the implementation plan (optional)
- `--fix`: attempt to auto-fix minor issues before reporting
- `--tier <full|quick|lite>`: rigor tier (see [Core Concepts → Graduated Rigor Tiers](concepts.md#graduated-rigor-tiers)). `full` (default) runs the complete check suite; `quick` runs a narrowed set while still enforcing the fail-fast quality gate and emitting the validate lifecycle event. `lite` runs as `quick` here and prints one line saying so. Overrides any routing or risk-policy signal.
- `--no-infra`: skip infrastructure preflight checks (user-only)

**Example:**
```
/adev:validate --spec .context-index/specs/features/auth/login.spec.md
/adev:validate --spec .context-index/specs/features/auth/login.spec.md --fix
```

**Expected Output:** A structured validation report with PASS/FAIL per check, specific file references for failures, and overall verdict.

**Tasks implemented without per-task review:** every run calls `adev implement lite-report` first. When the latest implement run had `lite` tasks, the report carries the advisory `implemented without per-task review: <count> (<task_ids>)`, and the spec-compliance check covers those tasks' commits. Validation itself is never skipped and its tier is unchanged.

**Domain-aware:** Loads `verification` overlay from the resolved domain profile to configure domain-specific validation rules. See [Domain Profiles](configuration.md#domain-profiles).

**Related Guides:** [Validate & Debug](validate-debug.md), [Governance](governance.md)

---

### `/adev:debug`

**Purpose:** Context-aware systematic debugging. Before investigating, checks ADRs for known issues, specs for expected behavior, and orientation docs for architecture context. Follows a structured diagnosis process.

**Prerequisites:** A bug, test failure, or unexpected behavior to investigate.

**Arguments:**
- No arguments: interactive (asks for symptoms)
- `--error <message>`: the error message or symptom description
- `--spec <path>`: scope debugging to a specific spec's domain
- `--issue <id>`: the board issue tracking this bug — claimed in Phase 1.6 so a second agent cannot fix it in parallel. Claims/releases ownership using `ADEV_ISSUE_OWNER` when set in the environment, falling back to `"${USER}/local"` otherwise. `/adev:bugfix-loop` sets `ADEV_ISSUE_OWNER=bugfix-loop` for its own invocations so its own claim and `/adev:debug`'s internal re-claim/release resolve to the same owner.
- `--auto`: non-interactive mode — no step blocks waiting for user input
- `--apply`: apply the fix after diagnosis (prompts for confirmation)
- `--no-infra`: skip infrastructure preflight checks (user-only)

**Example:**
```
/adev:debug
/adev:debug --error "TypeError: Cannot read property 'id' of undefined"
/adev:debug --spec .context-index/specs/features/auth/login.spec.md --apply
```

**Expected Output:** A structured diagnosis with root cause analysis, fix recommendation, and optionally the applied fix with updated tests.

**Related Guides:** [Validate & Debug](validate-debug.md)

---

### `/adev:bugfix-loop`

**Purpose:** Self-re-invoking, one-bug-per-turn loop that drains eligible bugs from the issue board unattended, using `/adev:debug --auto` for each attempt. Each turn checks branch freshness, selects the next eligible bug (`adev issues next`), claims it (optionally inside a dedicated per-bug worktree), attempts a fix, records the outcome in a running summary table, optionally commits and opens a PR on a `FIXED` verdict, and — unless the run is terminal — immediately self-re-invokes for the next turn via the Skill tool, so a single top-level invocation can drain many bugs across many turns without manual re-entry.

**Prerequisites:** `tasks.backend` configured (JSON or beads) and reachable.

**Arguments:**
- `--max-bugs <N>`: caps bugs attempted across the whole run, across all self-re-invoked turns. Default: unbounded — the loop drains until no eligible bug remains or `--max-turns` is hit.
- `--max-turns <N>`: caps self-re-invocation turns. Default: 20, to keep an unattended run bounded when neither flag is set.
- `--github-sync`: enables the tracker-provider bridge's inbound pull before bug selection and outbound comment writeback after each attempt. Degrades gracefully to local-board-only operation if GitHub/`gh` is unreachable — never halts the run.
- `--resume [--resume-run-id <id>]`: internal, used only by the skill's own self-re-invocation between turns. Not intended for direct invocation.
- `--worktree-per-bug`: default OFF. Each bug's claim, attempt, and any resulting commit run inside a dedicated `adev`-managed worktree instead of the shared working tree, isolating each bug's diff from every other bug's in-flight changes. The second and later bugs' worktrees stack on the previous bug's completed branch.
- `--auto-commit`: default OFF. A `FIXED` verdict commits the isolated diff, pushes `adev/bugfix-<issue-id>`, and opens a PR (also triggered automatically when `--worktree-per-bug` is set). Without either flag, nothing is committed by the loop.
- `--max-priority <P0-P4>`: caps the priority band bugs are selected from. Default: `P3` (covers `P2`/`P3`, the loop's original behavior). `P0`/`P1` are now reachable by explicit operator choice — a malformed value (anything other than `P0`-`P4`) halts the run before any bug is selected. The excluded-module safety floor (below) applies at every value, including `P0`.

**Eligibility filter:** only bugs with `priority` within the resolved `--max-priority` band (default `P2`/`P3`), a single `affected_modules` entry that isn't empty or on the excluded-module safety list (`review-gate`, `convergence-detector`, `retry-loop`, `bugfix-loop`, plus any manifest-configured additions), and an `AttemptRecord.last_verdict` that isn't `NO_PROGRESS`/`REGRESSED`/`BUDGET_EXHAUSTED` are selected. The excluded-module safety list is unconditional — it still excludes a matching bug even when `--max-priority P0` widens the priority band — tag a bug's `affected_modules` via `adev issues set-modules <id> <slug>` to make it loop-eligible.

**Example:**
```
/adev:bugfix-loop --max-bugs 5
/adev:bugfix-loop --max-turns 10 --github-sync
/adev:bugfix-loop --worktree-per-bug --auto-commit --max-priority P1
```

**Expected Output:** One line per turn's outcome (bug attempted, verdict) as the loop progresses across self-re-invocations, plus a running summary table (issue id, verdict, files touched, tests added, priority bound, turn) reprinted before the terminal line, ending with the final line `ADEV-BUGFIXLOOP: COMPLETE | BUDGET_EXHAUSTED | BLOCKED` — `COMPLETE` means the board was drained with no eligible bugs remaining, `BUDGET_EXHAUSTED` means `--max-bugs`/`--max-turns` was hit while eligible bugs remain, `BLOCKED` means a structural failure (e.g. an unreachable issue board, a stale local branch past the configured hard threshold, or a malformed `--max-priority` value) halted the run before any bug was attempted.

**Related Guides:** [Validate & Debug](validate-debug.md)

---

### `/adev:eval`

> **Utility skill.** Used for deeper quality assessment beyond `/adev:validate`. Useful when you want a quantitative score or need to compare implementations.

**Purpose:** Run a graduated evaluation harness scoring implementation quality across four layers: deterministic (automated checks), architectural (pattern compliance), LLM-as-Judge (behavioral reasoning), and human-in-the-loop (manual review). Produces a quality score from 0 to 100.

**Prerequisites:** Implementation must be complete.

**Arguments:**
- `--spec <path>`: evaluate a specific spec's implementation (required)
- `--layer <N>`: run only a specific layer (1-4)
- `--configure`: interactive setup of eval configuration
- `--rubric <path>`: use a custom rubric for Layer 3
- `--no-infra`: skip infrastructure preflight checks (user-only)

**Example:**
```
/adev:eval --spec .context-index/specs/features/auth/login.spec.md
/adev:eval --spec .context-index/specs/features/auth/login.spec.md --layer 1
```

**Expected Output:** A graduated quality score (0-100) with per-layer breakdown, detailed findings, and improvement recommendations.

**Related Guides:** [Validate & Debug](validate-debug.md)

---

### `/adev:recover`

> **Utility skill.** Primarily invoked by `/adev:implement` when a subagent reports BLOCKED. You can also use it standalone to diagnose and resume stuck tasks.

**Purpose:** Structured diagnosis-correction-resume cycle when agents get stuck during implementation. Classifies root causes into six categories, injects corrective context, and re-dispatches with enriched prompts. Writes recovery records for retrospective analysis.

**Prerequisites:** An active implementation plan must exist. Typically used when a subagent reports BLOCKED or stops making progress.

**Arguments:**
- `--task <N>`: recover a specific stuck task
- `--blocker <path>`: recover from a specific blocker file
- No arguments: interactive mode (checks for recent blockers)
- `--no-infra`: skip infrastructure preflight checks (user-only)

**Example:**
```
/adev:recover --task 3
/adev:recover --blocker .context-index/hygiene/blockers/auth-session.md
/adev:recover
```

**Expected Output:** A recovery diagnosis with root cause classification, corrective context injection, and re-dispatch of the stuck subagent with enriched prompts. A recovery record is written for retrospective analysis.

**Related Guides:** [Validate & Debug](validate-debug.md), [Build Phase](build-phase.md)

---

## Operations

### `/adev:deploy`

**Purpose:** Execute a structured deployment pipeline defined in `.context-index/deploy.yaml`. Runs shell commands, manual steps, verifications, gates, and CI triggers in order with fail-fast behavior, output redaction, and rollback guidance on failure.

**Prerequisites:** `.context-index/deploy.yaml` must exist and pass validation. A version must be resolvable via `--version` or from a shipped milestone in `milestones.yaml`.

**Arguments:**
- `--version <tag>`: explicit version/tag for this deploy (bypasses milestone lookup)
- `--env <name>`: target environment name (uses default if omitted)
- `--dry-run`: print what would execute without running anything

**Example:**
```
/adev:deploy
/adev:deploy --version v1.2.0 --env production
/adev:deploy --dry-run
```

**Step types:**

| Type | Behavior |
|------|----------|
| `shell` | Run a command via `execFile` (no shell interpolation) |
| `manual` | Print instructions, wait for user input (done/skip/abort) |
| `verify` | Run a verification command, fail deploy if it fails |
| `gate` | Poll a command at an interval until success or timeout |
| `ci-trigger` | Dispatch a CI job and poll for completion |

**On failure:** The pipeline stops immediately, reports which steps succeeded and which failed, and surfaces any configured rollback steps in reverse order. Rollback steps are never auto-executed — each requires explicit user confirmation.

**Security:** Shell commands use `execFile` with `shell: false`. Output is redacted for declared environment variable values. Config is validated for inline secrets before execution. `deploy.yaml` is never modified by the skill.

**Companion code:** All deploy logic lives in `lib/deploy.mjs` (config loading, validation, step execution, rollback, version resolution, output formatting).

**Related Guides:** [Build Phase](build-phase.md)

---

## Maintenance

### `/adev:issues`

**Purpose:** Manage project issues and epics using the configured task backend. Supports creating, updating, closing, and viewing issues with filtering by status, epic, and milestone.

**Prerequisites:** `tasks.backend` must be configured in `manifest.yaml`.

**Arguments:**
- No arguments: display the full issue board
- `create "<title>" [--type bug|feature|task] [--epic <id>] [--priority 0-4]`: create an issue
- `epic "<title>" [--milestone <name>]`: create a new epic
- `update <id> --status <status> [--milestone <name>]`: update issue status
- `close <id> --reason "<text>"`: close an issue
- `list [--status <status>] [--epic <id>] [--milestone <name>]`: filtered list
- `dep <issue-id> <depends-on-id>`: add a dependency
- `ready`: show actionable issues (open and unblocked)

**Example:**
```
/adev:issues
/adev:issues create "Add dark mode" --type feature --priority 2
/adev:issues close issue-3 --reason "Fixed in PR #42"
/adev:issues ready
```

**Expected Output:** Issue board display, or confirmation of the create/update/close operation.

**Related Guides:** [Maintain](maintain.md)

---

### `/adev:status`

**Purpose:** Query and display the current status of adev lifecycle artifacts. This is a read-only dashboard covering charters, specs, capabilities, sessions, and source manifests.

**Prerequisites:** `.context-index/` must be initialized.

**Arguments:**
- `--spec <path>`: detailed status for a single spec
- `--charter <name>`: status for a charter and its specs/capabilities
- `--milestone <name>`: detailed status for a milestone
- `--issue <id>`: trace full lifecycle chain for an issue
- `--epic <id>`: epic status with child issues and coverage

**Example:**
```
/adev:status
/adev:status --charter auth
/adev:status --milestone v1
```

**Expected Output:** A dashboard view showing progress across charters, specs, capabilities, and milestones.

**Related Guides:** [Maintain](maintain.md)

---

### `/adev:hygiene`

**Purpose:** Audit all context for staleness, drift, and coverage gaps. Runs a suite of audit passes across `.context-index/`, source code, and the test suite, generating actionable reports with checklists. `skills/hygiene/SKILL.md` is the authority on which passes ship — this page deliberately does not restate a count, because the hardcoded number here drifted silently (it read "sixteen" while the skill shipped 22).

**Prerequisites:** `.context-index/` must be initialized.

**Arguments:**
- No arguments: full audit (all passes)
- `--check <type>`: run a single pass (e.g., `constitution`, `drift`, `lifecycle`, `code-health`, `heuristics`, `code-drift`, `test-debt`)
- `--fix`: auto-fix issues where possible
- `--status <spec-path> <new-status>`: manually update a spec's status

**Example:**
```
/adev:hygiene
/adev:hygiene --check drift
/adev:hygiene --fix
```

**Expected Output:** An audit report with findings organized by pass, severity ratings, and actionable fix checklists.

**Related Guides:** [Maintain](maintain.md)

---

### `/adev:retro`

**Purpose:** Analyze completed work over a time period to extract lessons, compute delivery metrics, and generate improvement recommendations. Examines git history, validation reports, recovery records, blocker files, hygiene reports, plan files, and **session capture artifacts** under `.context-index/sessions/` (when `integrations.session_capture.capture: hook` is enabled — see [Configuration](configuration.md#integrations)).

**Prerequisites:** Git history and `.context-index/` must exist. Session activity in the report requires session capture to be on; if no sessions are captured, the section is omitted gracefully.

**Arguments:**
- `--since <date>`: start date (default: 2 weeks ago). Accepts ISO format or relative expressions
- `--charter <module>`: scope to a specific feature charter
- `--auto-apply`: apply low-risk improvements automatically

**Example:**
```
/adev:retro
/adev:retro --since "1 month ago"
/adev:retro --charter auth --auto-apply
```

**Related CLI:** `adev retro session-activity --since <date>` renders just the session-activity table (tool calls, files touched, durations) from captured sessions without running the full retro.

**Expected Output:** A retrospective report with patterns, delivery metrics, actionable improvement recommendations, and (when sessions are captured) a session-activity section cross-referenced against the issue board.

**Related Guides:** [Maintain](maintain.md)

---

### `/adev:codehealth`

**Purpose:** Scan source code for dead exports, orphan files, unused dependencies, stale code, and duplicate logic. Produces severity-tiered reports from repomap artifacts.

**Prerequisites:** Repomap artifacts must exist (run `/adev:repomap` first).

**Arguments:**
- No arguments: full scan against all `hygiene.source_roots`
- `--module <slug>`: restrict to a single module's paths
- `--check <name>`: comma-separated check filter (e.g., `dead-exports,orphan-files,unused-deps,stale-code,duplicate-logic`)

**Example:**
```
/adev:codehealth
/adev:codehealth --module hooks
/adev:codehealth --check dead-exports,unused-deps
```

**Expected Output:** A severity-tiered markdown report listing code health issues with file paths and recommended actions.

**Related Guides:** [Maintain](maintain.md)

---

### `/adev:repomap`

**Purpose:** Generate an AST-based symbol index of the repository. Extracts exported functions, classes, types, and interfaces, ranks by reference count, and outputs artifacts consumed by `/adev:hygiene`, `/adev:codehealth`, `/adev:route`, `/adev:validate`, `/adev:implement`, and `/adev:recover`. Wraps `adev repomap generate` (the tested `lib/repomap/` tree-sitter + PageRank pipeline) — no hand-grepping.

**Prerequisites:** Source code must exist.

**Arguments:**
- No arguments: map the entire repository, auto-detecting parser mode (tree-sitter if `web-tree-sitter` is installed, regex fallback otherwise)
- `--mode <tree-sitter|regex>`: force a specific parser mode

**Example:**
```
/adev:repomap
/adev:repomap --mode regex
```

**Expected Output:** `.context-index/hygiene/repo-map.md` always; `dependency-graph.json` and `symbol-ranks.json` in tree-sitter mode only (regex mode is a documented degraded fallback with no JSON artifacts).

**Related Guides:** [Maintain](maintain.md)

---

### `/adev:reconcile`

**Purpose:** Interactive repair for lifecycle mismatches. Detects orphaned artifacts, stale epics, untraced code, and missing issues, then offers targeted fixes for each finding.

**Prerequisites:** Run `/adev:hygiene` or `/adev:status` first to detect mismatches.

**Arguments:**
- No arguments: full reconciliation scan
- `--check <type>`: run a single check (e.g., `epics`, `plans`, `issues`, `manifests`, `untraced`)
- `--batch`: apply fixes without confirmation prompts
- `--dry-run`: show what would be fixed without changes

**Example:**
```
/adev:reconcile
/adev:reconcile --check epics
/adev:reconcile --dry-run
```

**Expected Output:** A list of detected mismatches with offered fixes, applied interactively or in batch mode.

**Related Guides:** [Maintain](maintain.md)

---

### `/adev:sample`

**Purpose:** Scan the codebase for high-quality implementations, score them against the constitution and patterns, and curate annotated golden samples in `.context-index/samples/`. Golden samples guide subagents during `/adev:implement` as reference implementations.

**Prerequisites:** `.context-index/` must be initialized with `constitution.md` and `manifest.yaml`.

**Arguments:**
- `--pattern <name>`: extract a golden sample for a specific pattern
- `--from <file>`: promote a specific file directly
- `--score`: re-score all existing samples
- `--refresh`: re-score, flag stale samples, and update or remove invalid ones

**Example:**
```
/adev:sample
/adev:sample --pattern api-route
/adev:sample --from src/lib/auth.mjs
/adev:sample --refresh
```

**Expected Output:** Annotated golden samples at `.context-index/samples/` with quality scores and pattern annotations.

**Related Guides:** [Maintain](maintain.md)

---

### `/adev:document`

**Purpose:** Generate human-readable developer documentation in `docs/` from `.context-index/` artifacts. Reads repomap output, charters, and manifest to produce architecture docs and per-module documentation.

**Prerequisites:** Repomap artifacts must exist (run `/adev:repomap` first).

**Arguments:**
- No arguments: generate all documentation
- `--module <slug>`: regenerate only a specific module's docs
- `--check`: compute what would change without writing
- `--force`: regenerate all sections unconditionally

**Example:**
```
/adev:document
/adev:document --module hooks
/adev:document --check
```

**Expected Output:** Documentation files at `docs/architecture.md` and `docs/modules/<slug>.md` generated from repomap and context artifacts.

**Related Guides:** [Maintain](maintain.md)

---

## Meta

### `/adev:research`

**Purpose:** Conduct structured research across multiple sources (local codebase, web search, GitHub repositories) and produce an organized research artifact. Findings are synthesized with attribution, code examples, and actionable recommendations.

**Prerequisites:** None.

**Arguments:**
- `<topic>` (required): free-text research topic
- `--web`: include web search as a source
- `--github <owner/repo>`: include GitHub code search
- `--internal`: include local codebase search
- `--compare`: organize findings as a comparison matrix

**Example:**
```
/adev:research "dependency injection patterns in Node.js ESM"
/adev:research --compare "state management libraries for React"
/adev:research --web --github vercel/next.js "app router migration"
```

**Expected Output:** A research artifact at `.context-index/research/<slug>.md` with findings, code examples, and recommendations.

**Related Guides:** [Core Concepts](concepts.md)

---

### `/adev:learn`

**Purpose:** Capture a lesson learned as a heuristic in the project's memory store. Distills free-text lessons into structured heuristic entries that persist across sessions and are injected into future implementation context.

**Prerequisites:** `.context-index/` must be initialized.

**Arguments:**
- *(positional)*: free-text lesson or rule
- `--module <module>`: target module scope
- `--anti-pattern <text>`: explicit counter-rule
- `--list`: list all heuristics (optionally filtered by `--module`)
- `--promote <id>`: promote a heuristic's confidence one level up

**Example:**
```
/adev:learn "always run tests before committing hook changes"
/adev:learn --module hooks "the repomap parser chokes on re-exports"
/adev:learn --list --module cli
```

**Expected Output:** A heuristic entry at `.context-index/memory/heuristics/<slug>.md` with the lesson, anti-pattern, module scope, and confidence level.

**Related Guides:** [Maintain](maintain.md)

---

### `/adev:assess`

**Purpose:** Assess how well a codebase is prepared for agentic development. Runs static file analysis across multiple dimensions to produce a maturity score and actionable feedback. Supports both raw structural assessment (8 dimensions) and full adev assessment (11 dimensions).

**Prerequisites:** None.

**Arguments:**
- No arguments: auto-detect mode based on `.context-index/` presence
- `--mode raw`: assess only 8 structural dimensions
- `--mode adev`: assess all 11 dimensions (structural + adev-specific)
- `--output markdown` (default): human-readable scorecard
- `--output json`: machine-parseable JSON
- `--target <path>`: directory to assess (default: cwd)

**Example:**
```
/adev:assess
/adev:assess --mode raw --output json
/adev:assess --target /path/to/project
```

**Expected Output:** A maturity scorecard with per-dimension scores, overall readiness rating, and prioritized improvement recommendations.

**Related Guides:** [Getting Started Tutorial](getting-started.md), [Core Concepts](concepts.md)

## How a skill is laid out on disk

Each skill is a directory under `skills/`:

```
skills/<name>/
├── SKILL.md          # the body — always loaded in full when the skill runs
├── references/       # companions — loaded on demand, only when needed
└── scripts/          # executable helpers the skill shells out to
```

**`SKILL.md` is the always-read part.** It is injected in full when the skill is
invoked, and from then on it is re-read as part of the context prefix on every
subsequent turn of that session. Its size is therefore multiplied by how long
the session runs, not paid once.

**`references/` is the on-demand part.** Material an agent needs only sometimes
— one mode of a multi-mode skill, one audit pass, one pipeline step — lives
here. The body keeps the heading, a one-line summary of what the section
covers, and a pointer:

> **Conditional loading:** Read `<ADEV_ROOT>/skills/hygiene/references/audit-passes/pass-12-lifecycle-audit.md` for the full instructions.

`<ADEV_ROOT>` is the **plugin root** — the directory containing `skills/`, `lib/`
and `templates/` — resolved at runtime. Pointers **must** carry it.

Where that is depends on how the skill was installed. It is the *plugin* root, not
the directory the running skill happens to sit in, and for cursor those differ:

| Surface | `<ADEV_ROOT>` resolves to |
|---------|---------------------------|
| Claude Code (plugin dir) | the plugin directory itself |
| copilot | `<destRoot>/` — the skill tree is published under `<destRoot>/skills/<name>/` |
| codex | symlinks `~/.agents/skills/<name>` into the live checkout, so `<ADEV_ROOT>` is that checkout |
| opencode | `~/.config/opencode/plugins/cache/adev/` — install copies the plugin root into that cache, then symlinks `~/.config/opencode/skills/<name>` into it. Like cursor, the cache is the plugin root, **not** the checkout and not the skills dir |
| cursor | `~/.cursor/plugins/local/adev/` — the plugin **cache**, NOT `~/.cursor/skills/` |

Cursor is the one that catches people. It publishes a sanitized copy for discovery
to `~/.cursor/skills/adev-<name>/`, with the directory renamed — so no root maps a
`skills/<name>/references/...` pointer onto that layout. The cache is a full copy of
the plugin root (`cpSync(PLUGIN_ROOT, cacheDir)`) and does contain a conforming
`skills/<name>/references/...`, so a cursor-hosted agent resolves `<ADEV_ROOT>` to
the cache.
A bare `skills/...` path is repo-root-relative, and nothing anchors it once the
skill is installed: cursor publishes to `~/.cursor/skills/adev-<name>/` with the
directory renamed, copilot under `.github/` or `~/.copilot/`, codex to
`~/.agents/skills/<name>/`. In a user project the agent's cwd is the *project*
root, so a bare path resolves to nothing — or, worse, binds to a same-named file
in a project-owned `skills/` tree, which the pointer prose then instructs the
agent to treat as the authoritative instructions.

The agent reads a companion immediately before it needs it, so a run that only
touches one mode never loads the other six. `skills/hygiene/SKILL.md` is the
clearest example: 23 audit passes live in `references/audit-passes/`, and the
body carries a routing table mapping each pass to its `--check` slug and file.

Some things stay in the body no matter how large it gets, because they govern
the whole invocation rather than one branch: the Load Skill Extensions block,
the dispatch-discipline rules, and `## Prerequisites`. A precondition behind a
conditional-loading pointer is no longer unconditional.

### Size limits

| Limit | Value | What happens if you cross it |
|-------|-------|------------------------------|
| Copilot frontmatter cap | 65,536 bytes | Hard failure — `INVALID_SKILL_FRONTMATTER` breaks Copilot **install** (and its `--dry-run` branch) |
| Agent Skills guidance | ~5,000 tokens | Soft — the body costs more on every turn of every session that loads it |

Both are checked by `tests/skills/skill-size-cap.test.mjs`. If you trip either,
move a section into `references/` — do not delete prose to fit.

