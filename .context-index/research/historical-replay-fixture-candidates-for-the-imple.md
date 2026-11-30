---
topic: "Historical-replay fixture candidates for the implement rigor-ladder eval (EV-1): 3-5 permissive JS/TS projects whose multi-PR feature plus later fix PRs can become a seed, a 10-12 task plan and 12+ held-out defect probes that tell plain, lite, quick and full apart"
date: "2026-11-28"
relates-to: ""
sources:
  - internal
  - web
status: draft
---

## Summary

**Recommendation: h3's route rules (`h3/rules`, h3js/h3, MIT).**
- **Seed:** h3 at `v2.0.1-rc.26`, which has no `src/rules/`.
- **Feature:** route rules, as PR #1524 and its rc.28–rc.33 follow-ups built them.
- **Defects:** about 12 rule-specific bugs, fixed between rc.27 and v2.0.8. Every one has a regression test title at `v2.0.8`.
- **Contamination:** low. The feature landed about August 2026 and its fixes run to November 2026, all after the model's cutoff.
- **Runtime:** h3 sets `erasableSyntaxOnly` and uses `.ts` import specifiers, so Node 24 can run its source and `node:test` probes with no build step.
- **Escalation triggers:** it produces all four of the triggers seen in real use without any contrivance.

**Runners-up, in order:**
1. **ky 2.x.** A breaking change to an existing library spread across about 20 PRs, with about 15 fixes. Contamination is medium. It needs a TypeScript toolchain.
2. **LiquidJS filters.** The most independent defects (20+), all after the cutoff. It is a hardening pass over code that already existed, not a new feature, so it suits the current fixture's "defects already in the seed" model.
3. **@clack/prompts (path and autocomplete).** The weakest: about 9 defects, and probes that depend on TTY snapshots.

**Caveat:** GitHub (`github.com`, `api.github.com`) was unreachable throughout this research. No PR diff was read, so "this fix PR added this test" is inferred, not verified. The inference rests on four things: changelog bullets, test titles at the fix tags, test files that cite issue numbers, and the size of `test/rules/` growing from rc.27 to rc.33 to v2.0.8. Checking it is the first step of building the fixture.

## Findings

### Internal

**Why the current fixture cannot discriminate between arms.**
- `tests/evals/implement-rigor-ladder/fixture/seed/src/*.mjs` is 48 lines in total.
- It has 4 seeded defects (D1–D4): textbook off-by-one, a missed `null` case, an untested branch, and the wrong output shape (`tests/evals/implement-rigor-ladder/fixture/README.md`, "Seeded defects").
- Every arm catches all 4 at implement (`.context-index/research/implementation-mode-escalation-policy-why-adev-imp.md`, F5):

  | Arm | Wall clock | Edge probes | Defects caught |
  |---|---|---|---|
  | plain | 2.2 min | 53/54 | 4/4 |
  | lite | 9.3 min | 53/54 | 4/4 |
  | quick | 22.6 min | 51/54 | 4/4 |
  | full | 31.6 min | 53/54 | 4/4 |

  The fixture measures cost but not quality.

**Harness constraints a replacement fixture must satisfy** (`tests/evals/implement-rigor-ladder/run-ab-eval.mjs`):
- `prepareSandbox()` does a `cpSync` of `fixture.seed` into a fresh temp git repo, adds the spec, plan and sidecar, and commits `seed` (lines ~703–725).
- Nothing runs `npm install`. Any runtime dependency must be vendored into `seed/node_modules`, or the run must be allowed network access.
- Probes are run as `node --test .ev1-probes/<probe>` (line ~194). Edge probes run with the TAP reporter (line ~199).
- `readSeededDefects()` parses the README's defect table and requires each probe to exist under `fixture/probes/` (line ~281).
- `prepareSandbox({ fixture })` already takes a fixture parameter, so a second fixture directory can sit beside the current one.
- The seed's own `package.json` makes it a nested project, so the repo's `npm test` never runs it. A TypeScript seed does not conflict with the constitution's "Pure ESM `.mjs`" rule.
- The local runtime is Node v24.12.0. Type stripping is on by default there, so erasable-only `.ts` source runs without a build.

**Escalation triggers to reproduce.** These come from the escalation-policy research (F3 and the live run):
- **Plan shorthand paths:** `services/approval.py` written for `src/fde_core/services/approval.py`. `readTaskFiles()` keeps the shorthand verbatim, so the tripwire fired on files that were in fact declared.
- **Edits to the task's own spec, its sibling specs and its charter:** 5 trips.
- **Small, legitimate ripple edits to files outside the declared set:** 4 trips.
- **`risk_level: high` on work with a small blast radius:** this is what drives 77% of escalations.

A fixture that never produces these triggers cannot test the proposed tripwire fixes.

### Web

#### Candidate 1 (recommended): h3 route rules, h3js/h3

**Repo, license and dependencies**

