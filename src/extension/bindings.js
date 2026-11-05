/**
 * PRISM extension demonstrator — custom gesture bindings (SRS FR-22, FR-23).
 *
 * WHAT THIS MODULE IS
 * -------------------
 * The whole of FR-22 and FR-23 that is *not* pixels: the fixed command list a
 * custom gesture may be bound to, the collision check run at creation time, the
 * `chrome.storage.local` round trip that makes a binding survive a browser
 * restart, and the merged trie the content script hands the gesture host so a
 * saved binding actually fires.
 *
 * It holds no DOM and reads no global. The storage area arrives through
 * `createBindingsStore({ storage })` and every pure function takes plain data,
 * so the whole module is drivable under Node against a stubbed
 * `chrome.storage.local` (NFR-10) — which is how `tests/bindings.test.js` runs
 * it. `options.js` is the thin DOM shell over this file.
 *
 * NOTHING HERE IS A SECOND MATCHER
 * --------------------------------
 * FR-23's three collision kinds are exactly the three answers `src/engine/
 * trie.js` already gives, so this module asks the trie instead of walking
 * tokens itself:
 *
 *   equal      `lookup(context, tokens).status === MATCH_EXACT`
 *              — a command already ends on this very node.
 *   extension  some *proper prefix* of the new sequence is `MATCH_EXACT`
 *              — an existing, shorter gesture sits on the way in.
 *   prefix     `reachableFrom(context, tokens)` yields an entry whose `path`
 *              is non-empty — existing, longer gestures hang below the node.
 *
 * `createTokenizer` from `src/engine/tokenizer.js` does the recording: the same
 * threshold, the same snap, the same "never two identical tokens in a row"
 * rule the live technique uses, so a sequence a user records here is a
 * sequence they can actually draw on a page. The threshold is the one the
 * user's sensitivity setting gives the live pages (W-T38: 34 px standard, 60 px
 * larger movements), which `options.js` passes in as `thresholdPx`.
 *
 * THE STUDY VOCABULARY IS READ, NEVER WRITTEN (X-T3 acceptance 4)
 * --------------------------------------------------------------
 * `VOCABULARY` and `COMMANDS` are imported frozen and only read. No function
 * here mutates a testbed trie: `createBindingLayer` builds a *fresh*
 * `createGestureTrie` from a merged entry list, exactly as
 * `createVocabularyTrie()` does, so the testbed's own tries — and the study
 * instrument that depends on them — are untouched at runtime. Nothing written
 * by this module can reach `src/testbed/`; a custom binding lives under one key
 * in `chrome.storage.local`, which the testbed never reads.
 *
 * WHY THE COMMAND LIST IS PER-CONTEXT
 * -----------------------------------
 * FR-22 says "a command from a fixed command list". The list is the §3.2
 * vocabulary of the context being bound (`commandsForContext`), single-sourced
 * from `commands.js` — never restated here — followed by that context's
 * built-in extension commands (`extra-commands.js`, W-T36). It is per-context
 * because a custom binding executes by *re-entering its command's own cell*:
 * binding `page U,L` to scroll-to-top runs the page/U cell. Offering a link
 * command in the page context would hand the runner a target with no URL, so
 * the list that cannot misfire is the context's own commands: page six plus
 * two built-in, link four plus one, image three, selection three.
 *
 * THE BUILT-IN EXTENSION COMMANDS (W-T36)
 * ---------------------------------------
 * `extra-commands.js` adds three commands that exist only in the extension
 * (page D,L reopen closed tab, page U,L new incognito window, link U,L open in
 * incognito window). They join the *extension's* tries here, between the study
 * vocabulary and the custom bindings, as `SOURCE_BUILT_IN` entries — so they
 * are matched, shown in the guide, bindable like a study command, and treated
 * by FR-23's collision check as occupied slots. They never reach `commands.js`
 * or a testbed trie.
 *
 * PERMISSIONS — the justification the manifest cannot carry
 * ---------------------------------------------------------
 * `manifest.json` must stay strictly valid JSON, so the justification for the
 * permission this file spends lives next to the code that spends it, as
 * `commands-bridge.js` does for "bookmarks":
 *
 *   "storage"   REQUIRED by FR-22, and spent by exactly two calls:
 *               `storage.get(key)` and `storage.set({ [key]: … })` in
 *               `createBindingsStore` below. FR-22 demands persistence *across
 *               browser restarts*, which rules out every in-page store: a
 *               content script's `localStorage` belongs to the visited site,
 *               not to the extension, so it is per-origin, cleared with site
 *               data, and invisible to the options page. `chrome.storage.local`
 *               is the only store the options page and the content script
 *               share. `chrome.storage.sync` is NOT used and no wider
 *               permission is taken: one local key, no network, no profile
 *               data read.
 *
 * MV3 `chrome.storage` returns promises from Chrome 88; the manifest's
 * `minimum_chrome_version` is 102, so this module awaits the area directly and
 * carries no callback shim.
 */

