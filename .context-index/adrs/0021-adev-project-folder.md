# ADR 0021: Rename the Project Folder to `.adev/` and Find It by Discovery

## Status

**Accepted** (2026-12-07)

> Proposed and accepted by the operator on 2026-12-07. It changes where adev keeps every project's lifecycle artifacts, which CLAUDE.md lists under "Requires Human Approval". The three open questions below are settled in the implementing spec. Discussion: GitHub issue #463.

## Date

2026-12-07 (proposed and accepted)

## Context

Every adev project keeps its lifecycle source of truth in `.context-index/`: the constitution, the manifest, charters and specs, ADRs, governance policies, the lifecycle event log, research, sessions and memory. Issue #463 sets out why the name fits poorly:

- **It isn't an index.** The name suggests a derived lookup table that can be regenerated and ignored.
- **"Context" is overloaded.** It collides with the model's context window and with `CLAUDE.md`/`AGENTS.md` "context files".
- **It doesn't name its owner.** Nothing ties it to adev.

The path is also hard-coded throughout:

| Area | Occurrences of `.context-index` |
|---|---|
| `lib/` | 476 |
| `cli/` | 26 |
| `hooks/` | 62 (15 shell hooks build it by hand) |
| `skills/` | 546 |
| `providers/` (mirrors) | 1,097 |
| `templates/` | 85 |
| `docs/` | 267 |
| `tests/` | 4,575 |
| `scripts/` | 14 |

That is 7,305 occurrences in 1,337 files, with about 40 code sites building the path by hand with `join(…, ".context-index", …)`. There is no shared constant.

Two facts constrain any new name:

1. **`.adev/` already exists and is gitignored as a whole.** `lib/gitignore-paths.mjs` writes `.adev/` ("prototype workspace") into every project's managed `adev:gitignore` block. adev keeps prototype output, `.adev/tmp/` and `.adev/worktrees/` there. If an existing project moved its specs into `.adev/`, git would silently stop tracking them.
2. **The folder can't name itself in its own config.** `manifest.yaml` lives inside the folder, so it can't be what tells adev where the folder is.

Projects already using adev have the folder committed, and their commit trailers (`Spec: .context-index/specs/...`), plans and lifecycle events point into it.

## Decision

### 1. `.adev/` is the default name

`adev install` and `/adev:init` scaffold `.adev/` in new projects. The folder stays hidden, alongside `.github/` and `.claude/`. GitHub's web UI, pull-request diffs, VS Code and Cursor all show dot-folders.

### 2. The location is configurable, and adev finds it by discovery

The folder is any directory directly under the repository root that holds an adev manifest: a `manifest.yaml` that parses and has `project.adev_version`, which adev already stamps on install. adev resolves it once per invocation, in this order:

1. **`ADEV_PROJECT_DIR`**, when set: a single directory name relative to the repository root. It is for tests, CI and one-off overrides. It is not how a team configures a project, because an environment variable is per machine.
2. **Known names**, checked in this order: `.adev/`, then `.context-index/`. This is the fast path.
3. **Any other directory** directly under the repository root whose `manifest.yaml` is an adev manifest. This is what makes a custom name, such as a visible `adev/`, work with no pointer file.

More than one match is an error, `AMBIGUOUS_PROJECT_DIR`, naming every match. No match means the project is not initialised.

The repository root is `git rev-parse --show-toplevel`, or the current directory when outside git. Multi-repo workspaces (`adev-workspace.yaml`) resolve each repository the same way.

A name must be a single path segment: no `/`, not `.`, `..`, `.git` or another tool's well-known directory, and no control characters.

### 3. One resolver, everywhere

- **Code:** one resolver in `lib/` returns the folder. Every hand-built `join(…, ".context-index", …)` site calls it instead.
- **Shell hooks:** they get the folder from a new `adev project dir` verb, or from a small shared shell helper that implements the same first two steps.
- **Skills:** skill text names paths with a `<PROJECT_DIR>` placeholder, the way `<ADEV_ROOT>` names the plugin. The SessionStart hook prints the resolved folder once per session, so the agent can substitute it.
- **Managed gitignore:** the `adev:gitignore` block is generated from the resolved folder.

### 4. Scratch space moves under the folder

adev's gitignored scratch space (prototype output, `tmp/`, `worktrees/`) moves to `<project-dir>/tmp/`, `<project-dir>/worktrees/` and `<project-dir>/prototype/`. The managed gitignore block lists those subpaths instead of the whole `.adev/`. A project that keeps `.context-index/` gets the same layout under that name.

