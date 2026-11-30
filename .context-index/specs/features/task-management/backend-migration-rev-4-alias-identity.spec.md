---
charter: task-management
kind: action
status: review-pending
risk_level: high
revision: 1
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

**Identity on every path (new).** For json → beads, beads → json, json → github and beads → github, a created target item's ID is the target's own, and its aliases are the source item's ID followed by the source item's aliases, de-duplicated (identity spec BEH-8). No path reads a source item's `external_ref` as its ID; `external_ref` is copied through as a reference, or into the issue body on github. On the json → beads path this replaces writing the source ID into br `external_ref`.

**Links (clarified).** `epicId`, `parent_id` and dependencies are rewritten to target IDs through the run's source-to-target map, keyed by source ID. A source link that names an alias is first resolved to its source ID (identity spec BEH-5).

**`legacy_id` as a list (github path; rev-3 BEH-4 and BEH-11 read per element).** `legacy_id` holds the target item's aliases, space-separated, source ID first. The idempotency source of truth (rev-3 BEH-4) matches a source item when its source ID equals any element. The provenance checks (rev-3 BEH-11) apply per element: an element held by two target items fails `GITHUB_AMBIGUOUS_LEGACY_ID`; an element that is neither a source ID nor an alias of an in-scope source item fails `MIGRATE_TARGET_FOREIGN_LEGACY_ID`. A pre-existing single value is a one-element list.

**Existing target issues (new, identity spec BEH-9).** A source item whose `external_ref` names an issue in the target repository (a GitHub URL, `owner/repo#n`, or `repo#n` resolving to it) is not created. The report lists it under `skipped_existing` with its source ID and the existing target ID, and the run continues. It does not count toward `would_create` or `created`, and dependencies to it are reported as unreplayed with both IDs named.

**All failures in one result (new, identity spec BEH-10).** The pre-write checks run over every in-scope item and collect every failure, each naming its source ID and code, before any write. A dry run reports them all and exits 1; a real run reports them all and writes nothing.

**Unchanged:** confirmation, the sentinel and read-only retirement, the resume state file, `--include-closed`, the manifest never being written, and the board-granularity invariant.

## Acceptance Criteria

- [ ] json → beads creates beads items with br ids and records each json ID as the first alias; no `external_ref` is written.
- [ ] beads → github writes `legacy_id` as the source br id followed by any aliases; an item with `external_ref: issue-qlht3q` arrives with `legacy_id` `fde-… issue-qlht3q`.
- [ ] A rerun after a partial migration skips every item whose source ID is an element of a target `legacy_id`.
- [ ] A target `legacy_id` element held twice fails `GITHUB_AMBIGUOUS_LEGACY_ID`; a foreign element fails `MIGRATE_TARGET_FOREIGN_LEGACY_ID`; a pre-existing single value is accepted.
- [ ] An item referencing an issue in the target repository is listed under `skipped_existing` and not created; a reference to another repository is copied into the new issue's body.
- [ ] A dry run on a board with several invalid items lists every one and exits 1 without writing.
- [ ] The `fxt` scratch board (six `external_ref` shapes, a dotted child, a dependency) dry-runs cleanly against a scratch project in `adev-fixtures`, then migrates, and every source ID and alias resolves on the target.
