/**
 * Session logger and export tests — SRS FR-17 (14 atomic values, 12 always
 * populated), FR-18 (the run ordinal on the questionnaire record), FR-19 (one
 * JSON file, downloaded locally), NFR-07 (consent gate, no PII, nothing over
 * the network); STUDY-PROTOCOL §8 (the field table), §6.3, §9.1, §9.2, §9.3;
 * DECISIONS Q2 + its Q5 amendment, Q3, Q4, Q9.
 *
 * The load-bearing assertions:
 *
 *   1. the record is exactly the §8 table       — 14 keys, 12 non-empty, the
 *      and the two conditional values agree       onset and its cause together
 *   2. an abandoned trial is a *value*, not a   — tokens [], executed 'none',
 *      gap, and is scored incorrect               correct false (Q3, Q4)
 *   3. numbering is continuous across blocks    — never reset (§3.4, §9.2)
 *   4. practice is logged and excluded          — phase, getCounts (§6.3, Q5)
 *   5. no trial before consent, no PII ever     — NFR-07
 *   6. export is one file that parses, holding  — FR-19 round trip, and the
 *      every trial and questionnaire record        download touches no network
 *   7. a repeated block's two RTLX records      — run ordinal 1 then 2, on the
 *      are told apart by their ordinal             questionnaire record only (Q9)
 *
 * Everything runs under plain Node: the download path takes its document, URL
 * and Blob factory by injection.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  GUIDE_TRIGGER_MID_STROKE,
  GUIDE_TRIGGER_PRESS_HOLD,
} from '../src/testbed/guide.js';
import {
  ALWAYS_POPULATED_FIELDS,
  CONDITIONAL_TRIAL_FIELD,
  CONDITIONAL_TRIAL_FIELDS,
  CONSENT_NOT_AFFIRMED,
  EXECUTED_NONE,
  PHASE_PRACTICE,
  PHASE_TEST,
  TRIAL_FIELDS,
  createSessionLogger,
  formatParticipantId,
  isPopulated,
  validateTrialRecord,
} from '../src/testbed/logger.js';
import {
  EXPORT_SCHEMA,
  buildSessionExport,
  downloadSession,
  parseSessionExport,
  serializeSession,
  sessionFileName,
} from '../src/testbed/export.js';

/** A short, plausible stroke path — FR-17 field 10. */
const PATH = [
  { x: 300, y: 300, t: 1000 },
  { x: 300, y: 334, t: 1040 },
  { x: 300, y: 360, t: 1080 },
];

/**
 * A logger with consent already given, ready to record.
 *
 * @param {object} [options] `{ participantId, orderingIndex }`
 * @returns {object} the logger
 */
function consentedLogger(options = {}) {
  const logger = createSessionLogger({
    participantId: 7,
    orderingIndex: 3,
    now: () => 5000,
    ...options,
  });
  logger.recordConsent({ affirmed: true, at: 4000, documentVersion: 'CONSENT.md 2026-09-19' });
  return logger;
}

/**
 * One well-formed trial input; overrides are merged over it.
 *
 * Fields 13 and 14 move together: a caller that clears the onset without saying
 * anything about the trigger means "no guide bloomed", which is both of them
 * empty, so the fixture cannot hand `recordTrial` a pair that disagrees.
 *
 * @param {object} [overrides] fields to replace
 * @returns {object} the input for `recordTrial`
 */
function trialInput(overrides = {}) {
  const input = {
    condition: 'D',
    phase: PHASE_TEST,
    promptedCommand: 'save-image',
    resolvedContext: 'image',
    tokens: ['D'],
    executedCommand: 'save-image',
    strokePath: PATH,
    captureStartAt: 1000,
    releaseAt: 1420,
    guideOnsetAt: 1250,
    guideTrigger: GUIDE_TRIGGER_MID_STROKE,
    ...overrides,
  };
  if (
    (input.guideOnsetAt === null || input.guideOnsetAt === undefined) &&
    overrides.guideTrigger === undefined
  ) {
    input.guideTrigger = null;
  }
  return input;
}

/* ------------------------------------------------------------------ *
 * 1. The record is the protocol §8 table — 14 values, 12 populated
 * ------------------------------------------------------------------ */

