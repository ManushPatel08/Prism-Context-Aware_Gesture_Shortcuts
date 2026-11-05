/**
 * W-T33 — the extension on far more live sites. Each numbered block is one of
 * the task's failure classes, driven against a DOM shim that, unlike the one
 * in `extension-host.test.js`, *propagates* events (capture, target, bubble;
 * `stopPropagation`; shadow-root retargeting and `composedPath()`), so the
 * listener phase is what is under test, not assumed.
 *
 *   1. listen first           a page that stops propagation at the target
 *                             still lets a stroke run; FR-02 is unchanged
 *   2. document_start         no <body> and no <head> yet: the script starts
 *   3. isolated guide         the layer lives in a closed shadow root on
 *                             <html>; a removed host comes back; nothing in <head>
 *   4. shadow DOM targets     a link inside an open shadow root is a link,
 *                             with its own href
 *   5. images under overlays  an <img> under a transparent overlay is image;
 *                             text over an image stays page
 *   6. text-field selections  a textarea selection is selection with its own
 *                             text; a password field never is, and is never read
 *   7. sub-frames             100 x 50 does not start; resized to 400 x 300 it does
 *   8. orphans                a dead previous copy is replaced, silently; a
 *                             live one is not
 *   9. leaving the frame      W-T39: a gesture-starting press captures the
 *                             pointer on <html> at once, so a stroke whose
 *                             moves and release go over an ad iframe still
 *                             runs; FR-02 and a refused capture are unchanged
 *
 * W-T39 also moved the guide's stylesheet from a <link> to a <style> holding
 * the text content.js reads once (block 3).
 *
 * Blocks 2, 3, 7 and 8 run the real `src/extension/content.js` — the classic
 * script itself, with its real dynamic imports of the real modules — against
 * the shim window, document and a stubbed `chrome`.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  ACTION_BACKGROUND_TAB,
  ACTION_FOREGROUND_TAB,
  RELOAD_NOTICE,
  createCommandBridge,
  createExtensionEffects,
  createRuntimeDispatch,
} from '../src/extension/commands-bridge.js';
import {
  ATTR_GUIDE_HOST,
  GUIDE_HOST_STYLE,
  createCaptureTarget,
  createGestureHost,
  createGuideMount,
} from '../src/extension/gesture-host.js';
import {
  SITE_RULE_FIELD,
  SITE_RULE_OVERLAY,
  SITE_RULE_PASSWORD,
  SITE_RULE_PATH,
  composedPathOf,
  fieldSelectionOf,
  hasOwnText,
  imageUnderPoint,
  scanComposedPath,
} from '../src/extension/site-context.js';
import { SECONDARY_BUTTON } from '../src/engine/trigger-controller.js';
import { createCommandRunner, createRecordingEffects } from '../src/testbed/commands.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(PROJECT_ROOT, 'src');
const CONTENT_SOURCE = readFileSync(resolve(SRC, 'extension/content.js'), 'utf8');
const GUIDE_CSS = readFileSync(resolve(SRC, 'testbed/guide.css'), 'utf8');

/* ------------------------------------------------------------------ *
 * A DOM shim that propagates
 * ------------------------------------------------------------------ */

/**
 * @param {unknown} options an addEventListener options argument
 * @returns {boolean} whether it asks for the capture phase
 */
function isCapture(options) {
  return options === true || (options !== null && typeof options === 'object' && options.capture === true);
}

/**
 * Give an object DOM-style listeners: capture flag, de-duplication, and a
 * listener removed mid-dispatch is not called.
 *
 * @param {object} self the object
 * @returns {object} it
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
    doc.shadowRoots.push(root);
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
 * A fresh page: a document whose <html> holds <head> and <body>, and a window.
 *
 * @param {object} [options] `{ width, height, subFrame, noBody }`
 * @returns {{doc: object, win: object}} the page
 */
