/**
 * Questionnaire tests — SRS FR-18 (six RTLX scales after each completed block,
 * stored with participant and condition), A-6 (unweighted RTLX; SUS once at
 * session end), NFR-05 (the SUS and RTLX figures), FR-19 (the one-file export),
 * NFR-06 (labels, keyboard, states); STUDY-PROTOCOL §7 and §10.2 steps 7, 12
 * and 15; VRM FR-18 row.
 *
 * The load-bearing assertions:
 *
 *   1. six scales, unweighted, presented only after — RTLX_SCALES, the
 *      a block has actually completed                  `rtlx-not-due` refusal
 *   2. a stored record is six values tagged with    — and nothing else in it;
 *      participant and condition                       no run ordinal is set
 *      (DECISIONS Q9 is NOT approved)
 *   3. SUS is administered once, at session end     — refused early, refused
 *                                                      twice
 *   4. the records ride in the same session as the  — serialize → parse →
 *      trials and survive the round trip (FR-19)       summarise
 *   5. the form labels every control, is keyboard-  — a DOM shim drives it
 *      operable, and shows loading / error / saved
 *
 * The model runs headless; the form takes its document by injection, so the
 * whole file runs under plain Node.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { parseSessionExport, serializeSession } from '../src/testbed/export.js';
import { PHASE_TEST, createSessionLogger } from '../src/testbed/logger.js';
import {
  ALREADY_RECORDED,
  FORM_ERROR,
  FORM_IDLE,
  FORM_SAVED,
  FORM_SUBMITTING,
  INSTRUMENT_RTLX,
  INSTRUMENT_SUS,
  RESPONSES_INCOMPLETE,
  RTLX_MAX,
  RTLX_MIN,
  RTLX_NOT_DUE,
  RTLX_SCALES,
  RTLX_SCALE_IDS,
  SUS_CHOICES,
  SUS_ITEMS,
  SUS_ITEM_IDS,
  SUS_NOT_DUE,
  createQuestionnaireSession,
  renderQuestionnaire,
  scoreRtlx,
  scoreSus,
  summariseQuestionnaires,
  validateRtlxResponses,
} from '../src/testbed/questionnaires.js';
import { blockOrderFor } from '../src/testbed/ordering.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MODULE_SOURCE = readFileSync(
  resolve(PROJECT_ROOT, 'src/testbed/questionnaires.js'),
  'utf8',
);

/**
 * The comments explain what the module refuses to do, so they name the very
 * thing this file checks is absent. Strip them and read the code alone.
 *
 * @param {string} source the module text
 * @returns {string} the text without comments
 */
function code(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
}

/* ------------------------------------------------------------------ *
 * Fixtures
 * ------------------------------------------------------------------ */

/** @returns {object} a consented logger for P-07, ordering index 3 */
function consentedLogger() {
  const logger = createSessionLogger({ participantId: 7, orderingIndex: 3, now: () => 5000 });
  logger.recordConsent({ affirmed: true, at: 4000, documentVersion: 'CONSENT.md 2026-09-19' });
  return logger;
}

/**
 * @param {number} [value] the value every scale gets
 * @returns {Record<string, number>} a complete RTLX set
 */
function rtlxAnswers(value = 40) {
  return Object.fromEntries(RTLX_SCALE_IDS.map((id) => [id, value]));
}

/**
 * @param {number} [value] the value every item gets
 * @returns {Record<string, number>} a complete SUS set
 */
function susAnswers(value = 3) {
  return Object.fromEntries(SUS_ITEM_IDS.map((id) => [id, value]));
}

/**
 * A favourable but not perfect SUS set — agree with the positive items,
 * disagree with the negative ones. Scores 75; a *uniform* set always scores
 * 50, whatever the value, because half the items are reverse-scored.
 *
 * @returns {Record<string, number>} a complete SUS set
 */
function susMixed() {
  return Object.fromEntries(SUS_ITEMS.map((item) => [item.id, item.positive ? 4 : 2]));
}

/**
 * @param {object} [overrides] fields to replace
 * @returns {object} one well-formed trial, so the export holds trials too
 */