import { CONTEXTS } from '../engine/context-resolver.js';
import {
  DEFAULT_TOKEN_THRESHOLD_PX,
  DIRECTIONS,
  createTokenizer,
} from '../engine/tokenizer.js';
import { MATCH_EXACT, createGestureTrie } from '../engine/trie.js';
import { VOCABULARY, commandsForContext, getCommand } from '../testbed/commands.js';
import {
  EXTRA_VOCABULARY,
  extraCommandsForContext,
  getExtraCommand,
  labelForCommand,
} from './extra-commands.js';

// --- storage contract -------------------------------------------------------

/**
 * The one `chrome.storage.local` key this feature owns. Namespaced, so nothing
 * else in the profile's extension storage can collide with it.
 */
export const STORAGE_KEY = 'prism.custom-bindings';

/**
 * The permission `manifest.json` must request for `STORAGE_KEY` to exist. See
 * the header for why it is required and why nothing wider is.
 */
export const STORAGE_PERMISSION = 'storage';

/**
 * Stored-payload version. A payload written by a future shape is refused
 * rather than half-read, so a bad upgrade can never produce a trie of
 * garbage.
 */
export const STORAGE_VERSION = 1;

// --- limits -----------------------------------------------------------------

/**
 * Longest custom sequence, in tokens. The study vocabulary's longest is two
 * (`D,R`); four leaves room to record something genuinely new while staying
 * drawable in one stroke and legible in the guide. A tunable starting value in
 * the sense of SRS A-1 — a constant, never a literal at a comparison site.
 */
export const MAX_SEQUENCE_TOKENS = 4;

// --- collision kinds (FR-23) ------------------------------------------------

/** The new sequence is already bound in this context; saving replaces it. */
export const COLLISION_EQUAL = 'equal';

/** The new sequence is a proper prefix of an existing, longer one. */
export const COLLISION_PREFIX = 'prefix';

/** An existing, shorter sequence is a proper prefix of the new one. */
export const COLLISION_EXTENSION = 'extension';

/** Every collision kind, in the order FR-23 names them. */
export const COLLISION_KINDS = Object.freeze([
  COLLISION_EQUAL,
  COLLISION_PREFIX,
  COLLISION_EXTENSION,
]);

// --- save outcomes ----------------------------------------------------------

/** The binding was written to storage. */
export const SAVE_SAVED = 'saved';

/** FR-23: collisions were found and `confirmed` was not set; nothing written. */
export const SAVE_NEEDS_CONFIRMATION = 'needs-confirmation';

/** The candidate is not a legal binding; nothing written. */
export const SAVE_INVALID = 'invalid';

/** The storage area refused the read or the write; nothing written. */
export const SAVE_FAILED = 'failed';

/** Where an entry in the effective vocabulary came from. */
export const SOURCE_STUDY = 'study';

/** Where an entry in the effective vocabulary came from. */
export const SOURCE_CUSTOM = 'custom';

/** Where an entry came from: the extension's own built-in commands (W-T36). */
export const SOURCE_BUILT_IN = 'built-in';

// --- small pure helpers -----------------------------------------------------

/**
 * @param {ReadonlyArray<string>} tokens a token sequence
 * @returns {string} the human and log form, e.g. `U,L`
 */
export function formatSequence(tokens) {
  return Array.isArray(tokens) ? tokens.join(',') : '';
}

/**
 * Parse a typed or stored sequence. Separators are commas, spaces or both;
 * case is ignored. Invalid input yields an empty array, never a partial one.
 *
 * @param {unknown} value the candidate, e.g. `'u, l'`
 * @returns {string[]} the tokens, or `[]` when the input is not a sequence
 */
export function parseSequence(value) {
  if (Array.isArray(value)) return value.map((token) => String(token).trim().toUpperCase());
  if (typeof value !== 'string') return [];
  return value
    .split(/[\s,]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.toUpperCase());
}

