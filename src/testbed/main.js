/**
 * PRISM testbed — the wiring (task P3-T6).
 *
 * This is the one file that knows about all the others. Everything it needs
 * already exists and is verified; nothing here reimplements any of it:
 *
 *   src/engine/context-resolver.js   FR-06 — the context at press, by DOM walk
 *   src/engine/engine.js             FR-01…FR-05, FR-09 — capture and commit
 *   src/testbed/commands.js          FR-08 — the 16 commands and their effects
 *   src/testbed/conditions.js        FR-15 — the live 2 × 2, latched per stroke
 *   src/testbed/trial-engine.js      FR-16 — one prompt per trial, advancement
 *   src/testbed/logger.js            FR-17, NFR-07 — the record and the gate
 *   src/testbed/export.js            FR-19 — one JSON file, downloaded locally
 *   src/testbed/panel.js             FR-15, FR-19, FR-20 — the operator surface
 *
 * THE PRESS PATH — where the Phase 2 placeholder used to be
 *
 * Phase 2 handed the engine a context it was simply told. It no longer is. A
 * `pointerdown` listener is installed on the content box **before** the engine
 * attaches, so it runs first:
 *
 *   1. `context-resolver.js` resolves the real context from the press target
 *      and the live selection — selection > image > link > page (FR-06, A-7).
 *   2. The trial engine latches that context together with the active
 *      condition (`conditions.js`), which is what the trial record will carry.
 *   3. `engine.setContext(latch.matchingContext)` gives the engine the column
 *      to match against — the resolved context in C/D, the page column in A/B
 *      (A-4). The engine stays condition-blind and resolver-blind.
 *
 * The controller reads its context at press, so by the time it does, the real
 * one is already in place.
 *
 * NO NETWORK (SRS §5.4, NFR-09)
 *
 * Nothing here fetches anything. `createDomEffects` is constructed with
 * `openRealPages: false`, so *define*, *search this* and *open image in new
 * tab* announce the URL they would open instead of opening it: no tab is
 * spawned, no request leaves the machine. The page's own assets are one local
 * stylesheet and inline SVG. Export is Blob → object URL → anchor → revoke,
 * which never touches the network either.
 *
 * THE GUIDE PATH (Phase 4, P4-T9; press-and-hold and the cancel, P4-T12)
 *
 *   src/testbed/guide.js          FR-10, FR-11, FR-13 — the dwell and the bloom
 *   src/testbed/guide-prune.js    FR-12, FR-24 — the rebuild, and the reset
 *   src/testbed/instrumentation.js NFR-01, NFR-02 — always-on timings
 *   src/testbed/questionnaires.js FR-18, NFR-05 — RTLX per block, SUS at end
 *
 * Three listeners carry it, and none of them re-derives anything the engine
 * already knows:
 *
 *   press    the `pointerdown` point is kept as the guide's anchor and only
 *            ever that (DECISIONS OQ-1); the pruner's stroke opens on the same
 *            `matchingContext` the engine was just given, so the prefix is
 *            tracked from the first token whether or not a dwell ever blooms;
 *            and the dwell watcher is armed **here**, at the press, not at
 *            FR-01's arm (FR-10 as amended) — press-and-wait is the natural
 *            instinct, and arming on the arm hid the guide from exactly the
 *            hesitant participant it exists for (AUDIT-P4 lead finding).
 *   move     every sample is fed to the renderer, armed or not. Under 5 px for
 *            250 ms and it blooms at the node the pruner is holding (FR-11);
 *            back within 10 px of the press origin and the prefix resets to
 *            root (FR-24).
 *   token    the engine's own `onToken` drives the prune (FR-12). There is no
 *            second tokenizer here, and nothing polls for a change.
 *
 * FR-02 IS NOT TOUCHED BY ANY OF THAT, and it is the part to get right. A
 * release with 10 px or less of movement opens the native context menu *even
 * when the guide bloomed during the hold*: nothing here calls `preventDefault`,
 * and the trigger controller's menu gate still sees only distance. Suppressing
 * the menu once a guide is visible was considered and rejected — it would widen
 * the measured 10–34 px dead band into "any press held a quarter-second also
 * loses its menu" (DECISIONS, Approved 1).
 *
 * THE CANCEL IS THE ENGINE'S OWN RESET (FR-24)
 *
 * A return-to-origin calls `engine.resetSequence(origin)`, so the engine's
 * tokenizer drops the tokens the path spelled so far — the opposite token that
 * coming back emits included — and FR-04's duplicate-suppression memory with
 * them, and re-anchors on the press origin. The stroke is not ended and capture
 * is not re-armed: the button is still down and the next token is emitted
 * whatever direction it is, including the direction the return travelled.
 *
 * That last part is the whole reason the reset belongs to the engine. Slicing
 * the engine's sequence here would leave FR-04 still remembering the return's
 * token, so returning upward and then drawing `U` would emit nothing and the
 * cancel would silently eat the participant's next stroke. There is therefore
 * one mechanism, not two: the engine is the authority on the sequence, before
 * and after a cancel, and what it hands to `onToken`, `onCommand` and
 * `onResult` is already the part that counts.
 *
 * In conditions A and C `conditionModel.isGuideAllowed()` answers false, so the
 * renderer arms no timer and no layer is ever created — not created, not
 * hidden (FR-13). FR-17 field 13, the guide onset, is written by the one call
 * the bloom makes to `conditionModel.requestGuide()`, so it stays null on every
 * trial where no guide was shown.
 *
 * FR-17 field 14 — WHICH KIND OF BLOOM IT WAS
 *
 * The same bloom also reports *why* it happened: `press-hold` when the dwell ran
 * from the press before FR-01's capture armed (the participant did not know what
 * to do before attempting anything) or `mid-stroke` when it ran during capture
 * (they started, then got stuck). The renderer decides it — this module tells it
 * what "armed" means by handing it `engine.getState()` — and `handleGuideShown`
 * latches it for the stroke. The record path from the condition model's latch
 * through `trial-engine.js` carries the onset but not its cause, so the latch is
 * handed to the logger as its `getGuideTrigger` source and read at the one
 * moment the record is written. It is cleared at every press, so it is null on
 * exactly the trials whose onset is null — the two are conditional on the same
 * guide and must never disagree.
 *
 * TESTABILITY
 *
 * Every DOM handle is injected. `createTestbed()` takes a document, a window
 * and the resolved element map; `bootstrap()` is the thin browser entry that
 * collects those from the real page. Under Node the whole session runs against
 * a shim.
 */

import { createContextResolver } from '../engine/context-resolver.js';
import { STATE_CAPTURING, STATE_IDLE, createEngine } from '../engine/engine.js';
import {
  commandsForContext,
  createCommandRunner,
  createDomEffects,
  createVocabularyTrie,
} from './commands.js';
import {
  CONDITION_IDS,
  createConditionModel,
  usesFixedVocabulary,
} from './conditions.js';
import { downloadSession } from './export.js';
import { createGuidePruner } from './guide-prune.js';
import {
  GUIDE_IDLE,
  HIDE_ABANDONED,
  HIDE_RELEASE,
  createGuideRenderer,
} from './guide.js';
import { createInstrumentation } from './instrumentation.js';
import { PHASE_PRACTICE, PHASE_TEST, createSessionLogger } from './logger.js';
import {
  BLOCKS_PER_PARTICIPANT,
  MAX_ORDERING_INDEX,
  MAX_PARTICIPANT_INDEX,
  blockOrderFor,
  orderingIndexFor,
} from './ordering.js';
import {
  CONDITION_APPLIED,
  CONDITION_NEEDS_CONFIRM,
  CONDITION_REJECTED,
  EXPORT_ERROR,
  EXPORT_IDLE,
  EXPORT_SAVED,
  EXPORT_WORKING,
  LOGGED_TRIALS_PER_BLOCK,
  PANEL_ELEMENT_IDS,
  createExperimenterPanel,
} from './panel.js';
import {
  INSTRUMENT_RTLX,
  INSTRUMENT_SUS,
  createQuestionnaireSession,
  renderQuestionnaire,
} from './questionnaires.js';
import { createTrialEngine } from './trial-engine.js';