function trialInput(overrides = {}) {
  return {
    condition: 'D',
    phase: PHASE_TEST,
    promptedCommand: 'save-image',
    resolvedContext: 'image',
    tokens: ['D'],
    executedCommand: 'save-image',
    strokePath: [{ x: 300, y: 300, t: 1000 }],
    captureStartAt: 1000,
    releaseAt: 1420,
    guideOnsetAt: 1250,
    ...overrides,
  };
}

/* ------------------------------------------------------------------ *
 * A minimal DOM shim — enough for a form, nothing more
 * ------------------------------------------------------------------ */

/**
 * @param {object} doc the owning document
 * @param {string} tagName the tag
 * @returns {object} a minimal element
 */
function createElement(doc, tagName) {
  const attributes = new Map();
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();

  const element = {
    nodeType: 1,
    tagName: String(tagName).toUpperCase(),
    id: '',
    className: '',
    type: '',
    name: '',
    value: '',
    checked: false,
    disabled: false,
    hidden: false,
    textContent: '',
    children: [],
    parentNode: null,

    getAttribute: (key) => (attributes.has(key) ? attributes.get(key) : null),
    setAttribute(key, next) {
      attributes.set(key, String(next));
    },
    removeAttribute(key) {
      attributes.delete(key);
    },
    hasAttribute: (key) => attributes.has(key),

    addEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    },
    /**
     * @param {string} type the event name
     * @param {object} [props] extra event properties
     * @returns {unknown} whatever the last listener returned
     */
    fire(type, props = {}) {
      let last;
      const event = { type, target: element, preventDefault() {}, ...props };
      for (const handler of (listeners.get(type) ?? []).slice()) last = handler(event);
      return last;
    },

    appendChild(child) {
      child.parentNode = element;
      element.children.push(child);
      return child;
    },
    removeChild(child) {
      const index = element.children.indexOf(child);
      if (index >= 0) element.children.splice(index, 1);
      child.parentNode = null;
      return child;
    },
    focus() {
      doc.activeElement = element;
    },
  };
  return element;
}

/** @returns {object} a minimal document with a mount point */
function createDocument() {
  const doc = {
    activeElement: null,
    createElement: (tag) => createElement(doc, tag),
  };
  doc.body = createElement(doc, 'body');
  return doc;
}

/**
 * @param {object} root an element
 * @param {(element: object) => boolean} predicate what to keep
 * @returns {object[]} every matching element in the subtree
 */
function collect(root, predicate) {
  const found = [];
  const queue = [root];
  while (queue.length > 0) {
    const element = queue.shift();
    if (predicate(element)) found.push(element);
    queue.push(...element.children);
  }
  return found;
}

/**
 * @param {object} root an element
 * @param {string} tagName the tag to gather
 * @returns {object[]} the elements
 */
function byTag(root, tagName) {
  return collect(root, (element) => element.tagName === tagName.toUpperCase());
}

/**
 * Build a form over a live questionnaire session.
 *
 * @param {object} options `{ instrument, condition, session }`
 * @returns {object} `{ doc, form }`
 */
function mountForm(options) {
  const doc = createDocument();
  const { instrument, condition = null, session = null, onSubmit } = options;
  const form = renderQuestionnaire({
    document: doc,
    mount: doc.body,
    instrument,
    condition,
    onSubmit:
      onSubmit ??
      (({ responses }) =>
        instrument === INSTRUMENT_RTLX
          ? session.submitRtlx(responses, { at: 6000 })
          : session.submitSus(responses, { at: 7000 })),
  });
  return { doc, form };
}

/* ------------------------------------------------------------------ *
 * 1. Six unweighted scales, after a completed block (FR-18, A-6, §7)
 * ------------------------------------------------------------------ */

test('RTLX is six scales, unweighted, in the NASA order', () => {
  assert.equal(RTLX_SCALES.length, 6);
  assert.deepEqual(
    [...RTLX_SCALE_IDS],
    [
      'mentalDemand',
      'physicalDemand',
      'temporalDemand',
      'performance',
      'effort',
      'frustration',
    ],
  );
  for (const scale of RTLX_SCALES) {
    assert.ok(scale.label.length > 0);
    assert.ok(scale.question.length > 0);
    assert.ok(scale.lowAnchor.length > 0 && scale.highAnchor.length > 0);
  }
  // A-6: there is no weighting step anywhere — no pairwise comparison exists.
  assert.equal(/weight|pairwise/i.test(code(MODULE_SOURCE)), false);
  assert.equal(RTLX_MIN, 0);
  assert.equal(RTLX_MAX, 100);
});

