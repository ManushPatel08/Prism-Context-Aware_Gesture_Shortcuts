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

import {
  CONTEXT_LINK,
  CONTEXT_PAGE,
  CONTEXT_PRECEDENCE,
  SOURCE_DEFAULT,
  createContextResolver,
} from '../engine/context-resolver.js';
import { STATE_IDLE, createEngine } from '../engine/engine.js';
import { DEFAULT_TOKEN_THRESHOLD_PX } from '../engine/tokenizer.js';
import { SECONDARY_BUTTON, defaultNow } from '../engine/trigger-controller.js';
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
  createGuideRenderer,
} from '../testbed/guide.js';
import { isUsableAddress, linkAddressOf } from './commands-bridge.js';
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
 * @param {object} options
 * @param {object} options.win the window
 * @param {object} [options.doc] the document (default `win.document`)
 * @returns {object} the frozen adapter
 */
export function createCaptureTarget({ win, doc } = {}) {
  if (
    win === null ||
    typeof win !== 'object' ||
    typeof win.addEventListener !== 'function' ||
    typeof win.removeEventListener !== 'function'
  ) {
    throw new TypeError('createCaptureTarget: a window with add/removeEventListener is required');
  }
  const owner = doc ?? win.document ?? null;
  const root = () => owner?.documentElement ?? null;
  return Object.freeze({
    addEventListener(type, listener) {
      win.addEventListener(type, listener, { capture: true });
    },
    removeEventListener(type, listener) {
      win.removeEventListener(type, listener, { capture: true });
    },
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
 * @param {object} options
 * @param {object} options.doc the document
 * @param {string | null} [options.styleUrl] the extension URL of `testbed/guide.css`
 * @returns {{root: object, host: object, ensure: () => boolean, isAttached: () => boolean, destroy: () => void}}
 *   the mount
 */
export function createGuideMount({ doc, styleUrl = null } = {}) {
  if (doc === null || typeof doc !== 'object' || typeof doc.createElement !== 'function') {
    throw new TypeError('createGuideMount: a document with createElement is required');
  }
  const host = doc.createElement('div');
  host.setAttribute(ATTR_GUIDE_HOST, '');
  // CSSOM, not the attribute, so a page's style policy cannot refuse it.
  host.style.cssText = GUIDE_HOST_STYLE;
  const root = typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'closed' }) : host;

  addResetRule(doc, root);
  if (typeof styleUrl === 'string' && styleUrl.length > 0) {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = styleUrl;
    link.setAttribute('data-prism-guide-styles', '');
    root.appendChild(link);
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
 * shortened at all.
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
//     at the new tip by the renderer's own rule (`placeAt`/`choosePlate` in
//     guide.js: the anchor sits `plateOffsetPx` perpendicular to the tip,
//     clockwise first then counter-clockwise, and the box grows along
//     direction + perpendicular). No leg goes below `ARM_MIN_LEG_PX`;
//   - an arm fit that would land its plate on another plate or the origin's
//     dead zone is shortened further, in `ARM_SHORTEN_STEP_PX` steps, before
//     anything is allowed to overlap;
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
function measurePlate(plate, layer) {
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
  const width = GUIDE_GEOMETRY.plateWidthPx;
  const height = GUIDE_GEOMETRY.plateHeightPx;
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
 * @returns {{entry: object, stems: object[], legs: object[]} | null} the arm, or
 *   null when the plate has none (a `release now` plate, or a bare plate)
 */
function armOf(plate) {
  const entry = plate.parentNode ?? null;
  if (entry === null || !hasClass(entry, CLASS_ENTRY) || typeof entry.getAttribute !== 'function') {
    return null;
  }
  const path = String(entry.getAttribute('data-prism-path') ?? '')
    .split(',')
    .filter((token) => token !== '');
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
  return { entry, stems, legs };
}

/**
 * The arm drawn with the given leg lengths, and its plate attached at the tip
 * by the renderer's own rule (guide.js `choosePlate` + `placeAt`, unpulled):
 * anchor = tip + perpendicular x `plateOffsetPx`; the box grows along
 * direction + perpendicular, so `translate` is -100% on any axis it grows
 * negative on. Layer-local px.
 *
 * @param {object[]} legs the arm's legs
 * @param {number[]} lengths one drawn length per leg
 * @param {'cw' | 'ccw'} side which side of the last leg the plate sits
 * @param {{width: number, height: number}} size the plate's size
 * @returns {object} `{ points, anchor, translateX, translateY, box }`
 */
function armGeometry(legs, lengths, side, size) {
  let cursor = legs[0].start;
  const points = [cursor];
  legs.forEach((leg, index) => {
    cursor = {
      x: cursor.x + leg.direction.x * lengths[index],
      y: cursor.y + leg.direction.y * lengths[index],
    };
    points.push(cursor);
  });
  const last = legs[legs.length - 1].direction;
  // guide.js perpCw / perpCcw.
  const perp = side === 'cw' ? { x: -last.y, y: last.x } : { x: last.y, y: -last.x };
  const offset = GUIDE_GEOMETRY.plateOffsetPx;
  const anchor = { x: cursor.x + perp.x * offset, y: cursor.y + perp.y * offset };
  const grow = { x: last.x + perp.x, y: last.y + perp.y };
  const translateX = grow.x < 0 ? -1 : 0;
  const translateY = grow.y < 0 ? -1 : 0;
  return {
    points,
    anchor,
    translateX,
    translateY,
    box: {
      left: anchor.x + translateX * size.width,
      top: anchor.y + translateY * size.height,
      width: size.width,
      height: size.height,
    },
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
 * @param {'cw' | 'ccw'} side the plate side
 * @param {{width: number, height: number}} size the plate size
 * @param {object} bounds layer-local `{lowX, highX, lowY, highY}`
 * @param {boolean} withPlate whether the plate must fit too
 * @returns {{lengths: number[], geometry: object} | null} the fit, or null
 */
function shortenToFit(legs, initial, floors, side, size, bounds, withPlate) {
  const lengths = [...initial];
  for (let round = 0; round < legs.length * 4 + 4; round += 1) {
    const geometry = armGeometry(legs, lengths, side, size);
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
 * W-T22's arm fit for one entry: the least total shortening, clockwise before
 * counter-clockwise on a tie (the renderer's own preference), whose plate is
 * inside and clear of every obstacle.
 *
 * @param {object[]} legs the arm's legs
 * @param {{width: number, height: number}} size the plate size
 * @param {object} bounds layer-local bounds
 * @param {object[]} obstacles layer-local rects to keep clear of
 * @returns {{lengths: number[], geometry: object} | null} the fit, or null
 */
function fitArm(legs, size, bounds, obstacles) {
  const original = legs.map((leg) => leg.length);
  const floors = original.map((length) => Math.min(length, ARM_MIN_LEG_PX));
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
    for (const side of ['cw', 'ccw']) {
      const fit = shortenToFit(legs, initial, floors, side, size, bounds, true);
      if (fit === null) continue;
      if (obstacles.some((box) => overlaps(fit.geometry.box, box))) continue;
      const cost = total(original) - total(fit.lengths);
      if (best === null || cost < best.cost - EPSILON) best = { ...fit, cost };
    }
  }
  return best;
}

/**
 * Whether the painted plate already sits at its arm's tip by the renderer's
 * rule, on either side.
 *
 * @param {object} plate the plate
 * @param {object[]} legs its arm
 * @param {{width: number, height: number}} size its size
 * @returns {boolean} whether it is attached
 */
function isAttached(plate, legs, size) {
  const shift = translateOf(plate.style?.transform);
  const lengths = legs.map((leg) => leg.length);
  return ['cw', 'ccw'].some((side) => {
    const geometry = armGeometry(legs, lengths, side, size);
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
 * @returns {{moved: number, collisions: number, fitted: number, fallbacks: number}}
 *   plates nudged by W-T21's clamp; of those, how many could not avoid
 *   overlapping something (a tiny viewport); arms shortened with their plate
 *   re-attached; and arms that could not be fitted and fell back to the clamp
 */
export function fitGuideToViewport(layer, viewport) {
  const summary = { moved: 0, collisions: 0, fitted: 0, fallbacks: 0 };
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

  const items = platesOf(layer).map((plate) => {
    const rect = measurePlate(plate, layer);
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
    let offending = !plateInside;
    if (arm !== null && !offending) {
      const points = armGeometry(arm.legs, arm.legs.map((leg) => leg.length), 'cw', size).points;
      const armInside = points
        .slice(1)
        .every(
          (point) =>
            shiftInto(point.x, local.lowX, local.highX) === 0 &&
            shiftInto(point.y, local.lowY, local.highY) === 0,
        );
      // A plate the renderer pulled back along its arm (LOFI §2.5) is detached
      // from the tip: that is the W-T22 complaint, so it is refitted too.
      offending = !armInside || !isAttached(plate, arm.legs, size);
    }
    return { plate, rect, size, range, arm, offending };
  });

  // What a moved plate must keep clear of: the origin's dead zone (no ink in
  // R0, LOFI §2.2 rule 1) and every plate already settled. Client px.
  const dead = GUIDE_GEOMETRY.deadZonePx;
  const obstacles = [
    { left: originX - dead, top: originY - dead, width: dead * 2, height: dead * 2 },
    ...items.filter((item) => !item.offending).map((item) => item.rect),
  ];

  // Pass 1 (W-T22): shorten each offending arm and re-attach its plate.
  const pending = [];
  for (const item of items) {
    if (!item.offending) continue;
    if (item.arm === null) {
      pending.push(item);
      continue;
    }
    const fit = fitArm(item.arm.legs, item.size, local, obstacles.map(toLocal));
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
    if (item.arm !== null) {
      summary.fallbacks += 1;
      const { legs } = item.arm;
      const floors = legs.map((leg) => Math.min(leg.length, ARM_MIN_LEG_PX));
      const original = legs.map((leg) => leg.length);
      // Keep the arm on screen if its endpoints alone can be, then clamp the
      // plate from where the renderer's rule attaches it to that tip. The
      // side whose clamp lands clear of everything wins; clockwise first.
      const ends = shortenToFit(legs, original, floors, 'cw', item.size, local, false);
      const lengths = ends === null ? original : ends.lengths;
      const choices = ['cw', 'ccw'].map((side) => {
        const geometry = armGeometry(legs, lengths, side, item.size);
        const box = toClient(geometry.box);
        const target = {
          ...box,
          left: clamp(box.left, item.range.lowX, item.range.highX),
          top: clamp(box.top, item.range.lowY, item.range.highY),
        };
        return { geometry, box, clear: !obstacles.some((other) => overlaps(target, other)) };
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
    const placed = nearestFree(target, item.range, obstacles);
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
      fitGuideToViewport(layer, { width: win.innerWidth, height: win.innerHeight });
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
