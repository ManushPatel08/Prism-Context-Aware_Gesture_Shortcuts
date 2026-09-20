/**
 * PRISM extension demonstrator — MV3 service worker (SRS FR-21, §3.5, A-3).
 *
 * WHAT IT IS FOR
 * --------------
 * A-3 says the browser-privileged cells of the §3.2 vocabulary are *simulated*
 * in the testbed and "performed natively only in the extension demonstrator".
 * This file is that "natively". A content script cannot call `chrome.tabs`,
 * `chrome.windows` or `chrome.bookmarks`; the service worker can, so the
 * content script asks and the worker performs:
 *
 *   ACTION_BACKGROUND_TAB  link D    chrome.tabs.create({ active: false })
 *   ACTION_OPEN_WINDOW     link U    chrome.windows.create({ url, width, height,
 *                                    left, top }) — sized from the sender's own
 *                                    window (see WINDOW GEOMETRY below), not at
 *                                    Chrome's minimal default
 *   ACTION_BOOKMARK        link R    chrome.bookmarks.create({ title, url })
 *   ACTION_CLOSE_TAB       page D,R  chrome.tabs.remove(sender.tab.id)
 *   ACTION_NEW_TAB         page U,R  chrome.tabs.create()  (the New Tab page)
 *   ACTION_FOREGROUND_TAB            chrome.tabs.create({ active: true })
 *                                    — define, search this, open image in tab,
 *                                      which a page *can* do but only through
 *                                      `window.open`, where a popup blocker may
 *                                      refuse it
 *
 * PERMISSIONS — two, and here is why (MV3 manifests take no comments)
 * -------------------------------------------------------------------
 * `manifest.json` requests exactly `["bookmarks", "storage"]`, the list
 * `commands-bridge.js` exports as `MANIFEST_PERMISSIONS` and the tests assert
 * the manifest against. One reason per permission, both of them:
 *
 *   "bookmarks"   REQUIRED, and spent by exactly one line below:
 *                 `chrome.bookmarks.create` in ACTION_BOOKMARK. It is the only
 *                 API in this file that Chrome gates at all.
 *   "storage"     REQUIRED by FR-22, and spent by exactly two calls — neither
 *                 of them in this file. `bindings.js` does `storage.get(key)`
 *                 and `storage.set({ [key]: … })` against `chrome.storage.local`
 *                 on the single key `prism.custom-bindings`, for the options
 *                 page that records a custom gesture and the content script
 *                 that loads it back. FR-22 demands the binding survive a
 *                 *browser restart*, which rules out every in-page store: a
 *                 content script's `localStorage` belongs to the visited site,
 *                 so it is per-origin, cleared with site data, and invisible to
 *                 the options page. `chrome.storage.local` is the only store
 *                 the two halves share. `chrome.storage.sync` is NOT used: one
 *                 local key, no network, no profile data read.
 *
 * Everything else here is deliberately *unpermissioned*, which is why the
 * manifest asks for nothing else:
 *
 *   chrome.tabs.create / .remove   need no permission. The "tabs" permission
 *                                  buys read access to a tab's url, title and
 *                                  favicon — none of which this file reads.
 *                                  The tab a close acts on is `sender.tab.id`,
 *                                  which every content-script message carries
 *                                  for free.
 *   chrome.windows.create / .get   ungated; there is no "windows" permission.
 *                                  `.get` is read *only* for the sender's own
 *                                  window geometry (below). The `Window` it
 *                                  returns carries no tab urls or titles unless
 *                                  `populate: true` is asked for, which it is
 *                                  not — so the "tabs" permission stays unneeded.
 *   chrome.runtime messaging       ungated.
 *   host permissions               none: the content script's own `matches`
 *                                  are the page access, and nothing here
 *                                  fetches anything.
 *   "downloads"                    NOT requested. `image D` / save image stays
 *                                  simulated, because this task does not
 *                                  implement it and a permission nothing uses
 *                                  cannot be justified.
 *   "unlimitedStorage"             NOT requested. FR-22's bindings are a
 *                                  handful of short token arrays under one key,
 *                                  far inside `storage.local`'s default quota.
 *
 * This file is an ES module (`"type": "module"` in the manifest's background
 * entry), so `import` is legal here — it is the *content script* that is a
 * classic script and cannot use a top-level import (see content.js). The one
 * import is the message protocol, taken from the same module the content script
 * uses so the two halves cannot drift; that module graph reads no DOM global at
 * load time, which is what makes it import-safe in a worker.
 *
 * WINDOW GEOMETRY — why link U measures before it opens
 * ------------------------------------------------------
 * `chrome.windows.create({ url })` with no dimensions opens at Chrome's own
 * minimal default: a small box in a corner. The command ran, but it *looks*
 * broken, and `link U` is the demonstrator's showcase cell (§3.2, FR-21). So
 * the worker reads the geometry of the window the gesture came from —
 * `chrome.windows.get(sender.tab.windowId)`, ungated — and opens the new window
 * at that size, offset by a small cascade so it does not land exactly on top of
 * its parent. The operator's current window is the best available evidence of
 * what they consider a usable size; nothing is hard-coded while a real number
 * can be read.
 *
 * Two fallbacks, because a window the user asked for must still appear:
 *   1. the sender's window cannot be read (no `sender.tab`, a torn-down window,
 *      a rejected `get`) -> explicit FALLBACK_* dimensions;
 *   2. `create` refuses the geometry outright -> a plain `create({ url })`,
 *      Chrome's default size, which is worse-looking but is still a window.
 *
 * The extension root is `src/`, so `src/manifest.json` names this file as
 * `extension/background.js` (DECISIONS.md, "Extension demonstrator — X-T1
 * blocker"). Paths in a service worker are resolved against that root too.
 */

