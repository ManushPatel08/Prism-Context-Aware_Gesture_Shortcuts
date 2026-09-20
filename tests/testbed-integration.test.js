/**
 * Testbed integration tests — the whole thing, end to end, under Node (P3-T6).
 *
 * The page is a browser artefact, so it is driven here through a DOM shim: a
 * document that answers `getElementById` for every handle `main.js` asks for,
 * elements that record listeners and dispatch to them, and synthetic pointer
 * events. Nothing is stubbed *inside* the testbed — the real resolver, the real
 * engine, the real command table, the real condition model, the real trial
 * engine, the real logger and the real export all run.
 *
 * VRM-facing checks in here:
 *   FR-06  the context the engine matches against comes from the resolver's
 *          ancestor walk at press, not from a placeholder.
 *   FR-08  the prompted command's own stroke produces that command's effect.
 *   FR-15  all four conditions are selectable live, with no reload.
 *   FR-16  one prompt per trial; the trial advances on execution and on
 *          abandonment alike.
 *   FR-17  every logged trial carries the 13 atomic values, 12 populated.
 *   FR-10  the guide appears on a dwell during capture, and not before it.
 *   FR-11  it renders every command reachable from the node the stroke is at.
 *   FR-12  the engine's own token events prune it, on the wired path.
 *   FR-13  in A and C no layer is created, for any dwell of any length.
 *   FR-18  a completed logged block ends in the six RTLX scales, stored with
 *          the participant and the condition; NFR-05's SUS follows at session
 *          end, and both travel in the one FR-19 file.
 *   FR-19  the exported file parses and holds the session.
 *   FR-20  the block order shown is a row of the protocol §5 Williams square.
 *   NFR-07 nothing starts and nothing is logged before consent.
 *   F-1    correctness appears on no surface, at any point.
 *   F-2    no per-trial control exists.
 *   F-5    the panel is collapsed for the whole of a block.
 *   P3-T10 a refused action explains itself beside the control that was
 *          pressed, visibly and in a live region (NFR-06).
 *   P4-T5  a block that has ended leaves no live-looking trial behind — the
 *          banner reads "no block running" and the status lines drop the block
 *          they described; and the §5 square is owned by `ordering.js`, with
 *          the panel importing it rather than the other way round.
 *   P4-T9  the guide, the pruner, the instrument and the questionnaires are
 *          wired into the running testbed rather than merely built: the dwell
 *          blooms a real layer in the shim's DOM, an engine token prunes it,
 *          and NFR-01 / NFR-02 timings land in the engine's own event log.
 *   FR-24  press-and-hold blooms the guide with FR-01 unarmed and FR-02 intact;
 *          a return to the press origin logs one cancel and resets the engine's
 *          own sequence, so the stroke drawn after it — including one that
 *          starts in the direction the return travelled — is recognised and
 *          logged as if it were the first.
 *
 * The renderer's dwell timer is injected, so FR-10's 250 ms is the real
 * threshold while the suite waits for nothing.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { CONTEXTS } from '../src/engine/context-resolver.js';
import {
  commandsForContext,
  createRecordingEffects,
  getCommand,
} from '../src/testbed/commands.js';
import { parseSessionExport } from '../src/testbed/export.js';
import { LOG_GUIDE_CANCEL } from '../src/testbed/guide-prune.js';
import { LOG_EXECUTION, LOG_GUIDE_UPDATE, LOG_STROKE_COST } from '../src/testbed/instrumentation.js';
import { TRIAL_FIELDS, validateTrialRecord } from '../src/testbed/logger.js';
import {
  TESTBED_ELEMENT_IDS,
  buildBlockPrompts,
  collectElements,
  createTestbed,
} from '../src/testbed/main.js';
import {
  WILLIAMS_SQUARE,
  blockOrderFor,
  orderingIndexFor,
} from '../src/testbed/ordering.js';
import { LOGGED_TRIALS_PER_BLOCK } from '../src/testbed/panel.js';
import {
  INSTRUMENT_RTLX,
  INSTRUMENT_SUS,
  RTLX_SCALE_IDS,
  SUS_ITEM_IDS,
} from '../src/testbed/questionnaires.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_HTML = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/index.html'), 'utf8');
const MAIN_SOURCE = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/main.js'), 'utf8');
const PANEL_SOURCE = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/panel.js'), 'utf8');
const ORDERING_SOURCE = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/ordering.js'), 'utf8');

/**
 * Comments explain what the code refuses to do, so they name the very things
 * these checks forbid. Strip them and assert on the code alone.
 *
 * @param {string} source a module's text
 * @returns {string} the same text with its comments removed
 */
function code(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
}

const POINTER_ID = 3;
const SECONDARY_BUTTON = 2;

/** One token, one 40 px step — past the 34 px token threshold, once. */
const STEP_PX = 40;
const STEPS = Object.freeze({
  D: { dx: 0, dy: STEP_PX },
  U: { dx: 0, dy: -STEP_PX },
  L: { dx: -STEP_PX, dy: 0 },
  R: { dx: STEP_PX, dy: 0 },
});

/* ------------------------------------------------------------------ *
 * DOM shim
 * ------------------------------------------------------------------ */

/**
 * @param {object} doc the owning document shim
 * @param {string} tagName the tag
 * @param {string} id the element id
 * @returns {object} a minimal element
 */
function createFakeElement(doc, tagName, id) {
  const attributes = new Map();
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();

  const element = {
    nodeType: 1,
    tagName: String(tagName).toUpperCase(),
    id,
    className: '',
    style: {},
    children: [],
    parentNode: null,
    parentElement: null,
    hidden: false,
    disabled: false,
    checked: false,
    value: '',
    textContent: '',

    getAttribute: (name) => (attributes.has(name) ? attributes.get(name) : null),
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    removeAttribute(name) {
      attributes.delete(name);
    },
    hasAttribute: (name) => attributes.has(name),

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
    dispatchEvent(event) {
      for (const handler of (listeners.get(event.type) ?? []).slice()) handler(event);
      return true;
    },
    /**
     * @param {string} type the event name
     * @param {object} [props] extra event properties
     * @returns {object} the dispatched event
     */
    fire(type, props = {}) {
      const event = { type, target: element, ...props };
      element.dispatchEvent(event);
      return event;
    },

    appendChild(child) {
      child.parentNode = element;
      child.parentElement = element;
      element.children.push(child);
      return child;
    },
    removeChild(child) {
      const index = element.children.indexOf(child);
      if (index >= 0) element.children.splice(index, 1);
      child.parentNode = null;
      child.parentElement = null;
      return child;
    },

    click() {
      element.fire('click');
    },
    focus() {
      doc.activeElement = element;
    },
    setPointerCapture() {},
    releasePointerCapture() {},
  };

  return element;
}

/** @returns {object} a minimal document */
function createFakeDocument() {
  const byId = new Map();
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();

  const doc = {
    nodeType: 9,
    activeElement: null,
    body: null,
    documentElement: null,

    createElement: (tag) => createFakeElement(doc, tag, ''),
    getElementById: (id) => byId.get(id) ?? null,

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
    dispatchEvent(event) {
      for (const handler of (listeners.get(event.type) ?? []).slice()) handler(event);
      return true;
    },

    /**
     * @param {string} tag the tag name
     * @param {string} id the element id, registered for `getElementById`
     * @returns {object} the element
     */
    make(tag, id) {
      const element = createFakeElement(doc, tag, id);
      if (id) byId.set(id, element);
      return element;
    },
  };

  doc.documentElement = doc.make('html', '');
  doc.body = doc.make('body', '');
  doc.documentElement.appendChild(doc.body);
  return doc;
}

/** Tags that matter to the shim; everything else is a div. */
const SHIM_TAGS = Object.freeze({
  'testbed-content': 'main',
  'prompt-banner': 'header',
  'experimenter-panel': 'aside',
  'participant-index': 'input',
  'ordering-index': 'select',
  'practice-count': 'input',
  'consent-affirm': 'input',
  'condition-a': 'input',
  'condition-b': 'input',
  'condition-c': 'input',
  'condition-d': 'input',
  'panel-toggle': 'button',
  'consent-start': 'button',
  'start-practice': 'button',
  'start-block': 'button',
  'end-block': 'button',
  'export-button': 'button',
  'condition-confirm-apply': 'button',
  'condition-confirm-cancel': 'button',
  'recovery-expand': 'button',
  'recovery-cancel': 'button',
  'questionnaire-continue': 'button',
});

/**
 * Build a page shim carrying every handle `main.js` asks for, plus the FR-14
 * targets the resolver needs something real to walk.
 *
 * @param {object} [options] `{ exports }` collects exported JSON text
 * @returns {object} the harness
 */
