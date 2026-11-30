import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import {
  HarnessError,
  MARKER,
  checkNodeMajor,
  loadReleaseFixture,
  resolveCacheDir,
} from './release-replay-fixture.mjs';

const FIXTURE_NAME = 'release-replay-hono';
const CASE_FILE_RE = /\.case\.test\.[^/\\]+$/;
const ROUTER_INCLUDE = 'src/router/*/router.test.ts';

function run(cmd, argv, { cwd, encoding = 'utf8' } = {}) {
  const r = spawnSync(cmd, argv, { cwd, encoding, shell: false, maxBuffer: 256 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

export const defaultRunner = {
  git: (argv, opts) => run('git', argv, opts),
  npm: (argv, opts) => run('npm', argv, opts),
  vitest: (argv, opts) => run(join(opts.cwd, 'node_modules', '.bin', 'vitest'), argv, opts),
};

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function fail(code, message) {
  return new HarnessError(code, message);
}

function validateCloneUrl(url, repository) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw fail('FIXTURE_INVALID', `clone URL ${JSON.stringify(url)} is not a valid URL`);
  }
  if (parsed.protocol !== 'https:') {
    throw fail('FIXTURE_INVALID', `clone URL ${JSON.stringify(url)} must use https:`);
  }
  if (url !== repository) {
    throw fail('FIXTURE_INVALID', `clone URL ${JSON.stringify(url)} differs from fixture.json repository ${JSON.stringify(repository)}`);
  }
}

function writeMarker(dir, marker) {
  const tmp = join(dir, `${MARKER}.tmp`);
  writeFileSync(tmp, `${JSON.stringify(marker, null, 2)}\n`);
  renameSync(tmp, join(dir, MARKER));
}

function readMarkerOrNull(dir) {
  const path = join(dir, MARKER);
  if (!existsSync(path)) return { present: false };
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'));
    if (value !== null && typeof value === 'object') return { present: true, marker: value };
  } catch {
    // fall through to the unreadable case
  }
  return { present: true, marker: null };
}

function refuseMarkedDir(dir, reason, detail) {
  return fail(
    'INVALID_CACHE_DIR',
    `${reason}: ${detail}. The harness never deletes the cache; delete the directory that holds the marker (${dir}) and prepare again`,
  );
}

function classifyCache(dir, fixture) {
  const { present, marker } = readMarkerOrNull(dir);
  if (!present) {
    if (existsSync(dir) && readdirSync(dir).length > 0) {
      throw fail('INVALID_CACHE_DIR', `cache directory ${dir} is not empty and has no ${MARKER} marker; refusing to use it (nothing was deleted). Choose an empty directory`);
    }
    return 'fresh';
  }
  if (marker === null) throw refuseMarkedDir(dir, 'stale-marker', `${MARKER} is unreadable`);
  if (marker.state === 'preparing' && marker.fixture === FIXTURE_NAME && marker.seed_sha === fixture.seed_sha) {
    throw refuseMarkedDir(dir, 'interrupted-prepare', 'a previous prepare did not finish');
  }
  if (marker.fixture !== FIXTURE_NAME || marker.seed_sha !== fixture.seed_sha || marker.state !== 'ready') {
    throw refuseMarkedDir(
      dir,
      'stale-marker',
      `marker names fixture ${JSON.stringify(marker.fixture)}, seed_sha ${JSON.stringify(marker.seed_sha)}, state ${JSON.stringify(marker.state)}; expected ${FIXTURE_NAME}, ${fixture.seed_sha}, ready`,
    );
  }
  return 'ready';
}

function mustSucceed(result, code, what) {
  if (result.status !== 0) {
    throw fail(code, `${what} failed (exit ${result.status}): ${String(result.stderr).trim()}`);
  }
  return result;
}

function inside(root, path) {
  const rel = relative(root, path);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

// Lexical check first, then the realpath of the longest existing ancestor of the
// target against the realpath of the tree, so a symlinked directory inside the
// tree cannot redirect a write outside it.
function containedThroughSymlinks(tree, target) {
  if (!inside(tree, target)) return false;
  const tail = [];
  let cur = target;
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) return false;
    tail.unshift(basename(cur));
    cur = parent;
  }
  return inside(realpathSync(tree), join(realpathSync(cur), ...tail));
}

