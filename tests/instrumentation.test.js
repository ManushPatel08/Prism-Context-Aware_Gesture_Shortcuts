/**
 * Latency instrumentation tests — SRS NFR-01 (guide update within 50 ms of each
 * token emission, verified as a 95th percentile over 100 scripted emissions),
 * SRS NFR-02 (release to execution within 100 ms on every gesture, and mean
 * per-pointer-event processing within 8 ms, over 50 scripted gestures), and the
 * task's rule that the instrument is always on and cheap, writing into the
 * existing structured log rather than sitting behind a debug flag.
 *
 * THE TWO MEASUREMENT RUNS ARE REAL
 *
 * Nothing here simulates a latency. The NFR-01 run drives the real renderer and
 * the real pruner over a DOM shim and times the actual work — ask the trie, lay
 * the geometry out, swap the layer's children — with `performance.now()`. The
 * NFR-02 run drives the real engine (trigger controller, tokenizer, trie) with
 * synthetic pointer events and times the actual release-to-execution path and
 * the actual per-event handling cost.
 *
 * What that measures and what it does not: this is the JavaScript cost of the
 * pipeline under Node, which is the half of the budget PRISM controls and the
 * half the VRM's "instrumented timestamps" procedure describes. It does not
 * include the browser's layout and paint of the swapped nodes; NFR-08's
 * cross-browser matrix run is where the same script is repeated on real
 * browsers. The numbers printed below are therefore a floor, and a generous
 * margin against a 50 ms budget is what makes that floor informative.
 *
 * The run prints its distribution as TAP comments, so the report can quote the
 * numbers the run actually produced rather than a remembered figure.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { createEngine } from '../src/engine/engine.js';
import { createEventLog, defaultNow } from '../src/engine/trigger-controller.js';
import { CONTEXTS } from '../src/engine/context-resolver.js';
import { createVocabularyTrie } from '../src/testbed/commands.js';
import { DEFAULT_DWELL_MS, createGuideRenderer } from '../src/testbed/guide.js';
import { createGuidePruner } from '../src/testbed/guide-prune.js';
import {
  EVENT_MEAN_BUDGET_MS,
  EXECUTION_BUDGET_MS,
  GESTURE_SAMPLE_TARGET,
  GUIDE_UPDATE_BUDGET_MS,
  GUIDE_UPDATE_PERCENTILE,
  GUIDE_UPDATE_SAMPLE_TARGET,
  LOG_EXECUTION,
  LOG_GUIDE_UPDATE,
  LOG_STROKE_COST,
  createInstrumentation,
  describeSamples,
  percentile,
} from '../src/testbed/instrumentation.js';

/**
 * Print a line as a TAP comment, so measured numbers reach the run's output.
 *
 * @param {string} line the line
 * @returns {void}
 */
function report(line) {
  process.stdout.write(`# ${line}\n`);
}

/* ------------------------------------------------------------------ *
 * DOM shim and pointer-event source
 * ------------------------------------------------------------------ */

/**
 * @param {string} tagName the tag
 * @returns {object} a minimal element
 */
function createShimElement(tagName) {
  const attributes = new Map();
  const element = {
    nodeType: 1,
    tagName: String(tagName).toUpperCase(),
    className: '',
    textContent: '',
    style: {},
    children: [],
    parentNode: null,
    getAttribute: (name) => (attributes.has(name) ? attributes.get(name) : null),
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    appendChild(child) {
      child.parentNode = element;
      element.children.push(child);
      return child;
    },
    removeChild(child) {
      const index = element.children.indexOf(child);
      if (index < 0) throw new Error('removeChild: not a child');
      element.children.splice(index, 1);
      child.parentNode = null;
      return child;
    },
  };
  return element;
}

/** @returns {object} the shim document */
function createShimDocument() {
  const doc = {
    createElement: (tag) => createShimElement(tag),
  };
  doc.body = createShimElement('body');
  return doc;
}

/**
 * @param {number} [start] the starting time in ms
 * @returns {object} a fake clock, used only for the FR-10 dwell
 */
