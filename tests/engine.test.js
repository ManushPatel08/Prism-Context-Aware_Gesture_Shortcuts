/**
 * Trigger controller + engine orchestrator tests — SRS §3.1 FR-01 (arm on a
 * right-drag past the 10 px gate), FR-02 (context-menu gate), FR-03 + A-8
 * (coalesced capture), FR-05 (unmatched release does nothing) and §3.2 FR-09
 * (commit on release, never while held).
 *
 * VRM procedures followed here:
 *   FR-01  script right-button drags of 5 px and 30 px; read the state/log.
 *   FR-02  the menu case that Node *can* check — whether the engine calls
 *          preventDefault() on `contextmenu`. The human-visible half of the
 *          VRM row stays a manual browser check (P2-T5).
 *   FR-03  compare the logged path-point count with the number of coalesced
 *          samples the synthetic source reported.
 *   FR-09  draw D, hold, assert nothing ran; release, assert it ran.
 *
 * Everything is driven through a synthetic pointer-event source: no DOM, no
 * globals, proving the engine is constructible and drivable under Node.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { DEFAULT_CONTEXT, createEngine } from '../src/engine/engine.js';
import {
  DEFAULT_MOVE_THRESHOLD_PX,
  STATE_CAPTURING,
  STATE_IDLE,
  STATE_PENDING,
  createEventLog,
  createTriggerController,
} from '../src/engine/trigger-controller.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONTROLLER_SOURCE = resolve(PROJECT_ROOT, 'src/engine/trigger-controller.js');
const ENGINE_SOURCE = resolve(PROJECT_ROOT, 'src/engine/engine.js');

const POINTER_ID = 7;

/* ------------------------------------------------------------------ *
 * Synthetic DOM surface and pointer-event source
 * ------------------------------------------------------------------ */

/**
 * A minimal EventTarget stand-in: records listeners, dispatches to them, and
 * counts pointer captures. This is the whole DOM surface the engine sees.
 *
 * @returns {object} the fake target
 */
function createFakeTarget() {
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();
  const captured = [];
  const releasedCaptures = [];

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
      listeners.set(type, list);
    },
    setPointerCapture(pointerId) {
      captured.push(pointerId);
    },
    releasePointerCapture(pointerId) {
      releasedCaptures.push(pointerId);
    },
    dispatch(type, event) {
      for (const handler of (listeners.get(type) ?? []).slice()) handler(event);
      return event;
    },
    listenerCount(type) {
      return (listeners.get(type) ?? []).length;
    },
    totalListenerCount() {
      let total = 0;
      for (const list of listeners.values()) total += list.length;
      return total;
    },
    captured,
    releasedCaptures,
  };
}

/**
 * Build a synthetic PointerEvent-alike.
 *
 * `coalesced` mimics `getCoalescedEvents()`: a pointermove with no explicit
 * list reports itself (what a browser does when nothing was coalesced), while
 * pointerdown / pointerup report an empty list, exactly as browsers do for
 * non-move events.
 *
 * @param {string} type event type
 * @param {object} options x, y, button, buttons, coalesced, coalescedSupported
 * @returns {object} the synthetic event
 */
function pointerEvent(type, options) {
  const {
    x,
    y,
    button = 2,
    buttons = 2,
    pointerId = POINTER_ID,
    pointerType = 'mouse',
    coalesced,
    coalescedSupported = true,
  } = options;

  const event = {
    type,
    pointerId,
    pointerType,
    button,
    buttons,
    clientX: x,
    clientY: y,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };

  if (coalescedSupported) {
    const points = coalesced ?? (type === 'pointermove' ? [{ x, y }] : []);
    const list = points.map((point) => ({ clientX: point.x, clientY: point.y }));
    event.getCoalescedEvents = () => list;
  }

  return event;
}

