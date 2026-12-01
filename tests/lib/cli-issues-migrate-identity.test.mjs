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

// ─── Links are rewritten through the source-to-target map (BEH-5, BEH-8) ───

test("parent, epic and dependency links are rewritten to target IDs, including alias-named links (WR-4)", async () => {
  const br = beadsTarget();
  const source = [
    jsonIssue("issue-1", { aliases: ["old-1"] }),
    jsonIssue("issue-2", { parent_id: "old-1", epicId: "issue-1", dependencies: ["old-1"] }),
  ];
  const result = await live("json", "beads", br, source);
  const creates = br.calls.filter((c) => c[0] === "create");
  assert.equal(argAfter(creates[1], "--parent"), "fxt-n1", "the alias-named parent is written as the target ID");
  assert.equal(JSON.parse(argAfter(creates[1], "--agent-context")).adev.epicId, "fxt-n1");

  const replay = await replayDependencies({
    projectRoot: "/unused", source: "json", target: "beads", sourceIssues: source, targetAdapter: br,
    targetIdBySource: result.targetIdBySource,
  });
  assert.equal(replay.replayed, 1);
  assert.deepEqual(br.calls.find((c) => c[0] === "dep"), ["dep", "add", "fxt-n2", "fxt-n1"]);
});

test("a resumed run rebuilds the map from target aliases", async () => {
  const br = beadsTarget([{ id: "fxt-1", agent_context: JSON.stringify({ adev: { aliases: ["issue-1"] } }) }]);
  const source = [jsonIssue("issue-1"), jsonIssue("issue-2", { dependencies: ["issue-1"], parent_id: "issue-1" })];
  const found = computeAlreadyMigrated({
    source: "json", target: "beads", sourceIssues: source, sourceEpics: [],
    targetIssues: await br.list(), targetEpics: await br.listEpics(),
  });
  assert.equal(found.targetIdBySource.get("issue-1"), "fxt-1");
  const result = await live("json", "beads", br, source, [], { issues: found.sourceIssueIds });
  assert.equal(argAfter(br.calls.find((c) => c[0] === "create"), "--parent"), "fxt-1");
  await replayDependencies({
    projectRoot: "/unused", source: "json", target: "beads", sourceIssues: source, targetAdapter: br,
    targetIdBySource: new Map([...found.targetIdBySource, ...result.targetIdBySource]),
  });
  assert.deepEqual(br.calls.find((c) => c[0] === "dep"), ["dep", "add", "fxt-n1", "fxt-1"]);
});

test("an out-of-scope link is left as given and its edge is skipped with the existing warning", async () => {
  const br = beadsTarget();
  const source = [jsonIssue("issue-2", { dependencies: ["issue-gone"] })];
  const result = await live("json", "beads", br, source);
  const lines = [];
  const original = console.error;
  console.error = (m) => lines.push(String(m));
  try {
    const replay = await replayDependencies({
      projectRoot: "/unused", source: "json", target: "beads", sourceIssues: source, targetAdapter: br,
      targetIdBySource: result.targetIdBySource,
    });
    assert.equal(replay.replayed, 0);
  } finally {
    console.error = original;
  }
  assert.ok(lines.some((l) => l.includes("dependency edge (issue-2 → issue-gone) skipped")));
});

test("an issue's epicId naming an epic created in the same run is written as the epic's target ID", async () => {
  const br = beadsTarget();
  const epics = [{ id: "epic-3", title: "e", status: "open", aliases: ["epic-old"] }];
  const source = [jsonIssue("issue-1", { epicId: "epic-old" })];
  const result = await live("json", "beads", br, source, epics);
  const creates = br.calls.filter((c) => c[0] === "create");
  assert.equal(argAfter(creates[0], "--type"), "epic", "the epic is created first");
  assert.equal(JSON.parse(argAfter(creates[1], "--agent-context")).adev.epicId, "fxt-n1");
  assert.equal(result.targetIdBySource.get("epic-3"), "fxt-n1");
});

test("a run resumed at startIndex 1 writes links to the item created before it as its target ID", async () => {
  const br = beadsTarget([{ id: "fxt-1", agent_context: JSON.stringify({ adev: { aliases: ["issue-1"] } }) }]);
  const source = [jsonIssue("issue-1"), jsonIssue("issue-2", { parent_id: "issue-1" })];
  const found = computeAlreadyMigrated({
    source: "json", target: "beads", sourceIssues: source, sourceEpics: [],
    targetIssues: await br.list(), targetEpics: await br.listEpics(),
  });
  await runLiveMigration({
    projectRoot: project(), source: "json", target: "beads", sourceAdapter: {}, targetAdapter: br,
    sourceIssues: source, sourceEpics: [],
    alreadyMigratedIssueIds: found.sourceIssueIds, alreadyMigratedEpicIds: new Set(),
    alreadyMigratedTargets: found.targetIdBySource, startIndex: 1, scopeArgs: { includeClosed: false },
  });
  assert.equal(argAfter(br.calls.find((c) => c[0] === "create"), "--parent"), "fxt-1");
});