/**
 * The identity of a cell: context plus sequence. Used as a Map key, so an
 * equal-sequence custom binding naturally replaces the entry it shadows.
 *
 * @param {string} context the context
 * @param {ReadonlyArray<string>} tokens the sequence
 * @returns {string} the key, e.g. `page/U,L`
 */
export function bindingKey(context, tokens) {
  return `${context}/${formatSequence(tokens)}`;
}

/**
 * @param {string} id a command id
 * @returns {string} the §3.2 label, the built-in command's label, or the id
 *   when it is neither
 */
function labelFor(id) {
  return labelForCommand(id);
}

/**
 * The cell a command lives in: its study cell, or its built-in slot.
 *
 * @param {string} id a command id
 * @returns {{ id: string, context: string, tokens: ReadonlyArray<string> } | null}
 *   the command's home, or null when the id is unknown
 */
function homeOf(id) {
  return getCommand(id) ?? getExtraCommand(id);
}

// --- the fixed command list (FR-22) -----------------------------------------

/**
 * The fixed list a custom gesture may be bound to, for one context: that
 * context's own §3.2 commands, in table order, taken straight from
 * `commands.js` so the table is stated exactly once (FR-08), then that
 * context's built-in extension commands from `extra-commands.js` (W-T36).
 *
 * @param {string} context one of the four contexts
 * @returns {Array<{
 *   id: string, label: string, context: string, tokens: string[],
 *   source: 'study' | 'built-in'
 * }>} plain, copied rows — the caller cannot reach a frozen command spec
 *   through them, and `run` is deliberately absent
 */
export function bindableCommandsFor(context) {
  if (!CONTEXTS.includes(context)) return [];
  const study = commandsForContext(context).map((command) => ({
    id: command.id,
    label: command.label,
    context: command.context,
    tokens: [...command.tokens],
    source: SOURCE_STUDY,
  }));
  const builtIn = extraCommandsForContext(context).map((command) => ({
    id: command.id,
    label: command.label,
    context: command.context,
    tokens: [...command.tokens],
    source: SOURCE_BUILT_IN,
  }));
  return [...study, ...builtIn];
}

/**
 * @param {string} context the context a binding is being made in
 * @param {unknown} commandId the candidate command
 * @returns {boolean} whether that command may be bound in that context
 */
export function isBindableCommand(context, commandId) {
  return bindableCommandsFor(context).some((command) => command.id === commandId);
}

// --- validation -------------------------------------------------------------

/**
 * @typedef {object} CustomBinding
 * @property {string} key `context/tokens`, the identity of the cell
 * @property {string} context one of the four contexts
 * @property {string[]} tokens the recorded sequence
 * @property {string} commandId the bound command, from the fixed list
 * @property {string} label the command's §3.2 label, for display
 * @property {number} createdAt epoch ms, for stable ordering in the UI
 */

/**
 * Validate a candidate sequence against the rules the *tokenizer* can actually
 * produce (FR-04), because a sequence the technique can never emit would be a
 * binding the user could never fire:
 *
 *   - every token is one of U, D, L, R;
 *   - at least one token, at most `MAX_SEQUENCE_TOKENS`;
 *   - no token repeats the one immediately before it — FR-04 suppresses those,
 *     so `U,U` is undrawable.
 *
 * @param {unknown} tokens the candidate sequence
 * @returns {{ ok: boolean, tokens: string[], error: string | null }} the result
 */
export function validateSequence(tokens) {
  const list = Array.isArray(tokens) ? tokens.map((token) => String(token)) : [];
  if (list.length === 0) {
    return { ok: false, tokens: [], error: 'Record at least one direction first.' };
  }
  if (list.length > MAX_SEQUENCE_TOKENS) {
    return {
      ok: false,
      tokens: list,
      error: `A gesture may hold at most ${MAX_SEQUENCE_TOKENS} directions.`,
    };
  }
  for (let index = 0; index < list.length; index += 1) {
    if (!DIRECTIONS.includes(list[index])) {
      return {
        ok: false,
        tokens: list,
        error: `“${list[index]}” is not a direction; use ${DIRECTIONS.join(', ')}.`,
      };
    }
    if (index > 0 && list[index] === list[index - 1]) {
      return {
        ok: false,
        tokens: list,
        error:
          'A direction cannot repeat itself: a stroke that keeps going one way ' +
          'emits a single token, so this gesture could never be drawn.',
      };
    }
  }
  return { ok: true, tokens: list, error: null };
}