function createPage({ width = 1440, height = 900, subFrame = false, noBody = false } = {}) {
  const doc = makeEventTarget({ nodeType: 9, parentNode: null, baseURI: 'https://example.com/page', shadowRoots: [] });
  makeParent(doc, doc);
  doc.createElement = (tag) => createElement(doc, tag);
  doc.documentElement = attach(doc, createElement(doc, 'html'));
  const captures = [];
  doc.documentElement.setPointerCapture = (id) => captures.push(['set', id]);
  doc.documentElement.releasePointerCapture = (id) => captures.push(['release', id]);
  doc.documentElement.captures = captures;
  doc.head = noBody ? null : doc.documentElement.appendChild(createElement(doc, 'head'));
  doc.body = noBody ? null : doc.documentElement.appendChild(createElement(doc, 'body'));
  doc.pointStack = [];
  doc.elementsFromPoint = () => [...doc.pointStack];
  doc.querySelectorAll = (selector) => {
    const match = /^link\[([\w-]+)\]$/.exec(selector);
    const found = [];
    const walk = (node) => {
      for (const child of node.children ?? []) {
        if (match && child.tagName === 'LINK' && child.hasAttribute(match[1])) found.push(child);
        walk(child);
      }
    };
    walk(doc);
    return found;
  };

  let selection = null;
  const win = makeEventTarget({
    document: doc,
    innerWidth: width,
    innerHeight: height,
    location: { protocol: 'https:', href: 'https://example.com/page', origin: 'https://example.com' },
    origin: 'https://example.com',
    history: { length: 1, go() {} },
    getSelection: () => selection,
    setSelection: (next) => {
      selection = next;
    },
    // The announcer's hide timer: never fires, so no test leaves a timer behind.
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  win.top = subFrame ? { frame: 'the parent' } : win;
  doc.defaultView = win;
  return { doc, win };
}

/**
 * @param {object} node a node
 * @returns {object} the root of its tree (a document or a shadow root)
 */
function rootOf(node) {
  let current = node;
  while (current.parentNode) current = current.parentNode;
  return current;
}

/**
 * Retarget A against B (DOM §2.5): the node a listener on B sees as target.
 *
 * @param {object} target the real target
 * @param {object} listenerNode where the listener is
 * @returns {object} the target that listener sees
 */
function retarget(target, listenerNode) {
  const against = listenerNode.nodeType === undefined ? listenerNode.document : listenerNode;
  let current = target;
  for (;;) {
    const root = rootOf(current);
    if (root.nodeType !== 11) return current;
    let node = against;
    let inside = false;
    while (node) {
      if (node === root) {
        inside = true;
        break;
      }
      node = composedParent(node);
    }
    if (inside) return current;
    current = root.host;
  }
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
  let immediate = false;
  const event = {
    ...init,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
    stopPropagation() {
      stopped = true;
    },
    stopImmediatePropagation() {
      stopped = true;
      immediate = true;
    },
    composedPath: () => path.slice(),
  };
  const invoke = (node, capture) => {
    for (const entry of [...(node.listeners?.get(event.type) ?? [])]) {
      if (entry.removed || entry.capture !== capture) continue;
      event.target = retarget(target, node);
      event.currentTarget = node;
      entry.fn(event);
      if (immediate) return;
    }
  };
  for (let index = path.length - 1; index >= 0 && !stopped; index -= 1) invoke(path[index], true);
  for (let index = 0; index < path.length && !stopped; index += 1) invoke(path[index], false);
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
    advance(ms) {
      const target = current + ms;
      for (;;) {
        let due = null;
        for (const [id, timer] of timers) {
          if (timer.at <= target && (due === null || timer.at < timers.get(due).at)) due = id;
        }
        if (due === null) break;
        const timer = timers.get(due);
        timers.delete(due);
        current = timer.at;
        timer.fn();
      }
      current = target;
    },
  };
}

/** @returns {Promise<void>} let pending jobs settle */
function settle() {
  return new Promise((done) => setImmediate(done));
}

/* ------------------------------------------------------------------ *
 * The host, wired as content.js wires it, over the propagating shim
 * ------------------------------------------------------------------ */

/**
 * @param {object} [options] `{ clipboard, legacyTarget, pressCapture }`.
 *   `pressCapture: false` is the W-T38 adapter (W-T39's control case): the
 *   adapter is given a document it cannot listen on, so only the engine's own
 *   capture at the gate remains.
 * @returns {object} the harness
 */
function createSiteHarness({ clipboard = null, legacyTarget = false, pressCapture = true } = {}) {
  const { doc, win } = createPage();
  const clock = createClock();
  const messages = [];
  const runtime = {
    async sendMessage(message) {
      messages.push(message);
      return { ok: true, action: message.action };
    },
  };
  const shown = [];
  const announcer = { announce: (detail) => shown.push(detail) };
  const dispatch = createRuntimeDispatch({ runtime });
  const base = createRecordingEffects();
  const effects = createExtensionEffects({ base, dispatch, announcer, doc, win, clipboard });
  let host = null;
  const getSelectionText = () => host.getSelectionText();
  const runner = createCommandRunner({ effects, getSelectionText });
  const bridge = createCommandBridge({ runner, dispatch, announcer, getSelectionText, clipboard: null });
  const mount = createGuideMount({ doc, styleText: GUIDE_CSS });
  const strokes = [];
  const errors = [];
  host = createGestureHost({
    doc,
    win,
    // The control case: the pre-W-T33 default, <html> in the bubble phase.
    ...(legacyTarget
      ? {}
      : {
          target: createCaptureTarget({ win, doc: pressCapture ? doc : { documentElement: doc.documentElement } }),
          contextMenuTarget: win,
          mount,
        }),
    runCommand: (context, tokens, target) => bridge.execute(context, tokens, target),
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onStroke: (detail) => strokes.push(detail),
    onError: (scope, error) => errors.push({ scope, error }),
  });
  assert.equal(host.start(), true);
  return { doc, win, clock, messages, shown, base, host, mount, strokes, errors };
}

/**
 * One right-button stroke, every event dispatched at `target` through the
 * propagating shim.
 *
 * @param {object} harness the harness
 * @param {object} target the element pressed
 * @param {object} [detail] `{ path, dwellMs, at }`
 * @returns {object} `{ result, contextmenu, resolution }`
 */
function strokeAt(harness, target, { path = [], dwellMs = 0, at = { x: 400, y: 300 } } = {}) {
  const common = { pointerId: 5, pointerType: 'mouse' };
  dispatchEvent(target, {
    ...common,
    type: 'pointerdown',
    button: SECONDARY_BUTTON,
    buttons: 2,
    clientX: at.x,
    clientY: at.y,
  });
  const resolution = harness.host.getResolution();
  if (dwellMs > 0) harness.clock.advance(dwellMs);
  for (const step of path) {
    dispatchEvent(target, {
      ...common,
      type: 'pointermove',
      buttons: 2,
      clientX: at.x + step.dx,
      clientY: at.y + step.dy,
    });
  }
  const last = path.at(-1) ?? { dx: 0, dy: 0 };
  dispatchEvent(target, {
    ...common,
    type: 'pointerup',
    button: SECONDARY_BUTTON,
    buttons: 0,
    clientX: at.x + last.dx,
    clientY: at.y + last.dy,
  });
  const contextmenu = dispatchEvent(target, { type: 'contextmenu', button: SECONDARY_BUTTON });
  return { result: harness.host.getLastCommand(), contextmenu, resolution };
}

const DOWN = [{ dx: 0, dy: 20 }, { dx: 0, dy: 40 }];
const UP = [{ dx: 0, dy: -20 }, { dx: 0, dy: -40 }];
const LEFT = [{ dx: -20, dy: 0 }, { dx: -40, dy: 0 }];

/**
 * @param {object} doc the document
 * @param {string} href the address
 * @param {string} text the link text
 * @returns {object} the anchor
 */
function anchor(doc, href, text = '') {
  const element = doc.createElement('a');
  element.setAttribute('href', href);
  element.href = href;
  if (text !== '') appendText(element, text);
  return element;
}

/**
 * @param {object} doc the document
 * @param {string} src the image address
 * @param {object} rect its client rect
 * @returns {object} the image
 */
function image(doc, src, rect = { left: 0, top: 0, width: 300, height: 200 }) {
  const element = doc.createElement('img');
  element.setAttribute('src', src);
  element.src = src;
  element.currentSrc = src;
  element.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height });
  return element;
}

/* ------------------------------------------------------------------ *
 * 1. Listen first: window, capture phase
 * ------------------------------------------------------------------ */

/**
 * @param {object} harness the harness
 * @returns {object} a paragraph whose page stops every pointer event at it
 */
function addSelfishEditor(harness) {
  const { doc } = harness;
  const editor = doc.body.appendChild(doc.createElement('div'));
  const link = editor.appendChild(anchor(doc, 'https://example.com/editor-link', 'A link in an editor'));
  const stop = (event) => event.stopPropagation();
  for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
    link.addEventListener(type, stop);
    // And one that stops it in the capture phase, on the document.
    doc.addEventListener(type, stop, true);
  }
  return link;
}

test('1. a page that stops propagation at the target still lets a stroke run (window, capture)', async () => {
  const harness = createSiteHarness();
  const link = addSelfishEditor(harness);
  const { result, resolution } = strokeAt(harness, link, { path: DOWN });
  assert.equal(resolution.context, 'link');
  assert.equal(harness.strokes.length, 1, 'the release reached the engine');
  assert.equal(harness.strokes[0].status, 'exact');
  assert.equal(result.commandId, 'open-in-background-tab');
  await settle();
  assert.equal(harness.messages[0].action, ACTION_BACKGROUND_TAB);
  assert.equal(harness.messages[0].url, 'https://example.com/editor-link');
  assert.deepEqual(harness.doc.documentElement.captures[0], ['set', 5], 'the pointer is still captured on <html>');
  assert.equal(harness.errors.length, 0);
  harness.host.stop();
});

test('1. control: the old bubble-phase target on <html> never hears that page', () => {
  const harness = createSiteHarness({ legacyTarget: true });
  const link = addSelfishEditor(harness);
  strokeAt(harness, link, { path: DOWN });
  assert.equal(harness.strokes.length, 0, 'which is the failure W-T33 fixes');
  harness.host.stop();
});

test('1. every gesture listener is on the window in the capture phase, and stop removes them all', () => {
  const harness = createSiteHarness();
  const { win, doc } = harness;
  assert.equal(win.listenerCount('pointerdown', true), 2, 'the host press handler, then the controller');
  assert.equal(win.listenerCount('pointermove', true), 2);
  assert.equal(win.listenerCount('pointerup', true), 1);
  assert.equal(win.listenerCount('pointercancel', true), 1);
  assert.equal(win.listenerCount('pointerdown', false), 0);
  assert.equal(doc.documentElement.listenerCount('pointerdown'), 0);
  // W-T39: the press capture, on the document's capture phase, and nothing else there.
  assert.equal(doc.listenerCount('pointerdown', true), 1);
  assert.equal(doc.listenerCount('pointerup', true), 1);
  assert.equal(doc.listenerCount('pointercancel', true), 1);
  assert.equal(doc.listenerCount('pointermove'), 0);
  assert.equal(doc.listenerCount('pointerdown', false), 0);
  // FR-02: exactly one contextmenu listener anywhere — the controller's gate.
  assert.equal(win.listenerCount('contextmenu', true), 1);
  assert.equal(doc.listenerCount('contextmenu'), 0);
  harness.host.stop();
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'contextmenu']) {
    assert.equal(win.listenerCount(type), 0, `${type} removed`);
    assert.equal(doc.listenerCount(type), 0, `${type} removed from the document`);
  }
});

