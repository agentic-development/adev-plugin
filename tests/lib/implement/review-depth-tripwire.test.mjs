// tests/lib/implement/review-depth-tripwire.test.mjs
//
// The lite final-pass tripwire: a task that resolved `lite` on the provisional
// pass is re-checked against what it actually touched. An undeclared ordinary
// path keeps it `lite` and is counted and listed; an undeclared governance
// artifact or special entry escalates it to `quick`; a sensitive or boundary
// path, exempt or not and including gitignored files written since the task
// started, also escalates it to `quick`, because a lite task always runs under
// the lite cap; any other floor leg escalates it to `full`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  isDeclaredGovernancePath,
  isTripwireExempt,
  listIgnoredWrittenSince,
  resolveImplementReviewDepth,
  snapshotWorkingTree,
} from "../../../lib/implement/review-depth.mjs";
import { createTempDir, cleanupTempDir } from "../../helpers.mjs";

const git = (dir, ...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });

const SPEC_PATH = ".context-index/specs/features/m/own.spec.md";
const OWN_LOG = ".context-index/lifecycle-state/own.jsonl";
const OTHER_LOG = ".context-index/lifecycle-state/other.jsonl";
const DECLARED = ["lib/declared.mjs"];

function write(dir, rel, content = "x\n") {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), content);
}

function repo(files = {}) {
  const dir = createTempDir();
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "t@t.com");
  git(dir, "config", "user.name", "t");
  git(dir, "config", "commit.gpgsign", "false");
  write(dir, "lib/declared.mjs", "export {};\n");
  write(dir, "lib/x.mjs", "export const x = 1;\n");
  for (const [rel, content] of Object.entries(files)) write(dir, rel, content);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  return dir;
}

function withRepo(files, fn) {
  const dir = repo(files);
  try {
    return fn(dir);
  } finally {
    cleanupTempDir(dir);
  }
}

function finalPass(dir, baseSha, overrides = {}) {
  return resolveImplementReviewDepth({
    spec: { risk_level: "medium", specPath: SPEC_PATH },
    task: { id: "7", declared_files: DECLARED },
    routingEntry: { selected_agent: "auto-agent", scores: { spec_completeness: 0.8, pattern_coverage: 0.8, blast_radius: 0.8, novelty: 0.8 } },
    tierFlag: null,
    liteFlag: true,
    policies: {},
    targetPaths: DECLARED,
    pass: "final",
    provisionalDepth: "lite",
    inProgressAt: null,
    baseSha,
    projectRoot: dir,
    ...overrides,
  });
}

// The fields the tripwire decides, with the LITE_TRIPWIRE_ESCALATED warning
// reduced to what it must name.
function outcome(r) {
  const w = r.warnings.find((x) => x.code === "LITE_TRIPWIRE_ESCALATED");
  return {
    depth: r.depth,
    source: r.source,
    escalated_from: r.escalated_from,
    floor_applied: r.floor_applied,
    floor_legs: r.floor_legs,
    floor_cap: r.floor_cap,
    tripwire: w ? { task_id: w.task_id, legs: w.legs } : null,
  };
}

const STAYS_LITE = { depth: "lite", source: "lite-grant", escalated_from: null, floor_applied: false, floor_legs: [], floor_cap: null, tripwire: null };
const escalated = (depth, legs, floor_cap = null) => ({
  depth, source: "lite-tripwire", escalated_from: "lite", floor_applied: true, floor_legs: legs, floor_cap, tripwire: { task_id: "7", legs },
});
// A sensitive-path or boundary leg under the lite cap.
const capped = (legs) => escalated("quick", legs, "quick");

// ── isTripwireExempt ────────────────────────────────────────────────────────

