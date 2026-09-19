/**
 * Per-context gesture trie tests — SRS §3.2 FR-07, §3.1 FR-05; VRM FR-05, FR-07.
 *
 * Phase 2 verifies FR-07 at engine level with the context supplied explicitly
 * (CONTEXT: the DOM-derived half is FR-06, Phase 3). The fixture is the Phase 2
 * vocabulary only — page D / D,R / U,R plus link D — not the 16-command study
 * vocabulary, which is FR-08 in Phase 3.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  MATCH_EXACT,
  MATCH_NONE,
  MATCH_PREFIX,
  PHASE2_VOCABULARY,
  createGestureTrie,
  createPhase2Trie,
} from '../src/engine/trie.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {ReturnType<typeof createGestureTrie>} trie the trie to enumerate
 * @param {string} context the context to enumerate
 * @param {string[]} prefix the accumulated prefix
 * @returns {Array<{ path: string, command: unknown }>} comparable, compact rows
 */
function reachableRows(trie, context, prefix) {
  return trie.reachableFrom(context, prefix).map((entry) => ({
    path: entry.path.join(','),
    command: entry.command,
  }));
}

// --- FR-07: separate tries, matched only against the active context ---------

test('FR-07: D resolves to a different command in page than in link', () => {
  const trie = createPhase2Trie();

  const page = trie.lookup('page', ['D']);
  const link = trie.lookup('link', ['D']);

  assert.equal(page.status, MATCH_EXACT);
  assert.equal(page.command, 'scroll-to-bottom');
  assert.equal(link.status, MATCH_EXACT);
  assert.equal(link.command, 'open-in-background-tab');
  assert.notEqual(page.command, link.command);
});

test('FR-07: a sequence is matched only against the active context trie', () => {
  const trie = createPhase2Trie();

  // D,R and U,R exist in page only; they must not leak into link.
  assert.equal(trie.lookup('page', ['D', 'R']).status, MATCH_EXACT);
  assert.equal(trie.lookup('link', ['D', 'R']).status, MATCH_NONE);
  assert.equal(trie.lookup('page', ['U', 'R']).status, MATCH_EXACT);
  assert.equal(trie.lookup('link', ['U', 'R']).status, MATCH_NONE);
  assert.deepEqual(trie.lookup('link', ['D']).branches, []);
});

test('FR-07: the contexts hold independent vocabularies', () => {
  const trie = createPhase2Trie();

  assert.deepEqual(trie.contexts(), ['link', 'page']);
  assert.equal(trie.size('page'), 3);
  assert.equal(trie.size('link'), 1);
});

test('FR-07: an unknown context matches nothing and reaches nothing', () => {
  const trie = createPhase2Trie();

  const result = trie.lookup('image', ['D']);
  assert.equal(result.status, MATCH_NONE);
  assert.equal(result.command, null);
  assert.deepEqual(result.branches, []);
  assert.deepEqual(trie.reachableFrom('image', []), []);
  assert.equal(trie.size('image'), 0);
});

test('FR-07: inserting into one context does not alter another', () => {
  const trie = createPhase2Trie();
  trie.insert('link', ['L'], 'copy-link');

  assert.equal(trie.lookup('link', ['L']).command, 'copy-link');
  assert.equal(trie.lookup('page', ['L']).status, MATCH_NONE);
});

// --- Exact match, prefix, no match -----------------------------------------

test('D,R resolves while D alone stays a valid prefix with R still reachable', () => {
  const trie = createPhase2Trie();

  const deep = trie.lookup('page', ['D', 'R']);
  assert.equal(deep.status, MATCH_EXACT);
  assert.equal(deep.command, 'close-tab');
  assert.deepEqual(deep.branches, []);

  const shallow = trie.lookup('page', ['D']);
  assert.equal(shallow.status, MATCH_EXACT);
  assert.equal(shallow.command, 'scroll-to-bottom');
  assert.deepEqual(shallow.branches, ['R'], 'R must still be offered after D');
  assert.deepEqual(reachableRows(trie, 'page', ['D']), [
    { path: '', command: 'scroll-to-bottom' },
    { path: 'R', command: 'close-tab' },
  ]);
});

