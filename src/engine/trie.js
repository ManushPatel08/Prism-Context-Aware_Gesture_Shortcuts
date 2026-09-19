/**
 * PRISM per-context gesture trie — SRS §3.2 FR-07, §3.1 FR-05.
 *
 * Stores the gesture-to-command mapping of each context in a *separate* trie
 * and walks a token sequence only against the trie of the active context
 * (FR-07). The same stroke may therefore mean different things in different
 * contexts, and vocabularies stay independent.
 *
 * Pure and deterministic (NFR-10): no DOM, no browser globals, no imports, no
 * timers, no randomness, no I/O. The same inserts always yield the same
 * lookups in the same order, so the Node replay harness and the browser engine
 * agree exactly. The module takes plain data only (CONTEXT: engine code must
 * run in Node and in a browser).
 *
 * Tokens are opaque non-empty strings; the tokenizer supplies U, D, L, R.
 * Commands are opaque values; this module stores them and never executes them.
 */

/** Lookup status: the sequence is a complete gesture; `command` is set. */
export const MATCH_EXACT = 'exact';

/**
 * Lookup status: the sequence is a *strict* prefix — the path exists but the
 * node it reaches carries no command. FR-05 depends on this never counting as
 * a match, so releasing here must execute nothing.
 */
export const MATCH_PREFIX = 'prefix';

/** Lookup status: unknown context, or the sequence leaves the trie. */
export const MATCH_NONE = 'none';

/**
 * Phase 2 fixture vocabulary — FR-05 / FR-07 verification only.
 *
 * Deliberately only the D / D,R / U,R entries over the `page` and `link`
 * contexts: enough to prove that one stroke resolves differently per context
 * and that a prefix is not a match. The full 16-command study vocabulary is
 * FR-08, wired in Phase 3 — do not extend this list here.
 *
 * @type {ReadonlyArray<{ context: string, tokens: ReadonlyArray<string>, command: string }>}
 */
export const PHASE2_VOCABULARY = Object.freeze([
  Object.freeze({ context: 'page', tokens: Object.freeze(['D']), command: 'scroll-to-bottom' }),
  Object.freeze({ context: 'page', tokens: Object.freeze(['D', 'R']), command: 'close-tab' }),
  Object.freeze({ context: 'page', tokens: Object.freeze(['U', 'R']), command: 'new-tab' }),
  Object.freeze({
    context: 'link',
    tokens: Object.freeze(['D']),
    command: 'open-in-background-tab',
  }),
]);

/**
 * @typedef {object} TrieNode
 * @property {Map<string, TrieNode>} children keyed by token, in insert order
 * @property {boolean} terminal whether a command ends at this node
 * @property {unknown} command the command bound here, when terminal
 */

/**
 * @typedef {object} LookupResult
 * @property {'exact' | 'prefix' | 'none'} status which of the three outcomes holds
 * @property {string} context the context whose trie was searched
 * @property {string[]} tokens copy of the queried sequence
 * @property {unknown} command the bound command when status is `exact`, else null
 * @property {string[]} branches tokens that extend the node reached, in insert order
 */

/**
 * @typedef {object} ReachableEntry
 * @property {string[]} path remaining tokens from the queried prefix to the command
 * @property {string[]} tokens the whole sequence from the root of the context trie
 * @property {unknown} command the command reached
 */

/**
 * @returns {TrieNode} a fresh empty node
 */
function createNode() {
  return { children: new Map(), terminal: false, command: undefined };
}

/**
 * @param {unknown} context candidate context name
 * @param {string} where caller name, used in the error message
 * @returns {string} the validated context name
 */
function requireContext(context, where) {
  if (typeof context !== 'string' || context.length === 0) {
    throw new TypeError(`${where}: context must be a non-empty string`);
  }
  return context;
}

/**
 * @param {unknown} tokens candidate token sequence
 * @param {string} where caller name, used in the error message
 * @param {boolean} allowEmpty whether an empty sequence is legal for this caller
 * @returns {string[]} a defensive copy of the validated sequence
 */
function requireTokens(tokens, where, allowEmpty) {
  if (!Array.isArray(tokens)) {
    throw new TypeError(`${where}: tokens must be an array of strings`);
  }
  if (!allowEmpty && tokens.length === 0) {
    throw new TypeError(`${where}: tokens must not be empty`);
  }
  return tokens.map((token, index) => {
    if (typeof token !== 'string' || token.length === 0) {
      throw new TypeError(`${where}: token at index ${index} must be a non-empty string`);
    }
    return token;
  });
}

/**
 * Follow `tokens` from `node`.
 *
 * @param {TrieNode} node the node to start from
 * @param {string[]} tokens the sequence to follow
 * @returns {TrieNode | null} the node reached, or null if the path leaves the trie
 */
function walk(node, tokens) {
  let current = node;
  for (const token of tokens) {
    const next = current.children.get(token);
    if (next === undefined) return null;
    current = next;
  }
  return current;
}

/**
 * The tokens that extend `node`, in insert order (deterministic).
 *
 * @param {TrieNode | null} node the node to inspect
 * @returns {string[]} the branch tokens
 */
function branchesOf(node) {
  return node === null ? [] : [...node.children.keys()];
}

/**
 * Collect every command at or below `node`, depth-first and pre-order: the
 * command on the node itself first (reachable by releasing now), then each
 * child subtree in insert order. Exhaustive and exact, never approximate — the
 * Phase 4 guide renders this list verbatim.
 *
 * @param {TrieNode} node the subtree root
 * @param {string[]} prefix tokens already consumed to reach `node`
 * @param {string[]} suffix tokens walked below `node` so far (mutated, restored)
 * @param {ReachableEntry[]} out accumulator
 * @returns {ReachableEntry[]} `out`
 */
