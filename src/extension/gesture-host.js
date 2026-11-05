/**
 * PRISM extension demonstrator — the gesture host (SRS FR-21; FR-01, FR-02,
 * FR-06, FR-07, FR-09…FR-12, FR-24; A-7, A-10).
 *
 * WHAT IT IS
 * ----------
 * The wiring that carries the technique onto a live web page. It owns no
 * mechanism of its own: the trigger, the tokenizer, the tries, the context
 * resolver and the feedforward guide are all imported from the study
 * instrument and driven here exactly as `src/testbed/main.js` drives them. If
 * a behaviour differs between the testbed and a live page, that is a bug in
 * this file, not a second implementation.
 *
 *   ../engine/trigger-controller.js  right-drag, 10 px gate, FR-02's menu gate
 *   ../engine/tokenizer.js           34 px direction tokens         (via engine)
 *   ../engine/trie.js                per-context matching           (via engine)
 *   ../engine/context-resolver.js    selection > image > link > page (FR-06, A-7)
 *   ../testbed/commands.js           the 16-cell §3.2 vocabulary    (FR-08)
 *   ../testbed/guide.js              the feedforward bloom          (FR-10, FR-11)
 *   ../testbed/guide-prune.js        the per-token prune            (FR-12, FR-24)
 *   ./extra-commands.js              the plate labels of the extension's three
 *                                    built-in commands (W-T36), via `labelFor`
 *
 * WHAT IS DIFFERENT FROM THE TESTBED, AND WHY
 * -------------------------------------------
 *   - **No conditions.** A-4's page-column rule and FR-13's guide-off
 *     conditions belong to the study; the demonstrator always resolves the real
 *     context and always allows the guide.
 *   - **No trial engine, no logger, no questionnaires.** Nothing here writes a
 *     study record. FR-17's log is the testbed's.
 *   - **Commands go through an injected executor** (`runCommand`), which in the
 *     extension is `commands-bridge.js` and performs A-3's five privileged
 *     cells natively through the service worker.
 *   - **The layer is lifted above the host page.** A live page may stack
 *     content far above the guide's own `z-index: 20`, so the host raises the
 *     bloomed layer's inline `z-index` in `onShow`. That is a property of the
 *     *page*, written on the element after the renderer made it; no testbed
 *     file is touched.
 *   - **Arms and plates are kept inside the viewport** (W-T21, W-T22). After
 *     the bloom and after every prune repaint, an arm that leaves the viewport
 *     is shortened along its own direction(s) and its plate re-attached at the
 *     new tip; only where that cannot fit is a plate nudged on its own. The
 *     layer (the origin) is never moved.
 *   - **A "link" with no usable address is the page** (W-T28). The resolver
 *     counts `role="link"` as a link, which is right for the study's marked-up
 *     page. On a live site it is often a script-driven control (Gmail's inbox
 *     rows, its Unsubscribe) with no href, where none of the four link commands
 *     can run. At press, before the guide can bloom, `refineResolution` checks
 *     the address the link commands would act on (`linkAddressOf`, walking up
 *     to the nearest `href`); if there is none usable, the stroke is latched to
 *     the next context down A-7's precedence, normally `page`. The engine, the
 *     guide, the pruner and the command all see that one context. The resolver
 *     itself is not touched.
 *   - **Listen first** (W-T33). A site that calls `stopPropagation()` on its
 *     pointer events (editors, maps, players) never lets a bubble-phase
 *     listener on `<html>` hear them. `createCaptureTarget` is the `target`
 *     the content script passes: its listeners go on the *window* in the
 *     capture phase, the first place any page event reaches, and only the
 *     pointer capture is delegated to `<html>`. The trigger controller needs
 *     nothing else (`addEventListener`, `removeEventListener`,
 *     `setPointerCapture`, `releasePointerCapture`).
 *   - **An isolated guide** (W-T33). `createGuideMount` builds a host element
 *     on `<html>` (never `<body>`, which sites transform, breaking `position:
 *     fixed`) with a closed shadow root holding the guide's own stylesheet and
 *     a reset, so site CSS and inherited fonts cannot reach the plates. The
 *     shadow root is the renderer's `layerParent`; a host a site removed is
 *     put back at the next press and bloom.
 *   - **What the press really landed on** (W-T33, `site-context.js`): shadow
 *     DOM targets by `composedPath()`, images under transparent overlays, and
 *     selections inside text fields. A password field is always the page.
 *   - **Trackpad mode** (W-T38, off by default). `createCaptureTarget({
 *     trackpadMode: true })` shows the engine and the host an Alt + left-button
 *     press as the secondary button, so it runs exactly as a right-drag does:
 *     same contexts, guide, commands and gate. The engine is not touched; the
 *     adapter only changes what `button` / `buttons` read on that one
 *     pointer's events. See `createCaptureTarget` for the side effects.
 *   - **Sensitivity** (W-T38). `moveThresholdPx` / `tokenThresholdPx` go to
 *     the engine, the FR-24 cancel radius follows the gate, and above 34 px per
 *     token the guide's dead zone, first arm and `release now` offset move out
 *     by the difference (`guideGeometryFor`), with the viewport fit's shortest
 *     leg following the token threshold. Left unset, every value is today's.
 *   - **Frames take no pointer during a stroke** (W-T40, `frame-shield.js`).
 *     The press capture (W-T39) keeps a same-process frame from taking a
 *     stroke, but a cross-site one is another renderer and still does. So the
 *     adapter's gesture-starting press also sets `pointer-events: none
 *     !important` on this document's `iframe` / `frame` / `embed` / `object`
 *     elements, and the stroke's end puts each element's own inline value back
 *     exactly. See `createCaptureTarget`.
 *
 * FR-02 IS NOT TOUCHED HERE, AND THAT MATTERS MORE ON A LIVE PAGE
 * ---------------------------------------------------------------
 * This module installs no `contextmenu` listener and calls `preventDefault()`
 * on no right-button event. The gate is the trigger controller's alone and is
 * decided on distance: a release within 10 px opens the site's own context
 * menu, guide bloomed or not. Breaking right-click on real websites would make
 * the demonstrator unusable, so the rule is "add nothing that could suppress a
 * menu", not "remember to allow it". Trackpad mode's only `preventDefault()`
 * calls are on the Alt stroke's own `selectstart` / `dragstart`, the `click`
 * after an Alt stroke that crossed the gate, and the Alt `keyup` that follows
 * one — and an Alt+click within the gate is left alone, as FR-02 leaves a
 * short right-click alone. An Alt stroke also never leaves the controller's
 * FR-02 latch set behind it (no `contextmenu` follows a left button), so the
 * next menu — a keyboard one included — opens.
 *
 * A-10 / GRACEFUL FAILURE
 * -----------------------
 * `start()` never throws and never half-initialises: any failure rolls the
 * whole host back through `stop()` and reports `false`. A page the extension
 * cannot serve therefore leaves no listener, no layer and no console error.
 *
 * DOM BY INJECTION. The document, the window, the clock and the timers all
 * arrive through options, so the host runs under Node against a shim — which is
 * how its context resolution and its command dispatch are unit-tested (NFR-10).
 */

import {
  CONTEXT_LINK,
  CONTEXT_PAGE,
  CONTEXT_PRECEDENCE,
  SOURCE_DEFAULT,
  createContextResolver,
} from '../engine/context-resolver.js';
import { STATE_IDLE, createEngine } from '../engine/engine.js';
import { DEFAULT_TOKEN_THRESHOLD_PX } from '../engine/tokenizer.js';
import {
  DEFAULT_MOVE_THRESHOLD_PX,
  SECONDARY_BUTTON,
  SECONDARY_BUTTONS_BIT,
  defaultNow,
} from '../engine/trigger-controller.js';
import { createVocabularyTrie } from '../testbed/commands.js';
import {
  PRUNE_CANCELLED,
  PRUNE_EXHAUSTED,
  PRUNE_UPDATED,
  createGuidePruner,
} from '../testbed/guide-prune.js';
import {
  CLASS_ENTRY,
  CLASS_PLATE,
  CLASS_STEM,
  DIRECTION_VECTORS,
  GUIDE_GEOMETRY,
  GUIDE_IDLE,
  HIDE_ABANDONED,
  HIDE_RELEASE,
  PLATE_BEYOND,
  PLATE_CCW,
  PLATE_CW,
  createGuideRenderer,
  plateAttachment,
  plateSideFor,
} from '../testbed/guide.js';
import { isUsableAddress, linkAddressOf } from './commands-bridge.js';
import { labelForCommand } from './extra-commands.js';
import { createFrameShield } from './frame-shield.js';
import { resolveSitePress } from './site-context.js';

/**
 * Inline `z-index` written on the bloomed guide layer so a live page's own
 * stacking cannot bury it. One below the status banner, which must stay
 * readable over everything including the guide.
 */
export const GUIDE_LAYER_Z_INDEX = '2147482999';

/** W-T33: the attribute that marks the guide's host element on `<html>`. */
export const ATTR_GUIDE_HOST = 'data-prism-guide-host';

/**
 * W-T33: the guide host's inline style. `all: initial` first, so nothing the
 * site cascades onto a `div` survives; then a zero-sized fixed box at the
 * viewport origin that never takes the pointer, one below the status banner.
 */
export const GUIDE_HOST_STYLE =
  `all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: ${GUIDE_LAYER_Z_INDEX}; pointer-events: none`;

/**
 * W-T33: the reset inside the shadow root. `!important` inside a shadow tree
 * outranks a site's own `!important` on the host, so a rule like
 * `div { display: none !important }` cannot hide or move the guide.
 */
export const GUIDE_RESET_CSS =
  `:host { all: initial !important; position: fixed !important; top: 0 !important; ` +
  `left: 0 !important; width: 0 !important; height: 0 !important; ` +
  `z-index: ${GUIDE_LAYER_Z_INDEX} !important; pointer-events: none !important; ` +
  `display: block !important; contain: none !important; transform: none !important; }`;

