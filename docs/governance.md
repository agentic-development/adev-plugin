[adev docs](README.md) > Advanced

# Governance Reference

Operator guide for customizing [`/adev:review-specs`](skill-reference.md) and [`/adev:validate`](skill-reference.md) via the project-local governance files. Shipped in 0.18.0.

## Prerequisites

Before reading this guide, you should be familiar with:

- [Core Concepts](concepts.md) — the four pillars and context-first approach
- [Validate & Debug workflow](validate-debug.md) — how validation and review fit into the lifecycle
- The review and validation skills: [`/adev:review-specs`](skill-reference.md), [`/adev:validate`](skill-reference.md)
- [Configuration Reference](configuration.md) — manifest.yaml structure

Understanding how [`/adev:init`](skill-reference.md) scaffolds a project is helpful but not required.

> **New projects:** [`/adev:init`](skill-reference.md) Step 7 walks you through this interactively — it scans for existing Claude/Cursor/Copilot skills to adopt as reviewers, proposes quality-gates based on your `package.json` / `pyproject.toml` / `go.mod`, migrates legacy `manifest.yaml:specialists`, and generates stub prompts. Read below if you prefer to edit the files by hand or if you want to make changes after init.
>
> **Brownfield projects that just upgraded:** run `/adev:init` again — it's idempotent and will surface adoption opportunities against files that already exist. Absent that, keep reading for the five migration recipes at the bottom.
>
> **Zero-config is fine, but it means zero reviewers and no validate run.** Neither `review.yaml` nor `validate.yaml` has a bundled-defaults fallback: an absent `review.yaml` means `/adev:review-specs` dispatches zero reviewers, and an absent `validate.yaml` means `/adev:validate` cannot run at all (`MISSING_VALIDATE_CONFIG`). Nothing below is required, but "nothing" is a real, visible choice, not a hidden default set. See [`/adev:init`](skill-reference.md) Step 7c/7d to select what runs.

## The governance files

| File | Owner skill | What it does |
|------|-------------|--------------|
| `.context-index/governance/gates.yaml` | [`/adev:validate`](skill-reference.md) Check 1 | Tiered quality gates (fast/integration/e2e). Pre-0.18.0 behavior, unchanged. |
| `.context-index/governance/review.yaml` | [`/adev:review-specs`](skill-reference.md) | Project reviewer registry — add, disable, override, trigger. |
| `.context-index/governance/validate.yaml` | [`/adev:validate`](skill-reference.md) | Project check registry — enable/disable, add custom checks, gate on topology. |
| `.context-index/governance/boundaries.yaml` | [`/adev:plan`](skill-reference.md), [`/adev:validate`](skill-reference.md) | Architectural boundary rules — regex patterns that raise errors/warnings when violated. |
| `.context-index/governance/risk-policies.yaml` | governance enforcement | Maps spec `risk_level` (high/medium/low) to gate-escalation policy and, since the test depth policy shipped, to `test_depth`. |
| `.context-index/governance/sensitive-paths.yaml` | `adev test-policy resolve` | Optional, extend-only overlay that raises the test-depth floor for additional path patterns. |
| `.context-index/governance/diagnostics.yaml` | `adev diagnose` (write-time) | Tier-1 diagnostic producer registry tagging lifecycle events. |
| `.context-index/profiles.yaml` | cross-cutting | Execution profiles: tool permissions, env allowlist, model tier, redaction. Consumed by every reviewer and check. |

All are optional. For `review.yaml` and `validate.yaml`, an absent file means zero entries — not
"use bundled defaults" — per `governance-opt-in-dispatch.spec.md`: nothing dispatches unless an
operator explicitly selected it at `/adev:init` Step 7c/7d.

## The gate schema in `gates.yaml`

### Fields

A gate entry carries ten fields, plus `group` on the e2e tier only:

