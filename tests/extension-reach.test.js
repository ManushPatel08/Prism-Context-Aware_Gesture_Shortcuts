/**
 * W-T34 — two reach fixes on the service-worker and command side of the
 * extension demonstrator (SRS FR-21).
 *
 *   (a) Tabs open before install or update get PRISM without a reload:
 *       `onInstalled` (`install`, `update`) injects `extension/content.js`
 *       into every http(s) tab with `allFrames: true`, skips discarded and
 *       url-less tabs, survives a refused tab, and does nothing for any other
 *       reason.
 *   (b) Back/Forward from inside an iframe move the *tab*: the content script
 *       sends ACTION_GO_BACK / ACTION_GO_FORWARD, the worker calls
 *       `chrome.tabs.goBack` / `goForward` on `sender.tab.id`, and "Went back
 *       one page" is said only when that resolved.
 *   (c) The top frame is unchanged: it never dispatches, and keeps W-T19 /
 *       W-T23's history path (those tests live in extension-host.test.js and
 *       must still pass untouched).
 *
 * Everything runs under plain Node against a stubbed `chrome` global. Node's
 * test runner gives each file its own process, so the worker imported here is
 * this file's alone.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ACTION_GO_BACK,
  ACTION_GO_FORWARD,
  ACTIONS,
  MESSAGE_COMMAND,
  NATIVE_ACTION_BY_COMMAND,
  NO_HISTORY_ENTRY,
  URL_ACTIONS,
  createExtensionEffects,
  createRuntimeDispatch,
  isSubFrame,
} from '../src/extension/commands-bridge.js';
import { createCommandRunner, createRecordingEffects } from '../src/testbed/commands.js';

/* ------------------------------------------------------------------ *
 * The worker, behind a forwarding chrome stub
 * ------------------------------------------------------------------ */

/** The stub the running test installed; every `chrome.*` call forwards to it. */
let current = null;

/** The worker's listeners, captured when `background.js` loads. */
const listeners = { installed: null, message: null };

/**
 * Import the service worker once, behind a `chrome` global that forwards to
 * whichever stub the running test installed.
 *
 * @returns {Promise<typeof listeners>} the captured listeners
 */
async function loadWorker() {
  if (listeners.installed !== null) return listeners;
  globalThis.chrome = {
    runtime: {
      getManifest: () => ({ name: 'PRISM', version: '9.9.9' }),
      onInstalled: {
        addListener: (handler) => {
          listeners.installed = handler;
        },
      },
      onMessage: {
        addListener: (handler) => {
          listeners.message = handler;
        },
      },
    },
    tabs: {
      query: (info) => current.tabs.query(info),
      goBack: (tabId) => current.tabs.goBack(tabId),
      goForward: (tabId) => current.tabs.goForward(tabId),
    },
    get scripting() {
      return current?.scripting;
    },
  };
  await import('../src/extension/background.js');
  assert.equal(typeof listeners.installed, 'function', 'the worker registers onInstalled');
  assert.equal(typeof listeners.message, 'function', 'the worker registers onMessage');
  return listeners;
}

/**
 * A stub `chrome` for one test, recording every call.
 *
 * @param {object} [options]
 * @param {object[]} [options.tabs] what `tabs.query` resolves to
 * @param {(tabId: number) => unknown} [options.inject] per-tab injection outcome; throw to refuse
 * @param {(tabId: number) => unknown} [options.goBack] `tabs.goBack` outcome; throw to reject
 * @param {(tabId: number) => unknown} [options.goForward] `tabs.goForward` outcome
 * @param {boolean} [options.queryFails] reject `tabs.query`
 * @param {boolean} [options.noScripting] no `chrome.scripting` (the permission is missing)
 * @returns {object} the stub, with `queries`, `injections`, `backs`, `forwards`
 */
