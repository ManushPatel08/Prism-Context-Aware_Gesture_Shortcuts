/**
 * PRISM trigger controller — SRS §3.1 FR-01, FR-02, FR-03 (with A-8).
 *
 * Owns the browser-facing half of the engine: it watches secondary-button
 * pointer activity on an injected DOM surface, arms capture once the pointer
 * has travelled more than the gate distance (FR-01), gates the native context
 * menu on that same distance (FR-02), and harvests every coalesced pointer
 * sample of the stroke (FR-03), handing them on one at a time.
 *
 * It deliberately knows nothing about tokens, tries or commands: it reports
 * press / sample / arm / release / cancel through callbacks, and `engine.js`
 * wires those to the tokenizer and the trie. That split is what keeps the
 * recognition half pure and DOM-free (NFR-10).
 *
 * DOM BY INJECTION. Every DOM object this module touches arrives through
 * `target` and `contextMenuTarget`; no global `window` or `document` is read,
 * and the clock is injectable. The controller is therefore constructible and
 * drivable under Node with a synthetic event source, which is how the unit
 * tests and the replay harness use it.
 *
 * STATES: `idle` -> `pending` (secondary button down, gate not yet crossed) ->
 * `capturing` (armed) -> `idle` (release or cancel). The state and a structured
 * event log are both inspectable, so the Node tests and the browser
 * verification page can assert on the same evidence.
 *
 * Coordinates are CSS pixels read from `clientX` / `clientY`; y grows downward,
 * matching the tokenizer's convention.
 */

/**
 * Default context-menu / arming gate, in CSS pixels.
 *
 * SRS A-1: 10 px is a starting value that may be tuned during piloting, so it
 * is a factory parameter and never a literal at the comparison site. Phase 1
 * piloting held it: 20/20 armed, 0 false arms, 0 accidental menus
 * (docs/pipeline/PILOT-RESULTS.md).
 */
export const DEFAULT_MOVE_THRESHOLD_PX = 10;

/** `PointerEvent.button` value of the secondary (right) button. */
export const SECONDARY_BUTTON = 2;

/** `PointerEvent.buttons` bit of the secondary (right) button. */
export const SECONDARY_BUTTONS_BIT = 2;

/** No press is being tracked. */
export const STATE_IDLE = 'idle';

/** Secondary button is down but the gate has not been crossed yet. */
export const STATE_PENDING = 'pending';

/** Armed: the gate was crossed during this press; a stroke is being captured. */
export const STATE_CAPTURING = 'capturing';

/** The three inspectable states, in lifecycle order. */
export const STATES = Object.freeze([STATE_IDLE, STATE_PENDING, STATE_CAPTURING]);

/** How many log entries are kept before the oldest are dropped. */
export const DEFAULT_LOG_LIMIT = 5000;

/**
 * Monotonic-ish clock, injectable everywhere so tests can be deterministic.
 * Reads `performance` through `globalThis` only, so the module still loads in
 * Node, where `window` does not exist.
 *
 * @returns {number} milliseconds
 */
export function defaultNow() {
  const perf = globalThis.performance;
  if (perf && typeof perf.now === 'function') return perf.now();
  return Date.now();
}

/**
 * @typedef {object} LogEntry
 * @property {number} seq monotonically increasing entry number
 * @property {number} t timestamp from the injected clock, in ms
 * @property {string} type entry kind, e.g. `press`, `arm`, `contextmenu`
 */

/**
 * Create the structured event log shared by the controller and the engine.
 *
 * Entries are frozen plain objects, so a reader can never corrupt the record.
 * `seq`, `t` and `type` are reserved and always win over caller fields.
 *
 * @param {{ limit?: number, now?: () => number }} [options]
 * @returns {{
 *   record: (type: string, fields?: Record<string, unknown>) => LogEntry,
 *   entries: () => LogEntry[],
 *   byType: (type: string) => LogEntry[],
 *   last: (type: string) => (LogEntry | null),
 *   count: (type?: string) => number,
 *   clear: () => void,
 *   dropped: () => number,
 *   limit: number
 * }} the log
 */
