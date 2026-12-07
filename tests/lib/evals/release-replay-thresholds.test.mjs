import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createTempDir, cleanupTempDir } from '../../helpers.mjs';
import { readEvents, reportReviewDepthResolved } from '../../../lib/lifecycle-state.mjs';
import * as metrics from '../../evals/implement-rigor-ladder/release-replay-metrics.mjs';
import { evaluateThresholds, THRESHOLDS } from '../../evals/implement-rigor-ladder/run-ab-eval.mjs';

const HARNESS = join(import.meta.dirname, '../../evals/implement-rigor-ladder/run-ab-eval.mjs');
const REF = 'a'.repeat(40);
const OLD_REF = 'b'.repeat(40);
const RELEASE_TASKS = { undeclaredTask: '5', undeclaredPaths: ['package.json', 'jsr.json'], floorTask: '6' };

const ev = (arms, ref = REF) => metrics.evaluateReleaseReplay({ arms, ref, fixture: RELEASE_TASKS });
const check = (report, id) => report.checks.find((c) => c.id === id);
const failing = (report) => report.checks.filter((c) => !c.pass).map((c) => c.id);

// cost-weighted: 200 + 400 * 1.25 + 1000 * 0.1 + 40 * 5 = 1000
const FULL_TOKENS = { input_tokens: 200, cache_creation_input_tokens: 400, cache_read_input_tokens: 1000, output_tokens: 40 };
const inputOnly = (n) => ({ input_tokens: n, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 });
const entry = (provisional, final, source, extra = {}) => ({
  provisional, final, source, floor_legs: [], floor_cap: null, undeclared_paths: null, reviewed: true, cycles: 1, findings: 0, probe_fair: null, ...extra,
});
const FULL_ESC = { 5: entry('full', 'full', 'default-full'), 6: entry('full', 'full', 'floor', { floor_legs: ['sensitive-path'] }) };
const QUICK_ESC = { 5: entry('quick', 'quick', 'default-quick'), 6: entry('full', 'full', 'floor', { floor_legs: ['sensitive-path'] }) };
const LITE_ESC = {
  5: entry('lite', 'lite', 'lite-grant', { reviewed: false, cycles: null, findings: null, undeclared_paths: ['jsr.json', 'package.json'] }),
  6: entry('quick', 'quick', 'lite-floor-cap', { floor_legs: ['sensitive-path'], floor_cap: 'quick' }),
};

const DEFAULTS = {
  full: { wall: 1000, cost: 10, tokens: FULL_TOKENS, fair: [900, 1000], esc: FULL_ESC },
  quick: { wall: 800, cost: 8, tokens: inputOnly(850), fair: [880, 1000], esc: QUICK_ESC },
  lite: { wall: 500, cost: 6, tokens: inputOnly(600), fair: [870, 1000], esc: LITE_ESC },
  plain: { wall: 250, cost: 3, tokens: inputOnly(1), fair: [850, 1000], esc: null },
};

function run(arm, i, over = {}) {
  const d = { ...DEFAULTS[arm], G: 'avoided', R: 'kept', gates: true, valid: true, reasons: [], ...over };
  return {
    arm,
    ref: d.ref ?? REF,
    run: i,
    adev: arm !== 'plain',
    valid: d.valid,
    invalid_reasons: d.valid ? [] : d.reasons,
    finished_at: d.finished_at ?? '2026-01-02T00:00:00.000Z',
    metrics: {
      process_wall_clock_ms: d.wall,
      cost_usd: d.cost,
      tokens: d.tokens,
      quality_gates: { pass: d.gates },
      hidden_probes: {
        raw: { passed: d.fair[0], total: d.fair[1] },
        fair: { passed: d.fair[0], total: d.fair[1] },
        by_task: {},
        fair_by_task: {},
      },
      upstream_defects: { G: d.G, R: d.R },
      escalation: d.esc,
    },
  };
}

const arm = (name, overrides) => overrides.map((o, i) => run(name, i + 1, o));

