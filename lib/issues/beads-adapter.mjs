/**
 * beads_rust (br) CLI adapter for issue management.
 *
 * Wraps the `br` CLI using execFileSync with array arguments
 * (never string interpolation) to prevent shell injection.
 *
 * SINGLE SOURCE OF TRUTH: on this backend, beads holds the entire board.
 * There is no `.beads-map.json` sidecar and no local epic store. Everything
 * adev needs lives in br columns:
 *
 *   adev id (`issue-N` / `epic-N`) → br `external_ref`
 *   owner (claim holder)           → br `assignee`
 *   status / title / priority/type → br's own columns
 *   epics                          → br issues with `issue_type: epic`
 *   parent/child                   → br `--parent` (a native parent-child dep)
 *   everything else adev tracks    → br `agent_context`, namespaced under "adev"
 *
 * The reason this matters is not tidiness. The sidecar produced a real
 * fail-open in the claim gate: `requireClaimable` read sidecar state while
 * exclusivity actually lived in br's `assignee`, so a human running
 * `br update --claim` directly left adev seeing "unclaimed". Two stores that
 * can disagree will eventually disagree at the worst moment.
 *
 * Uses only Node.js built-ins: child_process, fs, path.
 */

import { execFileSync } from "node:child_process";
import {
  readFileSync,
  renameSync,
  existsSync,
  readdirSync,
  realpathSync,
} from "node:fs";
import { join } from "node:path";
import {
  validateIssue,
  validateEpic,
  normalizeOwner,
  requireClaimable,
  requireReleasable,
  normalizeNotesAliases,
  DEFAULT_CLAIM_TTL_MS,
} from "./interface.mjs";
import { isAdevLegacyId, isLegacySourceId } from "./id-utils.mjs";
import { assertAliases, echoValue, isIssueId, normalizeAliases, notFound, readAliases, resolveIssueId } from "./identity.mjs";
import { assertWritable, readSentinel } from "./read-only-sentinel.mjs";

/**
 * Oldest `br` this adapter speaks to. The floor answers to TWO boundaries, and
 * the second one is why it is not 0.2.0 — do not "simplify" it back down:
 *
 *   1. COMPATIBILITY (why not 0.1.x): 0.2.0 moved `--db` from "the workspace
 *      directory" to "the database file" and added the atomic
 *      `update --claim`. Both are load-bearing here, and against 0.1.x the
 *      failure is a raw "Is a directory (os error 21)" rather than anything
 *      actionable.
 *   2. SAFETY (why not 0.2.0–0.2.18): 0.2.19 shipped the engine fix for
 *      deterministic database corruption caused by merge operations. Those
 *      releases are otherwise API-compatible with this adapter, so they pass
 *      every functional check while silently exposed to the one failure mode
 *      this backend exists to survive — a board shared across concurrent
 *      branches. Corruption is not a degraded mode we can warn about after the
 *      fact, so the floor rejects them up front.
 */
export const MIN_BR_VERSION = "0.2.19";

/**
 * Top-level key inside br's `agent_context` that adev owns.
 *
 * `agent_context` is br's own feature — "governing-instructions JSON",
 * inherited by descendants when `inherited_context.enabled` is set — so a
 * human or another tool may legitimately write sibling keys there. adev
 * confines itself to this one key and preserves every foreign key it finds
 * on read-modify-write.
 */
export const ADEV_CONTEXT_KEY = "adev";

/** Fields adev stores inside `agent_context.adev`. */
const CONTEXT_FIELDS = [
  "aliases",
  "epicId",
  "parent_id",
  "planRef",
  "planTask",
  "spec_ref",
  "next_action",
  "branch",
  "pr",
  "claimed_at",
  "milestone",
  // task-management/charter.md rev 8. Round-3 review of
  // bug-selection-and-eligibility.spec.md (RI-2) found this field silently
  // dropped: update() forwarded neither a br column arg nor a context field
  // for it, so `IssueManager.update(id, { affected_modules })` appeared to
  // succeed (the returned object echoed `...changes`) but nothing persisted,
  // and the next read saw an empty field — permanently fail-closed per that
  // spec's BEH-10 on this backend. br has no native column for it, so it
  // rides in `agent_context.adev` exactly like `branch`/`spec_ref`/`pr`.
  "affected_modules",
];

/** Compare dotted numeric versions. Returns <0, 0, or >0. */
function compareVersions(a, b) {
  const pa = String(a).split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Parse br's `agent_context` into an object. TOLERANT BY CONTRACT: the field
 * is user-writable and br stores it as an opaque string, so malformed or
 * non-object content degrades to `{}` rather than throwing. A board must
 * never become unreadable because one issue carries hand-edited JSON.
 *
 * @param {object} item - a raw `br list --json` record
 * @returns {object} the full context object (adev's key plus foreign keys)
 */
function readContext(item) {
  const raw = item?.agent_context;
  if (!raw) return {};
  let obj = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  return obj;
}

/** The adev-owned slice of an item's `agent_context`. Never throws. */
function readMeta(item) {
  const meta = readContext(item)[ADEV_CONTEXT_KEY];
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return {};
  return meta;
}

/**
 * Read-modify-write the adev slice of an item's context, returning the JSON
 * string to hand to `--agent-context`.
 *
 * Whole-object replacement is br's semantics for this flag, so a partial
 * write would silently drop every other field — including a live claim's
 * `claimed_at`. Foreign top-level keys are preserved verbatim.
 *
 * `undefined` deletes a field; `null` is stored (it is a meaningful value for
 * `next_action`).
 *
 * @param {object} item - the raw br record the change is based on
 * @param {object} changes - adev fields to set/clear
 * @returns {string} serialized context
 */
function mergeContext(item, changes) {
  const ctx = readContext(item);
  const meta = { ...readMeta(item) };
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) delete meta[key];
    else meta[key] = value;
  }
  return JSON.stringify({ ...ctx, [ADEV_CONTEXT_KEY]: meta });
}

/** Build the adev context slice from a plain issue/epic object. */
function contextFrom(source) {
  const meta = {};
  for (const field of CONTEXT_FIELDS) {
    const value = source?.[field];
    if (value !== undefined) meta[field] = value;
  }
  return meta;
}

