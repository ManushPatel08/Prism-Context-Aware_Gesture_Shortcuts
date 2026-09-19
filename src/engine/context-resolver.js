/**
 * PRISM context resolver — SRS §3.1 FR-06 (with A-7), §3.2 FR-07.
 *
 * Answers one question, at one moment: *what is the active context at the
 * secondary-button press?* The answer is exactly one of `selection`, `image`,
 * `link` or `page`, and it is fixed at stroke start — `engine.js` freezes it at
 * press time and matches the whole stroke against that context's trie (FR-07).
 *
 * Phase 2 passed the context in explicitly (CONTEXT-phase2.md ruling); this
 * module is the DOM-derived half that Phase 2 deferred.
 *
 * HOW IT RESOLVES
 *   1. Selection first. A non-collapsed selection wins, but only when the press
 *      actually falls *within* the selected range — a selection somewhere else
 *      on the page must not hijack a press on a link or an image.
 *   2. Otherwise walk *up* from the event target, collecting every context
 *      marker on the ancestor chain, and pick by the A-7 precedence
 *      **selection > image > link > page** — not by proximity. An unmarked
 *      element therefore inherits its nearest marked ancestor, and a linked
 *      image resolves to `image` however the two markers are nested.
 *   3. Nothing marked anywhere on the chain: `page`.
 *
 * MARKER ATTRIBUTE CONTRACT (the testbed side of FR-14)
 *   Attribute: `data-prism-context` (alias `data-context`), on the element or
 *   on any ancestor of the press target.
 *   Values: `image` | `link` | `page`. Matching is trimmed and
 *   case-insensitive. `selection` is *not* a static marker — selection is live
 *   state, decided by rule 1 — so an element marked `selection` is skipped and
 *   the walk continues. Unknown values are skipped the same way.
 *   Element inference (`inferFromElements`, on by default) is a safety net for
 *   unmarked content: `<a href>` / `[role=link]` read as `link`, and
 *   `<img>` / `<svg>` / `<picture>` / `[role=img]` read as `image`. A marker on
 *   the same element always overrides its inference, which is the escape hatch
 *   for an inline-SVG icon inside a text link: mark the `<svg>` `link`.
 *
 * DOM AND SELECTION BY INJECTION. No browser global is read at import time or
 * at resolve time: the target node arrives in the call and the selection
 * arrives as `selection` or from an injected `getSelection`. The module is
 * therefore drivable under Node against a lightweight shim, which is how its
 * unit tests run (NFR-10).
 *
 * The nodes it touches must expose only `nodeType`, `tagName`,
 * `getAttribute()` and a parent link (`parentElement` or `parentNode`); the
 * selection must expose only `isCollapsed` / `rangeCount` / `getRangeAt()`,
 * plus either range client rects or node containment.
 */

/** Live text selection at the press point — highest precedence (A-7). */
export const CONTEXT_SELECTION = 'selection';

/** Image origin. */
export const CONTEXT_IMAGE = 'image';

/** Hyperlink origin. */
export const CONTEXT_LINK = 'link';

/** Anything else on the page — the fallback. */
export const CONTEXT_PAGE = 'page';

/**
 * A-7: the one and only precedence order, highest first. The resolver reads
 * this array rather than hard-coding comparisons, so the assumption is stated
 * in exactly one place.
 *
 * @type {ReadonlyArray<string>}
 */
export const CONTEXT_PRECEDENCE = Object.freeze([
  CONTEXT_SELECTION,
  CONTEXT_IMAGE,
  CONTEXT_LINK,
  CONTEXT_PAGE,
]);

/** The four contexts FR-06 may return — the same set, same order. */
export const CONTEXTS = CONTEXT_PRECEDENCE;

/**
 * The values a *static* DOM marker may carry. `selection` is deliberately
 * absent: it is live state, never markup.
 *
 * @type {ReadonlyArray<string>}
 */
export const MARKER_CONTEXTS = Object.freeze([CONTEXT_IMAGE, CONTEXT_LINK, CONTEXT_PAGE]);

/**
 * Attribute names read as context markers, in priority order.
 *
 * @type {ReadonlyArray<string>}
 */
