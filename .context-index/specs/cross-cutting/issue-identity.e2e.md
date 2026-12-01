# End-to-end record: `fxt` beads board migrated into `adev-fixtures`

Evidence for identity criterion 22 and migration criterion 11 of
`.context-index/specs/cross-cutting/issue-identity.spec.md` (plan Task 20).

- **Run:** 2026-11-30 (UTC 2026-12-01 02:0x), operator-requested, run from the `spec/cross-cutting/issue-identity` worktree with the checkout's own `cli/index.mjs`.
- **Credential:** a fine-grained personal access token scoped to the `adev-fixtures` org, passed to each command as `GH_TOKEN` from a separate variable. It is not recorded here and was never printed.
- **Target:** repository `adev-fixtures/adev-fixture-board`, scratch Projects v2 board **#8** (`adev-fixture: identity e2e …`), created for this run.
- **Result:** every step passed. Two preparation gaps (below) were worked around, and neither was a code defect.

## Source board

A scratch git repo with a `beads-board` worktree, `br init --prefix fxt`, and seven items (every title starts `adev-fixture:`):

| Key | br ID | `external_ref` | Shape |
|---|---|---|---|
| a | `fxt-1u5` | none | no reference |
| b | `fxt-vk5` | `issue-qlht3q` | an adev ID |
| c | `fxt-dsz` | `https://github.com/adev-fixtures/adev-fixture-board/issues/91` | URL of an existing target-repo issue |
| d | `fxt-tip` | `fde-kit#108` | `repo#n` of another repo |
| e | `fxt-o6y` | `docs/notes.md` | a path |
| f | `fxt-1u5.1` | none | child of a (`br create --parent`) |
| g | `fxt-y70` | none | depends on b (`br dep add g b`); f also depends on c |

Issue #91 was created in the fixture repo and added to board #8 first, because the skip check reads the issue through its project item.

## Steps and results

1. `issues github setup --check` → not ready (9 fields missing).
2. `issues github setup --yes` → created Priority, Owner, Claimed At, Next Action, Spec, Plan, Branch, PR, Legacy ID.
3. **Preparation gap 1:** `setup` leaves four Status options (Backlog, Ready, In Review, Deferred) as a documented manual step, and the migration gate needs them. They were set on board #8 only, through the GraphQL `updateProjectV2Field` call. `setup --check` then reported "Ready".
4. **Preparation gap 2:** the manifest first said `type_source: labels`, and the fixture repo has no `type:*` labels (adev never creates labels). Switching the scratch manifest to `type_source: auto` used the org's issue types instead.
5. **Dry run** (`issues migrate --from beads --to github --dry-run`), exit 0, no `failures` key:

   ```json
   {"source":"beads","target":"github","in_scope":{"issues":6,"epics":0},"already_migrated":0,
    "skipped_existing":[{"source_id":"fxt-dsz","target_id":"gh-91"}],
    "dependencies_unreplayed":[{"from":"fxt-1u5.1","to":"fxt-dsz","target_id":"gh-91"}],
    "would_create":{"issues":6,"epics":0},"dependencies_to_replay":1,
    "github":{"would_create_ids":["fxt-y70","fxt-1u5","fxt-1u5.1","fxt-o6y","fxt-tip","fxt-vk5"],
              "parent_links_to_replay":1,"would_publish":{"titles":6,"notes":2},"estimated_requests":28}}
   ```
6. **Migrate** (`--yes`). The copy completed (6 issues, 2 links), then the run stopped with `MIGRATE_SENTINEL_COMMIT_FAILED`: my scratch `beads-board` branch had no commit, so there was no `HEAD` to commit the sentinel on. The repo's own test fixture makes an initial commit there. This was a scratch-setup gap, not a code defect.
7. After giving the branch its initial commit, a **second dry run** reported `already_migrated: 6`, `would_create: 0`, `parent_links_to_replay: 0`, and the **second real run** finished: created 0, skipped 6, `errors: []`, sentinel committed on `beads-board`. This is the idempotency evidence: a re-run recognized every item by alias with no state-file help.

   ```json
   {"created":{"issues":0,"epics":0},"skipped":6,"errors":[],
    "skipped_existing":[{"source_id":"fxt-dsz","target_id":"gh-91"}],
    "dependencies_unreplayed":[{"from":"fxt-1u5.1","to":"fxt-dsz","target_id":"gh-91"}],
    "github":{"id_map":{"fxt-y70":"gh-92","fxt-1u5":"gh-93","fxt-1u5.1":"gh-94","fxt-o6y":"gh-95","fxt-tip":"gh-96","fxt-vk5":"gh-97"}}}
   ```

## Resolution checks (`adev issues show <input> --json` against the migrated board)

| Input | Resolves to | Aliases reported |
|---|---|---|
| `fxt-1u5` | `gh-93` | `fxt-1u5` |
| `fxt-vk5` | `gh-97` | `fxt-vk5`, `issue-qlht3q` |
| `issue-qlht3q` | `gh-97` | `fxt-vk5`, `issue-qlht3q` |
| `fxt-tip` | `gh-96` | `fxt-tip` |
| `fxt-o6y` | `gh-95` | `fxt-o6y` |
| `fxt-1u5.1` | `gh-94` | `fxt-1u5.1` |
| `fxt-y70` | `gh-92` | `fxt-y70` |
| `fxt-dsz` | not found (exit 1) | n/a: it was skipped, because it **is** `gh-91` (design decision 12) |
| `gh-91` | `gh-91` | n/a: the pre-existing issue |

- **Legacy ID:** item b's `Legacy ID` is `fxt-vk5 issue-qlht3q`, the br ID first, then the alias.
- **Parent link:** `gh-94` has parent `gh-93`.
- **Dependency:** `gh-92` depends on `gh-97` (g depends on b).
- **Link to the skipped item:** f's dependency on c was **not replayed** and is listed under `dependencies_unreplayed`.
- **References in bodies:** the `fde-kit#108` and `docs/notes.md` references are in `gh-96` and `gh-95` inside the `<<<ADEV-PACK-…>>>` untrusted-text fence. The adev-ID reference on b is an alias and leaves `gh-97`'s notes empty.

## Cleanup

- Deleted **project #8 only**, by the number recorded at creation, after checking its title was the scratch title. Remaining projects in `adev-fixtures`: `[{"number":1,"title":"adev-fixture: conformance"}]`.
- Left in `adev-fixture-board`: issues **#91** (created as the pre-existing issue) and **#92 to #97** (created by the migration). The repository already held earlier fixture issues, and the bounded delete covers the project, not issues.
- The token lives only in the operator's shell environment and is to be revoked after the run.

## Findings for follow-up

- The `setup` step in the Task 20 plan does not mention the manual Status-option step, which the migration gate needs. The existing `docs/troubleshooting.md` recording steps may need the same note.
- A beads source needs its `beads-board` branch to have at least one commit before the sentinel can be committed. Here the scratch branch had none, so the run failed after copying. Not checked: whether `adev install` or `adev issues board migrate` always gives that branch a first commit.
