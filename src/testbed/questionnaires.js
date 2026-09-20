/**
 * PRISM questionnaires — the unweighted NASA-RTLX after every completed block
 * and the single SUS at session end (SRS FR-18, NFR-05, A-6, FR-19;
 * STUDY-PROTOCOL §7, §10.2 steps 7 and 12; VRM FR-18 row).
 *
 * WHAT IS ADMINISTERED
 *
 *   RTLX  six scales, no pairwise weighting step (A-6), immediately after each
 *         **completed** condition block and before the next block's
 *         announcement — four administrations per participant (§7).
 *   SUS   the standard ten items, **once**, at session end, after the fourth
 *         block's RTLX (A-6, NFR-05, §10.2 step 12).
 *
 * TAGGED BY PARTICIPANT AND CONDITION — AND NOTHING ELSE
 *
 * FR-18 stores the six values "with the participant ID and condition", and
 * that is exactly what is stored. DECISIONS Q9 proposes a **run ordinal** so
 * that a re-run block yields two distinguishable RTLX records; that is a
 * pending, **unapproved** SRS amendment, so nothing here sets, reads or relies
 * on one. A repeated block therefore produces two records that differ only in
 * `recordedAt`; the paper data-quality log (§9.2) is what says which run
 * counted, and `summariseQuestionnaires` reports the duplicate rather than
 * silently picking one.
 *
 * THIS MODULE OWNS NO STORAGE
 *
 * Every response goes into the session logger through
 * `logger.recordQuestionnaire`, so questionnaire records travel in the same
 * session snapshot as the trials and land in the one JSON file `export.js`
 * writes (FR-19). There is no parallel store, no second file, and nothing to
 * merge afterwards. The logger also owns the NFR-07 gates — no consent, no
 * participant index, no record — and its PII guard runs over every response
 * object this module hands it.
 *
 * SCORING LIVES HERE, NOT IN THE RECORD
 *
 * A record holds **only** the raw responses: six values for RTLX, ten for SUS.
 * `scoreRtlx` and `scoreSus` derive the 0–100 figures NFR-05 is stated on, at
 * analysis time, from the file. Nothing derived is written into the export, so
 * "six values stored" stays literally true and a scoring convention can be
 * re-checked against raw data later.
 *
 * THE FORM IS OPTIONAL AND INJECTED
 *
 * `renderQuestionnaire` builds the participant-facing form from a `document`
 * handed in, into a mount element handed in. Model and form are separable: the
 * model runs headless under Node, and the form can be driven in a test against
 * a DOM shim. Nothing here touches `globalThis.document`, fetches anything, or
 * shows a participant anything about correctness (DECISIONS F-1).
 */

import { isCondition } from './conditions.js';
import { BLOCKS_PER_PARTICIPANT } from './ordering.js';

// --- the instruments --------------------------------------------------------

/** FR-18's instrument name, as it appears in the export. */
export const INSTRUMENT_RTLX = 'RTLX';
/** NFR-05's instrument name, as it appears in the export. */
export const INSTRUMENT_SUS = 'SUS';

/** RTLX scale bounds: the NASA-TLX 0–100 line in 21 steps of 5. */
export const RTLX_MIN = 0;
export const RTLX_MAX = 100;
export const RTLX_STEP = 5;

/**
 * The six RTLX scales (A-6), in the order NASA presents them. `performance` is
 * anchored Perfect → Failure, which is the standard NASA-TLX anchoring: a high
 * rating already means *worse* performance, so the raw value is averaged with
 * the other five and **no scale is reverse-scored**.
 *
 * @type {ReadonlyArray<{id: string, label: string, question: string,
 *   lowAnchor: string, highAnchor: string}>}
 */
export const RTLX_SCALES = Object.freeze(
  [
    {
      id: 'mentalDemand',
      label: 'Mental demand',
      question: 'How mentally demanding was the block you just finished?',
      lowAnchor: 'Very low',
      highAnchor: 'Very high',
    },
    {
      id: 'physicalDemand',
      label: 'Physical demand',
      question: 'How physically demanding was it?',
      lowAnchor: 'Very low',
      highAnchor: 'Very high',
    },
    {
      id: 'temporalDemand',
      label: 'Temporal demand',
      question: 'How hurried or rushed was the pace?',
      lowAnchor: 'Very low',
      highAnchor: 'Very high',
    },
    {
      id: 'performance',
      label: 'Performance',
      question: 'How successful were you in doing what you were asked to do?',
      lowAnchor: 'Perfect',
      highAnchor: 'Failure',
    },
    {
      id: 'effort',
      label: 'Effort',
      question: 'How hard did you have to work to reach your level of performance?',
      lowAnchor: 'Very low',
      highAnchor: 'Very high',
    },
    {
      id: 'frustration',
      label: 'Frustration',
      question: 'How insecure, discouraged, irritated, stressed or annoyed were you?',
      lowAnchor: 'Very low',
      highAnchor: 'Very high',
    },
  ].map((scale) => Object.freeze(scale)),
);

