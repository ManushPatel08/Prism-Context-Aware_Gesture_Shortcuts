/**
 * PRISM extension demonstrator — native command bridge (SRS FR-21, §3.2, A-3).
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * A-3 says browser-privileged commands are *simulated* in the testbed "and
 * performed natively only in the extension demonstrator". `src/testbed/
 * commands.js` holds the whole 16-cell §3.2 vocabulary and marks six cells
 * `SIMULATED` because a web page genuinely cannot perform them:
 *
 *   link   D    open in background tab   no page API asks for background placement
 *   link   U    open in new window       window features are downgraded to a tab
 *   link   R    bookmark link            bookmarks live in the browser profile
 *   page   D,R  close tab                window.close() closes only script-opened windows
 *   page   U,R  new tab                  the New Tab page is a privileged URL
 *   image  D    save image               a page may not save to disk without a dialog
 *
 * An extension *can* do all six, through the service worker. This module is
 * the redirection: for exactly those six command ids it produces a native
 * action request instead of calling the testbed's `effects.simulate`, and for
 * everything else it hands straight back to the testbed runner. The vocabulary,
 * the ids, the labels and the target description all still come from
 * `commands.js` — nothing here restates the table (FR-08 stays single-sourced).
 *
 * The sixth simulated cell, `image D` / save image, is performed natively too
 * (W-T20): ACTION_DOWNLOAD asks the worker for `chrome.downloads.download`
 * with `saveAs: false`, so the file lands in the user's default Downloads
 * folder with no dialog, under the name the testbed already computes
 * (`describeTarget().fileName`), sanitised here.
 *
 * `image L` / copy image is native in the testbed but copies the image's
 * *address* (or its SVG markup), not the picture. The extension puts the
 * picture itself on the clipboard as `image/png` (see COPY IMAGE below). The
 * testbed keeps its own behaviour for both cells — its simulations are
 * deliberate (A-3): a participant must never trigger a download mid-trial.
 *
 * COPY IMAGE — how the picture reaches the clipboard
 * ---------------------------------------------------
 * A page cannot read a cross-origin image's pixels: drawing it taints the
 * canvas. So, per image kind:
 *   inline SVG / `data:` / `blob:`  rasterised locally, in the page, through
 *                                   an <img> and a <canvas> — same-origin, no
 *                                   request of any kind;
 *   `http(s):` (or a local failure) ACTION_IMAGE_PNG: the worker fetches the
 *                                   address, decodes it, re-encodes it as PNG
 *                                   and returns the bytes (base64, because
 *                                   runtime messages are JSON).
 * `clipboard.write` is called synchronously, inside the gesture, with a
 * `ClipboardItem` whose `image/png` value is the *promise* of those bytes, so
 * the write does not wait out the round trip before asking. If any step fails
 * — no image, a network or decode error, the clipboard refusing — the address
 * (or the SVG markup) is copied instead, and the status line says so. It never
 * reports a picture that was not copied, nor a save that did not happen.
 *
 * PERMISSIONS — the justification the manifest cannot carry
 * ---------------------------------------------------------
 * `manifest.json` must stay strictly valid JSON, so there is nowhere in it to
 * write a comment. `MANIFEST_PERMISSIONS` below is the list the manifest must
 * hold, and this is its justification, kept next to the code that spends it:
 *
 *   "bookmarks"  `chrome.bookmarks.create` — spent by, and only by,
 *                ACTION_BOOKMARK (link R).
 *   "storage"    Not spent by this file at all. It is FR-22's, spent by
 *                `bindings.js` (`storage.get` / `storage.set` on one local key)
 *                so a custom gesture survives a browser restart; its full
 *                justification is that file's header, and `background.js`
 *                carries the manifest-wide block. It is listed here because
 *                `MANIFEST_PERMISSIONS` is the single list the tests assert the
 *                manifest against — the list is the manifest's, not this file's.
 *   "downloads"  `chrome.downloads.download` (plus `search` / `onChanged`, to
 *                report whether the file really finished) — spent by, and only
 *                by, ACTION_DOWNLOAD (image D).
 *   host access  `http://` and `https://` on every host (`host_permissions`;
 *                asserted by the tests) — spent by, and only by,
 *                ACTION_IMAGE_PNG (image L): the one fetch in the extension,
 *                of the image the user gestured on. Without it the worker's
 *                cross-origin read of the image is refused.
 *
 * And the permissions deliberately NOT requested, with what they would cost:
 *
 *   "tabs"       NOT requested. `chrome.tabs.create` and `chrome.tabs.remove`
 *                need no permission; "tabs" only buys the right to *read* a
 *                tab's url/title/favicon, which nothing here does. The tab a
 *                close acts on is `sender.tab.id`, which every content-script
 *                message carries without permission.
 *   "windows"    Does not exist as a permission; `chrome.windows.create` is
 *                ungated, so ACTION_OPEN_WINDOW costs nothing.
 *   "clipboardWrite" NOT requested: `navigator.clipboard.write` from a focused
 *                page during a gesture needs none. "clipboardRead" likewise —
 *                nothing here reads the clipboard.
 *   "storage.sync" NOT used. FR-22 asks for local persistence only, so
 *                `bindings.js` writes `chrome.storage.local`; no sync, no
 *                network, no profile data.
 *
 * DOM AND `chrome` BY INJECTION. Nothing here reads a global at load time: the
 * runtime arrives through `createRuntimeDispatch({ runtime })` and the document
 * through `createStatusAnnouncer({ doc })`, so the whole module is drivable
 * under Node against a stubbed `chrome` and a DOM shim (NFR-10), which is how
 * it is tested. `createCommandBridge`'s clipboard, `ClipboardItem`, `Blob` and
 * rasteriser are injectable the same way; only when they are *not* injected
 * does it fall back to the content script's own `navigator.clipboard`,
 * `ClipboardItem`, `Blob` and `document` — which is why `content.js` needed no
 * change for W-T20.
 */

import {
  EFFECT_CLIPBOARD,
  EFFECT_HISTORY,
  EFFECT_NEW_TAB,
  NATIVE,
  STATUS_ERROR,
  STATUS_EXECUTED,
  commandIdFor,
  describeTarget,
  getCommand,
} from '../testbed/commands.js';

// --- the message protocol ---------------------------------------------------

/**
 * Effect type for a command the *service worker* performed. None of the
 * testbed's own effect types fits "the browser did it", and borrowing
 * `EFFECT_SIMULATION` for something that is emphatically not a simulation
 * would misreport A-3, so the demonstrator names its own.
 */
export const EFFECT_NATIVE = 'native-command';

/** Content script -> service worker: perform one native action. */
export const MESSAGE_COMMAND = 'prism:command';

