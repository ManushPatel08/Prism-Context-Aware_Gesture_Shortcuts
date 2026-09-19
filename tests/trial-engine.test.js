/**
 * Trial engine tests — SRS FR-16 (one prompt per trial; advance on completion
 * or abandonment), FR-17 (the 13-value record), NFR-07 (the consent gate);
 * STUDY-PROTOCOL §3.4, §6.3, §9.2, §9.3; DECISIONS Q3, Q4, Q5, Q6.
 *
 * The load-bearing assertions, in the order the task states them:
 *
 *   1. one prompt at a time, command *and* target    — 10 prompts in a 10-trial
 *      context, advancing on either outcome             block, 10 records
 *   2. every field of the record carries the right   — against protocol §8
 *      value
 *   3. abandonment is a logged response              — tokens [], 'none', false
 *   4. numbering is continuous across blocks         — never reset at a boundary
 *   5. practice is logged, excluded from analysis    — phase, getCounts
 *   6. the consent gate refuses to start             — no trial can run first
 *   7. a condition switched between (or during) a    — the per-stroke latch, not
 *      block is attributed to the right trials          a re-read of "now"
 *   8. it all holds through the real engine          — synthetic pointer events
 *
 * No DOM: the trial engine is driven by calls, and the integration test drives
 * `engine.js` through a synthetic event source exactly as `engine.test.js` does.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CONTEXT_IMAGE,
  CONTEXT_LINK,
  CONTEXT_PAGE,
  CONTEXT_SELECTION,
} from '../src/engine/context-resolver.js';
import { createEngine } from '../src/engine/engine.js';
import { createVocabularyTrie } from '../src/testbed/commands.js';
import { createConditionModel } from '../src/testbed/conditions.js';
import {
  EXECUTED_NONE,
  PHASE_PRACTICE,
  PHASE_TEST,
  TRIAL_FIELDS,
  createSessionLogger,
  validateTrialRecord,
} from '../src/testbed/logger.js';
import {
  CONSENT_REQUIRED,
  CONTEXT_PROMPT_LABELS,
  createTrialEngine,
  describePrompt,
} from '../src/testbed/trial-engine.js';

/** The rotation a block's prompts are cut from — one per target context. */
const PROMPT_CYCLE = [
  { command: 'save-image', context: CONTEXT_IMAGE, tokens: ['D'] },
  { command: 'copy-link', context: CONTEXT_LINK, tokens: ['L'] },
  { command: 'define', context: CONTEXT_SELECTION, tokens: ['D'] },
  { command: 'back', context: CONTEXT_PAGE, tokens: ['L'] },
];

/**
 * @param {number} count how many prompts
 * @returns {object[]} the block's prompt specs
 */
function promptsOf(count) {
  return Array.from({ length: count }, (unused, index) => {
    const spec = PROMPT_CYCLE[index % PROMPT_CYCLE.length];
    return { command: spec.command, context: spec.context };
  });
}

/** A short path, so FR-17 field 10 is never empty. */
const PATH = [
  { x: 200, y: 200, t: 0 },
  { x: 200, y: 240, t: 40 },
];

/**
 * A consented session with its logger, condition model and trial engine wired
 * together, plus the prompts the engine presented.
 *
 * @param {object} [options] `{ condition, participantId, consent }`
 * @returns {object} the harness
 */
