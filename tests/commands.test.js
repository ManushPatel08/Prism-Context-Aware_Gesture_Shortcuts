/**
 * Study vocabulary tests — SRS §3.2 FR-08 (with A-2, A-3), FR-07; VRM FR-08.
 *
 * The table below is transcribed straight from SRS §3.2 and is the authority
 * for every assertion here: 16 cells that must resolve to their listed command,
 * and two cells (`R` on image, `R` on selection) that must resolve to *nothing*
 * — not to a neighbouring command, not to the page vocabulary.
 *
 * Everything runs under plain Node. Effects are injected, so no clipboard is
 * written and — A-2's guard — no browser tab is ever opened; the DOM adapter is
 * exercised against the small document/window shims below.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CONTEXTS,
  CONTEXT_IMAGE,
  CONTEXT_LINK,
  CONTEXT_PAGE,
  CONTEXT_SELECTION,
} from '../src/engine/context-resolver.js';
import { MATCH_NONE } from '../src/engine/trie.js';
import {
  ABSENT_CELLS,
  COMMANDS,
  DEFINE_URL_TEMPLATE,
  EFFECT_CLIPBOARD,
  EFFECT_HISTORY,
  EFFECT_NEW_TAB,
  EFFECT_SCROLL,
  EFFECT_SIMULATION,
  FR08_CHECKLIST,
  MAX_QUERY_CHARS,
  NATIVE,
  SEARCH_URL_TEMPLATE,
  SIMULATED,
  STATUS_ERROR,
  STATUS_EXECUTED,
  STATUS_NO_COMMAND,
  VOCABULARY,
  commandIdFor,
  commandsForContext,
  createCommandRunner,
  createDomEffects,
  createRecordingEffects,
  createVocabularyTrie,
  describeTarget,
  executeCommand,
  getCommand,
  resolveCommand,
  runFr08Checklist,
} from '../src/testbed/commands.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// --- the SRS §3.2 table, transcribed ---------------------------------------

/**
 * `[stroke, page, link, image, selection]`, with `null` for the table's two
 * em-dashes on the `R` row and for the page-only `D,R` / `U,R` rows.
 */
const SRS_TABLE = [
  [['D'], 'scroll-to-bottom', 'open-in-background-tab', 'save-image', 'define'],
  [['U'], 'scroll-to-top', 'open-in-new-window', 'open-image-in-tab', 'search-this'],
  [['L'], 'back', 'copy-link', 'copy-image', 'copy'],
  [['R'], 'forward', 'bookmark-link', null, null],
  [['D', 'R'], 'close-tab', null, null, null],
  [['U', 'R'], 'new-tab', null, null, null],
];

/** Column order of `SRS_TABLE`, after the stroke. */
const COLUMNS = [CONTEXT_PAGE, CONTEXT_LINK, CONTEXT_IMAGE, CONTEXT_SELECTION];

/** The labels of SRS §3.2, keyed by command id. */
const SRS_LABELS = {
  'scroll-to-bottom': 'Scroll to bottom',
  'scroll-to-top': 'Scroll to top',
  back: 'Back',
  forward: 'Forward',
  'close-tab': 'Close tab',
  'new-tab': 'New tab',
  'open-in-background-tab': 'Open in background tab',
  'open-in-new-window': 'Open in new window',
  'copy-link': 'Copy link',
  'bookmark-link': 'Bookmark link',
  'save-image': 'Save image',
  'open-image-in-tab': 'Open image in tab',
  'copy-image': 'Copy image',
  define: 'Define',
  'search-this': 'Search this',
  copy: 'Copy',
};

/** The six commands a web page cannot perform on itself (A-3). */
const SIMULATED_IDS = [
  'close-tab',
  'new-tab',
  'open-in-background-tab',
  'open-in-new-window',
  'bookmark-link',
  'save-image',
];

// --- element shim -----------------------------------------------------------

/**
 * A minimal element: attributes, text, a parent link, a style bag and enough
 * of the append/remove surface for the DOM effects adapter.
 *
 * @param {string} tagName the tag name
 * @param {Record<string, string>} [attributes] attribute map
 * @param {object[]} [children] child elements, linked to this parent
 * @returns {object} the element shim
 */
