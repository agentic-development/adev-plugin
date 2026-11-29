## Step 1: Model Tier Resolution

Before any subagent dispatch, read `model_tiers` from `.context-index/platform-context.yaml`:

```yaml
model_tiers:
  fast:      # low-stakes: pattern matching, diffs, semantic comparison, gaming detection
  capable:   # high-stakes: code generation, test authoring, behavioral reasoning
  reasoning: # highest-stakes: architecture review, cross-cutting analysis
```

**Tier assignments for this skill:**
- RED phase test authoring subagent → `capable` tier
- `--verify` semantic diff subagent → `fast` tier
- Gaming violation judgment subagent (edge cases) → `fast` tier

**Resolve each tier with the CLI** before its first dispatch, and pass the printed model id as the Agent `model` argument:

```bash
adev model-tier resolve --tier capable   # RED phase test authoring
adev model-tier resolve --tier fast      # --verify semantic diff, gaming judgment
```

The verb applies the fallback order (tier value, then the `capable` value) and prints a warning code to stderr for each fallback. When it prints nothing, no tier is configured: echo its stderr advisory once and omit `model`. An Agent call without `model` runs on the caller's session model, not the tier, and nothing warns.

**This skill never contains hardcoded model names.** Use only tier names (`fast`, `capable`, `reasoning`) in all subagent dispatch instructions.

---
