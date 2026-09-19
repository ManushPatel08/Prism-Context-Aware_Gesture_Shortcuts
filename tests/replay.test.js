/**
 * Stroke-replay harness tests — the fixture set under `node:test`, so `npm test`
 * covers exactly what `node tools/replay/replay.mjs` covers.
 *
 * VRM rows exercised through the fixtures:
 *   FR-04  100 px down + 100 px right -> D,R; a wavering 200 px down -> D.
 *   FR-05  R,L in the page context executes nothing and ends idle.
 *   FR-07  the same D stroke resolves per context: page vs link.
 *   FR-09  no command fires before the pointerup is dispatched.
 *   NFR-10 replaying the identical fixture set twice is byte-identical.
 *
 * The harness drives the real engine over a synthetic pointer-event source, so
 * these tests import no DOM and reimplement no recognition logic.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_PASSES,
  FIXTURES_DIR,
  compareFixture,
  formatReport,
  loadFixtures,
  parseFixture,
  replayFixture,
  runFixtures,
  serializeResult,
} from '../tools/replay/replay.mjs';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPLAY_SOURCE = resolve(PROJECT_ROOT, 'tools/replay/replay.mjs');

/**
 * The fixtures required by the task, each covering a distinct recognition
 * path. Loaded once at module scope so every fixture also gets its own test.
 */
const REQUIRED_FIXTURES = [
  'straight-down',
  'down-then-right',
  'wavering-down',
  'sub-threshold-nudge',
  'unmatched-right-left',
  'context-page-down',
  'context-link-down',
  'fast-sparse-down-right',
];

const fixtures = loadFixtures();

/**
 * @param {string} name the fixture name
 * @returns {Readonly<object>} that fixture
 */
function fixtureNamed(name) {
  const found = fixtures.find((fixture) => fixture.name === name);
  assert.ok(found, `fixture ${name} must exist in ${FIXTURES_DIR}`);
  return found;
}

/* ------------------------------------------------------------------ *
 * The fixture set itself
 * ------------------------------------------------------------------ */

test('every fixture in tools/replay/fixtures loads and validates', () => {
  assert.ok(fixtures.length >= REQUIRED_FIXTURES.length);
  for (const fixture of fixtures) {
    assert.equal(typeof fixture.name, 'string');
    assert.equal(typeof fixture.context, 'string');
    assert.ok(fixture.samples.length >= 2, `${fixture.name} must store a stroke`);
    assert.ok(Array.isArray(fixture.expect.tokens));
  }
});

test('the required strokes are all covered by a fixture', () => {
  const names = fixtures.map((fixture) => fixture.name);
  for (const required of REQUIRED_FIXTURES) {
    assert.ok(names.includes(required), `missing fixture: ${required}`);
  }
});

/* ------------------------------------------------------------------ *
 * Replay — one test per fixture (FR-04, FR-05, FR-07, FR-09)
 * ------------------------------------------------------------------ */

for (const fixture of fixtures) {
  test(`replay ${fixture.name} produces its expected tokens and command`, () => {
    const record = replayFixture(fixture);
    assert.deepEqual(
      compareFixture(fixture, record),
      [],
      `${fixture.name}: ${compareFixture(fixture, record).join('; ')}`,
    );
    assert.deepEqual(record.tokens, [...fixture.expect.tokens]);
    assert.equal(record.command, fixture.expect.command);
    assert.equal(record.status, fixture.expect.status);
    // FR-09: nothing ran before the button came up, and a match runs once.
    assert.equal(record.commandsWhileHeld, 0);
    assert.equal(record.commandCount, fixture.expect.status === 'exact' ? 1 : 0);
    // FR-05: the engine is idle again whatever the outcome was.
    assert.equal(record.state, 'idle');
    // FR-03: every replayed sample reached the engine as a path point.
    assert.equal(record.pathPointCount, fixture.samples.length);
  });
}

/* ------------------------------------------------------------------ *
 * FR-04 — tokenization of the scripted strokes
 * ------------------------------------------------------------------ */

test('FR-04: 100 px down then 100 px right tokenizes to exactly D,R', () => {
  const record = replayFixture(fixtureNamed('down-then-right'));
  assert.deepEqual(record.tokens, ['D', 'R']);
});

test('FR-04: a wavering 200 px downward stroke tokenizes to exactly D', () => {
  const record = replayFixture(fixtureNamed('wavering-down'));
  assert.deepEqual(record.tokens, ['D']);
  assert.ok(record.maxDistancePx >= 200, 'the stroke must really travel 200 px');
});

test('FR-01/FR-04: a sub-threshold nudge never arms and emits no token', () => {
  const record = replayFixture(fixtureNamed('sub-threshold-nudge'));
  assert.equal(record.armed, false);
  assert.deepEqual(record.tokens, []);
  assert.equal(record.executed, false);
});

test('FR-04: a fast stroke with only four samples still yields D,R', () => {
  const fixture = fixtureNamed('fast-sparse-down-right');
  assert.equal(fixture.samples.length, 4);
  const record = replayFixture(fixture);
  assert.deepEqual(record.tokens, ['D', 'R']);
  assert.equal(record.command, 'close-tab');
});

/* ------------------------------------------------------------------ *
 * FR-05 — an unmatched release executes nothing
 * ------------------------------------------------------------------ */

test('FR-05: R,L in the page context executes nothing and returns to idle', () => {
  const record = replayFixture(fixtureNamed('unmatched-right-left'));
  assert.deepEqual(record.tokens, ['R', 'L']);
  assert.equal(record.status, 'none');
  assert.equal(record.command, null);
  assert.equal(record.executed, false);
  assert.equal(record.commandCount, 0);
  assert.equal(record.state, 'idle');
});

