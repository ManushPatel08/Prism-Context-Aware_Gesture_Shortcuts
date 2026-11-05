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
 * NOTHING IS SIMULATED ON A LIVE PAGE (W-T28)
 * -------------------------------------------
 * The testbed's `createDomEffects` shows its SIMULATED badge (and a
 * "(simulated)" curtain) from four places: `simulate`; `historyGo` with no
 * in-session entry; `openTab` with no address; and `openTab` when
 * `window.open` returns null, which with `noopener` it always does. The
 * published build showed "SIMULATED · Open in background tab · Unsubscribe
 * would open in a tab behind this one" on Gmail: a `role="link"` with no href
 * planned to `null` and fell through to the testbed runner. Every route is
 * closed:
 *
 *   - the six simulated cells never reach the runner. One that cannot be
 *     planned is refused here, with a notice, and nothing is done;
 *   - the four link commands act only on a usable address, found by walking up
 *     from the press to the nearest `href`. Anything else gets a specific
 *     notice ("… isn't a web link …") and nothing is opened, copied or
 *     bookmarked. The element is never clicked or sent an event: it may be a
 *     destructive button;
 *   - the three image commands act only on a real image address or inline SVG
 *     markup. `<img src="">` and a styled `role="img"` get a notice;
 *   - `createExtensionEffects` never calls the base's `simulate`, `historyGo`
 *     or `openTab`. Inline SVG opens through the worker as a `data:` URL, and
 *     every "cannot" is said on this module's status line, never with a badge.
 *
 * ADDRESSES. Usable: `http:` / `https:` for every link command; `mailto:`,
 * `tel:` and `ftp:` for copy link and bookmark link only. Opening one of those
 * three "in a background tab" or "in a new window" would hand it to another app
 * (mail, the dialler; Chrome no longer shows FTP), so the promised tab would be
 * a false claim. The notice says what the link is and to click it. Not usable:
 * `javascript:`, an empty href, a bare `#`, no href, and any other scheme
 * (`data:`, `blob:`, `file:`, `chrome:`, app links). A press on such a "link"
 * resolves to the page context instead (gesture-host.js), so its guide offers
 * commands that can run; the notices here are the safety net behind that.
 *
 * SCROLL WHAT THE USER IS LOOKING AT (W-T30)
 * ------------------------------------------
 * The testbed's scroll moves the window. Gmail, Slack, Docs and Notion do not
 * scroll the window: their content scrolls inside a nested `overflow-y: auto`
 * container, so page D and U moved nothing while the status line said they
 * had. The extension's `scrollTo` walks up from the pressed element to the
 * nearest container that can scroll (computed `overflow-y` `auto`, `scroll` or
 * `overlay`, and `scrollHeight > clientHeight + 1`), else falls back to
 * `document.scrollingElement` when the page can scroll (a plain page, as
 * before). It says "Already at the bottom/top" at an edge (within 1 px) and
 * "Nothing to scroll here" when nothing can scroll; "Scrolled" only when
 * something will move. The testbed's own scroll is untouched.
 *
 * BACK AND FORWARD FROM INSIDE A FRAME (W-T34)
 * --------------------------------------------
 * With `all_frames` on, a gesture can start inside an iframe. There,
 * `window.history` and the Navigation API describe the *frame*, not the tab:
 * page L/R would say "nothing to go back to" for a tab that has a page behind
 * it, or move only the frame. So in a sub-frame (`isSubFrame(win)`: `win.top`
 * is a different window, read inside a try/catch) Back and Forward are not
 * answered from the frame at all. They go to the service worker as
 * ACTION_GO_BACK / ACTION_GO_FORWARD, which calls `chrome.tabs.goBack` /
 * `goForward` on `sender.tab.id` (no permission needed). "Went back one page"
 * is said only when that call resolved; a rejection ("Cannot find a next page
 * in history.") is "nothing to go back to", and any other failure says what
 * went wrong. The top frame is unchanged: it never sends these actions, and
 * keeps W-T19/W-T23's history and Navigation API path exactly.
 *
 * THE EXTENSION'S OWN COMMANDS (W-T36, release 1.1.0)
 * ---------------------------------------------------
 * Three commands are not in the study vocabulary at all (`extra-commands.js`).
 * `execute` asks `extraCommandIdFor(context, tokens)` before `commandIdFor`,
 * so a built-in slot never reaches the testbed runner. `planExtraAction`
 * plans each, and the service worker performs it:
 *
 *   page D,L  reopen-closed-tab     ACTION_REOPEN_CLOSED_TAB  chrome.sessions.restore()
 *   page U,L  new-incognito-window  ACTION_INCOGNITO_WINDOW   chrome.windows.create({ incognito: true })
 *   link U,L  open-link-incognito   ACTION_INCOGNITO_WINDOW   chrome.windows.create({ incognito: true, url })
 *
 * Open in incognito window resolves its address exactly as the four link
 * commands do (`linkAddressOf`, `isUsableAddress`, `linkNotice`): web
 * addresses only, so a `mailto:` or `tel:` link gets the same "not a web page"
 * notice and nothing opens. Every outcome is said as it happened, never a
 * false success (W-T23):
 *
 *   reopened              "Reopened the last closed tab." (or window). The
 *                         reopened page's title and address are never shown:
 *                         the status line lives in *this* page's DOM, where
 *                         its scripts could read them.
 *   nothing to restore    "Nothing to reopen."
 *   incognito refused     the reason, named: incognito turned off by policy or
 *                         a setting ("Incognito mode is disabled."), or the
 *                         browser's own error text for anything else
 *   opened                "Opened an incognito window."
 *
 * PERMISSIONS — the justification the manifest cannot carry
 * ---------------------------------------------------------
 * `manifest.json` must stay strictly valid JSON, so there is nowhere in it to
 * write a comment. `MANIFEST_PERMISSIONS` below is the list the manifest must
 * hold, and this is its justification, kept next to the code that spends it:
 *
 *   "bookmarks"  `chrome.bookmarks.create` — spent by, and only by,
 *                ACTION_BOOKMARK (link R).
 *   "sessions"   `chrome.sessions.restore()` — spent by, and only by,
 *                ACTION_REOPEN_CLOSED_TAB (page D,L, W-T36). It is called with
 *                no argument, so the browser reopens its own most recently
 *                closed tab or window; the closed-tab list is never read,
 *                listed or sent anywhere, and the worker answers only whether
 *                a tab or a window came back. On its own the permission adds
 *                no install warning.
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
 *   "scripting"  `chrome.scripting.executeScript` — spent by, and only by,
 *                `background.js`'s `injectIntoOpenTabs` (W-T34): on install or
 *                update, `content.js` is injected into the http(s) tabs that
 *                were already open, so gestures work there without a reload.
 *                It injects the extension's own file only, never code built
 *                from page data.
 *   host access  `http://` and `https://` on every host (`host_permissions`;
 *                asserted by the tests) — spent by ACTION_IMAGE_PNG (image L):
 *                the one fetch in the extension, of the image the user
 *                gestured on. Without it the worker's cross-origin read of the
 *                image is refused. The same grant is what lets `executeScript`
 *                reach an open tab, and lets `chrome.tabs.query({ url })` match
 *                and return the url of http(s) tabs without "tabs".
 *
 * And the permissions deliberately NOT requested, with what they would cost:
 *
 *   "tabs"       NOT requested. `chrome.tabs.create`, `.remove`, `.goBack` and
 *                `.goForward` need no permission; "tabs" only buys the right to
 *                *read* a tab's url/title/favicon, which nothing here does
 *                beyond what host access already shows. The tab a close or a
 *                frame's Back acts on is `sender.tab.id`, which every
 *                content-script message carries without permission.
 *   "windows"    Does not exist as a permission; `chrome.windows.create` is
 *                ungated, so ACTION_OPEN_WINDOW and ACTION_INCOGNITO_WINDOW
 *                cost nothing.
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

import { CONTEXT_LINK } from '../engine/context-resolver.js';
import {
  EFFECT_CLIPBOARD,
  EFFECT_HISTORY,
  EFFECT_NEW_TAB,
  EFFECT_SCROLL,
  NATIVE,
  STATUS_ERROR,
  STATUS_EXECUTED,
  commandIdFor,
  describeTarget,
  getCommand,
} from '../testbed/commands.js';
import {
  EXTRA_COMMAND_IDS as BUILT_IN_COMMAND_IDS,
  NEW_INCOGNITO_WINDOW,
  OPEN_LINK_INCOGNITO,
  REOPEN_CLOSED_TAB,
  extraCommandIdFor,
  getExtraCommand,
} from './extra-commands.js';

// --- the message protocol ---------------------------------------------------

/**
 * Effect type for a command the *service worker* performed. None of the
 * testbed's own effect types fits "the browser did it", and borrowing
 * `EFFECT_SIMULATION` for something that is emphatically not a simulation
 * would misreport A-3, so the demonstrator names its own.
 */
export const EFFECT_NATIVE = 'native-command';

/**
 * Effect type for a command the extension declined to perform (W-T28), because
 * there was nothing real to act on. It is said on the status line; it is never
 * a simulation.
 */
export const EFFECT_NOT_PERFORMED = 'not-performed';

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

/** Go back one page in the gesture's tab: page L from inside an iframe (W-T34). */
export const ACTION_GO_BACK = 'go-back';

/** Go forward one page in the gesture's tab: page R from inside an iframe (W-T34). */
export const ACTION_GO_FORWARD = 'go-forward';

/** Reopen the most recently closed tab or window (page D,L, W-T36). */
export const ACTION_REOPEN_CLOSED_TAB = 'reopen-closed-tab';

/**
 * Open an incognito window: empty (page U,L), or on a web address (link U,L)
 * when the request carries a `url` (W-T36).
 */
export const ACTION_INCOGNITO_WINDOW = 'open-incognito-window';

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
  ACTION_GO_BACK,
  ACTION_GO_FORWARD,
  ACTION_REOPEN_CLOSED_TAB,
  ACTION_INCOGNITO_WINDOW,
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

/**
 * The extension's own built-in commands (W-T36), mapped to the action that
 * performs each. Kept apart from `NATIVE_ACTION_BY_COMMAND`, which is A-3's
 * six simulated study cells and nothing else.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const EXTRA_ACTION_BY_COMMAND = Object.freeze({
  [REOPEN_CLOSED_TAB]: ACTION_REOPEN_CLOSED_TAB,
  [NEW_INCOGNITO_WINDOW]: ACTION_INCOGNITO_WINDOW,
  [OPEN_LINK_INCOGNITO]: ACTION_INCOGNITO_WINDOW,
});

/** The three built-in command ids, for tests and for the content script's log. */
export const EXTRA_COMMAND_IDS = BUILT_IN_COMMAND_IDS;

/** The one testbed command whose extension behaviour is the picture, not the address. */
export const COPY_IMAGE_COMMAND = 'copy-image';

/** The clipboard type copy image writes. */
export const PNG_TYPE = 'image/png';

/**
 * The permission list `manifest.json` must declare, in manifest order — five,
 * each spent by exactly one feature: `"bookmarks"` by ACTION_BOOKMARK,
 * `"storage"` by `bindings.js`'s two `chrome.storage.local` calls (FR-22),
 * `"downloads"` by ACTION_DOWNLOAD, `"scripting"` by `background.js`'s
 * `injectIntoOpenTabs` (W-T34), `"sessions"` by ACTION_REOPEN_CLOSED_TAB
 * (W-T36). Justified in this file's header and in `background.js`'s; asserted
 * by the tests, so the manifest cannot quietly grow a permission nothing uses.
 *
 * @type {ReadonlyArray<string>}
 */
export const MANIFEST_PERMISSIONS = Object.freeze([
  'bookmarks',
  'storage',
  'downloads',
  'scripting',
  'sessions',
]);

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
  // Only SVG markup is a picture. `describeTarget` serialises whatever element
  // it found, so an `<img>` with no source or a styled `role="img"` would
  // otherwise "save" as a broken .svg file.
  return isSvgMarkup(info?.markup)
    ? svgDataUrl(ensureSvgNamespace(info.markup, info.svgNamespace ?? null))
    : null;
}

