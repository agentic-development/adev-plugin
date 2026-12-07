// `adev implement guard-paths` is the fail-closed guard on the final review's
// orchestrator fix. Every case runs the real CLI in a fresh temporary
// repository whose fixture commit is `run_base`, so the staged-set union never
// carries another case's paths.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";

import { createTempGitRepo, cleanupTempDir } from "../helpers.mjs";

const CLI = resolvePath(dirname(fileURLToPath(import.meta.url)), "..", "..", "cli", "index.mjs");
const ENV = { ...process.env, NODE_OPTIONS: "" };

const SPEC = "demo/x.spec.md";
const PLAN = "demo/x.plan.md";

function write(dir, rel, text) {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
}

function git(dir, ...args) {
  const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function commitAll(dir) {
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "fixture");
  return git(dir, "rev-parse", "HEAD");
}

function fixture(t, { charter = "demo" } = {}) {
  const dir = createTempGitRepo();
  t.after(() => cleanupTempDir(dir));
  write(dir, ".context-index/manifest.yaml", "project:\n  name: t\n");
  write(dir, ".context-index/governance/sensitive-paths.yaml", 'sensitive_paths:\n  - ".githooks/**"\n  - "ops/**"\n');
  write(dir, ".context-index/governance/boundaries.yaml",
    "boundaries:\n  - id: no-vendor\n    severity: error\n    pattern: '^vendor/'\n    exclude: []\n");
  write(dir, SPEC, `---\ncharter: ${charter}\nrisk_level: low\n---\n# x\n`);
  write(dir, PLAN, "> **Spec:** demo/x.spec.md\n");
  write(dir, "demo/x.routing.json", '{"version":1,"entries":[]}\n');
  const runBase = commitAll(dir);
  return { dir, runBase };
}

function stage(dir, ...rels) {
  for (const rel of rels) write(dir, rel, `${rel}\n`);
  git(dir, "add", "--", ...rels);
}

function guard(dir, runBase, operands, { json = true, spec = SPEC, plan = PLAN } = {}) {
  const args = [CLI, "implement", "guard-paths", "--spec", spec, "--plan", plan, "--run-base", runBase];
  if (json) args.push("--json");
  args.push("--", ...operands);
  return spawnSync("node", args, { cwd: dir, encoding: "utf8", env: ENV });
}

function blocked(r) {
  assert.equal(r.status, 0, `stdout: ${r.stdout}\nstderr: ${r.stderr}`);
  return JSON.parse(r.stdout).blocked;
}

const sortEntries = (entries) =>
  [...entries].sort((a, b) => (a.path + a.leg).localeCompare(b.path + b.leg));

test("sensitive, boundary and governance operands are blocked; an ordinary path is not", (t) => {
  const { dir, runBase } = fixture(t);
  const paths = [".githooks/pre-commit", "vendor/lib.mjs", ".context-index/adrs/0001-x.md", "lib/x.mjs",
    "tests/fixtures/.context-index/x.md"];
  stage(dir, ...paths);
  assert.deepEqual(sortEntries(blocked(guard(dir, runBase, paths))), sortEntries([
    { path: ".githooks/pre-commit", leg: "sensitive-path" },
    { path: "vendor/lib.mjs", leg: "boundary" },
    { path: ".context-index/adrs/0001-x.md", leg: "governance" },
  ]));
});

test("bookkeeping and the run's plan file are blocked as governance (intended over-block)", (t) => {
  const { dir, runBase } = fixture(t);
  stage(dir, ".context-index/lifecycle-state/x.jsonl");
  write(dir, PLAN, "> **Spec:** demo/x.spec.md\n\nedited\n");
  git(dir, "add", "--", PLAN);
  const out = blocked(guard(dir, runBase, [".context-index/lifecycle-state/x.jsonl", PLAN]));
  assert.deepEqual(out, [
    { path: ".context-index/lifecycle-state/x.jsonl", leg: "governance" },
    { path: PLAN, leg: "governance" },
  ]);
});

