/**
 * Condition model tests — SRS FR-15 (four conditions, switchable live, no
 * reload), FR-13 (guidance-off leaves recognition intact), A-4 (fixed = the
 * page vocabulary everywhere); LOFI-LAYOUT §2.6 and §4; DECISIONS F-3
 * (context is resolved and recorded identically in all four conditions).
 *
 * The load-bearing assertions, in the order the task states them:
 *
 *   1. four conditions with unambiguous definitions   — A/B/C/D, both factors
 *   2. fixed matches the page column everywhere,      — matchingContextFor,
 *      and still records what the DOM resolved          commandIdForCondition
 *   3. guide-absent never signals, however long the   — requestGuide + a 10 s
 *      dwell, and recognition is untouched              dwell through a real engine
 *   4. a switch never lands mid-stroke                — deferred to endStroke
 *   5. the engine needs no condition logic            — it is handed a context
 *   6. switching needs no new engine                  — one engine, both halves
 *
 * Everything runs under plain Node: the engine integration drives a synthetic
 * pointer-event source, exactly as `engine.test.js` does. No DOM, no globals.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CONTEXTS,
  CONTEXT_IMAGE,
  CONTEXT_LINK,
  CONTEXT_PAGE,
  CONTEXT_SELECTION,
} from '../src/engine/context-resolver.js';
import { createEngine } from '../src/engine/engine.js';
import { createVocabularyTrie } from '../src/testbed/commands.js';
import {
  CONDITIONS,
  CONDITION_A,
  CONDITION_B,
  CONDITION_C,
  CONDITION_D,
  CONDITION_IDS,
  DEFAULT_CONDITION,
  FIXED_VOCABULARY_CONTEXT,
  GUIDE_ABSENT,
  GUIDE_ALREADY_OPEN,
  GUIDE_PERMITTED,
  GUIDE_PRESENT,
  GUIDE_REFUSED_ABSENT,
  GUIDE_REFUSED_NO_STROKE,
  VOCABULARY_CONTEXTUAL,
  VOCABULARY_FIXED,
  commandIdForCondition,
  conditionFor,
  createConditionModel,
  getCondition,
  guideEntriesFor,
  isCondition,
  isGuideAllowed,
  matchingContextFor,
  usesFixedVocabulary,
  vocabularyFor,
} from '../src/testbed/conditions.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONDITIONS_SOURCE = resolve(PROJECT_ROOT, 'src/testbed/conditions.js');

/** The two fixed conditions and the two contextual ones. */
const FIXED = [CONDITION_A, CONDITION_B];
const CONTEXTUAL = [CONDITION_C, CONDITION_D];
/** The two guide-absent conditions and the two guide-present ones. */
const GUIDE_OFF = [CONDITION_A, CONDITION_C];
const GUIDE_ON = [CONDITION_B, CONDITION_D];

/* ------------------------------------------------------------------ *
 * 1. The four conditions (acceptance criterion 1)
 * ------------------------------------------------------------------ */

test('there are exactly four conditions, A B C D, in panel order', () => {
  assert.deepEqual([...CONDITION_IDS], ['A', 'B', 'C', 'D']);
  assert.equal(CONDITIONS.length, 4);
  assert.ok(Object.isFrozen(CONDITIONS));
  for (const condition of CONDITIONS) assert.ok(Object.isFrozen(condition));
  assert.ok(CONDITION_IDS.includes(DEFAULT_CONDITION));
});

