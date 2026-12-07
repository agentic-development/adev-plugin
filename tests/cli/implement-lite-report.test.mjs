// `adev implement lite-report` tells /adev:validate which tasks of the latest
// implement run shipped without per-task review. The window opens at the most
// recent implement `lifecycle_step` started event, and a task counts only when
// its latest final-pass `review_depth_resolved` in that window is `lite`. Every
// case runs the real CLI against a seeded lifecycle log.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { createTempDir, cleanupTempDir } from "../helpers.mjs";
import { reportReviewDepthResolved, reportStep } from "../../lib/lifecycle-state.mjs";

const CLI = resolvePath(dirname(fileURLToPath(import.meta.url)), "..", "..", "cli", "index.mjs");
const ENV = { ...process.env, NODE_OPTIONS: "" };

const SPEC = ".context-index/specs/features/demo/demo.spec.md";
const LOG = ".context-index/lifecycle-state/demo.jsonl";
const PLAN = ".context-index/plans/demo.plan.md";
const OTHER_PLAN = ".context-index/plans/other.plan.md";

const RUN1_TS = "2026-11-01T10:00:00.000Z";
const RUN2_TS = "2026-11-02T10:00:00.000Z";

function write(dir, rel, text) {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
}

function fixtureRepo(t, events) {
  const dir = createTempDir();
  t.after(() => cleanupTempDir(dir));
  write(dir, ".context-index/manifest.yaml", "project:\n  name: t\n");
  write(dir, SPEC, "---\nrisk_level: medium\n---\n# Demo\n");
  if (events) write(dir, LOG, events.map((e) => `${JSON.stringify(e)}\n`).join(""));
  return dir;
}

const started = (ts, step = "implement") => ({ ts, event: "lifecycle_step", step, status: "started" });

function depthEvent(ts, taskId, depth, { pass = "final", plan = PLAN, source = "lite-grant", floorLegs = [] } = {}) {
  return {
    ts,
    event: "review_depth_resolved",
    plan,
    task_id: taskId,
    pass,
    depth,
    source,
    floor_applied: floorLegs.length > 0,
    floor_legs: floorLegs,
  };
}

function liteReport(cwd, ...args) {
  return spawnSync("node", [CLI, "implement", "lite-report", ...args], { cwd, encoding: "utf8", env: ENV });
}

