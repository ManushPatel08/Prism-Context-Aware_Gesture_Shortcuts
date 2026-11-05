/**
 * Extension demonstrator tests — SRS FR-21 on live pages, and the pieces it
 * rests on: FR-06 with A-7 (selection > image > link > page) resolved from a
 * real DOM shape rather than from a marker attribute, FR-07 (matched only
 * against the active context's trie), FR-02 (a ≤ 10 px right-click still opens
 * the page's own context menu — the thing that would make the demo unusable if
 * it broke), FR-10/FR-11/FR-12 (the guide blooms on dwell and prunes per
 * token, using the testbed's own modules), A-3 (the five privileged cells are
 * performed natively through the service worker instead of simulated) and
 * A-10 (a page we cannot serve leaves nothing behind).
 *
 * The load-bearing assertions, in the order the task states them:
 *
 *   1. context precedence, on live-page markup   — a linked image is `image`,
 *                                                  a plain link is `link`,
 *                                                  body text is `page`, and a
 *                                                  selection beats all three
 *   2. same stroke, different contexts           — D on a link is open in
 *                                                  background tab, D on the
 *                                                  page is scroll to bottom
 *   3. the guide blooms and prunes               — 250 ms dwell, 4 link
 *                                                  entries, 1 after D, gone on
 *                                                  release
 *   4. native dispatch, per command              — the six A-3 cells reach
 *                                                  `chrome.*` through the
 *                                                  worker, save image included
 *                                                  (W-T20)
 *   5. FR-02 on a live page                      — 8 px keeps the menu, 40 px
 *                                                  suppresses it
 *   6. graceful                                  — start/stop idempotent, a
 *                                                  refused start leaves no
 *                                                  listener and no layer
 *   7. the manifest matches the code             — the permissions spent, and every
 *                                                  module of the import graph
 *                                                  web-accessible
 *   8. nothing is simulated on a live page       — W-T28: a "link" with no usable
 *                                                  address is the page, and no
 *                                                  command, on any target, ever
 *                                                  shows the SIMULATED badge
 *   9. scroll what the user is looking at        — W-T30: page D/U scroll the
 *                                                  nearest scrollable container
 *                                                  under the press, else the page,
 *                                                  and never claim a no-op scroll
 *
 * Everything runs under plain Node against a DOM shim and a stubbed `chrome`:
 * no browser, no real timers, no extension. The browser half of FR-21 is
 * Demonstration and is recorded for the operator in X-T4.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ACTION_BACKGROUND_TAB,
  ACTION_BOOKMARK,
  ACTION_CLOSE_TAB,
  ACTION_DOWNLOAD,
  ACTION_FOREGROUND_TAB,
  ACTION_IMAGE_PNG,
  ACTION_NEW_TAB,
  ACTION_OPEN_WINDOW,
  ADDRESS_FTP,
  ADDRESS_MAIL,
  ADDRESS_NONE,
  ADDRESS_OTHER,
  ADDRESS_PHONE,
  ADDRESS_SCRIPT,
  ADDRESS_WEB,
  EFFECT_NOT_PERFORMED,
  IMAGE_COMMAND_IDS,
  LINK_COMMAND_IDS,
  MANIFEST_PERMISSIONS,
  MESSAGE_COMMAND,
  NATIVE_COMMAND_IDS,
  NAVIGATION_EVENTS,
  NAVIGATION_WATCH_MS,
  NOTICE_MS,
  RELOAD_NOTICE,
  classifyHref,
  createCommandBridge,
  createContextGuard,
  createExtensionEffects,
  createRuntimeDispatch,
  createStatusAnnouncer,
  isContextInvalidatedError,
  linkAddressOf,
  planNativeAction,
  sanitiseFileName,
  scrollContainerFor,
} from '../src/extension/commands-bridge.js';
import { createBindingLayer } from '../src/extension/bindings.js';
import {
  ATTR_ARM_FIT,
  ATTR_PLATE_NUDGE,
  ARM_MIN_LEG_PX,
  PLATE_EDGE_MARGIN_PX,
  createGestureHost,
  fitGuideToViewport,
  refineResolution,
} from '../src/extension/gesture-host.js';
import { SECONDARY_BUTTON } from '../src/engine/trigger-controller.js';
import { paintInto } from '../src/testbed/guide-prune.js';
import { GUIDE_GEOMETRY } from '../src/testbed/guide.js';
import {
  COMMANDS,
  createCommandRunner,
  createDomEffects,
  createRecordingEffects,
} from '../src/testbed/commands.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = JSON.parse(readFileSync(resolve(PROJECT_ROOT, 'src/manifest.json'), 'utf8'));

/* ------------------------------------------------------------------ *
 * DOM shim — a small live page, not a testbed surface
 * ------------------------------------------------------------------ */

/**
 * @param {string} tagName the tag
 * @returns {object} a minimal element that can also be an event target
 */
function createElementShim(tagName) {
  const attributes = new Map();
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();

  const element = {
    nodeType: 1,
    tagName: String(tagName).toUpperCase(),
    className: '',
    textContent: '',
    style: {},
    children: [],
    parentNode: null,
    listeners,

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
    replaceChildren(...next) {
      for (const child of element.children) child.parentNode = null;
      element.children = [];
      for (const child of next) element.appendChild(child);
    },
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    },
    dispatch(event) {
      for (const handler of [...(listeners.get(event.type) ?? [])]) handler(event);
      return event;
    },
    listenerCount: (type) => (listeners.get(type) ?? []).length,
  };
  return element;
}

/**
 * @returns {object} a document shim that is itself an event target
 */
function createDocumentShim() {
  const created = [];
  const doc = createElementShim('#document');
  doc.nodeType = 9;
  doc.created = created;
  doc.createElement = (tag) => {
    const element = createElementShim(tag);
    created.push(element);
    return element;
  };
  // Built directly, so neither counts as renderer or announcer output.
  doc.documentElement = createElementShim('html');
  doc.body = createElementShim('body');
  doc.documentElement.appendChild(doc.body);
  doc.head = createElementShim('head');
  return doc;
}

/**
 * A fake clock whose timers fire only when the clock is advanced.
 *
 * @param {number} [start] the starting time, ms
 * @returns {object} the clock
 */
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
    clearTimer(id) {
      timers.delete(id);
    },
    pending: () => timers.size,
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
 * Build a small live-page-shaped document: body text, a plain link, and a
 * linked image. No `data-prism-context` marker anywhere — a real page carries
 * none, so the resolver's element inference is what has to carry FR-06 here.
 *
 * @returns {object} `{ doc, win, clock, nodes }`
 */
function buildPage() {
  const doc = createDocumentShim();
  const clock = createClock();

  const article = doc.createElement('article');
  doc.body.appendChild(article);

  const paragraph = doc.createElement('p');
  paragraph.textContent = 'An ordinary paragraph of body text.';
  article.appendChild(paragraph);

  const link = doc.createElement('a');
  link.href = 'https://example.com/target';
  link.setAttribute('href', 'https://example.com/target');
  link.textContent = 'Target article';
  article.appendChild(link);

  const linkSpan = doc.createElement('span');
  linkSpan.textContent = 'Target article';
  link.appendChild(linkSpan);

  const figureLink = doc.createElement('a');
  figureLink.href = 'https://example.com/figure';
  figureLink.setAttribute('href', 'https://example.com/figure');
  article.appendChild(figureLink);

  const image = doc.createElement('img');
  image.src = 'https://example.com/photo.png';
  image.setAttribute('src', 'https://example.com/photo.png');
  image.setAttribute('alt', 'A photograph');
  figureLink.appendChild(image);

  let selection = null;
  const win = {
    innerWidth: 1440,
    innerHeight: 900,
    getSelection: () => selection,
    setSelection(next) {
      selection = next;
    },
    setTimeout: (fn, ms) => clock.setTimer(fn, ms),
    clearTimeout: (id) => clock.clearTimer(id),
  };
  doc.defaultView = win;

  return { doc, win, clock, nodes: { article, paragraph, link, linkSpan, figureLink, image } };
}

/**
 * A selection whose glyph rectangle is stated outright, so the resolver's
 * geometry path decides and nothing depends on a real Range.
 *
 * @param {string} text the selected text
 * @param {object} rect its client rect
 * @returns {object} a Selection-like object
 */
function createSelectionShim(text, rect) {
  return {
    isCollapsed: false,
    rangeCount: 1,
    toString: () => text,
    getRangeAt: () => ({ collapsed: false, getClientRects: () => [rect] }),
  };
}

/* ------------------------------------------------------------------ *
 * The chrome stub and the harness
 * ------------------------------------------------------------------ */

/**
 * @param {object} [options] `{ respond }` — the response the worker gives
 * @returns {object} `{ runtime, messages }`
 */
function createChromeStub({ respond = (message) => ({ ok: true, action: message.action }) } = {}) {
  const messages = [];
  return {
    messages,
    runtime: {
      async sendMessage(message) {
        messages.push(message);
        return respond(message);
      },
    },
  };
}

/** @returns {Promise<void>} let every pending microtask and job settle */
function settle() {
  return new Promise((done) => setTimeout(done, 0));
}

/**
 * The whole stack, wired exactly as `content.js` wires it, over shims.
 *
 * @param {object} [options] `{ chromeStub }`
 * @returns {object} the harness
 */
function createHarness(options = {}) {
  const page = buildPage();
  const chromeStub = options.chromeStub ?? createChromeStub();
  const dispatch = createRuntimeDispatch({ runtime: chromeStub.runtime });
  const base = createRecordingEffects();
  const effects = createExtensionEffects({ base, dispatch, doc: page.doc, win: page.win });
  const runner = createCommandRunner({
    effects,
    getSelectionText: () => String(page.win.getSelection() ?? ''),
  });
  const shown = [];
  const announcer = { announce: (detail) => shown.push(detail) };
  const bridge = createCommandBridge({
    runner,
    dispatch,
    announcer,
    getSelectionText: () => String(page.win.getSelection() ?? ''),
    // No clipboard unless a test injects one: copy image then keeps the
    // testbed's own address copy, exactly as before W-T20.
    clipboard: null,
    ...options.bridge,
  });

  const strokes = [];
  const errors = [];
  const host = createGestureHost({
    doc: page.doc,
    win: page.win,
    // W-T41: a test may run the extension's own vocabulary (bindings.js).
    ...(options.trie ? { trie: options.trie } : {}),
    runCommand: (context, tokens, target) => bridge.execute(context, tokens, target),
    now: page.clock.now,
    setTimer: page.clock.setTimer,
    clearTimer: page.clock.clearTimer,
    onStroke: (detail) => strokes.push(detail),
    onError: (scope, error) => errors.push({ scope, error }),
  });
  host.start();

  return { ...page, chromeStub, base, effects, bridge, host, strokes, errors, shown };
}

/**
 * Drive one right-button stroke into the host's own listeners.
 *
 * @param {object} harness the harness
 * @param {object} detail `{ target, from, path, dwellMs, releaseAfterPx }`
 * @returns {void}
 */
function stroke(harness, detail) {
  const { host, clock } = harness;
  const target = detail.target;
  const from = detail.from ?? { x: 400, y: 300 };
  const path = detail.path ?? [];
  const pointerId = detail.pointerId ?? 7;
  const surface = harness.doc.documentElement;

  const press = {
    type: 'pointerdown',
    target,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId,
    clientX: from.x,
    clientY: from.y,
  };
  // Capture on the window runs first, as in a browser (the context guard).
  if (typeof harness.win.dispatch === 'function') harness.win.dispatch(press);
  surface.dispatch(press);

  if (Number.isFinite(detail.dwellMs)) clock.advance(detail.dwellMs);

  for (const step of path) {
    surface.dispatch({
      type: 'pointermove',
      target,
      buttons: 2,
      pointerId,
      clientX: from.x + step.dx,
      clientY: from.y + step.dy,
    });
    if (Number.isFinite(step.waitMs)) clock.advance(step.waitMs);
  }

  const last = path.length === 0 ? { dx: 0, dy: 0 } : path[path.length - 1];
  surface.dispatch({
    type: 'pointerup',
    target,
    button: SECONDARY_BUTTON,
    buttons: 0,
    pointerId,
    clientX: from.x + last.dx,
    clientY: from.y + last.dy,
  });

  return host.getLastCommand();
}

/**
 * @param {object} harness the harness
 * @returns {object} the contextmenu event, after the controller has seen it
 */
function fireContextMenu(harness) {
  let prevented = 0;
  const event = {
    type: 'contextmenu',
    preventDefault() {
      prevented += 1;
    },
    get preventedCount() {
      return prevented;
    },
  };
  harness.doc.dispatch(event);
  return event;
}

/* ------------------------------------------------------------------ *
 * 1. Context resolution on live-page markup (FR-06, A-7)
 * ------------------------------------------------------------------ */

test('a press inside a link resolves to link, by inference and not by a marker', () => {
  const harness = createHarness();
  stroke(harness, { target: harness.nodes.linkSpan });
  assert.equal(harness.host.getResolution().context, 'link');
  assert.equal(harness.host.getResolution().source, 'inferred');
  harness.host.stop();
});

test('a press on a linked image resolves to image — A-7 beats proximity', () => {
  const harness = createHarness();
  stroke(harness, { target: harness.nodes.image });
  // The <img> is *inside* the <a>, so a nearest-marker walk would say link.
  assert.equal(harness.host.getResolution().context, 'image');
  harness.host.stop();
});

test('a press on body text resolves to page', () => {
  const harness = createHarness();
  stroke(harness, { target: harness.nodes.paragraph });
  assert.equal(harness.host.getResolution().context, 'page');
  assert.equal(harness.host.getResolution().source, 'default');
  harness.host.stop();
});

test('a selection at the press point beats the link under it (A-7, highest)', () => {
  const harness = createHarness();
  harness.win.setSelection(
    createSelectionShim('Target article', { left: 380, right: 520, top: 290, bottom: 310 }),
  );
  stroke(harness, { target: harness.nodes.linkSpan, from: { x: 400, y: 300 } });
  assert.equal(harness.host.getResolution().context, 'selection');
  harness.host.stop();
});

