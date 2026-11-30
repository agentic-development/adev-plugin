import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { symlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { createTempDir, cleanupTempDir } from '../../helpers.mjs';
import {
  fakeUpstream,
  FAKE_REPOSITORY,
  TASK_CASE,
  R_CASE,
  SEED_PACKAGE_JSON,
  PATCHED_PACKAGE_JSON,
  SEED_VITEST_CONFIG,
  PATCHED_VITEST_CONFIG,
} from './release-replay-fake-upstream.mjs';
import { prepareFixture, overlayProbeFiles, probeIncludeList } from '../../evals/implement-rigor-ladder/release-replay-prepare.mjs';
import {
  HarnessError,
  loadReleaseFixture,
  checkPrepared,
  MARKER,
} from '../../evals/implement-rigor-ladder/release-replay-fixture.mjs';

const RUNNING = process.version;
const RUNNING_MAJOR = Number.parseInt(RUNNING.slice(1), 10);

function withUpstream(options, fn) {
  const up = fakeUpstream(options);
  try {
    return fn(up);
  } finally {
    up.cleanup();
  }
}

function prepare(up, over = {}) {
  return prepareFixture({
    fixtureDir: up.fixtureDir,
    cache: { flag: up.cacheDir },
    runner: up.runner,
    nodeVersion: RUNNING,
    ...over,
  });
}

function readMarker(dir) {
  return JSON.parse(readFileSync(join(dir, MARKER), 'utf8'));
}

function check(up, dir = up.cacheDir) {
  return checkPrepared({ dir, fixture: loadReleaseFixture(up.fixtureDir), nodeVersion: RUNNING });
}

function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', shell: false });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function callsOf(up, tool) {
  return up.runner.calls.filter((c) => c.tool === tool);
}

function isCode(code, messagePattern) {
  return (e) => {
    assert.ok(e instanceof HarnessError, `expected HarnessError, got ${e}`);
    assert.equal(e.code, code);
    if (messagePattern) assert.match(e.message, messagePattern);
    return true;
  };
}

test('prepare with a non-default --cache directory, then a run-time check against that same directory, finds the cache', () => {
  withUpstream({}, (up) => {
    const result = prepare(up);
    assert.equal(result.dir, up.cacheDir);
    assert.equal(result.noop, false);
    assert.equal(check(up).dir, up.cacheDir);

    const marker = readMarker(up.cacheDir);
    assert.deepEqual(Object.keys(marker).sort(), ['fixture', 'lockfile_sha256', 'node_major', 'prepared_at', 'seed_sha', 'state']);
    assert.equal(marker.state, 'ready');
    assert.equal(marker.fixture, 'release-replay-hono');
    assert.equal(marker.seed_sha, up.seedSha);
    assert.equal(marker.node_major, RUNNING_MAJOR);
    assert.equal(marker.lockfile_sha256, loadReleaseFixture(up.fixtureDir).lockfile_sha256);
    assert.equal(new Date(marker.prepared_at).toISOString(), marker.prepared_at);
  });
});

test('the clone source is the fixture repository URL, passed after the -- separator into <cache>/repo', () => {
  withUpstream({}, (up) => {
    prepare(up);
    const clones = callsOf(up, 'git').filter((c) => c.argv[0] === 'clone');
    assert.equal(clones.length, 1);
    assert.deepEqual(clones[0].argv, ['clone', '--', FAKE_REPOSITORY, join(up.cacheDir, 'repo')]);
  });
});

test('prepare with ADEV_EVAL_CACHE and no flag prepares that directory, and a run-time check against it succeeds', () => {
  withUpstream({}, (up) => {
    const result = prepare(up, { cache: { env: { ADEV_EVAL_CACHE: up.cacheDir } } });
    assert.equal(result.dir, up.cacheDir);
    assert.equal(check(up).dir, up.cacheDir);
  });
});

test('when both --cache and ADEV_EVAL_CACHE are set, the flag directory is prepared and the variable directory is not touched', () => {
  withUpstream({}, (up) => {
    const other = join(up.cacheDir, '..', 'env-cache');
    const result = prepare(up, { cache: { flag: up.cacheDir, env: { ADEV_EVAL_CACHE: other } } });
    assert.equal(result.dir, up.cacheDir);
    assert.equal(existsSync(other), false);
    assert.equal(check(up).dir, up.cacheDir);
  });
});