test('FR-17 is 14 atomic values of which 12 are always populated (Q2, Q5 and the trigger)', () => {
  assert.equal(TRIAL_FIELDS.length, 14);
  assert.equal(ALWAYS_POPULATED_FIELDS.length, 12);
  assert.equal(CONDITIONAL_TRIAL_FIELD, 'guideOnsetAt');
  assert.deepEqual([...CONDITIONAL_TRIAL_FIELDS], ['guideOnsetAt', 'guideTrigger']);
  for (const field of CONDITIONAL_TRIAL_FIELDS) {
    assert.ok(!ALWAYS_POPULATED_FIELDS.includes(field), `${field} is conditional`);
  }
  // Protocol §8 table order, field 1 to field 14.
  assert.deepEqual(
    [...TRIAL_FIELDS],
    [
      'participantId',
      'condition',
      'trialNumber',
      'phase',
      'promptedCommand',
      'resolvedContext',
      'tokens',
      'executedCommand',
      'correct',
      'strokePath',
      'captureStartAt',
      'releaseAt',
      'guideOnsetAt',
      'guideTrigger',
    ],
  );
});

test('every field is populated with the right value, and nothing else is recorded', () => {
  const logger = consentedLogger();
  const record = logger.recordTrial(trialInput());

  assert.deepEqual(Object.keys(record).sort(), [...TRIAL_FIELDS].sort());
  assert.equal(record.participantId, 7);
  assert.equal(record.condition, 'D');
  assert.equal(record.trialNumber, 1);
  assert.equal(record.phase, PHASE_TEST);
  assert.equal(record.promptedCommand, 'save-image');
  assert.equal(record.resolvedContext, 'image');
  assert.deepEqual([...record.tokens], ['D']);
  assert.equal(record.executedCommand, 'save-image');
  assert.equal(record.correct, true);
  assert.deepEqual(record.strokePath.map((point) => point.x), [300, 300, 300]);
  assert.equal(record.captureStartAt, 1000);
  assert.equal(record.releaseAt, 1420);
  assert.equal(record.guideOnsetAt, 1250);
  assert.equal(record.guideTrigger, GUIDE_TRIGGER_MID_STROKE);

  const verdict = validateTrialRecord(record);
  assert.deepEqual([...verdict.missing], []);
  assert.deepEqual([...verdict.absent], []);
  assert.deepEqual([...verdict.unknown], []);
  assert.equal(verdict.valid, true);
});

test('the guide onset is the only value that may be empty, where FR-13 allows it', () => {
  const logger = consentedLogger();
  // C is guide-absent: the onset is empty, and the other 12 are still populated.
  const unguided = logger.recordTrial(
    trialInput({ condition: 'C', guideOnsetAt: null, promptedCommand: 'copy-image' }),
  );
  assert.equal(unguided.guideOnsetAt, null);
  assert.equal(validateTrialRecord(unguided).valid, true);

  // D permits a guide but this stroke never asked for one.
  const noDwell = logger.recordTrial(trialInput({ guideOnsetAt: null }));
  assert.equal(noDwell.guideOnsetAt, null);
  assert.equal(validateTrialRecord(noDwell).valid, true);

  // A guide-absent condition can never carry an onset (FR-13).
  assert.throws(
    () => logger.recordTrial(trialInput({ condition: 'A', promptedCommand: 'back' })),
    /never shows a guide/,
  );
});

test('field 14 records which kind of bloom raised the guide, or null when none did', () => {
  const logger = consentedLogger();

  // A press held still before ever crossing FR-01's gate: asked before
  // attempting anything.
  const pressHold = logger.recordTrial(
    trialInput({ guideOnsetAt: 1120, guideTrigger: GUIDE_TRIGGER_PRESS_HOLD }),
  );
  assert.equal(pressHold.guideTrigger, GUIDE_TRIGGER_PRESS_HOLD);
  assert.equal(pressHold.guideOnsetAt, 1120);
  assert.equal(validateTrialRecord(pressHold).valid, true);

  // A hesitation part-way through a stroke: started, then got stuck.
  const midStroke = logger.recordTrial(
    trialInput({ guideOnsetAt: 1310, guideTrigger: GUIDE_TRIGGER_MID_STROKE }),
  );
  assert.equal(midStroke.guideTrigger, GUIDE_TRIGGER_MID_STROKE);

  // No guide at all: both conditional values are null, and the record is valid.
  const unguided = logger.recordTrial(trialInput({ guideOnsetAt: null }));
  assert.equal(unguided.guideOnsetAt, null);
  assert.equal(unguided.guideTrigger, null);
  assert.equal(validateTrialRecord(unguided).valid, true);

  // Guide-absent conditions likewise (FR-13).
  const absent = logger.recordTrial(
    trialInput({ condition: 'A', promptedCommand: 'back', guideOnsetAt: null }),
  );
  assert.equal(absent.guideTrigger, null);
});