/** Open a tab in the background, behind the current one (link D). */
export const ACTION_BACKGROUND_TAB = 'open-background-tab';

/** Open a tab and focus it (define, search this, open image in tab). */
export const ACTION_FOREGROUND_TAB = 'open-foreground-tab';

/** Open a separate browser window on a URL (link U). */
export const ACTION_OPEN_WINDOW = 'open-window';

/** Open the browser's own New Tab page (page U,R). */
export const ACTION_NEW_TAB = 'new-tab';

/** Close the tab the gesture happened in (page D,R). */
export const ACTION_CLOSE_TAB = 'close-tab';

/** Add a bookmark for a link (page R). */
export const ACTION_BOOKMARK = 'bookmark';

/** Save an image to the default Downloads folder, no dialog (image D). */
export const ACTION_DOWNLOAD = 'download-image';

/** Fetch an image and return it re-encoded as PNG bytes (image L). */
export const ACTION_IMAGE_PNG = 'image-as-png';

/**
 * Every action the service worker will accept. The worker rejects anything
 * else, so a malformed message can never reach a `chrome.*` call.
 *
 * @type {ReadonlyArray<string>}
 */
export const ACTIONS = Object.freeze([
  ACTION_BACKGROUND_TAB,
  ACTION_FOREGROUND_TAB,
  ACTION_OPEN_WINDOW,
  ACTION_NEW_TAB,
  ACTION_CLOSE_TAB,
  ACTION_BOOKMARK,
  ACTION_DOWNLOAD,
  ACTION_IMAGE_PNG,
]);

/**
 * Actions that must carry a URL. The planner refuses to build one without it,
 * so the worker is never asked to open `undefined`.
 *
 * @type {ReadonlyArray<string>}
 */
export const URL_ACTIONS = Object.freeze([
  ACTION_BACKGROUND_TAB,
  ACTION_FOREGROUND_TAB,
  ACTION_OPEN_WINDOW,
  ACTION_BOOKMARK,
  ACTION_DOWNLOAD,
  ACTION_IMAGE_PNG,
]);

/**
 * The §3.2 cells the testbed simulates and the extension performs for real
 * (A-3), mapped to the action that performs each. All six of the testbed's
 * simulated cells are here.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const NATIVE_ACTION_BY_COMMAND = Object.freeze({
  'open-in-background-tab': ACTION_BACKGROUND_TAB,
  'open-in-new-window': ACTION_OPEN_WINDOW,
  'bookmark-link': ACTION_BOOKMARK,
  'close-tab': ACTION_CLOSE_TAB,
  'new-tab': ACTION_NEW_TAB,
  'save-image': ACTION_DOWNLOAD,
});

/** The six command ids above, for tests and for the operator guide. */
export const NATIVE_COMMAND_IDS = Object.freeze(Object.keys(NATIVE_ACTION_BY_COMMAND));

/** The one testbed command whose extension behaviour is the picture, not the address. */
export const COPY_IMAGE_COMMAND = 'copy-image';

/** The clipboard type copy image writes. */
export const PNG_TYPE = 'image/png';

/**
 * The permission list `manifest.json` must declare, in manifest order — three,
 * each spent by exactly one feature: `"bookmarks"` by ACTION_BOOKMARK,
 * `"storage"` by `bindings.js`'s two `chrome.storage.local` calls (FR-22),
 * `"downloads"` by ACTION_DOWNLOAD. Justified in this file's header and in
 * `background.js`'s; asserted by the tests, so the manifest cannot quietly
 * grow a permission nothing uses.
 *
 * @type {ReadonlyArray<string>}
 */
export const MANIFEST_PERMISSIONS = Object.freeze(['bookmarks', 'storage', 'downloads']);

// --- file names and image addresses -----------------------------------------

/** Windows device names that may not be a file's base name. */
const RESERVED_FILE_NAMES = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/** Longest base name kept, characters. */
const MAX_FILE_BASE = 100;

/**
 * Make a file name safe to hand to `chrome.downloads.download`, which rejects
 * path separators, `..`, and characters Windows forbids. Idempotent, so the
 * worker re-applies it to whatever the content script sent.
 *
 * @param {unknown} name a candidate file name
 * @returns {string} a single safe file name, never empty
 */
export function sanitiseFileName(name) {
  let text = typeof name === 'string' ? name : '';
  text = text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s-]+|[.\s]+$/g, '');
  const dot = text.lastIndexOf('.');
  let base = dot > 0 ? text.slice(0, dot) : text;
  let extension = dot > 0 ? text.slice(dot + 1).replace(/[^A-Za-z0-9]/g, '').slice(0, 8) : '';
  base = base.slice(0, MAX_FILE_BASE).replace(/[.\s]+$/g, '');
  if (base.length === 0) base = 'image';
  if (RESERVED_FILE_NAMES.test(base)) base = `image-${base}`;
  if (extension.length === 0) extension = 'png';
  return `${base}.${extension}`;
}

/** Image media subtypes a saved file's extension may be taken from. */
const IMAGE_EXTENSIONS = Object.freeze({
  png: 'png',
  jpeg: 'jpg',
  jpg: 'jpg',
  gif: 'gif',
  webp: 'webp',
  avif: 'avif',
  bmp: 'bmp',
  'svg+xml': 'svg',
  svg: 'svg',
  'x-icon': 'ico',
  'vnd.microsoft.icon': 'ico',
  ico: 'ico',
});

/**
 * @param {string | null} url an image address
 * @returns {string | null} the file extension its media type or path implies
 */
export function imageExtensionFor(url) {
  if (typeof url !== 'string') return null;
  const data = /^data:image\/([a-z0-9.+-]+)[;,]/i.exec(url);
  if (data !== null) return IMAGE_EXTENSIONS[data[1].toLowerCase()] ?? null;
  try {
    const { pathname } = new URL(url);
    const match = /\.([a-z0-9]+)$/i.exec(pathname);
    return match === null ? null : (IMAGE_EXTENSIONS[match[1].toLowerCase()] ?? null);
  } catch {
    return null;
  }
}

/**
 * The file name save image downloads to: the testbed's own
 * `describeTarget().fileName`, with its placeholder `.img` extension replaced
 * by the real one when the address says what it is, and sanitised.
 *
 * @param {object} info the target description
 * @param {string} url the address being saved
 * @returns {string} the file name
 */
export function downloadFileName(info, url) {
  const computed = typeof info?.fileName === 'string' ? info.fileName : 'image.img';
  const dot = computed.lastIndexOf('.');
  const base = dot > 0 ? computed.slice(0, dot) : computed;
  const own = dot > 0 ? computed.slice(dot + 1) : '';
  return sanitiseFileName(`${base}.${imageExtensionFor(url) ?? own}`);
}

