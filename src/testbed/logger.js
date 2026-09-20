/**
 * PRISM session logger — the trial record, the consent gate and the session
 * snapshot the export serialises (SRS FR-17, FR-18, FR-19, NFR-07;
 * STUDY-PROTOCOL §8, §9.2, §9.3; DECISIONS Q2 + its Q5 amendment, Q3, Q4, Q9).
 *
 * THE RECORD IS FOURTEEN ATOMIC VALUES, TWELVE ALWAYS POPULATED
 *
 * FR-17 enumerates ten items, but its tenth expands to three timestamps, the
 * approved trial-phase amendment adds one field and the approved guide-trigger
 * amendment adds one more: **14 atomic values, of which 12 are always
 * populated**. The two conditional ones are guide onset and the guide trigger,
 * and they are conditional on the same thing — a guide having bloomed — so they
 * are empty together and populated together, never one without the other
 * (DECISIONS Q2, superseded by Q5 — anything still quoting 13/12 or 12/11 is
 * stale). `TRIAL_FIELDS` lists them in STUDY-PROTOCOL §8 table order, and a
 * record has exactly those keys — no more, no fewer, so an inspection of the
 * exported file against §8 is a key-by-key comparison.
 *
 *   #   field              §8 name                     populated
 *   1   participantId      Participant ID              always (an index — no PII)
 *   2   condition          Condition                   always (A/B/C/D)
 *   3   trialNumber        Trial number                always (continuous)
 *   4   phase              Trial phase                 always (practice/test)
 *   5   promptedCommand    Prompted command            always
 *   6   resolvedContext    Resolved context            always (F-3)
 *   7   tokens             Emitted token sequence      always ([] when abandoned)
 *   8   executedCommand    Executed command (or none)  always ('none' sentinel)
 *   9   correct            Correctness                 always (false when abandoned)
 *   10  strokePath         Raw stroke path             always
 *   11  captureStartAt     Timestamp — capture start   always
 *   12  releaseAt          Timestamp — button release  always
 *   13  guideOnsetAt       Timestamp — guide onset     CONDITIONAL (null allowed)
 *   14  guideTrigger       Guide trigger               CONDITIONAL (null allowed)
 *
 * WHY THE GUIDE BLOOMED (field 14). Two different events raise the guide and
 * they mean opposite things about the participant: `press-hold` — the dwell ran
 * from the press, before FR-01's capture armed — says they did not know what to
 * do before attempting anything, while `mid-stroke` says they started and then
 * got stuck. The project's central claim is that feedforward is *enabling*
 * rather than a training wheel, and the first reading supports it directly, so
 * the cause is recorded beside the onset rather than inferred later: once the
 * sessions have run it is unrecoverable. The vocabulary is `guide.js`'s
 * `GUIDE_TRIGGERS`, because the renderer is what decides it.
 *
 * "NON-EMPTY" (DECISIONS Q3). Non-empty means *present and carrying a defined
 * value*. An abandoned trial logs an explicit empty token array `[]` — a value,
 * not a missing field — and `correct: false` is a value too. `isPopulated`
 * encodes exactly that reading; no sentinel is invented for the token sequence.
 *
 * SCORING (DECISIONS Q4). Correctness is computed here, never accepted from the
 * caller, so an abandoned or unmatched trial cannot be scored anything but
 * incorrect: `correct = executedCommand !== 'none' && executedCommand ===
 * promptedCommand`. Abandonment therefore counts as incorrect in the NFR-03
 * accuracy denominator, and `getCounts()` reports the abandonment rate
 * separately and excludes abandoned trials from the NFR-04 selection-time mean,
 * which is taken over correct trials only.
 *
 * PRACTICE IS LOGGED, NOT ANALYSED (protocol §6.3, DECISIONS Q5). Practice
 * trials go through this same path with `phase: 'practice'`; there is no second,
 * non-logging code path. `getAnalysisTrials()` is the single place the
 * exclusion happens, and `getCounts()` is computed from it.
 *
 * NUMBERING (protocol §3.4, §9.2). One counter for the whole session. It is
 * never reset — not at a block boundary, not when a block is re-run — so a
 * repeated block stays distinguishable in the log.
 *
 * RUN ORDINAL, ON THE QUESTIONNAIRE RECORD ONLY (FR-18, DECISIONS Q9). UC-05's
 * alternate flow and protocol §9.2 both let a whole block be re-run, so one
 * condition can produce two RTLX records in a session. Each questionnaire record
 * therefore carries a `runOrdinal`: which administration of that instrument, for
 * that participant and condition, it is — 1 for the first block, 2 for the
 * re-run. It is counted here from the records already stored, the way
 * correctness is computed here (Q4), so nothing upstream has to remember how
 * many times a block ran, and a caller cannot overwrite one run's record with
 * another's.
 *
 * The trial record does **not** get the field. FR-17 and FR-18 are separate
 * requirements; FR-17 already separates two runs by its continuous trial
 * numbering (above, UC-05 alt. 2a), and adding it would change the approved
 * 14/12 count that this file, the protocol §8 table and the FR-17 VRM row all
 * state. Only the FR-18 amendment is approved.
 *
 * CONSENT AND PRIVACY (NFR-07). Nothing is logged until consent is recorded by
 * explicit affirmative action: `recordTrial` refuses outright. The participant
 * is an *index*, never a name; `assertNoPersonalData` rejects personal-data keys
 * in anything free-form that reaches the record.
 *
 * DOM-free and network-free: this module holds data in memory and hands a plain
 * snapshot to `export.js`. It never fetches, posts or beacons anything.
 */

