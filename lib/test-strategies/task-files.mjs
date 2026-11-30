import { readFile } from "node:fs/promises";
import { taskHeadingNumber } from "../plan-task-id.mjs";

const CONTEXT_FAMILY = /^(\s*[-–]\s*\d+)?\s+Context\b/;
const TASK_HEADING = /^#{2,4}\s+Task\s+(\d+)\b(.*)$/;
const PATH_TOKEN = (tok) => tok.includes("/") || /\.[A-Za-z0-9_-]+$/.test(tok);

// Fenced code blocks (``` or ~~~, three or more of either marker) can embed
// example plan text — including heading-shaped lines — that must not be
// mistaken for real TASK_HEADING/CONTEXT_FAMILY markers while scanning for
// region boundaries.
const FENCE_LINE = /^\s*(`{3,}|~{3,})/;

// A bold-labeled field line, e.g. "**Files:**", "**Tests:**", "**Context to
// load:**", optionally prefixed by a list-item bullet ("- **Files:** ...").
const FIELD_LABEL_LINE = /^\s*(?:[-*]\s+)?\*\*[^*]+\*\*/;
const FILES_LABEL_LINE = /^\s*(?:[-*]\s+)?\*\*Files:\*\*/;
const TESTS_LABEL_LINE = /^\s*(?:[-*]\s+)?\*\*Tests:\*\*/;
const SUB_BULLET_LINE = /^\s*[-*]\s+/;
// A bare token stops at a backtick, so punctuation written flush against a
// backticked path ("(`a/b.mjs`,") cannot swallow it into one unmatchable token.
const TOKEN_RE = /`[^`]+`|[^\s`]+/g;

// A trailing locator names a span or symbol inside the file, never a different
// file: `:12`, `:12-20`, a list `:14, 40` or `:37,73-98`, an approximate `:~103`,
// a symbol or test name `::appendEvent`. The scope and floor checks match the
// file path exactly, so any locator left attached makes an in-scope file look
// undeclared.
const LOCATOR_SUFFIX = /(?::~?\d+(?:-\d+)?(?:\s*,\s*~?\d+(?:-\d+)?)*,?|::[\w.$-]+)$/;

function isTargetToken(raw) {
  const tok = raw.replace(/^`|`$/g, "").replace(LOCATOR_SUFFIX, "");
  if (!PATH_TOKEN(tok)) return null;
  return tok.replace(/^\.\//, "");
}

function lineTokens(line) {
  return line.match(TOKEN_RE) ?? [];
}

/**
 * Extract tokens from the task-body region's **Files:** block only — the
 * label line itself (covers the inline shape, paths on the label line) plus
 * any immediately-following sub-bullet lines (covers the block shape:
 * Create:/Modify:/Test:/unlabelled sub-bullets), stopping at the first blank
 * line or the next bold-labeled field line.
 */
function extractFilesBlockTokens(regionLines) {
  const idx = regionLines.findIndex((l) => FILES_LABEL_LINE.test(l));
  if (idx === -1) return [];
  const tokens = [...lineTokens(regionLines[idx])];
  for (let i = idx + 1; i < regionLines.length; i++) {
    const line = regionLines[i];
    if (line.trim() === "") break;
    if (!SUB_BULLET_LINE.test(line) || FIELD_LABEL_LINE.test(line)) break;
    tokens.push(...lineTokens(line));
  }
  return tokens;
}

/** Extract tokens from the task-body region's single **Tests:** field line. */
function extractTestsFieldTokens(regionLines) {
  const line = regionLines.find((l) => TESTS_LABEL_LINE.test(l));
  return line ? lineTokens(line) : [];
}

export async function readTaskFiles(planPath, taskId) {
  const n = taskHeadingNumber(taskId);
  if (n === null) return { targetPaths: [], available: false };
  const text = await readFile(planPath, "utf8");
  const lines = text.split("\n");

  let regionStart = -1;
  let regionEnd = lines.length;
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FENCE_LINE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const hm = TASK_HEADING.exec(line);
    if (!hm) continue;
    const [, num, remainder] = hm;
    const isContext = CONTEXT_FAMILY.test(remainder);
    if (isContext) continue; // context-family never opens/closes a region
    if (num === n && regionStart === -1) {
      regionStart = i + 1;
    } else if (regionStart !== -1 && num !== n) {
      regionEnd = i;
      break;
    }
  }
  if (regionStart === -1) return { targetPaths: [], available: false };

  const regionLines = lines.slice(regionStart, regionEnd);
  const tokens = [...extractFilesBlockTokens(regionLines), ...extractTestsFieldTokens(regionLines)];
  const paths = new Set();
  for (const tok of tokens) {
    const p = isTargetToken(tok);
    if (p) paths.add(p);
  }
  const targetPaths = [...paths];
  return { targetPaths, available: targetPaths.length > 0, declaredStrategy: extractStrategyField(regionLines) };
}

const STRATEGY_FIELD_LINE = /^\s*(?:[-*]\s+)?\*\*Strategy:\*\*\s*`?([A-Za-z0-9_-]+)`?/;

/** The strategy id from the task's `**Strategy:** <id> (source: ..., confidence: ...)` line, or null. */
function extractStrategyField(regionLines) {
  for (const line of regionLines) {
    const m = STRATEGY_FIELD_LINE.exec(line);
    if (m) return m[1];
  }
  return null;
}
