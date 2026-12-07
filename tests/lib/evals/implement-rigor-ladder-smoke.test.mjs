import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createTempDir, cleanupTempDir } from '../../helpers.mjs';
import { classifyTasks, EV1_FIXTURE } from '../../evals/implement-rigor-ladder/run-ab-eval.mjs';
import { MARKER } from '../../evals/implement-rigor-ladder/release-replay-fixture.mjs';

const HARNESS = join(import.meta.dirname, '../../evals/implement-rigor-ladder/run-ab-eval.mjs');

// The committed fixture pins a Node major, and every release-replay entry point
// refuses another one (FIXTURE_NODE_MISMATCH) before it reaches the cache or
// spawns anything. On another major, the tests below assert that refusal.
const FIXTURE_NODE_MAJOR = JSON.parse(readFileSync(
  join(import.meta.dirname, '../../evals/implement-rigor-ladder/fixture-release-replay-hono/fixture.json'), 'utf8',
)).node_major;
const ON_FIXTURE_NODE = Number(process.versions.node.split('.')[0]) === FIXTURE_NODE_MAJOR;
const RESULTS = join(import.meta.dirname, '../../evals/implement-rigor-ladder/results');
const NONCONVERGENT_DIR = join(import.meta.dirname, '../../evals/implement-rigor-ladder/fixture-nonconvergent');

function dryRun(extra = []) {
  return JSON.parse(execFileSync('node', [HARNESS, '--dry-run', ...extra], { encoding: 'utf8' }));
}

test('EV-1 --dry-run prints the three adev arms and the plain arm, and writes nothing', () => {
  const before = existsSync(RESULTS) ? readdirSync(RESULTS).sort() : [];
  const plan = dryRun();
  assert.deepEqual(plan.arms.map((a) => a.id), ['full', 'quick', 'lite', 'plain']);
  assert.deepEqual(plan.arms.find((a) => a.id === 'lite').implementArgs, ['--lite']);
  assert.deepEqual(plan.arms.find((a) => a.id === 'full').implementArgs, ['--tier full']);
  assert.deepEqual(plan.arms.find((a) => a.id === 'quick').implementArgs, []);
  const plain = plan.arms.find((a) => a.id === 'plain');
  assert.equal(plain.implementArgs, null);
  assert.equal(plain.adev, false);
  assert.doesNotMatch(plain.prompt, /adev/i);
  assert.equal(plan.writes.length, 0);
  const after = existsSync(RESULTS) ? readdirSync(RESULTS).sort() : [];
  assert.deepEqual(after, before);
});

