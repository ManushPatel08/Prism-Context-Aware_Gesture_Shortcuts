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
 * NO GUIDE (Phase 4)
 *
 * No dwell timer is wired and `requestGuide()` is never called. FR-17 field 13
 * — guide onset, the one conditional value — is therefore null on every trial
 * this phase logs, which is the truthful record: no guide is rendered yet, so
 * no guide has an onset. Phase 4's renderer is what will ask for permission and
 * so create the onset.
 *
 * TESTABILITY
 *
 * Every DOM handle is injected. `createTestbed()` takes a document, a window
 * and the resolved element map; `bootstrap()` is the thin browser entry that
 * collects those from the real page. Under Node the whole session runs against
 * a shim.
 */

import { createContextResolver } from '../engine/context-resolver.js';
import { createEngine } from '../engine/engine.js';
import {
  commandsForContext,
  createCommandRunner,
  createDomEffects,
  createVocabularyTrie,
} from './commands.js';
import {
  CONDITION_IDS,
  createConditionModel,
  matchingContextFor,
  usesFixedVocabulary,
} from './conditions.js';
import { downloadSession } from './export.js';
import { PHASE_PRACTICE, PHASE_TEST, createSessionLogger } from './logger.js';
import {
  BLOCKS_PER_PARTICIPANT,
  CONDITION_APPLIED,
  CONDITION_NEEDS_CONFIRM,
  CONDITION_REJECTED,
  EXPORT_ERROR,
  EXPORT_IDLE,
  EXPORT_SAVED,
  EXPORT_WORKING,
  LOGGED_TRIALS_PER_BLOCK,
  MAX_ORDERING_INDEX,
  MAX_PARTICIPANT_INDEX,
  PANEL_ELEMENT_IDS,
  blockOrderFor,
  createExperimenterPanel,
  orderingIndexFor,
} from './panel.js';
import { createTrialEngine } from './trial-engine.js';

/** The four target contexts a trial may prompt, in SRS §3.2 table order. */
const TARGET_CONTEXTS = Object.freeze(['page', 'link', 'image', 'selection']);

/** The secondary button — the trigger is a right-drag (DECISIONS Q1). */
const SECONDARY_BUTTON = 2;

/** Banner states, LOFI-LAYOUT §3. */
const BANNER_IDLE = 'idle';
const BANNER_PROMPT = 'prompt';
const BANNER_BLOCK_END = 'block-end';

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

  const logger = createSessionLogger({ now });
  const conditionModel = createConditionModel({ now });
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
  /** the block now running, for the F-5 collapse rule and the status lines */
  let blockRunning = false;
  /** how many logged blocks have been completed, for the FR-20 block pointer */
  let loggedBlocksRun = 0;
  let participantIndex = null;
  let orderingIndex = null;
  /** @type {object | null} the last command result, for the status line */
  let lastCommand = null;

  const engine = createEngine({
    target: elements.surface,
    contextMenuTarget: doc,
    trie: createVocabularyTrie(),
    now,
    onCommand: ({ context, tokens }) => {
      // FR-08: the command runs here, on release, before the trial is written.
      lastCommand = runner.execute(context, tokens, pressTarget);
    },
    onResult: (result) => handleResult(result),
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

  /** @returns {void} the "no block running" state of LOFI §3 */
  function renderIdleBanner() {
    renderBanner(BANNER_IDLE, 'Waiting for the experimenter', 'start on: —', '');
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
   * @param {string} id the requested condition
   * @returns {string} the panel verdict
   */
  function requestCondition(id) {
    if (!CONDITION_IDS.includes(id)) return CONDITION_REJECTED;
    if (blockRunning) return CONDITION_NEEDS_CONFIRM;
    conditionModel.setCondition(id);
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
    const started = trials.beginBlock({
      prompts,
      phase,
      condition,
      label: `${condition}-${phase}`,
    });
    blockRunning = true;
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

    renderBanner(
      BANNER_BLOCK_END,
      'Block finished',
      summary.phase === PHASE_PRACTICE
        ? 'The logged block follows.'
        : 'The rating questions follow.',
      '',
    );
    refreshStatus();
    refreshExportCounts();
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

    pressTarget = event.target ?? null;
    lastCommand = null;
    resolution = resolver.resolveDetail(event);

    if (trials.getPrompt() === null) {
      // No block is running: the operator is demonstrating (protocol §6.1).
      // The context is still resolved and the command still fires under the
      // active condition's own vocabulary rule — the demonstration has to
      // behave exactly as the block will. Nothing is logged, because there is
      // no trial to log it against.
      strokeActive = false;
      engine.setContext(matchingContextFor(conditionModel.getCondition(), resolution.context));
      return;
    }

    const latch = trials.beginStroke({ resolvedContext: resolution.context, at: now() });
    strokeActive = true;
    // A-4: the page column in A/B, the resolved context in C/D. The engine
    // never learns which condition is running.
    engine.setContext(latch.matchingContext);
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
    if (!strokeActive) return;
    if (engine.getState() !== 'idle') return;
    strokeActive = false;
    trials.abandonStroke({ path: engine.getSamples(), releaseAt: now() });
    refreshStatus();
  }

  /** @returns {void} */
  function handleCancel() {
    if (!strokeActive) return;
    strokeActive = false;
    trials.abandonStroke({ path: engine.getSamples(), releaseAt: now() });
    refreshStatus();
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

  // Order matters: this listener must see the press before the controller
  // does, because the controller latches the context at press.
  elements.surface.addEventListener('pointerdown', handlePress);
  engine.attach();
  elements.surface.addEventListener('pointerup', reconcile);
  elements.surface.addEventListener('pointercancel', handleCancel);
  if (typeof win.addEventListener === 'function') win.addEventListener('blur', reconcile);

  const unbindConsent =
    typeof elements.consentStart?.addEventListener === 'function'
      ? (elements.consentStart.addEventListener('click', handleConsent),
        () => elements.consentStart.removeEventListener('click', handleConsent))
      : null;

  renderIdleBanner();
  setHidden(elements.consentGate, false);
  panel.setExportState(EXPORT_IDLE);
  refreshExportCounts();
  refreshStatus();

  return Object.freeze({
    engine,
    panel,
    logger,
    trials,
    conditionModel,
    resolver,
    effects,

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
      elements.surface.removeEventListener('pointerup', reconcile);
      elements.surface.removeEventListener('pointercancel', handleCancel);
      if (typeof win.removeEventListener === 'function') {
        win.removeEventListener('blur', reconcile);
      }
      if (unbindConsent) unbindConsent();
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
