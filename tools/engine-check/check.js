/**
 * PRISM engine check — the browser half of Phase 2 verification.
 *
 * FR-01, FR-02 and FR-03 cannot be closed by `node:test`. The replay harness
 * can assert that `preventDefault()` was or was not called; it cannot see a
 * native context menu, and it cannot ask the browser how many coalesced pointer
 * samples it actually produced. This page supplies exactly that missing half,
 * and nothing else.
 *
 * WHAT THIS IS NOT. It is not the testbed (Phase 3) and it is not a second
 * engine. It imports the real modules from `src/engine/` and injects this
 * page's DOM into them; no recognition logic is reimplemented here. Nothing
 * outside `tools/engine-check/` imports this file.
 *
 * EVIDENCE MODEL. Two independent readings are taken for every attempt:
 *
 *   1. the engine's own structured log (`engine.getLog()` and friends) — what
 *      the engine believes happened;
 *   2. a witness listener installed on `document` in the capture phase — what
 *      the browser handed out, counted without going through the engine.
 *
 * The witness's `contextmenu` listener is registered *after* `engine.attach()`,
 * so it runs after the engine's gate and can read the real, browser-visible
 * `event.defaultPrevented`. The operator then confirms the only thing no code
 * can observe: whether a menu appeared on screen.
 *
 * PRESS SCOPING (operator run 1 defect, fixed in P2-T10). Every piece of FR-02
 * evidence belongs to exactly one press. A *press scope* is opened when the
 * witness sees the press, and closed by the next pointerdown, by the start of
 * another case, or by the verdict — whichever comes first. A `contextmenu`
 * event is paired with the engine's own log entry for that same event at the
 * moment it fires (the engine's capture listener has already run), and is
 * filed in the open scope or nowhere at all. Nothing is counted by "everything
 * logged since the press", which is how run 1 produced a record claiming
 * `enginePreventedDefault: true, gateDistancePx: 6, contextMenuEvents: 3` for a
 * press the engine had logged as `suppressed=false` at 6.04 px.
 *
 * INSTRUMENT DISAGREEMENT. The scoped evidence is then re-derived a second way,
 * post hoc, from the engine log slice for the same press window. If the two
 * derivations disagree — or if the operator's answer is impossible given the
 * engine's logged decision — the record is stamped `invalid` instead of
 * pass or fail. A record may never contradict the engine log.
 *
 * Coordinates and distances are CSS pixels, matching the engine.
 */

import { DEFAULT_CONTEXT, STATE_CAPTURING, createEngine } from '../../src/engine/engine.js';
import { DEFAULT_TOKEN_THRESHOLD_PX } from '../../src/engine/tokenizer.js';
import {
  DEFAULT_MOVE_THRESHOLD_PX,
  SECONDARY_BUTTON,
  SECONDARY_BUTTONS_BIT,
} from '../../src/engine/trigger-controller.js';

/** Identifies exports produced by this instrument. */
const TOOL_NAME = 'prism-engine-check';

/** Bump when the export payload shape changes. */
const TOOL_VERSION = '2.0.0';

/** Minimum travel, in px, that makes an "at least 30 px" attempt valid. */
const LONG_DRAG_PX = 30;

/** Maximum travel, in px, that makes a "no more than 5 px" attempt valid. */
const SHORT_DRAG_PX = 5;

/** Minimum travel, in px, for the FR-03 counting stroke. */
const COUNTING_STROKE_PX = 100;

/**
 * Case E ceiling, in px. Above this a "drift" is a deliberate gesture — run 1
 * recorded drifts of 67, 83 and 122 px and scored them FAIL, when suppressing
 * the menu at those distances is exactly what FR-02 asks for. Trials above the
 * ceiling are invalid data, not failures.
 */
const DRIFT_GESTURE_PX = 30;

/**
 * How long to wait after a release before reading the FR-02 evidence for a case
 * that scores itself. Windows and macOS dispatch `contextmenu` *after*
 * `pointerup`, so evidence read at release time would miss it.
 */
const MENU_SETTLE_MS = 150;

/* ------------------------------------------------------------------ format */

/**
 * @param {number | null | undefined} value a distance in px
 * @returns {string} the distance rendered for display
 */
function px(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)} px` : '—';
}

/**
 * @param {number | null | undefined} value any number
 * @param {number} [digits=1] decimal places to keep
 * @returns {number | null} the rounded number, or null when not finite
 */
function round(value, digits = 1) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * @param {boolean | null | undefined} value a tri-state flag
 * @returns {string} `yes`, `no` or `unknown`
 */
function yesNo(value) {
  if (value === true) return 'yes';
  if (value === false) return 'no';
  return 'unknown';
}

/* ------------------------------------------------------------- DOM lookups */

/**
 * @param {string} id an element id that must exist in index.html
 * @returns {HTMLElement} the element
 */
function el(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`engine-check: missing element #${id}`);
  return found;
}

/**
 * @param {HTMLElement} node the status paragraph
 * @param {string} text the message
 * @param {'idle' | 'busy' | 'ok' | 'warn' | 'error'} [tone='idle'] colour tone
 * @returns {void}
 */
function setStatus(node, text, tone = 'idle') {
  node.textContent = text;
  node.dataset.tone = tone;
}

/* ------------------------------------------------------------- the witness */

/**
 * Count, independently of the engine, what the browser hands out for one
 * secondary-button stroke — FR-03's "browser-reported coalesced-event count".
 *
 * The filtering rules mirror the trigger controller's exactly (same button,
 * same pointer id, same button-lost bail-out), because a count taken over a
 * different set of events would not be a comparison. What is *not* mirrored is
 * how the samples are obtained: the witness calls `getCoalescedEvents()` itself
 * and classifies each event as coalesced, empty-list or raw-fallback, so the
 * engine's own harvesting is never trusted for the number it is being checked
 * against.
 *
 * A-8: an absent or throwing `getCoalescedEvents` is recorded as a raw fallback
 * rather than dropped, matching what the controller does with it.
 *
 * It owns no context-menu state of its own: every `contextmenu` event it sees
 * is handed straight to `onMenuEvent`, which files it against the press scope
 * that is open at that instant. A counter living inside the witness is what
 * leaked evidence between cases in operator run 1.
 *
 * @param {HTMLElement} pad the gesture surface
 * @param {Document} doc where the capture-phase listeners are installed
 * @param {{
 *   onActivity?: () => void,
 *   onPressStart?: (detail: {pointerId: number}) => void,
 *   onStrokeEnd?: () => void,
 *   onStrayPress?: (detail: {button: number, inPad: boolean}) => void,
 *   onMenuEvent?: (detail: object) => void
 * }} [hooks]
 * @returns {object} the frozen witness, not yet listening — call `attach()`
 *   after `engine.attach()` so the contextmenu witness runs after the gate
 */
