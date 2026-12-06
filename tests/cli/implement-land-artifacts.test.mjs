// `adev implement land-artifacts` commits a spec's lifecycle files before
// check-flags captures run_base, so lite authorization and the tripwire read a
// tree that already holds them. Every case runs the real CLI in a temp git repo.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { createTempDir, cleanupTempDir } from "../helpers.mjs";
import {
  IDS,
  git as fxGit,
  makeFixture,
  okJson as fxOkJson,
  runVerb,
  runVerbRaw,
  write as fxWrite,
} from "./implement-depth-fixture.mjs";

const CLI = resolvePath(dirname(fileURLToPath(import.meta.url)), "..", "..", "cli", "index.mjs");
const ENV = { ...process.env, NODE_OPTIONS: "" };

const DIR = ".context-index/specs/features/demo";
const SPEC = `${DIR}/demo.spec.md`;
const REVIEW = `${DIR}/demo.review.md`;
const BLOCKERS = `${DIR}/demo.blockers.md`;
const PLAN = `${DIR}/demo.plan.md`;
const SIDECAR = `${DIR}/demo.routing.json`;
const LOG = ".context-index/lifecycle-state/demo.jsonl";
const BASE_SPEC = `${DIR}/base.spec.md`;
const BASE_LOG = ".context-index/lifecycle-state/base.jsonl";

function git(dir, ...args) {
  const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function write(dir, rel, text = "x\n") {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
}

function repo(t, files = {}) {
  const dir = createTempDir();
  t.after(() => cleanupTempDir(dir));
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "t@t.com");
  git(dir, "config", "user.name", "t");
  git(dir, "config", "commit.gpgsign", "false");
  git(dir, "config", "core.hooksPath", ".git/hooks");
  write(dir, ".context-index/manifest.yaml", "project:\n  name: t\n");
  write(dir, "README.md", "# t\n");
  for (const [rel, text] of Object.entries(files)) write(dir, rel, text);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  return dir;
}

const specText = (extra = "") => `---\ncharter: demo\nstatus: review-passed\n${extra}---\n# Demo\n`;

function writeArtifacts(dir, { spec = specText() } = {}) {
  write(dir, SPEC, spec);
  write(dir, REVIEW, "# Review\n");
  write(dir, PLAN, "# Plan\n");
  write(dir, SIDECAR, '{"version":1,"entries":[]}\n');
  write(dir, LOG, '{"event":"lifecycle_step"}\n');
}

function land(dir, ...args) {
  return spawnSync("node", [CLI, "implement", "land-artifacts", ...args], { cwd: dir, encoding: "utf8", env: ENV });
}

const landDemo = (dir) => land(dir, "--spec", SPEC, "--plan", PLAN);

