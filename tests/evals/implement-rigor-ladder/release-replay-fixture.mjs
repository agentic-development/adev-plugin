import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { HarnessError } from './run-ab-eval.mjs';

export { HarnessError };

export const MARKER = '.adev-eval-cache.json';

const FIXTURE_NAME = 'release-replay-hono';
const OBJECT_ID_RE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function invalid(message) {
  return new HarnessError('FIXTURE_INVALID', message);
}

function readJson(path, label) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    throw invalid(`cannot read ${label} at ${path}: ${e.message}`);
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch (e) {
    throw invalid(`${label} at ${path} is not valid JSON: ${e.message}`);
  }
  if (!isObject(value)) throw invalid(`${label} at ${path} must be a JSON object`);
  return value;
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function assertCommit(value, file, field) {
  if (typeof value !== 'string' || !OBJECT_ID_RE.test(value)) {
    throw new HarnessError(
      'INVALID_COMMIT_ID',
      `${file} field ${field} must be a full hex object id (40 or 64 lowercase hex characters); got ${JSON.stringify(value)}`,
    );
  }
}

function assertProbePath(path) {
  const bad =
    typeof path !== 'string' ||
    path === '' ||
    isAbsolute(path) ||
    path.startsWith('/') ||
    path.split(/[\\/]/).includes('..');
  if (bad) {
    throw new HarnessError(
      'FIXTURE_PROBE_PATH_INVALID',
      `probe path ${JSON.stringify(path)} must be relative with no '..' segment`,
    );
  }
}

function validateLeg(leg, name) {
  if (!isObject(leg)) throw invalid(`probes.json field ${name} must be an object`);
  assertCommit(leg.commit, 'probes.json', `${name}.commit`);
  for (const key of ['files', 'cases']) {
    if (!Array.isArray(leg[key])) throw invalid(`probes.json field ${name}.${key} must be an array`);
  }
  leg.files.forEach((f, i) => {
    if (!isObject(f)) throw invalid(`probes.json field ${name}.files[${i}] must be an object`);
    assertProbePath(f.path);
  });
  leg.cases.forEach((c, i) => {
    if (!isObject(c)) throw invalid(`probes.json field ${name}.cases[${i}] must be an object`);
  });
}

export function loadReleaseFixture(dir) {
  const fx = readJson(join(dir, 'fixture.json'), 'fixture.json');
  assertCommit(fx.seed_sha, 'fixture.json', 'seed_sha');
  assertCommit(fx.window_end_sha, 'fixture.json', 'window_end_sha');
  if (typeof fx.repository !== 'string' || fx.repository === '') {
    throw invalid('fixture.json field repository must be a non-empty string');
  }
  if (!Number.isInteger(fx.node_major) || fx.node_major <= 0) {
    throw invalid('fixture.json field node_major must be a positive integer');
  }
  if (typeof fx.lockfile_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(fx.lockfile_sha256)) {
    throw invalid('fixture.json field lockfile_sha256 must be 64 lowercase hex characters');
  }
  const probes = readJson(join(dir, 'probes.json'), 'probes.json');
  if (!Array.isArray(probes.tasks)) throw invalid('probes.json field tasks must be an array');
  probes.tasks.forEach((t, i) => validateLeg(t, `tasks[${i}]`));
  validateLeg(probes.G, 'G');
  validateLeg(probes.R, 'R');
  return {
    repository: fx.repository,
    seed_sha: fx.seed_sha,
    window_end_sha: fx.window_end_sha,
    node_major: fx.node_major,
    lockfile_sha256: fx.lockfile_sha256,
    probes: { tasks: probes.tasks, G: probes.G, R: probes.R },
  };
}

// Realpath through the longest existing ancestor, so a symlinked prefix of a
// not-yet-created cache directory is still resolved.
function realpathThroughAncestor(path) {
  const tail = [];
  let cur = resolve(path);
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    tail.unshift(basename(cur));
    cur = parent;
  }
  return join(realpathSync(cur), ...tail);
}

