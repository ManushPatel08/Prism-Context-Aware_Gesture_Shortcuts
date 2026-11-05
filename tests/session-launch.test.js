/**
 * Session launcher — the pure parts of `tools/session/launch.mjs` (W-T35):
 * the Preferences a fresh profile starts with, the Chrome lookup, the launch
 * arguments, which files count as new or get swept, the STUDY-PROTOCOL §10.2
 * step 13 export check, the session-log line and the summary. The process work
 * (`runSession`, `main`) is never run here: importing the module must not start
 * a server or a browser.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve, win32 } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { serializeSession, sessionFileName } from '../src/testbed/export.js';
import {
  CHROME_FLAGS,
  DATA_ROOT,
  EXPORT_FILE_PATTERN,
  FINAL_RULE,
  PROFILE_PREFIX,
  SESSION_LOG_HEADER,
  SESSION_PHASES,
  SMOKE_REMINDER,
  TESTBED_ORIGIN,
  TESTBED_URL,
  buildChromeArgs,
  buildPreferences,
  checkFinalRule,
  chromeCandidates,
  countExport,
  csvField,
  dataDirFor,
  exportBaseName,
  findChrome,
  formatSummary,
  isFinalExport,
  isOwnProfileDir,
  parsePhase,
  planRenames,
  profilePrefix,
  readExportFacts,
  selectNewFiles,
  selectSweepFiles,
  sessionLogLine,
  uniqueFileName,
  validateExport,
} from '../tools/session/launch.mjs';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOWNLOAD_DIR = 'C:\\Users\\op\\Desktop\\HCI Project\\data\\pilot';

/**
 * Export text in the testbed's real schema, built by the testbed's own
 * `serializeSession`.
 * @param {object} shape `{ test, practice, rtlx, sus }`
 * @returns {string}
 */
function exportText({
  test: testCount = 0,
  practice = 0,
  rtlx = 0,
  sus = 0,
  participantId = 7,
  exportedAt = 0,
} = {}) {
  const trials = [
    ...Array.from({ length: practice }, (_, index) => ({ trialNumber: index + 1, phase: 'practice' })),
    ...Array.from({ length: testCount }, (_, index) => ({ trialNumber: index + 1, phase: 'test' })),
  ];
  const questionnaires = [
    ...Array.from({ length: rtlx }, (_, index) => ({ instrument: 'RTLX', condition: 'ABCD'[index % 4] })),
    ...Array.from({ length: sus }, () => ({ instrument: 'SUS', condition: null })),
  ];
  return serializeSession({ participantId, trials, questionnaires }, { exportedAt });
}

// --- phases and folders -------------------------------------------------------

test('parsePhase accepts exactly pilot, study and smoke', () => {
  assert.deepEqual([...SESSION_PHASES].sort(), ['pilot', 'smoke', 'study']);
  for (const phase of SESSION_PHASES) assert.deepEqual(parsePhase([phase]), { ok: true, phase });
  assert.equal(parsePhase([]).ok, false);
  assert.equal(parsePhase(['--help']).ok, false);
  const unknown = parsePhase(['final']);
  assert.equal(unknown.ok, false);
  assert.match(unknown.message, /final/);
});

test('dataDirFor gives an absolute data/<phase> folder and refuses anything else', () => {
  for (const phase of SESSION_PHASES) {
    const dir = dataDirFor(phase);
    assert.ok(isAbsolute(dir), `${dir} is absolute`);
    assert.equal(dir, join(PROJECT_ROOT, 'data', phase));
  }
  assert.equal(DATA_ROOT, join(PROJECT_ROOT, 'data'));
  assert.throws(() => dataDirFor('..'), TypeError);
  assert.throws(() => dataDirFor('pilot/../../x'), TypeError);
});

test('data/ stays git-ignored (NFR-07)', () => {
  const ignore = readFileSync(join(PROJECT_ROOT, '.gitignore'), 'utf8').split(/\r?\n/);
  assert.ok(ignore.includes('data/'));
});

test('package.json exposes the three session scripts, one per phase', () => {
  const pkg = JSON.parse(readFileSync(join(PROJECT_ROOT, 'package.json'), 'utf8'));
  for (const phase of SESSION_PHASES) {
    assert.equal(pkg.scripts[`session:${phase}`], `node tools/session/launch.mjs ${phase}`);
  }
});