function createSession(options = {}) {
  const { condition = 'D', participantId = 4, consent = true } = options;
  let clock = 1000;

  const logger = createSessionLogger({
    participantId,
    orderingIndex: 2,
    now: () => clock,
  });
  if (consent) logger.recordConsent({ affirmed: true, at: 900 });

  const model = createConditionModel({ condition, now: () => clock });
  const presented = [];
  const logged = [];
  const blockEnds = [];
  const trials = createTrialEngine({
    logger,
    conditionModel: model,
    onPrompt: (prompt) => presented.push(prompt),
    onTrial: (detail) => logged.push(detail),
    onBlockEnd: (summary) => blockEnds.push(summary),
    now: () => clock,
  });

  return {
    logger,
    model,
    trials,
    presented,
    logged,
    blockEnds,
    tick: (ms = 10) => {
      clock += ms;
      return clock;
    },
    at: () => clock,
    /**
     * Answer the prompt on screen correctly: latch, then release on the
     * command's own stroke.
     *
     * @returns {object} the outcome
     */
    answerCorrectly() {
      const prompt = trials.getPrompt();
      const spec = PROMPT_CYCLE.find((entry) => entry.command === prompt.command);
      trials.beginStroke({ resolvedContext: prompt.context, at: clock });
      clock += 400;
      return trials.completeStroke({
        tokens: spec.tokens,
        command: prompt.command,
        path: PATH,
        releaseAt: clock,
      });
    },
    /**
     * Abandon the prompt on screen: a release that matched nothing (§9.3).
     *
     * @returns {object} the outcome
     */
    abandon() {
      const prompt = trials.getPrompt();
      trials.beginStroke({ resolvedContext: prompt.context, at: clock });
      clock += 300;
      return trials.abandonStroke({ path: PATH, releaseAt: clock });
    },
  };
}

/* ------------------------------------------------------------------ *
 * 1. The consent gate (acceptance criterion 5, NFR-07)
 * ------------------------------------------------------------------ */

test('the session cannot start before consent is recorded', () => {
  const session = createSession({ consent: false });

  const refused = session.trials.startSession();
  assert.equal(refused.started, false);
  assert.equal(refused.reason, CONSENT_REQUIRED);
  assert.equal(session.trials.isStarted(), false);

  // And nothing downstream can be reached either: no block, no prompt, no trial.
  assert.throws(
    () => session.trials.beginBlock({ prompts: promptsOf(4) }),
    /the session has not started/,
  );
  assert.throws(() => session.trials.beginStroke(CONTEXT_PAGE), /the session has not started/);
  assert.equal(session.trials.getPrompt(), null);
  assert.equal(session.logger.getTrialCount(), 0);
  assert.equal(session.presented.length, 0);
});

test('consent opens the gate, and only then', () => {
  const session = createSession({ consent: false });
  assert.equal(session.logger.recordConsent({ affirmed: false }).recorded, false);
  assert.equal(session.trials.startSession().started, false);

  session.logger.recordConsent({ affirmed: true, at: 900 });
  const started = session.trials.startSession();
  assert.equal(started.started, true);
  assert.equal(started.reason, null);
  assert.equal(session.trials.isStarted(), true);

  session.trials.beginBlock({ prompts: promptsOf(2) });
  assert.notEqual(session.trials.getPrompt(), null);
});

/* ------------------------------------------------------------------ *
 * 2. One prompt at a time, command and target context (FR-16, Q6)
 * ------------------------------------------------------------------ */

test('a prompt names the command and the target context', () => {
  const prompt = describePrompt({ command: 'close-tab', context: CONTEXT_IMAGE });
  assert.equal(prompt.command, 'close-tab');
  assert.equal(prompt.commandLabel, 'Close tab');
  assert.equal(prompt.context, CONTEXT_IMAGE);
  assert.equal(prompt.contextLabel, CONTEXT_PROMPT_LABELS[CONTEXT_IMAGE]);
  // DECISIONS Q6: the fixed conditions prompt a target too, so A/B and C/D
  // carry the same target distribution.
  assert.equal(prompt.text, 'Close tab — start on an image');

  assert.throws(() => describePrompt({ command: 'teleport', context: CONTEXT_PAGE }), TypeError);
  assert.throws(() => describePrompt({ command: 'back', context: 'video' }), TypeError);
});