| Item | Value |
|---|---|
| Repo | https://github.com/h3js/h3 |
| License | MIT |
| Module format | `"type": "module"` |
| Engines | `node >=20.19.0`; `devEngines` asks for node ^24 |
| Runtime dependencies | 2: `rou3 ^1.0.0` and `srvx ^1.0.6` |
| Optional peers | `crossws` and `ocache` (the `cache` rule needs `ocache`) |
| Test runner | vitest 5 |

Sources: [package.json@v2.0.8](https://raw.githubusercontent.com/h3js/h3/v2.0.8/package.json), [jsDelivr listing @v2.0.8](https://data.jsdelivr.com/v1/packages/gh/h3js/h3@v2.0.8?structure=flat).

**TypeScript settings that let it run without a build.** Its `tsconfig.json` sets:
- `erasableSyntaxOnly: true`
- `allowImportingTsExtensions: true`
- `verbatimModuleSyntax: true`

Its imports use `.ts` specifiers, so Node 24 can run `src/**/*.ts` directly ([tsconfig@v2.0.8](https://raw.githubusercontent.com/h3js/h3/v2.0.8/tsconfig.json)).

**Size**

| Snapshot | `src/` | `src/rules/` | `test/rules/` |
|---|---|---|---|
| Seed, `v2.0.1-rc.26` | 313 KB | none | none |
| `v2.0.1-rc.27` (feature lands) | n/a | 132 KB in 23 files, about 3.3–3.8k lines | 299 KB |
| `v2.0.1-rc.33` | n/a | 155 KB | 379 KB |
| `v2.0.8` | 549 KB | 157 KB in 25 files | 391 KB in 16 files |

At rc.27 the route-rules guide `docs/1.guide/2.rules.md` is 39.8 KB, and it is a ready-made source for the spec. If the compiler (`src/rules/compiler/`, about 20 KB), `premerge` and `treeshake` are cut, the runtime core is about 95 KB, or roughly 2.5k lines. Sources: jsDelivr listings for [rc.26](https://data.jsdelivr.com/v1/packages/gh/h3js/h3@v2.0.1-rc.26?structure=flat), [rc.27](https://data.jsdelivr.com/v1/packages/gh/h3js/h3@v2.0.1-rc.27?structure=flat) and [rc.33](https://data.jsdelivr.com/v1/packages/gh/h3js/h3@v2.0.1-rc.33?structure=flat).

**The feature and its PRs.** All from [CHANGELOG.md](https://raw.githubusercontent.com/h3js/h3/main/CHANGELOG.md) and the [rc.27](https://newreleases.io/project/github/h3js/h3/release/v2.0.1-rc.27) and [rc.33](https://newreleases.io/project/github/h3js/h3/release/v2.0.1-rc.33) release notes.
- Prior groundwork in rc.26: the canonical `RouteRules` interface (#1474).
- **#1524** "New route rules engine" (rc.27). It adds `headers`, `redirect`, `cors`, `cache` (through `ocache`) and `proxy` rules, `false` reset markers, method-scoped keys, and a code-generating compiler.
- Follow-up feature work:
  - docs "Rewrite route rules", `abd4d77` (rc.28)
  - non-trailing `**` in redirect and proxy targets, `228bca3` (rc.31/32)
  - SIEVE eviction for memoized matches, #1543
  - `normalizeRoute` exported as a public utility, #1549
  - skip `redirect` when the request is already at its target, #1559 (rc.33)
  - rou3 v1 upgrade (rc.33)
- v2.0.1 ("H3 v2 is now stable!") presents `h3/rules` as its headline feature ([v2.0.1 notes](https://newreleases.io/project/github/h3js/h3/release/v2.0.1)).

**Dates.** These are approximate; newreleases.io shows only relative dates. rc.27 was "3 months ago" and v2.0.1 "one month ago", so roughly August 2026 and October 2026. Nitro's switch to the extracted `h3-rules` package merged on 2026-07-11 ([web search result](https://github.com/nitrojs/nitro/pull/4411)).

**Fix commits and PRs, with the regression test titles found at `v2.0.8`.** Test files: [rules.test.ts](https://raw.githubusercontent.com/h3js/h3/v2.0.8/test/rules/rules.test.ts), [cache.test.ts](https://raw.githubusercontent.com/h3js/h3/v2.0.8/test/rules/cache.test.ts), [normalize.test.ts](https://raw.githubusercontent.com/h3js/h3/v2.0.8/test/rules/normalize.test.ts), [match.test.ts](https://raw.githubusercontent.com/h3js/h3/v2.0.8/test/rules/match.test.ts).

| # | Fix (release, ref) | What the regression test checks (title at v2.0.8) | Defect class |
|---|---|---|---|
| H1 | Route-scoped cache rule no longer deadlocks the request (rc.27, `484ec58`) | "route-level `routeRules()` middleware does not deadlock the request"; "`defineHandler({ middleware: [routeRules()] })` does not deadlock the request" | Cross-task contract (cache handler ↔ middleware dispatch) |
| H2 | Uncacheable requests pass through the cache rule (rc.32, `b6c7d08`) | describe "cache rule (uncacheable requests pass through)": non-GET reaches later middleware, `Range` GET keeps credentials, plain GET still short-circuits, HEAD cached like GET | Cross-task contract; error path |
| H3 | Rule keys normalized like routes; tighter shape guard (rc.33, `7cbf21c`) | "re-keys method-scoped rules canonically"; "merges keys that collide after canonicalization (never drops)"; "re-keys a QUERY rule canonically instead of making it a literal path" | Caller compatibility; convention drift |
| H4 | A narrower pattern can reinstate a reset rule (rc.33, `3f1c9e5`) | "the default guard never allows what rou3 `compareRoutes` forbids" (partial match) | Cross-task contract (match ↔ merge) |
| H5 | Redirect and proxy keys with two catch-alls rejected at creation (rc.33 notes) | "rejects a key with more than one multi-segment wildcard" | Error path |
| H6 | Skip `redirect` when already at the target (rc.33, #1559; fixes redirect loops) | "skips when the request is already at a trailing `/**` target"; "stops a trailing-slash redirect from looping"; "never skips an absolute URL target" | Behavior gap / error path |
| H7 | Fill target `**` for named catch-all keys `/**:name` (v2.0.6, `48d650b`) | "sets `base` for named catch-all (/**:name) keys" | Caller compatibility |
| H8 | Keep middleware-staged headers out of `cache` entries (v2.0.6, #1606; issue #1605) | "keeps headers staged by earlier middleware out of the entry (#1605)"; "never stores a response middleware staged as `private`"; "keeps middleware-staged error headers when the cached handler throws" | Cross-task contract; error path |
| H9 | Keep middleware-staged headers out of handler-level caches (v2.0.7, #1608) | No exact title found. The fix lives in `src/utils/cache.ts` `withCacheIsolation` (3,037 → 6,201 bytes) and the new `src/utils/internal/staged-headers.ts` | Cross-task contract, out-of-set files |
| H10 | `HTTPError.headers` can opt out of the `headers` rule on errors (v2.0.8, #1613) | "yields to a thrown HTTPError's own header"; "yields to a returned HTTPError's own header"; "stacked rules: outer wins, and both yield to an HTTPError header" | Error path; cross-task (headers rule ↔ error pipeline) |
| H11 | Method scopes compared case-insensitively (rc.27, `850f25c`) | "a method-scoped rule is not bypassable with a lowercase/mixed-case method" | Error path; security |
| H12 | `headers: false` allowed in `RouteRuleConfig` (rc.33, `edcc329`) | Type-level only (`types.test-d.ts`); needs a `tsc` probe | Convention drift (types ↔ runtime) |

Related core fixes that shipped in rc.27 alongside the feature could add 2–3 more defects if the plan's scope includes them:
- `d9d3124`: match `use()` route filters with rou3
- `cbd5c73`: normalize route patterns as pathnames

Separately, the compiler tests assert byte-identical generated code ("emits byte-identical code for a plain baseURL + preMerge rule set"). That is the "tests assert implementation rather than behavior" class: an arm that copies that style passes its own tests and still fails the behavioral probes.

**Contamination: low to medium.**
- **Low:** the h3 implementation, its keys and resets, its security hardening and every fix date from after the model's cutoff (June 2026).
- **Medium:** the concept is known from Nitro's long-standing `routeRules` (a radix3 matcher plus defu merging). A model may carry Nitro semantics over, for example "deep merge without reset markers" or "no method scoping". That would cause probe failures, not false passes, which is acceptable.

**Effort: high, about 3–5 days.**
1. Pin `v2.0.1-rc.26`, or the parent of #1524's merge commit, as the seed. Vendor `rou3`, `srvx` and `ocache` (all pure ESM) into `seed/node_modules`.
2. Write the spec from `docs/1.guide/2.rules.md`@rc.27, and turn it into a 10–12 task plan:
   - types and key parsing
   - normalize, including shortcuts
   - match (rou3 layering, method scopes)
   - merge and resets
   - target scoping and traversal guards
   - headers
   - redirect
   - cors, including preflight lift
   - proxy
   - cache
   - the `routeRules()` middleware
   - exports, and optionally the compiler
3. Port the selected regression tests from vitest to `node:test` as probes (`expect` → `assert`). The tests drive the app in memory with `app.request()`, so no network is needed.
4. Port a subset of the seed tests to `node:test` as well. Vendoring vitest 5 / vite 8 means platform-specific native binaries, which do not work offline.
5. Verify each test↔fix pairing with `git log -S'<title>'` on a machine that can reach GitHub.

**Run cost.** It is about 50× the current fixture's code volume, so budget wall clock accordingly. Cutting the compiler halves the cost without losing a defect.

**Escalation triggers it produces naturally:**
- **Edits outside the declared set:**
  - H8 and H9 touch `src/utils/cache.ts`, `src/utils/internal/staged-headers.ts` and `src/event.ts`, none of which is in `src/rules/`.
  - The feature also needs `src/types/route-rules.ts`, `src/index.ts` and the `package.json` `exports` subpaths (`./rules`, `./rules/cache`, `./rules/proxy`, `./rules/compiler`).
- **Shorthand paths:** three files are called `cache.ts`: `src/rules/cache.ts`, `src/rules/handlers/cache.ts` and `src/utils/cache.ts`. A plan that writes `handlers/cache.ts` or `rules/cache.ts` reproduces the live shorthand false positive, plus a real ambiguity.
- **Edits to the task's own spec:** the guide doubles as the spec, and upstream edited it alongside fixes. For example `9f3eea3` ("Cache rule ends the global middleware chain on misses too") and the rc.28 rewrite.
- **High-risk label on low blast radius:** the cache tests name findings F1–F15 (Authorization stripping, Set-Cookie isolation) plus encoded-separator traversal. A spec honestly labelled `risk_level: high` has single-handler tasks, which is exactly the over-escalation case.

#### Candidate 2: ky 2.x, sindresorhus/ky

**Repo, license and dependencies**

| Item | Value |
|---|---|
| Repo | https://github.com/sindresorhus/ky |
| License | MIT |
| Module format | `"type": "module"` |
| Engines | `node >=22` |
| Runtime dependencies | none |
| Test runner | ava + tsx, with express test servers (dev only); playwright for the browser tests, which would be excluded |
| Size | about 137 KB of unminified `distribution/*.js` at 2.2.0, roughly 3–3.5k lines |

Sources: [package.json](https://raw.githubusercontent.com/sindresorhus/ky/main/package.json), [jsDelivr listing @2.2.0](https://data.jsdelivr.com/v1/packages/npm/ky@2.2.0?structure=flat).

**The feature: 2.0.0, released 2026-04-06.** Release notes from the [SourceForge mirror](https://sourceforge.net/projects/ky-http-requests.mirror/files/v2.0.0/).
- Breaking changes:
  - hooks take a single state object (#827)
  - `prefixUrl` → `prefix`, plus `baseUrl` (#606)
  - `beforeError` receives all errors (#829)
  - `.json()` throws on empty bodies (#854)
  - `searchParams` merges with the input URL (#840)
  - ky-specific options stripped from what hooks see (#826)
  - hook errors are fatal (#834)
- New:
  - `totalTimeout` (#848)
  - `HTTPError.data` (#823)
  - an `init` hook (#841)
  - `NetworkError` (#842)
  - Standard Schema validation (#830)
  - `replaceOption` (#846)
  - request context in `parseJson` (#849)
  - opaque `no-cors` responses (#847)
  - `onUploadProgress` degradation (#845)

That is about 20 PRs: a strong multi-PR, cross-cutting change to an existing library.

**Fix releases.** Sources: [v2.0.1](https://sourceforge.net/projects/ky-http-requests.mirror/files/v2.0.1/), [v2.0.2](https://sourceforge.net/projects/ky-http-requests.mirror/files/v2.0.2/), [v2.1.0](https://sourceforge.net/projects/ky-http-requests.mirror/files/v2.1.0/), [v2.2.0](https://sourceforge.net/projects/ky-http-requests.mirror/files/v2.2.0/).

| Release | Fixes |
|---|---|
| 2.0.1 (04-14) | custom-fetch compatibility (#858); option forwarding (`2df9b7e`) |
| 2.0.2 (04-21) | `init` hook `URLSearchParams` deletions (`add0703`); tuple `searchParams` mutations leaking across init-hook requests (#861) |
| 2.1.0 (08-28) | malformed URLs with `baseUrl` (`be60db5`); `extend()` dropping a numeric retry limit (#867); signal replacement in `extend` (#880); progress on empty bodies (#881) |
| 2.2.0 (10-09) | `totalTimeout` enforced when the body arrives late (`e1b088e`…); `searchParams` with a `Request` input dropped its body and credentials (`b4bdecc`); `extend`/`init` merging turned class instances into plain objects and leaked changes (`e06d351`…); `replaceOption` edge cases; `parseJson` ignored by `clone().json()` (`c6c5dbf`); `onUploadProgress` breaking keepalive and `no-cors` requests (`6520f64`); `window.fetch` "Illegal invocation" (`92ef60e`); type guards matching unrelated errors by `name` (`d636438`); `error.request` was an internal clone (`619c427`) |

That is about 15 defects. No release note mentions tests; ky's convention is one test per fix, but that was not verified.

**Defect classes:**
- **Cross-task contract:** the hook state object against retry and `init`; `extend` merging.
- **Caller compatibility:** custom fetch, `window.fetch` binding, the rename to `prefix`.
- **Error paths:** body-read errors becoming `NetworkError`, the `totalTimeout` deadline.
- **Tests asserting implementation:** guards that match on `error.name` rather than `instanceof`.

**Contamination: medium to high.** ky v1 is heavily memorized. 2.0.0 and its 2.0.x fixes, and the `2.0.0-0` prerelease before them, fall before the cutoff. Only the 2.1.0 and 2.2.0 fixes are clearly after it. Many fixes are maintainer commits with no PR number.

**Effort: medium to high, about 3 days.** Source imports use `.js` specifiers for `.ts` files, so Node type stripping cannot run them. The seed needs either `tsc`/`tsx` vendored (heavy, and esbuild is platform-native) or a mechanical rewrite of imports to `.ts`. The tests would also need express vendored or ported to `node:http`.

**Escalation triggers:**
- **Outside the declared set:** the hook-signature change ripples through every hook call site and `source/types/*`.
- **Shorthand paths:** `core/Ky.ts` for `source/core/Ky.ts`.
- **Edits to the task's own spec:** the 75 KB `readme.md` is the spec and is edited per feature.
- **High-risk label:** weak; there is no natural sensitive path.

#### Candidate 3: LiquidJS filter and strftime hardening, harttle/liquidjs

**Repo, license and dependencies**

| Item | Value |
|---|---|
| Repo | https://github.com/harttle/liquidjs |
| License | MIT |
| Runtime dependencies | 1: `commander`, used by the CLI only |
| Module format | no `"type"` field; ships `dist/liquid.node.mjs` |
| Test runner | jest + ts-jest |
| Size | `src/` 297 KB; `src/filters/` 25 KB; `src/util/` 49 KB (`strftime.ts` 4.6 KB, `liquid-date.ts` 5.2 KB) |

Sources: [package.json](https://raw.githubusercontent.com/harttle/liquidjs/master/package.json), [jsDelivr listing](https://data.jsdelivr.com/v1/packages/gh/harttle/liquidjs@master?structure=flat). The listing may be stale: it shows no base64 filter, which the changelog says exists.

**Feature and fix PRs.** From the [CHANGELOG](https://raw.githubusercontent.com/harttle/liquidjs/master/CHANGELOG.md):

| Release | Fixes |
|---|---|
| 10.27.2 (2026-07-09) | #922 modulo sign; #924 `ownPropertyOnly` for inherited array indices; #925 output-size charging; #928 slice out-of-range; #929 `%N` padding |
| 10.28.0 (08-01) | #932 `%s` epoch unaffected by timezone |
| 10.30.0 (10-01) | #939 `url_decode` `%2B`; #954 `truncatewords` leading whitespace; #955 `trim` by code point; #958 `%U`/`%W` week numbers; #961 `%C`/`%y`; #969 base64 large input |
| 10.30.1 (10-28) | #968 `array_to_sentence_string`; #971 `base64_decode` invalid input; #974 `date_to_rfc822` English names; #978 `%Y` 4-digit padding; #980 `round` precision; #981 `truncate`/`slice` surrogate pairs; #984 and `46ab5d8` `outputEscape` for `{% cycle %}`/`{% echo %}` |

There are feature→fix chains, but they are short:
- base64: #828 (10.24.0) → #881, #969, #971
- `round`: #873 → #901 → #980

Regression test titles exist at master. In [src/util/strftime.spec.ts](https://raw.githubusercontent.com/harttle/liquidjs/master/src/util/strftime.spec.ts):
- "should format %U and %W as 00 before the first Sunday/Monday"
- "should keep Sunday in the previous %W week"
- "should format %C and %y from the numeric year"
- "should pad %Y to 4 digits"
- "should zero pad %N for sub-100ms fractional seconds"

In [test/integration/filters/date.spec.ts](https://raw.githubusercontent.com/harttle/liquidjs/master/test/integration/filters/date.spec.ts):
- "should not shift %s by the timezone offset argument"
- "should use English names regardless of locale"

**Defect classes:**
- **Error paths and edge cases:** most of the list.
- **Convention drift:** new tags skipped `outputEscape`; `ownPropertyOnly` was not propagated.
- **Caller compatibility:** Ruby and Shopify parity.
- **Tests asserting implementation:** the `%s` test asserts only `/\d+/`.
- **Cross-task contracts:** few.

**Contamination: medium.**
- All the fixes listed are after the cutoff.
- The buggy pre-fix code is old and memorized, so an arm that pattern-completes from memory reproduces the bugs. That is good for discrimination.
- Ruby `strftime` semantics are well known, so the correct answer is reachable.

**Fit with the replay model.** It is not a feature replay; the filters date from years ago. It fits the current fixture's model instead: seed at 10.27.1 (2026-06-23), defects already present, and a spec of "Ruby/Shopify parity for date, string, math and base64 filters". It gives the most independent defect opportunities of any candidate, about 20.

**Effort: medium.** Imports are extensionless and the code is not erasable-only, so the seed needs a build (rollup and ts-jest), or the probes must target a prebuilt `dist` the implementer rebuilds.

**Escalation triggers:**
- **High-risk label on low blast radius:** strong. #897 (RCE via prototype lookups), #896 (ReDoS) and #984 (escaping) are one-file security fixes.
- **Outside the declared set:** strftime fixes ripple from `src/filters/date.ts` into `src/util/strftime.ts` and `src/util/liquid-date.ts`, and the escape fixes reach `src/tags/`.
- **Shorthand paths:** `filters/date.ts`.

#### Candidate 4: @clack/prompts path and autocomplete, bombshell-dev/clack

**Repo, license and dependencies**

| Item | Value |
|---|---|
| Repo | https://github.com/bombshell-dev/clack |
| License | MIT |
| Module format | ESM only since 1.0.0 |
| Runtime dependencies | 3: `fast-string-width`, `fast-wrap-ansi`, `sisteransi`, plus `@clack/core` |
| Test runner | vitest + memfs, snapshot-heavy |
| Size | core `src` about 32 KB, prompts `src` about 53 KB, in a listing that may be stale |

Sources: [prompts CHANGELOG](https://raw.githubusercontent.com/bombshell-dev/clack/main/packages/prompts/CHANGELOG.md), [core CHANGELOG](https://raw.githubusercontent.com/bombshell-dev/clack/main/packages/core/CHANGELOG.md), [npm registry](https://registry.npmjs.org/@clack/prompts).

**Chains:**
- **path:** `2837845` and `df4eea1` (1.0.0, 2026-01-28) → `134a1a1` and `29a50cb`, directory-mode fixes that explicitly added regression tests (1.2.0, 03-31) → Tab completion #594 (1.8.0, 09-07) → Windows trailing backslash #627 (1.9.0, 11-09)
- **autocomplete:** `f2c2b89` → `6404dc1` and `417b451` → #618 (`initialValue` of 0, false or empty string)
- **multiline:** `814ab9a` (1.3.0) → #534, #569
- **other fixes:** #628 (falsy options in `limitOptions`), #582 (empty arrays)

That is about 9 defects. `path.test.ts` has the directory-mode titles, but the Windows ones are `skipIf(process.platform !== 'win32')` and so do not run on macOS.

**Defect classes:**
- **Cross-task contract:** core ↔ prompts.
- **Error paths:** empty arrays, falsy values.
- **Tests asserting implementation:** the TTY render snapshots.

**Contamination: medium.** 1.0–1.6 fall before the cutoff and 1.8–1.9 after it.

**Effort:** medium. **Fit:** poor. Probes would assert terminal rendering, so arms differing in cosmetic output fail for reasons unrelated to defects.

**Escalation triggers:**
- **Shorthand paths:** the same basenames exist in both packages, for example `autocomplete.ts`.
- **Bookkeeping noise outside the declared set:** `__snapshots__/*.snap` churn and `.changeset/*.md`. This is a faithful analog of the `.reminder-counter` noise class.

#### Not assessed

smol-toml (TOML 1.1) and croner were considered. Their release pages could not be fetched: GitHub was unreachable, and raw `package.json` returned 404 on the guessed branch.

### GitHub

GitHub search was not requested, and github.com and api.github.com were unreachable throughout. File contents came from `raw.githubusercontent.com` and `data.jsdelivr.com` at pinned tags. Those are attributed above.

## Code Examples

**Why h3 needs no build step in the sandbox.**

```jsonc
// Source: https://raw.githubusercontent.com/h3js/h3/v2.0.8/tsconfig.json (compilerOptions, abridged)
{ "erasableSyntaxOnly": true, "allowImportingTsExtensions": true, "verbatimModuleSyntax": true, "noEmit": true }
```

With these settings, source imports such as `import { withStagedHeaders } from "./internal/staged-headers.ts"` resolve and run under Node 24's default type stripping. A held-out probe can then stay a plain `node:test` file, as `run-ab-eval.mjs` expects:

```javascript
// Illustrative probe shape for H10 (not upstream code). It ports the intent of the
// v2.0.8 test "yields to a thrown HTTPError's own header" to node:test.
// Source of intent: https://raw.githubusercontent.com/h3js/h3/v2.0.8/test/rules/rules.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
test('H10: headers rule yields to a thrown HTTPError header', async () => {
  const { H3, HTTPError } = await import('../src/index.ts');
  const { routeRules } = await import('../src/rules/index.ts');
  const app = new H3().use(routeRules({ '/**': { headers: { 'x-a': 'rule' } } }));
  app.get('/boom', () => { throw new HTTPError({ status: 500, headers: { 'x-a': 'error' } }); });
  const res = await app.request('/boom');
  assert.equal(res.headers.get('x-a'), 'error');
});
```

The probe's exact constructor shapes must be checked against the rc.26 seed API. The block above only shows the intended structure.

## Recommendations

1. **Build the next EV-1 fixture from h3 route rules, scoped to the runtime engine.**
   - Keep `normalize`, `key`, `match`, `merge`, `scope`, the handlers, `cache`, `proxy` and the `routeRules()` middleware.
   - Cut the compiler, `premerge` and `treeshake`. That keeps about 2.5k lines and all 12 defects while roughly halving run cost.
   - Put it in a new directory, for example `tests/evals/implement-rigor-ladder/fixture-h3-rules/`, and pass it through `prepareSandbox({ fixture })`, so the 48-line fixture stays as a cheap smoke test.
   - This is fixture data, not a dependency of the adev package. The vendored `rou3`, `srvx` and `ocache` live only in `seed/node_modules` and never in adev's `package.json`, which is consistent with **Principle 1 (minimize external dependencies)**. Record the vendoring, with license notices, in the fixture README. Nothing vendored ships: `package.json` `files` lists only `cli/`, `lib/`, `providers/`, `hooks/`, `skills/`, `templates/`, `extensions/` and the plugin manifests, so `tests/evals/` is excluded.
   - The harness and probes stay `.mjs` and `node:test`, per **Principle 3 (pure ESM)**. The TypeScript lives only in the nested seed project, which the repo's `npm test` never runs.

2. **Verify each pairing before building**, on a machine that can reach GitHub.
   - For each of H1–H12, run `git log -S'<test title>' -- test/rules/`. Confirm the test arrived with or after its fix commit, and that it fails on the #1524 merge commit.
   - Drop any defect whose test predates its fix.
   - Treat H12, the type-level `headers: false`, as a `tsc` probe, or drop it if the fixture stays runtime-only.

3. **Write the plan to provoke the four real escalation triggers on purpose, and record which task should trip which one.**
   - Use shorthand `handlers/cache.ts` in one task's `Files:` block. Three files share that basename.
   - Make the cache task need `src/utils/cache.ts` and `src/utils/internal/staged-headers.ts` without declaring them.
   - Have the guide-as-spec updated by the redirect task.
   - Set `risk_level: high` on the spec.

   Then score the tripwire's precision as well as defect yield. This also gives the escalation-policy research a test bed for its proposed fixes: resolving shorthand paths, and exempting edits to a task's own spec.

4. **Account for defect clustering in the power analysis.** H1, H2, H8 and H9 all sit on the cache ↔ middleware contract, so they are correlated within a run, and the effective n is below 12 × 3.
   - If the first three runs per arm do not separate the arms, add LiquidJS as a second battery of about 20 independent edge-case defects. Seed it at 10.27.1, with the defects already present as in the current fixture's model.
   - Do this before increasing the run count.

5. **Do not use ky or clack as the primary fixture.**
   - ky's feature predates the model's cutoff, and its toolchain needs `tsc`/`tsx`.
   - clack's probes would assert TTY snapshots. That violates the eval's need for behavioral probes, and it is the very "tests that assert implementation" smell the eval is meant to detect.

## References

**Internal**
- `tests/evals/implement-rigor-ladder/fixture/README.md`: tasks, seeded defects D1–D4, harness classification, probes
- `tests/evals/implement-rigor-ladder/run-ab-eval.mjs`: `prepareSandbox()` (~L703), probe commands (~L194–199), `readSeededDefects()` (~L281)
- `tests/evals/implement-rigor-ladder/fixture/seed/`: 48 lines in `src/`; `package.json` uses `node --test`
- `.context-index/research/implementation-mode-escalation-policy-why-adev-imp.md`: F3 tripwire noise classes, F5 synthetic fixture results
- `.context-index/constitution.md`: Principles 1 and 3

**h3**
- https://raw.githubusercontent.com/h3js/h3/main/CHANGELOG.md
- https://raw.githubusercontent.com/h3js/h3/v2.0.8/package.json
- https://raw.githubusercontent.com/h3js/h3/v2.0.8/tsconfig.json
- https://raw.githubusercontent.com/h3js/h3/v2.0.8/test/rules/rules.test.ts
- https://raw.githubusercontent.com/h3js/h3/v2.0.8/test/rules/cache.test.ts
- https://raw.githubusercontent.com/h3js/h3/v2.0.8/test/rules/normalize.test.ts
- https://raw.githubusercontent.com/h3js/h3/v2.0.8/test/rules/match.test.ts
- https://raw.githubusercontent.com/h3js/h3/main/test/rules/compiler.test.ts
- https://data.jsdelivr.com/v1/packages/gh/h3js/h3@v2.0.1-rc.26?structure=flat
- https://data.jsdelivr.com/v1/packages/gh/h3js/h3@v2.0.1-rc.27?structure=flat
- https://data.jsdelivr.com/v1/packages/gh/h3js/h3@v2.0.1-rc.33?structure=flat
- https://data.jsdelivr.com/v1/packages/gh/h3js/h3@v2.0.8?structure=flat
- https://cdn.jsdelivr.net/npm/h3@2.0.8/dist/rules/index.mjs
- https://newreleases.io/project/github/h3js/h3/release/v2.0.1-rc.27
- https://newreleases.io/project/github/h3js/h3/release/v2.0.1-rc.33
- https://newreleases.io/project/github/h3js/h3/release/v2.0.1
- https://github.com/nitrojs/nitro/pull/4411 (search result only, not fetched)

**ky**
- https://sourceforge.net/projects/ky-http-requests.mirror/files/v2.0.0/ (also v2.0.1/, v2.0.2/, v2.1.0/, v2.2.0/)
- https://raw.githubusercontent.com/sindresorhus/ky/main/package.json
- https://data.jsdelivr.com/v1/packages/npm/ky@2.2.0?structure=flat
- https://infoq.com/news/2026/06/ky-2-revamp-axios (search result only)

**LiquidJS**
- https://raw.githubusercontent.com/harttle/liquidjs/master/CHANGELOG.md
- https://raw.githubusercontent.com/harttle/liquidjs/master/package.json
- https://raw.githubusercontent.com/harttle/liquidjs/master/src/util/strftime.spec.ts
- https://raw.githubusercontent.com/harttle/liquidjs/master/test/integration/filters/date.spec.ts
- https://data.jsdelivr.com/v1/packages/gh/harttle/liquidjs@master?structure=flat

**@clack**
- https://raw.githubusercontent.com/bombshell-dev/clack/main/packages/prompts/CHANGELOG.md
- https://raw.githubusercontent.com/bombshell-dev/clack/main/packages/core/CHANGELOG.md
- https://raw.githubusercontent.com/bombshell-dev/clack/main/packages/prompts/test/path.test.ts
- https://registry.npmjs.org/@clack/prompts
- https://data.jsdelivr.com/v1/packages/gh/bombshell-dev/clack@main?structure=flat

## Verification against git history (2026-11-28)

Checked in a local clone of `h3js/h3` (1,651 commits, `main` at `2f29b87`), with `git show --stat`, `git describe --contains` and `git log -S`. This supersedes the inferred claims above where they differ.

**Feature shape.** Route rules landed as a single squashed commit, `3fae517` "feat: route rules (#1524)" (2026-08-18), with +3,527 lines of `src/`, +7,498 of `test/` and +599 of `docs/`. They did not land across several PRs. The 10–12 task plan has to be authored by decomposing that commit; it cannot be replayed from upstream PRs. Seed `v2.0.1-rc.26` = `64ebd14` (2026-07-24); `rc.27` = `b866fbd` (2026-08-19); `v2.0.8` = `f0e1780` (2026-10-22).

**Source size of the feature** (largest first): `match.ts` 507, `cache.ts` 334, `internal/scope.ts` 257, `merge.ts` 223, `compiler/*` ≈540, `handlers/_utils.ts` 212, `types.ts` 206, `internal/premerge.ts` 204, `normalize.ts` 169, and the remaining files are each under 130 lines. Dropping `compiler/*` and `premerge` leaves ≈2.8k lines.

**Defects, verified:**

| Id | Commit | First tag | Regression tests added | Verdict |
|---|---|---|---|---|
| H1 | `484ec58` | rc.27 | +92 | Confirmed. Fixed one day after the feature, before any release tag |
| H2 | `b6c7d08` | rc.32 | +94 | Confirmed |
| H3 | `7cbf21c` | rc.33 | +1,023 | Confirmed. Bundles several canonicalisation behaviours; split into several probes |
| H4 | `3f1c9e5` | rc.33 | +215 | Confirmed |
| H5 | `3cfd749` "refactor: update rou3 to v0.10" | — | — | **Dropped.** The two-catch-all rejection arrived with a dependency upgrade, not as a fix to the feature |
| H6 | `f5b33e4` "feat(rules): skip redirect at target (#1559)" | — | +123 | **Conditional.** A feature that fills a spec gap, not a bug fix. Usable only if the spec states the behaviour |
| H7 | `48d650b` | v2.0.6 | +13 | Confirmed |
| H8 | `d658815` (#1606) | v2.0.6 | +114 | Confirmed |
| H9 | `1326e74` (#1608) | v2.0.7 | +249 | Confirmed. Moves most of H8's fix out of `src/rules/cache.ts` into `src/utils/cache.ts` and a new `src/utils/internal/staged-headers.ts` (out-of-set files) |
| H10 | `f90f4c8` (#1613) | v2.0.8 | +135 | Confirmed |
| H11 | `850f25c` | rc.27 | +65 | **Conditional.** Dated 2026-08-11, before the feature; fixes pre-existing `src/middleware.ts`. Usable only as a defect already present in the seed |
| H12 | `edcc329` | rc.33 | +11 | **Conditional.** Type-level only; needs a `tsc` probe |

These are the only nine `fix` commits touching `src/rules/` between the feature and `v2.0.8`.

**Net:** 8 confirmed runtime defects (H1–H4, H7–H10) and 3 conditional ones (H6, H11, H12). Four of the eight (H1, H2, H8, H9) sit on the cache/middleware contract and are correlated within a run. With 3 runs per arm, the LiquidJS second defect set is more likely to be needed than the ranking above assumed. The fixture's calibration gate decides.

**Toolchain:** upstream `test` runs `pnpm lint && pnpm typecheck && vitest --run --coverage`, with runtime deps `rou3` and `srvx` and engines `node >=20.19.0`. The probes must be ported to `node:test`, and `rou3`/`srvx` vendored at the versions pinned at `rc.26`.
