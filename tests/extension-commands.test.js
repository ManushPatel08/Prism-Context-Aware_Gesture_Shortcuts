/**
 * The extension's own built-in commands — release 1.1.0, W-T36.
 *
 *   page D,L  Reopen closed tab         chrome.sessions.restore()
 *   page U,L  New incognito window      chrome.windows.create({ incognito: true })
 *   link U,L  Open in incognito window  chrome.windows.create({ incognito: true, url })
 *
 * The load-bearing assertions, in the order the task states them:
 *
 *   1. each gesture resolves to its command and calls the right API with the
 *      right arguments — drawn through the gesture host, run by the bridge,
 *      sent over the runtime to the real `background.js`, answered by a fake
 *      `chrome`; link incognito gets the resolved href
 *   2. honest notices on failure and on nothing-to-restore, never a success
 *   3. link U still opens a new window on release, and the guide lists U,L
 *   4. collision detection flags a custom binding on page D,L (and the other
 *      two slots), and the new commands are bindable like study commands
 *   5. the study vocabulary is unchanged: 16 commands, no new testbed entries
 *   6. the no-SIMULATED sweep, over the new commands on every target
 *
 * Everything runs under plain Node against a DOM shim and a stubbed `chrome`:
 * no browser, no real timers, no extension.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { SECONDARY_BUTTON } from '../src/engine/trigger-controller.js';
import { MATCH_EXACT, MATCH_NONE } from '../src/engine/trie.js';
import {
  COLLISION_EQUAL,
  COLLISION_EXTENSION,
  COLLISION_PREFIX,
  SAVE_INVALID,
  SAVE_NEEDS_CONFIRMATION,
  SAVE_SAVED,
  SOURCE_BUILT_IN,
  bindableCommandsFor,
  createBindingLayer,
  createBindingsStore,
  detectCollisions,
  effectiveEntries,
  validateBinding,
} from '../src/extension/bindings.js';
import {
  ACTION_INCOGNITO_WINDOW,
  ACTION_OPEN_WINDOW,
  ACTION_REOPEN_CLOSED_TAB,
  ACTIONS,
  EXTRA_ACTION_BY_COMMAND,
  MANIFEST_PERMISSIONS,
  MESSAGE_COMMAND,
  NATIVE_COMMAND_IDS,
  NOTICE_MS,
  REASON_INCOGNITO_DISABLED,
  REASON_NOTHING_TO_RESTORE,
  createCommandBridge,
  createExtensionEffects,
  createRuntimeDispatch,
  createStatusAnnouncer,
  planExtraAction,
} from '../src/extension/commands-bridge.js';
import {
  EXTRA_COMMANDS,
  EXTRA_COMMAND_IDS,
  NEW_INCOGNITO_WINDOW,
  OPEN_LINK_INCOGNITO,
  REOPEN_CLOSED_TAB,
  extraCommandIdFor,
  labelForCommand,
} from '../src/extension/extra-commands.js';
import { createGestureHost } from '../src/extension/gesture-host.js';
import {
  COMMANDS,
  VOCABULARY,
  commandIdFor,
  createCommandRunner,
  createDomEffects,
  createVocabularyTrie,
  getCommand,
} from '../src/testbed/commands.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = JSON.parse(readFileSync(resolve(PROJECT_ROOT, 'src/manifest.json'), 'utf8'));

/** Chrome's own rejection of `sessions.restore()` when nothing was closed. */
const NO_SESSIONS_ERROR = 'There are no recently closed sessions.';

/** Chrome's own rejection of an incognito window under the policy. */
const INCOGNITO_OFF_ERROR = 'Incognito mode is disabled.';

/* ------------------------------------------------------------------ *
 * DOM shim — the same small live page the other extension tests use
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

/** @returns {object} a document shim that is itself an event target */
function createDocumentShim() {
  const doc = createElementShim('#document');
  doc.nodeType = 9;
  doc.createElement = (tag) => createElementShim(tag);
  doc.documentElement = createElementShim('html');
  doc.body = createElementShim('body');
  doc.documentElement.appendChild(doc.body);
  doc.head = createElementShim('head');
  return doc;
}

/**
 * A fake clock whose timers fire only when the clock is advanced.
 *
 * @returns {object} the clock
 */
