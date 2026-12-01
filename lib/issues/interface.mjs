/**
 * Issue Manager interface and shared utilities.
 *
 * Defines the contract that backend adapters (file, beads) must implement.
 * Follows the lib/provider/interface.mjs pattern.
 *
 * Uses only Node.js built-ins.
 */

import { assertAliases, normalizeAliases } from "./identity.mjs";

/**
 * @typedef {Object} Issue
 * @property {string} id - Unique identifier (format depends on backend)
 * @property {string} title - Issue title
 * @property {string} status - open | in_progress | closed | deferred
 * @property {number} priority - 0 (critical) to 4 (backlog)
 * @property {string} type - Free-text type string; legacy values (bug, feature, task) remain valid; defaults to "task"
 * @property {string} [epicId] - Parent epic ID (legacy; for tiered IDs use parent_id)
 * @property {string} [parent_id] - Parent work item ID for tiered hierarchy (e.g. "e1", "e1.f2")
 * @property {string} [planRef] - Path to associated plan file
 * @property {number} [planTask] - Task number within the plan
 * @property {string} [spec_ref] - Path to associated Live Spec file (distinct from planRef; set by /adev:specify)
 * @property {string} [branch] - Git branch carrying the work for this issue (1:1 with the issue)
 * @property {string} [pr] - Pull-request reference (number, "#123", or URL) for this issue (1:1)
 * @property {string} [owner] - Current claimant of this issue; set atomically by `claim()`
 * @property {string} [claimed_at] - ISO 8601 timestamp of the claim that set `owner`
 * @property {string} [legacy_id] - Create-input form of a one-element alias list: the pre-migration ID this issue carried on a previous backend. Reported through `aliases`.
 * @property {string[]} aliases - Former IDs of this issue (an earlier adev ID, its ID on a board it was migrated from). Each resolves to this issue through the shared resolver; `[]` when none. Never contains the issue's own `id`.
 * @property {string} external_ref - The user's own link or note about this issue. Never read as an ID or an alias; `""` when none.
 * @property {string[]} [affected_modules] - Module slugs (incl. reserved safety tags) the work touches;
 *   drives bugfix-loop module eligibility
 * @property {string[]} dependencies - IDs of blocking issues
 * @property {string} [notes] - Free-text notes / issue body. `description` and `body` are
 *   accepted input aliases on create (see {@link NOTES_ALIASES}); both normalize to `notes`.
 * @property {string|null} [next_action] - Optional agent guidance for the next skill invocation (e.g. "/adev:plan --spec foo.md")
 * @property {string} created - ISO 8601 timestamp
 * @property {string} updated - ISO 8601 timestamp
 */

/**
 * @typedef {Object} Epic
 * @property {string} id - Unique identifier
 * @property {string} title - Epic title
 * @property {string} status - open | in_progress | closed | deferred
 * @property {string} [planRef] - Path to associated plan file
 * @property {string} [milestone] - Milestone name
 * @property {string} [notes] - Free-text notes / epic body. `description` and `body` are
 *   accepted input aliases on create (see {@link NOTES_ALIASES}); both normalize to `notes`.
 * @property {string} created - ISO 8601 timestamp
 * @property {string} updated - ISO 8601 timestamp
 */

/**
 * @typedef {Object} IssueFilter
 * @property {string} [status] - Filter by status
 * @property {string} [type] - Filter by type
 * @property {string} [epicId] - Filter by epic
 * @property {string} [planRef] - Filter by plan reference
 * @property {string} [milestone] - Filter by milestone
 */

/**
 * Issue-scoped ref/claim fields threaded through every backend adapter, each
 * paired with the error code `validateIssue` raises when it is not a string.
 *
 * These four fields are 1:1 with the issue — an issue has at most one branch,
 * one PR, one owner, and one claim timestamp — which is what makes them board
 * state rather than lifecycle-event state. `spec_ref` is the standing
 * precedent for a ref field living on the board.
 *
 * NOTE for anyone threading a FIFTH field: `validateIssue` returns a FIXED
 * WHITELIST object. A field absent from that return literal is silently
 * dropped, not rejected — the create path appears to succeed and persists
 * nothing. Threading a field requires the typedef, this table, the return
 * literal, both beads metadata-map sites, the markdown parser's column
 * layout, and the markdown renderer.
 *
 * That silent-drop property is what cost us the issue body (issue-484): callers
 * naturally pass `description`/`body` for the issue's prose, neither name was in
 * the return literal, and the text vanished with no error. Those two names are
 * now ALIASES that resolve into `notes` (see {@link NOTES_ALIASES}) rather than
 * a fifth field, so no new threading site was created. If you find yourself
 * adding another alias, prefer that shape over a new column.
 *
 * `validateEpic` has the identical whitelist-return shape and cost us the epic
 * body the same way (issue-80m9s2): `notes` was missing from ITS return literal
 * outright, so `createEpic({ title, notes })` persisted nothing. Any field
 * added to one validator should be checked against the other.
 */
