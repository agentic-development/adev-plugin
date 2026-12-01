/**
 * `adev issues migrate` — convert the issue board between backends.
 *
 * Spec: .context-index/specs/features/task-management/backend-migration.spec.md
 * Plan: .context-index/specs/features/task-management/backend-migration.plan.md
 *
 * Contract (new-pattern CLI helper):
 *   - exports `run({ projectRoot, argv, manifest })` returning a numeric exit code
 *   - exports `help()` printing usage to stdout
 *
 * Plan-task 3 lands argument parsing + environment validation. Subsequent
 * tasks fill in source-read, dry-run, live loop, dependency replay, and
 * report/cleanup.
 *
 * Uses only Node.js built-ins.
 */

import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { randomBytes } from "node:crypto";

import { SUPPORTED_BACKENDS, DEFAULT_BACKEND, getIssueManager } from "../issues/registry.mjs";
import { resolveStorageRoot } from "../issues/resolve-root.mjs";
import { assertAliases, echoValue, normalizeAliases, resolveIssueId } from "../issues/identity.mjs";
import { migrateToGithub, createGithubOutput } from "../issues/github/migrate.mjs";

const READONLY_BACKENDS = new Set(["file"]);
const MIGRATE_STATE_REL = join(".context-index", "tasks", ".migrate-state.json");

/**
 * Schema for `.context-index/tasks/.migrate-state.json` (SA-1 inline reference):
 *
 *   {
 *     "source": "<backend-name>",
 *     "target": "<backend-name>",
 *     "last_successful_index": <integer 0-N>,
 *     "scope_args": { "includeClosed": <boolean> }
 *   }
 *
 * Written via atomic temp-rename after each successful target adapter call
 * (per-item granularity per SA-2 — see plan task 6). On successful run
 * completion, the file is removed by the verb's run() (plan task 8).
 */

/**
 * Atomic write via temp-rename, mirroring `lib/build-state.mjs::atomicWriteJson`.
 * Used for `.migrate-state.json` (SA-2 per-item state file).
 *
 * @param {string} filePath
 * @param {object} data
 */
