import { test, after } from "node:test";
import assert from "node:assert/strict";
import { GithubAdapter } from "../../../lib/issues/github-adapter.mjs";
import { replayExec } from "./replay-transport.mjs";
import { buildBoard, issueNotFound } from "./fixtures/board.mjs";
import { writes, TEXT_FIELD_IDS } from "./fixtures/writes.mjs";
import { createTempDir, cleanupTempDir } from "../../helpers.mjs";

const tempDirs = [];
after(() => {
  for (const dir of tempDirs) cleanupTempDir(dir);
});

const manifest = { tasks: { backend: "github", github: { project: "https://github.com/orgs/acme/projects/7", repo: "acme/board" } } };
function githubManager(fixture) {
  const dir = createTempDir();
  tempDirs.push(dir);
  const exec = replayExec(fixture);
  return { manager: new GithubAdapter(dir, manifest, { exec }), exec };
}
const task = (number, { legacy, ...extra } = {}) => ({
  number,
  issueType: "Task",
  ...(legacy !== undefined ? { fields: { legacy_id: legacy } } : {}),
  ...extra,
});
const isMutation = (c) => /^\s*mutation\b/.test(c.query);

test("a Legacy ID of `fde-3n6g issue-qlht3q` decodes as two aliases and resolves by either (BEH-12)", async () => {
  const { manager } = githubManager([...buildBoard([task(1, { legacy: "fde-3n6g issue-qlht3q" }), task(2, { legacy: "issue-old1" })]), issueNotFound(99999)]);
  const viaAlias = await manager.get("issue-qlht3q");
  assert.equal(viaAlias.id, "gh-1");
  assert.deepEqual(viaAlias.aliases, ["fde-3n6g", "issue-qlht3q"]);
  assert.equal(viaAlias.external_ref, "");
  assert.equal((await manager.get("fde-3n6g")).id, "gh-1");
  assert.equal((await manager.get("issue-old1")).id, "gh-2");
  assert.equal(await manager.get("fde-none"), null);
});

test("an alias held by two items is ambiguous, whichever position it sits in", async () => {
  const { manager } = githubManager([...buildBoard([task(1, { legacy: "fde-a issue-dup" }), task(2, { legacy: "issue-dup" })]), issueNotFound(99999)]);
  await assert.rejects(manager.get("issue-dup"), { code: "AMBIGUOUS_ALIAS" });
  assert.equal((await manager.get("fde-a")).id, "gh-1");
});

test("an element failing the alias predicate makes the whole value name no old ID and fails the read", async () => {
  for (const bad of ["fde-1  issue-2", "fde-1 gh-3", "fde-1 42", " fde-1", "fde-1 "]) {
    const { manager } = githubManager([...buildBoard([task(1, { legacy: bad }), task(2, { legacy: "issue-ok" })]), issueNotFound(99999)]);
    assert.equal(await manager.get("fde-1"), null, JSON.stringify(bad));
    assert.equal((await manager.get("issue-ok")).id, "gh-2");
    await assert.rejects(manager.list({}), { code: "GITHUB_INVALID_FIELD_VALUE" }, JSON.stringify(bad));
  }
});

test("create with an alias failing the predicate refuses with INVALID_ALIAS before any mutation (BEH-8)", async () => {
  const { manager, exec } = githubManager(writes.createLegacyFirst);
  for (const bad of ["bad one", "gh-2", "42", "-x"]) {
    await assert.rejects(manager.create({ title: "adev-fixture: t", aliases: ["fde-1", bad] }), { code: "INVALID_ALIAS" }, bad);
  }
  await assert.rejects(manager.create({ title: "adev-fixture: t", aliases: "fde-1" }), { code: "INVALID_ALIAS" });
  assert.equal(exec.calls.filter(isMutation).length, 0);
});

test("create joins aliases with single spaces into the Legacy ID slot, and a lone legacy_id is a one-element list", async () => {
  for (const [input, expected] of [
    [{ aliases: ["issue-7k3f9a", "fde-old"] }, "issue-7k3f9a fde-old"],
    [{ legacy_id: "issue-7k3f9a", aliases: ["fde-old", "issue-7k3f9a"] }, "issue-7k3f9a fde-old"],
    [{ legacy_id: "issue-7k3f9a" }, "issue-7k3f9a"],
  ]) {
    const { manager, exec } = githubManager(writes.createLegacyFirst);
    try {
      await manager.create({ title: "adev-fixture: migrated", ...input });
    } catch (err) {
      // The recorded fixture holds the single-value request only, so the two-element
      // cases end in a replay mismatch after the field write that is asserted below.
      if (err?.code !== "GITHUB_PARTIAL_CREATE" || !/No recorded GitHub response for SetFields/.test(err.message)) throw err;
    }
    const set = exec.calls.find((c) => c.operation === "SetFields");
    assert.ok(set, "a SetFields request was sent");
    assert.equal(set.variables.f0Field, TEXT_FIELD_IDS.legacy_id);
    assert.equal(set.variables.f0Value, expected);
  }
});

