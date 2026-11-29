const PREFIX_RE = /^(?:task[\s_-]*|t)(?=\d)/i;
const REVIEWED_DEPTHS = new Set(['quick', 'full']);

// Same normalisation as lib/plan-task-id.mjs (`7`, `t7`, `task-7` -> `7`);
// copied so the eval metrics stay free of lib imports.
function taskKey(taskId) {
  if (taskId == null) return '';
  return String(taskId).trim().replace(PREFIX_RE, '').toLowerCase();
}

const rate = (passed, total) => (total === 0 ? null : passed / total);

/**
 * Per-task escalation entries, keyed by normalised task id.
 *
 * `floor_cap` is derived, never read from an event: with lite authorized, a
 * final-pass `quick` resolution carrying a `sensitive-path` or `boundary` leg
 * was capped by lite (without the cap that leg gives `full`).
 *
 * @param {object[]} events lifecycle events (`review_depth_resolved`, `review_round`)
 * @param {{ liteAuthorized?: boolean, probesByTask?: Record<string, {passed: number, total: number}> }} [options]
 *   `probesByTask` is already reduced to FAIR counts by the caller.
 * @returns {Record<string, { provisional: string|null, final: string|null, source: string|null,
 *   floor_legs: string[], floor_cap: 'quick'|null, reviewed: boolean, cycles: number|null,
 *   findings: number|null, probe_fair: {passed: number, total: number}|null }>}
 */
export function escalationFromEvents(events, { liteAuthorized = false, probesByTask = {} } = {}) {
  const tasks = new Map();
  const slot = (key) => {
    if (!tasks.has(key)) tasks.set(key, { provisional: null, final: null, rounds: [] });
    return tasks.get(key);
  };
  for (const ev of events ?? []) {
    const key = taskKey(ev?.task_id);
    if (!key) continue;
    if (ev.event === 'review_depth_resolved' && (ev.pass === 'provisional' || ev.pass === 'final')) {
      slot(key)[ev.pass] = ev;
    } else if (ev.event === 'review_round') {
      slot(key).rounds.push(ev);
    }
  }
  const probes = new Map(Object.entries(probesByTask ?? {}).map(([k, v]) => [taskKey(k), v]));
  const out = {};
  for (const [key, { provisional, final, rounds }] of tasks) {
    const sourceEvent = final ?? provisional;
    const floorLegs = Array.isArray(sourceEvent?.floor_legs) ? sourceEvent.floor_legs : [];
    const capped = liteAuthorized === true && final?.depth === 'quick' &&
      Array.isArray(final.floor_legs) &&
      final.floor_legs.some((leg) => leg === 'sensitive-path' || leg === 'boundary');
    const finalDepth = final?.depth ?? null;
    const recorded = rounds.filter((r) => typeof r.findings === 'number');
    out[key] = {
      provisional: provisional?.depth ?? null,
      final: finalDepth,
      source: sourceEvent?.source ?? null,
      floor_legs: floorLegs,
      floor_cap: capped ? 'quick' : null,
      reviewed: REVIEWED_DEPTHS.has(finalDepth) && rounds.length > 0,
      cycles: rounds.length > 0 ? Math.max(...rounds.map((r) => r.cycles)) : null,
      findings: recorded.length > 0 ? recorded.reduce((s, r) => s + r.findings, 0) : null,
      probe_fair: probes.get(key) ?? null,
    };
  }
  return out;
}

function yieldOf(entries) {
  const reviewed = entries.filter((e) => e.reviewed);
  const yielding = reviewed.filter((e) => e.cycles >= 2 || (e.findings ?? 0) >= 1).length;
  return {
    reviewed: reviewed.length,
    yielding,
    rate: rate(yielding, reviewed.length),
    findings_unrecorded: reviewed.filter((e) => e.cycles === 1 && e.findings === null).length,
  };
}

/**
 * Share of reviewed tasks whose review sent work back (cycles >= 2 or
 * findings >= 1). For `arm === 'lite'` also reports `escalated_above_lite`:
 * tasks provisionally `lite` that finished at `quick` or `full`.
 *
 * @param {ReturnType<typeof escalationFromEvents>} escalation
 * @param {{ arm?: string }} [options]
 */
export function reviewYield(escalation, { arm } = {}) {
  const entries = Object.values(escalation ?? {});
  const result = yieldOf(entries);
  if (arm === 'lite') {
    result.escalated_above_lite = yieldOf(
      entries.filter((e) => e.provisional === 'lite' && REVIEWED_DEPTHS.has(e.final)),
    );
  }
  return result;
}

/**
 * Pooled fair probe pass rate of tasks that finished at `lite` against tasks
 * that finished at `quick` or `full`. Call once per arm's runs and once over
 * all adev runs for the pooled figure. Rates are unrounded.
 *
 * @param {{ metrics: { escalation: ReturnType<typeof escalationFromEvents> } }[]} runs
 * @returns {{ lite: {passed: number, total: number, rate: number|null},
 *   reviewed: {passed: number, total: number, rate: number|null}, delta: number|null }}
 */
export function probeDeltaByDepth(runs) {
  const pool = { lite: { passed: 0, total: 0 }, reviewed: { passed: 0, total: 0 } };
  for (const run of runs ?? []) {
    for (const e of Object.values(run?.metrics?.escalation ?? {})) {
      if (!e.probe_fair) continue;
      const bucket = e.final === 'lite' ? pool.lite : REVIEWED_DEPTHS.has(e.final) ? pool.reviewed : null;
      if (!bucket) continue;
      bucket.passed += e.probe_fair.passed;
      bucket.total += e.probe_fair.total;
    }
  }
  const lite = { ...pool.lite, rate: rate(pool.lite.passed, pool.lite.total) };
  const reviewed = { ...pool.reviewed, rate: rate(pool.reviewed.passed, pool.reviewed.total) };
  return { lite, reviewed, delta: lite.rate === null || reviewed.rate === null ? null : lite.rate - reviewed.rate };
}

/**
 * @param {{ G: {passed: number, total: number}, R: {passed: number, total: number} }} scored `scoreHiddenProbes` output
 * @returns {{ G: 'avoided'|'introduced', R: 'kept'|'regressed' }}
 */
export function upstreamDefects(scored) {
  const all = (t) => t.passed === t.total;
  return { G: all(scored.G) ? 'avoided' : 'introduced', R: all(scored.R) ? 'kept' : 'regressed' };
}
