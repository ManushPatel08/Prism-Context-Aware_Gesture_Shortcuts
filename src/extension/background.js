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
 *   ACTION_DOWNLOAD        image D   chrome.downloads.download({ url, filename,
 *                                    saveAs: false }) — the default Downloads
 *                                    folder, no dialog; then waits (bounded) for
 *                                    the download to finish so "Saved" is true
 *   ACTION_IMAGE_PNG       image L   fetch(the image address) -> createImageBitmap
 *                                    -> OffscreenCanvas.convertToBlob(PNG) ->
 *                                    base64 back to the content script, which
 *                                    writes it to the clipboard
 *   ACTION_GO_BACK         page L    chrome.tabs.goBack(sender.tab.id)
 *   ACTION_GO_FORWARD      page R    chrome.tabs.goForward(sender.tab.id)
 *                                    — sent only from inside an iframe, where
 *                                    the frame's history is not the tab's
 *                                    (W-T34); the top frame uses its own
 *
 * And the extension's own built-in commands (W-T36, `extra-commands.js`),
 * which are not study cells at all:
 *
 *   ACTION_REOPEN_CLOSED_TAB  page D,L  chrome.sessions.restore() — no
 *                                       argument: the browser's own most
 *                                       recently closed tab or window. An
 *                                       empty closed list is answered as
 *                                       REASON_NOTHING_TO_RESTORE
 *   ACTION_INCOGNITO_WINDOW   page U,L  chrome.windows.create({ incognito: true })
 *                             link U,L  chrome.windows.create({ incognito: true, url })
 *                                       — web addresses only; incognito turned
 *                                       off by policy is answered as
 *                                       REASON_INCOGNITO_DISABLED
 *
 * TABS OPEN BEFORE INSTALL OR UPDATE (W-T34)
 * ------------------------------------------
 * Chrome injects manifest content scripts only into pages loaded *after* the
 * extension is. Tabs already open when PRISM is installed or updated have no
 * live content script, so gestures silently do nothing there until a reload.
 * `onInstalled` (reasons `install` and `update`, nothing else) therefore runs
 * `injectIntoOpenTabs`: `chrome.tabs.query({ url: http/https patterns })`,
 * then `chrome.scripting.executeScript({ allFrames: true, files:
 * [content.js] })` on each. The url filter works without the "tabs"
 * permission because the host permissions cover those URLs, and a tab's `url`
 * is returned for the same reason; a tab whose url still cannot be read, a
 * discarded tab, and any non-http(s) tab are skipped. Each injection is
 * awaited in turn and its failure (the Web Store, an error page, a tab that
 * closed) is swallowed: it never stops the loop and is never shown to the
 * user. `content.js` itself takes care of a dead orphan from the old version.
 *
 * PERMISSIONS — five, plus host access, and here is why (MV3 manifests take
 * no comments)
 * -------------------------------------------------------------------
 * `manifest.json` requests exactly `["bookmarks", "storage", "downloads",
 * "scripting", "sessions"]`, the list `commands-bridge.js` exports as
 * `MANIFEST_PERMISSIONS` and the tests assert the manifest against, and
 * `host_permissions` for `http://` and `https://` on every host. One reason
 * per permission, every one of them:
 *
 *   "bookmarks"   REQUIRED, and spent by exactly one line below:
 *                 `chrome.bookmarks.create` in ACTION_BOOKMARK.
 *   "sessions"    REQUIRED by page D,L (W-T36), and spent by exactly one line
 *                 below: `chrome.sessions.restore()` in
 *                 ACTION_REOPEN_CLOSED_TAB, with no argument, so the browser
 *                 picks its own most recent closed tab or window. The
 *                 recently-closed list is never read or listed, and the answer
 *                 sent back says only whether a tab or a window came back — not
 *                 its address or title, which the content script would show in
 *                 a page another site's scripts can read. On its own it adds no
 *                 install warning.
 *   "scripting"   REQUIRED by W-T34, and spent only in `injectIntoOpenTabs`:
 *                 `chrome.scripting.executeScript` with the extension's own
 *                 `extension/content.js`, into tabs that were open before an
 *                 install or update. No code string, no function built from
 *                 page data, nothing read back from the page.
 *   "downloads"   REQUIRED by image D (save image), and spent only in
 *                 ACTION_DOWNLOAD: `chrome.downloads.download` with
 *                 `saveAs: false` — A-3's "save to disk without a dialog" — plus
 *                 `chrome.downloads.search` and `onChanged` on *that one
 *                 download id*, to report truthfully whether it finished.
 *                 Nothing else in the download history is read.
 *   host access   REQUIRED by image L (copy image), and spent by the one
 *                 `fetch` in the extension, inside `fetchImageAsPng`: the
 *                 address of the image the user gestured on, re-fetched so its
 *                 pixels can be read. A page cannot read a cross-origin image
 *                 (the canvas is tainted); the worker can, but only for hosts it
 *                 holds permission for, and the image may be on any host. The
 *                 request carries no cookies (`credentials: 'omit'`), prefers
 *                 the HTTP cache, and its bytes go only back to the content
 *                 script, which writes them to the local clipboard. The same
 *                 grant is what `executeScript` needs to reach an open tab, and
 *                 what makes `tabs.query`'s url filter (and a tab's `url`)
 *                 available without "tabs" (W-T34, above).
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
 *   / .goBack / .goForward         buys read access to a tab's url, title and
 *                                  favicon for *every* tab; this file reads a
 *                                  url only through `tabs.query` in
 *                                  `injectIntoOpenTabs`, for http(s) tabs the
 *                                  host permissions already cover, and no
 *                                  title or favicon at all. The tab a close or
 *                                  a frame's Back acts on is `sender.tab.id`,
 *                                  which every content-script message carries
 *                                  for free.
 *   chrome.windows.create / .get   ungated; there is no "windows" permission
 *                                  (link U, and W-T36's incognito windows).
 *                                  `.get` is read *only* for the sender's own
 *                                  window geometry (below). The `Window` it
 *                                  returns carries no tab urls or titles unless
 *                                  `populate: true` is asked for, which it is
 *                                  not — so the "tabs" permission stays unneeded.
 *   chrome.runtime messaging       ungated.
 *   "clipboardWrite"               NOT requested: the content script writes
 *                                  the clipboard from the focused page, inside
 *                                  the gesture, which needs no permission.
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
  ACTION_DOWNLOAD,
  ACTION_FOREGROUND_TAB,
  ACTION_GO_BACK,
  ACTION_GO_FORWARD,
  ACTION_IMAGE_PNG,
  ACTION_INCOGNITO_WINDOW,
  ACTION_NEW_TAB,
  ACTION_OPEN_WINDOW,
  ACTION_REOPEN_CLOSED_TAB,
  ACTIONS,
  INCOGNITO_DISABLED,
  MESSAGE_COMMAND,
  NOTHING_TO_RESTORE,
  PNG_TYPE,
  REASON_INCOGNITO_DISABLED,
  REASON_NOTHING_TO_RESTORE,
  sanitiseFileName,
} from './commands-bridge.js';