test("a lone invalid legacy_id is GITHUB_INVALID_FIELD_VALUE on legacy_id, never a request (aliases keep INVALID_ALIAS)", async () => {
  const { manager, exec } = githubManager(writes.createLegacyFirst);
  for (const bad of ["gh-2", "", 42, "bad one", "42"]) {
    await assert.rejects(manager.create({ title: "adev-fixture: t", legacy_id: bad }), { code: "GITHUB_INVALID_FIELD_VALUE", field: "legacy_id" }, JSON.stringify(bad));
  }
  assert.equal(exec.calls.filter(isMutation).length, 0);
});

test("update never writes Legacy ID or aliases, and list reports aliases and an empty reference", async () => {
  const { manager } = githubManager([...buildBoard([task(1, { legacy: "fde-a issue-b" })]), issueNotFound(99999)]);
  for (const key of ["legacy_id", "aliases", "external_ref"]) {
    await assert.rejects(manager.update("gh-1", { [key]: key === "aliases" ? ["fde-x"] : "fde-x" }), { code: "VALIDATION" }, key);
  }
  const [only] = await manager.list({});
  assert.deepEqual(only.aliases, ["fde-a", "issue-b"]);
  assert.equal(only.external_ref, "");
});

test("an old ID held as an element by two items is AMBIGUOUS_ALIAS from get() and mutations (BEH-3)", async () => {
  const fx = [...buildBoard([task(1, { legacy: "fde-3n6g issue-a1" }), task(2, { legacy: "issue-a1" })]), issueNotFound(99999)];
  for (const call of [(m) => m.get("issue-a1"), (m) => m.update("issue-a1", { title: "x" }), (m) => m.claim("issue-a1", "agent-a"), (m) => m.close("issue-a1", "r")]) {
    const { manager } = githubManager(fx);
    await assert.rejects(call(manager), (e) => e.code === "AMBIGUOUS_ALIAS" && e.ids.join() === "gh-1,gh-2");
  }
  const { manager } = githubManager(fx);
  assert.equal(await manager.get("issue-none"), null);
  await assert.rejects(manager.update("issue-none", {}), { code: "NOT_FOUND" });
});

test("NOT_FOUND truncates the input it echoes; a control character is refused earlier as an invalid ID", async () => {
  const { manager } = githubManager([...buildBoard([task(1)]), issueNotFound(99999)]);
  await assert.rejects(
    manager.update(`issue-${"z".repeat(120)}`, { title: "x" }),
    (e) => e.code === "NOT_FOUND" && e.message.includes("…") && !e.message.includes("z".repeat(100)),
  );
  await assert.rejects(manager.update("\u001b[31mx", { title: "x" }), { code: "GITHUB_INVALID_ID" });
});

test("a parent, dependency or epic that is not found echoes its input truncated; an ambiguous parent is AMBIGUOUS_ALIAS", async () => {
  const long = `issue-${"z".repeat(120)}`;
  const echoed = (e, code) => e.code === code && e.message.includes("…") && !e.message.includes("z".repeat(100));
  const fx = [...buildBoard([task(1, { legacy: "issue-dup" }), task(2, { legacy: "issue-dup" })]), issueNotFound(99999)];
  const { manager, exec } = githubManager(fx);
  await assert.rejects(manager.create({ title: "adev-fixture: t", parent_id: long }), (e) => echoed(e, "PARENT_NOT_FOUND"));
  await assert.rejects(manager.create({ title: "adev-fixture: t", dependencies: [long] }), (e) => echoed(e, "NOT_FOUND"));
  await assert.rejects(manager.updateEpic(long, { title: "x" }), (e) => echoed(e, "NOT_FOUND"));
  await assert.rejects(manager.create({ title: "adev-fixture: t", parent_id: "issue-dup" }), { code: "AMBIGUOUS_ALIAS" });
  assert.equal(exec.calls.filter(isMutation).length, 0);
});
