/**
 * Tests for `adev issues next` (lib/issues/eligibility.mjs + lib/cli/issues-next.mjs).
 *
 * Coverage grows task-by-task per the implementation plan:
 *   Task 1 — resolvePriorityBound / validateBugType (BEH-8, BEH-9)
 *   Task 2 — isModuleEligible (BEH-6, BEH-7, BEH-10, BEH-11)
 *   Task 3 — isLeaseExcluded / hasOpenBlockingDependencies / isAttemptCapExcluded (BEH-3, BEH-4, BEH-5)
 *   Task 4 — selectNextEligibleBug composition (BEH-1, BEH-2, plus BEH-8/BEH-4 composition regressions)
 *   Task 5 — end-to-end CLI dispatch (Error Cases table, BEH-1/BEH-8/BEH-9)
 *
 * Spec: .context-index/specs/features/autonomous-bugfix-loop/bug-selection-and-eligibility.spec.md
 */

import { test, describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

import {
  resolvePriorityBound,
  validateBugType,
  isModuleEligible,
  RESERVED_SAFETY_TAGS,
  isLeaseExcluded,
  hasOpenBlockingDependencies,
  isAttemptCapExcluded,
  selectNextEligibleBug,
} from "../../lib/issues/eligibility.mjs";
import { JsonAdapter } from "../../lib/issues/json-adapter.mjs";

test("resolvePriorityBound: omitted --max-priority defaults to P3 (BEH-8 safety floor)", () => {
  const result = resolvePriorityBound(undefined);
  assert.equal(result.bound, 3);
  assert.equal(result.error, null);
});

test("resolvePriorityBound: P0 and P1 are accepted (BEH-8 amendment — configurable priority band)", () => {
  assert.equal(resolvePriorityBound("P0").bound, 0);
  assert.equal(resolvePriorityBound("P0").error, null);
  assert.equal(resolvePriorityBound("P1").bound, 1);
  assert.equal(resolvePriorityBound("P1").error, null);
});

test("resolvePriorityBound: malformed value is rejected", () => {
  const result = resolvePriorityBound("P9");
  assert.equal(result.error?.code, "INVALID_PRIORITY_BOUND");
});

test("resolvePriorityBound: P2/P3 map onto 2/3", () => {
  assert.equal(resolvePriorityBound("P2").bound, 2);
  assert.equal(resolvePriorityBound("P3").bound, 3);
});

test("validateBugType: non-bug --type is rejected (BEH-9)", () => {
  assert.equal(validateBugType("feature").error?.code, "UNSUPPORTED_TYPE");
  assert.equal(validateBugType("bug").error, null);
  assert.equal(validateBugType(undefined).error, null); // --type defaults to "bug"
});

// ─── Task 2: Module-safety eligibility checks (BEH-6, BEH-7, BEH-10, BEH-11) ──

test("isModuleEligible: >1 affected_modules entries excluded regardless of content (BEH-6)", () => {
  const manifest = { modules: [{ slug: "cli" }, { slug: "hooks" }] };
  assert.equal(isModuleEligible(["cli", "hooks"], manifest), false);
});

test("isModuleEligible: reserved safety tags excluded unconditionally (BEH-7)", () => {
  const manifest = { modules: [] };
  for (const tag of RESERVED_SAFETY_TAGS) {
    assert.equal(isModuleEligible([tag], manifest), false);
  }
});

test("isModuleEligible: manifest-configured excluded_modules excluded (BEH-7)", () => {
  const manifest = { modules: [{ slug: "billing" }], tasks: { bugfix_loop: { excluded_modules: ["billing"] } } };
  assert.equal(isModuleEligible(["billing"], manifest), false);
});

test("isModuleEligible: empty/absent affected_modules excluded (BEH-10)", () => {
  const manifest = { modules: [{ slug: "cli" }] };
  assert.equal(isModuleEligible(undefined, manifest), false);
  assert.equal(isModuleEligible([], manifest), false);
});

test("isModuleEligible: unrecognized slug excluded (BEH-11)", () => {
  const manifest = { modules: [{ slug: "cli" }] };
  assert.equal(isModuleEligible(["typo-slug"], manifest), false);
});

test("isModuleEligible: single real, non-excluded manifest slug is eligible", () => {
  const manifest = { modules: [{ slug: "cli" }] };
  assert.equal(isModuleEligible(["cli"], manifest), true);
});

test("isModuleEligible: malformed (non-array) excluded_modules fails closed to the reserved tags only, does not throw", () => {
  const manifest = { modules: [{ slug: "cli" }], tasks: { bugfix_loop: { excluded_modules: "not-an-array" } } };
  assert.doesNotThrow(() => isModuleEligible(["cli"], manifest));
  assert.equal(isModuleEligible(["cli"], manifest), true); // "cli" still eligible — malformed config ignored, not misread as excluding everything
  assert.equal(isModuleEligible(["review-gate"], manifest), false); // reserved tags remain excluded regardless
});

// ─── Task 3: Lease, dependency, and attempt-cap exclusion (BEH-3, BEH-4, BEH-5) ──

test("isLeaseExcluded: live (non-expired) claim excluded (BEH-3)", () => {
  const issue = { owner: "alice", claimed_at: new Date().toISOString() };
  assert.equal(isLeaseExcluded(issue, { ttlMinutes: 240, now: Date.now() }), true);
});

test("isLeaseExcluded: expired claim not excluded (BEH-3)", () => {
  const old = new Date(Date.now() - 300 * 60_000).toISOString();
  const issue = { owner: "alice", claimed_at: old };
  assert.equal(isLeaseExcluded(issue, { ttlMinutes: 240, now: Date.now() }), false);
});

test("isLeaseExcluded: unclaimed issue not excluded", () => {
  assert.equal(isLeaseExcluded({}, { ttlMinutes: 240, now: Date.now() }), false);
});

test("isLeaseExcluded: omitted ttlMinutes defaults to DEFAULT_CLAIM_TTL_MINUTES (240), not 0/disabled (round-3 cq-1 regression)", () => {
  // A claim well past 240 minutes but with no ttlMinutes passed must NOT be
  // treated as "expiry disabled forever excluded" — it must resolve the
  // same real default isClaimStale itself uses, so a stale claim is NOT
  // excluded even when the caller omits the option entirely.
  const old = new Date(Date.now() - 300 * 60_000).toISOString();
  const issue = { owner: "alice", claimed_at: old };
  assert.equal(isLeaseExcluded(issue, {}), false);
  assert.equal(isLeaseExcluded(issue), false); // opts object itself omitted
});

test("hasOpenBlockingDependencies: open dependency excludes (BEH-4)", () => {
  const issue = { id: "b1", dependencies: ["b0"] };
  const byId = new Map([["b0", { id: "b0", status: "open" }]]);
  assert.equal(hasOpenBlockingDependencies(issue, byId), true);
});

test("hasOpenBlockingDependencies: all deps closed does not exclude", () => {
  const issue = { id: "b1", dependencies: ["b0"] };
  const byId = new Map([["b0", { id: "b0", status: "closed" }]]);
  assert.equal(hasOpenBlockingDependencies(issue, byId), false);
});

test("hasOpenBlockingDependencies: a dangling dependency id (absent from issuesById) does not exclude (round-3 cq-2, pinned behavior)", () => {
  const issue = { id: "b1", dependencies: ["deleted-issue"] };
  const byId = new Map(); // full board, but the referenced id no longer exists on it
  assert.equal(hasOpenBlockingDependencies(issue, byId), false);
});

test("isAttemptCapExcluded: NO_PROGRESS/REGRESSED/BUDGET_EXHAUSTED/UNREPRODUCIBLE exclude (BEH-5)", () => {
  for (const verdict of ["NO_PROGRESS", "REGRESSED", "BUDGET_EXHAUSTED", "UNREPRODUCIBLE"]) {
    assert.equal(isAttemptCapExcluded({ last_verdict: verdict }), true);
  }
  assert.equal(isAttemptCapExcluded({ last_verdict: "PASS" }), false);
  assert.equal(isAttemptCapExcluded({ last_verdict: "CONTINUE" }), false);
  assert.equal(isAttemptCapExcluded(null), false); // no AttemptRecord = zero attempts
});

// ─── Task 4: Selection and tie-break composition (BEH-1, BEH-2) ───────────

function bug(overrides) {
  return {
    id: "b1", type: "bug", status: "open", priority: 3,
    created: "2026-01-01T00:00:00.000Z", dependencies: [],
    affected_modules: ["cli"], ...overrides,
  };
}

test("selectNextEligibleBug: returns highest-priority eligible bug within bound (BEH-1)", () => {
  const issues = [bug({ id: "b1", priority: 3 }), bug({ id: "b2", priority: 2 })];
  const result = selectNextEligibleBug({ issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map() });
  assert.equal(result.bug.id, "b2"); // lower number = higher priority
});

test("selectNextEligibleBug: returns null when nothing qualifies", () => {
  const result = selectNextEligibleBug({ issues: [], manifest: {}, maxPriorityBound: 3, attemptRecords: new Map() });
  assert.equal(result.bug, null);
});

test("selectNextEligibleBug: ties resolve FIFO by oldest created (BEH-2)", () => {
  const issues = [
    bug({ id: "b1", priority: 2, created: "2026-01-02T00:00:00.000Z" }),
    bug({ id: "b2", priority: 2, created: "2026-01-01T00:00:00.000Z" }),
  ];
  const result = selectNextEligibleBug({ issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map() });
  assert.equal(result.bug.id, "b2");
});

test("selectNextEligibleBug: priority above bound excluded", () => {
  const issues = [bug({ id: "b1", priority: 4 })];
  const result = selectNextEligibleBug({ issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map() });
  assert.equal(result.bug, null);
});

test("selectNextEligibleBug: an eligible P0 bug is returned when maxPriorityBound admits it (BEH-8 amendment)", () => {
  const issues = [bug({ id: "p0-bug", priority: 0 })];
  const result = selectNextEligibleBug({ issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 0, attemptRecords: new Map() });
  assert.equal(result.bug.id, "p0-bug");
});

test("selectNextEligibleBug: a P0 bug tagged against a reserved safety module is still excluded (BEH-7 unaffected by BEH-8 widening)", () => {
  const issues = [bug({ id: "p0-bug", priority: 0, affected_modules: ["review-gate"] })];
  const result = selectNextEligibleBug({ issues, manifest: { modules: [] }, maxPriorityBound: 0, attemptRecords: new Map() });
  assert.equal(result.bug, null);
});

test("selectNextEligibleBug: a P0 bug with empty affected_modules is still excluded (BEH-10 unaffected by BEH-8 widening)", () => {
  const issues = [bug({ id: "p0-bug", priority: 0, affected_modules: [] })];
  const result = selectNextEligibleBug({ issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 0, attemptRecords: new Map() });
  assert.equal(result.bug, null);
});

test("selectNextEligibleBug: a P0 bug with an unrecognized module slug is still excluded (BEH-11 unaffected by BEH-8 widening)", () => {
  const issues = [bug({ id: "p0-bug", priority: 0, affected_modules: ["typo-slug"] })];
  const result = selectNextEligibleBug({ issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 0, attemptRecords: new Map() });
  assert.equal(result.bug, null);
});

test("selectNextEligibleBug: a bug blocked by a non-bug work item is excluded, and no OTHER candidate exists to mask the check (BEH-4, full-board dependency map)", () => {
  // issuesById must be built from the FULL board (all types), not just bug candidates —
  // a dependency on a `feature`/`task` work item must still block. This is the ONLY
  // candidate bug in the fixture, so a false negative here (dependency wrongly ignored)
  // cannot be masked by another eligible bug winning the tie-break — unlike an end-to-end
  // fixture that also carries an unrelated eligible bug, this assertion has no escape hatch.
  const blocker = { id: "f1", type: "feature", status: "open", dependencies: [], created: "2026-01-01T00:00:00.000Z" };
  const blocked = bug({ id: "b1", dependencies: ["f1"] });
  const result = selectNextEligibleBug({ issues: [blocked, blocker], manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map() });
  assert.equal(result.bug, null);
});

test("selectNextEligibleBug: missing priority is treated as eligible (normalized to 2/P2) rather than excluded or treated as P0", () => {
  // Normalization is internal to filtering/sorting (`priority ?? 2`) — the function
  // returns the ORIGINAL issue object unmodified, so `result.bug.priority` stays
  // `undefined` on the returned object. Only the selection outcome (id) is asserted;
  // callers that need a materialized priority read `result.bug.priority ?? 2` themselves.
  const issue = bug({ id: "b1" });
  delete issue.priority;
  const result = selectNextEligibleBug({ issues: [issue], manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map() });
  assert.equal(result.bug.id, "b1");
});

test("selectNextEligibleBug: cascading exclusion — the more-urgent candidate is excluded (attempt-cap), the next eligible candidate wins (round-4 cq-1)", () => {
  const issues = [
    bug({ id: "urgent-but-excluded", priority: 2 }),
    bug({ id: "next-in-line", priority: 3 }),
  ];
  const attemptRecords = new Map([["urgent-but-excluded", { last_verdict: "REGRESSED" }]]);
  const result = selectNextEligibleBug({ issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords });
  assert.equal(result.bug.id, "next-in-line");
});

test("selectNextEligibleBug: deferred-status bug is excluded (round-4 cq-2)", () => {
  const issues = [bug({ id: "b1", status: "deferred" })];
  const result = selectNextEligibleBug({ issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map() });
  assert.equal(result.bug, null);
});

// ─── epicId scoping (adev-plugin-eval-harness-xj3k.1 / adev-plugin-j2ev.1) ─
//
// `walkTree()`'s parseId-based prefix matching does not recognize this
// repo's real tiered ids (slug-style roots like "adev-plugin-my-epic-ab12",
// not the short "e1"/"f2" ids id-utils.mjs's SEGMENT_RE expects), so
// epicId scoping here is plain string-prefix matching over `issue.id`,
// matching how tiered children are actually minted (`<epic-id>.<n>`).

test("selectNextEligibleBug: epicId scopes candidates to <epicId>.N children only", () => {
  const issues = [
    bug({ id: "epic-a.1", priority: 3 }),
    bug({ id: "epic-b.1", priority: 1 }), // higher priority, wrong epic
  ];
  const result = selectNextEligibleBug({
    issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map(), epicId: "epic-a",
  });
  assert.equal(result.bug.id, "epic-a.1");
});

test("selectNextEligibleBug: epicId does not match a bug whose id merely starts with the epic id as a substring", () => {
  // "epic-ab.1" must not match epicId "epic-a" — id.startsWith(epicId + ".")
  // requires the literal separator, not a prefix-of-a-prefix collision.
  const issues = [bug({ id: "epic-ab.1", priority: 1 })];
  const result = selectNextEligibleBug({
    issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map(), epicId: "epic-a",
  });
  assert.equal(result.bug, null);
});

test("selectNextEligibleBug: omitted epicId is unscoped (backward compatible)", () => {
  const issues = [bug({ id: "epic-a.1", priority: 3 }), bug({ id: "epic-b.1", priority: 1 })];
  const result = selectNextEligibleBug({ issues, manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map() });
  assert.equal(result.bug.id, "epic-b.1"); // global highest priority wins, no scoping applied
});

test("selectNextEligibleBug: epicId still resolves dependencies against the FULL board, not just in-epic candidates", () => {
  const blocker = { id: "f1", type: "feature", status: "open", dependencies: [], created: "2026-01-01T00:00:00.000Z" };
  const blocked = bug({ id: "epic-a.1", dependencies: ["f1"] });
  const result = selectNextEligibleBug({
    issues: [blocked, blocker], manifest: { modules: [{ slug: "cli" }] }, maxPriorityBound: 3, attemptRecords: new Map(), epicId: "epic-a",
  });
  assert.equal(result.bug, null);
});

// ─── Task 5: `adev issues next` CLI verb — end-to-end dispatch ────────────

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

function makeProject({ backend = "json" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "issues-next-test-"));
  mkdirSync(join(dir, ".context-index"), { recursive: true });
  const manifestBody = backend
    ? `tasks:\n  backend: ${backend}\nmodules:\n  - slug: cli\n`
    : "modules:\n  - slug: cli\n"; // no tasks.backend key at all
  writeFileSync(join(dir, ".context-index", "manifest.yaml"), manifestBody);
  return dir;
}