function atomicWriteJson(filePath, data) {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tmpPath = filePath + "." + randomBytes(4).toString("hex") + ".tmp";
  writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n");
  try {
    renameSync(tmpPath, filePath);
  } catch (err) {
    try { unlinkSync(tmpPath); } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Best-effort removal of a path. Tolerates ENOENT.
 * @param {string} p
 */
function safeUnlink(p) {
  try {
    unlinkSync(p);
  } catch (err) {
    if (err && err.code !== "ENOENT") {
      // Surface non-ENOENT errors so operator sees them, but don't throw —
      // cleanup is best-effort.
      console.error(`warning: failed to remove ${p}: ${err.message}`);
    }
  }
}

/**
 * Build a synthetic manifest object that overrides `tasks.backend` to the
 * supplied source value. Used to drive `getIssueManager()` against the
 * source backend without mutating the caller's manifest.
 *
 * @param {object|null} manifest
 * @param {string} source
 * @returns {object}
 */
function overrideManifestBackend(manifest, source) {
  const base = manifest && typeof manifest === "object" ? manifest : {};
  const tasks = (base.tasks && typeof base.tasks === "object") ? base.tasks : {};
  return { ...base, tasks: { ...tasks, backend: source } };
}

/**
 * Read items and epics from the source backend, applying the scope filter.
 *
 * @param {object} args
 * @param {string} args.projectRoot - Absolute project root
 * @param {string} args.source - Source backend name (json|file|beads)
 * @param {boolean} args.includeClosed - When true, retain closed items
 * @param {object|null} args.manifest - Loaded manifest (passed through to adapter)
 * @returns {Promise<{ adapter: object, issues: object[], epics: object[] }>}
 * @throws {Error} with code MIGRATE_SOURCE_INVALID on adapter parse failures
 */
export async function readSource({ projectRoot, source, includeClosed, manifest }) {
  const overridden = overrideManifestBackend(manifest, source);
  let adapter;
  try {
    adapter = getIssueManager(overridden, projectRoot);
  } catch (err) {
    const out = new Error(
      `MIGRATE_SOURCE_INVALID: failed to construct ${source} adapter at ` +
        `${projectRoot}: ${err.message}`,
    );
    out.code = "MIGRATE_SOURCE_INVALID";
    out.cause = err;
    throw out;
  }

  let issues;
  let epics;
  try {
    issues = await adapter.list({});
    epics = await adapter.listEpics({});
  } catch (err) {
    // Bubble adapter parse errors with a path-aware MIGRATE_SOURCE_INVALID
    // message. The adapter's own error.message typically includes the
    // offending file (e.g., MALFORMED_BOARD on tasks.json).
    const out = new Error(
      `MIGRATE_SOURCE_INVALID: failed to read ${source} source at ` +
        `${projectRoot}: ${err.message}`,
    );
    out.code = "MIGRATE_SOURCE_INVALID";
    out.cause = err;
    throw out;
  }

  if (!includeClosed) {
    issues = issues.filter((i) => i.status !== "closed");
    epics = epics.filter((e) => e.status !== "closed");
  }

  return { adapter, issues, epics };
}

/**
 * Read items + epics from the TARGET backend for dry-run idempotency
 * counting (Behavior 11/15). Returns empty arrays on adapter construction
 * failure — a fresh target board is the expected state.
 *
 * @param {object} args
 * @param {string} args.projectRoot
 * @param {string} args.target - Target backend name
 * @param {object|null} args.manifest
 * @returns {Promise<{ issues: object[], epics: object[] }>}
 */
async function readTarget({ projectRoot, target, manifest }) {
  const overridden = overrideManifestBackend(manifest, target);
  let adapter;
  try {
    adapter = getIssueManager(overridden, projectRoot);
  } catch {
    return { issues: [], epics: [] };
  }
  let issues = [];
  let epics = [];
  try {
    issues = await adapter.list({});
  } catch {
    /* empty target — fresh board */
  }
  try {
    epics = await adapter.listEpics({});
  } catch {
    /* empty target — fresh board */
  }
  return { issues, epics };
}

/** One pre-write failure: the source ID and code, and a message with every board value escaped and capped. */
export function failureEntry(sourceId, err) {
  return { source_id: echoValue(sourceId), code: err?.code ?? "MIGRATE_PREWRITE_FAILED", message: echoValue(err?.message ?? String(err)) };
}

/**
 * Failures in the order of the source items they name (issues, then epics), whichever
 * check found them first.
 *
 * @param {Array<{ source_id: string }>} failures
 * @param {object[]} sourceItems
 */
export function orderFailures(failures, sourceItems) {
  const position = new Map(sourceItems.map((item, n) => [echoValue(item.id), n]));
  return [...failures].sort((a, b) => (position.get(a.source_id) ?? 0) - (position.get(b.source_id) ?? 0));
}

/**
 * Every pre-write check that applies to one source item at a time, run over ALL in-scope
 * items so one result names them all. An item already on the target is skipped: only an
 * item about to be created needs its aliases to be valid.
 *
 * @param {object[]} sourceItems
 * @param {Set<string>} alreadyMigratedIds
 * @param {Array<{ source_id: string, code: string, message: string }>} failures - extended in place
 */
export function checkAliasesPreWrite(sourceItems, alreadyMigratedIds, failures) {
  const failed = new Set(failures.map((f) => f.source_id));
  for (const item of sourceItems) {
    if (alreadyMigratedIds.has(item.id) || failed.has(echoValue(item.id))) continue;
    try {
      assertAliases(projectForCreate(item).aliases, item.id);
    } catch (err) {
      failures.push(failureEntry(item.id, err));
    }
  }
}

/**
 * Count items already migrated to the target backend.
 *
 * A source item is already migrated when its ID is an alias of a target item:
 * every migration records the source ID as the first alias of what it creates,
 * so the target itself says what was carried over, with no state file, sidecar
 * or title match to disagree with it. A source ID held by two target items
 * throws `AMBIGUOUS_ALIAS` naming both, and nothing is skipped or created on a
 * guess.
 *
 * @param {object} args
 * @param {string} args.projectRoot
 * @param {string} args.source
 * @param {string} args.target
 * @param {object[]} args.sourceIssues
 * @param {object[]} args.sourceEpics
 * @param {object[]} args.targetIssues - as the target adapter reports them, `aliases` included
 * @param {object[]} args.targetEpics
 * @param {Array<{ source_id: string, code: string, message: string }>} [args.failures] - when given,
 *   a source ID held by two target items is recorded here and skipped instead of thrown
 * @returns {{ issues: number, epics: number, sourceIssueIds: Set<string>, sourceEpicIds: Set<string>, targetIdBySource: Map<string, string> }}
 *   The returned Sets carry the SOURCE ids that were detected as already
 *   migrated, for live-loop idempotency; `targetIdBySource` maps each of them to
 *   the target item holding it, so links to it can be written as target IDs.
 * @throws {Error & { code: "AMBIGUOUS_ALIAS", ids: string[] }}
 */
export function computeAlreadyMigrated({
  source,
  target,
  sourceIssues,
  sourceEpics,
  targetIssues,
  targetEpics,
  failures,
}) {
  const sourceIssueIds = new Set();
  const sourceEpicIds = new Set();
  const targetIdBySource = new Map();

  // Other direction pairs (file→x, x→file) are blocked earlier by
  // MIGRATE_TARGET_READONLY / MIGRATE_UNKNOWN_BACKEND.
  const supported = (source === "json" && target === "beads") || (source === "beads" && target === "json");
  if (supported) {
    const migrated = (sourceItems, targetItems, into) => {
      const scan = (targetItems || []).map((t) => ({ id: t.id, aliases: t.aliases ?? [] }));
      for (const item of sourceItems) {
        let hit;
        try {
          hit = resolveIssueId(item.id, scan);
        } catch (err) {
          if (!failures || err.code !== "AMBIGUOUS_ALIAS") throw err;
          failures.push(failureEntry(item.id, err));
          continue;
        }
        if (hit) {
          into.add(item.id);
          targetIdBySource.set(item.id, hit.id);
        }
      }
    };
    migrated(sourceIssues, targetIssues, sourceIssueIds);
    migrated(sourceEpics, targetEpics, sourceEpicIds);
  }

  return {
    issues: sourceIssueIds.size,
    epics: sourceEpicIds.size,
    sourceIssueIds,
    sourceEpicIds,
    targetIdBySource,
  };
}

/**
 * Count in-scope dependency edges. An edge is in-scope when both its source
 * issue AND its target issue are in the source-issue set.
 *
 * @param {object[]} sourceIssues
 * @returns {{ total: number, edges: Array<{ from: string, to: string }> }}
 */
export function computeInScopeEdges(sourceIssues) {
  const inScope = new Set(sourceIssues.map((i) => i.id));
  const edges = [];
  for (const issue of sourceIssues) {
    for (const dep of issue.dependencies || []) {
      if (inScope.has(dep)) {
        edges.push({ from: issue.id, to: dep });
      }
    }
  }
  return { total: edges.length, edges };
}

/**
 * Read and validate `.context-index/tasks/.migrate-state.json`. Returns
 * `{ startIndex }` where `startIndex` is either 0 (no resume) or
 * `last_successful_index + 1` (resume from next item).
 *
 * Per Procedure Step 2, when the state file exists and its `source` or
 * `target` does not match the current invocation, throws
 * `MIGRATE_RESUME_MISMATCH` so the operator must reconcile manually before
 * a new migration begins.
 *
 * @param {object} args
 * @param {string} args.projectRoot
 * @param {string} args.source
 * @param {string} args.target
 * @param {object} [args.scopeArgs]
 * @returns {{ startIndex: number, resumed: boolean }}
 */
export function loadResumeState({ projectRoot, source, target, scopeArgs, strictScope = false }) {
  const path = join(projectRoot, MIGRATE_STATE_REL);
  if (!existsSync(path)) return { startIndex: 0, resumed: false };

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    const out = new Error(
      `MIGRATE_RESUME_INVALID: failed to parse ${path}: ${err.message}. ` +
        "Delete the file or fix it manually before retrying.",
    );
    out.code = "MIGRATE_RESUME_INVALID";
    throw out;
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    const out = new Error(
      `MIGRATE_RESUME_INVALID: ${path} is not a JSON object. ` +
        "Delete the file or fix it manually before retrying.",
    );
    out.code = "MIGRATE_RESUME_INVALID";
    throw out;
  }

  if (parsed.source !== source || parsed.target !== target) {
    const out = new Error(
      `MIGRATE_RESUME_MISMATCH: ${path} records a different migration ` +
        `(source='${parsed.source}', target='${parsed.target}') than the current ` +
        `invocation (source='${source}', target='${target}'). ` +
        "Delete the state file or re-run with matching arguments before resuming.",
    );
    out.code = "MIGRATE_RESUME_MISMATCH";
    throw out;
  }

  // A github migration publishes exactly the scope the operator confirmed on the
  // earlier run, so a github target refuses any scope it cannot match.
  if (strictScope) {
    const recorded = parsed.scope_args?.includeClosed;
    if (typeof recorded !== "boolean") {
      const out = new Error(
        `MIGRATE_RESUME_INVALID: ${path} records no boolean scope_args.includeClosed. ` +
          "Delete the file or fix it manually before retrying.",
      );
      out.code = "MIGRATE_RESUME_INVALID";
      throw out;
    }
    if (recorded !== scopeArgs.includeClosed) {
      const out = new Error(
        `MIGRATE_RESUME_MISMATCH: ${path} records includeClosed=${recorded} but this run uses ` +
          `includeClosed=${scopeArgs.includeClosed}. Re-run ${recorded ? "with" : "without"} --include-closed ` +
          "to resume the recorded scope, or delete the state file to start over with this one.",
      );
      out.code = "MIGRATE_RESUME_MISMATCH";
      throw out;
    }
  }

  // Optional scope_args match: warn if differs but don't refuse — the
  // scope only affects which items are in the iteration order; the
  // last_successful_index is still a valid offset into the new order if
  // operators understand the trade-off.
  if (
    scopeArgs &&
    parsed.scope_args &&
    parsed.scope_args.includeClosed !== scopeArgs.includeClosed
  ) {
    console.error(
      `warning: resume state recorded includeClosed=${parsed.scope_args.includeClosed} ` +
        `but current invocation uses includeClosed=${scopeArgs.includeClosed}. ` +
        "Resume offset may not align with the new scope; consider deleting the state file.",
    );
  }

  const lastIdx = Number.isInteger(parsed.last_successful_index)
    ? parsed.last_successful_index
    : -1;
  return { startIndex: lastIdx + 1, resumed: true };
}

/**
 * Write the per-item state file atomically.
 *
 * @param {object} args
 * @param {string} args.projectRoot
 * @param {string} args.source
 * @param {string} args.target
 * @param {number} args.lastSuccessfulIndex
 * @param {object} args.scopeArgs
 */
function writeMigrateState({ projectRoot, source, target, lastSuccessfulIndex, scopeArgs }) {
  const path = join(projectRoot, MIGRATE_STATE_REL);
  atomicWriteJson(path, {
    source,
    target,
    last_successful_index: lastSuccessfulIndex,
    scope_args: scopeArgs,
  });
}

/**
 * Remove the per-item state file. Best-effort — tolerates ENOENT.
 *
 * @param {string} projectRoot
 */
export function clearMigrateState(projectRoot) {
  safeUnlink(join(projectRoot, MIGRATE_STATE_REL));
}

/**
 * The create payload for one source item. The target assigns its own ID; the
 * source ID travels as the first alias, followed by the aliases the source
 * already had, and the source's reference is carried unchanged. Dependencies
 * are stripped (replayed in a second pass once every endpoint exists), and
 * `created`/`updated` are stripped so the target stamps its own timestamps.
 *
 * A source ID the alias predicate refuses (an all-digit or `gh-` value) makes the
 * target's create throw INVALID_ALIAS, which the live loop reports as
 * MIGRATE_PARTIAL_FAILURE naming that item; the resume state keeps the last good index.
 *
 * @param {object} src
 * @returns {object}
 */
function projectForCreate(src) {
  const { id, aliases, external_ref, dependencies, created, updated, ...rest } = src;
  return {
    ...rest,
    aliases: normalizeAliases([id, ...(aliases ?? [])]),
    external_ref: external_ref ?? "",
  };
}

function projectIssueForCreate(src) {
  return projectForCreate(src);
}

function projectEpicForCreate(src) {
  return projectForCreate(src);
}

/**
 * A link from one source item to another, as the target should store it: a value
 * naming a source item (by its ID or one of its aliases) becomes that item's
 * target ID once it exists there. A value that names nothing in scope, or whose
 * target does not exist yet, is returned as given.
 *
 * @param {Array<{ id: string, aliases?: string[] }>} sourceScan
 * @param {Map<string, string>} targetIdBySource
 * @returns {(value: string | undefined) => string | undefined}
 */
function linkRewriter(sourceScan, targetIdBySource) {
  return (value) => {
    if (typeof value !== "string" || value === "") return value;
    let sourceId = value;
    try {
      sourceId = resolveIssueId(value, sourceScan)?.id ?? value;
    } catch {
      // An alias two source items hold names no single item: left as given.
    }
    return targetIdBySource.get(sourceId) ?? value;
  };
}

/**
 * Run the live migration loop for issues and epics.
 *
 * Iterates `sourceIssues` starting at `startIndex`. For each item not in
 * `alreadyMigratedIssueIds`, calls `targetAdapter.create()`. On success,
 * atomically updates `.migrate-state.json` with the new
 * `last_successful_index`. On adapter failure, writes the final state and
 * throws `MIGRATE_PARTIAL_FAILURE` with the underlying adapter stderr
 * verbatim (SEC-1).
 *
 * Epics are migrated BEFORE issues, so an issue's `epicId` is written as the epic's
 * target ID. Per Behavior 9/10 epics use `createEpic()`.
 *
 * @param {object} args
 * @returns {Promise<{ created: { issues: number, epics: number }, skipped: number, lastSuccessfulIndex: number, errors: object[] }>}
 */
export async function runLiveMigration({
  projectRoot,
  source,
  target,
  sourceAdapter,
  targetAdapter,
  sourceIssues,
  sourceEpics,
  alreadyMigratedIssueIds,
  alreadyMigratedEpicIds,
  alreadyMigratedTargets = new Map(),
  startIndex = 0,
  scopeArgs = { includeClosed: false },
}) {
  const created = { issues: 0, epics: 0 };
  let skipped = 0;
  const errors = [];
  let lastSuccessfulIndex = startIndex - 1;
  // Source ID -> target ID: seeded from what the target already holds, extended as
  // items are created, so every link is written as a target ID.
  const targetIdBySource = new Map(alreadyMigratedTargets);
  const rewrite = linkRewriter(
    [...sourceIssues, ...sourceEpics].map((i) => ({ id: i.id, aliases: i.aliases ?? [] })),
    targetIdBySource,
  );

  // ---- Epics loop ----
  // Epics go first so an issue's `epicId` can be written as the epic's target ID. They are
  // not part of the index-based resume model: an epic that already exists on the target is
  // skipped by `alreadyMigratedEpicIds`, so a failed epic create resumes at the first
  // issue index and a re-run never duplicates one.
  for (let j = 0; j < sourceEpics.length; j++) {
    const sourceEpic = sourceEpics[j];
    if (alreadyMigratedEpicIds.has(sourceEpic.id)) {
      skipped++;
      continue;
    }
    const payload = projectEpicForCreate(sourceEpic);
    try {
      const made = await targetAdapter.createEpic(payload);
      if (made?.id) targetIdBySource.set(sourceEpic.id, made.id);
      created.epics++;
    } catch (err) {
      const stderr = (err && err.stderr) || (err && err.message) || String(err);
      const failureMessage =
        `MIGRATE_PARTIAL_FAILURE: target adapter '${target}' failed on epic ` +
        `'${sourceEpic.id}' (epic index ${j}). Underlying error: ${stderr}`;
      errors.push({ id: sourceEpic.id, index: sourceIssues.length + j, stderr });
      writeMigrateState({
        projectRoot,
        source,
        target,
        lastSuccessfulIndex,
        scopeArgs,
      });
      const out = new Error(failureMessage);
      out.code = "MIGRATE_PARTIAL_FAILURE";
      out.failingItemId = sourceEpic.id;
      out.errors = errors;
      out.cause = err;
      console.error(stderr);
      throw out;
    }
  }

  // ---- Issues loop ----
  for (let i = startIndex; i < sourceIssues.length; i++) {
    const sourceIssue = sourceIssues[i];
    if (alreadyMigratedIssueIds.has(sourceIssue.id)) {
      skipped++;
      lastSuccessfulIndex = i;
      writeMigrateState({
        projectRoot,
        source,
        target,
        lastSuccessfulIndex,
        scopeArgs,
      });
      continue;
    }

    const payload = projectIssueForCreate(sourceIssue);
    if (payload.parent_id !== undefined) payload.parent_id = rewrite(payload.parent_id);
    if (payload.epicId !== undefined) payload.epicId = rewrite(payload.epicId);

    try {
      const made = await targetAdapter.create(payload);
      if (made?.id) targetIdBySource.set(sourceIssue.id, made.id);
      created.issues++;
      lastSuccessfulIndex = i;
      writeMigrateState({
        projectRoot,
        source,
        target,
        lastSuccessfulIndex,
        scopeArgs,
      });
    } catch (err) {
      // Preserve adapter stderr verbatim per SEC-1 (ADR 0014).
      const stderr = (err && err.stderr) || (err && err.message) || String(err);
      const failureMessage =
        `MIGRATE_PARTIAL_FAILURE: target adapter '${target}' failed on item ` +
        `'${sourceIssue.id}' (index ${i}). Underlying error: ${stderr}`;
      // Persist final state so a subsequent run can resume from i (next index = lastSuccessfulIndex + 1).
      writeMigrateState({
        projectRoot,
        source,
        target,
        lastSuccessfulIndex,
        scopeArgs,
      });
      errors.push({ id: sourceIssue.id, index: i, stderr });
      const out = new Error(failureMessage);
      out.code = "MIGRATE_PARTIAL_FAILURE";
      out.failingItemId = sourceIssue.id;
      out.failingIndex = i;
      out.adapterStderr = stderr;
      out.errors = errors;
      out.cause = err;
      // Also emit stderr passthrough on the user's terminal at failure time
      // per SEC-1 ADR: stderr is forwarded BOTH in errors[] AND on the
      // terminal so operators see it without re-parsing the JSON report.
      console.error(stderr);
      throw out;
    }
  }

  return {
    created,
    skipped,
    lastSuccessfulIndex,
    errors,
    targetIdBySource,
  };
}

/**
 * Replay dependency edges on the target backend (Procedure Step 6).
 *
 * For json → beads, the verb passes SOURCE ids to `BeadsAdapter.addDependency`,
 * which resolves them as aliases. Edges whose endpoints are out-of-scope
 * (missing from `sourceIssues`) are skipped with a warning.
 *
 * For beads → json, the verb resolves each endpoint's TARGET id through the
 * aliases the target adapter's `list()` reports (each migrated item holds its
 * source id as an alias). An endpoint that resolves to nothing, or to two items,
 * skips the edge with a warning.
 *
 * @param {object} args
 * @param {string} args.projectRoot
 * @param {string} args.source
 * @param {string} args.target
 * @param {object[]} args.sourceIssues
 * @param {object} args.targetAdapter
 * @param {Map<string, string>} [args.targetIdBySource] - source ID to target ID for every
 *   item created or already present; consulted before the alias index
 * @returns {Promise<{ replayed: number, skippedEdges: Array<{ from: string, to: string }> }>}
 */
export async function replayDependencies({
  projectRoot,
  source,
  target,
  sourceIssues,
  targetAdapter,
  targetIdBySource = new Map(),
}) {
  const inScopeIds = new Set(sourceIssues.map((i) => i.id));
  const sourceScan = sourceIssues.map((i) => ({ id: i.id, aliases: i.aliases ?? [] }));
  // An edge endpoint may name a source item by an alias; it is first resolved to
  // that item's source ID.
  const canonSource = (value) => {
    try {
      return resolveIssueId(value, sourceScan)?.id ?? value;
    } catch {
      return value;
    }
  };
  const skippedEdges = [];
  let replayed = 0;

  // For beads → json, build an index from source id → target id from the
  // aliases the migration recorded on the target.
  let targetIdResolver = null;
  if (source === "beads" && target === "json") {
    let targetItems = [];
    try {
      targetItems = await targetAdapter.list();
    } catch {
      targetItems = [];
    }
    const idIndex = new Map();
    for (const t of targetItems) {
      for (const alias of t.aliases ?? []) {
        // An alias two items hold names no single target: the edge is skipped.
        idIndex.set(alias, idIndex.has(alias) ? null : t.id);
      }
    }
    targetIdResolver = (sourceId) => idIndex.get(sourceId) || null;
  }

  // For json → beads, the adapter does the source-id-to-target-id lookup
  // internally via beads' `external_ref`. The verb passes source ids verbatim.
  const passthroughResolver = (sourceId) => sourceId;
  const fallbackResolver = targetIdResolver || passthroughResolver;
  const resolveTargetId = (sourceId) => targetIdBySource.get(sourceId) ?? fallbackResolver(sourceId);

  for (const issue of sourceIssues) {
    for (const rawDep of issue.dependencies || []) {
      const dep = canonSource(rawDep);
      // Behavior 14: out-of-scope endpoint → warn + skip.
      if (!inScopeIds.has(dep)) {
        console.error(
          `warning: dependency edge (${issue.id} → ${dep}) skipped — ` +
            `endpoint '${dep}' is out of scope for this migration. ` +
            "Re-run with --include-closed if you want this edge migrated.",
        );
        skippedEdges.push({ from: issue.id, to: dep });
        continue;
      }

      const targetFrom = resolveTargetId(issue.id);
      const targetTo = resolveTargetId(dep);

      if (!targetFrom || !targetTo) {
        const missing = !targetFrom ? issue.id : dep;
        console.error(
          `warning: dependency edge (${issue.id} → ${dep}) skipped — ` +
            `target id resolution failed for source id '${missing}'. ` +
            "The target backend may not contain a matching item " +
            `(check the target's aliases).`,
        );
        skippedEdges.push({ from: issue.id, to: dep });
        continue;
      }

      try {
        await targetAdapter.addDependency(targetFrom, targetTo);
        replayed++;
      } catch (err) {
        // addDependency on both adapters is idempotent and is expected to
        // succeed once the endpoints exist. Any throw here is a real
        // failure — surface it but continue with remaining edges (dependency
        // replay is best-effort; the loop guarantee is "edges to in-scope
        // items get a chance" not "all edges land").
        console.error(
          `warning: addDependency(${targetFrom} → ${targetTo}) failed: ` +
            `${err.message}. Skipping this edge.`,
        );
        skippedEdges.push({ from: issue.id, to: dep });
      }
    }
  }

  return { replayed, skippedEdges };
}

/**
 * Build the live-run JSON report shape (Behavior 16, Live-Run Output Shape).
 *
 * @param {object} args
 * @param {string} args.source
 * @param {string} args.target
 * @param {{ issues: number, epics: number }} args.created
 * @param {number} args.skipped
 * @param {number} args.dependenciesReplayed
 * @param {object[]} [args.errors]
 * @returns {{ source: string, target: string, created: { issues: number, epics: number }, skipped: number, dependencies_replayed: number, manifest_update_suggested: true, errors: object[] }}
 */
export function buildLiveRunReport({
  source,
  target,
  created,
  skipped,
  dependenciesReplayed,
  errors = [],
  failures = [],
}) {
  return {
    source,
    target,
    failures,
    created: { issues: created.issues || 0, epics: created.epics || 0 },
    skipped,
    dependencies_replayed: dependenciesReplayed,
    manifest_update_suggested: true,
    errors,
  };
}

/**
 * Build the manifest-update suggestion text (Behavior 16/19).
 *
 * The verb NEVER writes manifest.yaml. The suggestion text is emitted to
 * stderr (or a clearly labelled stdout section) so the operator can update
 * `tasks.backend` themselves. This holds even under `--auto`.
 *
 * @param {string} target
 * @returns {string}
 */
export function manifestUpdateSuggestion(target) {
  return (
    `Migration complete. Update tasks.backend in .context-index/manifest.yaml ` +
    `to '${target}' to use the migrated board. ` +
    `(This verb never writes the manifest — that change is yours.)`
  );
}

/**
 * Build the dry-run JSON report shape (Behavior 15, Dry-Run Output Shape).
 *
 * @param {object} args
 * @returns {{ source: string, target: string, in_scope: { issues: number, epics: number }, already_migrated: number, would_create: { issues: number, epics: number }, dependencies_to_replay: number }}
 */
export function buildDryRunReport({
  source,
  target,
  sourceIssues,
  sourceEpics,
  alreadyMigrated,
  dependenciesToReplay,
  failures = [],
}) {
  return {
    source,
    target,
    failures,
    in_scope: { issues: sourceIssues.length, epics: sourceEpics.length },
    already_migrated: alreadyMigrated.issues + alreadyMigrated.epics,
    would_create: {
      issues: sourceIssues.length - alreadyMigrated.issues,
      epics: sourceEpics.length - alreadyMigrated.epics,
    },
    dependencies_to_replay: dependenciesToReplay,
  };
}

export function help() {
  console.log(
    "Usage: adev issues migrate --to <backend> [--from <backend>] " +
      "[--include-closed] [--dry-run] [--yes]",
  );
  console.log("");
  console.log("Migrate the configured issue board to a different backend.");
  console.log("");
  console.log("Flags:");
  console.log(`  --to <backend>       Target backend. One of: ${SUPPORTED_BACKENDS.join(", ")}. Required.`);
  console.log("  --from <backend>     Source backend; defaults to manifest tasks.backend.");
  console.log("  --include-closed     Include closed items in scope (default excludes them).");
  console.log("  --dry-run            Print the planned actions as JSON; write nothing.");
  console.log("  --yes                Confirm a github migration's write set without prompting.");
}

/**
 * Parse the argv array supplied by the dispatcher into a structured options
 * object. Throws an error with code MIGRATE_ARG_PARSE for unrecognised flags
 * or missing flag values.
 *
 * @param {string[]} argv
 * @returns {{ to: string|null, from: string|null, includeClosed: boolean, dryRun: boolean, yes: boolean }}
 */
export function parseArgs(argv) {
  const opts = {
    to: null,
    from: null,
    includeClosed: false,
    dryRun: false,
    yes: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--to") {
      i++;
      if (i >= argv.length) {
        const err = new Error("flag --to requires a value");
        err.code = "MIGRATE_ARG_PARSE";
        throw err;
      }
      opts.to = argv[i];
    } else if (a === "--from") {
      i++;
      if (i >= argv.length) {
        const err = new Error("flag --from requires a value");
        err.code = "MIGRATE_ARG_PARSE";
        throw err;
      }
      opts.from = argv[i];
    } else if (a === "--include-closed") {
      opts.includeClosed = true;
    } else if (a === "--dry-run") {
      opts.dryRun = true;
    } else if (a === "--yes") {
      opts.yes = true;
    } else if (a === "--help" || a === "-h") {
      opts.help = true;
    } else if (a === "--auto") {
      // Tolerated for compatibility with other adev verbs (no behavior change
      // per Behavior 19 — the manifest is NEVER written, regardless).
      opts.auto = true;
    } else {
      const err = new Error(`unrecognized argument: ${a}`);
      err.code = "MIGRATE_ARG_PARSE";
      throw err;
    }
  }

  return opts;
}

