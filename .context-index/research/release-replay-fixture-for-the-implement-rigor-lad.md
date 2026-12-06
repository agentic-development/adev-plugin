---
topic: "Release-replay fixture for the implement rigor-ladder eval (EV-1): benchmark instance clusters vs hand-picked tag windows, to replace h3 route rules"
date: "2026-11-28"
relates-to: ""
sources:
  - internal
  - web
  - "github:honojs/hono"
  - "github:fastify/fastify"
  - "github:jsonata-js/jsonata"
  - "github:harttle/liquidjs"
  - "github:markedjs/marked"
  - "github:toss/es-toolkit"
status: draft
---

## Summary

**Benchmarks can't supply the fixture.** No public benchmark has 10–12 instances from one repository dated after June 2026:

- SWE-bench-Live (Python) ends in September 2025.
- SWE-rebench-V2.1 ends in October 2025.
- Multi-SWE-bench, SWE-bench Multilingual, FEA-Bench and FeatBench all end in 2025.
- Only SWE-bench-Live/MultiLang has any instances after June 2026, and it has at most 5 per repository.

**Recommendation: replay hono `v4.12.34 → v4.13.0` (honojs/hono, MIT).** `v4.13.0` is a single merge of upstream's `next` branch (`b0c2d90e`, "Merge pull request #5154 from honojs/next"), so the 10–12 task plan is upstream's own release, not one we invent.
- **Tests:** 10 of its 12 issue-linked PRs add tests, 85 test cases in all.
- **Security follow-ups:** two later upstream fixes trace by blame to lines those PRs wrote:
  - GHSA-crvj-82cr-hjcx, against #5119;
  - #5590, against #5141.
- **Escalation ground truth:** PRs live in separate middleware directories, so sensitive-path and scope-mismatch ground truth can be scoped per task.
- **Main cost:** porting vitest probes to `node:test`. TypeScript itself is not a blocker. Node 24 `--experimental-transform-types` plus a 15-line resolve hook runs hono-style TS (enums, namespaces, extensionless imports) with no dependencies; this was checked locally.

**Runners-up:**
1. **fastify `v5.9.0 → v5.12.1`.** The cheapest port: plain JS whose tests already use `node:test`. Most PRs are only 1–10 lines, though, so there is a ceiling risk.
2. **jsonata `v2.2.2 → v2.3.0`.** Zero dependencies, data-driven probes, and 11 PRs in the 20–300-line band. But the source is a 5-file monolith, so sensitive-path escalation cannot be scoped per task, and the window closed two days ago.

h3 ranks fifth.

**Caveat:** few window PRs have a *strict* regression follow-up (a later fix to lines the PR itself wrote). Blame hits were checked by reading each diff, and most turned out to be pre-existing bugs in the same area. The fixture's hidden probes will therefore come mostly from each PR's own fail-to-pass tests, not from regressions.

## Findings

### Internal

- **Current fixture.** `tests/evals/implement-rigor-ladder/fixture/README.md` has 7 tasks over a 48-line seed with 4 seeded defects. A task's role decides its expected depth:
  - a declared file that matches the sensitive-path set means the task is capped at `quick` under `--lite` and runs at `full` without it;
  - a backticked `src/` path in the task body that the task does not declare is a tripwire target (`scope-mismatch`);
  - `assisted-agent` routing adds a checkpoint.

  A replacement fixture has to produce all three triggers from real upstream data.
- **Default sensitive globs.** `lib/test-strategies/sensitive-paths.mjs` `DEFAULT_SENSITIVE_PATHS` holds `**/auth/**`, `**/auth*`, `**/crypto/**`, `**/crypto*`, `**/secrets/**`, `**/*secret*`, `**/credentials/**`, `**/*credential*`, `.env*`, key files, `.context-index/governance/**` and `.github/workflows/**`.
  - None of the candidates' security-relevant files match these defaults. hono's `src/middleware/jwt/`, fastify's `lib/request.js` and jsonata's `src/functions.js` are all outside them.
  - Each fixture therefore needs a `seed/.context-index/governance/sensitive-paths.yaml`, which the README already allows.
- **Measured arm cost on the current fixture** (`tests/evals/implement-rigor-ladder/results/*.json`, `metrics.wall_clock_ms`):

  | Arm | Wall clock per run |
  |---|---|
  | plain | 120–147 s |
  | lite | 532–1,306 s |
  | quick | 1,201–1,508 s |
  | full | 1,496–2,247 s |

  That is a ratio of about 10–15× between full and plain. The ratio is overhead-dominated, so on real PRs it should fall to roughly 4–8×. Those factors are estimates, not measurements.
- **Constitution.** These principles bind any harness work:
  - Principle 1 (minimize dependencies; prefer `node:test`, `child_process`);
  - Principle 3 (pure ESM `.mjs`);
  - the "Adding external dependencies" human-approval gate.

  The gate applies if a fixture needs a vendored `node_modules`, vitest or `typescript`.
- **Prior research.** The predecessor artifact, `.context-index/research/historical-replay-fixture-candidates-for-the-imple.md` §"Verification against git history", found h3's route rules to be one squashed commit (`3fae517`: +3,527 `src`, +7,498 `test`) with 8 confirmed defects. Four of those defects (H1, H2, H8, H9) are correlated on the cache/middleware contract.

### Web (benchmark route)

Each dataset's rows were downloaded from Hugging Face and their `created_at` and `repo` fields counted with a pure-JS parquet reader. The counts are not taken from papers.

