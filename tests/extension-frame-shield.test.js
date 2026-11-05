/**
 * W-T40 — the frame shield. While a gesture is in progress, this document's
 * `iframe` / `frame` / `embed` / `object` elements take no pointer, so a
 * stroke that passes over or ends on a cross-site frame (an ad, an embed) is
 * still this document's; when the stroke ends, every element's own inline
 * `pointer-events` is put back exactly.
 *
 *   1. finding frames        light DOM, open shadow roots (nested), never a
 *                            closed one; the shadow walk is bounded
 *   2. exact restoration     unset (no style attribute comes back), set, set
 *                            with `important`, alongside other declarations;
 *                            a value the site rewrote mid-stroke is kept
 *   3. every end path        pointerup, pointercancel, lost capture on <html>,
 *                            the window's blur, visibilitychange, the next
 *                            press, the host stopping, the context guard
 *                            tearing down, and the safety timeout
 *   4. only a gesture press  left, middle, page-made and (trackpad mode off)
 *                            Alt + left presses shield nothing
 *   5. FR-02                 a <= 10 px right-click is shielded only from press
 *                            to release, and its native menu still opens
 *
 * Everything runs under plain Node against a small DOM shim with a real-shaped
 * `CSSStyleDeclaration` (value, priority, and the `style` attribute it keeps)
 * and capture/target/bubble dispatch, and a fake clock.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { createContextGuard } from '../src/extension/commands-bridge.js';
import {
  FRAME_SCAN_LIMIT,
  FRAME_SELECTOR,
  FRAME_SHIELD_TIMEOUT_MS,
  SHIELD_PRIORITY,
  SHIELD_PROPERTY,
  SHIELD_VALUE,
  createFrameShield,
  findFrames,
} from '../src/extension/frame-shield.js';
import { createCaptureTarget, createGestureHost } from '../src/extension/gesture-host.js';
import { SECONDARY_BUTTON } from '../src/engine/trigger-controller.js';

/* ------------------------------------------------------------------ *
 * DOM shim
 * ------------------------------------------------------------------ */

/** @param {unknown} options @returns {boolean} whether it asks for capture */
function isCapture(options) {
  return options === true || (options !== null && typeof options === 'object' && options.capture === true);
}

/** @param {object} self an object @returns {object} it, as an event target */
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
 * An inline style as a browser keeps one: declarations in order, each with a
 * value and a priority, mirrored into the element's `style` attribute on every
 * CSSOM write (so a set then a remove leaves `style=""`, as Chrome does).
 *
 * @param {Map<string, string>} attributes the element's attributes
 * @returns {object} the style
 */
function createStyle(attributes) {
  const declarations = new Map();
  const serialize = () =>
    [...declarations]
      .map(([name, entry]) => `${name}: ${entry.value}${entry.priority === 'important' ? ' !important' : ''};`)
      .join(' ');
  const sync = () => attributes.set('style', serialize());
  const parse = (text) => {
    declarations.clear();
    for (const part of String(text).split(';')) {
      const at = part.indexOf(':');
      if (at < 0) continue;
      const name = part.slice(0, at).trim();
      let value = part.slice(at + 1).trim();
      let priority = '';
      if (/!\s*important$/i.test(value)) {
        priority = 'important';
        value = value.replace(/!\s*important$/i, '').trim();
      }
      if (name !== '' && value !== '') declarations.set(name, { value, priority });
    }
  };
  return {
    getPropertyValue: (name) => declarations.get(name)?.value ?? '',
    getPropertyPriority: (name) => declarations.get(name)?.priority ?? '',
    setProperty(name, value, priority = '') {
      declarations.set(name, { value: String(value), priority: priority === 'important' ? 'important' : '' });
      sync();
    },
    removeProperty(name) {
      const old = declarations.get(name)?.value ?? '';
      if (declarations.delete(name)) sync();
      return old;
    },
    get cssText() {
      return serialize();
    },
    set cssText(text) {
      parse(text);
      sync();
    },
    /** the shim's own: what `removeAttribute('style')` does to the declarations */
    clear: () => declarations.clear(),
    parse,
  };
}

/**
 * @param {object} doc the document
 * @param {string} tag the tag
 * @returns {object} an element
 */
