/**
 * Feedforward guide renderer tests — SRS FR-10 (bloom on a 250 ms dwell of
 * less than 5 px measured **from the secondary-button press**, and never
 * before), FR-02 (a ≤ 10 px release still opens the native context menu, guide
 * or no guide), FR-11 (every command reachable from the current trie node in
 * the active context, with its remaining path and its label), FR-13 (in A and C
 * the layer is never created), FR-24 (returning within 10 px of the press
 * origin takes the matched prefix back to the root), SRS §5.1 (anchored at the
 * stroke origin, active path distinguished, gone on release), LOFI-LAYOUT §2
 * and DECISIONS OQ-1 (the anchor is `pointerdown`, not the tokenizer's
 * advancing anchor).
 *
 * The load-bearing assertions, in the order the task states them:
 *
 *   1. the 250 ms threshold in both directions        — 249 ms shows nothing,
 *                                                       250 ms shows the guide,
 *                                                       a sub-250 ms stroke never does
 *   2. 5 px, and only 5 px, restarts the dwell        — 4 px does not, 6 px does
 *   3. a link bloom is exactly the 4 link commands    — paths D, U, L, R, nothing
 *                                                       from page / image / selection
 *   4. guide-off creates nothing, ever                — 0 elements, 0 trie calls,
 *                                                       0 timers, any dwell
 *   5. teardown on release and on abandonment         — removed, not hidden
 *   6. the anchor is the stroke origin, once          — it does not follow the
 *                                                       pointer or the tokenizer
 *   7. the matched prefix is distinguished            — trail + chip, and the
 *                                                       remaining path continues
 *                                                       the same polyline
 *   8. press-and-hold, through the real engine        — a held press blooms
 *                                                       without ever crossing
 *                                                       FR-01's 10 px gate, and
 *                                                       **still gets its menu**
 *   9. the return-to-origin cancel                    — 10 px, FR-01's own gate,
 *                                                       in every condition
 *  10. which kind of bloom it was (FR-17 field 14)    — press-hold before capture
 *                                                       armed, mid-stroke during
 *                                                       it, null when no guide
 *                                                       ever bloomed
 *
 * Everything runs under plain Node against a DOM shim: a document that counts
 * every `createElement`, elements that record children and inline styles, and
 * a fake clock whose timers only fire when the clock is advanced past them. No
 * globals, no real timers, no browser. Section 8 adds the **real engine** over
 * a synthetic event source, because FR-02 is a claim about the two of them
 * together and a renderer-only test could not see it.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { STATE_CAPTURING, STATE_IDLE, STATE_PENDING, createEngine } from '../src/engine/engine.js';
import { DEFAULT_MOVE_THRESHOLD_PX } from '../src/engine/trigger-controller.js';
import { commandsForContext, createVocabularyTrie } from '../src/testbed/commands.js';
import {
  CLASS_CHIP,
  CLASS_ENTRY,
  CLASS_LAYER,
  CLASS_LAYER_MATCHED,
  CLASS_PATH,
  CLASS_PLATE,
  CLASS_PLATE_RELEASE,
  CLASS_STEM,
  CLASS_TRAIL,
  DEFAULT_CANCEL_RADIUS_PX,
  DEFAULT_DWELL_MS,
  DEFAULT_DWELL_RADIUS_PX,
  GUIDE_ARMED,
  GUIDE_GEOMETRY,
  GUIDE_IDLE,
  GUIDE_TRIGGER_MID_STROKE,
  GUIDE_TRIGGER_PRESS_HOLD,
  GUIDE_TRIGGERS,
  GUIDE_VISIBLE,
  HIDE_ABANDONED,
  HIDE_RELEASE,
  PLATE_BEYOND,
  PLATE_CCW,
  PLATE_CW,
  RELEASE_LABEL,
  createGuideRenderer,
  isReturnToOrigin,
  layoutGuide,
  plateAttachment,
  plateSideFor,
} from '../src/testbed/guide.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GUIDE_SOURCE = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/guide.js'), 'utf8');

/* ------------------------------------------------------------------ *
 * DOM shim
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

/**
 * A document that counts every element the renderer creates — the evidence for
 * FR-13's "never created", which "hidden" would pass and must not.
 *
 * @returns {object} the shim document
 */
function createShimDocument() {
  /** @type {object[]} */
  const created = [];
  const doc = {
    created,
    createElement(tag) {
      const element = createShimElement(tag);
      created.push(element);
      return element;
    },
  };
  // Built directly, so the body itself is not counted as renderer output.
  doc.body = createShimElement('body');
  return doc;
}

/**
 * A fake clock and timer queue. `now()` and the timers share one time base, as
 * `createGuideRenderer` requires, and nothing fires unless time is advanced.
 *
 * @param {number} [start] the starting time in ms
 * @returns {object} the clock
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
    clearTimer(id) {
      timers.delete(id);
    },
    pending: () => timers.size,
    /**
     * @param {number} ms how far to move the clock
     * @returns {void}
     */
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

/**
 * @param {object} [overrides] options passed straight to the renderer
 * @returns {object} `{ doc, clock, guide, shows, hides, cancels }`
 */
function createHarness(overrides = {}) {
  const doc = createShimDocument();
  const clock = createClock();
  /** @type {object[]} */
  const shows = [];
  /** @type {object[]} */
  const hides = [];
  /** @type {object[]} */
  const cancels = [];
  const guide = createGuideRenderer({
    doc,
    layerParent: doc.body,
    trie: createVocabularyTrie(),
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onShow: (detail) => shows.push(detail),
    onHide: (detail) => hides.push(detail),
    onCancel: (detail) => cancels.push(detail),
    ...overrides,
  });
  return { doc, clock, guide, shows, hides, cancels };
}

/* ------------------------------------------------------------------ *
 * The engine harness — used only by section 8, where FR-02 lives
 * ------------------------------------------------------------------ */

/**
 * A DOM event target the tests dispatch into directly.
 *
 * @returns {object} the shim target
 */
function createEventTargetShim() {
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();
  return {
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    },
    /**
     * @param {object} event the event to deliver
     * @returns {object} the same event, after every listener has seen it
     */
    dispatch(event) {
      for (const handler of [...(listeners.get(event.type) ?? [])]) handler(event);
      return event;
    },
  };
}

/**
 * The real engine plus the renderer, wired the way `main.js` wires them after
 * P4-T12: the dwell watcher is armed at `pointerdown`, every sample is fed to
 * it, and **nothing anywhere suppresses the context menu** — FR-02 is the
 * trigger controller's alone, decided on distance.
 *
 * @param {object} [overrides] options passed straight to the renderer
 * @returns {object} the harness
 */
