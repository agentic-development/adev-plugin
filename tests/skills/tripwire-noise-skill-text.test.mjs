// tests/skills/tripwire-noise-skill-text.test.mjs
//
// The skill text that keeps the lite tripwire's mechanical noise sources
// closed: implement lands a spec's lifecycle files before check-flags
// captures run_base, so no live text may still tell the operator to commit
// the routing sidecar by hand.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { PLUGIN_ROOT } from "../helpers.mjs";

const SIDECAR_COMMIT_RE = /commit the (routing )?sidecar|sidecar must (therefore )?be committed/i;
const PREDICATE_ROOTS = ["skills", "docs"];

function markdownUnder(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".md")) out.push(p);
    }
  };
  walk(join(PLUGIN_ROOT, root));
  return out;
}

const read = (rel) => readFileSync(join(PLUGIN_ROOT, rel), "utf8");

test("skills/implement/SKILL.md names land-artifacts before check-flags", () => {
  const body = read("skills/implement/SKILL.md");
  const land = body.indexOf("adev implement land-artifacts");
  const flags = body.indexOf("adev implement check-flags");
  assert.ok(land > 0, "the body must invoke `adev implement land-artifacts`");
  assert.ok(flags > 0, "the body must invoke `adev implement check-flags`");
  assert.ok(land < flags, "`land-artifacts` must precede `check-flags`");
});

test("no live markdown tells the operator to commit the routing sidecar by hand", () => {
  const offenders = [];
  for (const root of PREDICATE_ROOTS) {
    for (const file of markdownUnder(root)) {
      if (SIDECAR_COMMIT_RE.test(readFileSync(file, "utf8"))) offenders.push(relative(PLUGIN_ROOT, file));
    }
  }
  assert.deepEqual(offenders, []);
});

test("the sidecar-commit predicate matches each forbidden phrasing", () => {
  for (const text of [
    "commit the sidecar before using lite",
    "Commit the routing sidecar first",
    "The routing sidecar must therefore be committed at run_base",
    "the sidecar must be committed",
  ]) {
    assert.match(text, SIDECAR_COMMIT_RE, text);
  }
  assert.doesNotMatch("The routing sidecar is read at `run_base`.", SIDECAR_COMMIT_RE);
});

test("plan step 5 runs check-declared after adev partial commit and states the declaration guidance", () => {
  const step5 = read("skills/plan/references/steps/step-5-write-the-plan.md");
  const commit = step5.indexOf("adev partial commit");
  const check = step5.indexOf("adev plan check-declared");
  assert.ok(commit > 0, "step 5 must commit the plan with `adev partial commit`");
  assert.ok(check > commit, "`adev plan check-declared` must follow `adev partial commit`");
  const guidance = step5.slice(step5.indexOf("**Declare governance edits.**")).split("\n")[0];
  for (const term of ["own spec", "charter", "ADR", "another spec", "`manifest.yaml`", "`governance/`", "`**Files:**`"]) {
    assert.ok(guidance.includes(term), `the declaration guidance must name ${term}`);
  }
});
