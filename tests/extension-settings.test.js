/**
 * W-T38 — the extension's three settings, all extension-side (`src/engine/`
 * and `src/testbed/` are not touched):
 *
 *   (a) trackpad mode: an Alt + left drag runs the command a right-drag runs,
 *       in each of the four contexts
 *   (b) an Alt+click within the 10 px gate passes through untouched (FR-02's
 *       mirror)
 *   (c) the click after an Alt stroke that crossed the gate is cancelled —
 *       and nothing else is: not the next click, not the next menu
 *   (d) trackpad mode off ignores Alt + left entirely
 *   (e) larger sensitivity: 20 px to arm, 60 px per stroke, the guide's FR-24
 *       radius and geometry follow, and the options page's recorder agrees
 *   (f) host matching: exact, parent domain, no `notexample.com`, and
 *       `location.ancestorOrigins` for sub-frames
 *   (g) live on/off through `chrome.storage.onChanged`, running the real
 *       `content.js`
 *   (h) a corrupt settings value (or an unreadable key, or a missing
 *       settings module) gives the defaults and never breaks a page
 *
 * Everything runs under plain Node against a DOM shim that propagates events
 * (window capture → target → bubble, `stopPropagation`, `composedPath()`), as
 * in `extension-sites.test.js`, and a stubbed `chrome`.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createSequenceRecorder } from '../src/extension/bindings.js';
import {
  ALT_STROKE,
  createCaptureTarget,
  createGestureHost,
  guideGeometryFor,
  isAltStroke,
} from '../src/extension/gesture-host.js';
import {
  DEFAULT_SETTINGS,
  MAX_DISABLED_SITES,
  SENSITIVITY_LARGER,
  SENSITIVITY_STANDARD,
  SETTINGS_KEY,
  SETTINGS_VERSION,
  addDisabledSite,
  createSettingsStore,
  frameHostnames,
  hostMatches,
  hostOptionsDiffer,
  hostOptionsFor,
  isFrameDisabled,
  isHostDisabled,
  normaliseHostname,
  removeDisabledSite,
  sanitiseDisabledSites,
  sanitiseSettings,
  settingsFromChange,
  thresholdsFor,
} from '../src/extension/settings.js';
import { DEFAULT_TOKEN_THRESHOLD_PX } from '../src/engine/tokenizer.js';
import { DEFAULT_MOVE_THRESHOLD_PX } from '../src/engine/trigger-controller.js';
import { GUIDE_GEOMETRY } from '../src/testbed/guide.js';
import { VOCABULARY } from '../src/testbed/commands.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(PROJECT_ROOT, 'src');
const CONTENT_SOURCE = readFileSync(resolve(SRC, 'extension/content.js'), 'utf8');

/* ------------------------------------------------------------------ *
 * A DOM shim that propagates (as in extension-sites.test.js)
 * ------------------------------------------------------------------ */

/**
 * @param {unknown} options an addEventListener options argument
 * @returns {boolean} whether it asks for the capture phase
 */
function isCapture(options) {
  return options === true || (options !== null && typeof options === 'object' && options.capture === true);
}

/**
 * @param {object} self the object
 * @returns {object} it, with DOM-style listeners
 */
function makeEventTarget(self) {
  const listeners = new Map();
  self.listeners = listeners;
  self.addEventListener = (type, fn, options) => {
    if (typeof fn !== 'function') return;
    const capture = isCapture(options);
    if (!listeners.has(type)) listeners.set(type, []);
    const list = listeners.get(type);
    if (list.some((entry) => entry.fn === fn && entry.capture === capture)) return;
    list.push({ fn, capture, removed: false });
  };
  self.removeEventListener = (type, fn, options) => {
    const capture = isCapture(options);
    const list = listeners.get(type) ?? [];
    const index = list.findIndex((entry) => entry.fn === fn && entry.capture === capture);
    if (index >= 0) {
      list[index].removed = true;
      list.splice(index, 1);
    }
  };
  self.listenerCount = (type, capture) =>
    (listeners.get(type) ?? []).filter((entry) => capture === undefined || entry.capture === capture).length;
  return self;
}

/**
 * @param {object} parent a node
 * @param {object} child a node
 * @returns {object} the child
 */
function attach(parent, child) {
  if (child.parentNode) child.parentNode.removeChild(child);
  child.parentNode = parent;
  parent.childNodes.push(child);
  if (child.nodeType === 1) parent.children.push(child);
  return child;
}

/**
 * @param {object} node a node
 * @param {object} doc its document
 * @returns {object} it, with child-list methods
 */
function makeParent(node, doc) {
  node.children = [];
  node.childNodes = [];
  node.ownerDocument = doc;
  node.appendChild = (child) => attach(node, child);
  node.removeChild = (child) => {
    const index = node.childNodes.indexOf(child);
    if (index < 0) throw new Error('removeChild: not a child');
    node.childNodes.splice(index, 1);
    const elementIndex = node.children.indexOf(child);
    if (elementIndex >= 0) node.children.splice(elementIndex, 1);
    child.parentNode = null;
    return child;
  };
  node.replaceChildren = (...next) => {
    for (const child of [...node.childNodes]) node.removeChild(child);
    for (const child of next) node.appendChild(child);
  };
  return node;
}

/**
 * @param {object} node a node
 * @returns {object | null} its parent, stepping from a shadow root to its host
 */
function composedParent(node) {
  if (node.parentNode) return node.parentNode;
  if (node.nodeType === 11) return node.host ?? null;
  return null;
}

/**
 * @param {object} doc the document
 * @param {string} tag the tag
 * @returns {object} an element
 */
function createElement(doc, tag) {
  const attributes = new Map();
  const element = makeParent(
    makeEventTarget({
      nodeType: 1,
      tagName: String(tag).toUpperCase(),
      className: '',
      textContent: '',
      style: {},
      parentNode: null,
      shadowRoot: null,
      getAttribute: (name) => (attributes.has(name) ? attributes.get(name) : null),
      setAttribute: (name, value) => attributes.set(name, String(value)),
      removeAttribute: (name) => attributes.delete(name),
      hasAttribute: (name) => attributes.has(name),
    }),
    doc,
  );
  Object.defineProperty(element, 'isConnected', {
    get() {
      let node = element;
      while (node) {
        if (node === doc) return true;
        node = composedParent(node);
      }
      return false;
    },
  });
  element.attachShadow = ({ mode }) => {
    const root = makeParent(makeEventTarget({ nodeType: 11, mode, host: element, parentNode: null }), doc);
    if (mode === 'open') element.shadowRoot = root;
    return root;
  };
  return element;
}