import { DIRECTIONS } from '../engine/tokenizer.js';
import { CONTEXTS } from '../engine/context-resolver.js';
import { getCommand } from './commands.js';
import { isCondition, isGuideAllowed } from './conditions.js';
import { GUIDE_TRIGGERS } from './guide.js';

// --- vocabulary of the record ----------------------------------------------

/** Trial phase: run and logged, then excluded from analysis (protocol §6.3). */
export const PHASE_PRACTICE = 'practice';
/** Trial phase: the block's logged, analysed trials. */
export const PHASE_TEST = 'test';
/** @type {ReadonlyArray<string>} the only two phases FR-17 field 4 may read */
export const PHASES = Object.freeze([PHASE_PRACTICE, PHASE_TEST]);

/**
 * FR-17 field 8, "(or none)": the value an abandoned or unmatched trial logs.
 * A defined token, so the field is populated on every single trial (§9.3).
 */
export const EXECUTED_NONE = 'none';

/**
 * The 14 atomic values, in STUDY-PROTOCOL §8 table order. A trial record has
 * exactly these keys.
 *
 * @type {ReadonlyArray<string>}
 */
export const TRIAL_FIELDS = Object.freeze([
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
]);

/**
 * FR-17's two conditional values — empty in A/C and on unguided strokes, and
 * empty *together*: both are conditional on a guide having bloomed, so a record
 * carrying one without the other is malformed.
 *
 * @type {ReadonlyArray<string>}
 */
export const CONDITIONAL_TRIAL_FIELDS = Object.freeze(['guideOnsetAt', 'guideTrigger']);

/**
 * The onset, on its own: the conditional value a reader reaches for first, and
 * the one `tools/replay/replay.mjs` audits a session by. Kept as its own export
 * so that audit did not have to change when field 14 joined it; use
 * `CONDITIONAL_TRIAL_FIELDS` for "everything that may be empty".
 */
export const CONDITIONAL_TRIAL_FIELD = 'guideOnsetAt';

/**
 * The 12 that are non-empty on every logged trial, practice included.
 *
 * @type {ReadonlyArray<string>}
 */
export const ALWAYS_POPULATED_FIELDS = Object.freeze(
  TRIAL_FIELDS.filter((field) => !CONDITIONAL_TRIAL_FIELDS.includes(field)),
);

