/**
 * PRISM study command vocabulary — SRS §3.2 FR-08 (with A-2, A-3), FR-07;
 * VRM FR-08 row.
 *
 * The 16 cells of the study vocabulary table (SRS §3.2), copied exactly:
 *
 *   | Stroke | Page             | Link                   | Image             | Selection   |
 *   | D      | Scroll to bottom | Open in background tab | Save image        | Define      |
 *   | U      | Scroll to top    | Open in new window     | Open image in tab | Search this |
 *   | L      | Back             | Copy link              | Copy image        | Copy        |
 *   | R      | Forward          | Bookmark link          | —                 | —           |
 *   | D, R   | Close tab        | —                      | —                 | —           |
 *   | U, R   | New tab          | —                      | —                 | —           |
 *
 * Page 6 + link 4 + image 3 + selection 3 = 16. The two em-dashes on the `R`
 * row are *absences*, not omissions: `R` on an image and `R` on a selection
 * must match nothing at all. They must never fall through to a neighbouring
 * command or to the page vocabulary — in the contextual conditions the page
 * column applies to page origins only; the fixed-vocabulary condition (A-4)
 * applies it everywhere by swapping the whole vocabulary, not by leaking
 * single cells. `D,R` and `U,R` exist in the page context only.
 *
 * NATIVE vs SIMULATED (A-3) — 10 native, 6 simulated.
 *
 * Native (the page really does it):
 *   scroll-to-bottom, scroll-to-top  `window.scrollTo` (SRS §2.5).
 *   back, forward                    History API, *session-guarded*: the
 *                                    adapter steps only through history
 *                                    entries created since the session began
 *                                    (the testbed's own fragment links), so a
 *                                    Back stroke can never navigate out of the
 *                                    testbed and destroy an unexported trial
 *                                    log (FR-17, FR-19). With no in-session
 *                                    entry to move to it degrades to an
 *                                    announced simulation instead.
 *   copy-link, copy, copy-image      Clipboard API (SRS §2.5). `copy-image`
 *                                    copies the image's *source* — the `src`
 *                                    URL of an `<img>`, the SVG markup of the
 *                                    testbed's inline SVG figures. Writing
 *                                    raster bytes would need a rasterised
 *                                    `image/png` blob in a `ClipboardItem`;
 *                                    that fails silently without document
 *                                    focus and is not what the study measures,
 *                                    so it is deliberately out of scope.
 *   open-image-in-tab                `window.open` on the image's URL, or on a
 *                                    blob URL minted from the inline SVG
 *                                    markup (top-level `data:` navigation is
 *                                    blocked by current browsers; `blob:` is
 *                                    not).
 *   define, search-this              A-2: these open a real public web page in
 *                                    a new tab — a dictionary entry and a
 *                                    search-results page. No third-party API,
 *                                    no key, no quota (SRS §2.6). Both go
 *                                    through `openTab`, which is guarded by
 *                                    `openRealPages` — OFF by default, so the
 *                                    test suite and any headless checklist run
 *                                    never spawn a browser tab.
 *
 * Simulated (a web page cannot perform these on itself — A-3), each with a
 * prominent, immediate, observable in-page effect and a SIMULATED badge:
 *   close-tab               `window.close()` is honoured only for windows a
 *                           script itself opened; a tab the participant
 *                           navigated to cannot close itself. Were it to
 *                           succeed it would take the running session and its
 *                           unexported log with it.
 *   new-tab                 The browser's New Tab page is a privileged URL
 *                           (`chrome://newtab`) that page script may not
 *                           navigate to, and a script-opened window needs a
 *                           trusted activation that a secondary-button release
 *                           does not reliably give.
 *   bookmark-link           Adding a bookmark writes to the browser profile's
 *                           bookmark store. The old page-level hooks
 *                           (`window.sidebar.addPanel`, `external.AddFavorite`)
 *                           are gone from every current browser; a page can
 *                           only ask the user to press Ctrl+D.
 *   save-image              Saving to disk without a dialog (A-3's wording) is
 *                           exactly what a page may not do, and a real
 *                           download would raise OS-level UI in the middle of
 *                           a timed trial.
 *   open-in-background-tab  No API lets a page request *background* placement:
 *                           whether a new tab takes focus is a browser and
 *                           user-preference decision. A focus steal would also
 *                           end stroke capture mid-trial.
 *   open-in-new-window      `window.open` with window features is downgraded
 *                           to a plain tab by most current browsers and is
 *                           gated by the popup blocker; a real window would
 *                           take focus off the timed task.
 * Simulation preserves validity because the study measures command
 * *selection*, not command *effect* (A-3); the extension demonstrator performs
 * these natively (Phase 6, SRS §3.5).
 *
 * SHAPE OF THIS MODULE
 *   - The vocabulary is plain data (`COMMANDS`) loaded into the per-context
 *     tries of `src/engine/trie.js` — matching is that module's job, not this
 *     one's (FR-07). The contexts are exactly the four of
 *     `src/engine/context-resolver.js`.
 *   - A command is a function of `(context, tokens, targetElement)` plus an
 *     injected `effects` object. Nothing here touches the DOM at module level
 *     — not even to read it — so the module imports cleanly under Node and the
 *     16-cell checklist can run against a recording double
 *     (`createRecordingEffects`). `createDomEffects` is the only browser-side
 *     adapter, and it reads its globals at call time.
 *   - Every execution returns one structured result: which command ran, native
 *     or simulated, and the observable effect produced — the three things
 *     FR-17's "executed command" field and the FR-08 checklist need.
 */

import {
  CONTEXT_IMAGE,
  CONTEXT_LINK,
  CONTEXT_PAGE,
  CONTEXT_SELECTION,
} from '../engine/context-resolver.js';
import { MATCH_EXACT, createGestureTrie } from '../engine/trie.js';

/** A command the page performs for real. */
export const NATIVE = 'native';

/** A command a page cannot perform on itself; the testbed stands in (A-3). */
export const SIMULATED = 'simulated';

/** Effect kinds reported back in `result.effect.type`. */
export const EFFECT_SCROLL = 'scroll';
export const EFFECT_HISTORY = 'history';
export const EFFECT_CLIPBOARD = 'clipboard';
export const EFFECT_NEW_TAB = 'new-tab';
export const EFFECT_SIMULATION = 'simulation';

