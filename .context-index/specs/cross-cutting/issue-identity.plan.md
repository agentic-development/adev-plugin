<!-- partial_schema: plan@1 -->

# Implementation Plan: Issue Identity Across Backends

> **Methodology:** adev
> **Charter:** none (cross-cutting spec; affects `task-management`, `session-awareness`, `autonomous-bugfix-loop`). Capability traces use `.context-index/specs/features/task-management/charter.md`.
> **Spec:** .context-index/specs/cross-cutting/issue-identity.spec.md (revision 3)
> **Lockstep amendments implemented by this plan:** .context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.spec.md (revision 2), .context-index/specs/features/task-management/backend-migration-rev-4-alias-identity.spec.md (revision 2, carries DEC-1)
> **Updated in place:** .context-index/specs/features/task-management/github-board-backend.spec.md (identity spec Integration Point 3)
> **Review:** PASS_WITH_NOTES (2026-11-30): identity spec at revision 3; both amendments at revision 2
> **Platform:** Node.js, JavaScript (ESM, `.mjs`), npm, `node:test`; no external dependencies
> **Implementation mode:** tdd

**Goal:** Make every backend's own key the issue ID, keep former IDs as validated aliases resolved by one shared resolver, stop reading a user's `external_ref` as identity, and carry identity through every migration path. This closes GitHub #452.

**Architecture:** A new `lib/issues/identity.mjs` holds the shared pieces: `resolveIssueId` (ID, then alias, else no match; `AMBIGUOUS_ALIAS` when two issues hold one alias), `isIssueId` (the any-backend ID predicate), alias validation (`INVALID_ALIAS`) and `echoValue`. Each adapter supplies a scan of `{ id, aliases }` and stops keeping its own lookup rules. The json adapter gains `aliases` and `external_ref` on its records. The beads adapter reports br ids and reads aliases from `agent_context.adev.aliases`, plus a whole-value legacy `external_ref` (BEH-13). It reads native parent edges and treats `issue_type: epic` as an epic. The github adapter reads `Legacy ID` as a space-separated alias list. The migration verb (`lib/cli/issues-migrate.mjs`) and the github migration path (`lib/issues/github/migrate.mjs`) write the source ID plus its aliases as the target's aliases. They detect already-migrated items by alias membership, rewrite links through a source-to-target map, collect every per-item pre-write failure into one result, and skip items whose reference names an existing target-repository issue. The shared identity conformance cases run for json and github under `npm test` and for beads against a real `br` in the opt-in `npm run test:evals` bucket, following the repository's existing beads-live convention.

### Design decisions taken while planning

These settle ambiguities that the review warnings raised. Each one is assigned to a task in `## Review Notes`. The three specs passed review and are **not** edited by this plan; editing them would invalidate those reviews. Where a decision narrows or extends their wording, the owning task's commit body says so. Task 19 records the decisions in the user-facing docs.

1. **`echoValue` moves to `lib/issues/identity.mjs`** (identity CON-3). `lib/issues/github/migrate.mjs` re-exports it so existing importers keep working. Its contract is: truncate to 80 *input* characters and append `…`, then escape every control character as `\uXXXX` (identity CON-4, RI-2). The tests assert this contract, not an 80-character output bound.
2. **`LEGACY_RE` is exposed through an exported wrapper, `isAdevLegacyId(value)`, in `lib/issues/id-utils.mjs`** (identity RI-4 suggestion; needed for BEH-7 and BEH-13).
3. **BEH-13 `bd-…` carve-out** (identity CON-1): a whole-value `external_ref` is promoted to an alias only when it passes `isAdevLegacyId` and `isLegacySourceId`, and it is **not equal to the br id of any item on the board**. An `external_ref` equal to a br id is a reference to that item, so it stays a reference (BEH-4).
4. **Legacy epic detection is anchored** (adapters RI-5, BD-6). An item is an epic when `issue_type === "epic"`, or when its whole `external_ref` passes `isAdevLegacyId`, starts with `epic-`, and passes `isLegacySourceId`. A reference such as `epic-roadmap.md` does not make an item an epic.
5. **Alias read path is tolerant; alias write path refuses** (adapters BD-3). On read, a non-array `aliases` / `agent_context.adev.aliases` is treated as `[]`. An element that fails `isLegacySourceId` is dropped from the reported aliases and from resolution, so a hand-edited board stays readable, which matches `readContext`'s contract. On write, every alias is checked and a failure refuses the whole item with `INVALID_ALIAS` naming the source ID.
6. **IDs reaching `br` are checked before use** (identity BD-2; adapters BD-1). Every br id, alias-resolved id and link target that becomes a `br` argv element must pass `isIssueId`. A value that fails throws `INVALID_ISSUE_ID` naming the value through `echoValue`, and nothing is written. This is a new error code, documented in Task 19. A user reference goes to br as one argv element in the form `--external-ref=<value>`, so a leading `-` cannot be read as a flag (adapters BD-2; migration BD-1). A reference is not an alias, so `isLegacySourceId` does not apply to it.
7. **json records gain `aliases` (default `[]`) and `external_ref` (default `""`)** in the `Issue` typedef, `validateIssue`, and the json adapter's create, update and read paths (identity RI-1, WR-2; adapters RI-4). Two existing json values are reported as aliases on read, and the board is never rewritten: a stored `legacy_id` that passes the predicate, and an `original_id: <id>` notes marker left by an earlier beads → json migration (identity RI-3). That keeps the postcondition "every former ID resolves" true for boards migrated before this spec.
8. **Create-input fields** (adapters WR-1): every adapter's `create()` / `createEpic()` accepts `aliases: string[]` (validated, written to the backend's alias store) and `external_ref: string` (a user reference). The migration verb is the caller that supplies both. On github, `aliases` is written as the `Legacy ID` list, and the existing `legacy_id` create input stays accepted as a one-element alias list.
9. **`PARENT_LINK_CONFLICT` channel** (adapters WR-2; identity BD-5 suggestion): one stderr line per conflicting child per read, `warning: PARENT_LINK_CONFLICT <child>: native parent <a> overrides agent_context parent <b>`, with every board-sourced id passed through `echoValue`. It is emitted from `list()`, `get()` and `walkTree()` through an injectable `warn` option (default `console.error`). The beads adapter keeps writing `agent_context.adev.parent_id` on create as a fallback for boards whose `br` predates parent edges. It reads that field only when no native edge exists (adapters CON-2, RI-1).
10. **Beads dependency and parent read path** (adapters WR-3; identity WR-8 suggestion, CON-2): `_fetchEdges` (one `br show` over the items whose `dependency_count > 0`) reports `blocks` edges by br id and `parent-child` edges as the native parent. `list()` and `get()` report both. `ready`, `close()`'s `checkCloseGuard` and bugfix-loop eligibility consume them through `dependencies`. The base "Dependency edges on `list()`: always `[]`" non-parity row is superseded and documented in Task 19.
11. **Migration result channel** (identity WR-3; migration CON-2, RI-3, WR-2): migration checks run in two stages. The rev-3 BEH-5 board-level checks still stop at the first failure with a single stderr code: setup gate, sentinel, unanchored record, provenance, resume-state mismatch. After them, the per-item checks (`INVALID_ALIAS`, `AMBIGUOUS_ALIAS` on a json/beads target, BEH-9 reference checks) run over every in-scope item and collect into `failures: [{ source_id, code, message }]` on the stdout JSON report. The run then exits 1 and writes nothing. The rest of the dry run is unchanged. **Exit 1 from a dry run with failures is a deliberate change** from the base dry run's exit 0.
12. **`skipped_existing` report slot** (identity WR-3, BD-4; migration CON-3, RI-2, WR-1, BD-3): both the dry-run and live-run report shapes gain `skipped_existing: [{ source_id, target_id }]`. A reference names an existing issue when it parses as `https://github.com/<owner>/<repo>/issues/<n>`, `<owner>/<repo>#<n>`, or `<repo>#<n>` (owner taken from `tasks.github.repo`), its repository equals the target repository, and a read-only lookup confirms the issue exists. The resolver is `parseGithubReference` in a new `lib/issues/github/reference.mjs`. A reference to the target repository whose issue does not exist is treated as an ordinary reference: the item is created, not skipped. Skipped items are excluded from `in_scope`, `would_create`, `created` and the `resuming: N of M` count. They are listed in the confirmation write set and in the sentinel. Every link to or from a skipped item is reported under `dependencies_unreplayed: [{ from, to, target_id }]`, not replayed (migration CON-4 suggestion). A skipped item's source ID is not written to the existing issue's `Legacy ID`, so it resolves through the report, not on the board. Task 20 checks that.
13. **References copied into a GitHub body are fenced** (identity BD-3; migration BD-2): on the github path, a non-skipped item's `external_ref` is appended to the issue body inside the `lib/issues/github/untrusted-text.mjs` fence (`fenceNotes`), so it renders as inert text. Paths and free text are copied too, as the migration amendment requires, but only inside the fence.
14. **Provenance source set covers every status** (migration CON-1, RI-4): the foreign-element check compares each `Legacy ID` element against the source ID and the aliases of **every** source item in every status, independent of `--include-closed`.
15. **Beads conformance runner location** (identity WR-4): `tests/evals/beads-live/beads.conformance.test.mjs` runs the shared contract cases and the identity cases against a real `br` in a temp workspace. It lives in the `npm run test:evals` bucket and fails loudly, never skips, when `br` is missing, following `tests/evals/beads-live/claim-parity.test.mjs` and issue-612. Default `npm test` covers the beads behaviors through stubbed-`br` unit tests in `tests/issues/beads-identity.test.mjs`.
16. **Identity conformance cases live in `tests/issues/conformance/identity-cases.mjs`, not `contract-cases.mjs`.** `github.conformance.test.mjs` replays a recorded fixture for every case in `contract-cases.mjs`, and a case with no fixture fails. Recording needs the fixture token. On github, the identity cases therefore run on the hand-built replay builders of `tests/issues/github/fixtures/`, which serve reads and pre-write failures. The json and beads runners call the same module. This departs from the spec's Task Map wording ("identity cases added to `contract-cases.mjs`") and keeps the identity criteria under `npm test` without a recording.

---

## File Structure

**Create:**
- `lib/issues/identity.mjs`: `resolveIssueId`, `isIssueId`, `normalizeAliases` / `assertAliases` (`INVALID_ALIAS`), `readAliases` (tolerant read), `echoValue`
- `lib/issues/github/reference.mjs`: `parseGithubReference` (URL, `owner/repo#n`, `repo#n`) for BEH-9
- `tests/issues/identity.test.mjs`: resolver, predicate, alias validation, echo
- `tests/issues/json-identity.test.mjs`: json `aliases` / `external_ref` fields, legacy alias reading, lookups through the resolver
- `tests/issues/beads-identity.test.mjs`: stubbed-`br` unit tests for every beads identity behavior
- `tests/issues/github/legacy-id-list.test.mjs`: `Legacy ID` split/join, per-element predicate, resolution by element
- `tests/lib/cli-issues-migrate-identity.test.mjs`: json ↔ beads migration identity, alias membership, link rewrite
- `tests/issues/github/migrate-identity.test.mjs`: github migration alias list, per-element provenance, fenced references
- `tests/lib/migrate-collected-failures.test.mjs`: BEH-10 collected pre-write failures, both paths, dry and real
- `tests/issues/github/migrate-skip-existing.test.mjs`: BEH-9 `skipped_existing`, the six `fxt` shapes
- `tests/issues/conformance/identity-cases.mjs`: shared identity conformance cases (seedable harness)
- `tests/issues/conformance/github-identity.conformance.test.mjs`: identity cases on the github replay builders
- `tests/evals/beads-live/beads.conformance.test.mjs`: contract and identity cases against a real `br` (opt-in `npm run test:evals`)
- `.context-index/specs/cross-cutting/issue-identity.e2e.md`: the human-run end-to-end record (Task 20)

**Modify:**
- `lib/issues/id-utils.mjs:33`: export `isAdevLegacyId` wrapping the module-private `LEGACY_RE`
- `lib/issues/github/migrate.mjs:40-52, 120-126, 233-259, 372-627`: re-export `echoValue`; alias-list `legacy_id`; per-element provenance; collected checks; `skipped_existing`
- `lib/session-capture.mjs:318-338`: `isValidIssueId` calls `isIssueId`
- `lib/retro/issue-id-validation.mjs:14, 40`: `validateIssueId` calls `isIssueId`
- `lib/cli/issues-next.mjs:111-117`: resolve `--epic` through the manager before eligibility prefix matching
- `lib/issues/interface.mjs:10-35, 380-490`: `Issue` typedef and `validateIssue` gain `aliases` and `external_ref`
- `lib/issues/json-adapter.mjs:793-1239`: fields on create/update/read; every lookup through `resolveIssueId`; links reported by target ID
- `lib/issues/beads-adapter.mjs` (whole identity surface: `_resolve` :373, `_nextId` :409, `_toIssue` :436, `_toEpic` :473, `_isLegacyEpic` :493, `_ensureMigrated` :522, `create` :669, `update` :727, `close` :957, `_fetchEdges` :982, `list` :1009, `get` :1026, `listEpics` :1035, `createEpic` :1051, `updateEpic` :1076, `addDependency` :1100, `walkTree` :1123)
- `lib/issues/github/decode.mjs:105`: `legacy_id` predicate checks each space-separated element
- `lib/issues/github/board-read.mjs:166`: expose the parsed `Legacy ID` list alongside `legacyText`
- `lib/issues/github-adapter.mjs:78, 455-470, 1110-1115, 1188-1239`: per-element resolution; `AMBIGUOUS_ALIAS`; alias-list write; reported `aliases` / `external_ref`
- `lib/issues/github/errors.mjs`: register `AMBIGUOUS_ALIAS` for lookups (keep `GITHUB_AMBIGUOUS_LEGACY_ID` for provenance)
- `lib/cli/issues-migrate.mjs:186-280, 449-710, 725-790, 971-1250`: alias identity on json ↔ beads, alias-membership skip, link rewrite map, collected failures, report fields
- `tests/issues/beads-adapter.test.mjs`, `tests/lib/issues-beads-adapter.test.mjs`, `tests/evals/beads-live/claim-parity.test.mjs`: assertions that read adev IDs from `external_ref`
- `tests/issues/github/adapter-read.test.mjs`, `tests/issues/github/claim.test.mjs`, `tests/issues/github/adapter-update-close.test.mjs`, `tests/issues/github/eventual-consistency.test.mjs`, `tests/issues/conformance/github-differences.test.mjs`: lookup ambiguity code
- `tests/lib/cli-issues-migrate.test.mjs`, `tests/issues/github/migrate.test.mjs`: `original_id` / `.beads-map.json` / single `legacy_id` assumptions
- `tests/lib/session-capture-validate.test.mjs`, `tests/lib/retro-issue-id-validation.test.mjs`, `tests/issues/next.test.mjs`: native beads IDs accepted
- `.context-index/specs/features/task-management/github-board-backend.spec.md`: BEH-29, BEH-30, BEH-34, the BEH-39 `legacy_id` clause, criterion at line 177 (Integration Point 3)
- `.context-index/specs/features/task-management/charter.md:120-240`: Domain Model gains WorkItem `aliases` / `external_ref`; MigrationIdMap wording; beads `walkTree` (adapters CON-4)
- `docs/troubleshooting.md:100-145`: `AMBIGUOUS_ALIAS`, `INVALID_ALIAS`, `INVALID_ISSUE_ID`, `PARENT_LINK_CONFLICT`; narrowed `GITHUB_AMBIGUOUS_LEGACY_ID`
- `docs/concepts.md`, `docs/cli-reference.md`, `docs/configuration.md`: ID / alias / reference model; migrate report fields `failures`, `skipped_existing`, `dependencies_unreplayed`
- `tests/docs/github-backend-docs.test.mjs`: the documented ambiguity code

**Reference (read, do not modify):**
- `.context-index/specs/features/task-management/backend-adapters.spec.md` (base, revision 3): Behaviors 8, 11, 13b, 19-21, 25, 26 being replaced
- `.context-index/specs/features/task-management/backend-migration.spec.md` (base, revision 2) and `backend-migration-rev-3-github-target.spec.md`: BEH-4, BEH-5, BEH-11 read per element
- `lib/issues/github/untrusted-text.mjs`: `fenceNotes`, `neutralizeInline` for references copied into bodies
- `lib/extensions/governance-registry.mjs:337-370`: `assertSafeArgvToken` grammar, the model for the argv check
- `tests/evals/beads-live/claim-parity.test.mjs`: the live-`br` harness pattern (`requireBr`, temp workspace, fail loudly)
- `tests/issues/github/fixtures/board.mjs`, `tests/issues/github/fixtures/migrate.mjs`, `tests/issues/github/replay-transport.mjs`: hand-built github replay builders
- `docs/troubleshooting.md` "Recording the GitHub conformance fixtures": the fixture-token procedure for Task 20

## Context Packets

