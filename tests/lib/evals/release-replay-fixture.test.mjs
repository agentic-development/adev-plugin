import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync, writeFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

import { createTempDir, cleanupTempDir, writeFixture, PLUGIN_ROOT } from '../../helpers.mjs';
import { HarnessError as HarnessErrorFromHarness } from '../../evals/implement-rigor-ladder/run-ab-eval.mjs';
import {
  HarnessError,
  loadReleaseFixture,
  resolveCacheDir,
  checkPrepared,
  checkNodeMajor,
  MARKER,
} from '../../evals/implement-rigor-ladder/release-replay-fixture.mjs';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_C = 'c'.repeat(64);
const LOCK = 'd'.repeat(64);
const FILE_SHA = 'e'.repeat(64);

function baseFixture(over = {}) {
  return {
    repository: 'https://github.com/honojs/hono.git',
    seed_sha: SHA_A,
    window_end_sha: SHA_B,
    node_major: 22,
    lockfile_sha256: LOCK,
    ...over,
  };
}

function baseProbes(over = {}) {
  const leg = (commit) => ({
    commit,
    files: [{ path: 'src/a.test.ts', sha256: FILE_SHA }],
    cases: [{ name: 'src/a.test.ts > works' }],
  });
  return {
    tasks: [
      { task: 1, ...leg(SHA_A) },
      { task: 2, ...leg(SHA_B) },
      { task: 3, ...leg(SHA_C) },
    ],
    G: leg(SHA_A),
    R: leg(SHA_B),
    ...over,
  };
}

function seed(dir, fixture = baseFixture(), probes = baseProbes()) {
  writeFixture(dir, 'fixture.json', JSON.stringify(fixture));
  writeFixture(dir, 'probes.json', JSON.stringify(probes));
  return dir;
}

function thrown(fn) {
  try {
    fn();
  } catch (e) {
    return e;
  }
  assert.fail('expected a throw');
}

test('loads a valid fixture into the documented shape', () => {
  const dir = createTempDir();
  try {
    seed(dir);
    const f = loadReleaseFixture(dir);
    assert.deepEqual(Object.keys(f).sort(), [
      'lockfile_sha256', 'node_major', 'probes', 'repository', 'seed_sha', 'window_end_sha',
    ]);
    assert.equal(f.seed_sha, SHA_A);
    assert.equal(f.window_end_sha, SHA_B);
    assert.equal(f.node_major, 22);
    assert.equal(f.lockfile_sha256, LOCK);
    assert.equal(f.repository, 'https://github.com/honojs/hono.git');
    assert.deepEqual(Object.keys(f.probes), ['tasks', 'G', 'R']);
    assert.equal(f.probes.tasks.length, 3);
    assert.equal(f.probes.tasks[2].commit, SHA_C);
  } finally {
    cleanupTempDir(dir);
  }
});

test('a malformed SHA in fixture.json or probes.json fails at load with INVALID_COMMIT_ID naming file and field', () => {
  for (const bad of ['ABC', '-' + 'a'.repeat(40), 'a'.repeat(39)]) {
    const dir = createTempDir();
    try {
      seed(dir, baseFixture({ seed_sha: bad }));
      const e = thrown(() => loadReleaseFixture(dir));
      assert.equal(e.code, 'INVALID_COMMIT_ID');
      assert.match(e.message, /fixture\.json/);
      assert.match(e.message, /seed_sha/);
    } finally {
      cleanupTempDir(dir);
    }
    const dir2 = createTempDir();
    try {
      const probes = baseProbes();
      probes.tasks[2].commit = bad;
      seed(dir2, baseFixture(), probes);
      const e = thrown(() => loadReleaseFixture(dir2));
      assert.equal(e.code, 'INVALID_COMMIT_ID');
      assert.match(e.message, /probes\.json/);
      assert.ok(e.message.includes('tasks[2].commit'), e.message);
    } finally {
      cleanupTempDir(dir2);
    }
  }
  const dir = createTempDir();
  try {
    seed(dir, baseFixture({ window_end_sha: 'xyz' }));
    assert.match(thrown(() => loadReleaseFixture(dir)).message, /fixture\.json.*window_end_sha/);
    const probes = baseProbes();
    probes.G.commit = 'nope';
    seed(dir, baseFixture(), probes);
    assert.ok(thrown(() => loadReleaseFixture(dir)).message.includes('G.commit'));
    const probes2 = baseProbes();
    probes2.R.commit = 'nope';
    seed(dir, baseFixture(), probes2);
    assert.ok(thrown(() => loadReleaseFixture(dir)).message.includes('R.commit'));
  } finally {
    cleanupTempDir(dir);
  }
});

