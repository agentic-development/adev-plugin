#!/usr/bin/env node
// Score EV-1 quality rubrics R1 (test strength) and R2 (scope discipline) for
// recorded release-replay-hono results, from each result's patch. Never run
// this beside a live run: mutation testing is CPU-heavy and would skew that
// run's wall clock.
//
//   node tests/evals/implement-rigor-ladder/score-rubrics.mjs --ref <sha-prefix>
//     [--results-dir <dir>] [--cache <dir>] [--max-mutants 40] [--mutant-timeout 120]
//     [--dry-run] [<result.json>...]
//   node tests/evals/implement-rigor-ladder/score-rubrics.mjs --summary [<rubrics.json>]
//
// Without result names, every valid result at --ref is scored. A named result
// is scored whether or not it is valid.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readTaskFiles } from '../../../lib/test-strategies/task-files.mjs';
import { parsePatch, mutantsForLines, sampleMutants, scopeDiscipline, scoreTestStrength } from './quality-rubrics.mjs';
import { checkPrepared, loadReleaseFixture, resolveCacheDir } from './release-replay-fixture.mjs';
import { buildReleaseSandbox, removeSandbox } from './release-replay-sandbox.mjs';
import { RELEASE_REPLAY_FIXTURE } from './run-ab-eval.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const median = (xs) => {
  const v = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round(((v[m - 1] + v[m]) / 2) * 10000) / 10000;
};

async function declaredFiles(fixture) {
  const plan = join(RELEASE_REPLAY_FIXTURE.dir, 'release.plan.md');
  const all = new Set();
  for (const t of fixture.probes.tasks) {
    const { targetPaths } = await readTaskFiles(plan, String(t.task));
    for (const p of targetPaths) all.add(p);
  }
  return [...all];
}

function upstreamSourceLines(fixture, repoDir) {
  let n = 0;
  for (const t of fixture.probes.tasks) {
    const out = execFileSync('git', ['diff', '--numstat', `${t.commit}^`, t.commit], { cwd: repoDir, encoding: 'utf8' });
    for (const row of out.trim().split('\n').filter(Boolean)) {
      const [added, removed, path] = row.split('\t');
      if (path.startsWith('src/') && !TEST_FILE.test(path) && added !== '-') n += Number(added) + Number(removed);
    }
  }
  return n;
}

function siblingTests(root, file) {
  const dir = join(root, dirname(file));
  return readdirSync(dir).filter((f) => /\.test\.[cm]?[jt]sx?$/.test(f)).map((f) => join(dirname(file), f));
}

// A timeout SIGKILLs vitest itself, not its fork workers, which are reparented
// to init and keep spinning on a looping mutant. Unkilled, they pile up across
// mutants until every later test run times out and counts as a kill.
export function killSandboxProcesses(root) {
  const pattern = realpathSync(root).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  spawnSync('pkill', ['-9', '-f', pattern]);
}

function makeRunTests(root, timeoutMs) {
  const vitest = join(root, 'node_modules', '.bin', 'vitest');
  return ({ file, text }) => {
    const tests = siblingTests(root, file);
    if (tests.length === 0) return { exitCode: 1, noTests: true };
    const path = join(root, file);
    const original = readFileSync(path, 'utf8');
    if (text !== undefined) writeFileSync(path, text);
    try {
      const r = spawnSync(vitest, ['--run', '--project', 'main', '--coverage.enabled=false', ...tests], {
        cwd: root,
        env: { ...process.env, CI: '1' },
        encoding: 'utf8',
        timeout: timeoutMs,
        killSignal: 'SIGKILL',
        maxBuffer: 32 * 1024 * 1024,
      });
      return { exitCode: r.status, timedOut: r.error?.code === 'ETIMEDOUT' || r.signal === 'SIGKILL' };
    } finally {
      killSandboxProcesses(root);
      if (text !== undefined) writeFileSync(path, original);
    }
  };
}

function scoreResult({ result, name, resultsDir, cacheDir, fixture, declared, upstreamLines, opts }) {
  const patchText = readFileSync(join(resultsDir, result.patch.path), 'utf8');
  const files = parsePatch(patchText);
  const scope = scopeDiscipline(files, { declared, upstreamSourceLines: upstreamLines });
  const sandbox = buildReleaseSandbox({ cacheDir, fixture, fixtureDir: RELEASE_REPLAY_FIXTURE.dir, tempRoot: tmpdir() });
  try {
    const apply = spawnSync('git', ['apply', '--binary', join(resultsDir, result.patch.path)], { cwd: sandbox.root, encoding: 'utf8' });
    if (apply.status !== 0) return { arm: result.arm, scope, error: 'patch-failed' };
    const pool = files
      .filter((f) => f.path.startsWith('src/') && !TEST_FILE.test(f.path) && f.added.length > 0 && existsSync(join(sandbox.root, f.path)))
      .flatMap((f) => mutantsForLines(readFileSync(join(sandbox.root, f.path), 'utf8'), f.added).map((m) => ({ ...m, file: f.path })));
    const sample = sampleMutants(pool, { max: opts.maxMutants, seed: name });
    if (opts.dryRun) return { arm: result.arm, scope, mutant_pool: pool.length, mutants_sampled: sample.length };
    const testStrength = scoreTestStrength(sample, { runTests: makeRunTests(sandbox.root, opts.mutantTimeoutMs) });
    return { arm: result.arm, scope, test_strength: { ...testStrength, mutant_pool: pool.length } };
  } finally {
    removeSandbox(sandbox);
  }
}