test("isTripwireExempt: case-sensitive exemptions", () => {
  for (const p of ["tests/x.mjs", "docs/guide.md", "lib/a.test.mjs", "src/b.spec.ts", "pkg/README.md", "x.test.py", "README.md", "go/a.spec.go", "r/a.test.rs"])
    assert.equal(isTripwireExempt(p, "100644"), true, p);
  for (const p of ["Tests/x.mjs", "DOCS/a.md", "lib/a.TEST.mjs", "lib/readme.md", "lib/a.test.md", "lib/a.mjs", "lib/.test.mjs", "lib/a.test.java", "mytests/x.mjs", "lib/tests/x.mjs"])
    assert.equal(isTripwireExempt(p, "100644"), false, p);
});

test("isTripwireExempt: context-index and *.spec.md shapes are decided by the classifier, not excluded here", () => {
  for (const p of ["docs/x.spec.md", "tests/X.SPEC.MD", ".context-index/a.test.mjs", "tests/.context-index/x.md", "docs/.CONTEXT-INDEX/README.md"])
    assert.equal(isTripwireExempt(p, "100644"), true, p);
  assert.equal(isTripwireExempt(".Context-Index/tests/a.mjs", "100644"), false);
  assert.equal(isTripwireExempt("lib/x.spec.md", "100644"), false);
});

test("isTripwireExempt: symlinks, gitlinks and control characters are never exempt", () => {
  assert.equal(isTripwireExempt("tests/link.mjs", "120000"), false);
  assert.equal(isTripwireExempt("pkg/README.md", "120000"), false);
  assert.equal(isTripwireExempt("tests/sub", "160000"), false);
  assert.equal(isTripwireExempt("tests/a\nb.mjs", "100644"), false);
  assert.equal(isTripwireExempt(`tests/${"a".repeat(600)}.mjs`, "100644"), false);
  assert.equal(isTripwireExempt("tests/run.sh", "100755"), true);
});

test("isTripwireExempt: empty, `.` and `..` segments and a leading `/` are never exempt", () => {
  for (const p of ["docs/../src/x.mjs", "tests/../lib/a.mjs", "tests/./a.mjs", "tests//a.mjs", "/tests/a.mjs", "docs/", "lib/../README.md", "tests/a.test.mjs/.."])
    assert.equal(isTripwireExempt(p, "100644"), false, p);
});

// ── undeclared ordinary paths → lite, counted and listed ────────────────────

// The undeclared advisory: the keys and the LITE_UNDECLARED_PATHS warning.
function advisory(r) {
  const w = r.warnings.find((x) => x.code === "LITE_UNDECLARED_PATHS");
  return {
    undeclared_count: r.undeclared_count,
    undeclared_paths: r.undeclared_paths,
    warning: w ? { task_id: w.task_id, count: w.count } : null,
  };
}
const NO_ADVISORY = { undeclared_count: undefined, undeclared_paths: undefined, warning: null };
const listed = (count, paths) => ({ undeclared_count: count, undeclared_paths: paths, warning: { task_id: "7", count } });

test("lite task touching an undeclared source file stays lite and lists it (tracked and untracked)", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    writeFileSync(join(dir, "lib/x.mjs"), "export const x = 2;\n");
    const r = finalPass(dir, base);
    assert.deepEqual(outcome(r), STAYS_LITE, "tracked lib/x.mjs");
    assert.deepEqual(advisory(r), listed(1, ["lib/x.mjs"]), "tracked lib/x.mjs");
  });
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "lib/y.mjs", "export const y = 1;\n");
    const r = finalPass(dir, base);
    assert.deepEqual(outcome(r), STAYS_LITE, "untracked lib/y.mjs");
    assert.deepEqual(advisory(r), listed(1, ["lib/y.mjs"]), "untracked lib/y.mjs");
    assert.equal(r.warnings.some((w) => w.code === "REVIEW_DEPTH_FLOOR_APPLIED"), false, "an advisory is not a floor");
  });
});

test("25 undeclared source files: 20 listed, byte-wise sorted, count 25", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    const paths = Array.from({ length: 25 }, (_, i) => `src/f${String(i).padStart(2, "0")}.mjs`);
    for (const p of [...paths].reverse()) write(dir, p);
    const r = finalPass(dir, base);
    assert.deepEqual(outcome(r), STAYS_LITE);
    assert.deepEqual(advisory(r), listed(25, paths.slice(0, 20)));
  });
});