test('a second prepare of a ready, matching cache is a no-op: no runner call and a byte-identical marker', () => {
  withUpstream({}, (up) => {
    prepare(up);
    const before = readFileSync(join(up.cacheDir, MARKER), 'utf8');
    const callCount = up.runner.calls.length;
    const result = prepare(up);
    assert.equal(result.noop, true);
    assert.equal(result.dir, up.cacheDir);
    assert.equal(up.runner.calls.length, callCount);
    assert.equal(readFileSync(join(up.cacheDir, MARKER), 'utf8'), before);
  });
});

test('a non-empty cache directory with no marker fails INVALID_CACHE_DIR, deletes nothing and starts no subprocess', () => {
  withUpstream({}, (up) => {
    mkdirSync(up.cacheDir, { recursive: true });
    writeFileSync(join(up.cacheDir, 'keep.txt'), 'precious\n');
    assert.throws(() => prepare(up), isCode('INVALID_CACHE_DIR'));
    assert.equal(readFileSync(join(up.cacheDir, 'keep.txt'), 'utf8'), 'precious\n');
    assert.deepEqual(readdirSync(up.cacheDir), ['keep.txt']);
    assert.deepEqual(up.runner.calls, []);
  });
});

test('an empty existing cache directory is accepted', () => {
  withUpstream({}, (up) => {
    mkdirSync(up.cacheDir, { recursive: true });
    assert.equal(prepare(up).noop, false);
    assert.equal(check(up).dir, up.cacheDir);
  });
});

test('a lockfile whose SHA-256 differs from fixture.json fails FIXTURE_LOCKFILE_MISMATCH before install, with no npm call', () => {
  withUpstream({ tamperedLockfile: true }, (up) => {
    assert.throws(() => prepare(up), (e) => isCode('FIXTURE_LOCKFILE_MISMATCH')(e) && e.check === 'before-install');
    assert.deepEqual(callsOf(up, 'npm'), []);
    assert.equal(callsOf(up, 'vitest').length, 0);
    assert.notEqual(readMarker(up.cacheDir).state, 'ready');
  });
});

test('the pre-install lockfile mismatch message does not claim it happened after npm ci', () => {
  withUpstream({ tamperedLockfile: true }, (up) => {
    assert.throws(() => prepare(up), (e) => e.code === 'FIXTURE_LOCKFILE_MISMATCH' && e.check === 'before-install' && !/after npm ci/.test(e.message));
  });
});

test('an npm ci that rewrites the lockfile fails FIXTURE_LOCKFILE_MISMATCH naming "after npm ci" and writes no ready marker', () => {
  withUpstream({ npmMutatesLockfile: true }, (up) => {
    assert.throws(() => prepare(up), (e) => isCode('FIXTURE_LOCKFILE_MISMATCH', /after npm ci/)(e) && e.check === 'after-install');
    assert.equal(readMarker(up.cacheDir).state, 'preparing');
    assert.throws(() => check(up), isCode('FIXTURE_NOT_PREPARED'));
    assert.equal(callsOf(up, 'vitest').length, 0);
  });
});

test('an overlay.patch that does not apply fails FIXTURE_PATCH_FAILED and leaves the seed and work trees unchanged', () => {
  withUpstream({ brokenPatch: true }, (up) => {
    assert.throws(() => prepare(up), isCode('FIXTURE_PATCH_FAILED'));
    for (const tree of ['seed', 'work']) {
      const dir = join(up.cacheDir, tree);
      assert.equal(git(dir, ['rev-parse', 'HEAD']), up.seedSha);
      assert.equal(git(dir, ['status', '--porcelain']), '');
      assert.equal(readFileSync(join(dir, 'package.json'), 'utf8'), SEED_PACKAGE_JSON);
      assert.equal(readFileSync(join(dir, 'vitest.config.ts'), 'utf8'), SEED_VITEST_CONFIG);
    }
    assert.deepEqual(callsOf(up, 'npm'), []);
    assert.notEqual(readMarker(up.cacheDir).state, 'ready');
  });
});