function createCoalescedWitness(pad, doc, hooks = {}) {
  const { onActivity, onPressStart, onStrokeEnd, onStrayPress, onMenuEvent } = hooks;

  /** @returns {object} a fresh, zeroed count set */
  function emptyCounts() {
    return {
      pointerEvents: 0,
      coalescedSamples: 0,
      emptyListEvents: 0,
      rawFallbackEvents: 0,
      threwEvents: 0,
      methodAvailable: true,
    };
  }

  let counts = emptyCounts();
  let pointerId = null;
  let active = false;
  let cancelled = false;

  /**
   * @param {PointerEvent} event one pointer event of the stroke
   * @returns {void}
   */
  function observe(event) {
    counts.pointerEvents += 1;
    const method = event.getCoalescedEvents;
    if (typeof method !== 'function') {
      counts.methodAvailable = false;
      counts.rawFallbackEvents += 1;
      return;
    }
    let list = null;
    try {
      list = method.call(event);
    } catch {
      counts.threwEvents += 1;
      counts.rawFallbackEvents += 1;
      return;
    }
    const length = list && typeof list.length === 'number' ? list.length : 0;
    if (length === 0) counts.emptyListEvents += 1;
    else counts.coalescedSamples += length;
  }

  /**
   * @param {PointerEvent} event a pointerdown
   * @returns {void}
   */
  function onPointerDown(event) {
    const inPad = event.target instanceof Node && pad.contains(event.target);
    if (event.button !== SECONDARY_BUTTON || !inPad) {
      if (onStrayPress) onStrayPress({ button: event.button, inPad });
      return;
    }
    counts = emptyCounts();
    pointerId = event.pointerId;
    active = true;
    cancelled = false;
    // Announced before the engine's own pad listener runs (document capture
    // precedes the pad's bubble phase), so the new press scope is open before
    // the engine logs a single entry for this press.
    if (onPressStart) onPressStart({ pointerId });
    observe(event);
    if (onActivity) onActivity();
  }

  /**
   * @param {PointerEvent} event a pointermove
   * @returns {void}
   */
  function onPointerMove(event) {
    if (!active || event.pointerId !== pointerId) return;
    // Mirrors the controller's button-lost bail-out: the event it abandons on
    // is not ingested, so the witness must not count it either.
    if (Number.isFinite(event.buttons) && (event.buttons & SECONDARY_BUTTONS_BIT) === 0) {
      active = false;
      cancelled = true;
      if (onStrokeEnd) onStrokeEnd();
      return;
    }
    observe(event);
    if (onActivity) onActivity();
  }

  /**
   * @param {PointerEvent} event a pointerup
   * @returns {void}
   */
  function onPointerUp(event) {
    if (!active || event.pointerId !== pointerId) return;
    if (Number.isFinite(event.button) && event.button !== SECONDARY_BUTTON) return;
    observe(event);
    active = false;
    if (onActivity) onActivity();
    if (onStrokeEnd) onStrokeEnd();
  }

  /**
   * @param {PointerEvent} event a pointercancel
   * @returns {void}
   */
  function onPointerCancel(event) {
    if (!active || event.pointerId !== pointerId) return;
    active = false;
    cancelled = true;
    if (onStrokeEnd) onStrokeEnd();
  }

  /**
   * Registered after `engine.attach()`, so the gate has already decided and
   * `defaultPrevented` is the browser's answer, not the engine's claim.
   *
   * @param {MouseEvent} event a contextmenu event
   * @returns {void}
   */
  function onContextMenu(event) {
    if (onMenuEvent) {
      onMenuEvent({
        defaultPrevented: event.defaultPrevented === true,
        inPad: event.target instanceof Node && pad.contains(event.target),
        x: Number.isFinite(event.clientX) ? event.clientX : null,
        y: Number.isFinite(event.clientY) ? event.clientY : null,
        strokeActive: active,
      });
    }
    if (onActivity) onActivity();
  }

  let attached = false;

  return Object.freeze({
    /**
     * Install the capture-phase listeners. Call this *after* `engine.attach()`:
     * two capture listeners on the same node fire in registration order, so
     * registering second is what lets `onContextMenu` read the gate's decision.
     *
     * @returns {void}
     */
    attach() {
      if (attached) return;
      doc.addEventListener('pointerdown', onPointerDown, true);
      doc.addEventListener('pointermove', onPointerMove, true);
      doc.addEventListener('pointerup', onPointerUp, true);
      doc.addEventListener('pointercancel', onPointerCancel, true);
      doc.addEventListener('contextmenu', onContextMenu, true);
      attached = true;
    },

    /** @returns {object} the counts for the stroke just observed */
    snapshot() {
      const expectedPathPoints =
        counts.coalescedSamples + counts.emptyListEvents + counts.rawFallbackEvents;
      return {
        ...counts,
        expectedPathPoints,
        pointerId,
        cancelled,
      };
    },
    isActive: () => active,
  });
}

/* ------------------------------------------------------------ the checks */

/**
 * The six operator-driven checks, in the order the README walks them.
 *
 * `validate` rejects an attempt that did not match its own instruction (wrong
 * travel, no capture) — that is a *retry*, never a failed requirement, because
 * a badly performed gesture is evidence about the operator, not the engine.
 * `evaluate` is only reached once the attempt is a fair test.
 *
 * `needsAnswer: true` marks the cases whose verdict no code can reach: the
 * operator has to say whether a native menu appeared.
 *
 * `requiredDevice` marks a case that measures a specific device's behaviour and
 * refuses to record on any other. Operator run 1 ran all six cases on a mouse,
 * which is why case E — the trackpad drift case — tested nothing.
 *
 * A verdict is one of `pass`, `fail`, `hazard` or `invalid`. `hazard` and
 * `invalid` are findings, not scores: they are counted separately and never
 * added to the pass/fail totals.
 */
