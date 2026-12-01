// Places outside the adapters that used to compare raw IDs: a link or a reference stored under a
// former ID must still reach the item it names once an item's ID and aliases are reported separately.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BeadsAdapter } from "../../lib/issues/beads-adapter.mjs";
import { JsonAdapter } from "../../lib/issues/json-adapter.mjs";
import { run as runMutate } from "../../lib/cli/issues-mutate.mjs";
import { evaluateShipCriteria } from "../../lib/milestones.mjs";
import { joinClosedIssueXref } from "../../lib/retro/session-metrics.mjs";
import { cleanupTempDir, createTempDir } from "../helpers.mjs";

const dirs = [];
after(() => dirs.forEach(cleanupTempDir));

const T0 = "2026-11-01T00:00:00.000Z";
const record = (over) => ({ title: "adev-fixture: t", status: "open", priority: 2, type: "task", dependencies: [], notes: "", created: T0, updated: T0, ...over });

function jsonProject(board) {
  const dir = createTempDir();
  dirs.push(dir);
  mkdirSync(join(dir, ".context-index", "tasks"), { recursive: true });
  writeFileSync(join(dir, ".context-index", "manifest.yaml"), "project:\n  name: t\ntasks:\n  backend: json\n");
  writeFileSync(join(dir, ".context-index", "tasks", "tasks.json"), JSON.stringify({ version: 2, seq: 0, ...board }));
  return dir;
}

const jsonBoard = () => ({
  epics: [record({ id: "epic-new", title: "adev-fixture: epic", aliases: ["epic-old"] })],
  issues: [record({ id: "issue-1", epicId: "epic-old" }), record({ id: "issue-2", epicId: "epic-new" }), record({ id: "issue-3" })],
});

test("json list({ epicId }) matches by the epic's ID or alias, whichever way the record stores it", async () => {
  const m = new JsonAdapter(jsonProject(jsonBoard()));
  for (const filter of ["epic-new", "epic-old"]) {
    assert.deepEqual((await m.list({ epicId: filter })).map((i) => i.id).sort(), ["issue-1", "issue-2"], filter);
  }
  const reported = await m.list({ epicId: "epic-old" });
  assert.ok(reported.every((i) => i.epicId === "epic-new"), "the reported epicId is the epic's ID");
  assert.deepEqual(await m.list({ epicId: "epic-none" }), []);
});

function stubbedBeads(board) {
  const a = new BeadsAdapter("/tmp/nonexistent-beads", { checkBr: false });
  a._scan = () => board;
  a._scanRaw = () => board;
  a._runBr = () => "[]";
  return a;
}

test("beads list({ epicId }) matches by the epic's br ID or alias and reports the br ID", async () => {
  const a = stubbedBeads([
    { id: "fxt-e", issue_type: "epic", agent_context: JSON.stringify({ adev: { aliases: ["epic-old"] } }) },
    { id: "fxt-1", agent_context: JSON.stringify({ adev: { epicId: "epic-old" } }) },
    { id: "fxt-2", agent_context: JSON.stringify({ adev: { epicId: "fxt-e" } }) },
    { id: "fxt-3" },
  ]);
  for (const filter of ["fxt-e", "epic-old"]) {
    assert.deepEqual((await a.list({ epicId: filter })).map((i) => i.id).sort(), ["fxt-1", "fxt-2"], filter);
  }
  assert.ok((await a.list({ epicId: "fxt-e" })).every((i) => i.epicId === "fxt-e"));
});

test("a milestone whose epic_id is a former ID still evaluates its ship criteria against the epic", async () => {
  const asked = [];
  const manager = {
    async listEpics() { return [{ id: "epic-new", aliases: ["epic-old"] }]; },
    async list(filters) { asked.push(filters.epicId); return [{ id: "issue-1", status: "closed" }]; },
  };
  const results = await evaluateShipCriteria({ name: "m1", epic_id: "epic-old", ship_criteria: [{ check: "all_issues_closed" }] }, manager, {});
  assert.deepEqual(results.map((r) => [r.check, r.passed]), [["all_issues_closed", true]]);
  assert.deepEqual(asked, ["epic-new"], "the board is asked about the epic's current ID");
  await assert.rejects(
    evaluateShipCriteria({ name: "m2", epic_id: "epic-missing", ship_criteria: [{ check: "all_issues_closed" }] }, manager, {}),
    { code: "BROKEN_EPIC" },
  );
});

test("the retro closed-issue cross-reference finds an issue a session recorded under a former ID", async () => {
  const sessions = [{ format: "session", body: "", frontmatter: { kind: "session-end", session_id: "abcdef123456", issue: "issue-7k3f9a" } }];
  const closed = { id: "fxt-9", aliases: ["issue-7k3f9a"], title: "adev-fixture: closed", closed_at: "2026-11-02T00:00:00.000Z", status: "closed" };
  const issueManager = {
    async list() { return [closed]; },
    async get(id) { return id === "fxt-9" || id === "issue-7k3f9a" ? closed : null; },
  };
  const rows = await joinClosedIssueXref(sessions, { issueManager, since: "2026-11-01", until: "2026-11-30" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "adev-fixture: closed");
  assert.equal(rows[0].annotation, null);
});

test("adev issues update accepts an epic named by a former ID", async () => {
  const dir = jsonProject(jsonBoard());
  const errors = [];
  const original = console.error;
  console.error = (...a) => errors.push(a.join(" "));
  let code;
  try {
    code = await runMutate("update", { projectRoot: dir, argv: ["epic-old", "--milestone", "m1"], manifest: { tasks: { backend: "json" } } });
  } finally {
    console.error = original;
  }
  assert.equal(code, 0, errors.join("\n"));
  const [epic] = await new JsonAdapter(dir).listEpics();
  assert.equal(epic.milestone, "m1");
});