for (const [label, repository, cloneUrl] of [
  ['http:', 'http://example.invalid/fake.git', undefined],
  ['file:', 'file:///tmp/upstream.git', undefined],
  ['scp-style', 'git@example.invalid:fake.git', undefined],
  ['different from the fixture repository', FAKE_REPOSITORY, 'https://example.invalid/other.git'],
]) {
  test(`a clone URL that is ${label} is refused before any git process starts and before the cache is touched`, () => {
    withUpstream({ repository }, (up) => {
      assert.throws(() => prepare(up, cloneUrl === undefined ? {} : { cloneUrl }), isCode('FIXTURE_INVALID', /clone URL/));
      assert.deepEqual(callsOf(up, 'git'), []);
      assert.deepEqual(up.runner.calls, []);
      assert.equal(existsSync(up.cacheDir), false);
    });
  });
}

test('a node_major mismatch fails FIXTURE_NODE_MISMATCH before anything is written or any subprocess starts', () => {
  withUpstream({}, (up) => {
    assert.throws(() => prepare(up, { nodeVersion: `v${RUNNING_MAJOR + 1}.0.0` }), isCode('FIXTURE_NODE_MISMATCH'));
    assert.deepEqual(up.runner.calls, []);
    assert.equal(existsSync(up.cacheDir), false);
  });
});

test('the marker is written first as {fixture, seed_sha, state: preparing} before any git call, then replaced atomically with ready', () => {
  withUpstream({}, (up) => {
    const seen = [];
    const spy = {
      ...up.runner,
      git(argv, opts) {
        if (seen.length === 0) seen.push(readMarker(up.cacheDir));
        return up.runner.git(argv, opts);
      },
    };
    prepare(up, { runner: spy });
    assert.deepEqual(seen, [{ fixture: 'release-replay-hono', seed_sha: up.seedSha, state: 'preparing' }]);
    assert.equal(readMarker(up.cacheDir).state, 'ready');
    assert.deepEqual(readdirSync(up.cacheDir).sort(), [MARKER, 'repo', 'seed', 'work']);
  });
});

test('an interrupted prepare leaves a preparing marker, and the next prepare fails INVALID_CACHE_DIR interrupted-prepare naming the marker directory, deleting nothing', () => {
  withUpstream({ npmThrows: true }, (up) => {
    assert.throws(() => prepare(up), /fake npm failure/);
    assert.equal(readMarker(up.cacheDir).state, 'preparing');
    const callCount = up.runner.calls.length;
    const entries = readdirSync(up.cacheDir).sort();
    assert.throws(
      () => prepare(up),
      (e) => isCode('INVALID_CACHE_DIR', /interrupted-prepare/)(e) && e.message.includes(up.cacheDir) && /delete/i.test(e.message),
    );
    assert.equal(up.runner.calls.length, callCount);
    assert.deepEqual(readdirSync(up.cacheDir).sort(), entries);
    assert.throws(() => check(up), isCode('FIXTURE_NOT_PREPARED'));
  });
});

test('a ready marker that names another seed_sha or another fixture fails INVALID_CACHE_DIR stale-marker, deleting nothing', () => {
  withUpstream({}, (up) => {
    prepare(up);
    const good = readMarker(up.cacheDir);
    for (const stale of [{ ...good, seed_sha: '0'.repeat(40) }, { ...good, fixture: 'some-other-fixture' }]) {
      writeFileSync(join(up.cacheDir, MARKER), JSON.stringify(stale));
      const callCount = up.runner.calls.length;
      assert.throws(
        () => prepare(up),
        (e) => isCode('INVALID_CACHE_DIR', /stale-marker/)(e) && e.message.includes(up.cacheDir),
      );
      assert.equal(up.runner.calls.length, callCount);
      assert.deepEqual(readdirSync(up.cacheDir).sort(), [MARKER, 'repo', 'seed', 'work']);
      assert.deepEqual(readMarker(up.cacheDir), stale);
    }
  });
});

test('calibration fails FIXTURE_INVALID "seed suite failed" when the seed suite does not pass, and writes no ready marker', () => {
  withUpstream({ seedSuitePasses: false }, (up) => {
    assert.throws(() => prepare(up), isCode('FIXTURE_INVALID', /seed suite failed/));
    assert.equal(readMarker(up.cacheDir).state, 'preparing');
  });
});

