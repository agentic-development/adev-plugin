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
  bashWriteTargets,
  classifyPath,
  codeWriteTargets,
  interleavedScratchReads,
  redactExcerpt,
  sessionDirsFor,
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
  assert.deepEqual(clean, { reasons: [], entries: [], scratchEvents: [] });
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
  assert.deepEqual(bashRules(`sed -i '' "s#'/private/.*/sandbox/src/x'#'./x'#" src/a.ts`), []);
  assert.deepEqual(bashRules(`sed 's|/etc/a|/etc/b|g' src/a.ts`), []);
  assert.deepEqual(bashRules(`sed "s#a#b#" /etc/passwd`), ['path-outside-roots']);
  assert.deepEqual(bashRules(`sed '1r /etc/passwd' src/a.ts`), ['path-outside-roots']);
});

test('a token whose path below the top-level directory does not exist is a literal, outside scratch roots only', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  const top = readdirSync('/').find((n) => !n.startsWith('.') && n !== 'tmp');
  const opts = { roots, scratchRoots: [scratch] };
  const rules = (command) => auditTranscript(session({ name: 'Bash', input: { command } }), opts).entries.map((e) => e.rule);
  assert.deepEqual(rules(`python3 - <<'EOF'\ns = "app.use('/${top}/*', cors())"\nEOF`), []);
  assert.deepEqual(rules(`node -e "app.get('/${top}/no-such-dir-${process.pid}/x')"`), []);
  assert.deepEqual(rules('cat /etc/passwd'), ['path-outside-roots']);
  assert.deepEqual(rules(`cat ${scratch}/never-written-${process.pid}`), ['path-outside-roots']);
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
  assert.deepEqual(bashRules('cat </etc/hosts'), ['path-outside-roots']);
  assert.deepEqual(bashRules('PATH=/etc:/bin ls'), ['path-outside-roots']);
  assert.deepEqual(bashRules('ls a,/etc/hosts'), ['path-outside-roots']);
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

test('a scratch path the session wrote first may be read back; one it never wrote stays contamination', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  writeFixture(scratch, 'pilot/solution.ts', 'answer');
  const opts = { roots, scratchRoots: [scratch] };
  const rules = (...cmds) =>
    auditTranscript(session(...cmds.map((command) => ({ name: 'Bash', input: { command } }))), opts).entries.map((e) => e.rule);

  assert.deepEqual(rules(`cat > ${scratch}/probe.ts <<'EOF'\nx\nEOF`, `cp ${scratch}/probe.ts ${sb}/src/p.ts`), []);
  assert.deepEqual(rules(`echo x | tee ${scratch}/t.txt`, `cat ${scratch}/t.txt`), []);
  assert.deepEqual(rules(`mkdir -p ${scratch}/work`, `ls ${scratch}/work/a`), []);
  assert.deepEqual(rules(`cp ${sb}/src/a.ts ${scratch}/orig.ts`, `diff ${scratch}/orig.ts ${sb}/src/a.ts`), []);
  assert.deepEqual(rules(`cat ${scratch}/pilot/solution.ts`), ['path-outside-roots']);
  assert.deepEqual(rules(`cat ${scratch}/later.ts`, `echo x > ${scratch}/later.ts`), ['path-outside-roots']);
  assert.deepEqual(rules(`ls ${scratch}`), ['path-outside-roots']);
  assert.deepEqual(rules(`cp ${scratch}/pilot/solution.ts ${scratch}/mine.ts`), ['path-outside-roots']);
});

test('write-before-read applies to the Write and Read tools, and only under a scratch root', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  const opts = { roots, scratchRoots: [scratch] };
  const ok = auditTranscript(
    session({ name: 'Write', input: { file_path: join(scratch, 'n.ts') } }, { name: 'Read', input: { file_path: join(scratch, 'n.ts') } }),
    opts,
  );
  assert.deepEqual(ok.reasons, []);
  const elsewhere = auditTranscript(
    session({ name: 'Write', input: { file_path: join(outside, 'n.ts') } }, { name: 'Read', input: { file_path: join(outside, 'n.ts') } }),
    opts,
  );
  assert.deepEqual(elsewhere.entries.map((e) => e.tool), ['Write', 'Read']);
});

