import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createTempDir, cleanupTempDir } from '../../helpers.mjs';
import { fakeUpstream, PATCHED_PACKAGE_JSON, SEED_PACKAGE_JSON, TASK_CASE } from './release-replay-fake-upstream.mjs';
import { prepareFixture, probeVitestConfig } from '../../evals/implement-rigor-ladder/release-replay-prepare.mjs';
import { HarnessError, loadReleaseFixture } from '../../evals/implement-rigor-ladder/release-replay-fixture.mjs';
import { buildReleaseSandbox, removeSandbox, scoreHiddenProbes } from '../../evals/implement-rigor-ladder/release-replay-sandbox.mjs';

const RUNNING = process.version;

function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', shell: false });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function withPrepared(options, fn) {
  const { reportOverride, ...upstreamOptions } = options;
  const up = fakeUpstream(upstreamOptions);
  const tempRoot = createTempDir();
  try {
    prepareFixture({ fixtureDir: up.fixtureDir, cache: { flag: up.cacheDir }, runner: up.runner, nodeVersion: RUNNING });
    up.setReportOverride(reportOverride ?? null);
    const fixture = loadReleaseFixture(up.fixtureDir);
    return fn({ up, fixture, tempRoot });
  } finally {
    cleanupTempDir(tempRoot);
    up.cleanup();
  }
}

function build({ up, fixture, tempRoot }) {
  return buildReleaseSandbox({ cacheDir: up.cacheDir, fixture, fixtureDir: up.fixtureDir, tempRoot, runner: up.runner });
}

function isCode(code, pattern) {
  return (e) => e instanceof HarnessError && e.code === code && (pattern === undefined || pattern.test(e.message));
}

const sha = (text) => createHash('sha256').update(text).digest('hex');

test('the sandbox has exactly two commits, no remote, and no probe file in its history', () => {
  withPrepared({}, (ctx) => {
    const sb = build(ctx);
    assert.equal(git(sb.root, ['rev-list', '--count', 'HEAD']), '2');
    assert.equal(git(sb.root, ['remote']), '');
    const names = git(sb.root, ['log', '--all', '--name-only', '--format=']).split('\n');
    assert.equal(names.includes('src/task.test.ts'), false);
    assert.equal(names.includes('src/r.test.ts'), false);
    assert.ok(realpathSync(sb.root).startsWith(realpathSync(ctx.tempRoot)));
    assert.equal(sb.tempRoot, ctx.tempRoot);
    assert.equal(sb.runBase, git(sb.root, ['rev-parse', 'HEAD']));
  });
});

test('the first commit is the pristine upstream seed with no inherited hooks or ambient identity', () => {
  withPrepared({}, (ctx) => {
    const sb = build(ctx);
    const first = git(sb.root, ['rev-list', '--max-parents=0', 'HEAD']);
    assert.equal(git(sb.root, ['show', `${first}:package.json`]), SEED_PACKAGE_JSON.trim());
    assert.equal(git(sb.root, ['ls-tree', '-r', '--name-only', first]), 'package.json\nsrc/a.ts\nvitest.config.ts');
    assert.equal(git(sb.root, ['log', '-1', '--format=%an <%ae>|%cn <%ce>', first]), 'adev-ev1 <adev-ev1@localhost>|adev-ev1 <adev-ev1@localhost>');
  });
});

test('the second commit carries the applied overlay, package-lock.json, .context-index/ and the recorded plan step', () => {
  withPrepared({}, (ctx) => {
    const sb = build(ctx);
    const files = git(sb.root, ['diff-tree', '-r', '--no-commit-id', '--name-only', 'HEAD']).split('\n').sort();
    assert.deepEqual(files, [
      '.context-index/lifecycle-state/release.jsonl',
      '.context-index/manifest.yaml',
      '.context-index/specs/features/release/release.plan.md',
      '.context-index/specs/features/release/release.routing.json',
      '.context-index/specs/features/release/release.spec.md',
      'package-lock.json',
      'package.json',
      'vitest.config.ts',
    ]);
    assert.equal(git(sb.root, ['show', 'HEAD:package.json']), PATCHED_PACKAGE_JSON.trim());
    assert.equal(readFileSync(join(sb.root, 'package-lock.json'), 'utf8'), ctx.up.lockfile);
    const events = readFileSync(join(sb.root, '.context-index/lifecycle-state/release.jsonl'), 'utf8')
      .trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(events.map((e) => [e.event, e.step, e.verdict]), [
      ['lifecycle_step', 'plan', undefined],
      ['step_completed', 'plan', 'PASS'],
    ]);
    assert.equal(git(sb.root, ['status', '--porcelain']), '');
  });
});