function collect(node, prefix, suffix, out) {
  if (node.terminal) {
    out.push({
      path: [...suffix],
      tokens: [...prefix, ...suffix],
      command: node.command,
    });
  }
  for (const [token, child] of node.children) {
    suffix.push(token);
    collect(child, prefix, suffix, out);
    suffix.pop();
  }
  return out;
}

/**
 * Create a set of per-context gesture tries.
 *
 * @param {ReadonlyArray<{ context: string, tokens: ReadonlyArray<string>, command: unknown }>} [entries]
 *   optional mappings inserted, in order, at construction
 * @returns {{
 *   insert: (context: string, tokens: ReadonlyArray<string>, command: unknown) => void,
 *   lookup: (context: string, tokens: ReadonlyArray<string>) => LookupResult,
 *   reachableFrom: (context: string, prefix?: ReadonlyArray<string>) => ReachableEntry[],
 *   contexts: () => string[],
 *   size: (context: string) => number
 * }} the trie set
 */
export function createGestureTrie(entries = []) {
  /**
   * One root per context. Roots are never shared or merged, which is what
   * makes matching context-exclusive (FR-07).
   *
   * @type {Map<string, TrieNode>}
   */
  const roots = new Map();

  /**
   * Bind `command` to `tokens` in `context`, creating that context's trie on
   * first use. Re-inserting an identical mapping is a no-op; rebinding the
   * same sequence to a different command throws, so a vocabulary can never be
   * silently ambiguous.
   *
   * @param {string} context the context that owns this mapping
   * @param {ReadonlyArray<string>} tokens the gesture, e.g. ['D', 'R']
   * @param {unknown} command the command to bind (any non-nullish value)
   * @returns {void}
   */
  function insert(context, tokens, command) {
    requireContext(context, 'insert');
    const path = requireTokens(tokens, 'insert', false);
    if (command === undefined || command === null) {
      throw new TypeError('insert: command must not be null or undefined');
    }

    let node = roots.get(context);
    if (node === undefined) {
      node = createNode();
      roots.set(context, node);
    }
    for (const token of path) {
      let child = node.children.get(token);
      if (child === undefined) {
        child = createNode();
        node.children.set(token, child);
      }
      node = child;
    }
    if (node.terminal && node.command !== command) {
      throw new Error(
        `insert: ${context} / ${path.join(',')} is already bound to a different command`,
      );
    }
    node.terminal = true;
    node.command = command;
  }

  /**
   * Resolve a token sequence against one context's trie (FR-07). Reports
   * exactly one of three statuses:
   *
   *   - `exact`  — a command ends here; `command` is set. `branches` may still
   *                be non-empty (page `D` is a command *and* the start of
   *                `D,R`), which is what lets the guide keep offering more.
   *   - `prefix` — the path exists but carries no command. Never a match: on
   *                release this must execute nothing and return to idle (FR-05).
   *   - `none`   — unknown context, or the path leaves the trie (FR-05).
   *
   * An empty sequence is never `exact`, because every mapping has at least one
   * token; it reports `prefix` while the context exists.
   *
   * @param {string} context the active context
   * @param {ReadonlyArray<string>} tokens the accumulated token sequence
   * @returns {LookupResult} the outcome, with fresh arrays
   */
  function lookup(context, tokens) {
    requireContext(context, 'lookup');
    const path = requireTokens(tokens, 'lookup', true);
    const root = roots.get(context);
    const node = root === undefined ? null : walk(root, path);

    if (node === null) {
      return { status: MATCH_NONE, context, tokens: path, command: null, branches: [] };
    }
    if (node.terminal) {
      return {
        status: MATCH_EXACT,
        context,
        tokens: path,
        command: node.command,
        branches: branchesOf(node),
      };
    }
    return {
      status: MATCH_PREFIX,
      context,
      tokens: path,
      command: null,
      branches: branchesOf(node),
    };
  }

  /**
   * Every command still reachable from `prefix` in `context`, each with the
   * remaining token path to it. A command bound to the prefix node itself is
   * included with `path: []` — releasing now fires it. An unknown context or an
   * off-trie prefix yields an empty array, cleanly.
   *
   * @param {string} context the active context
   * @param {ReadonlyArray<string>} [prefix] the tokens accumulated so far
   * @returns {ReachableEntry[]} fresh entries, depth-first in insert order
   */
  function reachableFrom(context, prefix = []) {
    requireContext(context, 'reachableFrom');
    const path = requireTokens(prefix, 'reachableFrom', true);
    const root = roots.get(context);
    const node = root === undefined ? null : walk(root, path);
    if (node === null) return [];
    return collect(node, path, [], []);
  }

  /**
   * @returns {string[]} the names of the contexts that own a trie, sorted
   */
  function contexts() {
    return [...roots.keys()].sort();
  }

  /**
   * @param {string} context the context to measure
   * @returns {number} how many commands that context holds (0 when unknown)
   */
  function size(context) {
    return reachableFrom(context, []).length;
  }

  for (const entry of entries) {
    insert(entry.context, entry.tokens, entry.command);
  }

  return { insert, lookup, reachableFrom, contexts, size };
}

/**
 * The Phase 2 fixture trie: `PHASE2_VOCABULARY` loaded into per-context tries.
 * Returns a fresh instance on every call, so tests and the replay harness never
 * share mutable state.
 *
 * @returns {ReturnType<typeof createGestureTrie>} the fixture trie set
 */
export function createPhase2Trie() {
  return createGestureTrie(PHASE2_VOCABULARY);
}