test('fields 13 and 14 cannot disagree, and no other trigger value is accepted', () => {
  const logger = consentedLogger();

  assert.throws(
    () => logger.recordTrial(trialInput({ guideOnsetAt: null, guideTrigger: 'press-hold' })),
    /conditional on the same guide/,
  );
  assert.throws(() => logger.recordTrial(trialInput({ guideTrigger: 'early' })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ guideTrigger: true })), TypeError);
  assert.equal(logger.getTrialCount(), 0);
});

test('a session source supplies field 14 for a record path that carries only the onset', () => {
  let trigger = GUIDE_TRIGGER_PRESS_HOLD;
  const logger = consentedLogger({ getGuideTrigger: () => trigger });

  // `trial-engine.js` states the onset and nothing about its cause.
  const first = logger.recordTrial({ ...trialInput(), guideTrigger: undefined });
  assert.equal(first.guideTrigger, GUIDE_TRIGGER_PRESS_HOLD);

  trigger = GUIDE_TRIGGER_MID_STROKE;
  const second = logger.recordTrial({ ...trialInput(), guideTrigger: undefined });
  assert.equal(second.guideTrigger, GUIDE_TRIGGER_MID_STROKE);

  // It is never consulted on a trial that showed no guide.
  trigger = GUIDE_TRIGGER_MID_STROKE;
  const unguided = logger.recordTrial({
    ...trialInput({ guideOnsetAt: null }),
    guideTrigger: undefined,
  });
  assert.equal(unguided.guideTrigger, null);

  // An explicit value wins over the source.
  trigger = GUIDE_TRIGGER_MID_STROKE;
  const stated = logger.recordTrial(trialInput({ guideTrigger: GUIDE_TRIGGER_PRESS_HOLD }));
  assert.equal(stated.guideTrigger, GUIDE_TRIGGER_PRESS_HOLD);

  assert.throws(
    () => createSessionLogger({ getGuideTrigger: 'press-hold' }),
    /getGuideTrigger must be a function/,
  );
});

test('a record missing or over-filled is caught by the FR-17 check, not waved through', () => {
  assert.equal(validateTrialRecord({}).valid, false);
  assert.equal(validateTrialRecord({}).absent.length, 14);

  const logger = consentedLogger();
  const record = logger.recordTrial(trialInput());
  assert.equal(validateTrialRecord({ ...record, extra: 1 }).valid, false);
  assert.deepEqual([...validateTrialRecord({ ...record, extra: 1 }).unknown], ['extra']);
  assert.equal(validateTrialRecord({ ...record, condition: '' }).valid, false);

  // DECISIONS Q3's reading of "non-empty": present with a defined value.
  assert.equal(isPopulated([]), true);
  assert.equal(isPopulated(false), true);
  assert.equal(isPopulated(0), true);
  assert.equal(isPopulated(null), false);
  assert.equal(isPopulated(undefined), false);
  assert.equal(isPopulated(''), false);
});

test('malformed values are refused rather than logged', () => {
  const logger = consentedLogger();
  assert.throws(() => logger.recordTrial(trialInput({ condition: 'E' })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ phase: 'warmup' })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ promptedCommand: 'teleport' })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ resolvedContext: 'video' })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ tokens: 'D' })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ tokens: ['Z'] })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ executedCommand: 'teleport' })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ strokePath: null })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ strokePath: [{ x: 1 }] })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ captureStartAt: 'soon' })), TypeError);
  assert.throws(() => logger.recordTrial(trialInput({ releaseAt: undefined })), TypeError);
  assert.equal(logger.getTrialCount(), 0);
});

/* ------------------------------------------------------------------ *
 * 2. Abandonment — Q3 (an empty array is a value) and Q4 (incorrect)
 * ------------------------------------------------------------------ */