function createHarness(options = {}) {
  const doc = createFakeDocument();

  for (const id of Object.values(TESTBED_ELEMENT_IDS)) {
    const element = doc.make(SHIM_TAGS[id] ?? 'div', id);
    doc.body.appendChild(element);
  }

  // The same initial values index.html ships.
  doc.getElementById('practice-count').value = '4';
  doc.getElementById('ordering-index').value = '';
  doc.getElementById('condition-a').checked = true;

  // The content box carries the page marker; the two targets below carry the
  // link and image markers, exactly as index.html's article does.
  const surface = doc.getElementById('testbed-content');
  surface.setAttribute('data-prism-context', 'page');

  const link = doc.make('a', 'shim-link');
  link.setAttribute('data-prism-context', 'link');
  link.setAttribute('href', '#note-1');
  surface.appendChild(link);

  const image = doc.make('img', 'shim-image');
  image.setAttribute('data-prism-context', 'image');
  surface.appendChild(image);

  const paragraph = doc.make('p', 'shim-passage');
  surface.appendChild(paragraph);

  const exported = options.exports ?? [];

  const win = {
    /** @type {object | null} what `window.getSelection()` returns */
    selection: null,
    getSelection: () => win.selection,
    addEventListener() {},
    removeEventListener() {},
    URL: {
      createObjectURL: () => 'blob:prism-test',
      revokeObjectURL() {},
    },
  };

  const effects = createRecordingEffects();
  const elements = collectElements(doc);

  // FR-10's dwell timer, driven by the test instead of by the host: the
  // renderer's 250 ms is real, but nothing here waits a quarter of a second.
  /** @type {{fn: Function} | null} the one timer the renderer has pending */
  let guideTimer = null;
  let timerHandle = 0;

  let clock = 1_000;
  const app = createTestbed({
    doc,
    win,
    elements,
    effects,
    now: () => (clock += 10),
    guideEnv: {
      setTimer: (fn) => {
        guideTimer = { fn };
        timerHandle += 1;
        return timerHandle;
      },
      clearTimer: () => {
        guideTimer = null;
      },
    },
    ...(Number.isInteger(options.questionnaireBlocks)
      ? { questionnaireBlocks: options.questionnaireBlocks }
      : {}),
    exportEnv: {
      document: doc,
      url: win.URL,
      createBlob: (parts) => {
        exported.push(parts.join(''));
        return { parts };
      },
    },
  });

  /**
   * Select a press target of the given context.
   *
   * @param {string} context page / link / image / selection
   * @param {{x: number, y: number}} point where the press lands
   * @returns {object} the element to press on
   */
  function targetFor(context, point) {
    win.selection = null;
    if (context === 'link') return link;
    if (context === 'image') return image;
    if (context === 'selection') {
      win.selection = {
        isCollapsed: false,
        rangeCount: 1,
        toString: () => 'a selected passage',
        getRangeAt: () => ({
          collapsed: false,
          getClientRects: () => [
            { left: point.x - 40, right: point.x + 40, top: point.y - 10, bottom: point.y + 10 },
          ],
        }),
      };
      return paragraph;
    }
    return surface;
  }

  /**
   * @param {string} type the pointer event type
   * @param {object} options x, y, target, button, buttons
   * @returns {object} a synthetic pointer event
   */
  function pointerEvent(type, { x, y, target, button = SECONDARY_BUTTON, buttons = 2 }) {
    const event = {
      type,
      target,
      pointerId: POINTER_ID,
      pointerType: 'mouse',
      button,
      buttons,
      clientX: x,
      clientY: y,
      timeStamp: (clock += 5),
      preventDefault() {
        event.defaultPrevented = true;
      },
      defaultPrevented: false,
      getCoalescedEvents: () => (type === 'pointermove' ? [event] : []),
    };
    return event;
  }

  /**
   * Draw one right-drag: press, one 40 px step per token, release.
   *
   * @param {ReadonlyArray<string>} tokens the directions to draw
   * @param {object} target the element under the press
   * @param {{x: number, y: number}} [origin] the press point
   * @returns {void}
   */
  function stroke(tokens, target, origin = { x: 300, y: 300 }) {
    let { x, y } = origin;
    surface.dispatchEvent(pointerEvent('pointerdown', { x, y, target }));
    for (const token of tokens) {
      x += STEPS[token].dx;
      y += STEPS[token].dy;
      surface.dispatchEvent(pointerEvent('pointermove', { x, y, target }));
    }
    surface.dispatchEvent(pointerEvent('pointerup', { x, y, target, buttons: 0 }));
  }

  /**
   * Answer the prompt on screen with the gesture it asks for.
   *
   * @returns {object} the prompt that was answered
   */
  function answerPrompt() {
    const prompt = app.trials.getPrompt();
    assert.notEqual(prompt, null, 'a prompt must be on screen to answer');
    const point = { x: 300, y: 300 };
    const target = targetFor(prompt.context, point);
    // The stroke the participant must draw is the prompted command's own
    // token sequence, read from the FR-08 table.
    stroke(getCommand(prompt.command).tokens, target, point);
    return prompt;
  }

  /** @returns {void} give consent and start the session (NFR-07) */
  function consent() {
    doc.getElementById('consent-affirm').checked = true;
    doc.getElementById('consent-start').fire('click');
  }

  /**
   * @param {number} index the participant index 1–16
   * @returns {void}
   */
  function identify(index) {
    const input = doc.getElementById('participant-index');
    input.value = String(index);
    input.fire('change');
  }

  /**
   * @param {string} id the condition letter
   * @returns {void}
   */
  function selectCondition(id) {
    const radio = doc.getElementById(`condition-${id.toLowerCase()}`);
    radio.checked = true;
    radio.fire('change');
  }

  /**
   * Press, then cross the FR-01 gate (10 px) without reaching the FR-04 token
   * threshold (34 px): capture is active, and not one token has been emitted,
   * which is the state FR-10's dwell is measured in.
   *
   * @param {object} target the element under the press
   * @param {{x: number, y: number}} [origin] the press point — the guide's anchor
   * @returns {{x: number, y: number}} where the pointer now is
   */
  function press(target, origin = { x: 300, y: 300 }) {
    surface.dispatchEvent(pointerEvent('pointerdown', { ...origin, target }));
    const nudged = { x: origin.x, y: origin.y + 12 };
    surface.dispatchEvent(pointerEvent('pointermove', { ...nudged, target }));
    return nudged;
  }

  /**
   * Press and nothing else: no movement at all, so FR-01 has not armed. This
   * is the press-and-hold FR-10 (as amended) has to bloom from.
   *
   * @param {object} target the element under the press
   * @param {{x: number, y: number}} [origin] the press point — the guide's anchor
   * @returns {{x: number, y: number}} the press point
   */
  function hold(target, origin = { x: 300, y: 300 }) {
    surface.dispatchEvent(pointerEvent('pointerdown', { ...origin, target }));
    return { ...origin };
  }

  /**
   * Move to an absolute point — what a return to the press origin needs, and
   * what `step` cannot express.
   *
   * @param {{x: number, y: number}} to where the pointer goes
   * @param {object} target the element under the press
   * @returns {{x: number, y: number}} where it now is
   */
  function moveTo(to, target) {
    surface.dispatchEvent(pointerEvent('pointermove', { ...to, target }));
    return { ...to };
  }

  /**
   * Fire the native context menu at the document, where the FR-02 gate lives,
   * and report whether anything suppressed it.
   *
   * @returns {{prevented: number, defaultPrevented: boolean}} the event
   */
  function contextMenu() {
    const event = {
      type: 'contextmenu',
      target: surface,
      prevented: 0,
      defaultPrevented: false,
      preventDefault() {
        event.prevented += 1;
        event.defaultPrevented = true;
      },
    };
    doc.dispatchEvent(event);
    return event;
  }

  /**
   * One 40 px step, which emits exactly one token.
   *
   * @param {string} token the direction
   * @param {{x: number, y: number}} from where the pointer is
   * @param {object} target the element under the press
   * @returns {{x: number, y: number}} where it now is
   */
  function step(token, from, target) {
    const next = { x: from.x + STEPS[token].dx, y: from.y + STEPS[token].dy };
    surface.dispatchEvent(pointerEvent('pointermove', { ...next, target }));
    return next;
  }

  /**
   * @param {{x: number, y: number}} at where the pointer is
   * @param {object} target the element under the press
   * @returns {void}
   */
  function release(at, target) {
    surface.dispatchEvent(pointerEvent('pointerup', { ...at, target, buttons: 0 }));
  }

  /**
   * Hold still for FR-10's dwell: run the renderer's pending timer until it
   * blooms. A timer that fires before the 250 ms is up re-arms itself, exactly
   * as a host timer firing early does, so this loops rather than assumes.
   *
   * @param {number} [limit] how many firings to allow
   * @returns {boolean} whether the guide is on screen
   */
  function dwell(limit = 100) {
    for (let index = 0; index < limit && guideTimer !== null; index += 1) {
      const pending = guideTimer;
      guideTimer = null;
      pending.fn();
      if (app.guide.isVisible()) return true;
    }
    return app.guide.isVisible();
  }

  /** @returns {boolean} FR-13: whether a dwell timer was armed at all */
  function isDwellArmed() {
    return guideTimer !== null;
  }

  /** @returns {object[]} every guide layer in the page */
  function guideLayers() {
    return doc.body.children.filter((child) =>
      String(child.className ?? '').split(' ').includes('prism-guide'),
    );
  }

  /**
   * Answer every item of the questionnaire on screen and submit it.
   *
   * @param {number} value the answer to give each item
   * @returns {Promise<object>} the verdict the schedule returned
   */
  async function answerQuestionnaire(value) {
    const form = app.getQuestionnaireForm();
    assert.notEqual(form, null, 'a questionnaire must be on screen to answer');
    const ids = form.getInstrument() === 'RTLX' ? RTLX_SCALE_IDS : SUS_ITEM_IDS;
    for (const id of ids) form.setAnswer(id, value);
    return form.submit();
  }

  /** @returns {string[]} every piece of text the live surfaces are showing */
  function visibleText() {
    return doc.body.children
      .map((element) => String(element.textContent ?? ''))
      .filter((text) => text.length > 0);
  }

  return {
    app,
    doc,
    win,
    elements,
    effects,
    exported,
    surface,
    link,
    image,
    paragraph,
    targetFor,
    stroke,
    press,
    hold,
    moveTo,
    contextMenu,
    step,
    release,
    dwell,
    isDwellArmed,
    guideLayers,
    answerPrompt,
    answerQuestionnaire,
    consent,
    identify,
    selectCondition,
    visibleText,
    click: (id) => doc.getElementById(id).fire('click'),
    text: (id) => String(doc.getElementById(id).textContent ?? ''),
  };
}

/* ------------------------------------------------------------------ *
 * The markup and the wiring agree
 * ------------------------------------------------------------------ */

test('index.html carries every handle main.js resolves', () => {
  for (const id of Object.values(TESTBED_ELEMENT_IDS)) {
    assert.ok(INDEX_HTML.includes(`id="${id}"`), `index.html is missing #${id}`);
  }
});

