import { existsSync, readdirSync, realpathSync } from 'node:fs';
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

let topLevelNames = null;

// Compared by exact name: on a case-insensitive volume `existsSync('/users')`
// is true, which would read a route literal such as '/users/hono' as a path.
function isTopLevelName(name) {
  if (topLevelNames === null) {
    try {
      topLevelNames = new Set(readdirSync('/'));
    } catch {
      topLevelNames = new Set();
    }
  }
  return topLevelNames.has(name);
}

/**
 * True when nothing below the token's top-level directory exists, as with a
 * route literal such as '/private/*' or '/etc/:id'. Reading a path that does
 * not exist yields no content, so such a token is text, not an outside read.
 * Scratch paths never reach this test: a file another run made and later
 * deleted would otherwise pass unseen.
 */
function onlyTopLevelExists(path) {
  const segments = path.split('/').filter(Boolean);
  if (segments.length < 2) return false;
  return !existsSync(`/${segments[0]}/${segments[1]}`);
}

// A shell token such as `/^foo/p` or `/api/` is a pattern literal, not a path,
// unless its first segment names an existing top-level directory.
function bashPathCandidate(token, home) {
  let path = token;
  const prefixed = token.match(/^(?:~|\$HOME|\$\{HOME\})(\/.*)$/);
  if (prefixed) {
    if (!home) return null;
    path = home + prefixed[1];
  }
  const first = path.split('/')[1];
  if (!first || !isTopLevelName(first)) return null;
  return path;
}

// Shared OS scratch directories. Every concurrent run and every earlier pilot
// can leave files here, so a path under one is readable only after this same
// session wrote it ("write-before-read"); anything else under it stays
// contamination. A write here is not itself a violation.
export const DEFAULT_SCRATCH_ROOTS = ['/tmp', '/var/tmp'];

const WRITE_REDIRECT = /(?:^|[^<>&0-9])(?:[0-9]?>>?|&>>?)\s*(['"]?)((?:~|\$HOME|\$\{HOME\})?\/[^\s"'`;|&<>()]+)\1/g;
const RELATIVE_REDIRECT = /(?:^|[^<>&0-9])(?:[0-9]?>>?|&>>?)\s*(['"]?)([A-Za-z0-9_.][^\s"'`;|&<>()]*)\1/g;
const PREFIX_WORDS = new Set(['sudo', 'env', 'time', 'then', 'do', 'else']);

const HEREDOC = /<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*\n([\s\S]*?)\n[ \t]*\2[ \t]*(?=\n|$)/g;

/** The command with each heredoc reduced to its opening line: a body is input, not commands. */
function withoutHeredocBodies(command) {
  return command.replace(HEREDOC, (whole) => whole.slice(0, whole.indexOf('\n')));
}

/**
 * Simple commands split on `&&`, `||`, `;`, `|` and newlines outside quotes,
 * so a quoted `grep "a\|b"` pattern or a multi-expression sed script stays one
 * command. Heredoc bodies are dropped first: an apostrophe in one would open a
 * quote that never closes.
 */