function el(tagName, attributes = {}, children = []) {
  const element = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    attrs: { ...attributes },
    style: {},
    className: '',
    textContent: '',
    childNodes: [],
    parentNode: null,
    get parentElement() {
      return this.parentNode;
    },
    getAttribute(name) {
      return Object.hasOwn(this.attrs, name) ? this.attrs[name] : null;
    },
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
    appendChild(child) {
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    },
    removeChild(child) {
      this.childNodes = this.childNodes.filter((node) => node !== child);
      return child;
    },
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    },
    select() {},
  };
  for (const child of children) {
    child.parentNode = element;
    element.childNodes.push(child);
  }
  return element;
}

/**
 * A document/window pair for the DOM effects adapter, recording what the page
 * was asked to do and running timers only when the test flushes them.
 *
 * @param {object} [options] `{ clipboard }` — omit for a clipboard-less browser
 * @returns {object} `{ doc, win, nav, calls, flush() }`
 */
function shimBrowser(options = {}) {
  const calls = { scrollTo: [], historyGo: [], open: [], clipboard: [], timers: [] };
  const body = el('body');
  const doc = {
    body,
    documentElement: { ...el('html'), scrollHeight: 4200 },
    createElement: (tagName) => el(tagName),
  };
  const listeners = new Map();
  const win = {
    document: doc,
    history: {
      go(delta) {
        calls.historyGo.push(delta);
      },
    },
    scrollTo(spec) {
      calls.scrollTo.push(spec);
    },
    open(url, target, features) {
      calls.open.push({ url, target, features });
      return { closed: false };
    },
    setTimeout(fn) {
      calls.timers.push(fn);
      return calls.timers.length;
    },
    clearTimeout() {},
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    emit(type) {
      const handler = listeners.get(type);
      if (handler) handler();
    },
    hasListener: (type) => listeners.has(type),
  };
  const nav =
    options.clipboard === false
      ? {}
      : {
          clipboard: {
            writeText(text) {
              calls.clipboard.push(text);
              return Promise.resolve();
            },
          },
        };
  return {
    doc,
    win,
    nav,
    calls,
    banner: () => body.childNodes.find((node) => node.className === 'prism-effect-banner') ?? null,
    overlay: () =>
      body.childNodes.find((node) => node.className === 'prism-effect-overlay') ?? null,
    flush() {
      const queued = [...calls.timers];
      calls.timers.length = 0;
      for (const fn of queued) fn();
    },
  };
}

// --- the 16 cells -----------------------------------------------------------

test('every one of the 16 SRS §3.2 cells resolves to its listed command', () => {
  let cells = 0;
  for (const [tokens, ...ids] of SRS_TABLE) {
    ids.forEach((expected, column) => {
      const context = COLUMNS[column];
      const actual = commandIdFor(context, tokens);
      assert.equal(
        actual,
        expected,
        `${context} / ${tokens.join(',')} should be ${expected}, got ${actual}`,
      );
      if (expected !== null) {
        cells += 1;
        assert.equal(resolveCommand(context, tokens).label, SRS_LABELS[expected]);
      }
    });
  }
  assert.equal(cells, 16, 'the table holds exactly 16 commands');
});

test('each cell is addressable by (context, tokenSequence) through the trie', () => {
  const trie = createVocabularyTrie();
  assert.deepEqual(trie.contexts().sort(), [...CONTEXTS].sort());
  assert.equal(trie.size(CONTEXT_PAGE), 6);
  assert.equal(trie.size(CONTEXT_LINK), 4);
  assert.equal(trie.size(CONTEXT_IMAGE), 3);
  assert.equal(trie.size(CONTEXT_SELECTION), 3);
  assert.equal(VOCABULARY.length, 16);

  for (const command of COMMANDS) {
    const found = trie.lookup(command.context, command.tokens);
    assert.equal(found.status, 'exact');
    assert.equal(found.command, command.id);
  }
});

