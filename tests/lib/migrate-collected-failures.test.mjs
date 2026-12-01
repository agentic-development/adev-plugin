// Every per-item pre-write failure is collected into one result: the report carries `failures`,
// stderr names MIGRATE_PREWRITE_FAILED, the exit is 1, and nothing is written (BEH-10).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkAliasesPreWrite, computeAlreadyMigrated, orderFailures, run } from "../../lib/cli/issues-migrate.mjs";
import { writeSentinel } from "../../lib/issues/read-only-sentinel.mjs";
import { cleanupTempDir, createTempDir } from "../helpers.mjs";
import { replayExec } from "../issues/github/replay-transport.mjs";
import { githubTarget, seedJsonBoard } from "../issues/github/fixtures/migrate.mjs";

const dirs = [];
after(() => dirs.forEach(cleanupTempDir));
const noWait = { sleep: async () => {}, now: () => 0 };
const isMutation = (c) => c.query.trimStart().startsWith("mutation");
const issue = (id, extra = {}) => ({ id, title: `${id} title`, status: "open", priority: 2, type: "task", dependencies: [], notes: "", ...extra });

test("the alias check names every invalid item, in source order, with escaped values", () => {
  const failures = [];
  checkAliasesPreWrite([issue("a b"), issue("gh-4"), issue("issue-3"), issue("-x"), issue("\u001b[31m9")], new Set(), failures);
  assert.deepEqual(failures.map((f) => [f.source_id, f.code]), [
    ["a b", "INVALID_ALIAS"], ["gh-4", "INVALID_ALIAS"], ["-x", "INVALID_ALIAS"], ["\\u001b[31m9", "INVALID_ALIAS"],
  ]);
  assert.ok(failures.every((f) => !/\u001b/.test(f.message)), "no raw control character reaches a message");
});

test("an item already on the target is not re-checked, and an ambiguous item is collected instead of thrown", () => {
  const holders = ["fxt-1", "fxt-2"].map((id) => ({ id, aliases: ["issue-7"] }));
  const failures = [];
  const found = computeAlreadyMigrated({
    source: "json", target: "beads", sourceIssues: [issue("issue-7"), issue("issue-8")], sourceEpics: [],
    targetIssues: holders, targetEpics: [], failures,
  });
  assert.deepEqual(failures.map((f) => [f.source_id, f.code]), [["issue-7", "AMBIGUOUS_ALIAS"]]);
  assert.equal(found.issues, 0);
  checkAliasesPreWrite([issue("issue-7"), issue("42")], new Set(), failures);
  assert.deepEqual(failures.map((f) => f.source_id), ["issue-7", "42"], "issue-7 is not reported twice");
  const skipped = [];
  checkAliasesPreWrite([issue("42")], new Set(["42"]), skipped);
  assert.deepEqual(skipped, []);
});

/** A json board whose item IDs are the given strings (a refused alias is only reachable through an ID on read). */
async function jsonProject(ids) {
  const dir = createTempDir();
  dirs.push(dir);
  const manifest = await seedJsonBoard(dir);
  const file = join(dir, ".context-index", "tasks", "tasks.json");
  const board = JSON.parse(readFileSync(file, "utf8"));
  board.epics = [];
  board.issues = ids.map((id) => ({ id, title: `adev-fixture: ${id}`, status: "open", priority: 2, type: "task", dependencies: [], notes: "", next_action: null, created: "2026-11-01T00:00:00.000Z", updated: "2026-11-01T00:00:00.000Z" }));
  writeFileSync(file, `${JSON.stringify(board, null, 2)}\n`);
  return { dir, manifest };
}

async function migrateRun({ dir, manifest }, argv, exec) {
  const out = [];
  const err = [];
  const original = console.error;
  console.error = (...a) => err.push(a.map(String).join(" "));
  try {
    const code = await run({ projectRoot: dir, argv, manifest, exec, isTTY: false, log: (s) => out.push(s), ...noWait });
    return { code, exec, stderr: err, report: out.length ? JSON.parse(out.join("")) : null };
  } finally {
    console.error = original;
  }
}

