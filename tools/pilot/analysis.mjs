/**
 * PRISM pilot console — the numbers (pure functions, no I/O, unit-tested).
 *
 * Three sources feed a pilot record:
 *   1. the testbed's own exports (`P-nn_after-block-k.json`, `P-nn_final.json`);
 *   2. the console's press observer, which sees every right-press on the
 *      testbed page — trial or not — the half of PILOT-GUIDE §6.2 an export
 *      cannot hold (§8.2 caveat);
 *   3. what the operator types.
 *
 * Every count here uses the thresholds the engine itself uses (10 px arm gate,
 * 34 px token), imported rather than restated, and §8.2's counts reproduce the
 * guide's one-liner exactly.
 */

import { DEFAULT_TOKEN_THRESHOLD_PX } from '../../src/engine/tokenizer.js';
import { DEFAULT_MOVE_THRESHOLD_PX } from '../../src/engine/trigger-controller.js';
import { COMMANDS, commandIdFor } from '../../src/testbed/commands.js';
import { EXECUTED_NONE } from '../../src/testbed/logger.js';
import { blockOrderFor, orderingIndexFor } from '../../src/testbed/ordering.js';
import { auditSession } from '../replay/replay.mjs';

/** The arm gate: a press that travels more than this keeps no browser menu. */
export const MENU_PX = DEFAULT_MOVE_THRESHOLD_PX;

/** A direction token needs more than this. */
export const TOKEN_PX = DEFAULT_TOKEN_THRESHOLD_PX;

/** What a complete pilot session holds (PILOT-GUIDE §8.1). */
export const COMPLETE_SESSION = Object.freeze({ trialRecords: 112, questionnaires: 5, blocks: 4 });

/** One block's records: 4 practice trials and 24 logged ones. */
export const TRIALS_PER_BLOCK = COMPLETE_SESSION.trialRecords / COMPLETE_SESSION.blocks;

/** Practice trials per block (the console sets 4; guide §5 step 6). */
export const PRACTICE_TRIALS = 4;

/** Logged trials per block. */
export const LOGGED_TRIALS = TRIALS_PER_BLOCK - PRACTICE_TRIALS;

/**
 * Did a block run its own 4 practice trials and 24 logged ones, in its own
 * condition (guide §5 step 6, §5.5)? Totals can add up while a block's shape
 * does not — practice run twice in one block and not at all in the next.
 * @param {object[]} trials an export's trials
 * @param {string} condition the block's condition
 * @returns {string[]} deviations, empty when the block ran as written
 */
export function blockShape(trials, condition) {
  const mine = (Array.isArray(trials) ? trials : []).filter((trial) => trial.condition === condition);
  const practice = mine.filter((trial) => trial.phase === 'practice').length;
  const logged = mine.filter((trial) => trial.phase === 'test').length;
  const out = [];
  if (practice !== PRACTICE_TRIALS) {
    const why =
      practice > PRACTICE_TRIALS
        ? ' — practice ran again; guide §5.5: it ends after 4, however it went'
        : practice === 0
          ? ' — the logged trials started with no practice'
          : '';
    out.push(`${practice} practice trials in ${condition} (${PRACTICE_TRIALS} expected${why})`);
  }
  if (logged !== LOGGED_TRIALS) out.push(`${logged} logged trials in ${condition} (${LOGGED_TRIALS} expected)`);
  return out;
}

/**
 * What the final export should hold when some blocks were skipped. The testbed
 * asks its final questionnaire (SUS) only after four completed blocks, so a
 * session with a skipped block ends on its last block's ratings and has no SUS.
 * `extraTrials` are records the skipped blocks left behind (practice run
 * before the skip), which the file keeps.
 * @param {{ ran: number, extraTrials?: number }} shape
 * @returns {{ trialRecords: number, questionnaires: number, blocks: number }}
 */