/** The six scale ids, in presentation order. @type {ReadonlyArray<string>} */
export const RTLX_SCALE_IDS = Object.freeze(RTLX_SCALES.map((scale) => scale.id));

/** SUS item bounds: the standard five-point agreement scale. */
export const SUS_MIN = 1;
export const SUS_MAX = 5;

/**
 * The five SUS response options, low to high.
 *
 * @type {ReadonlyArray<{value: number, label: string}>}
 */
export const SUS_CHOICES = Object.freeze(
  [
    { value: 1, label: 'Strongly disagree' },
    { value: 2, label: 'Disagree' },
    { value: 3, label: 'Neither agree nor disagree' },
    { value: 4, label: 'Agree' },
    { value: 5, label: 'Strongly agree' },
  ].map((choice) => Object.freeze(choice)),
);

/**
 * The standard ten SUS items (Brooke, 1996) in their published order and
 * wording. Odd items are positively worded, even items negatively worded —
 * `positive` is what `scoreSus` reverses on, not the item's position.
 *
 * @type {ReadonlyArray<{id: string, number: number, text: string, positive: boolean}>}
 */
export const SUS_ITEMS = Object.freeze(
  [
    'I think that I would like to use this system frequently.',
    'I found the system unnecessarily complex.',
    'I thought the system was easy to use.',
    'I think that I would need the support of a technical person to be able to use this system.',
    'I found the various functions in this system were well integrated.',
    'I thought there was too much inconsistency in this system.',
    'I would imagine that most people would learn to use this system very quickly.',
    'I found the system very cumbersome to use.',
    'I felt very confident using the system.',
    'I needed to learn a lot of things before I could get going with this system.',
  ].map((text, index) =>
    Object.freeze({
      id: `q${index + 1}`,
      number: index + 1,
      text,
      positive: index % 2 === 0,
    }),
  ),
);

/** The ten SUS item ids, in presentation order. @type {ReadonlyArray<string>} */
export const SUS_ITEM_IDS = Object.freeze(SUS_ITEMS.map((item) => item.id));

/** The §7 script, shown above the six scales. */
export const RTLX_INTRO =
  'Six quick ratings about the block you just finished — not the session overall, ' +
  'just that block. There is no right answer.';

/** The §7 script, shown above the ten statements. */
export const SUS_INTRO =
  'Ten statements about the prototype as a whole. Answer for the whole session, ' +
  'not one block.';

// --- validation and scoring -------------------------------------------------

/**
 * @param {unknown} value a response value
 * @param {number} min lower bound
 * @param {number} max upper bound
 * @param {boolean} integersOnly whether only whole numbers are answers
 * @returns {boolean} whether it is in range
 */
function isInRange(value, min, max, integersOnly) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number)) return false;
  if (number < min || number > max) return false;
  return integersOnly ? Number.isInteger(number) : true;
}

/**
 * @param {unknown} responses the submitted object
 * @param {ReadonlyArray<string>} ids the ids the instrument requires
 * @param {number} min lower bound
 * @param {number} max upper bound
 * @param {boolean} integersOnly whether only whole numbers are answers
 * @returns {{valid: boolean, values: Record<string, number>,
 *   missing: ReadonlyArray<string>, invalid: ReadonlyArray<string>,
 *   unknown: ReadonlyArray<string>}} the verdict
 */
function validateResponses(responses, ids, min, max, integersOnly) {
  const source = responses === null || typeof responses !== 'object' ? {} : responses;
  /** @type {Record<string, number>} */
  const values = {};
  const missing = [];
  const invalid = [];
  for (const id of ids) {
    const raw = source[id];
    if (raw === undefined || raw === null || raw === '') {
      missing.push(id);
      continue;
    }
    if (!isInRange(raw, min, max, integersOnly)) {
      invalid.push(id);
      continue;
    }
    values[id] = Number(raw);
  }
  const unknown = Object.keys(source).filter((key) => !ids.includes(key));
  return Object.freeze({
    valid: missing.length === 0 && invalid.length === 0 && unknown.length === 0,
    values,
    missing: Object.freeze(missing),
    invalid: Object.freeze(invalid),
    unknown: Object.freeze(unknown),
  });
}

