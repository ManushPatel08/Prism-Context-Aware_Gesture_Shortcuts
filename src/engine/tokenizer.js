/**
 * PRISM direction tokenizer — SRS §3.1 FR-04.
 *
 * Converts a raw pointer path into a canonical direction-token sequence:
 * a token is emitted whenever displacement from the last anchor *exceeds*
 * the threshold, snapped to the nearest of U, D, L, R, and a token equal to
 * the immediately preceding one is never appended.
 *
 * Pure and deterministic (NFR-10): no DOM, no browser globals, no timers, no
 * randomness, no I/O. The same samples always yield the same sequence, so the
 * Node replay harness and the browser engine agree exactly. The module takes
 * plain data only (CONTEXT: engine code must run in Node and in a browser).
 *
 * Coordinate convention: CSS pixels, x grows right and y grows *downward*
 * (standard PointerEvent client coordinates). Hence dy > 0 snaps to 'D'.
 */

/**
 * Default token displacement threshold, in CSS pixels.
 *
 * SRS A-1: 34 px is a starting value that may be tuned during piloting without
 * changing requirement structure. It is therefore a factory parameter, never a
 * literal at the comparison site.
 */
export const DEFAULT_TOKEN_THRESHOLD_PX = 34;

/** The four canonical direction tokens, in a fixed order. */
export const DIRECTIONS = Object.freeze(['U', 'D', 'L', 'R']);

/**
 * @typedef {'U' | 'D' | 'L' | 'R'} Direction
 * @typedef {{ x: number, y: number }} Sample a pointer sample in CSS pixels
 */

/**
 * Snap a displacement vector to the nearest of U, D, L, R.
 *
 * The nearest direction is the one whose axis dominates: horizontal when
 * |dx| > |dy|, vertical when |dy| > |dx|.
 *
 * DIAGONAL TIE-BREAK RULE (exact 45°, i.e. |dx| === |dy|): the VERTICAL axis
 * wins — the token is 'D' when dy > 0 and 'U' when dy < 0. At exactly 45° both
 * candidates are equidistant, so "nearest" does not decide; a fixed winner is
 * chosen instead of any input-dependent or floating-point-sensitive rule so
 * that replaying the same path can never diverge (NFR-10). Vertical is the
 * winner because the vocabulary's first tokens are vertical strokes (SRS §3.1
 * FR-04 acceptance stroke starts with D), so ties bias toward the stroke the
 * user most likely intended to start.
 *
 * A zero vector never reaches this function: it cannot exceed a positive
 * threshold.
 *
 * @param {number} dx displacement along x (positive = right)
 * @param {number} dy displacement along y (positive = down)
 * @returns {Direction} the snapped direction token
 */
function snapDirection(dx, dy) {
  if (Math.abs(dy) >= Math.abs(dx)) {
    return dy > 0 ? 'D' : 'U';
  }
  return dx > 0 ? 'R' : 'L';
}

/**
 * Validate one sample and copy it, so later mutation of the caller's object
 * cannot change tokenizer state.
 *
 * @param {Sample} sample
 * @returns {Sample} a defensive copy with finite coordinates
 * @throws {TypeError} when the sample is not an object with finite x and y
 */
function readSample(sample) {
  if (sample === null || typeof sample !== 'object') {
    throw new TypeError(`tokenizer: sample must be an object with x and y, got ${String(sample)}`);
  }
  const { x, y } = /** @type {Sample} */ (sample);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new TypeError(
      `tokenizer: sample x and y must be finite numbers, got (${String(x)}, ${String(y)})`,
    );
  }
  return { x, y };
}

/**
 * @typedef {object} Tokenizer
 * @property {number} thresholdPx the displacement threshold in use, in CSS px
 * @property {(sample: Sample) => (Direction | null)} push feed one sample;
 *   returns the token emitted by this sample, or null when none was emitted
 * @property {() => Direction[]} getSequence a copy of the accumulated sequence
 * @property {() => (Direction | null)} getLastToken the most recent token
 * @property {() => void} reset clear the sequence and the anchor (back to idle)
 * @property {(anchorPoint?: Sample) => void} resetSequence clear the sequence —
 *   and with it the duplicate-suppression memory — without ending the stroke,
 *   optionally re-anchoring at `anchorPoint` (FR-24)
 */

