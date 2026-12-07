[adev docs](README.md) > Getting Started

# Getting Started

This tutorial walks you through the complete adev lifecycle — from initializing your project to validating a finished feature. By the end, you will have used every core skill and understand how the framework fits together. No prior experience with adev is required.

## What You Will Build

You will take a feature idea through the full adev lifecycle:

1. Initialize your project context
2. Brainstorm and scope the feature
3. Write a behavioral specification
4. Review the spec with specialist reviewers
5. Plan the implementation as ordered tasks
6. Implement each task with test-driven development
7. Validate the finished feature against all quality gates

Each step builds on the previous one, producing artifacts that persist in your repository.

## Step 1: Install the Plugin

Install the adev plugin using npm:

```bash
npx @adev-org/adev-cli install
```

The installer prompts you to select your AI coding assistant:

- **Claude Code** (default, fully supported) — Registers as a Claude Code plugin with skills and hooks
- **Cursor** — Installs a peer plugin manifest at `.cursor-plugin/plugin.json` and writes a generated `providers/cursor/hooks.json` translation table so Cursor's hook lifecycle fires the same fail-closed gates as Claude Code
- **GitHub Copilot** — File-based adapter (no plugin home); syncs skills and hooks into `.github/` with an optional `--user` flag to mirror a subset under `~/.copilot/`
- **OpenCode** (alpha) — Generates an AGENTS.md configuration file
- **Codex** (alpha) — Generates an AGENTS.md configuration file

The CLI registers the plugin, scaffolds a minimal `.context-index/` directory, sets up git hooks for provenance tracking, and presents a one-line **domain extension picker** so you can pick a domain profile (software / data-engineering / process-automation / skip) without leaving the install flow. The chosen domain lands in your `manifest.yaml` automatically.

For detailed setup options including the picker walkthrough, see [Installation & Setup](installation.md).

## Step 2: Initialize Your Project Context

Open your AI coding assistant in your project directory and run:

```
/adev:init
```

The interactive wizard walks you through 10 layers of project context:

- **Constitution** — Your project's non-negotiable principles and coding standards. This is the document every agent reads first.
- **Manifest** — Module registry, quality gates, and framework configuration. Defines how your project is organized.
- **Platform context** — Tech stack details (language, runtime, framework, test runner) that inform agent decisions.
- **Task management** — File-based or external issue tracking for bugs and work items.

And six additional layers for specialists, governance, sync targets, heuristics, samples, and orientation.