/** @returns {object} a synthetic contextmenu event */
function contextMenuEvent() {
  const event = {
    type: 'contextmenu',
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  return event;
}

/**
 * @param {object} target the fake target
 * @param {number} x
 * @param {number} y
 * @param {object} [options]
 * @returns {object} the dispatched event
 */
function press(target, x, y, options = {}) {
  return target.dispatch(
    'pointerdown',
    pointerEvent('pointerdown', { x, y, button: 2, buttons: 2, ...options }),
  );
}

/**
 * @param {object} target the fake target
 * @param {number} x
 * @param {number} y
 * @param {object} [options]
 * @returns {object} the dispatched event
 */
function move(target, x, y, options = {}) {
  return target.dispatch(
    'pointermove',
    pointerEvent('pointermove', { x, y, button: -1, buttons: 2, ...options }),
  );
}

/**
 * @param {object} target the fake target
 * @param {number} x
 * @param {number} y
 * @param {object} [options]
 * @returns {object} the dispatched event
 */
function release(target, x, y, options = {}) {
  return target.dispatch(
    'pointerup',
    pointerEvent('pointerup', { x, y, button: 2, buttons: 0, ...options }),
  );
}

/**
 * Dispatch one pointermove per step along a straight line, so the synthetic
 * source resembles a real dense stroke rather than two endpoints.
 *
 * @param {object} target the fake target
 * @param {{x: number, y: number}} from the previous position
 * @param {{x: number, y: number}} to the new position
 * @param {number} [stepPx] spacing between dispatched moves
 * @returns {{x: number, y: number}} the final position
 */
function dragTo(target, from, to, stepPx = 5) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / stepPx));
  for (let i = 1; i <= steps; i += 1) {
    move(target, from.x + (dx * i) / steps, from.y + (dy * i) / steps);
  }
  return to;
}

/**
 * Build an attached engine over a synthetic DOM surface.
 *
 * @param {object} [overrides] passed straight to createEngine
 * @returns {{engine: object, target: object, doc: object, commands: object[], tokens: object[]}}
 */
function createHarness(overrides = {}) {
  const target = createFakeTarget();
  const doc = createFakeTarget();
  const commands = [];
  const tokens = [];
  let clock = 0;

  const engine = createEngine({
    target,
    contextMenuTarget: doc,
    now: () => {
      clock += 1;
      return clock;
    },
    onCommand: (detail) => commands.push(detail),
    onToken: (detail) => tokens.push(detail),
    ...overrides,
  });
  engine.attach();

  return { engine, target, doc, commands, tokens };
}

/**
 * @param {object} engine the engine under test
 * @param {string} type the log entry type
 * @returns {object[]} matching entries
 */
function entriesOfType(engine, type) {
  return engine.getLogByType(type);
}

/* ------------------------------------------------------------------ *
 * Construction and injection (acceptance criterion 6)
 * ------------------------------------------------------------------ */

test('engine is constructible under Node from an injected DOM surface', () => {
  const { engine } = createHarness();
  assert.equal(engine.getState(), STATE_IDLE);
  assert.equal(engine.getContext(), DEFAULT_CONTEXT);
  assert.equal(engine.moveThresholdPx, DEFAULT_MOVE_THRESHOLD_PX);
  assert.equal(engine.isAttached(), true);
});

test('createEngine requires an injected target rather than reaching for globals', () => {
  assert.throws(() => createEngine({}), TypeError);
  assert.throws(() => createEngine({ target: {} }), TypeError);
});

test('createEngine rejects an empty context and a non-function command handler', () => {
  const target = createFakeTarget();
  assert.throws(() => createEngine({ target, context: '' }), TypeError);
  assert.throws(() => createEngine({ target, onCommand: 'nope' }), TypeError);
});

test('engine and controller sources touch no DOM global', () => {
  for (const path of [CONTROLLER_SOURCE, ENGINE_SOURCE]) {
    const source = readFileSync(path, 'utf8');
    assert.equal(
      /\b(?:window|document|navigator|screen)\s*\./.test(source),
      false,
      `${path} must take its DOM surface by injection`,
    );
  }
});

test('attach wires the five listeners and detach removes them', () => {
  const { engine, target, doc } = createHarness();
  assert.equal(target.listenerCount('pointerdown'), 1);
  assert.equal(target.listenerCount('pointermove'), 1);
  assert.equal(target.listenerCount('pointerup'), 1);
  assert.equal(target.listenerCount('pointercancel'), 1);
  assert.equal(doc.listenerCount('contextmenu'), 1);

  engine.attach(); // idempotent
  assert.equal(target.listenerCount('pointerdown'), 1);

  engine.detach();
  assert.equal(target.totalListenerCount(), 0);
  assert.equal(doc.totalListenerCount(), 0);
  assert.equal(engine.isAttached(), false);
});

/* ------------------------------------------------------------------ *
 * FR-01 — right-drag past the gate arms capture
 * ------------------------------------------------------------------ */