test('index.html loads main.js as the only script, and no remote asset', () => {
  const scripts = INDEX_HTML.match(/<script\b[^>]*>/g) ?? [];
  assert.equal(scripts.length, 1, 'exactly one script tag');
  assert.match(scripts[0], /type="module"/);
  assert.match(scripts[0], /src="main\.js"/);

  // NO NETWORK: no remote subresource of any kind, and no fetching API.
  assert.equal(/\s(?:src|href)="(?:https?:)?\/\//.test(INDEX_HTML), false);
  assert.equal(/<img\b|<iframe\b|<embed\b|@import/.test(INDEX_HTML), false);
  for (const source of [MAIN_SOURCE, PANEL_SOURCE]) {
    assert.equal(
      /\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(code(source)),
      false,
    );
  }
  // A-2's guard is explicitly on: define / search this / open image in a tab
  // announce the URL instead of opening a tab.
  assert.match(MAIN_SOURCE, /openRealPages:\s*false/);
});

test('the whole module graph behind the page is local and relative', () => {
  const seen = new Set();
  const queue = [resolve(PROJECT_ROOT, 'src/testbed/main.js')];

  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = code(readFileSync(file, 'utf8'));
    for (const match of source.matchAll(/\bfrom\s+['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]/g)) {
      const specifier = match[1] ?? match[2];
      assert.match(
        specifier,
        /^\.{1,2}\//,
        `${file} imports ${specifier} — only relative local modules are allowed`,
      );
      queue.push(resolve(dirname(file), specifier));
    }
  }

  // engine + testbed, everything the page pulls in, and nothing else.
  assert.ok(seen.size >= 10, `expected the full graph, walked ${seen.size} files`);
});

test('no per-trial control exists anywhere in the page (F-2)', () => {
  const buttons = INDEX_HTML.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
  assert.ok(buttons.length > 0);
  for (const button of buttons) {
    assert.equal(
      /\bvoid\b|\bdiscard\b|\bskip\b|re-?prompt|next trial/i.test(button),
      false,
      `a per-trial control slipped in: ${button.slice(0, 80)}`,
    );
  }
});

/* ------------------------------------------------------------------ *
 * Counterbalancing (FR-20, STUDY-PROTOCOL §5 and §5.1)
 * ------------------------------------------------------------------ */

test('the square is the protocol §5 table, and only that', () => {
  assert.deepEqual(
    WILLIAMS_SQUARE.map((row) => row.join(' ')),
    ['A B D C', 'B C A D', 'C D B A', 'D A C B'],
  );
  // Williams property: each condition once per ordinal position.
  for (let position = 0; position < 4; position += 1) {
    const column = WILLIAMS_SQUARE.map((row) => row[position]).sort();
    assert.deepEqual(column, ['A', 'B', 'C', 'D']);
  }
});

test('the square is owned by ordering.js, and the panel only borrows it (P4-T5)', async () => {
  // No second literal anywhere in the UI module — the row letters appear in
  // its prose, never in its code (F-4).
  assert.equal(/\[\s*'A',\s*'B',\s*'D',\s*'C'\s*\]/.test(code(PANEL_SOURCE)), false);
  assert.match(code(PANEL_SOURCE), /from '\.\/ordering\.js'/);
  assert.equal(/from '\.\/panel\.js'/.test(code(ORDERING_SOURCE)), false);

  // And it is still one object, however it is reached.
  const panel = await import('../src/testbed/panel.js');
  assert.equal(panel.WILLIAMS_SQUARE, WILLIAMS_SQUARE);
});

test('participant index maps to the ordering index protocol §5.1 gives', () => {
  const expected = {
    1: [1, 5, 9, 13],
    2: [2, 6, 10, 14],
    3: [3, 7, 11, 15],
    4: [4, 8, 12, 16],
  };
  for (const [ordering, participants] of Object.entries(expected)) {
    for (const participant of participants) {
      assert.equal(orderingIndexFor(participant), Number(ordering));
    }
  }
});

test('the panel only ever shows a real square row', () => {
  const harness = createHarness();
  const rows = WILLIAMS_SQUARE.map((row) => row.join(' → '));
  try {
    for (let participant = 1; participant <= 16; participant += 1) {
      harness.identify(participant);
      const shown = harness.text('block-order').replace(/\[|\]/g, '');
      assert.ok(rows.includes(shown), `${shown} is not a row of the square`);
      assert.deepEqual(
        [...harness.app.getBlockOrder()],
        [...blockOrderFor(orderingIndexFor(participant))],
      );
    }
  } finally {
    harness.app.destroy();
  }
});

/* ------------------------------------------------------------------ *
 * Trial sequences (STUDY-PROTOCOL §3.2, §3.3, §3.4)
 * ------------------------------------------------------------------ */

test('every block is 24 trials, balanced and ordered under §3.4', () => {
  for (const condition of ['A', 'B', 'C', 'D']) {
    for (const participantIndex of [1, 5, 7, 12, 16]) {
      const prompts = buildBlockPrompts({ condition, participantIndex });
      assert.equal(prompts.length, LOGGED_TRIALS_PER_BLOCK);

      // 6 trials per target context, in all four conditions.
      for (const context of CONTEXTS) {
        assert.equal(
          prompts.filter((prompt) => prompt.context === context).length,
          6,
          `${condition}/${participantIndex}: ${context} must carry 6 trials`,
        );
      }

      for (let index = 1; index < prompts.length; index += 1) {
        assert.notEqual(
          prompts[index].command,
          prompts[index - 1].command,
          'no two consecutive trials prompt the same command',
        );
      }
      for (let index = 2; index < prompts.length; index += 1) {
        const run =
          prompts[index].context === prompts[index - 1].context &&
          prompts[index].context === prompts[index - 2].context;
        assert.equal(run, false, 'the target context changes at least once every 3 trials');
      }
    }
  }
});

test('a block is reproducible from the participant index and the condition', () => {
  assert.deepEqual(
    buildBlockPrompts({ condition: 'D', participantIndex: 5 }),
    buildBlockPrompts({ condition: 'D', participantIndex: 5 }),
  );
  assert.notDeepEqual(
    buildBlockPrompts({ condition: 'D', participantIndex: 5 }),
    buildBlockPrompts({ condition: 'D', participantIndex: 6 }),
  );
});

/* ------------------------------------------------------------------ *
 * The scripted session
 * ------------------------------------------------------------------ */

test('a scripted session runs: consent → 3 trials → condition switch → export', () => {
  const harness = createHarness();
  const { app, doc } = harness;

  try {
    // --- NFR-07: nothing runs before consent -------------------------------
    assert.equal(app.trials.isStarted(), false);
    assert.equal(doc.getElementById('consent-gate').hidden, false);
    harness.click('start-practice');
    assert.match(harness.text('panel-message'), /consent/i);
    assert.equal(app.logger.getTrialCount(), 0);

    // An unticked box is not consent.
    harness.click('consent-start');
    assert.equal(app.trials.isStarted(), false);
    assert.equal(doc.getElementById('consent-status').getAttribute('data-state'), 'error');

    harness.consent();
    assert.equal(app.trials.isStarted(), true);
    assert.equal(doc.getElementById('consent-gate').hidden, true);
    assert.equal(doc.getElementById('consent-status').getAttribute('data-state'), 'saved');

    // --- FR-20: identity and the square ------------------------------------
    harness.identify(5);
    assert.equal(app.getOrderingIndex(), 1);
    assert.deepEqual([...app.getBlockOrder()], ['A', 'B', 'D', 'C']);
    assert.equal(app.panel.getCondition(), 'A', 'block 1 of ordering index 1 is condition A');

    // --- the block, three trials -------------------------------------------
    doc.getElementById('practice-count').value = '3';
    doc.getElementById('practice-count').fire('change');
    assert.equal(app.panel.getPracticeCount(), 3);
    assert.equal(harness.text('start-practice'), 'Start practice (3)');

    assert.equal(app.panel.isCollapsed(), false, 'expanded between blocks');
    harness.click('start-practice');
    // F-5: collapsed from the block's first trial.
    assert.equal(app.panel.isCollapsed(), true);
    assert.equal(app.isBlockRunning(), true);

    const answered = [];
    for (let trial = 1; trial <= 3; trial += 1) {
      const prompt = app.trials.getPrompt();
      assert.notEqual(prompt, null, `prompt ${trial} must be on screen`);
      // FR-16: one prompt, naming the command and the target context.
      assert.equal(harness.text('prompt-command'), prompt.commandLabel);
      assert.equal(harness.text('prompt-context'), `start on: ${prompt.contextLabel}`);
      assert.equal(harness.text('prompt-practice'), `PRACTICE ${trial} / 3`);

      if (trial < 3) {
        // F-5: no expansion between trials — a single press on the toggle
        // offers the §9 recovery instead of opening the panel.
        doc.getElementById('panel-toggle').fire('click');
        assert.equal(app.panel.isCollapsed(), true);
        assert.equal(doc.getElementById('recovery-confirm').hidden, false);
        doc.getElementById('recovery-cancel').fire('click');
      }

      answered.push(harness.answerPrompt());
      assert.equal(app.logger.getTrialCount(), trial, 'one record per prompt');
    }

    // The block ran out of prompts, so it closed itself (FR-16).
    assert.equal(app.isBlockRunning(), false);
    assert.equal(app.panel.isCollapsed(), false, 'expanded again at the block boundary');
    // P4-T5: the banner is reset at the boundary — "no block running", not a
    // trial-shaped line left painting after the block is over.
    assert.equal(doc.getElementById('prompt-banner').getAttribute('data-prism-banner'), 'idle');
    assert.match(harness.text('prompt-command'), /no block is running/i);

    // --- FR-06 / FR-08: the resolver drove the engine, the command ran ------
    const trials = app.logger.getTrials();
    assert.equal(trials.length, 3);
    for (let index = 0; index < trials.length; index += 1) {
      const record = trials[index];
      const verdict = validateTrialRecord(record);
      assert.ok(verdict.valid, `trial ${index + 1}: ${JSON.stringify(verdict)}`);
      assert.deepEqual(Object.keys(record).sort(), [...TRIAL_FIELDS].sort());
      assert.equal(record.trialNumber, index + 1);
      assert.equal(record.phase, 'practice');
      assert.equal(record.condition, 'A');
      assert.equal(record.participantId, 5);
      assert.ok(CONTEXTS.includes(record.resolvedContext));
      // The context recorded is what the DOM resolved, not what was prompted
      // and not a placeholder (F-3, FR-06).
      assert.equal(record.resolvedContext, answered[index].context);
      assert.ok(record.tokens.length > 0, 'a completed stroke logs its tokens');
      assert.notEqual(record.executedCommand, 'none');
      assert.ok(record.strokePath.length >= 2, 'FR-17 field 10 holds the raw path');
      assert.equal(record.guideOnsetAt, null, 'no guide is rendered this phase');
    }

    // A-4: in a fixed condition the page vocabulary answers wherever the press
    // landed, so the command executed is a page command every time.
    assert.equal(harness.effects.calls.length, 3);
    for (const record of trials) {
      assert.equal(getCommand(record.executedCommand).context, 'page');
    }

    // --- FR-15: switch condition between blocks, no reload -----------------
    harness.selectCondition('D');
    assert.equal(app.conditionModel.getCondition(), 'D');
    assert.equal(doc.getElementById('condition-confirm').hidden, true, 'no confirm between blocks');

    // --- FR-19: export --------------------------------------------------- */
    assert.equal(doc.getElementById('export-status').getAttribute('data-state'), 'idle');
    harness.click('export-button');
    assert.equal(doc.getElementById('export-status').getAttribute('data-state'), 'saved');
    assert.match(harness.text('export-status'), /P-05_session\.json/);

    assert.equal(harness.exported.length, 1);
    const parsed = parseSessionExport(harness.exported[0]);
    assert.equal(parsed.schema, 'prism-session-export');
    assert.equal(parsed.trialCount, 3);
    assert.equal(parsed.trials.length, 3);
    assert.equal(parsed.session.participantLabel, 'P-05');
    assert.equal(parsed.session.orderingIndex, 1);
    assert.equal(parsed.session.consent.affirmed, true);
    assert.deepEqual(parsed.trialFields, [...TRIAL_FIELDS]);

    // --- F-1: correctness is on no surface, at any point --------------------
    for (const text of harness.visibleText()) {
      assert.equal(/correct/i.test(text), false, `correctness leaked: ${text}`);
    }
  } finally {
    harness.app.destroy();
  }
});

test('a block that ends leaves no live-looking trial on any surface (P4-T5)', () => {
  const harness = createHarness();
  const { app, doc } = harness;
  const bannerState = () =>
    doc.getElementById('prompt-banner').getAttribute('data-prism-banner');

  try {
    harness.consent();
    harness.identify(1);
    doc.getElementById('practice-count').value = '2';
    doc.getElementById('practice-count').fire('change');

    // Nothing has run yet, and the banner says exactly that (LOFI §3).
    assert.equal(bannerState(), 'idle');
    assert.match(harness.text('prompt-command'), /no block is running/i);

    harness.click('start-practice');
    assert.equal(bannerState(), 'prompt');
    harness.answerPrompt();

    // A trial is on screen when the operator ends the block early (§9.2).
    const abandonedPrompt = app.trials.getPrompt();
    assert.notEqual(abandonedPrompt, null);
    assert.equal(harness.text('prompt-command'), abandonedPrompt.commandLabel);
    harness.click('end-block');
    assert.equal(app.isBlockRunning(), false);

    // The prompt region: reset, and stating plainly that nothing is running.
    assert.equal(bannerState(), 'idle', 'the banner is reset when a block ends');
    assert.match(harness.text('prompt-command'), /no block is running/i);
    assert.match(harness.text('prompt-context'), /block finished/i);
    assert.equal(harness.text('prompt-practice'), '', 'no PRACTICE n / N survives');
    for (const text of harness.visibleText()) {
      assert.equal(
        text.includes(abandonedPrompt.commandLabel),
        false,
        `the ended block's prompt is still on screen: ${text}`,
      );
    }

    // The panel status line: no in-block counter, no effect from the block
    // that is over.
    assert.match(harness.text('status-block'), /^no block running/);
    assert.equal(
      /in block/.test(harness.text('status-trial')),
      false,
      'the in-block counter must not outlive the block',
    );
    assert.equal(
      /last effect/.test(harness.text('status-engine')),
      false,
      "the ended block's last effect must not be left standing",
    );

    // A block that simply runs out of prompts resets the same way.
    harness.click('start-practice');
    assert.equal(bannerState(), 'prompt');
    harness.answerPrompt();
    harness.answerPrompt();
    assert.equal(app.isBlockRunning(), false);
    assert.equal(bannerState(), 'idle');
    assert.match(harness.text('prompt-command'), /no block is running/i);
    assert.match(harness.text('status-block'), /^no block running/);
  } finally {
    harness.app.destroy();
  }
});

test('an abandoned stroke still advances the trial and is logged (FR-16, §9.3)', () => {
  const harness = createHarness();
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(1);
    doc.getElementById('practice-count').value = '2';
    doc.getElementById('practice-count').fire('change');
    harness.click('start-practice');

    const first = app.trials.getPrompt();
    // A stroke that matches nothing at all: three left turns is not a command.
    harness.stroke(['L', 'U', 'L'], harness.surface);

    const record = app.logger.getTrials()[0];
    assert.equal(record.executedCommand, 'none');
    assert.equal(record.correct, false);
    assert.deepEqual([...record.tokens], []);
    assert.notEqual(app.trials.getPrompt(), null);
    assert.notEqual(app.trials.getPrompt().trialNumber, first.trialNumber);

    // A pointercancel mid-stroke is a trial too, not a non-event.
    harness.surface.dispatchEvent({
      type: 'pointerdown',
      target: harness.surface,
      pointerId: POINTER_ID,
      button: SECONDARY_BUTTON,
      buttons: 2,
      clientX: 300,
      clientY: 300,
      getCoalescedEvents: () => [],
    });
    harness.surface.dispatchEvent({
      type: 'pointercancel',
      target: harness.surface,
      pointerId: POINTER_ID,
    });
    assert.equal(app.logger.getTrialCount(), 2);
    assert.equal(app.logger.getTrials()[1].executedCommand, 'none');
  } finally {
    harness.app.destroy();
  }
});

test('a plain right-click is not a response — the prompt stays (FR-01)', () => {
  const harness = createHarness();
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(1);
    doc.getElementById('practice-count').value = '2';
    doc.getElementById('practice-count').fire('change');
    harness.click('start-practice');

    const before = app.trials.getPrompt();
    harness.stroke([], harness.surface); // press and release, no movement
    assert.equal(app.logger.getTrialCount(), 0, 'an unarmed press logs nothing');
    assert.equal(app.trials.getPrompt().trialNumber, before.trialNumber);
  } finally {
    harness.app.destroy();
  }
});