/**
 * @param {string} markup serialised SVG
 * @param {string | null} namespace the SVG namespace URI, read off the element
 * @returns {string} the markup, with the namespace declared so it parses standalone
 */
export function ensureSvgNamespace(markup, namespace) {
  if (typeof namespace !== 'string' || namespace.length === 0) return markup;
  if (/^\s*<svg\b[^>]*\sxmlns\s*=/i.test(markup)) return markup;
  return markup.replace(/^(\s*<svg)\b/i, `$1 xmlns="${namespace}"`);
}

/**
 * @param {string} markup serialised SVG
 * @returns {string} a `data:` URL of it — local, never a request
 */
export function svgDataUrl(markup) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
}

/**
 * @param {object | null} target the press target
 * @returns {string | null} the namespace URI of the nearest `<svg>` element
 */
function svgNamespaceOf(target) {
  let node = target;
  for (let depth = 0; node && depth < 32; depth += 1) {
    if (String(node.tagName ?? '').toLowerCase() === 'svg') {
      return typeof node.namespaceURI === 'string' && node.namespaceURI.length > 0
        ? node.namespaceURI
        : null;
    }
    node = node.parentNode ?? null;
  }
  return null;
}

/**
 * The address the worker is asked to save or fetch for an image: its `src`,
 * or a `data:` URL of its inline SVG markup.
 *
 * @param {object} info the target description
 * @returns {string | null} the address, or null when the image has neither
 */
function imageAddressOf(info) {
  const src = urlOrNull(info?.src);
  if (src !== null) return src;
  const markup = urlOrNull(info?.markup);
  return markup === null ? null : svgDataUrl(ensureSvgNamespace(markup, info.svgNamespace ?? null));
}

// --- planning ---------------------------------------------------------------

/**
 * @param {unknown} value a candidate URL
 * @returns {string | null} the URL, or null when it is not a usable one
 */
function urlOrNull(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Decide the native action for one matched command, or `null` to leave it to
 * the testbed runner.
 *
 * Returning `null` is the normal, safe answer: it means "this command is not
 * one of A-3's five, or it is but its target carries no URL", and the caller
 * then runs the testbed's own effect. No command is ever dropped.
 *
 * @param {unknown} commandId the matched command id, or null for no match
 * Save image acts on the image's address (its `src`, or a `data:` URL of its
 * inline SVG markup) rather than a link's, and carries the sanitised
 * `filename` it downloads to.
 *
 * @param {object} [info] the `describeTarget()` description of the press target
 * @returns {{action: string, url: string | null, title: string | null, filename?: string} | null}
 *   the request to send to the service worker, or null
 */
export function planNativeAction(commandId, info = {}) {
  if (typeof commandId !== 'string') return null;
  const action = NATIVE_ACTION_BY_COMMAND[commandId];
  if (action === undefined) return null;

  const description = info === null || typeof info !== 'object' ? {} : info;

  if (action === ACTION_DOWNLOAD) {
    const address = imageAddressOf(description);
    if (address === null) return null;
    return Object.freeze({
      action,
      url: address,
      title: null,
      filename: downloadFileName(description, address),
    });
  }

  const url = urlOrNull(description.url);
  if (URL_ACTIONS.includes(action) && url === null) return null;

  const text = typeof description.text === 'string' ? description.text.trim() : '';
  return Object.freeze({
    action,
    url,
    title: action === ACTION_BOOKMARK ? text || url : null,
  });
}

// --- the orphaned content script --------------------------------------------

/**
 * When the extension is disabled, reloaded or auto-updated, Chrome leaves the
 * old content script running in every tab already open, but its
 * `chrome.runtime` is dead: `runtime.id` reads `undefined` and every
 * `sendMessage` throws "Extension context invalidated." An orphan that kept
 * intercepting right-drags would eat the page's context menu (FR-02) for
 * nothing, so the demonstrator detects it and takes itself off the page.
 */
const CONTEXT_INVALIDATED = /extension context invalidated/i;

/** The one message an orphaned script shows, instead of the raw error. */
export const RELOAD_NOTICE = Object.freeze({
  tone: 'error',
  title: 'PRISM was updated',
  message: 'reload this page to keep using gestures',
});

/**
 * @param {unknown} error a thrown value, or a message string
 * @returns {boolean} whether it is Chrome's "Extension context invalidated" error
 */
export function isContextInvalidatedError(error) {
  const text = typeof error === 'string' ? error : error?.message;
  return typeof text === 'string' && CONTEXT_INVALIDATED.test(text);
}

/**
 * Watch for an invalidated extension context and, the first time it is seen,
 * show one friendly notice and tear the demonstrator down.
 *
 * It is checked at three points, because the context can die at any time: on
 * every press (`install`, a capture listener on the window that runs before
 * the gesture host's own), before every command (`check`), and when a
 * `sendMessage` throws the invalidated error (`invalidate`, via the
 * dispatcher). Whichever sees it first wins; the rest are no-ops.
 *
 * @param {object} options
 * @param {() => boolean} options.isContextValid `Boolean(chrome.runtime?.id)`, injected
 * @param {() => void} options.teardown remove the gesture listeners and the guide
 * @param {object} [options.announcer] the status surface
 * @returns {object} `{ check, invalidate, isInvalidated, install, uninstall }`
 */
export function createContextGuard({ isContextValid, teardown, announcer = null } = {}) {
  if (typeof isContextValid !== 'function') {
    throw new TypeError('createContextGuard: isContextValid must be a function');
  }
  if (typeof teardown !== 'function') {
    throw new TypeError('createContextGuard: teardown must be a function');
  }

  let invalidated = false;
  let listenerTarget = null;

  /** @returns {boolean} whether the context is still live; never throws */
  function probe() {
    try {
      return isContextValid() === true;
    } catch {
      return false;
    }
  }

  /** @returns {void} remove the press check */
  function uninstall() {
    if (listenerTarget === null) return;
    try {
      listenerTarget.removeEventListener('pointerdown', onPress, true);
    } catch {
      // Gone either way.
    }
    listenerTarget = null;
  }

  /**
   * Once, and only once: remove everything, then say so.
   *
   * @returns {void}
   */
  function invalidate() {
    if (invalidated) return;
    invalidated = true;
    uninstall();
    try {
      teardown();
    } catch {
      // The page must never see an error from a script that is leaving.
    }
    try {
      if (announcer !== null && typeof announcer.announce === 'function') {
        announcer.announce({ ...RELOAD_NOTICE });
      }
    } catch {
      // As above: best-effort.
    }
  }

  /** @returns {boolean} true while the context is live; otherwise tears down and answers false */
  function check() {
    if (invalidated) return false;
    if (probe()) return true;
    invalidate();
    return false;
  }

  /**
   * Capture-phase press check. A listener removed during a dispatch is not
   * called, so a press that finds the context dead never reaches the host and
   * the page's own context menu opens as if PRISM were not there (FR-02).
   *
   * @returns {void}
   */
  function onPress() {
    check();
  }

  return {
    check,
    invalidate,
    isInvalidated: () => invalidated,
    /**
     * @param {object} target the window, so capture runs before the host's listener
     * @returns {boolean} whether the press check is installed
     */
    install(target) {
      if (invalidated) return false;
      if (listenerTarget !== null) return true;
      if (target === null || typeof target?.addEventListener !== 'function') return false;
      target.addEventListener('pointerdown', onPress, true);
      listenerTarget = target;
      return true;
    },
    uninstall,
  };
}