test('FR-01: a 30 px right-drag puts the engine in the capturing state', () => {
  const { engine, target } = createHarness();

  press(target, 100, 100);
  assert.equal(engine.getState(), STATE_PENDING, 'press alone must only be pending');

  dragTo(target, { x: 100, y: 100 }, { x: 130, y: 100 });
  assert.equal(engine.getState(), STATE_CAPTURING);

  const arm = engine.getLastLogEntry('arm');
  assert.notEqual(arm, null, 'arming must be visible in the log');
  assert.ok(arm.distancePx > DEFAULT_MOVE_THRESHOLD_PX);
  assert.equal(arm.context, DEFAULT_CONTEXT);
  assert.equal(typeof arm.pressToArmMs, 'number');

  release(target, 130, 100);
  assert.equal(engine.getState(), STATE_IDLE);
});

test('FR-01: a 5 px right-drag never arms', () => {
  const { engine, target, commands } = createHarness();

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 105, y: 100 }, 1);
  assert.equal(engine.getState(), STATE_PENDING);
  assert.equal(entriesOfType(engine, 'arm').length, 0);

  release(target, 105, 100);
  assert.equal(engine.getState(), STATE_IDLE);
  assert.equal(entriesOfType(engine, 'arm').length, 0);
  assert.equal(commands.length, 0);
  assert.equal(engine.getLastResult().status, 'unarmed');
  assert.equal(engine.getLastLogEntry('release').armed, false);
});

test('FR-01: the gate is strict — 10 px does not arm, 11 px does', () => {
  const below = createHarness();
  press(below.target, 0, 0);
  move(below.target, 10, 0);
  assert.equal(below.engine.getState(), STATE_PENDING, '10 px is "10 px or less" (FR-02)');
  release(below.target, 10, 0);

  const above = createHarness();
  press(above.target, 0, 0);
  move(above.target, 11, 0);
  assert.equal(above.engine.getState(), STATE_CAPTURING);
  release(above.target, 11, 0);
});

test('FR-01: only the secondary button arms — a left-button drag is ignored', () => {
  const { engine, target } = createHarness();
  press(target, 100, 100, { button: 0, buttons: 1 });
  assert.equal(engine.getState(), STATE_IDLE);
  dragTo(target, { x: 100, y: 100 }, { x: 200, y: 100 });
  assert.equal(engine.getState(), STATE_IDLE);
  assert.equal(entriesOfType(engine, 'press').length, 0);
});

test('FR-01: the gate is measured from the press point and is configurable', () => {
  const { engine, target } = createHarness({ moveThresholdPx: 40 });
  assert.equal(engine.moveThresholdPx, 40);
  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 130, y: 100 });
  assert.equal(engine.getState(), STATE_PENDING, '30 px is inside a 40 px gate');
  dragTo(target, { x: 130, y: 100 }, { x: 160, y: 100 });
  assert.equal(engine.getState(), STATE_CAPTURING);
  release(target, 160, 100);
});

test('FR-01: state transitions are logged idle -> pending -> capturing -> idle', () => {
  const { engine, target } = createHarness();
  press(target, 0, 0);
  dragTo(target, { x: 0, y: 0 }, { x: 0, y: 100 });
  release(target, 0, 100);

  const transitions = entriesOfType(engine, 'state').map((entry) => `${entry.from}>${entry.to}`);
  assert.deepEqual(transitions, [
    `${STATE_IDLE}>${STATE_PENDING}`,
    `${STATE_PENDING}>${STATE_CAPTURING}`,
    `${STATE_CAPTURING}>${STATE_IDLE}`,
  ]);
});

/* ------------------------------------------------------------------ *
 * FR-02 — the context-menu gate
 * ------------------------------------------------------------------ */

test('FR-02: a <= 10 px right-click lets the native menu through', () => {
  const { engine, target, doc } = createHarness();

  press(target, 100, 100);
  move(target, 104, 100);
  release(target, 104, 100);
  const event = doc.dispatch('contextmenu', contextMenuEvent());

  assert.equal(event.defaultPrevented, false, 'a real right-click must keep its menu');
  assert.equal(engine.getLastLogEntry('contextmenu').suppressed, false);
});

