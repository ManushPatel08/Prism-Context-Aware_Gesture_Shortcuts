/**
 * PRISM extension demonstrator — options page wiring (SRS FR-22, FR-23; W-T38).
 *
 * W-T38: the Settings section is the thin DOM shell over `settings.js` —
 * trackpad mode, sensitivity and the sites PRISM is off on, saved under one
 * `chrome.storage.local` key as each control changes, with a busy, a success
 * and an error line for every save. The sequence recorder below uses the token
 * threshold the sensitivity gives live pages, so a recorded gesture is one the
 * user can draw there.
 *
 * The rest is the thin DOM shell over `bindings.js`. Every rule this page enforces — what
 * a legal sequence is, which commands a context may bind, what counts as a
 * collision and of which kind, what is written to `chrome.storage.local` —
 * belongs to that module and is asked for here, never restated. This file
 * knows about elements, focus and wording only.
 *
 * It is an ES module (`<script type="module">` in `options.html`): an options
 * page is an extension page, not a content script, so a top-level `import`
 * is legal here and the engine's own tokenizer and trie are imported directly
 * through `bindings.js`. There is no bundler and no dependency (NFR-09).
 *
 * THE FR-23 CONFIRMATION IS A SECOND, DIFFERENT ACTION
 * ----------------------------------------------------
 * "Save gesture" on a colliding candidate writes nothing. It asks the store,
 * gets `SAVE_NEEDS_CONFIRMATION` back, renders one warning per collision — in
 * the wording of its kind — and reveals a separate "Save anyway" button, which
 * is where focus goes. Only that button passes `{ confirmed: true }`. Changing
 * the sequence, the context or the command retracts the confirmation and
 * hides the button again, so a confirmation can never be carried over to a
 * candidate the user has not been warned about.
 *
 * ASYNC STATES. Every storage call has three visible outcomes: a busy line
 * while it runs, a success line naming what changed, or an error line carrying
 * the storage's own message. Controls are disabled while a call is in flight,
 * so a double click cannot write twice.
 */

import { CONTEXTS } from '../engine/context-resolver.js';
import {
  COLLISION_EQUAL,
  COLLISION_EXTENSION,
  COLLISION_PREFIX,
  MAX_SEQUENCE_TOKENS,
  SAVE_INVALID,
  SAVE_NEEDS_CONFIRMATION,
  SAVE_SAVED,
  SOURCE_BUILT_IN,
  bindableCommandsFor,
  createBindingsStore,
  createSequenceRecorder,
  formatSequence,
} from './bindings.js';
import {
  DEFAULT_SETTINGS,
  MAX_DISABLED_SITES,
  SENSITIVITY_LARGER,
  SENSITIVITY_STANDARD,
  SENSITIVITY_THRESHOLDS,
  addDisabledSite,
  createSettingsStore,
  removeDisabledSite,
  thresholdsFor,
} from './settings.js';

/** Arrow keys are the keyboard equivalent of a drag on the pad. */
const KEY_DIRECTIONS = Object.freeze({
  ArrowUp: 'U',
  ArrowDown: 'D',
  ArrowLeft: 'L',
  ArrowRight: 'R',
});

/** Context names as a person reads them, plus what "starting there" means. */
const CONTEXT_LABELS = Object.freeze({
  selection: 'Selection — text selected when the stroke starts',
  image: 'Image — the stroke starts on a picture',
  link: 'Link — the stroke starts on a link',
  page: 'Page — the stroke starts on body text or empty space',
});

/** The heading each collision kind gets, so the kind is a word, not a colour. */
const COLLISION_HEADINGS = Object.freeze({
  [COLLISION_EQUAL]: 'Replaces an existing gesture',
  [COLLISION_PREFIX]: 'Shadows a longer gesture',
  [COLLISION_EXTENSION]: 'Your new gesture is shadowed',
});

