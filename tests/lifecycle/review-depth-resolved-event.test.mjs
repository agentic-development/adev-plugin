// tests/lifecycle/review-depth-resolved-event.test.mjs
//
// Task 6 — the `review_depth_resolved` canonical event + projection fold.
//
// Mirrors tests/lifecycle/review-round-event.test.mjs's structure for the
// `review_round` event: covers `reportReviewDepthResolved()`'s write-time
// validation guard and the `reviewDepthResolutions` projection fold.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { reportReviewDepthResolved, currentState, readEvents } from '../../lib/lifecycle-state.mjs';
import { CANONICAL_EVENTS } from '../../lib/lifecycle-events.mjs';
import { isKnownEventType, getRequiredFields } from '../../lib/diagnostics/event-schemas.mjs';
import { run as runEventSchemaValid } from '../../lib/diagnostics/tier1/event-schema-valid.mjs';
import { createTempDir, cleanupTempDir, writeFixture } from '../helpers.mjs';

const SPEC = '.context-index/specs/features/demo/thing.spec.md';

function project() {
  const root = createTempDir();
  writeFixture(root, '.context-index/manifest.yaml', 'domain: software\n');
  writeFixture(root, SPEC, '---\ncharter: demo\n---\n# Thing\n');
  return root;
}

test('review_depth_resolved is a canonical, known event type', () => {
  assert.ok(CANONICAL_EVENTS.has('review_depth_resolved'));
  assert.ok(isKnownEventType('review_depth_resolved'));
});

test("review_depth_resolved required fields match the spec's allow-list", () => {
  const fields = getRequiredFields('review_depth_resolved');
  for (const f of ['plan', 'task_id', 'pass', 'depth', 'source', 'floor_applied', 'floor_legs']) {
    assert.ok(fields.includes(f), `missing field ${f}`);
  }
});

test('reportReviewDepthResolved rejects an unknown key', () => {
  const root = project();
  try {
    assert.throws(
      () => reportReviewDepthResolved(root, SPEC, {
        plan: 'p.plan.md', task_id: 't1', pass: 'final', depth: 'quick',
        source: 'predicate-grant', floor_applied: false, floor_legs: [], bogus: 'x',
      }),
      (err) => err.code === 'EVENT_SCHEMA_INVALID',
    );
  } finally { cleanupTempDir(root); }
});

test('reportReviewDepthResolved rejects an invalid pass or depth enum value', () => {
  const root = project();
  try {
    assert.throws(() => reportReviewDepthResolved(root, SPEC, {
      plan: 'p.plan.md', task_id: 't1', pass: 'middle', depth: 'quick',
      source: 's', floor_applied: false, floor_legs: [],
    }), (err) => err.code === 'EVENT_SCHEMA_INVALID');
    assert.throws(() => reportReviewDepthResolved(root, SPEC, {
      plan: 'p.plan.md', task_id: 't1', pass: 'final', depth: 'partial',
      source: 's', floor_applied: false, floor_legs: [],
    }), (err) => err.code === 'EVENT_SCHEMA_INVALID');
  } finally { cleanupTempDir(root); }
});

test('reportReviewDepthResolved rejects malformed floor_applied / floor_legs / source / plan / task_id', () => {
  const root = project();
  const base = {
    plan: 'p.plan.md', task_id: 't1', pass: 'final', depth: 'quick',
    source: 's', floor_applied: false, floor_legs: [],
  };
  const bad = [
    { ...base, floor_applied: 'false' },
    { ...base, floor_legs: 'none' },
    { ...base, source: 42 },
    { ...base, plan: '' },
    { ...base, task_id: '' },
  ];
  try {
    for (const args of bad) {
      assert.throws(
        () => reportReviewDepthResolved(root, SPEC, args),
        (err) => err.code === 'EVENT_SCHEMA_INVALID',
        `expected refusal for ${JSON.stringify(args)}`,
      );
    }
  } finally { cleanupTempDir(root); }
});

test('reportReviewDepthResolved writes a well-formed review_depth_resolved event', () => {
  const root = project();
  try {
    reportReviewDepthResolved(root, SPEC, {
      plan: 'p.plan.md', task_id: 't1', pass: 'final', depth: 'full',
      source: 'floor', floor_applied: true, floor_legs: ['governance-artifact'],
    });
    const state = currentState(root, SPEC);
    const key = state.reviewDepthResolutions['p.plan.md::t1::final'];
    assert.equal(key.depth, 'full');
    assert.equal(key.source, 'floor');
    assert.equal(key.floor_applied, true);
    assert.deepEqual(key.floor_legs, ['governance-artifact']);
  } finally { cleanupTempDir(root); }
});

