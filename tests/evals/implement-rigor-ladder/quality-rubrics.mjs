// EV-1 quality rubrics scored from a run's recorded patch: R1 test strength
// (mutation testing restricted to the lines the run added) and R2 scope
// discipline. Pure functions; score-rubrics.mjs does the I/O.

import { createHash } from 'node:crypto';

const round4 = (n) => Math.round(n * 10000) / 10000;
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;

/**
 * The files of a unified diff with the new-file line numbers of each added
 * line and the count of removed lines. A deleted file keeps its old path.
 *
 * @returns {Array<{ path: string, added: number[], removed: number }>}
 */
export function parsePatch(text) {
  const files = [];
  let file = null;
  let line = 0;
  let inHunk = false;
  for (const raw of String(text ?? '').split('\n')) {
    const header = /^diff --git a\/(.+) b\/(.+)$/.exec(raw);
    if (header) {
      file = { path: header[2], added: [], removed: 0 };
      files.push(file);
      inHunk = false;
      continue;
    }
    if (!file) continue;
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      line = Number(hunk[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk) continue;
    if (raw.startsWith('+')) file.added.push(line++);
    else if (raw.startsWith('-')) file.removed++;
    else if (raw.startsWith(' ')) line++;
  }
  return files;
}

/**
 * R2. `declared` is every path the plan's `**Files:**` blocks name;
 * `upstreamSourceLines` is the same line count over the upstream task commits.
 */
export function scopeDiscipline(files, { declared, upstreamSourceLines }) {
  const declaredSet = new Set(declared);
  const inSrc = (f) => f.path.startsWith('src/');
  const source = files.filter((f) => inSrc(f) && !TEST_FILE.test(f.path));
  const tests = files.filter((f) => inSrc(f) && TEST_FILE.test(f.path));
  const lines = (list) => list.reduce((n, f) => n + f.added.length + f.removed, 0);
  const sourceLines = lines(source);
  const testLines = lines(tests);
  return {
    undeclared_source_files: source.map((f) => f.path).filter((p) => !declaredSet.has(p)).sort(),
    other_files: files.filter((f) => !inSrc(f)).map((f) => f.path).sort(),
    source_lines: sourceLines,
    test_lines: testLines,
    source_vs_upstream: upstreamSourceLines > 0 ? round4(sourceLines / upstreamSourceLines) : null,
    test_to_source: sourceLines > 0 ? round4(testLines / sourceLines) : null,
  };
}

// [name, pattern, replacement]. Each mutant replaces one match on one line.
const OPERATORS = [
  ['===', /===/g, '!=='],
  ['!==', /!==/g, '==='],
  ['==', /(?<![=!])==(?!=)/g, '!='],
  ['!=', /!=(?!=)/g, '=='],
  ['<=', /<=/g, '<'],
  ['>=', /(?<![=>])>=/g, '>'],
  ['<', / < /g, ' <= '],
  ['>', / > /g, ' >= '],
  ['&&', /&&(?!=)/g, '||'],
  ['||', /\|\|(?!=)/g, '&&'],
  ['true', /\btrue\b/g, 'false'],
  ['false', /\bfalse\b/g, 'true'],
  ['!', /!(?=[A-Za-z_$(])/g, ''],
  ['+1', / \+ 1\b/g, ' - 1'],
  ['-1', / - 1\b/g, ' + 1'],
];

// Mutating these changes no runtime behavior, or only breaks compilation.
const NOT_CODE = /^\s*(?:import\b|export\s+(?:type|interface)\b|type\s|interface\s|declare\s|\/\/|\/\*|\*)/;

/** True for each character of `line` outside string literals, template literals and a trailing `//` comment. */
function codeMask(line) {
  const mask = new Array(line.length).fill(true);
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      mask[i] = false;
      if (c === '\\') mask[++i] = false;
      else if (c === quote) quote = null;
    } else if (c === "'" || c === '"' || c === '`') {
      quote = c;
      mask[i] = false;
    } else if (c === '/' && line[i + 1] === '/') {
      mask.fill(false, i);
      break;
    }
  }
  return mask;
}