// --- dispatch ---------------------------------------------------------------

/**
 * Bind a dispatcher to the extension runtime.
 *
 * Every failure is turned into a resolved `{ ok: false, error }`: a rejected
 * promise crossing into a page's own console is exactly the "console error on
 * a page we cannot serve" A-10 asks us not to produce.
 *
 * An invalidated context (the extension was updated under this page) resolves
 * to `{ ok: false, invalidated: true }` and calls `onInvalidated` — before the
 * send when `isContextValid` already says so, or when `sendMessage` throws the
 * invalidated error. Callers stay silent on `invalidated`: the context guard
 * says the one friendly thing instead of the raw error.
 *
 * @param {object} options
 * @param {{sendMessage: Function}} options.runtime `chrome.runtime`, injected
 * @param {() => boolean} [options.isContextValid] live-context probe
 * @param {() => void} [options.onInvalidated] called when the context is found dead
 * @returns {(request: object) => Promise<object>} the dispatcher
 */
export function createRuntimeDispatch({ runtime, isContextValid, onInvalidated } = {}) {
  if (runtime === null || typeof runtime !== 'object' || typeof runtime.sendMessage !== 'function') {
    throw new TypeError('createRuntimeDispatch: runtime must expose sendMessage');
  }

  /**
   * @param {object} request the request that could not be sent
   * @returns {object} the invalidated response
   */
  function dead(request) {
    try {
      if (typeof onInvalidated === 'function') onInvalidated();
    } catch {
      // Never into the page.
    }
    return {
      ok: false,
      invalidated: true,
      action: request.action,
      error: 'extension context invalidated',
    };
  }

  /** @returns {boolean} whether the context is live, when a probe was given */
  function live() {
    if (typeof isContextValid !== 'function') return true;
    try {
      return isContextValid() === true;
    } catch {
      return false;
    }
  }

  return async function dispatch(request) {
    if (!live()) return dead(request);
    try {
      const response = await runtime.sendMessage({ type: MESSAGE_COMMAND, ...request });
      if (response === null || typeof response !== 'object') {
        return { ok: false, action: request.action, error: 'no response from the service worker' };
      }
      return response;
    } catch (error) {
      if (isContextInvalidatedError(error)) return dead(request);
      return {
        ok: false,
        action: request.action,
        error: error && error.message ? String(error.message) : String(error),
      };
    }
  };
}

// --- the status surface (loading / success / error) -------------------------

/** How long a settled announcement stays on screen, ms. */
const ANNOUNCE_MS = 2600;

/**
 * Text colours, each stated with its contrast ratio against the #14181f
 * surface so NFR-06's 4.5:1 is checkable without running a tool.
 */
const TONE_COLOURS = Object.freeze({
  pending: '#ffd75e', // 11.9:1
  success: '#8ce99a', // 11.5:1
  error: '#ffb4ab', //  8.9:1
});

/**
 * A one-line status surface for the native dispatch: it shows the *pending*
 * request, then the success or the failure it resolved to. Without it a
 * bookmark that silently failed would be indistinguishable from one that
 * worked, and a dispatch is the one part of the demonstrator whose effect can
 * land somewhere the user is not looking.
 *
 * It is display-only — `pointer-events: none`, `aria-hidden` off but never
 * focusable, nothing added to the tab order — and every rule is inline, because
 * a content script cannot rely on the host page's stylesheet.
 *
 * @param {object} options
 * @param {object} options.doc the document
 * @param {object} [options.win] the window, for its timers
 * @returns {{announce: Function, getElement: Function, destroy: Function}} the announcer
 */
export function createStatusAnnouncer({ doc, win } = {}) {
  if (doc === null || typeof doc !== 'object' || typeof doc.createElement !== 'function') {
    throw new TypeError('createStatusAnnouncer: a document with createElement is required');
  }
  const host = win ?? doc.defaultView ?? null;

  let element = null;
  let timer = null;

  /**
   * @param {object} node the element
   * @param {Record<string, string>} rules inline style rules
   * @returns {void}
   */
  function style(node, rules) {
    if (!node || typeof node.style !== 'object' || node.style === null) return;
    for (const [property, value] of Object.entries(rules)) node.style[property] = value;
  }

  /** @returns {object | null} the banner element, built on first use */
  function ensure() {
    if (element !== null) return element;
    const parent = doc.body ?? doc.documentElement ?? null;
    if (parent === null || typeof parent.appendChild !== 'function') return null;

    element = doc.createElement('div');
    element.setAttribute('role', 'status');
    element.setAttribute('aria-live', 'polite');
    element.setAttribute('data-prism-status', 'idle');
    style(element, {
      position: 'fixed',
      left: '16px',
      bottom: '16px',
      // Above the page and above the guide layer, below nothing of ours.
      zIndex: '2147483000',
      maxWidth: 'min(480px, calc(100vw - 32px))',
      display: 'none',
      padding: '10px 14px',
      borderRadius: '8px',
      background: '#14181f',
      color: '#eef1f6', // 14.4:1 on #14181f
      font: '600 14px/1.45 "Segoe UI", system-ui, sans-serif',
      boxShadow: '0 6px 20px rgba(0, 0, 0, 0.35)',
      pointerEvents: 'none',
    });
    parent.appendChild(element);
    return element;
  }

  return {
    /**
     * @param {{tone?: string, title: string, message?: string}} detail what to say
     * @returns {object | null} the banner element, or null when there is no DOM
     */
    announce(detail = {}) {
      const banner = ensure();
      if (banner === null) return null;
      const tone = TONE_COLOURS[detail.tone] === undefined ? 'pending' : detail.tone;
      banner.setAttribute('data-prism-status', tone);
      banner.textContent =
        detail.message === undefined || detail.message === null || detail.message === ''
          ? String(detail.title)
          : `${detail.title} — ${detail.message}`;
      style(banner, { display: 'block', borderLeft: `4px solid ${TONE_COLOURS[tone]}` });

      if (timer !== null && typeof host?.clearTimeout === 'function') host.clearTimeout(timer);
      timer = null;
      // The pending state has no timeout: it is replaced by whatever it
      // resolves to, so a request still in flight never looks finished.
      if (tone !== 'pending' && typeof host?.setTimeout === 'function') {
        timer = host.setTimeout(() => {
          style(banner, { display: 'none' });
          banner.setAttribute('data-prism-status', 'idle');
          timer = null;
        }, ANNOUNCE_MS);
      }
      return banner;
    },

    /** @returns {object | null} the banner element, or null when never built */
    getElement: () => element,

    /** @returns {void} remove the surface and cancel any pending timer */
    destroy() {
      if (timer !== null && typeof host?.clearTimeout === 'function') host.clearTimeout(timer);
      timer = null;
      if (element !== null) {
        const parent = element.parentNode ?? null;
        if (parent !== null && typeof parent.removeChild === 'function') {
          try {
            parent.removeChild(element);
          } catch {
            // Already detached; "gone" is the contract, not the route.
          }
        }
        element = null;
      }
    },
  };
}

