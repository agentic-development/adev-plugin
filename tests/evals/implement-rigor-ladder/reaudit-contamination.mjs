#!/usr/bin/env node
// Re-run the transcript contamination audit over recorded release-replay
// results, from the session transcripts the harness left under
// `<CLAUDE_CONFIG_DIR>/projects/`. Each result keeps the audit it was written
// with as `contamination.original_entries`, so a re-audit never loses the
// first verdict, and running it twice gives the same file.
//
//   node tests/evals/implement-rigor-ladder/reaudit-contamination.mjs [--results-dir <dir>] [--dry-run]

import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { auditTranscript, sessionDirsFor } from './contamination-audit.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const AUDIT_RULE = 'write-before-read';

function readJsonl(path) {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
}

// The sandbox directory is gone by now, so the transcript is found by its
// session id rather than by re-deriving the project key from the sandbox path.
export function findTranscripts(sessionId, projectsRoot) {
  for (const key of readdirSync(projectsRoot)) {
    const main = join(projectsRoot, key, `${sessionId}.jsonl`);
    if (!existsSync(main)) continue;
    const subDir = join(projectsRoot, key, sessionId, 'subagents');
    const subs = existsSync(subDir)
      ? readdirSync(subDir).filter((f) => f.endsWith('.jsonl')).sort().map((f) => join(subDir, f))
      : [];
    return [main, ...subs];
  }
  return [];
}

export function reauditResult(result, { projectsRoot, home = homedir(), tempRoot = realpathSync(tmpdir()) }) {
  const sessionId = result.implement?.session_id;
  if (!sessionId) return { result, status: 'no-session' };
  const paths = findTranscripts(sessionId, projectsRoot);
  if (paths.length === 0) return { result, status: 'no-transcript' };
  const rows = paths.flatMap(readJsonl);
  const sandbox = rows.find((r) => typeof r?.cwd === 'string')?.cwd;
  if (!sandbox) return { result, status: 'no-cwd' };

  // tempRoot already contains the run's sandbox, plugin worktree and shim, the
  // same roots the harness audited with.
  const audit = auditTranscript(rows, { roots: [sandbox, tempRoot, ...sessionDirsFor(paths)], sandbox, home });
  const stamps = rows.map((r) => r?.timestamp).filter((t) => typeof t === 'string').sort();
  const previous = result.contamination ?? { entries: [] };
  const original = previous.original_entries ?? previous.entries ?? [];
  const otherReasons = (result.invalid_reasons ?? []).filter((r) => r !== 'contamination');
  const invalid = [...otherReasons, ...audit.reasons];
  return {
    status: 'reaudited',
    before: original.length,
    after: audit.entries.length,
    scratch: { writes: audit.scratchWrites, from: stamps[0] ?? null, to: stamps.at(-1) ?? null },
    result: {
      ...result,
      valid: invalid.length === 0,
      invalid_reasons: invalid,
      contamination: { rule: AUDIT_RULE, entries: audit.entries, original_entries: original },
    },
  };
}

function main(argv) {
  let resultsDir = join(HERE, 'results', 'release-replay-hono');
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--results-dir') resultsDir = resolve(argv[++i] ?? '');
    else if (argv[i] === '--dry-run') dryRun = true;
    else {
      console.error(`unknown argument '${argv[i]}'`);
      return 2;
    }
  }
  const projectsRoot = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects');
  let missing = 0;
  const audited = [];
  for (const name of readdirSync(resultsDir).filter((f) => f.endsWith('.json')).sort()) {
    const before = JSON.parse(readFileSync(join(resultsDir, name), 'utf8'));
    const out = reauditResult(before, { projectsRoot });
    if (out.status !== 'reaudited') {
      missing++;
      console.log(`${name}: ${out.status}, left unchanged`);
      continue;
    }
    audited.push({ name, ...out });
  }
  const collisions = scratchCollisions(audited);
  for (const { name, result, before: was, after } of audited) {
    result.contamination.scratch_collisions = collisions.get(name) ?? [];
    const note = result.contamination.scratch_collisions.length ? `, ${result.contamination.scratch_collisions.length} scratch collision(s)` : '';
    console.log(`${name}: ${was} -> ${after} entries, ${result.valid ? 'valid' : `INVALID (${result.invalid_reasons.join(', ')})`}${note}`);
    if (!dryRun) writeFileSync(join(resultsDir, name), `${JSON.stringify(result, null, 2)}\n`);
  }
  return missing ? 1 : 0;
}

/**
 * Scratch paths written by two runs whose sessions overlapped in time: the one
 * way a run could have read another's file that write-before-read cannot rule
 * out from a single transcript.
 */
export function scratchCollisions(audited) {
  const out = new Map();
  for (const a of audited) {
    for (const b of audited) {
      if (a === b || !a.scratch.from || !b.scratch.from) continue;
      if (a.scratch.from > b.scratch.to || b.scratch.from > a.scratch.to) continue;
      for (const path of a.scratch.writes.filter((p) => b.scratch.writes.includes(p))) {
        if (!out.has(a.name)) out.set(a.name, []);
        out.get(a.name).push({ path, other: b.name });
      }
    }
  }
  return out;
}

function invokedDirectly() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  process.exitCode = main(process.argv.slice(2));
}
