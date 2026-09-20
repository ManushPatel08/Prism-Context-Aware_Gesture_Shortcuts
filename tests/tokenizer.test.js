/**
 * Direction tokenizer tests — SRS §3.1 FR-04 (34 px displacement, 4-way snap,
 * no duplicate tokens) and NFR-10 (deterministic recognition).
 *
 * VRM FR-04 procedure: replay scripted strokes — 100 px down + 100 px right,
 * and a wavering 200 px down stroke — and assert exactly D,R and exactly D.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_TOKEN_THRESHOLD_PX,
  DIRECTIONS,
  createTokenizer,
  tokenizePath,
} from '../src/engine/tokenizer.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOKENIZER_SOURCE = resolve(PROJECT_ROOT, 'src/engine/tokenizer.js');

/**
 * Interpolate samples along a straight segment, excluding the start point.
 * Mimics dense coalesced pointer samples (FR-03) rather than two endpoints.
 *
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {number} [stepPx] approximate spacing between samples
 * @returns {{x: number, y: number}[]}
 */
function segment(from, to, stepPx = 5) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / stepPx));
  const points = [];
  for (let i = 1; i <= steps; i += 1) {
    points.push({ x: from.x + (dx * i) / steps, y: from.y + (dy * i) / steps });
  }
  return points;
}

/**
 * Build a dense sample path through the given waypoints.
 *
 * @param {{x: number, y: number}[]} waypoints at least one point
 * @param {number} [stepPx]
 * @returns {{x: number, y: number}[]}
 */
function stroke(waypoints, stepPx = 5) {
  const path = [waypoints[0]];
  for (let i = 1; i < waypoints.length; i += 1) {
    path.push(...segment(waypoints[i - 1], waypoints[i], stepPx));
  }
  return path;
}

/**
 * Feed a path and collect what every push returned.
 *
 * @param {ReturnType<typeof createTokenizer>} tokenizer
 * @param {{x: number, y: number}[]} path
 * @returns {(string|null)[]} one entry per sample: the token or null
 */
function pushAll(tokenizer, path) {
  return path.map((sample) => tokenizer.push(sample));
}

// --- FR-04: the two VRM acceptance strokes -----------------------------------

test('FR-04: 100 px down then 100 px right yields exactly D,R (dense samples)', () => {
  const path = stroke([
    { x: 200, y: 200 },
    { x: 200, y: 300 },
    { x: 300, y: 300 },
  ]);

  assert.deepEqual(tokenizePath(path), ['D', 'R']);
});

test('FR-04: 100 px down then 100 px right yields exactly D,R (coarse samples)', () => {
  const path = [
    { x: 0, y: 0 },
    { x: 0, y: 100 },
    { x: 100, y: 100 },
  ];

  assert.deepEqual(tokenizePath(path), ['D', 'R']);
});

test('FR-04: a wavering 200 px down stroke yields exactly D', () => {
  // 5 px of downward travel per sample with a repeating lateral waver.
  const waver = [0, 9, 0, -9];
  const path = [{ x: 0, y: 0 }];
  for (let i = 1; i <= 40; i += 1) {
    path.push({ x: waver[i % waver.length], y: i * 5 });
  }
  assert.equal(path[path.length - 1].y, 200);

  const tokenizer = createTokenizer();
  const emitted = pushAll(tokenizer, path).filter((token) => token !== null);

  assert.deepEqual(tokenizer.getSequence(), ['D']);
  assert.deepEqual(emitted, ['D'], 'push must report the token exactly once');
});

// --- FR-04: the 34 px displacement threshold ---------------------------------

test('FR-04: a 20 px stroke emits no token', () => {
  const path = stroke([
    { x: 50, y: 50 },
    { x: 50, y: 70 },
  ], 2);

  const tokenizer = createTokenizer();
  const emitted = pushAll(tokenizer, path);

  assert.deepEqual(tokenizer.getSequence(), []);
  assert.ok(emitted.every((token) => token === null));
});

test('FR-04: displacement must exceed the threshold, not merely reach it', () => {
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: 0, y: 34 }]), [], '34 px is not > 34 px');
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: 0, y: 34.5 }]), ['D']);
});