const dom = {
  form: document.getElementById('binding-form'),
  pad: document.getElementById('record-pad'),
  sequence: document.getElementById('sequence-value'),
  undo: document.getElementById('undo-token'),
  clear: document.getElementById('clear-sequence'),
  contextSelect: document.getElementById('context-select'),
  commandSelect: document.getElementById('command-select'),
  save: document.getElementById('save-binding'),
  confirm: document.getElementById('confirm-save'),
  cancel: document.getElementById('cancel-save'),
  collisionNote: document.getElementById('collision-note'),
  collisionSummary: document.getElementById('collision-summary'),
  collisionList: document.getElementById('collision-list'),
  formStatus: document.getElementById('form-status'),
  listStatus: document.getElementById('list-status'),
  table: document.getElementById('bindings-table'),
  tableBody: document.getElementById('bindings-body'),
  // W-T38: the Settings section.
  trackpad: document.getElementById('trackpad-mode'),
  sensitivityStandard: document.getElementById('sensitivity-standard'),
  sensitivityLarger: document.getElementById('sensitivity-larger'),
  sitesForm: document.getElementById('sites-form'),
  siteInput: document.getElementById('site-input'),
  addSite: document.getElementById('add-site'),
  siteError: document.getElementById('site-error'),
  sitesList: document.getElementById('sites-list'),
  sitesEmpty: document.getElementById('sites-empty'),
  sitesMax: document.getElementById('sites-max'),
  settingsStatus: document.getElementById('settings-status'),
  padThreshold: document.getElementById('pad-threshold'),
};

/** The recorder, rebuilt whenever the sensitivity changes its threshold. */
let recorder = createSequenceRecorder();

/** @type {object | null} W-T38: the settings store, or null when storage is unavailable */
let settingsStore = null;
/** W-T38: the settings as last read or saved */
let currentSettings = DEFAULT_SETTINGS;
/** W-T38: whether a settings save is in flight */
let settingsBusy = false;

/** @type {object | null} the store, or null when storage is unavailable */
let store = null;
/** whether a storage call is in flight (controls are disabled while it is) */
let busy = false;
/** whether the user has been warned about the candidate now in the form */
let awaitingConfirmation = false;

// --- small view helpers -----------------------------------------------------

/**
 * @param {Element | null} element the note element
 * @param {string} tone one of info, busy, success, warning, error
 * @param {string} text the message
 * @returns {void}
 */
function showNote(element, tone, text) {
  if (element === null) return;
  element.setAttribute('data-tone', tone);
  element.textContent = text;
  element.hidden = false;
}

/**
 * @param {Element | null} element the note element
 * @returns {void}
 */
function hideNote(element) {
  if (element === null) return;
  element.textContent = '';
  element.hidden = true;
}

/**
 * Disable or enable every control that can start a storage call.
 *
 * @param {boolean} value whether a call is in flight
 * @returns {void}
 */
function setBusy(value) {
  busy = value;
  for (const control of [dom.save, dom.confirm, dom.cancel]) {
    if (control !== null) control.disabled = value;
  }
  for (const button of document.querySelectorAll('[data-remove-key]')) {
    button.disabled = value;
  }
}

/**
 * Retract FR-23's confirmation: the warning goes, the confirm button goes, and
 * the next "Save gesture" starts the check again from scratch.
 *
 * @returns {void}
 */
function retractConfirmation() {
  awaitingConfirmation = false;
  // Hidden, not emptied: the warning's own heading, summary and list are part
  // of the markup, so `hideNote` (which clears text) must never be used on it.
  if (dom.collisionNote !== null) dom.collisionNote.hidden = true;
  if (dom.collisionList !== null) dom.collisionList.replaceChildren();
  if (dom.collisionSummary !== null) dom.collisionSummary.textContent = '';
  if (dom.confirm !== null) dom.confirm.hidden = true;
  if (dom.cancel !== null) dom.cancel.hidden = true;
  if (dom.save !== null) dom.save.hidden = false;
}

/**
 * Paint the recorded sequence, and keep the "record more" affordances honest
 * about the length cap.
 *
 * @returns {void}
 */