test('each condition pairs one vocabulary factor with one guidance factor (LOFI §4)', () => {
  const expected = [
    {
      id: 'A',
      vocabulary: VOCABULARY_FIXED,
      guide: GUIDE_ABSENT,
      panelLabel: 'A  fixed · guide off',
    },
    {
      id: 'B',
      vocabulary: VOCABULARY_FIXED,
      guide: GUIDE_PRESENT,
      panelLabel: 'B  fixed · guide on',
    },
    {
      id: 'C',
      vocabulary: VOCABULARY_CONTEXTUAL,
      guide: GUIDE_ABSENT,
      panelLabel: 'C  contextual · guide off',
    },
    {
      id: 'D',
      vocabulary: VOCABULARY_CONTEXTUAL,
      guide: GUIDE_PRESENT,
      panelLabel: 'D  contextual · guide on',
    },
  ];

  for (const row of expected) {
    const definition = getCondition(row.id);
    assert.equal(definition.id, row.id);
    assert.equal(definition.vocabulary, row.vocabulary, `${row.id} vocabulary`);
    assert.equal(definition.guide, row.guide, `${row.id} guide`);
    assert.equal(definition.panelLabel, row.panelLabel, `${row.id} panel label`);
    assert.equal(definition.fixed, row.vocabulary === VOCABULARY_FIXED);
    assert.equal(definition.guideAllowed, row.guide === GUIDE_PRESENT);
    // The operational definition is stated, not implied.
    assert.ok(definition.vocabularyRule.length > 0);
    assert.ok(definition.guideRule.length > 0);
  }

  // The 2 × 2 is complete and unambiguous: every factor pair names one letter.
  const pairs = CONDITIONS.map((condition) => `${condition.vocabulary}/${condition.guide}`);
  assert.equal(new Set(pairs).size, 4);
});

test('factors map back to a letter, so panel and protocol cannot disagree', () => {
  assert.equal(conditionFor({ vocabulary: VOCABULARY_FIXED, guide: GUIDE_ABSENT }).id, CONDITION_A);
  assert.equal(conditionFor({ vocabulary: VOCABULARY_FIXED, guide: true }).id, CONDITION_B);
  assert.equal(conditionFor({ vocabulary: VOCABULARY_CONTEXTUAL, guide: false }).id, CONDITION_C);
  assert.equal(
    conditionFor({ vocabulary: VOCABULARY_CONTEXTUAL, guide: GUIDE_PRESENT }).id,
    CONDITION_D,
  );
  assert.equal(conditionFor({ vocabulary: 'sometimes', guide: GUIDE_ABSENT }), null);
  assert.equal(conditionFor(), null);
});

test('an unknown condition is refused rather than guessed', () => {
  assert.equal(isCondition('E'), false);
  assert.equal(isCondition('a'), false);
  assert.equal(getCondition('E'), null);
  assert.throws(() => isGuideAllowed('E'), TypeError);
  assert.throws(() => usesFixedVocabulary(null), TypeError);
  assert.throws(() => matchingContextFor('E', CONTEXT_PAGE), TypeError);
  assert.throws(() => createConditionModel({ condition: 'E' }), TypeError);
});

/* ------------------------------------------------------------------ *
 * 2. Fixed vs contextual vocabulary (acceptance criteria 2 and 5)
 * ------------------------------------------------------------------ */

test('fixed conditions match the page column everywhere (A-4)', () => {
  for (const condition of FIXED) {
    assert.equal(usesFixedVocabulary(condition), true);
    for (const context of CONTEXTS) {
      assert.equal(
        matchingContextFor(condition, context),
        FIXED_VOCABULARY_CONTEXT,
        `${condition} on ${context}`,
      );
    }
  }
  assert.equal(FIXED_VOCABULARY_CONTEXT, CONTEXT_PAGE);
});

test('contextual conditions match the resolved context (FR-07)', () => {
  for (const condition of CONTEXTUAL) {
    assert.equal(usesFixedVocabulary(condition), false);
    for (const context of CONTEXTS) {
      assert.equal(matchingContextFor(condition, context), context, `${condition} on ${context}`);
    }
  }
});

test('a malformed resolved context is an error even where it does not decide the match', () => {
  for (const condition of CONDITION_IDS) {
    assert.throws(() => matchingContextFor(condition, 'video'), TypeError);
    assert.throws(() => matchingContextFor(condition, ''), TypeError);
    assert.throws(() => matchingContextFor(condition, null), TypeError);
    assert.throws(() => vocabularyFor(condition, 'video'), TypeError);
  }
});