/**
 * W-T33: the pointer `target` the content script gives the host and, through
 * it, the engine. Listeners are registered on the window in the capture
 * phase, so a page that stops propagation anywhere below cannot hide a press
 * from PRISM; pointer capture is still taken on `<html>`, read when it is
 * needed (at `document_start` it may not be parsed yet).
 *
 * Ordering is registration order on one target and one phase, so whatever
 * the caller installs on the window's capture phase *before* `host.start()`
 * (the context guard) still runs before the host's press handler, and the
 * host's press handler still runs before the controller's.
 *
 * TRACKPAD MODE (W-T38). With `trackpadMode: true`, a pointer whose
 * `pointerdown` had `button === 0 && altKey` is an *Alt stroke*: until its
 * `pointerup` or `pointercancel`, every listener registered here receives a
 * stand-in for that pointer's events that reports the secondary button —
 * `button: 2` on down and up, and `buttons` with bit 2 set while the primary
 * is held — and forwards everything else from the real event (target,
 * coordinates, `composedPath`, `getCoalescedEvents`, `pointerId`,
 * `pointerType`, `timeStamp`, `preventDefault`…), methods bound to it. Those
 * are all the fields the trigger controller, the host and `site-context.js`
 * read. One stand-in is made per real event, so every listener sees the same
 * object. While the adapter has listeners it also, on the window's capture
 * phase:
 *
 *   - `preventDefault()`s `selectstart` and `dragstart` during an Alt stroke,
 *     so the drag selects no text and drags no link or image;
 *   - after an Alt stroke that travelled more than `moveThresholdPx` (the
 *     same gate, measured the same way as the controller does), cancels the
 *     next primary `click` (`preventDefault()` + `stopPropagation()`), so the
 *     link is not followed and Chrome's Alt+click download does not fire. An
 *     Alt+click within the gate is passed through untouched, mirroring FR-02.
 *     The pending cancel is dropped at the next press or non-Alt key, so it
 *     can never eat an unrelated click;
 *   - `preventDefault()`s the Alt `keyup` that ends such a stroke. On Windows
 *     Chrome hands a key event the page did not consume back to the window
 *     (`DefWindowProc`), and a lone Alt release there moves focus to Chrome's
 *     menu; a consumed one is not handed back. Not verified with real OS
 *     input: synthetic (DevTools-protocol) key events never reach that path.
 *
 * Off (the default), the adapter is exactly the W-T33 one: listeners are
 * registered as given and nothing else is installed on the window.
 *
 * CAPTURE AT THE PRESS (W-T39). The engine captures the pointer only once it
 * arms, after the 10 px gate. On a live page a stroke can leave the frame
 * before then: the press lands in this document, then the moves and the
 * release go into the ad iframe beside it, so the engine never arms or never
 * hears the release. So while the adapter has any pointer listener, it also
 * listens on the *document* in the capture phase (`createPressCapture`): a
 * gesture-starting press — the secondary button, or an Alt + left press in
 * trackpad mode, read through the same stand-in the engine sees — takes
 * pointer capture on `<html>` at once, and its `pointerup` or `pointercancel`
 * gives it back. Any other press is left alone. A capture the browser refuses
 * (an inactive pointer, a detached `<html>`) is caught and changes nothing:
 * the stroke runs as before, captured at the gate. It is the document, not the
 * window, so the window keeps exactly the listeners listed above. FR-02 is
 * untouched: no `contextmenu` listener and no `preventDefault()` are added;
 * the controller's gate still decides on distance alone.
 *
 * FRAMES TAKE NO POINTER DURING A STROKE (W-T40). A cross-site frame is
 * another renderer, and the browser routes the pointer over it to that frame
 * even while `<html>` holds the capture. So the same gesture-starting press,
 * before any move, also raises the frame shield (`frame-shield.js`): every
 * `iframe`, `frame`, `embed` and `object` in this document (and in its open
 * shadow roots, within a bounded walk) gets `pointer-events: none !important`
 * inline. It is lowered — each element's previous inline value and priority
 * put back exactly — at that pointer's `pointerup` or `pointercancel`, at the
 * next press of that pointer, when the adapter loses its last pointer listener
 * (the host stopping, the context guard tearing it down), and by
 * `restoreFrames()`; while up, the shield also lowers itself at a lost capture
 * on `<html>`, the window's `blur`, `visibilitychange`, and after
 * `FRAME_SHIELD_TIMEOUT_MS`. It is raised whether or not the capture was
 * granted, and a page with no frame gets nothing. A <= 10 px right-click is
 * shielded only from its press to its release.
 *
 * @param {object} options
 * @param {object} options.win the window
 * @param {object} [options.doc] the document (default `win.document`)
 * @param {boolean} [options.trackpadMode=false] W-T38: Alt + left-drag is a gesture
 * @param {number} [options.moveThresholdPx] the gate the click cancel follows
 *   (default the engine's 10 px); pass the host's own
 * @param {(fn: Function, ms: number) => unknown} [options.setTimer] W-T40: the
 *   frame shield's safety timer (default the window's `setTimeout`)
 * @param {(handle: unknown) => void} [options.clearTimer] its cancel
 * @returns {object} the frozen adapter
 */
export function createCaptureTarget({
  win,
  doc,
  trackpadMode = false,
  moveThresholdPx = DEFAULT_MOVE_THRESHOLD_PX,
  setTimer,
  clearTimer,
} = {}) {
  if (
    win === null ||
    typeof win !== 'object' ||
    typeof win.addEventListener !== 'function' ||
    typeof win.removeEventListener !== 'function'
  ) {
    throw new TypeError('createCaptureTarget: a window with add/removeEventListener is required');
  }
  if (!Number.isFinite(moveThresholdPx) || moveThresholdPx <= 0) {
    throw new TypeError('createCaptureTarget: moveThresholdPx must be a positive finite number');
  }
  const owner = doc ?? win.document ?? null;
  const root = () => owner?.documentElement ?? null;
  const alt = trackpadMode === true ? createAltTranslator(win, moveThresholdPx) : null;
  // W-T39: on while any pointer listener is, so it goes with the host. W-T40:
  // the frame shield rides on it.
  const press = createPressCapture(owner, root, alt === null ? (event) => event : alt.view, {
    win,
    setTimer,
    clearTimer,
  });
  /** @type {Map<string, Set<Function>>} the pointer listeners given, by type */
  const given = new Map();
  const givenCount = () => [...given.values()].reduce((sum, set) => sum + set.size, 0);

  /**
   * @param {string} type an event type
   * @param {Function} listener a listener
   * @param {boolean} adding whether it is being added or removed
   * @returns {void} the press capture follows the pointer listeners
   */
  function track(type, listener, adding) {
    if (!TRANSLATED_TYPES.includes(type) || typeof listener !== 'function') return;
    if (!given.has(type)) given.set(type, new Set());
    if (adding) given.get(type).add(listener);
    else given.get(type).delete(listener);
    press.set(givenCount() > 0);
  }

  return Object.freeze({
    trackpadMode: alt !== null,
    addEventListener(type, listener) {
      track(type, listener, true);
      if (alt !== null && alt.translates(type)) {
        alt.add(type, listener);
        return;
      }
      win.addEventListener(type, listener, { capture: true });
    },
    removeEventListener(type, listener) {
      track(type, listener, false);
      if (alt !== null && alt.translates(type)) {
        alt.remove(type, listener);
        return;
      }
      win.removeEventListener(type, listener, { capture: true });
    },
    /** @returns {boolean} W-T38: whether an Alt stroke is in progress */
    isAltStrokeActive: () => alt !== null && alt.isActive(),
    /** @returns {void} W-T40: lower the frame shield now, if it is up */
    restoreFrames: () => press.restore(),
    setPointerCapture(pointerId) {
      const element = root();
      if (element !== null && typeof element.setPointerCapture === 'function') {
        element.setPointerCapture(pointerId);
      }
    },
    releasePointerCapture(pointerId) {
      const element = root();
      if (element !== null && typeof element.releasePointerCapture === 'function') {
        element.releasePointerCapture(pointerId);
      }
    },
    hasPointerCapture(pointerId) {
      const element = root();
      return element !== null && typeof element.hasPointerCapture === 'function'
        ? element.hasPointerCapture(pointerId) === true
        : false;
    },
  });
}

// --- W-T39: pointer capture at the press -------------------------------------

/**
 * The press-capture half of `createCaptureTarget`: three listeners on the
 * document's capture phase, installed by `set(true)` and removed by
 * `set(false)`. A document that cannot take listeners (a test's bare object)
 * gets none, and the adapter is then exactly the W-T38 one. W-T40: the frame
 * shield is raised at the same press and lowered at the same ends, and by
 * `set(false)` and `restore()`.
 *
 * @param {object | null} owner the document
 * @param {() => object | null} root reads `<html>` when it is needed
 * @param {(event: object) => object} viewOf what the engine sees for an event
 *   (trackpad mode's stand-in, or the event itself)
 * @param {object} [shieldOptions] W-T40: `{ win, setTimer, clearTimer }` for the frame shield
 * @returns {{set: (wanted: boolean) => void, restore: () => void}} the switch
 */
function createPressCapture(owner, root, viewOf, shieldOptions = {}) {
  const canListen =
    owner !== null &&
    typeof owner === 'object' &&
    typeof owner.addEventListener === 'function' &&
    typeof owner.removeEventListener === 'function';
  /** @type {number | null} the pointer this adapter captured at its press */
  let captured = null;
  let installed = false;
  /** W-T40: only a document the press capture can listen on is ever shielded. */
  const shield = canListen
    ? createFrameShield({
        doc: owner,
        win: shieldOptions.win ?? null,
        getRoot: root,
        ...(typeof shieldOptions.setTimer === 'function' ? { setTimer: shieldOptions.setTimer } : {}),
        ...(typeof shieldOptions.clearTimer === 'function' ? { clearTimer: shieldOptions.clearTimer } : {}),
      })
    : null;

  /** @returns {void} W-T40: put the frames back, never throwing into a dispatch */
  function lowerShield() {
    if (shield === null || !shield.isRaised()) return;
    try {
      shield.lower();
    } catch {
      // The shield guards every DOM call itself; nothing more to do.
    }
  }

  /** @param {object} event a pointerdown @returns {void} */
  function onPress(event) {
    let view = event;
    try {
      view = viewOf(event);
    } catch {
      // The real event, then.
    }
    if (view === null || typeof view !== 'object') return;
    const pointerId = view.pointerId;
    // W-T40: a new press of the shielded pointer means its stroke is over.
    if (shield !== null && shield.isRaised() && pointerId === shield.getPointerId()) lowerShield();
    // Only a press that starts a gesture, and never one a page script made.
    if (view.button !== SECONDARY_BUTTON || view.isTrusted === false) return;
    if (pointerId === undefined) return;
    // W-T40: before the pointer can reach a frame, captured or not.
    if (shield !== null) {
      try {
        shield.raise(pointerId);
      } catch {
        // The stroke runs as W-T39 left it.
      }
    }
    const element = root();
    if (element === null || typeof element.setPointerCapture !== 'function') return;
    try {
      element.setPointerCapture(pointerId);
      captured = pointerId;
    } catch {
      // Refused (an inactive pointer, a detached <html>): nothing changes,
      // and the engine still captures at the gate as before.
      captured = null;
    }
  }

  /** @param {object} event a pointerup or pointercancel @returns {void} */
  function onEnd(event) {
    // W-T40: the stroke is over; its frames take the pointer again.
    if (shield !== null && shield.isRaised() && event?.pointerId === shield.getPointerId()) lowerShield();
    if (captured === null || event?.pointerId !== captured) return;
    const pointerId = captured;
    captured = null;
    const element = root();
    if (element === null || typeof element.releasePointerCapture !== 'function') return;
    try {
      element.releasePointerCapture(pointerId);
    } catch {
      // The browser releases on pointerup by itself; a throw means it already did.
    }
  }

  const LISTENERS = Object.freeze([
    ['pointerdown', onPress],
    ['pointerup', onEnd],
    ['pointercancel', onEnd],
  ]);

  return Object.freeze({
    set(wanted) {
      if (!canListen || wanted === installed) return;
      for (const [type, fn] of LISTENERS) {
        if (wanted) owner.addEventListener(type, fn, { capture: true });
        else owner.removeEventListener(type, fn, { capture: true });
      }
      installed = wanted;
      if (!wanted) {
        captured = null;
        // W-T40: the host stopped (or the guard tore it down) mid-stroke.
        lowerShield();
      }
    },
    restore: lowerShield,
  });
}