export const DEFAULT_MARKER_ATTRIBUTES = Object.freeze(['data-prism-context', 'data-context']);

/** Ancestors walked before the resolver gives up — a cycle / depth guard. */
export const DEFAULT_MAX_DEPTH = 256;

/** Resolved from the live selection. */
export const SOURCE_SELECTION = 'selection';

/** Resolved from an explicit marker attribute. */
export const SOURCE_MARKER = 'marker';

/** Resolved from element inference (`<a href>`, `<img>`, …). */
export const SOURCE_INFERRED = 'inferred';

/** Nothing matched; `page` by fallback. */
export const SOURCE_DEFAULT = 'default';

/** `Node.ELEMENT_NODE` — spelled out so no DOM global is needed. */
const ELEMENT_NODE = 1;

/**
 * @param {unknown} node any node-like object
 * @returns {boolean} whether it is an element node
 */
function isElement(node) {
  return node !== null && typeof node === 'object' && node.nodeType === ELEMENT_NODE;
}

/**
 * @param {unknown} node any node-like object
 * @returns {object | null} the node's parent, element or not
 */
function parentOf(node) {
  if (node === null || typeof node !== 'object') return null;
  if (isElement(node.parentElement)) return node.parentElement;
  const parent = node.parentNode;
  return parent !== null && typeof parent === 'object' ? parent : null;
}

/**
 * Climb to the nearest element, so a text-node event target (or any non-element
 * target) still resolves. Pointer events normally target elements, but
 * synthetic sources and shims are not obliged to.
 *
 * @param {unknown} node the event target
 * @param {number} maxDepth depth guard
 * @returns {object | null} the nearest element, or null
 */
function nearestElement(node, maxDepth) {
  let current = node;
  let depth = 0;
  while (current !== null && typeof current === 'object' && depth <= maxDepth) {
    if (isElement(current)) return current;
    current = parentOf(current);
    depth += 1;
  }
  return null;
}

/**
 * @param {object} element an element node
 * @param {string} name the attribute to read
 * @returns {string | null} the attribute value, or null when absent/unreadable
 */
function attribute(element, name) {
  if (typeof element.getAttribute !== 'function') return null;
  let value = null;
  try {
    value = element.getAttribute(name);
  } catch {
    return null;
  }
  return typeof value === 'string' ? value : null;
}

/**
 * @param {string | null} value a raw attribute value
 * @returns {string} trimmed, lower-cased, never null
 */