test('the engine matches the resolved column in C/D and the page column in A/B', () => {
  const harness = createHarness();
  const { app } = harness;

  try {
    harness.consent();
    harness.identify(1);

    // Contextual: a press on a link matches the link column (FR-07).
    harness.selectCondition('C');
    harness.stroke(['L'], harness.link);
    assert.equal(app.getResolution().context, 'link');
    assert.equal(app.getLastCommand().commandId, 'copy-link');

    // Fixed: the same stroke on the same link answers the page column (A-4),
    // while the resolved context is still recorded as `link` (F-3).
    harness.selectCondition('A');
    harness.stroke(['L'], harness.link);
    assert.equal(app.getResolution().context, 'link');
    assert.equal(app.getLastCommand().commandId, 'back');

    // The selection wins over the element under it (A-7 precedence).
    harness.selectCondition('D');
    const point = { x: 300, y: 300 };
    const target = harness.targetFor('selection', point);
    harness.stroke(['L'], target, point);
    assert.equal(app.getResolution().context, 'selection');
    assert.equal(app.getLastCommand().commandId, 'copy');
  } finally {
    harness.app.destroy();
  }
});

test('a mid-block condition switch is confirmed and ends the block (§9.2)', () => {
  const harness = createHarness();
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(1);
    doc.getElementById('practice-count').value = '4';
    doc.getElementById('practice-count').fire('change');
    harness.click('start-practice');
    assert.equal(app.isBlockRunning(), true);

    harness.selectCondition('D');
    assert.equal(doc.getElementById('condition-confirm').hidden, false);
    assert.equal(app.conditionModel.getCondition(), 'A', 'not switched until confirmed');
    assert.equal(app.isBlockRunning(), true);

    doc.getElementById('condition-confirm-cancel').fire('click');
    assert.equal(doc.getElementById('condition-confirm').hidden, true);
    assert.equal(app.conditionModel.getCondition(), 'A');
    assert.equal(app.isBlockRunning(), true);

    harness.selectCondition('D');
    doc.getElementById('condition-confirm-apply').fire('click');
    assert.equal(app.conditionModel.getCondition(), 'D');
    assert.equal(app.isBlockRunning(), false, 'the invalid block ended');
    assert.equal(app.panel.isCollapsed(), false);
  } finally {
    harness.app.destroy();
  }
});

test('the panel opens mid-block only through the §9 recovery path (F-5)', () => {
  const harness = createHarness();
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(1);
    harness.click('start-practice');
    assert.equal(app.panel.isCollapsed(), true);

    doc.getElementById('panel-toggle').fire('click');
    assert.equal(app.panel.isCollapsed(), true, 'a single press does not expand');
    assert.equal(doc.getElementById('panel-body').hidden, true);

    doc.getElementById('recovery-expand').fire('click');
    assert.equal(app.panel.isCollapsed(), false);
    assert.equal(doc.getElementById('panel-body').hidden, false);
    assert.equal(app.panel.getRecoveryExpansions(), 1);
    assert.match(harness.text('panel-message'), /§9 recovery/);
  } finally {
    harness.app.destroy();
  }
});

test('correctness never reaches a surface, however the trial went (F-1)', () => {
  const harness = createHarness();
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(1);
    doc.getElementById('practice-count').value = '2';
    doc.getElementById('practice-count').fire('change');
    harness.click('start-practice');

    harness.answerPrompt(); // a correct trial
    harness.stroke(['L', 'U', 'L'], harness.surface); // an abandoned one

    const outcomes = app.logger.getTrials().map((trial) => trial.correct);
    assert.deepEqual(outcomes, [true, false], 'the log knows; the screen must not');

    for (const text of harness.visibleText()) {
      assert.equal(/correct|incorrect|✓|✗/i.test(text), false, `leaked: ${text}`);
    }
    // No surface module so much as reads the value.
    assert.equal(/\.correct\b/.test(code(PANEL_SOURCE)), false);
    assert.equal(/\.correct\b/.test(code(MAIN_SOURCE)), false);
  } finally {
    harness.app.destroy();
  }
});

test('export reports its error state and loses nothing (FR-19)', () => {
  const harness = createHarness();
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(1);
    // Break the object-URL factory the download path needs.
    harness.win.URL.createObjectURL = () => {
      throw new Error('object URLs are unavailable');
    };
    harness.click('export-button');
    assert.equal(doc.getElementById('export-status').getAttribute('data-state'), 'error');
    assert.match(harness.text('export-status'), /nothing was lost, retry/i);
    assert.equal(doc.getElementById('export-button').disabled, false, 'export is never disabled');
    assert.equal(app.logger.getConsent().affirmed, true, 'the session survived');
  } finally {
    harness.app.destroy();
  }
});

/* ------------------------------------------------------------------ *
 * Refusals are visible where the action happens (P3-T10)
 * ------------------------------------------------------------------ */

/**
 * WCAG 2.2 relative luminance, so the refusal styling is measured rather than
 * asserted by eye.
 *
 * @param {string} hex a #rrggbb colour
 * @returns {number} its relative luminance
 */
