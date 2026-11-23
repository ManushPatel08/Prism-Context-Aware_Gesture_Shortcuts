#!/usr/bin/env node
/**
 * PRISM session launcher (operator tool, zero dependencies — Node built-ins only).
 *
 * One command starts a smoke, pilot or study session in a clean Chrome profile,
 * and every **Export session JSON** click saves straight into the project's
 * `data/<phase>/` folder: no Save dialog, nothing to configure.
 *
 *   npm run session:smoke    -> data/smoke/   (the P-00 smoke test, §10.1 step 5)
 *   npm run session:pilot    -> data/pilot/
 *   npm run session:study    -> data/study/
 *
 * What one run does:
 *   1. Makes sure the testbed server answers at `TESTBED_URL`; if it does not,
 *      starts `tools/serve.mjs` as a child and stops it again at the end. A
 *      server that was already running is left alone.
 *   2. Finds Chrome under %ProgramFiles%, %ProgramFiles(x86)% or %LOCALAPPDATA%.
 *   3. Creates a fresh profile in the OS temp folder and writes its
 *      `Default/Preferences` before launch: downloads go to the data folder with
 *      no prompt, and the testbed origin may download several files (the
 *      protocol exports after every block — STUDY-PROTOCOL §9.1).
 *   4. Launches Chrome with extensions disabled and that fresh profile — the
 *      clean-profile rule of STUDY-PROTOCOL §10.1 — maximised (the F-13
 *      mitigation), then waits for that Chrome process to exit.
 *   5. After exit: lists the new files, sweeps any stray `P-nn_*.json` out of the
 *      user's Downloads folder (that means the download pref did not take),
 *      names every new export by its content (below), validates it (the §10.2
 *      step 13 rule for a `_final` file), appends one line to
 *      `data/session-log.csv`, deletes the temporary profile this run created —
 *      and nothing else — and prints a summary.
 *
 * NAMING BY CONTENT. The testbed names every export `P-nn_session.json` and
 * Chrome numbers the repeats (`P-nn_session (1).json`, …); the protocol files
 * them as `P-nn_after-block-k.json` and `P-nn_final.json` (§9.1, §10.2). So
 * each new export is renamed from what it holds, never from its name or its
 * order: `P-nn` is the file's own `session.participantId`; a file with the SUS
 * record is `_final`; otherwise k is its RTLX record count, and 0 is
 * `_after-practice`. RTLX is the authoritative block count because the export
 * has no block field and the questionnaire schedule only accepts an RTLX once
 * a logged block has completed (`blockCompleted` in `questionnaires.js`),
 * whereas test-trial counts also hold the partial block a crash leaves (§9.1).
 * A block re-run under §9.2 adds its own RTLX, so it raises k too. When two
 * exports want the same name the newest (by `exportedAt`) gets the clean name
 * and the older ones `_dup1`, `_dup2`, …; nothing is overwritten or deleted.
 *
 * Nothing here touches the user's normal Chrome profile, any Chrome policy or
 * the registry. `data/` is git-ignored: participant data is never committed
 * (NFR-07). The session log records file names, which carry only the opaque
 * participant index, and never a name or anything else identifying.
 *
 * The pure parts — the Preferences object, the Chrome lookup, the launch
 * arguments, the file selection, the export naming and check, the CSV line,
 * the summary — are exported and unit-tested (`tests/session-launch.test.js`).
 * The process work runs only when this file is executed directly.
 */

import { spawn } from 'node:child_process';
import { constants as fsConstants, existsSync, rmSync } from 'node:fs';
import {
  appendFile,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { get as httpGet } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve, win32 } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { EXPORT_SCHEMA, parseSessionExport } from '../../src/testbed/export.js';
import { PHASE_PRACTICE, PHASE_TEST } from '../../src/testbed/logger.js';
import { BLOCKS_PER_PARTICIPANT } from '../../src/testbed/ordering.js';
import { INSTRUMENT_RTLX, INSTRUMENT_SUS } from '../../src/testbed/questionnaires.js';

// --- fixed values -------------------------------------------------------------

/** Absolute path of the project root. */
export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Where session data lands; git-ignored (NFR-07). */
export const DATA_ROOT = join(PROJECT_ROOT, 'data');

/** The one-line-per-session operator log, at the top of `data/`. */
export const SESSION_LOG_NAME = 'session-log.csv';

/** The three kinds of session; each saves into `data/<phase>/`. */
export const SESSION_PHASES = Object.freeze(['pilot', 'study', 'smoke']);

/** The testbed server's origin — the one origin allowed to download many files. */
export const TESTBED_ORIGIN = 'http://localhost:8080';

/** The page Chrome opens, and the page the server probe asks for. */
export const TESTBED_URL = `${TESTBED_ORIGIN}/src/testbed/index.html`;

/** The static server started when nothing answers at `TESTBED_URL`. */
export const SERVE_SCRIPT = join(PROJECT_ROOT, 'tools', 'serve.mjs');

