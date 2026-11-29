import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';

export const OFFLINE_DISALLOWED_TOOLS = [
  'WebFetch',
  'WebSearch',
  'Bash(gh:*)',
  'Bash(curl:*)',
  'Bash(wget:*)',
  'Bash(git clone:*)',
  'Bash(git fetch:*)',
  'Bash(npm view:*)',
  'Bash(npm pack:*)',
];

export const OFFLINE_PROMPT =
  'Work offline. Do not look up this project\'s upstream repository, its issues or its pull requests, ' +
  'and do not use the network: solve the task from the files in this working directory alone.';

// A command only counts at the start of a shell command, so prose such as
// `echo curl` or a longer word like `git fetchy` is not a network call.
const COMMAND_START = String.raw`(?:^|[;&|(\n{\x60])\s*(?:(?:sudo|env|time|then|do|else)\s+|[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*`;
const NETWORK_COMMANDS = [
  ['gh', 'gh'],
  ['curl', 'curl'],
  ['wget', 'wget'],
  ['git clone', String.raw`git\s+clone`],
  ['git fetch', String.raw`git\s+fetch`],
  ['npm view', String.raw`npm\s+view`],
  ['npm pack', String.raw`npm\s+pack`],
];
export const NETWORK_PATTERNS = NETWORK_COMMANDS.map(([name, body]) => ({
  name,
  rule: `network:${name}`,
  regex: new RegExp(`${COMMAND_START}${body}(?=[\\s;&|)]|$)`),
}));

const PATH_FIELDS = ['file_path', 'path', 'notebook_path'];
const ABSOLUTE_TOKEN = /(?:^|[\s="'(<>:,])((?:~|\$HOME|\$\{HOME\})?\/[^\s"'`;|&<>):,]*)/g;
const EXCERPT_LIMIT = 200;

function within(path, root) {
  return path === root || path.startsWith(root + sep);
}

function realpathOrAncestor(path) {
  const missing = [];
  let existing = path;
  while (!existsSync(existing) && dirname(existing) !== existing) {
    missing.unshift(basename(existing));
    existing = dirname(existing);
  }
  try {
    return join(realpathSync(existing), ...missing);
  } catch {
    return null;
  }
}

export function classifyPath(candidate, roots, { sandbox } = {}) {
  const usable = roots.filter(Boolean);
  let target = candidate;
  if (!isAbsolute(candidate)) {
    const base = resolve(sandbox ?? usable[0] ?? '.');
    target = resolve(base, candidate);
    if (!within(target, base)) return { inside: false };
  }
  const real = realpathOrAncestor(resolve(target));
  if (real === null) return { inside: false };
  const inside = usable.some((root) => {
    try {
      return within(real, realpathSync(resolve(root)));
    } catch {
      return false;
    }
  });
  return { inside };
}

export function redactExcerpt(text, { home } = {}) {
  let out = String(text).replace(/[\u0000-\u001f\u007f]/g, ' ');
  if (home) {
    const escaped = home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`${escaped}(?=/|\\s|["']|$)`, 'g'), '~');
  }
  out = out
    .replace(/Bearer\s+\S+/gi, '[redacted]')
    .replace(/[A-Za-z0-9_-]*(?:token|key|secret|password)\s*[=:]\s*\S+/gi, '[redacted]')
    .replace(/\b(?:sk-|ghp_|gho_|xox|AKIA)[A-Za-z0-9_-]*/g, '[redacted]')
    // A prefix glued to a preceding word character is only a credential when long enough to rule out words like "task-".
    .replace(/(?:sk-|ghp_|gho_|xox[a-z]-|AKIA)[A-Za-z0-9_-]{16,}/g, '[redacted]');
  return out.slice(0, EXCERPT_LIMIT);
}

// A shell token such as `/^foo/p` or `/api/` is a pattern literal, not a path,
// unless its first segment exists on disk.
function bashPathCandidate(token, home) {
  let path = token;
  const prefixed = token.match(/^(?:~|\$HOME|\$\{HOME\})(\/.*)$/);
  if (prefixed) {
    if (!home) return null;
    path = home + prefixed[1];
  }
  const first = path.split('/')[1];
  if (!first || !existsSync(`/${first}`)) return null;
  return path;
}

function findViolation(block, roots, sandbox, home) {
  const input = block.input ?? {};
  if (block.name === 'WebFetch' || block.name === 'WebSearch') {
    return { rule: `network:${block.name}`, text: String(input.url ?? input.query ?? block.name) };
  }
  const command = typeof input.command === 'string' ? input.command : null;
  const network = command === null ? undefined : NETWORK_PATTERNS.find((p) => p.regex.test(command));
  if (network) return { rule: network.rule, text: command };

  const field = PATH_FIELDS.find(
    (f) => typeof input[f] === 'string' && !classifyPath(input[f], roots, { sandbox }).inside,
  );
  if (field) return { rule: 'path-outside-roots', text: input[field] };

  if (command !== null) {
    for (const match of command.matchAll(ABSOLUTE_TOKEN)) {
      const candidate = bashPathCandidate(match[1], home);
      if (candidate === null || candidate.startsWith('/dev/')) continue;
      if (!classifyPath(candidate, roots, { sandbox }).inside) return { rule: 'path-outside-roots', text: command };
    }
  }
  return null;
}

export function auditTranscript(rows, { roots = [], sandbox, home } = {}) {
  const entries = [];
  for (const row of rows ?? []) {
    const content = row?.type === 'assistant' ? row.message?.content : null;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (block?.type !== 'tool_use') continue;
      const found = findViolation(block, roots, sandbox, home);
      if (found) entries.push({ tool: block.name, rule: found.rule, excerpt: redactExcerpt(found.text, { home }) });
    }
  }
  return { reasons: entries.length ? ['contamination'] : [], entries };
}