// --- Preferences ----------------------------------------------------------------

test('buildPreferences writes Chromium pref paths, nested as Chrome stores them', () => {
  const prefs = buildPreferences(DOWNLOAD_DIR);
  assert.deepEqual(prefs, {
    download: {
      default_directory: DOWNLOAD_DIR,
      prompt_for_download: false,
      directory_upgrade: true,
    },
    savefile: { default_directory: DOWNLOAD_DIR },
    profile: {
      content_settings: {
        exceptions: {
          automatic_downloads: { 'http://localhost:8080,*': { setting: 1 } },
        },
      },
    },
  });
  // What is written to disk is plain JSON; nothing is lost in the round trip.
  assert.deepEqual(JSON.parse(JSON.stringify(prefs)), prefs);
});

test('buildPreferences allows many downloads for the testbed origin only', () => {
  const exceptions = buildPreferences(DOWNLOAD_DIR).profile.content_settings.exceptions;
  assert.deepEqual(Object.keys(exceptions), ['automatic_downloads']);
  assert.deepEqual(Object.keys(exceptions.automatic_downloads), [`${TESTBED_ORIGIN},*`]);
  assert.equal(TESTBED_URL, 'http://localhost:8080/src/testbed/index.html');
  const custom = buildPreferences(DOWNLOAD_DIR, { origin: 'http://localhost:9000' });
  assert.deepEqual(Object.keys(custom.profile.content_settings.exceptions.automatic_downloads), [
    'http://localhost:9000,*',
  ]);
});

test('buildPreferences refuses a relative download folder', () => {
  assert.throws(() => buildPreferences('data/pilot'), TypeError);
  assert.throws(() => buildPreferences(''), TypeError);
  assert.throws(() => buildPreferences(undefined), TypeError);
});

// --- Chrome ---------------------------------------------------------------------

const ENV = {
  ProgramFiles: 'C:\\Program Files',
  'ProgramFiles(x86)': 'C:\\Program Files (x86)',
  LOCALAPPDATA: 'C:\\Users\\op\\AppData\\Local',
};
const SYSTEM_CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const X86_CHROME = 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe';
const USER_CHROME = 'C:\\Users\\op\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';

test('chromeCandidates checks Program Files, Program Files (x86), then LOCALAPPDATA', () => {
  assert.deepEqual(chromeCandidates(ENV), [SYSTEM_CHROME, X86_CHROME, USER_CHROME]);
  assert.deepEqual(chromeCandidates({ LOCALAPPDATA: ENV.LOCALAPPDATA, ProgramFiles: '' }), [
    USER_CHROME,
  ]);
  assert.deepEqual(chromeCandidates({}), []);
});

test('findChrome returns the first candidate the injected check finds', () => {
  const asked = [];
  const found = findChrome(ENV, (path) => {
    asked.push(path);
    return path === X86_CHROME || path === USER_CHROME;
  });
  assert.equal(found, X86_CHROME);
  assert.deepEqual(asked, [SYSTEM_CHROME, X86_CHROME]);
  assert.equal(findChrome(ENV, (path) => path === USER_CHROME), USER_CHROME);
});

test('findChrome returns null when no Chrome exists', () => {
  assert.equal(findChrome(ENV, () => false), null);
  assert.equal(findChrome({}, () => true), null);
});

test('buildChromeArgs: clean profile, extensions off, maximised, then the URL', () => {
  const profile = win32.join('C:\\Temp', 'prism-session-20261105-142233-abc');
  const args = buildChromeArgs(profile, TESTBED_URL);
  assert.deepEqual(args, [
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--start-maximized',
    `--user-data-dir=${profile}`,
    TESTBED_URL,
  ]);
  assert.deepEqual(args.slice(0, CHROME_FLAGS.length), [...CHROME_FLAGS]);
});

test('profilePrefix stamps local time under the prism-session- prefix', () => {
  const prefix = profilePrefix(new Date(2026, 10, 5, 9, 3, 7));
  assert.equal(prefix, 'prism-session-20261105-090307-');
  assert.ok(prefix.startsWith(PROFILE_PREFIX));
});

