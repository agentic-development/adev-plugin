// Beads identity (BEH-3, BEH-4, BEH-13; adapters Behavior 21).
// Mock-only: `_runBr` and the board scans are stubbed, so `br` is never required.

import { test } from "node:test";
import assert from "node:assert/strict";
import { BeadsAdapter } from "../../lib/issues/beads-adapter.mjs";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createTempDir, writeFixture } from "../helpers.mjs";

function stubbedAdapter(board, { show, createId, warn } = {}) {
  const adapter = new BeadsAdapter("/tmp/nonexistent-beads", { checkBr: false, ...(warn ? { warn } : {}) });
  adapter._runBrCalls = [];
  adapter._scan = () => board;
  adapter._scanRaw = () => board;
  adapter._runBr = (args) => {
    adapter._runBrCalls.push(args);
    if (args[0] === "create" && createId) return JSON.stringify({ id: createId });
    return args[0] === "show" && show ? JSON.stringify(show) : "{}";
  };
  return adapter;
}

const BOARD = [
  { id: "fxt-1", external_ref: "issue-qlht3q" },
  { id: "fxt-2", external_ref: "https://github.com/acme/board/issues/4" },
  { id: "fxt-3", external_ref: "fde-kit#108" },
  { id: "fxt-4", external_ref: "docs/notes.md" },
  { id: "fxt-5", external_ref: "issue-x7k2m9 see notes" },
  { id: "fxt-6", external_ref: "", agent_context: JSON.stringify({ adev: { aliases: ["epic-2jsdsx", "bad one", 4] } }) },
  { id: "bd-3n6g", external_ref: "" },
  { id: "fxt-7", external_ref: "bd-3n6g" },
];

test("a whole-value adev ID in external_ref resolves; references never do (BEH-4, BEH-13)", () => {
  const a = stubbedAdapter(BOARD);
  assert.equal(a._resolve("issue-qlht3q").id, "fxt-1");
  assert.equal(a._resolve("epic-2jsdsx").id, "fxt-6");
  for (const ref of ["https://github.com/acme/board/issues/4", "fde-kit#108", "docs/notes.md", "issue-x7k2m9", "bad one"]) {
    assert.throws(() => a._resolve(ref), { code: "NOT_FOUND" }, ref);
  }
  assert.equal(a._resolve("bd-3n6g").id, "bd-3n6g", "a bd- reference equal to a br id stays a reference (CON-1)");
  assert.equal(a._runBrCalls.filter((c) => c[0] === "update").length, 0, "a read rewrites nothing");
});

test("a br id resolves even when the record also carries an unrelated external_ref", () => {
  const a = stubbedAdapter(BOARD);
  assert.equal(a._resolve("fxt-2").id, "fxt-2");
  assert.equal(a._resolve("fxt-4").id, "fxt-4");
});

test("an alias held by two records is AMBIGUOUS_ALIAS, and an exact br id still wins over an alias", () => {
  const dup = [
    { id: "fxt-a", external_ref: "issue-dup" },
    { id: "fxt-b", external_ref: "", agent_context: JSON.stringify({ adev: { aliases: ["issue-dup"] } }) },
    { id: "issue-1", external_ref: "" },
    { id: "fxt-c", external_ref: "issue-1" },
  ];
  const a = stubbedAdapter(dup);
  assert.throws(() => a._resolve("issue-dup"), { code: "AMBIGUOUS_ALIAS" });
  assert.equal(a._resolve("issue-1").id, "issue-1");
});

test("an agent_context that is not JSON or not an object resolves as no aliases", () => {
  const a = stubbedAdapter([
    { id: "fxt-1", external_ref: "", agent_context: "{not json" },
    { id: "fxt-2", external_ref: "", agent_context: JSON.stringify({ adev: { aliases: "oops" } }) },
  ]);
  assert.equal(a._resolve("fxt-1").id, "fxt-1");
  assert.throws(() => a._resolve("oops"), { code: "NOT_FOUND" });
});

test("NOT_FOUND echoes an ANSI-bearing input escaped and truncated (identity criterion 7)", async () => {
  const a = stubbedAdapter(BOARD);
  const input = `\u001b[31m${"z".repeat(120)}`;
  await assert.rejects(
    a.close(input, "r"),
    (e) => e.code === "NOT_FOUND" && !/\u001b/.test(e.message) && e.message.includes("\\u001b[31m") && e.message.includes("…"),
  );
});