/**
 * Resolve the source backend from --from or manifest.tasks.backend. Falls
 * back to DEFAULT_BACKEND when neither is set.
 *
 * @param {{ from: string|null }} opts
 * @param {object|null} manifest
 * @returns {string}
 */
function resolveSource(opts, manifest) {
  if (opts.from) return opts.from;
  const fromManifest = manifest && manifest.tasks && manifest.tasks.backend;
  return fromManifest || DEFAULT_BACKEND;
}

/**
 * Validate environment for the chosen target backend. Returns null on
 * success or an `{ code, message }` pair to emit.
 *
 * @param {string} target
 * @returns {Promise<{ code: string, message: string }|null>}
 */
async function validateEnvForTarget(target) {
  if (target !== "beads") return null;
  // Probe `br` lazily via BeadsAdapter so we share the canonical detection
  // path (matches Behavior 7: BEADS_NOT_AVAILABLE before any source state
  // is read).
  const { BeadsAdapter } = await import("../issues/beads-adapter.mjs");
  try {
    // checkBr: true triggers _detectBr() which throws BEADS_NOT_AVAILABLE.
    // The path passed here is never written to; the constructor only uses
    // it to compute dbPath. Use a sentinel that does not exist on disk.
    // eslint-disable-next-line no-new
    new BeadsAdapter("/tmp/issues-migrate-probe", { checkBr: true });
    return null;
  } catch (err) {
    if (err && err.code === "BEADS_NOT_AVAILABLE") {
      return {
        code: "BEADS_NOT_AVAILABLE",
        message:
          "BEADS_NOT_AVAILABLE: target backend 'beads' requires the `br` CLI on PATH. " +
          "Install from https://github.com/Dicklesworthstone/beads_rust then retry.",
      };
    }
    // Surface unexpected errors verbatim — operator-local diagnostic.
    return {
      code: "BEADS_PROBE_FAILED",
      message: `failed to probe br: ${err.message}`,
    };
  }
}