export function expectedSession({ ran, extraTrials = 0 }) {
  return {
    trialRecords: ran * TRIALS_PER_BLOCK + extraTrials,
    questionnaires: ran + (ran === COMPLETE_SESSION.blocks ? 1 : 0),
    blocks: ran,
  };
}

/**
 * The pilot's slots. Piloters 1–4 cover the four block orders (guide §2 rule 6);
 * more piloters continue the same cycle (5 runs order 1 again, and so on). The
 * testbed takes indices 1–16, and 16 is the bench check's throwaway, so 1–15.
 */
export const PILOT_SLOTS = Object.freeze(Array.from({ length: 15 }, (_, i) => i + 1));

/** The guide-on conditions. */
export const GUIDE_ON = Object.freeze(['B', 'D']);

/** The command label, by id, from the testbed's own table. */
export const LABELS = Object.freeze(Object.fromEntries(COMMANDS.map((command) => [command.id, command.label])));

/** The three Copy… commands and the context each belongs to (guide §7.4). */
export const COPY_FAMILY = Object.freeze({ copy: 'selection', 'copy-link': 'link', 'copy-image': 'image' });

/**
 * The §7.2 trackpad probe, in the guide's order. `guide` is a phrase each item
 * of the guide's list must contain, checked at start-up.
 */
export const TRACKPAD_PROBE = Object.freeze([
  { context: 'page', tokens: ['D'], command: 'scroll-to-bottom', guide: 'Scroll to bottom' },
  { context: 'page', tokens: ['U'], command: 'scroll-to-top', guide: 'Scroll to top' },
  { context: 'link', tokens: ['D'], command: 'open-in-background-tab', guide: 'Open in background tab' },
  { context: 'link', tokens: ['L'], command: 'copy-link', guide: 'Copy link' },
  { context: 'image', tokens: ['D'], command: 'save-image', guide: 'Save image' },
  { context: 'selection', tokens: ['L'], command: 'copy', guide: '→ Copy' },
  { context: 'page', tokens: ['D', 'R'], command: 'close-tab', guide: 'Close tab' },
  { context: 'page', tokens: ['U', 'R'], command: 'new-tab', guide: 'New tab' },
].map((step) => Object.freeze(step)));

/** The six page plates §7.5 expects while holding still (guide §7.5, first box). */
export const PAGE_PLATES = Object.freeze(['scroll-to-bottom', 'close-tab', 'scroll-to-top', 'new-tab', 'back', 'forward']);

/** How many presses a probe stroke gets before it counts as "never worked". */
export const PROBE_ATTEMPTS = 3;

/**
 * Check the probe plan against the testbed's vocabulary and the guide's list,
 * so a change to either cannot leave the console asking for the wrong stroke.
 * @param {string[]} guideItems the guide's §7.2 list
 * @returns {string[]} problems, empty when sound
 */
export function checkProbePlan(guideItems) {
  const problems = [];
  if (!Array.isArray(guideItems) || guideItems.length !== TRACKPAD_PROBE.length) {
    problems.push(`the guide lists ${guideItems?.length ?? 0} trackpad strokes, the console ${TRACKPAD_PROBE.length}`);
    return problems;
  }
  TRACKPAD_PROBE.forEach((step, index) => {
    const id = commandIdFor(step.context, step.tokens);
    if (id !== step.command) {
      problems.push(`stroke ${index + 1}: ${step.context} ${step.tokens.join(',')} runs ${id}, not ${step.command}`);
    }
    if (!guideItems[index].includes(step.guide)) {
      problems.push(`stroke ${index + 1}: the guide's item does not name "${step.guide}"`);
    }
  });
  for (const id of PAGE_PLATES) {
    if (!LABELS[id]) problems.push(`no command "${id}"`);
  }
  return problems;
}

// --- strokes -------------------------------------------------------------------

/**
 * The farthest a stroke got from its first point, in CSS px.
 * @param {{x: number, y: number}[] | null | undefined} path
 * @returns {number | null} null for an empty path
 */