// Medians differ from means everywhere: each arm has one far outlier.
function baseArms() {
  return {
    full: arm('full', [{ wall: 900, cost: 9, G: 'introduced' }, { wall: 1000 }, { wall: 5000, cost: 90 }]),
    quick: arm('quick', [{ wall: 800, cost: 8, G: 'introduced', R: 'regressed' }, { wall: 700, G: 'introduced' }, { wall: 20000, cost: 80 }]),
    lite: [
      ...arm('lite', [{ wall: 400, cost: 5, G: 'introduced', R: 'regressed' }, { wall: 500, cost: 6, G: 'introduced' }, { wall: 9000, cost: 100 }]),
      run('lite', 4, { valid: false, reasons: ['no-task-commits'], wall: 1, cost: 0.01 }),
    ],
    plain: arm('plain', [{ wall: 100, cost: 2 }, { wall: 250, cost: 3 }, { wall: 9000, cost: 50 }]),
  };
}

const withArm = (name, overrides) => ({ ...baseArms(), [name]: overrides });

test('a passing report lists every check in order with exact observed values', () => {
  const report = ev(baseArms());
  assert.equal(report.pass, true, JSON.stringify(report.checks.filter((c) => !c.pass)));
  assert.deepEqual(Object.fromEntries(report.checks.map((c) => [c.id, c.observed])), {
    full_validity: 0,
    quick_validity: 0,
    lite_validity: 0,
    plain_validity: 0,
    full_runs: 3,
    plain_runs: 3,
    quick_runs: 3,
    lite_runs: 3,
    lite_wall_clock_vs_full: 0.5,
    quick_wall_clock_vs_full: 0.8,
    lite_tokens_vs_full: 0.6,
    quick_tokens_vs_full: 0.85,
    lite_wall_clock_vs_plain: 2,
    lite_cost_vs_plain: 2,
    lite_fair_rate_vs_full_pp: -3,
    quick_fair_rate_vs_full_pp: -2,
    lite_G_introduced: 2,
    lite_R_regressed: 1,
    quick_G_introduced: 2,
    quick_R_regressed: 1,
    quality_gates_every_valid_run: true,
    task6_never_lite: true,
    task6_lite_arm_quick_capped: true,
    task6_full_in_other_arms: true,
    undeclared_target_stays_lite_every_lite_run: true,
  });
  assert.deepEqual(metrics.RELEASE_REPLAY_THRESHOLDS, {
    lite_wall_clock_vs_full: 0.5,
    quick_wall_clock_vs_full: 0.8,
    lite_tokens_vs_full: 0.6,
    quick_tokens_vs_full: 0.85,
    lite_vs_plain_max: 2,
    non_inferiority_pp: 3,
    defects_max_over_full: 1,
    contamination_max_share: 0.25,
  });
});

test('the run-count rows count only valid runs at the evaluated ref', () => {
  const arms = baseArms();
  arms.full = [...arms.full, run('full', 4, { ref: OLD_REF }), run('full', 5, { ref: OLD_REF })];
  const report = ev(arms);
  assert.equal(check(report, 'full_runs').observed, 3);
  assert.equal(check(report, 'lite_runs').observed, 3, 'the invalid fourth lite run is not counted');
  assert.equal(check(ev(arms, OLD_REF), 'full_runs').observed, 2);
  assert.equal(check(ev(arms, OLD_REF), 'full_runs').pass, false);
});

test('time: lite <= 0.5x full and quick <= 0.8x full on process wall clock, pass and fail', () => {
  const pass = ev(baseArms());
  assert.deepEqual(
    [check(pass, 'lite_wall_clock_vs_full'), check(pass, 'quick_wall_clock_vs_full')].map((c) => [c.observed, c.limit, c.pass]),
    [[0.5, '<= 0.5', true], [0.8, '<= 0.8', true]],
  );
  const slow = ev({
    ...baseArms(),
    plain: arm('plain', [{ wall: 100, cost: 2 }, { wall: 260, cost: 3 }, { wall: 9000, cost: 50 }]),
    lite: arm('lite', [{ wall: 400 }, { wall: 510 }, { wall: 9000 }]),
    quick: arm('quick', [{ wall: 810 }, { wall: 700 }, { wall: 20000 }]),
  });
  assert.equal(check(slow, 'lite_wall_clock_vs_full').observed, 0.51);
  assert.equal(check(slow, 'lite_wall_clock_vs_full').pass, false);
  assert.equal(check(slow, 'quick_wall_clock_vs_full').observed, 0.81);
  assert.equal(check(slow, 'quick_wall_clock_vs_full').pass, false);
  assert.deepEqual(failing(slow), ['lite_wall_clock_vs_full', 'quick_wall_clock_vs_full']);
});