test('projection folds review_depth_resolved under reviewDepthResolutions, keyed plan::task_id::pass, last-wins', () => {
  const root = project();
  try {
    reportReviewDepthResolved(root, SPEC, {
      plan: 'p.plan.md', task_id: 't1', pass: 'provisional', depth: 'quick',
      source: 'predicate-grant', floor_applied: false, floor_legs: [],
    });
    reportReviewDepthResolved(root, SPEC, {
      plan: 'p.plan.md', task_id: 't1', pass: 'final', depth: 'full',
      source: 'floor', floor_applied: true, floor_legs: ['governance-artifact'],
    });
    const state = currentState(root, SPEC);
    const provisional = state.reviewDepthResolutions['p.plan.md::t1::provisional'];
    const final = state.reviewDepthResolutions['p.plan.md::t1::final'];
    assert.equal(provisional.depth, 'quick');
    assert.equal(final.depth, 'full');
  } finally { cleanupTempDir(root); }
});

test('duplicate (plan, task_id, pass) events fold last-wins', () => {
  const root = project();
  try {
    reportReviewDepthResolved(root, SPEC, {
      plan: 'p.plan.md', task_id: 't1', pass: 'final', depth: 'quick',
      source: 'predicate-grant', floor_applied: false, floor_legs: [],
    });
    reportReviewDepthResolved(root, SPEC, {
      plan: 'p.plan.md', task_id: 't1', pass: 'final', depth: 'full',
      source: 'floor', floor_applied: true, floor_legs: ['governance-artifact'],
    });
    const state = currentState(root, SPEC);
    assert.equal(state.reviewDepthResolutions['p.plan.md::t1::final'].depth, 'full', 'last wins');
  } finally { cleanupTempDir(root); }
});

test('reviewDepthResolutions is an empty object when nothing was recorded', () => {
  const root = project();
  try {
    const state = currentState(root, SPEC);
    assert.deepEqual(state.reviewDepthResolutions, {});
  } finally { cleanupTempDir(root); }
});

test('review_depth_resolved never lands in the deprecated unknownEvents[]', () => {
  const root = project();
  try {
    reportReviewDepthResolved(root, SPEC, {
      plan: 'p.plan.md', task_id: 't1', pass: 'final', depth: 'quick',
      source: 'predicate-grant', floor_applied: false, floor_legs: [],
    });
    const state = currentState(root, SPEC);
    assert.deepEqual(state.unknownEvents, []);
  } finally { cleanupTempDir(root); }
});

test('depth: lite is accepted and passes the event schema', (t) => {
  const root = project();
  t.after(() => cleanupTempDir(root));
  for (const pass of ['provisional', 'final']) {
    reportReviewDepthResolved(root, SPEC, {
      plan: 'p.plan.md', task_id: 't1', pass, depth: 'lite',
      source: 'lite-grant', floor_applied: false, floor_legs: [],
    });
  }
  const events = readEvents(root, SPEC).filter((e) => e.event === 'review_depth_resolved');
  assert.equal(events.length, 2);
  for (const ev of events) {
    assert.equal(ev.depth, 'lite');
    assert.equal(ev.source, 'lite-grant');
    assert.deepEqual(runEventSchemaValid({ event: ev }), { fired: false });
  }
  const state = currentState(root, SPEC);
  assert.equal(state.reviewDepthResolutions['p.plan.md::t1::provisional'].depth, 'lite');
  assert.equal(state.reviewDepthResolutions['p.plan.md::t1::final'].depth, 'lite');
});

test('depth values outside full|quick|lite are still refused, including case variants', () => {
  const root = project();
  try {
    for (const depth of ['Lite', 'LITE', 'lite ', 'none']) {
      assert.throws(() => reportReviewDepthResolved(root, SPEC, {
        plan: 'p.plan.md', task_id: 't1', pass: 'final', depth,
        source: 's', floor_applied: false, floor_legs: [],
      }), (err) => err.code === 'EVENT_SCHEMA_INVALID' && err.message.includes('full|quick|lite'));
    }
    assert.deepEqual(readEvents(root, SPEC), []);
  } finally { cleanupTempDir(root); }
});

const LITE_FINAL = {
  plan: 'p.plan.md', task_id: 't1', pass: 'final', depth: 'lite',
  source: 'lite-grant', floor_applied: false, floor_legs: [],
};

