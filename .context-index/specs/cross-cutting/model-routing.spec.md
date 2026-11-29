---
mode: cross-cutting
status: validated
risk_level: medium
milestone:
revision: 3
created: 2026-03-27
updated: 2026-11-29
affects:
  - implementation
  - validation
  - assessment
  - design
  - adev:write-test
source-manifest:
  sha: "08a5996"
  files:
    - templates/platform-context.yaml
    - skills/implement/SKILL.md
    - skills/eval/SKILL.md
    - skills/review-specs/SKILL.md
    - skills/brainstorm/SKILL.md
    - skills/write-test/SKILL.md
  computed-at: "2025-04-25T00:00:00.000Z"
drift_detected: true
---

# Live Spec: Model Routing

<!-- Cross-cutting spec for provider-agnostic model tier selection.
     Applies to all skills that dispatch subagents.
     This defines a behavioral contract for how skills select models — never a specific model name. -->

## Behavioral Contract

### Preconditions

- The project has a `.context-index/platform-context.yaml` file (scaffolded by `/adev:init`)
- A skill is about to dispatch a subagent and must select a model

### Behaviors

1. **When** a skill dispatches a subagent **then** it resolves the required tier (`fast`, `capable`, or `reasoning`) with `adev model-tier resolve --tier <tier>`, which reads `model_tiers` from the project's `.context-index/platform-context.yaml`, and passes the printed model ID as the Agent call's `model` argument. The skill's dispatch instruction names `model` in the call shape itself (`Agent({description, prompt, model, run_in_background: false})`). An Agent call without `model` inherits the orchestrator's session model and nothing fails or warns, so a tier named only in prose is not applied.

2. **When** no model is configured for the tier or for `capable` (`model_tiers` absent, all values blank, or `platform-context.yaml` missing or unreadable) **then** `adev model-tier resolve` prints nothing on stdout and a `MODEL_TIERS_UNCONFIGURED` advisory on stderr, and the skill echoes the advisory once and omits `model`, so the dispatch runs on the session model. No hardcoded model IDs are used: the right default depends on the harness (a Claude ID is wrong on Codex or opencode), and `/adev:init` is where defaults are proposed.

3. **When** a tier key is present in `model_tiers` but its value is empty or null **then** the resolver falls back to the `capable` tier value and prints `MODEL_TIER_UNSET` on stderr (or applies Behavior 2 if `capable` is also unset).

4. **When** a skill documents a subagent dispatch in its SKILL.md **then** it specifies the required tier by name (`fast`, `capable`, `reasoning`) — never a concrete model ID.

5. **When** `/adev:init` scaffolds a new project **then** `templates/platform-context.yaml` includes a `model_tiers` section with all three tier keys present and blank, with inline comments explaining each tier's intended use.

6. **When** a skill determines the appropriate tier for a dispatch **then** it uses these tier assignments as defaults:

   | Tier | Intended Use | Prompt Quality |
   |------|-------------|----------------|
   | `fast` | Pattern matching, diffs, semantic comparison, gaming detection, low-stakes judgment | Return ≤1,500 tokens |
   | `capable` | Code generation, test authoring, behavioral reasoning, spec compliance review | Return ≤2,000 tokens (implementers), ≤1,500 tokens (reviewers). Include self-check. |
   | `reasoning` | Architecture review, cross-cutting analysis, highest-stakes quality judgment | Prepend `ultrathink`. Return ≤1,500 tokens. Include self-check. |

7. **When** a skill dispatches a subagent **then** the prompt includes a return size constraint appropriate to the role: reviewer subagents ≤1,500 tokens, implementer subagents ≤2,000 tokens. This prevents context pollution when results return to the coordinator.

8. **When** a skill dispatches a `reasoning`-tier subagent **then** the prompt begins with the `ultrathink` keyword to activate extended thinking for deep architectural or quality assessment reasoning.

9. **When** a skill dispatches a reviewer subagent **then** the prompt includes a "Before Finalizing" self-check section tailored to the reviewer's scope, instructing the reviewer to verify findings are grounded and not invented.

10. **When** a skill dispatches an implementer subagent **then** the prompt includes a scope discipline instruction preventing out-of-scope refactoring: the subagent should only make changes directly required by the task and note other improvements in a Concerns section.

### Postconditions

- Every subagent dispatch passes a model ID resolved by `adev model-tier resolve`, or omits `model` only after the verb reported `MODEL_TIERS_UNCONFIGURED`
- Every `Agent({...})` call-shape signature in skill markdown includes `model` (`tests/skills/tiered-dispatch-model.test.mjs`)
- No SKILL.md file contains a hardcoded model name (e.g., `claude-sonnet-5`, `gpt-4o`)
- Changing the provider requires editing only `platform-context.yaml`, not any skill file

### Error Cases