// --- W-T38: trackpad mode, Alt + left-drag as the secondary button ---------

/**
 * Marks a stand-in event, so the host can tell an Alt stroke from a right-drag
 * (`isAltStroke`). Read only through the stand-in; never set on a page event.
 */
export const ALT_STROKE = Symbol('prism.alt-stroke');

/** `PointerEvent.button` / `buttons` bit of the primary (left) button. */
const PRIMARY_BUTTON = 0;
const PRIMARY_BUTTONS_BIT = 1;

/** The pointer events an Alt stroke is translated on. */
const TRANSLATED_TYPES = Object.freeze(['pointerdown', 'pointermove', 'pointerup', 'pointercancel']);

/**
 * @param {unknown} event a pointer event a listener received
 * @returns {boolean} whether it is the stand-in of an Alt stroke
 */
export function isAltStroke(event) {
  try {
    return event !== null && typeof event === 'object' && event[ALT_STROKE] === true;
  } catch {
    return false;
  }
}

/**
 * A stand-in for `real` that reads `button` / `buttons` from `overrides` and
 * everything else from `real`, with methods bound to `real` (DOM accessors and
 * methods throw when called on anything but the real event).
 *
 * @param {object} real the page's event
 * @param {{button?: number, buttons?: number}} overrides what reads differently
 * @returns {object} the stand-in
 */
function standInFor(real, overrides) {
  const bound = new Map();
  return new Proxy(real, {
    get(target, property) {
      if (property === ALT_STROKE) return true;
      if (Object.prototype.hasOwnProperty.call(overrides, property)) return overrides[property];
      const value = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;
      if (!bound.has(property)) bound.set(property, value.bind(target));
      return bound.get(property);
    },
  });
}

/**
 * Every point one pointer event carries, as the controller harvests them
 * (FR-03): its coalesced samples where there are any, else the event itself.
 *
 * @param {object} event a pointer event
 * @returns {{x: number, y: number}[]} the points
 */
function pointsOf(event) {
  const points = [];
  try {
    const list = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : null;
    for (const sample of list && typeof list.length === 'number' ? Array.from(list) : []) {
      if (Number.isFinite(sample?.clientX) && Number.isFinite(sample?.clientY)) {
        points.push({ x: sample.clientX, y: sample.clientY });
      }
    }
  } catch {
    // The raw event below.
  }
  if (points.length === 0 && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
    points.push({ x: event.clientX, y: event.clientY });
  }
  return points;
}

/**
 * The trackpad-mode half of `createCaptureTarget`: the translated listeners,
 * the Alt stroke's state, and the four side-effect listeners, installed while
 * at least one translated listener is.
 *
 * @param {object} win the window
 * @param {number} moveThresholdPx the gate
 * @returns {object} the translator
 */
function createAltTranslator(win, moveThresholdPx) {
  const thresholdSquared = moveThresholdPx * moveThresholdPx;
  /** @type {Map<string, Map<Function, Function>>} type -> listener -> wrapper */
  const wrappers = new Map();
  /** One view per real event, so every listener sees the same object. */
  let views = new WeakMap();

  /** @type {number | null} the Alt stroke's pointer, while one is in progress */
  let altPointer = null;
  /** @type {{x: number, y: number} | null} its press point */
  let origin = null;
  let maxDistanceSquared = 0;
  /** the next primary click is cancelled (an Alt stroke crossed the gate) */
  let cancelClick = false;
  /** the next Alt keyup is cancelled (same condition) */
  let cancelAltKeyup = false;
  let sideEffects = false;

  /** @returns {boolean} whether this Alt stroke has crossed the gate */
  const crossed = () => maxDistanceSquared > thresholdSquared;

  /** @param {object} event a pointer event of the Alt stroke @returns {void} */
  function measure(event) {
    if (origin === null) return;
    for (const point of pointsOf(event)) {
      const dx = point.x - origin.x;
      const dy = point.y - origin.y;
      maxDistanceSquared = Math.max(maxDistanceSquared, dx * dx + dy * dy);
    }
    if (crossed()) cancelAltKeyup = true;
  }

  /** @param {number} buttons a real `buttons` @returns {number} the secondary bit set while the primary is held */
  const mapButtons = (buttons) =>
    Number.isFinite(buttons) && (buttons & PRIMARY_BUTTONS_BIT) !== 0 ? buttons | SECONDARY_BUTTONS_BIT : buttons;

  /** @returns {void} the Alt stroke is over */
  function endStroke() {
    altPointer = null;
    origin = null;
  }

  /**
   * What listeners see for one real event: the stand-in while it belongs to
   * an Alt stroke, otherwise the event itself. Stroke state moves here, once
   * per event, at the first listener that sees it.
   *
   * @param {object} event the real event
   * @returns {object} what the listeners receive
   */
  function viewOf(event) {
    if (event === null || typeof event !== 'object') return event;
    if (views.has(event)) return views.get(event);
    let view = event;
    const type = event.type;
    if (type === 'pointerdown') {
      // A new press ends whatever an earlier one left pending.
      cancelClick = false;
      if (event.pointerId === altPointer) endStroke();
      if (altPointer === null && event.button === PRIMARY_BUTTON && event.altKey === true) {
        altPointer = event.pointerId;
        origin = Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
          ? { x: event.clientX, y: event.clientY }
          : null;
        maxDistanceSquared = 0;
        if (origin === null) endStroke();
        else view = standInFor(event, { button: SECONDARY_BUTTON, buttons: mapButtons(event.buttons) });
      }
    } else if (altPointer !== null && event.pointerId === altPointer) {
      if (type === 'pointermove') {
        measure(event);
        view = standInFor(event, { buttons: mapButtons(event.buttons) });
      } else if (type === 'pointerup') {
        measure(event);
        cancelClick = crossed();
        view = standInFor(event, {
          button: event.button === PRIMARY_BUTTON ? SECONDARY_BUTTON : event.button,
          buttons: mapButtons(event.buttons),
        });
        endStroke();
      } else if (type === 'pointercancel') {
        view = standInFor(event, {});
        endStroke();
      }
    }
    views.set(event, view);
    return view;
  }

  /** @param {object} event selectstart / dragstart @returns {void} */
  function onStart(event) {
    if (altPointer !== null && typeof event?.preventDefault === 'function') event.preventDefault();
  }

  /** @param {object} event a click @returns {void} */
  function onClick(event) {
    if (!cancelClick) return;
    if (event?.isTrusted === false) return;
    if (Number.isFinite(event?.button) && event.button !== PRIMARY_BUTTON) return;
    cancelClick = false;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    if (typeof event.stopPropagation === 'function') event.stopPropagation();
  }

  /** @param {object} event a key event @returns {boolean} whether it is the Alt key */
  const isAltKey = (event) => event?.key === 'Alt' || event?.keyCode === 18;

  /** @param {object} event a keydown @returns {void} */
  function onKeyDown(event) {
    if (isAltKey(event)) {
      // A fresh Alt press (not auto-repeat) starts a new Alt sequence.
      if (event.repeat !== true && altPointer === null) cancelAltKeyup = false;
      return;
    }
    // A keyboard-made click (Enter, Space) must never be the one cancelled.
    cancelClick = false;
  }

  /** @param {object} event a keyup @returns {void} */
  function onKeyUp(event) {
    if (!isAltKey(event) || !cancelAltKeyup) return;
    cancelAltKeyup = false;
    if (typeof event.preventDefault === 'function') event.preventDefault();
  }

  const SIDE_EFFECTS = Object.freeze([
    ['selectstart', onStart],
    ['dragstart', onStart],
    ['click', onClick],
    ['keydown', onKeyDown],
    ['keyup', onKeyUp],
  ]);

  /** @param {boolean} wanted whether the side-effect listeners should be on @returns {void} */
  function setSideEffects(wanted) {
    if (wanted === sideEffects) return;
    for (const [type, fn] of SIDE_EFFECTS) {
      if (wanted) win.addEventListener(type, fn, { capture: true });
      else win.removeEventListener(type, fn, { capture: true });
    }
    sideEffects = wanted;
    if (!wanted) {
      endStroke();
      cancelClick = false;
      cancelAltKeyup = false;
      views = new WeakMap();
    }
  }

  /** @returns {number} translated listeners installed */
  const count = () => [...wrappers.values()].reduce((sum, byListener) => sum + byListener.size, 0);

  return Object.freeze({
    translates: (type) => TRANSLATED_TYPES.includes(type),
    isActive: () => altPointer !== null,
    /** W-T39: what the listeners see for one real event (the press capture reads it) */
    view: viewOf,
    add(type, listener) {
      if (typeof listener !== 'function') return;
      if (!wrappers.has(type)) wrappers.set(type, new Map());
      const byListener = wrappers.get(type);
      if (byListener.has(listener)) return;
      const wrapper = (event) => listener(viewOf(event));
      byListener.set(listener, wrapper);
      win.addEventListener(type, wrapper, { capture: true });
      setSideEffects(true);
    },
    remove(type, listener) {
      const byListener = wrappers.get(type);
      const wrapper = byListener?.get(listener);
      if (wrapper === undefined) return;
      byListener.delete(listener);
      win.removeEventListener(type, wrapper, { capture: true });
      if (count() === 0) setSideEffects(false);
    },
  });
}

// --- W-T38: sensitivity ------------------------------------------------------

/**
 * The guide geometry for a token threshold. At the study's 34 px (or less)
 * there is no override at all: the renderer's own `GUIDE_GEOMETRY` stands.
 * Above it, the three values LOFI §2.2 derives from "the first token fires
 * before the cursor reaches any ink" — the `R0` dead zone, the first arm's end
 * `R1` (so the first arm keeps its drawn length) and the `release now` plate's
 * diagonal offset (which clears `R0`), with `minArmPx` (`R0` + 8 px of stem)
 * — move out by the difference. Every other value is untouched.
 *
 * @param {number} tokenThresholdPx the token threshold in force
 * @returns {Readonly<Record<string, number>> | null} the override, or null for none
 */