test('isOwnProfileDir only accepts a prism-session- folder directly inside the temp root', () => {
  const root = tmpdir();
  assert.equal(isOwnProfileDir(join(root, 'prism-session-20261105-090307-x1'), root), true);
  assert.equal(isOwnProfileDir(root, root), false);
  assert.equal(isOwnProfileDir(join(root, 'prism-session-'), root), false);
  assert.equal(isOwnProfileDir(join(root, 'other-profile'), root), false);
  assert.equal(isOwnProfileDir(join(root, 'a', 'prism-session-x'), root), false);
  assert.equal(isOwnProfileDir(join(PROJECT_ROOT, 'prism-session-x'), root), false);
  assert.equal(isOwnProfileDir(join(root, 'prism-session-x', '..', 'y'), root), false);
  assert.equal(isOwnProfileDir(undefined, root), false);
});

// --- which files ------------------------------------------------------------------

test('EXPORT_FILE_PATTERN matches every name the testbed and Chrome produce', () => {
  const snapshot = { participantId: 7, trials: [] };
  for (const label of ['session', 'after-block-2', 'final']) {
    assert.match(sessionFileName(snapshot, { label }), EXPORT_FILE_PATTERN);
  }
  assert.match('P-07_session (1).json', EXPORT_FILE_PATTERN);
  assert.doesNotMatch('P-7_session.json', EXPORT_FILE_PATTERN);
  assert.doesNotMatch('P-07_session.json.crdownload', EXPORT_FILE_PATTERN);
  assert.doesNotMatch('report.json', EXPORT_FILE_PATTERN);
});

test('selectNewFiles: names absent before launch, or written after it', () => {
  const launchedAt = 1_000;
  const entries = [
    { name: 'P-01_session.json', mtimeMs: 500 },
    { name: 'P-02_session.json', mtimeMs: 1_200 },
    { name: 'P-02_session (1).json', mtimeMs: 1_300 },
    { name: 'old-but-new-name.json', mtimeMs: 10 },
  ];
  const before = ['P-01_session.json', 'P-02_session.json'];
  assert.deepEqual(selectNewFiles(entries, launchedAt, before), [
    'old-but-new-name.json',
    'P-02_session (1).json',
    'P-02_session.json',
  ]);
  assert.deepEqual(selectNewFiles(entries.slice(0, 1), launchedAt, before), []);
});

test('selectSweepFiles: only P-nn_*.json newer than launch', () => {
  const launchedAt = 1_000;
  const entries = [
    { name: 'P-07_session.json', mtimeMs: 1_500 },
    { name: 'P-07_session (1).json', mtimeMs: 1_600 },
    { name: 'P-06_session.json', mtimeMs: 900 },
    { name: 'P-07_session.json.crdownload', mtimeMs: 1_700 },
    { name: 'holiday.json', mtimeMs: 1_800 },
    { name: 'P-07_notes.txt', mtimeMs: 1_900 },
  ];
  assert.deepEqual(selectSweepFiles(entries, launchedAt), [
    'P-07_session (1).json',
    'P-07_session.json',
  ]);
  assert.deepEqual(selectSweepFiles(entries, 2_000), []);
});

test('uniqueFileName never reuses a taken name', () => {
  assert.equal(uniqueFileName('P-07_session.json', ['P-08_session.json']), 'P-07_session.json');
  assert.equal(uniqueFileName('P-07_session.json', ['P-07_session.json']), 'P-07_session-swept-1.json');
  assert.equal(
    uniqueFileName('P-07_session.json', ['p-07_session.JSON', 'P-07_session-swept-1.json']),
    'P-07_session-swept-2.json',
  );
});

// --- the export check ---------------------------------------------------------------

test('isFinalExport recognises the protocol final file names', () => {
  assert.equal(isFinalExport('P-07_final.json'), true);
  assert.equal(isFinalExport('P-07_final (1).json'), true);
  assert.equal(isFinalExport('P-07_session.json'), false);
  assert.equal(isFinalExport('P-07_after-block-4.json'), false);
  assert.equal(isFinalExport('P-07_finally.json'), false);
  assert.equal(isFinalExport('P-07_final_dup1.json'), true);
});

test('validateExport fails a file that does not parse, or is not a testbed export', () => {
  const broken = validateExport('{"schema": "prism-session-export", "trials": [', 'P-07_session.json');
  assert.equal(broken.ok, false);
  assert.equal(broken.counts, null);
  assert.match(broken.problems[0], /does not parse/);

  const foreign = validateExport(JSON.stringify({ hello: 'world' }), 'P-07_session.json');
  assert.equal(foreign.ok, false);
  assert.match(foreign.problems[0], /prism-session-export/);
});

