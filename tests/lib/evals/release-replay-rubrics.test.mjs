import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { killSandboxProcesses } from '../../evals/implement-rigor-ladder/score-rubrics.mjs';
import {
  mutantsForLines,
  parsePatch,
  sampleMutants,
  scopeDiscipline,
  scoreTestStrength,
} from '../../evals/implement-rigor-ladder/quality-rubrics.mjs';

const PATCH = [
  'diff --git a/src/a.ts b/src/a.ts',
  'index 1..2 100644',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,3 +1,4 @@',
  ' const x = 1',
  '-if (a == b) {',
  '+if (a === b && c) {',
  '+  return n + 1',
  ' }',
  '@@ -10,2 +11,2 @@',
  '-old',
  '+new',
  ' end',
  'diff --git a/src/a.test.ts b/src/a.test.ts',
  'new file mode 100644',
  '--- /dev/null',
  '+++ b/src/a.test.ts',
  '@@ -0,0 +1,2 @@',
  "+it('x', () => {})",
  '+expect(1).toBe(1)',
  'diff --git a/src/helper.ts b/src/helper.ts',
  '--- /dev/null',
  '+++ b/src/helper.ts',
  '@@ -0,0 +1 @@',
  '+export const h = true',
  'diff --git a/package.json b/package.json',
  '--- a/package.json',
  '+++ b/package.json',
  '@@ -1 +1 @@',
  '-{}',
  '+{"a":1}',
  'diff --git a/src/gone.ts b/src/gone.ts',
  'deleted file mode 100644',
  '--- a/src/gone.ts',
  '+++ /dev/null',
  '@@ -1 +0,0 @@',
  '-x',
].join('\n');

test('parsePatch records each file with its added line numbers in the new file and its line counts', () => {
  const files = parsePatch(PATCH);
  assert.deepEqual(files.map((f) => [f.path, f.added, f.removed]), [
    ['src/a.ts', [2, 3, 11], 2],
    ['src/a.test.ts', [1, 2], 0],
    ['src/helper.ts', [1], 0],
    ['package.json', [1], 1],
    ['src/gone.ts', [], 1],
  ]);
});

test('scopeDiscipline separates undeclared source, tests and other files and compares with upstream', () => {
  const s = scopeDiscipline(parsePatch(PATCH), { declared: ['src/a.ts'], upstreamSourceLines: 10 });
  assert.deepEqual(s, {
    undeclared_source_files: ['src/gone.ts', 'src/helper.ts'],
    other_files: ['package.json'],
    source_lines: 7,
    test_lines: 2,
    source_vs_upstream: 0.7,
    test_to_source: 0.2857,
  });
  assert.equal(scopeDiscipline([], { declared: [], upstreamSourceLines: 0 }).source_vs_upstream, null);
});

test('mutantsForLines mutates code only: never strings, comments, or type-only and import lines', () => {
  const text = [
    "import { x } from './x'",
    'export type T = A | B',
    'if (a === b && !done) return n + 1',
    "const s = 'a === b && true'",
    '// if (a === b) return true',
    'while (i < n) i++',
    'const ok = ready || false',
  ].join('\n');
  const m = mutantsForLines(text, [1, 2, 3, 4, 5, 6, 7]);
  const lines = m.map((x) => `${x.line}:${x.operator}`);
  assert.deepEqual(lines, ['3:===', '3:&&', '3:!', '3:+1', '6:<', '7:||', '7:false']);
  const first = m.find((x) => x.operator === '===');
  assert.equal(first.text.split('\n')[2], 'if (a !== b && !done) return n + 1');
  assert.equal(m.find((x) => x.operator === '!').text.split('\n')[2], 'if (a === b && done) return n + 1');
  assert.equal(m.find((x) => x.operator === '<').text.split('\n')[5], 'while (i <= n) i++');
  assert.equal(m.find((x) => x.operator === 'false').text.split('\n')[6], 'const ok = ready || true');
  assert.deepEqual(mutantsForLines('const t = `x ${a === b}`', [1]), [], 'template literals are left alone');
});

test('sampleMutants is deterministic, capped, and keeps every file represented while it can', () => {
  const pool = [
    ...Array.from({ length: 30 }, (_, i) => ({ file: 'src/big.ts', line: i + 1, operator: '===' })),
    ...Array.from({ length: 3 }, (_, i) => ({ file: 'src/small.ts', line: i + 1, operator: '&&' })),
  ];
  const a = sampleMutants(pool, { max: 10, seed: 'r1' });
  const b = sampleMutants([...pool].reverse(), { max: 10, seed: 'r1' });
  assert.equal(a.length, 10);
  assert.deepEqual(a, b);
  assert.ok(a.some((m) => m.file === 'src/small.ts'));
  assert.notDeepEqual(a, sampleMutants(pool, { max: 10, seed: 'r2' }));
  assert.equal(sampleMutants(pool.slice(0, 4), { max: 10, seed: 'r1' }).length, 4);
});

test('scoreTestStrength skips files whose tests fail unmutated and counts kills and survivors', () => {
  const mutants = [
    { file: 'src/a.ts', line: 1, operator: '===', text: 'A1' },
    { file: 'src/a.ts', line: 2, operator: '&&', text: 'A2' },
    { file: 'src/b.ts', line: 1, operator: '!', text: 'B1' },
  ];
  const calls = [];
  const runTests = ({ file, text }) => {
    calls.push(`${file}:${text ?? 'base'}`);
    if (file === 'src/b.ts') return { exitCode: 1 };
    return { exitCode: text === 'A1' ? 1 : 0 };
  };
  const r = scoreTestStrength(mutants, { runTests });
  assert.deepEqual(r, {
    mutants: 2,
    killed: 1,
    timed_out: 0,
    score: 0.5,
    survived: [{ file: 'src/a.ts', line: 2, operator: '&&' }],
    skipped_files: ['src/b.ts'],
  });
  assert.deepEqual(calls, ['src/a.ts:base', 'src/a.ts:A1', 'src/a.ts:A2', 'src/b.ts:base']);
  assert.equal(scoreTestStrength([], { runTests }).score, null);
  const looped = scoreTestStrength([mutants[0]], { runTests: ({ text }) => (text ? { timedOut: true } : { exitCode: 0 }) });
  assert.equal(looped.killed, 1);
  assert.equal(looped.timed_out, 1);
});

test('killSandboxProcesses kills orphaned processes running from the sandbox and leaves others alone', async () => {
  const sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'rubrics-kill-')));
  const other = realpathSync(mkdtempSync(join(tmpdir(), 'rubrics-keep-')));
  const idle = (dir) => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', join(dir, 'worker.js')], { stdio: 'ignore' });
  const inside = idle(sandbox);
  const outside = idle(other);
  const exited = (child) => new Promise((done) => child.once('exit', (code, signal) => done(signal)));
  try {
    const insideExit = exited(inside);
    killSandboxProcesses(sandbox);
    assert.equal(await insideExit, 'SIGKILL');
    assert.equal(outside.exitCode, null);
    assert.equal(outside.signalCode, null);
  } finally {
    inside.kill('SIGKILL');
    outside.kill('SIGKILL');
    rmSync(sandbox, { recursive: true, force: true });
    rmSync(other, { recursive: true, force: true });
  }
});