test('1. the adapter registers on the window with capture and captures the pointer on <html>', () => {
  const calls = [];
  const win = {
    addEventListener: (...args) => calls.push(['add', ...args]),
    removeEventListener: (...args) => calls.push(['remove', ...args]),
  };
  const root = {
    setPointerCapture: (id) => calls.push(['set', id]),
    releasePointerCapture: (id) => calls.push(['release', id]),
    hasPointerCapture: (id) => id === 3,
  };
  const doc = { documentElement: null };
  const target = createCaptureTarget({ win, doc });
  const fn = () => {};
  target.addEventListener('pointerdown', fn);
  target.removeEventListener('pointerdown', fn);
  // Before <html> exists (document_start), capture is a no-op, never a throw.
  assert.doesNotThrow(() => target.setPointerCapture(3));
  assert.equal(target.hasPointerCapture(3), false);
  doc.documentElement = root;
  target.setPointerCapture(3);
  target.releasePointerCapture(3);
  assert.equal(target.hasPointerCapture(3), true);
  assert.deepEqual(calls, [
    ['add', 'pointerdown', fn, { capture: true }],
    ['remove', 'pointerdown', fn, { capture: true }],
    ['set', 3],
    ['release', 3],
  ]);
  assert.throws(() => createCaptureTarget({ win: {} }), TypeError);
});

