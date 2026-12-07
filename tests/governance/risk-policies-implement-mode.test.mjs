import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadRigorPolicies, parseRigorPolicies } from "../../lib/governance/rigor-mode.mjs";

test("live risk-policies.yaml declares implement_mode for all three risk levels", () => {
  const policies = loadRigorPolicies(process.cwd());
  // This repository opts into lite for medium and low. Neither value is a
  // guarantee: the floor pass still raises a task (a boundary or sensitive
  // path, human-only routing, a Critical finding), so high is not pinned to
  // full here.
  assert.equal(policies.high.implement_mode, "quick");
  assert.equal(policies.medium.implement_mode, "lite");
  assert.equal(policies.low.implement_mode, "lite");
});

const row = (review, validate, implement, depth, hitl) => ({
  require_review: true,
  require_hitl_approval: hitl,
  review_mode: review,
  validate_mode: validate,
  implement_mode: implement,
  test_depth: depth,
  additional_gates: [],
});

const standardPolicies = {
  high: row("full", "full", "quick", "thorough", true),
  medium: row("full", "full", "quick", "standard", false),
  low: row("quick", "quick", "quick", "minimal", false),
};

// documentsMediumRule: whether the file's header carries the implement_mode
// paragraph (only the standard template and the live file do).
const POLICY_FILES = {
  live: {
    segments: [".context-index", "governance", "risk-policies.yaml"],
    documentsMediumRule: true,
    expected: {
      high: standardPolicies.high,
      medium: row("full", "full", "lite", "standard", false),
      low: row("quick", "quick", "lite", "minimal", false),
    },
  },
  standard: {
    segments: ["templates", "risk-policies-template.yaml"],
    documentsMediumRule: true,
    expected: standardPolicies,
  },
  prototype: {
    segments: ["templates", "risk-tiers", "prototype", "risk-policies.yaml"],
    documentsMediumRule: false,
    expected: {
      high: row("quick", "quick", "quick", "minimal", false),
      medium: row("quick", "quick", "quick", "minimal", false),
      low: row("quick", "quick", "quick", "minimal", false),
    },
  },
  strict: {
    segments: ["templates", "risk-tiers", "strict", "risk-policies.yaml"],
    documentsMediumRule: false,
    expected: {
      high: row("full", "full", "full", "thorough", true),
      medium: row("full", "full", "full", "thorough", true),
      low: row("full", "full", "full", "thorough", true),
    },
  },
};

for (const [name, { segments, documentsMediumRule, expected }] of Object.entries(POLICY_FILES)) {
  test(`${name} risk-policies values are pinned and header drops the risk-level leg`, () => {
    const text = readFileSync(join(process.cwd(), ...segments), "utf8");
    assert.deepEqual(parseRigorPolicies(text, name), expected);
    const header = text
      .split("\n")
      .filter((line) => line.startsWith("#"))
      .join("\n");
    assert.doesNotMatch(header, /high-risk/);
    assert.doesNotMatch(header, /never valid for high/);
    assert.equal(
      /implement_mode[\s\S]*read from the `medium` row only/.test(header),
      documentsMediumRule,
    );
  });
}
