---
partial_schema: implement@1
charter: implementation
kind: behavioral
status: validated
risk_level: medium
revision: 2
charter-revision: 1
amends: .context-index/specs/features/implementation/implement-rigor-ladder.spec.md
target-revision: 10
created: 2026-12-06
updated: 2026-12-06
tracker-ref: "adev-plugin-risk-level-to-high-flag-7a9l"
relates-to:
  - .context-index/research/spec-risk-level-vs-routing-classification.md
  - .context-index/specs/features/implementation/graduated-review-depth-rev-13-rigor-ladder.spec.md
source-manifest:
  sha: "dfde543"
  files:
    - .context-index/adrs/0020-implement-rigor-ladder.md
    - .context-index/governance/risk-policies.yaml
    - docs/cli-reference.md
    - docs/concepts.md
    - docs/configuration.md
    - docs/getting-started.md
    - docs/governance.md
    - docs/skill-reference.md
    - evals/README.md
    - lib/cli/implement.mjs
    - lib/cli/init-prompt-implement-rigor.mjs
    - lib/governance/rigor-mode.mjs
    - lib/implement/batching.mjs
    - lib/implement/provisional-inputs.mjs
    - lib/implement/review-depth.mjs
    - providers/codex/skills/implement/SKILL.md
    - providers/codex/skills/implement/graduated-review-depth.md
    - providers/codex/skills/implement/references/batched-mode.md
    - providers/codex/skills/implement/references/lite-mode.md
    - providers/opencode/skills/implement/SKILL.md
    - providers/opencode/skills/implement/graduated-review-depth.md
    - providers/opencode/skills/implement/references/batched-mode.md
    - providers/opencode/skills/implement/references/lite-mode.md
    - skills/implement/SKILL.md
    - skills/implement/graduated-review-depth.md
    - skills/implement/references/batched-mode.md
    - skills/implement/references/lite-mode.md
    - templates/risk-policies-template.yaml
    - tests/cli/implement-batches.test.mjs
    - tests/cli/implement-check-flags.test.mjs
    - tests/cli/implement-depth-fixture.mjs
    - tests/cli/implement-resolve-depth.test.mjs
    - tests/cli/implement-task-begin.test.mjs
    - tests/cli/init-prompt-implement-rigor.test.mjs
    - tests/cli/test-policy.test.mjs
    - tests/docs/implement-resolve-depth-docs.test.mjs
    - tests/docs/implement-rigor-ladder-docs.test.mjs
    - tests/evals/implement-rigor-ladder/replay-distribution.mjs
    - tests/evals/implement-rigor-ladder/replay-distribution.test.mjs
    - tests/evals/implement-rigor-ladder/results/distribution.json
    - tests/evals/implement-rigor-ladder/run-ab-eval.mjs
    - tests/governance/rigor-mode.test.mjs
    - tests/governance/risk-policies-implement-mode.test.mjs
    - tests/lib/evals/implement-rigor-ladder-smoke.test.mjs
    - tests/lib/evals/plugin-eval-cases-rigor-ladder.test.mjs
    - tests/lib/implement/batching.test.mjs
    - tests/lib/implement/provisional-inputs-parity.test.mjs
    - tests/lib/implement/review-depth-lite-grant.test.mjs
    - tests/lib/implement/review-depth-tripwire.test.mjs
    - tests/lib/implement/review-depth.test.mjs
    - tests/lib/implement/risk-level-unwired.test.mjs
    - tests/lib/implement/run-base.test.mjs
    - tests/risk-tiers/implement-mode-presets.test.mjs
    - tests/skills/implement-rigor-ladder.test.mjs
    - tests/specs/implement-rigor-ladder-amendments.test.mjs
  computed-at: "2026-12-07T01:12:28.432Z"
---

# Amendment: Implement Rigor Ladder — routing, not `risk_level`, decides per-task review depth (targeting rev 10)