function createStub({
  tabs = [],
  inject = () => [{ frameId: 0 }],
  goBack = () => undefined,
  goForward = () => undefined,
  queryFails = false,
  noScripting = false,
} = {}) {
  const stub = { queries: [], injections: [], backs: [], forwards: [] };
  stub.tabs = {
    async query(info) {
      stub.queries.push(info);
      if (queryFails) throw new Error('tabs.query is unavailable');
      return tabs;
    },
    async goBack(tabId) {
      stub.backs.push(tabId);
      return goBack(tabId);
    },
    async goForward(tabId) {
      stub.forwards.push(tabId);
      return goForward(tabId);
    },
  };
  stub.scripting = noScripting
    ? undefined
    : {
        async executeScript(injection) {
          stub.injections.push(injection);
          return inject(injection.target.tabId);
        },
      };
  return stub;
}

/**
 * Run `body` with the worker's console captured.
 *
 * @param {() => Promise<unknown>} body the work
 * @returns {Promise<{value: unknown, logged: {level: string, text: string}[]}>}
 *   what the body returned, and every console line it produced
 */
async function captureConsole(body) {
  const logged = [];
  const saved = {};
  for (const level of ['info', 'warn', 'error', 'log', 'debug']) {
    saved[level] = console[level];
    console[level] = (...args) => logged.push({ level, text: args.map(String).join(' ') });
  }
  try {
    return { value: await body(), logged };
  } finally {
    Object.assign(console, saved);
  }
}

/**
 * Fire `onInstalled` and wait for the injection loop to finish.
 *
 * @param {string | undefined} reason `details.reason`
 * @returns {Promise<{value: object, logged: object[]}>} the report and the console
 */
async function fireInstalled(reason) {
  const { installed } = await loadWorker();
  return captureConsole(() => installed({ reason }));
}

/**
 * @param {object} message the content script's request
 * @param {object} sender the message sender
 * @returns {Promise<object>} the worker's response
 */
async function askWorker(message, sender) {
  const { message: onMessage } = await loadWorker();
  return new Promise((resolve) => {
    const kept = onMessage(message, sender, resolve);
    assert.equal(kept, true, 'the worker keeps the channel open for its answer');
  });
}

/** A spread of open tabs, every kind the loop must tell apart. */
const OPEN_TABS = Object.freeze([
  { id: 11, url: 'https://example.com/article', discarded: false },
  { id: 12, url: 'http://intranet.local/wiki', discarded: false },
  { id: 13, url: 'https://news.example.org/', discarded: true },
  { id: 14, discarded: false }, // url unreadable
  { id: 15, url: 'chrome://settings/', discarded: false },
  { id: -1, url: 'https://devtools.example/', discarded: false }, // TAB_ID_NONE
  { id: 16, url: 'https://chromewebstore.google.com/detail/prism', discarded: false },
  { id: 17, url: 'https://docs.example.com/d/1', discarded: false },
]);

/* ------------------------------------------------------------------ *
 * (a) onInstalled injects into tabs that were already open
 * ------------------------------------------------------------------ */

for (const reason of ['install', 'update']) {
  test(`(a) onInstalled "${reason}" injects content.js into every http(s) tab, all frames`, async () => {
    current = createStub({ tabs: OPEN_TABS });
    const { value: report, logged } = await fireInstalled(reason);

    // The url filter needs no "tabs" permission: the host permissions cover it.
    assert.deepEqual(current.queries, [{ url: ['http://*/*', 'https://*/*'] }]);
    assert.deepEqual(
      current.injections.map((injection) => injection.target.tabId),
      [11, 12, 16, 17],
      'every live, readable http(s) tab, in order',
    );
    for (const injection of current.injections) {
      assert.deepEqual(injection, {
        target: { tabId: injection.target.tabId, allFrames: true },
        files: ['extension/content.js'],
      });
    }
    assert.deepEqual(report.injected, [11, 12, 16, 17]);
    assert.equal(report.skipped, 4, 'discarded, url-less, chrome: and TAB_ID_NONE are skipped');
    assert.deepEqual(report.failed, []);
    assert.equal(logged.some((line) => line.level === 'warn' || line.level === 'error'), false);
  });
}

