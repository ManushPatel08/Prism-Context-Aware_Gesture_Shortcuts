/**
 * PRISM extension demonstrator — native command bridge (SRS FR-21, §3.2, A-3).
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * A-3 says browser-privileged commands are *simulated* in the testbed "and
 * performed natively only in the extension demonstrator". `src/testbed/
 * commands.js` holds the whole 16-cell §3.2 vocabulary and marks five cells
 * `SIMULATED` because a web page genuinely cannot perform them:
 *
 *   link   D    open in background tab   no page API asks for background placement
 *   link   U    open in new window       window features are downgraded to a tab
 *   link   R    bookmark link            bookmarks live in the browser profile
 *   page   D,R  close tab                window.close() closes only script-opened windows
 *   page   U,R  new tab                  the New Tab page is a privileged URL
 *
 * An extension *can* do all five, through the service worker. This module is
 * the redirection: for exactly those five command ids it produces a native
 * action request instead of calling the testbed's `effects.simulate`, and for
 * everything else it hands straight back to the testbed runner. The vocabulary,
 * the ids, the labels and the target description all still come from
 * `commands.js` — nothing here restates the table (FR-08 stays single-sourced).
 *
 * The sixth simulated cell, `image D` / save image, is **deliberately left
 * simulated**: performing it natively needs the `downloads` permission, this
 * task does not implement it, and a permission nothing uses cannot be
 * justified. It keeps the testbed's simulated effect.
 *
 * PERMISSIONS — the justification the manifest cannot carry
 * ---------------------------------------------------------
 * `manifest.json` must stay strictly valid JSON, so there is nowhere in it to
 * write a comment. `MANIFEST_PERMISSIONS` below is the list the manifest must
 * hold, and this is its justification, kept next to the code that spends it:
 *
 *   "bookmarks"  `chrome.bookmarks.create` — the only API here that is gated.
 *                Spent by, and only by, ACTION_BOOKMARK (link R).
 *   "storage"    Not spent by this file at all. It is FR-22's, spent by
 *                `bindings.js` (`storage.get` / `storage.set` on one local key)
 *                so a custom gesture survives a browser restart; its full
 *                justification is that file's header, and `background.js`
 *                carries the manifest-wide block. It is listed here because
 *                `MANIFEST_PERMISSIONS` is the single list the tests assert the
 *                manifest against — the list is the manifest's, not this file's.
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
 *   "downloads"  NOT requested — save image stays simulated (above).
 *   "storage.sync" NOT used. FR-22 asks for local persistence only, so
 *                `bindings.js` writes `chrome.storage.local`; no sync, no
 *                network, no profile data.
 *   host perms   NOT requested. The content script's own `matches` grant the
 *                page access; no cross-origin fetch is ever made.
 *
 * DOM AND `chrome` BY INJECTION. Nothing here reads a global: the runtime
 * arrives through `createRuntimeDispatch({ runtime })` and the document through
 * `createStatusAnnouncer({ doc })`, so the whole module is drivable under Node
 * against a stubbed `chrome` and a DOM shim (NFR-10), which is how it is
 * tested.
 */

import {
  EFFECT_NEW_TAB,
  NATIVE,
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
]);

/**
 * The §3.2 cells the testbed simulates and the extension performs for real
 * (A-3), mapped to the action that performs each. `save-image` is absent on
 * purpose — see the header.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const NATIVE_ACTION_BY_COMMAND = Object.freeze({
  'open-in-background-tab': ACTION_BACKGROUND_TAB,
  'open-in-new-window': ACTION_OPEN_WINDOW,
  'bookmark-link': ACTION_BOOKMARK,
  'close-tab': ACTION_CLOSE_TAB,
  'new-tab': ACTION_NEW_TAB,
});

/** The five command ids above, for tests and for the operator guide. */
export const NATIVE_COMMAND_IDS = Object.freeze(Object.keys(NATIVE_ACTION_BY_COMMAND));

/**
 * The permission list `manifest.json` must declare, in manifest order — two,
 * each spent by exactly one feature: `"bookmarks"` by ACTION_BOOKMARK here,
 * `"storage"` by `bindings.js`'s two `chrome.storage.local` calls (FR-22).
 * Justified in this file's header and in `background.js`'s; asserted by the
 * tests, so the manifest cannot quietly grow a permission nothing uses.
 *
 * @type {ReadonlyArray<string>}
 */
export const MANIFEST_PERMISSIONS = Object.freeze(['bookmarks', 'storage']);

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
 * @param {object} [info] the `describeTarget()` description of the press target
 * @returns {{action: string, url: string | null, title: string | null} | null}
 *   the request to send to the service worker, or null
 */
