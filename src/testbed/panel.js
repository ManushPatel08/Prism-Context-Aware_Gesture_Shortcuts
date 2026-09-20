/**
 * PRISM experimenter panel — the operator's surface (SRS FR-15, FR-19, FR-20,
 * §5.1; docs/design/LOFI-LAYOUT.md §4; DECISIONS F-1, F-2, F-5, F-6).
 *
 * WHAT IT IS
 *
 * A thin binding over markup that already exists in `index.html`. The panel
 * owns no session state: it reads its controls, reports operator intent through
 * injected handlers, and renders whatever status it is told. Everything that
 * decides anything — conditions, trials, logging, export — lives in the modules
 * `main.js` wires together.
 *
 * WHAT IT REFUSES TO DO
 *
 * - **Correctness is never rendered (F-1).** No tick, cross, colour, score or
 *   count of correct trials, at any point in the session — not during a block,
 *   not between trials, not after a block ends. Nothing in this file reads
 *   `record.correct`, and `setStatus()` has no field for it.
 * - **There is no per-trial control (F-2).** No void, no discard, no skip, no
 *   re-prompt, no "next trial". The operator owns block boundaries, the
 *   condition selector and Export, and nothing inside a trial.
 *
 * THE COLLAPSE RULE (F-5, LOFI §4)
 *
 * The panel is docked on the participant's own screen, so while a block runs it
 * is collapsed to its header bar — from the block's **first** trial to its
 * **last**, practice and logged alike, with **no expansion between trials**.
 * `setBlockRunning(true)` collapses it and latches that rule; the collapse
 * toggle then no longer expands on a single press. Expanding mid-block is
 * possible only through the explicit protocol §9 recovery confirmation, which
 * is counted (`getRecoveryExpansions()`) so the data-quality log can be
 * reconciled afterwards. Between blocks the toggle behaves normally.
 *
 * WHERE A REFUSAL IS SHOWN (P3-T10)
 *
 * `setMessage()` has exactly one sink, `#panel-message`, and index.html puts
 * that element **with the block controls** — immediately beneath
 * `[Start practice] [Start logged block] [End block]`. Every refusal the
 * session can raise arrives through this one call, so it is read where the
 * action was taken rather than at the top of a panel the operator has scrolled
 * past. The element carries `role="status"` and `aria-live="polite"`, so the
 * refusal is announced as well as shown (NFR-06), and it is hidden while empty.
 *
 * A QUEUED CONDITION SWITCH IS SHOWN THERE TOO (X-T10)
 *
 * A switch asked for during a §6.1 demonstration stroke is deferred by the
 * model to the end of that stroke (`conditions.js`), and the radio moves to the
 * requested letter at once. Two letters are then on screen — the radio's and
 * the status line's — and without a word of explanation the operator cannot
 * tell which one the system is in. `setQueuedCondition()` says it plainly, in
 * the **same** region, so there is still exactly one message surface; it names
 * the condition running now, the one queued, and when the queued one lands.
 * `clearQueuedCondition()` removes it when the switch lands or is cancelled,
 * and removes *only* that message — a refusal written over it by `setMessage()`
 * is left alone. Nothing here reports correctness, in any form (F-1).
 *
 * COUNTERBALANCING (FR-20, STUDY-PROTOCOL §5, §5.1; F-4)
 *
 * The Williams square is **not** defined here. Study design belongs to
 * `ordering.js`, which owns the four rows transcribed from the protocol's §5
 * table; this module imports what it renders and re-exports the rest unchanged
 * for its existing readers (P4-T5). The four rows are A B D C, B C A D,
 * C D B A and D A C B — no other row exists, and none may be invented (F-4: a
 * fabricated row silently unbalances the study).
 *
 * The DOM is touched only through the handles handed in, so the whole panel is
 * drivable under Node against a shim.
 */

import { CONDITIONS, CONDITION_IDS } from './conditions.js';
import {
  MAX_ORDERING_INDEX,
  MAX_PARTICIPANT_INDEX,
  formatBlockOrder,
} from './ordering.js';

// --- counterbalancing (FR-20; STUDY-PROTOCOL §5 and §5.1) -------------------

/**
 * The square, the §5.1 index rule and the row lookups live in `ordering.js`
 * (P4-T5) — study design is not the UI's to own. They are re-exported here
 * unchanged, so every existing reader keeps the same names and receives the
 * *same frozen array*: there is still exactly one square in the testbed.
 */
