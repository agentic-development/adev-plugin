import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cleanupTempDir, commitFile, createTempDir, createTempGitRepo } from '../../helpers.mjs';
import { fakeUpstream } from './release-replay-fake-upstream.mjs';
import {
  ARMS,
  EV1_FIXTURE,
  RELEASE_REPLAY_FIXTURE,
  armPrompt,
  armSpawnSpec,
  claudeArgv,
  finalizeReleaseReplayRun,
  implementPrompt,
  plainPrompt,
  runClaude,
  runLive,
} from '../../evals/implement-rigor-ladder/run-ab-eval.mjs';
import { OFFLINE_DISALLOWED_TOOLS, OFFLINE_PROMPT } from '../../evals/implement-rigor-ladder/contamination-audit.mjs';
import { HarnessError, MARKER } from '../../evals/implement-rigor-ladder/release-replay-fixture.mjs';
import { prepareFixture } from '../../evals/implement-rigor-ladder/release-replay-prepare.mjs';

const HARNESS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'evals', 'implement-rigor-ladder', 'run-ab-eval.mjs');

// The committed fixture pins a Node major, and every release-replay entry point
// refuses another one (FIXTURE_NODE_MISMATCH) before it reaches the cache or
// spawns anything. On another major, the tests below assert that refusal.
const FIXTURE_NODE_MAJOR = JSON.parse(readFileSync(
  join(import.meta.dirname, '../../evals/implement-rigor-ladder/fixture-release-replay-hono/fixture.json'), 'utf8',
)).node_major;
const ON_FIXTURE_NODE = Number(process.versions.node.split('.')[0]) === FIXTURE_NODE_MAJOR;
const OFFLINE_VALUE = OFFLINE_DISALLOWED_TOOLS.join(',');
const SETTINGS = { enabledPlugins: {} };
const PREPARED_AT = '2026-01-02T03:04:05.000Z';
const CACHE = { dir: '/cache/release-replay-hono', prepared_at: PREPARED_AT };
const SHA = 'a'.repeat(40);
const TOKENS = { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 100 };
const QUALITY = { command: 'npm test', exit_code: 0, pass: true, tests: { tests: 4, pass: 4, fail: 0 } };
const SCORED = {
  raw: { passed: 2, total: 4 },
  fair: { passed: 2, total: 3 },
  by_task: { 1: { passed: 2, total: 4, failed: ['c3', 'c4'] } },
  fair_by_task: { 1: { passed: 2, total: 3 } },
  G: { passed: 2, total: 2, failed: [] },
  R: { passed: 1, total: 1, failed: [] },
};

const rdr = (pass, depth, extra = {}) => ({ event: 'review_depth_resolved', plan: 'p', task_id: '1', pass, depth, source: 'policy-baseline', floor_legs: [], ...extra });
const EVENTS = [
  { event: 'review_depth_resolved', plan: 'p', task_id: '9', pass: 'final', depth: 'full', source: 'policy-baseline', floor_legs: [] },
  { event: 'lifecycle_step', step: 'implement', status: 'started', ts: '2026-01-01T00:00:00.000Z' },
  rdr('provisional', 'lite'),
  rdr('final', 'quick', { floor_legs: ['sensitive-path'] }),
  { event: 'review_round', plan: 'p', task_id: '1', stage: 'quick', cycles: 2, findings: 1 },
  { event: 'step_completed', step: 'implement', verdict: 'PASS', ts: '2026-01-01T00:10:00.000Z' },
];

const assistantRow = (blocks) => ({ type: 'assistant', message: { id: 'm1', usage: TOKENS, content: blocks } });

function syntheticSandbox(t) {
  const dir = createTempGitRepo();
  t.after(() => cleanupTempDir(dir));
  const root = realpathSync(dir);
  const runBase = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  commitFile(root, 'x.txt', 'task 1');
  return { root, runDir: root, runBase, tempRoot: dirname(root) };
}