export class BeadsAdapter {
  /**
   * @param {string} projectRoot
   * @param {object} [opts]
   * @param {boolean} [opts.checkBr=true] - Check if br is on PATH
   * @param {(message: string) => void} [opts.warn] - sink for read-time warnings (default `console.error`)
   * @param {boolean} [opts.autoMigrate=true] - Fold legacy dual state into
   *   beads on first use. Set false for read-only consumers that must never
   *   write — notably the PostToolUse hook path in lib/session-capture.mjs.
   */
  constructor(projectRoot, opts = {}) {
    this.name = "beads";
    this.projectRoot = projectRoot;
    // `.beads/` is the workspace DIRECTORY; `--db` wants the database FILE
    // inside it. Resolved lazily because `br init` may not have run yet.
    this.workspaceDir = join(projectRoot, ".beads");
    this.dbPath = null;

    // Legacy dual-state artifacts, migrated into br on first use. `projectRoot`
    // is already the resolved storage root — registry.mjs calls
    // resolveStorageRoot() before constructing every adapter.
    this.legacyMapPath = join(projectRoot, ".context-index", "tasks", ".beads-map.json");
    this.legacyBoardPath = join(projectRoot, ".context-index", "tasks", "tasks.json");
    this.autoMigrate = opts.autoMigrate !== false;
    this._migrationDone = false;
    // Where a read-time warning goes. Injectable so a caller (or a test) can
    // capture it; the default keeps stdout clean for JSON-emitting verbs.
    this.warn = typeof opts.warn === "function" ? opts.warn : (m) => console.error(m);

    if (opts.checkBr !== false) {
      this._detectBr();
    }
  }

  _detectBr() {
    let raw;
    try {
      raw = execFileSync("br", ["--version"], { encoding: "utf8", stdio: "pipe" });
    } catch {
      const err = new Error(
        "beads_rust (br) is not available. Install from: https://github.com/Dicklesworthstone/beads_rust"
      );
      err.code = "BEADS_NOT_AVAILABLE";
      throw err;
    }

    // `br --version` prints e.g. "br 0.2.22".
    const m = String(raw).match(/(\d+\.\d+\.\d+)/);
    this.brVersion = m ? m[1] : null;
    if (!this.brVersion) {
      // Fail closed. Skipping the floor on an unreadable version would let an
      // unsupported br through silently — the failure this check exists to
      // convert into one actionable line.
      const err = new Error(
        `Could not read a version from \`br --version\` (got: ${String(raw).trim().slice(0, 80)}). ` +
          `adev requires br >= ${MIN_BR_VERSION}.`
      );
      err.code = "BEADS_VERSION_UNSUPPORTED";
      throw err;
    }
    if (compareVersions(this.brVersion, MIN_BR_VERSION) < 0) {
      const err = new Error(
        `beads_rust (br) ${this.brVersion} is too old — adev requires >= ${MIN_BR_VERSION}. ` +
          `Releases before 0.2.19 are exposed to the merge-driven database ` +
          `corruption fixed in 0.2.19; releases before 0.2.0 additionally take a ` +
          `workspace directory for --db and have no atomic \`update --claim\`. ` +
          `Upgrade with \`br upgrade\` or from ` +
          `https://github.com/Dicklesworthstone/beads_rust/releases`
      );
      err.code = "BEADS_VERSION_UNSUPPORTED";
      throw err;
    }
  }

  /**
   * Locate the SQLite file inside `.beads/`. Returns null when the workspace
   * has not been initialized, in which case `--db` is omitted and `br` applies
   * its own auto-discovery (and its own, clearer, error).
   */
  _resolveDbPath() {
    if (this.dbPath) return this.dbPath;
    if (!existsSync(this.workspaceDir)) return null;
    let entries;
    try {
      entries = readdirSync(this.workspaceDir);
    } catch {
      return null;
    }
    // `beads.db` is the default name; accept any single *.db so a workspace
    // configured with a different name still resolves.
    const dbs = entries.filter((f) => f.endsWith(".db"));
    const chosen = dbs.includes("beads.db") ? "beads.db" : dbs[0];
    if (!chosen) return null;

    // Canonicalize. br refuses a --db route with a symlinked parent component
    // ("Refusing configured database route with a symlinked parent"), and on
    // macOS the common temp and home paths are symlinks — /var → /private/var
    // is enough to break every call. git rev-parse already hands back
    // canonical paths, so only a directly-supplied root exposes this.
    let dir = this.workspaceDir;
    try {
      dir = realpathSync.native(this.workspaceDir);
    } catch {
      // Not yet resolvable — fall back to the literal path and let br report.
    }
    this.dbPath = join(dir, chosen);
    return this.dbPath;
  }

  _runBr(args) {
    try {
      const db = this._resolveDbPath();
      // No *.db anywhere in the workspace (issue-i0ji37: a fresh clone, or an
      // ephemeral sandbox, checks out the committed issues.jsonl but never
      // `br init`). Every db-backed verb refuses outright in that state —
      // even `br doctor --repair` — with SYNC_CONFLICT ("pending sync-merge
      // state is unknown because the authorized database is missing"): br
      // cannot prove no concurrent db elsewhere has unflushed state, so it
      // fails closed rather than silently trusting the jsonl. `--no-db` is
      // br's own documented bypass for exactly this case — JSONL-only mode,
      // read and write straight against issues.jsonl, no SQLite involved —
      // confirmed live to still enforce atomic claim exclusivity via the same
      // file-lock primitive. It is deliberately NOT used once a db exists:
      // that path keeps the SQLite-backed transaction this backend exists for.
      const fullArgs = db ? ["--db", db, ...args] : ["--no-db", ...args];
      const result = execFileSync("br", fullArgs, {
        encoding: "utf8",
        cwd: this.projectRoot,
        stdio: "pipe",
        // `_scan()` runs `br list -s all --json`, whose payload grows with the
        // whole board — open AND closed. Node's default maxBuffer is 1 MiB, so
        // a board that crosses it takes down EVERY read verb at once (board,
        // list, ready, get) with a bare BEADS_COMMAND_FAILED whose detail is
        // the truncated stdout — an error that reads like backend corruption
        // rather than a size limit. Observed at 1,050,038 bytes, 1,462 over.
        maxBuffer: 256 * 1024 * 1024,
      });
      return result;
    } catch (err) {
      // br reports structured failures as JSON on STDOUT and leaves stderr
      // empty, so a stderr-only message degrades to a bare "Command failed:
      // <the whole argv>" — which is what made the symlinked-db refusal take a
      // manual repro to diagnose. Prefer whichever stream actually spoke.
      const detail = String(err.stderr || "").trim() || String(err.stdout || "").trim() || err.message;
      const error = new Error(`br command failed: ${detail}`);
      error.code = "BEADS_COMMAND_FAILED";
      throw error;
    }
  }

  // ---------------------------------------------------------------------------
  // Derived index (NEVER persisted)
  // ---------------------------------------------------------------------------

