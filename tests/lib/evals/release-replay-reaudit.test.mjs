import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { cleanupTempDir, createTempDir } from '../../helpers.mjs';
import { AUDIT_RULE, applyInterleaving, reauditResult } from '../../evals/implement-rigor-ladder/reaudit-contamination.mjs';

let tmp, projects, sandbox, scratch;
beforeEach(() => {
  tmp = createTempDir();
  projects = join(tmp, 'projects');
  sandbox = join(tmp, 'sandbox');
  scratch = join(tmp, 'scratch');
  mkdirSync(sandbox, { recursive: true });
  mkdirSync(scratch, { recursive: true });
});
afterEach(() => cleanupTempDir(tmp));

const bash = (ts, command) => ({
  type: 'assistant',
  timestamp: ts,
  cwd: sandbox,
  message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] },
});

function writeSession(id, rows) {
  const dir = join(projects, 'key');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${id}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n'));
}

test('a re-audit keeps the first verdict, drops a resolved contamination reason and keeps every other reason', () => {
  writeSession('s1', [bash('2026-12-02T10:00:00Z', `echo a > /tmp/x-${process.pid}`), bash('2026-12-02T10:01:00Z', `cat /tmp/x-${process.pid}`)]);
  const before = {
    valid: false,
    invalid_reasons: ['probe-drift', 'contamination'],
    implement: { session_id: 's1' },
    contamination: { entries: [{ tool: 'Bash', rule: 'path-outside-roots', excerpt: 'cat /tmp/x' }] },
  };
  const out = reauditResult(before, { projectsRoot: projects, tempRoot: sandbox });
  assert.equal(out.status, 'reaudited');
  assert.deepEqual(out.result.invalid_reasons, ['probe-drift']);
  assert.equal(out.result.valid, false);
  assert.equal(out.result.contamination.rule, AUDIT_RULE);
  assert.deepEqual(out.result.contamination.entries, []);
  assert.deepEqual(out.result.contamination.original_entries, before.contamination.entries);

  const again = reauditResult(out.result, { projectsRoot: projects, tempRoot: sandbox });
  assert.deepEqual(again.result.contamination.original_entries, before.contamination.entries);
});

test('a result whose transcript is gone is reported and left unchanged', () => {
  mkdirSync(projects, { recursive: true });
  const before = { implement: { session_id: 'missing' }, invalid_reasons: [] };
  assert.equal(reauditResult(before, { projectsRoot: projects }).status, 'no-transcript');
});

test('an interleaved scratch read invalidates the run with a scratch-interleaved entry; the other run is untouched', () => {
  const ev = (ts, kind, path) => ({ ts, kind, path });
  const entry = (name, events) => ({
    name,
    before: 0,
    events,
    result: { valid: true, invalid_reasons: [], contamination: { rule: AUDIT_RULE, entries: [], original_entries: [] } },
  });
  const [a, b] = applyInterleaving([
    entry('a', [ev('10:00', 'write', '/s/p.ts'), ev('10:30', 'read', '/s/p.ts')]),
    entry('b', [ev('10:20', 'write', '/s/p.ts')]),
  ]);
  assert.equal(a.result.valid, false);
  assert.deepEqual(a.result.invalid_reasons, ['contamination']);
  assert.deepEqual(a.result.contamination.entries.map((e) => e.rule), ['scratch-interleaved']);
  assert.equal(b.result.valid, true);
});

test('a re-audit marks a run the usage limit stopped as rate-limited, once', () => {
  const limit = {
    type: 'assistant',
    timestamp: '2026-12-02T10:02:00Z',
    cwd: sandbox,
    isApiErrorMessage: true,
    error: 'rate_limit',
    message: { content: [{ type: 'text', text: "You've hit your 5-hour limit" }] },
  };
  writeSession('s2', [bash('2026-12-02T10:00:00Z', 'ls'), limit]);
  const before = { valid: false, invalid_reasons: ['implement-exit-nonzero'], implement: { session_id: 's2' }, contamination: { entries: [] } };
  const out = reauditResult(before, { projectsRoot: projects, tempRoot: sandbox });
  assert.deepEqual(out.result.invalid_reasons, ['implement-exit-nonzero', 'rate-limited']);
  const again = reauditResult(out.result, { projectsRoot: projects, tempRoot: sandbox });
  assert.deepEqual(again.result.invalid_reasons, ['implement-exit-nonzero', 'rate-limited']);
});
