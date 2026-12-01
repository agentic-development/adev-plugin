/**
 * Regression test for the four migration defects of the `fde` board (GitHub #452, PR #454 report),
 * reproduced on a REAL `br` workspace and checked through the verbs a user runs.
 *
 * The board mixes the shapes that broke it: a reference that is an adev ID, a GitHub URL naming an
 * issue already in the target repository, `repo#n`, a file path, a dotted child made with
 * `br create --parent`, and dependencies on referenced items. The four defects:
 *   1. a migration aborted at the first bad reference with GITHUB_INVALID_FIELD_VALUE;
 *   2. an item whose reference held an adev ID migrated under that ID, not its native one;
 *   3. a reference was reported as the issue's ID, in list/show/ready and as a dependency;
 *   4. a child made with `br --parent` reported no parent, and dotted children migrated top-level.
 *
 * Opt-in bucket (`npm run test:evals`): needs `br`, fails loudly without it, uses no token and no network
 * (the GitHub side is replayed from recorded fixtures).
 */

import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PLUGIN_ROOT, createTempDir, cleanupTempDir } from "../../helpers.mjs";
import { run as migrate } from "../../../lib/cli/issues-migrate.mjs";
import { createPayload } from "../../../lib/issues/github/migrate.mjs";
import { ISSUE_PROJECT_ITEMS_QUERY } from "../../../lib/issues/github/queries.mjs";
import { replayExec } from "../../issues/github/replay-transport.mjs";
import { buildBoard } from "../../issues/github/fixtures/board.mjs";
import { githubTarget } from "../../issues/github/fixtures/migrate.mjs";

const CLI = join(PLUGIN_ROOT, "cli", "index.mjs");
const dirs = [];
after(() => dirs.forEach(cleanupTempDir));

before(() => {
  try {
    execFileSync("br", ["--version"], { stdio: "pipe" });
  } catch {
    assert.fail("`br` is not installed, so the beads defects cannot be reproduced. Install it from https://github.com/Dicklesworthstone/beads_rust/releases or run the default bucket (`npm test`).");
  }
});

const br = (dir, args) => execFileSync("br", args, { cwd: dir, encoding: "utf8", stdio: "pipe" });
const create = (dir, title, extra = []) => {
  const made = JSON.parse(br(dir, ["create", `adev-fixture: ${title}`, "--type", "task", ...extra, "--json"]));
  return (Array.isArray(made) ? made[0] : made).id;
};

/** The board the defects were found on, in miniature, with the target repository `acme/board`. */
function fdeBoard() {
  const dir = createTempDir();
  dirs.push(dir);
  mkdirSync(join(dir, ".context-index"), { recursive: true });
  const manifest = {
    project: { name: "adev-fixture" },
    tasks: { backend: "beads", github: { project: "https://github.com/orgs/acme/projects/7", repo: "acme/board", type_source: "labels" } },
  };
  writeFileSync(
    join(dir, ".context-index", "manifest.yaml"),
    `project:\n  name: adev-fixture\ntasks:\n  backend: beads\n  github:\n    project: ${manifest.tasks.github.project}\n    repo: acme/board\n    type_source: labels\n`,
  );
  execFileSync("git", ["init", "-q", "-b", "main", "."], { cwd: dir, stdio: "pipe" });
  br(dir, ["init", "--prefix", "fde"]);

  const id = {};
  id.plain = create(dir, "no reference");
  id.adev = create(dir, "reference is an adev id", ["--external-ref=issue-qlht3q"]);
  id.url = create(dir, "reference is an existing target-repo issue", ["--external-ref=https://github.com/acme/board/issues/4"]);
  id.repoN = create(dir, "reference is repo#n", ["--external-ref=fde-kit#108"]);
  id.path = create(dir, "reference is a path", ["--external-ref=docs/notes.md"]);
  id.parent = create(dir, "parent");
  id.child = create(dir, "dotted child", ["--parent", id.parent]);
  id.dependent = create(dir, "depends on referenced items");
  br(dir, ["dep", "add", id.dependent, id.repoN]);
  br(dir, ["dep", "add", id.dependent, id.path]);
  return { dir, manifest, id };
}

const cli = (dir, args) => {
  const r = spawnSync("node", [CLI, ...args], { cwd: dir, encoding: "utf8", input: "" });
  return { exit: r.status, stdout: r.stdout, stderr: r.stderr };
};
const json = (r) => JSON.parse(r.stdout);

const REFERENCES = ["https://github.com/acme/board/issues/4", "fde-kit#108", "docs/notes.md", "issue-qlht3q"];