test('validateExport passes any parsing snapshot that is not a final file', () => {
  const result = validateExport(exportText({ test: 24, practice: 4, rtlx: 1 }), 'P-07_session.json');
  assert.equal(result.ok, true);
  assert.equal(result.final, false);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.counts, { trials: 28, testTrials: 24, practiceTrials: 4, rtlx: 1, sus: 0 });
  assert.equal(result.finalRule.pass, false);
});

test('validateExport applies §10.2 step 13 to a final file: 96 test trials, 4 RTLX, 1 SUS', () => {
  assert.deepEqual(FINAL_RULE, { minTestTrials: 96, minRtlx: 4, minSus: 1 });
  const full = validateExport(exportText({ test: 96, practice: 16, rtlx: 4, sus: 1 }), 'P-07_final.json');
  assert.equal(full.ok, true);
  assert.equal(full.final, true);
  assert.equal(full.finalRule.pass, true);

  // A re-run block (§9.2) leaves more than the minimum; still a pass.
  const rerun = validateExport(exportText({ test: 120, practice: 20, rtlx: 5, sus: 1 }), 'P-07_final.json');
  assert.equal(rerun.ok, true);
});

test('validateExport fails a short final file and says why', () => {
  const short = validateExport(exportText({ test: 72, practice: 16, rtlx: 3, sus: 0 }), 'P-07_final.json');
  assert.equal(short.ok, false);
  assert.equal(short.problems.length, 3);
  assert.match(short.problems.join(' '), /72 test trials/);
  assert.match(short.problems.join(' '), /3 RTLX/);
  assert.match(short.problems.join(' '), /0 SUS/);
});

test('practice trials never count towards the 96', () => {
  // 95 test + 16 practice = 111 trials in the file, but only 95 logged trials.
  const result = validateExport(exportText({ test: 95, practice: 16, rtlx: 4, sus: 1 }), 'P-07_final.json');
  assert.equal(result.counts.trials, 111);
  assert.equal(result.ok, false);
  assert.match(result.problems[0], /95 test trials/);
});

test('validateExport tolerates a byte-order mark', () => {
  const result = validateExport(`\uFEFF${exportText({ test: 1 })}`, 'P-07_session.json');
  assert.equal(result.ok, true);
});

test('countExport and checkFinalRule read the testbed schema directly', () => {
  const counts = countExport(JSON.parse(exportText({ test: 96, rtlx: 4, sus: 1 })));
  assert.deepEqual(counts, { trials: 96, testTrials: 96, practiceTrials: 0, rtlx: 4, sus: 1 });
  assert.deepEqual(checkFinalRule(counts), { pass: true, problems: [] });
  assert.deepEqual(countExport({}), { trials: 0, testTrials: 0, practiceTrials: 0, rtlx: 0, sus: 0 });
});

// --- naming by content ----------------------------------------------------------------

/**
 * One planRenames input entry, read from real export text.
 * @param {string} name current file name
 * @param {object} shape as `exportText`, plus `mtimeMs`
 */
function entry(name, shape = {}) {
  const facts = readExportFacts(exportText(shape));
  assert.equal(facts.ok, true);
  return { name, mtimeMs: shape.mtimeMs ?? 0, ...facts };
}

test('exportBaseName: k completed blocks (RTLX records) gives P-nn_after-block-k', () => {
  for (const k of [1, 2, 3, 4]) {
    assert.equal(exportBaseName({ participantId: 7, rtlx: k, sus: 0 }), `P-07_after-block-${k}`);
  }
  assert.equal(exportBaseName({ participantId: 12, rtlx: 3, sus: 0 }), 'P-12_after-block-3');
});

test('exportBaseName: the SUS record makes it P-nn_final', () => {
  assert.equal(exportBaseName({ participantId: 7, rtlx: 4, sus: 1 }), 'P-07_final');
  // SUS decides, whatever the RTLX count (a pilot may run fewer blocks).
  assert.equal(exportBaseName({ participantId: 7, rtlx: 2, sus: 1 }), 'P-07_final');
});