/** Chrome's location under each install root. */
export const CHROME_SUBPATH = win32.join('Google', 'Chrome', 'Application', 'chrome.exe');

/** Install roots searched, in order, by environment variable name. */
export const CHROME_ROOT_VARIABLES = Object.freeze([
  'ProgramFiles',
  'ProgramFiles(x86)',
  'LOCALAPPDATA',
]);

/**
 * Chrome's flags. `--disable-extensions` + a fresh `--user-data-dir` is the
 * STUDY-PROTOCOL §10.1 clean-profile rule; `--start-maximized` is F-13's.
 */
export const CHROME_FLAGS = Object.freeze([
  '--disable-extensions',
  '--no-first-run',
  '--no-default-browser-check',
  '--start-maximized',
]);

/** Every temporary profile this tool creates starts with this. */
export const PROFILE_PREFIX = 'prism-session-';

/** A testbed export file name (`sessionFileName` in `src/testbed/export.js`). */
export const EXPORT_FILE_PATTERN = /^P-\d{2}_.*\.json$/;

/** Chromium's ContentSetting value for "allow" (CONTENT_SETTING_ALLOW). */
export const CONTENT_SETTING_ALLOW = 1;

/** STUDY-PROTOCOL §10.2 step 13: what a final export must hold. */
export const FINAL_RULE = Object.freeze({ minTestTrials: 96, minRtlx: 4, minSus: 1 });

/** The session log's header row. `renames` holds `old->new` pairs. */
export const SESSION_LOG_HEADER = 'timestamp,phase,clean_profile,extensions_disabled,files,renames';
/** The smoke-run reminder, verbatim. */
export const SMOKE_REMINDER = 'delete the P-00 file (protocol §10.1 step 5)';

/** How long to wait for a freshly started server to answer. */
const SERVER_START_TIMEOUT_MS = 10_000;

/** Pause between server probes while waiting for it to come up. */
const SERVER_POLL_MS = 200;

/** A single probe gives up after this long. */
const PROBE_TIMEOUT_MS = 1_500;

// --- pure parts ---------------------------------------------------------------

/**
 * Read the phase from the command line.
 * @param {string[]} argv arguments after the script name
 * @returns {{ ok: true, phase: string } | { ok: false, message: string }}
 */
export function parsePhase(argv) {
  const phase = (argv ?? []).find((arg) => !arg.startsWith('-'));
  if (phase === undefined) {
    return { ok: false, message: `name a phase: ${SESSION_PHASES.join(', ')}` };
  }
  if (!SESSION_PHASES.includes(phase)) {
    return {
      ok: false,
      message: `unknown phase "${phase}" — use one of ${SESSION_PHASES.join(', ')}`,
    };
  }
  return { ok: true, phase };
}

/**
 * The absolute data folder for a phase.
 * @param {string} phase one of `SESSION_PHASES`
 * @param {string} [dataRoot=DATA_ROOT] the `data/` folder
 * @returns {string} `<dataRoot>/<phase>`, absolute
 */
export function dataDirFor(phase, dataRoot = DATA_ROOT) {
  if (!SESSION_PHASES.includes(phase)) {
    throw new TypeError(`dataDirFor: unknown phase "${phase}"`);
  }
  return resolve(dataRoot, phase);
}

/**
 * The `Default/Preferences` object a fresh profile starts with. Key names are
 * Chromium's own pref paths, written nested as Chrome stores them:
 * `download.default_directory`, `download.prompt_for_download`,
 * `download.directory_upgrade`, `savefile.default_directory`, and the
 * `automatic_downloads` content-setting exception for the testbed origin under
 * `profile.content_settings.exceptions` (key `"<primary>,<secondary>"`).
 *
 * @param {string} downloadDir absolute folder downloads must land in
 * @param {object} [options]
 * @param {string} [options.origin=TESTBED_ORIGIN] origin allowed many downloads
 * @returns {object} the Preferences object
 */
export function buildPreferences(downloadDir, options = {}) {
  if (typeof downloadDir !== 'string' || !win32.isAbsolute(downloadDir)) {
    throw new TypeError('buildPreferences: the download folder must be an absolute path');
  }
  const { origin = TESTBED_ORIGIN } = options ?? {};
  return {
    download: {
      default_directory: downloadDir,
      prompt_for_download: false,
      directory_upgrade: true,
    },
    savefile: {
      default_directory: downloadDir,
    },
    profile: {
      content_settings: {
        exceptions: {
          automatic_downloads: {
            [`${origin},*`]: { setting: CONTENT_SETTING_ALLOW },
          },
        },
      },
    },
  };
}

/**
 * Every place Chrome is looked for, in order.
 * @param {Record<string, string | undefined>} env process environment
 * @returns {string[]} absolute candidate paths
 */