const CASES = [
  {
    id: 'fr01-arm',
    letter: 'A',
    requirement: 'FR-01',
    label: 'A — 30 px right-drag must arm',
    expected: 'the controller enters the capturing state',
    prompt: 'Case A — right-drag at least 30 px, then release',
    needsAnswer: false,
    validate(stroke) {
      if (stroke.maxDistancePx < LONG_DRAG_PX) {
        return `You travelled ${px(stroke.maxDistancePx)}; case A needs at least ${LONG_DRAG_PX} px. Attempt discarded — start case A again.`;
      }
      return null;
    },
    evaluate(stroke) {
      const pass = stroke.armed === true && stroke.statesVisited.includes(STATE_CAPTURING);
      return {
        verdict: pass ? 'pass' : 'fail',
        observed: `armed=${stroke.armed}, maxDistance=${px(stroke.maxDistancePx)}, states=${stroke.statesVisited.join('>') || 'none'}`,
        message: pass
          ? `PASS — a ${px(stroke.maxDistancePx)} right-drag entered capturing (gate ${stroke.moveThresholdPx} px, press-to-arm ${stroke.pressToArmMs === null ? 'n/a' : `${stroke.pressToArmMs} ms`}).`
          : `FAIL — a ${px(stroke.maxDistancePx)} right-drag did not arm; the controller only reached ${stroke.statesVisited.join(' > ') || 'idle'}.`,
      };
    },
  },
  {
    id: 'fr01-noarm',
    letter: 'B',
    requirement: 'FR-01',
    label: 'B — 5 px right-drag must not arm',
    expected: 'the controller never leaves the pending state',
    prompt: 'Case B — right-press, move 5 px at most, then release',
    needsAnswer: false,
    validate(stroke) {
      if (stroke.maxDistancePx > SHORT_DRAG_PX) {
        return `You travelled ${px(stroke.maxDistancePx)}; case B needs ${SHORT_DRAG_PX} px or less. Attempt discarded — start case B again.`;
      }
      return null;
    },
    evaluate(stroke) {
      const pass = stroke.armed === false && !stroke.statesVisited.includes(STATE_CAPTURING);
      return {
        verdict: pass ? 'pass' : 'fail',
        observed: `armed=${stroke.armed}, maxDistance=${px(stroke.maxDistancePx)}, states=${stroke.statesVisited.join('>') || 'none'}`,
        message: pass
          ? `PASS — a ${px(stroke.maxDistancePx)} right-drag did not arm; the controller stayed below the ${stroke.moveThresholdPx} px gate.`
          : `FAIL — a ${px(stroke.maxDistancePx)} right-drag armed the engine even though it stayed within the ${stroke.moveThresholdPx} px gate.`,
      };
    },
  },
  {
    id: 'fr02-click',
    letter: 'C',
    requirement: 'FR-02',
    label: 'C — short right-click keeps its native menu',
    expected: 'the native context menu appears',
    prompt: 'Case C — right-click, moving 10 px at most',
    needsAnswer: true,
    question: 'Did the native context menu appear? Dismiss it, then answer.',
    validate(stroke) {
      if (stroke.maxDistancePx > stroke.moveThresholdPx) {
        return `You travelled ${px(stroke.maxDistancePx)}, past the ${stroke.moveThresholdPx} px gate, so that was a drag and not a click. Attempt discarded — start case C again, or use case E if the drift was involuntary.`;
      }
      return null;
    },
    evaluateAnswer(stroke, menuAppeared) {
      const pass = menuAppeared === true;
      const menu = stroke.menu;
      return {
        verdict: pass ? 'pass' : 'fail',
        observed: `menuAppeared=${menuAppeared}, defaultPrevented=${yesNo(menu.defaultPreventedInBrowser)}, maxDistance=${px(stroke.maxDistancePx)}`,
        message: pass
          ? `PASS — a ${px(stroke.maxDistancePx)} right-click kept its native menu; the gate did not suppress it (engine decisions in this press: ${menu.contextMenuEvents}, preventDefault=${yesNo(menu.enginePreventedDefault)}).`
          : `FAIL — a ${px(stroke.maxDistancePx)} right-click lost its native menu, and the engine did not suppress it (engine preventDefault=${yesNo(menu.enginePreventedDefault)}, contextmenu decisions in this press=${menu.contextMenuEvents}). Something other than the gate removed the menu — re-run the case before reporting it.`,
      };
    },
  },
  {
    id: 'fr02-drag',
    letter: 'D',
    requirement: 'FR-02',
    label: 'D — 30 px right-drag suppresses its native menu',
    expected: 'no native context menu appears',
    prompt: 'Case D — right-drag at least 30 px, then release',
    needsAnswer: true,
    question: 'Did a native context menu appear? Dismiss anything on screen, then answer.',
    validate(stroke) {
      if (stroke.maxDistancePx < LONG_DRAG_PX) {
        return `You travelled ${px(stroke.maxDistancePx)}; case D needs at least ${LONG_DRAG_PX} px. Attempt discarded — start case D again.`;
      }
      return null;
    },
    evaluateAnswer(stroke, menuAppeared) {
      const pass = menuAppeared === false;
      const menu = stroke.menu;
      return {
        verdict: pass ? 'pass' : 'fail',
        observed: `menuAppeared=${menuAppeared}, defaultPrevented=${yesNo(menu.defaultPreventedInBrowser)}, maxDistance=${px(stroke.maxDistancePx)}`,
        message: pass
          ? `PASS — a ${px(stroke.maxDistancePx)} right-drag showed no native menu (engine preventDefault=${yesNo(menu.enginePreventedDefault)}, latched past pointerup=${yesNo(menu.latched)}).`
          : `FAIL — a native menu escaped a ${px(stroke.maxDistancePx)} right-drag. contextmenu events seen=${menu.contextMenuEvents}, defaultPrevented=${yesNo(menu.defaultPreventedInBrowser)}. If the platform fires contextmenu on button-down, later movement cannot gate it — record that in the notes.`,
      };
    },
  },
  {
    id: 'fr02-drift',
    letter: 'E',
    requirement: 'FR-02',
    label: 'E — trackpad right-click drift, measured',
    expected: `drift under ${DEFAULT_MOVE_THRESHOLD_PX} px keeps the menu; ${DEFAULT_MOVE_THRESHOLD_PX}–${DRIFT_GESTURE_PX} px is a recorded hazard`,
    prompt: 'Case E — right-click on the trackpad exactly as you normally would',
    needsAnswer: true,
    question: 'Did the menu you wanted appear? Dismiss anything on screen, then answer.',
    // Run 1 ran this case on a mouse, so it measured nothing. It now refuses.
    requiredDevice: 'trackpad',
    validate() {
      // Any drift is data here — the drift is the measurement. Over-large
      // travel is not discarded either: it is recorded as invalid, with a
      // reason, so the operator can see why the trial did not count.
      return null;
    },
    evaluateAnswer(stroke, menuAppeared) {
      const drift = stroke.maxDistancePx;
      const gate = stroke.moveThresholdPx;
      const menu = stroke.menu;
      const menuLost = menuAppeared === false;
      const observed =
        `driftPx=${round(drift)}, menuAppeared=${menuAppeared}, ` +
        `zone=${drift > DRIFT_GESTURE_PX ? 'gesture' : drift >= gate ? 'hazard' : 'below-gate'}, ` +
        `armed=${stroke.armed}, enginePreventedDefault=${yesNo(menu.enginePreventedDefault)}`;

      if (drift > DRIFT_GESTURE_PX) {
        return {
          verdict: 'invalid',
          reason: 'gesture-not-drift',
          observed,
          message: `INVALID — that is a gesture, not a drift. The pointer travelled ${px(drift)}, past the ${DRIFT_GESTURE_PX} px ceiling, so suppressing the menu was correct behaviour and this trial says nothing about drift. Redo the trial: right-click as you normally would and let the finger drift only as much as happens naturally — do not drag. Excluded from the pass/fail counts.`,
        };
      }

      if (drift >= gate) {
        return {
          verdict: 'hazard',
          reason: 'drift-in-hazard-zone',
          observed,
          message: `HAZARD — ${px(drift)} of drift sits in the ${gate}–${DRIFT_GESTURE_PX} px hazard zone, and the menu you wanted ${menuLost ? 'was LOST' : 'still appeared'}. ${menuLost ? 'A deliberate right-click lost its menu without producing any gesture in return' : 'The menu survived this time, but the drift crossed the gate'} (engine preventDefault=${yesNo(menu.enginePreventedDefault)}, armed=${stroke.armed}, tokens=${stroke.tokens.length}). This is the finding the case exists to produce — report the number. Not a pass and not a fail; thresholds are tuned in the pilot with participants (SRS A-1), not from one trial.`,
        };
      }

      return {
        verdict: menuAppeared === true ? 'pass' : 'fail',
        observed,
        message: menuAppeared === true
          ? `PASS — a natural trackpad right-click drifted only ${px(drift)}, stayed under the ${gate} px gate, and kept its menu.`
          : `FAIL — a natural trackpad right-click drifted only ${px(drift)}, which is under the ${gate} px gate, yet the menu you wanted did not appear (engine preventDefault=${yesNo(menu.enginePreventedDefault)}, contextmenu decisions in this press=${menu.contextMenuEvents}). The gate cannot explain this: investigate it.`,
      };
    },
  },
  {
    id: 'fr03-stroke',
    letter: 'F',
    requirement: 'FR-03',
    label: 'F — logged path points equal the browser-reported count',
    expected: 'logged path-point count equals the browser-reported coalesced total',
    prompt: 'Case F — one fast right-drag of at least 100 px, then release',
    needsAnswer: false,
    validate(stroke) {
      if (!stroke.armed) {
        return `The stroke never armed (${px(stroke.maxDistancePx)}). FR-03 counts a captured stroke — start case F again and drag at least ${COUNTING_STROKE_PX} px.`;
      }
      if (stroke.maxDistancePx < COUNTING_STROKE_PX) {
        return `You travelled ${px(stroke.maxDistancePx)}; case F needs at least ${COUNTING_STROKE_PX} px so the browser has something to coalesce. Attempt discarded — start case F again.`;
      }
      if (stroke.witness.pointerId !== stroke.pointerId) {
        return 'The witness and the engine tracked different pointers, so the counts are not comparable. Attempt discarded — start case F again.';
      }
      return null;
    },
    evaluate(stroke) {
      const w = stroke.witness;
      const logged = stroke.pathPointCount;
      const delta = logged - w.expectedPathPoints;
      const pass = delta === 0;
      return {
        verdict: pass ? 'pass' : 'fail',
        observed: `logged=${logged}, browserTotal=${w.expectedPathPoints}, delta=${delta}, getCoalescedEvents=${yesNo(w.methodAvailable)}`,
        message: pass
          ? `PASS — counts equal: ${logged} logged path points = ${w.expectedPathPoints} browser-reported samples across ${w.pointerEvents} pointer events. getCoalescedEvents available: ${yesNo(w.methodAvailable)} (A-8${w.methodAvailable ? '' : ' — raw-event fallback in use'}).`
          : `FAIL — discrepancy of ${delta > 0 ? '+' : ''}${delta}: the engine logged ${logged} path points, the browser reported ${w.expectedPathPoints} (${w.coalescedSamples} coalesced + ${w.emptyListEvents} empty-list + ${w.rawFallbackEvents} raw fallback) across ${w.pointerEvents} pointer events. getCoalescedEvents available: ${yesNo(w.methodAvailable)}.`,
      };
    },
  },
];

/** @type {Map<string, object>} case id -> case definition */
const CASE_BY_ID = new Map(CASES.map((item) => [item.id, item]));

