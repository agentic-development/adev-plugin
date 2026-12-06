// lib/implement/review-depth.mjs
//
// Resolves the effective review depth for a single /adev:implement task. The
// ladder is applied in this order:
//
//   1. tier-full-absolute — `--tier full` always wins; no floor is consulted.
//   2. baseline           — `--tier quick`, else the spec's
//                           risk level in risk-policies.yaml
//                           (policies[<risk_level>].implement_mode), recorded
//                           as `policy-baseline`. A policy `lite` is a `quick`
//                           baseline. With no policy value the baseline is
//                           `quick`, recorded as `default-quick`.
//   3. lite grant         — provisional pass only. `lite` (source
//                           `lite-grant`) when all four liteGrant()
//                           conditions hold: operator authorization (`--lite`,
//                           `--tier lite`, or a policy `lite` with no
//                           `--tier`), a routing entry liteEligible() accepts
//                           (`auto-agent` or `assisted-agent`; scores are not
//                           read), a spec that is not high-risk with no
//                           provisional floor leg, and no `--parallel`. The
//                           final pass never grants it.
//   4. floor              — escalating only; any holding leg forces `full`:
//                           risk-level (a high-risk spec on a task not routed
//                           auto-agent), routing (human-only), boundary and
//                           sensitive-path (declared paths on both passes,
//                           every touched path on the final pass),
//                           critical-finding (final pass). The lite cap: when
//                           lite is authorized and the spec is not high-risk,
//                           a floor whose every holding leg is boundary or
//                           sensitive-path gives `quick` instead.
//   5. tripwire           — final pass, when the task's provisional depth was
//                           `lite`, in place of 2–3: the floor runs over every
//                           touched path under the lite cap, with the boundary
//                           and sensitive-path legs also seeing gitignored
//                           paths written since the task started, so a
//                           boundary or sensitive-path leg gives `quick` and
//                           any other holding leg `full`. Every touched path
//                           outside the declared set, and every declared one
//                           in the governance territory (a context-index
//                           path, the run's plan file or its routing
//                           sidecar), is then classified by
//                           classifyUndeclaredPath(): a `governance-artifact`
//                           or `special-entry` class is a tripwire leg that
//                           gives `quick` (never `full`), named by that class
//                           when the path is undeclared and
//                           `declared-governance` when it is declared; an
//                           undeclared `advisory` class leaves the task
//                           `lite` and is counted, and listed when its
//                           characters allow, in `undeclared_count` and
//                           `undeclared_paths`, while a declared record is
//                           never counted or listed. Escalations are recorded
//                           `lite-tripwire`.
//
// Routing scores and the shape of the task's file set never decide a depth,
// and a task with no floor leg and no lite grant resolves at its baseline.
//
// resolveImplementReviewDepth() returns
//   { depth, source, floor_applied, floor_legs, warnings,
//     lite_denied, lite_source, escalated_from, floor_cap,
//     [undeclared_count, undeclared_paths] }
// where `lite_denied` is, on the provisional pass, the first failing grant
// condition (`not-authorized`, `no-routing-entry`, `high-risk`,
// `floor:<leg>`, `parallel`) or null when granted, and is always null on the
// final pass; `lite_source` is `flag`, `policy` or null on both passes;
// `escalated_from` is `lite` on a tripwire escalation and null otherwise; and
// `floor_cap` is `quick` when the lite cap lowered the floor's result and
// null otherwise. Those four are verb output only and are not part of the
// review_depth_resolved event. `undeclared_count` and `undeclared_paths` are
// present only on a tripwire that resolves `lite` with at least one advisory
// path, and are recorded on the event.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdtempSync, rmSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isValidTier, InvalidTierError } from '../governance/rigor-mode.mjs';
import { codedError } from '../errors.mjs';
import { effectiveSensitivePaths } from '../test-strategies/sensitive-paths.mjs';
import { matchGlob } from '../test-strategies/manifest.mjs';
import { slugFromSpec } from '../lifecycle-state.mjs';
import { CAPABILITY_STATUSES, capabilityStatusRank } from '../capability-map.mjs';
import { SPEC_STATUSES } from '../spec-status.mjs';
import { canonicalForMirror, generateMirrorBytes, readCanonicalForMirror } from '../sync/provider-skills.mjs';

const LITE_ELIGIBLE_AGENTS = new Set(['auto-agent', 'assisted-agent']);

/**
 * Route's `lite`-eligibility signal, and its single code definition: the
 * entry is routed `auto-agent` or `assisted-agent`. Routing scores are not
 * read, so nothing is validated and `warnings` is always empty.
 *
 * @param {object|null|undefined} entry - a `.routing.json` entry
 * @returns {{ eligible: boolean, warnings: object[] }}
 */
export function liteEligible(entry) {
  return { eligible: LITE_ELIGIBLE_AGENTS.has(entry?.selected_agent), warnings: [] };
}

// Route scores each dimension 1–5 and the sidecar stores d/5, so 0.6 is
// route's "no dimension below 3".
export const QUICK_TIER_SCORE_THRESHOLD = 0.6;
const SCORE_DIMENSIONS = ['spec_completeness', 'pattern_coverage', 'blast_radius', 'novelty'];

/**
 * Validates the four routing-score dimensions are finite numbers in [0, 1].
 * No coercion: an out-of-range or non-numeric value is reported, never
 * clamped or defaulted.
 *
 * @param {object} scores
 * @returns {{ allValid: boolean, warnings: object[] }}
 */
function validateScores(scores) {
  const warnings = [];
  let allValid = true;
  for (const dim of SCORE_DIMENSIONS) {
    const v = scores?.[dim];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) {
      warnings.push({ code: 'ROUTING_SCORE_OUT_OF_RANGE', dimension: dim, value: v });
      allValid = false;
    }
  }
  return { allValid, warnings };
}

/**
 * Route's rigor-tier signal, and its single code definition: the
 * recommendation of `--tier quick` to /adev:review-specs and /adev:validate.
 * The entry is routed `auto-agent` and every routing score is a valid
 * sidecar-scale value at or above QUICK_TIER_SCORE_THRESHOLD. Invalid scores
 * are reported as `ROUTING_SCORE_OUT_OF_RANGE` warnings whatever the routed
 * agent. It is not the implement `lite` grant's routing condition, which is
 * liteEligible().
 *
 * @param {object|null|undefined} entry - a `.routing.json` entry
 * @returns {{ eligible: boolean, warnings: object[] }}
 */
export function quickTierSignal(entry) {
  const { allValid, warnings } = validateScores(entry?.scores);
  const eligible =
    entry?.selected_agent === 'auto-agent' &&
    allValid &&
    SCORE_DIMENSIONS.every((dim) => entry.scores[dim] >= QUICK_TIER_SCORE_THRESHOLD);
  return { eligible, warnings };
}

/**
 * The lite grant's four conditions, checked in order; `lite_denied` names the
 * first that fails, or is null when all hold:
 *   (a) `authorized`, else `not-authorized`;
 *   (b) no `liteUnavailable` reason, else that reason, without reading the
 *       entry (the caller knows it cannot be used for a grant, e.g.
 *       `no-routing-entry` when no routing sidecar is committed at
 *       run_base); then a routing entry liteEligible() accepts, else
 *       `no-routing-entry`, except that a `human-only` entry goes on to (c);
 *   (c) a spec that is not high-risk, else `high-risk`, and no provisional
 *       floor leg, else `floor:<first leg>`; a `human-only` entry is
 *       `floor:routing` even when the caller passed no `routing` leg;
 *   (d) not `parallel`, else `parallel`.
 *
 * @param {object} input
 * @param {boolean} input.authorized
 * @param {object} [input.routingEntry]
 * @param {string} [input.riskLevel]
 * @param {string[]} [input.provisionalLegs] - floor legs holding on the declared paths
 * @param {boolean} [input.parallel]
 * @param {string|null} [input.liteUnavailable] - a `lite_denied` reason the caller already knows holds
 * @returns {{ granted: boolean, lite_denied: string|null, warnings: object[] }}
 */
