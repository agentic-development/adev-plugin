// tests/lib/implement/classify-undeclared-path.test.mjs
//
// classifyUndeclaredPath(): the content-aware classification of one touched
// record outside a `lite` task's declared set. Records come from real temp git
// repositories through snapshotWorkingTree() + computeTouchedFiles(), so the
// bookkeeping-only check reads the same git objects it reads in a run.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  classifyUndeclaredPath,
  computeTouchedFiles,
  snapshotWorkingTree,
} from "../../../lib/implement/review-depth.mjs";
import { createTempDir, cleanupTempDir } from "../../helpers.mjs";

const git = (dir, ...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });

const SPEC = ".context-index/specs/features/m/own.spec.md";
const CHARTER = ".context-index/specs/features/m/charter.md";
const OTHER_SPEC = ".context-index/specs/features/m/other.spec.md";
const OTHER_CHARTER = ".context-index/specs/features/n/charter.md";
const PLAN = ".context-index/specs/features/m/own.plan.md";

const specText = ({ status = "review-passed", extra = "", body = "# Own\n\nBody.\n" } = {}) =>
  `---\ntitle: Own\nrevision: 2\nstatus: ${status}\n${extra}---\n${body}`;

const charterText = (a = "planned", b = "specified") =>
  "---\nmodule: m\n---\n# Charter\n\n| Capability | Description | Status |\n|---|---|---|\n"
  + `| A | thing | ${a} |\n| B | other | ${b} |\n`;

const BASE_FILES = {
  [SPEC]: specText(),
  [CHARTER]: charterText(),
  [OTHER_SPEC]: specText(),
  [OTHER_CHARTER]: charterText(),
  [PLAN]: "# Plan\n",
  "lib/x.mjs": "export const x = 1;\n",
};

function write(dir, rel, content = "x\n") {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), content);
}

function withRepo(files, fn) {
  const dir = createTempDir();
  try {
    git(dir, "init", "-q");
    git(dir, "config", "user.email", "t@t.com");
    git(dir, "config", "user.name", "t");
    git(dir, "config", "commit.gpgsign", "false");
    for (const [rel, content] of Object.entries({ ...BASE_FILES, ...files })) write(dir, rel, content);
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "base");
    return fn(dir, snapshotWorkingTree(dir));
  } finally {
    cleanupTempDir(dir);
  }
}

function ctxFor(dir, base, records, overrides = {}) {
  return {
    projectRoot: dir,
    baseSha: base,
    specPath: SPEC,
    planPath: PLAN,
    declared: new Set(["lib/declared.mjs"]),
    touched: new Map(records.map((r) => [r.path, r])),
    ...overrides,
  };
}

// Applies `change` to the worktree after the snapshot, then classifies the
// touched record for `path`.
function classifyAfter(change, path, { files = {}, ctx = {} } = {}) {
  return withRepo(files, (dir, base) => {
    change(dir);
    const records = computeTouchedFiles(dir, base);
    const record = records.find((r) => r.path === path);
    assert.ok(record, `expected a touched record for ${path}`);
    return classifyUndeclaredPath(record, ctxFor(dir, base, records, ctx));
  });
}

const GA = { class: "governance-artifact", listable: true };
const EXEMPT = { class: "exempt", listable: true };
const ADVISORY = { class: "advisory", listable: true };

// ── Context-index escalation ────────────────────────────────────────────────

test("a body change to another spec and to the implemented spec escalates", () => {
  for (const path of [OTHER_SPEC, SPEC]) {
    assert.deepEqual(classifyAfter((d) => write(d, path, specText({ body: "# Own\n\nChanged.\n" })), path), GA, path);
  }
});

test("a revision change with an identical body escalates", () => {
  const changed = specText().replace("revision: 2", "revision: 3");
  assert.deepEqual(classifyAfter((d) => write(d, SPEC, changed), SPEC), GA);
});

test("a frontmatter change to a key outside the bookkeeping set escalates", () => {
  const changed = specText().replace("title: Own", "title: Renamed");
  assert.deepEqual(classifyAfter((d) => write(d, SPEC, changed), SPEC), GA);
});