/** The four target contexts a trial may prompt, in SRS §3.2 table order. */
const TARGET_CONTEXTS = Object.freeze(['page', 'link', 'image', 'selection']);

/** The secondary button — the trigger is a right-drag (DECISIONS Q1). */
const SECONDARY_BUTTON = 2;

/**
 * Banner states, LOFI-LAYOUT §3. A block that has ended leaves the banner in
 * `idle` — the "no block running" state — carrying the block-finished line as
 * its second row. Phase 3 carried a defect where the end of a block left the
 * banner painting trial-shaped text, which read as a live trial when nothing
 * was running and misled the operator about the state of the study (P4-T5).
 */
const BANNER_IDLE = 'idle';
const BANNER_PROMPT = 'prompt';

/** The LOFI §3 "no block running" headline — never a command name. */
const BANNER_IDLE_COMMAND = 'No block is running';

/** What the idle banner says on its second row when nothing has run yet. */
const BANNER_WAITING = 'Waiting for the experimenter.';

/**
 * Every element `bootstrap()` needs, keyed by the name this module uses. The
 * panel's own handles are folded in, so one list covers the whole page and the
 * integration test can build its shim from it directly.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const TESTBED_ELEMENT_IDS = Object.freeze({
  surface: 'testbed-content',
  banner: 'prompt-banner',
  promptCommand: 'prompt-command',
  promptContext: 'prompt-context',
  promptPractice: 'prompt-practice',

  consentGate: 'consent-gate',
  consentAffirm: 'consent-affirm',
  consentStart: 'consent-start',
  consentStatus: 'consent-status',

  // FR-18 / NFR-05: the participant-facing questionnaire surface. The form
  // itself is built by `questionnaires.js` into the mount below.
  questionnaireGate: 'questionnaire-gate',
  questionnaireMount: 'questionnaire-mount',
  questionnaireContinue: 'questionnaire-continue',

  ...PANEL_ELEMENT_IDS,
});

/**
 * Resolve every handle in `TESTBED_ELEMENT_IDS` from a document.
 *
 * @param {object} doc a document, or anything with `getElementById`
 * @returns {Record<string, object>} the handle map
 */
export function collectElements(doc) {
  if (doc === null || typeof doc !== 'object' || typeof doc.getElementById !== 'function') {
    throw new TypeError('collectElements: a document with getElementById is required');
  }
  /** @type {Record<string, object>} */
  const elements = {};
  const missing = [];
  for (const [key, id] of Object.entries(TESTBED_ELEMENT_IDS)) {
    const element = doc.getElementById(id);
    if (element === null || element === undefined) missing.push(id);
    else elements[key] = element;
  }
  if (missing.length > 0) {
    throw new Error(`collectElements: index.html is missing #${missing.join(', #')}`);
  }
  return elements;
}

// --- trial sequences (STUDY-PROTOCOL §3.2, §3.3, §3.4) ----------------------

/**
 * @param {ReadonlyArray<string>} parts strings to fold into one seed
 * @returns {number} a 32-bit seed
 */
function seedFrom(parts) {
  let hash = 2166136261;
  for (const part of parts) {
    for (let index = 0; index < part.length; index += 1) {
      hash ^= part.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
  }
  return hash >>> 0;
}

/**
 * A small deterministic generator, so every participant's sequence is
 * reproducible from the exported log (protocol §3.4: orders are frozen, not
 * re-rolled per session).
 *
 * @param {number} seed the 32-bit seed
 * @returns {() => number} a generator in [0, 1)
 */
function createRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * @param {ReadonlyArray<object>} items the pool
 * @param {() => number} rng the generator
 * @returns {object[]} a shuffled copy
 */
function shuffle(items, rng) {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [out[index], out[swap]] = [out[swap], out[index]];
  }
  return out;
}

/**
 * Protocol §3.4's two ordering constraints: no two consecutive trials prompt
 * the same command, and the target context changes at least once every three
 * trials (so no three consecutive trials share a context).
 *
 * @param {ReadonlyArray<object>} placed the sequence so far
 * @param {object} candidate the cell being considered
 * @returns {boolean} whether the candidate may go next
 */
function accepts(placed, candidate) {
  const last = placed[placed.length - 1];
  if (last !== undefined && last.command === candidate.command) return false;
  const previous = placed[placed.length - 2];
  if (
    last !== undefined &&
    previous !== undefined &&
    last.context === candidate.context &&
    previous.context === candidate.context
  ) {
    return false;
  }
  return true;
}

/**
 * Order a block's cells under the §3.4 constraints, deterministically.
 *
 * @param {ReadonlyArray<object>} cells the block's `{command, context}` cells
 * @param {number} seed the 32-bit seed
 * @param {number} [attempts] how many shuffles to try before giving up
 * @returns {object[]} the ordered cells
 */
export function arrangeTrials(cells, seed, attempts = 500) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const pool = shuffle(cells, createRng(seed + attempt));
    const placed = [];
    let ok = true;
    while (pool.length > 0) {
      const index = pool.findIndex((cell) => accepts(placed, cell));
      if (index === -1) {
        ok = false;
        break;
      }
      placed.push(pool.splice(index, 1)[0]);
    }
    if (ok) return placed;
  }
  throw new Error('arrangeTrials: no ordering satisfied the protocol §3.4 constraints');
}

/**
 * @param {string} context a target context
 * @returns {string[]} that context's command ids, in SRS §3.2 table order
 */
function commandIdsFor(context) {
  return commandsForContext(context).map((command) => command.id);
}

/**
 * The 24 cells of one block.
 *
 * Fixed conditions (A/B, §3.2): the 6 page commands crossed with all 4 target
 * contexts, each cell once — the participant still starts on a named target,
 * but A-4's page vocabulary is what answers.
 *
 * Contextual conditions (C/D, §3.3): 6 trials per target context, so target
 * exposure is identical to §3.2. Page takes each of its 6 commands once; link
 * takes each of its 4 once plus the two repeats §3.3 rotates with the
 * participant index; image and selection take each of their 3 twice.
 *
 * @param {string} condition the condition id
 * @param {number} participantIndex the participant index, for the link rotation
 * @returns {Array<{command: string, context: string}>} the unordered cells
 */
export function blockCells(condition, participantIndex = 1) {
  const cells = [];
  const index = Number.isInteger(participantIndex) && participantIndex > 0 ? participantIndex : 1;

  if (usesFixedVocabulary(condition)) {
    for (const context of TARGET_CONTEXTS) {
      for (const command of commandIdsFor('page')) cells.push({ command, context });
    }
    return cells;
  }

  for (const context of TARGET_CONTEXTS) {
    const commands = commandIdsFor(context);
    const perContext = LOGGED_TRIALS_PER_BLOCK / TARGET_CONTEXTS.length;
    const rounds = Math.floor(perContext / commands.length);
    for (let round = 0; round < rounds; round += 1) {
      for (const command of commands) cells.push({ command, context });
    }
    const shortfall = perContext - rounds * commands.length;
    if (shortfall > 0) {
      // §3.3: "repeat the link commands at positions ((P − 1) mod 4) + 1 and
      // (P mod 4) + 1 of the order (D, U, L, R)", so across 16 participants
      // each link command is repeated 8 times in total.
      const positions = [(index - 1) % commands.length, index % commands.length];
      for (let extra = 0; extra < shortfall; extra += 1) {
        cells.push({ command: commands[positions[extra % positions.length]], context });
      }
    }
  }
  return cells;
}

