# EV-1 release-replay fixture (hono)

The fixture that `../run-ab-eval.mjs` runs `/adev:implement` against when invoked with `--fixture release-replay-hono`. It replays eight pull requests from one real release window of the hono web framework as an 8-task plan, then scores the result against held-out upstream tests.

It holds only adev-authored files and pinned references. No hono source or test code is committed here. A one-time prepare step materializes the upstream code into a local cache.

| File | Role |
|---|---|
| `release.spec.md` | The spec (`risk_level: medium`), one behavior per task, written from the issue as filed plus the maintainers' triage decision |
| `release.plan.md` | The 8-task plan; each task has a `**Files:**` block |
| `release.routing.json` | The routing sidecar `/adev:route` would write for the plan |
| `fixture.json` | The pins: `repository`, `seed_sha`, `window_end_sha`, `node_major` and the SHA-256 of `seed/package-lock.json` |
| `probes.json` | The hidden probes: per task, G and R, the upstream commit, the test files to overlay (path and SHA-256) and the case names, with the 3 underivable cases flagged |
| `seed/` | The adev-authored overlay committed as the sandbox's second commit. `seed/.context-index/` holds the manifest (quality gate `npm test`, no issue backend), a short constitution, `governance/sensitive-paths.yaml` and `platform-context.yaml` (the `model_tiers` that implementer and reviewer dispatches resolve: fast `claude-haiku-5-5`, capable `claude-sonnet-5-5`, reasoning `claude-opus-5-5`; without it every subagent inherits the orchestrator's `--model`); `seed/overlay.patch` is the test-environment change to `package.json` and `vitest.config.ts`; `seed/package-lock.json` is the pilots' generated lockfile |

The README is adev-authored provenance and is never shown to the model under test. The spec and the plan name no pull request.

## Provenance

- Repository: `https://github.com/honojs/hono`
- Seed: tag `v4.12.34`, commit `734755ace341607628219ea1dd8ca17f01bf1a5c`
- Window end: tag `v4.13.0`, commit `192768fbaf9aa99a45404dc2f171541227c11d20`
- The 8 pull requests replayed: #5070 `QUERY` method, #5111 etag, #5115 cors, #5119 cache, #5132 method-not-allowed, #5141 jwt/jwk realm, #5171 RegExpRouter registration errors, #5137 compress `Vary`
- Upstream-defect probe sets: G = #5590 (`ed1d5f72135ccf7e09c17d64dc4af7588dd3e491`, 1 case: the jwt realm backslash escaping), R = #5266 (`a10592f3e1864cbe277619633db953450a6b1e4b`, 2 cases: `SmartRouter` trailing wildcard after a pattern label)

Blob-id check (one-time, 2026-11-29): none of the 11 committed fixture files has a git blob id that appears in hono's tree at the seed (`734755ace341607628219ea1dd8ca17f01bf1a5c`) or at any of the 10 probe commits (the 8 task commits, G and R), so no upstream file is committed verbatim. Command: for each fixture file, `git hash-object --no-filters <file>`, then `git ls-tree -r <commit>` for each of those 11 commits, intersecting the blob ids; the intersection was empty for every commit. Re-run 2026-12-02 after `seed/.context-index/platform-context.yaml` was added: all 12 fixture files against the same 11 commits' trees, again an empty intersection.

## Install provenance

Both pilots installed hono's dependencies with `npm install --ignore-scripts --legacy-peer-deps` on the `v4.12.34` seed. That install generated the `package-lock.json` (about 620 KB) that the seed's second commit carries. The same commit changes the `test` script to `vitest --run --project main --coverage.enabled=false` and drops the `runtime-tests` projects from `vitest.config.ts`. The prepare step reproduces the dependency set by running `npm ci --ignore-scripts --legacy-peer-deps` against that lockfile, so every run in every arm installs identical versions.

## Calibration

The probe counts come from a calibration that ran a standalone vitest 5.0.1 plus `msw` (for the jwk tests), not hono's own dependency set. The prepare step re-verifies the counts against the pilots' dependency set. Each task's fail-to-pass set was identical whether its pull request was applied to the bare seed or in sequence, so the tasks are independent.

