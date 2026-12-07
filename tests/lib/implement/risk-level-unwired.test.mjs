// Source-level guards for the implement review-depth ladder: no module imports
// a removed spec-risk helper, provisional-inputs.mjs exports none of them, and
// no lib/ code emits the retired `lite-assumed` solo reason.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import * as provisionalInputs from "../../../lib/implement/provisional-inputs.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SELF = relative(REPO_ROOT, fileURLToPath(import.meta.url));
const REMOVED_HELPERS = ["riskLevelFromSpecText", "readSpecRiskLevel", "readNamedSpecRiskLevel"];
const EXCLUDED_DIRS = new Set(["node_modules", ".git"]);

function mjsFiles(rel, { exclude = [] } = {}) {
  const out = [];
  const walk = (dirRel) => {
    for (const name of readdirSync(join(REPO_ROOT, dirRel))) {
      if (EXCLUDED_DIRS.has(name)) continue;
      const childRel = join(dirRel, name);
      if (exclude.some((e) => childRel === e || childRel.startsWith(`${e}/`))) continue;
      const st = statSync(join(REPO_ROOT, childRel));
      if (st.isDirectory()) walk(childRel);
      else if (name.endsWith(".mjs")) out.push(childRel);
    }
  };
  walk(rel);
  return out;
}

test("no .mjs under lib/, cli/, scripts/ or tests/ references a removed spec-risk helper", () => {
  const files = [
    ...mjsFiles("lib"),
    ...mjsFiles("cli"),
    ...mjsFiles("scripts"),
    ...mjsFiles("tests", { exclude: ["tests/fixtures"] }),
  ].filter((f) => f !== SELF);
  assert.ok(files.length > 0);
  const hits = [];
  for (const f of files) {
    const text = readFileSync(join(REPO_ROOT, f), "utf8");
    for (const name of REMOVED_HELPERS) {
      if (new RegExp(`\\b${name}\\b`).test(text)) hits.push(`${f}: ${name}`);
    }
  }
  assert.deepEqual(hits, []);
});

test("lib/implement/provisional-inputs.mjs exports none of the removed spec-risk helpers", () => {
  for (const name of REMOVED_HELPERS) {
    assert.equal(Object.hasOwn(provisionalInputs, name), false, name);
  }
});

test("no lib/ module contains the retired \"lite-assumed\" solo reason", () => {
  const hits = mjsFiles("lib").filter((f) => readFileSync(join(REPO_ROOT, f), "utf8").includes('"lite-assumed"'));
  assert.deepEqual(hits, []);
});
