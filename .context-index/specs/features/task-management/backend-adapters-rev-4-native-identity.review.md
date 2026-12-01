---
spec: .context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.spec.md
verdict: PASS_WITH_NOTES
rigor-tier: full
last-reviewed-revision: 2
file-sha: 7fe96ec970220c07d212bd1f7078a261c2c8d0a3fa6fcbaa7fda0aa55899e6fa
reviewed: 2026-11-30
---

# Architecture Review: backend-adapters-rev-4-native-identity

> **Date:** 2026-11-30
> **Spec:** .context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.spec.md
> **Charter:** .context-index/specs/features/task-management/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (risk policy: `risk_level: high` → `review_mode: full`)
> **Round:** re-review of revision 2 (prior round: revision 1, BLOCK). Diff scope: `diff-scoped` (changed anchors: title, `amendment-rationale`, `behavioral-delta`, `acceptance-criteria`). Reviewed together with `issue-identity.spec.md` and `backend-migration-rev-4-alias-identity.spec.md`, which land in lockstep.
> **Post-review edit (2026-11-30, re-stamped, not re-reviewed):** the operator lowered `risk_level` from `high` to `medium` after this review, so tasks routed below the risk floor can run without a checkpoint and the spec falls under the `medium` implement defaults. The reviewers saw `high`; nothing else in the spec changed. The migration amendment stays `high`.
> **Prior-round blockers:** resolved. Base Behavior 8 (`--external-ref adevId` on create) and Behavior 26 (sidecar replay onto `external_ref`) are now replaced, and identity Integration Point 1 lists both. No reviewer re-raised either.
> **Dispatch note:** each prompt was assembled by `adev governance dispatch --tier full --module task-management` (98–295 KB, because packs are inlined; 4 module heuristics included) and was too large to pass inline, so it was written unchanged to a scratchpad file and the reviewer was told to read the whole file and follow it exactly. The termination reviewer was not triggered (score 0).
> **Model note:** every reviewer was dispatched with its plan entry's alias (`sonnet`, `opus`) and reported the matching 5.5 id. No `MODEL_*` advisory was raised.
> **Warnings (registry):** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (not used by these dispatches).

## Reviewers Dispatched

| ID | Name | Mode | Profile | Prompt/Skill |
|----|------|------|---------|--------------|
| consistency-analyzer | Consistency Analyzer | subagent | reviewer-capable | plugin:review-specs/consistency-analyzer-prompt.md |
| referent-integrity | Referent Integrity Reviewer | subagent | reviewer-reasoning | plugin:review-specs/referent-integrity-prompt.md |
| wiring-reviewer | Wiring Reviewer | subagent | reviewer-capable | plugin:review-specs/wiring-reviewer-prompt.md |
| boundary-reviewer | Boundary Reviewer | subagent | reviewer-capable | plugin:review-specs/boundary-reviewer-prompt.md |

## Disabled Reviewers

| ID | Reason |
|----|--------|
| structural-architect | Disabled as part of the reviewer-domain-fit initiative. OWASP/structural scope was retargeted to referent-integrity/wiring-reviewer/consistency-analyzer/boundary-reviewer for the default (Node CLI/plugin) project shape. Prompt retained on disk; still resolvable for any project whose materialized review.yaml already names it. |
| security-reviewer | Disabled as part of the reviewer-domain-fit initiative. OWASP-scoped review relocated to the web-service domain extension (opt-in via adev extension install web-service) where it fits the artifact class. Prompt retained on disk. |

## Consistency Analyzer (consistency-analyzer)

**Verdict:** PASS_WITH_NOTES

Prior CON-1, RI-1 and RI-2 resolved; Behavior 13b and the Alias validation text agree with identity BEH-2, BEH-8 and BEH-13. 0 blockers, 4 warnings, 2 suggestions.

