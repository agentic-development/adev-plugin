---
partial_schema: implement@1
mode: cross-cutting
affects: [task-management, session-awareness, autonomous-bugfix-loop]
kind: behavioral
status: implemented
risk_level: medium
revision: 3
created: 2026-11-30
updated: 2026-11-30
tracker-ref: "GitHub #452; PR #454"
source-manifest:
  sha: "5a6c985"
  files:
    - docs/cli-reference.md
    - docs/concepts.md
    - docs/configuration.md
    - docs/troubleshooting.md
    - lib/cli/issues-migrate.mjs
    - lib/cli/issues-mutate.mjs
    - lib/cli/issues-next.mjs
    - lib/cost-summary.mjs
    - lib/issues/beads-adapter.mjs
    - lib/issues/github-adapter.mjs
    - lib/issues/github/board-read.mjs
    - lib/issues/github/decode.mjs
    - lib/issues/github/errors.mjs
    - lib/issues/github/migrate.mjs
    - lib/issues/github/reference.mjs
    - lib/issues/id-utils.mjs
    - lib/issues/identity.mjs
    - lib/issues/interface.mjs
    - lib/issues/json-adapter.mjs
    - lib/milestones.mjs
    - lib/retro/issue-id-validation.mjs
    - lib/retro/session-metrics.mjs
    - lib/session-capture.mjs
    - skills/bugfix-loop/references/steps/step-2-select-a-bug.md
    - tests/docs/github-backend-docs.test.mjs
    - tests/evals/beads-live/beads.conformance.test.mjs
    - tests/evals/beads-live/claim-parity.test.mjs
    - tests/issues/beads-adapter.test.mjs
    - tests/issues/beads-identity.test.mjs
    - tests/issues/conformance/contract-cases.mjs
    - tests/issues/conformance/github-differences.test.mjs
    - tests/issues/conformance/github-identity.conformance.test.mjs
    - tests/issues/conformance/identity-cases.mjs
    - tests/issues/conformance/json.conformance.test.mjs
    - tests/issues/github/adapter-read.test.mjs
    - tests/issues/github/adapter-update-close.test.mjs
    - tests/issues/github/claim.test.mjs
    - tests/issues/github/eventual-consistency.test.mjs
    - tests/issues/github/fixtures/migrate.mjs
    - tests/issues/github/legacy-id-list.test.mjs
    - tests/issues/github/migrate-identity.test.mjs
    - tests/issues/github/migrate-safety.test.mjs
    - tests/issues/github/migrate-skip-existing.test.mjs
    - tests/issues/github/migrate.test.mjs
    - tests/issues/identity-seams.test.mjs
    - tests/issues/identity.test.mjs
    - tests/issues/json-identity.test.mjs
    - tests/issues/next.test.mjs
    - tests/issues/read-only-sentinel.test.mjs
    - tests/lib/cli-issues-migrate-identity.test.mjs
    - tests/lib/cli-issues-migrate.test.mjs
    - tests/lib/issues-beads-adapter.test.mjs
    - tests/lib/migrate-collected-failures.test.mjs
    - tests/lib/retro-issue-id-validation.test.mjs
    - tests/lib/session-capture-validate.test.mjs
  computed-at: "2026-12-01T01:31:01.505Z"
---

# Live Spec: Issue Identity Across Backends

<!-- Cross-cutting: defines what an issue's ID is on every issue backend (json, beads,
     github, and any future adapter), how former IDs stay resolvable, and how a
     migration carries identity. Backend-specific mechanics stay in each backend's
     own spec; this spec owns the rules they must all agree on. -->

## Problem and Motivation

adev gives every issue its own ID (`issue-x7k2m9`, `epic-2jsdsx`; `issue-N` on older boards) so that skills address issues the same way on every backend. That works on the json backend, which has no ID of its own. On backends that do have one, adev keeps two IDs per issue, and stores its own in a field the backend gives to users.