/**
 * Check a set of RTLX responses: all six scales, each 0–100, and nothing else
 * in the object (A-6, FR-18 — the record holds six values).
 *
 * @param {unknown} responses the submitted object
 * @returns {object} the verdict, as `validateResponses` returns it
 */
export function validateRtlxResponses(responses) {
  return validateResponses(responses, RTLX_SCALE_IDS, RTLX_MIN, RTLX_MAX, false);
}

/**
 * Check a set of SUS responses: all ten items, each a whole number 1–5.
 *
 * @param {unknown} responses the submitted object
 * @returns {object} the verdict, as `validateResponses` returns it
 */
export function validateSusResponses(responses) {
  return validateResponses(responses, SUS_ITEM_IDS, SUS_MIN, SUS_MAX, true);
}

/**
 * The unweighted RTLX score: the plain mean of the six scales, 0–100 — the
 * figure NFR-05 bounds at ≤ 50 for the contextual-with-guide condition. No
 * weighting step exists to apply (A-6) and no scale is reversed.
 *
 * @param {object} responses the six values
 * @returns {number} the score, 0–100
 */
export function scoreRtlx(responses) {
  const check = validateRtlxResponses(responses);
  if (!check.valid) {
    throw new TypeError(
      `scoreRtlx: needs all six RTLX scales 0–100 (missing: ${
        check.missing.join(', ') || 'none'
      }; invalid: ${check.invalid.join(', ') || 'none'})`,
    );
  }
  const total = RTLX_SCALE_IDS.reduce((sum, id) => sum + check.values[id], 0);
  return total / RTLX_SCALE_IDS.length;
}

/**
 * The standard SUS score, 0–100: positively worded items contribute
 * `value − 1`, negatively worded items `5 − value`, and the sum is multiplied
 * by 2.5. NFR-05 wants the participant mean ≥ 68.
 *
 * @param {object} responses the ten values
 * @returns {number} the score, 0–100
 */
export function scoreSus(responses) {
  const check = validateSusResponses(responses);
  if (!check.valid) {
    throw new TypeError(
      `scoreSus: needs all ten SUS items 1–5 (missing: ${
        check.missing.join(', ') || 'none'
      }; invalid: ${check.invalid.join(', ') || 'none'})`,
    );
  }
  const total = SUS_ITEMS.reduce(
    (sum, item) =>
      sum + (item.positive ? check.values[item.id] - SUS_MIN : SUS_MAX - check.values[item.id]),
    0,
  );
  return total * 2.5;
}

// --- the session's questionnaire schedule -----------------------------------

/** No block has been completed since the last RTLX, so none is due (§7). */
export const RTLX_NOT_DUE = 'rtlx-not-due';
/** The session has not reached its end: blocks or their RTLX are outstanding. */
export const SUS_NOT_DUE = 'sus-not-due';
/** SUS is administered once per session (A-6, NFR-05). */
export const ALREADY_RECORDED = 'already-recorded';
/** Some scales or items were left unanswered, or fell outside their range. */
export const RESPONSES_INCOMPLETE = 'responses-incomplete';

/**
 * Create the session's questionnaire schedule. It knows which instrument is
 * due and refuses the ones that are not; every accepted response is written
 * straight into the session logger.
 *
 * @param {object} options
 * @param {object} options.logger the session logger (`logger.js`)
 * @param {number} [options.blockCount=BLOCKS_PER_PARTICIPANT] how many blocks
 *   the session runs before SUS is due — 4 in the study, fewer in a pilot
 * @param {() => number} [options.now] injectable clock, for the record's time
 * @returns {object} the frozen schedule
 */