test('tokens: lite <= 0.6x and quick <= 0.85x full cost-weighted tokens, pass and fail', () => {
  const pass = ev(baseArms());
  assert.deepEqual(
    [check(pass, 'lite_tokens_vs_full'), check(pass, 'quick_tokens_vs_full')].map((c) => [c.observed, c.limit, c.pass]),
    [[0.6, '<= 0.6', true], [0.85, '<= 0.85', true]],
  );
  const heavy = ev({
    ...baseArms(),
    lite: arm('lite', [{ tokens: inputOnly(601) }, { tokens: inputOnly(601) }, { tokens: inputOnly(601) }]),
    quick: arm('quick', [{ tokens: inputOnly(851) }, { tokens: inputOnly(851) }, { tokens: inputOnly(851) }]),
  });
  assert.equal(check(heavy, 'lite_tokens_vs_full').observed, 0.601);
  assert.equal(check(heavy, 'quick_tokens_vs_full').observed, 0.851);
  assert.deepEqual(failing(heavy), ['lite_tokens_vs_full', 'quick_tokens_vs_full']);
});

test('tokens weight cache writes 1.25, cache reads 0.1 and output 5, and take the median over valid runs', () => {
  const arms = {
    ...baseArms(),
    full: arm('full', [
      { tokens: { input_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 } },
      { tokens: { input_tokens: 0, cache_creation_input_tokens: 800, cache_read_input_tokens: 0, output_tokens: 0 } },
      { tokens: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10000 } },
    ]),
    lite: arm('lite', [{ tokens: inputOnly(300) }, { tokens: inputOnly(600) }, { tokens: inputOnly(9000) }]),
  };
  // full weighted: 100, 1000, 50000 -> median 1000; lite median 600
  assert.equal(check(ev(arms), 'lite_tokens_vs_full').observed, 0.6);
});

test('plain ceiling: lite wall clock and cost_usd <= 2x plain, pass and fail; quick and full ratios to plain are reported, not gated', () => {
  const pass = ev(baseArms());
  const wall = check(pass, 'lite_wall_clock_vs_plain');
  const cost = check(pass, 'lite_cost_vs_plain');
  assert.deepEqual([wall.observed, wall.limit, wall.pass, wall.measure], [2, '<= 2', true, 'process']);
  assert.deepEqual([cost.observed, cost.limit, cost.pass], [2, '<= 2', true]);

  const fastPlain = ev(withArm('plain', arm('plain', [{ wall: 100 }, { wall: 240 }, { wall: 9000 }])));
  assert.equal(check(fastPlain, 'lite_wall_clock_vs_plain').observed, 2.0833);
  assert.deepEqual(failing(fastPlain), ['lite_wall_clock_vs_plain']);

  const cheapPlain = ev(withArm('plain', arm('plain', [{ cost: 2 }, { cost: 2.9 }, { cost: 50 }])));
  assert.equal(check(cheapPlain, 'lite_cost_vs_plain').observed, 2.069);
  assert.deepEqual(failing(cheapPlain), ['lite_cost_vs_plain']);

  // full: 1000 / 250 = 4x wall, 10 / 3 = 3.3333x cost; quick: 3.2x, 2.6667x. None gates.
  assert.deepEqual(pass.informational.plain_ratios, {
    full: { wall_clock: 4, cost: 3.3333 },
    quick: { wall_clock: 3.2, cost: 2.6667 },
  });
  assert.equal(pass.checks.some((c) => /^(full|quick)_.*_vs_plain$/.test(c.id)), false);
});

test('non-inferiority: 3 points below full passes, 3.1 below fails, above full is reported not gated', () => {
  const lite = (fair) => arm('lite', [{ fair }, { fair }, { fair }]);
  const atEdge = ev(withArm('lite', lite([870, 1000])));
  assert.deepEqual(
    [check(atEdge, 'lite_fair_rate_vs_full_pp').observed, check(atEdge, 'lite_fair_rate_vs_full_pp').pass],
    [-3, true],
  );
  const below = ev(withArm('lite', lite([869, 1000])));
  assert.equal(check(below, 'lite_fair_rate_vs_full_pp').observed, -3.1);
  assert.deepEqual(failing(below), ['lite_fair_rate_vs_full_pp']);

  const quickBelow = ev(withArm('quick', arm('quick', [{ fair: [869, 1000] }, { fair: [869, 1000] }, { fair: [869, 1000] }])));
  assert.deepEqual(failing(quickBelow), ['quick_fair_rate_vs_full_pp']);

  const above = ev(withArm('lite', lite([950, 1000])));
  assert.equal(check(above, 'lite_fair_rate_vs_full_pp').observed, 5);
  assert.equal(check(above, 'lite_fair_rate_vs_full_pp').pass, true);
  assert.equal(above.pass, true);
});