/** Message type the content script pings with once, after the host starts. */
const HELLO = 'prism:hello';

/** Reply type, so an operator can see the round trip in the service-worker log. */
const HELLO_ACK = 'prism:hello-ack';

// --- tabs open before install or update (W-T34; see the header) -------------

/**
 * The `onInstalled` reasons after which already-open tabs hold no live PRISM.
 * `chrome_update` and `shared_module_update` leave the extension itself as it
 * was, so its content scripts are still live and nothing is injected.
 */
const REINJECT_REASONS = Object.freeze(['install', 'update']);

/** The tabs a content script may run in: the manifest's `matches`, exactly. */
const INJECTABLE_URL_PATTERNS = Object.freeze(['http://*/*', 'https://*/*']);

/** The content script, as the manifest names it (the extension root is `src/`). */
const CONTENT_SCRIPT_FILE = 'extension/content.js';

/**
 * @param {unknown} tab a `tabs.Tab`
 * @returns {boolean} whether PRISM should be injected into it: a real tab id,
 *   not discarded, and a readable http(s) url
 */
function isInjectableTab(tab) {
  if (tab === null || typeof tab !== 'object') return false;
  // `tabs.TAB_ID_NONE` is -1: devtools and other non-browser tabs.
  if (!Number.isInteger(tab.id) || tab.id < 0) return false;
  // A discarded tab has no document to inject into; it loads fresh, with the
  // manifest's content script, when the user returns to it.
  if (tab.discarded === true) return false;
  return typeof tab.url === 'string' && schemeOf(tab.url, ['http:', 'https:']) !== null;
}