function createElement(doc, tag) {
  const attributes = new Map();
  const element = makeEventTarget({
    nodeType: 1,
    tagName: String(tag).toUpperCase(),
    className: '',
    textContent: '',
    parentNode: null,
    children: [],
    childNodes: [],
    shadowRoot: null,
    ownerDocument: doc,
    isConnected: true,
  });
  element.style = createStyle(attributes);
  element.getAttribute = (name) => (attributes.has(name) ? attributes.get(name) : null);
  element.hasAttribute = (name) => attributes.has(name);
  element.setAttribute = (name, value) => {
    if (name === 'style') element.style.parse(value);
    attributes.set(name, String(value));
  };
  element.removeAttribute = (name) => {
    if (name === 'style') element.style.clear();
    attributes.delete(name);
  };
  element.appendChild = (child) => {
    if (child.parentNode && typeof child.parentNode.removeChild === 'function') child.parentNode.removeChild(child);
    child.parentNode = element;
    element.childNodes.push(child);
    if (child.nodeType === 1) element.children.push(child);
    return child;
  };
  element.removeChild = (child) => {
    element.childNodes.splice(element.childNodes.indexOf(child), 1);
    const at = element.children.indexOf(child);
    if (at >= 0) element.children.splice(at, 1);
    child.parentNode = null;
    return child;
  };
  element.attachShadow = ({ mode }) => {
    const root = createTree({ nodeType: 11, mode, host: element, parentNode: null, children: [] });
    root.appendChild = (child) => {
      child.parentNode = root;
      root.children.push(child);
      return child;
    };
    if (mode === 'open') element.shadowRoot = root;
    return root;
  };
  return element;
}

/**
 * Element descendants of a node, light tree only (shadow trees are separate
 * trees), in document order.
 *
 * @param {object} node a node
 * @returns {object[]} its descendants
 */
function descendants(node) {
  const out = [];
  for (const child of node.children ?? []) {
    out.push(child, ...descendants(child));
  }
  return out;
}

/** @param {string} selector a list of tag names, or `*` @returns {(el: object) => boolean} the matcher */
function matcher(selector) {
  if (selector.trim() === '*') return () => true;
  const tags = selector.split(',').map((part) => part.trim().toUpperCase());
  if (tags.some((tag) => !/^[A-Z][A-Z0-9-]*$/.test(tag))) return () => false;
  return (el) => tags.includes(el.tagName);
}

/** @param {object} node a document or shadow root @returns {object} it, queryable */
function createTree(node) {
  node.querySelectorAll = (selector) => descendants(node).filter(matcher(selector));
  return node;
}

/**
 * A page with a document, `<html>`, `<head>`, `<body>` and a window, a fake
 * clock behind the window's timers, and `<html>` able to hold a capture.
 *
 * @returns {object} the page
 */
function createPage() {
  const clock = createClock();
  const doc = makeEventTarget(createTree({ nodeType: 9, parentNode: null, children: [], baseURI: 'https://news.example/' }));
  doc.createElement = (tag) => createElement(doc, tag);
  doc.createTreeWalker = (root) => {
    const list = descendants(root);
    let index = -1;
    return {
      nextNode() {
        index += 1;
        return index < list.length ? list[index] : null;
      },
    };
  };
  const html = createElement(doc, 'html');
  html.parentNode = doc;
  doc.children.push(html);
  doc.documentElement = html;
  doc.head = html.appendChild(createElement(doc, 'head'));
  doc.body = html.appendChild(createElement(doc, 'body'));
  doc.elementsFromPoint = () => [];
  doc.visibilityState = 'visible';
  let holder = null;
  html.captures = [];
  html.setPointerCapture = (id) => {
    html.captures.push(['set', id]);
    holder = id;
  };
  html.releasePointerCapture = (id) => {
    html.captures.push(['release', id]);
    if (holder === id) holder = null;
  };
  html.hasPointerCapture = (id) => holder === id;

  const win = makeEventTarget({
    document: doc,
    innerWidth: 1440,
    innerHeight: 900,
    location: { protocol: 'https:', href: 'https://news.example/', origin: 'https://news.example' },
    getSelection: () => null,
    setTimeout: (fn, ms) => clock.setTimer(fn, ms),
    clearTimeout: (id) => clock.clearTimer(id),
  });
  win.top = win;
  doc.defaultView = win;
  return { doc, win, html, clock };
}