test('1. FR-02 on the window: an 8 px right-click keeps the menu, a 40 px drag suppresses it', () => {
  const harness = createSiteHarness();
  const link = addSelfishEditor(harness);
  const small = strokeAt(harness, link, { path: [{ dx: 5, dy: 6 }], dwellMs: 400 });
  assert.equal(small.contextmenu.defaultPrevented, false, 'the site menu opens');
  assert.equal(harness.strokes.at(-1).status, 'unarmed');
  const large = strokeAt(harness, link, { path: DOWN });
  assert.equal(large.contextmenu.defaultPrevented, true);
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * 3. The guide in a closed shadow root on <html>
 * ------------------------------------------------------------------ */

test('3. the guide layer lives in the closed shadow root, and nothing goes in <head> or <body>', () => {
  const harness = createSiteHarness();
  const { doc, mount, host } = harness;
  const paragraph = doc.body.appendChild(doc.createElement('p'));
  appendText(paragraph, 'Body text.');
  const bodyBefore = doc.body.children.length;

  assert.equal(mount.host.parentNode, null, 'not on the page before the first press');
  dispatchEvent(paragraph, { type: 'pointerdown', button: 2, buttons: 2, pointerId: 1, clientX: 600, clientY: 400 });
  assert.equal(mount.host.parentNode, doc.documentElement, 'the press attached the host to <html>');
  harness.clock.advance(250);
  assert.equal(host.guide.isVisible(), true);
  const layer = host.guide.getLayer();
  assert.equal(layer.parentNode, mount.root, 'the layer is in the shadow root');
  assert.equal(mount.root.nodeType, 11);
  assert.equal(mount.root.mode, 'closed');
  assert.equal(mount.host.shadowRoot, null, 'closed: the site cannot reach in');
  assert.equal(layer.style.zIndex, '2147482999');

  assert.equal(mount.host.getAttribute(ATTR_GUIDE_HOST), '');
  assert.equal(mount.host.style.cssText, GUIDE_HOST_STYLE);
  assert.equal(
    GUIDE_HOST_STYLE,
    'all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147482999; pointer-events: none',
  );
  // W-T39: the guide's stylesheet is its text, in a <style>; never a <link>.
  assert.equal(mount.root.children.some((child) => child.tagName === 'LINK'), false);
  const styles = mount.root.children.filter((child) => child.tagName === 'STYLE');
  const guideStyle = styles.find((child) => child.hasAttribute('data-prism-guide-styles'));
  assert.equal(guideStyle.textContent, GUIDE_CSS);
  const reset = styles.find((child) => !child.hasAttribute('data-prism-guide-styles'));
  assert.match(reset.textContent, /:host \{ all: initial !important;/);

  assert.equal(doc.head.children.length, 0, 'nothing appended to <head>');
  assert.equal(doc.body.children.length, bodyBefore, 'nothing appended to <body>');
  dispatchEvent(paragraph, { type: 'pointerup', button: 2, buttons: 0, pointerId: 1, clientX: 600, clientY: 400 });
  assert.equal(layer.parentNode, null, 'gone on release (SRS §5.1)');
  host.stop();
});

test('3. a host the site removed is re-attached at the next press and at the bloom', () => {
  const harness = createSiteHarness();
  const { doc, mount, host } = harness;
  const paragraph = doc.body.appendChild(doc.createElement('p'));
  appendText(paragraph, 'Body text.');
  const press = { type: 'pointerdown', button: 2, buttons: 2, pointerId: 1, clientX: 600, clientY: 400 };
  const release = { ...press, type: 'pointerup', buttons: 0 };

  dispatchEvent(paragraph, press);
  dispatchEvent(paragraph, release);
  doc.documentElement.removeChild(mount.host); // a site that "cleans up" foreign nodes
  assert.equal(mount.isAttached(), false);
  dispatchEvent(paragraph, press);
  assert.equal(mount.host.parentNode, doc.documentElement, 'back at the press');

  doc.documentElement.removeChild(mount.host); // removed again during the dwell
  harness.clock.advance(250);
  assert.equal(host.guide.isVisible(), true);
  assert.equal(mount.host.parentNode, doc.documentElement, 'back at the bloom');
  assert.equal(host.guide.getLayer().parentNode, mount.root);
  dispatchEvent(paragraph, release);

  host.stop();
  mount.destroy();
  assert.equal(mount.host.parentNode, null);
  assert.equal(mount.ensure(), false, 'a destroyed mount never comes back');
});

test('3. the viewport fit still runs on the shadow-root layer (W-T21/W-T22)', () => {
  const harness = createSiteHarness();
  const { doc, host } = harness;
  const paragraph = doc.body.appendChild(doc.createElement('p'));
  appendText(paragraph, 'Near the top.');
  // 30 px under the top edge: the renderer's U arm would leave the viewport.
  dispatchEvent(paragraph, { type: 'pointerdown', button: 2, buttons: 2, pointerId: 1, clientX: 700, clientY: 30 });
  harness.clock.advance(250);
  const layer = host.guide.getLayer();
  const plates = [];
  const walk = (node) => {
    for (const child of node.children) {
      if (String(child.className).split(/\s+/).includes('prism-guide__plate')) plates.push(child);
      else walk(child);
    }
  };
  walk(layer);
  assert.ok(plates.length > 0);
  const fitted = plates.some(
    (plate) => plate.parentNode.hasAttribute('data-prism-fit') || plate.hasAttribute('data-prism-nudge'),
  );
  assert.equal(fitted, true, 'an arm or plate was fitted to the viewport');
  host.stop();
});

/* ------------------------------------------------------------------ *
 * 4. Shadow DOM targets
 * ------------------------------------------------------------------ */

test('4. a link inside an open shadow root resolves to link and opens its own href', async () => {
  const harness = createSiteHarness();
  const { doc } = harness;
  const card = doc.body.appendChild(doc.createElement('x-card'));
  const shadow = card.attachShadow({ mode: 'open' });
  const link = shadow.appendChild(anchor(doc, 'https://example.com/deep'));
  const span = link.appendChild(doc.createElement('span'));
  appendText(span, 'Deep link');

  // What a window listener sees: the host, not the link.
  let seen = null;
  harness.win.addEventListener('pointerdown', (event) => {
    seen = event.target;
  });
  const { result, resolution } = strokeAt(harness, span, { path: DOWN });
  assert.equal(seen, card, 'event.target is retargeted to the shadow host');
  assert.equal(resolution.context, 'link');
  assert.equal(resolution.element, link);
  assert.equal(result.commandId, 'open-in-background-tab');
  await settle();
  assert.equal(harness.messages[0].url, 'https://example.com/deep');
  harness.host.stop();
});

test('4. an <a href> around a custom element is found along the composed path', async () => {
  const harness = createSiteHarness();
  const { doc } = harness;
  const wrapper = doc.body.appendChild(anchor(doc, 'https://example.com/wrapped'));
  const badge = wrapper.appendChild(doc.createElement('x-badge'));
  const inner = badge.attachShadow({ mode: 'open' }).appendChild(doc.createElement('span'));
  appendText(inner, 'Badge');

  const { result, resolution } = strokeAt(harness, inner, { path: DOWN });
  assert.equal(resolution.context, 'link', 'the light-DOM walk stops at the shadow root; the scan does not');
  assert.equal(resolution.site.rule, SITE_RULE_PATH);
  assert.equal(resolution.element, wrapper);
  assert.equal(harness.host.getPressTarget(), wrapper, 'the command acts on the anchor found');
  assert.equal(result.commandId, 'open-in-background-tab');
  await settle();
  assert.equal(harness.messages[0].url, 'https://example.com/wrapped');
  harness.host.stop();
});

test('4. the scan keeps A-7 and W-T28: image beats link; an anchor with no usable address is not a link', () => {
  const doc = createPage().doc;
  const picture = image(doc, 'https://example.com/a.png');
  const link = anchor(doc, 'https://example.com/b');
  assert.deepEqual(scanComposedPath([picture, link]), { context: 'image', element: picture });
  assert.deepEqual(scanComposedPath([link, picture]), { context: 'image', element: picture });
  for (const href of ['javascript:void(0)', '#', '', 'data:text/html,hi']) {
    assert.equal(scanComposedPath([anchor(doc, href)]), null, `href="${href}" is not a link`);
  }
  assert.equal(scanComposedPath([image(doc, '')]), null, 'an image with no source is not an image');
  // Without composedPath() the path is rebuilt, crossing shadow roots to their host.
  const host = doc.body.appendChild(doc.createElement('x-host'));
  const leaf = host.attachShadow({ mode: 'open' }).appendChild(doc.createElement('b'));
  assert.deepEqual(composedPathOf({ target: leaf }).slice(0, 3).map((node) => node.nodeType), [1, 11, 1]);
  assert.equal(composedPathOf({ target: leaf })[2], host);
});

test('4. an image inside an open shadow root is the image, and image U opens that image', async () => {
  const harness = createSiteHarness();
  const { doc } = harness;
  const photo = doc.body.appendChild(doc.createElement('x-photo'));
  const img = photo.attachShadow({ mode: 'open' }).appendChild(image(doc, 'https://example.com/shadow.png'));
  const { result, resolution } = strokeAt(harness, img, { path: UP });
  assert.equal(resolution.context, 'image');
  assert.equal(result.commandId, 'open-image-in-tab');
  await settle();
  assert.equal(harness.messages[0].action, ACTION_FOREGROUND_TAB);
  assert.equal(harness.messages[0].url, 'https://example.com/shadow.png');
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * 5. Images under transparent overlays
 * ------------------------------------------------------------------ */

/**
 * A gallery tile: an image, and over it a transparent overlay and a caption.
 *
 * @param {object} harness the harness
 * @returns {object} `{ tile, img, overlay, caption }`
 */
function addTile(harness) {
  const { doc } = harness;
  const tile = doc.body.appendChild(doc.createElement('div'));
  const img = tile.appendChild(image(doc, 'https://example.com/gallery.jpg', { left: 300, top: 200, width: 300, height: 200 }));
  const overlay = tile.appendChild(doc.createElement('div'));
  const caption = tile.appendChild(doc.createElement('p'));
  appendText(caption, 'Sunset over the bay');
  return { tile, img, overlay, caption };
}

test('5. an <img> under a transparent overlay resolves to image, and the command acts on it', async () => {
  const harness = createSiteHarness();
  const { tile, img, overlay } = addTile(harness);
  harness.doc.pointStack = [overlay, tile, img, harness.doc.body, harness.doc.documentElement];
  const { result, resolution } = strokeAt(harness, overlay, { path: UP, at: { x: 450, y: 300 } });
  assert.equal(resolution.context, 'image');
  assert.equal(resolution.site.rule, SITE_RULE_OVERLAY);
  assert.equal(resolution.element, img);
  assert.equal(harness.host.getPressTarget(), img);
  assert.equal(result.commandId, 'open-image-in-tab');
  await settle();
  assert.equal(harness.messages[0].url, 'https://example.com/gallery.jpg');
  harness.host.stop();
});

test('5. text over an image stays page', () => {
  const harness = createSiteHarness();
  const { tile, img, caption } = addTile(harness);
  harness.doc.pointStack = [caption, tile, img, harness.doc.body];
  const { result, resolution } = strokeAt(harness, caption, { path: DOWN, at: { x: 450, y: 300 } });
  assert.equal(resolution.context, 'page');
  assert.equal(result.commandId, 'scroll-to-bottom');
  harness.host.stop();
});

test('5. no promotion outside the image rect, over a form control, or for an image with no source', () => {
  const harness = createSiteHarness();
  const { doc } = harness;
  const { tile, img, overlay } = addTile(harness);

  doc.pointStack = [overlay, tile, img];
  assert.equal(strokeAt(harness, overlay, { at: { x: 50, y: 50 } }).resolution.context, 'page', 'outside its rect');

  const button = tile.appendChild(doc.createElement('button'));
  doc.pointStack = [button, tile, img];
  assert.equal(strokeAt(harness, button, { at: { x: 450, y: 300 } }).resolution.context, 'page', 'a form control');

  const blank = tile.appendChild(image(doc, '', { left: 300, top: 200, width: 300, height: 200 }));
  doc.pointStack = [overlay, tile, blank];
  assert.equal(strokeAt(harness, overlay, { at: { x: 450, y: 300 } }).resolution.context, 'page', 'no usable src');

  assert.equal(imageUnderPoint({}, { x: 1, y: 1 }), null, 'no elementsFromPoint: nothing');
  assert.equal(hasOwnText(overlay), false);
  assert.equal(hasOwnText(doc.createElement('p')), false);
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * 6. Text-field selections
 * ------------------------------------------------------------------ */

test('6. a textarea selection resolves to selection, and copy copies the selected text', async () => {
  const texts = [];
  const clipboard = { writeText: async (text) => texts.push(text) };
  const harness = createSiteHarness({ clipboard });
  const { doc } = harness;
  const area = doc.body.appendChild(doc.createElement('textarea'));
  area.value = 'The quick brown fox';
  area.selectionStart = 4;
  area.selectionEnd = 9;

  const { result, resolution } = strokeAt(harness, area, { path: LEFT });
  assert.equal(resolution.context, 'selection');
  assert.equal(resolution.site.rule, SITE_RULE_FIELD);
  assert.equal(harness.host.getSelectionText(), 'quick');
  assert.equal(result.commandId, 'copy');
  await settle();
  assert.deepEqual(texts, ['quick']);
  harness.host.stop();
});

test('6. a text input inside an open shadow root counts too; a collapsed selection does not', () => {
  const harness = createSiteHarness();
  const { doc } = harness;
  const search = doc.body.appendChild(doc.createElement('x-search'));
  const input = search.attachShadow({ mode: 'open' }).appendChild(doc.createElement('input'));
  input.type = 'search';
  input.value = 'gesture shortcuts';
  input.selectionStart = 0;
  input.selectionEnd = 7;
  assert.equal(strokeAt(harness, input).resolution.context, 'selection');
  assert.equal(harness.host.getSelectionText(), 'gesture');

  input.selectionStart = 3;
  input.selectionEnd = 3;
  assert.equal(strokeAt(harness, input).resolution.context, 'page');
  assert.equal(harness.host.getSelectionText(), '', 'back to the window selection, which is empty');
  harness.host.stop();
});

test('6. a password field never counts as a selection, and its value is never read', () => {
  const harness = createSiteHarness();
  const { doc } = harness;
  const field = doc.body.appendChild(doc.createElement('input'));
  field.type = 'password';
  field.selectionStart = 0;
  field.selectionEnd = 7;
  let reads = 0;
  Object.defineProperty(field, 'value', {
    get() {
      reads += 1;
      return 'hunter2';
    },
  });
  // Even inside a link, a password field is the page.
  const wrapped = doc.body.appendChild(anchor(doc, 'https://example.com/login')).appendChild(doc.createElement('input'));
  wrapped.setAttribute('type', 'PASSWORD');
  wrapped.selectionStart = 0;
  wrapped.selectionEnd = 4;
  Object.defineProperty(wrapped, 'value', {
    get() {
      reads += 1;
      return 'secret';
    },
  });

  for (const target of [field, wrapped]) {
    const { result, resolution } = strokeAt(harness, target, { path: LEFT });
    assert.equal(resolution.context, 'page');
    assert.equal(resolution.site.rule, SITE_RULE_PASSWORD);
    assert.equal(result.commandId, 'back');
    assert.equal(harness.host.getSelectionText(), '');
  }
  assert.equal(fieldSelectionOf(field), null);
  assert.equal(reads, 0, 'the password was never read');
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * content.js itself: the classic script, its real imports, a stub chrome
 * ------------------------------------------------------------------ */

/**
 * @param {object} [options] `{ id }`
 * @returns {object} a chrome stub that counts what the script asked of it
 */
function createChrome({ id = 'prism-test-id' } = {}) {
  const calls = { getURL: [], messages: [] };
  return {
    calls,
    runtime: {
      id,
      getURL(path) {
        calls.getURL.push(path);
        return pathToFileURL(resolve(SRC, path)).href;
      },
      async sendMessage(message) {
        calls.messages.push(message);
        return { ok: true };
      },
    },
  };
}

/**
 * W-T39: a `fetch` for the shim window that reads the extension's own files,
 * as a content script reading `chrome.runtime.getURL(...)` does.
 *
 * @param {string[]} log every URL asked for
 * @param {{fail?: string}} [options] `fail`: 'reject' | 'status'
 * @returns {Function} the fetch
 */
function createFileFetch(log, { fail = null } = {}) {
  return async (url) => {
    log.push(String(url));
    if (fail === 'reject') throw new TypeError('Failed to fetch');
    if (fail === 'status') return { ok: false, status: 404, text: async () => '' };
    const text = readFileSync(fileURLToPath(url), 'utf8');
    return { ok: true, status: 200, text: async () => text };
  };
}

/** @returns {object} a console that keeps everything and prints nothing */
function createConsole() {
  const lines = [];
  const keep = (level) => (...args) => lines.push({ level, text: args.map(String).join(' ') });
  return { lines, info: keep('info'), debug: keep('debug'), error: keep('error'), warn: keep('warn'), log: keep('log') };
}

/**
 * Run `src/extension/content.js` in the given window, as Chrome would.
 *
 * @param {object} page `{ doc, win }`
 * @param {object} chrome the chrome stub
 * @param {object} [consoleStub] where its logging goes
 * @returns {object} the console
 */
function runContentScript(page, chrome, consoleStub = createConsole()) {
  // eslint-disable-next-line no-new-func
  const script = new Function('window', 'document', 'chrome', 'console', CONTENT_SOURCE);
  script(page.win, page.doc, chrome, consoleStub);
  return consoleStub;
}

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

/** @param {object} win a window @returns {boolean} whether a copy is live in it */
const isLive = (win) => win.__prism?.host?.isRunning?.() === true;

/** @param {number} ms how long @returns {Promise<void>} a real wait */
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

test('2/3. content.js at document_start: no <body>, no <head>, and the guide still blooms in its shadow root', async () => {
  const page = createPage({ noBody: true });
  const chrome = createChrome();
  const fetched = [];
  page.win.fetch = createFileFetch(fetched);
  const logs = runContentScript(page, chrome);
  await until(() => isLive(page.win), 'the host to start');
  assert.deepEqual(logs.lines.filter((line) => line.level === 'error'), []);
  assert.equal(page.doc.documentElement.children.length, 0, 'nothing of ours on the page yet');

  // The guard first, then the host press handler, then the controller.
  assert.equal(page.win.listenerCount('pointerdown', true), 3);
  assert.equal(page.win.listenerCount('contextmenu', true), 1);
  assert.equal(page.doc.listenerCount('contextmenu'), 0);

  const { mount, host } = page.win.__prism;
  const press = { type: 'pointerdown', button: 2, buttons: 2, pointerId: 1, clientX: 500, clientY: 400 };
  dispatchEvent(page.doc.documentElement, press);
  assert.equal(mount.host.parentNode, page.doc.documentElement);
  await sleep(320); // the real 250 ms dwell
  assert.equal(host.guide.isVisible(), true);
  assert.equal(host.guide.getLayer().parentNode, mount.root);
  assert.equal(mount.root.mode, 'closed');
  // W-T39: the stylesheet was read once from the extension's own URL and is
  // in a <style> in the shadow root; there is no <link> to load anywhere.
  assert.deepEqual(fetched, [pathToFileURL(resolve(SRC, 'testbed/guide.css')).href]);
  assert.ok(chrome.calls.getURL.includes('testbed/guide.css'));
  assert.equal(mount.root.children.some((child) => child.tagName === 'LINK'), false);
  const guideStyle = mount.root.children.find(
    (child) => child.tagName === 'STYLE' && child.hasAttribute('data-prism-guide-styles'),
  );
  assert.equal(guideStyle.textContent, GUIDE_CSS);

  dispatchEvent(page.doc.documentElement, { ...press, type: 'pointerup', buttons: 0 });
  const menu = dispatchEvent(page.doc.documentElement, { type: 'contextmenu', button: 2 });
  assert.equal(menu.defaultPrevented, false, 'FR-02: a held, unmoved right-click still opens the menu');
  assert.equal(host.guide.isVisible(), false);
  page.win.__prism.retire();
  assert.equal(page.win.listenerCount('pointerdown'), 0);
});

test('3. content.js (W-T39): a stylesheet that cannot be read mounts the guide unstyled, with no error', async () => {
  for (const [label, fetchStub] of [
    ['no fetch at all', undefined],
    ['fetch rejects', createFileFetch([], { fail: 'reject' })],
    ['HTTP 404', createFileFetch([], { fail: 'status' })],
  ]) {
    const page = createPage();
    if (fetchStub !== undefined) page.win.fetch = fetchStub;
    const logs = runContentScript(page, createChrome());
    await until(() => isLive(page.win), `${label}: the host to start`);
    assert.deepEqual(logs.lines.filter((line) => line.level === 'error'), [], `${label}: no console error`);
    assert.equal(
      logs.lines.filter((line) => line.level === 'debug' && /stylesheet could not be read/.test(line.text)).length,
      1,
      `${label}: one debug line says so`,
    );
    const { mount, host } = page.win.__prism;
    assert.equal(
      mount.root.children.some((child) => child.tagName === 'LINK' || child.hasAttribute?.('data-prism-guide-styles')),
      false,
      `${label}: no guide stylesheet`,
    );
    const press = { type: 'pointerdown', button: 2, buttons: 2, pointerId: 1, clientX: 500, clientY: 400 };
    dispatchEvent(page.doc.body, press);
    await sleep(320);
    assert.equal(host.guide.isVisible(), true, `${label}: the guide still blooms`);
    dispatchEvent(page.doc.body, { ...press, type: 'pointerup', buttons: 0 });
    page.win.__prism.retire();
  }
});

test('3. content.js: nothing is appended to <head>, and a removed host comes back at the next press', async () => {
  const page = createPage();
  runContentScript(page, createChrome());
  await until(() => isLive(page.win), 'the host to start');
  const { mount } = page.win.__prism;
  const press = { type: 'pointerdown', button: 2, buttons: 2, pointerId: 1, clientX: 500, clientY: 400 };
  const release = { ...press, type: 'pointerup', buttons: 0 };
  dispatchEvent(page.doc.body, press);
  dispatchEvent(page.doc.body, release);
  page.doc.documentElement.removeChild(mount.host);
  dispatchEvent(page.doc.body, press);
  dispatchEvent(page.doc.body, release);
  assert.equal(mount.host.parentNode, page.doc.documentElement);
  assert.equal(page.doc.head.children.length, 0, 'no <link> in <head> any more');
  assert.equal(page.doc.body.children.length, 0);
  page.win.__prism.retire();
  assert.equal(mount.host.parentNode, null, 'retire takes the host off the page');
});

test('3. content.js: the context guard still runs before the host press handler (window capture order)', async () => {
  const page = createPage();
  const chrome = createChrome();
  runContentScript(page, chrome);
  await until(() => isLive(page.win), 'the host to start');
  const { host, announcer } = page.win.__prism;
  chrome.runtime.id = undefined; // updated under the page
  const press = { type: 'pointerdown', button: 2, buttons: 2, pointerId: 1, clientX: 500, clientY: 400 };
  dispatchEvent(page.doc.body, press);
  assert.equal(host.getResolution(), null, 'the press never reached the host');
  assert.equal(host.isRunning(), false);
  assert.equal(page.win.listenerCount('pointerdown'), 0);
  // W-T39: nor the press capture, which went with the host before the press
  // reached the document.
  assert.deepEqual(page.doc.documentElement.captures, [], 'the pointer was never captured');
  assert.equal(page.doc.listenerCount('pointerdown'), 0);
  dispatchEvent(page.doc.body, { ...press, type: 'pointermove', clientY: 460 });
  dispatchEvent(page.doc.body, { ...press, type: 'pointerup', buttons: 0, clientY: 460 });
  assert.equal(dispatchEvent(page.doc.body, { type: 'contextmenu' }).defaultPrevented, false);
  assert.equal(announcer.getElement().textContent, `${RELOAD_NOTICE.title} — ${RELOAD_NOTICE.message}`);
});

test('2/7. the manifest: document_start, every frame, about:blank and origin fallback; site-context is reachable', () => {
  const manifest = JSON.parse(readFileSync(resolve(SRC, 'manifest.json'), 'utf8'));
  const [script] = manifest.content_scripts;
  assert.equal(script.run_at, 'document_start');
  assert.equal(script.all_frames, true);
  assert.equal(script.match_about_blank, true);
  assert.equal(script.match_origin_as_fallback, true);
  assert.deepEqual(script.js, ['extension/content.js']);
  // match_origin_as_fallback requires a wildcard path on every pattern.
  assert.ok(script.matches.every((pattern) => pattern.endsWith('/*')));
  assert.ok(manifest.permissions.includes('scripting'));
  assert.ok(manifest.web_accessible_resources[0].resources.includes('extension/site-context.js'));
});

/* ------------------------------------------------------------------ *
 * 7. Sub-frames
 * ------------------------------------------------------------------ */

test('7. a 100 x 50 sub-frame does not start; resized to 400 x 300 it does', async () => {
  const page = createPage({ subFrame: true, width: 100, height: 50 });
  const chrome = createChrome();
  runContentScript(page, chrome);
  for (let round = 0; round < 20; round += 1) await settle();
  assert.deepEqual(chrome.calls.getURL, [], 'no module was even loaded');
  assert.equal(page.win.listenerCount('pointerdown'), 0);
  assert.equal(page.win.listenerCount('resize'), 1, 'one resize listener, nothing else');
  assert.equal(typeof page.win.__prism.isAlive, 'function');
  assert.equal(page.win.__prism.host, undefined);

  // Wider but still too short: still nothing.
  Object.assign(page.win, { innerWidth: 400, innerHeight: 120 });
  dispatchEvent(page.win.document, { type: 'resize' });
  for (let round = 0; round < 20; round += 1) await settle();
  assert.deepEqual(chrome.calls.getURL, []);

  Object.assign(page.win, { innerWidth: 400, innerHeight: 300 });
  dispatchEvent(page.win.document, { type: 'resize' });
  await until(() => isLive(page.win), 'the sub-frame to start');
  assert.equal(page.win.listenerCount('resize'), 0, 'the size watch is gone once started');
  assert.equal(page.win.listenerCount('pointerdown', true), 3);
  page.win.__prism.retire();
});

test('7. a top frame starts whatever its size; a large sub-frame starts at once', async () => {
  const top = createPage({ width: 100, height: 50 });
  runContentScript(top, createChrome());
  await until(() => isLive(top.win), 'the top frame to start');
  top.win.__prism.retire();

  const frame = createPage({ subFrame: true, width: 640, height: 360 });
  runContentScript(frame, createChrome());
  await until(() => isLive(frame.win), 'the large frame to start');
  frame.win.__prism.retire();
});

test('7. an about:blank frame is served as the https origin that made it; an opaque one is not', async () => {
  const blank = createPage({ subFrame: true, width: 640, height: 360 });
  blank.win.location = { protocol: 'about:', href: 'about:blank', origin: 'null' };
  blank.win.origin = 'https://mail.example.com';
  runContentScript(blank, createChrome());
  await until(() => isLive(blank.win), 'the about:blank frame to start');
  blank.win.__prism.retire();

  const opaque = createPage({ subFrame: true, width: 640, height: 360 });
  opaque.win.location = { protocol: 'about:', href: 'about:blank', origin: 'null' };
  opaque.win.origin = 'null';
  const chrome = createChrome();
  runContentScript(opaque, chrome);
  for (let round = 0; round < 20; round += 1) await settle();
  assert.deepEqual(chrome.calls.getURL, []);
  assert.equal(opaque.win.__prismDemonstratorLoaded, undefined);
});

/* ------------------------------------------------------------------ *
 * 8. Taking over from an orphan
 * ------------------------------------------------------------------ */

test('8. a live previous copy is kept: the second injection returns at once', async () => {
  const page = createPage();
  const first = createChrome();
  runContentScript(page, first);
  await until(() => isLive(page.win), 'the first copy');
  const handle = page.win.__prism;

  const second = createChrome();
  runContentScript(page, second);
  for (let round = 0; round < 20; round += 1) await settle();
  assert.deepEqual(second.calls.getURL, [], 'the second copy loaded nothing');
  assert.equal(page.win.__prism, handle, 'and replaced nothing');
  assert.equal(handle.host.isRunning(), true);
  assert.equal(page.win.listenerCount('pointerdown', true), 3, 'one copy listening, not two');
  handle.retire();
});

test('8. a dead previous copy is replaced, silently, and the new copy handles the next stroke alone', async () => {
  const page = createPage();
  const old = createChrome();
  runContentScript(page, old);
  await until(() => isLive(page.win), 'the old copy');
  const orphan = page.win.__prism;
  old.runtime.id = undefined; // the extension was updated: this copy's runtime is dead
  assert.equal(orphan.isAlive(), false);

  const fresh = createChrome();
  runContentScript(page, fresh);
  await until(() => page.win.__prism !== orphan && isLive(page.win), 'the new copy');
  assert.equal(orphan.host.isRunning(), false, 'the orphan was taken down');
  assert.equal(orphan.guard.isInvalidated(), false, 'by retire, not by its guard');
  assert.equal(orphan.announcer.getElement(), null, 'no "reload this page" notice was shown');
  assert.equal(page.win.listenerCount('pointerdown', true), 3, 'exactly one copy listening');
  assert.equal(page.win.__prism.isAlive(), true);

  const paragraph = page.doc.body.appendChild(page.doc.createElement('p'));
  appendText(paragraph, 'Text.');
  const press = { type: 'pointerdown', button: 2, buttons: 2, pointerId: 2, clientX: 500, clientY: 400 };
  dispatchEvent(paragraph, press);
  dispatchEvent(paragraph, { ...press, type: 'pointermove', clientY: 450 });
  dispatchEvent(paragraph, { ...press, type: 'pointerup', buttons: 0, clientY: 450 });
  assert.equal(page.win.__prism.host.getLastCommand().commandId, 'scroll-to-bottom');
  assert.equal(orphan.host.getLastCommand(), null);
  assert.equal(
    page.doc.body.children.some((child) => /reload this page/.test(child.textContent)),
    false,
  );
  page.win.__prism.retire();
});

test('8. a pre-W-T33 orphan (no isAlive) is taken down by its parts, never by its guard', async () => {
  const page = createPage();
  const calls = [];
  const oldLink = page.doc.head.appendChild(page.doc.createElement('link'));
  oldLink.setAttribute('data-prism-guide-styles', '');
  page.win.__prismDemonstratorLoaded = true;
  page.win.__prism = Object.freeze({
    host: { stop: () => calls.push('host.stop') },
    effects: { destroy: () => calls.push('effects.destroy') },
    announcer: { destroy: () => calls.push('announcer.destroy'), announce: () => calls.push('announce') },
    guard: { uninstall: () => calls.push('guard.uninstall'), invalidate: () => calls.push('guard.invalidate') },
  });
  runContentScript(page, createChrome());
  await until(() => isLive(page.win), 'the new copy');
  assert.deepEqual(calls, ['guard.uninstall', 'host.stop', 'effects.destroy', 'announcer.destroy']);
  assert.equal(page.doc.head.children.length, 0, 'its <head> stylesheet went with it');
  page.win.__prism.retire();
});

test('8. a previous handle whose isAlive throws counts as dead; its retire runs once', async () => {
  const page = createPage();
  let retired = 0;
  page.win.__prismDemonstratorLoaded = true;
  page.win.__prism = Object.freeze({
    isAlive: () => {
      throw new Error('Extension context invalidated.');
    },
    retire: () => {
      retired += 1;
    },
  });
  runContentScript(page, createChrome());
  await until(() => isLive(page.win), 'the new copy');
  assert.equal(retired, 1);
  page.win.__prism.retire();
});

/* ------------------------------------------------------------------ *
 * 9. W-T39: strokes that end over an iframe
 * ------------------------------------------------------------------ */

/** Where the ad frame starts, px from the top: 10 px under the press point. */
const AD_TOP = 410;

/**
 * A page with a cross-origin ad frame just under the text, its pointer events
 * routed the way a browser routes them: to `<html>` while it holds that
 * pointer's capture (released after `pointerup` / `pointercancel`), otherwise
 * to whatever is under the pointer — and a point over the frame belongs to
 * the frame's own document, which this window never hears. The `contextmenu`
 * that follows a release is raised by the frame that got the release (as
 * Chrome does on Windows): in this document at the `<iframe>` element, or in
 * the ad's.
 *
 * @param {object} [options] `createSiteHarness` options
 * @returns {object} the harness, plus `send`, `menuAfter`, `ad`, `adHeard`
 */
function createFramedPage(options = {}) {
  const harness = createSiteHarness(options);
  const { doc } = harness;
  const html = doc.documentElement;
  const paragraph = doc.body.appendChild(doc.createElement('p'));
  appendText(paragraph, 'Article text right above an ad slot.');
  const iframe = doc.body.appendChild(doc.createElement('iframe'));
  const ad = createPage({ subFrame: true, width: 300, height: 250 });
  const adHeard = [];
  for (const type of ['pointermove', 'pointerup', 'contextmenu']) {
    ad.win.addEventListener(type, (event) => adHeard.push(event.type), true);
  }
  let holder = null;
  html.setPointerCapture = (id) => {
    html.captures.push(['set', id]);
    holder = id;
  };
  html.releasePointerCapture = (id) => {
    html.captures.push(['release', id]);
    if (holder === id) holder = null;
  };
  html.hasPointerCapture = (id) => holder === id;

  let lastReleaseInTop = null;
  /** @param {object} init the event @returns {object} it, as dispatched */
  function send(init) {
    const overAd = init.clientY >= AD_TOP;
    const captured = holder === init.pointerId;
    const event = captured ? dispatchEvent(html, init) : dispatchEvent(overAd ? ad.doc.body : paragraph, init);
    if (init.type === 'pointerup') lastReleaseInTop = captured || !overAd;
    // The browser's implicit release after the up or the cancel.
    if ((init.type === 'pointerup' || init.type === 'pointercancel') && holder === init.pointerId) holder = null;
    return event;
  }
  /** @returns {object} the contextmenu after the last release, raised where the browser raises it */
  function menuAfter() {
    return lastReleaseInTop
      ? dispatchEvent(iframe, { type: 'contextmenu', button: SECONDARY_BUTTON })
      : dispatchEvent(ad.doc.body, { type: 'contextmenu', button: SECONDARY_BUTTON });
  }
  return { ...harness, paragraph, iframe, ad, adHeard, send, menuAfter, holder: () => holder };
}

/**
 * A 60 px downward right-drag from (400, 400) whose moves and release are over
 * the ad frame from the first move on.
 *
 * @param {object} page `createFramedPage`
 * @returns {object} the contextmenu that followed
 */
function strokeIntoAd(page) {
  const common = { pointerId: 1, pointerType: 'mouse', clientX: 400 };
  page.send({ ...common, type: 'pointerdown', button: SECONDARY_BUTTON, buttons: 2, clientY: 400 });
  for (const y of [420, 440, 460]) page.send({ ...common, type: 'pointermove', button: -1, buttons: 2, clientY: y });
  page.send({ ...common, type: 'pointerup', button: SECONDARY_BUTTON, buttons: 0, clientY: 460 });
  return page.menuAfter();
}

/**
 * @param {object} harness a harness
 * @returns {object} a paragraph of plain text on its page
 */
function addParagraph(harness) {
  const paragraph = harness.doc.body.appendChild(harness.doc.createElement('p'));
  appendText(paragraph, 'Text.');
  return paragraph;
}

test('9. a secondary press captures the pointer on <html> at once, and its release gives it back', () => {
  const harness = createSiteHarness();
  const { doc } = harness;
  const paragraph = addParagraph(harness);
  const common = { pointerId: 4, pointerType: 'mouse', clientX: 400 };
  dispatchEvent(paragraph, { ...common, type: 'pointerdown', button: SECONDARY_BUTTON, buttons: 2, clientY: 300 });
  assert.deepEqual(doc.documentElement.captures, [['set', 4]], 'captured at the press, before any move');
  dispatchEvent(paragraph, { ...common, type: 'pointermove', buttons: 2, clientY: 360 });
  dispatchEvent(paragraph, { ...common, type: 'pointerup', button: SECONDARY_BUTTON, buttons: 0, clientY: 360 });
  assert.deepEqual(doc.documentElement.captures.at(-1), ['release', 4], 'released at the up');
  assert.equal(harness.host.getLastCommand().commandId, 'scroll-to-bottom');
  harness.host.stop();
});

test('9. a stroke whose moves and release go over an ad iframe still arms, runs, and keeps its menu shut', () => {
  const page = createFramedPage();
  const menu = strokeIntoAd(page);
  assert.equal(page.strokes.length, 1, 'the release reached the engine');
  assert.equal(page.strokes[0].status, 'exact');
  assert.equal(page.host.getLastCommand().commandId, 'scroll-to-bottom');
  assert.deepEqual(page.adHeard, [], 'the ad frame heard none of it');
  assert.equal(menu.defaultPrevented, true, 'the gesture keeps its own menu shut (it moved 60 px)');
  assert.equal(page.holder(), null, 'nothing is left captured');
  assert.equal(page.errors.length, 0);
  page.host.stop();
});

test('9. control: without the press capture (the W-T38 adapter) that stroke is lost to the ad frame', () => {
  const page = createFramedPage({ pressCapture: false });
  const menu = strokeIntoAd(page);
  assert.equal(page.strokes.length, 0, 'which is the failure W-T39 fixes');
  assert.equal(page.host.getLastCommand(), null);
  assert.deepEqual(page.adHeard, ['pointermove', 'pointermove', 'pointermove', 'pointerup', 'contextmenu']);
  assert.equal(menu.defaultPrevented, false, 'and the ad frame opens its own menu');
  page.host.stop();
});

test('9. FR-02 with the press capture: a <= 10 px right-click keeps the menu, in both event orders', () => {
  const harness = createSiteHarness();
  const { doc, win } = harness;
  const paragraph = addParagraph(harness);
  const common = { pointerId: 2, pointerType: 'mouse', clientX: 500 };
  const press = { ...common, type: 'pointerdown', button: SECONDARY_BUTTON, buttons: 2, clientY: 300 };
  const nudge = { ...common, type: 'pointermove', buttons: 2, clientX: 505, clientY: 306 };
  const release = { ...common, type: 'pointerup', button: SECONDARY_BUTTON, buttons: 0, clientX: 505, clientY: 306 };

  // Windows: the menu follows the release. The guide bloomed during the hold.
  dispatchEvent(paragraph, press);
  harness.clock.advance(400);
  assert.equal(harness.host.guide.isVisible(), true);
  dispatchEvent(paragraph, nudge);
  dispatchEvent(paragraph, release);
  const after = dispatchEvent(paragraph, { type: 'contextmenu', button: SECONDARY_BUTTON });
  assert.equal(after.defaultPrevented, false, 'the site menu opens');
  assert.equal(after.target, paragraph, 'on the element pressed');
  assert.equal(harness.strokes.at(-1).status, 'unarmed');
  // Captured once, at the press (never armed, so never again at the gate),
  // and given back: by the engine's own stroke end, then by the adapter.
  assert.deepEqual(doc.documentElement.captures, [['set', 2], ['release', 2], ['release', 2]]);

  // macOS / Linux: the menu fires while the button is still down.
  dispatchEvent(paragraph, press);
  const during = dispatchEvent(paragraph, { type: 'contextmenu', button: SECONDARY_BUTTON });
  assert.equal(during.defaultPrevented, false, 'the site menu opens');
  dispatchEvent(paragraph, release);
  assert.equal(harness.strokes.at(-1).status, 'unarmed');

  // And a real drag still keeps it shut.
  dispatchEvent(paragraph, press);
  dispatchEvent(paragraph, { ...nudge, clientX: 500, clientY: 340 });
  dispatchEvent(paragraph, { ...release, clientX: 500, clientY: 340 });
  assert.equal(dispatchEvent(paragraph, { type: 'contextmenu', button: SECONDARY_BUTTON }).defaultPrevented, true);
  assert.equal(win.listenerCount('contextmenu', true), 1, 'still exactly one contextmenu listener');
  assert.equal(doc.listenerCount('contextmenu'), 0);
  harness.host.stop();
});

test('9. a capture the browser refuses is caught and harmless; a page-made press is never captured', () => {
  const harness = createSiteHarness();
  const { doc } = harness;
  const paragraph = addParagraph(harness);
  let refused = 0;
  doc.documentElement.setPointerCapture = () => {
    refused += 1;
    throw new DOMException('No active pointer with the given id is found.', 'NotFoundError');
  };
  doc.documentElement.releasePointerCapture = () => {
    throw new DOMException('No active pointer with the given id is found.', 'NotFoundError');
  };
  const common = { pointerId: 99, pointerType: 'mouse', clientX: 400 };
  assert.doesNotThrow(() => {
    dispatchEvent(paragraph, { ...common, type: 'pointerdown', button: SECONDARY_BUTTON, buttons: 2, clientY: 300 });
    dispatchEvent(paragraph, { ...common, type: 'pointermove', buttons: 2, clientY: 360 });
    dispatchEvent(paragraph, { ...common, type: 'pointerup', button: SECONDARY_BUTTON, buttons: 0, clientY: 360 });
  });
  assert.equal(refused, 2, 'refused at the press, and again by the engine at the gate');
  assert.equal(harness.host.getLastCommand().commandId, 'scroll-to-bottom', 'the stroke ran as before');
  assert.equal(dispatchEvent(paragraph, { type: 'contextmenu', button: SECONDARY_BUTTON }).defaultPrevented, true);
  assert.equal(harness.errors.length, 0, "nothing reached the host's error report");

  // A press a page script dispatched (isTrusted: false) takes no capture.
  const captures = [];
  doc.documentElement.setPointerCapture = (id) => captures.push(['set', id]);
  doc.documentElement.releasePointerCapture = (id) => captures.push(['release', id]);
  const fake = { ...common, isTrusted: false, clientY: 300 };
  dispatchEvent(paragraph, { ...fake, type: 'pointerdown', button: SECONDARY_BUTTON, buttons: 2 });
  assert.deepEqual(captures, []);
  dispatchEvent(paragraph, { ...fake, type: 'pointerup', button: SECONDARY_BUTTON, buttons: 0 });
  harness.host.stop();
});

test('9. only a gesture-starting press is captured; a pointercancel gives it back', () => {
  const harness = createSiteHarness();
  const { doc } = harness;
  const paragraph = addParagraph(harness);
  const captures = doc.documentElement.captures;
  const at = { pointerType: 'mouse', clientX: 400, clientY: 300 };
  for (const button of [0, 1]) {
    dispatchEvent(paragraph, { ...at, pointerId: 1, type: 'pointerdown', button, buttons: button === 0 ? 1 : 4 });
    dispatchEvent(paragraph, { ...at, pointerId: 1, type: 'pointerup', button, buttons: 0 });
  }
  // Alt + left with trackpad mode off is a plain left press.
  dispatchEvent(paragraph, { ...at, pointerId: 1, altKey: true, type: 'pointerdown', button: 0, buttons: 1 });
  dispatchEvent(paragraph, { ...at, pointerId: 1, altKey: true, type: 'pointerup', button: 0, buttons: 0 });
  assert.deepEqual(captures, [], 'left, middle and Alt + left take nothing');

  dispatchEvent(paragraph, { ...at, pointerId: 6, type: 'pointerdown', button: SECONDARY_BUTTON, buttons: 2 });
  // Another pointer's release leaves this capture alone.
  dispatchEvent(paragraph, { ...at, pointerId: 7, type: 'pointerup', button: 0, buttons: 0 });
  assert.deepEqual(captures, [['set', 6]]);
  dispatchEvent(paragraph, { ...at, pointerId: 6, type: 'pointercancel', buttons: 0 });
  assert.deepEqual(captures.at(-1), ['release', 6], 'the cancel released it');
  harness.host.stop();
});

test('9. trackpad mode: an Alt + left press is captured at once and released at its up; a plain left press is not', () => {
  const { doc, win } = createPage();
  const target = createCaptureTarget({ win, doc, trackpadMode: true });
  const seen = [];
  const listener = (event) => seen.push(event.button);
  target.addEventListener('pointerdown', listener);
  const captures = doc.documentElement.captures;
  const at = { pointerId: 3, pointerType: 'mouse', clientX: 400, clientY: 300 };
  dispatchEvent(doc.body, { ...at, altKey: true, type: 'pointerdown', button: 0, buttons: 1 });
  assert.deepEqual(seen, [SECONDARY_BUTTON], 'the engine sees the secondary button');
  assert.deepEqual(captures, [['set', 3]], 'and the pointer is captured at the press');
  dispatchEvent(doc.body, { ...at, altKey: true, type: 'pointerup', button: 0, buttons: 0 });
  assert.deepEqual(captures, [['set', 3], ['release', 3]]);
  dispatchEvent(doc.body, { ...at, type: 'pointerdown', button: 0, buttons: 1 });
  dispatchEvent(doc.body, { ...at, type: 'pointerup', button: 0, buttons: 0 });
  assert.equal(captures.length, 2, 'a plain left press is left alone');
  target.removeEventListener('pointerdown', listener);
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
    assert.equal(doc.listenerCount(type), 0, `${type}: the press capture went with the last listener`);
  }
});