test("defect 3: a reference is never reported as an ID, in list, ready or show (#452)", () => {
  const { dir, id } = fdeBoard();
  const listed = json(cli(dir, ["issues", "list", "--json"]));
  const ids = listed.map((i) => i.id);
  for (const ref of REFERENCES) assert.equal(ids.includes(ref), false, `${ref} must not appear as an ID in list`);
  for (const key of ["plain", "adev", "url", "repoN", "path", "parent", "child", "dependent"]) assert.ok(ids.includes(id[key]), `${id[key]} is listed under its br id`);

  const ready = json(cli(dir, ["issues", "ready", "--json"]));
  for (const ref of REFERENCES) assert.equal(ready.some((i) => i.id === ref), false, `${ref} must not appear as an ID in ready`);

  const shown = json(cli(dir, ["issues", "show", id.url, "--json"]));
  assert.equal(shown.id, id.url);
  assert.equal(shown.external_ref, "https://github.com/acme/board/issues/4", "the URL is the reference, unchanged");
  assert.equal(cli(dir, ["issues", "show", "https://github.com/acme/board/issues/4", "--json"]).exit, 1, "a reference does not resolve as an ID");
});

test("defect 3: a dependency on a referenced item is reported by its br id (#452)", () => {
  const { dir, id } = fdeBoard();
  const expected = [id.repoN, id.path].sort();
  const shown = json(cli(dir, ["issues", "show", id.dependent, "--json"]));
  // `list` and `ready` translate edges for the whole board, a different path from `show`'s single read.
  const listed = json(cli(dir, ["issues", "list", "--json"])).find((i) => i.id === id.dependent);
  for (const [where, issue] of [["show", shown], ["list", listed]]) {
    assert.deepEqual([...issue.dependencies].sort(), expected, where);
    for (const ref of REFERENCES) assert.equal(issue.dependencies.includes(ref), false, `${ref} is not a dependency ID in ${where}`);
  }
});

test("defect 2: an adev id held in external_ref is an alias; the issue keeps its native id (#452)", () => {
  const { dir, id } = fdeBoard();
  const shown = json(cli(dir, ["issues", "show", id.adev, "--json"]));
  assert.equal(shown.id, id.adev, "reported under its native br id, not issue-qlht3q");
  assert.deepEqual(shown.aliases, ["issue-qlht3q"]);
  assert.equal(shown.external_ref, "", "an adev id is not the user's reference");
  assert.equal(json(cli(dir, ["issues", "show", "issue-qlht3q", "--json"])).id, id.adev, "the old adev id still resolves");
  assert.deepEqual(createPayload({ item: shown, epic: false }).aliases, [id.adev, "issue-qlht3q"], "a migration writes the native id first, then the alias");
});

test("defect 4: a child made with br --parent reports its parent, and the dotted id is kept (#452)", () => {
  const { dir, id } = fdeBoard();
  assert.ok(id.child.startsWith(`${id.parent}.`), `br gives the child a dotted id: ${id.child}`);
  const shown = json(cli(dir, ["issues", "show", id.child, "--json"]));
  assert.equal(shown.parent_id, id.parent, "the native br parent is reported, not null");
});

test("defects 1, 2, 4: the migration dry run does not abort, plans native ids, and keeps the hierarchy (#452)", async () => {
  const { dir, manifest, id } = fdeBoard();
  // Issue 4 already exists in the target repository and is on the project: the URL item is that issue.
  const issue4 = { number: 4, issueType: "Task", title: "adev-fixture: existing four" };
  const lookup = buildBoard([{ number: 4, issueType: "Task", title: "adev-fixture: existing four" }]).filter((e) => e.query === ISSUE_PROJECT_ITEMS_QUERY);
  const exec = replayExec([...githubTarget([issue4]), ...lookup]);

  const out = [];
  const err = [];
  const original = console.error;
  console.error = (...a) => err.push(a.map(String).join(" "));
  let code;
  try {
    code = await migrate({ projectRoot: dir, argv: ["--from", "beads", "--to", "github", "--dry-run"], manifest, exec, isTTY: false, log: (s) => out.push(s), sleep: async () => {}, now: () => 0 });
  } finally {
    console.error = original;
  }
  const stderr = err.join("\n");
  assert.equal(code, 0, stderr);
  assert.equal(stderr.includes("GITHUB_INVALID_FIELD_VALUE"), false, "defect 1: no abort on a reference");
  const report = JSON.parse(out.join(""));
  assert.equal(report.failures, undefined, "no pre-write failure on any shape");

  // Defect 2: every item is planned under its native br id, never under a reference or an adev id.
  assert.deepEqual([...report.github.would_create_ids].sort(), [id.plain, id.adev, id.repoN, id.path, id.parent, id.child, id.dependent].sort());
  for (const ref of REFERENCES) assert.equal(report.github.would_create_ids.includes(ref), false, `${ref} is not planned as an ID`);
  // Defect 4: the dotted child is planned, and its parent link is replayed instead of becoming top-level.
  assert.ok(report.github.would_create_ids.includes(id.child));
  assert.equal(report.github.parent_links_to_replay, 1, "the br --parent link is replayed");
  // Dependencies on referenced items are replayed by id.
  assert.equal(report.dependencies_to_replay, 2);
  // The URL item is the existing target-repo issue: listed, not copied.
  assert.deepEqual(report.skipped_existing, [{ source_id: id.url, target_id: "gh-4" }]);
  assert.equal(report.in_scope.issues, 7);
});
