// adev plan check-declared --plan <plan-path> [--json]
//
// Lists, per plan task, the backticked governance or sensitive paths the
// task's body names but its `**Files:**` block does not declare, so the
// planner can declare the ones the task will edit. A declared file is settled
// at implement's provisional pass; an undeclared one only surfaces when the
// lite tripwire escalates the finished task.
//
// Contract (driver-substrate): exports `run({ projectRoot, argv })` and
// `help()`. Read-only and advisory: it never blocks the plan step.
//
// Exit codes:
//   0  report printed, whatever it finds
//   1  argument error, or PLAN_NOT_FOUND (the plan does not exist or cannot be read)

import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { parseArgs } from "node:util";

import { isMalformedPath, isUnlistablePath } from "../implement/review-depth.mjs";
import { effectiveSensitivePaths } from "../test-strategies/sensitive-paths.mjs";
import { matchGlob } from "../test-strategies/manifest.mjs";
import { readTaskFiles } from "../test-strategies/task-files.mjs";
import { loadConfiguredSensitivePaths } from "./test-policy.mjs";

const USAGE = "usage: adev plan check-declared --plan <plan-path> [--json]";

// The region rules of lib/test-strategies/task-files.mjs: a `Task <n>` heading
// outside a fenced block opens a region unless it is a `Task <n> Context`
// heading, and the region runs to the next such heading with another number.
const TASK_HEADING = /^#{2,4}\s+Task\s+(\d+)\b(.*)$/;
const CONTEXT_FAMILY = /^(\s*[-–]\s*\d+)?\s+Context\b/;
const FENCE_LINE = /^\s*(`{3,}|~{3,})/;
const BACKTICKED = /`([^`]+)`/g;
const ADVISORY_CONTEXT_PREFIXES = [["research"], ["hygiene", "blockers"], ["hygiene", "recoveries"]];

/** `[{ taskId, lines }]` for each task region, in plan order. */
export function taskRegions(text) {
  const lines = text.split("\n");
  const regions = [];
  let current = null;
  let inFence = false;
  for (const line of lines) {
    if (FENCE_LINE.test(line)) {
      inFence = !inFence;
      if (current) current.lines.push(line);
      continue;
    }
    const hm = inFence ? null : TASK_HEADING.exec(line);
    if (hm && !CONTEXT_FAMILY.test(hm[2])) {
      if (!current || current.taskId !== hm[1]) {
        current = { taskId: hm[1], lines: [] };
        regions.push(current);
        continue;
      }
    }
    if (current) current.lines.push(line);
  }
  return regions;
}

/** Path-shaped backticked tokens in `lines`, normalized as readTaskFiles normalizes them. */
export function candidatePaths(lines) {
  const out = new Set();
  for (const line of lines) {
    for (const m of line.matchAll(BACKTICKED)) {
      const raw = m[1];
      if (/\s/.test(raw)) continue;
      const tok = raw.replace(/:\d+(-\d+)?$/, "").replace(/^\.\//, "");
      if (!tok.includes("/") && !/\.[A-Za-z0-9_-]+$/.test(tok)) continue;
      if (isMalformedPath(tok) || isUnlistablePath(tok) || tok.includes(", ")) continue;
      out.add(tok);
    }
  }
  return out;
}

function isGovernancePath(path) {
  if (path.startsWith("tests/")) return false;
  const segments = path.split("/");
  const idx = segments.findIndex((s) => s.toLowerCase() === ".context-index");
  if (idx === -1) return false;
  const rest = segments.slice(idx + 1);
  if (rest.length === 0) return false;
  return !ADVISORY_CONTEXT_PREFIXES.some(
    (prefix) => rest.length > prefix.length && prefix.every((seg, i) => rest[i] === seg),
  );
}

/**
 * The undeclared governance or sensitive paths each task names.
 *
 * @param {string} planAbs - absolute plan path
 * @param {string[]} sensitive - effective sensitive-path globs
 * @returns {Promise<{ tasks: { task_id: string, paths: string[] }[] }>}
 */
export async function checkDeclared(planAbs, sensitive) {
  const text = readFileSync(planAbs, "utf8");
  const tasks = [];
  const seen = new Set();
  for (const { taskId, lines } of taskRegions(text)) {
    if (seen.has(taskId)) continue;
    seen.add(taskId);
    const declared = new Set((await readTaskFiles(planAbs, taskId)).targetPaths);
    const paths = [...candidatePaths(lines)]
      .filter((p) => !declared.has(p))
      .filter((p) => isGovernancePath(p) || sensitive.some((g) => matchGlob(g, p)))
      .sort();
    if (paths.length > 0) tasks.push({ task_id: taskId, paths });
  }
  return { tasks };
}

export async function run({ projectRoot, argv }) {
  const sub = argv[0];
  if (sub === "--help" || sub === "-h" || sub === "help") {
    help();
    process.exit(0);
  }
  if (sub !== "check-declared") {
    console.error(USAGE);
    console.error(`  unknown subcommand ${JSON.stringify(sub ?? null)} (expected: check-declared)`);
    process.exit(1);
  }

  let values;
  try {
    ({ values } = parseArgs({
      args: argv.slice(1),
      options: { plan: { type: "string" }, json: { type: "boolean", default: false } },
      allowPositionals: false,
    }));
  } catch (err) {
    console.error(USAGE);
    console.error(`  ${err.message}`);
    process.exit(1);
  }
  if (!values.plan) {
    console.error(USAGE);
    process.exit(1);
  }

  const planAbs = isAbsolute(values.plan) ? values.plan : resolve(projectRoot, values.plan);
  try {
    readFileSync(planAbs, "utf8");
  } catch {
    console.error(`PLAN_NOT_FOUND: ${values.plan}`);
    process.exit(1);
  }

  const sensitive = effectiveSensitivePaths(loadConfiguredSensitivePaths(projectRoot));
  const result = await checkDeclared(planAbs, [...sensitive]);
  if (values.json) {
    console.log(JSON.stringify(result));
  } else {
    for (const { task_id, paths } of result.tasks) console.log(`${task_id}: ${paths.join(", ")}`);
  }
  process.exit(0);
}

export function help() {
  console.log(USAGE);
  console.log("");
  console.log("  check-declared  For each plan task, list the backticked paths its body names");
  console.log("                  that its **Files:** block does not declare and that are either");
  console.log("                  under .context-index/ (outside root tests/, research/,");
  console.log("                  hygiene/blockers/ and hygiene/recoveries/) or in the effective");
  console.log("                  sensitive-path set. Advisory: exits 0 whatever it finds.");
  console.log("");
  console.log("  --json          print { tasks: [{ task_id, paths }] } (tasks with no path omitted)");
  console.log("                  instead of one `<task_id>: <path>, <path>` line per task");
  console.log("");
  console.log("Exit codes:");
  console.log("  0  report printed");
  console.log("  1  argument error, PLAN_NOT_FOUND");
}

export default { run, help };