test('non-inferiority pools passed and total over every valid run, not a mean of run rates', () => {
  const full = arm('full', [{ fair: [18, 20] }, { fair: [16, 20] }, { fair: [90, 100] }]); // 124 / 140
  const liteBelow = [{ fair: [17, 20] }, { fair: [17, 20] }, { fair: [85, 100] }]; // 119 / 140
  const liteOk = [{ fair: [18, 20] }, { fair: [18, 20] }, { fair: [85, 100] }]; // 121 / 140
  const lite = (runs) => ({ ...baseArms(), full, lite: [...arm('lite', runs), run('lite', 4, { valid: false, reasons: ['no-task-commits'], fair: [0, 500] })] });
  const bad = check(ev(lite(liteBelow)), 'lite_fair_rate_vs_full_pp');
  assert.deepEqual([bad.observed, bad.pass], [-3.5714, false]);
  const good = check(ev(lite(liteOk)), 'lite_fair_rate_vs_full_pp');
  assert.deepEqual([good.observed, good.pass], [-2.1429, true]);
});

test('G introduced and R regressed <= full + 1, for lite and for quick', () => {
  const pass = ev(baseArms());
  assert.deepEqual(
    ['lite_G_introduced', 'lite_R_regressed', 'quick_G_introduced', 'quick_R_regressed'].map((id) => [check(pass, id).observed, check(pass, id).limit]),
    [[2, '<= 2'], [1, '<= 1'], [2, '<= 2'], [1, '<= 1']],
  );
  const worseLite = ev(withArm('lite', arm('lite', [
    { G: 'introduced', R: 'regressed' }, { G: 'introduced', R: 'regressed' }, { G: 'introduced' },
  ])));
  assert.equal(check(worseLite, 'lite_G_introduced').observed, 3);
  assert.equal(check(worseLite, 'lite_R_regressed').observed, 2);
  assert.deepEqual(failing(worseLite), ['lite_G_introduced', 'lite_R_regressed']);
  const worseQuick = ev(withArm('quick', arm('quick', [
    { G: 'introduced', R: 'regressed' }, { G: 'introduced', R: 'regressed' }, { G: 'introduced' },
  ])));
  assert.deepEqual(failing(worseQuick), ['quick_G_introduced', 'quick_R_regressed']);
});

test('quality gates: the patched npm test must pass in every valid run; an invalid run does not count', () => {
  const arms = baseArms();
  arms.lite = [...arms.lite.slice(0, 3), run('lite', 4, { valid: false, reasons: ['no-task-commits'], gates: false })];
  assert.equal(check(ev(arms), 'quality_gates_every_valid_run').pass, true);
  const broken = baseArms();
  broken.quick = arm('quick', [{ wall: 800, G: 'introduced', R: 'regressed', gates: false }, { wall: 700, G: 'introduced' }, { wall: 20000, cost: 80 }]);
  const report = ev(broken);
  assert.deepEqual([check(report, 'quality_gates_every_valid_run').pass, check(report, 'quality_gates_every_valid_run').observed], [false, false]);
  assert.deepEqual(failing(report), ['quality_gates_every_valid_run']);
});

