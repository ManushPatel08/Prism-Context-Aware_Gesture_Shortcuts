/**
 * PRISM condition ordering — the counterbalancing FR-20 administers
 * (SRS FR-20; STUDY-PROTOCOL §5, §5.1; DECISIONS F-4, Q7; VRM FR-20 row).
 *
 * ONE SQUARE, ONE PLACE — AND THIS IS THE PLACE (P4-T5)
 *
 * The square used to be defined in `panel.js`, with this module importing it
 * from there: study-design data owned by the experimenter-panel UI, and the
 * dependency running from the design to the surface that renders it. It now
 * runs the right way round. The square, the §5.1 index rule and the row
 * lookups are defined **here**; `panel.js` imports them and re-exports them
 * unchanged for its existing readers.
 *
 * There is still exactly **one** array, and it is still the same frozen object
 * every reader gets — nothing was copied (F-4: a second literal copy is how the
 * fabricated row `C A D B` once reached `LOFI-LAYOUT.md`, and a copy here would
 * silently unbalance the study).
 *
 * The rows, re-verified digit by digit against the STUDY-PROTOCOL §5 table when
 * they moved:
 *
 *   | ordering index | block 1 | block 2 | block 3 | block 4 |
 *   |       1        |    A    |    B    |    D    |    C    |
 *   |       2        |    B    |    C    |    A    |    D    |
 *   |       3        |    C    |    D    |    B    |    A    |
 *   |       4        |    D    |    A    |    C    |    B    |
 *
 * INDEX FROM PARTICIPANT, OVERRIDABLE BY THE EXPERIMENTER
 *
 * Protocol §5.1: `O = ((P - 1) mod 4) + 1`, each row used by exactly four
 * participants at N = 16. `resolveOrdering` applies that rule and still lets
 * the operator type an index directly, because DECISIONS Q7 makes the
 * **ordering index** the value the testbed accepts (VRM FR-20: "enter indices
 * 1–4") and §5.1 the experimenter's lookup rule. An override is reported as an
 * override, so a session running an order the participant index did not imply
 * is visible rather than silent.
 *
 * DOM-free: this module decides orders, it never renders one.
 */

// --- the square, and the §5 / §5.1 values read off it -----------------------

/**
 * The Williams balanced Latin square, transcribed verbatim from
 * STUDY-PROTOCOL §5. Row *n* is the order administered for ordering index *n*.
 * Each condition appears once per ordinal position and each ordered pair is
 * adjacent exactly once, so position *and* first-order carryover are balanced.
 *
 * @type {ReadonlyArray<ReadonlyArray<string>>}
 */
export const WILLIAMS_SQUARE = Object.freeze([
  Object.freeze(['A', 'B', 'D', 'C']), // ordering index 1 — participants 1, 5, 9, 13
  Object.freeze(['B', 'C', 'A', 'D']), // ordering index 2 — participants 2, 6, 10, 14
  Object.freeze(['C', 'D', 'B', 'A']), // ordering index 3 — participants 3, 7, 11, 15
  Object.freeze(['D', 'A', 'C', 'B']), // ordering index 4 — participants 4, 8, 12, 16
]);

/** How many blocks one participant runs (STUDY-PROTOCOL §3.1). */
export const BLOCKS_PER_PARTICIPANT = 4;

/** FR-20's ordering index runs 1–4. */
export const MAX_ORDERING_INDEX = WILLIAMS_SQUARE.length;

/** STUDY-PROTOCOL §5.1: participant index 1–16 at N = 16. */
export const MAX_PARTICIPANT_INDEX = 16;

/**
 * STUDY-PROTOCOL §5.1: `O = ((P − 1) mod 4) + 1`.
 *
 * @param {number} participantIndex the participant index 1–16
 * @returns {number} the ordering index 1–4
 */
export function orderingIndexFor(participantIndex) {
  if (!Number.isInteger(participantIndex) || participantIndex < 1) {
    throw new TypeError('orderingIndexFor: participantIndex must be a positive integer');
  }
  return ((participantIndex - 1) % MAX_ORDERING_INDEX) + 1;
}

/**
 * The four-block order FR-20's index selects — always a row of the square.
 *
 * @param {number} orderingIndex the ordering index 1–4
 * @returns {ReadonlyArray<string>} the block order, e.g. `['A', 'B', 'D', 'C']`
 */
export function blockOrderFor(orderingIndex) {
  if (
    !Number.isInteger(orderingIndex) ||
    orderingIndex < 1 ||
    orderingIndex > MAX_ORDERING_INDEX
  ) {
    throw new TypeError(`blockOrderFor: orderingIndex must be an integer 1–${MAX_ORDERING_INDEX}`);
  }
  return WILLIAMS_SQUARE[orderingIndex - 1];
}

/**
 * Render a block order for the panel's read-only line, marking the block now
 * running with brackets so runsheet and screen compare at a glance (LOFI §4).
 *
 * @param {ReadonlyArray<string> | null} order the four letters
 * @param {number | null} currentBlock the 1-based block now running, or null
 * @returns {string} e.g. `A → B → [D] → C`
 */
export function formatBlockOrder(order, currentBlock = null) {
  if (!Array.isArray(order) || order.length === 0) return '—';
  return order
    .map((letter, index) => (index + 1 === currentBlock ? `[${letter}]` : letter))
    .join(' → ');
}

/** `resolveOrdering` took the index from the participant index (§5.1). */
export const ORDERING_DERIVED = 'derived';
/** `resolveOrdering` took the index the experimenter typed in. */
export const ORDERING_OVERRIDE = 'override';
/** Neither index is known yet — no block order can be shown or started. */
export const ORDERING_NONE = 'none';