test("the implemented spec's status may only go review-passed -> implemented", () => {
  const cases = [
    ["review-passed", "validated"],
    ["review-pending", "implemented"],
    ["draft", "review-passed"],
    ["implemented", "review-passed"],
  ];
  for (const [from, to] of cases) {
    const out = classifyAfter(
      (d) => write(d, SPEC, specText({ status: to })),
      SPEC,
      { files: { [SPEC]: specText({ status: from }) } },
    );
    assert.deepEqual(out, GA, `${from} -> ${to}`);
  }
});

test("another spec's status going to implemented escalates", () => {
  assert.deepEqual(classifyAfter((d) => write(d, OTHER_SPEC, specText({ status: "implemented" })), OTHER_SPEC), GA);
});

test("source-manifest or updated added to another spec escalates", () => {
  for (const extra of ["source-manifest:\n  files:\n    - lib/x.mjs\n", "updated: 2026-12-06\n"]) {
    assert.deepEqual(classifyAfter((d) => write(d, OTHER_SPEC, specText({ extra })), OTHER_SPEC), GA, extra);
  }
});

test("the implemented charter's Status cell going to validated or backward escalates", () => {
  assert.deepEqual(classifyAfter((d) => write(d, CHARTER, charterText("validated")), CHARTER), GA);
  const backward = classifyAfter(
    (d) => write(d, CHARTER, charterText("implementing")),
    CHARTER,
    { files: { [CHARTER]: charterText("implemented") } },
  );
  assert.deepEqual(backward, GA);
});

test("a forward Status change in a different module's charter escalates", () => {
  assert.deepEqual(classifyAfter((d) => write(d, OTHER_CHARTER, charterText("implementing")), OTHER_CHARTER), GA);
});

test("removing drift_detected, or setting it to anything but true, escalates", () => {
  const files = { [OTHER_SPEC]: specText({ extra: "drift_detected: true\n" }) };
  assert.deepEqual(classifyAfter((d) => write(d, OTHER_SPEC, specText()), OTHER_SPEC, { files }), GA);
  assert.deepEqual(
    classifyAfter((d) => write(d, OTHER_SPEC, specText({ extra: "drift_detected: false\n" })), OTHER_SPEC, { files }),
    GA,
  );
});

test("an added, a deleted and a type-changed spec escalate", () => {
  const added = ".context-index/specs/features/m/new.spec.md";
  assert.deepEqual(classifyAfter((d) => write(d, added, specText()), added), GA);
  assert.deepEqual(classifyAfter((d) => rmSync(join(d, OTHER_SPEC)), OTHER_SPEC), GA);

  const linked = ".context-index/specs/features/m/linked.spec.md";
  const typeChanged = withRepo({}, (dir) => {
    symlinkSync("own.spec.md", join(dir, linked));
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "symlink");
    const base = snapshotWorkingTree(dir);
    rmSync(join(dir, linked));
    write(dir, linked, specText());
    const records = computeTouchedFiles(dir, base);
    const record = records.find((r) => r.path === linked);
    assert.equal(record.status, "T");
    return classifyUndeclaredPath(record, ctxFor(dir, base, records));
  });
  assert.deepEqual(typeChanged, GA);
});

test("constitution.md, manifest.yaml and an adrs/ edit escalate", () => {
  for (const path of [".context-index/constitution.md", ".context-index/manifest.yaml", ".context-index/adrs/0001-x.md"]) {
    const out = classifyAfter((d) => write(d, path, "changed\n"), path, { files: { [path]: "base\n" } });
    assert.deepEqual(out, GA, path);
  }
});