test('a 10-trial block presents exactly 10 prompts, one at a time, and logs 10 trials', () => {
  const session = createSession();
  session.trials.startSession();
  const block = session.trials.beginBlock({ prompts: promptsOf(10), label: 'block-1' });

  assert.equal(block.promptCount, 10);
  assert.equal(session.presented.length, 1, 'the first prompt is presented at block start');

  for (let i = 0; i < 10; i += 1) {
    const prompt = session.trials.getPrompt();
    assert.notEqual(prompt, null, `prompt ${i + 1} is on screen`);
    assert.equal(prompt.indexInBlock, i + 1);
    assert.equal(prompt.blockTrialCount, 10);
    assert.equal(session.presented.length, i + 1, 'exactly one prompt per trial so far');
    session.answerCorrectly();
  }

  // FR-16: ten prompts, ten advancement events, ten records — and no eleventh.
  assert.equal(session.presented.length, 10);
  assert.equal(session.logged.length, 10);
  assert.equal(session.logger.getTrialCount(), 10);
  assert.equal(session.trials.getPrompt(), null);
  assert.equal(session.blockEnds.length, 1);
  assert.equal(session.blockEnds[0].completed, true);
  assert.equal(session.blockEnds[0].trialsLogged, 10);

  // Every prompt was presented once, in order.
  assert.deepEqual(
    session.presented.map((prompt) => prompt.indexInBlock),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
});

test('the prompt on screen is the only one, and it changes only on advancement', () => {
  const session = createSession();
  session.trials.startSession();
  session.trials.beginBlock({ prompts: promptsOf(3) });

  const first = session.trials.getPrompt();
  assert.equal(session.trials.getPrompt(), first, 'reading the prompt does not advance it');
  session.trials.beginStroke({ resolvedContext: first.context });
  assert.equal(session.trials.getPrompt(), first, 'the prompt stands while the stroke runs');

  session.tick(400);
  const outcome = session.trials.completeStroke({
    tokens: ['D'],
    command: first.command,
    path: PATH,
    releaseAt: session.at(),
  });
  assert.notEqual(outcome.prompt, first);
  assert.equal(session.trials.getPrompt(), outcome.prompt);
  assert.equal(outcome.answeredPrompt, first);
});

/* ------------------------------------------------------------------ *
 * 3. Every field, with the right value (FR-17, protocol §8)
 * ------------------------------------------------------------------ */

test('a completed trial logs all 13 values, the 12 always-populated ones non-empty', () => {
  const session = createSession({ condition: 'D' });
  session.trials.startSession();
  session.trials.beginBlock({ prompts: [{ command: 'save-image', context: CONTEXT_IMAGE }] });

  const prompt = session.trials.getPrompt();
  const latch = session.trials.beginStroke({ resolvedContext: CONTEXT_IMAGE, at: 1000 });
  assert.equal(latch.matchingContext, CONTEXT_IMAGE, 'D matches the resolved column (FR-07)');
  session.model.requestGuide({ dwellMs: 250, at: 1250 });

  const outcome = session.trials.completeStroke({
    tokens: ['D'],
    command: 'save-image',
    path: PATH,
    releaseAt: 1600,
  });
  const record = outcome.record;

  assert.deepEqual(Object.keys(record).sort(), [...TRIAL_FIELDS].sort());
  assert.equal(validateTrialRecord(record).valid, true);
  assert.equal(record.participantId, 4);
  assert.equal(record.condition, 'D');
  assert.equal(record.trialNumber, 1);
  assert.equal(record.phase, PHASE_TEST);
  assert.equal(record.promptedCommand, prompt.command);
  assert.equal(record.resolvedContext, CONTEXT_IMAGE);
  assert.deepEqual([...record.tokens], ['D']);
  assert.equal(record.executedCommand, 'save-image');
  assert.equal(record.correct, true);
  assert.equal(record.strokePath.length, PATH.length);
  assert.equal(record.captureStartAt, 1000, 'capture start comes from the latch');
  assert.equal(record.releaseAt, 1600);
  assert.equal(record.guideOnsetAt, 1250, 'the guide onset comes from the latch too');
  assert.equal(outcome.correct, true);
  assert.equal(outcome.abandoned, false);
});

test('a guide-absent condition logs an empty guide onset and nothing else changes (FR-13)', () => {
  const session = createSession({ condition: 'C' });
  session.trials.startSession();
  session.trials.beginBlock({ prompts: [{ command: 'copy-link', context: CONTEXT_LINK }] });

  session.trials.beginStroke({ resolvedContext: CONTEXT_LINK, at: 2000 });
  const refused = session.model.requestGuide({ dwellMs: 10000, at: 12000 });
  assert.equal(refused.allowed, false);

  const record = session.trials.completeStroke({
    tokens: ['L'],
    command: 'copy-link',
    path: PATH,
    releaseAt: 2500,
  }).record;

  assert.equal(record.guideOnsetAt, null);
  assert.equal(record.correct, true, 'recognition is untouched by the missing guide');
  assert.equal(validateTrialRecord(record).valid, true);
});

test('a wrong command is logged as incorrect and the block continues (UC-04 alt. 2a)', () => {
  const session = createSession();
  session.trials.startSession();
  session.trials.beginBlock({ prompts: promptsOf(2) });

  session.trials.beginStroke({ resolvedContext: CONTEXT_IMAGE, at: 1000 });
  const outcome = session.trials.completeStroke({
    tokens: ['L'],
    command: 'copy-image',
    path: PATH,
    releaseAt: 1300,
  });

  assert.equal(outcome.record.promptedCommand, 'save-image');
  assert.equal(outcome.record.executedCommand, 'copy-image');
  assert.equal(outcome.record.correct, false);
  assert.equal(outcome.abandoned, false);
  assert.notEqual(outcome.prompt, null, 'the block continues');
  assert.equal(outcome.blockComplete, false);
});

/* ------------------------------------------------------------------ *
 * 4. Abandonment advances and is logged (FR-16, §9.3, Q3, Q4)
 * ------------------------------------------------------------------ */

test('an abandoned stroke advances the trial and logs an explicit empty token array', () => {
  const session = createSession();
  session.trials.startSession();
  session.trials.beginBlock({ prompts: promptsOf(3) });

  const abandonedPrompt = session.trials.getPrompt();
  const outcome = session.abandon();

  assert.ok(Object.prototype.hasOwnProperty.call(outcome.record, 'tokens'));
  assert.deepEqual([...outcome.record.tokens], []);
  assert.equal(outcome.record.executedCommand, EXECUTED_NONE);
  assert.equal(outcome.record.correct, false);
  assert.equal(outcome.abandoned, true);
  assert.equal(validateTrialRecord(outcome.record).valid, true);

  // FR-16: it advanced, and it is not re-prompted (§9.3).
  assert.equal(session.presented.length, 2);
  assert.notEqual(session.trials.getPrompt(), abandonedPrompt);
  assert.notEqual(session.trials.getPrompt().command, undefined);
  assert.equal(session.logger.getTrialCount(), 1);
});

test('a release that matched nothing is an abandonment, not a silent non-event', () => {
  const session = createSession();
  session.trials.startSession();
  session.trials.beginBlock({ prompts: promptsOf(2) });

  session.trials.beginStroke({ resolvedContext: CONTEXT_IMAGE, at: 1000 });
  // `R` on an image is an absent cell: tokens were emitted, nothing matched.
  const outcome = session.trials.completeStroke({
    tokens: ['R'],
    command: null,
    path: PATH,
    releaseAt: 1400,
  });

  assert.equal(outcome.abandoned, true);
  assert.deepEqual([...outcome.record.tokens], [], 'an abandoned trial logs [] (Q3)');
  assert.equal(outcome.record.executedCommand, EXECUTED_NONE);
  assert.equal(outcome.record.correct, false);
  assert.equal(session.logger.getCounts().abandoned, 1);
});

test('a trial cannot be finished without a latched stroke', () => {
  const session = createSession();
  session.trials.startSession();
  session.trials.beginBlock({ prompts: promptsOf(2) });
  assert.throws(() => session.trials.abandonStroke(), /no stroke is in flight/);
  assert.throws(() => session.trials.completeStroke({ command: 'back' }), /no stroke is in flight/);
  assert.equal(session.logger.getTrialCount(), 0);
});

/* ------------------------------------------------------------------ *
 * 5. Numbering across blocks, and practice (§3.4, §6.3, Q5)
 * ------------------------------------------------------------------ */

test('trial numbering is continuous across two blocks and never resets at the boundary', () => {
  const session = createSession();
  session.trials.startSession();

  session.trials.beginBlock({ prompts: promptsOf(10), label: 'block-1' });
  for (let i = 0; i < 10; i += 1) session.answerCorrectly();

  session.trials.beginBlock({ prompts: promptsOf(10), label: 'block-2' });
  for (let i = 0; i < 10; i += 1) session.answerCorrectly();

  const numbers = session.logger.getTrials().map((trial) => trial.trialNumber);
  assert.deepEqual(numbers, Array.from({ length: 20 }, (unused, index) => index + 1));

  const blocks = session.trials.getBlocks();
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].firstTrialNumber, 1);
  assert.equal(blocks[0].lastTrialNumber, 10);
  assert.equal(blocks[1].firstTrialNumber, 11, 'block 2 continues from 11, it does not restart');
  assert.equal(blocks[1].lastTrialNumber, 20);
  assert.equal(session.presented.length, 20);
});