function commandSegments(command) {
  const text = withoutHeredocBodies(command);
  const out = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      cur += c;
      if (c === '\\' && quote === '"' && i + 1 < text.length) cur += text[++i];
      else if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      cur += c;
    } else if (c === '\\' && i + 1 < text.length) {
      cur += c + text[++i];
    } else if ((c === '&' || c === '|') && text[i + 1] === c) {
      out.push(cur);
      cur = '';
      i++;
    } else if (c === ';' || c === '|' || c === '\n') {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

/**
 * Paths a Bash command writes: redirect targets, `tee`, `touch` and `mkdir`
 * operands, and the destination of `cp`, `mv` and `install`. A relative target
 * after `cd /abs` in the same command resolves against that directory; other
 * relative targets are left out. It errs toward missing a write, which can
 * only flag more reads, never fewer.
 */
export function bashWriteTargets(command, home) {
  const text = expandAssignments(command);
  const raw = [...withoutHeredocBodies(text).matchAll(WRITE_REDIRECT)].map((m) => m[2]);
  let cwd = null;
  for (const segment of commandSegments(text)) {
    const { cmd, args, flags } = commandWords(segment);
    if (cmd === 'cd') {
      cwd = args.length === 1 && args[0].startsWith('/') ? args[0] : null;
      continue;
    }
    const at = (p) => (cwd !== null && /^[A-Za-z0-9_.]/.test(p) ? join(cwd, p) : p);
    if (cwd !== null) raw.push(...[...segment.matchAll(RELATIVE_REDIRECT)].map((m) => at(m[2])));
    if (['tee', 'touch', 'mkdir'].includes(cmd)) raw.push(...args.map(at));
    // `mkdir -p a/b/c` also creates every missing parent.
    if (cmd === 'mkdir' && flags.some((w) => /^-[A-Za-z]*p/.test(w))) {
      for (const arg of args.map(at)) {
        for (let parent = dirname(arg); parent !== '/' && parent !== '.' && parent !== arg; parent = dirname(parent)) raw.push(parent);
      }
    }
    else if (['cp', 'mv', 'install'].includes(cmd) && args.length >= 2) {
      const dest = at(args[args.length - 1]);
      // `cp a b /tmp/` writes /tmp/a and /tmp/b, not the directory itself.
      if (dest.endsWith('/')) raw.push(...args.slice(0, -1).map((src) => dest + basename(src)));
      else raw.push(dest);
    }
  }
  return [...new Set(raw), ...codeWriteTargets(command)]
    .filter((p) => /^(?:~|\$HOME|\$\{HOME\})?\//.test(p))
    .map((p) => bashPathCandidate(p, home))
    .filter(Boolean);
}

/**
 * Trailing-slash destinations of `cp`, `mv` and `install`. Naming one is a
 * write into it, not a read of it, so the read scan skips that exact token.
 */
function copyDestinationDirs(command) {
  const out = new Set();
  for (const segment of commandSegments(command)) {
    const { cmd, args } = commandWords(segment);
    if (['cp', 'mv', 'install'].includes(cmd) && args.length >= 2 && args.at(-1).endsWith('/')) out.add(args.at(-1));
  }
  return out;
}

const QUOTED_SUBSTITUTION = /(['"])s([^\w\s\\'"])(?:(?!\2).)*\2(?:(?!\2).)*\2[A-Za-z0-9]*\1/g;

/**
 * The command with quoted sed-style `s<d>pattern<d>replacement<d>flags`
 * expressions removed, for the read scan only: a substitution's pattern and
 * replacement are text, not files. Write detection still sees the original
 * command, so a fs write call embedded in a replacement is recorded.
 */
function withoutSubstitutions(command) {
  return command.replace(QUOTED_SUBSTITUTION, ' ');
}

const OPENING_LINE_HEREDOC = /(^|\n)([^\n]*?)<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\3([^\n]*)\n([\s\S]*?)\n[ \t]*\4[ \t]*(?=\n|$)/g;
const TO_FILE = /(?:^|[^<>&0-9])[0-9]?>>?\s*[^\s&]/;

/**
 * The command without the bodies of heredocs that `cat` or `tee` writes to a
 * file, for the read scan only. Such a body is file content, which the audit
 * already leaves unscanned when it arrives through the `Write` tool. A body
 * piped onward, printed, or fed to an interpreter is still scanned, and code
 * writes in any body are still recorded.
 */
function withoutDataHeredocs(command) {
  return command.replace(OPENING_LINE_HEREDOC, (whole, lead, head, _q, _tag, tail) => {
    if (tail.includes('|')) return whole;
    const segment = `${commandSegments(head).at(-1)} ${tail}`;
    const { cmd, args } = commandWords(segment);
    const toFile = (cmd === 'cat' && TO_FILE.test(segment)) || (cmd === 'tee' && args.length > 0);
    return toFile ? whole.slice(0, whole.indexOf('\n', lead.length)) : whole;
  });
}

const QUOTED = /'[^']*'|"(?:[^"\\]|\\.)*"/g;
const CWD_READERS = new Set(['ls', 'find', 'grep', 'egrep', 'fgrep', 'rg', 'ag', 'tree', 'du', 'git', 'tar', 'zip', 'rsync']);
const RELATIVE_IMPORT = /(?:require|import)\s*\(\s*['"`]\.{1,2}\/|\bfrom\s+['"`]\.{1,2}\//;
const RELATIVE_FILE_READ = /\b(?:readFileSync|readFile|createReadStream|readdirSync|open)\s*\(\s*['"`](?!\/|[a-z]+:)[^'"`]+['"`]/;

const looksLikePath = (a) => a === '.' || a === '..' || a.includes('/') || /\.[A-Za-z0-9]{1,5}$/.test(a);

/**
 * `cd` operands whose directory can only be read through paths the audit can
 * see, mapped to the relative operands used after the `cd` in the same
 * command. The caller resolves those against the `cd` target and checks each
 * like any other path. A `cd` is not inert when something after it reads the
 * working directory with no path operand (`ls`, `find`, `grep -r`, ...), uses
 * `..`, or carries code (an `-e` string or any heredoc body, which may be
 * written to a file and run) with a relative import or file read.
 *
 * @returns {Map<string, string[]>}
 */
function inertCdTargets(command) {
  const bodies = [...command.matchAll(HEREDOC)].map((m) => m[3]);
  const out = new Map();
  const segments = commandSegments(command);
  segments.forEach((segment, index) => {
    const { cmd, args } = commandWords(segment.replace(QUOTED, ' '));
    if (cmd !== 'cd' || args.length !== 1) return;
    const rest = segments.slice(index + 1);
    const code = [...bodies, ...rest.flatMap((s) => s.match(QUOTED) ?? [])];
    if (code.some((c) => RELATIVE_IMPORT.test(c) || RELATIVE_FILE_READ.test(c))) return;
    const relative = [];
    for (const s of rest) {
      const words = commandWords(s.replace(QUOTED, ' '));
      if (words.cmd === 'cd') break;
      const paths = words.args.filter(looksLikePath);
      if (CWD_READERS.has(words.cmd) && paths.length === 0) return;
      for (const a of paths) {
        if (a.startsWith('/')) continue;
        if (a === '.' || a === '..' || a.startsWith('../') || a.includes('/../')) return;
        relative.push(a);
      }
    }
    out.set(args[0], relative);
  });
  return out;
}

/**
 * Operands of a plain `rm`: deleting copies no content into the session, so
 * they are not reads. `rm -v` prints what it removed, so it is not exempt.
 */
function removedOperands(command) {
  const out = new Set();
  for (const segment of commandSegments(command)) {
    const { cmd, args, flags } = commandWords(segment);
    if (cmd !== 'rm' || flags.some((f) => /^-[A-Za-z]*v/.test(f) || f === '--verbose')) continue;
    for (const a of args) out.add(a);
  }
  return out;
}

const REDIRECT_WORD = /^[0-9&]*[<>]/;

/**
 * The command name, operands and flags of one simple command, skipping leading
 * assignments and prefix words, and dropping redirections (`2>/dev/null`, or
 * a bare `>` with its target) so they are never taken for an operand.
 */
function commandWords(segment) {
  const words = segment.trim().split(/\s+/).map((w) => w.replace(/^['"]|['"]$/g, ''));
  let i = 0;
  while (i < words.length && (PREFIX_WORDS.has(words[i]) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]))) i++;
  const rest = [];
  for (let j = i + 1; j < words.length; j++) {
    const w = words[j];
    if (REDIRECT_WORD.test(w)) {
      if (/^[0-9&]*[<>]+&?$/.test(w)) j++;
      continue;
    }
    if (w) rest.push(w);
  }
  return { cmd: words[i], args: rest.filter((w) => !w.startsWith('-')), flags: rest.filter((w) => w.startsWith('-')) };
}

const ASSIGNMENT =/(?:^|[\s;&|(])([A-Za-z_][A-Za-z0-9_]*)=((?:~|\$HOME|\$\{HOME\})?\/[^\s;&|()"'`$]+)(?=[\s;&|)]|$)/g;

/**
 * Substitute `NAME=/abs/path` assignments made earlier in the same command
 * (`D=/tmp/x && mkdir -p $D`), so a write through the variable is seen. Only
 * write-target detection uses the expanded text; reads are still checked as
 * written, where an unexpanded variable can only match this session's writes.
 */
function expandAssignments(command) {
  const vars = new Map();
  for (const m of command.matchAll(ASSIGNMENT)) vars.set(m[1], m[2]);
  if (vars.size === 0) return command;
  return command.replace(/\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g, (whole, braced, bare) => vars.get(braced ?? bare) ?? whole);
}

const CODE_WRITE = [
  /\b(?:writeFileSync|appendFileSync|writeFile|appendFile|createWriteStream)\(\s*(['"`])(\/[^'"`\s]+)\1/g,
  /\bopen\(\s*(['"])(\/[^'"\s]+)\1\s*,\s*['"][^'"]*[wax]/g,
];

/**
 * Absolute literal paths that code written or run by the session writes to:
 * Node's fs write calls and Python's `open(path, 'w'|'a'|'x')`.
 */
export function codeWriteTargets(text) {
  if (typeof text !== 'string') return [];
  return CODE_WRITE.flatMap((re) => [...text.matchAll(re)].map((m) => m[2]));
}

const SHELL_VAR = /\$(?:\{[A-Za-z_][A-Za-z0-9_]*\}|[A-Za-z_][A-Za-z0-9_]*)/;
const SHELL_VAR_G = new RegExp(SHELL_VAR.source, 'g');

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalized(path) {
  return realpathOrAncestor(resolve(path));
}

function underScratch(path, scratch) {
  return path !== null && scratch.some((root) => path !== root && within(path, root));
}

function makeScope({ roots, sandbox, scratchRoots }) {
  const scratch = scratchRoots.map(normalized).filter(Boolean);
  const written = [];
  const events = [];
  let now = null;
  return {
    written,
    events,
    at(timestamp) {
      now = typeof timestamp === 'string' ? timestamp : null;
    },
    recordWrite(path) {
      const real = isAbsolute(path) ? normalized(path) : null;
      if (!underScratch(real, scratch)) return;
      written.push(real);
      events.push({ ts: now, kind: 'write', path: real });
    },
    underScratch(path) {
      return isAbsolute(path) && underScratch(normalized(path), scratch);
    },
    inScratch(path) {
      const real = isAbsolute(path) ? normalized(path) : null;
      return real !== null && scratch.some((root) => within(real, root));
    },
    allowed(path) {
      if (classifyPath(path, roots, { sandbox }).inside) return true;
      if (!isAbsolute(path)) return false;
      const real = normalized(path);
      if (!underScratch(real, scratch)) return false;
      if (written.some((w) => within(real, w))) {
        events.push({ ts: now, kind: 'read', path: real });
        return true;
      }
      // An unexpanded shell variable (`/tmp/${d}_add.txt` in a `for d` loop)
      // may stand for any one path segment, but only one this session wrote.
      if (!SHELL_VAR.test(real)) return false;
      const pattern = new RegExp(`^${real.split(SHELL_VAR_G).map(escapeRegex).join('[^/]*')}$`);
      const matches = [...new Set(written.filter((w) => pattern.test(w)))];
      for (const m of matches) events.push({ ts: now, kind: 'read', path: m });
      return matches.length > 0;
    },
  };
}

/**
 * Reads of one run's scratch file that another run could have served: the
 * other run wrote a path covering it after this run's last covering write and
 * before this run's read. Paths "cover" each other when one contains the other.
 *
 * @param {Array<{name: string, events: Array<{ts: string|null, kind: 'write'|'read', path: string}>}>} runs
 * @returns {Map<string, Array<{path: string, read_at: string, other: string, other_write_at: string}>>}
 */
export function interleavedScratchReads(runs) {
  const covers = (a, b) => within(a, b) || within(b, a);
  const out = new Map();
  for (const run of runs) {
    for (const read of run.events.filter((e) => e.kind === 'read' && e.ts)) {
      const own = run.events
        .filter((e) => e.kind === 'write' && e.ts && e.ts <= read.ts && covers(read.path, e.path))
        .map((e) => e.ts)
        .sort()
        .at(-1);
      if (!own) continue;
      for (const other of runs) {
        if (other === run) continue;
        const hit = other.events.find((e) => e.kind === 'write' && e.ts && e.ts > own && e.ts <= read.ts && covers(read.path, e.path));
        if (!hit) continue;
        if (!out.has(run.name)) out.set(run.name, []);
        out.get(run.name).push({ path: read.path, read_at: read.ts, other: other.name, other_write_at: hit.ts });
      }
    }
  }
  return out;
}

function findViolation(block, scope, home) {
  const input = block.input ?? {};
  if (block.name === 'WebFetch' || block.name === 'WebSearch') {
    return { rule: `network:${block.name}`, text: String(input.url ?? input.query ?? block.name) };
  }
  const command = typeof input.command === 'string' ? input.command : null;
  const network = command === null ? undefined : NETWORK_PATTERNS.find((p) => p.regex.test(command));
  if (network) return { rule: network.rule, text: command };

  if (block.name === 'Write' && typeof input.file_path === 'string') scope.recordWrite(input.file_path);
  for (const text of [input.content, input.new_string]) {
    for (const target of codeWriteTargets(text)) scope.recordWrite(target);
  }
  const field = PATH_FIELDS.find((f) => typeof input[f] === 'string' && !scope.allowed(input[f]));
  if (field) return { rule: 'path-outside-roots', text: input[field] };

  if (command !== null) {
    const writes = bashWriteTargets(command, home);
    for (const target of writes) scope.recordWrite(target);
    const destDirs = copyDestinationDirs(command);
    const inertCds = inertCdTargets(command);
    const removed = removedOperands(command);
    for (const match of withoutSubstitutions(withoutDataHeredocs(command)).matchAll(ABSOLUTE_TOKEN)) {
      const candidate = bashPathCandidate(match[1], home);
      if (candidate === null || candidate.startsWith('/dev/') || destDirs.has(match[1]) || removed.has(match[1])) continue;
      if (inertCds.has(match[1]) && scope.inScratch(candidate)) {
        const unseen = inertCds.get(match[1]).find((rel) => !scope.allowed(join(candidate, rel)));
        if (unseen === undefined) continue;
      }
      if (!scope.underScratch(candidate) && !writes.includes(candidate) && onlyTopLevelExists(candidate)) continue;
      if (!scope.allowed(candidate)) return { rule: 'path-outside-roots', text: command };
    }
  }
  return null;
}

/**
 * Rows from the main transcript and its subagents are merged by timestamp, so
 * a subagent's scratch write counts before the parent's later read of it.
 */
export function auditTranscript(rows, { roots = [], sandbox, home, scratchRoots = DEFAULT_SCRATCH_ROOTS } = {}) {
  const scope = makeScope({ roots, sandbox, scratchRoots });
  const ordered = (rows ?? [])
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (a.row?.timestamp ?? '').localeCompare(b.row?.timestamp ?? '') || a.index - b.index)
    .map(({ row }) => row);
  const entries = [];
  for (const row of ordered) {
    const content = row?.type === 'assistant' ? row.message?.content : null;
    if (!Array.isArray(content)) continue;
    scope.at(row.timestamp);
    for (const block of content) {
      if (block?.type !== 'tool_use') continue;
      const found = findViolation(block, scope, home);
      if (found) entries.push({ tool: block.name, rule: found.rule, excerpt: redactExcerpt(found.text, { home }) });
    }
  }
  return { reasons: entries.length ? ['contamination'] : [], entries, scratchEvents: scope.events };
}

/**
 * A session's own spill directory (`<projects>/<key>/<sessionId>/`, where
 * Claude Code writes oversized tool output) sits next to its main transcript.
 * Reading it back is the session reading its own output, not outside data.
 */
export function sessionDirsFor(transcriptPaths) {
  const main = (transcriptPaths ?? []).find((p) => p.endsWith('.jsonl') && !p.includes(`${sep}subagents${sep}`));
  return main ? [join(dirname(main), basename(main, '.jsonl'))] : [];
}
