/**
 * PRISM extension demonstrator — the frame shield (W-T40; FR-21, FR-02).
 *
 * THE PROBLEM
 * -----------
 * W-T39 captures the pointer on `<html>` at a gesture-starting press, which
 * keeps a stroke whose moves and release go over a *same-process* frame. A
 * cross-site frame (an ad slot, an embedded player) is a separate renderer, and
 * the browser still routes the pointer events over it to that frame: the
 * stroke never arms, or its release never arrives, and the gesture is lost.
 *
 * THE FIX (lead-approved)
 * -----------------------
 * While a stroke is in progress, this document's frames take no pointer at
 * all. At the press — before the pointer can reach a frame — every `iframe`,
 * `frame`, `embed` and `object` in this document, and in its open shadow roots
 * within a bounded walk, gets `pointer-events: none !important` as an inline
 * style (so no site rule can outrank it). The stroke then hit-tests to this
 * document wherever it goes.
 *
 * Each element's previous inline `pointer-events` value and priority are
 * recorded and put back exactly when the shield is lowered — "none set"
 * included, and an element that had no `style` attribute at all gets none
 * back. A site that rewrote the property during the stroke keeps its own value:
 * only a property still holding the shield's `none !important` is restored.
 *
 * WHEN IT IS LOWERED
 * ------------------
 * The caller lowers it at the stroke's `pointerup` or `pointercancel`, and when
 * it stops listening (the host stopping, the context guard tearing it down).
 * While raised, the shield itself also listens for the other ways a stroke
 * ends without a release reaching this document, and lowers on each:
 *
 *   - `lostpointercapture` of the stroke's pointer on `<html>` (the capture
 *     W-T39 took was taken away);
 *   - the window's own `blur` (focus left the page; an element's blur is not
 *     this);
 *   - the document's `visibilitychange`;
 *   - a safety timeout, `FRAME_SHIELD_TIMEOUT_MS`, so a release that is never
 *     seen can never leave a page's frames dead.
 *
 * Those listeners exist only while the shield is up; an idle page carries
 * none of them. A press on a page with no frame raises nothing at all. Frames
 * added during the stroke are not shielded.
 *
 * FR-02 IS NOT TOUCHED
 * --------------------
 * No `contextmenu` listener, no `preventDefault()`, no `stopPropagation()`. A
 * <= 10 px right-click is shielded only between its press and its release and
 * is restored at that release, before the native menu that follows it.
 *
 * DOM BY INJECTION, and every DOM call is guarded: an element whose style
 * cannot be read or written is skipped, and nothing here ever throws into the
 * page's event dispatch.
 */

/** The elements that hold another document. */
export const FRAME_SELECTOR = 'iframe, frame, embed, object';

/** The property, value and priority the shield writes. */
export const SHIELD_PROPERTY = 'pointer-events';
export const SHIELD_VALUE = 'none';
export const SHIELD_PRIORITY = 'important';

/** How long the shield may stay up without a stroke end being seen, ms. */
export const FRAME_SHIELD_TIMEOUT_MS = 10000;

/**
 * How many elements one press may visit looking for open shadow roots. The
 * light DOM's frames are always found (one native `querySelectorAll`); the walk
 * into shadow trees stops here, so a huge page costs a bounded amount per press.
 */
export const FRAME_SCAN_LIMIT = 10000;

/** `NodeFilter.SHOW_ELEMENT`. */
const SHOW_ELEMENT = 1;

/**
 * @param {object} root a document or a shadow root
 * @param {string} selector a selector
 * @returns {object[]} what matched, or none if the root cannot be queried
 */
function queryAll(root, selector) {
  try {
    if (root === null || typeof root !== 'object' || typeof root.querySelectorAll !== 'function') return [];
    return Array.from(root.querySelectorAll(selector) ?? []);
  } catch {
    return [];
  }
}

/**
 * Every element under a root, lazily, so the walk can stop at its budget: a
 * TreeWalker where the document has one, otherwise `querySelectorAll('*')`.
 *
 * @param {object} doc the document
 * @param {object} root a document or a shadow root
 * @returns {Iterable<object>} the elements
 */
function* elementsUnder(doc, root) {
  let walker = null;
  try {
    walker = typeof doc.createTreeWalker === 'function' ? doc.createTreeWalker(root, SHOW_ELEMENT) : null;
  } catch {
    walker = null;
  }
  if (walker === null) {
    yield* queryAll(root, '*');
    return;
  }
  for (let node = walker.nextNode(); node !== null && node !== undefined; node = walker.nextNode()) yield node;
}

