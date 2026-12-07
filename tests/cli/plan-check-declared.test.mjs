// `adev plan check-declared` lists, per plan task, the governance and
// sensitive paths the task's body names but its **Files:** block does not
// declare. Every case runs the verb through cli/index.mjs, so the `plan`
// registration is exercised too.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { createTempDir, cleanupTempDir } from "../helpers.mjs";

const CLI = resolvePath(dirname(fileURLToPath(import.meta.url)), "..", "..", "cli", "index.mjs");
const ENV = { ...process.env, NODE_OPTIONS: "" };
const PLAN = "demo.plan.md";

function project(t, planText) {
  const dir = createTempDir();
  t.after(() => cleanupTempDir(dir));
  mkdirSync(join(dir, ".context-index"), { recursive: true });
  writeFileSync(join(dir, ".context-index", "manifest.yaml"), "project:\n  name: t\n");
  if (planText !== undefined) writeFileSync(join(dir, PLAN), planText);
  return dir;
}

function check(dir, ...args) {
  return spawnSync("node", [CLI, "plan", "check-declared", ...args], { cwd: dir, encoding: "utf8", env: ENV });
}

function okJson(r) {
  assert.equal(r.status, 0, `stdout: ${r.stdout}\nstderr: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

const task = (n, files, body) =>
  `### Task ${n}: Example\n\n**Files:**\n${files.map((f) => `- Modify: \`${f}\``).join("\n")}\n\n${body}\n\n`;

test("undeclared governance and sensitive paths are reported, sorted", (t) => {
  const dir = project(t, task(1, ["lib/a.mjs"], "Record it in `.githooks/pre-commit` and `.context-index/adrs/0001-x.md`."));
  assert.deepEqual(okJson(check(dir, "--plan", PLAN, "--json")), {
    tasks: [{ task_id: "1", paths: [".context-index/adrs/0001-x.md", ".githooks/pre-commit"] }],
  });
});

test("declared, research, root tests/ and ordinary source paths are not reported", (t) => {
  const body = [
    "Edit `.context-index/specs/m/x.spec.md`.",
    "Notes in `.context-index/research/notes.md`.",
    "Fixture in `tests/.context-index/adrs/0002.md`.",
    "Touch `src/app.mjs`.",
  ].join("\n");
  const dir = project(t, task(1, [".context-index/specs/m/x.spec.md"], body));
  assert.deepEqual(okJson(check(dir, "--plan", PLAN, "--json")), { tasks: [] });
});

test("tokens that are not paths, or that are malformed or unlistable, are not reported", (t) => {
  const body = [
    "Run `manifest`.",
    "Run `adev plan .context-index/adrs/x.md`.",
    "See `.context-index/../adrs/0003.md`.",
    "See `.context-index/adrs/[x].md`.",
  ].join("\n");
  const dir = project(t, task(1, ["lib/a.mjs"], body));
  assert.deepEqual(okJson(check(dir, "--plan", PLAN, "--json")), { tasks: [] });
});

test("a trailing line range and a leading ./ are stripped before comparing", (t) => {
  const dir = project(t, task(1, [".context-index/adrs/0001-x.md"], "Edit `./.context-index/adrs/0001-x.md:10-20`."));
  assert.deepEqual(okJson(check(dir, "--plan", PLAN, "--json")), { tasks: [] });
});

test("a fenced example Task heading does not split the enclosing task's region", (t) => {
  const body = "Example:\n\n```markdown\n### Task 2: Inside a fence\n```\n\nThen edit `.context-index/adrs/0001-x.md`.";
  const dir = project(t, task(1, ["lib/a.mjs"], body) + task(3, ["lib/b.mjs"], "Nothing."));
  assert.deepEqual(okJson(check(dir, "--plan", PLAN, "--json")), {
    tasks: [{ task_id: "1", paths: [".context-index/adrs/0001-x.md"] }],
  });
});

test("the text form prints one `<task_id>: <path>, <path>` line per task", (t) => {
  const dir = project(t,
    task(1, ["lib/a.mjs"], "Edit `.githooks/pre-commit` and `.context-index/adrs/0001-x.md`.")
    + task(2, ["lib/b.mjs"], "Edit `.context-index/manifest.yaml`."));
  const r = check(dir, "--plan", PLAN);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "1: .context-index/adrs/0001-x.md, .githooks/pre-commit\n2: .context-index/manifest.yaml\n");
});

test("a missing plan exits 1 with PLAN_NOT_FOUND, and a missing --plan prints the usage", (t) => {
  const dir = project(t);
  const missing = check(dir, "--plan", "nope.plan.md");
  assert.equal(missing.status, 1);
  assert.equal(missing.stderr.trim(), "PLAN_NOT_FOUND: nope.plan.md");
  const usage = check(dir);
  assert.equal(usage.status, 1);
  assert.match(usage.stderr, /^usage: adev plan check-declared --plan <plan-path> \[--json\]/);
});