export function createEventLog({ limit = DEFAULT_LOG_LIMIT, now = defaultNow } = {}) {
  if (!Number.isFinite(limit) || limit <= 0) {
    throw new TypeError(
      `createEventLog: limit must be a positive finite number, got ${String(limit)}`,
    );
  }
  if (typeof now !== 'function') {
    throw new TypeError('createEventLog: now must be a function');
  }

  /** @type {LogEntry[]} */
  const entries = [];
  let nextSeq = 0;
  let dropped = 0;

  return Object.freeze({
    record(type, fields = {}) {
      if (typeof type !== 'string' || type.length === 0) {
        throw new TypeError('log.record: type must be a non-empty string');
      }
      const entry = Object.freeze({ ...fields, seq: nextSeq, t: now(), type });
      nextSeq += 1;
      entries.push(entry);
      if (entries.length > limit) {
        entries.shift();
        dropped += 1;
      }
      return entry;
    },
    entries: () => entries.slice(),
    byType: (type) => entries.filter((entry) => entry.type === type),
    last: (type) => {
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        if (entries[i].type === type) return entries[i];
      }
      return null;
    },
    count: (type) =>
      type === undefined ? entries.length : entries.filter((entry) => entry.type === type).length,
    clear: () => {
      entries.length = 0;
      dropped = 0;
    },
    dropped: () => dropped,
    limit,
  });
}

/**
 * @param {unknown} candidate the injected DOM surface
 * @param {string} name the option name, for the error message
 * @returns {{ addEventListener: Function, removeEventListener: Function }}
 */
function requireEventTarget(candidate, name) {
  if (
    candidate === null ||
    typeof candidate !== 'object' ||
    typeof candidate.addEventListener !== 'function' ||
    typeof candidate.removeEventListener !== 'function'
  ) {
    throw new TypeError(
      `createTriggerController: ${name} must expose addEventListener and removeEventListener`,
    );
  }
  return candidate;
}

/**
 * Read one pointer-ish object's client coordinates.
 *
 * @param {{ clientX?: number, clientY?: number, timeStamp?: number }} source
 * @param {number} fallbackTime timestamp to use when the source carries none
 * @returns {{ x: number, y: number, t: number } | null} a frozen sample, or
 *   null when the coordinates are not finite numbers
 */
function toSample(source, fallbackTime) {
  if (source === null || typeof source !== 'object') return null;
  const { clientX, clientY } = source;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  const t = Number.isFinite(source.timeStamp) ? source.timeStamp : fallbackTime;
  return Object.freeze({ x: clientX, y: clientY, t });
}

/**
 * @param {object} event a pointer event
 * @param {number} fallbackTime timestamp for a sample without one
 * @returns {{x: number, y: number, t: number}[]} the event's own point, if usable
 */
function rawOnly(event, fallbackTime) {
  const sample = toSample(event, fallbackTime);
  return sample === null ? [] : [sample];
}

/**
 * Harvest the samples carried by one pointer event — FR-03.
 *
 * Every pointer event is asked for `getCoalescedEvents()`, because pointer
 * events are throttled to the display refresh and a fast stroke hides whole
 * segments inside one dispatched event. The returned list already contains the
 * dispatched event itself, so the raw event is *not* added on top of it: that
 * would double-count and break FR-03's count-equality check.
 *
 * A-8: where the method is absent (or throws, or returns nothing — which is
 * normal for `pointerdown` / `pointerup`, whose coalesced list is empty), the
 * raw event is used instead and the fallback is reported, so the limitation is
 * logged rather than silently absorbed.
 *
 * @param {object} event the pointer event
 * @param {number} fallbackTime timestamp for samples without one
 * @returns {{
 *   samples: {x: number, y: number, t: number}[],
 *   available: boolean,
 *   fallbackReason: string | null
 * }} the harvested samples and how they were obtained
 */