export {
  BLOCKS_PER_PARTICIPANT,
  MAX_ORDERING_INDEX,
  MAX_PARTICIPANT_INDEX,
  WILLIAMS_SQUARE,
  blockOrderFor,
  formatBlockOrder,
  orderingIndexFor,
} from './ordering.js';

// --- the panel's own trial counts (STUDY-PROTOCOL §3.1; F-6) ----------------

/** STUDY-PROTOCOL §3.1: the logged count is fixed and not editable. */
export const LOGGED_TRIALS_PER_BLOCK = 24;

/** F-6: the practice count is a panel value defaulting to 4. */
export const DEFAULT_PRACTICE_COUNT = 4;
/** F-6 lo-fi bound: an integer 2–8; 4 (normal) and 2 (after block 1) are sanctioned. */
export const MIN_PRACTICE_COUNT = 2;
/** F-6 lo-fi bound: an integer 2–8. */
export const MAX_PRACTICE_COUNT = 8;

// --- element handles --------------------------------------------------------

/**
 * Panel handles, keyed by the name this module uses, valued by the element id
 * `index.html` gives them. `main.js` folds this into its own map, and the
 * integration test builds its shim straight from it, so the markup and the
 * wiring cannot drift apart unnoticed.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const PANEL_ELEMENT_IDS = Object.freeze({
  panel: 'experimenter-panel',
  panelToggle: 'panel-toggle',
  panelBody: 'panel-body',
  panelMessage: 'panel-message', // beside the block controls (P3-T10)

  participantIndex: 'participant-index',
  participantId: 'participant-id',
  orderingIndex: 'ordering-index',
  blockOrder: 'block-order',

  conditionA: 'condition-a',
  conditionB: 'condition-b',
  conditionC: 'condition-c',
  conditionD: 'condition-d',
  conditionALabel: 'condition-a-label',
  conditionBLabel: 'condition-b-label',
  conditionCLabel: 'condition-c-label',
  conditionDLabel: 'condition-d-label',
  conditionConfirm: 'condition-confirm',
  conditionConfirmText: 'condition-confirm-text',
  conditionConfirmApply: 'condition-confirm-apply',
  conditionConfirmCancel: 'condition-confirm-cancel',

  recoveryConfirm: 'recovery-confirm',
  recoveryExpand: 'recovery-expand',
  recoveryCancel: 'recovery-cancel',

  practiceCount: 'practice-count',
  startPractice: 'start-practice',
  startBlock: 'start-block',
  endBlock: 'end-block',

  statusBlock: 'status-block',
  statusTrial: 'status-trial',
  statusEngine: 'status-engine',

  exportButton: 'export-button',
  exportCounts: 'export-counts',
  exportStatus: 'export-status',
});

/** Export button states, in the LOFI §4 order: idle → working → saved / error. */
export const EXPORT_IDLE = 'idle';
export const EXPORT_WORKING = 'working';
export const EXPORT_SAVED = 'saved';
export const EXPORT_ERROR = 'error';

/** `onConditionRequest` verdicts the panel knows how to render. */
export const CONDITION_APPLIED = 'applied';
export const CONDITION_NEEDS_CONFIRM = 'needs-confirm';
export const CONDITION_REJECTED = 'rejected';

/**
 * @param {unknown} value a raw input value
 * @param {number} min lower bound
 * @param {number} max upper bound
 * @param {number} fallback the value to use when nothing parses
 * @returns {number} an integer inside the bounds
 */
