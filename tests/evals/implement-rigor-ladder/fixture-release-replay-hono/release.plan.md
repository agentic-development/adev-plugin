<!-- partial_schema: plan@1 -->

# Implementation Plan: Release batch

> **Methodology:** adev
> **Spec:** .context-index/specs/features/release/release.spec.md (revision 1)
> **Platform:** TypeScript (ESM), vitest
> **Implementation mode:** tdd

**Goal:** Implement the eight triaged issues described by the spec against the existing `hono` source.

## Parallelization

- Group A (sequential): Task 1 -> Task 2 -> Task 3 -> Task 4
- Group B (independent): Task 5
- Group C (independent): Task 6
- Group D (independent): Task 7
- Group E (independent): Task 8

Tasks 2 to 4 build on Task 1's `QUERY` method.

## Task Summary

| Task | Title | Behavior |
|---|---|---|
| 1 | QUERY method | BEH-1 |
| 2 | etag conditional requests | BEH-2 |
| 3 | cors default methods | BEH-3 |
| 4 | cache for QUERY | BEH-4 |
| 5 | Method Not Allowed middleware | BEH-5 |
| 6 | jwt and jwk realm | BEH-6 |
| 7 | RegExpRouter registration errors | BEH-7 |
| 8 | compress Vary header | BEH-8 |

### Task 1: QUERY method [specialist: none]

**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `src/hono-base.ts`
- Modify: `src/router.ts`
- Modify: `src/client/types.ts`

Add `app.query(...)` as a first-class method helper, route and match `QUERY`, and reflect it in the types and in the typed client (`$query`). `app.on('QUERY', ...)` keeps working.

### Task 2: etag conditional requests [specialist: none]

**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `src/middleware/etag/index.ts`

Make the etag middleware treat `QUERY` like `GET` and `HEAD` for conditional requests, per BEH-2.

### Task 3: cors default methods [specialist: none]

**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `src/middleware/cors/index.ts`

Allow `QUERY` by default in `cors()` when `allowMethods` is not set, per BEH-3. Document the changed default.

### Task 4: cache for QUERY [specialist: none]

**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `src/middleware/cache/index.ts`

Cache `QUERY` responses with a body-aware cache key, the `maxQueryBodySize` option and the Web Crypto fallback, per BEH-4.

### Task 5: Method Not Allowed middleware [specialist: none]

**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Create: `src/middleware/method-not-allowed/index.ts`

Implement `methodNotAllowed({ app, onMethodNotAllowed? })` per BEH-5. The new `hono/method-not-allowed` export needs entries in `package.json` and `jsr.json`, so the package exposes the subpath.

### Task 6: jwt and jwk realm [specialist: none]

**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `src/middleware/jwt/jwt.ts`
- Modify: `src/middleware/jwk/jwk.ts`

Add the optional `realm` option to `jwt()` and `jwk()` and use it in the `WWW-Authenticate` header, keeping the request URL as the default, per BEH-6.

### Task 7: RegExpRouter registration errors [specialist: none]

**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `src/router/reg-exp-router/router.ts`
- Modify: `src/router/reg-exp-router/node.ts`
- Modify: `src/router/reg-exp-router/trie.ts`

Throw `UnsupportedPathError` during route registration in `RegExpRouter`, per BEH-7.

### Task 8: compress Vary header [specialist: none]

**Strategy:** unit (source: detected, confidence: high)
**Files:**
- Modify: `src/middleware/compress/index.ts`

Set `Vary: Accept-Encoding` on responses from the compress middleware, per BEH-8.