/**
 * @param {object} parent an element
 * @param {string} text its own text
 * @returns {object} the text node
 */
function appendText(parent, text) {
  parent.textContent += text;
  return attach(parent, { nodeType: 3, nodeValue: text, textContent: text, parentNode: null });
}

/**
 * A fresh page on `host`, optionally a sub-frame with ancestors.
 *
 * @param {object} [options] `{ host, ancestors, subFrame, width, height }`
 * @returns {{doc: object, win: object}} the page
 */
function createPage({ host = 'www.example.com', ancestors = null, subFrame = false, width = 1440, height = 900 } = {}) {
  const origin = `https://${host}`;
  const doc = makeEventTarget({ nodeType: 9, parentNode: null, baseURI: `${origin}/page` });
  makeParent(doc, doc);
  doc.createElement = (tag) => createElement(doc, tag);
  doc.documentElement = attach(doc, createElement(doc, 'html'));
  doc.documentElement.setPointerCapture = () => {};
  doc.documentElement.releasePointerCapture = () => {};
  doc.head = doc.documentElement.appendChild(createElement(doc, 'head'));
  doc.body = doc.documentElement.appendChild(createElement(doc, 'body'));
  doc.elementsFromPoint = () => [];
  doc.querySelectorAll = () => [];

  let selection = null;
  const location = { protocol: 'https:', href: `${origin}/page`, origin, hostname: host };
  if (ancestors !== null) {
    // A DOMStringList: indexed, with `length` and `item()`, not an Array.
    const list = { length: ancestors.length, item: (index) => ancestors[index] ?? null };
    ancestors.forEach((value, index) => {
      list[index] = value;
    });
    location.ancestorOrigins = list;
  }
  const win = makeEventTarget({
    document: doc,
    innerWidth: width,
    innerHeight: height,
    location,
    origin,
    history: { length: 1, go() {} },
    getSelection: () => selection,
    setSelection: (next) => {
      selection = next;
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  win.top = subFrame ? { frame: 'the parent' } : win;
  doc.defaultView = win;
  return { doc, win };
}

/**
 * Dispatch an event through the composed tree: window capture down to the
 * target, the target, then bubbling back up to the window.
 *
 * @param {object} target the real target
 * @param {object} init the event's fields
 * @returns {object} the event
 */
function dispatchEvent(target, init) {
  const path = [];
  for (let node = target; node; ) {
    path.push(node);
    node = composedParent(node) ?? (node.nodeType === 9 ? node.defaultView : null);
  }
  let stopped = false;
  const event = {
    ...init,
    target,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
    stopPropagation() {
      stopped = true;
    },
    stopImmediatePropagation() {
      stopped = true;
    },
    composedPath: () => path.slice(),
  };
  const invoke = (node, capture) => {
    for (const entry of [...(node.listeners?.get(event.type) ?? [])]) {
      if (entry.removed || entry.capture !== capture) continue;
      event.currentTarget = node;
      entry.fn(event);
    }
  };
  for (let index = path.length - 1; index >= 0 && !stopped; index -= 1) invoke(path[index], true);
  for (let index = 0; index < path.length && !stopped; index += 1) invoke(path[index], false);
  event.propagationStopped = stopped;
  return event;
}

/** A fake clock whose timers fire only when advanced. */
function createClock(start = 1_000) {
  let current = start;
  let nextId = 1;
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
  };
}

/* ------------------------------------------------------------------ *
 * The host, wired as content.js wires it
 * ------------------------------------------------------------------ */

/**
 * @param {object} [options] `{ trackpadMode, sensitivity }`
 * @returns {object} the harness
 */
function createHarness({ trackpadMode = false, sensitivity = SENSITIVITY_STANDARD } = {}) {
  const { doc, win } = createPage();
  const clock = createClock();
  const { moveThresholdPx, tokenThresholdPx } = thresholdsFor({ sensitivity });
  const commands = [];
  const strokes = [];
  const errors = [];
  const host = createGestureHost({
    doc,
    win,
    target: createCaptureTarget({ win, doc, trackpadMode, moveThresholdPx }),
    contextMenuTarget: win,
    moveThresholdPx,
    tokenThresholdPx,
    runCommand: (context, tokens, target) => {
      const record = { context, tokens: [...tokens], target };
      commands.push(record);
      return record;
    },
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onStroke: (detail) => strokes.push(detail),
    onError: (scope, error) => errors.push({ scope, error }),
  });
  assert.equal(host.start(), true);

  const paragraph = doc.body.appendChild(doc.createElement('p'));
  appendText(paragraph, 'Plain body text.');
  const link = doc.body.appendChild(doc.createElement('a'));
  link.setAttribute('href', 'https://example.org/next');
  link.href = 'https://example.org/next';
  appendText(link, 'A link');
  const img = doc.body.appendChild(doc.createElement('img'));
  img.setAttribute('src', 'https://example.org/picture.png');
  img.src = 'https://example.org/picture.png';
  img.currentSrc = img.src;
  const selected = doc.body.appendChild(doc.createElement('p'));
  appendText(selected, 'Some selected words.');

  return { doc, win, clock, host, commands, strokes, errors, nodes: { paragraph, link, img, selected } };
}

/**
 * The path that spells `tokens` at `stepPx` per token, in two moves each.
 *
 * @param {string[]} tokens the directions
 * @param {number} stepPx travel per token
 * @returns {{dx: number, dy: number}[]} cumulative offsets from the press
 */
function pathFor(tokens, stepPx = 50) {
  const unit = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
  const path = [];
  let x = 0;
  let y = 0;
  for (const token of tokens) {
    const [ux, uy] = unit[token];
    path.push({ dx: x + (ux * stepPx) / 2, dy: y + (uy * stepPx) / 2 });
    x += ux * stepPx;
    y += uy * stepPx;
    path.push({ dx: x, dy: y });
  }
  return path;
}

const AT = { x: 400, y: 300 };

/**
 * One right-button stroke, then the `contextmenu` the OS sends after it.
 *
 * @param {object} harness the harness
 * @param {object} target the element pressed
 * @param {{dx: number, dy: number}[]} path offsets from the press
 * @returns {{menu: object}} the contextmenu event
 */
function rightStroke(harness, target, path) {
  const common = { pointerId: 1, pointerType: 'mouse', altKey: false };
  dispatchEvent(target, { ...common, type: 'pointerdown', button: 2, buttons: 2, clientX: AT.x, clientY: AT.y });
  for (const step of path) {
    dispatchEvent(target, {
      ...common,
      type: 'pointermove',
      button: -1,
      buttons: 2,
      clientX: AT.x + step.dx,
      clientY: AT.y + step.dy,
    });
  }
  const last = path.at(-1) ?? { dx: 0, dy: 0 };
  dispatchEvent(target, {
    ...common,
    type: 'pointerup',
    button: 2,
    buttons: 0,
    clientX: AT.x + last.dx,
    clientY: AT.y + last.dy,
  });
  return { menu: dispatchEvent(target, { type: 'contextmenu', button: 2 }) };
}

/**
 * One Alt + left-button stroke, with the `selectstart` and `dragstart` the
 * browser raises during it, then the `click` it raises after it.
 *
 * @param {object} harness the harness
 * @param {object} target the element pressed
 * @param {{dx: number, dy: number}[]} path offsets from the press
 * @param {object} [options] `{ altKey }`
 * @returns {{selectstart: object, dragstart: object, click: object}} those events
 */
function altStroke(harness, target, path, { altKey = true } = {}) {
  const common = { pointerId: 1, pointerType: 'mouse', altKey };
  dispatchEvent(target, { ...common, type: 'pointerdown', button: 0, buttons: 1, clientX: AT.x, clientY: AT.y });
  const selectstart = dispatchEvent(target, { type: 'selectstart' });
  let dragstart = null;
  for (const [index, step] of path.entries()) {
    dispatchEvent(target, {
      ...common,
      type: 'pointermove',
      button: -1,
      buttons: 1,
      clientX: AT.x + step.dx,
      clientY: AT.y + step.dy,
    });
    if (index === 0) dragstart = dispatchEvent(target, { type: 'dragstart' });
  }
  const last = path.at(-1) ?? { dx: 0, dy: 0 };
  dispatchEvent(target, {
    ...common,
    type: 'pointerup',
    button: 0,
    buttons: 0,
    clientX: AT.x + last.dx,
    clientY: AT.y + last.dy,
  });
  const click = dispatchEvent(target, { type: 'click', button: 0, altKey, detail: 1 });
  return { selectstart, dragstart: dragstart ?? dispatchEvent(target, { type: 'dragstart' }), click };
}

/**
 * @param {object} element the element
 * @param {string} type the event type
 * @returns {object[]} every event of that type the page's own listener on it saw
 */
function pageListener(element, type) {
  const seen = [];
  element.addEventListener(type, (event) => seen.push(event));
  return seen;
}

/**
 * A selection over `node`, as the context resolver reads one.
 *
 * @param {object} node the selected paragraph
 * @returns {object} the Selection-like stub
 */
function selectionOver(node) {
  return {
    isCollapsed: false,
    rangeCount: 1,
    toString: () => 'Some selected words.',
    getRangeAt: () => ({ collapsed: false }),
    containsNode: (candidate) => {
      for (let current = candidate; current; current = current.parentNode) {
        if (current === node) return true;
      }
      return false;
    },
  };
}

/* ------------------------------------------------------------------ *
 * (a) Alt + left runs what a right-drag runs, in each context
 * ------------------------------------------------------------------ */

const CONTEXT_CASES = [
  ['page', (nodes) => nodes.paragraph],
  ['link', (nodes) => nodes.link],
  ['image', (nodes) => nodes.img],
  ['selection', (nodes) => nodes.selected],
];

for (const [context, pick] of CONTEXT_CASES) {
  const entries = VOCABULARY.filter((entry) => entry.context === context);

  test(`(a) ${context}: every Alt + left drag runs the command the same right-drag runs`, () => {
    assert.ok(entries.length > 0);
    for (const entry of entries) {
      const results = {};
      for (const kind of ['right', 'alt']) {
        const harness = createHarness({ trackpadMode: true });
        const target = pick(harness.nodes);
        if (context === 'selection') harness.win.setSelection(selectionOver(harness.nodes.selected));
        const path = pathFor(entry.tokens);
        if (kind === 'right') rightStroke(harness, target, path);
        else altStroke(harness, target, path);
        assert.equal(harness.strokes.length, 1, `${kind} ${entry.tokens}: one release`);
        assert.deepEqual(harness.errors, []);
        const last = harness.host.engine.getLastResult();
        const nameOf = (node) =>
          Object.keys(harness.nodes).find((key) => harness.nodes[key] === node) ?? String(node?.nodeType);
        results[kind] = {
          status: last.status,
          context: last.context,
          tokens: last.tokens,
          commandId: last.command,
          resolved: harness.strokes[0].resolvedContext,
          ran: harness.commands.map((record) => ({
            context: record.context,
            tokens: record.tokens,
            target: nameOf(record.target),
          })),
        };
        harness.host.stop();
      }
      assert.equal(results.right.status, 'exact', `right-drag ${context} ${entry.tokens} matches`);
      assert.equal(results.right.commandId, entry.command);
      assert.equal(results.right.resolved, context);
      assert.equal(results.right.ran.length, 1, 'the command ran once');
      assert.deepEqual(results.alt, results.right, `${context} ${entry.tokens.join(',')}: Alt = right`);
    }
  });
}

test('(a) the stand-in reports the secondary button and forwards everything else, bound', () => {
  const { doc, win } = createPage();
  const target = createCaptureTarget({ win, doc, trackpadMode: true });
  const seen = [];
  const first = (event) => seen.push(['first', event]);
  const second = (event) => seen.push(['second', event]);
  target.addEventListener('pointerdown', first);
  target.addEventListener('pointerdown', second);
  target.addEventListener('pointermove', first);
  target.addEventListener('pointerup', first);
  const coalesced = [{ clientX: 401, clientY: 301, timeStamp: 7 }];
  const down = dispatchEvent(doc.body, {
    type: 'pointerdown',
    button: 0,
    buttons: 1,
    altKey: true,
    pointerId: 9,
    pointerType: 'mouse',
    clientX: 400,
    clientY: 300,
    timeStamp: 5,
    getCoalescedEvents: () => coalesced,
  });
  const [[, a], [, b]] = seen;
  assert.equal(a, b, 'one stand-in per real event: every listener sees the same object');
  assert.notEqual(a, down);
  assert.equal(isAltStroke(a), true);
  assert.equal(a[ALT_STROKE], true);
  assert.equal(a.button, 2);
  assert.equal(a.buttons, 3, 'bit 2 set while the primary is held');
  assert.equal(a.target, doc.body);
  assert.equal(a.pointerId, 9);
  assert.equal(a.pointerType, 'mouse');
  assert.equal(a.clientX, 400);
  assert.equal(a.timeStamp, 5);
  assert.deepEqual(a.composedPath(), down.composedPath());
  assert.equal(a.getCoalescedEvents(), coalesced);
  a.preventDefault();
  assert.equal(down.defaultPrevented, true, 'preventDefault reaches the real event');
  assert.equal(isAltStroke(down), false, 'the page event itself is never marked');

  dispatchEvent(doc.body, { type: 'pointermove', button: -1, buttons: 1, pointerId: 9, clientX: 400, clientY: 340 });
  assert.equal(seen[2][1].buttons, 3);
  dispatchEvent(doc.body, { type: 'pointerup', button: 0, buttons: 0, pointerId: 9, clientX: 400, clientY: 340 });
  assert.equal(seen[3][1].button, 2, 'button 2 on the release');
  assert.equal(seen[3][1].buttons, 0, 'no button held after it');
  assert.equal(target.isAltStrokeActive(), false);

  // A plain left press, or another pointer, is passed through as it is.
  const plain = dispatchEvent(doc.body, { type: 'pointerdown', button: 0, buttons: 1, pointerId: 9, clientX: 1, clientY: 1 });
  assert.equal(seen[4][1], plain);
  assert.equal(seen[4][1].button, 0);

  target.removeEventListener('pointerdown', first);
  target.removeEventListener('pointerdown', second);
  target.removeEventListener('pointermove', first);
  target.removeEventListener('pointerup', first);
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click', 'selectstart', 'dragstart', 'keyup', 'keydown']) {
    assert.equal(win.listenerCount(type), 0, `${type} removed with the last listener`);
  }
});

/* ------------------------------------------------------------------ *
 * (b) a short Alt+click is untouched; (c) the click after a stroke is not
 * ------------------------------------------------------------------ */

test('(b) an Alt+click of 10 px or less passes through untouched, and runs nothing', () => {
  const harness = createHarness({ trackpadMode: true });
  const clicks = pageListener(harness.nodes.link, 'click');
  for (const path of [[], [{ dx: 5, dy: 6 }], [{ dx: 6, dy: 8 }]]) {
    const before = clicks.length;
    const { click } = altStroke(harness, harness.nodes.link, path);
    assert.equal(click.defaultPrevented, false, 'Chrome may follow or download the link as it would');
    assert.equal(click.propagationStopped, false);
    assert.equal(clicks.length, before + 1, 'the page heard its click');
    assert.equal(harness.strokes.at(-1).status, 'unarmed');
  }
  assert.equal(harness.commands.length, 0);
  const keyup = dispatchEvent(harness.doc.body, { type: 'keyup', key: 'Alt' });
  assert.equal(keyup.defaultPrevented, false, 'no gesture, so the Alt release is the page\'s');
  harness.host.stop();
});

test('(c) after an Alt stroke past the gate, its click is cancelled — and only that click', () => {
  const harness = createHarness({ trackpadMode: true });
  const clicks = pageListener(harness.nodes.link, 'click');
  const { selectstart, dragstart, click } = altStroke(harness, harness.nodes.link, pathFor(['D']));
  assert.equal(harness.strokes.at(-1).status, 'exact');
  assert.equal(harness.commands.length, 1);
  assert.equal(selectstart.defaultPrevented, true, 'no text selection during the stroke');
  assert.equal(dragstart.defaultPrevented, true, 'no link drag during the stroke');
  assert.equal(click.defaultPrevented, true, 'no link follow, no Alt+click download');
  assert.equal(click.propagationStopped, true);
  assert.equal(clicks.length, 0, 'the page never heard it');
  const keyup = dispatchEvent(harness.doc.body, { type: 'keyup', key: 'Alt' });
  assert.equal(keyup.defaultPrevented, true, 'the Alt release after a gesture is consumed (Chrome menu)');

  // Nothing after it is touched.
  assert.equal(dispatchEvent(harness.doc.body, { type: 'selectstart' }).defaultPrevented, false);
  assert.equal(dispatchEvent(harness.doc.body, { type: 'keydown', key: 'Alt' }).defaultPrevented, false);
  assert.equal(dispatchEvent(harness.doc.body, { type: 'keyup', key: 'Alt' }).defaultPrevented, false);
  const plain = altStroke(harness, harness.nodes.link, [], { altKey: false });
  assert.equal(plain.click.defaultPrevented, false, 'the next ordinary click is the page\'s');
  assert.equal(clicks.length, 1);
  harness.host.stop();
});

test('(c) a pending cancel never eats a click it does not belong to', () => {
  const harness = createHarness({ trackpadMode: true });
  // The stroke's own click never arrives (released over a frame, say)...
  const common = { pointerId: 1, pointerType: 'mouse', altKey: true };
  dispatchEvent(harness.nodes.paragraph, { ...common, type: 'pointerdown', button: 0, buttons: 1, clientX: 400, clientY: 300 });
  dispatchEvent(harness.nodes.paragraph, { ...common, type: 'pointermove', buttons: 1, clientX: 400, clientY: 360 });
  dispatchEvent(harness.nodes.paragraph, { ...common, type: 'pointerup', button: 0, buttons: 0, clientX: 400, clientY: 360 });
  // ...then the keyboard activates a link: Enter, then its click.
  dispatchEvent(harness.nodes.link, { type: 'keydown', key: 'Enter' });
  const keyboardClick = dispatchEvent(harness.nodes.link, { type: 'click', button: 0, detail: 0 });
  assert.equal(keyboardClick.defaultPrevented, false);
  harness.host.stop();
});

test('(c) FR-02 in trackpad mode: right-drag is unchanged, and an Alt stroke leaves no menu suppressed', () => {
  const harness = createHarness({ trackpadMode: true });
  assert.equal(rightStroke(harness, harness.nodes.paragraph, [{ dx: 5, dy: 6 }]).menu.defaultPrevented, false);
  assert.equal(rightStroke(harness, harness.nodes.paragraph, pathFor(['D'])).menu.defaultPrevented, true);

  altStroke(harness, harness.nodes.paragraph, pathFor(['D']));
  assert.equal(harness.host.engine.controller.isMenuSuppressionLatched(), false);
  // The keyboard's Menu key, with no press before it: the menu opens.
  const keyboardMenu = dispatchEvent(harness.nodes.paragraph, { type: 'contextmenu', button: 0 });
  assert.equal(keyboardMenu.defaultPrevented, false);
  assert.equal(rightStroke(harness, harness.nodes.paragraph, [{ dx: 3, dy: 4 }]).menu.defaultPrevented, false);
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * (d) trackpad mode off
 * ------------------------------------------------------------------ */

test('(d) trackpad mode off ignores Alt + left entirely, and installs nothing for it', () => {
  const harness = createHarness({ trackpadMode: false });
  for (const type of ['click', 'selectstart', 'dragstart', 'keyup', 'keydown']) {
    assert.equal(harness.win.listenerCount(type), 0, `no ${type} listener`);
  }
  const clicks = pageListener(harness.nodes.link, 'click');
  const { selectstart, dragstart, click } = altStroke(harness, harness.nodes.link, pathFor(['D', 'R']));
  assert.equal(harness.strokes.length, 0, 'the engine never saw a press');
  assert.equal(harness.commands.length, 0);
  assert.equal(harness.host.getResolution(), null);
  assert.equal(selectstart.defaultPrevented, false);
  assert.equal(dragstart.defaultPrevented, false);
  assert.equal(click.defaultPrevented, false);
  assert.equal(clicks.length, 1);
  assert.equal(dispatchEvent(harness.doc.body, { type: 'keyup', key: 'Alt' }).defaultPrevented, false);
  // Right-drag still works.
  rightStroke(harness, harness.nodes.link, pathFor(['D']));
  assert.equal(harness.strokes.at(-1).status, 'exact');
  harness.host.stop();
});

test('(d) the default adapter registers listeners exactly as given (the W-T33 shape)', () => {
  const calls = [];
  const win = {
    addEventListener: (...args) => calls.push(['add', ...args]),
    removeEventListener: (...args) => calls.push(['remove', ...args]),
  };
  const target = createCaptureTarget({ win, doc: { documentElement: null } });
  const fn = () => {};
  target.addEventListener('pointerdown', fn);
  target.removeEventListener('pointerdown', fn);
  assert.equal(target.trackpadMode, false);
  assert.deepEqual(calls, [
    ['add', 'pointerdown', fn, { capture: true }],
    ['remove', 'pointerdown', fn, { capture: true }],
  ]);
});

/* ------------------------------------------------------------------ *
 * (e) larger sensitivity
 * ------------------------------------------------------------------ */

test('(e) larger movements: 20 px to arm, 60 px per stroke, and the recorder agrees', () => {
  assert.deepEqual(thresholdsFor({ sensitivity: SENSITIVITY_LARGER }), { moveThresholdPx: 20, tokenThresholdPx: 60 });
  assert.deepEqual(thresholdsFor({ sensitivity: SENSITIVITY_STANDARD }), {
    moveThresholdPx: DEFAULT_MOVE_THRESHOLD_PX,
    tokenThresholdPx: DEFAULT_TOKEN_THRESHOLD_PX,
  });

  const harness = createHarness({ trackpadMode: true, sensitivity: SENSITIVITY_LARGER });
  assert.equal(harness.host.engine.moveThresholdPx, 20);
  assert.equal(harness.host.engine.tokenThresholdPx, 60);
  assert.equal(harness.host.guide.getThresholds().cancelRadiusPx, 20, 'FR-24 follows the gate');

  const p = harness.nodes.paragraph;
  // The gate: 15 px is a right-click, 25 px is a gesture.
  assert.equal(rightStroke(harness, p, [{ dx: 0, dy: 15 }]).menu.defaultPrevented, false);
  assert.equal(harness.strokes.at(-1).status, 'unarmed');
  assert.equal(rightStroke(harness, p, [{ dx: 0, dy: 25 }]).menu.defaultPrevented, true);
  assert.notEqual(harness.strokes.at(-1).status, 'unarmed');
  // The same gate for Alt + left's click.
  assert.equal(altStroke(harness, p, [{ dx: 0, dy: 15 }]).click.defaultPrevented, false);
  assert.equal(altStroke(harness, p, [{ dx: 0, dy: 25 }]).click.defaultPrevented, true);

  const recorder = createSequenceRecorder({ thresholdPx: thresholdsFor({ sensitivity: SENSITIVITY_LARGER }).tokenThresholdPx });
  const standardRecorder = createSequenceRecorder({ thresholdPx: thresholdsFor(DEFAULT_SETTINGS).tokenThresholdPx });
  for (const [path, expected] of [
    [[{ dx: 0, dy: 25 }, { dx: 0, dy: 50 }], []],
    [[{ dx: 0, dy: 30 }, { dx: 0, dy: 65 }], ['D']],
    [[{ dx: 0, dy: 65 }, { dx: 35, dy: 65 }, { dx: 70, dy: 65 }], ['D', 'R']],
  ]) {
    rightStroke(harness, p, path);
    assert.deepEqual(harness.strokes.at(-1).tokens, expected, `engine: ${JSON.stringify(path)}`);
    recorder.clear();
    recorder.push({ x: 0, y: 0 });
    for (const step of path) recorder.push({ x: step.dx, y: step.dy });
    assert.deepEqual(recorder.getTokens(), expected, 'the options-page recorder hears the same tokens');
  }
  // At standard, 50 px is already a token: the two settings really differ.
  standardRecorder.push({ x: 0, y: 0 });
  standardRecorder.push({ x: 0, y: 50 });
  assert.deepEqual(standardRecorder.getTokens(), ['D']);
  assert.equal(recorder.thresholdPx, 60);
  harness.host.stop();
});

test('(e) the guide geometry moves out with the token threshold; standard has no override', () => {
  assert.equal(guideGeometryFor(DEFAULT_TOKEN_THRESHOLD_PX), null);
  assert.equal(guideGeometryFor(20), null);
  const larger = guideGeometryFor(60);
  assert.deepEqual(larger, {
    deadZonePx: GUIDE_GEOMETRY.deadZonePx + 26,
    armPx: GUIDE_GEOMETRY.armPx + 26,
    releaseOffsetPx: GUIDE_GEOMETRY.releaseOffsetPx + 26,
    minArmPx: GUIDE_GEOMETRY.minArmPx + 26,
  });
  assert.ok(larger.deadZonePx > 60, 'the first 60 px token still fires before the cursor reaches ink');
  assert.equal(larger.armPx - larger.deadZonePx, GUIDE_GEOMETRY.armPx - GUIDE_GEOMETRY.deadZonePx);

  const standard = createHarness();
  assert.equal(standard.host.engine.moveThresholdPx, 10);
  assert.equal(standard.host.engine.tokenThresholdPx, 34);
  assert.equal(standard.host.guide.getThresholds().cancelRadiusPx, 10);
  standard.host.stop();
  assert.throws(() => createGestureHost({ doc: createPage().doc, runCommand: () => null, moveThresholdPx: 0 }), TypeError);
  assert.throws(() => createGestureHost({ doc: createPage().doc, runCommand: () => null, tokenThresholdPx: Number.NaN }), TypeError);
});

/* ------------------------------------------------------------------ *
 * (f) host matching
 * ------------------------------------------------------------------ */

test('(f) a listed site matches itself and its subdomains, never a look-alike', () => {
  assert.equal(hostMatches('example.com', 'example.com'), true);
  assert.equal(hostMatches('www.example.com', 'example.com'), true);
  assert.equal(hostMatches('a.b.example.com', 'example.com'), true);
  assert.equal(hostMatches('WWW.Example.COM.', 'example.com'), true, 'case and the root dot do not matter');
  assert.equal(hostMatches('notexample.com', 'example.com'), false);
  assert.equal(hostMatches('example.com.evil.net', 'example.com'), false);
  assert.equal(hostMatches('example.com', 'www.example.com'), false, 'a subdomain does not cover its parent');
  assert.equal(hostMatches('example.org', 'example.com'), false);
  assert.equal(hostMatches('10.0.0.1', '0.0.1'), false);
  assert.equal(hostMatches('192.168.1.10', '192.168.1.10'), true);
  assert.equal(hostMatches('', 'example.com'), false);
  assert.equal(isHostDisabled('maps.google.com', ['example.com', 'google.com']), true);
  assert.equal(isHostDisabled('maps.google.com', []), false);
});

test('(f) a sub-frame is off when the top-level page (ancestorOrigins) is on a listed site', () => {
  const settings = sanitiseSettings({ ...DEFAULT_SETTINGS, disabledSites: ['example.com'] });
  const top = createPage({ host: 'www.example.com' }).win;
  assert.deepEqual(frameHostnames(top), ['www.example.com']);
  assert.equal(isFrameDisabled(settings, top), true);

  const frame = createPage({
    host: 'player.video.net',
    subFrame: true,
    ancestors: ['https://cdn.widgets.org', 'https://www.example.com'],
  }).win;
  assert.deepEqual(frameHostnames(frame), ['player.video.net', 'cdn.widgets.org', 'www.example.com']);
  assert.equal(isFrameDisabled(settings, frame), true, 'the top-level page decides');

  const elsewhere = createPage({ host: 'player.video.net', subFrame: true, ancestors: ['https://news.site'] }).win;
  assert.equal(isFrameDisabled(settings, elsewhere), false);
  assert.equal(isFrameDisabled(DEFAULT_SETTINGS, frame), false);

  // An about:blank frame is the origin it inherited; an opaque ancestor is skipped.
  const blank = { location: { protocol: 'about:', hostname: '', ancestorOrigins: ['null'] }, origin: 'https://example.com' };
  assert.deepEqual(frameHostnames(blank), ['example.com']);
  assert.equal(isFrameDisabled(settings, blank), true);
  // No ancestorOrigins (another browser): the frame's own host only.
  assert.deepEqual(frameHostnames({ location: { hostname: 'a.test' } }), ['a.test']);
});

test('(f) site input: hostnames only, trimmed, lower-case, deduplicated, at most 200', () => {
  assert.deepEqual(normaliseHostname('  Example.COM '), { ok: true, host: 'example.com', error: null });
  assert.equal(normaliseHostname('localhost').ok, true);
  assert.equal(normaliseHostname('192.168.0.1').ok, true);
  assert.equal(normaliseHostname('xn--bcher-kva.example').ok, true);
  for (const bad of ['', '   ', 'exa mple.com', '-bad.com', 'bad-.com', 'a..b', '1.2.3', 'ex_ample.com', 42, null]) {
    assert.equal(normaliseHostname(bad).ok, false, `${String(bad)} refused`);
  }
  const url = normaliseHostname('https://www.example.com:8080/path?q=1');
  assert.equal(url.ok, false, 'an address is refused, not silently cut down');
  assert.equal(url.suggestion, 'www.example.com');
  assert.match(url.error, /www\.example\.com/);
  assert.equal(normaliseHostname('*.example.com').suggestion, 'example.com');
  assert.equal(normaliseHostname('bücher.example').ok, false);

  assert.deepEqual(sanitiseDisabledSites([' A.com', 'a.com', 'b.com', 'not a host', 7, 'B.COM']), ['a.com', 'b.com']);
  const many = Array.from({ length: 250 }, (_, index) => `site${index}.test`);
  assert.equal(sanitiseDisabledSites(many).length, MAX_DISABLED_SITES);

  let sites = [];
  const first = addDisabledSite(sites, ' Maps.Example.com ');
  assert.equal(first.ok, true);
  sites = first.sites;
  assert.deepEqual(sites, ['maps.example.com']);
  assert.equal(addDisabledSite(sites, 'maps.example.com').ok, false, 'duplicates refused');
  assert.equal(addDisabledSite(sites, 'http://x.com/').ok, false);
  assert.equal(addDisabledSite(many.slice(0, 200), 'one-more.test').ok, false, 'the cap holds');
  assert.deepEqual(removeDisabledSite(sites, 'maps.example.com'), []);
});

/* ------------------------------------------------------------------ *
 * (h) a corrupt value gives the defaults
 * ------------------------------------------------------------------ */

test('(h) a corrupt settings value gives the defaults, field by field', () => {
  for (const corrupt of [undefined, null, 'garbage', 42, [], { version: 2, trackpadMode: true }, {}]) {
    assert.equal(sanitiseSettings(corrupt), DEFAULT_SETTINGS, JSON.stringify(corrupt));
  }
  assert.deepEqual(
    sanitiseSettings({ version: 1, trackpadMode: 'yes', sensitivity: 'huge', disabledSites: 'example.com' }),
    DEFAULT_SETTINGS,
  );
  const hostile = { version: 1, trackpadMode: true, sensitivity: SENSITIVITY_LARGER };
  Object.defineProperty(hostile, 'disabledSites', {
    enumerable: true,
    get() {
      throw new Error('a getter that throws');
    },
  });
  assert.deepEqual(sanitiseSettings(hostile), {
    version: 1,
    trackpadMode: true,
    sensitivity: SENSITIVITY_LARGER,
    disabledSites: [],
  });
  assert.equal(Object.isFrozen(sanitiseSettings({ version: 1 })), true);
  assert.deepEqual(DEFAULT_SETTINGS, { version: 1, trackpadMode: false, sensitivity: 'standard', disabledSites: [] });
  assert.deepEqual(hostOptionsFor(DEFAULT_SETTINGS), { trackpadMode: false, moveThresholdPx: 10, tokenThresholdPx: 34 });
  assert.equal(hostOptionsDiffer(DEFAULT_SETTINGS, sanitiseSettings({ version: 1, disabledSites: ['a.com'] })), false);
  assert.equal(hostOptionsDiffer(DEFAULT_SETTINGS, sanitiseSettings({ version: 1, trackpadMode: true })), true);
});

test('(h) the store: one key, four fields; a storage failure resolves with the defaults', async () => {
  const written = [];
  const area = {
    data: {},
    async get(key) {
      return key in this.data ? { [key]: this.data[key] } : {};
    },
    async set(items) {
      written.push(items);
      Object.assign(this.data, items);
    },
  };
  const store = createSettingsStore({ storage: area });
  assert.equal((await store.read()).settings, DEFAULT_SETTINGS, 'nothing stored: defaults');
  const saved = await store.write({ trackpadMode: true, sensitivity: SENSITIVITY_LARGER, disabledSites: ['A.com'], extra: 'x' });
  assert.equal(saved.ok, true);
  assert.deepEqual(Object.keys(written[0]), [SETTINGS_KEY]);
  assert.deepEqual(written[0][SETTINGS_KEY], {
    version: SETTINGS_VERSION,
    trackpadMode: true,
    sensitivity: SENSITIVITY_LARGER,
    disabledSites: ['a.com'],
  });
  assert.deepEqual((await store.read()).settings, saved.settings);

  const broken = createSettingsStore({
    storage: {
      get: async () => {
        throw new Error('storage is broken');
      },
      set: async () => {
        throw new Error('quota');
      },
    },
  });
  const read = await broken.read();
  assert.equal(read.ok, false);
  assert.equal(read.settings, DEFAULT_SETTINGS);
  assert.equal((await broken.write(DEFAULT_SETTINGS)).ok, false);
  assert.throws(() => createSettingsStore({ storage: {} }), TypeError);

  assert.equal(settingsFromChange({ other: { newValue: 1 } }, 'local'), null);
  assert.equal(settingsFromChange({ [SETTINGS_KEY]: { newValue: {} } }, 'sync'), null);
  assert.equal(settingsFromChange({ [SETTINGS_KEY]: { newValue: 'garbage' } }, 'local'), DEFAULT_SETTINGS);
  assert.equal(settingsFromChange({ [SETTINGS_KEY]: {} }, 'local'), DEFAULT_SETTINGS, 'a removed key is the defaults');
});

/* ------------------------------------------------------------------ *
 * (g) and (h) through the real content.js
 * ------------------------------------------------------------------ */

/**
 * @param {object} [options] `{ stored, getFails, settingsImportFails }`
 * @returns {object} a chrome stub with `storage.local` and `storage.onChanged`
 */
function createChrome({ stored = {}, getFails = false, settingsImportFails = false } = {}) {
  const listeners = new Set();
  const calls = { getURL: [] };
  const data = { ...stored };
  const local = {
    async get(key) {
      if (getFails) throw new Error('storage is broken');
      return key in data ? { [key]: data[key] } : {};
    },
    async set(items) {
      const changes = {};
      for (const [key, value] of Object.entries(items)) {
        changes[key] = { oldValue: data[key], newValue: value };
        data[key] = value;
      }
      for (const fn of [...listeners]) fn(changes, 'local');
    },
  };
  return {
    calls,
    listeners,
    runtime: {
      id: 'prism-test-id',
      getURL(path) {
        calls.getURL.push(path);
        if (settingsImportFails && path === 'extension/settings.js') {
          return pathToFileURL(resolve(SRC, 'extension/not-web-accessible.js')).href;
        }
        return pathToFileURL(resolve(SRC, path)).href;
      },
      async sendMessage() {
        return { ok: true };
      },
    },
    storage: {
      local,
      onChanged: {
        addListener: (fn) => listeners.add(fn),
        removeListener: (fn) => listeners.delete(fn),
      },
    },
  };
}

/** @returns {object} a console that keeps everything and prints nothing */
function createConsole() {
  const lines = [];
  const keep = (level) => (...args) => lines.push({ level, text: args.map(String).join(' ') });
  return { lines, info: keep('info'), debug: keep('debug'), error: keep('error'), warn: keep('warn'), log: keep('log') };
}

/**
 * @param {object} page `{ doc, win }`
 * @param {object} chrome the chrome stub
 * @returns {object} the console the script logged to
 */
function runContentScript(page, chrome) {
  const consoleStub = createConsole();
  // eslint-disable-next-line no-new-func
  const script = new Function('window', 'document', 'chrome', 'console', CONTENT_SOURCE);
  script(page.win, page.doc, chrome, consoleStub);
  return consoleStub;
}

/** @returns {Promise<void>} let pending jobs settle */
const settle = () => new Promise((done) => setImmediate(done));

/**
 * @param {() => boolean} predicate what to wait for
 * @param {string} label what it means
 * @returns {Promise<void>}
 */
async function until(predicate, label) {
  for (let round = 0; round < 500; round += 1) {
    if (predicate()) return;
    await settle();
  }
  assert.fail(`timed out waiting for: ${label}`);
}

/** @param {object} win a window @returns {boolean} whether a host is live in it */
const isLive = (win) => win.__prism?.host?.isRunning?.() === true;

/**
 * @param {object} logs the console stub
 * @returns {number} "turned off" lines so far
 */
const offLines = (logs) => logs.lines.filter((line) => /turned off on this site/.test(line.text)).length;

/**
 * @param {object} [fields] settings fields
 * @returns {object} a stored settings value
 */
const storedSettings = (fields = {}) => ({ [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, disabledSites: [], ...fields } });

test('(g) on a listed site content.js starts nothing, and turns on and off live as the list changes', async () => {
  const page = createPage({ host: 'www.example.com' });
  const chrome = createChrome({ stored: storedSettings({ disabledSites: ['example.com'] }) });
  const logs = runContentScript(page, chrome);
  await until(() => offLines(logs) === 1, 'the off line');
  for (let round = 0; round < 20; round += 1) await settle();
  assert.equal(page.win.__prism.host, undefined, 'no host');
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'contextmenu', 'click', 'keyup']) {
    assert.equal(page.win.listenerCount(type), 0, `no ${type} listener`);
  }
  assert.equal(page.doc.documentElement.children.length, 2, 'nothing added to <html>');
  assert.equal(chrome.listeners.size, 1, 'only the settings watch');
  assert.equal(logs.lines.filter((line) => line.level === 'error').length, 0);

  // Unlisted: it starts, right-drag only, standard thresholds.
  await chrome.storage.local.set(storedSettings({ disabledSites: ['other.org'] }));
  await until(() => isLive(page.win), 'the host to start');
  assert.equal(page.win.listenerCount('pointerdown', true), 3, 'guard, host, controller');
  assert.equal(page.win.listenerCount('contextmenu', true), 1);
  assert.equal(page.win.listenerCount('click'), 0, 'trackpad mode is off');
  assert.equal(page.win.__prism.host.engine.moveThresholdPx, 10);

  // Trackpad mode and larger movements: rebuilt live with both.
  await chrome.storage.local.set(storedSettings({ trackpadMode: true, sensitivity: SENSITIVITY_LARGER }));
  await until(() => isLive(page.win) && page.win.__prism.host.engine.moveThresholdPx === 20, 'the rebuild');
  const { host } = page.win.__prism;
  assert.equal(host.engine.tokenThresholdPx, 60);
  assert.equal(page.win.listenerCount('pointerdown', true), 3, 'the old host left nothing behind');
  assert.equal(page.win.listenerCount('click', true), 1, 'trackpad mode installed its click guard');
  const press = { pointerId: 1, pointerType: 'mouse', altKey: true, clientX: 500, clientY: 400 };
  dispatchEvent(page.doc.body, { ...press, type: 'pointerdown', button: 0, buttons: 1 });
  assert.equal(host.getResolution()?.context, 'page', 'an Alt + left press reached the new host');
  dispatchEvent(page.doc.body, { ...press, type: 'pointerup', button: 0, buttons: 0 });

  // Listed again: off, with nothing left on the page.
  await chrome.storage.local.set(storedSettings({ trackpadMode: true, disabledSites: ['www.example.com'] }));
  await until(() => !isLive(page.win) && page.win.__prism.host === undefined, 'the host to stop');
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'contextmenu', 'click', 'selectstart', 'keyup']) {
    assert.equal(page.win.listenerCount(type), 0, `${type} removed`);
  }
  assert.equal(host.isRunning(), false);
  const menu = dispatchEvent(page.doc.body, { type: 'contextmenu', button: 2 });
  assert.equal(menu.defaultPrevented, false, 'the site menu is back in full');
  assert.equal(offLines(logs), 2);

  // A change that keeps it listed does nothing; retire stops the watch.
  await chrome.storage.local.set(storedSettings({ disabledSites: ['example.com'] }));
  for (let round = 0; round < 20; round += 1) await settle();
  assert.equal(isLive(page.win), false);
  page.win.__prism.retire();
  assert.equal(chrome.listeners.size, 0, 'retire removes the settings listener');
});