/**
 * Validate a whole candidate binding: context, sequence and command.
 *
 * @param {unknown} candidate `{ context, tokens, commandId }`
 * @returns {{ ok: boolean, binding: CustomBinding | null, error: string | null }}
 */
export function validateBinding(candidate) {
  const source = candidate === null || typeof candidate !== 'object' ? {} : candidate;
  const context = String(source.context ?? '');
  if (!CONTEXTS.includes(context)) {
    return { ok: false, binding: null, error: 'Choose a context for the gesture.' };
  }
  const sequence = validateSequence(source.tokens);
  if (!sequence.ok) return { ok: false, binding: null, error: sequence.error };

  const commandId = String(source.commandId ?? '');
  if (!isBindableCommand(context, commandId)) {
    return {
      ok: false,
      binding: null,
      error: `Choose a command from the ${context} list.`,
    };
  }
  const createdAt = Number.isFinite(source.createdAt) ? Number(source.createdAt) : 0;
  return {
    ok: true,
    error: null,
    binding: {
      key: bindingKey(context, sequence.tokens),
      context,
      tokens: sequence.tokens,
      commandId,
      label: labelFor(commandId),
      createdAt,
    },
  };
}

/**
 * Keep only the bindings that are still legal, dropping anything a hand-edited
 * or stale payload may contain. A corrupt row is discarded, never thrown on:
 * one bad entry must not cost the user every other binding.
 *
 * @param {unknown} value the stored array
 * @returns {CustomBinding[]} the valid bindings, later entries winning a key
 */
export function sanitiseBindings(value) {
  if (!Array.isArray(value)) return [];
  /** @type {Map<string, CustomBinding>} */
  const byKey = new Map();
  for (const row of value) {
    const { ok, binding } = validateBinding(row);
    if (ok) byKey.set(binding.key, binding);
  }
  return [...byKey.values()];
}

// --- the effective vocabulary ----------------------------------------------

/**
 * @typedef {object} VocabularyEntry
 * @property {string} context the owning context
 * @property {string[]} tokens the sequence
 * @property {string} commandId the bound command id
 * @property {string} label the command's label
 * @property {'study' | 'built-in' | 'custom'} source where the entry came from
 */

/**
 * The entries in force for one context: the §3.2 vocabulary of that context,
 * then the extension's built-in commands for it (W-T36), with the user's
 * custom bindings laid over both (a custom binding on an equal sequence
 * replaces the study or built-in one, which is exactly what FR-23's `equal`
 * warning warns about).
 *
 * `VOCABULARY` and `EXTRA_VOCABULARY` are read, copied and never mutated.
 *
 * @param {string} context the context to assemble
 * @param {ReadonlyArray<CustomBinding>} [bindings] the saved custom bindings
 * @returns {VocabularyEntry[]} fresh entries
 */
export function effectiveEntries(context, bindings = []) {
  /** @type {Map<string, VocabularyEntry>} */
  const byKey = new Map();
  for (const entry of VOCABULARY) {
    if (entry.context !== context) continue;
    byKey.set(bindingKey(entry.context, entry.tokens), {
      context: entry.context,
      tokens: [...entry.tokens],
      commandId: entry.command,
      label: labelFor(entry.command),
      source: SOURCE_STUDY,
    });
  }
  for (const entry of EXTRA_VOCABULARY) {
    if (entry.context !== context) continue;
    byKey.set(bindingKey(entry.context, entry.tokens), {
      context: entry.context,
      tokens: [...entry.tokens],
      commandId: entry.command,
      label: labelFor(entry.command),
      source: SOURCE_BUILT_IN,
    });
  }
  for (const binding of bindings) {
    if (binding.context !== context) continue;
    byKey.set(binding.key ?? bindingKey(binding.context, binding.tokens), {
      context: binding.context,
      tokens: [...binding.tokens],
      commandId: binding.commandId,
      label: binding.label ?? labelFor(binding.commandId),
      source: SOURCE_CUSTOM,
    });
  }
  return [...byKey.values()];
}

/**
 * Load entries into a *fresh* per-context trie (`src/engine/trie.js`). Never
 * the testbed's trie: this is a new instance every call.
 *
 * @param {ReadonlyArray<VocabularyEntry>} entries the entries to load
 * @returns {ReturnType<typeof createGestureTrie>} the trie set
 */
function trieOf(entries) {
  return createGestureTrie(
    entries.map((entry) => ({
      context: entry.context,
      tokens: entry.tokens,
      command: entry.commandId,
    })),
  );
}