test("the run's plan file and its routing sidecar escalate wherever the plan lives", () => {
  assert.deepEqual(classifyAfter((d) => write(d, PLAN, "# Plan v2\n"), PLAN), GA);
  const outside = "plans/run.plan.md";
  assert.deepEqual(
    classifyAfter((d) => write(d, outside, "# v2\n"), outside, { files: { [outside]: "# v1\n" }, ctx: { planPath: outside } }),
    GA,
  );
  assert.deepEqual(
    classifyAfter((d) => write(d, "plans/run.routing.json", "{}\n"), "plans/run.routing.json", { ctx: { planPath: outside } }),
    GA,
  );
});

test("the implemented spec's review, validate and blockers artifacts and the plan's routing sidecar escalate when added, modified or deleted", () => {
  const paths = [
    ".context-index/specs/features/m/own.review.md",
    ".context-index/specs/features/m/own.validate.md",
    ".context-index/specs/features/m/own.blockers.md",
    ".context-index/specs/features/m/own.routing.json",
  ];
  for (const path of paths) {
    assert.deepEqual(classifyAfter((d) => write(d, path, "a\n"), path), GA, `added ${path}`);
    const files = { [path]: "base\n" };
    assert.deepEqual(classifyAfter((d) => write(d, path, "b\n"), path, { files }), GA, `modified ${path}`);
    assert.deepEqual(classifyAfter((d) => rmSync(join(d, path)), path, { files }), GA, `deleted ${path}`);
  }
});

test("another spec's lifecycle log, and the own log added or deleted, escalate", () => {
  const other = ".context-index/lifecycle-state/other.jsonl";
  const own = ".context-index/lifecycle-state/own.jsonl";
  assert.deepEqual(classifyAfter((d) => write(d, other, "{}\n{}\n"), other, { files: { [other]: "{}\n" } }), GA);
  assert.deepEqual(classifyAfter((d) => write(d, own, "{}\n"), own), GA);
  assert.deepEqual(classifyAfter((d) => rmSync(join(d, own)), own, { files: { [own]: "{}\n" } }), GA);
});

test("a mixed-case .Context-Index path and a nested context index escalate", () => {
  // A synthetic record: on a case-insensitive filesystem the mixed-case
  // directory would alias the fixture's own `.context-index/`.
  const mixed = { path: ".Context-Index/notes.md", status: "A", mode: "100644", src_mode: "000000", dst_sha: "0".repeat(40) };
  const ctx = { projectRoot: "/nonexistent", baseSha: "0".repeat(40), specPath: SPEC, planPath: PLAN, declared: new Set(), touched: new Map() };
  assert.deepEqual(classifyUndeclaredPath(mixed, ctx), GA);
  const nested = "packages/x/.context-index/specs/y.spec.md";
  const out = classifyAfter(
    (d) => write(d, nested, specText({ body: "# Y\n\nChanged.\n" })),
    nested,
    { files: { [nested]: specText() } },
  );
  assert.deepEqual(out, GA);
});

test("with a null spec path the implemented-spec and charter cases match nothing", () => {
  const changed = specText({ status: "implemented" });
  assert.deepEqual(classifyAfter((d) => write(d, SPEC, changed), SPEC, { ctx: { specPath: null } }), GA);
  assert.deepEqual(
    classifyAfter((d) => write(d, CHARTER, charterText("implementing")), CHARTER, { ctx: { specPath: null } }),
    GA,
  );
});

// ── Bookkeeping-only edits ──────────────────────────────────────────────────

test("the implemented spec's status review-passed -> implemented plus an added source-manifest is exempt", () => {
  const changed = specText({ status: "implemented", extra: "source-manifest:\n  files:\n    - lib/x.mjs\nupdated: 2026-12-06\n" });
  assert.deepEqual(classifyAfter((d) => write(d, SPEC, changed), SPEC), EXEMPT);
});

test("an added drift_detected: true on any spec is exempt", () => {
  for (const path of [OTHER_SPEC, SPEC]) {
    assert.deepEqual(classifyAfter((d) => write(d, path, specText({ extra: "drift_detected: true\n" })), path), EXEMPT, path);
  }
});

test("a forward Status cell in the implemented spec's charter is exempt", () => {
  assert.deepEqual(classifyAfter((d) => write(d, CHARTER, charterText("implementing")), CHARTER), EXEMPT);
  assert.deepEqual(classifyAfter((d) => write(d, CHARTER, charterText("implemented", "implementing")), CHARTER), EXEMPT);
});