/**
 * Inject the content script into every http(s) tab that was open before this
 * install or update, so gestures work there without a reload.
 *
 * Never throws and never rejects. A tab that refuses (the Web Store, an error
 * page, a tab closed meanwhile) is counted and passed over silently — it never
 * stops the loop and nothing is shown to the user.
 *
 * @param {unknown} reason `details.reason` from `onInstalled`
 * @returns {Promise<{reason: string, injected: number[], skipped: number, failed: number[]}>}
 *   what was done; every list is empty for a reason that needs nothing
 */
async function injectIntoOpenTabs(reason) {
  const report = { reason: String(reason), injected: [], skipped: 0, failed: [] };
  if (!REINJECT_REASONS.includes(reason)) return report;
  if (typeof chrome.scripting?.executeScript !== 'function') return report;

  let tabs = [];
  try {
    // No "tabs" permission: the url filter and `tab.url` both work for the
    // http(s) hosts the host permissions cover, and those are the only tabs.
    tabs = await chrome.tabs.query({ url: [...INJECTABLE_URL_PATTERNS] });
  } catch {
    return report;
  }

  for (const tab of Array.isArray(tabs) ? tabs : []) {
    if (!isInjectableTab(tab)) {
      report.skipped += 1;
      continue;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        files: [CONTENT_SCRIPT_FILE],
      });
      report.injected.push(tab.id);
    } catch {
      // Expected on pages no extension may script; the next tab still runs.
      report.failed.push(tab.id);
    }
  }
  return report;
}

chrome.runtime.onInstalled.addListener((details) => {
  const { name, version } = chrome.runtime.getManifest();
  console.info(`[PRISM] ${name} ${version} installed (${details.reason}); service worker ready.`);
  // Returned for the tests; Chrome ignores a listener's return value.
  return injectIntoOpenTabs(details?.reason).then((report) => {
    if (report.injected.length + report.failed.length + report.skipped > 0) {
      console.info(
        `[PRISM] attached to ${report.injected.length} already-open tab(s); ` +
          `${report.failed.length} refused, ${report.skipped} skipped.`,
      );
    }
    return report;
  });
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

// --- image D: save, and say only what happened ------------------------------

/** How long the worker waits for a download to finish before reporting it as in progress, ms. */
const DOWNLOAD_WAIT_MS = 15_000;

/**
 * @param {string} url a candidate address
 * @param {ReadonlyArray<string>} schemes the protocols allowed, e.g. `['https:']`
 * @returns {string | null} the protocol when allowed, else null
 */
function schemeOf(url, schemes) {
  try {
    const { protocol } = new URL(url);
    return schemes.includes(protocol) ? protocol : null;
  } catch {
    return null;
  }
}

/**
 * Wait for one download to leave `in_progress`. Reads only that download's
 * own state — `search({ id })` and `onChanged` filtered to its id.
 *
 * @param {number} downloadId the id `download` resolved to
 * @returns {Promise<{state: string, error: string | null}>} how it ended, or `in_progress` on timeout
 */
function awaitDownload(downloadId) {
  return new Promise((resolveState) => {
    let settled = false;
    let timer = null;
    /**
     * @param {string} state the final state
     * @param {string | null} [error] the interrupt reason
     * @returns {void}
     */
    const finish = (state, error = null) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      chrome.downloads.onChanged.removeListener(onChanged);
      resolveState({ state, error });
    };
    /** @param {object} delta a download change @returns {void} */
    function onChanged(delta) {
      if (delta?.id !== downloadId || delta.state === undefined) return;
      if (delta.state.current === 'complete') finish('complete');
      else if (delta.state.current === 'interrupted') finish('interrupted', delta.error?.current ?? null);
    }
    chrome.downloads.onChanged.addListener(onChanged);
    timer = setTimeout(() => finish('in_progress'), DOWNLOAD_WAIT_MS);
    // It may already have finished before the listener was added.
    Promise.resolve(chrome.downloads.search({ id: downloadId }))
      .then((items) => {
        const item = Array.isArray(items) ? items[0] : null;
        if (item?.state === 'complete') finish('complete');
        else if (item?.state === 'interrupted') finish('interrupted', item.error ?? null);
      })
      .catch(() => {
        // The listener still reports it.
      });
  });
}

// --- image L: the picture as PNG --------------------------------------------

/** Largest image the worker will decode, bytes and pixels. */
const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

/**
 * @param {Uint8Array} bytes the PNG
 * @returns {string} base64 — runtime messages are JSON, so bytes travel as text
 */
function toBase64(bytes) {
  let binary = '';
  const CHUNK = 0x8000;
  for (let index = 0; index < bytes.length; index += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(index, index + CHUNK));
  }
  return btoa(binary);
}