/**
 * The prompts for one block, ordered under §3.4 and reproducible from the
 * participant index, the condition and the phase.
 *
 * @param {object} options `{ condition, participantIndex, phase, count }`
 * @returns {Array<{command: string, context: string}>} the prompt specs
 */
export function buildBlockPrompts(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const { condition, participantIndex = 1, phase = PHASE_TEST, count } = settings;
  const cells = blockCells(condition, participantIndex);
  const ordered = arrangeTrials(
    cells,
    seedFrom([String(condition), String(participantIndex), String(phase)]),
  );
  const size = Number.isInteger(count) ? Math.min(count, ordered.length) : ordered.length;
  return ordered.slice(0, size);
}

// --- the testbed ------------------------------------------------------------

/** @returns {number} wall-clock milliseconds */
function defaultNow() {
  return Date.now();
}

/**
 * @param {object | null} element any element handle
 * @param {string} text the text to show
 * @returns {void}
 */
function setText(element, text) {
  if (element && typeof element === 'object') element.textContent = text;
}

/**
 * @param {object | null} element any element handle
 * @param {boolean} hidden whether to hide it
 * @returns {void}
 */
function setHidden(element, hidden) {
  if (!element || typeof element !== 'object') return;
  element.hidden = hidden;
  if (typeof element.setAttribute === 'function') {
    if (hidden) element.setAttribute('aria-hidden', 'true');
    else element.removeAttribute('aria-hidden');
  }
}

/**
 * Wire the whole testbed together.
 *
 * @param {object} options
 * @param {object} options.doc the document
 * @param {object} [options.win] the window (defaults to `doc.defaultView` or `doc`)
 * @param {Record<string, object>} options.elements the handles from `collectElements`
 * @param {object} [options.effects] an effects object for `commands.js`;
 *   defaults to `createDomEffects({ openRealPages: false })`
 * @param {object} [options.exportEnv] `{ document, url, createBlob }` for FR-19
 * @param {object} [options.guideEnv] overrides handed to the guide renderer:
 *   `{ setTimer, clearTimer, dwellMs, dwellRadiusPx, geometry, getBounds,
 *   layerParent }`. A-1 lets the *pilot* tune the FR-10 thresholds, and a test
 *   drives the dwell through its own timer instead of waiting 250 ms.
 * @param {number} [options.questionnaireBlocks] how many completed blocks a
 *   session runs before SUS is due (4 in the study, fewer in a pilot)
 * @param {() => number} [options.now] injectable clock
 * @returns {object} the frozen testbed app
 */
