import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { JsonAdapter } from "../../lib/issues/json-adapter.mjs";
import { cleanupTempDir, createTempDir } from "../helpers.mjs";

const dirs = [];
after(() => dirs.forEach(cleanupTempDir));

function project() {
  const dir = createTempDir();
  dirs.push(dir);
  mkdirSync(join(dir, ".context-index"), { recursive: true });
  writeFileSync(join(dir, ".context-index", "manifest.yaml"), "project:\n  name: t\n");
  return dir;
}

async function jsonManager() {
  const dir = project();
  const m = new JsonAdapter(dir);
  await m.init();
  return m;
}

function seededJson(board) {
  const dir = project();
  const file = join(dir, ".context-index", "tasks", "tasks.json");
  mkdirSync(join(dir, ".context-index", "tasks"), { recursive: true });
  writeFileSync(file, JSON.stringify({ version: 2, epics: [], ...board }, null, 2));
  return { m: new JsonAdapter(dir), file };
}

const issue = (over) => ({ title: "t", status: "open", priority: 2, type: "task", dependencies: [], ...over });

test("an existing json board reads with unchanged IDs and empty aliases (BEH-14)", async () => {
  const { m } = seededJson({ issues: [issue({ id: "issue-7" })] });
  const [read] = await m.list();
  assert.equal(read.id, "issue-7");
  assert.deepEqual(read.aliases, []);
  assert.equal(read.external_ref, "");
});

test("create with aliases and external_ref persists both and re-reads them (BEH-1, BEH-8)", async () => {
  const m = await jsonManager();
  const c = await m.create({ title: "t", aliases: ["fde-3n6g", "fde-3n6g"], external_ref: "owner/repo#12" });
  const r = await m.get(c.id);
  assert.deepEqual(r.aliases, ["fde-3n6g"]);
  assert.equal(r.external_ref, "owner/repo#12");
  assert.match(c.id, /^issue-/, "json still mints its own ID: it has no key of its own");
});

test("an original_id notes marker from an earlier beads migration reads as an alias (RI-3)", async () => {
  const { m } = seededJson({ issues: [issue({ id: "issue-8", notes: "body\n\noriginal_id: fde-pj4r.20" })] });
  assert.deepEqual((await m.get("issue-8")).aliases, ["fde-pj4r.20"]);
});

test("a stored legacy_id reads as an alias, and the board file is never rewritten by a read", async () => {
  const { m, file } = seededJson({ issues: [issue({ id: "issue-9", legacy_id: "src-1", aliases: ["a-1"] })] });
  const before = readFileSync(file, "utf8");
  assert.deepEqual((await m.get("issue-9")).aliases, ["a-1", "src-1"]);
  await m.list();
  await m.listEpics();
  assert.equal(readFileSync(file, "utf8"), before);
});

test("a hand-edited board stays readable: bad alias elements are dropped, a non-array is []", async () => {
  const { m } = seededJson({
    issues: [issue({ id: "issue-1", aliases: ["ok-1", "bad one", 7] }), issue({ id: "issue-2", aliases: "oops" })],
  });
  assert.deepEqual((await m.get("issue-1")).aliases, ["ok-1"]);
  assert.deepEqual((await m.get("issue-2")).aliases, []);
});

test("an alias that is the issue's own ID is not reported twice", async () => {
  const { m } = seededJson({ issues: [issue({ id: "issue-3", legacy_id: "issue-3" })] });
  assert.deepEqual((await m.get("issue-3")).aliases, []);
});

test("an invalid alias refuses the item with INVALID_ALIAS and writes nothing (BEH-8)", async () => {
  const m = await jsonManager();
  await assert.rejects(m.create({ title: "t", aliases: ["bad one"], legacy_id: "src-1" }), { code: "INVALID_ALIAS" });
  assert.deepEqual(await m.list(), []);
});

