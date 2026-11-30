import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { createTempDir, cleanupTempDir, writeFixture } from '../../helpers.mjs';

export const FAKE_REPOSITORY = 'https://example.invalid/fake.git';
export const TASK_CASE = 'src/task.test.ts > task works';
export const R_CASE = 'src/r.test.ts > r holds';

const LOCKFILE = '{"lockfileVersion":3}\n';
export const SEED_PACKAGE_JSON = '{\n  "name": "fake",\n  "scripts": {\n    "test": "tsc && vitest --run"\n  }\n}\n';
export const PATCHED_PACKAGE_JSON = SEED_PACKAGE_JSON.replace('tsc && vitest --run', 'vitest --run --project main --coverage.enabled=false');
export const SEED_VITEST_CONFIG = "export default {\n  projects: [\n    './runtime-tests/*/vitest.config.ts',\n    { name: 'main' },\n  ],\n};\n";
export const PATCHED_VITEST_CONFIG = SEED_VITEST_CONFIG.replace("    './runtime-tests/*/vitest.config.ts',\n", '');

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function realGit(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', shell: false });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function commitAll(repo, message) {
  realGit(repo, ['add', '-A']);
  realGit(repo, ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', 'commit', '-m', message]);
  return realGit(repo, ['rev-parse', 'HEAD']);
}

// Options (all default off):
//   brokenPatch          overlay.patch does not apply to the seed
//   tamperedLockfile     fixture.json pins a lockfile hash that does not match seed/package-lock.json
//   npmMutatesLockfile   the fake npm rewrites package-lock.json in its cwd
//   npmThrows            the fake npm throws
//   seedSuitePasses      false makes the seed-suite vitest call exit 1 (default true)
//   taskPassesOnSeed     the task case is reported passed on the seed
//   taskCaseAbsent       the task case is missing from the report (probe file could not load)
//   rFailsOnSeed         the R case is reported failed on the seed
//   nodeMajor            node_major recorded in fixture.json (default: the running major)
//   repository           repository recorded in fixture.json
//   binaryProbe          the task probe file holds a byte that is not valid UTF-8
//   reportOverride       function (cwd) => testResults[] that replaces the scripted report of every config run;
//                        also settable later through setReportOverride(fn), e.g. after prepare has calibrated
//
// runner.calls holds one entry per call: { tool, argv, cwd }, with argv exactly as
// prepareFixture passed it (before the fake rewrites the clone source).
export function fakeUpstream(options = {}) {
  const {
    brokenPatch = false,
    tamperedLockfile = false,
    npmMutatesLockfile = false,
    npmThrows = false,
    seedSuitePasses = true,
    taskPassesOnSeed = false,
    taskCaseAbsent = false,
    rFailsOnSeed = false,
    nodeMajor = Number.parseInt(process.version.slice(1), 10),
    repository = FAKE_REPOSITORY,
    binaryProbe = false,
  } = options;
  let reportOverride = options.reportOverride ?? null;

  const root = createTempDir();
  const repoDir = join(root, 'upstream');
  const fixtureDir = join(root, 'fixture');
  const cacheDir = join(root, 'cache');
  mkdirSync(repoDir, { recursive: true });

  realGit(repoDir, ['init', '-q', '-b', 'main']);
  writeFixture(repoDir, 'package.json', SEED_PACKAGE_JSON);
  writeFixture(repoDir, 'vitest.config.ts', SEED_VITEST_CONFIG);
  writeFixture(repoDir, 'src/a.ts', 'export const a = 1;\n');
  const seedSha = commitAll(repoDir, 'seed');

  writeFixture(repoDir, 'package.json', PATCHED_PACKAGE_JSON);
  writeFixture(repoDir, 'vitest.config.ts', PATCHED_VITEST_CONFIG);
  const goodPatch = realGit(repoDir, ['diff']) + '\n';
  realGit(repoDir, ['checkout', '--', '.']);
  const badPatch = goodPatch.replace('-    "test": "tsc && vitest --run"', '-    "test": "something else"');

  const taskFile = binaryProbe ? Buffer.concat([Buffer.from('export const t = 1; // '), Buffer.from([0xff, 0xfe]), Buffer.from('\n')]) : 'export const t = 1;\n';
  writeFixture(repoDir, 'src/task.test.ts', taskFile);
  const taskSha = commitAll(repoDir, 'task probe');

  const rFile = 'export const r = 1;\n';
  writeFixture(repoDir, 'src/r.test.ts', rFile);
  const rSha = commitAll(repoDir, 'r probe');

  writeFixture(fixtureDir, 'seed/overlay.patch', brokenPatch ? badPatch : goodPatch);
  writeFixture(fixtureDir, 'seed/package-lock.json', LOCKFILE);
  const fixtureJson = {
    repository,
    seed_sha: seedSha,
    window_end_sha: rSha,
    node_major: nodeMajor,
    lockfile_sha256: tamperedLockfile ? 'f'.repeat(64) : sha256(LOCKFILE),
  };
  writeFixture(fixtureDir, 'fixture.json', `${JSON.stringify(fixtureJson, null, 2)}\n`);
  const probes = {
    tasks: [
      {
        task: 1,
        commit: taskSha,
        files: [{ path: 'src/task.test.ts', sha256: sha256(taskFile) }],
        cases: [{ name: TASK_CASE }],
      },
    ],
    G: { commit: taskSha, files: [], cases: [] },
    R: {
      commit: rSha,
      files: [{ path: 'src/r.test.ts', sha256: sha256(rFile) }],
      cases: [{ name: R_CASE }],
    },
  };
  writeFixture(fixtureDir, 'release.spec.md', '# Release spec\n');
  writeFixture(fixtureDir, 'release.plan.md', '# Release plan\n');
  writeFixture(fixtureDir, 'release.routing.json', '{"tasks":[]}\n');
  writeFixture(fixtureDir, 'seed/.context-index/manifest.yaml', 'project:\n  name: fake\n');
  writeFixture(fixtureDir, 'probes.json', `${JSON.stringify(probes, null, 2)}\n`);

  const calls = [];

  function spawnTool(cmd, argv, opts) {
    const r = spawnSync(cmd, argv, { cwd: opts?.cwd, encoding: opts?.encoding ?? 'utf8', shell: false });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  }

  const runner = {
    calls,
    git(argv, opts = {}) {
      calls.push({ tool: 'git', argv: [...argv], cwd: opts.cwd });
      const real = [...argv];
      const dashes = real.indexOf('--');
      if (real[0] === 'clone' && dashes !== -1) real[dashes + 1] = repoDir;
      return spawnTool('git', real, opts);
    },
    npm(argv, opts = {}) {
      calls.push({ tool: 'npm', argv: [...argv], cwd: opts.cwd });
      if (npmThrows) throw new Error('fake npm failure');
      mkdirSync(join(opts.cwd, 'node_modules'), { recursive: true });
      writeFileSync(join(opts.cwd, 'node_modules', '.stub'), 'stub\n');
      if (npmMutatesLockfile) writeFileSync(join(opts.cwd, 'package-lock.json'), '{"lockfileVersion":3,"rewritten":true}\n');
      return { status: 0, stdout: '', stderr: '' };
    },
    vitest(argv, opts = {}) {
      calls.push({ tool: 'vitest', argv: [...argv], cwd: opts.cwd });
      const configArg = argv.find((a) => a.startsWith('--config='));
      if (configArg) {
        const entry = calls[calls.length - 1];
        entry.configText = readFileSync(configArg.slice('--config='.length), 'utf8');
        const probe = join(opts.cwd, 'src/task.test.ts');
        if (existsSync(probe)) entry.taskProbeBytes = readFileSync(probe);
      }
      const outArg = argv.find((a) => a.startsWith('--outputFile='));
      const isSeedSuite = !argv.some((a) => a === '--config' || a.startsWith('--config='));
      const results = [];
      const addCase = (file, fullName, status) =>
        results.push({ name: join(opts.cwd, file), assertionResults: [{ fullName, status }] });
      if (!isSeedSuite) {
        if (existsSync(join(opts.cwd, 'src/task.test.ts')) && !taskCaseAbsent) {
          addCase('src/task.test.ts', 'task works', taskPassesOnSeed ? 'passed' : 'failed');
        }
        if (existsSync(join(opts.cwd, 'src/r.test.ts'))) {
          addCase('src/r.test.ts', 'r holds', rFailsOnSeed ? 'failed' : 'passed');
        }
      }
      if (!isSeedSuite && reportOverride) results.splice(0, results.length, ...reportOverride(opts.cwd));
      if (outArg) {
        const out = outArg.slice('--outputFile='.length);
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, JSON.stringify({ testResults: results }));
      }
      const ok = isSeedSuite ? seedSuitePasses : true;
      return { status: ok ? 0 : 1, stdout: '', stderr: '' };
    },
  };

  return {
    fixtureDir,
    cacheDir,
    runner,
    setReportOverride(fn) {
      reportOverride = fn;
    },
    seedSha,
    taskSha,
    rSha,
    repoDir,
    lockfile: LOCKFILE,
    readLockfileAt(dir) {
      return readFileSync(join(dir, 'package-lock.json'), 'utf8');
    },
    cleanup() {
      cleanupTempDir(root);
    },
  };
}