test('(a) a discarded tab is never injected, even with an http(s) url', async () => {
  current = createStub({ tabs: [{ id: 21, url: 'https://example.com/', discarded: true }] });
  const { value: report } = await fireInstalled('install');
  assert.deepEqual(current.injections, []);
  assert.equal(report.skipped, 1);
});

test('(a) a tab whose url cannot be read is skipped, not guessed at', async () => {
  current = createStub({
    tabs: [
      { id: 31 },
      { id: 32, url: '' },
      { id: 33, url: 'not a url' },
      { id: 34, url: 'https://example.com/ok' },
    ],
  });
  const { value: report } = await fireInstalled('update');
  assert.deepEqual(current.injections.map((injection) => injection.target.tabId), [34]);
  assert.equal(report.skipped, 3);
});

test('(a) a rejected injection on one tab does not stop the rest, and nothing is logged as a fault', async () => {
  current = createStub({
    tabs: [
      { id: 41, url: 'https://a.example/' },
      { id: 42, url: 'https://chromewebstore.google.com/' },
      { id: 43, url: 'https://b.example/' },
      { id: 44, url: 'https://c.example/' },
    ],
    inject: (tabId) => {
      if (tabId === 42) throw new Error('The extensions gallery cannot be scripted.');
      if (tabId === 43) return Promise.reject(new Error('Frame with ID 0 is showing error page'));
      return [{ frameId: 0 }];
    },
  });
  const { value: report, logged } = await fireInstalled('install');
  assert.deepEqual(
    current.injections.map((injection) => injection.target.tabId),
    [41, 42, 43, 44],
    'every tab was attempted, in order',
  );
  assert.deepEqual(report.injected, [41, 44]);
  assert.deepEqual(report.failed, [42, 43]);
  assert.equal(
    logged.some((line) => line.level === 'warn' || line.level === 'error'),
    false,
    'a refused tab is expected; it is never a warning or an error',
  );
});

for (const reason of ['chrome_update', 'shared_module_update', undefined]) {
  test(`(a) onInstalled "${String(reason)}" injects nothing and queries no tabs`, async () => {
    current = createStub({ tabs: OPEN_TABS });
    const { value: report } = await fireInstalled(reason);
    assert.deepEqual(current.queries, [], 'tabs.query is never called');
    assert.deepEqual(current.injections, []);
    assert.deepEqual(report.injected, []);
  });
}

test('(a) a failing tabs.query resolves quietly and injects nothing', async () => {
  current = createStub({ tabs: OPEN_TABS, queryFails: true });
  const { value: report, logged } = await fireInstalled('install');
  assert.equal(current.queries.length, 1);
  assert.deepEqual(current.injections, []);
  assert.deepEqual(report.injected, []);
  assert.equal(logged.some((line) => line.level === 'warn' || line.level === 'error'), false);
});

test('(a) without chrome.scripting (no permission) it does nothing and never throws', async () => {
  current = createStub({ tabs: OPEN_TABS, noScripting: true });
  const { value: report } = await fireInstalled('update');
  assert.deepEqual(current.queries, []);
  assert.deepEqual(report.injected, []);
});

/* ------------------------------------------------------------------ *
 * The content-script side: a frame, a page, and the effects
 * ------------------------------------------------------------------ */

/**
 * A window shim. `frame` decides what `top` is: `'top'` -> itself, `'sub'` ->
 * another window, `'throws'` -> a getter that throws, `'absent'` -> no `top`
 * at all (the shape every extension-host.test.js window has).
 *
 * @param {'top' | 'sub' | 'throws' | 'absent'} frame the frame kind
 * @returns {object} the window
 */