/** Result statuses. */
export const STATUS_EXECUTED = 'executed';
export const STATUS_NO_COMMAND = 'no-command';
export const STATUS_ERROR = 'error';

/**
 * A-2 targets. Public web pages, no API, no key, no quota; both are URLs a
 * human could type. `{q}` is replaced with the URI-encoded selection.
 */
export const DEFINE_URL_TEMPLATE = 'https://en.wiktionary.org/wiki/Special:Search?search={q}';
export const SEARCH_URL_TEMPLATE = 'https://duckduckgo.com/?q={q}';

/** Selection text longer than this is trimmed before it goes into a URL. */
export const MAX_QUERY_CHARS = 200;

/** Longest label echoed back in an effect summary or banner. */
const MAX_LABEL_CHARS = 72;

/** How far `climb` walks up the ancestor chain before giving up. */
const MAX_CLIMB_DEPTH = 64;

// --- small DOM-free helpers -------------------------------------------------

/**
 * @param {unknown} node candidate node
 * @returns {boolean} whether it looks like an element node
 */
function isElement(node) {
  return Boolean(node) && typeof node === 'object' && node.nodeType === 1;
}

/**
 * Read an attribute defensively — shims and detached nodes may lack the method.
 *
 * @param {object} node the node
 * @param {string} name the attribute name
 * @returns {string | null} the value, or null
 */
