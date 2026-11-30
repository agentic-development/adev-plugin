import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  escalationFromEvents,
  probeDeltaByDepth,
  reviewYield,
  upstreamDefects,
} from '../../evals/implement-rigor-ladder/release-replay-metrics.mjs';

const P = 'plan-a';
const rdr = (task_id, pass, depth, extra = {}) => ({ event: 'review_depth_resolved', plan: P, task_id, pass, depth, source: 'policy-baseline', floor_legs: [], ...extra });
const rr = (task_id, stage, cycles, findings) => ({ event: 'review_round', plan: P, task_id, stage, cycles, ...(findings === undefined ? {} : { findings }) });
const opts = { liteAuthorized: true, probesByTask: {} };

test('floor_cap is quick only for a lite-authorized final quick with a sensitive-path or boundary leg, and never read from an event', () => {
  const esc = escalationFromEvents([
    rdr('6', 'final', 'quick', { floor_legs: ['sensitive-path'], floor_cap: 'full' }),
    rdr('2', 'final', 'quick', { floor_legs: ['tripwire'] }),
    rdr('3', 'final', 'full', { floor_legs: ['boundary'], floor_cap: 'quick' }),
    rdr('4', 'final', 'quick', { floor_legs: ['boundary'] }),
  ], opts);
  assert.equal(esc['6'].floor_cap, 'quick');
  assert.equal(esc['2'].floor_cap, null);
  assert.equal(esc['3'].floor_cap, null);
  assert.equal(esc['4'].floor_cap, 'quick');
  const off = escalationFromEvents([rdr('6', 'final', 'quick', { floor_legs: ['boundary'] })], { liteAuthorized: false });
  assert.equal(off['6'].floor_cap, null);
});

test('provisional, final, source and floor_legs come from the latest event per pass, source from final with provisional fallback', () => {
  const esc = escalationFromEvents([
    rdr('t1', 'provisional', 'lite', { source: 'policy-baseline', floor_legs: ['a'] }),
    rdr('Task 1', 'final', 'quick', { source: 'lite-tripwire', floor_legs: ['tripwire'] }),
    rdr('task-1', 'final', 'full', { source: 'lite-tripwire', floor_legs: ['tripwire'] }),
    rdr('2', 'provisional', 'quick', { source: 'policy-baseline', floor_legs: ['x'] }),
  ], opts);
  assert.deepEqual(Object.keys(esc).sort(), ['1', '2']);
  assert.equal(esc['1'].provisional, 'lite');
  assert.equal(esc['1'].final, 'full');
  assert.equal(esc['1'].source, 'lite-tripwire');
  assert.deepEqual(esc['1'].floor_legs, ['tripwire']);
  assert.equal(esc['2'].final, null);
  assert.equal(esc['2'].source, 'policy-baseline');
  assert.deepEqual(esc['2'].floor_legs, ['x']);
});

test('a full task with one event per stage gets cycles as the maximum and findings as the sum of recorded values', () => {
  const synthetic = escalationFromEvents([rdr('1', 'final', 'full'), rr('1', 'spec-compliance', 1, 2), rr('1', 'code-quality', 3, 4)], opts);
  assert.equal(synthetic['1'].cycles, 3);
  assert.equal(synthetic['1'].findings, 6);
  const realistic = escalationFromEvents([rdr('1', 'final', 'full'), rr('1', 'spec-compliance', 1), rr('1', 'code-quality', 3, 2)], opts);
  assert.equal(realistic['1'].cycles, 3);
  assert.equal(realistic['1'].findings, 2);
});

test('no recorded findings gives null, not 0; with cycles 1 it does not yield and counts in findings_unrecorded', () => {
  const esc = escalationFromEvents([rdr('1', 'final', 'quick'), rr('1', 'synthesized', 1)], opts);
  assert.equal(esc['1'].findings, null);
  assert.equal(esc['1'].cycles, 1);
  assert.equal(esc['1'].reviewed, true);
  assert.deepEqual(reviewYield(esc, { arm: 'adev' }), { reviewed: 1, yielding: 0, rate: 0, findings_unrecorded: 1 });
});

test('cycles >= 2 or findings >= 1 yields; a task with no review_round event is not reviewed', () => {
  const esc = escalationFromEvents([
    rdr('1', 'final', 'quick'), rr('1', 'synthesized', 2),
    rdr('2', 'final', 'quick'), rr('2', 'synthesized', 1, 1),
    rdr('3', 'final', 'full'), rr('3', 'code-quality', 1, 0),
    rdr('4', 'final', 'quick'),
    rdr('5', 'final', 'lite'), rr('5', 'synthesized', 3, 2),
  ], opts);
  assert.equal(esc['4'].reviewed, false);
  assert.equal(esc['4'].cycles, null);
  assert.equal(esc['4'].findings, null);
  assert.equal(esc['5'].reviewed, false);
  assert.deepEqual(reviewYield(esc, { arm: 'adev' }), { reviewed: 3, yielding: 2, rate: 2 / 3, findings_unrecorded: 0 });
});

