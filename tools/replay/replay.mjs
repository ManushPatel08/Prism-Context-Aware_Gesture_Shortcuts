#!/usr/bin/env node
/**
 * PRISM stroke-replay harness — Phase 2 regression instrument (PLAN §Phase 2,
 * "unit tests + stroke-replay harness"), extended in Phase 4 to carry NFR-10's
 * 200-recognition corpus and its log audit (P4-T6).
 *
 * Replays scripted and recorded strokes through the *real* engine, headlessly:
 * every fixture is a stored sample list plus the context it was drawn in and
 * the token sequence and command it must produce. The harness imports
 * `src/engine/engine.js` and drives it through a synthetic pointer-event
 * source, so recognition is exercised end to end — trigger gate (FR-01),
 * sample capture (FR-03), tokenizer (FR-04), per-context trie (FR-07),
 * commit-on-release (FR-09) and unmatched release (FR-05). Nothing about
 * tokenizing or trie walking is reimplemented here; this file only feeds
 * samples in and reads results out.
 *
 * WHICH VOCABULARY. Strokes are matched against the 16-cell study vocabulary
 * (FR-08) — `VOCABULARY` is plain data from `src/testbed/commands.js`, loaded
 * into the engine's own `createGestureTrie`. The Phase 2 fixtures keep passing
 * unchanged because the Phase 2 vocabulary is a subset of it (page D, D,R, U,R
 * and link D map to the same commands in both).
 *
 * PROVENANCE (NFR-10, P4-T6). Every fixture declares where its samples came
 * from, so the corpus can never quietly claim human data it does not have:
 *   `real`                    a human stroke, verbatim, in the context it was
 *                             drawn in — `source` names the session export and
 *                             trial it was copied from.
 *   `real-recontextualised`   the same human samples, replayed under one of the
 *                             other three contexts (FR-07). `samplesFrom` makes
 *                             the sample list identical *by construction*.
 *   `synthetic`               scripted coordinates. The default, so an
 *                             undeclared fixture can only understate the real
 *                             share, never overstate it.
 *
 * DETERMINISM (NFR-10). Every fixture is replayed `DEFAULT_PASSES` times on a
 * fresh engine and the canonical serialisation of each pass must be
 * byte-identical. The clock is an injected counter and the report carries no
 * wall-clock time, no durations and no absolute paths, so two runs of
 * `node tools/replay/replay.mjs` also print byte-identical output.
 *
 * AUDIT (NFR-10, second half). `--audit` checks exported session files for
 * incomplete trial records, using `validateTrialRecord` from the logger — the
 * same predicate the testbed writes records with (FR-17, DECISIONS Q3). It
 * names the record and the field when something is missing; it does not invent
 * a second definition of "complete".
 *
 * NO DOM. The engine takes its DOM surface by injection and its context as a
 * value; this harness supplies a synthetic target and passes the fixture's
 * context in. No browser global is touched, so the harness runs under plain
 * Node (CONTEXT: engine code must run in Node and in a browser).
 *
 * Usage:
 *   node tools/replay/replay.mjs              run every fixture, print the table
 *   node tools/replay/replay.mjs --summary    totals and failures only
 *   node tools/replay/replay.mjs --audit [f]  audit session exports for
 *                                             incomplete trial records
 *   node tools/replay/replay.mjs --help       usage
 *
 * The exit code is 0 only when every fixture matches its expectations and
 * every pass agrees. See tools/replay/README.md for the fixture format and
 * tools/replay/fixtures/README.md for what the corpus is made of.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createEngine } from '../../src/engine/engine.js';
import { DEFAULT_TOKEN_THRESHOLD_PX } from '../../src/engine/tokenizer.js';
import { createGestureTrie } from '../../src/engine/trie.js';
import {
  DEFAULT_MOVE_THRESHOLD_PX,
  SECONDARY_BUTTON,
  STATE_IDLE,
} from '../../src/engine/trigger-controller.js';
import { VOCABULARY } from '../../src/testbed/commands.js';
import { parseSessionExport } from '../../src/testbed/export.js';
import {
  ALWAYS_POPULATED_FIELDS,
  CONDITIONAL_TRIAL_FIELD,
  TRIAL_FIELDS,
  validateTrialRecord,
} from '../../src/testbed/logger.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Absolute path of the fixture directory. */
export const FIXTURES_DIR = resolve(HERE, 'fixtures');

/** Absolute path of the copied operator session exports audited by `--audit`. */
export const SESSIONS_DIR = resolve(FIXTURES_DIR, 'sessions');

/** Absolute path of the project root, used only to print relative origins. */
export const PROJECT_ROOT = resolve(HERE, '..', '..');

