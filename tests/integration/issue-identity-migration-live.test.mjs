// Live regression test for the four migration defects of the `fde` board (GitHub #452), run against
// the REAL fixture organization: a beads board of the shapes that broke it is migrated into a scratch
// Projects v2 board in `adev-fixtures`, then every ID, alias, link and reference is read back from GitHub.
//
// The defects: (1) a migration aborted at the first bad reference; (2) an item whose reference held an adev
// ID migrated under that ID, not its native one; (3) a reference was reported as an ID, in list/show and as a
// dependency; (4) a child made with `br --parent` lost its parent and dotted children migrated top-level.
//
// Opt-in (`npm run test:integration`, never `npm test`): it creates and deletes a Projects v2 board and
// creates issues in the fixture repository. When it is run and its infrastructure is missing it fails hard
// naming the gap; it never skips. Safety contract, mirroring scripts/record-github-fixtures.mjs:
//   - GH_TOKEN must be a fine-grained token (`github_pat_…`) for the fixture organization; the maintainer's
//     own `gh` login and classic tokens are refused before any request is sent.
//   - Only a board and repository owned by the fixture organization are touched.
//   - Every title and body this test writes starts with `adev-fixture:`.
//   - Cleanup deletes only the project this run created, checked by number and title, never project 1, and
//     closes only the issues this run created or migrated.

import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PLUGIN_ROOT } from "../helpers.mjs";
import { FIXTURE_OWNERS } from "../../scripts/record-github-fixtures.mjs";

const CLI = join(PLUGIN_ROOT, "cli", "index.mjs");
const OWNER = FIXTURE_OWNERS[0];
const REPO = process.env.ADEV_FIXTURE_REPO ?? `${OWNER}/adev-fixture-board`;
const TITLE_PREFIX = "adev-fixture: identity regression";
const TOKEN = process.env.GH_TOKEN ?? "";
const REFERENCES = ["fde-kit#108", "docs/notes.md", "issue-qlht3q"];

function checkInfra() {
  const problems = [];
  if (TOKEN === "") problems.push("GH_TOKEN is not set (read a fine-grained fixture-organization token with `read -s GH_TOKEN && export GH_TOKEN`)");
  else if (!TOKEN.startsWith("github_pat_")) problems.push("GH_TOKEN is not a fine-grained token (`github_pat_…`); a classic token or your own login is not scoped to the fixture organization");
  if (!REPO.startsWith(`${OWNER}/`)) problems.push(`ADEV_FIXTURE_REPO must be owned by ${OWNER}, got ${REPO}`);
  for (const [tool, args] of [["gh", ["--version"]], ["git", ["--version"]], ["br", ["--version"]]]) {
    try {
      execFileSync(tool, args, { stdio: "ignore" });
    } catch {
      problems.push(`${tool} is not installed`);
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `INTEGRATION_NO_CREDENTIALS: issue-identity-migration-live needs the fixture organization.\n  - ${problems.join("\n  - ")}\n` +
        "This test fails hard rather than skipping; see docs/troubleshooting.md, \"Recording the GitHub conformance fixtures\".",
    );
  }
}

const env = () => ({ ...process.env, GH_TOKEN: TOKEN, GITHUB_TOKEN: "" });