test('the exposed vocabulary tells the engine which column to match, and with what', () => {
  const fixedOnLink = vocabularyFor(CONDITION_B, CONTEXT_LINK);
  assert.equal(fixedOnLink.matchingContext, CONTEXT_PAGE);
  assert.equal(fixedOnLink.resolvedContext, CONTEXT_LINK);
  assert.equal(fixedOnLink.commands.length, 6);
  assert.ok(fixedOnLink.commands.every((command) => command.context === CONTEXT_PAGE));

  const contextualOnLink = vocabularyFor(CONDITION_D, CONTEXT_LINK);
  assert.equal(contextualOnLink.matchingContext, CONTEXT_LINK);
  assert.equal(contextualOnLink.commands.length, 4);
  assert.deepEqual(
    contextualOnLink.commands.map((command) => command.id),
    ['open-in-background-tab', 'open-in-new-window', 'copy-link', 'bookmark-link'],
  );
});

test('the same stroke on a link gives the page command in A/B and the link command in C/D', () => {
  const cases = [
    { tokens: ['D'], fixed: 'scroll-to-bottom', contextual: 'open-in-background-tab' },
    { tokens: ['U'], fixed: 'scroll-to-top', contextual: 'open-in-new-window' },
    { tokens: ['L'], fixed: 'back', contextual: 'copy-link' },
    { tokens: ['R'], fixed: 'forward', contextual: 'bookmark-link' },
    // Depth-2 strokes exist in the page column only, so they resolve in the
    // fixed conditions and match nothing in the contextual ones.
    { tokens: ['D', 'R'], fixed: 'close-tab', contextual: null },
    { tokens: ['U', 'R'], fixed: 'new-tab', contextual: null },
  ];

  for (const row of cases) {
    for (const condition of FIXED) {
      assert.equal(
        commandIdForCondition(condition, CONTEXT_LINK, row.tokens),
        row.fixed,
        `${condition} / ${row.tokens.join(',')} on a link`,
      );
    }
    for (const condition of CONTEXTUAL) {
      assert.equal(
        commandIdForCondition(condition, CONTEXT_LINK, row.tokens),
        row.contextual,
        `${condition} / ${row.tokens.join(',')} on a link`,
      );
    }
  }
});

test('the absent R cells stay absent in the contextual conditions only', () => {
  // Image / R and selection / R are absences in the study table. Under A-4 the
  // fixed conditions are running the *page* column, where R is Forward — that
  // is a swapped vocabulary, not a leaked cell.
  for (const context of [CONTEXT_IMAGE, CONTEXT_SELECTION]) {
    for (const condition of CONTEXTUAL) {
      assert.equal(commandIdForCondition(condition, context, ['R']), null);
    }
    for (const condition of FIXED) {
      assert.equal(commandIdForCondition(condition, context, ['R']), 'forward');
    }
  }

  // And an off-trie sequence is still nothing, in all four.
  for (const condition of CONDITION_IDS) {
    assert.equal(commandIdForCondition(condition, CONTEXT_LINK, ['L', 'L']), null);
    assert.equal(commandIdForCondition(condition, CONTEXT_LINK, []), null);
  }
});

/* ------------------------------------------------------------------ *
 * 3. Recording is not matching (DECISIONS F-3)
 * ------------------------------------------------------------------ */

test('the resolved context is recorded identically in all four conditions (F-3)', () => {
  const recorded = [];
  for (const condition of CONDITION_IDS) {
    const model = createConditionModel({ condition });
    const stroke = model.beginStroke(CONTEXT_LINK);
    recorded.push(stroke.resolvedContext);

    assert.equal(model.getResolvedContext(), CONTEXT_LINK, `${condition} keeps the resolution`);
    assert.equal(stroke.condition, condition);
    assert.ok(Object.isFrozen(stroke));
  }
  // Identical in all four — this is what verifies the target-context balance.
  assert.deepEqual(recorded, [CONTEXT_LINK, CONTEXT_LINK, CONTEXT_LINK, CONTEXT_LINK]);
});

