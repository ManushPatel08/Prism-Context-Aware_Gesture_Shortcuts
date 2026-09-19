/**
 * PRISM trial engine — prompting, advancement and the consent gate
 * (SRS FR-16, FR-17, NFR-07; STUDY-PROTOCOL §3.4, §6.3, §9.3;
 * DECISIONS Q3, Q4, Q5, Q6).
 *
 * WHAT IT DOES
 *
 * One prompt at a time, naming the command *and* the target context (FR-16,
 * DECISIONS Q6: "Close tab — start on an image" — the target is a location, and
 * it is prompted in the fixed conditions too, so A/B and C/D carry the same
 * target distribution). The trial advances when the participant executes any
 * complete gesture **or** abandons the stroke; both paths write one record
 * through `logger.js`, so a 10-trial block presents exactly 10 prompts and
 * leaves exactly 10 records.
 *
 * THE CONDITION COMES FROM THE STROKE'S LATCH, NOT FROM "NOW"
 *
 * At press the engine latches the condition and the DOM-resolved context in
 * `conditions.js` (`beginStroke`) and logs `stroke.condition` /
 * `stroke.resolvedContext` at release. It never re-reads the active condition
 * after the trial ends: the experimenter may switch condition at any moment
 * (FR-15) and a switch that lands between the press and the record would
 * mis-attribute the trial. The latch is also where the guide onset comes from
 * (FR-17 field 13), which is why it is empty in A and C by construction.
 *
 * ABANDONMENT (protocol §9.3, DECISIONS Q3 and Q4)
 *
 * A release on a sequence that matches nothing — or a release with no token at
 * all, or a cancelled stroke — is a trial, not a non-event. It logs an explicit
 * empty token array, `executedCommand: 'none'`, and scores incorrect. The trial
 * advances exactly as a completed one does; nothing is re-prompted.
 *
 * PRACTICE IS A PHASE, NOT A MODE (DECISIONS Q5)
 *
 * A practice block is an ordinary block with `phase: 'practice'`. It is logged
 * through the same path and excluded from analysis by `logger.getCounts()`.
 * There is no second, non-logging code path to verify.
 *
 * NUMBERING (protocol §3.4)
 *
 * The logger owns one counter for the session. Blocks do not reset it, so a
 * re-run block (§9.2) stays distinguishable.
 *
 * CONSENT (NFR-07)
 *
 * `startSession()` refuses until consent is recorded, and every block, prompt
 * and stroke refuses while the session has not started. No trial can run first.
 *
 * DOM-FREE. The engine is driven by calls, not by events: the page wires
 * `engine.js`'s press and release hooks to `beginStroke` / `completeStroke`.
 * That keeps the whole trial protocol testable under plain Node.
 */

import { CONTEXTS } from '../engine/context-resolver.js';
import { getCommand } from './commands.js';
import { EXECUTED_NONE, PHASES, PHASE_PRACTICE, PHASE_TEST } from './logger.js';

export { PHASE_PRACTICE, PHASE_TEST };

/**
 * How a target context is named in a prompt (FR-16: "command name and target
 * context"; DECISIONS Q6 for the wording).
 *
 * @type {Readonly<Record<string, string>>}
 */
export const CONTEXT_PROMPT_LABELS = Object.freeze({
  page: 'the page body',
  link: 'a link',
  image: 'an image',
  selection: 'a selection',
});

/** `startSession()` refused: NFR-07 requires consent first. */
export const CONSENT_REQUIRED = 'consent-required';
/** `startSession()` was called again on a session that is already running. */
export const SESSION_ALREADY_STARTED = 'already-started';

/** @returns {number} wall-clock milliseconds */
function defaultNow() {
  return Date.now();
}

