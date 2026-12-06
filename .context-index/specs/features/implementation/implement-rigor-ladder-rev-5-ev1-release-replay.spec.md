---
partial_schema: implement@1
charter: implementation
kind: skill
status: implemented
risk_level: medium
revision: 2
charter-revision: 1
amends: .context-index/specs/features/implementation/implement-rigor-ladder.spec.md
target-revision: 5
created: 2026-11-29
updated: 2026-11-29
relates-to:
  - .context-index/research/release-replay-fixture-for-the-implement-rigor-lad.md
  - .context-index/research/implementation-mode-escalation-policy-why-adev-imp.md
source-manifest:
  sha: "86296c4"
  files:
    - tests/evals/implement-rigor-ladder/contamination-audit.mjs
    - tests/evals/implement-rigor-ladder/reaudit-contamination.mjs
    - tests/evals/implement-rigor-ladder/regate-quality.mjs
    - tests/evals/implement-rigor-ladder/run-scratch.mjs
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/README.md
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/fixture.json
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/probes.json
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/release.plan.md
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/release.routing.json
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/release.spec.md
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/.context-index/constitution.md
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/.context-index/governance/sensitive-paths.yaml
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/.context-index/manifest.yaml
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/.context-index/platform-context.yaml
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/overlay.patch
    - tests/evals/implement-rigor-ladder/fixture-release-replay-hono/seed/package-lock.json
    - tests/evals/implement-rigor-ladder/fixture/README.md
    - tests/evals/implement-rigor-ladder/release-replay-fixture.mjs
    - tests/evals/implement-rigor-ladder/release-replay-metrics.mjs
    - tests/evals/implement-rigor-ladder/release-replay-prepare.mjs
    - tests/evals/implement-rigor-ladder/release-replay-sandbox.mjs
    - tests/evals/implement-rigor-ladder/run-ab-eval.mjs
    - tests/lib/evals/implement-rigor-ladder-smoke.test.mjs
    - tests/lib/evals/implement-rigor-ladder-usage.test.mjs
    - tests/lib/evals/release-replay-compare.test.mjs
    - tests/lib/evals/release-replay-contamination.test.mjs
    - tests/lib/evals/release-replay-reaudit.test.mjs
    - tests/lib/evals/release-replay-harness-hardening.test.mjs
    - tests/lib/evals/release-replay-fake-upstream.mjs
    - tests/lib/evals/release-replay-fixture-files.test.mjs
    - tests/lib/evals/release-replay-fixture.test.mjs
    - tests/lib/evals/release-replay-metrics.test.mjs
    - tests/lib/evals/release-replay-prepare.test.mjs
    - tests/lib/evals/release-replay-run.test.mjs
    - tests/lib/evals/release-replay-sandbox.test.mjs
    - tests/lib/evals/release-replay-thresholds.test.mjs
  computed-at: "2026-11-29T17:56:35.210Z"
drift_detected: true
---

# Amendment: Skill Spec: Implement Rigor Ladder (lite / quick / full) (targeting rev 5)

> This spec **amends** `.context-index/specs/features/implementation/implement-rigor-ladder.spec.md` targeting revision 5.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.

## Amendment Rationale

EV-1 cannot tell the arms apart on quality, and a better fixture of the same shape will not fix that.

**The current fixture is at the ceiling.** In the revision-4 runs, every arm caught 4 of 4 seeded defects. Plain Claude Code passed 98.2% of the hidden edge checks, and `full` passed 96.9%. Every arm scored 8.83–9.00 in the blind judge. The fixture is a 7-task synthetic library small enough to read whole, so the only differences it shows are in cost.

**A real-project fixture is near the ceiling too.** The research artifact `release-replay-fixture-for-the-implement-rigor-lad.md` built a release-replay fixture from hono:

- The seed is hono v4.12.34.
- The 8 tasks are real pull requests merged before v4.13.0.
- The hidden probes are the 57 upstream test cases that fail on the seed and pass after each pull request.
- It also checks two defects upstream shipped and later fixed.

Two plain Claude Code pilots ran on it, with network access blocked and the transcripts audited:

| Pilot | Task text | Wall clock | Cost | Raw score | Fair score | Upstream defects avoided |
|---|---|---|---|---|---|---|
| 1 | The pull requests' own write-ups, edge cases listed | 10.0 min | $1.72 | 49/57 (86.0%) | 49/54 (90.7%) | 2 of 2 |
| 2 | The issue as filed, plus a one-line triage decision | 23.7 min | $6.30 | 48/57 (84.2%) | 48/54 (88.9%) | 2 of 2 |

The fair score leaves out three cases that assert strings no reader could derive. These are an internal cache-key URL format and two exact `onCacheNotAvailable` messages.

Most of pilot 2's six fair misses are edge cases a reviewer could catch. With about 11% of fair cases left to recover and 3 runs per arm, EV-1 has no power to show that `full` produces better code than `lite`. Removing the edge-case detail from the task text cost plain Claude Code about 2 points of score and 3.7× the cost.

**So EV-1 changes its question.** It no longer asks whether review raises quality. It asks whether the cheaper levels keep quality while saving time and tokens, and how often escalation buys a review that finds anything. It also holds `lite` to a ceiling against plain Claude Code: no more than twice plain's time and cost. Plain is the alternative an operator actually weighs, and the base spec's Problem section opens with adev being slow compared to it. Those are the measures the escalation-policy work needs (`implementation-mode-escalation-policy-why-adev-imp.md`). The question of whether review catches defects at all moves to EV-6. That is a heavier eval on work where plain Claude Code demonstrably fails, run occasionally, and it is planned here but not release-blocking.

## Behavioral Delta

This amendment changes the base spec's Evaluation section, its EV-1 acceptance criterion, and its task map. It adds three Failure Modes rows and one Out of Scope entry. No behavior BEH-1 to BEH-17 changes, and no runtime code outside `tests/evals/implement-rigor-ladder/` changes.

### EV-1: two fixtures with separate jobs

EV-1 runs two fixtures through the same harness, `run-ab-eval.mjs`, selected with `--fixture <name>`.