test('the fixed conditions carry both values at once and discard neither', () => {
  for (const condition of FIXED) {
    const model = createConditionModel({ condition });
    for (const context of CONTEXTS) {
      const stroke = model.beginStroke({ context });
      assert.equal(stroke.resolvedContext, context, 'recorded: what the DOM said');
      assert.equal(stroke.matchingContext, CONTEXT_PAGE, 'matched: the page column (A-4)');
      assert.equal(model.getMatchingContext(), CONTEXT_PAGE);
      model.endStroke();
    }
  }

  for (const condition of CONTEXTUAL) {
    const model = createConditionModel({ condition });
    for (const context of CONTEXTS) {
      const stroke = model.beginStroke({ resolvedContext: context });
      assert.equal(stroke.resolvedContext, context);
      assert.equal(stroke.matchingContext, context);
      model.endStroke();
    }
  }
});

test('a stroke latch is required before it is read, and never silently overwritten', () => {
  const model = createConditionModel({ condition: CONDITION_D });
  assert.equal(model.isStrokeInFlight(), false);
  assert.equal(model.getStroke(), null);
  assert.equal(model.getResolvedContext(), null);
  assert.equal(model.getMatchingContext(), null);
  assert.equal(model.matchFor(['D']), null);
  assert.equal(model.getVocabulary(), null);

  assert.throws(() => model.beginStroke('video'), TypeError);
  assert.throws(() => model.beginStroke({}), TypeError);

  model.beginStroke(CONTEXT_IMAGE);
  assert.throws(() => model.beginStroke(CONTEXT_PAGE), /already in flight/);
  assert.equal(model.matchFor(['D']), 'save-image');

  const ended = model.endStroke();
  assert.equal(ended.stroke.resolvedContext, CONTEXT_IMAGE);
  assert.equal(model.isStrokeInFlight(), false);
});

/* ------------------------------------------------------------------ *
 * 4. Guide permission (acceptance criterion 3, FR-13)
 * ------------------------------------------------------------------ */

test('the guide is permitted in B and D and never in A and C', () => {
  for (const condition of GUIDE_OFF) assert.equal(isGuideAllowed(condition), false);
  for (const condition of GUIDE_ON) assert.equal(isGuideAllowed(condition), true);
});

test('a 10 s dwell in a guide-absent condition produces no guide signal at all', () => {
  for (const condition of GUIDE_OFF) {
    const signals = [];
    const model = createConditionModel({
      condition,
      onGuide: (detail) => signals.push(detail),
      now: () => 0,
    });
    model.beginStroke(CONTEXT_LINK);

    for (const dwellMs of [250, 1000, 10_000, 600_000]) {
      const decision = model.requestGuide({ dwellMs });
      assert.equal(decision.allowed, false, `${condition} refused at ${dwellMs} ms`);
      assert.equal(decision.reason, GUIDE_REFUSED_ABSENT);
      assert.equal(decision.onsetAt, null);
    }

    assert.deepEqual(signals, [], `${condition} emitted a guide signal`);
    assert.equal(model.getStroke().guideOnsetAt, null, 'no onset is recorded either');
    assert.equal(model.isGuideAllowed(), false);
    assert.deepEqual(model.guideEntries([]), [], 'nothing is offered to render');
    assert.deepEqual(model.guideEntries(['D']), []);

    // Recognition is completely unaffected: the stroke still matches.
    assert.equal(
      model.matchFor(['D']),
      condition === CONDITION_A ? 'scroll-to-bottom' : 'open-in-background-tab',
    );
  }
});