/**
 * @typedef {object} Prompt
 * @property {number} trialNumber the session-continuous number this trial will log
 * @property {string} phase `practice` or `test`
 * @property {number} blockIndex 1-based block number within the session
 * @property {string | null} blockLabel the experimenter's label for the block
 * @property {number} indexInBlock 1-based position within the block
 * @property {number} blockTrialCount how many trials the block holds
 * @property {string} command the prompted command id
 * @property {string} commandLabel the SRS §3.2 label, verbatim
 * @property {string} context the target context the participant must start on
 * @property {string} contextLabel how the prompt names that context
 * @property {string} text the whole prompt, e.g. `Close tab — start on an image`
 */

/**
 * Build the presentable form of one prompt spec (FR-16). Exported so a panel or
 * a test can render a prompt without driving a session.
 *
 * @param {object} spec `{ command, context }`
 * @param {object} [placement] `{ trialNumber, phase, blockIndex, blockLabel,
 *   indexInBlock, blockTrialCount }`
 * @returns {Prompt} the frozen prompt
 */
export function describePrompt(spec, placement = {}) {
  const source = spec === null || typeof spec !== 'object' ? {} : spec;
  const where = placement === null || typeof placement !== 'object' ? {} : placement;

  const command = getCommand(source.command);
  if (command === null) {
    throw new TypeError('describePrompt: command must be a known command id');
  }
  if (typeof source.context !== 'string' || !CONTEXTS.includes(source.context)) {
    throw new TypeError(`describePrompt: context must be one of ${CONTEXTS.join(', ')}`);
  }

  const contextLabel = CONTEXT_PROMPT_LABELS[source.context];
  return Object.freeze({
    trialNumber: Number.isInteger(where.trialNumber) ? where.trialNumber : null,
    phase: PHASES.includes(where.phase) ? where.phase : PHASE_TEST,
    blockIndex: Number.isInteger(where.blockIndex) ? where.blockIndex : null,
    blockLabel: typeof where.blockLabel === 'string' ? where.blockLabel : null,
    indexInBlock: Number.isInteger(where.indexInBlock) ? where.indexInBlock : null,
    blockTrialCount: Number.isInteger(where.blockTrialCount) ? where.blockTrialCount : null,
    command: command.id,
    commandLabel: command.label,
    context: source.context,
    contextLabel,
    // FR-16 requires both halves; Q6 requires the target half even in A and B.
    text: `${command.label} — start on ${contextLabel}`,
  });
}

/**
 * Create the trial engine.
 *
 * Wiring, in the page (the engine itself touches no DOM):
 *
 *   consent screen   logger.recordConsent({ affirmed: true })
 *                    trials.startSession()                       // NFR-07 gate
 *   block start      trials.beginBlock({ phase, prompts })       // first prompt
 *   on pointerdown   const stroke = trials.beginStroke({ resolvedContext });
 *                    engine.setContext(stroke.matchingContext);
 *   on dwell         conditionModel.requestGuide({ dwellMs })    // Phase 4 draws
 *   engine onResult  trials.handleStrokeResult(result, { path: engine.getSamples() })
 *   engine onCancel  trials.abandonStroke()
 *
 * @param {object} options
 * @param {object} options.logger a `createSessionLogger()` instance
 * @param {object} options.conditionModel a `createConditionModel()` instance
 * @param {(prompt: Prompt) => void} [options.onPrompt] called once per presented
 *   prompt — exactly once per trial (FR-16)
 * @param {(detail: object) => void} [options.onTrial] called once per logged trial
 * @param {(detail: object) => void} [options.onBlockEnd] called when a block ends
 * @param {() => number} [options.now=defaultNow] injectable clock
 * @returns {object} the frozen trial engine
 */
