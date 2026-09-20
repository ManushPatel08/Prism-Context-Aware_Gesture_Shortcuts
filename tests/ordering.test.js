/**
 * Counterbalancing tests — SRS FR-20; STUDY-PROTOCOL §5 (the Williams square)
 * and §5.1 (participant index → ordering index); DECISIONS F-4, Q7;
 * VRM FR-20 row ("enter indices 1–4 … four distinct orders forming a 4 × 4
 * Latin square").
 *
 * The load-bearing assertions:
 *
 *   1. the four rows are the §5 table, letter for   — transcribed here from
 *      letter                                          the protocol, compared
 *   2. they form a 4 × 4 Latin square, and the      — isLatinSquare, and the
 *      F-4 fabrication is rejected by the same         fabricated row fails it
 *      check
 *   3. there is exactly one square in the testbed   — the array is the *same
 *                                                      object* panel.js and
 *                                                      main.js administer
 *   4. the index derives from the participant       — §5.1, all 16 indices
 *      index and the experimenter may override it
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_ORDERING_INDEX,
  ORDERING_DERIVED,
  ORDERING_NONE,
  ORDERING_OVERRIDE,
  WILLIAMS_SQUARE,
  blockOrderFor,
  blockOrdinalFor,
  conditionForBlock,
  describeSquare,
  isLatinSquare,
  isOrderingIndex,
  orderingIndexFor,
  resolveOrdering,
} from '../src/testbed/ordering.js';
import { WILLIAMS_SQUARE as PANEL_SQUARE } from '../src/testbed/panel.js';

/**
 * STUDY-PROTOCOL §5, transcribed here from the table and nowhere else. Row *n*
 * is ordering index *n*. Checked against the shipped square below, digit by
 * digit — this constant exists so that a change to the testbed's square fails a
 * test instead of quietly rebalancing the study (DECISIONS F-4).
 */
const PROTOCOL_SECTION_5 = Object.freeze([
  ['A', 'B', 'D', 'C'],
  ['B', 'C', 'A', 'D'],
  ['C', 'D', 'B', 'A'],
  ['D', 'A', 'C', 'B'],
]);

/** STUDY-PROTOCOL §5.1, "Participants (P)" column, transcribed. */
const PROTOCOL_SECTION_5_1 = Object.freeze({
  1: [1, 5, 9, 13],
  2: [2, 6, 10, 14],
  3: [3, 7, 11, 15],
  4: [4, 8, 12, 16],
});

/* ------------------------------------------------------------------ *
 * 1. The square is the protocol's, letter for letter
 * ------------------------------------------------------------------ */

test('the square is the STUDY-PROTOCOL §5 table, row by row and cell by cell', () => {
  assert.equal(WILLIAMS_SQUARE.length, PROTOCOL_SECTION_5.length);
  for (const [index, row] of PROTOCOL_SECTION_5.entries()) {
    assert.deepEqual([...WILLIAMS_SQUARE[index]], row, `ordering index ${index + 1}`);
    // …and through the accessor FR-20 is specified on.
    assert.deepEqual([...blockOrderFor(index + 1)], row);
    for (const [position, condition] of row.entries()) {
      assert.equal(
        conditionForBlock(index + 1, position + 1),
        condition,
        `index ${index + 1}, block ${position + 1}`,
      );
      assert.equal(blockOrdinalFor(index + 1, condition), position + 1);
    }
  }
});

test('there is one square in the testbed, not two — the panel administers this array', () => {
  assert.equal(WILLIAMS_SQUARE, PANEL_SQUARE);
});

test('ordering indices outside 1–4 are refused (FR-20)', () => {
  for (const bad of [0, 5, -1, 1.5, '2x', null]) {
    assert.equal(isOrderingIndex(bad), false);
    assert.throws(() => blockOrderFor(bad), TypeError);
  }
  for (let index = 1; index <= MAX_ORDERING_INDEX; index += 1) {
    assert.equal(isOrderingIndex(index), true);
  }
  assert.throws(() => conditionForBlock(1, 5), TypeError);
  assert.throws(() => blockOrdinalFor(1, 'E'), TypeError);
});

/* ------------------------------------------------------------------ *
 * 2. Four distinct orders forming a 4 × 4 Latin square (VRM FR-20)
 * ------------------------------------------------------------------ */

test('the four orders are distinct and form a 4 × 4 Latin square', () => {
  assert.equal(isLatinSquare(WILLIAMS_SQUARE), true);
  assert.equal(new Set(WILLIAMS_SQUARE.map((row) => row.join(''))).size, 4);
  for (let position = 0; position < 4; position += 1) {
    assert.deepEqual(
      WILLIAMS_SQUARE.map((row) => row[position]).sort(),
      ['A', 'B', 'C', 'D'],
      `column ${position + 1} must hold each condition once`,
    );
  }
});

test('the square is Williams-balanced: each ordered pair is adjacent exactly once', () => {
  /** @type {Map<string, number>} */
  const pairs = new Map();
  for (const row of WILLIAMS_SQUARE) {
    for (let index = 1; index < row.length; index += 1) {
      const pair = `${row[index - 1]}${row[index]}`;
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
    }
  }
  assert.equal(pairs.size, 12, 'all 12 ordered pairs appear');
  for (const [pair, count] of pairs) assert.equal(count, 1, `${pair} is adjacent once`);
});