function createClock() {
  let current = 1_000;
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
 * @param {object} doc the document
 * @param {object} parent where to append
 * @param {string} tag the tag
 * @param {object} [spec] `{ attributes, properties, text }`
 * @returns {object} the element
 */
function addElement(doc, parent, tag, { attributes = {}, properties = {}, text = '' } = {}) {
  const element = doc.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  Object.assign(element, properties);
  if (text) element.textContent = text;
  parent.appendChild(element);
  return element;
}

/**
 * A live-page-shaped document: body text, web links (one relative, as a
 * browser reflects it: the attribute as written, `.href` resolved), the app
 * links that are not web pages, and the "links" with no address at all.
 *
 * @returns {object} `{ doc, win, clock, nodes }`
 */
function buildPage() {
  const doc = createDocumentShim();
  const clock = createClock();
  const article = addElement(doc, doc.body, 'article');
  const n = { article };

  n.paragraph = addElement(doc, article, 'p', { text: 'An ordinary paragraph of body text.' });
  const link = (href, resolved, text) =>
    addElement(doc, article, 'a', { attributes: { href }, properties: { href: resolved }, text });
  n.link = link('https://example.com/target', 'https://example.com/target', 'Target article');
  n.linkSpan = addElement(doc, n.link, 'span', { text: 'Target article' });
  n.relative = link('/docs/guide', 'https://example.com/docs/guide', 'The guide');
  n.mailto = link('mailto:help@example.com', 'mailto:help@example.com', 'Email us');
  n.tel = link('tel:+15550100', 'tel:+15550100', 'Call us');
  n.jsHref = link('javascript:void(0)', 'javascript:void(0)', 'Archive');
  n.anchorNoHref = addElement(doc, article, 'a', { properties: { href: '' }, text: 'Placeholder' });
  n.roleLink = addElement(doc, article, 'span', {
    attributes: { role: 'link', tabindex: '0' },
    text: 'Unsubscribe',
  });

  const events = createElementShim('#window');
  const win = {
    innerWidth: 1440,
    innerHeight: 900,
    getSelection: () => null,
    setTimeout: (fn, ms) => clock.setTimer(fn, ms),
    clearTimeout: (id) => clock.clearTimer(id),
    addEventListener: events.addEventListener,
    removeEventListener: events.removeEventListener,
    dispatch: events.dispatch,
    history: { length: 1, go() {} },
  };
  doc.defaultView = win;
  return { doc, win, clock, nodes: n };
}

/* ------------------------------------------------------------------ *
 * The real service worker, behind a fake `chrome`
 * ------------------------------------------------------------------ */

/** The stub the imported worker talks to. Swapped per harness. */
let workerChrome = null;

/** The worker's `onMessage` listener, captured when `background.js` loads. */
let workerListener = null;

/** The tab every gesture in these tests comes from. */
const SENDER = Object.freeze({ tab: Object.freeze({ id: 42, windowId: 7, index: 3 }), frameId: 0 });

/**
 * Import `background.js` once, behind a `chrome` global that forwards every
 * call to whichever stub the running test installed.
 *
 * @returns {Promise<Function>} the worker's message listener
 */
async function loadWorker() {
  if (workerListener !== null) return workerListener;
  globalThis.chrome = {
    runtime: {
      getManifest: () => ({ name: 'PRISM', version: MANIFEST.version }),
      onInstalled: { addListener: () => {} },
      onMessage: {
        addListener: (handler) => {
          workerListener = handler;
        },
      },
    },
    get sessions() {
      return workerChrome?.sessions;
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
 * @param {object} message the content script's request
 * @param {object} [sender] the message sender
 * @returns {Promise<object>} the worker's answer
 */
async function askWorker(message, sender = SENDER) {
  const listener = await loadWorker();
  return new Promise((done) => {
    listener(message, sender, done);
  });
}

/**
 * A fake `chrome.sessions` + `chrome.windows` that records every call.
 *
 * @param {object} [options]
 * @param {Function} [options.restore] what `sessions.restore` does
 * @param {Function} [options.create] what `windows.create` does
 * @param {boolean} [options.noSessions] no `chrome.sessions` at all
 * @returns {object} the stub, with `calls`
 */
function createWorkerChrome({
  restore = async () => ({
    lastModified: 1,
    tab: { id: 900, url: 'https://secret.example/private', title: 'A private page' },
  }),
  create = async (options) => ({ id: 77, incognito: options.incognito === true }),
  noSessions = false,
} = {}) {
  const calls = { restore: [], create: [] };
  return {
    calls,
    sessions: noSessions
      ? undefined
      : {
          restore(...args) {
            calls.restore.push(args);
            return restore(...args);
          },
        },
    windows: {
      async get(windowId) {
        return { id: windowId, state: 'normal', left: 10, top: 10, width: 1280, height: 800 };
      },
      async create(options) {
        calls.create.push(options);
        return create(options);
      },
    },
  };
}

/** @returns {Promise<void>} let every pending microtask and job settle */
function settle() {
  return new Promise((done) => setTimeout(done, 0));
}

/**
 * @param {{title: string, message?: string}} detail an announcement
 * @returns {string} the banner text it produces
 */
function textOf(detail) {
  return detail.message ? `${detail.title} — ${detail.message}` : detail.title;
}

/**
 * The whole stack, wired exactly as `content.js` wires it: the testbed's DOM
 * effects under the extension's, the bridge, the binding layer's trie, and
 * the runtime going to the real service worker.
 *
 * @param {object} [options] `{ worker, bindings }`
 * @returns {object} the harness
 */
function createHarness({ worker = createWorkerChrome(), bindings = [] } = {}) {
  workerChrome = worker;
  const page = buildPage();

  const shown = [];
  const surface = createStatusAnnouncer({ doc: page.doc, win: page.win });
  const announcer = {
    announce(detail) {
      shown.push(detail);
      return surface.announce(detail);
    },
  };

  const messages = [];
  const runtime = {
    id: 'prism-test-id',
    async sendMessage(message) {
      messages.push(message);
      return askWorker(message);
    },
  };
  const dispatch = createRuntimeDispatch({ runtime });
  const base = createDomEffects({ doc: page.doc, win: page.win, openRealPages: true });
  const effects = createExtensionEffects({
    base,
    dispatch,
    announcer,
    history: page.win.history,
    navigation: null,
    win: page.win,
    doc: page.doc,
    clipboard: null,
  });
  const runner = createCommandRunner({ effects, getSelectionText: () => '' });
  const bridge = createCommandBridge({
    runner,
    dispatch,
    announcer,
    getSelectionText: () => '',
    clipboard: null,
  });
  const layer = createBindingLayer(bindings);

  const errors = [];
  const host = createGestureHost({
    doc: page.doc,
    win: page.win,
    trie: layer.trie,
    runCommand: (context, tokens, target) => {
      const hit = layer.resolve(context, tokens);
      return hit === null
        ? bridge.execute(context, tokens, target)
        : bridge.execute(hit.homeContext, hit.homeTokens, target);
    },
    now: page.clock.now,
    setTimer: page.clock.setTimer,
    clearTimer: page.clock.clearTimer,
    onError: (scope, error) => errors.push({ scope, error }),
  });
  host.start();

  return { ...page, worker, messages, shown, base, bridge, layer, host, errors };
}

/** One drawn path per stroke shape these tests use. */
const PATHS = Object.freeze({
  D: [{ dx: 0, dy: 40 }],
  U: [{ dx: 0, dy: -40 }],
  'D,L': [
    { dx: 0, dy: 40 },
    { dx: -40, dy: 40 },
  ],
  'U,L': [
    { dx: 0, dy: -40 },
    { dx: -40, dy: -40 },
  ],
  'L,U': [
    { dx: -40, dy: 0 },
    { dx: -40, dy: -40 },
  ],
});

/**
 * Drive one right-button stroke into the host's own listeners.
 *
 * @param {object} harness the harness
 * @param {object} target the press target
 * @param {Array<{dx: number, dy: number}>} path the drawn path
 * @returns {object | null} the command result
 */
function stroke(harness, target, path) {
  const surface = harness.doc.documentElement;
  const from = { x: 400, y: 300 };
  const press = {
    type: 'pointerdown',
    target,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId: 7,
    clientX: from.x,
    clientY: from.y,
  };
  harness.win.dispatch(press);
  surface.dispatch(press);
  for (const step of path) {
    surface.dispatch({
      type: 'pointermove',
      target,
      buttons: 2,
      pointerId: 7,
      clientX: from.x + step.dx,
      clientY: from.y + step.dy,
    });
  }
  const last = path.at(-1) ?? { dx: 0, dy: 0 };
  surface.dispatch({
    type: 'pointerup',
    target,
    button: SECONDARY_BUTTON,
    buttons: 0,
    pointerId: 7,
    clientX: from.x + last.dx,
    clientY: from.y + last.dy,
  });
  return harness.host.getLastCommand();
}

/**
 * @param {object} result a command result
 * @returns {Promise<object | null>} what its pending effect settled to
 */
async function settled(result) {
  const outcome = result?.effect?.done instanceof Promise ? await result.effect.done : null;
  await settle();
  return outcome;
}

/* ------------------------------------------------------------------ *
 * 1. Each gesture runs its command and calls the right API
 * ------------------------------------------------------------------ */

test('the registry: three built-in commands, each on its own new slot', () => {
  assert.deepEqual(
    EXTRA_COMMANDS.map((command) => `${command.context} ${command.tokens.join(',')} ${command.id} · ${command.label}`),
    [
      'page D,L reopen-closed-tab · Reopen closed tab',
      'page U,L new-incognito-window · New incognito window',
      'link U,L open-link-incognito · Open in incognito window',
    ],
  );
  assert.equal(extraCommandIdFor('page', ['D', 'L']), REOPEN_CLOSED_TAB);
  assert.equal(extraCommandIdFor('page', ['U', 'L']), NEW_INCOGNITO_WINDOW);
  assert.equal(extraCommandIdFor('link', ['U', 'L']), OPEN_LINK_INCOGNITO);
  // Only an exact match counts; a prefix and the other contexts are nothing.
  assert.equal(extraCommandIdFor('page', ['D']), null);
  assert.equal(extraCommandIdFor('image', ['U', 'L']), null);
  assert.equal(extraCommandIdFor('selection', ['D', 'L']), null);

  assert.deepEqual(EXTRA_ACTION_BY_COMMAND, {
    [REOPEN_CLOSED_TAB]: ACTION_REOPEN_CLOSED_TAB,
    [NEW_INCOGNITO_WINDOW]: ACTION_INCOGNITO_WINDOW,
    [OPEN_LINK_INCOGNITO]: ACTION_INCOGNITO_WINDOW,
  });
  assert.ok(ACTIONS.includes(ACTION_REOPEN_CLOSED_TAB));
  assert.ok(ACTIONS.includes(ACTION_INCOGNITO_WINDOW));
  // A-3's six simulated cells are still exactly six; the new ones are apart.
  assert.equal(NATIVE_COMMAND_IDS.length, 6);
  for (const id of EXTRA_COMMAND_IDS) assert.equal(NATIVE_COMMAND_IDS.includes(id), false);
});

test('planExtraAction: no address for the page commands, a web address only for the link one', () => {
  assert.deepEqual(planExtraAction(REOPEN_CLOSED_TAB, {}), { action: ACTION_REOPEN_CLOSED_TAB });
  assert.deepEqual(planExtraAction(NEW_INCOGNITO_WINDOW, { url: 'https://x.example/' }), {
    action: ACTION_INCOGNITO_WINDOW,
  });
  assert.deepEqual(planExtraAction(OPEN_LINK_INCOGNITO, { url: 'https://example.com/a' }), {
    action: ACTION_INCOGNITO_WINDOW,
    url: 'https://example.com/a',
  });
  assert.equal(planExtraAction(OPEN_LINK_INCOGNITO, { url: 'mailto:help@example.com' }), null);
  assert.equal(planExtraAction(OPEN_LINK_INCOGNITO, { url: 'javascript:void(0)' }), null);
  assert.equal(planExtraAction(OPEN_LINK_INCOGNITO, {}), null);
  assert.equal(planExtraAction('close-tab', {}), null, 'a study cell is not planned here');
  assert.equal(planExtraAction(null), null);
});

test('page D,L reopens the last closed tab: chrome.sessions.restore() with no argument', async () => {
  const harness = createHarness();
  const result = stroke(harness, harness.nodes.paragraph, PATHS['D,L']);

  assert.equal(result.commandId, REOPEN_CLOSED_TAB);
  assert.equal(result.context, 'page');
  assert.equal(result.label, 'Reopen closed tab');
  assert.equal(result.simulated, false);
  const outcome = await settled(result);

  assert.deepEqual(harness.worker.calls.restore, [[]], 'restore() called once, with no argument');
  assert.deepEqual(harness.worker.calls.create, []);
  assert.equal(harness.messages.length, 1);
  assert.deepEqual(harness.messages[0], { type: MESSAGE_COMMAND, action: ACTION_REOPEN_CLOSED_TAB });
  assert.equal(outcome.outcome, 'reopened');
  // Only the kind comes back: never the reopened page's address or title.
  assert.deepEqual(outcome.detail, { kind: 'tab' });
  assert.equal(textOf(harness.shown.at(-1)), 'Reopen closed tab — Reopened the last closed tab.');
  assert.equal(harness.shown.at(-1).tone, 'success');
  assert.equal(harness.shown.some((detail) => /secret|private/i.test(textOf(detail))), false);
  assert.deepEqual(harness.errors, []);
  harness.host.stop();
});

test('a reopened window is said as a window', async () => {
  const harness = createHarness({
    worker: createWorkerChrome({ restore: async () => ({ window: { id: 3, tabs: [{}, {}] } }) }),
  });
  const result = stroke(harness, harness.nodes.paragraph, PATHS['D,L']);
  const outcome = await settled(result);
  assert.deepEqual(outcome.detail, { kind: 'window' });
  assert.equal(textOf(harness.shown.at(-1)), 'Reopen closed tab — Reopened the last closed window.');
  harness.host.stop();
});

test('page U,L opens an incognito window: chrome.windows.create({ incognito: true })', async () => {
  const harness = createHarness();
  const result = stroke(harness, harness.nodes.paragraph, PATHS['U,L']);

  assert.equal(result.commandId, NEW_INCOGNITO_WINDOW);
  assert.equal(result.label, 'New incognito window');
  assert.equal(result.simulated, false);
  const outcome = await settled(result);

  assert.deepEqual(harness.worker.calls.create, [{ incognito: true }]);
  assert.deepEqual(harness.worker.calls.restore, []);
  assert.deepEqual(harness.messages[0], { type: MESSAGE_COMMAND, action: ACTION_INCOGNITO_WINDOW });
  assert.equal(outcome.outcome, 'opened');
  assert.equal(textOf(harness.shown.at(-1)), 'New incognito window — Opened an incognito window.');
  assert.equal(harness.shown.at(-1).tone, 'success');
  harness.host.stop();
});

test('link U,L opens the link in an incognito window, with the resolved href', async () => {
  const harness = createHarness();
  const result = stroke(harness, harness.nodes.linkSpan, PATHS['U,L']);
  assert.equal(result.commandId, OPEN_LINK_INCOGNITO);
  assert.equal(result.context, 'link');
  assert.equal(result.label, 'Open in incognito window');
  await settled(result);
  assert.deepEqual(harness.worker.calls.create, [{ incognito: true, url: 'https://example.com/target' }]);
  assert.equal(harness.shown.at(-1).tone, 'success');
  assert.match(textOf(harness.shown.at(-1)), /^Open in incognito window — Opened .* in an incognito window\.$/);
  harness.host.stop();

  // A relative href: the address the browser resolved, never the attribute.
  const relative = createHarness();
  const second = stroke(relative, relative.nodes.relative, PATHS['U,L']);
  await settled(second);
  assert.equal(relative.nodes.relative.getAttribute('href'), '/docs/guide');
  assert.deepEqual(relative.worker.calls.create, [{ incognito: true, url: 'https://example.com/docs/guide' }]);
  assert.equal(relative.messages[0].url, 'https://example.com/docs/guide');
  relative.host.stop();
});

test('the worker refuses an incognito window for anything but a web address', async () => {
  workerChrome = createWorkerChrome();
  for (const url of ['mailto:help@example.com', 'javascript:void(0)', 'data:text/html,hi', '']) {
    const response = await askWorker({ type: MESSAGE_COMMAND, action: ACTION_INCOGNITO_WINDOW, url });
    assert.equal(response.ok, false, url);
  }
  assert.deepEqual(workerChrome.calls.create, [], 'no window was ever opened');
});

/* ------------------------------------------------------------------ *
 * 2. Honest outcomes — never a false success
 * ------------------------------------------------------------------ */

/**
 * @param {object} harness a harness
 * @returns {boolean} whether any success was ever announced
 */
function claimedSuccess(harness) {
  return harness.shown.some((detail) => detail.tone === 'success');
}

test('reopen with nothing to restore says "Nothing to reopen." and nothing else', async () => {
  const harness = createHarness({
    worker: createWorkerChrome({
      restore: async () => {
        throw new Error(NO_SESSIONS_ERROR);
      },
    }),
  });
  const result = stroke(harness, harness.nodes.paragraph, PATHS['D,L']);
  const outcome = await settled(result);

  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, REASON_NOTHING_TO_RESTORE);
  assert.equal(outcome.outcome, 'nothing');
  const last = harness.shown.at(-1);
  assert.equal(textOf(last), 'Reopen closed tab — Nothing to reopen.');
  assert.equal(last.tone, 'error');
  assert.equal(last.holdMs, NOTICE_MS, 'a notice stays up long enough to read');
  assert.equal(claimedSuccess(harness), false);
  harness.host.stop();
});

test('a restore that brings nothing back is "Nothing to reopen.", not "Reopened"', async () => {
  const harness = createHarness({ worker: createWorkerChrome({ restore: async () => undefined }) });
  const outcome = await settled(stroke(harness, harness.nodes.paragraph, PATHS['D,L']));
  assert.equal(outcome.reason, REASON_NOTHING_TO_RESTORE);
  assert.equal(textOf(harness.shown.at(-1)), 'Reopen closed tab — Nothing to reopen.');
  assert.equal(claimedSuccess(harness), false);
  harness.host.stop();
});

test('any other restore failure names the browser\'s reason', async () => {
  const harness = createHarness({
    worker: createWorkerChrome({
      restore: async () => {
        throw new Error('Can not restore sessions in incognito mode.');
      },
    }),
  });
  const outcome = await settled(stroke(harness, harness.nodes.paragraph, PATHS['D,L']));
  assert.equal(outcome.outcome, 'failed');
  assert.equal(
    textOf(harness.shown.at(-1)),
    'Reopen closed tab — the browser reopened nothing (Can not restore sessions in incognito mode.).',
  );
  assert.equal(claimedSuccess(harness), false);
  harness.host.stop();
});

test('without the sessions API, reopen says so and claims nothing', async () => {
  const harness = createHarness({ worker: createWorkerChrome({ noSessions: true }) });
  const outcome = await settled(stroke(harness, harness.nodes.paragraph, PATHS['D,L']));
  assert.equal(outcome.ok, false);
  assert.match(textOf(harness.shown.at(-1)), /^Reopen closed tab — the browser reopened nothing \(.*sessions API\)\.$/);
  assert.equal(claimedSuccess(harness), false);
  harness.host.stop();
});

test('incognito turned off by policy: the notice names the reason, and nothing opens', async () => {
  for (const [path, target, title] of [
    [PATHS['U,L'], 'paragraph', 'New incognito window'],
    [PATHS['U,L'], 'linkSpan', 'Open in incognito window'],
  ]) {
    const harness = createHarness({
      worker: createWorkerChrome({
        create: async () => {
          throw new Error(INCOGNITO_OFF_ERROR);
        },
      }),
    });
    const outcome = await settled(stroke(harness, harness.nodes[target], path));
    assert.equal(outcome.reason, REASON_INCOGNITO_DISABLED);
    assert.equal(outcome.outcome, 'refused');
    const last = harness.shown.at(-1);
    assert.equal(
      textOf(last),
      `${title} — incognito windows are turned off in this browser, by policy or a setting ` +
        `(${INCOGNITO_OFF_ERROR}), so nothing was opened.`,
    );
    assert.equal(last.tone, 'error');
    assert.equal(claimedSuccess(harness), false, title);
    harness.host.stop();
  }
});

test('any other incognito refusal names the browser\'s reason', async () => {
  const harness = createHarness({
    worker: createWorkerChrome({
      create: async () => {
        throw new Error('Browser window is not ready.');
      },
    }),
  });
  const outcome = await settled(stroke(harness, harness.nodes.paragraph, PATHS['U,L']));
  assert.equal(outcome.ok, false);
  assert.equal(
    textOf(harness.shown.at(-1)),
    'New incognito window — the browser did not open an incognito window (Browser window is not ready.).',
  );
  assert.equal(claimedSuccess(harness), false);
  harness.host.stop();
});

test('a window that is not incognito is never reported as one', async () => {
  const harness = createHarness({ worker: createWorkerChrome({ create: async () => ({ id: 5, incognito: false }) }) });
  const outcome = await settled(stroke(harness, harness.nodes.paragraph, PATHS['U,L']));
  assert.equal(outcome.ok, false);
  assert.match(textOf(harness.shown.at(-1)), /not an incognito one/);
  assert.equal(claimedSuccess(harness), false);
  harness.host.stop();
});

test('mailto: and tel: get the "not a web page" notice, and no window opens', async () => {
  const harness = createHarness();
  const cases = [
    [harness.nodes.mailto, '"Email us" is an email link'],
    [harness.nodes.tel, '"Call us" is a phone link'],
  ];
  for (const [target, subject] of cases) {
    const result = stroke(harness, target, PATHS['U,L']);
    assert.equal(result.commandId, OPEN_LINK_INCOGNITO);
    assert.equal(result.ok, false);
    assert.equal(result.simulated, false);
    assert.equal(
      textOf(harness.shown.at(-1)),
      `Open in incognito window — ${subject}, not a web page, so there's no page to open in an incognito window. Click it normally.`,
    );
  }
  await settle();
  assert.deepEqual(harness.messages, [], 'nothing was sent to the worker');
  assert.deepEqual(harness.worker.calls.create, []);
  assert.equal(claimedSuccess(harness), false);
  harness.host.stop();
});

test('a link with no web address, run directly, is refused with the link notice', async () => {
  const harness = createHarness();
  const cases = [
    [harness.nodes.jsHref, 'it runs a script on this page'],
    [harness.nodes.anchorNoHref, 'it works like a button on this page'],
    [null, 'it works like a button on this page'],
  ];
  for (const [target, why] of cases) {
    const result = harness.bridge.execute('link', ['U', 'L'], target);
    assert.equal(result.commandId, OPEN_LINK_INCOGNITO);
    assert.equal(result.ok, false);
    assert.equal(result.label, 'Open in incognito window');
    assert.match(textOf(harness.shown.at(-1)), new RegExp(`\\(${why}\\), so there's no address to open\\. Click it normally\\.$`));
  }
  await settle();
  assert.deepEqual(harness.messages, []);
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * 3. Link U is still Open in new window; the guide shows U,L
 * ------------------------------------------------------------------ */

/**
 * @param {object} node a DOM node
 * @returns {string[]} the text of every node below it
 */
function textsBelow(node) {
  const found = [];
  const walk = (element) => {
    for (const child of element?.children ?? []) {
      if (typeof child.textContent === 'string' && child.textContent.length > 0) found.push(child.textContent);
      walk(child);
    }
  };
  walk(node);
  return found;
}

test('link U still opens a new window on release, and the guide lists U,L by its label', async () => {
  const harness = createHarness();
  const surface = harness.doc.documentElement;
  const target = harness.nodes.linkSpan;
  const press = {
    type: 'pointerdown',
    target,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId: 3,
    clientX: 400,
    clientY: 300,
  };
  harness.win.dispatch(press);
  surface.dispatch(press);
  harness.clock.advance(250);

  // At the bloom: the four link commands and the built-in U,L, labelled.
  assert.equal(harness.host.guide.isVisible(), true);
  const bloom = harness.host.guide.getEntries();
  assert.deepEqual(
    bloom.map((entry) => entry.command).sort(),
    ['bookmark-link', 'copy-link', 'open-in-background-tab', 'open-in-new-window', OPEN_LINK_INCOGNITO].sort(),
  );
  assert.equal(bloom.find((entry) => entry.command === OPEN_LINK_INCOGNITO).label, 'Open in incognito window');
  assert.ok(textsBelow(harness.host.guide.getLayer()).includes('Open in incognito window'), 'the plate reads its label');
  assert.equal(textsBelow(harness.host.guide.getLayer()).includes(OPEN_LINK_INCOGNITO), false, 'never the bare id');

  // After U: release now for a new window, or carry on left for incognito.
  surface.dispatch({ ...press, type: 'pointermove', button: undefined, clientX: 400, clientY: 260 });
  assert.equal(harness.host.pruner.getPrefix().join(','), 'U');
  const pruned = harness.host.pruner.getEntries();
  assert.deepEqual(
    pruned.map((entry) => [entry.command, entry.path.join(','), entry.label]),
    [
      ['open-in-new-window', '', 'Open in new window'],
      [OPEN_LINK_INCOGNITO, 'L', 'Open in incognito window'],
    ],
  );
  assert.ok(textsBelow(harness.host.guide.getLayer()).includes('Open in incognito window'));

  // Released after U alone: FR-05's exact match is the study's link U.
  surface.dispatch({ ...press, type: 'pointerup', buttons: 0, clientX: 400, clientY: 260 });
  const result = harness.host.getLastCommand();
  assert.equal(result.commandId, 'open-in-new-window');
  await settled(result);
  assert.equal(harness.messages.length, 1);
  assert.equal(harness.messages[0].action, ACTION_OPEN_WINDOW);
  assert.equal(harness.worker.calls.create.length, 1);
  const options = harness.worker.calls.create[0];
  assert.equal(options.url, 'https://example.com/target');
  assert.equal('incognito' in options, false, 'a new window, not an incognito one');
  assert.equal(harness.host.guide.getLayer(), null, 'the guide is gone on release');
  harness.host.stop();
});

test('page: the guide shows both built-ins, D still scrolls, and D,L is offered after D', async () => {
  const harness = createHarness();
  const surface = harness.doc.documentElement;
  const press = {
    type: 'pointerdown',
    target: harness.nodes.paragraph,
    button: SECONDARY_BUTTON,
    buttons: 2,
    pointerId: 4,
    clientX: 400,
    clientY: 300,
  };
  harness.win.dispatch(press);
  surface.dispatch(press);
  harness.clock.advance(250);
  const labels = Object.fromEntries(harness.host.guide.getEntries().map((entry) => [entry.command, entry.label]));
  assert.equal(Object.keys(labels).length, 8, 'six study commands and two built-in');
  assert.equal(labels[REOPEN_CLOSED_TAB], 'Reopen closed tab');
  assert.equal(labels[NEW_INCOGNITO_WINDOW], 'New incognito window');

  surface.dispatch({ ...press, type: 'pointermove', button: undefined, clientX: 400, clientY: 340 });
  assert.deepEqual(
    harness.host.pruner.getEntries().map((entry) => entry.command),
    ['scroll-to-bottom', 'close-tab', REOPEN_CLOSED_TAB],
  );
  surface.dispatch({ ...press, type: 'pointerup', buttons: 0, clientX: 400, clientY: 340 });
  assert.equal(harness.host.getLastCommand().commandId, 'scroll-to-bottom', 'page D keeps its slot');
  await settle();
  assert.deepEqual(harness.worker.calls.restore, []);

  assert.equal(stroke(harness, harness.nodes.paragraph, PATHS.U).commandId, 'scroll-to-top', 'page U keeps its slot');
  harness.host.stop();
});

test('labelForCommand: the built-in labels, the study labels unchanged, the id otherwise', () => {
  for (const command of EXTRA_COMMANDS) assert.equal(labelForCommand(command.id), command.label);
  for (const command of COMMANDS) assert.equal(labelForCommand(command.id), command.label);
  assert.equal(labelForCommand('no-such-command'), 'no-such-command');
});

/* ------------------------------------------------------------------ *
 * 4. Custom bindings: occupied slots, and bindable commands
 * ------------------------------------------------------------------ */

/** A `chrome.storage.local` stub that serialises on `set`. */
function createStorageStub() {
  let bytes = {};
  return {
    async get(key) {
      return key in bytes ? { [key]: JSON.parse(JSON.stringify(bytes[key])) } : {};
    },
    async set(items) {
      bytes = { ...bytes, ...JSON.parse(JSON.stringify(items)) };
    },
    bytes: () => bytes,
  };
}

test('collision detection flags a custom binding on page D,L as replacing Reopen closed tab', async () => {
  const report = detectCollisions('page', ['D', 'L']);
  assert.deepEqual(report.kinds, [COLLISION_EQUAL, COLLISION_EXTENSION]);
  assert.equal(report.requiresConfirmation, true);
  const equal = report.collisions.find((collision) => collision.kind === COLLISION_EQUAL);
  assert.equal(equal.commandId, REOPEN_CLOSED_TAB);
  assert.equal(equal.source, SOURCE_BUILT_IN);
  assert.equal(
    equal.message,
    'Replaces an existing binding: D,L in the page context is the built-in gesture for ' +
      '“Reopen closed tab”. Saving binds D,L to your command instead, and “Reopen closed tab” ' +
      'is left with no gesture in this context.',
  );

  // The other two slots are occupied too.
  for (const [context, id] of [
    ['page', NEW_INCOGNITO_WINDOW],
    ['link', OPEN_LINK_INCOGNITO],
  ]) {
    const slot = detectCollisions(context, ['U', 'L']).collisions.find((c) => c.kind === COLLISION_EQUAL);
    assert.equal(slot.commandId, id);
    assert.equal(slot.source, SOURCE_BUILT_IN);
  }
  // And a shorter candidate on the way in is warned about them.
  const prefix = detectCollisions('link', ['U']).collisions.filter((c) => c.kind === COLLISION_PREFIX);
  assert.deepEqual(prefix.map((c) => c.commandId), [OPEN_LINK_INCOGNITO]);

  // The store will not write it without the explicit confirmation (FR-23).
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });
  const warned = await store.save({ context: 'page', tokens: ['D', 'L'], commandId: 'back' });
  assert.equal(warned.status, SAVE_NEEDS_CONFIRMATION);
  assert.deepEqual(storage.bytes(), {});
  const saved = await store.save({ context: 'page', tokens: ['D', 'L'], commandId: 'back' }, { confirmed: true });
  assert.equal(saved.status, SAVE_SAVED);
});

test('a confirmed custom binding on page D,L replaces the built-in, and restore is not called', async () => {
  const binding = validateBinding({ context: 'page', tokens: ['D', 'L'], commandId: 'scroll-to-top' }).binding;
  const harness = createHarness({ bindings: [binding] });
  const entry = effectiveEntries('page', [binding]).find((row) => row.tokens.join(',') === 'D,L');
  assert.equal(entry.commandId, 'scroll-to-top');
  const result = stroke(harness, harness.nodes.paragraph, PATHS['D,L']);
  assert.equal(result.commandId, 'scroll-to-top');
  await settle();
  assert.deepEqual(harness.worker.calls.restore, []);
  harness.host.stop();
});

test('the new commands are bindable like study commands, and a custom binding fires them', async () => {
  const page = bindableCommandsFor('page');
  assert.deepEqual(
    page.filter((row) => row.source === SOURCE_BUILT_IN).map((row) => [row.id, row.label, row.tokens.join(',')]),
    [
      [REOPEN_CLOSED_TAB, 'Reopen closed tab', 'D,L'],
      [NEW_INCOGNITO_WINDOW, 'New incognito window', 'U,L'],
    ],
  );
  assert.deepEqual(
    bindableCommandsFor('link').map((row) => row.id),
    ['open-in-background-tab', 'open-in-new-window', 'copy-link', 'bookmark-link', OPEN_LINK_INCOGNITO],
  );
  assert.equal(bindableCommandsFor('image').some((row) => row.source === SOURCE_BUILT_IN), false);
  assert.equal(bindableCommandsFor('selection').some((row) => row.source === SOURCE_BUILT_IN), false);

  // Per context, as for the study commands: a page command is not bindable on a link.
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });
  const wrong = await store.save({ context: 'link', tokens: ['L', 'U'], commandId: REOPEN_CLOSED_TAB });
  assert.equal(wrong.status, SAVE_INVALID);

  // page L,U is free (L is back, nothing hangs below it), so it extends back
  // and needs one confirmation; it then survives a restart and fires.
  const first = await store.save({ context: 'page', tokens: ['L', 'U'], commandId: REOPEN_CLOSED_TAB });
  assert.equal(first.status, SAVE_NEEDS_CONFIRMATION);
  const saved = await store.save(
    { context: 'page', tokens: ['L', 'U'], commandId: REOPEN_CLOSED_TAB },
    { confirmed: true },
  );
  assert.equal(saved.status, SAVE_SAVED);
  assert.equal(saved.binding.label, 'Reopen closed tab');

  const { bindings } = await createBindingsStore({ storage }).list();
  const harness = createHarness({ bindings });
  const hit = harness.layer.resolve('page', ['L', 'U']);
  assert.deepEqual([hit.commandId, hit.homeContext, hit.homeTokens], [REOPEN_CLOSED_TAB, 'page', ['D', 'L']]);
  const result = stroke(harness, harness.nodes.paragraph, PATHS['L,U']);
  assert.equal(result.commandId, REOPEN_CLOSED_TAB);
  await settled(result);
  assert.deepEqual(harness.worker.calls.restore, [[]]);
  // The built-in slot still works beside the custom one.
  await settled(stroke(harness, harness.nodes.paragraph, PATHS['D,L']));
  assert.equal(harness.worker.calls.restore.length, 2);
  harness.host.stop();
});

/* ------------------------------------------------------------------ *
 * 5. The study vocabulary is unchanged
 * ------------------------------------------------------------------ */

test('the study vocabulary is unchanged: 16 commands, and the testbed trie has no new entries', () => {
  assert.equal(COMMANDS.length, 16);
  assert.equal(VOCABULARY.length, 16);
  assert.equal(Object.isFrozen(COMMANDS), true);

  const trie = createVocabularyTrie();
  assert.deepEqual(
    { page: trie.size('page'), link: trie.size('link'), image: trie.size('image'), selection: trie.size('selection') },
    { page: 6, link: 4, image: 3, selection: 3 },
  );
  for (const command of EXTRA_COMMANDS) {
    assert.equal(getCommand(command.id), null, `${command.id} is not a study command`);
    assert.equal(trie.lookup(command.context, [...command.tokens]).status, MATCH_NONE);
    assert.equal(commandIdFor(command.context, [...command.tokens]), null);
  }

  // Every study gesture keeps its slot in the extension's own trie.
  const layer = createBindingLayer([]);
  for (const command of COMMANDS) {
    const match = layer.trie.lookup(command.context, [...command.tokens]);
    assert.equal(match.status, MATCH_EXACT);
    assert.equal(match.command, command.id);
  }
  assert.notEqual(layer.trie, createVocabularyTrie());
});

test('nothing under src/engine or src/testbed knows the built-in commands exist', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(?:js|css|html)$/.test(entry.name)) files.push(path);
    }
  };
  walk(resolve(PROJECT_ROOT, 'src/engine'));
  walk(resolve(PROJECT_ROOT, 'src/testbed'));
  assert.ok(files.length > 5);
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const needle of ['extra-commands', ...EXTRA_COMMAND_IDS, 'incognito', 'sessions.restore']) {
      assert.equal(source.includes(needle), false, `${file} mentions ${needle}`);
    }
  }
});