// --- what a gesture can act on (W-T28) --------------------------------------

/** `http:` / `https:`: a web page. Every link command acts on it. */
export const ADDRESS_WEB = 'web';

/** `mailto:`: copied and bookmarked, never "opened in a tab". */
export const ADDRESS_MAIL = 'mail';

/** `tel:`: as `mailto:`. */
export const ADDRESS_PHONE = 'phone';

/** `ftp:`: as `mailto:`. Chrome no longer shows FTP in a tab. */
export const ADDRESS_FTP = 'ftp';

/** `javascript:`: page script. Never opened, copied or bookmarked. */
export const ADDRESS_SCRIPT = 'script';

/** No address at all: no href, an empty one, or a bare `#`. */
export const ADDRESS_NONE = 'none';

/** Any other scheme: `data:`, `blob:`, `file:`, `chrome:`, app links. */
export const ADDRESS_OTHER = 'other';

/** @type {Readonly<Record<string, string>>} */
const ADDRESS_BY_SCHEME = Object.freeze({
  'http:': ADDRESS_WEB,
  'https:': ADDRESS_WEB,
  'mailto:': ADDRESS_MAIL,
  'tel:': ADDRESS_PHONE,
  'ftp:': ADDRESS_FTP,
  'javascript:': ADDRESS_SCRIPT,
});

