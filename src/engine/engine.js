/**
 * PRISM gesture engine — the orchestrator.
 *
 * Wires the three Phase 2 parts together and owns nothing they already own:
 *
 *   trigger-controller.js  right-drag arming, the context-menu gate, coalesced
 *                          sample capture                    (FR-01/02/03, A-8)
 *   tokenizer.js           samples -> direction tokens                 (FR-04)
 *   trie.js                tokens -> command, per context        (FR-07/FR-05)
 *
 * and adds the one decision that belongs to neither: *when* a command runs.
 * FR-09 — the matched command executes on release of the secondary button and
 * never while it is held. FR-05 — a release on a sequence that matches nothing
 * in the active context executes nothing and leaves the engine idle.
 *
 * CONTEXT IS PASSED IN. `context` / `setContext` supply the active context, and
 * the context is frozen at press time, so a stroke is always matched against
 * the context it started in. Deriving the context from the DOM is FR-06,
 * Phase 3; this module must not grow that.
 *
 * DOM BY INJECTION: the engine touches no global. With a synthetic event
 * source it is fully drivable under Node, which is what the unit tests and the
 * replay harness rely on.
 */

import { DEFAULT_TOKEN_THRESHOLD_PX, createTokenizer } from './tokenizer.js';
import { MATCH_EXACT, createPhase2Trie } from './trie.js';
import {
  DEFAULT_MOVE_THRESHOLD_PX,
  STATE_CAPTURING,
  STATE_IDLE,
  STATE_PENDING,
  createEventLog,
  createTriggerController,
  defaultNow,
} from './trigger-controller.js';

export { STATE_CAPTURING, STATE_IDLE, STATE_PENDING };

/** The context used when the caller supplies none. */
export const DEFAULT_CONTEXT = 'page';

/**
 * @param {unknown} context candidate context name
 * @param {string} where caller name, used in the error message
 * @returns {string} the validated context name
 */
function requireContext(context, where) {
  if (typeof context !== 'string' || context.length === 0) {
    throw new TypeError(`${where}: context must be a non-empty string`);
  }
  return context;
}

/**
 * @typedef {object} StrokeResult
 * @property {'exact' | 'prefix' | 'none' | 'unarmed'} status outcome of the
 *   release: the trie status, or `unarmed` when the press never became a stroke
 * @property {string} context the context the stroke started in
 * @property {string[]} tokens the accumulated token sequence
 * @property {unknown} command the command bound to the sequence, or null
 * @property {boolean} executed whether a command was executed for this release
 * @property {string | null} error the command handler's error message, if any
 */

/**
 * Create a gesture engine over an injected DOM surface.
 *
 * @param {object} options
 * @param {object} options.target element-like source of pointer events
 * @param {object} [options.contextMenuTarget=target] where the `contextmenu`
 *   gate is installed — normally the document (FR-02)
 * @param {ReturnType<typeof createPhase2Trie>} [options.trie] the per-context
 *   tries to match against; defaults to the Phase 2 fixture vocabulary
 * @param {string} [options.context=DEFAULT_CONTEXT] the active context, passed
 *   in — never resolved from the DOM in Phase 2
 * @param {(detail: {command: unknown, context: string, tokens: string[], detail: object}) => void} [options.onCommand]
 *   invoked exactly once per matched release (FR-09); exceptions are caught and
 *   logged, never thrown at the DOM
 * @param {(detail: {token: string, sequence: string[], context: string}) => void} [options.onToken]
 *   invoked for each emitted token — the hook the Phase 4 guide will use
 * @param {(result: StrokeResult) => void} [options.onResult] invoked once per
 *   release, matched or not
 * @param {number} [options.tokenThresholdPx=DEFAULT_TOKEN_THRESHOLD_PX] FR-04
 *   displacement threshold
 * @param {number} [options.moveThresholdPx=DEFAULT_MOVE_THRESHOLD_PX] FR-01 /
 *   FR-02 gate
 * @param {boolean} [options.usePointerCapture=true] capture the pointer on arm
 * @param {() => number} [options.now=defaultNow] injectable clock
 * @param {number} [options.logLimit] how many log entries to keep
 * @returns {object} the frozen engine
 */
