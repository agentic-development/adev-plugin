// tests/lib/retro-issue-id-validation.test.mjs
//
// Tests for lib/retro/issue-id-validation.mjs — SEC-B2 defense-in-depth
// issue-id validation before any board lookup.

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { validateIssueId } from '../../lib/retro/issue-id-validation.mjs';

test('validateIssueId: legacy issue id accepted', () => {
  const result = validateIssueId('issue-528');
  assert.equal(result.ok, true);
  assert.equal(result.normalized, 'issue-528');
  assert.equal(result.reason, null);
});

test('validateIssueId: tiered dotted id accepted', () => {
  const result = validateIssueId('e1.f2.t3');
  assert.equal(result.ok, true);
  assert.equal(result.normalized, 'e1.f2.t3');
});

test("validateIssueId: epic id accepted (+1 more contract assertions)", () => {
  // validateIssueId: epic id accepted
  assert.equal(validateIssueId('epic-12').ok, true);

  // validateIssueId: bd id accepted
  assert.equal(validateIssueId('bd-abc123').ok, true);
});

test('validateIssueId: path traversal rejected on charset', () => {
  const result = validateIssueId('../../../etc/passwd');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'charset');
  assert.equal(result.normalized, null);
});

test('validateIssueId: HTML/script chars rejected on charset', () => {
  for (const bad of ['<img onerror=>', 'foo<script>', 'a&b', 'a b', 'Foo!']) {
    const r = validateIssueId(bad);
    assert.equal(r.ok, false, `expected reject: ${bad}`);
    assert.equal(r.reason, 'charset');
  }
});

test('validateIssueId: overlong id rejected', () => {
  const r = validateIssueId('a'.repeat(65));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'charset');
});

test('validateIssueId: empty string rejected', () => {
  const r = validateIssueId('');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'charset');
});

test('validateIssueId: non-ASCII rejected', () => {
  const r = validateIssueId('issue-héllo');
  assert.equal(r.ok, false);
});

test('validateIssueId: leading hyphen rejected (must start alnum)', () => {
  const r = validateIssueId('-foo');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'charset');
});

test('validateIssueId: charset OK but not an issue ID on any backend → unrecognized', () => {
  // All-digit values and a bare `gh-` read as GitHub references, not IDs.
  for (const bad of ['12', 'gh-']) {
    const result = validateIssueId(bad);
    assert.equal(result.ok, false, bad);
    assert.equal(result.reason, 'unrecognized', bad);
  }
});

for (const id of ['fde-3n6g', 'adev-plugin-j7pq.3', 'gh-12', 'gh-owner.repo.3']) {
  test(`validateIssueId: accepts native backend ID ${id} (BEH-11)`, () => {
    assert.equal(validateIssueId(id).ok, true);
  });
}

for (const bad of ['fde 3n6g', 'fde-3n6g\n', 'fde-\u00073n6g']) {
  test(`validateIssueId: rejects ${JSON.stringify(bad)}`, () => {
    assert.equal(validateIssueId(bad).ok, false);
  });
}

test('validateIssueId: non-string input', () => {
  for (const bad of [null, undefined, 123, {}, []]) {
    const r = validateIssueId(bad);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'type');
    assert.equal(r.normalized, null);
  }
});

test('validateIssueId: max-length boundary 64 accepted (with valid format)', () => {
  // 'issue-' + 58 digits = 64 chars. Legacy issue-N format matches via LEGACY_RE.
  const id = 'issue-' + '1'.repeat(58);
  const r = validateIssueId(id);
  assert.equal(id.length, 64);
  assert.equal(r.ok, true);
});