function createWiredHarness(overrides = {}) {
  const doc = createShimDocument();
  const clock = createClock();
  const surface = createEventTargetShim();
  const menuTarget = createEventTargetShim();
  /** @type {object[]} */
  const shows = [];
  /** @type {object[]} */
  const cancels = [];

  const guide = createGuideRenderer({
    doc,
    layerParent: doc.body,
    trie: createVocabularyTrie(),
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onShow: (detail) => shows.push(detail),
    onCancel: (detail) => cancels.push(detail),
    ...overrides,
  });

  const engine = createEngine({
    target: surface,
    contextMenuTarget: menuTarget,
    trie: createVocabularyTrie(),
    context: 'page',
    usePointerCapture: false,
    now: clock.now,
  });
  engine.attach();

  // main.js's three listeners, in main.js's order.
  surface.addEventListener('pointerdown', (event) =>
    guide.beginStroke({
      context: 'page',
      origin: { x: event.clientX, y: event.clientY },
      at: clock.now(),
    }),
  );
  surface.addEventListener('pointermove', (event) =>
    guide.sample({ x: event.clientX, y: event.clientY, at: clock.now() }),
  );
  surface.addEventListener('pointerup', () =>
    guide.endStroke({ reason: HIDE_RELEASE, at: clock.now() }),
  );

  /**
   * @param {string} type the event type
   * @param {object} fields `{ x, y, button, buttons }`
   * @returns {object} a synthetic pointer event that counts its own suppression
   */
  function pointerEvent(type, { x, y, button = 2, buttons = 2 }) {
    const event = {
      type,
      button,
      buttons,
      pointerId: 7,
      pointerType: 'mouse',
      clientX: x,
      clientY: y,
      timeStamp: clock.now(),
      prevented: 0,
      defaultPrevented: false,
      getCoalescedEvents: () => (type === 'pointermove' ? [event] : []),
      preventDefault() {
        event.prevented += 1;
        event.defaultPrevented = true;
      },
    };
    return event;
  }

  return {
    doc,
    clock,
    guide,
    engine,
    shows,
    cancels,
    /**
     * @param {{x: number, y: number}} [at] the press point
     * @returns {object} the dispatched event
     */
    press: (at = ORIGIN) => surface.dispatch(pointerEvent('pointerdown', at)),
    /**
     * @param {{x: number, y: number}} to where the pointer moved
     * @returns {object} the dispatched event
     */
    move: (to) => surface.dispatch(pointerEvent('pointermove', to)),
    /**
     * @param {{x: number, y: number}} at where the button came up
     * @returns {object} the dispatched event
     */
    release: (at) => surface.dispatch(pointerEvent('pointerup', { ...at, buttons: 0 })),
    /**
     * The platform's own `contextmenu`, fired after the release as Windows and
     * macOS do.
     *
     * @returns {object} the dispatched event, carrying its suppression count
     */
    contextMenu: () =>
      menuTarget.dispatch({
        type: 'contextmenu',
        prevented: 0,
        defaultPrevented: false,
        preventDefault() {
          this.prevented += 1;
          this.defaultPrevented = true;
        },
      }),
  };
}

/** The press point every test uses, far from any edge. */
const ORIGIN = Object.freeze({ x: 400, y: 300 });

/**
 * @param {object} element an element
 * @param {string} className the class to collect
 * @returns {object[]} its direct children carrying that class
 */
function childrenOf(element, className) {
  return element.children.filter((child) => child.className.split(' ').includes(className));
}

/* ------------------------------------------------------------------ *
 * 1 — FR-10: the 250 ms dwell, in both directions
 * ------------------------------------------------------------------ */

test('the guide is not drawn one millisecond before the dwell elapses (FR-10)', () => {
  const { doc, clock, guide, shows } = createHarness();

  guide.beginStroke({ context: 'link', origin: ORIGIN });
  assert.equal(guide.getState(), GUIDE_ARMED);

  clock.advance(DEFAULT_DWELL_MS - 1);

  assert.equal(guide.isVisible(), false);
  assert.equal(guide.getLayer(), null);
  assert.equal(shows.length, 0);
  // "Never before" is about creation, not visibility.
  assert.equal(doc.created.length, 0);
});

test('the guide is drawn the moment 250 ms of stillness completes (FR-10)', () => {
  const { doc, clock, guide, shows } = createHarness();

  guide.beginStroke({ context: 'link', origin: ORIGIN });
  clock.advance(DEFAULT_DWELL_MS);

  assert.equal(guide.getState(), GUIDE_VISIBLE);
  assert.equal(guide.isVisible(), true);
  assert.notEqual(guide.getLayer(), null);
  assert.equal(shows.length, 1);
  assert.equal(shows[0].context, 'link');
  assert.ok(doc.created.length > 0);
  assert.equal(doc.body.children.length, 1);
  assert.equal(doc.body.children[0].className.split(' ')[0], CLASS_LAYER);
});

test('a stroke completed in under 250 ms never shows the guide (FR-10, UC-02)', () => {
  const { doc, clock, guide, shows } = createHarness();

  guide.beginStroke({ context: 'page', origin: ORIGIN });
  // A fluid D,R stroke: four samples, 200 ms end to end.
  for (const [dx, dy, dt] of [
    [0, 20, 50],
    [0, 40, 50],
    [20, 40, 50],
    [40, 40, 50],
  ]) {
    clock.advance(dt);
    guide.sample({ x: ORIGIN.x + dx, y: ORIGIN.y + dy });
  }
  const summary = guide.endStroke({ reason: HIDE_RELEASE });

  assert.equal(summary.shown, false);
  assert.equal(summary.onsetAt, null);

  // Nothing pending can bloom after the fact, either.
  clock.advance(10_000);
  assert.equal(guide.isVisible(), false);
  assert.equal(guide.getLayer(), null);
  assert.equal(shows.length, 0);
  assert.equal(doc.created.length, 0);
  assert.equal(clock.pending(), 0);
});

test('the dwell is measured inside a stroke only — nothing blooms without one', () => {
  const { doc, clock, guide } = createHarness();

  clock.advance(10_000);

  assert.equal(guide.getState(), GUIDE_IDLE);
  assert.equal(guide.getLayer(), null);
  assert.equal(doc.created.length, 0);
  assert.equal(clock.pending(), 0);
});

/* ------------------------------------------------------------------ *
 * 2 — FR-10: 5 px of movement, and not the 10 px or 34 px gates
 * ------------------------------------------------------------------ */

test('the FR-10 thresholds are 250 ms and 5 px — not the 10 px arm or 34 px token gate', () => {
  const { guide } = createHarness();
  assert.deepEqual(guide.getThresholds(), { dwellMs: 250, dwellRadiusPx: 5, cancelRadiusPx: 10 });
  assert.equal(DEFAULT_DWELL_MS, 250);
  assert.equal(DEFAULT_DWELL_RADIUS_PX, 5);
  // FR-24's radius is the third number here and it is *not* a third threshold:
  // it is FR-01's arming gate, imported. The dwell radius stays its own thing.
  assert.equal(DEFAULT_CANCEL_RADIUS_PX, DEFAULT_MOVE_THRESHOLD_PX);
  assert.notEqual(DEFAULT_CANCEL_RADIUS_PX, DEFAULT_DWELL_RADIUS_PX);
});

test('movement under 5 px leaves the dwell window running (FR-10)', () => {
  const { clock, guide } = createHarness();

  guide.beginStroke({ context: 'link', origin: ORIGIN });
  clock.advance(240);
  const moved = guide.sample({ x: ORIGIN.x + 4, y: ORIGIN.y });

  assert.equal(moved.restarted, false);
  clock.advance(10);
  assert.equal(guide.isVisible(), true, 'a 4 px tremor is still "still"');
});

test('movement of 5 px or more restarts the dwell window (FR-10)', () => {
  const { clock, guide } = createHarness();

  guide.beginStroke({ context: 'link', origin: ORIGIN });
  clock.advance(240);
  const moved = guide.sample({ x: ORIGIN.x + 6, y: ORIGIN.y });
  assert.equal(moved.restarted, true);

  clock.advance(10);
  assert.equal(guide.isVisible(), false, 'the old window must not finish');
  clock.advance(DEFAULT_DWELL_MS - 11);
  assert.equal(guide.isVisible(), false);
  clock.advance(1);
  assert.equal(guide.isVisible(), true, 'the new window finishes 250 ms after the move');
});

/* ------------------------------------------------------------------ *
 * 3 — FR-11: every reachable command, and nothing else
 * ------------------------------------------------------------------ */