test("frontmatter masking fails closed on column-0 lines, duplicates, quoted keys and CRLF", () => {
  const cases = {
    "column-0 list item": specText({ extra: "- x\n" }),
    "duplicate revision": specText({ extra: "revision: 2\n" }),
    "duplicate status": specText({ status: "implemented", extra: "status: implemented\n" }),
    "quoted status key": specText().replace("status: review-passed", '"status": implemented'),
    "CRLF frontmatter": specText({ status: "implemented" }).replace(/\n/g, "\r\n"),
  };
  for (const [label, text] of Object.entries(cases)) {
    assert.deepEqual(classifyAfter((d) => write(d, SPEC, text), SPEC), GA, label);
  }
});

// ── Reads come from git objects only ────────────────────────────────────────

test("a working-tree change after the snapshot does not change the classification", () => {
  const out = withRepo({}, (dir, base) => {
    write(dir, SPEC, specText({ status: "implemented" }));
    const records = computeTouchedFiles(dir, base);
    const record = records.find((r) => r.path === SPEC);
    write(dir, SPEC, specText({ status: "implemented", body: "# Own\n\nRewritten after the snapshot.\n" }));
    return classifyUndeclaredPath(record, ctxFor(dir, base, records));
  });
  assert.deepEqual(out, EXEMPT);
});

test("an invalid base or blob sha escalates", () => {
  const out = withRepo({}, (dir, base) => {
    write(dir, SPEC, specText({ status: "implemented" }));
    const records = computeTouchedFiles(dir, base);
    const record = records.find((r) => r.path === SPEC);
    return [
      classifyUndeclaredPath({ ...record, dst_sha: "not-a-sha" }, ctxFor(dir, base, records)),
      classifyUndeclaredPath(record, ctxFor(dir, base, records, { baseSha: "HEAD" })),
      classifyUndeclaredPath(record, ctxFor(dir, base, records, { baseSha: base.toUpperCase() })),
    ];
  });
  assert.deepEqual(out, [GA, GA, GA]);
});

test("the git argv carries --end-of-options before <base>:<path>, and reads the new blob by sha", () => {
  const calls = [];
  const out = withRepo({}, (dir, base) => {
    write(dir, SPEC, specText({ status: "implemented" }));
    const records = computeTouchedFiles(dir, base);
    const record = records.find((r) => r.path === SPEC);
    const gitRunner = (root, args) => {
      calls.push(args);
      return execFileSync("git", args, { cwd: root, encoding: "utf8" });
    };
    return { result: classifyUndeclaredPath(record, ctxFor(dir, base, records, { gitRunner })), base, sha: record.dst_sha };
  });
  assert.deepEqual(out.result, EXEMPT);
  assert.deepEqual(calls, [
    ["show", "--end-of-options", `${out.base}:${SPEC}`],
    ["cat-file", "blob", out.sha],
  ]);
});

// ── Research and hygiene advisory ───────────────────────────────────────────

test("research and hygiene records are advisory and listed, deletions included", () => {
  const research = ".context-index/research/x.md";
  const blocker = ".context-index/hygiene/blockers/x.md";
  const recovery = ".context-index/hygiene/recoveries/r.md";
  assert.deepEqual(classifyAfter((d) => write(d, research, "r\n"), research), ADVISORY);
  assert.deepEqual(classifyAfter((d) => write(d, blocker, "b\n"), blocker), ADVISORY);
  assert.deepEqual(classifyAfter((d) => write(d, recovery, "r\n"), recovery), ADVISORY);
  assert.deepEqual(classifyAfter((d) => rmSync(join(d, blocker)), blocker, { files: { [blocker]: "b\n" } }), ADVISORY);
});

test("other hygiene paths are not advisory", () => {
  const report = ".context-index/hygiene/report.md";
  assert.deepEqual(classifyAfter((d) => write(d, report, "r\n"), report), GA);
});

