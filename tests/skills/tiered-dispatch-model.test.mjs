// An Agent dispatch without `model` silently runs on the orchestrator's
// session model, defeating the tier the skill assigns. These checks keep every
// documented dispatch signature in skill markdown carrying `model`, resolved
// through `adev model-tier resolve` rather than a hand-read of the YAML.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');
const SKILLS = join(ROOT, 'skills');

// Inline call-shape signatures such as `Agent({description, prompt, model, run_in_background: false})`.
const SIGNATURE = /Agent\(\{([a-z_,: ]+)\}\)/g;

function markdownFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'evals') continue;
      out.push(...markdownFiles(p));
    } else if (name.endsWith('.md')) {
      out.push(p);
    }
  }
  return out;
}

const files = markdownFiles(SKILLS);

function signatures() {
  const found = [];
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const m of line.matchAll(SIGNATURE)) {
        found.push({ file: relative(ROOT, file), line: i + 1, fields: m[1] });
      }
    });
  }
  return found;
}

test('the signature scan finds the known dispatch sites', () => {
  // Guards the guard: a regex that silently matched nothing would pass every check below.
  assert.ok(signatures().length >= 10, `expected at least 10 dispatch signatures, found ${signatures().length}`);
});

test('every Agent dispatch signature in skill markdown passes model', () => {
  const missing = signatures()
    .filter((s) => !s.fields.split(',').map((f) => f.split(':')[0].trim()).includes('model'))
    .map((s) => `${s.file}:${s.line}  Agent({${s.fields}})`);
  assert.deepEqual(missing, [], `dispatches without model (they inherit the session model):\n${missing.join('\n')}`);
});

test('every skill that documents a dispatch signature resolves the model with adev model-tier resolve', () => {
  const skillsWithSignatures = new Set(signatures().map((s) => s.file.split('/')[1]));
  const unresolved = [];
  for (const skill of skillsWithSignatures) {
    const text = files
      .filter((f) => relative(SKILLS, f).split('/')[0] === skill)
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n');
    if (!text.includes('adev model-tier resolve')) unresolved.push(skill);
  }
  assert.deepEqual(unresolved, []);
});

test('no skill tells the agent to fall back to hand-picked hardcoded model defaults', () => {
  const offenders = files
    .filter((f) => /hardcoded defaults? (from|in) `?\.context-index\/specs\/cross-cutting\/model-routing/.test(readFileSync(f, 'utf8')))
    .map((f) => relative(ROOT, f));
  assert.deepEqual(offenders, []);
});
