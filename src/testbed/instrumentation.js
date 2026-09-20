/**
 * PRISM latency instrumentation — SRS NFR-01, NFR-02; VRM NFR-01 / NFR-02 rows;
 * PLAN Phase 4 risk 1 ("instrumentation lands with the renderer, not after")
 * (P4-T2).
 *
 * Two budgets, measured end to end and never inferred:
 *
 *   NFR-01  token emitted -> guide redrawn, 95th percentile <= 50 ms, over 100
 *           scripted emissions. Pruning must read as instantaneous or the guide
 *           lags the stroke it is explaining.
 *   NFR-02  button released -> command executed <= 100 ms, on every gesture, and
 *           mean per-pointer-event processing <= 8 ms over any stroke, so
 *           capture never starves a frame.
 *
 * ALWAYS ON, AND CHEAP (the task's rule, and the honest one)
 *
 * There is no `enabled` option, no debug flag and no sampling gate: an
 * instrument someone forgets to switch on during the study measures nothing,
 * and a study with no latency record cannot report NFR-01 or NFR-02 at all.
 * Unknown options are ignored rather than obeyed, so `{ enabled: false }`
 * cannot silence it by accident.
 *
 * Cheap is a property of the storage, not of a switch. Each sample costs one
 * store into a preallocated `Float64Array` ring plus four scalar updates —
 * constant time, zero allocation, bounded memory. Percentiles are computed only
 * when someone asks for a report, off the hot path. The all-time count, sum,
 * min and max never drop a sample even when the ring wraps; percentiles are
 * taken over the retained window, and `dropped` reports how many samples fell
 * out of it, so a reader can see when that distinction starts to matter. With
 * the default capacity a whole session's tokens and gestures fit, so in
 * practice nothing is dropped and the percentiles are exact.
 *
 * WHERE IT WRITES
 *
 * Into the existing structured log — `createEventLog()` from the engine's
 * trigger controller, the same log type the controller and the engine already
 * record into. Pass the session's log in (`log`) and latency entries land
 * beside `token`, `match` and `execute`; pass nothing and the instrument owns a
 * private one. One entry per emitted token and per execution; per-pointer-event
 * costs are accumulated and written once per stroke, because one entry per
 * pointer sample would be the very frame pressure NFR-02 exists to bound.
 *
 * Pure data: no DOM, no network, no PII — the entries carry timings, a command
 * id and a context name (NFR-07).
 */

import { createEventLog, defaultNow } from '../engine/trigger-controller.js';

// --- the budgets (SRS NFR-01, NFR-02) ---------------------------------------

/** NFR-01: the guide must be redrawn within this of each token emission. */
export const GUIDE_UPDATE_BUDGET_MS = 50;
/** NFR-01 is a percentile, not a maximum: the 95th must sit inside the budget. */
export const GUIDE_UPDATE_PERCENTILE = 95;
/** VRM NFR-01 procedure: the distribution is taken over 100 scripted emissions. */
export const GUIDE_UPDATE_SAMPLE_TARGET = 100;

/** NFR-02: release to execution, on every gesture — a maximum, not a mean. */
export const EXECUTION_BUDGET_MS = 100;
/** NFR-02: mean per-pointer-event processing cost, over any stroke. */
export const EVENT_MEAN_BUDGET_MS = 8;
/** VRM NFR-02 procedure: 50 scripted gestures. */
export const GESTURE_SAMPLE_TARGET = 50;

// --- structured-log entry types ---------------------------------------------

/** One emitted token's token-to-render latency (NFR-01). */
export const LOG_GUIDE_UPDATE = 'guide-update';
/** One gesture's release-to-execution latency (NFR-02). */
export const LOG_EXECUTION = 'execution-latency';
/** One stroke's per-pointer-event cost summary (NFR-02). */
export const LOG_STROKE_COST = 'stroke-cost';

/** How many samples of each metric the rings retain. */
export const DEFAULT_SAMPLE_CAPACITY = 4096;

// --- pure statistics --------------------------------------------------------

/**
 * The `p`th percentile by the nearest-rank method: the smallest value at or
 * below which at least `p`% of the samples fall. Nearest rank is used rather
 * than an interpolating definition because it never invents a value the run did
 * not produce — with 100 samples, the 95th percentile is the 95th smallest.
 *
 * @param {ReadonlyArray<number>} values the samples, in any order
 * @param {number} p the percentile, 0–100
 * @returns {number | null} the percentile, or null when there are no samples
 */
