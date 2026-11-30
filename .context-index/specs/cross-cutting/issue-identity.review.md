---
spec: .context-index/specs/cross-cutting/issue-identity.spec.md
verdict: PASS_WITH_NOTES
rigor-tier: full
last-reviewed-revision: 3
file-sha: 9201f57203c5370164ef097cfeaf1fd46ff6421eeb0e276a8636c2c560f4bef7
reviewed: 2026-11-30
---

# Architecture Review: issue-identity

> **Date:** 2026-11-30
> **Spec:** .context-index/specs/cross-cutting/issue-identity.spec.md
> **Charter:** (none — cross-cutting; affects task-management, session-awareness, autonomous-bugfix-loop)
> **Verdict:** PASS_WITH_NOTES
> **Rigor tier:** full (risk policy: `risk_level: high` → `review_mode: full`)
> **Round:** re-review of revision 3 (prior round: revision 2, BLOCK). Diff scope: `diff-scoped` (changed anchors: title, `problem-and-motivation`, `behavioral-contract`, `preconditions`, `behaviors`, `postconditions`, `module-impact-map`, `integration-points`, `actionable-task-map`, `acceptance-criteria`). The two lockstep amendments (`backend-adapters-rev-4-native-identity`, `backend-migration-rev-4-alias-identity`) passed at revision 2 and were not re-reviewed.
> **Post-review edit (2026-11-30, re-stamped, not re-reviewed):** the operator lowered `risk_level` from `high` to `medium` after this review, so tasks routed below the risk floor can run without a checkpoint and the spec falls under the `medium` implement defaults. The reviewers saw `high`; nothing else in the spec changed. The migration amendment stays `high`.
> **Prior-round blocker:** `referent-integrity:predicate-behaves-differently:a942622c` (RI-1) is resolved. BEH-11 and the Precondition now name `isIssueId` in `lib/issues/identity.mjs`, true when `parseId` returns a github result or `isLegacySourceId` passes; `isLegacySourceId` stays the alias predicate in BEH-8, BEH-12 and BEH-13. The Referent Integrity Reviewer checked every value in the new criterion against `lib/issues/id-utils.mjs:156-160,213-214,221-222`.
> **Dispatch note:** each prompt was assembled by `adev governance dispatch --tier full --module task-management` (64–311 KB, because packs are inlined; 4 module heuristics included) and was too large to pass inline, so it was written unchanged to a scratchpad file and the reviewer was told to read the whole file and follow it exactly. The termination reviewer was triggered by keyword (score 1) and found no loop construct.
> **Model note:** every reviewer was dispatched with its plan entry's alias (`sonnet`, `opus`, `haiku`) and reported the matching 5.5 id. No `MODEL_*` advisory was raised.
> **Warnings (registry):** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (not used by these dispatches).
> **Reviewer caveats:** the Wiring Reviewer read the head and tail of its prompt (spec, prior review, heuristics) and grepped the repo, but did not read the middle of the context pack line by line. The Consistency Analyzer's pack omitted 56 files including all ADRs, so ADR compliance is unverified; no finding rests on an omitted file.

## Reviewers Dispatched

| ID | Name | Mode | Profile | Prompt/Skill |
|----|------|------|---------|--------------|
| consistency-analyzer | Consistency Analyzer | subagent | reviewer-capable | plugin:review-specs/consistency-analyzer-prompt.md |
| referent-integrity | Referent Integrity Reviewer | subagent | reviewer-reasoning | plugin:review-specs/referent-integrity-prompt.md |
| wiring-reviewer | Wiring Reviewer | subagent | reviewer-capable | plugin:review-specs/wiring-reviewer-prompt.md |
| boundary-reviewer | Boundary Reviewer | subagent | reviewer-capable | plugin:review-specs/boundary-reviewer-prompt.md |
| termination-reviewer | Termination Reviewer | subagent | reviewer-fast | plugin:review-specs/termination-reviewer-prompt.md |

## Disabled Reviewers