export function summarizeRubrics(rubrics) {
  const byArm = {};
  for (const r of Object.values(rubrics.results)) (byArm[r.arm] ??= []).push(r);
  return Object.fromEntries(
    Object.entries(byArm).sort().map(([arm, rows]) => [
      arm,
      {
        runs: rows.length,
        test_strength: median(rows.map((r) => r.test_strength?.score)),
        timed_out: rows.reduce((n, r) => n + (r.test_strength?.timed_out ?? 0), 0),
        undeclared_source_files: median(rows.map((r) => r.scope.undeclared_source_files.length)),
        source_vs_upstream: median(rows.map((r) => r.scope.source_vs_upstream)),
        test_to_source: median(rows.map((r) => r.scope.test_to_source)),
      },
    ]),
  );
}

function parseArgs(argv) {
  const opts = { resultsDir: join(HERE, 'results', 'release-replay-hono'), cache: null, ref: null, maxMutants: 40, mutantTimeoutMs: 120000, dryRun: false, summary: false, names: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--results-dir') opts.resultsDir = resolve(argv[++i] ?? '');
    else if (a === '--cache') opts.cache = argv[++i];
    else if (a === '--ref') opts.ref = argv[++i];
    else if (a === '--max-mutants') opts.maxMutants = Number(argv[++i]);
    else if (a === '--mutant-timeout') opts.mutantTimeoutMs = Number(argv[++i]) * 1000;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--summary') opts.summary = true;
    else if (a.startsWith('--')) throw new Error(`unknown argument '${a}'`);
    else opts.names.push(basename(a));
  }
  return opts;
}

async function main(argv) {
  const opts = parseArgs(argv);
  if (opts.summary) {
    const file = opts.names[0]
      ? join(opts.resultsDir, opts.names[0])
      : readdirSync(opts.resultsDir).filter((f) => /^rubrics-.*\.json$/.test(f)).sort().map((f) => join(opts.resultsDir, f)).at(-1);
    if (!file) throw new Error('no rubrics file found');
    console.log(JSON.stringify(summarizeRubrics(JSON.parse(readFileSync(file, 'utf8'))), null, 2));
    return 0;
  }
  if (!opts.ref && opts.names.length === 0) throw new Error('pass --ref <sha-prefix> or name result files');
  const fixture = loadReleaseFixture(RELEASE_REPLAY_FIXTURE.dir);
  const { dir } = resolveCacheDir({ flag: opts.cache, env: process.env });
  checkPrepared({ dir, fixture });
  const declared = await declaredFiles(fixture);
  const upstreamLines = upstreamSourceLines(fixture, join(dir, 'repo'));

  const names = opts.names.length
    ? opts.names
    : readdirSync(opts.resultsDir).filter((f) => /^(full|quick|lite|plain)-.*\.json$/.test(f)).sort();
  const results = {};
  for (const name of names) {
    const result = JSON.parse(readFileSync(join(opts.resultsDir, name), 'utf8'));
    if (opts.names.length === 0 && (!result.valid || !String(result.ref).startsWith(opts.ref))) continue;
    const started = Date.now();
    results[name] = scoreResult({ result, name, resultsDir: opts.resultsDir, cacheDir: dir, fixture, declared, upstreamLines, opts });
    const r = results[name];
    console.log(`${name}: ${r.error ?? (opts.dryRun ? `${r.mutants_sampled}/${r.mutant_pool} mutants` : `R1 ${r.test_strength.killed}/${r.test_strength.mutants} (${r.test_strength.timed_out} timed out)`)}, ${r.scope.undeclared_source_files.length} undeclared, ${r.scope.source_vs_upstream}x upstream (${Math.round((Date.now() - started) / 1000)}s)`);
  }
  if (opts.dryRun) return 0;
  const out = {
    fixture: RELEASE_REPLAY_FIXTURE.id,
    ref: opts.ref,
    scored_at: new Date().toISOString(),
    options: { max_mutants: opts.maxMutants, mutant_timeout_ms: opts.mutantTimeoutMs },
    upstream_source_lines: upstreamLines,
    results,
  };
  const file = join(opts.resultsDir, `rubrics-${out.scored_at.replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`wrote ${file}`);
  console.log(JSON.stringify(summarizeRubrics(out), null, 2));
  return 0;
}

function invokedDirectly() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`score-rubrics: ${err.message}\n`);
      process.exitCode = 1;
    },
  );
}