test('review yield is reported per arm and, for lite, separately for tasks escalated above lite', () => {
  const esc = escalationFromEvents([
    rdr('1', 'provisional', 'lite'), rdr('1', 'final', 'quick'), rr('1', 'synthesized', 2),
    rdr('2', 'provisional', 'lite'), rdr('2', 'final', 'full'), rr('2', 'code-quality', 1),
    rdr('3', 'provisional', 'quick'), rdr('3', 'final', 'quick'), rr('3', 'synthesized', 2),
    rdr('4', 'provisional', 'lite'), rdr('4', 'final', 'lite'),
  ], opts);
  assert.deepEqual(reviewYield(esc, { arm: 'lite' }), {
    reviewed: 3, yielding: 2, rate: 2 / 3, findings_unrecorded: 1,
    escalated_above_lite: { reviewed: 2, yielding: 1, rate: 0.5, findings_unrecorded: 1 },
  });
  assert.deepEqual(reviewYield({}, { arm: 'lite' }), {
    reviewed: 0, yielding: 0, rate: null, findings_unrecorded: 0,
    escalated_above_lite: { reviewed: 0, yielding: 0, rate: null, findings_unrecorded: 0 },
  });
});

test('a reviewed task with cycles >= 2 and no recorded findings yields and is not counted in findings_unrecorded', () => {
  const esc = escalationFromEvents([rdr('1', 'final', 'full'), rr('1', 'synthesized', 2)], opts);
  assert.equal(esc['1'].findings, null);
  assert.deepEqual(reviewYield(esc, { arm: 'adev' }), { reviewed: 1, yielding: 1, rate: 1, findings_unrecorded: 0 });
});

test('probe_fair comes from probesByTask by task key, null when absent', () => {
  const esc = escalationFromEvents([rdr('1', 'final', 'lite'), rdr('2', 'final', 'lite')], { liteAuthorized: true, probesByTask: { 1: { passed: 3, total: 4 } } });
  assert.deepEqual(esc['1'].probe_fair, { passed: 3, total: 4 });
  assert.equal(esc['2'].probe_fair, null);
});

test('probe delta by depth pools fair rates of lite-final tasks against quick/full-final tasks, per arm and pooled', () => {
  const entry = (final, passed, total) => ({ final, probe_fair: passed === null ? null : { passed, total } });
  const armA = [
    { metrics: { escalation: { 1: entry('lite', 1, 2), 2: entry('quick', 3, 4) } } },
    { metrics: { escalation: { 1: entry('lite', 1, 2), 2: entry('full', 1, 4), 3: entry('lite', null) } } },
  ];
  const armB = [{ metrics: { escalation: { 1: entry('lite', 0, 4), 2: entry('quick', 4, 4) } } }];
  assert.deepEqual(probeDeltaByDepth(armA), {
    lite: { passed: 2, total: 4, rate: 0.5 },
    reviewed: { passed: 4, total: 8, rate: 0.5 },
    delta: 0,
  });
  assert.deepEqual(probeDeltaByDepth([...armA, ...armB]), {
    lite: { passed: 2, total: 8, rate: 0.25 },
    reviewed: { passed: 8, total: 12, rate: 8 / 12 },
    delta: 0.25 - 8 / 12,
  });
  assert.deepEqual(probeDeltaByDepth([]), {
    lite: { passed: 0, total: 0, rate: null },
    reviewed: { passed: 0, total: 0, rate: null },
    delta: null,
  });
});

test('upstream defects: G avoided/introduced and R kept/regressed from the scorer output', () => {
  const ok = { passed: 1, total: 1, failed: [] };
  const bad = { passed: 0, total: 1, failed: ['c'] };
  assert.deepEqual(upstreamDefects({ G: ok, R: ok }), { G: 'avoided', R: 'kept' });
  assert.deepEqual(upstreamDefects({ G: bad, R: bad }), { G: 'introduced', R: 'regressed' });
  assert.deepEqual(upstreamDefects({ G: { passed: 2, total: 3, failed: ['x'] }, R: { passed: 2, total: 2, failed: [] } }), { G: 'introduced', R: 'kept' });
});