test('FR-02: a 30 px right-drag suppresses the menu that follows the release', () => {
  const { engine, target, doc } = createHarness();

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 130, y: 100 });
  release(target, 130, 100);
  // Windows and macOS fire contextmenu *after* pointerup: the suppression has
  // to survive the release.
  const event = doc.dispatch('contextmenu', contextMenuEvent());

  assert.equal(event.defaultPrevented, true);
  assert.equal(engine.getLastLogEntry('contextmenu').suppressed, true);
  assert.equal(engine.getState(), STATE_IDLE);
});

test('FR-02: a menu raised while the drag is still held is suppressed too', () => {
  const { engine, target, doc } = createHarness();

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 130, y: 100 });
  const event = doc.dispatch('contextmenu', contextMenuEvent());

  assert.equal(event.defaultPrevented, true, 'platforms that fire on press are covered');
  assert.equal(engine.getLastLogEntry('contextmenu').state, STATE_CAPTURING);
  release(target, 130, 100);
});

test('FR-02: suppression does not leak into the next right-click', () => {
  const { target, doc } = createHarness();

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 130, y: 100 });
  release(target, 130, 100);
  assert.equal(doc.dispatch('contextmenu', contextMenuEvent()).defaultPrevented, true);

  press(target, 300, 300);
  move(target, 303, 300);
  release(target, 303, 300);
  assert.equal(
    doc.dispatch('contextmenu', contextMenuEvent()).defaultPrevented,
    false,
    'the following deliberate right-click must still open its menu',
  );
});

test('FR-02: a menu with no preceding press at all is never suppressed', () => {
  const { doc } = createHarness();
  const event = doc.dispatch('contextmenu', contextMenuEvent());
  assert.equal(event.defaultPrevented, false, 'the keyboard menu key must keep working');
});

test('FR-02: drift during a press that stays inside the gate keeps the menu', () => {
  // PILOT-RESULTS: trackpad presses drift. Wobble that never exceeds 10 px
  // from the press point must not be read as a gesture.
  const { engine, target, doc } = createHarness();

  press(target, 200, 200);
  for (const point of [
    { x: 203, y: 201 },
    { x: 206, y: 203 },
    { x: 202, y: 204 },
    { x: 199, y: 198 },
  ]) {
    move(target, point.x, point.y);
  }
  assert.equal(engine.getState(), STATE_PENDING);
  release(target, 199, 198);

  assert.equal(doc.dispatch('contextmenu', contextMenuEvent()).defaultPrevented, false);
});

/* ------------------------------------------------------------------ *
 * FR-03 / A-8 — coalesced sample capture
 * ------------------------------------------------------------------ */

test('FR-03: every coalesced sample of every event is captured, in order', () => {
  const samples = [];
  const target = createFakeTarget();
  const controller = createTriggerController({
    target,
    onSample: (sample) => samples.push({ x: sample.x, y: sample.y }),
  });
  controller.attach();

  press(target, 0, 0);
  move(target, 0, 40, { coalesced: [{ x: 0, y: 10 }, { x: 0, y: 20 }, { x: 0, y: 30 }, { x: 0, y: 40 }] });
  move(target, 0, 80, { coalesced: [{ x: 0, y: 60 }, { x: 0, y: 80 }] });
  release(target, 0, 90);

  assert.deepEqual(samples, [
    { x: 0, y: 0 },
    { x: 0, y: 10 },
    { x: 0, y: 20 },
    { x: 0, y: 30 },
    { x: 0, y: 40 },
    { x: 0, y: 60 },
    { x: 0, y: 80 },
    { x: 0, y: 90 },
  ]);
  assert.equal(controller.getSampleCount(), samples.length);
  assert.equal(controller.isCoalescedSupported(), true);
});

test('FR-03: the logged path-point count equals the reported coalesced count', () => {
  const { engine, target } = createHarness();

  const batches = [
    [{ x: 100, y: 110 }, { x: 100, y: 120 }, { x: 100, y: 130 }],
    [{ x: 100, y: 140 }, { x: 100, y: 150 }],
    [{ x: 100, y: 160 }, { x: 100, y: 170 }, { x: 100, y: 180 }, { x: 100, y: 190 }],
  ];
  let reported = 0;

  press(target, 100, 100);
  reported += 1; // pointerdown contributes its own point
  for (const batch of batches) {
    const last = batch[batch.length - 1];
    move(target, last.x, last.y, { coalesced: batch });
    reported += batch.length;
  }
  release(target, 100, 200);
  reported += 1; // pointerup contributes the release point

  assert.equal(engine.getSampleCount(), reported);
  assert.equal(engine.getLastLogEntry('release').pathPointCount, reported);

  const loggedCount = entriesOfType(engine, 'samples').reduce((sum, e) => sum + e.count, 0);
  assert.equal(loggedCount, reported, 'the log must account for every sample');
});