export const REF_FIELD_CODES = Object.freeze([
  ["branch", "INVALID_BRANCH"],
  ["pr", "INVALID_PR"],
  ["owner", "INVALID_OWNER"],
  ["claimed_at", "INVALID_CLAIMED_AT"],
]);

/** Field names from {@link REF_FIELD_CODES}, in canonical column order. */
export const REF_FIELDS = Object.freeze(REF_FIELD_CODES.map(([f]) => f));

/**
 * Input aliases for the canonical `notes` field, in precedence order after
 * `notes` itself (issue-484).
 *
 * `notes` IS the issue body across every backend — the beads adapter maps it
 * onto `br --description` on write and reads `item.description` back into
 * `notes` — so an incoming `description`/`body` is the same quantity under a
 * different name, not a new field. Resolving the alias here (rather than in one
 * adapter) is what keeps the json and beads boards from disagreeing about
 * whether an issue body survives create().
 *
 * Precedence is `notes` > `description` > `body`. A non-empty canonical `notes`
 * wins outright; two ALIASES disagreeing with no `notes` present is rejected
 * with CONFLICTING_NOTES_FIELDS instead of resolved. See `resolveNotes` for why
 * those two cases are treated differently.
 */
export const NOTES_ALIASES = Object.freeze(["description", "body"]);

/**
 * Claim lease TTL (issue-610).
 *
 * A claim is a LEASE, not a lock: `owner` + `claimed_at` grant exclusivity for
 * a bounded window, after which the claim is STALE and another agent may take
 * it over. Without expiry the first crashed or abandoned session holds an issue
 * forever, and the claim gate becomes something people route around — worse
 * than no gate, because it trains bypassing.
 *
 * Configured via `manifest.tasks.claim_ttl_minutes`:
 *   - omitted            → DEFAULT_CLAIM_TTL_MINUTES (240 = 4h): long enough to
 *                          cover a long agent session, short enough that an
 *                          abandoned claim frees within a working day.
 *   - 0                  → expiry disabled; claims are live until released.
 *   - integer >= floor   → that many minutes.
 *   - anything else      → BOARD_INVALID_CLAIM_TTL_MINUTES (fail loud, mirrors
 *                          the `cas_lock_stale_seconds` rejection contract).
 */
export const DEFAULT_CLAIM_TTL_MINUTES = 240;
export const CLAIM_TTL_MINUTES_FLOOR = 1;
export const DEFAULT_CLAIM_TTL_MS = DEFAULT_CLAIM_TTL_MINUTES * 60_000;

export const VALID_STATUSES = ["open", "in_progress", "closed", "deferred"];
export const VALID_TYPES = ["bug", "feature", "task"];
export const VALID_PRIORITIES = [0, 1, 2, 3, 4];

// NOTE: VALID_TYPES is kept for backward compatibility (exports / consumers).
// The type field now accepts any non-empty string — the enum is NOT enforced in validateIssue.

/**
 * Abstract issue manager interface.
 * Each backend adapter must implement these methods.
 *
 * ## Unified create() API (issue-78)
 *
 * `create(item)` is the primary method for creating any work item (epic, feature, task).
 * It infers the tier prefix from `parent_id` depth, or uses `defaultRootPrefix` ("e") for root items.
 * Explicit `tier_prefix` overrides inference. The `spec_ref` field is a distinct optional field
 * (separate from `planRef`) for associating Live Spec files with work items.
 *
 * ## Unified close() API (issue-78)
 *
 * `close(id, reason)` applies cascade guard for tiered IDs (CASCADE_BLOCKED if unclosed children)
 * and dependency guard for all IDs. Legacy flat IDs skip the cascade guard.
 *
 * ## Error codes
 * - PARENT_NOT_FOUND       — create() with non-existent parent_id
 * - INVALID_TIER_PREFIX    — create() with tier_prefix not in TierConfig
 * - ID_MISMATCH            — create() with both parent_id and explicit id that mismatch
 * - MAX_DEPTH_EXCEEDED     — create() with parent at max tier depth
 * - CASCADE_BLOCKED        — close() on tiered parent with unclosed children
 * - BLOCKED_BY_DEPENDENCIES — close() with unresolved dependency blockers
 * - INVALID_TIER_CONFIG    — adapter constructed with invalid tierPrefixes manifest override
 * - ISSUE_ALREADY_CLAIMED  — claim() on an issue held by a different owner
 * - CLAIM_OWNER_MISMATCH   — release() by someone other than the holder (without force)
 * - ISSUE_CLOSED           — claim() on a closed issue
 * - CLAIM_UNSUPPORTED_BACKEND — claim()/release() on a backend with no atomic write
 * - BOARD_INVALID_CLAIM_TTL_MINUTES — invalid manifest.tasks.claim_ttl_minutes
 * - INVALID_NOTES           — `description`/`body` alias provided as a non-string
 * - CONFLICTING_NOTES_FIELDS — `description` and `body` both provided with different text
 */