/* ----------------------------------------------------------------- state */

/** @type {object[]} every verdict recorded this session */
const results = [];

/**
 * The attempt in flight, or null.
 * @type {{
 *   caseId: string,
 *   phase: 'gesture' | 'settling' | 'answer',
 *   stroke: object | null,
 *   inputDevice: string
 * } | null}
 */
let attempt = null;

/* ------------------------------------------------------- press scoping */

/** @type {object | null} the press scope currently accepting menu evidence */
let openScope = null;

/** Monotonic id, so every scope in an export is distinguishable. */
let nextScopeId = 1;

/** Highest engine `contextmenu` log seq already paired with a browser event. */
let lastPairedMenuSeq = -1;

/** Menu events that fired while no press scope was open — never attributed. */
let unscopedMenuEvents = 0;

/** @type {object | null} the last paired contextmenu decision, for the live readout */
let lastMenuDecision = null;

/** @type {object | null} the most recent command executed by the engine */
let lastCommand = null;

/** @type {object | null} the most recent stroke result reported by the engine */
let lastResult = null;

/** Set once the engine is constructed and attached. */
let booted = false;

/* ------------------------------------------------------------------- boot */

const padEl = el('pad');
const padPrompt = el('pad-prompt');
const padState = el('pad-state');
const cancelButton = el('cancel-attempt');
const envStatus = el('env-status');
const exportButton = el('export-button');
const exportStatus = el('export-status');
const exportText = el('export-text');
const exportFallback = el('export-fallback');
const clearButton = el('clear-button');
const resultsBody = el('results-body');

const engine = createEngine({
  target: padEl,
  // Page-wide, so the FR-02 gate is judged where the browser really fires it.
  contextMenuTarget: document,
  context: DEFAULT_CONTEXT,
  onCommand(detail) {
    lastCommand = detail;
  },
  onToken() {
    scheduleRender();
  },
  onResult(result) {
    lastResult = result;
    handleRelease();
  },
});

const witness = createCoalescedWitness(padEl, document, {
  onActivity: scheduleRender,
  onPressStart: openPressScope,
  onStrokeEnd: scheduleSettle,
  onStrayPress: (detail) => {
    // A press that starts no stroke still ends the previous one's evidence
    // window: anything after it belongs to the operator's next action.
    closePressScope('stray-press');
    reportStrayPress(detail);
  },
  onMenuEvent: attributeMenuEvent,
});

/* -------------------------------------------------------- press scopes */

/**
 * @returns {number} the highest seq in the engine log, or -1 when it is empty
 */
function currentLogSeq() {
  const entries = engine.getLog();
  return entries.length === 0 ? -1 : entries[entries.length - 1].seq;
}

/**
 * Open the evidence window for one press. Called from the witness's
 * document-capture `pointerdown`, i.e. before the engine has logged anything
 * for this press, so `startSeq` is the seq of its first entry.
 *
 * @returns {void}
 */
function openPressScope() {
  closePressScope('next-press');
  openScope = {
    id: nextScopeId,
    startSeq: currentLogSeq() + 1,
    endSeq: null,
    closedBy: null,
    openedAt: new Date().toISOString(),
    /** @type {object[]} one entry per contextmenu event inside this window */
    menus: [],
  };
  nextScopeId += 1;
}

/**
 * Close the evidence window. Everything the engine logs afterwards belongs to
 * some other press, so a later record can never pick it up.
 *
 * @param {string} reason what closed the window
 * @returns {void}
 */
function closePressScope(reason) {
  if (openScope === null) return;
  openScope.endSeq = currentLogSeq();
  openScope.closedBy = reason;
  openScope = null;
}

/**
 * File one `contextmenu` event against the press scope that is open right now,
 * paired with the engine's own log entry for that same event.
 *
 * The pairing is exact rather than statistical: the engine's capture-phase
 * listener is registered first, so by the time this runs the engine has already
 * logged its decision for *this* event, and it is the newest `contextmenu`
 * entry in the log. Seeing no new entry means the engine did not decide on this
 * event at all — recorded, not hidden.
 *
 * @param {object} seen what the witness read off the browser's event
 * @returns {void}
 */
function attributeMenuEvent(seen) {
  const logged = engine.getLastLogEntry('contextmenu');
  const fresh = logged !== null && logged.seq > lastPairedMenuSeq ? logged : null;
  if (fresh !== null) lastPairedMenuSeq = fresh.seq;

  const decision = {
    engineSeq: fresh === null ? null : fresh.seq,
    enginePaired: fresh !== null,
    engineSuppressed: fresh === null ? null : fresh.suppressed === true,
    engineLatched: fresh === null ? null : fresh.latched === true,
    engineState: fresh === null ? null : fresh.state,
    engineDistancePx: fresh === null ? null : round(fresh.distancePx),
    browserDefaultPrevented: seen.defaultPrevented === true,
    inPad: seen.inPad === true,
    duringStroke: seen.strokeActive === true,
  };
  lastMenuDecision = decision;

  if (openScope === null) {
    unscopedMenuEvents += 1;
    return;
  }
  openScope.menus.push(decision);
}

/* --------------------------------------------------------------- rendering */

let renderQueued = false;

/** Coalesce live-state repaints onto the next frame. @returns {void} */
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  window.requestAnimationFrame(() => {
    renderQueued = false;
    renderLiveState();
  });
}

/**
 * FR-01's live engine state: read straight off the real engine, never cached.
 * @returns {void}
 */
function renderLiveState() {
  const state = engine.getState();
  const waiting = attempt !== null && attempt.phase === 'gesture' && state === 'idle';
  padEl.dataset.state = waiting ? 'waiting' : state;
  padState.textContent = waiting ? 'waiting for your gesture' : state;

  el('live-controller-state').textContent = state;
  el('live-distance').textContent = px(engine.getMaxDistancePx());
  el('live-gate').textContent = yesNo(engine.controller.isGateCrossed());
  el('live-points').textContent = String(engine.getSampleCount());
  el('live-tokens').textContent = engine.getSequence().join(' ') || '(none)';
  el('live-context').textContent = engine.getStrokeContext() ?? engine.getContext();

  el('live-result').textContent = lastResult === null
    ? '—'
    : `${lastResult.status}${lastResult.tokens.length > 0 ? ` [${lastResult.tokens.join(' ')}]` : ''}` +
      `${lastResult.executed ? ` -> ${String(lastCommand && lastCommand.command)}` : ''}`;

  el('live-menu').textContent = lastMenuDecision === null
    ? '—'
    : `suppressed=${yesNo(lastMenuDecision.engineSuppressed)}, ` +
      `defaultPrevented=${yesNo(lastMenuDecision.browserDefaultPrevented)}, ` +
      `at ${px(lastMenuDecision.engineDistancePx)}`;

  el('live-scope').textContent = openScope === null
    ? `closed — ${unscopedMenuEvents} unattributed menu event(s) this session`
    : `open (press #${openScope.id}, ${openScope.menus.length} menu event(s) in this press)`;
}

/**
 * Enable the start buttons only when a verdict could legally be stamped: the
 * engine is up, the environment is declared (every verdict must carry it), and
 * no other attempt is in flight.
 * @returns {void}
 */
function refreshControls() {
  const env = readEnvironment();
  const ready = booted && env.complete && attempt === null;

  for (const item of CASES) {
    const button = document.querySelector(`[data-start="${item.id}"]`);
    // Each case carries its own device, so each case unlocks on its own.
    if (button !== null) button.disabled = !ready || caseDevice(item.id) === '';
  }
  cancelButton.disabled = attempt === null;
  exportButton.disabled = results.length === 0;
  clearButton.disabled = results.length === 0;

  if (!booted) {
    setStatus(envStatus, 'The engine has not loaded — see the red banner above.', 'error');
  } else if (!env.complete) {
    setStatus(
      envStatus,
      'Select a browser and an operating system to unlock the checks. Then choose the input device on each case: the device is recorded per case, not once for the whole run.',
      'warn',
    );
  } else if (attempt !== null) {
    const item = CASE_BY_ID.get(attempt.caseId);
    setStatus(
      envStatus,
      `Case ${item.letter} is in progress on ${env.browser} / ${env.os} / ${attempt.inputDevice}.`,
      'busy',
    );
  } else {
    setStatus(
      envStatus,
      `Ready: ${env.browser} / ${env.os}. Choose the device on each case, then run cases A to F in order.`,
      'ok',
    );
  }
}

