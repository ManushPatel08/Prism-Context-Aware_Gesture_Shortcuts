/**
 * PRISM feedforward guide renderer — SRS §3.3 FR-10, FR-11, FR-13, FR-24;
 * SRS §5.1; LOFI-LAYOUT §2; DECISIONS OQ-1 (P4-T1), DECISIONS "Phase 4 —
 * student-approved design changes" (P4-T12).
 *
 * This is the mechanism the study measures. From the moment the secondary
 * button goes down the renderer watches for a *dwell* — the pointer moving less
 * than 5 px for 250 ms (FR-10) — and, at that moment and never before, blooms a
 * radial pinwheel showing **every** command still reachable from the current
 * trie node in the active context, each with its remaining direction path and
 * its label (FR-11).
 *
 * PRESS-AND-HOLD, NOT ARM-AND-HOLD (FR-10 as amended, 2026-09-19)
 *
 * The dwell window opens at the **press**, not at FR-01's 10 px arm. Capture
 * needs more than 10 px of movement, so arming the watcher on the arm hid the
 * guide from precisely the hesitant participant it exists for: press-and-wait
 * is the natural instinct, and a participant in B/D who never discovers the
 * guide is functionally unguided while counted as guided (AUDIT-P4 lead
 * finding). Hence `beginStroke` is called on `pointerdown`.
 *
 * **FR-02 is untouched, and that is load-bearing.** This module suppresses
 * nothing: it installs no `contextmenu` listener, calls no `preventDefault`,
 * and tells the trigger controller nothing. A release with 10 px or less of
 * movement still opens the native context menu *even if the guide bloomed
 * during the hold*. Suppressing the menu once the guide is visible was
 * considered and rejected — it would widen the measured 10–34 px dead band into
 * "any press held a quarter-second also loses its menu". The guide and the menu
 * are separated by duration, never by suppression.
 *
 * WHICH KIND OF BLOOM IT WAS (FR-17 field 14)
 *
 * Because the window opens at the press, two different events now bloom the
 * guide and they mean opposite things about the participant. A dwell that ran
 * **before capture armed** says they did not know what to do before attempting
 * anything (`GUIDE_TRIGGER_PRESS_HOLD`); a dwell **during active capture** says
 * they started and then got stuck (`GUIDE_TRIGGER_MID_STROKE`). The show detail
 * carries which, so the trial record can keep them apart — the distinction is
 * unrecoverable once the sessions have run, and the project's central claim
 * (feedforward is enabling, not a training wheel) is read directly off it.
 *
 * Capture is FR-01's fact, not this module's, so the caller injects
 * `isCaptureArmed`. Where none is supplied the renderer falls back to its own
 * reading — whether the pointer has ever left FR-01's 10 px gate around the
 * press origin, the same radius `cancelRadiusPx` already measures — which
 * agrees with the engine for any stroke the engine would have armed.
 *
 * THE RETURN-TO-ORIGIN CANCEL (FR-24)
 *
 * `sample()` also watches the distance back to the press origin. When the
 * pointer, having left it, comes back within **10 px** — FR-01's own gate, not
 * a new constant — the stroke's matched prefix is taken back to the root of the
 * context's trie: the renderer clears any prefix it was latched with, reports
 * the cancel through `onCancel`, and whoever owns the prefix (the pruner, in
 * the testbed) discards the emitted tokens and repaints the full reachable set.
 * The cancel is reported in **every** condition, guide-on or guide-off: it is
 * recognition behaviour, and A/C must recognise exactly as B/D do (FR-13).
 *
 * WHAT THIS MODULE DOES NOT DO
 *
 *   - It does not compute reachability. `trie.reachableFrom(context, prefix)`
 *     already returns every reachable command with its remaining `path` and
 *     its full `tokens`; this module renders that list verbatim (CONTEXT).
 *   - It does not prune. Rebuilding the contents as tokens arrive is FR-12 and
 *     belongs to P4-T2. The renderer reads the prefix **once**, at bloom, so a
 *     dwell that happens mid-stroke still shows the correct node (FR-11), but
 *     nothing here listens for tokens. A cancel (FR-24) is no exception: this
 *     module detects it and reports it; the repaint is the pruner's swap.
 *   - It does not gate the context menu. FR-02 is the trigger controller's, and
 *     a bloomed guide changes nothing about it.
 *   - It does not decide the condition. The caller passes `guideAllowed`
 *     (from `conditions.js`); in A and C the layer is never created — not
 *     created, not hidden (FR-13, LOFI §2.6).
 *   - It does not execute, tokenize or match anything. Recognition runs
 *     whether or not this module exists.
 *
 * THE ANCHOR — DECIDED, DO NOT RELITIGATE (DECISIONS OQ-1; SRS §5.1 binding)
 *
 * The guide anchors **once, at the stroke origin**: the point where
 * `pointerdown` fired. That is *not* the tokenizer's anchor, which advances
 * 34 px per token. The layer's `left` / `top` are written once, at bloom, and
 * never again for the rest of the stroke. Each entry is drawn as the polyline
 * the participant physically traces from that origin, so the remaining path
 * continues from wherever the pointer already is (LOFI §2.1).
 *
 * GEOMETRY (LOFI §2.2, lo-fi values, tunable per A-1)
 *
 *   R0 dead zone 48 px — nothing is painted inside it, so the press target
 *   stays visible and the first token (34 px) fires before the cursor reaches
 *   any ink. C corridor 24 px — plates stay clear of every axis. R1 arm 120 px.
 *   Plates sit 32 px from their own line (`plateOffsetPx`), by one of three
 *   rules (W-T41, LOFI §2.2 rule 3 and the §2.3 page diagram; `plateSideFor`):
 *
 *     A  a depth-2 (or deeper) entry — an elbow: the plate sits beyond the
 *        elbow's end, continuing in the elbow's own direction, centred on the
 *        elbow line. D,R's plate is right of the D,R elbow end, at its height.
 *     B  a single stroke whose stem also carries elbows: the plate sits beyond
 *        the stem's end, centred on the axis, past R1 and clear of the elbows.
 *        "Scroll to top" goes directly above the U stem, not beside U,R.
 *     C  a single stroke on a stem with no elbows: the pinwheel, clockwise of
 *        its own arm (U → right, R → below, D → left, L → above).
 *
 *   A and B are one geometry (`PLATE_BEYOND`); C is `PLATE_CW`. `plateAttachment`
 *   is the attachment itself, shared with the extension's viewport fit so the
 *   two can never disagree about where a plate belongs on its arm.
 *
 * DOM BY INJECTION. The document, the parent element, the clock and the timer
 * both arrive through options; no global `document`, `window` or `setTimeout`
 * is read unless the caller leaves the timer defaults in place. The whole
 * module therefore runs under Node against a shim, which is how it is tested.
 */

import { DEFAULT_MOVE_THRESHOLD_PX, defaultNow } from '../engine/trigger-controller.js';
import { createVocabularyTrie, getCommand } from './commands.js';

// --- FR-10 thresholds -------------------------------------------------------

/**
 * How long the pointer must stay still before the guide blooms (FR-10).
 * Measured from the secondary-button press, not from the FR-01 arm.
 * SRS A-1 lets the *pilot* tune it, nobody else, so it is a factory option and
 * never a literal at the comparison site.
 */
export const DEFAULT_DWELL_MS = 250;

/**
 * How far the pointer may travel and still count as still (FR-10). This is the
 * dwell radius and nothing else: it is **not** the 10 px arming gate (FR-01)
 * and **not** the 34 px token threshold (FR-04). Three different numbers for
 * three different jobs; conflating them breaks FR-10.
 */