test('RTLX is refused until a block has actually completed (§7)', () => {
  const session = createQuestionnaireSession({ logger: consentedLogger() });
  assert.equal(session.getPending(), null);

  const early = session.submitRtlx(rtlxAnswers());
  assert.equal(early.recorded, false);
  assert.equal(early.reason, RTLX_NOT_DUE);
  assert.equal(session.getStatus().rtlxRecorded, 0);

  const due = session.blockCompleted('D');
  assert.equal(due.due, INSTRUMENT_RTLX);
  assert.equal(session.getPending(), INSTRUMENT_RTLX);
  assert.equal(session.getPendingCondition(), 'D');
});

test('the stored record is six values tagged with participant and condition (FR-18)', () => {
  const logger = consentedLogger();
  const session = createQuestionnaireSession({ logger });
  session.blockCompleted('D');
  const verdict = session.submitRtlx(rtlxAnswers(40), { at: 6000 });

  assert.equal(verdict.recorded, true);
  assert.equal(verdict.score, 40);
  assert.equal(verdict.record.instrument, INSTRUMENT_RTLX);
  assert.equal(verdict.record.participantId, 7);
  assert.equal(verdict.record.condition, 'D');
  assert.equal(verdict.record.recordedAt, 6000);
  assert.deepEqual(Object.keys(verdict.record.responses).sort(), [...RTLX_SCALE_IDS].sort());
  assert.equal(Object.keys(verdict.record.responses).length, 6);

  // One store, not two: the record is the logger's, and the export reads it
  // from there (FR-19).
  assert.equal(logger.getQuestionnaires().length, 1);
  assert.equal(session.getPending(), null, 'the pending RTLX is discharged');
});

test('FR-18 as written tags by participant and condition only — no run ordinal is set', () => {
  // DECISIONS Q9 (a run ordinal on the RTLX record) is a pending SRS amendment
  // that the student has NOT approved, so this module must not supply one.
  assert.equal(/runOrdinal/.test(code(MODULE_SOURCE)), false);
});

test('an incomplete or out-of-range set is refused, and nothing is stored', () => {
  const logger = consentedLogger();
  const session = createQuestionnaireSession({ logger });
  session.blockCompleted('B');

  const partial = rtlxAnswers(50);
  delete partial.frustration;
  const missing = session.submitRtlx(partial);
  assert.equal(missing.recorded, false);
  assert.equal(missing.reason, RESPONSES_INCOMPLETE);
  assert.deepEqual([...missing.check.missing], ['frustration']);

  const outOfRange = session.submitRtlx({ ...rtlxAnswers(50), effort: 140 });
  assert.equal(outOfRange.reason, RESPONSES_INCOMPLETE);
  assert.deepEqual([...outOfRange.check.invalid], ['effort']);

  // Anything beyond the six values is refused before it can reach the logger,
  // which is also what keeps a free-text field (NFR-07) out of the record.
  const extra = session.submitRtlx({ ...rtlxAnswers(50), name: 'Ada' });
  assert.equal(extra.reason, RESPONSES_INCOMPLETE);
  assert.deepEqual([...extra.check.unknown], ['name']);

  assert.equal(logger.getQuestionnaires().length, 0);
  assert.equal(session.getPending(), INSTRUMENT_RTLX, 'it is still due');
});

test('a block that ends with its RTLX unanswered is reported, not hidden', () => {
  const session = createQuestionnaireSession({ logger: consentedLogger() });
  session.blockCompleted('A');
  const second = session.blockCompleted('B');
  assert.equal(second.skipped, 'A');
  assert.deepEqual([...session.getStatus().skippedBlocks], ['A']);
});

test('nothing is recorded before consent (NFR-07) — the logger owns that gate', () => {
  const logger = createSessionLogger({ participantId: 7 });
  const session = createQuestionnaireSession({ logger });
  session.blockCompleted('D');
  assert.throws(() => session.submitRtlx(rtlxAnswers()), /consent/i);
  assert.equal(logger.getQuestionnaires().length, 0);
});

/* ------------------------------------------------------------------ *
 * 2. Scoring (NFR-05)
 * ------------------------------------------------------------------ */