/* ----------------------------------------------------------- environment */

/**
 * The session-wide facts. The input device is deliberately *not* here: one
 * global device choice is what silently labelled all six of run 1's cases
 * `mouse`. It is read per case instead, from that case's own selector.
 *
 * @returns {{browser: string, os: string, operator: string, complete: boolean}}
 *   the operator's declared environment
 */
function readEnvironment() {
  const browser = /** @type {HTMLSelectElement} */ (el('env-browser')).value;
  const os = /** @type {HTMLSelectElement} */ (el('env-os')).value;
  const operator = /** @type {HTMLInputElement} */ (el('env-operator')).value.trim();
  return {
    browser,
    os,
    operator,
    complete: browser !== '' && os !== '',
  };
}

/**
 * @param {string} caseId the case to read
 * @returns {string} the device chosen for that case, or '' when unset
 */
function caseDevice(caseId) {
  const select = document.getElementById(`device-${caseId}`);
  return select === null ? '' : /** @type {HTMLSelectElement} */ (select).value;
}

/** Fill in what the browser reports about itself, including A-8. @returns {void} */
function renderDetectedEnvironment() {
  const supported = typeof window.PointerEvent === 'function' &&
    typeof window.PointerEvent.prototype.getCoalescedEvents === 'function';
  el('detected-ua').textContent = navigator.userAgent;
  el('detected-coalesced').textContent = supported
    ? 'present on PointerEvent.prototype'
    : 'ABSENT — A-8 fallback: the engine logs raw pointer events instead';
  el('detected-pointer').textContent = window.matchMedia
    ? yesNo(window.matchMedia('(pointer: fine)').matches)
    : 'unknown';
  el('detected-dpr').textContent = String(window.devicePixelRatio);
  el('detected-thresholds').textContent =
    `gate ${engine.moveThresholdPx} px (default ${DEFAULT_MOVE_THRESHOLD_PX}), ` +
    `token ${engine.tokenThresholdPx} px (default ${DEFAULT_TOKEN_THRESHOLD_PX})`;
}

/* ------------------------------------------------------------- attempts */

/**
 * @param {string} caseId the case to run
 * @returns {void}
 */
function startAttempt(caseId) {
  const item = CASE_BY_ID.get(caseId);
  if (item === undefined) return;
  const env = readEnvironment();
  const statusNode = el(`status-${caseId}`);
  if (!env.complete) {
    refreshControls();
    return;
  }

  const device = caseDevice(caseId);
  if (device === '') {
    setStatus(statusNode, 'Choose the input device for this case before starting it.', 'warn');
    return;
  }
  const refusal = deviceRefusal(item, device);
  if (refusal !== null) {
    setStatus(statusNode, refusal, 'error');
    return;
  }

  engine.reset();
  closePressScope('case-start');
  lastResult = null;
  lastCommand = null;
  attempt = { caseId, phase: 'gesture', stroke: null, inputDevice: device };

  hideAnswerRow(item);
  markActive(item);
  padPrompt.textContent = item.prompt;

  setStatus(
    statusNode,
    `Waiting for your gesture in the pad above. This attempt will be recorded as "${device}".`,
    'busy',
  );
  refreshControls();
  scheduleRender();
}

/**
 * A case that measures one device's behaviour refuses every other device
 * outright. Run 1 ran case E on a mouse and therefore measured nothing; a
 * warning was not enough.
 *
 * @param {object} item the case definition
 * @param {string} device the device selected for this case
 * @returns {string | null} the refusal to show, or null when the device is fine
 */
function deviceRefusal(item, device) {
  if (item.requiredDevice === undefined || device === item.requiredDevice) return null;
  return (
    `Case ${item.letter} refuses to record on "${device}". It measures ${item.requiredDevice} ` +
    `drift-at-press — the inverse FR-02 failure PILOT-RESULTS flagged — and on any other device ` +
    `it tests nothing at all (operator run 1 ran it on a mouse, which is why FR-02 is still open). ` +
    `Set this case's device to "${item.requiredDevice}" and use the ${item.requiredDevice}.`
  );
}

/**
 * @param {string} reason why the attempt ended without a verdict
 * @returns {void}
 */
function cancelAttempt(reason) {
  if (attempt === null) return;
  const item = CASE_BY_ID.get(attempt.caseId);
  attempt = null;
  closePressScope('attempt-cancelled');
  hideAnswerRow(item);
  markActive(null);
  padPrompt.textContent = 'Waiting for a check to start';
  setStatus(el(`status-${item.id}`), reason, 'warn');
  refreshControls();
  scheduleRender();
}

/**
 * @param {object | null} item the case to highlight, or null to clear
 * @returns {void}
 */
function markActive(item) {
  for (const other of CASES) {
    el(`case-${other.id}`).dataset.active = item !== null && other.id === item.id ? 'true' : 'false';
  }
}

/**
 * @param {object} item a case definition
 * @returns {void}
 */
function hideAnswerRow(item) {
  const row = document.getElementById(`answer-${item.id}`);
  if (row !== null) row.hidden = true;
}

/**
 * Assemble everything known about the stroke that just ended: the engine's own
 * release record, the states it passed through, and the witness's counts.
 *
 * @returns {object | null} the stroke record, or null when no release was logged
 */
function buildStroke() {
  const release = engine.getLastLogEntry('release');
  const press = engine.getLastLogEntry('press');
  if (release === null || press === null) return null;

  const arm = engine.getLastLogEntry('arm');
  const statesVisited = engine
    .getLogByType('state')
    .filter((entry) => entry.seq > press.seq)
    .map((entry) => entry.to);

  return {
    pressSeq: press.seq,
    releaseSeq: release.seq,
    // The evidence window this press owns. It stays open until the next press
    // or the verdict, because Windows fires `contextmenu` after `pointerup`.
    scope: openScope,
    pointerId: release.pointerId,
    pointerType: press.pointerType,
    armed: release.armed === true,
    maxDistancePx: Number.isFinite(release.distancePx) ? release.distancePx : 0,
    pathPointCount: release.pathPointCount,
    durationMs: round(release.durationMs),
    pressToArmMs: arm !== null && arm.seq > press.seq ? round(arm.pressToArmMs) : null,
    context: release.context,
    coalescedAvailable: release.coalescedAvailable === true,
    fallbackSamples: release.fallbackSamples,
    moveThresholdPx: engine.moveThresholdPx,
    tokenThresholdPx: engine.tokenThresholdPx,
    tokens: lastResult === null ? [] : lastResult.tokens.slice(),
    resultStatus: lastResult === null ? null : lastResult.status,
    statesVisited,
    witness: witness.snapshot(),
    menu: null,
  };
}

/**
 * FR-02 evidence for one press, and only that press.
 *
 * Read late, on purpose: Windows and macOS dispatch `contextmenu` after
 * `pointerup`, so at release time there is nothing to read.
 *
 * Two derivations are compared. The first is the event-time pairing collected
 * in the press scope; the second is a post-hoc slice of the engine log bounded
 * by the same window. They are built from the same events by different routes,
 * so any difference means the instrument — not the engine — is unreliable for
 * this record, and the verdict becomes `invalid`.
 *
 * @param {object} stroke the stroke record
 * @param {'release' | 'answer'} readAt when the evidence was taken
 * @returns {object} what the gate and the browser did about the menu
 */