test('calibration fails FIXTURE_INVALID naming a task case that passes on the seed, and writes no ready marker', () => {
  withUpstream({ taskPassesOnSeed: true }, (up) => {
    assert.throws(() => prepare(up), isCode('FIXTURE_INVALID', new RegExp(`task case passes on the seed: ${TASK_CASE}`)));
    assert.equal(readMarker(up.cacheDir).state, 'preparing');
  });
});

test('calibration fails FIXTURE_INVALID naming an R case that fails on the seed, and writes no ready marker', () => {
  withUpstream({ rFailsOnSeed: true }, (up) => {
    assert.throws(() => prepare(up), isCode('FIXTURE_INVALID', new RegExp(`R case fails on the seed: ${R_CASE}`)));
    assert.equal(readMarker(up.cacheDir).state, 'preparing');
  });
});

test('a task case absent from the vitest report (probe file cannot load on the seed) counts as failing, so calibration passes', () => {
  withUpstream({ taskCaseAbsent: true }, (up) => {
    assert.equal(prepare(up).noop, false);
    assert.equal(check(up).dir, up.cacheDir);
  });
});

test('calibration runs vitest only in <cache>/work and never passes a case name on a command line', () => {
  withUpstream({}, (up) => {
    prepare(up);
    const runs = callsOf(up, 'vitest');
    assert.ok(runs.length >= 3, `expected the seed suite plus the task and R probe runs, got ${runs.length}`);
    for (const run of runs) {
      assert.equal(run.cwd, join(up.cacheDir, 'work'));
      assert.ok(run.argv.some((a) => a.startsWith('--outputFile=')));
      assert.ok(run.argv.includes('--reporter=json'));
      assert.ok(!run.argv.some((a) => a.includes('task works') || a.includes('r holds')));
    }
    for (const flag of ['--run', '--project', 'main', '--coverage.enabled=false']) {
      assert.ok(runs[0].argv.includes(flag), `seed suite call lacks ${flag}`);
    }
  });
});

test('a probe file whose SHA-256 differs from probes.json fails FIXTURE_PROBE_DRIFT naming the file and commit, with no ready marker', () => {
  withUpstream({}, (up) => {
    const path = join(up.fixtureDir, 'probes.json');
    const probes = JSON.parse(readFileSync(path, 'utf8'));
    probes.tasks[0].files[0].sha256 = '0'.repeat(64);
    writeFileSync(path, JSON.stringify(probes));
    assert.throws(() => prepare(up), isCode('FIXTURE_PROBE_DRIFT', new RegExp(`src/task.test.ts.*${up.taskSha}`)));
    assert.equal(readMarker(up.cacheDir).state, 'preparing');
  });
});

test('the cache layout is pinned: repo is the clone, seed stays pristine at seed_sha, work carries the overlay, the lockfile and node_modules', () => {
  withUpstream({}, (up) => {
    prepare(up);
    assert.ok(existsSync(join(up.cacheDir, 'repo', '.git')));

    const seed = join(up.cacheDir, 'seed');
    assert.equal(git(seed, ['rev-parse', 'HEAD']), up.seedSha);
    assert.equal(git(seed, ['status', '--porcelain']), '');
    assert.equal(readFileSync(join(seed, 'package.json'), 'utf8'), SEED_PACKAGE_JSON);
    assert.equal(readFileSync(join(seed, 'vitest.config.ts'), 'utf8'), SEED_VITEST_CONFIG);
    assert.equal(existsSync(join(seed, 'node_modules')), false);

    const work = join(up.cacheDir, 'work');
    assert.equal(git(work, ['rev-parse', 'HEAD']), up.seedSha);
    assert.equal(readFileSync(join(work, 'package.json'), 'utf8'), PATCHED_PACKAGE_JSON);
    assert.equal(readFileSync(join(work, 'vitest.config.ts'), 'utf8'), PATCHED_VITEST_CONFIG);
    assert.equal(up.readLockfileAt(work), up.lockfile);
    assert.ok(existsSync(join(work, 'node_modules', '.stub')));
    for (const tree of [seed, work]) {
      assert.equal(existsSync(join(tree, 'src/task.test.ts')), false);
      assert.equal(existsSync(join(tree, 'src/r.test.ts')), false);
    }

    const npm = callsOf(up, 'npm');
    assert.deepEqual(npm.map((c) => ({ argv: c.argv, cwd: c.cwd })), [
      { argv: ['ci', '--ignore-scripts', '--legacy-peer-deps'], cwd: work },
    ]);
  });
});

