import {
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';

import { reportStep } from '../../../lib/lifecycle-state.mjs';
import {
  HarnessError,
  checkPrepared,
} from './release-replay-fixture.mjs';
import {
  defaultRunner,
  overlayProbeFiles,
  probeIncludeList,
  probeVitestConfig,
  readVitestReport,
} from './release-replay-prepare.mjs';

const SPEC_DIR = '.context-index/specs/features/release';
const SPEC_PATH = `${SPEC_DIR}/release.spec.md`;
const PROBE_CONFIG = '.ev1-probes.vitest.config.mjs';
const STDERR_TAIL = 500;
const NOT_COUNTED = new Set(['skipped', 'pending', 'todo']);
const GIT_FLAGS = [
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'commit.gpgsign=false',
  '-c', 'user.name=adev-ev1',
  '-c', 'user.email=adev-ev1@localhost',
];

function fail(code, message) {
  return new HarnessError(code, message);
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

function requireFile(path, label) {
  if (!existsSync(path)) throw fail('FIXTURE_INVALID', `fixture is missing ${label} at ${path}`);
}

export function buildReleaseSandbox({ cacheDir, fixture, fixtureDir, tempRoot, runner = defaultRunner }) {
  checkPrepared({ dir: cacheDir, fixture });

  const seedOverlay = join(fixtureDir, 'seed');
  const patch = join(seedOverlay, 'overlay.patch');
  const documents = ['release.spec.md', 'release.plan.md', 'release.routing.json'];
  for (const name of [...documents, 'seed/overlay.patch', 'seed/package-lock.json', 'seed/.context-index']) {
    requireFile(join(fixtureDir, name), name);
  }

  const runDir = mkdtempSync(join(realpathSync(tempRoot), 'adev-ev1-release-'));
  const root = join(runDir, 'sandbox');
  try {
    const seedTree = join(cacheDir, 'seed');
    cpSync(seedTree, root, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (src) => relative(seedTree, src) !== '.git',
    });

    const git = (argv) => mustSucceed(runner.git([...GIT_FLAGS, ...argv], { cwd: root }), 'FIXTURE_INVALID', `git ${argv[0]}`);
    mustSucceed(runner.git(['init', '-q', '-b', 'main'], { cwd: root }), 'FIXTURE_INVALID', 'git init');
    writeFileSync(join(root, '.git', 'info', 'exclude'), 'node_modules/\n');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'seed']);

    const check = runner.git(['apply', '--check', patch], { cwd: root });
    if (check.status !== 0) {
      throw fail('FIXTURE_PATCH_FAILED', `seed/overlay.patch does not apply to the sandbox seed: ${String(check.stderr).trim()}`);
    }
    mustSucceed(runner.git(['apply', patch], { cwd: root }), 'FIXTURE_PATCH_FAILED', 'git apply seed/overlay.patch');
    cpSync(join(seedOverlay, 'package-lock.json'), join(root, 'package-lock.json'));
    cpSync(join(seedOverlay, '.context-index'), join(root, '.context-index'), { recursive: true });
    mkdirSync(join(root, SPEC_DIR), { recursive: true });
    for (const name of documents) cpSync(join(fixtureDir, name), join(root, SPEC_DIR, name));

    reportStep(root, SPEC_PATH, { step: 'plan', status: 'started' });
    reportStep(root, SPEC_PATH, { step: 'plan', status: 'completed', verdict: 'PASS' });
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'overlay']);
    const runBase = mustSucceed(runner.git(['rev-parse', 'HEAD'], { cwd: root }), 'FIXTURE_INVALID', 'git rev-parse').stdout.trim();

    // Symlinks stay verbatim: .bin entries are relative to the copied tree and must not point back into the cache.
    cpSync(join(cacheDir, 'work', 'node_modules'), join(root, 'node_modules'), {
      recursive: true,
      verbatimSymlinks: true,
      mode: constants.COPYFILE_FICLONE,
    });
    return { root, runDir, runBase, tempRoot };
  } catch (err) {
    rmSync(runDir, { recursive: true, force: true });
    throw err;
  }
}