test("an undeclared app/[id]/page.tsx is counted but not listed", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "app/[id]/page.tsx", "export default 1;\n");
    const r = finalPass(dir, base);
    assert.deepEqual(outcome(r), STAYS_LITE);
    assert.deepEqual(advisory(r), listed(1, []));
  });
});

test("an undeclared path in a task that also escalates carries no undeclared keys", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "lib/y.mjs");
    write(dir, ".context-index/notes.md");
    const r = finalPass(dir, base);
    assert.deepEqual(outcome(r), escalated("quick", ["governance-artifact"]));
    assert.deepEqual(advisory(r), NO_ADVISORY);
  });
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "lib/y.mjs");
    write(dir, "lib/auth/token.mjs");
    const r = finalPass(dir, base);
    assert.deepEqual(outcome(r), capped(["sensitive-path"]));
    assert.deepEqual(advisory(r), NO_ADVISORY);
  });
});

test("a declared file edited by the lite task keeps lite", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    writeFileSync(join(dir, "lib/declared.mjs"), "export const d = 1;\n");
    assert.deepEqual(outcome(finalPass(dir, base)), STAYS_LITE);
  });
});

test("undeclared tests/ or docs/ file keeps lite with no undeclared keys", () => {
  withRepo({ "docs/guide.md": "old\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "tests/new.test.mjs", "// t\n");
    writeFileSync(join(dir, "docs/guide.md"), "new\n");
    write(dir, "lib/a.test.mjs", "// t\n");
    write(dir, "pkg/README.md", "# pkg\n");
    const r = finalPass(dir, base);
    assert.deepEqual(outcome(r), STAYS_LITE);
    assert.deepEqual(advisory(r), NO_ADVISORY);
  });
});

test("undeclared docs/x.spec.md and tests/X.SPEC.MD keep lite; context-index paths and a symlink escalate on the new legs", () => {
  const cases = [
    ["docs/x.spec.md", (dir) => write(dir, "docs/x.spec.md"), STAYS_LITE],
    ["tests/X.SPEC.MD", (dir) => write(dir, "tests/X.SPEC.MD"), STAYS_LITE],
    [".context-index/notes.md", (dir) => write(dir, ".context-index/notes.md"), escalated("quick", ["governance-artifact"])],
    [".Context-Index/tests/a.mjs", (dir) => write(dir, ".Context-Index/tests/a.mjs"), escalated("quick", ["governance-artifact"])],
    ["tests/link.mjs (new symlink)", (dir) => { mkdirSync(join(dir, "tests"), { recursive: true }); symlinkSync("../lib/x.mjs", join(dir, "tests/link.mjs")); }, escalated("quick", ["special-entry"])],
  ];
  for (const [label, act, expected] of cases) {
    withRepo({}, (dir) => {
      const base = snapshotWorkingTree(dir);
      act(dir);
      assert.deepEqual(outcome(finalPass(dir, base)), expected, label);
    });
  }
});

test("deleting a tracked symlink under tests/ escalates as a special entry: a D record is judged by its source mode", () => {
  withRepo({}, (dir) => {
    mkdirSync(join(dir, "tests"), { recursive: true });
    symlinkSync("../lib/x.mjs", join(dir, "tests/link.mjs"));
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "symlink");
    const base = snapshotWorkingTree(dir);
    rmSync(join(dir, "tests/link.mjs"));
    assert.deepEqual(outcome(finalPass(dir, base)), escalated("quick", ["special-entry"]));
  });
});

// ── governance-artifact / special-entry → quick, never full ─────────────────