test('the RTLX score is the unweighted mean of the six scales', () => {
  assert.equal(scoreRtlx(rtlxAnswers(0)), 0);
  assert.equal(scoreRtlx(rtlxAnswers(100)), 100);
  assert.equal(
    scoreRtlx({
      mentalDemand: 60,
      physicalDemand: 20,
      temporalDemand: 40,
      performance: 30,
      effort: 50,
      frustration: 10,
    }),
    35,
  );
  assert.throws(() => scoreRtlx({ mentalDemand: 10 }), TypeError);
});

test('the SUS score follows the standard 0–100 conversion', () => {
  // Best case: agree with every positive item, disagree with every negative one.
  const best = Object.fromEntries(SUS_ITEMS.map((item) => [item.id, item.positive ? 5 : 1]));
  const worst = Object.fromEntries(SUS_ITEMS.map((item) => [item.id, item.positive ? 1 : 5]));
  assert.equal(scoreSus(best), 100);
  assert.equal(scoreSus(worst), 0);
  assert.equal(scoreSus(susAnswers(3)), 50);
  assert.equal(SUS_ITEMS.length, 10);
  assert.equal(SUS_ITEMS.filter((item) => item.positive).length, 5);
  assert.throws(() => scoreSus({ ...susAnswers(3), q4: 9 }), TypeError);
});

/* ------------------------------------------------------------------ *
 * 3. SUS once, at session end (A-6, NFR-05, §10.2 step 12)
 * ------------------------------------------------------------------ */

test('SUS waits for the last block’s RTLX, then is taken exactly once', () => {
  const logger = consentedLogger();
  const session = createQuestionnaireSession({ logger });
  const order = blockOrderFor(3);

  assert.equal(session.submitSus(susMixed()).reason, SUS_NOT_DUE);

  for (const [index, condition] of order.entries()) {
    session.blockCompleted(condition);
    // Still not the end of the session while any block is outstanding.
    assert.equal(session.submitSus(susMixed()).reason, SUS_NOT_DUE, `after block ${index + 1}`);
    assert.equal(session.submitRtlx(rtlxAnswers(30 + index * 5)).recorded, true);
  }

  assert.equal(session.getPending(), INSTRUMENT_SUS);
  const verdict = session.submitSus(susMixed(), { at: 9000 });
  assert.equal(verdict.recorded, true);
  assert.equal(verdict.score, 75);
  assert.equal(verdict.record.instrument, INSTRUMENT_SUS);
  assert.equal(verdict.record.participantId, 7);
  assert.equal(verdict.record.condition, null, 'SUS is about the session, not one block');
  assert.equal(Object.keys(verdict.record.responses).length, 10);

  assert.equal(session.submitSus(susAnswers(5)).reason, ALREADY_RECORDED);
  assert.equal(session.getPending(), null);
  assert.equal(session.getStatus().complete, true);
  assert.equal(logger.getQuestionnaires().filter((r) => r.instrument === INSTRUMENT_SUS).length, 1);
});

/* ------------------------------------------------------------------ *
 * 4. The records ride in the one-file export and survive it (FR-19)
 * ------------------------------------------------------------------ */

test('a whole session exports as one file holding 4 RTLX records, 1 SUS and the trials', () => {
  const logger = consentedLogger();
  const session = createQuestionnaireSession({ logger });
  const order = blockOrderFor(3);

  for (const [index, condition] of order.entries()) {
    logger.recordTrial(
      trialInput({
        condition,
        guideOnsetAt: condition === 'B' || condition === 'D' ? 1250 : null,
      }),
    );
    session.blockCompleted(condition);
    session.submitRtlx(rtlxAnswers(20 + index * 10), { at: 6000 + index });
  }
  session.submitSus(susMixed(), { at: 9000 });

  const parsed = parseSessionExport(serializeSession(logger, { exportedAt: 9500 }));
  assert.equal(parsed.trials.length, 4);
  assert.equal(parsed.questionnaireCount, 5);
  assert.equal(parsed.questionnaires.length, 5);
  assert.deepEqual(
    parsed.questionnaires.map((record) => record.instrument),
    ['RTLX', 'RTLX', 'RTLX', 'RTLX', 'SUS'],
  );

  // Tagged with the participant and the condition, in the same file as the
  // trials they belong to (FR-18 + FR-19), and still six values apiece.
  for (const record of parsed.questionnaires) {
    assert.equal(record.participantId, 7);
    if (record.instrument !== 'RTLX') continue;
    assert.ok(order.includes(record.condition));
    assert.equal(validateRtlxResponses(record.responses).valid, true);
  }

  // Read back from the parsed file, the summary is what §10.2 step 15 checks.
  const summary = summariseQuestionnaires(parsed);
  assert.equal(summary.rtlxCount, 4);
  assert.equal(summary.susCount, 1);
  assert.deepEqual(summary.rtlx.map((entry) => entry.condition), [...order]);
  assert.deepEqual(summary.rtlx.map((entry) => entry.score), [20, 30, 40, 50]);
  assert.equal(summary.sus.score, 75);
  assert.deepEqual([...summary.duplicateConditions], []);
  assert.equal(summary.complete, true);
});