test('a guide-present condition permits one onset per stroke and records when', () => {
  const signals = [];
  let clock = 100;
  const model = createConditionModel({
    condition: CONDITION_D,
    onGuide: (detail) => signals.push(detail),
    now: () => clock,
  });

  assert.deepEqual(model.requestGuide({ dwellMs: 250 }), {
    allowed: false,
    reason: GUIDE_REFUSED_NO_STROKE,
    condition: CONDITION_D,
    onsetAt: null,
  });

  model.beginStroke(CONTEXT_LINK);
  clock = 350;
  const first = model.requestGuide({ dwellMs: 250 });
  assert.equal(first.allowed, true);
  assert.equal(first.reason, GUIDE_PERMITTED);
  assert.equal(first.onsetAt, 350);
  assert.equal(signals.length, 1);
  assert.equal(signals[0].resolvedContext, CONTEXT_LINK);
  assert.equal(signals[0].matchingContext, CONTEXT_LINK);
  assert.equal(signals[0].dwellMs, 250);

  clock = 900;
  const second = model.requestGuide({ dwellMs: 800 });
  assert.equal(second.allowed, true);
  assert.equal(second.reason, GUIDE_ALREADY_OPEN);
  assert.equal(second.onsetAt, 350, 'onset is the first permitted request, not the latest');
  assert.equal(signals.length, 1, 'one onset signal per stroke');

  // A new stroke starts with no onset again.
  model.endStroke();
  model.beginStroke(CONTEXT_LINK);
  assert.equal(model.getStroke().guideOnsetAt, null);
});

test('guide entries follow the matched column, and are empty whenever the guide is off', () => {
  for (const context of CONTEXTS) {
    for (const condition of GUIDE_OFF) {
      assert.deepEqual(guideEntriesFor(condition, context, []), []);
      assert.deepEqual(guideEntriesFor(condition, context, ['D']), []);
    }
  }

  // B on a link shows the page column (A-4); D on a link shows the link column.
  assert.equal(guideEntriesFor(CONDITION_B, CONTEXT_LINK, []).length, 6);
  const contextual = guideEntriesFor(CONDITION_D, CONTEXT_LINK, []);
  assert.equal(contextual.length, 4);
  assert.deepEqual(
    contextual.map((entry) => entry.path.join(',')).sort(),
    ['D', 'L', 'R', 'U'],
  );
  assert.throws(() => guideEntriesFor(CONDITION_A, 'video', []), TypeError);
});

/* ------------------------------------------------------------------ *
 * 5. Switching (acceptance criterion 4, FR-15)
 * ------------------------------------------------------------------ */

test('a switch between trials takes effect immediately', () => {
  const changes = [];
  const model = createConditionModel({
    condition: CONDITION_A,
    onChange: (change) => changes.push(change),
    now: () => 7,
  });
  assert.equal(model.getCondition(), CONDITION_A);

  const result = model.setCondition(CONDITION_D);
  assert.equal(result.applied, true);
  assert.equal(result.deferred, false);
  assert.equal(result.pending, null);
  assert.equal(model.getCondition(), CONDITION_D);
  assert.deepEqual(changes, [{ from: 'A', to: 'D', deferred: false }]);

  // Re-selecting the active condition is a no-op, not a spurious change.
  const again = model.setCondition(CONDITION_D);
  assert.equal(again.applied, false);
  assert.equal(again.deferred, false);
  assert.equal(changes.length, 1);

  assert.deepEqual(model.getChanges(), [{ from: 'A', to: 'D', deferred: false, at: 7 }]);
  assert.throws(() => model.setCondition('E'), TypeError);
});