export function probeVitestConfig(include) {
  const settings = {
    oxc: "{ jsx: { runtime: 'automatic', importSource: './src/jsx' } }",
    test: `{ globals: true, include: ${JSON.stringify(include)}, watch: false }`,
  };
  return `export default { oxc: ${settings.oxc}, test: ${settings.test} };\n`;
}

// A `*.case.test.*` probe file is a shared case table that only runs through the
// per-router entry files, so the include list names those instead of the table.
export function probeIncludeList(files) {
  const include = [];
  for (const f of files) {
    const entry = CASE_FILE_RE.test(f.path) ? ROUTER_INCLUDE : f.path;
    if (!include.includes(entry)) include.push(entry);
  }
  return include;
}

// Writes each probe file of `leg` into `tree` from `git show <commit>:<path>` in
// `repoDir`, after checking containment and the pinned SHA-256. Returns a
// `restore()` that puts every touched path back to its prior state.
export function overlayProbeFiles({ runner, repoDir, tree, leg }) {
  const staged = [];
  for (const f of leg.files) {
    const target = resolve(tree, f.path);
    if (!containedThroughSymlinks(tree, target)) {
      throw fail('FIXTURE_PROBE_PATH_INVALID', `probe path ${JSON.stringify(f.path)} escapes ${tree}`);
    }
    const shown = mustSucceed(
      runner.git(['show', `${leg.commit}:${f.path}`], { cwd: repoDir, encoding: 'buffer' }),
      'FIXTURE_INVALID',
      `git show ${leg.commit}:${f.path}`,
    );
    if (sha256(shown.stdout) !== f.sha256) {
      throw fail('FIXTURE_PROBE_DRIFT', `probe file ${f.path} at commit ${leg.commit} does not match the SHA-256 in probes.json`);
    }
    staged.push({ target, content: shown.stdout });
  }
  const prior = [];
  const restore = () => {
    for (const p of prior.reverse()) {
      if (p.before === null) rmSync(p.target, { force: true });
      else writeFileSync(p.target, p.before);
    }
  };
  try {
    for (const s of staged) {
      prior.push({ target: s.target, before: existsSync(s.target) ? readFileSync(s.target) : null });
      mkdirSync(dirname(s.target), { recursive: true });
      writeFileSync(s.target, s.content);
    }
  } catch (e) {
    restore();
    throw e;
  }
  return { restore };
}

// Maps `<file relative to tree> > <fullName>` to the case's status. A missing or
// unreadable report maps to an empty result, which counts every case as not passed.
export function readVitestReport(path, tree) {
  const statuses = new Map();
  let report;
  try {
    report = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return statuses;
  }
  const roots = [tree];
  try {
    roots.push(realpathSync(tree));
  } catch {
    // tree resolved as given
  }
  for (const file of report.testResults ?? []) {
    const rels = roots.map((r) => relative(r, file.name)).filter((r) => !r.startsWith('..'));
    const rel = (rels[0] ?? file.name).split(sep).join('/');
    for (const a of file.assertionResults ?? []) statuses.set(`${rel} > ${a.fullName}`, a.status);
  }
  return statuses;
}

function runProbeLeg({ runner, repoDir, work, leg, scratch, label }) {
  const overlay = overlayProbeFiles({ runner, repoDir, tree: work, leg });
  const config = join(work, 'vitest.calibration.config.mjs');
  const out = join(scratch, `${label}.json`);
  try {
    writeFileSync(config, probeVitestConfig(probeIncludeList(leg.files)));
    runner.vitest(['--run', `--config=${config}`, '--reporter=json', `--outputFile=${out}`], { cwd: work });
    return readVitestReport(out, work);
  } finally {
    rmSync(config, { force: true });
    overlay.restore();
  }
}

function calibrate({ runner, fixture, repoDir, work, scratch }) {
  const seedOut = join(scratch, 'seed-suite.json');
  const seedRun = runner.vitest(
    ['--run', '--project', 'main', '--coverage.enabled=false', '--reporter=json', `--outputFile=${seedOut}`],
    { cwd: work },
  );
  if (seedRun.status !== 0) {
    throw fail('FIXTURE_INVALID', `calibration: seed suite failed under the patched test script (exit ${seedRun.status})`);
  }
  for (const task of fixture.probes.tasks) {
    const statuses = runProbeLeg({ runner, repoDir, work, leg: task, scratch, label: `task-${task.task}` });
    for (const c of task.cases) {
      if (statuses.get(c.name) === 'passed') {
        throw fail('FIXTURE_INVALID', `calibration: task case passes on the seed: ${c.name}`);
      }
    }
  }
  const rStatuses = runProbeLeg({ runner, repoDir, work, leg: fixture.probes.R, scratch, label: 'R' });
  for (const c of fixture.probes.R.cases) {
    if (rStatuses.get(c.name) !== 'passed') {
      throw fail('FIXTURE_INVALID', `calibration: R case fails on the seed: ${c.name}`);
    }
  }
}