const NEW_LEG_CASES = [
  ["governance-artifact alone", (dir) => write(dir, ".context-index/constitution.md", "changed\n"), ["governance-artifact"]],
  ["a symlink", (dir) => symlinkSync("x.mjs", join(dir, "lib/link.mjs")), ["special-entry"]],
  ["a gitlink", (dir) => {
    const sub = join(dir, "vendor/sub");
    mkdirSync(sub, { recursive: true });
    git(sub, "init", "-q");
    git(sub, "-c", "user.email=t@t.com", "-c", "user.name=t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "s");
  }, ["special-entry"]],
  // Legs are recorded in first-seen order over git's path order.
  ["a symlink and a governance artifact together", (dir) => {
    symlinkSync("x.mjs", join(dir, "lib/link.mjs"));
    write(dir, ".context-index/notes.md");
  }, ["governance-artifact", "special-entry"]],
  ["packages/x/.context-index/specs/y.spec.md", (dir) => write(dir, "packages/x/.context-index/specs/y.spec.md"), ["governance-artifact"]],
];

test("the governance-artifact and special-entry legs give quick with no floor_cap, and never full", () => {
  for (const [label, act, legs] of NEW_LEG_CASES) {
    withRepo({}, (dir) => {
      const base = snapshotWorkingTree(dir);
      act(dir);
      const r = finalPass(dir, base);
      assert.deepEqual(outcome(r), escalated("quick", legs), label);
      assert.notEqual(r.depth, "full", label);
      assert.equal(r.warnings.some((w) => w.code === "REVIEW_DEPTH_FLOOR_APPLIED"), false, `${label}: not a floor`);
    });
  }
});

test("a risk-policies.yaml edit carries both governance-artifact and sensitive-path, quick under the cap", () => {
  withRepo({ ".context-index/governance/risk-policies.yaml": "policies: {}\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, ".context-index/governance/risk-policies.yaml", "policies:\n  medium: {}\n");
    assert.deepEqual(outcome(finalPass(dir, base)), capped(["sensitive-path", "governance-artifact"]));
  });
});

test("RI-1: a high-risk spec adds no leg on the final pass; the governance edit alone gives quick", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, ".context-index/notes.md");
    const r = finalPass(dir, base, {
      spec: { risk_level: "high", specPath: SPEC_PATH },
      routingEntry: { selected_agent: "assisted-agent" },
    });
    assert.deepEqual(outcome(r), escalated("quick", ["governance-artifact"]));
  });
});

test("a context-index path under the repo-root tests/ is a test fixture and keeps lite", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "tests/fixtures/x/.context-index/specs/a/b.spec.md");
    assert.deepEqual(outcome(finalPass(dir, base)), STAYS_LITE);
  });
});

test("the run's plan file, passed through the resolver's plan input, escalates wherever it lives", () => {
  withRepo({ "plans/run.plan.md": "# v1\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "plans/run.plan.md", "# v2\n");
    const r = finalPass(dir, base, { plan: { planPath: "plans/run.plan.md" } });
    assert.deepEqual(outcome(r), escalated("quick", ["governance-artifact"]));
  });
});

// ── sensitive-path / boundary → quick under the lite cap ────────────────────

test("sensitive path escalates to quick under the lite cap, even under docs/", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "docs/secrets/a.md");
    const r = finalPass(dir, base, { sensitivePaths: ["docs/secrets/**"] });
    assert.deepEqual(outcome(r), capped(["sensitive-path"]), "configured docs/secrets/**");
    const floor = r.warnings.find((w) => w.code === "REVIEW_DEPTH_FLOOR_APPLIED");
    assert.ok(floor, "the floor warning is still raised");
    assert.equal(floor.message, "review depth floored to quick (sensitive-path)");
  });
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "docs/my-secret.md");
    assert.deepEqual(outcome(finalPass(dir, base)), capped(["sensitive-path"]), "built-in **/*secret*");
  });
});

test("an undeclared .githooks/pre-commit escalates a lite task to quick under the lite cap", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, ".githooks/pre-commit");
    assert.deepEqual(outcome(finalPass(dir, base)), capped(["sensitive-path"]));
  });
});

test("a sensitive and an undeclared source path together escalate on the floor leg, to quick", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "lib/y.mjs");
    write(dir, "lib/auth/token.mjs");
    assert.deepEqual(outcome(finalPass(dir, base)), capped(["sensitive-path"]));
  });
});