function attr(node, name) {
  if (!isElement(node) || typeof node.getAttribute !== 'function') return null;
  try {
    const value = node.getAttribute(name);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} node the node
 * @returns {string} the node's tag name, upper case, or ''
 */
function tagOf(node) {
  return isElement(node) && typeof node.tagName === 'string' ? node.tagName.toUpperCase() : '';
}

/**
 * @param {object} node the node
 * @returns {object | null} the node's parent element, or null
 */
function parentOf(node) {
  if (!node || typeof node !== 'object') return null;
  const parent = node.parentElement ?? node.parentNode ?? null;
  return isElement(parent) ? parent : null;
}

/**
 * Walk up from `node` (inclusive) to the first ancestor `predicate` accepts.
 * The context resolver already fixed *which* context we are in; this only
 * finds the element carrying the payload — the `<a>` above a `<span>`, the
 * `<svg>` above a `<path>`.
 *
 * @param {object} node the starting node
 * @param {(candidate: object) => boolean} predicate the test
 * @returns {object | null} the matching element, or null
 */
function climb(node, predicate) {
  let current = isElement(node) ? node : parentOf(node);
  for (let depth = 0; current && depth < MAX_CLIMB_DEPTH; depth += 1) {
    if (predicate(current)) return current;
    current = parentOf(current);
  }
  return null;
}

/**
 * @param {unknown} value any value
 * @returns {string} whitespace-collapsed, trimmed text
 */
function collapse(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

/**
 * @param {string} text the text
 * @param {number} max the cap
 * @returns {string} `text`, ellipsised if it exceeded `max`
 */
function truncate(text, max) {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`;
}

/**
 * @param {object} node the node
 * @returns {string} its collapsed text content
 */
function textOf(node) {
  if (!node || typeof node !== 'object') return '';
  if (typeof node.textContent === 'string') return collapse(node.textContent);
  if (typeof node.nodeValue === 'string') return collapse(node.nodeValue);
  return '';
}

/**
 * @param {object} node the element
 * @returns {string | null} its serialised markup, when available
 */
function markupOf(node) {
  if (!isElement(node)) return null;
  const markup = node.outerHTML;
  return typeof markup === 'string' && markup.length > 0 ? markup : null;
}

/**
 * Turn a label into a plausible file name for the save-image simulation.
 *
 * @param {string} label the image's accessible name or source
 * @param {string} extension the extension, without the dot
 * @returns {string} a safe file name
 */
function fileNameFrom(label, extension) {
  const slug = collapse(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'image'}.${extension}`;
}

/**
 * @param {string} template a URL template containing `{q}`
 * @param {string} query the raw query text
 * @returns {string} the built URL
 */
function buildQueryUrl(template, query) {
  return template.replace('{q}', encodeURIComponent(truncate(query, MAX_QUERY_CHARS)));
}

// --- the vocabulary ---------------------------------------------------------

/**
 * @typedef {object} CommandSpec
 * @property {string} id stable command id, logged verbatim (FR-17)
 * @property {string} label the SRS §3.2 label, verbatim
 * @property {string} context one of selection / image / link / page
 * @property {ReadonlyArray<string>} tokens the bound stroke, e.g. ['D','R']
 * @property {'native' | 'simulated'} kind per A-3
 * @property {string} why for a simulated command, why it cannot be native
 * @property {(args: object) => object} run performs it through `effects`
 */

/**
 * The 16 commands, in SRS §3.2 table order (page, link, image, selection; and
 * within each context D, U, L, R, then D-R, U-R). Each `run` receives one
 * argument bag — `{ context, tokens, target, info, effects, options, command }`
 * — and returns the effect descriptor of its single `effects` call.
 *
 * @type {ReadonlyArray<CommandSpec>}
 */
export const COMMANDS = Object.freeze([
  // --- page -----------------------------------------------------------------
  Object.freeze({
    id: 'scroll-to-bottom',
    label: 'Scroll to bottom',
    context: CONTEXT_PAGE,
    tokens: Object.freeze(['D']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, target }) =>
      effects.scrollTo({ position: 'bottom', commandId: command.id, target }),
  }),
  Object.freeze({
    id: 'scroll-to-top',
    label: 'Scroll to top',
    context: CONTEXT_PAGE,
    tokens: Object.freeze(['U']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, target }) =>
      effects.scrollTo({ position: 'top', commandId: command.id, target }),
  }),
  Object.freeze({
    id: 'back',
    label: 'Back',
    context: CONTEXT_PAGE,
    tokens: Object.freeze(['L']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, target }) =>
      effects.historyGo({ delta: -1, commandId: command.id, target }),
  }),
  Object.freeze({
    id: 'forward',
    label: 'Forward',
    context: CONTEXT_PAGE,
    tokens: Object.freeze(['R']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, target }) =>
      effects.historyGo({ delta: 1, commandId: command.id, target }),
  }),
  Object.freeze({
    id: 'close-tab',
    label: 'Close tab',
    context: CONTEXT_PAGE,
    tokens: Object.freeze(['D', 'R']),
    kind: SIMULATED,
    why:
      'window.close() closes only script-opened windows, and a real close would end the session and lose its unexported log.',
    run: ({ effects, command, target }) =>
      effects.simulate({
        commandId: command.id,
        title: command.label,
        message: 'This tab would now close.',
        variant: 'overlay',
        target,
      }),
  }),
  Object.freeze({
    id: 'new-tab',
    label: 'New tab',
    context: CONTEXT_PAGE,
    tokens: Object.freeze(['U', 'R']),
    kind: SIMULATED,
    why:
      'The browser New Tab page is a privileged URL page script may not open, and popup blocking gates script-opened windows.',
    run: ({ effects, command, target }) =>
      effects.simulate({
        commandId: command.id,
        title: command.label,
        message: 'A new, empty tab would open and take focus.',
        variant: 'overlay',
        target,
      }),
  }),

  // --- link -----------------------------------------------------------------
  Object.freeze({
    id: 'open-in-background-tab',
    label: 'Open in background tab',
    context: CONTEXT_LINK,
    tokens: Object.freeze(['D']),
    kind: SIMULATED,
    why:
      'No API lets a page request background placement for a new tab; a real tab would steal focus and end stroke capture.',
    run: ({ effects, command, info, target }) =>
      effects.simulate({
        commandId: command.id,
        title: command.label,
        message: `${info.label} would open in a tab behind this one.`,
        variant: 'target',
        target,
      }),
  }),
  Object.freeze({
    id: 'open-in-new-window',
    label: 'Open in new window',
    context: CONTEXT_LINK,
    tokens: Object.freeze(['U']),
    kind: SIMULATED,
    why:
      'window.open with window features is downgraded to a tab by current browsers and popup-blocked without a trusted activation.',
    run: ({ effects, command, info, target }) =>
      effects.simulate({
        commandId: command.id,
        title: command.label,
        message: `${info.label} would open in a separate browser window.`,
        variant: 'overlay',
        target,
      }),
  }),
  Object.freeze({
    id: 'copy-link',
    label: 'Copy link',
    context: CONTEXT_LINK,
    tokens: Object.freeze(['L']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, info, target }) =>
      effects.copyText({
        text: info.url ?? info.text,
        kind: 'link-url',
        commandId: command.id,
        target,
      }),
  }),
  Object.freeze({
    id: 'bookmark-link',
    label: 'Bookmark link',
    context: CONTEXT_LINK,
    tokens: Object.freeze(['R']),
    kind: SIMULATED,
    why:
      'Bookmarks live in the browser profile; the old page-level hooks are removed, so a page can only suggest Ctrl+D.',
    run: ({ effects, command, info, target }) =>
      effects.simulate({
        commandId: command.id,
        title: command.label,
        message: `${info.label} would be added to your bookmarks.`,
        variant: 'target',
        target,
      }),
  }),

  // --- image ----------------------------------------------------------------
  Object.freeze({
    id: 'save-image',
    label: 'Save image',
    context: CONTEXT_IMAGE,
    tokens: Object.freeze(['D']),
    kind: SIMULATED,
    why:
      'Saving to disk without a dialog is browser-privileged (A-3), and a real download raises OS UI inside a timed trial.',
    run: ({ effects, command, info, target }) =>
      effects.simulate({
        commandId: command.id,
        title: command.label,
        message: `Saved as ${info.fileName}.`,
        variant: 'target',
        target,
      }),
  }),
  Object.freeze({
    id: 'open-image-in-tab',
    label: 'Open image in tab',
    context: CONTEXT_IMAGE,
    tokens: Object.freeze(['U']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, info, target }) =>
      effects.openTab({
        url: info.src,
        markup: info.markup,
        mediaType: info.mediaType,
        purpose: 'image',
        commandId: command.id,
        target,
      }),
  }),
  Object.freeze({
    id: 'copy-image',
    label: 'Copy image',
    context: CONTEXT_IMAGE,
    tokens: Object.freeze(['L']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, info, target }) =>
      effects.copyText({
        text: info.src ?? info.markup ?? info.text,
        kind: info.src ? 'image-url' : 'image-markup',
        commandId: command.id,
        target,
      }),
  }),

  // --- selection ------------------------------------------------------------
  Object.freeze({
    id: 'define',
    label: 'Define',
    context: CONTEXT_SELECTION,
    tokens: Object.freeze(['D']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, info, options, target }) =>
      effects.openTab({
        url: buildQueryUrl(options.defineUrlTemplate, info.text),
        purpose: 'define',
        commandId: command.id,
        target,
      }),
  }),
  Object.freeze({
    id: 'search-this',
    label: 'Search this',
    context: CONTEXT_SELECTION,
    tokens: Object.freeze(['U']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, info, options, target }) =>
      effects.openTab({
        url: buildQueryUrl(options.searchUrlTemplate, info.text),
        purpose: 'search',
        commandId: command.id,
        target,
      }),
  }),
  Object.freeze({
    id: 'copy',
    label: 'Copy',
    context: CONTEXT_SELECTION,
    tokens: Object.freeze(['L']),
    kind: NATIVE,
    why: '',
    run: ({ effects, command, info, target }) =>
      effects.copyText({
        text: info.text,
        kind: 'selection-text',
        commandId: command.id,
        target,
      }),
  }),
]);

/**
 * The two cells the SRS table leaves empty. Exported so the FR-08 checklist and
 * its tests assert an *absence* explicitly rather than by omission.
 *
 * @type {ReadonlyArray<{ context: string, tokens: ReadonlyArray<string> }>}
 */
export const ABSENT_CELLS = Object.freeze([
  Object.freeze({ context: CONTEXT_IMAGE, tokens: Object.freeze(['R']) }),
  Object.freeze({ context: CONTEXT_SELECTION, tokens: Object.freeze(['R']) }),
]);

/**
 * Trie-ready mappings: context, tokens, and the command *id* as the payload.
 * The trie stores ids, never functions, so a logged command is a plain string
 * and the replay harness stays comparable.
 *
 * @type {ReadonlyArray<{ context: string, tokens: ReadonlyArray<string>, command: string }>}
 */
