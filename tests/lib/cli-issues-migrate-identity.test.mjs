// Migration identity on json <-> beads: the target assigns its own IDs, the source ID travels as the
// first alias, the user's reference is carried unchanged, and "already migrated" is alias membership.
// Real json adapter in a temp project; the beads adapter has `br` stubbed.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { computeAlreadyMigrated, replayDependencies, runLiveMigration } from "../../lib/cli/issues-migrate.mjs";
import { BeadsAdapter } from "../../lib/issues/beads-adapter.mjs";
import { JsonAdapter } from "../../lib/issues/json-adapter.mjs";
import { cleanupTempDir, createTempDir } from "../helpers.mjs";

const dirs = [];
after(() => dirs.forEach(cleanupTempDir));

function project() {
  const dir = createTempDir();
  dirs.push(dir);
  mkdirSync(join(dir, ".context-index", "tasks"), { recursive: true });
  writeFileSync(join(dir, ".context-index", "manifest.yaml"), "project:\n  name: t\n");
  writeFileSync(join(dir, ".context-index", "tasks", "tasks.json"), JSON.stringify({ version: 2, seq: 0, epics: [], issues: [] }));
  return dir;
}

const argAfter = (args, flag) => args[args.indexOf(flag) + 1];

/** A beads adapter over an in-memory board; every `br` call is recorded and creates answer with the next id. */
function beadsTarget(board = []) {
  const a = new BeadsAdapter(project(), { checkBr: false, autoMigrate: false });
  a.calls = [];
  a._scan = () => board;
  a._scanRaw = () => board;
  let n = 0;
  a._runBr = (args) => {
    a.calls.push(args);
    if (args[0] === "create") {
      const id = `fxt-n${++n}`;
      const ctx = args.indexOf("--agent-context");
      board.push({ id, issue_type: argAfter(args, "--type"), agent_context: ctx !== -1 ? args[ctx + 1] : undefined });
      return JSON.stringify({ id });
    }
    return "{}";
  };
  return a;
}

const jsonIssue = (id, over = {}) => ({ id, title: `${id} title`, status: "open", priority: 2, type: "task", dependencies: [], ...over });
const live = (source, target, targetAdapter, sourceIssues, sourceEpics = [], done = {}) =>
  runLiveMigration({
    projectRoot: project(),
    source,
    target,
    sourceAdapter: {},
    targetAdapter,
    sourceIssues,
    sourceEpics,
    alreadyMigratedIssueIds: done.issues ?? new Set(),
    alreadyMigratedEpicIds: done.epics ?? new Set(),
    startIndex: 0,
    scopeArgs: { includeClosed: false },
  });

test("json → beads: br ids, json ID as first alias, reference in br external_ref unchanged (DEC-1)", async () => {
  const br = beadsTarget();
  await live("json", "beads", br, [jsonIssue("issue-7", { external_ref: "owner/repo#12" })]);
  const create = br.calls.find((c) => c[0] === "create");
  assert.ok(create.includes("--external-ref=owner/repo#12"));
  assert.deepEqual(JSON.parse(argAfter(create, "--agent-context")).adev.aliases, ["issue-7"]);
  assert.equal(create.some((t) => t === "issue-7"), false, "the json ID is never sent as an id or reference");
});

test("json → beads: an epic is created natively with its epic-N ID as first alias", async () => {
  const br = beadsTarget();
  await live("json", "beads", br, [], [{ id: "epic-3", title: "e", status: "open", external_ref: "docs/e.md" }]);
  const create = br.calls.find((c) => c[0] === "create");
  assert.equal(argAfter(create, "--type"), "epic");
  assert.ok(create.includes("--external-ref=docs/e.md"));
  assert.deepEqual(JSON.parse(argAfter(create, "--agent-context")).adev.aliases, ["epic-3"]);
});