export function guideGeometryFor(tokenThresholdPx) {
  if (!Number.isFinite(tokenThresholdPx) || tokenThresholdPx <= DEFAULT_TOKEN_THRESHOLD_PX) return null;
  const extra = tokenThresholdPx - DEFAULT_TOKEN_THRESHOLD_PX;
  return Object.freeze({
    deadZonePx: GUIDE_GEOMETRY.deadZonePx + extra,
    armPx: GUIDE_GEOMETRY.armPx + extra,
    releaseOffsetPx: GUIDE_GEOMETRY.releaseOffsetPx + extra,
    minArmPx: GUIDE_GEOMETRY.minArmPx + extra,
  });
}

/**
 * Add the reset rule to the shadow root: a constructed sheet where the
 * browser has one (CSSOM, so a page's style policy does not apply), else a
 * `<style>` element.
 *
 * @param {object} doc the document
 * @param {object} root the shadow root
 * @returns {void}
 */
function addResetRule(doc, root) {
  const Sheet = doc.defaultView?.CSSStyleSheet;
  if (typeof Sheet === 'function' && Array.isArray(root.adoptedStyleSheets)) {
    try {
      const sheet = new Sheet();
      sheet.replaceSync(GUIDE_RESET_CSS);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      return;
    } catch {
      // Fall through to an element.
    }
  }
  const style = doc.createElement('style');
  style.textContent = GUIDE_RESET_CSS;
  root.appendChild(style);
}

/**
 * W-T33: the guide's isolated mount — a host element for `<html>` with a
 * closed shadow root. The shadow root is the renderer's `layerParent`
 * (guide.js only ever `appendChild`s the layer to it and removes it through
 * `layer.parentNode`). Nothing is appended to `<head>` or `<body>`.
 *
 * The host is attached by `ensure()`, which the host calls at every press and
 * every bloom, so a site that removed it (or rewrote `<html>`) gets it back.
 *
 * W-T39: the guide's stylesheet arrives as text (`styleText`, which
 * content.js reads once from the extension's own `testbed/guide.css`) and goes
 * in a `<style>` inside the shadow root. It used to be a `<link>` to the
 * extension URL, which some frames refused ("Unsafe attempt to load URL").
 * With no text the guide mounts unstyled, exactly as when that link failed.
 *
 * @param {object} options
 * @param {object} options.doc the document
 * @param {string | null} [options.styleText] the text of `testbed/guide.css`
 * @returns {{root: object, host: object, ensure: () => boolean, isAttached: () => boolean, destroy: () => void}}
 *   the mount
 */
export function createGuideMount({ doc, styleText = null } = {}) {
  if (doc === null || typeof doc !== 'object' || typeof doc.createElement !== 'function') {
    throw new TypeError('createGuideMount: a document with createElement is required');
  }
  const host = doc.createElement('div');
  host.setAttribute(ATTR_GUIDE_HOST, '');
  // CSSOM, not the attribute, so a page's style policy cannot refuse it.
  host.style.cssText = GUIDE_HOST_STYLE;
  const root = typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'closed' }) : host;

  addResetRule(doc, root);
  if (typeof styleText === 'string' && styleText.length > 0) {
    const style = doc.createElement('style');
    style.setAttribute('data-prism-guide-styles', '');
    style.textContent = styleText;
    root.appendChild(style);
  }

  let destroyed = false;

  /** @returns {boolean} whether the host is a child of the current `<html>` */
  function isAttached() {
    const parent = doc.documentElement ?? null;
    return parent !== null && host.parentNode === parent && host.isConnected !== false;
  }

  return Object.freeze({
    root,
    host,
    isAttached,
    /** @returns {boolean} whether the host is on the page after the call */
    ensure() {
      if (destroyed) return false;
      if (isAttached()) return true;
      const parent = doc.documentElement ?? null;
      if (parent === null || typeof parent.appendChild !== 'function') return false;
      try {
        parent.appendChild(host);
      } catch {
        return false;
      }
      return isAttached();
    },
    /** @returns {void} take the host off the page for good */
    destroy() {
      destroyed = true;
      const parent = host.parentNode ?? null;
      if (parent !== null && typeof parent.removeChild === 'function') {
        try {
          parent.removeChild(host);
        } catch {
          // Already gone.
        }
      }
    },
  });
}

/** W-T21: how far inside the viewport edge every plate's rect must sit. */
export const PLATE_EDGE_MARGIN_PX = 8;

/** W-T21: the clearance kept between a nudged plate and anything it avoids. */
export const PLATE_GAP_PX = 4;

/** W-T21: written on a nudged plate only — `"dx,dy"` in px, for inspection. */
export const ATTR_PLATE_NUDGE = 'data-prism-nudge';

/**
 * W-T22: written on an entry whose arm was shortened — its legs' drawn lengths
 * in px, `"34,72"`, for inspection. Never written on an arm left as drawn.
 */
export const ATTR_ARM_FIT = 'data-prism-fit';

/**
 * W-T22: the shortest a leg is ever drawn. One token's worth of travel (the
 * tokenizer's own 34 px, imported, not restated): a leg shorter than the move
 * that emits its token would understate the gesture, and at 34 px its direction
 * is still unmistakable. A leg the renderer drew shorter than this is never
 * shortened at all. W-T38: the host passes its own token threshold instead
 * (`fitGuideToViewport`'s `minLegPx`), so at 60 px per token no leg is drawn
 * under 60 px.
 */
export const ARM_MIN_LEG_PX = DEFAULT_TOKEN_THRESHOLD_PX;

/** W-T22: the step of the extra shortening tried to clear another plate. */
const ARM_SHORTEN_STEP_PX = 4;

/** Float tolerance for "already attached" and "already inside". */
const EPSILON = 1e-6;

// --- W-T21 / W-T22: keep every arm and plate inside the viewport -------------
//
// The testbed's layout clamps plates against the drawable bounds with its
// nominal 200x52 box and only four candidate spots per arm (LOFI §2.5), which
// is enough on the study's desktop surface but not on a live page where the
// press can land 90 px under the top edge. The study's geometry is not ours to
// change, so the correction is applied here, on the painted layer, after the
// renderer draws it and after every prune repaint:
//
//   - the layer (the origin) is never touched — OQ-1's anchor stands;
//   - an entry whose arm ends inside the viewport and whose plate sits, inside,
//     at that tip exactly as the renderer attaches it is never touched, so a
//     mid-screen guide is byte-identical to what the renderer painted;
//   - any other entry has its arm **shortened along its own direction(s)**:
//     every leg keeps its direction, the first keeps its start, later legs are
//     translated with the corner they hang from, and the plate is re-attached
//     at the new tip by the renderer's own rule — guide.js `plateSideFor` says
//     which (W-T41: A, an elbow, and B, a stem with elbows, sit beyond the tip
//     centred on the line; C, a stem without, pinwheels clockwise) and
//     `plateAttachment` places it. Shortening is A/B's "pulled inward along
//     its own line"; only if no shortening fits is an A/B plate mirrored to
//     the pinwheel sides, clockwise first. No leg goes below `ARM_MIN_LEG_PX`;
//   - an arm fit that would land its plate on another plate or the origin's
//     dead zone — or a rule B plate on the elbows leaving its own stem — is
//     shortened further, in `ARM_SHORTEN_STEP_PX` steps, before anything is
//     allowed to overlap. Rule B plates are fitted after every other plate,
//     so the elbows they keep clear of are already where they will stay;
//   - only where no such fit exists (the arm's own start is off-screen, or the
//     plate cannot fit even at the minimum) does W-T21's plate clamp apply —
//     with the arm shortened as far as its endpoints need, if they can fit.
//   - a plate with no arm (`release now`, or a bare plate) keeps W-T21's clamp.

/**
 * @param {unknown} value an inline `px` style value
 * @returns {number} its number, or 0
 */
function pxOf(value) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * @param {unknown} transform an inline `translate(a%, b%)`
 * @returns {{x: number, y: number}} the two fractions
 */
function translateOf(transform) {
  const match = /translate\(\s*(-?[\d.]+)%\s*,\s*(-?[\d.]+)%\s*\)/.exec(String(transform ?? ''));
  return match === null ? { x: 0, y: 0 } : { x: Number(match[1]) / 100, y: Number(match[2]) / 100 };
}

/**
 * @param {object} element a DOM node
 * @param {string} name a class name
 * @returns {boolean} whether it carries that class
 */
function hasClass(element, name) {
  return typeof element?.className === 'string' && element.className.split(/\s+/).includes(name);
}

/**
 * @param {object} layer the guide layer
 * @returns {object[]} every plate in it, in paint order
 */
function platesOf(layer) {
  const found = [];
  const walk = (node) => {
    for (const child of Array.from(node?.children ?? [])) {
      if (hasClass(child, CLASS_PLATE)) found.push(child);
      else walk(child);
    }
  };
  walk(layer);
  return found;
}

/**
 * A plate's client rect. The browser's own measurement wins; where there is
 * none (no layout yet, or a DOM shim) the renderer's nominal box is placed from
 * the inline styles it wrote, which is the box its own clamping assumes.
 *
 * @param {object} plate the plate
 * @param {object} layer its layer
 * @returns {{left: number, top: number, width: number, height: number}} the rect
 */
function measurePlate(plate, layer, geom = GUIDE_GEOMETRY) {
  if (typeof plate.getBoundingClientRect === 'function') {
    const rect = plate.getBoundingClientRect();
    if (
      rect !== null &&
      typeof rect === 'object' &&
      [rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) &&
      rect.width > 0 &&
      rect.height > 0
    ) {
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    }
  }
  const shift = translateOf(plate.style?.transform);
  const width = geom.plateWidthPx;
  const height = geom.plateHeightPx;
  return {
    left: pxOf(layer.style?.left) + pxOf(plate.style?.left) + shift.x * width,
    top: pxOf(layer.style?.top) + pxOf(plate.style?.top) + shift.y * height,
    width,
    height,
  };
}

/**
 * @param {object} a a rect
 * @param {object} b a rect
 * @returns {boolean} whether they overlap, gap included
 */
function overlaps(a, b) {
  return (
    a.left < b.left + b.width + PLATE_GAP_PX &&
    b.left < a.left + a.width + PLATE_GAP_PX &&
    a.top < b.top + b.height + PLATE_GAP_PX &&
    b.top < a.top + a.height + PLATE_GAP_PX
  );
}

/**
 * @param {number} value a coordinate
 * @param {number} low the lowest allowed
 * @param {number} high the highest allowed
 * @returns {number} it, clamped
 */
function clamp(value, low, high) {
  return Math.min(Math.max(value, low), high);
}

/**
 * Read an entry's arm back off the painted DOM. The renderer paints one
 * `CLASS_STEM` per remaining token, in path order, then the plate, all inside
 * one `CLASS_ENTRY` whose `data-prism-path` lists those tokens (guide.js
 * `paint`). Each stem is an axis-aligned `div` positioned by `rectOf`, so the
 * leg's start, direction and length are recovered exactly from its inline
 * `left/top/width/height` and its token.
 *
 * @param {object} plate a plate
 * @returns {{entry: object, stems: object[], legs: object[], tokens: string[]} | null}
 *   the arm, or null when the plate has none (a `release now` plate, or a bare
 *   plate). `tokens` is the entry's whole sequence (`data-prism-tokens`), which
 *   decides its plate rule (W-T41)
 */