test('FR-05: R,L returns no match', () => {
  const trie = createPhase2Trie();

  const result = trie.lookup('page', ['R', 'L']);
  assert.equal(result.status, MATCH_NONE);
  assert.equal(result.command, null);
  assert.deepEqual(result.branches, []);
  assert.deepEqual(trie.reachableFrom('page', ['R', 'L']), []);
});

test('FR-05: a strict prefix is never reported as a match', () => {
  const trie = createPhase2Trie();

  // U is only the first token of U,R — it carries no command of its own.
  const result = trie.lookup('page', ['U']);
  assert.equal(result.status, MATCH_PREFIX);
  assert.notEqual(result.status, MATCH_EXACT);
  assert.equal(result.command, null);
  assert.deepEqual(result.branches, ['R']);
});

test('FR-05: the empty sequence is a prefix, never a match', () => {
  const trie = createPhase2Trie();

  const result = trie.lookup('page', []);
  assert.equal(result.status, MATCH_PREFIX);
  assert.equal(result.command, null);
  assert.deepEqual(result.branches, ['D', 'U']);
});

test('lookup overshooting a complete gesture returns no match', () => {
  const trie = createPhase2Trie();

  assert.equal(trie.lookup('page', ['D', 'R', 'D']).status, MATCH_NONE);
  assert.equal(trie.lookup('link', ['D', 'L']).status, MATCH_NONE);
});

test('lookup echoes the queried context and a copy of the tokens', () => {
  const trie = createPhase2Trie();
  const tokens = ['D', 'R'];
  const result = trie.lookup('page', tokens);

  assert.equal(result.context, 'page');
  assert.deepEqual(result.tokens, ['D', 'R']);
  assert.notEqual(result.tokens, tokens, 'result must not alias the caller array');

  result.tokens.push('X');
  result.branches.push('X');
  assert.deepEqual(trie.lookup('page', ['D', 'R']).status, MATCH_EXACT);
  assert.deepEqual(tokens, ['D', 'R'], 'the caller array must be untouched');
});

// --- reachableFrom: exact, not approximate ---------------------------------

test('reachableFrom(page, []) lists every page command with correct paths', () => {
  const trie = createPhase2Trie();

  assert.deepEqual(reachableRows(trie, 'page', []), [
    { path: 'D', command: 'scroll-to-bottom' },
    { path: 'D,R', command: 'close-tab' },
    { path: 'U,R', command: 'new-tab' },
  ]);
});

test('reachableFrom(page, [D]) prunes to the D subtree', () => {
  const trie = createPhase2Trie();
  const reachable = trie.reachableFrom('page', ['D']);

  assert.equal(reachable.length, 2, 'U,R must be pruned away');
  assert.deepEqual(reachable[0], {
    path: [],
    tokens: ['D'],
    command: 'scroll-to-bottom',
  });
  assert.deepEqual(reachable[1], {
    path: ['R'],
    tokens: ['D', 'R'],
    command: 'close-tab',
  });
});

test('reachableFrom prunes further at each token and empties at a leaf', () => {
  const trie = createPhase2Trie();

  assert.deepEqual(reachableRows(trie, 'page', ['U']), [{ path: 'R', command: 'new-tab' }]);
  assert.deepEqual(reachableRows(trie, 'page', ['U', 'R']), [{ path: '', command: 'new-tab' }]);
  assert.deepEqual(reachableRows(trie, 'page', ['D', 'R']), [{ path: '', command: 'close-tab' }]);
  assert.deepEqual(reachableRows(trie, 'link', []), [
    { path: 'D', command: 'open-in-background-tab' },
  ]);
});

test('reachableFrom returns fresh arrays that cannot corrupt the trie', () => {
  const trie = createPhase2Trie();
  const first = trie.reachableFrom('page', ['D']);

  first[0].path.push('X');
  first.pop();

  assert.deepEqual(reachableRows(trie, 'page', ['D']), [
    { path: '', command: 'scroll-to-bottom' },
    { path: 'R', command: 'close-tab' },
  ]);
});

test('reachableFrom defaults to the empty prefix', () => {
  const trie = createPhase2Trie();
  assert.deepEqual(trie.reachableFrom('page'), trie.reachableFrom('page', []));
});

// --- Insert behaviour -------------------------------------------------------