function createWindow(frame) {
  const timers = [];
  const win = {
    addEventListener() {},
    removeEventListener() {},
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    clearTimeout() {},
    timers,
  };
  if (frame === 'top') win.top = win;
  if (frame === 'sub') win.top = { name: 'the top window' };
  if (frame === 'throws') {
    Object.defineProperty(win, 'top', {
      get() {
        throw new Error('SecurityError: Blocked a frame from accessing a cross-origin frame.');
      },
    });
  }
  return win;
}

/**
 * The frame's own history and Navigation API, recording every touch, so a
 * sub-frame can be shown never to consult them.
 *
 * @param {object} [state] `{ canGoBack, canGoForward, entries, length }`
 * @returns {{history: object, navigation: object, touches: string[]}} the stubs
 */
function createFrameHistory({ canGoBack = true, canGoForward = true, entries = 3, length = 3 } = {}) {
  const touches = [];
  const history = {
    get length() {
      touches.push('history.length');
      return length;
    },
    go(delta) {
      touches.push(`history.go(${delta})`);
    },
  };
  const navigation = {
    get canGoBack() {
      touches.push('navigation.canGoBack');
      return canGoBack;
    },
    get canGoForward() {
      touches.push('navigation.canGoForward');
      return canGoForward;
    },
    entries() {
      touches.push('navigation.entries');
      return Array.from({ length: entries }, (_, index) => ({ index }));
    },
  };
  return { history, navigation, touches };
}

/**
 * The extension effects, wired as content.js wires them, over shims.
 *
 * @param {object} options
 * @param {'top' | 'sub' | 'throws' | 'absent'} options.frame the frame kind
 * @param {(request: object) => Promise<object>} [options.dispatch] the dispatcher
 * @param {object} [options.historyState] the frame history's state
 * @returns {object} `{ effects, requests, shown, touches, win, base }`
 */
function createEffects({ frame, dispatch, historyState } = {}) {
  const requests = [];
  const shown = [];
  const win = createWindow(frame);
  const { history, navigation, touches } = createFrameHistory(historyState);
  const base = createRecordingEffects();
  const effects = createExtensionEffects({
    base,
    dispatch:
      dispatch ??
      (async (request) => {
        requests.push(request);
        return { ok: true, action: request.action };
      }),
    announcer: { announce: (detail) => shown.push(detail) },
    history,
    navigation,
    win,
    doc: null,
    clipboard: null,
  });
  return { effects, requests, shown, touches, win, base };
}

/**
 * @param {object} detail an announcement
 * @returns {string} the status line it renders
 */
function textOf(detail) {
  return detail.message ? `${detail.title} — ${detail.message}` : String(detail.title);
}

/**
 * @param {object[]} shown every announcement
 * @returns {boolean} whether any "went back/forward" success was ever claimed
 */
function claimedMove(shown) {
  return shown.some((detail) => /^Went (back|forward)/.test(detail.message ?? ''));
}

test('isSubFrame: only a window whose top is another window (or will not say) is a sub-frame', () => {
  assert.equal(isSubFrame(createWindow('sub')), true);
  assert.equal(isSubFrame(createWindow('throws')), true, 'unprovable is not the top');
  assert.equal(isSubFrame(createWindow('top')), false);
  assert.equal(isSubFrame(createWindow('absent')), false, 'a shim with no top stays on the top-frame path');
  assert.equal(isSubFrame({ top: null }), false, 'a detached frame');
  assert.equal(isSubFrame(null), false);
  assert.equal(isSubFrame(undefined), false);
});

test('the worker accepts the two traversal actions; they are not link, URL or simulated-cell actions', () => {
  assert.equal(ACTION_GO_BACK, 'go-back');
  assert.equal(ACTION_GO_FORWARD, 'go-forward');
  assert.ok(ACTIONS.includes(ACTION_GO_BACK));
  assert.ok(ACTIONS.includes(ACTION_GO_FORWARD));
  assert.equal(URL_ACTIONS.includes(ACTION_GO_BACK), false);
  assert.equal(Object.values(NATIVE_ACTION_BY_COMMAND).includes(ACTION_GO_BACK), false);
  assert.equal(Object.values(NATIVE_ACTION_BY_COMMAND).includes(ACTION_GO_FORWARD), false);
  assert.ok(NO_HISTORY_ENTRY.test('Cannot find a next page in history.'));
});