// ─── Task 6: br ids are reported; aliases and references are separate (BEH-1, BEH-5, BEH-7) ───

test("list/get/listEpics report br ids, aliases and external_ref separately (BEH-1)", async () => {
  const a = stubbedAdapter(BOARD);
  const byId = Object.fromEntries((await a.list()).map((i) => [i.id, i]));
  assert.deepEqual(byId["fxt-1"].aliases, ["issue-qlht3q"]);
  assert.equal(byId["fxt-1"].external_ref, "", "a promoted adev ID is an alias, not a reference");
  assert.equal(byId["fxt-2"].external_ref, "https://github.com/acme/board/issues/4");
  assert.deepEqual(byId["fxt-2"].aliases, []);
  assert.equal(byId["fxt-7"].external_ref, "bd-3n6g", "a bd- value that is another item's br id stays a reference");
  assert.deepEqual(byId["fxt-6"].aliases, ["epic-2jsdsx"]);
  assert.equal((await a.get("issue-qlht3q")).id, "fxt-1");
  assert.equal((await a.get("fxt-2")).external_ref, "https://github.com/acme/board/issues/4");
  assert.equal(await a.get("nope-1"), null);
});

test("br create -t epic with no external_ref is an epic; epic-roadmap.md is not (BEH-7)", async () => {
  const a = stubbedAdapter([
    { id: "fxt-e", issue_type: "epic" },
    { id: "fxt-l", issue_type: "task", external_ref: "epic-old1" },
    { id: "fxt-r", issue_type: "task", external_ref: "epic-roadmap.md" },
  ]);
  assert.deepEqual((await a.listEpics()).map((e) => e.id).sort(), ["fxt-e", "fxt-l"]);
  assert.deepEqual((await a.list()).map((i) => i.id), ["fxt-r"]);
  const epic = await a.get("fxt-e");
  assert.equal(epic.id, "fxt-e");
  assert.deepEqual(epic.aliases, []);
});

test("a dependency on a URL-referenced item is reported by its br id (adapters criterion 11)", async () => {
  const a = stubbedAdapter(
    [{ id: "fxt-a", dependency_count: 1 }, { id: "fxt-b", external_ref: "https://x/y" }],
    { show: [{ id: "fxt-a", dependencies: [{ id: "fxt-b", dependency_type: "blocks" }] }] },
  );
  assert.deepEqual((await a.get("fxt-a")).dependencies, ["fxt-b"]);
  assert.deepEqual((await a.list()).find((i) => i.id === "fxt-a").dependencies, ["fxt-b"]);
});

test("updateEpic resolves by br id or alias and refuses a non-epic; close reports the br id", async () => {
  const a = stubbedAdapter([
    { id: "fxt-e", issue_type: "epic", external_ref: "epic-old1" },
    { id: "fxt-i", issue_type: "task", external_ref: "issue-aa1" },
  ]);
  assert.equal((await a.updateEpic("epic-old1", { title: "t" })).id, "fxt-e");
  assert.equal((await a.updateEpic("fxt-e", { title: "t" })).id, "fxt-e");
  await assert.rejects(a.updateEpic("fxt-i", { title: "t" }), { code: "NOT_FOUND" });
  assert.equal((await a.close("issue-aa1", "done")).id, "fxt-i");
});

test("walkTree resolves a former ID root, then prefix-matches br ids", async () => {
  const a = stubbedAdapter([
    { id: "fxt-p", issue_type: "epic", external_ref: "epic-old1" },
    { id: "fxt-p.1" },
    { id: "fxt-p.2" },
    { id: "fxt-q.1" },
  ]);
  assert.deepEqual((await a.walkTree("epic-old1")).map((i) => i.id), ["fxt-p.1", "fxt-p.2"]);
  assert.deepEqual((await a.walkTree("fxt-p")).map((i) => i.id), ["fxt-p.1", "fxt-p.2"]);
});

// ─── Task 7.1: argv guard; aliases and references on update (identity BD-2; adapters BD-1, BD-2) ───

const argAfter = (args, flag) => args[args.indexOf(flag) + 1];
const writes = (a) => a._runBrCalls.filter((x) => x[0] !== "list" && x[0] !== "show");