test('FR-11 acceptance: a link bloom is exactly the 4 link commands, paths D, U, L, R', () => {
  const { clock, guide } = createHarness();

  guide.beginStroke({ context: 'link', origin: ORIGIN });
  clock.advance(DEFAULT_DWELL_MS);

  const entries = guide.getEntries();
  assert.equal(entries.length, 4);
  assert.deepEqual(
    entries.map((entry) => entry.path.join(',')),
    ['D', 'U', 'L', 'R'],
  );
  assert.deepEqual(
    entries.map((entry) => entry.command),
    ['open-in-background-tab', 'open-in-new-window', 'copy-link', 'bookmark-link'],
  );
  assert.deepEqual(
    entries.map((entry) => entry.label),
    ['Open in background tab', 'Open in new window', 'Copy link', 'Bookmark link'],
  );

  // Nothing belonging to any other context appears — the whole point of FR-07.
  const foreign = new Set(
    ['page', 'image', 'selection'].flatMap((context) =>
      commandsForContext(context).map((command) => command.id),
    ),
  );
  for (const entry of entries) assert.equal(foreign.has(entry.command), false);

  // And the DOM says the same thing as the model.
  const layer = guide.getLayer();
  const nodes = childrenOf(layer, CLASS_ENTRY);
  assert.equal(nodes.length, 4);
  assert.deepEqual(
    nodes.map((node) => node.getAttribute('data-prism-path')),
    ['D', 'U', 'L', 'R'],
  );
  assert.deepEqual(
    nodes.map((node) => node.getAttribute('data-prism-command')),
    ['open-in-background-tab', 'open-in-new-window', 'copy-link', 'bookmark-link'],
  );
  for (const node of nodes) {
    const plates = childrenOf(node, CLASS_PLATE);
    assert.equal(plates.length, 1, 'one plate per command');
    assert.equal(childrenOf(node, CLASS_STEM).length, 1, 'one arm for a one-token path');
    const [path, label] = plates[0].children;
    assert.equal(path.className, CLASS_PATH);
    assert.ok(label.textContent.length > 0, 'every entry carries its command label');
  }
});

test('the guide renders what the trie returns and recomputes nothing', () => {
  const calls = [];
  const fixture = [
    { command: 'made-up-command', path: ['L'], tokens: ['L'] },
    { command: 'other-command', path: ['U', 'R'], tokens: ['U', 'R'] },
  ];
  const { clock, guide } = createHarness({
    trie: {
      reachableFrom(context, prefix) {
        calls.push({ context, prefix: [...prefix] });
        return fixture.map((entry) => ({ ...entry }));
      },
    },
    labelFor: (command) => `label:${command}`,
  });

  guide.beginStroke({ context: 'selection', origin: ORIGIN });
  clock.advance(DEFAULT_DWELL_MS);

  assert.deepEqual(calls, [{ context: 'selection', prefix: [] }]);
  assert.deepEqual(
    guide.getEntries().map((entry) => `${entry.command}/${entry.path.join(',')}/${entry.label}`),
    ['made-up-command/L/label:made-up-command', 'other-command/U,R/label:other-command'],
  );
});

test('a dwell with nothing reachable draws nothing at all', () => {
  const { doc, clock, guide, shows } = createHarness({
    trie: { reachableFrom: () => [] },
  });

  guide.beginStroke({ context: 'page', origin: ORIGIN });
  clock.advance(10_000);

  assert.equal(guide.isVisible(), false);
  assert.equal(guide.getLayer(), null);
  assert.equal(shows.length, 0);
  assert.equal(doc.created.length, 0);
});

/* ------------------------------------------------------------------ *
 * 4 — FR-13: in A and C the layer is never created
 * ------------------------------------------------------------------ */

test('a guide-off condition creates no layer, for any dwell of any length (FR-13)', () => {
  let trieCalls = 0;
  const { doc, clock, guide, shows } = createHarness({
    guideAllowed: false,
    trie: {
      reachableFrom() {
        trieCalls += 1;
        return [];
      },
    },
  });

  assert.equal(guide.isGuideAllowed(), false);
  guide.beginStroke({ context: 'link', origin: ORIGIN });
  assert.equal(clock.pending(), 0, 'no dwell timer is even armed');

  clock.advance(10_000);
  guide.sample({ x: ORIGIN.x + 40, y: ORIGIN.y });
  clock.advance(10_000);

  assert.equal(guide.isVisible(), false);
  assert.equal(guide.getLayer(), null);
  assert.deepEqual(guide.getEntries(), []);
  assert.equal(shows.length, 0);
  assert.equal(trieCalls, 0);
  // Not hidden — not created. Zero elements, zero children, ever.
  assert.equal(doc.created.length, 0);
  assert.equal(doc.body.children.length, 0);

  const summary = guide.endStroke({ reason: HIDE_RELEASE });
  assert.equal(summary.shown, false);
  assert.equal(summary.onsetAt, null);
});

test('guide permission is latched per stroke, so a switch cannot leak a layer (FR-13, FR-15)', () => {
  const { doc, clock, guide } = createHarness({ guideAllowed: true });

  guide.beginStroke({ context: 'link', origin: ORIGIN, guideAllowed: false });
  clock.advance(10_000);
  assert.equal(guide.getLayer(), null);
  assert.equal(doc.created.length, 0);
  guide.endStroke({ reason: HIDE_RELEASE });

  guide.beginStroke({ context: 'link', origin: ORIGIN, guideAllowed: true });
  clock.advance(DEFAULT_DWELL_MS);
  assert.equal(guide.isVisible(), true);
});

test('the renderer installs no listeners and takes no pointer capture (FR-03, LOFI §2.2 rule 4)', () => {
  const stripped = GUIDE_SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
  assert.equal(/addEventListener/.test(stripped), false);
  assert.equal(/setPointerCapture/.test(stripped), false);
});

test('the layer is display-only: non-interactive and hidden from assistive tech', () => {
  const { clock, guide } = createHarness();

  guide.beginStroke({ context: 'link', origin: ORIGIN });
  clock.advance(DEFAULT_DWELL_MS);

  const layer = guide.getLayer();
  assert.equal(layer.style.pointerEvents, 'none');
  assert.equal(layer.getAttribute('aria-hidden'), 'true');
});

/* ------------------------------------------------------------------ *
 * 5 — teardown on release and on abandonment
 * ------------------------------------------------------------------ */

test('the guide is removed from the DOM on release, not merely hidden (SRS §5.1)', () => {
  const { doc, clock, guide, hides } = createHarness();

  guide.beginStroke({ context: 'link', origin: ORIGIN });
  clock.advance(DEFAULT_DWELL_MS);
  const layer = guide.getLayer();
  assert.equal(doc.body.children.length, 1);

  const summary = guide.endStroke({ reason: HIDE_RELEASE, at: 9_999 });

  assert.equal(summary.reason, HIDE_RELEASE);
  assert.equal(summary.shown, true);
  assert.equal(typeof summary.onsetAt, 'number');
  assert.equal(guide.getState(), GUIDE_IDLE);
  assert.equal(guide.getLayer(), null);
  assert.equal(guide.getModel(), null);
  assert.equal(doc.body.children.length, 0, 'the layer is gone, not hidden');
  assert.equal(layer.parentNode, null);
  assert.equal(clock.pending(), 0, 'the dwell timer is cancelled too');
  assert.equal(hides.length, 1);
  assert.equal(hides[0].reason, HIDE_RELEASE);
});

test('the guide is removed on abandonment as well (FR-16)', () => {
  const { doc, clock, guide, hides } = createHarness();

  guide.beginStroke({ context: 'page', origin: ORIGIN });
  clock.advance(DEFAULT_DWELL_MS);
  assert.equal(guide.isVisible(), true);

  const summary = guide.endStroke({ reason: HIDE_ABANDONED });

  assert.equal(summary.reason, HIDE_ABANDONED);
  assert.equal(doc.body.children.length, 0);
  assert.equal(guide.getState(), GUIDE_IDLE);
  assert.equal(hides[0].reason, HIDE_ABANDONED);
});