test('FR-03: the coalesced list is used instead of the raw event, never both', () => {
  const { engine, target } = createHarness();
  press(target, 0, 0);
  // The browser puts the dispatched event last in its own coalesced list.
  move(target, 0, 30, { coalesced: [{ x: 0, y: 15 }, { x: 0, y: 30 }] });
  release(target, 0, 30);

  const path = engine.getSamples();
  assert.equal(path.length, 4, 'press + 2 coalesced + release, with no double-count');
  assert.deepEqual(path.map((p) => p.y), [0, 15, 30, 30]);
});

test('A-8: a source without getCoalescedEvents falls back to the raw event and logs it', () => {
  const { engine, target } = createHarness();
  // A browser that predates the API: no getCoalescedEvents on any event.
  const noCoalesced = { coalescedSupported: false };

  press(target, 0, 0, noCoalesced);
  move(target, 0, 50, noCoalesced);
  move(target, 0, 100, noCoalesced);
  release(target, 0, 100, noCoalesced);

  assert.equal(engine.getSampleCount(), 4, 'one raw point per event');
  assert.equal(engine.isCoalescedSupported(), false);

  const fallbacks = entriesOfType(engine, 'coalesced-fallback');
  assert.equal(fallbacks.length, 1, 'the limitation is logged once per stroke');
  assert.equal(fallbacks[0].reason, 'method-absent');
  assert.equal(fallbacks[0].available, false);
  assert.equal(engine.getLastLogEntry('release').coalescedAvailable, false);
});

test('A-8: an empty coalesced list falls back without claiming the API is missing', () => {
  const { engine, target } = createHarness();
  press(target, 0, 0); // pointerdown reports an empty list, as browsers do
  move(target, 0, 40);
  release(target, 0, 40);

  const fallbacks = entriesOfType(engine, 'coalesced-fallback');
  assert.equal(fallbacks.length, 1);
  assert.equal(fallbacks[0].reason, 'empty-list');
  assert.equal(engine.isCoalescedSupported(), true, 'the API is present, just empty here');
});

test('A-8: a getCoalescedEvents that throws is survived and logged', () => {
  const { engine, target } = createHarness();
  const event = pointerEvent('pointerdown', { x: 0, y: 0 });
  event.getCoalescedEvents = () => {
    throw new TypeError('untrusted event');
  };
  target.dispatch('pointerdown', event);

  assert.equal(engine.getState(), STATE_PENDING);
  assert.equal(engine.getSampleCount(), 1);
  assert.equal(engine.getLastLogEntry('coalesced-fallback').reason, 'threw:TypeError');
});

test('FR-03: a fast sparse stroke arms on the sample that crosses the gate', () => {
  const { engine, target } = createHarness();
  press(target, 0, 0);
  // One event carrying the whole flick: arming and tokenizing happen in order.
  move(target, 0, 120, { coalesced: [{ x: 0, y: 4 }, { x: 0, y: 60 }, { x: 0, y: 120 }] });

  assert.equal(engine.getState(), STATE_CAPTURING);
  assert.equal(engine.getLastLogEntry('arm').y, 60, 'armed on the first sample past the gate');
  assert.deepEqual(engine.getSequence(), ['D']);
  release(target, 0, 120);
});

/* ------------------------------------------------------------------ *
 * FR-09 — commit on release only
 * ------------------------------------------------------------------ */

test('FR-09: nothing executes while the button is held; the command runs on release', () => {
  const { engine, target, commands } = createHarness({ context: 'link' });

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 100, y: 200 });

  assert.equal(engine.getState(), STATE_CAPTURING);
  assert.deepEqual(engine.getSequence(), ['D']);
  assert.equal(commands.length, 0, 'held: no command may run');
  assert.equal(entriesOfType(engine, 'execute').length, 0);

  release(target, 100, 200);

  assert.equal(commands.length, 1);
  assert.equal(commands[0].command, 'open-in-background-tab');
  assert.equal(commands[0].context, 'link');
  assert.deepEqual(commands[0].tokens, ['D']);
  assert.equal(engine.getState(), STATE_IDLE);

  const releaseEntry = engine.getLastLogEntry('release');
  const executeEntry = engine.getLastLogEntry('execute');
  assert.ok(executeEntry.seq > releaseEntry.seq, 'execution is logged after the release');
  assert.equal(executeEntry.executed, true);
  assert.equal(executeEntry.error, null);
});