test("an id that fails isIssueId never reaches br argv (identity BD-2, adapters BD-1)", async () => {
  // Held by agent-a, so release proceeds to br instead of returning its no-op.
  const a = stubbedAdapter([{ id: "--force", assignee: "agent-a" }, { id: "fxt-1", dependency_count: 0 }]);
  await assert.rejects(a.close("--force", "r"), { code: "INVALID_ISSUE_ID" });
  await assert.rejects(a.addDependency("fxt-1", "--force"), { code: "INVALID_ISSUE_ID" });
  await assert.rejects(a.update("--force", { title: "x" }), { code: "INVALID_ISSUE_ID" });
  await assert.rejects(a.claim("--force", "agent-a"), { code: "INVALID_ISSUE_ID" });
  await assert.rejects(a.release("--force", "agent-a"), { code: "INVALID_ISSUE_ID" });
  assert.equal(writes(a).length, 0, "nothing was sent to br");
});

test("INVALID_ISSUE_ID names the value escaped, never raw", async () => {
  const a = stubbedAdapter([{ id: "\u001b[31m-x" }]);
  await assert.rejects(a.close("\u001b[31m-x", "r"), (e) => e.code === "INVALID_ISSUE_ID" && !/\u001b/.test(e.message) && e.message.includes("\\u001b"));
});

test("a --parent target that fails the guard is refused before br create runs", async () => {
  const a = stubbedAdapter([{ id: "--force" }]);
  await assert.rejects(a.create({ title: "child", parent_id: "--force" }), { code: "INVALID_ISSUE_ID" });
  assert.equal(a._runBrCalls.filter((x) => x[0] === "create").length, 0);
});

test("show skips an item whose id is not an issue ID instead of failing the read", async () => {
  const a = stubbedAdapter(
    [{ id: "--force", dependency_count: 1 }, { id: "fxt-ok", dependency_count: 1 }],
    { show: [{ id: "fxt-ok", dependencies: [{ id: "fxt-x", dependency_type: "blocks" }] }] },
  );
  assert.deepEqual((await a.list()).find((i) => i.id === "fxt-ok").dependencies, ["fxt-x"]);
  const show = a._runBrCalls.find((x) => x[0] === "show");
  assert.deepEqual(show.slice(1, -1), ["fxt-ok"], "only the valid id is requested");
});

test("update writes aliases into agent_context and a reference as one --external-ref= element", async () => {
  const a = stubbedAdapter([{ id: "fxt-1" }]);
  await a.update("fxt-1", { aliases: ["issue-7", "issue-7"], external_ref: "-owner/repo#12" });
  const upd = a._runBrCalls.find((x) => x[0] === "update");
  assert.ok(upd.includes("--external-ref=-owner/repo#12"));
  assert.equal(upd.includes("--force"), false);
  assert.deepEqual(JSON.parse(argAfter(upd, "--agent-context")).adev.aliases, ["issue-7"]);
});

test("update clears a reference with an empty value and refuses a non-string one", async () => {
  const a = stubbedAdapter([{ id: "fxt-1" }]);
  await a.update("fxt-1", { external_ref: "" });
  assert.ok(a._runBrCalls.find((x) => x[0] === "update").includes("--external-ref="));
  await assert.rejects(a.update("fxt-1", { external_ref: 5 }), { code: "INVALID_EXTERNAL_REF" });
});

test("INVALID_ALIAS on update writes nothing (adapters criterion 8)", async () => {
  const a = stubbedAdapter([{ id: "fxt-1" }]);
  for (const bad of ["a b", "-x", "gh-2", "42", "a\u0007"]) {
    await assert.rejects(a.update("fxt-1", { aliases: [bad] }), { code: "INVALID_ALIAS" }, JSON.stringify(bad));
  }
  assert.equal(writes(a).length, 0);
});

test("updateEpic refuses an id that fails the guard before anything reaches br", async () => {
  const a = stubbedAdapter([{ id: "--force", issue_type: "epic" }]);
  await assert.rejects(a.updateEpic("--force", { title: "t" }), { code: "INVALID_ISSUE_ID" });
  assert.equal(writes(a).length, 0);
});

// ─── Task 7.2: br assigns the ID; a supplied id is an alias; a reference passes through (BEH-2, BEH-8) ───

test("create mints nothing and sends no --external-ref without a reference (BEH-2)", async () => {
  const a = stubbedAdapter([], { createId: "fxt-9" });
  const c = await a.create({ title: "t" });
  const argv = a._runBrCalls.find((x) => x[0] === "create");
  assert.equal(argv.some((t) => t.startsWith("--external-ref")), false);
  assert.equal(c.id, "fxt-9");
});