// --- the effects override ---------------------------------------------------

/**
 * How long, ms, a Back/Forward whose outcome the Navigation API cannot vouch
 * for waits to *see* the page move before saying "nothing to go back to".
 *
 * `history.go` is asynchronous: the browser queues the traversal and, when
 * there is an entry to move to, fires `popstate` (same-document) or
 * `beforeunload` (cross-document — it runs before any network request) within
 * a task or two, normally well under 50 ms even on a busy page. 400 ms is
 * roughly eight times that, for a main thread loaded with a heavy site's own
 * scripts, and still short enough that the "nothing" answer reads as the
 * gesture's own result rather than an unrelated message (and sits well inside
 * the 2600 ms the status line stays up). An event arriving later than this is
 * a page that is leaving anyway; the toast it would correct is going with it.
 */
export const NAVIGATION_WATCH_MS = 400;

/**
 * The window events that prove a traversal actually happened: `popstate` for
 * a same-document entry (hash / pushState), `beforeunload` and `pagehide` for
 * a cross-document one (bfcache restore or network load).
 *
 * @type {ReadonlyArray<string>}
 */
export const NAVIGATION_EVENTS = Object.freeze(['popstate', 'beforeunload', 'pagehide']);

/** The longest copied-text preview shown in the status line, characters. */
const COPY_PREVIEW_CHARS = 48;

/**
 * @param {string} text copied text
 * @returns {string} one line of it, truncated for the status surface
 */
function previewOf(text) {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > COPY_PREVIEW_CHARS ? `${line.slice(0, COPY_PREVIEW_CHARS - 1)}…` : line;
}

/**
 * Wrap the testbed's browser effects so that *opening a tab* goes through the
 * service worker rather than `window.open`.
 *
 * `define`, `search this` and `open image in tab` are already native in the
 * testbed, but they get there through `window.open`, which a live page's popup
 * blocker may refuse. `chrome.tabs.create` cannot be popup-blocked and needs no
 * permission, so the demonstrator uses it. Back and Forward use the page's real
 * history when `history` is given (below). Copy text says "Copied" only once
 * the clipboard promise resolves (W-T23; the testbed's adapter announces it
 * before). Everything else — scroll and the one remaining simulation — is the
 * testbed's own effect, untouched.
 *
 * BACK AND FORWARD NEVER CLAIM A MOVE THAT DID NOT HAPPEN (W-T23)
 *   `navigation.canGoBack/canGoForward` true   `history.go(±1)`, "Went back
 *                                              one page." — an entry exists.
 *   false, and the Navigation API sees every    `history.go` is NOT called;
 *   entry (`entries().length >= history.length`) "Back — nothing to go back to."
 *   anything else — no Navigation API, or a    `history.go(±1)`, then "Went …"
 *   `false` that may only mean the entry is    only if `popstate`/`beforeunload`/
 *   cross-origin (the API lists same-origin    `pagehide` fires within
 *   entries only: arriving from a search       NAVIGATION_WATCH_MS; otherwise
 *   engine leaves `canGoBack` false though     "nothing to go back to".
 *   Back works)
 * Navigation is never delayed to show a toast; one that does not survive the
 * page change is fine.
 *
 * @param {object} options
 * @param {object} options.base the testbed `createDomEffects()` adapter
 * @param {(request: object) => Promise<object>} options.dispatch the dispatcher
 * @param {object} [options.announcer] the status surface
 * @param {{go: Function, length?: number}} [options.history] the page's real
 *   `window.history`. When given, Back and Forward call `history.go(-1 | +1)`
 *   directly instead of the testbed's session-guarded `historyGo`. That guard
 *   exists so a study participant can never Back out of the testbed and lose an
 *   unexported log (FR-17, FR-19); on a live website it means Back and Forward
 *   never navigate. The testbed's guard is untouched — it is bypassed only on
 *   the effects object the extension uses.
 * @param {object | null} [options.navigation] the Navigation API object;
 *   defaults to the content script's `navigation` (Chrome 102+, the manifest's
 *   minimum), read when the effects are built, not at module load
 * @param {object | null} [options.win] the window, for the navigation events and
 *   the watch timer; defaults to the content script's `window`
 * @param {object | null} [options.clipboard] `navigator.clipboard`; defaults to the global
 * @returns {object} an effects object satisfying `EFFECT_METHODS`
 */
