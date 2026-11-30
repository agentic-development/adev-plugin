import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveIssueId, isIssueId, assertAliases, normalizeAliases, readAliases, echoValue } from "../../lib/issues/identity.mjs";
import { isLegacySourceId } from "../../lib/issues/id-utils.mjs";

test("isIssueId accepts every backend's ID and rejects references (BEH-11)", () => {
  for (const v of ["fde-3n6g", "adev-plugin-j7pq.3", "issue-x7k2m9", "gh-12", "gh-owner.repo.3"]) assert.equal(isIssueId(v), true, v);
  for (const v of ["12", "fde-kit#108", "https://github.com/o/r/issues/1", "a b", "a\nb", "\u001b[31mx"]) assert.equal(isIssueId(v), false, v);
  assert.equal(isLegacySourceId("gh-12"), false);
  assert.equal(isLegacySourceId("12"), false);
});

test("resolveIssueId: ID wins, then alias, else null; shared alias is AMBIGUOUS_ALIAS (BEH-3)", () => {
  const items = [{ id: "fde-1", aliases: ["issue-a"] }, { id: "issue-a", aliases: [] }, { id: "fde-2", aliases: ["issue-z"] }, { id: "fde-3", aliases: ["issue-z"] }];
  assert.equal(resolveIssueId("issue-a", items).id, "issue-a");
  assert.equal(resolveIssueId("fde-1", items).id, "fde-1");
  assert.equal(resolveIssueId("nope", items), null);
  assert.throws(() => resolveIssueId("issue-z", items), (e) => e.code === "AMBIGUOUS_ALIAS" && e.ids.join() === "fde-2,fde-3");
});

test("assertAliases refuses the whole item and names the source ID (BEH-8)", () => {
  for (const bad of ["a b", "a\nb", "-x", "gh-3", "123", "a\u0007"]) {
    assert.throws(() => assertAliases(["ok-1", bad], "fde-9"), (e) => e.code === "INVALID_ALIAS" && e.message.includes("fde-9"));
  }
  assert.deepEqual(normalizeAliases(["a-1", "b-2", "a-1"]), ["a-1", "b-2"]);
  assert.deepEqual(readAliases("x"), []);
  assert.deepEqual(readAliases(["ok-1", "bad one", 7]), ["ok-1"]);
});

test("echoValue truncates 80 input characters and escapes control characters (BEH-3)", () => {
  const out = echoValue(`\u001b[31m${"z".repeat(150)}\n`);
  assert.ok(!/[\u0000-\u001f\u007f]/.test(out));
  assert.ok(out.startsWith("\\u001b[31m"));
  assert.ok(out.endsWith("…"));
});
