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
 *   FR-19  the exported file parses and holds the session.
 *   FR-20  the block order shown is a row of the protocol §5 Williams square.
 *   NFR-07 nothing starts and nothing is logged before consent.
 *   F-1    correctness appears on no surface, at any point.
 *   F-2    no per-trial control exists.
 *   F-5    the panel is collapsed for the whole of a block.
 *   P3-T10 a refused action explains itself beside the control that was
 *          pressed, visibly and in a live region (NFR-06).
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { CONTEXTS } from '../src/engine/context-resolver.js';
import { createRecordingEffects, getCommand } from '../src/testbed/commands.js';
import { parseSessionExport } from '../src/testbed/export.js';
import { TRIAL_FIELDS, validateTrialRecord } from '../src/testbed/logger.js';
import {
  TESTBED_ELEMENT_IDS,
  buildBlockPrompts,
  collectElements,
  createTestbed,
} from '../src/testbed/main.js';
import {
  LOGGED_TRIALS_PER_BLOCK,
  WILLIAMS_SQUARE,
  blockOrderFor,
  orderingIndexFor,
} from '../src/testbed/panel.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_HTML = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/index.html'), 'utf8');
const MAIN_SOURCE = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/main.js'), 'utf8');
const PANEL_SOURCE = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/panel.js'), 'utf8');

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

  let clock = 1_000;
  const app = createTestbed({
    doc,
    win,
    elements,
    effects,
    now: () => (clock += 10),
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
    answerPrompt,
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
    assert.equal(doc.getElementById('prompt-banner').getAttribute('data-prism-banner'), 'block-end');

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