test('a re-run block leaves two records the summary flags rather than merges', () => {
  const logger = consentedLogger();
  const session = createQuestionnaireSession({ logger });
  session.blockCompleted('C');
  session.submitRtlx(rtlxAnswers(60), { at: 6000 });
  session.blockCompleted('C');
  session.submitRtlx(rtlxAnswers(20), { at: 6600 });

  const summary = summariseQuestionnaires(logger);
  assert.equal(summary.rtlxCount, 2);
  assert.deepEqual([...summary.duplicateConditions], ['C']);
  assert.deepEqual(summary.rtlx.map((entry) => entry.score), [60, 20]);
  assert.equal(summary.complete, false);
});

/* ------------------------------------------------------------------ *
 * 5. The form: labelled, keyboard-operable, with its three states (NFR-06)
 * ------------------------------------------------------------------ */

test('the RTLX form presents six labelled scales, each a keyboard-operable control', () => {
  const session = createQuestionnaireSession({ logger: consentedLogger() });
  session.blockCompleted('D');
  const { form } = mountForm({ instrument: INSTRUMENT_RTLX, condition: 'D', session });
  const root = form.getElement();

  const ranges = byTag(root, 'input').filter((input) => input.type === 'range');
  assert.equal(ranges.length, 6);
  const labels = byTag(root, 'label');
  assert.equal(labels.length, 6);

  for (const [index, scale] of RTLX_SCALES.entries()) {
    const input = ranges[index];
    const label = labels[index];
    // Every control has an accessible name, bound by id (NFR-06).
    assert.equal(label.getAttribute('for'), input.id);
    assert.equal(label.textContent, scale.label);
    assert.equal(input.getAttribute('min'), '0');
    assert.equal(input.getAttribute('max'), '100');
    assert.equal(input.getAttribute('step'), '5');
    assert.ok(input.getAttribute('aria-describedby').includes(`${input.id}-question`));
  }

  // An untouched slider is not an answer: its midpoint is never submitted.
  assert.deepEqual(form.getResponses(), {});
  const outputs = byTag(root, 'output');
  assert.equal(outputs.length, 6);
  assert.equal(outputs[0].textContent, 'Not answered');

  ranges[0].value = '75';
  ranges[0].fire('input');
  assert.deepEqual(form.getResponses(), { mentalDemand: 75 });
  assert.equal(outputs[0].textContent, '75 / 100');
});

test('the SUS form presents ten statements, each five labelled radio choices', () => {
  const { form } = mountForm({
    instrument: INSTRUMENT_SUS,
    onSubmit: () => ({ recorded: true, reason: null }),
  });
  const root = form.getElement();

  assert.equal(byTag(root, 'fieldset').length, 10);
  assert.equal(byTag(root, 'legend').length, 10);
  const radios = byTag(root, 'input');
  assert.equal(radios.length, 10 * SUS_CHOICES.length);
  const labels = byTag(root, 'label');
  assert.equal(labels.length, radios.length);
  for (const [index, radio] of radios.entries()) {
    assert.equal(radio.type, 'radio');
    assert.equal(labels[index].getAttribute('for'), radio.id);
    assert.ok(labels[index].textContent.length > 0);
  }
  // One radio group per item, so arrow keys move within one statement only.
  assert.equal(new Set(radios.map((radio) => radio.name)).size, 10);

  radios[3].fire('change');
  assert.deepEqual(form.getResponses(), { q1: 4 });
});