test('exportBaseName: no completed block gives P-nn_after-practice', () => {
  assert.equal(exportBaseName({ participantId: 7, rtlx: 0, sus: 0 }), 'P-07_after-practice');
  assert.equal(exportBaseName({ participantId: 3, rtlx: undefined, sus: 0 }), 'P-03_after-practice');
});

test('exportBaseName: no participant index, no name', () => {
  assert.equal(exportBaseName({ participantId: null, rtlx: 1, sus: 0 }), null);
  assert.equal(exportBaseName({ participantId: 'P-07', rtlx: 1, sus: 0 }), null);
  assert.equal(exportBaseName(null), null);
});

test('readExportFacts takes P-nn from the file, not from its name', () => {
  const facts = readExportFacts(exportText({ participantId: 9, rtlx: 2, exportedAt: 1234 }));
  assert.deepEqual(facts, { ok: true, participantId: 9, exportedAt: 1234, rtlx: 2, sus: 0 });
  const plan = planRenames([{ name: 'P-07_session.json', mtimeMs: 0, ...facts }], []);
  assert.deepEqual(plan.renames, [{ from: 'P-07_session.json', to: 'P-09_after-block-2.json' }]);

  const unidentified = readExportFacts(
    serializeSession({ participantId: null, trials: [], questionnaires: [] }, { exportedAt: 0 }),
  );
  assert.equal(unidentified.participantId, null);
  assert.equal(readExportFacts('not json').ok, false);
});

test('planRenames names a whole session by content, not by Chrome order', () => {
  // Chrome's numbering is shuffled against the content on purpose.
  const exports = [
    entry('P-07_session (5).json', { rtlx: 0, exportedAt: 100 }),
    entry('P-07_session (2).json', { rtlx: 1, exportedAt: 200 }),
    entry('P-07_session.json', { rtlx: 2, exportedAt: 300 }),
    entry('P-07_session (4).json', { rtlx: 3, exportedAt: 400 }),
    entry('P-07_session (1).json', { rtlx: 4, exportedAt: 500 }),
    entry('P-07_session (3).json', { rtlx: 4, sus: 1, test: 96, exportedAt: 600 }),
  ];
  const plan = planRenames(exports, exports.map((item) => item.name));
  const byFrom = Object.fromEntries(plan.renames.map((move) => [move.from, move.to]));
  assert.deepEqual(byFrom, {
    'P-07_session (5).json': 'P-07_after-practice.json',
    'P-07_session (2).json': 'P-07_after-block-1.json',
    'P-07_session.json': 'P-07_after-block-2.json',
    'P-07_session (4).json': 'P-07_after-block-3.json',
    'P-07_session (1).json': 'P-07_after-block-4.json',
    'P-07_session (3).json': 'P-07_final.json',
  });
  assert.deepEqual(plan.skipped, []);
  assert.deepEqual(plan.unchanged, []);
});

test('planRenames: duplicates keep the newest under the clean name, older as _dupN', () => {
  const exports = [
    entry('P-07_session.json', { rtlx: 1, exportedAt: 100 }),
    entry('P-07_session (2).json', { rtlx: 1, exportedAt: 300 }),
    entry('P-07_session (1).json', { rtlx: 1, exportedAt: 200 }),
  ];
  const plan = planRenames(exports, exports.map((item) => item.name));
  assert.deepEqual(plan.renames, [
    { from: 'P-07_session (2).json', to: 'P-07_after-block-1.json' },
    { from: 'P-07_session (1).json', to: 'P-07_after-block-1_dup1.json' },
    { from: 'P-07_session.json', to: 'P-07_after-block-1_dup2.json' },
  ]);
});

test('planRenames: export time decides newest; file time only breaks a tie', () => {
  const plan = planRenames(
    [
      entry('P-07_session.json', { sus: 1, exportedAt: 900, mtimeMs: 1 }),
      entry('P-07_session (1).json', { sus: 1, exportedAt: 800, mtimeMs: 999 }),
    ],
    [],
  );
  assert.equal(plan.renames[0].from, 'P-07_session.json');
  assert.equal(plan.renames[0].to, 'P-07_final.json');
  assert.equal(plan.renames[1].to, 'P-07_final_dup1.json');

  const tie = planRenames(
    [
      entry('P-07_session.json', { rtlx: 2, exportedAt: 5, mtimeMs: 10 }),
      entry('P-07_session (1).json', { rtlx: 2, exportedAt: 5, mtimeMs: 20 }),
    ],
    [],
  );
  assert.deepEqual(tie.renames[0], { from: 'P-07_session (1).json', to: 'P-07_after-block-2.json' });
});

