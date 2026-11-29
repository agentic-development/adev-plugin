/**
 * Find subagent dispatches that ran on a model other than their tier's.
 *
 * Reads the `dispatch_model` records that `adev report` writes on `plan_task`
 * (status `done`), `review_round` and `reviewer_report` events. Two findings:
 *
 *   - mismatches: a recorded dispatch whose model was not passed, differed
 *     from the tier's, or was reported by the subagent as a different model;
 *   - unrecorded: dispatch-bearing events with no `dispatch_model` at all.
 *     An orchestrator that drops `model` can just as easily drop the flags,
 *     so a run with many unrecorded events is not evidence of a clean run.
 *
 * A `plan_task` done event for a task whose last review-depth resolution was
 * `lite` is not a dispatch (lite tasks run inline) and is not counted.
 *
 * @module lib/model-tier-audit
 */

import { listLifecycleStates, readEvents } from "./lifecycle-state.mjs";
import { checkDispatchModel } from "./model-tiers.mjs";

const DISPATCH_EVENTS = ["plan_task", "review_round", "reviewer_report"];

function inWindow(ts, since, until) {
  if (!since && !until) return true;
  const t = Date.parse(ts);
  if (Number.isNaN(t)) return false;
  if (since && t < since) return false;
  if (until && t > until) return false;
  return true;
}

function subjectOf(ev) {
  if (ev.event === "plan_task") return `task ${ev.task_id} implementer`;
  if (ev.event === "review_round") return `task ${ev.task_id} ${ev.stage} reviewer`;
  return `reviewer ${ev.reviewer}`;
}

function liteTasks(events) {
  const last = new Map();
  for (const ev of events) {
    if (ev.event === "review_depth_resolved") last.set(`${ev.plan}::${ev.task_id}`, ev.depth);
  }
  return new Set([...last].filter(([, depth]) => depth === "lite").map(([key]) => key));
}

/**
 * @param {string} projectRoot
 * @param {{spec?: string, since?: string, until?: string}} [opts]
 *   `since`/`until` are ISO timestamps bounding each event's `ts`.
 * @returns {{
 *   specs: number,
 *   recorded: number,
 *   mismatches: Array<{spec: string, event: string, subject: string, ts: string,
 *     tier: string, expected: string|null, passed: string|null, reported?: string, codes: string[]}>,
 *   unrecorded: Record<string, number>,
 * }}
 */
export function auditDispatchModels(projectRoot, opts = {}) {
  const since = opts.since ? Date.parse(opts.since) : null;
  const until = opts.until ? Date.parse(opts.until) : null;
  for (const [name, value] of [["since", since], ["until", until]]) {
    if (value !== null && Number.isNaN(value)) {
      const err = new Error(`--${name} is not a valid date: ${JSON.stringify(opts[name])}`);
      err.code = "INVALID_DATE";
      throw err;
    }
  }

  // Each log is read through a path built from its slug: listLifecycleStates
  // reports `spec` as the bare slug when no event recorded the spec path, and
  // readEvents only needs the slug to find the file.
  const specs = opts.spec
    ? [{ label: opts.spec, path: opts.spec }]
    : listLifecycleStates(projectRoot).map((s) => ({
        label: s.slug,
        path: `.context-index/specs/.synthetic/${s.slug}.spec.md`,
      }));
  const result = {
    specs: specs.length,
    recorded: 0,
    mismatches: [],
    unrecorded: Object.fromEntries(DISPATCH_EVENTS.map((e) => [e, 0])),
  };

  for (const { label: spec, path } of specs) {
    const events = readEvents(projectRoot, path);
    const lite = liteTasks(events);
    for (const ev of events) {
      if (!DISPATCH_EVENTS.includes(ev.event)) continue;
      if (ev.event === "plan_task" && ev.status !== "done") continue;
      if (!inWindow(ev.ts, since, until)) continue;
      const dm = ev.dispatch_model;
      if (!dm) {
        if (ev.event === "plan_task" && lite.has(`${ev.plan}::${ev.task_id}`)) continue;
        result.unrecorded[ev.event] += 1;
        continue;
      }
      result.recorded += 1;
      const codes = checkDispatchModel(dm);
      if (codes.length === 0) continue;
      result.mismatches.push({
        spec,
        event: ev.event,
        subject: subjectOf(ev),
        ts: ev.ts,
        tier: dm.tier,
        expected: dm.expected,
        passed: dm.passed,
        ...(dm.reported ? { reported: dm.reported } : {}),
        codes,
      });
    }
  }
  return result;
}