function readMenuEvidence(stroke, readAt) {
  const scope = stroke.scope;
  const decisions = scope === null ? [] : scope.menus.slice();
  const slice = engineMenuEntriesInScope(scope);
  const last = decisions.length > 0 ? decisions[decisions.length - 1] : null;

  /** @type {string[]} */
  const problems = [];
  if (scope === null) {
    problems.push('No press scope was open for this stroke, so no context-menu evidence could be attributed to it.');
  } else if (stroke.pressSeq < scope.startSeq) {
    problems.push(
      `The engine logged this press as seq ${stroke.pressSeq}, before the evidence window opened at seq ${scope.startSeq}; the page and the engine are tracking different presses.`,
    );
  }
  if (decisions.length !== slice.length) {
    problems.push(
      `The page attributed ${decisions.length} contextmenu event(s) to this press, but the engine log holds ${slice.length} contextmenu decision(s) in the same window.`,
    );
  }
  for (const decision of decisions) {
    if (!decision.enginePaired) {
      problems.push('A contextmenu event reached the browser with no matching decision in the engine log.');
      continue;
    }
    if (decision.engineSuppressed !== decision.browserDefaultPrevented) {
      problems.push(
        `The engine logged suppressed=${decision.engineSuppressed} at ${px(decision.engineDistancePx)} but the browser reported defaultPrevented=${decision.browserDefaultPrevented} for the same event.`,
      );
    }
  }

  return {
    readAt,
    scopeId: scope === null ? null : scope.id,
    windowStartSeq: scope === null ? null : scope.startSeq,
    windowEndSeq: scope === null ? null : scope.endSeq,
    windowClosedBy: scope === null ? null : scope.closedBy,
    contextMenuEvents: decisions.length,
    observedContextMenuEvents: decisions.length,
    enginePreventedDefault: decisions.some((entry) => entry.engineSuppressed === true),
    latched: decisions.some((entry) => entry.engineLatched === true),
    gateDistancePx: last === null ? null : last.engineDistancePx,
    defaultPreventedInBrowser:
      decisions.length === 0 ? null : decisions.some((entry) => entry.browserDefaultPrevented === true),
    decisions,
    engineLoggedInWindow: slice.length,
    agreement: { consistent: problems.length === 0, problems },
  };
}

/**
 * @param {object | null} scope a press scope
 * @returns {object[]} the engine's own contextmenu entries inside that window
 */
function engineMenuEntriesInScope(scope) {
  if (scope === null) return [];
  const end = scope.endSeq === null ? Number.POSITIVE_INFINITY : scope.endSeq;
  return engine
    .getLogByType('contextmenu')
    .filter((entry) => entry.seq >= scope.startSeq && entry.seq <= end);
}

/**
 * The engine's own account of this press, bounded by the same window as the
 * menu evidence. Exported with the record so a reader never has to guess which
 * slice of the session log a verdict was drawn from.
 *
 * @param {object} stroke the stroke record
 * @returns {object[]} the log entries this press owns, minus raw samples
 */
function engineLogSliceFor(stroke) {
  const scope = stroke.scope;
  const start = scope === null ? stroke.pressSeq : scope.startSeq;
  const end = scope === null || scope.endSeq === null
    ? Number.POSITIVE_INFINITY
    : scope.endSeq;
  return engine
    .getLog()
    .filter((entry) => entry.type !== 'samples' && entry.seq >= start && entry.seq <= end);
}

/**
 * Called from the engine's `onResult`, i.e. once per release, after the engine
 * has returned to idle.
 * @returns {void}
 */
function handleRelease() {
  scheduleRender();
  if (attempt === null || attempt.phase !== 'gesture') return;

  const item = CASE_BY_ID.get(attempt.caseId);
  const stroke = buildStroke();
  const statusNode = el(`status-${item.id}`);

  if (stroke === null) {
    setStatus(statusNode, 'No release was logged by the engine. Attempt discarded — start the case again.', 'error');
    attempt = null;
    markActive(null);
    refreshControls();
    return;
  }

  const problem = item.validate(stroke);
  if (problem !== null) {
    setStatus(statusNode, problem, 'warn');
    attempt = null;
    markActive(null);
    padPrompt.textContent = 'Waiting for a check to start';
    refreshControls();
    return;
  }

  if (item.needsAnswer) {
    attempt = { caseId: item.id, phase: 'answer', stroke, inputDevice: attempt.inputDevice };
    const row = document.getElementById(`answer-${item.id}`);
    if (row !== null) row.hidden = false;
    setStatus(
      statusNode,
      `Recorded: ${px(stroke.maxDistancePx)} travelled, armed=${stroke.armed}. ${item.question}`,
      'busy',
    );
    refreshControls();
    return;
  }

  // A self-scoring case still has to wait for the menu evidence: Windows and
  // macOS dispatch `contextmenu` after `pointerup`. The attempt stays in flight
  // meanwhile, so nothing else can start and leak into this window.
  attempt = { caseId: item.id, phase: 'settling', stroke, inputDevice: attempt.inputDevice };
  setStatus(statusNode, 'Reading the evidence for this press…', 'busy');
  refreshControls();
  window.setTimeout(() => {
    if (attempt === null || attempt.phase !== 'settling' || attempt.caseId !== item.id) return;
    closePressScope('verdict');
    stroke.menu = readMenuEvidence(stroke, 'release');
    finishAttempt(item, stroke, item.evaluate(stroke), null);
  }, MENU_SETTLE_MS);
}

/**
 * @param {string} caseId the case being answered
 * @param {boolean} menuAppeared what the operator saw
 * @returns {void}
 */
function answerAttempt(caseId, menuAppeared) {
  if (attempt === null || attempt.phase !== 'answer' || attempt.caseId !== caseId) return;
  const item = CASE_BY_ID.get(caseId);
  const stroke = attempt.stroke;
  // The window closes before the evidence is read, so the record carries a
  // bounded, final slice rather than a window that is still filling.
  closePressScope('verdict');
  stroke.menu = readMenuEvidence(stroke, 'answer');
  finishAttempt(item, stroke, item.evaluateAnswer(stroke, menuAppeared), menuAppeared);
}

/**
 * Stamp the verdict, unless the evidence behind it cannot be trusted.
 *
 * A record may never contradict the engine log. Two things force `invalid`:
 * the two derivations of this press's menu evidence disagreeing with each
 * other, and an operator answer that the engine's logged decision makes
 * impossible (a menu cannot appear for an event the gate suppressed and the
 * browser confirms as `defaultPrevented`).
 *
 * @param {object} stroke the stroke record
 * @param {{verdict: string, observed: string, message: string}} outcome the case's own verdict
 * @param {boolean | null} answer the operator's answer, or null for auto cases
 * @param {string} deviceAtStart the device selected when the attempt began
 * @param {string} deviceAtRecord the device selected when the verdict was stamped
 * @returns {{verdict: string, observed: string, message: string, reason?: string}} the verdict to record
 */
function guardOutcome(stroke, outcome, answer, deviceAtStart, deviceAtRecord) {
  const menu = stroke.menu;
  const problems = menu === null ? [] : menu.agreement.problems.slice();

  if (deviceAtStart !== deviceAtRecord) {
    problems.push(
      `The device selected for this case changed from "${deviceAtStart}" to "${deviceAtRecord}" while the attempt was in flight, so the record cannot say which device produced it.`,
    );
  }

  if (answer === true && menu !== null) {
    const decisions = menu.decisions;
    const allPrevented =
      decisions.length > 0 &&
      decisions.every(
        (entry) => entry.engineSuppressed === true && entry.browserDefaultPrevented === true,
      );
    if (allPrevented) {
      problems.push(
        `You reported a menu, but every contextmenu event in this press was suppressed by the gate (last decision at ${px(menu.gateDistancePx)}) and the browser confirms defaultPrevented=true; a prevented event cannot open a menu.`,
      );
    } else if (decisions.length === 0) {
      problems.push(
        'You reported a menu, but no contextmenu event was attributed to this press at all, so the page has no evidence of the menu it would be scoring.',
      );
    }
  }

  if (problems.length === 0) return outcome;
  return {
    verdict: 'invalid',
    reason: 'instrument-disagreement',
    observed: `${outcome.observed}; instrumentDisagreement=true`,
    message: `INVALID — instrument disagreement. ${problems.join(' ')} The engine log is the authority, so this attempt is not scored as ${outcome.verdict.toUpperCase()}. Re-run the case.`,
  };
}

/**
 * @param {string} verdict pass, fail, hazard or invalid
 * @returns {'ok' | 'warn' | 'error'} the tone that verdict is shown in
 */
