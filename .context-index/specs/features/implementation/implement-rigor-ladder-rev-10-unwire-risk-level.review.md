---
spec: .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md
verdict: PASS_WITH_NOTES
tier: full
last-reviewed-revision: 2
file-sha: 742d025ce8cec4cb76e31fa890699edfbb1f48d04993efbdc3d97049d69d155b
date: 2026-12-06
---

# Architecture Review: implement-rigor-ladder-rev-10-unwire-risk-level

> **Date:** 2026-12-06
> **Spec:** .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md
> **Charter:** .context-index/specs/features/implementation/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (`policies.medium.review_mode`)
> **Registry warnings:** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (no dispatched reviewer uses it)
> **Diff scope:** scoped (`diff-scoped`, revision 1 → 2). Reviewers received the changed and cross-referenced sections: the title/preamble, Behavioral Delta, BEH-8 (`batches` authorization no longer depends on resolving the spec), and Acceptance Criteria
> **Heuristics:** 4 module heuristics (summary tier) fenced into each reviewer prompt
> **Prior round:** revision 1 BLOCK on `referent-integrity:misdescribed-error-path:3cf86f80` (RI-1, BEH-8). It is **resolved** in revision 2: the referent-integrity reviewer verified the rewritten BEH-8 against `lib/implement/provisional-inputs.mjs`, `lib/implement/review-depth.mjs` and `lib/cli/implement.mjs`
> **Dispatch note:** each reviewer prompt (104–300 KB) was written verbatim from the `adev governance dispatch` plan to a file, and the reviewer read it from there, because the prompts are larger than an inline Agent prompt can carry. Each reviewer ran read-only on its plan entry's model.

## Reviewers Dispatched

| ID | Name | Mode | Profile | Prompt/Skill |
|----|------|------|---------|--------------|
| consistency-analyzer | Consistency Analyzer | subagent | reviewer-capable | plugin:review-specs/consistency-analyzer-prompt.md |
| referent-integrity | Referent Integrity Reviewer | subagent | reviewer-reasoning | plugin:review-specs/referent-integrity-prompt.md |
| wiring-reviewer | Wiring Reviewer | subagent | reviewer-capable | plugin:review-specs/wiring-reviewer-prompt.md |
| boundary-reviewer | Boundary Reviewer | subagent | reviewer-capable | plugin:review-specs/boundary-reviewer-prompt.md |

`termination-reviewer` was not dispatched because it was not triggered (score 0 < 1). `quick-synthesized-reviewer` is `dispatch: never` on the full tier.

## Disabled Reviewers

| ID | Reason |
|----|--------|
| structural-architect | Disabled as part of the reviewer-domain-fit initiative. OWASP/structural scope was retargeted to referent-integrity/wiring-reviewer/consistency-analyzer/boundary-reviewer for the default (Node CLI/plugin) project shape. Prompt retained on disk; still resolvable for any project whose materialized review.yaml already names it. |
| security-reviewer | Disabled as part of the reviewer-domain-fit initiative. OWASP-scoped review relocated to the web-service domain extension (opt-in via adev extension install web-service) where it fits the artifact class. Prompt retained on disk. |

## Consistency Analyzer (consistency-analyzer)

**Verdict:** PASS_WITH_NOTES

The BEH-8 rewrite resolves prior RI-1: the spec now says that nothing in `provisionalResolverInputs()` reads the spec file, and that `batches` never fails with `INVALID_SPEC_PATH`. CON-1 to CON-3 are re-raised because the Output Contract still does not register these supersessions.