// --- FR-23: collision detection ---------------------------------------------

/**
 * @typedef {object} Collision
 * @property {'equal' | 'prefix' | 'extension'} kind which way it shadows
 * @property {string} context the shared context
 * @property {string[]} tokens the EXISTING sequence involved
 * @property {string} commandId the existing command
 * @property {string} label the existing command's label
 * @property {'study' | 'built-in' | 'custom'} source where the existing entry came from
 * @property {string} message the warning text for this kind, verbatim
 */

/**
 * The warning text for one collision. The three kinds shadow in three
 * different directions and FR-23 exists because of that difference, so each
 * kind names *what stops working* and *why* — a generic "this conflicts" would
 * tell the user nothing they could act on.
 *
 * @param {string} kind one of the three collision kinds
 * @param {ReadonlyArray<string>} tokens the sequence being created
 * @param {VocabularyEntry} existing the entry it collides with
 * @returns {string} the message
 */
function collisionMessage(kind, tokens, existing) {
  const mine = formatSequence(tokens);
  const theirs = formatSequence(existing.tokens);
  const owner =
    existing.source === SOURCE_CUSTOM
      ? 'your custom gesture'
      : existing.source === SOURCE_BUILT_IN
        ? 'the built-in gesture'
        : 'the study gesture';
  switch (kind) {
    case COLLISION_EQUAL:
      return (
        `Replaces an existing binding: ${theirs} in the ${existing.context} context is ` +
        `${owner} for “${existing.label}”. Saving binds ${mine} to your command instead, and ` +
        `“${existing.label}” is left with no gesture in this context.`
      );
    case COLLISION_PREFIX:
      return (
        `Shadows a longer gesture: ${mine} is a prefix of ${theirs}, ${owner} for ` +
        `“${existing.label}” in the ${existing.context} context. Once ${mine} is bound, ` +
        `releasing there fires your command, so ${theirs} is reachable only by drawing ` +
        `straight past ${mine} without releasing.`
      );
    case COLLISION_EXTENSION:
      return (
        `Your own gesture is shadowed: ${mine} extends ${theirs}, ${owner} for ` +
        `“${existing.label}” in the ${existing.context} context. A release on the way ` +
        `through ${theirs} fires “${existing.label}”, so ${mine} is reached only if the ` +
        `stroke carries on to the end.`
      );
    default:
      return '';
  }
}

/**
 * FR-23, at creation time: does this sequence equal, prefix or extend anything
 * already bound in the same context?
 *
 * All three questions are put to `src/engine/trie.js` — `lookup` for equal and
 * for each proper prefix, `reachableFrom` for the longer sequences below the
 * node. Nothing here walks tokens on its own.
 *
 * Kinds can co-occur: with `U` and `U,L,R` already bound, the candidate `U,L`
 * both extends the first and prefixes the second, so every finding is
 * reported, in the FR-23 order equal, prefix, extension.
 *
 * @param {string} context the context the gesture is being bound in
 * @param {ReadonlyArray<string>} tokens the candidate sequence
 * @param {ReadonlyArray<CustomBinding>} [bindings] the saved custom bindings
 * @returns {{
 *   context: string, tokens: string[], collisions: Collision[],
 *   kinds: string[], requiresConfirmation: boolean
 * }} the report; `collisions` is empty when the sequence is free
 */
export function detectCollisions(context, tokens, bindings = []) {
  const sequence = validateSequence(tokens);
  const path = sequence.tokens;
  if (!CONTEXTS.includes(context) || !sequence.ok) {
    return { context, tokens: path, collisions: [], kinds: [], requiresConfirmation: false };
  }

  const entries = effectiveEntries(context, bindings);
  const byKey = new Map(entries.map((entry) => [bindingKey(entry.context, entry.tokens), entry]));
  const trie = trieOf(entries);

  /** @type {Collision[]} */
  const collisions = [];

  /**
   * @param {string} kind the collision kind
   * @param {VocabularyEntry | undefined} existing the entry collided with
   * @returns {void}
   */
  function add(kind, existing) {
    if (existing === undefined) return;
    collisions.push({
      kind,
      context: existing.context,
      tokens: [...existing.tokens],
      commandId: existing.commandId,
      label: existing.label,
      source: existing.source,
      message: collisionMessage(kind, path, existing),
    });
  }

  // equal — a command ends on this very node.
  if (trie.lookup(context, path).status === MATCH_EXACT) {
    add(COLLISION_EQUAL, byKey.get(bindingKey(context, path)));
  }

  // prefix — commands hang below the node the candidate reaches. `path: []`
  // is the equal case, already reported above.
  for (const reachable of trie.reachableFrom(context, path)) {
    if (reachable.path.length === 0) continue;
    add(COLLISION_PREFIX, byKey.get(bindingKey(context, reachable.tokens)));
  }

  // extension — a shorter command sits on the way in.
  for (let end = 1; end < path.length; end += 1) {
    const head = path.slice(0, end);
    if (trie.lookup(context, head).status === MATCH_EXACT) {
      add(COLLISION_EXTENSION, byKey.get(bindingKey(context, head)));
    }
  }

  const kinds = COLLISION_KINDS.filter((kind) =>
    collisions.some((collision) => collision.kind === kind),
  );
  return {
    context,
    tokens: path,
    collisions,
    kinds,
    requiresConfirmation: collisions.length > 0,
  };
}