export function createQuestionnaireSession(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const { logger, blockCount = BLOCKS_PER_PARTICIPANT, now = null } = settings;

  const usable =
    logger !== null &&
    typeof logger === 'object' &&
    typeof logger.recordQuestionnaire === 'function';
  if (!usable) {
    throw new TypeError('createQuestionnaireSession: a session logger is required');
  }
  if (!Number.isInteger(blockCount) || blockCount < 1) {
    throw new TypeError('createQuestionnaireSession: blockCount must be a positive integer');
  }
  if (now !== null && typeof now !== 'function') {
    throw new TypeError('createQuestionnaireSession: now must be a function');
  }

  /** @type {string | null} the condition of the block awaiting its RTLX */
  let pendingCondition = null;
  /** @type {string[]} the conditions whose RTLX is in, in administration order */
  const rtlxConditions = [];
  /** @type {string[]} blocks whose RTLX was never submitted (§9 data quality) */
  const skipped = [];
  let susRecorded = false;

  /** @returns {string | null} the instrument now due */
  function pending() {
    if (pendingCondition !== null) return INSTRUMENT_RTLX;
    if (!susRecorded && rtlxConditions.length >= blockCount) return INSTRUMENT_SUS;
    return null;
  }

  /**
   * @param {string} instrument RTLX or SUS
   * @param {string | null} condition the block's condition, or null
   * @param {Record<string, number>} values the validated responses
   * @param {number | undefined} at the administration time
   * @returns {object} the logger's record
   */
  function store(instrument, condition, values, at) {
    return logger.recordQuestionnaire({
      instrument,
      condition,
      // FR-18 as written: participant and condition only. DECISIONS Q9's run
      // ordinal is an unapproved SRS amendment, so it is not supplied here.
      responses: { ...values },
      at: Number.isFinite(at) ? at : now === null ? undefined : now(),
    });
  }

  return Object.freeze({
    /**
     * A condition block finished, so its RTLX is now due (§7: "immediately
     * after each completed condition block"). Call this when the block's last
     * logged trial is in — never when a block is abandoned or re-started.
     *
     * @param {string} condition the condition the block ran under
     * @returns {{due: string, condition: string, skipped: string | null}} what is due
     */
    blockCompleted(condition) {
      if (!isCondition(condition)) {
        throw new TypeError('blockCompleted: condition must be one of A, B, C, D');
      }
      // A second block finishing while an RTLX is still outstanding means that
      // RTLX was never administered; it is reported, not hidden.
      const dropped = pendingCondition;
      if (dropped !== null) skipped.push(dropped);
      pendingCondition = condition;
      return Object.freeze({
        due: INSTRUMENT_RTLX,
        condition,
        skipped: dropped,
      });
    },

    /**
     * Store one RTLX administration: six values, tagged with the participant
     * (the logger supplies it) and the condition of the block just completed
     * (FR-18, A-6).
     *
     * @param {object} responses the six scale values, 0–100
     * @param {object} [options] `{ at }` the administration time
     * @returns {{recorded: boolean, reason: string | null, record: object | null,
     *   score: number | null, check: object | null}} the verdict
     */
    submitRtlx(responses, options = {}) {
      const source = options === null || typeof options !== 'object' ? {} : options;
      if (pendingCondition === null) {
        return Object.freeze({
          recorded: false,
          reason: RTLX_NOT_DUE,
          record: null,
          score: null,
          check: null,
        });
      }
      const check = validateRtlxResponses(responses);
      if (!check.valid) {
        return Object.freeze({
          recorded: false,
          reason: RESPONSES_INCOMPLETE,
          record: null,
          score: null,
          check,
        });
      }
      const condition = pendingCondition;
      const record = store(INSTRUMENT_RTLX, condition, check.values, source.at);
      pendingCondition = null;
      rtlxConditions.push(condition);
      return Object.freeze({
        recorded: true,
        reason: null,
        record,
        score: scoreRtlx(check.values),
        check,
      });
    },

    /**
     * Store the session's one SUS administration (NFR-05, A-6): after the last
     * block's RTLX, once, never twice.
     *
     * @param {object} responses the ten item values, 1–5
     * @param {object} [options] `{ at }` the administration time
     * @returns {{recorded: boolean, reason: string | null, record: object | null,
     *   score: number | null, check: object | null}} the verdict
     */
    submitSus(responses, options = {}) {
      const source = options === null || typeof options !== 'object' ? {} : options;
      if (susRecorded) {
        return Object.freeze({
          recorded: false,
          reason: ALREADY_RECORDED,
          record: null,
          score: null,
          check: null,
        });
      }
      if (pending() !== INSTRUMENT_SUS) {
        return Object.freeze({
          recorded: false,
          reason: SUS_NOT_DUE,
          record: null,
          score: null,
          check: null,
        });
      }
      const check = validateSusResponses(responses);
      if (!check.valid) {
        return Object.freeze({
          recorded: false,
          reason: RESPONSES_INCOMPLETE,
          record: null,
          score: null,
          check,
        });
      }
      const record = store(INSTRUMENT_SUS, null, check.values, source.at);
      susRecorded = true;
      return Object.freeze({
        recorded: true,
        reason: null,
        record,
        score: scoreSus(check.values),
        check,
      });
    },

    /** @returns {string | null} the instrument due now, or null */
    getPending: pending,

    /** @returns {string | null} the condition the due RTLX belongs to */
    getPendingCondition: () => pendingCondition,

    /**
     * Where the session stands — what the panel shows and what §10.2 step 15
     * reconciles (4 RTLX + 1 SUS).
     *
     * @returns {object} the frozen status
     */
    getStatus() {
      return Object.freeze({
        pending: pending(),
        pendingCondition,
        rtlxRecorded: rtlxConditions.length,
        rtlxConditions: Object.freeze([...rtlxConditions]),
        blocksExpected: blockCount,
        susRecorded,
        skippedBlocks: Object.freeze([...skipped]),
        complete: rtlxConditions.length >= blockCount && susRecorded,
      });
    },
  });
}