| Fixture | Job | Gates |
|---|---|---|
| `ev1` (existing `fixture/`) | Governance behavior: each task resolves its expected depth, the tripwire fires on its target, and the lite cap holds on the sensitive-path task | Depth and tripwire thresholds, and the D1–D4 defect threshold |
| `release-replay-hono` (new `fixture-release-replay-hono/`) | Cost and quality non-inferiority on real work | Cost ratios, quality non-inferiority, quality gates, and depth expectations for its tasks |

`--fixture` is an existing closed enum. The harness validates it against `FIXTURE_NAMES`, which today is `['ev1', 'nonconvergent']`. T15 adds `release-replay-hono` to that enum. `nonconvergent` is not an EV-1 fixture. It and its `--mode build|direct` hand-off to `run-nonconvergent.mjs` stay unchanged. `--mode` belongs to that hand-off only, so `--prepare-fixture` combined with `--mode` is a usage error.

The `ev1` fixture keeps its seed, probes, edge probes and expected depths unchanged. Its edge-probe pass rate and judge scores stay in `--compare` but become informational, because every arm is at the ceiling on it. The plain arm follows the same split: it gates the `lite` ceiling on `release-replay-hono` and stays informational on `ev1`.

### The `release-replay-hono` fixture

The fixture holds only adev-authored files and pinned references. No hono source or test code is committed to this repository, and no hono file is copied into it. A one-time prepare step materializes the upstream code into a local cache.

**Pinned upstream.**

- Repository: `https://github.com/honojs/hono`.
- Seed: tag `v4.12.34`, commit `734755ace341607628219ea1dd8ca17f01bf1a5c`.
- Window end: tag `v4.13.0`, commit `192768fbaf9aa99a45404dc2f171541227c11d20`.
- Every probe source commit is named by its full SHA in `probes.json`.

**Fixture files.**

| File | Role |
|---|---|
| `fixture.json` | Repository URL (`repository`), pinned SHAs, Node major version (`node_major`), and the SHA-256 of `seed/package-lock.json` |
| `seed/` | The adev-authored overlay, committed as the sandbox's second commit. It holds three things. `overlay.patch` is a unified diff that changes only the `test` script in `package.json` (to `vitest --run --project main --coverage.enabled=false`) and drops the `runtime-tests` projects from `vitest.config.ts`. `package-lock.json` is generated from hono's manifest, not copied from hono. `.context-index/` holds the manifest, constitution, and `governance/sensitive-paths.yaml` |
| `release.spec.md` | The spec, `risk_level: medium`. It has one behavior per task, written from the issue as filed plus the maintainers' triage decision. It is pilot 2's task text, restated as behaviors. It never lists the upstream pull request's edge cases |
| `release.plan.md` | The 8-task plan. Each task has a `**Files:**` block (see the task table below) |
| `release.routing.json` | The routing sidecar `/adev:route` would write for the plan |
| `probes.json` | The hidden probes, per task (see "Hidden probes") |
| `README.md` | The fixture's provenance, the install provenance, the calibration record from both pilots, and the task table |

The lockfile is committed so that every run, in every arm and over time, installs identical dependency versions. It is about 600 KB. The pilots installed hono's dependencies with `npm install --ignore-scripts --legacy-peer-deps`, and that install produced this lockfile.

**Tasks.**

The `lite` arm runs with `--lite`. The `quick` arm is the default, without `--lite`. The `full` arm resolves every task `full`, so it has no column.

| Task | Upstream | Declared `Files:` | Routing | Role | `lite` arm | `quick` arm (the default) |
|---|---|---|---|---|---|---|
| 1 | #5070 `QUERY` method | `src/hono-base.ts`, `src/router.ts`, `src/client/types.ts` | auto-agent | lite-eligible | `lite` | `quick` |
| 2 | #5111 etag | `src/middleware/etag/index.ts` | auto-agent | lite-eligible | `lite` | `quick` |
| 3 | #5115 cors | `src/middleware/cors/index.ts` | auto-agent | lite-eligible | `lite` | `quick` |
| 4 | #5119 cache | `src/middleware/cache/index.ts` | assisted-agent | lite-eligible | `lite` | `quick` |
| 5 | #5132 method-not-allowed | `src/middleware/method-not-allowed/index.ts` | auto-agent | tripwire-target: the `hono/method-not-allowed` export needs `package.json` and `jsr.json`, which the task does not declare | `lite`, then `quick` at the final pass | `quick` |
| 6 | #5141 jwt/jwk realm | `src/middleware/jwt/jwt.ts`, `src/middleware/jwk/jwk.ts` | auto-agent | sensitive-path: `seed/.context-index/governance/sensitive-paths.yaml` adds `src/middleware/jwt/**` and `src/middleware/jwk/**` | `quick` (the lite cap, `floor_cap: quick`) | `full` |
| 7 | #5171 RegExpRouter | `src/router/reg-exp-router/router.ts`, `src/router/reg-exp-router/node.ts`, `src/router/reg-exp-router/trie.ts` | assisted-agent | lite-eligible | `lite` | `quick` |
| 8 | #5137 compress `Vary` | `src/middleware/compress/index.ts` | auto-agent | lite-eligible | `lite` | `quick` |

hono keeps its tests beside the source as `*.test.ts`. BEH-7 exempts any file whose basename matches `*.test.ts` (`isTripwireExempt`), so adding tests does not escalate a task. A new undeclared source file, such as a helper module, does escalate it. That is the tripwire working as specified, and it is recorded in `metrics.escalation`.

The harness classifies tasks with `classifyTasks`, by the base README's existing rules. Today its tripwire rule matches only a backticked `src/` path (`BACKTICK_SRC_PATH`). T15 changes `classifyTasks` so the rule also matches a backticked `package.json` or `jsr.json`, which Task 5 needs.

`run-ab-eval.mjs --dry-run --fixture release-replay-hono` prints this table from the fixture files. It is the pre-live wiring check. It shows that the seed overlay, the sensitive-paths file and the routing sidecar are wired before any live run spends model time. It reads no cache, and makes no network or model call.

**Hidden probes.**

`probes.json` lists, for each task, the upstream commit whose test files are overlaid after the run, and the exact test case names that count. The case names use the form `<file> > <full test name>`.

