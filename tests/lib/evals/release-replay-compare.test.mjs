import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createTempDir, cleanupTempDir } from '../../helpers.mjs';

const HARNESS = join(import.meta.dirname, '../../evals/implement-rigor-ladder/run-ab-eval.mjs');
const REF = 'a'.repeat(40);
const PREPARED = '2026-01-01T00:00:00.000Z';

const tally = (passed, total) => ({ passed, total });
const esc = (provisional, final, reviewed, cycles, findings, probe) => ({
  provisional, final, source: 'x', floor_legs: [], floor_cap: null, reviewed, cycles, findings,
  probe_fair: probe ? tally(probe[0], probe[1]) : null,
});

function result(arm, run, { fair, raw, G, R, cost, wall, escalation = null, valid = true, prepared = PREPARED }) {
  return {
    arm,
    ref: REF,
    run,
    valid,
    invalid_reasons: valid ? [] : ['x'],
    fixture_cache: { dir: '/nowhere', prepared_at: prepared },
    metrics: {
      process_wall_clock_ms: wall,
      cost_usd: cost,
      tokens: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      hidden_probes: { raw: tally(...raw), fair: tally(...fair), by_task: {}, fair_by_task: {} },
      upstream_defects: { G, R },
      escalation,
    },
  };
}

function seed(dir) {
  const files = {
    'full-1.json': result('full', 1, {
      fair: [18, 20], raw: [17, 20], G: 'avoided', R: 'kept', cost: 10, wall: 100000,
      escalation: { 1: esc('full', 'full', true, 2, 2, [9, 10]), 2: esc('quick', 'quick', true, 1, 0, [9, 10]) },
    }),
    'full-2.json': result('full', 2, {
      fair: [16, 20], raw: [15, 20], G: 'introduced', R: 'kept', cost: 12, wall: 120000,
      escalation: { 1: esc('full', 'full', true, 1, null, [8, 10]) },
    }),
    'full-3.json': result('full', 3, {
      fair: [0, 20], raw: [0, 20], G: 'introduced', R: 'regressed', cost: 999, wall: 9999999, valid: false,
      escalation: { 1: esc('full', 'full', true, 3, 9, [0, 10]) },
    }),
    'quick-1.json': result('quick', 1, {
      fair: [18, 20], raw: [17, 20], G: 'avoided', R: 'kept', cost: 8, wall: 80000,
      escalation: { 1: esc('quick', 'quick', true, 1, 0, [9, 10]) },
    }),
    'lite-1.json': result('lite', 1, {
      fair: [17, 20], raw: [16, 20], G: 'avoided', R: 'kept', cost: 5, wall: 50000,
      escalation: { 1: esc('lite', 'lite', false, null, null, [9, 10]), 2: esc('lite', 'quick', true, 2, 1, [8, 10]) },
    }),
    'lite-2.json': result('lite', 2, {
      fair: [15, 20], raw: [14, 20], G: 'avoided', R: 'regressed', cost: 7, wall: 70000, prepared: '2026-02-02T00:00:00.000Z',
      escalation: { 1: esc('lite', 'lite', false, null, null, [6, 10]), 2: esc('quick', 'quick', true, 1, null, [9, 10]) },
    }),
    'plain-1.json': { ...result('plain', 1, { fair: [14, 20], raw: [12, 20], G: 'introduced', R: 'kept', cost: 18, wall: 180000 }), adev: false },
    'plain-2.json': { ...result('plain', 2, { fair: [12, 20], raw: [10, 20], G: 'introduced', R: 'regressed', cost: 22, wall: 220000 }), adev: false },
  };
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), JSON.stringify(body));
}

function compare(args) {
  const env = { ...process.env, ADEV_EVAL_CACHE: 'not/absolute' };
  delete env.XDG_CACHE_HOME;
  const r = spawnSync('node', [HARNESS, '--compare', '--fixture', 'release-replay-hono', ...args], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout + r.stderr, /INVALID_CACHE_DIR/);
  return r.stdout;
}

const rowsOf = (dir) => JSON.parse(compare(['--results-dir', dir, '--json'])).rows;