/**
 * Whether a confirmation prompt can be answered: stdin must be a terminal to
 * type into and stderr one to show the prompt on.
 *
 * @param {{ stdin?: { isTTY?: boolean }, stderr?: { isTTY?: boolean } }} [streams]
 * @returns {boolean}
 */
export function isInteractiveTerminal({ stdin = process.stdin, stderr = process.stderr } = {}) {
  return stdin?.isTTY === true && stderr?.isTTY === true;
}

/**
 * One line from `stream` without its line ending. Only a complete line is an
 * answer: EOF before a newline, an already-ended stream or a stream error is
 * null, so a truncated `y` never confirms. The stream is left paused with none
 * of these listeners attached.
 *
 * @param {import("node:stream").Readable} [stream]
 * @returns {Promise<string|null>}
 */
export function readStdinLine(stream = process.stdin) {
  if (stream.readableEnded || stream.destroyed) return Promise.resolve(null);
  return new Promise((resolve) => {
    let buffered = "";
    const finish = (value) => {
      stream.off("data", onData);
      stream.off("end", onEnd);
      stream.off("error", onEnd);
      stream.pause();
      resolve(value);
    };
    const onData = (chunk) => {
      buffered += chunk;
      const at = buffered.indexOf("\n");
      if (at >= 0) finish(buffered.slice(0, at).replace(/\r$/, ""));
    };
    const onEnd = () => finish(null);
    stream.setEncoding("utf8");
    stream.on("data", onData);
    stream.on("end", onEnd);
    stream.on("error", onEnd);
    stream.resume();
  });
}