test('submitting an unfinished form shows an error and stores nothing', async () => {
  const logger = consentedLogger();
  const session = createQuestionnaireSession({ logger });
  session.blockCompleted('D');
  const { doc, form } = mountForm({ instrument: INSTRUMENT_RTLX, condition: 'D', session });

  form.setAnswer('mentalDemand', 40);
  const verdict = await form.submit();

  assert.equal(verdict.recorded, false);
  assert.equal(verdict.reason, RESPONSES_INCOMPLETE);
  assert.equal(form.getState(), FORM_ERROR);
  assert.equal(form.getElement().getAttribute('data-state'), FORM_ERROR);
  assert.equal(form.getStatusElement().hidden, false);
  assert.match(form.getStatusElement().textContent, /1 of 6 answered/);
  assert.equal(doc.activeElement.id, form.getElement().id.replace('-form', '-physicalDemand'));
  assert.equal(logger.getQuestionnaires().length, 0);
});

test('a complete form runs idle → submitting → saved, and the answers land in the log', async () => {
  const logger = consentedLogger();
  const session = createQuestionnaireSession({ logger });
  session.blockCompleted('D');

  /** @type {(value: object) => void} */
  let release = () => {};
  const inFlight = new Promise((settle) => {
    release = settle;
  });
  const { form } = mountForm({
    instrument: INSTRUMENT_RTLX,
    condition: 'D',
    session,
    onSubmit: async ({ responses }) => {
      await inFlight;
      return session.submitRtlx(responses, { at: 6000 });
    },
  });

  assert.equal(form.getState(), FORM_IDLE);
  for (const id of RTLX_SCALE_IDS) form.setAnswer(id, 45);

  const pending = form.submit();
  assert.equal(form.getState(), FORM_SUBMITTING);
  const button = byTag(form.getElement(), 'button')[0];
  assert.equal(button.disabled, true, 'the button cannot be pressed twice');
  assert.match(form.getStatusElement().textContent, /Saving/);

  release(undefined);
  const verdict = await pending;

  assert.equal(verdict.recorded, true);
  assert.equal(form.getState(), FORM_SAVED);
  assert.equal(button.disabled, false);
  assert.match(form.getStatusElement().textContent, /Saved/);
  assert.equal(logger.getQuestionnaires().length, 1);
  assert.equal(logger.getQuestionnaires()[0].condition, 'D');
  assert.equal(scoreRtlx(logger.getQuestionnaires()[0].responses), 45);
});

test('a refusal from the session is shown on the form, not swallowed', async () => {
  const session = createQuestionnaireSession({ logger: consentedLogger() });
  const { form } = mountForm({ instrument: INSTRUMENT_RTLX, condition: 'D', session });
  for (const id of RTLX_SCALE_IDS) form.setAnswer(id, 10);

  const verdict = await form.submit();
  assert.equal(verdict.recorded, false);
  assert.equal(verdict.reason, RTLX_NOT_DUE);
  assert.equal(form.getState(), FORM_ERROR);
  assert.match(form.getStatusElement().textContent, /No completed block/);
});

test('a thrown error is reported on the form and nothing is left mid-flight', async () => {
  const { form } = mountForm({
    instrument: INSTRUMENT_SUS,
    onSubmit: () => {
      throw new Error('consent has not been recorded');
    },
  });
  for (const id of SUS_ITEM_IDS) form.setAnswer(id, 4);

  const verdict = await form.submit();
  assert.equal(verdict.recorded, false);
  assert.equal(form.getState(), FORM_ERROR);
  assert.match(form.getStatusElement().textContent, /consent has not been recorded/);
});

test('the form is submitted by its own submit event, and destroy leaves nothing behind', async () => {
  const session = createQuestionnaireSession({ logger: consentedLogger() });
  session.blockCompleted('A');
  const { doc, form } = mountForm({ instrument: INSTRUMENT_RTLX, condition: 'A', session });
  for (const id of RTLX_SCALE_IDS) form.setAnswer(id, 25);

  await form.getElement().fire('submit');
  assert.equal(form.getState(), FORM_SAVED);

  form.focusFirst();
  assert.ok(doc.activeElement.id.endsWith('-mentalDemand'));

  form.destroy();
  assert.equal(doc.body.children.length, 0);
});