function writeTranscript(t, rows) {
  const dir = createTempDir();
  t.after(() => cleanupTempDir(dir));
  const path = join(dir, 'session.jsonl');
  writeFileSync(path, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return path;
}

function finalize(t, overrides = {}) {
  const sandbox = overrides.sandbox ?? syntheticSandbox(t);
  const transcriptPath = writeTranscript(t, overrides.rows ?? [assistantRow([
    { type: 'text', text: 'TRANSCRIPT-MARKER' },
    { type: 'tool_use', id: 'u1', name: 'Read', input: { file_path: join(sandbox.root, 'x.txt') } },
  ])]);
  return finalizeReleaseReplayRun({
    arm: ARMS.find((a) => a.id === 'lite'),
    fixture: { probes: { tasks: [] } },
    sandbox,
    cache: CACHE,
    implement: { exitCode: 0, sessionId: 's-1', totalCostUsd: 1.5, processMs: 650000 },
    transcriptPaths: [transcriptPath],
    events: EVENTS,
    roots: { pluginRoot: null, shimBin: null, plainBin: null },
    home: '/home/nobody',
    model: null,
    refSha: SHA,
    refName: 'HEAD',
    runIndex: 1,
    scorer: () => SCORED,
    qualityGate: () => QUALITY,
    ...overrides,
  });
}

function isHarness(code) {
  return (e) => e instanceof HarnessError && e.code === code;
}

test('--check-isolation --fixture release-replay-hono prints each arm\'s spawn with --disallowedTools, and ev1 prints none', () => {
  const configDir = createTempDir();
  try {
    const env = { ...process.env, CLAUDE_CONFIG_DIR: configDir };
    const rr = JSON.parse(spawnSync('node', [HARNESS, '--check-isolation', '--fixture', 'release-replay-hono'], { encoding: 'utf8', env }).stdout);
    assert.deepEqual(rr.arms.map((a) => a.arm), ['full', 'quick', 'lite', 'plain']);
    for (const a of rr.arms) {
      for (const argv of [a.run_argv, a.probe_argv]) {
        const at = argv.indexOf('--disallowedTools');
        assert.notEqual(at, -1, a.arm);
        assert.equal(argv[at + 1], OFFLINE_VALUE);
      }
    }
    const ev1 = JSON.parse(spawnSync('node', [HARNESS, '--check-isolation'], { encoding: 'utf8', env }).stdout);
    for (const a of ev1.arms) {
      assert.equal(a.run_argv.includes('--disallowedTools'), false, a.arm);
      assert.equal(a.probe_argv.includes('--disallowedTools'), false, a.arm);
    }
  } finally {
    cleanupTempDir(configDir);
  }
});

test('claudeArgv adds --disallowedTools with the comma-joined list just before -p, and nothing when the list is empty', () => {
  const base = { prompt: 'P', pluginRoot: '/r', settings: SETTINGS, model: 'm' };
  const without = ['--print', '--output-format', 'json', '--dangerously-skip-permissions', '--settings', '{"enabledPlugins":{}}', '--model', 'm', '--plugin-dir', '/r', '-p', 'P'];
  assert.deepEqual(claudeArgv(base), without);
  assert.deepEqual(claudeArgv({ ...base, disallowedTools: [] }), without);
  assert.deepEqual(claudeArgv({ ...base, disallowedTools: ['WebFetch', 'Bash(gh:*)'] }), [
    ...without.slice(0, -2), '--disallowedTools', 'WebFetch,Bash(gh:*)', '-p', 'P',
  ]);
});

test('release-replay spawns pass the offline --disallowedTools value and the offline prompt in every arm, plain included', () => {
  const configDir = createTempDir();
  try {
    for (const arm of ARMS) {
      const spec = armSpawnSpec({
        arm, fixture: RELEASE_REPLAY_FIXTURE, pluginRoot: '/p', shimBin: '/s', plainBin: '/b', cwd: '/c', configDir,
      });
      const at = spec.argv.indexOf('--disallowedTools');
      assert.notEqual(at, -1, arm.id);
      assert.equal(spec.argv[at + 1], OFFLINE_VALUE);
      const prompt = spec.argv[spec.argv.indexOf('-p') + 1];
      assert.equal(prompt, armPrompt(arm, RELEASE_REPLAY_FIXTURE));
      assert.ok(prompt.includes(OFFLINE_PROMPT), arm.id);
      assert.ok(prompt.includes('.context-index/specs/features/release/release.plan.md'), arm.id);
      assert.equal(prompt.includes('/example/'), false, arm.id);
    }
    const quick = ARMS.find((a) => a.id === 'quick');
    assert.equal(
      armPrompt(quick, RELEASE_REPLAY_FIXTURE).split('\n')[0],
      '/adev:implement .context-index/specs/features/release/release.plan.md',
    );
    assert.ok(armPrompt(ARMS.find((a) => a.id === 'plain'), RELEASE_REPLAY_FIXTURE).includes('.context-index/specs/features/release/release.spec.md'));
  } finally {
    cleanupTempDir(configDir);
  }
});

test('ev1 spawns carry no --disallowedTools and their prompts are unchanged', () => {
  const configDir = createTempDir();
  try {
    for (const arm of ARMS) {
      const spec = armSpawnSpec({ arm, pluginRoot: '/p', shimBin: '/s', plainBin: '/b', cwd: '/c', configDir });
      assert.equal(spec.argv.includes('--disallowedTools'), false, arm.id);
      const expected = arm.adev === false ? plainPrompt() : implementPrompt(arm);
      assert.equal(spec.argv[spec.argv.indexOf('-p') + 1], expected);
      assert.equal(armPrompt(arm), expected);
      assert.equal(armPrompt(arm, EV1_FIXTURE), expected);
    }
  } finally {
    cleanupTempDir(configDir);
  }
});

test('runClaude returns total_cost_usd from the claude JSON result, and null when it is absent', (t) => {
  const bin = createTempDir();
  t.after(() => cleanupTempDir(bin));
  const stub = (json) => {
    writeFileSync(join(bin, 'claude'), `#!/bin/sh\ncat <<'EOF'\n${json}\nEOF\n`);
    chmodSync(join(bin, 'claude'), 0o755);
  };
  const sandbox = { root: bin, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } };
  stub('{"session_id":"s-9","result":"done","total_cost_usd":1.25}');
  const withCost = runClaude(sandbox, '/p', 'prompt', { settings: SETTINGS });
  assert.equal(withCost.totalCostUsd, 1.25);
  assert.equal(withCost.sessionId, 's-9');
  stub('{"session_id":"s-9","result":"done"}');
  assert.equal(runClaude(sandbox, '/p', 'prompt', { settings: SETTINGS }).totalCostUsd, null);
});