/**
 * The frames of one document: every `FRAME_SELECTOR` element in its light DOM,
 * then those in its open shadow roots, nested ones included, found by a walk
 * that visits at most `scanLimit` elements. A closed shadow root is not
 * reachable and is not looked into.
 *
 * @param {object} doc the document
 * @param {object} [options]
 * @param {number} [options.scanLimit=FRAME_SCAN_LIMIT] the shadow walk's budget
 * @returns {object[]} the frames, each once, light DOM first
 */
export function findFrames(doc, { scanLimit = FRAME_SCAN_LIMIT } = {}) {
  if (doc === null || typeof doc !== 'object') return [];
  const found = [];
  const seen = new Set();
  const collect = (root) => {
    for (const element of queryAll(root, FRAME_SELECTOR)) {
      if (seen.has(element)) continue;
      seen.add(element);
      found.push(element);
    }
  };
  collect(doc);

  let budget = Number.isFinite(scanLimit) && scanLimit > 0 ? scanLimit : 0;
  const roots = [doc];
  while (roots.length > 0 && budget > 0) {
    const root = roots.shift();
    for (const element of elementsUnder(doc, root)) {
      if (budget <= 0) break;
      budget -= 1;
      let shadow = null;
      try {
        shadow = element?.shadowRoot ?? null;
      } catch {
        shadow = null;
      }
      if (shadow === null || typeof shadow !== 'object') continue;
      collect(shadow);
      roots.push(shadow);
    }
  }
  return found;
}

/**
 * @param {object} element an element
 * @returns {object | null} its inline style, if it can be read and written
 */
function styleOf(element) {
  try {
    const style = element?.style ?? null;
    if (
      style === null ||
      typeof style !== 'object' ||
      typeof style.getPropertyValue !== 'function' ||
      typeof style.setProperty !== 'function' ||
      typeof style.removeProperty !== 'function'
    ) {
      return null;
    }
    return style;
  } catch {
    return null;
  }
}

/**
 * @param {object} style an inline style
 * @returns {string} the priority of its `pointer-events`, or ''
 */
function priorityOf(style) {
  return typeof style.getPropertyPriority === 'function' ? String(style.getPropertyPriority(SHIELD_PROPERTY) ?? '') : '';
}

/**
 * Create the shield for one document.
 *
 * @param {object} options
 * @param {object} options.doc the document whose frames are shielded
 * @param {object} [options.win] the window (default `doc.defaultView`); its
 *   `blur` lowers the shield
 * @param {() => object | null} [options.getRoot] reads `<html>` — the element
 *   whose `lostpointercapture` lowers the shield (default `doc.documentElement`)
 * @param {(fn: Function, ms: number) => unknown} [options.setTimer] the safety
 *   timer (default the window's `setTimeout`; none, and there is no timer)
 * @param {(handle: unknown) => void} [options.clearTimer] its cancel
 * @param {number} [options.timeoutMs=FRAME_SHIELD_TIMEOUT_MS] the safety timeout
 * @param {number} [options.scanLimit=FRAME_SCAN_LIMIT] the shadow walk's budget
 * @returns {object} the frozen shield
 */
