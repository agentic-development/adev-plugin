/**
 * Shared issue identity: what an issue's ID is, how a former ID (an alias) still
 * resolves, and how untrusted IDs are echoed. Every backend adapter supplies a
 * scan of `{ id, aliases }` and calls these instead of keeping its own lookup
 * rules, so one input names the same issue on json, beads and github.
 *
 * Consumers: the json, beads and github adapters' `get`, `update`, `close`,
 * `claim`, `release`, `addDependency`, `walkTree`, `updateEpic` and create-time
 * `parent_id`; the migration verb's already-migrated check; session capture and
 * retro through `isIssueId`. `adev issues show|update|close|claim|release|dep`
 * reach them through those methods.
 *
 * A user's reference field (`external_ref`) is never an input here: it is not an
 * ID and not an alias.
 *
 * Pure Node.js built-ins only.
 */

import { isAdevLegacyId, isLegacySourceId, parseId } from "./id-utils.mjs";

export { isAdevLegacyId };

const ECHO_LIMIT = 80;
// C0, DEL and C1: none of them may reach a terminal from board-supplied text.
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;

/**
 * Cap a board-supplied value at 80 input characters (then `…`) and escape every
 * control character as `\uXXXX`, so an echoed value can neither drive a terminal
 * nor flood a line.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function echoValue(value) {
  const s = String(value ?? "");
  const capped = s.length > ECHO_LIMIT ? `${s.slice(0, ECHO_LIMIT)}…` : s;
  return capped.replace(CONTROL_CHARS, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

const coded = (code, message, extra) => Object.assign(new Error(message), { code }, extra);

/**
 * Whether `value` is an issue ID on any backend: a canonical GitHub ID
 * (`gh-<n>`, `gh-<owner>.<repo>.<n>`) or any value the alias predicate accepts.
 * `isLegacySourceId` alone refuses `gh-` and all-digit values on purpose (they
 * are GitHub references), so it is the alias predicate, not this one.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isIssueId(value) {
  if (typeof value !== "string") return false;
  return parseId(value)?.github === true || isLegacySourceId(value);
}

/**
 * Resolve `input` against a scan: the item whose `id` equals it, else the single
 * item holding it as an alias, else `null`. Exact match only: no trim, no case
 * folding. Two or more alias holders throw `AMBIGUOUS_ALIAS`.
 *
 * @param {unknown} input
 * @param {Array<{ id: string, aliases?: string[] }>} items
 * @returns {{ id: string, aliases?: string[] } | null}
 * @throws {Error & { code: "AMBIGUOUS_ALIAS", ids: string[] }}
 */
export function resolveIssueId(input, items) {
  if (typeof input !== "string") return null;
  const exact = items.find((i) => i.id === input);
  if (exact) return exact;
  const holders = items.filter((i) => Array.isArray(i.aliases) && i.aliases.includes(input));
  if (holders.length === 1) return holders[0];
  if (holders.length > 1) {
    const ids = holders.map((h) => h.id);
    throw coded(
      "AMBIGUOUS_ALIAS",
      `${echoValue(input)} is a former ID of more than one issue (${ids.map(echoValue).join(", ")}); use a current ID.`,
      { ids },
    );
  }
  return null;
}

/**
 * The `NOT_FOUND` error a mutating caller raises when `resolveIssueId` returns
 * `null`. `get()` keeps its `Issue|null` contract and does not raise it.
 *
 * @param {unknown} input
 * @returns {Error & { code: "NOT_FOUND" }}
 */
export function notFound(input) {
  return coded("NOT_FOUND", `No issue for id: ${echoValue(input)}`);
}

/**
 * Write-path check: every alias must pass `isLegacySourceId`. The whole item is
 * refused, naming `sourceId`; nothing is trimmed, escaped or dropped.
 *
 * @param {unknown[]} aliases
 * @param {string} sourceId
 * @throws {Error & { code: "INVALID_ALIAS" }}
 */
export function assertAliases(aliases, sourceId) {
  if (!Array.isArray(aliases)) {
    throw coded("INVALID_ALIAS", `aliases of ${echoValue(sourceId)} must be an array of issue IDs`);
  }
  for (const a of aliases) {
    if (!isLegacySourceId(a)) {
      throw coded("INVALID_ALIAS", `${echoValue(sourceId)} carries an alias that is not a valid issue ID: ${echoValue(a)}`);
    }
  }
}

/**
 * Order-preserving de-duplication.
 *
 * @param {string[]} list
 * @returns {string[]}
 */
export function normalizeAliases(list) {
  return [...new Set(list)];
}

/**
 * Read-path alias list: tolerant, so a hand-edited board stays readable. A
 * non-array gives `[]`, and an element failing `isLegacySourceId` is dropped.
 *
 * @param {unknown} raw
 * @returns {string[]}
 */
export function readAliases(raw) {
  if (!Array.isArray(raw)) return [];
  return normalizeAliases(raw.filter((a) => isLegacySourceId(a)));
}