export const IssueManagerInterface = {
  /** @type {string} */
  name: "",

  /** @param {string} projectRoot */
  async init(projectRoot) {
    throw new Error("Not implemented");
  },

  /**
   * Unified create: infers tier from parent_id depth, or uses defaultRootPrefix for root items.
   * @param {Partial<Issue>} issue
   * @returns {Promise<Issue>}
   */
  async create(issue) {
    throw new Error("Not implemented");
  },

  /** @param {string} id @param {Partial<Issue>} changes @returns {Promise<Issue>} */
  async update(id, changes) {
    throw new Error("Not implemented");
  },

  /**
   * Unified close: applies cascade guard for tiered IDs, dependency guard for all IDs.
   * @param {string} id @param {string} reason @returns {Promise<Issue>}
   */
  async close(id, reason) {
    throw new Error("Not implemented");
  },

  /**
   * Atomic check-and-set claim. Sets `owner` + `claimed_at` (and optionally
   * `branch` / `pr`) only if the issue is unclaimed, already held by the same
   * owner, or held under an EXPIRED lease (`tasks.claim_ttl_minutes`);
   * otherwise throws ISSUE_ALREADY_CLAIMED. A takeover of a stale claim is
   * reported back on the returned issue as an ephemeral `takeover` property
   * (never persisted — see the fixed-whitelist NOTE above REF_FIELD_CODES).
   * Backends without an
   * atomic write primitive omit this method — callers must treat a missing
   * `claim` as "unsupported by this backend" rather than falling back to a
   * non-atomic read-modify-write.
   *
   * @param {string} id
   * @param {string} owner
   * @param {{ branch?: string, pr?: string }} [opts]
   * @returns {Promise<Issue>}
   */
  async claim(id, owner, opts) {
    throw new Error("Not implemented");
  },

  /**
   * Release a claim: clears `owner` + `claimed_at`. `branch`/`pr` are left in
   * place — they record where the work went, not who is holding it.
   *
   * @param {string} id
   * @param {string} owner
   * @param {{ force?: boolean }} [opts]
   * @returns {Promise<Issue>}
   */
  async release(id, owner, opts) {
    throw new Error("Not implemented");
  },

  /** @param {IssueFilter} [filters] @returns {Promise<Issue[]>} */
  async list(filters) {
    throw new Error("Not implemented");
  },

  /** @param {string} id @returns {Promise<Issue|null>} */
  async get(id) {
    throw new Error("Not implemented");
  },

  /** @param {IssueFilter} [filters] @returns {Promise<Epic[]>} */
  async listEpics(filters) {
    throw new Error("Not implemented");
  },

  /** @param {Partial<Epic>} epic @returns {Promise<Epic>} */
  async createEpic(epic) {
    throw new Error("Not implemented");
  },

  /** @param {string} id @param {Partial<Epic>} changes @returns {Promise<Epic>} */
  async updateEpic(id, changes) {
    throw new Error("Not implemented");
  },

  /** @param {string} issueId @param {string} dependsOnId */
  async addDependency(issueId, dependsOnId) {
    throw new Error("Not implemented");
  },

  /**
   * Return all descendants of parentId via prefix match (tiered IDs only).
   * Returns empty list for legacy IDs and invalid IDs.
   * @param {string} parentId
   * @returns {Promise<Issue[]>}
   */
  async walkTree(parentId) {
    throw new Error("Not implemented");
  },
};