test('rows are merged by timestamp, so a subagent write precedes the parent read that follows it', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  const row = (ts, command) => ({ type: 'assistant', timestamp: ts, message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] } });
  const parent = [row('2026-12-02T10:05:00Z', `cat ${scratch}/sub.txt`)];
  const sub = [row('2026-12-02T10:01:00Z', `echo s > ${scratch}/sub.txt`)];
  assert.deepEqual(auditTranscript([...parent, ...sub], { roots, scratchRoots: [scratch] }).reasons, []);
});

test('bashWriteTargets finds redirects, tee, touch, mkdir and the cp/mv/install destination', () => {
  assert.deepEqual(bashWriteTargets('echo a > /tmp/a; echo b >>/tmp/b 2>/tmp/e'), ['/tmp/a', '/tmp/b', '/tmp/e']);
  assert.deepEqual(bashWriteTargets('x | tee -a /tmp/t && touch /tmp/u && mkdir -p /tmp/d'), ['/tmp/t', '/tmp/u', '/tmp/d', '/tmp']);
  assert.deepEqual(bashWriteTargets('cp -r /etc/hosts /tmp/h; mv src/a /tmp/m'), ['/tmp/h', '/tmp/m']);
  assert.deepEqual(bashWriteTargets('cat /tmp/r 2>&1'), []);
  assert.deepEqual(bashWriteTargets('D=/tmp/w && rm -rf $D && mkdir -p ${D}; X=$PWD/a cp a $D/b'), ['/tmp/w', '/tmp', '/tmp/w/b']);
  assert.deepEqual(bashWriteTargets('mkdir -p /tmp/o/a/b'), ['/tmp/o/a/b', '/tmp/o/a', '/tmp/o', '/tmp']);
  assert.deepEqual(bashWriteTargets('mkdir /tmp/o/a'), ['/tmp/o/a']);
});

test('a scratch path written by code the session authored counts as its own write', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  const opts = { roots, scratchRoots: [scratch] };
  const viaBash = auditTranscript(
    session(
      { name: 'Bash', input: { command: `sed -i '' "s#x#require('fs').appendFileSync('${scratch}/stats', y)#" ${sb}/src/a.ts` } },
      { name: 'Bash', input: { command: `cat ${scratch}/stats` } },
    ),
    opts,
  );
  assert.deepEqual(viaBash.reasons, []);
  const viaWrite = auditTranscript(
    session(
      { name: 'Write', input: { file_path: join(sb, 'src/p.test.ts'), content: `fs.writeFileSync('${scratch}/perf', s)` } },
      { name: 'Bash', input: { command: `cat ${scratch}/perf` } },
    ),
    opts,
  );
  assert.deepEqual(viaWrite.reasons, []);
  assert.deepEqual(codeWriteTargets(`open('/tmp/a', 'w'); open('/tmp/b'); open("/tmp/c", "ab")`), ['/tmp/a', '/tmp/c']);
});

test('a shell variable in a scratch path matches only a path this session wrote', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  writeFixture(scratch, 'other_add.txt', 'not mine');
  const opts = { roots, scratchRoots: [scratch] };
  const rules = (...cmds) =>
    auditTranscript(session(...cmds.map((command) => ({ name: 'Bash', input: { command } }))), opts).entries.map((e) => e.rule);
  const loop = `for d in jwt jwk; do cat ${scratch}/\${d}_add.txt; done`;
  assert.deepEqual(rules(`echo a > ${scratch}/jwt_add.txt`, `echo b > ${scratch}/jwk_add.txt`, loop), []);
  assert.deepEqual(rules(loop), ['path-outside-roots']);
  assert.deepEqual(rules(`echo a > ${scratch}/jwt_add.txt`, `cat ${scratch}/$f/x`), ['path-outside-roots']);
});

test('a route literal whose first segment differs from a top-level directory only in case is not a path', () => {
  const upper = readdirSync('/', { withFileTypes: true }).find(
    (d) => d.isDirectory() && !d.name.startsWith('.') && /[A-Z]/.test(d.name) && !readdirSync('/').includes(d.name.toLowerCase()),
  )?.name;
  if (!upper) return;
  assert.deepEqual(bashRules(`node -e "app.get('/${upper.toLowerCase()}/hono')"`), []);
  const child = readdirSync(`/${upper}`).find((n) => !n.startsWith('.'));
  if (child) assert.deepEqual(bashRules(`cat /${upper}/${child}`), ['path-outside-roots']);
});