test("a reference travels as one --external-ref=<value> element, unchanged (BEH-2, BD-2)", async () => {
  const a = stubbedAdapter([], { createId: "fxt-9" });
  await a.create({ title: "t", external_ref: "-owner/repo#12" });
  assert.ok(a._runBrCalls.find((x) => x[0] === "create").includes("--external-ref=-owner/repo#12"));
});

test("a supplied id is the first alias and is never sent to br as an id or reference", async () => {
  const a = stubbedAdapter([], { createId: "fxt-9" });
  const c = await a.create({ title: "t", id: "issue-7", aliases: ["issue-old"] });
  const argv = a._runBrCalls.find((x) => x[0] === "create");
  assert.deepEqual(JSON.parse(argAfter(argv, "--agent-context")).adev.aliases, ["issue-7", "issue-old"]);
  assert.equal(argv.some((t) => t.startsWith("--external-ref")), false);
  assert.deepEqual(c.aliases, ["issue-7", "issue-old"]);
  assert.equal(c.id, "fxt-9");
});

test("a migration create follows up on the br id it was given, not an external_ref scan", async () => {
  const a = stubbedAdapter([], { createId: "fxt-9" });
  await a.create({ title: "t", status: "closed" });
  assert.deepEqual(a._runBrCalls.find((x) => x[0] === "close").slice(0, 2), ["close", "fxt-9"]);
});

test("createEpic passes no adev ID and records a supplied one as an alias (Behavior 13b)", async () => {
  const a = stubbedAdapter([], { createId: "fxt-e" });
  const e = await a.createEpic({ title: "t", id: "epic-108" });
  const argv = a._runBrCalls.find((x) => x[0] === "create");
  assert.equal(argv.some((t) => t === "epic-108" || t.startsWith("--external-ref")), false);
  assert.deepEqual(JSON.parse(argAfter(argv, "--agent-context")).adev.aliases, ["epic-108"]);
  assert.equal(e.id, "fxt-e");
});

test("a create whose br output carries no id fails instead of guessing", async () => {
  const a = stubbedAdapter([]);
  await assert.rejects(a.create({ title: "t" }), { code: "BEADS_CREATE_NO_ID" });
});

test("INVALID_ALIAS on create writes nothing (adapters criterion 8)", async () => {
  const a = stubbedAdapter([]);
  for (const bad of ["a b", "-x", "gh-2", "42", "a\u0007"]) {
    await assert.rejects(a.create({ title: "t", aliases: [bad] }), { code: "INVALID_ALIAS" });
  }
  assert.equal(a._runBrCalls.filter((x) => x[0] !== "list").length, 0);
});

test("createEpic refuses a non-array aliases value and sends a reference as one element", async () => {
  const a = stubbedAdapter([], { createId: "fxt-e" });
  await assert.rejects(a.createEpic({ title: "t", aliases: 5 }), { code: "INVALID_ALIAS" });
  await assert.rejects(a.createEpic({ title: "t", aliases: "epic-1" }), { code: "INVALID_ALIAS" });
  await assert.rejects(a.createEpic({ title: "t", external_ref: 5 }), { code: "INVALID_EXTERNAL_REF" });
  assert.equal(a._runBrCalls.length, 0);
  await a.createEpic({ title: "t", external_ref: "-ref" });
  assert.ok(a._runBrCalls.find((x) => x[0] === "create").includes("--external-ref=-ref"));
});

// ─── Task 8: native parents win; a conflicting agent_context parent warns once (BEH-6) ───

test("a br --parent child reports its parent; a conflicting agent_context parent warns (BEH-6)", async () => {
  const warnings = [];
  const a = stubbedAdapter([
    { id: "fxt-p", issue_type: "epic" }, { id: "fxt-q" },
    { id: "fxt-p.1", dependency_count: 1, agent_context: JSON.stringify({ adev: { parent_id: "fxt-q" } }) },
    { id: "fxt-p.2", dependency_count: 1 },
  ], { show: [
    { id: "fxt-p.1", dependencies: [{ id: "fxt-p", dependency_type: "parent-child" }] },
    { id: "fxt-p.2", dependencies: [{ id: "fxt-p", dependency_type: "parent-child" }] },
  ], warn: (m) => warnings.push(m) });
  const byId = Object.fromEntries((await a.list()).map((i) => [i.id, i]));
  assert.equal(byId["fxt-p.2"].parent_id, "fxt-p");
  assert.equal(byId["fxt-p.1"].parent_id, "fxt-p");
  assert.equal(warnings.filter((w) => w.includes("PARENT_LINK_CONFLICT")).length, 1);
  assert.ok(warnings[0].includes("fxt-p.1"));
  assert.equal(warnings[0], "warning: PARENT_LINK_CONFLICT fxt-p.1: native parent fxt-p overrides agent_context parent fxt-q");
});