test('a switch requested mid-stroke does not take effect partway through it', () => {
  const changes = [];
  const model = createConditionModel({
    condition: CONDITION_A,
    onChange: (change) => changes.push(change),
    now: () => 0,
  });

  const stroke = model.beginStroke(CONTEXT_LINK);
  assert.equal(stroke.matchingContext, CONTEXT_PAGE);

  const result = model.setCondition(CONDITION_C);
  assert.equal(result.applied, false, 'not applied mid-stroke');
  assert.equal(result.deferred, true);
  assert.equal(result.pending, CONDITION_C);
  assert.equal(model.getPendingCondition(), CONDITION_C);
  assert.deepEqual(changes, [], 'no change has taken effect yet');

  // The stroke in flight is untouched: same condition, same column, same match.
  assert.equal(model.getCondition(), CONDITION_A);
  assert.equal(model.getStroke().condition, CONDITION_A);
  assert.equal(model.getMatchingContext(), CONTEXT_PAGE);
  assert.equal(model.matchFor(['L']), 'back');
  assert.equal(model.isGuideAllowed(), false);

  // It lands when the stroke ends — on execution or abandonment alike.
  const ended = model.endStroke();
  assert.equal(ended.applied, CONDITION_C);
  assert.equal(ended.stroke.condition, CONDITION_A);
  assert.equal(model.getCondition(), CONDITION_C);
  assert.equal(model.getPendingCondition(), null);
  assert.deepEqual(changes, [{ from: 'A', to: 'C', deferred: true }]);

  // And every later stroke runs under the new condition.
  const next = model.beginStroke(CONTEXT_LINK);
  assert.equal(next.condition, CONDITION_C);
  assert.equal(next.matchingContext, CONTEXT_LINK);
  assert.equal(model.matchFor(['L']), 'copy-link');
});

test('mid-stroke switches resolve to the last request, and cancel cleanly', () => {
  const model = createConditionModel({ condition: CONDITION_B, now: () => 0 });

  model.beginStroke(CONTEXT_IMAGE);
  model.setCondition(CONDITION_C);
  model.setCondition(CONDITION_D);
  assert.equal(model.getPendingCondition(), CONDITION_D, 'last request wins');
  model.endStroke();
  assert.equal(model.getCondition(), CONDITION_D);

  // Asking for the condition already in flight cancels a queued switch.
  model.beginStroke(CONTEXT_IMAGE);
  model.setCondition(CONDITION_A);
  assert.equal(model.getPendingCondition(), CONDITION_A);
  const cancelled = model.setCondition(CONDITION_D);
  assert.equal(cancelled.deferred, false);
  assert.equal(model.getPendingCondition(), null);
  assert.equal(model.endStroke().applied, null);
  assert.equal(model.getCondition(), CONDITION_D);
});

test('the guidance factor is latched per stroke too', () => {
  const signals = [];
  const model = createConditionModel({
    condition: CONDITION_D,
    onGuide: (detail) => signals.push(detail),
    now: () => 0,
  });

  model.beginStroke(CONTEXT_LINK);
  model.setCondition(CONDITION_C);
  assert.equal(model.isGuideAllowed(), true, 'the stroke keeps the guide it started with');
  assert.equal(model.requestGuide({ dwellMs: 10_000 }).allowed, true);
  assert.equal(signals.length, 1);
  model.endStroke();

  model.beginStroke(CONTEXT_LINK);
  assert.equal(model.isGuideAllowed(), false);
  assert.equal(model.requestGuide({ dwellMs: 10_000 }).allowed, false);
  assert.equal(signals.length, 1, 'C emitted nothing');
});

/* ------------------------------------------------------------------ *
 * 6. Through a real engine (acceptance criteria 5 and 6)
 * ------------------------------------------------------------------ *
 *
 * A synthetic pointer-event source, as in engine.test.js. The engine is built
 * once, with one trie, and is never rebuilt or re-attached when the condition
 * changes — it is only ever handed a different context at press.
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
    totalListenerCount() {
      let total = 0;
      for (const list of listeners.values()) total += list.length;
      return total;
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
 * One engine, one trie, one condition model — the Phase 3 wiring in miniature.
 * The press hook is the only condition-aware code: it resolves the context,
 * latches it, and hands the engine the context to match against. The engine
 * itself knows nothing about conditions.
 *
 * @param {string} condition the starting condition
 * @returns {object} the harness
 */
