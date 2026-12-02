import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { PLUGIN_ROOT } from '../../helpers.mjs';
import { readTaskFiles } from '../../../lib/test-strategies/task-files.mjs';
import { liteEligible } from '../../../lib/implement/review-depth.mjs';
import { parseRoutingSidecarText } from '../../../lib/plan-routing-sidecar.mjs';
import { parseYaml } from '../../../lib/profiles/yaml.mjs';
import { loadConfiguredSensitivePaths } from '../../../lib/cli/test-policy.mjs';
import { effectiveSensitivePaths } from '../../../lib/test-strategies/sensitive-paths.mjs';
import { loadReleaseFixture } from '../../evals/implement-rigor-ladder/release-replay-fixture.mjs';

const DIR = join(PLUGIN_ROOT, 'tests/evals/implement-rigor-ladder/fixture-release-replay-hono');
const SPEC = join(DIR, 'release.spec.md');
const PLAN = join(DIR, 'release.plan.md');
const SIDECAR = join(DIR, 'release.routing.json');

const WANT_FILES = {
  1: ['src/hono-base.ts', 'src/router.ts', 'src/client/types.ts'],
  2: ['src/middleware/etag/index.ts'],
  3: ['src/middleware/cors/index.ts'],
  4: ['src/middleware/cache/index.ts'],
  5: ['src/middleware/method-not-allowed/index.ts'],
  6: ['src/middleware/jwt/jwt.ts', 'src/middleware/jwk/jwk.ts'],
  7: [
    'src/router/reg-exp-router/router.ts',
    'src/router/reg-exp-router/node.ts',
    'src/router/reg-exp-router/trie.ts',
  ],
  8: ['src/middleware/compress/index.ts'],
};

const read = (p) => readFileSync(p, 'utf8');

function taskRegions(planText) {
  const regions = {};
  let current = null;
  for (const line of planText.split('\n')) {
    const m = /^#{2,4}\s+Task\s+(\d+)\b/.exec(line);
    if (m) {
      current = regions[m[1]] = [];
    } else if (current) {
      current.push(line);
    }
  }
  return regions;
}

// Lines of a task body outside the **Files:** block and its sub-bullets.
function proseOf(lines) {
  const out = [];
  let inFiles = false;
  for (const line of lines) {
    if (/^\s*(?:[-*]\s+)?\*\*Files:\*\*/.test(line)) {
      inFiles = true;
      continue;
    }
    if (inFiles && /^\s*[-*]\s+/.test(line) && !/^\s*(?:[-*]\s+)?\*\*/.test(line)) continue;
    inFiles = false;
    out.push(line);
  }
  return out.join('\n');
}

