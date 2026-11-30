---
charter: task-management
kind: behavioral
status: review-passed
risk_level: medium
revision: 2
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
`.context-index/specs/cross-cutting/issue-identity.spec.md` makes each backend's own key the issue ID on every backend, keeps former IDs as aliases, and stops treating a user's reference field as identity. The base spec puts adev's ID in br's `external_ref` column (Behaviors 8, 11, 13b, 19, 20, 21, 25 and 26 and the "stores adev ids in br external_ref" criterion). On real boards `external_ref` also holds GitHub URLs, `repo#n` references and paths, which adev then reports as issue IDs (GitHub #452; PR #454 test report; the `fxt` scratch-board reproduction). This amendment replaces the beads identity mapping, including the create path (Behavior 8) and the legacy-sidecar replay (Behavior 26) that write adev IDs into `external_ref`. After it, `external_ref` carries only a user's reference, unchanged. The json adapter changes only by reporting `aliases` and `external_ref`.
## Behavioral Delta
**Behavior 8, replaced:**

> **When** an issue is created via the beads adapter **then** it runs `br create` with title, type, and priority as discrete arguments via `execFileSync('br', ['create', title, '--type', type, '--priority', String(priority), …, '--agent-context', json, '--json'])`. No adev ID is passed; br assigns the ID (Behavior 25). `--external-ref` appears only when the caller supplies a user's reference, including a migration create copying the source item's reference, and it carries that value unchanged. It never carries an adev ID or an alias. All `br` CLI invocations MUST use `execFileSync` with arguments as an array — never string interpolation or `execSync` with a command string — to prevent shell injection.

**Behavior 11, replaced:**

> **When** `list()` is called on the beads adapter **then** it runs `br list -s all --json` and reports each item's `id` as its br id, its `aliases` per the identity spec (BEH-1, BEH-13), its `external_ref` unchanged, and its metadata from `agent_context`. It excludes epics (Behavior 19) and applies filters (status, type, epicId, planRef) in-process. Closed issues are included, matching the json backend.

**Behavior 13b, replaced:**

> **When** `createEpic()` or `updateEpic()` is called on the beads adapter **then** it creates or updates a native `br` issue of type `epic`. It never writes an adev ID or an alias into `external_ref`; it passes `--external-ref` only to carry a user's reference (Behavior 8), and the epic's ID is its br id.

**Behavior 19, replaced:**

> **When** epics are created, listed, or updated **then** they are native beads issues of `issue_type: epic`, and that type alone decides whether an item is an epic. An item whose `external_ref` starts with `epic-` but whose type is not `epic` is still an epic (boards written before this amendment). Epics are the `listEpics()` collection and are excluded from `list()`, mirroring the json backend's separate `epics` array.

**Behavior 20, mapping replaced:**

> The complete mapping is: issue ID → br id; former IDs → `agent_context.adev.aliases`, plus an `external_ref` that matches the anchored `LEGACY_RE` and passes the ID predicate on boards written before this amendment (identity spec BEH-13); user reference → br `external_ref`, carried unchanged and never read as identity; claim holder (`owner`) → br `assignee`; `status` / `title` / `priority` / `type` / `notes` → br's own columns; epics → br issues of type `epic`; parent/child → the native br parent-child edge, which wins over `agent_context.adev.parent_id` when the two disagree (identity spec BEH-6); and `epicId`, `planRef`, `planTask`, `spec_ref`, `next_action`, `branch`, `pr`, `claimed_at`, `milestone`, `aliases` → br `agent_context`, namespaced under a top-level `adev` key.

**Behavior 21, replaced:**

> **When** an ID is resolved **then** the adapter scans `br list -s all --json` and passes the scan to the shared resolver (`resolveIssueId` in `lib/issues/identity.mjs`): br id first, then aliases. The resolver never consults `external_ref` except through BEH-13's legacy-alias reading. `get()` returns `null` when nothing matches; `NOT_FOUND` is raised by mutations and the CLI. An alias held by more than one issue fails `AMBIGUOUS_ALIAS`. The input and aliases echoed in `NOT_FOUND` and `AMBIGUOUS_ALIAS` messages pass through `echoValue`. The index stays derived: rebuilt per call, shared only within one method, never written to disk.

**Behavior 25, replaced:**

> **When** an issue or epic is created **then** br assigns its ID; the adapter mints nothing and passes no adev ID to `br create` (Behavior 8). A migration create that supplies a source ID records it as an alias (identity spec BEH-8), checked as described under Alias validation below.

**Behavior 26, replaced:**

> **When** a legacy `.beads-map.json` or a legacy `tasks.json` epic store is present **then** it is folded into beads on first adapter use: each sidecar entry is replayed onto the br issue it names by recording the sidecar's adev ID as the first element of that issue's `agent_context.adev.aliases`, ahead of any aliases it already has, merged with the entry's other `agent_context` fields (and `assignee`, when the sidecar recorded an owner br does not have). Legacy epics are re-created as native br epics with their `epic-N` ID as the first element of `agent_context.adev.aliases`. No step writes `external_ref`. Every step is keyed on that alias: an entry whose adev ID is already an alias of some item, including one read from a legacy `external_ref` under identity spec BEH-13, is skipped, so a re-run is a no-op and a half-finished run resumes. Migrated files are RENAMED (`.migrated-<timestamp>`), never deleted; `tasks.json` is retired only when it held no issues of its own.

**Alias validation (new):** every alias the beads adapter writes into `agent_context.adev.aliases` (on create, update, a migration create, or the Behavior 26 replay) and every alias the json adapter writes into `aliases` is checked at write time with the ID predicate (`isLegacySourceId` in `lib/issues/id-utils.mjs`: one token matching `^[A-Za-z0-9][A-Za-z0-9._-]*$`, not `gh-`-prefixed, not all digits). A failing value refuses the whole item with `INVALID_ALIAS`, naming the source ID; nothing is trimmed or escaped. An `external_ref` is promoted to an alias by identity spec BEH-13 only when it matches the anchored `LEGACY_RE` and passes the same predicate.

**Dependencies:** "blocks" edges are reported by br id. The `br id → adev id` translation the adapter applies today is removed, along with the `adevIdByBrId` map.

**Acceptance criterion, replaced:** "Beads adapter stores adev ids in br `external_ref` and keeps NO sidecar file" becomes: "Beads adapter reports br ids as issue IDs, keeps former IDs as aliases in `agent_context`, never writes an adev ID or alias into `external_ref` (it passes `--external-ref` only to carry a user's reference), and keeps NO sidecar file."

**Tiered child ids row (constraints table), unchanged in substance:** beads still mints no tiered `e1.f2.t3` ids; a child's ID is br's dotted id (`fde-pj4r.20`).

**json adapter:** records gain `aliases` (default `[]`, each checked as described under Alias validation) and pass `external_ref` through; IDs are unchanged (identity spec BEH-14).
## Acceptance Criteria
- [ ] On a beads board, `list()`, `get()` and `listEpics()` report br ids as `id`; an item created with `br create` and no `external_ref` is fully addressable by adev.
- [ ] `create()` and `createEpic()` pass no adev ID to `br create`, and br assigns the ID (Behaviors 8, 25). With no user reference supplied the argv has no `--external-ref`; with one supplied, `--external-ref` carries that reference unchanged.
- [ ] A migration create that supplies a source ID runs `br create` without that ID, reports the br id as `id`, and records the source ID as the first element of `agent_context.adev.aliases`.
- [ ] A json → beads migration lands each json item's reference in br `external_ref` unchanged, and its json ID in `agent_context.adev.aliases`, never in `external_ref`.
- [ ] An item whose `external_ref` is `issue-…`, `epic-…` or `issue-N` reports that value as its first alias and an empty `external_ref`; the board record is not rewritten.
- [ ] An item whose `external_ref` is a GitHub URL, `repo#n` or a path reports it as `external_ref`, keeps its br id as `id`, and is not matched by lookup on that value.
- [ ] A legacy `.beads-map.json` entry is replayed as the first element of the named br issue's `agent_context.adev.aliases`, and a legacy `tasks.json` epic is re-created with its `epic-N` ID as its first alias; neither step writes `external_ref`, and a second run writes nothing (Behavior 26).
- [ ] An alias that fails `isLegacySourceId` (whitespace, a control character, a leading `-`, a `gh-` prefix, or all digits) refuses the whole item with `INVALID_ALIAS` naming the source ID, on create, update, migration and the sidecar replay; nothing is written, trimmed or escaped.
- [ ] `br create -t epic` with no `external_ref` is listed by `listEpics()` and excluded from `list()`.
- [ ] A child created with `br --parent` reports its parent's br id as `parent_id`; a conflicting `agent_context` parent produces `PARENT_LINK_CONFLICT`.
- [ ] A dependency on a URL-referenced item is reported by that item's br id.
- [ ] The beads adapter passes the shared conformance suite, including the identity cases.
- [ ] The json adapter reports `aliases: []` on existing boards with unchanged IDs.