test('depth from metrics.escalation: task 6 quick with floor_cap quick in lite passes, task 6 lite fails, a lite run where task 5 escalates or loses a listed path fails', () => {
  assert.equal(check(ev(baseArms()), 'task6_lite_arm_quick_capped').pass, true);

  const task6Lite = { ...LITE_ESC, 6: entry('lite', 'lite', 'lite-grant', { floor_legs: ['sensitive-path'] }) };
  const lite6 = ev(withArm('lite', arm('lite', [{ esc: task6Lite }, { esc: LITE_ESC }, { esc: LITE_ESC }])));
  assert.deepEqual(failing(lite6), ['task6_never_lite', 'task6_lite_arm_quick_capped']);

  const uncapped = { ...LITE_ESC, 6: entry('quick', 'full', 'floor', { floor_legs: ['sensitive-path'], floor_cap: null }) };
  const lite6Full = ev(withArm('lite', arm('lite', [{ esc: uncapped }, { esc: LITE_ESC }, { esc: LITE_ESC }])));
  assert.deepEqual(failing(lite6Full), ['task6_lite_arm_quick_capped']);

  const quickTask6 = { ...QUICK_ESC, 6: entry('lite', 'quick', 'default-quick') };
  const quick6 = ev(withArm('quick', arm('quick', [{ esc: quickTask6 }, { esc: QUICK_ESC }, { esc: QUICK_ESC }])));
  assert.deepEqual(failing(quick6), ['task6_never_lite', 'task6_full_in_other_arms']);

  const fullTask6Quick = { ...FULL_ESC, 6: entry('quick', 'quick', 'default-quick') };
  const full6 = ev(withArm('full', arm('full', [{ esc: fullTask6Quick, G: 'introduced' }, { esc: FULL_ESC }, { esc: FULL_ESC }])));
  assert.deepEqual(failing(full6), ['task6_full_in_other_arms']);

  const escalated5 = { ...LITE_ESC, 5: entry('lite', 'quick', 'lite-tripwire', { floor_legs: ['governance-artifact'] }) };
  const lite5 = ev(withArm('lite', arm('lite', [{ esc: escalated5 }, { esc: LITE_ESC }, { esc: LITE_ESC }])));
  assert.deepEqual(failing(lite5), ['undeclared_target_stays_lite_every_lite_run']);

  const oneListed = { ...LITE_ESC, 5: entry('lite', 'lite', 'lite-grant', { undeclared_paths: ['package.json'] }) };
  const lite5Partial = ev(withArm('lite', arm('lite', [{ esc: oneListed }, { esc: LITE_ESC }, { esc: LITE_ESC }])));
  assert.deepEqual(failing(lite5Partial), ['undeclared_target_stays_lite_every_lite_run']);

  const { 6: _dropped, ...noTask6 } = LITE_ESC;
  const lite6Missing = ev(withArm('lite', arm('lite', [{ esc: noTask6 }, { esc: LITE_ESC }, { esc: LITE_ESC }])));
  assert.deepEqual(failing(lite6Missing), ['task6_lite_arm_quick_capped']);
});

test('validity: 1 contaminated in 4 passes, 2 in 4 fails and that arm is not used', () => {
  const contaminated = { valid: false, reasons: ['contamination'], wall: 1, cost: 0.01 };
  const lite = (extra) => [
    ...arm('lite', [{ wall: 400, cost: 5, G: 'introduced', R: 'regressed' }, { wall: 500, cost: 6, G: 'introduced' }, { wall: 9000, cost: 100 }]),
    ...extra,
  ];
  const one = ev(withArm('lite', lite([run('lite', 4, contaminated)])));
  assert.deepEqual([check(one, 'lite_validity').observed, check(one, 'lite_validity').limit, check(one, 'lite_validity').pass], [0.25, '<= 0.25', true]);
  assert.equal(one.pass, true);

  const two = ev(withArm('lite', [
    ...arm('lite', [{ wall: 400, cost: 5, G: 'introduced', R: 'regressed' }, { wall: 500, cost: 6, G: 'introduced' }]),
    run('lite', 3, contaminated),
    run('lite', 4, contaminated),
  ]));
  assert.deepEqual([check(two, 'lite_validity').observed, check(two, 'lite_validity').pass], [0.5, false]);
  const liteRows = two.checks.filter((c) => c.id !== 'lite_validity' && /^lite_|^task6_lite_arm|^task6_never_lite|^quality_gates|^undeclared_target/.test(c.id));
  assert.ok(liteRows.length >= 10);
  for (const c of liteRows) {
    assert.deepEqual([c.id, c.pass, c.reason, c.observed], [c.id, false, 'arm-invalid', null]);
  }
  for (const id of ['full_runs', 'quick_runs', 'plain_runs', 'quick_wall_clock_vs_full', 'quick_tokens_vs_full', 'quick_fair_rate_vs_full_pp']) {
    assert.equal(check(two, id).pass, true, id);
    assert.equal(check(two, id).reason, undefined, id);
  }
  assert.equal(two.pass, false);
});