- **CON-1** (warning, contract, re-raised): BEH-16 retires `LITE_NOT_ALLOWED_FOR_HIGH`, and the Output Contract has a row only for `graduated-review-depth-rev-13`. `.context-index/specs/cross-cutting/graduated-rigor-tiers-rev-4-lite-tier.spec.md` still says, in its "Policy validation" bullet (line 29) and in its Acceptance Criteria (line 55), that `high.implement_mode: lite` throws `LITE_NOT_ALLOWED_FOR_HIGH`. The grep criterion does not cover `.context-index/specs/`. Add an Output Contract row recording the supersession, and add the spec to `relates-to`.
- **CON-2** (warning, contract, re-raised): BEH-8 retires `LITE_AUTHORIZATION_ASSUMED`, the `lite-assumed` solo reason and the "any level when the spec cannot be resolved" qualifier. `batched-task-dispatch-rev-2-resolved-depth.spec.md` defines all three, in its "Assumed authorization" paragraph (line 38) and in its criterion at line 55. Register the supersession of only those items, and state that rev-2's Segment rule and Batch verification paragraphs stand.
- **CON-3** (warning, adr-compliance, re-raised): the ADR 0020 row is still only a short "Revision 10" note. ADR 0020 contains a high-risk floor, a rule that high-risk `auto-agent` tasks resolve `quick`, and Consequences advice to set `high.implement_mode: full`; all three would still read as live policy. The note should explicitly supersede them, name `policies.medium.implement_mode: full` or `--tier full` as the replacement opt-out, and add an acceptance criterion for this. The pack omitted ADR 0020, so this finding rests on prior CON-3 and on the spec's own row.
- **CON-6** (warning, contract, new): this is an internal inconsistency. BEH-16 says "`check-flags` exits 1 with `CONFLICTING_TIER_FLAGS` or `INVALID_TIER` only". That contradicts BEH-8's new "Explicit `--spec` is still validated" bullet and its acceptance criterion: `check-flags`, `resolve-depth` and `task-begin` exit 1 with `INVALID_SPEC_PATH` on an unreadable `--spec`. Scope the BEH-16 sentence to the tier and policy-validation exits.
- **CON-7** (suggestion, pattern): the Output Contract still removes `readSpecRiskLevel` and `readNamedSpecRiskLevel` only "if nothing else imports them", and `lib/implement/batching.mjs` has no row. Make the removal unconditional, name the `replay-distribution.mjs` import, and add a `batching.mjs` row.
- **CON-4** (suggestion, pattern, carried over): `kind: behavioral` with no `partial_schema: implement@1`, while the sibling specs use `kind: skill`. The frontmatter is outside this diff, so this was not rechecked. Prior CON-5 is largely addressed by BEH-2.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

**The prior-round blocker `referent-integrity:misdescribed-error-path:3cf86f80` is resolved.** The rewritten BEH-8 matches the repository:
- The only `INVALID_SPEC_PATH` in `provisionalResolverInputs()` comes from `readNamedSpecRiskLevel` (`lib/implement/provisional-inputs.mjs:46-58`, `:124`), which the Output Contract removes.
- `specPath` is passed only as a string to `excludeOwnLifecycleLogTouch` (`lib/implement/review-depth.mjs:465-483`), which makes string checks only and catches any throw.
- `batches` never fails with `INVALID_SPEC_PATH` (`lib/cli/implement.mjs:702, 746`).
- Explicit `--spec` validation is still present for `check-flags`, `resolve-depth` and `task-begin` (`implement.mjs:190-194, 220-228, 957-966`).
- The `--run-base` rule matches the code (`:700-720`, `:512-513`).

- **RI-1** (warning, location BEH-16): this is prior RI-4, still unaddressed. "`check-flags` exits 1 with `CONFLICTING_TIER_FLAGS` or `INVALID_TIER` only" contradicts the usage banner at `lib/cli/implement.mjs:1249-1250`, which also lists `INVALID_TEST_DEPTH`, `INVALID_SPEC_PATH`, `RUN_BASE_UNAVAILABLE` and `RUN_BASE_READ_FAILED`. It now also contradicts revision 2's own BEH-8 `INVALID_SPEC_PATH` bullet, so a test author cannot satisfy both. Scope the sentence to the policy/tier-validation exits, and drop `LITE_NOT_ALLOWED_FOR_HIGH` from the banner lines at `implement.mjs:94, 1273, 1281`.
- **RI-2** (warning, location Output Contract): this is prior RI-2, still unaddressed. `lib/implement/batching.mjs:66` and `:215` emit `"lite-assumed"` from `assumedKeys`, and `resolveBatches({ …, liteAssumed })` is called at `implement.mjs:682`. Add a `lib/implement/batching.mjs` row.
- **RI-3** (warning, location Output Contract `docs/` row): this is prior RI-3, still unaddressed. `docs/getting-started.md:157` still describes the retired `risk-level` leg. Add it to the row.
- **RI-4** (suggestion, location BEH-8 "Unresolvable spec" bullet): "has no effect on `batches`" is broader than what the code does. A plan with no `Spec:` header, or with an unreadable one, still emits a carry-forward-skipped advisory and drops prior-run state (`implement.mjs:618-635`). Say "has no effect on `batches`' lite authorization".

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

Producer traces:
- The project-wide `policies.medium.implement_mode` read is in `rigor-mode.mjs` and `review-depth.mjs`.
- The retired `risk-level` leg and the `high-risk` denial leave nothing dangling.
- `liteGrantedAtRunBase()` no longer needs a spec, and the criterion for `batches` without a resolvable spec covers that case.
- `lite_denied: high-risk` is retired, and its skill consumers are in the Output Contract.
- `check-flags` still outputs `lite_source: policy`.

