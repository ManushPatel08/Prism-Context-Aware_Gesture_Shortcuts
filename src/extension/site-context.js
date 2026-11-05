/**
 * PRISM extension demonstrator — what a press on a live site really landed on
 * (W-T33; FR-06 with A-7, W-T28).
 *
 * The context resolver (`src/engine/context-resolver.js`) walks *up* from the
 * event target through light-DOM parents, which is exactly right for the
 * study's own page. Live sites break that walk in three ways, and each has a
 * small extension-side answer here. The resolver itself is not touched.
 *
 *   1. SHADOW DOM. A listener on the window sees `event.target` retargeted to
 *      the outermost shadow host, so a link inside a web component looks like
 *      a plain custom element. `composedPath()` still lists the real nodes of
 *      every *open* shadow root, nearest first. The press is resolved against
 *      the deepest of them, and when the resolver still answers `page`, the
 *      whole composed path is scanned for the nearest `<img>` (-> image) or
 *      `<a href>` with a usable address (-> link). A-7 holds: an image on the
 *      path beats a link on it, and W-T28's rule holds: an anchor with no
 *      usable address is not a link.
 *   2. IMAGES UNDER OVERLAYS. Galleries, shops and social feeds lay a
 *      transparent element over the picture, so the press target is an empty
 *      `div`. When the result is still `page`, the target has no text of its
 *      own and is not a form control, `elementsFromPoint` is asked for an
 *      `<img>` with a usable source whose rect holds the press point. Text
 *      laid over an image stays `page`: its own text is what the user sees.
 *   3. TEXT-FIELD SELECTIONS. A selection inside an `<input>` or `<textarea>`
 *      is not in `window.getSelection()` on Chrome, so the resolver cannot see
 *      it. A press on a field whose `selectionStart < selectionEnd` is the
 *      selection context, and the selected substring is read once, at the
 *      press, as the text the selection commands act on.
 *      A PASSWORD FIELD NEVER COUNTS: a press on one is the page, and its
 *      value is never read — not for the check, not for the text.
 *
 * Every function is pure over what it is given: the event, the path, the
 * document. Nothing here installs a listener, writes to the page or calls
 * `preventDefault()` (FR-02 stays the trigger controller's alone).
 */

import {
  CONTEXT_IMAGE,
  CONTEXT_LINK,
  CONTEXT_PAGE,
  CONTEXT_SELECTION,
  SOURCE_DEFAULT,
  SOURCE_INFERRED,
  SOURCE_SELECTION,
} from '../engine/context-resolver.js';
import { classifyHref, isUsableAddress } from './commands-bridge.js';

/** `resolution.site.rule` when the composed-path scan decided. */
export const SITE_RULE_PATH = 'composed-path';

/** `resolution.site.rule` when an image under an overlay decided. */
export const SITE_RULE_OVERLAY = 'overlay';

/** `resolution.site.rule` when a text field's own selection decided. */
export const SITE_RULE_FIELD = 'text-field';

/** `resolution.site.rule` when the press was on a password field. */
export const SITE_RULE_PASSWORD = 'password';

/** Image addresses the image commands can act on (W-T20 handles data: and blob:). */
export const IMAGE_SOURCE_SCHEMES = Object.freeze(['http:', 'https:', 'data:', 'blob:']);

/** Elements whose own surface is a control, never a picture behind glass. */
export const FORM_CONTROL_TAGS = Object.freeze(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'OPTION']);

/** The two text-field tags whose own selection is FR-06's selection. */
const TEXT_FIELD_TAGS = Object.freeze(['INPUT', 'TEXTAREA']);

/** How far the fallback path walk climbs before giving up. */
const MAX_PATH_LENGTH = 256;

/** DOM node types used here. */
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const FRAGMENT_NODE = 11;

/**
 * @param {unknown} node anything
 * @returns {boolean} whether it is an element
 */
function isElement(node) {
  return node !== null && typeof node === 'object' && node.nodeType === ELEMENT_NODE;
}

/**
 * @param {unknown} node anything
 * @returns {string} its tag name, upper case, or ''
 */
function tagOf(node) {
  return isElement(node) && typeof node.tagName === 'string' ? node.tagName.toUpperCase() : '';
}