/**
 * @param {object} args
 * @param {string} args.projectRoot
 * @param {string[]} args.argv
 * @param {object|null} args.manifest
 * @param {Function} [args.exec] - the `gh` spawn of the github transport
 * @param {boolean} [args.isTTY] - whether stdin and stderr are both terminals
 * @param {() => Promise<string|null>} [args.readLine] - the confirmation answer source
 * @param {(ms: number) => Promise<void>} [args.sleep]
 * @param {() => number} [args.now]
 * @param {(s: string) => void} [args.log] - the stdout sink for the JSON report
 * @returns {Promise<number>} exit code
 */
export async function run({
  projectRoot,
  argv,
  manifest,
  exec,
  isTTY = isInteractiveTerminal(),
  readLine = readStdinLine,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
  log = console.log,
}) {
  let opts;
  try {
    opts = parseArgs(argv || []);
  } catch (err) {
    if (err && err.code === "MIGRATE_ARG_PARSE") {
      console.error(`MIGRATE_ARG_PARSE: ${err.message}`);
      help();
      return 1;
    }
    throw err;
  }

  if (opts.help) {
    help();
    return 0;
  }

  // Behavior 4: --to is required.
  if (!opts.to) {
    console.error(
      "MIGRATE_MISSING_TARGET: --to <backend> is required. " +
        `Supported targets: ${SUPPORTED_BACKENDS.join(", ")}`,
    );
    help();
    return 1;
  }

  // Behavior 5: --to must be a known backend. Source list from
  // SUPPORTED_BACKENDS per SEC-2 (no literal duplication).
  if (!SUPPORTED_BACKENDS.includes(opts.to)) {
    console.error(
      `MIGRATE_UNKNOWN_BACKEND: '${opts.to}' is not a supported backend. ` +
        `Supported: ${SUPPORTED_BACKENDS.join(", ")}`,
    );
    return 1;
  }

  const source = resolveSource(opts, manifest);

  // Behavior 6: --to file is read-only-deprecated.
  if (READONLY_BACKENDS.has(opts.to)) {
    console.error(
      `MIGRATE_TARGET_READONLY: target backend '${opts.to}' is read-only-deprecated. ` +
        "Use --to json or --to beads.",
    );
    return 1;
  }

  // Behavior 3: source == target → MIGRATE_NOOP, ahead of the github-source
  // refusal so github → github is a no-op rather than an unsupported migration.
  if (source === opts.to) {
    console.error(
      `MIGRATE_NOOP: source and target backends are both '${source}'. Nothing to migrate.`,
    );
    return 1;
  }

  // Migration out of a GitHub board is not supported. Refuse before any adapter
  // is constructed or any state is read or written.
  if (source === "github") {
    console.error(
      "MIGRATE_GITHUB_UNAVAILABLE: github as the migration source is not supported; " +
        "no adapter was constructed and nothing was written.",
    );
    return 1;
  }

  // The source value itself must be a known backend — if --from supplied an
  // unknown value, surface MIGRATE_UNKNOWN_BACKEND symmetrically.
  if (!SUPPORTED_BACKENDS.includes(source)) {
    console.error(
      `MIGRATE_UNKNOWN_BACKEND: source backend '${source}' is not supported. ` +
        `Supported: ${SUPPORTED_BACKENDS.join(", ")}`,
    );
    return 1;
  }

  if (opts.to === "github") {
    const out = createGithubOutput({ log, env: process.env });
    const scopeArgs = { includeClosed: opts.includeClosed };
    let resumeState;
    try {
      resumeState = loadResumeState({ projectRoot, source, target: "github", scopeArgs, strictScope: true });
    } catch (err) {
      if (err && (err.code === "MIGRATE_RESUME_MISMATCH" || err.code === "MIGRATE_RESUME_INVALID")) {
        out.stderr(err.message);
        return 1;
      }
      throw err;
    }
    return migrateToGithub({
      projectRoot,
      storageRoot: resolveStorageRoot(manifest, projectRoot),
      manifest,
      source,
      includeClosed: opts.includeClosed,
      dryRun: opts.dryRun,
      // Only argv's --yes confirms: never the manifest, the environment or the state file.
      // Interactive means stdin and stderr are both TTYs and no --auto; --auto never implies --yes.
      confirm: async () => {
        if (opts.yes === true) return true;
        if (isTTY !== true || opts.auto === true) return "non-interactive";
        out.stderr("Proceed? [y/N] ");
        const answer = await readLine();
        return typeof answer === "string" && /^(y|yes)$/i.test(answer.trim()) ? true : "declined";
      },
      progress: resumeState.resumed ? resumeState.startIndex : null,
      suggestion: manifestUpdateSuggestion("github"),
      resume: {
        write: (lastSuccessfulIndex) => writeMigrateState({ projectRoot, source, target: "github", lastSuccessfulIndex, scopeArgs }),
        clear: () => clearMigrateState(projectRoot),
      },
      out,
      exec,
      now,
      sleep,
    });
  }

  // Behavior 7: probe target environment (br) BEFORE reading any source state.
  const envErr = await validateEnvForTarget(opts.to);
  if (envErr) {
    console.error(envErr.message);
    return 1;
  }

  // Behavior 8 + 12: read source state and apply scope filter.
  let sourceState;
  try {
    sourceState = await readSource({
      projectRoot,
      source,
      includeClosed: opts.includeClosed,
      manifest,
    });
  } catch (err) {
    if (err && err.code === "MIGRATE_SOURCE_INVALID") {
      console.error(err.message);
      return 1;
    }
    throw err;
  }

  // Read target state for idempotency counting (dry-run + live loop).
  const targetState = await readTarget({
    projectRoot,
    target: opts.to,
    manifest,
  });

  const prewriteFailures = [];
  const alreadyMigrated = computeAlreadyMigrated({
    projectRoot,
    source,
    target: opts.to,
    sourceIssues: sourceState.issues,
    sourceEpics: sourceState.epics,
    targetIssues: targetState.issues,
    targetEpics: targetState.epics,
    failures: prewriteFailures,
  });
  checkAliasesPreWrite(sourceState.issues, alreadyMigrated.sourceIssueIds, prewriteFailures);
  checkAliasesPreWrite(sourceState.epics, alreadyMigrated.sourceEpicIds, prewriteFailures);

  const edges = computeInScopeEdges(sourceState.issues);

  // Every per-item check ran over every in-scope item; one failure stops the run before
  // anything is written, and the result names them all.
  if (prewriteFailures.length > 0) {
    const failures = orderFailures(prewriteFailures, [...sourceState.issues, ...sourceState.epics]);
    log(JSON.stringify(opts.dryRun
      ? buildDryRunReport({ source, target: opts.to, sourceIssues: sourceState.issues, sourceEpics: sourceState.epics, alreadyMigrated, dependenciesToReplay: edges.total, failures })
      : buildLiveRunReport({ source, target: opts.to, created: { issues: 0, epics: 0 }, skipped: 0, dependenciesReplayed: 0, failures })));
    console.error(`MIGRATE_PREWRITE_FAILED: ${failures.length} item(s) failed pre-write checks; nothing was written`);
    return 1;
  }

  // Behavior 15 + Postcondition 7: dry-run early exit.
  if (opts.dryRun) {
    const report = buildDryRunReport({
      source,
      target: opts.to,
      sourceIssues: sourceState.issues,
      sourceEpics: sourceState.epics,
      alreadyMigrated,
      dependenciesToReplay: edges.total,
    });
    log(JSON.stringify(report));
    return 0;
  }

  // ---- Live migration path ----

  // Procedure Step 2: load resume state. Refuse on source/target mismatch.
  const scopeArgs = { includeClosed: opts.includeClosed };
  let resume;
  try {
    resume = loadResumeState({
      projectRoot,
      source,
      target: opts.to,
      scopeArgs,
    });
  } catch (err) {
    if (
      err && (err.code === "MIGRATE_RESUME_MISMATCH" || err.code === "MIGRATE_RESUME_INVALID")
    ) {
      console.error(err.message);
      return 1;
    }
    throw err;
  }

  // Construct the target adapter. The source adapter was already returned
  // from readSource; the target adapter needs its own construction (with
  // the manifest backend overridden).
  const targetManifest = overrideManifestBackend(manifest, opts.to);
  let targetAdapter;
  try {
    targetAdapter = getIssueManager(targetManifest, projectRoot);
  } catch (err) {
    console.error(`failed to construct target adapter '${opts.to}': ${err.message}`);
    return 1;
  }

  let liveResult;
  try {
    liveResult = await runLiveMigration({
      projectRoot,
      source,
      target: opts.to,
      sourceAdapter: sourceState.adapter,
      targetAdapter,
      sourceIssues: sourceState.issues,
      sourceEpics: sourceState.epics,
      alreadyMigratedIssueIds: alreadyMigrated.sourceIssueIds,
      alreadyMigratedEpicIds: alreadyMigrated.sourceEpicIds,
      alreadyMigratedTargets: alreadyMigrated.targetIdBySource,
      startIndex: resume.startIndex,
      scopeArgs,
    });
  } catch (err) {
    if (err && err.code === "MIGRATE_PARTIAL_FAILURE") {
      // Emit the partial-failure report on stdout per SEC-1.
      const report = {
        source,
        target: opts.to,
        created: { issues: 0, epics: 0 }, // best-effort; lib doesn't yet expose counts on throw
        skipped: 0,
        dependencies_replayed: 0,
        manifest_update_suggested: false,
        errors: err.errors || [{ stderr: err.adapterStderr || err.message }],
      };
      log(JSON.stringify(report));
      console.error(err.message);
      return 1;
    }
    throw err;
  }

  // Procedure Step 6: replay dependency edges on the target.
  const replayResult = await replayDependencies({
    projectRoot,
    source,
    target: opts.to,
    sourceIssues: sourceState.issues,
    targetAdapter,
    targetIdBySource: liveResult.targetIdBySource,
  });

  // Procedure Step 7: emit final report, print manifest-update suggestion,
  // remove .migrate-state.json. Behavior 19: manifest.yaml is NEVER written.
  const report = buildLiveRunReport({
    source,
    target: opts.to,
    created: liveResult.created,
    skipped: liveResult.skipped,
    dependenciesReplayed: replayResult.replayed,
    errors: liveResult.errors || [],
  });
  log(JSON.stringify(report));
  console.error(manifestUpdateSuggestion(opts.to));

  // Cleanup: remove the resume-state file on successful completion.
  clearMigrateState(projectRoot);

  return 0;
}

export default {
  run,
  help,
  parseArgs,
  readSource,
  computeAlreadyMigrated,
  computeInScopeEdges,
  buildDryRunReport,
  loadResumeState,
  clearMigrateState,
  runLiveMigration,
  replayDependencies,
  buildLiveRunReport,
  manifestUpdateSuggestion,
};