Prior RI-1 is correctly restated.

- **WR-1** (warning, location Output Contract `provisional-inputs.mjs` row, re-raised): the removal of `riskLevelFromSpecText` / `readSpecRiskLevel` / `readNamedSpecRiskLevel` is conditional ("if nothing else imports them") with no decision and no check. Two modules import them today:
  - `lib/cli/implement.mjs:133-134`, with calls at lines 702, 746 and 967.
  - `tests/evals/implement-rigor-ladder/replay-distribution.mjs:36,295`, which the spec never names as a file to change.

  Replace the conditional with an explicit remove-or-keep decision, name `replay-distribution.mjs` as a changing consumer, and add a criterion that no module imports a removed symbol.
- **WR-2** (warning, re-raised): the "One policy row" criterion covers only `resolve-depth` and `check-flags`. Nothing asserts that `batches` and `task-begin` agree with them from one policy file. Extend the criterion, or `provisional-inputs-parity.test.mjs`, to assert that all four verbs agree.
- **WR-3** (warning, location BEH-8): the `assumedKeys` set (`batching.mjs:101`) and the `lite-assumed` solo reason (`:66`, `:215`) are retired, but `batching.mjs` and the batching tests that assert `lite-assumed` are not in the Output Contract. Add a row, and a test that no code path emits `lite-assumed`.
- **WR-4** (suggestion): the skill tables and docs that read `lite_denied` are covered only generically by the table rows. Naming them is optional.
- **WR-5** (suggestion): these residual items overlap with CON-1/2 and RI-3:
  - `docs/getting-started.md:157`;
  - the unregistered supersessions;
  - the `risk-policies.yaml` header edit, which should be specified as a text-level edit.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

Path containment, subprocess interpolation and input trust are all consistent:
- The amendment adds no new path resolution.
- Explicit `--spec` keeps its `INVALID_SPEC_PATH` validation.
- Policy values are still validated against `RIGOR_MODES`.

This resolves prior RI-1 from the boundary side.

- **BD-1** (warning, checklist 4, location BEH-2 / BEH-16, prior finding still open): only `policies.medium.implement_mode` is read now, and `high.implement_mode` is ignored with no signal. An operator who set `high: full` or `high: quick` to keep high-risk specs out of inline `lite` silently loses that guard on upgrade. Either have `check-flags` emit a non-fatal advisory when `high`/`low` `implement_mode` differs from `medium`, with an acceptance criterion, or state explicitly that silent loss is the accepted trade-off.
- **BD-2** (warning, checklist 4, location BEH-4 / BEH-5, prior finding partly addressed): the compensating control, that route puts `risk_level: high` tasks at `assisted-agent` or higher, depends on LLM-scored routing and on `.routing.json`. A stale or hand-edited sidecar that routes a high-spec task `auto-agent` now runs `lite` with no reviewer and no deterministic backstop. Either record the residual risk as accepted, or keep a cheap backstop, for example recording the spec's `risk_level` in `review_depth_resolved` for `/adev:validate` to flag. Also confirm that the post-RED checkpoint is keyed on `selected_agent`.
- **BD-3** (suggestion, checklist 5 and 6, location Output Contract): specify that the `.context-index/governance/risk-policies.yaml` and template header edits are text-level edits of the comment lines only, never a parse-and-reserialize (see `governance-splice.mjs`). Add a test that values and non-header lines stay byte-identical, and apply the same constraint when `results/distribution.json` is regenerated.

---

## Summary

**Total findings:** 18 (0 blockers, 12 warnings, 6 suggestions)
**Action required:** none before planning. The prior blocker (`referent-integrity:misdescribed-error-path:3cf86f80`) is resolved. Proceed to `/adev:plan --spec .context-index/specs/features/implementation/implement-rigor-ladder-rev-10-unwire-risk-level.spec.md`. The warnings carry forward into the plan's Review Notes. Most are small Output Contract additions:
- `batching.mjs`, `replay-distribution.mjs` and `docs/getting-started.md` rows;
- supersession rows for `graduated-rigor-tiers-rev-4` and `batched-task-dispatch-rev-2`, and an explicit ADR 0020 note;
- scoping the BEH-16 exit-set sentence;
- four-verb parity coverage;
- a decision on the `high.implement_mode` migration signal and on the routing-only backstop.
