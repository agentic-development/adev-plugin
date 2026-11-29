import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { resolveTierModel } from '../../lib/model-tiers.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = resolve(__dirname, '..', '..', 'cli', 'index.mjs');

function makeProject(platformContext) {
  const dir = mkdtempSync(join(tmpdir(), 'adev-model-tier-cli-'));
  mkdirSync(join(dir, '.context-index'), { recursive: true });
  writeFileSync(join(dir, '.context-index', 'manifest.yaml'), 'project:\n  name: t\n');
  if (platformContext !== undefined) {
    writeFileSync(join(dir, '.context-index', 'platform-context.yaml'), platformContext);
  }
  return dir;
}

function cli(dir, ...args) {
  const r = spawnSync('node', [CLI_PATH, 'model-tier', ...args], { cwd: dir, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

const CONFIGURED = [
  'model_tiers:',
  '  fast:      haiku-x   # pattern matching',
  '  capable:   sonnet-x  # code generation',
  '  reasoning: opus-x',
  '',
].join('\n');

test('resolve prints the configured model id for each tier, stripping trailing comments', () => {
  const dir = makeProject(CONFIGURED);
  try {
    for (const [tier, model] of [['fast', 'haiku-x'], ['capable', 'sonnet-x'], ['reasoning', 'opus-x']]) {
      const r = cli(dir, 'resolve', '--tier', tier);
      assert.equal(r.status, 0);
      assert.equal(r.stdout, `${model}\n`);
      assert.equal(r.stderr, '');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('resolve --json reports source and warnings', () => {
  const dir = makeProject(CONFIGURED);
  try {
    const out = JSON.parse(cli(dir, 'resolve', '--tier', 'fast', '--json').stdout);
    assert.deepEqual(out, { requested: 'fast', tier: 'fast', model: 'haiku-x', source: 'configured', warnings: [] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an unset tier falls back to the capable model with MODEL_TIER_UNSET on stderr', () => {
  const dir = makeProject('model_tiers:\n  fast:\n  capable: sonnet-x\n');
  try {
    const r = cli(dir, 'resolve', '--tier', 'fast');
    assert.equal(r.status, 0);
    assert.equal(r.stdout, 'sonnet-x\n');
    assert.match(r.stderr, /MODEL_TIER_UNSET/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('no platform-context.yaml prints nothing on stdout and MODEL_TIERS_UNCONFIGURED on stderr, exit 0', () => {
  const dir = makeProject(undefined);
  try {
    const r = cli(dir, 'resolve', '--tier', 'capable');
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /MODEL_TIERS_UNCONFIGURED/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an unknown tier resolves as capable with MODEL_TIER_UNKNOWN', () => {
  const dir = makeProject(CONFIGURED);
  try {
    const r = cli(dir, 'resolve', '--tier', 'turbo');
    assert.equal(r.status, 0);
    assert.equal(r.stdout, 'sonnet-x\n');
    assert.match(r.stderr, /MODEL_TIER_UNKNOWN/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing --tier and unknown subcommands exit 1 with usage', () => {
  const dir = makeProject(CONFIGURED);
  try {
    for (const args of [['resolve'], ['bogus'], ['resolve', '--tier', 'fast', '--nope']]) {
      const r = cli(dir, ...args);
      assert.equal(r.status, 1, args.join(' '));
      assert.match(r.stderr, /usage: adev model-tier resolve/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveTierModel never invents a model id when nothing is configured', () => {
  for (const tier of ['fast', 'capable', 'reasoning', 'turbo']) {
    const r = resolveTierModel(tier, {});
    assert.equal(r.model, null);
    assert.equal(r.source, 'unconfigured');
    assert.ok(r.warnings.includes('MODEL_TIERS_UNCONFIGURED'));
  }
});

test('resolveTierModel with only a non-capable tier set does not borrow it for other tiers', () => {
  const r = resolveTierModel('fast', { reasoning: 'opus-x' });
  assert.equal(r.model, null);
});