test('planRenames never takes a name an earlier file already holds', () => {
  // A relaunch after a crash (§9.1) re-enters the same index; the earlier
  // session's files stay exactly as they are.
  const folder = ['P-07_after-block-1.json', 'P-07_after-block-1_dup1.json', 'P-07_session.json'];
  const plan = planRenames([entry('P-07_session.json', { rtlx: 1, exportedAt: 999 })], folder);
  assert.deepEqual(plan.renames, [{ from: 'P-07_session.json', to: 'P-07_after-block-1_dup2.json' }]);
  for (const move of plan.renames) {
    assert.ok(!folder.filter((name) => name !== move.from).includes(move.to), 'never an overwrite');
  }
  // Case-insensitively, as on Windows.
  const upper = planRenames([entry('P-07_session.json', { rtlx: 2 })], ['p-07_AFTER-BLOCK-2.JSON']);
  assert.equal(upper.renames[0].to, 'P-07_after-block-2_dup1.json');
});

test('planRenames: a practice-only export becomes P-nn_after-practice', () => {
  const plan = planRenames([entry('P-07_session.json', { practice: 4, rtlx: 0 })], []);
  assert.deepEqual(plan.renames, [{ from: 'P-07_session.json', to: 'P-07_after-practice.json' }]);
});

test('planRenames: a new export may take another new export\'s old name', () => {
  const exports = [
    entry('P-07_after-block-1.json', { rtlx: 2, exportedAt: 2 }),
    entry('P-07_session.json', { rtlx: 1, exportedAt: 1 }),
  ];
  const plan = planRenames(exports, exports.map((item) => item.name));
  assert.deepEqual(plan.renames, [
    { from: 'P-07_session.json', to: 'P-07_after-block-1.json' },
    { from: 'P-07_after-block-1.json', to: 'P-07_after-block-2.json' },
  ]);
  const targets = plan.renames.map((move) => move.to);
  assert.equal(new Set(targets).size, targets.length, 'every target is distinct');
});

test('planRenames leaves a correctly named file alone and skips unidentified ones', () => {
  const plan = planRenames(
    [
      entry('P-07_after-block-3.json', { rtlx: 3 }),
      { name: 'P-unknown_session.json', mtimeMs: 0, participantId: null, exportedAt: 0, rtlx: 0, sus: 0 },
    ],
    ['P-07_after-block-3.json', 'P-unknown_session.json'],
  );
  assert.deepEqual(plan.renames, []);
  assert.deepEqual(plan.unchanged, ['P-07_after-block-3.json']);
  assert.deepEqual(plan.skipped, [
    { name: 'P-unknown_session.json', reason: 'no participant index in the file' },
  ]);
});

// --- the session log ------------------------------------------------------------------

test('sessionLogLine: timestamp, phase, clean-profile facts, file names, renames', () => {
  const at = new Date(Date.UTC(2026, 10, 5, 14, 22, 33));
  const line = sessionLogLine({
    at,
    phase: 'pilot',
    files: ['P-07_after-block-1.json', 'P-07_after-practice.json'],
    renames: [
      { from: 'P-07_session.json', to: 'P-07_after-practice.json' },
      { from: 'P-07_session (1).json', to: 'P-07_after-block-1.json' },
    ],
  });
  assert.equal(
    line,
    '2026-11-05T14:22:33.000Z,pilot,yes,yes,P-07_after-block-1.json;P-07_after-practice.json,' +
      'P-07_session.json->P-07_after-practice.json;P-07_session (1).json->P-07_after-block-1.json',
  );
  assert.equal(line.split(',').length, SESSION_LOG_HEADER.split(',').length);
  assert.equal(
    SESSION_LOG_HEADER,
    'timestamp,phase,clean_profile,extensions_disabled,files,renames',
  );
});