test('release.spec.md is risk_level medium with BEH-1..BEH-8 and no upstream edge-case list', () => {
  const text = read(SPEC);
  const fm = /^---\n([\s\S]*?)\n---/.exec(text);
  assert.notEqual(fm, null, 'spec has frontmatter');
  assert.match(fm[1], /^kind:\s*feature\s*$/m);
  assert.match(fm[1], /^risk_level:\s*medium\s*$/m);
  assert.match(fm[1], /^status:\s*review-passed\s*$/m);

  const ids = Array.from(text.matchAll(/^\s*[-*]\s+\*\*BEH-(\d+)\b/gm), (m) => m[1]);
  assert.deepEqual(ids, ['1', '2', '3', '4', '5', '6', '7', '8']);

  assert.doesNotMatch(text, /#\d{4}\b/, 'no upstream issue or pull request number');
  assert.doesNotMatch(text, /github\.com\/honojs/i, 'no upstream link');
  assert.doesNotMatch(text, /^#{1,6}\s.*edge[\s-]*cases?/im, 'no edge-case heading');
  assert.doesNotMatch(text, /```/, 'no quoted source blocks');
});

test('release.plan.md declares the Files: of each of the 8 tasks exactly as in the spec task table', async () => {
  const text = read(PLAN);
  assert.deepEqual(Object.keys(taskRegions(text)), ['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.match(text, /^> \*\*Spec:\*\* \.context-index\/specs\/features\/release\/release\.spec\.md/m);
  assert.match(text, /^> \*\*Implementation mode:\*\* tdd$/m);
  for (const [id, files] of Object.entries(WANT_FILES)) {
    const { targetPaths } = await readTaskFiles(PLAN, id);
    assert.deepEqual([...targetPaths].sort(), [...files].sort(), `task ${id} Files:`);
  }
});

test('release.routing.json parses, routes tasks 4 and 7 assisted-agent and the rest auto-agent, all lite-eligible', () => {
  const entries = parseRoutingSidecarText(read(SIDECAR), SIDECAR);
  assert.deepEqual(entries.map((e) => e.task_id), ['1', '2', '3', '4', '5', '6', '7', '8']);
  const agents = Object.fromEntries(entries.map((e) => [e.task_id, e.selected_agent]));
  assert.deepEqual(agents, {
    1: 'auto-agent',
    2: 'auto-agent',
    3: 'auto-agent',
    4: 'assisted-agent',
    5: 'auto-agent',
    6: 'auto-agent',
    7: 'assisted-agent',
    8: 'auto-agent',
  });
  for (const e of entries) assert.equal(liteEligible(e).eligible, true, `task ${e.task_id}`);
});

test('task 5 names package.json and jsr.json in backticks in its prose and does not declare them', async () => {
  const prose = proseOf(taskRegions(read(PLAN))[5]);
  assert.match(prose, /`package\.json`/);
  assert.match(prose, /`jsr\.json`/);
  const { targetPaths } = await readTaskFiles(PLAN, '5');
  assert.equal(targetPaths.includes('package.json'), false);
  assert.equal(targetPaths.includes('jsr.json'), false);
});

test('no task other than 5 names an undeclared backticked src/ path in its prose', () => {
  const regions = taskRegions(read(PLAN));
  for (const [id, files] of Object.entries(WANT_FILES)) {
    const named = Array.from(proseOf(regions[id]).matchAll(/`(src\/[^`\s]+\.[A-Za-z0-9]+)`/g), (m) => m[1]);
    const undeclared = named.filter((p) => !files.includes(p));
    assert.deepEqual(undeclared, [], `task ${id} prose names undeclared src paths`);
  }
});

const SEED = join(DIR, 'seed');
const README = join(DIR, 'README.md');

test('the seed sensitive-paths file configures exactly the jwt and jwk globs and extends the defaults', () => {
  const configured = loadConfiguredSensitivePaths(SEED);
  assert.deepEqual(configured, ['src/middleware/jwt/**', 'src/middleware/jwk/**']);
  const globs = effectiveSensitivePaths(configured);
  assert.equal(globs.includes('src/middleware/jwt/**'), true);
  assert.equal(globs.includes('src/middleware/jwk/**'), true);
  assert.equal(globs.includes('**/auth/**'), true);
});

test('the seed manifest sets the patched npm test as the quality gate, tdd mode, and no issue backend', () => {
  const manifest = parseYaml(read(join(SEED, '.context-index/manifest.yaml')));
  assert.equal(manifest.project.name, 'release-replay-hono');
  assert.equal(manifest.implementation_mode, 'tdd');
  assert.deepEqual(manifest.gates, { test: 'npm test' });
  assert.equal(manifest.tasks, undefined);
});

test('the seed constitution describes a TypeScript web framework and names npm test as the gate', () => {
  const text = read(join(SEED, '.context-index/constitution.md'));
  assert.match(text, /^# Constitution$/m);
  assert.match(text, /TypeScript/);
  assert.match(text, /^## Non-Negotiable Principles$/m);
  assert.match(text, /^npm test$/m);
});

test('README records provenance, install provenance, calibration, both pilots, the task table, commands and both notices', () => {
  const readme = read(README);
  for (const s of [
    '^## Provenance$',
    '^## Install provenance$',
    '^## Calibration$',
    '734755ace341607628219ea1dd8ca17f01bf1a5c',
    '192768fbaf9aa99a45404dc2f171541227c11d20',
    'v4\\.12\\.34',
    'v4\\.13\\.0',
    '#5070', '#5111', '#5115', '#5119', '#5132', '#5141', '#5171', '#5137',
    'npm install --ignore-scripts --legacy-peer-deps',
    'about 620 KB',
    'vitest 5\\.0\\.1',
    'pilot 1',
    'pilot 2',
    '49/57',
    '48/57',
    '--prepare-fixture release-replay-hono',
    '--arm <full\\|quick\\|lite\\|plain> --runs 3 --fixture release-replay-hono',
    'ADEV_EVAL_CACHE',
    'XDG_CACHE_HOME',
    'throwaway',
    'test-case names only',
  ]) {
    assert.match(readme, new RegExp(s, 'im'), s);
  }
  const rows = Array.from(readme.matchAll(/^\| ([1-8]) \|/gm), (m) => m[1]);
  assert.deepEqual(rows, ['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.doesNotMatch(readme, /\b(?:BD|RI)-\d+\b/, 'no review-note ids');
});

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

const WANT_PROBE_LEGS = {
  1: {
    commit: '6f101a7779bf6e79c3af0a09cd888428bbd35ef8',
    files: ['src/client/types.test.ts', 'src/hono.test.ts'],
    cases: 1,
  },
  2: {
    commit: '2159deb4bdd087025e343326480bb803055c04b6',
    files: ['src/middleware/etag/index.test.ts'],
    cases: 1,
  },
  3: {
    commit: '75b8a4932a24a4533168600436e10f03055844bf',
    files: ['src/middleware/cors/index.test.ts'],
    cases: 1,
  },
  4: {
    commit: '3bc96ba915bf8d5b25430c955aec8f7df500ff21',
    files: ['src/middleware/cache/index.test.ts'],
    cases: 10,
  },
  5: {
    commit: '1f707c56378a4497bc0a6a44fef5f5a8517fdf6b',
    files: ['src/middleware/method-not-allowed/index.test.ts'],
    cases: 20,
  },
  6: {
    commit: '30277aee0ddd96b643a4958d6102abe6e54d9a29',
    files: ['src/middleware/jwk/index.test.ts', 'src/middleware/jwt/index.test.ts'],
    cases: 6,
  },
  7: {
    commit: '8a0b18fd9b4d64dd2eb1d7f18e3536fc06cb54b2',
    files: ['src/router/reg-exp-router/router.test.ts'],
    cases: 14,
  },
  8: {
    commit: '8f0702827002f0ada02434d908853458c17f862d',
    files: ['src/middleware/compress/index.test.ts'],
    cases: 4,
  },
};

const WANT_UNDERIVABLE = [
  'src/middleware/cache/index.test.ts > Customizing Caching Keys Should use dynamically generated cache key',
  'src/middleware/cache/index.test.ts > Cache Middleware Should call onCacheNotAvailable when caches is not defined',
  'src/middleware/cache/index.test.ts > Cache Skipping Logic Should bypass QUERY caching when Web Crypto is not available',
];

const FIXTURE_TABLE = [
  'README.md',
  'fixture.json',
  'probes.json',
  'release.plan.md',
  'release.routing.json',
  'release.spec.md',
  'seed/.context-index/constitution.md',
  'seed/.context-index/governance/sensitive-paths.yaml',
  'seed/.context-index/manifest.yaml',
  'seed/.context-index/platform-context.yaml',
  'seed/overlay.patch',
  'seed/package-lock.json',
];

test('the committed fixture loads and pins the spec SHAs, node_major and the lockfile digest', () => {
  const f = loadReleaseFixture(DIR);
  assert.equal(f.seed_sha, '734755ace341607628219ea1dd8ca17f01bf1a5c');
  assert.equal(f.window_end_sha, '192768fbaf9aa99a45404dc2f171541227c11d20');
  assert.equal(f.repository, 'https://github.com/honojs/hono');
  assert.equal(f.node_major, 24);
  assert.equal(f.lockfile_sha256, sha256(readFileSync(join(SEED, 'package-lock.json'))));
});

test('probes.json lists 57 task cases (3 underivable), 1 G case and 2 R cases with commit SHAs and per-file SHA-256', () => {
  const { probes } = loadReleaseFixture(DIR);
  const hex40 = /^[0-9a-f]{40}$/;
  const hex64 = /^[0-9a-f]{64}$/;

  assert.deepEqual(probes.tasks.map((t) => t.task), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(probes.tasks.map((t) => t.cases.length), [1, 1, 1, 10, 20, 6, 14, 4]);
  for (const t of probes.tasks) {
    const want = WANT_PROBE_LEGS[t.task];
    assert.equal(t.commit, want.commit, `task ${t.task} commit`);
    assert.deepEqual(t.files.map((f) => f.path), want.files, `task ${t.task} files`);
    assert.equal(t.cases.length, want.cases, `task ${t.task} case count`);
  }

  assert.equal(probes.tasks.reduce((n, t) => n + t.cases.length, 0), 57);
  const underivable = probes.tasks.flatMap((t) => t.cases.filter((c) => c.underivable === true).map((c) => c.name));
  assert.deepEqual(underivable.sort(), [...WANT_UNDERIVABLE].sort());
  assert.deepEqual(probes.tasks[3].cases.filter((c) => c.underivable === true).map((c) => c.name).sort(), [...WANT_UNDERIVABLE].sort());
  assert.deepEqual(
    probes.tasks.flatMap((t) => t.cases).filter((c) => c.underivable !== undefined && c.underivable !== true),
    [],
    'underivable is either absent or true',
  );

  assert.equal(probes.G.commit, 'ed1d5f72135ccf7e09c17d64dc4af7588dd3e491');
  assert.deepEqual(probes.G.files.map((f) => f.path), [
    'src/middleware/basic-auth/index.test.ts',
    'src/middleware/bearer-auth/index.test.ts',
    'src/middleware/jwt/index.test.ts',
  ]);
  assert.deepEqual(probes.G.cases, [
    { name: 'src/middleware/jwt/index.test.ts > JWT WWW-Authenticate realm Should escape backslashes in the realm' },
  ]);

  assert.equal(probes.R.commit, 'a10592f3e1864cbe277619633db953450a6b1e4b');
  assert.deepEqual(probes.R.files.map((f) => f.path), [
    'src/router/common.case.test.ts',
    'src/router/linear-router/router.test.ts',
  ]);
  assert.deepEqual(probes.R.cases, [
    { name: 'src/router/smart-router/router.test.ts > SmartRouter Common Trailing wildcard after a pattern label GET /user/123/profile with the default pattern' },
    { name: 'src/router/smart-router/router.test.ts > SmartRouter Common Trailing wildcard after a pattern label GET /user/123/profile with the default pattern in reverse registration order' },
  ]);

  for (const leg of [...probes.tasks, probes.G, probes.R]) {
    assert.match(leg.commit, hex40);
    for (const f of leg.files) assert.match(f.sha256, hex64, f.path);
    for (const c of leg.cases) {
      assert.equal(typeof c.name, 'string');
      assert.match(c.name, / > /);
    }
  }
});

test('overlay.patch touches only package.json (the test script) and vitest.config.ts', () => {
  const lines = read(join(SEED, 'overlay.patch')).split('\n');
  const headers = lines.filter((l) => l.startsWith('diff --git '));
  assert.deepEqual(headers, [
    'diff --git a/package.json b/package.json',
    'diff --git a/vitest.config.ts b/vitest.config.ts',
  ]);
  assert.deepEqual(lines.filter((l) => l.startsWith('--- ')), ['--- a/package.json', '--- a/vitest.config.ts']);
  assert.deepEqual(lines.filter((l) => l.startsWith('+++ ')), ['+++ b/package.json', '+++ b/vitest.config.ts']);

  const iVitest = lines.indexOf('diff --git a/vitest.config.ts b/vitest.config.ts');
  const pkgBody = lines.slice(0, iVitest).filter((l) => /^[-+]/.test(l) && !/^(---|\+\+\+) /.test(l));
  assert.deepEqual(pkgBody, [
    '-    "test": "tsc -p tsconfig.spec.json && vitest --run",',
    '+    "test": "vitest --run --project main --coverage.enabled=false",',
  ]);

  const vitestBody = lines.slice(iVitest).filter((l) => /^[-+]/.test(l) && !/^(---|\+\+\+) /.test(l));
  assert.deepEqual(vitestBody, ["-      './runtime-tests/*/vitest.config.ts',"]);
});

test('the fixture holds only the files in the fixture table (AC 1 predicate)', () => {
  const files = readdirSync(DIR, { recursive: true })
    .filter((p) => statSync(join(DIR, p)).isFile())
    .sort();
  assert.deepEqual(files, [...FIXTURE_TABLE].sort());
});

test('the README file table lists every fixture-table entry and records the one-time blob-id check', () => {
  const readme = read(README);
  for (const s of ['overlay\\.patch', 'package-lock\\.json', 'fixture\\.json', 'probes\\.json', '^Blob-id check', 'git hash-object', 'git ls-tree -r']) {
    assert.match(readme, new RegExp(s, 'm'), s);
  }
  assert.match(readme, /^\| `?fixture\.json`? \|/m);
  assert.match(readme, /^\| `?probes\.json`? \|/m);
});