test('every git argv that carries a pinned SHA resolves it with --verify --end-of-options and the ^{commit} peel', () => {
  withUpstream({}, (up) => {
    prepare(up);
    const parses = callsOf(up, 'git').filter((c) => c.argv[0] === 'rev-parse');
    const resolved = parses.map((c) => c.argv[c.argv.length - 1]).sort();
    const expected = [up.seedSha, up.rSha, up.taskSha].map((s) => `${s}^{commit}`);
    for (const want of new Set(expected)) assert.ok(resolved.includes(want), `no rev-parse for ${want}`);
    for (const c of parses) {
      assert.deepEqual(c.argv.slice(0, 3), ['rev-parse', '--verify', '--end-of-options']);
    }
  });
});

test('a scratch directory created for calibration does not outlive prepare', () => {
  const tmp = createTempDir();
  try {
    withUpstream({}, (up) => {
      prepare(up, { cache: { flag: join(tmp, 'cache') } });
      assert.deepEqual(readdirSync(join(tmp, 'cache')).sort(), [MARKER, 'repo', 'seed', 'work']);
    });
  } finally {
    cleanupTempDir(tmp);
  }
});

test('the generated calibration config carries hono\'s globals, automatic JSX runtime and the include list, exactly', () => {
  withUpstream({}, (up) => {
    prepare(up);
    const configs = callsOf(up, 'vitest').filter((c) => c.configText !== undefined).map((c) => c.configText);
    assert.equal(configs.length, 2);
    const expected = (include) =>
      `export default { oxc: { jsx: { runtime: 'automatic', importSource: './src/jsx' } }, test: { globals: true, include: ${JSON.stringify(include)}, watch: false } };\n`;
    assert.deepEqual(configs, [expected(['src/task.test.ts']), expected(['src/r.test.ts'])]);
  });
});

test('probeIncludeList swaps a *.case.test.* file for the router entry glob and keeps other paths, without duplicates', () => {
  const files = ['src/router/common.case.test.ts', 'src/router/linear-router/router.test.ts', 'src/x.case.test.ts', 'src/x.test.ts'].map((path) => ({ path }));
  assert.deepEqual(probeIncludeList(files), ['src/router/*/router.test.ts', 'src/router/linear-router/router.test.ts', 'src/x.test.ts']);
});

test('a probe file that is not valid UTF-8 is hashed and written as raw bytes', () => {
  withUpstream({ binaryProbe: true }, (up) => {
    prepare(up);
    const run = callsOf(up, 'vitest').find((c) => c.taskProbeBytes !== undefined);
    assert.deepEqual(
      [...run.taskProbeBytes],
      [...Buffer.concat([Buffer.from('export const t = 1; // '), Buffer.from([0xff, 0xfe]), Buffer.from('\n')])],
    );
  });
});

test('an overlay write that a symlinked directory in the tree would redirect outside it fails FIXTURE_PROBE_PATH_INVALID and writes nothing', () => {
  withUpstream({}, (up) => {
    const sandbox = createTempDir();
    try {
      const tree = join(sandbox, 'tree');
      const outside = join(sandbox, 'outside');
      mkdirSync(tree);
      mkdirSync(outside);
      symlinkSync(outside, join(tree, 'src'));
      const leg = {
        commit: up.taskSha,
        files: [{ path: 'src/task.test.ts', sha256: createHash('sha256').update('export const t = 1;\n').digest('hex') }],
      };
      assert.throws(
        () => overlayProbeFiles({ runner: up.runner, repoDir: up.repoDir, tree, leg }),
        isCode('FIXTURE_PROBE_PATH_INVALID', /src\/task\.test\.ts/),
      );
      assert.deepEqual(readdirSync(outside), []);
    } finally {
      cleanupTempDir(sandbox);
    }
  });
});