test('an abandoned trial logs an explicit empty token array and scores incorrect', () => {
  const logger = consentedLogger();
  const record = logger.recordTrial(
    trialInput({ tokens: [], executedCommand: EXECUTED_NONE, guideOnsetAt: null }),
  );

  // Q3: a defined value, not a missing field.
  assert.ok(Object.prototype.hasOwnProperty.call(record, 'tokens'));
  assert.ok(Array.isArray(record.tokens));
  assert.deepEqual([...record.tokens], []);
  assert.notEqual(record.tokens, undefined);
  assert.notEqual(record.tokens, null);

  // Q4 and protocol §8 fields 8 and 9.
  assert.equal(record.executedCommand, EXECUTED_NONE);
  assert.equal(record.correct, false);

  // All 12 always-populated values are still non-empty.
  assert.equal(validateTrialRecord(record).valid, true);
});

test('a null executed command is normalised to the "none" token, never left empty', () => {
  const logger = consentedLogger();
  const record = logger.recordTrial(
    trialInput({ tokens: [], executedCommand: null, guideOnsetAt: null }),
  );
  assert.equal(record.executedCommand, EXECUTED_NONE);
  assert.equal(validateTrialRecord(record).valid, true);
});

test('correctness is computed from the prompt, not taken from the caller (Q4)', () => {
  const logger = consentedLogger();
  const wrong = logger.recordTrial(
    trialInput({ executedCommand: 'copy-image', guideOnsetAt: null }),
  );
  assert.equal(wrong.correct, false);

  assert.throws(
    () =>
      logger.recordTrial(
        trialInput({ executedCommand: EXECUTED_NONE, tokens: [], correct: true }),
      ),
    /cannot be overridden/,
  );
});

test('an abandonment is incorrect but out of the selection-time mean (Q4)', () => {
  const logger = consentedLogger();
  logger.recordTrial(trialInput({ captureStartAt: 0, releaseAt: 400, guideOnsetAt: null }));
  logger.recordTrial(
    trialInput({
      executedCommand: 'copy-image',
      captureStartAt: 0,
      releaseAt: 900,
      guideOnsetAt: null,
    }),
  );
  logger.recordTrial(
    trialInput({
      tokens: [],
      executedCommand: EXECUTED_NONE,
      captureStartAt: 0,
      releaseAt: 4000,
      guideOnsetAt: null,
    }),
  );

  const counts = logger.getCounts();
  assert.equal(counts.analysed, 3);
  assert.equal(counts.correct, 1);
  assert.equal(counts.incorrect, 2);
  assert.equal(counts.abandoned, 1);
  // NFR-03: the abandonment is in the accuracy denominator.
  assert.equal(counts.accuracy, 1 / 3);
  assert.equal(counts.abandonmentRate, 1 / 3);
  // NFR-04: the mean is over correct trials only — 400 ms, not (400+900+4000)/3.
  assert.equal(counts.meanSelectionTimeMs, 400);
});

/* ------------------------------------------------------------------ *
 * 3. Numbering is continuous across the session (§3.4, §9.2)
 * ------------------------------------------------------------------ */

test('trial numbering never resets, not at a block boundary and not on a re-run', () => {
  const logger = consentedLogger();
  for (let i = 0; i < 10; i += 1) logger.recordTrial(trialInput({ guideOnsetAt: null }));
  // A second block, and a third that repeats the first (§9.2).
  for (let i = 0; i < 10; i += 1) {
    logger.recordTrial(
      trialInput({
        condition: 'B',
        promptedCommand: 'back',
        executedCommand: 'back',
        guideOnsetAt: null,
      }),
    );
  }
  for (let i = 0; i < 5; i += 1) logger.recordTrial(trialInput({ guideOnsetAt: null }));

  const numbers = logger.getTrials().map((trial) => trial.trialNumber);
  assert.equal(numbers.length, 25);
  assert.deepEqual(numbers, Array.from({ length: 25 }, (unused, index) => index + 1));
  assert.equal(new Set(numbers).size, 25);
  assert.equal(logger.peekTrialNumber(), 26);
});

/* ------------------------------------------------------------------ *
 * 4. Practice is logged and excluded from analysis (§6.3, Q5)
 * ------------------------------------------------------------------ */