function readSamples(event, fallbackTime) {
  const method = event.getCoalescedEvents;
  if (typeof method !== 'function') {
    return {
      samples: rawOnly(event, fallbackTime),
      available: false,
      fallbackReason: 'method-absent',
    };
  }

  let list = null;
  try {
    list = method.call(event);
  } catch (error) {
    return {
      samples: rawOnly(event, fallbackTime),
      available: true,
      fallbackReason: `threw:${error && error.name ? error.name : 'Error'}`,
    };
  }

  const harvested = [];
  if (list && typeof list.length === 'number') {
    for (const coalesced of list) {
      const sample = toSample(coalesced, fallbackTime);
      if (sample !== null) harvested.push(sample);
    }
  }
  if (harvested.length === 0) {
    return { samples: rawOnly(event, fallbackTime), available: true, fallbackReason: 'empty-list' };
  }
  return { samples: harvested, available: true, fallbackReason: null };
}

/**
 * Create a trigger controller over an injected DOM surface.
 *
 * @param {object} options
 * @param {object} options.target element-like source of pointer events; must
 *   expose addEventListener / removeEventListener. `setPointerCapture` and
 *   `releasePointerCapture` are used when present and ignored when not.
 * @param {object} [options.contextMenuTarget=target] where the `contextmenu`
 *   listener is installed — normally the document, so the gate applies
 *   page-wide (FR-02)
 * @param {number} [options.moveThresholdPx=DEFAULT_MOVE_THRESHOLD_PX] the gate,
 *   in CSS px; arming and menu suppression both require displacement *greater
 *   than* this (SRS A-1)
 * @param {boolean} [options.usePointerCapture=true] capture the pointer on arm
 *   so a stroke that leaves the target still reports
 * @param {ReturnType<typeof createEventLog>} [options.log] shared log; a
 *   private one is created when omitted
 * @param {() => number} [options.now=defaultNow] injectable clock
 * @param {() => (string | null)} [options.getContext] supplies the active
 *   context at press time. Phase 2: the context is *passed in*, never resolved
 *   from the DOM — DOM resolution is FR-06, Phase 3.
 * @param {(detail: object) => void} [options.onPress] secondary button down
 * @param {(sample: {x: number, y: number, t: number}, detail: object) => void} [options.onSample]
 *   one captured path point, in capture order (FR-03)
 * @param {(detail: object) => void} [options.onArm] gate crossed (FR-01)
 * @param {(detail: object) => void} [options.onRelease] secondary button up;
 *   the only place a command may be committed (FR-09)
 * @param {(detail: object) => void} [options.onCancel] stroke abandoned
 * @param {(detail: object) => void} [options.onContextMenu] menu-gate decision
 * @param {(detail: object) => void} [options.onStateChange] state transition
 * @returns {object} the frozen controller
 */