export function createTrialEngine(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const { logger, conditionModel, onPrompt, onTrial, onBlockEnd, now = defaultNow } = settings;

  if (logger === null || typeof logger !== 'object' || typeof logger.recordTrial !== 'function') {
    throw new TypeError('createTrialEngine: logger must be a session logger');
  }
  if (
    conditionModel === null ||
    typeof conditionModel !== 'object' ||
    typeof conditionModel.beginStroke !== 'function'
  ) {
    throw new TypeError('createTrialEngine: conditionModel must be a condition model');
  }
  for (const [name, handler] of [
    ['onPrompt', onPrompt],
    ['onTrial', onTrial],
    ['onBlockEnd', onBlockEnd],
  ]) {
    if (handler !== undefined && typeof handler !== 'function') {
      throw new TypeError(`createTrialEngine: ${name} must be a function`);
    }
  }
  if (typeof now !== 'function') {
    throw new TypeError('createTrialEngine: now must be a function');
  }

  let started = false;
  /** @type {object | null} the block in progress */
  let block = null;
  /** @type {Prompt | null} the one prompt on screen (FR-16) */
  let prompt = null;
  /** @type {object[]} one summary per block run, in order */
  const blocks = [];

  /**
   * @param {string} where caller name, used in the error message
   * @returns {void}
   */
  function requireStarted(where) {
    if (!started) {
      throw new Error(
        `${where}: the session has not started — NFR-07 blocks every trial until consent ` +
          'is recorded and startSession() succeeds',
      );
    }
  }

  /**
   * Present the block's next prompt, or close the block when it is spent.
   *
   * @returns {Prompt | null} the prompt now on screen
   */
  function present() {
    if (block === null || block.index >= block.prompts.length) {
      prompt = null;
      return null;
    }
    prompt = describePrompt(block.prompts[block.index], {
      trialNumber: logger.peekTrialNumber(),
      phase: block.phase,
      blockIndex: block.blockIndex,
      blockLabel: block.label,
      indexInBlock: block.index + 1,
      blockTrialCount: block.prompts.length,
    });
    if (onPrompt) onPrompt(prompt);
    return prompt;
  }

  /**
   * @param {boolean} completed whether every prompt in the block was answered
   * @returns {object | null} the block summary
   */
  function closeBlock(completed) {
    if (block === null) return null;
    const summary = Object.freeze({
      blockIndex: block.blockIndex,
      label: block.label,
      phase: block.phase,
      promptCount: block.prompts.length,
      trialsLogged: block.trialsLogged,
      firstTrialNumber: block.firstTrialNumber,
      lastTrialNumber: block.trialsLogged === 0 ? null : logger.peekTrialNumber() - 1,
      completed,
      endedAt: now(),
    });
    blocks.push(summary);
    block = null;
    prompt = null;
    if (onBlockEnd) onBlockEnd(summary);
    return summary;
  }

  /**
   * The single write path: completion and abandonment differ only in what they
   * put in fields 7 and 8, never in whether a record exists (FR-16, §9.3).
   *
   * @param {object} detail the release detail
   * @param {boolean} abandoned whether the stroke ended without a command
   * @returns {object} `{ record, prompt, blockComplete, abandoned }`
   */
  function finish(detail, abandoned) {
    requireStarted('finish');
    if (prompt === null) {
      throw new Error('finish: no prompt is on screen — begin a block first');
    }
    if (!conditionModel.isStrokeInFlight()) {
      throw new Error(
        'finish: no stroke is in flight — call beginStroke() at press, so the condition ' +
          'and the resolved context are latched for this trial',
      );
    }

    // The latch, taken at press: the condition this trial actually ran under,
    // even if the experimenter switched condition while the stroke was in
    // flight (the switch is deferred and lands right here).
    const latch = conditionModel.endStroke().stroke;

    const executedCommand =
      abandoned || typeof detail.command !== 'string' || detail.command.length === 0
        ? EXECUTED_NONE
        : detail.command;

    const record = logger.recordTrial({
      condition: latch.condition,
      phase: block.phase,
      promptedCommand: prompt.command,
      resolvedContext: latch.resolvedContext,
      // DECISIONS Q3: an abandoned trial logs an explicit empty array.
      tokens: Array.isArray(detail.tokens) && !abandoned ? [...detail.tokens] : [],
      executedCommand,
      strokePath: Array.isArray(detail.path)
        ? detail.path
        : Array.isArray(detail.samples)
          ? detail.samples
          : [],
      captureStartAt: latch.startedAt,
      releaseAt: Number.isFinite(detail.releaseAt)
        ? detail.releaseAt
        : Number.isFinite(detail.at)
          ? detail.at
          : now(),
      guideOnsetAt: latch.guideOnsetAt,
    });

    block.trialsLogged += 1;
    block.index += 1;
    if (onTrial) onTrial({ record, prompt, abandoned: executedCommand === EXECUTED_NONE });

    const answered = prompt;
    const next = present();
    const blockComplete = next === null;
    if (blockComplete) closeBlock(true);

    return Object.freeze({
      record,
      answeredPrompt: answered,
      prompt: next,
      blockComplete,
      abandoned: executedCommand === EXECUTED_NONE,
      correct: record.correct,
    });
  }

  /**
   * The participant executed a gesture: advance (FR-16). A release whose
   * sequence matched nothing arrives here too and is recorded as an
   * abandonment, because that is what §9.3 defines it to be.
   *
   * @param {object} [detail] `{ tokens, command, path, releaseAt }`
   * @returns {object} `{ record, prompt, blockComplete, abandoned, correct }`
   */
  function completeStroke(detail = {}) {
    const source = detail === null || typeof detail !== 'object' ? {} : detail;
    const matched = typeof source.command === 'string' && source.command.length > 0;
    return finish(source, !matched);
  }

  /**
   * The participant abandoned the stroke: advance all the same (FR-16), with an
   * explicit empty token array and `executedCommand: 'none'` (Q3), scored
   * incorrect (Q4). Used for a cancelled stroke, and for a release that emitted
   * no token at all.
   *
   * @param {object} [detail] `{ path, releaseAt }`
   * @returns {object} `{ record, prompt, blockComplete, abandoned, correct }`
   */
  function abandonStroke(detail = {}) {
    const source = detail === null || typeof detail !== 'object' ? {} : detail;
    return finish(source, true);
  }

  return Object.freeze({
    /**
     * NFR-07's gate. The session cannot start — and therefore no block, prompt
     * or stroke can exist — until consent has been recorded.
     *
     * @returns {{started: boolean, reason: string | null, at: number | null}} what happened
     */
    startSession() {
      if (started) {
        return Object.freeze({ started: true, reason: SESSION_ALREADY_STARTED, at: null });
      }
      if (!logger.hasConsent()) {
        return Object.freeze({ started: false, reason: CONSENT_REQUIRED, at: null });
      }
      started = true;
      return Object.freeze({ started: true, reason: null, at: now() });
    },

    /** @returns {boolean} whether the consent gate has been passed */
    isStarted: () => started,

    /**
     * Start a block of prompts. Any block still open is closed first (an
     * experimenter aborting a block, §9.2); trial numbering continues either
     * way — it is never reset at a block boundary (§3.4).
     *
     * @param {object} input `{ prompts, phase, condition, label }`
     * @returns {object} `{ blockIndex, phase, promptCount, prompt }`
     */
    beginBlock(input = {}) {
      requireStarted('beginBlock');
      const source = input === null || typeof input !== 'object' ? {} : input;

      if (conditionModel.isStrokeInFlight()) {
        throw new Error('beginBlock: a stroke is still in flight — finish the trial first');
      }
      if (!Array.isArray(source.prompts) || source.prompts.length === 0) {
        throw new TypeError('beginBlock: prompts must be a non-empty array of {command, context}');
      }
      const phase = source.phase === undefined ? PHASE_TEST : source.phase;
      if (!PHASES.includes(phase)) {
        throw new TypeError(`beginBlock: phase must be ${PHASES.join(' or ')}`);
      }
      // Validate every prompt before presenting the first one, so a typo in the
      // block definition cannot surface half way through a block.
      for (const spec of source.prompts) describePrompt(spec);

      if (block !== null) closeBlock(false);

      // Optional convenience for the runsheet (§10.2): select the block's
      // condition as the experimenter panel would (FR-15). The record still
      // comes from the per-stroke latch, never from this value.
      if (source.condition !== undefined && source.condition !== null) {
        conditionModel.setCondition(source.condition);
      }

      block = {
        blockIndex: blocks.length + 1,
        label: typeof source.label === 'string' ? source.label : null,
        phase,
        prompts: source.prompts.map((spec) => ({ command: spec.command, context: spec.context })),
        index: 0,
        trialsLogged: 0,
        firstTrialNumber: logger.peekTrialNumber(),
        startedAt: now(),
      };

      return Object.freeze({
        blockIndex: block.blockIndex,
        phase,
        label: block.label,
        promptCount: block.prompts.length,
        firstTrialNumber: block.firstTrialNumber,
        prompt: present(),
      });
    },

    /**
     * End the block early — the experimenter stopping a mis-conditioned block
     * (§9.2). Logged trials stay; numbering continues.
     *
     * @returns {object | null} the block summary, or null when none was open
     */
    endBlock: () => closeBlock(false),

    /** @returns {Prompt | null} the one prompt on screen (FR-16) */
    getPrompt: () => prompt,

    /** @returns {ReadonlyArray<object>} one summary per block run */
    getBlocks: () => blocks.slice(),

    /**
     * Latch the condition and the DOM-resolved context for this trial's stroke.
     * Call it at press, after FR-06 has resolved the context; hand the returned
     * `matchingContext` to `engine.setContext()`.
     *
     * @param {string | object} input the resolved context, or `{ resolvedContext, at }`
     * @returns {object} the latch — condition, resolvedContext, matchingContext, startedAt
     */
    beginStroke(input) {
      requireStarted('beginStroke');
      if (prompt === null) {
        throw new Error('beginStroke: no prompt is on screen — begin a block first');
      }
      return conditionModel.beginStroke(input);
    },

    completeStroke,

    abandonStroke,

    /**
     * Adapt one `engine.js` StrokeResult — `{ status, tokens, command, … }` —
     * onto the two paths above. An unarmed press (a plain right-click, FR-01)
     * is *not* a response and is ignored, so the prompt stays on screen.
     *
     * @param {object} result the engine's stroke result
     * @param {object} [extra] `{ path, releaseAt }` the engine cannot supply
     * @returns {object | null} the outcome, or null when the press was no gesture
     */
    handleStrokeResult(result, extra = {}) {
      const source = result === null || typeof result !== 'object' ? {} : result;
      const more = extra === null || typeof extra !== 'object' ? {} : extra;
      if (source.status === 'unarmed') {
        if (conditionModel.isStrokeInFlight()) conditionModel.endStroke();
        return null;
      }
      const detail = {
        tokens: source.tokens,
        command: typeof source.command === 'string' ? source.command : null,
        path: more.path ?? more.samples ?? [],
        releaseAt: more.releaseAt,
      };
      return detail.command === null ? abandonStroke(detail) : completeStroke(detail);
    },

    /**
     * @returns {object} `{ started, blockIndex, phase, prompt, strokeInFlight,
     *   trialsLogged, nextTrialNumber, condition }`
     */
    getStatus() {
      return Object.freeze({
        started,
        blockIndex: block === null ? null : block.blockIndex,
        phase: block === null ? null : block.phase,
        prompt,
        promptsRemaining: block === null ? 0 : block.prompts.length - block.index,
        strokeInFlight: conditionModel.isStrokeInFlight(),
        trialsLogged: logger.getTrialCount(),
        nextTrialNumber: logger.peekTrialNumber(),
        condition: conditionModel.getCondition(),
      });
    },
  });
}