- **CON-1** (warning, contract; prior CON-4) — replaced Behavior 11 reports `external_ref` "unchanged", but identity BEH-13 and this amendment's criterion 5 report it empty when it held an adev-shaped ID. Recommendation: "`external_ref` as a reference, empty when BEH-13 promoted it to an alias".
- **CON-2** (warning, contract; prior CON-3/RI-4) — the replaced Behavior 20 key list omits `parent_id` and `affected_modules`, though `CONTEXT_FIELDS` stores both and identity BEH-6 assumes `agent_context.adev.parent_id` is still written. Recommendation: say whether `parent_id` is still written as a fallback or only read as legacy; list `affected_modules`.
- **CON-3** (warning, contract; prior CON-5/RI-3) — the base "ID minting" row, the Task Map "ID mapping" row ("Resolve adev ids from br `external_ref`") and the "Tiered child ids" row ("`create()` mints flat `issue-N`") contradict replaced Behaviors 21 and 25. Recommendation: replace or retire them in this amendment.
- **CON-4** (warning, domain-model; class external; remedy_ref `.context-index/specs/features/task-management/charter.md`; prior CON-6) — the charter Domain Model still says a migrated WorkItem has exactly one old ID in the MigrationIdMap (line 127), resolves old IDs via the MigrationIdMap (line 232), describes `walkTree` as an ID-prefix match, and gives WorkItem no `aliases` or `external_ref`. Recommendation: update the charter; state how beads `walkTree` finds children.
- **CON-5** (suggestion, naming) — criterion 5 omits `bd-…`; add it or cite `LEGACY_RE`.
- **CON-6** (suggestion, terminology) — write `br create --parent`, here and in the identity spec.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

Verified: base spec revision 3 and `target-revision: 4`; base Behaviors 8/11/13b/19/20/21/25/26 and the criterion at l.170; `isLegacySourceId` and its regex; anchored `LEGACY_RE`; exported `echoValue`; beads `NOT_FOUND`, `get()` → null, `adevIdByBrId`, `ADEV_CONTEXT_KEY`, `.migrated-<stamp>`, `_readLegacyEpics`, `parent-child` dependency type; the identity spec's planned `resolveIssueId`, `AMBIGUOUS_ALIAS`, `INVALID_ALIAS`, `PARENT_LINK_CONFLICT`; br 0.7.6 `create`/`list` flags; PR #454 merged. Prior RI-1 and RI-2 resolved. 0 blockers, 5 warnings, 1 suggestion.

- **RI-1** (warning; prior RI-4) — Behavior 20's "complete mapping" omits `affected_modules` and `parent_id` (`CONTEXT_FIELDS`, `beads-adapter.mjs:79-99`) and `pre_claim_status` (written by `claim()`, :826-827). Recommendation: add them or drop "complete".
- **RI-2** (warning; prior RI-3) — "Tiered child ids row (constraints table)": the base has no constraints section; the row is under "Known non-parity (beads)" (l.99). Rows l.104 ("ID minting") and l.106 ("mints flat `issue-N`") and Task Map l.155 contradict replaced Behaviors 8 and 25. Recommendation: name the table correctly, replace l.106 as a substantive change, retire the "ID minting" and "ID mapping" rows.
- **RI-3** (warning; prior RI-5) — criterion 5 lists `issue-…`, `epic-…`, `issue-N` but `LEGACY_RE` and identity BEH-13 also cover `bd-…`.
- **RI-4** (warning) — "json adapter: … pass `external_ref` through": json records have no `external_ref` today; `validateIssue` (`interface.mjs:469-490`) drops it and the `Issue` typedef lacks it. Recommendation: say json records gain an `external_ref` field (default empty), preserved by `validateIssue` and the typedef.
- **RI-5** (warning) — Behavior 19 "`external_ref` starts with `epic-`" widens the code's anchored `/^epic-[a-z0-9]+$/i` (`_isLegacyEpic`, :494) and conflicts with BEH-13 (`epic-x see notes` would be an epic). Recommendation: "whose whole `external_ref` matches `epic-…` (`LEGACY_RE`)".
- **RI-6** (suggestion; prior RI-6) — write `br create --parent` in criterion 10.

Note: no beads conformance runner exists yet (`tests/issues/conformance/` holds only json and github runners), so "passes the shared conformance suite" depends on the runner the identity Task Map adds.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