function armOf(plate) {
  const entry = plate.parentNode ?? null;
  if (entry === null || !hasClass(entry, CLASS_ENTRY) || typeof entry.getAttribute !== 'function') {
    return null;
  }
  const path = tokensOfAttribute(entry, 'data-prism-path');
  const stems = Array.from(entry.children ?? []).filter((child) => hasClass(child, CLASS_STEM));
  if (path.length === 0 || stems.length !== path.length) return null;
  const legs = [];
  for (const [index, stem] of stems.entries()) {
    const direction = DIRECTION_VECTORS[path[index]];
    if (direction === undefined) return null;
    const left = pxOf(stem.style?.left);
    const top = pxOf(stem.style?.top);
    const width = pxOf(stem.style?.width);
    const height = pxOf(stem.style?.height);
    if (direction.y === 0) {
      legs.push({
        direction,
        start: { x: direction.x > 0 ? left : left + width, y: top + height / 2 },
        length: width,
        thickness: height,
      });
    } else {
      legs.push({
        direction,
        start: { x: left + width / 2, y: direction.y > 0 ? top : top + height },
        length: height,
        thickness: width,
      });
    }
  }
  const tokens = tokensOfAttribute(entry, 'data-prism-tokens');
  return { entry, stems, legs, tokens: tokens.length === 0 ? path : tokens };
}

/**
 * @param {object} entry a painted entry
 * @param {string} name `data-prism-path` or `data-prism-tokens`
 * @returns {string[]} the comma-separated tokens it carries
 */
function tokensOfAttribute(entry, name) {
  if (typeof entry?.getAttribute !== 'function') return [];
  return String(entry.getAttribute(name) ?? '')
    .split(',')
    .filter((token) => token !== '');
}

/**
 * W-T41: which sides a fitted plate may take, in preference order, one group
 * per fallback. Rule C pinwheels (clockwise, then the mirror); rules A and B
 * stay beyond the tip, and only if no shortening fits there are they mirrored.
 *
 * @param {string} rule `plateSideFor`'s answer for the entry
 * @returns {string[][]} the side groups, tried in order
 */
function sideGroupsFor(rule) {
  return rule === PLATE_BEYOND ? [[PLATE_BEYOND], [PLATE_CW, PLATE_CCW]] : [[PLATE_CW, PLATE_CCW]];
}

/**
 * @param {object[]} stems an entry's painted stems
 * @param {number} originX the layer's left, client px
 * @param {number} originY the layer's top, client px
 * @returns {object[]} their client rects
 */
function stemRects(stems, originX, originY) {
  return stems.map((stem) => ({
    left: originX + pxOf(stem.style?.left),
    top: originY + pxOf(stem.style?.top),
    width: pxOf(stem.style?.width),
    height: pxOf(stem.style?.height),
  }));
}

/**
 * The arm drawn with the given leg lengths, and its plate attached at the tip
 * by the renderer's own rule — guide.js `plateAttachment`, unpulled, the one
 * the renderer itself uses (W-T41). `PLATE_BEYOND` sits `plateOffsetPx` past
 * the tip, centred across the last leg; `PLATE_CW` / `PLATE_CCW` sit
 * `plateOffsetPx` to that side and grow along direction + perpendicular.
 * Layer-local px.
 *
 * @param {object[]} legs the arm's legs
 * @param {number[]} lengths one drawn length per leg
 * @param {string} side `PLATE_BEYOND`, `PLATE_CW` or `PLATE_CCW`
 * @param {{width: number, height: number}} size the plate's size
 * @returns {object} `{ points, anchor, translateX, translateY, box }`
 */
function armGeometry(legs, lengths, side, size, geom = GUIDE_GEOMETRY) {
  let cursor = legs[0].start;
  const points = [cursor];
  legs.forEach((leg, index) => {
    cursor = {
      x: cursor.x + leg.direction.x * lengths[index],
      y: cursor.y + leg.direction.y * lengths[index],
    };
    points.push(cursor);
  });
  const placed = plateAttachment(cursor, legs[legs.length - 1].direction, side, size, geom.plateOffsetPx);
  return {
    points,
    anchor: { x: placed.x, y: placed.y },
    translateX: placed.translateX,
    translateY: placed.translateY,
    box: placed.box,
  };
}

/**
 * @param {number} value a coordinate
 * @param {number} low the lowest allowed
 * @param {number} high the highest allowed
 * @returns {number} the shift that brings it inside (0 when it is)
 */
function shiftInto(value, low, high) {
  if (value < low - EPSILON) return low - value;
  if (value > high + EPSILON) return high - value;
  return 0;
}

/**
 * Shorten legs until every leg endpoint — and, with `withPlate`, the attached
 * plate — is inside `bounds`. A point that overflows on one axis is pulled
 * back by shortening the latest leg at or before it that points *toward* that
 * overflow; everything after that leg translates with it, so corners and the
 * plate stay joined and every leg keeps its direction.
 *
 * @param {object[]} legs the arm's legs
 * @param {number[]} initial starting lengths
 * @param {number[]} floors the minimum length of each leg
 * @param {string} side the plate side (`PLATE_BEYOND`, `PLATE_CW`, `PLATE_CCW`)
 * @param {{width: number, height: number}} size the plate size
 * @param {object} bounds layer-local `{lowX, highX, lowY, highY}`
 * @param {boolean} withPlate whether the plate must fit too
 * @returns {{lengths: number[], geometry: object} | null} the fit, or null
 */
function shortenToFit(legs, initial, floors, side, size, bounds, withPlate, geom = GUIDE_GEOMETRY) {
  const lengths = [...initial];
  for (let round = 0; round < legs.length * 4 + 4; round += 1) {
    const geometry = armGeometry(legs, lengths, side, size, geom);
    let violation = null;
    for (let k = 1; k < geometry.points.length && violation === null; k += 1) {
      const point = geometry.points[k];
      const x = shiftInto(point.x, bounds.lowX, bounds.highX);
      const y = shiftInto(point.y, bounds.lowY, bounds.highY);
      if (x !== 0 || y !== 0) violation = { upTo: k - 1, x, y };
    }
    if (violation === null && withPlate) {
      const { box } = geometry;
      if (box.width > bounds.highX - bounds.lowX + EPSILON) return null;
      if (box.height > bounds.highY - bounds.lowY + EPSILON) return null;
      const x = shiftInto(box.left, bounds.lowX, bounds.highX - box.width);
      const y = shiftInto(box.top, bounds.lowY, bounds.highY - box.height);
      if (x !== 0 || y !== 0) violation = { upTo: legs.length - 1, x, y };
    }
    if (violation === null) return { lengths, geometry };
    for (const axis of ['x', 'y']) {
      let need = violation[axis];
      for (let index = violation.upTo; index >= 0 && Math.abs(need) > EPSILON; index -= 1) {
        // Shortening leg `index` by d moves everything after it by -dir*d.
        if (legs[index].direction[axis] !== -Math.sign(need)) continue;
        const room = lengths[index] - floors[index];
        if (room <= EPSILON) continue;
        const delta = Math.min(Math.abs(need), room);
        lengths[index] -= delta;
        need += legs[index].direction[axis] * delta;
      }
      if (Math.abs(need) > EPSILON) return null;
    }
  }
  return null;
}

/**
 * W-T22's arm fit for one entry: the least total shortening, earlier side
 * before later on a tie (the renderer's own preference — clockwise before
 * counter-clockwise), whose plate is inside and clear of every obstacle.
 *
 * @param {object[]} legs the arm's legs
 * @param {{width: number, height: number}} size the plate size
 * @param {object} bounds layer-local bounds
 * @param {object[]} obstacles layer-local rects to keep clear of
 * @param {number} [minLegPx] the shortest leg
 * @param {Record<string, number>} [geom] the geometry in force
 * @param {string[]} [sides] the sides the plate may take (W-T41), in preference order
 * @returns {{lengths: number[], geometry: object} | null} the fit, or null
 */
function fitArm(
  legs,
  size,
  bounds,
  obstacles,
  minLegPx = ARM_MIN_LEG_PX,
  geom = GUIDE_GEOMETRY,
  sides = [PLATE_CW, PLATE_CCW],
) {
  const original = legs.map((leg) => leg.length);
  const floors = original.map((length) => Math.min(length, minLegPx));
  // Every combination of extra shortening, cheapest first.
  let combos = [[]];
  original.forEach((length, index) => {
    const room = length - floors[index];
    const steps = [];
    for (let extra = 0; extra < room; extra += ARM_SHORTEN_STEP_PX) steps.push(extra);
    steps.push(room);
    combos = combos.flatMap((combo) => steps.map((extra) => [...combo, extra]));
  });
  const total = (values) => values.reduce((sum, value) => sum + value, 0);
  combos.sort((a, b) => total(a) - total(b));

  let best = null;
  for (const combo of combos) {
    if (best !== null && total(combo) > best.cost + EPSILON) break;
    const initial = original.map((length, index) => length - combo[index]);
    for (const side of sides) {
      const fit = shortenToFit(legs, initial, floors, side, size, bounds, true, geom);
      if (fit === null) continue;
      if (obstacles.some((box) => overlaps(fit.geometry.box, box))) continue;
      const cost = total(original) - total(fit.lengths);
      if (best === null || cost < best.cost - EPSILON) best = { ...fit, cost };
    }
  }
  return best;
}

/**
 * Whether the painted plate already sits at its arm's tip on one of the given
 * sides, by the renderer's rule.
 *
 * @param {object} plate the plate
 * @param {object[]} legs its arm
 * @param {{width: number, height: number}} size its size
 * @param {Record<string, number>} [geom] the geometry in force
 * @param {string[]} [sides] the sides that count as attached
 * @returns {boolean} whether it is attached
 */
function isAttached(plate, legs, size, geom = GUIDE_GEOMETRY, sides = [PLATE_CW, PLATE_CCW]) {
  const shift = translateOf(plate.style?.transform);
  const lengths = legs.map((leg) => leg.length);
  return sides.some((side) => {
    const geometry = armGeometry(legs, lengths, side, size, geom);
    return (
      Math.abs(geometry.anchor.x - pxOf(plate.style?.left)) < EPSILON &&
      Math.abs(geometry.anchor.y - pxOf(plate.style?.top)) < EPSILON &&
      geometry.translateX === shift.x &&
      geometry.translateY === shift.y
    );
  });
}

/**
 * Redraw an arm at new lengths: each stem re-positioned by guide.js `rectOf`
 * (same thickness, same direction), and the entry marked with the lengths.
 *
 * @param {{entry: object, stems: object[], legs: object[]}} arm the arm
 * @param {number[]} lengths the new lengths
 * @param {object[]} points its new polyline
 * @returns {void}
 */