/**
 * §8 field names, keyed by record field — so an inspection can quote the
 * protocol's own wording instead of guessing at a mapping.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const TRIAL_FIELD_LABELS = Object.freeze({
  participantId: 'Participant ID',
  condition: 'Condition',
  trialNumber: 'Trial number',
  phase: 'Trial phase (practice / test)',
  promptedCommand: 'Prompted command',
  resolvedContext: 'Resolved context',
  tokens: 'Emitted token sequence',
  executedCommand: 'Executed command (or none)',
  correct: 'Correctness',
  strokePath: 'Raw stroke path',
  captureStartAt: 'Timestamp — capture start',
  releaseAt: 'Timestamp — button release',
  guideOnsetAt: 'Timestamp — guide onset (conditional)',
  guideTrigger: 'Guide trigger — press-hold or mid-stroke (conditional)',
});

/** `recordConsent` refused the record: no explicit affirmative action. */
export const CONSENT_NOT_AFFIRMED = 'not-affirmed';
/** Something was attempted before consent was recorded (NFR-07). */
export const CONSENT_REQUIRED = 'consent-required';

/**
 * Keys that may never appear anywhere in the log. NFR-07 allows a participant
 * *index* and nothing else; the exported JSON must contain no name/email/IP
 * field, so the guard rejects them at the point of entry rather than hoping.
 */
const PII_KEYS = new Set([
  'name',
  'firstname',
  'lastname',
  'surname',
  'fullname',
  'email',
  'mail',
  'ip',
  'ipaddress',
  'address',
  'postcode',
  'zip',
  'phone',
  'telephone',
  'mobile',
  'dob',
  'dateofbirth',
  'birthdate',
  'studentid',
  'username',
  'initials',
  'signature',
  'photo',
]);

/** Upper bound on participant indices, to keep a stray value from passing. */
const MAX_PARTICIPANT_INDEX = 999;
/** Ordering indices are 1–4 (DECISIONS Q7, protocol §5.1). */
const MAX_ORDERING_INDEX = 4;

// --- small validators -------------------------------------------------------

/** @returns {number} wall-clock milliseconds */
function defaultNow() {
  return Date.now();
}

/**
 * @param {unknown} value candidate key container
 * @returns {string} the key, lowercased and stripped of separators
 */
function normaliseKey(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Refuse personal data anywhere in a free-form value (NFR-07). Walks plain
 * objects and arrays to a bounded depth; scalars are never inspected, because
 * the study only ever stores indices, ids and numbers.
 *
 * @param {unknown} value the value to inspect
 * @param {string} where caller name, used in the error message
 * @param {number} [depth] recursion depth
 * @returns {unknown} the value, unchanged
 */
export function assertNoPersonalData(value, where, depth = 0) {
  if (value === null || typeof value !== 'object' || depth > 6) return value;
  if (Array.isArray(value)) {
    for (const item of value) assertNoPersonalData(item, where, depth + 1);
    return value;
  }
  for (const [key, item] of Object.entries(value)) {
    if (PII_KEYS.has(normaliseKey(key))) {
      throw new TypeError(
        `${where}: "${key}" is personal data — NFR-07 allows a participant index only`,
      );
    }
    assertNoPersonalData(item, where, depth + 1);
  }
  return value;
}

/**
 * DECISIONS Q3 in one predicate: a field is populated when it is present and
 * carries a *defined* value. `[]` and `false` are values; `null`, `undefined`
 * and `''` are not.
 *
 * @param {unknown} value the field value
 * @returns {boolean} whether FR-17 counts it as non-empty
 */
export function isPopulated(value) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.length > 0;
  if (typeof value === 'number') return Number.isFinite(value);
  return true;
}

/**
 * The participant's identity, as NFR-07 allows it to exist: an index. Accepts
 * an integer or a string of digits and rejects anything else, so a name or an
 * email address cannot be typed into the field by accident.
 *
 * @param {unknown} value the candidate index
 * @param {string} where caller name, used in the error message
 * @returns {number} the index
 */
export function requireParticipantId(value, where) {
  const index = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (!Number.isInteger(index) || index < 1 || index > MAX_PARTICIPANT_INDEX) {
    throw new TypeError(
      `${where}: participantId must be a participant index 1–${MAX_PARTICIPANT_INDEX} ` +
        '— NFR-07 allows no personal data',
    );
  }
  return index;
}

/**
 * @param {unknown} value the candidate ordering index (DECISIONS Q7)
 * @param {string} where caller name, used in the error message
 * @returns {number} the index 1–4
 */