test('a second stroke tears the first one down rather than stacking layers', () => {
  const { doc, clock, guide } = createHarness();

  guide.beginStroke({ context: 'link', origin: ORIGIN });
  clock.advance(DEFAULT_DWELL_MS);
  guide.beginStroke({ context: 'page', origin: { x: 100, y: 120 } });

  assert.equal(doc.body.children.length, 0);
  clock.advance(DEFAULT_DWELL_MS);
  assert.equal(doc.body.children.length, 1);
  assert.deepEqual(guide.getAnchor(), { x: 100, y: 120 });
});

/* ------------------------------------------------------------------ *
 * 6 — the anchor: once, at the stroke origin (DECISIONS OQ-1, SRS §5.1)
 * ------------------------------------------------------------------ */

test('the guide is anchored at the pointerdown point, not where the pointer now is (OQ-1)', () => {
  const { clock, guide } = createHarness();

  // Armed at 10 px (FR-01) and already 40 px down the page — one token gone by.
  guide.beginStroke({
    context: 'page',
    origin: ORIGIN,
    point: { x: ORIGIN.x, y: ORIGIN.y + 40 },
  });
  clock.advance(120);
  guide.sample({ x: ORIGIN.x + 1, y: ORIGIN.y + 42 });
  clock.advance(DEFAULT_DWELL_MS);

  const layer = guide.getLayer();
  assert.equal(guide.isVisible(), true);
  assert.deepEqual(guide.getAnchor(), { x: 400, y: 300 });
  assert.equal(layer.style.left, '400px');
  assert.equal(layer.style.top, '300px');
  assert.equal(layer.style.position, 'fixed');
  // Not the tokenizer's anchor, which would have advanced 34 px by now.
  assert.notEqual(layer.style.top, '334px');
  assert.notEqual(layer.style.top, '342px');
});

/* ------------------------------------------------------------------ *
 * 7 — the partially matched path (SRS §5.1, LOFI §2.3, §2.4)
 * ------------------------------------------------------------------ */

test('a mid-stroke bloom shows the node reached, with the consumed path distinguished', () => {
  const { clock, guide } = createHarness();

  // Page context after one D: scroll-to-bottom is bound here, close-tab is one
  // R away. That is what `reachableFrom('page', ['D'])` returns, verbatim.
  guide.beginStroke({ context: 'page', origin: ORIGIN, prefix: ['D'] });
  clock.advance(DEFAULT_DWELL_MS);

  const entries = guide.getEntries();
  assert.deepEqual(
    entries.map((entry) => `${entry.command}/${entry.pathText}`),
    [`scroll-to-bottom/${RELEASE_LABEL}`, 'close-tab/R'],
  );

  const layer = guide.getLayer();
  assert.ok(
    layer.className.split(' ').includes(CLASS_LAYER_MATCHED),
    'the layer is marked as carrying a partial match',
  );

  const trails = childrenOf(layer, CLASS_TRAIL);
  assert.equal(trails.length, 1, 'the consumed prefix is drawn once, as the trail');
  const chips = childrenOf(trails[0], CLASS_CHIP);
  assert.equal(chips.length, 1);
  assert.equal(chips[0].textContent, 'D', 'the chip shows what the system heard');

  const releasePlate = childrenOf(layer, CLASS_ENTRY)[0].children.find((child) =>
    child.className.split(' ').includes(CLASS_PLATE_RELEASE),
  );
  assert.notEqual(releasePlate, undefined, 'a command bound to this node says so');
});

test('a remaining path continues the origin-anchored polyline, it is not redrawn (OQ-1)', () => {
  const model = layoutGuide({
    entries: [{ command: 'close-tab', path: ['R'], tokens: ['D', 'R'] }],
    prefix: ['D'],
    anchor: ORIGIN,
  });

  assert.equal(model.entries.length, 1);
  const [segment] = model.entries[0].segments;
  const half = GUIDE_GEOMETRY.stemPx / 2;

  // The D stem ended at (0, 120) from the origin; the surviving R segment
  // starts exactly there and runs on, rather than starting from a new centre.
  assert.equal(segment.token, 'R');
  assert.equal(segment.index, 1);
  assert.equal(segment.x, 0);
  assert.equal(segment.y, GUIDE_GEOMETRY.armPx - half);
  assert.equal(segment.width, GUIDE_GEOMETRY.segmentPx);
  assert.deepEqual(model.anchor, { x: 400, y: 300 });

  // The consumed D is the trail, on the same line, from the dead zone outward.
  assert.equal(model.trail.segments.length, 1);
  assert.equal(model.trail.segments[0].y, GUIDE_GEOMETRY.deadZonePx);
  assert.equal(
    model.trail.segments[0].height,
    GUIDE_GEOMETRY.armPx - GUIDE_GEOMETRY.deadZonePx,
  );
});

/* ------------------------------------------------------------------ *
 * 8 — geometry: the occlusion rules that keep the stroke legible
 * ------------------------------------------------------------------ */

test('nothing is painted inside the 48 px dead zone (LOFI §2.2 rule 1)', () => {
  const model = layoutGuide({
    entries: createVocabularyTrie().reachableFrom('page', []),
    anchor: { x: 0, y: 0 },
  });

  for (const entry of model.entries) {
    for (const segment of entry.segments) {
      const nearestX = Math.min(Math.max(0, segment.x), segment.x + segment.width);
      const nearestY = Math.min(Math.max(0, segment.y), segment.y + segment.height);
      const distance = Math.hypot(nearestX, nearestY);
      assert.ok(
        distance >= GUIDE_GEOMETRY.deadZonePx - 0.001,
        `${entry.command} paints ${distance.toFixed(1)} px from the origin`,
      );
    }
  }
});

test('no plate sits in a corridor, so the stroke is drawn over clear pixels (LOFI §2.2 rule 2)', () => {
  const model = layoutGuide({
    entries: createVocabularyTrie().reachableFrom('page', []),
    anchor: { x: 0, y: 0 },
  });
  const { corridorPx, armPx, plateWidthPx, plateHeightPx } = GUIDE_GEOMETRY;

  for (const entry of model.entries) {
    const box = {
      left: entry.plate.x + entry.plate.translateX * plateWidthPx,
      top: entry.plate.y + entry.plate.translateY * plateHeightPx,
    };
    box.right = box.left + plateWidthPx;
    box.bottom = box.top + plateHeightPx;

    const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const vertical = { left: -corridorPx, right: corridorPx, top: -armPx, bottom: armPx };
    const horizontal = { left: -armPx, right: armPx, top: -corridorPx, bottom: corridorPx };

    assert.equal(overlaps(box, vertical), false, `${entry.command} crosses the vertical corridor`);
    assert.equal(overlaps(box, horizontal), false, `${entry.command} crosses the horizontal corridor`);
  }
});

test('plates pinwheel clockwise unless an edge forces the mirror (LOFI §2.2 rule 3, §2.5)', () => {
  const entries = createVocabularyTrie().reachableFrom('link', []);

  const open = layoutGuide({ entries, anchor: ORIGIN });
  for (const entry of open.entries) {
    assert.equal(entry.plate.side, 'cw');
    assert.equal(entry.plate.clamped, false);
  }

  // A left edge 200 px from the origin: the D plate's clockwise side (left of
  // its own stem) no longer fits, so that one arm mirrors — and only that one.
  const clamped = layoutGuide({
    entries,
    anchor: ORIGIN,
    bounds: { left: 200, top: 0, right: 1_400, bottom: 900 },
  });
  const byCommand = new Map(clamped.entries.map((entry) => [entry.command, entry]));
  assert.equal(byCommand.get('open-in-background-tab').plate.side, 'ccw');
  assert.equal(byCommand.get('open-in-background-tab').plate.clamped, true);
  assert.equal(byCommand.get('open-in-new-window').plate.side, 'cw');
  assert.equal(byCommand.get('bookmark-link').plate.side, 'cw');
});