// --- recording (FR-22) ------------------------------------------------------

/**
 * A recorder for the options page: the engine's own tokenizer for the pointer
 * path, plus a keyboard path that appends the same tokens, so recording a
 * gesture never requires a mouse.
 *
 * The recorder keeps the authoritative sequence itself so that undo is
 * possible (the tokenizer has no undo) and so that FR-04's
 * "no token repeats the previous one" rule is applied against what the user
 * can see. After an undo the tokenizer's own memory is cleared with
 * `resetSequence()`, which leaves the anchor in place, so the two can never
 * disagree about what the last token was.
 *
 * @param {object} [options]
 * @param {number} [options.thresholdPx] the token threshold in force on live
 *   pages — the engine's 34 px (A-1) unless the sensitivity setting says 60 px
 *   (W-T38, `thresholdsFor` in settings.js)
 * @param {number} [options.maxTokens] cap on the sequence length
 * @returns {object} the frozen recorder
 */
export function createSequenceRecorder(options = {}) {
  const { thresholdPx = DEFAULT_TOKEN_THRESHOLD_PX, maxTokens = MAX_SEQUENCE_TOKENS } =
    options === null || typeof options !== 'object' ? {} : options;

  const tokenizer = createTokenizer({ thresholdPx });
  /** @type {string[]} */
  let tokens = [];

  /**
   * @param {string} token a direction
   * @returns {string | null} the token when it was appended, else null
   */
  function accept(token) {
    if (!DIRECTIONS.includes(token)) return null;
    if (tokens.length >= maxTokens) return null;
    if (tokens.length > 0 && tokens[tokens.length - 1] === token) return null;
    tokens = [...tokens, token];
    return token;
  }

  return Object.freeze({
    thresholdPx,
    maxTokens,

    /**
     * Feed one pointer sample, in CSS pixels relative to the pad.
     *
     * @param {{ x: number, y: number }} point the sample
     * @returns {string | null} the token this sample produced, or null
     */
    push(point) {
      return accept(tokenizer.push(point));
    },

    /**
     * The keyboard path: append one direction directly.
     *
     * @param {string} direction one of U, D, L, R
     * @returns {string | null} the token appended, or null when refused
     */
    append(direction) {
      const token = accept(String(direction).toUpperCase());
      if (token !== null) tokenizer.resetSequence();
      return token;
    },

    /** @returns {string | null} the token removed, or null when empty */
    undo() {
      if (tokens.length === 0) return null;
      const last = tokens[tokens.length - 1];
      tokens = tokens.slice(0, -1);
      tokenizer.resetSequence();
      return last;
    },

    /** @returns {void} drop the sequence and the stroke anchor */
    clear() {
      tokens = [];
      tokenizer.reset();
    },

    /** @returns {void} end the current stroke without dropping the sequence */
    endStroke() {
      tokenizer.resetSequence();
    },

    /** @returns {string[]} a copy of the recorded sequence */
    getTokens() {
      return [...tokens];
    },

    /** @returns {boolean} whether the sequence is full */
    isFull() {
      return tokens.length >= maxTokens;
    },
  });
}

// --- persistence (FR-22) ----------------------------------------------------

/**
 * The store over one `chrome.storage.local`-shaped area. The area is injected,
 * never read from a global, so the tests drive a stub and the options page
 * passes `chrome.storage.local` itself.
 *
 * Every method resolves — none rejects. A storage failure is returned as data
 * (`SAVE_FAILED`, `{ ok: false, error }`) so the page can show the user an
 * error state instead of dying silently in a promise.
 *
 * @param {object} options
 * @param {{ get: Function, set: Function }} options.storage the storage area
 * @param {string} [options.key] the storage key (tests override it)
 * @param {() => number} [options.now] injectable clock, for `createdAt`
 * @returns {object} the frozen store
 */
