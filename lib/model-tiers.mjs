/**
 * Resolve a reviewer/subagent execution tier to a concrete model id.
 *
 * WHY THIS EXISTS. `lib/governance/dispatch-shape.mjs` and both harness adapters
 * already thread a `modelIdFromTier` callback through to `dispatch.modelId` — but
 * until now NO production caller supplied that callback, only a test. The result:
 * `modelId` was always `undefined`, every reviewer inherited the orchestrator's
 * session model, and `platform-context.yaml:model_tiers` was documentation that
 * nothing read. Two full review rounds ran with four of five reviewers above their
 * assigned tier before this was noticed (adev-plugin-reviewer-tier-not-applied-wohx).
 *
 * Pure Node.js built-ins (constitution principle 1); YAML via the in-tree parser.
 *
 * @module lib/model-tiers
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseYaml } from "./profiles/yaml.mjs";

/** Tier names the profile layer may ask for. */
export const KNOWN_TIERS = ["fast", "capable", "reasoning"];

/**
 * Read `model_tiers` from `.context-index/platform-context.yaml`.
 *
 * Absent file or absent key is NOT an error — it means the project has not
 * configured tiers, and callers fall back to the session model exactly as before.
 * Returning an empty map rather than throwing keeps tier resolution non-blocking.
 *
 * @param {string} projectRoot
 * @returns {Record<string, string>} tier -> model id (possibly empty)
 */
export function loadModelTiers(projectRoot) {
  const p = join(projectRoot, ".context-index", "platform-context.yaml");
  if (!existsSync(p)) return {};
  let doc;
  try {
    doc = parseYaml(readFileSync(p, "utf8"));
  } catch {
    return {};
  }
  const tiers = doc?.model_tiers;
  if (!tiers || typeof tiers !== "object") return {};
  const out = {};
  for (const [tier, model] of Object.entries(tiers)) {
    // Values carry trailing `# comment` prose in the shipped file; the parser
    // hands them back raw, so take the first whitespace-delimited token.
    if (typeof model !== "string") continue;
    const id = model.trim().split(/\s+/)[0];
    if (id) out[tier] = id;
  }
  return out;
}

/**
 * Build the `modelIdFromTier` callback that `prepareForDispatch` expects.
 *
 * @param {string} projectRoot
 * @returns {(tier: string) => string|undefined}
 */
export function modelIdFromTierFor(projectRoot) {
  const tiers = loadModelTiers(projectRoot);
  return (tier) => (tier ? resolveTierModel(tier, tiers).model ?? undefined : undefined);
}

/** Model-family aliases Claude Code's Agent `model` parameter accepts. */
export const CLAUDE_CODE_ALIASES = Object.freeze(["haiku", "sonnet", "opus", "fable"]);

/**
 * A model id or alias safe to persist and to print: one token, model-id
 * characters only, at most 128 characters. `reported` is subagent-authored and
 * lands in a committed log and in retro/validate reports, so anything else is
 * refused rather than escaped.
 */
const MODEL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:\/@[\]-]{0,127}$/;

export function isModelId(value) {
  return typeof value === "string" && MODEL_ID_RE.test(value);
}

/**
 * The model family an id belongs to (`claude-sonnet-5-5` -> `sonnet`), or null
 * for an id that names none of `CLAUDE_CODE_ALIASES`.
 */
export function modelFamily(id) {
  if (typeof id !== "string") return null;
  const tokens = id.trim().toLowerCase().split(/[-_.:/@]/);
  return tokens.find((t) => CLAUDE_CODE_ALIASES.includes(t)) ?? null;
}

/**
 * The harness a CLI call runs under: an explicit `--harness` wins, then
 * Claude Code's own `CLAUDECODE=1` marker. `null` means unknown, and callers
 * then pass the configured id through unchanged.
 */
export function detectHarness(explicit, env = process.env) {
  if (explicit) return explicit;
  return env.CLAUDECODE === "1" ? "claude-code" : null;
}

/**
 * The value a dispatch on `harness` must pass as its Agent `model`. Claude
 * Code's Agent tool accepts only family aliases, so a configured id is mapped
 * to its family there; every other harness gets the id unchanged. `alias` is
 * false when Claude Code was asked for an id that names no known family, which
 * the harness would reject.
 *
 * @returns {{value: string|null, alias: boolean}}
 */
export function dispatchModelFor(id, harness) {
  if (!id) return { value: null, alias: false };
  if (harness !== "claude-code") return { value: id, alias: false };
  const family = modelFamily(id);
  return family ? { value: family, alias: true } : { value: id, alias: false };
}

/**
 * Resolve a tier name to the model a skill's Agent dispatch must pass.
 *
 * An unknown tier and a tier with no configured value both fall back to
 * `capable`. No hardcoded model ids are used when `capable` is unset too:
 * the right default depends on the harness, so `model` is `null` and the
 * caller omits the Agent `model` argument (inheriting the session model).
 * Every fallback is reported in `warnings` so the omission is never silent.
 *
 * @param {string} requested tier name as the skill wrote it
 * @param {Record<string, string>} tiers tier -> model id, from loadModelTiers
 * @returns {{requested: string, tier: string, model: string|null,
 *   source: "configured"|"capable-fallback"|"unconfigured", warnings: string[]}}
 */