/**
 * @param {object} element an element
 * @param {string} name an attribute
 * @returns {string | null} its value, or null when absent or unreadable
 */
function attributeOf(element, name) {
  if (!isElement(element) || typeof element.getAttribute !== 'function') return null;
  try {
    const value = element.getAttribute(name);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/**
 * @param {unknown} node a node, possibly a text node
 * @returns {object | null} it when it is an element, else its parent element
 */
function elementOf(node) {
  if (isElement(node)) return node;
  if (node === null || typeof node !== 'object') return null;
  const parent = node.parentElement ?? node.parentNode ?? null;
  return isElement(parent) ? parent : null;
}

/**
 * The event's composed path, nearest first. A browser's `composedPath()`
 * crosses every open shadow boundary; where it is missing or empty (a shim, a
 * synthetic event) the path is rebuilt from the target by `parentNode`,
 * stepping from a shadow root to its host as the browser does.
 *
 * @param {object | null} event a pointer event
 * @returns {object[]} the nodes, nearest first; empty when there is no target
 */
export function composedPathOf(event) {
  if (event === null || typeof event !== 'object') return [];
  if (typeof event.composedPath === 'function') {
    try {
      const path = event.composedPath();
      if (Array.isArray(path) && path.length > 0) return path;
    } catch {
      // Fall through to the parent walk.
    }
  }
  const path = [];
  let node = event.target ?? null;
  while (node !== null && typeof node === 'object' && path.length < MAX_PATH_LENGTH) {
    if (path.includes(node)) break;
    path.push(node);
    const parent = node.parentNode ?? null;
    if (parent !== null && typeof parent === 'object') {
      node = parent;
    } else if (node.nodeType === FRAGMENT_NODE && node.host !== undefined) {
      node = node.host ?? null;
    } else {
      node = null;
    }
  }
  return path;
}

/**
 * The real element the press landed on: the head of the composed path (inside
 * an open shadow root, where `event.target` names only the host), else the
 * event's own target.
 *
 * @param {object | null} event a pointer event
 * @param {object[]} [path] its composed path
 * @returns {object | null} the deepest node pressed
 */
export function deepTargetOf(event, path = composedPathOf(event)) {
  const head = Array.isArray(path) ? path[0] : undefined;
  if (head !== null && typeof head === 'object' && (head.nodeType === ELEMENT_NODE || head.nodeType === TEXT_NODE)) {
    return head;
  }
  return event?.target ?? null;
}

/**
 * The text field the press landed on, if any: the nearest `<input>` or
 * `<textarea>` at the head of the composed path (fields have no element
 * children, so it can only be the deepest element pressed).
 *
 * @param {object[]} path the composed path
 * @param {object | null} [deepTarget] the deepest node pressed
 * @returns {object | null} the field, or null
 */
export function textFieldOf(path, deepTarget = null) {
  const first = elementOf(deepTarget) ?? (Array.isArray(path) ? path.find(isElement) : null) ?? null;
  return TEXT_FIELD_TAGS.includes(tagOf(first)) ? first : null;
}

/**
 * Whether a field is a password input. Read from the `type` property (which a
 * browser always reflects) or the attribute; the value is never touched.
 *
 * @param {object | null} element a field
 * @returns {boolean} whether it is `<input type="password">`
 */
export function isPasswordField(element) {
  if (tagOf(element) !== 'INPUT') return false;
  let type = '';
  try {
    type = typeof element.type === 'string' && element.type !== '' ? element.type : attributeOf(element, 'type') ?? '';
  } catch {
    type = attributeOf(element, 'type') ?? '';
  }
  return type.trim().toLowerCase() === 'password';
}

/**
 * The field's own selected substring. `selectionStart`/`selectionEnd` are
 * read in a try (an `email` or `number` input throws or answers null); only
 * when `start < end` is the value read. A password field answers null without
 * any of it being read.
 *
 * @param {object | null} element an `<input>` or `<textarea>`
 * @returns {{element: object, start: number, end: number, text: string} | null}
 *   the selection, or null when there is none to act on
 */
export function fieldSelectionOf(element) {
  if (!TEXT_FIELD_TAGS.includes(tagOf(element))) return null;
  if (isPasswordField(element)) return null;
  let start;
  let end;
  try {
    start = element.selectionStart;
    end = element.selectionEnd;
  } catch {
    return null;
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start >= end) return null;
  let value;
  try {
    value = element.value;
  } catch {
    return null;
  }
  if (typeof value !== 'string') return null;
  const text = value.slice(start, end);
  if (text.trim() === '') return null;
  return { element, start, end, text };
}

/**
 * Whether an `<img>` has a source the image commands can act on. `<img
 * src="">` reflects the page's own URL in `.src`, so the attribute, not the
 * property, decides an empty source (as W-T28's `hasImageSource` does).
 *
 * @param {object | null} element an element
 * @returns {boolean} whether it is an `<img>` with a usable source
 */
export function hasUsableImageSource(element) {
  if (tagOf(element) !== 'IMG') return false;
  const current = typeof element.currentSrc === 'string' ? element.currentSrc.trim() : '';
  const raw = (attributeOf(element, 'src') ?? '').trim();
  let source = current;
  if (source === '' && raw !== '') {
    source = typeof element.src === 'string' && element.src.trim() !== '' ? element.src.trim() : raw;
  }
  if (source === '') return false;
  const base = element.ownerDocument?.baseURI;
  try {
    const parsed = new URL(source, typeof base === 'string' && base !== '' ? base : undefined);
    return IMAGE_SOURCE_SCHEMES.includes(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * @param {object} element an element
 * @returns {boolean} whether it is an anchor carrying a usable address (W-T28)
 */
function hasUsableHref(element) {
  if (tagOf(element) !== 'A') return false;
  const raw = attributeOf(element, 'href');
  if (raw === null) return false;
  const resolved = typeof element.href === 'string' ? element.href : null;
  const base = element.ownerDocument?.baseURI;
  return isUsableAddress(classifyHref(raw, resolved, typeof base === 'string' && base !== '' ? base : undefined));
}

/**
 * Scan the whole composed path for what the resolver's light-DOM walk could
 * not reach. Nearest first within a context; across contexts A-7 decides, so
 * an `<img>` anywhere on the path beats an `<a href>` on it.
 *
 * @param {object[]} path the composed path
 * @returns {{context: string, element: object} | null} the find, or null
 */
export function scanComposedPath(path) {
  if (!Array.isArray(path)) return null;
  let image = null;
  let link = null;
  for (const node of path) {
    if (!isElement(node)) continue;
    if (image === null && hasUsableImageSource(node)) image = node;
    if (link === null && hasUsableHref(node)) link = node;
  }
  if (image !== null) return { context: CONTEXT_IMAGE, element: image };
  if (link !== null) return { context: CONTEXT_LINK, element: link };
  return null;
}

/**
 * Whether an element shows text of its own — a direct, non-blank text child.
 * Without `childNodes` (a shim) any text content counts, which errs towards
 * leaving the press as the page.
 *
 * @param {object | null} element an element
 * @returns {boolean} whether it has its own text
 */
export function hasOwnText(element) {
  if (!isElement(element)) return false;
  const nodes = element.childNodes;
  if (nodes !== null && typeof nodes === 'object' && typeof nodes.length === 'number') {
    for (const node of Array.from(nodes)) {
      if (node?.nodeType === TEXT_NODE && String(node.nodeValue ?? node.textContent ?? '').trim() !== '') {
        return true;
      }
    }
    return false;
  }
  return typeof element.textContent === 'string' && element.textContent.trim() !== '';
}

/**
 * @param {object | null} element an element
 * @returns {boolean} whether it is a form control
 */
export function isFormControl(element) {
  return FORM_CONTROL_TAGS.includes(tagOf(element));
}

/**
 * @param {object} rect a client rect
 * @param {{x: number, y: number}} point a client point
 * @returns {boolean} whether the rect has area and holds the point
 */
function rectHolds(rect, point) {
  if (rect === null || typeof rect !== 'object') return false;
  const { left, top, width, height } = rect;
  if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return false;
  return point.x >= left && point.x <= left + width && point.y >= top && point.y <= top + height;
}

/**
 * The topmost `<img>` with a usable source under a client point whose own
 * rect holds that point, by `document.elementsFromPoint`.
 *
 * @param {object | null} doc the document
 * @param {{x: number, y: number} | null} point the press point
 * @returns {object | null} the image, or null
 */
export function imageUnderPoint(doc, point) {
  if (point === null || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
  if (doc === null || typeof doc?.elementsFromPoint !== 'function') return null;
  let stack;
  try {
    stack = doc.elementsFromPoint(point.x, point.y);
  } catch {
    return null;
  }
  for (const element of Array.from(stack ?? [])) {
    if (!hasUsableImageSource(element)) continue;
    let rect = null;
    try {
      rect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : null;
    } catch {
      rect = null;
    }
    if (rectHolds(rect, point)) return element;
  }
  return null;
}

/**
 * @param {object | null} event a pointer event
 * @returns {{x: number, y: number} | null} its client point
 */
function pointOf(event) {
  const x = event?.clientX;
  const y = event?.clientY;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/**
 * A resolution this module decided, in the resolver's own shape, so the host,
 * the guide and the log read it like any other.
 *
 * @param {object | null} base the resolution it replaces, if any
 * @param {object} fields `context`, `source`, `element`, `rule`, and optional `selection`
 * @returns {object} the resolution, carrying `site: { rule, element }`
 */
function decided(base, { context, source, element, rule, selection }) {
  return {
    ...(base ?? {}),
    context,
    source,
    element: context === CONTEXT_PAGE ? null : element,
    depth: -1,
    selection: selection ?? base?.selection ?? { active: false, hit: false, reason: 'not-read' },
    candidates: Array.isArray(base?.candidates) ? base.candidates : [],
    site: Object.freeze({ rule, element }),
  };
}

/**
 * Resolve one press on a live site: text field first (selection outranks
 * everything, and a password field is the page outright), then the resolver
 * against the deepest node pressed, then — only while the answer is `page` —
 * the composed-path scan and the overlay check.
 *
 * @param {object} options
 * @param {object} options.event the pointerdown event
 * @param {(press: object) => object} options.resolve the resolver (with W-T28's
 *   refinement), given an event-like `{ target, clientX, clientY }`
 * @param {object | null} [options.doc] the document, for `elementsFromPoint`
 * @returns {{resolution: object, target: object | null, selectionText: string | null}}
 *   the resolution the stroke latches, the element its command acts on, and
 *   the text field's selected substring when that is what decided
 */
export function resolveSitePress({ event, resolve, doc = null }) {
  const path = composedPathOf(event);
  const deep = deepTargetOf(event, path);
  const point = pointOf(event);

  const field = textFieldOf(path, deep);
  if (field !== null && isPasswordField(field)) {
    return {
      resolution: decided(null, {
        context: CONTEXT_PAGE,
        source: SOURCE_DEFAULT,
        element: field,
        rule: SITE_RULE_PASSWORD,
        selection: { active: false, hit: false, reason: 'password-field' },
      }),
      target: field,
      selectionText: null,
    };
  }
  const fieldSelection = field === null ? null : fieldSelectionOf(field);
  if (fieldSelection !== null) {
    return {
      resolution: decided(null, {
        context: CONTEXT_SELECTION,
        source: SOURCE_SELECTION,
        element: field,
        rule: SITE_RULE_FIELD,
        selection: { active: true, hit: true, reason: 'text-field-selection' },
      }),
      target: field,
      selectionText: fieldSelection.text,
    };
  }

  const press = {
    target: deep,
    clientX: point === null ? undefined : point.x,
    clientY: point === null ? undefined : point.y,
  };
  const resolution = resolve(press);
  if (resolution?.context !== CONTEXT_PAGE) {
    return { resolution, target: deep, selectionText: null };
  }

  const found = scanComposedPath(path);
  if (found !== null) {
    return {
      resolution: decided(resolution, {
        context: found.context,
        source: SOURCE_INFERRED,
        element: found.element,
        rule: SITE_RULE_PATH,
      }),
      target: found.element,
      selectionText: null,
    };
  }

  const pressed = elementOf(deep);
  if (pressed !== null && !hasOwnText(pressed) && !isFormControl(pressed)) {
    const image = imageUnderPoint(doc, point);
    if (image !== null) {
      return {
        resolution: decided(resolution, {
          context: CONTEXT_IMAGE,
          source: SOURCE_INFERRED,
          element: image,
          rule: SITE_RULE_OVERLAY,
        }),
        target: image,
        selectionText: null,
      };
    }
  }
  return { resolution, target: deep, selectionText: null };
}