  /**
   * Read the whole board from br.
   *
   * `-s all` is mandatory, not an optimization: `br list` hides closed issues
   * by default, and a closed-blind scan would (a) re-mint an `issue-N` that a
   * closed issue already owns and (b) make `get()` return null for anything
   * closed, which the json backend happily returns.
   *
   * The result is a DERIVED index rebuilt on every call. It is deliberately
   * never cached across calls and never written to disk — a cache that
   * outlives a call is just the sidecar again, with the same ability to
   * disagree with br about who holds a claim.
   *
   * @returns {object[]} raw br records
   */
  _scan() {
    this._ensureMigrated();
    return this._scanRaw();
  }

  /** Scan without the migration hook — used by the migration itself. */
  _scanRaw() {
    const output = this._runBr(["list", "-s", "all", "--json"]);
    let parsed;
    try {
      parsed = JSON.parse(output);
    } catch {
      return [];
    }
    // `br list --json` wraps results in { issues: [...] }.
    const items = Array.isArray(parsed) ? parsed : parsed?.issues;
    return Array.isArray(items) ? items : [];
  }

  /**
   * The only way a board ID reaches a `br` command line. An ID is data from the
   * board, so a value that could be read as a flag (`--force`, a leading `-`),
   * or that holds whitespace or control characters, is refused before anything
   * is sent. Nothing is trimmed or escaped.
   *
   * @param {string} value
   * @returns {string} `value`, unchanged
   * @throws {Error & { code: "INVALID_ISSUE_ID" }}
   */
  _brId(value) {
    if (!isIssueId(value)) {
      const err = new Error(`INVALID_ISSUE_ID: ${echoValue(value)} is not an issue ID and is not sent to br.`);
      err.code = "INVALID_ISSUE_ID";
      throw err;
    }
    return value;
  }

  /**
   * Former IDs of one item: the aliases adev recorded in `agent_context`, plus
   * (boards written before this model) an `external_ref` that is, taken whole,
   * an ID adev itself minted. That value is promoted only when it equals no br
   * ID on the board: an `external_ref` that is another item's br ID is a
   * reference to that item, never an alias of this one. Any other `external_ref`
   * is the user's reference and is not consulted. Nothing is written.
   *
   * @param {object} item - a raw br record
   * @param {Set<string>} brIds - every br ID on the board
   * @returns {string[]}
   */
  _aliasesOf(item, brIds) {
    const aliases = readAliases(readMeta(item).aliases);
    if (this._refPromoted(item, brIds)) aliases.unshift(item.external_ref);
    return normalizeAliases(aliases).filter((a) => a !== item.id);
  }

  /**
   * True when `item.external_ref`, taken whole, is an ID adev itself minted and
   * equals no br ID on the board, so it is reported as an alias (BEH-13) and not
   * as the user's reference.
   *
   * @param {object} item
   * @param {Set<string>} [brIds] - every br ID on the board
   */
  _refPromoted(item, brIds = new Set()) {
    const ref = item.external_ref;
    return isAdevLegacyId(ref) && isLegacySourceId(ref) && !brIds.has(ref);
  }

  /** The identity fields every reported issue and epic carries. */
  _identityOf(item, brIds) {
    return {
      aliases: this._aliasesOf(item, brIds),
      external_ref: this._refPromoted(item, brIds) ? "" : (typeof item.external_ref === "string" ? item.external_ref : ""),
    };
  }

  /**
   * Resolve an ID the user or a stored link supplied to its br record: the br ID
   * first, then an alias, through the shared resolver. br cannot address an issue
   * by `external_ref` and `br list` has no filter for it, so the scan is the only
   * route; the index is derived, rebuilt per call, never written to disk.
   *
   * @param {string} input - a br ID or an alias
   * @param {object[]} [items] - a scan to reuse, avoiding a second `br list`
   * @returns {object} the raw br record
   * @throws {Error & { code: "NOT_FOUND" | "AMBIGUOUS_ALIAS" }}
   */
  _resolve(input, items) {
    const all = items || this._scan();
    const brIds = new Set(all.map((i) => i.id));
    const hit = resolveIssueId(input, all.map((item) => ({ id: item.id, aliases: this._aliasesOf(item, brIds), item })));
    if (!hit) throw notFound(input);
    return hit.item;
  }

  /**
   * The br ID of an issue `br create --json` just made. br assigns it; adev
   * never picks one.
   *
   * @param {string} output - `br create --json` stdout
   * @returns {string}
   */
  _createdId(output) {
    let parsed;
    try {
      parsed = JSON.parse(output);
    } catch {
      parsed = null;
    }
    const id = (Array.isArray(parsed) ? parsed[0] : parsed)?.id;
    if (typeof id !== "string" || !id) {
      const err = new Error("br create did not report the new issue's ID");
      err.code = "BEADS_CREATE_NO_ID";
      throw err;
    }
    return this._brId(id);
  }

  /**
   * Aliases for a create: a caller-supplied `id` is a former ID, so it becomes
   * the first alias, followed by any `aliases` given. Validated before any br call.
   *
   * @param {{ id?: string, aliases?: string[], title: string }} input
   * @returns {string[]}
   */
  _createAliases(input) {
    if (input.aliases !== undefined && input.aliases !== null) assertAliases(input.aliases, input.id || input.title);
    const aliases = normalizeAliases([...(input.id ? [input.id] : []), ...(input.aliases ?? [])]);
    assertAliases(aliases, aliases[0] ?? input.title);
    return aliases;
  }

  /**
   * A link value as the board reports it: the target's br ID when `value` names an item by its
   * ID or an alias, else `value` as given (nothing resolves, or an alias two items hold).
   *
   * @param {string | undefined} value
   * @param {object[] | undefined} items - the raw scan; without it the value is returned as given
   * @returns {string | undefined}
   */
  _canonLink(value, items) {
    if (typeof value !== "string" || !items) return value;
    try {
      return this._resolve(value, items).id;
    } catch {
      return value;
    }
  }

  /**
   * The parent of `item`: br's native `parent-child` edge when there is one,
   * otherwise `agent_context.adev.parent_id` (resolved to a br ID when the scan
   * is to hand). When both exist and differ, the native edge wins and one
   * warning names all three values.
   *
   * @param {object} item
   * @param {object} meta - the item's adev context
   * @param {Map<string, string[]> & { parents?: Map<string, string> }} [edges]
   * @param {object[]} [items]
   * @returns {string | undefined}
   */
  _parentOf(item, meta, edges, items) {
    const native = edges?.parents?.get(item.id);
    let recorded = meta.parent_id || undefined;
    if (recorded && items) {
      try {
        recorded = this._resolve(recorded, items).id;
      } catch {
        // An unresolvable recorded parent stays as written.
      }
    }
    if (native && recorded && recorded !== native) {
      this.warn(
        `warning: PARENT_LINK_CONFLICT ${echoValue(item.id)}: native parent ${echoValue(native)} ` +
          `overrides agent_context parent ${echoValue(meta.parent_id)}`,
      );
    }
    return native || recorded;
  }