/**
 * Resolve the canonical `notes` value from `notes` and its input aliases
 * (issue-484).
 *
 * A non-empty canonical `notes` WINS OUTRIGHT — the aliases are not even
 * inspected. That asymmetry is deliberate and load-bearing: `update()` does not
 * run this validator, so boards written before this fix can carry a stray
 * `description` key alongside `notes`, and `adev issues migrate` replays those
 * raw records through `create()` (`projectIssueForCreate` strips only
 * dependencies/created/updated). Throwing on that pair would abort migrations
 * that worked before. Preferring the canonical name is not the silent loss this
 * fixes either — the caller supplied the real field, so nothing is guessed.
 *
 * Two ALIASES disagreeing with no canonical `notes` has no such legacy source:
 * it can only be a caller passing the body twice, so it fails loudly rather
 * than picking a winner.
 *
 * Empty/absent values never participate: `{ notes: "", body: "text" }` yields
 * "text". `notes` itself is NOT type-checked — it never was, and tightening it
 * would change behaviour for callers beyond the defect being fixed — but an
 * alias must be a string, since a non-string there is a fresh caller bug.
 *
 * @param {Partial<Issue>} data
 * @returns {string} the resolved notes value ("" when none supplied)
 * @throws {Error} INVALID_NOTES — an alias was provided as a non-string
 * @throws {Error} CONFLICTING_NOTES_FIELDS — two aliases carry different text
 */
export function resolveNotes(data) {
  // Falsy test (not a null/undefined check) to reproduce the previous
  // `data.notes || ""` semantics exactly for the canonical field.
  if (data.notes) return data.notes;

  /** @type {Array<[string, string]>} in precedence order */
  const supplied = [];
  for (const alias of NOTES_ALIASES) {
    const value = data[alias];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value !== "string") {
      const err = new Error(
        `${alias} must be a string when provided (it is an alias for notes)`
      );
      err.code = "INVALID_NOTES";
      throw err;
    }
    supplied.push([alias, value]);
  }

  if (supplied.length === 0) return "";

  const distinct = new Set(supplied.map(([, v]) => v));
  if (distinct.size > 1) {
    const names = supplied.map(([f]) => f).join(" and ");
    const err = new Error(
      `Conflicting issue body: ${names} were provided with different text. ` +
        `They are the same field — pass exactly one (prefer \`notes\`).`
    );
    err.code = "CONFLICTING_NOTES_FIELDS";
    throw err;
  }

  return supplied[0][1];
}

/**
 * Fold `description`/`body` in an `update()` change set into `notes`.
 *
 * `update()` deliberately does not run `validateIssue` (it merges a partial
 * change set), so without this an alias lands on the board as a STRAY KEY
 * beside `notes` — junk that later replays through `create()` during a backend
 * migration. Returns `changes` untouched when no alias is present, so every
 * existing caller is unaffected.
 *
 * @param {Object} changes
 * @returns {Object} change set with any alias resolved into `notes`
 */
export function normalizeNotesAliases(changes) {
  if (!changes || typeof changes !== "object") return changes;

  const touched = NOTES_ALIASES.filter((alias) =>
    Object.prototype.hasOwnProperty.call(changes, alias)
  );
  if (touched.length === 0) return changes;

  const normalized = { ...changes };
  for (const alias of touched) delete normalized[alias];
  normalized.notes = resolveNotes(changes);
  return normalized;
}

/**
 * Validate and apply defaults to an issue object.
 *
 * `description` and `body` are accepted as input aliases for `notes`; every
 * other unrecognized key is dropped by the fixed return literal below.
 *
 * @param {Partial<Issue>} data
 * @returns {Issue}
 */