export function createEngine(options = {}) {
  const {
    target,
    contextMenuTarget,
    trie = createPhase2Trie(),
    context = DEFAULT_CONTEXT,
    onCommand,
    onToken,
    onResult,
    tokenThresholdPx = DEFAULT_TOKEN_THRESHOLD_PX,
    moveThresholdPx = DEFAULT_MOVE_THRESHOLD_PX,
    usePointerCapture = true,
    now = defaultNow,
    logLimit,
  } = options;

  if (trie === null || typeof trie !== 'object' || typeof trie.lookup !== 'function') {
    throw new TypeError('createEngine: trie must expose a lookup(context, tokens) function');
  }
  for (const [name, handler] of [
    ['onCommand', onCommand],
    ['onToken', onToken],
    ['onResult', onResult],
  ]) {
    if (handler !== undefined && typeof handler !== 'function') {
      throw new TypeError(`createEngine: ${name} must be a function`);
    }
  }

  let activeContext = requireContext(context, 'createEngine');
  /** @type {StrokeResult | null} */
  let lastResult = null;

  const log = createEventLog(logLimit === undefined ? { now } : { limit: logLimit, now });
  const tokenizer = createTokenizer({ thresholdPx: tokenThresholdPx });

  /**
   * Run the command handler for a matched release. Errors are captured and
   * logged: a throwing command must not break the engine's return to idle, and
   * the log has to show what happened.
   *
   * @param {{ command: unknown, context: string, tokens: string[] }} match
   * @param {object} releaseDetail the controller's release detail
   * @returns {StrokeResult} the recorded result
   */
  function execute(match, releaseDetail) {
    const handled = typeof onCommand === 'function';
    let executed = handled;
    let error = null;

    if (handled) {
      try {
        onCommand({
          command: match.command,
          context: match.context,
          tokens: match.tokens,
          detail: releaseDetail,
        });
      } catch (thrown) {
        executed = false;
        error = thrown && thrown.message ? String(thrown.message) : String(thrown);
      }
    }

    log.record('execute', {
      command: match.command,
      context: match.context,
      tokens: match.tokens,
      handled,
      executed,
      error,
    });

    return {
      status: MATCH_EXACT,
      context: match.context,
      tokens: match.tokens,
      command: match.command,
      executed,
      error,
    };
  }

  /**
   * FR-09 / FR-05: the single commit point. Called by the controller *after*
   * the state has returned to idle, so nothing here can run while the button
   * is held, and an unmatched sequence simply ends the stroke.
   *
   * @param {object} releaseDetail the controller's release detail
   * @returns {void}
   */
  function commit(releaseDetail) {
    const tokens = tokenizer.getSequence();
    const strokeContext = releaseDetail.context ?? activeContext;

    if (!releaseDetail.armed) {
      // The gate was never crossed: this was a right-click, not a gesture
      // (FR-01), and the native menu was let through (FR-02).
      log.record('no-capture', {
        context: strokeContext,
        distancePx: releaseDetail.distancePx,
        pathPointCount: releaseDetail.pathPointCount,
      });
      lastResult = {
        status: 'unarmed',
        context: strokeContext,
        tokens,
        command: null,
        executed: false,
        error: null,
      };
    } else {
      // FR-07: matched only against the trie of the context the stroke began in.
      const match = trie.lookup(strokeContext, tokens);
      if (match.status === MATCH_EXACT) {
        log.record('match', {
          context: strokeContext,
          tokens: match.tokens,
          status: match.status,
          command: match.command,
        });
        lastResult = execute(match, releaseDetail);
      } else {
        // FR-05: a prefix or an off-trie sequence is not a match. Execute
        // nothing; the engine is already idle.
        log.record('no-match', {
          context: strokeContext,
          tokens: match.tokens,
          status: match.status,
        });
        lastResult = {
          status: match.status,
          context: strokeContext,
          tokens: match.tokens,
          command: null,
          executed: false,
          error: null,
        };
      }
    }

    tokenizer.reset();
    if (onResult) onResult(lastResult);
  }

  const controller = createTriggerController({
    target,
    contextMenuTarget,
    moveThresholdPx,
    usePointerCapture,
    log,
    now,
    // Phase 2: the context is supplied, not derived from the event target.
    getContext: () => activeContext,

    onPress() {
      tokenizer.reset();
      lastResult = null;
    },

    // FR-03 -> FR-04: every captured sample reaches the tokenizer, in order.
    onSample(sample) {
      const token = tokenizer.push(sample);
      if (token === null) return;
      const sequence = tokenizer.getSequence();
      log.record('token', { token, sequence, context: controller.getStrokeContext() });
      if (onToken) onToken({ token, sequence, context: controller.getStrokeContext() });
    },

    onRelease: commit,

    onCancel() {
      // Abandoned mid-stroke: nothing executes, and the sequence is dropped.
      tokenizer.reset();
      lastResult = null;
    },
  });

  return Object.freeze({
    /** The trigger controller, exposed for the browser verification page. */
    controller,
    /** The per-context tries in use. */
    trie,
    tokenThresholdPx: tokenizer.thresholdPx,
    moveThresholdPx: controller.moveThresholdPx,

    attach: () => controller.attach(),
    detach: () => controller.detach(),
    isAttached: () => controller.isAttached(),

    /** @returns {'idle' | 'pending' | 'capturing'} the inspectable state */
    getState: () => controller.getState(),

    /** @returns {string} the context the next stroke will use */
    getContext: () => activeContext,

    /** @returns {string | null} the context the current stroke started in */
    getStrokeContext: () => controller.getStrokeContext(),

    /**
     * Set the active context. Takes effect from the next press: a stroke in
     * flight keeps the context it started in.
     *
     * @param {string} next the context name
     * @returns {void}
     */
    setContext(next) {
      const value = requireContext(next, 'setContext');
      if (value === activeContext) return;
      const from = activeContext;
      activeContext = value;
      log.record('context', { from, to: value });
    },

    /** @returns {string[]} the tokens accumulated so far in this stroke */
    getSequence: () => tokenizer.getSequence(),

    /**
     * FR-24 — the return-to-origin cancel, on the engine because the tokenizer
     * is the engine's.
     *
     * Drops the tokens this stroke has spelled so far **and** FR-04's
     * duplicate-suppression memory with them, without ending the stroke or
     * re-arming capture: the button is still down, the controller is still
     * capturing, and the very next token is emitted whatever direction it is —
     * including the direction the return itself travelled, which is exactly the
     * token FR-04 would otherwise swallow.
     *
     * Nothing else moves. Tokenization, the thresholds and the match on release
     * are unchanged; the release simply matches whatever the sequence holds at
     * that moment, so a cancelled stroke with nothing drawn since matches
     * nothing and executes nothing (FR-05), exactly as a fresh one would.
     *
     * @param {{x: number, y: number}} [anchorPoint] where the tokenizer should
     *   measure from next — the press origin, for a return-to-origin. Omitted,
     *   the current anchor stands.
     * @returns {void}
     */
    resetSequence(anchorPoint) {
      tokenizer.resetSequence(anchorPoint);
    },

    /** @returns {{x: number, y: number, t: number}[]} FR-03 path points */
    getSamples: () => controller.getSamples(),
    getSampleCount: () => controller.getSampleCount(),
    getMaxDistancePx: () => controller.getMaxDistancePx(),
    isCoalescedSupported: () => controller.isCoalescedSupported(),

    /** @returns {StrokeResult | null} the outcome of the last release */
    getLastResult: () => lastResult,

    /** @returns {object[]} a copy of the structured event log */
    getLog: () => log.entries(),
    getLogByType: (type) => log.byType(type),
    getLastLogEntry: (type) => log.last(type),
    clearLog: () => log.clear(),

    /** Abandon any stroke, clear the sequence, and return to idle. */
    reset() {
      controller.reset();
      tokenizer.reset();
      lastResult = null;
    },
  });
}