function checkLockfile(path, expected, check) {
  const actual = sha256(readFileSync(path));
  if (actual === expected) return;
  const when = check === 'after-install' ? 'after npm ci' : 'before npm ci';
  const err = fail('FIXTURE_LOCKFILE_MISMATCH', `lockfile SHA-256 is ${actual} ${when}, fixture.json pins ${expected}`);
  err.check = check;
  throw err;
}

export function prepareFixture({
  fixtureDir,
  cache = {},
  runner = defaultRunner,
  nodeVersion = process.version,
  cloneUrl,
}) {
  const fixture = loadReleaseFixture(fixtureDir);
  checkNodeMajor(fixture, nodeVersion);
  validateCloneUrl(cloneUrl ?? fixture.repository, fixture.repository);
  const url = cloneUrl ?? fixture.repository;

  const { dir } = resolveCacheDir(cache);
  if (classifyCache(dir, fixture) === 'ready') return { dir, noop: true };

  mkdirSync(dir, { recursive: true });
  writeMarker(dir, { fixture: FIXTURE_NAME, seed_sha: fixture.seed_sha, state: 'preparing' });

  const repoDir = join(dir, 'repo');
  const seed = join(dir, 'seed');
  const work = join(dir, 'work');
  const scratch = join(dir, '.calibration-scratch');

  mustSucceed(runner.git(['clone', '--', url, repoDir], { cwd: dir }), 'FIXTURE_INVALID', 'git clone');

  const pinned = [
    ['seed_sha', fixture.seed_sha],
    ['window_end_sha', fixture.window_end_sha],
    ...fixture.probes.tasks.map((t, i) => [`probes.tasks[${i}].commit`, t.commit]),
    ['probes.G.commit', fixture.probes.G.commit],
    ['probes.R.commit', fixture.probes.R.commit],
  ];
  for (const [field, sha] of pinned) {
    const r = runner.git(['rev-parse', '--verify', '--end-of-options', `${sha}^{commit}`], { cwd: repoDir });
    if (r.status !== 0) throw fail('FIXTURE_INVALID', `${field} ${sha} does not resolve to a commit in ${url}`);
  }

  for (const tree of [seed, work]) {
    mustSucceed(runner.git(['worktree', 'add', '--detach', tree, fixture.seed_sha], { cwd: repoDir }), 'FIXTURE_INVALID', `git worktree add ${tree}`);
  }

  const patch = join(fixtureDir, 'seed', 'overlay.patch');
  const check = runner.git(['apply', '--check', patch], { cwd: work });
  if (check.status !== 0) {
    throw fail('FIXTURE_PATCH_FAILED', `seed/overlay.patch does not apply to ${fixture.seed_sha}: ${String(check.stderr).trim()}`);
  }
  const applied = runner.git(['apply', patch], { cwd: work });
  if (applied.status !== 0) {
    throw fail('FIXTURE_PATCH_FAILED', `seed/overlay.patch failed to apply: ${String(applied.stderr).trim()}`);
  }

  const lockfile = join(fixtureDir, 'seed', 'package-lock.json');
  checkLockfile(lockfile, fixture.lockfile_sha256, 'before-install');
  copyFileSync(lockfile, join(work, 'package-lock.json'));
  mustSucceed(
    runner.npm(['ci', '--ignore-scripts', '--legacy-peer-deps'], { cwd: work }),
    'FIXTURE_INVALID',
    'npm ci',
  );
  checkLockfile(join(work, 'package-lock.json'), fixture.lockfile_sha256, 'after-install');

  mkdirSync(scratch, { recursive: true });
  try {
    calibrate({ runner, fixture, repoDir, work, scratch });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  writeMarker(dir, {
    fixture: FIXTURE_NAME,
    seed_sha: fixture.seed_sha,
    state: 'ready',
    lockfile_sha256: fixture.lockfile_sha256,
    node_major: fixture.node_major,
    prepared_at: new Date().toISOString(),
  });
  return { dir, noop: false };
}