export function percentile(values, p) {
  if (!Array.isArray(values) && !ArrayBuffer.isView(values)) {
    throw new TypeError('percentile: values must be an array of numbers');
  }
  if (!Number.isFinite(p) || p < 0 || p > 100) {
    throw new TypeError('percentile: p must be a number between 0 and 100');
  }
  const sorted = Array.from(values).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const rank = Math.ceil((p / 100) * sorted.length);
  const index = Math.min(sorted.length - 1, Math.max(0, rank - 1));
  return sorted[index];
}

/**
 * Describe a set of latency samples against a budget. Reports both readings a
 * requirement can need: `p95Ms` for NFR-01's percentile and `maxMs` /
 * `overBudget` for NFR-02's "in all cases".
 *
 * @param {ReadonlyArray<number>} values the samples, in ms
 * @param {number} [budgetMs] the budget to compare against
 * @returns {object} the frozen description
 */
export function describeSamples(values, budgetMs = Infinity) {
  const list = Array.from(values);
  const count = list.length;
  if (count === 0) {
    return Object.freeze({
      count: 0,
      minMs: null,
      meanMs: null,
      maxMs: null,
      p50Ms: null,
      p95Ms: null,
      p99Ms: null,
      budgetMs,
      overBudget: 0,
      withinBudget: false,
    });
  }
  let total = 0;
  let min = Infinity;
  let max = -Infinity;
  let over = 0;
  for (const value of list) {
    total += value;
    if (value < min) min = value;
    if (value > max) max = value;
    if (value > budgetMs) over += 1;
  }
  return Object.freeze({
    count,
    minMs: min,
    meanMs: total / count,
    maxMs: max,
    p50Ms: percentile(list, 50),
    p95Ms: percentile(list, GUIDE_UPDATE_PERCENTILE),
    p99Ms: percentile(list, 99),
    budgetMs,
    overBudget: over,
    withinBudget: over === 0,
  });
}

/**
 * A fixed-capacity sample ring: one `Float64Array` store per push, no
 * allocation, no growth. All-time count, sum, min and max are kept alongside,
 * so a wrapped ring still reports the true totals.
 *
 * @param {number} capacity how many samples to retain
 * @returns {object} the ring
 */
function createSampleRing(capacity) {
  const values = new Float64Array(capacity);
  let write = 0;
  let size = 0;
  let count = 0;
  let total = 0;
  let min = Infinity;
  let max = -Infinity;
  let dropped = 0;

  /**
   * @returns {number[]} the retained samples, oldest first
   */
  function retained() {
    const out = new Array(size);
    const start = size === capacity ? write : 0;
    for (let index = 0; index < size; index += 1) {
      out[index] = values[(start + index) % capacity];
    }
    return out;
  }

  return {
    /**
     * @param {number} value the sample, in ms
     * @returns {void}
     */
    push(value) {
      values[write] = value;
      write = write + 1 === capacity ? 0 : write + 1;
      if (size < capacity) size += 1;
      else dropped += 1;
      count += 1;
      total += value;
      if (value < min) min = value;
      if (value > max) max = value;
    },
    /** @returns {number} how many samples have ever been pushed */
    count: () => count,
    /** @returns {number} how many fell out of the retained window */
    dropped: () => dropped,
    /** @returns {number[]} the retained samples, oldest first */
    retained,
    /**
     * @param {number} budgetMs the budget to compare against
     * @returns {object} the frozen description, all-time totals included
     */
    describe(budgetMs) {
      const described = describeSamples(retained(), budgetMs);
      return Object.freeze({
        ...described,
        count,
        dropped,
        allTimeMeanMs: count === 0 ? null : total / count,
        allTimeMinMs: count === 0 ? null : min,
        allTimeMaxMs: count === 0 ? null : max,
      });
    },
    /** Forget every sample. */
    clear() {
      write = 0;
      size = 0;
      count = 0;
      total = 0;
      min = Infinity;
      max = -Infinity;
      dropped = 0;
    },
  };
}

/**
 * @param {number | null} value a millisecond figure
 * @returns {string} it, to three decimals, or `n/a`
 */
function ms(value) {
  return value === null || !Number.isFinite(value) ? 'n/a' : value.toFixed(3);
}

// --- the instrument ---------------------------------------------------------

/**
 * Create the always-on latency instrument.
 *
 * @param {object} [options]
 * @param {object} [options.log] a structured log from `createEventLog()`; one is
 *   created when the caller passes none
 * @param {number} [options.capacity=DEFAULT_SAMPLE_CAPACITY] samples retained
 *   per metric
 * @param {() => number} [options.now=defaultNow] injectable clock; must be the
 *   clock whose timestamps the callers pass in
 * @returns {object} the frozen instrument
 */