| Field | Values | Default |
|---|---|---|
| `id` | unique string | required |
| `name` | display name | — |
| `kind` | `deterministic` \| `probabilistic` | `deterministic` |
| `tier` | `fast` \| `integration` \| `e2e` | `fast` |
| `command` | argv **list** — required for `deterministic` gates | required |
| `scope` | `project` \| `charter` | `project` |
| `required` | `true` \| `false` | `true` |
| `severity` | `error` \| `warning` | tier default (see below) |
| `triggers` | lifecycle events (`post-task`, `post-implement`, `pre-merge`) — see [When gates run](#when-gates-run) | — |
| `paths` | project-relative globs — the gate runs only when the change touches a matching file. See [Path-scoped gates](#path-scoped-gates) | — (runs on every change) |
| `group` | e2e tier only: `smoke` \| `full` — smoke runs first | — |

```yaml
gates:
  - id: test
    name: Test Suite
    kind: deterministic
    tier: fast
    command: [npm, test]
    scope: project
    required: true
    severity: error
    triggers:
      - post-task
      - post-implement
```

`lib/domains/merge-gates.mjs` narrows each merged entry to `id`, `command`, `description`, `severity`, `tier`, `triggers`, and `paths`. The remaining fields are read from the raw `gates.yaml` entry by the consumer — [`/adev:validate`](skill-reference.md) Check 1 — so `required` governs only where the raw entry is visible. Domain starter gates use `description` rather than `name`.

### When gates run

| Trigger | Runs in | How often |
|---|---|---|
| `post-task` | `/adev:implement` Step 2h | after every task |
| `post-implement` | `/adev:implement` Step 2-post | once, after the last task |
| (none declared) | `/adev:implement` Step 2-post, `tier: integration` only | once, after the last task |
| any, or none | `/adev:validate` Check 1 | every gate, by tier; triggers are not consulted |

In every row, a gate that declares `paths` is skipped when the change touches none of them.

To keep a slow suite out of the per-task loop, declare it `triggers: [post-implement]`. A gate that declares both `post-task` and `post-implement` is not re-run at Step 2-post after a serial or batched run, since the last task's Step 2h already ran it against the same tree. After `--parallel` it is re-run, because no per-task run has seen the merged result. The `e2e` tier never runs inside `/adev:implement`.

### Path-scoped gates

A gate with `paths` runs only when the change touches a file matching one of its globs (`**` crosses directories, `*` does not):

```yaml
  - id: strategy-fixture
    command: [dbt, test]
    tier: integration
    paths: ["models/**", "macros/**"]
```

The change is what `adev domain load-gates --changed-since <base>` diffs: committed, uncommitted and untracked files since the base, deletions included. `/adev:validate` uses the merge base with the default branch, `/adev:implement` Step 2h the tree captured before the task, and Step 2-post the merge base. Each gate in the output carries `applies: true|false`. A gate that does not apply keeps its row and is recorded as `skip` with a `skip_reason`, never left out. If the base cannot be read (`CHANGED_BASE_UNRESOLVED`), every gate applies.

A `skip` never satisfies a transition's `required_gates`, so do not list a path-scoped gate there. A malformed `paths` value (empty, absolute, containing `../`, not a list of strings) is dropped with `INVALID_GATE_PATHS` and the gate runs on every change.

**From manifest test strategies.** A `test_strategies[]` entry in `manifest.yaml` that declares a `command` becomes a `strategy-<strategy_id>` gate with that entry's `command`, `tier` and `paths` when you run `adev governance materialize --registry gates`. Like every other gate, it runs only once it has a row in `gates.yaml`; until then `adev gate doctor` reports `gate-doctor/strategy-gate-not-adopted`. A strategy is not adopted again if `gates.yaml` already has its `strategy-<id>` row or a gate with the same argv. Adopted rows are stamped `source: project`, since the manifest is a project file.

### `command` is argv-only

`command: [npm, test]`. A shell string is not a gate. A non-array `command` is dropped at load by `lib/domains/merge-gates.mjs` with:

```
INVALID_GATE: Gate '<id>' command must be an argv list (array), not a string — skipped.
```

This is a **different error code from the `validate.yaml` quality-gate runner's `QUALITY_GATE_COMMAND_SHELL`** (documented under [Quality-gate hardening](#quality-gate-hardening)). Same rule, two loaders, two codes: `INVALID_GATE` comes from the `gates.yaml` merge, `QUALITY_GATE_COMMAND_SHELL` from the `validate.yaml` check registry. To convert an existing shell-form command, see "Recipe 3 — you had a shell-form gate command" under [Migrating an existing project](#migrating-an-existing-project).

### Tiers and severity

Tiers execute in order: fast → integration → e2e. Within a tier, an `error`-severity failure stops the remaining gates in that tier and every subsequent tier (fail-fast). A `warning`-severity failure is recorded and execution continues.

Severity resolves in three steps, most specific first:

1. `required: false` forces `warning`, whatever else is set.
2. An explicit per-gate `severity` wins over the tier default.
3. Otherwise the tier default applies: `error` for `fast` and `integration`, `warning` for `e2e`. Within `e2e`, `group: smoke` defaults to `error` and `group: full` to `warning`.

This is the model both [`/adev:validate`](skill-reference.md) Check 1 and [`/adev:implement`](skill-reference.md) Step 2-post use, so the two integration-gate consumers agree on the severity of every gate.

### What a new scaffold ships

`templates/gates-template.yaml` declares `test` (fast) and `integration-test` (integration) with `command: ""` — an **unwired sentinel**, not a working command. Both tiers are therefore *declared* in every scaffold, and both are dropped at load with a named, actionable warning rather than silence:

```
INVALID_GATE: Gate '<id>' missing required command field — skipped.
```

(The empty string is deliberate. An empty array is truthy *and* an array, so it would pass both guards and reach the executor with nothing to run.)

What actually enforces on a fresh scaffold comes from the `software` domain starter (`templates/domains/software/gates.yaml`), which resolves by default when no `domain` is set:

- `quality-gate` — fast tier, `[npm, test]`, `severity: error`.
- `integration-test` — integration tier, `[npm, run, --if-present, test:integration]`, `severity: error`.

The integration gate is LIVE and error-severity, but `--if-present` makes it a verified no-op until the project defines a `test:integration` script. Note that the governance `integration-test` entry never overrides the domain one: it is dropped for the empty command before the override check runs, so no `GATE_OVERRIDE` warning is emitted.

### Graduating it

Add a `test:integration` script to `package.json` and the integration gate starts enforcing — no configuration change, no new gate. To wire the template's own `test` and `integration-test` entries, rerun [`/adev:init`](skill-reference.md), which seeds a real argv command from the detected stack, or set the commands by hand.

Templates are consumed verbatim by `cpSync()`, so these defaults reach NEW scaffolds only. An existing project is untouched by a plugin upgrade — see [Adopting an upgrade](#adopting-an-upgrade) below for the one command that adopts it.

### Adopting an upgrade

A plugin or domain upgrade never changes what your project runs on its own. That is the point of the materialized registries: nothing is contributed behind your file. Adopting an upgrade is three steps.

1. Upgrade adev (`npx @adev-org/adev-cli install`, or your usual channel).
2. Ask what changed:

   ```bash
   adev governance drift --json
   ```

   An entry the upgraded starter declares that your file does not is reported as `hygiene/unadopted-upgrade` (info severity — it is a choice, not a defect). `/adev:hygiene` Pass 19 surfaces the same findings inside a hygiene run.

3. Adopt it:

   ```bash
   adev governance materialize --registry gates      # or review, or diagnostics
   ```

   The new entries are appended to your own file with a `source:` recording where they came from. Entries already on disk keep their positions and their bytes, and the `materialized_at` marker is write-once, so a second run is byte-identical.

Do NOT rerun `/adev:init` to pick up an upgrade, and do not hand-copy rows out of the templates: `init` scaffolds a project that has none of these files, and a hand-copied row loses the `source:` provenance that `adev governance drift` and hygiene Pass 19 read.

### Verifying it

Run `adev gate doctor`. It reads the raw `gates.yaml` directly — it does not merge the domain starter — so on a fresh scaffold it sees the two unwired entries and reports:

```
gate-doctor/empty-command  warning  Gate 'test' declares no command.
gate-doctor/empty-command  warning  Gate 'integration-test' declares no command.
```

Expect exit 0 with zero error-severity findings; the doctor exits non-zero (2) only on an error-severity finding. `gate-doctor/ci-config-missing` (no CI configuration on disk) and `gate-doctor/runner-unknown` (no recognized test runner, so collection cannot be verified) are also warning-severity and are normal for a new project — not regressions.

## Test depth policy in `risk-policies.yaml`

`graduated-rigor-tiers` scales *review and validation* breadth from `risk_level` and the
routing "easy" signal (`review_mode`, `validate_mode`). Test *authoring* depth is the
analogous question and is declared in the same file, per risk level:

```yaml
# governance/risk-policies.yaml
policies:
  high:    { review_mode: full,  validate_mode: full,  test_depth: thorough }
  medium:  { review_mode: full,  validate_mode: full,  test_depth: standard }
  low:     { review_mode: quick, validate_mode: quick, test_depth: minimal }
```

**Rigor mode and test depth are independent mechanisms.** `test_depth` makes no change to
`resolveRigorMode`, its precedence, or its signature — a `quick` rigor tier paired with
`thorough` test depth is legal and expected (e.g. a low-novelty, high-risk change: light
review overhead, deep test coverage). `test_depth` feeds `adev test-policy resolve`, not the
review/validate gate machinery documented above. See
[Test Strategies — Test depth policy](test-strategies.md#test-depth-policy--a-second-independent-axis)
for the full chain, and [Configuration Reference](configuration.md#test_policy-test-depth--granularity)
for the `test_policy` manifest block that supplies the other axis (granularity).

### Project risk tier — which `risk-policies.yaml` you start from

`risk_level` (above) is per-spec. **Risk tier** is per-project: at `/adev:init` Step 7.0 you
characterize the whole project's posture, and that choice picks which `risk-policies.yaml` (and,
for the two non-default tiers, which `review.yaml`/`validate.yaml` overlay) gets seeded. It is
orthogonal to `domain` — a `data-engineering` project can be any tier, and a `software` project
can be any tier.

| Tier | Every risk level gets | Reviewer/check registry effect |
|---|---|---|
| `prototype` | `require_hitl_approval: false`, `review_mode`/`validate_mode: quick`, `implement_mode: lite` for `medium` and `low` and `quick` for `high` (implement reads only the project-wide `medium` row), `test_depth: minimal` (review is never skipped — just fast) | Bundled reviewers softened to `severity_cap: warning`; `validate.check-11-visual-verification` disabled; spec/constitution compliance downgraded to `warning` |
| `standard` (default) | The framework defaults: `review_mode`/`validate_mode: full` for `high` and `medium` and `quick` for `low`; `implement_mode: lite` for `medium` and `low` and `quick` for `high` (implement reads only the project-wide `medium` row); `test_depth` `thorough`/`standard`/`minimal`; `require_hitl_approval` only for `high` | No overlay — the bundled domain default runs exactly as documented above |
| `strict` | `require_hitl_approval: true`, `review_mode`/`validate_mode`/`implement_mode: full`, `test_depth: thorough` | `structural-architect`/`security-reviewer` re-enabled (off by default in the bundled `software` domain); three checks escalated to `error`; a `project.strict-compliance` stub check appended |

The choice is written to `manifest.yaml` as a top-level `risk_tier: <name>` key (a project with no
key resolves to `standard`). Changing tier on a project whose `review.yaml`/`validate.yaml` are
already materialized is not yet a supported re-adoption flow — see
`.context-index/specs/features/setup/risk-tier-bundles.spec.md`.

### `sensitive-paths.yaml` — extend-only overlay

The test-depth floor raises a task's assigned depth to `thorough` when its target paths match
a sensitive-path pattern. The built-in `DEFAULT_SENSITIVE_PATHS` set (auth, crypto, secrets,
credentials, `.env*`, key/cert files, this project's own `governance/**` and
`.github/workflows/**`, and the hook locations `.githooks/**`, `.husky/**`,
`.claude/settings*.json` and `.claude/hooks/**`) always applies. A bare `hooks/**` is left to
project configuration, because it would match application folders such as `src/hooks/`.
`governance/sensitive-paths.yaml` is optional and can only **extend** that set — the effective
set is `DEFAULT_SENSITIVE_PATHS ∪ configured`, and configuration can never shrink it below the built-in default:

```yaml
# governance/sensitive-paths.yaml — optional, extend-only
sensitive_paths:
  - "src/billing/**"
```

An absent or empty file resolves to the built-in set. A present-but-unparseable file, or one
containing a non-string entry, degrades to the built-in set alone and raises an
`INVALID_SENSITIVE_PATHS` advisory rather than blocking the task — halting every task over one
malformed byte would be disproportionate to an advisory control.

**The floor is advisory, not enforced.** It assigns a task's depth and records that assignment
(`floor_applied`, `floor_legs`, `floor_inputs` on the `test_depth_assigned` event, visible via
`adev test-policy explain` — see [CLI Reference](cli-reference.md#test-policy)); it does not
verify that the authored test suite actually covers what a `thorough` assignment implies. Form
your belief about what this floor guarantees accordingly: it raises intent and creates an
audit trail, it does not enforce coverage.

## Profiles — the foundation

Every reviewer and every quality-gate subprocess runs under a named execution profile. A profile declares, as data:

- Which tool categories the adapter may expose (`filesystem-read`, `search`, `agent`, `web-fetch`, `filesystem-write`, `shell`)
- Which MCP servers must be present (`{ mcp_server: playwright }`)
- Which env keys are allowed and where they come from (`env.files` + `env.allow.required` / `env.allow.optional`)
- Model tier (`fast` / `capable` / `reasoning`) and thinking budget
- Limits (max output tokens, timeout seconds)

### Bundled profiles

Ship at `templates/governance/profiles.yaml` (loaded automatically; no action needed):

| Name | Posture |
|------|---------|
| `read-only` | `filesystem-read` + `search` + `agent`. Filesystem write/execute deny. Network deny. |
| `browser-review` | Extends `read-only`; adds `{ mcp_server: playwright }` + `{ category: web-fetch }`. Network `read-only`. |
| `reviewer-fast` | Extends `read-only`. Model tier `fast`. |
| `reviewer-capable` | Extends `read-only`. Model tier `capable`. |
| `reviewer-reasoning` | Extends `read-only`. Model tier `reasoning` + thinking budget high. |
| `implementer` | Full filesystem/shell/network. **Not consumed in v1.** Reviewers referencing it fail load by design. |

### Project profile overlay

Create `.context-index/profiles.yaml` with the same top-level `profiles:` key. Matching names fully replace the bundled default; new names append.

```yaml
profiles:
  project-gate-profile:
    description: "Acknowledged posture for the e2e smoke quality-gate."
    extends: read-only
    env:
      files:
        - ".env"
        - "optional:.env.local"
        - "$workspace/.env.shared"   # workspace-root sigil; see below
      allow:
        required: ["API_TOKEN", "DATABASE_URL"]
        optional: ["DEBUG_FLAG"]
    limits:
      timeout_seconds: 120
```

Key rules (full list in `.context-index/specs/cross-cutting/execution-profiles.md`):

- `env.files` entries are either bare paths (required to exist) or `optional:`-prefixed (silent-skip on absence).
- `$workspace/<rest>` resolves via `adev-workspace.yaml` at an ancestor directory. The `$` sigil is disjoint from `multi-repo-workspace`'s `@<repo-slug>/<spec-slug>` spec-reference grammar; any `@`-prefixed env-file entry is rejected.
- `{ tool: <literal> }` requires `allow_unportable: true`; wildcards like `{ category: "*" }` are rejected.
- `allow_add` composes additively with the parent's `allow`; a `BROADEN_*` WARN fires at load whenever the child loosens posture (filesystem, network, or new tools).
- Env values under 8 characters are not redacted (a per-key WARN fires at load).

## Reviewer registry (`governance/review.yaml`)

Controls [`/adev:review-specs`](skill-reference.md). The loader reads `templates/review-specs/defaults.yaml` first, then overlays your file.

Full template with commented examples: [`templates/governance/review.example.yaml`](../templates/governance/review.example.yaml).

### Common overrides

**Disable a reviewer.** Useful when one of the three bundled reviewers produces too much noise on a legacy module.

```yaml
reviewers:
  - id: consistency-analyzer
    enabled: false
    disabled_reason: too noisy on the legacy billing module
```

The reviewer stays in the registry and in the loaded config, so the review report
records it as deliberately disabled rather than letting it vanish. Omitting
`disabled_reason` is a schema warning (`DISABLED_WITHOUT_REASON`) — the reviewer
stays disabled either way, but the report can then only say that it does not run,
never why.

**Cap severity.** Keeps the reviewer active but degrades its findings.

```yaml
reviewers:
  - id: security-reviewer
    severity_cap: warning   # BLOCK -> PASS_WITH_NOTES for this reviewer
```

**Add a project-triggered reviewer.**

```yaml
reviewers:
  - id: project.billing-domain
    name: "Billing Domain Reviewer"
    dispatch:
      triggered:
        patterns: ["specs/features/billing/**/*.md"]
        keywords: ["invoice", "payment", "currency"]
        min_score: 1              # 2 pts per glob match, 1 per keyword
    prompt: "prompts/billing-reviewer.md"   # relative to .context-index/
    profile: reviewer-capable
    context_pack: base
    severity_cap: blocker
```

**Add a reviewer with an inline prompt (`prompt_text`).** `prompt` is always resolved as a file reference; a reviewer that wants prose directly in `review.yaml` (common for a domain extension shipping a short, single-purpose reviewer) uses `prompt_text` instead. The two are mutually exclusive — declare exactly one of `prompt`, `prompt_text`, or `package`.

```yaml
reviewers:
  - id: data-contract-reviewer
    name: "Data Contract Reviewer"
    dispatch: always
    prompt_text: "Review data contracts for schema completeness and SLA definitions."
    profile: reviewer-capable
    context_pack: base
    severity_cap: blocker
```

No path is resolved and no file needs to exist — the string is used verbatim as the reviewer's prompt body. Keep it comma-free if it will ever be *newly written* by `adev governance materialize` (e.g. adopted from a domain extension's `reviewers.yaml`): the write goes through the same scalar-safety pass every extension-contributed governance value gets (`lib/extensions/governance-values.mjs`), which refuses a literal `,` — among other characters that would change meaning on YAML re-read — in any scalar. Once the value is on disk in the project's own `review.yaml`, `loadReviewConfig` reads it as-is and imposes no such restriction.

**Wrap an external skill (package mode).** The runner launches the skill; an adapter subagent extracts findings.

```yaml
reviewers:
  - id: project.packaged-linter
    dispatch: always
    package:
      skill: "skills/my-linter/SKILL.md"
      args:
        spec: "<target>"            # substituted with the target spec path
      # adapter defaults to plugin:review-specs/adapters/generic.md
    profile: reviewer-capable
```

### Context packs

Named, reusable bundles of files appended to reviewer prompts. Shared across `review.yaml` and `validate.yaml` (the skill merges both).

```yaml
context_packs:
  base:
    delivery: inline           # optional; inline (the default) | manifest
    include:
      - ".context-index/specs/features/billing/charter.md"
      - ".context-index/references/accounting-conventions.md"

  billing:
    extends: base
    include:
      - ".context-index/specs/features/billing/**/*.md"
```

**Hard denylist** (does NOT reach the reviewer's prompt): `.env*`, `*.pem`, `*.key`, `id_*`, `profiles.yaml`, `**/secrets/**`. Enforced at both glob-string and resolved-path layers.

Severity depends on how the file was reached. A denylist match on an **explicitly enumerated**
include path is a hard load error — naming a secret file directly is an authoring mistake that
must fail loudly. A match found by expanding a **wildcard** include is a skip-with-warning
(`CONTEXT_PACK_DENYLIST_SKIP`), so one stray file dropped into a globbed directory cannot brick
review for a whole project.

#### Target-relative tokens

Includes may reference the spec under review. Both tokens expand before glob expansion, and the
`..` traversal guard runs on the **expanded** value:

| Token | Expands to |
|---|---|
| `<charter-dir>` | the directory containing the target spec (repo-root-relative, no trailing slash) |
| `<target-spec>` | the full repo-root-relative target spec path |

An include entry may also carry `exclude:` to drop matches — the bundled sibling-spec include uses
`exclude: ["<target-spec>"]` so the spec under review is not shipped twice.

A pack that uses either token but is rendered without a target spec fails with
`CONTEXT_PACK_NO_TARGET` rather than silently rendering nothing. The bundled `base` pack is
deliberately **target-agnostic** so non-review consumers (validate checks) can still render it;
review-only includes live in `review-base`, which `extends: base`.

```yaml
context_packs:
  review-base:
    extends: base
    max_file_bytes: 16384      # per-file cap (default)
    max_total_bytes: 262144    # per-pack cap (default)
    include:
      - glob: "<charter-dir>/charter.md"
        title: Parent Charter
      - glob: "<charter-dir>/*.spec.md"
        exclude: ["<target-spec>"]
        title: Sibling Specs
```

#### Delivery: `inline` or `manifest`

A pack chooses **what** it hands the reviewer, independently of **which** files it selects:

| `delivery` | What the reviewer receives |
|---|---|
| `inline` (default) | one fenced section per matched file, containing that file's bytes |
| `manifest` | one fenced section per **include**, containing only repo-root-relative **paths** — the reviewer opens what it needs |

`delivery` is inherited through `extends` with the **same nearest-declaration precedence as
`max_file_bytes` / `max_total_bytes`**: a pack's own value wins, otherwise the nearest ancestor that
declares one, otherwise the `inline` default. An unrecognised value is a load error
(`INVALID_PACK_DELIVERY`) — never a silent fallback to `inline`. Every link in the chain is
validated, so a typo in an ancestor a child happens to override still fails loudly.

Under `delivery: manifest` each include emits exactly one section, in include declaration order:

```
<<<ADEV-PACK-<nonce> role="path-manifest" title="Sibling Specs">>>
.context-index/specs/features/billing/invoicing.spec.md
.context-index/specs/features/billing/refunds.spec.md
<<<END-ADEV-PACK-<nonce>>>>
```

- The `title` attribute follows a fallback chain: the include's declared `title`, else the include's
  glob string, else the attribute is **omitted entirely**.
- Paths are repo-root-relative, one per line, **byte-sorted within an include** (never
  locale-collated) — the same ordering rule inline delivery uses.
- An include that matched nothing still emits its section, with the body `<no matches>`.
- Under `delivery: inline` an empty include emits `role="no-matches"` instead, unchanged.

**Which bundled packs use which.** `base` is **`inline`**, and stays that way deliberately: it is
shared with the check registry — **three** checks in
[`templates/domains/software/validate.yaml`](../templates/domains/software/validate.yaml) reference
it — and those consumers must keep rendering byte-identically to before. The designed end state is
for `review-base` to be `manifest`, with `architecture` / `security` / `consistency` inheriting it
through `extends`.

> **Not yet shipped.** [`templates/review-specs/defaults.yaml`](../templates/review-specs/defaults.yaml)
> declares no `delivery` key at all today, so **every bundled pack currently resolves to `inline`
> and reviewers do not yet receive path manifests.** The mechanism above is available for a project
> to opt into on its own packs; flipping the bundled `review-base` is separate work gated on tracker
> `adev-plugin-j7pq.7` (open — see [Known limitations](#known-limitations-manifest-delivery)).

#### Size bounding

Packs are byte-bounded so a large corpus cannot displace the target spec. A file over
`max_file_bytes` is truncated on a UTF-8 boundary with an inline marker; once `max_total_bytes` is
reached, remaining files are omitted and a single aggregate notice lists the omitted paths (a
reviewer can Glob/Grep those on demand). File ordering is deterministic — declaration order across
includes, byte-order path sort within one — so truncation is reproducible.

When a render truncated or omitted anything, the reviewer's prompt gains a `## Truncated Context`
section after the pack: a `blocker` that cites a truncated or omitted file, or that such a file could
settle, must first be verified by reading the full file and must quote the conflicting text. A
reviewer whose profile grants no read tools can report that evidence as a `warning` at most. Nothing
is added when the pack was not cut.

Both caps above describe `delivery: inline`. Under `delivery: manifest`:

- The **target spec is exempt from both caps and is never truncated.** When it alone exceeds
  `max_total_bytes` it is still inlined in full and a `TARGET_SPEC_OVERSIZE` **warning** is emitted
  naming the path, its byte size and the cap — no truncation, and no inline marker. The cap bounds
  the path manifest, not the spec the review is about.
- **No `role="truncation-notice"` section is emitted**, because no file is omitted for budget
  reasons — a manifest ships paths, not bodies. The aggregate notice is fully retained for `inline`
  and is simply unreachable here.

The target spec is supplied by the dispatch assembler as its own `role="target-spec"` section under
the same per-run nonce, not by the pack render. That is why `review-base`'s sibling include carries
`exclude: ["<target-spec>"]` — without it the spec under review would be named twice.

#### Section fencing

Rendered sections are wrapped in fences bearing a **per-run nonce** rather than a plain
`=== <path> ===` delimiter, and the target spec is fenced with the same nonce on every dispatch
stage (`subagent`, `runner`, `adapter`). A provenance preamble tells the reviewer that only content
inside a fence carrying that exact token is repository-sourced. This prevents an artifact under
review from forging a pack section that appears to carry repository authority.

#### Prior-round findings

When the target spec already has a `.review.md`, that file is the previous round's report, and it is
handed to every reviewing stage as a `## Prior-Round Review` section: the report body is fenced as
`role="prior-review"` with the same nonce, after the pack and before the target spec, and labeled with
its verdict and reviewed revision. Reviewers are told those findings belong to the last round and
that re-raising one requires saying why the current spec's resolution does not hold. A first review
has no `.review.md`, so its prompt is unchanged.

These sections reach reviewers through `adev governance dispatch --spec <path> --json`, which `/adev:review-specs`
Step 4 calls to build every reviewer prompt; the orchestrator passes each prompt and model through
unchanged (see [CLI reference](cli-reference.md#governance)).

#### Known limitations (manifest delivery)

Two gaps are open and tracked as `adev-plugin-j7pq.7`. Both matter most when a `manifest` pack is
pointed at a tree you do not fully control, so weigh them before configuring one:

1. **Fence-header attribute values are not neutralized.** A `"` or a `>>>` inside a pack `title` — or
   inside a charter directory name that a `<charter-dir>` glob expands into a title — can escape the
   attribute it is interpolated into. Section *bodies* are neutralized; header attributes are not
   yet.
2. **A control character in a path can produce an unintended manifest line.** A newline is a legal
   character in a POSIX path component, and the denylist regexes anchor on `(^|/)`, so a crafted
   filename can inject what looks like an extra path into a manifest body.

Neither is closed by the delivery mechanism itself. Under `delivery: inline` the fence body
neutralizer and the per-file truncation marker are unchanged, and the denylist's three-way severity
split (`CONTEXT_PACK_DENYLIST` for a denied glob string, `CONTEXT_PACK_DENYLIST_SKIP` for a wildcard
match, `CONTEXT_PACK_DENYLIST_MATCH` for an enumerated one) is retained verbatim for both delivery
modes.

### Guardrails applied at load

- Reviewer profiles must be read-only-compatible. `{ category: filesystem-write }`, `{ category: shell }`, any `{ tool: <literal> }`, non-deny filesystem write/execute, and non-`{deny, read-only}` network all fail load. `implementer` is forbidden for reviewers.
- A reviewer whose context pack resolves to `delivery: manifest` must use a profile granting **both** `filesystem-read` and `search`, or load fails with `PROFILE_CANNOT_CONSUME_MANIFEST` and the reviewer is not dispatched — a manifest is only useful to a reviewer that can open the paths it names. Every bundled reviewer profile extends `read-only`, which grants both, so this only bites a project-authored profile. Disabled reviewers are exempt, and a pack that does not resolve at all reports its own error instead.
- Paths (`prompt`, `package.skill`, `package.adapter`) are sandboxed under `.context-index/` — `..` segments rejected pre-resolution; `fs.realpath` catches symlink escape.
- Cross-plugin `plugin:<other-plugin>:...` references fail load with a v2-deferral message.

## Validate check registry (`governance/validate.yaml`)

Controls [`/adev:validate`](skill-reference.md) Checks 2-12. Check 1 stays in `governance/gates.yaml` (unchanged).

Full template with commented examples: [`templates/governance/validate.example.yaml`](../templates/governance/validate.example.yaml).

### Check kinds

| Kind | Purpose | Project can register? |
|------|---------|-----------------------|
| `quality-gate` | Argv-form `execFile` subprocess (npm test, linter, typechecker). | Yes |
| `subagent-review` | LLM-driven review via a prompt + profile. | Yes |
| `deterministic-check` | Bundled library function or a thin wrapper over a CLI verb (source-manifest verification; `adev boundaries check`; `adev gate transitions`). No subagent, so no `profile` and no `context_pack`. | **No** — bundled only |
| `observational` | Runs but never affects verdict (`severity: info` only). | Yes |

### Common overrides

**Disable a bundled check.**

```yaml
checks:
  - id: validate.check-10-platform-drift
    enabled: false
    disabled_reason: platform pinned by the deploy image; drift is expected here
```

As with reviewers, the check stays visible and `/adev:validate` records it as
`SKIPPED-DISABLED` with the stated reason. Omitting `disabled_reason` warns
(`DISABLED_WITHOUT_REASON`) without re-enabling the check.

**Add an argv-form quality-gate.**

```yaml
checks:
  - id: project.e2e-smoke
    name: "E2E smoke"
    kind: quality-gate
    profile: read-only            # explicit — no implicit default
    command: [npm, run, e2e:smoke]
    severity: error
    fail_fast: true               # skips downstream `after:` on failure
```

**Add a subagent-review after Check 2.**

```yaml
checks:
  - id: project.billing-domain-rules
    kind: subagent-review
    profile: reviewer-capable
    prompt: "prompts/billing-checker.md"
    context_pack: base
    after: [validate.check-2-spec-compliance]
    severity: warning
```

**Add an observational metric.**

```yaml
checks:
  - id: project.adoption-metric
    kind: observational
    severity: info
```

### Quality-gate hardening

The quality-gate runner enforces:

1. **argv form only.** `command: "npm test"` (string) fails load with `QUALITY_GATE_COMMAND_SHELL`.
2. **No interpolation.** Any argv token containing `{{...}}`, `$VAR`, `${VAR}`, or `%VAR%` fails load with `QUALITY_GATE_INTERPOLATION`. Values the subprocess needs come from the profile's resolved env via the process environment, not argv substitution.
3. **Explicit profile.** Omitting `profile` fails load. Profile permissions describe the ADAPTER tool surface, not subprocess sandboxing — you must acknowledge the privilege posture.
4. **Env isolation.** The subprocess env is the profile's resolved env plus a minimal startup set (`PATH`, `HOME`, `LANG`, `LC_ALL`, `LC_CTYPE`, `TMPDIR`, `USER`, `LOGNAME`). `LD_PRELOAD`, `NODE_OPTIONS`, `PYTHONPATH`, and other invoking-shell variables do not leak.
5. **`shell: false`** and `cwd` override blocked.

### Ordering

Checks run in topological order by the `after:` field. Lex-by-id tie-break for independent checks ensures deterministic report order. Cycles fail load. Unknown `after:` targets emit a WARN and are treated as empty.

---

## Extension-contributed entries

An installed extension may append entries to five of the files above — `validate.yaml`, `review.yaml`, `gates.yaml`, `diagnostics.yaml` and `boundaries.yaml`. `risk-policies.yaml` and `sensitive-paths.yaml` are never extension-writable: they are the project's own guard boundary. The author-side contract (writable set, per-registry field allowlists, executable payloads) is in [Extensions](extensions.md#the-governance-contribution-contract); this section covers what you will see in your own files afterwards.

### Provenance stamps

Every appended entry carries `source: extension:<name>`. An entry that is also executable — a `command` on a gate or a `kind: quality-gate` check, or a reviewer `package.skill` / `package.adapter` — additionally carries `exec_consented_at`, an ISO timestamp of the install at which you granted execution consent.

```yaml
gates:
  - id: my-extension.schema-lint
    command: ["/home/me/proj/.context-index/extensions/my-extension/bin/lint.sh"]
    tier: fast
    source: extension:my-extension
    exec_consented_at: 2026-08-15T12:00:00.000Z
```

Both fields are installer-owned. An extension that supplies either one is refused at install with `GOVERNANCE_SOURCE_FORGED`, so a stamp you read in your file was written by adev, not by the extension.

**Provenance is file-level and invisible to gate consumers.** `lib/domains/merge-gates.mjs` projects at most five fields onto each merged gate — `id`, `command`, and `description` / `severity` / `tier` when the entry sets them — and drops everything else, so nothing downstream of the merge ever observes `source` or `exec_consented_at`. That is intended rather than an oversight: the stamps exist for uninstall and audit, and both of those read the file directly.

### What an install will not do to your entries

- **A colliding `id` is skipped, never merged.** If an extension contributes an entry whose `id` already exists in your registry, the extension's entry is dropped and yours is left byte-identical — no field is overwritten, and no key is introduced onto it, absent or otherwise. The install report lists the id under skipped. An extension therefore cannot inject a `command` into a commandless gate you scaffolded.
- **An unparseable registry is refused, not replaced.** If the target file does not parse, the merge fails with `GOVERNANCE_PARSE_REFUSED` and writes nothing. It is never treated as an empty registry — doing so would overwrite your entries and bypass collision detection at the same time. The same refusal covers a duplicated root key, a root key that is not a sequence, and mixed or lone-CR line endings. Fix the file (or its line endings) and re-run the install.
- **Comments and sibling keys survive.** The merge splices the target key's block by line range rather than reserializing the file, so every byte outside the inserted lines — comments, formatting, other top-level keys — is written back unchanged.

## Materialized registries and the `materialized_at` marker

Three of the governance files can have entries contributed from outside themselves — a domain overlay, an installed extension — which means reading the file did not tell you what actually runs. `adev governance materialize` fixes that: it writes the **effective** set into your own file and stamps a `materialized_at` key at the bottom.

```yaml
# Stamped by 'adev governance materialize' — write-once. The entries above are
# the complete effective set; nothing is contributed from anywhere else.
materialized_at: 2026-08-15T19:35:31.097Z
```

**The marked set is bounded and closed: `review.yaml`, `diagnostics.yaml` and `gates.yaml`.** Those three, and only those three, carry the marker.

`validate.yaml` and `boundaries.yaml` are **exempt**. Both are already explicit single-source registries — what the file says is what runs — so there is no effective set to materialize, and naming either one is refused with an argument error rather than silently stamped. `risk-policies.yaml` and `sensitive-paths.yaml` are outside the mechanism entirely.

**The marker is write-once.** A second `materialize` run preserves the original timestamp verbatim, so re-running against an unchanged effective set produces byte-identical output — the marker records when the file became authoritative, not when you last ran the command. Entries already on disk keep their positions and their bytes; contributed entries are appended; comments and sibling keys survive, because the writer splices by line range rather than reserializing.

Two refusals protect the write: `MATERIALIZE_LOAD_INCOMPLETE` when a row failed to load (materializing a partial view would silently drop what did not load), and `MATERIALIZE_WOULD_DROP` when a row already on disk would be lost. Both write nothing.

A consumer of a **marked** registry that carries no marker fails closed rather than reading a file that may be missing contributed entries. `adev governance drift` — Hygiene Audit Pass 19 — reports an unmaterialized marked registry instead of reading it.

```
adev governance materialize --registry gates --dry-run   # show the diff, write nothing
adev governance materialize --registry gates
```

## Migrating an existing project

A project that already ran `/adev:init` Step 7 under the old model is unaffected by this
migration — its existing `review.yaml`/`validate.yaml` (or their absence) is left exactly as it
was; there is no retroactive rewrite. A project running Step 7 for the first time after this
shipped now sees an explicit selection prompt for both registries (Step 7c, Step 7d) instead of
either an unconditional full-bundle copy or a silent zero-reviewer default.

### Recipe 1 — you have custom specialists in `manifest.yaml`

Pre-0.18.0 path:

```yaml
# manifest.yaml
specialists:
  - id: my-specialist
    trigger_patterns: ["**/payment.md"]
    trigger_keywords: ["stripe"]
    prompt: "plugin:review-specs/structural-architect-prompt.md"
    invoke: subagent
```

0.18.0 gives you two options.

**Option A — do nothing.** Specialists in `manifest.yaml` are still honored. At load, [`/adev:review-specs`](skill-reference.md) emits this advisory once per run:

> `manifest.yaml:specialists is deprecated. Move entries to governance/review.yaml:reviewers. Support will be removed in 0.19.0.`

Each specialist is converted in-memory to a `dispatch: triggered` reviewer under the `reviewer-capable` profile. Everything keeps working.

**Option B — migrate to `governance/review.yaml`.**

```yaml
# .context-index/governance/review.yaml
reviewers:
  - id: my-specialist
    dispatch:
      triggered:
        patterns: ["**/payment.md"]
        keywords: ["stripe"]
        min_score: 1
    prompt: "plugin:review-specs/structural-architect-prompt.md"
    profile: reviewer-capable
```

Then remove the `specialists:` block from `manifest.yaml`. Advisory disappears on the next run.

### Recipe 2 — you need custom env for a quality-gate

Pre-0.18.0: gates inherited the shell environment, so `DATABASE_URL=... npm run e2e` in CI would silently work.

0.18.0: the subprocess env is isolated. Declare keys in a profile.

**Before** (pre-0.18.0, manifest or gates.yaml):
```yaml
# governance/gates.yaml (pre-0.18.0 pattern)
- id: e2e
  command: "npm run e2e"
```

**After** (0.18.0):

```yaml
# .context-index/profiles.yaml
profiles:
  e2e-gate:
    extends: read-only
    env:
      files: [".env", "optional:.env.local"]
      allow:
        required: ["DATABASE_URL"]
        optional: ["DEBUG_FLAG"]

# .context-index/governance/validate.yaml
checks:
  - id: project.e2e-smoke
    kind: quality-gate
    profile: e2e-gate
    command: [npm, run, e2e:smoke]
    severity: error
```

If `DATABASE_URL` is missing from every `env.files` path, load fails with the file list cited. No more silent skips.

### Recipe 3 — you had a shell-form gate command

```yaml
# before (pre-0.18.0)
- command: "npm test && echo done"

# after (0.18.0) — argv only
command: [npm, test]
```

Compound shell operations (`&&`, `|`, redirections) are intentionally rejected. Split them into two checks with `after:`:

```yaml
checks:
  - id: project.test
    kind: quality-gate
    profile: read-only
    command: [npm, test]
    fail_fast: true

  - id: project.post-test-echo
    kind: quality-gate
    profile: read-only
    command: [echo, "done"]
    after: [project.test]
```

### Recipe 4 — reviewer that needs browser automation

Pre-0.18.0: reviewers ran with whatever the harness exposed.

0.18.0: declare the MCP explicitly so missing Playwright fails at load, not during dispatch.

```yaml
reviewers:
  - id: project.ui-reviewer
    dispatch:
      triggered:
        patterns: ["specs/features/ui/**/*.md"]
        min_score: 1
    prompt: "prompts/ui-reviewer.md"
    profile: browser-review    # ships Playwright MCP requirement + read-only net
```

### Recipe 5 — custom specialist that wrote files (pre-0.18.0)

If a specialist's prompt asked the model to touch files, that worked pre-0.18.0 because dispatch posture was implicit. In 0.18.0 reviewer profiles are clamped to read-only-compatible — `filesystem-write`, `shell`, and literal tools are rejected at load.

Your options:

1. **Move the write-path work out of review.** Reviews surface findings; the write happens in a separate [`/adev:implement`](skill-reference.md) pass or hand-rolled skill.
2. **Convert to package mode.** The runner runs the skill under a permissive profile you explicitly declare; the adapter extracts findings without needing write access. The reviewer dispatch surface stays observational.

```yaml
reviewers:
  - id: project.autofix-reviewer
    dispatch: triggered
    package:
      skill: "skills/my-autofix/SKILL.md"   # write-capable skill stays external
    profile: reviewer-capable               # reviewer clamp still read-only
```

## Verifying your migration

1. `npm test` or whatever your project uses — the registries add no runtime cost.
2. Run [`/adev:review-specs --spec <path>`](skill-reference.md) against one spec and diff the new `.review.md` against the pre-0.18.0 output. Zero-config should be byte-identical.
3. Run [`/adev:validate --spec <path>`](skill-reference.md) and confirm `Reviewers Dispatched` / `Checks` tables match your expected list. Any disabled entries appear as `SKIPPED-DISABLED`.
4. Grep the report for `BROADEN_`, `TOOL_UNPORTABLE_WARN`, or `UNKNOWN_CATEGORY` warnings — these surface intentional but noisy configurations for review.
5. If you land a quality-gate, the first run should either PASS with redacted stdout or FAIL with a spec-exact error code from the [hardening list](#quality-gate-hardening). Ambiguous messages are a bug.

## Further reading

- Cross-cutting spec: `.context-index/specs/cross-cutting/execution-profiles.md` (planned)
- Reviewer spec: [`.context-index/specs/features/review/configurable-reviewers.spec.md`](../.context-index/specs/features/review/configurable-reviewers.spec.md)
- Check spec: [`.context-index/specs/features/validation/configurable-checks.spec.md`](../.context-index/specs/features/validation/configurable-checks.spec.md)
- Eval harness (deterministic, no LLM): `tests/evals/configurable-governance/README.md`
- ADRs: [`0003-configurable-review-registry`](../.context-index/adrs/0003-configurable-review-registry.md), [`0004-execution-profiles`](../.context-index/adrs/0004-execution-profiles.md)