function verdictTone(verdict) {
  if (verdict === 'pass') return 'ok';
  if (verdict === 'fail') return 'error';
  return 'warn';
}

/**
 * @param {object} item the case definition
 * @param {object} stroke the stroke record
 * @param {{verdict: string, observed: string, message: string}} outcome the verdict
 * @param {boolean | null} answer the operator's answer, or null for auto cases
 * @returns {void}
 */
function finishAttempt(item, stroke, outcome, answer) {
  const deviceAtRecord = caseDevice(item.id);
  const device = attempt === null ? deviceAtRecord : attempt.inputDevice;
  const guarded = guardOutcome(stroke, outcome, answer, device, deviceAtRecord);

  attempt = null;
  hideAnswerRow(item);
  markActive(null);
  closePressScope('verdict');
  padPrompt.textContent = 'Waiting for a check to start';

  const verdictNode = el(`verdict-${item.id}`);
  verdictNode.dataset.verdict = guarded.verdict;
  verdictNode.dataset.tone = verdictTone(guarded.verdict);
  verdictNode.textContent = guarded.message;
  setStatus(
    el(`status-${item.id}`),
    `${guarded.verdict.toUpperCase()} recorded as #${results.length + 1} on "${device}".` +
      (guarded.verdict === 'hazard' || guarded.verdict === 'invalid'
        ? ' It is counted separately, not as a pass or a fail.'
        : ''),
    verdictTone(guarded.verdict),
  );

  if (item.id === 'fr03-stroke') renderCountComparison(stroke);

  recordVerdict(item, stroke, guarded, answer, device, deviceAtRecord);
  refreshControls();
  scheduleRender();
}

/**
 * FR-03's panel: the two counts side by side, plus the exact discrepancy and
 * the A-8 availability statement.
 *
 * @param {object} stroke the stroke record
 * @returns {void}
 */
function renderCountComparison(stroke) {
  const w = stroke.witness;
  const delta = stroke.pathPointCount - w.expectedPathPoints;
  el('fr03-available').textContent = w.methodAvailable
    ? `yes — engine agrees: ${yesNo(stroke.coalescedAvailable)}`
    : 'NO — A-8 fallback: raw pointer events were logged and the limitation is recorded';
  el('fr03-events').textContent = String(w.pointerEvents);
  el('fr03-coalesced').textContent = String(w.coalescedSamples);
  el('fr03-empty').textContent = String(w.emptyListEvents);
  el('fr03-fallback').textContent = `${w.rawFallbackEvents} (engine counted ${stroke.fallbackSamples} fallback samples)`;
  el('fr03-expected').textContent = String(w.expectedPathPoints);
  el('fr03-logged').textContent = String(stroke.pathPointCount);
  el('fr03-delta').textContent = delta === 0
    ? `none — counts are equal (${stroke.pathPointCount} = ${w.expectedPathPoints})`
    : `${delta > 0 ? '+' : ''}${delta} (engine ${stroke.pathPointCount} vs browser ${w.expectedPathPoints})`;
}

/**
 * A press that cannot start a stroke — wrong button, or outside the pad —
 * would otherwise look like the page ignoring the operator.
 *
 * @param {{button: number, inPad: boolean}} detail what was pressed
 * @returns {void}
 */
function reportStrayPress(detail) {
  if (attempt === null || attempt.phase !== 'gesture') return;
  setStatus(
    el(`status-${attempt.caseId}`),
    detail.inPad
      ? `That was button ${detail.button}, not the right button (button ${SECONDARY_BUTTON}). Still waiting for your gesture.`
      : 'That press was outside the gesture pad. Start and finish the gesture inside the pad. Still waiting.',
    'warn',
  );
}

/**
 * After a stroke ends, give the engine a turn and then complain if nothing
 * reached it — a cancelled stroke or a release the controller rejected both
 * look like silence from the operator's side.
 * @returns {void}
 */
function scheduleSettle() {
  window.setTimeout(() => {
    scheduleRender();
    if (attempt === null || attempt.phase !== 'gesture') return;
    setStatus(
      el(`status-${attempt.caseId}`),
      'The engine saw no release for that action. Use the RIGHT button, start and finish inside the pad, and keep the button down for the whole stroke. Attempt is still waiting — or press Cancel.',
      'warn',
    );
  }, 60);
}

/* -------------------------------------------------------------- results */

/**
 * @param {object} item the case definition
 * @param {object} stroke the stroke record
 * @param {{verdict: string, observed: string, message: string, reason?: string}} outcome the verdict
 * @param {boolean | null} answer the operator's answer, or null
 * @param {string} device the device this case was started on
 * @param {string} deviceAtRecord the device selected when the verdict was stamped
 * @returns {void}
 */
function recordVerdict(item, stroke, outcome, answer, device, deviceAtRecord) {
  const env = readEnvironment();
  results.push({
    index: results.length + 1,
    requirement: item.requirement,
    caseId: item.id,
    caseLetter: item.letter,
    caseLabel: item.label,
    expected: item.expected,
    verdict: outcome.verdict,
    verdictReason: outcome.reason ?? null,
    scored: outcome.verdict === 'pass' || outcome.verdict === 'fail',
    observed: outcome.observed,
    message: outcome.message,
    operatorAnswerMenuAppeared: answer,
    // Every verdict carries its environment; the form may change between cases.
    browser: env.browser,
    os: env.os,
    // Chosen on this case's own selector, not once for the whole session.
    inputDevice: device,
    inputDeviceAtRecord: deviceAtRecord,
    requiredDevice: item.requiredDevice ?? null,
    operator: env.operator === '' ? null : env.operator,
    recordedAt: new Date().toISOString(),
    evidence: {
      armed: stroke.armed,
      maxDistancePx: round(stroke.maxDistancePx),
      moveThresholdPx: stroke.moveThresholdPx,
      tokenThresholdPx: stroke.tokenThresholdPx,
      pathPointCount: stroke.pathPointCount,
      pressToArmMs: stroke.pressToArmMs,
      durationMs: stroke.durationMs,
      pointerType: stroke.pointerType,
      statesVisited: stroke.statesVisited,
      tokens: stroke.tokens,
      resultStatus: stroke.resultStatus,
      context: stroke.context,
      coalescedAvailable: stroke.coalescedAvailable,
      engineFallbackSamples: stroke.fallbackSamples,
      witness: stroke.witness,
      contextMenu: stroke.menu,
      pressSeq: stroke.pressSeq,
      releaseSeq: stroke.releaseSeq,
      // The engine's own account of this press and nothing else, so a verdict
      // can always be checked against the log it was drawn from.
      engineLogSlice: engineLogSliceFor(stroke),
    },
  });
  renderResults();
}

/** @returns {void} */
function renderResults() {
  renderSummary();

  if (results.length === 0) {
    resultsBody.innerHTML = '';
    const row = document.createElement('tr');
    row.className = 'empty-row';
    const cell = document.createElement('td');
    cell.colSpan = 7;
    cell.textContent = 'No verdicts recorded yet.';
    row.append(cell);
    resultsBody.append(row);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const record of results.slice().reverse()) {
    const row = document.createElement('tr');
    const cells = [
      String(record.index),
      record.requirement,
      record.caseLabel,
      record.verdict.toUpperCase(),
      record.observed,
      `${record.browser} / ${record.os} / ${record.inputDevice}`,
      record.recordedAt,
    ];
    cells.forEach((text, position) => {
      const cell = document.createElement('td');
      cell.textContent = text;
      if (position === 3) cell.dataset.verdict = record.verdict;
      row.append(cell);
    });
    fragment.append(row);
  }
  resultsBody.innerHTML = '';
  resultsBody.append(fragment);
}

/**
 * Hazards and invalid records are counted in their own buckets and never added
 * to pass/fail. A run of hazards must not be readable as a clean pass.
 *
 * @param {string} requirement one of FR-01, FR-02, FR-03
 * @returns {{
 *   passed: number, failed: number, hazard: number, invalid: number,
 *   scored: number, covered: string[], total: number
 * }} counts
 */