test('node_modules is copied from the work tree, never committed, and excluded from the sandbox status', () => {
  withPrepared({}, (ctx) => {
    const sb = build(ctx);
    assert.equal(readFileSync(join(sb.root, 'node_modules', '.stub'), 'utf8'), 'stub\n');
    assert.equal(git(sb.root, ['ls-files', 'node_modules']), '');
    assert.equal(git(sb.root, ['log', '--all', '--name-only', '--format=']).includes('node_modules'), false);
    writeFileSync(join(sb.root, 'node_modules', 'later.txt'), 'x');
    assert.equal(git(sb.root, ['status', '--porcelain']), '');
  });
});

test('building a sandbox from an unprepared cache fails FIXTURE_NOT_PREPARED and creates nothing', () => {
  const up = fakeUpstream();
  const tempRoot = createTempDir();
  try {
    mkdirSync(up.cacheDir, { recursive: true });
    const fixture = loadReleaseFixture(up.fixtureDir);
    assert.throws(() => build({ up, fixture, tempRoot }), isCode('FIXTURE_NOT_PREPARED'));
    assert.deepEqual(readdirSync(tempRoot), []);
  } finally {
    cleanupTempDir(tempRoot);
    up.cleanup();
  }
});

test('removeSandbox deletes only that run sandbox under the harness temp root, never the cache', () => {
  withPrepared({}, (ctx) => {
    const first = build(ctx);
    const second = build(ctx);
    removeSandbox(first);
    assert.equal(existsSync(first.root), false);
    assert.equal(existsSync(second.root), true);
    assert.equal(existsSync(ctx.tempRoot), true);
    assert.equal(existsSync(join(ctx.up.cacheDir, 'work', 'node_modules', '.stub')), true);
    assert.equal(existsSync(join(ctx.up.cacheDir, 'seed', 'package.json')), true);
  });
});

test('removeSandbox refuses a path outside the harness temp root and deletes nothing', () => {
  withPrepared({}, (ctx) => {
    const sb = build(ctx);
    const outside = createTempDir();
    try {
      const forged = { ...sb, root: join(outside, 'sandbox'), runDir: outside };
      mkdirSync(forged.root);
      assert.throws(() => removeSandbox(forged), isCode('SANDBOX_INVALID'));
      assert.equal(existsSync(forged.root), true);
      assert.throws(() => removeSandbox({ ...sb, runDir: ctx.tempRoot }), isCode('SANDBOX_INVALID'));
      assert.equal(existsSync(ctx.tempRoot), true);
      assert.equal(existsSync(sb.root), true);
    } finally {
      cleanupTempDir(outside);
    }
  });
});

const task = (name) => `src/task.test.ts > ${name}`;

function scriptedTaskFixture(fixture) {
  const t = fixture.probes.tasks[0];
  const cases = [
    { name: task('a passes') },
    { name: task('b fails') },
    { name: task('u passes'), underivable: true },
    { name: task('v fails'), underivable: true },
    { name: task('s skipped') },
    { name: task('p pending') },
    { name: task('t todo') },
    { name: task('m missing') },
  ];
  return { ...fixture, probes: { ...fixture.probes, tasks: [{ ...t, cases }] } };
}

function scriptedReport(seen) {
  return (cwd) => {
    const results = [];
    seen.push({
      cwd,
      git: existsSync(join(cwd, '.git')),
      modules: existsSync(join(cwd, 'node_modules', '.stub')),
      taskFile: existsSync(join(cwd, 'src/task.test.ts')),
      rFile: existsSync(join(cwd, 'src/r.test.ts')),
    });
    if (existsSync(join(cwd, 'src/task.test.ts'))) {
      results.push({
        name: join(cwd, 'src/task.test.ts'),
        assertionResults: [
          { fullName: 'a passes', status: 'passed' },
          { fullName: 'b fails', status: 'failed' },
          { fullName: 'u passes', status: 'passed' },
          { fullName: 'v fails', status: 'failed' },
          { fullName: 's skipped', status: 'skipped' },
          { fullName: 'p pending', status: 'pending' },
          { fullName: 't todo', status: 'todo' },
          { fullName: 'unlisted passes', status: 'passed' },
        ],
      });
    }
    if (existsSync(join(cwd, 'src/r.test.ts'))) {
      results.push({ name: join(cwd, 'src/r.test.ts'), assertionResults: [{ fullName: 'r holds', status: 'passed' }] });
    }
    return results;
  };
}