// --- reading the exported file back -----------------------------------------

/**
 * @param {unknown} source a logger, a session snapshot, an export payload or a
 *   plain array of questionnaire records
 * @returns {ReadonlyArray<object>} the questionnaire records
 */
function toQuestionnaireRecords(source) {
  if (Array.isArray(source)) return source;
  if (source !== null && typeof source === 'object') {
    if (typeof source.getQuestionnaires === 'function') return source.getQuestionnaires();
    if (Array.isArray(source.questionnaires)) return source.questionnaires;
    if (source.session && Array.isArray(source.session.questionnaires)) {
      return source.session.questionnaires;
    }
  }
  throw new TypeError('summariseQuestionnaires: expected a logger, a session or an export');
}

/**
 * Read the questionnaire side of a session — from a live logger or from a file
 * that has just been parsed back (FR-19). Scores are derived here, never
 * stored, and an incomplete set scores `null` instead of throwing, so a
 * half-finished session can still be inspected.
 *
 * Because FR-18 tags by participant and condition only, two records for the
 * same condition are indistinguishable except by time; they are reported as
 * `duplicateConditions` for reconciliation against the paper log (§9.2).
 *
 * @param {object | ReadonlyArray<object>} source a logger, session or export
 * @returns {object} the frozen summary
 */
export function summariseQuestionnaires(source) {
  const records = toQuestionnaireRecords(source);
  const rtlx = [];
  const seen = new Set();
  const duplicateConditions = [];
  let sus = null;
  let susExtra = 0;

  for (const record of records) {
    if (record === null || typeof record !== 'object') continue;
    if (record.instrument === INSTRUMENT_RTLX) {
      const check = validateRtlxResponses(record.responses);
      if (seen.has(record.condition)) duplicateConditions.push(record.condition);
      seen.add(record.condition);
      rtlx.push(
        Object.freeze({
          participantId: record.participantId ?? null,
          condition: record.condition ?? null,
          complete: check.valid,
          values: Object.freeze({ ...check.values }),
          score: check.valid ? scoreRtlx(check.values) : null,
          recordedAt: record.recordedAt ?? null,
        }),
      );
      continue;
    }
    if (record.instrument === INSTRUMENT_SUS) {
      if (sus !== null) {
        susExtra += 1;
        continue;
      }
      const check = validateSusResponses(record.responses);
      sus = Object.freeze({
        participantId: record.participantId ?? null,
        complete: check.valid,
        values: Object.freeze({ ...check.values }),
        score: check.valid ? scoreSus(check.values) : null,
        recordedAt: record.recordedAt ?? null,
      });
    }
  }

  const complete =
    rtlx.length >= BLOCKS_PER_PARTICIPANT &&
    rtlx.every((entry) => entry.complete) &&
    sus !== null &&
    sus.complete;

  return Object.freeze({
    rtlx: Object.freeze(rtlx),
    rtlxCount: rtlx.length,
    duplicateConditions: Object.freeze(duplicateConditions),
    sus,
    susCount: sus === null ? 0 : 1 + susExtra,
    complete,
  });
}

// --- the participant-facing form --------------------------------------------

/** Nothing submitted yet. */
export const FORM_IDLE = 'idle';
/** A submission is in flight — the button is disabled and says so. */
export const FORM_SUBMITTING = 'submitting';
/** The responses were stored. */
export const FORM_SAVED = 'saved';
/** The submission was refused or failed; the reason is shown. */
export const FORM_ERROR = 'error';