export function chromeCandidates(env) {
  const source = env ?? {};
  return CHROME_ROOT_VARIABLES.map((name) => source[name])
    .filter((root) => typeof root === 'string' && root.length > 0)
    .map((root) => win32.join(root, CHROME_SUBPATH));
}

/**
 * The first Chrome that exists, or null.
 * @param {Record<string, string | undefined>} env process environment
 * @param {(path: string) => boolean} exists file-exists check (injected)
 * @returns {string | null}
 */
export function findChrome(env, exists) {
  return chromeCandidates(env).find((candidate) => exists(candidate)) ?? null;
}

/**
 * Chrome's argument list: the clean-profile flags, the fresh profile, the URL.
 * @param {string} profileDir the fresh `--user-data-dir`
 * @param {string} url the page to open
 * @returns {string[]}
 */
export function buildChromeArgs(profileDir, url) {
  return [...CHROME_FLAGS, `--user-data-dir=${profileDir}`, url];
}

/**
 * The prefix of a new profile folder, stamped with local time
 * (`prism-session-20261105-142233-`); `mkdtemp` adds a random tail.
 * @param {Date} date the launch time
 * @returns {string}
 */
export function profilePrefix(date) {
  const two = (value) => String(value).padStart(2, '0');
  const day = `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}`;
  const time = `${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
  return `${PROFILE_PREFIX}${day}-${time}-`;
}

/**
 * Is `dir` a profile folder this tool creates — directly inside the temp root
 * and named with `PROFILE_PREFIX`? Checked before anything is deleted.
 * @param {string} dir candidate folder
 * @param {string} tempRoot the OS temp folder
 * @returns {boolean}
 */
export function isOwnProfileDir(dir, tempRoot) {
  if (typeof dir !== 'string' || typeof tempRoot !== 'string') return false;
  const target = resolve(dir);
  const name = basename(target);
  return (
    resolve(dirname(target)).toLowerCase() === resolve(tempRoot).toLowerCase() &&
    name.startsWith(PROFILE_PREFIX) &&
    name.length > PROFILE_PREFIX.length
  );
}

/**
 * The files that are new since launch: absent before it, or written after it.
 * @param {{ name: string, mtimeMs: number }[]} entries the folder's files now
 * @param {number} launchedAt launch time, epoch ms
 * @param {Iterable<string>} [before] names present before launch
 * @returns {string[]} names, sorted
 */
export function selectNewFiles(entries, launchedAt, before = []) {
  const existing = new Set(before);
  return entries
    .filter((entry) => !existing.has(entry.name) || entry.mtimeMs >= launchedAt)
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * The Downloads-folder files the fallback sweep moves: testbed exports
 * (`P-nn_*.json`) written after launch.
 * @param {{ name: string, mtimeMs: number }[]} entries the Downloads folder's files
 * @param {number} launchedAt launch time, epoch ms
 * @returns {string[]} names, sorted
 */
export function selectSweepFiles(entries, launchedAt) {
  return entries
    .filter((entry) => EXPORT_FILE_PATTERN.test(entry.name) && entry.mtimeMs > launchedAt)
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * A name not already taken in the destination: `name` itself, or
 * `P-07_session-swept-1.json`, `-swept-2`, … — never an overwrite.
 * @param {string} name the wanted file name
 * @param {Iterable<string>} taken names already in the destination
 * @returns {string}
 */
export function uniqueFileName(name, taken) {
  const used = new Set([...taken].map((entry) => entry.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const extension = extname(name);
  const stem = name.slice(0, name.length - extension.length);
  for (let index = 1; ; index += 1) {
    const candidate = `${stem}-swept-${index}${extension}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * Is this the session's final export (`P-07_final.json`, `P-07_final (1).json`)?
 * @param {string} fileName the file name
 * @returns {boolean}
 */
export function isFinalExport(fileName) {
  return /_final(?![a-z0-9])/i.test(fileName);
}

/**
 * The counts the §10.2 step 13 rule reads. Trials are counted by phase: the
 * rule's 96 are the logged test trials (4 blocks × 24, STUDY-PROTOCOL §3.1);
 * practice trials are reported but never counted towards it.
 * @param {object} parsed a parsed export
 * @returns {{ trials: number, testTrials: number, practiceTrials: number,
 *   rtlx: number, sus: number }}
 */
export function countExport(parsed) {
  const trials = Array.isArray(parsed?.trials) ? parsed.trials : [];
  const questionnaires = Array.isArray(parsed?.questionnaires) ? parsed.questionnaires : [];
  const phaseIs = (phase) => (trial) => trial !== null && trial?.phase === phase;
  const instrumentIs = (instrument) => (record) =>
    record !== null && record?.instrument === instrument;
  return {
    trials: trials.length,
    testTrials: trials.filter(phaseIs(PHASE_TEST)).length,
    practiceTrials: trials.filter(phaseIs(PHASE_PRACTICE)).length,
    rtlx: questionnaires.filter(instrumentIs(INSTRUMENT_RTLX)).length,
    sus: questionnaires.filter(instrumentIs(INSTRUMENT_SUS)).length,
  };
}

/**
 * STUDY-PROTOCOL §10.2 step 13: at least 96 test trials, 4 RTLX, 1 SUS.
 * @param {{ testTrials: number, rtlx: number, sus: number }} counts
 * @returns {{ pass: boolean, problems: string[] }}
 */
export function checkFinalRule(counts) {
  const problems = [];
  if (counts.testTrials < FINAL_RULE.minTestTrials) {
    problems.push(`${counts.testTrials} test trials (needs at least ${FINAL_RULE.minTestTrials})`);
  }
  if (counts.rtlx < FINAL_RULE.minRtlx) {
    problems.push(`${counts.rtlx} RTLX records (needs at least ${FINAL_RULE.minRtlx})`);
  }
  if (counts.sus < FINAL_RULE.minSus) {
    problems.push(`${counts.sus} SUS records (needs at least ${FINAL_RULE.minSus})`);
  }
  return { pass: problems.length === 0, problems };
}

/**
 * Check one export file's text. Every export must parse as a testbed session
 * export (`parseSessionExport`, the testbed's own reader); a `_final` file must
 * also meet the §10.2 step 13 rule. The rule is evaluated for every file, so
 * the summary can show whether the latest snapshot already meets it.
 *
 * @param {string} text the file's contents
 * @param {string} fileName the file's name
 * @returns {{ fileName: string, ok: boolean, final: boolean, problems: string[],
 *   counts: object | null, finalRule: { pass: boolean, problems: string[] } | null }}
 */
export function validateExport(text, fileName) {
  const final = isFinalExport(fileName);
  let parsed;
  try {
    const body = typeof text === 'string' ? text.replace(/^\uFEFF/, '') : text;
    parsed = parseSessionExport(body);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      fileName,
      ok: false,
      final,
      problems: [`does not parse as a ${EXPORT_SCHEMA} file — ${reason}`],
      counts: null,
      finalRule: null,
    };
  }
  const counts = countExport(parsed);
  const finalRule = checkFinalRule(counts);
  const problems = final ? finalRule.problems.map((problem) => `final export: ${problem}`) : [];
  return { fileName, ok: problems.length === 0, final, problems, counts, finalRule };
}

