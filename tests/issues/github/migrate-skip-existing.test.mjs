// A source item whose reference names an issue that already exists in the target repository is that
// issue: it is listed, not copied, and its links are reported as unreplayed. Dry runs read recorded
// fixtures; no request is sent to GitHub.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run } from "../../../lib/cli/issues-migrate.mjs";
import { isHomeReference, parseGithubReference } from "../../../lib/issues/github/reference.mjs";
import { ISSUE_PROJECT_ITEMS_QUERY } from "../../../lib/issues/github/queries.mjs";
import { cleanupTempDir, createTempDir } from "../../helpers.mjs";
import { replayExec } from "./replay-transport.mjs";
import { buildBoard, issueNotFound } from "./fixtures/board.mjs";
import { githubTarget, seedJsonBoard } from "./fixtures/migrate.mjs";

const HOME = { owner: "acme", repo: "board" };
const noWait = { sleep: async () => {}, now: () => 0 };
const isMutation = (c) => c.query.trimStart().startsWith("mutation");

test("parseGithubReference accepts the three forms and refuses everything else", () => {
  const ok = [
    ["https://github.com/acme/board/issues/4", { owner: "acme", repo: "board", number: 4 }],
    ["acme/board#4", { owner: "acme", repo: "board", number: 4 }],
    ["board#4", { owner: "acme", repo: "board", number: 4 }],
    ["other/repo#3", { owner: "other", repo: "repo", number: 3 }],
    ["fde-kit#108", { owner: "acme", repo: "fde-kit", number: 108 }],
  ];
  for (const [value, expected] of ok) assert.deepEqual(parseGithubReference(value, HOME), expected, value);
  const refused = [
    "", "issue-qlht3q", "docs/notes.md", "http://github.com/acme/board/issues/4", "https://example.com/acme/board/issues/4",
    "https://github.com/acme/board/pull/4", "https://github.com/acme/board/issues/4?x=1", "https://github.com/acme/board/issues/4#c",
    "https://user:pw@github.com/acme/board/issues/4", "https://github.com:8443/acme/board/issues/4", "https://github.com/acme/board/issues/0",
    "board#0", "board#04", "board# 4", " board#4", "board#4 ", "../board#4", "a/b/c#4", "acme/.#4", "#4", "board#", 4, null, undefined,
  ];
  for (const value of refused) assert.equal(parseGithubReference(value, HOME), null, JSON.stringify(value));
});

test("isHomeReference compares owner and repository case-insensitively", () => {
  assert.equal(isHomeReference(parseGithubReference("ACME/Board#4", HOME), HOME), true);
  assert.equal(isHomeReference(parseGithubReference("other/board#4", HOME), HOME), false);
  assert.equal(isHomeReference(null, HOME), false);
});

const item = (id, extra = {}) => ({ id, title: `adev-fixture: ${id}`, status: "open", priority: 2, type: "task", dependencies: [], notes: "", next_action: null, created: "2026-11-01T00:00:00.000Z", updated: "2026-11-01T00:00:00.000Z", ...extra });
const FXT = [
  item("fxt-a"),
  item("fxt-b", { external_ref: "issue-qlht3q" }),
  item("fxt-c", { external_ref: "https://github.com/acme/board/issues/4" }),
  item("fxt-d", { external_ref: "fde-kit#108" }),
  item("fxt-e", { external_ref: "docs/notes.md" }),
  item("fxt-a.1", { parent_id: "fxt-a", dependencies: ["fxt-c"] }),
];

async function dryRun(sourceItems, lookups) {
  const dir = createTempDir();
  try {
    const manifest = await seedJsonBoard(dir);
    const file = join(dir, ".context-index", "tasks", "tasks.json");
    const board = JSON.parse(readFileSync(file, "utf8"));
    board.epics = [];
    board.issues = sourceItems;
    writeFileSync(file, `${JSON.stringify(board, null, 2)}\n`);
    const exec = replayExec([...githubTarget(lookups.onProject), ...lookups.entries]);
    const out = [];
    const err = [];
    const original = console.error;
    console.error = (...a) => err.push(a.map(String).join(" "));
    try {
      const code = await run({ projectRoot: dir, argv: ["--to", "github", "--dry-run"], manifest, exec, isTTY: false, log: (s) => out.push(s), ...noWait });
      return { code, exec, stderr: err, report: JSON.parse(out.join("")) };
    } finally {
      console.error = original;
    }
  } finally {
    cleanupTempDir(dir);
  }
}

// Issue 4 is on the project: an item with no Legacy ID of its own, plus the lookup GitHub answers for it.
const issue4 = { number: 4, issueType: "Task", title: "adev-fixture: existing four" };
const lookupOf = (number) => buildBoard([{ number, issueType: "Task", title: `adev-fixture: existing ${number}` }]).filter((e) => e.query === ISSUE_PROJECT_ITEMS_QUERY);

test("a dry run over the six fxt shapes lists the target-repo item and plans the rest by br id (BEH-9, BEH-10)", async () => {
  const r = await dryRun(FXT, { onProject: [issue4], entries: lookupOf(4) });
  assert.equal(r.code, 0, r.stderr.join("\n"));
  assert.deepEqual(r.report.failures, undefined);
  assert.deepEqual(r.report.skipped_existing, [{ source_id: "fxt-c", target_id: "gh-4" }]);
  assert.deepEqual([...r.report.github.would_create_ids].sort(), ["fxt-a", "fxt-a.1", "fxt-b", "fxt-d", "fxt-e"]);
  assert.deepEqual(r.report.dependencies_unreplayed, [{ from: "fxt-a.1", to: "fxt-c", target_id: "gh-4" }]);
  assert.equal(r.report.in_scope.issues, 5, "the skipped item leaves in_scope");
  assert.equal(r.report.dependencies_to_replay, 0, "the only dependency pointed at the skipped item");
  assert.equal(r.report.github.parent_links_to_replay, 1, "the parent link between two created items is still replayed");
  assert.deepEqual(r.exec.calls.filter(isMutation), []);
});

test("a target-repo reference to an issue that does not exist is created, not skipped (BD-3)", async () => {
  const sourceItems = [item("fxt-c", { external_ref: "board#99" })];
  const r = await dryRun(sourceItems, { onProject: [], entries: [issueNotFound(99)] });
  assert.equal(r.code, 0, r.stderr.join("\n"));
  assert.deepEqual(r.report.skipped_existing, []);
  assert.deepEqual(r.report.github.would_create_ids, ["fxt-c"]);
});

test("a reference to another repository is never looked up and the item is created", async () => {
  const r = await dryRun([item("fxt-d", { external_ref: "other/repo#3" })], { onProject: [], entries: [] });
  assert.equal(r.code, 0, r.stderr.join("\n"));
  assert.deepEqual(r.report.skipped_existing, []);
  assert.deepEqual(r.report.github.would_create_ids, ["fxt-d"]);
  assert.equal(r.exec.calls.some((c) => c.query === ISSUE_PROJECT_ITEMS_QUERY), false, "no issue query for a foreign repository");
});