/** What each refusal reads as on screen. */
const REASON_TEXT = Object.freeze({
  [RTLX_NOT_DUE]: 'No completed block is waiting for these ratings.',
  [SUS_NOT_DUE]: 'The session has not reached its end yet.',
  [ALREADY_RECORDED]: 'This questionnaire has already been answered.',
  [RESPONSES_INCOMPLETE]: 'Please answer every item before submitting.',
});

/**
 * @param {object} doc the document
 * @param {string} tag the tag name
 * @param {object} [properties] `{ className, textContent, attributes }`
 * @returns {object} the element
 */
function make(doc, tag, properties = {}) {
  const element = doc.createElement(tag);
  if (properties.className) element.className = properties.className;
  if (properties.id) element.id = properties.id;
  if (properties.textContent !== undefined) element.textContent = properties.textContent;
  for (const [name, value] of Object.entries(properties.attributes ?? {})) {
    if (value !== null && value !== undefined) element.setAttribute(name, String(value));
  }
  return element;
}

/**
 * Build a questionnaire form and bind it (FR-18's "displays 6 scales", NFR-05's
 * SUS, NFR-06's keyboard and labelling rules).
 *
 * Every control is a native one — `input[type=range]` for an RTLX scale,
 * `input[type=radio]` for a SUS item — so each is keyboard-operable and carries
 * the browser's own focus ring. Each has a `<label for>`; each RTLX scale shows
 * its current value in an `<output>` and reads "Not answered" until the
 * participant moves it, so an untouched slider is never submitted as its
 * midpoint. Submission states are idle → submitting → saved / error, announced
 * through one `role="status"` live region.
 *
 * @param {object} options
 * @param {object} options.document the document to build in (injected)
 * @param {object} options.mount the element to append the form to
 * @param {string} options.instrument `RTLX` or `SUS`
 * @param {string | null} [options.condition] the block's condition, for RTLX —
 *   used only to key the ids, never shown (the participant is told nothing
 *   about the manipulation until the debrief)
 * @param {(submission: object) => (object | Promise<object>)} [options.onSubmit]
 *   receives `{ instrument, condition, responses }` and may return a verdict
 * @param {string} [options.idPrefix] id prefix, when two forms coexist
 * @returns {object} the frozen form controller
 */
