import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createTempDir, cleanupTempDir } from '../../helpers.mjs';
import * as metrics from '../../evals/implement-rigor-ladder/release-replay-metrics.mjs';
import {
  RATE_LIMITED,
  gateResult,
  parseTestCounts,
  rateLimited,
} from '../../evals/implement-rigor-ladder/run-ab-eval.mjs';
import { removeRunScratch, snapshotScratch } from '../../evals/implement-rigor-ladder/run-scratch.mjs';
import { REGATE_RULE, regateResult } from '../../evals/implement-rigor-ladder/regate-quality.mjs';

const VITEST_PASS = '\n Test Files  122 passed (122)\n      Tests  3771 passed | 28 skipped (3799)\n   Start at  00:34:30\n';
const VITEST_FAIL = ' FAIL  src/a.test.ts > x\n Test Files  1 failed | 121 passed (122)\n      Tests  6 failed | 41 passed (47)\n';

test('parseTestCounts reads the vitest summary, not the Test Files line, through ANSI colour', () => {
  assert.deepEqual(parseTestCounts(VITEST_PASS), { total: 3799, pass: 3771, fail: 0 });
  assert.deepEqual(parseTestCounts(VITEST_FAIL), { total: 47, pass: 41, fail: 6 });
  assert.deepEqual(parseTestCounts('\u001b[2m      Tests \u001b[22m \u001b[1m\u001b[32m5 passed\u001b[39m\u001b[22m\u001b[90m (5)\u001b[39m\n'), { total: 5, pass: 5, fail: 0 });
  assert.deepEqual(parseTestCounts('ℹ tests 8\nℹ pass 7\nℹ fail 1\n'), { total: 8, pass: 7, fail: 1 });
});

test('gateResult keeps the tail of a failing gate and nothing for a passing one', () => {
  const failing = gateResult({ status: 1, stdout: `${'x'.repeat(10000)}${VITEST_FAIL}`, stderr: 'boom\n' });
  assert.equal(failing.pass, false);
  assert.deepEqual(failing.tests, { total: 47, pass: 41, fail: 6 });
  assert.ok(failing.output_tail.endsWith('boom\n'));
  assert.ok(failing.output_tail.includes('6 failed'));
  assert.ok(failing.output_tail.length <= 4000);

  const passing = gateResult({ status: 0, stdout: VITEST_PASS, stderr: '' });
  assert.deepEqual(passing, { command: 'npm test', exit_code: 0, pass: true, tests: { total: 3799, pass: 3771, fail: 0 } });
});

test('rateLimited finds a usage-limit API error row in any transcript', () => {
  const limit = { type: 'assistant', isApiErrorMessage: true, error: 'rate_limit', message: { content: [{ type: 'text', text: "You've hit your 5-hour limit" }] } };
  assert.equal(rateLimited([{ type: 'user' }, limit]), true);
  assert.equal(rateLimited([{ type: 'assistant', isApiErrorMessage: true, error: 'overloaded' }]), false);
  assert.equal(rateLimited([{ type: 'assistant', message: { content: [{ type: 'text', text: 'rate_limit' }] } }]), false);
  assert.equal(RATE_LIMITED, 'rate-limited');
});

test('a rate-limited run counts toward neither side of the contamination share', () => {
  const REF = 'a'.repeat(40);
  const run = (i, reasons = []) => ({
    arm: 'full', ref: REF, run: i, valid: reasons.length === 0, invalid_reasons: reasons,
    metrics: { process_wall_clock_ms: 1, cost_usd: 1, tokens: {}, quality_gates: { pass: true } },
  });
  const full = [run(1), run(2), run(3, ['contamination']), run(4, ['implement-exit-nonzero', RATE_LIMITED]), run(5, ['implement-exit-nonzero', RATE_LIMITED])];
  const report = metrics.evaluateReleaseReplay({ arms: { full }, ref: REF, fixture: { tripwireTask: '5', floorTask: '6' } });
  const validity = report.checks.find((c) => c.id === 'full_validity');
  assert.deepEqual([validity.observed, validity.pass], [1 / 3, false]);
});

test('removeRunScratch removes only top-level scratch entries that appeared during the run and that it wrote', () => {
  const root = createTempDir();
  try {
    mkdirSync(join(root, 'tmp', 'old'), { recursive: true });
    const scratch = realpathSync(join(root, 'tmp'));
    writeFileSync(join(scratch, 'old', 'f'), 'x');
    const before = snapshotScratch([scratch]);

    mkdirSync(join(scratch, 'mine', 'deep'), { recursive: true });
    writeFileSync(join(scratch, 'mine', 'deep', 'p.ts'), 'x');
    writeFileSync(join(scratch, 'perf.txt'), 'x');
    writeFileSync(join(scratch, 'someone-else'), 'x');
    const outside = join(realpathSync(root), 'outside');
    writeFileSync(outside, 'x');
    symlinkSync(outside, join(scratch, 'link'));

    const removed = removeRunScratch(
      [
        join(scratch, 'mine', 'deep', 'p.ts'),
        join(scratch, 'perf.txt'),
        join(scratch, 'old', 'f'),
        join(scratch, 'link'),
        join(scratch, 'gone'),
        scratch,
        outside,
      ],
      before,
    );
    assert.deepEqual(removed.sort(), [join(scratch, 'link'), join(scratch, 'mine'), join(scratch, 'perf.txt')].sort());
    assert.equal(existsSync(join(scratch, 'old', 'f')), true);
    assert.equal(existsSync(join(scratch, 'someone-else')), true);
    assert.equal(existsSync(outside), true, 'a symlink is removed, never followed');
  } finally {
    cleanupTempDir(root);
  }
});

test('regateResult records the new gate and keeps the first one, and a second regate keeps the same original', () => {
  const original = { command: 'npm test', exit_code: 1, pass: false, tests: null };
  const result = { arm: 'plain', patch: { path: 'p.patch' }, metrics: { quality_gates: original } };
  const gate = { command: 'npm test', exit_code: 0, pass: true, tests: { total: 5, pass: 5, fail: 0 } };
  const seen = [];
  const rebuild = (r, patchPath) => {
    seen.push(patchPath);
    return gate;
  };

  const once = regateResult(result, { resultsDir: '/results', rebuild, now: () => '2026-12-05T00:00:00.000Z' });
  assert.deepEqual(seen, ['/results/p.patch']);
  assert.deepEqual(once.metrics.quality_gates, { ...gate, rule: REGATE_RULE, regated_at: '2026-12-05T00:00:00.000Z', original });
  assert.equal(result.metrics.quality_gates, original, 'the input is not mutated');

  const twice = regateResult(once, { resultsDir: '/results', rebuild, now: () => 'later' });
  assert.deepEqual(twice.metrics.quality_gates.original, original);
});