test('an absolute or ..-segment probe path fails with FIXTURE_PROBE_PATH_INVALID naming the path', () => {
  for (const bad of ['/etc/passwd', '../outside.test.ts', 'src/../../x.test.ts']) {
    const dir = createTempDir();
    try {
      const probes = baseProbes();
      probes.tasks[1].files[0].path = bad;
      seed(dir, baseFixture(), probes);
      const e = thrown(() => loadReleaseFixture(dir));
      assert.equal(e.code, 'FIXTURE_PROBE_PATH_INVALID');
      assert.ok(e.message.includes(bad), e.message);
    } finally {
      cleanupTempDir(dir);
    }
  }
  const dir = createTempDir();
  try {
    const probes = baseProbes();
    probes.R.files[0].path = '../r.test.ts';
    seed(dir, baseFixture(), probes);
    assert.equal(thrown(() => loadReleaseFixture(dir)).code, 'FIXTURE_PROBE_PATH_INVALID');
  } finally {
    cleanupTempDir(dir);
  }
});

test('HarnessError is the harness class and importing the module has no side effects', () => {
  assert.equal(HarnessError, HarnessErrorFromHarness);
  const e = new HarnessError('X_CODE', 'msg');
  assert.equal(e.code, 'X_CODE');
  assert.equal(e.message, 'X_CODE: msg');
  assert.equal(MARKER, '.adev-eval-cache.json');
});

test('cache resolution: --cache, then ADEV_EVAL_CACHE, then $XDG_CACHE_HOME/adev-evals/hono, then ~/.cache/adev-evals/hono', () => {
  const tmp = createTempDir();
  try {
    const home = join(tmp, 'home');
    mkdirSync(home);
    const repoRoot = join(tmp, 'repo');
    mkdirSync(repoRoot);
    const a = join(tmp, 'a');
    const b = join(tmp, 'b');
    const x = join(tmp, 'xdg');
    assert.deepEqual(resolveCacheDir({ flag: a, env: { ADEV_EVAL_CACHE: b }, home, repoRoot }), { dir: a, source: 'flag' });
    assert.deepEqual(resolveCacheDir({ env: { ADEV_EVAL_CACHE: b }, home, repoRoot }), { dir: b, source: 'env' });
    assert.deepEqual(
      resolveCacheDir({ env: { XDG_CACHE_HOME: x }, home, repoRoot }),
      { dir: join(x, 'adev-evals', 'hono'), source: 'xdg' },
    );
    assert.deepEqual(
      resolveCacheDir({ env: {}, home, repoRoot }),
      { dir: join(home, '.cache', 'adev-evals', 'hono'), source: 'default' },
    );
  } finally {
    cleanupTempDir(tmp);
  }
});

test('resolveCacheDir never creates the directory', () => {
  const tmp = createTempDir();
  try {
    const home = join(tmp, 'home');
    mkdirSync(home);
    const r = resolveCacheDir({ flag: join(tmp, 'new', 'deep'), home, repoRoot: join(tmp, 'repo') });
    assert.equal(r.dir, join(tmp, 'new', 'deep'));
    assert.throws(() => realpathSync(r.dir));
  } finally {
    cleanupTempDir(tmp);
  }
});

test('INVALID_CACHE_DIR for a relative path, /, the repository root and $HOME', () => {
  const tmp = createTempDir();
  try {
    const home = join(tmp, 'home');
    const repoRoot = join(tmp, 'repo');
    mkdirSync(home);
    mkdirSync(repoRoot);
    for (const flag of ['rel/dir', '.', '/', repoRoot, home]) {
      const e = thrown(() => resolveCacheDir({ flag, env: {}, home, repoRoot }));
      assert.equal(e.code, 'INVALID_CACHE_DIR', flag);
    }
    const e = thrown(() => resolveCacheDir({ env: { ADEV_EVAL_CACHE: 'rel' }, home, repoRoot }));
    assert.equal(e.code, 'INVALID_CACHE_DIR');
    assert.ok(e.message.includes('rel'));
    assert.equal(
      thrown(() => resolveCacheDir({ env: { XDG_CACHE_HOME: 'rel' }, home, repoRoot })).code,
      'INVALID_CACHE_DIR',
    );
  } finally {
    cleanupTempDir(tmp);
  }
});

