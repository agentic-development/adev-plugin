---
charter: task-management
kind: behavioral
status: review-pending
risk_level: high
revision: 1
charter-revision: 3
amends: .context-index/specs/features/task-management/backend-adapters.spec.md
target-revision: 4
created: 2026-11-30
updated: 2026-11-30
tracker-ref: "GitHub #452; PR #454"
---

# Amendment: Live Spec: Backend Adapters and Registry (targeting rev 4)

> This spec **amends** `.context-index/specs/features/task-management/backend-adapters.spec.md` targeting revision 4.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.

## Amendment Rationale

`.context-index/specs/cross-cutting/issue-identity.spec.md` makes each backend's own key the issue ID on every backend, keeps former IDs as aliases, and stops treating a user's reference field as identity. The base spec puts adev's ID in br's `external_ref` column (Behaviors 11, 13b, 19, 20, 21, 25 and the "stores adev ids in br external_ref" criterion). On real boards `external_ref` also holds GitHub URLs, `repo#n` references and paths, which adev then reports as issue IDs (GitHub #452; PR #454 test report; the `fxt` scratch-board reproduction). This amendment replaces the beads identity mapping. The json adapter changes only by reporting `aliases` and `external_ref`.

## Behavioral Delta

**Behavior 11, replaced:**

> **When** `list()` is called on the beads adapter **then** it runs `br list -s all --json` and reports each item's `id` as its br id, its `aliases` per the identity spec (BEH-1, BEH-13), its `external_ref` unchanged, and its metadata from `agent_context`. It excludes epics (Behavior 19) and applies filters (status, type, epicId, planRef) in-process. Closed issues are included, matching the json backend.

**Behavior 13b, replaced:**

> **When** `createEpic()` or `updateEpic()` is called on the beads adapter **then** it creates or updates a native `br` issue of type `epic`. It writes no `external_ref`, and the epic's ID is its br id.

**Behavior 19, replaced:**

> **When** epics are created, listed, or updated **then** they are native beads issues of `issue_type: epic`, and that type alone decides whether an item is an epic. An item whose `external_ref` starts with `epic-` but whose type is not `epic` is still an epic (boards written before this amendment). Epics are the `listEpics()` collection and are excluded from `list()`, mirroring the json backend's separate `epics` array.

**Behavior 20, mapping replaced:**

> The complete mapping is: issue ID → br id; former IDs → `agent_context.adev.aliases`, plus an `external_ref` with an adev ID's shape on boards written before this amendment (identity spec BEH-13); user reference → br `external_ref`, never read as identity; claim holder (`owner`) → br `assignee`; `status` / `title` / `priority` / `type` / `notes` → br's own columns; epics → br issues of type `epic`; parent/child → the native br parent-child edge, which wins over `agent_context.adev.parent_id` when the two disagree (identity spec BEH-6); and `epicId`, `planRef`, `planTask`, `spec_ref`, `next_action`, `branch`, `pr`, `claimed_at`, `milestone`, `aliases` → br `agent_context`, namespaced under a top-level `adev` key.

**Behavior 21, replaced:**

> **When** an ID is resolved **then** the adapter scans `br list -s all --json` and passes the scan to the shared resolver (`resolveIssueId` in `lib/issues/identity.mjs`): br id first, then aliases. The resolver never consults `external_ref` except through BEH-13's legacy-alias reading. The index stays derived: rebuilt per call, shared only within one method, never written to disk.

**Behavior 25, replaced:**

> **When** an issue or epic is created **then** br assigns its ID; the adapter mints nothing. A migration create that supplies a source ID records it as an alias (identity spec BEH-8).

**Dependencies:** "blocks" edges are reported by br id. The `br id → adev id` translation the adapter applies today is removed, along with the `adevIdByBrId` map.

**Acceptance criterion, replaced:** "Beads adapter stores adev ids in br `external_ref` and keeps NO sidecar file" becomes: "Beads adapter reports br ids as issue IDs, keeps former IDs as aliases in `agent_context`, never writes `external_ref`, and keeps NO sidecar file."

**Tiered child ids row (constraints table), unchanged in substance:** beads still mints no tiered `e1.f2.t3` ids; a child's ID is br's dotted id (`fde-pj4r.20`).

**json adapter:** records gain `aliases` (default `[]`) and pass `external_ref` through; IDs are unchanged (identity spec BEH-14).

## Acceptance Criteria

- [ ] On a beads board, `list()`, `get()` and `listEpics()` report br ids as `id`; an item created with `br create` and no `external_ref` is fully addressable by adev.
- [ ] `create()` and `createEpic()` run `br create` without `--external-ref`.
- [ ] An item whose `external_ref` is `issue-…`, `epic-…` or `issue-N` reports that value as its first alias and an empty `external_ref`; the board record is not rewritten.
- [ ] An item whose `external_ref` is a GitHub URL, `repo#n` or a path reports it as `external_ref`, keeps its br id as `id`, and is not matched by lookup on that value.
- [ ] `br create -t epic` with no `external_ref` is listed by `listEpics()` and excluded from `list()`.
- [ ] A child created with `br --parent` reports its parent's br id as `parent_id`; a conflicting `agent_context` parent produces `PARENT_LINK_CONFLICT`.
- [ ] A dependency on a URL-referenced item is reported by that item's br id.
- [ ] The beads adapter passes the shared conformance suite, including the identity cases.
- [ ] The json adapter reports `aliases: []` on existing boards with unchanged IDs.