test("a rerun with the state file and sidecar deleted creates nothing (migration criterion 3)", async () => {
  const br = beadsTarget([
    { id: "fxt-1", agent_context: JSON.stringify({ adev: { aliases: ["issue-7"] } }) },
    { id: "fxt-2", external_ref: "issue-8" },
  ]);
  const sourceIssues = [jsonIssue("issue-7"), jsonIssue("issue-8"), jsonIssue("issue-9")];
  const found = computeAlreadyMigrated({
    source: "json", target: "beads", sourceIssues, sourceEpics: [],
    targetIssues: await br.list(), targetEpics: await br.listEpics(),
  });
  assert.equal(found.issues, 2);
  assert.deepEqual([...found.sourceIssueIds].sort(), ["issue-7", "issue-8"]);
  await live("json", "beads", br, sourceIssues, [], { issues: found.sourceIssueIds });
  assert.equal(br.calls.filter((c) => c[0] === "create").length, 1, "only issue-9 is created");
});

test("a source ID held by two target items is AMBIGUOUS_ALIAS and nothing is guessed (WR-3)", async () => {
  const holders = ["fxt-1", "fxt-2"].map((id) => ({ id, agent_context: JSON.stringify({ adev: { aliases: ["issue-7"] } }) }));
  const br = beadsTarget(holders);
  const targetIssues = await br.list();
  assert.throws(
    () => computeAlreadyMigrated({ source: "json", target: "beads", sourceIssues: [jsonIssue("issue-7")], sourceEpics: [], targetIssues, targetEpics: [] }),
    (e) => e.code === "AMBIGUOUS_ALIAS" && e.ids.join() === "fxt-1,fxt-2",
  );
});

test("beads → json: aliases carried, reference copied, source br id first (WR-3)", async () => {
  const json = new JsonAdapter(project());
  await json.init();
  const source = [
    { id: "fxt-1", title: "one", status: "open", priority: 2, type: "task", dependencies: [], aliases: ["issue-qlht3q"], external_ref: "" },
    { id: "fxt-2", title: "two", status: "open", priority: 2, type: "task", dependencies: ["fxt-1"], aliases: [], external_ref: "docs/x.md" },
  ];
  await live("beads", "json", json, source);
  const target = await json.list();
  const one = target.find((i) => i.aliases[0] === "fxt-1");
  const two = target.find((i) => i.aliases[0] === "fxt-2");
  assert.deepEqual(one.aliases, ["fxt-1", "issue-qlht3q"]);
  assert.equal(two.external_ref, "docs/x.md");
  assert.match(one.id, /^issue-/, "the json adapter minted its own ID");
  assert.equal(one.notes ?? "", "", "no original_id marker is written");

  const replay = await replayDependencies({ projectRoot: "/unused", source: "beads", target: "json", sourceIssues: source, targetAdapter: json });
  assert.equal(replay.replayed, 1);
  assert.deepEqual((await json.get(two.id)).dependencies, [one.id]);
});

test("beads → json: a rerun with no state file skips items whose br id is a json alias (migration criterion 3)", async () => {
  const json = new JsonAdapter(project());
  await json.init();
  const source = [
    { id: "fxt-1", title: "one", status: "open", priority: 2, type: "task", dependencies: [] },
    { id: "fxt-2", title: "two", status: "open", priority: 2, type: "task", dependencies: [] },
  ];
  await live("beads", "json", json, [source[0]]);
  const found = computeAlreadyMigrated({
    source: "beads", target: "json", sourceIssues: source, sourceEpics: [],
    targetIssues: await json.list(), targetEpics: await json.listEpics(),
  });
  assert.equal(found.issues, 1);
  await live("beads", "json", json, source, [], { issues: found.sourceIssueIds });
  assert.equal((await json.list()).length, 2, "fxt-2 was added once, fxt-1 not duplicated");
});

test("beads → json: an epic carries its br id as an alias and is found again on a rerun", async () => {
  const json = new JsonAdapter(project());
  await json.init();
  const epics = [{ id: "fxt-e", title: "e", status: "open", aliases: ["epic-old1"], external_ref: "" }];
  await live("beads", "json", json, [], epics);
  const [epic] = await json.listEpics();
  assert.deepEqual(epic.aliases, ["fxt-e", "epic-old1"]);
  const found = computeAlreadyMigrated({
    source: "beads", target: "json", sourceIssues: [], sourceEpics: epics, targetIssues: [], targetEpics: await json.listEpics(),
  });
  assert.equal(found.epics, 1);
});