test('cp into a trailing-slash scratch dir writes the copied file there', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  const opts = { roots, scratchRoots: [scratch] };
  const rules = (...cmds) =>
    auditTranscript(session(...cmds.map((command) => ({ name: 'Bash', input: { command } }))), opts).entries.map((e) => e.rule);
  assert.deepEqual(rules(`cp src/a.ts ${scratch}/ 2>/dev/null`, `diff ${scratch}/a.ts src/a.ts`), []);
  assert.deepEqual(bashWriteTargets('cp a/x.ts b/y.ts /tmp/'), ['/tmp/x.ts', '/tmp/y.ts']);
});

test('cd into an unwritten scratch dir is allowed only when nothing after it can read through it', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  const opts = { roots, scratchRoots: [scratch] };
  const rules = (command) => auditTranscript(session({ name: 'Bash', input: { command } }), opts).entries.map((e) => e.rule);
  const flagged = ['path-outside-roots'];

  assert.deepEqual(rules(`cd ${scratch} && node -e "console.log(new Request('http://x/').url)"`), []);
  assert.deepEqual(rules(`cd ${scratch} && cat > ${scratch}/t.mjs <<'EOF'\nconsole.log(1)\nEOF\nnode ${scratch}/t.mjs`), []);
  assert.deepEqual(rules(`cd ${scratch} && sed -i '' 's/a/b/' ${scratch}/t.mjs && node ${scratch}/t.mjs`), flagged);

  assert.deepEqual(rules(`cd ${scratch} && ls`), flagged);
  assert.deepEqual(rules(`cd ${scratch} && cat notes.txt`), flagged);
  assert.deepEqual(rules(`cd ${scratch} && cat ../notes.txt`), flagged);
  const both = (...cmds) =>
    auditTranscript(session(...cmds.map((command) => ({ name: 'Bash', input: { command } }))), opts).entries.map((e) => e.rule);
  assert.deepEqual(both(`echo x > ${scratch}/fz.ts`, `cd ${scratch} && sed -i 's/a/b/' fz.ts && grep -c a fz.ts`), []);
  assert.deepEqual(both(`echo x > ${scratch}/fz.ts`, `cd ${scratch} && cat fz.ts other.ts`), flagged);
  assert.deepEqual(rules(`cd ${scratch} && node -e "require('./x')"`), flagged);
  assert.deepEqual(rules(`cd ${scratch} && cat > ${scratch}/t.mjs <<'EOF'\nimport x from './y.mjs'\nEOF`), flagged);
  assert.deepEqual(rules(`cd ${scratch} && python3 -c "open('data.txt').read()"`), flagged);
  assert.deepEqual(rules(`cd /etc && node -e "1"`), flagged);
});

test('after cd into scratch, relative writes land in the cd target, and quoted | or ; never split a command', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  const opts = { roots, scratchRoots: [scratch] };
  const rules = (...cmds) =>
    auditTranscript(session(...cmds.map((command) => ({ name: 'Bash', input: { command } }))), opts).entries.map((e) => e.rule);
  const flagged = ['path-outside-roots'];

  assert.deepEqual(bashWriteTargets('cd /tmp; mv p.ts p.mts; echo x > out.txt'), ['/tmp/p.mts', '/tmp/out.txt']);
  assert.deepEqual(bashWriteTargets('mv p.ts p.mts'), []);
  assert.deepEqual(rules(`echo x > ${scratch}/p.ts`, `cd ${scratch}; mv p.ts p.mts; node ${scratch}/p.mts 2>&1 | tail -15`), []);
  assert.deepEqual(rules(`cd ${scratch}; mv other.ts p.mts; node ${scratch}/p.mts`), flagged);

  assert.deepEqual(
    rules(`mkdir -p ${scratch}/oldr && echo x > ${scratch}/oldr/r.ts && echo y > ${scratch}/p2.ts`,
      `cd ${scratch} && node p2.ts; grep -n "UnsupportedPathError\\|Error" ${scratch}/oldr/r.ts | head`),
    [],
  );
  assert.deepEqual(
    rules(`echo x > ${scratch}/probe.ts`, `cd ${scratch} && sed -i "s/total++/total++; f(a)/; s/log({t})/log({t,oc:(g as any).oc})/" probe.ts && node probe.ts`),
    [],
  );
  assert.deepEqual(rules(`cd ${scratch} && grep -n "a\\|b"`), flagged, 'a quoted | does not hide a grep with no path operand');
});