/** How many times each fixture is replayed to prove determinism (NFR-10). */
export const DEFAULT_PASSES = 2;

/** The outcomes a fixture may expect: the trie statuses plus `unarmed`. */
export const EXPECTED_STATUSES = Object.freeze(['exact', 'prefix', 'none', 'unarmed']);

/** A human stroke, verbatim, in the context it was drawn in. */
export const PROVENANCE_REAL = 'real';

/** The same human samples, replayed under one of the other contexts (FR-07). */
export const PROVENANCE_RECONTEXTUALISED = 'real-recontextualised';

/** Scripted coordinates. The default: it can only understate the real share. */
export const PROVENANCE_SYNTHETIC = 'synthetic';

/** @type {ReadonlyArray<string>} the provenances a fixture may declare */
export const PROVENANCES = Object.freeze([
  PROVENANCE_REAL,
  PROVENANCE_RECONTEXTUALISED,
  PROVENANCE_SYNTHETIC,
]);

/** Pointer id carried by every synthetic event. */
const POINTER_ID = 1;

/** `PointerEvent.button` on a pointermove: no button changed state. */
const NO_BUTTON = -1;

/** `PointerEvent.buttons` while the secondary button is held. */
const SECONDARY_HELD = 2;

/* ------------------------------------------------------------------ *
 * Fixture loading and validation
 * ------------------------------------------------------------------ */

/**
 * @param {string} absolutePath a path inside the project
 * @returns {string} that path relative to the project root, with / separators
 */
function projectPath(absolutePath) {
  return relative(PROJECT_ROOT, absolutePath).split(sep).join('/');
}

/**
 * Validate one fixture object and return a frozen, defensive copy.
 *
 * Validation is strict on purpose: a fixture is a regression baseline, so a
 * typo must fail loudly at load time rather than quietly change what is being
 * asserted.
 *
 * @param {unknown} source the parsed JSON
 * @param {string} [origin] where it came from, used in error messages
 * @returns {Readonly<object>} the validated fixture
 * @throws {TypeError} on any malformed field
 */
export function parseFixture(source, origin = '<inline>') {
  const fail = (message) => {
    throw new TypeError(`${origin}: ${message}`);
  };

  if (source === null || typeof source !== 'object' || Array.isArray(source)) {
    fail('fixture must be a JSON object');
  }

  const {
    name,
    description = '',
    requirements = [],
    provenance = PROVENANCE_SYNTHETIC,
    source: sourceRef = null,
    samplesFrom = null,
    context,
    samples,
    expect,
  } = source;

  if (typeof name !== 'string' || name.length === 0) fail('name must be a non-empty string');
  if (typeof description !== 'string') fail('description must be a string');
  if (
    !Array.isArray(requirements) ||
    requirements.some((id) => typeof id !== 'string' || id.length === 0)
  ) {
    fail('requirements must be an array of requirement ids');
  }
  if (!PROVENANCES.includes(provenance)) {
    fail(`provenance must be one of ${PROVENANCES.join(', ')}`);
  }
  // A fixture may only claim human samples if it says where they came from.
  if (sourceRef !== null && (typeof sourceRef !== 'string' || sourceRef.length === 0)) {
    fail('source must be a non-empty string naming the session export and trial');
  }
  if (provenance !== PROVENANCE_SYNTHETIC && sourceRef === null) {
    fail(`provenance "${provenance}" requires a source naming the human stroke`);
  }
  if (samplesFrom !== null && (typeof samplesFrom !== 'string' || samplesFrom.length === 0)) {
    fail('samplesFrom must be the name of the fixture the samples are taken from');
  }
  if (typeof context !== 'string' || context.length === 0) {
    fail('context must be a non-empty string');
  }
  if (!Array.isArray(samples) || samples.length < 2) {
    fail('samples must hold at least a press point and a release point');
  }

  const path = samples.map((sample, index) => {
    if (sample === null || typeof sample !== 'object' || Array.isArray(sample)) {
      fail(`samples[${index}] must be an object with x and y`);
    }
    const { x, y, t } = sample;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      fail(`samples[${index}] x and y must be finite numbers`);
    }
    if (t !== undefined && !Number.isFinite(t)) {
      fail(`samples[${index}] t must be a finite number when present`);
    }
    return t === undefined ? { x, y } : { x, y, t };
  });

  if (expect === null || typeof expect !== 'object' || Array.isArray(expect)) {
    fail('expect must be an object');
  }
  const { tokens, command, status, executed, armed } = expect;
  if (
    !Array.isArray(tokens) ||
    tokens.some((token) => typeof token !== 'string' || token.length === 0)
  ) {
    fail('expect.tokens must be an array of non-empty token strings');
  }
  if (command !== null && (typeof command !== 'string' || command.length === 0)) {
    fail('expect.command must be a command name or null');
  }
  if (!EXPECTED_STATUSES.includes(status)) {
    fail(`expect.status must be one of ${EXPECTED_STATUSES.join(', ')}`);
  }
  if (executed !== undefined && typeof executed !== 'boolean') {
    fail('expect.executed must be a boolean when present');
  }
  if (armed !== undefined && typeof armed !== 'boolean') {
    fail('expect.armed must be a boolean when present');
  }
  // FR-05: only an exact match may name a command; a prefix, an off-trie
  // sequence and an unarmed press all execute nothing.
  if (status === 'exact' && command === null) fail('expect.status "exact" requires a command');
  if (status !== 'exact' && command !== null) {
    fail(`expect.status "${status}" must have command null`);
  }

  return Object.freeze({
    name,
    description,
    requirements: Object.freeze([...requirements]),
    provenance,
    source: sourceRef,
    samplesFrom,
    context,
    origin,
    samples: Object.freeze(path),
    expect: Object.freeze({
      tokens: Object.freeze([...tokens]),
      command,
      status,
      executed: executed === undefined ? status === 'exact' : executed,
      armed: armed === undefined ? status !== 'unarmed' : armed,
    }),
  });
}