// GitHub is a live network service: a timeout or a 5xx is retried a few times. Every call here is safe to
// repeat, and the migration is resumable by design, so a retried `issues migrate` also exercises the resume.
const TRANSIENT = /timed out|GITHUB_UNREACHABLE|unknown owner type|connection reset|unexpected EOF|HTTP 50[234]/i;
const ATTEMPTS = 3;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const gh = (args, input) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return execFileSync("gh", args, { env: env(), encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"] });
    } catch (err) {
      if (attempt >= ATTEMPTS || !TRANSIENT.test(`${err.stderr}${err.message}`)) throw err;
      pause(5_000 * attempt);
    }
  }
};
const br = (dir, args) => execFileSync("br", args, { cwd: dir, encoding: "utf8", stdio: "pipe" });
const git = (dir, args) => execFileSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd: dir, encoding: "utf8", stdio: "pipe" }).trim();
const redact = (s) => String(s ?? "").split(TOKEN).join("[token]");
const adev = (dir, args) => {
  let result;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const r = spawnSync("node", [CLI, ...args], { cwd: dir, env: env(), encoding: "utf8", input: "", timeout: 540_000 });
    result = { exit: r.status, stdout: redact(r.stdout), stderr: redact(r.stderr) };
    if (result.exit === 0 || !TRANSIENT.test(`${result.stdout}${result.stderr}`)) break;
    pause(5_000 * attempt);
  }
  return result;
};
const json = (r) => JSON.parse(r.stdout);
const out = (r) => `${r.stderr}\n${r.stdout}`;

const state = { project: null, issues: new Set(), dir: null, id: {}, existing: null, manifestPath: null, startedAt: null };

function writeManifest(backend) {
  const project = `https://github.com/orgs/${OWNER}/projects/${state.project ?? 0}`;
  writeFileSync(
    state.manifestPath,
    `project:\n  name: adev-fixture\ntasks:\n  backend: ${backend}\n  github:\n    project: ${project}\n    repo: ${REPO}\n    type_source: auto\n`,
  );
}

function createBoard() {
  const dir = mkdtempSync(join(tmpdir(), "adev-identity-live-"));
  state.dir = dir;
  mkdirSync(join(dir, ".context-index"), { recursive: true });
  state.manifestPath = join(dir, ".context-index", "manifest.yaml");
  writeManifest("beads");
  git(dir, ["init", "-q", "-b", "main"]);
  git(dir, ["config", "user.email", "fixture@example.invalid"]);
  git(dir, ["config", "user.name", "adev-fixture"]);
  git(dir, ["add", "--", ".context-index/manifest.yaml"]);
  git(dir, ["commit", "-q", "-m", "root"]);
  git(dir, ["worktree", "add", "-q", "--orphan", "-b", "beads-board", ".beads"]);
  br(dir, ["init", "--prefix", "fde"]);
  const beads = join(dir, ".beads");
  git(beads, ["config", "user.email", "fixture@example.invalid"]);
  git(beads, ["config", "user.name", "adev-fixture"]);
  git(beads, ["commit", "-q", "--allow-empty", "-m", "board"]);

  const create = (title, extra = []) => {
    const made = JSON.parse(br(dir, ["create", `adev-fixture: ${title}`, "--type", "task", ...extra, "--json"]));
    return (Array.isArray(made) ? made[0] : made).id;
  };
  const id = state.id;
  id.plain = create("no reference");
  id.adev = create("reference is an adev id", ["--external-ref=issue-qlht3q"]);
  id.url = create("reference is an existing target-repo issue", [`--external-ref=https://github.com/${REPO}/issues/${state.existing}`]);
  id.repoN = create("reference is repo#n", ["--external-ref=fde-kit#108"]);
  id.path = create("reference is a path", ["--external-ref=docs/notes.md"]);
  id.parent = create("parent");
  id.child = create("dotted child", ["--parent", id.parent]);
  id.dependent = create("depends on referenced items");
  br(dir, ["dep", "add", id.dependent, id.repoN]);
  br(dir, ["dep", "add", id.dependent, id.path]);
  br(dir, ["dep", "add", id.child, id.url]);
}

function setStatusOptions() {
  const fields = JSON.parse(gh(["project", "field-list", String(state.project), "--owner", OWNER, "--format", "json"])).fields;
  const status = fields.find((f) => f.name === "Status");
  const options = [["Backlog", "GRAY"], ["Ready", "BLUE"], ["In Progress", "YELLOW"], ["In Review", "PURPLE"], ["Done", "GREEN"], ["Deferred", "ORANGE"]]
    .map(([name, color]) => ({ name, color, description: "" }));
  const query = "mutation($fieldId: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) { updateProjectV2Field(input: { fieldId: $fieldId, singleSelectOptions: $options }) { projectV2Field { ... on ProjectV2SingleSelectField { name } } } }";
  gh(["api", "graphql", "--input", "-"], JSON.stringify({ query, variables: { fieldId: status.id, options } }));
}