### 5. Migration is optional, and the old name keeps working

- **No forced migration.** `.context-index/` is one of the known names, so existing projects keep working indefinitely and nothing is deprecated.
- **New verb:** `adev migrate project-dir --to <name>`, default `.adev`. It runs these steps in order and stops on the first failure:
  1. refuse to start when the working tree is not clean, or the target exists;
  2. rewrite the managed `adev:gitignore` block for the new name, removing the old whole-`.adev/` entry;
  3. `git mv` the folder;
  4. move scratch into place;
  5. confirm with `git check-ignore` that `constitution.md`, `manifest.yaml` and a spec are tracked under the new name. If any is ignored, it fails with `PROJECT_DIR_IGNORED` and names the gitignore rule;
  6. leave the changes for the operator to commit.
- **History is never rewritten.** Old commit trailers and lifecycle-event paths that start with a known previous name (`.context-index/`) resolve against the current folder. `/adev:retro`, `/adev:hygiene` and `/adev:reconcile` keep working across the rename.

### 6. This repository

adev-plugin migrates itself after the release ships, by running `adev migrate project-dir` (see Rollout).

## Rollout

One cross-cutting spec and one release. Its plan runs in this order, so no release contains half of it:

1. **Resolver.** Add the resolver, the `adev project dir` verb, the shell-hook helper and the `<PROJECT_DIR>` skill placeholder.
2. **Call sites.** Replace the ~40 hand-built `join(…, ".context-index", …)` sites in `lib/` and `cli/`, and the 15 shell hooks, with the resolver. Move skill text to `<PROJECT_DIR>` and regenerate the provider mirrors.
3. **Discovery and scratch.** Turn on known-name and manifest discovery, move scratch under the folder, and generate the managed gitignore block from the resolved folder.
4. **Migration verb.** Add `adev migrate project-dir`.
5. **New default.** New projects scaffold `.adev/`. Templates and docs say `.adev/` and mention `.context-index/` once, as a supported earlier name.

Existing tests are not swept. Their fixtures create `.context-index/`, which stays a known name, so they keep passing and keep covering the old name. The spec adds tests for discovery, ambiguity, the migration verb and the new default, plus a suite that runs key lifecycle flows under both names. Comments and messages in `lib/` that mention `.context-index/` are updated where a task touches them.

This repository's own migration is not part of the spec: `adev migrate project-dir` would move the spec, plan and lifecycle log of the run doing the work, partway through that run. After the release ships, the repository runs the verb as a single commit, the way any other project would.

## Consequences

- **Projects choose the name.** The folder can be hidden or visible, and there is no pointer file in the repository root.
- **No compatibility window to manage,** because `.context-index/` stays a known name. The cost is one extra existence check per invocation, plus a directory scan when neither known name exists.
- **Discovery cost.** The fallback scan of the repository root reads at most one `manifest.yaml` per top-level directory, and only when neither known name exists.
- **Ambiguity is visible.** A repository with two adev folders fails with `AMBIGUOUS_PROJECT_DIR` instead of guessing.
- **Skills get a second placeholder,** `<PROJECT_DIR>`, which the skill-text tests must enforce, as they already enforce `<ADEV_ROOT>`.
- **External references don't follow a rename.** Tools outside adev (CI scripts, editor settings) that name `.context-index/` need updating by hand when a project migrates. The migration verb lists any it finds in the repository, but does not edit them.

## Alternatives considered

- **Split the folder:** a visible folder for specs, ADRs and the constitution, and a hidden `.adev/` for machine state. That puts what reviewers read in plain sight. It was rejected for now because it means two roots, a partly committed and partly ignored `.adev/`, and a larger migration. A project can still choose a visible name under this decision.
- **A pointer file in the repository root** (such as `.adevrc`). This makes the location explicit, but adds a file to every repository to fix a naming problem. Discovery needs none.
- **A `package.json` field.** This only works for JavaScript projects.
- **The `manifest.yaml` inside the folder.** This can't work: adev would have to know the folder to read it.
- **Keep `.context-index/`.** This needs no migration but keeps all three naming problems.

## Open questions

1. **Placeholder name:** `<PROJECT_DIR>`, or something closer to adev's vocabulary?
2. **Visible names:** should discovery warn when a project picks a visible name that matches a common directory (`docs/`, `specs/`, `project/`)?
3. **Scratch layout:** `tmp/`, `worktrees/` and `prototype/` as siblings under the folder, or grouped under one ignored `cache/`?