/* ------------------------------------------------------------------ *
 * (b) a sub-frame's Back/Forward moves the tab, through the worker
 * ------------------------------------------------------------------ */

test('(b) sub-frame Back dispatches go-back to the worker and never touches the frame history', async () => {
  const harness = createEffects({ frame: 'sub' });
  const effect = harness.effects.historyGo({ delta: -1, commandId: 'back' });

  assert.deepEqual(harness.requests, [{ action: ACTION_GO_BACK }]);
  assert.deepEqual(harness.touches, [], 'history and navigation describe the frame; neither is read');
  assert.deepEqual(harness.base.calls, [], "the testbed's guarded historyGo is never reached");
  assert.equal(effect.type, 'history');
  assert.equal(effect.native, true);
  assert.equal(effect.frame, 'sub');
  assert.equal(effect.delta, -1);
  assert.equal(effect.pending, true);
  assert.equal(textOf(harness.shown.at(-1)), 'Back — going back…');
  assert.equal(claimedMove(harness.shown), false, 'nothing is claimed before the worker answers');

  assert.deepEqual(await effect.done, { navigated: true, via: 'chrome.tabs.goBack' });
  assert.equal(textOf(harness.shown.at(-1)), 'Back — Went back one page.');
  assert.equal(harness.shown.at(-1).tone, 'success');
});

test('(b) sub-frame Forward dispatches go-forward', async () => {
  const harness = createEffects({ frame: 'sub' });
  const effect = harness.effects.historyGo({ delta: 1, commandId: 'forward' });
  assert.deepEqual(harness.requests, [{ action: ACTION_GO_FORWARD }]);
  assert.deepEqual(harness.touches, []);
  assert.deepEqual(await effect.done, { navigated: true, via: 'chrome.tabs.goForward' });
  assert.equal(textOf(harness.shown.at(-1)), 'Forward — Went forward one page.');
});

test('(b) a frame whose top cannot be read takes the tab route too', async () => {
  const harness = createEffects({ frame: 'throws' });
  const effect = harness.effects.historyGo({ delta: -1 });
  assert.deepEqual(harness.requests, [{ action: ACTION_GO_BACK }]);
  assert.deepEqual(harness.touches, []);
  assert.equal((await effect.done).navigated, true);
});

test('(b) a "no next page" rejection says there is nothing to go back to, never success', async () => {
  const harness = createEffects({
    frame: 'sub',
    dispatch: async (request) => ({ ok: false, action: request.action, error: 'Cannot find a next page in history.' }),
  });
  const effect = harness.effects.historyGo({ delta: -1 });
  const outcome = await effect.done;
  assert.equal(outcome.navigated, false);
  assert.equal(outcome.via, null);
  assert.equal(textOf(harness.shown.at(-1)), 'Back — nothing to go back to.');
  assert.equal(harness.shown.at(-1).tone, 'error');
  assert.equal(claimedMove(harness.shown), false);
});

test('(b) any other failure is reported as itself, never as a move', async () => {
  const harness = createEffects({
    frame: 'sub',
    dispatch: async (request) => ({ ok: false, action: request.action, error: 'No tab with id: 9.' }),
  });
  const outcome = await harness.effects.historyGo({ delta: 1 }).done;
  assert.equal(outcome.navigated, false);
  assert.equal(
    textOf(harness.shown.at(-1)),
    'Forward — the browser did not go forward (No tab with id: 9.), so nothing happened.',
  );
  assert.equal(claimedMove(harness.shown), false);
});