| ID | Reason |
|----|--------|
| structural-architect | Disabled as part of the reviewer-domain-fit initiative. OWASP/structural scope was retargeted to referent-integrity/wiring-reviewer/consistency-analyzer/boundary-reviewer for the default (Node CLI/plugin) project shape. Prompt retained on disk; still resolvable for any project whose materialized review.yaml already names it. |
| security-reviewer | Disabled as part of the reviewer-domain-fit initiative. OWASP-scoped review relocated to the web-service domain extension (opt-in via adev extension install web-service) where it fits the artifact class. Prompt retained on disk. |

## Consistency Analyzer (consistency-analyzer)

**Verdict:** PASS_WITH_NOTES

Prior CON-1, CON-5, CON-6 and blockers RI-1, RI-2, BD-1 stay resolved. Prior CON-3 (json `tasks.json` schema authority) is withdrawn: `.context-index/specs/features/agent-reliable-state-artifacts/charter.md:17` says storage format and on-disk schema for `tasks.json` are owned by task-management, so adding `aliases` is inside this module's boundary. 0 blockers, 4 warnings, 3 suggestions.

- **CON-1** (warning, domain-model; re-raises prior CON-1) — BEH-13 promotes a whole-value `external_ref` of shape `issue-…`, `epic-…`, `bd-…` to an alias, while BEH-4 says `external_ref` never becomes an `id`, alias or link target. `bd-` is br's default prefix (`LEGACY_RE`, `lib/issues/id-utils.mjs:33`), so a reference such as `bd-3n6g` that is a native br id becomes an alias. Recommendation: carve out `bd-…` values that equal a br id on the board; state that `LEGACY_RE` must be exported or wrapped (it is module-private).
- **CON-2** (warning, contract; re-raises prior CON-2) — BEH-5 and the adapters amendment report beads dependencies by br id, but the base "Known non-parity" row "Dependency edges on `list()` | Always `[]`" (`backend-adapters.spec.md:105`) is not replaced. Recommendation: replace or narrow the row, e.g. "reported by br id when read via per-item `br dep list`".
- **CON-3** (warning, module-boundary; re-raises prior CON-4) — BEH-3 has every backend echo through `echoValue` from `lib/issues/github/migrate.mjs:48`, so json, beads and the new `identity.mjs` would import a github migration module. Recommendation: move `echoValue` to `identity.mjs` or `id-utils.mjs` and add it to the Task Map, or state the import is intentional.
- **CON-4** (warning, contract) — BEH-3 and the echo criterion say `echoValue` caps at 80 characters; `migrate.mjs:50` slices 80 input characters, appends `…`, then escapes control characters, so output can exceed 80. Recommendation: reword to "truncated to 80 input characters, with `…`, before escaping" and fix the criterion's bound.
- **CON-5** (suggestion, terminology) — "the ID predicate" still appears unqualified in Error Cases, Integration Point 3 and the amendments, now that the spec has two predicates. Recommendation: say "alias predicate (`isLegacySourceId`)" wherever that is meant.
- **CON-6** (suggestion, domain-model) — BEH-8 says "from any backend to any other", but github is not a supported migration source (`lib/cli/issues-migrate.mjs:1041-1043`, `MIGRATE_GITHUB_UNAVAILABLE`). Recommendation: narrow to the supported pairs and note a future github source needs a rule for `gh-` source IDs.
- **CON-7** (suggestion, naming) — `INVALID_ALIAS` and `AMBIGUOUS_ALIAS` are unprefixed while github-specific codes carry `GITHUB_`. Recommendation: one line saying they are cross-backend, so the retained `GITHUB_AMBIGUOUS_LEGACY_ID` is not read as drift.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** PASS_WITH_NOTES