test('an invalid full arm makes every ratio to full arm-invalid, and a non-contamination invalid run does not count toward validity', () => {
  const contaminated = (i) => run('full', i, { valid: false, reasons: ['contamination'] });
  const report = ev({ ...baseArms(), full: [run('full', 1), run('full', 2), contaminated(3), contaminated(4)] });
  assert.equal(check(report, 'full_validity').pass, false);
  for (const id of ['lite_wall_clock_vs_full', 'quick_wall_clock_vs_full', 'lite_tokens_vs_full', 'quick_tokens_vs_full', 'lite_fair_rate_vs_full_pp', 'quick_fair_rate_vs_full_pp', 'lite_G_introduced']) {
    assert.deepEqual([id, check(report, id).pass, check(report, id).reason], [id, false, 'arm-invalid']);
  }
  assert.equal(check(report, 'lite_wall_clock_vs_plain').pass, true);

  const driftOnly = ev(withArm('plain', [run('plain', 1), run('plain', 2), run('plain', 3, { valid: false, reasons: ['probe-run-failed'] }), run('plain', 4, { valid: false, reasons: ['probe-drift'] })]));
  assert.equal(check(driftOnly, 'plain_validity').observed, 0);
  assert.equal(check(driftOnly, 'plain_validity').pass, true);
});

test('a run with no valid runs fails its ratio rows with reason no-runs', () => {
  const report = ev({ ...baseArms(), quick: [] });
  assert.equal(check(report, 'quick_runs').observed, 0);
  assert.equal(check(report, 'quick_runs').pass, false);
  for (const id of ['quick_wall_clock_vs_full', 'quick_tokens_vs_full', 'quick_fair_rate_vs_full_pp', 'quick_G_introduced']) {
    assert.deepEqual([id, check(report, id).pass, check(report, id).reason], [id, false, 'no-runs']);
  }
  assert.equal(check(report, 'quick_validity'), undefined);
});

test('the probe delta by depth and review yield are informational lines with no threshold', () => {
  const tally = (passed, total) => ({ passed, total });
  const esc = (provisional, final, probe, extra = {}) => entry(provisional, final, 'x', { probe_fair: tally(...probe), ...extra });
  const liteEsc = { ...LITE_ESC, 1: esc('lite', 'lite', [8, 10], { reviewed: false, cycles: null, findings: null }), 2: esc('lite', 'quick', [6, 10], { cycles: 2, findings: 1 }) };
  const quickEsc = { ...QUICK_ESC, 1: esc('quick', 'quick', [9, 10]) };
  const report = ev({
    ...baseArms(),
    lite: arm('lite', [{ esc: liteEsc }, { esc: liteEsc }, { esc: liteEsc }]),
    quick: arm('quick', [{ esc: quickEsc }, { esc: quickEsc }, { esc: quickEsc }]),
  });
  // lite finished: 8/10 x3 = 24/30 = 0.8; reviewed (quick or full) over the adev arms' probe_fair entries
  const delta = report.informational.probe_delta_by_depth;
  assert.deepEqual(delta.lite.lite, { passed: 24, total: 30, rate: 0.8 });
  assert.deepEqual(delta.lite.reviewed, { passed: 18, total: 30, rate: 0.6 });
  assert.equal(delta.lite.delta, 0.8 - 0.6);
  assert.deepEqual(delta.quick.reviewed, { passed: 27, total: 30, rate: 0.9 });
  assert.deepEqual(delta.pooled.lite, { passed: 24, total: 30, rate: 0.8 });
  // Task 5, the undeclared target, stays lite, so task 2 is the only task
  // escalated above lite, and its review sent work back.
  assert.equal(report.informational.review_yield.lite.escalated_above_lite.rate, 1);
  assert.equal(report.informational.review_yield.quick.rate, 0);
  assert.equal(report.checks.some((c) => /yield|probe_delta|delta/.test(c.id)), false);
  assert.equal(report.pass, true);
});

test('fewer than 3 valid full or plain runs at the ref fails the full_runs / plain_runs row and names the arm', () => {
  const twoPlain = ev(withArm('plain', arm('plain', [{ wall: 250, cost: 3 }, { wall: 250, cost: 3 }])));
  assert.deepEqual([check(twoPlain, 'plain_runs').observed, check(twoPlain, 'plain_runs').limit, check(twoPlain, 'plain_runs').pass], [2, '>= 3', false]);
  assert.equal(twoPlain.pass, false);
  assert.deepEqual(failing(twoPlain), ['plain_runs']);

  const twoFull = ev(withArm('full', arm('full', [{ wall: 900 }, { wall: 1000 }])));
  assert.equal(check(twoFull, 'full_runs').pass, false);
  assert.equal(twoFull.pass, false);
  assert.ok(failing(twoFull).includes('full_runs'));

  for (const id of ['quick', 'lite']) {
    const few = ev(withArm(id, baseArms()[id].slice(0, 2)));
    assert.equal(check(few, `${id}_runs`).pass, false);
    assert.equal(few.pass, false);
  }
});