function createHarness(condition) {
  const target = createFakeTarget();
  const doc = createFakeTarget();
  const executed = [];
  const guides = [];
  const model = createConditionModel({
    condition,
    onGuide: (detail) => guides.push(detail),
    now: () => 0,
  });

  /** What the DOM under the pointer would resolve to (FR-06). */
  let resolvedContext = CONTEXT_PAGE;
  /** @type {object[]} one entry per stroke, as the log will record it (FR-17) */
  const records = [];

  // Registered before attach, so it runs before the controller's own handler
  // and the engine reads the context this stroke must match against.
  target.addEventListener('pointerdown', (event) => {
    if (event.button !== 2) return;
    const stroke = model.beginStroke(resolvedContext);
    engine.setContext(stroke.matchingContext);
  });

  const engine = createEngine({
    target,
    contextMenuTarget: doc,
    trie: createVocabularyTrie(),
    context: CONTEXT_PAGE,
    now: () => 0,
    onCommand: (detail) => executed.push(detail.command),
    onResult: (result) => {
      const stroke = model.getStroke();
      records.push({
        condition: stroke.condition,
        resolvedContext: stroke.resolvedContext,
        matchingContext: stroke.matchingContext,
        command: result.command,
        guideOnsetAt: stroke.guideOnsetAt,
      });
      model.endStroke();
    },
  });
  engine.attach();

  return {
    engine,
    model,
    executed,
    guides,
    records,
    listenerCount: () => target.totalListenerCount() + doc.totalListenerCount(),
    setResolvedContext(next) {
      resolvedContext = next;
    },
    press(x, y) {
      target.dispatch('pointerdown', pointerEvent('pointerdown', { x, y }));
    },
    dragTo(from, to) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 5));
      for (let i = 1; i <= steps; i += 1) {
        target.dispatch(
          'pointermove',
          pointerEvent('pointermove', {
            x: from.x + (dx * i) / steps,
            y: from.y + (dy * i) / steps,
            button: -1,
          }),
        );
      }
    },
    release(x, y) {
      target.dispatch('pointerup', pointerEvent('pointerup', { x, y, buttons: 0 }));
    },
  };
}

/**
 * Draw one straight stroke of `tokens.length` segments, 60 px each.
 *
 * @param {object} harness the harness
 * @param {ReadonlyArray<string>} tokens the directions to draw
 * @returns {void}
 */
function stroke(harness, tokens) {
  const step = { D: { x: 0, y: 60 }, U: { x: 0, y: -60 }, L: { x: -60, y: 0 }, R: { x: 60, y: 0 } };
  let at = { x: 300, y: 300 };
  harness.press(at.x, at.y);
  for (const token of tokens) {
    const next = { x: at.x + step[token].x, y: at.y + step[token].y };
    harness.dragTo(at, next);
    at = next;
  }
  harness.release(at.x, at.y);
}

test('switching condition changes behaviour with no new engine and no re-attach', () => {
  const harness = createHarness(CONDITION_A);
  const { engine, model } = harness;
  const listenersAtStart = harness.listenerCount();
  harness.setResolvedContext(CONTEXT_LINK);

  // A — fixed: the page column applies on a link (A-4).
  stroke(harness, ['L']);
  assert.deepEqual(harness.executed, ['back']);

  // Switch live, between trials. Same engine object, same trie, same listeners.
  assert.equal(model.setCondition(CONDITION_C).applied, true);
  stroke(harness, ['L']);
  assert.deepEqual(harness.executed, ['back', 'copy-link']);

  assert.equal(harness.engine, engine, 'the engine was never rebuilt');
  assert.equal(engine.isAttached(), true);
  assert.equal(harness.listenerCount(), listenersAtStart, 'no listener was added or replaced');

  // Both trials recorded the link, whichever column they matched (F-3).
  assert.deepEqual(
    harness.records.map((record) => [
      record.condition,
      record.resolvedContext,
      record.matchingContext,
    ]),
    [
      [CONDITION_A, CONTEXT_LINK, CONTEXT_PAGE],
      [CONDITION_C, CONTEXT_LINK, CONTEXT_LINK],
    ],
  );
});