/**
 * Copy image's one request: re-fetch the image the user gestured on and
 * re-encode it as PNG. The page cannot do this for a cross-origin image (its
 * canvas would be tainted); the worker can, under the host permission. No
 * cookies are sent, the HTTP cache is preferred, and the bytes go only back to
 * the content script that asked. See docs/extension/PRIVACY.md §5.
 *
 * @param {string} imageUrl the `src` of the image under the gesture
 * @returns {Promise<{base64: string, width: number, height: number, bytes: number}>} the PNG
 */
async function fetchImageAsPng(imageUrl) {
  const response = await fetch(imageUrl, { credentials: 'omit', cache: 'force-cache' });
  if (!response.ok) throw new Error(`the image server answered ${response.status}`);
  const blob = await response.blob();
  const type = String(blob.type || response.headers?.get?.('content-type') || '').toLowerCase();
  if (!type.startsWith('image/')) throw new Error(`the address returned ${type || 'something'} that is not an image`);
  if (blob.size > MAX_IMAGE_BYTES) throw new Error('the image is too large to copy');

  const bitmap = await createImageBitmap(blob);
  try {
    const { width, height } = bitmap;
    if (!(width > 0 && height > 0)) throw new Error('the image has no drawable size');
    if (width * height > MAX_IMAGE_PIXELS) throw new Error('the image is too large to copy');
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2D canvas available');
    context.drawImage(bitmap, 0, 0);
    const png = await canvas.convertToBlob({ type: PNG_TYPE });
    const bytes = new Uint8Array(await png.arrayBuffer());
    return { base64: toBase64(bytes), width, height, bytes: bytes.length };
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
}

/**
 * Perform one native action (A-3).
 *
 * Every path resolves — never rejects — so the content script always gets an
 * answer it can show the user. A failure is data, not an exception.
 *
 * @param {object} message the request `{ action, url, title }`
 * @param {object} sender the message sender, for `sender.tab.id` (and, for a
 *   frame's Back/Forward, `sender.frameId`)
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

    case ACTION_DOWNLOAD: {
      if (url === null || schemeOf(url, ['http:', 'https:', 'data:']) === null) {
        return {
          ok: false,
          action,
          error: url !== null && /^blob:/i.test(url)
            ? 'this image lives only inside the page (a blob: address) and cannot be saved from here'
            : 'this image has no address that can be saved',
        };
      }
      // Re-sanitised here: the content script's name is never trusted as a path.
      const filename = sanitiseFileName(message.filename);
      const downloadId = await chrome.downloads.download({
        url,
        filename,
        saveAs: false,
        conflictAction: 'uniquify',
      });
      if (!Number.isInteger(downloadId)) {
        return { ok: false, action, error: 'the browser did not start the download' };
      }
      const ended = await awaitDownload(downloadId);
      if (ended.state === 'interrupted') {
        return { ok: false, action, error: `the download was interrupted (${ended.error ?? 'unknown reason'})` };
      }
      return { ok: true, action, detail: { downloadId, filename, url, state: ended.state } };
    }

    case ACTION_IMAGE_PNG: {
      if (url === null || schemeOf(url, ['http:', 'https:', 'data:']) === null) {
        return {
          ok: false,
          action,
          error: url !== null && /^blob:/i.test(url)
            ? 'the image lives only inside the page (a blob: address) and the extension cannot reach it'
            : 'the image has no address the extension can fetch',
        };
      }
      const png = await fetchImageAsPng(url);
      return { ok: true, action, detail: { mediaType: PNG_TYPE, ...png } };
    }

    case ACTION_GO_BACK:
    case ACTION_GO_FORWARD: {
      // W-T34: a gesture inside an iframe. The frame's history is not the
      // tab's, so the tab is moved here, on the sender's own tab id.
      if (tab === null || !Number.isInteger(tab.id)) {
        return { ok: false, action, error: 'no tab to move' };
      }
      const tabId = tab.id;
      try {
        if (action === ACTION_GO_BACK) await chrome.tabs.goBack(tabId);
        else await chrome.tabs.goForward(tabId);
      } catch (error) {
        // "Cannot find a next page in history." is an answer, not a fault, so
        // it is returned as data and not logged; the content script words it.
        return { ok: false, action, error: error && error.message ? String(error.message) : String(error) };
      }
      return { ok: true, action, detail: { tabId, frameId: sender?.frameId ?? null } };
    }

    case ACTION_REOPEN_CLOSED_TAB: {
      // W-T36, page D,L. No argument: the browser reopens its own most recent
      // closed tab or window. "Reopened" is answered only for a session that
      // came back; nothing about it but its kind leaves the worker.
      if (typeof chrome.sessions?.restore !== 'function') {
        return { ok: false, action, error: 'the browser did not give PRISM its sessions API' };
      }
      let restored;
      try {
        restored = await chrome.sessions.restore();
      } catch (error) {
        const text = error && error.message ? String(error.message) : String(error);
        return NOTHING_TO_RESTORE.test(text)
          ? { ok: false, action, reason: REASON_NOTHING_TO_RESTORE, error: text }
          : { ok: false, action, error: text };
      }
      const kind = restored?.window ? 'window' : restored?.tab ? 'tab' : null;
      if (kind === null) {
        return { ok: false, action, reason: REASON_NOTHING_TO_RESTORE, error: 'the browser restored nothing' };
      }
      return { ok: true, action, detail: { kind } };
    }

    case ACTION_INCOGNITO_WINDOW: {
      // W-T36, page U,L (no url) and link U,L (the link's web address). The
      // content script plans web addresses only; this is the belt to that.
      const options = { incognito: true };
      if (message.url !== undefined && message.url !== null) {
        if (url === null || schemeOf(url, ['http:', 'https:']) === null) {
          return { ok: false, action, error: 'only a web page can be opened in an incognito window' };
        }
        options.url = url;
      }
      let created;
      try {
        created = await chrome.windows.create(options);
      } catch (error) {
        const text = error && error.message ? String(error.message) : String(error);
        return INCOGNITO_DISABLED.test(text)
          ? { ok: false, action, reason: REASON_INCOGNITO_DISABLED, error: text }
          : { ok: false, action, error: text };
      }
      // No window object back is normal here: an extension not allowed in
      // incognito is not shown the incognito window it opened. Only a window
      // that says it is *not* incognito disproves the request.
      if (created?.incognito === false) {
        return { ok: false, action, error: 'the browser opened a normal window, not an incognito one' };
      }
      return { ok: true, action, detail: { windowId: created?.id ?? null, url: options.url ?? null } };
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