test('displacement is measured from the anchor, not from the stroke origin', () => {
  // Two 30 px downward hops: neither hop exceeds 34 px on its own and the
  // anchor never moves, so 60 px of travel still yields one token, not two.
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: 0, y: 30 }]), []);
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: 0, y: 30 }, { x: 0, y: 60 }]), ['D']);
});

// --- FR-04: four-way snapping ------------------------------------------------

test('FR-04: snaps to the nearest of U, D, L, R', () => {
  const cases = [
    { to: { x: 0, y: -50 }, token: 'U' },
    { to: { x: 0, y: 50 }, token: 'D' },
    { to: { x: -50, y: 0 }, token: 'L' },
    { to: { x: 50, y: 0 }, token: 'R' },
    { to: { x: 50, y: 20 }, token: 'R' },
    { to: { x: -50, y: -20 }, token: 'L' },
    { to: { x: 20, y: 50 }, token: 'D' },
    { to: { x: -20, y: -50 }, token: 'U' },
  ];

  for (const { to, token } of cases) {
    assert.ok(DIRECTIONS.includes(token));
    assert.deepEqual(
      tokenizePath([{ x: 0, y: 0 }, to]),
      [token],
      `(${to.x}, ${to.y}) should snap to ${token}`,
    );
  }
});

test('FR-04: exact 45-degree diagonals resolve to the vertical axis (documented rule)', () => {
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: 40, y: 40 }]), ['D']);
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: -40, y: 40 }]), ['D']);
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: 40, y: -40 }]), ['U']);
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: -40, y: -40 }]), ['U']);
});

test('FR-04: a near-diagonal resolves to its dominant axis', () => {
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: 40, y: 39 }]), ['R']);
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: 39, y: 40 }]), ['D']);
  assert.deepEqual(tokenizePath([{ x: 0, y: 0 }, { x: -40, y: -39 }]), ['L']);
});

test('a long diagonal drag produces a single token, not one per axis', () => {
  const path = stroke([{ x: 0, y: 0 }, { x: 120, y: 120 }]);
  assert.deepEqual(tokenizePath(path), ['D']);
});

// --- FR-04: duplicate suppression --------------------------------------------

test('FR-04: never emits a token equal to the immediately preceding token', () => {
  const path = stroke([{ x: 0, y: 0 }, { x: 0, y: 400 }]);
  const tokenizer = createTokenizer();
  const emitted = pushAll(tokenizer, path).filter((token) => token !== null);

  assert.deepEqual(tokenizer.getSequence(), ['D']);
  assert.deepEqual(emitted, ['D']);
});

test('a direction may recur once a different token intervenes', () => {
  const path = stroke([
    { x: 0, y: 0 },
    { x: 0, y: 100 },
    { x: 100, y: 100 },
    { x: 100, y: 200 },
  ]);

  assert.deepEqual(tokenizePath(path), ['D', 'R', 'D']);
});

test('a four-token box stroke keeps every distinct turn', () => {
  const path = stroke([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
    { x: 0, y: 0 },
  ]);

  assert.deepEqual(tokenizePath(path), ['R', 'D', 'L', 'U']);
});

// --- Threshold is a parameter (SRS A-1) --------------------------------------

test('A-1: the threshold defaults to 34 px and is exposed, not hidden in a literal', () => {
  assert.equal(DEFAULT_TOKEN_THRESHOLD_PX, 34);
  assert.equal(createTokenizer().thresholdPx, 34);
  assert.equal(createTokenizer({}).thresholdPx, 34);
});

test('A-1: the threshold is tunable through the factory', () => {
  const path = [{ x: 0, y: 0 }, { x: 0, y: 20 }];

  assert.deepEqual(tokenizePath(path), [], 'no token at the default 34 px');
  assert.deepEqual(tokenizePath(path, { thresholdPx: 10 }), ['D']);
  assert.equal(createTokenizer({ thresholdPx: 10 }).thresholdPx, 10);
});

test('A-1: a non-positive or non-finite threshold is rejected', () => {
  for (const thresholdPx of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '34', null]) {
    assert.throws(
      () => createTokenizer({ thresholdPx }),
      TypeError,
      `should reject thresholdPx = ${String(thresholdPx)}`,
    );
  }
});

// --- Sequence reading and reset ----------------------------------------------