test('practice trials are logged with phase practice and excluded from the analysis counts', () => {
  const logger = consentedLogger();
  for (let i = 0; i < 4; i += 1) {
    logger.recordTrial(trialInput({ phase: PHASE_PRACTICE, guideOnsetAt: null }));
  }
  for (let i = 0; i < 6; i += 1) logger.recordTrial(trialInput({ guideOnsetAt: null }));

  assert.equal(logger.getTrialCount(), 10);
  assert.equal(logger.getPracticeTrials().length, 4);
  assert.ok(logger.getPracticeTrials().every((trial) => trial.phase === PHASE_PRACTICE));
  assert.equal(logger.getAnalysisTrials().length, 6);
  assert.ok(logger.getAnalysisTrials().every((trial) => trial.phase === PHASE_TEST));

  const counts = logger.getCounts();
  assert.equal(counts.logged, 10);
  assert.equal(counts.practice, 4);
  assert.equal(counts.analysed, 6);
  assert.equal(counts.correct, 6);
  assert.equal(counts.accuracy, 1);

  // Practice still occupies its own trial numbers — the audit trail is whole.
  assert.deepEqual(
    logger.getTrials().map((trial) => trial.trialNumber),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
});

/* ------------------------------------------------------------------ *
 * 5. The consent gate and the no-PII rule (NFR-07)
 * ------------------------------------------------------------------ */

test('no trial and no questionnaire is recorded before consent', () => {
  const logger = createSessionLogger({ participantId: 2, orderingIndex: 1, now: () => 0 });
  assert.equal(logger.hasConsent(), false);
  assert.throws(() => logger.recordTrial(trialInput()), /consent has not been recorded/);
  assert.throws(
    () => logger.recordQuestionnaire({ instrument: 'RTLX', responses: { effort: 5 } }),
    /consent has not been recorded/,
  );
  assert.equal(logger.getTrialCount(), 0);
});

test('consent needs an explicit affirmative action', () => {
  const logger = createSessionLogger({ participantId: 2, now: () => 90 });
  assert.deepEqual(logger.recordConsent({}).reason, CONSENT_NOT_AFFIRMED);
  assert.equal(logger.recordConsent({ affirmed: 'yes' }).recorded, false);
  assert.equal(logger.recordConsent({ affirmed: false }).recorded, false);
  assert.equal(logger.hasConsent(), false);

  const given = logger.recordConsent({ affirmed: true });
  assert.equal(given.recorded, true);
  assert.equal(logger.hasConsent(), true);
  assert.equal(logger.getConsent().affirmed, true);
  assert.equal(logger.getConsent().at, 90);
});

test('the participant is an index, and personal data is refused outright', () => {
  assert.throws(() => createSessionLogger({ participantId: 'Jane Doe' }), TypeError);
  assert.throws(() => createSessionLogger({ participantId: 'jane@example.com' }), TypeError);
  assert.throws(() => createSessionLogger({ participantId: 0 }), TypeError);
  assert.equal(createSessionLogger({ participantId: '7' }).getParticipantId(), 7);
  assert.equal(formatParticipantId(7), 'P-07');

  const logger = consentedLogger();
  assert.throws(() => logger.recordConsent({ affirmed: true, name: 'Jane' }), /personal data/);
  assert.throws(
    () => logger.recordQuestionnaire({ instrument: 'SUS', responses: { email: 'x@y.z' } }),
    /personal data/,
  );
  assert.throws(() => logger.identify({ participantId: 3, fullName: 'Jane' }), /personal data/);
});

test('the identity is fixed once trials exist', () => {
  const logger = consentedLogger();
  logger.identify({ participantId: 9, orderingIndex: 2 });
  assert.equal(logger.getParticipantId(), 9);
  assert.equal(logger.getOrderingIndex(), 2);
  logger.recordTrial(trialInput({ guideOnsetAt: null }));
  assert.throws(() => logger.identify({ participantId: 10 }), /fixed once trials are logged/);
  assert.throws(() => logger.identify({ orderingIndex: 9 }), /fixed once trials are logged/);
});

/* ------------------------------------------------------------------ *
 * 6. Export — one file, every record, parses, no network (FR-19, NFR-07)
 * ------------------------------------------------------------------ */

/**
 * Fill a session: practice trials, test trials, an abandonment, and the two
 * questionnaire kinds.
 *
 * @returns {object} the logger
 */
function fullSession() {
  const logger = consentedLogger();
  for (let i = 0; i < 2; i += 1) {
    logger.recordTrial(trialInput({ phase: PHASE_PRACTICE, guideOnsetAt: null }));
  }
  logger.recordTrial(trialInput());
  logger.recordTrial(
    trialInput({ tokens: [], executedCommand: EXECUTED_NONE, guideOnsetAt: null }),
  );
  logger.recordQuestionnaire({
    instrument: 'RTLX',
    condition: 'D',
    runOrdinal: 1,
    responses: { mentalDemand: 40, effort: 55 },
    at: 6000,
  });
  logger.recordQuestionnaire({ instrument: 'SUS', responses: { q1: 4, q2: 2 }, at: 7000 });
  return logger;
}

test('the export is one object holding every trial and questionnaire record', () => {
  const logger = fullSession();
  const payload = buildSessionExport(logger, { exportedAt: 8000, label: 'after-block-1' });

  assert.equal(payload.schema, EXPORT_SCHEMA);
  assert.equal(payload.trialCount, 4);
  assert.equal(payload.trials.length, logger.getTrialCount());
  assert.equal(payload.questionnaireCount, 2);
  assert.equal(payload.questionnaires.length, 2);
  assert.deepEqual(
    payload.questionnaires.map((record) => record.instrument),
    ['RTLX', 'SUS'],
  );
  assert.equal(payload.session.participantId, 7);
  assert.equal(payload.session.participantLabel, 'P-07');
  assert.equal(payload.session.orderingIndex, 3);
  assert.equal(payload.session.consent.affirmed, true);
  assert.equal(payload.session.counts.practice, 2);
  assert.equal(payload.session.counts.analysed, 2);
});

test('the exported JSON round-trips: it parses, and every record survives intact', () => {
  const logger = fullSession();
  const json = serializeSession(logger, { exportedAt: 8000 });

  const parsed = parseSessionExport(json);
  assert.deepEqual(parsed, JSON.parse(json));
  assert.equal(parsed.trials.length, 4);
  assert.equal(parsed.questionnaires.length, 2);

  // Field for field, FR-17 survives the trip — including the empty token array
  // of the abandoned trial, which JSON keeps as a value (Q3).
  for (const [index, trial] of parsed.trials.entries()) {
    assert.equal(validateTrialRecord(trial).valid, true, `trial ${index + 1}`);
    assert.deepEqual(Object.keys(trial).sort(), [...TRIAL_FIELDS].sort());
  }
  const abandoned = parsed.trials.at(-1);
  assert.deepEqual(abandoned.tokens, []);
  assert.equal(abandoned.executedCommand, EXECUTED_NONE);
  assert.equal(abandoned.correct, false);
  assert.deepEqual(
    parsed.trials.map((trial) => trial.trialNumber),
    [1, 2, 3, 4],
  );

  assert.throws(() => parseSessionExport('{"schema":"something-else"}'), /not a prism-session/);
  assert.throws(() => parseSessionExport(''), TypeError);
});

test('the exported file carries no name, email or IP field (NFR-07)', () => {
  const json = serializeSession(fullSession(), { exportedAt: 8000 });
  const keys = new Set();
  JSON.parse(json, function collect(key, value) {
    if (key !== '') keys.add(key.toLowerCase());
    return value;
  });
  for (const forbidden of ['name', 'email', 'ip', 'ipaddress', 'address', 'phone']) {
    assert.ok(!keys.has(forbidden), `exported file must not carry a ${forbidden} field`);
  }
  assert.ok(!/@/.test(json));
  assert.equal(JSON.parse(json).session.participantId, 7);
});

test('the file name follows the protocol §9.1 convention', () => {
  const logger = fullSession();
  assert.equal(sessionFileName(logger), 'P-07_session.json');
  assert.equal(sessionFileName(logger, { label: 'after-block-2' }), 'P-07_after-block-2.json');
  assert.equal(sessionFileName(logger, { label: 'After Block 2!' }), 'P-07_after-block-2.json');
});

/**
 * A document, URL and Blob stand-in — the whole download surface, injected.
 *
 * @returns {object} the fake and its records
 */
function createFakeDownloadSurface() {
  const created = [];
  const revoked = [];
  const blobs = [];
  const clicks = [];
  const anchors = [];

  const doc = {
    body: {
      children: [],
      appendChild(node) {
        this.children.push(node);
      },
      removeChild(node) {
        this.children = this.children.filter((child) => child !== node);
      },
    },
    createElement(tag) {
      const anchor = {
        tag,
        href: null,
        download: null,
        rel: null,
        click() {
          clicks.push({ href: anchor.href, download: anchor.download });
        },
      };
      anchors.push(anchor);
      return anchor;
    },
  };

  const url = {
    createObjectURL(blob) {
      blobs.push(blob);
      const objectUrl = `blob:prism/${blobs.length}`;
      created.push(objectUrl);
      return objectUrl;
    },
    revokeObjectURL(objectUrl) {
      revoked.push(objectUrl);
    },
  };

  return {
    doc,
    url,
    anchors,
    clicks,
    created,
    revoked,
    blobs,
    createBlob: (parts, init) => ({ parts, type: init.type, text: parts.join('') }),
  };
}

test('Export downloads one JSON file locally, and makes no network request', () => {
  const surface = createFakeDownloadSurface();
  const logger = fullSession();

  // Anything that could leave the machine is stubbed to fail loudly.
  const calls = [];
  const original = {
    fetch: globalThis.fetch,
    XMLHttpRequest: globalThis.XMLHttpRequest,
    sendBeacon: globalThis.navigator?.sendBeacon,
  };
  if (globalThis.navigator !== undefined) {
    globalThis.navigator.sendBeacon = () => {
      calls.push('sendBeacon');
      throw new Error('sendBeacon must never be called (NFR-07)');
    };
  }
  globalThis.fetch = () => {
    calls.push('fetch');
    throw new Error('fetch must never be called (NFR-07)');
  };
  globalThis.XMLHttpRequest = function XMLHttpRequestStub() {
    calls.push('xhr');
    throw new Error('XMLHttpRequest must never be used (NFR-07)');
  };

  let result;
  try {
    result = downloadSession(logger, {
      document: surface.doc,
      url: surface.url,
      createBlob: surface.createBlob,
      label: 'after-block-1',
      exportedAt: 8000,
    });
  } finally {
    globalThis.fetch = original.fetch;
    globalThis.XMLHttpRequest = original.XMLHttpRequest;
    if (globalThis.navigator !== undefined) {
      globalThis.navigator.sendBeacon = original.sendBeacon;
    }
  }

  assert.deepEqual(calls, []);

  // Exactly one file, named per §9.1, clicked once and then cleaned up.
  assert.equal(surface.blobs.length, 1);
  assert.equal(surface.clicks.length, 1);
  assert.equal(result.fileName, 'P-07_after-block-1.json');
  assert.equal(surface.clicks[0].download, 'P-07_after-block-1.json');
  assert.equal(surface.clicks[0].href, surface.created[0]);
  assert.equal(surface.blobs[0].type, 'application/json');
  assert.deepEqual(surface.revoked, surface.created);
  assert.deepEqual(surface.doc.body.children, []);

  // The bytes that were downloaded are the session, and they parse (FR-19).
  const parsed = parseSessionExport(surface.blobs[0].text);
  assert.equal(parsed.trials.length, 4);
  assert.equal(parsed.questionnaires.length, 2);
  assert.equal(result.trialCount, 4);
  assert.equal(result.bytes, surface.blobs[0].text.length);
});

test('the download refuses to guess at a document under Node', () => {
  assert.throws(() => downloadSession(fullSession(), { document: null }), /document is required/);
  assert.throws(
    () => downloadSession(fullSession(), { document: { createElement: () => ({}) }, url: null }),
    /createObjectURL/,
  );
  assert.throws(() => buildSessionExport(null), TypeError);
});

test('a snapshot is a copy: mutating it cannot rewrite the log', () => {
  const logger = fullSession();
  const session = logger.getSession();
  session.trials[0].condition = 'A';
  session.trials.push({ tampered: true });
  assert.equal(logger.getTrials()[0].condition, 'D');
  assert.equal(logger.getTrialCount(), 4);
  assert.equal(buildSessionExport(logger, { exportedAt: 1 }).trials.length, 4);
});

/* ------------------------------------------------------------------ *
 * 7. FR-18's run ordinal — a repeated block's two RTLX records (Q9)
 * ------------------------------------------------------------------ */

/**
 * The six RTLX scales. The logger only requires an object; the scale names and
 * ranges are `questionnaires.js`'s business.
 *
 * @param {number} [value] the rating every scale carries
 * @returns {Record<string, number>} the six responses
 */
function rtlxResponses(value = 40) {
  return {
    mentalDemand: value,
    physicalDemand: value,
    temporalDemand: value,
    performance: value,
    effort: value,
    frustration: value,
  };
}

/**
 * One block's worth of trials under a condition that never shows a guide.
 *
 * @param {object} logger the session logger
 * @param {string} condition the condition the block runs under
 * @returns {void}
 */
function runBlock(logger, condition) {
  for (let i = 0; i < 3; i += 1) {
    logger.recordTrial(trialInput({ condition, guideOnsetAt: null }));
  }
}

test('a block re-run in the same session gives its RTLX the next run ordinal', () => {
  const logger = consentedLogger();

  // Condition C runs, ends, and its RTLX is administered (FR-18).
  runBlock(logger, 'C');
  const first = logger.recordQuestionnaire({
    instrument: 'RTLX',
    condition: 'C',
    responses: rtlxResponses(40),
    at: 6000,
  });

  // The same block is run again (UC-05 alt. 2a, protocol §9.2) and its RTLX
  // administered a second time.
  runBlock(logger, 'C');
  const second = logger.recordQuestionnaire({
    instrument: 'RTLX',
    condition: 'C',
    responses: rtlxResponses(55),
    at: 9000,
  });

  assert.equal(first.runOrdinal, 1, 'the first run reads 1');
  assert.equal(second.runOrdinal, 2, 'the repeat reads 2');

  // Participant, instrument and condition are identical on both records, so
  // the ordinal is the only thing that tells the two runs apart (Q9).
  assert.equal(first.participantId, second.participantId);
  assert.equal(first.instrument, second.instrument);
  assert.equal(first.condition, second.condition);
  assert.deepEqual(
    logger.getQuestionnaires().map((record) => record.runOrdinal),
    [1, 2],
  );
  const keys = logger
    .getQuestionnaires()
    .map((record) =>
      [record.participantId, record.instrument, record.condition, record.runOrdinal].join('|'),
    );
  assert.equal(new Set(keys).size, 2, 'the two records are not one record logged twice');

  // And it survives the export the analysis actually reads (FR-19).
  const parsed = parseSessionExport(serializeSession(logger, { exportedAt: 10000 }));
  assert.deepEqual(
    parsed.questionnaires.map((record) => record.runOrdinal),
    [1, 2],
  );
});

test('a first run reads 1 — for every condition, and for the session SUS', () => {
  const logger = consentedLogger();
  for (const condition of ['A', 'B', 'C', 'D']) {
    const record = logger.recordQuestionnaire({
      instrument: 'RTLX',
      condition,
      responses: rtlxResponses(30),
      at: 6000,
    });
    assert.equal(record.runOrdinal, 1, `condition ${condition}`);
  }

  // A different condition's block is not a repeat of this one, and NFR-05's
  // SUS — condition null — is counted on its own.
  const sus = logger.recordQuestionnaire({ instrument: 'SUS', responses: { q1: 4 }, at: 7000 });
  assert.equal(sus.runOrdinal, 1);
  assert.equal(sus.condition, null);
});

test("the ordinal is the logger's: a disagreeing value is refused, not written", () => {
  const logger = consentedLogger();
  const first = logger.recordQuestionnaire({
    instrument: 'RTLX',
    condition: 'C',
    runOrdinal: 1,
    responses: rtlxResponses(20),
    at: 6000,
  });
  assert.equal(first.runOrdinal, 1);

  assert.throws(
    () =>
      logger.recordQuestionnaire({
        instrument: 'RTLX',
        condition: 'C',
        runOrdinal: 1,
        responses: rtlxResponses(20),
        at: 9000,
      }),
    /cannot be overridden/,
  );
  assert.equal(logger.getQuestionnaires().length, 1, 'the refused record is not stored');

  const second = logger.recordQuestionnaire({
    instrument: 'RTLX',
    condition: 'C',
    runOrdinal: 2,
    responses: rtlxResponses(20),
    at: 9000,
  });
  assert.equal(second.runOrdinal, 2);
});

test('FR-17 is untouched: the ordinal is not a trial field', () => {
  const logger = consentedLogger();
  const record = logger.recordTrial(trialInput());

  assert.equal(TRIAL_FIELDS.length, 14);
  assert.equal(ALWAYS_POPULATED_FIELDS.length, 12);
  assert.ok(!TRIAL_FIELDS.includes('runOrdinal'));
  assert.equal(Object.hasOwn(record, 'runOrdinal'), false);
  // A trial record that grew the field would not be an FR-17 record.
  assert.equal(validateTrialRecord({ ...record, runOrdinal: 2 }).valid, false);
});