function renderSequence() {
  const tokens = recorder.getTokens();
  if (dom.sequence !== null) {
    dom.sequence.textContent = tokens.length === 0 ? '—' : formatSequence(tokens);
  }
  if (dom.undo !== null) dom.undo.disabled = tokens.length === 0;
  if (dom.clear !== null) dom.clear.disabled = tokens.length === 0;
  for (const button of document.querySelectorAll('[data-direction]')) {
    const last = tokens[tokens.length - 1] ?? null;
    button.disabled = recorder.isFull() || button.dataset.direction === last;
  }
}

/**
 * @param {string} direction one of U, D, L, R
 * @returns {void}
 */
function appendDirection(direction) {
  const added = recorder.append(direction);
  if (added === null && recorder.isFull()) {
    showNote(
      dom.formStatus,
      'warning',
      `That is the ${MAX_SEQUENCE_TOKENS}-direction limit; undo one to record another.`,
    );
  }
  retractConfirmation();
  renderSequence();
}

// --- the fixed command list -------------------------------------------------

/**
 * Fill the context select once. Order is the FR-06 precedence order, which is
 * the order the resolver itself uses.
 *
 * @returns {void}
 */
function renderContexts() {
  if (dom.contextSelect === null) return;
  dom.contextSelect.replaceChildren();
  for (const context of CONTEXTS) {
    const option = document.createElement('option');
    option.value = context;
    option.textContent = CONTEXT_LABELS[context] ?? context;
    dom.contextSelect.append(option);
  }
  dom.contextSelect.value = 'page';
}

/**
 * Fill the command select from the fixed list of the selected context
 * (FR-22). The list is `bindings.js`'s: `commands.js`'s study commands, then
 * the extension's built-in ones (W-T36), each named for where its stroke
 * comes from.
 *
 * @returns {void}
 */
function renderCommands() {
  if (dom.commandSelect === null || dom.contextSelect === null) return;
  const context = dom.contextSelect.value;
  const previous = dom.commandSelect.value;
  dom.commandSelect.replaceChildren();
  for (const command of bindableCommandsFor(context)) {
    const option = document.createElement('option');
    option.value = command.id;
    const origin = command.source === SOURCE_BUILT_IN ? 'built-in stroke' : 'study stroke';
    option.textContent = `${command.label} (${origin} ${formatSequence(command.tokens)})`;
    dom.commandSelect.append(option);
  }
  const stillThere = [...dom.commandSelect.options].some((option) => option.value === previous);
  if (stillThere) dom.commandSelect.value = previous;
}

// --- FR-23: rendering the warning ------------------------------------------

/**
 * Render one warning per collision, each headed by its kind, because the three
 * kinds shadow in three different directions.
 *
 * @param {ReadonlyArray<object>} collisions the findings from the store
 * @param {ReadonlyArray<string>} tokens the candidate sequence
 * @param {string} context the candidate context
 * @returns {void}
 */
function renderCollisions(collisions, tokens, context) {
  if (dom.collisionList === null || dom.collisionNote === null) return;
  dom.collisionList.replaceChildren();
  for (const collision of collisions) {
    const item = document.createElement('li');
    const kind = document.createElement('span');
    kind.className = 'collision-kind';
    kind.textContent = `${COLLISION_HEADINGS[collision.kind] ?? collision.kind}: `;
    item.append(kind, document.createTextNode(collision.message));
    dom.collisionList.append(item);
  }
  if (dom.collisionSummary !== null) {
    const count = collisions.length;
    dom.collisionSummary.textContent =
      `${formatSequence(tokens)} in the ${context} context ` +
      `${count === 1 ? 'collides with one gesture' : `collides with ${count} gestures`}. ` +
      'Nothing has been saved. Read what each collision costs, then either save anyway or cancel.';
  }
  dom.collisionNote.hidden = false;
  dom.collisionNote.focus();
}

// --- the saved list ---------------------------------------------------------

/**
 * @param {ReadonlyArray<object>} bindings the saved bindings
 * @returns {void}
 */