test("update accepts aliases (validated) and external_ref, and refuses a bad alias", async () => {
  const m = await jsonManager();
  const c = await m.create({ title: "t" });
  const u = await m.update(c.id, { aliases: ["fde-1", "fde-1", "fde-2"], external_ref: "https://example.com/x" });
  assert.deepEqual((await m.get(u.id)).aliases, ["fde-1", "fde-2"]);
  assert.equal((await m.get(u.id)).external_ref, "https://example.com/x");
  await assert.rejects(m.update(c.id, { aliases: ["gh-12"] }), { code: "INVALID_ALIAS" });
  await assert.rejects(m.update(c.id, { external_ref: 5 }), { code: "INVALID_EXTERNAL_REF" });
  assert.deepEqual((await m.get(c.id)).aliases, ["fde-1", "fde-2"], "a refused update changes nothing");
});

test("a non-string external_ref on create is refused", async () => {
  const m = await jsonManager();
  await assert.rejects(m.create({ title: "t", external_ref: 5 }), { code: "INVALID_EXTERNAL_REF" });
});

test("original_id marker edge cases: a ; Closed: suffix, a trailing dot, and the record's own ID", async () => {
  const { m } = seededJson({
    issues: [
      issue({ id: "issue-1", notes: "body\n\noriginal_id: fde-pj4r.20; Closed: done." }),
      issue({ id: "issue-2", notes: "original_id: fde-pj4r.21." }),
      issue({ id: "issue-3", notes: "original_id: issue-3" }),
    ],
  });
  assert.deepEqual((await m.get("issue-1")).aliases, ["fde-pj4r.20"]);
  assert.deepEqual((await m.get("issue-2")).aliases, ["fde-pj4r.21"]);
  assert.deepEqual((await m.get("issue-3")).aliases, []);
});

test("update clears external_ref with null or undefined, as create treats them", async () => {
  const m = await jsonManager();
  const c = await m.create({ title: "t", external_ref: "owner/repo#1" });
  assert.equal((await m.update(c.id, { external_ref: null })).external_ref, "");
  await m.update(c.id, { external_ref: "x" });
  assert.equal((await m.update(c.id, { external_ref: undefined })).external_ref, "");
});

// ─── Task 4: every lookup goes through the shared resolver (BEH-3, BEH-5) ───

test("every verb accepts an alias; no match: get() null, mutations NOT_FOUND (BEH-3)", async () => {
  const { m } = seededJson({ issues: [issue({ id: "issue-1", aliases: ["fde-1"] }), issue({ id: "issue-2" })] });
  assert.equal((await m.get("fde-1")).id, "issue-1");
  assert.equal((await m.update("fde-1", { title: "renamed" })).id, "issue-1");
  assert.equal((await m.claim("fde-1", "agent-a")).id, "issue-1");
  assert.equal((await m.release("fde-1", "agent-a")).id, "issue-1");
  await m.addDependency("issue-2", "fde-1");
  assert.deepEqual((await m.get("issue-2")).dependencies, ["issue-1"], "a dependency target is stored by its ID");
  assert.equal((await m.close("fde-1", "done")).id, "issue-1");
  assert.equal(await m.get("missing-9"), null);
  for (const call of [() => m.update("missing-9", {}), () => m.close("missing-9", "r"), () => m.claim("missing-9", "a"), () => m.release("missing-9", "a"), () => m.addDependency("missing-9", "issue-1")]) {
    await assert.rejects(call(), { code: "NOT_FOUND" });
  }
});

test("a link stored as an alias is reported by the target's ID; unresolved links stay as stored (BEH-5)", async () => {
  const { m } = seededJson({
    issues: [issue({ id: "issue-1", aliases: ["fde-1"] }), issue({ id: "issue-2", parent_id: "fde-1", epicId: "fde-1", dependencies: ["fde-1", "gone-1"] })],
  });
  const c = await m.get("issue-2");
  assert.equal(c.parent_id, "issue-1");
  assert.equal(c.epicId, "issue-1");
  assert.deepEqual(c.dependencies, ["issue-1", "gone-1"]);
  assert.deepEqual((await m.list()).find((i) => i.id === "issue-2").dependencies, ["issue-1", "gone-1"]);
});