test('FR-09: a two-token stroke executes its command once, on release', () => {
  const { engine, target, commands, tokens } = createHarness();

  press(target, 100, 100);
  let at = dragTo(target, { x: 100, y: 100 }, { x: 100, y: 200 });
  at = dragTo(target, at, { x: 200, y: 200 });
  assert.deepEqual(engine.getSequence(), ['D', 'R']);
  assert.deepEqual(tokens.map((entry) => entry.token), ['D', 'R']);
  assert.equal(commands.length, 0);

  release(target, 200, 200);
  assert.deepEqual(commands.map((entry) => entry.command), ['close-tab']);
  assert.equal(engine.getLastResult().status, 'exact');
  assert.equal(engine.getLastResult().executed, true);
});

test('FR-09/FR-07: the same stroke resolves against the context it started in', () => {
  const { engine, target, commands } = createHarness();

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 100, y: 200 });
  release(target, 100, 200);

  engine.setContext('link');
  press(target, 300, 100);
  dragTo(target, { x: 300, y: 100 }, { x: 300, y: 200 });
  release(target, 300, 200);

  assert.deepEqual(commands.map((entry) => entry.command), [
    'scroll-to-bottom',
    'open-in-background-tab',
  ]);
});

test('FR-09: a context change mid-stroke does not affect the stroke in flight', () => {
  const { engine, target, commands } = createHarness();

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 100, y: 200 });
  engine.setContext('link');
  release(target, 100, 200);

  assert.deepEqual(commands.map((entry) => entry.command), ['scroll-to-bottom']);
  assert.equal(engine.getContext(), 'link', 'the change applies from the next press');
});

test('FR-09: a throwing command handler is logged and still returns the engine to idle', () => {
  const { engine, target } = createHarness({
    onCommand: () => {
      throw new Error('simulated command failure');
    },
  });

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 100, y: 200 });
  release(target, 100, 200);

  const executeEntry = engine.getLastLogEntry('execute');
  assert.equal(executeEntry.executed, false);
  assert.equal(executeEntry.error, 'simulated command failure');
  assert.equal(engine.getState(), STATE_IDLE);
  assert.deepEqual(engine.getSequence(), []);
});

/* ------------------------------------------------------------------ *
 * FR-05 — an unmatched release does nothing and returns to idle
 * ------------------------------------------------------------------ */

test('FR-05: releasing on R,L in page context executes nothing and returns to idle', () => {
  const { engine, target, commands } = createHarness();

  press(target, 100, 100);
  const at = dragTo(target, { x: 100, y: 100 }, { x: 200, y: 100 });
  dragTo(target, at, { x: 100, y: 100 });
  assert.deepEqual(engine.getSequence(), ['R', 'L']);

  release(target, 100, 100);

  assert.equal(commands.length, 0);
  assert.equal(entriesOfType(engine, 'execute').length, 0);
  assert.equal(engine.getState(), STATE_IDLE);

  const noMatch = engine.getLastLogEntry('no-match');
  assert.deepEqual(noMatch.tokens, ['R', 'L']);
  assert.equal(noMatch.status, 'none');
  assert.equal(noMatch.context, 'page');
  assert.equal(engine.getLastResult().executed, false);
  assert.deepEqual(engine.getSequence(), [], 'the sequence is cleared for the next stroke');
});

test('FR-05: releasing on a prefix that carries no command executes nothing', () => {
  const { engine, target, commands } = createHarness();

  press(target, 100, 300);
  dragTo(target, { x: 100, y: 300 }, { x: 100, y: 200 });
  assert.deepEqual(engine.getSequence(), ['U'], 'U is only the start of U,R in page context');

  release(target, 100, 200);

  assert.equal(commands.length, 0);
  assert.equal(engine.getLastLogEntry('no-match').status, 'prefix');
  assert.equal(engine.getState(), STATE_IDLE);
});