export function validateIssue(data) {
  if (!data.title || typeof data.title !== "string" || data.title.trim() === "") {
    const err = new Error("Issue title is required");
    err.code = "MISSING_REQUIRED_FIELD";
    throw err;
  }

  if (data.status && !VALID_STATUSES.includes(data.status)) {
    const err = new Error(`Invalid status: ${data.status}. Valid: ${VALID_STATUSES.join(", ")}`);
    err.code = "VALIDATION";
    throw err;
  }

  if (data.type !== undefined && data.type !== null) {
    if (typeof data.type !== "string") {
      const err = new Error("type must be a string");
      err.code = "INVALID_TYPE";
      throw err;
    }
    if (data.type === "") {
      const err = new Error("type must be a non-empty string when provided");
      err.code = "INVALID_TYPE";
      throw err;
    }
  }

  if (data.priority !== undefined && !VALID_PRIORITIES.includes(data.priority)) {
    const err = new Error(`Invalid priority: ${data.priority}. Valid: 0-4`);
    err.code = "VALIDATION";
    throw err;
  }

  // Validate next_action: must be string when provided (non-null, non-undefined)
  if (data.next_action !== undefined && data.next_action !== null) {
    if (typeof data.next_action !== "string") {
      const err = new Error("next_action must be a string when provided");
      err.code = "INVALID_NEXT_ACTION";
      throw err;
    }
  }

  // Validate spec_ref: must be string when provided
  if (data.spec_ref !== undefined && data.spec_ref !== null) {
    if (typeof data.spec_ref !== "string") {
      const err = new Error("spec_ref must be a string when provided");
      err.code = "INVALID_SPEC_REF";
      throw err;
    }
  }

  // Validate the issue-scoped ref/claim fields: each must be a string when
  // provided. These are 1:1 with the issue (exactly one branch, one PR, one
  // owner per issue) — unlike `planTask`, which is sub-issue granularity and
  // is rejected by the board (see json-adapter.mjs::_validateBoardGranularity).
  for (const [field, code] of REF_FIELD_CODES) {
    const value = data[field];
    if (value !== undefined && value !== null) {
      if (typeof value !== "string") {
        const err = new Error(`${field} must be a string when provided`);
        err.code = code;
        throw err;
      }
    }
  }

  if (data.affected_modules !== undefined && data.affected_modules !== null) {
    if (
      !Array.isArray(data.affected_modules) ||
      // Array.from visits holes as undefined; every() alone would skip them.
      !Array.from(data.affected_modules).every((slug) => typeof slug === "string")
    ) {
      const err = new Error("affected_modules must be an array of strings when provided");
      err.code = "INVALID_AFFECTED_MODULES";
      throw err;
    }
  }

  // Identity fields. A bad alias refuses the whole item, naming the source ID.
  const rawAliases = data.aliases ?? [];
  assertAliases(rawAliases, data.legacy_id ?? data.id ?? "(new)");
  const aliases = normalizeAliases(rawAliases);
  if (data.external_ref !== undefined && data.external_ref !== null && typeof data.external_ref !== "string") {
    const err = new Error("external_ref must be a string when provided");
    err.code = "INVALID_EXTERNAL_REF";
    throw err;
  }

  // Resolve the issue body: `description` and `body` are input aliases for the
  // canonical `notes` field (issue-484). Before this, both names fell outside
  // the return literal below and were dropped without an error.
  const notes = resolveNotes(data);

  // Normalize next_action: empty string → null
  const next_action =
    data.next_action === undefined || data.next_action === null || data.next_action === ""
      ? null
      : data.next_action;

  const now = new Date().toISOString();
  return {
    id: data.id || "",
    title: data.title.trim(),
    status: data.status || "open",
    priority: data.priority ?? 2,
    type: data.type || "task",
    epicId: data.epicId || undefined,
    parent_id: data.parent_id || undefined,
    planRef: data.planRef || undefined,
    planTask: data.planTask || undefined,
    spec_ref: data.spec_ref || undefined,
    branch: data.branch || undefined,
    pr: data.pr || undefined,
    owner: data.owner || undefined,
    claimed_at: data.claimed_at || undefined,
    legacy_id: data.legacy_id || undefined,
    aliases,
    external_ref: data.external_ref || "",
    affected_modules: data.affected_modules ?? undefined,
    dependencies: data.dependencies || [],
    notes,
    next_action,
    created: data.created || now,
    updated: data.updated || now,
  };
}

/**
 * Validate a status transition for an issue update.
 * @param {string} currentStatus
 * @param {Partial<Issue>} changes
 */
export function validateStatusTransition(currentStatus, changes) {
  if (currentStatus === "closed") {
    const err = new Error("Cannot update a closed issue");
    err.code = "ISSUE_CLOSED";
    throw err;
  }

  if (changes.status === "closed") {
    const err = new Error("Use close() to close an issue — it enforces the dependency guard");
    err.code = "USE_CLOSE_METHOD";
    throw err;
  }
}

/**
 * Normalize and validate a claimant name.
 *
 * @param {unknown} owner
 * @returns {string} the trimmed owner
 * @throws {Error} MISSING_OWNER when absent/blank, INVALID_OWNER when non-string
 */
export function normalizeOwner(owner) {
  if (owner === undefined || owner === null || owner === "") {
    const err = new Error("owner is required (pass --owner <name>)");
    err.code = "MISSING_OWNER";
    throw err;
  }
  if (typeof owner !== "string") {
    const err = new Error("owner must be a string when provided");
    err.code = "INVALID_OWNER";
    throw err;
  }
  const trimmed = owner.trim();
  if (trimmed === "") {
    const err = new Error("owner is required (pass --owner <name>)");
    err.code = "MISSING_OWNER";
    throw err;
  }
  return trimmed;
}