test("a recorded parent that is an alias of the native parent is no conflict, and is the fallback without an edge", async () => {
  const warnings = [];
  const a = stubbedAdapter([
    { id: "fxt-p", issue_type: "epic", external_ref: "epic-old1" },
    { id: "fxt-p.1", dependency_count: 1, agent_context: JSON.stringify({ adev: { parent_id: "epic-old1" } }) },
    { id: "fxt-c", agent_context: JSON.stringify({ adev: { parent_id: "epic-old1" } }) },
  ], { show: [{ id: "fxt-p.1", dependencies: [{ id: "fxt-p", dependency_type: "parent-child" }] }], warn: (m) => warnings.push(m) });
  const byId = Object.fromEntries((await a.list()).map((i) => [i.id, i]));
  assert.equal(byId["fxt-p.1"].parent_id, "fxt-p");
  assert.equal(byId["fxt-c"].parent_id, "fxt-p", "no native edge: the recorded parent, resolved to its br id");
  assert.deepEqual(warnings, []);
});

test("PARENT_LINK_CONFLICT escapes the values it echoes", async () => {
  const warnings = [];
  const a = stubbedAdapter([
    { id: "fxt-p" },
    { id: "fxt-c", dependency_count: 1, agent_context: JSON.stringify({ adev: { parent_id: "\u001b[31mx" } }) },
  ], { show: [{ id: "fxt-c", dependencies: [{ id: "fxt-p", dependency_type: "parent-child" }] }], warn: (m) => warnings.push(m) });
  await a.list();
  assert.equal(warnings.length, 1);
  assert.ok(!/\u001b/.test(warnings[0]) && warnings[0].includes("\\u001b[31mx"));
});

test("get() warns once on a conflicting parent, and an unresolvable recorded parent never throws", async () => {
  const warnings = [];
  const a = stubbedAdapter([
    { id: "fxt-p" },
    { id: "fxt-c", dependency_count: 1, agent_context: JSON.stringify({ adev: { parent_id: "gone-1" } }) },
  ], { show: [{ id: "fxt-c", dependencies: [{ id: "fxt-p", dependency_type: "parent-child" }] }], warn: (m) => warnings.push(m) });
  assert.equal((await a.get("fxt-c")).parent_id, "fxt-p");
  assert.equal(warnings.length, 1);
  assert.ok(warnings[0].includes("agent_context parent gone-1"));
});

test("create passes --parent with the parent's br id and records the context parent", async () => {
  const a = stubbedAdapter([{ id: "fxt-p", external_ref: "epic-old1", issue_type: "epic" }], { createId: "fxt-p.1" });
  await a.create({ title: "child", parent_id: "epic-old1" });
  const argv = a._runBrCalls.find((x) => x[0] === "create");
  assert.equal(argAfter(argv, "--parent"), "fxt-p");
  assert.equal(JSON.parse(argAfter(argv, "--agent-context")).adev.parent_id, "epic-old1");
});

// ─── Task 9: legacy sidecars fold onto aliases (adapters Behavior 26, BD-5) ───

const MAP_REL = ".context-index/tasks/.beads-map.json";

/** An adapter over a temp project holding legacy sidecar files; `br` writes land on `board`. */
function sidecarAdapter(board, map, tasks, { createId } = {}, dir = createTempDir()) {
  if (map) writeFixture(dir, MAP_REL, JSON.stringify(map));
  if (tasks) writeFixture(dir, ".context-index/tasks/tasks.json", JSON.stringify(tasks));
  const a = new BeadsAdapter(dir, { checkBr: false });
  a._runBrCalls = [];
  a._scanRaw = () => board;
  a._scan = () => board;
  a._runBr = (args) => {
    a._runBrCalls.push(args);
    if (args[0] === "update") {
      const item = board.find((i) => i.id === args[1]);
      const ctx = args.indexOf("--agent-context");
      if (item && ctx !== -1) item.agent_context = args[ctx + 1];
    }
    if (args[0] === "create") {
      const ctx = args.indexOf("--agent-context");
      board.push({ id: createId, issue_type: argAfter(args, "--type"), agent_context: ctx !== -1 ? args[ctx + 1] : undefined });
      return JSON.stringify({ id: createId });
    }
    return "{}";
  };
  return { a, dir, board, mapPath: join(dir, MAP_REL) };
}
const writesOf = (a) => a._runBrCalls.filter((c) => c[0] !== "list" && c[0] !== "show");