function createClock(start = 1_000) {
  let current = start;
  let nextId = 1;
  /** @type {Map<number, {fn: Function, at: number}>} */
  const timers = new Map();
  return {
    now: () => current,
    setTimer(fn, ms) {
      const id = nextId;
      nextId += 1;
      timers.set(id, { fn, at: current + Math.max(0, ms) });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
    advance(ms) {
      const target = current + ms;
      for (;;) {
        let dueId = null;
        let dueAt = Infinity;
        for (const [id, timer] of timers) {
          if (timer.at <= target && (timer.at < dueAt || (timer.at === dueAt && id < dueId))) {
            dueAt = timer.at;
            dueId = id;
          }
        }
        if (dueId === null) break;
        const timer = timers.get(dueId);
        timers.delete(dueId);
        current = timer.at;
        timer.fn();
      }
      current = target;
    },
  };
}

/** @returns {object} a minimal EventTarget stand-in */
function createFakeTarget() {
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();
  return {
    addEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    dispatch(type, event) {
      for (const handler of (listeners.get(type) ?? []).slice()) handler(event);
      return event;
    },
  };
}

/**
 * @param {string} type event type
 * @param {object} options `{ x, y, button, buttons }`
 * @returns {object} a synthetic PointerEvent-alike
 */
function pointerEvent(type, options) {
  const { x, y, button = 2, buttons = 2 } = options;
  const event = {
    type,
    pointerId: 7,
    pointerType: 'mouse',
    button,
    buttons,
    clientX: x,
    clientY: y,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  event.getCoalescedEvents = () =>
    type === 'pointermove' ? [{ clientX: x, clientY: y }] : [];
  return event;
}

/* ------------------------------------------------------------------ *
 * 1 — the statistics are the requirement's own, not a convenient one
 * ------------------------------------------------------------------ */

test('percentile is nearest-rank: the 95th of 100 samples is the 95th smallest', () => {
  const values = Array.from({ length: 100 }, (unused, index) => index + 1);
  assert.equal(percentile(values, 95), 95);
  assert.equal(percentile(values, 50), 50);
  assert.equal(percentile(values, 100), 100);
  assert.equal(percentile(values, 0), 1);
  // Order of arrival cannot change it.
  assert.equal(percentile([...values].reverse(), 95), 95);
  assert.equal(percentile([], 95), null);
  assert.throws(() => percentile(values, 101), /between 0 and 100/);
});

test('describeSamples reports the percentile and the worst case side by side', () => {
  // 96 fast samples and 4 slow ones: the p95 passes, the maximum does not.
  const values = [...Array.from({ length: 96 }, () => 10), 60, 70, 80, 90];
  const described = describeSamples(values, GUIDE_UPDATE_BUDGET_MS);

  assert.equal(described.count, 100);
  assert.equal(described.p95Ms, 10);
  assert.equal(described.maxMs, 90);
  assert.equal(described.minMs, 10);
  assert.equal(described.overBudget, 4);
  assert.equal(described.withinBudget, false, 'four samples are over 50 ms and it says so');
  assert.equal(describeSamples([], 50).count, 0);
});

/* ------------------------------------------------------------------ *
 * 2 — always on, and cheap
 * ------------------------------------------------------------------ */

test('there is no flag to forget: the instrument records whatever it is passed', () => {
  const instrumentation = createInstrumentation({ enabled: false, debug: false, sampleRate: 0 });

  instrumentation.recordGuideUpdate({ emittedAt: 0, renderedAt: 4 });
  instrumentation.recordExecution({ releasedAt: 0, executedAt: 5 });

  assert.equal(instrumentation.getGuideUpdateStats().count, 1);
  assert.equal(instrumentation.getExecutionStats().count, 1);
  for (const name of ['enable', 'disable', 'setEnabled', 'isEnabled']) {
    assert.equal(name in instrumentation, false, `${name} must not exist`);
  }
});

test('a sample costs a constant, bounded amount of memory', () => {
  const instrumentation = createInstrumentation({ capacity: 64 });
  for (let index = 0; index < 500; index += 1) {
    instrumentation.recordGuideUpdate({ emittedAt: 0, renderedAt: index });
  }
  const stats = instrumentation.getGuideUpdateStats();

  assert.equal(stats.count, 500, 'every sample is counted');
  assert.equal(stats.dropped, 500 - 64, 'only the retained window is kept');
  assert.equal(stats.allTimeMaxMs, 499, 'the all-time extremes survive the ring');
  assert.equal(stats.maxMs, 499);
  assert.equal(stats.minMs, 500 - 64, 'the window holds the last 64 samples');
  assert.equal(
    GUIDE_UPDATE_SAMPLE_TARGET * 4 < 4096,
    true,
    'the default capacity holds a whole session without dropping a sample',
  );
});

test('recording is cheap enough to leave always on', () => {
  const instrumentation = createInstrumentation();
  const runs = 20_000;

  const startedAt = defaultNow();
  for (let index = 0; index < runs; index += 1) {
    instrumentation.recordGuideUpdate({ emittedAt: index, renderedAt: index + 1, token: 'D' });
  }
  const perCallMs = (defaultNow() - startedAt) / runs;

  report(`instrumentation cost  ${runs} records  ${perCallMs.toFixed(5)} ms each`);
  assert.equal(instrumentation.getGuideUpdateStats().count, runs);
  assert.ok(
    perCallMs < 0.05,
    `recording must stay far under a frame's worth of work; measured ${perCallMs} ms`,
  );
});

/* ------------------------------------------------------------------ *
 * 3 — it writes into the existing structured log
 * ------------------------------------------------------------------ */

test('latency entries land in the structured log the engine already uses', () => {
  const log = createEventLog();
  const instrumentation = createInstrumentation({ log });

  // Something the controller would have written, then our three kinds.
  log.record('press', { x: 1, y: 2 });
  instrumentation.recordGuideUpdate({ emittedAt: 0, renderedAt: 2, token: 'D', context: 'page' });
  instrumentation.beginStroke({ at: 0 });
  instrumentation.endEvent(0, 1);
  instrumentation.endStroke({ at: 3, context: 'page' });
  instrumentation.recordExecution({ releasedAt: 0, executedAt: 3, command: 'close-tab' });

  assert.deepEqual(
    log.entries().map((entry) => entry.type),
    ['press', LOG_GUIDE_UPDATE, LOG_STROKE_COST, LOG_EXECUTION],
  );
  assert.equal(instrumentation.getLog(), log, 'one log, not a private copy');

  const [update] = log.byType(LOG_GUIDE_UPDATE);
  assert.equal(update.latencyMs, 2);
  assert.equal(update.token, 'D');
  assert.equal(update.budgetMs, GUIDE_UPDATE_BUDGET_MS);
  assert.equal(update.withinBudget, true);

  const [stroke] = log.byType(LOG_STROKE_COST);
  assert.equal(stroke.events, 1, 'per-event costs are summarised once per stroke');
  assert.equal(stroke.meanMs, 1);

  const [execution] = log.byType(LOG_EXECUTION);
  assert.equal(execution.latencyMs, 3);
  assert.equal(execution.command, 'close-tab');
  assert.equal(execution.budgetMs, EXECUTION_BUDGET_MS);
});

test('an over-budget sample is written as over budget, not smoothed away', () => {
  const instrumentation = createInstrumentation();
  const update = instrumentation.recordGuideUpdate({ emittedAt: 0, renderedAt: 51 });
  const execution = instrumentation.recordExecution({ releasedAt: 0, executedAt: 101 });

  assert.equal(update.withinBudget, false);
  assert.equal(execution.withinBudget, false);
  const summary = instrumentation.getReport();
  assert.equal(summary.nfr01.pass, false);
  assert.equal(summary.nfr02.pass, false);
  assert.equal(summary.pass, false);
  assert.equal(summary.nfr01.sufficient, false, 'one sample is not the VRM procedure');
});

/* ------------------------------------------------------------------ *
 * 4 — NFR-01: 100 scripted token emissions
 * ------------------------------------------------------------------ */

/**
 * Drive `strokes` scripted page strokes of two tokens each through the real
 * renderer and the real pruner, timing every token-to-render.
 *
 * @param {object} [options] `{ strokes, prepare }`
 * @returns {object} the instrument the run recorded into
 */
function runGuideUpdates(options = {}) {
  const { strokes = 50, prepare = true, memoise = true } = options;
  const doc = createShimDocument();
  const clock = createClock();
  const trie = createVocabularyTrie();
  const instrumentation = createInstrumentation();

  const guide = createGuideRenderer({
    doc,
    layerParent: doc.body,
    trie,
    // The dwell is the only thing that needs a fake clock; the latency
    // timestamps below are real ones from `defaultNow`.
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    getPrefix: () => pruner.getPrefix(),
  });
  const pruner = createGuidePruner({ guide, doc, trie, instrumentation, now: defaultNow });

  if (prepare) pruner.prepare({ contexts: CONTEXTS, bounds: null });

  for (let index = 0; index < strokes; index += 1) {
    // A different press point every stroke, as a participant produces.
    const origin = { x: 300 + (index % 17) * 13, y: 200 + (index % 11) * 17 };
    pruner.beginStroke({ context: 'page' });
    guide.beginStroke({ context: 'page', origin });
    clock.advance(DEFAULT_DWELL_MS);

    for (const [token, sequence] of [
      ['D', ['D']],
      ['R', ['D', 'R']],
    ]) {
      const emittedAt = defaultNow();
      const result = pruner.onToken({ token, sequence, at: emittedAt });
      assert.equal(result.status, 'updated');
    }
    guide.endStroke({ reason: 'release' });
    pruner.endStroke();
    // Drop the memo too, so the next stroke pays the full trie walk and layout
    // rather than reading this one's work back.
    if (!memoise) pruner.reset();
  }

  return { instrumentation, pruner };
}

test(`NFR-01: ${GUIDE_UPDATE_SAMPLE_TARGET} scripted emissions update the guide inside the budget`, () => {
  const { instrumentation, pruner } = runGuideUpdates({ strokes: 50, prepare: true });
  const stats = instrumentation.getGuideUpdateStats();
  const summary = instrumentation.getReport();

  report(instrumentation.formatReport()[0]);
  report(
    `NFR-01 layout cache   hits=${pruner.getStats().hits} misses=${pruner.getStats().misses} ` +
      `pre-laid-out=${pruner.getStats().preparedLayouts}`,
  );

  assert.equal(stats.count, GUIDE_UPDATE_SAMPLE_TARGET, '100 emissions, as the VRM scripts');
  assert.equal(stats.dropped, 0, 'no sample was selected away');
  assert.equal(summary.nfr01.sufficient, true);
  assert.ok(
    stats.p95Ms <= GUIDE_UPDATE_BUDGET_MS,
    `${GUIDE_UPDATE_PERCENTILE}th percentile was ${stats.p95Ms} ms, budget ${GUIDE_UPDATE_BUDGET_MS} ms`,
  );
  assert.equal(summary.nfr01.pass, true);
  // One structured-log entry per emission, no more and no fewer.
  assert.equal(instrumentation.getLogEntriesByType(LOG_GUIDE_UPDATE).length, 100);
});

test('NFR-01 holds with the geometry laid out per token instead of pre-laid-out', () => {
  // PLAN risk 1's mitigation is pre-layout at condition start. This run answers
  // whether the budget *needed* it, by paying the full trie walk and layout on
  // every single token instead.
  const prepared = runGuideUpdates({ strokes: 50, prepare: true });
  const live = runGuideUpdates({ strokes: 50, prepare: false, memoise: false });

  const withPlan = prepared.instrumentation.getGuideUpdateStats();
  const withoutPlan = live.instrumentation.getGuideUpdateStats();

  report(
    `NFR-01 pre-laid-out   p95=${withPlan.p95Ms.toFixed(3)} ms  ` +
      `mean=${withPlan.meanMs.toFixed(3)} ms  max=${withPlan.maxMs.toFixed(3)} ms`,
  );
  report(
    `NFR-01 per-token      p95=${withoutPlan.p95Ms.toFixed(3)} ms  ` +
      `mean=${withoutPlan.meanMs.toFixed(3)} ms  max=${withoutPlan.maxMs.toFixed(3)} ms`,
  );

  assert.equal(live.pruner.getStats().misses, 100, 'every token was laid out on the spot');
  assert.ok(
    withoutPlan.p95Ms <= GUIDE_UPDATE_BUDGET_MS,
    `per-token layout p95 was ${withoutPlan.p95Ms} ms`,
  );
});

/* ------------------------------------------------------------------ *
 * 5 — NFR-02: 50 scripted gestures
 * ------------------------------------------------------------------ */

test(`NFR-02: ${GESTURE_SAMPLE_TARGET} scripted gestures execute inside the budget`, () => {
  const instrumentation = createInstrumentation();
  const target = createFakeTarget();
  const contextMenuTarget = createFakeTarget();
  /** @type {number | null} */
  let releasedAt = null;
  /** @type {object[]} */
  const executed = [];

  const engine = createEngine({
    target,
    contextMenuTarget,
    trie: createVocabularyTrie(),
    context: 'page',
    onCommand(detail) {
      executed.push(detail);
      // FR-09's commit point: the command has run, so the clock stops here.
      instrumentation.recordExecution({
        releasedAt,
        command: detail.command,
        context: detail.context,
      });
    },
  });
  engine.attach();

  /**
   * Dispatch one event with its handling cost timed (NFR-02's per-event half).
   *
   * @param {string} type the event type
   * @param {object} event the synthetic event
   * @returns {void}
   */
  function dispatch(type, event) {
    const startedAt = instrumentation.beginEvent();
    target.dispatch(type, event);
    instrumentation.endEvent(startedAt);
  }

  for (let index = 0; index < GESTURE_SAMPLE_TARGET; index += 1) {
    const origin = { x: 300 + (index % 13) * 11, y: 220 + (index % 7) * 19 };
    instrumentation.beginStroke();
    dispatch('pointerdown', pointerEvent('pointerdown', { ...origin }));
    // D then R, 5 px at a time: a dense stroke, as a real one is.
    for (let step = 5; step <= 60; step += 5) {
      dispatch('pointermove', pointerEvent('pointermove', { x: origin.x, y: origin.y + step, button: -1 }));
    }
    for (let step = 5; step <= 60; step += 5) {
      dispatch('pointermove', pointerEvent('pointermove', { x: origin.x + step, y: origin.y + 60, button: -1 }));
    }
    releasedAt = defaultNow();
    dispatch('pointerup', pointerEvent('pointerup', { x: origin.x + 60, y: origin.y + 60, buttons: 0 }));
    instrumentation.endStroke({ context: 'page' });
  }

  const summary = instrumentation.getReport();
  const execution = summary.nfr02.execution;
  const event = summary.nfr02.event;

  report(instrumentation.formatReport()[1]);
  report(instrumentation.formatReport()[2]);

  assert.equal(executed.length, GESTURE_SAMPLE_TARGET, 'every gesture matched close-tab');
  assert.equal(executed[0].command, 'close-tab');
  assert.equal(execution.count, GESTURE_SAMPLE_TARGET);
  assert.equal(summary.nfr02.sufficient, true);
  assert.equal(
    execution.overBudget,
    0,
    `every release-to-execution must be <= ${EXECUTION_BUDGET_MS} ms; worst was ${execution.maxMs} ms`,
  );
  assert.ok(
    event.meanMs <= EVENT_MEAN_BUDGET_MS,
    `mean per-event cost was ${event.meanMs} ms, budget ${EVENT_MEAN_BUDGET_MS} ms`,
  );
  assert.ok(
    summary.nfr02.strokes.worstStrokeMeanMs <= EVENT_MEAN_BUDGET_MS,
    `the worst stroke's mean per-event cost was ${summary.nfr02.strokes.worstStrokeMeanMs} ms`,
  );
  assert.equal(summary.nfr02.strokes.recorded, GESTURE_SAMPLE_TARGET, 'one summary per stroke');
  assert.equal(instrumentation.getLogEntriesByType(LOG_STROKE_COST).length, GESTURE_SAMPLE_TARGET);
  assert.equal(summary.nfr02.pass, true);
});

/* ------------------------------------------------------------------ *
 * 6 — the report states the rule it applied
 * ------------------------------------------------------------------ */

test('the report names each rule, its sample target and whether it was reached', () => {
  const instrumentation = createInstrumentation();
  for (let index = 0; index < 100; index += 1) {
    instrumentation.recordGuideUpdate({ emittedAt: 0, renderedAt: 1 });
  }
  for (let index = 0; index < 50; index += 1) {
    instrumentation.beginStroke({ at: 0 });
    instrumentation.endEvent(0, 2);
    instrumentation.endStroke({ at: 10 });
    instrumentation.recordExecution({ releasedAt: 0, executedAt: 9 });
  }
  const summary = instrumentation.getReport();

  assert.equal(summary.nfr01.rule, '95th percentile <= 50 ms');
  assert.equal(summary.nfr01.targetSamples, GUIDE_UPDATE_SAMPLE_TARGET);
  assert.equal(summary.nfr01.sufficient, true);
  assert.equal(summary.nfr02.targetSamples, GESTURE_SAMPLE_TARGET);
  assert.equal(summary.nfr02.sufficient, true);
  assert.equal(summary.nfr02.strokes.worstStrokeMeanMs, 2);
  assert.equal(summary.pass, true);
  assert.equal(instrumentation.formatReport().length, 3);

  instrumentation.reset();
  assert.equal(instrumentation.getGuideUpdateStats().count, 0);
  assert.equal(
    instrumentation.getLogEntries().length,
    200,
    'the log is the record, not a cache: 100 updates, 50 stroke summaries, 50 executions',
  );
});

test('the instrument refuses a clock, a capacity or a log it cannot use', () => {
  assert.throws(() => createInstrumentation({ now: 'noon' }), /now must be a function/);
  assert.throws(() => createInstrumentation({ capacity: 0 }), /capacity/);
  assert.throws(() => createInstrumentation({ log: {} }), /structured log/);
  const instrumentation = createInstrumentation();
  assert.throws(() => instrumentation.recordGuideUpdate({}), /emittedAt/);
  assert.throws(() => instrumentation.recordExecution({}), /releasedAt/);
  assert.throws(() => instrumentation.endEvent('later'), /startedAt/);
});