test('(b) a dispatcher that throws or rejects is an honest notice, never an unhandled rejection', async () => {
  const throwing = createEffects({
    frame: 'sub',
    dispatch: () => {
      throw new Error('port closed');
    },
  });
  const thrown = await throwing.effects.historyGo({ delta: -1 }).done;
  assert.equal(thrown.navigated, false);
  assert.match(textOf(throwing.shown.at(-1)), /^Back — the browser did not go back \(port closed\)/);

  const rejecting = createEffects({ frame: 'sub', dispatch: () => Promise.reject(new Error('worker asleep')) });
  const rejected = await rejecting.effects.historyGo({ delta: -1 }).done;
  assert.equal(rejected.navigated, false);
  assert.equal(claimedMove(rejecting.shown), false);
});

test('(b) an invalidated context stays silent after the pending line; the context guard speaks', async () => {
  const harness = createEffects({
    frame: 'sub',
    dispatch: async (request) => ({ ok: false, invalidated: true, action: request.action, error: 'extension context invalidated' }),
  });
  const outcome = await harness.effects.historyGo({ delta: -1 }).done;
  assert.equal(outcome.navigated, false);
  assert.equal(outcome.invalidated, true);
  assert.deepEqual(harness.shown.map(textOf), ['Back — going back…']);
});

test('(b) page L drawn in a sub-frame runs through the runner to the worker', async () => {
  const harness = createEffects({ frame: 'sub' });
  const runner = createCommandRunner({ effects: harness.effects });
  const result = runner.execute('page', ['L'], null);
  assert.equal(result.commandId, 'back');
  assert.equal(result.simulated, false);
  assert.deepEqual(harness.requests, [{ action: ACTION_GO_BACK }]);
  assert.equal((await result.effect.done).navigated, true);
});

/* ------------------------------------------------------------------ *
 * (b) end to end: the content script's dispatcher -> the worker
 * ------------------------------------------------------------------ */

/**
 * A runtime whose `sendMessage` is answered by the real worker's listener,
 * with the sender a content script in a sub-frame of tab 42 would carry.
 *
 * @param {object} sender the message sender
 * @returns {object} `{ sendMessage, sent }`
 */
function createWorkerRuntime(sender) {
  const sent = [];
  return {
    id: 'prism-extension-id',
    sent,
    async sendMessage(message) {
      sent.push(message);
      return askWorker(message, sender);
    },
  };
}

/** What Chrome attaches to a message from a content script in an iframe. */
const FRAME_SENDER = Object.freeze({
  tab: Object.freeze({ id: 42, windowId: 3, index: 1, url: 'https://host.example/' }),
  frameId: 7,
  url: 'https://embed.example/widget',
});

test('(b) end to end: a sub-frame Back reaches chrome.tabs.goBack with the sender tab id', async () => {
  current = createStub();
  const runtime = createWorkerRuntime(FRAME_SENDER);
  const harness = createEffects({
    frame: 'sub',
    dispatch: createRuntimeDispatch({ runtime, isContextValid: () => true }),
  });
  const effect = harness.effects.historyGo({ delta: -1 });
  const outcome = await effect.done;

  assert.deepEqual(runtime.sent, [{ type: MESSAGE_COMMAND, action: ACTION_GO_BACK }]);
  assert.deepEqual(current.backs, [42], "the sender's own tab");
  assert.deepEqual(current.forwards, []);
  assert.deepEqual(outcome, { navigated: true, via: 'chrome.tabs.goBack' });
  assert.equal(textOf(harness.shown.at(-1)), 'Back — Went back one page.');
});

test('(b) end to end: a sub-frame Forward reaches chrome.tabs.goForward', async () => {
  current = createStub();
  const harness = createEffects({
    frame: 'sub',
    dispatch: createRuntimeDispatch({ runtime: createWorkerRuntime(FRAME_SENDER) }),
  });
  await harness.effects.historyGo({ delta: 1 }).done;
  assert.deepEqual(current.forwards, [42]);
  assert.deepEqual(current.backs, []);
  assert.equal(textOf(harness.shown.at(-1)), 'Forward — Went forward one page.');
});