export function liteGrant({ authorized, routingEntry, riskLevel, provisionalLegs, parallel, liteUnavailable = null }) {
  const deny = (lite_denied) => ({ granted: false, lite_denied, warnings: [] });
  if (authorized !== true) return deny('not-authorized');
  if (typeof liteUnavailable === 'string' && liteUnavailable !== '') return deny(liteUnavailable);

  const humanOnly = routingEntry?.selected_agent === 'human-only';
  if (!humanOnly && !liteEligible(routingEntry).eligible) return deny('no-routing-entry');
  if (riskLevel === 'high') return deny('high-risk');
  const legs = provisionalLegs ?? [];
  if (legs.length > 0) return deny(`floor:${legs[0]}`);
  if (humanOnly) return deny('floor:routing');
  if (parallel === true) return deny('parallel');
  return { granted: true, lite_denied: null, warnings: [] };
}

/**
 * Records the worktree as it stands right now as a git tree object: the
 * current index (so staged state counts) plus every file `git add -A` would
 * pick up, i.e. tracked modifications and untracked files not excluded by
 * .gitignore. Built in a throwaway index, so the real index, the working
 * tree and HEAD are never touched; the only side effect is loose objects in
 * the object store, which `git gc` reclaims.
 *
 * Captured once at task dispatch and passed as the final pass's `baseSha`,
 * it lets computeTouchedFiles() see only what the task itself changed.
 * Files that were already untracked or dirty when the task started (session
 * logs, other specs' lifecycle logs, editor droppings) are part of the base
 * and drop out of the diff.
 *
 * @param {string} projectRoot
 * @returns {string} tree object id
 */