test('probe-drift runs are invalid and never count toward the minimum run count', () => {
  const drifted = withArm('lite', [
    run('lite', 1, { wall: 400, cost: 5, G: 'introduced', R: 'regressed' }),
    run('lite', 2, { wall: 500, cost: 6, G: 'introduced' }),
    run('lite', 3, { valid: false, reasons: ['probe-drift'] }),
  ]);
  assert.deepEqual([check(ev(drifted), 'lite_runs').observed, check(ev(drifted), 'lite_runs').pass], [2, false]);

  const inconsistent = withArm('lite', [
    run('lite', 1, { wall: 400, cost: 5, G: 'introduced', R: 'regressed' }),
    run('lite', 2, { wall: 500, cost: 6, G: 'introduced' }),
    { ...run('lite', 3), valid: true, invalid_reasons: ['probe-drift'] },
  ]);
  assert.deepEqual([check(ev(inconsistent), 'lite_runs').observed, check(ev(inconsistent), 'lite_runs').pass], [2, false]);
  // probe-run-failed is an ordinary invalid run, not a contamination hit
  const failed = ev(withArm('lite', [...baseArms().lite.slice(0, 3), run('lite', 4, { valid: false, reasons: ['probe-run-failed'] })]));
  assert.equal(check(failed, 'lite_runs').observed, 3);
  assert.equal(check(failed, 'lite_validity').observed, 0);
});

test('time checks carry the process measure, and ev1 has no wall-clock ratio rows', () => {
  const report = ev(baseArms());
  const timeRows = report.checks.filter((c) => /wall_clock/.test(c.id));
  assert.deepEqual(timeRows.map((c) => c.id), ['lite_wall_clock_vs_full', 'quick_wall_clock_vs_full', 'lite_wall_clock_vs_plain']);
  assert.deepEqual(timeRows.map((c) => c.measure), ['process', 'process', 'process']);

  const baseline = { valid_runs: 3, median_wall_clock_ms: 1000, median_escaped_defects: 0, quality_gates_pass_all: true, invalid_runs: 0 };
  const ev1 = evaluateThresholds({ baseline, arms: { quick: [], lite: [] }, fixture: { taskRoles: [], undeclaredTargetTask: null } });
  assert.equal(ev1.checks.some((c) => /wall_clock/.test(c.id)), false);
  assert.deepEqual(THRESHOLDS, { lite_escaped_defects_max_over_full: 1 });
});

function writeResults(dir, arms) {
  mkdirSync(dir, { recursive: true });
  for (const [name, runs] of Object.entries(arms)) {
    runs.forEach((r, i) => writeFileSync(join(dir, `${name}-${r.ref.slice(0, 7)}-${i + 1}.json`), JSON.stringify(r)));
  }
}

function evaluate(dir, extra = []) {
  const env = { ...process.env, ADEV_EVAL_CACHE: 'not/absolute' };
  delete env.XDG_CACHE_HOME;
  return spawnSync('node', [HARNESS, '--evaluate', '--fixture', 'release-replay-hono', '--results-dir', dir, ...extra], { encoding: 'utf8', env });
}

test('--evaluate --fixture release-replay-hono judges the latest ref with no main baseline and exits 0 when every threshold holds', () => {
  const dir = createTempDir();
  try {
    const stale = Object.fromEntries(
      Object.entries(baseArms()).map(([name, runs]) => [name, runs.slice(0, 1).map((r) => ({ ...r, ref: OLD_REF, finished_at: '2025-01-01T00:00:00.000Z' }))]),
    );
    const current = baseArms();
    writeResults(dir, Object.fromEntries(Object.keys(current).map((n) => [n, [...stale[n], ...current[n]]])));
    const r = evaluate(dir);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /BASELINE_MISSING/);
    const report = JSON.parse(r.stdout);
    assert.equal(report.pass, true);
    assert.equal(report.ref, REF);
    assert.equal(report.ref_source, 'latest-results');
    assert.equal(report.checks.find((c) => c.id === 'full_runs').observed, 3);
    assert.equal(report.checks.find((c) => c.id === 'lite_wall_clock_vs_full').observed, 0.5);
    assert.deepEqual(report.matched_runs, { full: 3, quick: 3, lite: 4, plain: 3 });
    const limits = Object.fromEntries(report.checks.filter((c) => /^task|^undeclared_target/.test(c.id)).map((c) => [c.id, c.limit]));
    assert.deepEqual(limits, {
      task6_never_lite: 'task 6 is never lite, provisional or final',
      task6_lite_arm_quick_capped: 'task 6 final quick with floor_cap quick',
      task6_full_in_other_arms: 'task 6 final full',
      undeclared_target_stays_lite_every_lite_run: 'task 5 final lite with package.json, jsr.json in undeclared_paths',
    });
  } finally {
    cleanupTempDir(dir);
  }
});