export function createBindingsStore(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const { storage, key = STORAGE_KEY, now = () => Date.now() } = settings;

  if (
    storage === null ||
    typeof storage !== 'object' ||
    typeof storage.get !== 'function' ||
    typeof storage.set !== 'function'
  ) {
    throw new TypeError(
      'createBindingsStore: storage must expose get and set (chrome.storage.local)',
    );
  }

  /**
   * Read and sanitise the stored payload.
   *
   * @returns {Promise<{ ok: boolean, bindings: CustomBinding[], error: string | null }>}
   */
  async function list() {
    try {
      const stored = await storage.get(key);
      const payload = stored === null || typeof stored !== 'object' ? {} : stored[key];
      if (payload === undefined || payload === null) {
        return { ok: true, bindings: [], error: null };
      }
      if (payload.version !== STORAGE_VERSION) {
        return {
          ok: false,
          bindings: [],
          error:
            `Saved gestures were written by a different version of PRISM ` +
            `(${String(payload.version)}); they were not loaded.`,
        };
      }
      return { ok: true, bindings: sanitiseBindings(payload.bindings), error: null };
    } catch (error) {
      return { ok: false, bindings: [], error: messageOf(error) };
    }
  }

  /**
   * @param {ReadonlyArray<CustomBinding>} bindings the whole set to persist
   * @returns {Promise<{ ok: boolean, error: string | null }>}
   */
  async function write(bindings) {
    try {
      await storage.set({
        [key]: { version: STORAGE_VERSION, bindings: bindings.map((b) => ({ ...b })) },
      });
      return { ok: true, error: null };
    } catch (error) {
      return { ok: false, error: messageOf(error) };
    }
  }

  /**
   * FR-22 + FR-23 in one call.
   *
   * With `confirmed` unset, a colliding candidate is *not* written: the report
   * comes back as `SAVE_NEEDS_CONFIRMATION` and storage is byte-for-byte
   * unchanged. That is the explicit confirmation FR-23 requires — the caller
   * has to come back with `{ confirmed: true }`, which only the user's second,
   * deliberate action produces.
   *
   * A non-colliding candidate saves in one step, with no warning and no
   * confirmation.
   *
   * @param {{ context: string, tokens: ReadonlyArray<string>, commandId: string }} candidate
   * @param {{ confirmed?: boolean }} [saveOptions]
   * @returns {Promise<{
   *   ok: boolean, status: string, binding: CustomBinding | null,
   *   collisions: Collision[], kinds: string[], replaced: CustomBinding | null,
   *   error: string | null
   * }>} the outcome
   */
  async function save(candidate, saveOptions = {}) {
    const confirmed = saveOptions?.confirmed === true;
    const { ok, binding, error } = validateBinding({ ...candidate, createdAt: now() });
    if (!ok) {
      return {
        ok: false,
        status: SAVE_INVALID,
        binding: null,
        collisions: [],
        kinds: [],
        replaced: null,
        error,
      };
    }

    const current = await list();
    if (!current.ok) {
      return {
        ok: false,
        status: SAVE_FAILED,
        binding: null,
        collisions: [],
        kinds: [],
        replaced: null,
        error: current.error,
      };
    }

    const report = detectCollisions(binding.context, binding.tokens, current.bindings);
    if (report.requiresConfirmation && !confirmed) {
      return {
        ok: false,
        status: SAVE_NEEDS_CONFIRMATION,
        binding,
        collisions: report.collisions,
        kinds: report.kinds,
        replaced: null,
        error: null,
      };
    }

    const replaced = current.bindings.find((row) => row.key === binding.key) ?? null;
    const next = [...current.bindings.filter((row) => row.key !== binding.key), binding];
    const written = await write(next);
    if (!written.ok) {
      return {
        ok: false,
        status: SAVE_FAILED,
        binding,
        collisions: report.collisions,
        kinds: report.kinds,
        replaced: null,
        error: written.error,
      };
    }
    return {
      ok: true,
      status: SAVE_SAVED,
      binding,
      collisions: report.collisions,
      kinds: report.kinds,
      replaced,
      error: null,
    };
  }

  /**
   * @param {string} bindingKeyToRemove the `context/tokens` key
   * @returns {Promise<{ ok: boolean, removed: CustomBinding | null, error: string | null }>}
   */
  async function remove(bindingKeyToRemove) {
    const current = await list();
    if (!current.ok) return { ok: false, removed: null, error: current.error };
    const removed = current.bindings.find((row) => row.key === bindingKeyToRemove) ?? null;
    if (removed === null) return { ok: true, removed: null, error: null };
    const written = await write(current.bindings.filter((row) => row.key !== bindingKeyToRemove));
    return written.ok
      ? { ok: true, removed, error: null }
      : { ok: false, removed: null, error: written.error };
  }

  /**
   * Check a candidate against what is stored, without writing anything — the
   * options page previews the warning while the user is still recording.
   *
   * @param {string} context the context
   * @param {ReadonlyArray<string>} tokens the candidate sequence
   * @returns {Promise<ReturnType<typeof detectCollisions> & { ok: boolean, error: string | null }>}
   */
  async function check(context, tokens) {
    const current = await list();
    const report = detectCollisions(context, tokens, current.bindings);
    return { ...report, ok: current.ok, error: current.error };
  }

  return Object.freeze({ key, list, save, remove, check });
}