/**
 * The address kinds that make a press a link (gesture-host.js) and that copy
 * link and bookmark link act on. Open in background tab and open in new window
 * act on `ADDRESS_WEB` alone.
 *
 * @type {ReadonlyArray<string>}
 */
export const USABLE_ADDRESS_KINDS = Object.freeze([
  ADDRESS_WEB,
  ADDRESS_MAIL,
  ADDRESS_PHONE,
  ADDRESS_FTP,
]);

/** How far the address and image walks climb before giving up. */
const MAX_WALK_DEPTH = 64;

/**
 * @param {unknown} node a DOM node
 * @returns {boolean} whether it is an element
 */
function isElementNode(node) {
  return Boolean(node) && typeof node === 'object' && node.nodeType === 1;
}

/**
 * @param {unknown} node a DOM node
 * @returns {object | null} its parent element, or null
 */
function parentElementOf(node) {
  if (!node || typeof node !== 'object') return null;
  const parent = node.parentElement ?? node.parentNode ?? null;
  return isElementNode(parent) ? parent : null;
}

/**
 * @param {unknown} node the press target, possibly a text node
 * @returns {object | null} it, or its parent when it is not an element
 */
function elementOrParent(node) {
  return isElementNode(node) ? node : parentElementOf(node);
}

/**
 * @param {object | null} node an element
 * @param {string} name an attribute name
 * @returns {string | null} its value, or null when absent or unreadable
 */