/**
 * Normalize a raw `tasks.claim_ttl_minutes` value into minutes.
 *
 * Accepts an integer literal (number, or the string form a regex manifest read
 * produces). `0` means "expiry disabled". `undefined`/`null` yields the
 * default. Everything else — floats, NaN, booleans, quoted words, negatives,
 * values below the floor — is rejected rather than silently coerced, because a
 * silently-defaulted TTL is indistinguishable from a configured one and would
 * make claim behaviour unexplainable. The message does not echo the offending
 * value (mirrors the INVALID_BOARD_SEQ sanitization precedent).
 *
 * @param {unknown} raw
 * @returns {number} minutes; 0 when expiry is disabled
 * @throws {Error} BOARD_INVALID_CLAIM_TTL_MINUTES
 */
export function normalizeClaimTtlMinutes(raw) {
  if (raw === undefined || raw === null) return DEFAULT_CLAIM_TTL_MINUTES;

  const literal = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : null;
  const isIntegerLiteral = literal !== null && /^-?\d+$/.test(literal);
  if (!isIntegerLiteral) {
    const err = new Error(
      `manifest.tasks.claim_ttl_minutes must be an integer >= ${CLAIM_TTL_MINUTES_FLOOR}, ` +
        `or 0 to disable claim expiry (received a non-integer literal)`
    );
    err.code = "BOARD_INVALID_CLAIM_TTL_MINUTES";
    throw err;
  }

  const n = parseInt(literal, 10);
  if (n === 0) return 0; // expiry disabled
  if (n < CLAIM_TTL_MINUTES_FLOOR) {
    const err = new Error(
      `manifest.tasks.claim_ttl_minutes must be an integer >= ${CLAIM_TTL_MINUTES_FLOOR}, ` +
        `or 0 to disable claim expiry`
    );
    err.code = "BOARD_INVALID_CLAIM_TTL_MINUTES";
    throw err;
  }
  return n;
}

/**
 * Resolve the lease window a caller must speak in, given a live adapter
 * instance and the loaded manifest. Preferred source is the ADAPTER's own
 * resolved `claimTtlMinutes` — the `json` adapter resolves
 * `claim_ttl_minutes` at construction and it is the same number `claim()`
 * enforces, so a report or selection built from it can never disagree with
 * the gate. Backends that expose no such field (no claim primitive) fall
 * back to re-resolving directly from the manifest via
 * {@link normalizeClaimTtlMinutes}.
 *
 * Shared by `lib/cli/issues-stale.mjs` and `lib/cli/issues-next.mjs` — both
 * need this exact resolution rule and previously duplicated it verbatim
 * (bug-selection-and-eligibility.spec.md round-5 review cq-1).
 *
 * @param {{ claimTtlMinutes?: number }|null|undefined} manager
 * @param {object|null|undefined} manifest
 * @returns {number} lease window in minutes; 0 means expiry disabled
 */
export function resolveClaimTtlMinutes(manager, manifest) {
  if (typeof manager?.claimTtlMinutes === "number") return manager.claimTtlMinutes;
  return normalizeClaimTtlMinutes(manifest?.tasks?.claim_ttl_minutes);
}

/**
 * Is this issue's claim past its lease?
 *
 * Fail-closed by construction: a claim is stale ONLY when we can prove it —
 * an owner with an absent or unparseable `claimed_at` is treated as LIVE, not
 * as expired, so a malformed row never silently hands work to a second agent.
 * (Those rows cannot expire on their own; `adev issues stale` lists them
 * separately so the dead-end is visible instead of permanent.)
 *
 * @param {Partial<Issue>|null|undefined} issue
 * @param {{ ttlMs?: number, now?: number }} [opts]
 * @returns {boolean}
 */
export function isClaimStale(issue, { ttlMs = DEFAULT_CLAIM_TTL_MS, now = Date.now() } = {}) {
  if (!issue || !issue.owner) return false; // nothing held
  if (!(ttlMs > 0)) return false; // expiry disabled
  const claimedAt = Date.parse(issue.claimed_at ?? "");
  if (!Number.isFinite(claimedAt)) return false; // cannot prove expiry — fail closed
  return now - claimedAt >= ttlMs;
}

/**
 * A held claim that can never go stale on its own: `owner` is set but
 * `claimed_at` is absent or unparseable, so {@link isClaimStale} fails closed
 * forever. Reported by `adev issues stale` so the row is visible; clearing it
 * needs `adev issues release <id> --owner <holder>` (or `--force`).
 *
 * @param {Partial<Issue>|null|undefined} issue
 * @returns {boolean}
 */
