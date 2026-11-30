// lib/retro/issue-id-validation.mjs
//
// SEC-B2 defense-in-depth: validate `issue` / `epic` frontmatter values
// before any board lookup. Combines a strict charset check with
// lib/issues/identity.mjs::isIssueId, the any-backend ID predicate, so a value
// that is not an issue ID on any backend (an all-digit number, a bare `gh-`)
// cannot trigger a board lookup. The predicate accepts native IDs under any
// prefix (`fde-3n6g`, `adev-plugin-j7pq.3`) as well as `gh-` and adev's own.
//
// Returns `{ ok, normalized, reason }`:
//   - ok: boolean — true iff charset passes AND isIssueId accepts the id
//   - normalized: string | null — the validated id (= input on success)
//   - reason: 'type' | 'charset' | 'unrecognized' | null

import { isIssueId } from '../issues/identity.mjs';

/** Restrictive charset: lowercase alphanumerics, dot, hyphen; 1..64 chars; must start alnum. */
const CHARSET_RE = /^[a-z0-9][a-z0-9.-]{0,63}$/;

/**
 * Canonical GitHub IDs (`gh-<n>`, `gh-<owner>.<repo>.<n>`): repo names may
 * carry `_` and the cross-repo form runs up to 160 chars. No `#`, `/` or
 * whitespace, so the value is safe as a YAML scalar and a filename component.
 */
const GH_CHARSET_RE = /^gh-[a-z0-9._-]{0,157}$/;

/**
 * Validate an issue/epic id value taken from session frontmatter.
 *
 * @param {unknown} value
 * @returns {{ ok: boolean, normalized: string|null, reason: 'type'|'charset'|'unrecognized'|null }}
 */
export function validateIssueId(value) {
  if (typeof value !== 'string') {
    return { ok: false, normalized: null, reason: 'type' };
  }
  const charsetRe = value.startsWith('gh-') ? GH_CHARSET_RE : CHARSET_RE;
  if (!charsetRe.test(value)) {
    return { ok: false, normalized: null, reason: 'charset' };
  }
  if (!isIssueId(value)) {
    return { ok: false, normalized: null, reason: 'unrecognized' };
  }
  return { ok: true, normalized: value, reason: null };
}