test('the absent cells resolve to nothing, not to a neighbour or the page vocabulary', () => {
  const effects = createRecordingEffects();
  const trie = createVocabularyTrie();

  for (const { context, tokens } of ABSENT_CELLS) {
    assert.equal(commandIdFor(context, tokens), null, `${context} / R must match nothing`);
    assert.equal(resolveCommand(context, tokens), null);
    assert.equal(trie.lookup(context, tokens).status, MATCH_NONE);

    const result = executeCommand(context, tokens, el('div'), { effects });
    assert.equal(result.status, STATUS_NO_COMMAND);
    assert.equal(result.commandId, null);
    assert.equal(result.effect, null);
    assert.equal(result.kind, null);
  }

  // Not the page column's Forward, and not the same context's other strokes.
  assert.notEqual(commandIdFor(CONTEXT_IMAGE, ['R']), 'forward');
  assert.notEqual(commandIdFor(CONTEXT_SELECTION, ['R']), 'forward');
  assert.notEqual(commandIdFor(CONTEXT_IMAGE, ['R']), 'bookmark-link');
  assert.deepEqual(effects.calls, [], 'an absent cell must perform no effect at all');
});

test('D,R and U,R exist in the page context only', () => {
  assert.equal(commandIdFor(CONTEXT_PAGE, ['D', 'R']), 'close-tab');
  assert.equal(commandIdFor(CONTEXT_PAGE, ['U', 'R']), 'new-tab');
  for (const context of [CONTEXT_LINK, CONTEXT_IMAGE, CONTEXT_SELECTION]) {
    assert.equal(commandIdFor(context, ['D', 'R']), null, `${context} has no D,R`);
    assert.equal(commandIdFor(context, ['U', 'R']), null, `${context} has no U,R`);
  }
});

test('unmatched and partial sequences match nothing (FR-05)', () => {
  for (const tokens of [['R', 'L'], ['L', 'U'], ['D', 'L'], []]) {
    assert.equal(commandIdFor(CONTEXT_PAGE, tokens), null);
  }
  assert.equal(commandIdFor('nonsense', ['D']), null);
  assert.equal(commandIdFor(CONTEXT_LINK, ['D', 'R']), null);
});

// --- vocabulary shape -------------------------------------------------------

test('the vocabulary is 10 native and 6 simulated commands (A-3)', () => {
  const ids = COMMANDS.map((command) => command.id);
  assert.equal(new Set(ids).size, 16, 'command ids are unique');

  const simulated = COMMANDS.filter((command) => command.kind === SIMULATED).map((c) => c.id);
  const native = COMMANDS.filter((command) => command.kind === NATIVE).map((c) => c.id);
  assert.deepEqual(simulated.sort(), [...SIMULATED_IDS].sort());
  assert.equal(native.length, 10);

  for (const command of COMMANDS) {
    assert.equal(command.label, SRS_LABELS[command.id]);
    assert.equal(typeof command.run, 'function');
    if (command.kind === SIMULATED) {
      assert.ok(
        command.why.length > 20,
        `${command.id} must state why it cannot be native (A-3)`,
      );
    } else {
      assert.equal(command.why, '');
    }
  }

  assert.equal(commandsForContext(CONTEXT_PAGE).length, 6);
  assert.equal(commandsForContext(CONTEXT_LINK).length, 4);
  assert.equal(commandsForContext(CONTEXT_IMAGE).length, 3);
  assert.equal(commandsForContext(CONTEXT_SELECTION).length, 3);
  assert.equal(getCommand('no-such-command'), null);
});

test('the FR-08 checklist covers 16 commands plus the 2 absent cells', () => {
  assert.equal(FR08_CHECKLIST.length, 18);
  assert.equal(FR08_CHECKLIST.filter((row) => row.commandId === null).length, 2);

  const report = runFr08Checklist({ effects: createRecordingEffects() });
  assert.equal(report.total, 18);
  assert.equal(report.failed, 0, JSON.stringify(report.rows.filter((row) => !row.pass)));
  assert.equal(report.passed, 18);
});

// --- structured results -----------------------------------------------------

test('every command returns id, native-vs-simulated and the effect produced (FR-17)', () => {
  const effects = createRecordingEffects();
  const targets = {
    [CONTEXT_PAGE]: el('p', { 'data-prism-context': 'page' }),
    [CONTEXT_LINK]: el('a', { href: 'https://example.org/seeds' }),
    [CONTEXT_IMAGE]: el('svg', { role: 'img', 'aria-label': 'Pressed leaf' }),
    [CONTEXT_SELECTION]: el('p'),
  };
  targets[CONTEXT_LINK].textContent = 'seed bank';

  for (const command of COMMANDS) {
    effects.reset();
    const result = executeCommand(command.context, command.tokens, targets[command.context], {
      effects,
      selectionText: 'dormancy',
    });

    assert.equal(result.status, STATUS_EXECUTED, `${command.id} must execute`);
    assert.equal(result.commandId, command.id);
    assert.equal(result.label, command.label);
    assert.equal(result.kind, command.kind);
    assert.equal(result.simulated, command.kind === SIMULATED);
    assert.deepEqual(result.tokens, [...command.tokens]);
    assert.equal(result.context, command.context);
    assert.ok(result.ok, `${command.id} must report a successful effect`);
    assert.ok(result.effect && typeof result.effect.type === 'string');
    assert.ok(result.effect.summary.length > 0, `${command.id} needs an effect summary`);
    assert.equal(effects.calls.length, 1, `${command.id} performs exactly one effect`);
  }
});