export function isClaimUnexpirable(issue) {
  if (!issue || !issue.owner) return false;
  return !Number.isFinite(Date.parse(issue.claimed_at ?? ""));
}

/**
 * Precondition check for `claim()` — modelled on
 * `lib/lifecycle-state.mjs::requireGate`: a pure, code-enforced check over
 * observed state that refuses to proceed rather than a convention the caller
 * is trusted to honour. Returns `void` when the claim may proceed; throws
 * otherwise. Never mutates.
 *
 * Rules:
 *   - a closed issue cannot be claimed              → ISSUE_CLOSED
 *   - an issue held by a DIFFERENT live owner       → ISSUE_ALREADY_CLAIMED
 *   - an issue held by a DIFFERENT owner whose
 *     lease has EXPIRED (see {@link isClaimStale})  → void (takeover)
 *   - an unowned issue, or one held by the SAME
 *     owner (re-claim is idempotent), proceeds      → void
 *
 * Claims are leases (issue-610): past `claim_ttl_minutes` the holder no longer
 * blocks a new claimant. Staleness is proven from `claimed_at`, never assumed —
 * see {@link isClaimStale} for the fail-closed rule. A closed issue is refused
 * regardless of lease age: expiry frees a claim, it does not reopen work.
 *
 * @param {Partial<Issue>|null|undefined} issue - board state for the issue
 * @param {string} owner - the normalized claimant
 * @param {{ ttlMs?: number, now?: number }} [opts] - lease window and clock;
 *   injected by the adapter so the check and the write see one instant. Any
 *   caller that ENFORCES claims must pass `ttlMs` from the adapter, which owns
 *   the single resolution of `tasks.claim_ttl_minutes`; the default here exists
 *   so the function can be reasoned about standalone, not as a second config
 *   path.
 * @throws {Error} with `code`, plus `owner`/`claimed_at` on ISSUE_ALREADY_CLAIMED
 */
export function requireClaimable(issue, owner, opts = {}) {
  if (!issue) return;

  if (issue.status === "closed") {
    const err = new Error(
      `Cannot claim ${issue.id}: issue is closed.`
    );
    err.code = "ISSUE_CLOSED";
    throw err;
  }

  const current = issue.owner;
  if (!current || current === owner) return; // unowned, or idempotent re-claim
  if (isClaimStale(issue, opts)) return; // lease expired — takeover permitted

  const err = new Error(
    `Issue ${issue.id} is already claimed by "${current}"` +
      (issue.claimed_at ? ` (since ${issue.claimed_at})` : "") +
      `; refusing to reassign it to "${owner}". ` +
      `The claim is still within its lease (tasks.claim_ttl_minutes). ` +
      `Run \`adev issues release ${issue.id} --owner ${current}\` first.`
  );
  err.code = "ISSUE_ALREADY_CLAIMED";
  err.owner = current;
  err.claimed_at = issue.claimed_at ?? null;
  throw err;
}

/**
 * Precondition check for `release()`. Releasing an unclaimed issue is a
 * no-op (idempotent); releasing one held by a different owner is refused
 * unless `force` is set.
 *
 * Deliberately TTL-blind (issue-610): lease age changes nothing here. The
 * holder may always release their own claim, stale or not, and a non-holder
 * still needs `--force`. Recovering a dead session's issue is `claim`'s job —
 * takeover already covers it — so there is no second bypass shape on a gate
 * whose whole premise is that bypassing should not be routine.
 *
 * @param {Partial<Issue>|null|undefined} issue
 * @param {string} owner
 * @param {{ force?: boolean }} [opts]
 * @throws {Error} CLAIM_OWNER_MISMATCH
 */
export function requireReleasable(issue, owner, { force = false } = {}) {
  if (!issue || !issue.owner) return; // nothing held — idempotent no-op
  if (force || issue.owner === owner) return;

  const err = new Error(
    `Issue ${issue.id} is claimed by "${issue.owner}", not "${owner}". ` +
      `Pass --force to release another owner's claim.`
  );
  err.code = "CLAIM_OWNER_MISMATCH";
  err.owner = issue.owner;
  throw err;
}