test("a .beads-map.json entry becomes the first alias; a second run writes nothing (adapters criterion 7)", () => {
  const board = [{ id: "fxt-1", agent_context: JSON.stringify({ adev: { aliases: ["x-1"] } }) }];
  const { a, dir } = sidecarAdapter(board, { "issue-5": { beadsId: "fxt-1" } });
  a._ensureMigrated();
  const upd = a._runBrCalls.find((c) => c[0] === "update");
  assert.equal(upd.some((t) => t.startsWith("--external-ref")), false);
  assert.deepEqual(JSON.parse(argAfter(upd, "--agent-context")).adev.aliases, ["issue-5", "x-1"]);
  // The sidecar returns (a branch checked out with it): nothing is replayed twice.
  const again = sidecarAdapter(board, { "issue-5": { beadsId: "fxt-1" } }, undefined, {}, dir).a;
  again._ensureMigrated();
  assert.equal(writesOf(again).length, 0);
});

test("a legacy tasks.json epic is re-created as a native epic with its epic-N ID as first alias (adapters criterion 7)", () => {
  const board = [];
  const { a, dir } = sidecarAdapter(board, undefined, { epics: [{ id: "epic-3", title: "adev-fixture: e", status: "open" }] }, { createId: "fxt-e" });
  a._ensureMigrated();
  const create = a._runBrCalls.find((c) => c[0] === "create");
  assert.equal(argAfter(create, "--type"), "epic");
  assert.equal(create.some((t) => t.startsWith("--external-ref")), false);
  assert.deepEqual(JSON.parse(argAfter(create, "--agent-context")).adev.aliases, ["epic-3"]);
  const again = sidecarAdapter(board, undefined, { epics: [{ id: "epic-3", title: "adev-fixture: e", status: "open" }] }, {}, dir).a;
  again._ensureMigrated();
  assert.equal(writesOf(again).length, 0, "an epic that already answers to epic-3 is not created twice");
});

test("a closed legacy epic is closed by the br id create reported", () => {
  const { a } = sidecarAdapter([], undefined, { epics: [{ id: "epic-4", title: "e", status: "closed" }] }, { createId: "fxt-e" });
  a._ensureMigrated();
  assert.deepEqual(a._runBrCalls.find((c) => c[0] === "close").slice(0, 2), ["close", "fxt-e"]);
});

test("an entry already carrying its ID as external_ref (an older fold) is skipped", () => {
  const board = [{ id: "fxt-1", external_ref: "issue-5" }];
  const { a } = sidecarAdapter(board, { "issue-5": { beadsId: "fxt-1" } });
  a._ensureMigrated();
  assert.equal(writesOf(a).length, 0);
});

test("an INVALID_ALIAS entry does not stop the fold and keeps the sidecar (BD-5)", () => {
  const board = [{ id: "fxt-1" }, { id: "fxt-2" }];
  const { a, mapPath } = sidecarAdapter(board, { "bad one": { beadsId: "fxt-1" }, "issue-6": { beadsId: "fxt-2" } });
  assert.throws(() => a._ensureMigrated(), (e) => e.code === "BEADS_LEGACY_MIGRATION_FAILED" && e.message.includes("INVALID_ALIAS") && e.message.includes("bad one"));
  assert.ok(existsSync(mapPath), "the sidecar stays");
  assert.equal(a._runBrCalls.filter((c) => c[0] === "update").length, 1, "the valid entry was still replayed");
});

test("a map entry naming a missing issue is reported and keeps the sidecar", () => {
  const { a, mapPath } = sidecarAdapter([{ id: "fxt-1" }], { "issue-9": { beadsId: "fxt-gone" } });
  assert.throws(() => a._ensureMigrated(), (e) => e.code === "BEADS_LEGACY_MIGRATION_FAILED" && e.message.includes("fxt-gone"));
  assert.ok(existsSync(mapPath));
});