/**
 * Load every `*.json` fixture in `dir`, sorted by file name so the run order —
 * and therefore the printed table — is deterministic (NFR-10). Subdirectories
 * are not fixtures: `fixtures/sessions/` holds the audited session exports.
 *
 * A fixture that carries `samplesFrom` instead of `samples` borrows the sample
 * list of the fixture it names. That is how a recorded human stroke is replayed
 * under a second context (FR-07) without storing the path twice: the two
 * sample lists are then identical *by construction*, not by careful copying.
 *
 * @param {string} [dir=FIXTURES_DIR] the fixture directory
 * @returns {Readonly<object>[]} the validated fixtures
 * @throws {Error} when the directory holds no fixture or one is malformed
 */
export function loadFixtures(dir = FIXTURES_DIR) {
  const files = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort();
  if (files.length === 0) {
    throw new Error(`replay: no .json fixtures found in ${projectPath(dir)}`);
  }

  /** @type {Map<string, {origin: string, parsed: object}>} raw JSON by fixture name */
  const raw = new Map();
  for (const file of files) {
    const full = join(dir, file);
    const origin = projectPath(full);
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(full, 'utf8'));
    } catch (error) {
      throw new SyntaxError(`${origin}: invalid JSON - ${error.message}`);
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new TypeError(`${origin}: fixture must be a JSON object`);
    }
    if (parsed.name !== basename(file, '.json')) {
      throw new TypeError(`${origin}: name "${String(parsed.name)}" must match the file name`);
    }
    raw.set(basename(file, '.json'), { origin, parsed });
  }

  return files.map((file) => {
    const { origin, parsed } = raw.get(basename(file, '.json'));
    let source = parsed;
    if (typeof parsed.samplesFrom === 'string' && parsed.samplesFrom.length > 0) {
      if (parsed.samples !== undefined) {
        throw new TypeError(`${origin}: a fixture declares samples or samplesFrom, never both`);
      }
      const borrowed = raw.get(parsed.samplesFrom);
      if (borrowed === undefined) {
        throw new TypeError(`${origin}: samplesFrom "${parsed.samplesFrom}" is not a fixture here`);
      }
      if (!Array.isArray(borrowed.parsed.samples)) {
        throw new TypeError(
          `${origin}: samplesFrom "${parsed.samplesFrom}" carries no samples of its own`,
        );
      }
      source = { ...parsed, samples: borrowed.parsed.samples };
    }
    return parseFixture(source, origin);
  });
}

/* ------------------------------------------------------------------ *
 * Synthetic DOM surface — the only thing the engine sees
 * ------------------------------------------------------------------ */

/**
 * A minimal EventTarget stand-in. The engine takes its DOM surface by
 * injection, so this object is the whole browser as far as it is concerned.
 *
 * @returns {object} the synthetic target
 */
