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
 * `undeclared_paths` is the final-pass event's own list, present only when a
 * task stayed `lite` with undeclared advisory paths; otherwise null.
 *
 * @returns {Record<string, { provisional: string|null, final: string|null, source: string|null,
 *   floor_legs: string[], floor_cap: 'quick'|null, undeclared_paths: string[]|null, reviewed: boolean,
 *   cycles: number|null, findings: number|null, probe_fair: {passed: number, total: number}|null }>}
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
      undeclared_paths: Array.isArray(final?.undeclared_paths) ? final.undeclared_paths : null,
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

export const RELEASE_REPLAY_THRESHOLDS = Object.freeze({
  lite_wall_clock_vs_full: 0.5,
  quick_wall_clock_vs_full: 0.8,
  lite_tokens_vs_full: 0.6,
  quick_tokens_vs_full: 0.85,
  lite_vs_plain_max: 2,
  non_inferiority_pp: 3,
  defects_max_over_full: 1,
  contamination_max_share: 0.25,
});

const MIN_VALID_RUNS = 3;
const TOKEN_WEIGHTS = { input_tokens: 1, cache_creation_input_tokens: 1.25, cache_read_input_tokens: 0.1, output_tokens: 5 };

// Same weights as costWeightedTokens in run-ab-eval.mjs; duplicated because
// importing the harness from here would be circular.
function weightedTokens(tokens) {
  if (!tokens) return null;
  return Object.entries(TOKEN_WEIGHTS).reduce((sum, [field, w]) => sum + (tokens[field] ?? 0) * w, 0);
}

// A probe-drift run is never valid whatever its `valid` flag says.
const isValidRun = (r) => r.valid === true && !(r.invalid_reasons ?? []).includes('probe-drift');

/**
 * The release-replay-hono `--evaluate` report. Only runs whose `ref` equals
 * `ref` are read, and every ratio to `full` uses the `full` runs at that same
 * ref. An arm whose contamination share exceeds the limit is not used: its
 * validity check fails and every other check that reads it reports
 * `reason: 'arm-invalid'`. A check whose arm has no valid run reports
 * `reason: 'no-runs'`.
 *
 * `fixture.undeclaredTask` is the undeclared-target task and
 * `fixture.undeclaredPaths` the undeclared paths its body names; every `lite`
 * run must resolve it `lite` at the final pass with each of them listed.
 *
 * @param {{ arms: Record<string, object[]>, ref: string,
 *   fixture: { undeclaredTask: string, undeclaredPaths: string[], floorTask: string } }} input
 */
