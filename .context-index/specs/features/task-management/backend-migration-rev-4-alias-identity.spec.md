---
charter: task-management
kind: action
status: review-passed
risk_level: high
revision: 2
charter-revision: 6
amends: .context-index/specs/features/task-management/backend-migration.spec.md
target-revision: 4
created: 2026-11-30
updated: 2026-11-30
tracker-ref: "GitHub #452; PR #454"
---

# Amendment: Live Spec: Backend Migration (targeting rev 4)

> This spec **amends** `.context-index/specs/features/task-management/backend-migration.spec.md` targeting revision 4.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.

Revision 4, not 3: `backend-migration-rev-3-github-target.spec.md` targets revision 3 and adds the github target. This amendment changes how every migration path carries identity, including the github path that one defines, and is read on top of it.

## Amendment Rationale

`.context-index/specs/cross-cutting/issue-identity.spec.md` defines one identity rule for every migration: the target issue's ID is the target backend's own, and the source ID plus the source's aliases become the target's aliases (identity spec BEH-8). Today the json → beads path carries the source ID into beads' `external_ref`, and the beads → github path writes the source adapter's reported ID into a single `legacy_id`. On a real beads board that reported ID is often a user's reference (a GitHub URL, `repo#n`, a path), so the github migration aborts at the first such item, and items with an adev ID in `external_ref` migrate under that ID instead of their native one (GitHub #452; PR #454 test report; the `fxt` scratch-board reproduction).

## Behavioral Delta
**Identity on every path (new).** For json → beads, beads → json, json → github and beads → github, a created target item's ID is the target's own, and its aliases are the source item's ID followed by the source item's aliases, de-duplicated (identity spec BEH-8). No path reads a source item's `external_ref` as its ID. A source item's `external_ref` is a user's reference and is carried to the target unchanged (identity spec BEH-4): on json → beads the beads adapter passes it to `br create` as `--external-ref`, so it lands in br `external_ref` as given; on beads → json it is copied into the json item's `external_ref`; on github it goes into the issue body. A beads `external_ref` that identity spec BEH-13 reports as an alias (it matches the anchored `LEGACY_RE` and passes the ID predicate) is carried as that alias, not as a reference. adev never writes an adev ID or alias into br `external_ref`. On the json → beads path this replaces writing the source ID into br `external_ref`: the json ID is recorded as the target item's first alias in `agent_context.adev.aliases`.

Every alias a migration writes, the source ID and each source alias including one BEH-13 promoted, is checked with the ID predicate (`isLegacySourceId`, `lib/issues/id-utils.mjs`) before any write. A failing value refuses the whole item with `INVALID_ALIAS` naming its source ID; nothing is trimmed or escaped. The failure is collected with the other pre-write checks (identity spec BEH-10).

A source item counts as already migrated when its source ID is an element of a target item's aliases, on all four paths: json `aliases` on a json target, `agent_context.adev.aliases` on a beads target (plus any adev ID an earlier run left in br `external_ref`, which BEH-13 reports as an alias), and `legacy_id` on github. Such an item is counted under `skipped` (and under `already_migrated` in a dry run) and is not re-created. This replaces base Behavior 11's json → beads check ("`.beads-map.json` entry present") and its beads → json match on title and `spec_ref` or an original ID in the target's notes metadata, and it replaces Postcondition 2: no `.beads-map.json` entry is written or read. A source ID held as an alias by more than one target item fails `AMBIGUOUS_ALIAS` naming the matching target IDs, with echoed values passed through `echoValue`; on github that case keeps `GITHUB_AMBIGUOUS_LEGACY_ID` (rev-3 BEH-11). The resume state file only orders the run; the target's aliases decide what is skipped, so a rerun without a state file recreates nothing.

**Links (clarified).** `epicId`, `parent_id` and dependencies are rewritten to target IDs through the run's source-to-target map, keyed by source ID. A source link that names an alias is first resolved to its source ID (identity spec BEH-5).

