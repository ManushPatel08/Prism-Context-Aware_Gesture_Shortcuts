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
 *
 * FR-02 IS NOT TOUCHED HERE, AND THAT MATTERS MORE ON A LIVE PAGE
 * ---------------------------------------------------------------
 * This module installs no `contextmenu` listener and calls `preventDefault()`
 * nowhere. The gate is the trigger controller's alone and is decided on
 * distance: a release within 10 px opens the site's own context menu, guide
 * bloomed or not. Breaking right-click on real websites would make the
 * demonstrator unusable, so the rule is "add nothing that could suppress a
 * menu", not "remember to allow it".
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

import { createContextResolver } from '../engine/context-resolver.js';
import { STATE_IDLE, createEngine } from '../engine/engine.js';
import { SECONDARY_BUTTON, defaultNow } from '../engine/trigger-controller.js';
import { createVocabularyTrie } from '../testbed/commands.js';
import { createGuidePruner } from '../testbed/guide-prune.js';
import { GUIDE_IDLE, HIDE_ABANDONED, HIDE_RELEASE, createGuideRenderer } from '../testbed/guide.js';

/**
 * Inline `z-index` written on the bloomed guide layer so a live page's own
 * stacking cannot bury it. One below the status banner, which must stay
 * readable over everything including the guide.
 */
export const GUIDE_LAYER_Z_INDEX = '2147482999';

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
 *   be an element, not the document
 * @param {object} [options.contextMenuTarget] where FR-02's gate is installed
 *   (default the document)
 * @param {object} [options.layerParent] where the guide layer is appended
 *   (default `doc.body`)
 * @param {object} [options.trie] the per-context tries; defaults to the §3.2
 *   vocabulary, which is the same object the guide reads
 * @param {() => number} [options.now] injectable clock
 * @param {(fn: Function, ms: number) => unknown} [options.setTimer] injectable timer
 * @param {(handle: unknown) => void} [options.clearTimer] injectable timer cancel
 * @param {number} [options.dwellMs] FR-10 dwell override (piloting only, A-1)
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
    now = defaultNow,
    setTimer,
    clearTimer,
    dwellMs,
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

  const win = settings.win ?? doc.defaultView ?? null;
  const pointerTarget = settings.target ?? doc.documentElement ?? null;
  const menuTarget = settings.contextMenuTarget ?? doc;
  const layerParent = settings.layerParent ?? doc.body ?? doc.documentElement ?? null;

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
  /** whether the guide and the pruner hold an open stroke */
  let guideStrokeOpen = false;
  /** @type {object | null} the last command result */
  let lastCommand = null;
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
    onShow: (detail) => handleBloom(detail),
    // FR-24: the renderer sees the geometry, the pruner owns the prefix.
    onCancel: (detail) => handleGuideCancel(detail),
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
    now,
  });

  /**
   * Lift the layer above the host page. The renderer positions and styles it;
   * this adds one property the testbed never needed, because the testbed page
   * has no stacking contexts competing with it.
   *
   * @param {object} detail the renderer's show detail
   * @returns {void}
   */
  function handleBloom(detail) {
    const layer = detail?.layer ?? null;
    if (layer !== null && typeof layer.style === 'object' && layer.style !== null) {
      layer.style.zIndex = GUIDE_LAYER_Z_INDEX;
    }
    if (typeof onBloom === 'function') {
      try {
        onBloom(detail);
      } catch (error) {
        report('bloom', error);
      }
    }
  }

  /**
   * FR-24: the pointer came back within 10 px of the press origin. The engine's
   * own sequence is reset at the same instant, so the release matches only the
   * tokens drawn since.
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
   * Installed **before** the engine attaches, so the controller reads a context
   * that is already correct for this press (FR-06 -> FR-07).
   *
   * @param {object} event the pointerdown event
   * @returns {void}
   */
  function handlePress(event) {
    if (event.button !== SECONDARY_BUTTON) return;
    try {
      // A stroke the controller cancelled without telling us must not leave
      // the previous press's latch standing.
      if (guideStrokeOpen && engine.getState() === STATE_IDLE) closeGuideStroke(HIDE_ABANDONED);

      pressTarget = event.target ?? null;
      pressPoint = pointOf(event);
      lastCommand = null;
      // FR-06 with A-7: selection > image > link > page, by the resolver's own
      // precedence loop, against the live page's real DOM.
      resolution = resolver.resolveDetail(event);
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
      // Under 5 px for 250 ms it blooms (FR-10); back within 10 px of the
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
      closeGuideStroke(HIDE_ABANDONED);
      guide.destroy();
      pruner.reset();
      pressTarget = null;
      resolution = null;
      lastCommand = null;
      running = false;
    },

    /** @returns {string | null} the context the current stroke matches against */
    getStrokeContext: () => strokeContext,

    /** @returns {object | null} the full FR-06 resolution of the last press */
    getResolution: () => resolution,

    /** @returns {object | null} the last command result */
    getLastCommand: () => lastCommand,
  });
}