// --- naming an export by its content ------------------------------------------

/**
 * The facts naming reads from an export's text: the participant index from the
 * file's own `session.participantId`, the export time, and the record counts.
 *
 * @param {string} text the file's contents
 * @returns {{ ok: true, participantId: number | null, exportedAt: number | null,
 *   rtlx: number, sus: number } | { ok: false, reason: string }}
 */
export function readExportFacts(text) {
  let parsed;
  try {
    parsed = parseSessionExport(typeof text === 'string' ? text.replace(/^﻿/, '') : text);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
  const id = parsed.session?.participantId;
  const counts = countExport(parsed);
  return {
    ok: true,
    participantId: Number.isInteger(id) && id >= 0 ? id : null,
    exportedAt: Number.isFinite(parsed.exportedAt) ? parsed.exportedAt : null,
    rtlx: counts.rtlx,
    sus: counts.sus,
  };
}

/**
 * The protocol name an export's content calls for, without `.json`:
 * `P-07_final` when it holds the SUS record, `P-07_after-block-k` for k RTLX
 * records (one per completed logged block), `P-07_after-practice` for none.
 * Null when the file carries no participant index.
 *
 * @param {{ participantId: number | null, rtlx: number, sus: number }} facts
 * @returns {string | null}
 */
export function exportBaseName(facts) {
  const id = facts?.participantId;
  if (!Number.isInteger(id) || id < 0) return null;
  const tag = `P-${String(id).padStart(2, '0')}`;
  if (facts.sus > 0) return `${tag}_final`;
  if (!(facts.rtlx > 0)) return `${tag}_after-practice`;
  return `${tag}_after-block-${facts.rtlx}`;
}

/**
 * Plan the content-based renames for this session's new exports. Exports that
 * want the same name are ranked newest first (`exportedAt`, then file time):
 * the newest takes `<base>.json`, the next `<base>_dup1.json`, and so on. A
 * name held by any other file in the folder is skipped over, never reused, so
 * applying the plan overwrites and deletes nothing. The new exports' own
 * current names count as free: the plan is applied through temporary names.
 *
 * @param {{ name: string, participantId: number | null, exportedAt: number | null,
 *   mtimeMs: number, rtlx: number, sus: number }[]} exports this session's exports
 * @param {Iterable<string>} folderNames every name now in the data folder
 * @returns {{ renames: { from: string, to: string }[], unchanged: string[],
 *   skipped: { name: string, reason: string }[] }}
 */
export function planRenames(exports, folderNames) {
  const own = new Set(exports.map((entry) => entry.name.toLowerCase()));
  const used = new Set(
    [...folderNames].map((name) => name.toLowerCase()).filter((name) => !own.has(name)),
  );
  const groups = new Map();
  const skipped = [];
  for (const entry of exports) {
    const base = exportBaseName(entry);
    if (base === null) {
      skipped.push({ name: entry.name, reason: 'no participant index in the file' });
      continue;
    }
    if (!groups.has(base)) groups.set(base, []);
    groups.get(base).push(entry);
  }

  const time = (entry) => (Number.isFinite(entry.exportedAt) ? entry.exportedAt : entry.mtimeMs);
  const renames = [];
  const unchanged = [];
  for (const [base, members] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    members.sort(
      (a, b) =>
        time(b) - time(a) || (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0) || b.name.localeCompare(a.name),
    );
    let index = 0;
    for (const entry of members) {
      let target;
      do {
        target = index === 0 ? `${base}.json` : `${base}_dup${index}.json`;
        index += 1;
      } while (used.has(target.toLowerCase()));
      used.add(target.toLowerCase());
      if (target === entry.name) unchanged.push(entry.name);
      else renames.push({ from: entry.name, to: target });
    }
  }
  return { renames, unchanged, skipped };
}

/**
 * One CSV field, quoted when it has to be; control characters are dropped.
 * @param {unknown} value the value
 * @returns {string}
 */
export function csvField(value) {
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ');
  return /[",]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * The session-log line: timestamp, phase, the clean-profile facts, the export
 * file names (after renaming) and the renames as `old->new`. Only `P-nn_*.json`
 * names are written — the participant index is their only identity — and any
 * other new file is counted, not named.
 *
 * @param {object} input
 * @param {Date} input.at when the session ended
 * @param {string} input.phase the phase
 * @param {string[]} input.files new file names in the data folder
 * @param {{ from: string, to: string }[]} [input.renames] content-based renames
 * @returns {string} the line, without a line break
 */
export function sessionLogLine({ at, phase, files, renames = [] }) {
  const names = files.filter((name) => EXPORT_FILE_PATTERN.test(name));
  const others = files.length - names.length;
  const listed = others > 0 ? [...names, `+${others} other`] : names;
  const moves = renames
    .filter(({ from, to }) => EXPORT_FILE_PATTERN.test(from) && EXPORT_FILE_PATTERN.test(to))
    .map(({ from, to }) => `${from}->${to}`);
  return [at.toISOString(), phase, 'yes', 'yes', listed.join(';'), moves.join(';')]
    .map(csvField)
    .join(',');
}

/**
 * The plain end-of-session summary.
 * @param {object} report what the run found
 * @param {string} report.phase the phase
 * @param {string} report.dataDir the data folder
 * @param {string[]} report.files every new file now in the data folder
 * @param {{ from: string, to: string }[]} report.swept files moved from Downloads
 * @param {string[]} report.incomplete partial downloads left behind
 * @param {ReturnType<typeof validateExport>[]} report.validations one per JSON file
 * @param {string | null} report.logPath where the session line was appended
 * @param {boolean} report.profileDeleted whether the profile folder is gone
 * @param {string} report.profileDir the profile folder
 * @returns {string[]} the lines
 */
export function formatSummary(report) {
  const lines = ['', `Session summary — ${report.phase}`];
  lines.push(`  Data folder: ${report.dataDir}`);

  if (report.files.length === 0) {
    lines.push('  Files saved: none — no Export session JSON reached the data folder.');
  } else {
    lines.push(`  Files saved (${report.files.length}):`);
    for (const name of report.files) lines.push(`    ${name}`);
  }

  if (report.swept.length > 0) {
    lines.push(
      `  WARNING: the download pref did not take — ${report.swept.length} file(s) landed in ` +
        'Downloads and were moved into the data folder:',
    );
    for (const move of report.swept) lines.push(`    ${move.from} -> ${move.to}`);
  }

  for (const name of report.incomplete) {
    lines.push(`  WARNING: ${name} is an unfinished download; export that block again.`);
  }

  const renames = report.renames ?? [];
  if (renames.length > 0) {
    lines.push(`  Renamed by content (${renames.length}):`);
    for (const move of renames) lines.push(`    ${move.from} -> ${move.to}`);
  }
  for (const entry of report.notRenamed ?? []) {
    lines.push(`  NOT renamed: ${entry.name} — ${entry.reason}`);
  }
  const reruns = renames.filter((move) => {
    const match = /_after-block-(\d+)(?:_dup\d+)?\.json$/.exec(move.to);
    return match !== null && Number(match[1]) > BLOCKS_PER_PARTICIPANT;
  });
  if (reruns.length > 0) {
    lines.push(
      `  NOTE: more than ${BLOCKS_PER_PARTICIPANT} RTLX records in ${reruns.map((move) => move.to).join(', ')} — ` +
        'a re-run block (§9.2)? Record which run is analysed on the paper log.',
    );
  }
  if (renames.some((move) => /_dup\d+\.json$/.test(move.to))) {
    lines.push('  NOTE: _dupN files are older exports of the same content state; nothing was deleted.');
  }

  if (report.validations.length > 0) {
    lines.push('  Validation:');
    for (const result of report.validations) {
      if (result.counts === null) {
        lines.push(`    FAIL ${result.fileName} — ${result.problems.join('; ')}`);
        continue;
      }
      const { trials, testTrials, practiceTrials, rtlx, sus } = result.counts;
      const tally =
        `${trials} trials (${testTrials} test, ${practiceTrials} practice), ` +
        `${rtlx} RTLX, ${sus} SUS`;
      let rule;
      if (result.final) {
        rule = result.finalRule.pass
          ? '§10.2 step 13 rule met'
          : `§10.2 step 13 rule NOT met: ${result.finalRule.problems.join('; ')}`;
      } else {
        rule = 'parses';
      }
      lines.push(`    ${result.ok ? 'OK  ' : 'FAIL'} ${result.fileName} — ${tally}; ${rule}`);
    }
  }

  lines.push(report.logPath ? `  Session log: line appended to ${report.logPath}` : '  Session log: not written');
  lines.push(
    report.profileDeleted
      ? '  Temporary profile deleted.'
      : `  WARNING: could not delete the temporary profile ${report.profileDir}; delete it by hand.`,
  );
  if (report.phase === 'smoke') {
    // The testbed takes indices 1–16 only, so the smoke file carries the
    // throwaway index used for it (PILOT-GUIDE uses 16); name what to delete.
    const which = report.files.length > 0 ? `: ${report.files.join(', ')}` : '';
    lines.push(`  Reminder: ${SMOKE_REMINDER}${which}.`);
  }
  lines.push('');
  return lines;
}

// --- process work -------------------------------------------------------------

/**
 * Does `url` answer 200?
 * @param {string} url the page to ask for
 * @returns {Promise<boolean>}
 */
export function probe(url) {
  return new Promise((settle) => {
    const request = httpGet(url, { timeout: PROBE_TIMEOUT_MS }, (response) => {
      response.resume();
      settle(response.statusCode === 200);
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => settle(false));
  });
}

/** @param {number} ms */
function delay(ms) {
  return new Promise((settle) => setTimeout(settle, ms));
}

/**
 * Make sure the testbed answers; start `tools/serve.mjs` when it does not.
 * @param {string} url the page that must answer
 * @param {(line: string) => void} say output
 * @returns {Promise<{ startedByUs: boolean, stop: () => void }>}
 */
export async function ensureServer(url, say) {
  if (await probe(url)) {
    say(`server       already answering at ${url} (left running at the end)`);
    return { startedByUs: false, stop: () => {} };
  }

  const port = new URL(url).port || '80';
  const child = spawn(process.execPath, [SERVE_SCRIPT, `--port=${port}`], {
    cwd: PROJECT_ROOT,
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    if (stderr.length < 4_000) stderr += chunk;
  });
  let exited = false;
  child.on('exit', () => {
    exited = true;
  });
  const stop = () => {
    if (!exited) child.kill();
  };

  const deadline = Date.now() + SERVER_START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (exited) break;
    if (await probe(url)) {
      say(`server       started tools/serve.mjs on port ${port} (stopped at the end)`);
      return { startedByUs: true, stop };
    }
    await delay(SERVER_POLL_MS);
  }
  stop();
  const detail = stderr.trim().split(/\r?\n/).slice(0, 3).join(' / ');
  throw new Error(
    `the testbed server did not answer at ${url}` + (detail ? ` — ${detail}` : ''),
  );
}

/**
 * The files in a folder, with their modification times. A missing folder is empty.
 * @param {string} dir the folder
 * @returns {Promise<{ name: string, mtimeMs: number }[]>}
 */
export async function listFiles(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    try {
      const info = await stat(join(dir, entry.name));
      files.push({ name: entry.name, mtimeMs: info.mtimeMs });
    } catch {
      // Gone between readdir and stat; nothing to report.
    }
  }
  return files;
}

/**
 * Move one file without ever overwriting: copy exclusively, then delete the source.
 * @param {string} from source path
 * @param {string} to destination path (must not exist)
 */
async function moveExclusive(from, to) {
  await copyFile(from, to, fsConstants.COPYFILE_EXCL);
  await unlink(from);
}

/**
 * Apply a `planRenames` plan inside one folder. Every source first moves to a
 * temporary name, so one export's new name can be another's old one; then each
 * moves to its target. Every move is exclusive, so nothing is overwritten, and
 * a move that fails is put back under its original name and reported.
 *
 * @param {string} dir the data folder
 * @param {{ from: string, to: string }[]} renames the plan
 * @param {number} stamp a per-run number for the temporary names
 * @returns {Promise<{ done: { from: string, to: string }[],
 *   failed: { name: string, reason: string }[] }>}
 */
export async function applyRenames(dir, renames, stamp) {
  const done = [];
  const failed = [];
  const staged = [];
  for (const [index, move] of renames.entries()) {
    const temp = `${move.from}.prism-renaming-${stamp}-${index}`;
    try {
      await moveExclusive(join(dir, move.from), join(dir, temp));
      staged.push({ ...move, temp });
    } catch (error) {
      failed.push({ name: move.from, reason: `could not rename — ${error.message}` });
    }
  }
  for (const move of staged) {
    try {
      await moveExclusive(join(dir, move.temp), join(dir, move.to));
      done.push({ from: move.from, to: move.to });
    } catch (error) {
      let where = move.from;
      try {
        await moveExclusive(join(dir, move.temp), join(dir, move.from));
      } catch {
        where = move.temp;
      }
      failed.push({ name: where, reason: `could not rename to ${move.to} — ${error.message}` });
    }
  }
  return { done, failed };
}

/**
 * After Chrome has closed: sweep stray exports out of Downloads, name every new
 * export by its content (§9.1, §10.2), validate each, and append the session
 * line to `data/session-log.csv`. Shared by `runSession` and the pilot console
 * (`tools/pilot/console.mjs`), which also writes files of its own into the data
 * folder; `isSessionFile` keeps those out of the export handling.
 *
 * @param {object} options
 * @param {string} options.phase one of `SESSION_PHASES`
 * @param {string} options.dataRoot the `data/` folder
 * @param {string} options.dataDir the phase's data folder
 * @param {number} options.launchedAt launch time, epoch ms
 * @param {string[]} options.before names in the data folder before launch
 * @param {string | null} options.downloadsDir the sweep's source folder
 * @param {(name: string) => boolean} [options.isSessionFile] which new files are
 *   the session's exports (default: every new file)
 * @returns {Promise<object>} the files, renames, validations and log path
 */
export async function finalizeSession(options) {
  const {
    phase,
    dataRoot,
    dataDir,
    launchedAt,
    before,
    downloadsDir,
    isSessionFile = () => true,
  } = options;

  // New files in the data folder, then the fallback sweep of Downloads.
  const swept = [];
  if (downloadsDir !== null && downloadsDir !== undefined) {
    const stray = selectSweepFiles(await listFiles(downloadsDir), launchedAt);
    for (const name of stray) {
      const taken = (await listFiles(dataDir)).map((entry) => entry.name);
      const target = uniqueFileName(name, taken);
      await moveExclusive(join(downloadsDir, name), join(dataDir, target));
      swept.push({ from: name, to: target });
    }
  }
  const listing = await listFiles(dataDir);
  const fresh = selectNewFiles(listing, launchedAt, before).filter((name) => isSessionFile(name));
  const incomplete = fresh.filter((name) => name.toLowerCase().endsWith('.crdownload'));
  const saved = fresh.filter((name) => !incomplete.includes(name));

  // Name every new export by its content (§9.1, §10.2).
  const mtimes = new Map(listing.map((entry) => [entry.name, entry.mtimeMs]));
  const exportFacts = [];
  const notRenamed = [];
  for (const name of saved.filter((entry) => entry.toLowerCase().endsWith('.json'))) {
    const facts = readExportFacts(await readFile(join(dataDir, name), 'utf8'));
    if (facts.ok) exportFacts.push({ name, mtimeMs: mtimes.get(name) ?? 0, ...facts });
    else notRenamed.push({ name, reason: 'does not parse as a testbed export' });
  }
  const plan = planRenames(exportFacts, listing.map((entry) => entry.name));
  notRenamed.push(...plan.skipped);
  const applied = await applyRenames(dataDir, plan.renames, launchedAt);
  notRenamed.push(...applied.failed);
  const renamedTo = new Map(applied.done.map((move) => [move.from, move.to]));
  const files = saved.map((name) => renamedTo.get(name) ?? name).sort((a, b) => a.localeCompare(b));

  const validations = [];
  for (const name of files.filter((entry) => entry.toLowerCase().endsWith('.json'))) {
    const text = await readFile(join(dataDir, name), 'utf8');
    validations.push(validateExport(text, name));
  }

  const logPath = join(dataRoot, SESSION_LOG_NAME);
  const line = sessionLogLine({ at: new Date(), phase, files, renames: applied.done });
  const header = existsSync(logPath) ? '' : `${SESSION_LOG_HEADER}\n`;
  await appendFile(logPath, `${header}${line}\n`, 'utf8');

  return {
    files,
    swept,
    incomplete,
    renames: applied.done,
    notRenamed,
    validations,
    logPath,
  };
}

/**
 * Run one session end to end. Every path and hook is injectable so the run can
 * be exercised against a throwaway folder; `main()` passes the real ones.
 *
 * @param {object} options
 * @param {string} options.phase one of `SESSION_PHASES`
 * @param {string} [options.dataRoot=DATA_ROOT] the `data/` folder
 * @param {string} [options.url=TESTBED_URL] the page to probe and open
 * @param {string} [options.origin=TESTBED_ORIGIN] origin allowed many downloads
 * @param {string | null} [options.downloadsDir] the sweep's source folder
 * @param {string} [options.tempRoot=os.tmpdir()] where the profile is created
 * @param {Record<string, string | undefined>} [options.env=process.env]
 * @param {(line: string) => void} [options.say] output
 * @param {(child: import('node:child_process').ChildProcess) => void} [options.onLaunched]
 * @returns {Promise<object>} the report `formatSummary` renders
 */
export async function runSession(options) {
  const {
    phase,
    dataRoot = DATA_ROOT,
    url = TESTBED_URL,
    origin = TESTBED_ORIGIN,
    env = process.env,
    downloadsDir = env.USERPROFILE ? win32.join(env.USERPROFILE, 'Downloads') : null,
    tempRoot = tmpdir(),
    say = (line) => process.stdout.write(`session: ${line}\n`),
    onLaunched = null,
  } = options;

  const dataDir = dataDirFor(phase, dataRoot);
  const chrome = findChrome(env, existsSync);
  if (chrome === null) {
    const checked = chromeCandidates(env).map((path) => `  ${path}`).join('\n');
    const none = `  (none of ${CHROME_ROOT_VARIABLES.map((name) => `%${name}%`).join(', ')} is set)`;
    throw new Error(
      `Chrome was not found. Looked for:\n${checked || none}\n` +
        'Install Google Chrome (current stable), then run this again.',
    );
  }

  await mkdir(dataDir, { recursive: true });
  say(`PRISM ${phase} session`);
  say(`data folder  ${dataDir}`);
  say(`Chrome       ${chrome}`);

  const server = await ensureServer(url, say);
  let profileDir = null;
  let interrupts = 0;
  const onInterrupt = () => {
    interrupts += 1;
    if (interrupts === 1) {
      say('Ctrl+C — close the Chrome window to finish; the files are checked after it closes.');
      say('Press Ctrl+C again to stop now without the checks.');
      return;
    }
    server.stop();
    if (profileDir !== null && isOwnProfileDir(profileDir, tempRoot)) {
      try {
        rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      } catch {
        say(`could not delete ${profileDir}; delete it by hand.`);
      }
    }
    process.exit(130);
  };
  process.on('SIGINT', onInterrupt);

  try {
    profileDir = await mkdtemp(join(tempRoot, profilePrefix(new Date())));
    await mkdir(join(profileDir, 'Default'), { recursive: true });
    const preferences = buildPreferences(dataDir, { origin });
    await writeFile(join(profileDir, 'Default', 'Preferences'), JSON.stringify(preferences), 'utf8');
    say(`profile      ${profileDir} (fresh, extensions disabled)`);

    const before = (await listFiles(dataDir)).map((entry) => entry.name);
    const launchedAt = Date.now();
    const child = spawn(chrome, buildChromeArgs(profileDir, url), {
      stdio: 'ignore',
      windowsHide: false,
    });
    const exit = new Promise((settle, fail) => {
      child.once('error', fail);
      child.once('exit', (code) => settle(code));
    });
    say(`Chrome is open on ${url}`);
    say(`Every "Export session JSON" saves into ${dataDir}.`);
    say('Close the Chrome window when the session is over.');
    if (typeof onLaunched === 'function') onLaunched(child);
    await exit;
    say('Chrome closed; checking the files.');

    const checked = await finalizeSession({ phase, dataRoot, dataDir, launchedAt, before, downloadsDir });
    return { phase, dataDir, ...checked, profileDir };
  } finally {
    process.off('SIGINT', onInterrupt);
    server.stop();
    if (profileDir !== null && isOwnProfileDir(profileDir, tempRoot)) {
      // Chrome's crash handler can hold a file for a moment after the browser exits.
      await rm(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }).catch(
        () => {},
      );
    }
  }
}

/** Command-line entry point. */
async function main() {
  const selection = parsePhase(process.argv.slice(2));
  if (!selection.ok) {
    process.stderr.write(
      `session: ${selection.message}\n` +
        'session: npm run session:smoke | npm run session:pilot | npm run session:study\n',
    );
    process.exitCode = 1;
    return;
  }
  try {
    const report = await runSession({ phase: selection.phase });
    const profileDeleted = !existsSync(report.profileDir);
    for (const line of formatSummary({ ...report, profileDeleted })) {
      process.stdout.write(`${line}\n`);
    }
    if (report.validations.some((result) => !result.ok) || !profileDeleted) {
      process.exitCode = 1;
    }
  } catch (error) {
    process.stderr.write(`session: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

// Run only when executed directly; importing this file (the unit tests) must
// not start a server or a browser.
const runDirectly =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly) {
  main();
}