export function createTestbed(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const { doc, elements, now = defaultNow } = settings;

  if (doc === null || typeof doc !== 'object') {
    throw new TypeError('createTestbed: a document is required');
  }
  if (elements === null || typeof elements !== 'object') {
    throw new TypeError('createTestbed: the resolved element map is required');
  }
  const win = settings.win ?? doc.defaultView ?? doc;

  // --- the modules, in dependency order ------------------------------------

  const resolver = createContextResolver({
    getSelection: typeof win.getSelection === 'function' ? () => win.getSelection() : undefined,
  });

  const logger = createSessionLogger({
    now,
    // FR-17 field 14: the stroke's own latch, read when the record is written.
    // `trial-engine.js` carries the onset from the condition model's latch but
    // not its cause, so the cause is supplied here rather than guessed at.
    getGuideTrigger: () => guideTrigger,
  });
  const conditionModel = createConditionModel({
    now,
    // PLAN Phase 4 risk 1: every context is pre-laid-out once, at condition
    // start, so the per-token path is a lookup and a DOM swap. This fires only
    // when a switch actually takes effect, never when one is merely queued
    // behind a stroke.
    onChange: () => prepareGuidePlans(),
  });
  const trials = createTrialEngine({
    logger,
    conditionModel,
    now,
    onPrompt: (prompt) => renderPrompt(prompt),
    onTrial: () => {
      refreshStatus();
      refreshExportCounts();
      lockIdentity();
    },
    onBlockEnd: (summary) => handleBlockEnd(summary),
  });

  const effects =
    settings.effects ??
    createDomEffects({
      doc,
      win,
      // A-2 / NFR-09 guard: no tab is ever spawned and no request ever leaves
      // the machine — the URL is announced instead of opened.
      openRealPages: false,
    });

  const runner = createCommandRunner({
    effects,
    getSelectionText: () =>
      typeof win.getSelection === 'function' ? String(win.getSelection() ?? '') : '',
  });

  /** @type {object | null} the element the current press landed on */
  let pressTarget = null;
  /** @type {object | null} what FR-06 resolved for the current press */
  let resolution = null;
  /** whether the current stroke is a trial response (a prompt was on screen) */
  let strokeActive = false;
  /**
   * FR-15: whether the demonstration path is holding the condition model's
   * per-stroke latch. On the block path `trial-engine.js` opens and closes that
   * latch; §6.1's demonstration has no trial to do it, so this path does it
   * itself — the latch discipline is the same on both, or a switch asked for
   * mid-stroke would land on one path and be deferred on the other.
   */
  let demoLatchOpen = false;
  /** the block now running, for the F-5 collapse rule and the status lines */
  let blockRunning = false;
  /** how many logged blocks have been completed, for the FR-20 block pointer */
  let loggedBlocksRun = 0;
  let participantIndex = null;
  let orderingIndex = null;
  /** @type {object | null} the last command result, for the status line */
  let lastCommand = null;
  /** @type {string | null} the condition the block now running was started in */
  let blockCondition = null;

  /** @type {{x: number, y: number} | null} the `pointerdown` point (OQ-1's anchor) */
  let pressPoint = null;
  /** @type {string | null} the column this stroke matches against (A-4) */
  let strokeContext = null;
  /** whether the guide, the pruner and the instrument hold an open stroke */
  let guideStrokeOpen = false;
  /**
   * FR-17 field 14: what raised this stroke's guide — `press-hold` or
   * `mid-stroke` — and null while none has. Cleared at every press, so it is
   * null on exactly the trials whose guide onset is null.
   *
   * @type {string | null}
   */
  let guideTrigger = null;
  /** @type {number | null} when the secondary button came up (NFR-02) */
  let releasedAt = null;
  /** @type {number | null} when the pointer event being handled arrived (NFR-02) */
  let eventStartedAt = null;
  /** whether the guide modules exist yet, so an early switch cannot reach them */
  let guideReady = false;
  /** @type {object | null} the questionnaire form on screen (FR-18, NFR-05) */
  let questionnaireForm = null;

  /** One trie instance for recognition and for the guide — one vocabulary. */
  const trie = createVocabularyTrie();

  const engine = createEngine({
    target: elements.surface,
    contextMenuTarget: doc,
    trie,
    now,
    onCommand: ({ context, tokens }) => {
      // FR-08: the command runs here, on release, before the trial is written.
      // FR-24 needs nothing here — a cancel reset the engine's own sequence, so
      // these are already the tokens drawn since the return to the origin.
      lastCommand = runner.execute(context, tokens, pressTarget);
    },
    // FR-12: the engine's own token events drive the prune. Nothing here
    // tokenizes a second time and nothing polls for a change.
    onToken: ({ token, sequence }) => pruner.onToken({ token, sequence, at: now() }),
    onResult: (result) => handleResult(result),
  });

  // --- the guide, the pruner and the instrument (FR-10…FR-13, NFR-01/02) ----

  /**
   * NFR-01 and NFR-02 land in the engine's own structured log — the log the
   * controller already writes `press`, `arm`, `token`, `match` and `execute`
   * into — so one log carries a stroke and what it cost. `getLog()` hands back
   * that live log, not a copy of it.
   */
  const instrumentation = createInstrumentation({
    log: engine.controller.getLog(),
    now,
  });

  const guideEnv =
    settings.guideEnv === null || typeof settings.guideEnv !== 'object' ? {} : settings.guideEnv;

  /**
   * The drawable bounds the renderer clamps against (LOFI §2.5), and the same
   * ones the pruner uses: a survivor clamped differently from the entry it
   * replaced would appear to jump, which §2.4 forbids.
   *
   * Plans laid out by `prepare()` are reusable only where the anchor and the
   * bounds agree (`layoutSignature`), so on a bounded page a stroke that starts
   * somewhere new is laid out on the spot and memoised for the rest of the
   * stroke. That costs speed, never correctness — and correct clamping is worth
   * more than a cache hit.
   *
   * @returns {object | null} the viewport in client px, or null when unknown
   */
  function drawableBounds() {
    if (typeof guideEnv.getBounds === 'function') return guideEnv.getBounds();
    if (Number.isFinite(win.innerWidth) && Number.isFinite(win.innerHeight)) {
      return { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
    }
    return null;
  }

  const guide = createGuideRenderer({
    doc,
    // The real page: the layer is appended to the body and positioned in client
    // pixels, so it blooms over the article wherever the press landed.
    layerParent: guideEnv.layerParent ?? doc.body ?? elements.surface,
    trie,
    // FR-13 in one line: A and C answer false for every dwell, however long, so
    // no timer is armed and no layer is ever created. The model answers from
    // the stroke's own latch, never from a switch that landed mid-stroke.
    guideAllowed: () => conditionModel.isGuideAllowed(),
    // FR-11: the node the stroke actually stands at, read once, at bloom.
    getPrefix: () => pruner.getPrefix(),
    // FR-17 field 14: FR-01's arm is the engine's fact, so the engine answers
    // it. Read once, at the bloom, to classify press-hold against mid-stroke.
    isCaptureArmed: () => engine.getState() === STATE_CAPTURING,
    getBounds: drawableBounds,
    onShow: (detail) => handleGuideShown(detail),
    // FR-24: the renderer sees the geometry, the pruner owns the prefix.
    onCancel: (detail) => handleGuideCancel(detail),
    now,
    ...(typeof guideEnv.setTimer === 'function' ? { setTimer: guideEnv.setTimer } : {}),
    ...(typeof guideEnv.clearTimer === 'function' ? { clearTimer: guideEnv.clearTimer } : {}),
    ...(Number.isFinite(guideEnv.dwellMs) ? { dwellMs: guideEnv.dwellMs } : {}),
    ...(Number.isFinite(guideEnv.dwellRadiusPx)
      ? { dwellRadiusPx: guideEnv.dwellRadiusPx }
      : {}),
    ...(guideEnv.geometry ? { geometry: guideEnv.geometry } : {}),
  });

  const pruner = createGuidePruner({
    guide,
    doc,
    trie,
    getBounds: drawableBounds,
    // The session's own instrument, so NFR-01's entries land in the log the
    // rest of the study reads rather than in a private one.
    instrumentation,
    now,
    ...(guideEnv.geometry ? { geometry: guideEnv.geometry } : {}),
  });
  guideReady = true;

  const questionnaires = createQuestionnaireSession({
    logger,
    blockCount: Number.isInteger(settings.questionnaireBlocks)
      ? settings.questionnaireBlocks
      : BLOCKS_PER_PARTICIPANT,
    now,
  });

  // --- the panel ------------------------------------------------------------

  const panel = createExperimenterPanel({
    elements,
    handlers: {
      onConditionRequest: (id) => requestCondition(id),
      onConditionConfirm: (id) => confirmCondition(id),
      onConditionCancel: () => panel.setCondition(conditionModel.getCondition()),
      onIdentityChange: (identity) => setIdentity(identity),
      onPracticeCountChange: () => refreshStatus(),
      onStartPractice: () => startBlock(PHASE_PRACTICE),
      onStartBlock: () => startBlock(PHASE_TEST),
      onEndBlock: () => endBlock(),
      onExport: () => exportSession(),
      onRecoveryExpand: () => refreshStatus(),
    },
  });

  // --- the banner (LOFI §3) -------------------------------------------------

  /**
   * @param {string} state one of the LOFI §3 banner states
   * @param {string} command the largest line
   * @param {string} context the target line
   * @param {string} practice the practice flag, empty during logged trials
   * @returns {void}
   */
  function renderBanner(state, command, context, practice) {
    setText(elements.promptCommand, command);
    setText(elements.promptContext, context);
    setText(elements.promptPractice, practice);
    if (elements.banner && typeof elements.banner.setAttribute === 'function') {
      elements.banner.setAttribute('data-prism-banner', state);
    }
  }

  /**
   * FR-16: one prompt at a time, naming the command and the target context —
   * in all four conditions (DECISIONS Q6). No correctness, ever (F-1); no
   * trial counter for the participant (LOFI §3).
   *
   * @param {object} prompt the trial engine's prompt
   * @returns {void}
   */
  function renderPrompt(prompt) {
    renderBanner(
      BANNER_PROMPT,
      prompt.commandLabel,
      `start on: ${prompt.contextLabel}`,
      // F-6: the denominator is the panel's practice count, not the constant 4.
      prompt.phase === PHASE_PRACTICE
        ? `PRACTICE ${prompt.indexInBlock} / ${prompt.blockTrialCount}`
        : '',
    );
    refreshStatus();
  }

  /**
   * The LOFI §3 "no block running" state, and the only thing the banner shows
   * between blocks. The headline states plainly that nothing is running, so it
   * can never be read as a prompt; `note` carries whatever the operator needs
   * next — the block-finished line, or the wait for the first block.
   *
   * @param {string} [note] the second row
   * @returns {void}
   */
  function renderIdleBanner(note = BANNER_WAITING) {
    renderBanner(BANNER_IDLE, BANNER_IDLE_COMMAND, note, '');
  }

  // --- status (LOFI §4) -----------------------------------------------------

  /** @returns {void} repaint the read-only status block — never correctness (F-1) */
  function refreshStatus() {
    const status = trials.getStatus();
    const prompt = status.prompt;
    const blockOrdinal = Math.min(loggedBlocksRun + 1, BLOCKS_PER_PARTICIPANT);
    const phaseLabel = status.phase === PHASE_PRACTICE ? 'practice' : 'logged';

    panel.setStatus({
      blockLine: blockRunning
        ? `block ${blockOrdinal} of ${BLOCKS_PER_PARTICIPANT} · ${phaseLabel} · condition ${status.condition}`
        : `no block running · condition ${status.condition}`,
      trialLine:
        prompt === null
          ? `trial ${status.nextTrialNumber} · ${status.trialsLogged} logged this session`
          : `trial ${prompt.trialNumber} · ${prompt.indexInBlock} of ${prompt.blockTrialCount} in block`,
      engineLine: `guide ${conditionModel.isGuideAllowed() ? 'on' : 'off'} · engine ${engine.getState()}${
        lastCommand === null ? '' : ` · last effect: ${lastCommand.effect?.type ?? 'none'}`
      }`,
      blockOrdinal,
    });
  }

  /** @returns {void} repaint the FR-19 counts that would be written */
  function refreshExportCounts() {
    panel.setExportCounts({
      trials: logger.getTrialCount(),
      questionnaires: logger.getQuestionnaires().length,
    });
  }

  /** @returns {void} the participant is fixed once trials exist */
  function lockIdentity() {
    if (logger.getTrialCount() > 0) {
      panel.setIdentity({ locked: true });
    }
  }

  // --- identity and counterbalancing (FR-20) --------------------------------

  /**
   * The operator changed the participant index or the ordering index. The
   * ordering index auto-fills from the participant index via protocol §5.1,
   * and the operator may override it, because FR-20 is specified on the
   * ordering index itself.
   *
   * @param {object} identity `{ participantIndex, orderingIndex }`
   * @returns {void}
   */
  function setIdentity(identity) {
    const nextParticipant = identity?.participantIndex ?? null;
    const participantChanged = nextParticipant !== participantIndex;
    participantIndex = nextParticipant;

    if (participantChanged && participantIndex !== null) {
      orderingIndex = orderingIndexFor(participantIndex);
    } else if (identity?.orderingIndex != null) {
      orderingIndex = identity.orderingIndex;
    }

    let label = null;
    if (participantIndex !== null) {
      try {
        logger.identify({ participantId: participantIndex, orderingIndex });
        label = logger.getParticipantLabel();
        panel.setMessage('');
      } catch (error) {
        panel.setMessage(
          error instanceof Error ? error.message : String(error),
          'error',
        );
        label = logger.getParticipantLabel();
      }
    }

    const order = orderingIndex === null ? null : blockOrderFor(orderingIndex);
    panel.setIdentity({
      participantLabel: label,
      orderingIndex,
      blockOrder: order === null ? null : [...order],
      blockOrdinal: Math.min(loggedBlocksRun + 1, BLOCKS_PER_PARTICIPANT),
      locked: logger.getTrialCount() > 0,
    });

    // The square decides which condition the next block runs under; the
    // operator still confirms it by reading protocol §6.2 aloud.
    if (order !== null && !blockRunning) {
      const next = order[Math.min(loggedBlocksRun, BLOCKS_PER_PARTICIPANT - 1)];
      conditionModel.setCondition(next);
      panel.setCondition(next);
    }
    refreshStatus();
  }

  // --- condition switching (FR-15, protocol §9.2) ---------------------------

  /**
   * Outside a block the operator's selection is accepted (FR-15). It takes
   * effect at once when nothing is in flight, and is *deferred* to the end of
   * the stroke when the §6.1 demonstration is holding the latch — the stroke
   * keeps the condition it was latched with, exactly as a trial stroke does,
   * and `closeDemoStroke` lands the switch and repaints the panel.
   *
   * X-T10: a deferred switch leaves two letters on screen — the radio moves to
   * the requested one, the status line still reads the latched one — so it is
   * said in words in the panel's one message region rather than left for the
   * operator to work out mid-demonstration. An immediate switch (the normal
   * case, between strokes) says nothing, because there is nothing to explain.
   * Condition state only: no correctness reaches any surface (F-1).
   *
   * @param {string} id the requested condition
   * @returns {string} the panel verdict
   */
  function requestCondition(id) {
    if (!CONDITION_IDS.includes(id)) return CONDITION_REJECTED;
    if (blockRunning) return CONDITION_NEEDS_CONFIRM;
    const verdict = conditionModel.setCondition(id);
    if (verdict.deferred) {
      panel.setQueuedCondition({ running: verdict.condition, queued: verdict.pending });
    } else {
      // Applied outright, or the operator re-selected the running condition
      // and so cancelled a queued switch: either way nothing is waiting.
      panel.clearQueuedCondition();
    }
    refreshStatus();
    return CONDITION_APPLIED;
  }

  /**
   * The §9.2 recovery: the block in progress is invalid, so it ends here and
   * is re-run from its first trial. Its logged trials stay in the log —
   * §9 forbids deleting them — and trial numbering continues.
   *
   * @param {string} id the confirmed condition
   * @returns {void}
   */
  function confirmCondition(id) {
    endBlock();
    conditionModel.setCondition(id);
    panel.setCondition(id);
    panel.setMessage(
      `Condition ${id} selected. The block that was running is invalid — re-run it from its ` +
        'first trial and mark the abandoned run excluded on the paper data-quality log.',
      'info',
    );
    refreshStatus();
  }

  // --- blocks ---------------------------------------------------------------

  /**
   * @param {string} phase practice or test
   * @returns {boolean} whether a block may start
   */
  function canStart(phase) {
    if (!trials.isStarted()) {
      panel.setMessage('Record consent before starting a block (NFR-07).', 'error');
      return false;
    }
    if (participantIndex === null) {
      panel.setMessage(
        `Enter the participant index (1–${MAX_PARTICIPANT_INDEX}) before starting a block.`,
        'error',
      );
      return false;
    }
    if (orderingIndex === null) {
      panel.setMessage(
        `Set the ordering index (1–${MAX_ORDERING_INDEX}) before starting a block.`,
        'error',
      );
      return false;
    }
    if (blockRunning) {
      panel.setMessage(
        `A ${phase === PHASE_PRACTICE ? 'practice' : 'logged'} block is already running — ` +
          'end it first.',
        'error',
      );
      return false;
    }
    return true;
  }

  /**
   * @param {string} phase practice or test
   * @returns {object | null} the block summary the trial engine returned
   */
  function startBlock(phase) {
    if (!canStart(phase)) return null;
    // A §6.1 demonstration still in flight does not survive the boundary: the
    // stroke is abandoned here (FR-16) and its condition latch closed with it,
    // landing any switch queued behind it. `trials.beginBlock` refuses to start
    // while a stroke holds the latch, and the block must run under whichever
    // condition that demonstration leaves active.
    if (demoLatchOpen) closeGuideStroke(HIDE_ABANDONED);
    const condition = conditionModel.getCondition();
    const count = phase === PHASE_PRACTICE ? panel.getPracticeCount() : LOGGED_TRIALS_PER_BLOCK;

    let prompts;
    try {
      prompts = buildBlockPrompts({ condition, participantIndex, phase, count });
    } catch (error) {
      panel.setMessage(error instanceof Error ? error.message : String(error), 'error');
      return null;
    }

    panel.setMessage('');
    // Nothing participant-facing may outlive the boundary: a questionnaire
    // still on screen when the next block starts is dismissed here. The
    // schedule reports an RTLX that was never submitted, so a skipped one is
    // recorded rather than hidden (§9 data quality).
    hideQuestionnaire();
    const started = trials.beginBlock({
      prompts,
      phase,
      condition,
      label: `${condition}-${phase}`,
    });
    blockCondition = condition;
    blockRunning = true;
    // PLAN risk 1: the condition this block runs under starts here, so its
    // contexts are pre-laid-out before the first stroke rather than during one.
    prepareGuidePlans();
    // F-5: collapsed from the block's first trial to its last, practice and
    // logged alike, with no expansion between trials.
    panel.setBlockRunning(true);
    refreshStatus();
    return started;
  }

  /** @returns {object | null} the block summary, or null when none was open */
  function endBlock() {
    if (!blockRunning) {
      panel.setMessage('No block is running.', 'error');
      return null;
    }
    return trials.endBlock();
  }

  /**
   * @param {object} summary the trial engine's block summary
   * @returns {void}
   */
  function handleBlockEnd(summary) {
    blockRunning = false;
    panel.setBlockRunning(false);
    const ranUnder = blockCondition;
    blockCondition = null;

    // Only a block that ran to its last trial advances the FR-20 pointer. A
    // block ended early is the §9.2 re-run case and keeps the same slot.
    if (summary.phase === PHASE_TEST && summary.completed) {
      loggedBlocksRun = Math.min(loggedBlocksRun + 1, BLOCKS_PER_PARTICIPANT);
      if (orderingIndex !== null && loggedBlocksRun < BLOCKS_PER_PARTICIPANT) {
        const next = blockOrderFor(orderingIndex)[loggedBlocksRun];
        conditionModel.setCondition(next);
        panel.setCondition(next);
      }
    }

    // The prompt is gone, so nothing prompt-shaped may survive it: the banner
    // returns to "no block running" and says what follows (LOFI §3), and the
    // effect the last trial produced is dropped from the status block rather
    // than left standing beside a block that is over (P4-T5).
    lastCommand = null;
    renderIdleBanner(
      summary.phase === PHASE_PRACTICE
        ? 'Block finished — the logged block follows.'
        : 'Block finished — the rating questions follow.',
    );
    refreshStatus();
    refreshExportCounts();

    // FR-18, protocol §7: the ratings follow each *completed* condition block,
    // and only those. A practice block carries none, and a block ended early is
    // the §9.2 re-run case, which is not a completed block either.
    if (summary.phase === PHASE_TEST && summary.completed && ranUnder !== null) {
      questionnaires.blockCompleted(ranUnder);
      showQuestionnaire(INSTRUMENT_RTLX, ranUnder);
    }
  }

  // --- questionnaires (FR-18, NFR-05, FR-19) --------------------------------

  /**
   * Put one instrument on screen. The form is `questionnaires.js`'s, built into
   * the page's mount; nothing about it touches the F-5 collapse rule — the
   * panel is already expanded at a block boundary and stays exactly as it was
   * (DECISIONS F-5).
   *
   * @param {string} instrument RTLX or SUS
   * @param {string | null} condition the block's condition, for RTLX
   * @returns {object | null} the form controller
   */
  function showQuestionnaire(instrument, condition) {
    hideQuestionnaire();
    setHidden(elements.questionnaireGate, false);
    setHidden(elements.questionnaireContinue, true);
    questionnaireForm = renderQuestionnaire({
      document: doc,
      mount: elements.questionnaireMount,
      instrument,
      condition,
      onSubmit: (submission) => storeQuestionnaire(submission),
    });
    if (typeof questionnaireForm.focusFirst === 'function') questionnaireForm.focusFirst();
    refreshStatus();
    return questionnaireForm;
  }

  /** @returns {void} take the questionnaire off screen and unbind it */
  function hideQuestionnaire() {
    if (questionnaireForm !== null) {
      questionnaireForm.destroy();
      questionnaireForm = null;
    }
    setHidden(elements.questionnaireGate, true);
    setHidden(elements.questionnaireContinue, true);
  }

  /**
   * The form's submit handler. Storage is the schedule's, which writes through
   * `logger.js`, so a questionnaire travels in the same session snapshot as the
   * trials and lands in the one file export writes (FR-19).
   *
   * @param {object} submission `{ instrument, condition, responses }`
   * @returns {object} the schedule's verdict, which the form renders
   */
  function storeQuestionnaire(submission) {
    const verdict =
      submission.instrument === INSTRUMENT_RTLX
        ? questionnaires.submitRtlx(submission.responses, { at: now() })
        : questionnaires.submitSus(submission.responses, { at: now() });
    if (verdict.recorded) {
      const next = questionnaires.getPending();
      setText(
        elements.questionnaireContinue,
        next === INSTRUMENT_SUS ? 'Continue to the last questions' : 'Close and carry on',
      );
      setHidden(elements.questionnaireContinue, false);
      if (typeof elements.questionnaireContinue?.focus === 'function') {
        elements.questionnaireContinue.focus();
      }
      panel.setMessage(
        submission.instrument === INSTRUMENT_RTLX
          ? 'Workload ratings stored.'
          : 'The final questions are stored — the session is complete.',
        'info',
      );
      refreshExportCounts();
      refreshStatus();
    }
    return verdict;
  }

  /** @returns {void} the participant has read the saved state and moved on */
  function handleQuestionnaireContinue() {
    // NFR-05, §10.2 step 12: SUS once, at session end, after the last block's
    // RTLX — which is exactly when the schedule reports it as due.
    if (questionnaires.getPending() === INSTRUMENT_SUS) {
      showQuestionnaire(INSTRUMENT_SUS, null);
      return;
    }
    hideQuestionnaire();
    if (typeof elements.panelToggle?.focus === 'function') elements.panelToggle.focus();
  }

  // --- the guide (FR-10 … FR-13, NFR-01, NFR-02) ----------------------------

  /** @returns {void} pre-lay out every context for the condition now starting */
  function prepareGuidePlans() {
    if (!guideReady) return;
    pruner.prepare({ contexts: TARGET_CONTEXTS });
  }

  /**
   * @param {object} event a pointer event
   * @returns {{x: number, y: number} | null} its client point, when it has one
   */
  function pointOf(event) {
    const x = event?.clientX;
    const y = event?.clientY;
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }

  /**
   * The bloom (FR-10). The model owns the onset, because FR-17 field 13 is
   * conditional on a guide having been permitted *and* asked for (DECISIONS
   * Q2) — and the dwell is the only thing that ever asks.
   *
   * FR-17 field 14 travels beside it: the renderer classified this bloom as a
   * press-hold or a mid-stroke dwell, and the latch keeps it until the trial
   * record is written. Only the first bloom of a stroke sets it, exactly as the
   * model keeps the first onset and not the latest.
   *
   * @param {object} detail the renderer's show detail
   * @returns {void}
   */
  function handleGuideShown(detail) {
    if (guideTrigger === null) guideTrigger = detail.trigger ?? null;
    conditionModel.requestGuide({
      at: detail.at,
      dwellMs: detail.dwellMs,
      trigger: detail.trigger,
    });
  }

  /**
   * The return-to-origin cancel (FR-24). The renderer measured it; the prefix
   * belongs to the pruner, which discards the tokens, writes the structured-log
   * entry and — where a guide is permitted and on screen — repaints the full
   * reachable set.
   *
   * The engine is reset first, and it is a true reset: the sequence goes and
   * FR-04's duplicate-suppression memory goes with it, so the next token is
   * emitted whatever direction it is — including the direction the return
   * itself just travelled. The stroke is not ended and capture is not re-armed.
   * The tokenizer re-anchors on the press origin, the one anchor the guide has
   * ever drawn from (DECISIONS OQ-1), which is where the pointer now is.
   *
   * @param {object} detail the renderer's cancel detail
   * @returns {void}
   */
  function handleGuideCancel(detail) {
    const origin = detail?.origin ?? pressPoint;
    engine.resetSequence(origin === null ? undefined : origin);
    pruner.cancelToOrigin({
      at: detail.at,
      radiusPx: detail.radiusPx,
      shown: detail.shown,
    });
  }

  /**
   * Open the per-stroke state the guide path holds, including the dwell
   * watcher: FR-10's window opens at the **press**, not at FR-01's arm, so a
   * press held still blooms the guide without the pointer ever moving. FR-02 is
   * untouched by that — a ≤ 10 px release still opens the native menu.
   *
   * @param {number} at when the press arrived
   * @returns {void}
   */
  function beginGuideStroke(at) {
    instrumentation.beginStroke({ at });
    // FR-17 field 14: a new stroke has shown no guide yet, so it has no cause.
    guideTrigger = null;
    // The prefix is tracked from the first token whether or not the guide ever
    // blooms, so a dwell halfway through a stroke finds the node the stroke
    // actually stands at (FR-11).
    pruner.beginStroke({ context: strokeContext });
    if (pressPoint !== null) {
      // DECISIONS OQ-1: the anchor is this point and only ever this point.
      // FR-13: in A and C the renderer arms no timer and creates no layer.
      guide.beginStroke({ context: strokeContext, origin: pressPoint, at });
    }
    guideStrokeOpen = true;
  }

  /**
   * Close it. SRS §5.1: the guide is gone on release — removed from the DOM,
   * not hidden — and on abandonment alike (FR-16).
   *
   * @param {string} reason release or abandoned
   * @returns {void}
   */
  function closeGuideStroke(reason) {
    if (!guideStrokeOpen) return;
    guideStrokeOpen = false;
    const at = now();
    guide.endStroke({ reason, at });
    pruner.endStroke();
    instrumentation.endStroke({ at, context: strokeContext });
    strokeContext = null;
    pressPoint = null;
    releasedAt = null;
    closeDemoStroke();
  }

  /**
   * Close the demonstration path's own condition latch and land any switch the
   * operator queued behind it — the half of the contract `trial-engine.js`
   * performs for a trial stroke (`endStroke` on execution and on abandonment
   * alike, FR-16). A switch that lands here is a real FR-15 switch, so the
   * panel is told about it; one that was never queued changes nothing.
   *
   * X-T10: the stroke is over, so nothing is queued behind it any more and the
   * "queued" note comes down here — whether the switch landed or had already
   * been cancelled. Only that note is cleared; a refusal written since is left.
   *
   * @returns {void}
   */
  function closeDemoStroke() {
    if (!demoLatchOpen) return;
    demoLatchOpen = false;
    const { applied } = conditionModel.endStroke();
    panel.clearQueuedCondition();
    if (applied === null) return;
    panel.setCondition(applied);
    refreshStatus();
  }

  /**
   * Start timing one pointer event (NFR-02's per-event mean). Installed before
   * the engine attaches, so the engine's own handling is inside the window.
   *
   * @returns {void}
   */
  function beginEventTiming() {
    if (!guideStrokeOpen) return;
    eventStartedAt = instrumentation.beginEvent();
  }

  /** @returns {void} finish timing it — installed after the engine attaches */
  function endEventTiming() {
    if (eventStartedAt === null) return;
    instrumentation.endEvent(eventStartedAt);
    eventStartedAt = null;
  }

  /**
   * Latch the release instant before the engine commits, so NFR-02 measures
   * release *to execution* rather than release to the end of the handler.
   *
   * @returns {void}
   */
  function markRelease() {
    if (!guideStrokeOpen) return;
    releasedAt = now();
    eventStartedAt = releasedAt;
  }

  /**
   * Installed after the engine attaches, so the controller has already ingested
   * this event: the state below is the state the sample produced, and any token
   * it carried has already pruned.
   *
   * @param {object} event the pointermove event
   * @returns {void}
   */
  function handleMove(event) {
    if (!guideStrokeOpen) {
      endEventTiming();
      return;
    }
    const activePointer = engine.controller.getPointerId();
    if (
      activePointer !== null &&
      event.pointerId !== undefined &&
      event.pointerId !== activePointer
    ) {
      endEventTiming();
      return;
    }

    const point = pointOf(event);
    // Every sample, from the press onward — the renderer was armed at
    // `pointerdown` (FR-10 as amended), so there is nothing left to arm here.
    // Under 5 px for 250 ms it blooms (FR-10); back within 10 px of the origin
    // it reports the cancel (FR-24). Both readings matter before FR-01's gate
    // is ever crossed, and the cancel matters in every condition.
    if (point !== null && guide.getState() !== GUIDE_IDLE) {
      guide.sample({ x: point.x, y: point.y, at: now() });
    }
    endEventTiming();
  }

  // --- the press path (FR-06 → FR-07) ---------------------------------------

  /**
   * Installed before the engine attaches, so it runs first and the engine's
   * controller reads a context that is already correct.
   *
   * @param {object} event the pointerdown event
   * @returns {void}
   */
  function handlePress(event) {
    if (event.button !== SECONDARY_BUTTON) return;

    // A stroke the controller cancelled without telling us (a lost button)
    // must not leave the previous trial's latch standing.
    reconcile();

    const pressedAt = instrumentation.beginEvent();
    pressTarget = event.target ?? null;
    // DECISIONS OQ-1: the anchor is the `pointerdown` point, and only ever it.
    pressPoint = pointOf(event);
    lastCommand = null;
    resolution = resolver.resolveDetail(event);

    if (trials.getPrompt() === null) {
      // No block is running: the operator is demonstrating (protocol §6.1).
      // The context is still resolved and the command still fires under the
      // active condition's own vocabulary rule — the demonstration has to
      // behave exactly as the block will. Nothing is logged, because there is
      // no trial to log it against.
      //
      // FR-13 / FR-15: the latch is opened here for exactly that reason. The
      // block path opens it through `trials.beginStroke`; this path has no
      // trial, so it calls the model directly. Without it `setCondition` would
      // see no stroke in flight and land a switch partway through the
      // demonstration stroke, leaving the guide on the permission it latched at
      // the press while the panel read the new condition. The latch is closed
      // in `closeGuideStroke`, on release and on abandonment alike (FR-16).
      strokeActive = false;
      if (demoLatchOpen) closeDemoStroke();
      const demoLatch = conditionModel.beginStroke({
        resolvedContext: resolution.context,
        at: now(),
      });
      demoLatchOpen = true;
      // A-4, read off the same latch the block path reads it off.
      strokeContext = demoLatch.matchingContext;
      engine.setContext(strokeContext);
      beginGuideStroke(pressedAt);
      eventStartedAt = pressedAt;
      return;
    }

    const latch = trials.beginStroke({ resolvedContext: resolution.context, at: now() });
    strokeActive = true;
    // A-4: the page column in A/B, the resolved context in C/D. The engine
    // never learns which condition is running.
    strokeContext = latch.matchingContext;
    engine.setContext(strokeContext);
    beginGuideStroke(pressedAt);
    eventStartedAt = pressedAt;
    refreshStatus();
  }

  /**
   * FR-16: the trial advances on execution **or** abandonment, through the one
   * write path in `trial-engine.js`.
   *
   * @param {object} result the engine's stroke result
   * @returns {void}
   */
  function handleResult(result) {
    // One verdict, and it is the engine's: a stroke taken back to its origin
    // reset the engine's own sequence at the moment of the return (FR-24), so
    // what arrives here already stands on the tokens drawn since. The latency,
    // the trial record and the status line all read it.

    // NFR-02: release to execution, on every gesture that was one. An unarmed
    // press executes nothing, so it has no release-to-execution to measure.
    if (releasedAt !== null && result.status !== 'unarmed') {
      instrumentation.recordExecution({
        releasedAt,
        executedAt: now(),
        command: result.command ?? null,
        context: result.context ?? strokeContext,
      });
    }
    closeGuideStroke(HIDE_RELEASE);

    if (!strokeActive) {
      refreshStatus();
      return;
    }
    strokeActive = false;
    trials.handleStrokeResult(result, {
      path: engine.getSamples(),
      releaseAt: now(),
    });
    refreshStatus();
  }

  /**
   * Close a latch the engine abandoned without reporting a result — a
   * `pointercancel`, a lost button, or a window that lost focus mid-stroke.
   * §9.3: it is a trial, not a non-event, so it is logged and advanced.
   *
   * @returns {void}
   */
  function reconcile() {
    if (engine.getState() !== STATE_IDLE) return;
    closeGuideStroke(HIDE_ABANDONED);
    if (!strokeActive) return;
    strokeActive = false;
    trials.abandonStroke({ path: engine.getSamples(), releaseAt: now() });
    refreshStatus();
  }

  /** @returns {void} */
  function handleCancel() {
    closeGuideStroke(HIDE_ABANDONED);
    if (!strokeActive) return;
    strokeActive = false;
    trials.abandonStroke({ path: engine.getSamples(), releaseAt: now() });
    refreshStatus();
  }

  /**
   * The release, after the engine has committed: reconcile a latch the
   * controller dropped, then close NFR-02's per-event window.
   *
   * @returns {void}
   */
  function handleRelease() {
    reconcile();
    endEventTiming();
  }

  // --- consent (NFR-07) -----------------------------------------------------

  /** @returns {void} */
  function handleConsent() {
    if (elements.consentAffirm?.checked !== true) {
      setText(
        elements.consentStatus,
        'Tick the box to record consent. Nothing can start, and nothing is logged, until it is.',
      );
      if (elements.consentStatus?.setAttribute) {
        elements.consentStatus.setAttribute('data-state', 'error');
      }
      return;
    }
    if (elements.consentStatus?.setAttribute) {
      elements.consentStatus.setAttribute('data-state', 'working');
    }
    setText(elements.consentStatus, 'Recording consent…');

    const recorded = logger.recordConsent({ affirmed: true, at: now() });
    if (!recorded.recorded) {
      if (elements.consentStatus?.setAttribute) {
        elements.consentStatus.setAttribute('data-state', 'error');
      }
      setText(elements.consentStatus, `Consent was not recorded (${recorded.reason}). Retry.`);
      return;
    }
    const started = trials.startSession();
    if (!started.started) {
      if (elements.consentStatus?.setAttribute) {
        elements.consentStatus.setAttribute('data-state', 'error');
      }
      setText(elements.consentStatus, `The session did not start (${started.reason}). Retry.`);
      return;
    }
    if (elements.consentStatus?.setAttribute) {
      elements.consentStatus.setAttribute('data-state', 'saved');
    }
    setText(elements.consentStatus, 'Consent recorded. The session can start.');
    setHidden(elements.consentGate, true);
    panel.setMessage('Consent recorded. Enter the participant index, then start practice.');
    if (typeof elements.panelToggle?.focus === 'function') elements.panelToggle.focus();
    refreshStatus();
  }

  // --- export (FR-19) -------------------------------------------------------

  /**
   * One button, one JSON file, four visible states. Export is never disabled
   * and never waits for session end, so an interrupted session can still be
   * saved (protocol §9.1 files one after every block).
   *
   * @param {string} [label] the §9.1 file-name label
   * @returns {object | null} what was written, or null on failure
   */
  function exportSession(label = 'session') {
    panel.setExportState(EXPORT_WORKING);
    const env = settings.exportEnv ?? {};
    try {
      const written = downloadSession(logger, {
        label,
        document: env.document ?? doc,
        url: env.url ?? win.URL,
        ...(typeof env.createBlob === 'function' ? { createBlob: env.createBlob } : {}),
      });
      panel.setExportState(EXPORT_SAVED, { fileName: written.fileName });
      refreshExportCounts();
      return written;
    } catch (error) {
      panel.setExportState(EXPORT_ERROR, {
        reason: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  // --- wiring ---------------------------------------------------------------

  // Order matters, twice over. These three must see the event *before* the
  // controller: the press latches the context the controller is about to read,
  // and the two timing marks open NFR-02's window around the engine's own
  // handling rather than after it.
  elements.surface.addEventListener('pointerdown', handlePress);
  elements.surface.addEventListener('pointermove', beginEventTiming);
  elements.surface.addEventListener('pointerup', markRelease);
  engine.attach();
  // And these must see it *after*: by now the sample has been ingested, so the
  // engine's state is the one it produced and any token it carried has pruned.
  elements.surface.addEventListener('pointerdown', endEventTiming);
  elements.surface.addEventListener('pointermove', handleMove);
  elements.surface.addEventListener('pointerup', handleRelease);
  elements.surface.addEventListener('pointercancel', handleCancel);
  if (typeof win.addEventListener === 'function') win.addEventListener('blur', reconcile);

  const unbindConsent =
    typeof elements.consentStart?.addEventListener === 'function'
      ? (elements.consentStart.addEventListener('click', handleConsent),
        () => elements.consentStart.removeEventListener('click', handleConsent))
      : null;

  const unbindContinue =
    typeof elements.questionnaireContinue?.addEventListener === 'function'
      ? (elements.questionnaireContinue.addEventListener('click', handleQuestionnaireContinue),
        () =>
          elements.questionnaireContinue.removeEventListener(
            'click',
            handleQuestionnaireContinue,
          ))
      : null;

  renderIdleBanner();
  setHidden(elements.consentGate, false);
  hideQuestionnaire();
  panel.setExportState(EXPORT_IDLE);
  refreshExportCounts();
  refreshStatus();
  // The condition the session opens on is a condition start too (PLAN risk 1).
  prepareGuidePlans();

  return Object.freeze({
    engine,
    panel,
    logger,
    trials,
    conditionModel,
    resolver,
    effects,
    guide,
    pruner,
    instrumentation,
    questionnaires,

    /** @returns {object | null} the questionnaire form on screen, or null */
    getQuestionnaireForm: () => questionnaireForm,

    /** @returns {object | null} what FR-06 resolved for the last press */
    getResolution: () => resolution,

    /** @returns {object | null} the last command result (FR-08) */
    getLastCommand: () => lastCommand,

    /** @returns {number | null} the participant index on the panel */
    getParticipantIndex: () => participantIndex,

    /** @returns {number | null} the ordering index in force (FR-20) */
    getOrderingIndex: () => orderingIndex,

    /** @returns {ReadonlyArray<string> | null} the block order the square gives */
    getBlockOrder: () => (orderingIndex === null ? null : blockOrderFor(orderingIndex)),

    /** @returns {boolean} whether a block is running (drives the F-5 collapse) */
    isBlockRunning: () => blockRunning,

    startBlock,
    endBlock,
    exportSession,

    /** Detach every listener this app installed. */
    destroy() {
      engine.detach();
      elements.surface.removeEventListener('pointerdown', handlePress);
      elements.surface.removeEventListener('pointerdown', endEventTiming);
      elements.surface.removeEventListener('pointermove', beginEventTiming);
      elements.surface.removeEventListener('pointermove', handleMove);
      elements.surface.removeEventListener('pointerup', markRelease);
      elements.surface.removeEventListener('pointerup', handleRelease);
      elements.surface.removeEventListener('pointercancel', handleCancel);
      if (typeof win.removeEventListener === 'function') {
        win.removeEventListener('blur', reconcile);
      }
      if (unbindConsent) unbindConsent();
      if (unbindContinue) unbindContinue();
      // The dwell timer and any layer go with it: nothing survives teardown.
      guide.destroy();
      pruner.reset();
      guideStrokeOpen = false;
      hideQuestionnaire();
      panel.destroy();
      if (typeof effects.destroy === 'function') effects.destroy();
    },
  });
}

/**
 * The browser entry: collect the handles from the real page and wire it up.
 *
 * @param {object} [options] overrides for `createTestbed`
 * @returns {object} the app
 */
export function bootstrap(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const doc = settings.doc ?? globalThis.document;
  const win = settings.win ?? globalThis.window ?? globalThis;
  return createTestbed({ ...settings, doc, win, elements: collectElements(doc) });
}

// Auto-start on the real page only. Under Node there is no document, so
// importing this module wires nothing and the integration test stays in
// control of its own shim.
if (
  typeof globalThis.document === 'object' &&
  globalThis.document !== null &&
  typeof globalThis.document.getElementById === 'function' &&
  globalThis.document.getElementById(TESTBED_ELEMENT_IDS.surface) !== null
) {
  bootstrap();
}