test('getSequence returns a copy; mutating it cannot corrupt tokenizer state', () => {
  const tokenizer = createTokenizer();
  pushAll(tokenizer, [{ x: 0, y: 0 }, { x: 0, y: 100 }]);

  const snapshot = tokenizer.getSequence();
  snapshot.push('R');

  assert.deepEqual(tokenizer.getSequence(), ['D']);
  assert.equal(tokenizer.getLastToken(), 'D');
});

test('reset clears the sequence and the anchor', () => {
  const tokenizer = createTokenizer();
  pushAll(tokenizer, stroke([{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }]));
  assert.deepEqual(tokenizer.getSequence(), ['D', 'R']);

  tokenizer.reset();

  assert.deepEqual(tokenizer.getSequence(), []);
  assert.equal(tokenizer.getLastToken(), null);

  // The anchor is gone too: the next sample only re-anchors, it is never
  // measured against a stale pre-reset point.
  assert.equal(tokenizer.push({ x: 500, y: 500 }), null);
  assert.deepEqual(tokenizer.getSequence(), []);
});

/* ------------------------------------------------------------------ *
 * FR-24's reset: the sequence and the duplicate-suppression memory go,
 * the stroke does not
 * ------------------------------------------------------------------ */

test('FR-24: resetSequence clears the sequence and the last token, mid-stroke', () => {
  const tokenizer = createTokenizer();
  pushAll(tokenizer, stroke([{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }]));
  assert.deepEqual(tokenizer.getSequence(), ['D', 'R']);

  tokenizer.resetSequence();

  assert.deepEqual(tokenizer.getSequence(), []);
  assert.equal(tokenizer.getLastToken(), null);
});

test('FR-24: resetSequence keeps the anchor, so no sample is spent re-anchoring', () => {
  const tokenizer = createTokenizer();
  // The anchor lands on (0, 100) with the D token.
  pushAll(tokenizer, stroke([{ x: 0, y: 0 }, { x: 0, y: 100 }]));
  tokenizer.resetSequence();

  // 40 px right of the kept anchor: a token, on this sample and not the next.
  assert.equal(tokenizer.push({ x: 40, y: 100 }), 'R');

  // `reset()` is the other one, and it is unchanged: the anchor goes too, so
  // the very same sample only re-anchors.
  const ended = createTokenizer();
  pushAll(ended, stroke([{ x: 0, y: 0 }, { x: 0, y: 100 }]));
  ended.reset();
  assert.equal(ended.push({ x: 40, y: 100 }), null);
});

test('FR-24: after resetSequence no direction is suppressed, the last one included', () => {
  const tokenizer = createTokenizer();
  // Down 100, then back up to the origin — the return emits U (FR-04).
  assert.deepEqual(
    pushAll(tokenizer, stroke([{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 0, y: 2 }])).filter(
      (token) => token !== null,
    ),
    ['D', 'U'],
  );

  // The cancel: re-anchor on the press origin the pointer has come back to.
  tokenizer.resetSequence({ x: 0, y: 0 });

  // The direction the return itself travelled is NOT swallowed.
  const drawn = pushAll(tokenizer, stroke([{ x: 0, y: 2 }, { x: 0, y: -100 }, { x: 100, y: -100 }]));
  assert.deepEqual(drawn.filter((token) => token !== null), ['U', 'R']);
  assert.deepEqual(tokenizer.getSequence(), ['U', 'R']);
});

test('FR-04 is unchanged by the reset: a duplicate is still suppressed after one', () => {
  const tokenizer = createTokenizer();
  pushAll(tokenizer, stroke([{ x: 0, y: 0 }, { x: 0, y: 100 }]));
  tokenizer.resetSequence();

  // One stroke's worth of wavering in a single direction, post-reset: the
  // repeat of the immediately preceding token is still swallowed.
  const emitted = pushAll(
    tokenizer,
    stroke([{ x: 0, y: 100 }, { x: 0, y: 200 }, { x: 0, y: 300 }]),
  ).filter((token) => token !== null);
  assert.deepEqual(emitted, ['D'], 'FR-04 still collapses a repeated direction');
  assert.deepEqual(tokenizer.getSequence(), ['D']);
});