| Dataset (license) | Rows / languages | `created_at` range | Largest post-2026-06 cluster in one repo | What it provides |
|---|---|---|---|---|
| SWE-bench-Live/SWE-bench-Live `full` (MIT) | 1,888 / Python | → **2025-09-02** | none | Per-instance Docker image (`starryzhang/sweb.eval.x86_64.*`), `rebuild_cmds`, `test_cmds`, a Python `log_parser`, FAIL_TO_PASS / PASS_TO_PASS |
| SWE-bench-Live/MultiLang `js` + `ts` (MIT, updated 2026-11-24) | 108 + 111 | 2020-11 → **2026-07-28** | **5** (open-gsd/gsd-core), 4 (NotionNext), 3 (jsonata-js/jsonata #809/#814/#817), 3 (playcanvas/engine) | Same schema. jsonata instances run `TZ=UTC mocha "test/**/*.js" --reporter json` in `starryzhang/sweb.eval.x86_64.jsonata-js_1776_jsonata-8xx` |
| SWE-bench-Live/Windows (MIT) | 66 | → 2026-07-14 | none ≥ 3 | Windows images |
| ByteDance-Seed/Multi-SWE-bench (license "other") | JS: axios 4, express 4, dayjs 56, svelte 272, github-readme-stats 19, insomnia 1. TS: vuejs/core 48, darkreader 2 | newest PRs merged 2023-09 (axios) to **2025-01-27** (svelte #15115) | none | `fix_patch`, `test_patch`, `f2p_tests`/`p2p_tests`, run results per instance; harness-built Docker images |
| ibragim-bad/SWE-rebench-V2.1 (CC-BY-4.0) | 21,272 / 20 languages (JS 1,687, TS 1,798) | 2014-06 → **2025-10-31** | none | `image_name`, `install_config`, `test_files`, `quality_flags` |
| SWE-bench/SWE-bench_Multilingual (MIT) | 300 / 41 repos | 2017-02 → **2025-03-12** | none | SWE-bench schema and images |
| PGCodeLLM/FEA-Bench-v1.0 (unstated) | 1,401 / 83 Python repos | → **2025-01-08** | none | Feature-level instances |
| PGCodeLLM/FeatBench (MIT) | 156 / 25 repos | → **2025-08-03** | none | Feature instances |
| AmazonScience/SWE-PolyBench (MIT) | single 100 MB CSV, not parsed | dataset last modified 2025-08-19 | not checked | Docker per instance |
| SWE-Dev | not located under that name on HF | — | — | — |

**Verdict: no benchmark provides the cluster.** Most of these datasets are also in the contamination window.

The only overlap is jsonata. Its three July 2026 MultiLang instances fall inside the jsonata tag window below, so if jsonata were chosen, their FAIL_TO_PASS lists and test commands could cross-check our own probe extraction.

**Adapting a benchmark instance to run offline under node** would mean four steps:
1. Check out `base_commit`.
2. Apply `test_patch`.
3. Translate `test_cmds` to `node --test` or the repo's runner.
4. Drop the Docker image.

None of this is needed for the recommended path.

### GitHub (hand-picked route)

**How the claims below were checked.**
- **Clones.** 11 repositories were cloned into the session scratchpad: hono, fastify, jsonata, liquidjs, marked, es-toolkit, fast-xml-parser, radashi, commander.js, express and jose.
- **Commands.**
  - `git log --first-parent --numstat A..B` measured per-PR source and test churn.
  - `git describe --contains` gave each commit's first tag.
  - `git log -S"<test title>"` gave each test's provenance. Spot checks:
    - hono "Should default to the request URL" is from `30277aee` (#5141).
    - hono "Should cache request URLs containing a fragment" is from `9c28d724`.
    - fastify "reply.mediaType should match the content-type set via raw.setHeader" is from `7e066761`.
    - jsonata "a transform rejects a lambda as the update value" is from `c285e27`.
  - The GitHub API supplied PR file lists, linked issues and published security advisories.
- **Follow-up mapping.** A scratch script blamed, on each fix's parent, the lines the fix removes and attributed them to window commits. Every hit was then read by hand.
- **Not executed.** No upstream test was executed: running the fastify suite was refused by the session's permission policy. Fail-to-pass status therefore rests on upstream adding the test alongside the fix, and on the diff reading.

**Follow-up classes used below:**
- **R, regression:** the fix changes lines the window PR wrote, and the bug did not exist before the PR.
- **G, gap:** a later fix to the PR's own stated contract.
- **P, pre-existing:** the same area, but the bug predates the PR (an advisory's version range or the issue says so). P items are not regression probes. At most they are "defect present in the seed" probes.

**Repositories surveyed and set aside.**
- **Release cadence:** markdown-it, ufo, citty, ofetch, js-yaml, date-fns and sanitize-html had no releases after June 2026.
- **Window contents:**
  - commander.js `v15.0.0..v15.1.0`: 13 PRs of 1–16 lines.
  - express `v5.2.1..v5.3.0`: about 8 code PRs spread over nine months.
  - fast-xml-parser `v5.9.3..v5.12.1`: about 10 commits, several direct pushes with no tests.
  - radashi: `next`-branch history from 2025 mixed into the 2026 tags.
  - jose: a single maintainer, mostly releases with no external PRs.

#### Candidate 1 (recommended): hono `v4.12.34` → `v4.13.0`

- **Repository and license:** honojs/hono, MIT, zero runtime dependencies.
- **Window:**
  - seed `v4.12.34` = `734755ac` (2026-08-03);
  - end `v4.13.0` = `192768fb` (2026-08-04).
  - Between them lie exactly 24 non-merge commits, all from the `next` branch: 12 feature/fix PRs, 10 `perf` PRs (no tests; two pairs revert each other, #5113↔#5184 and #5174↔#5186) and 2 benchmark chores.
- **Upstream toolchain:** `test` = `tsc -p tsconfig.spec.json && vitest --run`.

| # | PR (issue) | Changed src lines | New test cases | Files beyond what the issue implies | Notes |
|---|---|---|---|---|---|
| 1 | #5070 first-class QUERY method (#5048) | 5 | 3 | `src/client/types.ts` (client), beyond the router/core | Head of the QUERY series |
| 2 | #5111 etag: conditional QUERY (#5048) | 2 | 1 | — | Soft dependency on 1 (tests use `'QUERY'` literals) |
| 3 | #5115 cors: QUERY in default `allowMethods` (#5048) | 4 | 0 new (3 asserts edited) | — | **Security-sensitive, small** (CORS default allow-list) |
| 4 | #5119 cache: QUERY support (#5048) | 166 | 12 | — | Soft dependency on 1; uses `utils/crypto` sha256 |
| 5 | #5063 `useRef` React overloads (#5056) | 24 | 3 (.tsx) | `src/jsx/dom/intrinsic-element/components.ts` | JSX |
| 6 | #5132 method-not-allowed middleware (#4633) | 141 | 20 | `package.json` + `jsr.json` export entries | New module |
| 7 | #5141 jwt/jwk configurable `WWW-Authenticate` realm (#4989: realm leaked the full request URL, token included) | 29 | 8 | — | **Security-sensitive, small** |
| 8 | #5153 IANA header names | 24 | 0 | — | Types only; no probe. Drop, or keep as a no-probe task |
| 9 | #5179 function component may return an array (#5177) | 71 | 17 | `src/middleware/jsx-renderer/index.ts`, `src/jsx/dom/render.ts` | JSX |
| 10 | #5171 RegExpRouter: throw `UnsupportedPathError` at registration | 378 | 14 | — (`trie.ts`/`node.ts` are inside the router directory) | Over the 300-line band |
| 11 | #5137 compress: `Vary: Accept-Encoding` | 14 | 7 | — | — |
| (12) | #5121 perf(url) `indexOf` | 9 | 0 | — | No probe; listed only because blame pointed at it (see below) |

**Follow-up fixes:**

| Fix (first tag) | Against | Class | Evidence |
|---|---|---|---|
| `9c28d724` GHSA-crvj-82cr-hjcx "query parser reads parameters after the URL fragment, causing cache-key … interpretation" (v4.13.5, 2026-08-26) | #5119 | **R, security** | Removes `key.split('#', 1)[0]` from `createCacheKey`. `git log -L` attributes that line to `3bc96ba9` (#5119). Adds 2 cache cases ("Should cache request URLs containing a fragment" and another) plus url tests |
| `ed1d5f72` #5590 escape `\` in the realm quoted-string (v4.13.15, 2026-10-28) | #5141 | **G, security** | Rewrites the 4 jwt/jwk lines #5141 added (`(opts.realm ?? …).replace(/"/g, …)`). A trailing `\` escapes the closing quote. #5141's own comment promises quoted-string escaping |
| `f23b146a` #5476 allow JSXNode function-component results (v4.13.13) | #5179 | G, type-level | 2 blamed lines; needs a `tsc` probe |
| `f6aa913c` #5196 etag: no 304 on unsafe methods or errors (v4.13.1) | #5111 | adjacent (P) | Edits the expression #5111 changed, but issue #5191 describes behaviour that predates QUERY |
| `a10592f3` #5266 RegExpRouter wildcard-middleware association (v4.13.4) | #5171? | unresolved | 41 removed lines blame to #5171's rewrite, 9 cases. Whether the bug predates #5171 needs a test run at `v4.12.34` |
| `846e9525` #5607 | #5121 | rejected (P) | #5121 kept the same predicate (`/[%+]/` became an `indexOf` pair); the `&`/`=` gap predates it |
| `6e8fbe18` #5594, GHSA-hxh3 (jsx), GHSA-h7mg (RegExpRouter) | #5179 / #5171 | rejected (P) | Issue #5575 reproduces on v4.12.0; the advisory ranges are `< 4.13.7` and `>= 4.1.4` |

**Scorecard:**
- **Independent probes:**
  - 10 PR test sets, 85 cases in all. Without the two JSX PRs: 8 sets, about 65 cases.
  - 2 confirmed follow-ups (R and G).
  - With the QUERY series counted as one correlated cluster, that is about **10–12 independent probes**, versus h3's effective ~5.
- **Escalation ground truth:**
  - 4 of 11 PRs touch files beyond what their issue implies (#5070, #5063, #5132, #5179).
  - 2 PRs are security-sensitive but small (#5141, 29 lines; #5115, 4 lines). A fixture `sensitive-paths.yaml` with `src/middleware/jwt/**`, `src/middleware/jwk/**` and `src/middleware/cors/**` isolates them exactly. The default globs would not.
- **Estimated plain-arm run time:** 25–45 min. That is about 2–4 min per task across 186 non-test source files, against 2–2.5 min for the current 7-task toy. The full arm would take about 3–5 h, so 3 runs × 4 arms is about 20–35 h of wall clock.
- **Contamination:** low. Every PR merged 2026-07-22..08-04 and every follow-up 2026-08..11, after the June 2026 cutoff. hono itself is well represented in training data, which is realistic and not a leak. One caveat: express shipped an analogous QUERY change (#7366, 2026-07-12) in the same month.
- **Porting effort: medium-high.**
  - Source: Node 24 `--experimental-transform-types` plus a `module.register` resolve hook that maps extensionless specifiers to `.ts` / `/index.ts`. This was verified locally on a snippet with `enum`, `namespace`, parameter properties and extensionless imports, which is everything in hono's src that type-stripping alone rejects (`src/utils/jwt/jwa.ts` `enum AlgorithmTypes`, `src/middleware/logger` `enum LogPrefix`, `src/jsx/base.ts` `namespace JSX`).
  - JSX (#5063, #5179) has no built-in transform: drop those two PRs, or accept a `typescript` dependency (human approval required).
  - Probes: port about 65–85 vitest `describe/it/expect` cases to `node:test` + `node:assert`. Upstream `hono.test.ts` is large, so only the QUERY cases get extracted.

#### Candidate 2: fastify `v5.9.0` → `v5.12.1` (5.x line)

- **Repository and license:** fastify/fastify, MIT.
- **Window:**
  - seed `v5.9.0` = `2e45a447` (2026-06-28);
  - end `v5.12.1` = `7d196a99` (2026-08-18).
  - `v5.12.x` is on `origin/5.x`, not on `main` (which is v6 alpha), so the window follows 5.x.
- **Toolchain:** CommonJS JS; tests already use `node:test` (the `borp` runner).
- **Dependencies:** 15 runtime deps: pino, avvio, find-my-way, ajv-compiler, light-my-request and others, all pure JS. Of the probe files checked, `hooks.test.js` and `close.test.js` also need `fastify-plugin`, `split2`, `undici` and `proxyquire`; most need only `node:test`.

| PR | Changed src lines | New cases | First tag | Beyond-issue files | Notes |
|---|---|---|---|---|---|
| #6810 clear `socket._meta` on `hijack()` | 23 | 2 | v5.10.0 | `lib/route.js` | — |
| #6580 log controller layer (#4463) | 421 | 27 | v5.10.0 | 24 files | Over the band |
| #6830 use `ContentType` in `reply.send` (#6828) | 75 | 3 | v5.10.0 | `content-type-parser.js`, `handle-request.js`, `request.js` | **Chain head** |
| #6680 `request.port` from host | 3 | 1 | v5.10.0 | — | — |
| #6838 normalize method in `findRoute` | 2 | 2 | v5.11.0 | — | — |
| #6832 RFC 10008 QUERY (#6807) | 84 | 8 | v5.11.0 | — (errors and types implied) | — |
| #6483 validation: falsy values (#6411) | 2 | 1 | v5.11.0 | — | — |
| #6881 writeHead throw in async hook | 6 | 2 | v5.11.0 | — | — |
| #6865 quoted-string Content-Type params | 54 | 4 | v5.11.0 | — | Chain; security-adjacent parsing |
| #6879 method-override warning (#6284) | 31 | 3 | v5.11.1 | types | — |
| #6889 `forceCloseConnections: 'idle'` | 2 | 2 | v5.11.1 | — | — |
| #6845 clear trailer state | 10 | 3 | v5.11.3 | — | — |
| #6892 decorator built-in properties | 2 | 5 | v5.11.3 | — | — |
| #6846 reset `lastIndex` for g/y content-type RegExp | 4 | 1 | v5.11.3 | — | — |
| #6860 remove raw response headers | 6 | 3 | v5.12.0 | — | — |
| #6932 `Reply.prototype.mediaType` | 6 | 6 | v5.12.0 | — | Chain (`ContentType`) |
| #6942 invalid media type → `undefined` | 5 | 0 (edited) | v5.12.0 | — | Chain; in-window G of #6830 |
| `8acfea7e` disable numeric `trustProxy` hop-count trust (GHSA-3m5p-2c4r-xxw2) | 9 | 3 | v5.12.1 | — | **Security-sensitive, small** |
| `1ef8a60c` preserve coerced root values (GHSA-w2qp-rph6-63g4) | 11 | 1 | v5.12.1 | — | Security; P relative to #6483 (advisory range `< 5.12.1`) |

**Follow-ups:**
- `7e066761` #7067: `reply.mediaType` from raw headers (v5.12.6, 3 cases); G of #6932.
- `20b55d43` #7060: QUERY with an empty body is no longer an error (v5.12.6). 20 removed lines blame to #6832. This is a deliberate behaviour reversal (the RFC's "MUST fail" was relaxed), so it is not usable as a defect.
- `9eaef512` #6837: pass `null`, not `undefined`, on success (v5.11.3). R of #6580, but it ships no test.
- `dd1a1136` #7243: route all internal log lines through LogController (5.x, after v5.12.8, untagged, 18 cases). G of #6580.
- `ad06a4c3` GHSA-4mh8-r7rc-xpvc: trailer DoS (v5.12.5). Its lines blame to #6845, but the advisory range is `< 5.12.5`, so it is P.

**Scorecard:**
- **Independent probes:** about 12–14. 17 PR test sets hold about 78 cases; the content-type chain of 4 PRs counts as one cluster; there are 2 testable follow-ups.
- **Escalation ground truth:**
  - 3–4 PRs touch files beyond what their issue implies.
  - 1–2 are security-sensitive but small. The trustProxy fix is in `lib/request.js`, which #6680 and #6830 also touch, so a path glob cannot isolate it.
- **Ceiling risk:** 13 of 19 PRs change under 20 source lines.
- **Estimated plain-arm run time:** 20–40 min.
- **Contamination:** low-medium. The changes are post-cutoff, but fastify is heavily trained on.
- **Porting effort: low.** The probes copy verbatim and run with `node --test test/<file>.test.js`. Two costs remain: a pinned, offline `node_modules` for 15–19 packages, which counts as adding an external dependency and needs human approval and an ADR; and a few TypeScript-type probes (`types/*.tst.ts`), which should be skipped.

#### Candidate 3: jsonata `v2.2.2` → `v2.3.0`

- **Repository and license:** jsonata-js/jsonata, MIT.
- **Window:**
  - seed `v2.2.2` = `6c7e95fd` (2026-07-16);
  - end `v2.3.0` = `d19d8d7c` (2026-11-26).
- **Code and tests:** plain CommonJS with zero runtime dependencies. Tests are JSON cases in `test/test-suite/groups/*/caseNNN.json` (expression, data, expected result or error code) plus mocha/chai `test/implementation-tests.js`.
- **Source layout:** five files: `jsonata.js` 2,274 lines, `functions.js` 2,091, `parser.js` 1,423, `datetime.js` 1,361 and `utils.js` 205.

| PR | Changed src lines | New JSON cases + `it()` | Notes |
|---|---|---|---|
| #831 `$split`/`$replace` undefined pattern | 4 | 2 + 0 | — |
| #832 cap `$pad` allocation at 1e7 | 11 | 2 + 0 | **Security, small** (DoS); touches `jsonata.js` beyond `functions.js` |
| #861 chained predicates after computed index (#766) | 24 | 1 + 0 | — |
| #844 iterative merge sort | 33 | 0 + 3 | — |
| #864 `$formatNumber`/`$formatInteger` ≥ 1e21 | 34 | 0 + 10 | **Chain head** |
| #868 format from decimal digits | 159 | 2 + 15 | Builds on #864's `toFixedDecimal`. Use as a task, or hold back as #864's G probe |
| #838 field selection after grouping | 27 | 2 + 0 | `parser.js` |
| #855 fractional seconds in `$fromMillis` | 43 | 1 file (+421 test lines) | — |
| #856 negative timezone offsets with minutes | 34 | 2 files (+725 test lines) | — |
| #860 template strings `«…»` | 248 | 84 + 21 | Feature |
| #870 `inherited` lookup option (#811, #824) | 58 | 0 + 25 | **Chain head**, security-adjacent |
| #874 `$each`/`$sift` own properties | 30 | 0 + 2 | Security-adjacent |

**Follow-ups:**
- `c285e27` GHSA-3x2j-862j-x779 (2026-11-26, 3 cases). Part of it is **R, security, of #870**: "`$lookup` requires a string key before looking up an inherited property" changes the guard #870 added one day earlier. The transform-operator part is P: the advisory range is `>=2.2.1`, which is in the seed.
- #868 is G of #864, if held back.
- #869 is the datetime rewrite behind GHSA-rrrx-x3jf-64f6 (587 lines). It is P (`< 2.3.0`).
- After `v2.3.0` there is only `361156d`, a docs and version cut, two days old.

**Scorecard:**
- **Independent probes:** about 12–14. The cases are deterministic, data-driven and run in milliseconds.
- **Escalation ground truth:**
  - About 3 PRs touch files beyond what their issue implies (#832, #814, #870).
  - Sensitive-path escalation cannot be scoped per task: every security PR edits `src/jsonata.js` or `src/functions.js`, as do most other PRs. A path floor would push nearly every task to `full` and erase the `lite` signal.
- **Merge conflicts:** expect them among parallel tasks, since about 9 of 12 PRs edit the same two 2k-line files.
- **Estimated plain-arm run time:** 25–45 min (large files to read).
- **Contamination:** low. One wrinkle: three earlier jsonata PRs (#809, #814, #817, just before this window) are public SWE-bench-Live instances.
- **Porting effort: low.** A roughly 40-line `node:test` runner over the JSON cases, with no dependencies, plus a mechanical `chai`→`node:assert` port of about 80 `it()` blocks.

#### Others (assessed, not shortlisted)

- **LiquidJS `v10.27.1 → v10.30.1`** (`ed489865` → `0b7e7359`, 2026-06-23..10-28, MIT, linear `master`).
  - 23 tested PRs; 7 in the 20–300-line band: #924 53, #925 43, #863 152, #953 185, #955 36, #981 28, #984 27.
  - The strongest security-small set:
    - #924 ownPropertyOnly (GHSA-fwxr-j5w2-587m);
    - #925 output-size DoS (GHSA-4r6h-5v86-94p3);
    - #984 `outputEscape` for `{% cycle %}`;
    - direct commit `46ab5d88` for `{% echo %}`.
  - 5–6 PRs touch files beyond what their issue implies.
  - Every follow-up checked by diff is P:
    - #1005 (cycle counters): the fingerprint included the candidates before #984;
    - #970 (`url_decode` stray `%`): `decodeURIComponent` threw before #939.
  - Porting is TS (enums, `const enum`, parameter properties; transform-types handles all three) plus jest→`node:test`.
  - Most PRs are 1–10 lines.
- **marked `v18.0.5 → v18.2.0`.** About 100 PRs, but almost all are 1–10-line regex edits to `src/rules.ts`, `Tokenizer.ts` or `Lexer.ts`. They are highly coupled and below the band.
- **es-toolkit `v1.49.0 → v1.53.2`.** Dozens of 1–5-line lodash-compat fixes plus a few large additions (`bigint` 577, case-keys 356). It offers no security or escalation structure.

## Ranking

| Rank | Candidate | Plan is upstream's own | PRs in 20–300 band | Independent probes | Strict R/G follow-ups | Security-small tasks | Per-task sensitive-path isolation | Porting effort |
|---|---|---|---|---|---|---|---|---|
| 1 | hono `v4.12.34→v4.13.0` | **yes** (one `next` merge) | 5 of 11 (+1 at 378) | ~10–12 | 2 (+1 type-level) | 2 | **yes** | medium-high |
| 2 | fastify `v5.9.0→v5.12.1` | yes (curated subset) | 5 of 19 | ~12–14 | 2 | 1–2 | no | **low** (needs a dependency snapshot) |
| 3 | jsonata `v2.2.2→v2.3.0` | yes (curated subset) | 11 of 12 | ~12–14 | 1 (+1 G) | 2–3 | **no** (monolith) | **low** |
| 4 | LiquidJS `v10.27.1→v10.30.1` | yes (curated subset) | 7 of 23 | ~12 | 0 confirmed | 3–4 | partial | medium-high |
| 5 | h3 route rules (baseline) | **no** (one squashed commit) | n/a (3.5k from scratch) | ~5 effective (8 confirmed, 4 correlated) | 8 | 0 | n/a | medium |
| 6 | marked `v18.0.5→v18.2.0` | yes | ~3 | many, but coupled | few | 2 (ReDoS) | no | low (already `node:test`, needs a build) |
| 7 | es-toolkit | yes | few | many, trivial | few | 0 | no | medium |

## Code Examples

These are illustrative only and not part of the fixture.

The resolve hook verified in this session lets Node 24 run hono's or LiquidJS's TypeScript with no dependencies. Run it as `node --experimental-transform-types --import ./register.mjs <entry>.ts`:

```javascript
// hook.mjs — registered from register.mjs via module.register('./hook.mjs', import.meta.url)
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
export async function resolve (spec, ctx, next) {
  if ((spec.startsWith('./') || spec.startsWith('../')) && !/\.[cm]?[jt]sx?$/.test(spec) && ctx.parentURL) {
    for (const ext of ['.ts', '/index.ts']) {
      const u = new URL(spec + ext, ctx.parentURL)
      if (existsSync(fileURLToPath(u))) return next(u.href, ctx)
    }
  }
  return next(spec, ctx)
}
```

It printed `HS256 1 ok` for a snippet exercising `export enum`, `export namespace`, `constructor (private mapping …)` and `import { … } from './a'`. JSX (`.tsx`) is still unsupported.

The R probe for hono #5119 comes from upstream `9c28d724`. The line #5119 introduced:

```ts
// src/middleware/cache/index.ts, createCacheKey (introduced by #5119, removed by GHSA-crvj-82cr-hjcx)
url.searchParams.append(cacheKeyParameter, key.split('#', 1)[0])
```

The G probe for hono #5141 comes from upstream `ed1d5f72`:

```ts
// before (#5141):  (opts.realm ?? opts.ctx.req.url).replace(/"/g, '\\"')
// after  (#5590):  (opts.realm ?? opts.ctx.req.url).replace(/[\\"]/g, '\\$&')
```

## Recommendations

1. **Adopt hono `v4.12.34 → v4.13.0` as EV-1's release-replay fixture.**
   - **Tasks:** use the 11 issue-linked PRs from the table, dropping #5153 (no tests) and #5121 (perf, no tests). If no JSX transform is approved, drop #5063 and #5179 too and keep 9 tasks.
   - **Task text:** take it from the linked issues (#5048, #5056, #4633, #4989, #5177) or, where there is none, from the PR description with the file list stripped out.
   - **Declared files:** take them from the PR's non-test files. Then deliberately leave out the out-of-band files of #5070, #5132 and #5179 (and #5063 if kept), so that the scope-mismatch tripwire fires on real data.
   - **Sensitive paths:** add `seed/.context-index/governance/sensitive-paths.yaml` with `src/middleware/jwt/**`, `src/middleware/jwk/**` and `src/middleware/cors/**`.
   - Constitution: Principle 1, since this uses Node built-ins only, and the fixture keeps the default sensitive set and extends it rather than editing it.
2. **Build the hidden probes from upstream tests, ported to `node:test` + `node:assert`.**
   - Include the two confirmed follow-ups (`9c28d724` cache-key fragment; `ed1d5f72` realm escaping).
   - Hold #5266 until one test run at `v4.12.34` settles whether it is a regression.
   - Run the source through `--experimental-transform-types` and the resolve hook above. Do not add vitest, esbuild or `typescript`: each of those needs human approval and an ADR under "Adding external dependencies".
   - Constitution: Principles 1 and 3 (the harness and probe loader stay `.mjs` ESM).
3. **Before the first live run, run the calibration gate the predecessor artifact proposed.**
   - Overlay upstream `v4.13.0` on the seed: every probe must pass.
   - Overlay the seed alone: every PR probe must fail.
   - For R/G probes, overlay the PR's own diff: the probe must fail.

   This is the step that converts this artifact's git-only evidence into executed fail-to-pass evidence, and it is the first time any of these tests will have been run. Constitution: the testing gate (`npm test` / `npm run test:evals`).
4. **Budget for the real cost.** At an estimated 25–45 min per plain run and 3–5 h per full run, 3 runs × 4 arms is about 20–35 h.
   - If that is too much, cut to the 8 tasks with JSX and the 378-line #5171 removed.
   - Keep #5119, #5132 and #5141: they carry the security follow-ups and the out-of-scope touches.
5. **Keep fastify `v5.9.0 → v5.12.1` as the fallback** if the vitest→`node:test` port proves too costly. Its probes are already `node:test`, but it needs a pinned offline `node_modules`, which requires human approval and an ADR under Principle 1. Expect a ceiling effect on its many 1–10-line PRs.
6. **Do not pursue the benchmark route for EV-1.** Re-check SWE-bench-Live/MultiLang in a later quarter: it is the only dataset still adding post-cutoff JS/TS instances, but it currently has at most 5 per repository.

## References

**Internal**
- `tests/evals/implement-rigor-ladder/fixture/README.md` — task roles, seeded-defect model
- `tests/evals/implement-rigor-ladder/run-ab-eval.mjs` — arm definitions, plain-arm isolation
- `tests/evals/implement-rigor-ladder/results/*.json` — measured `metrics.wall_clock_ms` per arm
- `lib/test-strategies/sensitive-paths.mjs` — `DEFAULT_SENSITIVE_PATHS`
- `.context-index/research/historical-replay-fixture-candidates-for-the-imple.md` — h3 baseline and its verification section
- `.context-index/constitution.md`, `CLAUDE.md` — Principles 1 and 3, the dependency-approval gate

**Benchmarks (Hugging Face, rows downloaded and counted 2026-11-28)**
- https://huggingface.co/datasets/SWE-bench-Live/SWE-bench-Live (`data/full-0000{0,1}-of-00002.parquet`)
- https://huggingface.co/datasets/SWE-bench-Live/MultiLang (`data/js-…`, `data/ts-00000-of-00001.parquet`)
- https://huggingface.co/datasets/SWE-bench-Live/Windows
- https://huggingface.co/datasets/ByteDance-Seed/Multi-SWE-bench (`js/*_dataset.jsonl`, `ts/*_dataset.jsonl`)
- https://huggingface.co/datasets/ibragim-bad/SWE-rebench-V2.1 (`data/train-0000[0-5]-of-00006.parquet`)
- https://huggingface.co/datasets/SWE-bench/SWE-bench_Multilingual
- https://huggingface.co/datasets/PGCodeLLM/FEA-Bench-v1.0-Standard
- https://huggingface.co/datasets/PGCodeLLM/FeatBench
- https://huggingface.co/datasets/AmazonScience/SWE-PolyBench (metadata only)

**hono** (https://github.com/honojs/hono)
- Tags `v4.12.34` (`734755ac`), `v4.13.0` (`192768fb`); merge `b0c2d90e`
- PRs #5070, #5111, #5115, #5119, #5063, #5132, #5141, #5153, #5179, #5171, #5137, #5121; issues #5048, #5056, #4633, #4989, #5177, #5191, #5467, #5575
- Follow-ups `9c28d724`, `ed1d5f72` (#5590), `f23b146a` (#5476), `f6aa913c` (#5196), `a10592f3` (#5266), `846e9525` (#5607)
- Advisories https://github.com/honojs/hono/security/advisories/GHSA-crvj-82cr-hjcx, GHSA-hxh3-vqpv-xpqv, GHSA-h7mg-cq63-vhpq

**fastify** (https://github.com/fastify/fastify)
- Tags `v5.9.0` (`2e45a447`), `v5.12.1` (`7d196a99`), branch `5.x`
- PRs #6810, #6580, #6830, #6680, #6838, #6832, #6483, #6881, #6865, #6879, #6889, #6845, #6892, #6846, #6860, #6932, #6942; commits `8acfea7e`, `1ef8a60c`
- Follow-ups `7e066761` (#7067), `20b55d43` (#7060), `9eaef512` (#6837), `dd1a1136` (#7243), `ad06a4c3`
- Advisories GHSA-3m5p-2c4r-xxw2, GHSA-w2qp-rph6-63g4, GHSA-4mh8-r7rc-xpvc

**jsonata** (https://github.com/jsonata-js/jsonata)
- Tags `v2.2.2` (`6c7e95fd`), `v2.3.0` (`d19d8d7c`)
- PRs #831, #832, #861, #844, #864, #868, #838, #855, #856, #860, #869, #870, #871, #873, #874; commit `c285e27`
- Advisories GHSA-3x2j-862j-x779, GHSA-rrrx-x3jf-64f6

**liquidjs** (https://github.com/harttle/liquidjs)
- Tags `v10.27.1` (`ed489865`), `v10.30.1` (`0b7e7359`)
- PRs #924, #925, #863, #953, #984, #981, #939, #1005, #970
- Advisories GHSA-fwxr-j5w2-587m, GHSA-4r6h-5v86-94p3

**Others**
- https://github.com/markedjs/marked (`v18.0.5`..`v18.2.0`)
- https://github.com/toss/es-toolkit (`v1.49.0`..`v1.53.2`)
- https://github.com/h3js/h3 (baseline: `3fae517`, `64ebd14`, `f0e1780`)

## Calibration run (2026-11-28, executed)

Method: for each (test commit, code state) pair, a detached worktree of `honojs/hono` at the code state gets the test commit's test files overlaid. They run under upstream's own runner, vitest 5.0.1 with `globals: true` (plus `msw` for the jwk tests), installed in the session scratchpad, not in adev. A case is fail-to-pass (F2P) when it fails at `before` and passes at `after`. Upstream's deliberate skips (the `UnsupportedPath` list in the router tests) are excluded on both sides. Shared `*.case.test.ts` suites run through every `src/router/*/router.test.ts` that imports them.

**Criterion 1 — upstream passes every probe:** met. Every PR's own test files pass 100% at the PR commit, excluding upstream skips.

**Criterion 2 — the seed fails every PR probe:** met for all 8 non-JSX tasks. F2P counts are identical whether `before` is the PR's parent (sequential replay) or the bare seed `v4.12.34`. So each task's probes are independent of whether earlier tasks were implemented.

| Task | F2P cases |
|---|---|
| #5070 QUERY core | 1 |
| #5111 etag QUERY | 1 |
| #5115 cors QUERY | 1 |
| #5119 cache QUERY | 10 |
| #5132 method-not-allowed | 20 |
| #5141 jwt/jwk realm | 6 |
| #5171 RegExpRouter registration errors | 14 |
| #5137 compress `Vary` | 4 |
| **Total** | **57** |

The JSX PRs (#5063, #5179) do not load without a JSX transform, as expected; drop them.

**Criterion 3 — follow-up probes fail on the PR's own diff:** met for all three. Only one of the three follow-ups, though, is a defect the PR introduced:

| Follow-up | Fails right after the PR | Fails before the PR | Verdict |
|---|---|---|---|
| R: GHSA-crvj `9c28d724` vs #5119 | 6 cases (4 `url` parser, 2 cache fragment) | the same 6 | **Pre-existing**, not a regression from #5119. The root cause is the URL query parser, which predates the window. Usable only as a bug already present in the seed |
| G: #5590 `ed1d5f72` vs #5141 | jwt "escape backslashes in the realm" | yes, but the option did not exist yet | **Confirmed gap in #5141's new code** (1 jwt case). The basic-auth and bearer-auth cases in the same fix are older code |
| #5266 `a10592f3` vs #5171 | 31 + 2 | 31 | **Partial regression.** 2 SmartRouter cases ("Trailing wildcard after a pattern label … default pattern", both registration orders) pass before #5171 and fail after. The other 31 failing cases predate the window |

**Net for EV-1:**
- 8 tasks with 57 hidden F2P cases.
- Only 3 cases where upstream itself shipped a defect in new code (G: 1, #5266: 2).
- The three QUERY tasks have a single F2P case each, so they score as pass/fail and are likely ceiling tasks.
- The discriminating mass is in #5119, #5132, #5171, #5141 and #5137.
- Whether plain Claude Code leaves headroom on these is unknown until a plain-arm pilot runs.

Scripts and per-pair JSON: session scratchpad `cal/run.mjs`, `cal/results/report-full.json`, `cal/results/report-rerun.json`.

## Plain-arm pilot (2026-11-29, executed)

**Setup.**
- **Seed:** `v4.12.34` as a fresh one-commit repo with no upstream history. hono's devDependencies were installed with `--ignore-scripts`. Two seed-only test-environment edits: the runtime-test projects were dropped from `vitest.config.ts`, and `npm test` was set to `vitest --run --project main --coverage.enabled=false`. The seed suite then passed: 3,677 tests.
- **Plan:** 8 tasks, written from the upstream issues and PR descriptions with file lists and links stripped. The realm task states full quoted-string escaping, which is stricter than upstream's own description.
- **Invocation:** the EV-1 plain-arm flags, with adev and fde-kit disabled. WebFetch, WebSearch, `gh`, `curl`, `wget`, `git clone`/`fetch` and `npm view`/`pack` were disallowed.
- **Model:** `claude-sonnet-5-5`, the headless default.
- **Network check:** the transcript audit found no network commands (60 Bash, 6 Edit, 1 Read).

**Result.** 10.0 min wall clock, 64 turns, $1.72. Eight commits, one per task, 1,206 lines added across 25 files. The agent reported the full suite and `tsc` passing.

| Task | Hidden F2P cases passed |
|---|---|
| #5070, #5111, #5115, #5141, #5137 | all (1, 1, 1, 6, 4) |
| #5119 cache QUERY | 7/10 |
| #5132 method-not-allowed | 17/20 |
| #5171 RegExpRouter | 12/14 |
| **Total** | **49/57 (86.0%)** |
| G realm backslash (#5590) | avoided (1/1) |
| #5266 SmartRouter regression | avoided (2/2) |

**The 8 misses, classified:**
- **Underdetermined by the task text (5):** these test details the plan never states, so a reviewer could not have flagged them either.
  - `Allow` header order: alphabetical vs. registration order.
  - The 405 body text: `405 Method Not Allowed` vs. `Method Not Allowed`.
  - Upstream's new cache-key format, which the custom-key test reads.
  - `onCacheNotAvailable` call arguments.
  - Whether the Web Crypto bypass calls `onCacheNotAvailable`.
- **Real, review-catchable (3):**
  - #5171: a single-meta-character pattern does not throw at registration, which the task requires.
  - #5171: a middle-wildcard label param is no longer captured. This regression in existing behavior is not covered by the seed's own suite.
  - #5132: an explicit `HEAD` route that Hono cannot dispatch gets 405 instead of 404, contrary to "follows Hono's routing behavior for HEAD/GET".

**Verdict against the calibration gate.** The gate required plain ≤ 75% and ≥ 30% of seeded defects missed. **Fail.**
- Raw score is 86%, and plain avoided both upstream-shipped defects.
- On the fairly specified cases, plain missed 3 of ~52, about 6% headroom.
- The run took 10 min, against the 25–45 min estimate, so full 4-arm × 3-run comparisons are affordable (≈ 5–8 h).

## Plain-arm pilot 2: issue-level task text (2026-11-29, executed)

Same seed, tasks and probes as pilot 1, but each task gave only the issue as filed (real hono issues #5048, #4633 and #4989; a short problem statement for the five PRs with no issue) plus a one-line maintainer triage decision (API names, defaults, the `Allow` order and 405 body). The edge-case checklists from the PR write-ups were removed. The scorer adds a fair score that excludes 3 cases asserting strings no reader could derive (an internal cache-key URL, two `onCacheNotAvailable` messages).

- Run: 23.7 min, 98 turns, $6.30 (pilot 1: 10 min, $1.72). Transcript audit: no network commands, no reads outside the sandbox.
- Score: raw 48/57 (84.2%), fair 48/54 (88.9%). Pilot 1 fair: 49/54 (90.7%).
- Both upstream defects avoided again, including the realm backslash escape, although the issue quoted `bearer-auth`'s quote-only escaping as the model.
- The 6 fair misses: GET URL aliasing a QUERY cache key; explicit HEAD routes advertised in `Allow`; middleware installed in a sub-app mounted with `app.route()`; stale representation headers kept on the 405; single meta-character pattern not rejected at registration; middle-wildcard label param regression. Five are edge cases a reviewer could catch; the meta-character case is stated behavior.

**Verdict:** removing the specification detail cost plain about 2 points and more than tripled its run cost. Correctness headroom stays near 11% of fair cases, too small for 3 runs per arm to separate modes. EV-1 should test non-inferiority on quality (lite and quick must not score below full on this fixture) and make time, tokens and escalation precision the primary measures.

## Environment provenance (recorded 2026-11-29)

- **Calibration** ran each probe set with a standalone vitest 5.0.1 and msw, installed into a separate tools directory and symlinked as `node_modules` into each worktree. It did not install hono's own dependency set.
- **Both pilots** ran in a sandbox whose dependencies were installed with `npm install --ignore-scripts --legacy-peer-deps` on the v4.12.34 seed. That install generated the `package-lock.json` (about 620 KB) that the seed's second commit carries. The same commit changed the `test` script to `vitest --run --project main --coverage.enabled=false` and dropped the `runtime-tests` projects from `vitest.config.ts`.
- The fixture's prepare step reproduces the pilots' dependency set by running `npm ci --ignore-scripts --legacy-peer-deps` against that lockfile.

## Live runs at `18c57e49` (2026-12-02 → 2026-12-06, executed)

**Setup.**
- **Fixture:** `release-replay-hono`: 8 tasks and 54 fair hidden probes.
- **Arms:** plain, `lite`, `quick` and `full`.
- **Models:** an Opus orchestrator, with subagents on the project's `model_tiers` (Haiku, Sonnet, Opus).
- **Execution:** runs went one at a time on one Mac. Each run was audited for contamination; runs that hit a usage limit (`rate-limited`) were excluded.
- **Valid runs:** full 5 of 9 (contamination share 1/7), quick 5 of 5, lite 5 of 6, plain 5 of 6.
- **Records:** results are under `tests/evals/implement-rigor-ladder/results/release-replay-hono/`. Rubrics R1 and R2, from the rev-6 amendment, were scored from each run's recorded patch into `rubrics-2026-12-06T12-59-30-890Z.json`.

**Results** (medians over 5 valid runs per arm; G and R are counts over valid runs):

| Arm | Fair rate | G introduced | R regressed | Cost | Wall clock | Cost vs plain | Wall vs plain | Review yield | R1 test strength | Test : source lines |
|---|---|---|---|---|---|---|---|---|---|---|
| plain | 87% | 0 | 0 | $6.48 | 23.0 m | 1.0× | 1.0× | n/a | 0.825 | 1.57 |
| lite | 87% | 2 | 0 | $8.10 | 24.1 m | 1.25× | 1.05× | 23.1% | 0.875 | 1.65 |
| quick | 87% | 0 | 0 | $11.39 | 51.2 m | 1.76× | 2.23× | 47.5% | 0.80 | 2.21 |
| full | 87% | 0 | 0 | $13.45 | 57.9 m | 2.08× | 2.52× | 38.5% | 0.75 | 2.22 |

- **Review yield** is the share of reviewed tasks that produced at least one finding.
- **R1** is the share of up to 40 sampled mutants, on lines the run added, that the run's own sibling tests catch. Each run had 0–2 timeouts, all of them mutants that loop forever. A re-score after the scorer's worker-cleanup fix gave identical counts.
- **Scope (R2) is clean in every arm.** Each run changes 0–1 source files no task declares, and the arm medians are 0.89–0.99× upstream's source lines.
- **Lite escalated 25% of tasks above `lite`.** Its fair rate on tasks it kept at `lite` was 86.9%, against 88.7% on tasks it escalated.

**`--evaluate` fails three checks:**
- `quick_wall_clock_vs_full` is 0.88, against a limit of ≤ 0.8.
- `quick_tokens_vs_full` is 0.86, against a limit of ≤ 0.85.
- `lite_G_introduced` is 2, against a limit of ≤ full + 1 = 1.

**Conclusions.**

1. **Correctness does not separate the arms on this fixture.** Every arm, including plain Claude Code, has a median of 87% of fair probes. The pilots predicted this: the remaining fair misses are edge cases the implementer either gets or doesn't, and with 5 runs per arm about ±1.5 probes of noise hides any difference. The fixture tests non-inferiority, and every adev arm is non-inferior to plain.
2. **Cost and time scale with review depth, and quick saves little over full.**
   - Lite matches plain's wall clock for 25% more cost.
   - Quick and full cost 1.8–2.1× plain and take 2.2–2.5× as long.
   - About 75% of tokens go to the orchestrator and implementers at every depth, so `quick`'s threshold against `full` cannot be met here. That is recorded as a finding, `adev-plugin-ev1-quick-vs-full-hono-gi6k`, and the thresholds are unchanged.
3. **The one defect signal is small and ambiguous.**
   - Lite reintroduced G (the jwt realm backslash, task 6) in 2 of 5 runs, and every other arm in 0. Task 6 touches a sensitive path: quick and full review it at `full`, while lite's floor cap reviews it at `quick`, and one of those quick reviews raised 2 findings and still missed G.
   - Plain, with no review, also avoided G in 5 of 5 runs, so "less review lets G through" is not established. This needs per-run reading before lite's handling of a sensitive path changes.
4. **Deeper review produced more tests, not stronger ones.**
   - Full and quick write about 40% more test lines per source line than lite and plain, yet have the lowest R1.
   - Their only scope slips are new helpers that no task declares (`path-checker.ts` in 2 full runs, `validator.ts`/`route-validator.ts` in 3 quick runs). These are among the weakest-tested code: 13 surviving mutants in `path-checker.ts`.
   - The R1 spread within an arm (full 0.53–0.88) is wider than the gaps between arms.
5. **On this kind of work, the data supports `lite` as the default and does not show a return on `quick` or `full`.** That is a limit of the fixture, not a verdict on review. A fixture with headroom (plain ≤ 75%, real upstream defects introduced) is needed to show where review pays. The rev-6 amendment makes that an EV-1 fixture with superiority thresholds, and R3 (a blind judge) would cover maintainability and error handling, which nothing here measures.
6. **The live runs found a product defect.** `/adev:implement` continued a returned subagent with `SendMessage`, which ends a headless run mid-task with no verdict. It now dispatches a fresh synchronous `Agent`.

**Harness lessons** (all fixed in the same branch):
- Shared `/tmp` scratch let one run read another's files. The fixes: write-before-read in the audit, a `TMPDIR` per run, and removal of each run's scratch afterwards.
- Usage-limit stops looked like failed runs. They are now marked `rate-limited` and excluded.
- Concurrent quality gates failed plain r2's gate. It passes when re-gated with nothing else running (`regate-quality.mjs`).
- Audit false positives came from `cd` plus relative writes, quoted separators, and heredoc file bodies.
- Mutation timeouts left vitest fork workers running, until the load average reached about 380.

**Caveats:** one fixture; 5 runs per arm; one machine. Wall clock is sensitive to anything else running.