**Test depth policy.** As part of the Governance step, init writes a `test_policy` block into
`manifest.yaml` (**granularity**: how many test suites a spec's tasks share — default
`per-behavior`, plus **escalation**: whether routing complexity may raise, never lower, an
assigned test depth) and a `test_depth` value per risk level (`thorough` / `standard` /
`minimal` for `high` / `medium` / `low`) into `governance/risk-policies.yaml`. On a
**greenfield** project these are literal defaults, not prompted — there's no per-project
signal yet to differ from them. On `--brownfield`, if the repo already has a test suite, init
scans it for a granularity signal (e.g. "31/34 source files have a matching `*.test.*` file")
and proposes an **inferred** granularity instead of the domain default, naming the evidence;
you can accept it, fall back to the domain default, or choose manually. See
[Test Strategies — Test depth policy](test-strategies.md#test-depth-policy--a-second-independent-axis)
for what `granularity` and `test_depth` change in practice.

For existing codebases, use `--brownfield` to auto-detect your tech stack:

```
/adev:init --brownfield
```

The result is a **Context Index** — the `.context-index/` directory containing all structured project knowledge. Every subsequent skill reads from this directory to understand your project.

## Step 3: Brainstorm a Feature

```
/adev:brainstorm
```

Describe your feature idea in plain language. The skill explores it interactively — asking clarifying questions, identifying edge cases, and checking for overlap with existing capabilities.

The output is a **Feature Charter** — a structured document that defines:

- **Business intent** — Why this feature exists
- **Scope and boundaries** — What is in scope and what is explicitly out of scope
- **Capability map** — The individual capabilities this feature provides
- **Quality attributes** — Performance, security, and reliability requirements

The charter lives in `.context-index/specs/features/<name>/charter.md`. It serves as the scoping boundary for all subsequent work on this feature.

## Step 4: Write a Spec

```
/adev:specify
```

Within a charter's scope, write a **Live Spec** — a behavioral contract that defines exactly what the feature does. A spec contains:

- **Preconditions** — What must be true before the behavior executes
- **Behaviors** — "When X happens, then Y is the result" — concrete, testable statements
- **Postconditions** — What is guaranteed to be true after the behavior completes
- **Error cases** — What happens when things go wrong, with specific error codes

Each behavior maps directly to one or more test cases. The spec is the source of truth for what "correct" means — implementation and tests are verified against it.

## Step 5: Review the Spec

```
/adev:review-specs
```

Before any code is written, three parallel specialist subagents review your spec:

- **Structural architect** — Evaluates API design, modularity, and boundary clarity
- **Security reviewer** — Checks for injection risks, authentication gaps, and data exposure
- **Consistency analyzer** — Verifies naming conventions, cross-cutting patterns, and alignment with existing specs

Each reviewer produces findings categorized as CRITICAL, IMPORTANT, or MINOR. The spec must pass review (no unresolved CRITICAL or IMPORTANT issues) before planning can begin.

## Step 6: Plan the Work

```
/adev:plan
```

The reviewed spec is decomposed into ordered implementation tasks. Each task includes:

- **File lists** — Which files to create, modify, and test
- **Test expectations** — The test steps for the project's `implementation_mode` (under the default `tdd`, what the failing test should look like before implementation)
- **Context routing** — Hints for which specialist (if any) should handle the task
- **Dependencies** — Which tasks must complete before this one can start

The plan is a concrete, step-by-step roadmap. Tasks are ordered so that each one builds on the previous, and dependencies are explicit.

## Step 7: Implement

```
/adev:implement
```

Each task is executed by a fresh subagent. Under the default `implementation_mode`, `tdd`, it follows strict test-driven development:

1. **RED** — Write a failing test that captures the expected behavior
2. **GREEN** — Write the minimum code to make the test pass
3. **REFACTOR** — Clean up the code while keeping all tests green

`test-required` requires tests that cover the change in any order, and `agent-default` leaves tests to the implementer's judgment. See [Configuration](configuration.md#implementation_mode).

After each task, a review runs automatically at the task's resolved depth:

- **`quick`** — one synthesized reviewer checks spec compliance and code quality together; the value for `high`, and the fallback when no policy value exists
- **`full`** — two stages: a spec-compliance reviewer reads the actual code and verifies it matches the spec, then a code-quality reviewer checks the git diff against your project's coding standards. A task gets `full` when you pass `--tier full` or when it touches a sensitive path or governance boundary, is routed `human-only`, belongs to a high-risk spec and is not routed `auto-agent`, or draws a Critical finding

The review must pass before the next task begins. If a reviewer finds issues, the implementer fixes them and the review runs again, up to `implement.max_review_cycles` times. A third level, `lite`, runs a task with no per-task reviewer. It applies only when the operator passes `--lite` (or `--tier lite`), or through a policy `implement_mode: lite` in `risk-policies.yaml`, and even then only to tasks that meet its grant conditions. New `standard` and `prototype` projects get `lite` for `medium` and `low` by default. Whatever depth the tasks resolve, every full-plan run ends with one final review of the whole run. See [Core Concepts → Graduated Rigor Tiers](concepts.md#graduated-rigor-tiers).

## Step 8: Validate

```
/adev:validate
```

After all tasks are complete, validation runs 13 ordered checks to verify the implementation:

- Quality gates (tests, lint, typecheck)
- Spec compliance — every acceptance criterion is satisfied
- Charter consistency — implementation stays within the chartered scope
- Constitution and ADR compliance — no violations of project principles
- Source manifest verification — all produced files are tracked
- Visual verification (for UI features, via Playwright browser automation)

If all checks pass, the spec status is promoted to `validated`. If any check fails, you get a detailed report of what to fix.

## Choosing a Domain Profile

A domain profile tailors the framework's vocabulary, reviewers, gates, and verification to your project's domain. The simplest way to pick one is **during `adev install`** — the installer presents a picker prompt and writes your choice into `manifest.yaml` automatically:

```
══ Domain Extension ══
Pick a domain (1-4) [1]:
  1. software (bundled, default)
  2. Data Engineering (data-engineering)
  3. Process Automation (process-automation)
  4. skip — pick a domain later via `adev extension install <source>`
```

Three first-party profiles are available:

- **software** (default) — Standard software development with visual verification, three reviewers (structural, security, consistency), and general-purpose test tooling. The bundled profile — no extension install needed.
- **data-engineering** — Data pipeline development with data contracts, pipeline stages, data quality expectations, dbt integration, and output-based verification.
- **process-automation** — Workflow automation with integration points, recovery actions, flow verification, and workflow-specific gates.

If you skipped at picker time or want to change the choice later, install or swap the extension manually:

```bash
adev extension install ./extensions/data-engineering
# or via git URL:
adev extension install https://github.com/agentic-development/adev-plugin#extensions/data-engineering
```

For manual configuration without the picker, you can also set the `domain` field in your manifest directly:

```yaml
# .context-index/manifest.yaml
project:
  name: my-project
  domain: data-engineering
```

If no `domain` is set, the `software` profile is used automatically. For details on what each profile provides and how to customize them, see [Project Types Guide](project-types.md). For the full picker contract and error semantics, see [Installation > Domain Extension Picker](installation.md#domain-extension-picker).

## What's Next?

You have completed your first full lifecycle pass. Here are the skills you will use most often going forward:

- `/adev:work` — Start here any time. It classifies your incoming work (new feature, bug fix, refactoring) and routes you to the right skill automatically.
- `/adev:issues` — Track bugs, tasks, and epics. Create issues, update status, and view your issue board.
- `/adev:status` — See project-wide progress across all charters, specs, and capabilities.
- `/adev:debug` — Context-aware debugging that checks specs and ADRs before investigating.
- `/adev:hygiene` — Audit your context for staleness, drift, and coverage gaps.

For the complete list of skills with usage details, see [Skill Reference](skill-reference.md).

---

[Previous: Installation & Setup](installation.md)
