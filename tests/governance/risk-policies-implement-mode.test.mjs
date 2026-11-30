import test from "node:test";
import assert from "node:assert/strict";
import { loadRigorPolicies } from "../../lib/governance/rigor-mode.mjs";

test("live risk-policies.yaml declares implement_mode for all three risk levels", () => {
  const policies = loadRigorPolicies(process.cwd());
  // This repository opts into lite for medium and low; lite is never legal for
  // high. Neither value is a guarantee: the floor pass still raises a task (a
  // high-risk spec on a task not routed auto-agent, a boundary or sensitive
  // path, human-only routing, a Critical finding), so high is not pinned to
  // full here.
  assert.equal(policies.high.implement_mode, "quick");
  assert.equal(policies.medium.implement_mode, "lite");
  assert.equal(policies.low.implement_mode, "lite");
});