import {
  ACTION_BACKGROUND_TAB,
  ACTION_BOOKMARK,
  ACTION_CLOSE_TAB,
  ACTION_FOREGROUND_TAB,
  ACTION_NEW_TAB,
  ACTION_OPEN_WINDOW,
  ACTIONS,
  MESSAGE_COMMAND,
} from './commands-bridge.js';

/** Message type the content script pings with once, after the host starts. */
const HELLO = 'prism:hello';

/** Reply type, so an operator can see the round trip in the service-worker log. */
const HELLO_ACK = 'prism:hello-ack';

chrome.runtime.onInstalled.addListener((details) => {
  const { name, version } = chrome.runtime.getManifest();
  console.info(`[PRISM] ${name} ${version} installed (${details.reason}); service worker ready.`);
});

/**
 * @param {unknown} value a candidate URL from the content script
 * @returns {string | null} the URL, or null when it is unusable
 */
function urlOrNull(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

// --- new-window geometry (see WINDOW GEOMETRY in the header) ----------------

/** Floor for an inherited size, px: smaller than this is the bug being fixed. */
const MIN_WINDOW_WIDTH = 640;
const MIN_WINDOW_HEIGHT = 480;

/** Used only when the sender's own window cannot be measured. */
const FALLBACK_WINDOW_WIDTH = 1024;
const FALLBACK_WINDOW_HEIGHT = 768;

/** Cascade, px, so the new window is visibly its own window. */
const WINDOW_CASCADE = 24;

/**
 * The geometry a new window should inherit from the window the gesture came
 * from.
 *
 * Never throws and never rejects: an unreadable window is answered with `null`,
 * which the caller turns into the explicit fallback size.
 *
 * @param {object | null} tab `sender.tab`, for its `windowId`
 * @returns {Promise<{width: number, height: number, left?: number, top?: number} | null>}
 *   the inherited geometry, or null when the sender's window cannot be read
 */
async function senderWindowGeometry(tab) {
  if (tab === null || typeof tab !== 'object' || !Number.isInteger(tab.windowId)) return null;

  let parent = null;
  try {
    // `populate` is deliberately absent — no tab list is read, so no "tabs".
    parent = await chrome.windows.get(tab.windowId);
  } catch (error) {
    console.warn('[PRISM] could not read the sender window; using the fallback size', error);
    return null;
  }
  if (parent === null || typeof parent !== 'object') return null;
  if (!Number.isFinite(parent.width) || !Number.isFinite(parent.height)) return null;

  const geometry = {
    width: Math.max(MIN_WINDOW_WIDTH, Math.round(parent.width)),
    height: Math.max(MIN_WINDOW_HEIGHT, Math.round(parent.height)),
  };
  // A maximised parent reports the work area, so the cascade is clamped to keep
  // the new window's origin on screen rather than pushed off the bottom right.
  if (Number.isFinite(parent.left)) {
    geometry.left = Math.max(0, Math.round(parent.left) + WINDOW_CASCADE);
  }
  if (Number.isFinite(parent.top)) {
    geometry.top = Math.max(0, Math.round(parent.top) + WINDOW_CASCADE);
  }
  return geometry;
}

/**
 * Perform one native action (A-3).
 *
 * Every path resolves — never rejects — so the content script always gets an
 * answer it can show the user. A failure is data, not an exception.
 *
 * @param {object} message the request `{ action, url, title }`
 * @param {object} sender the message sender, for `sender.tab.id`
 * @returns {Promise<object>} `{ ok, action, detail | error }`
 */
async function performAction(message, sender) {
  const { action } = message;
  const url = urlOrNull(message.url);
  const tab = sender?.tab ?? null;

  switch (action) {
    case ACTION_BACKGROUND_TAB: {
      // Behind the current tab, immediately after it — the placement no page
      // API can ask for, which is exactly why the testbed simulates this cell.
      const created = await chrome.tabs.create({
        url,
        active: false,
        ...(tab === null
          ? {}
          : { openerTabId: tab.id, windowId: tab.windowId, index: tab.index + 1 }),
      });
      return { ok: true, action, detail: { tabId: created.id, url } };
    }

    case ACTION_FOREGROUND_TAB: {
      const created = await chrome.tabs.create({ url, active: true });
      return { ok: true, action, detail: { tabId: created.id, url } };
    }

    case ACTION_OPEN_WINDOW: {
      // Inherited if it can be measured; an explicit usable size if it cannot.
      // What is never sent is *no* size at all, which is the corner-box bug.
      const inherited = await senderWindowGeometry(tab);
      const geometry = inherited ?? {
        width: FALLBACK_WINDOW_WIDTH,
        height: FALLBACK_WINDOW_HEIGHT,
      };

      try {
        const created = await chrome.windows.create({ url, focused: true, ...geometry });
        return {
          ok: true,
          action,
          detail: { windowId: created?.id ?? null, url, geometry, inherited: inherited !== null },
        };
      } catch (error) {
        // The user asked for a window; a refused size must not cost them one.
        console.warn('[PRISM] new-window geometry refused; opening at the browser default', error);
        const created = await chrome.windows.create({ url, focused: true });
        return {
          ok: true,
          action,
          detail: { windowId: created?.id ?? null, url, geometry: null, inherited: false },
        };
      }
    }

    case ACTION_NEW_TAB: {
      // No `url`: Chrome opens its own New Tab page, the privileged URL a page
      // may not navigate to.
      const created = await chrome.tabs.create({ active: true });
      return { ok: true, action, detail: { tabId: created.id } };
    }

    case ACTION_CLOSE_TAB: {
      if (tab === null || !Number.isInteger(tab.id)) {
        return { ok: false, action, error: 'no tab to close' };
      }
      // Answer *before* the tab goes: closing it tears down the content script
      // and the message channel with it.
      const tabId = tab.id;
      queueMicrotask(() => {
        chrome.tabs.remove(tabId).catch((error) => {
          console.warn('[PRISM] close tab failed', error);
        });
      });
      return { ok: true, action, detail: { tabId } };
    }

    case ACTION_BOOKMARK: {
      // The one gated call in this file: "bookmarks", and nothing else.
      const created = await chrome.bookmarks.create({
        title: typeof message.title === 'string' && message.title.length > 0 ? message.title : url,
        url,
      });
      return { ok: true, action, detail: { bookmarkId: created.id, url } };
    }

    default:
      return { ok: false, action: String(action), error: 'unknown action' };
  }
}

/**
 * The one message entry point: the content script's hello, and the native
 * command requests.
 *
 * Returning `true` keeps the channel open for the asynchronous
 * `sendResponse` — without it Chrome closes it and the content script's status
 * surface would report a failure for a command that actually ran.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message === null || typeof message !== 'object') return undefined;

  if (message.type === HELLO) {
    const { version } = chrome.runtime.getManifest();
    console.info('[PRISM] the technique reported live in a content script', {
      url: sender?.tab?.url ?? sender?.url ?? message.url ?? '(unknown)',
    });
    sendResponse({ type: HELLO_ACK, version });
    return undefined;
  }

  if (message.type !== MESSAGE_COMMAND) return undefined;

  if (!ACTIONS.includes(message.action)) {
    // A malformed message never reaches a `chrome.*` call.
    sendResponse({ ok: false, action: String(message.action), error: 'unsupported action' });
    return undefined;
  }

  performAction(message, sender)
    .then((response) => sendResponse(response))
    .catch((error) => {
      console.warn('[PRISM] native command failed', message.action, error);
      sendResponse({
        ok: false,
        action: message.action,
        error: error && error.message ? String(error.message) : String(error),
      });
    });
  return true;
});