/* ------------------------------------------------------------------ *
 * 8b — W-T41: plate placement rules A, B and C (LOFI §2.2 rule 3, §2.3)
 * ------------------------------------------------------------------ *
 * A: an elbow's plate sits beyond the elbow's end, centred on its line.
 * B: a single stroke whose stem carries elbows sits beyond the stem's end,
 *    centred on the axis. C: a stem without elbows keeps the pinwheel.
 * Boxes are the renderer's nominal 200 x 52, from the stroke origin.
 */

/**
 * @param {object} plate a layout entry's plate
 * @returns {{left: number, top: number, right: number, bottom: number}} its nominal box
 */
function nominalBox(plate) {
  const left = plate.x + plate.translateX * GUIDE_GEOMETRY.plateWidthPx;
  const top = plate.y + plate.translateY * GUIDE_GEOMETRY.plateHeightPx;
  return {
    left,
    top,
    right: left + GUIDE_GEOMETRY.plateWidthPx,
    bottom: top + GUIDE_GEOMETRY.plateHeightPx,
  };
}

/**
 * @param {object} model a layout model
 * @returns {Map<string, object>} its entries by their whole token sequence
 */
function byTokens(model) {
  return new Map(model.entries.map((entry) => [entry.tokens.join(','), entry]));
}

/**
 * The pinwheel spot of a first-token arm (rule C), as it has been since
 * Phase 4: `plateOffsetPx` clockwise of the R1 tip, growing outward.
 */
const PINWHEEL = Object.freeze({
  U: Object.freeze({ x: 32, y: -120, translateX: 0, translateY: -1 }),
  R: Object.freeze({ x: 120, y: 32, translateX: 0, translateY: 0 }),
  D: Object.freeze({ x: -32, y: 120, translateX: -1, translateY: 0 }),
  L: Object.freeze({ x: -120, y: -32, translateX: -1, translateY: -1 }),
});

test('W-T41 plateSideFor: an elbow (A) and a stem with elbows (B) sit beyond; a bare stem (C) pinwheels', () => {
  const page = [['D'], ['D', 'R'], ['U'], ['U', 'R'], ['L'], ['R']];
  assert.equal(plateSideFor(['D', 'R'], page), PLATE_BEYOND, 'rule A');
  assert.equal(plateSideFor(['U', 'R'], page), PLATE_BEYOND, 'rule A');
  assert.equal(plateSideFor(['U'], page), PLATE_BEYOND, 'rule B: U carries U,R');
  assert.equal(plateSideFor(['D'], page), PLATE_BEYOND, 'rule B: D carries D,R');
  assert.equal(plateSideFor(['L'], page), PLATE_CW, 'rule C');
  assert.equal(plateSideFor(['R'], page), PLATE_CW, 'rule C: R begins no elbow, it ends two');
  assert.equal(plateSideFor(['U'], [['U'], ['D'], ['L'], ['R']]), PLATE_CW, 'the link column has no elbows');
  assert.equal(plateSideFor(['U']), PLATE_CW, 'no siblings, no elbows');
  assert.equal(plateSideFor(['D', 'R']), PLATE_BEYOND, 'an elbow is an elbow on its own');
  assert.throws(() => plateSideFor('U'), /tokens/);
});

test('W-T41 plateAttachment: beyond is centred on the line past the tip; the pinwheel is unchanged', () => {
  const size = { width: 200, height: 52 };
  const up = plateAttachment({ x: 0, y: -120 }, { x: 0, y: -1 }, PLATE_BEYOND, size, 32);
  assert.deepEqual(up, {
    x: 0,
    y: -152,
    translateX: -0.5,
    translateY: -1,
    box: { left: -100, top: -204, width: 200, height: 52 },
  });
  const left = plateAttachment({ x: -72, y: 120 }, { x: -1, y: 0 }, PLATE_BEYOND, size, 32);
  assert.deepEqual(left.box, { left: -304, top: 94, width: 200, height: 52 });
  // Pulled back along its own line, still centred on it.
  const pulled = plateAttachment({ x: 72, y: 120 }, { x: 1, y: 0 }, PLATE_BEYOND, size, 32, 40);
  assert.deepEqual([pulled.x, pulled.y, pulled.translateX, pulled.translateY], [64, 120, 0, -0.5]);
  // Rule C and its mirror, exactly the Phase 4 pinwheel.
  const cw = plateAttachment({ x: 0, y: -120 }, { x: 0, y: -1 }, PLATE_CW, size, 32);
  assert.deepEqual([cw.x, cw.y, cw.translateX, cw.translateY], [32, -120, 0, -1]);
  const ccw = plateAttachment({ x: 0, y: -120 }, { x: 0, y: -1 }, PLATE_CCW, size, 32);
  assert.deepEqual([ccw.x, ccw.y, ccw.translateX, ccw.translateY], [-32, -120, -1, -1]);
});

test('W-T41 (1) study page: U and D centred beyond R1, U,R and D,R right of their elbow ends, L and R unchanged', () => {
  const model = layoutGuide({ entries: createVocabularyTrie().reachableFrom('page', []), anchor: ORIGIN });
  const entries = byTokens(model);
  const { armPx, segmentPx, plateOffsetPx, plateHeightPx } = GUIDE_GEOMETRY;
  for (const entry of model.entries) {
    assert.equal(entry.plate.clamped, false, `${entry.command} is on its own spot`);
  }

  // Rule B: centred on the axis, beyond the stem's end — past R1.
  for (const [token, sign] of [
    ['U', -1],
    ['D', 1],
  ]) {
    const { plate } = entries.get(token);
    const box = nominalBox(plate);
    assert.equal(plate.side, PLATE_BEYOND, `${token} sits beyond its stem`);
    assert.equal(plate.x, 0, `${token} anchor is on the axis`);
    assert.equal((box.left + box.right) / 2, 0, `${token} box is centred on the axis`);
    assert.equal(plate.y, sign * (armPx + plateOffsetPx));
    const near = sign < 0 ? -box.bottom : box.top;
    assert.ok(near > armPx, `${token} plate starts past R1 (${near} px)`);
  }

  // Rule A: right of the elbow's end, centred on the elbow line.
  for (const [tokens, sign] of [
    ['U,R', -1],
    ['D,R', 1],
  ]) {
    const { plate } = entries.get(tokens);
    const box = nominalBox(plate);
    assert.equal(plate.side, PLATE_BEYOND);
    assert.equal(box.left, segmentPx + plateOffsetPx, `${tokens} plate is right of the elbow end`);
    assert.equal((box.top + box.bottom) / 2, sign * armPx, `${tokens} plate is centred on the elbow line`);
    assert.equal(box.bottom - box.top, plateHeightPx);
  }

  // Rule C: L and R pinwheel exactly as before.
  for (const token of ['L', 'R']) {
    const { plate } = entries.get(token);
    assert.equal(plate.side, PLATE_CW);
    assert.deepEqual(
      { x: plate.x, y: plate.y, translateX: plate.translateX, translateY: plate.translateY },
      PINWHEEL[token],
    );
  }

  // No single-stroke plate sits beside a sibling elbow's plate: no two plates
  // overlap at all, and U / D share no column with the elbow plates.
  const boxes = model.entries.map((entry) => [entry.command, nominalBox(entry.plate)]);
  for (const [a, boxA] of boxes) {
    for (const [b, boxB] of boxes) {
      if (a === b) continue;
      const apart =
        boxA.right <= boxB.left ||
        boxB.right <= boxA.left ||
        boxA.bottom <= boxB.top ||
        boxB.bottom <= boxA.top;
      assert.ok(apart, `${a} overlaps ${b}`);
    }
  }
  for (const stem of ['U', 'D']) {
    const box = nominalBox(entries.get(stem).plate);
    for (const elbow of ['U,R', 'D,R']) {
      assert.ok(box.right <= nominalBox(entries.get(elbow).plate).left, `${stem} is not beside ${elbow}`);
    }
  }
});

