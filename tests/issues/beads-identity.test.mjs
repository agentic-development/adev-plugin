// Beads identity (BEH-3, BEH-4, BEH-13; adapters Behavior 21).
// Mock-only: `_runBr` and the board scans are stubbed, so `br` is never required.

import { test } from "node:test";
import assert from "node:assert/strict";
import { BeadsAdapter } from "../../lib/issues/beads-adapter.mjs";

function stubbedAdapter(board, { show } = {}) {
  const adapter = new BeadsAdapter("/tmp/nonexistent-beads", { checkBr: false });
  adapter._runBrCalls = [];
  adapter._scan = () => board;
  adapter._scanRaw = () => board;
  adapter._runBr = (args) => {
    adapter._runBrCalls.push(args);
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