export function renderQuestionnaire(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const doc = settings.document;
  const mount = settings.mount;
  const instrument = settings.instrument;
  const condition = settings.condition ?? null;
  const onSubmit = typeof settings.onSubmit === 'function' ? settings.onSubmit : null;

  if (doc === null || typeof doc !== 'object' || typeof doc.createElement !== 'function') {
    throw new TypeError('renderQuestionnaire: a document is required — pass one in under Node');
  }
  if (mount === null || typeof mount !== 'object' || typeof mount.appendChild !== 'function') {
    throw new TypeError('renderQuestionnaire: a mount element is required');
  }
  if (instrument !== INSTRUMENT_RTLX && instrument !== INSTRUMENT_SUS) {
    throw new TypeError(
      `renderQuestionnaire: instrument must be ${INSTRUMENT_RTLX} or ${INSTRUMENT_SUS}`,
    );
  }

  const isRtlx = instrument === INSTRUMENT_RTLX;
  const prefix = String(
    settings.idPrefix ?? `${instrument.toLowerCase()}${condition === null ? '' : `-${condition}`}`,
  );

  /** @type {Map<string, number>} the answers, by scale or item id */
  const answers = new Map();
  /** @type {Map<string, object>} the first control of each item, for focus */
  const firstControl = new Map();
  /** @type {Map<string, object>} every SUS radio, keyed `item:value` */
  const choiceControls = new Map();
  /** @type {Map<string, () => void>} re-read one RTLX slider into the answers */
  const readers = new Map();
  const unbinds = [];
  let state = FORM_IDLE;

  const form = make(doc, 'form', {
    className: `questionnaire questionnaire--${instrument.toLowerCase()}`,
    id: `${prefix}-form`,
    attributes: {
      novalidate: 'novalidate',
      'aria-labelledby': `${prefix}-title`,
      'data-instrument': instrument,
      'data-state': FORM_IDLE,
    },
  });

  form.appendChild(
    make(doc, 'h2', {
      className: 'questionnaire__title',
      id: `${prefix}-title`,
      textContent: isRtlx ? 'Workload ratings' : 'About the prototype as a whole',
    }),
  );
  form.appendChild(
    make(doc, 'p', {
      className: 'questionnaire__intro',
      id: `${prefix}-intro`,
      textContent: isRtlx ? RTLX_INTRO : SUS_INTRO,
    }),
  );

  const list = make(doc, 'ol', { className: 'questionnaire__items' });
  form.appendChild(list);

  if (isRtlx) {
    for (const scale of RTLX_SCALES) {
      const item = make(doc, 'li', { className: 'questionnaire__item' });
      const controlId = `${prefix}-${scale.id}`;
      const questionId = `${controlId}-question`;
      const valueId = `${controlId}-value`;

      const label = make(doc, 'label', {
        className: 'questionnaire__label',
        textContent: scale.label,
        attributes: { for: controlId },
      });
      const question = make(doc, 'p', {
        className: 'questionnaire__question',
        id: questionId,
        textContent: scale.question,
      });
      const row = make(doc, 'div', { className: 'questionnaire__scale' });
      const low = make(doc, 'span', {
        className: 'questionnaire__anchor',
        textContent: scale.lowAnchor,
      });
      const high = make(doc, 'span', {
        className: 'questionnaire__anchor',
        textContent: scale.highAnchor,
      });
      const input = make(doc, 'input', {
        className: 'questionnaire__range',
        id: controlId,
        attributes: {
          type: 'range',
          min: RTLX_MIN,
          max: RTLX_MAX,
          step: RTLX_STEP,
          value: (RTLX_MIN + RTLX_MAX) / 2,
          'aria-describedby': `${questionId} ${valueId}`,
        },
      });
      input.type = 'range';
      input.value = String((RTLX_MIN + RTLX_MAX) / 2);
      const output = make(doc, 'output', {
        className: 'questionnaire__value',
        id: valueId,
        textContent: 'Not answered',
        attributes: { for: controlId },
      });

      const read = () => {
        const value = Number(input.value);
        if (!Number.isFinite(value)) return;
        answers.set(scale.id, value);
        output.textContent = `${value} / ${RTLX_MAX}`;
        item.setAttribute('data-answered', 'true');
      };
      readers.set(scale.id, read);
      for (const type of ['input', 'change']) {
        if (typeof input.addEventListener === 'function') {
          input.addEventListener(type, read);
          unbinds.push(() => input.removeEventListener?.(type, read));
        }
      }

      row.appendChild(low);
      row.appendChild(input);
      row.appendChild(high);
      item.appendChild(label);
      item.appendChild(question);
      item.appendChild(row);
      item.appendChild(output);
      list.appendChild(item);
      firstControl.set(scale.id, input);
    }
  } else {
    for (const susItem of SUS_ITEMS) {
      const item = make(doc, 'li', { className: 'questionnaire__item' });
      const group = make(doc, 'fieldset', { className: 'questionnaire__group' });
      group.appendChild(
        make(doc, 'legend', {
          className: 'questionnaire__question',
          textContent: `${susItem.number}. ${susItem.text}`,
        }),
      );
      const choices = make(doc, 'div', { className: 'questionnaire__choices' });

      for (const choice of SUS_CHOICES) {
        const controlId = `${prefix}-${susItem.id}-${choice.value}`;
        const wrapper = make(doc, 'span', { className: 'questionnaire__choice' });
        const input = make(doc, 'input', {
          id: controlId,
          attributes: {
            type: 'radio',
            name: `${prefix}-${susItem.id}`,
            value: choice.value,
          },
        });
        input.type = 'radio';
        input.name = `${prefix}-${susItem.id}`;
        input.value = String(choice.value);
        const label = make(doc, 'label', {
          className: 'questionnaire__choice-label',
          textContent: `${choice.value} — ${choice.label}`,
          attributes: { for: controlId },
        });

        const read = () => {
          answers.set(susItem.id, choice.value);
          item.setAttribute('data-answered', 'true');
        };
        if (typeof input.addEventListener === 'function') {
          input.addEventListener('change', read);
          unbinds.push(() => input.removeEventListener?.('change', read));
        }

        wrapper.appendChild(input);
        wrapper.appendChild(label);
        choices.appendChild(wrapper);
        choiceControls.set(`${susItem.id}:${choice.value}`, input);
        if (choice.value === SUS_MIN) firstControl.set(susItem.id, input);
      }

      group.appendChild(choices);
      item.appendChild(group);
      list.appendChild(item);
    }
  }

  const status = make(doc, 'p', {
    className: 'questionnaire__status',
    id: `${prefix}-status`,
    textContent: '',
    attributes: { role: 'status', 'aria-live': 'polite' },
  });
  status.hidden = true;
  const submitButton = make(doc, 'button', {
    className: 'questionnaire__submit',
    id: `${prefix}-submit`,
    textContent: isRtlx ? 'Submit ratings' : 'Submit answers',
    attributes: { type: 'submit' },
  });
  form.appendChild(status);
  form.appendChild(submitButton);
  mount.appendChild(form);

  /**
   * @param {string} next the new state
   * @param {string} [message] the status line to show
   * @returns {void}
   */
  function setState(next, message = '') {
    state = next;
    form.setAttribute('data-state', next);
    submitButton.disabled = next === FORM_SUBMITTING;
    let text = message;
    if (text === '') {
      if (next === FORM_SUBMITTING) text = 'Saving your answers…';
      else if (next === FORM_SAVED) text = 'Saved. Thank you.';
    }
    status.textContent = text;
    status.hidden = text === '';
    status.setAttribute('data-kind', next === FORM_ERROR ? 'error' : 'info');
  }

  /** @returns {Record<string, number>} the answers given so far */
  function getResponses() {
    return Object.fromEntries(answers);
  }

  /**
   * Validate, hand the responses to `onSubmit`, and render the outcome.
   *
   * @returns {Promise<object>} the verdict, as the handler returned it
   */
  async function submit() {
    if (state === FORM_SUBMITTING) {
      return Object.freeze({ recorded: false, reason: FORM_SUBMITTING });
    }
    const responses = getResponses();
    const check = isRtlx ? validateRtlxResponses(responses) : validateSusResponses(responses);
    if (!check.valid) {
      const unanswered = [...check.missing, ...check.invalid];
      const total = isRtlx ? RTLX_SCALE_IDS.length : SUS_ITEM_IDS.length;
      setState(
        FORM_ERROR,
        `${REASON_TEXT[RESPONSES_INCOMPLETE]} ${total - unanswered.length} of ${total} answered.`,
      );
      firstControl.get(unanswered[0])?.focus?.();
      return Object.freeze({ recorded: false, reason: RESPONSES_INCOMPLETE, check });
    }

    setState(FORM_SUBMITTING);
    try {
      const verdict = onSubmit === null
        ? { recorded: true, reason: null }
        : await onSubmit({ instrument, condition, responses: check.values });
      if (verdict && verdict.recorded === false) {
        setState(FORM_ERROR, REASON_TEXT[verdict.reason] ?? 'The answers were not stored.');
        return verdict;
      }
      setState(FORM_SAVED);
      return verdict ?? Object.freeze({ recorded: true, reason: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setState(FORM_ERROR, `The answers were not stored — ${message}`);
      return Object.freeze({ recorded: false, reason: FORM_ERROR, error });
    }
  }

  const onFormSubmit = (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    return submit();
  };
  if (typeof form.addEventListener === 'function') {
    form.addEventListener('submit', onFormSubmit);
    unbinds.push(() => form.removeEventListener?.('submit', onFormSubmit));
  }

  setState(FORM_IDLE);

  return Object.freeze({
    /** @returns {object} the form element, already mounted */
    getElement: () => form,

    /** @returns {string} `RTLX` or `SUS` */
    getInstrument: () => instrument,

    /** @returns {string | null} the condition this administration belongs to */
    getCondition: () => condition,

    getResponses,

    /** @returns {string} idle / submitting / saved / error */
    getState: () => state,

    /** @returns {object} the status line element (`role="status"`) */
    getStatusElement: () => status,

    /**
     * Set one answer without a pointer — how a test drives the form, and how a
     * restored draft would repaint it.
     *
     * @param {string} id the scale or item id
     * @param {number} value the answer
     * @returns {void}
     */
    setAnswer(id, value) {
      answers.set(id, Number(value));
      if (isRtlx) {
        const control = firstControl.get(id);
        if (control) control.value = String(value);
        // Repaint the visible value the same way a pointer drag would.
        readers.get(id)?.();
        return;
      }
      for (const choice of SUS_CHOICES) {
        const radio = choiceControls.get(`${id}:${choice.value}`);
        if (radio) radio.checked = choice.value === Number(value);
      }
    },

    submit,

    /** @returns {void} move focus to the first control (§7: the form is the task) */
    focusFirst() {
      const first = firstControl.get(isRtlx ? RTLX_SCALE_IDS[0] : SUS_ITEM_IDS[0]);
      first?.focus?.();
    },

    setState,

    /** Remove every listener and take the form out of the page. */
    destroy() {
      for (const unbind of unbinds) if (typeof unbind === 'function') unbind();
      unbinds.length = 0;
      if (typeof mount.removeChild === 'function' && form.parentNode === mount) {
        mount.removeChild(form);
      }
    },
  });
}