/**
 * Create a direction tokenizer.
 *
 * Samples are fed one at a time with `push`. The first sample only sets the
 * anchor. Every later sample is measured against the last anchor; when the
 * displacement exceeds `thresholdPx` the anchor moves to that sample and a
 * snapped token is produced. The anchor advances even when the token is
 * suppressed as a duplicate — that is what makes a long wavering stroke in one
 * direction collapse to a single token (SRS §3.1 FR-04).
 *
 * @param {{ thresholdPx?: number }} [options]
 * @param {number} [options.thresholdPx=DEFAULT_TOKEN_THRESHOLD_PX] displacement
 *   threshold in CSS pixels; must be a positive finite number (SRS A-1)
 * @returns {Tokenizer} a frozen tokenizer with private state
 * @throws {TypeError} when `thresholdPx` is not a positive finite number
 */
export function createTokenizer({ thresholdPx = DEFAULT_TOKEN_THRESHOLD_PX } = {}) {
  if (!Number.isFinite(thresholdPx) || thresholdPx <= 0) {
    throw new TypeError(
      `createTokenizer: thresholdPx must be a positive finite number, got ${String(thresholdPx)}`,
    );
  }

  // Compared as squared distances: same ordering as the Euclidean distance,
  // but without a square root, so the comparison stays exact for integer input.
  const thresholdSquared = thresholdPx * thresholdPx;

  /** @type {Sample | null} */
  let anchor = null;
  /** @type {Direction[]} */
  const sequence = [];

  return Object.freeze({
    thresholdPx,

    push(sample) {
      const point = readSample(sample);

      if (anchor === null) {
        anchor = point;
        return null;
      }

      const dx = point.x - anchor.x;
      const dy = point.y - anchor.y;

      // FR-04: emit only when displacement *exceeds* the threshold.
      if (dx * dx + dy * dy <= thresholdSquared) {
        return null;
      }

      anchor = point;
      const token = snapDirection(dx, dy);

      // FR-04: never emit a token equal to the immediately preceding token.
      if (sequence.length > 0 && sequence[sequence.length - 1] === token) {
        return null;
      }

      sequence.push(token);
      return token;
    },

    getSequence() {
      return sequence.slice();
    },

    getLastToken() {
      return sequence.length > 0 ? sequence[sequence.length - 1] : null;
    },

    reset() {
      anchor = null;
      sequence.length = 0;
    },

    /**
     * FR-24: clear the sequence *mid-stroke*, without ending the stroke.
     *
     * The sequence is also FR-04's duplicate-suppression memory — every token
     * is compared against `sequence[sequence.length - 1]` — so emptying it
     * clears both at once, and the next token is emitted whatever direction it
     * is, the direction the last one travelled included. That is precisely what
     * a return-to-origin needs: the return itself emits an opposite token, and
     * a cancel that left that token remembered would swallow an identical first
     * token from the fresh stroke.
     *
     * Unlike `reset()` the anchor is *not* dropped, so capture keeps running
     * and no sample is spent re-anchoring. Pass `anchorPoint` to move it — the
     * cancel passes the press origin, which is where the pointer has returned
     * to and the one point the guide is drawn from.
     *
     * Nothing else changes: the threshold, the snap and the suppression rule
     * are exactly as they were.
     *
     * @param {Sample} [anchorPoint] where to measure from next; omit to keep
     *   the current anchor
     * @returns {void}
     * @throws {TypeError} when `anchorPoint` is given but is not a finite point
     */
    resetSequence(anchorPoint) {
      sequence.length = 0;
      if (anchorPoint !== undefined) anchor = readSample(anchorPoint);
    },
  });
}

/**
 * Tokenize a whole path in one call — a thin wrapper over `createTokenizer`
 * for scripted replays and tests.
 *
 * @param {Iterable<Sample>} samples pointer samples in capture order
 * @param {{ thresholdPx?: number }} [options] same options as `createTokenizer`
 * @returns {Direction[]} the resulting token sequence
 */
export function tokenizePath(samples, options) {
  const tokenizer = createTokenizer(options);
  for (const sample of samples) {
    tokenizer.push(sample);
  }
  return tokenizer.getSequence();
}