function provision() {
  checkInfra();
  state.startedAt = new Date().toISOString();
  const created = JSON.parse(gh(["project", "create", "--owner", OWNER, "--title", `${TITLE_PREFIX} ${new Date().toISOString()}`, "--format", "json"]));
  state.project = created.number;
  const issueUrl = gh(["issue", "create", "--repo", REPO, "--title", "adev-fixture: identity regression pre-existing issue", "--body", "adev-fixture: an issue that already exists in the target repository."]).trim().split("\n").pop();
  state.existing = Number(issueUrl.split("/").pop());
  state.issues.add(state.existing);
  gh(["project", "item-add", String(state.project), "--owner", OWNER, "--url", issueUrl]);
  createBoard();
  writeManifest("beads");
  const setup = adev(state.dir, ["issues", "github", "setup", "--yes"]);
  assert.equal(setup.exit, 0, out(setup));
  setStatusOptions();
  const check = adev(state.dir, ["issues", "github", "setup", "--check"]);
  assert.equal(check.exit, 0, check.stdout + check.stderr);
}

function deleteScratchProject() {
  const view = JSON.parse(gh(["project", "view", String(state.project), "--owner", OWNER, "--format", "json"]));
  if (!String(view.title).startsWith(TITLE_PREFIX)) throw new Error(`refusing to delete project ${state.project} titled ${JSON.stringify(view.title)}`);
  gh(["project", "delete", String(state.project), "--owner", OWNER]);
}

function cleanup() {
  const failures = [];
  const attempt = (what, fn) => {
    try {
      fn();
    } catch (err) {
      failures.push(`${what}: ${redact(err.message).split("\n")[0]}`);
    }
  };
  if (state.project !== null && state.project !== 1) attempt(`project ${state.project}`, deleteScratchProject);
  attempt("sweep of issues created by this run", () => {
    if (state.startedAt === null) return;
    const open = JSON.parse(gh(["issue", "list", "--repo", REPO, "--state", "open", "--limit", "100", "--json", "number,title,createdAt"]));
    for (const issue of open) {
      if (issue.createdAt >= state.startedAt.replace(/\.\d+Z$/, "Z") && issue.title.startsWith("adev-fixture: ")) state.issues.add(issue.number);
    }
  });
  for (const number of state.issues) attempt(`issue ${number}`, () => gh(["issue", "close", String(number), "--repo", REPO, "--reason", "not planned"]));
  if (state.dir) rmSync(state.dir, { recursive: true, force: true });
  assert.deepEqual(failures, [], "cleanup must remove what this run created");
}