export function createFrameShield({
  doc,
  win,
  getRoot,
  setTimer,
  clearTimer,
  timeoutMs = FRAME_SHIELD_TIMEOUT_MS,
  scanLimit = FRAME_SCAN_LIMIT,
} = {}) {
  if (doc === null || typeof doc !== 'object') {
    throw new TypeError('createFrameShield: a document is required');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError('createFrameShield: timeoutMs must be a positive finite number');
  }
  const view = win ?? doc.defaultView ?? null;
  const root = typeof getRoot === 'function' ? getRoot : () => doc.documentElement ?? null;
  const startTimer =
    typeof setTimer === 'function'
      ? setTimer
      : typeof view?.setTimeout === 'function'
        ? (fn, ms) => view.setTimeout(fn, ms)
        : null;
  const stopTimer =
    typeof clearTimer === 'function'
      ? clearTimer
      : typeof view?.clearTimeout === 'function'
        ? (handle) => view.clearTimeout(handle)
        : () => {};

  /** @type {{element: object, value: string, priority: string, hadStyle: boolean}[]} */
  let saved = [];
  /** @type {unknown} the stroke's pointer while the shield is up */
  let pointer = null;
  let raised = false;
  let timer = null;
  let listening = false;

  /** @param {object} event a lostpointercapture @returns {void} */
  function onLostCapture(event) {
    if (event?.pointerId !== pointer) return;
    // Only the capture on <html> — a page element losing its own is not ours.
    const target = event?.target ?? null;
    if (target !== null && target !== root()) return;
    lower();
  }

  /** @param {object} event a blur @returns {void} */
  function onBlur(event) {
    // The window's own blur only; a focused element's blur also reaches it.
    const target = event?.target ?? null;
    if (target !== null && target !== view) return;
    lower();
  }

  /** @returns {void} */
  function onHidden() {
    lower();
  }

  /**
   * @param {object} target an event target
   * @param {string} type an event type
   * @param {Function} fn a listener
   * @param {boolean} capture the phase
   * @param {boolean} adding add or remove
   * @returns {void}
   */
  function toggle(target, type, fn, capture, adding) {
    if (target === null || typeof target !== 'object') return;
    const method = adding ? target.addEventListener : target.removeEventListener;
    if (typeof method !== 'function') return;
    try {
      method.call(target, type, fn, capture ? { capture: true } : false);
    } catch {
      // A target that refuses a listener leaves the other end paths.
    }
  }

  /** @param {boolean} adding whether the end listeners go on or off @returns {void} */
  function setListening(adding) {
    if (adding === listening) return;
    toggle(doc, 'lostpointercapture', onLostCapture, true, adding);
    toggle(doc, 'visibilitychange', onHidden, false, adding);
    toggle(view, 'blur', onBlur, false, adding);
    listening = adding;
  }

  /**
   * Put every shielded frame back as it was.
   *
   * @returns {number} how many were restored
   */
  function lower() {
    if (timer !== null) {
      try {
        stopTimer(timer);
      } catch {
        // It fires into a lowered shield, which does nothing.
      }
      timer = null;
    }
    setListening(false);
    const entries = saved;
    saved = [];
    pointer = null;
    raised = false;
    let restored = 0;
    for (const entry of entries) {
      const style = styleOf(entry.element);
      if (style === null) continue;
      try {
        // A site that rewrote it during the stroke keeps what it wrote.
        if (style.getPropertyValue(SHIELD_PROPERTY) !== SHIELD_VALUE || priorityOf(style) !== SHIELD_PRIORITY) {
          continue;
        }
        if (entry.value === '') {
          style.removeProperty(SHIELD_PROPERTY);
          if (
            !entry.hadStyle &&
            String(style.cssText ?? '') === '' &&
            typeof entry.element.removeAttribute === 'function'
          ) {
            entry.element.removeAttribute('style');
          }
        } else {
          style.setProperty(SHIELD_PROPERTY, entry.value, entry.priority);
        }
        restored += 1;
      } catch {
        // That element is gone or locked; the others are still put back.
      }
    }
    return restored;
  }

  /**
   * Shield this document's frames for one stroke. A shield already up (a
   * release never seen) is lowered first, so what is recorded is always the
   * site's own value, never the shield's.
   *
   * @param {unknown} pointerId the stroke's pointer
   * @returns {number} how many frames were shielded
   */
  function raise(pointerId) {
    if (raised) lower();
    const entries = [];
    for (const element of findFrames(doc, { scanLimit })) {
      const style = styleOf(element);
      if (style === null) continue;
      try {
        const value = String(style.getPropertyValue(SHIELD_PROPERTY) ?? '');
        const priority = priorityOf(style);
        const hadStyle = typeof element.hasAttribute === 'function' ? element.hasAttribute('style') === true : true;
        style.setProperty(SHIELD_PROPERTY, SHIELD_VALUE, SHIELD_PRIORITY);
        entries.push({ element, value, priority, hadStyle });
      } catch {
        // Not shielded, so nothing to put back.
      }
    }
    if (entries.length === 0) return 0;
    saved = entries;
    pointer = pointerId;
    raised = true;
    setListening(true);
    if (startTimer !== null) {
      try {
        timer = startTimer(() => {
          timer = null;
          lower();
        }, timeoutMs);
      } catch {
        timer = null;
      }
    }
    return entries.length;
  }

  return Object.freeze({
    raise,
    lower,
    /** @returns {boolean} whether any frame is shielded now */
    isRaised: () => raised,
    /** @returns {unknown} the pointer of the stroke being shielded, or null */
    getPointerId: () => pointer,
    /** @returns {number} how many frames are shielded now */
    count: () => saved.length,
  });
}