export function maxTravel(path) {
  if (!Array.isArray(path) || path.length === 0) return null;
  const origin = path[0];
  let max = 0;
  for (const point of path) {
    const distance = Math.hypot(point.x - origin.x, point.y - origin.y);
    if (distance > max) max = distance;
  }
  return max;
}

/**
 * §7.1's three bands: menu kept (≤ 10 px), dead band (10–34 px), gesture (> 34 px).
 * @param {number} travel px
 * @returns {'menu' | 'deadband' | 'gesture'}
 */
export function classifyTravel(travel) {
  if (!(travel > MENU_PX)) return 'menu';
  if (!(travel > TOKEN_PX)) return 'deadband';
  return 'gesture';
}

/**
 * PILOT-GUIDE §8.2, the same counts as the guide's one-liner: every trial in
 * the file, practice included.
 * @param {object} parsed a parsed export
 * @returns {object}
 */
export function guideCounts(parsed) {
  const trials = Array.isArray(parsed?.trials) ? parsed.trials : [];
  let menu = 0;
  let band = 0;
  let gesture = 0;
  let guide = 0;
  let copyMiss = 0;
  const bandValues = [];
  for (const trial of trials) {
    if (trial.guideOnsetAt !== null && trial.guideOnsetAt !== undefined) guide += 1;
    if (trial.promptedCommand === 'copy' && trial.resolvedContext !== 'selection') copyMiss += 1;
    const travel = maxTravel(trial.strokePath);
    if (travel === null) continue;
    if (travel <= MENU_PX) menu += 1;
    else if (travel <= TOKEN_PX) {
      band += 1;
      bandValues.push(Number(travel.toFixed(1)));
    } else gesture += 1;
  }
  return {
    trials: trials.length,
    questionnaires: Array.isArray(parsed?.questionnaires) ? parsed.questionnaires.length : 0,
    menuKept: menu,
    deadBand: band,
    deadBandPx: bandValues,
    gesture,
    guideOnsets: guide,
    copyMiss,
  };
}

/**
 * The guide's four printed lines for §8.2, from `guideCounts`.
 * @param {string} name the file
 * @param {object} counts `guideCounts` result
 * @returns {string[]}
 */
export function formatGuideCounts(name, counts) {
  return [
    `file ${name}`,
    ` trials ${counts.trials}  questionnaires ${counts.questionnaires}`,
    ` presses: menu-kept ${counts.menuKept}  DEAD BAND 10-34px ${counts.deadBand} [${counts.deadBandPx.join(' ')}]  real gesture ${counts.gesture}`,
    ` guide onset recorded on ${counts.guideOnsets} trials`,
    ` copy prompts started on a non-selection target ${counts.copyMiss}`,
  ];
}

/**
 * Split a session's trials into blocks: each run of consecutive trials with the
 * same phase and condition is one block, in the order they ran.
 * @param {object[]} trials
 * @returns {{ phase: string, condition: string, trials: object[] }[]}
 */
export function splitBlocks(trials) {
  const blocks = [];
  for (const trial of Array.isArray(trials) ? trials : []) {
    const last = blocks[blocks.length - 1];
    if (last && last.phase === trial.phase && last.condition === trial.condition) last.trials.push(trial);
    else blocks.push({ phase: trial.phase, condition: trial.condition, trials: [trial] });
  }
  return blocks;
}

/**
 * What one block's records say — the export half of the §6.3 sheet and the
 * §7.4 tally, plus the stop rules an export can show.
 * @param {{ phase: string, condition: string, trials: object[] }} block
 * @returns {object}
 */