test('practice trials are logged with phase practice and excluded from the analysis counts', () => {
  const session = createSession();
  session.trials.startSession();

  session.trials.beginBlock({ prompts: promptsOf(4), phase: PHASE_PRACTICE, label: 'practice' });
  for (let i = 0; i < 4; i += 1) session.answerCorrectly();

  session.trials.beginBlock({ prompts: promptsOf(6), label: 'block-1' });
  for (let i = 0; i < 5; i += 1) session.answerCorrectly();
  session.abandon();

  const practice = session.logger.getPracticeTrials();
  assert.equal(practice.length, 4);
  assert.ok(practice.every((trial) => trial.phase === PHASE_PRACTICE));
  assert.ok(practice.every((trial) => validateTrialRecord(trial).valid));

  const counts = session.logger.getCounts();
  assert.equal(counts.logged, 10, 'practice is logged, not run through a second code path');
  assert.equal(counts.practice, 4);
  assert.equal(counts.analysed, 6, 'analysis sees the test trials only (§6.3)');
  assert.equal(counts.correct, 5);
  assert.equal(counts.abandoned, 1);

  // Practice occupies trial numbers 1–4; the logged block continues from 5.
  assert.deepEqual(
    session.logger.getAnalysisTrials().map((trial) => trial.trialNumber),
    [5, 6, 7, 8, 9, 10],
  );
});