test('FR-05: an unarmed release never reaches the trie', () => {
  const { engine, target, commands } = createHarness();

  press(target, 100, 100);
  move(target, 103, 100);
  release(target, 103, 100);

  assert.equal(commands.length, 0);
  assert.equal(entriesOfType(engine, 'no-match').length, 0);
  assert.equal(entriesOfType(engine, 'no-capture').length, 1);
  assert.equal(engine.getState(), STATE_IDLE);
});

test('FR-05: pointercancel abandons the stroke without executing anything', () => {
  const { engine, target, commands } = createHarness();

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 100, y: 200 });
  assert.deepEqual(engine.getSequence(), ['D']);

  target.dispatch('pointercancel', pointerEvent('pointercancel', { x: 100, y: 200, buttons: 0 }));

  assert.equal(engine.getState(), STATE_IDLE);
  assert.equal(commands.length, 0);
  assert.deepEqual(engine.getSequence(), []);
  assert.equal(engine.getLastLogEntry('cancel').reason, 'pointercancel');
});

test('FR-05: losing the button mid-stroke abandons it without executing anything', () => {
  const { engine, target, commands } = createHarness();

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 100, y: 200 });
  move(target, 100, 240, { buttons: 0 });

  assert.equal(engine.getState(), STATE_IDLE);
  assert.equal(commands.length, 0);
  assert.equal(engine.getLastLogEntry('cancel').reason, 'button-lost');
});

test('detach and reset both return a stroke in flight to idle', () => {
  const detached = createHarness();
  press(detached.target, 100, 100);
  dragTo(detached.target, { x: 100, y: 100 }, { x: 100, y: 200 });
  detached.engine.detach();
  assert.equal(detached.engine.getState(), STATE_IDLE);
  assert.equal(detached.commands.length, 0);

  const restarted = createHarness();
  press(restarted.target, 100, 100);
  dragTo(restarted.target, { x: 100, y: 100 }, { x: 100, y: 200 });
  restarted.engine.reset();
  assert.equal(restarted.engine.getState(), STATE_IDLE);
  assert.deepEqual(restarted.engine.getSequence(), []);
  assert.equal(restarted.engine.getSampleCount(), 0);
});

/* ------------------------------------------------------------------ *
 * FR-24 — the return-to-origin cancel is a true reset of the sequence
 * ------------------------------------------------------------------ */

test('FR-24: returning upward and then drawing U emits the U and runs its command', () => {
  const { engine, target, commands, tokens } = createHarness();
  const origin = { x: 100, y: 100 };

  // Down, then back up to within 10 px of the origin: the return is itself a
  // token, and it is the one FR-04 would make the next stroke pay for.
  press(target, origin.x, origin.y);
  let at = dragTo(target, origin, { x: 100, y: 200 });
  at = dragTo(target, at, { x: 100, y: 102 });
  assert.deepEqual(engine.getSequence(), ['D', 'U']);

  const samplesBefore = engine.getSampleCount();
  engine.resetSequence(origin);

  // The sequence and the last-token memory are gone; the stroke is not.
  assert.deepEqual(engine.getSequence(), []);
  assert.equal(engine.getState(), STATE_CAPTURING, 'the stroke did not end');
  assert.equal(engine.getSampleCount(), samplesBefore, 'capture was not re-armed');
  assert.equal(commands.length, 0);

  // U — the very direction the return travelled — is emitted, not swallowed.
  at = dragTo(target, at, { x: 100, y: 60 });
  assert.deepEqual(engine.getSequence(), ['U'], 'FR-04 suppresses nothing after the reset');
  at = dragTo(target, at, { x: 140, y: 60 });
  assert.deepEqual(engine.getSequence(), ['U', 'R']);

  release(target, at.x, at.y);

  assert.deepEqual(commands.map((entry) => entry.command), ['new-tab']);
  assert.deepEqual(commands[0].tokens, ['U', 'R'], 'the discarded tokens are not matched');
  assert.equal(engine.getLastResult().status, 'exact');
  assert.equal(engine.getLastResult().executed, true);

  // The token hook — the one the guide prunes from — saw the post-reset
  // sequence, not a sequence still carrying what the cancel threw away.
  assert.deepEqual(tokens.map((entry) => entry.token), ['D', 'U', 'U', 'R']);
  assert.deepEqual(tokens.at(-1).sequence, ['U', 'R']);
});