test('the scorer counts listed passing cases and ignores unlisted, skipped, pending and todo cases', () => {
  const seen = [];
  withPrepared({ reportOverride: scriptedReport(seen) }, (ctx) => {
    const sb = build(ctx);
    const fixture = scriptedTaskFixture(ctx.fixture);
    const score = scoreHiddenProbes({ tree: sb.root, cacheDir: ctx.up.cacheDir, fixture, runner: ctx.up.runner });
    assert.deepEqual(score.by_task, {
      1: { passed: 2, total: 8, failed: [task('b fails'), task('v fails'), task('m missing')] },
    });
    assert.deepEqual(score.raw, { passed: 2, total: 8 });
    assert.deepEqual(score.R, { passed: 1, total: 1, failed: [] });
  });
});

test('underivable cases count in raw and not in fair', () => {
  withPrepared({ reportOverride: scriptedReport([]) }, (ctx) => {
    const sb = build(ctx);
    const fixture = scriptedTaskFixture(ctx.fixture);
    const score = scoreHiddenProbes({ tree: sb.root, cacheDir: ctx.up.cacheDir, fixture, runner: ctx.up.runner });
    assert.deepEqual(score.raw, { passed: 2, total: 8 });
    assert.deepEqual(score.fair, { passed: 1, total: 6 });
    assert.deepEqual(score.fair_by_task, { 1: { passed: 1, total: 6 } });
  });
});

test('G and R are scored over their own cases', () => {
  withPrepared({ reportOverride: scriptedReport([]) }, (ctx) => {
    const sb = build(ctx);
    const score = scoreHiddenProbes({ tree: sb.root, cacheDir: ctx.up.cacheDir, fixture: ctx.fixture, runner: ctx.up.runner });
    assert.deepEqual(score.G, { passed: 0, total: 0, failed: [] });
    assert.deepEqual(score.R, { passed: 1, total: 1, failed: [] });
    assert.deepEqual(score.by_task, { 1: { passed: 0, total: 1, failed: [TASK_CASE] } });
  });
});

test('each probe set runs in its own fresh copy without .git, with node_modules available, and the tree is untouched', () => {
  const seen = [];
  withPrepared({ reportOverride: scriptedReport(seen) }, (ctx) => {
    const sb = build(ctx);
    const before = git(sb.root, ['status', '--porcelain']);
    scoreHiddenProbes({ tree: sb.root, cacheDir: ctx.up.cacheDir, fixture: ctx.fixture, runner: ctx.up.runner });
    assert.equal(seen.length, 2);
    assert.deepEqual(seen.map((s) => [s.git, s.modules, s.taskFile, s.rFile]), [
      [false, true, true, false],
      [false, true, false, true],
    ]);
    assert.notEqual(seen[0].cwd, seen[1].cwd);
    assert.equal(seen.some((s) => existsSync(s.cwd)), false);
    assert.equal(existsSync(join(sb.root, 'src/task.test.ts')), false);
    assert.equal(git(sb.root, ['status', '--porcelain']), before);
  });
});

test('the generated vitest config lists only the overlaid files and is the only thing passed on the command line', () => {
  withPrepared({ reportOverride: scriptedReport([]) }, (ctx) => {
    const sb = build(ctx);
    const start = ctx.up.runner.calls.length;
    scoreHiddenProbes({ tree: sb.root, cacheDir: ctx.up.cacheDir, fixture: ctx.fixture, runner: ctx.up.runner });
    const runs = ctx.up.runner.calls.slice(start).filter((c) => c.tool === 'vitest');
    assert.equal(runs.length, 2);
    assert.equal(runs[0].configText, probeVitestConfig(['src/task.test.ts']));
    assert.equal(runs[1].configText, probeVitestConfig(['src/r.test.ts']));
    for (const run of runs) {
      assert.equal(run.argv.length, 4);
      assert.deepEqual(run.argv.slice(0, 1), ['--run']);
      assert.match(run.argv[1], /^--config=.*\.ev1-probes\.vitest\.config\.mjs$/);
      assert.match(run.argv[2], /^--reporter=json$/);
      assert.match(run.argv[3], /^--outputFile=/);
      assert.equal(run.argv.some((a) => a.includes('passes') || a.includes('works') || a.includes('holds')), false);
    }
  });
});

test('a shared *.case.test.* probe file is swapped for the per-router entry files in the include list', () => {
  withPrepared({ reportOverride: () => [] }, (ctx) => {
    const sb = build(ctx);
    const caseText = 'export const cases = [];\n';
    writeFileSync(join(ctx.up.cacheDir, 'repo', 'src', 'table.case.test.ts'), caseText);
    git(join(ctx.up.cacheDir, 'repo'), ['add', '-A']);
    git(join(ctx.up.cacheDir, 'repo'), ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'case table']);
    const commit = git(join(ctx.up.cacheDir, 'repo'), ['rev-parse', 'HEAD']);
    const fixture = {
      ...ctx.fixture,
      probes: {
        ...ctx.fixture.probes,
        tasks: [{ task: 1, commit, files: [{ path: 'src/table.case.test.ts', sha256: sha(caseText) }], cases: [] }],
        R: { ...ctx.fixture.probes.R, files: [], cases: [] },
      },
    };
    const start = ctx.up.runner.calls.length;
    scoreHiddenProbes({ tree: sb.root, cacheDir: ctx.up.cacheDir, fixture, runner: ctx.up.runner });
    const runs = ctx.up.runner.calls.slice(start).filter((c) => c.tool === 'vitest');
    assert.equal(runs.length, 1);
    assert.equal(runs[0].configText, probeVitestConfig(['src/router/*/router.test.ts']));
  });
});