function drawArm(arm, lengths, points) {
  arm.legs.forEach((leg, index) => {
    const start = points[index];
    const end = points[index + 1];
    const half = leg.thickness / 2;
    const style = arm.stems[index].style;
    if (leg.direction.y === 0) {
      style.left = `${Math.min(start.x, end.x)}px`;
      style.top = `${start.y - half}px`;
      style.width = `${Math.abs(end.x - start.x)}px`;
      style.height = `${leg.thickness}px`;
    } else {
      style.left = `${start.x - half}px`;
      style.top = `${Math.min(start.y, end.y)}px`;
      style.width = `${leg.thickness}px`;
      style.height = `${Math.abs(end.y - start.y)}px`;
    }
  });
  if (typeof arm.entry.setAttribute === 'function') {
    arm.entry.setAttribute(ATTR_ARM_FIT, lengths.join(','));
  }
}

/**
 * @param {object} plate a plate
 * @param {object} geometry an `armGeometry` result
 * @returns {void}
 */
function attachPlate(plate, geometry) {
  plate.style.left = `${geometry.anchor.x}px`;
  plate.style.top = `${geometry.anchor.y}px`;
  plate.style.transform = `translate(${geometry.translateX * 100}%, ${geometry.translateY * 100}%)`;
}

/**
 * W-T21's placement: the smallest translation inside, then the nearest free
 * spot among the corners flush against each obstacle. Client px.
 *
 * @param {object} target the clamped rect
 * @param {object} range `{lowX, highX, lowY, highY}` for the rect's corner
 * @param {object[]} obstacles rects to keep clear of
 * @returns {{box: object, collided: boolean}} where it goes
 */
function nearestFree(target, range, obstacles) {
  const inside = (x, y) =>
    x >= range.lowX - EPSILON &&
    x <= range.highX + EPSILON &&
    y >= range.lowY - EPSILON &&
    y <= range.highY + EPSILON;
  const xs = [target.left];
  const ys = [target.top];
  for (const box of obstacles) {
    xs.push(box.left - target.width - PLATE_GAP_PX, box.left + box.width + PLATE_GAP_PX);
    ys.push(box.top - target.height - PLATE_GAP_PX, box.top + box.height + PLATE_GAP_PX);
  }
  let best = null;
  let bestDistance = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      if (!inside(x, y)) continue;
      const candidate = { left: x, top: y, width: target.width, height: target.height };
      if (obstacles.some((box) => overlaps(candidate, box))) continue;
      const distance = Math.hypot(x - target.left, y - target.top);
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
  }
  if (best === null) {
    // Nowhere free inside: visibility wins over separation. Never hidden.
    return { box: { ...target }, collided: true };
  }
  return { box: best, collided: false };
}

/**
 * @param {object} rect a rect
 * @param {number} dx x shift
 * @param {number} dy y shift
 * @returns {object} it, shifted
 */
function moved(rect, dx, dy) {
  return { left: rect.left + dx, top: rect.top + dy, width: rect.width, height: rect.height };
}

/**
 * Keep every arm and plate of a painted layer inside the viewport, with
 * `PLATE_EDGE_MARGIN_PX` to spare (W-T21, W-T22 — see the block comment above).
 * Entries that already fit, attached, are not written to at all, and the layer
 * itself never is.
 *
 * @param {object} layer the painted guide layer
 * @param {{width: number, height: number}} viewport `innerWidth` / `innerHeight`
 * @param {object} [options] W-T38
 * @param {Record<string, number> | null} [options.geometry] the renderer's geometry
 *   overrides, if it was given any (default `GUIDE_GEOMETRY`)
 * @param {number} [options.minLegPx=ARM_MIN_LEG_PX] the shortest leg: the token
 *   threshold in force
 * @returns {{moved: number, collisions: number, fitted: number, fallbacks: number}}
 *   plates nudged by W-T21's clamp; of those, how many could not avoid
 *   overlapping something (a tiny viewport); arms shortened with their plate
 *   re-attached; and arms that could not be fitted and fell back to the clamp
 */
export function fitGuideToViewport(layer, viewport, options = {}) {
  const summary = { moved: 0, collisions: 0, fitted: 0, fallbacks: 0 };
  const geom = { ...GUIDE_GEOMETRY, ...(options?.geometry ?? {}) };
  const minLegPx =
    Number.isFinite(options?.minLegPx) && options.minLegPx > 0 ? options.minLegPx : ARM_MIN_LEG_PX;
  if (layer === null || typeof layer !== 'object') return summary;
  if (!Number.isFinite(viewport?.width) || !Number.isFinite(viewport?.height)) return summary;

  const margin = PLATE_EDGE_MARGIN_PX;
  const originX = pxOf(layer.style?.left);
  const originY = pxOf(layer.style?.top);
  // The viewport less its margin, in layer-local px (for arm points).
  const local = {
    lowX: margin - originX,
    highX: viewport.width - margin - originX,
    lowY: margin - originY,
    highY: viewport.height - margin - originY,
  };
  const toLocal = (rect) => moved(rect, -originX, -originY);
  const toClient = (rect) => moved(rect, originX, originY);

  const plates = platesOf(layer);
  // W-T41: every entry's whole token sequence, so each plate's rule (A, B or
  // C) is decided by guide.js `plateSideFor` exactly as the renderer decided it.
  const sequences = plates.map((plate) => tokensOfAttribute(plate.parentNode, 'data-prism-tokens'));

  const items = plates.map((plate) => {
    const rect = measurePlate(plate, layer, geom);
    const size = { width: rect.width, height: rect.height };
    const range = {
      lowX: margin,
      highX: Math.max(margin, viewport.width - margin - rect.width),
      lowY: margin,
      highY: Math.max(margin, viewport.height - margin - rect.height),
    };
    const plateInside =
      clamp(rect.left, range.lowX, range.highX) === rect.left &&
      clamp(rect.top, range.lowY, range.highY) === rect.top;
    const arm = armOf(plate);
    const rule = arm === null ? null : plateSideFor(arm.tokens, sequences);
    // Rule B: a stem whose tip some other entry's elbow leaves.
    const elbows =
      arm === null
        ? []
        : plates.filter(
            (other, index) =>
              other !== plate &&
              sequences[index].length > arm.tokens.length &&
              arm.tokens.every((token, at) => sequences[index][at] === token),
          );
    let offending = !plateInside;
    if (arm !== null && !offending) {
      const points = armGeometry(arm.legs, arm.legs.map((leg) => leg.length), PLATE_CW, size, geom).points;
      const armInside = points
        .slice(1)
        .every(
          (point) =>
            shiftInto(point.x, local.lowX, local.highX) === 0 &&
            shiftInto(point.y, local.lowY, local.highY) === 0,
        );
      // A plate the renderer pulled back along its arm (LOFI §2.5), or an A/B
      // plate it mirrored, is detached from the tip: that is the W-T22
      // complaint, so it is refitted too. An A/B plate this fit itself
      // mirrored (its entry carries `ATTR_ARM_FIT`) stays, so a second pass
      // changes nothing.
      const fitted = typeof arm.entry.getAttribute === 'function' && arm.entry.getAttribute(ATTR_ARM_FIT) !== null;
      const accepted = rule === PLATE_BEYOND && !fitted ? [PLATE_BEYOND] : sideGroupsFor(rule).flat();
      offending = !armInside || !isAttached(plate, arm.legs, size, geom, accepted);
    }
    return { plate, rect, size, range, arm, rule, elbows, offending };
  });

  // What a moved plate must keep clear of: the origin's dead zone (no ink in
  // R0, LOFI §2.2 rule 1) and every plate already settled. Client px.
  const dead = geom.deadZonePx;
  const obstacles = [
    { left: originX - dead, top: originY - dead, width: dead * 2, height: dead * 2 },
    ...items.filter((item) => !item.offending).map((item) => item.rect),
  ];
  // W-T41 rule B: the plate stays clear of the elbows leaving its own stem, as
  // they are drawn now — so those are fitted first. Only the elbow legs count:
  // the leg an elbow shares with this stem is this stem's own line.
  const obstaclesFor = (item) => [
    ...obstacles,
    ...item.elbows.flatMap((other) => {
      const arm = armOf(other);
      if (arm === null) return [];
      // Stem `i` draws token `consumed + i` of the elbow's whole sequence.
      const consumed = arm.tokens.length - arm.stems.length;
      const own = item.arm.tokens.length;
      return stemRects(
        arm.stems.filter((stem, index) => consumed + index >= own),
        originX,
        originY,
      );
    }),
  ];
  const order = [
    ...items.filter((item) => item.elbows.length === 0),
    ...items.filter((item) => item.elbows.length > 0),
  ];

  // Pass 1 (W-T22): shorten each offending arm and re-attach its plate.
  const pending = [];
  for (const item of order) {
    if (!item.offending) continue;
    if (item.arm === null) {
      pending.push(item);
      continue;
    }
    const avoid = obstaclesFor(item).map(toLocal);
    let fit = null;
    for (const sides of sideGroupsFor(item.rule)) {
      fit = fitArm(item.arm.legs, item.size, local, avoid, minLegPx, geom, sides);
      if (fit !== null) break;
    }
    if (fit === null) {
      pending.push(item);
      continue;
    }
    drawArm(item.arm, fit.lengths, fit.geometry.points);
    attachPlate(item.plate, fit.geometry);
    obstacles.push(toClient(fit.geometry.box));
    summary.fitted += 1;
  }

  // Pass 2 (W-T21): whatever could not be fitted is clamped, after every
  // fitted plate has claimed its spot at its tip.
  for (const item of pending) {
    let start = item.rect;
    const avoid = obstaclesFor(item);
    if (item.arm !== null) {
      summary.fallbacks += 1;
      const { legs } = item.arm;
      const floors = legs.map((leg) => Math.min(leg.length, minLegPx));
      const original = legs.map((leg) => leg.length);
      // Keep the arm on screen if its endpoints alone can be, then clamp the
      // plate from where the renderer's rule attaches it to that tip. The
      // side whose clamp lands clear of everything wins, in the rule's own
      // order: beyond the tip first for A/B, then clockwise, then the mirror.
      const ends = shortenToFit(legs, original, floors, PLATE_CW, item.size, local, false, geom);
      const lengths = ends === null ? original : ends.lengths;
      const choices = sideGroupsFor(item.rule)
        .flat()
        .map((side) => {
          const geometry = armGeometry(legs, lengths, side, item.size, geom);
          const box = toClient(geometry.box);
          const target = {
            ...box,
            left: clamp(box.left, item.range.lowX, item.range.highX),
            top: clamp(box.top, item.range.lowY, item.range.highY),
          };
          return { geometry, box, clear: !avoid.some((other) => overlaps(target, other)) };
        });
      const choice = choices.find((option) => option.clear) ?? choices[0];
      if (ends !== null && lengths.some((length, index) => length !== original[index])) {
        drawArm(item.arm, lengths, choice.geometry.points);
      }
      attachPlate(item.plate, choice.geometry);
      start = choice.box;
    }

    const target = {
      ...start,
      left: clamp(start.left, item.range.lowX, item.range.highX),
      top: clamp(start.top, item.range.lowY, item.range.highY),
    };
    const placed = nearestFree(target, item.range, avoid);
    if (placed.collided) summary.collisions += 1;
    const dx = placed.box.left - start.left;
    const dy = placed.box.top - start.top;
    const style = item.plate.style;
    style.left = `${pxOf(style.left) + dx}px`;
    style.top = `${pxOf(style.top) + dy}px`;
    if (typeof item.plate.setAttribute === 'function') {
      item.plate.setAttribute(ATTR_PLATE_NUDGE, `${dx},${dy}`);
    }
    obstacles.push(placed.box);
    summary.moved += 1;
  }
  return summary;
}

