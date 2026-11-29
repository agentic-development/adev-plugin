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

// CLAUDECODE is cleared so output does not depend on the harness running the
// suite; the claude-code mapping is tested with an explicit --harness.
function cli(dir, ...args) {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  const r = spawnSync('node', [CLI_PATH, 'model-tier', ...args], { cwd: dir, encoding: 'utf8', env });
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
    assert.deepEqual(out, {
      requested: 'fast', tier: 'fast', model: 'haiku-x', source: 'configured', warnings: [], harness: null, dispatch: 'haiku-x',
    });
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

test('under claude-code, resolve prints the family alias the Agent tool accepts', () => {
  const dir = makeProject('model_tiers:\n  fast: claude-haiku-5-5\n  capable: claude-sonnet-5-5\n  reasoning: claude-opus-5-5\n');
  try {
    for (const [tier, alias] of [['fast', 'haiku'], ['capable', 'sonnet'], ['reasoning', 'opus']]) {
      const r = cli(dir, 'resolve', '--tier', tier, '--harness', 'claude-code');
      assert.equal(r.stdout, `${alias}\n`);
      assert.equal(r.stderr, '');
    }
    const json = JSON.parse(cli(dir, 'resolve', '--tier', 'capable', '--harness', 'claude-code', '--json').stdout);
    assert.equal(json.model, 'claude-sonnet-5-5');
    assert.equal(json.dispatch, 'sonnet');
    assert.equal(cli(dir, 'resolve', '--tier', 'capable', '--harness', 'opencode').stdout, 'claude-sonnet-5-5\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLAUDECODE=1 selects the claude-code mapping when --harness is not given', () => {
  const dir = makeProject('model_tiers:\n  capable: claude-sonnet-5-5\n');
  try {
    const r = spawnSync('node', [CLI_PATH, 'model-tier', 'resolve', '--tier', 'capable'], {
      cwd: dir, encoding: 'utf8', env: { ...process.env, CLAUDECODE: '1' },
    });
    assert.equal(r.stdout, 'sonnet\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('under claude-code, an id with no Claude family is printed as is with MODEL_ALIAS_UNKNOWN', () => {
  const dir = makeProject('model_tiers:\n  capable: gpt-x\n');
  try {
    const r = cli(dir, 'resolve', '--tier', 'capable', '--harness', 'claude-code');
    assert.equal(r.stdout, 'gpt-x\n');
    assert.match(r.stderr, /MODEL_ALIAS_UNKNOWN/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