export function removeSandbox(sandbox) {
  const base = realpathSync(sandbox.tempRoot);
  const target = existsSync(sandbox.runDir) ? realpathSync(sandbox.runDir) : null;
  if (target === null) return;
  if (!inside(base, target)) {
    throw fail('SANDBOX_INVALID', `refusing to delete ${sandbox.runDir}: it is not inside the harness temp root ${sandbox.tempRoot}`);
  }
  rmSync(target, { recursive: true, force: true });
}

function scoreLeg({ leg, tree, cacheDir, scoringRoot, runner, label, setName }) {
  const copy = join(scoringRoot, label);
  cpSync(tree, copy, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (src) => {
      const rel = relative(tree, src);
      return rel !== '.git' && rel !== 'node_modules';
    },
  });
  const modules = existsSync(join(tree, 'node_modules')) ? join(tree, 'node_modules') : join(cacheDir, 'work', 'node_modules');
  symlinkSync(realpathSync(modules), join(copy, 'node_modules'));

  if (leg.files.length === 0) return new Map();
  overlayProbeFiles({ runner, repoDir: join(cacheDir, 'repo'), tree: copy, leg });
  const config = join(copy, PROBE_CONFIG);
  const out = join(scoringRoot, `${label}.json`);
  writeFileSync(config, probeVitestConfig(probeIncludeList(leg.files)));
  const ran = runner.vitest(['--run', `--config=${config}`, '--reporter=json', `--outputFile=${out}`], { cwd: copy });
  // Vitest exits non-zero whenever a case fails, so only a missing or malformed report marks an infrastructure failure.
  if (!hasReport(out)) {
    const tail = String(ran.stderr ?? '').trim().slice(-STDERR_TAIL);
    throw fail('PROBE_RUN_FAILED', `vitest produced no usable report for probe set ${setName} at commit ${leg.commit} (exit ${ran.status}): ${tail}`);
  }
  return readVitestReport(out, copy);
}

function hasReport(path) {
  try {
    return Array.isArray(JSON.parse(readFileSync(path, 'utf8')).testResults);
  } catch {
    return false;
  }
}

// `total` counts every listed case; a skipped, pending or todo case stays in it but is neither passed nor failed.
function tally(cases, statuses) {
  const result = { passed: 0, total: cases.length, failed: [] };
  for (const c of cases) {
    const status = statuses.get(c.name);
    if (status === 'passed') result.passed += 1;
    else if (!NOT_COUNTED.has(status)) result.failed.push(c.name);
  }
  return result;
}

const sum = (parts) => ({ passed: parts.reduce((n, p) => n + p.passed, 0), total: parts.reduce((n, p) => n + p.total, 0) });

export function scoreHiddenProbes({ tree, cacheDir, fixture, runner = defaultRunner }) {
  checkPrepared({ dir: cacheDir, fixture });
  const scoringRoot = mkdtempSync(join(realpathSync(tmpdir()), 'adev-ev1-score-'));
  try {
    const run = (leg, label, setName) => scoreLeg({ leg, tree, cacheDir, scoringRoot, runner, label, setName });
    const by_task = {};
    const raw = [];
    const fair = [];
    const fair_by_task = {};
    for (const t of fixture.probes.tasks) {
      const statuses = run(t, `task-${t.task}`, `task ${t.task}`);
      by_task[t.task] = tally(t.cases, statuses);
      raw.push(by_task[t.task]);
      const fairTally = tally(t.cases.filter((c) => !c.underivable), statuses);
      fair.push(fairTally);
      fair_by_task[t.task] = { passed: fairTally.passed, total: fairTally.total };
    }
    const G = tally(fixture.probes.G.cases, run(fixture.probes.G, 'G', 'G'));
    const R = tally(fixture.probes.R.cases, run(fixture.probes.R, 'R', 'R'));
    return { raw: sum(raw), fair: sum(fair), by_task, fair_by_task, G, R };
  } finally {
    rmSync(scoringRoot, { recursive: true, force: true });
  }
}