export const VOCABULARY = Object.freeze(
  COMMANDS.map((command) =>
    Object.freeze({ context: command.context, tokens: command.tokens, command: command.id }),
  ),
);

/** @type {Map<string, CommandSpec>} */
const BY_ID = new Map(COMMANDS.map((command) => [command.id, command]));

/**
 * The FR-08 acceptance checklist: one row per cell of the SRS §3.2 table,
 * including the two absent ones (`commandId: null`). 18 rows, 16 commands.
 *
 * @type {ReadonlyArray<{
 *   cell: string, context: string, tokens: ReadonlyArray<string>,
 *   commandId: string | null, label: string | null, kind: string | null
 * }>}
 */
export const FR08_CHECKLIST = Object.freeze([
  ...COMMANDS.map((command) =>
    Object.freeze({
      cell: `${command.context}/${command.tokens.join(',')}`,
      context: command.context,
      tokens: command.tokens,
      commandId: command.id,
      label: command.label,
      kind: command.kind,
    }),
  ),
  ...ABSENT_CELLS.map((cell) =>
    Object.freeze({
      cell: `${cell.context}/${cell.tokens.join(',')}`,
      context: cell.context,
      tokens: cell.tokens,
      commandId: null,
      label: null,
      kind: null,
    }),
  ),
]);

/**
 * A fresh per-context trie set carrying the whole study vocabulary (FR-07).
 * Callers that swap vocabularies per condition (A-4) build their own from
 * `COMMANDS`; this one is the standard contextual mapping.
 *
 * @returns {ReturnType<typeof createGestureTrie>} the trie set
 */
export function createVocabularyTrie() {
  return createGestureTrie(VOCABULARY);
}

/** Module-private instance backing the lookup helpers below. */
const VOCABULARY_TRIE = createVocabularyTrie();

/**
 * @param {string} id a command id
 * @returns {CommandSpec | null} the spec, or null when unknown
 */
export function getCommand(id) {
  return BY_ID.get(id) ?? null;
}

/**
 * Every command of one context, in table order.
 *
 * @param {string} context one of the four contexts
 * @returns {CommandSpec[]} the commands, possibly empty
 */
export function commandsForContext(context) {
  return COMMANDS.filter((command) => command.context === context);
}

/**
 * The id bound to `(context, tokens)`, or null. Only an *exact* trie match
 * counts: an unbound prefix and an off-trie sequence both answer null, which is
 * how the absent `R` cells stay absent (FR-05).
 *
 * @param {string} context the active context
 * @param {ReadonlyArray<string>} tokens the token sequence
 * @returns {string | null} the command id, or null
 */
export function commandIdFor(context, tokens) {
  if (typeof context !== 'string' || context.length === 0) return null;
  if (!Array.isArray(tokens) || tokens.length === 0) return null;
  const result = VOCABULARY_TRIE.lookup(context, tokens);
  return result.status === MATCH_EXACT ? result.command : null;
}

/**
 * @param {string} context the active context
 * @param {ReadonlyArray<string>} tokens the token sequence
 * @returns {CommandSpec | null} the matched command spec, or null
 */
export function resolveCommand(context, tokens) {
  const id = commandIdFor(context, tokens);
  return id === null ? null : getCommand(id);
}

// --- target description -----------------------------------------------------

/**
 * @typedef {object} TargetInfo
 * @property {string} context the context the command ran in
 * @property {string} tag tag name of the element the payload came from
 * @property {string | null} url a link's URL
 * @property {string | null} src an image's source URL
 * @property {string | null} markup an inline image's serialised markup
 * @property {string | null} mediaType the inline image's media type
 * @property {string | null} fileName the file name a save would use
 * @property {string} text the text payload (selection, link text, image name)
 * @property {string} label a short human-readable descriptor for logs and UI
 */

/**
 * Describe what a command should act on. Reads attributes and text only — it
 * never writes to the DOM — and copes with a null target, so every command
 * still produces a result when the harness replays one headlessly.
 *
 * @param {string} context the resolved context
 * @param {object | null} target the press target element
 * @param {object} [options] `{ selectionText, getSelectionText }`
 * @returns {TargetInfo} the description
 */
export function describeTarget(context, target, options = {}) {
  const settings = options ?? {};
  const info = {
    context,
    tag: tagOf(target),
    url: null,
    src: null,
    markup: null,
    mediaType: null,
    fileName: null,
    text: '',
    label: '',
  };

  if (context === CONTEXT_LINK) {
    const anchor =
      climb(target, (node) => tagOf(node) === 'A' || attr(node, 'href') !== null) ?? target;
    const href = typeof anchor?.href === 'string' ? anchor.href : attr(anchor, 'href');
    info.tag = tagOf(anchor) || info.tag;
    info.url = typeof href === 'string' && href.length > 0 ? href : null;
    info.text = textOf(anchor) || collapse(attr(anchor, 'aria-label') ?? '');
    info.label =
      info.url && info.text
        ? `"${truncate(info.text, 40)}" (${info.url})`
        : truncate(info.text || info.url || 'this link', MAX_LABEL_CHARS);
    return info;
  }

  if (context === CONTEXT_IMAGE) {
    const image =
      climb(
        target,
        (node) =>
          ['IMG', 'SVG', 'PICTURE', 'CANVAS'].includes(tagOf(node)) ||
          attr(node, 'src') !== null ||
          (attr(node, 'role') ?? '') === 'img',
      ) ?? target;
    const currentSrc = typeof image?.currentSrc === 'string' ? image.currentSrc : '';
    const directSrc = typeof image?.src === 'string' ? image.src : '';
    const src = currentSrc || directSrc || attr(image, 'src') || '';
    const name =
      collapse(attr(image, 'alt') ?? '') ||
      collapse(attr(image, 'aria-label') ?? '') ||
      collapse(attr(image, 'data-prism-image-name') ?? '');
    info.tag = tagOf(image) || info.tag;
    info.src = src.length > 0 ? src : null;
    info.markup = info.src === null ? markupOf(image) : null;
    info.mediaType = info.markup === null ? null : 'image/svg+xml';
    info.text = name;
    info.fileName = fileNameFrom(name || info.src || 'image', info.src ? 'img' : 'svg');
    info.label = truncate(name || info.src || 'this image', MAX_LABEL_CHARS);
    return info;
  }

  if (context === CONTEXT_SELECTION) {
    const selected =
      collapse(settings.selectionText ?? '') ||
      (typeof settings.getSelectionText === 'function'
        ? collapse(settings.getSelectionText())
        : '') ||
      textOf(target);
    info.text = selected;
    info.label = truncate(selected || 'the selected text', MAX_LABEL_CHARS);
    return info;
  }

  info.text = textOf(target);
  info.label = 'this page';
  return info;
}