export function createInstrumentation(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const { log, capacity = DEFAULT_SAMPLE_CAPACITY, now = defaultNow } = settings;

  if (typeof now !== 'function') {
    throw new TypeError('createInstrumentation: now must be a function');
  }
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new TypeError('createInstrumentation: capacity must be a positive integer');
  }
  if (log !== undefined && (log === null || typeof log.record !== 'function')) {
    throw new TypeError('createInstrumentation: log must be a structured log with record()');
  }

  const sink = log ?? createEventLog({ now });

  const guideUpdates = createSampleRing(capacity);
  const executions = createSampleRing(capacity);
  const events = createSampleRing(capacity);
  const strokeMeans = createSampleRing(capacity);

  /** Per-stroke accumulators: scalars, so a stroke costs no allocation. */
  let strokeOpen = false;
  let strokeEventCount = 0;
  let strokeEventTotal = 0;
  let strokeEventMax = 0;
  let strokeStartedAt = null;
  let strokesRecorded = 0;
  let worstStrokeMeanMs = null;

  /**
   * @param {unknown} value candidate timestamp
   * @param {string} name the field name, for the error message
   * @returns {number} the timestamp
   */
  function requireTimestamp(value, name) {
    if (!Number.isFinite(value)) {
      throw new TypeError(`instrumentation: ${name} must be a finite timestamp in ms`);
    }
    return value;
  }

  /**
   * The verdict on both rows, computed by each requirement's own rule: NFR-01
   * on the 95th percentile, NFR-02 on the worst case and on the worst
   * per-stroke mean. `sufficient` says whether the VRM's sample size was
   * actually reached — a passing verdict over 12 emissions is not the row.
   *
   * @returns {object} the frozen report
   */
  function report() {
    const guide = guideUpdates.describe(GUIDE_UPDATE_BUDGET_MS);
    const execution = executions.describe(EXECUTION_BUDGET_MS);
    const event = events.describe(EVENT_MEAN_BUDGET_MS);
    const strokes = strokeMeans.describe(EVENT_MEAN_BUDGET_MS);

    const nfr01 = Object.freeze({
      requirement: 'NFR-01',
      metric: 'token emission to guide redraw',
      rule: `${GUIDE_UPDATE_PERCENTILE}th percentile <= ${GUIDE_UPDATE_BUDGET_MS} ms`,
      samples: guide.count,
      targetSamples: GUIDE_UPDATE_SAMPLE_TARGET,
      sufficient: guide.count >= GUIDE_UPDATE_SAMPLE_TARGET,
      distribution: guide,
      pass: guide.count > 0 && guide.p95Ms !== null && guide.p95Ms <= GUIDE_UPDATE_BUDGET_MS,
    });

    const nfr02 = Object.freeze({
      requirement: 'NFR-02',
      metric: 'release to execution, and per-pointer-event cost',
      rule:
        `every execution <= ${EXECUTION_BUDGET_MS} ms; ` +
        `mean per-event cost <= ${EVENT_MEAN_BUDGET_MS} ms over any stroke`,
      samples: execution.count,
      targetSamples: GESTURE_SAMPLE_TARGET,
      sufficient: execution.count >= GESTURE_SAMPLE_TARGET,
      execution,
      event,
      strokes: Object.freeze({ ...strokes, recorded: strokesRecorded, worstStrokeMeanMs }),
      pass:
        execution.count > 0 &&
        execution.overBudget === 0 &&
        event.count > 0 &&
        event.meanMs !== null &&
        event.meanMs <= EVENT_MEAN_BUDGET_MS &&
        (worstStrokeMeanMs === null || worstStrokeMeanMs <= EVENT_MEAN_BUDGET_MS),
    });

    return Object.freeze({
      generatedAt: now(),
      logEntries: sink.count(),
      nfr01,
      nfr02,
      pass: nfr01.pass && nfr02.pass,
    });
  }

  /**
   * The report as lines of text — the numbers a verification note pastes.
   *
   * @returns {string[]} one line per measured row
   */
  function formatReport() {
    const summary = report();
    const guide = summary.nfr01.distribution;
    const execution = summary.nfr02.execution;
    const event = summary.nfr02.event;
    const verdict = (ok, sufficient) =>
      `${ok ? 'PASS' : 'FAIL'}${sufficient ? '' : ' (under-sampled)'}`;
    return [
      `NFR-01 guide update  n=${guide.count}` +
        `  min=${ms(guide.minMs)}  p50=${ms(guide.p50Ms)}  p95=${ms(guide.p95Ms)}` +
        `  p99=${ms(guide.p99Ms)}  max=${ms(guide.maxMs)}  mean=${ms(guide.meanMs)}` +
        `  budget=${GUIDE_UPDATE_BUDGET_MS} ms  over=${guide.overBudget}` +
        `  ${verdict(summary.nfr01.pass, summary.nfr01.sufficient)}`,
      `NFR-02 execution     n=${execution.count}` +
        `  min=${ms(execution.minMs)}  mean=${ms(execution.meanMs)}` +
        `  p95=${ms(execution.p95Ms)}  max=${ms(execution.maxMs)}` +
        `  budget=${EXECUTION_BUDGET_MS} ms  over=${execution.overBudget}` +
        `  ${verdict(execution.count > 0 && execution.overBudget === 0, summary.nfr02.sufficient)}`,
      `NFR-02 per event     n=${event.count}` +
        `  mean=${ms(event.meanMs)}  p95=${ms(event.p95Ms)}  max=${ms(event.maxMs)}` +
        `  worst stroke mean=${ms(summary.nfr02.strokes.worstStrokeMeanMs)}` +
        `  strokes=${summary.nfr02.strokes.recorded}` +
        `  budget=${EVENT_MEAN_BUDGET_MS} ms` +
        `  ${verdict(summary.nfr02.pass, true)}`,
    ];
  }

  return Object.freeze({
    /** @returns {object} the structured log being written into */
    getLog: () => sink,

    /** @returns {object[]} a copy of the log's entries */
    getLogEntries: () => sink.entries(),

    /**
     * @param {string} type an entry type
     * @returns {object[]} the entries of that type
     */
    getLogEntriesByType: (type) => sink.byType(type),

    /**
     * NFR-01: one emitted token, from emission to the guide being redrawn.
     * Called by the pruner on every token, with no flag in the way.
     *
     * @param {object} detail
     * @param {number} detail.emittedAt when the token was emitted
     * @param {number} [detail.renderedAt=now()] when the redraw finished
     * @param {string} [detail.token] the token, for the log entry
     * @param {string} [detail.context] the active context
     * @param {ReadonlyArray<string>} [detail.prefix] the new prefix
     * @param {number} [detail.remaining] how many entries survived
     * @param {number} [detail.removed] how many entries were removed
     * @param {boolean} [detail.cacheHit] whether the layout was pre-laid-out
     * @returns {object} `{ latencyMs, budgetMs, withinBudget }`, frozen
     */
    recordGuideUpdate(detail = {}) {
      const source = detail === null || typeof detail !== 'object' ? {} : detail;
      const emittedAt = requireTimestamp(source.emittedAt, 'emittedAt');
      const renderedAt = Number.isFinite(source.renderedAt) ? source.renderedAt : now();
      const latencyMs = renderedAt - emittedAt;
      guideUpdates.push(latencyMs);
      const withinBudget = latencyMs <= GUIDE_UPDATE_BUDGET_MS;
      sink.record(LOG_GUIDE_UPDATE, {
        latencyMs,
        emittedAt,
        renderedAt,
        token: source.token ?? null,
        context: source.context ?? null,
        prefix: source.prefix === undefined ? null : [...source.prefix].join(','),
        remaining: source.remaining ?? null,
        removed: source.removed ?? null,
        cacheHit: source.cacheHit === true,
        budgetMs: GUIDE_UPDATE_BUDGET_MS,
        withinBudget,
      });
      return Object.freeze({ latencyMs, budgetMs: GUIDE_UPDATE_BUDGET_MS, withinBudget });
    },

    /**
     * NFR-02, first half: one gesture, from secondary-button release to the
     * command having executed.
     *
     * @param {object} detail
     * @param {number} detail.releasedAt when the button came up
     * @param {number} [detail.executedAt=now()] when the command had run
     * @param {unknown} [detail.command] the command id, for the log entry
     * @param {string} [detail.context] the stroke's context
     * @returns {object} `{ latencyMs, budgetMs, withinBudget }`, frozen
     */
    recordExecution(detail = {}) {
      const source = detail === null || typeof detail !== 'object' ? {} : detail;
      const releasedAt = requireTimestamp(source.releasedAt, 'releasedAt');
      const executedAt = Number.isFinite(source.executedAt) ? source.executedAt : now();
      const latencyMs = executedAt - releasedAt;
      executions.push(latencyMs);
      const withinBudget = latencyMs <= EXECUTION_BUDGET_MS;
      sink.record(LOG_EXECUTION, {
        latencyMs,
        releasedAt,
        executedAt,
        command: source.command ?? null,
        context: source.context ?? null,
        budgetMs: EXECUTION_BUDGET_MS,
        withinBudget,
      });
      return Object.freeze({ latencyMs, budgetMs: EXECUTION_BUDGET_MS, withinBudget });
    },

    /**
     * Open a stroke's per-event accounting (NFR-02's "over any stroke").
     *
     * @param {{at?: number}} [detail] when the stroke began
     * @returns {void}
     */
    beginStroke(detail = {}) {
      const source = detail === null || typeof detail !== 'object' ? {} : detail;
      strokeOpen = true;
      strokeEventCount = 0;
      strokeEventTotal = 0;
      strokeEventMax = 0;
      strokeStartedAt = Number.isFinite(source.at) ? source.at : now();
    },

    /**
     * Start timing one pointer event. Pair it with `endEvent`.
     *
     * @returns {number} the start timestamp
     */
    beginEvent: () => now(),

    /**
     * Finish timing one pointer event and fold its cost into the open stroke.
     * No log entry is written per event on purpose: one structured-log record
     * per pointer sample would itself be the frame pressure NFR-02 bounds. The
     * stroke's summary carries the count, mean and worst case.
     *
     * @param {number} startedAt the value `beginEvent` returned
     * @param {number} [endedAt=now()] when handling finished
     * @returns {number} the cost of that event, in ms
     */
    endEvent(startedAt, endedAt) {
      const start = requireTimestamp(startedAt, 'startedAt');
      const end = Number.isFinite(endedAt) ? endedAt : now();
      const costMs = end - start;
      events.push(costMs);
      if (strokeOpen) {
        strokeEventCount += 1;
        strokeEventTotal += costMs;
        if (costMs > strokeEventMax) strokeEventMax = costMs;
      }
      return costMs;
    },

    /**
     * Close the stroke and write its one per-event summary entry.
     *
     * @param {{at?: number, context?: string}} [detail] when it ended
     * @returns {object} `{ events, meanMs, maxMs, withinBudget }`, frozen
     */
    endStroke(detail = {}) {
      const source = detail === null || typeof detail !== 'object' ? {} : detail;
      const endedAt = Number.isFinite(source.at) ? source.at : now();
      const count = strokeEventCount;
      const meanMs = count === 0 ? null : strokeEventTotal / count;
      const withinBudget = meanMs === null || meanMs <= EVENT_MEAN_BUDGET_MS;
      if (count > 0) {
        strokeMeans.push(meanMs);
        strokesRecorded += 1;
        if (worstStrokeMeanMs === null || meanMs > worstStrokeMeanMs) worstStrokeMeanMs = meanMs;
      }
      sink.record(LOG_STROKE_COST, {
        events: count,
        meanMs,
        maxMs: count === 0 ? null : strokeEventMax,
        startedAt: strokeStartedAt,
        endedAt,
        context: source.context ?? null,
        budgetMs: EVENT_MEAN_BUDGET_MS,
        withinBudget,
      });
      strokeOpen = false;
      strokeEventCount = 0;
      strokeEventTotal = 0;
      strokeEventMax = 0;
      strokeStartedAt = null;
      return Object.freeze({
        events: count,
        meanMs,
        maxMs: count === 0 ? null : strokeEventMax,
        budgetMs: EVENT_MEAN_BUDGET_MS,
        withinBudget,
      });
    },

    /** @returns {object} NFR-01's distribution, frozen */
    getGuideUpdateStats: () => guideUpdates.describe(GUIDE_UPDATE_BUDGET_MS),

    /** @returns {object} NFR-02's release-to-execution distribution, frozen */
    getExecutionStats: () => executions.describe(EXECUTION_BUDGET_MS),

    /** @returns {object} NFR-02's per-pointer-event distribution, frozen */
    getEventStats: () => events.describe(EVENT_MEAN_BUDGET_MS),

    /** @returns {object} the per-stroke event-cost means, frozen */
    getStrokeStats: () => strokeMeans.describe(EVENT_MEAN_BUDGET_MS),

    /** @returns {object} the frozen NFR-01 / NFR-02 report */
    getReport: report,

    /** @returns {string[]} the report as lines of text, one per measured row */
    formatReport,

    /** Forget every sample and every per-stroke accumulator. The log is kept. */
    reset() {
      guideUpdates.clear();
      executions.clear();
      events.clear();
      strokeMeans.clear();
      strokeOpen = false;
      strokeEventCount = 0;
      strokeEventTotal = 0;
      strokeEventMax = 0;
      strokeStartedAt = null;
      strokesRecorded = 0;
      worstStrokeMeanMs = null;
    },
  });
}