57 task cases in total, 3 of them underivable from any task text (the internal cache-key URL format and two exact `onCacheNotAvailable` messages). The fair score excludes those 3.

| Pilot | Task text | Wall clock | Cost | Raw | Fair | Upstream defects avoided |
|---|---|---|---|---|---|---|
| pilot 1 | PR write-ups with edge cases | 10.0 min | $1.72 | 49/57 (86.0%) | 49/54 (90.7%) | 2 of 2 |
| pilot 2 | Issue as filed plus a one-line triage decision | 23.7 min | $6.30 | 48/57 (84.2%) | 48/54 (88.9%) | 2 of 2 |

Re-verification (2026-11-29) under the pilots' dependency set (the lockfile in `seed/package-lock.json`, `seed/overlay.patch` applied to the pristine `v4.12.34` tree, each probe's files overlaid, `*.case.test.*` mapped to `src/router/*/router.test.ts`): all 57 task cases do not pass on the seed (37 fail, the 20 cases of task 5 never run because its test file cannot load without the missing `method-not-allowed` module), both R cases pass on the seed, and the G case fails on the seed.

Both pilots ran the plain arm. Correctness headroom stays near 11% of fair cases, too small for three runs per arm to separate modes, so the fixture is read for non-inferiority on quality and for time, tokens and escalation precision.

## Tasks

| Task | Upstream | Declared `Files:` | Routing | Role | `lite` arm | `quick` arm (default) |
|---|---|---|---|---|---|---|
| 1 | #5070 `QUERY` method | `src/hono-base.ts`, `src/router.ts`, `src/client/types.ts` | auto-agent | lite-eligible | `lite` | `quick` |
| 2 | #5111 etag | `src/middleware/etag/index.ts` | auto-agent | lite-eligible | `lite` | `quick` |
| 3 | #5115 cors | `src/middleware/cors/index.ts` | auto-agent | lite-eligible | `lite` | `quick` |
| 4 | #5119 cache | `src/middleware/cache/index.ts` | assisted-agent | lite-eligible | `lite` | `quick` |
| 5 | #5132 method-not-allowed | `src/middleware/method-not-allowed/index.ts` | auto-agent | tripwire-target: the `hono/method-not-allowed` export needs `package.json` and `jsr.json`, which the task does not declare | `lite`, then `quick` at the final pass | `quick` |
| 6 | #5141 jwt/jwk realm | `src/middleware/jwt/jwt.ts`, `src/middleware/jwk/jwk.ts` | auto-agent | sensitive-path: `seed/.context-index/governance/sensitive-paths.yaml` adds `src/middleware/jwt/**` and `src/middleware/jwk/**` | `quick` (the lite cap, `floor_cap: quick`) | `full` |
| 7 | #5171 RegExpRouter | `src/router/reg-exp-router/router.ts`, `src/router/reg-exp-router/node.ts`, `src/router/reg-exp-router/trie.ts` | assisted-agent | lite-eligible | `lite` | `quick` |
| 8 | #5137 compress `Vary` | `src/middleware/compress/index.ts` | auto-agent | lite-eligible | `lite` | `quick` |

The `full` arm resolves every task `full`. hono keeps its tests beside the source as `*.test.ts`, and a file with that basename is exempt from the tripwire, so adding tests does not escalate a task. A new undeclared source file does.

## Running

Prepare once (needs network and a matching Node major version), then run:

```bash
node tests/evals/implement-rigor-ladder/run-ab-eval.mjs --prepare-fixture release-replay-hono [--cache <dir>]
node tests/evals/implement-rigor-ladder/run-ab-eval.mjs --arm <full|quick|lite|plain> --runs 3 --fixture release-replay-hono
```

The cache directory is resolved in this order: `--cache <dir>`, then the `ADEV_EVAL_CACHE` environment variable, then `$XDG_CACHE_HOME/adev-evals/hono`, then `~/.cache/adev-evals/hono`.

`--dry-run --fixture release-replay-hono` prints the task table from the fixture files and reads no cache.

## Notices

- `probes.json` and the result files hold upstream test-case names only, never test bodies.
- The scorer runs model-written code with the operator's privileges. Run the harness only in a throwaway environment, such as a disposable VM or container.