/**
 * @param {unknown} value a raw index, possibly a string from an input
 * @param {string} where caller name, used in the error message
 * @returns {number | null} a positive integer, or null when nothing was given
 */
function readIndex(value, where) {
  if (value === null || value === undefined || value === '') return null;
  const index = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (!Number.isInteger(index) || index < 1) {
    throw new TypeError(`${where}: expected a positive integer index, got ${String(value)}`);
  }
  return index;
}

/**
 * @param {unknown} value a candidate ordering index
 * @returns {boolean} whether FR-20 would accept it
 */
export function isOrderingIndex(value) {
  return Number.isInteger(value) && value >= 1 && value <= MAX_ORDERING_INDEX;
}

/**
 * The condition one block of one row runs under.
 *
 * @param {number} orderingIndex the ordering index 1–4
 * @param {number} blockOrdinal the 1-based block position 1–4
 * @returns {string} the condition letter
 */
export function conditionForBlock(orderingIndex, blockOrdinal) {
  const order = blockOrderFor(orderingIndex);
  if (!Number.isInteger(blockOrdinal) || blockOrdinal < 1 || blockOrdinal > order.length) {
    throw new TypeError(`conditionForBlock: blockOrdinal must be an integer 1–${order.length}`);
  }
  return order[blockOrdinal - 1];
}

/**
 * Where a condition sits in a row — the block ordinal the runsheet writes
 * beside it (§10.2 steps 6–11).
 *
 * @param {number} orderingIndex the ordering index 1–4
 * @param {string} condition the condition letter
 * @returns {number} the 1-based block ordinal
 */
export function blockOrdinalFor(orderingIndex, condition) {
  const position = blockOrderFor(orderingIndex).indexOf(condition);
  if (position < 0) {
    throw new TypeError(
      `blockOrdinalFor: ${String(condition)} is not in ordering index ${orderingIndex}`,
    );
  }
  return position + 1;
}

/**
 * The VRM FR-20 criterion as a predicate: *n* distinct rows over *n* symbols,
 * each symbol exactly once per row **and** once per column. Exported so the
 * check is run against the shipped square rather than asserted by eye.
 *
 * @param {ReadonlyArray<ReadonlyArray<string>>} rows the candidate square
 * @returns {boolean} whether it is a Latin square
 */
export function isLatinSquare(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return false;
  const size = rows.length;
  if (!rows.every((row) => Array.isArray(row) && row.length === size)) return false;
  const symbols = [...new Set(rows.flat())].sort().join('');
  if (symbols.length !== size) return false;
  if (new Set(rows.map((row) => row.join(''))).size !== size) return false;
  for (const row of rows) {
    if ([...row].sort().join('') !== symbols) return false;
  }
  for (let column = 0; column < size; column += 1) {
    if (rows.map((row) => row[column]).sort().join('') !== symbols) return false;
  }
  return true;
}

/**
 * The square as the operator reads it — one line per ordering index, in the
 * §5.1 "Order administered" form, with the participants that row serves at
 * N = 16. Evidence for the VRM row and the paper runsheet, generated from the
 * same array the testbed administers.
 *
 * @returns {ReadonlyArray<{orderingIndex: number, order: ReadonlyArray<string>,
 *   line: string, participants: ReadonlyArray<number>}>} one entry per index
 */
export function describeSquare() {
  return Object.freeze(
    WILLIAMS_SQUARE.map((order, index) => {
      const orderingIndex = index + 1;
      const participants = [];
      for (let participant = 1; participant <= MAX_PARTICIPANT_INDEX; participant += 1) {
        if (orderingIndexFor(participant) === orderingIndex) participants.push(participant);
      }
      return Object.freeze({
        orderingIndex,
        order: Object.freeze([...order]),
        line: formatBlockOrder(order),
        participants: Object.freeze(participants),
      });
    }),
  );
}

/**
 * @typedef {object} ResolvedOrdering
 * @property {number | null} participantIndex the participant index, if known
 * @property {number | null} derivedOrderingIndex what §5.1 gives for it
 * @property {number | null} orderingIndex the index actually administered
 * @property {string} source `derived`, `override` or `none`
 * @property {boolean} overridden whether the administered index came from the
 *   operator rather than from §5.1 (an explicit index equal to the derived one
 *   is not an override)
 * @property {ReadonlyArray<string> | null} blockOrder the four conditions
 */

/**
 * Settle the ordering index for a session: derive it from the participant
 * index (§5.1), let an explicit index override it (Q7), and hand back the row
 * of the square that will be administered.
 *
 * @param {object} [input] `{ participantIndex, orderingIndex }`; either may be
 *   null, and `orderingIndex` is the experimenter's override
 * @returns {ResolvedOrdering} the frozen resolution
 */
export function resolveOrdering(input = {}) {
  const settings = input === null || typeof input !== 'object' ? {} : input;
  const participantIndex = readIndex(settings.participantIndex, 'resolveOrdering');
  const override = readIndex(settings.orderingIndex, 'resolveOrdering');

  if (override !== null && !isOrderingIndex(override)) {
    throw new TypeError(
      `resolveOrdering: orderingIndex must be an integer 1–${MAX_ORDERING_INDEX} (FR-20)`,
    );
  }

  const derived = participantIndex === null ? null : orderingIndexFor(participantIndex);
  const orderingIndex = override ?? derived;
  const overridden = override !== null && override !== derived;

  let source = ORDERING_NONE;
  if (orderingIndex !== null) source = overridden ? ORDERING_OVERRIDE : ORDERING_DERIVED;

  return Object.freeze({
    participantIndex,
    derivedOrderingIndex: derived,
    orderingIndex,
    source,
    overridden,
    blockOrder: orderingIndex === null ? null : blockOrderFor(orderingIndex),
  });
}