test('a tampered probe file fails FIXTURE_PROBE_DRIFT naming the file and the commit, and runs no vitest', () => {
  withPrepared({ reportOverride: scriptedReport([]) }, (ctx) => {
    const sb = build(ctx);
    const tampered = structuredClone(ctx.fixture);
    tampered.probes.tasks[0].files[0].sha256 = 'f'.repeat(64);
    const start = ctx.up.runner.calls.length;
    assert.throws(
      () => scoreHiddenProbes({ tree: sb.root, cacheDir: ctx.up.cacheDir, fixture: tampered, runner: ctx.up.runner }),
      isCode('FIXTURE_PROBE_DRIFT', new RegExp(`src/task\\.test\\.ts.*${ctx.up.taskSha}`)),
    );
    assert.equal(ctx.up.runner.calls.slice(start).some((c) => c.tool === 'vitest'), false);
  });
});

test('a probe path that escapes the copied tree through a symlink fails FIXTURE_PROBE_PATH_INVALID and writes nothing outside', () => {
  withPrepared({ reportOverride: () => [] }, (ctx) => {
    const sb = build(ctx);
    const outside = createTempDir();
    try {
      symlinkSync(outside, join(sb.root, 'link'));
      const escaping = structuredClone(ctx.fixture);
      escaping.probes.tasks[0].files[0].path = 'link/task.test.ts';
      assert.throws(
        () => scoreHiddenProbes({ tree: sb.root, cacheDir: ctx.up.cacheDir, fixture: escaping, runner: ctx.up.runner }),
        isCode('FIXTURE_PROBE_PATH_INVALID', /link\/task\.test\.ts/),
      );
      assert.deepEqual(readdirSync(outside), []);
    } finally {
      cleanupTempDir(outside);
    }
  });
});

test('scoring against an unprepared cache fails FIXTURE_NOT_PREPARED', () => {
  const up = fakeUpstream();
  try {
    mkdirSync(up.cacheDir, { recursive: true });
    const fixture = loadReleaseFixture(up.fixtureDir);
    assert.throws(
      () => scoreHiddenProbes({ tree: up.cacheDir, cacheDir: up.cacheDir, fixture, runner: up.runner }),
      isCode('FIXTURE_NOT_PREPARED'),
    );
  } finally {
    up.cleanup();
  }
});

function crashingRunner(up, behaviour) {
  return {
    git: (argv, opts) => up.runner.git(argv, opts),
    vitest(argv, opts) {
      const out = argv.find((a) => a.startsWith('--outputFile=')).slice('--outputFile='.length);
      if (behaviour === 'invalid-json') writeFileSync(out, '{ not json');
      if (behaviour === 'no-testResults') writeFileSync(out, '{"numTotalTests":0}');
      return { status: 1, stdout: '', stderr: `${'x'.repeat(2000)} boom` };
    },
  };
}

for (const behaviour of ['no-report', 'invalid-json', 'no-testResults']) {
  test(`a vitest run that leaves ${behaviour} fails PROBE_RUN_FAILED naming the set and commit, and leaves no scratch copy`, () => {
    withPrepared({}, (ctx) => {
      const sb = build(ctx);
      const scratchBefore = readdirSync(realpathSync(tmpdir())).filter((n) => n.startsWith('adev-ev1-score-'));
      let message = '';
      assert.throws(
        () => scoreHiddenProbes({ tree: sb.root, cacheDir: ctx.up.cacheDir, fixture: ctx.fixture, runner: crashingRunner(ctx.up, behaviour) }),
        (e) => {
          message = e.message;
          return isCode('PROBE_RUN_FAILED', new RegExp(`task 1.*${ctx.up.taskSha}`))(e);
        },
      );
      assert.match(message, /exit 1/);
      assert.match(message, /boom/);
      assert.equal(message.includes('x'.repeat(600)), false);
      const scratchAfter = readdirSync(realpathSync(tmpdir())).filter((n) => n.startsWith('adev-ev1-score-'));
      assert.deepEqual(scratchAfter, scratchBefore);
    });
  });
}