**`legacy_id` as a list (github path; rev-3 BEH-4 and BEH-11 read per element).** `legacy_id` holds the target item's aliases, space-separated, source ID first. This supersedes GitHub spec BEH-29's `Legacy ID` format ("`Legacy ID` = the source ID") and rev-3 BEH-11's statement that `Legacy ID` "holds only the source ID … and this amendment does not change its format". The rule is identity spec BEH-12. The decoder and resolver change that follows (the predicate `legacy_id(value)` in `lib/issues/github/decode.mjs` checks each space-separated element with the ID predicate instead of `parseId` over the whole value, and GitHub spec BEH-30's matching reads per element) is owned by identity spec Integration Point 3 and lands in `github-board-backend.spec.md` in place. Each element is checked with the ID predicate before it is written; a failing element refuses the item with `INVALID_ALIAS`. The idempotency source of truth (rev-3 BEH-4) matches a source item when its source ID equals any element. The provenance checks (rev-3 BEH-11) apply per element: an element held by two target items fails `GITHUB_AMBIGUOUS_LEGACY_ID`; an element that is neither a source ID nor an alias of an in-scope source item fails `MIGRATE_TARGET_FOREIGN_LEGACY_ID`. A pre-existing single value is a one-element list.

**Existing target issues (new, identity spec BEH-9).** A source item whose `external_ref` names an issue in the target repository (a GitHub URL, `owner/repo#n`, or `repo#n` resolving to it) is not created. The report lists it under `skipped_existing` with its source ID and the existing target ID, and the run continues. It does not count toward `would_create` or `created`, and dependencies to it are reported as unreplayed with both IDs named.

**All failures in one result (new, identity spec BEH-10).** The pre-write checks run over every in-scope item and collect every failure, each naming its source ID and code, before any write. A dry run reports them all and exits 1; a real run reports them all and writes nothing.

**Unchanged:** confirmation, the sentinel and read-only retirement, the resume state file, `--include-closed`, the manifest never being written, and the board-granularity invariant.
## Decisions of Record

<!-- adev:decision DEC-1 blockers=wiring-reviewer:write-only-state:fb170fdc -->
- **DEC-1** — Should a migration to beads write a source reference into br `external_ref`, or drop it with a report entry? → **Write to br `external_ref`**. The adapter amendment and identity BEH-2 need a "reference only, never an adev ID" carve-out. A criterion is added. A user's reference is carried into br external_ref unchanged; adev never writes an adev ID there.

## Acceptance Criteria
- [ ] json → beads creates beads items with br ids and records each json ID as the first alias; no adev ID or alias is written into br `external_ref`.
- [ ] json → beads carries a json item's reference into br `external_ref` unchanged: an item with `external_ref` `owner/repo#12` arrives with br `external_ref` `owner/repo#12`, and its json ID only in `agent_context.adev.aliases`.
- [ ] json → beads and beads → json: a rerun with `.migrate-state.json` deleted and no `.beads-map.json` creates nothing; every item whose source ID is an element of a target item's aliases is counted under `skipped`. A beads target where an earlier run left the json ID in br `external_ref` is detected the same way.
- [ ] beads → github writes `legacy_id` as the source br id followed by any aliases; an item with `external_ref: issue-qlht3q` arrives with `legacy_id` `fde-… issue-qlht3q`.
- [ ] A target `Legacy ID` of `fde-3n6g issue-qlht3q` decodes as a two-element list instead of failing the `legacy_id` predicate, and the issue resolves by either element.
- [ ] A rerun after a partial migration skips every item whose source ID is an element of a target `legacy_id`.
- [ ] A target `legacy_id` element held twice fails `GITHUB_AMBIGUOUS_LEGACY_ID`; a foreign element fails `MIGRATE_TARGET_FOREIGN_LEGACY_ID`; a pre-existing single value is accepted.
- [ ] A source item with an alias that fails the ID predicate (whitespace, a control character, a leading `-`, a `gh-` prefix, all digits) is refused with `INVALID_ALIAS` naming its source ID, the value is neither trimmed nor escaped, and the run writes nothing.
- [ ] An item referencing an issue in the target repository is listed under `skipped_existing` and not created; a reference to another repository is copied into the new issue's body.
- [ ] A dry run on a board with several invalid items lists every one and exits 1 without writing.
- [ ] The `fxt` scratch board (six `external_ref` shapes, a dotted child, a dependency) dry-runs cleanly against a scratch project in `adev-fixtures`, then migrates, and every source ID and alias resolves on the target.