test("the cap holds without liteFlag on the final call: the tripwire is keyed on provisionalDepth", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "lib/auth/token.mjs");
    assert.deepEqual(outcome(finalPass(dir, base, { liteFlag: false })), capped(["sensitive-path"]));
  });
});

test("a holding routing or critical-finding leg escalates a lite task to full, with no cap", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "lib/auth/token.mjs");
    const humanOnly = finalPass(dir, base, { routingEntry: { selected_agent: "human-only" } });
    assert.deepEqual(outcome(humanOnly), escalated("full", ["routing", "sensitive-path"]));
    assert.equal(
      humanOnly.warnings.find((w) => w.code === "REVIEW_DEPTH_FLOOR_APPLIED").message,
      "review depth floored to full (routing, sensitive-path)",
    );
    const critical = finalPass(dir, base, { task: { id: "7", declared_files: DECLARED, had_critical_finding: true } });
    assert.deepEqual(outcome(critical), escalated("full", ["sensitive-path", "critical-finding"]));
  });
});

test("a touched path crossing a boundary escalates to quick under the lite cap, exempt or not", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "docs/api/contract.md");
    const seen = [];
    const boundaryCheck = (paths) => {
      seen.push(...paths);
      return paths.some((p) => /^docs\/api\//.test(p));
    };
    assert.deepEqual(outcome(finalPass(dir, base, { boundaryCheck })), capped(["boundary"]));
    assert.ok(seen.includes("docs/api/contract.md"));
  });
});

// ── RI-8: own lifecycle-log exclusion runs first ────────────────────────────

test("own lifecycle-log M touch is excluded before the exemption check (RI-8)", () => {
  withRepo({ [OWN_LOG]: '{"event":"a"}\n', [OTHER_LOG]: '{"event":"a"}\n' }, (dir) => {
    const base = snapshotWorkingTree(dir);
    appendFileSync(join(dir, OWN_LOG), '{"event":"b"}\n');
    assert.deepEqual(outcome(finalPass(dir, base)), STAYS_LITE, "own log appended");

    appendFileSync(join(dir, OTHER_LOG), '{"event":"b"}\n');
    assert.deepEqual(outcome(finalPass(dir, base)), escalated("quick", ["governance-artifact"]), "another spec's log");
  });
});

test("a lite task whose only undeclared record is a valid spec_amended append to another spec's log stays lite", () => {
  withRepo({ [OTHER_LOG]: '{"event":"a"}\n' }, (dir) => {
    const base = snapshotWorkingTree(dir);
    appendFileSync(join(dir, OTHER_LOG), `${JSON.stringify({
      event: "spec_amended",
      amendment_slug: "other-rev-2-x",
      amendment_path: ".context-index/specs/features/m/other-rev-2-x.spec.md",
      target_revision: 2,
      ts: "2026-12-06T16:26:19.850Z",
    })}\n`);
    const r = finalPass(dir, base);
    assert.deepEqual(outcome(r), STAYS_LITE);
    assert.equal(r.undeclared_count, undefined, "an exempt append is not listed");
  });
});

test("a lite task whose only undeclared change is its charter's — -> implementing cell stays lite", () => {
  const charter = ".context-index/specs/features/m/charter.md";
  const table = (s) => `---\nmodule: m\n---\n# Charter\n\n| Capability | Status |\n|---|---|\n| A | ${s} |\n`;
  withRepo({ [charter]: table("—") }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, charter, table("implementing"));
    assert.deepEqual(outcome(finalPass(dir, base)), STAYS_LITE);
  });
});

// ── BD-11: gitignored files written since the task started ──────────────────