test('a valid undeclared_count / undeclared_paths pair is written and read back', (t) => {
  const root = project();
  t.after(() => cleanupTempDir(root));
  reportReviewDepthResolved(root, SPEC, {
    ...LITE_FINAL, undeclared_count: 3, undeclared_paths: ['app/x.mjs', 'lib/y.mjs'],
  });
  const [ev] = readEvents(root, SPEC).filter((e) => e.event === 'review_depth_resolved');
  assert.equal(ev.undeclared_count, 3);
  assert.deepEqual(ev.undeclared_paths, ['app/x.mjs', 'lib/y.mjs']);
  assert.deepEqual(runEventSchemaValid({ event: ev }), { fired: false });
});

test('an undeclared count above the listed paths is accepted (unlisted paths)', (t) => {
  const root = project();
  t.after(() => cleanupTempDir(root));
  reportReviewDepthResolved(root, SPEC, {
    ...LITE_FINAL, undeclared_count: 3, undeclared_paths: ['app/x.mjs'],
  });
  const [ev] = readEvents(root, SPEC);
  assert.equal(ev.undeclared_count, 3);
  assert.deepEqual(ev.undeclared_paths, ['app/x.mjs']);
});

test('an event without the undeclared keys keeps its exact key set', (t) => {
  const root = project();
  t.after(() => cleanupTempDir(root));
  reportReviewDepthResolved(root, SPEC, LITE_FINAL);
  const [ev] = readEvents(root, SPEC);
  assert.deepEqual(
    Object.keys(ev).filter((k) => k !== 'ts').sort(),
    ['depth', 'event', 'floor_applied', 'floor_legs', 'pass', 'plan', 'source', 'task_id'],
  );
});

test('reportReviewDepthResolved refuses each invalid undeclared value and writes nothing', (t) => {
  const root = project();
  t.after(() => cleanupTempDir(root));
  const twentyOne = Array.from({ length: 21 }, (_, i) => `src/f${i}.mjs`);
  const bad = {
    '21 paths': { undeclared_count: 21, undeclared_paths: twentyOne },
    'non-string entry': { undeclared_count: 1, undeclared_paths: [42] },
    'empty entry': { undeclared_count: 1, undeclared_paths: [''] },
    'control character': { undeclared_count: 1, undeclared_paths: ['src/a\nb.mjs'] },
    'C1 character': { undeclared_count: 1, undeclared_paths: ['src/a\u009bb.mjs'] },
    'DEL character': { undeclared_count: 1, undeclared_paths: ['src/a\u007fb.mjs'] },
    pipe: { undeclared_count: 1, undeclared_paths: ['src/a|b.mjs'] },
    bracket: { undeclared_count: 1, undeclared_paths: ['app/[id]/page.tsx'] },
    backtick: { undeclared_count: 1, undeclared_paths: ['src/a`b.mjs'] },
    'angle bracket': { undeclared_count: 1, undeclared_paths: ['src/<a>.mjs'] },
    'comma-space': { undeclared_count: 1, undeclared_paths: ['src/a, b.mjs'] },
    'dotdot segment': { undeclared_count: 1, undeclared_paths: ['src/../x.mjs'] },
    'dot segment': { undeclared_count: 1, undeclared_paths: ['src/./x.mjs'] },
    'empty segment': { undeclared_count: 1, undeclared_paths: ['src//x.mjs'] },
    'leading slash': { undeclared_count: 1, undeclared_paths: ['/etc/x'] },
    'over 512 bytes': { undeclared_count: 1, undeclared_paths: [`src/${'a'.repeat(509)}`] },
    'count zero': { undeclared_count: 0, undeclared_paths: [] },
    'count below path count': { undeclared_count: 1, undeclared_paths: ['a.mjs', 'b.mjs'] },
    'non-integer count': { undeclared_count: 1.5, undeclared_paths: ['a.mjs'] },
    'count without paths': { undeclared_count: 1 },
    'paths without count': { undeclared_paths: ['a.mjs'] },
    'paths not an array': { undeclared_count: 1, undeclared_paths: 'a.mjs' },
  };
  for (const [label, extra] of Object.entries(bad)) {
    assert.throws(
      () => reportReviewDepthResolved(root, SPEC, { ...LITE_FINAL, ...extra }),
      (err) => err.code === 'EVENT_SCHEMA_INVALID',
      `expected refusal for ${label}`,
    );
  }
  assert.deepEqual(readEvents(root, SPEC), []);
});

test('a 512-byte undeclared path is accepted at the cap', (t) => {
  const root = project();
  t.after(() => cleanupTempDir(root));
  const atCap = `src/${'a'.repeat(508)}`;
  assert.equal(Buffer.byteLength(atCap, 'utf8'), 512);
  reportReviewDepthResolved(root, SPEC, { ...LITE_FINAL, undeclared_count: 1, undeclared_paths: [atCap] });
  assert.deepEqual(readEvents(root, SPEC)[0].undeclared_paths, [atCap]);
});