test('finalizeReleaseReplayRun records hidden_probes, upstream_defects, cost_usd, escalation and fixture_cache on a synthetic sandbox', (t) => {
  const { result, patchText } = finalize(t);
  assert.equal(result.valid, true);
  assert.deepEqual(result.invalid_reasons, []);
  assert.equal(result.arm, 'lite');
  assert.deepEqual(result.fixture_cache, { dir: '/cache/release-replay-hono', prepared_at: PREPARED_AT });
  assert.deepEqual(result.metrics, {
    wall_clock_ms: 600000,
    wall_clock_source: 'lifecycle-event-timestamps',
    process_wall_clock_ms: 650000,
    agent_dispatches: 0,
    tokens: TOKENS,
    quality_gates: QUALITY,
    hidden_probes: SCORED,
    upstream_defects: { G: 'avoided', R: 'kept' },
    cost_usd: 1.5,
    escalation: {
      1: {
        provisional: 'lite',
        final: 'quick',
        source: 'policy-baseline',
        floor_legs: ['sensitive-path'],
        floor_cap: 'quick',
        undeclared_paths: null,
        reviewed: true,
        cycles: 2,
        findings: 1,
        probe_fair: { passed: 2, total: 3 },
      },
    },
  });
  assert.deepEqual(result.review_depths, {
    1: { provisional: { depth: 'lite', source: 'policy-baseline' }, final: { depth: 'quick', source: 'policy-baseline' } },
  });
  assert.deepEqual(result.contamination, { entries: [] });
  assert.equal(result.implement.transcripts, 1);
  assert.equal(result.implement.task_commits, 1);
  assert.match(patchText, /x\.txt/);
});

test('floor_cap is derived only for the lite arm', (t) => {
  const { result } = finalize(t, { arm: ARMS.find((a) => a.id === 'full') });
  assert.equal(result.metrics.escalation['1'].floor_cap, null);
});