describe("integration: issue identity, beads board migrated into the live fixture project (#452)", () => {
  let planned;
  let migrated;
  const show = (input) => adev(state.dir, ["issues", "show", input, "--json"]);
  const map = () => migrated.github.id_map;

  before(() => {
    try {
      provision();
    } catch (err) {
      // `after` does not run when `before` fails, so clean up what setup created before surfacing the error.
      try {
        cleanup();
      } catch (cleanupErr) {
        err.message += `\n(and cleanup failed: ${cleanupErr.message})`;
      }
      throw err;
    }
  });
  after(cleanup);

  it("defect 1: the dry run does not abort on any reference shape, and the URL item is the existing issue", () => {
    const r = adev(state.dir, ["issues", "migrate", "--from", "beads", "--to", "github", "--dry-run"]);
    assert.equal(r.exit, 0, out(r));
    assert.equal(r.stderr.includes("GITHUB_INVALID_FIELD_VALUE"), false);
    planned = json(r);
    assert.equal(planned.failures, undefined);
    assert.deepEqual(planned.skipped_existing, [{ source_id: state.id.url, target_id: `gh-${state.existing}` }]);
  });

  it("defects 2 and 4: every other item is planned under its native br id, with the hierarchy kept", () => {
    const id = state.id;
    assert.deepEqual([...planned.github.would_create_ids].sort(), [id.plain, id.adev, id.repoN, id.path, id.parent, id.child, id.dependent].sort());
    for (const ref of REFERENCES) assert.equal(planned.github.would_create_ids.includes(ref), false, `${ref} is not planned as an ID`);
    assert.equal(planned.github.parent_links_to_replay, 1, "the br --parent link is replayed");
    assert.equal(planned.dependencies_to_replay, 2);
    assert.deepEqual(planned.dependencies_unreplayed, [{ from: id.child, to: id.url, target_id: `gh-${state.existing}` }]);
  });

  it("the real migration completes without errors", () => {
    const r = adev(state.dir, ["issues", "migrate", "--from", "beads", "--to", "github", "--yes"]);
    assert.equal(r.exit, 0, out(r));
    migrated = json(r);
    assert.deepEqual(migrated.errors, []);
    assert.equal(migrated.created.issues, 7);
    const migratedIds = Object.entries(state.id).filter(([key]) => key !== "url").map(([, value]) => value);
    assert.deepEqual(Object.keys(map()).sort(), migratedIds.sort());
    for (const target of Object.values(map())) state.issues.add(Number(target.slice(3)));
  });

  it("a re-run recognizes every item by alias and creates nothing", () => {
    const r = adev(state.dir, ["issues", "migrate", "--from", "beads", "--to", "github", "--dry-run"]);
    assert.equal(r.exit, 0, out(r));
    const again = json(r);
    assert.equal(again.already_migrated, 7);
    assert.deepEqual(again.would_create, { issues: 0, epics: 0 });
  });

  it("defect 2: every br id and the adev alias resolve to the migrated issue", () => {
    writeManifest("github");
    for (const key of ["plain", "adev", "repoN", "path", "parent", "child", "dependent"]) {
      const r = show(state.id[key]);
      assert.equal(r.exit, 0, `${key}: ${r.stderr}`);
      assert.equal(json(r).id, map()[state.id[key]], key);
      assert.ok(json(r).aliases.includes(state.id[key]), `${key} keeps its br id as an alias`);
    }
    const adevItem = json(show("issue-qlht3q"));
    assert.equal(adevItem.id, map()[state.id.adev]);
    assert.deepEqual(adevItem.aliases, [state.id.adev, "issue-qlht3q"]);
    assert.equal(adevItem.legacy_id, `${state.id.adev} issue-qlht3q`, "the native id comes first");
    assert.equal(adevItem.notes, "", "an adev id is an alias, never a reference");
  });

  it("the skipped URL item is the pre-existing issue, not a migrated one", () => {
    assert.equal(show(state.id.url).exit, 1, "it was never migrated, so its br id names nothing");
    assert.equal(json(show(`gh-${state.existing}`)).id, `gh-${state.existing}`);
  });

  it("defect 4: the child is a sub-issue of its parent", () => {
    assert.equal(json(show(state.id.child)).parent_id, map()[state.id.parent]);
  });

  it("defect 3: dependencies are GitHub ids of the referenced items, never the references", () => {
    const dependent = json(show(state.id.dependent));
    assert.deepEqual([...dependent.dependencies].sort(), [map()[state.id.repoN], map()[state.id.path]].sort());
    for (const ref of REFERENCES) assert.equal(dependent.dependencies.includes(ref), false);
  });

  it("defect 3: a reference lives in the body inside the untrusted-text fence", () => {
    const fenced = (text) => new RegExp(`Reference \\(copied from the source board\\):\\n<<<ADEV-PACK-[0-9a-f]+ role="untrusted-issue-body">>>\\n${text}\\n<<<END-ADEV-PACK-[0-9a-f]+>>>`);
    assert.match(json(show(map()[state.id.repoN])).notes, fenced("fde-kit#108"));
    assert.match(json(show(map()[state.id.path])).notes, fenced("docs/notes\\.md"));
  });
});