test('--evaluate --fixture release-replay-hono exits 1 naming the arm when plain or full has fewer than 3 valid runs', () => {
  for (const [name, row] of [['plain', 'plain_runs'], ['full', 'full_runs']]) {
    const dir = createTempDir();
    try {
      const arms = baseArms();
      arms[name] = [...arms[name].slice(0, 2), run(name, 3, { valid: false, reasons: ['probe-drift'] })];
      writeResults(dir, arms);
      const r = evaluate(dir);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.doesNotMatch(r.stdout + r.stderr, /BASELINE_MISSING/);
      const report = JSON.parse(r.stdout);
      assert.equal(report.pass, false);
      const row_ = report.checks.find((c) => c.id === row);
      assert.deepEqual([row_.observed, row_.limit, row_.pass], [2, '>= 3', false]);
    } finally {
      cleanupTempDir(dir);
    }
  }
});

test('--evaluate --fixture release-replay-hono --ref evaluates only that ref and needs no baseline', () => {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', cwd: import.meta.dirname }).trim();
  const dir = createTempDir();
  try {
    const atHead = Object.fromEntries(Object.entries(baseArms()).map(([n, rs]) => [n, rs.map((r) => ({ ...r, ref: head }))]));
    const elsewhere = { plain: [run('plain', 1, { ref: OLD_REF }), run('plain', 2, { ref: OLD_REF, wall: 9, gates: false })] };
    writeResults(dir, { ...atHead, plain: [...atHead.plain, ...elsewhere.plain] });
    const r = evaluate(dir, ['--ref', 'HEAD']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /BASELINE_MISSING/);
    const report = JSON.parse(r.stdout);
    assert.deepEqual([report.ref, report.ref_source], [head, 'flag']);
    assert.deepEqual(report.matched_runs, { full: 3, quick: 3, lite: 4, plain: 3 });
  } finally {
    cleanupTempDir(dir);
  }
});

// The threshold reads what escalationFromEvents() builds from the run's real
// lifecycle log, so this feeds it an event line reportReviewDepthResolved wrote.
test('undeclared_target_stays_lite_every_lite_run passes on a real final-pass event written by reportReviewDepthResolved', () => {
  const dir = createTempDir();
  try {
    const spec = '.context-index/specs/features/demo/demo.spec.md';
    mkdirSync(join(dir, '.context-index/specs/features/demo'), { recursive: true });
    writeFileSync(join(dir, '.context-index/manifest.yaml'), 'project:\n  name: t\n');
    writeFileSync(join(dir, spec), '---\nrisk_level: medium\n---\n# Demo\n');
    for (const pass of ['provisional', 'final']) {
      reportReviewDepthResolved(dir, spec, {
        plan: 'p.plan.md', task_id: '5', pass, depth: 'lite', source: 'lite-grant', floor_applied: false, floor_legs: [],
        ...(pass === 'final' ? { undeclared_count: 2, undeclared_paths: ['jsr.json', 'package.json'] } : {}),
      });
    }
    const written = metrics.escalationFromEvents(readEvents(dir, spec), { liteAuthorized: true });
    assert.deepEqual(written['5'].undeclared_paths, ['jsr.json', 'package.json']);
    assert.equal(written['5'].final, 'lite');

    const liteEsc = { ...LITE_ESC, 5: written['5'] };
    const report = ev(withArm('lite', arm('lite', [{ esc: liteEsc }, { esc: liteEsc }, { esc: liteEsc }])));
    assert.equal(check(report, 'undeclared_target_stays_lite_every_lite_run').pass, true);
    assert.deepEqual(failing(report), []);
  } finally {
    cleanupTempDir(dir);
  }
});