/* ------------------------------------------------------------------ *
 * 6. Condition attribution comes from the latch (FR-15 + FR-17)
 * ------------------------------------------------------------------ */

test('a condition switched between blocks is attributed to the right trials', () => {
  const session = createSession({ condition: 'A' });
  session.trials.startSession();

  session.trials.beginBlock({ prompts: promptsOf(3), label: 'block-A' });
  for (let i = 0; i < 3; i += 1) {
    // Fixed vocabulary: the page column applies everywhere (A-4), so the
    // participant's stroke is a page command whatever the target is.
    const prompt = session.trials.getPrompt();
    session.trials.beginStroke({ resolvedContext: prompt.context, at: session.at() });
    session.tick(300);
    session.trials.completeStroke({
      tokens: ['L'],
      command: 'back',
      path: PATH,
      releaseAt: session.at(),
    });
  }

  // The experimenter selects the next block's condition (FR-15) — no reload.
  session.model.setCondition('D');
  session.trials.beginBlock({ prompts: promptsOf(3), label: 'block-D' });
  for (let i = 0; i < 3; i += 1) session.answerCorrectly();

  const conditions = session.logger.getTrials().map((trial) => trial.condition);
  assert.deepEqual(conditions, ['A', 'A', 'A', 'D', 'D', 'D']);

  // The resolved context is recorded in both halves (DECISIONS F-3), including
  // in the fixed block where it did not decide the match.
  const contexts = session.logger.getTrials().map((trial) => trial.resolvedContext);
  assert.deepEqual(contexts.slice(0, 3), [CONTEXT_IMAGE, CONTEXT_LINK, CONTEXT_SELECTION]);
});