test('each command reaches the effect its kind implies', () => {
  const effects = createRecordingEffects();
  const expected = {
    'scroll-to-bottom': ['scrollTo', EFFECT_SCROLL],
    'scroll-to-top': ['scrollTo', EFFECT_SCROLL],
    back: ['historyGo', EFFECT_HISTORY],
    forward: ['historyGo', EFFECT_HISTORY],
    'copy-link': ['copyText', EFFECT_CLIPBOARD],
    'copy-image': ['copyText', EFFECT_CLIPBOARD],
    copy: ['copyText', EFFECT_CLIPBOARD],
    'open-image-in-tab': ['openTab', EFFECT_NEW_TAB],
    define: ['openTab', EFFECT_NEW_TAB],
    'search-this': ['openTab', EFFECT_NEW_TAB],
  };

  for (const command of COMMANDS) {
    effects.reset();
    const image = el('svg', { role: 'img', 'aria-label': 'Bean seed' });
    image.outerHTML = '<svg role="img"></svg>';
    const target = command.context === CONTEXT_IMAGE ? image : el('a', { href: '#glossary' });
    const result = executeCommand(command.context, command.tokens, target, {
      effects,
      selectionText: 'accession',
    });
    const [method, type] = expected[command.id] ?? ['simulate', EFFECT_SIMULATION];
    assert.equal(effects.calls[0].method, method, `${command.id} -> effects.${method}`);
    assert.equal(result.effect.type, type);
  }

  // All six simulated commands go through the one simulate() surface.
  for (const id of SIMULATED_IDS) {
    effects.reset();
    const command = getCommand(id);
    const result = executeCommand(command.context, command.tokens, el('a', { href: '#x' }), {
      effects,
    });
    assert.equal(effects.calls[0].method, 'simulate');
    assert.ok(effects.calls[0].payload.message.length > 0, `${id} needs a visible message`);
    assert.equal(result.effect.native, false);
  }
});

test('a throwing effect is reported, never rethrown', () => {
  const effects = createRecordingEffects();
  effects.scrollTo = () => {
    throw new Error('clipboard on fire');
  };
  const result = executeCommand(CONTEXT_PAGE, ['D'], null, { effects });
  assert.equal(result.status, STATUS_ERROR);
  assert.equal(result.commandId, 'scroll-to-bottom');
  assert.equal(result.ok, false);
  assert.equal(result.error, 'clipboard on fire');
});

test('an effects object is required, and must be complete', () => {
  assert.throws(() => executeCommand(CONTEXT_PAGE, ['D'], null), TypeError);
  assert.throws(() => executeCommand(CONTEXT_PAGE, ['D'], null, { effects: {} }), TypeError);
  assert.throws(
    () => executeCommand(CONTEXT_PAGE, ['D'], null, { effects: { scrollTo() {} } }),
    TypeError,
  );
  assert.throws(() => createCommandRunner({}), TypeError);
});

test('createCommandRunner binds effects once for the engine hook', () => {
  const effects = createRecordingEffects();
  const runner = createCommandRunner({ effects, selectionText: 'midrib' });
  const first = runner.execute(CONTEXT_SELECTION, ['L'], el('p'));
  assert.equal(first.commandId, 'copy');
  assert.equal(effects.calls[0].payload.text, 'midrib');

  const second = runner.execute(CONTEXT_SELECTION, ['L'], el('p'), { selectionText: 'radicle' });
  assert.equal(second.commandId, 'copy');
  assert.equal(effects.calls[1].payload.text, 'radicle');
});

// --- A-2: define and search this --------------------------------------------

