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

const COMPARE_ARMS = ['full', 'quick', 'lite', 'plain'];
const ADEV_COMPARE_ARMS = ['full', 'quick', 'lite'];
const round4 = (x) => Math.round(x * 1e4) / 1e4;
const roundOrNull = (x) => (x === null || x === undefined ? null : round4(x));

function median(values) {
  const xs = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length === 0) return null;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 === 1 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

const runRate = (tally) => (tally && tally.total > 0 ? tally.passed / tally.total : null);

/**
 * Review yield over several runs: the per-run `reviewYield` counts are summed
 * (reviewed, yielding, findings_unrecorded) and the rate is recomputed from
 * the sums, so a run with more reviewed tasks weighs more.
 */
function pooledYield(runs, arm) {
  const sum = { reviewed: 0, yielding: 0, findings_unrecorded: 0, above: { reviewed: 0, yielding: 0 } };
  for (const run of runs) {
    const y = reviewYield(run.metrics?.escalation, { arm });
    sum.reviewed += y.reviewed;
    sum.yielding += y.yielding;
    sum.findings_unrecorded += y.findings_unrecorded;
    sum.above.reviewed += y.escalated_above_lite?.reviewed ?? 0;
    sum.above.yielding += y.escalated_above_lite?.yielding ?? 0;
  }
  return {
    review_yield: { rate: roundOrNull(rate(sum.yielding, sum.reviewed)), findings_unrecorded: sum.findings_unrecorded },
    escalation: arm === 'lite'
      ? { escalated_above_lite: { reviewed: sum.above.reviewed, yielding: sum.above.yielding, rate: roundOrNull(rate(sum.above.yielding, sum.above.reviewed)) } }
      : { escalated_above_lite: null },
  };
}

function compareRow(label, results, { adev }) {
  const valid = results.filter((r) => r.valid);
  const probed = valid.filter((r) => r.metrics?.hidden_probes);
  const row = {
    arm: label,
    runs: results.length,
    valid_runs: valid.length,
    fair_rate_median: roundOrNull(median(probed.map((r) => runRate(r.metrics.hidden_probes.fair)))),
    raw_rate_median: roundOrNull(median(probed.map((r) => runRate(r.metrics.hidden_probes.raw)))),
    G_introduced: valid.filter((r) => r.metrics?.upstream_defects?.G === 'introduced').length,
    R_regressed: valid.filter((r) => r.metrics?.upstream_defects?.R === 'regressed').length,
    median_cost_usd: median(valid.map((r) => r.metrics?.cost_usd)),
    median_process_wall_clock_ms: median(valid.map((r) => r.metrics?.process_wall_clock_ms)),
    prepared_at: [...new Set(results.map((r) => r.fixture_cache?.prepared_at).filter(Boolean))].sort(),
  };
  if (!adev) {
    return { ...row, review_yield: 'n/a', escalation: 'n/a', fair_rate_lite_vs_reviewed: 'n/a' };
  }
  const delta = probeDeltaByDepth(valid);
  return {
    ...row,
    ...pooledYield(valid, label),
    fair_rate_lite_vs_reviewed: { lite: roundOrNull(delta.lite.rate), reviewed: roundOrNull(delta.reviewed.rate) },
  };
}

/**
 * One row per arm present (full, quick, lite, plain order), then a `pooled`
 * row over the adev arms. Rates, counts and medians are over valid runs.
 * Ratios divide an arm's median process wall clock and `cost_usd` by those of
 * `full` and of `plain` (null for the arm itself or when the baseline has no
 * median). Review yield sums reviewed/yielding/findings_unrecorded across an
 * arm's runs; plain's yield, escalation and lite-vs-reviewed cells are 'n/a'.
 * The pooled row carries no ratios.
 *
 * @param {Record<string, object[]>} resultsByArm per-run results from `finalizeReleaseReplayRun`
 */
export function compareReleaseReplay(resultsByArm) {
  const rows = COMPARE_ARMS
    .filter((arm) => (resultsByArm[arm] ?? []).length > 0)
    .map((arm) => compareRow(arm, resultsByArm[arm], { adev: arm !== 'plain' }));
  const ratio = (value, base) => (value === null || !base ? null : round4(value / base));
  const byArm = Object.fromEntries(rows.map((r) => [r.arm, r]));
  for (const row of rows) {
    for (const base of ['full', 'plain']) {
      const b = byArm[base];
      const self = row.arm === base;
      row[`wall_clock_vs_${base}`] = self || !b ? null : ratio(row.median_process_wall_clock_ms, b.median_process_wall_clock_ms);
      row[`cost_vs_${base}`] = self || !b ? null : ratio(row.median_cost_usd, b.median_cost_usd);
    }
  }
  const adevResults = ADEV_COMPARE_ARMS.flatMap((arm) => resultsByArm[arm] ?? []);
  if (adevResults.length > 0) rows.push(compareRow('pooled', adevResults, { adev: true }));
  return rows;
}

const fmtMin = (ms) => (ms === null || ms === undefined ? 'n/a' : `${(ms / 60000).toFixed(1)}m`);
const fmtPct = (x) => (x === null || x === undefined ? 'n/a' : `${Math.round(x * 1000) / 10}%`);
const fmtUsd = (x) => (x === null || x === undefined ? 'n/a' : `$${Math.round(x * 100) / 100}`);
const fmtRatio = (x) => (x === null || x === undefined ? 'n/a' : `${x}x`);

/** Markdown table of `compareReleaseReplay` rows, formatted like `renderCompareTable`. */
export function renderReleaseReplayTable(rows) {
  const header = [
    'arm', 'runs/valid', 'fair rate', 'raw rate', 'G introduced', 'R regressed', 'cost', 'process wall',
    'wall vs full', 'wall vs plain', 'cost vs full', 'cost vs plain', 'review yield (unrecorded)',
    'escalated above lite', 'fair rate lite vs reviewed', 'prepared_at',
  ];
  const lines = [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`];
  for (const r of rows) {
    const yieldCell = r.review_yield === 'n/a'
      ? 'n/a'
      : `${fmtPct(r.review_yield.rate)} (${r.review_yield.findings_unrecorded})`;
    const escCell = r.escalation === 'n/a' ? 'n/a' : fmtPct(r.escalation.escalated_above_lite?.rate);
    const lvr = r.fair_rate_lite_vs_reviewed === 'n/a'
      ? 'n/a'
      : `${fmtPct(r.fair_rate_lite_vs_reviewed.lite)} vs ${fmtPct(r.fair_rate_lite_vs_reviewed.reviewed)}`;
    lines.push(`| ${[
      r.arm,
      `${r.runs}/${r.valid_runs}`,
      fmtPct(r.fair_rate_median),
      fmtPct(r.raw_rate_median),
      r.G_introduced,
      r.R_regressed,
      fmtUsd(r.median_cost_usd),
      fmtMin(r.median_process_wall_clock_ms),
      fmtRatio(r.wall_clock_vs_full),
      fmtRatio(r.wall_clock_vs_plain),
      fmtRatio(r.cost_vs_full),
      fmtRatio(r.cost_vs_plain),
      yieldCell,
      escCell,
      lvr,
      r.prepared_at.join(', ') || 'n/a',
    ].join(' | ')} |`);
  }
  return [
    ...lines,
    '',
    'Medians over valid runs; G and R are counts over valid runs. Wall clock is the implement process span.',
    'Review yield sums reviewed tasks across runs; (n) is findings_unrecorded. Plain runs no review, so its',
    'yield, escalation and lite-vs-reviewed cells are n/a. Informational only.',
  ].join('\n');
}