/** A fake clock whose timers fire only when advanced. */
function createClock(start = 1_000) {
  let current = start;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => current,
    pending: () => timers.size,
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

/**
 * Dispatch through the tree: window capture down to the target, the target,
 * then (when it bubbles) back up to the window.
 *
 * @param {object} target the target
 * @param {object} init the event's fields (`bubbles: false` for blur and the like)
 * @returns {object} the event
 */
function dispatchEvent(target, init) {
  const path = [];
  for (let node = target; node; ) {
    path.push(node);
    node = node.parentNode ?? (node.nodeType === 9 ? node.defaultView : null);
  }
  let stopped = false;
  const event = {
    bubbles: true,
    isTrusted: true,
    ...init,
    target,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
    stopPropagation() {
      stopped = true;
    },
    composedPath: () => path.slice(),
  };
  const invoke = (node, phase) => {
    for (const entry of [...(node.listeners?.get(event.type) ?? [])]) {
      if (entry.removed) continue;
      if (phase === 'capture' && !entry.capture) continue;
      if (phase === 'bubble' && entry.capture) continue;
      event.currentTarget = node;
      entry.fn(event);
    }
  };
  for (let index = path.length - 1; index > 0 && !stopped; index -= 1) invoke(path[index], 'capture');
  if (!stopped) invoke(path[0], 'target');
  if (event.bubbles) for (let index = 1; index < path.length && !stopped; index += 1) invoke(path[index], 'bubble');
  return event;
}

/* ------------------------------------------------------------------ *
 * A news page with every kind of frame and every kind of inline value
 * ------------------------------------------------------------------ */

/**
 * @returns {object} the page, its frames by name, and what each held before
 */
function createNewsPage() {
  const page = createPage();
  const { doc } = page;
  const add = (parent, tag, style = null) => {
    const element = parent.appendChild(doc.createElement(tag));
    if (style !== null) element.setAttribute('style', style);
    return element;
  };
  const text = add(doc.body, 'p');
  text.childNodes.push({ nodeType: 3, nodeValue: 'Article text above an ad slot.', parentNode: text });
  text.textContent = 'Article text above an ad slot.';
  const frames = {
    // No style attribute at all: "none set".
    adUnset: add(doc.body, 'iframe'),
    // Set, no priority, beside another declaration.
    adSet: add(doc.body, 'iframe', 'width: 300px; pointer-events: auto'),
    // Set with !important.
    embedImportant: add(doc.body, 'embed', 'pointer-events: auto !important'),
    // A style attribute, but no pointer-events in it.
    objectOther: add(doc.body, 'object', 'border: 0px'),
    // Already none !important: shielded or not, it reads the same.
    alreadyNone: add(doc.body, 'iframe', 'pointer-events: none !important'),
    legacyFrame: add(doc.body, 'frame'),
  };
  // An open shadow root holding a player, and one nested inside it.
  const widget = add(doc.body, 'news-widget');
  const open = widget.attachShadow({ mode: 'open' });
  frames.shadowPlayer = add(open, 'iframe', 'height: 200px');
  const inner = add(open, 'inner-widget');
  frames.nestedPlayer = add(inner.attachShadow({ mode: 'open' }), 'iframe');
  // A closed shadow root is not reachable, and is not touched.
  const sealed = add(doc.body, 'sealed-widget');
  const closedFrame = add(sealed.attachShadow({ mode: 'closed' }), 'iframe');
  // Not a frame.
  const notAFrame = add(doc.body, 'div', 'pointer-events: auto');
  const before = snapshot({ ...frames, closedFrame, notAFrame });
  return { ...page, text, frames, closedFrame, notAFrame, before };
}

/**
 * @param {Record<string, object>} elements by name
 * @returns {Record<string, {hasStyle: boolean, cssText: string, value: string, priority: string}>}
 *   their inline state: whether a `style` attribute exists, its declarations
 *   (as the browser serialises them), and `pointer-events`' value and priority
 */
function snapshot(elements) {
  return Object.fromEntries(
    Object.entries(elements).map(([name, element]) => [
      name,
      {
        hasStyle: element.hasAttribute('style'),
        cssText: element.style.cssText,
        value: element.style.getPropertyValue(SHIELD_PROPERTY),
        priority: element.style.getPropertyPriority(SHIELD_PROPERTY),
      },
    ]),
  );
}

/** @param {object} page `createNewsPage` @returns {object} the inline state now */
const stateOf = (page) => snapshot({ ...page.frames, closedFrame: page.closedFrame, notAFrame: page.notAFrame });

/** @param {object} page `createNewsPage` @returns {void} every reachable frame reads none !important */
function assertShielded(page) {
  for (const [name, element] of Object.entries(page.frames)) {
    assert.equal(element.style.getPropertyValue(SHIELD_PROPERTY), SHIELD_VALUE, `${name} is shielded`);
    assert.equal(element.style.getPropertyPriority(SHIELD_PROPERTY), SHIELD_PRIORITY, `${name} is !important`);
  }
  const untouched = snapshot({ closedFrame: page.closedFrame, notAFrame: page.notAFrame });
  assert.deepEqual(untouched, { closedFrame: page.before.closedFrame, notAFrame: page.before.notAFrame });
}

/** @param {object} page `createNewsPage` @param {string} why the end path @returns {void} */
function assertRestored(page, why) {
  assert.deepEqual(stateOf(page), page.before, `${why}: every inline value back exactly`);
}

/** @param {object} page a page @returns {object} the shield's own listener counts */
const shieldListeners = (page) => ({
  lost: page.doc.listenerCount('lostpointercapture'),
  visibility: page.doc.listenerCount('visibilitychange'),
  blur: page.win.listenerCount('blur'),
});
const NO_SHIELD_LISTENERS = Object.freeze({ lost: 0, visibility: 0, blur: 0 });

/* ------------------------------------------------------------------ *
 * The host, wired as content.js wires it
 * ------------------------------------------------------------------ */

/**
 * @param {object} page a page
 * @param {object} [options] `{ trackpadMode, guard, adapterDoc }`
 * @returns {object} the page, plus `host`, `target`, `commands`, `strokes`, `errors`, `guard`,
 *   `state` and `shieldTimers()` (the shield's own pending timers; it is given its own)
 */
function wireHost(page, { trackpadMode = false, guard = false, adapterDoc = page.doc } = {}) {
  const { doc, win, clock } = page;
  const commands = [];
  const strokes = [];
  const errors = [];
  const pendingShieldTimers = new Set();
  const target = createCaptureTarget({
    win,
    doc: adapterDoc,
    ...(trackpadMode ? { trackpadMode: true } : {}),
    setTimer: (fn, ms) => {
      const id = clock.setTimer(() => {
        pendingShieldTimers.delete(id);
        fn();
      }, ms);
      pendingShieldTimers.add(id);
      return id;
    },
    clearTimer: (id) => {
      pendingShieldTimers.delete(id);
      clock.clearTimer(id);
    },
  });
  const host = createGestureHost({
    doc,
    win,
    target,
    contextMenuTarget: win,
    runCommand: (context, tokens) => {
      const command = { context, tokens: [...tokens] };
      commands.push(command);
      return command;
    },
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onStroke: (detail) => strokes.push(detail),
    onError: (scope, error) => errors.push({ scope, error }),
  });
  const state = { alive: true };
  let contextGuard = null;
  if (guard) {
    contextGuard = createContextGuard({ isContextValid: () => state.alive, teardown: () => host.stop() });
    contextGuard.install(win);
  }
  assert.equal(host.start(), true);
  return {
    ...page,
    host,
    target,
    commands,
    strokes,
    errors,
    guard: contextGuard,
    state,
    shieldTimers: () => pendingShieldTimers.size,
  };
}

const POINTER = { pointerId: 1, pointerType: 'mouse' };

/** @param {object} wired a wired page @param {object} [at] the press point @returns {void} a right press on the text */
function press(wired, { x = 400, y = 300, button = SECONDARY_BUTTON, buttons = 2, ...rest } = {}) {
  dispatchEvent(wired.text, { ...POINTER, type: 'pointerdown', button, buttons, clientX: x, clientY: y, ...rest });
}

/** @param {object} wired a wired page @param {number} y where the pointer is @returns {void} a move with the button held */
function move(wired, y, rest = {}) {
  dispatchEvent(wired.html, { ...POINTER, type: 'pointermove', button: -1, buttons: 2, clientX: 400, clientY: y, ...rest });
}

/** @param {object} wired a wired page @param {number} y where the release is @returns {void} the release, at <html> (captured) */
function release(wired, y, rest = {}) {
  dispatchEvent(wired.html, { ...POINTER, type: 'pointerup', button: SECONDARY_BUTTON, buttons: 0, clientX: 400, clientY: y, ...rest });
}

/* ------------------------------------------------------------------ *
 * 1. Finding frames
 * ------------------------------------------------------------------ */

test('1. findFrames: iframe, frame, embed and object in the light DOM and open shadow roots, each once; never a closed root', () => {
  const page = createNewsPage();
  assert.equal(FRAME_SELECTOR, 'iframe, frame, embed, object');
  const found = findFrames(page.doc);
  assert.deepEqual(
    new Set(found),
    new Set(Object.values(page.frames)),
    'every reachable frame, nested open shadow roots included',
  );
  assert.equal(found.length, Object.keys(page.frames).length, 'each once');
  assert.equal(found.includes(page.closedFrame), false, 'a closed shadow root is not looked into');
  assert.equal(found.includes(page.notAFrame), false);
});

test('1. findFrames: the shadow walk is bounded; the light DOM is always found; a bare document finds nothing', () => {
  const page = createNewsPage();
  assert.equal(FRAME_SCAN_LIMIT, 10000);
  const light = findFrames(page.doc, { scanLimit: 0 });
  assert.deepEqual(
    new Set(light),
    new Set([
      page.frames.adUnset,
      page.frames.adSet,
      page.frames.embedImportant,
      page.frames.objectOther,
      page.frames.alreadyNone,
      page.frames.legacyFrame,
    ]),
  );
  assert.deepEqual(findFrames({}), []);
  assert.deepEqual(findFrames(null), []);
  assert.deepEqual(findFrames({ querySelectorAll: () => { throw new Error('refused'); } }), []);
});

/* ------------------------------------------------------------------ *
 * 2. Exact restoration
 * ------------------------------------------------------------------ */

test('2. raise writes none !important on every reachable frame; lower puts back unset, set and set-important exactly', () => {
  const page = createNewsPage();
  const shield = createFrameShield({ doc: page.doc, win: page.win });
  assert.equal(shield.raise(1), Object.keys(page.frames).length);
  assert.equal(shield.isRaised(), true);
  assertShielded(page);
  assert.equal(page.frames.adUnset.getAttribute('style'), 'pointer-events: none !important;');
  assert.equal(page.frames.adSet.style.getPropertyValue('width'), '300px', 'other declarations are kept');

  assert.equal(shield.lower(), Object.keys(page.frames).length);
  assertRestored(page, 'lower');
  // The three shapes the task names, spelled out.
  assert.equal(page.frames.adUnset.hasAttribute('style'), false, 'unset: no style attribute comes back');
  assert.deepEqual(page.before.adUnset, { hasStyle: false, cssText: '', value: '', priority: '' });
  assert.deepEqual(stateOf(page).adSet, {
    hasStyle: true,
    cssText: 'width: 300px; pointer-events: auto;',
    value: 'auto',
    priority: '',
  });
  assert.deepEqual(stateOf(page).embedImportant, {
    hasStyle: true,
    cssText: 'pointer-events: auto !important;',
    value: 'auto',
    priority: 'important',
  });
  assert.deepEqual(stateOf(page).objectOther, { hasStyle: true, cssText: 'border: 0px;', value: '', priority: '' });
  assert.equal(shield.isRaised(), false);
  assert.equal(shield.lower(), 0, 'lowering twice is a no-op');
});

test('2. a value the site rewrote during the stroke is the site’s, and is kept', () => {
  const page = createNewsPage();
  const shield = createFrameShield({ doc: page.doc, win: page.win });
  shield.raise(1);
  page.frames.adSet.style.setProperty(SHIELD_PROPERTY, 'auto', '');
  page.frames.adUnset.setAttribute('style', 'width: 728px');
  shield.lower();
  assert.equal(page.frames.adSet.style.getPropertyValue(SHIELD_PROPERTY), 'auto');
  assert.equal(page.frames.adUnset.getAttribute('style'), 'width: 728px', 'the site’s rewrite stands');
  const others = (state) => Object.fromEntries(Object.entries(state).filter(([name]) => name !== 'adSet' && name !== 'adUnset'));
  assert.deepEqual(others(stateOf(page)), others(page.before), 'and every other frame is back exactly');
});

test('2. a second raise lowers the first, so what it records is the site’s value, never the shield’s', () => {
  const page = createNewsPage();
  const shield = createFrameShield({ doc: page.doc, win: page.win });
  shield.raise(1);
  shield.raise(1);
  assertShielded(page);
  shield.lower();
  assertRestored(page, 'raise, raise, lower');
});

test('2. a page with no frame gets nothing: no listener, no timer', () => {
  const page = createPage();
  const shield = createFrameShield({ doc: page.doc, win: page.win });
  assert.equal(shield.raise(1), 0);
  assert.equal(shield.isRaised(), false);
  assert.deepEqual(shieldListeners(page), NO_SHIELD_LISTENERS);
  assert.equal(page.clock.pending(), 0);
});

test('2. an element whose style cannot be read or written is skipped; the others are still shielded and restored', () => {
  const page = createNewsPage();
  const broken = page.doc.body.appendChild(page.doc.createElement('iframe'));
  broken.style = {
    getPropertyValue: () => '',
    getPropertyPriority: () => '',
    setProperty: () => {
      throw new Error('locked');
    },
    removeProperty: () => '',
  };
  const bare = page.doc.body.appendChild(page.doc.createElement('iframe'));
  bare.style = {};
  const shield = createFrameShield({ doc: page.doc, win: page.win });
  assert.doesNotThrow(() => shield.raise(1));
  assert.equal(shield.count(), Object.keys(page.frames).length);
  assertShielded(page);
  assert.doesNotThrow(() => shield.lower());
  assertRestored(page, 'lower');
  assert.throws(() => createFrameShield({ doc: page.doc, timeoutMs: 0 }), TypeError);
  assert.throws(() => createFrameShield({}), TypeError);
});

/* ------------------------------------------------------------------ *
 * 3. Every end path
 * ------------------------------------------------------------------ */

test('3. the safety timeout restores; a lowered shield leaves no timer behind', () => {
  assert.equal(FRAME_SHIELD_TIMEOUT_MS, 10000);
  const page = createNewsPage();
  const shield = createFrameShield({ doc: page.doc, win: page.win });
  shield.raise(1);
  assert.equal(page.clock.pending(), 1);
  page.clock.advance(FRAME_SHIELD_TIMEOUT_MS - 1);
  assertShielded(page);
  page.clock.advance(1);
  assertRestored(page, 'the timeout');
  assert.equal(shield.isRaised(), false);
  assert.deepEqual(shieldListeners(page), NO_SHIELD_LISTENERS);

  shield.raise(1);
  shield.lower();
  assert.equal(page.clock.pending(), 0, 'the normal end cancels the timer');
});

test('3. a right press shields at once, before any move; the stroke runs; its pointerup restores exactly', () => {
  const wired = wireHost(createNewsPage());
  assert.deepEqual(shieldListeners(wired), NO_SHIELD_LISTENERS, 'an idle page carries none of the shield’s listeners');
  press(wired);
  assertShielded(wired);
  assert.deepEqual(wired.html.captures, [['set', 1]], 'and W-T39’s capture is still taken');
  assert.deepEqual(shieldListeners(wired), { lost: 1, visibility: 1, blur: 1 });
  assert.equal(wired.shieldTimers(), 1, 'and its safety timer, through the injected timer');
  for (const y of [320, 340, 360]) move(wired, y);
  assertShielded(wired);
  release(wired, 360);
  assertRestored(wired, 'pointerup');
  assert.deepEqual(wired.commands, [{ context: 'page', tokens: ['D'] }], 'the command fired');
  assert.deepEqual(shieldListeners(wired), NO_SHIELD_LISTENERS);
  assert.equal(wired.shieldTimers(), 0, 'no timer left behind');
  assert.equal(wired.errors.length, 0);
  wired.host.stop();
});

test('3. pointercancel restores', () => {
  const wired = wireHost(createNewsPage());
  press(wired);
  move(wired, 340);
  // Another pointer's end leaves this stroke's shield alone.
  dispatchEvent(wired.html, { pointerId: 9, pointerType: 'touch', type: 'pointerup', button: 0, buttons: 0 });
  assertShielded(wired);
  dispatchEvent(wired.html, { ...POINTER, type: 'pointercancel', buttons: 0 });
  assertRestored(wired, 'pointercancel');
  assert.equal(wired.commands.length, 0);
  wired.host.stop();
});

test('3. a lost capture on <html> restores; another pointer’s, or a page element’s, does not', () => {
  const wired = wireHost(createNewsPage());
  press(wired);
  dispatchEvent(wired.html, { pointerId: 9, type: 'lostpointercapture' });
  dispatchEvent(wired.text, { ...POINTER, type: 'lostpointercapture' });
  assertShielded(wired);
  dispatchEvent(wired.html, { ...POINTER, type: 'lostpointercapture' });
  assertRestored(wired, 'lostpointercapture');
  wired.host.stop();
});

test('3. the window’s blur restores; an element’s blur does not', () => {
  const wired = wireHost(createNewsPage());
  press(wired);
  dispatchEvent(wired.text, { type: 'blur', bubbles: false });
  assertShielded(wired);
  dispatchEvent(wired.win, { type: 'blur', bubbles: false });
  assertRestored(wired, 'window blur');
  wired.host.stop();
});

test('3. visibilitychange restores', () => {
  const wired = wireHost(createNewsPage());
  press(wired);
  wired.doc.visibilityState = 'hidden';
  dispatchEvent(wired.doc, { type: 'visibilitychange' });
  assertRestored(wired, 'visibilitychange');
  wired.host.stop();
});

test('3. the next press of the same pointer ends a stroke whose release was never seen', () => {
  const wired = wireHost(createNewsPage());
  press(wired);
  // The release went somewhere this document never heard. A left press now:
  press(wired, { button: 0, buttons: 1 });
  assertRestored(wired, 'the next (left) press');
  // And a new right press re-shields from the site's own values.
  press(wired);
  assertShielded(wired);
  release(wired, 300);
  assertRestored(wired, 'pointerup after a re-shield');
  wired.host.stop();
});

test('3. the host stopping mid-stroke restores, and restoreFrames() does too', () => {
  const wired = wireHost(createNewsPage());
  press(wired);
  move(wired, 340);
  wired.host.stop();
  assertRestored(wired, 'host.stop()');
  assert.deepEqual(shieldListeners(wired), NO_SHIELD_LISTENERS);
  assert.equal(wired.doc.listenerCount('pointerdown'), 0, 'and the press capture went with it');

  const again = wireHost(createNewsPage());
  press(again);
  again.target.restoreFrames();
  assertRestored(again, 'restoreFrames()');
  assert.doesNotThrow(() => again.target.restoreFrames(), 'idempotent');
  again.host.stop();
});

test('3. the context guard tearing down mid-stroke restores; a press that finds the context dead shields nothing', () => {
  const wired = wireHost(createNewsPage(), { guard: true });
  press(wired);
  assertShielded(wired);
  wired.state.alive = false;
  wired.guard.invalidate();
  assertRestored(wired, 'guard teardown');
  assert.equal(wired.host.isRunning(), false);

  const dead = wireHost(createNewsPage(), { guard: true });
  dead.state.alive = false;
  press(dead);
  assertRestored(dead, 'a press into a dead context');
  assert.deepEqual(dead.html.captures, [], 'nothing captured either');
  assert.deepEqual(shieldListeners(dead), NO_SHIELD_LISTENERS);
});

test('3. the adapter’s safety timeout restores a stroke that never ends', () => {
  const wired = wireHost(createNewsPage());
  press(wired);
  wired.clock.advance(FRAME_SHIELD_TIMEOUT_MS);
  assertRestored(wired, 'timeout');
  assert.deepEqual(shieldListeners(wired), NO_SHIELD_LISTENERS);
  wired.host.stop();
});

/* ------------------------------------------------------------------ *
 * 4. Only a gesture-starting press
 * ------------------------------------------------------------------ */

test('4. left, middle, page-made and (trackpad mode off) Alt + left presses shield nothing', () => {
  const wired = wireHost(createNewsPage());
  for (const [button, buttons, extra] of [
    [0, 1, {}],
    [1, 4, {}],
    [0, 1, { altKey: true }],
    [SECONDARY_BUTTON, 2, { isTrusted: false }],
  ]) {
    press(wired, { button, buttons, ...extra });
    assertRestored(wired, `button ${button} ${JSON.stringify(extra)}`);
    assert.deepEqual(shieldListeners(wired), NO_SHIELD_LISTENERS);
    release(wired, 300, { button, ...extra });
  }
  wired.host.stop();
});

test('4. trackpad mode: an Alt + left press shields at once, and its up restores', () => {
  const wired = wireHost(createNewsPage(), { trackpadMode: true });
  press(wired, { button: 0, buttons: 1, altKey: true });
  assertShielded(wired);
  move(wired, 360, { buttons: 1, altKey: true });
  release(wired, 360, { button: 0, altKey: true });
  assertRestored(wired, 'Alt stroke up');
  assert.deepEqual(wired.commands, [{ context: 'page', tokens: ['D'] }]);
  wired.host.stop();
});

test('4. an adapter that cannot listen on its document (the W-T38 shape) never shields', () => {
  const page = createNewsPage();
  const wired = wireHost(page, { adapterDoc: { documentElement: page.html } });
  press(wired);
  assertRestored(wired, 'no press capture');
  release(wired, 300);
  wired.host.stop();
});

/* ------------------------------------------------------------------ *
 * 5. FR-02
 * ------------------------------------------------------------------ */

test('5. FR-02: a <= 10 px right-click is shielded only from press to release, and its native menu opens', () => {
  const wired = wireHost(createNewsPage());
  const { win, doc } = wired;
  const contextmenuListeners = () => [win.listenerCount('contextmenu'), doc.listenerCount('contextmenu')];
  assert.deepEqual(contextmenuListeners(), [1, 0], 'one contextmenu listener anywhere: the controller’s gate');

  // Windows order: the menu follows the release. Held long enough to bloom.
  press(wired);
  assertShielded(wired);
  wired.clock.advance(400);
  assert.equal(wired.host.guide.isVisible(), true, 'the guide bloomed during the hold');
  dispatchEvent(wired.html, { ...POINTER, type: 'pointermove', buttons: 2, clientX: 405, clientY: 306 });
  dispatchEvent(wired.html, { ...POINTER, type: 'pointerup', button: SECONDARY_BUTTON, buttons: 0, clientX: 405, clientY: 306 });
  assertRestored(wired, 'the short right-click’s release');
  assert.equal(wired.shieldTimers(), 0, 'nothing of the shield outlives the release');
  const menu = dispatchEvent(wired.text, { type: 'contextmenu', button: SECONDARY_BUTTON });
  assert.equal(menu.defaultPrevented, false, 'the site’s own menu opens');
  assert.equal(wired.strokes.at(-1).status, 'unarmed');
  assert.equal(wired.commands.length, 0);
  assert.deepEqual(shieldListeners(wired), NO_SHIELD_LISTENERS);

  // macOS / Linux order: the menu fires while the button is down.
  press(wired);
  const during = dispatchEvent(wired.text, { type: 'contextmenu', button: SECONDARY_BUTTON });
  assert.equal(during.defaultPrevented, false, 'the site’s own menu opens');
  release(wired, 300);
  assertRestored(wired, 'press, menu, release');

  // And a real drag ending over a frame still keeps the menu shut.
  press(wired);
  move(wired, 340);
  release(wired, 340);
  assertRestored(wired, '40 px drag');
  assert.equal(dispatchEvent(wired.frames.adUnset, { type: 'contextmenu', button: SECONDARY_BUTTON }).defaultPrevented, true);
  assert.deepEqual(contextmenuListeners(), [1, 0], 'still exactly one contextmenu listener');
  wired.host.stop();
});