function summarize(requirement) {
  const rows = results.filter((record) => record.requirement === requirement);
  const count = (verdict) => rows.filter((record) => record.verdict === verdict).length;
  // An invalid record is excluded from the counts, so it covers nothing either.
  const covered = [
    ...new Set(rows.filter((record) => record.verdict !== 'invalid').map((record) => record.caseLetter)),
  ].sort();
  const passed = count('pass');
  const failed = count('fail');
  return {
    passed,
    failed,
    hazard: count('hazard'),
    invalid: count('invalid'),
    scored: passed + failed,
    covered,
    total: CASES.filter((item) => item.requirement === requirement).length,
  };
}

/** @returns {object} session-wide counts, pass/fail kept apart from the rest */
function summarizeSession() {
  const count = (verdict) => results.filter((record) => record.verdict === verdict).length;
  const passed = count('pass');
  const failed = count('fail');
  return {
    total: results.length,
    passed,
    failed,
    hazard: count('hazard'),
    invalid: count('invalid'),
    scored: passed + failed,
    note: 'hazard and invalid records are findings, not scores: they are excluded from passed/failed.',
  };
}

/** @returns {void} */
function renderSummary() {
  for (const requirement of ['FR-01', 'FR-02', 'FR-03']) {
    const summary = summarize(requirement);
    const node = el(`summary-${requirement.toLowerCase().replace('-', '')}`);
    if (results.filter((record) => record.requirement === requirement).length === 0) {
      node.textContent = 'not run';
      continue;
    }
    const parts = [`${summary.passed} pass, ${summary.failed} fail`];
    if (summary.hazard > 0) {
      parts.push(`${summary.hazard} HAZARD (not counted as a pass, so this is not a clean pass)`);
    }
    if (summary.invalid > 0) {
      parts.push(`${summary.invalid} invalid, excluded from the counts — re-run those trials`);
    }
    parts.push(`cases ${summary.covered.join(', ') || 'none'} of ${summary.total} covered`);
    node.textContent = parts.join(' — ');
  }

  const session = summarizeSession();
  el('summary-total').textContent = String(session.total);
  el('summary-scored').textContent = `${session.passed} pass, ${session.failed} fail (${session.scored} scored)`;
  el('summary-hazard').textContent = session.hazard === 0
    ? 'none'
    : `${session.hazard} — reported separately, never counted as a pass`;
  el('summary-invalid').textContent = session.invalid === 0
    ? 'none'
    : `${session.invalid} — excluded from the counts; re-run those trials`;
}

/* --------------------------------------------------------------- export */

/** @returns {object} the full export payload */
function buildPayload() {
  const env = readEnvironment();
  const supported = typeof window.PointerEvent === 'function' &&
    typeof window.PointerEvent.prototype.getCoalescedEvents === 'function';
  return {
    tool: TOOL_NAME,
    version: TOOL_VERSION,
    exportedAt: new Date().toISOString(),
    requirements: ['FR-01', 'FR-02', 'FR-03'],
    thresholds: {
      moveThresholdPx: engine.moveThresholdPx,
      tokenThresholdPx: engine.tokenThresholdPx,
    },
    operatorEnvironment: {
      browser: env.browser,
      os: env.os,
      operator: env.operator === '' ? null : env.operator,
      // No single session device: each verdict carries the device chosen on its
      // own case. This lists what was actually used, so a mouse-only run can
      // never present itself as having covered the trackpad cases.
      inputDevicesUsed: [...new Set(results.map((record) => record.inputDevice))].sort(),
      inputDeviceByCase: Object.fromEntries(
        CASES.map((item) => [item.id, caseDevice(item.id) === '' ? null : caseDevice(item.id)]),
      ),
    },
    detectedEnvironment: {
      userAgent: navigator.userAgent,
      language: navigator.language,
      devicePixelRatio: window.devicePixelRatio,
      screenWidth: window.screen ? window.screen.width : null,
      screenHeight: window.screen ? window.screen.height : null,
      pointerFine: window.matchMedia ? window.matchMedia('(pointer: fine)').matches : null,
      getCoalescedEventsSupported: supported,
    },
    summary: {
      'FR-01': summarize('FR-01'),
      'FR-02': summarize('FR-02'),
      'FR-03': summarize('FR-03'),
      ...summarizeSession(),
      unattributedContextMenuEvents: unscopedMenuEvents,
    },
    verdicts: results,
    // Sample-by-sample entries are dropped: they are the engine's raw capture
    // stream and would bury the decisions that matter here.
    engineLog: engine.getLog().filter((entry) => entry.type !== 'samples').slice(-400),
  };
}

/** @returns {void} */
function exportJson() {
  if (results.length === 0) {
    setStatus(exportStatus, 'Nothing to export yet — record at least one verdict.', 'error');
    return;
  }
  exportButton.disabled = true;
  exportButton.setAttribute('aria-busy', 'true');
  setStatus(exportStatus, 'Preparing export…', 'busy');

  window.setTimeout(() => {
    let text = '';
    try {
      text = JSON.stringify(buildPayload(), null, 2);
      exportText.value = text;
      const fileName = `prism-engine-check-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus(
        exportStatus,
        `Exported ${fileName} — ${results.length} verdict(s). If your browser blocked the download, copy the JSON below.`,
        'ok',
      );
    } catch (error) {
      exportText.value = text;
      exportFallback.open = true;
      setStatus(
        exportStatus,
        `Download failed (${error.message}). Copy the JSON from the box below instead.`,
        'error',
      );
    } finally {
      exportButton.disabled = results.length === 0;
      exportButton.removeAttribute('aria-busy');
    }
  }, 0);
}

/** @returns {void} */
function clearResults() {
  results.length = 0;
  for (const item of CASES) {
    const verdictNode = el(`verdict-${item.id}`);
    verdictNode.dataset.verdict = 'none';
    verdictNode.dataset.tone = 'idle';
    verdictNode.textContent = 'No verdict yet';
    setStatus(el(`status-${item.id}`), 'Not run.');
  }
  exportText.value = '';
  setStatus(exportStatus, 'Results cleared.', 'warn');
  renderResults();
  refreshControls();
}

/* ----------------------------------------------------------------- wiring */

for (const item of CASES) {
  const button = document.querySelector(`[data-start="${item.id}"]`);
  if (button !== null) button.addEventListener('click', () => startAttempt(item.id));
  const device = document.getElementById(`device-${item.id}`);
  if (device !== null) {
    device.addEventListener('change', () => {
      const chosen = caseDevice(item.id);
      const refusal = chosen === '' ? null : deviceRefusal(item, chosen);
      if (refusal !== null) setStatus(el(`status-${item.id}`), refusal, 'error');
      else if (attempt === null && chosen !== '') {
        setStatus(el(`status-${item.id}`), `This case will be recorded as "${chosen}".`);
      }
      refreshControls();
    });
  }
  const row = document.getElementById(`answer-${item.id}`);
  if (row !== null) {
    for (const answerButton of row.querySelectorAll('[data-answer]')) {
      answerButton.addEventListener('click', () => {
        answerAttempt(item.id, answerButton.dataset.menu === 'yes');
      });
    }
  }
}

el('env-form').addEventListener('change', refreshControls);
el('env-form').addEventListener('input', refreshControls);
el('env-form').addEventListener('submit', (event) => event.preventDefault());
cancelButton.addEventListener('click', () => cancelAttempt('Attempt cancelled. Nothing was recorded.'));
exportButton.addEventListener('click', exportJson);
clearButton.addEventListener('click', clearResults);

// Esc only cancels an attempt still waiting for a gesture. An attempt waiting
// for an answer is left alone: Esc is also how the operator dismisses the very
// native menu they are about to report on.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (attempt === null || attempt.phase !== 'gesture') return;
  cancelAttempt('Attempt cancelled with Esc. Nothing was recorded.');
});

engine.attach();
// Second, always: the witness's contextmenu listener must run after the
// engine's gate so that `event.defaultPrevented` is the browser's answer.
witness.attach();
booted = true;

el('boot-banner').hidden = true;
renderDetectedEnvironment();
renderResults();
refreshControls();
renderLiveState();