  /**
   * Map a raw br record onto the adev issue shape.
   *
   * `edges` maps a br id to the br ids it depends on (issue-bum897). It is
   * optional: `_toIssue` is called from several paths that have no edge data
   * to hand, and dependencies degrade to `[]` there rather than the parameter
   * becoming required and silently breaking those callers.
   *
   * Before this, the field was omitted entirely. The edges were written
   * correctly — br reported `dependency_count: 2` on issue-628 — but nothing
   * surfaced them, so `/adev:issues ready` (specified as "open AND unblocked")
   * saw every issue as unblocked while the real graph sat intact in the db.
   *
   * @param {object} item - raw br record
   * @param {Map<string, string[]>} [edges] - br id -> br ids it depends on
   * @param {Set<string>} [brIds] - every br ID on the board, for the alias rule
   * @param {object[]} [items] - the raw scan, to resolve a context parent that is an alias
   */
  _toIssue(item, edges, brIds, items) {
    const meta = readMeta(item);
    return {
      id: item.id,
      ...this._identityOf(item, brIds),
      title: item.title,
      status: item.status,
      priority: item.priority ?? 2,
      type: item.issue_type || item.type || "task",
      dependencies: edges?.get(item.id) ?? [],
      epicId: this._canonLink(meta.epicId || undefined, items),
      parent_id: this._parentOf(item, meta, edges, items),
      planRef: meta.planRef || undefined,
      planTask: meta.planTask || undefined,
      spec_ref: meta.spec_ref || undefined,
      branch: meta.branch || undefined,
      pr: meta.pr || undefined,
      // See CONTEXT_FIELDS above (RI-2 fix) — round-trips through
      // agent_context.adev like every other adev-owned field this backend
      // has no native br column for.
      affected_modules: Array.isArray(meta.affected_modules)
        ? meta.affected_modules
        : undefined,
      // br's `assignee` is the SOLE home for the claim holder. It is the field
      // `br update --claim` actually guards, and `br` is a user-facing CLI, so
      // a human claiming an issue directly is ordinary usage. Keeping a second
      // copy anywhere is what let requireClaimable see "unclaimed" and open the
      // gate on exactly the case it exists to close.
      owner: item.assignee || undefined,
      claimed_at: meta.claimed_at || undefined,
      notes: item.description || "",
      next_action: meta.next_action ?? null,
      created: item.created_at || new Date().toISOString(),
      updated: item.updated_at || new Date().toISOString(),
    };
  }

  /** Map a raw br record onto the adev epic shape. */
  _toEpic(item, brIds) {
    const meta = readMeta(item);
    return {
      id: item.id,
      ...this._identityOf(item, brIds),
      title: item.title,
      status: item.status,
      milestone: meta.milestone || undefined,
      notes: item.description || "",
      created: item.created_at || new Date().toISOString(),
      updated: item.updated_at || new Date().toISOString(),
    };
  }

  /**
   * True when a record is an epic: br's own `issue_type: epic`, or (boards
   * written before this model) an `external_ref` that is, taken whole, an
   * adev-minted `epic-…` ID. Anchored on purpose: a reference such as
   * `epic-roadmap.md` is the user's, and does not make its item an epic.
   *
   * @param {object} item - a raw br record
   */
  _isEpic(item) {
    if (item.issue_type === "epic") return true;
    const ref = item.external_ref;
    return isAdevLegacyId(ref) && isLegacySourceId(ref) && /^epic-/i.test(ref);
  }

  // ---------------------------------------------------------------------------
  // Legacy dual-state migration
  // ---------------------------------------------------------------------------