/**
 * @param {unknown} error anything thrown by a storage call
 * @returns {string} a message safe to show a user
 */
function messageOf(error) {
  if (error !== null && typeof error === 'object' && 'message' in error) {
    return String(/** @type {{ message: unknown }} */ (error).message);
  }
  return String(error);
}

// --- runtime (FR-22: the saved binding must actually fire) ------------------

/**
 * The layer a content script puts between the saved bindings and the gesture
 * host: the merged trie to match against, and the resolution that turns a
 * custom hit into the study cell that performs it.
 *
 * Wiring it into `content.js` is three lines and is NOT part of X-T3's file
 * list (reported as a blocker):
 *
 * ```js
 * const { bindings } = await bindingsModule.createBindingsStore({
 *   storage: chrome.storage.local,
 * }).list();
 * const layer = bindingsModule.createBindingLayer(bindings);
 * const host = hostModule.createGestureHost({
 *   doc: document,
 *   trie: layer.trie,                                   // custom + study
 *   runCommand: (context, tokens, target) => {
 *     const hit = layer.resolve(context, tokens);        // custom binding?
 *     return hit === null
 *       ? bridge.execute(context, tokens, target)
 *       : bridge.execute(hit.homeContext, hit.homeTokens, target);
 *   },
 * });
 * ```
 *
 * Executing by *re-entering the command's own cell* is deliberate: the command
 * runner resolves `(context, tokens)` through the testbed's vocabulary, so this
 * needs no second executor, no change to `commands.js`, and a custom binding
 * produces exactly the effect its command produces in the study — which is what
 * FR-22's acceptance ("record U,L, bind to scroll to top, restart, execute")
 * asks for.
 *
 * @param {ReadonlyArray<CustomBinding>} [bindings] the saved bindings
 * @returns {object} the frozen layer
 */
export function createBindingLayer(bindings = []) {
  const valid = sanitiseBindings(bindings);

  /** Fresh tries — the testbed's own are never touched (acceptance 4). */
  const entries = CONTEXTS.flatMap((context) => effectiveEntries(context, valid));
  const trie = trieOf(entries);

  /** @type {Map<string, CustomBinding>} */
  const byKey = new Map(valid.map((binding) => [binding.key, binding]));

  return Object.freeze({
    trie,

    /** @returns {CustomBinding[]} a copy of the bindings in force */
    list() {
      return valid.map((binding) => ({ ...binding, tokens: [...binding.tokens] }));
    },

    /**
     * @param {string} context the context the stroke started in
     * @param {ReadonlyArray<string>} tokens the matched sequence
     * @returns {{
     *   binding: CustomBinding, commandId: string,
     *   homeContext: string, homeTokens: string[]
     * } | null} the custom hit, or null when this is a study or built-in gesture
     */
    resolve(context, tokens) {
      const binding = byKey.get(bindingKey(context, tokens));
      if (binding === undefined) return null;
      // A study command's cell, or a built-in command's slot (W-T36): the
      // bridge runs either from its home `(context, tokens)`.
      const command = homeOf(binding.commandId);
      if (command === null) return null;
      return {
        binding: { ...binding, tokens: [...binding.tokens] },
        commandId: command.id,
        homeContext: command.context,
        homeTokens: [...command.tokens],
      };
    },
  });
}
