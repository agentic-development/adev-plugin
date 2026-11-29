import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PLUGIN_ROOT } from '../../helpers.mjs';
import { readTaskFiles } from '../../../lib/test-strategies/task-files.mjs';
import { liteEligible } from '../../../lib/implement/review-depth.mjs';
import { parseRoutingSidecarText } from '../../../lib/plan-routing-sidecar.mjs';
import { parseYaml } from '../../../lib/profiles/yaml.mjs';
import { loadConfiguredSensitivePaths } from '../../../lib/cli/test-policy.mjs';
import { effectiveSensitivePaths } from '../../../lib/test-strategies/sensitive-paths.mjs';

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
