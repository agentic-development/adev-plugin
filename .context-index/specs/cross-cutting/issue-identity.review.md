---
spec: .context-index/specs/cross-cutting/issue-identity.spec.md
verdict: BLOCK
rigor-tier: full
last-reviewed-revision: 2
file-sha: b122689b47b9563c43d5806517e6bc5ed050491b919fd4fb8e8fe35473cfd672
reviewed: 2026-11-30
---

# Architecture Review: issue-identity

> **Date:** 2026-11-30
> **Spec:** .context-index/specs/cross-cutting/issue-identity.spec.md
> **Charter:** (none — cross-cutting; affects task-management, session-awareness, autonomous-bugfix-loop)
> **Verdict:** BLOCK
> **Rigor tier:** full (risk policy: `risk_level: high` → `review_mode: full`)
> **Round:** re-review of revision 2 (prior round: revision 1, BLOCK). Diff scope: `diff-scoped` (changed anchors: title, `problem-and-motivation`, `behavioral-contract`, `behaviors`, `postconditions`, `error-cases`, `integration-points`, `acceptance-criteria`). Reviewed together with its two lockstep amendments, `backend-adapters-rev-4-native-identity` and `backend-migration-rev-4-alias-identity`.
> **Prior-round blockers:** all three resolved. RI-1 (nonexistent bugfix-loop `parseId` call site) — the loop is out of BEH-11. RI-2 (github BEH-34 / `GITHUB_AMBIGUOUS_LEGACY_ID` unnamed) — Integration Point 3 names them. BD-1 (no write-time alias validation, unsanitised echoes) — BEH-8 requires `isLegacySourceId` on every alias before any write with `INVALID_ALIAS`, and BEH-3 routes echoes through `echoValue`.
> **New blocker:** RI-1 below. Verified by the orchestrator against `lib/issues/id-utils.mjs:212-214` and `lib/session-capture.mjs:267,328-333`.
> **Dispatch note:** each prompt was assembled by `adev governance dispatch --tier full --module task-management` (61–308 KB, because packs are inlined; 4 module heuristics included) and was too large to pass inline, so it was written unchanged to a scratchpad file and the reviewer was told to read the whole file and follow it exactly. The termination reviewer was triggered by keyword (score 1) and found no loop construct.
> **Model note:** every reviewer was dispatched with its plan entry's alias (`sonnet`, `opus`, `haiku`). Each reported the matching 5.5 id except the Wiring Reviewer, which ended its report without a `Model:` line. No `MODEL_*` advisory was raised.
> **Warnings (registry):** BROADEN_TOOL ×2 and BROADEN_NETWORK for profile `browser-review` (not used by these dispatches).
> **Reviewer caveat:** the Wiring Reviewer read only the target spec and the prior review and did not open the code to confirm cited call sites.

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

Revision 2 resolved prior RI-1, RI-2, BD-1, CON-1, CON-5 and CON-6. Four prior items remain open and one is new. Grep and Glob were available, so code claims were checked directly. 0 blockers, 4 warnings, 1 suggestion.

- **CON-1** (warning, domain-model; re-raises prior CON-4) — BEH-13 promotes a whole-value `external_ref` of shape `issue-…`, `epic-…`, `bd-…` to an alias. `bd-` is br's default prefix (`LEGACY_RE`, `lib/issues/id-utils.mjs:33`), so a native br id such as `bd-3n6g` pasted as a reference becomes an alias, contradicting BEH-4. `LEGACY_RE` is module-private and no task exports it. Recommendation: alias a `bd-…` reference only when it differs from the item's own br id; say `LEGACY_RE` must be exported or name the exported predicate.
- **CON-2** (warning, contract; re-raises prior CON-2) — BEH-5 and the adapters amendment report beads dependencies by br id, but the base "Known non-parity" row "Dependency edges on `list()` | Always `[]`" (`backend-adapters.spec.md:105`) is not replaced. Recommendation: replace the row, or narrow to "reported by br id when the edge is read (per-item `br dep list`)".
- **CON-3** (warning, module-boundary; re-raises prior CON-3) — BEH-1/BEH-14 add `aliases` to the json `tasks.json` record schema, whose storage-format authority is the agent-reliable-state-artifacts charter; `affects` omits it and there is no impact row or integration point. The reviewer could not re-confirm the authority text by grep. Recommendation: add the charter to `affects`, with an impact row and integration point.
- **CON-4** (warning, module-boundary; new) — BEH-3 has every backend echo `NOT_FOUND`/`AMBIGUOUS_ALIAS` values through `echoValue`, which is exported from `lib/issues/github/migrate.mjs:48`. json and beads would depend on a github migration module. Recommendation: move `echoValue` to `lib/issues/identity.mjs` or `id-utils.mjs` and add it to the Task Map, or state the cross-module import is intentional.
- **CON-5** (suggestion, terminology) — restate Integration Point 4 and the PR #454 precondition in the past tense (merge `bdd1ef56` is in history) and match the actual trailer.

