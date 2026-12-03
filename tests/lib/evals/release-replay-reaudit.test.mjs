import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { cleanupTempDir, createTempDir } from '../../helpers.mjs';
import { AUDIT_RULE, reauditResult, scratchCollisions } from '../../evals/implement-rigor-ladder/reaudit-contamination.mjs';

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

test('scratch collisions are reported only for a shared path written by runs that overlapped in time', () => {
  const run = (name, from, to, writes) => ({ name, scratch: { writes, from, to } });
  const audited = [
    run('a', '2026-12-02T10:00:00Z', '2026-12-02T11:00:00Z', ['/private/tmp/p.ts', '/private/tmp/only-a']),
    run('b', '2026-12-02T10:30:00Z', '2026-12-02T12:00:00Z', ['/private/tmp/p.ts']),
    run('c', '2026-12-02T13:00:00Z', '2026-12-02T14:00:00Z', ['/private/tmp/p.ts']),
  ];
  const got = scratchCollisions(audited);
  assert.deepEqual(got.get('a'), [{ path: '/private/tmp/p.ts', other: 'b' }]);
  assert.deepEqual(got.get('b'), [{ path: '/private/tmp/p.ts', other: 'a' }]);
  assert.equal(got.has('c'), false);
});