test('a selection elsewhere on the page does not hijack a press on a link', () => {
  const harness = createHarness();
  harness.win.setSelection(
    createSelectionShim('Somewhere else', { left: 10, right: 120, top: 10, bottom: 30 }),
  );
  stroke(harness, { target: harness.nodes.linkSpan, from: { x: 400, y: 300 } });
  assert.equal(harness.host.getResolution().context, 'link');
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * 2. Same stroke, different contexts (FR-07, FR-21's own example)
 * ------------------------------------------------------------------ */

test('D on a link opens it in a background tab; D on the page scrolls to bottom', async () => {
  const harness = createHarness();

  const onLink = stroke(harness, {
    target: harness.nodes.linkSpan,
    path: [{ dx: 0, dy: 40 }],
  });
  assert.equal(onLink.commandId, 'open-in-background-tab');
  assert.deepEqual(onLink.tokens, ['D']);

  const onPage = stroke(harness, {
    target: harness.nodes.paragraph,
    path: [{ dx: 0, dy: 40 }],
  });
  assert.equal(onPage.commandId, 'scroll-to-bottom');
  assert.deepEqual(onPage.tokens, ['D']);

  await settle();
  // Only the link one is a privileged cell, so only it reached the worker.
  assert.equal(harness.chromeStub.messages.length, 1);
  assert.equal(harness.chromeStub.messages[0].action, ACTION_BACKGROUND_TAB);
  harness.host.stop();
});

test('an unmatched sequence executes nothing (FR-05)', () => {
  const harness = createHarness();
  // Image context has no R cell at all (SRS §3.2 leaves it blank).
  const result = stroke(harness, {
    target: harness.nodes.image,
    path: [{ dx: 40, dy: 0 }],
  });
  assert.equal(result, null);
  assert.equal(harness.strokes.at(-1).status, 'none');
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * 3. The guide: bloom on dwell, prune on each token (FR-10, FR-11, FR-12)
 * ------------------------------------------------------------------ */

test('the guide blooms after a 250 ms dwell and shows the four link commands', () => {
  const harness = createHarness();
  const surface = harness.doc.documentElement;

  surface.dispatch({
    type: 'pointerdown',
    target: harness.nodes.linkSpan,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId: 3,
    clientX: 400,
    clientY: 300,
  });

  harness.clock.advance(249);
  assert.equal(harness.host.guide.isVisible(), false, '249 ms must not bloom');

  harness.clock.advance(1);
  assert.equal(harness.host.guide.isVisible(), true, '250 ms must bloom');
  assert.equal(harness.host.guide.getEntries().length, 4);
  assert.ok(harness.doc.body.children.includes(harness.host.guide.getLayer()));

  harness.host.stop();
});

test('each emitted token prunes the guide, and release removes the layer', () => {
  const harness = createHarness();
  const surface = harness.doc.documentElement;

  surface.dispatch({
    type: 'pointerdown',
    target: harness.nodes.paragraph,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId: 4,
    clientX: 400,
    clientY: 300,
  });
  harness.clock.advance(250);
  // Page context: six commands (D, U, L, R, D-R, U-R).
  assert.equal(harness.host.guide.getEntries().length, 6);

  surface.dispatch({
    type: 'pointermove',
    target: harness.nodes.paragraph,
    buttons: 2,
    pointerId: 4,
    clientX: 400,
    clientY: 340,
  });
  // FR-12: D leaves scroll-to-bottom and the D,R branch.
  assert.equal(harness.host.pruner.getPrefix().join(''), 'D');
  assert.equal(harness.host.pruner.getStats().updates, 1);
  assert.equal(harness.host.pruner.getEntries().length, 2);

  surface.dispatch({
    type: 'pointerup',
    target: harness.nodes.paragraph,
    button: SECONDARY_BUTTON,
    buttons: 0,
    pointerId: 4,
    clientX: 400,
    clientY: 340,
  });
  assert.equal(harness.host.guide.getLayer(), null, 'the layer is removed, not hidden');
  assert.equal(harness.doc.body.children.length, 1, 'only the article is left on the page');

  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * 4. Native dispatch through the service worker (A-3)
 * ------------------------------------------------------------------ */

test('planNativeAction maps exactly the six privileged cells, and nothing else', () => {
  assert.deepEqual(NATIVE_COMMAND_IDS.slice().sort(), [
    'bookmark-link',
    'close-tab',
    'new-tab',
    'open-in-background-tab',
    'open-in-new-window',
    'save-image',
  ]);

  const info = { url: 'https://example.com/a', text: 'A page' };
  assert.equal(planNativeAction('open-in-background-tab', info).action, ACTION_BACKGROUND_TAB);
  assert.equal(planNativeAction('open-in-new-window', info).action, ACTION_OPEN_WINDOW);
  assert.equal(planNativeAction('bookmark-link', info).title, 'A page');
  assert.equal(planNativeAction('close-tab', {}).action, ACTION_CLOSE_TAB);
  assert.equal(planNativeAction('new-tab', {}).action, ACTION_NEW_TAB);

  // Save image acts on an image's address, not a link's (W-T20).
  assert.equal(planNativeAction('save-image', info), null, 'a link URL is not an image');
  assert.equal(planNativeAction('scroll-to-bottom', info), null);
  assert.equal(planNativeAction(null, info), null);
  // A link with no href has nothing to open, so it is never planned (the
  // bridge then refuses it with a notice — W-T28 — never the testbed's simulation).
  assert.equal(planNativeAction('open-in-background-tab', {}), null);
});

test('each privileged cell reaches the worker with its own action', async () => {
  const cases = [
    { target: 'linkSpan', path: [{ dx: 0, dy: 40 }], action: ACTION_BACKGROUND_TAB },
    { target: 'linkSpan', path: [{ dx: 0, dy: -40 }], action: ACTION_OPEN_WINDOW },
    { target: 'linkSpan', path: [{ dx: 40, dy: 0 }], action: ACTION_BOOKMARK },
    {
      target: 'paragraph',
      path: [
        { dx: 0, dy: 40 },
        { dx: 40, dy: 40 },
      ],
      action: ACTION_CLOSE_TAB,
    },
    {
      target: 'paragraph',
      path: [
        { dx: 0, dy: -40 },
        { dx: 40, dy: -40 },
      ],
      action: ACTION_NEW_TAB,
    },
  ];

  for (const row of cases) {
    const harness = createHarness();
    const result = stroke(harness, { target: harness.nodes[row.target], path: row.path });
    await settle();
    assert.equal(harness.chromeStub.messages.length, 1, `${row.action}: one message`);
    const message = harness.chromeStub.messages[0];
    assert.equal(message.type, MESSAGE_COMMAND);
    assert.equal(message.action, row.action);
    assert.equal(result.kind, 'native', `${row.action}: native, not simulated (A-3)`);
    assert.equal(result.effect.action, row.action);
    // Nothing was simulated in the page for a cell the browser performed.
    assert.equal(harness.base.calls.length, 0);
    harness.host.stop();
  }
});

test('the background-tab request carries the link URL it must open', async () => {
  const harness = createHarness();
  stroke(harness, { target: harness.nodes.linkSpan, path: [{ dx: 0, dy: 40 }] });
  await settle();
  assert.equal(harness.chromeStub.messages[0].url, 'https://example.com/target');
  harness.host.stop();
});


test('open image in tab is opened by the worker, not by window.open', async () => {
  const harness = createHarness();
  const result = stroke(harness, { target: harness.nodes.image, path: [{ dx: 0, dy: -40 }] });
  await settle();
  assert.equal(result.commandId, 'open-image-in-tab');
  assert.equal(harness.chromeStub.messages.length, 1);
  assert.equal(harness.chromeStub.messages[0].action, ACTION_FOREGROUND_TAB);
  assert.equal(harness.chromeStub.messages[0].url, 'https://example.com/photo.png');
  harness.host.stop();
});

test('a worker failure is reported, never thrown at the page', async () => {
  const chromeStub = createChromeStub({
    respond: () => ({ ok: false, error: 'bookmarks permission missing' }),
  });
  const harness = createHarness({ chromeStub });
  const result = stroke(harness, { target: harness.nodes.linkSpan, path: [{ dx: 40, dy: 0 }] });
  await settle();
  assert.equal(result.commandId, 'bookmark-link');
  assert.deepEqual(harness.errors, []);
  harness.host.stop();
});

test('a rejected sendMessage resolves to an error rather than rejecting', async () => {
  const dispatch = createRuntimeDispatch({
    runtime: {
      sendMessage: async () => {
        throw new Error('Receiving end does not exist.');
      },
    },
  });
  const response = await dispatch({ action: ACTION_NEW_TAB });
  assert.equal(response.ok, false);
  assert.match(response.error, /Receiving end/);
});

/* ------------------------------------------------------------------ *
 * 5. FR-02 on a live page — the one that would make the demo unusable
 * ------------------------------------------------------------------ */

test('a right-click of 8 px still opens the page\'s own context menu', () => {
  const harness = createHarness();
  stroke(harness, { target: harness.nodes.linkSpan, path: [{ dx: 5, dy: 6 }] });
  const event = fireContextMenu(harness);
  assert.equal(event.preventedCount, 0, 'the native menu must not be suppressed');
  assert.equal(harness.strokes.at(-1).status, 'unarmed');
  harness.host.stop();
});

test('a right-click held past the dwell still gets its menu (FR-10 amendment)', () => {
  const harness = createHarness();
  stroke(harness, { target: harness.nodes.linkSpan, dwellMs: 400, path: [{ dx: 3, dy: 3 }] });
  const event = fireContextMenu(harness);
  assert.equal(event.preventedCount, 0);
  harness.host.stop();
});

test('a 40 px right-drag suppresses the menu', () => {
  const harness = createHarness();
  stroke(harness, { target: harness.nodes.linkSpan, path: [{ dx: 0, dy: 40 }] });
  const event = fireContextMenu(harness);
  assert.equal(event.preventedCount, 1);
  harness.host.stop();
});

test('the host installs no contextmenu listener of its own', () => {
  const harness = createHarness();
  // Exactly one: the trigger controller's, which is the only gate (FR-02).
  assert.equal(harness.doc.listenerCount('contextmenu'), 1);
  harness.host.stop();
  assert.equal(harness.doc.listenerCount('contextmenu'), 0);
});

/* ------------------------------------------------------------------ *
 * 6. Graceful, on pages we cannot serve (A-10)
 * ------------------------------------------------------------------ */

test('start and stop are idempotent and leave no listeners behind', () => {
  const harness = createHarness();
  const surface = harness.doc.documentElement;
  const before = surface.listenerCount('pointerdown');

  assert.equal(harness.host.start(), true, 'a second start is a no-op that answers true');
  assert.equal(surface.listenerCount('pointerdown'), before);

  harness.host.stop();
  harness.host.stop();
  assert.equal(surface.listenerCount('pointerdown'), 0);
  assert.equal(surface.listenerCount('pointermove'), 0);
  assert.equal(harness.host.isRunning(), false);
});

test('a target that refuses listeners leaves no half-initialised host', () => {
  const page = buildPage();
  const refusing = createElementShim('html');
  refusing.addEventListener = () => {
    throw new Error('this page does not accept listeners');
  };
  const errors = [];
  const host = createGestureHost({
    doc: page.doc,
    win: page.win,
    target: refusing,
    runCommand: () => null,
    now: page.clock.now,
    setTimer: page.clock.setTimer,
    clearTimer: page.clock.clearTimer,
    onError: (scope, error) => errors.push({ scope, error }),
  });

  assert.equal(host.start(), false, 'start answers false rather than throwing');
  assert.equal(host.isRunning(), false);
  assert.equal(host.engine.isAttached(), false);
  assert.equal(page.doc.body.children.length, 1, 'no guide layer was left on the page');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].scope, 'start');
});

test('a host is constructible only over a usable document and executor', () => {
  const page = buildPage();
  assert.throws(() => createGestureHost({ runCommand: () => null }), TypeError);
  assert.throws(() => createGestureHost({ doc: page.doc }), TypeError);
});

test('stopping a host that never started is safe', () => {
  const page = buildPage();
  const host = createGestureHost({
    doc: page.doc,
    win: page.win,
    runCommand: () => null,
    now: page.clock.now,
    setTimer: page.clock.setTimer,
    clearTimer: page.clock.clearTimer,
  });
  assert.doesNotThrow(() => host.stop());
  assert.equal(host.isRunning(), false);
});

/* ------------------------------------------------------------------ *
 * 7. The status surface — loading, success, error
 * ------------------------------------------------------------------ */

test('the status surface shows pending, then success or error', () => {
  const page = buildPage();
  const announcer = createStatusAnnouncer({ doc: page.doc, win: page.win });

  const pending = announcer.announce({ tone: 'pending', title: 'Adding a bookmark' });
  assert.equal(pending.getAttribute('data-prism-status'), 'pending');
  assert.equal(pending.getAttribute('role'), 'status');
  assert.equal(pending.style.pointerEvents, 'none');
  assert.equal(page.clock.pending(), 0, 'a request in flight must not time itself out');

  announcer.announce({ tone: 'success', title: 'Bookmarked', message: 'Target article' });
  assert.equal(pending.getAttribute('data-prism-status'), 'success');
  assert.match(pending.textContent, /Bookmarked — Target article/);
  assert.equal(page.clock.pending(), 1);

  announcer.announce({ tone: 'error', title: 'Bookmark link failed', message: 'no permission' });
  assert.equal(pending.getAttribute('data-prism-status'), 'error');

  announcer.destroy();
  assert.equal(announcer.getElement(), null);
  assert.equal(page.doc.body.children.includes(pending), false);
});

/* ------------------------------------------------------------------ *
 * 8. The manifest matches the code
 * ------------------------------------------------------------------ */

test('the manifest requests exactly the permissions the code spends', () => {
  assert.deepEqual(MANIFEST.permissions, [...MANIFEST_PERMISSIONS]);
  assert.deepEqual(MANIFEST.permissions, ['bookmarks', 'storage', 'downloads', 'scripting', 'sessions']);
  // Spent only by copy image's fetch of the gestured image (W-T20).
  assert.deepEqual(MANIFEST.host_permissions, ['http://*/*', 'https://*/*']);
});

test('every module the content script imports is web-accessible', () => {
  const resources = MANIFEST.web_accessible_resources[0].resources;
  const required = [
    'engine/tokenizer.js',
    'engine/trie.js',
    'engine/trigger-controller.js',
    'engine/context-resolver.js',
    'engine/engine.js',
    'testbed/commands.js',
    'testbed/instrumentation.js',
    'testbed/guide.js',
    'testbed/guide-prune.js',
    'testbed/guide.css',
    'extension/gesture-host.js',
    'extension/commands-bridge.js',
    // W-T39: content.js imports it on its own; without it every page silently
    // ran on the default settings.
    'extension/settings.js',
    // W-T40: gesture-host.js imports it; without it the host never loads.
    'extension/frame-shield.js',
  ];
  for (const file of required) {
    assert.ok(resources.includes(file), `web_accessible_resources is missing ${file}`);
  }
  // Listed individually, never as a wildcard: the exposed surface cannot grow
  // silently when a file is added.
  assert.equal(
    resources.some((entry) => entry.includes('*')),
    false,
  );
});

test('the extension reuses the study modules rather than copying them', () => {
  for (const file of ['src/extension/gesture-host.js', 'src/extension/commands-bridge.js']) {
    const source = readFileSync(resolve(PROJECT_ROOT, file), 'utf8');
    assert.ok(
      /from '\.\.\/(engine|testbed)\//.test(source),
      `${file} must import the engine or the testbed, not restate it`,
    );
  }
});

/* ------------------------------------------------------------------ *
 * 9. The service worker sizes the new window (link U, §3.2, FR-21)
 * ------------------------------------------------------------------ *
 * `chrome.windows.create({ url })` with no dimensions opens Chrome's minimal
 * default — a small box in the corner — which makes the demonstrator's
 * showcase cell look broken. These drive `background.js` itself, through the
 * `onMessage` listener it registers, against a stubbed `chrome` global.
 */

/** The stub the imported worker talks to. Swapped per test. */
let workerChrome = null;

/** The worker's `onMessage` listener, captured when `background.js` loads. */
let workerListener = null;

/**
 * Import the service worker once, behind a `chrome` global that forwards every
 * call to whichever stub the running test installed.
 *
 * @returns {Promise<Function>} the worker's message listener
 */
async function loadWorker() {
  if (workerListener !== null) return workerListener;
  globalThis.chrome = {
    runtime: {
      getManifest: () => ({ name: 'PRISM', version: '0.1.0' }),
      onInstalled: { addListener: () => {} },
      onMessage: {
        addListener: (handler) => {
          workerListener = handler;
        },
      },
    },
    windows: {
      get: (windowId) => workerChrome.windows.get(windowId),
      create: (options) => workerChrome.windows.create(options),
    },
    downloads: {
      download: (options) => workerChrome.downloads.download(options),
      search: (query) => workerChrome.downloads.search(query),
      onChanged: {
        addListener: (handler) => workerChrome.downloads.onChanged.addListener(handler),
        removeListener: (handler) => workerChrome.downloads.onChanged.removeListener(handler),
      },
    },
  };
  await import('../src/extension/background.js');
  return workerListener;
}

/**
 * @param {object} [options] how the stubbed window API behaves
 * @returns {object} the stub, with every `windows.create` argument recorded
 */
function createWorkerChrome({ parentWindow = null, getFails = false, refuseGeometry = false } = {}) {
  const creates = [];
  return {
    creates,
    windows: {
      async get(windowId) {
        if (getFails) throw new Error(`No window with id: ${windowId}.`);
        return { id: windowId, state: 'normal', ...parentWindow };
      },
      async create(options) {
        creates.push(options);
        if (refuseGeometry && options.width !== undefined) {
          throw new Error('Invalid value for bounds. Bounds must be at least 50% within visible screen space.');
        }
        return { id: 900 + creates.length };
      },
    },
  };
}

/**
 * @param {object} message the content script's request
 * @param {object} sender the message sender
 * @returns {Promise<object>} the worker's response
 */
async function askWorker(message, sender) {
  const listener = await loadWorker();
  return new Promise((resolve) => {
    const kept = listener(message, sender, resolve);
    assert.equal(kept, true, 'the worker must keep the channel open for its answer');
  });
}

/**
 * @param {Function} body the assertions to run with warnings suppressed
 * @returns {Promise<void>} resolves once the console is restored
 */
async function quietly(body) {
  const warn = console.warn;
  console.warn = () => {};
  try {
    await body();
  } finally {
    console.warn = warn;
  }
}

test('link U opens a window sized from the window the gesture came from', async () => {
  workerChrome = createWorkerChrome({
    parentWindow: { width: 1512, height: 944, left: 120, top: 64 },
  });
  const response = await askWorker(
    { type: MESSAGE_COMMAND, action: ACTION_OPEN_WINDOW, url: 'https://example.com/target' },
    { tab: { id: 7, windowId: 3, index: 0 } },
  );

  assert.equal(response.ok, true);
  assert.equal(workerChrome.creates.length, 1);
  const options = workerChrome.creates[0];
  assert.equal(options.url, 'https://example.com/target');
  // The operator's own window is the best evidence of a usable size (X-T5).
  assert.equal(options.width, 1512);
  assert.equal(options.height, 944);
  // Offset, so the new window reads as its own window rather than a repaint.
  assert.equal(options.left, 144);
  assert.equal(options.top, 88);
  assert.equal(response.detail.inherited, true);
  assert.deepEqual(response.detail.geometry, { width: 1512, height: 944, left: 144, top: 88 });
});

test('an unusably small parent window is not inherited below the floor', async () => {
  workerChrome = createWorkerChrome({ parentWindow: { width: 320, height: 240, left: 0, top: 0 } });
  const response = await askWorker(
    { type: MESSAGE_COMMAND, action: ACTION_OPEN_WINDOW, url: 'https://example.com/target' },
    { tab: { id: 7, windowId: 3, index: 0 } },
  );

  assert.equal(response.ok, true);
  assert.equal(workerChrome.creates[0].width, 640);
  assert.equal(workerChrome.creates[0].height, 480);
});

test('a window whose geometry cannot be read still opens, at an explicit size', async () => {
  await quietly(async () => {
    // Route 1: the sender's window is gone by the time the worker asks.
    workerChrome = createWorkerChrome({ getFails: true });
    const rejected = await askWorker(
      { type: MESSAGE_COMMAND, action: ACTION_OPEN_WINDOW, url: 'https://example.com/target' },
      { tab: { id: 7, windowId: 3, index: 0 } },
    );
    assert.equal(rejected.ok, true, 'the user asked for a window; they get one');
    assert.equal(workerChrome.creates.length, 1);
    assert.equal(workerChrome.creates[0].width, 1024);
    assert.equal(workerChrome.creates[0].height, 768);
    assert.equal(workerChrome.creates[0].left, undefined, 'no inherited origin to cascade from');
    assert.equal(rejected.detail.inherited, false);

    // Route 2: no `sender.tab` at all, so there is no window to measure.
    workerChrome = createWorkerChrome();
    const tabless = await askWorker(
      { type: MESSAGE_COMMAND, action: ACTION_OPEN_WINDOW, url: 'https://example.com/target' },
      {},
    );
    assert.equal(tabless.ok, true);
    assert.equal(workerChrome.creates[0].width, 1024);
    assert.equal(workerChrome.creates[0].height, 768);
  });
});

test('a refused geometry falls back to a plain create, never to no window', async () => {
  await quietly(async () => {
    workerChrome = createWorkerChrome({
      parentWindow: { width: 1512, height: 944, left: 120, top: 64 },
      refuseGeometry: true,
    });
    const response = await askWorker(
      { type: MESSAGE_COMMAND, action: ACTION_OPEN_WINDOW, url: 'https://example.com/target' },
      { tab: { id: 7, windowId: 3, index: 0 } },
    );

    assert.equal(workerChrome.creates.length, 2, 'the sized attempt, then the plain one');
    assert.equal(workerChrome.creates[0].width, 1512);
    assert.equal(workerChrome.creates[1].width, undefined, 'the fallback carries no geometry');
    assert.equal(workerChrome.creates[1].url, 'https://example.com/target');
    assert.equal(response.ok, true, 'a refused size must not cost the user the window');
    assert.equal(response.detail.geometry, null);
  });
});

/* ------------------------------------------------------------------ *
 * 9. W-T19 — live-site Back/Forward, and the orphaned content script
 * ------------------------------------------------------------------ */

/**
 * The stack wired exactly as `content.js` now wires it: the testbed's real
 * `createDomEffects` as the base, the page's history passed to the extension
 * effects, and the context guard installed on the window.
 *
 * @param {object} [options] `{ runtimeId, sendMessage, navigation, historyLength, onGo, clipboard }`
 * @returns {object} the harness
 */
function createLiveHarness(options = {}) {
  const page = buildPage();
  const eventTarget = createElementShim('#window');
  Object.assign(page.win, {
    addEventListener: eventTarget.addEventListener,
    removeEventListener: eventTarget.removeEventListener,
    dispatch: eventTarget.dispatch,
    listenerCount: eventTarget.listenerCount,
  });
  const historyCalls = [];
  page.win.history = {
    length: options.historyLength ?? 1,
    go(delta) {
      historyCalls.push(delta);
      if (typeof options.onGo === 'function') options.onGo(delta, page.win);
    },
  };

  const messages = [];
  const runtime = {
    id: options.runtimeId === undefined ? 'prism-extension-id' : options.runtimeId,
    async sendMessage(message) {
      messages.push(message);
      if (typeof options.sendMessage === 'function') return options.sendMessage(message);
      return { ok: true, action: message.action };
    },
  };
  const isContextValid = () => typeof runtime.id === 'string' && runtime.id.length > 0;

  const shown = [];
  const surface = createStatusAnnouncer({ doc: page.doc, win: page.win });
  const announcer = {
    announce(detail) {
      shown.push(detail);
      return surface.announce(detail);
    },
    getElement: surface.getElement,
    destroy: surface.destroy,
  };

  let guard = null;
  const dispatch = createRuntimeDispatch({
    runtime,
    isContextValid,
    onInvalidated: () => guard?.invalidate(),
  });
  const base = createDomEffects({ doc: page.doc, win: page.win, openRealPages: true });
  const effects = createExtensionEffects({
    base,
    dispatch,
    announcer,
    history: page.win.history,
    // W-T23: null = no Navigation API, the observed fallback.
    navigation: options.navigation ?? null,
    win: page.win,
    doc: page.doc,
    clipboard: options.clipboard ?? null,
  });
  const runner = createCommandRunner({ effects, getSelectionText: () => '' });
  const bridge = createCommandBridge({
    runner,
    dispatch,
    announcer,
    getSelectionText: () => '',
    ...options.bridge,
  });

  const errors = [];
  const strokes = [];
  const host = createGestureHost({
    doc: page.doc,
    win: page.win,
    runCommand: (context, tokens, target) => {
      if (guard !== null && !guard.check()) return null;
      return bridge.execute(context, tokens, target);
    },
    now: page.clock.now,
    setTimer: page.clock.setTimer,
    clearTimer: page.clock.clearTimer,
    onStroke: (detail) => strokes.push(detail),
    onError: (scope, error) => errors.push({ scope, error }),
  });
  assert.equal(host.start(), true);

  guard = createContextGuard({
    isContextValid,
    announcer,
    teardown: () => {
      host.stop();
      effects.destroy();
    },
  });
  assert.equal(guard.install(page.win), true);

  return {
    ...page,
    runtime,
    messages,
    historyCalls,
    base,
    effects,
    bridge,
    host,
    guard,
    shown,
    surface,
    errors,
    strokes,
  };
}

/**
 * @param {object} harness the live harness
 * @returns {number} every gesture listener still on the page
 */
function gestureListeners(harness) {
  const root = harness.doc.documentElement;
  return (
    root.listenerCount('pointerdown') +
    root.listenerCount('pointermove') +
    root.listenerCount('pointerup') +
    harness.doc.listenerCount('contextmenu') +
    harness.win.listenerCount('pointerdown')
  );
}

/**
 * A Navigation API stub.
 *
 * @param {object} state `{ canGoBack, canGoForward, entries }`
 * @returns {object} the stub
 */
function createNavigationStub({ canGoBack = false, canGoForward = false, entries = 1 } = {}) {
  return {
    canGoBack,
    canGoForward,
    entries: () => Array.from({ length: entries }, (_, index) => ({ index })),
  };
}

/**
 * @param {object} harness the live harness
 * @returns {boolean} whether any success wording for Back/Forward was ever shown
 */
function claimedNavigation(harness) {
  return harness.shown.some((detail) => /^Went (back|forward)/.test(detail.message ?? ''));
}

/**
 * @param {object} harness the live harness
 * @returns {number} navigation-event listeners still on the window
 */
function navigationListeners(harness) {
  return NAVIGATION_EVENTS.reduce((sum, type) => sum + harness.win.listenerCount(type), 0);
}

test('extension Back calls history.go(-1) though the session has no entries', () => {
  const harness = createLiveHarness({ navigation: createNavigationStub({ canGoBack: true, entries: 2 }) });
  // The testbed's guard would refuse: nothing in-session to step over.
  assert.deepEqual(harness.base.historyBudget(), { backBudget: 0, forwardBudget: 0 });

  const back = stroke(harness, { target: harness.nodes.paragraph, path: [{ dx: -40, dy: 0 }] });
  assert.equal(back.commandId, 'back');
  assert.deepEqual(harness.historyCalls, [-1]);
  assert.equal(back.effect.type, 'history');
  assert.equal(back.effect.native, true);
  assert.equal(back.effect.delta, -1);
  assert.equal(back.effect.navigated, true);
  assert.equal('blocked' in back.effect, false, 'a live-site Back is never blocked');
  assert.equal(harness.surface.getElement().textContent, 'Back — Went back one page.');
  harness.host.stop();
});

test('extension Forward calls history.go(+1), native and unblocked', () => {
  const harness = createLiveHarness({ navigation: createNavigationStub({ canGoForward: true, entries: 2 }) });
  const forward = stroke(harness, { target: harness.nodes.paragraph, path: [{ dx: 40, dy: 0 }] });
  assert.equal(forward.commandId, 'forward');
  assert.deepEqual(harness.historyCalls, [1]);
  assert.equal(forward.effect.native, true);
  assert.equal(forward.effect.delta, 1);
  assert.equal(forward.effect.navigated, true);
  assert.equal('blocked' in forward.effect, false);
  // The study's own budget was neither consulted nor changed.
  assert.deepEqual(harness.base.historyBudget(), { backBudget: 0, forwardBudget: 0 });
  assert.equal(harness.surface.getElement().textContent, 'Forward — Went forward one page.');
  harness.host.stop();
});

test('W-T23 canGoForward false: R does not call history.go and says there is nothing ahead', () => {
  const harness = createLiveHarness({ navigation: createNavigationStub({ canGoForward: false, entries: 1 }) });
  const forward = stroke(harness, { target: harness.nodes.paragraph, path: [{ dx: 40, dy: 0 }] });
  assert.equal(forward.commandId, 'forward');
  assert.deepEqual(harness.historyCalls, [], 'history.go is never called');
  assert.equal(forward.effect.ok, true);
  assert.equal(forward.effect.native, true);
  assert.equal(forward.effect.navigated, false);
  assert.equal(harness.surface.getElement().textContent, 'Forward — nothing to go forward to.');
  assert.equal(claimedNavigation(harness), false);
  harness.clock.advance(NAVIGATION_WATCH_MS * 2);
  assert.equal(claimedNavigation(harness), false);
  harness.host.stop();
});

test('W-T23 canGoBack false: Back does not call history.go and says there is nothing behind', () => {
  const harness = createLiveHarness({ navigation: createNavigationStub({ canGoBack: false, entries: 1 }) });
  const back = stroke(harness, { target: harness.nodes.paragraph, path: [{ dx: -40, dy: 0 }] });
  assert.equal(back.commandId, 'back');
  assert.deepEqual(harness.historyCalls, []);
  assert.equal(back.effect.navigated, false);
  assert.equal(harness.surface.getElement().textContent, 'Back — nothing to go back to.');
  assert.equal(claimedNavigation(harness), false);
  harness.host.stop();
});

test('W-T23 canGoBack false with unlisted (cross-origin) entries still tries, and believes only what it sees', async () => {
  // Arrived from another origin: history.length 2, the API lists 1 entry.
  const harness = createLiveHarness({
    historyLength: 2,
    navigation: createNavigationStub({ canGoBack: false, entries: 1 }),
  });
  const back = stroke(harness, { target: harness.nodes.paragraph, path: [{ dx: -40, dy: 0 }] });
  assert.deepEqual(harness.historyCalls, [-1], 'the cross-origin page behind may be reachable');
  assert.equal(back.effect.pending, true);
  assert.equal(claimedNavigation(harness), false);
  harness.win.dispatch({ type: 'beforeunload' });
  assert.deepEqual(await back.effect.done, { navigated: true, via: 'beforeunload' });
  assert.equal(harness.surface.getElement().textContent, 'Back — Went back one page.');
  harness.host.stop();
});

test('W-T23 fallback (no Navigation API): nothing observed means "nothing", never success', async () => {
  const harness = createLiveHarness();
  const forward = stroke(harness, { target: harness.nodes.paragraph, path: [{ dx: 40, dy: 0 }] });
  assert.deepEqual(harness.historyCalls, [1]);
  assert.equal(forward.effect.pending, true);
  assert.equal(harness.surface.getElement().getAttribute('data-prism-status'), 'pending');
  assert.equal(navigationListeners(harness), NAVIGATION_EVENTS.length);

  harness.clock.advance(NAVIGATION_WATCH_MS - 1);
  assert.equal(harness.shown.at(-1).tone, 'pending', 'still watching at 399 ms');
  harness.clock.advance(1);
  assert.deepEqual(await forward.effect.done, { navigated: false, via: null });
  assert.equal(harness.surface.getElement().textContent, 'Forward — nothing to go forward to.');
  assert.equal(claimedNavigation(harness), false);
  assert.equal(navigationListeners(harness), 0, 'the watch removes its listeners');

  // A late event does not rewrite the answer.
  harness.win.dispatch({ type: 'popstate' });
  assert.equal(claimedNavigation(harness), false);
  harness.host.stop();
});

for (const type of NAVIGATION_EVENTS) {
  test(`W-T23 fallback (no Navigation API): an observed ${type} means success`, async () => {
    const harness = createLiveHarness();
    const back = stroke(harness, { target: harness.nodes.paragraph, path: [{ dx: -40, dy: 0 }] });
    assert.deepEqual(harness.historyCalls, [-1]);
    assert.equal(claimedNavigation(harness), false, 'nothing claimed before it is seen');
    harness.clock.advance(NAVIGATION_WATCH_MS - 50);
    harness.win.dispatch({ type });
    assert.deepEqual(await back.effect.done, { navigated: true, via: type });
    assert.equal(harness.surface.getElement().textContent, 'Back — Went back one page.');
    assert.equal(navigationListeners(harness), 0);
    harness.clock.advance(NAVIGATION_WATCH_MS);
    assert.equal(harness.shown.some((detail) => /^nothing/.test(detail.message ?? '')), false);
    harness.host.stop();
  });
}

test('W-T23 fallback: a navigation fired synchronously by history.go is still seen', async () => {
  const harness = createLiveHarness({ onGo: (_delta, win) => win.dispatch({ type: 'popstate' }) });
  const back = stroke(harness, { target: harness.nodes.paragraph, path: [{ dx: -40, dy: 0 }] });
  assert.deepEqual(await back.effect.done, { navigated: true, via: 'popstate' });
  assert.equal(harness.surface.getElement().textContent, 'Back — Went back one page.');
  harness.host.stop();
});

test('W-T23 copy says "Copied" only once the clipboard promise resolves', async () => {
  let release;
  const texts = [];
  const clipboard = {
    writeText(text) {
      texts.push(text);
      return new Promise((resolve) => {
        release = resolve;
      });
    },
  };
  const harness = createLiveHarness({ clipboard });
  const effect = harness.effects.copyText({ text: 'Some copied words', kind: 'selection-text' });
  assert.deepEqual(texts, ['Some copied words']);
  assert.equal(effect.pending, true);
  assert.equal(harness.shown.some((detail) => detail.title === 'Copied'), false, 'not before it resolves');
  release();
  assert.deepEqual(await effect.done, { copied: true });
  assert.equal(harness.surface.getElement().textContent, 'Copied — Some copied words — on the clipboard.');
  harness.host.stop();
});

test('W-T23 a refused clipboard write says "Copy failed" and never "Copied"', async () => {
  const clipboard = { writeText: async () => Promise.reject(new Error('NotAllowedError: not focused')) };
  const harness = createLiveHarness({ clipboard });
  const effect = harness.effects.copyText({ text: 'https://example.com/target', kind: 'link-url' });
  const outcome = await effect.done;
  assert.equal(outcome.copied, false);
  assert.equal(harness.shown.at(-1).title, 'Copy failed');
  assert.equal(harness.shown.some((detail) => detail.title === 'Copied'), false);
  harness.host.stop();
});

test('W-T28 without a history, Back says it did nothing and never reaches the testbed guarded historyGo', () => {
  const base = createRecordingEffects();
  const shown = [];
  const effects = createExtensionEffects({
    base,
    dispatch: async () => ({ ok: true }),
    announcer: { announce: (detail) => shown.push(detail) },
  });
  const effect = effects.historyGo({ delta: -1 });
  // The testbed's guard answers an empty session with a SIMULATED badge.
  assert.deepEqual(base.calls, []);
  assert.equal(effect.ok, false);
  assert.equal(effect.navigated, false);
  assert.equal(textOf(shown.at(-1)), "Back — PRISM can't reach this page's history, so nothing happened.");
});

test('isContextInvalidatedError recognises the Chrome error and nothing else', () => {
  assert.equal(isContextInvalidatedError(new Error('Extension context invalidated.')), true);
  assert.equal(isContextInvalidatedError('Extension context invalidated.'), true);
  assert.equal(isContextInvalidatedError(new Error('Could not establish connection.')), false);
  assert.equal(isContextInvalidatedError(null), false);
});

test('an orphan (runtime.id gone) tears down on the next press, once, and gives the menu back', async () => {
  const harness = createLiveHarness();
  assert.ok(gestureListeners(harness) > 0);
  harness.runtime.id = undefined; // the extension was updated under this page

  const result = stroke(harness, { target: harness.nodes.linkSpan, path: [{ dx: 0, dy: 40 }] });
  assert.equal(result, null, 'the press never reached the host');
  assert.equal(harness.guard.isInvalidated(), true);
  assert.equal(gestureListeners(harness), 0, 'every gesture listener is removed');
  assert.equal(harness.host.isRunning(), false);

  // A 40 px right-drag would normally suppress the menu; the orphan must not.
  assert.equal(fireContextMenu(harness).preventedCount, 0);

  // A further right-drag is not intercepted and says nothing more.
  stroke(harness, { target: harness.nodes.linkSpan, path: [{ dx: 0, dy: 40 }] });
  assert.equal(fireContextMenu(harness).preventedCount, 0);
  await settle();

  assert.deepEqual(harness.shown, [{ ...RELOAD_NOTICE }], 'the friendly notice, exactly once');
  assert.equal(
    harness.surface.getElement().textContent,
    'PRISM was updated — reload this page to keep using gestures',
  );
  assert.equal(harness.messages.length, 0, 'nothing was sent to a dead runtime');
  assert.equal(harness.errors.length, 0);
});

test('sendMessage throwing "Extension context invalidated" shows the friendly notice, not the raw error', async () => {
  const harness = createLiveHarness({
    sendMessage: () => {
      throw new Error('Extension context invalidated.');
    },
  });

  const result = stroke(harness, { target: harness.nodes.linkSpan, path: [{ dx: 0, dy: 40 }] });
  assert.equal(result.commandId, 'open-in-background-tab');
  await settle();

  assert.equal(harness.guard.isInvalidated(), true);
  const texts = harness.shown.map((detail) => `${detail.title} — ${detail.message}`);
  assert.equal(texts.filter((text) => /invalidated/i.test(text)).length, 0, 'no raw error shown');
  assert.equal(texts.filter((text) => text.startsWith('PRISM was updated')).length, 1);
  assert.equal(
    harness.shown.some((detail) => detail.tone === 'error' && / failed$/.test(detail.title)),
    false,
  );

  assert.equal(gestureListeners(harness), 0);
  stroke(harness, { target: harness.nodes.linkSpan, path: [{ dx: 0, dy: 40 }] });
  assert.equal(fireContextMenu(harness).preventedCount, 0, 'the next right-drag is not intercepted');
  await settle();
  assert.equal(harness.messages.length, 1, 'only the first attempt was ever sent');
  assert.equal(harness.errors.length, 0);
});

test('a context that dies mid-stroke is caught before the command dispatches', async () => {
  const harness = createLiveHarness();
  const surface = harness.doc.documentElement;
  const press = {
    type: 'pointerdown',
    target: harness.nodes.linkSpan,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId: 7,
    clientX: 400,
    clientY: 300,
  };
  harness.win.dispatch(press);
  surface.dispatch(press);
  surface.dispatch({ ...press, type: 'pointermove', button: undefined, clientY: 340 });

  harness.runtime.id = undefined; // updated while the button was held
  assert.doesNotThrow(() =>
    surface.dispatch({ ...press, type: 'pointerup', buttons: 0, clientY: 340 }),
  );
  await settle();

  assert.equal(harness.messages.length, 0, 'no command reached the dead runtime');
  assert.deepEqual(harness.shown, [{ ...RELOAD_NOTICE }]);
  assert.equal(gestureListeners(harness), 0);
  assert.equal(harness.errors.length, 0);
});

test('the context guard is idempotent and never throws out of a failing teardown', () => {
  const announced = [];
  const guard = createContextGuard({
    isContextValid: () => {
      throw new Error('Extension context invalidated.');
    },
    teardown: () => {
      throw new Error('teardown failed');
    },
    announcer: { announce: (detail) => announced.push(detail) },
  });
  assert.doesNotThrow(() => guard.check());
  assert.equal(guard.check(), false);
  guard.invalidate();
  assert.equal(announced.length, 1);
  assert.equal(guard.install({ addEventListener() {} }), false, 'an invalidated guard installs nothing');
});

/* ------------------------------------------------------------------ *
 * 10. W-T20 — save image and copy image are real in the extension
 * ------------------------------------------------------------------ *
 * The testbed's save-image (simulated) and copy-image (address copy) are
 * untouched — `tests/commands.test.js` still pins them. These drive the
 * extension's overrides: a real download through `chrome.downloads`, and the
 * picture itself on the clipboard as image/png, with an honest fallback.
 */

/** Eight bytes that stand in for a PNG in transit. */
const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_BASE64 = Buffer.from(PNG_BYTES).toString('base64');

/**
 * A fake async clipboard. `write` resolves each item's promised blob the way
 * a browser does, so a rejected fetch rejects the write.
 *
 * @param {object} [options] `{ refuseWrite, refuseText }`
 * @returns {object} the clipboard, with what it received
 */
function createClipboardStub({ refuseWrite = false, refuseText = false } = {}) {
  const written = [];
  const texts = [];
  return {
    written,
    texts,
    async write(items) {
      for (const item of items) {
        for (const [type, value] of Object.entries(item.data)) {
          const blob = await value;
          written.push({ type, blob });
        }
      }
      if (refuseWrite) {
        written.length = 0;
        throw new Error('NotAllowedError: Document is not focused.');
      }
    },
    async writeText(text) {
      if (refuseText) throw new Error('NotAllowedError: Document is not focused.');
      texts.push(text);
    },
  };
}

/** A `ClipboardItem` stand-in that keeps what it was built with. */
class FakeClipboardItem {
  /** @param {Record<string, Promise<Blob>>} data type -> promised blob */
  constructor(data) {
    this.data = data;
    this.types = Object.keys(data);
  }
}

/**
 * @param {object} [options] clipboard options, plus `rasterise` and `respond`
 * @returns {object} a harness whose bridge can write pictures
 */
function createPictureHarness({ rasterise, respond, ...clipboardOptions } = {}) {
  const clipboard = createClipboardStub(clipboardOptions);
  const chromeStub = createChromeStub(respond === undefined ? {} : { respond });
  const harness = createHarness({
    chromeStub,
    bridge: {
      clipboard,
      ClipboardItem: FakeClipboardItem,
      Blob,
      decodeBase64: atob,
      rasterise:
        rasterise ??
        (async () => {
          throw new Error('local rasteriser not expected in this test');
        }),
    },
  });
  return { ...harness, clipboard };
}

/**
 * @param {object} harness a harness
 * @param {object} element an image-like element to add to the page
 * @returns {object} the element
 */
function addToPage(harness, element) {
  harness.nodes.article.appendChild(element);
  return element;
}

/**
 * @param {object} detail an announcement
 * @returns {string} its visible text
 */
function textOf(detail) {
  return detail.message ? `${detail.title} — ${detail.message}` : detail.title;
}

test('W-T20 sanitiseFileName keeps one safe name and never an empty or reserved one', () => {
  assert.equal(sanitiseFileName('a-photograph.png'), 'a-photograph.png');
  assert.equal(sanitiseFileName('../../etc/passwd'), 'etc-passwd.png');
  assert.equal(sanitiseFileName('a<b>:c|d?.jpg'), 'a-b-c-d-.jpg');
  assert.equal(sanitiseFileName('CON.png'), 'image-CON.png');
  assert.equal(sanitiseFileName(''), 'image.png');
  assert.equal(sanitiseFileName(undefined), 'image.png');
  assert.equal(sanitiseFileName('x'.repeat(300) + '.gif').length, 104);
  assert.equal(sanitiseFileName(sanitiseFileName('..\\a b.svg')), sanitiseFileName('..\\a b.svg'), 'idempotent');
});

test('W-T20 planNativeAction plans save image as a download of the image address', () => {
  const photo = planNativeAction('save-image', {
    src: 'https://example.com/media/photo.JPEG?w=2',
    fileName: 'a-photograph.img',
  });
  assert.equal(photo.action, ACTION_DOWNLOAD);
  assert.equal(photo.url, 'https://example.com/media/photo.JPEG?w=2');
  assert.equal(photo.filename, 'a-photograph.jpg', "the testbed's name, with the real extension");

  const inline = planNativeAction('save-image', {
    src: null,
    markup: '<svg viewBox="0 0 4 4"><rect/></svg>',
    svgNamespace: 'urn:test:svg',
    fileName: 'a-chart.svg',
  });
  assert.match(inline.url, /^data:image\/svg\+xml;charset=utf-8,/);
  assert.match(decodeURIComponent(inline.url), /<svg xmlns="urn:test:svg" viewBox/);
  assert.equal(inline.filename, 'a-chart.svg');

  assert.equal(planNativeAction('save-image', { src: null, markup: null }), null);
});

test('W-T20 image D dispatches a download and reports a real save', async () => {
  const harness = createHarness({
    chromeStub: createChromeStub({
      respond: (message) => ({
        ok: true,
        action: message.action,
        detail: { downloadId: 7, filename: message.filename, url: message.url, state: 'complete' },
      }),
    }),
  });
  const result = stroke(harness, { target: harness.nodes.image, path: [{ dx: 0, dy: 40 }] });
  assert.equal(result.commandId, 'save-image');
  assert.equal(result.kind, 'native');
  assert.equal(result.simulated, false);
  await result.effect.done;

  assert.equal(harness.chromeStub.messages.length, 1);
  const message = harness.chromeStub.messages[0];
  assert.equal(message.action, ACTION_DOWNLOAD);
  assert.equal(message.url, 'https://example.com/photo.png');
  assert.equal(message.filename, 'a-photograph.png');
  assert.equal(harness.base.calls.length, 0, 'nothing simulated in the page');
  assert.equal(textOf(harness.shown.at(-1)), 'Saved image — a-photograph.png in your Downloads folder');
  assert.equal(harness.shown.at(-1).tone, 'success');
  harness.host.stop();
});

test('W-T20 a save the worker could not complete is reported as a failure, not a save', async () => {
  const harness = createHarness({
    chromeStub: createChromeStub({
      respond: (message) => ({
        ok: false,
        action: message.action,
        error: 'the download was interrupted (NETWORK_FAILED)',
      }),
    }),
  });
  const result = stroke(harness, { target: harness.nodes.image, path: [{ dx: 0, dy: 40 }] });
  await result.effect.done;
  const last = harness.shown.at(-1);
  assert.equal(last.tone, 'error');
  assert.equal(textOf(last), 'Save image failed — the download was interrupted (NETWORK_FAILED)');
  assert.equal(harness.shown.some((detail) => /^Saved/.test(detail.title)), false);
  harness.host.stop();
});

/**
 * @param {object} [options] how the stubbed downloads API behaves
 * @returns {object} a worker `chrome` stub with a downloads API
 */
function createDownloadsChrome({ finalState = 'complete', error = null, startFails = false } = {}) {
  const base = createWorkerChrome();
  const downloads = [];
  const listeners = new Set();
  return {
    ...base,
    downloads: {
      calls: downloads,
      listeners,
      async download(options) {
        downloads.push(options);
        if (startFails) throw new Error('Invalid filename');
        return 41;
      },
      async search({ id }) {
        return [{ id, state: finalState, error }];
      },
      onChanged: {
        addListener: (handler) => listeners.add(handler),
        removeListener: (handler) => listeners.delete(handler),
      },
    },
  };
}

test('W-T20 the worker saves with chrome.downloads.download, sanitised, saveAs false', async () => {
  workerChrome = createDownloadsChrome();
  const response = await askWorker(
    {
      type: MESSAGE_COMMAND,
      action: ACTION_DOWNLOAD,
      url: 'https://example.com/photo.png',
      filename: '../../a:photo?.png',
    },
    { tab: { id: 3, windowId: 1, index: 0 } },
  );
  assert.equal(workerChrome.downloads.calls.length, 1);
  const call = workerChrome.downloads.calls[0];
  assert.equal(call.url, 'https://example.com/photo.png');
  assert.equal(call.saveAs, false, 'no Save-As dialog');
  assert.equal(call.filename, 'a-photo-.png', 'the worker re-sanitises what it was sent');
  assert.equal(response.ok, true);
  assert.equal(response.detail.state, 'complete');
  assert.equal(workerChrome.downloads.listeners.size, 0, 'the change listener is removed once it ends');
});

test('W-T20 an interrupted download answers ok: false', async () => {
  workerChrome = createDownloadsChrome({ finalState: 'interrupted', error: 'NETWORK_FAILED' });
  const response = await askWorker(
    { type: MESSAGE_COMMAND, action: ACTION_DOWNLOAD, url: 'https://example.com/p.png', filename: 'p.png' },
    { tab: { id: 3 } },
  );
  assert.equal(response.ok, false);
  assert.match(response.error, /NETWORK_FAILED/);
});

test('W-T20 the worker refuses to save a page-only blob: address', async () => {
  workerChrome = createDownloadsChrome();
  const response = await askWorker(
    { type: MESSAGE_COMMAND, action: ACTION_DOWNLOAD, url: 'blob:https://example.com/1234', filename: 'x.png' },
    { tab: { id: 3 } },
  );
  assert.equal(response.ok, false);
  assert.match(response.error, /blob:/);
  assert.equal(workerChrome.downloads.calls.length, 0);
});

/**
 * Run `body` with the worker's image globals stubbed, then restore them.
 *
 * @param {object} stubs `{ fetch, createImageBitmap, OffscreenCanvas }`
 * @param {Function} body the test body
 * @returns {Promise<void>} resolves when restored
 */
async function withWorkerImageGlobals(stubs, body) {
  const saved = {};
  for (const [name, value] of Object.entries(stubs)) {
    saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  try {
    await body();
  } finally {
    for (const [name, descriptor] of Object.entries(saved)) {
      if (descriptor === undefined) delete globalThis[name];
      else Object.defineProperty(globalThis, name, descriptor);
    }
  }
}

/** @returns {object} image-pipeline stubs that record what they were asked */
function createImagePipeline({ contentType = 'image/jpeg', status = 200 } = {}) {
  const log = { fetches: [], drawn: 0, encodedAs: null };
  return {
    log,
    fetch: async (url, init) => {
      log.fetches.push({ url, init });
      return {
        ok: status >= 200 && status < 300,
        status,
        headers: { get: () => contentType },
        blob: async () => new Blob([Uint8Array.from([1, 2, 3])], { type: contentType }),
      };
    },
    createImageBitmap: async () => ({ width: 3, height: 2, close() {} }),
    OffscreenCanvas: class {
      /** @param {number} width w @param {number} height h */
      constructor(width, height) {
        this.width = width;
        this.height = height;
      }

      /** @returns {object} a 2D context stub */
      getContext() {
        return {
          drawImage: () => {
            log.drawn += 1;
          },
        };
      }

      /** @param {{type: string}} options encode options @returns {Promise<Blob>} the PNG */
      async convertToBlob(options) {
        log.encodedAs = options.type;
        return new Blob([PNG_BYTES], { type: options.type });
      }
    },
  };
}

test('W-T20 the worker fetches the gestured image and returns it re-encoded as PNG', async () => {
  const pipeline = createImagePipeline();
  await withWorkerImageGlobals(pipeline, async () => {
    const response = await askWorker(
      { type: MESSAGE_COMMAND, action: ACTION_IMAGE_PNG, url: 'https://cdn.example.com/cat.jpg' },
      { tab: { id: 3 } },
    );
    assert.equal(response.ok, true);
    assert.equal(response.detail.mediaType, 'image/png');
    assert.equal(response.detail.base64, PNG_BASE64);
    assert.deepEqual([response.detail.width, response.detail.height], [3, 2]);
  });
  assert.equal(pipeline.log.fetches.length, 1, 'exactly one request');
  assert.equal(pipeline.log.fetches[0].url, 'https://cdn.example.com/cat.jpg');
  assert.equal(pipeline.log.fetches[0].init.credentials, 'omit', 'no cookies are sent');
  assert.equal(pipeline.log.drawn, 1);
  assert.equal(pipeline.log.encodedAs, 'image/png');
});

test('W-T20 a non-image response is refused rather than put on the clipboard', async () => {
  const pipeline = createImagePipeline({ contentType: 'text/html' });
  await withWorkerImageGlobals(pipeline, async () => {
    await quietly(async () => {
      const response = await askWorker(
        { type: MESSAGE_COMMAND, action: ACTION_IMAGE_PNG, url: 'https://example.com/login' },
        { tab: { id: 3 } },
      );
      assert.equal(response.ok, false);
      assert.match(response.error, /not an image/);
    });
  });
  assert.equal(pipeline.log.drawn, 0);
});

test('W-T20 the worker never fetches a blob: address, and says why', async () => {
  const pipeline = createImagePipeline();
  await withWorkerImageGlobals(pipeline, async () => {
    const response = await askWorker(
      { type: MESSAGE_COMMAND, action: ACTION_IMAGE_PNG, url: 'blob:https://example.com/abcd' },
      { tab: { id: 3 } },
    );
    assert.equal(response.ok, false);
    assert.match(response.error, /blob:/);
  });
  assert.equal(pipeline.log.fetches.length, 0);
});

test('W-T20 image L puts the picture on the clipboard as image/png', async () => {
  const harness = createPictureHarness({
    respond: (message) => ({
      ok: true,
      action: message.action,
      detail: { mediaType: 'image/png', base64: PNG_BASE64, width: 3, height: 2 },
    }),
  });
  const result = stroke(harness, { target: harness.nodes.image, path: [{ dx: -40, dy: 0 }] });
  assert.equal(result.commandId, 'copy-image');
  assert.equal(result.kind, 'native');
  assert.equal(result.effect.mediaType, 'image/png');
  const outcome = await result.effect.done;

  assert.equal(outcome.outcome, 'picture');
  assert.equal(harness.chromeStub.messages.length, 1);
  assert.equal(harness.chromeStub.messages[0].action, ACTION_IMAGE_PNG);
  assert.equal(harness.chromeStub.messages[0].url, 'https://example.com/photo.png');
  assert.equal(harness.clipboard.written.length, 1);
  assert.equal(harness.clipboard.written[0].type, 'image/png');
  assert.equal(harness.clipboard.written[0].blob.type, 'image/png');
  assert.deepEqual(new Uint8Array(await harness.clipboard.written[0].blob.arrayBuffer()), PNG_BYTES);
  assert.deepEqual(harness.clipboard.texts, [], 'no address was copied');
  assert.equal(harness.base.calls.length, 0, "the testbed's address copy did not run");
  assert.equal(textOf(harness.shown.at(-1)), 'Copied the picture — A photograph (PNG)');
  harness.host.stop();
});

test('W-T20 a fetch failure falls back to the address, and says so', async () => {
  const harness = createPictureHarness({
    respond: (message) => ({ ok: false, action: message.action, error: 'Failed to fetch' }),
  });
  const result = stroke(harness, { target: harness.nodes.image, path: [{ dx: -40, dy: 0 }] });
  const outcome = await result.effect.done;

  assert.equal(outcome.outcome, 'address');
  assert.equal(harness.clipboard.written.length, 0, 'no picture was written');
  assert.deepEqual(harness.clipboard.texts, ['https://example.com/photo.png']);
  const last = harness.shown.at(-1);
  assert.equal(
    textOf(last),
    'Copied the image address — this site blocked copying the picture (Failed to fetch)',
  );
  assert.equal(harness.shown.some((detail) => detail.title === 'Copied the picture'), false);
  harness.host.stop();
});

test('W-T20 a clipboard that refuses the picture falls back to the address, and says so', async () => {
  const harness = createPictureHarness({
    refuseWrite: true,
    respond: (message) => ({
      ok: true,
      action: message.action,
      detail: { mediaType: 'image/png', base64: PNG_BASE64 },
    }),
  });
  const result = stroke(harness, { target: harness.nodes.image, path: [{ dx: -40, dy: 0 }] });
  const outcome = await result.effect.done;
  assert.equal(outcome.outcome, 'address');
  assert.deepEqual(harness.clipboard.texts, ['https://example.com/photo.png']);
  assert.match(
    textOf(harness.shown.at(-1)),
    /^Copied the image address — the browser refused to put the picture on the clipboard \(NotAllowedError/,
  );
  harness.host.stop();
});

test('W-T20 when even the address is refused, nothing is claimed', async () => {
  const harness = createPictureHarness({
    refuseWrite: true,
    refuseText: true,
    respond: (message) => ({ ok: false, action: message.action, error: 'Failed to fetch' }),
  });
  const result = stroke(harness, { target: harness.nodes.image, path: [{ dx: -40, dy: 0 }] });
  const outcome = await result.effect.done;
  assert.equal(outcome.outcome, 'failed');
  const last = harness.shown.at(-1);
  assert.equal(last.tone, 'error');
  assert.match(textOf(last), /^Copy image failed — nothing was copied/);
  assert.equal(harness.shown.some((detail) => /^Copied/.test(detail.title)), false);
  harness.host.stop();
});

test('W-T20 a blob: image the worker cannot reach falls back gracefully', async () => {
  // The real worker answers: the blob: address belongs to the page.
  const listener = await loadWorker();
  const harness = createPictureHarness({
    rasterise: async () => {
      throw new Error('the image could not be decoded');
    },
    respond: (message) =>
      new Promise((resolveResponse) => {
        listener(message, { tab: { id: 3 } }, resolveResponse);
      }),
  });
  const blobImage = addToPage(harness, harness.doc.createElement('img'));
  blobImage.src = 'blob:https://example.com/5f0c';
  blobImage.setAttribute('src', 'blob:https://example.com/5f0c');
  blobImage.setAttribute('alt', 'A generated chart');

  const result = stroke(harness, { target: blobImage, path: [{ dx: -40, dy: 0 }] });
  const outcome = await result.effect.done;
  assert.equal(outcome.outcome, 'address');
  assert.deepEqual(harness.clipboard.texts, ['blob:https://example.com/5f0c']);
  assert.equal(harness.chromeStub.messages.length, 1, 'the local attempt failed, so the worker was asked');
  assert.match(textOf(harness.shown.at(-1)), /^Copied the image address — this site blocked copying the picture \(.*blob:/);
  assert.deepEqual(harness.errors, []);
  harness.host.stop();
});

test('W-T20 a data: image is rasterised locally, with no request at all', async () => {
  const sources = [];
  const harness = createPictureHarness({
    rasterise: async (source) => {
      sources.push(source);
      return new Blob([PNG_BYTES], { type: 'image/png' });
    },
  });
  const dataImage = addToPage(harness, harness.doc.createElement('img'));
  dataImage.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  dataImage.setAttribute('src', dataImage.src);
  dataImage.setAttribute('alt', 'A pixel');

  const result = stroke(harness, { target: dataImage, path: [{ dx: -40, dy: 0 }] });
  const outcome = await result.effect.done;
  assert.equal(outcome.outcome, 'picture');
  assert.deepEqual(sources, ['data:image/gif;base64,R0lGODlhAQABAAAAACw=']);
  assert.equal(harness.chromeStub.messages.length, 0, 'no worker round trip, no fetch');
  assert.equal(harness.clipboard.written[0].type, 'image/png');
  harness.host.stop();
});

test('W-T20 an inline SVG figure is rasterised locally from its own markup', async () => {
  const sources = [];
  const harness = createPictureHarness({
    rasterise: async (source) => {
      sources.push(source);
      return new Blob([PNG_BYTES], { type: 'image/png' });
    },
  });
  const figure = addToPage(harness, harness.doc.createElement('svg'));
  figure.namespaceURI = 'urn:test:svg';
  figure.outerHTML = '<svg viewBox="0 0 10 10" aria-label="A chart"><circle r="4"/></svg>';
  figure.setAttribute('aria-label', 'A chart');

  const result = stroke(harness, { target: figure, path: [{ dx: -40, dy: 0 }] });
  assert.equal(result.commandId, 'copy-image');
  const outcome = await result.effect.done;
  assert.equal(outcome.outcome, 'picture');
  assert.equal(sources.length, 1);
  assert.match(sources[0], /^data:image\/svg\+xml;charset=utf-8,/);
  assert.match(decodeURIComponent(sources[0]), /,<svg xmlns="urn:test:svg" viewBox/);
  assert.equal(harness.chromeStub.messages.length, 0, 'inline markup needs no request');
  harness.host.stop();
});

test('W-T20 an inline SVG that will not rasterise falls back to its markup, and says so', async () => {
  const harness = createPictureHarness({
    rasterise: async () => {
      throw new Error('the image could not be decoded');
    },
  });
  const figure = addToPage(harness, harness.doc.createElement('svg'));
  figure.outerHTML = '<svg viewBox="0 0 10 10"><circle r="4"/></svg>';
  figure.setAttribute('aria-label', 'A chart');
  const result = stroke(harness, { target: figure, path: [{ dx: -40, dy: 0 }] });
  const outcome = await result.effect.done;
  assert.equal(outcome.outcome, 'markup');
  assert.deepEqual(harness.clipboard.texts, ['<svg viewBox="0 0 10 10"><circle r="4"/></svg>']);
  assert.equal(harness.shown.at(-1).title, 'Copied the SVG markup');
  harness.host.stop();
});

test('W-T20 without a picture-capable clipboard, copy image keeps the testbed address copy', async () => {
  const harness = createHarness();
  const result = stroke(harness, { target: harness.nodes.image, path: [{ dx: -40, dy: 0 }] });
  await settle();
  assert.equal(result.commandId, 'copy-image');
  assert.equal(harness.chromeStub.messages.length, 0);
  assert.equal(harness.base.calls.at(-1).method, 'copyText');
  assert.equal(harness.base.calls.at(-1).payload.kind, 'image-url');
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * W-T21. Every plate stays inside the viewport, and the origin stays put
 * ------------------------------------------------------------------ *
 * The rects here are computed by the test itself from the inline styles the
 * renderer and the host wrote, using the renderer's nominal plate box — the
 * same box a browser without layout, or this shim, has. The browser path
 * (`getBoundingClientRect`) is driven directly further down.
 */

const EDGE = PLATE_EDGE_MARGIN_PX;

/**
 * @param {object} element a shim element
 * @returns {object[]} every plate beneath it, in paint order
 */
function platesIn(element) {
  const found = [];
  for (const child of element.children) {
    if (child.className.split(/\s+/).includes('prism-guide__plate')) found.push(child);
    else found.push(...platesIn(child));
  }
  return found;
}

/**
 * @param {object} layer the guide layer
 * @param {object} plate one of its plates
 * @returns {{left: number, top: number, right: number, bottom: number}} its client rect
 */
function plateRect(layer, plate) {
  const [, tx, ty] = /translate\((-?[\d.]+)%, (-?[\d.]+)%\)/.exec(plate.style.transform);
  const width = GUIDE_GEOMETRY.plateWidthPx;
  const height = GUIDE_GEOMETRY.plateHeightPx;
  const left =
    parseFloat(layer.style.left) + parseFloat(plate.style.left) + (Number(tx) / 100) * width;
  const top =
    parseFloat(layer.style.top) + parseFloat(plate.style.top) + (Number(ty) / 100) * height;
  return { left, top, right: left + width, bottom: top + height };
}

/**
 * @param {object} element a shim element
 * @returns {object} its class, inline style, data attributes, text and children
 */
function serialise(element) {
  return {
    className: element.className,
    style: { ...element.style },
    attrs: [
      'data-prism-command',
      'data-prism-path',
      'data-prism-tokens',
      ATTR_PLATE_NUDGE,
      ATTR_ARM_FIT,
    ].map(
      (name) => element.getAttribute(name),
    ),
    text: element.textContent,
    children: element.children.map(serialise),
  };
}

/**
 * Press on body text at `at`, hold for the dwell, and return the bloomed layer.
 *
 * @param {object} harness the harness
 * @param {{x: number, y: number}} at the press point
 * @returns {object} the layer
 */
function bloomAt(harness, at) {
  harness.doc.documentElement.dispatch({
    type: 'pointerdown',
    target: harness.nodes.paragraph,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId: 21,
    clientX: at.x,
    clientY: at.y,
  });
  harness.clock.advance(250);
  assert.equal(harness.host.guide.isVisible(), true, 'the guide must bloom');
  return harness.host.guide.getLayer();
}

/**
 * @param {object} harness the harness
 * @param {object} layer the layer
 * @param {string} where for the message
 * @returns {void}
 */
function assertAllInside(harness, layer, where) {
  const { innerWidth: width, innerHeight: height } = harness.win;
  const plates = platesIn(layer);
  assert.ok(plates.length > 0, `${where}: no plates drawn`);
  for (const plate of plates) {
    const rect = plateRect(layer, plate);
    const name = `${where} ${plate.children[0]?.textContent}`;
    assert.ok(rect.left >= EDGE - 1e-9, `${name}: left ${rect.left}`);
    assert.ok(rect.top >= EDGE - 1e-9, `${name}: top ${rect.top}`);
    assert.ok(rect.right <= width - EDGE + 1e-9, `${name}: right ${rect.right}`);
    assert.ok(rect.bottom <= height - EDGE + 1e-9, `${name}: bottom ${rect.bottom}`);
  }
  // Nudged plates avoid every other plate where the viewport leaves room.
  const rects = plates.map((plate) => ({ plate, rect: plateRect(layer, plate) }));
  for (const a of rects) {
    const fitted = a.plate.parentNode?.getAttribute(ATTR_ARM_FIT) !== null;
    if (a.plate.getAttribute(ATTR_PLATE_NUDGE) === null && !fitted) continue;
    for (const b of rects) {
      if (a === b) continue;
      const apart =
        a.rect.right <= b.rect.left ||
        b.rect.right <= a.rect.left ||
        a.rect.bottom <= b.rect.top ||
        b.rect.bottom <= a.rect.top;
      assert.ok(apart, `${where}: a nudged or fitted plate overlaps another`);
    }
  }
}

for (const [edge, at] of [
  ['top (the stackoverflow report, 90 px down)', { x: 400, y: 90 }],
  ['bottom', { x: 700, y: 880 }],
  ['left', { x: 20, y: 450 }],
  ['right', { x: 1425, y: 450 }],
  ['top-left corner', { x: 12, y: 12 }],
]) {
  test(`W-T21 origin near the ${edge}: every plate is inside the viewport, the origin unmoved`, () => {
    const harness = createHarness();
    const layer = bloomAt(harness, at);
    assert.equal(layer.style.left, `${at.x}px`, 'the origin marker must stay at the press point');
    assert.equal(layer.style.top, `${at.y}px`, 'the origin marker must stay at the press point');
    assert.equal(harness.host.guide.getEntries().length, 6, 'no plate may be hidden');
    assert.equal(platesIn(layer).length, 6);
    assertAllInside(harness, layer, edge);
    assert.ok(
      platesIn(layer).some(
        (plate) =>
          plate.getAttribute(ATTR_PLATE_NUDGE) !== null ||
          plate.parentNode.getAttribute(ATTR_ARM_FIT) !== null,
      ),
      'this press needs at least one nudge or arm fit',
    );
    assert.deepEqual(harness.errors, []);
    harness.host.stop();
  });
}

test('W-T21 the reported case: U and U,R are fully on screen 90 px below the top', () => {
  const harness = createHarness();
  const layer = bloomAt(harness, { x: 400, y: 90 });
  for (const path of ['U', 'U,R']) {
    const entry = layer.children.find((node) => node.getAttribute('data-prism-path') === path);
    const rect = plateRect(layer, platesIn(entry)[0]);
    assert.ok(rect.top >= EDGE, `${path} plate top ${rect.top}`);
  }
  harness.host.stop();
});

test('W-T21 a mid-screen guide is byte-identical to what the renderer painted', () => {
  const harness = createHarness();
  const layer = bloomAt(harness, { x: 720, y: 450 });
  // The unmodified guide: the renderer's own model, painted into a fresh layer
  // by the study's own paint path.
  const reference = harness.doc.createElement('div');
  paintInto(harness.doc, reference, harness.host.guide.getModel());
  assert.deepEqual(layer.children.map(serialise), reference.children.map(serialise));
  assert.equal(
    platesIn(layer).every((plate) => plate.getAttribute(ATTR_PLATE_NUDGE) === null),
    true,
  );
  assert.equal(layer.style.left, '720px');
  assert.equal(layer.style.top, '450px');
  harness.host.stop();
});

test('W-T21 after a prune the surviving plates are re-checked and kept inside', () => {
  const harness = createHarness();
  const at = { x: 400, y: 90 };
  const layer = bloomAt(harness, at);
  // Up 40 px: the U token. Left are U (scroll to top) and U,R (new tab), which
  // the prune repaints fresh at the layout's spots — above the top edge.
  harness.doc.documentElement.dispatch({
    type: 'pointermove',
    target: harness.nodes.paragraph,
    buttons: 2,
    pointerId: 21,
    clientX: at.x,
    clientY: at.y - 40,
  });
  assert.equal(harness.host.pruner.getPrefix().join(','), 'U');
  assert.equal(harness.host.guide.getLayer(), layer, 'one layer per stroke');
  assert.equal(platesIn(layer).length, 2);

  // Proof the fit acted on the repaint: the pruner's own model puts a plate outside.
  const raw = harness.doc.createElement('div');
  raw.style.left = layer.style.left;
  raw.style.top = layer.style.top;
  paintInto(harness.doc, raw, harness.host.pruner.getModel());
  assert.ok(platesIn(raw).some((plate) => plateRect(raw, plate).top < EDGE));

  assertAllInside(harness, layer, 'after U');
  assert.equal(layer.style.left, `${at.x}px`);
  assert.equal(layer.style.top, `${at.y}px`);
  harness.host.stop();
});

test('W-T21 a scrolled page is fitted in client coordinates, exactly as an unscrolled one', () => {
  const plain = createHarness();
  const scrolled = createHarness();
  scrolled.win.scrollX = 300;
  scrolled.win.scrollY = 4_000;
  scrolled.win.pageYOffset = 4_000;
  const a = bloomAt(plain, { x: 400, y: 90 });
  const b = bloomAt(scrolled, { x: 400, y: 90 });
  assert.deepEqual(b.children.map(serialise), a.children.map(serialise));
  assertAllInside(scrolled, b, 'scrolled');
  plain.host.stop();
  scrolled.host.stop();
});

/**
 * A layer whose plates report browser rects, as a laid-out page would.
 *
 * @param {object[]} rects one `{left, top, width, height}` per plate
 * @returns {{layer: object, plates: object[]}} the fixture
 */
function measuredLayer(rects) {
  const doc = createDocumentShim();
  const layer = doc.createElement('div');
  layer.style.left = '100px';
  layer.style.top = '100px';
  const plates = rects.map((rect) => {
    const entry = doc.createElement('div');
    layer.appendChild(entry);
    const plate = doc.createElement('div');
    plate.className = 'prism-guide__plate';
    plate.style.left = '0px';
    plate.style.top = '0px';
    plate.style.transform = 'translate(0%, -100%)';
    // Live: the rect follows the inline left/top the host writes.
    plate.getBoundingClientRect = () => ({
      left: rect.left + parseFloat(plate.style.left),
      top: rect.top + parseFloat(plate.style.top),
      width: rect.width,
      height: rect.height,
    });
    entry.appendChild(plate);
    return plate;
  });
  return { layer, plates };
}

test('W-T21 the browser rect is what decides, and the nudge is the smallest translation', () => {
  const { layer, plates } = measuredLayer([
    { left: -40, top: 300, width: 150, height: 40 }, // off the left edge
    { left: 600, top: -25, width: 150, height: 40 }, // off the top edge
    { left: 800, top: 700, width: 150, height: 40 }, // clear of every edge
  ]);
  const summary = fitGuideToViewport(layer, { width: 1000, height: 800 });
  assert.deepEqual(summary, { moved: 2, collisions: 0, fitted: 0, fallbacks: 0 });
  assert.equal(plates[0].getAttribute(ATTR_PLATE_NUDGE), '48,0');
  assert.equal(plates[0].style.left, '48px');
  assert.equal(plates[1].getAttribute(ATTR_PLATE_NUDGE), '0,33');
  assert.equal(plates[1].style.top, '33px');
  assert.equal(plates[2].getAttribute(ATTR_PLATE_NUDGE), null);
  assert.equal(plates[2].style.left, '0px');
  assert.equal(layer.style.left, '100px');
  // Right and bottom edges.
  const far = measuredLayer([{ left: 950, top: 780, width: 150, height: 40 }]);
  fitGuideToViewport(far.layer, { width: 1000, height: 800 });
  const rect = far.plates[0].getBoundingClientRect();
  assert.equal(rect.left + rect.width, 1000 - EDGE);
  assert.equal(rect.top + rect.height, 800 - EDGE);
  // Running it again changes nothing: the fit is idempotent.
  assert.deepEqual(fitGuideToViewport(far.layer, { width: 1000, height: 800 }), {
    moved: 0,
    collisions: 0,
    fitted: 0,
    fallbacks: 0,
  });
});

test('W-T21 two plates nudged onto the same spot are separated, not stacked', () => {
  const { layer, plates } = measuredLayer([
    { left: 300, top: -100, width: 150, height: 40 },
    { left: 320, top: -80, width: 150, height: 40 },
  ]);
  fitGuideToViewport(layer, { width: 1000, height: 800 });
  const [a, b] = plates.map((plate) => plate.getBoundingClientRect());
  const apart =
    a.left + a.width <= b.left ||
    b.left + b.width <= a.left ||
    a.top + a.height <= b.top ||
    b.top + b.height <= a.top;
  assert.ok(apart, 'the two nudged plates overlap');
  for (const rect of [a, b]) assert.ok(rect.top >= EDGE);
});

test('W-T21 a viewport too small to separate them reports the collision and hides nothing', () => {
  const { layer, plates } = measuredLayer([
    { left: -50, top: -50, width: 150, height: 40 },
    { left: -60, top: -40, width: 150, height: 40 },
    { left: -70, top: -30, width: 150, height: 40 },
  ]);
  const summary = fitGuideToViewport(layer, { width: 170, height: 70 });
  assert.equal(summary.moved, 3);
  assert.ok(summary.collisions > 0);
  for (const plate of plates) {
    const rect = plate.getBoundingClientRect();
    assert.ok(rect.left >= EDGE && rect.top >= EDGE);
    assert.ok(rect.left + rect.width <= 170 - EDGE && rect.top + rect.height <= 70 - EDGE);
  }
});

/* ------------------------------------------------------------------ *
 * W-T22. An arm that leaves the viewport is shortened along its own
 * direction(s), and its plate is re-attached at the new tip
 * ------------------------------------------------------------------ *
 * The arm is read back off the painted stems (one `prism-guide__stem` per
 * token of `data-prism-path`, positioned by guide.js `rectOf`). "Attached as
 * the unmodified guide attaches it" is checked against the renderer itself:
 * the plate-to-tip offset and transform of the same entry in a mid-screen
 * bloom, which the fit never touches.
 */

/**
 * @param {object} layer the layer
 * @param {string} path the entry's `data-prism-path`
 * @returns {object} the entry
 */
function entryOf(layer, path) {
  const entry = layer.children.find((node) => node.getAttribute('data-prism-path') === path);
  assert.ok(entry, `no entry ${path}`);
  return entry;
}

/**
 * The drawn legs of an entry, layer-local, read from the stems' inline styles.
 *
 * @param {object} entry the entry
 * @returns {object[]} `{ token, start, end, length, vertical }` per leg
 */
function drawnLegs(entry) {
  const tokens = entry.getAttribute('data-prism-path').split(',');
  const stems = entry.children.filter((child) => child.className === 'prism-guide__stem');
  assert.equal(stems.length, tokens.length);
  return stems.map((stem, index) => {
    const left = parseFloat(stem.style.left);
    const top = parseFloat(stem.style.top);
    const width = parseFloat(stem.style.width);
    const height = parseFloat(stem.style.height);
    const token = tokens[index];
    const vertical = token === 'U' || token === 'D';
    // The stroke's thickness is the short side; the leg runs along the long one.
    assert.equal(vertical ? width : height, GUIDE_GEOMETRY.stemPx, `${token} keeps its orientation`);
    if (vertical) {
      const x = left + width / 2;
      const [from, to] = token === 'U' ? [top + height, top] : [top, top + height];
      return { token, vertical, length: height, start: { x, y: from }, end: { x, y: to } };
    }
    const y = top + height / 2;
    const [from, to] = token === 'L' ? [left + width, left] : [left, left + width];
    return { token, vertical, length: width, start: { x: from, y }, end: { x: to, y } };
  });
}

/**
 * @param {object} entry the entry
 * @returns {{dx: number, dy: number, transform: string}} its plate relative to its tip
 */
function plateToTip(entry) {
  const legs = drawnLegs(entry);
  const tip = legs[legs.length - 1].end;
  const plate = platesIn(entry)[0];
  return {
    dx: parseFloat(plate.style.left) - tip.x,
    dy: parseFloat(plate.style.top) - tip.y,
    transform: plate.style.transform,
  };
}

/**
 * The renderer's own, unmodified attachment of an entry: a bloom (mid-screen
 * by default) where the fit leaves that entry untouched.
 *
 * @param {string} path the entry's path
 * @param {{x: number, y: number}} [at] the press point
 * @returns {{legs: object[], attach: object}} its legs and plate-to-tip offset
 */
function referenceOf(path, at = { x: 720, y: 450 }) {
  const harness = createHarness();
  const layer = bloomAt(harness, at);
  const entry = entryOf(layer, path);
  assert.equal(entry.getAttribute(ATTR_ARM_FIT), null, 'the reference is never fitted');
  assert.equal(platesIn(entry)[0].getAttribute(ATTR_PLATE_NUDGE), null, 'nor nudged');
  const result = { legs: drawnLegs(entry), attach: plateToTip(entry) };
  harness.host.stop();
  return result;
}

/**
 * @param {object} harness the harness
 * @param {object} layer the layer
 * @param {{x: number, y: number}} point a layer-local point
 * @param {string} name for the message
 * @returns {void}
 */
function assertPointInside(harness, layer, point, name) {
  const x = parseFloat(layer.style.left) + point.x;
  const y = parseFloat(layer.style.top) + point.y;
  assert.ok(x >= EDGE - 1e-9 && x <= harness.win.innerWidth - EDGE + 1e-9, `${name}: x ${x}`);
  assert.ok(y >= EDGE - 1e-9 && y <= harness.win.innerHeight - EDGE + 1e-9, `${name}: y ${y}`);
}

for (const [edge, at, path, expected] of [
  // U (W-T41 rule B, its stem carries U,R): start 48 px above the origin; its
  // plate sits 32 px beyond the tip and grows 52 px on, so the tip may reach
  // 8 + 52 + 32 = 92 px: 190 - 48 - 92 = 50 px of leg — still clear of the
  // U,R elbow at R1. (Nearer 150 px no leg fits beyond the tip and it is
  // mirrored instead — collision avoidance, tested below.)
  ['top', { x: 400, y: 190 }, 'U', 50],
  // D (rule B, beside D,R): the plate sits 32 px below the tip and grows 52 px
  // down: 900 - 8 - 52 - 32 - (710 + 48) = 50.
  ['bottom', { x: 700, y: 710 }, 'D', 50],
  // L: the plate grows 200 px left of the tip: 300 - 48 - (8 + 200) = 44.
  ['left', { x: 300, y: 450 }, 'L', 44],
  // R: the plate grows 200 px right of the tip: 1440 - 8 - 200 - 1188 = 44.
  ['right', { x: 1140, y: 450 }, 'R', 44],
]) {
  test(`W-T22 origin near the ${edge}: the ${path} arm is shortened and its plate sits at its tip`, () => {
    const reference = referenceOf(path);
    const harness = createHarness();
    const layer = bloomAt(harness, at);
    const entry = entryOf(layer, path);
    const [leg] = drawnLegs(entry);

    // Same direction, same start, shorter, never below one token.
    assert.equal(leg.token, path);
    assert.deepEqual(leg.start, reference.legs[0].start, 'the arm still starts at the dead zone');
    assert.equal(leg.length, expected);
    assert.ok(leg.length >= ARM_MIN_LEG_PX && leg.length < reference.legs[0].length);
    assert.equal(entry.getAttribute(ATTR_ARM_FIT), String(expected));

    // The endpoint is inside, and the plate hangs off it exactly as the
    // renderer hangs it off an unmodified tip.
    assertPointInside(harness, layer, leg.end, `${path} tip`);
    assert.deepEqual(plateToTip(entry), reference.attach);
    assert.equal(platesIn(entry)[0].getAttribute(ATTR_PLATE_NUDGE), null, 'fitted, not nudged');
    assertAllInside(harness, layer, edge);

    // The origin never moves.
    assert.equal(layer.style.left, `${at.x}px`);
    assert.equal(layer.style.top, `${at.y}px`);
    assert.deepEqual(harness.errors, []);
    harness.host.stop();
  });
}

test('W-T22 U,R near the top: the vertical leg shortens, the corner and plate translate with it', () => {
  const reference = referenceOf('U,R');
  // W-T41 rule A: the plate continues the R elbow, centred on its line.
  assert.deepEqual(reference.attach, {
    dx: GUIDE_GEOMETRY.plateOffsetPx,
    dy: 0,
    transform: 'translate(0%, -50%)',
  });
  const harness = createHarness();
  const at = { x: 400, y: 120 };
  const layer = bloomAt(harness, at);
  const entry = entryOf(layer, 'U,R');
  const [up, right] = drawnLegs(entry);
  const [refUp, refRight] = reference.legs;

  // The vertical leg: same start, pointing up, shortened so the plate, centred
  // on the elbow line, has its top on the 8 px margin: the corner may come up
  // to 8 + 52 / 2 = 34 px, so 120 - 48 - 34 = 38.
  assert.equal(up.token, 'U');
  assert.equal(right.token, 'R');
  assert.deepEqual(up.start, refUp.start);
  assert.equal(up.length, 38);
  assert.equal(at.y + up.end.y, EDGE + GUIDE_GEOMETRY.plateHeightPx / 2, 'the plate top sits on the margin');
  const shift = refUp.length - up.length;
  assert.equal(shift, 34);

  // The horizontal leg keeps its direction and length, moved by the same 28 px.
  assert.equal(right.length, refRight.length);
  assert.deepEqual(right.start, { x: refRight.start.x, y: refRight.start.y + shift });
  assert.deepEqual(right.end, { x: refRight.end.x, y: refRight.end.y + shift });

  // Joined: the corner is the start of the next leg, the plate is at the tip.
  assert.deepEqual(up.end, right.start);
  assert.deepEqual(plateToTip(entry), reference.attach);
  assert.equal(entry.getAttribute(ATTR_ARM_FIT), '38,72');
  assertPointInside(harness, layer, right.end, 'U,R tip');
  assertAllInside(harness, layer, 'U,R top');
  harness.host.stop();
});

test('W-T22 D,R near the bottom: the vertical leg shortens, the corner and plate translate with it', () => {
  // W-T41 rule A: beyond the R elbow's end, centred on its line — and 710 px
  // down that still fits as drawn, so nothing is mirrored any more.
  const reference = referenceOf('D,R', { x: 700, y: 710 });
  assert.deepEqual(reference.attach, {
    dx: GUIDE_GEOMETRY.plateOffsetPx,
    dy: 0,
    transform: 'translate(0%, -50%)',
  });
  const harness = createHarness();
  // 750 px down, the full D leg would put the corner at 870, and the plate
  // hangs 26 px below it: the corner may reach 900 - 8 - 26 = 866, so
  // 866 - 750 - 48 = 68 px of D. (Much lower, the plate would rise into R's
  // plate below the R stem, and it falls back to the clamp instead.)
  const at = { x: 700, y: 750 };
  const layer = bloomAt(harness, at);
  const entry = entryOf(layer, 'D,R');
  const [down, right] = drawnLegs(entry);
  assert.equal(down.token, 'D');
  assert.deepEqual(down.start, reference.legs[0].start);
  assert.equal(down.length, 68);
  const shift = reference.legs[0].length - down.length;
  assert.equal(right.token, 'R');
  assert.equal(right.length, reference.legs[1].length, 'the later leg keeps its length');
  assert.deepEqual(right.start, {
    x: reference.legs[1].start.x,
    y: reference.legs[1].start.y - shift,
  });
  assert.deepEqual(down.end, right.start);
  assert.deepEqual(plateToTip(entry), reference.attach);
  assert.equal(entry.getAttribute(ATTR_ARM_FIT), '68,72');
  for (const leg of [down, right]) assertPointInside(harness, layer, leg.end, `D,R ${leg.token}`);
  assertAllInside(harness, layer, 'D,R bottom');
  harness.host.stop();
});

test('W-T22 the stackoverflow case (90 px down): U,R is fitted; U falls back with its arm on screen', () => {
  const harness = createHarness();
  const layer = bloomAt(harness, { x: 400, y: 90 });
  const joined = entryOf(layer, 'U,R');
  const [up, right] = drawnLegs(joined);
  assert.equal(up.length, ARM_MIN_LEG_PX, '90 - 48 - 8 = 34: exactly one token');
  assert.deepEqual(up.end, right.start);
  assert.equal(platesIn(joined)[0].getAttribute(ATTR_PLATE_NUDGE), null);

  // U's plate grows 52 px past its tip, and 90 px leaves no room for that even
  // at the minimum leg, so the plate is clamped (W-T21) — but the arm itself
  // is shortened to end on screen rather than running off the top.
  const single = entryOf(layer, 'U');
  const [leg] = drawnLegs(single);
  assert.equal(leg.length, ARM_MIN_LEG_PX);
  assertPointInside(harness, layer, leg.end, 'U tip');
  assert.notEqual(platesIn(single)[0].getAttribute(ATTR_PLATE_NUDGE), null);
  assertAllInside(harness, layer, 'stackoverflow');
  assert.equal(harness.host.guide.getEntries().length, 6, 'no plate may be hidden');
  harness.host.stop();
});

test('W-T22 a mid-screen guide is untouched: no arm fit, byte-identical to the renderer', () => {
  const harness = createHarness();
  const layer = bloomAt(harness, { x: 720, y: 450 });
  const reference = harness.doc.createElement('div');
  paintInto(harness.doc, reference, harness.host.guide.getModel());
  assert.deepEqual(layer.children.map(serialise), reference.children.map(serialise));
  assert.ok(layer.children.every((entry) => entry.getAttribute(ATTR_ARM_FIT) === null));
  harness.host.stop();
});

test('W-T22 after a prune the remaining arms and plates are re-fitted', () => {
  const harness = createHarness();
  const at = { x: 1180, y: 450 };
  const layer = bloomAt(harness, at);
  // Up 40 px: the U token. U,R's R leg now hangs off the trail's end, and the
  // pruner repaints it at full length — past the right edge with its plate.
  harness.doc.documentElement.dispatch({
    type: 'pointermove',
    target: harness.nodes.paragraph,
    buttons: 2,
    pointerId: 21,
    clientX: at.x,
    clientY: at.y - 40,
  });
  assert.equal(harness.host.pruner.getPrefix().join(','), 'U');
  assert.equal(harness.host.guide.getLayer(), layer, 'one layer per stroke');

  const raw = harness.doc.createElement('div');
  raw.style.left = layer.style.left;
  raw.style.top = layer.style.top;
  paintInto(harness.doc, raw, harness.host.pruner.getModel());
  const [rawLeg] = drawnLegs(entryOf(raw, 'R'));
  assert.equal(rawLeg.length, GUIDE_GEOMETRY.segmentPx, 'the repaint draws it at full length');

  const entry = entryOf(layer, 'R');
  const [leg] = drawnLegs(entry);
  assert.equal(leg.token, 'R');
  assert.deepEqual(leg.start, rawLeg.start, 'it still hangs off the trail');
  // 1440 - 8 - 200 - 1180 = 52.
  assert.equal(leg.length, 52);
  assert.equal(entry.getAttribute(ATTR_ARM_FIT), '52');
  const attach = plateToTip(entry);
  assert.equal(attach.dx, 0);
  assert.equal(Math.abs(attach.dy), GUIDE_GEOMETRY.plateOffsetPx);
  assertPointInside(harness, layer, leg.end, 'R tip after prune');
  assertAllInside(harness, layer, 'after U');
  assert.equal(layer.style.left, `${at.x}px`);
  assert.equal(layer.style.top, `${at.y}px`);
  harness.host.stop();
});

test('W-T22 fitting is idempotent: a second pass rewrites nothing', () => {
  const harness = createHarness();
  const layer = bloomAt(harness, { x: 400, y: 150 });
  assert.ok(layer.children.some((entry) => entry.getAttribute(ATTR_ARM_FIT) !== null));
  // At 150 px U cannot sit beyond its tip (W-T41 rule B) at any leg, so it is
  // mirrored; its clockwise spot would touch U,R's plate by 2 px, so the fit
  // takes the counter-clockwise side rather than overlap.
  assert.deepEqual(plateToTip(entryOf(layer, 'U')), {
    dx: -GUIDE_GEOMETRY.plateOffsetPx,
    dy: 0,
    transform: 'translate(-100%, -100%)',
  });
  const before = layer.children.map(serialise);
  const summary = fitGuideToViewport(layer, { width: 1440, height: 900 });
  assert.equal(summary.fitted, 0);
  assert.deepEqual(layer.children.map(serialise), before);
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * W-T41. The fit uses the renderer's plate rules A, B and C
 * ------------------------------------------------------------------ *
 * The extension's page context has eight commands: the study's six plus
 * D,L (reopen closed tab) and U,L (new incognito window), so both U and D
 * carry an elbow on each side. Rects are the renderer's nominal 200 x 52.
 */

/** @returns {object} a harness on the extension's own vocabulary (W-T36) */
function createExtensionHarness() {
  return createHarness({ trie: createBindingLayer([]).trie });
}

/**
 * @param {object} layer the layer
 * @param {object} entry one of its entries
 * @returns {object[]} its stems' client rects
 */
function stemRectsIn(layer, entry) {
  const x = parseFloat(layer.style.left);
  const y = parseFloat(layer.style.top);
  return entry.children
    .filter((child) => child.className === 'prism-guide__stem')
    .map((stem) => {
      const left = x + parseFloat(stem.style.left);
      const top = y + parseFloat(stem.style.top);
      return {
        left,
        top,
        right: left + parseFloat(stem.style.width),
        bottom: top + parseFloat(stem.style.height),
      };
    });
}

/**
 * @param {object} a a rect
 * @param {object} b a rect
 * @returns {boolean} whether they share any area
 */
function rectsOverlap(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * @param {object} layer the layer
 * @returns {Map<string, object>} every plate's client rect by its entry's tokens
 */
function platesByTokens(layer) {
  return new Map(
    layer.children
      .filter((node) => node.getAttribute('data-prism-tokens') !== null)
      .map((node) => [node.getAttribute('data-prism-tokens'), plateRect(layer, platesIn(node)[0])]),
  );
}

test('W-T41 (2) extension page (8 commands): symmetric, and no plate overlaps another plate or a stem', () => {
  const harness = createExtensionHarness();
  const at = { x: 720, y: 450 };
  const layer = bloomAt(harness, at);
  assert.equal(platesIn(layer).length, 8);
  assert.ok(
    platesIn(layer).every(
      (plate) =>
        plate.getAttribute(ATTR_PLATE_NUDGE) === null &&
        plate.parentNode.getAttribute(ATTR_ARM_FIT) === null,
    ),
    'mid-screen, the fit touches nothing',
  );
  const rects = platesByTokens(layer);
  assert.deepEqual([...rects.keys()].sort(), ['D', 'D,L', 'D,R', 'L', 'R', 'U', 'U,L', 'U,R']);
  const local = (rect) => ({
    left: rect.left - at.x,
    top: rect.top - at.y,
    right: rect.right - at.x,
    bottom: rect.bottom - at.y,
  });
  const mirrorX = (rect) => ({ left: -rect.right, top: rect.top, right: -rect.left, bottom: rect.bottom });
  const mirrorY = (rect) => ({ left: rect.left, top: -rect.bottom, right: rect.right, bottom: -rect.top });
  const rotate = (rect) => mirrorX(mirrorY(rect));

  // Rule B: U and D centred on the vertical axis, and each other's reflection.
  for (const stem of ['U', 'D']) assert.deepEqual(local(rects.get(stem)), mirrorX(local(rects.get(stem))));
  assert.deepEqual(local(rects.get('U')), mirrorY(local(rects.get('D'))));
  // Rule A: each elbow plate is the other side's reflection.
  assert.deepEqual(local(rects.get('U,L')), mirrorX(local(rects.get('U,R'))));
  assert.deepEqual(local(rects.get('D,L')), mirrorX(local(rects.get('D,R'))));
  assert.deepEqual(local(rects.get('U,R')), mirrorY(local(rects.get('D,R'))));
  // Rule C: L and R keep the pinwheel, which is symmetric under a half-turn.
  assert.deepEqual(local(rects.get('L')), rotate(local(rects.get('R'))));
  // So is the whole guide.
  const all = [...rects.values()].map(local);
  for (const rect of all) {
    assert.ok(
      all.some((other) => JSON.stringify(other) === JSON.stringify(rotate(rect))),
      `no plate answers ${JSON.stringify(rect)} under a half-turn`,
    );
  }

  // No plate overlaps another plate, or any stem of any entry.
  const stems = layer.children
    .filter((node) => node.getAttribute('data-prism-tokens') !== null)
    .flatMap((node) => stemRectsIn(layer, node));
  assert.equal(stems.length, 12, 'four single stems and four two-leg elbows');
  for (const [tokens, rect] of rects) {
    for (const [other, otherRect] of rects) {
      if (other !== tokens) assert.equal(rectsOverlap(rect, otherRect), false, `${tokens} overlaps ${other}`);
    }
    for (const stem of stems) assert.equal(rectsOverlap(rect, stem), false, `${tokens} overlaps a stem`);
  }
  harness.host.stop();
});

test('W-T41 (2) extension link: U, which now carries U,L, sits centred above its stem', () => {
  const harness = createExtensionHarness();
  harness.doc.documentElement.dispatch({
    type: 'pointerdown',
    target: harness.nodes.link,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId: 21,
    clientX: 720,
    clientY: 450,
  });
  harness.clock.advance(250);
  const layer = harness.host.guide.getLayer();
  assert.equal(layer.getAttribute('data-prism-context'), 'link');
  const rects = platesByTokens(layer);
  const up = rects.get('U');
  assert.equal((up.left + up.right) / 2, 720, 'centred on the U axis');
  assert.ok(up.bottom <= 450 - GUIDE_GEOMETRY.armPx, 'beyond R1');
  assert.ok(rects.get('U,L').right <= up.left, 'and not beside its elbow');
  harness.host.stop();
});

test('W-T41 (4) prune after D: the D,R plate keeps its place on screen through the repaint and fit', () => {
  for (const make of [createHarness, createExtensionHarness]) {
    const harness = make();
    const at = { x: 720, y: 450 };
    const layer = bloomAt(harness, at);
    const before = platesByTokens(layer).get('D,R');
    harness.doc.documentElement.dispatch({
      type: 'pointermove',
      target: harness.nodes.paragraph,
      buttons: 2,
      pointerId: 21,
      clientX: at.x,
      clientY: at.y + 40,
    });
    assert.equal(harness.host.pruner.getPrefix().join(','), 'D');
    assert.equal(harness.host.guide.getLayer(), layer, 'one layer per stroke');
    const after = platesByTokens(layer);
    assert.deepEqual(after.get('D,R'), before, 'D,R did not move');
    assert.equal(entryOf(layer, 'R').getAttribute('data-prism-tokens'), 'D,R', 'it lost the consumed token');
    harness.host.stop();
  }
});

for (const [name, make, count] of [
  ['study', createHarness, 6],
  ['extension', createExtensionHarness, 8],
]) {
  for (const [edge, at] of [
    ['top', { x: 640, y: 20 }],
    ['bottom', { x: 640, y: 700 }],
    ['left', { x: 20, y: 360 }],
    ['right', { x: 1260, y: 360 }],
    ['top-left', { x: 20, y: 20 }],
    ['bottom-right', { x: 1260, y: 700 }],
    ['top, 150 px down', { x: 640, y: 150 }],
    ['left, 150 px in', { x: 150, y: 360 }],
  ]) {
    test(`W-T41 (5) 1280 x 720, ${name} page, press near the ${edge}: every plate inside`, () => {
      const harness = make();
      harness.win.innerWidth = 1280;
      harness.win.innerHeight = 720;
      const layer = bloomAt(harness, at);
      assert.equal(layer.style.left, `${at.x}px`, 'the origin stays at the press point');
      assert.equal(layer.style.top, `${at.y}px`);
      assert.equal(platesIn(layer).length, count, 'no plate may be hidden');
      assertAllInside(harness, layer, `${name} ${edge}`);
      assert.deepEqual(harness.errors, []);
      harness.host.stop();
    });
  }
}

test('W-T41 a shortened rule B arm re-attaches its plate beyond the new tip, clear of its elbows', () => {
  const harness = createExtensionHarness();
  harness.win.innerWidth = 1280;
  harness.win.innerHeight = 720;
  // 190 px down, U's plate (32 px beyond the tip, 52 px tall) fits once its
  // leg is 50 px; the elbows still end at R1, 34 px below the plate.
  const at = { x: 640, y: 190 };
  const layer = bloomAt(harness, at);
  const entry = entryOf(layer, 'U');
  const [leg] = drawnLegs(entry);
  assert.equal(leg.length, 50);
  assert.deepEqual(plateToTip(entry), {
    dx: 0,
    dy: -GUIDE_GEOMETRY.plateOffsetPx,
    transform: 'translate(-50%, -100%)',
  });
  const plate = plateRect(layer, platesIn(entry)[0]);
  for (const elbow of ['U,L', 'U,R']) {
    for (const stem of stemRectsIn(layer, entryOf(layer, elbow))) {
      assert.equal(rectsOverlap(plate, stem), false, `U's plate is clear of ${elbow}`);
    }
  }
  assertAllInside(harness, layer, 'U fitted');
  // And the fit is idempotent with the new rules too.
  const before = layer.children.map(serialise);
  assert.equal(fitGuideToViewport(layer, { width: 1280, height: 720 }).fitted, 0);
  assert.deepEqual(layer.children.map(serialise), before);
  harness.host.stop();
});

test('W-T41 a shortened rule A elbow keeps its plate beyond its end; a rule C arm keeps the pinwheel', () => {
  const harness = createExtensionHarness();
  harness.win.innerWidth = 1280;
  harness.win.innerHeight = 720;
  // 980 px across, D,R's and U,R's plates would end at 980 + 304 > 1272:
  // the R elbow shortens to 60 px and the plate stays beyond it, centred on
  // its line. R's own plate, 200 px right of its tip, needs a 44 px leg.
  const at = { x: 980, y: 360 };
  const layer = bloomAt(harness, at);
  for (const path of ['U,R', 'D,R']) {
    const entry = entryOf(layer, path);
    const [, right] = drawnLegs(entry);
    assert.equal(right.length, 60, `${path}'s elbow is shortened`);
    assert.deepEqual(plateToTip(entry), {
      dx: GUIDE_GEOMETRY.plateOffsetPx,
      dy: 0,
      transform: 'translate(0%, -50%)',
    });
  }
  // R has no elbow of its own (rule C): shortened, it keeps the pinwheel.
  const r = entryOf(layer, 'R');
  assert.equal(drawnLegs(r)[0].length, 44);
  assert.deepEqual(plateToTip(r), { dx: 0, dy: GUIDE_GEOMETRY.plateOffsetPx, transform: 'translate(0%, 0%)' });
  assertAllInside(harness, layer, 'right elbows');
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * 11. W-T28 — nothing is ever simulated on a live page
 * ------------------------------------------------------------------ *
 * The published build showed "SIMULATED · Open in background tab ·
 * Unsubscribe would open in a tab behind this one" on Gmail: a `role="link"`
 * with no href planned to null and fell through to the testbed's simulation.
 * These pin the two halves of the fix: a "link" with no usable address is
 * latched as the page at press, so its guide offers commands that can run;
 * and behind that, no command on any target can reach a SIMULATED badge.
 */

/** The page's own URL: what a browser reflects `href=""` and `src=""` as. */
const PAGE_URL = 'https://example.com/inbox';

/** One drawn path per stroke shape in the §3.2 vocabulary. */
const SHAPE_PATHS = Object.freeze({
  D: [{ dx: 0, dy: 40 }],
  U: [{ dx: 0, dy: -40 }],
  L: [{ dx: -40, dy: 0 }],
  R: [{ dx: 40, dy: 0 }],
  'D,R': [
    { dx: 0, dy: 40 },
    { dx: 40, dy: 40 },
  ],
  'U,R': [
    { dx: 0, dy: -40 },
    { dx: 40, dy: -40 },
  ],
});

/** @param {string} context a context @returns {string[]} its command ids, table order */
function commandIdsOf(context) {
  return COMMANDS.filter((command) => command.context === context).map((command) => command.id);
}

/**
 * @param {string} id a command id
 * @returns {string[]} its tokens
 */
function tokensOf(id) {
  return [...COMMANDS.find((command) => command.id === id).tokens];
}

/**
 * @param {object} harness a harness
 * @param {string} tag the tag
 * @param {object} [spec] `{ attributes, properties, text, parent }`
 * @returns {object} the element, appended to the article (or to `parent`)
 */
function addElement(harness, tag, { attributes = {}, properties = {}, text = '', parent = null } = {}) {
  const element = harness.doc.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  Object.assign(element, properties);
  if (text) element.textContent = text;
  (parent ?? harness.nodes.article).appendChild(element);
  return element;
}

/**
 * The live-site shapes the fix is about, shaped as a browser reflects them:
 * `a.href` is the resolved URL, so `href=""` reads as the page itself.
 *
 * @param {object} harness a harness
 * @returns {Record<string, object>} the fixtures
 */
function addLiveFixtures(harness) {
  const f = {};
  const link = (resolved, href, text) =>
    addElement(harness, 'a', { attributes: { href }, properties: { href: resolved }, text });
  // Gmail's Unsubscribe, and an inbox row whose text sits in a child span.
  f.roleLink = addElement(harness, 'span', {
    attributes: { role: 'link', tabindex: '0' },
    text: 'Unsubscribe',
  });
  f.row = addElement(harness, 'div', { attributes: { role: 'link' } });
  f.rowText = addElement(harness, 'span', { text: 'Weekly digest: 3 new items', parent: f.row });
  f.anchorNoHref = addElement(harness, 'a', { properties: { href: '' }, text: 'Placeholder' });
  f.emptyHref = link(PAGE_URL, '', 'Reload');
  f.hashHref = link(`${PAGE_URL}#`, '#', 'Menu');
  f.jsHref = link('javascript:void(0)', 'javascript:void(0)', 'Archive');
  f.mailto = link('mailto:help@example.com', 'mailto:help@example.com', 'Email us');
  f.tel = link('tel:+15550100', 'tel:+15550100', 'Call us');
  f.dataHref = link('data:text/plain,hi', 'data:text/plain,hi', 'Download notes');
  // A role="link" inside a real link: the real link's address is used.
  f.wrapped = link('https://example.com/story', 'https://example.com/story', '');
  f.wrappedRole = addElement(harness, 'span', {
    attributes: { role: 'link' },
    text: 'Read the story',
    parent: f.wrapped,
  });
  // Images with nothing to act on, and an inline SVG that has its markup.
  f.emptySrc = addElement(harness, 'img', {
    attributes: { src: '', alt: 'Avatar' },
    properties: { src: PAGE_URL, currentSrc: '' },
  });
  f.roleImg = addElement(harness, 'div', {
    attributes: { role: 'img', 'aria-label': 'Company logo' },
    properties: { outerHTML: '<div role="img" aria-label="Company logo"></div>' },
  });
  f.svg = addElement(harness, 'svg', {
    attributes: { 'aria-label': 'A chart' },
    properties: { outerHTML: '<svg viewBox="0 0 10 10" aria-label="A chart"><circle r="4"/></svg>' },
  });
  return f;
}

/**
 * Record, as it happens, every sign of a simulation on the page: the testbed
 * banner's SIMULATED badge made visible, its `data-prism-effect="simulated"`,
 * and any text saying "simulated" or "would" (the testbed's simulated wording,
 * and its "(simulated)" curtain). Elements created from now on are watched.
 *
 * @param {object} doc the document shim
 * @returns {string[]} what was seen; empty is the pass
 */
function watchForSimulation(doc) {
  const seen = [];
  const create = doc.createElement;
  doc.createElement = (tag) => {
    const element = create(tag);
    let text = '';
    Object.defineProperty(element, 'textContent', {
      configurable: true,
      get: () => text,
      set(value) {
        text = String(value);
        // The badge's own label is written once, hidden; showing it is the fault.
        if (text !== 'SIMULATED' && /simulat|\bwould\b/i.test(text)) seen.push(`text: ${text}`);
      },
    });
    element.style = new Proxy(
      {},
      {
        set(styles, property, value) {
          styles[property] = value;
          if (property === 'display' && value !== 'none' && text === 'SIMULATED') {
            seen.push('the SIMULATED badge was shown');
          }
          return true;
        },
      },
    );
    const setAttribute = element.setAttribute;
    element.setAttribute = (name, value) => {
      if (name === 'data-prism-effect' && String(value) === 'simulated') {
        seen.push('data-prism-effect="simulated"');
      }
      setAttribute(name, value);
    };
    return element;
  };
  return seen;
}

/**
 * Spy on the three base effects that can show the SIMULATED badge. The
 * extension must never call them.
 *
 * @param {object} base the testbed effects adapter
 * @returns {string[]} the calls made
 */
function spyOnSimulatingEffects(base) {
  const calls = [];
  for (const name of ['simulate', 'historyGo', 'openTab']) {
    const original = base[name];
    base[name] = (...args) => {
      calls.push(name);
      return original.apply(base, args);
    };
  }
  return calls;
}

/**
 * Press, dwell 250 ms, read the bloomed guide, then draw and release.
 *
 * @param {object} harness a harness
 * @param {object} target the press target
 * @param {Array<{dx: number, dy: number}>} path the drawn path
 * @returns {{entries: string[], resolution: object, latched: string | null, result: object | null}}
 */
function pressDwellAndDraw(harness, target, path) {
  const surface = harness.doc.documentElement;
  const press = {
    type: 'pointerdown',
    target,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId: 9,
    clientX: 400,
    clientY: 300,
  };
  surface.dispatch(press);
  const resolution = harness.host.getResolution();
  const latched = harness.host.engine.getStrokeContext();
  harness.clock.advance(250);
  const entries = harness.host.guide.getEntries().map((entry) => entry.command);
  for (const step of path) {
    surface.dispatch({
      ...press,
      type: 'pointermove',
      button: undefined,
      clientX: 400 + step.dx,
      clientY: 300 + step.dy,
    });
  }
  const last = path.at(-1);
  surface.dispatch({
    ...press,
    type: 'pointerup',
    buttons: 0,
    clientX: 400 + last.dx,
    clientY: 300 + last.dy,
  });
  return { entries, resolution, latched, result: harness.host.getLastCommand() };
}

test('W-T28 classifyHref: javascript:, empty and bare # are no address; mailto:, tel:, ftp: are usable', () => {
  assert.equal(classifyHref(null).kind, ADDRESS_NONE);
  assert.equal(classifyHref('').kind, ADDRESS_NONE);
  assert.equal(classifyHref('   ', PAGE_URL).kind, ADDRESS_NONE, 'the attribute, not the reflected URL');
  assert.equal(classifyHref('#', `${PAGE_URL}#`).kind, ADDRESS_NONE);
  assert.equal(classifyHref('javascript:void(0)').kind, ADDRESS_SCRIPT);
  assert.equal(classifyHref(' JavaScript:alert(1)').kind, ADDRESS_SCRIPT);
  assert.equal(classifyHref('java\tscript:alert(1)').kind, ADDRESS_SCRIPT, 'the URL parser strips the tab');
  assert.equal(classifyHref('javascript:void(0)').url, null, 'a script URL is never handed on');
  assert.equal(classifyHref('https://example.com/a').kind, ADDRESS_WEB);
  assert.equal(classifyHref('http://example.com/a').kind, ADDRESS_WEB);
  assert.equal(classifyHref('#section', `${PAGE_URL}#section`).kind, ADDRESS_WEB, 'a real fragment link');
  assert.equal(classifyHref('/story', null, PAGE_URL).url, 'https://example.com/story');
  assert.equal(classifyHref('mailto:help@example.com').kind, ADDRESS_MAIL);
  assert.equal(classifyHref('tel:+15550100').kind, ADDRESS_PHONE);
  assert.equal(classifyHref('ftp://files.example.com/a').kind, ADDRESS_FTP);
  assert.equal(classifyHref('data:text/plain,hi').kind, ADDRESS_OTHER);
  assert.equal(classifyHref('blob:https://example.com/1').kind, ADDRESS_OTHER);
  assert.equal(classifyHref('/story').kind, ADDRESS_NONE, 'a relative href with no base has no address');
});

test('W-T28 a role="link" with no href is the page: six page commands in the guide, and D scrolls', async () => {
  const harness = createHarness();
  const f = addLiveFixtures(harness);
  const root = makeScrollable(harness.doc.documentElement, { scrollHeight: 3000, clientHeight: 900 });
  harness.doc.scrollingElement = root;
  const { entries, resolution, latched, result } = pressDwellAndDraw(harness, f.roleLink, SHAPE_PATHS.D);

  assert.equal(resolution.context, 'page');
  assert.equal(resolution.source, 'default');
  assert.deepEqual(
    { from: resolution.override.from, reason: resolution.override.reason },
    { from: 'link', reason: ADDRESS_NONE },
  );
  assert.equal(resolution.override.element, f.roleLink, 'the resolver said link; the host overrode it');
  assert.equal(latched, 'page', 'the context latched at press is the overridden one (FR-06)');
  assert.deepEqual(entries.slice().sort(), commandIdsOf('page').sort(), 'the guide offers the six page commands');
  assert.equal(entries.some((id) => LINK_COMMAND_IDS.includes(id)), false, 'and no link command');

  assert.equal(result.commandId, 'scroll-to-bottom', 'the command runs in the overridden context');
  assert.equal(result.context, 'page');
  await settle();
  // W-T30: the extension scrolls what it measured, never through the testbed adapter.
  assert.deepEqual(harness.base.calls.map((call) => call.method), []);
  assert.equal(result.effect.scrolled, true);
  assert.equal(root.scrollTop, 2100, 'D scrolled the page to its bottom');
  assert.equal(harness.chromeStub.messages.length, 0);
  assert.equal(harness.strokes.at(-1).resolvedContext, 'page');
  harness.host.stop();
});

test('W-T28 an inbox row, an <a> with no href, href="", href="#", javascript: and data: all resolve as the page', () => {
  const harness = createHarness();
  const f = addLiveFixtures(harness);
  const cases = [
    ['rowText', ADDRESS_NONE],
    // The resolver itself never calls an <a> without an href a link.
    ['anchorNoHref', null],
    ['emptyHref', ADDRESS_NONE],
    ['hashHref', ADDRESS_NONE],
    ['jsHref', ADDRESS_SCRIPT],
    ['dataHref', ADDRESS_OTHER],
  ];
  for (const [name, reason] of cases) {
    const { entries, resolution, latched, result } = pressDwellAndDraw(harness, f[name], SHAPE_PATHS.D);
    assert.equal(resolution.context, 'page', `${name}: page`);
    assert.equal(resolution.override?.reason ?? null, reason, `${name}: ${reason}`);
    assert.equal(latched, 'page', `${name}: latched as page`);
    assert.deepEqual(entries.slice().sort(), commandIdsOf('page').sort(), `${name}: page guide`);
    assert.equal(result.commandId, 'scroll-to-bottom', `${name}: D scrolls`);
  }
  assert.equal(harness.chromeStub.messages.length, 0, 'nothing reached the worker');
  harness.host.stop();
});

test('W-T28 a role="link" inside an <a href> stays a link and acts on that address', async () => {
  const harness = createHarness();
  const f = addLiveFixtures(harness);
  const { entries, resolution, latched, result } = pressDwellAndDraw(harness, f.wrappedRole, SHAPE_PATHS.D);
  assert.equal(resolution.context, 'link');
  assert.equal('override' in resolution, false);
  assert.equal(latched, 'link');
  assert.deepEqual(entries.slice().sort(), commandIdsOf('link').sort());
  assert.equal(result.commandId, 'open-in-background-tab');
  await settle();
  assert.equal(harness.chromeStub.messages.length, 1);
  assert.equal(harness.chromeStub.messages[0].action, ACTION_BACKGROUND_TAB);
  assert.equal(harness.chromeStub.messages[0].url, 'https://example.com/story');
  assert.equal(linkAddressOf(f.wrappedRole).element, f.wrapped);
  harness.host.stop();
});

test('W-T28 a plain <a href="https://…"> is unchanged: link context, the same resolution object', async () => {
  const harness = createHarness();
  const detail = harness.host.resolver.resolveDetail({ target: harness.nodes.linkSpan });
  assert.equal(refineResolution(detail, harness.nodes.linkSpan), detail, 'not even copied');
  const { resolution, latched, result } = pressDwellAndDraw(harness, harness.nodes.linkSpan, SHAPE_PATHS.D);
  assert.equal(resolution.context, 'link');
  assert.equal(resolution.source, 'inferred');
  assert.equal(latched, 'link');
  assert.equal(result.commandId, 'open-in-background-tab');
  await settle();
  assert.equal(harness.chromeStub.messages[0].url, 'https://example.com/target');
  harness.host.stop();
});

test('W-T28 refineResolution falls to a page marker when there is one, and leaves other contexts alone', () => {
  const harness = createHarness();
  const f = addLiveFixtures(harness);
  const marker = { tagName: 'MAIN' };
  const detail = {
    context: 'link',
    source: 'inferred',
    element: f.roleLink,
    depth: 0,
    candidates: [
      { context: 'link', source: 'inferred', depth: 0, element: f.roleLink },
      { context: 'page', source: 'marker', depth: 3, element: marker },
    ],
  };
  const refined = refineResolution(detail, f.roleLink);
  assert.equal(refined.context, 'page');
  assert.equal(refined.source, 'marker');
  assert.equal(refined.element, marker);
  assert.equal(refined.depth, 3);
  for (const context of ['selection', 'image', 'page']) {
    const other = { ...detail, context };
    assert.equal(refineResolution(other, f.roleLink), other, `${context} is never touched`);
  }
  harness.host.stop();
});

test('W-T28 safety net: the four link commands on a role="link" with no href say why, and do nothing', async () => {
  const harness = createHarness();
  const f = addLiveFixtures(harness);
  const touched = [];
  for (const method of ['click', 'focus', 'dispatchEvent']) {
    f.roleLink[method] = () => touched.push(method);
  }
  const why = '"Unsubscribe" isn\'t a web link (it works like a button on this page)';
  const expected = {
    'open-in-background-tab': `Open in background tab — ${why}, so there's no address to open. Click it normally.`,
    'open-in-new-window': `Open in new window — ${why}, so there's no address to open. Click it normally.`,
    'copy-link': `Copy link — ${why}, so there's no address to copy.`,
    'bookmark-link': `Bookmark link — ${why}, so there's no address to bookmark.`,
  };
  assert.deepEqual(Object.keys(expected).sort(), LINK_COMMAND_IDS.slice().sort());
  for (const [id, text] of Object.entries(expected)) {
    const result = harness.bridge.execute('link', tokensOf(id), f.roleLink);
    assert.equal(result.commandId, id);
    assert.equal(result.ok, false);
    assert.equal(result.status, 'error');
    assert.equal(result.simulated, false, `${id}: never a simulation`);
    assert.equal(result.reason, ADDRESS_NONE);
    const notice = harness.shown.at(-1);
    assert.equal(textOf(notice), text);
    assert.equal(notice.tone, 'error');
    assert.equal(notice.holdMs, NOTICE_MS);
  }
  await settle();
  assert.equal(harness.chromeStub.messages.length, 0, 'nothing reached the worker');
  assert.deepEqual(harness.base.calls, [], 'nothing reached the testbed effects, simulate above all');
  assert.deepEqual(touched, [], 'the element was never clicked, focused or sent an event');
  harness.host.stop();
});

test('W-T28 safety net: a javascript: link and a data: link are refused with their own reason', () => {
  const harness = createHarness();
  const f = addLiveFixtures(harness);
  harness.bridge.execute('link', ['D'], f.jsHref);
  assert.equal(
    textOf(harness.shown.at(-1)),
    'Open in background tab — "Archive" isn\'t a web link (it runs a script on this page), so there\'s no address to open. Click it normally.',
  );
  harness.bridge.execute('link', ['L'], f.jsHref);
  assert.equal(
    textOf(harness.shown.at(-1)),
    'Copy link — "Archive" isn\'t a web link (it runs a script on this page), so there\'s no address to copy.',
  );
  harness.bridge.execute('link', ['R'], f.dataHref);
  assert.equal(
    textOf(harness.shown.at(-1)),
    'Bookmark link — "Download notes" isn\'t a web link (it\'s a data: address), so there\'s no web address to bookmark.',
  );
  harness.bridge.execute('link', ['D'], f.emptyHref);
  assert.match(textOf(harness.shown.at(-1)), /^Open in background tab — "Reload" isn't a web link/);
  assert.deepEqual(harness.base.calls, []);
  assert.equal(harness.chromeStub.messages.length, 0);
  harness.host.stop();
});

test('W-T28 mailto: and tel: stay links: copy and bookmark act on them, the two opens say why not', async () => {
  const harness = createHarness();
  const f = addLiveFixtures(harness);
  const { entries, latched } = pressDwellAndDraw(harness, f.mailto, SHAPE_PATHS.D);
  assert.equal(latched, 'link');
  assert.deepEqual(entries.slice().sort(), commandIdsOf('link').sort());
  assert.equal(
    textOf(harness.shown.at(-1)),
    'Open in background tab — "Email us" is an email link, not a web page, so there\'s no page to open in a tab. Click it normally.',
  );
  harness.bridge.execute('link', ['U'], f.tel);
  assert.equal(
    textOf(harness.shown.at(-1)),
    'Open in new window — "Call us" is a phone link, not a web page, so there\'s no page to open in a window. Click it normally.',
  );
  await settle();
  assert.equal(harness.chromeStub.messages.length, 0, 'no tab, no window, no outside app');

  const copied = harness.bridge.execute('link', ['L'], f.mailto);
  assert.equal(copied.commandId, 'copy-link');
  assert.equal(harness.base.calls.at(-1).method, 'copyText');
  assert.equal(harness.base.calls.at(-1).payload.text, 'mailto:help@example.com');

  harness.bridge.execute('link', ['R'], f.tel);
  await settle();
  assert.equal(harness.chromeStub.messages.length, 1);
  assert.equal(harness.chromeStub.messages[0].action, ACTION_BOOKMARK);
  assert.equal(harness.chromeStub.messages[0].url, 'tel:+15550100');
  harness.host.stop();
});

test('W-T28 image commands with no image address say so; nothing is saved, opened or copied', async () => {
  for (const withClipboard of [false, true]) {
    const harness = withClipboard ? createPictureHarness() : createHarness();
    const f = addLiveFixtures(harness);
    for (const [name, subject] of [
      ['emptySrc', '"Avatar"'],
      ['roleImg', '"Company logo"'],
    ]) {
      for (const [id, verb] of [
        ['save-image', 'save'],
        ['open-image-in-tab', 'open'],
        ['copy-image', 'copy'],
      ]) {
        const result = harness.bridge.execute('image', tokensOf(id), f[name]);
        assert.equal(result.ok, false, `${name} ${id}`);
        assert.equal(result.simulated, false);
        const label = COMMANDS.find((command) => command.id === id).label;
        assert.equal(
          textOf(harness.shown.at(-1)),
          `${label} — ${subject} has no image address, so there's nothing to ${verb}.`,
        );
      }
    }
    await settle();
    assert.equal(harness.chromeStub.messages.length, 0, 'no download, no tab, no fetch');
    assert.deepEqual(harness.base.calls, []);
    if (withClipboard) assert.deepEqual([harness.clipboard.written, harness.clipboard.texts], [[], []]);
    harness.host.stop();
  }
  assert.deepEqual(IMAGE_COMMAND_IDS.slice().sort(), ['copy-image', 'open-image-in-tab', 'save-image']);
});

test('W-T28 open image in tab on an inline SVG goes through the worker, never the testbed opener', async () => {
  const harness = createLiveHarness();
  const calls = spyOnSimulatingEffects(harness.base);
  const f = addLiveFixtures(harness);
  const result = stroke(harness, { target: f.svg, path: SHAPE_PATHS.U });
  assert.equal(result.commandId, 'open-image-in-tab');
  await settle();
  // Its `window.open(…, 'noopener')` answers null, so it said a SIMULATED
  // "Could not open a tab" even when the tab opened.
  assert.deepEqual(calls, [], "the testbed's openTab is not used");
  assert.equal(harness.messages.length, 1);
  assert.equal(harness.messages[0].action, ACTION_FOREGROUND_TAB);
  assert.match(harness.messages[0].url, /^data:image\/svg\+xml;charset=utf-8,/);
  assert.match(decodeURIComponent(harness.messages[0].url), /<circle r="4"\/><\/svg>$/);
  assert.equal(textOf(harness.shown.at(-1)), 'Opened in a new tab — the inline SVG image');
  harness.host.stop();
});

test('W-T28 the extension effects never call the base simulate, historyGo or openTab, whatever they are given', () => {
  const page = buildPage();
  const seen = watchForSimulation(page.doc);
  const base = createDomEffects({ doc: page.doc, win: page.win, openRealPages: false });
  const calls = spyOnSimulatingEffects(base);
  const shown = [];
  const effects = createExtensionEffects({
    base,
    dispatch: async () => ({ ok: true }),
    announcer: { announce: (detail) => shown.push(detail) },
    win: page.win,
    clipboard: null,
  });

  const simulated = effects.simulate({
    commandId: 'close-tab',
    title: 'Close tab',
    message: 'This tab would now close.',
    variant: 'overlay',
  });
  assert.equal(simulated.type, EFFECT_NOT_PERFORMED);
  assert.equal(textOf(shown.at(-1)), "Close tab — PRISM can't do this on this page, so nothing happened.");
  effects.historyGo({ delta: 1 });
  effects.openTab({ url: null, markup: null, commandId: 'open-image-in-tab', purpose: 'image' });
  assert.equal(textOf(shown.at(-1)), "Open image in tab — there's no address to open, so nothing happened.");
  effects.openTab({ url: '', markup: '<div role="img"></div>', purpose: 'image' });

  assert.deepEqual(calls, []);
  assert.deepEqual(seen, []);
  assert.equal(shown.some((detail) => /simulat|\bwould\b/i.test(textOf(detail))), false);
});

test('W-T28 no command in the extension, on any target, ever shows the SIMULATED badge', async () => {
  const harness = createLiveHarness({
    navigation: createNavigationStub({ canGoBack: true, canGoForward: true, entries: 3 }),
  });
  const seen = watchForSimulation(harness.doc);
  const calls = spyOnSimulatingEffects(harness.base);
  const f = addLiveFixtures(harness);
  const n = harness.nodes;
  const targets = {
    page: [n.paragraph, f.roleLink, f.rowText, null],
    link: [
      n.linkSpan,
      f.wrappedRole,
      f.roleLink,
      f.rowText,
      f.anchorNoHref,
      f.emptyHref,
      f.hashHref,
      f.jsHref,
      f.mailto,
      f.tel,
      f.dataHref,
      null,
    ],
    image: [n.image, f.svg, f.emptySrc, f.roleImg, null],
    selection: [n.paragraph, null],
  };

  // All sixteen, called directly, with and without something to act on.
  assert.equal(COMMANDS.length, 16);
  let runs = 0;
  for (const command of COMMANDS) {
    for (const target of targets[command.context]) {
      const result = harness.bridge.execute(command.context, [...command.tokens], target);
      assert.equal(result.commandId, command.id);
      assert.equal(result.simulated, false, `${command.id}: never simulated`);
      if (result.effect?.done instanceof Promise) await result.effect.done;
      await settle();
      harness.clock.advance(NAVIGATION_WATCH_MS + 1);
      runs += 1;
    }
  }
  assert.equal(runs, 6 * 4 + 4 * 12 + 3 * 5 + 3 * 2);

  // And every stroke shape drawn on every target, through the host's own
  // context resolution — the path the published build took.
  const pressable = [...new Set(Object.values(targets).flat())].filter((target) => target !== null);
  for (const target of pressable) {
    for (const path of Object.values(SHAPE_PATHS)) {
      const result = stroke(harness, { target, path });
      if (result?.effect?.done instanceof Promise) await result.effect.done;
      assert.equal(result?.simulated ?? false, false);
      await settle();
      harness.clock.advance(NAVIGATION_WATCH_MS + 1);
    }
  }

  assert.deepEqual(seen, [], 'no SIMULATED badge, no "(simulated)" curtain, no "would" wording');
  assert.deepEqual(calls, [], "the testbed's simulate, historyGo and openTab were never reached");
  assert.equal(harness.shown.some((detail) => /simulat|\bwould\b/i.test(textOf(detail))), false);
  assert.deepEqual(harness.errors, []);
  harness.host.stop();
});

test('W-T28 a notice stays up long enough to read, then clears', () => {
  const page = buildPage();
  const announcer = createStatusAnnouncer({ doc: page.doc, win: page.win });
  const banner = announcer.announce({
    tone: 'error',
    title: 'Copy link',
    message: 'no address',
    holdMs: NOTICE_MS,
  });
  page.clock.advance(2600);
  assert.equal(banner.getAttribute('data-prism-status'), 'error', 'still up after the usual 2600 ms');
  page.clock.advance(NOTICE_MS - 2600);
  assert.equal(banner.getAttribute('data-prism-status'), 'idle');
  announcer.destroy();
});

/* ------------------------------------------------------------------ *
 * 12. W-T30 — scroll what the user is looking at
 * ------------------------------------------------------------------ *
 * Gmail's inbox, like Slack, Docs and Notion, does not scroll the window: the
 * list scrolls inside a nested `overflow-y: auto` container. The testbed's
 * `window.scrollTo` moved nothing there and still said "Scrolled to the
 * bottom of the page." These pin the fix: the nearest scrollable container
 * under the press moves, the page moves as before, and a no-op is said as one.
 */

/**
 * Give a shim element a scroll box: its computed `overflow-y`, its heights,
 * and a `scrollTo` that records each call and lands at once (a real smooth
 * scroll lands later; where it is aimed is what matters).
 *
 * @param {object} element a shim element
 * @param {object} box `{ overflowY, scrollHeight, clientHeight, scrollTop }`
 * @returns {object} the element
 */
function makeScrollable(element, { overflowY = 'visible', scrollHeight, clientHeight, scrollTop = 0 }) {
  Object.assign(element, {
    computedOverflowY: overflowY,
    scrollHeight,
    clientHeight,
    scrollTop,
    scrollCalls: [],
  });
  element.scrollTo = (options) => {
    element.scrollCalls.push(options);
    element.scrollTop = Math.max(0, Math.min(options.top, scrollHeight - clientHeight));
  };
  return element;
}

/**
 * The live stack with a layout: `getComputedStyle` reads each shim's
 * `computedOverflowY`, the root is the scrolling element, and every window
 * scroll and every call to the testbed adapter's own scroll is recorded.
 *
 * @returns {object} the harness, plus `windowScrolls` and `baseScrolls`
 */
function createScrollHarness() {
  const harness = createLiveHarness();
  const windowScrolls = [];
  harness.win.scrollTo = (...args) => windowScrolls.push(args);
  harness.win.getComputedStyle = (element) => ({ overflowY: element.computedOverflowY ?? 'visible' });
  harness.doc.scrollingElement = harness.doc.documentElement;
  const baseScrolls = [];
  const original = harness.base.scrollTo;
  harness.base.scrollTo = (...args) => {
    baseScrolls.push(args);
    return original.apply(harness.base, args);
  };
  return { ...harness, windowScrolls, baseScrolls };
}

/**
 * An inbox shaped like Gmail's: the page fills the viewport exactly and only
 * the message list, nested in the app shell, overflows.
 *
 * @param {object} harness a scroll harness
 * @param {object} [options] `{ scrollTop }` of the list
 * @returns {{list: object, row: object}} the list and a row's text
 */
function addInbox(harness, { scrollTop = 0 } = {}) {
  makeScrollable(harness.doc.documentElement, { scrollHeight: 900, clientHeight: 900 });
  const main = addElement(harness, 'div', { attributes: { role: 'main' } });
  const list = makeScrollable(addElement(harness, 'div', { attributes: { role: 'list' }, parent: main }), {
    overflowY: 'auto',
    scrollHeight: 5000,
    clientHeight: 600,
    scrollTop,
  });
  const item = addElement(harness, 'div', { attributes: { role: 'listitem' }, parent: list });
  const row = addElement(harness, 'span', { text: 'Weekly digest: 3 new items', parent: item });
  return { list, row };
}

test('W-T30 D and U in a nested overflow-y:auto list scroll that list, and never the window', () => {
  const harness = createScrollHarness();
  const { list, row } = addInbox(harness);
  const root = harness.doc.documentElement;

  const down = stroke(harness, { target: row, path: SHAPE_PATHS.D });
  assert.equal(down.commandId, 'scroll-to-bottom');
  assert.equal(down.context, 'page');
  assert.deepEqual(list.scrollCalls, [{ top: 4400, behavior: 'smooth' }]);
  assert.equal(list.scrollTop, 4400, 'scrollHeight - clientHeight: the bottom');
  assert.equal(down.effect.scrolled, true);
  assert.equal(down.effect.container, 'element');
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to bottom — Scrolled to the bottom of this list.');

  const up = stroke(harness, { target: row, path: SHAPE_PATHS.U });
  assert.equal(up.commandId, 'scroll-to-top');
  assert.deepEqual(list.scrollCalls.at(-1), { top: 0, behavior: 'smooth' });
  assert.equal(list.scrollTop, 0);
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to top — Scrolled to the top of this list.');

  assert.deepEqual(harness.windowScrolls, [], 'the window is untouched');
  assert.deepEqual(root.scrollCalls, [], 'and so is the page');
  assert.equal(root.scrollTop, 0);
  assert.deepEqual(harness.baseScrolls, [], "the testbed's window scroll is never used");
  assert.deepEqual(harness.errors, []);
  harness.host.stop();
});

test('W-T30 the nearest scrollable container wins, and one that is not a list is named plainly', () => {
  const harness = createScrollHarness();
  const { list } = addInbox(harness);
  // A preview pane inside the list, with its own overflow: the press is over it.
  const pane = makeScrollable(addElement(harness, 'div', { parent: list }), {
    overflowY: 'scroll',
    scrollHeight: 1200,
    clientHeight: 300,
  });
  const text = addElement(harness, 'p', { text: 'Message body', parent: pane });

  stroke(harness, { target: text, path: SHAPE_PATHS.D });
  assert.deepEqual(pane.scrollCalls, [{ top: 900, behavior: 'smooth' }]);
  assert.deepEqual(list.scrollCalls, [], 'the outer list stays where it was');
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to bottom — Scrolled to the bottom of this panel.');
  harness.host.stop();
});

test('W-T30 a plain page scrolls document.scrollingElement, as before', () => {
  const harness = createScrollHarness();
  const root = makeScrollable(harness.doc.documentElement, { scrollHeight: 3000, clientHeight: 900 });
  // `overflow-x: auto` computes `overflow-y` to auto too, but with no vertical
  // overflow it is not a scroll container: the page is.
  makeScrollable(harness.nodes.article, { overflowY: 'auto', scrollHeight: 400, clientHeight: 400 });

  const down = stroke(harness, { target: harness.nodes.paragraph, path: SHAPE_PATHS.D });
  assert.equal(down.commandId, 'scroll-to-bottom');
  assert.deepEqual(root.scrollCalls, [{ top: 2100, behavior: 'smooth' }]);
  assert.equal(root.scrollTop, 2100);
  assert.equal(down.effect.container, 'page');
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to bottom — Scrolled to the bottom of the page.');

  stroke(harness, { target: harness.nodes.paragraph, path: SHAPE_PATHS.U });
  assert.deepEqual(root.scrollCalls.at(-1), { top: 0, behavior: 'smooth' });
  assert.equal(root.scrollTop, 0);
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to top — Scrolled to the top of the page.');
  assert.deepEqual(harness.nodes.article.scrollCalls, []);
  assert.deepEqual(harness.baseScrolls, []);
  harness.host.stop();
});

test('W-T30 already at the bottom or top says so, scrolls nothing and claims no success', () => {
  const harness = createScrollHarness();
  // 0.8 px short of the bottom is at it: sub-pixel layout.
  const { list, row } = addInbox(harness, { scrollTop: 4399.2 });

  const down = stroke(harness, { target: row, path: SHAPE_PATHS.D });
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to bottom — Already at the bottom of this list.');
  assert.equal(down.effect.scrolled, false);

  list.scrollTop = 0.5;
  stroke(harness, { target: row, path: SHAPE_PATHS.U });
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to top — Already at the top of this list.');

  // The page, too.
  const page = createScrollHarness();
  makeScrollable(page.doc.documentElement, { scrollHeight: 3000, clientHeight: 900, scrollTop: 2100 });
  stroke(page, { target: page.nodes.paragraph, path: SHAPE_PATHS.D });
  assert.equal(textOf(page.shown.at(-1)), 'Scroll to bottom — Already at the bottom of the page.');

  for (const each of [harness, page]) {
    assert.equal(each.shown.some((detail) => /Scrolled/.test(textOf(detail))), false, 'no success claim');
    assert.equal(each.shown.some((detail) => detail.tone === 'success'), false);
    assert.deepEqual(each.doc.documentElement.scrollCalls, []);
    assert.deepEqual(each.windowScrolls, []);
    each.host.stop();
  }
  assert.deepEqual(list.scrollCalls, []);
});

test('W-T30 nothing scrollable says "Nothing to scroll here" and moves nothing', () => {
  const harness = createScrollHarness();
  const root = makeScrollable(harness.doc.documentElement, { scrollHeight: 900, clientHeight: 900 });
  // Overflowing but `hidden` is not a container; `auto` with no overflow is not either.
  const clipped = makeScrollable(harness.nodes.article, {
    overflowY: 'hidden',
    scrollHeight: 2000,
    clientHeight: 500,
  });

  const down = stroke(harness, { target: harness.nodes.paragraph, path: SHAPE_PATHS.D });
  assert.equal(down.commandId, 'scroll-to-bottom');
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to bottom — Nothing to scroll here.');
  assert.equal(down.ok, false);
  assert.equal(down.effect.scrolled, false);
  stroke(harness, { target: harness.nodes.paragraph, path: SHAPE_PATHS.U });
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to top — Nothing to scroll here.');

  // A page the site has frozen (a modal's `overflow: hidden`) is not scrolled either.
  Object.assign(root, { computedOverflowY: 'hidden', scrollHeight: 3000 });
  stroke(harness, { target: harness.nodes.paragraph, path: SHAPE_PATHS.D });
  assert.equal(textOf(harness.shown.at(-1)), 'Scroll to bottom — Nothing to scroll here.');

  assert.deepEqual([root.scrollCalls, clipped.scrollCalls, harness.windowScrolls], [[], [], []]);
  assert.equal(harness.shown.some((detail) => /Scrolled/.test(textOf(detail))), false);
  harness.host.stop();
});

test('W-T30 the body scrolls as a container only when the root does not hand it the viewport', () => {
  const harness = createScrollHarness();
  const root = harness.doc.documentElement;
  const body = makeScrollable(harness.doc.body, { overflowY: 'auto', scrollHeight: 4000, clientHeight: 900 });
  const surroundings = { doc: harness.doc, win: harness.win };

  // `html { overflow: hidden } body { overflow: auto; height: 100% }`: the body is the scroller.
  makeScrollable(root, { overflowY: 'hidden', scrollHeight: 900, clientHeight: 900 });
  assert.deepEqual(scrollContainerFor(harness.nodes.paragraph, surroundings), { element: body, isPage: false });

  // `html` visible: the body's overflow is the viewport's, so the page is what scrolls.
  makeScrollable(root, { overflowY: 'visible', scrollHeight: 4000, clientHeight: 900 });
  assert.deepEqual(scrollContainerFor(harness.nodes.paragraph, surroundings), { element: root, isPage: true });
  assert.equal(scrollContainerFor(null, { doc: null, win: null }), null, 'no document: nothing to scroll');
  harness.host.stop();
});