test('resetSequence rejects a malformed anchor and leaves the tokenizer usable', () => {
  const tokenizer = createTokenizer();
  pushAll(tokenizer, stroke([{ x: 0, y: 0 }, { x: 0, y: 100 }]));

  assert.throws(() => tokenizer.resetSequence(null), TypeError);
  assert.throws(() => tokenizer.resetSequence({ x: 0, y: Number.NaN }), TypeError);

  tokenizer.resetSequence({ x: 0, y: 100 });
  assert.equal(tokenizer.push({ x: 0, y: 200 }), 'D');
});

test('NFR-10: the same path around a resetSequence replays identically', () => {
  const path = stroke([{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 0, y: 2 }]);
  const after = stroke([{ x: 0, y: 2 }, { x: 0, y: -100 }, { x: 100, y: -100 }]);

  const runOnce = () => {
    const tokenizer = createTokenizer();
    const emitted = pushAll(tokenizer, path);
    tokenizer.resetSequence({ x: 0, y: 0 });
    return [...emitted, ...pushAll(tokenizer, after)];
  };

  assert.deepEqual(runOnce(), runOnce());
});

test('samples are copied, so later mutation of the caller object is ignored', () => {
  const tokenizer = createTokenizer();
  const sample = { x: 0, y: 0 };
  tokenizer.push(sample);
  sample.y = 1000;

  assert.equal(tokenizer.push({ x: 0, y: 40 }), 'D');
});

test('malformed samples are rejected', () => {
  const tokenizer = createTokenizer();
  for (const sample of [null, undefined, 42, 'x', { x: 0 }, { x: Number.NaN, y: 0 }]) {
    assert.throws(() => tokenizer.push(sample), TypeError, `should reject ${String(sample)}`);
  }
});

// --- NFR-10: determinism -----------------------------------------------------

test('NFR-10: feeding the same samples twice yields identical output', () => {
  const path = stroke([
    { x: 12, y: 8 },
    { x: 12, y: 108 },
    { x: 112, y: 108 },
    { x: 112, y: 40 },
    { x: 30, y: 40 },
  ], 3);

  const firstRun = pushAll(createTokenizer(), path);
  const secondRun = pushAll(createTokenizer(), path);

  assert.deepEqual(secondRun, firstRun, 'per-sample emissions must match');
  assert.deepEqual(tokenizePath(path), ['D', 'R', 'U', 'L']);
  assert.deepEqual(tokenizePath(path), tokenizePath(path));
});

test('NFR-10: a reused tokenizer replays identically after reset', () => {
  const path = stroke([{ x: 0, y: 0 }, { x: 0, y: 90 }, { x: -90, y: 90 }]);
  const tokenizer = createTokenizer();

  const runs = [];
  for (let i = 0; i < 5; i += 1) {
    tokenizer.reset();
    runs.push(pushAll(tokenizer, path));
  }

  for (const run of runs) {
    assert.deepEqual(run, runs[0]);
  }
  assert.deepEqual(tokenizer.getSequence(), ['D', 'L']);
});

test('NFR-10: two tokenizers are independent', () => {
  const a = createTokenizer();
  const b = createTokenizer();

  pushAll(a, [{ x: 0, y: 0 }, { x: 0, y: 100 }]);

  assert.deepEqual(a.getSequence(), ['D']);
  assert.deepEqual(b.getSequence(), []);
});

// --- Portability: runs in Node and in the browser, no DOM --------------------

test('tokenizer.js references no DOM or browser globals', () => {
  const source = readFileSync(TOKENIZER_SOURCE, 'utf8');
  for (const forbidden of [
    'document',
    'window',
    'navigator',
    'globalThis',
    'localStorage',
    'requestAnimationFrame',
  ]) {
    assert.equal(
      new RegExp(`\\b${forbidden}\\b`).test(source),
      false,
      `tokenizer.js must not reference ${forbidden}`,
    );
  }
});

test('tokenizer.js imports nothing outside node: or relative paths', () => {
  const source = readFileSync(TOKENIZER_SOURCE, 'utf8');
  const specifiers = [...source.matchAll(/(?:^|\s)(?:from|import)\s+['"]([^'"]+)['"]/g)]
    .map((match) => match[1]);

  for (const specifier of specifiers) {
    assert.ok(
      specifier.startsWith('.') || specifier.startsWith('node:'),
      `disallowed import specifier: ${specifier}`,
    );
  }
});