function normalize(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/**
 * Read one element's explicit context marker.
 *
 * @param {object} element an element node
 * @param {ReadonlyArray<string>} markerAttributes attribute names, in priority order
 * @returns {string | null} `image` / `link` / `page`, or null when the element
 *   carries no marker, or one whose value is not a static marker (`selection`,
 *   a typo, an empty string) — in which case the walk simply continues
 */
function readMarker(element, markerAttributes) {
  for (const name of markerAttributes) {
    const value = normalize(attribute(element, name));
    if (value !== '' && MARKER_CONTEXTS.includes(value)) return value;
  }
  return null;
}

/**
 * Infer a context from an unmarked element's own semantics — the safety net for
 * content that carries no FR-14 marker.
 *
 * @param {object} element an element node
 * @returns {string | null} `image`, `link`, or null
 */
function inferContext(element) {
  const tag = normalize(typeof element.tagName === 'string' ? element.tagName : '');
  const role = normalize(attribute(element, 'role'));

  if (tag === 'img' || tag === 'svg' || tag === 'picture' || role === 'img') return CONTEXT_IMAGE;
  if ((tag === 'a' || tag === 'area') && attribute(element, 'href') !== null) return CONTEXT_LINK;
  if (role === 'link') return CONTEXT_LINK;
  return null;
}

/**
 * @typedef {object} ContextCandidate
 * @property {string} context the context this ancestor votes for
 * @property {string} source `marker` or `inferred`
 * @property {number} depth 0 for the press target itself, 1 for its parent, …
 * @property {object} element the ancestor that carried it
 */

/**
 * Walk *up* from the press target, collecting every context vote on the
 * ancestor chain in nearest-first order (FR-06).
 *
 * The walk never stops early: precedence is decided across the whole chain, so
 * an `image` marker three levels up still beats a `link` marker one level up
 * (A-7). Nearest-first order is what breaks ties *within* one context.
 *
 * @param {unknown} target the event target
 * @param {{ markerAttributes: ReadonlyArray<string>, inferFromElements: boolean, maxDepth: number }} config
 * @returns {ContextCandidate[]} votes, nearest first
 */
function collectCandidates(target, config) {
  const { markerAttributes, inferFromElements, maxDepth } = config;
  /** @type {ContextCandidate[]} */
  const candidates = [];
  const seen = new Set();

  let element = nearestElement(target, maxDepth);
  let depth = 0;

  while (isElement(element) && depth <= maxDepth) {
    if (seen.has(element)) break; // a malformed tree must not spin forever
    seen.add(element);

    const marker = readMarker(element, markerAttributes);
    if (marker !== null) {
      candidates.push({ context: marker, source: SOURCE_MARKER, depth, element });
    } else if (inferFromElements) {
      const inferred = inferContext(element);
      if (inferred !== null) {
        candidates.push({ context: inferred, source: SOURCE_INFERRED, depth, element });
      }
    }

    const parent = parentOf(element);
    element = isElement(parent) ? parent : null;
    depth += 1;
  }

  return candidates;
}

/**
 * @param {unknown} source `{x, y}`, `{clientX, clientY}`, or nothing
 * @returns {{ x: number, y: number } | null} the press point in client px
 */
function toPoint(source) {
  if (source === null || typeof source !== 'object') return null;
  const x = Number.isFinite(source.x) ? source.x : source.clientX;
  const y = Number.isFinite(source.y) ? source.y : source.clientY;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

/**
 * @param {object} range a Range-like object
 * @returns {Array<{left: number, right: number, top: number, bottom: number}>} its client rects
 */
function readRects(range) {
  if (typeof range.getClientRects !== 'function') return [];
  let list = null;
  try {
    list = range.getClientRects();
  } catch {
    return [];
  }
  if (list === null || typeof list !== 'object' || !Number.isFinite(list.length)) return [];
  const rects = [];
  for (const rect of Array.from(list)) {
    if (
      rect !== null &&
      typeof rect === 'object' &&
      Number.isFinite(rect.left) &&
      Number.isFinite(rect.right) &&
      Number.isFinite(rect.top) &&
      Number.isFinite(rect.bottom)
    ) {
      rects.push(rect);
    }
  }
  return rects;
}

/**
 * @param {{left: number, right: number, top: number, bottom: number}} rect one client rect
 * @param {{x: number, y: number}} point the press point
 * @param {number} tolerancePx slack around the rect edges
 * @returns {boolean} whether the point falls in the rect
 */
function rectContains(rect, point, tolerancePx) {
  return (
    point.x >= rect.left - tolerancePx &&
    point.x <= rect.right + tolerancePx &&
    point.y >= rect.top - tolerancePx &&
    point.y <= rect.bottom + tolerancePx
  );
}

/**
 * @param {object} selection a Selection-like object
 * @returns {object[]} its non-collapsed ranges
 */
function readRanges(selection) {
  if (typeof selection.getRangeAt !== 'function') return [];
  const count = Number.isFinite(selection.rangeCount) ? selection.rangeCount : 0;
  const ranges = [];
  for (let i = 0; i < count; i += 1) {
    let range = null;
    try {
      range = selection.getRangeAt(i);
    } catch {
      range = null;
    }
    if (range !== null && typeof range === 'object' && range.collapsed !== true) ranges.push(range);
  }
  return ranges;
}

/**
 * @typedef {object} SelectionVerdict
 * @property {boolean} active whether a non-empty selection exists at all
 * @property {boolean} hit whether the press fell inside it
 * @property {string} reason how the verdict was reached, for the log
 */

/**
 * Decide whether this press starts *inside* the current selection — the FR-06
 * condition that makes `selection` the active context.
 *
 * Geometry wins when it is available: a selection's client rects are the
 * selected glyphs, so a press outside them is a press outside the selection,
 * even in the same paragraph. That is what keeps a selection elsewhere on the
 * page from hijacking an unrelated press. Node containment is the fallback for
 * hosts (and shims) that expose no rects.
 *
 * @param {unknown} selection a Selection-like object, or null
 * @param {unknown} target the event target node
 * @param {{x: number, y: number} | null} point the press point in client px
 * @param {number} tolerancePx slack around selection rects
 * @returns {SelectionVerdict} the verdict
 */
function evaluateSelection(selection, target, point, tolerancePx) {
  if (selection === null || typeof selection !== 'object') {
    return { active: false, hit: false, reason: 'no-selection' };
  }
  if (selection.isCollapsed === true) {
    return { active: false, hit: false, reason: 'collapsed' };
  }
  if (typeof selection.toString === 'function' && String(selection).length === 0) {
    return { active: false, hit: false, reason: 'empty' };
  }

  const ranges = readRanges(selection);
  if (ranges.length === 0) {
    return { active: false, hit: false, reason: 'no-range' };
  }

  if (point !== null) {
    let sawRect = false;
    for (const range of ranges) {
      for (const rect of readRects(range)) {
        sawRect = true;
        if (rectContains(rect, point, tolerancePx)) {
          return { active: true, hit: true, reason: 'point-in-selection-rect' };
        }
      }
    }
    if (sawRect) {
      return { active: true, hit: false, reason: 'point-outside-selection-rects' };
    }
  }

  const node = target !== null && typeof target === 'object' ? target : null;
  if (node !== null) {
    if (typeof selection.containsNode === 'function') {
      try {
        const contained = selection.containsNode(node, true) === true;
        return {
          active: true,
          hit: contained,
          reason: contained ? 'target-in-selection' : 'target-outside-selection',
        };
      } catch {
        // Some hosts throw on detached nodes; fall through to the ranges.
      }
    }
    let testable = false;
    for (const range of ranges) {
      if (typeof range.intersectsNode !== 'function') continue;
      testable = true;
      let intersects = false;
      try {
        intersects = range.intersectsNode(node) === true;
      } catch {
        intersects = false;
      }
      if (intersects) return { active: true, hit: true, reason: 'target-intersects-range' };
    }
    if (testable) return { active: true, hit: false, reason: 'target-outside-selection' };
  }

  // A selection exists but nothing here can say where the press landed. FR-06
  // returns exactly one context, and claiming `selection` on a guess would
  // break the "selection elsewhere" rule — so the DOM walk decides.
  return { active: true, hit: false, reason: 'not-testable' };
}

/**
 * Validate and default the resolver options.
 *
 * @param {object} options caller options
 * @returns {{
 *   markerAttributes: string[],
 *   inferFromElements: boolean,
 *   maxDepth: number,
 *   selectionTolerancePx: number,
 *   getSelection: (() => unknown) | null
 * }} the validated configuration
 */
function readConfig(options) {
  const {
    markerAttributes = DEFAULT_MARKER_ATTRIBUTES,
    inferFromElements = true,
    maxDepth = DEFAULT_MAX_DEPTH,
    selectionTolerancePx = 0,
    getSelection = null,
  } = options;

  if (markerAttributes === null || typeof markerAttributes !== 'object') {
    throw new TypeError('context-resolver: markerAttributes must be an array of strings');
  }
  const names = Array.from(markerAttributes);
  if (names.length === 0 || names.some((name) => typeof name !== 'string' || name.length === 0)) {
    throw new TypeError('context-resolver: markerAttributes must be non-empty attribute names');
  }
  if (typeof inferFromElements !== 'boolean') {
    throw new TypeError('context-resolver: inferFromElements must be a boolean');
  }
  if (!Number.isFinite(maxDepth) || maxDepth <= 0) {
    throw new TypeError(
      `context-resolver: maxDepth must be a positive finite number, got ${String(maxDepth)}`,
    );
  }
  if (!Number.isFinite(selectionTolerancePx) || selectionTolerancePx < 0) {
    throw new TypeError(
      `context-resolver: selectionTolerancePx must be a non-negative finite number, got ${String(selectionTolerancePx)}`,
    );
  }
  if (getSelection !== null && typeof getSelection !== 'function') {
    throw new TypeError('context-resolver: getSelection must be a function');
  }

  return {
    markerAttributes: names,
    inferFromElements,
    maxDepth,
    selectionTolerancePx,
    getSelection,
  };
}

/**
 * @typedef {object} ContextResolution
 * @property {string} context exactly one of selection / image / link / page
 * @property {string} source `selection`, `marker`, `inferred` or `default`
 * @property {object | null} element the ancestor that decided, when a DOM one did
 * @property {number} depth how far up the chain it was found; -1 when none
 * @property {SelectionVerdict} selection what the selection test concluded
 * @property {ContextCandidate[]} candidates every vote on the chain, nearest first
 */

/**
 * Resolve the active context, with the full evidence — FR-06, A-7.
 *
 * @param {object} [input] the press: an event-like `{ target, clientX, clientY }`,
 *   or `{ target, point, selection }`. `point` may be `{x, y}` or
 *   `{clientX, clientY}`.
 * @param {object} [options] `selection`, `getSelection`, `markerAttributes`,
 *   `inferFromElements`, `maxDepth`, `selectionTolerancePx`
 * @returns {ContextResolution} the resolution and how it was reached
 */
export function resolveContextDetail(input = {}, options = {}) {
  const press = input === null || typeof input !== 'object' ? {} : input;
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const config = readConfig(settings);

  const target = press.target ?? null;
  const point = toPoint(press.point ?? null) ?? toPoint(press);

  let selection = null;
  if (settings.selection !== undefined && settings.selection !== null) {
    selection = settings.selection;
  } else if (press.selection !== undefined && press.selection !== null) {
    selection = press.selection;
  } else if (config.getSelection !== null) {
    try {
      selection = config.getSelection() ?? null;
    } catch {
      selection = null;
    }
  }

  const verdict = evaluateSelection(selection, target, point, config.selectionTolerancePx);
  const candidates = collectCandidates(target, config);

  // A-7, in one loop: the precedence order decides, not the walk order.
  for (const context of CONTEXT_PRECEDENCE) {
    if (context === CONTEXT_SELECTION) {
      if (verdict.hit) {
        return {
          context: CONTEXT_SELECTION,
          source: SOURCE_SELECTION,
          element: null,
          depth: -1,
          selection: verdict,
          candidates,
        };
      }
      continue;
    }
    // Candidates are nearest-first, so the first match is also the nearest
    // marker of that context (FR-06's "nearest context marker").
    const winner = candidates.find((candidate) => candidate.context === context);
    if (winner !== undefined) {
      return {
        context: winner.context,
        source: winner.source,
        element: winner.element,
        depth: winner.depth,
        selection: verdict,
        candidates,
      };
    }
  }

  return {
    context: CONTEXT_PAGE,
    source: SOURCE_DEFAULT,
    element: null,
    depth: -1,
    selection: verdict,
    candidates,
  };
}

/**
 * Resolve the active context at a press — FR-06.
 *
 * @param {object} [input] the press (see `resolveContextDetail`)
 * @param {object} [options] resolver options (see `resolveContextDetail`)
 * @returns {string} exactly one of `selection`, `image`, `link`, `page`
 */
export function resolveContext(input = {}, options = {}) {
  return resolveContextDetail(input, options).context;
}

/**
 * Bind a resolver to its options once — the form the testbed wires into the
 * trigger controller's `getContext` hook in the browser:
 *
 *   const resolver = createContextResolver({ getSelection: () => window.getSelection() });
 *   resolver.resolve(pointerDownEvent);
 *
 * @param {object} [options] resolver options (see `resolveContextDetail`)
 * @returns {{
 *   resolve: (input?: object) => string,
 *   resolveDetail: (input?: object) => ContextResolution,
 *   markerAttributes: ReadonlyArray<string>,
 *   inferFromElements: boolean
 * }} the frozen resolver
 */
export function createContextResolver(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const config = readConfig(settings);
  const bound = { ...settings, ...config };

  return Object.freeze({
    resolve: (input = {}) => resolveContextDetail(input, bound).context,
    resolveDetail: (input = {}) => resolveContextDetail(input, bound),
    markerAttributes: Object.freeze(config.markerAttributes.slice()),
    inferFromElements: config.inferFromElements,
  });
}