test('(g) a sub-frame whose top-level page is listed does not start', async () => {
  const page = createPage({
    host: 'embed.video.net',
    subFrame: true,
    width: 640,
    height: 360,
    ancestors: ['https://shop.example.com'],
  });
  const chrome = createChrome({ stored: storedSettings({ disabledSites: ['example.com'] }) });
  const logs = runContentScript(page, chrome);
  await until(() => offLines(logs) === 1, 'the off line');
  assert.equal(page.win.listenerCount('pointerdown'), 0);
  assert.equal(page.win.__prism.host, undefined);
  page.win.__prism.retire();
});

test('(h) content.js with a corrupt value, an unreadable key, or no settings module: defaults, and it runs', async () => {
  const cases = [
    ['corrupt value', createChrome({ stored: { [SETTINGS_KEY]: 'garbage' } })],
    ['wrong version', createChrome({ stored: { [SETTINGS_KEY]: { version: 9, disabledSites: ['example.com'] } } })],
    ['unreadable key', createChrome({ getFails: true })],
    ['settings module missing', createChrome({ settingsImportFails: true, stored: storedSettings({ disabledSites: ['example.com'] }) })],
  ];
  for (const [label, chrome] of cases) {
    const page = createPage({ host: 'www.example.com' });
    const logs = runContentScript(page, chrome);
    await until(() => isLive(page.win), `${label}: the host to start`);
    const { host } = page.win.__prism;
    assert.equal(host.engine.moveThresholdPx, 10, `${label}: standard gate`);
    assert.equal(host.engine.tokenThresholdPx, 34, `${label}: standard token`);
    assert.equal(page.win.listenerCount('click'), 0, `${label}: trackpad mode off`);
    assert.equal(logs.lines.filter((line) => line.level === 'error').length, 0, `${label}: no console error`);
    // A right-drag still runs: the page lost nothing.
    const at = { pointerId: 1, pointerType: 'mouse', clientX: 500, clientY: 400 };
    dispatchEvent(page.doc.body, { ...at, type: 'pointerdown', button: 2, buttons: 2 });
    dispatchEvent(page.doc.body, { ...at, type: 'pointerup', button: 2, buttons: 0 });
    assert.equal(dispatchEvent(page.doc.body, { type: 'contextmenu', button: 2 }).defaultPrevented, false);
    page.win.__prism.retire();
  }
});