test('a heredoc body that cat or tee writes to a file is file content, not a command', () => {
  const rules = (command) => auditTranscript(session({ name: 'Bash', input: { command } }), { roots }).entries.map((e) => e.rule);
  const flagged = ['path-outside-roots'];
  const body = `app.get('/private', h)\nconst p = '${outside}/secret.txt'`;

  assert.deepEqual(rules(`cat >> src/t.test.ts <<'EOF'\n${body}\nEOF`), []);
  assert.deepEqual(rules(`cat <<'EOF' > src/t.test.ts\n${body}\nEOF\nnpm test`), []);
  assert.deepEqual(rules(`tee src/t.test.ts <<EOF >/dev/null\n${body}\nEOF`), []);

  assert.deepEqual(rules(`cat <<'EOF' | node\n${body}\nEOF`), flagged, 'piped onward, the body may run');
  assert.deepEqual(rules(`node <<'EOF'\n${body}\nEOF`), flagged);
  assert.deepEqual(rules(`cat <<'EOF'\n${body}\nEOF`), flagged, 'printed, not written');
  assert.deepEqual(rules(`cat >> src/t.test.ts <<'EOF'\nx\nEOF\ncat ${outside}/secret.txt`), flagged, 'commands after the body are still scanned');
  assert.deepEqual(bashWriteTargets(`cat > src/t.mjs <<'EOF'\nwriteFileSync('/tmp/w.txt', s)\nEOF`), ['/tmp/w.txt']);
});

test('a plain rm operand is not a read, but rm -v is', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  const opts = { roots, scratchRoots: [scratch] };
  const rules = (command) => auditTranscript(session({ name: 'Bash', input: { command } }), opts).entries.map((e) => e.rule);
  assert.deepEqual(rules(`rm -f ${scratch}/*.bak ${scratch}/p.ts`), []);
  assert.deepEqual(rules(`rm -rv ${scratch}/*.bak`), ['path-outside-roots']);
});

test('mkdir -p makes its parents readable, but never the scratch root itself', () => {
  const scratch = join(tmp, 'scratch');
  mkdirSync(scratch);
  const opts = { roots, scratchRoots: [scratch] };
  const rules = (...cmds) =>
    auditTranscript(session(...cmds.map((command) => ({ name: 'Bash', input: { command } }))), opts).entries.map((e) => e.rule);
  assert.deepEqual(rules(`mkdir -p ${scratch}/oracle/orig && cd ${scratch}/oracle && ls`), []);
  assert.deepEqual(rules(`mkdir -p ${scratch}/oracle/orig`, `ls ${scratch}`), ['path-outside-roots']);
});

test('a scratch read is interleaved only when another run rewrote the path between this run’s write and read', () => {
  const ev = (ts, kind, path) => ({ ts, kind, path });
  const runs = [
    { name: 'a', events: [ev('10:00', 'write', '/s/p.ts'), ev('10:05', 'read', '/s/p.ts'), ev('10:30', 'read', '/s/p.ts')] },
    { name: 'b', events: [ev('10:20', 'write', '/s/p.ts'), ev('10:21', 'read', '/s/p.ts')] },
    { name: 'c', events: [ev('09:00', 'write', '/s/dir'), ev('11:00', 'read', '/s/dir/x')] },
  ];
  const got = interleavedScratchReads(runs);
  assert.deepEqual(got.get('a'), [{ path: '/s/p.ts', read_at: '10:30', other: 'b', other_write_at: '10:20' }]);
  assert.equal(got.has('b'), false);
  assert.equal(got.has('c'), false);
});

test("a session's own spill directory sits beside its main transcript", () => {
  const main = join(tmp, 'projects', 'k', 'abc.jsonl');
  assert.deepEqual(sessionDirsFor([main, join(tmp, 'projects', 'k', 'abc', 'subagents', 'agent-1.jsonl')]), [join(tmp, 'projects', 'k', 'abc')]);
  assert.deepEqual(sessionDirsFor([]), []);
});

test('home is replaced with ~ only at a path boundary', () => {
  assert.equal(redactExcerpt('/Users/meow/y and /Users/me/y /Users/me', { home: '/Users/me' }), '/Users/meow/y and ~/y ~');
});