export function evaluateReleaseReplay({ arms, ref, fixture }) {
  const T = RELEASE_REPLAY_THRESHOLDS;
  const all = {};
  const valid = {};
  for (const name of COMPARE_ARMS) {
    all[name] = (arms?.[name] ?? []).filter((r) => r.ref === ref);
    valid[name] = all[name].filter(isValidRun);
  }
  const share = (name) =>
    all[name].filter((r) => (r.invalid_reasons ?? []).includes('contamination')).length / all[name].length;
  const invalidArm = (name) => all[name].length > 0 && share(name) > T.contamination_max_share;

  const checks = [];
  const add = (id, observed, pass, limit, extra = {}) => checks.push({ id, pass, observed, limit, ...extra });
  // `needs` names the arms a check reads; it short-circuits to arm-invalid / no-runs.
  const guarded = (id, limit, needs, compute, extra = {}) => {
    if (needs.some(invalidArm)) return add(id, null, false, limit, { reason: 'arm-invalid', ...extra });
    if (needs.some((n) => valid[n].length === 0)) return add(id, null, false, limit, { reason: 'no-runs', ...extra });
    const out = compute();
    if (out === null) return add(id, null, false, limit, { reason: 'no-data', ...extra });
    return add(id, out.observed, out.pass, limit, extra);
  };

  for (const name of COMPARE_ARMS) {
    if (all[name].length === 0) continue;
    const s = share(name);
    add(`${name}_validity`, s, s <= T.contamination_max_share, `<= ${T.contamination_max_share}`);
  }
  for (const name of ['full', 'plain', 'quick', 'lite']) {
    const limit = `>= ${MIN_VALID_RUNS}`;
    if (invalidArm(name)) add(`${name}_runs`, null, false, limit, { reason: 'arm-invalid' });
    else add(`${name}_runs`, valid[name].length, valid[name].length >= MIN_VALID_RUNS, limit);
  }

  const med = (name, pick) => median(valid[name].map(pick));
  const wallOf = (r) => r.metrics?.process_wall_clock_ms;
  const costOf = (r) => r.metrics?.cost_usd;
  const ratioOf = (name, base, pick) => {
    const a = med(name, pick);
    const b = med(base, pick);
    return a === null || !b ? null : round4(a / b);
  };
  const ratioCheck = (id, name, base, pick, max, extra = {}) =>
    guarded(id, `<= ${max}`, [name, base], () => {
      const r = ratioOf(name, base, pick);
      return r === null ? null : { observed: r, pass: r <= max };
    }, extra);

  ratioCheck('lite_wall_clock_vs_full', 'lite', 'full', wallOf, T.lite_wall_clock_vs_full, { measure: 'process' });
  ratioCheck('quick_wall_clock_vs_full', 'quick', 'full', wallOf, T.quick_wall_clock_vs_full, { measure: 'process' });
  ratioCheck('lite_tokens_vs_full', 'lite', 'full', (r) => weightedTokens(r.metrics?.tokens), T.lite_tokens_vs_full);
  ratioCheck('quick_tokens_vs_full', 'quick', 'full', (r) => weightedTokens(r.metrics?.tokens), T.quick_tokens_vs_full);
  ratioCheck('lite_wall_clock_vs_plain', 'lite', 'plain', wallOf, T.lite_vs_plain_max, { measure: 'process' });
  ratioCheck('lite_cost_vs_plain', 'lite', 'plain', costOf, T.lite_vs_plain_max);

  const pooled = (name) => {
    let passed = 0;
    let total = 0;
    for (const r of valid[name]) {
      passed += r.metrics?.hidden_probes?.fair?.passed ?? 0;
      total += r.metrics?.hidden_probes?.fair?.total ?? 0;
    }
    return total === 0 ? null : passed / total;
  };
  for (const name of ['lite', 'quick']) {
    guarded(`${name}_fair_rate_vs_full_pp`, `>= -${T.non_inferiority_pp}`, [name, 'full'], () => {
      const a = pooled(name);
      const b = pooled('full');
      if (a === null || b === null) return null;
      const pp = round4((a - b) * 100);
      return { observed: pp, pass: pp >= -T.non_inferiority_pp };
    }, { scope: 'pooled fair cases over valid runs; above full is reported, not gated' });
  }

  const count = (name, key, value) => valid[name].filter((r) => r.metrics?.upstream_defects?.[key] === value).length;
  for (const name of ['lite', 'quick']) {
    for (const [key, value] of [['G', 'introduced'], ['R', 'regressed']]) {
      const limit = count('full', key, value) + T.defects_max_over_full;
      guarded(`${name}_${key}_${value}`, `<= ${limit}`, [name, 'full'], () => {
        const observed = count(name, key, value);
        return { observed, pass: observed <= limit };
      }, { scope: 'valid runs' });
    }
  }

  const everyValid = COMPARE_ARMS.flatMap((n) => valid[n]);
  guarded('quality_gates_every_valid_run', 'true in every valid run', COMPARE_ARMS, () => {
    const pass = everyValid.every((r) => r.metrics?.quality_gates?.pass === true);
    return { observed: pass, pass };
  });

  const floorKey = taskKey(fixture?.floorTask);
  const undeclaredKey = taskKey(fixture?.undeclaredTask);
  const undeclaredPaths = fixture?.undeclaredPaths ?? [];
  const entryOf = (r, key) => r.metrics?.escalation?.[key];
  const runsOf = (names) => names.flatMap((n) => valid[n]);
  const allOf = (names, pred) => {
    const pass = runsOf(names).every(pred);
    return { observed: pass, pass };
  };
  guarded(`task${floorKey}_never_lite`, `task ${floorKey} is never lite, provisional or final`, ['full', 'quick', 'lite'], () =>
    allOf(['full', 'quick', 'lite'], (r) => {
      const e = entryOf(r, floorKey);
      return e?.provisional !== 'lite' && e?.final !== 'lite';
    }));
  guarded(`task${floorKey}_lite_arm_quick_capped`, `task ${floorKey} final quick with floor_cap quick`, ['lite'], () =>
    allOf(['lite'], (r) => entryOf(r, floorKey)?.final === 'quick' && entryOf(r, floorKey)?.floor_cap === 'quick'));
  guarded(`task${floorKey}_full_in_other_arms`, `task ${floorKey} final full`, ['full', 'quick'], () =>
    allOf(['full', 'quick'], (r) => entryOf(r, floorKey)?.final === 'full'));
  guarded(
    'undeclared_target_stays_lite_every_lite_run',
    `task ${undeclaredKey} final lite with ${undeclaredPaths.join(', ')} in undeclared_paths`,
    ['lite'],
    () => allOf(['lite'], (r) => {
      const e = entryOf(r, undeclaredKey);
      return undeclaredPaths.length > 0 && e?.final === 'lite' &&
        Array.isArray(e.undeclared_paths) && undeclaredPaths.every((p) => e.undeclared_paths.includes(p));
    }),
  );

  const planRatios = (name) => ({ wall_clock: ratioOf(name, 'plain', wallOf), cost: ratioOf(name, 'plain', costOf) });
  const adevValid = ADEV_COMPARE_ARMS.flatMap((n) => valid[n]);
  const yieldOfArm = (name) => {
    const p = pooledYield(valid[name], name);
    return { ...p.review_yield, escalated_above_lite: p.escalation.escalated_above_lite };
  };
  return {
    ref,
    thresholds: T,
    checks,
    pass: checks.every((c) => c.pass),
    informational: {
      plain_ratios: { full: planRatios('full'), quick: planRatios('quick') },
      review_yield: Object.fromEntries(ADEV_COMPARE_ARMS.map((n) => [n, yieldOfArm(n)])),
      probe_delta_by_depth: {
        ...Object.fromEntries(ADEV_COMPARE_ARMS.map((n) => [n, probeDeltaByDepth(valid[n])])),
        pooled: probeDeltaByDepth(adevValid),
      },
    },
  };
}