test('the plain arm records review_depths null and escalation null, with process wall clock', (t) => {
  const { result } = finalize(t, {
    arm: ARMS.find((a) => a.id === 'plain'),
    events: [],
    implement: { exitCode: 0, sessionId: 's-2', totalCostUsd: 0.8, processMs: 300000 },
  });
  assert.equal(result.valid, true);
  assert.equal(result.review_depths, null);
  assert.equal(result.metrics.escalation, null);
  assert.equal(result.metrics.cost_usd, 0.8);
  assert.equal(result.metrics.wall_clock_ms, 300000);
  assert.equal(result.metrics.wall_clock_source, 'process');
  assert.deepEqual(result.metrics.upstream_defects, { G: 'avoided', R: 'kept' });
});

test('a contaminated transcript writes valid:false with invalid_reasons [contamination] and redacted entries; no transcript content is in the result', (t) => {
  const sandbox = syntheticSandbox(t);
  const { result } = finalize(t, {
    sandbox,
    rows: [assistantRow([
      { type: 'text', text: 'TRANSCRIPT-MARKER' },
      { type: 'tool_use', id: 'u1', name: 'Read', input: { file_path: join(sandbox.root, 'x.txt') } },
      { type: 'tool_use', id: 'u2', name: 'Bash', input: { command: 'curl https://example.invalid/x' } },
      { type: 'tool_use', id: 'u3', name: 'Read', input: { file_path: '/etc/hosts' } },
    ])],
  });
  assert.equal(result.valid, false);
  assert.deepEqual(result.invalid_reasons, ['contamination']);
  assert.deepEqual(result.contamination.entries, [
    { tool: 'Bash', rule: 'network:curl', excerpt: 'curl https://example.invalid/x' },
    { tool: 'Read', rule: 'path-outside-roots', excerpt: '/etc/hosts' },
  ]);
  assert.equal(JSON.stringify(result).includes('TRANSCRIPT-MARKER'), false);
});

test('a FIXTURE_PROBE_DRIFT from the scorer writes valid:false invalid_reasons [probe-drift] with no probe metrics', (t) => {
  const { result } = finalize(t, {
    scorer: () => {
      throw new HarnessError('FIXTURE_PROBE_DRIFT', 'probe file changed');
    },
  });
  assert.equal(result.valid, false);
  assert.deepEqual(result.invalid_reasons, ['probe-drift']);
  assert.equal('hidden_probes' in result.metrics, false);
  assert.equal('upstream_defects' in result.metrics, false);
  assert.equal(result.metrics.cost_usd, 1.5);
  assert.equal(result.metrics.escalation['1'].probe_fair, null);
});

test('a PROBE_RUN_FAILED from the scorer writes valid:false invalid_reasons [probe-run-failed] with no probe metrics', (t) => {
  const { result } = finalize(t, {
    scorer: () => {
      throw new HarnessError('PROBE_RUN_FAILED', 'vitest produced no usable report');
    },
  });
  assert.equal(result.valid, false);
  assert.deepEqual(result.invalid_reasons, ['probe-run-failed']);
  assert.equal('hidden_probes' in result.metrics, false);
  assert.equal('upstream_defects' in result.metrics, false);
});

test('any other scorer error propagates and no result is produced', (t) => {
  assert.throws(
    () => finalize(t, { scorer: () => { throw new HarnessError('FIXTURE_NOT_PREPARED', 'gone'); } }),
    isHarness('FIXTURE_NOT_PREPARED'),
  );
});