test('W-T41 (1) the painted U plate is centred above its stem, the elbow plate centred on its line', () => {
  const { guide, clock, doc } = createHarness();
  guide.beginStroke({ context: 'page', origin: ORIGIN });
  clock.advance(DEFAULT_DWELL_MS);
  const layer = doc.body.children[0];
  const plateOf = (tokens) =>
    childrenOf(layer, CLASS_ENTRY)
      .find((node) => node.getAttribute('data-prism-tokens') === tokens)
      .children.find((child) => child.className === CLASS_PLATE);
  assert.equal(plateOf('U').style.transform, 'translate(-50%, -100%)');
  assert.equal(plateOf('U').style.left, '0px');
  assert.equal(plateOf('D').style.transform, 'translate(-50%, 0%)');
  assert.equal(plateOf('U,R').style.transform, 'translate(0%, -50%)');
  assert.equal(
    plateOf('D,R').style.left,
    `${GUIDE_GEOMETRY.segmentPx + GUIDE_GEOMETRY.plateOffsetPx}px`,
  );
  assert.equal(plateOf('D,R').style.top, `${GUIDE_GEOMETRY.armPx}px`);
  assert.equal(plateOf('L').style.transform, 'translate(-100%, -100%)', 'rule C is untouched');
  guide.endStroke();
});

test('W-T41 (3) link, image and selection: every plate keeps its pinwheel spot', () => {
  const trie = createVocabularyTrie();
  for (const context of ['link', 'image', 'selection']) {
    const model = layoutGuide({ entries: trie.reachableFrom(context, []), anchor: ORIGIN });
    assert.ok(model.entries.length > 0);
    for (const entry of model.entries) {
      const { plate } = entry;
      assert.equal(entry.tokens.length, 1, `${context} has no elbows in the study vocabulary`);
      assert.equal(plate.side, PLATE_CW, `${context} ${entry.command}`);
      assert.equal(plate.clamped, false);
      assert.deepEqual(
        { x: plate.x, y: plate.y, translateX: plate.translateX, translateY: plate.translateY },
        PINWHEEL[entry.tokens[0]],
        `${context} ${entry.command}`,
      );
    }
  }
});

test('W-T41 (4) prune after D: the D,R plate keeps its position (FR-12)', () => {
  const trie = createVocabularyTrie();
  const nearRight = { left: 0, top: 0, right: ORIGIN.x + 260, bottom: 900 };
  for (const bounds of [null, nearRight]) {
    const bloom = layoutGuide({ entries: trie.reachableFrom('page', []), anchor: ORIGIN, bounds });
    const afterD = layoutGuide({
      entries: trie.reachableFrom('page', ['D']),
      prefix: ['D'],
      anchor: ORIGIN,
      bounds,
    });
    const before = byTokens(bloom).get('D,R');
    const after = byTokens(afterD).get('D,R');
    assert.deepEqual(after.path, ['R'], 'it lost the consumed token');
    assert.deepEqual(after.plate, before.plate, `the plate stayed put (${bounds === null ? 'unbounded' : 'near the right edge'})`);
    assert.equal(after.plate.side, PLATE_BEYOND);
  }
  // With the right edge 260 px away the plate is pulled back along its own
  // line — not mirrored — and that pull survives the prune too.
  const near = layoutGuide({ entries: trie.reachableFrom('page', []), anchor: ORIGIN, bounds: nearRight });
  const pulled = byTokens(near).get('D,R').plate;
  assert.equal(pulled.side, PLATE_BEYOND);
  assert.equal(pulled.pulled, true);
  assert.equal(pulled.y, GUIDE_GEOMETRY.armPx, 'still centred on the elbow line');
  assert.equal(nominalBox(pulled).right, 260, 'pulled just far enough');
});

test('W-T41 (5) at 1280 x 720 the fallbacks keep every plate inside, at press points near each edge', () => {
  const trie = createVocabularyTrie();
  const bounds = { left: 0, top: 0, right: 1280, bottom: 720 };
  let pulledBeyond = 0;
  let mirroredBeyond = 0;
  for (const [edge, anchor] of [
    ['top', { x: 640, y: 110 }],
    ['bottom', { x: 640, y: 610 }],
    ['left', { x: 260, y: 360 }],
    ['right', { x: 1020, y: 360 }],
  ]) {
    for (const context of ['page', 'link', 'image', 'selection']) {
      const model = layoutGuide({ entries: trie.reachableFrom(context, []), anchor, bounds });
      const sequences = model.entries.map((entry) => entry.tokens);
      for (const entry of model.entries) {
        const box = nominalBox(entry.plate);
        const name = `${edge} ${context} ${entry.command}`;
        assert.ok(anchor.x + box.left >= 0 && anchor.x + box.right <= 1280, `${name}: x`);
        assert.ok(anchor.y + box.top >= 0 && anchor.y + box.bottom <= 720, `${name}: y`);
        if (plateSideFor(entry.tokens, sequences) !== PLATE_BEYOND) continue;
        if (entry.plate.side === PLATE_BEYOND && entry.plate.pulled) pulledBeyond += 1;
        if (entry.plate.side !== PLATE_BEYOND) mirroredBeyond += 1;
      }
    }
  }
  assert.ok(pulledBeyond > 0, 'some rule A plate was pulled inward along its own line');
  assert.ok(mirroredBeyond > 0, 'and some rule A/B plate had to be mirrored');
});

test('layoutGuide is pure and refuses a token it cannot draw', () => {
  const entries = [{ command: 'x', path: ['D'], tokens: ['D'] }];
  const first = layoutGuide({ entries, anchor: ORIGIN });
  const second = layoutGuide({ entries, anchor: ORIGIN });
  assert.deepEqual(first.entries[0].segments, second.entries[0].segments);
  assert.equal(Object.isFrozen(first.entries), true);

  assert.throws(
    () => layoutGuide({ entries: [{ command: 'x', path: ['Z'], tokens: ['Z'] }] }),
    /unknown direction token/,
  );
});

/* ------------------------------------------------------------------ *
 * 9 — construction contract
 * ------------------------------------------------------------------ */

test('the renderer refuses a missing document or a trie that cannot answer FR-11', () => {
  assert.throws(() => createGuideRenderer({}), /document/);
  assert.throws(
    () => createGuideRenderer({ doc: createShimDocument(), trie: {} }),
    /reachableFrom/,
  );
});

test('beginStroke requires a context and a real origin point', () => {
  const { guide } = createHarness();
  assert.throws(() => guide.beginStroke({ origin: ORIGIN }), /context/);
  assert.throws(() => guide.beginStroke({ context: 'link' }), /origin/);
  assert.throws(() => guide.beginStroke({ context: 'link', origin: { x: 1 } }), /origin/);
});

/* ------------------------------------------------------------------ *
 * 10 — press-and-hold, through the real engine (FR-10 amended, FR-02)
 * ------------------------------------------------------------------ */

test('press-and-hold blooms the guide without ever crossing the 10 px arm (FR-10)', () => {
  const harness = createWiredHarness();
  const { doc, clock, guide, engine, shows } = harness;

  harness.press(ORIGIN);
  // The pointer has not moved at all: FR-01 has not armed, and under the old
  // reading of FR-10 nothing could ever bloom from here.
  assert.equal(engine.getState(), STATE_PENDING);
  assert.equal(engine.getMaxDistancePx(), 0);
  assert.equal(guide.getState(), GUIDE_ARMED, 'the dwell watcher armed at the press');

  clock.advance(DEFAULT_DWELL_MS);

  assert.equal(guide.isVisible(), true, 'a held press blooms');
  assert.equal(engine.getState(), STATE_PENDING, 'and capture still has not armed');
  assert.equal(engine.getMaxDistancePx(), 0);
  assert.equal(shows.length, 1);
  assert.equal(doc.body.children.length, 1);
  assert.deepEqual(
    guide.getEntries().map((entry) => entry.command).sort(),
    commandsForContext('page').map((command) => command.id).sort(),
    'FR-11: the whole page column, from the root',
  );
});