test('a switch during a stroke never rewrites the trial it interrupted', () => {
  const session = createSession({ condition: 'A' });
  session.trials.startSession();
  session.trials.beginBlock({ prompts: promptsOf(2) });

  session.trials.beginStroke({ resolvedContext: CONTEXT_IMAGE, at: 1000 });
  // The experimenter mis-clicks mid-stroke (§9.2). The switch is deferred.
  const switched = session.model.setCondition('D');
  assert.equal(switched.applied, false);
  assert.equal(switched.deferred, true);

  const record = session.trials.completeStroke({
    tokens: ['L'],
    command: 'back',
    path: PATH,
    releaseAt: 1500,
  }).record;

  // The trial ran under A and is logged under A — a re-read of the active
  // condition after the fact would have written D here.
  assert.equal(record.condition, 'A');
  assert.equal(session.model.getCondition(), 'D', 'the switch lands for the next trial');

  session.trials.beginStroke({ resolvedContext: CONTEXT_LINK, at: 1600 });
  const next = session.trials.completeStroke({
    tokens: ['L'],
    command: 'copy-link',
    path: PATH,
    releaseAt: 1900,
  }).record;
  assert.equal(next.condition, 'D');
});

test('a block may select its condition, but the record still comes from the latch', () => {
  const session = createSession({ condition: 'A' });
  session.trials.startSession();
  session.trials.beginBlock({ prompts: promptsOf(1), condition: 'B' });
  assert.equal(session.model.getCondition(), 'B');

  session.trials.beginStroke({ resolvedContext: CONTEXT_PAGE, at: 1000 });
  session.model.requestGuide({ dwellMs: 250, at: 1250 });
  const record = session.trials.completeStroke({
    tokens: ['L'],
    command: 'back',
    path: PATH,
    releaseAt: 1500,
  }).record;

  assert.equal(record.condition, 'B');
  assert.equal(record.guideOnsetAt, 1250);
});

/* ------------------------------------------------------------------ *
 * 7. Through the real engine (FR-16 end to end)
 * ------------------------------------------------------------------ *
 *
 * A synthetic pointer-event source, as in engine.test.js and conditions.test.js.
 */

const POINTER_ID = 7;

/** @returns {object} a minimal EventTarget stand-in */
function createFakeTarget() {
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();
  return {
    addEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
      listeners.set(type, list);
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    dispatch(type, event) {
      for (const handler of (listeners.get(type) ?? []).slice()) handler(event);
      return event;
    },
  };
}

/**
 * @param {string} type event type
 * @param {object} options x, y, button, buttons
 * @returns {object} a synthetic PointerEvent-alike
 */
