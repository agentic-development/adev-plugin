#!/usr/bin/env node
// Re-run the quality gate on a recorded release-replay run's final code: the
// fixture sandbox is rebuilt from the prepared cache, the run's patch applied,
// and `npm test` run alone on this machine. The gate the run was written with
// stays as `quality_gates.original`, so a regate never hides a first failure,
// and regating twice keeps the same original.
//
// A regate answers one question: did the code fail, or did the machine the
// gate ran on? It is for results whose gate ran beside other runs' gates.
//
//   node tests/evals/implement-rigor-ladder/regate-quality.mjs [--results-dir <dir>] [--dry-run] <result.json>...

import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadReleaseFixture } from './release-replay-fixture.mjs';
import { buildReleaseSandbox, removeSandbox } from './release-replay-sandbox.mjs';
import { RELEASE_REPLAY_FIXTURE, runQualityGates } from './run-ab-eval.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REGATE_RULE = 'regate-isolated';

function rebuildAndGate(result, patchPath) {
  const sandbox = buildReleaseSandbox({
    cacheDir: result.fixture_cache.dir,
    fixture: loadReleaseFixture(RELEASE_REPLAY_FIXTURE.dir),
    fixtureDir: RELEASE_REPLAY_FIXTURE.dir,
    tempRoot: tmpdir(),
  });
  try {
    execFileSync('git', ['apply', '--binary', patchPath], { cwd: sandbox.root, stdio: ['ignore', 'pipe', 'pipe'] });
    return runQualityGates({ root: sandbox.root, env: process.env });
  } finally {
    removeSandbox(sandbox);
  }
}

export function regateResult(result, { resultsDir, rebuild = rebuildAndGate, now = () => new Date().toISOString() }) {
  const previous = result.metrics.quality_gates;
  const original = previous.original ?? previous;
  const gate = rebuild(result, join(resultsDir, result.patch.path));
  return {
    ...result,
    metrics: { ...result.metrics, quality_gates: { ...gate, rule: REGATE_RULE, regated_at: now(), original } },
  };
}

function main(argv) {
  let resultsDir = join(HERE, 'results', 'release-replay-hono');
  let dryRun = false;
  const names = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--results-dir') resultsDir = resolve(argv[++i] ?? '');
    else if (argv[i] === '--dry-run') dryRun = true;
    else if (argv[i].startsWith('--')) {
      console.error(`unknown argument '${argv[i]}'`);
      return 2;
    } else names.push(basename(argv[i]));
  }
  if (names.length === 0) {
    console.error('name at least one result file');
    return 2;
  }
  for (const name of names) {
    const before = JSON.parse(readFileSync(join(resultsDir, name), 'utf8'));
    const after = regateResult(before, { resultsDir });
    const g = after.metrics.quality_gates;
    console.log(`${name}: ${g.original.pass ? 'pass' : 'FAIL'} -> ${g.pass ? 'pass' : 'FAIL'} (${JSON.stringify(g.tests)})`);
    if (!dryRun) writeFileSync(join(resultsDir, name), `${JSON.stringify(after, null, 2)}\n`);
  }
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
  process.exitCode = main(process.argv.slice(2));
}