test('--compare --fixture release-replay-hono prints every column per arm present with expected values and reads no cache', () => {
  const dir = createTempDir();
  try {
    seed(dir);
    const before = readdirSync(dir).sort();
    const rows = rowsOf(dir);
    assert.deepEqual(rows.map((r) => r.arm), ['full', 'quick', 'lite', 'plain', 'pooled']);

    const full = rows.find((r) => r.arm === 'full');
    assert.equal(full.runs, 3);
    assert.equal(full.valid_runs, 2);
    assert.equal(full.fair_rate_median, 0.85);
    assert.equal(full.raw_rate_median, 0.8);
    assert.equal(full.G_introduced, 1);
    assert.equal(full.R_regressed, 0);
    assert.equal(full.median_cost_usd, 11);
    assert.equal(full.median_process_wall_clock_ms, 110000);
    assert.equal(full.wall_clock_vs_full, null);
    assert.equal(full.cost_vs_full, null);
    assert.equal(full.wall_clock_vs_plain, 0.55);
    assert.equal(full.cost_vs_plain, 0.55);
    assert.deepEqual(full.review_yield, { rate: 0.3333, findings_unrecorded: 1 });
    assert.deepEqual(full.fair_rate_lite_vs_reviewed, { lite: null, reviewed: 0.8667 });
    assert.deepEqual(full.prepared_at, [PREPARED]);

    const lite = rows.find((r) => r.arm === 'lite');
    assert.equal(lite.fair_rate_median, 0.8);
    assert.equal(lite.raw_rate_median, 0.75);
    assert.equal(lite.G_introduced, 0);
    assert.equal(lite.R_regressed, 1);
    assert.equal(lite.median_cost_usd, 6);
    assert.equal(lite.median_process_wall_clock_ms, 60000);
    assert.equal(lite.wall_clock_vs_full, 0.5455);
    assert.equal(lite.cost_vs_full, 0.5455);
    assert.equal(lite.wall_clock_vs_plain, 0.3);
    assert.equal(lite.cost_vs_plain, 0.3);
    assert.deepEqual(lite.review_yield, { rate: 0.5, findings_unrecorded: 1 });
    assert.deepEqual(lite.escalation, { escalated_above_lite: { reviewed: 1, yielding: 1, rate: 1 } });
    assert.deepEqual(lite.fair_rate_lite_vs_reviewed, { lite: 0.75, reviewed: 0.85 });
    assert.deepEqual(lite.prepared_at, [PREPARED, '2026-02-02T00:00:00.000Z']);

    const quick = rows.find((r) => r.arm === 'quick');
    assert.deepEqual(quick.review_yield, { rate: 0, findings_unrecorded: 0 });
    assert.deepEqual(quick.fair_rate_lite_vs_reviewed, { lite: null, reviewed: 0.9 });
    assert.equal(quick.cost_vs_full, 0.7273);

    assert.deepEqual(readdirSync(dir).sort(), before);
  } finally {
    cleanupTempDir(dir);
  }
});

test('plain prints n/a for review yield and escalation columns', () => {
  const dir = createTempDir();
  try {
    seed(dir);
    const plain = rowsOf(dir).find((r) => r.arm === 'plain');
    assert.equal(plain.fair_rate_median, 0.65);
    assert.equal(plain.raw_rate_median, 0.55);
    assert.equal(plain.G_introduced, 2);
    assert.equal(plain.R_regressed, 1);
    assert.equal(plain.median_cost_usd, 20);
    assert.equal(plain.median_process_wall_clock_ms, 200000);
    assert.equal(plain.wall_clock_vs_full, 1.8182);
    assert.equal(plain.cost_vs_full, 1.8182);
    assert.equal(plain.wall_clock_vs_plain, null);
    assert.equal(plain.review_yield, 'n/a');
    assert.equal(plain.escalation, 'n/a');
    assert.equal(plain.fair_rate_lite_vs_reviewed, 'n/a');

    const table = compare(['--results-dir', dir]);
    const line = table.split('\n').find((l) => l.startsWith('| plain |'));
    assert.match(line, /\| n\/a \| n\/a \| n\/a \|/);
  } finally {
    cleanupTempDir(dir);
  }
});

test('the pooled row carries fair rate at lite vs reviewed across all adev arms', () => {
  const dir = createTempDir();
  try {
    seed(dir);
    const pooled = rowsOf(dir).find((r) => r.arm === 'pooled');
    assert.equal(pooled.runs, 6);
    assert.equal(pooled.valid_runs, 5);
    assert.equal(pooled.fair_rate_median, 0.85);
    assert.equal(pooled.G_introduced, 1);
    assert.equal(pooled.R_regressed, 1);
    assert.deepEqual(pooled.review_yield, { rate: 0.3333, findings_unrecorded: 2 });
    assert.deepEqual(pooled.fair_rate_lite_vs_reviewed, { lite: 0.75, reviewed: 0.8667 });

    const table = compare(['--results-dir', dir]);
    assert.match(table, /^\| pooled \|/m);
    assert.match(table, /75% vs 86\.7%/);
  } finally {
    cleanupTempDir(dir);
  }
});

test('an explicit --results-dir is read directly, so a directory holding only a release-replay-hono subdirectory has no arm results', () => {
  const dir = createTempDir();
  try {
    mkdirSync(join(dir, 'release-replay-hono'));
    seed(join(dir, 'release-replay-hono'));
    assert.match(compare(['--results-dir', dir]), /no arm results in/);
  } finally {
    cleanupTempDir(dir);
  }
});

test('--ref keeps only the runs recorded at that ref', () => {
  const dir = createTempDir();
  try {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', cwd: import.meta.dirname }).trim();
    const mk = (run, ref, cost) => ({ ...result('lite', run, { fair: [18, 20], raw: [17, 20], G: 'avoided', R: 'kept', cost, wall: 50000, escalation: {} }), ref });
    writeFileSync(join(dir, 'lite-1.json'), JSON.stringify(mk(1, head, 5)));
    writeFileSync(join(dir, 'lite-2.json'), JSON.stringify(mk(2, REF, 9)));
    const all = rowsOf(dir).find((r) => r.arm === 'lite');
    assert.equal(all.runs, 2);
    assert.equal(all.median_cost_usd, 7);
    const rows = JSON.parse(compare(['--results-dir', dir, '--ref', head, '--json'])).rows;
    const lite = rows.find((r) => r.arm === 'lite');
    assert.equal(lite.runs, 1);
    assert.equal(lite.median_cost_usd, 5);
  } finally {
    cleanupTempDir(dir);
  }
});
