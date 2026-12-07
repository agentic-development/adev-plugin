import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadRiskTierConfig } from "../../lib/risk-tiers/tier-config.mjs";
import {
  loadRigorPolicies,
  parseRigorPolicies,
  RIGOR_MODES,
  RISK_LEVELS,
} from "../../lib/governance/rigor-mode.mjs";
import { PLUGIN_ROOT } from "../helpers.mjs";

const PRESET_FILES = {
  standard: join(PLUGIN_ROOT, "templates", "risk-policies-template.yaml"),
  prototype: join(PLUGIN_ROOT, "templates", "risk-tiers", "prototype", "risk-policies.yaml"),
  strict: join(PLUGIN_ROOT, "templates", "risk-tiers", "strict", "risk-policies.yaml"),
};
const MODE_FIELDS = ["review_mode", "validate_mode", "implement_mode"];

function presetPolicies(tier) {
  return loadRiskTierConfig(tier, "risk-policies", PLUGIN_ROOT).policies;
}

// The comment lines before `policies:`, each stripped of its leading `#` and
// whitespace and joined with single spaces, so a phrase the template wraps
// across a comment line break still matches.
function flatHeader(text) {
  const lines = text.split(/\r?\n/);
  const end = lines.findIndex((l) => /^policies:/.test(l));
  return lines
    .slice(0, end < 0 ? lines.length : end)
    .filter((l) => /^\s*#/.test(l))
    .map((l) => l.replace(/^\s*#\s*/, "").trim())
    .filter((l) => l !== "")
    .join(" ");
}

function implementModes(policies) {
  return Object.fromEntries(RISK_LEVELS.map((level) => [level, policies[level].implement_mode]));
}

describe("preset implement_mode values", () => {
  it("standard template: lite for medium and low, quick for high", () => {
    assert.deepEqual(implementModes(presetPolicies("standard")), {
      high: "quick",
      medium: "lite",
      low: "lite",
    });
  });

  it("standard tier resolves to templates/risk-policies-template.yaml", () => {
    const direct = parseRigorPolicies(readFileSync(PRESET_FILES.standard, "utf8"), PRESET_FILES.standard);
    assert.deepEqual(presetPolicies("standard"), direct);
  });

  it("prototype preset: lite for medium and low, quick for high", () => {
    assert.deepEqual(implementModes(presetPolicies("prototype")), {
      high: "quick",
      medium: "lite",
      low: "lite",
    });
  });

  it("strict preset unchanged: full at every level", () => {
    const policies = presetPolicies("strict");
    for (const level of RISK_LEVELS) {
      for (const field of MODE_FIELDS) {
        assert.equal(policies[level][field], "full", `${level}.${field}`);
      }
    }
  });

  it("lite appears only as implement_mode for medium and low, and never in strict", () => {
    for (const tier of Object.keys(PRESET_FILES)) {
      const policies = presetPolicies(tier);
      for (const [level, entry] of Object.entries(policies)) {
        for (const [field, value] of Object.entries(entry)) {
          if (value !== "lite") continue;
          assert.notEqual(tier, "strict", `strict: ${level}.${field}`);
          assert.equal(field, "implement_mode", `${tier}: ${level}.${field}`);
          assert.notEqual(level, "high", `${tier}: ${level}.${field}`);
        }
      }
    }
  });

  it("the standard template header states the current lite behaviour, matched across comment line breaks", () => {
    const flat = flatHeader(readFileSync(PRESET_FILES.standard, "utf8"));
    assert.doesNotMatch(flat, /set only by an operator/);
    assert.doesNotMatch(flat, /never `\*\.spec\.md`/);
    assert.doesNotMatch(flat, /`\*\.spec\.md`, `\.context-index\/` or symlinks/);
    assert.match(flat, /final review/);
  });

  it("flatHeader joins a phrase split across comment lines (positive control)", () => {
    const flat = flatHeader("# lite is never valid for high, and is set only\n# by an operator's choice (x).\npolicies:\n");
    assert.match(flat, /set only by an operator/);
  });

  it("every preset declares implement_mode explicitly at every level, so no level relies on the resolver fallback", () => {
    for (const tier of Object.keys(PRESET_FILES)) {
      const policies = presetPolicies(tier);
      assert.deepEqual(Object.keys(policies).sort(), [...RISK_LEVELS].sort(), tier);
      for (const level of RISK_LEVELS) {
        assert.ok(Object.hasOwn(policies[level], "implement_mode"), `${tier}: ${level}.implement_mode missing`);
        assert.ok(RIGOR_MODES.includes(policies[level].implement_mode), `${tier}: ${level}.implement_mode`);
      }
    }
  });

  it("every preset passes strict risk-policies validation", () => {
    for (const [tier, file] of Object.entries(PRESET_FILES)) {
      const policies = parseRigorPolicies(readFileSync(file, "utf8"), file);
      assert.deepEqual(policies, presetPolicies(tier), tier);
    }
  });

  it("this repository opts into lite for medium and low only", () => {
    const repo = loadRigorPolicies(PLUGIN_ROOT);
    assert.deepEqual(Object.keys(repo).sort(), [...RISK_LEVELS].sort());
    assert.deepEqual(implementModes(repo), { high: "quick", medium: "lite", low: "lite" });
    for (const [level, entry] of Object.entries(repo)) {
      for (const [field, value] of Object.entries(entry)) {
        if (field === "implement_mode" && level !== "high") continue;
        assert.notEqual(value, "lite", `repo ${level}.${field}`);
      }
    }
  });
});