  /**
   * Fold pre-existing dual state into beads, once per adapter instance.
   *
   * Two legacy stores existed and BOTH would otherwise vanish from the board:
   *
   *   `.beads-map.json` — held the adev id ↔ br id map plus every field br had
   *     no column for. Each entry is replayed onto the br issue it names: its
   *     adev ID becomes that issue's first alias in `agent_context`, beside the
   *     other fields. `external_ref` is the user's and is never written.
   *   `tasks.json` epics — on a beads project this file is the ONLY copy of
   *     them. They are re-created as native `br` epics, the epic's old ID kept
   *     as its first alias.
   *
   * Automatic rather than detect-and-refuse, because the alternative leaves a
   * user staring at an empty board until they run a command nobody told them
   * about. It is safe to automate here because every step is idempotent and
   * keyed on aliases: an issue that already answers to its adev id is skipped,
   * so a re-run is a no-op, and a half-finished run resumes cleanly.
   *
   * Failures are LOUD. A sidecar that cannot be migrated throws rather than
   * being ignored, because "ignored" is indistinguishable from "board is
   * empty" — the exact outcome this must prevent.
   */
  _ensureMigrated() {
    if (this._migrationDone || !this.autoMigrate) return;
    // A retired board (any sentinel, malformed included) is never folded: the
    // fold writes to br and renames legacy files, and reads must stay
    // side-effect free. SENTINEL_PATH_UNSAFE propagates (fail-closed).
    if (readSentinel(this.projectRoot, "beads") !== null) return;
    // Set first: the migration calls _scanRaw/_runBr directly, and this also
    // makes a failed migration surface once per instance rather than looping.
    this._migrationDone = true;

    const hasMap = existsSync(this.legacyMapPath);
    const legacyEpics = this._readLegacyEpics();
    if (!hasMap && legacyEpics.length === 0) return;

    const items = this._scanRaw();
    const byBrId = new Map(items.map((i) => [i.id, i]));
    const brIds = new Set(byBrId.keys());
    // Every ID an issue on the board already answers to: a legacy ID found here
    // was migrated by an earlier run (or an older tool that wrote it as the
    // reference), so it is skipped.
    const known = new Set(items.flatMap((i) => this._aliasesOf(i, brIds)));
    const problems = [];

    if (hasMap) {
      let map = {};
      try {
        map = JSON.parse(readFileSync(this.legacyMapPath, "utf8")) || {};
      } catch (err) {
        const error = new Error(
          `Legacy ${this.legacyMapPath} is unreadable (${err.message}), so the issues it maps ` +
            `cannot be migrated into beads. Fix or remove the file — leaving it in place would ` +
            `hide those issues from the board.`
        );
        error.code = "BEADS_LEGACY_MIGRATION_FAILED";
        throw error;
      }

      for (const [adevId, entry] of Object.entries(map)) {
        if (known.has(adevId)) continue; // already migrated
        const meta = typeof entry === "string" ? { beadsId: entry } : entry || {};
        const brId = meta.beadsId;
        const item = brId ? byBrId.get(brId) : undefined;
        if (!item) {
          problems.push(`${echoValue(adevId)} → ${echoValue(brId || "(no beads id)")} (no such issue in beads)`);
          continue;
        }
        try {
          assertAliases([adevId], adevId);
        } catch (err) {
          problems.push(`${echoValue(adevId)} → ${echoValue(item.id)} (${err.code})`);
          continue;
        }
        const aliases = normalizeAliases([adevId, ...readAliases(readMeta(item).aliases)]);
        const args = ["update", this._brId(item.id)];
        // The sidecar's `owner` was only ever a copy of br's assignee. Replay
        // it when br has none, so migrating never silently releases a claim.
        if (!item.assignee && meta.owner) args.push("--assignee", String(meta.owner));
        args.push("--agent-context", mergeContext(item, { ...contextFrom(meta), aliases }), "--json");
        this._runBr(args);
        known.add(adevId);
      }
    }

    for (const epic of legacyEpics) {
      if (!epic?.id || known.has(epic.id)) continue;
      let aliases;
      try {
        aliases = this._createAliases({ id: epic.id, title: String(epic.title || epic.id) });
      } catch (err) {
        problems.push(`${echoValue(epic.id)} (${err.code})`);
        continue;
      }
      const args = [
        "create",
        String(epic.title || epic.id),
        "--type",
        "epic",
        "--priority",
        String(epic.priority ?? 2),
        "--agent-context",
        JSON.stringify({ [ADEV_CONTEXT_KEY]: contextFrom({ ...epic, aliases }) }),
        "--json",
      ];
      if (epic.notes) args.splice(args.length - 1, 0, "--description", String(epic.notes));
      const brId = this._createdId(this._runBr(args));
      known.add(epic.id);
      if (epic.status && epic.status !== "open") {
        // `br create` has no status flag; closed states must go through
        // `br close` (br refuses terminal statuses on `update`).
        if (epic.status === "closed") {
          this._runBr(["close", brId, "--reason", "migrated from tasks.json"]);
        } else {
          this._runBr(["update", brId, "--status", String(epic.status), "--json"]);
        }
      }
    }

    if (problems.length > 0) {
      const error = new Error(
        `Legacy ${this.legacyMapPath} could not be fully migrated: ` +
          `${problems.join("; ")}. Entries not listed here were migrated. Those issues cannot be ` +
          `recovered automatically: re-create them with \`adev issues create\`, fix the entry, or delete ` +
          `the file to accept the loss — it is left in place so nothing is lost silently.`
      );
      error.code = "BEADS_LEGACY_MIGRATION_FAILED";
      throw error;
    }

    if (hasMap) {
      // Renamed, not deleted: the migration is lossy-in-principle (a hand-
      // edited sidecar could hold something unmapped) and a rename is
      // recoverable while an unlink is not.
      this._retire(this.legacyMapPath);
    }
    if (legacyEpics.length > 0 && this._legacyBoardIsEpicsOnly) {
      // Retire tasks.json ONLY when it was purely the epic-delegation
      // artifact. If it also holds issues it is somebody's real json board and
      // must be left exactly where it is.
      this._retire(this.legacyBoardPath);
    }
  }

  /**
   * Epics stranded in a legacy `tasks.json`. Sets `_legacyBoardIsEpicsOnly` as
   * a side effect so the caller knows whether the file is safe to retire.
   */
  _readLegacyEpics() {
    this._legacyBoardIsEpicsOnly = false;
    if (!existsSync(this.legacyBoardPath)) return [];
    let board;
    try {
      board = JSON.parse(readFileSync(this.legacyBoardPath, "utf8"));
    } catch {
      return [];
    }
    const epics = Array.isArray(board?.epics) ? board.epics : [];
    const issues = Array.isArray(board?.issues) ? board.issues : [];
    this._legacyBoardIsEpicsOnly = epics.length > 0 && issues.length === 0;
    return epics;
  }