export function blockFindings(block) {
  const trials = block.trials;
  const guideOn = GUIDE_ON.includes(block.condition);
  const onsets = trials.filter((trial) => trial.guideOnsetAt !== null && trial.guideOnsetAt !== undefined).length;
  const copyWrong = { copy: 0, 'copy-link': 0, 'copy-image': 0 };
  let menu = 0;
  let band = 0;
  let gesture = 0;
  let noCommand = 0;
  for (const trial of trials) {
    const home = COPY_FAMILY[trial.promptedCommand];
    if (home && trial.resolvedContext !== home) copyWrong[trial.promptedCommand] += 1;
    if (trial.executedCommand === null || trial.executedCommand === undefined || trial.executedCommand === EXECUTED_NONE) noCommand += 1;
    const travel = maxTravel(trial.strokePath);
    if (travel === null) continue;
    const kind = classifyTravel(travel);
    if (kind === 'menu') menu += 1;
    else if (kind === 'deadband') band += 1;
    else gesture += 1;
  }
  const defects = [];
  const warnings = [];
  if (!guideOn && onsets > 0) {
    defects.push(`the guide was recorded on ${onsets} trial(s) of a guide-off block (${block.condition}) — guide §12: stop`);
  }
  if (guideOn && block.phase === 'test' && onsets === 0) {
    warnings.push(
      `no guide onset in a whole guide-on block (${block.condition}) — if they paused clearly, that is a guide §12 stop`,
    );
  }
  return {
    phase: block.phase,
    condition: block.condition,
    trials: trials.length,
    guideOn,
    guideOnsets: onsets,
    copyWrong,
    noCommand,
    menuKept: menu,
    deadBand: band,
    gesture,
    defects,
    warnings,
  };
}

/**
 * The §8.1 completeness check, read off the replay tool's own audit.
 * @param {object} parsed a parsed export
 * @param {string} origin its file name
 * @param {object} [options]
 * @param {boolean} [options.final] hold it to the complete-session numbers
 * @param {object} [options.expected] `expectedSession()` when blocks were skipped
 * @returns {{ ok: boolean, audit: object, problems: string[], lines: string[] }}
 */
export function completeness(parsed, origin, options = {}) {
  const audit = auditSession(parsed, origin);
  const problems = [];
  if (audit.incomplete.length > 0) problems.push(`INCOMPLETE ${audit.incomplete.length} — guide §8.1: a finding, report it`);
  if (audit.fieldDrift) problems.push('the record fields differ from the testbed schema');
  if (audit.consentAffirmed !== true) problems.push('consent is not recorded as affirmed');
  if (options.final) {
    const expected = options.expected ?? COMPLETE_SESSION;
    const shape = options.expected ? `a session of ${expected.blocks} blocks has` : 'a complete session has';
    if (audit.trialCount !== expected.trialRecords) {
      problems.push(`${audit.trialCount} trial records (${shape} ${expected.trialRecords})`);
    }
    if (audit.questionnaireCount !== expected.questionnaires) {
      problems.push(`${audit.questionnaireCount} questionnaires (${shape} ${expected.questionnaires})`);
    }
    if (audit.trialCount > 0 && audit.conditionalEmpty >= audit.trialCount) {
      problems.push(`guideOnsetAt null on ${audit.conditionalEmpty} of ${audit.trialCount} — the guide was never recorded`);
    }
  }
  const lines = [
    `trial records ${audit.trialCount} (${audit.practice} practice, ${audit.test} test)`,
    `questionnaires ${audit.questionnaireCount}`,
    `guideOnsetAt null ${audit.conditionalEmpty} of ${audit.trialCount}`,
    `INCOMPLETE ${audit.incomplete.length}`,
  ];
  return { ok: problems.length === 0, audit, problems, lines };
}

// --- the live press observer --------------------------------------------------

/**
 * Tally the observer's presses the way §6.2 asks: menu opened normally, and
 * "nothing happened at all" — no menu, no effect — split into the dead band
 * (10–34 px) and the rest (a stroke past 34 px that ran nothing).
 * @param {object[]} presses observer records
 * @returns {object}
 */