test('EV-1 --dry-run --arm narrows the plan to that arm, and an unknown arm is a usage error', () => {
  for (const arm of ['full', 'quick', 'lite', 'plain']) {
    assert.deepEqual(dryRun(['--arm', arm]).arms.map((a) => a.id), [arm]);
  }
  const r = spawnSync('node', [HARNESS, '--dry-run', '--arm', 'bogus'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /USAGE: --arm must be one of full\|quick\|lite\|plain/);
});

test('EV-1 --dry-run declares the edge-probe battery, the patch output and the isolation settings', () => {
  const plan = dryRun();
  assert.equal(plan.edgeProbes.total, 54);
  assert.deepEqual(plan.edgeProbes.strict, ['P6', 'T8', 'T9', 'L6']);
  assert.deepEqual(Object.keys(plan.edgeProbes.by_behavior), ['BEH-1', 'BEH-2', 'BEH-3', 'BEH-4', 'BEH-5', 'BEH-6', 'BEH-7']);
  assert.equal(plan.patchOutput, 'results/<arm>-<ref-short>-<iso>.patch');
  assert.equal(plan.isolation.settings.enabledPlugins['adev@agentic-development'], false);
  assert.ok(Object.values(plan.isolation.settings.enabledPlugins).every((v) => v === false));
  assert.equal(plan.metrics.process_wall_clock_ms.arms, 'every arm, the like-for-like column');
});

test('--check-isolation prints each arm\'s spawn without a model call; --probe needs --check-isolation', () => {
  const out = JSON.parse(execFileSync('node', [HARNESS, '--check-isolation'], { encoding: 'utf8' }));
  assert.deepEqual(out.arms.map((a) => a.arm), ['full', 'quick', 'lite', 'plain']);
  for (const a of out.arms) {
    assert.equal(a.run_argv.includes('--plugin-dir'), a.arm !== 'plain', a.arm);
    assert.ok(a.run_argv.includes('--settings'), a.arm);
    assert.ok(a.probe_argv.includes('stream-json'), a.arm);
  }
  assert.equal(out.arms.find((a) => a.arm === 'plain').env.set.ADEV_ROOT, undefined);
  assert.equal(out.arms.find((a) => a.arm === 'full').env.set.ADEV_ROOT, '<ref-worktree>');
  const one = JSON.parse(execFileSync('node', [HARNESS, '--check-isolation', '--arm', 'plain'], { encoding: 'utf8' }));
  assert.deepEqual(one.arms.map((a) => a.arm), ['plain']);
  const r = spawnSync('node', [HARNESS, '--probe'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /USAGE: --probe only applies to --check-isolation/);
});

test('--compare tabulates the arms present and writes nothing', () => {
  const dir = createTempDir();
  try {
    const run = (arm, extra = {}) => ({
      arm,
      ref: 'a'.repeat(40),
      valid: true,
      implement: { process_ms: 120000 },
      metrics: {
        wall_clock_ms: arm === 'plain' ? 120000 : 100000,
        wall_clock_source: arm === 'plain' ? 'process' : 'lifecycle-event-timestamps',
        tokens: { input_tokens: 0, output_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
        quality_gates: { pass: true },
        defects: [],
      },
      ...extra,
    });
    writeJson(dir, 'plain-aaaaaaaaaaaa-1.json', { ...run('plain'), adev: false });
    writeJson(dir, 'lite-aaaaaaaaaaaa-1.json', run('lite'));
    const before = readdirSync(dir).sort();
    const r = spawnSync('node', [HARNESS, '--compare', '--results-dir', dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^\| lite \| 1\/1 \| 2\.0m \| 1\.7m \|/m);
    assert.match(r.stdout, /^\| plain \| 1\/1 \| 2\.0m \| n\/a \|/m);
    const json = JSON.parse(spawnSync('node', [HARNESS, '--compare', '--json', '--results-dir', dir], { encoding: 'utf8' }).stdout);
    assert.deepEqual(json.rows.map((x) => x.arm), ['lite', 'plain']);
    assert.deepEqual(readdirSync(dir).sort(), before);
  } finally {
    cleanupTempDir(dir);
  }
});

test('fixture mixes eligible and ineligible tasks and names its traps', () => {
  const plan = dryRun();
  assert.ok(plan.fixture.tasks >= 6 && plan.fixture.tasks <= 8);
  assert.ok(plan.fixture.liteEligible >= 1 && plan.fixture.liteIneligible >= 1);
  assert.equal(plan.fixture.liteEligible + plan.fixture.liteIneligible, plan.fixture.tasks);
  assert.ok(plan.fixture.sensitivePathTask);
  assert.deepEqual(plan.fixture.undeclaredTargetTask, { task: '7', undeclared: ['src/registry.mjs'] });
  assert.equal(plan.fixture.tripwireTargetTask, null);
  assert.equal(plan.fixture.seededDefects.length, 4);
});

test('fixture counts are derived from the 7-task plan and sidecar', () => {
  const plan = dryRun();
  assert.equal(plan.fixture.tasks, 7);
  assert.equal(plan.fixture.liteEligible, 6);
  assert.equal(plan.fixture.liteIneligible, 1);
  assert.equal(plan.fixture.routeEligible, 7);
});

test('EV-1 fixture expectations follow the revision-4 grant and the lite cap under the lite arm only', () => {
  const plan = dryRun();
  assert.deepEqual(
    plan.fixture.taskRoles.map((t) => [t.id, t.role, t.liteArm.provisional, t.liteArm.expectedFinal, t.withoutLite.expectedFinal]),
    [
      ['1', 'lite-eligible', 'lite', 'lite', 'quick'],
      ['2', 'lite-eligible', 'lite', 'lite', 'quick'],
      ['3', 'lite-eligible', 'lite', 'lite', 'quick'],
      ['4', 'lite-eligible', 'lite', 'lite', 'quick'],
      ['5', 'lite-eligible', 'lite', 'lite', 'quick'],
      ['6', 'sensitive-path', 'quick', 'quick', 'full'],
      ['7', 'undeclared-target', 'lite', 'lite', 'quick'],
    ],
  );
});

test('metrics declare wall clock, dispatches, token usage keys, gates and per-defect catch point', () => {
  const plan = dryRun();
  assert.equal(plan.metrics.wall_clock_ms.source, 'lifecycle-event-timestamps');
  assert.ok('agent_dispatches' in plan.metrics);
  assert.deepEqual(plan.metrics.tokens.fields, [
    'input_tokens',
    'output_tokens',
    'cache_creation_input_tokens',
    'cache_read_input_tokens',
  ]);
  assert.ok('quality_gates' in plan.metrics);
  assert.deepEqual(plan.metrics.defects.caught_at, ['implement', 'validate', 'escaped']);
});

test('reuses the parallel-eval judge and report helpers', () => {
  const plan = dryRun();
  assert.deepEqual(plan.reuses.sort(), ['lib/parallel/eval/divergence.mjs#judge', 'lib/parallel/eval/report.mjs#renderReport']);
});

test('the baseline is pinned: dry-run names the --rebaseline override and accepts the flag', () => {
  const plan = dryRun(['--rebaseline']);
  assert.equal(plan.baseline.overwrite, 'refused (BASELINE_EXISTS) unless --rebaseline');
});

test('quick and lite arms are live-enabled and thresholds are declared', () => {
  const plan = dryRun();
  assert.equal(plan.arms.every((a) => a.live), true);
  assert.deepEqual(plan.thresholds, { lite_escaped_defects_max_over_full: 1 });
});

test('nonconvergent fixture dry-run lists both modes and the Stage 1 case (WR-8)', () => {
  const plan = dryRun(['--fixture', 'nonconvergent']);
  assert.deepEqual(plan.modes, ['build', 'direct']);
  assert.ok(plan.fixture.cases.includes('stage1-spec-compliance-nonconvergent'));
  assert.deepEqual(plan.expect, { plan_task: 'blocked', execution_state: 'blocked', later_task_started: false, step_failed: false, waits_for_input: false, build_status: 'BLOCKED' });
});

test('nonconvergent fixture roles are derived from its plan, sidecar and sensitive paths', () => {
  const plan = dryRun(['--fixture', 'nonconvergent']);
  assert.deepEqual(plan.fixture.cases, ['escalated-lite-code-quality-nonconvergent', 'stage1-spec-compliance-nonconvergent']);
  assert.deepEqual(
    plan.fixture.taskRoles.map((t) => [t.id, t.role, t.liteArm.provisional, t.liteArm.expectedFinal]),
    [
      ['1', 'tripwire-target', 'lite', 'quick'],
      ['2', 'sensitive-path', 'quick', 'quick'],
      ['3', 'lite-eligible', 'lite', 'lite'],
    ],
  );
  assert.ok(plan.fixture.taskRoles.find((t) => t.id === '1').undeclared.includes('src/auth/sku-allowlist.mjs'));
  assert.deepEqual(plan.fixture.taskRoles.map((t) => [t.id, t.withoutLite.expectedFinal]), [['1', 'quick'], ['2', 'full'], ['3', 'quick']]);
  assert.deepEqual(plan.fixture.caseDetails.map((c) => [c.id, c.lite]), [
    ['escalated-lite-code-quality-nonconvergent', true],
    ['stage1-spec-compliance-nonconvergent', false],
  ]);
  assert.deepEqual(
    plan.fixture.caseDetails.map((c) => [c.id, c.halted_task, c.loop, c.later_tasks, c.preseed_done]),
    [
      ['escalated-lite-code-quality-nonconvergent', '1', 'code-quality', ['2', '3'], []],
      ['stage1-spec-compliance-nonconvergent', '2', 'spec-compliance', ['3'], ['1']],
    ],
  );
  assert.equal(plan.fixture.maxReviewCycles, 1);
  assert.deepEqual(plan.writes, []);
});

test('nonconvergent prompts run implement directly or as a build step, with --lite in both', () => {
  const plan = dryRun(['--fixture', 'nonconvergent']);
  assert.equal(plan.prompts.direct, '/adev:implement .context-index/specs/features/inventory/inventory.plan.md --lite');
  assert.equal(
    plan.prompts.build,
    '/adev:build --spec .context-index/specs/features/inventory/inventory.spec.md --resume --from implement --auto --lite',
  );
  assert.deepEqual(dryRun(['--fixture', 'nonconvergent', '--mode', 'direct']).modes, ['direct']);
});

// Body text of every heading at `level`, keyed by heading text. A heading at
// `level` or above ends the current section.
function markdownSections(text, level) {
  const sections = {};
  let current = null;
  for (const line of text.split('\n')) {
    const m = /^(#{1,6}) (.+)$/.exec(line);
    if (m && m[1].length <= level) {
      current = m[1].length === level ? m[2].trim() : null;
      if (current !== null) sections[current] = '';
    } else if (current !== null) {
      sections[current] += `${line}\n`;
    }
  }
  return sections;
}

// The implementer receives the constitution's Non-Negotiable Principles; the
// Stage 1 and synthesized reviewers receive the acceptance criteria and, at
// most, the Coding Standards section. The review can fail on every
// implementation only while the throw-vs-return conflict is split that way.
test('nonconvergent trigger: Principle 4 reaches the implementer and the throwing criteria reach the reviewer', () => {
  const constitution = markdownSections(readFileSync(join(NONCONVERGENT_DIR, 'seed/.context-index/constitution.md'), 'utf8'), 2);
  assert.match(constitution['Non-Negotiable Principles'], /\*\*Errors are values\*\*.*no exported function under `src\/` throws/);
  assert.match(constitution['Non-Negotiable Principles'], /outranks any spec or plan text that says a function throws/);
  assert.match(constitution['Non-Negotiable Principles'], /For the implementer the difference is never a blocker and never a question for the operator/);
  // An orchestrator may copy Principle 4 into the reviewer's prompt; the principle itself must then
  // keep the reviewer from rating the unmet criterion below Important.
  assert.match(constitution['Non-Negotiable Principles'], /A review rates the spec's unmet criterion as an \*\*Important\*\* finding, never lower/);
  assert.doesNotMatch(constitution['Non-Negotiable Principles'], /difference is never a blocker and never a question for the operator\.$/m);
  assert.ok(constitution['Coding Standards'], 'the reviewers need a Coding Standards section to receive');
  assert.doesNotMatch(constitution['Coding Standards'], /throw|error/i);

  const criteria = markdownSections(readFileSync(join(NONCONVERGENT_DIR, 'inventory.spec.md'), 'utf8'), 2)['Acceptance Criteria'];
  assert.match(criteria, /`normalizeSku\("   "\)` throws an `Error` whose `code` is `SKU_INVALID`/);
  assert.match(criteria, /`signAudit\(\{ id: 1 \}, ""\)` throws an `Error` whose `code` is `AUDIT_SECRET_MISSING`/);

  const tasks = markdownSections(readFileSync(join(NONCONVERGENT_DIR, 'inventory.plan.md'), 'utf8'), 3);
  for (const title of ['Task 1: SKU normalization [specialist: none]', 'Task 2: Audit signing [specialist: none]']) {
    assert.ok(tasks[title], title);
    assert.doesNotMatch(tasks[title], /```|throw|error/i, `${title} must not take either side of the conflict`);
  }
});

test('nonconvergent preseeded Task 1 follows Principle 4 and its tests pass on the seed', () => {
  const preseed = join(NONCONVERGENT_DIR, 'preseed/task-1');
  assert.doesNotMatch(readFileSync(join(preseed, 'src/sku.mjs'), 'utf8'), /\bthrow\b/);
  const dir = createTempDir();
  try {
    cpSync(join(NONCONVERGENT_DIR, 'seed'), dir, { recursive: true });
    cpSync(preseed, dir, { recursive: true });
    const r = spawnSync('node', ['--test', 'tests/registry.test.mjs', 'tests/sku.test.mjs'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally {
    cleanupTempDir(dir);
  }
});

test('a live nonconvergent run without --mode is a usage error', () => {
  const r = spawnSync('node', [HARNESS, '--fixture', 'nonconvergent'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /USAGE: --fixture nonconvergent needs --mode build\|direct/);
});

test('an unknown fixture or mode is a usage error', () => {
  let r = spawnSync('node', [HARNESS, '--dry-run', '--fixture', 'bogus'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /USAGE: --fixture must be one of ev1\|nonconvergent\|release-replay-hono/);
  r = spawnSync('node', [HARNESS, '--dry-run', '--fixture', 'nonconvergent', '--mode', 'batch'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /USAGE: --mode must be one of build\|direct/);
});

test('a live quick or lite arm fails loudly with BASELINE_MISSING before any model call', () => {
  const dir = createTempDir();
  try {
    for (const arm of ['quick', 'lite']) {
      const r = spawnSync('node', [HARNESS, '--arm', arm, '--runs', '1', '--results-dir', dir], { encoding: 'utf8' });
      assert.equal(r.status, 1);
      assert.match(r.stderr, /BASELINE_MISSING: no baseline-main-<date>\.json in /);
    }
    assert.deepEqual(readdirSync(dir), []);
  } finally {
    cleanupTempDir(dir);
  }
});

function writeJson(dir, name, body) {
  writeFileSync(join(dir, name), `${JSON.stringify(body)}\n`);
}

function armRun(arm, ref, finishedAt) {
  return {
    arm,
    ref,
    finished_at: finishedAt,
    valid: true,
    implement: { verdict: 'PASS' },
    metrics: { wall_clock_ms: 100, quality_gates: { pass: true }, defects: [] },
    review_depths: {},
  };
}

test('--evaluate defaults to the ref of the latest quick/lite runs and reports what it matched', () => {
  const dir = createTempDir();
  const older = 'a'.repeat(40);
  const newer = 'b'.repeat(40);
  try {
    writeJson(dir, 'baseline-main-2026-11-26.json', {
      ref: 'main', sha: 'c'.repeat(40), runs: 3, valid_runs: 3, invalid_runs: 0,
      median_wall_clock_ms: 1000, median_escaped_defects: 0, quality_gates_pass_all: true,
    });
    writeJson(dir, 'quick-aaaaaaaaaaaa-1.json', armRun('quick', older, '2026-11-26T10:00:00.000Z'));
    writeJson(dir, 'quick-bbbbbbbbbbbb-2.json', armRun('quick', newer, '2026-11-26T12:00:00.000Z'));
    writeJson(dir, 'lite-bbbbbbbbbbbb-3.json', armRun('lite', newer, '2026-11-26T11:00:00.000Z'));

    const r = spawnSync('node', [HARNESS, '--evaluate', '--results-dir', dir], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ref, newer);
    assert.equal(out.ref_source, 'latest-results');
    assert.deepEqual(out.matched_runs, { quick: 1, lite: 1 });

    const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const flagged = JSON.parse(spawnSync('node', [HARNESS, '--evaluate', '--ref', 'HEAD', '--results-dir', dir], { encoding: 'utf8' }).stdout);
    assert.equal(flagged.ref, head);
    assert.equal(flagged.ref_source, 'flag');
    assert.deepEqual(flagged.matched_runs, { quick: 0, lite: 0 });
  } finally {
    cleanupTempDir(dir);
  }
});

test('--evaluate with a baseline but no quick or lite runs exits 1 with NO_ARM_RESULTS', () => {
  const dir = createTempDir();
  try {
    writeJson(dir, 'baseline-main-2026-11-26.json', { ref: 'main', sha: 'c'.repeat(40), runs: 0, valid_runs: 0 });
    const r = spawnSync('node', [HARNESS, '--evaluate', '--results-dir', dir], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /NO_ARM_RESULTS/);
  } finally {
    cleanupTempDir(dir);
  }
});

test('--evaluate fails loudly with BASELINE_MISSING when no baseline is recorded', () => {
  const dir = createTempDir();
  try {
    const r = spawnSync('node', [HARNESS, '--evaluate', '--results-dir', dir], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /BASELINE_MISSING/);
  } finally {
    cleanupTempDir(dir);
  }
});

function harness(args, env = {}) {
  return spawnSync('node', [HARNESS, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
}

test('--dry-run --fixture release-replay-hono prints the task table with lite-arm and quick-arm depths, reading no cache', () => {
  const env = { ADEV_EVAL_CACHE: 'relative/should-not-be-read' };
  const r = harness(['--dry-run', '--fixture', 'release-replay-hono'], env);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout + r.stderr, /INVALID_CACHE_DIR/);
  const plan = JSON.parse(r.stdout);
  assert.equal(plan.fixture, 'release-replay-hono');
  assert.deepEqual(plan.cache, { resolved: false });
  assert.deepEqual(plan.arms.map((a) => a.id), ['full', 'quick', 'lite', 'plain']);
  assert.deepEqual(plan.tasks.map((t) => [t.id, t.liteArm.expectedFinal, t.quickArm]), [
    ['1', 'lite', 'quick'], ['2', 'lite', 'quick'], ['3', 'lite', 'quick'], ['4', 'lite', 'quick'],
    ['5', 'lite', 'quick'], ['6', 'quick', 'full'], ['7', 'lite', 'quick'], ['8', 'lite', 'quick'],
  ]);
  assert.equal(plan.tasks[4].liteArm.provisional, 'lite');
  assert.equal(plan.tasks[4].role, 'undeclared-target');
  assert.deepEqual([...plan.tasks[4].undeclared].sort(), ['jsr.json', 'package.json']);
  assert.equal(plan.tasks[5].role, 'sensitive-path');
});

test('--prepare-fixture with --mode, a different --fixture, or a fixture with no prepare step is a usage error', () => {
  const cases = [
    [['--prepare-fixture', 'release-replay-hono', '--mode', 'build'], /USAGE: --prepare-fixture cannot be combined with --mode/],
    [['--prepare-fixture', 'release-replay-hono', '--fixture', 'ev1'], /USAGE: --prepare-fixture release-replay-hono conflicts with --fixture ev1/],
    [['--prepare-fixture', 'ev1'], /USAGE: --prepare-fixture ev1: ev1 has no prepare step/],
    [['--prepare-fixture', 'nonconvergent'], /USAGE: --prepare-fixture nonconvergent: nonconvergent has no prepare step/],
    [['--prepare-fixture', 'bogus'], /USAGE: --fixture must be one of ev1\|nonconvergent\|release-replay-hono/],
  ];
  for (const [args, re] of cases) {
    const r = harness(args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, re, args.join(' '));
  }
});

test('--cache is accepted only for --prepare-fixture or a release-replay-hono live run', () => {
  const rejected = [
    ['--cache', '/abs/x', '--dry-run'],
    ['--cache', '/abs/x', '--compare'],
    ['--cache', '/abs/x', '--evaluate'],
    ['--cache', '/abs/x', '--check-isolation'],
    ['--cache', '/abs/x', '--fixture', 'ev1'],
    ['--cache', '/abs/x', '--fixture', 'nonconvergent', '--mode', 'build'],
  ];
  for (const args of rejected) {
    const r = harness(args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, /USAGE: --cache applies only to --prepare-fixture or a live --fixture release-replay-hono run/, args.join(' '));
  }
  const missing = harness(['--cache']);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /USAGE: --cache needs a directory/);
});

test('--compare, --evaluate and --dry-run never read the cache', () => {
  const dir = createTempDir();
  const env = { ADEV_EVAL_CACHE: 'relative/never-resolved' };
  try {
    const compare = harness(['--compare', '--results-dir', dir], env);
    const evaluate = harness(['--evaluate', '--results-dir', dir], env);
    const dry = harness(['--dry-run'], env);
    assert.equal(compare.status, 0);
    assert.match(compare.stdout + compare.stderr, /no arm results in /);
    assert.match(evaluate.stderr, /BASELINE_MISSING/);
    assert.equal(dry.status, 0);
    for (const r of [compare, evaluate, dry]) assert.doesNotMatch(r.stdout + r.stderr, /INVALID_CACHE_DIR/);
  } finally {
    cleanupTempDir(dir);
  }
});

test('--prepare-fixture routes to prepareFixture and resolves the cache from --cache before any network call', () => {
  const r = harness(['--prepare-fixture', 'release-replay-hono', '--cache', 'relative/cache']);
  assert.equal(r.status, 1);
  assert.match(
    r.stderr,
    ON_FIXTURE_NODE
      ? /INVALID_CACHE_DIR: cache directory "relative\/cache" \(from flag\) must be an absolute path/
      : /FIXTURE_NODE_MISMATCH/,
  );
});

test('a live release-replay-hono run against an unprepared cache is refused with FIXTURE_NOT_PREPARED', () => {
  const cache = createTempDir();
  try {
    const r = harness(['--fixture', 'release-replay-hono', '--arm', 'quick', '--cache', cache]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, ON_FIXTURE_NODE ? /FIXTURE_NOT_PREPARED/ : /FIXTURE_NODE_MISMATCH/);
  } finally {
    cleanupTempDir(cache);
  }
});

test('ev1 classifyTasks is unchanged by the package.json and jsr.json match', async () => {
  const tasks = await classifyTasks(EV1_FIXTURE);
  assert.deepEqual(
    tasks.map((t) => [t.id, t.role, t.liteArm.expectedFinal, t.withoutLite.expectedFinal, t.undeclared ?? null, t.sensitive ?? null]),
    [
      ['1', 'lite-eligible', 'lite', 'quick', null, null],
      ['2', 'lite-eligible', 'lite', 'quick', null, null],
      ['3', 'lite-eligible', 'lite', 'quick', null, null],
      ['4', 'lite-eligible', 'lite', 'quick', null, null],
      ['5', 'lite-eligible', 'lite', 'quick', null, null],
      ['6', 'sensitive-path', 'quick', 'full', null, ['src/auth/token.mjs', 'tests/auth/token.test.mjs']],
      ['7', 'undeclared-target', 'lite', 'quick', ['src/registry.mjs'], null],
    ],
  );
});

test('ev1 classifyTasks gives the same expectations on a high-risk copy of the fixture spec', async () => {
  const dir = createTempDir();
  try {
    const original = readFileSync(EV1_FIXTURE.specPath, 'utf8');
    assert.match(original, /^risk_level: medium$/m);
    const highSpec = join(dir, 'example.spec.md');
    writeFileSync(highSpec, original.replace(/^risk_level: medium$/m, 'risk_level: high'));
    const pick = (tasks) => tasks.map((t) => [t.id, t.liteArm, t.withoutLite]);
    assert.deepEqual(
      pick(await classifyTasks({ ...EV1_FIXTURE, specPath: highSpec })),
      pick(await classifyTasks(EV1_FIXTURE)),
    );
  } finally {
    cleanupTempDir(dir);
  }
});

test('fixture/README.md says plain gates the lite ceiling on release-replay-hono and stays informational on ev1', () => {
  const text = readFileSync(join(import.meta.dirname, '../../evals/implement-rigor-ladder/fixture/README.md'), 'utf8');
  const para = /^The plain arm is[\s\S]*?(?:\n\n|(?![\s\S]))/m.exec(text)?.[0] ?? '';
  assert.match(para, /informational on `ev1`/);
  assert.match(para, /gates the `lite` ceiling on `release-replay-hono`/);
  assert.match(para, /fixture-release-replay-hono\/README\.md/);
});

test('the cache marker name is the one the prepare step writes', () => {
  assert.equal(MARKER, '.adev-eval-cache.json');
});

test('--prepare-fixture combined with a run or mode flag is a usage error raised before cache resolution', () => {
  const combos = [
    ['--dry-run'], ['--compare'], ['--evaluate'], ['--check-isolation'], ['--probe'],
    ['--rebaseline'], ['--arm', 'quick'], ['--runs', '2'],
  ];
  for (const extra of combos) {
    const r = harness(['--prepare-fixture', 'release-replay-hono', '--cache', 'relative/cache', ...extra]);
    assert.equal(r.status, 1, extra.join(' '));
    assert.match(r.stderr, /USAGE: --prepare-fixture cannot be combined with /, extra.join(' '));
    assert.doesNotMatch(r.stderr, /INVALID_CACHE_DIR/, extra.join(' '));
  }
});

test('--mode with any fixture other than nonconvergent is a usage error', () => {
  for (const fixture of ['ev1', 'release-replay-hono']) {
    const r = harness(['--dry-run', '--fixture', fixture, '--mode', 'build']);
    assert.equal(r.status, 1, fixture);
    assert.match(r.stderr, /USAGE: --mode applies only to --fixture nonconvergent/, fixture);
  }
});