export function resolveTierModel(requested, tiers) {
  const warnings = [];
  let tier = requested;
  if (!KNOWN_TIERS.includes(tier)) {
    warnings.push("MODEL_TIER_UNKNOWN");
    tier = "capable";
  }
  if (tiers[tier]) {
    return { requested, tier, model: tiers[tier], source: "configured", warnings };
  }
  if (tier !== "capable" && tiers.capable) {
    warnings.push("MODEL_TIER_UNSET");
    return { requested, tier, model: tiers.capable, source: "capable-fallback", warnings };
  }
  warnings.push("MODEL_TIERS_UNCONFIGURED");
  return { requested, tier, model: null, source: "unconfigured", warnings };
}

/** Accepted keys of a `dispatch_model` record on a lifecycle event. */
export const DISPATCH_MODEL_KEYS = Object.freeze(new Set(["tier", "expected", "passed", "reported"]));

/**
 * Build the `dispatch_model` record for one subagent dispatch.
 *
 * `expected` is resolved now, against the config in force when the dispatch
 * ran: re-resolving at audit time would judge an old run by a later config.
 *
 * @param {string} projectRoot
 * @param {{tier: string, passed: string|null, reported?: string}} args
 *   `passed` is the Agent `model` argument the orchestrator sent, null when it
 *   sent none; `reported` is the model id the subagent's own report stated.
 * @returns {{tier: string, expected: string|null, passed: string|null, reported?: string}}
 */
export function buildDispatchModel(projectRoot, { tier, passed, reported }) {
  const { model } = resolveTierModel(tier, loadModelTiers(projectRoot));
  const record = { tier, expected: model, passed: passed ?? null };
  if (reported) record.reported = reported;
  return record;
}

function modelBase(id) {
  return id.trim().toLowerCase().replace(/-(\d{8}|latest)$/, "");
}

function isAlias(id) {
  return typeof id === "string" && CLAUDE_CODE_ALIASES.includes(id.trim().toLowerCase());
}

/**
 * Two model ids name the same model when they are equal once a dated snapshot
 * suffix (`-20251001`) or `-latest` is removed: a subagent often states the
 * alias while the config pins the snapshot, or the reverse. A bare prefix rule
 * would be wrong, since `claude-sonnet-5` is a prefix of `claude-sonnet-5-5`.
 * A bare family alias (`sonnet`) names whichever version the harness maps it
 * to, so it matches any id of that family.
 */
export function sameModel(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (isAlias(a) || isAlias(b)) {
    const fa = modelFamily(a);
    return fa !== null && fa === modelFamily(b);
  }
  return modelBase(a) === modelBase(b);
}

/**
 * Warning codes for a `dispatch_model` record. Empty when the dispatch ran on
 * its tier, or when no tier is configured (`expected: null`), since there is
 * then nothing to compare against.
 *
 * @param {{expected: string|null, passed: string|null, reported?: string}} record
 * @returns {string[]} subset of MODEL_NOT_PASSED, MODEL_MISMATCH, MODEL_REPORTED_MISMATCH
 */
export function checkDispatchModel(record) {
  const codes = [];
  if (!record || !record.expected) return codes;
  if (!record.passed) codes.push("MODEL_NOT_PASSED");
  else if (!sameModel(record.passed, record.expected)) codes.push("MODEL_MISMATCH");
  // An alias cannot pin a version: `sonnet` runs whatever Sonnet the harness
  // maps it to, so after an alias dispatch only the family is comparable.
  if (record.reported) {
    const ok = isAlias(record.passed)
      ? modelFamily(record.reported) !== null && modelFamily(record.reported) === modelFamily(record.expected)
      : sameModel(record.reported, record.expected);
    if (!ok) codes.push("MODEL_REPORTED_MISMATCH");
  }
  return codes;
}

/**
 * Resolve the model a reviewer should be dispatched on.
 *
 * Follows `resolveTierModel`: an unset tier uses the `capable` model. Returns
 * `model: undefined` when the reviewer's profile names no tier or nothing is
 * configured; the caller then omits `model` and inherits the session model.
 *
 * @param {{profile?: any}} reviewer registry entry
 * @param {Record<string, any>} profiles resolved profile map
 * @param {Record<string, string>} tiers tier -> model id
 * @returns {{tier: string|undefined, model: string|undefined}}
 */
export function resolveReviewerModel(reviewer, profiles, tiers) {
  const profName = typeof reviewer?.profile === "string" ? reviewer.profile : reviewer?.profile?.name;
  const tier = profiles?.[profName]?.model?.tier;
  if (!tier) return { tier, model: undefined };
  return { tier, model: resolveTierModel(tier, tiers).model ?? undefined };
}