/**
 * Validate and apply defaults to an epic object.
 *
 * Like `validateIssue`, this ends in a FIXED WHITELIST return literal, so any
 * key absent from it is dropped without an error. `notes` was absent entirely
 * (issue-80m9s2) while both adapters treat it as the epic body — the beads
 * adapter writes it as `br create --description` and reads `item.description`
 * back into `notes` in `_toEpic` — so every epic created through `createEpic()`
 * lost its prose silently. Confirmed live: all 11 topic epics minted with
 * merge-safe ids (`epic-9zqjfj`, …) landed in beads with a zero-length
 * description.
 *
 * The body resolves through the SAME `resolveNotes` helper as issues
 * (issue-484), so `description` and `body` are aliases here too and the
 * asymmetric conflict rule is shared rather than duplicated. That asymmetry is
 * required for epics for the same reason it was for issues: `updateEpic()` runs
 * no validator on either backend, and on json it merges the change set
 * verbatim, so a board can carry a stray alias key beside `notes` — and `adev
 * issues migrate` replays those raw epic records through `createEpic()`
 * (`projectEpicForCreate` passes every other field through). A symmetric throw
 * would abort those migrations. (The beads adapter loses an alias differently:
 * `updateEpic` pushes only known br flags, so the text is dropped rather than
 * persisted.)
 *
 * @param {Partial<Epic>} data
 * @returns {Epic}
 */
export function validateEpic(data) {
  if (!data.title || typeof data.title !== "string" || data.title.trim() === "") {
    const err = new Error("Epic title is required");
    err.code = "MISSING_REQUIRED_FIELD";
    throw err;
  }

  const rawAliases = data.aliases ?? [];
  assertAliases(rawAliases, data.id ?? data.title);
  if (data.external_ref !== undefined && data.external_ref !== null && typeof data.external_ref !== "string") {
    const err = new Error("external_ref must be a string when provided");
    err.code = "INVALID_EXTERNAL_REF";
    throw err;
  }

  const now = new Date().toISOString();
  const milestone = data.milestone
    ? (typeof data.milestone === "string" ? data.milestone : String(data.milestone))
    : undefined;
  return {
    id: data.id || "",
    title: data.title.trim(),
    status: data.status || "open",
    aliases: normalizeAliases(rawAliases),
    external_ref: data.external_ref || "",
    planRef: data.planRef || undefined,
    milestone: milestone || undefined,
    // Always present (defaulting to "") rather than elided when empty, so a
    // created epic and one read back through `_toEpic` — which returns
    // `item.description || ""` — have the same shape.
    notes: resolveNotes(data),
    created: data.created || now,
    updated: data.updated || now,
  };
}

/**
 * Detect if adding a dependency would create a cycle.
 * Covers both direct (A→A) and transitive (A→B→...→A) cycles.
 *
 * @param {string} issueId - The issue that would gain a new dependency
 * @param {string} dependsOnId - The issue it would depend on
 * @param {Record<string, string[]>} depsMap - Map of issueId → dependency IDs
 * @throws {Error} with code CIRCULAR_DEPENDENCY if a cycle would be created
 */
export function detectCycle(issueId, dependsOnId, depsMap) {
  if (issueId === dependsOnId) {
    const err = new Error(`Circular dependency: ${issueId} cannot depend on itself`);
    err.code = "CIRCULAR_DEPENDENCY";
    throw err;
  }

  // BFS from dependsOnId through existing deps — if we reach issueId, it's a cycle
  const visited = new Set();
  const queue = [dependsOnId];

  while (queue.length > 0) {
    const current = queue.shift();
    if (visited.has(current)) continue;
    visited.add(current);

    const deps = depsMap[current] || [];
    for (const dep of deps) {
      if (dep === issueId) {
        const err = new Error(`Circular dependency: ${issueId} → ${dependsOnId} → ... → ${issueId}`);
        err.code = "CIRCULAR_DEPENDENCY";
        throw err;
      }
      queue.push(dep);
    }
  }
}

/**
 * Check if an issue can be closed (all blocking dependencies must be closed).
 * @param {string} issueId
 * @param {Issue[]} allIssues
 * @throws {Error} with code BLOCKED_BY_DEPENDENCIES
 */
export function checkCloseGuard(issueId, allIssues) {
  const issue = allIssues.find((i) => i.id === issueId);
  if (!issue) return;

  const blockers = [];
  for (const depId of issue.dependencies) {
    const dep = allIssues.find((i) => i.id === depId);
    if (dep && dep.status !== "closed") {
      blockers.push(depId);
    }
  }

  if (blockers.length > 0) {
    const err = new Error(`Cannot close ${issueId}: blocked by ${blockers.join(", ")}`);
    err.code = "BLOCKED_BY_DEPENDENCIES";
    err.blockers = blockers;
    throw err;
  }
}

export default IssueManagerInterface;