test('define and search this build real public page URLs (A-2), no API and no key', () => {
  const effects = createRecordingEffects();
  const selection = 'seed dormancy';

  const define = executeCommand(CONTEXT_SELECTION, ['D'], null, { effects, selectionText: selection });
  const search = executeCommand(CONTEXT_SELECTION, ['U'], null, { effects, selectionText: selection });

  assert.equal(define.commandId, 'define');
  assert.equal(search.commandId, 'search-this');
  assert.equal(define.kind, NATIVE);
  assert.equal(search.kind, NATIVE);
  assert.equal(effects.calls[0].payload.url, DEFINE_URL_TEMPLATE.replace('{q}', 'seed%20dormancy'));
  assert.equal(effects.calls[1].payload.url, SEARCH_URL_TEMPLATE.replace('{q}', 'seed%20dormancy'));
  for (const url of [effects.calls[0].payload.url, effects.calls[1].payload.url]) {
    assert.match(url, /^https:\/\//);
    assert.doesNotMatch(url, /key=|api|token/i, 'A-2: no third-party API, no key');
  }

  // A long selection is trimmed before it reaches the URL.
  effects.reset();
  executeCommand(CONTEXT_SELECTION, ['D'], null, { effects, selectionText: 'a '.repeat(400) });
  const query = decodeURIComponent(effects.calls[0].payload.url.split('search=')[1]);
  assert.ok(query.length <= MAX_QUERY_CHARS, `query trimmed to ${MAX_QUERY_CHARS} characters`);

  // The templates are overridable without touching the command table.
  effects.reset();
  executeCommand(CONTEXT_SELECTION, ['U'], null, {
    effects,
    selectionText: 'x',
    searchUrlTemplate: 'https://example.org/?s={q}',
  });
  assert.equal(effects.calls[0].payload.url, 'https://example.org/?s=x');
});

test('the tab-opening guard is off by default, so no run ever opens a tab', () => {
  const browser = shimBrowser();
  const effects = createDomEffects({ doc: browser.doc, win: browser.win, nav: browser.nav });

  const define = executeCommand(CONTEXT_SELECTION, ['D'], null, {
    effects,
    selectionText: 'accession',
  });
  assert.equal(define.effect.opened, false);
  assert.equal(define.effect.blocked, 'open-real-pages-disabled');
  assert.match(define.effect.summary, /Would open/);
  assert.equal(browser.calls.open.length, 0, 'default configuration must open no tab');

  // The whole 16-cell checklist, through the real DOM adapter: still no tabs.
  runFr08Checklist({
    effects,
    selectionText: 'accession',
    targetFor: (row) =>
      row.context === CONTEXT_LINK ? el('a', { href: 'https://example.org/a' }) : el('p'),
  });
  assert.equal(browser.calls.open.length, 0);

  // Turned on, define opens the real page in a new tab (A-2).
  const live = createDomEffects({
    doc: browser.doc,
    win: browser.win,
    nav: browser.nav,
    openRealPages: true,
  });
  const opened = executeCommand(CONTEXT_SELECTION, ['D'], null, {
    effects: live,
    selectionText: 'accession',
  });
  assert.equal(browser.calls.open.length, 1);
  assert.equal(browser.calls.open[0].target, '_blank');
  assert.match(browser.calls.open[0].url, /wiktionary\.org/);
  assert.equal(opened.effect.opened, true);
});

// --- target description -----------------------------------------------------

test('targets are read from the element the payload lives on', () => {
  const span = el('span');
  span.textContent = 'accession';
  const anchor = el('a', { href: '#glossary-accession' }, [span]);
  anchor.textContent = 'accession';
  const link = describeTarget(CONTEXT_LINK, span);
  assert.equal(link.url, '#glossary-accession');
  assert.equal(link.text, 'accession');
  assert.ok(link.label.includes('accession'));

  const path = el('path');
  const svg = el('svg', { role: 'img', 'aria-label': 'Pressed leaf drawing' }, [path]);
  svg.outerHTML = '<svg role="img"></svg>';
  const image = describeTarget(CONTEXT_IMAGE, path);
  assert.equal(image.src, null);
  assert.equal(image.markup, '<svg role="img"></svg>');
  assert.equal(image.mediaType, 'image/svg+xml');
  assert.equal(image.fileName, 'pressed-leaf-drawing.svg');

  const bitmap = describeTarget(CONTEXT_IMAGE, el('img', { src: 'data:image/png;base64,AA', alt: 'Seed' }));
  assert.equal(bitmap.src, 'data:image/png;base64,AA');
  assert.equal(bitmap.markup, null);

  const paragraph = el('p');
  paragraph.textContent = '  seeds   sleep  ';
  assert.equal(describeTarget(CONTEXT_SELECTION, paragraph).text, 'seeds sleep');
  assert.equal(
    describeTarget(CONTEXT_SELECTION, paragraph, { selectionText: 'sleep' }).text,
    'sleep',
  );
  assert.equal(
    describeTarget(CONTEXT_SELECTION, null, { getSelectionText: () => 'dormancy' }).text,
    'dormancy',
  );
  assert.equal(describeTarget(CONTEXT_PAGE, null).label, 'this page');
});

test('a missing target never breaks a command', () => {
  const effects = createRecordingEffects();
  for (const command of COMMANDS) {
    const result = executeCommand(command.context, command.tokens, null, { effects });
    assert.equal(result.status, STATUS_EXECUTED, `${command.id} survives a null target`);
    assert.equal(result.error, null);
  }
});

// --- the DOM adapter (A-3 observable effects) -------------------------------

test('a simulated command produces an immediate, badged, observable banner', () => {
  const browser = shimBrowser();
  const effects = createDomEffects({ doc: browser.doc, win: browser.win, nav: browser.nav });
  const anchor = el('a', { href: 'https://example.org/seeds' });
  anchor.textContent = 'seed bank';

  const result = executeCommand(CONTEXT_LINK, ['R'], anchor, { effects });
  assert.equal(result.commandId, 'bookmark-link');
  assert.equal(result.simulated, true);

  const banner = browser.banner();
  assert.ok(banner, 'the banner is created on first use, not at import');
  assert.equal(banner.getAttribute('role'), 'status');
  assert.equal(banner.getAttribute('aria-live'), 'polite');
  assert.equal(banner.getAttribute('data-prism-effect'), SIMULATED);
  assert.equal(banner.style.display, 'flex');
  assert.equal(banner.style.pointerEvents, 'none', 'display-only: never in the tab order');

  const [badge, title, detail] = banner.childNodes;
  assert.equal(badge.textContent, 'SIMULATED');
  assert.equal(badge.style.display, 'inline-block');
  assert.equal(title.textContent, 'Bookmark link');
  assert.ok(detail.textContent.includes('bookmarks'));
  assert.equal(anchor.getAttribute('data-prism-effect-flash'), 'on', 'the target flashes');

  browser.flush();
  assert.equal(banner.style.display, 'none');
  assert.equal(anchor.getAttribute('data-prism-effect-flash'), null);
});

test('window-level simulations drop a full-viewport curtain', () => {
  const browser = shimBrowser();
  const effects = createDomEffects({ doc: browser.doc, win: browser.win, nav: browser.nav });

  executeCommand(CONTEXT_PAGE, ['D', 'R'], null, { effects });
  const overlay = browser.overlay();
  assert.ok(overlay);
  assert.equal(overlay.textContent, 'Close tab (simulated)');
  assert.equal(overlay.style.display, 'flex');
  assert.equal(overlay.getAttribute('aria-hidden'), 'true');

  browser.flush();
  assert.equal(overlay.style.display, 'none');

  executeCommand(CONTEXT_PAGE, ['U', 'R'], null, { effects });
  assert.equal(browser.overlay().textContent, 'New tab (simulated)');
});

test('native scroll and clipboard commands really act on the page', () => {
  const browser = shimBrowser();
  const effects = createDomEffects({ doc: browser.doc, win: browser.win, nav: browser.nav });

  const bottom = executeCommand(CONTEXT_PAGE, ['D'], null, { effects });
  assert.equal(browser.calls.scrollTo[0].top, 4200);
  assert.equal(bottom.effect.native, true);
  executeCommand(CONTEXT_PAGE, ['U'], null, { effects });
  assert.equal(browser.calls.scrollTo[1].top, 0);

  const anchor = el('a', { href: 'https://example.org/seeds' });
  const copied = executeCommand(CONTEXT_LINK, ['L'], anchor, { effects });
  assert.equal(browser.calls.clipboard[0], 'https://example.org/seeds');
  assert.equal(copied.effect.type, EFFECT_CLIPBOARD);
  assert.equal(copied.effect.method, 'async-clipboard');
  assert.equal(copied.ok, true);
  assert.equal(browser.banner().getAttribute('data-prism-effect'), NATIVE);
});

test('a failed clipboard write is reported, not swallowed', () => {
  const browser = shimBrowser({ clipboard: false });
  const effects = createDomEffects({ doc: browser.doc, win: browser.win, nav: browser.nav });
  const result = executeCommand(CONTEXT_SELECTION, ['L'], null, { effects, selectionText: '' });

  assert.equal(result.commandId, 'copy');
  assert.equal(result.ok, false);
  assert.match(result.effect.summary, /failed/i);
  assert.equal(browser.banner().childNodes[1].textContent, 'Copy failed');
});

test('back and forward move only within the session, never out of the testbed', () => {
  const browser = shimBrowser();
  const effects = createDomEffects({ doc: browser.doc, win: browser.win, nav: browser.nav });
  assert.ok(browser.win.hasListener('hashchange'));

  // Nothing in-session yet: simulated rather than navigating away.
  const blocked = executeCommand(CONTEXT_PAGE, ['L'], null, { effects });
  assert.equal(browser.calls.historyGo.length, 0);
  assert.equal(blocked.effect.native, false);
  assert.equal(blocked.effect.blocked, 'no-in-session-entry');
  assert.equal(browser.overlay().textContent, 'Back (simulated)');

  // A fragment link inside the testbed adds an entry we may step over.
  browser.win.emit('hashchange');
  assert.deepEqual(effects.historyBudget(), { backBudget: 1, forwardBudget: 0 });

  const back = executeCommand(CONTEXT_PAGE, ['L'], null, { effects });
  assert.deepEqual(browser.calls.historyGo, [-1]);
  assert.equal(back.effect.native, true);
  browser.win.emit('hashchange'); // the browser's echo of our own navigation
  assert.deepEqual(effects.historyBudget(), { backBudget: 0, forwardBudget: 1 });

  const forward = executeCommand(CONTEXT_PAGE, ['R'], null, { effects });
  assert.deepEqual(browser.calls.historyGo, [-1, 1]);
  assert.equal(forward.effect.native, true);
  browser.win.emit('hashchange');
  assert.deepEqual(effects.historyBudget(), { backBudget: 1, forwardBudget: 0 });

  effects.destroy();
  assert.equal(browser.win.hasListener('hashchange'), false);
  assert.equal(browser.banner(), null);
});

test('open image in tab mints a blob URL for an inline SVG figure', () => {
  const browser = shimBrowser();
  browser.win.Blob = class {
    constructor(parts, options) {
      this.parts = parts;
      this.type = options?.type;
    }
  };
  browser.win.URL = { createObjectURL: (blob) => `blob:test/${blob.type}` };
  const effects = createDomEffects({
    doc: browser.doc,
    win: browser.win,
    nav: browser.nav,
    openRealPages: true,
  });

  const svg = el('svg', { role: 'img', 'aria-label': 'Bean seed' });
  svg.outerHTML = '<svg role="img"><rect /></svg>';
  const result = executeCommand(CONTEXT_IMAGE, ['U'], svg, { effects });

  assert.equal(result.commandId, 'open-image-in-tab');
  assert.equal(result.effect.url, 'blob:test/image/svg+xml');
  assert.equal(browser.calls.open[0].url, 'blob:test/image/svg+xml');

  // No address at all is a reported failure, not a thrown one.
  const empty = executeCommand(CONTEXT_IMAGE, ['U'], el('div'), { effects });
  assert.equal(empty.ok, false);
  assert.match(empty.effect.summary, /Nothing to open/);
});

test('createDomEffects needs a document and reads no global at import', () => {
  assert.equal(typeof globalThis.document, 'undefined', 'this suite runs in plain Node');
  assert.throws(() => createDomEffects({ doc: null }), TypeError);

  // Comments and string literals are stripped first: the simulated commands
  // *name* window.close() and window.open in their A-3 rationales.
  const source = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/commands.js'), 'utf8');
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``');
  const topLevel = code.split('export function createDomEffects')[0];
  for (const forbidden of ['document', 'navigator', 'window']) {
    assert.equal(
      new RegExp(`\\b${forbidden}\\b`).test(topLevel),
      false,
      `commands.js must not touch ${forbidden} outside the DOM adapter`,
    );
  }
});