test("an alias on two items is AMBIGUOUS_ALIAS from get() and from mutations, and reads leave the link as stored", async () => {
  const { m } = seededJson({
    issues: [issue({ id: "issue-1", aliases: ["fde-1"] }), issue({ id: "issue-2", aliases: ["fde-1"] }), issue({ id: "issue-3", dependencies: ["fde-1"] })],
  });
  await assert.rejects(m.get("fde-1"), { code: "AMBIGUOUS_ALIAS" });
  await assert.rejects(m.update("fde-1", {}), { code: "AMBIGUOUS_ALIAS" });
  await assert.rejects(m.close("fde-1", "r"), { code: "AMBIGUOUS_ALIAS" });
  assert.deepEqual((await m.get("issue-3")).dependencies, ["fde-1"], "an ambiguous link is left as stored, never guessed");
});

test("an exact ID beats an alias another issue holds", async () => {
  const { m } = seededJson({ issues: [issue({ id: "issue-1", aliases: ["issue-2"] }), issue({ id: "issue-2" })] });
  assert.equal((await m.get("issue-2")).id, "issue-2");
});

test("create resolves a parent given by alias to the parent's ID; an unresolvable parent is PARENT_NOT_FOUND", async () => {
  const { m } = seededJson({ issues: [issue({ id: "issue-1", aliases: ["fde-1"] })] });
  const child = await m.create({ title: "child", parent_id: "fde-1", tier_prefix: "t" });
  assert.equal(child.parent_id, "issue-1");
  assert.ok(child.id.startsWith("issue-1."), child.id);
  await assert.rejects(m.create({ title: "x", parent_id: "nope-1", tier_prefix: "t" }), { code: "PARENT_NOT_FOUND" });
});

test("updateEpic and claim resolve an epic by alias; walkTree resolves its root by alias", async () => {
  const { m } = seededJson({
    epics: [{ id: "epic-1", title: "e", status: "open", aliases: ["old-epic"], notes: "", created: "2026-01-01T00:00:00.000Z", updated: "2026-01-01T00:00:00.000Z" }],
    issues: [issue({ id: "epic-1.1" }), issue({ id: "other.1" })],
  });
  assert.equal((await m.updateEpic("old-epic", { title: "e2" })).title, "e2");
  assert.equal((await m.claim("old-epic", "agent-a")).id, "epic-1");
  assert.deepEqual((await m.walkTree("old-epic")).map((i) => i.id), ["epic-1.1"]);
  assert.deepEqual((await m.walkTree("epic-1")).map((i) => i.id), ["epic-1.1"]);
  await assert.rejects(m.updateEpic("missing", {}), { code: "NOT_FOUND" });
});

test("addDependency detects a cycle through aliases", async () => {
  const { m } = seededJson({ issues: [issue({ id: "issue-1", aliases: ["fde-1"] }), issue({ id: "issue-2", aliases: ["fde-2"], dependencies: ["fde-1"] })] });
  await assert.rejects(m.addDependency("fde-1", "fde-2"), (e) => /cycle|circular/i.test(e.message) || e.code === "CIRCULAR_DEPENDENCY");
});

test("close is blocked by an open dependency stored under a former ID", async () => {
  const { m } = seededJson({
    issues: [issue({ id: "issue-1", aliases: ["fde-1"] }), issue({ id: "issue-2", dependencies: ["fde-1"] })],
  });
  await assert.rejects(m.close("issue-2", "done"), { code: "BLOCKED_BY_DEPENDENCIES" });
  await m.close("issue-1", "done");
  assert.equal((await m.close("issue-2", "done")).status, "closed");
});

test("updateEpic reports identity fields and links like every other verb", async () => {
  const { m } = seededJson({
    epics: [{ id: "epic-1", title: "e", status: "open", notes: "", created: "2026-01-01T00:00:00.000Z", updated: "2026-01-01T00:00:00.000Z" }],
    issues: [],
  });
  const r = await m.updateEpic("epic-1", { title: "e2" });
  assert.deepEqual(r.aliases, []);
  assert.equal(r.external_ref, "");
});