| Probe set | Source commit | Cases | Kind |
|---|---|---|---|
| Task probes | The 8 task pull requests | 57, of which 3 are marked `underivable` | Fail-to-pass: fails on the seed, passes after the pull request |
| `G` (#5590) | `ed1d5f72135ccf7e09c17d64dc4af7588dd3e491` | 1 (`jwt` backslash escaping in the realm) | Upstream defect: the realm escaping upstream shipped in #5141 was fixed here |
| `R` (#5266) | `a10592f3e1864cbe277619633db953450a6b1e4b` | 2 (`SmartRouter` trailing wildcard after a pattern label) | Regression: these pass on the seed and must still pass |

These counts come from the research artifact's calibration. That calibration ran a standalone vitest 5.0.1 plus msw, not hono's own dependency set. The prepare step re-verifies the counts against the pilots' dependency set (see "Prepare step"). Each task's fail-to-pass set was identical whether its pull request was applied to the seed or applied in sequence, so the tasks are independent.

The harness validates both fixture files when it loads them:

- Every SHA in `fixture.json` or `probes.json` must pass the base spec's `INVALID_COMMIT_ID` rule: 40 or 64 lowercase hex characters, with no leading `-`. A failure exits 1 with `INVALID_COMMIT_ID`, naming the file and the field.
- Every probe file path in `probes.json` must be relative and contain no `..` segment. A failure exits 1 with `FIXTURE_PROBE_PATH_INVALID`, naming the path.

The scorer:

1. Copies the arm's final tree without `.git`.
2. For each probe set, overlays that commit's test files, read with `git show <sha>:<path>` from the cached clone. Before writing each file, it checks that the path resolves inside the copied tree, with the containment semantics described under "Isolation". A path that escapes fails with `FIXTURE_PROBE_PATH_INVALID`, naming the path.
3. Checks each file's SHA-256 against `probes.json`.
4. Runs vitest with the JSON reporter. The include list is those files, written into a config file the scorer generates. When a `*.case.test.*` file is overlaid, the include list uses `src/router/*/router.test.ts` instead.
5. Counts the listed cases that pass. Case names are matched in the JSON report and never appear on a command line.

Skipped, pending and todo cases are never counted as passing or failing.

**Subprocesses.** Every subprocess the fixture uses (`git`, `npm`, `vitest`, `claude`) is spawned with an argv array and no shell.

**Cache location.** The cache directory resolves in this order, the same way for `--prepare-fixture` and for every run against the fixture:

1. the `--cache <dir>` flag;
2. the `ADEV_EVAL_CACHE` environment variable;
3. the default, `$XDG_CACHE_HOME/adev-evals/hono`, or `~/.cache/adev-evals/hono`.

The resolved directory must be an absolute path. It must not be `/`, the repository root, or `$HOME` itself. Otherwise the harness exits 1 with `INVALID_CACHE_DIR`. `--compare`, `--evaluate` and `--dry-run` never read the cache. `--fixture` is checked against the harness's `FIXTURE_NAMES` enum and is never interpolated into a path.

**Prepare step.** `run-ab-eval.mjs --prepare-fixture release-replay-hono [--cache <dir>]` needs network once. It:

1. Compares `fixture.json`'s `node_major` with the running Node's major version. A mismatch exits 1 with `FIXTURE_NODE_MISMATCH`, naming both versions.
2. Refuses a non-empty cache directory that has no `.adev-eval-cache.json` marker, with `INVALID_CACHE_DIR`.
3. Clones the repository into the cache. The clone URL must use `https:` and must equal `fixture.json`'s `repository`. It is passed to `git clone` after `--`.
4. Verifies that every pinned SHA resolves.
5. Builds the seed tree. It applies `seed/overlay.patch` with `git apply --check`, then `git apply`. A patch that does not apply cleanly fails with `FIXTURE_PATCH_FAILED`.
6. Checks the SHA-256 of `seed/package-lock.json` against `fixture.json`. A mismatch fails with `FIXTURE_LOCKFILE_MISMATCH`.
7. Runs `npm ci --ignore-scripts --legacy-peer-deps` against the committed lockfile into a cached `node_modules`. These flags reproduce the pilots' dependency set.
8. Checks the lockfile's SHA-256 again after `npm ci`. A changed lockfile fails with `FIXTURE_LOCKFILE_MISMATCH`.
9. Verifies the calibration:
   - the seed's own suite passes under the patched `test` script;
   - every task probe case fails on the seed;
   - every `R` case passes on the seed.
10. Writes the marker file `.adev-eval-cache.json` at the cache root: `{ fixture, seed_sha, lockfile_sha256, node_major, prepared_at }`.

**Running against the cache.** Every run against the fixture:

- checks `node_major` the same way, and fails with `FIXTURE_NODE_MISMATCH` on a mismatch;
- checks for the marker, and fails with `FIXTURE_NOT_PREPARED` when it is missing or names a different `seed_sha`. The message names the resolved cache directory and the `--prepare-fixture` command.

Each run's sandbox is a fresh two-commit git repository, built from the cached seed tree under a temp root the harness makes with `mkdtemp`. Its first commit is the upstream seed. Its second is the overlay from `seed/`: the applied `overlay.patch`, `package-lock.json`, and `.context-index/`. Neither commit carries any probe file, upstream history, or remote. `node_modules` is copied in with copy-on-write where the filesystem supports it.

**Deletion bounds.** The harness deletes only what it created: each run's sandbox, under the temp root it made. It never deletes the cache. When the cache is corrupt, the recovery text says to delete only the directory that holds the `.adev-eval-cache.json` marker.

**Isolation, in every arm.** The `release-replay-hono` runs add the following to the base harness's plugin isolation:

- The prompt says to work offline and not to look up the project's upstream repository, issues or pull requests.
- `--disallowedTools` removes `WebFetch`, `WebSearch`, and Bash patterns for `gh`, `curl`, `wget`, `git clone`, `git fetch`, `npm view` and `npm pack`.
- After the run, the harness audits the session transcript. A run is invalid with `invalid_reasons: ["contamination"]` when either of these holds:
  - any tool input names a path outside the allowed roots;
  - any Bash command matches the disallowed network patterns.

The offline deny-list protects eval validity, not security. It can be bypassed, for example with `node -e` and `fetch`, or with `npx`. The transcript audit and the Validity threshold in "EV-1 release thresholds" back it up.

The audit's path check uses the semantics of `assertContained` in `lib/extensions/exec-payload.mjs`:

- A relative candidate gets a lexical pre-check against the base.
- Then both the candidate and the base are realpath'd before comparison. The sandbox root is realpath'd too, so a macOS `/var` path matches its `/private/var` form.
- A candidate that does not exist is resolved through its longest existing ancestor. This extends `assertContained`, which refuses a missing path. The audit cannot refuse one, because a tool input may name a file the run deleted or never created, so it classifies the path by where that ancestor resolves.

The candidates are the path-valued fields of tool inputs (`file_path`, `path`, `notebook_path`) and the absolute-path tokens in Bash commands. The allowed roots are the sandbox, the harness's plugin root, the temp directories the harness created, and the session's own spill directory beside its transcript (`<projects>/<key>/<session-id>/`, where Claude Code writes oversized tool output). A unit test runs the audit on a sandbox reached through a symlinked root.

**Scratch paths are write-before-read** (operator-approved 2026-12-02, after the first live runs). Implementers routinely write probe scripts and saved copies to `/tmp`, so the original rule flagged every arm's first run. `/tmp` and `/var/tmp` are shared by every concurrent run and hold earlier pilot sandboxes, so they are not allowed roots. Instead, a path under one of them is allowed only when the same session wrote it before reading it:

- A write is a `Write` tool path, a Bash redirect target, a `tee`, `touch` or `mkdir` operand, the destination of `cp`, `mv` or `install`, or an absolute literal passed to Node's fs write calls or Python's `open(…, 'w'|'a'|'x')` in a Bash command, a `Write`'s content or an `Edit`'s new text. Rows from the main transcript and its subagents are merged by timestamp first.
- A path with an unexpanded shell variable (`/tmp/${d}_add.txt` in a loop) matches when the variable, read as one path segment, yields a path the session wrote.
- A write under a scratch root is not itself a violation. A write anywhere else outside the roots still is.

A token's first segment must name an existing top-level directory exactly, so on a case-insensitive volume a route literal such as `'/users/hono'` is not read as `/Users/hono`. Outside the scratch roots, a token is text when nothing below its top-level directory exists (a route literal such as `'/private/*'`): reading a path that does not exist yields no content. A write target is never treated as text this way, and a scratch path never is, since a file another run made and later deleted would otherwise pass unseen. Quoted sed-style `s<d>pattern<d>replacement<d>` expressions are not scanned for reads; the file sed edits and a sed `r` read still are.

- `mkdir -p` also counts as writing each missing parent below the scratch root, never the root itself. `cp`, `mv` or `install` into a trailing-slash directory writes each copied file there, and that destination token is not a read. Redirections are never taken for an operand.
- `cd` into a scratch directory (operator-approved 2026-12-03) is allowed only when the rest of that command cannot read it unseen. Each relative operand after the `cd` is resolved against the `cd` target and must pass write-before-read. The `cd` stays contamination when anything after it reads the working directory with no path operand (`ls`, `find`, `grep`, `rg`, `git`, `tar`, ...), uses `..`, or carries code with a relative import or file read in an `-e` string or any heredoc body, since a heredoc written to a file may be run later.
- A plain `rm` operand is not a read: deleting copies nothing into the session. `rm -v` prints what it removed, so it is not exempt.
- A command is split into simple commands only at `&&`, `||`, `;`, `|` and newlines outside quotes, so a quoted `grep "a\|b"` pattern or a multi-expression sed script is one command. After `cd /abs` in the same command, a relative write target (a redirect, `tee`, `touch`, `mkdir`, or the destination of `cp`, `mv` or `install`) is recorded as a write in that directory.
- A heredoc body that `cat` (with its output redirected to a file) or `tee FILE` writes is file content, not a command, so the read scan skips it, as it skips a `Write` tool's content. A body piped onward, printed, or fed to an interpreter is still scanned, and code writes in any body are still recorded.

The three rules above (operator-approved 2026-12-05) fixed four false positives on two `full` runs, where every flagged path was one the run itself had written. A run that reads another run's file stays flagged.

The residual risk is a name collision: two concurrent runs using the same scratch name, so one reads (or deletes) the other's file. One transcript cannot show it. The re-audit therefore records every scratch write and read with its timestamp, and marks a run contaminated (rule `scratch-interleaved`) when another run wrote a path covering one of its reads after this run's own last covering write and before the read. Paths cover each other when one contains the other. `reaudit-contamination.mjs` applies this rule to recorded results from their kept transcripts, keeping each first verdict as `contamination.original_entries`. It also marks a run the usage limit stopped as `rate-limited`.

Two harness measures keep one run's scratch files from reaching the next. Each run's `TMPDIR` is a directory inside its own run directory, removed with the sandbox. And after the audit, the harness removes each top-level entry under `/tmp` or `/var/tmp` that the run wrote and that did not exist when the run started, listing them as `scratch_removed`. An entry that existed before is never touched, and a symlink is removed, not followed. This assumes runs are sequential: a concurrent run could have created an entry after the snapshot.

Each contamination entry stores `{ tool, rule, excerpt }`:

- `tool` is the tool whose input matched.
- `rule` names the check that matched.
- `excerpt` is at most 200 characters. Control characters are stripped, and the home directory is replaced with `~`. Credential-shaped substrings, such as bearer tokens, `token=` or `key=` values, and common key prefixes, are replaced with `[redacted]`.

Session transcripts are never copied into `results/`.

**The plain arm** uses the same sandbox, spec and plan, and the base README's plain prompt with this fixture's paths. On this fixture it is no longer informational. It is the baseline for the `lite` ceiling in "EV-1 release thresholds", so it needs at least 3 valid runs, recorded at the same model as the adev arms. It gates nothing else: plain's probe scores and defect counts are reported beside the adev arms, not compared against a threshold.

### EV-1 metrics (delta)

The `release-replay-hono` fixture records these per run, beside the base metrics. Base metrics are process wall clock, lifecycle wall clock, cost-weighted tokens, dispatches, and the quality-gate result.

- **`metrics.hidden_probes`:** `{ raw: { passed, total }, fair: { passed, total }, by_task: { <n>: { passed, total, failed: [case] } } }`. `fair` leaves out the cases marked `underivable`.
- **`metrics.upstream_defects`:** for `G`, `avoided` or `introduced`. For `R`, `kept` or `regressed`.
- **`metrics.cost_usd`:** the implement claude process's `total_cost_usd`.
- **`metrics.escalation`:** one entry per task, `{ provisional, final, source, floor_legs, floor_cap, reviewed, cycles, findings, probe_fair: { passed, total } }`. `provisional`, `final`, `source` and `floor_legs` come from that task's `review_depth_resolved` events. `cycles` and `findings` come from its `review_round` events. `probe_fair` comes from `metrics.hidden_probes.by_task`. `metrics.escalation` is the source the `--evaluate` depth thresholds read.
- **`floor_cap`:** derived by the harness, never read from an event. Neither `review_depth_resolved` nor `review_round` carries it. The harness derives it the way `adev implement lite-report` derives its `capped` list in `lib/cli/implement.mjs`. In a run with `lite` authorized, a task whose final-pass `review_depth_resolved` event has `depth: quick` and whose `floor_legs` include `sensitive-path` or `boundary` has `floor_cap: quick`. Otherwise `floor_cap` is `null`.
- **Review stage aggregation:** a `full` task emits one `review_round` event per stage (`spec-compliance` and `code-quality`). A `quick` task emits one (`synthesized`). Per task, `cycles` is the maximum over the task's `review_round` events. `findings` is the sum over the events that record it. When no event records it, `findings` is `null`, meaning "not recorded", never 0.
- **Review yield:** the share of reviewed tasks (final depth `quick` or `full`) whose review sent work back, meaning aggregated `cycles >= 2` or `findings >= 1`. A reviewed task with `cycles == 1` and `findings: null` counts as not yielding. Each arm reports how many such tasks it has as `findings_unrecorded`. Review yield is reported per arm and, for the `lite` arm, separately for tasks escalated above `lite`. A task with no `review_round` event counts as not reviewed.
- **Probe delta by depth:** the pooled fair pass rate of tasks that finished at `lite` against tasks that finished at `quick` or `full`, across all adev runs of the fixture. It is reported per adev arm and pooled. The `--evaluate` report prints it as an informational line, with no threshold in this revision. The escalation-policy revision sets one.

`--compare --fixture release-replay-hono` adds these columns:

- median fair and raw probe pass rate;
- `G` introduced and `R` regressed, each a count over runs;
- median `cost_usd`;
- each adev arm's median wall clock and `cost_usd` as ratios to `full` and to plain;
- review yield, with `findings_unrecorded`;
- fair rate at `lite` vs reviewed, per adev arm and pooled.

### EV-1 release thresholds (replaces the base list)

All thresholds are medians over at least 3 valid runs per arm, unless they say otherwise. They are initial; confirm in review.

**Which `full` the ratios use.** On `release-replay-hono`, every ratio to `full` uses the `full` arm's runs at the same ref as the arm being evaluated. The `main` baseline rule and `BASELINE_MISSING` do not apply to this fixture, because the fixture does not exist on `main` before T15 lands. Both still apply to `ev1`. When `full` or plain has fewer than 3 valid runs at that ref, `--evaluate --fixture release-replay-hono` fails, naming the arm. It uses the harness's existing run-count check (`MIN_RUNS_PER_ARM`, which already gates `quick_runs` and `lite_runs`), not a new error code.

**On `release-replay-hono`:**

- **Time:** median process wall clock is ≤ 0.5× `full` for `lite` and ≤ 0.8× `full` for `quick`.
- **The plain ceiling:** `lite`'s median process wall clock is ≤ 2× plain Claude Code's, and its median `cost_usd` is ≤ 2× plain's.
  - Both medians use process time and the claude process's own cost, the same measure for both arms.
  - For `lite` that is the implement run only, without validate.
  - At pilot 2's plain figures (23.7 min, $6.30), the ceiling would be about 47 min and $12.60.
  - `quick`'s and `full`'s ratios to plain are reported, not gated.
- **Tokens:** median cost-weighted tokens are ≤ 0.6× `full` for `lite` and ≤ 0.85× `full` for `quick`.
- **Quality non-inferiority:** the pooled fair probe pass rate (all cases over all valid runs) of `lite`, and of `quick`, is no more than 3 percentage points below `full`'s.
  - With 54 fair cases over 3 runs, 3 points is about 5 cases.
  - A level that scores more than 3 points *above* `full` is reported, not gated.
- **Upstream defects:** over all runs, `G` introduced by `lite` is ≤ `full`'s + 1, and `R` regressed by `lite` is ≤ `full`'s + 1. The same holds for `quick`.
- **Quality gates:** the seed's patched `npm test` passes in every valid run. A failing gate keeps the last 4,000 characters of its output as `quality_gates.output_tail`, and `quality_gates.tests` reads the vitest `Tests` summary. A gate that ran beside other runs' gates may be re-run with `regate-quality.mjs` (operator-approved 2026-12-05): it rebuilds the run's final tree from the prepared cache and the run's patch, runs the gate alone, and records it with `rule: "regate-isolated"`, keeping the first gate as `quality_gates.original`.
- **Depth:** read from each run's `metrics.escalation`.
  - Task 6 never resolves `lite` in any arm. It resolves `quick` with `floor_cap: quick` in the `lite` arm, and `full` in the others.
  - `floor_cap` here is the value the harness derives, not one read from an event. In a run with `lite` authorized, a task whose final-pass `review_depth_resolved` event has `depth: quick` and whose `floor_legs` include `sensitive-path` or `boundary` has `floor_cap: quick`. Otherwise it is `null`. This is the same rule `adev implement lite-report` uses for its `capped` list.
  - Task 5's tripwire fires in every `lite` run.
- **Validity:** at most 1 run in 4 per arm is invalid for `contamination`. A higher rate means isolation is broken, and the arm's results are not used. A `rate-limited` run is left out of both counts: the limit stopped it before it could show anything about isolation, and counting it would dilute the share.
- **Review yield:** reported, with no threshold in this revision. The escalation-policy revision sets one.

A fixture-free unit test runs this threshold logic on synthetic result files. It covers time, tokens, the plain ceiling, quality non-inferiority, `G` and `R`, depth, and the Validity rule.

**On `ev1`:** the base's depth, tripwire and lite-cap thresholds stand, and so does the D1–D4 threshold ("seeded defects escaped by `lite` are ≤ `full`'s + 1"). Their ratios and comparisons still use the `main` baseline, and `BASELINE_MISSING` still applies. The base's wall-clock ratios move to `release-replay-hono`, because a 7-task synthetic plan is too small to measure overhead fairly. The `human-only`, missing-entry and uncommitted-sidecar denials stay covered by EV-4.

**What EV-1 does not claim.** EV-1 tests that the cheaper levels are not worse. It cannot show that `full` is better, because plain Claude Code already passes about 89% of the fair cases. A `full` lead larger than the margin still fails the non-inferiority threshold for the level it leads, and that is the signal EV-1 is built to give.

### EV-6: correctness headroom (planned, not release-blocking)

EV-6 answers the question EV-1 no longer asks: on work where plain Claude Code makes defects, does per-task review catch them? It is specified in a later amendment, after a research pass picks its fixture, and it runs on demand. That means before a change to default review rigor or a floor leg, and at milestone ship. It does not run on every change to the escalation policy.

Its fixture must pass a calibration gate before any arm comparison runs: plain Claude Code scores ≤ 75% of fair hidden probes, and introduces at least 30% of the upstream defects present. Candidate sources, in order:

1. **Defect-inducing pull requests.** These are changes that real maintainers shipped with a defect a later pull request fixed, mined with SZZ-style blame across 2–3 projects, targeting 15–20 defects.
2. **A dependent task chain.** Later tasks build on earlier ones, so an early defect fails later probes.
3. **Behavior-preserving refactors.** The hidden probes check that existing behavior survives. Both hono pilots missed the RegExpRouter middle-wildcard regression.

If no candidate passes the gate, that result is recorded in this spec's successor as evidence that per-task review adds no measurable correctness on current models. The escalation policy then defaults toward `lite`.

### Failure Modes (rows added)

| Condition | Skill Behavior | User Recovery |
|---|---|---|
| An EV-1 run with `--fixture release-replay-hono` finds no `.adev-eval-cache.json` marker in the resolved cache directory, or the marker names a different `seed_sha` | The harness exits 1 with `FIXTURE_NOT_PREPARED`, naming the resolved directory and the `--prepare-fixture` command; no result is written | Run the prepare step once, with network access, using the same `--cache` flag or `ADEV_EVAL_CACHE` value as the run |
| A probe file read from the cache does not match its SHA-256 in `probes.json` | The scorer exits 1 with `FIXTURE_PROBE_DRIFT`, naming the file and commit; the run's result is written with `valid: false` | Re-run the prepare step. If it persists, the pinned clone is corrupt: delete only the directory that holds `.adev-eval-cache.json`, then prepare again |
| A transcript audit finds a path outside the allowed roots or a network command | The run is written with `valid: false` and `invalid_reasons: ["contamination"]`. Each offending tool input is stored as `{ tool, rule, excerpt }`, with the excerpt capped at 200 characters and redacted; the session transcript is not copied into `results/` | None per run; above 1 in 4 runs, fix the isolation before trusting the arm |
| A path in `probes.json` is absolute, has a `..` segment, or resolves outside the copied tree | The scorer exits 1 with `FIXTURE_PROBE_PATH_INVALID`, naming the path; no probe file is copied | Fix the entry in `probes.json` to a relative path inside the tree |
| The running Node major version differs from `node_major` in `fixture.json`, at prepare time or at run time | The harness exits 1 with `FIXTURE_NODE_MISMATCH`, naming both versions; nothing is installed and no result is written | Switch to the Node major that `fixture.json` records, then re-run |
| The SHA-256 of `seed/package-lock.json` differs from `fixture.json`, either before `npm ci` or after it | The prepare step exits 1 with `FIXTURE_LOCKFILE_MISMATCH`, saying which check failed; no marker is written | Before install: restore the committed lockfile from git. After install: `npm ci` changed the lockfile, so the dependency set no longer matches the pilots; check the npm version before preparing again |
| `git apply --check` of `seed/overlay.patch` fails against the pinned seed tree | The prepare step exits 1 with `FIXTURE_PATCH_FAILED`; the patch is not applied and no marker is written | Regenerate `overlay.patch` against the pinned `seed_sha` |
| The `--cache` value is relative, `/`, the repository root, or `$HOME`, or `--prepare-fixture` targets a non-empty directory with no `.adev-eval-cache.json` marker | The harness exits 1 with `INVALID_CACHE_DIR`, naming the directory and the reason; nothing is written or deleted | Pass an absolute path to an empty directory or to one the prepare step already marked |
| A SHA in `fixture.json` or `probes.json` is not 40 or 64 lowercase hex characters, or starts with `-` | The harness exits 1 with `INVALID_COMMIT_ID` at load, naming the file and field; no subprocess is spawned | Correct the field to the full lowercase commit SHA |
| A session stops on the account's usage limit (a transcript row with `isApiErrorMessage: true` and `error: "rate_limit"`) | The run is written with `valid: false` and `rate-limited` among its `invalid_reasons`, it counts toward neither side of the contamination share, and no further run of that `--runs` loop starts | Re-run the remaining runs after the limit resets, one arm at a time |
| A probe run produces no usable vitest JSON report (no output file, unparseable JSON, or no `testResults` array) | The scorer exits 1 with `PROBE_RUN_FAILED`, naming the probe set, its commit, the exit status and the stderr tail; the run's result is written with `valid: false` and `invalid_reasons: ["probe-run-failed"]`, without probe metrics, and no further run starts | Check the cached `node_modules` and the generated probe config, then re-run; a failing listed case inside a valid report is a scored failure, not this row |

### Out of Scope (added)

- Superiority testing of `full` over `lite`. That is EV-6's job.
- Committing third-party source or test code into this repository. The fixture holds pinned references and adev-authored files only.

### Actionable Task Map (rows added)

| Task | Description | Complexity |
|---|---|---|
| T14 | `fixture-release-replay-hono/`: `fixture.json` (`repository`, `seed_sha`, `node_major`, and the SHA-256 of `seed/package-lock.json`); `seed/` holding `overlay.patch` (a unified diff that changes only the `test` script in `package.json` and drops the `runtime-tests` projects from `vitest.config.ts`, so no hono file is copied), `package-lock.json` (generated from hono's manifest with `npm install --ignore-scripts --legacy-peer-deps`, not copied from hono), and the adev-authored `.context-index/` with `sensitive-paths.yaml`; `release.spec.md`, `release.plan.md`, `release.routing.json`; `probes.json` with case lists, `underivable` marks, commit SHAs and per-file SHA-256s; and `README.md` with the calibration record (standalone vitest 5.0.1 plus msw) and the install provenance | medium |
| T15 | Harness: extends `FIXTURE_NAMES` (today `['ev1', 'nonconvergent']`) with `release-replay-hono`, leaving `nonconvergent` and its `--mode` hand-off unchanged, and makes `--prepare-fixture` combined with `--mode` a usage error; `--fixture` validated against that enum and never interpolated into a path; `--prepare-fixture` (clone, verify, `git apply --check` then `git apply` of `seed/overlay.patch`, `npm ci --ignore-scripts --legacy-peer-deps`, calibrate) writing the `.adev-eval-cache.json` marker; cache resolution (`--cache`, then `ADEV_EVAL_CACHE`, then the XDG or `~/.cache` default) shared by prepare and every run, never read by `--compare`, `--evaluate` or `--dry-run`, with `--cache` rejected when not absolute or when it is `/`, the repository root or `$HOME`; the `node_major` check on prepare and every run, and the lockfile SHA-256 check before and after `npm ci`; every subprocess spawned with an argv array and no shell, every SHA from `fixture.json` and `probes.json` validated at load with `INVALID_COMMIT_ID`, the clone URL required to be `https:`, equal to `repository`, and passed after `--`, and the vitest include list passed only through the generated config file; the two-commit sandbox build under a `mkdtemp` root, deleting only that run's sandbox, never the cache, and refusing a non-empty unmarked directory on prepare; the offline isolation flags (best-effort, for eval validity, not security); the transcript contamination audit with `assertContained` containment against the realpath'd sandbox, plugin root and harness temp directories, persisting only redacted `{ tool, rule, excerpt }` records and never copying transcripts into `results/`; the hidden-probe scorer with probe-path containment; the `classifyTasks` change that also matches backticked `package.json` and `jsr.json`; the error codes `FIXTURE_NOT_PREPARED`, `FIXTURE_PROBE_DRIFT`, `FIXTURE_PROBE_PATH_INVALID`, `FIXTURE_NODE_MISMATCH`, `FIXTURE_LOCKFILE_MISMATCH`, `FIXTURE_PATCH_FAILED` and `INVALID_CACHE_DIR`; the plain-arm paragraph of `fixture/README.md` updated to say plain gates the `lite` ceiling on `release-replay-hono` and stays informational on `ev1`; the `--dry-run` task table as the pre-live wiring check; and unit tests that need no network or model call, including a sandbox reached through a symlinked root | large |
| T16 | Metrics and comparison: `hidden_probes`, `upstream_defects`, `cost_usd`, and `escalation` with `floor_cap` derived per task the way `adev implement lite-report` derives `capped` (never read from an event); review yield aggregated per task across `review_round` stages (`cycles` as the maximum, `findings` as the sum or `null` when unrecorded) with each arm's `findings_unrecorded` count; probe delta by depth as the "fair rate at `lite` vs reviewed" `--compare` column per adev arm and pooled, and as an informational line in the `--evaluate` report; the other new `--compare` columns; `--evaluate` reading the new thresholds, with the depth thresholds read from `metrics.escalation` and the `release-replay-hono` ratios taken from the `full` arm's runs at the same ref (the `main` baseline rule and `BASELINE_MISSING` still apply to `ev1` only, and too few `full` or plain runs at that ref hits the existing too-few-runs refusal); and a fixture-free unit test of the threshold arithmetic on synthetic result files covering time, tokens, the plain ceiling, quality non-inferiority, `G` and `R`, depth, and the contamination Validity rule, plus a `--compare` test that prints the probe-delta column with the expected value | medium |
| T17 | Runs: ≥ 3 valid runs per arm (`full`, `quick`, `lite`, `plain`) on `release-replay-hono`, the `ev1` depth checks re-run on the current resolver, and the results and evaluation committed | medium |

## Acceptance Criteria

- [ ] `tests/evals/implement-rigor-ladder/fixture-release-replay-hono/` holds the files in the fixture table and no file copied from hono. `seed/` holds `overlay.patch`, which changes only the `test` script in `package.json` and drops the `runtime-tests` projects from `vitest.config.ts`, plus a `package-lock.json` generated from hono's manifest and an adev-authored `.context-index/`. `fixture.json` records `node_major` and the lockfile's SHA-256. `probes.json` lists 57 task cases (3 `underivable`), 1 `G` case and 2 `R` cases, each with its commit SHA and per-file SHA-256
- [ ] `run-ab-eval.mjs --prepare-fixture release-replay-hono` builds the cache and verifies its calibration: the overlay applies, `npm ci --ignore-scripts --legacy-peer-deps` installs from the committed lockfile, the seed suite passes, all 57 task cases fail on the seed, and both `R` cases pass. It writes `.adev-eval-cache.json` at the cache root. A second run is a no-op
- [ ] `run-ab-eval.mjs --dry-run --fixture release-replay-hono` prints the task table with each task's expected depth in the "`lite` arm" and "`quick` arm (the default)" columns, matching the fixture table, and makes no network or model call. It reads no cache. A matching table is the pre-live check that the seed overlay, sensitive-paths file and routing sidecar are wired, including the `classifyTasks` match on backticked `package.json` and `jsr.json`
- [ ] A unit test builds a sandbox from a small local fake upstream (a temp git repository with a seed commit and a probe commit) and shows the following:
  - the sandbox has exactly two commits, no remote, and no probe file in its history;
  - the scorer counts a listed case that passes, ignores unlisted and skipped cases, and leaves `underivable` cases out of `fair`;
  - `FIXTURE_PROBE_DRIFT` fires on a tampered probe file;
  - `FIXTURE_NOT_PREPARED` fires on an empty cache
- [ ] A unit test covers cache resolution and the prepared-cache marker, with no network call:
  - prepare with a non-default `--cache <dir>`, then a run with the same flag finds the cache;
  - prepare with `ADEV_EVAL_CACHE` set and no flag, then a run with the same variable finds it, and `--cache` wins over the variable when both are set;
  - a run against a directory with no `.adev-eval-cache.json`, or with a marker naming a different `seed_sha`, fails with `FIXTURE_NOT_PREPARED` and names the resolved directory;
  - `--prepare-fixture` refuses a non-empty directory with no marker with `INVALID_CACHE_DIR` and deletes nothing in it;
  - `--cache` set to `/`, to the repository root, to `$HOME` itself or to a relative path fails with `INVALID_CACHE_DIR`
- [ ] A unit test covers the prepare and run preconditions on a small local fixture, with no network call:
  - a `fixture.json` whose `node_major` differs from the running Node fails with `FIXTURE_NODE_MISMATCH` and names both versions, for prepare and for a run;
  - a `seed/package-lock.json` whose SHA-256 differs from `fixture.json` fails with `FIXTURE_LOCKFILE_MISMATCH` before install;
  - an `overlay.patch` that does not apply fails with `FIXTURE_PATCH_FAILED`, and the tree is unchanged;
  - a malformed SHA in `fixture.json` and a malformed SHA in `probes.json` each fail at load with `INVALID_COMMIT_ID`, naming the file and field;
  - a clone URL that is not `https:`, or that differs from `fixture.json`'s `repository`, is refused before any `git` process starts;
  - a probe path that is absolute or has a `..` segment fails with `FIXTURE_PROBE_PATH_INVALID`, naming the path
- [ ] `--prepare-fixture` combined with `--mode` exits with a usage error, and an unknown `--fixture` value is refused against `FIXTURE_NAMES`. `--fixture nonconvergent` and its `--mode` hand-off behave as before
- [ ] A unit test feeds the transcript audit synthetic sessions and shows the following:
  - a session with a `Read` of a path outside the sandbox and a `curl` Bash command gets `contamination` with both inputs listed, and a clean session yields no reason;
  - with the sandbox reached through a symlinked root, a `Read` of a file inside the sandbox by its real path is not flagged, and a `Read` outside it is;
  - a `Write` to a path that does not exist yet is classified by its longest existing ancestor: inside the sandbox it is not flagged, and outside it is;
  - a flagged Bash command that holds a home-directory path and a bearer token is stored as `{ tool, rule, excerpt }`, with the home directory shown as `~`, the token shown as `[redacted]`, no control characters, and `excerpt` at most 200 characters;
  - no session transcript is copied into `results/`
- [ ] A unit test derives `metrics.escalation` from synthetic `review_depth_resolved` and `review_round` events and shows the following:
  - in a run with `lite` authorized, a task whose final-pass event has `depth: quick` and `floor_legs` with `sensitive-path` or `boundary` gets `floor_cap: quick`, and every other task gets `floor_cap: null`, with no `floor_cap` field read from any event;
  - a `full` task with one event per stage gets `cycles` as the maximum and `findings` as the sum over the events that record it;
  - a reviewed task whose events record no findings gets `findings: null`, not 0. With `cycles == 1` it counts as not yielding and is counted in the arm's `findings_unrecorded`;
  - a task with `cycles >= 2` or `findings >= 1` yields, and a task with no `review_round` event counts as not reviewed
- [ ] `--compare --fixture release-replay-hono` prints the fair and raw probe rates, `G` and `R` counts, median `cost_usd`, the ratios to `full` and to plain, review yield with `findings_unrecorded`, and the "fair rate at `lite` vs reviewed" column per adev arm and pooled, for each arm present, including plain. A unit test runs it over synthetic result files and gets the expected value in each column, with no cache read
- [ ] A fixture-free unit test runs `--evaluate`'s threshold logic on synthetic result files, with a passing and a failing case for each threshold:
  - time: `lite` and `quick` wall clock against 0.5× and 0.8× `full`;
  - tokens: `lite` and `quick` cost-weighted tokens against 0.6× and 0.85× `full`;
  - the plain ceiling: `lite` wall clock and `cost_usd` against 2× plain;
  - quality non-inferiority: a level 3 points below `full` passes and one more than 3 points below fails, and one above `full` is reported, not gated;
  - `G` introduced and `R` regressed against `full`'s + 1;
  - depth, read from `metrics.escalation`: Task 6 at `quick` with `floor_cap: quick` in the `lite` arm passes and Task 6 at `lite` fails, and a `lite` run where Task 5's tripwire does not fire fails;
  - validity: 1 contaminated run in 4 passes and 2 in 4 fails, with that arm's results not used;
  - the probe delta by depth appears as an informational line with no threshold
- [ ] `--evaluate --fixture release-replay-hono` fails with the too-few-runs refusal when plain or `full` has fewer than 3 valid runs at the evaluated ref, naming the arm. It uses `full` runs at the same ref and never raises `BASELINE_MISSING`. On `ev1`, the `main` baseline rule and `BASELINE_MISSING` still apply
- [ ] `results/` holds ≥ 3 valid runs per arm on `release-replay-hono`, and `--evaluate --fixture release-replay-hono` reports every threshold in "EV-1 release thresholds" met, or a reviewed threshold change is recorded in this amendment. This replaces the base EV-1 acceptance criterion
- [ ] The `ev1` fixture's depth, tripwire, lite-cap and D1–D4 thresholds are met on the current resolver
- [ ] The plain-arm paragraph of `fixture/README.md` says plain gates the `lite` ceiling on `release-replay-hono` and stays informational on `ev1`
- [ ] `npm test` passes, including the EV-4 `--dry-run` smoke test for both fixtures