On beads, adev stores its ID in br's `external_ref` column (`backend-adapters.spec.md` Behaviors 19-21) and reads any non-empty `external_ref` as the issue's ID. Teams also use `external_ref` for its intended purpose. On the 288-item `fde` board (GitHub #452, PR #454 test report) it holds GitHub URLs, `fde-kit#108`, and a file path, and adev reports those values as issue IDs. A reproduction on a scratch beads board (prefix `fxt`, seven items) through PR #454's code confirmed four defects:

1. **Migration aborts.** `adev issues migrate --from beads --to github` copies the reported ID into `legacy_id`, rejects the URL, and stops the whole run (`GITHUB_INVALID_FIELD_VALUE`) at the first bad item.
2. **Issues migrate under the wrong ID.** Items whose `external_ref` holds an adev ID migrate as `issue-qlht3q` rather than their native `fde-3n6g`. The team's `.context-index` cites native IDs 61 times and adev-minted IDs 0 times, so most old references would not resolve.
3. **The misreading is not confined to migration.** A dependency on a URL-referenced item is reported as the URL. `adev issues list`, `show` and `ready` show URLs as IDs.
4. **Parent links are lost.** A child created with `br --parent` reports `parent_id: null`, because the adapter reads parents only from adev's own `agent_context` field. Dotted children (`fde-pj4r.20`) migrate as top-level items.

Separately, ID format checks outside the adapters accept only adev's own shapes: session capture (`lib/session-capture.mjs`) and retro (`lib/retro/issue-id-validation.mjs`) use `parseId`, which rejects a native beads ID such as `fde-3n6g` or `adev-plugin-j7pq.3`.

The shared conformance suite (`tests/issues/conformance/contract-cases.mjs`) runs against the json and github adapters only. Beads has never been held to it, which is how these defects shipped.

## Behavioral Contract

### Preconditions
- An issue backend is configured (`tasks.backend`: `json`, `beads`, or `github`), or a migration names a source and target backend.
- PR #454 has landed: it supplies `isLegacySourceId` in `lib/issues/id-utils.mjs`, the alias predicate this spec builds on (BEH-8, BEH-12, BEH-13). It rejects `gh-` and all-digit values on purpose, so it is not the any-backend ID predicate. That predicate is `isIssueId` in `lib/issues/identity.mjs` (BEH-11), which is new in this spec.
### Behaviors
**Three identity concepts.** Every issue on every backend has exactly these, and they never substitute for one another:

| Concept | Meaning | json | beads | github |
|---|---|---|---|---|
| **ID** | The backend's own key for the issue; what adev displays and stores in links | minted by adev (`mintFlatId`), because the file has no key of its own | the br id (`fde-3n6g`, `fde-pj4r.20`) | `gh-<n>` (or the cross-repo form) |
| **Aliases** | Every ID the issue was known by before: an adev ID adev minted earlier, or its ID on a board it was migrated from | `aliases: []` on the record | `agent_context.adev.aliases` (adev's own namespace) | the `Legacy ID` project field, as a space-separated list |
| **Reference** | A user's free-form link or note | `external_ref` on the record, passed through | br `external_ref` | the issue body |

- **BEH-1** — **When** an adapter reports an issue or epic **then** its `id` is that backend's ID as defined in the table, and it reports `aliases` (possibly empty) and `external_ref` (possibly empty) as separate fields. No adapter derives `id` from a reference.

- **BEH-2** — **When** an issue is created **then** an adapter mints an ID only if its backend has no key of its own. Today that is json alone. The beads adapter mints nothing and never writes an adev ID, or any alias, into `external_ref`; br assigns the ID. It writes `external_ref` only to carry a user's reference: the reference supplied on create, including a migration create copying the source item's reference (json → beads lands the json item's `external_ref` in br `external_ref` unchanged). The github adapter does not mint. An explicitly supplied ID on a migration create is recorded as an alias (BEH-8), not as the target's ID.

- **BEH-3** — **When** any command resolves an ID the user or a stored link supplied **then** it uses one shared resolver (`resolveIssueId(input, items)` in `lib/issues/identity.mjs`): an exact match on `id` wins; otherwise an exact match on any alias; otherwise there is no match. No match keeps the `IssueManager` contract (`lib/issues/interface.mjs`: `get()` returns `Issue|null`): `get()` returns `null`, and mutating methods and the CLI fail `NOT_FOUND` naming the input, as today. An alias held by more than one issue fails `AMBIGUOUS_ALIAS` naming the matching IDs, on every backend and from `get()` as well as from mutations. On github this replaces the lookup code `GITHUB_AMBIGUOUS_LEGACY_ID` of `github-board-backend.spec.md` BEH-34 (Integration Point 3). Every input, alias and ID echoed in a `NOT_FOUND` or `AMBIGUOUS_ALIAS` message is passed through `echoValue` (`lib/issues/github/migrate.mjs`), which caps it at 80 characters and escapes every control character, including the escape that starts an ANSI sequence, so an echoed value can neither drive the terminal nor flood a line. No adapter keeps its own lookup rules for this; each supplies the scan.

- **BEH-4** — **When** an issue's `external_ref` is read **then** it is never consulted by the resolver and never becomes an `id`, an alias, or a link target. It is carried through reads, updates and migrations unchanged.

- **BEH-5** — **When** a stored link (`parent_id`, `epicId`, a dependency) names an alias **then** the adapter reports the link by the target's ID, resolved per BEH-3. A link whose target is not on the board is reported as stored, unresolved, as today.

- **BEH-6** — **When** the beads adapter reads parents **then** a native br parent-child edge is the parent, whether or not adev wrote `agent_context.adev.parent_id`. When both exist and disagree, the native edge wins and the adapter emits the warning `PARENT_LINK_CONFLICT` naming the child.

- **BEH-7** — **When** the beads adapter decides whether an item is an epic **then** it uses br's `issue_type: epic`. An item whose `external_ref` starts with `epic-` and whose `issue_type` is not `epic` is still an epic (legacy boards), and only for that reason.

- **BEH-8** — **When** an issue is migrated from any backend to any other **then** the target issue's ID is the target backend's own, and its aliases are the source issue's ID followed by the source issue's aliases, in that order, with duplicates removed. Every link copied into the target is rewritten to target IDs through the migration's source-to-target map. This is the only identity rule a migration applies; no migration reads a reference as an ID. **Alias validation:** every alias is checked with the ID predicate at write time, in every adapter and in migration, before it is written to json `aliases`, to `agent_context.adev.aliases`, or as a `Legacy ID` element. That covers every alias this behavior copies (the source ID included) and every alias BEH-13 promotes. The predicate is `isLegacySourceId` (`lib/issues/id-utils.mjs`): one token matching `^[A-Za-z0-9][A-Za-z0-9._-]*$`, not `gh-`-prefixed (in any case), not all digits. It rejects whitespace, control characters and a leading `-`, so an alias can neither split into several `Legacy ID` elements nor inject extra ones. `isLegacySourceId` is used here on purpose, not `isIssueId` (BEH-11): `gh-` and all-digit values are github references, and rejecting them as aliases is intended, since accepting one would let the same input name two different items. A failing value refuses the whole item with `INVALID_ALIAS` naming the source ID; nothing is trimmed, escaped or dropped. In a migration this is a pre-write check, collected under BEH-10.

- **BEH-9** — **When** a migration source issue's `external_ref` names an issue that already exists in the migration's target repository (a GitHub URL, `owner/repo#n` or `repo#n` resolving to that repository) **then** the migration does not create it. It is skipped, the report lists it under `skipped_existing` with its source ID and the existing target ID, and the run continues. A reference to any other repository is copied into the new issue's body as a link.

- **BEH-10** — **When** a migration's pre-write checks (dry run or real) find problems **then** they check every in-scope item and report all problems in one result, each naming its source ID and code. A run with any problem writes nothing.

- **BEH-11** — **When** any adev component checks whether a string is an issue ID on any backend (session capture `issue:`/`epic:` in `lib/session-capture.mjs`, retro issue-id validation in `lib/retro/issue-id-validation.mjs`, migration source checks) **then** it calls `isIssueId(value)`, exported from `lib/issues/identity.mjs`, and not `parseId` or `isLegacySourceId` directly. `isIssueId` is true when the value is a github ID in canonical form (`parseId` returns a github result: `gh-<n>` or `gh-<owner>.<repo>.<n>`) or when it passes `isLegacySourceId`, and false otherwise, so a value with whitespace or a control character is never an issue ID. It is the one predicate for "is this an issue ID on any backend?". `isLegacySourceId` alone does not answer that question, because it rejects every github ID on purpose (BEH-8). `parseId` remains the parser for adev's tiered hierarchy and is used only where tier semantics are needed.

- **BEH-12** — **When** the GitHub `Legacy ID` field is read **then** it is split on single spaces into aliases. A single value written before this spec is a one-element list. Each element must satisfy the ID predicate; an element that fails it fails the read of that item with `GITHUB_INVALID_FIELD_VALUE`. The predicate here is `isLegacySourceId` on purpose, not `isIssueId` (BEH-11): a `gh-` or all-digit element is a github reference, and rejecting it is intended. When the field is written, its elements are joined with single spaces, each having passed the predicate at write time (BEH-8). The migration provenance checks (duplicate and foreign values) apply per element; the check that finds one element on two target items keeps `GITHUB_AMBIGUOUS_LEGACY_ID`, because it inspects target-board state and is not a lookup.

**Transition for existing boards.**

- **BEH-13** — **When** the beads adapter reads an item whose whole `external_ref` has an adev ID's shape (`issue-…`, `epic-…`, `bd-…`), meaning it matches the anchored `LEGACY_RE` and passes the ID predicate, **then** that value is reported as the item's first alias, and the item's `external_ref` is reported empty. The predicate here is `isLegacySourceId` on purpose, not `isIssueId` (BEH-11): an alias never takes a github reference's `gh-` or all-digit form, and rejecting those is intended. Nothing is rewritten on the board. Any other `external_ref` value, including one that only contains an adev ID, is a reference (BEH-4).
- **BEH-14** — **When** the json adapter reads a board written before this spec **then** each record's existing `id` is its ID and `aliases` is empty. Nothing changes for json users.
### Postconditions

- On every backend, an issue's `id` is the backend's own key, and every former ID it has had resolves to it.
- No code path reads a user's reference field as an ID.
- After any migration, every source ID and every alias it carried resolves on the target.
- The shared conformance suite runs against json, beads and github, and includes the identity cases in the Acceptance Criteria.

### Error Cases
| Condition | Expected Behavior | Error Code |
|---|---|---|
| Input matches no ID and no alias, in `get()` | Return `null`, per the `IssueManager` contract | none (`get()` returns `null`) |
| Input matches no ID and no alias, in a mutating method or CLI command | Fail, naming the input through `echoValue` | `NOT_FOUND` |
| An alias is held by more than one issue, on any backend | Fail, naming the input and the matching IDs through `echoValue`; on github this replaces `GITHUB_AMBIGUOUS_LEGACY_ID` for lookups | `AMBIGUOUS_ALIAS` |
| An alias about to be written (json `aliases`, `agent_context.adev.aliases`, a `Legacy ID` element, one BEH-8 copies or BEH-13 promotes) fails the ID predicate | Refuse the whole item, naming the source ID; trim, escape or drop nothing; in a migration, collect it with the other pre-write failures | `INVALID_ALIAS` |
| A beads item's native parent edge disagrees with `agent_context` | Use the native edge; warn | `PARENT_LINK_CONFLICT` (warning) |
| A migration item references an issue already in the target repository | Skip it, list it in the report, continue | `skipped_existing` (report entry, not an error) |
| A migration item fails any pre-write check | Collect every failure; write nothing; exit 1 | each item's own code |
| A migration provenance check finds one `Legacy ID` element on two target items | Stop before any write (target-board state, not a lookup) | `GITHUB_AMBIGUOUS_LEGACY_ID` |
| A `Legacy ID` element fails the ID predicate | Fail the read of that item, naming the element | `GITHUB_INVALID_FIELD_VALUE` |
### What changes for users

- **beads users:** adev shows br ids where it showed adev IDs (`fde-3n6g` instead of `issue-qlht3q`). Every adev ID they used before still resolves. `external_ref` is theirs again.
- **json users:** nothing visible.
- **github users:** `Legacy ID` may hold more than one ID after a chained migration.

## System Constitution Reference

- **Minimize external dependencies.** The shared resolver and predicate are Node built-ins only, in `lib/issues/`.
- **Skills are primarily markdown.** Skills keep naming issues by whatever `adev issues` prints. The identity rules live in the adapters and `lib/issues/identity.mjs`, not in skill prose.
- **Hook protocol compliance.** Unchanged: no hook reads issue IDs.

## Module Impact Map
| Module | Impact | Changes Required |
|---|---|---|
| task-management (beads adapter) | High | ID from br id; aliases from `agent_context` plus legacy `external_ref` (BEH-13); stop writing `external_ref`; native parents (BEH-6); epic by type (BEH-7); dependency mapping by br id |
| task-management (github adapter, migrate) | High | `Legacy ID` as alias list (BEH-12); generic alias rule (BEH-8); skip existing (BEH-9); collect all failures (BEH-10) |
| task-management (json adapter) | Low | report `aliases: []` and `external_ref`; accept aliases on migration create |
| task-management (shared) | Medium | new `lib/issues/identity.mjs` (resolver); conformance suite extended and run for beads |
| session-awareness (session capture) | Low | `issue:`/`epic:` checked with `isIssueId` (BEH-11) |
| retro (`lib/retro/issue-id-validation.mjs`) | Low | issue IDs checked with `isIssueId` (BEH-11) |
| autonomous-bugfix-loop | Low | IDs it stores and prints are backend IDs; check eligibility prefix matching against native ids |
## Integration Points
1. **`backend-adapters.spec.md` (validated, revision 3).** Behaviors 8, 11, 13b, 19, 20, 21, 25 and 26, plus the "stores adev ids in br external_ref" criterion, encode the beads mapping this spec replaces. They change through a lockstep amendment, `backend-adapters-rev-4-native-identity.spec.md`.
2. **`backend-migration.spec.md` (validated, revision 2) and its pending revision-3 GitHub-target amendment.** The `legacy_id` idempotency source (BEH-4) and provenance checks (BEH-11) there apply per alias element. Changed through `backend-migration-rev-4-alias-identity.spec.md`.
3. **`github-board-backend.spec.md` (implemented).** Updated in place as part of implementation. What changes:
   - BEH-29: `Legacy ID` = the source ID becomes the alias list of this spec's BEH-12 (the source ID followed by the source item's aliases, per BEH-8).
   - BEH-30: the re-run's matching against `legacy_id` reads each element of the list, not the whole value.
   - BEH-34: lookup ambiguity throws `AMBIGUOUS_ALIAS` (this spec's BEH-3) instead of `GITHUB_AMBIGUOUS_LEGACY_ID`. "No match → `get()` returns `null`, and every mutating method throws `NOT_FOUND`" is kept. The migration provenance check that finds one `Legacy ID` element on two target items keeps `GITHUB_AMBIGUOUS_LEGACY_ID`, because that is target-board state, not a lookup.
   - The decoder predicate `legacy_id(value)` in `lib/issues/github/decode.mjs` checks each space-separated element with the ID predicate instead of testing the whole value once.
4. **PR #454.** Supplies `isLegacySourceId`, the alias predicate (BEH-8, BEH-12, BEH-13); this spec's BEH-11 adds `isIssueId`, the one any-backend ID predicate. #454 lands first with "Refs #452"; this spec's implementation closes #452.
5. **Not affected:** `lib/tracker-sync-links.mjs` keys its own log by a field also named `external_ref`. That is a separate store with its own meaning.
## Actionable Task Map
| Task | Description | Estimated Complexity |
|---|---|---|
| Shared resolver | `lib/issues/identity.mjs`: `resolveIssueId`, `isIssueId` (BEH-11), alias de-duplication, `AMBIGUOUS_ALIAS` | small |
| Beads identity | ID from br id, alias reading incl. BEH-13 transition, stop writing `external_ref`, dependency mapping by br id | medium |
| Beads parents and epics | Native parent edges (BEH-6), epic by `issue_type` (BEH-7) | small |
| GitHub alias list | `Legacy ID` split/join, per-element predicate and provenance checks | small |
| Generic migration | BEH-8 alias rule for json→beads, beads→github, json→github; link rewrite through the map | medium |
| Migration checks | BEH-9 skip-existing with report entry; BEH-10 collect all failures | medium |
| ID predicate consumers | session capture and retro switch to `isIssueId` | small |
| Conformance | identity cases added to `contract-cases.mjs`; a beads conformance runner | medium |
| Amendments | `backend-adapters` rev 4, `backend-migration` rev 4; `github-board-backend` updated in place | small |
| End-to-end check | migrate the `fxt` scratch board into a scratch project in `adev-fixtures` (fixture token), verify, delete the project | small |
## Acceptance Criteria
- [ ] On json, beads and github, `get`/`list` report `id` as the backend's own key and report `aliases` and `external_ref` separately (BEH-1), asserted by shared conformance cases that run for all three.
- [ ] The beads adapter's create mints nothing, writes no adev ID or alias into `external_ref`, and passes `--external-ref` only when a user's reference is supplied (BEH-2).
- [ ] Migrating a json item whose `external_ref` holds a user's reference to beads lands that value in the new item's br `external_ref` unchanged, and it is never read back as an ID or alias (BEH-2, BEH-4).
- [ ] `resolveIssueId` resolves by ID, then by alias, fails `NOT_FOUND` and `AMBIGUOUS_ALIAS` as specified, and is the only lookup the adapters use (BEH-3).
- [ ] On json, beads and github, `get()` with an input that matches no ID and no alias returns `null`, and `update`, `close`, `claim` and the CLI with the same input fail `NOT_FOUND` (BEH-3).
- [ ] On github, an old ID held as a `Legacy ID` element by two items fails `AMBIGUOUS_ALIAS`, not `GITHUB_AMBIGUOUS_LEGACY_ID`, from both `get()` and mutations; the migration provenance check that finds one element on two target items still stops with `GITHUB_AMBIGUOUS_LEGACY_ID` (BEH-3, BEH-12).
- [ ] An input or alias containing an ANSI escape sequence, a newline, or more than 80 characters is echoed in `NOT_FOUND` and `AMBIGUOUS_ALIAS` messages with every control character escaped and the value capped at 80 characters (BEH-3).
- [ ] A beads item whose `external_ref` is a GitHub URL, a `repo#n` reference or a path keeps its br id as `id`, keeps the value as `external_ref`, and is never matched by the resolver (BEH-4).
- [ ] A dependency or parent stored as an alias is reported by the target's ID (BEH-5).
- [ ] A child created with `br --parent` reports its parent; a conflicting `agent_context` parent produces `PARENT_LINK_CONFLICT` (BEH-6).
- [ ] An epic created with `br create -t epic` and no `external_ref` is listed as an epic (BEH-7).
- [ ] Migrating json→beads, beads→github and json→github each produce target IDs of the target's own form, with the source ID and its aliases as the target's aliases, and links rewritten (BEH-8).
- [ ] An alias containing a space, a newline or another control character, starting with `-`, starting with `gh-`, or all digits, whether supplied as json `aliases`, `agent_context.adev.aliases` or a `Legacy ID` element, or carried by a migration, refuses the whole item with `INVALID_ALIAS` naming the source ID; nothing is written for that item and no value is trimmed or escaped. A migration dry run with several such items reports all of them (BEH-8, BEH-10).
- [ ] A beads→github dry run on a board with the six `fxt` shapes (no reference, an adev ID, a target-repo URL, a `repo#n`, a path, a dotted child) completes, lists the target-repo item under `skipped_existing`, and plans every other item under its br id (BEH-9, BEH-10).
- [ ] A dry run with several invalid items reports all of them and writes nothing (BEH-10).
- [ ] Session capture and retro accept `fde-3n6g`, `adev-plugin-j7pq.3`, `gh-12` and `gh-owner.repo.3` as issue IDs, and reject a value containing whitespace or a control character (BEH-11).
- [ ] `isIssueId` in `lib/issues/identity.mjs` returns true for `fde-3n6g`, `adev-plugin-j7pq.3`, `issue-x7k2m9`, `gh-12` and `gh-owner.repo.3`, and false for `12`, `fde-kit#108`, a URL, and a value containing a space, a newline or an ANSI escape; `isLegacySourceId` still rejects `gh-12` and `12` (BEH-8, BEH-11).
- [ ] A `Legacy ID` of `fde-3n6g issue-qlht3q` resolves by either element; a pre-existing single value still resolves (BEH-12).
- [ ] On an existing beads board, every `issue-N`, `issue-x7k2m9` and `epic-…` previously stored in `external_ref` resolves to its item, and no board record is rewritten by a read (BEH-13).
- [ ] A beads `external_ref` that contains an adev ID but is not one as a whole (`issue-x7k2m9 see notes`) is reported as a reference, not an alias (BEH-13).
- [ ] An existing json board reads with unchanged IDs and empty aliases (BEH-14).
- [ ] The `fxt` scratch board migrates end to end into a scratch project in `adev-fixtures`; every source ID and alias resolves there; the project is deleted afterwards.
- [ ] All quality gates pass (`npm test`).