function luminance(hex) {
  const channels = hex
    .replace('#', '')
    .match(/../g)
    .map((pair) => {
      const value = Number.parseInt(pair, 16) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * @param {string} foreground a #rrggbb colour
 * @param {string} background a #rrggbb colour
 * @returns {number} the contrast ratio between them
 */
function contrastRatio(foreground, background) {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

test('a refused start is visible beside the block controls (P3-T10)', () => {
  const harness = createHarness();
  const { app, doc } = harness;
  const message = doc.getElementById('panel-message');

  try {
    harness.consent();
    harness.identify(5);
    harness.click('start-practice');
    assert.equal(app.isBlockRunning(), true);

    // The block controls are reachable mid-block only through the §9 recovery
    // path (F-5), so that is how the operator gets to press one. From here the
    // panel body — the message region's own ancestor — is open.
    doc.getElementById('panel-toggle').fire('click');
    doc.getElementById('recovery-expand').fire('click');
    assert.equal(doc.getElementById('panel-body').hidden, false);

    // The refusal: a block is already running.
    harness.click('start-practice');

    assert.equal(message.hidden, false, 'the message region is showing');
    assert.equal(message.getAttribute('aria-hidden'), null, 'and is not hidden from AT');
    assert.notEqual(harness.text('panel-message'), '', 'with something in it');
    assert.match(harness.text('panel-message'), /already running/i);
    assert.equal(message.getAttribute('data-kind'), 'error', 'styled as a refusal, not a note');
    // It replaced the §9 note rather than queueing behind it.
    assert.equal(/§9 recovery/.test(harness.text('panel-message')), false);
    // And nothing started behind the refusal.
    assert.equal(app.trials.getBlocks().length, 0, 'the running block was not restarted');

    // The element just asserted on is the one under the block buttons — not a
    // second region somewhere up the panel the operator would have to find.
    const blockSection = INDEX_HTML.slice(
      INDEX_HTML.indexOf('aria-labelledby="panel-block-heading"'),
      INDEX_HTML.indexOf('aria-labelledby="panel-status-heading"'),
    );
    assert.ok(
      blockSection.includes(`id="${message.id}"`),
      'the message region asserted on is the one beside the block controls',
    );
  } finally {
    harness.app.destroy();
  }
});

test('every start refusal reaches that one region (P3-T10)', () => {
  const harness = createHarness();
  const { app, doc } = harness;
  const message = doc.getElementById('panel-message');

  try {
    // 1 — no consent (NFR-07).
    harness.click('start-practice');
    assert.equal(message.hidden, false);
    assert.match(harness.text('panel-message'), /consent/i);
    assert.equal(message.getAttribute('data-kind'), 'error');

    // 2 — no participant index.
    harness.consent();
    harness.click('start-block');
    assert.equal(message.hidden, false);
    assert.match(harness.text('panel-message'), /participant index/i);

    // 3 and 5 — the ordering index and a prompt-build failure cannot be
    // provoked through the panel (§5.1 auto-fills the ordering index from the
    // participant index, and buildBlockPrompts only throws when §3.4 cannot be
    // satisfied at all), so they are driven through the sink every refusal
    // shares and held to the same visibility.
    for (const text of [
      'Set the ordering index (1–4) before starting a block.',
      'arrangeTrials: no ordering satisfied the protocol §3.4 constraints',
    ]) {
      app.panel.setMessage(text, 'error');
      assert.equal(message.hidden, false);
      assert.equal(harness.text('panel-message'), text);
      assert.equal(message.getAttribute('data-kind'), 'error');
    }

    // A cleared message leaves nothing showing.
    app.panel.setMessage('');
    assert.equal(message.hidden, true);
    assert.equal(harness.text('panel-message'), '');

    // …and that sink really is the only one: all four canStart() refusals and
    // the startBlock catch-path write through it, with the wording frozen.
    const main = code(MAIN_SOURCE);
    const canStart = main.slice(
      main.indexOf('function canStart('),
      main.indexOf('function startBlock('),
    );
    assert.equal(
      (canStart.match(/panel\.setMessage\(/g) ?? []).length,
      4,
      'each canStart refusal says why',
    );
    assert.match(canStart, /Record consent before starting a block \(NFR-07\)\./);
    assert.match(canStart, /Enter the participant index/);
    assert.match(canStart, /Set the ordering index/);
    assert.match(canStart, /is already running/);

    const startBlock = main.slice(
      main.indexOf('function startBlock('),
      main.indexOf('function endBlock('),
    );
    assert.match(startBlock, /catch \(error\) \{\s*panel\.setMessage\(/);
  } finally {
    harness.app.destroy();
  }
});

test('the message region sits with the block controls and stays live (P3-T10)', () => {
  // One region, inside the BLOCK section, after the three block buttons — not
  // a hundred lines above them at the top of the scrolled panel body.
  assert.equal((INDEX_HTML.match(/id="panel-message"/g) ?? []).length, 1);

  const sectionStart = INDEX_HTML.indexOf('aria-labelledby="panel-block-heading"');
  const sectionEnd = INDEX_HTML.indexOf('aria-labelledby="panel-status-heading"');
  assert.ok(sectionStart > 0 && sectionEnd > sectionStart, 'the BLOCK section is found');
  const blockSection = INDEX_HTML.slice(sectionStart, sectionEnd);

  assert.ok(blockSection.includes('id="panel-message"'), 'the region is in the BLOCK section');
  for (const control of ['start-practice', 'start-block', 'end-block']) {
    assert.ok(
      blockSection.indexOf('id="panel-message"') > blockSection.indexOf(`id="${control}"`),
      `the region follows #${control}`,
    );
  }

  // NFR-06: it is still announced, and still the id panel.js writes to.
  const tag = INDEX_HTML.match(/<p\b[^>]*id="panel-message"[^>]*>/)[0];
  assert.match(tag, /role="status"/);
  assert.match(tag, /aria-live="polite"/);
  assert.match(code(PANEL_SOURCE), /setText\(elements\.panelMessage, text\)/);

  // NFR-06: a refusal is not a low-contrast grey line.
  const rule = INDEX_HTML.match(/\.panel-message\[data-kind='error'\]\s*\{[^}]*\}/);
  assert.notEqual(rule, null, 'the error state has its own treatment');
  const foreground = rule[0].match(/color:\s*(#[0-9a-f]{6})/)[1];
  const background = rule[0].match(/background:\s*(#[0-9a-f]{6})/)[1];
  const ratio = contrastRatio(foreground, background);
  assert.ok(ratio >= 4.5, `${foreground} on ${background} is only ${ratio.toFixed(2)}:1`);
  assert.match(rule[0], /font-weight:\s*[67]00/);
});


/* ------------------------------------------------------------------ *
 * The guide, wired (FR-10 … FR-13, FR-18, NFR-01, NFR-02 — P4-T9)
 * ------------------------------------------------------------------ */

test('a wired session: the guide blooms and prunes, never exists in A/C, and a block ends in RTLX', async () => {
  const harness = createHarness({ questionnaireBlocks: 1 });
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(5);

    // --- a guide-on condition, inside a running block ---------------------
    harness.selectCondition('B'); // fixed vocabulary, guide present
    doc.getElementById('practice-count').value = '2';
    doc.getElementById('practice-count').fire('change');
    harness.click('start-practice');

    const held = harness.press(harness.surface);

    // FR-10: capture is active and the pointer is still, but the 250 ms has
    // not elapsed — so nothing has been drawn, and nothing exists to draw in.
    assert.equal(app.engine.getState(), 'capturing');
    assert.equal(app.guide.isVisible(), false);
    assert.equal(harness.guideLayers().length, 0, 'no layer before the dwell');

    // FR-10: the dwell elapses and the guide blooms — once.
    assert.equal(harness.dwell(), true, 'the dwell blooms the guide');
    const layers = harness.guideLayers();
    assert.equal(layers.length, 1, 'exactly one layer, created at bloom');

    // DECISIONS OQ-1: anchored at the pointerdown point, in client px — not at
    // the tokenizer's anchor and not at the pointer's current position.
    assert.equal(layers[0].style.left, '300px');
    assert.equal(layers[0].style.top, '300px');
    assert.equal(layers[0].getAttribute('data-prism-context'), 'page');

    // FR-11: every command reachable from the current node in the context the
    // stroke matches against — the page column, because B is fixed (A-4).
    assert.deepEqual(
      app.guide.getEntries().map((entry) => entry.command).sort(),
      commandsForContext('page').map((command) => command.id).sort(),
    );

    // FR-12, on the engine's own token event: the SRS acceptance criterion
    // itself — after D exactly two entries remain, the other four are gone.
    const afterD = harness.step('D', held, harness.surface);
    assert.deepEqual(app.engine.getSequence(), ['D']);
    assert.deepEqual(
      app.pruner.getEntries().map((entry) => entry.command).sort(),
      ['close-tab', 'scroll-to-bottom'],
    );
    assert.equal(harness.guideLayers().length, 1, 'the contents are rebuilt, not the layer');
    assert.equal(layers[0].style.left, '300px', 'and the anchor never moves (OQ-1)');
    assert.equal(layers[0].getAttribute('data-prism-prefix'), 'D');

    // SRS §5.1: gone on release — removed from the page, not hidden.
    harness.release(afterD, harness.surface);
    assert.equal(app.guide.getLayer(), null);
    assert.equal(harness.guideLayers().length, 0);

    // FR-17 field 13: the onset exists exactly where a guide was shown.
    const guided = app.logger.getTrials()[0];
    assert.equal(typeof guided.guideOnsetAt, 'number');
    assert.equal(guided.condition, 'B');

    // --- FR-13: in A and C the layer is never created ---------------------
    harness.click('end-block');
    for (const condition of ['A', 'C']) {
      harness.selectCondition(condition);
      const still = harness.press(harness.surface);
      assert.equal(app.engine.getState(), 'capturing', `${condition}: capture is unaffected`);
      assert.equal(harness.isDwellArmed(), false, `${condition}: no dwell timer is even armed`);
      assert.equal(harness.dwell(), false, `${condition}: however long the dwell, nothing renders`);
      assert.equal(harness.guideLayers().length, 0, `${condition}: no layer exists`);
      assert.equal(app.guide.getLayer(), null);

      // …while tokenization, matching and execution stay fully functional.
      harness.release(harness.step('D', still, harness.surface), harness.surface);
      assert.equal(app.getLastCommand().commandId, 'scroll-to-bottom');
      assert.equal(harness.guideLayers().length, 0);
    }

    // --- FR-18: a completed logged block ends in the six scales -----------
    harness.selectCondition('D');
    harness.click('start-block');
    while (app.trials.getPrompt() !== null) harness.answerPrompt();
    assert.equal(app.isBlockRunning(), false, 'the block ran to its last trial');
    assert.equal(
      app.logger.getTrials().filter((trial) => trial.phase === 'test').length,
      LOGGED_TRIALS_PER_BLOCK,
    );

    assert.equal(doc.getElementById('questionnaire-gate').hidden, false);
    const rtlx = app.getQuestionnaireForm();
    assert.equal(rtlx.getInstrument(), INSTRUMENT_RTLX);
    assert.equal(rtlx.getCondition(), 'D', 'tagged with the block just completed');
    // F-5: a block boundary leaves the panel expanded, and the questionnaire
    // appearing over it changes nothing about that.
    assert.equal(app.panel.isCollapsed(), false);

    const verdict = await harness.answerQuestionnaire(55);
    assert.equal(verdict.recorded, true);
    assert.equal(rtlx.getState(), 'saved');

    const storedRtlx = app.logger.getQuestionnaires()[0];
    assert.equal(storedRtlx.instrument, INSTRUMENT_RTLX);
    assert.equal(storedRtlx.condition, 'D');
    assert.equal(storedRtlx.participantId, 5);
    assert.deepEqual(Object.keys(storedRtlx.responses).sort(), [...RTLX_SCALE_IDS].sort());

    // --- NFR-05: the one SUS, at session end ------------------------------
    assert.equal(doc.getElementById('questionnaire-continue').hidden, false);
    harness.click('questionnaire-continue');
    assert.equal(app.getQuestionnaireForm().getInstrument(), INSTRUMENT_SUS);
    assert.equal((await harness.answerQuestionnaire(4)).recorded, true);
    harness.click('questionnaire-continue');
    assert.equal(doc.getElementById('questionnaire-gate').hidden, true, 'dismissed once answered');
    assert.equal(app.getQuestionnaireForm(), null);

    // --- FR-19: both land in the one file ---------------------------------
    harness.click('export-button');
    const parsed = parseSessionExport(harness.exported[0]);
    assert.deepEqual(
      parsed.questionnaires.map((record) => record.instrument),
      [INSTRUMENT_RTLX, INSTRUMENT_SUS],
    );
    assert.equal(parsed.questionnaires[0].condition, 'D');
    assert.equal(parsed.questionnaires[1].condition, null);
    assert.equal(parsed.trials.length, app.logger.getTrialCount());

    // F-1: nothing the participant saw said whether any of it was right.
    for (const text of harness.visibleText()) {
      assert.equal(/correct|incorrect/i.test(text), false, `leaked: ${text}`);
    }
  } finally {
    harness.app.destroy();
  }
});

test('pruning is driven by the engine, over layouts prepared at condition start', () => {
  const harness = createHarness();
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(1);

    // PLAN Phase 4 risk 1: the pre-pass has already run for the condition the
    // session opened on, before any stroke.
    const opening = app.pruner.getStats();
    assert.ok(opening.prepared >= 1, 'prepare() ran at condition start');
    assert.ok(
      app.pruner.getPlans().layouts > app.pruner.getPlans().contexts.length,
      'every reachable prefix of every context is laid out',
    );

    // A condition switch is a condition start, and so is a block start.
    harness.selectCondition('D');
    assert.equal(app.pruner.getStats().prepared, opening.prepared + 1);
    harness.click('start-practice');
    assert.equal(app.pruner.getStats().prepared, opening.prepared + 2);

    // The prune is the engine's token event, and the pre-laid-out plan answers.
    const held = harness.press(harness.link);
    assert.equal(harness.dwell(), true);
    assert.equal(app.guide.getEntries().length, 4, 'the four link commands (FR-11)');

    const before = app.pruner.getStats().updates;
    const afterD = harness.step('D', held, harness.link);
    const after = app.pruner.getStats();
    assert.equal(after.updates, before + 1, 'one update per emitted token, and no more');
    assert.ok(after.hits > 0, 'the update was served from the prepared layouts');
    assert.deepEqual(
      app.pruner.getEntries().map((entry) => entry.command),
      ['open-in-background-tab'],
    );
    assert.deepEqual(app.pruner.getPrefix(), ['D']);

    harness.release(afterD, harness.link);
    assert.equal(app.pruner.getContext(), null, 'the stroke is closed with the release');

    // Nothing polls and nothing tokenizes twice: the wiring is the engine's
    // own `onToken` hook, and `main.js` creates no tokenizer of its own.
    assert.match(code(MAIN_SOURCE), /onToken:[\s\S]{0,160}pruner\.onToken\(/);
    assert.equal(/createTokenizer|setInterval|requestAnimationFrame/.test(code(MAIN_SOURCE)), false);
    assert.equal(doc.getElementById('questionnaire-gate').hidden, true, 'no block has completed');
  } finally {
    harness.app.destroy();
  }
});

test('the wired path is instrumented into the engine own event log (NFR-01, NFR-02)', () => {
  const harness = createHarness();
  const { app } = harness;

  try {
    harness.consent();
    harness.identify(1);
    harness.selectCondition('D');

    const held = harness.press(harness.surface);
    assert.equal(harness.dwell(), true);
    harness.release(harness.step('D', held, harness.surface), harness.surface);

    // One log, not two: the timings sit beside the controller's own `press`,
    // `arm`, `token` and `execute` entries.
    const log = app.engine.getLog();
    assert.ok(log.some((entry) => entry.type === 'token'), 'the engine still logs its tokens');
    const updates = log.filter((entry) => entry.type === LOG_GUIDE_UPDATE);
    assert.equal(updates.length, 1, 'one guide-update entry per emitted token (NFR-01)');
    assert.equal(updates[0].prefix, 'D');
    assert.equal(updates[0].remaining, 2, 'what survived the prune is what was logged');
    assert.equal(updates[0].removed, 4);
    assert.equal(updates[0].budgetMs, 50);

    const executions = log.filter((entry) => entry.type === LOG_EXECUTION);
    assert.equal(executions.length, 1, 'one release-to-execution entry per gesture (NFR-02)');
    assert.equal(executions[0].command, 'scroll-to-bottom');
    assert.equal(executions[0].budgetMs, 100);

    const strokes = log.filter((entry) => entry.type === LOG_STROKE_COST);
    assert.equal(strokes.length, 1, 'one per-event summary per stroke, never one per sample');
    assert.ok(strokes[0].events >= 3, 'press, move and release were all timed');

    // The instrument is the pruner's too, so NFR-01 has one distribution.
    assert.equal(app.pruner.getInstrumentation(), app.instrumentation);
    assert.equal(app.instrumentation.getGuideUpdateStats().count, 1);
  } finally {
    harness.app.destroy();
  }
});

/* ------------------------------------------------------------------ *
 * FR-24 end to end — the bloom on a hold, FR-02 intact, and a cancel
 * that leaves the next stroke free (P4-T12, P4-T13)
 * ------------------------------------------------------------------ */

test('press-and-hold blooms, the menu survives, and a cancel then D,R logs close-tab', () => {
  const harness = createHarness({ questionnaireBlocks: 1 });
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(5);
    harness.selectCondition('D'); // contextual vocabulary, guide present
    doc.getElementById('practice-count').value = '2';
    doc.getElementById('practice-count').fire('change');
    harness.click('start-practice');

    const origin = { x: 300, y: 300 };

    // --- FR-10 as amended: the hold alone blooms, with FR-01 unarmed ------
    harness.hold(harness.surface, origin);
    assert.equal(app.engine.getState(), 'pending', 'FR-01 has not armed: nothing moved');
    assert.equal(harness.dwell(), true, 'press-and-hold blooms the guide');
    assert.equal(harness.guideLayers().length, 1);
    assert.equal(app.guide.getEntries().length, 6, 'the whole page column (FR-11)');

    // --- FR-02: a <= 10 px release still opens the native menu ------------
    const logged = app.logger.getTrialCount();
    harness.release({ x: origin.x + 4, y: origin.y + 3 }, harness.surface);
    assert.equal(harness.guideLayers().length, 0, 'the guide is gone at release (SRS §5.1)');
    assert.equal(app.logger.getTrialCount(), logged, 'an unarmed press is no trial');

    const menu = harness.contextMenu();
    assert.equal(menu.prevented, 0, 'preventDefault was never called after a bloomed hold');
    assert.equal(menu.defaultPrevented, false);

    // --- FR-24: out, back to the origin, then a real D,R ------------------
    harness.hold(harness.surface, origin);
    assert.equal(harness.dwell(), true, 'the guide is on screen for this stroke');
    let at = harness.moveTo({ x: origin.x, y: origin.y + 40 }, harness.surface);
    assert.deepEqual(app.engine.getSequence(), ['D']);
    assert.deepEqual(app.pruner.getPrefix(), ['D']);

    // Back inside the 10 px radius: the return is itself a token, and the
    // cancel lands on the sample that carried it.
    at = harness.moveTo({ x: origin.x, y: origin.y + 2 }, harness.surface);
    assert.deepEqual(app.engine.getSequence(), [], 'FR-24: the engine sequence is reset');
    assert.deepEqual(app.pruner.getPrefix(), [], 'FR-24: the prefix is back at the root');
    assert.equal(app.pruner.getEntries().length, 6, 'the guide re-bloomed the full set');

    const cancels = app.instrumentation.getLogEntriesByType(LOG_GUIDE_CANCEL);
    assert.equal(cancels.length, 1, 'exactly one guide-cancel is logged');
    assert.equal(cancels[0].discarded, 'D,U', 'including the token the return emitted');
    assert.equal(cancels[0].context, 'page');

    at = harness.moveTo({ x: origin.x, y: origin.y + 42 }, harness.surface);
    at = harness.moveTo({ x: origin.x + 40, y: origin.y + 42 }, harness.surface);
    assert.deepEqual(app.engine.getSequence(), ['D', 'R']);
    assert.deepEqual(app.pruner.getPrefix(), ['D', 'R']);
    harness.release(at, harness.surface);

    assert.equal(app.getLastCommand().commandId, 'close-tab', 'the post-cancel command ran');
    const trial = app.logger.getTrials()[logged];
    assert.deepEqual(trial.tokens, ['D', 'R'], 'the logged sequence is the post-cancel one');
    assert.equal(trial.executedCommand, 'close-tab');
    assert.equal(app.instrumentation.getLogEntriesByType(LOG_GUIDE_CANCEL).length, 1);
  } finally {
    harness.app.destroy();
  }
});

test('FR-24/FR-04: returning upward then drawing U,R still runs new-tab', () => {
  const harness = createHarness({ questionnaireBlocks: 1 });
  const { app, doc } = harness;

  try {
    harness.consent();
    harness.identify(5);
    harness.selectCondition('D');
    doc.getElementById('practice-count').value = '2';
    doc.getElementById('practice-count').fire('change');
    harness.click('start-practice');

    const origin = { x: 300, y: 300 };
    const logged = app.logger.getTrialCount();

    // Down and back up: the return travels U, and emits U.
    harness.hold(harness.surface, origin);
    harness.moveTo({ x: origin.x, y: origin.y + 40 }, harness.surface);
    harness.moveTo({ x: origin.x, y: origin.y + 2 }, harness.surface);
    assert.equal(app.instrumentation.getLogEntriesByType(LOG_GUIDE_CANCEL).length, 1);
    assert.equal(app.instrumentation.getLogEntriesByType(LOG_GUIDE_CANCEL)[0].discarded, 'D,U');
    assert.deepEqual(app.engine.getSequence(), []);

    // The gap P4-T12 reported: the fresh stroke starts in the very direction
    // the return travelled. FR-04 must not swallow it.
    let at = harness.moveTo({ x: origin.x, y: origin.y - 40 }, harness.surface);
    assert.deepEqual(app.engine.getSequence(), ['U'], 'the U is emitted, not suppressed');
    assert.deepEqual(app.pruner.getPrefix(), ['U'], 'and the guide pruned on it');

    at = harness.moveTo({ x: origin.x + 40, y: origin.y - 40 }, harness.surface);
    assert.deepEqual(app.engine.getSequence(), ['U', 'R']);
    harness.release(at, harness.surface);

    // …and the command it spells executes, and is what the trial records.
    assert.equal(app.getLastCommand().commandId, 'new-tab');
    assert.equal(app.getLastCommand().ok, true);
    const trial = app.logger.getTrials()[logged];
    assert.deepEqual(trial.tokens, ['U', 'R']);
    assert.equal(trial.executedCommand, 'new-tab');
  } finally {
    harness.app.destroy();
  }
});

test('FR-04 is untouched by the cancel: a wavering descent is still one D', () => {
  const harness = createHarness();
  const { app } = harness;

  try {
    harness.consent();
    harness.identify(1);
    harness.selectCondition('D');

    // One uncancelled stroke, three 40 px steps in the same direction: the
    // duplicate-suppression rule still collapses them to a single token.
    const held = harness.press(harness.surface);
    let at = harness.step('D', held, harness.surface);
    at = harness.step('D', at, harness.surface);
    at = harness.step('D', at, harness.surface);
    assert.deepEqual(app.engine.getSequence(), ['D'], 'FR-04 suppresses the repeats');

    harness.release(at, harness.surface);
    assert.equal(app.getLastCommand().commandId, 'scroll-to-bottom');
    assert.equal(app.instrumentation.getLogEntriesByType(LOG_GUIDE_CANCEL).length, 0);
  } finally {
    harness.app.destroy();
  }
});

/* ------------------------------------------------------------------ *
 * FR-13 on the *wired* path, under press-and-hold (X-T8)
 *
 * `guide.test.js` already proves FR-13 of the renderer in isolation. What it
 * cannot prove is the wiring that came after it: FR-10 amended so the dwell
 * runs from the press rather than from FR-01's arm, and `main.js` now calls
 * `beginGuideStroke` at `pointerdown` on **two** paths —
 *
 *   the block path         `trials.beginStroke` opens the condition model's
 *                          per-stroke latch first, so `isGuideAllowed` reads
 *                          the latched condition;
 *   the demonstration path (protocol §6.1, no block running) that latch is
 *                          never opened, so `isGuideAllowed` falls through to
 *                          the *active* condition.
 *
 * Everything below drives the real testbed through the shim. "No guide" is
 * asserted as `createElement` was never called — the standard `guide.test.js`
 * holds the renderer to, because "hidden" is not "never created".
 * ------------------------------------------------------------------ */

/**
 * Count every element the app creates from here on. Only the guide renderer
 * and the pruner call `createElement` during a stroke — the panel writes into
 * markup that already exists, and the recording effects build no DOM — so a
 * count of zero across a press-and-hold is FR-13's "never created", exactly.
 *
 * @param {object} harness the testbed harness
 * @returns {{created: object[], restore: Function}} the counter
 */
function countCreatedElements(harness) {
  const doc = harness.doc;
  const original = doc.createElement;
  /** @type {object[]} */
  const created = [];
  doc.createElement = (tag) => {
    const element = original(tag);
    created.push(element);
    return element;
  };
  return {
    created,
    restore() {
      doc.createElement = original;
    },
  };
}

/**
 * Bring a session up to the point of a press, on whichever press path is asked
 * for.
 *
 * @param {string} condition the condition to run under
 * @param {boolean} inBlock whether a block is running (the `trials.beginStroke`
 *   latch path) or not (the §6.1 demonstration path)
 * @returns {object} the harness
 */
function armedSession(condition, inBlock) {
  const harness = createHarness();
  harness.consent();
  harness.identify(3);
  harness.selectCondition(condition);
  if (inBlock) {
    harness.doc.getElementById('practice-count').value = '4';
    harness.doc.getElementById('practice-count').fire('change');
    harness.click('start-practice');
  }
  // The two paths are told apart by exactly this, in `handlePress`.
  assert.equal(
    harness.app.trials.getPrompt() !== null,
    inBlock,
    inBlock ? 'a block must be running' : 'no block may be running',
  );
  return harness;
}

/** The press point every hold below starts from — the guide's only anchor. */
const HOLD_POINT = Object.freeze({ x: 300, y: 300 });

test('FR-13: a press held past the dwell creates nothing at all in A and C, on both press paths', () => {
  for (const condition of ['A', 'C']) {
    for (const inBlock of [false, true]) {
      const where = `${condition} ${inBlock ? 'in a block' : 'demonstrating'}`;
      const harness = armedSession(condition, inBlock);
      const { app } = harness;

      try {
        const counter = countCreatedElements(harness);

        // Press and hold: the button goes down and the pointer never moves, so
        // FR-01 never arms. FR-10 as amended runs its window from here.
        harness.hold(harness.surface, HOLD_POINT);

        // The condition model answers from the stroke's own latch, and since
        // X-T9 both press paths open one: the demonstration path opens it
        // directly, the block path through `trials.beginStroke`. Either way the
        // answer is no.
        assert.equal(app.conditionModel.isStrokeInFlight(), true, where);
        assert.equal(app.conditionModel.isGuideAllowed(), false, where);
        assert.equal(app.guide.isGuideAllowed(), false, where);

        // FR-13: no timer is armed, so nothing can ever ask for a layer.
        assert.equal(harness.isDwellArmed(), false, `${where}: no dwell timer is armed`);

        // Hold far past the 250 ms — the injected timer makes the wait free,
        // and `dwell` fires whatever is pending until something blooms.
        assert.equal(harness.dwell(500), false, `${where}: nothing blooms, however long`);
        assert.equal(app.guide.isVisible(), false, where);
        assert.equal(app.guide.getLayer(), null, where);
        assert.equal(harness.guideLayers().length, 0, where);
        assert.deepEqual(app.guide.getEntries(), [], where);
        assert.deepEqual(app.pruner.getEntries(), [], where);

        // The evidence FR-13 actually asks for: not hidden — never built.
        assert.equal(
          counter.created.length,
          0,
          `${where}: ${counter.created.length} elements were created during a guide-off hold`,
        );

        // Releasing on the spot leaves FR-02 intact and still builds nothing.
        harness.release(HOLD_POINT, harness.surface);
        assert.equal(counter.created.length, 0, `${where}: nothing is built on release either`);
        assert.equal(harness.guideLayers().length, 0, where);
        counter.restore();
      } finally {
        app.destroy();
      }
    }
  }
});

test('the positive control: B and D do bloom on the same held press, on both press paths', () => {
  for (const condition of ['B', 'D']) {
    for (const inBlock of [false, true]) {
      const where = `${condition} ${inBlock ? 'in a block' : 'demonstrating'}`;
      const harness = armedSession(condition, inBlock);
      const { app } = harness;

      try {
        const counter = countCreatedElements(harness);
        harness.hold(harness.surface, HOLD_POINT);

        assert.equal(app.conditionModel.isGuideAllowed(), true, where);
        assert.equal(harness.isDwellArmed(), true, `${where}: the dwell timer is armed at press`);
        assert.equal(harness.dwell(), true, `${where}: the held press blooms the guide`);
        assert.equal(harness.guideLayers().length, 1, `${where}: exactly one layer`);
        assert.ok(
          counter.created.length > 0,
          `${where}: a bloom must create elements, or the FR-13 check above proves nothing`,
        );

        // …anchored at the press point, untouched by the hold (DECISIONS OQ-1).
        assert.equal(harness.guideLayers()[0].style.left, `${HOLD_POINT.x}px`, where);
        counter.restore();
        harness.release(HOLD_POINT, harness.surface);
      } finally {
        app.destroy();
      }
    }
  }
});

test('a stroke begun in A or C never blooms, even if the condition is switched mid-hold', () => {
  for (const [from, to] of [['A', 'B'], ['C', 'D']]) {
    for (const inBlock of [false, true]) {
      const where = `${from} to ${to}, ${inBlock ? 'in a block' : 'demonstrating'}`;
      const harness = armedSession(from, inBlock);
      const { app } = harness;

      try {
        harness.hold(harness.surface, HOLD_POINT);
        const counter = countCreatedElements(harness);

        // The operator moves the panel to a guide-on condition with the button
        // still down. It lands on neither path: outside a block the stroke's
        // own latch defers it to the release (FR-15), inside one it is held
        // back for the §9.2 confirmation.
        harness.selectCondition(to);
        assert.equal(
          app.conditionModel.getCondition(),
          from,
          `${where}: no switch lands partway through a stroke, on either path`,
        );

        // Either way the stroke keeps the permission it was latched with: no
        // timer was armed at the press, so there is nothing that could fire.
        assert.equal(harness.isDwellArmed(), false, `${where}: still no dwell timer`);
        assert.equal(harness.dwell(500), false, `${where}: no bloom`);
        assert.equal(harness.guideLayers().length, 0, where);
        assert.equal(app.guide.getLayer(), null, where);
        assert.equal(counter.created.length, 0, `${where}: nothing was created`);
        counter.restore();
        harness.release(HOLD_POINT, harness.surface);

        // FR-15 is unaffected by the deferral: outside a block the switch lands
        // the moment the stroke ends. Inside one it is still waiting on the
        // §9.2 confirmation, which this test never gives.
        assert.equal(
          app.conditionModel.getCondition(),
          inBlock ? from : to,
          `${where}: the deferred switch lands at the release`,
        );
      } finally {
        app.destroy();
      }
    }
  }
});

test('inside a block, a mid-stroke switch to A or C is refused, so no logged trial can flip', () => {
  for (const [from, to] of [['B', 'A'], ['D', 'C']]) {
    const harness = armedSession(from, true);
    const { app } = harness;

    try {
      harness.hold(harness.surface, HOLD_POINT);
      assert.notEqual(app.trials.getPrompt(), null);

      harness.selectCondition(to);
      // FR-15 / §9.2: a block in progress does not change condition on a click.
      // This is what keeps the guide-off cells honest *in the data* — a logged
      // stroke cannot be re-labelled while it is still in flight.
      assert.equal(app.conditionModel.getCondition(), from);
      assert.equal(app.isBlockRunning(), true);
      assert.equal(app.conditionModel.getStroke().condition, from);
      assert.equal(app.conditionModel.getStroke().guideAllowed, true);

      // So the bloom that follows is a bloom under `from`, which is correct.
      assert.equal(harness.dwell(), true);
      harness.release(HOLD_POINT, harness.surface);

      const trial = app.logger.getTrials().at(-1) ?? null;
      if (trial !== null) assert.equal(trial.condition, from, 'logged under the latched condition');
    } finally {
      app.destroy();
    }
  }
});

test('outside a block, a mid-hold switch to A or C is deferred, so the stroke keeps its own guide', () => {
  // ------------------------------------------------------------------
  // X-T9 closed the FR-13 hole X-T8 recorded here. The hole was not that a
  // guide bloomed — it was that the guide bloomed on a latch the *model* had
  // already contradicted, because the demonstration path opened no latch at
  // all and so let a switch land partway through a stroke.
  //
  // WHAT CHANGED (src/testbed/main.js, `handlePress` / `closeGuideStroke`)
  //   The demonstration branch now calls `conditionModel.beginStroke` at the
  //   press and `conditionModel.endStroke` at the release or abandonment — the
  //   two halves `trial-engine.js` performs for a trial stroke. With the latch
  //   open, `setCondition` defers (conditions.js :493) instead of applying, so
  //   the stroke keeps the condition it was latched with on *both* press paths
  //   and the deferred switch lands when the stroke ends (FR-15).
  //
  // WHY THE GUIDE STILL BLOOMS HERE
  //   Because the stroke is still running under B (or D) and the panel says so:
  //   the model, the status line and the screen now agree for the whole stroke,
  //   which is exactly what they did not do before. Re-reading permission at
  //   bloom time would be the other kind of fix, and it would break the test
  //   above — a stroke begun in A or C must never bloom, however the panel
  //   moves mid-hold. Latch discipline is the one rule, in both directions.
  // ------------------------------------------------------------------
  for (const [from, to] of [['B', 'A'], ['D', 'C']]) {
    const harness = armedSession(from, false);
    const { app } = harness;

    try {
      harness.hold(harness.surface, HOLD_POINT);
      assert.equal(harness.isDwellArmed(), true, 'the guide-on press armed the dwell');
      assert.equal(app.conditionModel.isStrokeInFlight(), true, 'the press opened the latch');

      const counter = countCreatedElements(harness);
      harness.selectCondition(to);

      // The switch is queued behind the stroke, not live.
      assert.equal(app.conditionModel.getCondition(), from, 'the stroke keeps its condition');
      assert.equal(app.conditionModel.getPendingCondition(), to, 'the switch is queued');

      // The disagreement X-T8 reported is gone: the model's answer and the
      // renderer's latch are the same answer, taken at the same press.
      assert.equal(app.conditionModel.isGuideAllowed(), true, 'the model still says guide');
      assert.equal(app.guide.isGuideAllowed(), true, 'and so does the stroke latch');

      // So the bloom that follows is a bloom under `from`, which is correct —
      // the same reading the block path gives on the same mid-stroke switch.
      assert.equal(harness.dwell(), true, `the guide blooms under condition ${from}`);
      assert.equal(app.guide.isVisible(), true, 'the guide is on screen');
      assert.equal(harness.guideLayers().length, 1, `exactly one layer, in condition ${from}`);
      assert.ok(counter.created.length > 0, 'a bloom creates elements');
      counter.restore();

      // The release ends the stroke: the guide goes, and the queued switch
      // lands there and only there (FR-15, FR-16).
      harness.release(HOLD_POINT, harness.surface);
      assert.equal(harness.guideLayers().length, 0);
      assert.equal(app.guide.getLayer(), null);
      assert.equal(app.conditionModel.isStrokeInFlight(), false, 'the latch closed');
      assert.equal(app.conditionModel.getCondition(), to, 'the deferred switch landed');
      assert.equal(app.conditionModel.getPendingCondition(), null, 'and nothing is left queued');
      assert.equal(app.conditionModel.isGuideAllowed(), false, `no guide in condition ${to}`);

      // And the next demonstration press runs under the condition that landed:
      // no timer is armed, so nothing can ask for a layer (FR-13).
      harness.hold(harness.surface, HOLD_POINT);
      assert.equal(harness.isDwellArmed(), false, `no dwell timer in condition ${to}`);
      assert.equal(harness.dwell(500), false, `no bloom in condition ${to}`);
      harness.release(HOLD_POINT, harness.surface);
    } finally {
      app.destroy();
    }
  }
});

/* ------------------------------------------------------------------ *
 * A QUEUED CONDITION SWITCH IS VISIBLE (X-T10)
 *
 * X-T9 made a mid-demonstration switch defer to the end of the stroke, which
 * is the correct behaviour. What it left behind was a silent disagreement on
 * screen: the radio jumps to the requested letter, the status line still reads
 * the latched one, and nothing says why. This project has shipped that shape
 * of defect twice — a banner stuck on a finished block's prompt, and a refusal
 * rendered off-screen from its button — so the deferral now explains itself,
 * in the one message region beneath the block controls (P3-T10), and takes
 * itself down when the switch lands.
 * ------------------------------------------------------------------ */

test('a switch queued behind a demonstration stroke says so, and the note clears when it lands', () => {
  for (const [from, to] of [['B', 'A'], ['A', 'D']]) {
    const where = `${from} to ${to}`;
    const harness = armedSession(from, false);
    const { app, doc } = harness;
    const message = doc.getElementById('panel-message');

    try {
      // Between strokes the switch applies at once, so there is nothing to
      // explain and nothing is said (criterion 2).
      assert.equal(app.conditionModel.getCondition(), from, where);
      assert.equal(harness.text('panel-message'), '', `${where}: an immediate switch is silent`);
      assert.equal(message.hidden, true, `${where}: and shows nothing`);

      // Now the operator is demonstrating (protocol §6.1) and switches mid-hold.
      harness.hold(harness.surface, HOLD_POINT);
      assert.equal(app.conditionModel.isStrokeInFlight(), true, `${where}: the latch is open`);
      harness.selectCondition(to);

      // The deferral itself is X-T9's and is unchanged.
      assert.equal(app.conditionModel.getCondition(), from, `${where}: the stroke keeps its own`);
      assert.equal(app.conditionModel.getPendingCondition(), to, `${where}: the switch is queued`);

      // And it is now *said*, in the region beneath the block controls, naming
      // the condition running now, the one queued, and when it lands.
      const note = harness.text('panel-message');
      assert.equal(message.hidden, false, `${where}: the note is showing`);
      assert.equal(message.getAttribute('aria-hidden'), null, `${where}: not hidden from AT`);
      assert.ok(note.includes(`Condition ${to} is queued`), `${where}: which is queued`);
      assert.ok(note.includes(`keeps condition ${from}`), `${where}: which is running now`);
      assert.match(note, /stroke ends/, `${where}: when the queued one lands`);

      // F-1: this is condition state and nothing else. No correctness, ever.
      assert.equal(/correct|incorrect|wrong|right|score|✓|✗/i.test(note), false, where);

      // The release lands the switch — and the note goes with it (criterion 2).
      harness.release(HOLD_POINT, harness.surface);
      assert.equal(app.conditionModel.getCondition(), to, `${where}: the switch landed`);
      assert.equal(app.conditionModel.getPendingCondition(), null, where);
      assert.equal(harness.text('panel-message'), '', `${where}: the note cleared`);
      assert.equal(message.hidden, true, `${where}: and the region is hidden again`);
      assert.equal(app.panel.getQueuedConditionMessage(), null, where);
    } finally {
      app.destroy();
    }
  }
});

test('re-selecting the running condition mid-stroke cancels the queued switch and its note', () => {
  const harness = armedSession('B', false);
  const { app, doc } = harness;
  const message = doc.getElementById('panel-message');

  try {
    harness.hold(harness.surface, HOLD_POINT);
    harness.selectCondition('D');
    assert.equal(app.conditionModel.getPendingCondition(), 'D', 'queued');
    assert.notEqual(harness.text('panel-message'), '', 'and announced');

    // conditions.js: re-selecting the condition in flight cancels the queue
    // rather than queueing a no-op. Nothing is then waiting, so nothing is said.
    harness.selectCondition('B');
    assert.equal(app.conditionModel.getPendingCondition(), null, 'the queue is cancelled');
    assert.equal(harness.text('panel-message'), '', 'the note went with it');
    assert.equal(message.hidden, true);

    harness.release(HOLD_POINT, harness.surface);
    assert.equal(app.conditionModel.getCondition(), 'B', 'and nothing landed at the release');
  } finally {
    app.destroy();
  }
});

test('the queued note shares the one message region, loses to a refusal, and meets AA', () => {
  const harness = armedSession('B', false);
  const { app, doc } = harness;
  const message = doc.getElementById('panel-message');

  try {
    harness.hold(harness.surface, HOLD_POINT);
    harness.selectCondition('D');
    assert.equal(message.getAttribute('data-kind'), 'info', 'a note, not a refusal');

    // One surface, not two: a refusal written while the note is up replaces it
    // and survives the release, rather than being wiped by the clear-up.
    app.panel.setMessage('No block is running.', 'error');
    assert.equal(message.getAttribute('data-kind'), 'error');
    harness.release(HOLD_POINT, harness.surface);
    assert.equal(harness.text('panel-message'), 'No block is running.', 'the refusal stands');
    assert.equal(app.conditionModel.getCondition(), 'D', 'and the switch still landed');

    // The panel invented no second status surface for this (criterion 3).
    assert.equal((INDEX_HTML.match(/aria-live=/g) ?? []).length > 0, true);
    assert.match(code(PANEL_SOURCE), /renderMessage\(queuedConditionMessage, 'info'\)/);
    assert.equal(/getElementById|querySelector/.test(code(PANEL_SOURCE)), false);
  } finally {
    app.destroy();
  }

  // NFR-06: the note's own colours, taken from the rule it is styled by.
  const css = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/testbed.css'), 'utf8');
  const rule = INDEX_HTML.match(/\.panel-message,[\s\S]*?\{[^}]*\}/);
  assert.notEqual(rule, null, 'the base message rule exists');
  const token = (name) => css.match(new RegExp(name + ':\\s*(#[0-9a-f]{6})'))[1];
  const ratio = contrastRatio(token('--ink'), token('--quote'));
  assert.ok(ratio >= 4.5, `the note is only ${ratio.toFixed(2)}:1`);
});