// --- W-T28: a link with nothing to act on is not a link ---------------------

/**
 * Re-resolve a `link` press that has no usable address as the next context
 * down A-7's precedence (selection > image > link > page). Selection and image
 * already lost, or the resolver would not have said `link`, so the answer is a
 * page marker on the chain if there is one, and otherwise `page` by default.
 * Every other resolution is returned unchanged, as the same object.
 *
 * @param {object} detail the resolver's `resolveDetail` result
 * @param {object | null} target the press target
 * @returns {object} the resolution the stroke latches; an overridden one also
 *   carries `override: { from, reason, element }`
 */
export function refineResolution(detail, target) {
  if (detail === null || typeof detail !== 'object' || detail.context !== CONTEXT_LINK) return detail;
  const address = linkAddressOf(target);
  if (isUsableAddress(address)) return detail;

  const override = Object.freeze({
    from: CONTEXT_LINK,
    reason: address.kind,
    element: detail.element ?? null,
  });
  const candidates = Array.isArray(detail.candidates) ? detail.candidates : [];
  for (const context of CONTEXT_PRECEDENCE.slice(CONTEXT_PRECEDENCE.indexOf(CONTEXT_LINK) + 1)) {
    const winner = candidates.find((candidate) => candidate.context === context);
    if (winner !== undefined) {
      return {
        ...detail,
        context,
        source: winner.source,
        element: winner.element,
        depth: winner.depth,
        override,
      };
    }
  }
  return {
    ...detail,
    context: CONTEXT_PAGE,
    source: SOURCE_DEFAULT,
    element: null,
    depth: -1,
    override,
  };
}

/**
 * @param {object} event a pointer event
 * @returns {{x: number, y: number} | null} its client point
 */
function pointOf(event) {
  if (event === null || typeof event !== 'object') return null;
  const { clientX, clientY } = event;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  return { x: clientX, y: clientY };
}

/**
 * Create the live-page gesture host.
 *
 * @param {object} options
 * @param {object} options.doc the document
 * @param {object} [options.win] the window (default `doc.defaultView`)
 * @param {(context: string, tokens: string[], target: object | null) => object}
 *   options.runCommand the executor — `commands-bridge.js` in the extension
 * @param {object} [options.target] where pointer listeners go (default
 *   `doc.documentElement`); it is also where the pointer is captured, so it must
 *   be an element or a `createCaptureTarget` adapter, not the document. The
 *   content script passes the adapter (W-T33).
 * @param {object} [options.contextMenuTarget] where FR-02's gate is installed
 *   (default the document; the content script passes the window, W-T33). The
 *   controller always listens there in the capture phase.
 * @param {object} [options.mount] a `createGuideMount` result: its shadow root
 *   becomes the default `layerParent`, and its host is re-attached at every
 *   press and bloom (W-T33)
 * @param {object} [options.layerParent] where the guide layer is appended
 *   (default the mount's root, else `doc.body`)
 * @param {object} [options.trie] the per-context tries; defaults to the §3.2
 *   vocabulary, which is the same object the guide reads
 * @param {(command: unknown) => string} [options.labelFor] command id → plate
 *   label, for the renderer and the pruner alike; defaults to
 *   `labelForCommand`, which knows the study labels and the extension's three
 *   built-in ones (W-T36), so a plate never shows a bare id
 * @param {() => number} [options.now] injectable clock
 * @param {(fn: Function, ms: number) => unknown} [options.setTimer] injectable timer
 * @param {(handle: unknown) => void} [options.clearTimer] injectable timer cancel
 * @param {number} [options.dwellMs] FR-10 dwell override (piloting only, A-1)
 * @param {number} [options.moveThresholdPx] W-T38: the FR-01/FR-02 gate (default
 *   the engine's 10 px); the FR-24 cancel radius follows it
 * @param {number} [options.tokenThresholdPx] W-T38: the FR-04 token threshold
 *   (default the engine's 34 px); the guide geometry and the viewport fit's
 *   shortest leg follow it
 * @param {(detail: object) => void} [options.onStroke] called once per release
 * @param {(detail: object) => void} [options.onBloom] called once per bloom
 * @param {(scope: string, error: unknown) => void} [options.onError] failure sink;
 *   nothing is written to the page console unless the caller does it here
 * @returns {object} the frozen host
 */