function pointerEvent(type, options) {
  const { x, y, button = 2, buttons = 2 } = options;
  const event = {
    type,
    pointerId: POINTER_ID,
    pointerType: 'mouse',
    button,
    buttons,
    clientX: x,
    clientY: y,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  event.getCoalescedEvents = () => (type === 'pointermove' ? [{ clientX: x, clientY: y }] : []);
  return event;
}

/**
 * The Phase 3 wiring in miniature: consent, the trial engine, the condition
 * model and a real gesture engine over a synthetic pointer source.
 *
 * @param {string} condition the starting condition
 * @returns {object} the harness
 */
function createEngineHarness(condition) {
  const target = createFakeTarget();
  const doc = createFakeTarget();
  let clock = 0;

  const logger = createSessionLogger({ participantId: 11, orderingIndex: 1, now: () => clock });
  logger.recordConsent({ affirmed: true, at: 0 });
  const model = createConditionModel({ condition, now: () => clock });
  const presented = [];
  const trials = createTrialEngine({
    logger,
    conditionModel: model,
    onPrompt: (prompt) => presented.push(prompt),
    now: () => clock,
  });
  trials.startSession();

  let resolvedContext = CONTEXT_PAGE;

  // Registered before attach, so the context is latched and handed to the
  // engine before the controller sees the press.
  target.addEventListener('pointerdown', (event) => {
    if (event.button !== 2) return;
    const stroke = trials.beginStroke({ resolvedContext, at: clock });
    engine.setContext(stroke.matchingContext);
  });

  const engine = createEngine({
    target,
    contextMenuTarget: doc,
    trie: createVocabularyTrie(),
    context: CONTEXT_PAGE,
    now: () => clock,
    onCommand: () => {},
    onResult: (result) => {
      trials.handleStrokeResult(result, { path: engine.getSamples(), releaseAt: clock });
    },
  });
  engine.attach();

  return {
    logger,
    model,
    trials,
    presented,
    setResolvedContext(next) {
      resolvedContext = next;
    },
    /**
     * Draw one stroke of `tokens.length` 60 px segments and release.
     *
     * @param {ReadonlyArray<string>} tokens the directions to draw
     * @returns {void}
     */
    stroke(tokens) {
      const step = {
        D: { x: 0, y: 60 },
        U: { x: 0, y: -60 },
        L: { x: -60, y: 0 },
        R: { x: 60, y: 0 },
      };
      let at = { x: 300, y: 300 };
      clock += 10;
      target.dispatch('pointerdown', pointerEvent('pointerdown', { x: at.x, y: at.y }));
      for (const token of tokens) {
        const to = { x: at.x + step[token].x, y: at.y + step[token].y };
        const steps = 12;
        for (let i = 1; i <= steps; i += 1) {
          clock += 5;
          target.dispatch(
            'pointermove',
            pointerEvent('pointermove', {
              x: at.x + ((to.x - at.x) * i) / steps,
              y: at.y + ((to.y - at.y) * i) / steps,
              button: -1,
            }),
          );
        }
        at = to;
      }
      clock += 10;
      target.dispatch('pointerup', pointerEvent('pointerup', { x: at.x, y: at.y, buttons: 0 }));
    },
    /** A right-click that never crossed the 10 px gate (FR-01/FR-02). */
    rightClick() {
      clock += 10;
      target.dispatch('pointerdown', pointerEvent('pointerdown', { x: 300, y: 300 }));
      clock += 10;
      target.dispatch('pointerup', pointerEvent('pointerup', { x: 302, y: 301, buttons: 0 }));
    },
  };
}

test('driven by the real engine, a block advances on completion and on abandonment alike', () => {
  const harness = createEngineHarness('D');
  harness.trials.beginBlock({
    prompts: [
      { command: 'save-image', context: CONTEXT_IMAGE },
      { command: 'copy-link', context: CONTEXT_LINK },
      { command: 'back', context: CONTEXT_PAGE },
    ],
  });

  // 1. Correct: D on an image is Save image.
  harness.setResolvedContext(CONTEXT_IMAGE);
  harness.stroke(['D']);

  // 2. Abandoned: D,R exists in the page column only, so on a link it matches
  //    nothing at all — tokens were emitted, no command ran (§9.3).
  harness.setResolvedContext(CONTEXT_LINK);
  harness.stroke(['D', 'R']);

  // 3. Correct: L on the page is Back.
  harness.setResolvedContext(CONTEXT_PAGE);
  harness.stroke(['L']);

  const trials = harness.logger.getTrials();
  assert.equal(trials.length, 3);
  assert.equal(harness.presented.length, 3);
  assert.equal(harness.trials.getPrompt(), null, 'the block ended after its third prompt');

  assert.equal(trials[0].executedCommand, 'save-image');
  assert.equal(trials[0].correct, true);
  assert.deepEqual([...trials[0].tokens], ['D']);
  assert.ok(trials[0].strokePath.length > 1, 'the raw path is captured (FR-17 field 10)');
  assert.ok(trials[0].releaseAt > trials[0].captureStartAt);

  assert.equal(trials[1].executedCommand, EXECUTED_NONE, 'nothing matched: abandoned (§9.3)');
  assert.deepEqual([...trials[1].tokens], [], 'and the token array is explicit (Q3)');
  assert.equal(trials[1].correct, false);
  assert.equal(trials[1].resolvedContext, CONTEXT_LINK);

  assert.equal(trials[2].executedCommand, 'back');
  assert.equal(trials[2].correct, true);

  for (const trial of trials) assert.equal(validateTrialRecord(trial).valid, true);
  assert.deepEqual(
    trials.map((trial) => trial.trialNumber),
    [1, 2, 3],
  );
});

test('a right-click that never became a gesture is not a response', () => {
  const harness = createEngineHarness('C');
  harness.trials.beginBlock({ prompts: [{ command: 'back', context: CONTEXT_PAGE }] });
  const prompt = harness.trials.getPrompt();

  harness.rightClick();

  // FR-01/FR-02: the gate was never crossed, so no trial was logged and the
  // prompt still stands.
  assert.equal(harness.logger.getTrialCount(), 0);
  assert.equal(harness.trials.getPrompt(), prompt);
  assert.equal(harness.model.isStrokeInFlight(), false, 'the latch was released all the same');

  harness.stroke(['L']);
  assert.equal(harness.logger.getTrialCount(), 1);
  assert.equal(harness.logger.getTrials()[0].correct, true);
});

/* ------------------------------------------------------------------ *
 * 8. Construction and status
 * ------------------------------------------------------------------ */

test('the engine refuses to be built without a logger and a condition model', () => {
  const logger = createSessionLogger({ participantId: 1 });
  const model = createConditionModel();
  assert.throws(() => createTrialEngine({}), TypeError);
  assert.throws(() => createTrialEngine({ logger }), TypeError);
  assert.throws(() => createTrialEngine({ conditionModel: model }), TypeError);
  assert.throws(() => createTrialEngine({ logger, conditionModel: model, onPrompt: 1 }), TypeError);
});

test('a block needs prompts, a known phase, and valid prompt specs', () => {
  const session = createSession();
  session.trials.startSession();
  assert.throws(() => session.trials.beginBlock({ prompts: [] }), TypeError);
  assert.throws(
    () => session.trials.beginBlock({ prompts: promptsOf(1), phase: 'warmup' }),
    TypeError,
  );
  assert.throws(
    () => session.trials.beginBlock({ prompts: [{ command: 'teleport', context: CONTEXT_PAGE }] }),
    TypeError,
  );
  assert.equal(session.presented.length, 0, 'a bad block presents nothing at all');
});

test('the status reports the prompt, the block and the session-continuous number', () => {
  const session = createSession();
  session.trials.startSession();
  session.trials.beginBlock({ prompts: promptsOf(3), label: 'block-1' });

  let status = session.trials.getStatus();
  assert.equal(status.started, true);
  assert.equal(status.blockIndex, 1);
  assert.equal(status.phase, PHASE_TEST);
  assert.equal(status.promptsRemaining, 3);
  assert.equal(status.strokeInFlight, false);
  assert.equal(status.nextTrialNumber, 1);

  session.answerCorrectly();
  status = session.trials.getStatus();
  assert.equal(status.promptsRemaining, 2);
  assert.equal(status.trialsLogged, 1);
  assert.equal(status.nextTrialNumber, 2);
  assert.equal(status.prompt.trialNumber, 2);
});

test('a block abandoned by the experimenter keeps its trials and its numbering (§9.2)', () => {
  const session = createSession();
  session.trials.startSession();
  session.trials.beginBlock({ prompts: promptsOf(6), label: 'mis-conditioned' });
  session.answerCorrectly();
  session.answerCorrectly();

  // Stop the block immediately and run the whole thing again (§9.2).
  const rerun = session.trials.beginBlock({ prompts: promptsOf(6), label: 're-run' });
  session.answerCorrectly();

  const blocks = session.trials.getBlocks();
  assert.equal(blocks.length, 1, 'only the abandoned block has ended so far');
  assert.equal(blocks[0].completed, false);
  assert.equal(blocks[0].trialsLogged, 2);
  assert.equal(blocks[0].label, 'mis-conditioned');
  assert.equal(rerun.firstTrialNumber, 3, 'numbering continues; both runs stay in the log');
  assert.deepEqual(
    session.logger.getTrials().map((trial) => trial.trialNumber),
    [1, 2, 3],
  );
});
