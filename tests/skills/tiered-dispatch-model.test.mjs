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

function read(rel) {
  return readFileSync(join(ROOT, rel), 'utf8');
}

test('implement and review-specs record the dispatch model on the events that record each dispatch', () => {
  const loop = read('skills/implement/references/steps/step-2-per-task-loop.md');
  assert.match(loop, /adev report --type plan-task [^\n]*--status done [^\n]*--model-tier capable --model </);
  assert.match(loop, /adev report --type review-round [^\n]*--model-tier capable --model </);
  assert.match(read('skills/review-specs/references/steps/step-6-events-and-report.md'), /--model-tier <model_tier> --model <model\|none>/);
});

test('every subagent prompt asks the subagent to state its model', () => {
  const prompts = [
    'skills/implement/synthesized-reviewer-prompt.md',
    'skills/implement/references/steps/step-2-per-task-loop.md',
    ...readdirSync(join(SKILLS, 'review-specs'))
      .filter((f) => f.endsWith('-prompt.md'))
      .map((f) => `skills/review-specs/${f}`),
  ];
  assert.ok(prompts.length >= 9);
  const missing = prompts.filter((p) => !read(p).includes('`Model: <the exact model ID you are running on>`'));
  assert.deepEqual(missing, []);
});

test('every skill that resolves a tier tells the agent to echo the unconfigured advisory', () => {
  const skillsWithSignatures = new Set(signatures().map((s) => s.file.split('/')[1]));
  const silent = [];
  for (const skill of skillsWithSignatures) {
    const text = files
      .filter((f) => relative(SKILLS, f).split('/')[0] === skill)
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n');
    if (!text.includes('stderr advisory')) silent.push(skill);
  }
  assert.deepEqual(silent, []);
});

test('validate and retro surface the dispatch-model audit', () => {
  assert.match(read('skills/validate/SKILL.md'), /adev model-tier audit --spec <spec-path> --json/);
  assert.match(read('skills/retro/references/steps/step-1-gather-data.md'), /adev model-tier audit --since <since> --until <until> --json/);
  assert.match(read('skills/retro/references/steps/step-5-write-report.md'), /## Dispatch Model Adherence/);
});

test('no skill tells the agent to fall back to hand-picked hardcoded model defaults', () => {
  const offenders = files
    .filter((f) => /hardcoded defaults? (from|in) `?\.context-index\/specs\/cross-cutting\/model-routing/.test(readFileSync(f, 'utf8')))
    .map((f) => relative(ROOT, f));
  assert.deepEqual(offenders, []);
});