// ── Fail-closed reads and malformed paths ───────────────────────────────────

test("an unterminated frontmatter in the new blob escalates", () => {
  assert.deepEqual(classifyAfter((d) => write(d, SPEC, "---\nstatus: implemented\n# Own\n"), SPEC), GA);
});

test("a spec missing at the base but recorded as M escalates", () => {
  const added = ".context-index/specs/features/m/late.spec.md";
  const out = withRepo({}, (dir, base) => {
    write(dir, added, specText({ status: "implemented" }));
    const records = computeTouchedFiles(dir, base);
    const record = records.find((r) => r.path === added);
    return classifyUndeclaredPath({ ...record, status: "M" }, ctxFor(dir, base, records, { specPath: added }));
  });
  assert.deepEqual(out, GA);
});

test("a charter Status change in a table with no Status header escalates", () => {
  const noHeader = (v) => `---\nmodule: m\n---\n# Charter\n\n| Capability | State |\n|---|---|\n| A | ${v} |\n`;
  const out = classifyAfter((d) => write(d, CHARTER, noHeader("implementing")), CHARTER, { files: { [CHARTER]: noHeader("planned") } });
  assert.deepEqual(out, GA);
});

test("malformed paths escalate and are never listable", () => {
  const record = (path) => ({ path, status: "A", mode: "100644", src_mode: "000000", dst_sha: "0".repeat(40) });
  const ctx = { projectRoot: "/nonexistent", baseSha: "0".repeat(40), specPath: SPEC, planPath: PLAN, declared: new Set(), touched: new Map() };
  for (const path of ["lib/../x.mjs", "lib/a\nb.mjs", `lib/${"a".repeat(596)}`, "/etc/passwd", "lib//x.mjs", "lib/\u0085.mjs"]) {
    assert.deepEqual(classifyUndeclaredPath(record(path), ctx), { class: "governance-artifact", listable: false }, JSON.stringify(path));
  }
});

// ── Special entries and ordinary paths ──────────────────────────────────────

test("a symlink, a deleted symlink and a gitlink are special entries", () => {
  const link = "lib/link.mjs";
  assert.equal(classifyAfter((d) => symlinkSync("x.mjs", join(d, link)), link).class, "special-entry");
  const ctx = { projectRoot: "/nonexistent", baseSha: "0".repeat(40), specPath: SPEC, planPath: PLAN, declared: new Set(), touched: new Map() };
  const deleted = { path: "tests/old-link", status: "D", mode: "000000", src_mode: "120000", dst_sha: "0".repeat(40) };
  assert.equal(classifyUndeclaredPath(deleted, ctx).class, "special-entry");
  const gitlink = { path: "vendor/sub", status: "A", mode: "160000", src_mode: "000000", dst_sha: "1".repeat(40) };
  assert.equal(classifyUndeclaredPath(gitlink, ctx).class, "special-entry");
});

test("an undeclared ordinary path is advisory; unlistable characters keep it advisory but unlisted", () => {
  assert.deepEqual(classifyAfter((d) => write(d, "lib/y.mjs", "y\n"), "lib/y.mjs"), ADVISORY);
  assert.deepEqual(
    classifyAfter((d) => write(d, "app/[id]/page.tsx", "p\n"), "app/[id]/page.tsx"),
    { class: "advisory", listable: false },
  );
  for (const path of ["lib/a|b.mjs", "lib/a`b.mjs", "lib/<a>.mjs", "lib/a, b.mjs"]) {
    assert.deepEqual(classifyAfter((d) => write(d, path, "p\n"), path), { class: "advisory", listable: false }, path);
  }
});

test("ordinary exempt paths under tests/ and docs/ are exempt", () => {
  for (const path of ["tests/new.test.mjs", "docs/new.md", "lib/README.md"]) {
    assert.deepEqual(classifyAfter((d) => write(d, path, "t\n"), path), EXEMPT, path);
  }
});

// ── Scrutiny-only lifecycle-log appends ─────────────────────────────────────