function safeReal(path) {
  try {
    return realpathThroughAncestor(path);
  } catch {
    return resolve(path);
  }
}

export function resolveCacheDir({ flag, env = process.env, home = homedir(), repoRoot = REPO_ROOT } = {}) {
  let candidate;
  let source;
  if (flag !== undefined && flag !== null && flag !== '') {
    candidate = flag;
    source = 'flag';
  } else if (env.ADEV_EVAL_CACHE) {
    candidate = env.ADEV_EVAL_CACHE;
    source = 'env';
  } else if (env.XDG_CACHE_HOME) {
    if (!isAbsolute(env.XDG_CACHE_HOME)) {
      throw new HarnessError('INVALID_CACHE_DIR', `XDG_CACHE_HOME ${JSON.stringify(env.XDG_CACHE_HOME)} must be an absolute path`);
    }
    candidate = join(env.XDG_CACHE_HOME, 'adev-evals', 'hono');
    source = 'xdg';
  } else {
    candidate = join(home, '.cache', 'adev-evals', 'hono');
    source = 'default';
  }
  if (!isAbsolute(candidate)) {
    throw new HarnessError('INVALID_CACHE_DIR', `cache directory ${JSON.stringify(candidate)} (from ${source}) must be an absolute path`);
  }
  const dir = resolve(candidate);
  const real = safeReal(dir);
  const forbidden = [
    ['/', safeReal('/')],
    ['the repository root', safeReal(repoRoot)],
    ['$HOME', safeReal(home)],
  ];
  for (const [label, target] of forbidden) {
    if (real === target) {
      throw new HarnessError('INVALID_CACHE_DIR', `cache directory ${dir} (from ${source}) resolves to ${real}, which is ${label}`);
    }
  }
  return { dir, source };
}

export function checkNodeMajor(fixture, nodeVersion = process.version, source = 'fixture.json') {
  const running = Number.parseInt(String(nodeVersion).replace(/^v/, ''), 10);
  if (fixture.node_major !== running) {
    throw new HarnessError(
      'FIXTURE_NODE_MISMATCH',
      `${source} records Node major ${fixture.node_major} but the running Node is ${nodeVersion} (major ${running}); switch to Node ${fixture.node_major}`,
    );
  }
}

export function checkPrepared({ dir, fixture, nodeVersion = process.version }) {
  const hint = `run: run-ab-eval.mjs --prepare-fixture ${FIXTURE_NAME} --cache ${dir}`;
  const notPrepared = (reason) =>
    new HarnessError('FIXTURE_NOT_PREPARED', `${reason} in cache directory ${dir}; ${hint}`);

  const markerPath = join(dir, MARKER);
  if (!existsSync(markerPath)) throw notPrepared(`no ${MARKER} marker`);
  let marker;
  try {
    marker = JSON.parse(readFileSync(markerPath, 'utf8'));
  } catch {
    throw notPrepared(`unreadable ${MARKER} marker`);
  }
  if (marker === null || typeof marker !== 'object' || marker.state !== 'ready') {
    throw notPrepared(`${MARKER} marker is not ready (state ${JSON.stringify(marker?.state)})`);
  }
  if (marker.fixture !== FIXTURE_NAME) {
    throw notPrepared(`${MARKER} marker names fixture ${JSON.stringify(marker.fixture)}, expected ${FIXTURE_NAME}`);
  }
  if (marker.seed_sha !== fixture.seed_sha) {
    throw notPrepared(`${MARKER} marker names seed_sha ${marker.seed_sha}, expected ${fixture.seed_sha}`);
  }
  if (marker.lockfile_sha256 !== fixture.lockfile_sha256) {
    throw notPrepared(`stale-lockfile: node_modules was installed from lockfile ${marker.lockfile_sha256}, fixture pins ${fixture.lockfile_sha256}`);
  }
  checkNodeMajor({ node_major: marker.node_major }, nodeVersion, `${MARKER} marker (cached node_modules)`);
  return { dir, prepared_at: marker.prepared_at };
}