function attributeOf(node, name) {
  if (!isElementNode(node) || typeof node.getAttribute !== 'function') return null;
  try {
    const value = node.getAttribute(name);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/**
 * @param {object | null} node an element
 * @returns {string} its tag name, upper case, or ''
 */
function tagNameOf(node) {
  return isElementNode(node) && typeof node.tagName === 'string' ? node.tagName.toUpperCase() : '';
}

/**
 * @param {object | null} node an element
 * @returns {string} its collapsed text, or ''
 */
function textContentOf(node) {
  return typeof node?.textContent === 'string' ? node.textContent.replace(/\s+/g, ' ').trim() : '';
}

/**
 * @param {object | null} element an element
 * @returns {string | undefined} the base a relative href resolves against
 */
function baseUrlOf(element) {
  const doc = element?.ownerDocument ?? globalThis.document ?? null;
  const base = doc?.baseURI;
  return typeof base === 'string' && base.length > 0 ? base : undefined;
}

/**
 * Classify one href.
 *
 * The raw attribute decides "no address": a browser reflects `href=""` and
 * `href="#"` as the page's own URL, which is not what the author gave. The
 * resolved URL (the element's `.href`, or the attribute against the base)
 * decides the scheme, so `JavaScript:`, leading spaces and embedded tabs are
 * all caught by the URL parser rather than by a pattern.
 *
 * @param {unknown} raw the `href` attribute as written
 * @param {unknown} [resolved] the element's resolved `.href`, when it has one
 * @param {string} [base] the base URL for a relative `raw`
 * @returns {{kind: string, url: string | null, scheme: string | null}} the address;
 *   `url` is null for no address and for `javascript:`
 */
export function classifyHref(raw, resolved = null, base = undefined) {
  const none = { kind: ADDRESS_NONE, url: null, scheme: null };
  if (typeof raw !== 'string') return none;
  const text = raw.trim();
  if (text === '' || text === '#') return none;
  const source = typeof resolved === 'string' && resolved.length > 0 ? resolved : text;
  let parsed;
  try {
    parsed = new URL(source, base);
  } catch {
    return none;
  }
  const scheme = parsed.protocol.toLowerCase();
  const kind = ADDRESS_BY_SCHEME[scheme] ?? ADDRESS_OTHER;
  return { kind, url: kind === ADDRESS_SCRIPT ? null : parsed.href, scheme };
}

/**
 * @param {{kind?: string} | null} address a `classifyHref` / `linkAddressOf` result
 * @returns {boolean} whether it is an address copy link and bookmark link act on
 */
export function isUsableAddress(address) {
  return USABLE_ADDRESS_KINDS.includes(address?.kind);
}

/**
 * The address a link gesture acts on. Walks up from the press target through
 * every element that is an `<a>` or carries an `href` (the elements
 * `describeTarget` reads) and returns the first usable one, so a
 * `role="link"` inside an `<a href>` still has its address. When none is
 * usable, the nearest one found says why; when there is none at all, the kind
 * is `ADDRESS_NONE`. Reads attributes only.
 *
 * @param {object | null} target the press target
 * @returns {{kind: string, url: string | null, scheme: string | null, element: object | null}}
 *   the address and the element that carries it
 */
export function linkAddressOf(target) {
  let node = elementOrParent(target);
  let nearest = null;
  for (let depth = 0; node !== null && depth < MAX_WALK_DEPTH; depth += 1) {
    const raw = attributeOf(node, 'href');
    if (raw !== null || tagNameOf(node) === 'A') {
      const resolved = typeof node.href === 'string' ? node.href : null;
      const address = { ...classifyHref(raw, resolved, baseUrlOf(node)), element: node };
      if (isUsableAddress(address)) return Object.freeze(address);
      if (nearest === null) nearest = address;
    }
    node = parentElementOf(node);
  }
  return Object.freeze(nearest ?? { kind: ADDRESS_NONE, url: null, scheme: null, element: null });
}

/**
 * @param {object | null} target the press target
 * @returns {string} the accessible name of the link-like element pressed, or ''
 */
function linkNameOf(target) {
  let node = elementOrParent(target);
  for (let depth = 0; node !== null && depth < MAX_WALK_DEPTH; depth += 1) {
    const role = (attributeOf(node, 'role') ?? '').trim().toLowerCase();
    if (tagNameOf(node) === 'A' || attributeOf(node, 'href') !== null || role === 'link') {
      const label = (attributeOf(node, 'aria-label') ?? '').replace(/\s+/g, ' ').trim();
      return label || textContentOf(node);
    }
    node = parentElementOf(node);
  }
  return textContentOf(elementOrParent(target));
}

/**
 * @param {unknown} markup candidate markup
 * @returns {boolean} whether it is an SVG element's markup, i.e. a picture
 */
export function isSvgMarkup(markup) {
  return typeof markup === 'string' && /^\s*<svg[\s>/]/i.test(markup);
}

/**
 * The element `describeTarget` reads for an image press — the same climb.
 *
 * @param {object | null} target the press target
 * @returns {object | null} the image element
 */
function imageElementOf(target) {
  let node = elementOrParent(target);
  for (let depth = 0; node !== null && depth < MAX_WALK_DEPTH; depth += 1) {
    if (
      ['IMG', 'SVG', 'PICTURE', 'CANVAS'].includes(tagNameOf(node)) ||
      attributeOf(node, 'src') !== null ||
      (attributeOf(node, 'role') ?? '') === 'img'
    ) {
      return node;
    }
    node = parentElementOf(node);
  }
  return elementOrParent(target);
}

/**
 * Whether an image press has anything real to act on: an image address, or
 * inline SVG markup. `<img src="">` reflects its `src` as the page's own URL,
 * so the attribute, not the property, decides that one.
 *
 * @param {object} info the target description
 * @param {object | null} target the press target
 * @returns {boolean} whether the image commands can act on it
 */
export function hasImageSource(info, target) {
  const element = imageElementOf(target);
  const raw = attributeOf(element, 'src');
  const current = typeof element?.currentSrc === 'string' ? element.currentSrc : '';
  const emptySrc = raw !== null && raw.trim() === '' && current === '';
  if (urlOrNull(info?.src) !== null && !emptySrc) return true;
  return isSvgMarkup(info?.markup);
}

// --- the "not done" notices (W-T28) -----------------------------------------

/**
 * How long a notice that something was NOT done stays on screen, ms. It
 * explains why and what to do instead, so it is read, not glanced at.
 */
export const NOTICE_MS = 6000;

/** Longest quoted name in a notice, characters. */
const NOTICE_NAME_CHARS = 40;

/**
 * @param {unknown} name the element's name
 * @param {string} fallback what to call it when it has none
 * @returns {string} the name, quoted and truncated, or the fallback
 */
function quotedName(name, fallback) {
  const text = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if (text.length === 0) return fallback;
  return `"${text.length > NOTICE_NAME_CHARS ? `${text.slice(0, NOTICE_NAME_CHARS - 1)}…` : text}"`;
}

/**
 * The four link commands: the verb each notice uses, and where an opened link
 * would have gone (only the two that open).
 *
 * @type {Readonly<Record<string, {verb: string, place: string | null}>>}
 */
const LINK_WORDS = Object.freeze({
  'open-in-background-tab': Object.freeze({ verb: 'open', place: 'tab' }),
  'open-in-new-window': Object.freeze({ verb: 'open', place: 'window' }),
  'copy-link': Object.freeze({ verb: 'copy', place: null }),
  'bookmark-link': Object.freeze({ verb: 'bookmark', place: null }),
});

/** The four link command ids, for the tests. */
export const LINK_COMMAND_IDS = Object.freeze(Object.keys(LINK_WORDS));

/**
 * The built-in link command (W-T36), worded like the two that open. Apart
 * from `LINK_WORDS` so `LINK_COMMAND_IDS` stays the study's four.
 *
 * @type {Readonly<Record<string, {verb: string, place: string, article: string}>>}
 */
const EXTRA_LINK_WORDS = Object.freeze({
  [OPEN_LINK_INCOGNITO]: Object.freeze({ verb: 'open', place: 'incognito window', article: 'an' }),
});

/**
 * @param {unknown} commandId a command id
 * @returns {{verb: string, place: string | null, article?: string} | undefined}
 *   how a link command's notice words it, or undefined when it is not one
 */
function linkWordsFor(commandId) {
  if (typeof commandId !== 'string') return undefined;
  return LINK_WORDS[commandId] ?? EXTRA_LINK_WORDS[commandId];
}

/**
 * @param {unknown} commandId a command id
 * @returns {string | null} its label — a study command's, or a built-in one's
 *   (W-T36) — or null when it is neither
 */
function labelOf(commandId) {
  return getCommand(commandId)?.label ?? getExtraCommand(commandId)?.label ?? null;
}

/** The three image commands, and the verb each notice uses. */
const IMAGE_VERBS = Object.freeze({
  'open-image-in-tab': 'open',
  'save-image': 'save',
  'copy-image': 'copy',
});

/** The three image command ids, for the tests. */
export const IMAGE_COMMAND_IDS = Object.freeze(Object.keys(IMAGE_VERBS));

/** What a usable, non-web address is, in words. */
const APP_LINK_NOUNS = Object.freeze({
  [ADDRESS_MAIL]: 'an email link',
  [ADDRESS_PHONE]: 'a phone link',
  [ADDRESS_FTP]: 'an FTP link',
});

/**
 * The notice for a link command that has nothing it may act on, or null when
 * it may act.
 *
 * @param {string} commandId one of the four link commands, or the built-in
 *   open in incognito window (W-T36)
 * @param {{kind: string, scheme: string | null}} address `linkAddressOf(target)`
 * @param {string} name the link's name
 * @returns {{reason: string, title: string, message: string} | null} the notice
 */
export function linkNotice(commandId, address, name) {
  const words = linkWordsFor(commandId);
  if (words === undefined) return null;
  const kind = address?.kind ?? ADDRESS_NONE;
  if (kind === ADDRESS_WEB) return null;
  if (words.place === null && isUsableAddress(address)) return null;

  const subject = quotedName(name, 'This item');
  const tail = words.place === null ? '' : ' Click it normally.';
  let message;
  if (APP_LINK_NOUNS[kind] !== undefined) {
    message = `${subject} is ${APP_LINK_NOUNS[kind]}, not a web page, so there's no page to open in ${words.article ?? 'a'} ${words.place}.${tail}`;
  } else if (kind === ADDRESS_SCRIPT) {
    message = `${subject} isn't a web link (it runs a script on this page), so there's no address to ${words.verb}.${tail}`;
  } else if (kind === ADDRESS_OTHER) {
    message = `${subject} isn't a web link (it's a ${address.scheme} address), so there's no web address to ${words.verb}.${tail}`;
  } else {
    message = `${subject} isn't a web link (it works like a button on this page), so there's no address to ${words.verb}.${tail}`;
  }
  return { reason: kind, title: labelOf(commandId) ?? commandId, message };
}

/**
 * @param {string} commandId one of the three image commands
 * @param {object} info the target description
 * @returns {{reason: string, title: string, message: string}} the notice
 */
export function imageNotice(commandId, info) {
  const subject = quotedName(info?.text, 'This image');
  return {
    reason: ADDRESS_NONE,
    title: getCommand(commandId)?.label ?? commandId,
    message: `${subject} has no image address, so there's nothing to ${IMAGE_VERBS[commandId] ?? 'do'}.`,
  };
}

/**
 * The last-resort notice, for a path that should be unreachable.
 *
 * @param {string} title the command label
 * @param {string} [why] what is missing
 * @returns {object} the announcement
 */
function unperformed(title, why = "PRISM can't do this on this page") {
  return { tone: 'error', title, message: `${why}, so nothing happened.`, holdMs: NOTICE_MS };
}

// --- planning ---------------------------------------------------------------

/**
 * @param {unknown} value a candidate URL
 * @returns {string | null} the URL, or null when it is not a usable one
 */
function urlOrNull(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** The two link actions that put a page in a tab or window: web addresses only. */
const OPEN_ACTIONS = Object.freeze([ACTION_BACKGROUND_TAB, ACTION_OPEN_WINDOW]);

/**
 * Decide the native action for one matched command, or `null`.
 *
 * `null` means "not one of A-3's six cells", and the caller runs the testbed's
 * own (native) effect; or "one of the six, but with nothing it may act on" —
 * no URL, a `javascript:` URL, a `mailto:` to open in a tab — and the caller
 * refuses it with a notice (W-T28). It never means "simulate it".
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
  // W-T28: the worker is never handed an address it must not act on.
  if (OPEN_ACTIONS.includes(action) && classifyHref(url).kind !== ADDRESS_WEB) return null;
  if (action === ACTION_BOOKMARK && !isUsableAddress(classifyHref(url))) return null;

  const text = typeof description.text === 'string' ? description.text.trim() : '';
  return Object.freeze({
    action,
    url,
    title: action === ACTION_BOOKMARK ? text || url : null,
  });
}

// --- the extension's own commands (W-T36) -----------------------------------

/**
 * The worker's `reason` when `chrome.sessions.restore()` had nothing to bring
 * back. The bridge says "Nothing to reopen." for it, and only for it.
 */
export const REASON_NOTHING_TO_RESTORE = 'nothing-to-restore';

/** The worker's `reason` when incognito windows are turned off in this browser. */
export const REASON_INCOGNITO_DISABLED = 'incognito-disabled';

/**
 * Chrome's rejection of `sessions.restore()` with an empty closed list
 * ("There are no recently closed sessions.").
 */
export const NOTHING_TO_RESTORE = /no recently closed sessions/i;

/**
 * Chrome's rejection of `windows.create({ incognito: true })` when incognito
 * is unavailable — the IncognitoModeAvailability policy, or a managed setting
 * ("Incognito mode is disabled.").
 */
export const INCOGNITO_DISABLED = /incognito mode is disabled/i;

/**
 * Plan one of the extension's built-in commands, or `null`.
 *
 * `null` means "not a built-in command", or open in incognito window with no
 * web address to open — which `execute` has already refused with a notice; a
 * planned request never carries an address the worker must not open.
 *
 * @param {unknown} commandId the matched command id
 * @param {object} [info] the target description; `url` is the link's address
 * @returns {{action: string, url?: string} | null} the request, or null
 */
export function planExtraAction(commandId, info = {}) {
  if (typeof commandId !== 'string') return null;
  const action = EXTRA_ACTION_BY_COMMAND[commandId];
  if (action === undefined) return null;
  if (commandId !== OPEN_LINK_INCOGNITO) return Object.freeze({ action });

  const url = urlOrNull(info?.url);
  if (url === null || classifyHref(url).kind !== ADDRESS_WEB) return null;
  return Object.freeze({ action, url });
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
     * @param {{tone?: string, title: string, message?: string, holdMs?: number}} detail
     *   what to say; `holdMs` keeps a longer notice up long enough to read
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
        const hold = Number.isFinite(detail.holdMs) && detail.holdMs > 0 ? detail.holdMs : ANNOUNCE_MS;
        timer = host.setTimeout(() => {
          style(banner, { display: 'none' });
          banner.setAttribute('data-prism-status', 'idle');
          timer = null;
        }, hold);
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

// --- scrolling what the user is looking at (W-T30) --------------------------

/** Computed `overflow-y` values that make an element a scroll container. */
const SCROLLABLE_OVERFLOW = Object.freeze(['auto', 'scroll', 'overlay']);

/** Viewport `overflow-y` values that lock the page: the site has frozen it. */
const LOCKED_OVERFLOW = Object.freeze(['hidden', 'clip']);

/** Sub-pixel layout slack, px: this close to an edge is at it. */
export const SCROLL_EDGE_PX = 1;

/** How far the scroll walk climbs. App DOMs nest deeper than the address walk's 64. */
const MAX_SCROLL_WALK_DEPTH = 512;

/** Tags and roles that make a scroll container "this list" in the status line. */
const LIST_TAGS = Object.freeze(['UL', 'OL', 'TABLE', 'TBODY']);
const LIST_ROLES = Object.freeze(['list', 'listbox', 'grid', 'treegrid', 'tree', 'feed', 'table']);
const LIST_SELECTOR = ['ul', 'ol', 'table', ...LIST_ROLES.map((role) => `[role="${role}"]`)].join(', ');

/**
 * @param {object | null} element an element
 * @param {object | null} view its window, for `getComputedStyle`
 * @returns {string} its computed `overflow-y`, lower case, or '' when unreadable
 */
function overflowYOf(element, view) {
  if (!isElementNode(element) || typeof view?.getComputedStyle !== 'function') return '';
  try {
    const value = view.getComputedStyle(element)?.overflowY;
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
  } catch {
    return '';
  }
}

/**
 * @param {object | null} element an element
 * @returns {number} how far it can scroll vertically, px (`scrollHeight - clientHeight`)
 */
function scrollRangeOf(element) {
  const height = Number(element?.scrollHeight);
  const client = Number(element?.clientHeight);
  return Number.isFinite(height) && Number.isFinite(client) ? Math.max(0, height - client) : 0;
}

/**
 * What page D and U scroll: the nearest scrollable ancestor of the press, or
 * the page itself. Reads layout and computed style only; moves nothing.
 *
 * The walk starts at the pressed element and stops below the root, which is
 * the fallback's. The body is a candidate only when the root's `overflow-y`
 * is not `visible`: otherwise the body's value is the viewport's, and the body
 * is no scroll container of its own. The page counts as scrollable when it has
 * room and the viewport's `overflow-y` is not `hidden` / `clip` (a site that
 * froze its page, e.g. under a modal, is not scrolled behind the user's back).
 *
 * @param {object | null} target the press target
 * @param {{doc?: object | null, win?: object | null}} [surroundings] the
 *   document and window, used when the target does not name its own
 * @returns {{element: object, isPage: boolean} | null} the container, and
 *   whether it is `document.scrollingElement`; null when nothing can scroll
 */
export function scrollContainerFor(target, { doc = null, win = null } = {}) {
  const start = elementOrParent(target);
  const owner = start?.ownerDocument ?? doc ?? null;
  const view = owner?.defaultView ?? win ?? null;
  const root = owner?.documentElement ?? null;
  const body = owner?.body ?? null;
  const page = owner?.scrollingElement ?? root;
  const rootOverflow = overflowYOf(root, view);
  const bodyIsViewport = rootOverflow === '' || rootOverflow === 'visible';

  let node = start;
  for (let depth = 0; node !== null && depth < MAX_SCROLL_WALK_DEPTH; depth += 1) {
    if (node === root || node === page) break;
    if (
      !(node === body && bodyIsViewport) &&
      scrollRangeOf(node) > SCROLL_EDGE_PX &&
      SCROLLABLE_OVERFLOW.includes(overflowYOf(node, view))
    ) {
      return { element: node, isPage: false };
    }
    node = parentElementOf(node);
  }

  if (!isElementNode(page) || scrollRangeOf(page) <= SCROLL_EDGE_PX) return null;
  const viewportOverflow = bodyIsViewport ? overflowYOf(body, view) : rootOverflow;
  if (LOCKED_OVERFLOW.includes(viewportOverflow)) return null;
  return { element: page, isPage: true };
}

/**
 * @param {object} container a scroll container that is not the page
 * @returns {string} what the status line calls it
 */
function containerNoun(container) {
  const role = (attributeOf(container, 'role') ?? '').trim().toLowerCase();
  if (LIST_TAGS.includes(tagNameOf(container)) || LIST_ROLES.includes(role)) return 'this list';
  try {
    if (typeof container.querySelector === 'function' && container.querySelector(LIST_SELECTOR) !== null) {
      return 'this list';
    }
  } catch {
    // Unreadable is not a list.
  }
  return 'this panel';
}

// --- Back and Forward from inside a frame (W-T34) ---------------------------

/**
 * Whether the content script is running in a sub-frame (an iframe), where
 * `history` and `navigation` describe the frame rather than the tab.
 *
 * `win.top` is readable from any frame, cross-origin included, and a top-level
 * window's `top` is itself. It is read inside a try/catch: a window that will
 * not say is not provably the top, and the tab-level route is safe for either.
 * No window, or a `top` that is null or absent (a detached frame, a test
 * shim), is not a sub-frame, so the top-frame path stays the default.
 *
 * @param {object | null} win the content script's window
 * @returns {boolean} true only in a frame whose top is another window
 */
export function isSubFrame(win) {
  if (win === null || typeof win !== 'object') return false;
  try {
    const top = win.top;
    return top !== null && top !== undefined && top !== win;
  } catch {
    return true;
  }
}

/**
 * Chrome's rejection of `chrome.tabs.goBack` / `goForward` when the tab has no
 * entry in that direction ("Cannot find a next page in history."). That answer
 * is "nothing to go back to"; any other rejection is reported as itself.
 */
export const NO_HISTORY_ENTRY = /cannot find a next page in history/i;

/** The `chrome.tabs` call a frame's Back or Forward asks the worker for, by action. */
const TAB_TRAVERSAL_API = Object.freeze({
  [ACTION_GO_BACK]: 'chrome.tabs.goBack',
  [ACTION_GO_FORWARD]: 'chrome.tabs.goForward',
});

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
 * before). Scroll moves the nearest scrollable container under the press, or
 * the page, and never claims a scroll that did not happen (W-T30; the header's
 * SCROLL section). Copy without an async clipboard is the testbed's own native
 * effect, untouched.
 *
 * W-T28: the base's `simulate`, `historyGo` and `openTab` are never called.
 * Each can show the testbed's SIMULATED badge, and a live page must never see
 * it. `simulate` and a Back/Forward with no `history` say, on this module's
 * status line, that nothing happened; inline SVG opens through the worker.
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
 * IN A SUB-FRAME (W-T34) the table above does not apply: the frame's history
 * is not the tab's. `isSubFrame(win)` sends ACTION_GO_BACK / ACTION_GO_FORWARD
 * to the worker (`chrome.tabs.goBack` / `goForward` on the sender's tab) and
 * says "Went back one page." only when that resolves; `history.go` and
 * `navigation` are not touched. In the top frame nothing here changes.
 *
 * @param {object} options
 * @param {object} options.base the testbed `createDomEffects()` adapter
 * @param {(request: object) => Promise<object>} options.dispatch the dispatcher
 * @param {object} [options.announcer] the status surface
 * @param {{go: Function, length?: number}} [options.history] the page's real
 *   `window.history`. Back and Forward call `history.go(-1 | +1)` directly
 *   instead of the testbed's session-guarded `historyGo`. That guard exists so
 *   a study participant can never Back out of the testbed and lose an
 *   unexported log (FR-17, FR-19); on a live website it means Back and Forward
 *   never navigate, and it answers with a SIMULATED badge. The testbed's guard
 *   is untouched — the extension never calls it. Without a `history`, Back and
 *   Forward say they did nothing (W-T28).
 * @param {object | null} [options.navigation] the Navigation API object;
 *   defaults to the content script's `navigation` (Chrome 102+, the manifest's
 *   minimum), read when the effects are built, not at module load
 * @param {object | null} [options.win] the window, for the navigation events,
 *   the watch timer, computed styles and the sub-frame check (`win.top`);
 *   defaults to the content script's `window`
 * @param {object | null} [options.doc] the document scroll falls back to when
 *   the press target names none; defaults to the content script's `document`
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
  doc = globalThis.document ?? null,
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

  /**
   * W-T34: Back/Forward from inside an iframe. The frame's own history is not
   * the tab's, so the service worker moves the tab, and "went" is said only
   * when its `chrome.tabs` call resolved.
   *
   * @param {boolean} back the direction
   * @returns {object} a pending history effect; `done` resolves to
   *   `{ navigated, via, reason? }`
   */
  function traverseTab(back) {
    const delta = back ? -1 : 1;
    const title = back ? 'Back' : 'Forward';
    const way = back ? 'back' : 'forward';
    const action = back ? ACTION_GO_BACK : ACTION_GO_FORWARD;
    const api = TAB_TRAVERSAL_API[action];

    /**
     * @param {unknown} reason why the worker did not move the tab
     * @returns {{navigated: false, via: null, reason: string}} the outcome, announced
     */
    function notMoved(reason) {
      const text = typeof reason === 'string' && reason.length > 0 ? reason : reasonOf(reason);
      say(
        NO_HISTORY_ENTRY.test(text)
          ? { tone: 'error', title, message: `nothing to go ${way} to.` }
          : { tone: 'error', title, message: `the browser did not go ${way} (${text}), so nothing happened.` },
      );
      return { navigated: false, via: null, reason: text };
    }

    say({ tone: 'pending', title, message: `going ${way}…` });
    let sent;
    try {
      sent = Promise.resolve(dispatch({ action }));
    } catch (error) {
      sent = Promise.reject(error);
    }
    const done = sent.then(
      (response) => {
        // The context guard says the one friendly thing instead.
        if (response?.invalidated === true) return { navigated: false, via: null, invalidated: true };
        if (response?.ok === true) {
          say({ tone: 'success', title, message: `Went ${way} one page.` });
          return { navigated: true, via: api };
        }
        return notMoved(response?.error ?? 'no answer from the service worker');
      },
      (error) => notMoved(reasonOf(error)),
    );

    return {
      type: EFFECT_HISTORY,
      ok: true,
      native: true,
      delta,
      frame: 'sub',
      action,
      pending: true,
      done,
      summary: `In a sub-frame: asked the service worker for ${api}(sender tab); "went ${way}" only if it resolves`,
    };
  }

  return {
    /**
     * W-T30: scroll what the press is over — the nearest scrollable container,
     * else the page — and say only what happened. Never the testbed's
     * `scrollTo`, which moves the window and always says it scrolled.
     *
     * @param {{position: string, commandId?: string, target?: object | null}} payload
     * @returns {object} a scroll effect; `scrolled` says whether anything will move
     */
    scrollTo(payload) {
      const toBottom = payload?.position === 'bottom';
      const edge = toBottom ? 'bottom' : 'top';
      const title = getCommand(payload?.commandId)?.label ?? (toBottom ? 'Scroll to bottom' : 'Scroll to top');
      const effect = { type: EFFECT_SCROLL, native: true, position: edge };
      const found = scrollContainerFor(payload?.target ?? null, { doc, win });

      if (found === null) {
        say({ tone: 'error', title, message: 'Nothing to scroll here.' });
        return {
          ...effect,
          ok: false,
          scrolled: false,
          container: null,
          summary: 'Nothing to scroll here — no scrollable container under the press, and the page cannot scroll',
        };
      }

      const { element, isPage } = found;
      const where = isPage ? 'the page' : containerNoun(element);
      const container = isPage ? 'page' : 'element';
      const range = scrollRangeOf(element);
      const current = Number(element.scrollTop);
      const at = Number.isFinite(current) ? current : 0;
      if (toBottom ? range - at <= SCROLL_EDGE_PX : at <= SCROLL_EDGE_PX) {
        say({ tone: 'error', title, message: `Already at the ${edge} of ${where}.` });
        return {
          ...effect,
          ok: true,
          scrolled: false,
          container,
          summary: `Already at the ${edge} of ${where}; nothing scrolled`,
        };
      }

      const top = toBottom ? range : 0;
      try {
        if (typeof element.scrollTo === 'function') element.scrollTo({ top, behavior: 'smooth' });
        else element.scrollTop = top;
      } catch (error) {
        say({ tone: 'error', title, message: `the browser refused to scroll ${where} (${reasonOf(error)}).` });
        return {
          ...effect,
          ok: false,
          scrolled: false,
          container,
          summary: `Scroll refused: ${reasonOf(error)}`,
        };
      }
      say({ tone: 'success', title, message: `Scrolled to the ${edge} of ${where}.` });
      return {
        ...effect,
        ok: true,
        scrolled: true,
        container,
        top,
        summary: `Scrolled ${where} to the ${edge} (${isPage ? 'document.scrollingElement' : 'nearest scrollable container'})`,
      };
    },

    historyGo(payload) {
      const back = payload?.delta < 0;
      // W-T34: in an iframe, the tab moves, not the frame. The top frame
      // never takes this branch, so everything below is W-T19/W-T23 as was.
      if (isSubFrame(win)) return traverseTab(back);
      const delta = back ? -1 : 1;
      const title = back ? 'Back' : 'Forward';
      const way = back ? 'back' : 'forward';
      if (history === null || typeof history?.go !== 'function') {
        // W-T28: never the testbed's guarded step, whose refusal is simulated.
        say(unperformed(title, "PRISM can't reach this page's history"));
        return {
          type: EFFECT_HISTORY,
          ok: false,
          native: false,
          performed: false,
          navigated: false,
          delta,
          summary: `${title} not performed — the extension was given no page history`,
        };
      }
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
    /**
     * W-T28: the testbed's simulation is never shown on a live page. The
     * bridge refuses every simulated cell before the runner, so this is a
     * backstop: it says nothing happened, and does nothing.
     *
     * @param {object} payload the testbed's simulate payload
     * @returns {object} a not-performed effect
     */
    simulate(payload) {
      const title =
        typeof payload?.title === 'string' && payload.title.length > 0 ? payload.title : 'PRISM';
      say(unperformed(title));
      return {
        type: EFFECT_NOT_PERFORMED,
        ok: false,
        native: false,
        performed: false,
        commandId: payload?.commandId ?? null,
        summary: `${title} not performed — the extension never simulates a command`,
      };
    },

    openTab(payload) {
      let url = urlOrNull(payload?.url);
      let shown = url;
      if (url === null && isSvgMarkup(payload?.markup)) {
        // An inline SVG figure: a local `data:` URL of its own markup, opened
        // by the worker like any other address (the testbed's `window.open`
        // of a blob URL answers null under `noopener`, and so announced a
        // SIMULATED "Could not open a tab" for a tab that did open).
        url = svgDataUrl(ensureSvgNamespace(payload.markup, svgNamespaceOf(payload.target ?? null)));
        shown = 'the inline SVG image';
      }
      if (url === null) {
        const title = getCommand(payload?.commandId)?.label ?? 'Open in a new tab';
        say(unperformed(title, "there's no address to open"));
        return {
          type: EFFECT_NEW_TAB,
          ok: false,
          native: false,
          opened: false,
          performed: false,
          url: null,
          purpose: payload?.purpose,
          summary: 'Nothing to open — the target has no address',
        };
      }

      say({ tone: 'pending', title: 'Opening in a new tab', message: shown });
      dispatch({ action: ACTION_FOREGROUND_TAB, url }).then((response) => {
        if (response.invalidated === true) return; // the context guard speaks
        say(
          response.ok
            ? { tone: 'success', title: 'Opened in a new tab', message: shown }
            : { tone: 'error', title: 'Could not open a tab', message: response.error ?? shown },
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
        summary: `Opening ${shown} in a new tab (chrome.tabs.create)`,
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
 * One decision, taken per command: a link or image command with nothing real
 * to act on is refused with a notice (W-T28); if `planNativeAction` produces a
 * request, the service worker performs it for real (A-3); copy image puts the
 * picture on the clipboard (see COPY IMAGE in the header); otherwise the
 * testbed's own runner executes the command exactly as the study instrument
 * does — only ever for the ten cells it performs natively. The match itself is
 * `commandIdFor()` from `commands.js` — the same table, read once.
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

  /**
   * Decline a command that has nothing real to act on (W-T28): say why on the
   * status line, perform nothing, and report it as an error — never as a
   * simulation.
   *
   * @param {string} context the context
   * @param {string[]} sequence the tokens
   * @param {string} commandId the command
   * @param {object} info the target description
   * @param {{reason: string, title: string, message: string}} notice what to say
   * @returns {object} a `CommandResult`
   */
  function refuse(context, sequence, commandId, info, notice) {
    say({ tone: 'error', title: notice.title, message: notice.message, holdMs: NOTICE_MS });
    return {
      ok: false,
      status: STATUS_ERROR,
      commandId,
      label: labelOf(commandId),
      context,
      tokens: sequence,
      kind: NATIVE,
      simulated: false,
      effect: null,
      target: info,
      error: notice.message,
      reason: notice.reason,
    };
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

  /**
   * The status line one built-in command's settled request shows (W-T36).
   * Success is said only of a response that reports it, and the reopened
   * page is never named (see the header).
   *
   * @param {string} commandId the built-in command
   * @param {object} response the worker's answer
   * @param {object} info the target description
   * @returns {{detail: object, outcome: string}} the announcement and its outcome
   */
  function extraOutcome(commandId, response, info) {
    const title = labelOf(commandId) ?? commandId;
    const reason = typeof response?.error === 'string' && response.error.length > 0
      ? response.error
      : 'no answer from the service worker';
    const failed = (message, outcome) => ({
      detail: { tone: 'error', title, message, holdMs: NOTICE_MS },
      outcome,
    });

    if (commandId === REOPEN_CLOSED_TAB) {
      if (response?.ok === true) {
        const what = response.detail?.kind === 'window' ? 'window' : 'tab';
        return { detail: { tone: 'success', title, message: `Reopened the last closed ${what}.` }, outcome: 'reopened' };
      }
      if (response?.reason === REASON_NOTHING_TO_RESTORE) return failed('Nothing to reopen.', 'nothing');
      return failed(`the browser reopened nothing (${reason}).`, 'failed');
    }

    const linked = commandId === OPEN_LINK_INCOGNITO;
    if (response?.ok === true) {
      return {
        detail: {
          tone: 'success',
          title,
          message: linked ? `Opened ${info.label} in an incognito window.` : 'Opened an incognito window.',
        },
        outcome: 'opened',
      };
    }
    if (response?.reason === REASON_INCOGNITO_DISABLED) {
      return failed(
        `incognito windows are turned off in this browser, by policy or a setting (${reason}), so nothing was opened.`,
        'refused',
      );
    }
    return failed(`the browser did not open an incognito window (${reason}).`, 'refused');
  }

  /**
   * Perform one of the extension's built-in commands through the worker
   * (W-T36). The plan exists — `execute` refused anything with nothing to act
   * on — so this says pending now, and the outcome when the worker answers.
   *
   * @param {string} context the context
   * @param {string[]} sequence the tokens
   * @param {string} commandId the built-in command
   * @param {object} info the target description
   * @param {{action: string, url?: string}} plan the request
   * @returns {object} a `CommandResult`
   */
  function runExtra(context, sequence, commandId, info, plan) {
    const label = labelOf(commandId) ?? commandId;
    const pending =
      commandId === REOPEN_CLOSED_TAB
        ? 'reopening the most recently closed tab or window…'
        : commandId === OPEN_LINK_INCOGNITO
          ? `opening ${info.label} in an incognito window…`
          : 'opening an incognito window…';
    say({ tone: 'pending', title: label, message: pending });

    let sent;
    try {
      sent = Promise.resolve(dispatch(plan));
    } catch (error) {
      sent = Promise.reject(error);
    }
    const done = sent
      .then(
        (response) => response,
        (error) => ({ ok: false, action: plan.action, error: reasonOf(error) }),
      )
      .then((response) => {
        if (response?.invalidated === true) return { ...response, outcome: 'invalidated' }; // the context guard speaks
        const { detail, outcome } = extraOutcome(commandId, response, info);
        say(detail);
        return { ...response, outcome };
      });

    return {
      ok: true,
      status: STATUS_EXECUTED,
      commandId,
      label,
      context,
      tokens: sequence,
      // Not a study cell at all: the extension's own command, performed by the
      // browser. Never simulated.
      kind: NATIVE,
      simulated: false,
      builtIn: true,
      effect: {
        type: EFFECT_NATIVE,
        ok: true,
        native: true,
        pending: true,
        action: plan.action,
        url: plan.url ?? null,
        commandId,
        summary: `${label}: ${pending} (chrome.* via the service worker)`,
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
      // W-T36: the extension's own slots first. None of them is a study cell,
      // so `commandIdFor` would answer null for each; asking first keeps a
      // built-in command from ever reaching the testbed runner.
      const builtInId = extraCommandIdFor(context, sequence);
      const commandId = builtInId ?? commandIdFor(context, sequence);
      const describeOptions =
        typeof getSelectionText === 'function' ? { getSelectionText } : {};

      // W-T28: a link command acts on the element that carries a usable
      // address, or on nothing. The pressed element is only read — never
      // clicked, focused or sent an event.
      let subject = target;
      let address = null;
      if (context === CONTEXT_LINK && linkWordsFor(commandId) !== undefined) {
        address = linkAddressOf(target);
        const notice = linkNotice(commandId, address, linkNameOf(target));
        if (notice !== null) {
          return refuse(context, sequence, commandId, describeTarget(context, target, describeOptions), notice);
        }
        subject = address.element;
      }

      const described = describeTarget(context, subject, describeOptions);
      let info =
        described.markup === null ? described : { ...described, svgNamespace: svgNamespaceOf(subject) };
      if (address !== null) info = { ...info, url: address.url };

      if (builtInId !== null) {
        const extraPlan = planExtraAction(builtInId, info);
        if (extraPlan === null) {
          // The link checks above answer every case known; this keeps a
          // built-in command with nothing to act on from claiming anything.
          const notice = unperformed(labelOf(builtInId) ?? builtInId);
          return refuse(context, sequence, builtInId, info, { reason: 'unplanned', ...notice });
        }
        return runExtra(context, sequence, builtInId, info, extraPlan);
      }

      if (IMAGE_VERBS[commandId] !== undefined && !hasImageSource(info, subject)) {
        return refuse(context, sequence, commandId, info, imageNotice(commandId, info));
      }

      if (commandId === COPY_IMAGE_COMMAND && canWritePictures()) {
        return copyPicture(context, sequence, info);
      }

      const plan = planNativeAction(commandId, info);

      if (plan === null && NATIVE_ACTION_BY_COMMAND[commandId] !== undefined) {
        // One of the six cells the testbed simulates, with nothing it may act
        // on. The checks above answer every case known; this keeps the runner
        // (and its SIMULATED badge) out of reach of any case they miss.
        const label = getCommand(commandId)?.label ?? commandId;
        const notice = unperformed(label);
        return refuse(context, sequence, commandId, info, { reason: 'unplanned', ...notice });
      }

      if (plan === null) {
        // Not one of A-3's cells: the study instrument's own native effect.
        return runner.execute(context, sequence, subject, describeOptions);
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