const LOG = ".context-index/lifecycle-state/other.jsonl";
const LOG_BASE = '{"event":"lifecycle_step","step":"specify","status":"started","ts":"2026-12-01T00:00:00.000Z"}\n';
const TS = "2026-12-06T16:26:19.850Z";
const amended = (over = {}) => ({
  event: "spec_amended",
  amendment_slug: "other-rev-2-x",
  amendment_path: ".context-index/specs/features/m/other-rev-2-x.spec.md",
  target_revision: 2,
  ts: TS,
  ...over,
});
const drift = (over = {}) => ({ event: "code_drift_detected", drift_source: "lib/x.mjs", drift_at: TS, ts: TS, ...over });
const line = (obj) => `${JSON.stringify(obj)}\n`;

const appendTo = (path, text, base = LOG_BASE) =>
  classifyAfter((d) => write(d, path, base + text), path, { files: { [path]: base } });

test("an append of valid spec_amended or code_drift_detected lines to another spec's log is exempt", () => {
  assert.deepEqual(appendTo(LOG, line(amended())), EXEMPT, "spec_amended");
  assert.deepEqual(appendTo(LOG, line(drift())), EXEMPT, "code_drift_detected");
  assert.deepEqual(
    appendTo(LOG, line(drift({ diagnostic_warnings: ["adev/frontmatter-present"] }))),
    EXEMPT,
    "with diagnostic_warnings",
  );
  assert.deepEqual(appendTo(LOG, line(amended()) + line(drift())), EXEMPT, "two valid lines");
});

test("an added log whose blob is one valid line is exempt", () => {
  const added = ".context-index/lifecycle-state/new-spec.jsonl";
  assert.deepEqual(classifyAfter((d) => write(d, added, line(amended())), added), EXEMPT);
});

test("appends of other events, or of lines failing the payload check, escalate", () => {
  const cases = {
    "lifecycle_step": line({ event: "lifecycle_step", step: "plan", status: "completed", ts: TS }),
    "code_drift_cleared": line({ event: "code_drift_cleared", ts: TS }),
    "valid plus review_round": line(amended()) + line({ event: "review_round", ts: TS }),
    "no trailing newline": JSON.stringify(amended()),
    "non-JSON": "not json\n",
    "JSON array": "[1,2]\n",
    "JSON null": "null\n",
    "event as an array": line({ ...amended(), event: ["spec_amended"] }),
    "extra key": line(amended({ extra: "x" })),
    "missing ts": line((({ ts, ...rest }) => rest)(amended())),
    "target_revision 0": line(amended({ target_revision: 0 })),
    "target_revision string": line(amended({ target_revision: "1" })),
    "amendment_path with ..": line(amended({ amendment_path: ".context-index/specs/../other-rev-2-x.spec.md" })),
    "amendment_path not a spec": line(amended({ amendment_path: ".context-index/specs/other-rev-2-x.md" })),
    "slug mismatch": line(amended({ amendment_slug: "something-else" })),
    "bad slug": line(amended({ amendment_slug: "Bad Slug", amendment_path: ".context-index/Bad Slug.spec.md" })),
    "drift_source with newline": line(drift({ drift_source: "lib/x\n.mjs" })),
    "string over 512 bytes": line(drift({ drift_source: `lib/${"a".repeat(600)}.mjs` })),
    "ts not ISO-8601": line(amended({ ts: "yesterday" })),
    "drift_at not ISO-8601": line(drift({ drift_at: "2026-12-06" })),
    "diagnostic_warnings not strings": line(drift({ diagnostic_warnings: [1] })),
    "diagnostic_warnings over 20": line(drift({ diagnostic_warnings: Array(21).fill("w") })),
    "diagnostic_warnings control char": line(drift({ diagnostic_warnings: ["a\u0007"] })),
  };
  for (const [name, text] of Object.entries(cases)) {
    assert.deepEqual(appendTo(LOG, text), GA, name);
  }
});