// --- execution --------------------------------------------------------------

/** The five capabilities an effects object must supply. */
export const EFFECT_METHODS = Object.freeze([
  'scrollTo',
  'historyGo',
  'copyText',
  'openTab',
  'simulate',
]);

/**
 * @param {unknown} effects candidate effects object
 * @returns {object} the validated effects object
 */
function requireEffects(effects) {
  if (!effects || typeof effects !== 'object') {
    throw new TypeError('executeCommand: an effects object must be injected');
  }
  const missing = EFFECT_METHODS.filter((name) => typeof effects[name] !== 'function');
  if (missing.length > 0) {
    throw new TypeError(`executeCommand: effects is missing ${missing.join(', ')}`);
  }
  return effects;
}

/**
 * Normalise whatever an effects method returned into a descriptor with a
 * `type`, an `ok` flag and a one-line `summary` the trial log can store.
 *
 * @param {unknown} effect the raw return value
 * @param {CommandSpec} command the command that produced it
 * @param {TargetInfo} info the target description
 * @returns {object} the normalised descriptor
 */
function normaliseEffect(effect, command, info) {
  const base = effect && typeof effect === 'object' ? { ...effect } : {};
  const type = typeof base.type === 'string' && base.type.length > 0 ? base.type : 'unknown';
  const ok = base.ok === undefined ? type !== 'unknown' : Boolean(base.ok);
  const summary =
    typeof base.summary === 'string' && base.summary.length > 0
      ? base.summary
      : `${command.label} — ${type}${info.label ? ` — ${info.label}` : ''}`;
  return { ...base, type, ok, summary };
}

/**
 * @typedef {object} CommandResult
 * @property {boolean} ok whether a command ran and its effect succeeded
 * @property {string} status executed / no-command / error
 * @property {string | null} commandId the command that ran (FR-17)
 * @property {string | null} label its SRS §3.2 label
 * @property {string} context the context it ran in
 * @property {string[]} tokens the stroke that selected it
 * @property {string | null} kind native or simulated (A-3)
 * @property {boolean} simulated convenience flag, `kind === SIMULATED`
 * @property {object | null} effect the observable effect produced
 * @property {TargetInfo} target what it acted on
 * @property {string | null} error the failure message, when status is error
 */

/**
 * Execute the command bound to `(context, tokens)` on `targetElement`, through
 * the injected `effects`.
 *
 * Unmatched sequences — including the two absent `R` cells — perform **no**
 * effect at all and return `status: 'no-command'`; the caller logs that as an
 * executed command of null (FR-05, FR-17). A throwing effects method is caught
 * and reported, never rethrown, so one broken command cannot break a trial.
 *
 * @param {string} context the context resolved at press (FR-06)
 * @param {ReadonlyArray<string>} tokens the committed token sequence
 * @param {object | null} [targetElement] the press target
 * @param {object} [options] `{ effects, selectionText, getSelectionText,
 *   defineUrlTemplate, searchUrlTemplate }`
 * @returns {CommandResult} the structured result
 */
