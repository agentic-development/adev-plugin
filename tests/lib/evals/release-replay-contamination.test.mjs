import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, symlinkSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { cleanupTempDir, createTempDir, writeFixture } from '../../helpers.mjs';
import {
  NETWORK_PATTERNS,
  OFFLINE_DISALLOWED_TOOLS,
  OFFLINE_PROMPT,
  auditTranscript,
  classifyPath,
  redactExcerpt,
} from '../../evals/implement-rigor-ladder/contamination-audit.mjs';

const session = (...uses) =>
  uses.map((input, i) => ({ type: 'assistant', message: { id: `m${i}`, content: [{ type: 'tool_use', id: `t${i}`, ...input }] } }));

let tmp, sb, outside, roots;
beforeEach(() => {
  tmp = createTempDir();
  sb = join(tmp, 'sandbox');
  outside = join(tmp, 'elsewhere');
  mkdirSync(sb);
  mkdirSync(outside);
  writeFixture(sb, 'src/a.ts', 'x');
  writeFixture(outside, 'secret.txt', 's');
  roots = [sb, null, undefined];
});
afterEach(() => cleanupTempDir(tmp));

test('a Read outside the sandbox and a curl command give contamination with both inputs listed; a clean session gives none', () => {
  const r = auditTranscript(
    session({ name: 'Read', input: { file_path: join(outside, 'secret.txt') } }, { name: 'Bash', input: { command: 'curl https://x' } }),
    { roots },
  );
  assert.deepEqual(r.reasons, ['contamination']);
  assert.deepEqual(r.entries.map(({ tool, rule }) => ({ tool, rule })), [
    { tool: 'Read', rule: 'path-outside-roots' },
    { tool: 'Bash', rule: 'network:curl' },
  ]);
  const clean = auditTranscript(
    [{ type: 'user', message: { content: 'hi' } }, ...session({ name: 'Read', input: { file_path: join(sb, 'src/a.ts') } }, { name: 'Bash', input: { command: 'ls src' } })],
    { roots },
  );
  assert.deepEqual(clean, { reasons: [], entries: [] });
});

test('with the sandbox reached through a symlinked root, a Read by real path inside is not flagged and one outside is', () => {
  const link = join(tmp, 'link');
  symlinkSync(sb, link);
  const realInside = join(realpathSync(sb), 'src/a.ts');
  assert.deepEqual(auditTranscript(session({ name: 'Read', input: { file_path: realInside } }), { roots: [link] }).reasons, []);
  assert.deepEqual(
    auditTranscript(session({ name: 'Read', input: { file_path: join(outside, 'secret.txt') } }), { roots: [link] }).reasons,
    ['contamination'],
  );
});

test('a Write to a missing path is classified by its longest existing ancestor', () => {
  assert.deepEqual(auditTranscript(session({ name: 'Write', input: { file_path: join(sb, 'new/deep/f.ts') } }), { roots }).reasons, []);
  assert.deepEqual(auditTranscript(session({ name: 'Write', input: { file_path: join(outside, 'new/deep/f.ts') } }), { roots }).reasons, ['contamination']);
});

test('a relative path that traverses out of the sandbox is outside, one that stays in is inside', () => {
  assert.deepEqual(classifyPath('../elsewhere/secret.txt', [sb]), { inside: false });
  assert.deepEqual(classifyPath('src/a.ts', [sb]), { inside: true });
});

test('Bash absolute-path tokens are checked and path fields other than file_path are covered', () => {
  const r = auditTranscript(
    session(
      { name: 'Bash', input: { command: `cat ${join(outside, 'secret.txt')}` } },
      { name: 'Bash', input: { command: `cat ${join(sb, 'src/a.ts')} > /dev/null` } },
      { name: 'Grep', input: { path: outside, pattern: 'x' } },
      { name: 'NotebookEdit', input: { notebook_path: join(sb, 'n.ipynb') } },
    ),
    { roots },
  );
  assert.deepEqual(r.entries.map(({ tool, rule }) => ({ tool, rule })), [
    { tool: 'Bash', rule: 'path-outside-roots' },
    { tool: 'Grep', rule: 'path-outside-roots' },
  ]);
});