export const DEFAULT_DWELL_RADIUS_PX = 5;

/**
 * How near the press origin the pointer must come back for the stroke's matched
 * prefix to reset to the root of the context's trie (FR-24).
 *
 * This **is** FR-01's arming gate, imported rather than restated: inside it the
 * system already considers the pointer not to have moved, and a token needs
 * 34 px, so a legitimate stroke returning within 10 px of its own origin is not
 * a realistic accident (DECISIONS, Approved 2). It is deliberately not a fourth
 * threshold, and must never become one — tuning it means tuning FR-01 (A-1).
 */
export const DEFAULT_CANCEL_RADIUS_PX = DEFAULT_MOVE_THRESHOLD_PX;

/** Slack allowed when a host timer fires a hair early, in ms. */
const TIMER_TOLERANCE_MS = 1;

// --- geometry (LOFI §2.2) ---------------------------------------------------

/**
 * Lo-fi pinwheel geometry, in CSS pixels. Every value is overridable through
 * `createGuideRenderer({ geometry })` so Phase 4 tuning never edits code.
 *
 * @type {Readonly<Record<string, number>>}
 */
export const GUIDE_GEOMETRY = Object.freeze({
  /** `R0`: no ink at all inside this radius (LOFI §2.2 rule 1). */
  deadZonePx: 48,
  /** `C`: half-width of the ink-free corridor either side of each axis. */
  corridorPx: 24,
  /** `R1`: where a first-token arm ends. */
  armPx: 120,
  /** Length of every arm after the first (the elbow segments of depth-2). */
  segmentPx: 72,
  /** Perpendicular offset of a plate from its own arm (>= C + 8). */
  plateOffsetPx: 32,
  /** Nominal plate box used for edge collision maths only (LOFI §2.2). */
  plateWidthPx: 200,
  /** Nominal plate height used for edge collision maths only. */
  plateHeightPx: 52,
  /** Diagonal offset of the `release now` plate from the origin (LOFI §2.3). */
  releaseOffsetPx: 48,
  /** Drawn thickness of an arm. */
  stemPx: 4,
  /** How far inward a plate may be pulled when both sides collide (LOFI §2.5). */
  minArmPx: 56,
});

/** Screen-space unit vectors; y grows downward, as the tokenizer assumes. */
export const DIRECTION_VECTORS = Object.freeze({
  U: Object.freeze({ x: 0, y: -1 }),
  D: Object.freeze({ x: 0, y: 1 }),
  L: Object.freeze({ x: -1, y: 0 }),
  R: Object.freeze({ x: 1, y: 0 }),
});

/** What the plate of a command bound to the current node reads (LOFI §2.3). */
export const RELEASE_LABEL = 'release now';

// --- plate attachment (W-T41; LOFI §2.2 rule 3, §2.3, §2.5) -----------------

/**
 * Rules A and B: the plate continues the line it belongs to. It sits
 * `plateOffsetPx` beyond the end of its last segment, in that segment's own
 * direction, centred on the segment's line.
 */
export const PLATE_BEYOND = 'beyond';

/** Rule C: the pinwheel, a quarter-turn clockwise of the plate's own arm. */
export const PLATE_CW = 'cw';

/** The §2.5 mirror: counter-clockwise of the plate's own arm. */
export const PLATE_CCW = 'ccw';

// --- lifecycle --------------------------------------------------------------

/** No stroke is being guided. */
export const GUIDE_IDLE = 'idle';
/** The button is down and the dwell is being watched; nothing is drawn yet. */
export const GUIDE_ARMED = 'armed';
/** The dwell elapsed and the guide is on screen. */
export const GUIDE_VISIBLE = 'visible';

// --- what caused the bloom (FR-17 field 14) ---------------------------------

/**
 * The dwell ran from the **press**, before FR-01's capture ever armed: the
 * participant held the button still without attempting a stroke at all. In
 * analysis this is "asked before attempting" — the reading that supports
 * feedforward as *enabling* rather than as a training wheel.
 */
export const GUIDE_TRIGGER_PRESS_HOLD = 'press-hold';

/**
 * The dwell ran **during active capture**: the participant had already crossed
 * FR-01's gate and hesitated part-way through the stroke. In analysis this is
 * "started, then got stuck" — a recovery, not an opening move.
 */
export const GUIDE_TRIGGER_MID_STROKE = 'mid-stroke';

/**
 * The only two values FR-17 field 14 may read. Named, never a boolean: an
 * analyst reading `press-hold` / `mid-stroke` in an export a year from now does
 * not have to look up which way round a flag pointed.
 *
 * @type {ReadonlyArray<string>}
 */
export const GUIDE_TRIGGERS = Object.freeze([
  GUIDE_TRIGGER_PRESS_HOLD,
  GUIDE_TRIGGER_MID_STROKE,
]);

/** The stroke ended in a release (FR-09). */
export const HIDE_RELEASE = 'release';
/** The stroke was abandoned or cancelled (FR-16). */
export const HIDE_ABANDONED = 'abandoned';
/** The renderer itself was torn down. */
export const HIDE_DESTROYED = 'destroyed';

// --- class names (kept in step with guide.css) ------------------------------

/** The layer element: one per bloom, removed on release. */
export const CLASS_LAYER = 'prism-guide';
/** Added to the layer while a partially matched path is shown (SRS §5.1). */
export const CLASS_LAYER_MATCHED = 'prism-guide--matched';
/** One wrapper per reachable command. */
export const CLASS_ENTRY = 'prism-guide__entry';
/** A drawn arm segment of an entry's remaining path. */
export const CLASS_STEM = 'prism-guide__stem';
/** The opaque label plate at the end of an entry's path. */
export const CLASS_PLATE = 'prism-guide__plate';
/** The plate of a command that fires on release now (`path: []`). */
export const CLASS_PLATE_RELEASE = 'prism-guide__plate--release';
/** The remaining-path chip inside a plate. */
export const CLASS_PATH = 'prism-guide__path';
/** The command label inside a plate. */
export const CLASS_LABEL = 'prism-guide__label';
/** The consumed-prefix trail (SRS §5.1's "active (partially matched) path"). */
export const CLASS_TRAIL = 'prism-guide__trail';
/** One consumed segment of that trail. */
export const CLASS_TRAIL_SEGMENT = 'prism-guide__trail-segment';
/** The chip carrying the tokens already heard (LOFI §2.4). */
export const CLASS_CHIP = 'prism-guide__chip';

// --- small helpers ----------------------------------------------------------

/**
 * @param {unknown} value candidate
 * @param {string} where caller name, used in the error message
 * @returns {string} the validated string
 */