export function executeCommand(context, tokens, targetElement = null, options = {}) {
  const settings = {
    defineUrlTemplate: DEFINE_URL_TEMPLATE,
    searchUrlTemplate: SEARCH_URL_TEMPLATE,
    ...(options ?? {}),
  };
  const effects = requireEffects(settings.effects);
  const sequence = Array.isArray(tokens) ? [...tokens] : [];
  const info = describeTarget(context, targetElement, settings);
  const command = resolveCommand(context, sequence);

  if (command === null) {
    return {
      ok: false,
      status: STATUS_NO_COMMAND,
      commandId: null,
      label: null,
      context,
      tokens: sequence,
      kind: null,
      simulated: false,
      effect: null,
      target: info,
      error: null,
    };
  }

  try {
    const effect = normaliseEffect(
      command.run({
        context,
        tokens: sequence,
        target: targetElement,
        info,
        effects,
        options: settings,
        command,
      }),
      command,
      info,
    );
    return {
      ok: effect.ok,
      status: STATUS_EXECUTED,
      commandId: command.id,
      label: command.label,
      context,
      tokens: sequence,
      kind: command.kind,
      simulated: command.kind === SIMULATED,
      effect,
      target: info,
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      status: STATUS_ERROR,
      commandId: command.id,
      label: command.label,
      context,
      tokens: sequence,
      kind: command.kind,
      simulated: command.kind === SIMULATED,
      effect: null,
      target: info,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Bind one effects object (and its options) once, for wiring into the engine's
 * `onCommand` hook.
 *
 * @param {object} [options] the options `executeCommand` takes
 * @returns {{ execute: (context: string, tokens: ReadonlyArray<string>,
 *   target?: object | null, extra?: object) => CommandResult }} the runner
 */
export function createCommandRunner(options = {}) {
  const bound = { ...(options ?? {}) };
  requireEffects(bound.effects);
  return {
    execute(context, tokens, target = null, extra = {}) {
      return executeCommand(context, tokens, target, { ...bound, ...(extra ?? {}) });
    },
  };
}

/**
 * Run the FR-08 16-cell checklist: execute every cell of the SRS §3.2 table
 * once and report what came back, plus the two absent cells, which must
 * produce nothing.
 *
 * @param {object} [options] `{ effects, targetFor }`; `targetFor(row)` supplies
 *   a target element per row, defaulting to none
 * @returns {{ passed: number, failed: number, total: number, rows: object[] }}
 *   the report
 */
export function runFr08Checklist(options = {}) {
  const { targetFor = () => null, ...rest } = options ?? {};
  const rows = FR08_CHECKLIST.map((row) => {
    const result = executeCommand(row.context, row.tokens, targetFor(row), rest);
    const pass =
      row.commandId === null
        ? result.status === STATUS_NO_COMMAND && result.effect === null
        : result.status === STATUS_EXECUTED &&
          result.commandId === row.commandId &&
          result.kind === row.kind &&
          result.ok;
    return {
      cell: row.cell,
      expected: row.commandId,
      actual: result.commandId,
      kind: result.kind,
      effect: result.effect === null ? null : result.effect.summary,
      pass,
    };
  });
  const passed = rows.filter((row) => row.pass).length;
  return { passed, failed: rows.length - passed, total: rows.length, rows };
}

// --- effects: recording double ----------------------------------------------

/**
 * An effects object that performs nothing and records everything. This is what
 * the test suite and any headless checklist run inject: no DOM, no clipboard,
 * and — the point of A-2's guard — no browser tab ever opened.
 *
 * @returns {object} the recorder, with a `calls` array and `reset()`
 */
export function createRecordingEffects() {
  const calls = [];

  /**
   * @param {string} method the effects method called
   * @param {object} payload its argument
   * @param {object} descriptor the effect descriptor to return
   * @returns {object} `descriptor`
   */
  function record(method, payload, descriptor) {
    calls.push({ method, payload });
    return descriptor;
  }

  return {
    calls,
    reset() {
      calls.length = 0;
    },
    scrollTo(payload) {
      return record('scrollTo', payload, {
        type: EFFECT_SCROLL,
        ok: true,
        native: true,
        position: payload.position,
        summary: `Scrolled to ${payload.position} (recorded)`,
      });
    },
    historyGo(payload) {
      return record('historyGo', payload, {
        type: EFFECT_HISTORY,
        ok: true,
        native: true,
        delta: payload.delta,
        summary: `History ${payload.delta < 0 ? 'back' : 'forward'} (recorded)`,
      });
    },
    copyText(payload) {
      return record('copyText', payload, {
        type: EFFECT_CLIPBOARD,
        ok: true,
        native: true,
        kind: payload.kind,
        characters: typeof payload.text === 'string' ? payload.text.length : 0,
        summary: `Copied ${payload.kind} (recorded)`,
      });
    },
    openTab(payload) {
      return record('openTab', payload, {
        type: EFFECT_NEW_TAB,
        ok: true,
        native: true,
        opened: false,
        url: payload.url ?? null,
        purpose: payload.purpose,
        summary: `Would open ${payload.url ?? payload.purpose} (recorded, no tab)`,
      });
    },
    simulate(payload) {
      return record('simulate', payload, {
        type: EFFECT_SIMULATION,
        ok: true,
        native: false,
        commandId: payload.commandId,
        variant: payload.variant,
        summary: `${payload.title}: ${payload.message} (recorded)`,
      });
    },
  };
}

// --- effects: browser adapter -----------------------------------------------

/** How long a native confirmation stays up, ms. */
const NATIVE_BANNER_MS = 1600;

/** How long a simulated effect stays up, ms — longer, it *is* the effect. */
const SIMULATED_BANNER_MS = 2600;

/** How long the target outline flashes, ms. */
const FLASH_MS = 900;

/** How long a window-level simulation curtain stays up, ms. */
const OVERLAY_MS = 1100;

/**
 * The browser-side effects object (A-3). It is the *only* place in this module
 * that touches the DOM, and it does so lazily: globals are read when a method
 * runs, never at import, so `commands.js` still imports under plain Node.
 *
 * Every effect is announced in one live-region banner docked bottom-left (it
 * clears the 320 px experimenter panel at 1440 px and the 56 px bottom sheet at
 * 375 px). Simulated effects carry a SIMULATED badge, hold longer, and
 * additionally flash their target element or drop a full-viewport curtain —
 * the prominent, immediate, observable effect A-3 requires. Both surfaces are
 * display-only: `pointer-events: none`, never focusable, nothing added to the
 * tab order, as LOFI-LAYOUT §6.5 requires of the guide and prompt surfaces.
 *
 * @param {object} [options] adapter options
 * @param {object} [options.doc] the document (default `globalThis.document`)
 * @param {object} [options.win] the window (default `globalThis.window`)
 * @param {object} [options.nav] the navigator (default `globalThis.navigator`)
 * @param {object} [options.host] element the banner is appended to
 * @param {boolean} [options.openRealPages] A-2 guard, OFF by default: while
 *   false, define / search this / open image in tab announce the URL they would
 *   open instead of opening it, so no test or checklist run spawns a tab
 * @param {boolean} [options.announceNative] show the banner for native effects
 * @returns {object} the effects object, plus `historyBudget()` and `destroy()`
 */
export function createDomEffects(options = {}) {
  const {
    doc = globalThis.document,
    win = globalThis.window ?? globalThis,
    nav = globalThis.navigator,
    host = null,
    openRealPages = false,
    announceNative = true,
  } = options ?? {};

  if (!doc || typeof doc.createElement !== 'function') {
    throw new TypeError('createDomEffects: a document with createElement is required');
  }

  let banner = null;
  let bannerTitle = null;
  let bannerDetail = null;
  let bannerBadge = null;
  let bannerTimer = null;
  let overlay = null;
  let overlayTimer = null;

  /**
   * In-session history budget. Back may step only over entries this session
   * created (the testbed's fragment links), never out of the testbed itself.
   */
  let backBudget = 0;
  let forwardBudget = 0;
  let programmaticNavs = 0;

  /**
   * A fragment link moved the page: that is one in-session entry we may now
   * step back over. Our own `history.go` calls are excluded.
   *
   * @returns {void}
   */
  function onHashChange() {
    if (programmaticNavs > 0) {
      programmaticNavs -= 1;
      return;
    }
    backBudget += 1;
    forwardBudget = 0;
  }

  if (typeof win?.addEventListener === 'function') {
    win.addEventListener('hashchange', onHashChange);
  }

  /**
   * @param {object} element the element
   * @param {Record<string, string>} styles style declarations
   * @returns {void}
   */
  function style(element, styles) {
    if (!element || typeof element.style !== 'object' || element.style === null) return;
    for (const [property, value] of Object.entries(styles)) {
      element.style[property] = value;
    }
  }

  /**
   * @param {number | null} timer a timer handle
   * @returns {null} always null, for reassignment
   */
  function clear(timer) {
    if (timer !== null && typeof win?.clearTimeout === 'function') win.clearTimeout(timer);
    return null;
  }

  /**
   * @param {() => void} fn the callback
   * @param {number} ms the delay
   * @returns {number | null} the timer handle
   */
  function after(fn, ms) {
    return typeof win?.setTimeout === 'function' ? win.setTimeout(fn, ms) : null;
  }

  /**
   * @returns {object | null} the container the banner and curtain live in
   */
  function container() {
    return host ?? doc.body ?? doc.documentElement ?? null;
  }

  /**
   * Build the banner once, on first use — never at module load.
   *
   * @returns {object | null} the banner element
   */
  function ensureBanner() {
    if (banner) return banner;
    const root = container();
    if (!root || typeof root.appendChild !== 'function') return null;

    banner = doc.createElement('div');
    banner.className = 'prism-effect-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.setAttribute('data-prism-effect', 'idle');
    style(banner, {
      position: 'fixed',
      left: '16px',
      right: '16px',
      bottom: '72px',
      zIndex: '32',
      maxWidth: '560px',
      display: 'none',
      gap: '10px',
      alignItems: 'baseline',
      flexWrap: 'wrap',
      padding: '12px 16px',
      borderRadius: '8px',
      background: '#14181f',
      color: '#ffffff',
      font: '600 15px/1.4 "Segoe UI", system-ui, sans-serif',
      boxShadow: '0 6px 20px rgba(0, 0, 0, 0.35)',
      pointerEvents: 'none',
    });

    // #ffd75e on #14181f is 11.9:1; #eef1f6 on #14181f is 14.4:1 (WCAG 2.2 AA).
    bannerBadge = doc.createElement('span');
    bannerBadge.className = 'prism-effect-banner__badge';
    bannerBadge.textContent = 'SIMULATED';
    style(bannerBadge, {
      display: 'none',
      padding: '2px 8px',
      borderRadius: '999px',
      background: '#ffd75e',
      color: '#14181f',
      font: '700 12px/1.6 "Segoe UI", system-ui, sans-serif',
      letterSpacing: '0.06em',
    });

    bannerTitle = doc.createElement('strong');
    bannerTitle.className = 'prism-effect-banner__title';

    bannerDetail = doc.createElement('span');
    bannerDetail.className = 'prism-effect-banner__detail';
    style(bannerDetail, {
      font: '400 15px/1.4 "Segoe UI", system-ui, sans-serif',
      color: '#eef1f6',
    });

    banner.appendChild(bannerBadge);
    banner.appendChild(bannerTitle);
    banner.appendChild(bannerDetail);
    root.appendChild(banner);
    return banner;
  }

  /**
   * Show one effect announcement.
   *
   * @param {string} title the command label
   * @param {string} detail the observable detail
   * @param {boolean} simulated whether to show the SIMULATED badge
   * @returns {void}
   */
  function announce(title, detail, simulated) {
    if (!simulated && !announceNative) return;
    const element = ensureBanner();
    if (!element) return;
    bannerTitle.textContent = title;
    bannerDetail.textContent = detail;
    style(bannerBadge, { display: simulated ? 'inline-block' : 'none' });
    style(element, { display: 'flex' });
    element.setAttribute('data-prism-effect', simulated ? SIMULATED : NATIVE);
    bannerTimer = clear(bannerTimer);
    bannerTimer = after(
      () => {
        style(element, { display: 'none' });
        element.setAttribute('data-prism-effect', 'idle');
      },
      simulated ? SIMULATED_BANNER_MS : NATIVE_BANNER_MS,
    );
  }

  /**
   * Outline the element a simulated command acted on, briefly.
   *
   * @param {object | null} target the element
   * @returns {void}
   */
  function flash(target) {
    if (!isElement(target) || typeof target.setAttribute !== 'function') return;
    const previous = target.style?.outline ?? '';
    style(target, { outline: '4px solid #ffd75e', outlineOffset: '3px' });
    target.setAttribute('data-prism-effect-flash', 'on');
    after(() => {
      style(target, { outline: previous, outlineOffset: '' });
      if (typeof target.removeAttribute === 'function') {
        target.removeAttribute('data-prism-effect-flash');
      }
    }, FLASH_MS);
  }

  /**
   * Drop a full-viewport curtain for window-level simulations (close tab, new
   * tab, new window): the whole viewport changing is the observable stand-in
   * for the whole window changing.
   *
   * @param {string} title the command label
   * @returns {void}
   */
  function curtain(title) {
    const root = container();
    if (!root || typeof root.appendChild !== 'function') return;
    if (!overlay) {
      overlay = doc.createElement('div');
      overlay.className = 'prism-effect-overlay';
      overlay.setAttribute('aria-hidden', 'true');
      style(overlay, {
        position: 'fixed',
        inset: '0',
        zIndex: '31',
        display: 'none',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(20, 24, 31, 0.86)',
        color: '#ffffff',
        font: '700 28px/1.3 "Segoe UI", system-ui, sans-serif',
        textAlign: 'center',
        padding: '24px',
        pointerEvents: 'none',
      });
      root.appendChild(overlay);
    }
    overlay.textContent = `${title} (simulated)`;
    style(overlay, { display: 'flex' });
    overlayTimer = clear(overlayTimer);
    overlayTimer = after(() => style(overlay, { display: 'none' }), OVERLAY_MS);
  }

  /**
   * Put text on the system clipboard, with a synchronous fallback and a
   * last-resort announcement, so the effect is observable either way.
   *
   * @param {string} text the text
   * @returns {{ ok: boolean, method: string }} what happened
   */
  function writeClipboard(text) {
    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
      try {
        const promise = nav.clipboard.writeText(text);
        if (promise && typeof promise.catch === 'function') {
          promise.catch(() => announce('Copy failed', 'The clipboard refused the write.', false));
        }
        return { ok: true, method: 'async-clipboard' };
      } catch {
        /* fall through to execCommand */
      }
    }
    if (typeof doc.execCommand === 'function' && typeof doc.body?.appendChild === 'function') {
      try {
        const field = doc.createElement('textarea');
        field.value = text;
        field.setAttribute('aria-hidden', 'true');
        style(field, { position: 'fixed', top: '-1000px', opacity: '0' });
        doc.body.appendChild(field);
        if (typeof field.select === 'function') field.select();
        const ok = doc.execCommand('copy') !== false;
        if (typeof field.remove === 'function') field.remove();
        else if (typeof doc.body.removeChild === 'function') doc.body.removeChild(field);
        return { ok, method: 'exec-command' };
      } catch {
        return { ok: false, method: 'none' };
      }
    }
    return { ok: false, method: 'none' };
  }

  return {
    /**
     * @returns {{ backBudget: number, forwardBudget: number }} the in-session
     *   history budget, exposed for the checklist and the trial log
     */
    historyBudget() {
      return { backBudget, forwardBudget };
    },

    scrollTo(payload) {
      const toBottom = payload.position === 'bottom';
      const top = toBottom ? doc.documentElement?.scrollHeight ?? doc.body?.scrollHeight ?? 0 : 0;
      if (typeof win?.scrollTo === 'function') {
        win.scrollTo({ top, left: 0, behavior: 'smooth' });
      }
      announce(
        toBottom ? 'Scroll to bottom' : 'Scroll to top',
        `Scrolled to the ${payload.position} of the page.`,
        false,
      );
      return {
        type: EFFECT_SCROLL,
        ok: true,
        native: true,
        position: payload.position,
        top,
        summary: `Scrolled to the ${payload.position} of the page`,
      };
    },

    historyGo(payload) {
      const back = payload.delta < 0;
      const label = back ? 'Back' : 'Forward';
      const budget = back ? backBudget : forwardBudget;
      if (budget > 0 && typeof win?.history?.go === 'function') {
        programmaticNavs += 1;
        win.history.go(back ? -1 : 1);
        if (back) {
          backBudget -= 1;
          forwardBudget += 1;
        } else {
          forwardBudget -= 1;
          backBudget += 1;
        }
        announce(label, `Moved ${back ? 'back' : 'forward'} one in-session entry.`, false);
        return {
          type: EFFECT_HISTORY,
          ok: true,
          native: true,
          delta: back ? -1 : 1,
          summary: `Navigated ${back ? 'back' : 'forward'} one in-session history entry`,
        };
      }
      // Refusing to step outside the session is deliberate: a real step out
      // would end the session and lose its unexported log (FR-17, FR-19).
      announce(label, `No in-session entry ${back ? 'behind' : 'ahead of'} this one.`, true);
      curtain(label);
      return {
        type: EFFECT_HISTORY,
        ok: true,
        native: false,
        delta: back ? -1 : 1,
        blocked: 'no-in-session-entry',
        summary: `${label} simulated — no in-session history entry to move to`,
      };
    },

    copyText(payload) {
      const text = typeof payload.text === 'string' ? payload.text : '';
      const outcome = text.length > 0 ? writeClipboard(text) : { ok: false, method: 'none' };
      const preview = truncate(collapse(text), 48);
      announce(
        outcome.ok ? 'Copied' : 'Copy failed',
        outcome.ok ? `${preview} — on the clipboard.` : 'Nothing was copied.',
        false,
      );
      return {
        type: EFFECT_CLIPBOARD,
        ok: outcome.ok,
        native: true,
        method: outcome.method,
        kind: payload.kind,
        characters: text.length,
        preview,
        summary: outcome.ok
          ? `Copied ${payload.kind} to the clipboard (${text.length} characters)`
          : `Clipboard write failed for ${payload.kind}`,
      };
    },

    openTab(payload) {
      let url = typeof payload.url === 'string' && payload.url.length > 0 ? payload.url : null;
      if (url === null && typeof payload.markup === 'string' && payload.markup.length > 0) {
        // Top-level data: navigation is blocked by current browsers; a blob URL
        // of the same markup is not, so inline SVG figures still open for real.
        try {
          const BlobCtor = win?.Blob ?? globalThis.Blob;
          const urlApi = win?.URL ?? globalThis.URL;
          if (BlobCtor && typeof urlApi?.createObjectURL === 'function') {
            url = urlApi.createObjectURL(
              new BlobCtor([payload.markup], { type: payload.mediaType ?? 'image/svg+xml' }),
            );
          }
        } catch {
          url = null;
        }
      }

      if (url === null) {
        announce('Open in tab', 'No address to open.', true);
        return {
          type: EFFECT_NEW_TAB,
          ok: false,
          native: true,
          opened: false,
          url: null,
          purpose: payload.purpose,
          summary: 'Nothing to open — the target has no address',
        };
      }

      if (!openRealPages) {
        // A-2's guard: off by default so no automated run spawns a tab. The
        // testbed page turns it on, and define / search then open real pages.
        announce('Open in new tab', truncate(url, 96), true);
        return {
          type: EFFECT_NEW_TAB,
          ok: true,
          native: true,
          opened: false,
          url,
          purpose: payload.purpose,
          blocked: 'open-real-pages-disabled',
          summary: `Would open ${truncate(url, 96)} in a new tab (real navigation disabled)`,
        };
      }

      let opened = false;
      try {
        opened = Boolean(win?.open?.(url, '_blank', 'noopener'));
      } catch {
        opened = false;
      }
      announce(opened ? 'Opened in a new tab' : 'Could not open a tab', truncate(url, 96), !opened);
      return {
        type: EFFECT_NEW_TAB,
        ok: true,
        native: true,
        opened,
        url,
        purpose: payload.purpose,
        summary: opened
          ? `Opened ${truncate(url, 96)} in a new tab`
          : `Blocked by the browser — announced ${truncate(url, 96)} instead`,
      };
    },

    simulate(payload) {
      announce(payload.title, payload.message, true);
      if (payload.variant === 'overlay') curtain(payload.title);
      else flash(payload.target);
      return {
        type: EFFECT_SIMULATION,
        ok: true,
        native: false,
        commandId: payload.commandId,
        variant: payload.variant ?? 'target',
        title: payload.title,
        message: payload.message,
        summary: `Simulated: ${payload.title} — ${payload.message}`,
      };
    },

    /**
     * Remove the adapter's listener and its DOM surfaces.
     *
     * @returns {void}
     */
    destroy() {
      bannerTimer = clear(bannerTimer);
      overlayTimer = clear(overlayTimer);
      if (typeof win?.removeEventListener === 'function') {
        win.removeEventListener('hashchange', onHashChange);
      }
      for (const element of [banner, overlay]) {
        if (element && typeof element.remove === 'function') element.remove();
      }
      banner = null;
      overlay = null;
    },
  };
}