test('(b) end to end: goBack rejecting gives an honest notice, and the worker logs no fault', async () => {
  current = createStub({
    goBack: () => {
      throw new Error('Cannot find a next page in history.');
    },
  });
  const harness = createEffects({
    frame: 'sub',
    dispatch: createRuntimeDispatch({ runtime: createWorkerRuntime(FRAME_SENDER) }),
  });
  const { value: outcome, logged } = await captureConsole(() => harness.effects.historyGo({ delta: -1 }).done);
  assert.deepEqual(current.backs, [42]);
  assert.equal(outcome.navigated, false);
  assert.equal(textOf(harness.shown.at(-1)), 'Back — nothing to go back to.');
  assert.equal(claimedMove(harness.shown), false);
  assert.deepEqual(logged, [], 'an expected "no page behind" is not a warning');
});

test('(b) the worker answers a traversal with no sender tab without calling chrome.tabs', async () => {
  current = createStub();
  const response = await askWorker({ type: MESSAGE_COMMAND, action: ACTION_GO_BACK }, { frameId: 0 });
  assert.deepEqual(response, { ok: false, action: ACTION_GO_BACK, error: 'no tab to move' });
  assert.deepEqual(current.backs, []);
});

test('(b) the worker reports goForward success with the tab and frame it came from', async () => {
  current = createStub();
  const response = await askWorker({ type: MESSAGE_COMMAND, action: ACTION_GO_FORWARD }, FRAME_SENDER);
  assert.deepEqual(response, { ok: true, action: ACTION_GO_FORWARD, detail: { tabId: 42, frameId: 7 } });
  assert.deepEqual(current.forwards, [42]);
});

/* ------------------------------------------------------------------ *
 * (c) the top frame is exactly as it was
 * ------------------------------------------------------------------ */

for (const frame of ['top', 'absent']) {
  test(`(c) top frame (${frame === 'top' ? 'top === window' : 'no top on the window'}): Back uses history.go and never dispatches`, () => {
    const harness = createEffects({ frame, historyState: { canGoBack: true } });
    const effect = harness.effects.historyGo({ delta: -1, commandId: 'back' });
    assert.deepEqual(harness.requests, [], 'the worker is never asked');
    assert.ok(harness.touches.includes('history.go(-1)'));
    assert.equal(effect.navigated, true);
    assert.equal('frame' in effect, false);
    assert.equal(textOf(harness.shown.at(-1)), 'Back — Went back one page.');
  });

  test(`(c) top frame (${frame}): canGoForward false still says nothing ahead and does not call history.go`, () => {
    const harness = createEffects({ frame, historyState: { canGoForward: false, entries: 1, length: 1 } });
    const effect = harness.effects.historyGo({ delta: 1, commandId: 'forward' });
    assert.deepEqual(harness.requests, []);
    assert.equal(harness.touches.some((touch) => touch.startsWith('history.go')), false);
    assert.equal(effect.navigated, false);
    assert.equal(textOf(harness.shown.at(-1)), 'Forward — nothing to go forward to.');
  });
}

test('(c) top frame with no history still says it did nothing (W-T28), without dispatching', () => {
  const shown = [];
  const requests = [];
  const effects = createExtensionEffects({
    base: createRecordingEffects(),
    dispatch: async (request) => {
      requests.push(request);
      return { ok: true };
    },
    announcer: { announce: (detail) => shown.push(detail) },
    win: createWindow('top'),
  });
  const effect = effects.historyGo({ delta: -1 });
  assert.equal(effect.ok, false);
  assert.deepEqual(requests, []);
  assert.equal(textOf(shown.at(-1)), "Back — PRISM can't reach this page's history, so nothing happened.");
});