test("gitignored .env written after the task started escalates to quick (BD-11, lite cap)", () => {
  const inProgressAt = 1_800_000_000_000;
  withRepo({ ".gitignore": ".env\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, ".env", "TOKEN=1\n");
    utimesSync(join(dir, ".env"), inProgressAt / 1000 + 5, inProgressAt / 1000 + 5);
    assert.deepEqual(outcome(finalPass(dir, base, { inProgressAt })), capped(["sensitive-path"]), "ignored .env after start");
  });
  withRepo({ ".gitignore": ".env\n" }, (dir) => {
    write(dir, ".env", "TOKEN=1\n");
    utimesSync(join(dir, ".env"), inProgressAt / 1000 - 60, inProgressAt / 1000 - 60);
    const base = snapshotWorkingTree(dir);
    assert.deepEqual(outcome(finalPass(dir, base, { inProgressAt })), STAYS_LITE, "pre-existing ignored .env");
  });
});

test("an ignored sensitive file whose mtime is 1 s before inProgressAt still escalates (coarse-mtime slack)", () => {
  const inProgressAt = 1_800_000_000_000;
  withRepo({ ".gitignore": ".env\n" }, (dir) => {
    write(dir, ".env", "TOKEN=1\n");
    utimesSync(join(dir, ".env"), inProgressAt / 1000 - 1, inProgressAt / 1000 - 1);
    const base = snapshotWorkingTree(dir);
    assert.deepEqual(outcome(finalPass(dir, base, { inProgressAt })), capped(["sensitive-path"]));
  });
});

test("a null inProgressAt fails closed: every ignored sensitive file counts", () => {
  withRepo({ ".gitignore": ".env\n" }, (dir) => {
    write(dir, ".env", "TOKEN=1\n");
    utimesSync(join(dir, ".env"), 1_000_000, 1_000_000);
    const base = snapshotWorkingTree(dir);
    assert.deepEqual(outcome(finalPass(dir, base, { inProgressAt: null })), capped(["sensitive-path"]));
  });
});

test("a gitignored path crossing a boundary escalates to quick under the lite cap", () => {
  withRepo({ ".gitignore": "gen/\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "gen/api/schema.json", "{}\n");
    const boundaryCheck = (paths) => paths.some((p) => p.startsWith("gen/api/"));
    assert.deepEqual(outcome(finalPass(dir, base, { boundaryCheck, inProgressAt: null })), capped(["boundary"]));
  });
});

test("gitignored paths never enter the undeclared listing", () => {
  withRepo({ ".gitignore": "build/\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "build/out.js", "x\n");
    const r = finalPass(dir, base, { inProgressAt: null });
    assert.deepEqual(outcome(r), STAYS_LITE);
    assert.deepEqual(advisory(r), NO_ADVISORY);
  });
});

test("listIgnoredWrittenSince: cut-off is sinceMs - 2 s, inclusive; null keeps all; filter narrows", () => {
  withRepo({ ".gitignore": "*.log\nbuild/\n" }, (dir) => {
    const T = 1_800_000_000_000;
    write(dir, "a.log");
    write(dir, "b.log");
    write(dir, "build/c.js");
    utimesSync(join(dir, "a.log"), T / 1000 - 2, T / 1000 - 2);
    utimesSync(join(dir, "b.log"), T / 1000 - 3, T / 1000 - 3);
    utimesSync(join(dir, "build/c.js"), T / 1000 + 1, T / 1000 + 1);
    assert.deepEqual(listIgnoredWrittenSince(dir, T).sort(), ["a.log", "build/c.js"]);
    assert.deepEqual(listIgnoredWrittenSince(dir, null).sort(), ["a.log", "b.log", "build/c.js"]);
    assert.deepEqual(listIgnoredWrittenSince(dir, null, { filter: (p) => p.endsWith(".js") }), ["build/c.js"]);
  });
});

// ── keyed on provisionalDepth, not on re-evaluating the grant ───────────────

test("provisionalDepth lite without liteFlag still runs the tripwire and lists the path", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "lib/y.mjs");
    const r = finalPass(dir, base, { liteFlag: false });
    assert.deepEqual(outcome(r), STAYS_LITE);
    assert.deepEqual(advisory(r), listed(1, ["lib/y.mjs"]));
  });
});

