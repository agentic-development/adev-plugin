# Constitution

## Project Identity

- **Name**: release-replay-hono
- **Type**: TypeScript web framework
- **Description**: A small, fast web framework built on Web Standards, with a router, a set of middleware and a typed client. Used as the EV-1 release-replay fixture for the implement rigor ladder

## Non-Negotiable Principles

1. **Web Standards only** — handlers take a `Request` and return a `Response`; no runtime-specific APIs in core code.
2. **No new runtime dependencies** — the framework ships with zero dependencies.
3. **Every behavior is tested** — tests live beside the source as `*.test.ts` and assert exact values.
4. **Authentication middleware is security-sensitive** — changes under `src/middleware/jwt/` and `src/middleware/jwk/` need the strictest review.

## Architecture Boundaries

- `src/hono-base.ts`, `src/router.ts` — the application core and the router contract
- `src/router/` — router implementations
- `src/middleware/<name>/` — one directory per middleware, exported through its `index.ts`
- `src/client/` — the typed client

## Quality Gates

```bash
npm test
```