test('the F-4 fabrication fails the same check the shipped square passes', () => {
  // `C A D B` was printed for ordering index 3 in LOFI-LAYOUT §4 and does not
  // exist in the protocol. Column 2 would then hold B, C, A, A.
  const fabricated = [
    ['A', 'B', 'D', 'C'],
    ['B', 'C', 'A', 'D'],
    ['C', 'A', 'D', 'B'],
    ['D', 'A', 'C', 'B'],
  ];
  assert.equal(isLatinSquare(fabricated), false);
  assert.equal(isLatinSquare([['A', 'B'], ['A', 'B']]), false, 'repeated rows are not a square');
  assert.equal(isLatinSquare([['A', 'A'], ['B', 'B']]), false, 'a repeated symbol in a row');
  assert.equal(isLatinSquare([]), false);
  assert.equal(isLatinSquare('ABDC'), false);
});

/* ------------------------------------------------------------------ *
 * 3. Participant index → ordering index (§5.1)
 * ------------------------------------------------------------------ */

test('O = ((P − 1) mod 4) + 1 for every participant §5.1 lists', () => {
  for (const [ordering, participants] of Object.entries(PROTOCOL_SECTION_5_1)) {
    for (const participant of participants) {
      assert.equal(orderingIndexFor(participant), Number(ordering), `P-${participant}`);
      assert.deepEqual(
        [...resolveOrdering({ participantIndex: participant }).blockOrder],
        [...PROTOCOL_SECTION_5[Number(ordering) - 1]],
      );
    }
  }
});

test('each row serves exactly four of the sixteen participants', () => {
  const described = describeSquare();
  assert.equal(described.length, 4);
  for (const entry of described) {
    assert.deepEqual([...entry.participants], PROTOCOL_SECTION_5_1[entry.orderingIndex]);
    assert.equal(entry.line, PROTOCOL_SECTION_5[entry.orderingIndex - 1].join(' → '));
  }
  assert.deepEqual(
    described.map((entry) => entry.line),
    ['A → B → D → C', 'B → C → A → D', 'C → D → B → A', 'D → A → C → B'],
  );
});

/* ------------------------------------------------------------------ *
 * 4. Derivation and the experimenter's override (§5.1, DECISIONS Q7)
 * ------------------------------------------------------------------ */

test('the ordering index derives from the participant index', () => {
  const resolved = resolveOrdering({ participantIndex: 7 });
  assert.equal(resolved.participantIndex, 7);
  assert.equal(resolved.derivedOrderingIndex, 3);
  assert.equal(resolved.orderingIndex, 3);
  assert.equal(resolved.source, ORDERING_DERIVED);
  assert.equal(resolved.overridden, false);
  assert.deepEqual([...resolved.blockOrder], ['C', 'D', 'B', 'A']);
});

test('the experimenter may override it, and the override is reported as one', () => {
  const resolved = resolveOrdering({ participantIndex: 7, orderingIndex: 1 });
  assert.equal(resolved.derivedOrderingIndex, 3);
  assert.equal(resolved.orderingIndex, 1);
  assert.equal(resolved.source, ORDERING_OVERRIDE);
  assert.equal(resolved.overridden, true);
  assert.deepEqual([...resolved.blockOrder], ['A', 'B', 'D', 'C']);

  // Typing the index §5.1 would have given is not an override.
  const same = resolveOrdering({ participantIndex: 7, orderingIndex: 3 });
  assert.equal(same.source, ORDERING_DERIVED);
  assert.equal(same.overridden, false);

  // An index on its own is enough to run a session (VRM FR-20's procedure).
  const alone = resolveOrdering({ orderingIndex: '4' });
  assert.equal(alone.participantIndex, null);
  assert.equal(alone.derivedOrderingIndex, null);
  assert.equal(alone.orderingIndex, 4);
  assert.equal(alone.source, ORDERING_OVERRIDE);
  assert.deepEqual([...alone.blockOrder], ['D', 'A', 'C', 'B']);
});

test('nothing entered yet yields no order, and nonsense is refused', () => {
  const empty = resolveOrdering();
  assert.equal(empty.orderingIndex, null);
  assert.equal(empty.blockOrder, null);
  assert.equal(empty.source, ORDERING_NONE);
  assert.equal(resolveOrdering({ participantIndex: '', orderingIndex: null }).orderingIndex, null);

  assert.throws(() => resolveOrdering({ orderingIndex: 5 }), TypeError);
  assert.throws(() => resolveOrdering({ participantIndex: 0 }), TypeError);
  assert.throws(() => resolveOrdering({ participantIndex: 'P-07' }), TypeError);
});

test('the resolution is frozen, so a caller cannot rewrite a session’s order', () => {
  const resolved = resolveOrdering({ participantIndex: 5 });
  assert.throws(() => {
    resolved.orderingIndex = 2;
  }, TypeError);
  assert.throws(() => {
    resolved.blockOrder[0] = 'Z';
  }, TypeError);
});