test('insert binds deeper sequences through non-terminal nodes', () => {
  const trie = createGestureTrie();
  trie.insert('page', ['U', 'R'], 'new-tab');

  assert.equal(trie.lookup('page', ['U']).status, MATCH_PREFIX);
  assert.equal(trie.lookup('page', ['U', 'R']).command, 'new-tab');
});

test('insert is idempotent for an identical mapping and rejects a rebind', () => {
  const trie = createPhase2Trie();

  trie.insert('page', ['D'], 'scroll-to-bottom');
  assert.equal(trie.size('page'), 3);

  assert.throws(
    () => trie.insert('page', ['D'], 'something-else'),
    /already bound to a different command/,
  );
  assert.equal(trie.lookup('page', ['D']).command, 'scroll-to-bottom');
});

test('insert rejects malformed contexts, sequences and commands', () => {
  const trie = createGestureTrie();

  assert.throws(() => trie.insert('', ['D'], 'x'), TypeError);
  assert.throws(() => trie.insert('page', [], 'x'), TypeError);
  assert.throws(() => trie.insert('page', 'D', 'x'), TypeError);
  assert.throws(() => trie.insert('page', ['D', ''], 'x'), TypeError);
  assert.throws(() => trie.insert('page', ['D'], null), TypeError);
  assert.throws(() => trie.insert('page', ['D'], undefined), TypeError);
  assert.throws(() => trie.lookup(42, ['D']), TypeError);
  assert.throws(() => trie.reachableFrom('page', ['D', 7]), TypeError);
  assert.deepEqual(trie.contexts(), [], 'no rejected insert may leave state behind');
});

test('insert does not alias the caller token array', () => {
  const trie = createGestureTrie();
  const tokens = ['D', 'R'];
  trie.insert('page', tokens, 'close-tab');
  tokens.push('D');

  assert.equal(trie.lookup('page', ['D', 'R']).command, 'close-tab');
  assert.equal(trie.lookup('page', ['D', 'R', 'D']).status, MATCH_NONE);
});

// --- Fixture, determinism, environment --------------------------------------

test('the Phase 2 fixture is exactly page D / D,R / U,R plus link D', () => {
  assert.equal(PHASE2_VOCABULARY.length, 4, 'FR-08 wires the full vocabulary in Phase 3, not here');
  assert.deepEqual(
    PHASE2_VOCABULARY.map((entry) => `${entry.context}:${entry.tokens.join(',')}`),
    ['page:D', 'page:D,R', 'page:U,R', 'link:D'],
  );
  assert.ok(Object.isFrozen(PHASE2_VOCABULARY));
});

test('each createPhase2Trie call is independent (NFR-10)', () => {
  const first = createPhase2Trie();
  const second = createPhase2Trie();

  first.insert('page', ['L'], 'back');

  assert.equal(first.size('page'), 4);
  assert.equal(second.size('page'), 3);
  assert.equal(second.lookup('page', ['L']).status, MATCH_NONE);
});

test('repeated queries are deterministic and side-effect free (NFR-10)', () => {
  const trie = createPhase2Trie();

  for (const tokens of [[], ['D'], ['D', 'R'], ['U'], ['R', 'L']]) {
    assert.deepEqual(trie.lookup('page', tokens), trie.lookup('page', tokens));
    assert.deepEqual(trie.reachableFrom('page', tokens), trie.reachableFrom('page', tokens));
  }
  assert.deepEqual(reachableRows(trie, 'page', []), [
    { path: 'D', command: 'scroll-to-bottom' },
    { path: 'D,R', command: 'close-tab' },
    { path: 'U,R', command: 'new-tab' },
  ]);
});

test('trie.js touches no DOM, no browser globals and imports nothing', () => {
  const source = readFileSync(resolve(PROJECT_ROOT, 'src/engine/trie.js'), 'utf8');
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  for (const forbidden of [
    'document',
    'window',
    'navigator',
    'globalThis',
    'PointerEvent',
    'localStorage',
    'requestAnimationFrame',
    'setTimeout',
    'Math.random',
    'Date.now',
  ]) {
    assert.equal(code.includes(forbidden), false, `trie.js must not reference ${forbidden}`);
  }
  assert.equal(/^\s*import\s/m.test(code), false, 'trie.js must import nothing');
});
