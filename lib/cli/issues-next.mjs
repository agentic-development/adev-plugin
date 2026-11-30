/**
 * `adev issues next --type bug --max-priority <p> --json` — the read-only
 * bug-selection verb for the autonomous bugfix loop.
 *
 * Wraps `IssueManager.list()` and the eligibility filter
 * (`lib/issues/eligibility.mjs`) to return the single highest-priority
 * eligible bug, or `{"bug": null}` if none qualify. Never claims, closes,
 * or mutates the board or any AttemptRecord — read-only, like
 * `lib/cli/issues-stale.mjs`.
 *
 * Spec: .context-index/specs/features/autonomous-bugfix-loop/bug-selection-and-eligibility.spec.md
 *
 * Uses only Node.js built-ins.
 */

import { parseArgs } from "node:util";

import { getIssueManager } from "../issues/registry.mjs";
import { readAllAttemptRecords } from "../bugfix-loop-attempts.mjs";
import {
  resolvePriorityBound,
  validateBugType,
  selectNextEligibleBug,
  resolveExcludedModules,
} from "../issues/eligibility.mjs";
import { resolveClaimTtlMinutes } from "../issues/interface.mjs";
import { markUntrusted, neutralizeTitle } from "../issues/github/untrusted-text.mjs";
import { echoValue, resolveIssueId } from "../issues/identity.mjs";

const USAGE = "usage: adev issues next [--type bug] [--max-priority P0-P4] [--epic <id>] [--json]";

const OPTIONS = {
  type: { type: "string" },
  "max-priority": { type: "string" },
  epic: { type: "string" },
  json: { type: "boolean" },
};

/**
 * Resolve `--epic <id>` to the backend's own epic ID: a current ID, or a former
 * ID (alias). `get()` is tried first; backends whose `get()` excludes epics fall
 * back to the epic list, so an epic that resolved before still resolves.
 *
 * @param {object} manager
 * @param {string} input
 * @returns {Promise<string|null>} the epic's ID, or null when nothing matches
 */
async function resolveEpicId(manager, input) {
  const found = await manager.get(input);
  if (found) return found.id;
  if (typeof manager.listEpics !== "function") return null;
  const epics = await manager.listEpics();
  return resolveIssueId(input, epics.map((e) => ({ id: e.id, aliases: e.aliases ?? [] })))?.id ?? null;
}

/**
 * @param {{ projectRoot: string, argv: string[], manifest: object|null, manager?: object }} ctx
 *   `manager` is injected by tests; the verb otherwise builds it from the manifest.
 * @returns {Promise<number>} exit code
 */
export async function run({ projectRoot, argv, manifest, manager: injectedManager }) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
  } catch (err) {
    console.error(err.message);
    console.error(USAGE);
    return 1;
  }

  if (parsed.positionals.length > 0) {
    console.error(USAGE);
    return 1;
  }

  const { type: bugType, error: typeError } = validateBugType(parsed.values.type);
  if (typeError) {
    console.error(`${typeError.code}: ${typeError.message}`);
    return 1;
  }

  const { bound, error: boundError } = resolvePriorityBound(parsed.values["max-priority"]);
  if (boundError) {
    console.error(`${boundError.code}: ${boundError.message}`);
    return 1;
  }

  if (bound === 0 || bound === 1) {
    const excluded = [...resolveExcludedModules(manifest)].sort();
    console.error(`Excluded modules (safety floor, unaffected by --max-priority): ${excluded.join(", ")}`);
  }

  if (!manifest?.tasks?.backend) {
    console.error("ISSUE_BOARD_NOT_CONFIGURED: tasks.backend is not configured in manifest.yaml.");
    return 1;
  }

  let manager;
  let issues;
  try {
    manager = injectedManager ?? getIssueManager(manifest, projectRoot);
    // Fetch the FULL board (no type filter) — selectNextEligibleBug's
    // dependency check (BEH-4) must resolve blockers of ANY type, not just
    // bugs. Narrowing to `type: "bug"` candidates happens inside
    // selectNextEligibleBug itself, over the same full array used to build
    // its issuesById map. A bug-only fetch here would silently treat
    // non-bug blockers as "not found" = non-blocking.
    issues = await manager.list();
  } catch (err) {
    console.error(err.message);
    return 1;
  }

  const ttlMinutes = resolveClaimTtlMinutes(manager, manifest);

  // One JSONL read for every issue's AttemptRecord, not one read per issue
  // (readAttemptRecord re-parses the whole log on every call). Wrapped like
  // every other fallible call in this verb: a real I/O failure (e.g.
  // EACCES) must exit 1 cleanly, not crash uncaught — readAllAttemptRecords
  // already tolerates a missing file or corrupted JSONL lines internally,
  // this only guards against failures it does not (round-5 review cq-2).
  let attemptRecords;
  try {
    attemptRecords = readAllAttemptRecords(projectRoot);
  } catch (err) {
    console.error(err.message);
    return 1;
  }

  // An unknown --epic used to select nothing and read as "drained". It now
  // fails loudly: a typo must not look like an empty backlog.
  let epicId = parsed.values.epic ?? null;
  if (epicId !== null) {
    try {
      const resolved = await resolveEpicId(manager, epicId);
      if (resolved === null) {
        console.error(`NOT_FOUND: No issue for id: ${echoValue(epicId)}`);
        return 1;
      }
      epicId = resolved;
    } catch (err) {
      console.error(`${err.code ? `${err.code}: ` : ""}${err.message}`);
      return 1;
    }
  }

  const { bug } = selectNextEligibleBug({
    issues,
    manifest,
    maxPriorityBound: bound,
    ttlMinutes,
    attemptRecords,
    epicId,
  });

  const untrusted = bug != null && manager.name === "github";

  if (parsed.values.json) {
    console.log(JSON.stringify({ bug: untrusted ? markUntrusted(bug) : (bug ?? null) }, null, 2));
    return 0;
  }

  const title = untrusted ? neutralizeTitle(bug.title) : bug?.title;
  console.log(bug ? `${bug.id}: ${title} (P${bug.priority ?? 2})` : "No eligible bug.");
  return 0;
}

export function help() {
  console.log(USAGE);
  console.log("");
  console.log("Read-only: returns the next eligible bug (or {\"bug\": null}). Never");
  console.log("claims, closes, or mutates the board or any AttemptRecord.");
  console.log("");
  console.log("--type currently only accepts \"bug\" (default). --max-priority accepts");
  console.log("the full P0-P4 range (default P3). Using P0 or P1 additionally prints the");
  console.log("effective excluded-module set to stderr — BEH-7's module-exclusion floor");
  console.log("is the real safety boundary, unaffected by --max-priority.");
  console.log("");
  console.log("--epic <id> restricts candidates to <id> and its tiered children");
  console.log("(<id>.N) by plain id-prefix match. Dependencies still resolve against");
  console.log("the full board regardless of scoping.");
}

export default { run, help };