## Referent Integrity Reviewer (referent-integrity)

**Verdict:** FAIL

Verified: `isLegacySourceId` (`id-utils.mjs:213`), anchored `LEGACY_RE` (:33), `mintFlatId`, `echoValue` (`ECHO_LIMIT=80`, `CONTROL_CHARS`), `GITHUB_AMBIGUOUS_LEGACY_ID` at lookup and provenance, `get()` returns `Issue|null`, `NOT_FOUND` in all three adapters, `legacy_id: isLegacySourceId` in `decode.mjs:105`, the `parseId` call sites in session capture and retro, the bugfix loop's prefix matching, the conformance suite and its two runners, `agent_context.adev.parent_id`, base Behaviors 8/11/13b/19/20/21/25/26, rev-3 BEH-4/BEH-11, GitHub BEH-29/30/34, `SUPPORTED_BACKENDS`, the migrate usage line, and PR #454 merged with "Refs #452" while #452 stays open. Prior RI-1, RI-2, RI-4 and RI-5 resolved; RI-6 still open. 1 blocker, 3 warnings, 2 suggestions.

- **RI-1** (blocker; `referent-integrity:predicate-behaves-differently:a942622c`; section `behaviors-11`; class defect) — the Precondition and BEH-11 call `isLegacySourceId` "the format-neutral ID predicate" and direct session capture and retro to switch to it. It is not format-neutral: `id-utils.mjs:213-214` refuses `gh-` (any case) and all-digit values on purpose. Session capture accepts `gh-` IDs today via `GH_ISSUE_ID_RE` (`session-capture.mjs:267`) and `parseId` (:332-333); retro does the same with `GH_CHARSET_RE` and `parseId`. Switching as BEH-11 directs would reject every github backend ID (`gh-<n>`, BEH-1's github `id`) they accept today. Recommendation: point BEH-11 and the Precondition at a genuinely neutral predicate (accept when `parseId` returns a github result or `isLegacySourceId` passes, or a new exported predicate); add `gh-12` and `gh-owner.repo.3` to the session-capture/retro criterion; keep `isLegacySourceId` as the alias/`Legacy ID` predicate in BEH-8 and BEH-12, where rejecting `gh-` is intended.
- **RI-2** (warning) — the json `external_ref` is described as "passed through" and `aliases: []` as present, but `validateIssue` (`interface.mjs:468-490`) and the `Issue` typedef have neither, and `json-adapter.mjs` has no `external_ref`. Both are new fields in shared `interface.mjs`, which the Module Impact Map does not list; the existing `legacy_id` typedef field is not addressed. Recommendation: say the fields are new, add `interface.mjs` to the Module Impact Map, state what happens to json `legacy_id`.
- **RI-3** (warning) — `echoValue` "caps it at 80 characters", but it slices to 80 input characters, appends `…`, then expands each control character to a 6-character `\uXXXX`. Recommendation: "truncated to 80 input characters plus `…`, before escaping".
- **RI-4** (warning) — the Postcondition "every former ID it has had resolves to it" does not hold for existing json boards migrated from beads, whose source IDs live only in an `original_id: <id>` notes marker (`issues-migrate.mjs:511-514`, read at :249, :651); BEH-14 gives them empty aliases. Recommendation: promote `original_id` markers to aliases in BEH-14, or narrow the postcondition.
- **RI-5** (suggestion; prior RI-6) — `LEGACY_RE` is declared `const` and not exported; say it must be exported or name an exported wrapper.
- **RI-6** (suggestion; prior RI-6) — a missing beads parent is `undefined` (`beads-adapter.mjs:446`), not `null`; say "reports no parent".

## Wiring Reviewer (wiring-reviewer)

**Verdict:** PASS_WITH_NOTES

No no-caller or write-only gaps. Prior WR-3 (bugfix-loop consumer) resolved. 0 blockers, 4 warnings, 3 suggestions.

- **WR-1** (warning) — `resolveIssueId`/`AMBIGUOUS_ALIAS` consumers are still "any command"; no adapter methods or CLI verbs are listed, nothing asserts the resolver is "the only lookup the adapters use", and there is no alias-keyed case through every verb on json and beads. Recommendation: list the methods and verbs, add a three-backend alias-resolution conformance case, or drop the "only lookup" claim.
- **WR-2** (warning) — the json adapter's read/write path for `aliases` is unstated (BEH-1, BEH-8, BEH-14); no json write–re-read–resolve round-trip case.
- **WR-3** (warning) — the surfacing channel for `skipped_existing` and the collected failures (stdout, JSON field, exit code) is unnamed; nothing asserts a real run skips the item, or writes nothing after failed pre-write checks.
- **WR-4** (warning) — how the beads conformance runner runs under `npm test` and what happens where `br` is absent (skip, fail, fake) is unstated, yet most criteria depend on it.
- **WR-5** (suggestion) — name the `PARENT_LINK_CONFLICT` channel the conformance case reads.
- **WR-6** (suggestion) — state where beads dependency edges are read (e.g. `br dep list`); add a native br dependency case (overlaps CON-2).
- **WR-7** (suggestion) — say BEH-13 is the only point legacy beads values reach the resolver; add a write-side `Legacy ID` join/split round-trip.

## Boundary Reviewer (boundary-reviewer)

**Verdict:** PASS_WITH_NOTES

Prior BD-1 resolved: BEH-8 requires `isLegacySourceId` on every alias before any write, refusing the item whole with `INVALID_ALIAS`, and BEH-3 routes echoes through `echoValue`. Checklist: path containment, privilege posture — no finding. 0 blockers, 3 warnings, 1 suggestion.

- **BD-2** (warning) — the spec never says br ids and `gh-<n>` ids read from the board, or dependency and parent targets, reach `br`/`gh` only as argv-array elements after an ID check; the leading-`-` rejection covers aliases only. Recommendation: state argv arrays and the ID predicate for every id; mirror `assertArgvCommand`/`assertSafeArgvToken`; add a conformance case with an id starting with `-`.
- **BD-3** (warning) — BEH-9 copies a cross-repo `external_ref` into a possibly public GitHub body with no scheme allowlist; the fde board has a file-path reference. Recommendation: copy only a parsed `https` URL or `owner/repo#n`, never a path; refuse failing references.
- **BD-4** (warning) — (a) BEH-9 skips without a read-only check that the target issue exists; (b) a failure mid-write after BEH-10's checks is unspecified; (c) the end-to-end task deletes a scratch project with no bound. Recommendation: verify existence and keep skipped content in the report; state mid-write behaviour; delete only the project id captured at creation.
- **BD-5** (suggestion) — route `PARENT_LINK_CONFLICT` and other warning text through `echoValue`.

## Termination Reviewer (termination-reviewer)

**Verdict:** PASS

No loop, retry or poll. The keyword trigger was a false positive.

- **TR-1** (suggestion) — BEH-9/BEH-10's per-item checks and BEH-12's per-element validation are bounded by the board and the field; optionally say "over the source board's items" in BEH-10 to make the bound explicit.

## Heuristics — related prior lessons (signature-ranked)

Not queried: this cross-cutting spec has no `charter:` module to retrieve against.

---

## Summary

**Total findings:** 23 (1 blocker, 14 warnings, 8 suggestions)
**Action required:** resolve RI-1 (`isLegacySourceId` rejects `gh-` IDs, so BEH-11's switch would break session capture and retro for github IDs; point BEH-11 and the Precondition at a neutral predicate and add `gh-` cases to the criterion) via `/adev:specify --revise`, then re-review. Worth folding into the same pass: RI-2 (json `external_ref`/`aliases` are new fields in `interface.mjs`), CON-1 (`bd-` promotion vs BEH-4), and RI-4 (`original_id` markers on existing json boards).