export function requireOrderingIndex(value, where) {
  const index = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (!Number.isInteger(index) || index < 1 || index > MAX_ORDERING_INDEX) {
    throw new TypeError(`${where}: orderingIndex must be an integer 1–${MAX_ORDERING_INDEX}`);
  }
  return index;
}

/**
 * The `P-nn` form the protocol's file names and the data-quality log use.
 *
 * @param {number} participantId the participant index
 * @returns {string} e.g. `P-07`
 */
export function formatParticipantId(participantId) {
  const index = requireParticipantId(participantId, 'formatParticipantId');
  return `P-${String(index).padStart(2, '0')}`;
}

/**
 * @param {unknown} value candidate timestamp
 * @param {string} field the field name, used in the error message
 * @param {string} where caller name, used in the error message
 * @returns {number} the timestamp
 */
function requireTimestamp(value, field, where) {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${where}: ${field} must be a finite timestamp in milliseconds`);
  }
  return value;
}

/**
 * FR-17 field 7. An abandoned trial passes `[]` and that is recorded verbatim
 * (DECISIONS Q3); anything that is not an array at all is a caller bug, because
 * the field must always carry a defined value.
 *
 * @param {unknown} tokens the emitted token sequence
 * @param {string} where caller name, used in the error message
 * @returns {ReadonlyArray<string>} a frozen copy
 */
function requireTokens(tokens, where) {
  if (!Array.isArray(tokens)) {
    throw new TypeError(
      `${where}: tokens must be an array — an abandoned trial logs [] (DECISIONS Q3)`,
    );
  }
  return Object.freeze(
    tokens.map((token) => {
      if (typeof token !== 'string' || !DIRECTIONS.includes(token)) {
        throw new TypeError(`${where}: tokens must each be one of ${DIRECTIONS.join(', ')}`);
      }
      return token;
    }),
  );
}

/**
 * FR-17 field 10 — the raw path, copied point by point so a later mutation of
 * the engine's sample buffer cannot rewrite history.
 *
 * @param {unknown} path the captured samples
 * @param {string} where caller name, used in the error message
 * @returns {ReadonlyArray<{x: number, y: number, t: number | null}>} a frozen copy
 */
function requireStrokePath(path, where) {
  if (!Array.isArray(path)) {
    throw new TypeError(`${where}: strokePath must be an array of {x, y, t} points`);
  }
  return Object.freeze(
    path.map((point, index) => {
      if (point === null || typeof point !== 'object') {
        throw new TypeError(`${where}: strokePath[${index}] must be an {x, y, t} point`);
      }
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
        throw new TypeError(`${where}: strokePath[${index}] needs finite x and y`);
      }
      return Object.freeze({
        x: point.x,
        y: point.y,
        t: Number.isFinite(point.t) ? point.t : null,
      });
    }),
  );
}

/**
 * Check a record against FR-17 the way the VRM row does: all 14 values present,
 * the 12 always-populated ones non-empty, nothing else in the record.
 *
 * @param {unknown} record a trial record
 * @returns {{valid: boolean, missing: ReadonlyArray<string>, absent: ReadonlyArray<string>,
 *   unknown: ReadonlyArray<string>}} the verdict
 */
export function validateTrialRecord(record) {
  const source = record !== null && typeof record === 'object' ? record : {};
  const keys = Object.keys(source);
  const absent = TRIAL_FIELDS.filter((field) => !keys.includes(field));
  const unknown = keys.filter((key) => !TRIAL_FIELDS.includes(key));
  const missing = ALWAYS_POPULATED_FIELDS.filter((field) => !isPopulated(source[field]));
  return Object.freeze({
    valid: absent.length === 0 && unknown.length === 0 && missing.length === 0,
    missing: Object.freeze(missing),
    absent: Object.freeze(absent),
    unknown: Object.freeze(unknown),
  });
}

// --- the session logger -----------------------------------------------------

/**
 * @typedef {object} TrialRecord
 * @property {number} participantId the participant index (no PII)
 * @property {string} condition A / B / C / D, from the stroke's latch
 * @property {number} trialNumber continuous across the whole session
 * @property {string} phase `practice` or `test`
 * @property {string} promptedCommand the command the prompt asked for
 * @property {string} resolvedContext what the DOM resolved at press (FR-06)
 * @property {ReadonlyArray<string>} tokens the emitted sequence, `[]` if abandoned
 * @property {string} executedCommand the command id, or `none`
 * @property {boolean} correct computed, never supplied (DECISIONS Q4)
 * @property {ReadonlyArray<object>} strokePath the raw path points
 * @property {number} captureStartAt when the stroke was latched
 * @property {number} releaseAt when the button came up
 * @property {number | null} guideOnsetAt first permitted guide, or null
 * @property {string | null} guideTrigger what raised it — `press-hold` or
 *   `mid-stroke` — null exactly when `guideOnsetAt` is null
 */

/**
 * Create the session's log. One logger per session; it owns the participant
 * index, the consent record, the continuous trial counter, every trial record
 * and every questionnaire record, and hands `export.js` a plain snapshot.
 *
 * @param {object} [options]
 * @param {number | string} [options.participantId] the participant index
 * @param {number | string} [options.orderingIndex] the ordering index 1–4
 * @param {() => number} [options.now=defaultNow] injectable clock
 * @param {() => (string | null)} [options.getGuideTrigger] FR-17 field 14 for the
 *   trial being written, for a caller whose record path carries the onset but not
 *   its cause (`trial-engine.js` reads the condition model's latch, which holds
 *   only the onset). Consulted **only** when a guide bloomed and `recordTrial`
 *   was given no explicit `guideTrigger`; `main.js` wires it to the renderer's
 *   show detail, latched for the stroke
 * @returns {object} the frozen logger
 */
export function createSessionLogger(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const {
    participantId = null,
    orderingIndex = null,
    now = defaultNow,
    getGuideTrigger,
  } = settings;

  if (typeof now !== 'function') {
    throw new TypeError('createSessionLogger: now must be a function');
  }
  if (getGuideTrigger !== undefined && typeof getGuideTrigger !== 'function') {
    throw new TypeError('createSessionLogger: getGuideTrigger must be a function');
  }

  let participant =
    participantId === null || participantId === undefined
      ? null
      : requireParticipantId(participantId, 'createSessionLogger');
  let ordering =
    orderingIndex === null || orderingIndex === undefined
      ? null
      : requireOrderingIndex(orderingIndex, 'createSessionLogger');

  /** @type {object | null} the NFR-07 consent record */
  let consent = null;
  /** @type {TrialRecord[]} every trial, practice included */
  const trials = [];
  /** @type {object[]} FR-18 / NFR-05 questionnaire records */
  const questionnaires = [];
  /** Protocol §3.4: one counter for the session, never reset. */
  let nextTrialNumber = 1;

  /**
   * FR-18's run ordinal (DECISIONS Q9): which administration of this
   * instrument, for this participant and this condition, the record about to be
   * written is. 1 for a condition's first block of the session, 2 for a re-run
   * of it (protocol §9.2, UC-05 alt. 2a). Counted from the records already
   * held, so nothing outside the logger has to track block runs.
   *
   * @param {number} participantIndex the participant index the record carries
   * @param {string} instrument the instrument, e.g. RTLX or SUS
   * @param {string | null} condition the block's condition, or null (NFR-05 SUS)
   * @returns {number} the ordinal this record takes
   */
  function runOrdinalFor(participantIndex, instrument, condition) {
    const earlier = questionnaires.filter(
      (record) =>
        record.participantId === participantIndex &&
        record.instrument === instrument &&
        record.condition === condition,
    );
    return earlier.length + 1;
  }

  const startedAt = now();

  /**
   * @param {string} where caller name, used in the error message
   * @returns {number} the participant index
   */
  function requireIdentified(where) {
    if (participant === null) {
      throw new Error(`${where}: no participant index yet — call identify() first`);
    }
    return participant;
  }

  /**
   * NFR-07's gate at the logging layer: nothing is written before consent.
   *
   * @param {string} where caller name, used in the error message
   * @returns {void}
   */
  function requireConsent(where) {
    if (consent === null) {
      throw new Error(
        `${where}: consent has not been recorded — NFR-07 blocks every trial until it is`,
      );
    }
  }

  /**
   * Analysis counts, over `phase: 'test'` trials only (protocol §6.3).
   * Abandonment is incorrect for accuracy and excluded from the selection-time
   * mean, and is reported separately so the exclusion is visible (Q4).
   *
   * @returns {object} the frozen counts
   */
  function counts() {
    const analysed = trials.filter((trial) => trial.phase === PHASE_TEST);
    const practice = trials.length - analysed.length;
    const correct = analysed.filter((trial) => trial.correct);
    const abandoned = analysed.filter((trial) => trial.executedCommand === EXECUTED_NONE);
    const selectionTimes = correct.map((trial) => trial.releaseAt - trial.captureStartAt);
    const mean =
      selectionTimes.length === 0
        ? null
        : selectionTimes.reduce((total, value) => total + value, 0) / selectionTimes.length;
    return Object.freeze({
      logged: trials.length,
      practice,
      analysed: analysed.length,
      correct: correct.length,
      incorrect: analysed.length - correct.length,
      abandoned: abandoned.length,
      accuracy: analysed.length === 0 ? null : correct.length / analysed.length,
      abandonmentRate: analysed.length === 0 ? null : abandoned.length / analysed.length,
      meanSelectionTimeMs: mean,
    });
  }

  return Object.freeze({
    /** @returns {number | null} the participant index (no PII — NFR-07) */
    getParticipantId: () => participant,

    /** @returns {string | null} the `P-nn` form used by protocol file names */
    getParticipantLabel: () => (participant === null ? null : formatParticipantId(participant)),

    /** @returns {number | null} the ordering index 1–4 (FR-20, DECISIONS Q7) */
    getOrderingIndex: () => ordering,

    /** @returns {number} when the logger was created */
    getStartedAt: () => startedAt,

    /**
     * Set the participant index and/or the ordering index. Refused once trials
     * exist: re-keying a session half way through would silently merge two
     * participants' data.
     *
     * @param {object} input `{ participantId, orderingIndex }`
     * @returns {{participantId: number | null, orderingIndex: number | null}} the identity
     */
    identify(input = {}) {
      const source = input === null || typeof input !== 'object' ? {} : input;
      assertNoPersonalData(source, 'identify');
      if (trials.length > 0) {
        throw new Error('identify: the participant is fixed once trials are logged');
      }
      if (source.participantId !== undefined && source.participantId !== null) {
        participant = requireParticipantId(source.participantId, 'identify');
      }
      if (source.orderingIndex !== undefined && source.orderingIndex !== null) {
        ordering = requireOrderingIndex(source.orderingIndex, 'identify');
      }
      return Object.freeze({ participantId: participant, orderingIndex: ordering });
    },

    /**
     * Record consent (NFR-07). Only an explicit affirmative action counts:
     * without `affirmed: true` nothing is recorded and the session stays shut.
     *
     * @param {object} input `{ affirmed, at, documentVersion }`
     * @returns {{recorded: boolean, reason: string | null, consent: object | null}} what happened
     */
    recordConsent(input = {}) {
      const source = input === null || typeof input !== 'object' ? {} : input;
      assertNoPersonalData(source, 'recordConsent');
      if (source.affirmed !== true) {
        return Object.freeze({ recorded: false, reason: CONSENT_NOT_AFFIRMED, consent: null });
      }
      consent = Object.freeze({
        affirmed: true,
        at: Number.isFinite(source.at) ? source.at : now(),
        documentVersion:
          typeof source.documentVersion === 'string' && source.documentVersion.length > 0
            ? source.documentVersion
            : null,
      });
      return Object.freeze({ recorded: true, reason: null, consent });
    },

    /** @returns {boolean} whether consent has been recorded (NFR-07) */
    hasConsent: () => consent !== null,

    /** @returns {object | null} the consent record */
    getConsent: () => consent,

    /**
     * The number the next logged trial will carry. The prompt shows it before
     * the trial is written; because every presented prompt produces exactly one
     * record, the two never drift.
     *
     * @returns {number} the next trial number
     */
    peekTrialNumber: () => nextTrialNumber,

    /**
     * Log one trial — practice or test, completed or abandoned, in that one
     * code path (DECISIONS Q5).
     *
     * The condition and the resolved context must come from the stroke's own
     * latch (`conditions.js`), never from re-reading the active condition after
     * the fact: a condition switched mid-block would otherwise be attributed to
     * a trial that did not run under it.
     *
     * @param {object} input the 12 caller-supplied values; `trialNumber`,
     *   `participantId` and `correct` are owned by the logger, and
     *   `guideTrigger` may be left to the session's `getGuideTrigger` source
     * @returns {TrialRecord} the frozen record, as written
     */
    recordTrial(input = {}) {
      const source = input === null || typeof input !== 'object' ? {} : input;
      requireConsent('recordTrial');
      const participantIndex = requireIdentified('recordTrial');

      if (!isCondition(source.condition)) {
        throw new TypeError('recordTrial: condition must be one of A, B, C, D');
      }
      if (!PHASES.includes(source.phase)) {
        throw new TypeError(`recordTrial: phase must be ${PHASES.join(' or ')}`);
      }
      if (getCommand(source.promptedCommand) === null) {
        throw new TypeError('recordTrial: promptedCommand must be a known command id');
      }
      const resolvedContext = source.resolvedContext;
      if (typeof resolvedContext !== 'string' || !CONTEXTS.includes(resolvedContext)) {
        throw new TypeError(`recordTrial: resolvedContext must be one of ${CONTEXTS.join(', ')}`);
      }

      const executedCommand =
        source.executedCommand === undefined ||
        source.executedCommand === null ||
        source.executedCommand === EXECUTED_NONE
          ? EXECUTED_NONE
          : source.executedCommand;
      if (executedCommand !== EXECUTED_NONE && getCommand(executedCommand) === null) {
        throw new TypeError(
          `recordTrial: executedCommand must be a known command id or "${EXECUTED_NONE}"`,
        );
      }

      const tokens = requireTokens(source.tokens, 'recordTrial');
      const strokePath = requireStrokePath(source.strokePath, 'recordTrial');
      const captureStartAt = requireTimestamp(
        source.captureStartAt,
        'captureStartAt',
        'recordTrial',
      );
      const releaseAt = requireTimestamp(source.releaseAt, 'releaseAt', 'recordTrial');

      const guideOnsetAt =
        source.guideOnsetAt === undefined || source.guideOnsetAt === null
          ? null
          : requireTimestamp(source.guideOnsetAt, 'guideOnsetAt', 'recordTrial');
      if (guideOnsetAt !== null && !isGuideAllowed(source.condition)) {
        throw new TypeError(
          `recordTrial: condition ${source.condition} never shows a guide (FR-13), ` +
            'so it cannot carry a guide onset',
        );
      }

      // Field 14, beside the onset and conditional on the same thing. A trial
      // with no guide carries null for both; a bloom that reported a cause
      // carries it. The caller states it, or the session's own source supplies
      // it for a record path that does not carry it that far.
      const suppliedTrigger =
        source.guideTrigger === undefined && guideOnsetAt !== null && getGuideTrigger !== undefined
          ? getGuideTrigger()
          : source.guideTrigger;
      const guideTrigger =
        suppliedTrigger === undefined || suppliedTrigger === null ? null : suppliedTrigger;
      if (guideTrigger !== null && !GUIDE_TRIGGERS.includes(guideTrigger)) {
        throw new TypeError(
          `recordTrial: guideTrigger must be one of ${GUIDE_TRIGGERS.join(', ')}`,
        );
      }
      if (guideTrigger !== null && guideOnsetAt === null) {
        throw new TypeError(
          'recordTrial: guideTrigger and guideOnsetAt are conditional on the same guide, ' +
            'so a trigger cannot be recorded on a trial that never showed one',
        );
      }

      // DECISIONS Q4: scored here, never taken from the caller, so an abandoned
      // or unmatched trial is always incorrect.
      const correct =
        executedCommand !== EXECUTED_NONE && executedCommand === source.promptedCommand;
      if (source.correct !== undefined && source.correct !== correct) {
        throw new TypeError(
          'recordTrial: correctness is computed from the prompted and executed commands ' +
            '(DECISIONS Q4) and cannot be overridden',
        );
      }

      const record = Object.freeze({
        participantId: participantIndex,
        condition: source.condition,
        trialNumber: nextTrialNumber,
        phase: source.phase,
        promptedCommand: source.promptedCommand,
        resolvedContext,
        tokens,
        executedCommand,
        correct,
        strokePath,
        captureStartAt,
        releaseAt,
        guideOnsetAt,
        guideTrigger,
      });

      nextTrialNumber += 1;
      trials.push(record);
      return record;
    },

    /** @returns {ReadonlyArray<TrialRecord>} every trial, practice included */
    getTrials: () => trials.slice(),

    /** @returns {number} how many trials have been logged */
    getTrialCount: () => trials.length,

    /** @returns {ReadonlyArray<TrialRecord>} the analysed trials (§6.3) */
    getAnalysisTrials: () => trials.filter((trial) => trial.phase === PHASE_TEST),

    /** @returns {ReadonlyArray<TrialRecord>} the practice trials, logged but excluded */
    getPracticeTrials: () => trials.filter((trial) => trial.phase === PHASE_PRACTICE),

    /** @returns {object} analysis counts over test trials only */
    getCounts: counts,

    /**
     * Store one questionnaire administration (FR-18 RTLX per block, NFR-05 SUS
     * at session end). The record's `runOrdinal` is the logger's own: it counts
     * this participant and condition's administrations of the instrument, so the
     * two records a repeated block produces stay distinguishable (FR-18,
     * DECISIONS Q9). A caller may assert the value it expects; a disagreeing one
     * is refused rather than written.
     *
     * @param {object} input `{ instrument, condition, responses, at }`
     * @returns {object} the frozen record
     */
    recordQuestionnaire(input = {}) {
      const source = input === null || typeof input !== 'object' ? {} : input;
      assertNoPersonalData(source, 'recordQuestionnaire');
      requireConsent('recordQuestionnaire');
      const participantIndex = requireIdentified('recordQuestionnaire');

      if (typeof source.instrument !== 'string' || source.instrument.length === 0) {
        throw new TypeError('recordQuestionnaire: instrument must be a non-empty string');
      }
      const condition = source.condition ?? null;
      if (condition !== null && !isCondition(condition)) {
        throw new TypeError('recordQuestionnaire: condition must be one of A, B, C, D or null');
      }
      if (source.responses === null || typeof source.responses !== 'object') {
        throw new TypeError('recordQuestionnaire: responses must be an object');
      }
      // DECISIONS Q9, owned here as correctness is (Q4): counted from the
      // records already stored, so a re-run block's RTLX can never collide with
      // its first run's.
      const runOrdinal = runOrdinalFor(participantIndex, source.instrument, condition);
      if (
        source.runOrdinal !== undefined &&
        source.runOrdinal !== null &&
        source.runOrdinal !== runOrdinal
      ) {
        throw new TypeError(
          'recordQuestionnaire: runOrdinal is counted from the records already stored ' +
            `(this administration is ${runOrdinal} — DECISIONS Q9) and cannot be overridden`,
        );
      }

      const record = Object.freeze({
        participantId: participantIndex,
        instrument: source.instrument,
        condition,
        runOrdinal,
        responses: Object.freeze(
          Array.isArray(source.responses) ? [...source.responses] : { ...source.responses },
        ),
        recordedAt: Number.isFinite(source.at) ? source.at : now(),
      });
      questionnaires.push(record);
      return record;
    },

    /** @returns {ReadonlyArray<object>} every questionnaire record */
    getQuestionnaires: () => questionnaires.slice(),

    /**
     * The whole session as a plain, JSON-ready object — what `export.js`
     * serialises (FR-19). Nothing here is live: mutating it cannot reach the log.
     *
     * @returns {object} the snapshot
     */
    getSession() {
      return {
        participantId: participant,
        participantLabel: participant === null ? null : formatParticipantId(participant),
        orderingIndex: ordering,
        startedAt,
        consent: consent === null ? null : { ...consent },
        counts: { ...counts() },
        trials: trials.map((trial) => ({
          ...trial,
          tokens: [...trial.tokens],
          strokePath: trial.strokePath.map((point) => ({ ...point })),
        })),
        questionnaires: questionnaires.map((record) => ({
          ...record,
          responses: Array.isArray(record.responses)
            ? [...record.responses]
            : { ...record.responses },
        })),
      };
    },
  });
}