export function createTriggerController(options = {}) {
  const {
    target,
    contextMenuTarget = target,
    moveThresholdPx = DEFAULT_MOVE_THRESHOLD_PX,
    usePointerCapture = true,
    log = createEventLog({ now: options.now }),
    now = defaultNow,
    getContext,
    onPress,
    onSample,
    onArm,
    onRelease,
    onCancel,
    onContextMenu,
    onStateChange,
  } = options;

  const pointerTarget = requireEventTarget(target, 'target');
  const menuTarget = requireEventTarget(contextMenuTarget, 'contextMenuTarget');
  if (!Number.isFinite(moveThresholdPx) || moveThresholdPx <= 0) {
    throw new TypeError(
      `createTriggerController: moveThresholdPx must be a positive finite number, got ${String(moveThresholdPx)}`,
    );
  }
  if (getContext !== undefined && typeof getContext !== 'function') {
    throw new TypeError('createTriggerController: getContext must be a function');
  }

  // Compared as squared distances: the same ordering as Euclidean distance
  // without a square root, so the gate comparison stays exact for integer input.
  const thresholdSquared = moveThresholdPx * moveThresholdPx;

  let attached = false;
  let state = STATE_IDLE;
  /** @type {number | null} */
  let pointerId = null;
  /** @type {{x: number, y: number, t: number} | null} */
  let origin = null;
  /** @type {string | null} */
  let strokeContext = null;
  let pressTime = 0;
  let maxDistanceSquared = 0;
  /** Path points of the current stroke; kept after release until the next press. */
  let samples = [];
  let coalescedAvailable = true;
  let fallbackSamples = 0;
  /** @type {Set<string>} fallback reasons already logged for this stroke */
  let fallbackReasons = new Set();
  /**
   * FR-02: set when the gate is crossed, cleared when a `contextmenu` is
   * suppressed or when the next press starts. It must survive `pointerup`,
   * because Windows and macOS fire `contextmenu` *after* the button is
   * released; clearing it at release would let the menu escape a 30 px drag.
   */
  let suppressNextMenu = false;

  /** @returns {number} the greatest distance from the press point, in px */
  function maxDistancePx() {
    return Math.sqrt(maxDistanceSquared);
  }

  /** @returns {boolean} whether this press has crossed the gate (FR-01/FR-02) */
  function gateCrossed() {
    return maxDistanceSquared > thresholdSquared;
  }

  /**
   * @param {string} next the state to enter
   * @param {string} reason why, recorded in the log
   * @returns {void}
   */
  function setState(next, reason) {
    if (state === next) return;
    const from = state;
    state = next;
    log.record('state', { from, to: next, reason });
    if (onStateChange) onStateChange({ from, to: next, reason });
  }

  /** Capture the pointer so a stroke that leaves the target still reports. */
  function capturePointer() {
    if (!usePointerCapture || pointerId === null) return;
    if (typeof pointerTarget.setPointerCapture !== 'function') return;
    try {
      pointerTarget.setPointerCapture(pointerId);
    } catch (error) {
      log.record('pointer-capture-failed', {
        pointerId,
        message: String(error && error.message),
      });
    }
  }

  /** Give the captured pointer back; failure is never fatal. */
  function releasePointer() {
    if (!usePointerCapture || pointerId === null) return;
    if (typeof pointerTarget.releasePointerCapture !== 'function') return;
    try {
      pointerTarget.releasePointerCapture(pointerId);
    } catch {
      // The browser releases capture implicitly on pointerup, so a throw here
      // means the pointer is already gone. That carries no information.
    }
  }

  /**
   * FR-01: the gate is crossed, so this press is a gesture, not a click.
   *
   * Displacement is measured from the *press point*, so pointer motion before
   * the button went down can never arm the engine. PILOT-RESULTS records a
   * 7 ms press-to-arm on a trackpad (the finger was already moving as it
   * pressed); `pressToArmMs` is logged so that case stays measurable.
   *
   * @param {{x: number, y: number, t: number}} sample the sample that crossed
   * @returns {void}
   */
  function arm(sample) {
    suppressNextMenu = true;
    const detail = {
      pointerId,
      x: sample.x,
      y: sample.y,
      distancePx: maxDistancePx(),
      sampleCount: samples.length,
      context: strokeContext,
      pressToArmMs: now() - pressTime,
    };
    log.record('arm', detail);
    setState(STATE_CAPTURING, 'gate-crossed');
    capturePointer();
    if (onArm) onArm(detail);
  }

  /**
   * FR-03: harvest every sample of one pointer event, in order, updating the
   * gate distance per sample so arming happens on the exact sample that
   * crosses it — one fast event can carry the whole 0 -> 100 px jump.
   *
   * @param {object} event the pointer event
   * @returns {void}
   */
  function ingest(event) {
    const fallbackTime = now();
    const { samples: batch, available, fallbackReason } = readSamples(event, fallbackTime);

    if (!available) coalescedAvailable = false;
    if (fallbackReason !== null) {
      fallbackSamples += batch.length;
      // A-8: report the limitation once per stroke per reason rather than once
      // per event, so a long stroke cannot flood the log.
      if (!fallbackReasons.has(fallbackReason)) {
        fallbackReasons.add(fallbackReason);
        log.record('coalesced-fallback', {
          reason: fallbackReason,
          eventType: event.type,
          available,
          pointerId,
        });
      }
    }

    for (const sample of batch) {
      samples.push(sample);
      if (origin !== null) {
        const dx = sample.x - origin.x;
        const dy = sample.y - origin.y;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared > maxDistanceSquared) maxDistanceSquared = distanceSquared;
        if (state === STATE_PENDING && gateCrossed()) arm(sample);
      }
      if (onSample) {
        onSample(sample, { pointerId, state, context: strokeContext, index: samples.length - 1 });
      }
    }

    log.record('samples', {
      eventType: event.type,
      count: batch.length,
      coalesced: fallbackReason === null,
      pathPointCount: samples.length,
      pointerId,
    });
  }

  /**
   * Finish the stroke: give the pointer back and return to `nextState`.
   * Samples are left in place so a verifier can read the completed stroke.
   *
   * @param {string} nextState the state to enter
   * @param {string} reason why, recorded in the log
   * @returns {void}
   */
  function endStroke(nextState, reason) {
    releasePointer();
    pointerId = null;
    origin = null;
    setState(nextState, reason);
  }

  /**
   * FR-01: only the secondary button starts a press, and only from idle.
   *
   * `preventDefault()` is deliberately NOT called here: on some platforms that
   * cancels the native context menu outright, which would break FR-02's
   * promise that a <= 10 px right-click still opens the menu.
   *
   * @param {object} event the pointerdown event
   * @returns {void}
   */
  function handlePointerDown(event) {
    if (state !== STATE_IDLE) return;
    if (event.button !== SECONDARY_BUTTON) return;

    const pressedAt = now();
    const pressPoint = toSample(event, pressedAt);
    if (pressPoint === null) return;

    pointerId = event.pointerId;
    origin = pressPoint;
    pressTime = pressedAt;
    maxDistanceSquared = 0;
    samples = [];
    fallbackSamples = 0;
    fallbackReasons = new Set();
    coalescedAvailable = true;
    suppressNextMenu = false;
    strokeContext = getContext ? getContext() : null;

    const detail = {
      pointerId,
      button: event.button,
      x: pressPoint.x,
      y: pressPoint.y,
      context: strokeContext,
      pointerType: typeof event.pointerType === 'string' ? event.pointerType : null,
    };
    log.record('press', detail);
    setState(STATE_PENDING, 'secondary-press');
    if (onPress) onPress(detail);

    // The press point is the stroke's first path point.
    ingest(event);
  }

  /**
   * @param {object} event the pointermove event
   * @returns {void}
   */
  function handlePointerMove(event) {
    if (state === STATE_IDLE) return;
    if (event.pointerId !== pointerId) return;

    // The secondary button vanished without a pointerup reaching us (focus
    // loss, or a native menu swallowing the release). Abandon the stroke
    // rather than leave the engine armed forever.
    if (Number.isFinite(event.buttons) && (event.buttons & SECONDARY_BUTTONS_BIT) === 0) {
      cancelStroke('button-lost');
      return;
    }

    ingest(event);
  }

  /**
   * @param {string} reason why the stroke ended without a release
   * @returns {void}
   */
  function cancelStroke(reason) {
    if (state === STATE_IDLE) return;
    const detail = {
      pointerId,
      reason,
      armed: state === STATE_CAPTURING,
      distancePx: maxDistancePx(),
      pathPointCount: samples.length,
      context: strokeContext,
    };
    log.record('cancel', detail);
    endStroke(STATE_IDLE, `cancel:${reason}`);
    if (onCancel) onCancel(detail);
  }

  /**
   * FR-09: release is the only commit point. The controller never executes
   * anything itself — it reports the release and lets `engine.js` match.
   *
   * @param {object} event the pointerup event
   * @returns {void}
   */
  function handlePointerUp(event) {
    if (state === STATE_IDLE) return;
    if (event.pointerId !== pointerId) return;
    if (Number.isFinite(event.button) && event.button !== SECONDARY_BUTTON) return;

    // The release point is the stroke's last path point.
    ingest(event);

    const armed = state === STATE_CAPTURING;
    const detail = {
      pointerId,
      armed,
      distancePx: maxDistancePx(),
      pathPointCount: samples.length,
      context: strokeContext,
      durationMs: now() - pressTime,
      coalescedAvailable,
      fallbackSamples,
    };
    log.record('release', detail);
    endStroke(STATE_IDLE, armed ? 'release-armed' : 'release-unarmed');
    // Reported from idle: the gesture is over before any command runs (FR-09),
    // so an unmatched sequence leaves the engine idle (FR-05).
    if (onRelease) onRelease(detail);
  }

  /**
   * @param {object} event the pointercancel event
   * @returns {void}
   */
  function handlePointerCancel(event) {
    if (state === STATE_IDLE) return;
    if (event.pointerId !== pointerId) return;
    cancelStroke('pointercancel');
  }

  /**
   * FR-02: the native menu is suppressed only when this press has moved more
   * than the gate. A right-click that stays within it opens the menu exactly
   * as the browser intended (SRS §2.4: real right-clicks must survive).
   *
   * Both orderings are handled: platforms that fire `contextmenu` while the
   * button is still down are covered by the live state test, and platforms
   * that fire it after `pointerup` are covered by the latched flag.
   *
   * @param {object} event the contextmenu event
   * @returns {void}
   */
  function handleContextMenu(event) {
    const armedNow = state !== STATE_IDLE && gateCrossed();
    const suppressed = suppressNextMenu || armedNow;
    const detail = {
      suppressed,
      state,
      distancePx: maxDistancePx(),
      thresholdPx: moveThresholdPx,
      latched: suppressNextMenu && !armedNow,
    };

    if (suppressed) {
      if (typeof event.preventDefault === 'function') event.preventDefault();
      suppressNextMenu = false;
    }
    log.record('contextmenu', detail);
    if (onContextMenu) onContextMenu(detail);
  }

  /** The DOM handlers, exposed so a caller can drive them directly. */
  const handlers = Object.freeze({
    pointerdown: handlePointerDown,
    pointermove: handlePointerMove,
    pointerup: handlePointerUp,
    pointercancel: handlePointerCancel,
    contextmenu: handleContextMenu,
  });

  return Object.freeze({
    moveThresholdPx,
    handlers,

    /** Install the listeners. Idempotent. */
    attach() {
      if (attached) return;
      pointerTarget.addEventListener('pointerdown', handlers.pointerdown);
      pointerTarget.addEventListener('pointermove', handlers.pointermove);
      pointerTarget.addEventListener('pointerup', handlers.pointerup);
      pointerTarget.addEventListener('pointercancel', handlers.pointercancel);
      // Capture phase: the gate must decide before any page handler can.
      menuTarget.addEventListener('contextmenu', handlers.contextmenu, true);
      attached = true;
      log.record('attach', { moveThresholdPx });
    },

    /** Remove the listeners and abandon any stroke in flight. Idempotent. */
    detach() {
      if (!attached) return;
      cancelStroke('detach');
      pointerTarget.removeEventListener('pointerdown', handlers.pointerdown);
      pointerTarget.removeEventListener('pointermove', handlers.pointermove);
      pointerTarget.removeEventListener('pointerup', handlers.pointerup);
      pointerTarget.removeEventListener('pointercancel', handlers.pointercancel);
      menuTarget.removeEventListener('contextmenu', handlers.contextmenu, true);
      attached = false;
      log.record('detach', {});
    },

    isAttached: () => attached,

    /** @returns {'idle' | 'pending' | 'capturing'} the inspectable state */
    getState: () => state,

    getPointerId: () => pointerId,
    getOrigin: () => origin,

    /** @returns {string | null} the context captured at press time */
    getStrokeContext: () => strokeContext,

    getMaxDistancePx: maxDistancePx,
    isGateCrossed: gateCrossed,

    /** @returns {{x: number, y: number, t: number}[]} the stroke's path points */
    getSamples: () => samples.slice(),
    getSampleCount: () => samples.length,

    /** A-8: false once any pointer event lacked `getCoalescedEvents`. */
    isCoalescedSupported: () => coalescedAvailable,
    getFallbackSampleCount: () => fallbackSamples,

    /** FR-02: whether a menu suppression is latched for the next menu event. */
    isMenuSuppressionLatched: () => suppressNextMenu,

    getLog: () => log,

    /** Abandon any stroke and clear per-stroke state; listeners stay. */
    reset() {
      cancelStroke('reset');
      samples = [];
      maxDistanceSquared = 0;
      strokeContext = null;
      suppressNextMenu = false;
      fallbackSamples = 0;
      fallbackReasons = new Set();
      coalescedAvailable = true;
    },
  });
}