export function createExtensionEffects({
  base,
  dispatch,
  announcer = null,
  history = null,
  navigation = globalThis.navigation ?? null,
  win = globalThis.window ?? null,
  clipboard = globalThis.navigator?.clipboard ?? null,
} = {}) {
  if (base === null || typeof base !== 'object') {
    throw new TypeError('createExtensionEffects: base effects are required');
  }
  if (typeof dispatch !== 'function') {
    throw new TypeError('createExtensionEffects: dispatch must be a function');
  }

  /**
   * @param {object} detail the announcement
   * @returns {void}
   */
  function say(detail) {
    if (announcer !== null && typeof announcer.announce === 'function') announcer.announce(detail);
  }

  /**
   * What the Navigation API says about an entry in one direction.
   *
   * @param {boolean} back the direction
   * @returns {'yes' | 'no' | 'unknown'} `no` only when the API sees the whole list
   */
  function entryAhead(back) {
    if (navigation === null || typeof navigation !== 'object') return 'unknown';
    try {
      const flag = back ? navigation.canGoBack : navigation.canGoForward;
      if (flag === true) return 'yes';
      if (flag !== false) return 'unknown';
      // `entries()` lists this frame's same-origin entries only. When it is
      // as long as the whole joint history, `false` is the whole truth; when
      // shorter, the missing entry may be a cross-origin page Back can reach.
      const listed = typeof navigation.entries === 'function' ? navigation.entries().length : -1;
      const total = history.length;
      return Number.isInteger(total) && listed >= total ? 'no' : 'unknown';
    } catch {
      return 'unknown';
    }
  }

  /** @returns {boolean} whether navigation events can be watched for */
  function canObserve() {
    return (
      win !== null &&
      typeof win?.addEventListener === 'function' &&
      typeof win?.removeEventListener === 'function' &&
      typeof win?.setTimeout === 'function'
    );
  }

  return {
    scrollTo: (payload) => base.scrollTo(payload),
    historyGo(payload) {
      if (history === null || typeof history?.go !== 'function') return base.historyGo(payload);
      const back = payload?.delta < 0;
      const delta = back ? -1 : 1;
      const title = back ? 'Back' : 'Forward';
      const way = back ? 'back' : 'forward';
      const went = { tone: 'success', title, message: `Went ${way} one page.` };
      const nothing = { tone: 'error', title, message: `nothing to go ${way} to.` };
      const effect = { type: EFFECT_HISTORY, ok: true, native: true, delta };
      const ahead = entryAhead(back);

      if (ahead === 'no') {
        say(nothing);
        return {
          ...effect,
          navigated: false,
          summary: `No page to go ${way} to (navigation.canGo${back ? 'Back' : 'Forward'} is false); history.go not called`,
        };
      }

      if (ahead === 'yes') {
        history.go(delta);
        say(went);
        return { ...effect, navigated: true, summary: `Navigated ${way} one page (history.go(${delta}))` };
      }

      // Unknown: ask, and believe only what is seen.
      if (!canObserve()) {
        history.go(delta);
        say({ tone: 'success', title, message: `asked the browser to go ${way}.` });
        return {
          ...effect,
          navigated: null,
          summary: `Asked history.go(${delta}); no window to confirm it on`,
        };
      }

      let settle;
      const done = new Promise((resolve) => {
        settle = resolve;
      });
      let settled = false;
      let timer = null;

      /**
       * @param {boolean} navigated whether a traversal was seen
       * @param {string | null} via the event that proved it
       * @returns {void}
       */
      function finish(navigated, via) {
        if (settled) return;
        settled = true;
        for (const type of NAVIGATION_EVENTS) win.removeEventListener(type, onNavigate, true);
        if (timer !== null && typeof win.clearTimeout === 'function') win.clearTimeout(timer);
        timer = null;
        say(navigated ? went : nothing);
        settle({ navigated, via });
      }

      /**
       * Only listens; never calls preventDefault, so nothing is delayed.
       *
       * @param {{type: string}} event the navigation event
       * @returns {void}
       */
      function onNavigate(event) {
        finish(true, event?.type ?? null);
      }

      // Listening before the call, so a traversal can never outrun the watch.
      for (const type of NAVIGATION_EVENTS) win.addEventListener(type, onNavigate, true);
      say({ tone: 'pending', title, message: `going ${way}…` });
      timer = win.setTimeout(() => {
        timer = null;
        finish(false, null);
      }, NAVIGATION_WATCH_MS);
      try {
        history.go(delta);
      } catch {
        finish(false, null);
      }

      return {
        ...effect,
        pending: true,
        done,
        summary: `Asked history.go(${delta}); "went ${way}" only if a navigation is observed within ${NAVIGATION_WATCH_MS} ms`,
      };
    },

    copyText(payload) {
      const text = typeof payload?.text === 'string' ? payload.text : '';
      // Nothing to copy, or no async clipboard: the testbed adapter's own
      // synchronous path, whose result is known when it returns.
      if (text.length === 0 || clipboard === null || typeof clipboard?.writeText !== 'function') {
        return base.copyText(payload);
      }
      const preview = previewOf(text);
      say({ tone: 'pending', title: 'Copying', message: preview });
      let writing;
      try {
        writing = Promise.resolve(clipboard.writeText(text));
      } catch (error) {
        writing = Promise.reject(error);
      }
      const done = writing.then(
        () => {
          say({ tone: 'success', title: 'Copied', message: `${preview} — on the clipboard.` });
          return { copied: true };
        },
        (error) => {
          const reason = reasonOf(error);
          say({
            tone: 'error',
            title: 'Copy failed',
            message: `nothing was copied — the browser refused the clipboard write (${reason})`,
          });
          return { copied: false, reason };
        },
      );
      return {
        type: EFFECT_CLIPBOARD,
        ok: true,
        native: true,
        pending: true,
        method: 'async-clipboard',
        kind: payload.kind,
        characters: text.length,
        preview,
        summary: `Copying ${payload.kind} to the clipboard (${text.length} characters)`,
        done,
      };
    },
    simulate: (payload) => base.simulate(payload),

    openTab(payload) {
      const url = urlOrNull(payload?.url);
      // No address — an inline SVG figure, say. The testbed adapter knows how
      // to make a blob URL of it; this module does not duplicate that.
      if (url === null) return base.openTab(payload);

      say({ tone: 'pending', title: 'Opening in a new tab', message: url });
      dispatch({ action: ACTION_FOREGROUND_TAB, url }).then((response) => {
        if (response.invalidated === true) return; // the context guard speaks
        say(
          response.ok
            ? { tone: 'success', title: 'Opened in a new tab', message: url }
            : { tone: 'error', title: 'Could not open a tab', message: response.error ?? url },
        );
      });

      return {
        type: EFFECT_NEW_TAB,
        ok: true,
        native: true,
        opened: true,
        pending: true,
        url,
        purpose: payload.purpose,
        summary: `Opening ${url} in a new tab (chrome.tabs.create)`,
      };
    },

    /** @returns {void} give the testbed adapter its surfaces back */
    destroy() {
      if (typeof base.destroy === 'function') base.destroy();
    },
  };
}

// --- copy image: the picture, not the address -------------------------------

/**
 * @param {unknown} error a thrown value
 * @returns {string} a short, human reason
 */