function renderBindings(bindings) {
  if (dom.tableBody === null || dom.table === null) return;
  dom.tableBody.replaceChildren();

  if (bindings.length === 0) {
    dom.table.hidden = true;
    showNote(dom.listStatus, 'info', 'No custom gestures yet. The study vocabulary is unchanged.');
    return;
  }

  for (const binding of bindings) {
    const row = document.createElement('tr');

    const tokens = document.createElement('td');
    tokens.className = 'tokens';
    tokens.textContent = formatSequence(binding.tokens);

    const context = document.createElement('td');
    context.textContent = binding.context;

    const command = document.createElement('td');
    command.textContent = binding.label;

    const actions = document.createElement('td');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.dataset.removeKey = binding.key;
    remove.textContent = 'Delete';
    remove.setAttribute(
      'aria-label',
      `Delete the ${formatSequence(binding.tokens)} gesture for ${binding.label} in the ${binding.context} context`,
    );
    actions.append(remove);

    row.append(tokens, context, command, actions);
    dom.tableBody.append(row);
  }

  dom.table.hidden = false;
  showNote(
    dom.listStatus,
    'info',
    `${bindings.length} custom ${bindings.length === 1 ? 'gesture' : 'gestures'} stored in this browser profile.`,
  );
}

/**
 * Read storage and paint the list, with its own loading and error states.
 *
 * @returns {Promise<void>}
 */
async function refreshBindings() {
  if (store === null) return;
  showNote(dom.listStatus, 'busy', 'Loading saved gestures…');
  const result = await store.list();
  if (!result.ok) {
    if (dom.table !== null) dom.table.hidden = true;
    showNote(dom.listStatus, 'error', `Saved gestures could not be read: ${result.error}`);
    return;
  }
  renderBindings(result.bindings);
}

// --- saving -----------------------------------------------------------------

/**
 * @returns {{ context: string, tokens: string[], commandId: string }} the candidate
 */
function readCandidate() {
  return {
    context: dom.contextSelect?.value ?? '',
    tokens: recorder.getTokens(),
    commandId: dom.commandSelect?.value ?? '',
  };
}

/**
 * One save attempt. `confirmed` is true only from the "Save anyway" button.
 *
 * @param {boolean} confirmed whether this is FR-23's explicit confirmation
 * @returns {Promise<void>}
 */
async function attemptSave(confirmed) {
  if (store === null || busy) return;
  const candidate = readCandidate();

  setBusy(true);
  showNote(dom.formStatus, 'busy', confirmed ? 'Saving…' : 'Checking for collisions…');

  const result = await store.save(candidate, { confirmed });
  setBusy(false);

  if (result.status === SAVE_NEEDS_CONFIRMATION) {
    awaitingConfirmation = true;
    hideNote(dom.formStatus);
    if (dom.save !== null) dom.save.hidden = true;
    if (dom.confirm !== null) dom.confirm.hidden = false;
    if (dom.cancel !== null) dom.cancel.hidden = false;
    renderCollisions(result.collisions, result.binding.tokens, result.binding.context);
    return;
  }

  if (result.status === SAVE_INVALID) {
    retractConfirmation();
    showNote(dom.formStatus, 'error', result.error);
    return;
  }

  if (result.status === SAVE_SAVED) {
    retractConfirmation();
    const { binding, replaced } = result;
    const replacedNote =
      replaced === null ? '' : ` It replaced your earlier binding to “${replaced.label}”.`;
    showNote(
      dom.formStatus,
      'success',
      `Saved. ${formatSequence(binding.tokens)} now runs “${binding.label}” in the ` +
        `${binding.context} context, and will still be here after you restart Chrome.` +
        replacedNote,
    );
    recorder.clear();
    renderSequence();
    await refreshBindings();
    if (dom.save !== null) dom.save.focus();
    return;
  }

  retractConfirmation();
  showNote(dom.formStatus, 'error', `Nothing was saved: ${result.error}`);
}

/**
 * @param {string} key the binding key to delete
 * @returns {Promise<void>}
 */
async function removeBinding(key) {
  if (store === null || busy) return;
  setBusy(true);
  showNote(dom.listStatus, 'busy', 'Deleting…');
  const result = await store.remove(key);
  setBusy(false);

  if (!result.ok) {
    showNote(dom.listStatus, 'error', `It could not be deleted: ${result.error}`);
    return;
  }
  await refreshBindings();
  if (result.removed !== null) {
    showNote(
      dom.formStatus,
      'success',
      `Deleted ${formatSequence(result.removed.tokens)} in the ${result.removed.context} context.`,
    );
  }
}