test('the manifest: 1.1.0, "sessions" requested, and the registry web-accessible', () => {
  assert.equal(MANIFEST.version, '1.1.0');
  assert.deepEqual(MANIFEST.permissions, [...MANIFEST_PERMISSIONS]);
  assert.ok(MANIFEST.permissions.includes('sessions'));
  assert.ok(MANIFEST.web_accessible_resources[0].resources.includes('extension/extra-commands.js'));
});

test('the options page says PRISM runs in incognito only when the user allows it', () => {
  const html = readFileSync(resolve(PROJECT_ROOT, 'src/extension/options.html'), 'utf8');
  assert.match(html, /doesn't run inside incognito windows unless you turn on “Allow in Incognito”/);
});

test('the options page links to PRISM’s Chrome Web Store reviews: one plain new-tab link, nothing more', () => {
  const html = readFileSync(resolve(PROJECT_ROOT, 'src/extension/options.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const anchors = [...html.matchAll(/<a\b[^>]*>/g)].map(([tag]) => tag);
  assert.equal(anchors.length, 1, 'the page has exactly one link');
  const attribute = (name) => new RegExp(`\\s${name}="([^"]*)"`).exec(anchors[0])?.[1];
  assert.equal(attribute('id'), 'store-review-link');
  // The Store item id is written out: an unpacked copy has a different runtime id.
  assert.equal(attribute('href'), 'https://chromewebstore.google.com/detail/dffefhigobgkdlfhgcogefngbkffkphn/reviews');
  assert.equal(attribute('target'), '_blank');
  assert.equal(attribute('rel'), 'noopener noreferrer');
  assert.equal(/\sping\s*=/.test(anchors[0]), false);
  assert.match(html, />Rate or review PRISM on the Chrome Web Store<\/a\s*>/);
  // A pointer, not a prompt: the script never touches it, so nothing counts uses or asks.
  const script = readFileSync(resolve(PROJECT_ROOT, 'src/extension/options.js'), 'utf8');
  assert.equal(script.includes('store-review-link'), false);
  assert.equal(script.includes('chromewebstore'), false);
});

/* ------------------------------------------------------------------ *
 * 6. The no-SIMULATED sweep, over the new commands
 * ------------------------------------------------------------------ */

/**
 * Record every sign of a simulation on the page: the testbed banner's
 * SIMULATED badge shown, `data-prism-effect="simulated"`, and any text saying
 * "simulated" or "would". Elements created from now on are watched.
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
      if (name === 'data-prism-effect' && String(value) === 'simulated') seen.push('data-prism-effect="simulated"');
      setAttribute(name, value);
    };
    return element;
  };
  return seen;
}

/**
 * @param {object} base the testbed effects adapter
 * @returns {string[]} every call to the three effects that can show SIMULATED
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

/** The worker behaviours the sweep runs every command under. */
const WORKER_MODES = Object.freeze({
  works: () => createWorkerChrome(),
  nothing: () =>
    createWorkerChrome({
      restore: async () => {
        throw new Error(NO_SESSIONS_ERROR);
      },
      create: async () => {
        throw new Error(INCOGNITO_OFF_ERROR);
      },
    }),
  breaks: () =>
    createWorkerChrome({
      restore: async () => {
        throw new Error('Something broke.');
      },
      create: async () => {
        throw new Error('Something broke.');
      },
    }),
  absent: () => createWorkerChrome({ noSessions: true, create: async () => undefined }),
});

test('no built-in command, on any target, under any worker answer, ever shows SIMULATED', async (t) => {
  const harness = createHarness();
  const seen = watchForSimulation(harness.doc);
  const calls = spyOnSimulatingEffects(harness.base);
  const n = harness.nodes;
  const targets = {
    page: [n.paragraph, n.roleLink, n.jsHref, null],
    link: [n.linkSpan, n.relative, n.mailto, n.tel, n.jsHref, n.anchorNoHref, n.roleLink, null],
  };

  // The worker logs a refused link-U window (the "breaks" mode); expected here.
  const warn = console.warn;
  console.warn = () => {};
  t.after(() => {
    console.warn = warn;
  });

  let runs = 0;
  for (const mode of Object.values(WORKER_MODES)) {
    workerChrome = mode();
    // Called directly, with and without something to act on.
    for (const command of EXTRA_COMMANDS) {
      for (const target of targets[command.context]) {
        const result = harness.bridge.execute(command.context, [...command.tokens], target);
        assert.equal(result.commandId, command.id);
        assert.equal(result.simulated, false, `${command.id}: never simulated`);
        await settled(result);
        runs += 1;
      }
    }
    // And drawn, through the host's own context resolution.
    const pressable = [...new Set(Object.values(targets).flat())].filter((target) => target !== null);
    for (const target of pressable) {
      for (const path of [PATHS['D,L'], PATHS['U,L'], PATHS.U]) {
        const result = stroke(harness, target, path);
        assert.equal(result?.simulated ?? false, false);
        await settled(result);
        harness.clock.advance(NOTICE_MS + 1);
      }
    }
  }
  assert.equal(runs, 4 * (4 + 4 + 8));

  assert.deepEqual(seen, [], 'no SIMULATED badge, no "(simulated)" curtain, no "would" wording');
  assert.deepEqual(calls, [], "the testbed's simulate, historyGo and openTab were never reached");
  assert.equal(harness.shown.some((detail) => /simulat|\bwould\b/i.test(textOf(detail))), false);
  assert.deepEqual(harness.errors, []);
  harness.host.stop();
});