function reasonOf(error) {
  const text = error && error.message ? String(error.message) : String(error ?? 'unknown error');
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

/**
 * @param {string} base64 PNG bytes, base64-encoded by the worker
 * @param {Function} decode `atob`
 * @returns {Uint8Array} the bytes
 */
function bytesFromBase64(base64, decode) {
  const binary = decode(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/**
 * The default local rasteriser, for sources the page itself may read without
 * tainting a canvas: `data:` URLs (including inline SVG turned into one) and
 * the page's own `blob:` URLs. Nothing here makes a network request.
 *
 * @param {object | null} doc the document
 * @returns {(source: string) => Promise<object>} resolves to a PNG blob
 */
export function createLocalRasteriser(doc) {
  return async function rasterise(source) {
    if (doc === null || typeof doc?.createElement !== 'function') {
      throw new Error('no document to draw the image in');
    }
    const image = doc.createElement('img');
    image.decoding = 'async';
    image.src = source;
    if (typeof image.decode === 'function') await image.decode();
    const width = Math.round(image.naturalWidth || image.width || 0);
    const height = Math.round(image.naturalHeight || image.height || 0);
    if (width <= 0 || height <= 0) throw new Error('the image has no drawable size');
    const canvas = doc.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (context === null || context === undefined) throw new Error('no 2D canvas available');
    context.drawImage(image, 0, 0, width, height);
    return new Promise((resolveBlob, rejectBlob) => {
      canvas.toBlob((blob) => {
        if (blob) resolveBlob(blob);
        else rejectBlob(new Error('the canvas would not encode a PNG'));
      }, PNG_TYPE);
    });
  };
}

// --- the command bridge -----------------------------------------------------

/**
 * Human wording for each native action, for the status surface.
 *
 * @type {Readonly<Record<string, {pending: string, done: string}>>}
 */
const ACTION_WORDS = Object.freeze({
  [ACTION_BACKGROUND_TAB]: { pending: 'Opening in a background tab', done: 'Opened in a background tab' },
  [ACTION_FOREGROUND_TAB]: { pending: 'Opening in a new tab', done: 'Opened in a new tab' },
  [ACTION_OPEN_WINDOW]: { pending: 'Opening a new window', done: 'Opened in a new window' },
  [ACTION_NEW_TAB]: { pending: 'Opening a new tab', done: 'Opened a new tab' },
  [ACTION_CLOSE_TAB]: { pending: 'Closing this tab', done: 'Closing this tab' },
  [ACTION_BOOKMARK]: { pending: 'Adding a bookmark', done: 'Bookmarked' },
  [ACTION_DOWNLOAD]: { pending: 'Saving image', done: 'Saved image' },
});

/**
 * The status line a settled save shows. The worker reports how the download
 * actually ended — `complete`, or still `in_progress` when it outlasts the
 * worker's wait — so "Saved" is only ever said of a file that finished.
 *
 * @param {object} response the worker's answer
 * @param {object} plan the request
 * @returns {object} the announcement
 */
function downloadAnnouncement(response, plan) {
  const filename = response.detail?.filename ?? plan.filename;
  if (response.detail?.state !== 'complete') {
    return {
      tone: 'success',
      title: 'Saving image',
      message: `${filename} is still downloading to your Downloads folder`,
    };
  }
  return { tone: 'success', title: 'Saved image', message: `${filename} in your Downloads folder` };
}

/**
 * The executor the gesture host calls on every matched release.
 *
 * One decision, taken per command: if `planNativeAction` produces a request,
 * the service worker performs it for real (A-3); copy image puts the picture on
 * the clipboard (see COPY IMAGE in the header); otherwise the testbed's own
 * runner executes the command exactly as the study instrument does. The match
 * itself is `commandIdFor()` from `commands.js` — the same table, read once.
 *
 * The returned object is shaped like `commands.js`'s own `CommandResult`, so a
 * caller cannot tell the paths apart except by `effect.native`. A native
 * effect also carries `done`, a promise of how it settled, for tests and logs.
 *
 * @param {object} options
 * @param {{execute: Function}} options.runner the testbed command runner
 * @param {(request: object) => Promise<object>} options.dispatch the dispatcher
 * @param {object} [options.announcer] the status surface
 * @param {() => string} [options.getSelectionText] live selection text, for FR-06's
 *   selection context
 * @param {object | null} [options.clipboard] `navigator.clipboard`; defaults to the global
 * @param {Function} [options.ClipboardItem] the `ClipboardItem` constructor; defaults to the global
 * @param {Function} [options.Blob] the `Blob` constructor; defaults to the global
 * @param {Function} [options.decodeBase64] `atob`; defaults to the global
 * @param {(source: string) => Promise<object>} [options.rasterise] local PNG
 *   rasteriser for `data:` / `blob:` sources; defaults to one over the global document
 * @returns {{execute: Function}} the bridge
 */
export function createCommandBridge({
  runner,
  dispatch,
  announcer = null,
  getSelectionText,
  clipboard = globalThis.navigator?.clipboard ?? null,
  ClipboardItem: ClipboardItemCtor = globalThis.ClipboardItem,
  Blob: BlobCtor = globalThis.Blob,
  decodeBase64 = globalThis.atob,
  rasterise = createLocalRasteriser(globalThis.document ?? null),
} = {}) {
  if (runner === null || typeof runner !== 'object' || typeof runner.execute !== 'function') {
    throw new TypeError('createCommandBridge: runner must expose execute()');
  }
  if (typeof dispatch !== 'function') {
    throw new TypeError('createCommandBridge: dispatch must be a function');
  }

  /**
   * @param {object} detail the announcement
   * @returns {void}
   */
  function say(detail) {
    if (announcer !== null && typeof announcer.announce === 'function') announcer.announce(detail);
  }

  /** @returns {boolean} whether a picture can be written to the clipboard at all */
  function canWritePictures() {
    return (
      clipboard !== null &&
      typeof clipboard?.write === 'function' &&
      typeof clipboard?.writeText === 'function' &&
      typeof ClipboardItemCtor === 'function' &&
      typeof BlobCtor === 'function' &&
      typeof decodeBase64 === 'function'
    );
  }

  /**
   * Obtain the image as PNG: locally when the page may read it, otherwise
   * through the worker. Rejects with a human reason; marks an invalidated
   * context so the fallback stays silent.
   *
   * @param {object} info the target description
   * @param {{invalidated: boolean}} state shared with the caller
   * @returns {Promise<object>} a PNG blob
   */
  async function pictureAsPng(info, state) {
    const src = urlOrNull(info.src);
    const address = imageAddressOf(info);
    if (address === null) throw new Error('this image has no address or markup');

    // Same-origin to the page, so a canvas stays clean: no request at all.
    const local = src === null || /^(?:data|blob):/i.test(src);
    let localError = null;
    if (local && typeof rasterise === 'function') {
      try {
        const blob = await rasterise(address);
        if (blob !== null && typeof blob === 'object') {
          return blob.type === PNG_TYPE ? blob : new BlobCtor([blob], { type: PNG_TYPE });
        }
        localError = new Error('the image could not be drawn');
      } catch (error) {
        localError = error;
      }
    }
    // Inline SVG markup has no address the worker could fetch.
    if (src === null) throw localError ?? new Error('the image could not be drawn');

    const response = await dispatch({ action: ACTION_IMAGE_PNG, url: src });
    if (response.invalidated === true) {
      state.invalidated = true;
      throw new Error('extension context invalidated');
    }
    if (!response.ok || typeof response.detail?.base64 !== 'string') {
      throw new Error(response.error ?? 'the service worker returned no picture');
    }
    return new BlobCtor([bytesFromBase64(response.detail.base64, decodeBase64)], { type: PNG_TYPE });
  }

  /**
   * Copy image, extension-side. `clipboard.write` is called now, inside the
   * gesture, with the *promise* of the PNG; the outcome is announced when it
   * settles, and every failure falls back to the address, said honestly.
   *
   * @param {string} context the context
   * @param {string[]} sequence the tokens
   * @param {object} info the target description
   * @returns {object} a `CommandResult`
   */
  function copyPicture(context, sequence, info) {
    const command = getCommand(COPY_IMAGE_COMMAND);
    const state = { invalidated: false, pictureError: null };
    say({ tone: 'pending', title: 'Copying the picture', message: info.label });

    const png = pictureAsPng(info, state);
    // Observed here so a failure is known by stage, and is never unhandled.
    const pictureSettled = png.then(
      () => null,
      (error) => {
        state.pictureError = error;
        return error;
      },
    );

    let writing;
    try {
      writing = Promise.resolve(clipboard.write([new ClipboardItemCtor({ [PNG_TYPE]: png })]));
    } catch (error) {
      writing = Promise.reject(error);
    }

    const done = writing.then(
      () => {
        say({ tone: 'success', title: 'Copied the picture', message: `${info.label} (PNG)` });
        return { outcome: 'picture' };
      },
      async (writeError) => {
        await pictureSettled;
        if (state.invalidated) return { outcome: 'invalidated' }; // the context guard speaks
        const why =
          state.pictureError !== null
            ? `this site blocked copying the picture (${reasonOf(state.pictureError)})`
            : `the browser refused to put the picture on the clipboard (${reasonOf(writeError)})`;
        const src = urlOrNull(info.src);
        const fallback = src ?? urlOrNull(info.markup);
        if (fallback === null) {
          say({ tone: 'error', title: 'Copy image failed', message: `nothing was copied — ${why}` });
          return { outcome: 'failed', reason: why };
        }
        try {
          await clipboard.writeText(fallback);
        } catch (textError) {
          say({
            tone: 'error',
            title: 'Copy image failed',
            message: `nothing was copied — ${why}; copying the address was refused too (${reasonOf(textError)})`,
          });
          return { outcome: 'failed', reason: why };
        }
        say({
          tone: 'error',
          title: src === null ? 'Copied the SVG markup' : 'Copied the image address',
          message: why,
        });
        return { outcome: src === null ? 'markup' : 'address', reason: why, text: fallback };
      },
    );

    return {
      ok: true,
      status: STATUS_EXECUTED,
      commandId: COPY_IMAGE_COMMAND,
      label: command.label,
      context,
      tokens: sequence,
      kind: NATIVE,
      simulated: false,
      effect: {
        type: EFFECT_CLIPBOARD,
        ok: true,
        native: true,
        pending: true,
        action: ACTION_IMAGE_PNG,
        mediaType: PNG_TYPE,
        url: urlOrNull(info.src),
        commandId: COPY_IMAGE_COMMAND,
        summary: `Copying the picture as PNG: ${info.label}`,
        done,
      },
      target: info,
      error: null,
    };
  }

  return {
    /**
     * @param {string} context the context resolved at press (FR-06)
     * @param {ReadonlyArray<string>} tokens the committed token sequence
     * @param {object | null} [target] the press target element
     * @returns {object} a `CommandResult`
     */
    execute(context, tokens, target = null) {
      const sequence = Array.isArray(tokens) ? [...tokens] : [];
      const commandId = commandIdFor(context, sequence);
      const describeOptions =
        typeof getSelectionText === 'function' ? { getSelectionText } : {};
      const described = describeTarget(context, target, describeOptions);
      const info =
        described.markup === null ? described : { ...described, svgNamespace: svgNamespaceOf(target) };

      if (commandId === COPY_IMAGE_COMMAND && canWritePictures()) {
        return copyPicture(context, sequence, info);
      }

      const plan = planNativeAction(commandId, info);

      if (plan === null && NATIVE_ACTION_BY_COMMAND[commandId] === ACTION_DOWNLOAD) {
        // An image with neither an address nor markup (a CSS background, say):
        // there is nothing to save, and the testbed's simulated "Saved as"
        // would be a false claim on a live page.
        const command = getCommand(commandId);
        const error = 'this image has no address to save';
        say({ tone: 'error', title: 'Save image failed', message: error });
        return {
          ok: false,
          status: STATUS_ERROR,
          commandId,
          label: command.label,
          context,
          tokens: sequence,
          kind: NATIVE,
          simulated: false,
          effect: null,
          target: info,
          error,
        };
      }

      if (plan === null) {
        // Not one of A-3's cells (or it has no URL to act on): the study
        // instrument's own effect, unchanged.
        return runner.execute(context, sequence, target, describeOptions);
      }

      const command = getCommand(commandId);
      const words = ACTION_WORDS[plan.action];
      say({
        tone: 'pending',
        title: words.pending,
        message: plan.action === ACTION_DOWNLOAD ? plan.filename : info.label,
      });

      const done = dispatch(plan).then((response) => {
        if (response.invalidated === true) return response; // the context guard speaks
        if (!response.ok) {
          say({
            tone: 'error',
            title: `${command.label} failed`,
            message: response.error ?? 'the service worker did not perform it',
          });
        } else if (plan.action === ACTION_DOWNLOAD) {
          say(downloadAnnouncement(response, plan));
        } else {
          say({ tone: 'success', title: words.done, message: info.label });
        }
        return response;
      });

      return {
        ok: true,
        status: STATUS_EXECUTED,
        commandId,
        label: command.label,
        context,
        tokens: sequence,
        // A-3: simulated in the testbed, native here. That difference is the
        // entire point of the demonstrator, so it is stated in the result.
        kind: NATIVE,
        simulated: false,
        effect: {
          type: EFFECT_NATIVE,
          ok: true,
          native: true,
          pending: true,
          action: plan.action,
          url: plan.url,
          ...(plan.filename === undefined ? {} : { filename: plan.filename }),
          commandId,
          summary: `${words.pending}: ${info.label} (chrome.* via the service worker)`,
          done,
        },
        target: info,
        error: null,
      };
    },
  };
}
