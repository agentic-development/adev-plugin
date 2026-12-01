/**
 * The shared IssueManager contract and identity cases against a REAL `br` workspace.
 *
 * Opt-in bucket (`npm run test:evals`): like claim-parity.test.mjs, it fails loudly when `br` is
 * missing instead of reporting green on an untested backend. Each case gets its own temp
 * workspace; `seed` drives `br` directly (create, `--agent-context`, `--parent`, `dep add`) so the
 * adapter is read against what br itself stored, never against the adapter's own writes.
 */

import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BeadsAdapter } from "../../../lib/issues/beads-adapter.mjs";
import { cleanupTempDir, createTempDir } from "../../helpers.mjs";
import { contractCases } from "../../issues/conformance/contract-cases.mjs";
import { identityCases } from "../../issues/conformance/identity-cases.mjs";

const dirs = [];
after(() => dirs.forEach(cleanupTempDir));

before(() => {
  try {
    execFileSync("br", ["--version"], { stdio: "pipe" });
  } catch {
    assert.fail("`br` is not installed, so the beads backend cannot be verified. Install it from https://github.com/Dicklesworthstone/beads_rust/releases or run the default bucket (`npm test`).");
  }
});

function beadsProject() {
  const dir = createTempDir();
  dirs.push(dir);
  mkdirSync(join(dir, ".context-index"), { recursive: true });
  writeFileSync(join(dir, ".context-index", "manifest.yaml"), "tasks:\n  backend: beads\n");
  execFileSync("git", ["init", "-q", "-b", "main", "."], { cwd: dir, stdio: "pipe" });
  execFileSync("br", ["init", "--prefix", "fxt"], { cwd: dir, stdio: "pipe" });
  return dir;
}

const br = (dir, args) => execFileSync("br", args, { cwd: dir, encoding: "utf8", stdio: "pipe" });

// Divergences of the beads adapter from the shared contract that predate the identity work: this
// is the first time the contract cases run on beads. Each is a behavior change to the adapter, so
// it belongs to its own task, not to the identity net.
const KNOWN_BEADS_DIVERGENCES = {
  "create refuses planTask with BOARD_GRANULARITY_VIOLATION": "beads create does not enforce board granularity",
  "update refuses status closed with USE_CLOSE_METHOD and leaves the issue open": "beads update passes status closed to br, which refuses it as BEADS_COMMAND_FAILED",
  "close marks the issue closed and a closed issue refuses update with ISSUE_CLOSED": "beads update does not refuse a closed issue",
  "close refuses an issue with an open blocker with BLOCKED_BY_DEPENDENCIES and succeeds once it is closed": "beads close relies on br's own blocker refusal, reported as BEADS_COMMAND_FAILED",
  "addDependency refuses a self-dependency and a cycle with CIRCULAR_DEPENDENCY": "beads addDependency relies on br's own cycle refusal, reported as BEADS_COMMAND_FAILED",
};

contractCases(() => new BeadsAdapter(beadsProject()), { skip: KNOWN_BEADS_DIVERGENCES });

function beadsHarness() {
  const dir = beadsProject();
  return {
    manager: new BeadsAdapter(dir),
    canMutate: true,
    references: true,
    seed(items) {
      const ids = {};
      // Parents first, so a child's `--parent` names an ID that exists.
      const ordered = [...items].sort((a, b) => Number(Boolean(a.parentKey)) - Number(Boolean(b.parentKey)));
      for (const item of ordered) {
        const args = ["create", `adev-fixture: ${item.key}`, "--type", "task", "--json"];
        if (item.parentKey) args.push("--parent", ids[item.parentKey]);
        if (item.external_ref) args.push(`--external-ref=${item.external_ref}`);
        if (item.aliases?.length) args.push("--agent-context", JSON.stringify({ adev: { aliases: item.aliases } }));
        const made = JSON.parse(br(dir, args));
        ids[item.key] = (Array.isArray(made) ? made[0] : made).id;
      }
      // Dependencies are native br edges, so they are reported by br ID whatever `linkByAlias` asks.
      for (const item of items) for (const key of item.dependsOnKeys ?? []) br(dir, ["dep", "add", ids[item.key], ids[key]]);
      return ids;
    },
  };
}

test("beads conformance harness seeds a real workspace", () => {
  const h = beadsHarness();
  const ids = h.seed([{ key: "p" }, { key: "c", parentKey: "p" }]);
  assert.ok(ids.c.startsWith(`${ids.p}.`), `a br child ID is the parent's ID plus a suffix: ${ids.c}`);
});

identityCases(() => beadsHarness());