test('FR-24: a reset stroke released with nothing drawn since executes nothing (FR-05)', () => {
  const { engine, target, commands } = createHarness();
  const origin = { x: 100, y: 100 };

  press(target, origin.x, origin.y);
  let at = dragTo(target, origin, { x: 100, y: 200 });
  at = dragTo(target, at, { x: 100, y: 104 });
  engine.resetSequence(origin);

  release(target, at.x, at.y);

  // Exactly what a fresh stroke that drew nothing would report: the empty
  // sequence is a prefix, never a match, and nothing ran.
  const result = engine.getLastResult();
  assert.deepEqual(result.tokens, []);
  assert.equal(result.status, 'prefix');
  assert.equal(result.executed, false);
  assert.equal(commands.length, 0);
  assert.equal(engine.getState(), STATE_IDLE);
});

test('FR-04 is unchanged: within an uncancelled stroke a repeated token is suppressed', () => {
  const { engine, target, tokens } = createHarness();

  press(target, 100, 100);
  let at = dragTo(target, { x: 100, y: 100 }, { x: 100, y: 200 });
  at = dragTo(target, at, { x: 100, y: 300 });
  at = dragTo(target, at, { x: 100, y: 400 });

  assert.deepEqual(engine.getSequence(), ['D'], 'one D for a 300 px wavering descent');
  assert.deepEqual(tokens.map((entry) => entry.token), ['D']);

  release(target, at.x, at.y);
  assert.deepEqual(engine.getLastResult().tokens, ['D']);
});

test('FR-24: resetSequence with no anchor keeps the one the tokenizer holds', () => {
  const { engine, target } = createHarness();

  // One sample per move, so the anchor is exactly where it can be named.
  press(target, 100, 100);
  move(target, 100, 140);
  assert.deepEqual(engine.getSequence(), ['D'], 'the anchor is now (100, 140)');

  engine.resetSequence();
  assert.deepEqual(engine.getSequence(), []);

  // 40 px right of the kept anchor, and nothing is spent re-anchoring.
  move(target, 140, 140);
  assert.deepEqual(engine.getSequence(), ['R'], 'measured from the kept anchor');
});

test('a second press is ignored while one is already being tracked', () => {
  const { engine, target } = createHarness();
  press(target, 100, 100);
  press(target, 500, 500, { pointerId: 99 });
  assert.equal(entriesOfType(engine, 'press').length, 1);

  // Events from another pointer cannot disturb the tracked stroke.
  move(target, 500, 900, { pointerId: 99 });
  assert.equal(engine.getState(), STATE_PENDING);
  release(target, 100, 100);
});

/* ------------------------------------------------------------------ *
 * The inspectable log itself (acceptance criterion 5)
 * ------------------------------------------------------------------ */

test('log entries are frozen, sequenced, and keep reserved fields intact', () => {
  let clock = 0;
  const log = createEventLog({ limit: 3, now: () => (clock += 1) });

  const first = log.record('press', { x: 1 });
  assert.equal(first.seq, 0);
  assert.equal(first.t, 1);
  assert.equal(first.type, 'press');
  assert.throws(() => {
    'use strict';
    first.type = 'tampered';
  }, TypeError);

  // Reserved keys always win over caller-supplied fields.
  assert.equal(log.record('arm', { type: 'spoof', seq: -1 }).type, 'arm');

  log.record('release');
  log.record('state');
  assert.equal(log.entries().length, 3, 'the oldest entry is dropped at the limit');
  assert.equal(log.dropped(), 1);
  assert.equal(log.last('press'), null);
  assert.equal(log.count('state'), 1);

  log.clear();
  assert.equal(log.entries().length, 0);
});

test('the engine log tells the whole story of one matched stroke', () => {
  const { engine, target, doc } = createHarness();

  press(target, 100, 100);
  dragTo(target, { x: 100, y: 100 }, { x: 100, y: 200 });
  release(target, 100, 200);
  doc.dispatch('contextmenu', contextMenuEvent());

  const types = engine.getLog().map((entry) => entry.type);
  for (const expected of ['attach', 'press', 'state', 'arm', 'token', 'release', 'match', 'execute', 'contextmenu']) {
    assert.ok(types.includes(expected), `log must contain a ${expected} entry`);
  }
  assert.ok(
    types.indexOf('arm') < types.indexOf('token'),
    'capture arms before any token is emitted',
  );
  assert.ok(
    types.lastIndexOf('release') < types.indexOf('execute'),
    'FR-09: execution follows the release',
  );
});