function createSyntheticTarget() {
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
 * Build a synthetic PointerEvent-alike for one stored sample.
 *
 * `getCoalescedEvents()` reports the move's own point, and an empty list for
 * pointerdown / pointerup exactly as browsers do — so one stored sample is one
 * captured path point and FR-03's count equality stays checkable.
 *
 * @param {string} type event type
 * @param {{x: number, y: number, t?: number}} sample the stored sample
 * @param {{button: number, buttons: number}} buttonState press / hold / release
 * @returns {object} the synthetic event
 */
function pointerEvent(type, sample, buttonState) {
  const point = { clientX: sample.x, clientY: sample.y };
  if (Number.isFinite(sample.t)) point.timeStamp = sample.t;
  const coalesced = type === 'pointermove' ? [point] : [];

  const event = {
    type,
    pointerId: POINTER_ID,
    pointerType: 'mouse',
    button: buttonState.button,
    buttons: buttonState.buttons,
    clientX: sample.x,
    clientY: sample.y,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
    getCoalescedEvents: () => coalesced,
  };
  if (Number.isFinite(sample.t)) event.timeStamp = sample.t;
  return event;
}

/* ------------------------------------------------------------------ *
 * Replay
 * ------------------------------------------------------------------ */

/**
 * @param {number} value a distance in px
 * @returns {number} the value rounded to 2 dp, so the report never prints a
 *   long float tail; the rounding is exact and identical on every run
 */
function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * A fresh set of per-context tries carrying the 16-cell study vocabulary
 * (FR-08). The mapping is data (`VOCABULARY`, `src/testbed/commands.js`) and
 * the trie is the engine's (`createGestureTrie`); neither is reimplemented
 * here. Fresh per replay, so no fixture can leave state behind (NFR-10).
 *
 * @returns {ReturnType<typeof createGestureTrie>} the trie set
 */
export function createStudyTrie() {
  return createGestureTrie(VOCABULARY);
}

/**
 * Replay one fixture through a fresh engine and report what happened.
 *
 * The first stored sample is the `pointerdown`, the last is the `pointerup`,
 * and everything between is a `pointermove` — the same shape a browser
 * produces. The context is handed to the engine as a value (contexts are
 * supplied here, never resolved from the DOM — that is FR-06, in the page).
 *
 * **Every stroke is replayed as if it was released.** A recorded stroke the
 * browser abandoned — a `pointercancel`, a lost button, a window that lost
 * focus — ends here in a `pointerup`, because a session export records the
 * path but not how the press ended. Fixtures built from such a trial say so in
 * their description.
 *
 * @param {Readonly<object>} fixture a fixture from `parseFixture`
 * @param {{ trie?: object }} [options]
 * @param {object} [options.trie] the per-context tries to match against;
 *   defaults to a fresh study vocabulary
 * @returns {object} the canonical result record
 */
export function replayFixture(fixture, options = {}) {
  const { trie = createStudyTrie() } = options;

  const target = createSyntheticTarget();
  const menuTarget = createSyntheticTarget();
  /** @type {string[]} */
  const emittedTokens = [];
  /** @type {unknown[]} */
  const commands = [];
  let clock = 0;
  let releaseDispatched = false;
  let commandsWhileHeld = 0;

  const engine = createEngine({
    target,
    contextMenuTarget: menuTarget,
    trie,
    context: fixture.context,
    // Injected counter clock: nothing here reads a wall clock (NFR-10).
    now: () => {
      clock += 1;
      return clock;
    },
    onToken: ({ token }) => emittedTokens.push(token),
    onCommand: ({ command }) => {
      commands.push(command);
      // FR-09: anything that fires before the pointerup is dispatched ran
      // while the button was still held.
      if (!releaseDispatched) commandsWhileHeld += 1;
    },
  });
  engine.attach();

  const { samples } = fixture;
  const last = samples.length - 1;

  target.dispatch(
    'pointerdown',
    pointerEvent('pointerdown', samples[0], {
      button: SECONDARY_BUTTON,
      buttons: SECONDARY_HELD,
    }),
  );
  for (let index = 1; index < last; index += 1) {
    target.dispatch(
      'pointermove',
      pointerEvent('pointermove', samples[index], {
        button: NO_BUTTON,
        buttons: SECONDARY_HELD,
      }),
    );
  }

  releaseDispatched = true;
  target.dispatch(
    'pointerup',
    pointerEvent('pointerup', samples[last], { button: SECONDARY_BUTTON, buttons: 0 }),
  );

  const result = engine.getLastResult();
  const release = engine.getLastLogEntry('release');
  const record = {
    name: fixture.name,
    context: fixture.context,
    status: result === null ? 'no-release' : result.status,
    tokens: result === null ? [] : [...result.tokens],
    emittedTokens: [...emittedTokens],
    command: result === null || result.command === undefined ? null : result.command,
    executed: result === null ? false : result.executed,
    error: result === null ? null : result.error,
    armed: release === null ? false : release.armed === true,
    commandCount: commands.length,
    commandsWhileHeld,
    sampleCount: samples.length,
    pathPointCount: engine.getSampleCount(),
    maxDistancePx: round2(engine.getMaxDistancePx()),
    state: engine.getState(),
  };

  engine.detach();
  return record;
}

/**
 * Canonical serialisation of a result record — the string two passes must
 * match byte for byte (NFR-10). Key order is fixed by `replayFixture`.
 *
 * @param {object} record a result record
 * @returns {string} the canonical JSON
 */
export function serializeResult(record) {
  return JSON.stringify(record);
}

/**
 * @param {ReadonlyArray<string>} tokens a token sequence
 * @returns {string} the tokens for display, or `-` when empty
 */
function tokenText(tokens) {
  return tokens.length === 0 ? '-' : tokens.join(',');
}

/**
 * Compare a replay result with the fixture's expectations, and with the
 * invariants that must hold for *every* stroke.
 *
 * @param {Readonly<object>} fixture the fixture replayed
 * @param {object} record the result of `replayFixture`
 * @returns {string[]} one line per mismatch; empty means pass
 */
export function compareFixture(fixture, record) {
  const { expect } = fixture;
  const mismatches = [];
  const note = (message) => mismatches.push(message);

  // FR-04: the token sequence is the recognition result under test.
  if (tokenText(record.tokens) !== tokenText(expect.tokens)) {
    note(`tokens: expected ${tokenText(expect.tokens)}, got ${tokenText(record.tokens)}`);
  }
  // FR-05 / FR-07: the command the active context's trie resolved to.
  if (record.command !== expect.command) {
    note(`command: expected ${String(expect.command)}, got ${String(record.command)}`);
  }
  if (record.status !== expect.status) {
    note(`status: expected ${expect.status}, got ${record.status}`);
  }
  if (record.executed !== expect.executed) {
    note(`executed: expected ${expect.executed}, got ${record.executed}`);
  }
  // FR-01: whether the press crossed the arming gate at all.
  if (record.armed !== expect.armed) {
    note(`armed: expected ${expect.armed}, got ${record.armed}`);
  }
  if (record.error !== null) {
    note(`command handler failed: ${record.error}`);
  }

  // Invariants checked on every fixture, not only the ones that name them.
  if (record.commandsWhileHeld !== 0) {
    note(`FR-09: ${record.commandsWhileHeld} command(s) executed while the button was held`);
  }
  if (record.commandCount > 1) {
    note(`FR-09: ${record.commandCount} commands executed for one release`);
  }
  if (record.state !== STATE_IDLE) {
    note(`FR-05: engine did not return to idle (state ${record.state})`);
  }
  if (record.pathPointCount !== record.sampleCount) {
    note(
      `FR-03: ${record.sampleCount} samples replayed but ${record.pathPointCount} path points captured`,
    );
  }
  if (tokenText(record.emittedTokens) !== tokenText(record.tokens)) {
    note(
      `onToken stream ${tokenText(record.emittedTokens)} differs from committed sequence ${tokenText(record.tokens)}`,
    );
  }

  return mismatches;
}

/**
 * Replay one fixture `passes` times and compare every pass with the first.
 *
 * @param {Readonly<object>} fixture the fixture to run
 * @param {{ passes?: number }} [options]
 * @param {number} [options.passes=DEFAULT_PASSES] replays per fixture
 * @returns {object} the row: records, mismatches, divergences, pass flag
 */
export function runFixture(fixture, options = {}) {
  const { passes = DEFAULT_PASSES } = options;
  if (!Number.isInteger(passes) || passes < 1) {
    throw new TypeError(`runFixture: passes must be a positive integer, got ${String(passes)}`);
  }

  /** @type {object[]} */
  const records = [];
  /** @type {string[]} */
  const serialized = [];
  for (let pass = 0; pass < passes; pass += 1) {
    const record = replayFixture(fixture);
    records.push(record);
    serialized.push(serializeResult(record));
  }

  const divergences = [];
  for (let pass = 1; pass < serialized.length; pass += 1) {
    if (serialized[pass] !== serialized[0]) {
      divergences.push(`NFR-10: pass ${pass + 1} differs from pass 1`);
    }
  }

  const mismatches = compareFixture(fixture, records[0]);
  return {
    name: fixture.name,
    fixture,
    record: records[0],
    records,
    serialized,
    mismatches,
    divergences,
    deterministic: divergences.length === 0,
    ok: mismatches.length === 0 && divergences.length === 0,
  };
}

/**
 * Replay a whole fixture set.
 *
 * @param {ReadonlyArray<Readonly<object>>} fixtures the fixtures to run
 * @param {{ passes?: number }} [options] same options as `runFixture`
 * @returns {object} the rows plus the run totals
 */
export function runFixtures(fixtures, options = {}) {
  const rows = fixtures.map((fixture) => runFixture(fixture, options));
  /** @type {Record<string, number>} how many recognitions came from where */
  const byProvenance = {};
  for (const provenance of PROVENANCES) {
    byProvenance[provenance] = rows.filter(
      (row) => row.fixture.provenance === provenance,
    ).length;
  }
  return {
    rows,
    total: rows.length,
    passed: rows.filter((row) => row.ok).length,
    failed: rows.filter((row) => row.mismatches.length > 0).length,
    diverged: rows.filter((row) => !row.deterministic).length,
    byProvenance,
    passes: options.passes ?? DEFAULT_PASSES,
    ok: rows.every((row) => row.ok),
  };
}

/* ------------------------------------------------------------------ *
 * Report
 * ------------------------------------------------------------------ */

/**
 * @param {string} value the cell text
 * @param {number} width the column width
 * @returns {string} the cell padded to `width`
 */
function pad(value, width) {
  return value.length >= width ? value : value + ' '.repeat(width - value.length);
}

/**
 * Render the pass/fail table plus the detail of every failure.
 *
 * Nothing time-dependent or path-dependent is printed, so two runs over the
 * same fixture set produce byte-identical output (NFR-10).
 *
 * @param {object} run the result of `runFixtures`
 * @param {{ table?: boolean }} [options]
 * @param {boolean} [options.table=true] print the per-fixture table; `false`
 *   prints the header, any failures and the totals only (`--summary`)
 * @returns {string} the report, newline-terminated
 */
export function formatReport(run, options = {}) {
  const { table = true } = options === null || typeof options !== 'object' ? {} : options;
  const header = ['RESULT', 'FIXTURE', 'CONTEXT', 'TOKENS', 'COMMAND', 'STATUS', 'REPLAY'];
  const body = run.rows.map((row) => [
    row.ok ? 'PASS' : 'FAIL',
    row.name,
    row.record.context,
    tokenText(row.record.tokens),
    row.record.command === null ? '-' : String(row.record.command),
    row.record.status,
    row.deterministic ? `${run.passes}x same` : 'DIVERGED',
  ]);

  const widths = header.map((cell, column) =>
    body.reduce((width, cells) => Math.max(width, cells[column].length), cell.length),
  );
  const line = (cells) =>
    cells
      .map((cell, column) => (column === cells.length - 1 ? cell : pad(cell, widths[column])))
      .join('  ')
      .trimEnd();

  const lines = [
    `PRISM stroke replay - ${run.total} fixtures - token threshold ${DEFAULT_TOKEN_THRESHOLD_PX} px - arm gate ${DEFAULT_MOVE_THRESHOLD_PX} px - ${run.passes} passes each`,
    '',
    ...(table ? [line(header), ...body.map(line), ''] : []),
  ];

  const broken = run.rows.filter((row) => !row.ok);
  if (broken.length > 0) {
    lines.push('FAILURES');
    for (const row of broken) {
      lines.push(`  ${row.name}  (${row.fixture.origin})`);
      for (const message of [...row.mismatches, ...row.divergences]) {
        lines.push(`    ${message}`);
      }
    }
    lines.push('');
  }

  const provenance = PROVENANCES.map(
    (kind) => `${run.byProvenance?.[kind] ?? 0} ${kind}`,
  ).join(' - ');
  lines.push(`replay: provenance - ${provenance}`);
  lines.push(
    `replay: ${run.total} fixtures - ${run.passed} passed - ${run.failed} failed - ${run.diverged} diverged`,
  );
  lines.push(run.ok ? 'replay: OK' : 'replay: FAIL');
  return `${lines.join('\n')}\n`;
}

/* ------------------------------------------------------------------ *
 * Session audit — NFR-10's second half, "0 incomplete trial records"
 * ------------------------------------------------------------------ */

/**
 * How far `releaseAt - captureStartAt` may exceed the stroke's own sample span
 * before the record is flagged as written later than the stroke ended. Only an
 * advisory: a late record is still a complete record.
 */
export const LATE_RECORD_MARGIN_MS = 1000;

/**
 * Audit one parsed session export for incomplete trial records.
 *
 * Completeness is `validateTrialRecord` from `src/testbed/logger.js` — the
 * testbed's own definition (FR-17: 13 values, 12 always populated, `guideOnsetAt`
 * the only conditional one; DECISIONS Q3: `[]` and `false` are values). This
 * function adds no second definition; it only counts and names.
 *
 * @param {object} parsed a `parseSessionExport` result
 * @param {string} [origin] where it came from, for the report
 * @returns {object} the audit record
 */
export function auditSession(parsed, origin = '<inline>') {
  if (parsed === null || typeof parsed !== 'object') {
    throw new TypeError(`${origin}: audit expects a parsed session export`);
  }
  const trials = Array.isArray(parsed.trials) ? parsed.trials : [];
  const questionnaires = Array.isArray(parsed.questionnaires) ? parsed.questionnaires : [];
  const declaredFields = Array.isArray(parsed.trialFields) ? parsed.trialFields : [];

  /** @type {object[]} one entry per record that fails FR-17 */
  const incomplete = [];
  /** @type {string[]} observations that are not completeness failures */
  const notes = [];
  let conditionalEmpty = 0;
  let practice = 0;
  let test = 0;

  trials.forEach((record, index) => {
    const source = record !== null && typeof record === 'object' ? record : {};
    const label = Number.isInteger(source.trialNumber)
      ? `trial ${source.trialNumber}`
      : `trials[${index}]`;
    const verdict = validateTrialRecord(record);
    if (!verdict.valid) {
      incomplete.push({
        label,
        absent: [...verdict.absent],
        empty: [...verdict.missing],
        unknown: [...verdict.unknown],
      });
    }
    if (source[CONDITIONAL_TRIAL_FIELD] === null || source[CONDITIONAL_TRIAL_FIELD] === undefined) {
      conditionalEmpty += 1;
    }
    if (source.phase === 'practice') practice += 1;
    else if (source.phase === 'test') test += 1;

    // Advisory: a record written when an abandonment was reconciled carries a
    // `releaseAt` that is the *next* press, not this stroke's release.
    const path = Array.isArray(source.strokePath) ? source.strokePath : [];
    const stamps = path
      .map((point) => (point === null || typeof point !== 'object' ? null : point.t))
      .filter((value) => Number.isFinite(value));
    if (
      stamps.length >= 2 &&
      Number.isFinite(source.releaseAt) &&
      Number.isFinite(source.captureStartAt)
    ) {
      const span = stamps[stamps.length - 1] - stamps[0];
      const logged = source.releaseAt - source.captureStartAt;
      if (logged - span > LATE_RECORD_MARGIN_MS) {
        notes.push(
          `${label}: releaseAt - captureStartAt is ${Math.round(logged)} ms but the stroke's own ` +
            `samples span ${Math.round(span)} ms - complete, yet the record was written when the ` +
            'stroke was reconciled, not when a button came up',
        );
      }
    }
  });

  const fieldDrift = declaredFields.length > 0 && declaredFields.join(',') !== TRIAL_FIELDS.join(',');

  return Object.freeze({
    origin,
    schema: typeof parsed.schema === 'string' ? parsed.schema : null,
    schemaVersion: Number.isFinite(parsed.schemaVersion) ? parsed.schemaVersion : null,
    participant:
      parsed.session !== null && typeof parsed.session === 'object'
        ? (parsed.session.participantLabel ?? null)
        : null,
    consentAffirmed:
      parsed.session !== null &&
      typeof parsed.session === 'object' &&
      parsed.session.consent !== null &&
      typeof parsed.session.consent === 'object'
        ? parsed.session.consent.affirmed === true
        : null,
    trialCount: trials.length,
    practice,
    test,
    questionnaireCount: questionnaires.length,
    declaredFields: Object.freeze([...declaredFields]),
    fieldDrift,
    conditionalEmpty,
    incomplete: Object.freeze(incomplete),
    notes: Object.freeze(notes),
    ok: incomplete.length === 0 && !fieldDrift,
  });
}

/**
 * Render one or more session audits.
 *
 * @param {ReadonlyArray<object>} audits results of `auditSession`
 * @returns {string} the report, newline-terminated
 */
export function formatAudit(audits) {
  const lines = ['PRISM session audit - NFR-10: 0 incomplete trial records', ''];
  let trialTotal = 0;
  let incompleteTotal = 0;

  for (const audit of audits) {
    trialTotal += audit.trialCount;
    incompleteTotal += audit.incomplete.length;
    lines.push(`SESSION  ${audit.origin}`);
    lines.push(`  schema             ${audit.schema} v${audit.schemaVersion}`);
    lines.push(`  participant        ${audit.participant}`);
    lines.push(`  consent affirmed   ${audit.consentAffirmed}`);
    lines.push(
      `  trial records      ${audit.trialCount} (${audit.practice} practice, ${audit.test} test)`,
    );
    lines.push(`  questionnaires     ${audit.questionnaireCount}`);
    lines.push(
      `  record fields      ${audit.declaredFields.length} declared, ` +
        `${TRIAL_FIELDS.length} required (${ALWAYS_POPULATED_FIELDS.length} always populated, ` +
        `${CONDITIONAL_TRIAL_FIELD} conditional)`,
    );
    if (audit.fieldDrift) {
      lines.push(`  FIELD DRIFT        declared: ${audit.declaredFields.join(', ')}`);
    }
    lines.push(
      `  ${CONDITIONAL_TRIAL_FIELD} null  ${audit.conditionalEmpty} of ${audit.trialCount} ` +
        '(allowed: the one conditional value)',
    );
    lines.push(`  INCOMPLETE         ${audit.incomplete.length}`);
    for (const record of audit.incomplete) {
      const detail = [
        record.absent.length > 0 ? `absent: ${record.absent.join(', ')}` : '',
        record.empty.length > 0 ? `empty: ${record.empty.join(', ')}` : '',
        record.unknown.length > 0 ? `unexpected: ${record.unknown.join(', ')}` : '',
      ].filter((part) => part.length > 0);
      lines.push(`    ${record.label} - ${detail.join(' | ')}`);
    }
    if (audit.notes.length > 0) {
      lines.push('  notes (not completeness failures)');
      for (const note of audit.notes) lines.push(`    ${note}`);
    }
    lines.push('');
  }

  lines.push(
    `audit: ${audits.length} session(s) - ${trialTotal} trial records - ${incompleteTotal} incomplete`,
  );
  lines.push(audits.every((audit) => audit.ok) ? 'audit: OK' : 'audit: FAIL');
  return `${lines.join('\n')}\n`;
}

/**
 * Audit the session exports at `paths`, or every export copied into
 * `fixtures/sessions/` when none is given.
 *
 * @param {ReadonlyArray<string>} [paths] session export paths
 * @returns {object[]} one `auditSession` result per file, in path order
 */
export function auditSessions(paths = []) {
  const files =
    paths.length > 0
      ? [...paths].map((path) => resolve(PROJECT_ROOT, path))
      : readdirSync(SESSIONS_DIR)
          .filter((file) => file.endsWith('.json'))
          .sort()
          .map((file) => join(SESSIONS_DIR, file));
  if (files.length === 0) {
    throw new Error(`audit: no session exports found in ${projectPath(SESSIONS_DIR)}`);
  }
  return files.map((file) =>
    auditSession(parseSessionExport(readFileSync(file, 'utf8')), projectPath(file)),
  );
}

/** Usage text for `--help`. */
const USAGE = `PRISM stroke-replay harness

Usage: node tools/replay/replay.mjs [options]
       node tools/replay/replay.mjs --audit [session.json ...]

Replays every fixture in tools/replay/fixtures/ through the engine and prints a
pass/fail table. Exits 1 when a fixture mismatches its expected tokens, command
or status, or when two passes of the same fixture disagree (NFR-10).

Options:
  -s, --summary  totals and failures only, no per-fixture table
  -a, --audit    audit session exports for incomplete trial records (FR-17);
                 with no path, every export in tools/replay/fixtures/sessions/
  -h, --help     print this usage and exit 0
`;

/**
 * CLI entry point.
 *
 * @param {string[]} [argv=process.argv.slice(2)] command-line arguments
 * @returns {number} the process exit code
 */
export function main(argv = process.argv.slice(2)) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE);
    return 0;
  }

  if (argv.includes('--audit') || argv.includes('-a')) {
    const paths = argv.filter((arg) => arg !== '--audit' && arg !== '-a');
    const flag = paths.find((arg) => arg.startsWith('-'));
    if (flag !== undefined) {
      process.stderr.write(`replay: unknown argument "${flag}"\n\n${USAGE}`);
      return 2;
    }
    let audits;
    try {
      audits = auditSessions(paths);
    } catch (error) {
      process.stderr.write(`audit: ${error.message}\n`);
      return 1;
    }
    process.stdout.write(formatAudit(audits));
    return audits.every((audit) => audit.ok) ? 0 : 1;
  }

  const summary = argv.includes('--summary') || argv.includes('-s');
  const unknown = argv.filter(
    (arg) => arg.length > 0 && arg !== '--summary' && arg !== '-s',
  );
  if (unknown.length > 0) {
    process.stderr.write(`replay: unknown argument "${unknown[0]}"\n\n${USAGE}`);
    return 2;
  }

  let fixtures;
  try {
    fixtures = loadFixtures();
  } catch (error) {
    process.stderr.write(`replay: ${error.message}\n`);
    return 1;
  }

  const run = runFixtures(fixtures);
  process.stdout.write(formatReport(run, { table: !summary }));
  return run.ok ? 0 : 1;
}

const invokedDirectly =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  process.exitCode = main();
}