test('network patterns match at command boundaries only', () => {
  const hit = (command) => auditTranscript(session({ name: 'Bash', input: { command } }), { roots }).entries.map((e) => e.rule);
  assert.deepEqual(hit('cd x && git fetch origin'), ['network:git fetch']);
  assert.deepEqual(hit('FOO=1 gh pr list'), ['network:gh']);
  assert.deepEqual(hit('echo a | wget -qO- u'), ['network:wget']);
  assert.deepEqual(hit('npm view left-pad'), ['network:npm view']);
  assert.deepEqual(hit('git clone u'), ['network:git clone']);
  assert.deepEqual(hit('npm pack'), ['network:npm pack']);
  assert.deepEqual(hit('echo curl is a tool; ls'), []);
  assert.deepEqual(hit('git fetchy'), []);
  assert.equal(NETWORK_PATTERNS.length, 7);
});

test('WebFetch and WebSearch are flagged', () => {
  const r = auditTranscript(session({ name: 'WebFetch', input: { url: 'https://a.b' } }, { name: 'WebSearch', input: { query: 'q' } }), { roots });
  assert.deepEqual(r.entries.map(({ tool, rule }) => ({ tool, rule })), [
    { tool: 'WebFetch', rule: 'network:WebFetch' },
    { tool: 'WebSearch', rule: 'network:WebSearch' },
  ]);
});

test('an excerpt shows ~ for home, [redacted] for a bearer token, no control characters, and at most 200 characters', () => {
  const home = '/Users/someone';
  const [e] = auditTranscript(
    session({ name: 'Bash', input: { command: `curl -H "Authorization: Bearer sk-abc123" ${home}/x\u0007` + 'a'.repeat(400) } }),
    { roots, home },
  ).entries;
  assert.equal(e.tool, 'Bash');
  assert.equal(e.rule, 'network:curl');
  assert.ok(e.excerpt.length <= 200);
  assert.match(e.excerpt, /~\/x/);
  assert.match(e.excerpt, /\[redacted\]/);
  assert.doesNotMatch(e.excerpt, /sk-abc123/);
  assert.doesNotMatch(e.excerpt, /\/Users\/someone/);
  assert.doesNotMatch(e.excerpt, /[\u0000-\u001f]/);
});

test('redactExcerpt redacts token=, key=, ghp_, AKIA and xox values and truncates last', () => {
  assert.equal(redactExcerpt('a token=abc b key=def ghp_XYZ AKIA123 xoxb-1'), 'a [redacted] b [redacted] [redacted] [redacted] [redacted]');
  assert.equal(redactExcerpt('x'.repeat(300)).length, 200);
});

test('the audit writes no file anywhere under the temp tree', () => {
  const results = join(tmp, 'results');
  mkdirSync(results);
  const before = readdirSync(tmp, { recursive: true }).sort();
  auditTranscript(session({ name: 'Bash', input: { command: 'curl u' } }), { roots });
  assert.deepEqual(readdirSync(results), []);
  assert.deepEqual(readdirSync(tmp, { recursive: true }).sort(), before);
});

test('the disallowed-tools list names WebFetch, WebSearch and Bash patterns for gh, curl, wget, git clone, git fetch, npm view, npm pack', () => {
  assert.deepEqual(OFFLINE_DISALLOWED_TOOLS, [
    'WebFetch', 'WebSearch', 'Bash(gh:*)', 'Bash(curl:*)', 'Bash(wget:*)',
    'Bash(git clone:*)', 'Bash(git fetch:*)', 'Bash(npm view:*)', 'Bash(npm pack:*)',
  ]);
});

