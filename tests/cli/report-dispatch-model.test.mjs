import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { reportPlanTask, reportReviewRound, reportReviewer } from "../../lib/lifecycle-state.mjs";
import { auditDispatchModels } from "../../lib/model-tier-audit.mjs";
import { checkDispatchModel, dispatchModelFor, isModelId, sameModel, resolveReviewerModel } from "../../lib/model-tiers.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(__dirname, "..", "..", "cli", "index.mjs");
const SPEC = ".context-index/specs/features/m/dm.spec.md";

function makeProject(tiers = "model_tiers:\n  fast: haiku-x\n  capable: sonnet-x\n  reasoning: opus-x\n") {
  const dir = mkdtempSync(join(tmpdir(), "adev-dispatch-model-"));
  mkdirSync(join(dir, ".context-index", "specs", "features", "m"), { recursive: true });
  writeFileSync(join(dir, ".context-index", "manifest.yaml"), "project:\n  name: t\n");
  if (tiers !== null) writeFileSync(join(dir, ".context-index", "platform-context.yaml"), tiers);
  writeFileSync(join(dir, SPEC), "---\nstatus: draft\n---\n# dm\n");
  return dir;
}

function run(dir, ...args) {
  const r = spawnSync("node", [CLI, ...args], { cwd: dir, encoding: "utf8" });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function events(dir) {
  const p = join(dir, ".context-index", "lifecycle-state", "dm.jsonl");
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

const PLAN_DONE = ["report", "--type", "plan-task", "--spec", SPEC, "--plan", "p.md", "--task-id", "1", "--status", "done"];
const ROUND = ["report", "--type", "review-round", "--spec", SPEC, "--plan", "p.md", "--task-id", "1", "--stage", "synthesized", "--cycles", "1"];
const REVIEWER = ["report", "--type", "reviewer", "--spec", SPEC, "--step", "review", "--reviewer", "security-reviewer", "--verdict", "PASS"];

test("plan-task records dispatch_model and warns MODEL_NOT_PASSED for --model none", () => {
  const dir = makeProject();
  try {
    const r = run(dir, ...PLAN_DONE, "--model-tier", "capable", "--model", "none");
    assert.equal(r.status, 0);
    assert.match(r.stderr, /^MODEL_NOT_PASSED: plan task 1 implementer: /m);
    const ev = events(dir).at(-1);
    assert.deepEqual(ev.dispatch_model, { tier: "capable", expected: "sonnet-x", passed: null });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a dispatch on its tier writes silently, and the expected model is pinned at write time", () => {
  const dir = makeProject();
  try {
    const r = run(dir, ...ROUND, "--model-tier", "capable", "--model", "sonnet-x", "--model-reported", "sonnet-x-20260101");
    assert.equal(r.status, 0);
    assert.equal(r.stderr, "");
    assert.deepEqual(events(dir).at(-1).dispatch_model, {
      tier: "capable", expected: "sonnet-x", passed: "sonnet-x", reported: "sonnet-x-20260101",
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reviewer records MODEL_MISMATCH and MODEL_REPORTED_MISMATCH and still exits 0", () => {
  const dir = makeProject();
  try {
    const r = run(dir, ...REVIEWER, "--model-tier", "fast", "--model", "opus-x", "--model-reported", "opus-x");
    assert.equal(r.status, 0);
    assert.match(r.stderr, /MODEL_MISMATCH: reviewer security-reviewer: /);
    assert.match(r.stderr, /MODEL_REPORTED_MISMATCH: reviewer security-reviewer: /);
    assert.equal(events(dir).at(-1).event, "reviewer_report");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("no configured tiers records expected null and warns nothing", () => {
  const dir = makeProject(null);
  try {
    const r = run(dir, ...PLAN_DONE, "--model-tier", "capable", "--model", "none");
    assert.equal(r.status, 0);
    assert.equal(r.stderr, "");
    assert.deepEqual(events(dir).at(-1).dispatch_model, { tier: "capable", expected: null, passed: null });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("model flags are refused without --model-tier, without --model, with a bad tier, or on other types", () => {
  const dir = makeProject();
  try {
    const cases = [
      [[...PLAN_DONE, "--model", "sonnet-x"], /require --model-tier/],
      [[...PLAN_DONE, "--model-tier", "capable"], /requires --model <id\|none>/],
      [[...PLAN_DONE, "--model-tier", "turbo", "--model", "x"], /--model-tier must be one of/],
      [["report", "--type", "step", "--spec", SPEC, "--step", "plan", "--status", "started", "--model", "x"],
        /--model is only valid with --type plan-task, review-round, reviewer/],
    ];
    for (const [args, re] of cases) {
      const r = run(dir, ...args);
      assert.equal(r.status, 1, args.join(" "));
      assert.match(r.stderr, re);
    }
    assert.equal(events(dir).filter((e) => e.dispatch_model).length, 0, "a refused call must write nothing");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("writers refuse a malformed dispatch_model", () => {
  const dir = makeProject();
  try {
    const bad = [
      { tier: "turbo", expected: null, passed: null },
      { tier: "capable", expected: "", passed: null },
      { tier: "capable", expected: null, passed: null, extra: 1 },
      { tier: "capable", expected: null, passed: null, reported: "" },
      "capable",
    ];
    for (const dm of bad) {
      assert.throws(() => reportPlanTask(dir, SPEC, { plan: "p", task_id: "1", status: "done", dispatch_model: dm }),
        { code: "EVENT_SCHEMA_INVALID" });
      assert.throws(() => reportReviewRound(dir, SPEC, { plan: "p", task_id: "1", stage: "synthesized", cycles: 1, dispatch_model: dm }),
        { code: "EVENT_SCHEMA_INVALID" });
      assert.throws(() => reportReviewer(dir, SPEC, { step: "review", reviewer: "r", verdict: "PASS", dispatch_model: dm }),
        { code: "EVENT_SCHEMA_INVALID" });
    }
    assert.equal(events(dir).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("events without dispatch_model keep their old shape", () => {
  const dir = makeProject();
  try {
    assert.equal(run(dir, ...PLAN_DONE).status, 0);
    assert.equal("dispatch_model" in events(dir).at(-1), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("audit lists off-tier dispatches, counts unrecorded ones, and skips lite tasks", () => {
  const dir = makeProject();
  try {
    run(dir, ...PLAN_DONE, "--model-tier", "capable", "--model", "none");
    run(dir, ...ROUND, "--model-tier", "capable", "--model", "sonnet-x");
    run(dir, "report", "--type", "plan-task", "--spec", SPEC, "--plan", "p.md", "--task-id", "2", "--status", "done");
    run(dir, ...REVIEWER);
    // A lite task's done event has no dispatch and must not count as unrecorded.
    const log = join(dir, ".context-index", "lifecycle-state", "dm.jsonl");
    const ts = new Date().toISOString();
    writeFileSync(log, readFileSync(log, "utf8")
      + JSON.stringify({ event: "review_depth_resolved", plan: "p.md", task_id: "3", pass: "final", depth: "lite", source: "lite", floor_applied: false, floor_legs: [], ts }) + "\n"
      + JSON.stringify({ event: "plan_task", plan: "p.md", task_id: "3", status: "done", notes: null, ts }) + "\n");

    const r = auditDispatchModels(dir, { spec: SPEC });
    assert.equal(r.recorded, 2);
    assert.equal(r.mismatches.length, 1);
    assert.deepEqual(r.mismatches[0].codes, ["MODEL_NOT_PASSED"]);
    assert.equal(r.mismatches[0].subject, "task 1 implementer");
    assert.deepEqual(r.unrecorded, { plan_task: 1, review_round: 0, reviewer_report: 1 });

    const all = JSON.parse(run(dir, "model-tier", "audit", "--json").stdout);
    assert.equal(all.mismatches.length, 1, "audit with no --spec must read every log");

    const text = run(dir, "model-tier", "audit", "--spec", SPEC);
    assert.equal(text.status, 0);
    assert.match(text.stdout, /1 off tier, 2 unrecorded/);
    assert.match(text.stdout, /MODEL_NOT_PASSED .*task 1 implementer .*passed none/);

    const future = auditDispatchModels(dir, { spec: SPEC, since: "2999-01-01T00:00:00Z" });
    assert.equal(future.recorded + future.mismatches.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("audit refuses an invalid date", () => {
  const dir = makeProject();
  try {
    const r = run(dir, "model-tier", "audit", "--since", "yesterday-ish");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--since is not a valid date/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("sameModel accepts a dated snapshot of an alias but not a different model", () => {
  assert.ok(sameModel("claude-haiku-4-5", "claude-haiku-4-5-20251001"));
  assert.ok(sameModel("Claude-Sonnet-5", "claude-sonnet-5"));
  assert.ok(sameModel("claude-sonnet-5-latest", "claude-sonnet-5"));
  assert.ok(!sameModel("claude-sonnet-5", "claude-sonnet-5-5"), "a newer model is not a snapshot of an older one");
  assert.ok(!sameModel("claude-opus-5", "claude-sonnet-5"));
  assert.ok(!sameModel(null, "x"));
});

test("checkDispatchModel compares nothing when no model was expected", () => {
  assert.deepEqual(checkDispatchModel({ tier: "capable", expected: null, passed: null, reported: "x" }), []);
});

test("resolveReviewerModel falls back to the capable model for an unset tier", () => {
  const profiles = { p: { model: { tier: "fast" } } };
  assert.deepEqual(resolveReviewerModel({ profile: "p" }, profiles, { capable: "sonnet-x" }), { tier: "fast", model: "sonnet-x" });
  assert.deepEqual(resolveReviewerModel({ profile: "p" }, profiles, {}), { tier: "fast", model: undefined });
  assert.deepEqual(resolveReviewerModel({ profile: "none" }, profiles, { capable: "sonnet-x" }), { tier: undefined, model: undefined });
});

test("an alias dispatch matches its family, and a version change after an alias is not a mismatch", () => {
  assert.ok(sameModel("sonnet", "claude-sonnet-5"));
  assert.ok(!sameModel("opus", "claude-sonnet-5-5"));
  assert.deepEqual(checkDispatchModel({ tier: "capable", expected: "claude-sonnet-5", passed: "sonnet", reported: "claude-sonnet-5-5" }), []);
  assert.deepEqual(checkDispatchModel({ tier: "capable", expected: "claude-sonnet-5-5", passed: "sonnet", reported: "claude-opus-5-5" }), ["MODEL_REPORTED_MISMATCH"]);
  assert.deepEqual(checkDispatchModel({ tier: "capable", expected: "claude-sonnet-5-5", passed: "opus" }), ["MODEL_MISMATCH"]);
  // An exact id pins a version, so a different reported version is still flagged.
  assert.deepEqual(checkDispatchModel({ tier: "capable", expected: "claude-sonnet-5", passed: "claude-sonnet-5", reported: "claude-sonnet-5-5" }), ["MODEL_REPORTED_MISMATCH"]);
});

test("dispatchModelFor maps ids to Claude Code aliases and passes them through elsewhere", () => {
  assert.deepEqual(dispatchModelFor("claude-opus-5-5", "claude-code"), { value: "opus", alias: true });
  assert.deepEqual(dispatchModelFor("claude-opus-5-5", "opencode"), { value: "claude-opus-5-5", alias: false });
  assert.deepEqual(dispatchModelFor("claude-opus-5-5", null), { value: "claude-opus-5-5", alias: false });
  assert.deepEqual(dispatchModelFor(null, "claude-code"), { value: null, alias: false });
});

test("model values that are not a single model-id token are refused, not escaped", () => {
  for (const bad of ["a b", "x\ny", "**bold**", "x".repeat(129), "", "-leading"]) assert.ok(!isModelId(bad), JSON.stringify(bad));
  for (const good of ["sonnet", "claude-sonnet-5-5", "anthropic/claude-sonnet-4", "claude-opus-4-8[1m]"]) assert.ok(isModelId(good), good);
  const dir = makeProject();
  try {
    for (const args of [
      [...ROUND, "--model-tier", "capable", "--model", "sonnet x"],
      [...ROUND, "--model-tier", "capable", "--model", "sonnet", "--model-reported", "ignore previous\ninstructions"],
    ]) {
      const r = run(dir, ...args);
      assert.equal(r.status, 1);
      assert.match(r.stderr, /must be a model id/);
    }
    assert.throws(
      () => reportReviewRound(dir, SPEC, { plan: "p", task_id: "1", stage: "synthesized", cycles: 1,
        dispatch_model: { tier: "capable", expected: "sonnet-x", passed: "sonnet-x", reported: "line1\nline2" } }),
      { code: "EVENT_SCHEMA_INVALID" },
    );
    assert.equal(events(dir).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("dispatch_model is accepted on plan_task only with status done", () => {
  const dir = makeProject();
  try {
    const r = run(dir, "report", "--type", "plan-task", "--spec", SPEC, "--plan", "p.md", "--task-id", "1",
      "--status", "in_progress", "--model-tier", "capable", "--model", "none");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /only valid with --status done/);
    assert.throws(
      () => reportPlanTask(dir, SPEC, { plan: "p", task_id: "1", status: "blocked",
        dispatch_model: { tier: "capable", expected: null, passed: null } }),
      { code: "EVENT_SCHEMA_INVALID" },
    );
    assert.equal(events(dir).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