test("liteFlag with provisionalDepth quick resolves quick, never lite", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    const r = finalPass(dir, base, { provisionalDepth: "quick" });
    assert.equal(r.depth, "quick");
    assert.equal(r.source, "default-quick");
    assert.equal(r.escalated_from, null);
    for (const provisionalDepth of [null, "full"]) {
      assert.equal(finalPass(dir, base, { provisionalDepth }).depth, "quick", String(provisionalDepth));
    }
  });
});

test("a non-lite final pass sees no gitignored paths and has no tripwire leg", () => {
  withRepo({ ".gitignore": ".env\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, ".env", "TOKEN=1\n");
    write(dir, "lib/y.mjs");
    const r = finalPass(dir, base, { provisionalDepth: "quick" });
    assert.equal(r.depth, "quick");
    assert.deepEqual(r.floor_legs, []);
    assert.equal("undeclared_count" in r, false);
  });
});

test("the tripwire needs a diff range: MISSING_DIFF_RANGE without baseSha", () => {
  withRepo({}, (dir) => {
    assert.throws(() => finalPass(dir, undefined), (err) => err.code === "MISSING_DIFF_RANGE");
  });
});

test("no resolution in this suite ever carries a scope-mismatch leg", () => {
  const cases = [
    (dir) => write(dir, "lib/y.mjs"),
    (dir) => write(dir, ".context-index/notes.md"),
    (dir) => symlinkSync("x.mjs", join(dir, "lib/link.mjs")),
    (dir) => write(dir, "lib/auth/token.mjs"),
    (dir) => write(dir, "docs/x.md"),
  ];
  for (const act of cases) {
    withRepo({}, (dir) => {
      const base = snapshotWorkingTree(dir);
      act(dir);
      const r = finalPass(dir, base);
      assert.equal(JSON.stringify(r).includes("scope-mismatch"), false, JSON.stringify(r));
    });
  }
});

// ── declared governance records: leg declared-governance ────────────────────

const ADR_A = ".context-index/adrs/0001-a.md";
const ADR_B = ".context-index/adrs/0002-b.md";
const OWN_CHARTER = ".context-index/specs/features/m/charter.md";
const ownSpecText = (status, extra = "", body = "# Own\n\nBody.\n") => `---\ntitle: Own\nrevision: 2\nstatus: ${status}\n${extra}---\n${body}`;
const charterTable = (s) => `---\nmodule: m\n---\n# Charter\n\n| Capability | Status |\n|---|---|\n| A | ${s} |\n`;
const declaring = (...paths) => ({ task: { id: "7", declared_files: paths }, targetPaths: paths });

test("isDeclaredGovernancePath: context-index paths outside the repo-root tests/, the plan and its sidecar", () => {
  for (const [p, plan] of [
    [".context-index/x", null],
    ["a/.Context-Index/y", null],
    ["plans/run.plan.md", "plans/run.plan.md"],
    ["plans/run.routing.json", "plans/run.plan.md"],
  ]) assert.equal(isDeclaredGovernancePath(p, plan), true, p);
  for (const [p, plan] of [
    ["tests/.context-index/x", null],
    ["lib/x.mjs", null],
    ["lib/x.mjs", "plans/run.plan.md"],
    ["plans/run.plan.md", null],
    ["docs/context-index/x.md", null],
  ]) assert.equal(isDeclaredGovernancePath(p, plan), false, p);
});

test("a declared ADR, manifest.yaml or implemented spec changed beyond bookkeeping escalates to quick with declared-governance", () => {
  const cases = [
    [ADR_A, "# ADR\n", "# ADR\n\nChanged.\n"],
    [".context-index/manifest.yaml", "a: 1\n", "a: 2\n"],
    [SPEC_PATH, ownSpecText("review-passed"), ownSpecText("review-passed", "", "# Own\n\nNew body.\n")],
  ];
  for (const [path, before, after] of cases) {
    withRepo({ [path]: before }, (dir) => {
      const base = snapshotWorkingTree(dir);
      write(dir, path, after);
      const r = finalPass(dir, base, declaring(path));
      assert.deepEqual(outcome(r), escalated("quick", ["declared-governance"]), path);
      assert.equal(r.undeclared_count, undefined, path);
    });
  }
});