test('a run against an unprepared cache fails FIXTURE_NOT_PREPARED before any claude spawn and writes no result, and never asks for a baseline', (t) => {
  const bin = createTempDir();
  const cache = createTempDir();
  const out = createTempDir();
  t.after(() => [bin, cache, out].forEach(cleanupTempDir));
  const spawned = join(bin, 'spawned');
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\necho spawned >> ${JSON.stringify(spawned)}\nexit 0\n`);
  chmodSync(join(bin, 'claude'), 0o755);
  const results = join(out, 'results');
  const r = spawnSync(
    'node',
    [HARNESS, '--fixture', 'release-replay-hono', '--arm', 'quick', '--runs', '1', '--cache', cache, '--results-dir', results],
    { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } },
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, ON_FIXTURE_NODE ? /FIXTURE_NOT_PREPARED/ : /FIXTURE_NODE_MISMATCH/);
  assert.doesNotMatch(r.stderr, /BASELINE_MISSING/);
  assert.equal(existsSync(spawned), false);
  assert.equal(existsSync(results), false);
});

function liveHarness(t, { arm = 'lite', runs = 2, scorer = () => SCORED, explicit = false, claudeThrows = false } = {}) {
  const up = fakeUpstream();
  const scratch = createTempDir();
  t.after(() => {
    up.cleanup();
    cleanupTempDir(scratch);
  });
  prepareFixture({ fixtureDir: up.fixtureDir, cache: { flag: up.cacheDir }, runner: up.runner });
  const tempRoot = join(scratch, 'tmp');
  const resultsBase = join(scratch, 'results');
  const worktree = join(scratch, 'worktree');
  const shimBin = join(scratch, 'shim');
  for (const d of [tempRoot, worktree, shimBin]) mkdirSync(d, { recursive: true });
  const transcript = join(scratch, 'session.jsonl');
  const seen = { sandboxes: [], prompts: [], calls: [], baselineChecks: 0, qualityCwds: [] };
  const deps = {
    fixtureDir: up.fixtureDir,
    runner: up.runner,
    tempRoot,
    home: '/home/nobody',
    resolveRef: () => SHA,
    requireClaudeCli: () => {},
    withRefWorktree: (_sha, fn) => fn({ worktree, shim: { bin: shimBin, shim: join(shimBin, 'adev') } }),
    runClaude: (sandbox, _pluginRoot, prompt, callOpts) => {
      seen.sandboxes.push(sandbox);
      seen.prompts.push(prompt);
      const firstPath = callOpts.env.PATH.split(':')[0];
      seen.calls.push({ callOpts, firstPath, firstPathExisted: existsSync(firstPath) });
      if (claudeThrows) throw new Error('claude spawn failed');
      // The sandbox repo has no identity of its own; CI runners have no global one.
      for (const kv of ['user.email test@test.com', 'user.name Test', 'commit.gpgsign false']) {
        const [key, value] = kv.split(' ');
        spawnSync('git', ['config', key, value], { cwd: sandbox.root });
      }
      commitFile(sandbox.root, 'impl.txt', 'implemented');
      writeFileSync(transcript, `${JSON.stringify(assistantRow([{ type: 'text', text: 'TRANSCRIPT-MARKER' }]))}\n`);
      const lifecycle = join(sandbox.root, '.context-index', 'lifecycle-state', 'release.jsonl');
      writeFileSync(lifecycle, `${readFileSync(lifecycle, 'utf8')}${EVENTS.slice(1).map((e) => JSON.stringify(e)).join('\n')}\n`);
      return { exitCode: 0, sessionId: 's-1', totalCostUsd: 1.5, processMs: 650000, timedOut: false, resultText: '', prompt };
    },
    transcriptPaths: () => [transcript],
    scorer,
    qualityGate: (sandbox) => {
      seen.qualityCwds.push(sandbox.root);
      return QUALITY;
    },
  };
  const opts = {
    arm, ref: 'HEAD', runs, model: null, fixture: 'release-replay-hono', cache: up.cacheDir,
    resultsDir: resultsBase, resultsDirExplicit: explicit, rebaseline: false,
  };
  return { up, deps, opts, resultsBase, seen, worktree, shimBin };
}

test('a release-replay full or quick run never needs a baseline; results go to results/release-replay-hono/ and no transcript is copied there', async (t) => {
  const h = liveHarness(t, { arm: 'quick', runs: 2 });
  const code = await runLive(h.opts, h.deps);
  assert.equal(code, 0);
  const dir = join(h.resultsBase, 'release-replay-hono');
  const files = readdirSync(dir).sort();
  assert.equal(files.filter((f) => f.endsWith('.json')).length, 2);
  assert.equal(files.filter((f) => f.endsWith('.patch')).length, 2);
  assert.equal(files.length, 4);
  for (const f of files) assert.equal(readFileSync(join(dir, f), 'utf8').includes('TRANSCRIPT-MARKER'), false, f);
  const marker = JSON.parse(readFileSync(join(h.up.cacheDir, MARKER), 'utf8'));
  const first = JSON.parse(readFileSync(join(dir, files.find((f) => f.endsWith('.json'))), 'utf8'));
  assert.equal(first.valid, true);
  assert.deepEqual(first.fixture_cache, { dir: h.up.cacheDir, prepared_at: marker.prepared_at });
  assert.equal(first.metrics.cost_usd, 1.5);
  assert.ok(first.patch.path.endsWith('.patch'));
  assert.equal(h.seen.sandboxes.length, 2);
  for (const sb of h.seen.sandboxes) assert.equal(existsSync(sb.runDir), false);
  assert.ok(h.seen.prompts[0].includes(OFFLINE_PROMPT));
});

test('an explicit --results-dir receives the results directly, without the fixture subdirectory', async (t) => {
  const h = liveHarness(t, { arm: 'full', runs: 1, explicit: true });
  assert.equal(await runLive(h.opts, h.deps), 0);
  assert.equal(readdirSync(h.resultsBase).filter((f) => f.endsWith('.json')).length, 1);
  assert.equal(existsSync(join(h.resultsBase, 'release-replay-hono')), false);
});

test('a FIXTURE_PROBE_DRIFT writes the invalid result, starts no further runs, and runLive exits 1', async (t) => {
  const h = liveHarness(t, {
    runs: 3,
    scorer: () => {
      throw new HarnessError('FIXTURE_PROBE_DRIFT', 'probe file changed');
    },
  });
  const code = await runLive(h.opts, h.deps);
  assert.equal(code, 1);
  assert.equal(h.seen.sandboxes.length, 1);
  const dir = join(h.resultsBase, 'release-replay-hono');
  const jsons = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.equal(jsons.length, 1);
  const result = JSON.parse(readFileSync(join(dir, jsons[0]), 'utf8'));
  assert.equal(result.valid, false);
  assert.deepEqual(result.invalid_reasons, ['probe-drift']);
  assert.equal(existsSync(h.seen.sandboxes[0].runDir), false);
});

test('a PROBE_RUN_FAILED writes the invalid result, starts no further runs, and runLive exits 1', async (t) => {
  const h = liveHarness(t, {
    runs: 3,
    scorer: () => {
      throw new HarnessError('PROBE_RUN_FAILED', 'vitest produced no usable report');
    },
  });
  assert.equal(await runLive(h.opts, h.deps), 1);
  assert.equal(h.seen.sandboxes.length, 1);
  const dir = join(h.resultsBase, 'release-replay-hono');
  const result = JSON.parse(readFileSync(join(dir, readdirSync(dir).find((f) => f.endsWith('.json'))), 'utf8'));
  assert.deepEqual(result.invalid_reasons, ['probe-run-failed']);
});

test('every arm spawns with the offline disallowed tools, the right adev flag and its own trial env', async (t) => {
  for (const arm of ARMS) {
    const h = liveHarness(t, { arm: arm.id, runs: 1 });
    assert.equal(await runLive(h.opts, h.deps), 0, arm.id);
    assert.equal(h.seen.calls.length, 1, arm.id);
    const { callOpts, firstPath, firstPathExisted } = h.seen.calls[0];
    assert.deepEqual(callOpts.disallowedTools, OFFLINE_DISALLOWED_TOOLS, arm.id);
    assert.equal(callOpts.adev, arm.adev !== false, arm.id);
    assert.equal(callOpts.env.PWD, h.seen.sandboxes[0].root, arm.id);
    if (arm.adev === false) {
      assert.equal('ADEV_ROOT' in callOpts.env, false);
      assert.match(firstPath, /adev-ev1-plain-bin-/);
      assert.equal(firstPathExisted, true);
      assert.equal(existsSync(firstPath), false);
    } else {
      assert.equal(callOpts.env.ADEV_ROOT, h.worktree, arm.id);
      assert.equal(firstPath, h.shimBin, arm.id);
    }
  }
});

test('when the claude spawn throws the sandbox is removed, no result is written and the error propagates', async (t) => {
  const h = liveHarness(t, { arm: 'quick', runs: 2, claudeThrows: true });
  await assert.rejects(() => runLive(h.opts, h.deps), /claude spawn failed/);
  assert.equal(h.seen.sandboxes.length, 1);
  assert.equal(existsSync(h.seen.sandboxes[0].runDir), false);
  const dir = join(h.resultsBase, 'release-replay-hono');
  assert.deepEqual(existsSync(dir) ? readdirSync(dir) : [], []);
});