### Task 1 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-3, BEH-8 alias validation, BEH-11; Error Cases rows 1-4; criteria 4, 7, 13 predicate part, 17)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Legacy ID Compatibility; GitHub Canonical IDs)
- Source files: `lib/issues/id-utils.mjs` (full: `LEGACY_RE`, `isLegacySourceId`, `parseId`); `lib/issues/github/migrate.mjs:20-52` (`ECHO_LIMIT`, `CONTROL_CHARS`, `echoValue`); `tests/issues/id-utils.test.mjs` (signatures)
- Heuristics: 4 entries for module `task-management`. The "universal coverage claim must ship with the predicate" entry applies to the claim "only lookup the adapters use".
- Review notes: identity CON-3, CON-4, RI-2, WR-1 (see ## Review Notes)

### Task 2 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-11; Module Impact Map rows session-awareness, retro, autonomous-bugfix-loop; criterion 16)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: GitHub Canonical IDs, "recognized by the session-capture and retro ID validators")
- Source files: `lib/session-capture.mjs:270-340` (full); `lib/retro/issue-id-validation.mjs` (full); `lib/cli/issues-next.mjs:90-145`; `lib/issues/eligibility.mjs:205-215` (epic prefix match); `tests/lib/session-capture-validate.test.mjs`, `tests/lib/retro-issue-id-validation.test.mjs`, `tests/issues/next.test.mjs` (signatures)
- Review notes: none

### Task 3 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (three-concepts table json column; BEH-1, BEH-2 json, BEH-8 alias validation, BEH-14; criteria 1 json part, 13 json part, 21); `backend-adapters-rev-4-native-identity.spec.md` ("json adapter" paragraph, Alias validation; criterion 13)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Issue CRUD)
- Source files: `lib/issues/interface.mjs:10-60, 380-495` (full); `lib/issues/json-adapter.mjs:780-900, 1120-1160`; `lib/cli/issues-migrate.mjs:240-260, 505-520` (`original_id` marker format)
- Review notes: identity RI-1, RI-3, WR-2; adapters RI-4, WR-1 (see ## Review Notes)

### Task 4 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-3, BEH-5; criteria 4, 5 json part, 9 json part)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Issue CRUD; Tree Walking)
- Source files: `lib/issues/json-adapter.mjs:790-1239` (full: every `find` / `findIndex` lookup site); `lib/issues/identity.mjs` (Task 1, full)
- Review notes: none

### Task 5 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-3, BEH-4, BEH-13; criteria 8, 19, 20); `backend-adapters-rev-4-native-identity.spec.md` (Behavior 21 replaced; Alias validation read side; criteria 5, 6)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Beads Backend)
- Source files: `lib/issues/beads-adapter.mjs:76-180, 340-500` (full); `tests/issues/beads-adapter.test.mjs`, `tests/lib/issues-beads-adapter.test.mjs` (signatures; stubbing pattern `_runBr` / `_scanRaw`)
- Review notes: identity CON-1; adapters RI-3, BD-3 (see ## Review Notes)

### Task 6 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-1, BEH-5, BEH-7; criteria 1 beads part, 9 dependency part, 11); `backend-adapters-rev-4-native-identity.spec.md` (Behaviors 11, 19, 20 replaced; Dependencies paragraph; criteria 1, 5, 6, 9, 11)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Beads Backend; Epic CRUD)
- Source files: `lib/issues/beads-adapter.mjs:430-500, 960-1139` (full); `lib/issues/eligibility.mjs` (`hasOpenBlockingDependencies` signature); `lib/issues/interface.mjs:823-843` (`checkCloseGuard`)
- Review notes: identity CON-2; adapters CON-1, RI-5, WR-3, WR-4, BD-6 (see ## Review Notes)

### Task 7.1 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-8 alias validation; Review-note BD-2 on argv); `backend-adapters-rev-4-native-identity.spec.md` (Alias validation; Behavior 8's argv-array rule; criterion 8 update part)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Beads Backend)
- Source files: `lib/issues/beads-adapter.mjs:280-345, 727-1125` (full); `lib/extensions/governance-registry.mjs:330-370` (`assertSafeArgvToken`)
- Review notes: identity BD-2; adapters BD-1, BD-2; migration BD-1 (see ## Review Notes)

### Task 7.2 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-2, BEH-8; criteria 2, 13 beads part); `backend-adapters-rev-4-native-identity.spec.md` (Behaviors 8, 13b, 25 replaced; replaced acceptance criterion; Tiered child ids row; criteria 2, 3, 8 create part); `backend-migration-rev-4-alias-identity.spec.md` (DEC-1)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Beads Backend; Unified create() API)
- Source files: `lib/issues/beads-adapter.mjs:405-425, 660-730, 1045-1075` (full); `tests/issues/beads-adapter.test.mjs:300-380`; `tests/evals/beads-live/claim-parity.test.mjs:100-120, 570-615`
- Review notes: adapters CON-3, RI-2 (see ## Review Notes)

### Task 8 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-6; Error Cases `PARENT_LINK_CONFLICT`; criterion 10); `backend-adapters-rev-4-native-identity.spec.md` (Behavior 20 parent mapping; criterion 10)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Beads Backend; Tree Walking)
- Source files: `lib/issues/beads-adapter.mjs:76-100, 430-470, 975-1010, 1110-1139`
- Review notes: adapters CON-2, RI-1, WR-2 (see ## Review Notes)

### Task 9 Context
- Spec: `backend-adapters-rev-4-native-identity.spec.md` (Behavior 26 replaced; Alias validation sidecar clause; criteria 7, 8 sidecar part)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Beads Backend)
- Source files: `lib/issues/beads-adapter.mjs:500-660` (full); `tests/issues/read-only-sentinel.test.mjs` (signatures: the fold is skipped on a retired board)
- Review notes: adapters BD-5 (see ## Review Notes)

### Task 10 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (three-concepts table github column; BEH-1 github, BEH-12; criteria 1 github part, 18); `backend-migration-rev-4-alias-identity.spec.md` ("`legacy_id` as a list"; criterion 5); `github-board-backend.spec.md` (BEH-34, the BEH-39 `legacy_id` clause)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: GitHub Board Backend; Migration to GitHub)
- Source files: `lib/issues/github/decode.mjs:20-140, 260-320`; `lib/issues/github/board-read.mjs:150-200`; `lib/issues/github-adapter.mjs:70-100, 440-520, 1100-1120`; `tests/issues/github/decode.test.mjs` (signatures)
- Review notes: migration RI-1 (see ## Review Notes)

### Task 11 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-3 github clause, BEH-12 provenance sentence; criteria 5 github part, 6); `github-board-backend.spec.md` (BEH-34)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: GitHub Board Backend)
- Source files: `lib/issues/github-adapter.mjs:300-330, 440-800`; `lib/issues/github/errors.mjs` (full); tests asserting `GITHUB_AMBIGUOUS_LEGACY_ID` for lookups (see the task's Files)
- Review notes: none

### Task 12 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-2 migration clause, BEH-4, BEH-8; criteria 3, 12 json→beads part); `backend-migration-rev-4-alias-identity.spec.md` ("Identity on every path", already-migrated paragraph; DEC-1; criteria 1, 2, 3); `backend-adapters-rev-4-native-identity.spec.md` (criterion 4)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Backend Migration)
- Source files: `lib/cli/issues-migrate.mjs:100-300, 440-610` (full); `tests/lib/cli-issues-migrate.test.mjs` (signatures)
- Review notes: migration RI-5, WR-3 (see ## Review Notes)

### Task 13 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-5, BEH-8 link rewrite; criterion 12 links part); `backend-migration-rev-4-alias-identity.spec.md` ("Links (clarified)")
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Backend Migration)
- Source files: `lib/cli/issues-migrate.mjs:280-300, 440-720`
- Review notes: migration WR-4 (see ## Review Notes)

### Task 14 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-8, BEH-12; criteria 6 provenance part, 12 github parts); `backend-migration-rev-4-alias-identity.spec.md` ("`legacy_id` as a list"; criteria 4, 6, 7); `github-board-backend.spec.md` (BEH-29, BEH-30)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Migration to GitHub)
- Source files: `lib/issues/github/migrate.mjs` (full); `lib/issues/github/untrusted-text.mjs` (full); `tests/issues/github/migrate.test.mjs`, `tests/issues/github/fixtures/migrate.mjs` (signatures)
- Review notes: identity BD-3; migration CON-1, RI-4, BD-2 (see ## Review Notes)

### Task 15 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-10; Error Cases "fails any pre-write check"; criteria 13 dry-run part, 15); `backend-migration-rev-4-alias-identity.spec.md` ("All failures in one result"; criteria 8, 10)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Backend Migration; Migration to GitHub)
- Source files: `lib/cli/issues-migrate.mjs:725-790, 971-1250`; `lib/issues/github/migrate.mjs:372-627`
- Review notes: identity WR-3, BD-4; migration CON-2, RI-3, WR-2 (see ## Review Notes)

### Task 16 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (BEH-9; Error Cases `skipped_existing`; criterion 14); `backend-migration-rev-4-alias-identity.spec.md` ("Existing target issues"; criterion 9)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Migration to GitHub)
- Source files: `lib/issues/github/migrate.mjs:290-627`; `lib/issues/id-utils.mjs:242-375` (`normalizeGithubIdInput`, `GH_ISSUE_PATH_RE`); `lib/issues/github/board-read.mjs:230-248` (`readIssueEntry`)
- Review notes: migration CON-3, RI-2, WR-1, BD-3 (see ## Review Notes)

### Task 17 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (Postconditions; Task Map "Conformance"; criteria 1, 4, 5, 8, 9, 19, 21); `backend-adapters-rev-4-native-identity.spec.md` (criterion 12)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: GitHub Conformance Suite; Beads Backend)
- Source files: `tests/issues/conformance/contract-cases.mjs` (full); `tests/issues/conformance/json.conformance.test.mjs`, `github.conformance.test.mjs`, `github-differences.test.mjs` (full); `tests/evals/beads-live/claim-parity.test.mjs` (full); `scripts/run-tests.mjs:30-90` (`isEvalFile`)
- Review notes: identity WR-4 (see ## Review Notes)

### Task 18 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (Integration Points 1-3); `github-board-backend.spec.md` (BEH-11, BEH-29, BEH-30, BEH-34, BEH-39 `legacy_id` clause, criteria at lines 168-177); both amendments (full, as the source of the replaced wording)
- Charter: `.context-index/specs/features/task-management/charter.md` (Domain Model lines 120-240; Capability Map rows Beads Backend, Backend Migration, Migration to GitHub)
- Source files: `tests/lib/spec-*.test.mjs` / `adev verify spec` (frontmatter validity of an in-place spec edit)
- Review notes: adapters CON-4 (see ## Review Notes)

### Task 19 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (What changes for users; Error Cases); both amendments (Behavior 20 mapping; migrate report fields); design decisions 1-16 in this plan
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: User-Facing Skill; Backend Migration)
- Source files: `docs/troubleshooting.md:100-225`; `docs/concepts.md`, `docs/cli-reference.md` (`issues migrate` section), `docs/configuration.md` (beads mapping); `tests/docs/github-backend-docs.test.mjs` (full)
- Review notes: none

### Task 20 Context
- Spec: `.context-index/specs/cross-cutting/issue-identity.spec.md` (Task Map "End-to-end check"; criterion 22); `backend-migration-rev-4-alias-identity.spec.md` (criterion 11)
- Charter: `.context-index/specs/features/task-management/charter.md` (capability: Migration to GitHub)
- Source files: `docs/troubleshooting.md` "Recording the GitHub conformance fixtures" (steps 1-3 and 7: org, fine-grained token, `read -s GH_TOKEN`, delete the token)
- Review notes: none. Part (c) of identity BD-4 is assigned to Task 15 and carried out here (see Task 20).

## Heuristics

> These heuristics are a snapshot from plan generation for review convenience.
> At execution time, `/adev:implement` reads from the live heuristic store.

### Heuristic: A universal coverage claim must ship with the predicate that checks it (confidence: medium)
- **Pattern:** When closing a coverage gap in a spec or acceptance criterion, state the executable check alongside the claim — the exact command or match, and the paths it runs over. Scope it to live surfaces (skills/, providers/, docs/) and exclude directories that archive review and validate artifacts, since those necessarily quote the pattern being forbidden. Match on the meaningful component rather than an exact string, so equivalent forms (absolute vs repo-relative) are both caught.
- **Anti-pattern:** Answer a repeatedly-missed surface by widening the assertion — "no occurrence anywhere in the repository". An unbounded universal followed by a bounded list of examples cannot be discharged, and reads as coverage while providing none.
- **Evidence:** 1 observations

### Heuristic: Use session JSONL for token measurement, not file-size estimates (confidence: medium)
- **Pattern:** Parse real session JSONL for token cost; dispatch paired A/B subagents for controlled experiments.
- **Anti-pattern:** Estimate tokens using bytes/4 or hardcoded assumptions.
- **Evidence:** 1 observations

### Heuristic: Cache reads are 71% of session cost — minimize context accumulation (confidence: medium)
- **Pattern:** Reduce what accumulates in conversation context (output echoes, artifact dumps, verbose subagent returns).
- **Anti-pattern:** Focus on reducing input token counts.
- **Evidence:** 1 observations

### Heuristic: Summarized skill output produces equivalent artifact quality (confidence: medium)
- **Pattern:** When a skill writes an artifact to disk, return only a structured summary to the conversation.
- **Anti-pattern:** Assume that shorter output means lower quality artifacts.
- **Evidence:** 1 observations

## Parallelization

- Group A (sequential): Task 1 → Task 3 → Task 4 (identity module, then json adapter)
- Group B (sequential): Task 5 → Task 6 → Task 7.1 → Task 7.2 → Task 8 → Task 9 (beads-adapter.mjs and its tests)
- Group C (sequential): Task 10 → Task 11 (github adapter, decode, board-read)
- Group D (sequential): Task 12 → Task 13 → Task 14 → Task 15 → Task 16 (issues-migrate.mjs and github/migrate.mjs)
- Group E (independent): Task 2
- Group F (sequential): Task 17 → Task 18 → Task 19 → Task 20

Groups B, C and E start once Task 1 is committed, because they import `lib/issues/identity.mjs`. Group D starts once Tasks 4, 7.2 and 11 are committed, because its migration paths create through the adapters' new `aliases` / `external_ref` inputs and read the `Legacy ID` list. Group F starts after every other group: the conformance cases assert all three adapters, and the docs and spec edits describe the finished behavior. Task 20 is human-run (see its task).

## Task Summary

| # | Title | Complexity | Strategy | Depends On | Files |
|---|-------|-----------|----------|------------|-------|
| 1 | Shared identity module | medium | unit | — | 2 create, 2 modify |
| 2 | ID predicate consumers use `isIssueId` | small | unit | Task 1 | 0 create, 6 modify |
| 3 | Issue records carry `aliases` and `external_ref` (json) | medium | integration | Task 1 | 1 create, 2 modify |
| 4 | json lookups through the shared resolver | medium | integration | Task 3 | 0 create, 2 modify |
| 5 | Beads lookup through the shared resolver (BEH-13 aliases) | medium | integration | Task 1 | 1 create, 1 modify |
| 6 | Beads reports native identity, epics by type, edges by br id | large | integration | Task 5 | 0 create, 4 modify |
| 7.1 | Beads argv guard and update-path aliases and reference | small | integration | Task 6 | 0 create, 2 modify |
| 7.2 | Beads create: br assigns the ID, reference passthrough, aliases on create | medium | integration | Task 7.1 | 0 create, 5 modify |
| 8 | Beads native parents and `PARENT_LINK_CONFLICT` | small | integration | Task 7.2 | 0 create, 2 modify |
| 9 | Beads legacy sidecar fold onto aliases | small | integration | Task 7.2 | 0 create, 3 modify |
| 10 | GitHub `Legacy ID` as an alias list | medium | integration | Task 1 | 1 create, 3 modify |
| 11 | GitHub lookup ambiguity is `AMBIGUOUS_ALIAS` | small | integration | Task 10 | 0 create, 8 modify |
| 12 | Migration identity on json ↔ beads; already-migrated by alias | large | unit | Task 4, Task 7.2 | 1 create, 2 modify |
| 13 | Migration link rewrite through the source-to-target map | medium | unit | Task 12 | 0 create, 2 modify |
| 14 | GitHub migration: alias-list `legacy_id`, per-element provenance, fenced references | medium | unit | Task 11, Task 13 | 1 create, 3 modify |
| 15 | Collected pre-write failures (BEH-10) | medium | unit | Task 14 | 1 create, 2 modify |
| 16 | Skip existing target-repository issues (BEH-9) | medium | unit | Task 15 | 2 create, 1 modify |
| 17 | Identity conformance on json, beads and github | medium | unit | Task 4, Task 9, Task 11 | 3 create, 1 modify |
| 18 | Update `github-board-backend.spec.md` in place and the charter Domain Model | small | unit | Task 16 | 0 create, 2 modify |
| 19 | User and agent docs for the identity model | small | unit | Task 18 | 0 create, 5 modify |
| 20 | End-to-end `fxt` migration into `adev-fixtures` [REQUIRES HUMAN] | small | integration | Task 19 | 1 create, 0 modify |

## Review Notes

> Carried forward from three PASS_WITH_NOTES reviews:
> `.context-index/specs/cross-cutting/issue-identity.review.md` (revision 3),
> `.context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.review.md` (revision 2) and
> `.context-index/specs/features/task-management/backend-migration-rev-4-alias-identity.review.md` (revision 2).
> Warning IDs repeat across the three reviews, so each table is one review and packets name the review (identity / adapters / migration).
> `adev review-notes show` returned `section: null` for every warning. That is a parse gap, not an absence: each finding names its section in the review prose. The **Cited section** column takes that section from the `.review.md`. Each warning is assigned to the first task whose files implement the cited behavior. The resolution each task applies is the matching numbered design decision near the top of this plan. Suggestions are not carried; several are absorbed by design decisions (identity RI-4 → decision 2, BD-5 → 9, WR-8 → 10; migration CON-4 → 12).

### Identity spec (`issue-identity.review.md`)

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| CON-1 | BEH-13 promotes `bd-…` values, which can be native br ids, to aliases, against BEH-4 | BEH-13 | Task 5 |
| CON-2 | Beads dependencies reported by br id, but the base "Dependency edges on `list()`: always `[]`" row is not replaced | BEH-5 (beads dependencies) | Task 6 |
| CON-3 | `echoValue` lives in a github migration module that json, beads and `identity.mjs` would import | BEH-3 | Task 1 |
| CON-4 | `echoValue` slices 80 input characters, appends `…` and then escapes, so output can exceed 80 | BEH-3 | Task 1 |
| RI-1 | json `external_ref` and `aliases` do not exist in `json-adapter.mjs` / `interface.mjs` today | BEH-1; json impact row | Task 3 |
| RI-2 | `echoValue` "caps at 80" is not what `migrate.mjs:50-51` does | BEH-3 | Task 1 |
| RI-3 | json boards migrated earlier from beads hold former IDs only in `original_id:` notes markers | Postconditions; BEH-14 | Task 3 |
| WR-1 | `resolveIssueId` consumers are unnamed; no alias-keyed case through every verb; "only lookup" unasserted | BEH-3 | Task 1 |
| WR-2 | json read/write path for `aliases` unstated; no write, re-read, resolve round trip | BEH-1, BEH-8, BEH-14 | Task 3 |
| WR-3 | Channel for `skipped_existing` and collected BEH-10 failures unnamed; no real-run writes-nothing assertion | BEH-9, BEH-10 | Task 15 |
| WR-4 | Beads conformance runner's place under `npm test` and its behavior without `br` unstated | Postconditions; Task Map "Conformance" | Task 17 |
| BD-2 | br ids, `gh-` ids and link targets reaching `br`/`gh` are not stated to be argv elements checked first | BEH-1, BEH-5, BEH-8 | Task 7.1 |
| BD-3 | A cross-repo `external_ref` is copied into a possibly public GitHub body unchecked | BEH-9 (body copy) | Task 14 |
| BD-4 | (a) skip without an existence check; (b) mid-write failure after checks unspecified; (c) unbounded scratch-project delete | BEH-9, BEH-10; Task Map "End-to-end check" | Task 15 |

### Adapters amendment (`backend-adapters-rev-4-native-identity.review.md`)

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| CON-1 | Replaced Behavior 11 says `external_ref` "unchanged" but BEH-13 reports it empty when promoted | Behavior 11 | Task 6 |
| CON-2 | Behavior 20 key list omits `parent_id` and `affected_modules` | Behavior 20 | Task 8 |
| CON-3 | Base "ID minting", "ID mapping" and "Tiered child ids" rows contradict replaced Behaviors 21 and 25 | Behaviors 21, 25; base non-parity rows | Task 7.2 |
| CON-4 | Charter Domain Model still says one old ID per MigrationIdMap entry and gives WorkItem no `aliases` / `external_ref` | Charter Domain Model | Task 18 |
| RI-1 | Behavior 20 "complete mapping" omits `affected_modules`, `parent_id`, `pre_claim_status` | Behavior 20 | Task 8 |
| RI-2 | "Tiered child ids row (constraints table)" misnames its table; other contradicting rows not retired | Tiered child ids row | Task 7.2 |
| RI-3 | Criterion 5 omits `bd-…`, which `LEGACY_RE` and BEH-13 cover | criterion 5 | Task 5 |
| RI-4 | json records have no `external_ref` today; `validateIssue` drops it | "json adapter" paragraph | Task 3 |
| RI-5 | Behavior 19 "starts with `epic-`" widens the anchored `/^epic-[a-z0-9]+$/i` and conflicts with BEH-13 | Behavior 19 | Task 6 |
| WR-1 | Behavior 25 names neither the create-input fields nor the migrate caller; no create-then-resolve-by-alias criterion | Behavior 25 | Task 3 |
| WR-2 | `PARENT_LINK_CONFLICT` emit channel, reader and read paths unspecified | Behavior 20 (parent); criterion 10 | Task 8 |
| WR-3 | "blocks" edges by br id: read path and consumers unnamed; no alias-resolved link case | Dependencies paragraph; criterion 11 | Task 6 |
| WR-4 | Behavior 19 legacy case (`epic-` `external_ref` on a non-epic type) has no criterion | Behavior 19 | Task 6 |
| BD-1 | br-reported ids become argv tokens for `br update` / `dep` / `create --parent` unvalidated | Behaviors 8, 21 | Task 7.1 |
| BD-2 | A user reference goes to `br create --external-ref <value>` unvalidated; leading `-` read as a flag | Behavior 8 | Task 7.1 |
| BD-3 | `agent_context.adev.aliases` read path's handling of malformed elements unstated | Alias validation | Task 5 |
| BD-5 | Behavior 26: whether the fold continues and the sidecar is renamed after an `INVALID_ALIAS` entry is unstated | Behavior 26 | Task 9 |
| BD-6 | Behavior 19's bare `epic-` prefix lets a reference like `epic-roadmap.md` hide an issue from `list()` | Behavior 19 | Task 6 |

### Migration amendment (`backend-migration-rev-4-alias-identity.review.md`)

| ID | Warning | Cited section | Assigned to |
|----|---------|---------------|-------------|
| CON-1 | Foreign-element check says "in-scope source item"; rev-3 BEH-11 uses every item in every status | "`legacy_id` as a list" | Task 14 |
| CON-2 | "All failures in one result" not reconciled with rev-3 BEH-5's stop-at-first chain or the dry run's exit 0 | "All failures in one result" | Task 15 |
| CON-3 | `skipped_existing` in no report shape; BEH-3/BEH-4 counts; unreplayed-dependency key unnamed | "Existing target issues" | Task 16 |
| RI-1 | `decode.mjs:105` already reads `legacy_id: isLegacySourceId`, not `parseId` | "`legacy_id` as a list" | Task 10 |
| RI-2 | "reported as unreplayed with both IDs named" names no report key or channel | "Existing target issues" | Task 16 |
| RI-3 | "collect every failure" does not say rev-3 BEH-5 is overridden for per-item checks only | "All failures in one result" | Task 15 |
| RI-4 | "in-scope" narrows rev-3 BEH-11's every-status source ID set | "`legacy_id` as a list" | Task 14 |
| RI-5 | Base Postcondition 3, Behaviors 8, 9, Steps 4, 6 and the Idempotency bullet still use the map / title match | already-migrated paragraph | Task 12 |
| WR-1 | `skipped_existing` slot, the `repo#n` resolver, the counting rule and a link-to-skipped criterion missing | "Existing target issues" | Task 16 |
| WR-2 | Collected-failure channel, BEH-5 position, dry-run exit 1, real-run writes-nothing criterion | "All failures in one result" | Task 15 |
| WR-3 | No criterion triggers `AMBIGUOUS_ALIAS` on a json or beads target | already-migrated paragraph | Task 12 |
| WR-4 | Link rewriting through the map has no criterion; map rebuild on a resumed run unstated | "Links (clarified)" | Task 13 |
| BD-1 | `external_ref` passed to `br create --external-ref` unvalidated; a leading `-` could be a flag | "Identity on every path" (json → beads) | Task 7.1 |
| BD-2 | `external_ref` copied into a GitHub body without the `untrusted-text.mjs` fence | "Identity on every path" (github) | Task 14 |
| BD-3 | Skip on a reference without verifying the target exists; skipped IDs not in the confirmation set or sentinel | "Existing target issues" | Task 16 |

## Strategy Summary

| Strategy | Tasks | Source |
|----------|-------|--------|
| unit | 1, 2, 12, 13, 14, 15, 16, 17, 18, 19 | detected (high) |
| integration | 3, 4, 5, 6, 7, 8, 9, 10, 11, 20 | detected (medium) for 3-11; Task 20 is a live run |

⚠ Medium-confidence assignments:
- Tasks 3-11: strategy=integration (detected, medium confidence). The detector keys on adapter files that wrap external CLIs (`br`, `gh`), but every one of these tasks tests through stubbed `_runBr` / `_scanRaw` or the github replay transport (`replayExec`), with no live infrastructure. Their suites run in default `npm test`. The live surfaces are Task 17's `tests/evals/beads-live/beads.conformance.test.mjs`, which needs a real `br`, and Task 20, which needs the fixture organization. Confirm before implementing that the adapter tasks need no live infrastructure.

```
Strategy Distribution:
  unit        · 10 tasks  (source: detected/high)    — no external infra needed
  integration · 10 tasks  (source: detected/medium)  — Tasks 3-11 stubbed/replayed (no infra); Task 20 requires: GitHub adev-fixtures org + fine-grained token, br
```

## Test Infrastructure Requirements

> These requirements must be satisfied before integration/infrastructure tests can run.
> Tasks without these prerequisites will produce setup errors, not test failures.
> **Never record actual credential values in plan output or spec files — env var names only.**

### External Systems

| System | Required By | Strategy |
|--------|-------------|----------|
| `br` (beads_rust) ≥ `MIN_BR_VERSION` (0.2.19; 0.7.6 verified locally) on `PATH` | Task 17 (`tests/evals/beads-live/beads.conformance.test.mjs`), Task 20 (scratch `fxt` board) | unit (opt-in evals bucket), integration |
| GitHub organization `adev-fixtures`, a throwaway repository, and a scratch Projects v2 board set up with `adev issues github setup --yes` | Task 20 | integration |
| `gh` CLI | Task 20 (only through the adapter's transport) | integration |

### Credentials / Environment Variables

| Variable | Required For | Where to Get It |
|----------|-------------|-----------------|
| `GH_TOKEN` | Task 20: GitHub target of the end-to-end migration | Fine-grained personal access token, resource owner `adev-fixtures`, only the fixture repository, Issues read/write, Projects read/write (`docs/troubleshooting.md` "Recording the GitHub conformance fixtures", step 2). Read with `read -s GH_TOKEN && export GH_TOKEN`; never the operator's own `gh` login; delete the token afterwards |

### Pre-Provisioned State

- [ ] `br` installed and on `PATH` on the machine running `npm run test:evals` (Task 17) and Task 20
- [ ] `adev-fixtures` organization with the `Epic` issue type and the fixture repository (troubleshooting step 1)
- [ ] Fine-grained fixture token as above, held by the operator (Task 20 only)

### CI Configuration

These suites are excluded from the default `npm test` run. To execute:
```bash
npm run test:evals    # includes tests/evals/beads-live/beads.conformance.test.mjs; fails loudly without br
```
Task 20 is never run in CI or by an agent: the operator runs it by hand with the fixture token.

> **Local runs:** the fixture token is read into the shell with `read -s`, never written to a file. No `.env.test` is needed for this plan.

### Unresolved Requirements

| Task | Issue | Action Required |
|------|-------|-----------------|
| Task 17 | CI installs no `br`, so the live beads conformance runner runs only where an operator has `br`. Adding a `br` install step to `.github/workflows/ci.yml` adds an external tool to CI, which the constitution lists under "Adding external dependencies" (requires human approval). It is deliberately not planned | Operator decides whether to add a CI `br` install in a separate, approved change; until then, run `npm run test:evals` before merging |

## Tasks

Test command for a single suite: `node --test <path>`. Full gate: `npm test`. Every commit carries the trailers:

```
Spec: .context-index/specs/cross-cutting/issue-identity.spec.md
Plan-task: <N>
```

Tasks that implement an amendment add a second `Spec:` line naming that amendment. Branch for the whole plan: `feat/task-management/issue-identity`.

**Test helpers the snippets use.** Each helper is created by the first task that needs it, in the suite file named here, and extended by later tasks in that file. None goes in `tests/helpers.mjs`.
- `seededJson(board)` / `jsonManager()` / `issue(id, fields)`: Task 3, top of `tests/issues/json-identity.test.mjs`. Writes `.context-index/manifest.yaml` and `.context-index/tasks/tasks.json` under `createTempDir()`, as `json.conformance.test.mjs` does.
- `stubbedAdapter(records, { createId, show, warn })`: Task 5, top of `tests/issues/beads-identity.test.mjs`, following `tests/issues/beads-adapter.test.mjs:28-50`. It is a `BeadsAdapter` whose `_scanRaw` returns `records` and whose `_runBr` records argv in `_runBrCalls`. It answers `create … --json` with `{ id: createId }` and `show … --json` with `show`. Task 7.2 adds `createId`, Task 6 adds `show`, Task 8 adds `warn`, and `argAfter(argv, flag)` (the element after `flag`) is added in Task 7.1.
- `stubbedAdapterWithSidecar(records, map, { epics }, stubOpts)` (`stubOpts` as for `stubbedAdapter`), `rerunOn(dir, records)` and `boardAfterWrites()`: Task 9, same file. They are `stubbedAdapter` plus a temp project with `.context-index/tasks/.beads-map.json` and, when `epics` is given, a `tasks.json` holding only epics. `boardAfterWrites()` is a method on the returned adapter (`a.boardAfterWrites()`) and applies the recorded `update --agent-context` / `create` calls to `records`.
- `migrateFixture({ source, target, sourceIssues, extraSource, sourceBoard, targetBoard })` (`extraSource` is appended to `sourceIssues`) (with `run(argv)`, `runCli(argv)`, `writes()`, `br`), `resumedFixture`, `jsonIssue` and `readJsonBoard`: Task 12, top of `tests/lib/cli-issues-migrate-identity.test.mjs`. They drive `run()` from `lib/cli/issues-migrate.mjs` with a temp json board and a fake `br` built on `stubbedAdapter`'s recorder. `br.created(sourceId)` returns the create argv whose aliases start with `sourceId`, and `br.idFor(sourceId)` returns its assigned id. Task 15 moves these into `tests/lib/migrate-fixtures.mjs` so its github cases can share them.
- `beadsToGithub(records, { target, existingIssues })` and `jsonToGithub(issues, opts)` (with `run`, `legacyWritten(sourceId)`, `bodyWritten(sourceId)`, `targetIdFor(sourceId)`, `subIssueParentOf(sourceId)`, `blockedByOf(sourceId)`, each read from the recorded mutations), plus `ghItem(n, legacy)`; `jsonIssue` is imported from Task 12's suite: Task 14, top of `tests/issues/github/migrate-identity.test.mjs`, extending `tests/issues/github/fixtures/migrate.mjs` (`seedBeadsBoard`, `seedJsonBoard`, `migrateFx`) and `replayExec`. Task 16 adds `existingIssues`, which serves the issue lookup for those numbers.
- `githubManager(fixtures)` and `task(n, { legacy })`: Task 10, from `tests/issues/conformance/github-differences.test.mjs:47-58` and `tests/issues/github/fixtures/writes.mjs`; Task 10 adds the `legacy` option to the item builder.

### Task 1: Shared identity module [specialist: none]

**Charter capability:** Legacy ID Compatibility; GitHub Canonical IDs
**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Create: `lib/issues/identity.mjs`
- Modify: `lib/issues/id-utils.mjs:33` (export `isAdevLegacyId`)
- Modify: `lib/issues/github/migrate.mjs:20-52` (import `echoValue` from `../identity.mjs` and re-export it; delete the local copy and its `ECHO_LIMIT` / `CONTROL_CHARS`)
- Test: `tests/issues/identity.test.mjs`

**Tests:** create `tests/issues/identity.test.mjs` (behaviors BEH-3, BEH-8 alias validation, BEH-11)

**Context to load:**
- `lib/issues/id-utils.mjs:140-230` (`parseId`, `isLegacySourceId`)
- `lib/issues/github/migrate.mjs:20-52`

**Exports** (module JSDoc lists the consumers; this resolves identity WR-1). Consumers: json, beads and github adapters' `get`, `update`, `close`, `claim`, `release`, `addDependency`, `walkTree`, `updateEpic` and create-time `parent_id`; the migration verb's already-migrated check; `adev issues show|update|close|claim|release|dep` through those methods.
- `isIssueId(value)`: `parseId(value)?.github === true || isLegacySourceId(value)`
- `isAdevLegacyId(value)` re-exported from id-utils
- `resolveIssueId(input, items)`: `items` is `[{ id, aliases }]`. It returns the item with `id === input`, else the single item whose `aliases` contains `input`, else `null`. Two or more alias holders throw `AMBIGUOUS_ALIAS` (`err.ids` = matching IDs; message passes the input and IDs through `echoValue`). Exact match only: no trim, no case folding.
- `notFound(input)`: builds the `NOT_FOUND` error with `echoValue(input)`, for mutating callers
- `assertAliases(aliases, sourceId)`: every element passes `isLegacySourceId`, else throws `INVALID_ALIAS` naming `echoValue(sourceId)`; it never trims, escapes or drops
- `normalizeAliases(list)`: order-preserving de-duplication
- `readAliases(raw)`: tolerant read (design decision 5); a non-array gives `[]`, and failing elements are dropped
- `echoValue(value)`: truncate to 80 input characters plus `…`, then escape control characters as `\uXXXX` (design decision 1)

- [ ] **Write failing test**

```javascript
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveIssueId, isIssueId, assertAliases, normalizeAliases, readAliases, echoValue } from "../../lib/issues/identity.mjs";
import { isLegacySourceId } from "../../lib/issues/id-utils.mjs";

test("isIssueId accepts every backend's ID and rejects references (BEH-11)", () => {
  for (const v of ["fde-3n6g", "adev-plugin-j7pq.3", "issue-x7k2m9", "gh-12", "gh-owner.repo.3"]) assert.equal(isIssueId(v), true, v);
  for (const v of ["12", "fde-kit#108", "https://github.com/o/r/issues/1", "a b", "a\nb", "\u001b[31mx"]) assert.equal(isIssueId(v), false, v);
  assert.equal(isLegacySourceId("gh-12"), false);
  assert.equal(isLegacySourceId("12"), false);
});

test("resolveIssueId: ID wins, then alias, else null; shared alias is AMBIGUOUS_ALIAS (BEH-3)", () => {
  const items = [{ id: "fde-1", aliases: ["issue-a"] }, { id: "issue-a", aliases: [] }, { id: "fde-2", aliases: ["issue-z"] }, { id: "fde-3", aliases: ["issue-z"] }];
  assert.equal(resolveIssueId("issue-a", items).id, "issue-a");
  assert.equal(resolveIssueId("fde-1", items).id, "fde-1");
  assert.equal(resolveIssueId("nope", items), null);
  assert.throws(() => resolveIssueId("issue-z", items), (e) => e.code === "AMBIGUOUS_ALIAS" && e.ids.join() === "fde-2,fde-3");
});

test("assertAliases refuses the whole item and names the source ID (BEH-8)", () => {
  for (const bad of ["a b", "a\nb", "-x", "gh-3", "123", "a\u0007"]) {
    assert.throws(() => assertAliases(["ok-1", bad], "fde-9"), (e) => e.code === "INVALID_ALIAS" && e.message.includes("fde-9"));
  }
  assert.deepEqual(normalizeAliases(["a-1", "b-2", "a-1"]), ["a-1", "b-2"]);
  assert.deepEqual(readAliases("x"), []);
  assert.deepEqual(readAliases(["ok-1", "bad one", 7]), ["ok-1"]);
});

test("echoValue truncates 80 input characters and escapes control characters (BEH-3)", () => {
  const out = echoValue(`\u001b[31m${"z".repeat(150)}\n`);
  assert.ok(!/[\u0000-\u001f\u007f]/.test(out));
  assert.ok(out.startsWith("\\u001b[31m"));
  assert.ok(out.endsWith("…"));
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/identity.test.mjs`
Expected: FAIL, `Cannot find module '.../lib/issues/identity.mjs'`

- [ ] **Implement**

Create `lib/issues/identity.mjs` with the exports above (Node built-ins only). Errors are `Object.assign(new Error(msg), { code, ids? })`, matching the adapters' style. In `id-utils.mjs`, add `export function isAdevLegacyId(value) { return typeof value === "string" && LEGACY_RE.test(value); }`. In `github/migrate.mjs`, replace the local `echoValue` with `import { echoValue } from "../identity.mjs"; export { echoValue };`, keeping the default export's `echoValue` member.

- [ ] **Verify test passes**

Run: `node --test tests/issues/identity.test.mjs tests/issues/id-utils.test.mjs tests/issues/github/migrate.test.mjs tests/issues/github/migrate-safety.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/identity.mjs lib/issues/id-utils.mjs lib/issues/github/migrate.mjs tests/issues/identity.test.mjs
git commit -m "feat(task-management): add the shared issue identity resolver and predicates"
```

### Task 2: ID predicate consumers use `isIssueId` [specialist: none]

**Charter capability:** GitHub Canonical IDs (session-capture and retro validators); Bridge Coexistence (bugfix-loop eligibility)
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 1
**Files:**
- Modify: `lib/session-capture.mjs:318-338` (`isValidIssueId` imports `isIssueId` from `./issues/identity.mjs` in place of `parseId`; keep the charset pre-check and the degrade-to-charset fallback when the import fails)
- Modify: `lib/retro/issue-id-validation.mjs:14, 40` (`isIssueId` in place of `parseId`; update the header comment's description of the rule)
- Modify: `lib/cli/issues-next.mjs:42-117` (`run()` accepts an optional `manager` for tests, defaulting to `getIssueManager(manifest, projectRoot)`; resolve `--epic <id>` through `manager.get(id)` to the backend ID before `selectNextEligibleBug`; when it resolves to nothing, exit 1 with `NOT_FOUND` naming the input through `echoValue`. **Behavior change:** an unknown `--epic` used to select nothing (exit 0, no bug). Before changing it, grep `skills/`, `lib/` and `scripts/` for `issues next --epic` callers and confirm none relies on the empty result. The callers to check are `skills/bugfix-loop/SKILL.md` and `skills/bugfix-loop/references/steps/step-1-turn-guard.md`. The bugfix loop passes an epic it read from the board.)
- Test: `tests/lib/session-capture-validate.test.mjs`, `tests/lib/retro-issue-id-validation.test.mjs`, `tests/issues/next.test.mjs`

**Tests:** extend `tests/lib/retro-issue-id-validation.test.mjs`, `tests/lib/session-capture-validate.test.mjs` and `tests/issues/next.test.mjs`

**Context to load:**
- `lib/issues/identity.mjs` (Task 1)

- [ ] **Write failing test**

```javascript
// tests/lib/retro-issue-id-validation.test.mjs
for (const id of ["fde-3n6g", "adev-plugin-j7pq.3", "gh-12", "gh-owner.repo.3"]) {
  test(`accepts native backend ID ${id} (BEH-11)`, () => assert.equal(validateIssueId(id).ok, true));
}
for (const bad of ["fde 3n6g", "fde-3n6g\n", "fde-\u00073n6g"]) {
  test(`rejects ${JSON.stringify(bad)}`, () => assert.equal(validateIssueId(bad).ok, false));
}
// tests/lib/session-capture-validate.test.mjs: the same four IDs survive capture of `issue:` / `epic:`; the bad ones are dropped
// tests/issues/next.test.mjs: run() with an injected stub manager whose get("issue-old") returns { id: "fde-pj4r" }
// and whose list() holds bugs fde-pj4r.1 and fde-x.2: `--epic issue-old` selects fde-pj4r.1;
// get() returning null makes `--epic gone-1` exit 1 with NOT_FOUND. The stub keeps this task independent of Tasks 4-6.
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/retro-issue-id-validation.test.mjs tests/lib/session-capture-validate.test.mjs tests/issues/next.test.mjs`
Expected: FAIL, `fde-3n6g` reported `unrecognized` (`parseId` returns null)

- [ ] **Implement**

Swap the predicate in both validators, and resolve `--epic` in `issues-next.mjs` as listed under Files.

- [ ] **Verify test passes**

Run: `node --test tests/lib/retro-issue-id-validation.test.mjs tests/lib/session-capture-validate.test.mjs tests/issues/next.test.mjs tests/lib/session-capture-detect.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/session-capture.mjs lib/retro/issue-id-validation.mjs lib/cli/issues-next.mjs tests/lib/retro-issue-id-validation.test.mjs tests/lib/session-capture-validate.test.mjs tests/issues/next.test.mjs
git commit -m "feat(task-management): accept native backend IDs in session capture, retro and next --epic"
```

### Task 3: Issue records carry `aliases` and `external_ref` (json) [specialist: none]

**Charter capability:** Issue CRUD
**Strategy:** integration (source: detected, confidence: medium). Tests run on temp json boards, with no external infrastructure.
**Infra requirements:** none. Temp json boards under `createTempDir()`; no external system.
**Depends on:** Task 1
**Files:**
- Modify: `lib/issues/interface.mjs:10-35` (typedef: `aliases: string[]`, `external_ref: string`; `legacy_id` documented as the github create-input form of a one-element alias list)
- Modify: `lib/issues/interface.mjs:380-490` (`validateIssue`: `aliases: normalizeAliases(data.aliases ?? [])`, validated with `assertAliases(aliases, data.legacy_id ?? data.id ?? "(new)")`; `external_ref: typeof data.external_ref === "string" ? data.external_ref : ""`)
- Modify: `lib/issues/json-adapter.mjs:793-900, 1120-1160` (persist both fields on create; accept `aliases` (validated) and `external_ref` on `update`; on read, report `aliases` = stored `aliases` via `readAliases`, then a stored `legacy_id` and any `original_id: <id>` notes marker that passes `isLegacySourceId`, de-duplicated; never rewrite the file on read)
- Test: `tests/issues/json-identity.test.mjs`

**Tests:** create `tests/issues/json-identity.test.mjs` (BEH-1 json, BEH-8 json, BEH-14)

**Context to load:**
- `lib/cli/issues-migrate.mjs:505-520` (`original_id:` marker format)

- [ ] **Write failing test**

```javascript
test("an existing json board reads with unchanged IDs and empty aliases (BEH-14)", async () => {
  const m = seededJson({ issues: [{ id: "issue-7", title: "t", status: "open", priority: 2, type: "task", dependencies: [] }] });
  const [issue] = await m.list();
  assert.equal(issue.id, "issue-7");
  assert.deepEqual(issue.aliases, []);
  assert.equal(issue.external_ref, "");
});
test("create with aliases and external_ref, re-read, resolve by alias (WR-2, adapters WR-1)", async () => {
  const m = jsonManager();
  const c = await m.create({ title: "t", aliases: ["fde-3n6g"], external_ref: "owner/repo#12" });
  const r = await m.get(c.id);
  assert.deepEqual(r.aliases, ["fde-3n6g"]);
  assert.equal(r.external_ref, "owner/repo#12");
});
test("an original_id notes marker from an earlier beads migration reads as an alias (RI-3)", async () => {
  const m = seededJson({ issues: [{ id: "issue-8", title: "t", notes: "original_id: fde-pj4r.20", status: "open", priority: 2, type: "task", dependencies: [] }] });
  assert.deepEqual((await m.get("issue-8")).aliases, ["fde-pj4r.20"]);
});
test("an invalid alias refuses the item with INVALID_ALIAS and writes nothing (BEH-8)", async () => {
  const m = jsonManager();
  await assert.rejects(m.create({ title: "t", aliases: ["bad one"], legacy_id: "src-1" }), { code: "INVALID_ALIAS" });
  assert.deepEqual(await m.list(), []);
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/json-identity.test.mjs`
Expected: FAIL, `issue.aliases` is `undefined`

- [ ] **Implement**

Make the typedef, `validateIssue` and json-adapter changes listed under Files. `get(c.id)` still matches by exact `id` here; resolution by alias arrives in Task 4, which extends this suite.

- [ ] **Verify test passes**

Run: `node --test tests/issues/json-identity.test.mjs tests/issues/conformance/json.conformance.test.mjs tests/issues/unified-create.test.mjs tests/issues/json-adapter-internals.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/interface.mjs lib/issues/json-adapter.mjs tests/issues/json-identity.test.mjs
git commit -m "feat(task-management): give json issue records aliases and external_ref"
```

### Task 4: json lookups through the shared resolver [specialist: none]

**Charter capability:** Issue CRUD; Tree Walking
**Strategy:** integration (source: detected, confidence: medium). Temp json boards only.
**Infra requirements:** none. Temp json boards under `createTempDir()`; no external system.
**Depends on:** Task 3
**Files:**
- Modify: `lib/issues/json-adapter.mjs:820-1239` (`get` returns `resolveIssueId(input, issues ∪ epics)` or `null`; `update`, `claim`, `release`, `close`, `updateEpic`, `addDependency` (both ends) and create-time `parent_id` resolve first, then operate on the resolved record's `id`, and throw `notFound(input)` on `null`; `walkTree` resolves its root first; reads report `parent_id`, `epicId` and `dependencies` that name an alias by the target's ID, and leave unresolved links as stored)
- Test: `tests/issues/json-identity.test.mjs`

**Tests:** extend `tests/issues/json-identity.test.mjs` (BEH-3, BEH-5)

**Context to load:**
- `lib/issues/identity.mjs` (Task 1)

- [ ] **Write failing test**

```javascript
test("every verb accepts an alias; no match: get() null, mutations NOT_FOUND (BEH-3)", async () => {
  const m = seededJson({ issues: [issue("issue-1", { aliases: ["fde-1"] }), issue("issue-2", { aliases: [] })] });
  assert.equal((await m.get("fde-1")).id, "issue-1");
  await m.update("fde-1", { title: "renamed" });
  await m.claim("fde-1", "agent-a");
  await m.release("fde-1", "agent-a");
  await m.addDependency("issue-2", "fde-1");
  assert.equal(await m.get("missing-9"), null);
  for (const call of [() => m.update("missing-9", {}), () => m.close("missing-9", "r"), () => m.claim("missing-9", "a")]) {
    await assert.rejects(call(), { code: "NOT_FOUND" });
  }
});
test("a link stored as an alias is reported by the target's ID (BEH-5)", async () => {
  const m = seededJson({ issues: [issue("issue-1", { aliases: ["fde-1"] }), issue("issue-2", { parent_id: "fde-1", dependencies: ["fde-1", "gone-1"] })] });
  const c = await m.get("issue-2");
  assert.equal(c.parent_id, "issue-1");
  assert.deepEqual(c.dependencies, ["issue-1", "gone-1"]);
});
test("an alias on two items is AMBIGUOUS_ALIAS from get() and from mutations", async () => {
  const m = seededJson({ issues: [issue("issue-1", { aliases: ["fde-1"] }), issue("issue-2", { aliases: ["fde-1"] })] });
  await assert.rejects(m.get("fde-1"), { code: "AMBIGUOUS_ALIAS" });
  await assert.rejects(m.update("fde-1", {}), { code: "AMBIGUOUS_ALIAS" });
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/json-identity.test.mjs`
Expected: FAIL, `get("fde-1")` returns `null`

- [ ] **Implement**

Replace every `find((i) => i.id === id)` / `findIndex` lookup site in `json-adapter.mjs` with one internal `_lookup(board, input)` that calls `resolveIssueId` over issues and epics (the alias view from Task 3's read path). Keep the existing per-method error codes for other failures (`PARENT_NOT_FOUND` stays the code for an unresolvable create-time parent).

- [ ] **Verify test passes**

Run: `node --test tests/issues/json-identity.test.mjs tests/issues/conformance/json.conformance.test.mjs tests/issues/claim.test.mjs tests/issues/claim-ttl.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/json-adapter.mjs tests/issues/json-identity.test.mjs
git commit -m "feat(task-management): resolve json issue lookups through the shared resolver"
```

### Task 5: Beads lookup through the shared resolver (BEH-13 aliases) [specialist: none]

**Charter capability:** Beads Backend
**Strategy:** integration (source: detected, confidence: medium). Stubbed `_runBr` / `_scanRaw`; `br` is never spawned.
**Infra requirements:** none. Temp directories and stubbed `_runBr` / `_scanRaw`; `br` is not required.
**Depends on:** Task 1
**Files:**
- Modify: `lib/issues/beads-adapter.mjs:340-400` (new `_aliasesOf(item, brIds)`: `readAliases(meta.aliases)` and, when the whole `external_ref` passes `isAdevLegacyId` and `isLegacySourceId` and equals no br id on the board (design decision 3), that value first; `_resolve(input, items)` builds `[{ id: br id, aliases }]` and calls `resolveIssueId`, then throws `notFound(input)` on `null`; `external_ref` is never consulted except through `_aliasesOf`)
- Test: `tests/issues/beads-identity.test.mjs`

**Tests:** create `tests/issues/beads-identity.test.mjs` (BEH-3, BEH-4, BEH-13; adapters Behavior 21)

**Context to load:**
- `tests/issues/beads-adapter.test.mjs:28-50` (stubbing pattern)

- [ ] **Write failing test**

```javascript
const BOARD = [
  { id: "fxt-1", external_ref: "issue-qlht3q" },
  { id: "fxt-2", external_ref: "https://github.com/acme/board/issues/4" },
  { id: "fxt-3", external_ref: "fde-kit#108" },
  { id: "fxt-4", external_ref: "docs/notes.md" },
  { id: "fxt-5", external_ref: "issue-x7k2m9 see notes" },
  { id: "fxt-6", external_ref: "", agent_context: JSON.stringify({ adev: { aliases: ["epic-2jsdsx", "bad one", 4] } }) },
  { id: "bd-3n6g", external_ref: "" },
  { id: "fxt-7", external_ref: "bd-3n6g" },
];
test("a whole-value adev ID in external_ref resolves; references never do (BEH-4, BEH-13)", () => {
  const a = stubbedAdapter(BOARD);
  assert.equal(a._resolve("issue-qlht3q").id, "fxt-1");
  assert.equal(a._resolve("epic-2jsdsx").id, "fxt-6");
  for (const ref of ["https://github.com/acme/board/issues/4", "fde-kit#108", "docs/notes.md", "issue-x7k2m9", "bad one"]) {
    assert.throws(() => a._resolve(ref), { code: "NOT_FOUND" });
  }
  assert.equal(a._resolve("bd-3n6g").id, "bd-3n6g"); // a bd- reference equal to a br id stays a reference (CON-1)
  assert.equal(a._runBrCalls.filter((c) => c[0] === "update").length, 0); // reads rewrite nothing
});
test("NOT_FOUND echoes an ANSI-bearing input escaped and truncated (identity criterion 7)", async () => {
  const a = stubbedAdapter(BOARD);
  const input = `\u001b[31m${"z".repeat(120)}`;
  await assert.rejects(a.close(input, "r"), (e) => e.code === "NOT_FOUND" && !/\u001b/.test(e.message) && e.message.includes("\\u001b[31m") && e.message.includes("…"));
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/beads-identity.test.mjs`
Expected: FAIL, `_resolve("https://github.com/acme/board/issues/4")` returns `fxt-2`

- [ ] **Implement**

Add `_aliasesOf` and rewrite `_resolve` as listed. The reported `id` does not change in this task (`_toIssue` still uses `external_ref || id`), so existing beads tests keep passing; Task 6 flips the reported ID.

- [ ] **Verify test passes**

Run: `node --test tests/issues/beads-identity.test.mjs tests/issues/beads-adapter.test.mjs tests/lib/issues-beads-adapter.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/beads-adapter.mjs tests/issues/beads-identity.test.mjs
git commit -m "feat(task-management): resolve beads lookups by br id and alias, never by reference"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.spec.md`)

### Task 6: Beads reports native identity, epics by type, edges by br id [specialist: none]

**Charter capability:** Beads Backend; Epic CRUD
**Strategy:** integration (source: detected, confidence: medium). Stubbed `br`.
**Infra requirements:** none. Temp directories and stubbed `_runBr` / `_scanRaw`; `br` is not required.
**Depends on:** Task 5
**Why not split:** the reported `id` flip is one behavior change. Splitting `_toIssue` from `_toEpic` / `_fetchEdges` would report an issue under one ID and its dependencies and epic under the other at an intermediate commit. **Existing tests changed (measured):** 4 in default `npm test`: `tests/issues/beads-adapter.test.mjs` "_toIssue surfaces dependencies resolved to adev ids" (line 107) and the two `_fetchEdges` cases asserting `["issue-2"]` (lines 179, 200), plus the `issue.id === "issue-1"` case at `tests/lib/issues-beads-adapter.test.mjs:141`. The lookup tests ("resolves adev ids from br's external_ref", the 42zv stale-ref case) keep passing, because BEH-13 aliases resolve the same inputs (Task 5). That is under the limit of 8, so the task stays whole.
**Files:**
- Modify: `lib/issues/beads-adapter.mjs:430-500` (`_toIssue` / `_toEpic`: `id` = br id; `aliases` = `_aliasesOf`; `external_ref` = the raw value, or `""` when BEH-13 promoted it (adapters CON-1); `_isLegacyEpic` → `_isEpic` per design decision 4)
- Modify: `lib/issues/beads-adapter.mjs:982-1139` (`_fetchEdges` reports `blocks` edges by br id and drops `adevIdByBrId`; it also returns `parent-child` edges for Task 8; `list` excludes `_isEpic`; `listEpics` includes `_isEpic`; `get(input)` resolves through `_resolve` and returns `null` on no match; `updateEpic` resolves through `_resolve` and requires `_isEpic`; `walkTree` resolves its root to a br id, then prefix-matches br ids)
- Modify: `tests/issues/beads-adapter.test.mjs`, `tests/lib/issues-beads-adapter.test.mjs` (assertions that expected adev IDs as `id`)
- Test: `tests/issues/beads-identity.test.mjs`

**Tests:** extend `tests/issues/beads-identity.test.mjs` (BEH-1, BEH-5, BEH-7; adapters Behaviors 11, 19, 20, Dependencies)

- [ ] **Write failing test**

```javascript
test("list/get/listEpics report br ids, aliases and external_ref separately (BEH-1)", async () => {
  const a = stubbedAdapter(BOARD);
  const byId = Object.fromEntries((await a.list()).map((i) => [i.id, i]));
  assert.deepEqual(byId["fxt-1"].aliases, ["issue-qlht3q"]);
  assert.equal(byId["fxt-1"].external_ref, "");
  assert.equal(byId["fxt-2"].external_ref, "https://github.com/acme/board/issues/4");
  assert.equal((await a.get("issue-qlht3q")).id, "fxt-1");
  assert.equal(await a.get("nope-1"), null);
});
test("br create -t epic with no external_ref is an epic; epic-roadmap.md is not (BEH-7, BD-6)", async () => {
  const a = stubbedAdapter([{ id: "fxt-e", issue_type: "epic" }, { id: "fxt-l", issue_type: "task", external_ref: "epic-old1" }, { id: "fxt-r", issue_type: "task", external_ref: "epic-roadmap.md" }]);
  assert.deepEqual((await a.listEpics()).map((e) => e.id).sort(), ["fxt-e", "fxt-l"]);
  assert.deepEqual((await a.list()).map((i) => i.id), ["fxt-r"]);
});
test("a dependency on a URL-referenced item is reported by its br id (adapters criterion 11)", async () => {
  const a = stubbedAdapter([{ id: "fxt-a", dependency_count: 1 }, { id: "fxt-b", external_ref: "https://x/y" }],
    { show: [{ id: "fxt-a", dependencies: [{ id: "fxt-b", dependency_type: "blocks" }] }] });
  assert.deepEqual((await a.get("fxt-a")).dependencies, ["fxt-b"]);
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/beads-identity.test.mjs`
Expected: FAIL, `byId["fxt-1"]` is undefined (the issue is reported as `issue-qlht3q`)

- [ ] **Implement**

Make the changes listed. Update the existing beads suites' expectations to br ids in the same commit, so the suite stays green.

- [ ] **Verify test passes**

Run: `node --test tests/issues/beads-identity.test.mjs tests/issues/beads-adapter.test.mjs tests/lib/issues-beads-adapter.test.mjs tests/issues/next.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/beads-adapter.mjs tests/issues/beads-identity.test.mjs tests/issues/beads-adapter.test.mjs tests/lib/issues-beads-adapter.test.mjs
git commit -m "feat(task-management): report br ids, aliases and references separately on beads"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.spec.md`)

### Task 7.1: Beads argv guard and update-path aliases and reference [specialist: none]

**Charter capability:** Beads Backend
**Strategy:** integration (source: detected, confidence: medium). Stubbed `br`; argv is asserted.
**Infra requirements:** none. Temp directories and stubbed `_runBr` / `_scanRaw`; `br` is not required.
**Depends on:** Task 6
**Existing tests changed:** none expected. The guard refuses only values that fail `isIssueId`, and no existing test uses such an id. `update` gains two new inputs.
**Files:**
- Modify: `lib/issues/beads-adapter.mjs:280-345, 727-1125` (`_brId(value)`: `isIssueId(value)` or throw `INVALID_ISSUE_ID` with `echoValue(value)`, applied to every id placed in argv by `update`, `claim`, `release`, `close`, `addDependency`, `create --parent`, `updateEpic` and `show`; `update` accepts `aliases` (checked with `assertAliases(aliases, item.id)`, merged through `mergeContext`, never `--force`) and `external_ref` (as one element, `--external-ref=<value>`); `aliases` is added to `CONTEXT_FIELDS`)
- Test: `tests/issues/beads-identity.test.mjs`

**Tests:** extend `tests/issues/beads-identity.test.mjs` (identity BD-2; adapters Alias validation, BD-1, BD-2)

- [ ] **Write failing test**

```javascript
test("an id that fails isIssueId never reaches br argv (identity BD-2, adapters BD-1)", async () => {
  const a = stubbedAdapter([{ id: "--force" }, { id: "fxt-1", dependency_count: 0 }]);
  await assert.rejects(a.close("--force", "r"), { code: "INVALID_ISSUE_ID" });
  await assert.rejects(a.addDependency("fxt-1", "--force"), { code: "INVALID_ISSUE_ID" });
  assert.equal(a._runBrCalls.filter((x) => x[0] !== "list").length, 0);
});
test("update writes aliases into agent_context and a reference as one --external-ref= element", async () => {
  const a = stubbedAdapter([{ id: "fxt-1" }]);
  await a.update("fxt-1", { aliases: ["issue-7"], external_ref: "-owner/repo#12" });
  const upd = a._runBrCalls.find((x) => x[0] === "update");
  assert.ok(upd.includes("--external-ref=-owner/repo#12"));
  assert.equal(upd.includes("--force"), false);
  assert.deepEqual(JSON.parse(argAfter(upd, "--agent-context")).adev.aliases, ["issue-7"]);
});
test("INVALID_ALIAS on update writes nothing (adapters criterion 8)", async () => {
  const a = stubbedAdapter([{ id: "fxt-1" }]);
  for (const bad of ["a b", "-x", "gh-2", "42", "a\u0007"]) {
    await assert.rejects(a.update("fxt-1", { aliases: [bad] }), { code: "INVALID_ALIAS" });
  }
  assert.equal(a._runBrCalls.filter((x) => x[0] !== "list").length, 0);
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/beads-identity.test.mjs`
Expected: FAIL, `close("--force")` reaches `br close --force`

- [ ] **Implement**

Make the changes listed.

- [ ] **Verify test passes**

Run: `node --test tests/issues/beads-identity.test.mjs tests/issues/beads-adapter.test.mjs tests/lib/issues-beads-adapter.test.mjs tests/issues/claim.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/beads-adapter.mjs tests/issues/beads-identity.test.mjs
git commit -m "feat(task-management): guard br argv ids and write beads aliases on update"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.spec.md`)

### Task 7.2: Beads create: br assigns the ID, reference passthrough, aliases on create [specialist: none]

**Charter capability:** Beads Backend; Unified create() API
**Strategy:** integration (source: detected, confidence: medium). Stubbed `br`; argv is asserted.
**Infra requirements:** none. Temp directories and stubbed `_runBr` / `_scanRaw`; `br` is not required. (`claim-parity.test.mjs` is edited here but runs only in `npm run test:evals`, which needs `br`.)
**Depends on:** Task 7.1
**Existing tests changed (measured):** in default `npm test`, 5 `it` blocks in `tests/issues/beads-adapter.test.mjs`. These are "create() honours an explicitly supplied id instead of minting", "create() still mints when no id is supplied", "create() mints when id is an empty string", "preserves a legacy numeric id verbatim", and the `createEpic` `epic-108` case (lines 307-372), plus "mints merge-safe ids that collide with nothing already on the board" in `tests/lib/issues-beads-adapter.test.mjs`, for 6 in all. They become "create() records a supplied id as the first alias" and "create() mints nothing". The five status follow-up tests (lines 28-95) keep passing, because their stub `br create` already answers `{ id: "br-1" }`, which the follow-up now reads. In the opt-in evals bucket, `claim-parity.test.mjs` changes one helper (`brRecords(...).find((i) => i.external_ref === …)` at lines 107 and 114 becomes a lookup by br id) and the 2 assertions at lines 580 and 599 that expect `issue-1`.
**Files:**
- Modify: `lib/issues/beads-adapter.mjs:405-425` (delete `_nextId`; drop the `mintFlatId` import if unused)
- Modify: `lib/issues/beads-adapter.mjs:669-725, 1045-1075` (`create` / `createEpic`: an `id` supplied by the caller becomes the first alias and is never passed to `br`; no `--external-ref` unless `issue.external_ref !== ""`, then `--external-ref=<value>`; `aliases` checked with `assertAliases(aliases, aliases[0] ?? title)` before any `br` call and written as `agent_context.adev.aliases` through `contextFrom`; the new br id is parsed from `br create --json` stdout and used for the status follow-up instead of an `external_ref` scan; the issue is returned with `id` = br id)
- Modify: `tests/issues/beads-adapter.test.mjs`, `tests/lib/issues-beads-adapter.test.mjs`, `tests/evals/beads-live/claim-parity.test.mjs` (the tests listed above)
- Test: `tests/issues/beads-identity.test.mjs`

**Tests:** extend `tests/issues/beads-identity.test.mjs` (BEH-2, BEH-8; adapters Behaviors 8, 13b, 25, Alias validation)

- [ ] **Write failing test**

```javascript
test("create mints nothing and sends no --external-ref without a reference (BEH-2)", async () => {
  const a = stubbedAdapter([], { createId: "fxt-9" });
  const c = await a.create({ title: "t" });
  const argv = a._runBrCalls.find((x) => x[0] === "create");
  assert.equal(argv.some((t) => t.startsWith("--external-ref")), false);
  assert.equal(c.id, "fxt-9");
});
test("a reference travels as one --external-ref=<value> element, unchanged (BEH-2, BD-2)", async () => {
  const a = stubbedAdapter([], { createId: "fxt-9" });
  await a.create({ title: "t", external_ref: "-owner/repo#12" });
  assert.ok(a._runBrCalls.find((x) => x[0] === "create").includes("--external-ref=-owner/repo#12"));
});
test("a migration create records the source ID as the first alias (adapters criterion 3)", async () => {
  const a = stubbedAdapter([], { createId: "fxt-9" });
  const c = await a.create({ title: "t", aliases: ["issue-7", "issue-old"] });
  const ctx = JSON.parse(argAfter(a._runBrCalls.find((x) => x[0] === "create"), "--agent-context"));
  assert.deepEqual(ctx.adev.aliases, ["issue-7", "issue-old"]);
  assert.equal(c.id, "fxt-9");
});
test("createEpic passes no adev ID and records a supplied one as an alias (Behavior 13b)", async () => {
  const a = stubbedAdapter([], { createId: "fxt-e" });
  const e = await a.createEpic({ title: "t", id: "epic-108" });
  const argv = a._runBrCalls.find((x) => x[0] === "create");
  assert.equal(argv.some((t) => t.includes("epic-108") && !t.startsWith("{")), false);
  assert.equal(e.id, "fxt-e");
});
test("INVALID_ALIAS on create writes nothing (adapters criterion 8)", async () => {
  const a = stubbedAdapter([]);
  for (const bad of ["a b", "-x", "gh-2", "42", "a\u0007"]) {
    await assert.rejects(a.create({ title: "t", aliases: [bad] }), { code: "INVALID_ALIAS" });
  }
  assert.equal(a._runBrCalls.filter((x) => x[0] !== "list").length, 0);
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/beads-identity.test.mjs`
Expected: FAIL, the create argv contains `--external-ref` with a minted `issue-…`

- [ ] **Implement**

Make the changes listed, and update the 6 default-bucket tests and the evals helper in the same commit. The commit body states the base rows this retires: "ID minting", the Task Map "ID mapping", and "Tiered child ids (Known non-parity, beads)", which now reads "a child's ID is br's dotted id" (adapters CON-3, RI-2).

- [ ] **Verify test passes**

Run: `node --test tests/issues/beads-identity.test.mjs tests/issues/beads-adapter.test.mjs tests/lib/issues-beads-adapter.test.mjs tests/issues/claim.test.mjs`
Expected: PASS. Where `br` is installed, also run `node --test tests/evals/beads-live/claim-parity.test.mjs`.

- [ ] **Commit**

```bash
git add lib/issues/beads-adapter.mjs tests/issues/beads-identity.test.mjs tests/issues/beads-adapter.test.mjs tests/lib/issues-beads-adapter.test.mjs tests/evals/beads-live/claim-parity.test.mjs
git commit -m "feat(task-management): let br assign beads IDs and keep adev IDs out of external_ref"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.spec.md`)

### Task 8: Beads native parents and `PARENT_LINK_CONFLICT` [specialist: none]

**Charter capability:** Beads Backend; Tree Walking
**Strategy:** integration (source: detected, confidence: medium). Stubbed `br`.
**Infra requirements:** none. Temp directories and stubbed `_runBr` / `_scanRaw`; `br` is not required.
**Depends on:** Task 7.2
**Files:**
- Modify: `lib/issues/beads-adapter.mjs:187-200, 436-470, 982-1010, 1123-1139` (constructor option `warn` (default `console.error`); `_toIssue` takes `parent_id` from the native `parent-child` edge returned by `_fetchEdges`, falling back to `agent_context.adev.parent_id` resolved through `_resolve` only when no edge exists (design decision 9); on disagreement, emit `warning: PARENT_LINK_CONFLICT <child>: native parent <a> overrides agent_context parent <b>` with all three values passed through `echoValue`, once per child per read; `create` keeps writing `agent_context.adev.parent_id` and also passes `--parent <br id>`)
- Test: `tests/issues/beads-identity.test.mjs`

**Tests:** extend `tests/issues/beads-identity.test.mjs` (BEH-6; adapters Behavior 20 parent mapping)

- [ ] **Write failing test**

```javascript
test("a br --parent child reports its parent; a conflicting agent_context parent warns (BEH-6)", async () => {
  const warnings = [];
  const a = stubbedAdapter([
    { id: "fxt-p", issue_type: "epic" }, { id: "fxt-q" },
    { id: "fxt-p.1", dependency_count: 1, agent_context: JSON.stringify({ adev: { parent_id: "fxt-q" } }) },
    { id: "fxt-p.2", dependency_count: 1 },
  ], { show: [
    { id: "fxt-p.1", dependencies: [{ id: "fxt-p", dependency_type: "parent-child" }] },
    { id: "fxt-p.2", dependencies: [{ id: "fxt-p", dependency_type: "parent-child" }] },
  ], warn: (m) => warnings.push(m) });
  const byId = Object.fromEntries((await a.list()).map((i) => [i.id, i]));
  assert.equal(byId["fxt-p.2"].parent_id, "fxt-p");
  assert.equal(byId["fxt-p.1"].parent_id, "fxt-p");
  assert.deepEqual(warnings.filter((w) => w.includes("PARENT_LINK_CONFLICT")).length, 1);
  assert.ok(warnings[0].includes("fxt-p.1"));
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/beads-identity.test.mjs`
Expected: FAIL, `byId["fxt-p.2"].parent_id` is `undefined`

- [ ] **Implement**

Make the changes listed. The commit body records the full Behavior 20 mapping as implemented, including `affected_modules`, `parent_id` (written as a fallback, read only without a native edge) and `pre_claim_status` (adapters CON-2, RI-1).

- [ ] **Verify test passes**

Run: `node --test tests/issues/beads-identity.test.mjs tests/issues/beads-adapter.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/beads-adapter.mjs tests/issues/beads-identity.test.mjs
git commit -m "feat(task-management): read native br parent edges and warn on a conflicting agent_context parent"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.spec.md`)

### Task 9: Beads legacy sidecar fold onto aliases [specialist: none]

**Charter capability:** Beads Backend
**Strategy:** integration (source: detected, confidence: medium). Stubbed `br` plus temp sidecar files.
**Infra requirements:** none. Temp directories and stubbed `_runBr` / `_scanRaw`; `br` is not required.
**Depends on:** Task 7.2
**Files:**
- Modify: `lib/issues/beads-adapter.mjs:500-660` (`_ensureMigrated`: the "already migrated" set is every alias on the board, `_aliasesOf` included, not `external_ref`; a map entry is replayed as `br update <br id> --agent-context <merge>` with its adev ID prepended to `agent_context.adev.aliases`, never `--external-ref`; a legacy epic is created with `--type epic` and `aliases: [epic.id]`, located afterwards by the br id from `br create --json`; each entry is checked with `assertAliases`; a refused entry is recorded with `INVALID_ALIAS` and the fold continues; `.beads-map.json` is renamed only when every entry was replayed or skipped, otherwise it stays and `BEADS_LEGACY_MIGRATION_FAILED` names the refused IDs (adapters BD-5))
- Modify: `tests/lib/issues-beads-adapter.test.mjs` (legacy fold expectations)
- Test: `tests/issues/beads-identity.test.mjs`

**Tests:** extend `tests/issues/beads-identity.test.mjs` (adapters Behavior 26)

- [ ] **Write failing test**

```javascript
test("a .beads-map.json entry becomes the first alias; a second run writes nothing (adapters criterion 7)", () => {
  const { a, dir } = stubbedAdapterWithSidecar([{ id: "fxt-1", agent_context: JSON.stringify({ adev: { aliases: ["x-1"] } }) }], { "issue-5": { beadsId: "fxt-1" } });
  a._ensureMigrated();
  const upd = a._runBrCalls.find((c) => c[0] === "update");
  assert.equal(upd.some((t) => t.startsWith("--external-ref")), false);
  assert.deepEqual(JSON.parse(argAfter(upd, "--agent-context")).adev.aliases, ["issue-5", "x-1"]);
  const again = rerunOn(dir, a.boardAfterWrites());
  again._ensureMigrated();
  assert.equal(again._runBrCalls.filter((c) => c[0] !== "list").length, 0);
});
test("a legacy tasks.json epic is re-created as a native epic with its epic-N ID as first alias (adapters criterion 7)", () => {
  const { a, dir } = stubbedAdapterWithSidecar([], {}, { epics: [{ id: "epic-3", title: "adev-fixture: e", status: "open" }] }, { createId: "fxt-e" });
  a._ensureMigrated();
  const create = a._runBrCalls.find((c) => c[0] === "create");
  assert.equal(argAfter(create, "--type"), "epic");
  assert.equal(create.some((t) => t.startsWith("--external-ref")), false);
  assert.deepEqual(JSON.parse(argAfter(create, "--agent-context")).adev.aliases, ["epic-3"]);
  const again = rerunOn(dir, a.boardAfterWrites());
  again._ensureMigrated();
  assert.equal(again._runBrCalls.filter((c) => c[0] !== "list").length, 0);
});
test("an INVALID_ALIAS entry does not stop the fold and keeps the sidecar (BD-5)", () => {
  const { a, mapPath } = stubbedAdapterWithSidecar([{ id: "fxt-1" }, { id: "fxt-2" }], { "bad one": { beadsId: "fxt-1" }, "issue-6": { beadsId: "fxt-2" } });
  assert.throws(() => a._ensureMigrated(), (e) => e.code === "BEADS_LEGACY_MIGRATION_FAILED" && e.message.includes("INVALID_ALIAS"));
  assert.ok(existsSync(mapPath));
  assert.equal(a._runBrCalls.filter((c) => c[0] === "update").length, 1);
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/beads-identity.test.mjs`
Expected: FAIL, the update argv carries `--external-ref issue-5`

- [ ] **Implement**

Make the changes listed.

- [ ] **Verify test passes**

Run: `node --test tests/issues/beads-identity.test.mjs tests/lib/issues-beads-adapter.test.mjs tests/issues/read-only-sentinel.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/beads-adapter.mjs tests/issues/beads-identity.test.mjs tests/lib/issues-beads-adapter.test.mjs
git commit -m "feat(task-management): fold legacy beads sidecars into aliases instead of external_ref"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-adapters-rev-4-native-identity.spec.md`)

### Task 10: GitHub `Legacy ID` as an alias list [specialist: none]

**Charter capability:** GitHub Board Backend; Migration to GitHub
**Strategy:** integration (source: detected, confidence: medium). Hand-built replay fixtures; no network.
**Infra requirements:** none. The github replay transport (`replayExec`) serves hand-built fixtures; no `gh`, token or network.
**Depends on:** Task 1
**Files:**
- Modify: `lib/issues/github/decode.mjs:105` (the `legacy_id` predicate splits on single spaces and requires every element to pass `isLegacySourceId`; an empty element from a double or edge space fails; the decoder exposes `aliases` = the element list)
- Modify: `lib/issues/github/board-read.mjs:166` (entries carry `legacyIds` = parsed list next to `legacyText`)
- Modify: `lib/issues/github-adapter.mjs:78, 455-470, 1110-1115` (reported issues carry `aliases` = `legacyIds` and `external_ref: ""` (the body is `notes`, never parsed); `_resolve` matches an old ID against any element; create input `aliases` (validated with `assertAliases`) is joined with single spaces into the `legacy_id` slot, and a lone `legacy_id` input is accepted as a one-element list)
- Test: `tests/issues/github/legacy-id-list.test.mjs`

**Tests:** create `tests/issues/github/legacy-id-list.test.mjs` (BEH-1 github, BEH-12)

**Context to load:**
- `tests/issues/github/fixtures/board.mjs` (`buildBoard`), `tests/issues/github/replay-transport.mjs`

- [ ] **Write failing test**

```javascript
test("a Legacy ID of `fde-3n6g issue-qlht3q` decodes as two aliases and resolves by either (BEH-12)", async () => {
  const { manager } = githubManager(buildBoard([task(1, { legacy: "fde-3n6g issue-qlht3q" }), task(2, { legacy: "issue-old1" })]));
  assert.deepEqual((await manager.get("gh-1")).aliases, ["fde-3n6g", "issue-qlht3q"]);
  assert.equal((await manager.get("issue-qlht3q")).id, "gh-1");
  assert.equal((await manager.get("fde-3n6g")).id, "gh-1");
  assert.equal((await manager.get("issue-old1")).id, "gh-2");
});
test("create with an alias failing the predicate refuses with INVALID_ALIAS before any mutation (BEH-8)", async () => {
  const { manager, exec } = githubManager(buildBoard([]));
  await assert.rejects(manager.create({ title: "adev-fixture: t", aliases: ["fde-1", "bad one"] }), { code: "INVALID_ALIAS" });
  assert.equal(exec.calls.filter((c) => /^mutation/.test(c.query)).length, 0);
});
test("an element failing the alias predicate fails the read with GITHUB_INVALID_FIELD_VALUE", async () => {
  for (const bad of ["fde-1  issue-2", "fde-1 gh-3", "fde-1 42", " fde-1"]) {
    const { manager } = githubManager(buildBoard([task(1, { legacy: bad })]));
    await assert.rejects(manager.get("gh-1"), { code: "GITHUB_INVALID_FIELD_VALUE" });
  }
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/github/legacy-id-list.test.mjs`
Expected: FAIL, `GITHUB_INVALID_FIELD_VALUE` for `fde-3n6g issue-qlht3q` (whole value fails `isLegacySourceId`)

- [ ] **Implement**

Make the changes listed. The commit body notes that `decode.mjs:105` already used `isLegacySourceId` before this change (migration RI-1); the change is per-element application.

- [ ] **Verify test passes**

Run: `node --test tests/issues/github/legacy-id-list.test.mjs tests/issues/github/decode.test.mjs tests/issues/github/adapter-read.test.mjs tests/issues/github/adapter-create.test.mjs tests/issues/conformance/github.conformance.test.mjs`
Expected: PASS (recorded conformance fixtures hold single-value `Legacy ID`s, a one-element list)

- [ ] **Commit**

```bash
git add lib/issues/github/decode.mjs lib/issues/github/board-read.mjs lib/issues/github-adapter.mjs tests/issues/github/legacy-id-list.test.mjs
git commit -m "feat(task-management): read and write the GitHub Legacy ID field as an alias list"
```

### Task 11: GitHub lookup ambiguity is `AMBIGUOUS_ALIAS` [specialist: none]

**Charter capability:** GitHub Board Backend
**Strategy:** integration (source: detected, confidence: medium). Replay fixtures.
**Infra requirements:** none. The github replay transport (`replayExec`) serves hand-built fixtures; no `gh`, token or network.
**Depends on:** Task 10
**Why not split:** this renames one error code at one throw site (`_resolve`), and every test that asserts the old code for a lookup must change with it. Splitting would report two codes for one condition between commits. There are about 13 assertions in 7 files today (`grep -rn GITHUB_AMBIGUOUS_LEGACY_ID tests`); the migration provenance assertions in `tests/issues/github/migrate.test.mjs` keep the old code and are not touched.
**Files:**
- Modify: `lib/issues/github-adapter.mjs:300-330, 440-470` (`_resolve` builds `[{ id, aliases: legacyIds }]` from the board read and calls `resolveIssueId` for non-gh input; ambiguity therefore throws `AMBIGUOUS_ALIAS` with `ids`; `NOT_FOUND` messages pass input through `echoValue`; update the `@throws` JSDoc on `update`, `claim`, `release`)
- Modify: `lib/issues/github/errors.mjs` (document `GITHUB_AMBIGUOUS_LEGACY_ID` as provenance-only; `AMBIGUOUS_ALIAS` is cross-backend and lives in `identity.mjs`)
- Modify: `tests/issues/github/adapter-read.test.mjs`, `tests/issues/github/claim.test.mjs`, `tests/issues/github/adapter-update-close.test.mjs`, `tests/issues/github/eventual-consistency.test.mjs`, `tests/issues/conformance/github-differences.test.mjs` (lookup assertions → `AMBIGUOUS_ALIAS`)
- Test: `tests/issues/github/legacy-id-list.test.mjs`

**Tests:** extend `tests/issues/github/legacy-id-list.test.mjs` (BEH-3 github)

- [ ] **Write failing test**

```javascript
test("an old ID held as an element by two items is AMBIGUOUS_ALIAS from get() and mutations (BEH-3)", async () => {
  const fx = buildBoard([task(1, { legacy: "fde-3n6g issue-a1" }), task(2, { legacy: "issue-a1" })]);
  for (const call of [(m) => m.get("issue-a1"), (m) => m.update("issue-a1", { title: "x" }), (m) => m.claim("issue-a1", "agent-a"), (m) => m.close("issue-a1", "r")]) {
    const { manager } = githubManager(fx);
    await assert.rejects(call(manager), (e) => e.code === "AMBIGUOUS_ALIAS" && e.ids.join() === "gh-1,gh-2");
  }
  const { manager } = githubManager(fx);
  assert.equal(await manager.get("issue-none"), null);
  await assert.rejects(manager.update("issue-none", {}), { code: "NOT_FOUND" });
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/github/legacy-id-list.test.mjs`
Expected: FAIL, code is `GITHUB_AMBIGUOUS_LEGACY_ID`

- [ ] **Implement**

Make the changes listed, and update the listed suites in the same commit.

- [ ] **Verify test passes**

Run: `node --test tests/issues/github/ tests/issues/conformance/`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/github-adapter.mjs lib/issues/github/errors.mjs tests/issues/github/legacy-id-list.test.mjs tests/issues/github/adapter-read.test.mjs tests/issues/github/claim.test.mjs tests/issues/github/adapter-update-close.test.mjs tests/issues/github/eventual-consistency.test.mjs tests/issues/conformance/github-differences.test.mjs
git commit -m "feat(task-management): report GitHub old-ID lookup ambiguity as AMBIGUOUS_ALIAS"
```

### Task 12: Migration identity on json ↔ beads; already-migrated by alias [specialist: none]

**Charter capability:** Backend Migration
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 4, Task 7.2
**Why not split:** two pieces share one function, `computeAlreadyMigrated`, and the create projection that feeds it. One is creating with `aliases: [source id, ...source aliases]` and `external_ref` carried. The other is detecting already-migrated items by alias membership, which replaces `.beads-map.json`, the `original_id` marker and the title match. If creation changes and detection does not, a rerun recreates every item. Existing-test impact: the `original_id` assertions in `tests/lib/cli-issues-migrate.test.mjs` (8 references, about 5 tests).
**Files:**
- Modify: `lib/cli/issues-migrate.mjs:186-280` (`computeAlreadyMigrated`: a source item is already migrated when its source ID is an alias of a target item (target `get(sourceId)` / scan by `aliases`, beads `_aliasesOf` included); a source ID held by two target items throws `AMBIGUOUS_ALIAS` naming the target IDs through `echoValue`; the `original_id` marker read and the title / `spec_ref` match are removed)
- Modify: `lib/cli/issues-migrate.mjs:440-610` (`projectIssueForCreate` / `projectEpicForCreate`: `aliases: normalizeAliases([src.id, ...(src.aliases ?? [])])`, `external_ref: src.external_ref ?? ""`, no `id`; `runLiveMigration` writes no `original_id:` marker and touches no `.beads-map.json`; the json ↔ beads paths take the target's own ID)
- Modify: `tests/lib/cli-issues-migrate.test.mjs` (drop `original_id` / title-match expectations)
- Test: `tests/lib/cli-issues-migrate-identity.test.mjs`

**Tests:** create `tests/lib/cli-issues-migrate-identity.test.mjs` (BEH-2 migration, BEH-4, BEH-8; migration "Identity on every path", already-migrated paragraph)

- [ ] **Write failing test**

```javascript
test("json → beads: br ids, json ID as first alias, reference in br external_ref unchanged (DEC-1)", async () => {
  const { run, br } = migrateFixture({ source: "json", target: "beads",
    sourceIssues: [jsonIssue("issue-7", { external_ref: "owner/repo#12" })] });
  await run([]);
  const create = br.calls.find((c) => c[0] === "create");
  assert.ok(create.includes("--external-ref=owner/repo#12"));
  assert.deepEqual(JSON.parse(argAfter(create, "--agent-context")).adev.aliases, ["issue-7"]);
});
test("a rerun with the state file and sidecar deleted creates nothing (migration criterion 3)", async () => {
  const { run, br } = migrateFixture({ source: "json", target: "beads", sourceIssues: [jsonIssue("issue-7")],
    targetBoard: [{ id: "fxt-1", agent_context: JSON.stringify({ adev: { aliases: ["issue-7"] } }) }, { id: "fxt-2", external_ref: "issue-8" }],
    extraSource: [jsonIssue("issue-8")] });
  const report = await run(["--dry-run"]);
  assert.equal(report.already_migrated, 2);
  assert.equal(br.calls.filter((c) => c[0] === "create").length, 0);
});
test("beads → json: aliases carried, reference copied; two holders is AMBIGUOUS_ALIAS (WR-3)", async () => {
  const { run } = migrateFixture({ source: "beads", target: "json",
    sourceBoard: [{ id: "fxt-1", external_ref: "issue-qlht3q" }, { id: "fxt-2", external_ref: "docs/x.md" }] });
  await run([]);
  const target = readJsonBoard();
  assert.deepEqual(target.issues.find((i) => i.aliases[0] === "fxt-1").aliases, ["fxt-1", "issue-qlht3q"]);
  assert.equal(target.issues.find((i) => i.aliases[0] === "fxt-2").external_ref, "docs/x.md");
  const holders = ["fxt-1", "fxt-2"].map((id) => ({ id, agent_context: JSON.stringify({ adev: { aliases: ["issue-7"] } }) }));
  const dup = migrateFixture({ source: "json", target: "beads", targetBoard: holders, sourceIssues: [jsonIssue("issue-7")] });
  await assert.rejects(dup.run(["--dry-run"]), { code: "AMBIGUOUS_ALIAS" });
});
test("beads → json: a rerun with no state file skips items whose br id is a json alias (migration criterion 3)", async () => {
  const { run, writes } = migrateFixture({ source: "beads", target: "json",
    sourceBoard: [{ id: "fxt-1" }, { id: "fxt-2" }],
    targetBoard: { issues: [{ id: "issue-a1", title: "t", status: "open", priority: 2, type: "task", dependencies: [], aliases: ["fxt-1"] }] } });
  const report = await run(["--dry-run"]);
  assert.equal(report.already_migrated, 1);
  assert.deepEqual(report.would_create, { issues: 1, epics: 0 });
  assert.equal(writes().length, 0);
});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/cli-issues-migrate-identity.test.mjs`
Expected: FAIL, create argv carries `--external-ref issue-7`

- [ ] **Implement**

Make the changes listed. The commit body names the base clauses this supersedes (base Postconditions 2 and 3, Behaviors 8, 9, 11, Steps 4 and 6, the Idempotency json → beads bullet; migration RI-5).

- [ ] **Verify test passes**

Run: `node --test tests/lib/cli-issues-migrate-identity.test.mjs tests/lib/cli-issues-migrate.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/cli/issues-migrate.mjs tests/lib/cli-issues-migrate-identity.test.mjs tests/lib/cli-issues-migrate.test.mjs
git commit -m "feat(task-management): migrate json and beads boards by alias identity"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-migration-rev-4-alias-identity.spec.md`)

### Task 13: Migration link rewrite through the source-to-target map [specialist: none]

**Charter capability:** Backend Migration
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 12
**Files:**
- Modify: `lib/cli/issues-migrate.mjs:280-300, 610-710` (build `sourceToTarget` keyed by source ID: from items created in this run, and on a resumed or re-run migration rebuilt from the target board's aliases (each target item maps every alias that is a source ID to its own ID); a source link that names an alias of a source item is first resolved to that item's source ID with `resolveIssueId` over the source scan; `epicId`, `parent_id` and dependencies are written / replayed as target IDs; `replayDependencies` uses the map instead of `original_id` markers and `external_ref`; a link whose endpoint is out of scope stays the existing `warning: dependency edge … skipped` stderr line)
- Test: `tests/lib/cli-issues-migrate-identity.test.mjs`

**Tests:** extend `tests/lib/cli-issues-migrate-identity.test.mjs` (BEH-5, BEH-8 link rewrite; migration "Links (clarified)")

- [ ] **Write failing test**

```javascript
test("parent, epic and dependency links are rewritten to target IDs, including alias-named links (WR-4)", async () => {
  const { run, br } = migrateFixture({ source: "json", target: "beads", sourceIssues: [
    jsonIssue("issue-1", { aliases: ["old-1"] }), jsonIssue("issue-2", { parent_id: "old-1", dependencies: ["issue-1"] })] });
  await run([]);
  const c2 = br.created("issue-2");
  assert.equal(argAfter(c2, "--parent"), br.idFor("issue-1"));
  assert.ok(br.calls.some((c) => c[0] === "dep" && c[2] === br.idFor("issue-2") && c[3] === br.idFor("issue-1")));
});
test("a resumed run rebuilds the map from target aliases", async () => {
  const { run, br } = resumedFixture({ createdBefore: { "issue-1": "fxt-1" }, sourceIssues: [jsonIssue("issue-1"), jsonIssue("issue-2", { dependencies: ["issue-1"] })] });
  await run([]);
  assert.ok(br.calls.some((c) => c[0] === "dep" && c[3] === "fxt-1"));
});
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/cli-issues-migrate-identity.test.mjs`
Expected: FAIL, `--parent` receives `old-1`

- [ ] **Implement**

Make the changes listed.

- [ ] **Verify test passes**

Run: `node --test tests/lib/cli-issues-migrate-identity.test.mjs tests/lib/cli-issues-migrate.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/cli/issues-migrate.mjs tests/lib/cli-issues-migrate-identity.test.mjs
git commit -m "feat(task-management): rewrite migrated links through the source-to-target map"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-migration-rev-4-alias-identity.spec.md`)

### Task 14: GitHub migration: alias-list `legacy_id`, per-element provenance, fenced references [specialist: none]

**Charter capability:** Migration to GitHub
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 11, Task 13
**Files:**
- Modify: `lib/issues/github/migrate.mjs:120-126` (`createPayload`: `aliases = normalizeAliases([item.id, ...(item.aliases ?? [])])`, passed as the create input `aliases`, which Task 10 writes as the space-joined `Legacy ID`; a non-empty `item.external_ref` is appended to `notes` inside `fenceNotes` from `untrusted-text.mjs` (design decision 13))
- Modify: `lib/issues/github/migrate.mjs:233-259, 372-420` (`checkProvenance` works per element of `legacyIds`: one element on two target items → `GITHUB_AMBIGUOUS_LEGACY_ID`; an element that is neither the source ID nor an alias of **any** source item in every status → `MIGRATE_TARGET_FOREIGN_LEGACY_ID` (design decision 14); `sourceIds` becomes the set of every source item's ID and aliases; `byLegacy` maps each element to its entry, so idempotency matches a source item whose ID equals any element; `verifyUnanchored` compares against elements)
- Modify: `tests/issues/github/migrate.test.mjs`, `tests/issues/github/fixtures/migrate.mjs` (beads fixtures gain `external_ref` shapes; single-value expectations stay valid as one-element lists)
- Test: `tests/issues/github/migrate-identity.test.mjs`

**Tests:** create `tests/issues/github/migrate-identity.test.mjs` (BEH-8, BEH-12; migration "`legacy_id` as a list")

**Context to load:**
- `tests/issues/github/fixtures/migrate.mjs` (`seedBeadsBoard`, `BEADS_LIST`, `migrateFx`)

- [ ] **Write failing test**

```javascript
test("beads → github writes legacy_id as the br id followed by aliases (migration criterion 4)", async () => {
  const fx = beadsToGithub([{ id: "fde-3n6g", external_ref: "issue-qlht3q" }]);
  await fx.run([]);
  assert.equal(fx.legacyWritten("fde-3n6g"), "fde-3n6g issue-qlht3q");
});
test("json → github: gh- target IDs, Legacy ID = source ID plus aliases, links rewritten (identity criterion 12)", async () => {
  const fx = jsonToGithub([jsonIssue("issue-1", { aliases: ["fde-1"] }), jsonIssue("issue-2", { parent_id: "issue-1", dependencies: ["fde-1"] })]);
  const report = await fx.run(["--yes"]);
  assert.match(fx.targetIdFor("issue-1"), /^gh-\d+$/);
  assert.equal(fx.legacyWritten("issue-1"), "issue-1 fde-1");
  assert.equal(fx.subIssueParentOf("issue-2"), fx.targetIdFor("issue-1"));
  assert.deepEqual(fx.blockedByOf("issue-2"), [fx.targetIdFor("issue-1")]);
  assert.equal(report.created.issues, 2);
});
test("a rerun skips every item whose source ID is an element of a target legacy_id (criterion 6)", async () => {
  const fx = beadsToGithub([{ id: "fde-1" }, { id: "fde-2" }], { target: [ghItem(1, "fde-1 issue-a1")] });
  const report = await fx.run(["--dry-run"]);
  assert.equal(report.already_migrated, 1);
  assert.deepEqual(report.github.would_create_ids, ["fde-2"]);
});
test("provenance per element: duplicate stops, foreign stops, single value accepted (criterion 7)", async () => {
  await assert.rejects(beadsToGithub([{ id: "fde-1" }], { target: [ghItem(1, "fde-1"), ghItem(2, "x-9 fde-1")] }).run(["--dry-run"]), { code: "GITHUB_AMBIGUOUS_LEGACY_ID" });
  await assert.rejects(beadsToGithub([{ id: "fde-1" }], { target: [ghItem(1, "fde-1 zz-foreign")] }).run(["--dry-run"]), { code: "MIGRATE_TARGET_FOREIGN_LEGACY_ID" });
  const closedHolder = beadsToGithub([{ id: "fde-1" }, { id: "fde-c", status: "closed" }], { target: [ghItem(1, "fde-c")] });
  await closedHolder.run(["--dry-run"]); // closed source item is not foreign without --include-closed (CON-1, RI-4)
});
test("a reference is copied into the body inside the untrusted-text fence (identity BD-3, migration BD-2)", async () => {
  const fx = beadsToGithub([{ id: "fde-2", external_ref: "docs/notes.md" }]);
  await fx.run([]);
  assert.match(fx.bodyWritten("fde-2"), /```[\s\S]*docs\/notes\.md[\s\S]*```/);
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/github/migrate-identity.test.mjs`
Expected: FAIL, `legacyWritten("fde-3n6g")` is `"fde-3n6g"`; on the pre-PR-#454 path the run stopped with `GITHUB_INVALID_FIELD_VALUE`

- [ ] **Implement**

Make the changes listed.

- [ ] **Verify test passes**

Run: `node --test tests/issues/github/migrate-identity.test.mjs tests/issues/github/migrate.test.mjs tests/issues/github/migrate-safety.test.mjs tests/issues/conformance/github.conformance.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/github/migrate.mjs tests/issues/github/migrate-identity.test.mjs tests/issues/github/migrate.test.mjs tests/issues/github/fixtures/migrate.mjs
git commit -m "feat(task-management): carry aliases into GitHub Legacy ID and check provenance per element"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-migration-rev-4-alias-identity.spec.md`)

### Task 15: Collected pre-write failures (BEH-10) [specialist: none]

**Charter capability:** Backend Migration; Migration to GitHub
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 14
**Files:**
- Modify: `lib/cli/issues-migrate.mjs:725-790, 971-1250` (after the board-level checks, run every per-item check over every in-scope item: `assertAliases` on the target alias list, the `AMBIGUOUS_ALIAS` already-migrated check, and the BEH-9 reference check from Task 16 once it lands. Collect `{ source_id, code, message }` with values passed through `echoValue`. When `failures` is non-empty, print the dry-run or live report shape with `failures` on stdout, print `MIGRATE_PREWRITE_FAILED: <n> item(s) failed pre-write checks; nothing was written` on stderr, and exit 1. `buildDryRunReport` / `buildLiveRunReport` gain `failures: []`. A failure after writes began keeps the existing `MIGRATE_PARTIAL_FAILURE` stop. Its report lists the items created so far, and a rerun resumes through alias idempotency (identity BD-4 part (b)).)
- Modify: `lib/issues/github/migrate.mjs:372-470` (the same collection on the github path: per-item decode refusals of target entries (`entry.error`), `INVALID_ALIAS` and reference checks join `failures` instead of throwing at the first; `checkSentinel`, `setupGate`, `verifyUnanchored` and `checkProvenance` keep stopping at the first failure, before collection)
- Test: `tests/lib/migrate-collected-failures.test.mjs`

**Tests:** create `tests/lib/migrate-collected-failures.test.mjs` (BEH-10; migration "All failures in one result")

- [ ] **Write failing test**

```javascript
for (const target of ["beads", "github"]) {
  test(`${target}: a dry run with several invalid items lists every one and exits 1 (BEH-10)`, async () => {
    const fx = migrateFixture({ source: "json", target, sourceIssues: [
      jsonIssue("issue-1", { aliases: ["a b"] }), jsonIssue("issue-2", { aliases: ["gh-4"] }), jsonIssue("issue-3"), jsonIssue("issue-4", { aliases: ["-x"] })] });
    const { exitCode, stdout } = await fx.runCli(["--dry-run"]);
    assert.equal(exitCode, 1);
    assert.deepEqual(stdout.failures.map((f) => [f.source_id, f.code]), [["issue-1", "INVALID_ALIAS"], ["issue-2", "INVALID_ALIAS"], ["issue-4", "INVALID_ALIAS"]]);
    assert.equal(fx.writes().length, 0);
  });
  test(`${target}: a real run with a failing item writes nothing (identity WR-3)`, async () => {
    const fx = migrateFixture({ source: "json", target, sourceIssues: [jsonIssue("issue-1"), jsonIssue("issue-2", { aliases: ["a\nb"] })] });
    const { exitCode } = await fx.runCli(["--yes"]);
    assert.equal(exitCode, 1);
    assert.equal(fx.writes().length, 0);
  });
}
```

- [ ] **Verify test fails**

Run: `node --test tests/lib/migrate-collected-failures.test.mjs`
Expected: FAIL, the run stops at `issue-1` with a single `INVALID_ALIAS`

- [ ] **Implement**

Make the changes listed. The commit body states that rev-3 BEH-5's stop-at-first order still governs the board-level checks and is overridden only for the per-item checks. It also states that a dry run with failures now exits 1 (migration CON-2, RI-3, WR-2).

- [ ] **Verify test passes**

Run: `node --test tests/lib/migrate-collected-failures.test.mjs tests/lib/cli-issues-migrate.test.mjs tests/lib/cli-issues-migrate-identity.test.mjs tests/issues/github/migrate.test.mjs tests/issues/github/migrate-identity.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/cli/issues-migrate.mjs lib/issues/github/migrate.mjs tests/lib/migrate-collected-failures.test.mjs
git commit -m "feat(task-management): collect every migration pre-write failure into one result"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-migration-rev-4-alias-identity.spec.md`)

### Task 16: Skip existing target-repository issues (BEH-9) [specialist: none]

**Charter capability:** Migration to GitHub
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 15
**Files:**
- Create: `lib/issues/github/reference.mjs` (`parseGithubReference(value, home)` returns `{ owner, repo, number }` for `https://github.com/<o>/<r>/issues/<n>`, `<o>/<r>#<n>` and `<r>#<n>` (owner from `home`), else `null`; only `https` on host `github.com`; owner and repo through the `id-utils` name rules)
- Modify: `lib/issues/github/migrate.mjs:372-627` (for each in-scope item whose `external_ref` parses to the target repository, confirm existence with one read-only `readIssueEntry` / issue query. When it exists, the item joins `skipped_existing: [{ source_id, target_id }]` and leaves `order`, `in_scope`, `would_create`, `created` and the `resuming` count. Every parent, epic or dependency link to or from it joins `dependencies_unreplayed: [{ from, to, target_id }]`. Skipped source IDs are listed in the confirmation write-set lines (`writeSetLines`) and recorded in the sentinel. A reference to the target repository whose issue does not exist is an ordinary reference (design decision 12). Both report shapes gain the two fields.)
- Test: `tests/issues/github/migrate-skip-existing.test.mjs`

**Tests:** create `tests/issues/github/migrate-skip-existing.test.mjs` (BEH-9; migration "Existing target issues")

- [ ] **Write failing test**

```javascript
const FXT = [
  { id: "fxt-a" },
  { id: "fxt-b", external_ref: "issue-qlht3q" },
  { id: "fxt-c", external_ref: "https://github.com/acme/board/issues/4" },
  { id: "fxt-d", external_ref: "fde-kit#108" },
  { id: "fxt-e", external_ref: "docs/notes.md" },
  { id: "fxt-a.1", parent: "fxt-a", dependsOn: ["fxt-c"] },
];
test("a dry run over the six fxt shapes lists the target-repo item and plans the rest by br id (BEH-9, BEH-10)", async () => {
  const fx = beadsToGithub(FXT, { existingIssues: [4] });
  const r = await fx.run(["--dry-run"]);
  assert.equal(r.failures.length, 0);
  assert.deepEqual(r.skipped_existing, [{ source_id: "fxt-c", target_id: "gh-4" }]);
  assert.deepEqual(r.github.would_create_ids.sort(), ["fxt-a", "fxt-a.1", "fxt-b", "fxt-d", "fxt-e"]);
  assert.deepEqual(r.dependencies_unreplayed, [{ from: "fxt-a.1", to: "fxt-c", target_id: "gh-4" }]);
});
test("a target-repo reference to an issue that does not exist is created, not skipped (BD-3)", async () => {
  const r = await beadsToGithub([{ id: "fxt-c", external_ref: "board#99" }], { existingIssues: [] }).run(["--dry-run"]);
  assert.deepEqual(r.skipped_existing, []);
  assert.deepEqual(r.github.would_create_ids, ["fxt-c"]);
});
test("a reference to another repository is copied into the new issue's body (migration criterion 9)", async () => {
  const fx = beadsToGithub([{ id: "fxt-d", external_ref: "other/repo#3" }]);
  await fx.run(["--yes"]);
  assert.match(fx.bodyWritten("fxt-d"), /other\/repo#3/);
});
```

- [ ] **Verify test fails**

Run: `node --test tests/issues/github/migrate-skip-existing.test.mjs`
Expected: FAIL, `r.skipped_existing` is `undefined`

- [ ] **Implement**

Make the changes listed.

- [ ] **Verify test passes**

Run: `node --test tests/issues/github/migrate-skip-existing.test.mjs tests/issues/github/migrate.test.mjs tests/issues/github/migrate-identity.test.mjs tests/lib/migrate-collected-failures.test.mjs`
Expected: PASS

- [ ] **Commit**

```bash
git add lib/issues/github/reference.mjs lib/issues/github/migrate.mjs tests/issues/github/migrate-skip-existing.test.mjs
git commit -m "feat(task-management): skip migration items that already exist in the target repository"
```
(add the trailer `Spec: .context-index/specs/features/task-management/backend-migration-rev-4-alias-identity.spec.md`)

### Task 17: Identity conformance on json, beads and github [specialist: none]

**Charter capability:** GitHub Conformance Suite; Beads Backend
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 4, Task 9, Task 11
**Files:**
- Create: `tests/issues/conformance/identity-cases.mjs` (`identityCases(makeHarness)`; a harness is `{ manager, seed(items) }`, where each seeded item is `{ key, aliases, external_ref, parentKey, dependsOnKeys }` and `seed` returns the backend IDs. Cases: (1) `get`/`list` report `id`, `aliases`, `external_ref` separately; (2) every contract method accepts an alias and acts on the aliased item, which asserts "the only lookup" through behavior on all three backends (identity WR-1); (3) no match: `get()` → `null`, `update`/`close`/`claim` → `NOT_FOUND`; (4) a shared alias → `AMBIGUOUS_ALIAS` from `get()` and mutations; (5) a reference such as a URL, `repo#n` or path is never matched; (6) links stored as aliases are reported by target ID; (7) a pre-existing board reads unchanged with empty aliases. Every text starts with `adev-fixture:`.)
- Create: `tests/issues/conformance/github-identity.conformance.test.mjs` (runs the read and pre-write cases on `buildBoard` replay builders; write cases that would need recorded mutations are listed in the file as covered by `tests/issues/github/legacy-id-list.test.mjs`)
- Create: `tests/evals/beads-live/beads.conformance.test.mjs` (real `br` in a temp workspace (`br init`), runs `contractCases` and `identityCases`; `seed` uses `br create` / `br update --agent-context` / `br dep add` / `--parent` directly; fails loudly without `br`, per `claim-parity.test.mjs`)
- Modify: `tests/issues/conformance/json.conformance.test.mjs` (also run `identityCases` with a json seed that writes the board file)
- Test: the three runners above

**Tests:** create the identity conformance module and runners (Postconditions; Task Map "Conformance")

- [ ] **Write failing test**

Write `identity-cases.mjs` and the three runners as above.

- [ ] **Verify test fails**

Run: `node --test tests/issues/conformance/json.conformance.test.mjs tests/issues/conformance/github-identity.conformance.test.mjs` and `node --test tests/evals/beads-live/beads.conformance.test.mjs`
Expected: on an implementation missing Tasks 3-11, FAIL. With Tasks 3-11 committed, these pass immediately: the cases are the cross-backend net, not new behavior. The next step proves the net catches a regression.

- [ ] **Confirm the net catches a regression (required)**

In the working tree only, make `resolveIssueId` skip its alias branch. Run the json and github identity runners (and the beads runner where `br` is installed) and confirm the alias cases fail on each. Restore the file and confirm `git diff lib/issues/identity.mjs` is empty before continuing.

- [ ] **Implement**

Fix any adapter divergence the shared cases expose, in the adapter that diverges. Behavior changes that exceed this task's files go back to the owning task.

- [ ] **Verify test passes**

Run: `npm test` and `npm run test:evals -- --test-name-pattern "beads"` (requires `br`)
Expected: PASS

- [ ] **Commit**

```bash
git add tests/issues/conformance/identity-cases.mjs tests/issues/conformance/github-identity.conformance.test.mjs tests/issues/conformance/json.conformance.test.mjs tests/evals/beads-live/beads.conformance.test.mjs
git commit -m "test(task-management): run shared identity conformance cases on json, beads and github"
```

### Task 18: Update `github-board-backend.spec.md` in place and the charter Domain Model [specialist: none]

**Charter capability:** GitHub Board Backend; Migration to GitHub; Beads Backend
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 16
**Files:**
- Modify: `.context-index/specs/features/task-management/github-board-backend.spec.md` (identity Integration Point 3. BEH-29: `Legacy ID` = the alias list of identity BEH-12, source ID first. BEH-30: re-run matching reads each element. BEH-34 and BEH-11's "resolves through `legacy_id`": lookup ambiguity throws `AMBIGUOUS_ALIAS`, no match keeps `get()` → `null` / `NOT_FOUND`, and provenance keeps `GITHUB_AMBIGUOUS_LEGACY_ID`. BEH-39's `legacy_id` clause: each space-separated element satisfies `isLegacySourceId`. The criterion at line 177 changes to `AMBIGUOUS_ALIAS`. Bump `revision` and `updated` in the frontmatter. Add one revision line citing the identity spec.)
- Modify: `.context-index/specs/features/task-management/charter.md` (Domain Model: WorkItem gains `aliases` and `external_ref`. The MigrationIdMap / old-ID wording becomes "former IDs are aliases, resolved by the shared resolver". Beads `walkTree` prefix-matches br dotted ids after resolving its root (adapters CON-4). Bump the charter `revision`. Capability Map rows stay at their current status.)
- Test: `tests/docs/github-backend-docs.test.mjs` (run; extended in Task 19)

**Tests:** `node cli/index.mjs verify spec --spec .context-index/specs/features/task-management/github-board-backend.spec.md` plus the spec-frontmatter suites

- [ ] **Write failing test**

Add to `tests/docs/github-backend-docs.test.mjs` an assertion that `github-board-backend.spec.md` BEH-34 names `AMBIGUOUS_ALIAS` for lookups and keeps `GITHUB_AMBIGUOUS_LEGACY_ID` for provenance.

- [ ] **Verify test fails**

Run: `node --test tests/docs/github-backend-docs.test.mjs`
Expected: FAIL, BEH-34 does not name `AMBIGUOUS_ALIAS`

- [ ] **Implement**

Edit both documents as listed. Run `node cli/index.mjs verify spec --spec <path>` on the edited spec.

- [ ] **Verify test passes**

Run: `node --test tests/docs/github-backend-docs.test.mjs` and `npm test`
Expected: PASS

- [ ] **Commit**

```bash
git add .context-index/specs/features/task-management/github-board-backend.spec.md .context-index/specs/features/task-management/charter.md tests/docs/github-backend-docs.test.mjs
git commit -m "docs(task-management): update the GitHub backend spec and charter for alias identity"
```

### Task 19: User and agent docs for the identity model [specialist: none]

**Charter capability:** User-Facing Skill; Backend Migration
**Strategy:** unit (source: detected, confidence: high)
**Depends on:** Task 18
**Files:**
- Modify: `docs/troubleshooting.md:110-145` (rows `AMBIGUOUS_ALIAS`, `INVALID_ALIAS`, `INVALID_ISSUE_ID`, `PARENT_LINK_CONFLICT` (warning), `MIGRATE_PREWRITE_FAILED`; `GITHUB_AMBIGUOUS_LEGACY_ID` narrowed to the migration provenance check; `NOT_FOUND` mentions aliases)
- Modify: `docs/concepts.md` (ID / aliases / reference, per backend, from the spec's three-concepts table; "What changes for users")
- Modify: `docs/cli-reference.md` (`adev issues migrate` report fields `failures`, `skipped_existing`, `dependencies_unreplayed`; dry run exits 1 on pre-write failures)
- Modify: `docs/configuration.md` (beads mapping: br id is the ID, `agent_context.adev.aliases`, `external_ref` belongs to users; dependency edges reported by br id)
- Modify: `tests/docs/github-backend-docs.test.mjs` (documented codes)
- Test: `tests/docs/github-backend-docs.test.mjs`

**Tests:** extend `tests/docs/github-backend-docs.test.mjs`

- [ ] **Write failing test**

Assert that `docs/troubleshooting.md` has a row for each of `AMBIGUOUS_ALIAS`, `INVALID_ALIAS`, `INVALID_ISSUE_ID`, `PARENT_LINK_CONFLICT` and `MIGRATE_PREWRITE_FAILED`. Assert that `docs/cli-reference.md` names `skipped_existing` and `failures`.

- [ ] **Verify test fails**

Run: `node --test tests/docs/github-backend-docs.test.mjs`
Expected: FAIL, no `AMBIGUOUS_ALIAS` row

- [ ] **Implement**

Write the doc changes listed, in the existing table formats.

- [ ] **Verify test passes**

Run: `node --test tests/docs/` and `npm test`
Expected: PASS

- [ ] **Commit**

```bash
git add docs/troubleshooting.md docs/concepts.md docs/cli-reference.md docs/configuration.md tests/docs/github-backend-docs.test.mjs
git commit -m "docs(task-management): document issue IDs, aliases and references across backends"
```

### Task 20: End-to-end `fxt` migration into `adev-fixtures` [REQUIRES HUMAN APPROVAL] [specialist: none]

**Charter capability:** Migration to GitHub
**Strategy:** integration (live run by the operator; no automated suite)
**Infra requirements:** `br` on `PATH`; the `adev-fixtures` organization with a throwaway repository and a scratch Projects v2 board; `GH_TOKEN` holding the fine-grained fixture token (env var name only; see `## Test Infrastructure Requirements`).
**Depends on:** Task 19
**Who runs it:** the operator, by hand. An agent never runs this task and never uses the operator's own `gh` login. It needs the fine-grained fixture token from `docs/troubleshooting.md` "Recording the GitHub conformance fixtures", step 2.
**Files:**
- Create: `.context-index/specs/cross-cutting/issue-identity.e2e.md` (record of the run: commands, the dry-run and live reports, the resolution checks, the deleted project's number; never the token)

**Tests:** none automated. The record is the evidence for identity criterion 22 and migration criterion 11.

**Steps (operator):**

- [ ] **Prepare the scratch beads board.** In a scratch directory, `br init --prefix fxt` and create seven items covering every shape: no reference; `external_ref` `issue-qlht3q` (an adev ID); `https://github.com/adev-fixtures/<repo>/issues/<n>` naming an existing fixture-repo issue; `fde-kit#108` (`repo#n` of another repo); `docs/notes.md` (a path); a child via `br create --parent`; and one `br dep add` dependency.
- [ ] **Create the scratch project** in `adev-fixtures` (title starting `adev-fixture:`), record its number, and run `node <checkout>/cli/index.mjs issues github setup --yes` against it.
- [ ] **Read the token** with `read -s GH_TOKEN && export GH_TOKEN`.
- [ ] **Dry run:** `node <checkout>/cli/index.mjs issues migrate --from beads --to github --dry-run`. Expect exit 0, empty `failures`, the URL item under `skipped_existing`, and every other item planned under its br id.
- [ ] **Migrate:** the same command with `--yes`. Then for every source br id and every alias (`issue-qlht3q`), run `adev issues show <id>` against the target and confirm it resolves to the migrated issue. Check the skipped item against `skipped_existing` (design decision 12). Confirm the child's sub-issue parent and the dependency.
- [ ] **Delete the scratch project** by the number recorded at creation, and only that number, in `adev-fixtures` (bounded delete; identity BD-4 part (c)). Delete the token.
- [ ] **Write `.context-index/specs/cross-cutting/issue-identity.e2e.md`** and commit it.

```bash
git add .context-index/specs/cross-cutting/issue-identity.e2e.md
git commit -m "test(task-management): record the end-to-end fxt migration into adev-fixtures"
```

## Acceptance Criteria Coverage

Identity spec (`issue-identity.spec.md`), criteria in order:

| # | Criterion (short) | Tasks |
|---|---|---|
| 1 | `id` / `aliases` / `external_ref` reported separately on all three, by shared cases | 3, 6, 10, 17 |
| 2 | beads create mints nothing; `--external-ref` only for a user reference | 7.2 |
| 3 | json → beads reference lands in br `external_ref` unchanged, never read as an ID | 12 (with 5, 7.2) |
| 4 | `resolveIssueId` order, `NOT_FOUND`, `AMBIGUOUS_ALIAS`; the only adapter lookup | 1, 4, 5, 11, 17 |
| 5 | `get()` null and mutations `NOT_FOUND` on all three | 4, 6, 11, 17 |
| 6 | github shared element → `AMBIGUOUS_ALIAS`; provenance keeps `GITHUB_AMBIGUOUS_LEGACY_ID` | 11, 14 |
| 7 | echoed ANSI / newline / long values escaped and capped | 1, 5 (adapter message) |
| 8 | beads URL / `repo#n` / path keeps br id and reference, never matched | 5, 6 |
| 9 | dependency or parent stored as an alias reported by target ID | 4, 6, 8, 17 |
| 10 | `br create --parent` child reports parent; conflict warns | 8 |
| 11 | `br create -t epic` listed as an epic | 6 |
| 12 | json→beads, beads→github, json→github target IDs, aliases, links rewritten | 12, 13 (json→beads), 14 (beads→github and json→github) |
| 13 | invalid alias shapes refuse with `INVALID_ALIAS`; dry run lists all | 1, 3, 7.1, 7.2, 9, 10, 15 |
| 14 | beads→github dry run on the six `fxt` shapes | 16 |
| 15 | dry run with several invalid items reports all, writes nothing | 15 |
| 16 | session capture and retro accept native IDs | 2 |
| 17 | `isIssueId` truth table; `isLegacySourceId` still rejects `gh-12`, `12` | 1 |
| 18 | `Legacy ID` of two elements resolves by either; single still resolves | 10 |
| 19 | existing beads `external_ref` adev IDs resolve; no rewrite on read | 5, 17 |
| 20 | `issue-x7k2m9 see notes` is a reference | 5 |
| 21 | existing json board: unchanged IDs, empty aliases | 3, 17 |
| 22 | `fxt` end to end into `adev-fixtures` | 20 (human) |
| 23 | `npm test` passes | every task; Quality Gates |

Adapters amendment (`backend-adapters-rev-4-native-identity.spec.md`): 1 → 6; 2 → 7.2; 3 → 7.2; 4 → 12; 5 → 5, 6; 6 → 5, 6; 7 → 9; 8 → 7.1, 7.2, 9; 9 → 6; 10 → 8; 11 → 6; 12 → 17; 13 → 3.

Migration amendment (`backend-migration-rev-4-alias-identity.spec.md`): 1 → 12; 2 → 12; 3 → 12; 4 → 14; 5 → 10; 6 → 14; 7 → 14; 8 → 15; 9 → 16 (body copy with 14); 10 → 15; 11 → 16 (fixture dry run), 20 (live).

Integration Point 3 (`github-board-backend.spec.md` updated in place) → 18.

---

## Quality Gates

After all tasks are complete, `/adev:validate` verifies the full quality gate suite. Results are recorded in the validation report (`.validate.md`), not in this plan. Gates come from `.context-index/governance/gates.yaml`:

- `test` / `quality-gate` (deterministic): `npm test`
- `integration-test` (deterministic): `npm run test:evals`, which includes `tests/evals/beads-live/beads.conformance.test.mjs` and needs `br` on `PATH`
- Lint / typecheck: not configured in `gates.yaml` (commented out), so skipped
- All acceptance criteria of the identity spec and both amendments satisfied; criterion 22 / migration criterion 11 by the Task 20 record