test("the append caps: 20 lines pass and 21 escalate; 64 KiB of appended bytes bounds the run", () => {
  assert.deepEqual(appendTo(LOG, line(amended()).repeat(20)), EXEMPT, "20 lines");
  assert.deepEqual(appendTo(LOG, line(amended()).repeat(21)), GA, "21 lines");
  const heavy = line(drift({ diagnostic_warnings: Array(20).fill("a".repeat(500)) }));
  assert.ok(heavy.length * 6 <= 65536 && heavy.length * 7 > 65536, "fixture straddles the byte cap");
  assert.deepEqual(appendTo(LOG, heavy.repeat(6)), EXEMPT, "under 64 KiB");
  assert.deepEqual(appendTo(LOG, heavy.repeat(7)), GA, "over 64 KiB");
});

test("a rewrite, a truncation or a base without a trailing newline escalates", () => {
  const rewritten = classifyAfter(
    (d) => write(d, LOG, LOG_BASE.replace("specify", "plan") + line(amended())),
    LOG,
    { files: { [LOG]: LOG_BASE } },
  );
  assert.deepEqual(rewritten, GA, "rewritten earlier line");
  const truncated = classifyAfter((d) => write(d, LOG, ""), LOG, { files: { [LOG]: LOG_BASE } });
  assert.deepEqual(truncated, GA, "truncation");
  const unterminated = LOG_BASE.slice(0, -1);
  assert.deepEqual(appendTo(LOG, `\n${line(amended())}`, unterminated), GA, "base without trailing newline");
});

test("an invalid dst_sha or a failed base read escalates the append", () => {
  const out = withRepo({ [LOG]: LOG_BASE }, (dir, base) => {
    write(dir, LOG, LOG_BASE + line(amended()));
    const records = computeTouchedFiles(dir, base);
    const record = records.find((r) => r.path === LOG);
    const failing = () => { throw new Error("read failed"); };
    return [
      classifyUndeclaredPath(record, ctxFor(dir, base, records)),
      classifyUndeclaredPath({ ...record, dst_sha: "not-a-sha" }, ctxFor(dir, base, records)),
      classifyUndeclaredPath(record, ctxFor(dir, base, records, { gitRunner: failing })),
    ];
  });
  assert.deepEqual(out, [EXEMPT, GA, GA]);
});

test("a nested, non-.jsonl or non-slug lifecycle-state path is not admitted", () => {
  for (const path of [
    ".context-index/lifecycle-state/sub/x.jsonl",
    ".context-index/lifecycle-state/x.json",
    ".context-index/lifecycle-state/X Y.jsonl",
  ]) {
    assert.deepEqual(appendTo(path, line(amended())), GA, path);
  }
});

// ── Charter old value `—` ───────────────────────────────────────────────────

const threeRowCharter = (a, b, c) =>
  "---\nmodule: m\n---\n# Charter\n\n| Capability | Description | Status |\n|---|---|---|\n"
  + `| A | thing | ${a} |\n| B | other | ${b} |\n| C | third | ${c} |\n`;

test("charter Status cells moving from — to implementing are exempt", () => {
  const out = classifyAfter(
    (d) => write(d, CHARTER, threeRowCharter("implementing", "implementing", "implementing")),
    CHARTER,
    { files: { [CHARTER]: threeRowCharter("—", "—", "—") } },
  );
  assert.deepEqual(out, EXEMPT);
});

test("an empty charter Status cell to implementing, and — to validated, escalate", () => {
  const empty = classifyAfter(
    (d) => write(d, CHARTER, threeRowCharter("implementing", "specified", "specified")),
    CHARTER,
    { files: { [CHARTER]: threeRowCharter(" ", "specified", "specified") } },
  );
  assert.deepEqual(empty, GA, "empty -> implementing");
  const validated = classifyAfter(
    (d) => write(d, CHARTER, threeRowCharter("validated", "specified", "specified")),
    CHARTER,
    { files: { [CHARTER]: threeRowCharter("—", "specified", "specified") } },
  );
  assert.deepEqual(validated, GA, "— -> validated");
});