test("a staged path the caller did not pass is still checked", (t) => {
  const { dir, runBase } = fixture(t);
  stage(dir, "lib/x.mjs");
  write(dir, ".context-index/manifest.yaml", "project:\n  name: changed\n");
  git(dir, "add", "--", ".context-index/manifest.yaml");
  assert.deepEqual(blocked(guard(dir, runBase, ["lib/x.mjs"])), [
    { path: ".context-index/manifest.yaml", leg: "governance" },
  ]);
});

test("a staged symlink is reported special-entry", (t) => {
  const { dir, runBase } = fixture(t);
  symlinkSync("../README.md", join(dir, "lib-link"));
  git(dir, "add", "--", "lib-link");
  assert.deepEqual(blocked(guard(dir, runBase, ["lib-link"])), [{ path: "lib-link", leg: "special-entry" }]);
});

test("malformed operands are reported malformed only", (t) => {
  const { dir, runBase } = fixture(t);
  assert.deepEqual(blocked(guard(dir, runBase, ["../escape", "a//b"])), [
    { path: "../escape", leg: "malformed" },
    { path: "a//b", leg: "malformed" },
  ]);
});

test("the sensitive set is read at --run-base, not from a later commit", (t) => {
  const { dir, runBase } = fixture(t);
  write(dir, ".context-index/governance/sensitive-paths.yaml", "sensitive_paths: []\n");
  commitAll(dir);
  stage(dir, "ops/deploy.sh");
  assert.deepEqual(blocked(guard(dir, runBase, ["ops/deploy.sh"])), [
    { path: "ops/deploy.sh", leg: "sensitive-path" },
  ]);
  const later = git(dir, "rev-parse", "HEAD");
  assert.deepEqual(blocked(guard(dir, later, ["ops/deploy.sh"])), [], "the later commit's rules drop ops/**");
});

test("nothing governed staged: an empty blocked list and exit 0", (t) => {
  const { dir, runBase } = fixture(t);
  stage(dir, "lib/x.mjs");
  const r = guard(dir, runBase, ["lib/x.mjs"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '{"blocked":[]}');
});

test("text mode prints one <leg>\\t<path> line per entry", (t) => {
  const { dir, runBase } = fixture(t);
  stage(dir, ".githooks/pre-commit", "vendor/lib.mjs");
  const r = guard(dir, runBase, [".githooks/pre-commit", "vendor/lib.mjs"], { json: false });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "sensitive-path\t.githooks/pre-commit\nboundary\tvendor/lib.mjs\n");
});

test("a missing --spec, --plan or --run-base prints the usage and exits 1", async (t) => {
  const { dir, runBase } = fixture(t);
  const full = ["--spec", SPEC, "--plan", PLAN, "--run-base", runBase];
  for (const flag of ["--spec", "--plan", "--run-base"]) {
    await t.test(flag, () => {
      const i = full.indexOf(flag);
      const args = [...full.slice(0, i), ...full.slice(i + 2)];
      const r = spawnSync("node", [CLI, "implement", "guard-paths", ...args, "--json", "--", "lib/x.mjs"],
        { cwd: dir, encoding: "utf8", env: ENV });
      assert.equal(r.status, 1);
      assert.match(r.stderr, /usage: adev implement guard-paths/);
    });
  }
});

test("invalid inputs are refused before any governance read", async (t) => {
  await t.test("a charter: that is not a slug", (tt) => {
    const { dir, runBase } = fixture(tt, { charter: '"Bad Slug"' });
    const r = guard(dir, runBase, ["lib/x.mjs"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /INVALID_GUARD_INPUT/);
  });
  await t.test("a spec outside the project root", (tt) => {
    const { dir, runBase } = fixture(tt);
    const r = guard(dir, runBase, ["lib/x.mjs"], { spec: "../outside.spec.md" });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /INVALID_GUARD_INPUT/);
  });
  await t.test("a spec that is not .spec.md", (tt) => {
    const { dir, runBase } = fixture(tt);
    const r = guard(dir, runBase, ["lib/x.mjs"], { spec: PLAN });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /INVALID_GUARD_INPUT/);
  });
  await t.test("an invalid --run-base", (tt) => {
    const { dir } = fixture(tt);
    const r = guard(dir, "deadbeef", ["lib/x.mjs"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /INVALID_COMMIT_ID/);
  });
});
