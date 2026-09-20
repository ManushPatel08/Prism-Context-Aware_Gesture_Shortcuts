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
 *   4. native dispatch, per command              — the five A-3 cells reach
 *                                                  `chrome.*` through the
 *                                                  worker; save image does not
 *   5. FR-02 on a live page                      — 8 px keeps the menu, 40 px
 *                                                  suppresses it
 *   6. graceful                                  — start/stop idempotent, a
 *                                                  refused start leaves no
 *                                                  listener and no layer
 *   7. the manifest matches the code             — one permission, and every
 *                                                  module of the import graph
 *                                                  web-accessible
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
  ACTION_FOREGROUND_TAB,
  ACTION_NEW_TAB,
  ACTION_OPEN_WINDOW,
  MANIFEST_PERMISSIONS,
  MESSAGE_COMMAND,
  NATIVE_COMMAND_IDS,
  createCommandBridge,
  createExtensionEffects,
  createRuntimeDispatch,
  createStatusAnnouncer,
  planNativeAction,
} from '../src/extension/commands-bridge.js';
import { createGestureHost } from '../src/extension/gesture-host.js';
import { SECONDARY_BUTTON } from '../src/engine/trigger-controller.js';
import { createCommandRunner, createRecordingEffects } from '../src/testbed/commands.js';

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
  const effects = createExtensionEffects({ base, dispatch });
  const runner = createCommandRunner({
    effects,
    getSelectionText: () => String(page.win.getSelection() ?? ''),
  });
  const bridge = createCommandBridge({
    runner,
    dispatch,
    getSelectionText: () => String(page.win.getSelection() ?? ''),
  });

  const strokes = [];
  const errors = [];
  const host = createGestureHost({
    doc: page.doc,
    win: page.win,
    runCommand: (context, tokens, target) => bridge.execute(context, tokens, target),
    now: page.clock.now,
    setTimer: page.clock.setTimer,
    clearTimer: page.clock.clearTimer,
    onStroke: (detail) => strokes.push(detail),
    onError: (scope, error) => errors.push({ scope, error }),
  });
  host.start();

  return { ...page, chromeStub, base, effects, bridge, host, strokes, errors };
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

  surface.dispatch({
    type: 'pointerdown',
    target,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId,
    clientX: from.x,
    clientY: from.y,
  });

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

test('planNativeAction maps exactly the five privileged cells, and nothing else', () => {
  assert.deepEqual(NATIVE_COMMAND_IDS.slice().sort(), [
    'bookmark-link',
    'close-tab',
    'new-tab',
    'open-in-background-tab',
    'open-in-new-window',
  ]);

  const info = { url: 'https://example.com/a', text: 'A page' };
  assert.equal(planNativeAction('open-in-background-tab', info).action, ACTION_BACKGROUND_TAB);
  assert.equal(planNativeAction('open-in-new-window', info).action, ACTION_OPEN_WINDOW);
  assert.equal(planNativeAction('bookmark-link', info).title, 'A page');
  assert.equal(planNativeAction('close-tab', {}).action, ACTION_CLOSE_TAB);
  assert.equal(planNativeAction('new-tab', {}).action, ACTION_NEW_TAB);

  // Save image stays simulated: implementing it would need "downloads".
  assert.equal(planNativeAction('save-image', info), null);
  assert.equal(planNativeAction('scroll-to-bottom', info), null);
  assert.equal(planNativeAction(null, info), null);
  // A link with no href has nothing to open, so it falls back to the testbed.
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

test('save image stays simulated and never reaches the worker', async () => {
  const harness = createHarness();
  const result = stroke(harness, { target: harness.nodes.image, path: [{ dx: 0, dy: 40 }] });
  await settle();
  assert.equal(result.commandId, 'save-image');
  assert.equal(result.kind, 'simulated');
  assert.equal(harness.chromeStub.messages.length, 0);
  assert.equal(harness.base.calls.at(-1).method, 'simulate');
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
  assert.deepEqual(MANIFEST.host_permissions, []);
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
