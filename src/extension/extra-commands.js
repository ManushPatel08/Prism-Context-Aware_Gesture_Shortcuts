/**
 * PRISM extension demonstrator — the extension's own built-in commands
 * (release 1.1.0, W-T36).
 *
 * WHAT THIS MODULE IS
 * -------------------
 * Three commands that exist only in the extension. The study vocabulary
 * (`src/testbed/commands.js`, sixteen cells, FR-08) is the instrument and is
 * not touched: nothing here is added to `COMMANDS`, `VOCABULARY` or any trie the
 * testbed builds. These entries are merged only into the *fresh* trie the
 * extension builds for itself (`bindings.js` `effectiveEntries` /
 * `createBindingLayer`), so the guide, the pruner and the engine on a live page
 * see them, and the study never does.
 *
 *   context  stroke  id                    label                     performed by
 *   page     D,L     reopen-closed-tab     Reopen closed tab         chrome.sessions.restore()
 *   page     U,L     new-incognito-window  New incognito window      chrome.windows.create({ incognito: true })
 *   link     U,L     open-link-incognito   Open in incognito window  chrome.windows.create({ incognito: true, url })
 *
 * THE DESIGN RULE. "Up, then left" means incognito in both contexts, and D,L
 * mirrors Close tab (D,R): down-right closes, down-left brings it back. Every
 * study gesture keeps its slot: page D and U and link U stay what they were,
 * and each simply gains one continuation, exactly as page D already had D,R.
 * Releasing after the first token still runs the shorter command (FR-05: only
 * an exact match runs).
 *
 * This file holds data and lookups only — ids, labels, contexts, tokens. How a
 * command is performed (the service-worker actions and the honest notices) is
 * `commands-bridge.js`'s and `background.js`'s. It reads no DOM and no `chrome`
 * global, so it imports safely into the content script's module graph, the
 * options page and the service worker alike.
 */

import { CONTEXT_LINK, CONTEXT_PAGE } from '../engine/context-resolver.js';
import { MATCH_EXACT, createGestureTrie } from '../engine/trie.js';
import { getCommand } from '../testbed/commands.js';

/** page D,L — reopen the most recently closed tab or window. */
export const REOPEN_CLOSED_TAB = 'reopen-closed-tab';

/** page U,L — open a new, empty incognito window. */
export const NEW_INCOGNITO_WINDOW = 'new-incognito-window';

/** link U,L — open the link in a new incognito window. */
export const OPEN_LINK_INCOGNITO = 'open-link-incognito';

/**
 * @typedef {object} ExtraCommand
 * @property {string} id the command id; never one of the study ids
 * @property {string} label the guide-plate and options-page label
 * @property {string} context the context whose trie it joins
 * @property {ReadonlyArray<string>} tokens its stroke
 */

/**
 * The registry, in the order the options page lists them.
 *
 * @type {ReadonlyArray<ExtraCommand>}
 */
export const EXTRA_COMMANDS = Object.freeze([
  Object.freeze({
    id: REOPEN_CLOSED_TAB,
    label: 'Reopen closed tab',
    context: CONTEXT_PAGE,
    tokens: Object.freeze(['D', 'L']),
  }),
  Object.freeze({
    id: NEW_INCOGNITO_WINDOW,
    label: 'New incognito window',
    context: CONTEXT_PAGE,
    tokens: Object.freeze(['U', 'L']),
  }),
  Object.freeze({
    id: OPEN_LINK_INCOGNITO,
    label: 'Open in incognito window',
    context: CONTEXT_LINK,
    tokens: Object.freeze(['U', 'L']),
  }),
]);

/** The three ids, in registry order. */
export const EXTRA_COMMAND_IDS = Object.freeze(EXTRA_COMMANDS.map((command) => command.id));

/**
 * The registry in the trie's entry shape — the same shape as the testbed's
 * `VOCABULARY` — so `bindings.js` can lay it into the extension's trie.
 *
 * @type {ReadonlyArray<{ context: string, tokens: ReadonlyArray<string>, command: string }>}
 */
export const EXTRA_VOCABULARY = Object.freeze(
  EXTRA_COMMANDS.map((command) =>
    Object.freeze({ context: command.context, tokens: command.tokens, command: command.id }),
  ),
);

/** @type {Map<string, ExtraCommand>} */
const BY_ID = new Map(EXTRA_COMMANDS.map((command) => [command.id, command]));

/**
 * The registry's own trie, private to this module, so an exact lookup is the
 * engine's answer (`src/engine/trie.js`), not a second matcher. Built once; a
 * duplicate slot in the table above would throw here, at load.
 */
const EXTRA_TRIE = createGestureTrie(EXTRA_VOCABULARY);

/**
 * @param {unknown} id a command id
 * @returns {ExtraCommand | null} the built-in command, or null when it is not one
 */
export function getExtraCommand(id) {
  return typeof id === 'string' ? (BY_ID.get(id) ?? null) : null;
}

/**
 * @param {unknown} id a command id
 * @returns {boolean} whether it is one of the extension's built-in commands
 */
export function isExtraCommand(id) {
  return getExtraCommand(id) !== null;
}

/**
 * @param {string} context one of the four contexts
 * @returns {ExtraCommand[]} that context's built-in commands, in registry order
 */
export function extraCommandsForContext(context) {
  return EXTRA_COMMANDS.filter((command) => command.context === context);
}

/**
 * The built-in command bound to `(context, tokens)`, or null. Only an exact
 * match counts, as for `commandIdFor` in the testbed.
 *
 * @param {string} context the active context
 * @param {ReadonlyArray<string>} tokens the token sequence
 * @returns {string | null} the command id, or null
 */
export function extraCommandIdFor(context, tokens) {
  if (typeof context !== 'string' || context.length === 0) return null;
  if (!Array.isArray(tokens) || tokens.length === 0) return null;
  const result = EXTRA_TRIE.lookup(context, tokens);
  return result.status === MATCH_EXACT ? result.command : null;
}

/**
 * The label of any command the extension can run: a built-in one from this
 * registry, a study one from `commands.js`, else the id itself (the guide's
 * own fallback). This is the `labelFor` the extension hands the guide renderer
 * and the pruner, so a plate reads "Reopen closed tab", never its id.
 *
 * @param {unknown} id a command id
 * @returns {string} its label
 */
export function labelForCommand(id) {
  const extra = getExtraCommand(id);
  if (extra !== null) return extra.label;
  const study = typeof id === 'string' ? getCommand(id) : null;
  return study === null ? String(id) : study.label;
}