test("declared bookkeeping on the implemented spec or its charter stays lite and is not counted", () => {
  withRepo({ [SPEC_PATH]: ownSpecText("review-passed") }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, SPEC_PATH, ownSpecText("implemented", "updated: 2026-12-06\n"));
    const r = finalPass(dir, base, declaring(SPEC_PATH));
    assert.deepEqual(outcome(r), STAYS_LITE);
    assert.equal(r.undeclared_count, undefined);
  });
  withRepo({ [OWN_CHARTER]: charterTable("—") }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, OWN_CHARTER, charterTable("implementing"));
    const r = finalPass(dir, base, declaring(OWN_CHARTER));
    assert.deepEqual(outcome(r), STAYS_LITE);
    assert.equal(r.undeclared_count, undefined);
  });
});

test("a declared, added research note stays lite and is neither counted nor listed", () => {
  withRepo({}, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, ".context-index/research/note.md");
    const r = finalPass(dir, base, declaring(".context-index/research/note.md"));
    assert.deepEqual(outcome(r), STAYS_LITE);
    assert.equal(r.undeclared_count, undefined);
    assert.equal(r.undeclared_paths, undefined);
    assert.equal(r.warnings.some((w) => w.code === "LITE_UNDECLARED_PATHS"), false);
  });
});

test("the run's plan file, declared and modified, escalates with declared-governance", () => {
  withRepo({ "plans/run.plan.md": "# v1\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "plans/run.plan.md", "# v2\n");
    const r = finalPass(dir, base, { ...declaring("plans/run.plan.md"), plan: { planPath: "plans/run.plan.md" } });
    assert.deepEqual(outcome(r), escalated("quick", ["declared-governance"]));
  });
});

test("a declared and an undeclared ADR both trip, in the touched records' order", () => {
  withRepo({ [ADR_A]: "# A\n", [ADR_B]: "# B\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, ADR_A, "# A2\n");
    write(dir, ADR_B, "# B2\n");
    assert.deepEqual(outcome(finalPass(dir, base, declaring(ADR_A))), escalated("quick", ["declared-governance", "governance-artifact"]));
  });
});

test("a declared sensitive path with the two ADR legs is capped at quick, sensitive-path first", () => {
  withRepo({ [ADR_A]: "# A\n", [ADR_B]: "# B\n", "lib/auth/x.mjs": "export {};\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, ADR_A, "# A2\n");
    write(dir, ADR_B, "# B2\n");
    write(dir, "lib/auth/x.mjs", "export const y = 1;\n");
    const r = finalPass(dir, base, declaring(ADR_A, "lib/auth/x.mjs"));
    assert.deepEqual(outcome(r), capped(["sensitive-path", "declared-governance", "governance-artifact"]));
  });
});

test("declared paths outside the governance territory add no leg", () => {
  const fixture = "tests/fixtures/.context-index/specs/x.spec.md";
  withRepo({ [fixture]: "# x\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, "lib/x.mjs", "export const x = 2;\n");
    write(dir, fixture, "# y\n");
    assert.deepEqual(outcome(finalPass(dir, base, declaring("lib/x.mjs", fixture))), STAYS_LITE);
  });
});

test("a task whose provisional pass resolved quick is unaffected by a declared ADR edit", () => {
  withRepo({ [ADR_A]: "# A\n" }, (dir) => {
    const base = snapshotWorkingTree(dir);
    write(dir, ADR_A, "# A2\n");
    const r = finalPass(dir, base, { ...declaring(ADR_A), provisionalDepth: "quick" });
    assert.equal(r.depth, "quick");
    assert.notEqual(r.source, "lite-tripwire");
    assert.equal(r.floor_legs.includes("declared-governance"), false);
    assert.equal(r.warnings.some((w) => w.code === "LITE_TRIPWIRE_ESCALATED"), false);
  });
});