// --- recording input --------------------------------------------------------

/**
 * Wire the pad, the direction buttons and the undo/clear pair.
 *
 * @returns {void}
 */
function wireRecorder() {
  const pad = dom.pad;

  for (const button of document.querySelectorAll('[data-direction]')) {
    button.addEventListener('click', () => appendDirection(button.dataset.direction));
  }

  dom.undo?.addEventListener('click', () => {
    recorder.undo();
    retractConfirmation();
    renderSequence();
  });

  dom.clear?.addEventListener('click', () => {
    recorder.clear();
    retractConfirmation();
    hideNote(dom.formStatus);
    renderSequence();
    dom.pad?.focus();
  });

  if (pad === null) return;

  pad.addEventListener('keydown', (event) => {
    const direction = KEY_DIRECTIONS[event.key];
    if (direction === undefined) return;
    event.preventDefault();
    appendDirection(direction);
  });

  pad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    recorder.clear();
    retractConfirmation();
    renderSequence();
    pad.setAttribute('data-recording', 'true');
    pad.setPointerCapture?.(event.pointerId);
    const rect = pad.getBoundingClientRect();
    recorder.push({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  });

  pad.addEventListener('pointermove', (event) => {
    if (pad.getAttribute('data-recording') !== 'true') return;
    const rect = pad.getBoundingClientRect();
    if (recorder.push({ x: event.clientX - rect.left, y: event.clientY - rect.top }) !== null) {
      renderSequence();
    }
  });

  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    pad.addEventListener(type, (event) => {
      if (pad.getAttribute('data-recording') !== 'true') return;
      pad.removeAttribute('data-recording');
      pad.releasePointerCapture?.(event.pointerId);
      recorder.endStroke();
      renderSequence();
    });
  }

  // A right-drag on the pad would otherwise raise this page's own context
  // menu mid-recording. Only here, and only while recording — FR-02's rule
  // that a short right-click keeps the native menu is about *live pages*, and
  // nothing on this page touches them.
  pad.addEventListener('contextmenu', (event) => {
    if (pad.getAttribute('data-recording') === 'true') event.preventDefault();
  });
}

// --- W-T38: settings ---------------------------------------------------------

/** How each sensitivity reads in a status line. */
const SENSITIVITY_NAMES = Object.freeze({
  [SENSITIVITY_STANDARD]: 'Standard',
  [SENSITIVITY_LARGER]: 'Larger movements',
});

/**
 * Give the recorder the token threshold live pages use. A sequence already
 * recorded is kept: its tokens are carried over as they are.
 *
 * @returns {void}
 */
function applyRecorderThreshold() {
  const { tokenThresholdPx } = thresholdsFor(currentSettings);
  if (dom.padThreshold !== null) dom.padThreshold.textContent = String(tokenThresholdPx);
  if (recorder.thresholdPx === tokenThresholdPx) return;
  const kept = recorder.getTokens();
  recorder = createSequenceRecorder({ thresholdPx: tokenThresholdPx });
  for (const token of kept) recorder.append(token);
  renderSequence();
}

/**
 * Paint the sites list from `currentSettings`.
 *
 * @returns {void}
 */