export function tallyPresses(presses) {
  const tally = {
    presses: 0,
    menuOpened: 0,
    deadBand: 0,
    deadBandPx: [],
    nothingPastToken: 0,
    commands: 0,
    inTrial: 0,
    outsideTrial: 0,
  };
  for (const press of Array.isArray(presses) ? presses : []) {
    tally.presses += 1;
    if (press.inBlock) tally.inTrial += 1;
    else tally.outsideTrial += 1;
    if (press.effect) {
      tally.commands += 1;
      continue;
    }
    if (press.menuOpened) {
      tally.menuOpened += 1;
      continue;
    }
    const kind = classifyTravel(press.travel);
    if (kind === 'deadband') {
      tally.deadBand += 1;
      tally.deadBandPx.push(Number(press.travel.toFixed(1)));
    } else if (kind === 'gesture') tally.nothingPastToken += 1;
  }
  return tally;
}

/**
 * Group presses by the block they happened in (`block` = 1–4, or null for
 * between blocks), each tallied.
 * @param {object[]} presses
 * @returns {{ block: number | null, tally: object }[]}
 */
export function tallyByBlock(presses) {
  const groups = new Map();
  for (const press of Array.isArray(presses) ? presses : []) {
    const key = Number.isInteger(press.block) ? press.block : null;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(press);
  }
  return [...groups]
    .sort(([a], [b]) => (a ?? 99) - (b ?? 99))
    .map(([block, list]) => ({ block, tally: tallyPresses(list) }));
}

/**
 * Which command a press ran, read off the testbed's effect banner. Most
 * commands announce their own label; the three Copy… commands all announce
 * "Copied" (or "Copy failed" when the browser refuses the clipboard, which the
 * guide §11 calls not a fault), and the open-in-a-tab family announces "Open in
 * new tab" — those are told apart the way the testbed tells them apart, by what
 * the press started on.
 * @param {object} press an observer record
 * @returns {string | null} a command id, or null when nothing ran
 */
export function commandOfPress(press) {
  const effect = press?.effect;
  if (!effect) return null;
  const title = String(effect.title ?? '').trim().toLowerCase();
  const where = press.selection ? 'selection' : press.context;
  if (title === 'copied' || title === 'copy failed') {
    if (where === 'selection') return 'copy';
    if (where === 'link') return 'copy-link';
    if (where === 'image') return 'copy-image';
    return null;
  }
  if (title === 'open in new tab' || title === 'open in tab') {
    if (where === 'image') return 'open-image-in-tab';
    const detail = String(effect.detail ?? '');
    if (/wiktionary/i.test(detail)) return 'define';
    if (/duckduckgo/i.test(detail)) return 'search-this';
    return null;
  }
  const match = Object.entries(LABELS).find(([, label]) => label.toLowerCase() === title);
  return match ? match[0] : null;
}

/**
 * Did a press run the command a probe step asked for?
 * @param {object} press an observer record
 * @param {string} commandId the expected command
 * @returns {boolean}
 */
export function pressRan(press, commandId) {
  return commandOfPress(press) === commandId;
}

/**
 * A probe step's verdict from its attempts: first time, second attempt (or
 * later), or never.
 * @param {object[]} attempts the presses made for this step, in order
 * @param {string} commandId the expected command
 * @returns {{ result: 'first' | 'retry' | 'never', attempts: number, deadBand: number, ranInstead: string[] }}
 */
export function probeVerdict(attempts, commandId) {
  const list = Array.isArray(attempts) ? attempts : [];
  const hit = list.findIndex((press) => pressRan(press, commandId));
  const deadBand = list.filter(
    (press) => !press.effect && !press.menuOpened && classifyTravel(press.travel) === 'deadband',
  ).length;
  const ranInstead = list
    .slice(0, hit < 0 ? list.length : hit)
    .filter((press) => press.effect)
    .map((press) => LABELS[commandOfPress(press)] ?? press.effect.title);
  let result = 'never';
  if (hit === 0) result = 'first';
  else if (hit > 0) result = 'retry';
  return { result, attempts: hit < 0 ? list.length : hit + 1, deadBand, ranInstead };
}

