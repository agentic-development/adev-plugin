# ADR 0008: Automated Releases with release-please

## Status

Accepted

## Date

2026-05-10

## Context

Releases were manual: bump version in `package.json` and `.claude-plugin/plugin.json`, update `CHANGELOG.md`, create a git tag, create a GitHub Release, then push the tag to trigger npm publish. This process was error-prone — version drift between the two JSON files, changelog entries missing features, and tags created from untested commits were all recurring risks.

The project uses conventional commits (enforced by ADR 0007), which provides the structured commit history needed for automated changelog generation and semantic version bumping.

## Decision

Adopt Google's release-please via GitHub Actions to automate the entire release lifecycle:

1. **Release PR management:** On each push to `main` (or `release/0.x`), release-please scans conventional commits and opens/updates a Release PR containing version bumps and changelog updates.

2. **Version parity:** `release-please-config.json` declares `.claude-plugin/plugin.json` as an `extra-files` entry, ensuring both `package.json` and `plugin.json` are bumped in lockstep.

3. **Publish on release:** When the Release PR is merged, release-please creates a GitHub Release and git tag. The same workflow then runs `npm publish --access=public --provenance`.

4. **Parallel release lines:** The workflow watches both `main` (latest development) and `release/0.x` (maintenance). Maintenance releases publish with the `legacy` npm dist-tag to avoid overriding `latest`.

The old `publish.yml` (tag-triggered) was removed and consolidated into the unified `release.yml` workflow.

## Consequences

- No manual version bumps, changelog edits, or tag creation required
- Merging the Release PR is the single "ship" action
- `package.json` and `plugin.json` versions stay in sync automatically
- The changelog is generated from commit messages — commit quality directly affects release notes quality
- Maintenance patches on `release/0.x` publish as `@legacy` on npm, keeping `@latest` for the active development line
- The "Allow GitHub Actions to create pull requests" org setting is required
- Publishing authenticates through npm trusted publishing (see the amendment below), not an `NPM_TOKEN` secret

## Amendment (2026-12-07): npm trusted publishing

npm revoked all classic tokens on 2025-12-09 and caps publish-capable granular tokens at 90 days with 2FA by default. The stored `NPM_TOKEN` stopped working, and the 0.28.2-next.4 publish failed with an E404 on the PUT. The `publish` job now authenticates with npm trusted publishing (GitHub OIDC): it keeps `id-token: write`, runs on Node 22 with npm 11.5.1 or later, and passes no token. The package's trusted publisher on npmjs.com names this repository and `release.yml`. Nothing else in this decision changes: release-please still cuts releases, and the `publish` gate and `verify-published` check are unchanged.
