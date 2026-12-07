[adev docs](README.md) > Maintainers > Releasing

# Releasing

How adev versions and publishes `@adev-org/adev-cli`. This is a maintainer procedure — if you just want to install a build, see [Installation](installation.md).

Releases are automated by [release-please](https://github.com/googleapis/release-please). It reads Conventional Commit messages, opens a release PR that bumps versions and writes the changelog, and merging that PR triggers the npm publish. **You never hand-edit a version number.** `package.json`, `.claude-plugin/plugin.json`, `.cursor-plugin/plugin.json`, and `.release-please-manifest.json` are all maintained by the tooling and must stay in sync.

## Channels

Each release branch publishes to its own npm dist-tag.

| Branch | dist-tag | Version shape | Install with |
|---|---|---|---|
| `main` | `latest` | `0.28.0` | `npx @adev-org/adev-cli install` |
| `release/next` | `next` | `0.28.0-next.3` | `npx @adev-org/adev-cli@next install` |
| `release/0.x` | `legacy` | `0.x.y` | `npx @adev-org/adev-cli@legacy install` |

The mapping lives in the `Determine npm dist-tag` step of `.github/workflows/release.yml`.

## Cutting a stable release

1. Merge your work to `main` with Conventional Commit messages (`feat:`, `fix:`, `chore:` — a `feat!:` or `BREAKING CHANGE:` footer drives the major/minor bump).
2. release-please opens or updates a release PR titled `chore(main): release adev-cli X.Y.Z`. It accumulates every unreleased commit, so it is normal for it to sit open across several merges.
3. Review the generated changelog, then merge the release PR.
4. The publish job runs the test suite and publishes to npm under `latest`, and tags the GitHub release.

## Cutting a pre-release

Use this to get a fix into users' hands before it is ready for a stable release.

1. Land the change on `main` first, following the stable flow above through step 1. Pre-releases are cut *from* main's history, never authored directly on the channel branch.
2. Merge `main` into `release/next` and push:
   ```bash
   git checkout release/next
   git merge main
   git push origin release/next
   ```
3. release-please opens a release PR **against `release/next`** for `X.Y.Z-next.N`.
4. Merge it. The publish job publishes to npm under the `next` dist-tag and marks the GitHub release as a pre-release.
5. Users install it with `npx @adev-org/adev-cli@next install`. Remind them to delete the stale plugin cache directory for the old version so their assistant picks up the new skills.

Promoting a pre-release to stable needs no special step: the same commits are already on `main`, so the next stable release includes them.

### Automated propagation

Step 2 above (merging `main` into `release/next`) is automated by the **Propagate main to release/next** workflow (`.github/workflows/propagate-to-next.yml`). Every push to `main` merges `main` into `release/next` and pushes it, so release-please keeps the pre-release PR current without a manual merge. You still review and merge the pre-release PR yourself — automation only advances the branch, it never publishes.

The merge is always a merge commit (never a fast-forward, because `release/next` carries a branch-only prerelease-config commit) and the three-way merge preserves `release/next`'s own `release-please-config.json`. The job aborts loudly on a merge conflict it cannot resolve (see below) or if the prerelease config is lost, rather than risk mis-tagging a release.

**Version-field merge driver.** `release/next` carries its own always-ahead prerelease `"version"` field in `package.json`, `.claude-plugin/plugin.json`, and `.cursor-plugin/plugin.json`, bumped independently by release-please on that branch — and its own permanent `"prerelease"`/`"prerelease-type"`/`"versioning"` block in `release-please-config.json` (see [Branch-scoped configuration](#branch-scoped-configuration) below). A plain merge treats any main-side edit near the top of one of those files as a real conflict, because git merges hunk-by-hunk rather than field-by-field — and if main *hasn't* touched the file at all, git's single-side-changed fast path can silently take main's value with no conflict and no merge driver invoked, which is how release/next's prerelease block was lost on 2026-08-24 (`release-please-config.json` had no driver assigned at the time). The workflow configures a custom merge driver (`scripts/git-merge-keep-version.sh`, wired via `.gitattributes` on all four files) that neutralizes only those known, by-design divergences before delegating to a normal three-way merge — a genuine conflict elsewhere in a file still surfaces normally. Without the `git config merge.release-next-version.driver ...` line the workflow runs before merging, the `.gitattributes` entries are inert and git falls back to its default merge.

**Rebasing the prerelease line after a stable release.** release-please's `prerelease` versioning only bumps the suffix of the version in `release/next`'s `.release-please-manifest.json`. On its own, a line based on `0.28.0` keeps producing `0.28.0-next.N` after `0.28.0` has shipped, and semver sorts those below the stable release. The workflow therefore merges with `--no-commit` and runs `scripts/release-next-merge.mjs` before committing. When `main`'s manifest holds a stable version at or above the line's core, the script writes `main`'s version, and release-please starts a fresh line from it (for example `0.28.1` → `0.28.2-next`). The script also resolves the three files every stable release conflicts on: the manifest, `CHANGELOG.md` (it takes `main`'s copy) and `package-lock.json` (it takes `main`'s lockfile and keeps `release/next`'s root version). A conflict in any other file still fails the job. To resolve one by hand, run `git merge origin/main --no-commit`, fix the remaining files, then run `node scripts/release-next-merge.mjs` and commit.

**Required secret — `RELEASE_PLEASE_PAT`.** A push made with the default `GITHUB_TOKEN` does not trigger other workflows (GitHub's recursion guard), so the automated push would advance `release/next` but never re-run the Release workflow — the pre-release PR would go stale. Configure a repo secret `RELEASE_PLEASE_PAT` (a fine-grained PAT or GitHub App installation token with `contents: write`) so the push originates from a non-Actions identity and the Release workflow fires. Without it, the branch still advances but you must re-run the Release workflow on `release/next` manually. If `release/next` has branch protection, the token's identity must be allowed to push to it.

## Publishing to npm

The Release workflow publishes with **npm trusted publishing**: npm exchanges the publish job's GitHub OIDC token for a short-lived credential, so no npm token is stored in the repository. npm revoked classic tokens on 2025-12-09 and caps publish-capable granular tokens at 90 days, so a stored token is no longer a workable way to publish from CI.

It needs three things:

- **A trusted publisher on npmjs.com.** On `@adev-org/adev-cli` → Settings → Trusted Publisher → GitHub Actions: organization `agentic-development`, repository `adev-plugin`, workflow filename `release.yml`. One entry covers every branch that runs that workflow file (`main`, `release/next`, `release/0.x`).
- **`id-token: write`** on the `publish` job, which the workflow sets.
- **npm 11.5.1 or later on Node 22.14 or later.** The `publish` job pins Node 22 and upgrades npm before publishing; Node 22 bundles npm 10, which cannot do the exchange.

Each publish also carries a provenance statement (`--provenance`) linking the tarball to the workflow run that built it.

## Branch-scoped configuration

`release-please-config.json` differs by branch **on purpose**, and the difference must not be merged across:

- On `main` (and `release/0.x`): `"prerelease": false`.
- On `release/next`: `"prerelease": true`, `"prerelease-type": "next"`, `"versioning": "prerelease"`.

release-please reads its config from the branch it targets. If the prerelease config ever reaches `main`, every stable release is cut as `X.Y.Z-next.N` and published to the `latest` dist-tag — breaking installs for everyone on the default channel. When merging `main` into `release/next`, keep the branch's own version of this file; never merge `release/next` back into `main`.

The workflow passes `target-branch: ${{ github.ref_name }}` to the release-please action. Without it the action opens its release PR against the repository's default branch regardless of which branch triggered the run, so non-main channels can never release correctly.

## Troubleshooting

**No release PR appears.** release-please only opens one when there is a releasable commit since the last release. `chore:`, `ci:`, and `docs:` commits alone do not trigger a version bump — that is expected, not a failure.

**Version numbers disagree across files.** Something bypassed release-please with a manual bump. The fix is to reconcile `.release-please-manifest.json` with the actually-published version rather than hand-editing further; release-please computes the next version from the manifest, not from `package.json`.

**Publish fails with a 404 on the PUT.** npm answers an unauthenticated publish with a 404, so this does not mean the package or version is missing. Check that the package's trusted publisher on npmjs.com names `agentic-development/adev-plugin` and the workflow file `release.yml` exactly, and that the job's npm is 11.5.1 or later (the "Upgrade npm for trusted publishing" step). Once a version's tag exists, re-running the failed jobs of the Release run publishes it; nothing is released twice.

**A version bump landed but nothing was released or published.** This is the failure the `verify-published` job exists to catch. release-please talks to the GitHub API on every run, and a transient `API rate limit exceeded for installation` ends it in seconds — leaving the branch with a bumped `package.json`, `.release-please-manifest.json`, and CHANGELOG entry, but no git tag, no GitHub release, and nothing on npm.

The recovery is to **re-run the Release workflow** on the affected branch. release-please is idempotent, so it will not double-release: it re-reads the manifest, cuts the missing tag and release, and the same run's `publish` job then ships it. The workflow now also retries release-please once after a 60s pause, so most occurrences self-heal without intervention.

`publish` is deliberately *not* gated on release-please's `release_created` output. That output is true only in the single run that creates a release, which used to make this state permanent — every later run, including a re-run of the failed one, saw `release_created=false` and skipped publishing. Instead `publish` asks a question about the world: *is this version tagged, and missing from npm?* That makes an interrupted release complete itself on the next push to the branch, while remaining idempotent (a version already on npm is skipped, so re-runs never double-publish) and correctly ordered (a version with no tag is never published).

**A pre-release PR targets `main`.** The `target-branch` input is missing or the workflow on that branch is out of date. Merge the current `main` workflow into the channel branch.