test('a stroke completed in under 250 ms still never shows the guide (FR-10, UC-02)', () => {
  const harness = createWiredHarness();
  const { doc, clock, guide, engine, shows } = harness;

  harness.press(ORIGIN);
  // A fluid D,R: four samples, 200 ms end to end — the guide must stay away.
  for (const [dx, dy] of [
    [0, 20],
    [0, 40],
    [20, 40],
    [40, 40],
  ]) {
    clock.advance(50);
    harness.move({ x: ORIGIN.x + dx, y: ORIGIN.y + dy });
  }
  harness.release({ x: ORIGIN.x + 40, y: ORIGIN.y + 40 });

  assert.equal(shows.length, 0);
  assert.equal(doc.created.length, 0);
  assert.equal(guide.getState(), GUIDE_IDLE);
  assert.equal(clock.pending(), 0, 'nothing is left pending to bloom after the fact');
  assert.deepEqual(engine.getLastResult().tokens, ['D', 'R']);
  assert.equal(engine.getLastResult().command, 'close-tab', 'recognition is unaffected');
});

test('FR-02 REGRESSION: a guide that bloomed during the hold still gets its menu', () => {
  const harness = createWiredHarness();
  const { clock, guide, engine } = harness;

  // Press, hold 300 ms so the guide blooms, release under 10 px.
  harness.press(ORIGIN);
  clock.advance(300);
  assert.equal(guide.isVisible(), true, 'the guide bloomed during the hold');

  harness.move({ x: ORIGIN.x + 4, y: ORIGIN.y + 3 }); // 5 px: inside FR-02's gate
  harness.release({ x: ORIGIN.x + 4, y: ORIGIN.y + 3 });

  assert.equal(engine.getState(), STATE_IDLE);
  assert.equal(engine.getLastResult().status, 'unarmed', 'FR-01: never a gesture');
  assert.equal(guide.getLayer(), null, 'and the guide is gone before the menu opens');

  const menu = harness.contextMenu();

  // The whole point of the ruling: the menu is NOT suppressed, however long the
  // press was held and whether or not a guide was on screen while it was.
  assert.equal(menu.prevented, 0, 'preventDefault was never called');
  assert.equal(menu.defaultPrevented, false);
  assert.equal(engine.controller.isMenuSuppressionLatched(), false);
  assert.equal(engine.getLastLogEntry('contextmenu').suppressed, false);
});

test('a held press that then drags past 10 px still suppresses the menu (FR-02)', () => {
  const harness = createWiredHarness();
  const { clock, guide, engine } = harness;

  harness.press(ORIGIN);
  clock.advance(300);
  assert.equal(guide.isVisible(), true);
  harness.move({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  harness.release({ x: ORIGIN.x, y: ORIGIN.y + 40 });

  const menu = harness.contextMenu();

  // Distance decides, and only distance — which is what makes the test above
  // an assertion about the guide rather than about a menu that never opens.
  assert.equal(menu.prevented, 1);
  assert.equal(engine.getLastResult().command, 'scroll-to-bottom');
});

test('a press-and-hold in a guide-off condition arms no timer and builds nothing (FR-13)', () => {
  const harness = createWiredHarness({ guideAllowed: false });
  const { doc, clock, guide, engine, shows } = harness;

  harness.press(ORIGIN);
  assert.equal(clock.pending(), 0, 'no dwell timer is even armed');

  clock.advance(10_000);

  assert.equal(guide.isVisible(), false);
  assert.equal(guide.getLayer(), null);
  assert.equal(shows.length, 0);
  // Not hidden — never created. This is the assertion "hidden" would pass.
  assert.equal(doc.created.length, 0);
  assert.equal(doc.body.children.length, 0);

  // …while capture, tokenization and matching stay fully functional (FR-13).
  harness.move({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  harness.release({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  assert.equal(engine.getLastResult().command, 'scroll-to-bottom');
  assert.equal(doc.created.length, 0);
});

/* ------------------------------------------------------------------ *
 * 11 — the return-to-origin cancel (FR-24)
 * ------------------------------------------------------------------ */

test('the cancel radius is FR-01 own 10 px gate, not a new constant (FR-24)', () => {
  assert.equal(DEFAULT_CANCEL_RADIUS_PX, DEFAULT_MOVE_THRESHOLD_PX);
  assert.equal(DEFAULT_CANCEL_RADIUS_PX, 10);

  // "Within 10 px" is inclusive, because FR-01 arms on *more than* 10 px.
  assert.equal(isReturnToOrigin(ORIGIN, { x: ORIGIN.x, y: ORIGIN.y + 10 }), true);
  assert.equal(isReturnToOrigin(ORIGIN, { x: ORIGIN.x, y: ORIGIN.y + 11 }), false);
  assert.equal(isReturnToOrigin(ORIGIN, { x: ORIGIN.x + 6, y: ORIGIN.y + 8 }), true);
});

test('returning within 10 px of the press origin reports a cancel (FR-24)', () => {
  const { clock, guide, cancels } = createHarness();

  guide.beginStroke({ context: 'page', origin: ORIGIN, at: clock.now() });
  clock.advance(20);

  // Out to one token's worth of travel…
  assert.equal(guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 40 }).cancelled, false);
  // …and back. Exactly 10 px from the origin is still "returned".
  const back = guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 10 });

  assert.equal(back.cancelled, true);
  assert.equal(cancels.length, 1);
  assert.equal(cancels[0].context, 'page');
  assert.deepEqual(cancels[0].origin, ORIGIN);
  assert.equal(cancels[0].radiusPx, DEFAULT_CANCEL_RADIUS_PX);
  assert.equal(cancels[0].shown, false, 'nothing had bloomed yet');
  assert.equal(guide.getCancelCount(), 1);

  // Sitting on the origin does not cancel again: it has to leave first.
  assert.equal(guide.sample({ x: ORIGIN.x + 2, y: ORIGIN.y }).cancelled, false);
  assert.equal(guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 9 }).cancelled, false);
  assert.equal(cancels.length, 1);

  // Out and back a second time is a second cancel.
  guide.sample({ x: ORIGIN.x + 40, y: ORIGIN.y });
  assert.equal(guide.sample({ x: ORIGIN.x + 3, y: ORIGIN.y }).cancelled, true);
  assert.equal(guide.getCancelCount(), 2);
});

test('a press that never leaves the 10 px radius cancels nothing (FR-24)', () => {
  const { guide, cancels } = createHarness();

  guide.beginStroke({ context: 'page', origin: ORIGIN });
  for (const [dx, dy] of [
    [2, 0],
    [0, 6],
    [4, 4],
    [0, 0],
  ]) {
    assert.equal(guide.sample({ x: ORIGIN.x + dx, y: ORIGIN.y + dy }).cancelled, false);
  }
  assert.equal(cancels.length, 0);
  assert.equal(guide.getCancelCount(), 0);
});