Prior RI-1 (`a942622c`) resolved: `parseId` returns `github: true` for `gh-<n>` and `gh-<owner>.<repo>.<n>` (`id-utils.mjs:156-160`, regexes :221-222) and `isLegacySourceId` rejects `gh-` and all-digit values (:213-214), so every value in the BEH-11 criterion behaves as claimed. Verified: `mintFlatId`, anchored `LEGACY_RE`, `echoValue` (`ECHO_LIMIT=80`, `CONTROL_CHARS`), `legacy_id: isLegacySourceId` in `decode.mjs:105`, `get()` returns `Issue|null`, `NOT_FOUND` in all three adapters, `GITHUB_INVALID_FIELD_VALUE`/`GITHUB_AMBIGUOUS_LEGACY_ID`, beads `agent_context.adev.parent_id`, `--external-ref`/`--parent` argv, the session-capture and retro `parseId` call sites, `SUPPORTED_BACKENDS`, the migrate usage, conformance runners (json and github only), and the cited sibling-spec behaviors. New symbols (`resolveIssueId`, `isIssueId`, `AMBIGUOUS_ALIAS`, `INVALID_ALIAS`, `PARENT_LINK_CONFLICT`, `agent_context.adev.aliases`) are declared new by the Task Map. 0 blockers, 3 warnings, 1 suggestion.

- **RI-1** (warning; re-raises prior RI-2) — json `external_ref` is described as "on the record, passed through" and `aliases: []` as present, but neither exists in `json-adapter.mjs`; `validateIssue` (`interface.mjs:457-490`) copies `legacy_id` (:484) but not these, and the `Issue` typedef has only `legacy_id` (:26). Recommendation: say both fields are new, add `lib/issues/interface.mjs` to the Module Impact Map, and state what happens to json `legacy_id`.
- **RI-2** (warning; re-raises prior RI-3) — `echoValue` "caps it at 80 characters"; `migrate.mjs:50-51` slices to 80 input characters, appends `…`, then expands control characters to 6-character `\uXXXX`, so the criterion as written is not met by the cited function. Recommendation: reword to "truncates to 80 input characters plus `…`, then escapes control characters".
- **RI-3** (warning; re-raises prior RI-4) — the Postcondition "every former ID it has had resolves to it" does not hold for json boards migrated earlier from beads, whose former IDs live only in `original_id:` notes markers (`issues-migrate.mjs:511-514`, read at :247-249) while BEH-14 gives them empty aliases. Recommendation: promote `original_id` markers to aliases in BEH-14, or narrow the postcondition.
- **RI-4** (suggestion; prior RI-5) — `LEGACY_RE` is a non-exported `const` (`id-utils.mjs:33`). Recommendation: say it must be exported, or name an exported wrapper.

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

Prior RI-1 resolved: BEH-11 defines `isIssueId` and the criteria include `gh-12` and `gh-owner.repo.3`. No no-caller or write-only-state blockers. Fully wired: json `external_ref` passthrough (BEH-2/BEH-4), github `Legacy ID` list (BEH-12), `INVALID_ALIAS`, `AMBIGUOUS_ALIAS`. 0 blockers, 4 warnings, 4 suggestions.

- **WR-1** (warning; BEH-3, Task Map "Shared resolver") — `resolveIssueId` consumers are still "any command"; no adapter methods or CLI verbs are named, no criterion sends an alias through every verb on json and beads, and "only lookup the adapters use" has no assertion. Recommendation: list the calling methods/verbs and add an alias-keyed conformance case for all three backends, or drop the "only lookup" claim.
- **WR-2** (warning; BEH-1, BEH-8, BEH-14, json impact row) — the json read/write path for `aliases` is unstated and there is no write–re-read–resolve round-trip case. Recommendation: state the path and add the case.
- **WR-3** (warning; BEH-9, BEH-10, Error Cases) — the channel for `skipped_existing` and collected BEH-10 failures (stdout, JSON field, exit code) is unnamed beyond "exit 1"; no criterion asserts a real run skips the item or writes nothing after failed pre-write checks. Recommendation: name the channel and add a real-run write-nothing assertion.
- **WR-4** (warning; Postconditions, Task Map "Conformance") — the new beads conformance runner's invocation under `npm test` and its behavior where `br` is absent (skip, fail, fake) are unstated, yet most criteria depend on beads. Recommendation: state both.
- **WR-5** (suggestion; BEH-11) — the "migration source checks" consumer of `isIssueId` has no criterion. Recommendation: name one or drop it from BEH-11.
- **WR-6** (suggestion; BEH-6) — the `PARENT_LINK_CONFLICT` warning channel is unnamed. Recommendation: name it.
- **WR-7** (suggestion; BEH-13) — the spec does not say BEH-13 is the only point where legacy beads values reach the resolver, and there is no `Legacy ID` join/split write-side round-trip case.
- **WR-8** (suggestion; BEH-5) — no criterion covers native br dependencies, and where edges are read (e.g. `br dep list`) is unstated.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