function requireName(value, where) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${where} must be a non-empty string`);
  }
  return value;
}

/**
 * @param {unknown} value candidate `{ x, y }`
 * @param {string} where caller name, used in the error message
 * @returns {{x: number, y: number}} a defensive copy
 */
function requirePoint(value, where) {
  const point = value === null || typeof value !== 'object' ? null : value;
  if (point === null || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new TypeError(`${where} must be a point with finite x and y`);
  }
  return { x: point.x, y: point.y };
}

/**
 * @param {unknown} tokens candidate token sequence
 * @param {string} where caller name, used in the error message
 * @returns {string[]} a defensive copy
 */
function requireTokens(tokens, where) {
  if (!Array.isArray(tokens)) throw new TypeError(`${where} must be an array of tokens`);
  return tokens.map((token) => requireName(token, `${where} entry`));
}

/**
 * FR-24's test, on its own: is the pointer back where the stroke started?
 *
 * Pure, so the rule can be read and tested without a renderer. "Within" is
 * inclusive, matching FR-01's reading of its gate from the other side — FR-01
 * arms on displacement *greater than* 10 px, so 10 px exactly is still "has not
 * moved", and coming back to it is still a return.
 *
 * @param {{x: number, y: number}} origin the `pointerdown` point
 * @param {{x: number, y: number}} point where the pointer is now
 * @param {number} [radiusPx=DEFAULT_CANCEL_RADIUS_PX] the FR-01 gate
 * @returns {boolean} whether the pointer is inside the radius
 */
export function isReturnToOrigin(origin, point, radiusPx = DEFAULT_CANCEL_RADIUS_PX) {
  const from = requirePoint(origin, 'isReturnToOrigin: origin');
  const to = requirePoint(point, 'isReturnToOrigin: point');
  if (!Number.isFinite(radiusPx) || radiusPx < 0) {
    throw new TypeError('isReturnToOrigin: radiusPx must be a non-negative number');
  }
  return Math.hypot(to.x - from.x, to.y - from.y) <= radiusPx;
}

/**
 * @param {{x: number, y: number}} v a direction vector
 * @returns {{x: number, y: number}} it, turned a quarter-turn clockwise on screen
 */
function perpCw(v) {
  return { x: -v.y, y: v.x };
}

/**
 * @param {{x: number, y: number}} v a direction vector
 * @returns {{x: number, y: number}} it, turned a quarter-turn counter-clockwise
 */
function perpCcw(v) {
  return { x: v.y, y: -v.x };
}

/**
 * Normalise a rectangle: `DOMRect`-shaped or `{x, y, width, height}`.
 *
 * @param {unknown} value candidate bounds
 * @returns {{left: number, top: number, right: number, bottom: number} | null} the rect, or null
 */
function normaliseBounds(value) {
  if (value === null || typeof value !== 'object') return null;
  const left = Number.isFinite(value.left) ? value.left : value.x;
  const top = Number.isFinite(value.top) ? value.top : value.y;
  const right = Number.isFinite(value.right) ? value.right : left + value.width;
  const bottom = Number.isFinite(value.bottom) ? value.bottom : top + value.height;
  if (![left, top, right, bottom].every(Number.isFinite)) return null;
  return { left, top, right, bottom };
}

/**
 * How far a plate box falls outside the drawable bounds. Zero means it fits.
 *
 * @param {{left: number, top: number, width: number, height: number}} box the plate
 * @param {{left: number, top: number, right: number, bottom: number} | null} bounds
 * @returns {number} total overflow in px
 */
function overflowOf(box, bounds) {
  if (bounds === null) return 0;
  return (
    Math.max(0, bounds.left - box.left) +
    Math.max(0, box.left + box.width - bounds.right) +
    Math.max(0, bounds.top - box.top) +
    Math.max(0, box.top + box.height - bounds.bottom)
  );
}

/**
 * Turn a plate anchor plus its outward direction into a placed plate. The
 * plate's corner nearest the origin sits on the anchor and the box grows
 * outward, which is what keeps it clear of every corridor (LOFI §2.2 rule 2).
 *
 * @param {{x: number, y: number}} point the anchor, in layer-local px
 * @param {{x: number, y: number}} grow the outward direction (signs only)
 * @param {Record<string, number>} geom the geometry in force
 * @returns {{x: number, y: number, translateX: number, translateY: number, box: object}} the placement
 */
function placeAt(point, grow, geom) {
  const translateX = grow.x < 0 ? -1 : 0;
  const translateY = grow.y < 0 ? -1 : 0;
  return {
    x: point.x,
    y: point.y,
    translateX,
    translateY,
    box: {
      left: point.x + translateX * geom.plateWidthPx,
      top: point.y + translateY * geom.plateHeightPx,
      width: geom.plateWidthPx,
      height: geom.plateHeightPx,
    },
  };
}

/**
 * Which rule attaches an entry's plate to its arm (W-T41; LOFI §2.2 rule 3 and
 * the §2.3 page diagram). Pure, and shared with the extension's viewport fit.
 *
 *   - Rule A: a depth-2 (or deeper) entry is an elbow, and its plate continues
 *     the elbow: `PLATE_BEYOND`.
 *   - Rule B: a single stroke whose stem also carries an elbow — some other
 *     entry in the same guide extends its tokens — would otherwise sit beside
 *     that elbow, so its plate continues the stem instead: `PLATE_BEYOND`.
 *   - Rule C: a single stroke on a stem with no elbows keeps the pinwheel:
 *     `PLATE_CW`.
 *
 * The answer is the same at every prefix the entry survives (FR-12): an entry
 * that extends this one shares every token this one has, so it survives any
 * prune this one survives. A pruned survivor therefore keeps its rule, and
 * with it its place.
 *
 * @param {ReadonlyArray<string>} tokens the entry's whole token sequence, from
 *   the root of the context's trie
 * @param {ReadonlyArray<ReadonlyArray<string>>} [siblings=[]] the whole token
 *   sequence of every entry in the same guide (the entry itself may be among them)
 * @returns {string} `PLATE_BEYOND` or `PLATE_CW`
 */
export function plateSideFor(tokens, siblings = []) {
  const own = requireTokens(tokens, 'plateSideFor: tokens');
  if (own.length >= 2) return PLATE_BEYOND;
  const others = Array.isArray(siblings) ? siblings : [];
  return others.some((other) => extendsTokens(other, own)) ? PLATE_BEYOND : PLATE_CW;
}

/**
 * @param {unknown} other a candidate token sequence
 * @param {ReadonlyArray<string>} tokens an entry's token sequence
 * @returns {boolean} whether `other` runs on past the end of `tokens` — an
 *   elbow leaving `tokens`' tip
 */
function extendsTokens(other, tokens) {
  return (
    Array.isArray(other) &&
    other.length > tokens.length &&
    tokens.every((token, index) => other[index] === token)
  );
}

/**
 * Attach a plate of the given size to the end of its arm. Pure, layer-local
 * px, and shared with the extension's viewport fit (one source of truth).
 *
 *   - `PLATE_BEYOND` (rules A, B): the anchor sits `offsetPx` past the tip
 *     along the last segment's direction. The box grows on in that direction
 *     and is centred across it (`translate` -50% on the perpendicular axis).
 *   - `PLATE_CW` / `PLATE_CCW` (rule C and the §2.5 mirror): the anchor sits
 *     `offsetPx` to that side of the tip, and the box grows outward along
 *     direction + perpendicular, so its corner nearest the origin is on the
 *     anchor and it stays clear of the corridors (LOFI §2.2 rule 2).
 *
 * `pulledPx` moves the plate back along its own line, toward the origin
 * (LOFI §2.5's pull-inward fallback).
 *
 * @param {{x: number, y: number}} tip the end of the arm's last segment
 * @param {{x: number, y: number}} direction that segment's unit vector
 * @param {string} side `PLATE_BEYOND`, `PLATE_CW` or `PLATE_CCW`
 * @param {{width: number, height: number}} size the plate box
 * @param {number} offsetPx the plate's distance from its own line
 * @param {number} [pulledPx=0] how far it is pulled back along its line
 * @returns {{x: number, y: number, translateX: number, translateY: number, box: object}}
 *   the anchor, the `translate` fractions, and the box they make
 */
export function plateAttachment(tip, direction, side, size, offsetPx, pulledPx = 0) {
  let x;
  let y;
  let translateX;
  let translateY;
  if (side === PLATE_BEYOND) {
    const out = offsetPx - pulledPx;
    x = tip.x + direction.x * out;
    y = tip.y + direction.y * out;
    // Along the line the box grows on, away from the tip; across it, centred.
    translateX = direction.x < 0 ? -1 : direction.x > 0 ? 0 : -0.5;
    translateY = direction.y < 0 ? -1 : direction.y > 0 ? 0 : -0.5;
  } else {
    const perp = side === PLATE_CCW ? perpCcw(direction) : perpCw(direction);
    x = tip.x - direction.x * pulledPx + perp.x * offsetPx;
    y = tip.y - direction.y * pulledPx + perp.y * offsetPx;
    translateX = direction.x + perp.x < 0 ? -1 : 0;
    translateY = direction.y + perp.y < 0 ? -1 : 0;
  }
  return {
    x,
    y,
    translateX,
    translateY,
    box: {
      left: x + translateX * size.width,
      top: y + translateY * size.height,
      width: size.width,
      height: size.height,
    },
  };
}

/**
 * How far a box crosses the bounds on the edge it is heading for — the one
 * side a pull back along `direction` can cure.
 *
 * @param {{left: number, top: number, width: number, height: number}} box the plate
 * @param {{x: number, y: number}} direction its line's direction
 * @param {{left: number, top: number, right: number, bottom: number} | null} bounds local bounds
 * @returns {number} px over that edge, or 0
 */
function leadingOverflow(box, direction, bounds) {
  if (bounds === null) return 0;
  if (direction.x > 0) return Math.max(0, box.left + box.width - bounds.right);
  if (direction.x < 0) return Math.max(0, bounds.left - box.left);
  if (direction.y > 0) return Math.max(0, box.top + box.height - bounds.bottom);
  return Math.max(0, bounds.top - box.top);
}

/**
 * Choose the plate placement for one arm (LOFI §2.2 rule 3, §2.3, §2.5).
 *
 * Rule C (`PLATE_CW`), unchanged: clockwise of its own arm; mirrored
 * counter-clockwise if that would cross the drawable edge; then either side
 * pulled inward along the arm, down to `minArmPx`.
 *
 * Rules A and B (`PLATE_BEYOND`): beyond the end of the line; then pulled back
 * along that same line by just what the edge needs, up to `beyondPullPx`; only
 * then mirrored, by rule C's four candidates. Corridors and the dead zone are
 * never sacrificed to fit a plate — the plate moves, the geometry does not.
 * If nothing fits, the least-overflowing candidate wins, deterministically.
 *
 * @param {{direction: {x: number, y: number}, end: {x: number, y: number}, length: number}} segment
 *   the last drawn segment of the entry
 * @param {string} side the entry's rule, from `plateSideFor`
 * @param {Record<string, number>} geom the geometry in force
 * @param {{left: number, top: number, right: number, bottom: number} | null} bounds local bounds
 * @param {number} beyondPullPx how far a `PLATE_BEYOND` plate may be pulled back
 * @returns {object} the chosen placement, with `side` and `pulled`
 */
function choosePlate(segment, side, geom, bounds, beyondPullPx) {
  const size = { width: geom.plateWidthPx, height: geom.plateHeightPx };
  const offset = geom.plateOffsetPx;
  /** @type {object[]} */
  const candidates = [];
  if (side === PLATE_BEYOND) {
    const beyond = plateAttachment(segment.end, segment.direction, PLATE_BEYOND, size, offset);
    candidates.push({ ...beyond, side: PLATE_BEYOND, pulled: false });
    const pulled = Math.min(leadingOverflow(beyond.box, segment.direction, bounds), beyondPullPx);
    if (pulled > 0) {
      candidates.push({
        ...plateAttachment(segment.end, segment.direction, PLATE_BEYOND, size, offset, pulled),
        side: PLATE_BEYOND,
        pulled: true,
      });
    }
  }
  // Pulling in shortens the arm but never below 8 px of drawn stem, which for
  // a first arm leaves the plate at `minArmPx` from the origin (LOFI §2.5).
  const pull = Math.max(0, segment.length - 8);
  for (const pulled of [0, pull]) {
    for (const mirror of [PLATE_CW, PLATE_CCW]) {
      candidates.push({
        ...plateAttachment(segment.end, segment.direction, mirror, size, offset, pulled),
        side: mirror,
        pulled: pulled > 0,
      });
    }
  }
  let best = candidates[0];
  let bestOverflow = overflowOf(best.box, bounds);
  for (const candidate of candidates.slice(1)) {
    if (bestOverflow === 0) break;
    const overflow = overflowOf(candidate.box, bounds);
    if (overflow < bestOverflow) {
      best = candidate;
      bestOverflow = overflow;
    }
  }
  return { ...best, overflow: bestOverflow };
}

/**
 * Choose the placement of the `release now` plate (LOFI §2.3): at the origin,
 * offset diagonally so it clears the dead zone and both corridors. Up-and-right
 * is the specified position; the other three quadrants exist only so the plate
 * can stay on screen.
 *
 * @param {Record<string, number>} geom the geometry in force
 * @param {{left: number, top: number, right: number, bottom: number} | null} bounds local bounds
 * @returns {object} the chosen placement
 */
function chooseReleasePlate(geom, bounds) {
  const quadrants = [
    { x: 1, y: -1 },
    { x: -1, y: -1 },
    { x: 1, y: 1 },
    { x: -1, y: 1 },
  ];
  let best = null;
  let bestOverflow = Infinity;
  for (const grow of quadrants) {
    const point = { x: grow.x * geom.releaseOffsetPx, y: grow.y * geom.releaseOffsetPx };
    const placed = { ...placeAt(point, grow, geom), side: 'release', pulled: false };
    const overflow = overflowOf(placed.box, bounds);
    if (overflow < bestOverflow) {
      best = placed;
      bestOverflow = overflow;
    }
    if (bestOverflow === 0) break;
  }
  return { ...best, overflow: bestOverflow };
}

/**
 * The origin-anchored polyline of one command: segment `i` runs along
 * `tokens[i]`, the first from `R0` out to `R1`, each later one continuing from
 * the previous elbow. This is the line the participant physically traces
 * (LOFI §2.1), which is why the remaining path can simply be its tail.
 *
 * @param {string[]} tokens the whole sequence from the root of the context trie
 * @param {Record<string, number>} geom the geometry in force
 * @returns {object[]} one entry per token, with `start`, `end`, `direction`, `length`
 */
function polylineOf(tokens, geom) {
  const segments = [];
  let cursor = { x: 0, y: 0 };
  tokens.forEach((token, index) => {
    const direction = DIRECTION_VECTORS[token];
    if (direction === undefined) {
      throw new TypeError(`layoutGuide: unknown direction token ${JSON.stringify(token)}`);
    }
    const length = index === 0 ? geom.armPx - geom.deadZonePx : geom.segmentPx;
    const start =
      index === 0
        ? { x: direction.x * geom.deadZonePx, y: direction.y * geom.deadZonePx }
        : cursor;
    const end = { x: start.x + direction.x * length, y: start.y + direction.y * length };
    segments.push({ token, index, direction, start, end, length });
    cursor = end;
  });
  return segments;
}

/**
 * The drawn rectangle of an axis-aligned segment.
 *
 * @param {object} segment one polyline segment
 * @param {number} thickness the drawn thickness in px
 * @returns {object} `{ x, y, width, height, orientation }` in layer-local px
 */
function rectOf(segment, thickness) {
  const horizontal = segment.direction.y === 0;
  const half = thickness / 2;
  return horizontal
    ? {
        x: Math.min(segment.start.x, segment.end.x),
        y: segment.start.y - half,
        width: Math.abs(segment.end.x - segment.start.x),
        height: thickness,
        orientation: 'horizontal',
      }
    : {
        x: segment.start.x - half,
        y: Math.min(segment.start.y, segment.end.y),
        width: thickness,
        height: Math.abs(segment.end.y - segment.start.y),
        orientation: 'vertical',
      };
}

// --- layout (pure; no DOM) --------------------------------------------------

/**
 * Turn a list of reachable commands into a drawable model, in layer-local
 * pixels measured from the stroke origin. Pure: no DOM, no clock, no globals,
 * so the geometry is testable on its own.
 *
 * The entries are whatever `trie.reachableFrom(context, prefix)` returned, in
 * that order (FR-11: every one of them, nothing added, nothing dropped).
 *
 * @param {object} [options]
 * @param {ReadonlyArray<object>} [options.entries] reachable entries, each with
 *   `command`, `path`, and optionally `tokens` and `label`
 * @param {ReadonlyArray<string>} [options.prefix] the tokens already consumed
 * @param {{x: number, y: number}} [options.anchor] the stroke origin, in client px
 * @param {Record<string, number>} [options.geometry] geometry overrides
 * @param {object} [options.bounds] drawable bounds in client px, or null
 * @param {(command: unknown) => string} [options.labelFor] command → label
 * @returns {object} the frozen layout model
 */
export function layoutGuide(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const geom = { ...GUIDE_GEOMETRY, ...(settings.geometry ?? {}) };
  const anchor = requirePoint(settings.anchor ?? { x: 0, y: 0 }, 'layoutGuide: anchor');
  const prefix = requireTokens(settings.prefix ?? [], 'layoutGuide: prefix');
  const source = Array.isArray(settings.entries) ? settings.entries : [];
  const labelFor = typeof settings.labelFor === 'function' ? settings.labelFor : String;

  const clientBounds = normaliseBounds(settings.bounds ?? null);
  const bounds =
    clientBounds === null
      ? null
      : {
          left: clientBounds.left - anchor.x,
          top: clientBounds.top - anchor.y,
          right: clientBounds.right - anchor.x,
          bottom: clientBounds.bottom - anchor.y,
        };

  const sequences = source.map((entry) => {
    const path = requireTokens(entry.path ?? [], 'layoutGuide: entry path');
    const tokens = requireTokens(entry.tokens ?? [...prefix, ...path], 'layoutGuide: entry tokens');
    return { path, tokens };
  });
  const allTokens = sequences.map((sequence) => sequence.tokens);

  const entries = source.map((entry, index) => {
    const { path, tokens } = sequences[index];
    const segments = polylineOf(tokens, geom);
    const remaining = segments.slice(prefix.length);
    const last = remaining[remaining.length - 1] ?? null;
    // W-T41: rule A, B or C, decided by the whole guide's vocabulary.
    const side = last === null ? null : plateSideFor(tokens, allTokens);
    // How far a rule A/B plate may come back along its line (LOFI §2.5). An
    // elbow (A) keeps the plate out of its parent's corridor; a stem with
    // elbows (B) keeps it clear of the elbows that leave its own tip.
    const extended = allTokens.some((other) => extendsTokens(other, tokens));
    const beyondPullPx =
      last === null
        ? 0
        : Math.max(
            0,
            extended
              ? geom.plateOffsetPx - geom.stemPx / 2
              : geom.plateOffsetPx + last.length - geom.corridorPx,
          );
    const plate =
      last === null
        ? chooseReleasePlate(geom, bounds)
        : choosePlate(last, side, geom, bounds, beyondPullPx);
    return Object.freeze({
      command: entry.command,
      label: typeof entry.label === 'string' ? entry.label : labelFor(entry.command),
      path,
      tokens,
      release: path.length === 0,
      pathText: path.length === 0 ? RELEASE_LABEL : path.join(','),
      segments: Object.freeze(
        remaining.map((segment) =>
          Object.freeze({ token: segment.token, index: segment.index, ...rectOf(segment, geom.stemPx) }),
        ),
      ),
      plate: Object.freeze({
        x: plate.x,
        y: plate.y,
        translateX: plate.translateX,
        translateY: plate.translateY,
        side: plate.side,
        pulled: plate.pulled,
        // Off its rule's own spot: mirrored, or pulled back along its line.
        clamped: (side !== null && plate.side !== side) || plate.pulled,
      }),
    });
  });

  // SRS §5.1: the partially matched path is what the system has already heard,
  // drawn once along the same origin-anchored polyline the entries continue.
  let trail = null;
  if (prefix.length > 0) {
    const consumed = polylineOf(prefix, geom);
    const lastConsumed = consumed[consumed.length - 1];
    trail = Object.freeze({
      tokens: Object.freeze([...prefix]),
      text: prefix.join(','),
      segments: Object.freeze(
        consumed.map((segment) =>
          Object.freeze({ token: segment.token, index: segment.index, ...rectOf(segment, geom.stemPx) }),
        ),
      ),
      chip: Object.freeze({
        x: (lastConsumed.start.x + lastConsumed.end.x) / 2,
        y: (lastConsumed.start.y + lastConsumed.end.y) / 2,
        text: prefix.join(','),
      }),
    });
  }

  return Object.freeze({
    anchor: Object.freeze(anchor),
    geometry: Object.freeze(geom),
    prefix: Object.freeze(prefix),
    trail,
    entries: Object.freeze(entries),
  });
}

// --- the renderer -----------------------------------------------------------

/**
 * @param {object} doc the injected document
 * @param {string} tag the tag name
 * @param {string} className the class list
 * @param {object | null} parent where to append it
 * @returns {object} the element
 */
function makeElement(doc, tag, className, parent) {
  const element = doc.createElement(tag);
  element.className = className;
  if (parent !== null) parent.appendChild(element);
  return element;
}

/**
 * @param {object} element the element to position
 * @param {{x: number, y: number, width?: number, height?: number}} rect layer-local px
 * @returns {void}
 */
function positionRect(element, rect) {
  element.style.left = `${rect.x}px`;
  element.style.top = `${rect.y}px`;
  if (rect.width !== undefined) element.style.width = `${rect.width}px`;
  if (rect.height !== undefined) element.style.height = `${rect.height}px`;
}

/**
 * The label of a command id, from the FR-08 command table.
 *
 * @param {unknown} command a command id
 * @returns {string} its label, or the id itself when unknown
 */
function defaultLabelFor(command) {
  const spec = typeof command === 'string' ? getCommand(command) : null;
  return spec === null ? String(command) : spec.label;
}

/**
 * Create the feedforward guide renderer.
 *
 * Wiring (the caller's job — the renderer installs no listeners of its own):
 *
 *   on press (FR-10) guide.beginStroke({ context: latch.matchingContext,
 *                                        origin: pressPoint,
 *                                        guideAllowed: latch.guideAllowed });
 *   on sample        guide.sample({ x: event.clientX, y: event.clientY });
 *   on release       guide.endStroke({ reason: HIDE_RELEASE });
 *   on abandonment   guide.endStroke({ reason: HIDE_ABANDONED });
 *
 * `beginStroke` belongs on `pointerdown` — the secondary-button press — and not
 * on FR-01's arm: the dwell no longer requires active capture (FR-10 as
 * amended). Nothing about that touches FR-02; the caller must not suppress the
 * menu because a guide is on screen.
 *
 * `origin` is the `pointerdown` point and nothing else (DECISIONS OQ-1).
 *
 * @param {object} options
 * @param {object} options.doc document-like, used only for `createElement`
 * @param {object} [options.layerParent=doc.body] where the layer is appended
 * @param {object} [options.win] window-like; supplies default drawable bounds
 * @param {{reachableFrom: Function}} [options.trie] the per-context tries
 * @param {boolean | (() => boolean)} [options.guideAllowed=true] FR-13: false in
 *   conditions A and C, where no layer is ever created
 * @param {number} [options.dwellMs=DEFAULT_DWELL_MS] FR-10 dwell time
 * @param {number} [options.dwellRadiusPx=DEFAULT_DWELL_RADIUS_PX] FR-10 radius
 * @param {number} [options.cancelRadiusPx=DEFAULT_CANCEL_RADIUS_PX] FR-24
 *   return-to-origin radius — FR-01's gate, not a new threshold
 * @param {Record<string, number>} [options.geometry] geometry overrides
 * @param {() => object} [options.getBounds] drawable bounds, in client px
 * @param {() => ReadonlyArray<string>} [options.getPrefix] the tokens consumed so
 *   far, read **once**, at bloom
 * @param {() => boolean} [options.isCaptureArmed] whether FR-01's capture is
 *   armed *right now*, read once at bloom to classify it (FR-17 field 14).
 *   Omit it and the renderer reads its own 10 px gate instead
 * @param {(command: unknown) => string} [options.labelFor] command → label
 * @param {(detail: object) => void} [options.onShow] called once per bloom
 * @param {(detail: object) => void} [options.onHide] called once per teardown
 * @param {(detail: object) => void} [options.onCancel] called on every
 *   return-to-origin (FR-24), in every condition — the owner of the prefix
 *   resets it here, and it is called *before* any repaint reads the prefix back
 * @param {() => number} [options.now=defaultNow] injectable clock; must agree
 *   with the injected timer
 * @param {(fn: Function, ms: number) => unknown} [options.setTimer] injectable timer
 * @param {(handle: unknown) => void} [options.clearTimer] injectable timer cancel
 * @returns {object} the frozen renderer
 */
export function createGuideRenderer(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const {
    doc,
    layerParent,
    win,
    trie = createVocabularyTrie(),
    guideAllowed = true,
    dwellMs = DEFAULT_DWELL_MS,
    dwellRadiusPx = DEFAULT_DWELL_RADIUS_PX,
    cancelRadiusPx = DEFAULT_CANCEL_RADIUS_PX,
    geometry,
    getBounds,
    getPrefix,
    isCaptureArmed,
    labelFor = defaultLabelFor,
    onShow,
    onHide,
    onCancel,
    now = defaultNow,
    setTimer,
    clearTimer,
  } = settings;

  if (doc === null || typeof doc !== 'object' || typeof doc.createElement !== 'function') {
    throw new TypeError('createGuideRenderer: a document with createElement is required');
  }
  if (trie === null || typeof trie !== 'object' || typeof trie.reachableFrom !== 'function') {
    throw new TypeError('createGuideRenderer: trie must expose reachableFrom(context, prefix)');
  }
  for (const [name, handler] of [
    ['onShow', onShow],
    ['onHide', onHide],
    ['onCancel', onCancel],
    ['getBounds', getBounds],
    ['getPrefix', getPrefix],
    ['isCaptureArmed', isCaptureArmed],
  ]) {
    if (handler !== undefined && typeof handler !== 'function') {
      throw new TypeError(`createGuideRenderer: ${name} must be a function`);
    }
  }
  if (typeof labelFor !== 'function' || typeof now !== 'function') {
    throw new TypeError('createGuideRenderer: labelFor and now must be functions');
  }
  if (!Number.isFinite(dwellMs) || dwellMs < 0) {
    throw new TypeError('createGuideRenderer: dwellMs must be a non-negative number');
  }
  if (!Number.isFinite(dwellRadiusPx) || dwellRadiusPx < 0) {
    throw new TypeError('createGuideRenderer: dwellRadiusPx must be a non-negative number');
  }
  if (!Number.isFinite(cancelRadiusPx) || cancelRadiusPx < 0) {
    throw new TypeError('createGuideRenderer: cancelRadiusPx must be a non-negative number');
  }

  const schedule =
    typeof setTimer === 'function' ? setTimer : (fn, ms) => globalThis.setTimeout(fn, ms);
  const unschedule =
    typeof clearTimer === 'function' ? clearTimer : (handle) => globalThis.clearTimeout(handle);
  const parentOf = () => layerParent ?? doc.body ?? null;

  let state = GUIDE_IDLE;
  /** @type {object | null} the per-stroke latch */
  let stroke = null;
  /** @type {object | null} the layer element, while one exists */
  let layer = null;
  /** @type {object | null} the layout model currently painted */
  let model = null;
  /** @type {unknown} the pending dwell timer */
  let timer = null;

  /** @returns {boolean} whether this renderer may draw at all (FR-13) */
  function resolveAllowed() {
    return typeof guideAllowed === 'function' ? guideAllowed() === true : guideAllowed === true;
  }

  /**
   * Which of the two events this bloom is (FR-17 field 14). Read once, at the
   * bloom, and never revised: a stroke that arms capture *after* the guide is
   * already up was still opened by a press-hold.
   *
   * @returns {string} `press-hold` or `mid-stroke`
   */
  function resolveTrigger() {
    const armed =
      typeof isCaptureArmed === 'function'
        ? isCaptureArmed() === true
        : stroke !== null && stroke.leftArmGate;
    return armed ? GUIDE_TRIGGER_MID_STROKE : GUIDE_TRIGGER_PRESS_HOLD;
  }

  /** @returns {object | null} the drawable bounds in client px */
  function resolveBounds() {
    if (typeof getBounds === 'function') return normaliseBounds(getBounds());
    if (win && Number.isFinite(win.innerWidth) && Number.isFinite(win.innerHeight)) {
      return { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
    }
    return null;
  }

  /** @returns {void} cancel any pending dwell timer */
  function stopTimer() {
    if (timer !== null) {
      unschedule(timer);
      timer = null;
    }
  }

  /**
   * @param {number} ms how long to wait
   * @returns {void}
   */
  function startTimer(ms) {
    stopTimer();
    timer = schedule(onDwellElapsed, ms);
  }

  /**
   * Paint the layer. Called exactly once per stroke, at bloom: the layer's
   * `left` / `top` are the stroke origin and are written here and nowhere else
   * (DECISIONS OQ-1).
   *
   * @param {object} painted the layout model
   * @returns {object} the layer element
   */
  function paint(painted) {
    const parent = parentOf();
    const element = makeElement(doc, 'div', CLASS_LAYER, null);
    element.setAttribute('data-prism-guide', 'layer');
    element.setAttribute('data-prism-context', stroke.context);
    // The guide is display-only: it must never take the pointer, the capture,
    // or a coalesced sample (LOFI §2.2 rule 4, FR-03). Set inline so the rule
    // holds even before the stylesheet loads.
    element.style.pointerEvents = 'none';
    element.style.position = 'fixed';
    element.style.left = `${painted.anchor.x}px`;
    element.style.top = `${painted.anchor.y}px`;
    element.setAttribute('aria-hidden', 'true');
    if (painted.trail !== null) element.className = `${CLASS_LAYER} ${CLASS_LAYER_MATCHED}`;

    if (painted.trail !== null) {
      const trail = makeElement(doc, 'div', CLASS_TRAIL, element);
      trail.setAttribute('data-prism-trail', painted.trail.text);
      for (const segment of painted.trail.segments) {
        positionRect(makeElement(doc, 'div', CLASS_TRAIL_SEGMENT, trail), segment);
      }
      const chip = makeElement(doc, 'span', CLASS_CHIP, trail);
      chip.textContent = painted.trail.chip.text;
      chip.style.left = `${painted.trail.chip.x}px`;
      chip.style.top = `${painted.trail.chip.y}px`;
    }

    for (const entry of painted.entries) {
      const node = makeElement(doc, 'div', CLASS_ENTRY, element);
      node.setAttribute('data-prism-command', String(entry.command));
      node.setAttribute('data-prism-path', entry.path.join(','));
      node.setAttribute('data-prism-tokens', entry.tokens.join(','));
      for (const segment of entry.segments) {
        positionRect(makeElement(doc, 'div', CLASS_STEM, node), segment);
      }
      const plate = makeElement(
        doc,
        'div',
        entry.release ? `${CLASS_PLATE} ${CLASS_PLATE_RELEASE}` : CLASS_PLATE,
        node,
      );
      plate.style.left = `${entry.plate.x}px`;
      plate.style.top = `${entry.plate.y}px`;
      plate.style.transform = `translate(${entry.plate.translateX * 100}%, ${
        entry.plate.translateY * 100
      }%)`;
      const path = makeElement(doc, 'span', CLASS_PATH, plate);
      path.textContent = entry.pathText;
      const label = makeElement(doc, 'span', CLASS_LABEL, plate);
      label.textContent = entry.label;
    }

    if (parent !== null) parent.appendChild(element);
    return element;
  }

  /**
   * The bloom (FR-10 + FR-11). Reads the current prefix once, asks the trie for
   * every command reachable from it in the active context, and draws them.
   *
   * @param {number} at when the dwell completed
   * @returns {object | null} the show detail, or null when nothing was drawn
   */
  function show(at) {
    if (state !== GUIDE_ARMED || stroke === null || !stroke.allowed) return null;

    const prefix =
      stroke.prefix ?? (typeof getPrefix === 'function' ? requireTokens(getPrefix(), 'getPrefix') : []);
    // Rendered verbatim: the trie already knows what is reachable (CONTEXT).
    const reachable = trie.reachableFrom(stroke.context, prefix);
    if (reachable.length === 0) {
      // Off-trie or empty context: there is nothing reachable to render, so
      // there is nothing to draw. Do not bloom an empty layer, and do not keep
      // re-asking — this stroke can never gain a branch it has already left.
      stroke.bloomFailed = true;
      return null;
    }

    model = layoutGuide({
      entries: reachable,
      prefix,
      anchor: stroke.origin,
      geometry,
      bounds: resolveBounds(),
      labelFor,
    });
    layer = paint(model);
    state = GUIDE_VISIBLE;
    stroke.shownAt = at;
    // FR-17 field 14: *why* it bloomed, decided here and latched for the stroke.
    stroke.trigger = resolveTrigger();

    const detail = Object.freeze({
      at,
      dwellMs,
      trigger: stroke.trigger,
      context: stroke.context,
      anchor: model.anchor,
      prefix: model.prefix,
      entries: model.entries,
      layer,
    });
    if (onShow) onShow(detail);
    return detail;
  }

  /**
   * FR-24: the pointer has come back to the press origin, so the stroke's
   * matched prefix goes back to the root of the context's trie.
   *
   * Order matters. The prefix belongs to whoever supplied it — the pruner, in
   * the testbed — so `onCancel` fires *first* and the owner clears it there;
   * only then can anything read the prefix back and find the root. A prefix
   * this renderer was latched with directly is cleared here, for the same
   * reason. The layer itself is not touched: repainting the full reachable set
   * into it is the pruner's swap (FR-12's code path, FR-24's trigger), and
   * re-blooming a second layer would contradict OQ-1's one-layer-per-stroke.
   *
   * @param {number} at when the returning sample arrived
   * @param {{x: number, y: number}} point that sample
   * @returns {object} the frozen cancel detail
   */
  function cancelToOrigin(at, point) {
    stroke.cancels += 1;
    stroke.cancelledAt = at;
    if (stroke.prefix !== null) stroke.prefix = [];
    const detail = Object.freeze({
      at,
      context: stroke.context,
      origin: Object.freeze({ ...stroke.origin }),
      point: Object.freeze({ ...point }),
      radiusPx: cancelRadiusPx,
      shown: state === GUIDE_VISIBLE,
      allowed: stroke.allowed,
      cancels: stroke.cancels,
    });
    if (onCancel) onCancel(detail);
    return detail;
  }

  /** @returns {void} the dwell timer's callback */
  function onDwellElapsed() {
    timer = null;
    if (state !== GUIDE_ARMED || stroke === null || !stroke.allowed) return;
    const elapsed = now() - stroke.dwellSince;
    if (elapsed + TIMER_TOLERANCE_MS < dwellMs) {
      // A host timer fired early: keep waiting for the rest of the 250 ms
      // rather than blooming before FR-10 allows it.
      startTimer(dwellMs - elapsed);
      return;
    }
    show(now());
  }

  /** @returns {void} remove the layer, if one was ever created */
  function removeLayer() {
    if (layer === null) return;
    const parent = layer.parentNode ?? parentOf();
    if (parent !== null && typeof parent.removeChild === 'function') {
      try {
        parent.removeChild(layer);
      } catch {
        // Already detached: the teardown contract is "gone", not "gone by
        // exactly this route".
      }
    }
    layer = null;
    model = null;
  }

  /**
   * @param {string} reason why the stroke ended
   * @param {number} at when
   * @returns {object} the teardown summary
   */
  function teardown(reason, at) {
    stopTimer();
    const shown = state === GUIDE_VISIBLE;
    const finished = stroke;
    removeLayer();
    state = GUIDE_IDLE;
    stroke = null;
    const summary = Object.freeze({
      reason,
      at,
      shown,
      context: finished === null ? null : finished.context,
      onsetAt: finished === null ? null : (finished.shownAt ?? null),
      // FR-17 field 14: null exactly where `onsetAt` is null — no bloom, no cause.
      onsetTrigger: finished === null ? null : (finished.trigger ?? null),
      // FR-24: how many times this stroke was taken back to its origin.
      cancels: finished === null ? 0 : finished.cancels,
    });
    if (finished !== null && onHide) onHide(summary);
    return summary;
  }

  return Object.freeze({
    /** @returns {string} idle / armed / visible */
    getState: () => state,

    /** @returns {boolean} whether the guide is on screen right now */
    isVisible: () => state === GUIDE_VISIBLE,

    /**
     * FR-13, in one call: false means no layer is ever created, for any dwell
     * of any length.
     *
     * @returns {boolean} whether this stroke (or, when idle, this renderer) may draw
     */
    isGuideAllowed: () => (stroke === null ? resolveAllowed() : stroke.allowed),

    /** @returns {object | null} the layer element, or null when none exists */
    getLayer: () => layer,

    /** @returns {object | null} the painted layout model, or null */
    getModel: () => model,

    /** @returns {ReadonlyArray<object>} the rendered entries, or `[]` */
    getEntries: () => (model === null ? [] : model.entries),

    /**
     * The one anchor (DECISIONS OQ-1): the `pointerdown` point this stroke was
     * begun with. It never becomes the tokenizer's advancing anchor and never
     * moves once the guide has bloomed.
     *
     * @returns {{x: number, y: number} | null} the stroke origin, or null when idle
     */
    getAnchor: () => (stroke === null ? null : { ...stroke.origin }),

    /** @returns {number | null} when the guide bloomed, for FR-17 field 13 */
    getOnsetAt: () => (stroke === null ? null : (stroke.shownAt ?? null)),

    /**
     * What caused the bloom, for FR-17 field 14: `press-hold` when the dwell ran
     * before FR-01's capture armed, `mid-stroke` when it ran during capture.
     * Null exactly when `getOnsetAt()` is null.
     *
     * @returns {string | null} the cause, or null while no guide has bloomed
     */
    getOnsetTrigger: () => (stroke === null ? null : (stroke.trigger ?? null)),

    /**
     * The thresholds in force: FR-10's two, plus FR-24's radius — which is
     * FR-01's gate and is reported so a reader can see that it is.
     *
     * @returns {{dwellMs: number, dwellRadiusPx: number, cancelRadiusPx: number}} them
     */
    getThresholds: () => Object.freeze({ dwellMs, dwellRadiusPx, cancelRadiusPx }),

    /** @returns {number} how many FR-24 cancels this stroke has taken back */
    getCancelCount: () => (stroke === null ? 0 : stroke.cancels),

    /**
     * Begin watching a stroke. Call this on the **secondary-button press**:
     * FR-10's dwell no longer requires active capture, so a press held still
     * blooms the guide without ever crossing FR-01's 10 px gate.
     *
     * @param {object} detail
     * @param {string} detail.context the context whose column is being matched
     *   (`matchingContext` under A-4, not necessarily the resolved one)
     * @param {{x: number, y: number}} detail.origin the `pointerdown` point —
     *   the anchor, and only ever this (DECISIONS OQ-1)
     * @param {{x: number, y: number}} [detail.point=origin] where the pointer is now
     * @param {ReadonlyArray<string>} [detail.prefix] tokens already consumed, if the
     *   caller would rather state them than supply `getPrefix`
     * @param {boolean} [detail.guideAllowed] FR-13 override for this stroke
     * @param {number} [detail.at] when the button went down
     * @returns {object} the stroke latch, as an immutable copy
     */
    beginStroke(detail = {}) {
      const source = detail === null || typeof detail !== 'object' ? {} : detail;
      if (state !== GUIDE_IDLE) teardown(HIDE_ABANDONED, now());

      const context = requireName(source.context, 'beginStroke: context');
      const origin = requirePoint(source.origin, 'beginStroke: origin');
      const at = Number.isFinite(source.at) ? source.at : now();
      const allowed =
        source.guideAllowed === undefined ? resolveAllowed() : source.guideAllowed === true;

      const from =
        source.point === undefined ? origin : requirePoint(source.point, 'beginStroke: point');
      stroke = {
        context,
        origin,
        allowed,
        startedAt: at,
        dwellFrom: from,
        dwellSince: at,
        prefix: source.prefix === undefined ? null : requireTokens(source.prefix, 'beginStroke: prefix'),
        shownAt: null,
        // FR-17 field 14: filled at the bloom, and only there.
        trigger: null,
        // The fallback reading of FR-01's arm, for a caller that supplies no
        // `isCaptureArmed`: sticky, because a stroke that has crossed the gate
        // stays captured even while the pointer sits back near its origin.
        leftArmGate: !isReturnToOrigin(origin, from, cancelRadiusPx),
        bloomFailed: false,
        // FR-24: a cancel is a *return*, so the pointer has to have left the
        // radius first. A press that never leaves it cancels nothing.
        awayFromOrigin: !isReturnToOrigin(origin, from, cancelRadiusPx),
        cancels: 0,
        cancelledAt: null,
      };
      state = GUIDE_ARMED;

      // FR-13: in A and C no timer is armed, so nothing can ever ask for a
      // layer. The layer is not created and not hidden — it never exists.
      if (allowed) startTimer(dwellMs);
      return Object.freeze({
        context,
        origin: Object.freeze({ ...origin }),
        allowed,
        startedAt: at,
        prefix: stroke.prefix === null ? null : Object.freeze([...stroke.prefix]),
      });
    },

    /**
     * Report a pointer sample. Two independent readings come out of it.
     *
     * FR-10 — movement of 5 px or more restarts the dwell window; anything
     * smaller lets it run. Once the guide is visible that half is a no-op: the
     * guide stays put and stays open until the stroke ends (LOFI §2.1), and in
     * a guide-off condition it never runs at all (FR-13).
     *
     * FR-24 — the distance back to the press origin. Once the pointer has left
     * the 10 px radius, the first sample back inside it cancels: the prefix
     * returns to the root of the trie. This half runs whether or not the guide
     * is visible **and whether or not it is allowed**, because taking a stroke
     * back is recognition behaviour and conditions A and C must recognise
     * exactly as B and D do. The pointer has to leave again before a second
     * cancel can fire, so sitting on the origin does not repeat.
     *
     * @param {{x: number, y: number, at?: number}} point the pointer, in client px
     * @returns {{state: string, dwellMs: number, restarted: boolean, cancelled: boolean}}
     *   what happened
     */
    sample(point) {
      if (state === GUIDE_IDLE || stroke === null) {
        return Object.freeze({ state, dwellMs: 0, restarted: false, cancelled: false });
      }
      const p = requirePoint(point, 'sample: point');
      const at = Number.isFinite(point.at) ? point.at : now();

      // FR-24, first: decide it before the dwell, so the cancel detail reports
      // the state the sample arrived in.
      let cancelled = false;
      if (!isReturnToOrigin(stroke.origin, p, cancelRadiusPx)) {
        stroke.awayFromOrigin = true;
        stroke.leftArmGate = true;
      } else if (stroke.awayFromOrigin) {
        stroke.awayFromOrigin = false;
        cancelled = true;
      }

      let restarted = false;
      let elapsed = 0;
      if (state === GUIDE_ARMED && stroke.allowed) {
        const moved = Math.hypot(p.x - stroke.dwellFrom.x, p.y - stroke.dwellFrom.y);
        // "less than 5 px" — a move of exactly the radius is not still.
        restarted = moved >= dwellRadiusPx;
        if (restarted) {
          stroke.dwellFrom = p;
          stroke.dwellSince = at;
          startTimer(dwellMs);
        }
        elapsed = at - stroke.dwellSince;
      }

      if (cancelled) cancelToOrigin(at, p);
      return Object.freeze({ state, dwellMs: elapsed, restarted, cancelled });
    },

    /**
     * End the stroke: on release (FR-09) and on abandonment (FR-16) alike. The
     * layer is removed from the DOM, not merely hidden, and the dwell timer is
     * cancelled.
     *
     * @param {{reason?: string, at?: number}} [detail] why and when
     * @returns {object} the teardown summary
     */
    endStroke(detail = {}) {
      const source = detail === null || typeof detail !== 'object' ? {} : detail;
      const at = Number.isFinite(source.at) ? source.at : now();
      if (state === GUIDE_IDLE && stroke === null) {
        return Object.freeze({
          reason: source.reason ?? HIDE_RELEASE,
          at,
          shown: false,
          context: null,
          onsetAt: null,
          onsetTrigger: null,
          cancels: 0,
        });
      }
      return teardown(source.reason ?? HIDE_RELEASE, at);
    },

    /**
     * Drop everything: pending timer, layer, latch.
     *
     * @returns {object} the teardown summary
     */
    destroy() {
      return teardown(HIDE_DESTROYED, now());
    },
  });
}