test('after a cancel the bloom shows the full reachable set again (FR-24, FR-11)', () => {
  const { clock, guide } = createHarness();

  // A stroke that has already heard D — one page command away from two others.
  guide.beginStroke({ context: 'page', origin: ORIGIN, prefix: ['D'] });
  clock.advance(20);
  guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  assert.equal(guide.sample({ x: ORIGIN.x + 4, y: ORIGIN.y }).cancelled, true);

  clock.advance(DEFAULT_DWELL_MS);

  assert.equal(guide.isVisible(), true);
  assert.deepEqual(
    guide.getEntries().map((entry) => entry.command).sort(),
    commandsForContext('page').map((command) => command.id).sort(),
    'the prefix went back to the root of the page trie',
  );
  assert.deepEqual(guide.getModel().prefix, []);
  assert.equal(guide.getModel().trail, null, 'nothing has been heard, so no trail is drawn');
  assert.equal(guide.getLayer().className.split(' ').includes(CLASS_LAYER_MATCHED), false);
});

test('a guide-off stroke still reports the cancel, and still creates nothing (FR-13, FR-24)', () => {
  const { doc, clock, guide, cancels } = createHarness({ guideAllowed: false });

  guide.beginStroke({ context: 'page', origin: ORIGIN });
  clock.advance(10_000);
  guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  const back = guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 4 });

  // Taking a stroke back is recognition behaviour: A and C must recognise
  // exactly as B and D do, or the conditions differ in more than guidance.
  assert.equal(back.cancelled, true);
  assert.equal(cancels.length, 1);
  assert.equal(cancels[0].allowed, false);
  assert.equal(cancels[0].shown, false);
  // And FR-13 is untouched by it.
  assert.equal(doc.created.length, 0);
  assert.equal(doc.body.children.length, 0);
  assert.equal(clock.pending(), 0);
});

test('a cancel while the guide is open does not re-bloom a second layer (OQ-1)', () => {
  const { doc, clock, guide, cancels, shows } = createHarness();

  guide.beginStroke({ context: 'page', origin: ORIGIN });
  clock.advance(DEFAULT_DWELL_MS);
  const layer = guide.getLayer();

  guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 2 });

  assert.equal(cancels.length, 1);
  assert.equal(cancels[0].shown, true, 'the cancel reports that a guide was on screen');
  assert.equal(shows.length, 1, 'one bloom, not two');
  assert.equal(guide.getLayer(), layer, 'the same layer element, still anchored where it was');
  assert.equal(doc.body.children.length, 1);
  assert.equal(layer.style.left, `${ORIGIN.x}px`);
  // Repainting its contents is the pruner's swap (FR-12's path, FR-24's trigger).
});

/* ------------------------------------------------------------------ *
 * 12 — which kind of bloom it was (FR-17 field 14)
 * ------------------------------------------------------------------ */

/**
 * The wired harness with the engine's own answer to "is capture armed?", the
 * way `main.js` supplies it. The predicate is late-bound because the renderer
 * is built before the engine it asks.
 *
 * @param {object} [overrides] further renderer options
 * @returns {object} the harness
 */
function createTriggerHarness(overrides = {}) {
  let wired = null;
  wired = createWiredHarness({
    isCaptureArmed: () => wired.engine.getState() === STATE_CAPTURING,
    ...overrides,
  });
  return wired;
}

test('the two causes are named values, never a boolean (FR-17 field 14)', () => {
  assert.deepEqual([...GUIDE_TRIGGERS], ['press-hold', 'mid-stroke']);
  assert.equal(GUIDE_TRIGGER_PRESS_HOLD, 'press-hold');
  assert.equal(GUIDE_TRIGGER_MID_STROKE, 'mid-stroke');
});

test('a press held before capture arms blooms as press-hold (FR-17 field 14)', () => {
  const harness = createTriggerHarness();
  const { clock, guide, engine, shows } = harness;

  harness.press(ORIGIN);
  clock.advance(DEFAULT_DWELL_MS);

  // The participant asked before attempting anything: FR-01 never armed.
  assert.equal(engine.getState(), STATE_PENDING);
  assert.equal(shows.length, 1);
  assert.equal(shows[0].trigger, GUIDE_TRIGGER_PRESS_HOLD);
  assert.equal(guide.getOnsetTrigger(), GUIDE_TRIGGER_PRESS_HOLD);

  // Arming capture afterwards does not rewrite what raised the guide.
  harness.move({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  assert.equal(engine.getState(), STATE_CAPTURING);
  assert.equal(guide.getOnsetTrigger(), GUIDE_TRIGGER_PRESS_HOLD);

  const summary = guide.endStroke({ reason: HIDE_RELEASE });
  assert.equal(summary.onsetTrigger, GUIDE_TRIGGER_PRESS_HOLD);
  assert.equal(typeof summary.onsetAt, 'number');
});

test('a hesitation part-way through a stroke blooms as mid-stroke (FR-17 field 14)', () => {
  const harness = createTriggerHarness();
  const { clock, guide, engine, shows } = harness;

  harness.press(ORIGIN);
  clock.advance(40);
  // Past FR-01's 10 px gate and past a token: the stroke is under way.
  harness.move({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  assert.equal(engine.getState(), STATE_CAPTURING);

  clock.advance(DEFAULT_DWELL_MS);

  assert.equal(shows.length, 1);
  assert.equal(shows[0].trigger, GUIDE_TRIGGER_MID_STROKE);
  assert.equal(guide.getOnsetTrigger(), GUIDE_TRIGGER_MID_STROKE);

  const summary = guide.endStroke({ reason: HIDE_RELEASE });
  assert.equal(summary.onsetTrigger, GUIDE_TRIGGER_MID_STROKE);
});

test('a stroke that never blooms reports null for the onset and for its cause', () => {
  const harness = createTriggerHarness();
  const { clock, guide, shows } = harness;

  harness.press(ORIGIN);
  // A fluid D,R inside 200 ms: nothing ever dwells.
  for (const [dx, dy] of [
    [0, 20],
    [0, 40],
    [20, 40],
    [40, 40],
  ]) {
    clock.advance(50);
    harness.move({ x: ORIGIN.x + dx, y: ORIGIN.y + dy });
  }
  assert.equal(guide.getOnsetTrigger(), null);
  assert.equal(guide.getOnsetAt(), null);

  const summary = guide.endStroke({ reason: HIDE_RELEASE });
  assert.equal(shows.length, 0);
  // The two conditional values of FR-17 are empty together, never one alone.
  assert.equal(summary.onsetAt, null);
  assert.equal(summary.onsetTrigger, null);

  // And an endStroke with no stroke at all says the same.
  const idle = guide.endStroke({ reason: HIDE_RELEASE });
  assert.equal(idle.onsetAt, null);
  assert.equal(idle.onsetTrigger, null);
});

test('with no injected predicate the renderer reads FR-01 own 10 px gate', () => {
  const held = createHarness();
  held.guide.beginStroke({ context: 'page', origin: ORIGIN });
  held.clock.advance(DEFAULT_DWELL_MS);
  assert.equal(held.shows[0].trigger, GUIDE_TRIGGER_PRESS_HOLD);

  const moved = createHarness();
  moved.guide.beginStroke({ context: 'page', origin: ORIGIN });
  moved.clock.advance(40);
  moved.guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  moved.clock.advance(DEFAULT_DWELL_MS);
  assert.equal(moved.shows[0].trigger, GUIDE_TRIGGER_MID_STROKE);

  // A stroke taken back to its origin (FR-24) is still a stroke under way: the
  // reading is sticky, because the engine's capture is.
  const cancelled = createHarness();
  cancelled.guide.beginStroke({ context: 'page', origin: ORIGIN });
  cancelled.guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 40 });
  cancelled.guide.sample({ x: ORIGIN.x, y: ORIGIN.y + 2 });
  assert.equal(cancelled.cancels.length, 1);
  cancelled.clock.advance(DEFAULT_DWELL_MS);
  assert.equal(cancelled.shows[0].trigger, GUIDE_TRIGGER_MID_STROKE);
});

test('the renderer refuses an isCaptureArmed that is not a function', () => {
  assert.throws(
    () => createHarness({ isCaptureArmed: true }),
    /isCaptureArmed must be a function/,
  );
});