function okJson(r) {
  assert.equal(r.status, 0, `stdout: ${r.stdout}\nstderr: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

const TWO_RUNS = [
  started(RUN1_TS),
  depthEvent("2026-11-01T10:01:00.000Z", "1", "lite"),
  started(RUN2_TS),
  depthEvent("2026-11-02T10:01:00.000Z", "2", "lite"),
  depthEvent("2026-11-02T10:02:00.000Z", "3", "lite"),
  depthEvent("2026-11-02T10:03:00.000Z", "3", "quick", { source: "lite-tripwire" }),
];

test("counts only tasks whose latest final-pass event after the latest implement start has depth lite", (t) => {
  const repo = fixtureRepo(t, TWO_RUNS);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 1, task_ids: ["2"], since: RUN2_TS, capped: [], undeclared: [] });
});

test("reads raw events, not the reviewDepthResolutions projection", (t) => {
  // The projection keeps run 1's task 1 lite across runs; the report must not.
  const repo = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:01:00.000Z", "1", "lite"),
    started(RUN2_TS),
    depthEvent("2026-11-02T10:01:00.000Z", "2", "quick", { source: "default-quick" }),
  ]);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 0, task_ids: [], since: RUN2_TS, capped: [], undeclared: [] });
});

test("no implement start event → count 0", (t) => {
  const repo = fixtureRepo(t, [
    started(RUN1_TS, "plan"),
    depthEvent("2026-11-01T10:01:00.000Z", "1", "lite"),
  ]);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 0, task_ids: [], since: null, capped: [], undeclared: [] });
});

test("a missing lifecycle log → count 0", (t) => {
  const repo = fixtureRepo(t);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 0, task_ids: [], since: null, capped: [], undeclared: [] });
});

test("only the final pass counts: a provisional-only lite task is not counted", (t) => {
  const repo = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:01:00.000Z", "1", "lite", { pass: "provisional" }),
    depthEvent("2026-11-01T10:02:00.000Z", "2", "lite", { pass: "provisional" }),
    depthEvent("2026-11-01T10:03:00.000Z", "2", "lite"),
  ]);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 1, task_ids: ["2"], since: RUN1_TS, capped: [], undeclared: [] });
});

test("an implement step_completed or step_failed event does not open a new window", (t) => {
  const repo = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:01:00.000Z", "1", "lite"),
    { ts: "2026-11-01T11:00:00.000Z", event: "step_completed", step: "implement" },
    { ts: "2026-11-01T12:00:00.000Z", event: "step_failed", step: "implement" },
  ]);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 1, task_ids: ["1"], since: RUN1_TS, capped: [], undeclared: [] });
});

test("tasks are folded per (plan, task_id)", (t) => {
  const repo = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:01:00.000Z", "1", "lite", { plan: PLAN }),
    depthEvent("2026-11-01T10:02:00.000Z", "1", "lite", { plan: OTHER_PLAN }),
    depthEvent("2026-11-01T10:03:00.000Z", "1", "full", { plan: OTHER_PLAN, source: "lite-tripwire" }),
  ]);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 1, task_ids: ["1"], since: RUN1_TS, capped: [], undeclared: [] });
});

test("an id shared by two plans in one window is listed once and counted per (plan, task_id)", (t) => {
  const repo = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:01:00.000Z", "1", "lite", { plan: PLAN }),
    depthEvent("2026-11-01T10:02:00.000Z", "1", "lite", { plan: OTHER_PLAN }),
    depthEvent("2026-11-01T10:03:00.000Z", "2", "lite", { plan: PLAN }),
  ]);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 3, task_ids: ["1", "2"], since: RUN1_TS, capped: [], undeclared: [] });
});

test("events whose plan or task_id is not a string are skipped", (t) => {
  const repo = fixtureRepo(t, [
    started(RUN1_TS),
    { ...depthEvent("2026-11-01T10:01:00.000Z", "1", "lite"), task_id: 7 },
    { ...depthEvent("2026-11-01T10:02:00.000Z", "8", "lite"), plan: null },
    { ...depthEvent("2026-11-01T10:03:00.000Z", "9", "lite"), plan: undefined },
    depthEvent("2026-11-01T10:04:00.000Z", "3", "lite"),
  ]);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 1, task_ids: ["3"], since: RUN1_TS, capped: [], undeclared: [] });
});

test("matches the event shapes written by reportStep and reportReviewDepthResolved", (t) => {
  const repo = fixtureRepo(t);
  reportStep(repo, SPEC, { step: "implement", status: "started" });
  for (const [taskId, depth] of [["4", "lite"], ["5", "quick"]]) {
    reportReviewDepthResolved(repo, SPEC, {
      plan: PLAN,
      task_id: taskId,
      pass: "final",
      depth,
      source: depth === "lite" ? "lite-grant" : "default-quick",
      floor_applied: false,
      floor_legs: [],
    });
  }
  const startTs = JSON.parse(readFileSync(join(repo, LOG), "utf8").split("\n")[0]).ts;
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 1, task_ids: ["4"], since: startTs, capped: [], undeclared: [] });
});

test("text mode prints the advisory line only when count > 0", (t) => {
  const withLite = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:01:00.000Z", "2", "lite"),
    depthEvent("2026-11-01T10:02:00.000Z", "5", "lite"),
  ]);
  const r = liteReport(withLite, "--spec", SPEC);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "implemented without per-task review: 2 task(s) (2, 5)\n");

  const without = fixtureRepo(t, TWO_RUNS.slice(0, 3));
  const empty = liteReport(without, "--spec", SPEC);
  assert.equal(empty.status, 0, empty.stderr);
  assert.equal(empty.stdout, "");
});

// A final-pass `quick` with a `sensitive-path` or `boundary` leg can only come
// from the lite cap, since without it those legs give `full` (BEH-4).
test("a final-pass quick with a sensitive-path or boundary leg is listed as capped, not as lite", (t) => {
  const repo = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:01:00.000Z", "1", "lite"),
    depthEvent("2026-11-01T10:02:00.000Z", "2", "quick", { source: "default-quick", floorLegs: ["sensitive-path"] }),
    depthEvent("2026-11-01T10:03:00.000Z", "3", "lite"),
    depthEvent("2026-11-01T10:04:00.000Z", "3", "quick", { source: "lite-tripwire", floorLegs: ["boundary"] }),
    depthEvent("2026-11-01T10:05:00.000Z", "4", "quick", { source: "lite-tripwire", floorLegs: ["governance-artifact"] }),
    depthEvent("2026-11-01T10:06:00.000Z", "5", "full", { source: "default-quick", floorLegs: ["sensitive-path", "routing"] }),
    depthEvent("2026-11-01T10:07:00.000Z", "6", "quick", { source: "default-quick" }),
  ]);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 1, task_ids: ["1"], since: RUN1_TS, capped: ["2", "3"], undeclared: [] });
});

test("capped follows the same window and latest-final-event rules as lite", (t) => {
  const repo = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:01:00.000Z", "1", "quick", { source: "default-quick", floorLegs: ["sensitive-path"] }),
    started(RUN2_TS),
    depthEvent("2026-11-02T10:01:00.000Z", "2", "quick", { pass: "provisional", source: "default-quick", floorLegs: ["boundary"] }),
    depthEvent("2026-11-02T10:02:00.000Z", "3", "quick", { source: "default-quick", floorLegs: ["boundary"] }),
    depthEvent("2026-11-02T10:03:00.000Z", "3", "full", { source: "default-quick", floorLegs: ["boundary", "critical-finding"] }),
  ]);
  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out, { count: 0, task_ids: [], since: RUN2_TS, capped: [], undeclared: [] });
});

test("text mode names capped tasks as one reviewer under the lite cap", (t) => {
  const repo = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:01:00.000Z", "2", "lite"),
    depthEvent("2026-11-01T10:02:00.000Z", "4", "quick", { source: "default-quick", floorLegs: ["sensitive-path"] }),
  ]);
  const r = liteReport(repo, "--spec", SPEC);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    r.stdout,
    "implemented without per-task review: 1 task(s) (2)\none reviewer under the lite cap: 1 task(s) (4)\n",
  );

  const cappedOnly = fixtureRepo(t, [
    started(RUN1_TS),
    depthEvent("2026-11-01T10:02:00.000Z", "4", "quick", { source: "default-quick", floorLegs: ["boundary"] }),
  ]);
  assert.equal(liteReport(cappedOnly, "--spec", SPEC).stdout, "one reviewer under the lite cap: 1 task(s) (4)\n");
});

test("missing --spec exits 1 with usage", (t) => {
  const repo = fixtureRepo(t, TWO_RUNS);
  const r = liteReport(repo, "--json");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--spec <spec-path> is required/);
  assert.match(r.stderr, /usage: adev implement lite-report --spec <spec-path> \[--json\]/);
  assert.equal(r.stdout, "");
});

test("an unknown flag exits 1 with an argument error", (t) => {
  const repo = fixtureRepo(t, TWO_RUNS);
  const r = liteReport(repo, "--spec", SPEC, "--bogus");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^argument error: /);
  assert.equal(r.stdout, "");
});

test("a spec path that is not a .spec.md exits 1 with INVALID_SPEC_PATH", (t) => {
  const repo = fixtureRepo(t, TWO_RUNS);
  const r = liteReport(repo, "--spec", "README.md", "--json");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /INVALID_SPEC_PATH/);
  assert.equal(r.stdout, "");
});

// BEH-10: the undeclared advisory is read from the same raw final-pass lite
// event, written here through reportReviewDepthResolved.
test("undeclared lists only in-window lite tasks, written and read back through the real event", (t) => {
  const repo = fixtureRepo(t);
  const final = (taskId, depth, extra = {}) => reportReviewDepthResolved(repo, SPEC, {
    plan: PLAN, task_id: taskId, pass: "final", depth,
    source: depth === "lite" ? "lite-grant" : "lite-tripwire",
    floor_applied: depth !== "lite", floor_legs: depth === "lite" ? [] : ["governance-artifact"],
    ...extra,
  });
  reportStep(repo, SPEC, { step: "implement", status: "started" });
  final("9", "lite", { undeclared_count: 1, undeclared_paths: ["lib/old.mjs"] });
  reportStep(repo, SPEC, { step: "implement", status: "started" });
  final("1", "lite", { undeclared_count: 2, undeclared_paths: ["lib/a.mjs", "src/b.mjs"] });
  final("2", "quick");
  final("3", "lite", { undeclared_count: 3, undeclared_paths: ["app/x.mjs"] });
  final("4", "lite");

  const out = okJson(liteReport(repo, "--spec", SPEC, "--json"));
  assert.deepEqual(out.undeclared, [
    { task_id: "1", count: 2, paths: ["lib/a.mjs", "src/b.mjs"] },
    { task_id: "3", count: 3, paths: ["app/x.mjs"] },
  ]);
  assert.deepEqual(out.task_ids, ["1", "3", "4"]);

  const r = liteReport(repo, "--spec", SPEC);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    r.stdout,
    "implemented without per-task review: 3 task(s) (1, 3, 4)\n"
    + "1 touched 2 undeclared path(s) without per-task review: lib/a.mjs, src/b.mjs\n"
    + "3 touched 3 undeclared path(s) without per-task review: app/x.mjs (+2 not listed)\n",
  );
});

test("a lite task whose later final pass escalated has no undeclared entry", (t) => {
  const repo = fixtureRepo(t);
  reportStep(repo, SPEC, { step: "implement", status: "started" });
  reportReviewDepthResolved(repo, SPEC, {
    plan: PLAN, task_id: "1", pass: "final", depth: "lite", source: "lite-grant",
    floor_applied: false, floor_legs: [], undeclared_count: 1, undeclared_paths: ["lib/a.mjs"],
  });
  reportReviewDepthResolved(repo, SPEC, {
    plan: PLAN, task_id: "1", pass: "final", depth: "quick", source: "lite-tripwire",
    floor_applied: true, floor_legs: ["special-entry"],
  });
  assert.deepEqual(okJson(liteReport(repo, "--spec", SPEC, "--json")).undeclared, []);
});
