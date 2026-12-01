// Beads identity (BEH-3, BEH-4, BEH-13; adapters Behavior 21).
// Mock-only: `_runBr` and the board scans are stubbed, so `br` is never required.

import { test } from "node:test";
import assert from "node:assert/strict";
import { BeadsAdapter } from "../../lib/issues/beads-adapter.mjs";

function stubbedAdapter(board) {
  const adapter = new BeadsAdapter("/tmp/nonexistent-beads", { checkBr: false });
  adapter._runBrCalls = [];
  adapter._scan = () => board;
  adapter._scanRaw = () => board;
  adapter._runBr = (args) => {
    adapter._runBrCalls.push(args);
    return "{}";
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