test('sessionLogLine names only export files and never writes a path', () => {
  const at = new Date(0);
  const line = sessionLogLine({
    at,
    phase: 'study',
    files: ['P-03_final.json', 'Jane Doe notes.txt', 'unknown.json'],
    renames: [{ from: 'Jane Doe notes.txt', to: 'P-03_final.json' }],
  });
  assert.equal(line, '1970-01-01T00:00:00.000Z,study,yes,yes,P-03_final.json;+2 other,');
  assert.doesNotMatch(line, /Jane|Doe|\\|\//);
  assert.equal(
    sessionLogLine({ at, phase: 'smoke', files: [] }),
    '1970-01-01T00:00:00.000Z,smoke,yes,yes,,',
  );
});

test('csvField quotes commas and quotes and drops line breaks', () => {
  assert.equal(csvField('plain'), 'plain');
  assert.equal(csvField('a,b'), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.doesNotMatch(csvField('one\r\ntwo'), /[\r\n]/);
});

// --- the summary --------------------------------------------------------------------

/** @param {object} overrides */
function report(overrides = {}) {
  return {
    phase: 'pilot',
    dataDir: DOWNLOAD_DIR,
    files: [],
    swept: [],
    incomplete: [],
    validations: [],
    logPath: 'C:\\x\\data\\session-log.csv',
    profileDeleted: true,
    profileDir: 'C:\\Temp\\prism-session-x',
    ...overrides,
  };
}

test('formatSummary reminds a smoke run to delete the P-00 file, and only a smoke run', () => {
  assert.equal(SMOKE_REMINDER, 'delete the P-00 file (protocol §10.1 step 5)');
  const smoke = formatSummary(report({ phase: 'smoke', files: ['P-00_session.json'] })).join('\n');
  assert.ok(smoke.includes(SMOKE_REMINDER));
  for (const phase of ['pilot', 'study']) {
    assert.ok(!formatSummary(report({ phase })).join('\n').includes(SMOKE_REMINDER));
  }
});

test('formatSummary lists files, the sweep warning and validation results', () => {
  const files = ['P-07_final.json', 'P-07_session.json'];
  const lines = formatSummary(
    report({
      files,
      swept: [{ from: 'P-07_session.json', to: 'P-07_session.json' }],
      incomplete: ['Unconfirmed 1234.crdownload'],
      validations: [
        validateExport(exportText({ test: 10, rtlx: 0 }), 'P-07_final.json'),
        validateExport('not json', 'P-07_session.json'),
      ],
    }),
  ).join('\n');
  assert.match(lines, /Files saved \(2\)/);
  assert.match(lines, /download pref did not take/);
  assert.match(lines, /unfinished download/);
  assert.match(lines, /FAIL P-07_final\.json .*NOT met/);
  assert.match(lines, /FAIL P-07_session\.json .*does not parse/);
  assert.match(lines, /Temporary profile deleted/);
});

test('formatSummary records the renames, the unrenamed and a likely re-run', () => {
  const lines = formatSummary(
    report({
      files: ['P-07_after-block-1.json', 'P-07_after-block-1_dup1.json', 'P-07_after-block-5.json'],
      renames: [
        { from: 'P-07_session (1).json', to: 'P-07_after-block-1.json' },
        { from: 'P-07_session.json', to: 'P-07_after-block-1_dup1.json' },
        { from: 'P-07_session (2).json', to: 'P-07_after-block-5.json' },
      ],
      notRenamed: [{ name: 'P-unknown_session.json', reason: 'no participant index in the file' }],
    }),
  ).join('\n');
  assert.match(lines, /Renamed by content \(3\)/);
  assert.match(lines, /P-07_session \(1\)\.json -> P-07_after-block-1\.json/);
  assert.match(lines, /NOT renamed: P-unknown_session\.json — no participant index/);
  assert.match(lines, /more than 4 RTLX records in P-07_after-block-5\.json/);
  assert.match(lines, /_dupN files are older exports/);
});

test('formatSummary names the smoke file to delete', () => {
  const lines = formatSummary(report({ phase: 'smoke', files: ['P-16_after-block-1.json'] })).join('\n');
  assert.ok(lines.includes(`${SMOKE_REMINDER}: P-16_after-block-1.json.`));
});

test('formatSummary says so when nothing was saved or the profile survived', () => {
  const lines = formatSummary(report({ profileDeleted: false })).join('\n');
  assert.match(lines, /Files saved: none/);
  assert.match(lines, /could not delete the temporary profile/);
  assert.doesNotMatch(lines, /download pref did not take/);
});