function runCli(args, cwd) {
  return spawnSync(process.execPath, [join(REPO_ROOT, "cli/index.mjs"), "issues", "next", ...args], {
    cwd,
    encoding: "utf8",
  });
}

describe("adev issues next — CLI", () => {
  let noBackendDir, emptyBoardDir, seededDir, seededBugId, blockedOnlyDir;

  before(async () => {
    noBackendDir = makeProject({ backend: null });

    emptyBoardDir = makeProject();
    await new JsonAdapter(emptyBoardDir).init();

    seededDir = makeProject();
    const adapter = new JsonAdapter(seededDir);
    await adapter.init();
    const created = await adapter.create({ title: "seeded eligible bug", type: "bug", priority: 2 });
    await adapter.update(created.id, { affected_modules: ["cli"] });
    seededBugId = created.id;

    // Isolated fixture for the dependency-blocking regression: this board's
    // ONLY bug is blocked. Reusing `seededDir` (which already carries an
    // unrelated eligible bug) would make a false-negative dependency check
    // undetectable — the pre-existing bug would win the tie-break regardless
    // of whether the blocker was ever consulted.
    blockedOnlyDir = makeProject();
    const blockedAdapter = new JsonAdapter(blockedOnlyDir);
    await blockedAdapter.init();
    const blocker = await blockedAdapter.create({ title: "blocking feature", type: "feature" });
    const blocked = await blockedAdapter.create({ title: "blocked bug", type: "bug", priority: 2 });
    await blockedAdapter.update(blocked.id, { affected_modules: ["cli"], dependencies: [blocker.id] });
  });

  after(() => {
    for (const d of [noBackendDir, emptyBoardDir, seededDir, blockedOnlyDir]) rmSync(d, { recursive: true, force: true });
  });

  it("ISSUE_BOARD_NOT_CONFIGURED when tasks.backend unset", () => {
    const result = runCli(["--type", "bug", "--json"], noBackendDir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /ISSUE_BOARD_NOT_CONFIGURED/);
  });

  it("UNSUPPORTED_TYPE for non-bug --type", () => {
    const result = runCli(["--type", "feature", "--json"], emptyBoardDir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /UNSUPPORTED_TYPE/);
  });

  it("INVALID_PRIORITY_BOUND for malformed --max-priority", () => {
    const result = runCli(["--max-priority", "P9", "--json"], emptyBoardDir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /INVALID_PRIORITY_BOUND/);
  });

  it("--max-priority P0/P1 succeed end-to-end (BEH-8 amendment — configurable priority band)", () => {
    for (const p of ["P0", "P1"]) {
      const result = runCli(["--max-priority", p, "--json"], emptyBoardDir);
      assert.equal(result.status, 0);
      assert.deepEqual(JSON.parse(result.stdout), { bug: null });
    }
  });

  it("--max-priority P0/P1 print the effective excluded-module set to stderr (BEH-12)", () => {
    for (const p of ["P0", "P1"]) {
      const result = runCli(["--max-priority", p, "--json"], emptyBoardDir);
      assert.equal(result.status, 0);
      assert.deepEqual(JSON.parse(result.stdout), { bug: null });
      assert.match(result.stderr, /review-gate/);
      assert.match(result.stderr, /convergence-detector/);
      assert.match(result.stderr, /retry-loop/);
      assert.match(result.stderr, /bugfix-loop/);
    }
  });

  it("--max-priority P2/P3/P4 and the default do NOT print the excluded-module set (BEH-12 — only widened invocations get it)", () => {
    for (const args of [["--type", "bug", "--json"], ["--max-priority", "P3", "--json"], ["--max-priority", "P4", "--json"]]) {
      const result = runCli(args, emptyBoardDir);
      assert.equal(result.status, 0);
      assert.equal(result.stderr, "");
    }
  });

  it('returns {"bug": null} exit 0 when nothing eligible', () => {
    const result = runCli(["--type", "bug", "--json"], emptyBoardDir);
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), { bug: null });
  });

  it("returns the seeded eligible bug end-to-end", () => {
    const result = runCli(["--type", "bug", "--max-priority", "P3", "--json"], seededDir);
    assert.equal(result.status, 0);
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.bug.id, seededBugId);
  });

  it("a bug blocked by a non-bug dependency is excluded end-to-end, with no other candidate to mask a false negative", () => {
    const result = runCli(["--type", "bug", "--max-priority", "P3", "--json"], blockedOnlyDir);
    assert.equal(result.status, 0);
    const parsed = JSON.parse(result.stdout);
    // blockedOnlyDir's only bug is blocked by a `type: "feature"` dependency — if the
    // dependency map were ever rebuilt from a bug-only fetch, this assertion fails
    // because the blocked bug would surface with nothing to hide it.
    assert.equal(parsed.bug, null);
  });

  it("--epic scopes selection end-to-end, ignoring a higher-priority bug outside the epic", async () => {
    const dir = makeProject();
    try {
      const adapter = new JsonAdapter(dir);
      await adapter.init();
      const epicChild = await adapter.create({ title: "in-epic bug", type: "bug", priority: 3 });
      await adapter.update(epicChild.id, { affected_modules: ["cli"] });
      const outsideEpic = await adapter.create({ title: "higher-priority, wrong epic", type: "bug", priority: 1 });
      await adapter.update(outsideEpic.id, { affected_modules: ["cli"] });

      // create() mints its own random id regardless of a caller-supplied
      // `id` field, so the tiered `<epic-id>.N` shape this test needs is
      // written directly to the board file rather than requested from create().
      const boardPath = join(dir, ".context-index", "tasks", "tasks.json");
      const board = JSON.parse(readFileSync(boardPath, "utf8"));
      const tieredId = "adev-plugin-epic-a.1";
      const idx = board.issues.findIndex((i) => i.id === epicChild.id);
      board.issues[idx] = { ...board.issues[idx], id: tieredId };
      // The epic itself must exist: an unknown --epic is NOT_FOUND, not an empty backlog.
      board.epics = [...(board.epics ?? []), { id: "adev-plugin-epic-a", title: "epic a", status: "open", notes: "" }];
      writeFileSync(boardPath, JSON.stringify(board, null, 2));

      const result = runCli(["--type", "bug", "--max-priority", "P3", "--epic", "adev-plugin-epic-a", "--json"], dir);
      assert.equal(result.status, 0, result.stderr);
      const parsed = JSON.parse(result.stdout);
      assert.equal(parsed.bug.id, tieredId);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// ─── Identity: --epic resolves through the manager (BEH-3, BEH-5) ─────────

describe("issues next --epic resolves a former ID", () => {
  const manifest = { tasks: { backend: "json" }, modules: [{ slug: "cli" }] };
  const bugs = [
    bug({ id: "fde-pj4r.1", priority: 2 }),
    bug({ id: "fde-x.2", priority: 1 }),
  ];
  const stub = (known) => ({
    name: "stub",
    list: async () => bugs,
    get: async (id) => (known[id] ? { id: known[id] } : null),
  });

  async function runNext(manager, argv) {
    const { run } = await import("../../lib/cli/issues-next.mjs");
    const root = mkdtempSync(join(tmpdir(), "adev-next-epic-"));
    const out = [];
    const err = [];
    const log = console.log;
    const error = console.error;
    console.log = (...a) => out.push(a.join(" "));
    console.error = (...a) => err.push(a.join(" "));
    try {
      const code = await run({ projectRoot: root, argv, manifest, manager });
      return { code, out: out.join("\n"), err: err.join("\n") };
    } finally {
      console.log = log;
      console.error = error;
      rmSync(root, { recursive: true, force: true });
    }
  }

  it("an alias of the epic selects that epic's children, not the other bug", async () => {
    const r = await runNext(stub({ "issue-old": "fde-pj4r" }), ["--type", "bug", "--epic", "issue-old", "--json"]);
    assert.equal(r.code, 0, r.err);
    assert.equal(JSON.parse(r.out).bug.id, "fde-pj4r.1");
  });

  it("a current epic ID still works", async () => {
    const r = await runNext(stub({ "fde-pj4r": "fde-pj4r" }), ["--type", "bug", "--epic", "fde-pj4r", "--json"]);
    assert.equal(r.code, 0, r.err);
    assert.equal(JSON.parse(r.out).bug.id, "fde-pj4r.1");
  });

  it("falls back to the epic list when get() does not return epics (beads), by ID or alias", async () => {
    const epicsOnly = (epics) => ({ name: "stub", list: async () => bugs, get: async () => null, listEpics: async () => epics });
    const byAlias = await runNext(epicsOnly([{ id: "fde-pj4r", aliases: ["issue-old"] }]), ["--type", "bug", "--epic", "issue-old", "--json"]);
    assert.equal(byAlias.code, 0, byAlias.err);
    assert.equal(JSON.parse(byAlias.out).bug.id, "fde-pj4r.1");
    const byId = await runNext(epicsOnly([{ id: "fde-pj4r" }]), ["--type", "bug", "--epic", "fde-pj4r", "--json"]);
    assert.equal(JSON.parse(byId.out).bug.id, "fde-pj4r.1");
  });

  it("an alias held by two epics exits 1 with AMBIGUOUS_ALIAS", async () => {
    const m = { name: "stub", list: async () => bugs, get: async () => null,
      listEpics: async () => [{ id: "fde-a", aliases: ["issue-dup"] }, { id: "fde-b", aliases: ["issue-dup"] }] };
    const r = await runNext(m, ["--type", "bug", "--epic", "issue-dup", "--json"]);
    assert.equal(r.code, 1);
    assert.match(r.err, /AMBIGUOUS_ALIAS/);
  });

  it("escapes control characters in an unknown --epic before echoing it", async () => {
    const r = await runNext(stub({}), ["--type", "bug", "--epic", "gone\u001b[31m-1", "--json"]);
    assert.equal(r.code, 1);
    assert.ok(!/\u001b/.test(r.err), "raw ESC reached stderr");
    assert.match(r.err, /\\u001b/);
  });

  it("an unknown epic exits 1 with NOT_FOUND naming the escaped input", async () => {
    const r = await runNext(stub({}), ["--type", "bug", "--epic", "gone-1", "--json"]);
    assert.equal(r.code, 1);
    assert.match(r.err, /NOT_FOUND/);
    assert.match(r.err, /gone-1/);
  });
});