  /** Move a retired legacy file aside with a timestamp suffix. */
  _retire(path) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    try {
      renameSync(path, `${path}.migrated-${stamp}`);
    } catch {
      // Best effort. A rename failure must not fail the operation the caller
      // actually asked for; the migration itself is idempotent on a re-run.
    }
  }

  // ---------------------------------------------------------------------------
  // IssueManagerInterface
  // ---------------------------------------------------------------------------

  async init() {
    // beads owns the store; `br init` is the operator's step. All this does is
    // fold any legacy dual state in before the first read.
    this._ensureMigrated();
  }

  async create(issueData) {
    assertWritable(this.projectRoot, "beads");
    const issue = validateIssue(issueData);
    const items = this._scan();

    const args = [
      "create",
      issue.title,
      "--type",
      issue.type,
      "--priority",
      String(issue.priority),
    ];

    // br assigns the ID. A caller-supplied `id` is recorded as the first alias
    // and never sent, and a reference is sent only when the caller gave one, as
    // one argv element so a leading `-` cannot be read as a flag.
    const aliases = this._createAliases(issue);
    issue.aliases = aliases;
    if (issue.external_ref !== "") args.push(`--external-ref=${issue.external_ref}`);
    if (issue.notes) args.push("--description", String(issue.notes));
    if (issue.parent_id) {
      // Native parent-child link, in addition to the adev-side `parent_id`
      // kept in context (br's hierarchy uses its OWN id namespace — the child
      // becomes e.g. `tst-aha.1` — which is not adev's tiered id scheme).
      args.push("--parent", this._brId(this._resolve(issue.parent_id, items).id));
    }
    args.push("--agent-context", JSON.stringify({ [ADEV_CONTEXT_KEY]: contextFrom({ ...issue, aliases: aliases.length ? aliases : undefined }) }));
    args.push("--json");

    const brId = this._createdId(this._runBr(args));

    // `br create` has no status flag, so anything other than br's default
    // (`open`) needs a follow-up call (issue-fw00cl). The legacy-import path
    // already did this for epics; create() did not, so every migrated closed
    // ISSUE landed open — 183 of them on this repo's board, leaving finished
    // work indistinguishable from actionable work in `/adev:issues ready`.
    //
    // Terminal states go through `br close`; br refuses terminal statuses on
    // `update`. That asymmetry is why this is not a single update call.
    if (issue.status && issue.status !== "open") {
      if (issue.status === "closed") {
        this._runBr(["close", brId, "--reason", "migrated from tasks.json"]);
      } else {
        this._runBr(["update", brId, "--status", String(issue.status), "--json"]);
      }
    }

    return { ...issue, id: brId };
  }

  async update(id, rawChanges) {
    assertWritable(this.projectRoot, "beads");
    const items = this._scan();
    const item = this._resolve(id, items);
    const args = ["update", this._brId(item.id)];

    // `body`/`description` are input aliases for `notes` (issue-484). create()
    // resolves them via validateIssue; update() merges a partial change set and
    // does not run that validator, so it needs its own alias fold — otherwise
    // an alias silently drops the caller's text instead of reaching `br`
    // (issue-80m9s2, confirmed live: 11 epic descriptions lost this way).
    const changes = normalizeNotesAliases(rawChanges);

    // Aliases are checked before anything is sent: an invalid one refuses the
    // whole update. They are adev-owned context, written beside the other
    // context fields in the same call.
    if ("aliases" in changes) {
      assertAliases(changes.aliases, item.id);
      changes.aliases = normalizeAliases(changes.aliases);
    }
    // The user's reference goes to br as ONE argv element, `--external-ref=<value>`,
    // so a value starting with `-` can never be read as a flag. An empty value
    // clears it. A reference is not an alias: isLegacySourceId does not apply.
    if ("external_ref" in changes) {
      const ref = changes.external_ref ?? "";
      if (typeof ref !== "string") {
        const err = new Error("external_ref must be a string when provided");
        err.code = "INVALID_EXTERNAL_REF";
        throw err;
      }
      args.push(`--external-ref=${ref}`);
    }

    if (changes.status) args.push("--status", changes.status);
    if (changes.title) args.push("--title", String(changes.title));
    if (changes.priority !== undefined) args.push("--priority", String(changes.priority));
    if (changes.type) args.push("--type", String(changes.type));
    if (changes.notes !== undefined) args.push("--description", String(changes.notes));

    // Everything br has no column for goes to `agent_context` — in the SAME
    // call as the column updates, so a crash cannot leave the two disagreeing.
    const contextChanges = {};
    for (const field of CONTEXT_FIELDS) {
      if (field in changes) {
        contextChanges[field] =
          field === "next_action" ? (changes[field] ?? null) : changes[field];
      }
    }
    // `owner` is br's `assignee` and nothing else. Writing it through update()
    // bypasses the claim gate deliberately only for release/clear paths.
    if ("owner" in changes) args.push("--assignee", changes.owner ? String(changes.owner) : "");
    if (Object.keys(contextChanges).length > 0) {
      args.push("--agent-context", mergeContext(item, contextChanges));
    }
    args.push("--json");

    this._runBr(args);
    return { ...this._toIssue(item, undefined, new Set(items.map((i) => i.id))), ...changes, updated: new Date().toISOString() };
  }

  /**
   * Atomic check-and-set claim, backed by `br update --claim`.
   *
   * br 0.2.x provides the exclusivity primitive natively: `--claim` sets
   * assignee=actor + status=in_progress and REFUSES (exit 4,
   * `claim: issue X already assigned to Y`) when the issue is already held.
   * That refusal is evaluated inside br's own transaction, so two racing
   * agents cannot both win.
   *
   * CLAIM AND LEASE STAMP ARE NOW ONE CALL. `--claim` and `--agent-context`
   * travel together, and br rolls the context write back when the claim is
   * refused (verified: a refused claimant's context does not land). So the
   * holder and the lease stamp can no longer disagree — previously the stamp
   * was a separate sidecar write with a crash window between them.
   *
   * KNOWN NON-PARITY — stale takeover is still not atomic, and cannot be made
   * so with br's current surface: `--claim` refuses ANY held issue, and
   * `--assignee` has no compare-and-set precondition. Expiring a lease
   * therefore takes two calls (clear the assignee, then claim). The
   * interleaving `A.clear → A.claim → B.clear → B.claim` silently displaces A.
   * The two-call form is kept over a blind single `--assignee` write precisely
   * because `--claim` still refuses the commoner `A.clear → B.clear → A.claim`
   * ordering. The window is bounded by TTL expiry rather than by contention,
   * so it is far narrower than the no-gate-at-all case this replaces — but it
   * is real, and `tasks.backend: json` is the backend with an atomic takeover.
   *
   * @param {string} id
   * @param {string} owner
   * @param {{ branch?: string, pr?: string, ttlMs?: number }} [opts]
   * @returns {Promise<object>}
   */
  async claim(id, owner, opts = {}) {
    assertWritable(this.projectRoot, "beads");
    const claimant = normalizeOwner(owner);
    // One scan serves both the id resolution and the precondition read.
    const items = this._scan();
    const item = this._resolve(id, items);
    const current = this._toIssue(item, undefined, new Set(items.map((i) => i.id)));

    // Shared precondition — identical refusal semantics and error codes as the
    // json backend, so callers do not branch on backend.
    requireClaimable(current, claimant, { ttlMs: opts.ttlMs ?? DEFAULT_CLAIM_TTL_MS });

    const held = current.owner;
    const idempotent = held === claimant;
    const takingOver = Boolean(held) && !idempotent;

    const changes = {
      // An idempotent re-claim inside a live lease keeps its original stamp so
      // a resumed session is not penalised; a takeover starts a fresh lease.
      claimed_at: idempotent && current.claimed_at ? current.claimed_at : new Date().toISOString(),
    };
    if (opts.branch !== undefined) changes.branch = opts.branch;
    if (opts.pr !== undefined) changes.pr = opts.pr;
    // Record what release() should restore status to, write-once: an
    // idempotent re-claim or a takeover on a stale lease must not clobber the
    // ORIGINAL pre-claim status with "in_progress" (adev-plugin-idqa —
    // claim() flips status to in_progress but a naive release() undo either
    // leaves it stranded or, worse, hardcodes a restore to "open" regardless
    // of what the issue's status actually was before the claim).
    if (readMeta(item).pre_claim_status === undefined) {
      changes.pre_claim_status = current.status;
    }
    // Read-modify-write: a bare {claimed_at} write would erase epicId,
    // planRef, spec_ref, branch and pr, since br replaces agent_context wholesale.
    const context = mergeContext(item, changes);

    if (takingOver) {
      // requireClaimable already established the lease is expired. br will not
      // reassign a held issue, so clear it first — the non-atomic step called
      // out above.
      this._runBr(["update", this._brId(item.id), "--assignee", "", "--json"]);
    }

    if (idempotent) {
      // Already ours: no claim to take, just refresh branch/pr and keep the
      // status where a claim would put it.
      this._runBr(["update", this._brId(item.id), "--status", "in_progress", "--agent-context", context, "--json"]);
    } else {
      try {
        this._runBr([
          "--actor",
          claimant,
          "update",
          this._brId(item.id),
          "--claim",
          "--agent-context",
          context,
          "--json",
        ]);
      } catch (err) {
        // Backstop for the race requireClaimable cannot see: br's refusal is
        // evaluated inside its transaction, so a claimant that arrived between
        // our read and this write is refused HERE, not above. Re-raise under
        // the shared code so it reaches CLI exit 2 (halt) instead of exit 1
        // (warn and continue) — the preflight gate must not open on a refusal.
        if (/already assigned to/i.test(err.message)) {
          const conflict = new Error(
            `Issue ${id} is already claimed (beads refused the claim for "${claimant}"): ` +
              `${err.message.replace(/\s+/g, " ").slice(0, 200)}`
          );
          conflict.code = "ISSUE_ALREADY_CLAIMED";
          throw conflict;
        }
        throw err;
      }
    }

    const result = { ...current, ...changes, owner: claimant, status: "in_progress" };
    if (takingOver) {
      result.takeover = {
        previous_owner: held,
        previous_claimed_at: current.claimed_at ?? null,
      };
    }
    return result;
  }

  /**
   * Release a claim: clears br's `assignee` and the `claimed_at` stamp in ONE
   * call, so the two cannot disagree. `branch`/`pr` are deliberately left in
   * place — they record where the work went, not who is holding it. TTL-blind,
   * matching the json backend.
   *
   * `claim()` unconditionally drives status to `in_progress` (either via br's
   * own `--claim` or the idempotent re-claim's explicit `--status
   * in_progress`), so release is not fully claim's inverse unless it undoes
   * that transition too. Without this, a released issue has no owner and no
   * `claimed_at` — nothing left to expire — so it sits `in_progress` forever,
   * reading as active work by nobody to any `in_progress` scan (adev-plugin-idqa).
   *
   * Restores the status `claim()` recorded in `pre_claim_status`, not a
   * hardcoded `"open"` — an issue can be claimed from any pre-claim status
   * (not only `open`), and a blind restore-to-open would silently discard
   * whatever that status actually was. The restore is conditional on the
   * CURRENT status still being exactly `in_progress`: `close()` does not
   * clear the assignee, so a claim can outlive its issue being closed, and
   * releasing that lingering claim must not resurrect a closed issue back to
   * its pre-claim status. If something else moved the status in the
   * meantime, that change is left alone rather than stomped on. The marker
   * is cleared either way. An issue with no marker (claimed by a pre-fix
   * build, or before this fix ever ran) gets today's exact behavior: status
   * untouched.
   *
   * @param {string} id
   * @param {string} owner
   * @param {{ force?: boolean }} [opts]
   */
  async release(id, owner, opts = {}) {
    assertWritable(this.projectRoot, "beads");
    const claimant = normalizeOwner(owner);
    const items = this._scan();
    const item = this._resolve(id, items);
    const current = this._toIssue(item, undefined, new Set(items.map((i) => i.id)));

    requireReleasable(current, claimant, { force: opts.force === true });

    if (!current.owner) return current; // idempotent no-op

    const meta = readMeta(item);
    const contextChanges = { claimed_at: undefined };
    let nextStatus = current.status;
    if (meta.pre_claim_status !== undefined) {
      contextChanges.pre_claim_status = undefined;
      if (current.status === "in_progress") {
        nextStatus = meta.pre_claim_status;
      }
    }

    const args = [
      "update",
      this._brId(item.id),
      "--assignee",
      "",
      "--agent-context",
      mergeContext(item, contextChanges),
      // br's anti-regression guard on `update --agent-context` refuses a write
      // under half the current field's length. Stripping claimed_at/
      // pre_claim_status is exactly that shrink on every release, and it is
      // this adapter's own deliberate mergeContext() output, not an
      // accidental overwrite — so the guard is a false positive for this
      // caller specifically. Unrelated to `opts.force` above, which is a
      // separate, pre-existing non-holder-bypass concept.
      "--force",
      "--json",
    ];
    if (nextStatus !== current.status) args.push("--status", nextStatus);
    this._runBr(args);

    return { ...current, owner: undefined, claimed_at: undefined, status: nextStatus };
  }

  async close(id, reason) {
    assertWritable(this.projectRoot, "beads");
    const item = this._resolve(id, this._scan());
    this._runBr(["close", this._brId(item.id), "--reason", reason]);
    return { id: item.id, status: "closed", notes: `Closed: ${reason}`, updated: new Date().toISOString() };
  }

  /**
   * Fetch dependency edges for every item that has any, in ONE `br show` call
   * (issue-bum897).
   *
   * `br list --json` reports only `dependency_count`, not the endpoints, so
   * edges need `br show` — which accepts many ids at once. Querying per issue
   * would be 300+ subprocess round trips on a board this size, so only items
   * br says actually have edges are requested, and they go in a single call.
   *
   * br answers in its own id namespace, which is now also the ID adev reports,
   * so the returned map is br id to br ids with no translation.
   *
   * Read-only and best-effort: a failure here degrades to "no edges known"
   * rather than making the whole board unreadable.
   *
   * @param {object[]} items - raw br records from `_scan()`
   * @returns {Map<string, string[]> & { parents: Map<string, string> }} br id -> br ids it
   *   depends on; `parents` maps a child's br id to its native parent's br id
   */
  _fetchEdges(items) {
    // An item whose ID is not a valid issue ID is left out of the request (it
    // loses its edges) rather than sent: a reading verb must not fail a whole
    // board over one odd ID, and the ID must not reach br's argv unchecked.
    const withEdges = items.filter((i) => (i.dependency_count || 0) > 0 && isIssueId(i.id));
    const edges = Object.assign(new Map(), { parents: new Map() });
    if (withEdges.length === 0) return edges;

    try {
      const raw = this._runBr(["show", ...withEdges.map((i) => i.id), "--json"]);
      const parsed = JSON.parse(raw);
      for (const rec of Array.isArray(parsed) ? parsed : [parsed]) {
        const deps = Array.isArray(rec?.dependencies) ? rec.dependencies : [];
        // Only "blocks" is a hard blocker; "parent-child" (epic membership)
        // and "related" (informational cross-reference) must not exclude an
        // issue from candidacy the way hasOpenBlockingDependencies treats
        // every entry in this array (`br dep add` defaults to "blocks" for
        // an actual blocker).
        edges.set(
          rec.id,
          deps.filter((d) => d.dependency_type === "blocks").map((d) => d.id),
        );
        const parent = deps.find((d) => d.dependency_type === "parent-child");
        if (parent) edges.parents.set(rec.id, parent.id);
      }
    } catch {
      return Object.assign(new Map(), { parents: new Map() });
    }
    return edges;
  }

  async list(filters = {}) {
    const scanned = this._scan();
    const edges = this._fetchEdges(scanned);
    const brIds = new Set(scanned.map((i) => i.id));
    let result = scanned
      // Epics are the `listEpics()` collection, mirroring the json backend's
      // separate `epics` array.
      .filter((item) => !this._isEpic(item))
      .map((item) => this._toIssue(item, edges, brIds, scanned));

    if (filters.status) result = result.filter((i) => i.status === filters.status);
    if (filters.type) result = result.filter((i) => i.type === filters.type);
    if (filters.epicId) {
      // The filter may name an epic by a former ID, and an item may record its epic that way.
      const want = this._canonLink(filters.epicId, scanned);
      result = result.filter((i) => i.epicId === want);
    }
    if (filters.planRef) result = result.filter((i) => i.planRef === filters.planRef);

    return result;
  }

  async get(input) {
    const items = this._scan();
    let item;
    try {
      item = this._resolve(input, items);
    } catch (err) {
      if (err.code === "NOT_FOUND") return null;
      throw err;
    }
    const brIds = new Set(items.map((i) => i.id));
    return this._isEpic(item) ? this._toEpic(item, brIds) : this._toIssue(item, this._fetchEdges([item]), brIds, items);
  }

  /**
   * Epics: native br issues of type `epic`, plus boards written before this
   * model whose `external_ref` is an adev-minted `epic-…` ID. No local store is
   * involved.
   */
  async listEpics(filters = {}) {
    const scanned = this._scan();
    const brIds = new Set(scanned.map((i) => i.id));
    let result = scanned
      .filter((item) => this._isEpic(item))
      .map((item) => this._toEpic(item, brIds));

    if (filters.status) result = result.filter((e) => e.status === filters.status);
    if (filters.milestone) result = result.filter((e) => e.milestone === filters.milestone);

    return result;
  }

  /**
   * Create a legacy epic.
   * @deprecated Use create({ type: "epic", ... }) instead.
   *             Set ADEV_DEPRECATION_WARN=1 to see a warning.
   */
  async createEpic(epicData) {
    assertWritable(this.projectRoot, "beads");
    if (process.env.ADEV_DEPRECATION_WARN === "1") {
      console.warn("createEpic is deprecated; use create() instead. See task-management charter rev 3.");
    }
    const epic = validateEpic(epicData);
    // br assigns the ID; a supplied one is recorded as the first alias (see create()).
    const aliases = this._createAliases({ ...epic, aliases: epicData.aliases });
    const ref = epicData.external_ref ?? "";
    if (typeof ref !== "string") {
      const err = new Error("external_ref must be a string when provided");
      err.code = "INVALID_EXTERNAL_REF";
      throw err;
    }

    const args = ["create", epic.title, "--type", "epic", "--priority", String(epic.priority ?? 2)];
    if (epic.notes) args.push("--description", String(epic.notes));
    if (ref !== "") args.push(`--external-ref=${ref}`);
    args.push("--agent-context", JSON.stringify({ [ADEV_CONTEXT_KEY]: contextFrom({ ...epic, aliases: aliases.length ? aliases : undefined }) }));
    args.push("--json");

    const brId = this._createdId(this._runBr(args));
    return { ...epic, id: brId, aliases, external_ref: ref };
  }

  /**
   * Update a legacy epic.
   * @deprecated Use update(id, changes) instead.
   *             Set ADEV_DEPRECATION_WARN=1 to see a warning.
   */
  async updateEpic(id, changes) {
    assertWritable(this.projectRoot, "beads");
    if (process.env.ADEV_DEPRECATION_WARN === "1") {
      console.warn("updateEpic is deprecated; use update() instead. See task-management charter rev 3.");
    }
    const items = this._scan();
    const item = this._resolve(id, items);
    if (!this._isEpic(item)) throw notFound(id);

    const args = ["update", this._brId(item.id)];
    if (changes.status) args.push("--status", changes.status);
    if (changes.title) args.push("--title", String(changes.title));
    if (changes.notes !== undefined) args.push("--description", String(changes.notes));
    if ("milestone" in changes) args.push("--agent-context", mergeContext(item, { milestone: changes.milestone }));
    args.push("--json");

    this._runBr(args);
    return { ...this._toEpic(item, new Set(items.map((i) => i.id))), ...changes, id: item.id, updated: new Date().toISOString() };
  }

  async addDependency(issueId, dependsOnId) {
    assertWritable(this.projectRoot, "beads");
    const items = this._scan();
    const a = this._resolve(issueId, items);
    const b = this._resolve(dependsOnId, items);
    this._runBr(["dep", "add", this._brId(a.id), this._brId(b.id)]);
  }

  /**
   * Return all descendants of parentId by br id prefix.
   *
   * Prefix-matches br ids (`fde-pj4r` -> `fde-pj4r.1`), which is also the ID adev
   * reports, rather than following br's native parent-child edges. This keeps
   * the json backend's exact semantics.
   *
   * For legacy IDs and invalid IDs: returns empty list, WITHOUT calling br —
   * so the check stays cheap and works on an adapter built against a path
   * where no board exists.
   *
   * @param {string} parentId
   * @returns {Promise<Array>}
   */
  async walkTree(parentId) {
    // No parseId() gate: real boards mint parent ids (mintFlatId hash
    // suffixes, br --slug ids) that parseId() cannot classify as a
    // non-legacy tiered id, yet still carry literal "<parentId>.<n>"
    // children (eligibility.mjs's epicId scoping relies on the same fact).
    // The prefix match below never consumes parseId()'s structured output,
    // so gating on it only ever suppressed real children.
    if (!parentId || typeof parentId !== "string") return [];

    // A former ID names the same root: resolve it first, then prefix-match br IDs.
    let rootId = parentId;
    try {
      rootId = this._resolve(parentId, this._scan()).id;
    } catch (err) {
      if (err.code !== "NOT_FOUND") throw err;
    }
    const prefix = `${rootId}.`;
    return (await this.list({}))
      .filter((i) => i.id.startsWith(prefix))
      .sort((a, b) => a.id.localeCompare(b.id));
  }
}

export default BeadsAdapter;