export function planNativeAction(commandId, info = {}) {
  if (typeof commandId !== 'string') return null;
  const action = NATIVE_ACTION_BY_COMMAND[commandId];
  if (action === undefined) return null;

  const description = info === null || typeof info !== 'object' ? {} : info;
  const url = urlOrNull(description.url);
  if (URL_ACTIONS.includes(action) && url === null) return null;

  const text = typeof description.text === 'string' ? description.text.trim() : '';
  return Object.freeze({
    action,
    url,
    title: action === ACTION_BOOKMARK ? text || url : null,
  });
}

// --- dispatch ---------------------------------------------------------------

/**
 * Bind a dispatcher to the extension runtime.
 *
 * Every failure is turned into a resolved `{ ok: false, error }`: a rejected
 * promise crossing into a page's own console is exactly the "console error on
 * a page we cannot serve" A-10 asks us not to produce.
 *
 * @param {object} options
 * @param {{sendMessage: Function}} options.runtime `chrome.runtime`, injected
 * @returns {(request: object) => Promise<object>} the dispatcher
 */
export function createRuntimeDispatch({ runtime } = {}) {
  if (runtime === null || typeof runtime !== 'object' || typeof runtime.sendMessage !== 'function') {
    throw new TypeError('createRuntimeDispatch: runtime must expose sendMessage');
  }

  return async function dispatch(request) {
    try {
      const response = await runtime.sendMessage({ type: MESSAGE_COMMAND, ...request });
      if (response === null || typeof response !== 'object') {
        return { ok: false, action: request.action, error: 'no response from the service worker' };
      }
      return response;
    } catch (error) {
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
 * Wrap the testbed's browser effects so that *opening a tab* goes through the
 * service worker rather than `window.open`.
 *
 * `define`, `search this` and `open image in tab` are already native in the
 * testbed, but they get there through `window.open`, which a live page's popup
 * blocker may refuse. `chrome.tabs.create` cannot be popup-blocked and needs no
 * permission, so the demonstrator uses it. Everything else — scroll, history,
 * clipboard, and the one remaining simulation — is the testbed's own effect,
 * untouched.
 *
 * @param {object} options
 * @param {object} options.base the testbed `createDomEffects()` adapter
 * @param {(request: object) => Promise<object>} options.dispatch the dispatcher
 * @param {object} [options.announcer] the status surface
 * @returns {object} an effects object satisfying `EFFECT_METHODS`
 */
export function createExtensionEffects({ base, dispatch, announcer = null } = {}) {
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

  return {
    scrollTo: (payload) => base.scrollTo(payload),
    historyGo: (payload) => base.historyGo(payload),
    copyText: (payload) => base.copyText(payload),
    simulate: (payload) => base.simulate(payload),

    openTab(payload) {
      const url = urlOrNull(payload?.url);
      // No address — an inline SVG figure, say. The testbed adapter knows how
      // to make a blob URL of it; this module does not duplicate that.
      if (url === null) return base.openTab(payload);

      say({ tone: 'pending', title: 'Opening in a new tab', message: url });
      dispatch({ action: ACTION_FOREGROUND_TAB, url }).then((response) => {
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
});

/**
 * The executor the gesture host calls on every matched release.
 *
 * One decision, taken per command: if `planNativeAction` produces a request,
 * the service worker performs it for real (A-3); otherwise the testbed's own
 * runner executes the command exactly as the study instrument does. The match
 * itself is `commandIdFor()` from `commands.js` — the same table, read once.
 *
 * The returned object is shaped like `commands.js`'s own `CommandResult`, so a
 * caller cannot tell the two paths apart except by `effect.native`.
 *
 * @param {object} options
 * @param {{execute: Function}} options.runner the testbed command runner
 * @param {(request: object) => Promise<object>} options.dispatch the dispatcher
 * @param {object} [options.announcer] the status surface
 * @param {() => string} [options.getSelectionText] live selection text, for FR-06's
 *   selection context
 * @returns {{execute: Function}} the bridge
 */
export function createCommandBridge({
  runner,
  dispatch,
  announcer = null,
  getSelectionText,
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
      const info = describeTarget(context, target, describeOptions);
      const plan = planNativeAction(commandId, info);

      if (plan === null) {
        // Not one of A-3's five (or it has no URL to act on): the study
        // instrument's own effect, unchanged.
        return runner.execute(context, sequence, target, describeOptions);
      }

      const command = getCommand(commandId);
      const words = ACTION_WORDS[plan.action];
      say({ tone: 'pending', title: words.pending, message: info.label });

      dispatch(plan).then((response) => {
        say(
          response.ok
            ? { tone: 'success', title: words.done, message: info.label }
            : {
                tone: 'error',
                title: `${command.label} failed`,
                message: response.error ?? 'the service worker did not perform it',
              },
        );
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
          commandId,
          summary: `${words.pending}: ${info.label} (chrome.* via the service worker)`,
        },
        target: info,
        error: null,
      };
    },
  };
}