test('all four conditions run through one engine, and only the vocabulary moves', () => {
  const harness = createHarness(CONDITION_A);
  harness.setResolvedContext(CONTEXT_LINK);

  for (const condition of CONDITION_IDS) {
    harness.model.setCondition(condition);
    stroke(harness, ['D']);
  }

  assert.deepEqual(harness.executed, [
    'scroll-to-bottom',
    'scroll-to-bottom',
    'open-in-background-tab',
    'open-in-background-tab',
  ]);
  assert.deepEqual(
    harness.records.map((record) => record.resolvedContext),
    [CONTEXT_LINK, CONTEXT_LINK, CONTEXT_LINK, CONTEXT_LINK],
  );
});

test('a 10 s dwell renders no guide in A/C and the command still executes (FR-13)', () => {
  for (const condition of GUIDE_OFF) {
    const harness = createHarness(condition);
    harness.setResolvedContext(CONTEXT_LINK);

    harness.press(300, 300);
    harness.dragTo({ x: 300, y: 300 }, { x: 300, y: 360 });
    // The dwell, as long as the VRM asks for and then some.
    const decision = harness.model.requestGuide({ dwellMs: 10_000 });
    harness.release(300, 360);

    assert.equal(decision.allowed, false, `${condition} permitted a guide`);
    assert.deepEqual(harness.guides, [], `${condition} emitted a guide signal`);
    assert.equal(harness.records[0].guideOnsetAt, null, 'FR-17 guide onset stays empty');
    assert.deepEqual(
      harness.executed,
      [condition === CONDITION_A ? 'scroll-to-bottom' : 'open-in-background-tab'],
      `${condition} failed to execute the command`,
    );
  }
});

test('the same dwell in B/D is permitted, and recognition is identical', () => {
  for (const condition of GUIDE_ON) {
    const harness = createHarness(condition);
    harness.setResolvedContext(CONTEXT_LINK);

    harness.press(300, 300);
    harness.dragTo({ x: 300, y: 300 }, { x: 300, y: 360 });
    const decision = harness.model.requestGuide({ dwellMs: 10_000 });
    harness.release(300, 360);

    assert.equal(decision.allowed, true);
    assert.equal(harness.guides.length, 1);
    assert.equal(harness.records[0].guideOnsetAt, 0);
    assert.deepEqual(harness.executed, [
      condition === CONDITION_B ? 'scroll-to-bottom' : 'open-in-background-tab',
    ]);
  }
});

test('a switch during a live stroke cannot change that stroke', () => {
  const harness = createHarness(CONDITION_C);
  harness.setResolvedContext(CONTEXT_LINK);

  harness.press(300, 300);
  harness.dragTo({ x: 300, y: 300 }, { x: 240, y: 300 });
  // The operator flips the radio group while the participant is mid-stroke.
  assert.equal(harness.model.setCondition(CONDITION_A).deferred, true);
  harness.release(240, 300);

  // The stroke finished under C: the link command, not the page one.
  assert.deepEqual(harness.executed, ['copy-link']);
  assert.equal(harness.records[0].condition, CONDITION_C);
  assert.equal(harness.records[0].matchingContext, CONTEXT_LINK);

  // The switch landed at the stroke's end, and the next trial runs under A.
  assert.equal(harness.model.getCondition(), CONDITION_A);
  stroke(harness, ['L']);
  assert.deepEqual(harness.executed, ['copy-link', 'back']);
  assert.equal(harness.records[1].condition, CONDITION_A);
});

/* ------------------------------------------------------------------ *
 * 7. Constraints
 * ------------------------------------------------------------------ */

test('conditions.js is DOM-free and renders nothing', () => {
  assert.equal(typeof globalThis.document, 'undefined', 'this suite runs in plain Node');

  const source = readFileSync(CONDITIONS_SOURCE, 'utf8');
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``');

  for (const forbidden of ['document', 'window', 'navigator', 'requestAnimationFrame']) {
    assert.equal(
      new RegExp(`\\b${forbidden}\\b`).test(code),
      false,
      `conditions.js must not touch ${forbidden} — it permits a guide, it never draws one`,
    );
  }
});