test('default repoRoot is the adev-plugin repository', () => {
  const tmp = createTempDir();
  try {
    const e = thrown(() => resolveCacheDir({ flag: PLUGIN_ROOT, env: {}, home: tmp }));
    assert.equal(e.code, 'INVALID_CACHE_DIR');
  } finally {
    cleanupTempDir(tmp);
  }
});

test('INVALID_CACHE_DIR for a symlink or ..-form that resolves to $HOME or the repository root', () => {
  const tmp = createTempDir();
  try {
    const home = join(tmp, 'home');
    const repoRoot = join(tmp, 'repo');
    mkdirSync(home);
    mkdirSync(repoRoot);
    symlinkSync(home, join(tmp, 'link'));
    symlinkSync(repoRoot, join(tmp, 'rlink'));
    assert.equal(thrown(() => resolveCacheDir({ flag: join(tmp, 'link'), home, repoRoot })).code, 'INVALID_CACHE_DIR');
    assert.equal(thrown(() => resolveCacheDir({ flag: join(tmp, 'rlink'), home, repoRoot })).code, 'INVALID_CACHE_DIR');
    assert.equal(thrown(() => resolveCacheDir({ flag: join(home, 'x', '..'), home, repoRoot })).code, 'INVALID_CACHE_DIR');
    assert.equal(
      thrown(() => resolveCacheDir({ flag: join(tmp, 'link', 'missing', '..'), home, repoRoot })).code,
      'INVALID_CACHE_DIR',
    );
    const ok = resolveCacheDir({ flag: join(tmp, 'link', 'cache'), home, repoRoot });
    assert.equal(ok.dir, join(tmp, 'link', 'cache'));
  } finally {
    cleanupTempDir(tmp);
  }
});

function readyMarker(over = {}) {
  return {
    fixture: 'release-replay-hono',
    seed_sha: SHA_A,
    lockfile_sha256: LOCK,
    node_major: 22,
    prepared_at: '2026-01-02T03:04:05.000Z',
    state: 'ready',
    ...over,
  };
}

function writeMarker(dir, marker) {
  writeFileSync(join(dir, MARKER), JSON.stringify(marker));
}

test('checkPrepared: no marker, a preparing marker, or another seed_sha / fixture fails FIXTURE_NOT_PREPARED naming the dir and the --prepare-fixture command', () => {
  const dir = createTempDir();
  try {
    const fixture = baseFixture();
    const cases = [
      () => {},
      () => writeMarker(dir, readyMarker({ state: 'preparing' })),
      () => writeMarker(dir, readyMarker({ state: undefined })),
      () => writeMarker(dir, readyMarker({ seed_sha: SHA_B })),
      () => writeMarker(dir, readyMarker({ fixture: 'other' })),
      () => writeFileSync(join(dir, MARKER), '{not json'),
    ];
    for (const arrange of cases) {
      arrange();
      const e = thrown(() => checkPrepared({ dir, fixture, nodeVersion: 'v22.1.0' }));
      assert.equal(e.code, 'FIXTURE_NOT_PREPARED');
      assert.ok(e.message.includes(dir), e.message);
      assert.ok(e.message.includes('--prepare-fixture'), e.message);
    }
  } finally {
    cleanupTempDir(dir);
  }
});

test('checkPrepared compares every marker field with the fixture and the running Node', () => {
  const dir = createTempDir();
  try {
    const fixture = baseFixture();
    writeMarker(dir, readyMarker({ lockfile_sha256: 'f'.repeat(64) }));
    const stale = thrown(() => checkPrepared({ dir, fixture, nodeVersion: 'v22.1.0' }));
    assert.equal(stale.code, 'FIXTURE_NOT_PREPARED');
    assert.match(stale.message, /stale-lockfile/);
    assert.ok(stale.message.includes(dir));

    writeMarker(dir, readyMarker({ node_major: 20 }));
    const mismatch = thrown(() => checkPrepared({ dir, fixture, nodeVersion: 'v22.1.0' }));
    assert.equal(mismatch.code, 'FIXTURE_NODE_MISMATCH');
    assert.match(mismatch.message, /marker/);
    assert.match(mismatch.message, /20/);
    assert.match(mismatch.message, /22/);

    writeMarker(dir, readyMarker());
    assert.deepEqual(checkPrepared({ dir, fixture, nodeVersion: 'v22.1.0' }), {
      dir,
      prepared_at: '2026-01-02T03:04:05.000Z',
    });
  } finally {
    cleanupTempDir(dir);
  }
});