| Condition | Expected Behavior | Error Code |
|-----------|-------------------|------------|
| `model_tiers` key missing entirely | Print no model, advise once, omit `model` | `MODEL_TIERS_UNCONFIGURED` (warning, non-blocking) |
| Tier key present but value empty | Fall back to `capable` tier value | `MODEL_TIER_UNSET` (warning, non-blocking) |
| `platform-context.yaml` unreadable | Print no model, advise once, omit `model` | `MODEL_TIERS_UNCONFIGURED` (warning, non-blocking) |
| Unknown tier name referenced in skill | Treat as `capable` | `MODEL_TIER_UNKNOWN` (warning, non-blocking) |

## System Constitution Reference

- **Principle:** "Minimize external dependencies — prefer Node.js built-ins" — Applies because model tier resolution is a read of a local YAML file, requiring no external SDK or API call.
- **Principle:** "Skills are primarily markdown" — Applies because tier names in SKILL.md are instructions to Claude, not executable code. The resolution logic lives in `lib/model-tiers.mjs` behind the `adev model-tier resolve` verb, which skills name instead of parsing the YAML themselves.

## Module Impact Map

| Module | Impact | Changes Required |
|--------|--------|-----------------|
| implementation | High | `adev:implement` dispatches 3+ subagents per task. Each dispatch must specify tier. Implementer = `capable`, spec reviewer = `capable`, code quality reviewer = `capable`, visual verifier = `capable` |
| adev:write-test | High | RED phase authoring = `capable`, verify mode = `fast`, gaming judgment = `fast` |
| validation | Medium | `adev:eval` LLM-as-judge dispatch = `reasoning`. `adev:validate` dispatches = `capable` |
| assessment | Medium | `adev:review-specs` dispatches structural architect = `reasoning`, security reviewer = `capable`, consistency analyzer = `capable` |
| design | Low | `adev:brainstorm` charter reviewer = `capable` |

## Integration Points

1. **All skills → `adev model-tier resolve` → `platform-context.yaml`:** Every skill that dispatches subagents resolves its tiers through the verb before dispatching. `platform-context.yaml` is the single source of model IDs; `/adev:review-specs` resolves reviewer tiers through `adev governance dispatch` (`resolveReviewerModel`), which reads the same file.

2. **`/adev:init` → `templates/platform-context.yaml`:** The template scaffolds the `model_tiers` section with blank values. Existing projects that upgrade can add the section manually.

3. **`adev:write-test` → model-routing:** `adev:write-test` is the primary beneficiary. Its per-phase tier assignments (`capable` for RED, `fast` for verify) are the canonical example of how to document tier usage in a skill.

## Actionable Task Map

| Task | Description | Estimated Complexity |
|------|-------------|---------------------|
| Update `templates/platform-context.yaml` | Add `model_tiers` section with blank values and inline comments explaining each tier | Small |
| Update `adev:implement` SKILL.md | Replace any model references with tier names. Add model tier resolution step to Step 1 (Load Context) | Small |
| Update `adev:eval` SKILL.md | Replace model reference in Layer 3 LLM-as-Judge dispatch with `reasoning` tier | Small |
| Update `adev:review-specs` SKILL.md | Add tier annotations to specialist subagent dispatches | Small |
| Update `adev:brainstorm` SKILL.md | Add tier annotation to charter reviewer dispatch | Small |
| Document resolution fallback | Add fallback table and advisory log behavior to each updated skill | Small |
| Add `adev model-tier resolve` | CLI verb over `resolveTierModel` in `lib/model-tiers.mjs`; every tiered dispatch line passes its output as `model` | Small |

## Acceptance Criteria

- [ ] `templates/platform-context.yaml` contains `model_tiers` with `fast`, `capable`, and `reasoning` keys, blank values, and explanatory comments
- [ ] No SKILL.md file in `skills/` contains a hardcoded model ID (e.g., `claude-sonnet-5`, `gpt-4o`, `gemini`)
- [ ] `adev:implement` SKILL.md reads `model_tiers` in its Load Context step
- [ ] `adev:eval` SKILL.md Layer 3 dispatch references `reasoning` tier, not a model name
- [ ] `adev:review-specs` SKILL.md dispatches reference tier names
- [ ] Each skill's fallback behavior (missing `model_tiers`) is documented in the skill
- [ ] Every `Agent({...})` dispatch signature in `skills/` passes `model`, resolved with `adev model-tier resolve`
- [ ] Every reviewer subagent prompt contains a "Before Finalizing" self-check section
- [ ] Every implementer subagent prompt contains a scope discipline instruction
- [ ] Every `reasoning`-tier dispatch prepends `ultrathink`
- [ ] Every subagent prompt specifies a return size constraint
- [ ] All quality gates pass (`npm test`)
- [ ] No constitutional violations introduced