/**
 * Did the piloter pause again after the first direction (guide §7.5)? A pause
 * the observer saw while the guide's trail showed exactly one direction.
 * @param {object} press an observer record
 * @returns {boolean}
 */
export function pausedAfterFirstDirection(press) {
  const pauses = Array.isArray(press?.pauses) ? press.pauses : [];
  return pauses.some((pause) => typeof pause.trail === 'string' && pause.trail.split(',').filter(Boolean).length === 1);
}

/**
 * Did the guide's plate for `commandId` ever read "release now" in this press?
 * @param {object} press an observer record
 * @param {string} commandId
 * @returns {boolean}
 */
export function sawReleaseNow(press, commandId) {
  const frames = Array.isArray(press?.guideFrames) ? press.guideFrames : [];
  return frames.some((frame) =>
    (frame.entries ?? []).some((entry) => entry.command === commandId && entry.release === true),
  );
}

// --- slots and names -------------------------------------------------------------

/**
 * The piloter number to run next: the lowest slot (1–15) with no file of its own
 * in the pilot folder.
 * @param {string[]} names the pilot folder's file names
 * @returns {number | null} null when every slot is used
 */
export function nextPiloter(names) {
  return PILOT_SLOTS.find((slot) => !slotUsed(names, slot)) ?? null;
}

/**
 * Does the pilot folder already hold a file for this slot?
 * @param {string[]} names
 * @param {number} slot 1–15
 * @returns {boolean}
 */
export function slotUsed(names, slot) {
  const tag = participantTag(slot);
  return (names ?? []).some((name) => name.startsWith(`${tag}_`) || name.startsWith(`${tag}.`));
}

/**
 * A pilot record from a run that closed before consent: it holds nothing, so
 * its slot is still free (the next run of that slot replaces it).
 * @param {object | null} record a parsed `P-0n.pilot-record.json`
 * @returns {boolean}
 */
export function isUnstartedRecord(record) {
  if (record === null || typeof record !== 'object') return false;
  const consented = Number.isFinite(record.times?.consent?.finished);
  const exported = Array.isArray(record.exports) && record.exports.length > 0;
  return !consented && !exported;
}

/**
 * `P-01` for 1.
 * @param {number} index 1–16
 * @returns {string}
 */
export function participantTag(index) {
  return `P-${String(index).padStart(2, '0')}`;
}

/**
 * Every file in a folder that belongs to one participant (the withdrawal set).
 * @param {string[]} names
 * @param {number} index
 * @returns {string[]}
 */
export function filesOf(names, index) {
  const tag = participantTag(index);
  return (names ?? []).filter((name) => name.startsWith(`${tag}_`) || name.startsWith(`${tag}.`));
}

/**
 * The piloter's block order and what each block is.
 * @param {number} index participant index
 * @returns {{ orderingIndex: number, order: string[] }}
 */
export function planFor(index) {
  const orderingIndex = orderingIndexFor(index);
  return { orderingIndex, order: [...blockOrderFor(orderingIndex)] };
}

/**
 * Is this URL off the machine? Anything that is not loopback, or an in-page
 * scheme, is (guide §8.3, §12).
 * @param {string} url
 * @returns {boolean}
 */
export function isOffMachine(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (['data:', 'blob:', 'about:', 'chrome:', 'devtools:', 'chrome-error:'].includes(parsed.protocol)) return false;
  return !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
}

/**
 * Minutes between two epoch-ms stamps, one decimal, or null.
 * @param {number | null} from
 * @param {number | null} to
 * @returns {number | null}
 */
export function minutes(from, to) {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.round(((to - from) / 60000) * 10) / 10;
}

/**
 * The calendar date on this machine's clock, YYYY-MM-DD. Not toISOString(): that is
 * the UTC date, a day ahead for any session started after 19:00 Eastern (P-02).
 */
export function localDate(ms) {
  const d = new Date(ms);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