> This spec **amends** `.context-index/specs/features/implementation/implement-rigor-ladder.spec.md` targeting revision 10.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.
>
> **Revision numbering.** Revisions 6–8 are taken by the in-flight content-aware tripwire amendments (PR #468). This amendment does not depend on them and touches different clauses: it changes how the baseline, the grant and the floor read the spec, while those revisions change the BEH-7 tripwire's `scope-mismatch` leg. Whichever lands second rebases its prose, not its behaviour.

## Amendment Rationale

`/adev:implement` reads the spec's `risk_level` in three places, and each one overrides the routing decision that `/adev:route` already made for the task:

1. **The baseline.** `resolveBaseline()` looks up `policies[<risk_level>].implement_mode`, so whether `lite` is authorized at all, and whether the baseline is `quick` or `full`, depends on the level. In this repository `medium` and `low` say `lite` and `high` says `quick`.
2. **The grant.** `liteGrant()` condition (c) denies `lite` with `high-risk` on any `risk_level: high` spec, even for a task routed `auto-agent` with no floor leg.
3. **The floor.** The `risk-level` leg forces two-stage `full` review on every task of a `high` spec that is not routed `auto-agent`.

Routing already accounts for spec risk. `/adev:route`'s secondary override puts every task on a `risk_level: high` spec, and every task touching a sensitive path, at `assisted-agent` or higher. So implement sees the level twice: once through the route, and again directly.

The direct reads are the expensive ones. The study in `.context-index/research/spec-risk-level-vs-routing-classification.md` ("Is full review worth it") found that the second reviewer `full` adds was the only stage to send a task back in 3–6% of tasks. For the tasks forced to `full` by `risk-level` alone, that figure was 2 of 20 (10%), and on fde-core's 89 full-reviewed `high` tasks it was 4.5%.

This amendment removes those three reads. Per-task review depth then comes from:
- the operator's flags;
- one project-wide `implement_mode`;
- the routing entry;
- the `routing`, `boundary`, `sensitive-path` and `critical-finding` floor legs;
- the BEH-7 tripwire.

**Deliberately narrow.** Issue adev-plugin-risk-level-to-high-flag-7a9l proposes a wider redesign: collapsing `low`/`medium`, adding a guarded `critical` flag, and deleting dead policy fields. This amendment does none of that. `risk_level` keeps all its effects outside per-task review depth:
- `/adev:review-specs` `review_mode`;
- `/adev:validate` `validate_mode`;
- `/adev:route`'s secondary override;
- test-depth resolution (`policies[<level>].test_depth` and the `risk-level` test-depth floor in `lib/test-strategies/depth.mjs`).

The rest of the issue stays open.

## Behavioral Delta

Behaviour IDs below are the base spec's. Each item states the clause as it reads after this amendment. Clauses not named are unchanged.

### BEH-2 — the baseline reads one project-wide `implement_mode`

**Base:** "the spec's risk level has no `implement_mode` in `risk-policies.yaml`".

**Amended:** `adev implement resolve-depth`, `batches`, `task-begin` and `check-flags` read **one** `implement_mode` for the whole project: `policies.medium.implement_mode`. That is the row `/adev:init`'s implement-rigor prompt writes (BEH-12), and the row a spec without a `risk_level` already resolved to. The spec's `risk_level` is not read for it.
- When that value is absent, or the file is absent, the baseline is `quick` (`default-quick`), as before.
- `policies.high.implement_mode` and `policies.low.implement_mode` are no longer read by any implement verb. They stay legal, and are still validated against `RIGOR_MODES` with `INVALID_TIER`, so an existing file needs no migration.

The `review_mode` and `validate_mode` lookups in `resolveRigorMode()` for other skills still key on the spec's level. That is unchanged.

### BEH-4 — the `risk-level` floor leg is retired

The floor legs are `routing`, `boundary`, `sensitive-path` and `critical-finding`. The `risk-level` leg ("the spec is `risk_level: high` and the task is not routed `auto-agent`") is removed from `resolveFloor()` and from every leg list, skill table and doc that names it.

A task on a `risk_level: high` spec now resolves exactly as a task on any other spec with the same routing entry, flags and paths:
- `assisted-agent` with no other leg → `quick` (one synthesized reviewer), or `lite` when granted (BEH-5);
- `human-only` → `full` through the `routing` leg.

**The lite cap.** "When `lite` is authorized for the run and the spec is not `risk_level: high`" becomes "when `lite` is authorized for the run". With `lite` authorized, a `boundary` or `sensitive-path` leg on a `high` spec gives `quick` with `floor_cap: quick`, as on any other spec. `routing` and `critical-finding` still give `full`, and `--tier full` stays absolute.

The sentence "A high-risk task routed `auto-agent` resolves `quick` and is never granted `lite` (BEH-5 c)" is struck.

Historic `review_depth_resolved` events whose `floor_legs` contain `risk-level` stay valid on read. `REVIEW_DEPTH_RESOLVED_KEYS` is unchanged, and nothing that reads `floor_legs` rejects an unknown leg name.

### BEH-5 — the grant no longer reads the spec's level

- **(a)** "through `implement_mode: lite` for the spec's risk level when no `--tier` was passed" becomes "through the project-wide `implement_mode: lite` (BEH-2) when no `--tier` was passed". An explicit `--tier quick` or `--tier full` is still the per-run opt-out.
- **(c)** becomes "no provisional floor leg holds (`boundary`, `sensitive-path`, `routing`)". The `risk_level: high` clause is removed.
- **`lite_denied`.** The legal values are `not-authorized`, `no-routing-entry`, `floor:<leg>`, `parallel` or `null`. `high-risk` is retired and never emitted.

An `assisted-agent` task granted `lite` keeps its human checkpoint, as before. On a `risk_level: high` spec, where route makes every task at least `assisted-agent`, that checkpoint is how the level still reaches implement: an operator approves each inline diff before its commit.

### BEH-8 / `batches` — authorization no longer depends on resolving the spec

Authorization is now a project-wide fact, so `adev implement batches` no longer needs the plan's spec to decide it:
- **`--run-base` requirement.** `--run-base` is required whenever `--lite` / `--tier lite` is passed, or, with no `--tier`, the project-wide `implement_mode` is `lite` in the working tree or committed at `HEAD`. The "at the spec's risk level (any level when the spec cannot be resolved)" qualifier is removed.
- **`LITE_AUTHORIZATION_ASSUMED` is retired.** `liteGrantedAtRunBase()` computes authorization from the flags and the policy at `run_base`, whether or not the plan header resolves a spec. An eligible task is then `granted` or not, and the `assumed` set, the `lite-assumed` solo reason and the advisory are removed.
- **Unresolvable spec.** A plan whose header names no spec, or names one that cannot be read, has no effect on `batches`. Nothing in `provisionalResolverInputs()` reads the spec file any more: `spec.specPath` is passed through only as a path string, for the final-pass own-lifecycle-log exclusion, which builds a slug from that string and never opens the file. Each task is granted or denied from the flags, the project-wide policy at `run_base`, its routing entry and its floor legs, exactly as when the spec resolves. `batches` never fails with `INVALID_SPEC_PATH`.
- **Explicit `--spec` is still validated.** `adev implement check-flags`, `resolve-depth` and `task-begin` take `--spec` explicitly and read it in `lib/cli/implement.mjs`. That read no longer extracts `risk_level`, but it stays as input validation: an unreadable `--spec` still exits 1 with `INVALID_SPEC_PATH`, so the CLI contract of these three verbs is unchanged.
### BEH-12 — `/adev:init`'s implement-rigor prompt

What is written is unchanged: the chosen value goes to `medium` and `low`, and `full` also goes to `high`. Only `medium` now drives implement (BEH-2). The other rows are written so files stay uniform for readers that predate this amendment.

The prompt's closing line, "boundary paths, and high-risk specs never resolve lite", drops the high-risk clause. `high` is no longer special-cased when deciding whether to write `lite`. The "Replaced illegal `high.implement_mode: lite`" path is removed, since that value is no longer illegal (BEH-16).

### BEH-16 — `LITE_NOT_ALLOWED_FOR_HIGH` is retired

Of `check-flags`' tier and policy-validation exits, only `CONFLICTING_TIER_FLAGS` and `INVALID_TIER` remain; its other exits (`INVALID_SPEC_PATH`, `INVALID_TEST_DEPTH`, `RUN_BASE_UNAVAILABLE`, `RUN_BASE_READ_FAILED`) are unchanged. `parseRigorPolicies()` no longer throws `LITE_NOT_ALLOWED_FOR_HIGH`.

`high.implement_mode: lite` is accepted and ignored by implement, as every non-`medium` row's `implement_mode` is. The rule existed because "high-risk specs are never implemented without per-task review", and that guarantee no longer holds. A `high` spec's `assisted-agent` task can now run `lite` with only its human checkpoint, and route never makes such a task `auto-agent`.

**`check-flags` output.** `lite_source: policy` now means "the project-wide `implement_mode` is `lite`". `tier` and `run_base` are unchanged.

### Output Contract — consequences in other artifacts

| Artifact | Change |
|---|---|
| `lib/governance/rigor-mode.mjs` | `resolveRigorMode({ skill: "implement" })` reads `policies.medium.implement_mode` whatever `riskLevel` is passed; other skills unchanged. `LITE_NOT_ALLOWED_FOR_HIGH` check removed from `parseRigorPolicies()` |
| `lib/implement/review-depth.mjs` | `resolveBaseline()` and `lite_source` read the project-wide row. `liteGrant()` drops its `riskLevel` parameter and the `high-risk` denial. `resolveFloor()` drops the `risk-level` leg. `liteCap` is `lite_source !== null`. The header ladder comment and JSDoc describe the new rules |
| `lib/implement/provisional-inputs.mjs` | The resolver inputs no longer carry `spec.risk_level`. `riskLevelFromSpecText` / `readSpecRiskLevel` / `readNamedSpecRiskLevel` are removed if nothing else imports them |
| `lib/cli/implement.mjs` | `check-flags`, `batches` (`liteAuthorizableWithoutRunBase`, `liteGrantedAtRunBase`), `resolve-depth` and `task-begin` stop reading the spec's level. The usage banner drops "at the spec's risk level" and the `lite-assumed` text |
| `lib/cli/init-prompt-implement-rigor.mjs` | The prompt line and the illegal-high replacement per BEH-12 |
| `skills/implement/graduated-review-depth.md`, `skills/implement/references/lite-mode.md`, `skills/implement/references/batched-mode.md`, `skills/implement/SKILL.md` (+ provider mirrors regenerated by the sync) | The `risk-level` row, `high-risk` denial, `LITE_AUTHORIZATION_ASSUMED` / `lite-assumed` and "for the spec's risk level" wording are removed or rewritten |
| `templates/risk-policies-template.yaml`, `templates/risk-tiers/*/risk-policies.yaml`, `.context-index/governance/risk-policies.yaml` | Header comments: `implement_mode` is read from `medium` only and applies to every spec. "`lite` is never valid for high" and "the floor pass still raises a task to full … when the spec is high-risk" are removed. Values unchanged |
| `docs/` (`configuration.md`, `governance.md`, `concepts.md`, `cli-reference.md`, `skill-reference.md`) | Statements that implement depth depends on `risk_level`, the `risk-level` floor leg, `high-risk` / `LITE_NOT_ALLOWED_FOR_HIGH` / `LITE_AUTHORIZATION_ASSUMED` are updated. `docs/release-highlights.md` keeps its historical entries |
| `graduated-review-depth-rev-13-rigor-ladder.spec.md` | Its floor-leg list and lite-grant sentence are superseded by this amendment for the `risk-level` leg and the high-risk grant condition. The spec text is not edited (immutable once shipped); the implement-rigor-ladder amendments test registers the supersession |
| ADR 0020 | Gains a short "Revision 10" note: the `risk-level` leg and the high-risk lite refusal are removed, with the study's 3–6% / 10% figures as the reason |

## Acceptance Criteria

- [ ] **Same routing, any level.** For a fixed routing entry, flags, policies and paths, `resolveImplementReviewDepth()` returns the same `depth`, `source`, `floor_legs`, `lite_denied` and `floor_cap` for `spec.risk_level` of `high`, `medium`, `low` and absent, on both passes. This is a table-driven test over `auto-agent`, `assisted-agent`, `human-only` and no entry, with and without lite authorization.
- [ ] **No `risk-level` leg.** A `risk_level: high` spec's `assisted-agent` task with no other leg resolves `quick` without lite authorization and `lite` with it. A `human-only` task resolves `full` with `floor_legs: ["routing"]`. No code path emits `risk-level` in `floor_legs` or `high-risk` in `lite_denied` (asserted by test and by a source grep in `tests/skills/implement-rigor-ladder.test.mjs`).
- [ ] **Lite cap on high specs.** With `lite` authorized, a `risk_level: high` task declaring a sensitive path resolves `quick` with `floor_cap: quick` on both passes. With `critical-finding` also holding on the final pass, it resolves `full`.
- [ ] **One policy row.** With `policies: { high: { implement_mode: full }, medium: { implement_mode: lite }, low: { implement_mode: quick } }` and no `--tier`, a task on a spec of every level gets `lite_source: policy`, and `check-flags` prints `lite_authorized: true` for every level. With `medium` lacking `implement_mode`, the baseline is `default-quick` for every level, even when `high` or `low` set one.
- [ ] **`LITE_NOT_ALLOWED_FOR_HIGH` gone.** `parseRigorPolicies()` accepts `high.implement_mode: lite`, `check-flags` exits 0 on such a file, and the code string appears nowhere in `lib/`, `skills/`, `templates/` or `docs/` except `docs/release-highlights.md`.
- [ ] **`batches` without a resolvable spec.** For a plan whose header names no spec, and for one whose header names an unreadable spec, under a policy `implement_mode: lite`, `batches --run-base` grants or denies each task exactly as it does when the spec resolves, from the flags, the policy at `run_base`, the task's routing entry and its floor legs. It never fails `INVALID_SPEC_PATH`, never emits `LITE_AUTHORIZATION_ASSUMED` or the `lite-assumed` solo reason, and `--run-base` is required exactly when `--lite` / `--tier lite` or a project-wide `lite` is in effect. `check-flags`, `resolve-depth` and `task-begin` given an unreadable `--spec` still exit 1 with `INVALID_SPEC_PATH`.
- [ ] **Other `risk_level` consumers unchanged.** `resolveRigorMode({ skill: "review" | "validate", riskLevel })` still keys on the level. `adev test-policy resolve` still floors a `high` spec to `thorough`. `skills/route/SKILL.md`'s secondary override still names `risk_level: high`. Existing tests for these pass unmodified.
- [ ] **Init prompt.** `adev init prompt implement-rigor` writes the same rows as before. Its output no longer mentions high-risk specs, and it no longer rewrites an existing `high.implement_mode: lite`.
- [ ] **Replay.** `tests/evals/implement-rigor-ladder/replay-distribution.mjs` is re-run. `results/distribution.json` is regenerated, and its test is updated to the new distribution, which has no `risk-level` leg and no `high-risk` denials. The before/after `lite` / `quick` / `full` shares go in the PR description.
- [ ] **Docs and skills.** The docs and skill tests (`tests/docs/implement-rigor-ladder-docs.test.mjs`, `tests/docs/implement-resolve-depth-docs.test.mjs`, `tests/skills/implement-rigor-ladder.test.mjs`) assert the new wording, and the provider mirrors are regenerated.
- [ ] `npm test` passes.

## Out of Scope

- Removing `low` / `medium`, adding a `critical` flag or `critical_reason`, auto-flagging from sensitive paths, and the hygiene overuse warning (issue adev-plugin-risk-level-to-high-flag-7a9l, items 1–3).
- Deleting `require_hitl_approval` and `additional_gates` (adev-plugin-l3q5, adev-plugin-w8h6).
- Any change to `/adev:review-specs`, `/adev:validate`, `/adev:route` or test-depth resolution.
- The BEH-7 tripwire's `scope-mismatch` and governance-artifact rules (revisions 6–8, PR #468).
