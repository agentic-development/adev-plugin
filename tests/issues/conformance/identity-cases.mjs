/**
 * The identity contract every board backend must honor the same way: an issue's ID is the
 * backend's own, former IDs are aliases that still resolve, and a user's reference is never an
 * ID. These cases are the cross-backend net for that contract: they pass when each adapter
 * routes through the shared resolver, and fail when one grows a lookup of its own.
 *
 * A harness is `{ manager, seed(items), canMutate, references }`:
 *   - `seed(items)` puts the items on the backend and returns `{ [key]: backendId }`. An item is
 *     `{ key, aliases?, external_ref?, parentKey?, dependsOnKeys?, linkByAlias? }`; `linkByAlias`
 *     stores the parent and dependency links as the target's first alias where the backend can.
 *     A child's ID is the backend's own (a json child is `<parent id>.1`).
 *   - `canMutate` is false where write cases would need recorded mutations.
 *   - `references` is false where the backend has no field for a user reference (github).
 * Every title starts with `adev-fixture:`.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

const text = (s) => `adev-fixture: ${s}`;
const OWNER = "adev-fixture-agent-a";
const ABSENT = "issue-absent9";

export const IDENTITY_CASES = Object.freeze([
  {
    name: "get and list report id, aliases and external_ref separately",
    async run(h) {
      const ids = await h.seed([
        { key: "a", aliases: ["issue-old1"], external_ref: "docs/notes.md" },
        { key: "b" },
      ]);
      const a = await h.manager.get(ids.a);
      assert.equal(a.id, ids.a);
      assert.deepEqual(a.aliases, ["issue-old1"]);
      assert.equal(a.external_ref, h.references ? "docs/notes.md" : "", "a reference is never folded into aliases or the ID");
      const b = await h.manager.get(ids.b);
      assert.deepEqual(b.aliases, []);
      assert.equal(b.external_ref, "");
      const listed = (await h.manager.list()).find((i) => i.id === ids.a);
      assert.deepEqual(listed.aliases, ["issue-old1"]);
      assert.equal(listed.external_ref, a.external_ref);
    },
  },
  {
    name: "a pre-existing board reads unchanged with empty aliases",
    async run(h) {
      const ids = await h.seed([{ key: "a" }]);
      const read = await h.manager.get(ids.a);
      assert.equal(read.id, ids.a);
      assert.deepEqual(read.aliases, []);
      assert.equal(read.external_ref, "");
    },
  },
  {
    name: "reads accept an alias: get and walkTree act on the aliased item",
    async run(h) {
      const ids = await h.seed([
        { key: "a", aliases: ["issue-old1"] },
        { key: "p", aliases: ["epic-old2"] },
        { key: "c", parentKey: "p" },
      ]);
      assert.equal((await h.manager.get("issue-old1")).id, ids.a);
      assert.deepEqual((await h.manager.walkTree("epic-old2")).map((i) => i.id), [ids.c]);
    },
  },
  {
    name: "every mutating method accepts an alias and acts on the aliased item",
    async run(h) {
      if (!h.canMutate) return;
      const ids = await h.seed([
        { key: "a", aliases: ["issue-old1"] },
        { key: "b", aliases: ["issue-old2"] },
        { key: "d", aliases: ["issue-old3"] },
      ]);
      const m = h.manager;
      assert.equal((await m.update("issue-old1", { title: text("renamed") })).id, ids.a);
      assert.equal((await m.get(ids.a)).title, text("renamed"));
      assert.equal((await m.claim("issue-old1", OWNER)).id, ids.a);
      assert.equal((await m.get(ids.a)).owner, OWNER);
      assert.equal((await m.release("issue-old1", OWNER)).id, ids.a);
      await m.addDependency("issue-old1", "issue-old2");
      assert.deepEqual((await m.get(ids.a)).dependencies, [ids.b], "the dependency is stored and reported by target ID");
      assert.equal((await m.close("issue-old3", text("done"))).id, ids.d);
      assert.equal((await m.get(ids.d)).status, "closed");
    },
  },
  {
    name: "no match: get returns null and mutations throw NOT_FOUND",
    async run(h) {
      await h.seed([{ key: "a", aliases: ["issue-old1"] }]);
      const m = h.manager;
      assert.equal(await m.get(ABSENT), null);
      await assert.rejects(m.update(ABSENT, { title: text("x") }), { code: "NOT_FOUND" });
      await assert.rejects(m.close(ABSENT, text("x")), { code: "NOT_FOUND" });
      await assert.rejects(m.claim(ABSENT, OWNER), { code: "NOT_FOUND" });
    },
  },
  {
    name: "an alias two items hold is AMBIGUOUS_ALIAS from get and from mutations",
    async run(h) {
      const ids = await h.seed([
        { key: "a", aliases: ["issue-dup1"] },
        { key: "b", aliases: ["issue-dup1"] },
      ]);
      const m = h.manager;
      const both = (e) => e.code === "AMBIGUOUS_ALIAS" && [...e.ids].sort().join() === [ids.a, ids.b].sort().join();
      await assert.rejects(m.get("issue-dup1"), both);
      await assert.rejects(m.update("issue-dup1", { title: text("x") }), both);
      await assert.rejects(m.close("issue-dup1", text("x")), both);
      await assert.rejects(m.claim("issue-dup1", OWNER), both);
    },
  },
  {
    name: "a reference such as a URL, repo#n or path is never matched as an ID",
    async run(h) {
      if (!h.references) return;
      const refs = ["https://github.com/acme/board/issues/4", "fde-kit#108", "docs/notes.md"];
      const ids = await h.seed(refs.map((external_ref, n) => ({ key: `r${n}`, external_ref })));
      for (const ref of refs) assert.equal(await h.manager.get(ref), null, ref);
      assert.equal((await h.manager.get(ids.r0)).external_ref, refs[0]);
    },
  },
  {
    name: "links stored as aliases are reported by the target's ID",
    async run(h) {
      const ids = await h.seed([
        { key: "p", aliases: ["epic-old2"] },
        { key: "q", aliases: ["issue-old4"] },
        { key: "c", parentKey: "p", dependsOnKeys: ["q"], linkByAlias: true },
      ]);
      const c = await h.manager.get(ids.c);
      assert.equal(c.parent_id, ids.p);
      assert.deepEqual(c.dependencies, [ids.q]);
    },
  },
]);

/**
 * Register every identity case. `makeHarness(caseName)` returns a fresh harness for the case.
 *
 * @param {(caseName: string) => object | Promise<object>} makeHarness
 */
export function identityCases(makeHarness) {
  for (const { name, run } of IDENTITY_CASES) {
    test(`identity: ${name}`, async () => run(await makeHarness(name)));
  }
}