const githubRun = (project, argv) => migrateRun(project, ["--to", "github", ...argv], replayExec(githubTarget([])));

test("github: a dry run with several invalid items lists every one and exits 1 (BEH-10)", async () => {
  const project = await jsonProject(["42", "gh-4", "issue-ok", "-x"]);
  const r = await githubRun(project, ["--dry-run"]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.report.failures.map((f) => [f.source_id, f.code]), [["42", "INVALID_ALIAS"], ["gh-4", "INVALID_ALIAS"], ["-x", "INVALID_ALIAS"]]);
  assert.ok(r.stderr.some((l) => l.startsWith("MIGRATE_PREWRITE_FAILED: 3 item(s) failed pre-write checks; nothing was written")), r.stderr.join("\n"));
  assert.deepEqual(r.exec.calls.filter(isMutation), []);
});

test("github: a real run with a failing item writes nothing (identity WR-3)", async () => {
  const project = await jsonProject(["issue-ok", "gh-4"]);
  const r = await githubRun(project, ["--yes"]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.report.failures.map((f) => f.source_id), ["gh-4"]);
  assert.deepEqual(r.exec.calls.filter(isMutation), []);
  assert.equal(r.report.created, undefined, "no write began, so there is no created count");
});

test("github: a board with no invalid item is not stopped by the collected check", async () => {
  const project = await jsonProject(["issue-ok", "issue-two"]);
  const r = await githubRun(project, ["--dry-run"]);
  assert.equal(r.report.failures, undefined);
  assert.equal(r.stderr.some((l) => l.startsWith("MIGRATE_PREWRITE_FAILED")), false);
});

const hasBr = spawnSync("br", ["--version"], { stdio: "ignore" }).status === 0;
const withBr = hasBr ? test : test.skip;

async function beadsRun(argv) {
  const project = await jsonProject(["42", "gh-4", "issue-3", "-x"]);
  mkdirSync(join(project.dir, ".beads"), { recursive: true });
  const result = await migrateRun(project, ["--to", "beads", ...argv]);
  return { ...result, dir: project.dir };
}

withBr("beads: a dry run with several invalid items lists every one and exits 1 (BEH-10)", async () => {
  const r = await beadsRun(["--dry-run"]);
  assert.equal(r.code, 1, r.stderr.join("\n"));
  assert.deepEqual(r.report.failures.map((f) => [f.source_id, f.code]), [["42", "INVALID_ALIAS"], ["gh-4", "INVALID_ALIAS"], ["-x", "INVALID_ALIAS"]]);
  assert.ok(r.stderr.some((l) => l.startsWith("MIGRATE_PREWRITE_FAILED: 3 item(s)")));
});

withBr("beads: a real run with failing items writes nothing (identity WR-3)", async () => {
  const r = await beadsRun(["--yes"]);
  assert.equal(r.code, 1, r.stderr.join("\n"));
  assert.equal(r.report.failures.length, 3);
  assert.deepEqual(readdirSync(join(r.dir, ".beads")), [], "nothing was written to the beads workspace");
  assert.equal(existsSync(join(r.dir, ".context-index", "tasks", ".migrate-state.json")), false);
});

test("failures are listed in source order, issues then epics, whichever check found them first", () => {
  const items = [issue("issue-1"), issue("issue-2"), issue("epic-1")];
  const found = [{ source_id: "epic-1" }, { source_id: "issue-2" }, { source_id: "issue-1" }];
  assert.deepEqual(orderFailures(found, items).map((f) => f.source_id), ["issue-1", "issue-2", "epic-1"]);
});

test("github: a board-level sentinel failure wins over per-item failures and is not hidden by them", async () => {
  const project = await jsonProject(["gh-4"]);
  writeSentinel(project.dir, "json", { project: "https://github.com/orgs/other/projects/1" });
  const r = await githubRun(project, ["--dry-run"]);
  assert.equal(r.code, 1);
  assert.ok(r.stderr.some((l) => l.startsWith("MIGRATE_SENTINEL_PROJECT_MISMATCH")), r.stderr.join("\n"));
  assert.equal(r.report, null, "no failures report is printed when a board-level check stops first");
});
