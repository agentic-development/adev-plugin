// tests/skills/spec-figures-current.test.mjs
//
// skill-body-progressive-disclosure.spec.md states the figures that track the
// current tree as a dated measurement plus bounds. This checks the bounds against
// the tree, and fails if an exact tree-tracking figure is reintroduced.
//
// WHY BOUNDS. Exact figures had to be re-measured after every SKILL.md or companion
// edit anywhere in the repository, so an unrelated skill change forced an edit to
// this spec in the same commit. Bounds hold across ordinary edits and still fail
// when the property the spec claims (the bodies stay well under half the baseline,
// the mirrors carry the same companions, every pointer resolves) stops holding.
//
// SCOPE. Deliberately NOT covered: the 856,056 B baseline and the 16 per-skill
// "before" values, which are history and cannot drift; suite totals, which the spec
// does not state, since asserting the suite's own size from inside it is circular.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { PLUGIN_ROOT } from "../helpers.mjs";

const SPEC = join(
  PLUGIN_ROOT, ".context-index", "specs", "cross-cutting",
  "skill-body-progressive-disclosure.spec.md",
);
const spec = readFileSync(SPEC, "utf8");
const num = (s) => Number(String(s).replace(/,/g, ""));

const EXACT_FORMS = [
  /Total [\d,]+ → [\d,]+ B \(−[\d.]+%\)/,
  /[\d,]{6,} fewer bytes/,
  /[\d,]+ files each in canonical, codex and opencode/,
  /[\d,]+ occurrences naming [\d,]+ unique targets/,
];

/** Every non-SKILL.md file under a skill tree, `agents/` excluded — the parity guard's definition. */
function companions(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (e.name !== "agents") walk(join(dir, e.name));
      } else if (e.name !== "SKILL.md") out.push(join(dir, e.name));
    }
  };
  walk(root);
  return out;
}

function skillBodyTotal() {
  let total = 0;
  for (const d of readdirSync(join(PLUGIN_ROOT, "skills"))) {
    const p = join(PLUGIN_ROOT, "skills", d, "SKILL.md");
    if (existsSync(p)) total += statSync(p).size;
  }
  return total;
}

/** The bound and baseline the spec states, parsed from its prose. */
function parseBound(text) {
  const bound = /total of every `skills\/\*\/SKILL\.md` is at most ([\d,]+) B/.exec(text);
  const baseline = /Baseline ([\d,]+) B/.exec(text);
  return {
    ceiling: bound ? num(bound[1]) : null,
    baseline: baseline ? num(baseline[1]) : null,
  };
}

/** True when the total is within the ceiling. */
function totalWithinBound(total, ceiling) {
  return total <= ceiling;
}

/** The exact-form patterns the text matches; empty when it states none. */
function exactFormsIn(text) {
  return EXACT_FORMS.filter((re) => re.test(text)).map(String);
}

test("the stated bound is half the stated baseline, and the tree is within it", () => {
  const { ceiling, baseline } = parseBound(spec);
  assert.ok(ceiling, "the spec must state the bound on the total of every skills/*/SKILL.md");
  assert.equal(baseline, 856056, "the spec must state the 856,056 B baseline");
  assert.equal(ceiling, baseline / 2, "the bound must be half the baseline");
  const total = skillBodyTotal();
  assert.ok(
    totalWithinBound(total, ceiling),
    `skills/*/SKILL.md total ${total} B exceeds the spec's bound of ${ceiling} B`,
  );
});

test("the total check fails one byte over the ceiling", () => {
  const { ceiling } = parseBound(spec);
  assert.equal(totalWithinBound(ceiling, ceiling), true);
  assert.equal(totalWithinBound(ceiling + 1, ceiling), false);
});

test("canonical, codex and opencode carry the same number of companions", () => {
  const counts = {
    canonical: companions(join(PLUGIN_ROOT, "skills")).length,
    codex: companions(join(PLUGIN_ROOT, "providers", "codex", "skills")).length,
    opencode: companions(join(PLUGIN_ROOT, "providers", "opencode", "skills")).length,
  };
  assert.ok(counts.canonical > 0, "the canonical tree has no companions");
  assert.equal(counts.codex, counts.canonical, `codex has ${counts.codex}, canonical ${counts.canonical}`);
  assert.equal(counts.opencode, counts.canonical, `opencode has ${counts.opencode}, canonical ${counts.canonical}`);
});

test("every <ADEV_ROOT>/skills/... pointer under skills/ names an existing file", () => {
  const missing = [];
  let seen = 0;
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!/\.(md|ya?ml)$/.test(e.name)) continue;
      for (const hit of readFileSync(p, "utf8").matchAll(
        /<ADEV_ROOT>\/(skills\/[a-z-]+\/(?:references|scripts)\/[A-Za-z0-9._/-]+?\.(?:md|ya?ml|sh|mjs))/g,
      )) {
        seen++;
        if (!existsSync(join(PLUGIN_ROOT, hit[1]))) missing.push(`${p}: ${hit[1]}`);
      }
    }
  };
  walk(join(PLUGIN_ROOT, "skills"));
  assert.ok(seen > 0, "no pointers found; the regex no longer matches the tree");
  assert.deepEqual(missing, [], "pointers name files that do not exist");
});

test("the spec states no suite total", () => {
  assert.doesNotMatch(
    spec,
    /\b7[0-9]{3} tests\b/,
    "the spec should not restate a suite total — cite that the gates pass instead",
  );
});

test("the spec states no tree-tracking figure in an exact form", () => {
  assert.deepEqual(exactFormsIn(spec), [], "the spec states an exact tree-tracking figure");
});

test("the exact-form check fails when an exact total is reintroduced", () => {
  assert.deepEqual(
    exactFormsIn("| 1. | 0 over. Total 856,056 → 393,893 B (−54.0%) |"),
    [String(EXACT_FORMS[0])],
  );
});