function okJson(r) {
  assert.equal(r.status, 0, `stdout: ${r.stdout}\nstderr: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

const committedPaths = (dir, sha) =>
  git(dir, "show", "--name-only", "--format=", sha).split("\n").filter(Boolean).sort();

test("five untracked lifecycle files land in one commit with the message and Spec trailer", (t) => {
  const dir = repo(t);
  writeArtifacts(dir);
  const before = git(dir, "rev-parse", "HEAD");
  const out = okJson(landDemo(dir));
  const expected = [LOG, SPEC, PLAN, REVIEW, SIDECAR].sort();
  assert.deepEqual(out.landed, expected);
  assert.deepEqual(out.ignored, []);
  assert.equal(out.commit, git(dir, "rev-parse", "HEAD"));
  assert.equal(git(dir, "rev-parse", "HEAD~1"), before);
  assert.deepEqual(committedPaths(dir, out.commit), expected);
  assert.equal(
    git(dir, "log", "-1", "--format=%B"),
    `docs(demo): land lifecycle artifacts for demo\n\nSpec: ${SPEC}`,
  );
  assert.equal(git(dir, "status", "--porcelain"), "");
});

test("an amendment's base spec log lands when modified", (t) => {
  const dir = repo(t, { [BASE_SPEC]: "---\ncharter: demo\n---\n# Base\n", [BASE_LOG]: '{"event":"a"}\n' });
  writeArtifacts(dir, { spec: specText(`amends: ${BASE_SPEC}\n`) });
  write(dir, BASE_LOG, '{"event":"a"}\n{"event":"spec_amended"}\n');
  const out = okJson(landDemo(dir));
  assert.ok(out.landed.includes(BASE_LOG), out.landed.join(", "));
  assert.ok(!out.landed.includes(BASE_SPEC), "the base spec itself is not in the landing set");
  assert.deepEqual(committedPaths(dir, out.commit), out.landed);
});

test("a staged unrelated file stays staged and is absent from the commit", (t) => {
  const dir = repo(t);
  writeArtifacts(dir);
  write(dir, "lib/other.mjs", "export {};\n");
  git(dir, "add", "lib/other.mjs");
  const out = okJson(landDemo(dir));
  assert.ok(!committedPaths(dir, out.commit).includes("lib/other.mjs"));
  assert.equal(git(dir, "status", "--porcelain", "--", "lib/other.mjs"), "A  lib/other.mjs");
});

test("a gitignored sidecar is listed under ignored and not committed", (t) => {
  const dir = repo(t, { ".gitignore": "*.routing.json\n" });
  writeArtifacts(dir);
  const out = okJson(landDemo(dir));
  assert.deepEqual(out.ignored, [SIDECAR]);
  assert.ok(!out.landed.includes(SIDECAR));
  assert.ok(!committedPaths(dir, out.commit).includes(SIDECAR));
});

test("with nothing to land, no commit is made and the output has all three keys", (t) => {
  const dir = repo(t, { [SPEC]: specText(), [PLAN]: "# Plan\n" });
  const before = git(dir, "rev-parse", "HEAD");
  const r = landDemo(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { landed: [], ignored: [], commit: null });
  assert.equal(git(dir, "rev-parse", "HEAD"), before);
});

test("a tracked, modified sidecar lands", (t) => {
  const dir = repo(t, { [SPEC]: specText(), [PLAN]: "# Plan\n", [SIDECAR]: '{"version":1,"entries":[]}\n' });
  write(dir, SIDECAR, '{"version":1,"entries":[{"task_id":"t1"}]}\n');
  const out = okJson(landDemo(dir));
  assert.deepEqual(out.landed, [SIDECAR]);
  assert.deepEqual(committedPaths(dir, out.commit), [SIDECAR]);
});

test("a rejecting pre-commit hook fails with LAND_ARTIFACTS_FAILED and leaves the paths untracked", (t) => {
  const dir = repo(t);
  writeArtifacts(dir);
  const hook = join(dir, ".git", "hooks", "pre-commit");
  write(dir, ".git/hooks/pre-commit", "#!/bin/sh\necho 'rejected by hook' >&2\nexit 1\n");
  chmodSync(hook, 0o755);
  const before = git(dir, "rev-parse", "HEAD");
  const r = landDemo(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^LAND_ARTIFACTS_FAILED: /);
  assert.equal(git(dir, "rev-parse", "HEAD"), before);
  const status = git(dir, "status", "--porcelain", "--untracked-files=all").split("\n").sort();
  assert.deepEqual(status, [LOG, SPEC, PLAN, REVIEW, SIDECAR].sort().map((p) => `?? ${p}`));
});

test("a rejected commit removes the temporary message directory", (t) => {
  const dir = repo(t);
  writeArtifacts(dir);
  const hook = join(dir, ".git", "hooks", "pre-commit");
  write(dir, ".git/hooks/pre-commit", "#!/bin/sh\nexit 1\n");
  chmodSync(hook, 0o755);
  const tmp = createTempDir();
  t.after(() => cleanupTempDir(tmp));
  const r = spawnSync("node", [CLI, "implement", "land-artifacts", "--spec", SPEC, "--plan", PLAN], {
    cwd: dir, encoding: "utf8", env: { ...ENV, TMPDIR: tmp },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^LAND_ARTIFACTS_FAILED: /);
  assert.deepEqual(readdirSync(tmp).filter((n) => n.startsWith("adev-land-artifacts-")), []);
});

test("a detached HEAD fails with LAND_ARTIFACTS_FAILED and no commit", (t) => {
  const dir = repo(t);
  git(dir, "checkout", "-q", "--detach");
  writeArtifacts(dir);
  const before = git(dir, "rev-parse", "HEAD");
  const r = landDemo(dir);
  assert.equal(r.status, 1);
  assert.equal(r.stderr.trim(), "LAND_ARTIFACTS_FAILED: detached HEAD");
  assert.equal(git(dir, "rev-parse", "HEAD"), before);
  assert.equal(git(dir, "diff", "--cached", "--name-only"), "");
});

test("an out-of-root amends, a bad slug and no valid charter name are LAND_PATH_REJECTED with no git write", (t) => {
  const cases = [
    ["amends outside the root", SPEC, specText("amends: ../../outside/base.spec.md\n")],
    ["slug failing the pattern", `${DIR}/_demo.spec.md`, specText()],
    ["no valid charter or directory", ".context-index/specs/Bad Dir/demo.spec.md", "---\ncharter: Bad Name\n---\n# x\n"],
  ];
  for (const [name, spec, text] of cases) {
    const dir = repo(t);
    write(dir, spec, text);
    write(dir, PLAN, "# Plan\n");
    write(dir, "lib/staged.mjs", "export {};\n");
    git(dir, "add", "lib/staged.mjs");
    const before = git(dir, "rev-parse", "HEAD");
    const r = land(dir, "--spec", spec, "--plan", PLAN);
    assert.equal(r.status, 1, name);
    assert.match(r.stderr, /^LAND_PATH_REJECTED: /, name);
    assert.equal(git(dir, "rev-parse", "HEAD"), before, name);
    assert.equal(git(dir, "diff", "--cached", "--name-only"), "lib/staged.mjs", name);
  }
});

test("a missing --spec or --plan prints the usage line", (t) => {
  const dir = repo(t);
  for (const args of [["--plan", PLAN], ["--spec", SPEC], []]) {
    const r = land(dir, ...args);
    assert.equal(r.status, 1);
    assert.equal(r.stderr.trim(), "usage: adev implement land-artifacts --spec <spec-path> --plan <plan-path>");
  }
});

test("end to end: an untracked sidecar is landed, then check-flags and a provisional resolve-depth grant lite", (t) => {
  const { dir } = makeFixture(t, { declared: "lib/a.mjs" });
  fxGit(dir, "rm", "-q", "--cached", "p.routing.json");
  fxGit(dir, "commit", "-q", "-m", "untrack the sidecar");
  fxWrite(dir, "x.spec.md", "---\ncharter: demo\nrisk_level: low\n---\n# x\n");
  assert.equal(fxGit(dir, "status", "--porcelain", "--", "p.routing.json"), "?? p.routing.json");

  const landed = fxOkJson(runVerbRaw("land-artifacts", dir, "--spec", "x.spec.md", "--plan", "p.plan.md"));
  assert.deepEqual(landed.landed, ["p.routing.json", "x.spec.md"]);

  const flags = fxOkJson(runVerbRaw("check-flags", dir, "--spec", "x.spec.md", "--lite"));
  assert.equal(flags.run_base, landed.commit);
  const out = fxOkJson(runVerb("resolve-depth", dir, ...IDS, "--lite", "--run-base", flags.run_base, "--pass", "provisional"));
  assert.equal(out.depth, "lite");
  assert.equal(out.lite_denied, null);
  assert.deepEqual(out.warnings.filter((w) => w.code === "ROUTING_SIDECAR_MISSING"), []);
});