No producer lacks a caller and no write-only state. Prior WR-1, WR-5 and WR-6 resolved; prior WR-2, WR-3 and WR-4 only partly closed. 0 blockers, 4 warnings, 2 suggestions.

- **WR-1** (warning) — Behavior 25 names neither the create-input field that carries a source ID/aliases and the user reference nor the migrate verb as caller; the criteria never assert create-then-resolve-by-alias, and the json side has only an "aliases default []" criterion. Recommendation: name the parameters and the caller; add a create→resolve-by-alias criterion on beads and json.
- **WR-2** (warning) — `PARENT_LINK_CONFLICT`: the emit channel (stderr, result field, sink), its reader and the read paths (`list`, `get`) are unspecified; criterion 10 asserts only that the code is produced.
- **WR-3** (warning) — "blocks" edges by br id: the read path (`get()`, `close()` guard) and consumer are unnamed; the base `list()` returns `dependencies: []`; criterion 11 names no read path and has no alias-resolved link case.
- **WR-4** (warning) — the Behavior 19 legacy case (an `epic-` `external_ref` on a non-epic type) has no criterion; criterion 9 covers only a native epic.
- **WR-5** (suggestion) — add a sentence naming the consumers of the br `--external-ref` passthrough (`list()`/`get()` and the migration skip-existing check).
- **WR-6** (suggestion) — cross-reference that `INVALID_ALIAS` failures are collected with the other pre-write checks (identity BEH-10).

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

Behavior 8 keeps the `execFileSync` argv-array rule; write-time alias validation is correct. Prior BD-2 partly resolved; prior BD-1 and BD-3 still stand. 0 blockers, 5 warnings, 1 suggestion.

- **BD-1** (warning; prior BD-1) — br-reported ids become argv tokens for `br update`, `br dep` and `br create --parent` without validation; argv arrays stop shell injection but not flag parsing of an id such as `-x`. Recommendation: check br ids with the `assertSafeArgvToken` grammar before use and refuse, or pass them as `--flag=value` or after `--`.
- **BD-2** (warning; new in revision 2) — a user reference is carried unchanged into `br create --external-ref <value>` with no validation; a leading `-` can be read as a flag. Recommendation: use `--external-ref=<value>` or refuse a leading `-` and control characters with a named error; state why this field is exempt from `isLegacySourceId`.
- **BD-3** (warning) — `agent_context.adev.aliases` is user-writable and validated only at write time; the read path's handling of a non-array, non-string, whitespace, leading-`-` or `gh-` element is unstated. Recommendation: apply the predicate per element on read, refusing with `INVALID_ALIAS` or excluding by a stated rule.
- **BD-4** (suggestion; prior BD-3) — state that alias writes use the additive `mergeContext()` path and never `--force`.
- **BD-5** (warning) — Behavior 26: when one sidecar entry is refused with `INVALID_ALIAS`, it is unstated whether the fold continues and whether `.beads-map.json` is still renamed, which would drop the only record of the refused ID. Recommendation: rename only when every entry was replayed or skipped; otherwise report and leave the file.
- **BD-6** (warning) — Behavior 19's bare `epic-` prefix match on a user-controlled field lets a reference such as `epic-roadmap.md` hide an issue from `list()`. Recommendation: use the anchored `LEGACY_RE` plus `isLegacySourceId`, as BEH-13 does (overlaps RI-5).

---

## Summary

**Total findings:** 24 (0 blockers, 18 warnings, 6 suggestions)
**Action required:** none before planning. Proceed to `/adev:plan`; the warnings carry forward into the plan's Review Notes. Recurring themes: the base non-parity and Task Map rows still describing adev IDs in `external_ref` (CON-3, RI-2), Behavior 20's incomplete key list (CON-2, RI-1), the `epic-` prefix rule in Behavior 19 (RI-5, BD-6, WR-4), json `external_ref` being a new field (RI-4), and argv-token safety for br ids and references (BD-1, BD-2). CON-4 is `external`: the task-management charter's Domain Model needs updating.