function clampInteger(value, min, max, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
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
 * @param {object | null} element any element handle
 * @param {string} name the attribute
 * @param {string} value the value
 * @returns {void}
 */
function setAttr(element, name, value) {
  if (element && typeof element.setAttribute === 'function') element.setAttribute(name, value);
}

/**
 * @param {object | null} element any element handle
 * @param {string} type the event name
 * @param {Function} handler the listener
 * @returns {(() => void) | null} an unbind function
 */
function listen(element, type, handler) {
  if (!element || typeof element.addEventListener !== 'function') return null;
  element.addEventListener(type, handler);
  return () => {
    if (typeof element.removeEventListener === 'function') {
      element.removeEventListener(type, handler);
    }
  };
}

/**
 * Bind the experimenter panel to its markup.
 *
 * @param {object} options
 * @param {Record<string, object>} options.elements the handles named by
 *   `PANEL_ELEMENT_IDS`, already resolved
 * @param {object} [options.handlers] operator intent, all optional:
 *   `onConditionRequest(id) -> verdict`, `onConditionConfirm(id)`,
 *   `onConditionCancel()`, `onIdentityChange({participantIndex, orderingIndex})`,
 *   `onPracticeCountChange(n)`, `onStartPractice()`, `onStartBlock()`,
 *   `onEndBlock()`, `onExport()`, `onRecoveryExpand()`
 * @returns {object} the frozen panel controller
 */
export function createExperimenterPanel(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const elements = settings.elements;
  const handlers = settings.handlers ?? {};

  if (elements === null || typeof elements !== 'object') {
    throw new TypeError('createExperimenterPanel: elements must be the resolved handle map');
  }

  const radios = [
    { id: 'A', input: elements.conditionA, label: elements.conditionALabel },
    { id: 'B', input: elements.conditionB, label: elements.conditionBLabel },
    { id: 'C', input: elements.conditionC, label: elements.conditionCLabel },
    { id: 'D', input: elements.conditionD, label: elements.conditionDLabel },
  ];

  // Single source of truth for the radio wording: `conditions.js` carries the
  // LOFI §4 labels verbatim, so the panel cannot drift from the spec.
  for (const radio of radios) {
    const definition = CONDITIONS.find((candidate) => candidate.id === radio.id);
    if (definition && radio.label) setText(radio.label, definition.panelLabel);
  }

  let collapsed = false;
  let blockRunning = false;
  let recoveryExpansions = 0;
  let pendingCondition = null;
  /** @type {string | null} the X-T10 queued-switch note, while it is the one on screen */
  let queuedConditionMessage = null;
  let condition = CONDITION_IDS[0];
  let practiceCount = clampInteger(
    elements.practiceCount?.value,
    MIN_PRACTICE_COUNT,
    MAX_PRACTICE_COUNT,
    DEFAULT_PRACTICE_COUNT,
  );
  let blockOrdinal = 1;
  /** @type {ReadonlyArray<string> | null} */
  let order = null;

  const unbinds = [];

  /** @returns {void} paint the collapse state onto the DOM */
  function renderCollapse() {
    setHidden(elements.panelBody, collapsed);
    setAttr(elements.panel, 'data-panel-state', collapsed ? 'collapsed' : 'expanded');
    setAttr(elements.panelToggle, 'aria-expanded', collapsed ? 'false' : 'true');
    setText(
      elements.panelToggle,
      collapsed ? 'Expand experimenter panel' : 'Collapse experimenter panel',
    );
    if (!collapsed) setHidden(elements.recoveryConfirm, true);
  }

  /** @returns {void} paint the practice count onto its two readers (F-6) */
  function renderPractice() {
    if (elements.practiceCount) elements.practiceCount.value = String(practiceCount);
    setText(elements.startPractice, `Start practice (${practiceCount})`);
    setText(elements.startBlock, `Start logged block (${LOGGED_TRIALS_PER_BLOCK})`);
  }

  /** @returns {void} paint the read-only block order (FR-20) */
  function renderOrder() {
    setText(elements.blockOrder, formatBlockOrder(order, order === null ? null : blockOrdinal));
  }

  /**
   * @param {string} next the condition to show as selected
   * @returns {void}
   */
  function renderCondition(next) {
    condition = next;
    for (const radio of radios) {
      if (radio.input) radio.input.checked = radio.id === next;
    }
  }

  /**
   * Paint the panel's one message, beside the block controls (P3-T10). The
   * `kind` drives the styling: an `error` is a bold, high-contrast refusal,
   * not a grey line (NFR-06).
   *
   * @param {string} text the message, empty to clear
   * @param {string} [kind] `info` or `error`
   * @returns {void}
   */
  function renderMessage(text, kind = 'info') {
    setText(elements.panelMessage, text);
    setAttr(elements.panelMessage, 'data-kind', text ? kind : 'none');
    setHidden(elements.panelMessage, text === '');
    // Belt and braces for the 375 px bottom sheet, whose body scrolls: bring
    // the message into view when it is not already. `nearest` moves nothing
    // when it is, and the call is a no-op wherever the handle has no such
    // method (the Node shim).
    if (text !== '' && typeof elements.panelMessage?.scrollIntoView === 'function') {
      elements.panelMessage.scrollIntoView({ block: 'nearest' });
    }
  }

  /**
   * The session's message sink (P3-T10). Anything written here supersedes a
   * queued-switch note, and the note is then no longer this region's to clear.
   *
   * @param {string} text the message, empty to clear
   * @param {string} [kind] `info` or `error`
   * @returns {void}
   */
  function setMessage(text, kind = 'info') {
    queuedConditionMessage = null;
    renderMessage(text, kind);
  }

  /**
   * Say that a switch is waiting on the stroke in flight (X-T10). Three facts,
   * one line: which condition is running now, which is queued, and that the
   * queued one lands when the stroke ends. Same region, same live region, so
   * it is announced as well as shown (NFR-06). It states condition only —
   * never whether anything was correct (F-1).
   *
   * @param {object} detail `{ running, queued }` — two condition ids
   * @returns {void}
   */
  function setQueuedCondition(detail = {}) {
    const source = detail === null || typeof detail !== 'object' ? {} : detail;
    const running = source.running;
    const queued = source.queued;
    if (!CONDITION_IDS.includes(running) || !CONDITION_IDS.includes(queued)) return;
    queuedConditionMessage =
      `Condition ${queued} is queued — the demonstration stroke in progress keeps ` +
      `condition ${running}. ${queued} applies as soon as that stroke ends.`;
    renderMessage(queuedConditionMessage, 'info');
  }

  /**
   * Take the queued-switch note down — when the switch lands, or when the
   * operator cancels it by re-selecting the running condition. It clears only
   * its own note: if a refusal has since been written over it, that refusal
   * stays on screen.
   *
   * @returns {void}
   */
  function clearQueuedCondition() {
    if (queuedConditionMessage === null) return;
    queuedConditionMessage = null;
    renderMessage('', 'info');
  }

  // --- operator intent ------------------------------------------------------

  /**
   * @param {string} id the requested condition
   * @returns {void}
   */
  function requestCondition(id) {
    const verdict = handlers.onConditionRequest ? handlers.onConditionRequest(id) : CONDITION_APPLIED;
    if (verdict === CONDITION_NEEDS_CONFIRM) {
      // LOFI §4: a mid-block switch is the §9.2 recovery path, not a plain
      // click — it invalidates the block in progress, so it is confirmed.
      pendingCondition = id;
      setText(
        elements.conditionConfirmText,
        `Switching to condition ${id} now ends the block in progress and invalidates it ` +
          '(protocol §9.2). The block must then be re-run from its first trial.',
      );
      setHidden(elements.conditionConfirm, false);
      renderCondition(id);
      return;
    }
    if (verdict === CONDITION_REJECTED) {
      renderCondition(condition);
      return;
    }
    pendingCondition = null;
    setHidden(elements.conditionConfirm, true);
    renderCondition(id);
  }

  /** @returns {void} */
  function confirmCondition() {
    const id = pendingCondition;
    pendingCondition = null;
    setHidden(elements.conditionConfirm, true);
    if (id !== null && handlers.onConditionConfirm) handlers.onConditionConfirm(id);
  }

  /** @returns {void} */
  function cancelCondition() {
    pendingCondition = null;
    setHidden(elements.conditionConfirm, true);
    if (handlers.onConditionCancel) handlers.onConditionCancel();
    renderCondition(condition);
  }

  /** @returns {void} */
  function toggle() {
    if (!collapsed) {
      collapsed = true;
      renderCollapse();
      return;
    }
    if (blockRunning) {
      // F-5, second ruling: between trials is *inside* a block, so a single
      // press must not expand. Only the explicit §9 recovery does.
      setHidden(elements.recoveryConfirm, false);
      return;
    }
    collapsed = false;
    renderCollapse();
  }

  /** @returns {void} */
  function recoveryExpand() {
    recoveryExpansions += 1;
    collapsed = false;
    renderCollapse();
    setHidden(elements.recoveryConfirm, true);
    setMessage(
      'Panel expanded for a protocol §9 recovery. The affected block is re-run from its ' +
        'first trial; note the recovery on the paper data-quality log.',
      'info',
    );
    if (handlers.onRecoveryExpand) handlers.onRecoveryExpand();
  }

  /** @returns {void} */
  function readIdentity() {
    const participantIndex = clampInteger(
      elements.participantIndex?.value,
      1,
      MAX_PARTICIPANT_INDEX,
      0,
    );
    const explicitOrdering = clampInteger(
      elements.orderingIndex?.value,
      1,
      MAX_ORDERING_INDEX,
      0,
    );
    if (handlers.onIdentityChange) {
      handlers.onIdentityChange({
        participantIndex: participantIndex === 0 ? null : participantIndex,
        orderingIndex: explicitOrdering === 0 ? null : explicitOrdering,
      });
    }
  }

  /** @returns {void} */
  function readPracticeCount() {
    practiceCount = clampInteger(
      elements.practiceCount?.value,
      MIN_PRACTICE_COUNT,
      MAX_PRACTICE_COUNT,
      DEFAULT_PRACTICE_COUNT,
    );
    renderPractice();
    if (handlers.onPracticeCountChange) handlers.onPracticeCountChange(practiceCount);
  }

  // --- listeners ------------------------------------------------------------

  for (const radio of radios) {
    unbinds.push(listen(radio.input, 'change', () => requestCondition(radio.id)));
  }
  unbinds.push(listen(elements.conditionConfirmApply, 'click', confirmCondition));
  unbinds.push(listen(elements.conditionConfirmCancel, 'click', cancelCondition));
  unbinds.push(listen(elements.panelToggle, 'click', toggle));
  unbinds.push(listen(elements.recoveryExpand, 'click', recoveryExpand));
  unbinds.push(
    listen(elements.recoveryCancel, 'click', () => setHidden(elements.recoveryConfirm, true)),
  );
  unbinds.push(listen(elements.participantIndex, 'change', readIdentity));
  unbinds.push(listen(elements.participantIndex, 'input', readIdentity));
  unbinds.push(listen(elements.orderingIndex, 'change', readIdentity));
  unbinds.push(listen(elements.practiceCount, 'change', readPracticeCount));
  unbinds.push(listen(elements.practiceCount, 'input', readPracticeCount));
  unbinds.push(
    listen(elements.startPractice, 'click', () => handlers.onStartPractice?.()),
  );
  unbinds.push(listen(elements.startBlock, 'click', () => handlers.onStartBlock?.()));
  unbinds.push(listen(elements.endBlock, 'click', () => handlers.onEndBlock?.()));
  unbinds.push(listen(elements.exportButton, 'click', () => handlers.onExport?.()));

  renderCollapse();
  renderPractice();
  renderOrder();
  renderCondition(condition);
  setHidden(elements.conditionConfirm, true);
  setHidden(elements.recoveryConfirm, true);
  setMessage('');

  return Object.freeze({
    /** @returns {string} the condition shown as selected */
    getCondition: () => condition,

    /** @returns {number} the F-6 practice count, 2–8 */
    getPracticeCount: () => practiceCount,

    /** @returns {boolean} whether only the header bar is showing (F-5) */
    isCollapsed: () => collapsed,

    /** @returns {boolean} whether a block is running, per `setBlockRunning` */
    isBlockRunning: () => blockRunning,

    /** @returns {number} how many §9 recovery expansions were confirmed */
    getRecoveryExpansions: () => recoveryExpansions,

    /** @returns {ReadonlyArray<string> | null} the block order on screen */
    getBlockOrder: () => order,

    /**
     * Show a condition as selected without asking the handlers — used when the
     * session itself selects one (the next block of the square, a confirmed
     * §9.2 switch, or the initial render).
     *
     * @param {string} next the condition id
     * @returns {void}
     */
    setCondition(next) {
      if (!CONDITION_IDS.includes(next)) return;
      pendingCondition = null;
      setHidden(elements.conditionConfirm, true);
      renderCondition(next);
    },

    /**
     * The identity line: the opaque participant label (NFR-07), the ordering
     * index, and the read-only block order with the running block marked.
     *
     * @param {object} identity `{ participantLabel, participantIndex, orderingIndex, blockOrder, blockOrdinal, locked }`
     * @returns {void}
     */
    setIdentity(identity = {}) {
      const source = identity === null || typeof identity !== 'object' ? {} : identity;
      // Only the keys actually supplied are painted, so a partial update (the
      // identity lock after the first trial, say) cannot blank the rest.
      if ('participantLabel' in source) {
        setText(elements.participantId, source.participantLabel ?? '—');
      }
      if (elements.participantIndex && source.participantIndex != null) {
        elements.participantIndex.value = String(source.participantIndex);
      }
      if (elements.orderingIndex && source.orderingIndex != null) {
        elements.orderingIndex.value = String(source.orderingIndex);
      }
      if (Array.isArray(source.blockOrder)) order = Object.freeze([...source.blockOrder]);
      if (Number.isInteger(source.blockOrdinal)) blockOrdinal = source.blockOrdinal;
      if (typeof source.locked === 'boolean') {
        // Re-keying a session once trials exist would merge two participants'
        // data, so the logger refuses it; the inputs say so before it is tried.
        if (elements.participantIndex) elements.participantIndex.disabled = source.locked;
        if (elements.orderingIndex) elements.orderingIndex.disabled = source.locked;
      }
      renderOrder();
    },

    /**
     * The read-only STATUS block (LOFI §4). Note what is *not* here: no
     * correctness, in any form, at any point (F-1).
     *
     * @param {object} status `{ blockLine, trialLine, engineLine }`
     * @returns {void}
     */
    setStatus(status = {}) {
      const source = status === null || typeof status !== 'object' ? {} : status;
      if (typeof source.blockLine === 'string') setText(elements.statusBlock, source.blockLine);
      if (typeof source.trialLine === 'string') setText(elements.statusTrial, source.trialLine);
      if (typeof source.engineLine === 'string') setText(elements.statusEngine, source.engineLine);
      if (Number.isInteger(source.blockOrdinal)) {
        blockOrdinal = source.blockOrdinal;
        renderOrder();
      }
    },

    /**
     * Latch the F-5 collapse rule. `true` collapses the panel for the whole
     * block; `false` releases it and expands it again at the block boundary.
     *
     * @param {boolean} running whether a block is running
     * @returns {void}
     */
    setBlockRunning(running) {
      blockRunning = Boolean(running);
      collapsed = blockRunning;
      setHidden(elements.recoveryConfirm, true);
      renderCollapse();
    },

    /**
     * @param {boolean} next whether to collapse
     * @returns {void}
     */
    setCollapsed(next) {
      collapsed = Boolean(next);
      renderCollapse();
    },

    setMessage,

    setQueuedCondition,

    clearQueuedCondition,

    /** @returns {string | null} the queued-switch note on screen, if it is (X-T10) */
    getQueuedConditionMessage: () => queuedConditionMessage,

    /**
     * FR-19's four visible states.
     *
     * @param {string} state idle / working / saved / error
     * @param {object} [detail] `{ fileName, reason, trials, questionnaires }`
     * @returns {void}
     */
    setExportState(state, detail = {}) {
      const source = detail === null || typeof detail !== 'object' ? {} : detail;
      setAttr(elements.exportStatus, 'data-state', state);
      if (state === EXPORT_WORKING) {
        setText(elements.exportStatus, 'Working — writing the session file…');
        if (elements.exportButton) elements.exportButton.disabled = true;
        return;
      }
      if (elements.exportButton) elements.exportButton.disabled = false;
      if (state === EXPORT_SAVED) {
        setText(elements.exportStatus, `Saved — ${source.fileName ?? 'session file'}`);
        return;
      }
      if (state === EXPORT_ERROR) {
        setText(
          elements.exportStatus,
          `Export failed — ${source.reason ?? 'unknown reason'}. Nothing was lost, retry.`,
        );
        return;
      }
      setText(elements.exportStatus, 'Idle — nothing written yet.');
    },

    /**
     * The counts FR-19 would write. Trials only — never how many were correct.
     *
     * @param {object} counts `{ trials, questionnaires }`
     * @returns {void}
     */
    setExportCounts(counts = {}) {
      const trials = Number.isInteger(counts?.trials) ? counts.trials : 0;
      const questionnaires = Number.isInteger(counts?.questionnaires) ? counts.questionnaires : 0;
      setText(
        elements.exportCounts,
        `${trials} trial${trials === 1 ? '' : 's'} · ${questionnaires} questionnaire ` +
          `record${questionnaires === 1 ? '' : 's'} would be written`,
      );
    },

    /** Remove every listener this panel installed. */
    destroy() {
      for (const unbind of unbinds) if (typeof unbind === 'function') unbind();
      unbinds.length = 0;
    },
  });
}