function renderSites() {
  if (dom.sitesList === null) return;
  dom.sitesList.replaceChildren();
  const sites = currentSettings.disabledSites;
  for (const host of sites) {
    const item = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'site-name';
    name.textContent = host;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.dataset.removeSite = host;
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove ${host}: turn PRISM back on there`);
    remove.disabled = settingsBusy || settingsStore === null;
    item.append(name, remove);
    dom.sitesList.append(item);
  }
  dom.sitesList.hidden = sites.length === 0;
  if (dom.sitesEmpty !== null) dom.sitesEmpty.hidden = sites.length > 0;
}

/**
 * Show `currentSettings` in every control.
 *
 * @returns {void}
 */
function renderSettings() {
  if (dom.trackpad !== null) dom.trackpad.checked = currentSettings.trackpadMode === true;
  if (dom.sensitivityStandard !== null) {
    dom.sensitivityStandard.checked = currentSettings.sensitivity === SENSITIVITY_STANDARD;
  }
  if (dom.sensitivityLarger !== null) {
    dom.sensitivityLarger.checked = currentSettings.sensitivity === SENSITIVITY_LARGER;
  }
  renderSites();
  applyRecorderThreshold();
}

/**
 * Disable or enable every settings control while a save is in flight (or for
 * good, when storage is missing).
 *
 * @param {boolean} value whether the controls are unavailable
 * @returns {void}
 */
function setSettingsBusy(value) {
  settingsBusy = value;
  const off = value || settingsStore === null;
  for (const control of [
    dom.trackpad,
    dom.sensitivityStandard,
    dom.sensitivityLarger,
    dom.siteInput,
    dom.addSite,
  ]) {
    if (control !== null) control.disabled = off;
  }
  for (const button of document.querySelectorAll('[data-remove-site]')) button.disabled = off;
}

/**
 * @param {string | null} message the problem with the typed site, or null to clear it
 * @returns {void}
 */
function showSiteError(message) {
  if (dom.siteInput !== null) {
    if (message === null) dom.siteInput.removeAttribute('aria-invalid');
    else dom.siteInput.setAttribute('aria-invalid', 'true');
  }
  if (dom.siteError === null) return;
  dom.siteError.textContent = message ?? '';
  dom.siteError.hidden = message === null;
}

/**
 * Save the settings, with a busy line while it runs. On failure the controls
 * go back to what is really stored.
 *
 * @param {object} next the settings to save
 * @param {(saved: object) => string} describe the success line
 * @returns {Promise<boolean>} whether it was saved
 */
async function saveSettings(next, describe) {
  if (settingsStore === null || settingsBusy) return false;
  setSettingsBusy(true);
  showNote(dom.settingsStatus, 'busy', 'Saving…');
  const result = await settingsStore.write(next);
  setSettingsBusy(false);
  if (!result.ok) {
    renderSettings();
    showNote(dom.settingsStatus, 'error', `Nothing was changed: ${result.error}`);
    return false;
  }
  currentSettings = result.settings;
  renderSettings();
  showNote(dom.settingsStatus, 'success', describe(currentSettings));
  return true;
}

/**
 * @returns {Promise<void>} read the settings and show them
 */
async function refreshSettings() {
  if (settingsStore === null) return;
  setSettingsBusy(true);
  showNote(dom.settingsStatus, 'busy', 'Loading settings…');
  const result = await settingsStore.read();
  setSettingsBusy(false);
  currentSettings = result.settings;
  renderSettings();
  if (!result.ok) {
    showNote(
      dom.settingsStatus,
      'error',
      `Settings could not be read, so PRISM is using the defaults: ${result.error}`,
    );
    return;
  }
  hideNote(dom.settingsStatus);
}

/**
 * Wire the three settings.
 *
 * @returns {void}
 */
function wireSettings() {
  for (const [name, { moveThresholdPx, tokenThresholdPx }] of Object.entries(SENSITIVITY_THRESHOLDS)) {
    for (const [part, value] of [
      ['move', moveThresholdPx],
      ['token', tokenThresholdPx],
    ]) {
      const span = document.querySelector(`[data-threshold="${name}-${part}"]`);
      if (span !== null) span.textContent = String(value);
    }
  }
  if (dom.sitesMax !== null) dom.sitesMax.textContent = String(MAX_DISABLED_SITES);

  dom.trackpad?.addEventListener('change', () => {
    const trackpadMode = dom.trackpad.checked;
    saveSettings({ ...currentSettings, trackpadMode }, (saved) =>
      saved.trackpadMode
        ? 'Trackpad mode is on: hold Alt and drag with the left button. Right-drag still works.'
        : 'Trackpad mode is off: gestures are right-drag only.',
    );
  });

  for (const radio of [dom.sensitivityStandard, dom.sensitivityLarger]) {
    radio?.addEventListener('change', () => {
      if (!radio.checked) return;
      saveSettings({ ...currentSettings, sensitivity: radio.value }, (saved) => {
        const { moveThresholdPx, tokenThresholdPx } = thresholdsFor(saved);
        return (
          `Sensitivity is ${SENSITIVITY_NAMES[saved.sensitivity] ?? saved.sensitivity}: ` +
          `${moveThresholdPx} px to start, ${tokenThresholdPx} px per stroke. ` +
          'The recording pad below uses it too.'
        );
      });
    });
  }

  dom.siteInput?.addEventListener('input', () => showSiteError(null));

  dom.sitesForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (settingsStore === null || settingsBusy) return;
    const added = addDisabledSite(currentSettings.disabledSites, dom.siteInput?.value ?? '');
    if (!added.ok) {
      showSiteError(added.error);
      dom.siteInput?.focus();
      return;
    }
    showSiteError(null);
    const saved = await saveSettings(
      { ...currentSettings, disabledSites: added.sites },
      () => `PRISM is now off on ${added.host} and its subdomains, open tabs included.`,
    );
    if (saved && dom.siteInput !== null) dom.siteInput.value = '';
    dom.siteInput?.focus();
  });

  dom.sitesList?.addEventListener('click', async (event) => {
    const button = event.target?.closest?.('[data-remove-site]');
    if (button === null || button === undefined) return;
    const host = button.dataset.removeSite;
    const index = currentSettings.disabledSites.indexOf(host);
    const saved = await saveSettings(
      { ...currentSettings, disabledSites: removeDisabledSite(currentSettings.disabledSites, host) },
      () => `PRISM is back on for ${host}.`,
    );
    if (!saved) return;
    // Focus the next site's Remove (or the previous one), else the field.
    const buttons = [...document.querySelectorAll('[data-remove-site]')];
    const next = buttons[Math.min(index, buttons.length - 1)] ?? null;
    (next ?? dom.siteInput)?.focus();
  });
}

// --- start ------------------------------------------------------------------

/**
 * @returns {object | null} the `chrome.storage.local` area, or null
 */
function storageArea() {
  return typeof chrome === 'object' && chrome !== null ? (chrome.storage?.local ?? null) : null;
}

/**
 * @returns {void}
 */
function start() {
  renderContexts();
  renderCommands();
  renderSequence();
  wireRecorder();
  wireSettings();

  dom.contextSelect?.addEventListener('change', () => {
    renderCommands();
    retractConfirmation();
    hideNote(dom.formStatus);
  });
  dom.commandSelect?.addEventListener('change', () => {
    retractConfirmation();
    hideNote(dom.formStatus);
  });

  dom.form?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!awaitingConfirmation) attemptSave(false);
  });
  dom.confirm?.addEventListener('click', () => attemptSave(true));
  dom.cancel?.addEventListener('click', () => {
    retractConfirmation();
    showNote(dom.formStatus, 'info', 'Nothing was saved.');
    dom.save?.focus();
  });

  dom.tableBody?.addEventListener('click', (event) => {
    const button = event.target?.closest?.('[data-remove-key]');
    if (button !== null && button !== undefined) removeBinding(button.dataset.removeKey);
  });

  const area = storageArea();
  if (area === null) {
    // W-T38: the settings cannot be read or saved either.
    renderSettings();
    setSettingsBusy(false);
    showNote(
      dom.settingsStatus,
      'error',
      'chrome.storage.local is not available, so settings cannot be saved or read. PRISM uses the defaults.',
    );
    // A-10-style honesty: say what is missing rather than fail silently.
    showNote(
      dom.listStatus,
      'error',
      'chrome.storage.local is not available, so gestures cannot be saved or read. ' +
        'Open this page from the extension (chrome://extensions → PRISM → Details → ' +
        'Extension options), with the "storage" permission granted in the manifest.',
    );
    if (dom.save !== null) dom.save.disabled = true;
    return;
  }

  store = createBindingsStore({ storage: area });
  settingsStore = createSettingsStore({ storage: area });
  refreshSettings();
  refreshBindings();
}

start();