export function createGestureHost(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const {
    doc,
    runCommand,
    trie = createVocabularyTrie(),
    labelFor = labelForCommand,
    now = defaultNow,
    setTimer,
    clearTimer,
    dwellMs,
    moveThresholdPx = DEFAULT_MOVE_THRESHOLD_PX,
    tokenThresholdPx = DEFAULT_TOKEN_THRESHOLD_PX,
    onStroke,
    onBloom,
    onError,
  } = settings;

  if (doc === null || typeof doc !== 'object' || typeof doc.createElement !== 'function') {
    throw new TypeError('createGestureHost: a document with createElement is required');
  }
  if (typeof runCommand !== 'function') {
    throw new TypeError('createGestureHost: runCommand must be a function');
  }
  if (typeof labelFor !== 'function') {
    throw new TypeError('createGestureHost: labelFor must be a function');
  }
  for (const [name, value] of [
    ['moveThresholdPx', moveThresholdPx],
    ['tokenThresholdPx', tokenThresholdPx],
  ]) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new TypeError(`createGestureHost: ${name} must be a positive finite number`);
    }
  }
  /** W-T38: the guide geometry for this token threshold; null is the renderer's own. */
  const geometry = guideGeometryFor(tokenThresholdPx);

  const win = settings.win ?? doc.defaultView ?? null;
  const pointerTarget = settings.target ?? doc.documentElement ?? null;
  const menuTarget = settings.contextMenuTarget ?? doc;
  const mount =
    settings.mount !== null && typeof settings.mount === 'object' && typeof settings.mount.ensure === 'function'
      ? settings.mount
      : null;
  const layerParent =
    settings.layerParent ?? mount?.root ?? doc.body ?? doc.documentElement ?? null;

  if (
    pointerTarget === null ||
    typeof pointerTarget.addEventListener !== 'function' ||
    typeof pointerTarget.removeEventListener !== 'function'
  ) {
    throw new TypeError('createGestureHost: target must expose add/removeEventListener');
  }

  /**
   * FR-06 / A-7: the live selection is read through the window, and the marker
   * walk plus `<a href>` / `<img>` inference handle the rest. A live page
   * carries no `data-prism-context` markers, so inference is what makes the
   * precedence work on real content — and it is the resolver's own, not a
   * second copy of it.
   */
  const resolver = createContextResolver({
    getSelection: typeof win?.getSelection === 'function' ? () => win.getSelection() : undefined,
  });

  /** @type {object | null} the element the current press landed on */
  let pressTarget = null;
  /** @type {{x: number, y: number} | null} the `pointerdown` point (OQ-1's anchor) */
  let pressPoint = null;
  /** @type {string | null} the context this stroke matches against (FR-07) */
  let strokeContext = null;
  /** @type {object | null} the full FR-06 resolution, for the caller's log */
  let resolution = null;
  /**
   * @type {string | null} W-T33: a text field's selected substring, read once
   *   at the press that resolved to it; null for every other press
   */
  let fieldSelectionText = null;
  /** whether the guide and the pruner hold an open stroke */
  let guideStrokeOpen = false;
  /** @type {object | null} the last command result */
  let lastCommand = null;
  /** W-T38: whether the open stroke is an Alt + left-drag (trackpad mode) */
  let altStroke = false;
  let running = false;

  /**
   * @param {string} scope where it happened
   * @param {unknown} error what happened
   * @returns {void}
   */
  function report(scope, error) {
    if (typeof onError === 'function') {
      try {
        onError(scope, error);
      } catch {
        // A reporting sink that throws must not take the stroke down with it.
      }
    }
  }

  /** @returns {object | null} the drawable viewport in client px */
  function drawableBounds() {
    if (win !== null && Number.isFinite(win.innerWidth) && Number.isFinite(win.innerHeight)) {
      return { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
    }
    return null;
  }

  const engine = createEngine({
    target: pointerTarget,
    contextMenuTarget: menuTarget,
    trie,
    now,
    // W-T38: the sensitivity in force (today's 10 px / 34 px unless set).
    moveThresholdPx,
    tokenThresholdPx,
    // FR-08/FR-09: the command runs on release, through the injected executor.
    onCommand: ({ context, tokens }) => {
      lastCommand = runCommand(context, tokens, pressTarget);
    },
    // FR-12: the engine's own token events drive the prune. Nothing tokenizes
    // a second time and nothing polls.
    onToken: ({ token, sequence }) => {
      try {
        pruner.onToken({ token, sequence, at: now() });
      } catch (error) {
        report('prune', error);
      }
    },
    onResult: (result) => handleResult(result),
  });

  const guide = createGuideRenderer({
    doc,
    layerParent,
    win: win ?? undefined,
    trie,
    // No FR-13 conditions in the demonstrator: the guide is always allowed.
    guideAllowed: true,
    // FR-11: the node the stroke actually stands at, read once, at bloom.
    getPrefix: () => pruner.getPrefix(),
    getBounds: drawableBounds,
    // W-T36: plates for the extension's built-in commands read as labels.
    labelFor,
    onShow: (detail) => handleBloom(detail),
    // FR-24: the renderer sees the geometry, the pruner owns the prefix.
    onCancel: (detail) => handleGuideCancel(detail),
    // FR-24 is FR-01's own gate (guide.js DEFAULT_CANCEL_RADIUS_PX), so it
    // follows the sensitivity's gate rather than staying at 10 px.
    cancelRadiusPx: moveThresholdPx,
    ...(geometry === null ? {} : { geometry }),
    now,
    ...(typeof setTimer === 'function' ? { setTimer } : {}),
    ...(typeof clearTimer === 'function' ? { clearTimer } : {}),
    ...(Number.isFinite(dwellMs) ? { dwellMs } : {}),
  });

  const pruner = createGuidePruner({
    guide,
    doc,
    trie,
    getBounds: drawableBounds,
    // The same labels on every prune repaint as at the bloom.
    labelFor,
    // W-T38: the renderer's geometry, or a pruned entry would jump.
    ...(geometry === null ? {} : { geometry }),
    now,
    // W-T21/W-T22: every repaint builds fresh arms and plates at the layout's
    // spots, so the viewport fit is applied again to whatever this swap left.
    onPrune: (detail) => handlePrune(detail),
  });

  /**
   * W-T21/W-T22: fit every arm and plate of the on-screen layer to the viewport.
   *
   * @param {object | null} layer the painted layer
   * @returns {void}
   */
  function fitLayer(layer) {
    if (layer === null || win === null) return;
    try {
      fitGuideToViewport(
        layer,
        { width: win.innerWidth, height: win.innerHeight },
        { geometry, minLegPx: tokenThresholdPx },
      );
    } catch (error) {
      report('fit', error);
    }
  }

  /**
   * @param {object} detail the pruner's result
   * @returns {void}
   */
  function handlePrune(detail) {
    const status = detail?.status;
    const repainted =
      status === PRUNE_UPDATED ||
      status === PRUNE_EXHAUSTED ||
      (status === PRUNE_CANCELLED && detail.rendered === true);
    if (repainted && guide.isVisible()) fitLayer(guide.getLayer());
  }

  /**
   * W-T33: put the guide's host back on `<html>` if the site removed it.
   *
   * @returns {void}
   */
  function ensureMount() {
    if (mount === null) return;
    try {
      mount.ensure();
    } catch (error) {
      report('mount', error);
    }
  }

  /**
   * Lift the layer above the host page. The renderer positions and styles it;
   * this adds one property the testbed never needed, because the testbed page
   * has no stacking contexts competing with it.
   *
   * @param {object} detail the renderer's show detail
   * @returns {void}
   */
  function handleBloom(detail) {
    ensureMount();
    const layer = detail?.layer ?? null;
    if (layer !== null && typeof layer.style === 'object' && layer.style !== null) {
      layer.style.zIndex = GUIDE_LAYER_Z_INDEX;
    }
    fitLayer(layer);
    if (typeof onBloom === 'function') {
      try {
        onBloom(detail);
      } catch (error) {
        report('bloom', error);
      }
    }
  }

  /**
   * FR-24: the pointer came back within the gate (10 px; 20 px with larger
   * movements) of the press origin. The engine's own sequence is reset at the
   * same instant, so the release matches only the tokens drawn since.
   *
   * @param {object} detail the renderer's cancel detail
   * @returns {void}
   */
  function handleGuideCancel(detail) {
    const origin = detail?.origin ?? pressPoint;
    try {
      engine.resetSequence(origin === null ? undefined : origin);
      pruner.cancelToOrigin({ at: detail.at, radiusPx: detail.radiusPx, shown: detail.shown });
    } catch (error) {
      report('cancel', error);
    }
  }

  /**
   * Open the per-stroke state. FR-10's dwell window opens at the **press**, so
   * a press held still blooms the guide without the pointer ever moving —
   * and FR-02 still gives that press its menu when it is released inside 10 px.
   *
   * @param {number} at when the press arrived
   * @returns {void}
   */
  function beginGuideStroke(at) {
    pruner.beginStroke({ context: strokeContext });
    if (pressPoint !== null) {
      // DECISIONS OQ-1: the anchor is this point and only ever this point.
      guide.beginStroke({ context: strokeContext, origin: pressPoint, at });
    }
    guideStrokeOpen = true;
  }

  /**
   * Close it. SRS §5.1: the guide is gone on release — removed from the DOM,
   * not hidden — and on abandonment alike.
   *
   * @param {string} reason release or abandoned
   * @returns {void}
   */
  function closeGuideStroke(reason) {
    if (!guideStrokeOpen) return;
    guideStrokeOpen = false;
    guide.endStroke({ reason, at: now() });
    pruner.endStroke();
    strokeContext = null;
    pressPoint = null;
  }

  /**
   * W-T38: FR-02's latch must not outlive an Alt stroke. The controller sets it
   * when a stroke crosses the gate and clears it at the next `contextmenu` or
   * the next secondary press; a right-drag's own `contextmenu` follows at
   * once, but a left button raises none, so without this the next menu — the
   * keyboard's Menu key, say — would be swallowed. Once the Alt stroke is over
   * (the engine idle) the controller's per-stroke state is reset, which with
   * no stroke in flight is all `reset()` does. A right-drag never comes here.
   *
   * @returns {void}
   */
  function releaseAltLatch() {
    if (!altStroke || engine.getState() !== STATE_IDLE) return;
    altStroke = false;
    try {
      if (engine.controller.isMenuSuppressionLatched()) engine.controller.reset();
    } catch (error) {
      report('latch', error);
    }
  }

  /**
   * Installed **before** the engine attaches, so the controller reads a context
   * that is already correct for this press (FR-06 -> FR-07).
   *
   * @param {object} event the pointerdown event
   * @returns {void}
   */
  function handlePress(event) {
    releaseAltLatch();
    if (event.button !== SECONDARY_BUTTON) return;
    try {
      // W-T38: an Alt + left press arrives as the secondary button (trackpad
      // mode); remember which, so its end can release FR-02's latch.
      altStroke = isAltStroke(event);
      // A stroke the controller cancelled without telling us must not leave
      // the previous press's latch standing.
      if (guideStrokeOpen && engine.getState() === STATE_IDLE) closeGuideStroke(HIDE_ABANDONED);

      pressTarget = event.target ?? null;
      fieldSelectionText = null;
      pressPoint = pointOf(event);
      lastCommand = null;
      ensureMount();
      // FR-06 with A-7: selection > image > link > page, by the resolver's own
      // precedence loop, against the live page's real DOM. W-T28: a link with
      // no usable address falls to the next context before anything latches,
      // so the guide never offers link commands that cannot run. W-T33: the
      // resolver is given the deepest node pressed (open shadow roots), a text
      // field's own selection is the selection, and a `page` answer is checked
      // once more along the composed path and under a transparent overlay.
      // The command acts on the element that decided.
      const site = resolveSitePress({
        event,
        doc,
        resolve: (press) => refineResolution(resolver.resolveDetail(press), press.target),
      });
      pressTarget = site.target ?? null;
      fieldSelectionText = site.selectionText;
      resolution = site.resolution;
      strokeContext = resolution.context;
      engine.setContext(strokeContext);
      beginGuideStroke(now());
    } catch (error) {
      report('press', error);
    }
  }

  /**
   * Installed **after** the engine attaches, so the controller has already
   * ingested this event and any token it carried has already pruned.
   *
   * @param {object} event the pointermove event
   * @returns {void}
   */
  function handleMove(event) {
    // An Alt stroke the controller abandoned (its button vanished) ends here.
    releaseAltLatch();
    if (!guideStrokeOpen) return;
    try {
      const activePointer = engine.controller.getPointerId();
      if (
        activePointer !== null &&
        event.pointerId !== undefined &&
        event.pointerId !== activePointer
      ) {
        return;
      }
      const point = pointOf(event);
      // Under 5 px for 250 ms it blooms (FR-10); back within the gate of the
      // origin it cancels (FR-24). Both matter before FR-01's gate is crossed.
      if (point !== null && guide.getState() !== GUIDE_IDLE) {
        guide.sample({ x: point.x, y: point.y, at: now() });
      }
    } catch (error) {
      report('move', error);
    }
  }

  /**
   * One release, matched or not (FR-05, FR-09).
   *
   * @param {object} result the engine's stroke result
   * @returns {void}
   */
  function handleResult(result) {
    const detail = {
      ...result,
      resolvedContext: resolution === null ? null : resolution.context,
      contextSource: resolution === null ? null : resolution.source,
      command: lastCommand,
    };
    closeGuideStroke(HIDE_RELEASE);
    releaseAltLatch();
    if (typeof onStroke === 'function') {
      try {
        onStroke(detail);
      } catch (error) {
        report('stroke', error);
      }
    }
  }

  return Object.freeze({
    /** The engine, exposed so a test or the operator console can inspect it. */
    engine,
    guide,
    pruner,
    resolver,
    trie,

    /** @returns {boolean} whether the listeners are installed */
    isRunning: () => running,

    /**
     * Install the listeners. Idempotent, and it never throws: a failure rolls
     * the host back completely (A-10) and answers false.
     *
     * @returns {boolean} whether the host is now running
     */
    start() {
      if (running) return true;
      try {
        // Order matters, exactly as in the testbed: the press handler resolves
        // the context before the controller reads it, and the move handler runs
        // after the controller has ingested the samples.
        pointerTarget.addEventListener('pointerdown', handlePress);
        engine.attach();
        pointerTarget.addEventListener('pointermove', handleMove);
        running = true;
        return true;
      } catch (error) {
        report('start', error);
        // No half-initialised state: undo whatever did land.
        try {
          pointerTarget.removeEventListener('pointerdown', handlePress);
          pointerTarget.removeEventListener('pointermove', handleMove);
          engine.detach();
        } catch {
          // Nothing more can be done; the host simply is not running.
        }
        running = false;
        return false;
      }
    },

    /**
     * Remove the listeners, abandon any stroke, and take the guide off the
     * page. Idempotent, and safe to call on a host that never started.
     *
     * @returns {void}
     */
    stop() {
      try {
        pointerTarget.removeEventListener('pointerdown', handlePress);
        pointerTarget.removeEventListener('pointermove', handleMove);
        engine.detach();
      } catch (error) {
        report('stop', error);
      }
      // W-T40: a stroke cut short here must not leave the page's frames dead.
      // The adapter already lowered the shield with its last listener; this
      // also covers a detach that threw before getting there.
      try {
        if (typeof pointerTarget.restoreFrames === 'function') pointerTarget.restoreFrames();
      } catch (error) {
        report('stop', error);
      }
      closeGuideStroke(HIDE_ABANDONED);
      guide.destroy();
      pruner.reset();
      pressTarget = null;
      fieldSelectionText = null;
      resolution = null;
      lastCommand = null;
      running = false;
    },

    /**
     * W-T33: the text the selection commands act on. A text field's selected
     * substring when the last press resolved to it (read once, at that press;
     * a password field never is), otherwise the window's live selection.
     *
     * @returns {string} the selected text, or ''
     */
    getSelectionText() {
      if (fieldSelectionText !== null) return fieldSelectionText;
      try {
        return typeof win?.getSelection === 'function' ? String(win.getSelection() ?? '') : '';
      } catch {
        return '';
      }
    },

    /** @returns {object | null} the element the last press's command acts on */
    getPressTarget: () => pressTarget,

    /** @returns {string | null} the context the current stroke matches against */
    getStrokeContext: () => strokeContext,

    /** @returns {object | null} the full FR-06 resolution of the last press */
    getResolution: () => resolution,

    /** @returns {object | null} the last command result */
    getLastCommand: () => lastCommand,
  });
}