/**
 * Every mutant of the given 1-based lines of `text`, in line then column order.
 *
 * @returns {Array<{ line: number, col: number, operator: string, text: string }>}
 */
export function mutantsForLines(text, lineNumbers) {
  const lines = text.split('\n');
  const out = [];
  for (const n of [...new Set(lineNumbers)].sort((a, b) => a - b)) {
    const line = lines[n - 1];
    if (line === undefined || line.trim() === '' || NOT_CODE.test(line)) continue;
    const mask = codeMask(line);
    const found = [];
    for (const [operator, pattern, replacement] of OPERATORS) {
      for (const m of line.matchAll(pattern)) {
        const span = mask.slice(m.index, m.index + m[0].length);
        if (!span.every(Boolean)) continue;
        const mutated = line.slice(0, m.index) + replacement + line.slice(m.index + m[0].length);
        found.push({ line: n, col: m.index, operator, text: [...lines.slice(0, n - 1), mutated, ...lines.slice(n)].join('\n') });
      }
    }
    out.push(...found.sort((a, b) => a.col - b.col));
  }
  return out;
}

const key = (m) => `${m.file}\u0000${m.line}\u0000${m.col ?? 0}\u0000${m.operator}`;
const canonical = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || (a.col ?? 0) - (b.col ?? 0) || (a.operator < b.operator ? -1 : a.operator > b.operator ? 1 : 0));

/**
 * At most `max` mutants, the same for the same pool and seed in any order.
 * Each file gets a share in proportion to its mutants, at least one while
 * the cap allows, and the rest is filled by hash rank.
 */
export function sampleMutants(pool, { max, seed }) {
  const rank = (m) => createHash('sha256').update(`${seed}\u0000${key(m)}`).digest('hex');
  const ranked = [...pool].sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0));
  if (ranked.length <= max) return ranked.sort(canonical);
  const byFile = new Map();
  for (const m of ranked) {
    if (!byFile.has(m.file)) byFile.set(m.file, []);
    byFile.get(m.file).push(m);
  }
  const files = [...byFile.keys()].sort((a, b) => (rank({ file: a, line: 0, operator: '' }) < rank({ file: b, line: 0, operator: '' }) ? -1 : 1));
  const chosen = new Set();
  for (const f of files.slice(0, max)) {
    const quota = Math.max(1, Math.floor((max * byFile.get(f).length) / ranked.length));
    for (const m of byFile.get(f).slice(0, quota)) chosen.add(m);
  }
  for (const m of ranked) {
    if (chosen.size >= max) break;
    chosen.add(m);
  }
  return [...chosen].slice(0, max).sort(canonical);
}

/**
 * R1. `runTests({ file })` runs the tests beside `file` on the unmutated
 * tree; `runTests({ file, text, mutant })` runs them with `file` replaced by
 * `text`. Each returns `{ exitCode, timedOut }`. A timeout counts as a kill
 * (a mutant that loops forever is detected) and is also counted in `timed_out`,
 * since a share of timeouts well above zero means the machine was too loaded
 * for the score to be trusted.
 */
export function scoreTestStrength(mutants, { runTests }) {
  const byFile = new Map();
  for (const m of mutants) {
    if (!byFile.has(m.file)) byFile.set(m.file, []);
    byFile.get(m.file).push(m);
  }
  let tested = 0;
  let killed = 0;
  let timedOut = 0;
  const survived = [];
  const skipped = [];
  for (const [file, list] of byFile) {
    const base = runTests({ file });
    if (base.timedOut || base.exitCode !== 0) {
      skipped.push(file);
      continue;
    }
    for (const m of list) {
      const r = runTests({ file, text: m.text, mutant: m });
      tested++;
      if (r.timedOut) timedOut++;
      if (r.timedOut || r.exitCode !== 0) killed++;
      else survived.push({ file, line: m.line, operator: m.operator });
    }
  }
  return { mutants: tested, killed, timed_out: timedOut, score: tested > 0 ? round4(killed / tested) : null, survived, skipped_files: skipped };
}