export function snapshotWorkingTree(projectRoot) {
  const git = (args, env) =>
    execFileSync('git', args, {
      cwd: projectRoot,
      encoding: 'utf8',
      env: env ? { ...process.env, ...env } : process.env,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();

  const realIndex = resolve(projectRoot, git(['rev-parse', '--git-path', 'index']));
  const dir = mkdtempSync(join(tmpdir(), 'adev-task-snapshot-'));
  const index = join(dir, 'index');
  try {
    // Seeding from the real index keeps its stat cache, so `add -A` re-hashes
    // only files that changed instead of every tracked file in the repo. The
    // copy must keep the real index's mtime: git treats an entry whose file
    // mtime is not older than the index file as "racily clean" and re-hashes
    // it, and a fresh copy's newer mtime would turn that check off, so a
    // same-size edit made within the same timestamp tick would look unchanged.
    if (existsSync(realIndex)) {
      copyFileSync(realIndex, index);
      const { atime, mtime } = statSync(realIndex);
      utimesSync(index, atime, mtime);
    } else {
      git(['read-tree', '--empty'], { GIT_INDEX_FILE: index });
    }
    git(['add', '-A'], { GIT_INDEX_FILE: index });
    return git(['write-tree'], { GIT_INDEX_FILE: index });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The files a task touched: `git diff-tree -r --no-renames --raw -z` from
 * `baseSha`'s tree to a fresh snapshotWorkingTree(). Every path the worktree
 * gained, changed or lost since the base is reported with its own status
 * (`A`/`M`/`D`/`T`), untracked files included, and with git's own modes:
 * `mode` is the destination mode (`000000` for a `D` record) and `src_mode`
 * the source mode (`000000` for an `A` record), so a symlink (`120000`) is
 * visible whether it was added, changed or deleted. `dst_sha` is the
 * destination object id (all zeros for a `D` record): the content the diff
 * compares, as snapshotted.
 *
 * `baseSha` may be a commit or a tree from snapshotWorkingTree(). With a
 * commit, the result equals the previous union of `git diff <commit>` and
 * `git ls-files --others --exclude-standard` (every untracked file as `A`),
 * because the snapshot holds tracked edits and untracked files alike. With a
 * dispatch-time snapshot, whatever predated the task is excluded.
 *
 * `--no-renames` is deliberate: a rename must surface as a paired D (old
 * path) + A (new path) rather than collapsing into a single R entry, so the
 * old path is still seen by the touched-path floor legs (moving a file out of
 * a sensitive directory is a change to that directory).
 *
 * Paths are git's NUL-delimited repo-relative output, never joined or
 * resolved. This is the only place the touched-file computation lives; it
 * never accepts a caller-supplied file list.
 *
 * @param {string} projectRoot
 * @param {string} baseSha commit or tree-ish
 * @returns {{ path: string, status: string, mode: string, src_mode: string, dst_sha: string }[]}
 */
export function computeTouchedFiles(projectRoot, baseSha) {
  if (!baseSha) {
    throw codedError('MISSING_DIFF_RANGE', 'computeTouchedFiles requires a baseSha to diff against');
  }

  const current = snapshotWorkingTree(projectRoot);
  // `--raw -z` emits `:<src_mode> <dst_mode> <src_sha> <dst_sha> <status>\0<path>\0`
  // per record; `--no-renames` guarantees exactly one path per record.
  const fields = execFileSync(
    'git',
    ['diff-tree', '-r', '--no-renames', '--raw', '-z', `${baseSha}^{tree}`, current],
    { cwd: projectRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] },
  ).split('\0');

  const records = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [src_mode, mode, , dst_sha, status] = fields[i].slice(1).split(' ');
    records.push({ path: fields[i + 1], status, mode, src_mode, dst_sha });
  }
  return records;
}

const TEST_BASENAME_RE = /^.+\.(test|spec)\.(js|mjs|cjs|ts|tsx|jsx|py|go|rb|rs)$/;

/**
 * Whether a touched path the task did not declare is an ordinary exempt path
 * for the `lite` tripwire. Pass the record's `mode`, or its `src_mode` for a
 * `D` record, so a deleted symlink is caught.
 *
 * Never exempt: isNeverExempt()'s special entries and malformed paths, since
 * `tests/../lib/x.mjs` names a file outside `tests/`.
 *
 * Otherwise exempt, matched case-sensitively: a path under the repo-root
 * `tests/` or `docs/`, a `README.md` basename, or a `*.test.<ext>` /
 * `*.spec.<ext>` basename for a source extension. A `.context-index` segment
 * or a `*.spec.md` basename outside `tests/` never reaches this check in the
 * tripwire, because classifyUndeclaredPath() classifies it first.
 *
 * @param {string} path - repo-relative, `/`-separated
 * @param {string} mode - git mode
 * @returns {boolean}
 */
export function isTripwireExempt(path, mode) {
  if (isNeverExempt(path, mode)) return false;
  if (path.startsWith('tests/') || path.startsWith('docs/')) return true;
  const segments = path.split('/');
  const basename = segments[segments.length - 1];
  return basename === 'README.md' || TEST_BASENAME_RE.test(basename);
}

/**
 * Whether `path` (git `mode`) has a shape no tripwire exemption may cover,
 * isTripwireExempt()'s or isRegeneratedProviderMirror()'s: a special entry
 * (a symlink, `120000`, or a gitlink, `160000`) or a malformed path (a
 * leading `/`, an empty, `.` or `..` segment, a C0, C1 or DEL character, or
 * more than 512 bytes of UTF-8). Context-index paths and `*.spec.md` files
 * are not shapes: classifyUndeclaredPath() decides them by content first.
 */
export function isNeverExempt(path, mode) {
  return SPECIAL_ENTRY_MODES.has(mode) || isMalformedPath(path);
}

const REGULAR_FILE_MODES = new Set(['100644', '100755']);
// Blob ids are recomputed in-process as SHA-1, so a SHA-256 repository's ids
// never match and its mirrors are never exempt.
const SHA1_RE = /^[0-9a-f]{40}$/;

function gitBlobSha1(bytes) {
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

// `path`'s mode and blob id in `baseSha`'s tree, or null when absent or not a blob.
function blobAtBase(projectRoot, baseSha, path) {
  const out = execFileSync(
    'git',
    ['--literal-pathspecs', 'ls-tree', '-z', `${baseSha}^{tree}`, '--', path],
    { cwd: projectRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  for (const entry of out.split('\0')) {
    const tab = entry.indexOf('\t');
    if (tab === -1 || entry.slice(tab + 1) !== path) continue;
    const [mode, type, dst_sha] = entry.slice(0, tab).split(' ');
    return type === 'blob' ? { mode, dst_sha } : null;
  }
  return null;
}

/**
 * Whether an undeclared touched record is a provider mirror the sync script
 * regenerated from a canonical skill file in the task's own scope, so it may
 * stay inside a `lite` task unlisted, as classifyUndeclaredPath()'s rule 5.
 * This exemption is the classifier's only; the sensitive-path and boundary legs see
 * the mirror path like any other.
 *
 * Exempt only when all hold:
 *   - the record is `A`, `M` or `D` (a type change is never a regeneration);
 *     none of isTripwireExempt()'s never-exempt shapes applies; and its mode
 *     (`src_mode` for a `D` record) is a regular file, never a symlink
 *     (`120000`) or gitlink;
 *   - canonicalForMirror() maps the path to `skills/<rest>`, so `<p>` is a
 *     provider the sync handles and the sync writes that path at all (never
 *     `agents/`, a nested SKILL.md or an `adev-*` skill);
 *   - `skills/<rest>` is declared or touched;
 *   - for a `D` record: `skills/<rest>` was deleted too (the sync never deletes
 *     a mirror, and a mirror cannot be regenerated from a missing file);
 *   - otherwise the mode matches: the sync gives every mirror it writes its
 *     canonical file's executable bit, so the record's `mode` must equal the
 *     canonical file's mode as the diff sees it (its touched record's `mode`,
 *     or its entry in `baseSha` when untouched), for `A` and `M` alike;
 *   - and the content matches: the canonical file is read from the working
 *     tree, and its blob id must equal the one the diff saw (its touched
 *     record's `dst_sha`, or its entry in `baseSha` when untouched), so the
 *     generator runs on the state the diff compares; the blob id of
 *     `generate(path, canonicalBytes)` must equal the mirror's `dst_sha`.
 *
 * Fails closed: a throwing generator, a missing, unreadable, symlinked or
 * since-changed canonical file, a git error, or a non-SHA-1 object id means
 * not exempt.
 *
 * @param {{ path: string, status: string, mode: string, src_mode: string, dst_sha: string }} record
 * @param {{ declared: Set<string>, touched: Map<string, { status: string, mode: string, dst_sha: string }>,
 *   projectRoot: string, baseSha: string,
 *   generate?: (mirrorPath: string, canonicalBytes: Buffer) => Buffer }} ctx
 * @returns {boolean}
 */
export function isRegeneratedProviderMirror(record, { declared, touched, projectRoot, baseSha, generate = generateMirrorBytes }) {
  const { path, status } = record;
  if (status !== 'A' && status !== 'M' && status !== 'D') return false;
  const mode = status === 'D' ? record.src_mode : record.mode;
  if (isNeverExempt(path, mode) || !REGULAR_FILE_MODES.has(mode)) return false;
  const source = canonicalForMirror(path);
  if (!source) return false;
  const touchedCanonical = touched.get(source.canonicalPath);
  if (!declared.has(source.canonicalPath) && !touchedCanonical) return false;
  if (status === 'D') return touchedCanonical?.status === 'D';
  if (!SHA1_RE.test(record.dst_sha ?? '')) return false;
  if (touchedCanonical && touchedCanonical.status !== 'A' && touchedCanonical.status !== 'M') return false;
  try {
    const canonical = touchedCanonical ?? blobAtBase(projectRoot, baseSha, source.canonicalPath);
    if (!canonical || !REGULAR_FILE_MODES.has(canonical.mode) || !SHA1_RE.test(canonical.dst_sha ?? '')) return false;
    if (record.mode !== canonical.mode) return false;
    const { bytes } = readCanonicalForMirror(projectRoot, path);
    if (gitBlobSha1(bytes) !== canonical.dst_sha) return false;
    const expected = generate(path, bytes);
    return Buffer.isBuffer(expected) && gitBlobSha1(expected) === record.dst_sha;
  } catch {
    return false;
  }
}

const COMMIT_ID_RE = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;
const SPECIAL_ENTRY_MODES = new Set(['120000', '160000']);
const MAX_PATH_BYTES = 512;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f]/;
// Characters that could break or forge `/adev:validate`'s advisory row, which
// renders listed paths verbatim, joined with `, `.
const UNLISTABLE_RE = /[|`<>[\]]|, /;

/**
 * Whether `path` has a shape no classification may trust: a leading `/`, an
 * empty, `.` or `..` segment, a C0, C1 or DEL character, or more than 512
 * bytes of UTF-8.
 *
 * @param {string} path
 * @returns {boolean}
 */
export function isMalformedPath(path) {
  if (typeof path !== 'string' || path === '') return true;
  if (path.startsWith('/')) return true;
  if (Buffer.byteLength(path, 'utf8') > MAX_PATH_BYTES) return true;
  if (CONTROL_CHARS_RE.test(path)) return true;
  return path.split('/').some((s) => s === '' || s === '.' || s === '..');
}

/**
 * Whether a git tree-entry mode is a symlink (`120000`) or a gitlink (`160000`).
 *
 * @param {string} mode
 * @returns {boolean}
 */
export function isSpecialEntryMode(mode) {
  return SPECIAL_ENTRY_MODES.has(mode);
}

/**
 * Whether `path` holds a character that could break or forge
 * `/adev:validate`'s advisory row: `|`, a backtick, `<`, `>`, `[`, `]` or
 * `, `.
 *
 * @param {string} path
 * @returns {boolean}
 */
export function isUnlistablePath(path) {
  return UNLISTABLE_RE.test(path);
}

// A caller may hand an absolute spec or plan path; the touched records are
// repo-relative, so comparisons need the same form.
function repoRelative(p, projectRoot) {
  if (typeof p !== 'string' || p === '') return null;
  if (!isAbsolute(p)) return p.split(sep).join('/').replace(/^\.\//, '');
  if (!projectRoot) return null;
  const rel = relative(projectRoot, p);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null;
  return rel.split(sep).join('/');
}

function routingSidecarFor(planPath) {
  if (planPath.endsWith('.plan.md')) return `${planPath.slice(0, -'.plan.md'.length)}.routing.json`;
  const dot = planPath.lastIndexOf('.');
  const slash = planPath.lastIndexOf('/');
  return `${dot > slash ? planPath.slice(0, dot) : planPath}.routing.json`;
}

/**
 * Whether a declared touched path is in the governance territory, where the
 * `lite` tripwire still classifies it: a path with a `/`-separated segment
 * lowercasing to `.context-index` that does not start with the repo-root
 * `tests/`, or the run's plan file or its `.routing.json` sidecar. It decides
 * only which declared records reach classifyUndeclaredPath(); it does not
 * classify. The EV-5 replay imports it so the live tripwire and the replay
 * apply one rule.
 *
 * @param {string} path - repo-relative, `/`-separated
 * @param {string|null} planRel - the run's plan path, repo-relative, or null
 * @returns {boolean}
 */
export function isDeclaredGovernancePath(path, planRel) {
  if (typeof path !== 'string' || path === '') return false;
  if (typeof planRel === 'string' && planRel !== '' && (path === planRel || path === routingSidecarFor(planRel))) {
    return true;
  }
  if (path.startsWith('tests/')) return false;
  return path.split('/').some((s) => s.toLowerCase() === '.context-index');
}

function defaultGitRunner(projectRoot, args) {
  return execFileSync('git', args, {
    cwd: projectRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const FRONTMATTER_ALLOWED_KEYS = ['status', 'source-manifest', 'updated', 'drift_detected'];
const FRONTMATTER_KEY_LINE_RE = /^(status|source-manifest|updated|drift_detected):(?:[ \t]|$)/;

/**
 * Splits a document into its frontmatter and body, then masks the four
 * allowed top-level key blocks out of the frontmatter. A key block is an
 * unquoted `<key>:` at column 0 plus the indented lines after it. Everything
 * else, including column-0 lines that open no allowed block, stays in
 * `remainder`, so any change to it is visible as a remainder difference.
 *
 * Returns null, which callers treat as "not bookkeeping-only", when the text
 * has no `---` frontmatter closed by a `---` line, when the frontmatter holds
 * a `\r`, or when an allowed key opens two blocks.
 *
 * @param {string} text
 * @returns {{ remainder: string, blocks: Map<string, string>, body: string }|null}
 */
function maskFrontmatter(text) {
  if (!text.startsWith('---\n')) return null;
  const close = text.indexOf('\n---\n', 3);
  const closeAtEnd = text.endsWith('\n---') ? text.length - 4 : -1;
  const end = close !== -1 ? close : closeAtEnd;
  if (end === -1) return null;
  const front = text.slice(4, end);
  if (front.includes('\r')) return null;
  const body = text.slice(end + 5);

  const blocks = new Map();
  const remainder = [];
  let current = null;
  for (const line of front.split('\n')) {
    const key = FRONTMATTER_KEY_LINE_RE.exec(line)?.[1];
    if (key) {
      if (blocks.has(key)) return null;
      current = [line];
      blocks.set(key, current);
      continue;
    }
    if (current && /^[ \t]/.test(line)) {
      current.push(line);
      continue;
    }
    current = null;
    remainder.push(line);
  }
  const joined = new Map([...blocks].map(([k, lines]) => [k, lines.join('\n')]));
  return { remainder: remainder.join('\n'), blocks: joined, body };
}

// The scalar value of a single-line `<key>: <value>` block, or null when the
// block is absent, spans several lines or quotes its value.
function scalarBlockValue(block, key) {
  if (block === undefined || block.includes('\n')) return null;
  const value = block.slice(key.length + 1).trim();
  return value === '' || /^["']/.test(value) ? null : value;
}

// A forward charter Status move: from any rank in —..implementing to
// implementing or implemented, by rank in CAPABILITY_STATUSES. `—` (rank 0) is
// what a row carries before its spec exists; an empty cell is not a rank.
const CHARTER_STATUS_FROM = new Set(CAPABILITY_STATUSES.slice(
  capabilityStatusRank('—'), capabilityStatusRank('implementing') + 1,
));
const CHARTER_STATUS_TO = new Set(CAPABILITY_STATUSES.slice(
  capabilityStatusRank('implementing'), capabilityStatusRank('implementing') + 2,
));
const [, , SPEC_REVIEW_PASSED, , SPEC_IMPLEMENTED] = SPEC_STATUSES;

function tableCells(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return null;
  const inner = trimmed.endsWith('|') ? trimmed.slice(1, -1) : trimmed.slice(1);
  return inner.split('|');
}

/**
 * Whether two charter bodies differ only in forward `Status` cells of
 * markdown tables whose header row has a trimmed, case-insensitive `Status`
 * cell. Lines pair by position, so the line counts must match.
 *
 * @param {string} oldBody
 * @param {string} newBody
 * @returns {boolean}
 */
function charterStatusOnlyChange(oldBody, newBody) {
  const oldLines = oldBody.split('\n');
  const newLines = newBody.split('\n');
  if (oldLines.length !== newLines.length) return false;
  for (let i = 0; i < oldLines.length; i++) {
    if (oldLines[i] === newLines[i]) continue;
    let start = i;
    while (start > 0 && oldLines[start - 1].trim().startsWith('|')) start--;
    if (i < start + 2) return false;
    const header = tableCells(oldLines[start]);
    const statusIdx = header ? header.findIndex((c) => c.trim().toLowerCase() === 'status') : -1;
    if (statusIdx === -1) return false;
    const before = tableCells(oldLines[i]);
    const after = tableCells(newLines[i]);
    if (!before || !after || before.length !== header.length || after.length !== header.length) return false;
    for (let c = 0; c < header.length; c++) {
      if (c !== statusIdx && before[c] !== after[c]) return false;
    }
    const from = before[statusIdx].trim();
    const to = after[statusIdx].trim();
    if (!CHARTER_STATUS_FROM.has(from) || !CHARTER_STATUS_TO.has(to) || from === to) return false;
  }
  return true;
}

/**
 * Whether a status-`M` record's change from its base blob to its `dst_sha`
 * blob is bookkeeping-only for `kind`: `implemented-spec`, `charter` (the
 * implemented spec's) or `other-spec`. Both versions are read from git
 * objects, never the working tree, and every failure (an invalid sha, a
 * failed read, missing or unterminated frontmatter, a charter table with no
 * `Status` header) answers false.
 *
 * @returns {boolean}
 */
function isBookkeepingOnlyEdit(record, kind, { projectRoot, baseSha, gitRunner }) {
  if (!COMMIT_ID_RE.test(baseSha ?? '') || !COMMIT_ID_RE.test(record.dst_sha ?? '')) return false;
  let oldText;
  let newText;
  try {
    oldText = gitRunner(projectRoot, ['show', '--end-of-options', `${baseSha}:${record.path}`]);
    newText = gitRunner(projectRoot, ['cat-file', 'blob', record.dst_sha]);
  } catch {
    return false;
  }
  if (typeof oldText !== 'string' || typeof newText !== 'string') return false;
  const before = maskFrontmatter(oldText);
  const after = maskFrontmatter(newText);
  if (!before || !after || before.remainder !== after.remainder) return false;

  for (const key of FRONTMATTER_ALLOWED_KEYS) {
    const was = before.blocks.get(key);
    const now = after.blocks.get(key);
    if (was === now) continue;
    if (key === 'status') {
      if (kind !== 'implemented-spec') return false;
      if (scalarBlockValue(was, key) !== SPEC_REVIEW_PASSED || scalarBlockValue(now, key) !== SPEC_IMPLEMENTED) return false;
    } else if (key === 'source-manifest' || key === 'updated') {
      if (kind !== 'implemented-spec') return false;
    } else if (kind === 'charter' || scalarBlockValue(now, key) !== 'true') {
      return false;
    }
  }

  if (before.body === after.body) return true;
  return kind === 'charter' && charterStatusOnlyChange(before.body, after.body);
}

const LOG_NAME_RE = /^[a-z0-9][a-z0-9._-]*\.jsonl$/;
const SLUG_RE = /^[a-z0-9][a-z0-9._-]*$/;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const MAX_APPENDED_LINES = 20;
const MAX_APPENDED_BYTES = 65536;
const MAX_VALUE_BYTES = 512;
const MAX_DIAGNOSTIC_WARNINGS = 20;

// The two events a lite task may append to any spec's log. Both only add
// scrutiny: neither moves `status` or `currentStep`, so neither satisfies a
// gate. Every other event type stays governance-artifact.
const SCRUTINY_ONLY_EVENTS = {
  spec_amended: {
    keys: ['event', 'amendment_slug', 'amendment_path', 'target_revision', 'ts'],
    check: (o) => Number.isInteger(o.target_revision) && o.target_revision >= 1
      && typeof o.amendment_slug === 'string' && SLUG_RE.test(o.amendment_slug)
      && typeof o.amendment_path === 'string' && !isMalformedPath(o.amendment_path)
      && o.amendment_path.endsWith('.spec.md')
      && o.amendment_path.slice(o.amendment_path.lastIndexOf('/') + 1, -'.spec.md'.length) === o.amendment_slug
      && typeof o.ts === 'string' && ISO_TS_RE.test(o.ts),
  },
  code_drift_detected: {
    keys: ['event', 'drift_source', 'drift_at', 'ts'],
    check: (o) => typeof o.drift_source === 'string' && !isMalformedPath(o.drift_source)
      && typeof o.drift_at === 'string' && ISO_TS_RE.test(o.drift_at)
      && typeof o.ts === 'string' && ISO_TS_RE.test(o.ts),
  },
};

function isSafeLogString(v) {
  return typeof v === 'string' && !CONTROL_CHARS_RE.test(v) && Buffer.byteLength(v, 'utf8') <= MAX_VALUE_BYTES;
}

function isScrutinyOnlyEvent(obj) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return false;
  // Object.hasOwn coerces its key, so a non-string `event` such as
  // ["spec_amended"] would otherwise match a string key.
  if (typeof obj.event !== 'string') return false;
  const shape = Object.hasOwn(SCRUTINY_ONLY_EVENTS, obj.event) ? SCRUTINY_ONLY_EVENTS[obj.event] : null;
  if (!shape) return false;
  const keys = Object.keys(obj);
  for (const key of keys) {
    if (key === 'diagnostic_warnings') continue;
    if (!shape.keys.includes(key)) return false;
  }
  if (!shape.keys.every((key) => Object.hasOwn(obj, key))) return false;
  if (Object.hasOwn(obj, 'diagnostic_warnings')) {
    const dw = obj.diagnostic_warnings;
    if (!Array.isArray(dw) || dw.length > MAX_DIAGNOSTIC_WARNINGS || !dw.every(isSafeLogString)) return false;
  }
  for (const key of shape.keys) {
    if (typeof obj[key] === 'string' && !isSafeLogString(obj[key])) return false;
  }
  return shape.check(obj);
}

/**
 * Whether an `A` or `M` record on `<context-index>/lifecycle-state/<name>.jsonl`
 * only appends scrutiny-only events (`spec_amended`, `code_drift_detected`):
 * the base blob (empty for `A`) is a `\n`-terminated byte prefix of the new
 * blob, and the appended bytes are 1..20 `\n`-terminated lines, at most
 * 64 KiB, each a JSON object passing the payload check. Both blobs are read
 * from git objects; every failure answers false.
 *
 * @param {{ status: string, dst_sha: string, path: string }} record
 * @param {string[]} rest - the path's segments after the context-index segment
 * @returns {boolean}
 */
function isScrutinyOnlyLogAppend(record, rest, { projectRoot, baseSha, gitRunner }) {
  if (rest.length !== 2 || rest[0] !== 'lifecycle-state' || !LOG_NAME_RE.test(rest[1])) return false;
  if (record.status !== 'A' && record.status !== 'M') return false;
  if (!COMMIT_ID_RE.test(baseSha ?? '') || !COMMIT_ID_RE.test(record.dst_sha ?? '')) return false;
  let oldBytes;
  let newBytes;
  try {
    oldBytes = record.status === 'A'
      ? Buffer.alloc(0)
      : toBuffer(gitRunner(projectRoot, ['show', '--end-of-options', `${baseSha}:${record.path}`]));
    newBytes = toBuffer(gitRunner(projectRoot, ['cat-file', 'blob', record.dst_sha]));
  } catch {
    return false;
  }
  if (!oldBytes || !newBytes) return false;
  if (newBytes.length <= oldBytes.length) return false;
  if (!newBytes.subarray(0, oldBytes.length).equals(oldBytes)) return false;
  if (oldBytes.length > 0 && oldBytes[oldBytes.length - 1] !== 0x0a) return false;
  const appended = newBytes.subarray(oldBytes.length);
  if (appended.length > MAX_APPENDED_BYTES || appended[appended.length - 1] !== 0x0a) return false;
  const lines = appended.toString('utf8').slice(0, -1).split('\n');
  if (lines.length > MAX_APPENDED_LINES) return false;
  for (const line of lines) {
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      return false;
    }
    if (!isScrutinyOnlyEvent(obj)) return false;
  }
  return true;
}

// The default runner decodes as UTF-8, which maps every invalid sequence to
// U+FFFD; two different invalid bytes would then compare equal and hide a
// rewrite inside the base prefix, so a decoded U+FFFD fails closed.
function toBuffer(out) {
  if (Buffer.isBuffer(out)) return out;
  if (typeof out !== 'string' || out.includes('\uFFFD')) return null;
  return Buffer.from(out, 'utf8');
}

const ADVISORY_CONTEXT_PREFIXES = [['research'], ['hygiene', 'blockers'], ['hygiene', 'recoveries']];

/**
 * Classifies one touched record outside a `lite` task's declared set, by the
 * first rule that matches:
 *   1. a symlink or gitlink (`mode`, or `src_mode` for a `D` record) →
 *      `special-entry`;
 *   2. a malformed path → `governance-artifact`, never listable;
 *   3. the run's plan file or its `.routing.json` sidecar, wherever it lives
 *      → `governance-artifact`, so a task cannot widen its own declared set;
 *   4. a path with a segment lowercasing to `.context-index`, outside the
 *      repo-root `tests/`: an `A` or `M` record on that context index's
 *      `lifecycle-state/<name>.jsonl` that only appends valid
 *      `spec_amended` or `code_drift_detected` events (at most 20 lines,
 *      64 KiB) → `exempt`; an `M` edit that is bookkeeping-only for the
 *      implemented spec, its directory's `charter.md` or any other
 *      `*.spec.md` → `exempt`; anything under that context index's
 *      `research/`, `hygiene/blockers/` or `hygiene/recoveries/`, any status →
 *      `advisory`; anything else → `governance-artifact`;
 *   5. isTripwireExempt() or isRegeneratedProviderMirror() → `exempt`;
 *   6. otherwise → `advisory`.
 *
 * `listable` is false for a malformed path and for one containing `|`, a
 * backtick, `<`, `>`, `[`, `]` or `, `.
 *
 * The tripwire also calls it on declared records in the governance territory
 * (isDeclaredGovernancePath()), with the same rules; there the escalating
 * classes map to the leg `declared-governance`, and the other classes add
 * nothing.
 *
 * @param {{ path: string, status: string, mode: string, src_mode: string, dst_sha: string }} record
 * @param {{ projectRoot: string, baseSha: string, specPath: string|null, planPath: string|null,
 *   declared: Set<string>, touched: Map<string, object>,
 *   generate?: (mirrorPath: string, canonicalBytes: Buffer) => Buffer,
 *   gitRunner?: (projectRoot: string, args: string[]) => string }} ctx
 *   `gitRunner` is a test seam: callers outside tests omit it.
 * @returns {{ class: 'exempt'|'advisory'|'governance-artifact'|'special-entry', listable: boolean }}
 */
export function classifyUndeclaredPath(record, ctx) {
  const { path, status } = record;
  const result = (cls, listable = !UNLISTABLE_RE.test(path)) => ({ class: cls, listable });

  const mode = status === 'D' ? record.src_mode : record.mode;
  if (isSpecialEntryMode(mode)) return result('special-entry', !isMalformedPath(path) && !UNLISTABLE_RE.test(path));
  if (isMalformedPath(path)) return result('governance-artifact', false);

  const planPath = repoRelative(ctx.planPath, ctx.projectRoot);
  if (planPath && (path === planPath || path === routingSidecarFor(planPath))) {
    return result('governance-artifact');
  }

  const segments = path.split('/');
  const ctxIdx = segments.findIndex((s) => s.toLowerCase() === '.context-index');
  if (ctxIdx !== -1 && !path.startsWith('tests/')) {
    const specPath = repoRelative(ctx.specPath, ctx.projectRoot);
    const gitRunner = ctx.gitRunner ?? defaultGitRunner;
    const rest = segments.slice(ctxIdx + 1);
    if (isScrutinyOnlyLogAppend(record, rest, { projectRoot: ctx.projectRoot, baseSha: ctx.baseSha, gitRunner })) {
      return result('exempt');
    }
    if (status === 'M') {
      let kind = null;
      if (specPath && path === specPath) kind = 'implemented-spec';
      else if (specPath && path === `${posixDirname(specPath)}/charter.md`) kind = 'charter';
      else if (path.endsWith('.spec.md')) kind = 'other-spec';
      if (kind && isBookkeepingOnlyEdit(record, kind, { projectRoot: ctx.projectRoot, baseSha: ctx.baseSha, gitRunner })) {
        return result('exempt');
      }
    }
    const advisory = ADVISORY_CONTEXT_PREFIXES.some(
      (prefix) => rest.length > prefix.length && prefix.every((seg, i) => rest[i] === seg),
    );
    return result(advisory ? 'advisory' : 'governance-artifact');
  }

  if (isTripwireExempt(path, mode) || isRegeneratedProviderMirror(record, ctx)) return result('exempt');
  return result('advisory');
}

function posixDirname(p) {
  const slash = p.lastIndexOf('/');
  return slash === -1 ? '.' : p.slice(0, slash);
}

// Some filesystems store mtimes at 1–2 s granularity (FAT/exFAT: 2 s; older
// ext3/HFS+: 1 s), so a file written just after `sinceMs` can carry an mtime
// just before it. The cut-off is widened by this much so that error falls on
// the side of escalation, never on a missed write.
const IGNORED_MTIME_SLACK_MS = 2000;

/**
 * Gitignored untracked files whose `lstat` mtime is at or after
 * `sinceMs - IGNORED_MTIME_SLACK_MS`.
 * Such files can never enter the task's commit, so computeTouchedFiles()
 * never sees them; the tripwire's sensitive-path and boundary legs still
 * need them, because a task can write a secret into an ignored file.
 *
 * A `sinceMs` of null keeps every entry: with no recorded start time old
 * files cannot be told from new ones, and the safe error is escalation.
 * `filter` runs before `lstat`, so large ignored trees (`node_modules/`) are
 * listed but not stat'ed file by file. A file that vanishes between the
 * listing and its `lstat` is skipped.
 *
 * @param {string} projectRoot
 * @param {number|null} sinceMs - ms epoch
 * @param {{ filter?: (path: string) => boolean }} [options]
 * @returns {string[]} repo-relative paths, in git's order
 */
export function listIgnoredWrittenSince(projectRoot, sinceMs, { filter } = {}) {
  const listed = execFileSync('git', ['ls-files', '-z', '--others', '--ignored', '--exclude-standard'], {
    cwd: projectRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
    .split('\0')
    .filter((p) => p !== '');

  const kept = [];
  for (const p of listed) {
    if (typeof filter === 'function' && !filter(p)) continue;
    if (sinceMs == null) {
      kept.push(p);
      continue;
    }
    let mtimeMs;
    try {
      ({ mtimeMs } = lstatSync(join(projectRoot, p)));
    } catch {
      continue;
    }
    if (mtimeMs >= sinceMs - IGNORED_MTIME_SLACK_MS) kept.push(p);
  }
  return kept;
}

/**
 * Output Contract K: excludes exactly one record from the touched-path
 * floor legs — a status-`M` (not A, not D) touch to the CURRENT task's
 * own spec's lifecycle log at `.context-index/lifecycle-state/<slug>.jsonl`,
 * which the orchestrator itself appends to during every task. Nothing wider:
 * other specs' logs and other statuses on this spec's own log both remain in
 * scope. A missing/unparseable `spec.specPath` disables the exclusion
 * entirely (nothing to derive a slug from).
 *
 * @param {{ path: string, status: string }[]} records
 * @param {object} spec
 * @returns {{ path: string, status: string }[]}
 */
function excludeOwnLifecycleLogTouch(records, spec) {
  if (!spec?.specPath) return records;

  let ownLogPath;
  try {
    ownLogPath = `.context-index/lifecycle-state/${slugFromSpec(spec.specPath)}.jsonl`;
  } catch {
    return records;
  }

  let excluded = false;
  return records.filter((r) => {
    if (!excluded && r.status === 'M' && r.path === ownLogPath) {
      excluded = true;
      return false;
    }
    return true;
  });
}

// The legs the lite cap lowers to `quick`; any other holding leg gives `full`.
const LITE_CAP_LEGS = new Set(['boundary', 'sensitive-path']);

/**
 * Floor pass. Applied after the baseline, escalating only: any holding leg
 * forces `depth: 'full'`, except under `liteCap` (lite authorized for the run
 * and a spec that is not high-risk, or a lite task's tripwire), where a floor
 * whose every holding leg is in LITE_CAP_LEGS gives at least `quick` instead,
 * and `floor_cap` is `quick` when that lowered the result.
 *
 *   - `risk-level`: the spec is high-risk and the task is not routed
 *     `auto-agent` (a missing routing entry is not `auto-agent`).
 *   - `routing`: the task is routed `human-only`.
 *   - `boundary` / `sensitive-path`: the declared paths on both passes; on the
 *     final pass also every touched path from computeTouchedFiles(), after
 *     the Output-Contract-K exclusion. The touched-path `boundary` check runs
 *     only when the caller injects `boundaryCheck`, so this module never reads
 *     boundaries.yaml itself.
 *   - `critical-finding`: final pass only.
 *
 * The final pass always needs `baseSha` (throws `MISSING_DIFF_RANGE`), since
 * the touched-path legs cannot be evaluated without a diff range.
 *
 * With `includeIgnored` (the lite tripwire only), the touched-path
 * `boundary` and `sensitive-path` legs also see listIgnoredWrittenSince()
 * paths since `inProgressAt`, pre-filtered to those either leg could match.
 * The returned `touchedRecords` are the computeTouchedFiles() records after
 * the Output-Contract-K exclusion; ignored paths are never among them.
 *
 * @param {object} input
 * @returns {{ depth: string, floor_applied: boolean, floor_legs: string[], floor_cap: string|null,
 *   warnings: object[], touchedRecords: { path: string, status: string, mode: string, src_mode: string }[] }}
 */
function resolveFloor({
  depth,
  spec,
  task,
  routingEntry,
  boundaryCrossing,
  boundaryCheck,
  targetPaths,
  sensitivePaths,
  pass,
  baseSha,
  projectRoot,
  includeIgnored = false,
  inProgressAt = null,
  liteCap = false,
}) {
  let touchedRecords = [];
  if (pass === 'final') {
    if (!baseSha) {
      throw codedError('MISSING_DIFF_RANGE', 'the final pass requires a baseSha to compute touched files');
    }
    touchedRecords = excludeOwnLifecycleLogTouch(computeTouchedFiles(projectRoot, baseSha), spec);
  }

  const effective = effectiveSensitivePaths(sensitivePaths ?? []);
  const isSensitive = (p) => effective.some((pattern) => matchGlob(pattern, p));
  const anySensitive = (paths) => paths.some(isSensitive);
  const hasBoundaryCheck = typeof boundaryCheck === 'function';

  let touchedPaths = touchedRecords.map((r) => r.path);
  if (pass === 'final' && includeIgnored) {
    const ignored = listIgnoredWrittenSince(projectRoot, inProgressAt, {
      filter: (p) => isSensitive(p) || (hasBoundaryCheck && boundaryCheck([p]) === true),
    });
    touchedPaths = [...touchedPaths, ...ignored];
  }
  const touchedCrossesBoundary = touchedPaths.length > 0 && hasBoundaryCheck && boundaryCheck(touchedPaths) === true;
  const selectedAgent = routingEntry?.selected_agent;

  const legs = [];
  if (spec?.risk_level === 'high' && selectedAgent !== 'auto-agent') legs.push('risk-level');
  if (selectedAgent === 'human-only') legs.push('routing');
  if (boundaryCrossing || touchedCrossesBoundary) legs.push('boundary');
  if (anySensitive(targetPaths ?? []) || anySensitive(touchedPaths)) legs.push('sensitive-path');
  if (pass === 'final' && task?.had_critical_finding === true) legs.push('critical-finding');

  const floor_applied = legs.length > 0;
  const capped = floor_applied && liteCap && legs.every((leg) => LITE_CAP_LEGS.has(leg));
  let finalDepth = depth;
  if (floor_applied) finalDepth = capped && depth !== 'full' ? 'quick' : 'full';
  const floor_cap = capped && finalDepth === 'quick' ? 'quick' : null;

  // A REVIEW_DEPTH_FLOOR_APPLIED warning is emitted whenever any evaluated
  // floor leg held, whether or not the floor changed the resolved value
  // (floor visibility must be unconditional).
  const warnings = floor_applied
    ? [{ code: 'REVIEW_DEPTH_FLOOR_APPLIED', message: `review depth floored to ${finalDepth} (${legs.join(', ')})`, legs }]
    : [];

  return { depth: finalDepth, floor_applied, floor_legs: legs, floor_cap, warnings, touchedRecords };
}

// Most paths a `lite` resolution lists in `undeclared_paths`.
const MAX_LISTED_UNDECLARED = 20;

/**
 * The final-pass tripwire for a task whose provisional pass resolved `lite`.
 * It never re-evaluates the grant; it only escalates:
 *   1. the floor, under the lite cap, over every touched path after the
 *      Output-Contract-K exclusion, plus gitignored paths written since
 *      `inProgressAt` for the `boundary` and `sensitive-path` legs: when
 *      those are the only holding legs the task goes to `quick`, and any
 *      other holding leg gives `full`. Provider mirrors are floor-evaluated
 *      like every other path;
 *   2. every touched (never ignored) path that is not declared, and every
 *      declared one that isDeclaredGovernancePath() accepts, is classified by
 *      classifyUndeclaredPath(); its `governance-artifact` and
 *      `special-entry` classes are tripwire legs that give `quick` with no
 *      `floor_cap`, named by the class for an undeclared path and
 *      `declared-governance` for a declared one. A declared record is never
 *      counted or listed, whatever its class. The tripwire legs never reach
 *      resolveFloor() or LITE_CAP_LEGS, so they never give `full`; they are
 *      recorded once each, in first-seen order over the touched records, and
 *      when the floor also holds they follow the floor's own legs in
 *      `floor_legs`;
 *   3. otherwise the task stays `lite`. When any path classified `advisory`,
 *      the result also carries `undeclared_count` (every advisory path),
 *      `undeclared_paths` (the listable ones, byte-wise sorted, at most 20)
 *      and a `LITE_UNDECLARED_PATHS` warning. An advisory path is not an
 *      escalation, and an escalating task carries neither key.
 *
 * @returns {{ depth: string, source: string, floor_applied: boolean, floor_legs: string[],
 *   warnings: object[], escalated_from: string|null, floor_cap: string|null,
 *   undeclared_count?: number, undeclared_paths?: string[] }}
 */
function liteTripwire({ mirrorGenerator, planPath, ...floorInput }) {
  const { task, targetPaths, projectRoot, baseSha, spec } = floorInput;
  const floor = resolveFloor({ ...floorInput, depth: 'lite', includeIgnored: true, liteCap: true });

  const declared = new Set(Array.isArray(task?.declared_files) ? task.declared_files : (targetPaths ?? []));
  const planRel = repoRelative(planPath, projectRoot);
  const classifyCtx = {
    declared,
    touched: new Map(floor.touchedRecords.map((r) => [r.path, r])),
    projectRoot,
    baseSha,
    specPath: spec?.specPath ?? null,
    planPath: planPath ?? null,
    generate: mirrorGenerator,
  };
  const tripwireLegs = [];
  let advisoryCount = 0;
  const listable = [];
  const addLeg = (leg) => {
    if (!tripwireLegs.includes(leg)) tripwireLegs.push(leg);
  };
  for (const record of floor.touchedRecords) {
    if (declared.has(record.path)) {
      if (!isDeclaredGovernancePath(record.path, planRel)) continue;
      const classified = classifyUndeclaredPath(record, classifyCtx);
      if (classified.class === 'governance-artifact' || classified.class === 'special-entry') addLeg('declared-governance');
      continue;
    }
    const classified = classifyUndeclaredPath(record, classifyCtx);
    if (classified.class === 'governance-artifact' || classified.class === 'special-entry') {
      addLeg(classified.class);
    } else if (classified.class === 'advisory') {
      advisoryCount += 1;
      if (classified.listable) listable.push(record.path);
    }
  }

  const taskId = task?.id ?? null;
  if (!floor.floor_applied && tripwireLegs.length === 0) {
    const stays = {
      depth: 'lite', source: 'lite-grant', floor_applied: false, floor_legs: [], warnings: [], escalated_from: null, floor_cap: null,
    };
    if (advisoryCount === 0) return stays;
    return {
      ...stays,
      warnings: [{
        code: 'LITE_UNDECLARED_PATHS',
        message: `lite task ${taskId} touched ${advisoryCount} undeclared path(s) without per-task review`,
        task_id: taskId,
        count: advisoryCount,
      }],
      undeclared_count: advisoryCount,
      undeclared_paths: listable
        .sort((a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')))
        .slice(0, MAX_LISTED_UNDECLARED),
    };
  }

  const depth = floor.floor_applied ? floor.depth : 'quick';
  const legs = [...floor.floor_legs, ...tripwireLegs];
  return {
    depth,
    source: 'lite-tripwire',
    floor_applied: true,
    floor_legs: legs,
    warnings: [
      ...floor.warnings,
      {
        code: 'LITE_TRIPWIRE_ESCALATED',
        message: `lite task ${taskId} escalated to ${depth} (${legs.join(', ')})`,
        task_id: taskId,
        legs,
      },
    ],
    escalated_from: 'lite',
    floor_cap: floor.floor_cap,
  };
}

/**
 * The baseline depth before the floor. An explicit `--tier quick` is the run's
 * baseline and outranks the policy. `--tier lite` only authorizes the lite
 * grant, so it reads the policy exactly as no `--tier` does. A policy `lite`
 * is a `quick` baseline here, because only the lite grant resolves a task
 * `lite`.
 *
 * @param {string|null|undefined} tierFlag - already validated; never `full`
 * @param {object} [policies]
 * @param {string} riskLevel
 * @returns {{ depth: string, source: string }}
 */
function resolveBaseline(tierFlag, policies, riskLevel) {
  if (tierFlag === 'quick') return { depth: 'quick', source: 'policy-baseline' };

  const value = policies?.[riskLevel]?.implement_mode;
  if (value == null) return { depth: 'quick', source: 'default-quick' };
  // loadRigorPolicies validates on load; a caller passing an unvalidated map
  // must not have a typo read as a lighter review.
  if (!isValidTier(value)) throw new InvalidTierError(value, { level: riskLevel, field: 'implement_mode' });
  return { depth: value === 'lite' ? 'quick' : value, source: 'policy-baseline' };
}

/**
 * Resolves the review depth for a single /adev:implement task: tier-full
 * absolute check, then the baseline, then the floor pass, then (provisional
 * pass only) the lite grant. Not pure on the final pass — it shells out to
 * `git` via `computeTouchedFiles`.
 *
 * The floor runs under the lite cap on both passes whenever lite is
 * authorized (`lite_source` non-null) and the spec is not high-risk, so an
 * authorized task denied `floor:boundary` or `floor:sensitive-path` resolves
 * `quick` with `floor_cap: 'quick'`.
 *
 * Lite authorization is `liteFlag` or `tierFlag: 'lite'` (lite_source
 * `flag`), or, with no `--tier`, a policy `implement_mode: lite` for the
 * spec's risk level (lite_source `policy`). An explicit `--tier quick` or
 * `--tier full` is the per-run opt-out and authorizes nothing, `--lite`
 * included.
 *
 * `lite_source` depends only on the inputs, so it is reported on both passes.
 * The grant is a provisional-pass decision, and `lite_denied` is meaningful
 * only there (it is null on the final pass, where the grant is not
 * evaluated). The final pass is keyed on `provisionalDepth`, the task's
 * recorded provisional resolution: `'lite'` runs liteTripwire(), whatever the
 * final call's `liteFlag`/`tierFlag`/`parallel` say (only `--tier full`
 * returns before it, and that only raises the depth); any other value takes
 * the baseline-and-floor path, which never resolves `lite`.
 *
 * `MISSING_DIFF_RANGE` is thrown by the floor, so it applies only once the
 * floor is consulted: `--tier full` returns before the check and needs no
 * `baseSha` on the final pass.
 *
 * @param {object} input
 * @param {object} [input.spec] - Spec frontmatter (`risk_level` drives the policy lookup, the risk-level leg and grant condition (c); `specPath` drives the own-lifecycle-log exclusion).
 * @param {object} [input.task] - The plan task (`had_critical_finding` feeds the critical-finding leg; `in_batch` and `additive_only` are ignored).
 * @param {object} [input.routingEntry] - This task's `.routing.json` entry (`selected_agent` feeds the risk-level and routing legs and liteEligible(); `scores` are not read).
 * @param {string} [input.tierFlag] - Explicit `--tier full|quick|lite`, if given.
 * @param {boolean} [input.liteFlag=false] - `--lite`: operator authorization for the lite grant.
 * @param {boolean} [input.parallel=false] - The run is `--parallel`, which denies the lite grant.
 * @param {string|null} [input.liteUnavailable=null] - Provisional pass: a `lite_denied` reason (e.g. `no-routing-entry` when the routing sidecar is not committed at run_base) that denies an authorized grant right after condition (a), without reading the routing entry.
 * @param {object} [input.policies] - `risk-policies.yaml` `policies` map.
 * @param {boolean} [input.boundaryCrossing=false] - Whether the declared paths cross a `boundaries.yaml` rule.
 * @param {(paths: string[]) => boolean} [input.boundaryCheck] - Final pass: whether the touched paths cross a `boundaries.yaml` rule. When absent, the touched-path boundary check is skipped.
 * @param {string[]} [input.targetPaths] - Declared task paths for the sensitive-path leg; may be empty/absent.
 * @param {string[]} [input.sensitivePaths] - Configured sensitive-path extensions (unioned with the built-in set).
 * @param {string} [input.pass] - `'final'` adds the touched-path legs and the critical-finding leg, and skips the lite grant.
 * @param {string} [input.baseSha] - Required on the final pass unless `--tier full`: the diff range for touched files.
 * @param {string} [input.projectRoot] - Working tree root for the final pass's git calls.
 * @param {string|null} [input.provisionalDepth=null] - Final pass: the task's recorded provisional depth (`lite|quick|full`); `'lite'` runs the tripwire.
 * @param {number|null} [input.inProgressAt=null] - Final pass, tripwire only: ms epoch of the task's latest `plan_task` `in_progress`; gitignored files with an mtime at or after it (less listIgnoredWrittenSince()'s coarse-mtime slack) feed the sensitive-path and boundary legs. Null counts every ignored file.
 * @param {{ planPath?: string }} [input.plan] - Final pass, tripwire only: the run's plan path, which the tripwire (with its `.routing.json` sidecar) escalates as `governance-artifact` when undeclared, or `declared-governance` when declared and changed beyond bookkeeping.
 * @param {(mirrorPath: string, canonicalBytes: Buffer) => Buffer} [input.mirrorGenerator] - Final pass, tripwire only: the bytes the sync would write to a provider mirror from its canonical file's bytes; defaults to generateMirrorBytes(), the sync script's own transform. A test seam: callers outside tests omit it.
 * @returns {{ depth: string, source: string, floor_applied: boolean, floor_legs: string[], warnings: object[],
 *   lite_denied: string|null, lite_source: string|null, escalated_from: string|null, floor_cap: string|null,
 *   undeclared_count?: number, undeclared_paths?: string[] }}
 */
export function resolveImplementReviewDepth({
  spec,
  task,
  routingEntry,
  tierFlag,
  liteFlag = false,
  parallel = false,
  policies,
  boundaryCrossing = false,
  boundaryCheck,
  targetPaths,
  sensitivePaths,
  pass,
  baseSha,
  projectRoot,
  provisionalDepth = null,
  inProgressAt = null,
  liteUnavailable = null,
  mirrorGenerator,
  plan: { planPath } = {},
} = {}) {
  const hasTier = tierFlag != null && tierFlag !== '';
  if (hasTier && !isValidTier(tierFlag)) throw new InvalidTierError(tierFlag);
  const isFinal = pass === 'final';
  const riskLevel = spec?.risk_level ?? 'medium';

  let lite_source = null;
  if (tierFlag !== 'quick' && tierFlag !== 'full') {
    if (liteFlag === true || tierFlag === 'lite') lite_source = 'flag';
    else if (policies?.[riskLevel]?.implement_mode === 'lite') lite_source = 'policy';
  }

  if (tierFlag === 'full') {
    return {
      depth: 'full', source: 'tier-full-absolute', floor_applied: false, floor_legs: [], warnings: [],
      lite_denied: isFinal ? null : 'not-authorized', lite_source, escalated_from: null, floor_cap: null,
    };
  }

  const floorInput = {
    spec,
    task,
    routingEntry,
    boundaryCrossing,
    boundaryCheck,
    targetPaths,
    sensitivePaths,
    pass,
    baseSha,
    projectRoot,
    inProgressAt,
  };

  if (isFinal && provisionalDepth === 'lite') {
    return { ...liteTripwire({ ...floorInput, mirrorGenerator, planPath }), lite_denied: null, lite_source };
  }

  const { depth, source } = resolveBaseline(tierFlag, policies, riskLevel);

  const liteCap = lite_source !== null && riskLevel !== 'high';
  const floorResult = resolveFloor({ ...floorInput, depth, liteCap });
  const resolved = {
    depth: floorResult.depth,
    source,
    floor_applied: floorResult.floor_applied,
    floor_legs: floorResult.floor_legs,
    warnings: floorResult.warnings,
  };
  if (isFinal) return { ...resolved, lite_denied: null, lite_source, escalated_from: null, floor_cap: floorResult.floor_cap };

  const grant = liteGrant({
    authorized: lite_source !== null,
    routingEntry,
    riskLevel,
    provisionalLegs: floorResult.floor_legs,
    parallel,
    liteUnavailable,
  });
  if (grant.granted) {
    return {
      depth: 'lite', source: 'lite-grant', floor_applied: false, floor_legs: [], warnings: grant.warnings,
      lite_denied: null, lite_source, escalated_from: null, floor_cap: null,
    };
  }
  return {
    ...resolved,
    warnings: [...grant.warnings, ...resolved.warnings],
    lite_denied: grant.lite_denied,
    lite_source,
    escalated_from: null,
    floor_cap: floorResult.floor_cap,
  };
}