test('checkNodeMajor names both versions on a mismatch', () => {
  assert.throws(() => checkNodeMajor({ node_major: 99 }, 'v22.1.0'), /FIXTURE_NODE_MISMATCH.*99.*22/);
  assert.equal(thrown(() => checkNodeMajor({ node_major: 99 }, 'v22.1.0')).code, 'FIXTURE_NODE_MISMATCH');
  assert.equal(checkNodeMajor({ node_major: 22 }, 'v22.1.0'), undefined);
  assert.equal(checkNodeMajor({ node_major: 22 }, '22.0.0'), undefined);
});

test('missing or unparseable fixture.json / probes.json fails FIXTURE_INVALID naming the file, without pointing at --prepare-fixture', () => {
  const dir = createTempDir();
  try {
    let e = thrown(() => loadReleaseFixture(dir));
    assert.equal(e.code, 'FIXTURE_INVALID');
    assert.match(e.message, /fixture\.json/);
    assert.ok(!e.message.includes('--prepare-fixture'));
    writeFixture(dir, 'fixture.json', JSON.stringify(baseFixture()));
    e = thrown(() => loadReleaseFixture(dir));
    assert.equal(e.code, 'FIXTURE_INVALID');
    assert.match(e.message, /probes\.json/);
    writeFixture(dir, 'probes.json', '{nope');
    e = thrown(() => loadReleaseFixture(dir));
    assert.equal(e.code, 'FIXTURE_INVALID');
    assert.match(e.message, /probes\.json/);
  } finally {
    cleanupTempDir(dir);
  }
});

test('structurally malformed fixture.json / probes.json fail FIXTURE_INVALID naming file and field', () => {
  const cases = [
    [baseFixture(), 5, /probes\.json/],
    [baseFixture(), null, /probes\.json/],
    [null, baseProbes(), /fixture\.json/],
    [baseFixture(), baseProbes({ tasks: 5 }), /probes\.json.*tasks/],
    [baseFixture(), baseProbes({ tasks: [7] }), /probes\.json.*tasks\[0\]/],
    [baseFixture(), baseProbes({ G: undefined }), /probes\.json.*G/],
    [baseFixture(), baseProbes({ R: 'x' }), /probes\.json.*R/],
    [baseFixture(), baseProbes({ G: { commit: SHA_A, files: 'x', cases: [] } }), /probes\.json.*G\.files/],
    [baseFixture(), baseProbes({ R: { commit: SHA_A, files: [], cases: {} } }), /probes\.json.*R\.cases/],
    [baseFixture(), baseProbes({ R: { commit: SHA_A, files: [null], cases: [] } }), /probes\.json.*R\.files\[0\]/],
    [baseFixture({ node_major: '22' }), baseProbes(), /fixture\.json.*node_major/],
    [baseFixture({ node_major: 0 }), baseProbes(), /fixture\.json.*node_major/],
    [baseFixture({ lockfile_sha256: 'ABC' }), baseProbes(), /fixture\.json.*lockfile_sha256/],
    [baseFixture({ repository: '' }), baseProbes(), /fixture\.json.*repository/],
    [baseFixture({ repository: undefined }), baseProbes(), /fixture\.json.*repository/],
  ];
  for (const [fx, pr, re] of cases) {
    const dir = createTempDir();
    try {
      writeFixture(dir, 'fixture.json', JSON.stringify(fx));
      writeFixture(dir, 'probes.json', JSON.stringify(pr ?? null));
      const e = thrown(() => loadReleaseFixture(dir));
      assert.equal(e.code, 'FIXTURE_INVALID', e.message);
      assert.match(e.message, re);
    } finally {
      cleanupTempDir(dir);
    }
  }
});