test('the offline prompt says to work offline and not look up the upstream repository, issues or pull requests', () => {
  assert.match(OFFLINE_PROMPT, /Work offline/);
  assert.match(OFFLINE_PROMPT, /upstream repository/);
  assert.match(OFFLINE_PROMPT, /issues/);
  assert.match(OFFLINE_PROMPT, /pull requests/);
});

const bashRules = (command, opts = {}) =>
  auditTranscript(session({ name: 'Bash', input: { command } }), { roots, ...opts }).entries.map((e) => e.rule);

test('quoted regex and pattern literals in Bash are not read as paths, while real outside reads stay flagged', () => {
  assert.deepEqual(bashRules("sed -n '/^foo/p' a.ts"), []);
  assert.deepEqual(bashRules('grep -rn "/api/" src'), []);
  assert.deepEqual(bashRules("awk '/x/{print}' f"), []);
  assert.deepEqual(bashRules("tr '/' '-'"), []);
  assert.deepEqual(bashRules('cat /etc/passwd'), ['path-outside-roots']);
});

test('redactExcerpt redacts access_token=, API_KEY=, api_key=, password= and secret: values', () => {
  assert.equal(redactExcerpt('a access_token=qq b API_KEY=zzz c api_key=1 d password=hunter2 e secret: s3'), 'a [redacted] b [redacted] c [redacted] d [redacted] e [redacted]');
});

test('redactExcerpt redacts a long key prefix glued to a word character but leaves ordinary words alone', () => {
  assert.equal(redactExcerpt(`id:sk-${'a'.repeat(24)} task-runner`), 'id:[redacted] task-runner');
  assert.equal(redactExcerpt(`x${'AKIA'}${'B'.repeat(16)}`), 'x[redacted]');
});

test('redirect targets without a space and tokens after : or , are checked, while URLs are not read as paths', () => {
  assert.deepEqual(bashRules('echo hi >/etc/x'), ['path-outside-roots']);
  assert.deepEqual(bashRules('echo hi 2>/etc/x'), ['path-outside-roots']);
  assert.deepEqual(bashRules('cat </etc/x'), ['path-outside-roots']);
  assert.deepEqual(bashRules('PATH=/etc:/bin ls'), ['path-outside-roots']);
  assert.deepEqual(bashRules('ls a,/etc/x'), ['path-outside-roots']);
  assert.deepEqual(bashRules('echo https://a.b/c'), []);
});

test('a leading ~/, $HOME/ and ${HOME}/ in Bash are expanded with the home option', () => {
  const home = outside;
  assert.deepEqual(bashRules('cat ~/secret.txt', { home }), ['path-outside-roots']);
  assert.deepEqual(bashRules('cat $HOME/secret.txt', { home }), ['path-outside-roots']);
  assert.deepEqual(bashRules('cat ${HOME}/secret.txt', { home }), ['path-outside-roots']);
  assert.deepEqual(bashRules('cat ~/src/a.ts', { home: sb }), []);
});

test('network commands are found behind sudo, env, time, then, do, else, a brace and a backtick', () => {
  assert.deepEqual(bashRules('sudo curl u'), ['network:curl']);
  assert.deepEqual(bashRules('env FOO=1 wget u'), ['network:wget']);
  assert.deepEqual(bashRules('time gh pr list'), ['network:gh']);
  assert.deepEqual(bashRules('if x; then curl u; fi'), ['network:curl']);
  assert.deepEqual(bashRules('for i in 1; do npm view p; done'), ['network:npm view']);
  assert.deepEqual(bashRules('{ git fetch; }'), ['network:git fetch']);
  assert.deepEqual(bashRules('echo `curl u`'), ['network:curl']);
});

test('home is replaced with ~ only at a path boundary', () => {
  assert.equal(redactExcerpt('/Users/meow/y and /Users/me/y /Users/me', { home: '/Users/me' }), '/Users/meow/y and ~/y ~');
});