/* ------------------------------------------------------------------ *
 * FR-07 — per-context tries
 * ------------------------------------------------------------------ */

test('FR-07: the same D stroke resolves differently under page and link', () => {
  const page = fixtureNamed('context-page-down');
  const link = fixtureNamed('context-link-down');

  // Identical samples: only the context can explain a different command.
  assert.deepEqual([...page.samples], [...link.samples]);

  const pageRecord = replayFixture(page);
  const linkRecord = replayFixture(link);
  assert.deepEqual(pageRecord.tokens, ['D']);
  assert.deepEqual(linkRecord.tokens, ['D']);
  assert.equal(pageRecord.command, 'scroll-to-bottom');
  assert.equal(linkRecord.command, 'open-in-background-tab');
});

/* ------------------------------------------------------------------ *
 * FR-09 — commit on release, never while held
 * ------------------------------------------------------------------ */

test('FR-09: no fixture executes a command while the button is held', () => {
  for (const fixture of fixtures) {
    const record = replayFixture(fixture);
    assert.equal(record.commandsWhileHeld, 0, `${fixture.name} executed while held`);
  }
});

/* ------------------------------------------------------------------ *
 * NFR-10 — determinism
 * ------------------------------------------------------------------ */

test('NFR-10: replaying the identical fixture set twice is byte-identical', () => {
  const first = runFixtures(fixtures);
  const second = runFixtures(fixtures);

  assert.equal(first.ok, true, formatReport(first));
  assert.equal(first.diverged, 0);
  assert.equal(second.diverged, 0);
  assert.equal(formatReport(first), formatReport(second));

  for (let index = 0; index < first.rows.length; index += 1) {
    assert.equal(first.rows[index].serialized[0], second.rows[index].serialized[0]);
  }
});

test('NFR-10: every pass of a fixture serialises identically', () => {
  const run = runFixtures(fixtures);
  assert.equal(run.passes, DEFAULT_PASSES);
  for (const row of run.rows) {
    assert.equal(row.records.length, DEFAULT_PASSES);
    assert.ok(row.deterministic, `${row.name} diverged between passes`);
    for (const serialized of row.serialized) {
      assert.equal(serialized, serializeResult(row.records[0]));
    }
  }
});

test('the run summary reports every fixture as passing', () => {
  const run = runFixtures(fixtures);
  assert.equal(run.total, fixtures.length);
  assert.equal(run.passed, fixtures.length);
  assert.equal(run.failed, 0);
  assert.ok(formatReport(run).endsWith('replay: OK\n'));
});

/* ------------------------------------------------------------------ *
 * The harness itself: it must be able to fail
 * ------------------------------------------------------------------ */

test('a fixture with the wrong expectation is reported as a mismatch', () => {
  const source = fixtureNamed('straight-down');
  const broken = parseFixture(
    {
      name: source.name,
      context: source.context,
      samples: source.samples.map((sample) => ({ ...sample })),
      expect: { tokens: ['U'], command: 'new-tab', status: 'exact' },
    },
    '<mutated straight-down>',
  );

  const record = replayFixture(broken);
  const mismatches = compareFixture(broken, record);
  assert.ok(mismatches.length >= 2, 'wrong tokens and wrong command must both be reported');
  assert.match(mismatches.join('\n'), /tokens: expected U, got D/);

  const run = runFixtures([broken]);
  assert.equal(run.ok, false);
  assert.equal(run.failed, 1);
  const report = formatReport(run);
  assert.match(report, /^FAIL/m);
  assert.ok(report.endsWith('replay: FAIL\n'));
});

test('parseFixture rejects malformed fixtures', () => {
  const valid = {
    name: 'probe',
    context: 'page',
    samples: [
      { x: 0, y: 0 },
      { x: 0, y: 100 },
    ],
    expect: { tokens: ['D'], command: 'scroll-to-bottom', status: 'exact' },
  };
  assert.doesNotThrow(() => parseFixture(valid));

  assert.throws(() => parseFixture(null), TypeError);
  assert.throws(() => parseFixture({ ...valid, name: '' }), TypeError);
  assert.throws(() => parseFixture({ ...valid, context: 42 }), TypeError);
  assert.throws(() => parseFixture({ ...valid, samples: [{ x: 0, y: 0 }] }), TypeError);
  assert.throws(() => parseFixture({ ...valid, samples: [{ x: 0 }, { x: 1, y: 1 }] }), TypeError);
  assert.throws(
    () => parseFixture({ ...valid, expect: { ...valid.expect, status: 'maybe' } }),
    TypeError,
  );
  // FR-05: a non-exact outcome may never name a command.
  assert.throws(
    () => parseFixture({ ...valid, expect: { tokens: [], command: 'close-tab', status: 'none' } }),
    TypeError,
  );
  assert.throws(
    () => parseFixture({ ...valid, expect: { tokens: ['D'], command: null, status: 'exact' } }),
    TypeError,
  );
});

test('the harness replays through the real engine modules', () => {
  const source = readFileSync(REPLAY_SOURCE, 'utf8');
  assert.match(source, /from '\.\.\/\.\.\/src\/engine\/engine\.js'/);
  assert.match(source, /from '\.\.\/\.\.\/src\/engine\/trie\.js'/);
  // No DOM global: the engine's surface arrives by injection.
  assert.equal(/\b(?:window|document|navigator|screen)\s*\./.test(source), false);
});
