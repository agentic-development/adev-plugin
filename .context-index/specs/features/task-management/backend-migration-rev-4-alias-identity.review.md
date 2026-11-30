---
spec: .context-index/specs/features/task-management/backend-migration-rev-4-alias-identity.spec.md
verdict: PASS_WITH_NOTES
rigor-tier: full
last-reviewed-revision: 2
file-sha: 920b734143a11b270a162a058162f6752af97b87049eaab72b22c38c7bd807fe
reviewed: 2026-11-30
---

# Architecture Review: backend-migration-rev-4-alias-identity

> **Date:** 2026-11-30
> **Spec:** .context-index/specs/features/task-management/backend-migration-rev-4-alias-identity.spec.md
> **Charter:** .context-index/specs/features/task-management/charter.md
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (risk policy: `risk_level: high` → `review_mode: full`)
> **Round:** re-review of revision 2 (prior round: revision 1, BLOCK). Diff scope: `diff-scoped` (changed anchors: title, `behavioral-delta`, `decisions-of-record`, `acceptance-criteria`). Reviewed together with `issue-identity.spec.md` and `backend-adapters-rev-4-native-identity.spec.md`, which land in lockstep.
> **Prior-round blockers:** CON-1 (json ↔ beads already-migrated detection), RI-1 (`legacy_id` list superseding GitHub BEH-29 and rev-3 BEH-11's format sentence) and WR-1 (json → beads reference dropped; settled by DEC-1) are all resolved. No reviewer re-raised any of them.
> **Dispatch note:** each prompt was assembled by `adev governance dispatch --tier full --module task-management` (98–297 KB, because packs are inlined; 4 module heuristics included) and was too large to pass inline, so it was written unchanged to a scratchpad file and the reviewer was told to read the whole file and follow it exactly. The termination reviewer was not triggered (score 0).
> **Model note:** every reviewer was dispatched with its plan entry's alias (`sonnet`, `opus`) and reported the matching 5.5 id. No `MODEL_*` advisory was raised.
> **Verdict note:** the Consistency Analyzer labeled its own verdict FAIL while reporting "warnings only, no blockers". A reviewer verdict of FAIL requires a blocker-severity finding, so it is recorded as PASS_WITH_NOTES.
> **Warnings (registry):** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (not used by these dispatches).
> **Reviewer caveat:** the Consistency Analyzer reported that `issue-identity.spec.md`, the adapters rev-4 amendment and ADR-0014 were omitted from its pack; it read the two specs from disk and did not verify ADR-0014.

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

Now agrees with the identity spec and the adapters amendment. The `external_ref` carry-through follows DEC-1 and identity BEH-2; the `legacy_id` list cites BEH-12 and names what it supersedes; alias-membership detection is defined on all four paths. Prior CON-1 and RI-1 resolved. 0 blockers, 3 warnings, 3 suggestions.

- **CON-1** (warning, contract; re-raises prior CON-2/RI-4) — the foreign-element check reads "neither a source ID nor an alias of an in-scope source item", but rev-3 BEH-11 defines the source ID set as every item and epic "in every status", independent of `--include-closed`. A target item migrated earlier with `--include-closed` becomes foreign on a rerun without it. Recommendation: "source ID or alias of any source item, in every status".
- **CON-2** (warning, contract; re-raises prior CON-5/RI-3) — "All failures in one result … before any write" is not reconciled with rev-3 BEH-5's ordered stop-at-first chain, nor with the base dry run's exit 0. Recommendation: name the per-item checks that collect, their position in the BEH-5 order, where the combined result prints, and mark dry-run exit 1 as intended.
- **CON-3** (warning, contract; re-raises prior CON-3/RI-2/WR-4) — `skipped_existing` appears in no report shape; rev-3 BEH-3 ("already present") and BEH-4's `resuming: N of M` may not hold for never-created items; "reported as unreplayed" names no key (the base has `dependencies_to_replay`/`dependencies_replayed`). Recommendation: add the field to both shapes, exclude these items from the BEH-3/BEH-4 counts, and name the unreplayed-dependency channel.
- **CON-4** (suggestion, domain-model) — say whether `epicId`/`parent_id` pointing at a `skipped_existing` item map to the existing target ID or are dropped with a warning.
- **CON-5** (suggestion, naming) — `charter-revision: 6` is stale (rev-3 sibling carries 10; charter is at 35).
- **CON-6** (suggestion, pattern) — state that an `external_ref` copied into a GitHub body goes through `lib/issues/github/untrusted-text.mjs` fencing.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

Verified: identity BEH-4/5/8/9/10/12/13 and its Error Cases; `isLegacySourceId` (`lib/issues/id-utils.mjs:213`), anchored `LEGACY_RE` (`:33`), `echoValue` (`lib/issues/github/migrate.mjs:48`), `GITHUB_AMBIGUOUS_LEGACY_ID`, `MIGRATE_TARGET_FOREIGN_LEGACY_ID`, today's `br create --external-ref` with the source ID (`beads-adapter.mjs:694`), base Behavior 11 and Postcondition 2, the beads → json title/`spec_ref` match (`lib/cli/issues-migrate.mjs:237-258`), the `skipped`/`already_migrated`/`would_create` report fields, rev-3 BEH-4/BEH-11, GitHub BEH-29/BEH-30, and `--include-closed`. Prior RI-1 resolved. 0 blockers, 5 warnings, 1 suggestion.

- **RI-1** (warning) — "the predicate `legacy_id(value)` in `lib/issues/github/decode.mjs` … instead of `parseId` over the whole value": `decode.mjs:105` already reads `legacy_id: isLegacySourceId` (PR #454). Recommendation: "instead of `isLegacySourceId` over the whole value".
- **RI-2** (warning; re-raises prior RI-2) — "dependencies to it are reported as unreplayed with both IDs named" names no report key or channel; existing ones are `dependencies_to_replay`/`dependencies_replayed`, `github.parent_links_to_replay`, and a stderr `warning: dependency edge … skipped`. Recommendation: name the field or stderr line and its shape.
- **RI-3** (warning; re-raises prior RI-3) — "collect every failure" does not name rev-3 BEH-5, whose steps 1–8 each stop the run with a single stderr code. Recommendation: state that BEH-5 is overridden for the per-item checks only, and give the combined output channel.
- **RI-4** (warning; re-raises prior RI-4) — "in-scope" narrows rev-3 BEH-11's every-status source ID set. Recommendation: "any source item, in every status".
- **RI-5** (warning) — "it replaces Postcondition 2: no `.beads-map.json` entry is written or read", but base Postcondition 3, Behaviors 8 and 9, Steps 4 and 6 and the Idempotency json → beads bullet still read or write the map or the title match. Recommendation: list them as superseded too.
- **RI-6** (suggestion; re-raises prior RI-5) — set `charter-revision` to 35.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

Prior blocker WR-1 (json → beads reference dropped) resolved by DEC-1 and the new second criterion. 0 blockers, 4 warnings, 3 suggestions.

- **WR-1** (warning) — `skipped_existing` and the unreplayed-dependency report have no named output slot in the dry-run/live-run shapes; the `owner/repo#n` / `repo#n` resolver is unnamed; no criterion covers link handling to a skipped item; rev-3 BEH-3/BEH-4 counts not stated to account for skipped items. Recommendation: name the key, the resolver, the counting rule, and add a criterion.
- **WR-2** (warning) — collected pre-write failures: channel unstated, position in rev-3 BEH-5 unstated, dry-run exit 1 change not called out, and no real-run "writes nothing" criterion.
- **WR-3** (warning) — no criterion triggers `AMBIGUOUS_ALIAS` on a json or beads target (criterion 7 covers only the github code).
- **WR-4** (warning) — link rewriting through the source-to-target map has no criterion (rewritten `parent_id`/`epicId`/dependency, alias-named link, resumed run), and the map rebuild on a resumed run is unstated.
- **WR-5** (suggestion) — state the carried-`external_ref` chain in one place; add a beads → json criterion.
- **WR-6** (suggestion) — note that the decoder change owned by identity Integration Point 3 is a prerequisite.
- **WR-7** (suggestion) — `INVALID_ALIAS` and the written aliases are fully wired. No issue.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

Prior BD-1 resolved: every alias is checked with `isLegacySourceId` before any write and a failing value refuses the item with `INVALID_ALIAS`, never trimmed or escaped. 0 blockers, 3 warnings, 1 suggestion.

- **BD-1** (warning; re-raises prior BD-4, raised from suggestion) — `external_ref` passed to `br create --external-ref` is unvalidated and not stated as a discrete argv element; a value starting with `-` could be parsed as a flag. Recommendation: argv-array execution (`assertArgvCommand`), the `--external-ref=<value>` form or `--`, or refuse such a reference as a collected failure.
- **BD-2** (warning; re-raises prior BD-2) — `external_ref` copied into a GitHub issue body without `untrusted-text.mjs` fencing, inert rendering, or the github-backend host check. Recommendation: fence it, render it as inert text, apply the same URL normalisation and host check as `skipped_existing` detection.
- **BD-3** (warning; re-raises prior BD-3) — an item is skipped when its `external_ref` "resolves to" a target issue, without verifying existence; a forged or stale reference silently drops the item before the source board is retired. Recommendation: verify on the target read; treat an unresolvable reference as a collected failure or copy the item; list `skipped_existing` source IDs in the confirmation write set and sentinel.
- **BD-4** (suggestion; prior BD-5) — cap the alias count per item and the number of reported failures.

---

## Summary

**Total findings:** 23 (0 blockers, 15 warnings, 8 suggestions)
**Action required:** none before planning. Proceed to `/adev:plan`; the warnings carry forward into the plan's Review Notes. The recurring themes are the report shape for `skipped_existing` and unreplayed dependencies (CON-3, RI-2, WR-1), how collected pre-write failures fit rev-3 BEH-5 (CON-2, RI-3, WR-2), the every-status source ID set (CON-1, RI-4), the remaining base `.beads-map.json` references (RI-5), and `external_ref` handling at the `br` argv and GitHub body boundaries (BD-1, BD-2, CON-6).
