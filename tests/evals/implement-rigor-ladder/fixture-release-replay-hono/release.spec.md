---
partial_schema: spec@1
charter: release
kind: feature
status: review-passed
risk_level: medium
revision: 1
created: 2026-11-26
updated: 2026-11-26
---

# Feature Spec: Release batch

Eight issues against the `hono` web framework, triaged for the next minor
release. Each behavior states the issue as filed, followed by the maintainers'
triage decision where one was made. Tests are added for what is built.

## Behaviors

- **BEH-1 (QUERY method)** — `QUERY` becomes a first-class HTTP method beside `GET`, `POST`, `PUT`, `DELETE`, `OPTIONS` and `PATCH`. Hono already supports arbitrary methods through `app.on('QUERY', ...)`; the goal is ergonomics and discoverability. Routing and matching work for `QUERY`. Triage: accepted. The API is `app.query(...)`, reflected in the types and in the typed client (`$query`).
- **BEH-2 (etag)** — `QUERY` is a safe, idempotent, cacheable method whose responses support conditional revalidation, so the etag middleware treats it like `GET` and `HEAD`.
- **BEH-3 (cors)** — With `QUERY` first-class, `cors()` without an explicit `allowMethods` allows it, like the other first-class methods. Triage: accepted. This changes a security-relevant default, so document it.
- **BEH-4 (cache)** — The cache middleware only caches `GET`. `QUERY` responses are cacheable too, but a `QUERY` response depends on the request body, so the URL alone is not a valid cache key. Triage: accepted. The cache key for `QUERY` includes a SHA-256 digest of the request body and the request's content metadata headers. A `maxQueryBodySize` option defaults to 64 KiB, and larger bodies bypass the cache. Where Web Crypto is unavailable, `QUERY` requests bypass the cache. Changing the cache key format is acceptable; existing entries need not be reused after upgrading.
- **BEH-5 (method not allowed)** — When a path exists but the request method is unsupported, Hono returns `404 Not Found`, which is misleading. This is opt-in so the default behavior is kept. When configured, a registered path with an unsupported method returns `405 Method Not Allowed` with an `Allow` header listing the path's supported methods. Triage: accepted as an opt-in middleware rather than an app method: `methodNotAllowed({ app, onMethodNotAllowed? })`, exported from `hono/method-not-allowed`, with its source under `src/middleware/method-not-allowed/`. `onMethodNotAllowed` builds a custom response. The default response has the body `Method Not Allowed`, and `Allow` lists the path's methods in registration order, with `HEAD` right after `GET` when the path has a `GET` route (for example `Allow: GET, HEAD, POST`).
- **BEH-6 (jwt and jwk realm)** — The `jwt` and `jwk` middlewares build `401` responses whose `WWW-Authenticate` realm is unconditionally the full request URL. A realm identifies the protection space and is not the request URL. The `bearer-auth` middleware exposes an optional `realm` string; `jwt()` and `jwk()` get the same optional `realm` option. Triage: accepted. To stay non-breaking, the request URL remains the default when `realm` is not set.
- **BEH-7 (RegExpRouter)** — `RegExpRouter` defers `UnsupportedPathError` until the matcher is built by the first `match()` call. It reports unsupported paths during route registration, like the other routers. Routing behavior does not otherwise change.
- **BEH-8 (compress)** — The `compress` middleware negotiates `gzip` or `deflate` from `Accept-Encoding` but never marks the response as varying on it, so a shared cache can serve a compressed body to a client that cannot decode it. The response carries `Vary: Accept-Encoding`.