Prior BD-1 stays resolved. Checklist: path containment, input trust, privilege posture — no finding; `isIssueId` is consistent with the refuse-not-sanitize posture. 0 blockers, 3 warnings, 1 suggestion.

- **BD-2** (warning; re-raises prior BD-2; BEH-1, BEH-5, BEH-8, Task Map "Beads identity") — the spec never says br ids (now `id`), `gh-<n>` ids and link targets reach `br`/`gh` only as argv-array elements; leading-`-` rejection is stated only for aliases, so a hand-edited board id such as `--force` could reach `br update`/`close`/`dep` as a flag. Recommendation: a BEH stating every id, alias and link target reaching `br`/`gh` is an array element that has passed `isIssueId` first (refused, not trimmed), plus a conformance case with a br id and dependency target starting with `-`.
- **BD-3** (warning; re-raises prior BD-3; BEH-9) — a cross-repo `external_ref` is copied into a possibly public GitHub body with no scheme or shape allowlist; the `fde` board has a file-path reference. Recommendation: copy only a parsed `https` URL or `owner/repo#n` / `repo#n`, never a path or free text; route through `echoValue` or a refusal and list refused references in the report.
- **BD-4** (warning; re-raises prior BD-4; BEH-9, BEH-10, Task Map "End-to-end check", last criterion) — (a) BEH-9 skips without a read-only check that the target issue exists; (b) a failure mid-write after BEH-10's checks is unspecified; (c) the end-to-end scratch-project delete is unbounded. Recommendation: verify existence and keep skipped content in the report; state mid-write behavior (partial-write report, safe re-run via `Legacy ID` idempotency); bound deletion to the project id captured at creation in `adev-fixtures`.
- **BD-5** (suggestion; BEH-6) — `PARENT_LINK_CONFLICT` and other warnings carrying board-sourced ids are not stated to go through `echoValue`. Recommendation: route them as BEH-3 routes `NOT_FOUND`/`AMBIGUOUS_ALIAS`.

## Termination Reviewer (termination-reviewer)

**Verdict:** PASS

No retry, poll or refinement loop; the keyword trigger was a false positive. The three iterations (BEH-9 over source items, BEH-10 pre-write checks, BEH-12 `Legacy ID` split) are bounded by a finite source set. Optional: BEH-10 could say "over the source board's items" (prior TR-1 suggestion). No findings.

---

## Summary

**Total findings:** 21 (0 blockers, 14 warnings, 7 suggestions — counting each reviewer's findings separately; several overlap: CON-3/CON-4 with RI-2 on `echoValue`, CON-1 with RI-4 on `LEGACY_RE`).
**Action required:** none before planning. Prior blocker `a942622c` is resolved. Proceed to `/adev:plan --spec .context-index/specs/cross-cutting/issue-identity.spec.md`; the warnings carry forward into the plan's Review Notes and are each assigned to the task that touches their section. The most load-bearing for implementation are BD-2 (argv/leading-`-` ids to `br`/`gh`), RI-1/WR-2 (json `external_ref`/`aliases` are new in `interface.mjs`), RI-3 (`original_id` markers on existing json boards), and CON-1 (`bd-` promotion vs BEH-4).
