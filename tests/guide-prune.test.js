/**
 * Live guide pruning tests — SRS FR-12 (on every emitted token, remove the
 * commands no longer reachable and shorten the remaining paths of those still
 * reachable), SRS §5.1, LOFI-LAYOUT §2.4 (removal reads as removal; the rebuild
 * is a swap, not an animation), DECISIONS OQ-1 (pruning never re-anchors the
 * guide) and PLAN Phase 4 risk 1 (geometry pre-laid-out per context at
 * condition start, not per token).
 *
 * The load-bearing assertions:
 *
 *   1. the VRM's own case             — guide open in page context, token D
 *                                       emitted: exactly two entries remain,
 *                                       "Scroll to bottom" complete and
 *                                       "Close tab" via R; the other four gone
 *   2. shortening                     — D,R > Close tab becomes R > Close tab,
 *                                       then "release now"
 *   3. the same polyline, not a redraw— a survivor's remaining segment is the
 *                                       identical rectangle it already was
 *   4. removal, not greying           — the old nodes are detached; nothing is
 *                                       faded, struck through or transitioned
 *   5. the trie is the authority      — whatever `reachableFrom` returns is what
 *                                       is painted, even when it contradicts
 *                                       what was on screen
 *   6. the anchor never moves         — same layer element, same left/top, after
 *                                       two tokens and 68 px of travel
 *   7. pre-layout                     — one `prepare()` at condition start, then
 *                                       zero layouts per token
 *   8. the return-to-origin cancel    — FR-24: the prefix goes back to the root,
 *                                       the discarded tokens are gone, the full
 *                                       set is re-rendered into the same layer,
 *                                       and the log says it happened
 *
 * Everything runs under Node against a DOM shim, as `guide.test.js` does: a
 * document that counts every `createElement`, elements that record children and
 * inline styles, and a fake clock whose timers fire only when it is advanced.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { CONTEXTS } from '../src/engine/context-resolver.js';
import { commandIdFor, createVocabularyTrie } from '../src/testbed/commands.js';
import {
  CLASS_CHIP,
  CLASS_ENTRY,
  CLASS_LAYER,
  CLASS_LAYER_MATCHED,
  CLASS_PLATE,
  CLASS_PLATE_RELEASE,
  CLASS_STEM,
  CLASS_TRAIL,
  DEFAULT_DWELL_MS,
  GUIDE_GEOMETRY,
  HIDE_RELEASE,
  RELEASE_LABEL,
  createGuideRenderer,
  layoutGuide,
} from '../src/testbed/guide.js';
import {
  ATTR_PREFIX,
  LOG_GUIDE_CANCEL,
  PRUNE_CANCELLED,
  PRUNE_DEFERRED,
  PRUNE_EXHAUSTED,
  PRUNE_IDLE,
  PRUNE_UPDATED,
  buildGuidePlans,
  createGuidePruner,
  defaultLabelFor,
  prefixKey,
  reachablePrefixes,
} from '../src/testbed/guide-prune.js';
import { LOG_GUIDE_UPDATE, createInstrumentation } from '../src/testbed/instrumentation.js';

/* ------------------------------------------------------------------ *
 * DOM shim
 * ------------------------------------------------------------------ */

/**
 * @param {string} tagName the tag
 * @param {object} ops shared operation journal
 * @param {boolean} withReplaceChildren whether the host supports the one-call swap
 * @returns {object} a minimal element
 */
function createShimElement(tagName, ops, withReplaceChildren) {
  const attributes = new Map();
  const element = {
    nodeType: 1,
    tagName: String(tagName).toUpperCase(),
    className: '',
    textContent: '',
    style: {},
    children: [],
    parentNode: null,

    getAttribute: (name) => (attributes.has(name) ? attributes.get(name) : null),
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },

    appendChild(child) {
      child.parentNode = element;
      element.children.push(child);
      ops.push('append');
      return child;
    },
    removeChild(child) {
      const index = element.children.indexOf(child);
      if (index < 0) throw new Error('removeChild: not a child');
      element.children.splice(index, 1);
      child.parentNode = null;
      ops.push('remove');
      return child;
    },
  };
  if (withReplaceChildren) {
    element.replaceChildren = (...next) => {
      for (const child of element.children) child.parentNode = null;
      element.children = [...next];
      for (const child of next) child.parentNode = element;
      ops.push('replace');
    };
  }
  return element;
}

/**
 * @param {object} [options] `{ replaceChildren }`
 * @returns {object} the shim document
 */
function createShimDocument(options = {}) {
  const { replaceChildren = false } = options;
  /** @type {object[]} */
  const created = [];
  /** @type {string[]} */
  const ops = [];
  const doc = {
    created,
    ops,
    createElement(tag) {
      const element = createShimElement(tag, ops, replaceChildren);
      created.push(element);
      return element;
    },
  };
  doc.body = createShimElement('body', [], replaceChildren);
  return doc;
}

/**
 * @param {number} [start] the starting time in ms
 * @returns {object} a fake clock whose timers fire only when it is advanced
 */
function createClock(start = 1_000) {
  let current = start;
  let nextId = 1;
  /** @type {Map<number, {fn: Function, at: number}>} */
  const timers = new Map();

  return {
    now: () => current,
    setTimer(fn, ms) {
      const id = nextId;
      nextId += 1;
      timers.set(id, { fn, at: current + Math.max(0, ms) });
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    pending: () => timers.size,
    advance(ms) {
      const target = current + ms;
      for (;;) {
        let dueId = null;
        let dueAt = Infinity;
        for (const [id, timer] of timers) {
          if (timer.at <= target && (timer.at < dueAt || (timer.at === dueAt && id < dueId))) {
            dueAt = timer.at;
            dueId = id;
          }
        }
        if (dueId === null) break;
        const timer = timers.get(dueId);
        timers.delete(dueId);
        current = timer.at;
        timer.fn();
      }
      current = target;
    },
  };
}

/** The press point every test uses, far from any edge. */
const ORIGIN = Object.freeze({ x: 400, y: 300 });

/**
 * Renderer plus pruner over one shim document, wired the way `main.js` will
 * wire them: the pruner owns the prefix and the renderer reads it at bloom.
 *
 * @param {object} [overrides] `{ trie, doc, guide: {...}, prune: {...} }`
 * @returns {object} the harness
 */
function createHarness(overrides = {}) {
  const {
    trie = createVocabularyTrie(),
    doc = createShimDocument(),
    guide: guideOptions = {},
    prune: pruneOptions = {},
  } = overrides;
  const clock = createClock();
  /** @type {object[]} */
  const prunes = [];

  const guide = createGuideRenderer({
    doc,
    layerParent: doc.body,
    trie,
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    getPrefix: () => pruner.getPrefix(),
    ...guideOptions,
  });

  const pruner = createGuidePruner({
    guide,
    doc,
    trie,
    now: clock.now,
    onPrune: (detail) => prunes.push(detail),
    ...pruneOptions,
  });

  /**
   * Arm a stroke and let the guide bloom.
   *
   * @param {string} context the context being matched
   * @param {ReadonlyArray<string>} [prefix] tokens already emitted
   * @returns {void}
   */
  function bloom(context, prefix = []) {
    pruner.beginStroke({ context, prefix });
    guide.beginStroke({ context, origin: ORIGIN });
    clock.advance(DEFAULT_DWELL_MS);
  }

  return { doc, clock, guide, pruner, prunes, bloom };
}

/**
 * @param {object} element an element
 * @param {string} className the class to collect
 * @returns {object[]} its direct children carrying that class
 */
function childrenOf(element, className) {
  return element.children.filter((child) => child.className.split(' ').includes(className));
}

/**
 * @param {object} layer the guide layer
 * @returns {object[]} the entry nodes now painted
 */
function entryNodes(layer) {
  return childrenOf(layer, CLASS_ENTRY);
}

/**
 * @param {object} layer the guide layer
 * @returns {string[]} the command ids now painted, in order
 */
function paintedCommands(layer) {
  return entryNodes(layer).map((node) => node.getAttribute('data-prism-command'));
}

/**
 * @param {object} layer the guide layer
 * @returns {string[]} the remaining paths now painted, in order
 */
function paintedPaths(layer) {
  return entryNodes(layer).map((node) => node.getAttribute('data-prism-path'));
}

/* ------------------------------------------------------------------ *
 * 1 — FR-12 acceptance: the VRM's own case
 * ------------------------------------------------------------------ */

test('FR-12 acceptance: after the token D, page keeps exactly two entries', () => {
  const { guide, pruner, bloom } = createHarness();

  bloom('page');
  const layer = guide.getLayer();
  // Depth-first in insert order — the trie's own order, rendered verbatim.
  assert.deepEqual(paintedCommands(layer), [
    'scroll-to-bottom',
    'close-tab',
    'scroll-to-top',
    'new-tab',
    'back',
    'forward',
  ]);

  const result = pruner.onToken({ token: 'D', sequence: ['D'] });

  assert.equal(result.status, PRUNE_UPDATED);
  assert.equal(result.remaining, 2);
  assert.equal(result.removed, 4);

  // The model the trie dictated.
  assert.deepEqual(
    pruner.getEntries().map((entry) => `${entry.command}/${entry.pathText}`),
    [`scroll-to-bottom/${RELEASE_LABEL}`, 'close-tab/R'],
  );

  // And the DOM says the same thing: exactly two entries, the other four gone.
  assert.equal(entryNodes(layer).length, 2);
  assert.deepEqual(paintedCommands(layer), ['scroll-to-bottom', 'close-tab']);
  assert.deepEqual(paintedPaths(layer), ['', 'R']);
  for (const gone of ['scroll-to-top', 'back', 'forward', 'new-tab']) {
    assert.equal(paintedCommands(layer).includes(gone), false, `${gone} should be removed`);
  }

  // "Scroll to bottom" is complete: it fires on release, and draws no arm.
  const [scroll, close] = entryNodes(layer);
  assert.equal(childrenOf(scroll, CLASS_STEM).length, 0);
  assert.equal(
    childrenOf(scroll, CLASS_PLATE)[0].className.split(' ').includes(CLASS_PLATE_RELEASE),
    true,
  );
  // "Close tab" is one R away, and says so.
  assert.equal(childrenOf(close, CLASS_STEM).length, 1);
  assert.equal(childrenOf(close, CLASS_PLATE)[0].children[0].textContent, 'R');
  assert.equal(childrenOf(close, CLASS_PLATE)[0].children[1].textContent, 'Close tab');

  // The consumed D is on the trail, as the chip of what the system heard.
  const [trail] = childrenOf(layer, CLASS_TRAIL);
  assert.notEqual(trail, undefined);
  assert.equal(childrenOf(trail, CLASS_CHIP)[0].textContent, 'D');
  assert.equal(layer.className.split(' ').includes(CLASS_LAYER_MATCHED), true);
  assert.equal(layer.getAttribute(ATTR_PREFIX), 'D');
});

test('the guide prunes correctly in every context, not just in page', () => {
  // link / image / selection hold no depth-2 command, so one token settles them
  // to the single command it spells — and clears the rest of that context.
  const expected = new Map([
    ['link', { token: 'L', commands: ['copy-link'] }],
    ['image', { token: 'D', commands: ['save-image'] }],
    ['selection', { token: 'U', commands: ['search-this'] }],
  ]);

  for (const [context, { token, commands }] of expected) {
    const { guide, pruner, bloom } = createHarness();
    bloom(context);
    assert.equal(entryNodes(guide.getLayer()).length, 3 + (context === 'link' ? 1 : 0));
    pruner.onToken({ token, sequence: [token] });
    assert.deepEqual(paintedCommands(guide.getLayer()), commands, `${context} after ${token}`);
    assert.deepEqual(paintedPaths(guide.getLayer()), [''], 'the survivor fires on release');
  }
});

/* ------------------------------------------------------------------ *
 * 2 — removal and shortening, token after token
 * ------------------------------------------------------------------ */

test('a second token prunes again: D,R leaves Close tab alone, on release now', () => {
  const { guide, pruner, bloom } = createHarness();

  bloom('page');
  pruner.onToken({ token: 'D', sequence: ['D'] });
  const result = pruner.onToken({ token: 'R', sequence: ['D', 'R'] });

  const layer = guide.getLayer();
  assert.equal(result.status, PRUNE_UPDATED);
  assert.equal(result.remaining, 1);
  assert.equal(result.removed, 1, 'scroll-to-bottom is no longer reachable');
  assert.deepEqual(paintedCommands(layer), ['close-tab']);
  assert.deepEqual(paintedPaths(layer), ['']);
  assert.equal(childrenOf(entryNodes(layer)[0], CLASS_PLATE)[0].children[0].textContent, RELEASE_LABEL);
  assert.equal(layer.getAttribute(ATTR_PREFIX), 'D,R');
  assert.equal(childrenOf(childrenOf(layer, CLASS_TRAIL)[0], CLASS_CHIP)[0].textContent, 'D,R');
});

test('surviving entries lose the consumed token from their path and keep their label', () => {
  const { guide, pruner, bloom } = createHarness();

  bloom('page');
  const before = entryNodes(guide.getLayer()).find(
    (node) => node.getAttribute('data-prism-command') === 'close-tab',
  );
  assert.equal(before.getAttribute('data-prism-path'), 'D,R');
  assert.equal(childrenOf(before, CLASS_PLATE)[0].children[1].textContent, 'Close tab');

  pruner.onToken({ token: 'D', sequence: ['D'] });

  const after = entryNodes(guide.getLayer()).find(
    (node) => node.getAttribute('data-prism-command') === 'close-tab',
  );
  assert.equal(after.getAttribute('data-prism-path'), 'R', 'D is consumed, R remains');
  assert.equal(after.getAttribute('data-prism-tokens'), 'D,R', 'the whole gesture is unchanged');
  assert.equal(childrenOf(after, CLASS_PLATE)[0].children[1].textContent, 'Close tab');
});

test('a survivor is the same polyline minus the walked part, not a redraw (LOFI §2.4)', () => {
  const { guide, pruner, bloom } = createHarness();

  bloom('page');
  const bloomed = guide
    .getModel()
    .entries.find((entry) => entry.command === 'close-tab');
  const bloomedR = bloomed.segments.find((segment) => segment.token === 'R');

  pruner.onToken({ token: 'D', sequence: ['D'] });

  const pruned = pruner.getEntries().find((entry) => entry.command === 'close-tab');
  assert.equal(pruned.segments.length, 1, 'the consumed D stem is no longer an entry segment');
  assert.deepEqual(
    pruned.segments[0],
    bloomedR,
    'the surviving R segment is the identical rectangle it already was',
  );
  // And the trail lies along the D stem that was there since bloom.
  const model = pruner.getModel();
  assert.equal(model.trail.segments[0].y, GUIDE_GEOMETRY.deadZonePx);
  assert.equal(model.trail.segments[0].height, GUIDE_GEOMETRY.armPx - GUIDE_GEOMETRY.deadZonePx);
});

test('unreachable commands are removed outright — not greyed, struck through or faded', () => {
  const { doc, guide, pruner, bloom } = createHarness();

  bloom('page');
  const layer = guide.getLayer();
  const before = entryNodes(layer);

  pruner.onToken({ token: 'D', sequence: ['D'] });

  const survivors = new Set(paintedCommands(layer));
  for (const node of before) {
    const command = node.getAttribute('data-prism-command');
    if (survivors.has(command)) continue;
    assert.equal(node.parentNode, null, `${command} is detached, not restyled`);
  }
  // Nothing anywhere carries a residue style or a transition (LOFI §2.4).
  for (const element of doc.created) {
    for (const property of ['opacity', 'filter', 'textDecoration', 'transition', 'animation']) {
      assert.equal(
        element.style[property],
        undefined,
        `${property} must not be written by the prune`,
      );
    }
  }
});

/* ------------------------------------------------------------------ *
 * 3 — the trie is the authority, never the DOM
 * ------------------------------------------------------------------ */

test('the pruner asks the trie with the new prefix on every token', () => {
  /** @type {object[]} */
  const calls = [];
  const real = createVocabularyTrie();
  const trie = {
    reachableFrom(context, prefix = []) {
      calls.push({ context, prefix: [...prefix] });
      return real.reachableFrom(context, prefix);
    },
  };
  const { pruner, bloom } = createHarness({ trie });

  bloom('page');
  assert.deepEqual(calls, [{ context: 'page', prefix: [] }], 'the bloom asked once');

  calls.length = 0;
  pruner.onToken({ token: 'D', sequence: ['D'] });
  pruner.onToken({ token: 'R', sequence: ['D', 'R'] });

  assert.deepEqual(calls, [
    { context: 'page', prefix: ['D'] },
    { context: 'page', prefix: ['D', 'R'] },
  ]);
});

test('whatever the trie returns is what is painted, even against what was on screen', () => {
  const trie = {
    reachableFrom(context, prefix = []) {
      if (prefix.length === 0) {
        return [
          { command: 'scroll-to-bottom', path: ['D'], tokens: ['D'] },
          { command: 'close-tab', path: ['D', 'R'], tokens: ['D', 'R'] },
        ];
      }
      // Deliberately contradicts the bloom: a command that was never shown.
      return [{ command: 'new-tab', path: ['R'], tokens: ['D', 'R'] }];
    },
  };
  const { guide, pruner, bloom } = createHarness({ trie });

  bloom('page');
  assert.deepEqual(paintedCommands(guide.getLayer()), ['scroll-to-bottom', 'close-tab']);

  pruner.onToken({ token: 'D', sequence: ['D'] });

  assert.deepEqual(
    paintedCommands(guide.getLayer()),
    ['new-tab'],
    'the trie is the authority; the DOM is not filtered by guesswork',
  );
});

test('an off-trie token removes every entry and leaves the guide where it is', () => {
  const { guide, pruner, bloom } = createHarness();

  bloom('page');
  const layer = guide.getLayer();
  const result = pruner.onToken({ token: 'L', sequence: ['L', 'L'] });

  assert.equal(result.status, PRUNE_EXHAUSTED);
  assert.equal(result.remaining, 0);
  assert.equal(entryNodes(layer).length, 0, 'nothing is reachable, so nothing is offered');
  assert.equal(guide.getLayer(), layer, 'the layer is the renderer\'s to remove, not the pruner\'s');
  assert.equal(childrenOf(layer, CLASS_TRAIL).length, 1, 'what the system heard is still shown');
});

/* ------------------------------------------------------------------ *
 * 4 — the anchor: pruning never moves it (DECISIONS OQ-1)
 * ------------------------------------------------------------------ */

test('pruning does not re-anchor the guide', () => {
  const { doc, guide, pruner, bloom } = createHarness();

  bloom('page');
  const layer = guide.getLayer();
  const left = layer.style.left;
  const top = layer.style.top;

  pruner.onToken({ token: 'D', sequence: ['D'] });
  pruner.onToken({ token: 'R', sequence: ['D', 'R'] });

  assert.equal(guide.getLayer(), layer, 'the same layer element, not a new one');
  assert.equal(doc.body.children.length, 1, 'exactly one layer, still');
  assert.equal(layer.style.left, left);
  assert.equal(layer.style.top, top);
  assert.equal(layer.style.left, '400px');
  assert.equal(layer.style.top, '300px');
  assert.deepEqual(guide.getAnchor(), { x: 400, y: 300 });
  assert.deepEqual(pruner.getModel().anchor, { x: 400, y: 300 });
  // Not the tokenizer's anchor, which has advanced 68 px over two tokens.
  assert.notEqual(layer.style.top, '368px');
  assert.equal(layer.style.transform, undefined, 'the layer itself is never transformed');
});

/* ------------------------------------------------------------------ *
 * 5 — the rebuild is a swap (LOFI §2.4)
 * ------------------------------------------------------------------ */

test('the rebuild is one swap where the host has replaceChildren', () => {
  const doc = createShimDocument({ replaceChildren: true });
  const { guide, pruner, bloom } = createHarness({ doc });

  bloom('page');
  doc.ops.length = 0;
  pruner.onToken({ token: 'D', sequence: ['D'] });

  const swaps = doc.ops.filter((op) => op === 'replace');
  assert.equal(swaps.length, 1, 'the layer is swapped exactly once');
  assert.equal(doc.ops.includes('remove'), false, 'no child-by-child removal');
  assert.equal(entryNodes(guide.getLayer()).length, 2);
});

test('without replaceChildren every old child goes before any new one is appended', () => {
  const { doc, guide, pruner, bloom } = createHarness();

  bloom('page');
  const layerOps = [];
  const layer = guide.getLayer();
  const appendChild = layer.appendChild.bind(layer);
  const removeChild = layer.removeChild.bind(layer);
  layer.appendChild = (child) => {
    layerOps.push('append');
    return appendChild(child);
  };
  layer.removeChild = (child) => {
    layerOps.push('remove');
    return removeChild(child);
  };

  pruner.onToken({ token: 'D', sequence: ['D'] });

  assert.equal(layerOps.includes('remove'), true);
  assert.equal(layerOps.includes('append'), true);
  assert.equal(
    layerOps.lastIndexOf('remove') < layerOps.indexOf('append'),
    true,
    'the two states never overlap on screen',
  );
});

/* ------------------------------------------------------------------ *
 * 6 — pre-layout per context at condition start (PLAN risk 1)
 * ------------------------------------------------------------------ */

test('reachablePrefixes enumerates every node a page stroke can stand at', () => {
  const trie = createVocabularyTrie();
  assert.deepEqual(
    reachablePrefixes(trie, 'page').map(prefixKey),
    ['', 'D', 'D,R', 'U', 'U,R', 'L', 'R'],
  );
  assert.deepEqual(reachablePrefixes(trie, 'link').map(prefixKey), ['', 'D', 'U', 'L', 'R']);
  assert.deepEqual(reachablePrefixes(trie, 'nothing-here').map(prefixKey), ['']);
});

test('buildGuidePlans lays out every context once, at condition start', () => {
  const trie = createVocabularyTrie();
  const plans = buildGuidePlans({ trie, contexts: CONTEXTS, anchor: ORIGIN });

  const expected = CONTEXTS.reduce(
    (total, context) => total + reachablePrefixes(trie, context).length,
    0,
  );
  assert.equal(plans.layouts, expected);
  assert.equal(plans.size, expected);
  assert.deepEqual(plans.contexts, [...CONTEXTS]);

  const afterD = plans.get('page', 'D');
  assert.deepEqual(
    afterD.entries.map((entry) => entry.command),
    ['scroll-to-bottom', 'close-tab'],
  );
  assert.equal(plans.get('page', 'Z'), null);
  // A pre-laid-out model is the same model the live path would build.
  const live = layoutGuide({
    entries: trie.reachableFrom('page', ['D']),
    prefix: ['D'],
    anchor: ORIGIN,
    labelFor: defaultLabelFor,
  });
  assert.deepEqual(afterD.entries, live.entries);
});

test('after one prepare() a whole stroke costs zero new layouts', () => {
  const { pruner, bloom } = createHarness();

  pruner.prepare({ contexts: CONTEXTS, anchor: ORIGIN, bounds: null });
  const prepared = pruner.getStats();
  assert.ok(prepared.preparedLayouts > 0);

  bloom('page');
  pruner.onToken({ token: 'D', sequence: ['D'] });
  pruner.onToken({ token: 'R', sequence: ['D', 'R'] });

  const stats = pruner.getStats();
  assert.equal(stats.updates, 2);
  assert.equal(stats.hits, 2, 'both tokens read a pre-laid-out layout');
  assert.equal(stats.misses, 0);
  assert.equal(stats.layouts, 0, 'nothing was laid out per token');
});

test('a prefix that was never pre-laid-out is still correct, just not free', () => {
  const withPlan = createHarness();
  withPlan.pruner.prepare({ contexts: CONTEXTS, anchor: ORIGIN, bounds: null });
  withPlan.bloom('page');
  withPlan.pruner.onToken({ token: 'D', sequence: ['D'] });

  const withoutPlan = createHarness();
  withoutPlan.bloom('page');
  withoutPlan.pruner.onToken({ token: 'D', sequence: ['D'] });

  assert.equal(withoutPlan.pruner.getStats().misses, 1);
  assert.equal(withoutPlan.pruner.getStats().layouts, 1);
  assert.deepEqual(
    paintedCommands(withoutPlan.guide.getLayer()),
    paintedCommands(withPlan.guide.getLayer()),
  );
  assert.deepEqual(withoutPlan.pruner.getEntries(), withPlan.pruner.getEntries());
});

test('a layout is memoised per anchor, so a repeated prefix in one stroke is free', () => {
  const { pruner, bloom } = createHarness();

  bloom('page');
  pruner.setPrefix(['D']);
  pruner.setPrefix(['D', 'R']);
  pruner.setPrefix(['D']);

  const stats = pruner.getStats();
  assert.equal(stats.updates, 3);
  assert.equal(stats.layouts, 2, 'the repeated prefix was not laid out twice');
  assert.equal(stats.hits, 1);
});

/* ------------------------------------------------------------------ *
 * 7 — lifecycle: before the bloom, in guide-off conditions, after release
 * ------------------------------------------------------------------ */

test('tokens emitted before the bloom are tracked, not drawn — and the bloom uses them', () => {
  const { doc, clock, guide, pruner } = createHarness();

  pruner.beginStroke({ context: 'page' });
  guide.beginStroke({ context: 'page', origin: ORIGIN });
  clock.advance(100);

  const deferred = pruner.onToken({ token: 'D', sequence: ['D'] });
  assert.equal(deferred.status, PRUNE_DEFERRED);
  assert.deepEqual(pruner.getPrefix(), ['D']);
  assert.equal(doc.created.length, 0, 'nothing is created before FR-10 allows it');

  clock.advance(DEFAULT_DWELL_MS);

  assert.equal(guide.isVisible(), true);
  assert.deepEqual(paintedCommands(guide.getLayer()), ['scroll-to-bottom', 'close-tab']);
});

test('a guide-off condition prunes nothing and creates nothing, token after token (FR-13)', () => {
  const { doc, clock, guide, pruner } = createHarness({ guide: { guideAllowed: false } });

  pruner.beginStroke({ context: 'page' });
  guide.beginStroke({ context: 'page', origin: ORIGIN });
  clock.advance(10_000);
  const first = pruner.onToken({ token: 'D', sequence: ['D'] });
  const second = pruner.onToken({ token: 'R', sequence: ['D', 'R'] });

  assert.equal(first.status, PRUNE_DEFERRED);
  assert.equal(second.status, PRUNE_DEFERRED);
  assert.equal(pruner.getStats().updates, 0);
  assert.equal(doc.created.length, 0, 'not hidden — never created');
  assert.equal(doc.body.children.length, 0);
});

test('a token outside a stroke is idle, and endStroke clears the prefix', () => {
  const { guide, pruner, bloom } = createHarness();

  assert.equal(pruner.onToken({ token: 'D' }).status, PRUNE_IDLE);

  bloom('page');
  pruner.onToken({ token: 'D', sequence: ['D'] });
  guide.endStroke({ reason: HIDE_RELEASE });
  const ended = pruner.endStroke();

  assert.deepEqual(ended.prefix, ['D']);
  assert.deepEqual(pruner.getPrefix(), []);
  assert.equal(pruner.getContext(), null);
  assert.equal(pruner.getModel(), null);
  assert.equal(pruner.onToken({ token: 'D' }).status, PRUNE_IDLE);
});

test('a second stroke prunes from its own root, in its own context', () => {
  const { guide, pruner, bloom } = createHarness();

  bloom('page');
  pruner.onToken({ token: 'D', sequence: ['D'] });
  guide.endStroke({ reason: HIDE_RELEASE });
  pruner.endStroke();

  bloom('link');
  assert.deepEqual(pruner.getPrefix(), []);
  pruner.onToken({ token: 'D', sequence: ['D'] });

  assert.deepEqual(paintedCommands(guide.getLayer()), ['open-in-background-tab']);
  assert.equal(guide.getLayer().getAttribute('data-prism-context'), 'link');
});

/* ------------------------------------------------------------------ *
 * 8 — instrumentation is wired, always (NFR-01)
 * ------------------------------------------------------------------ */

test('every emitted token writes one structured-log entry with its latency (NFR-01)', () => {
  const instrumentation = createInstrumentation();
  const { pruner, bloom } = createHarness({ prune: { instrumentation } });

  bloom('page');
  const first = pruner.onToken({ token: 'D', sequence: ['D'] });
  pruner.onToken({ token: 'R', sequence: ['D', 'R'] });

  const entries = instrumentation.getLogEntriesByType(LOG_GUIDE_UPDATE);
  assert.equal(entries.length, 2);
  assert.deepEqual(
    entries.map((entry) => entry.token),
    ['D', 'R'],
  );
  assert.deepEqual(
    entries.map((entry) => entry.prefix),
    ['D', 'D,R'],
  );
  assert.deepEqual(
    entries.map((entry) => entry.remaining),
    [2, 1],
  );
  assert.equal(entries[0].removed, 4);
  for (const entry of entries) {
    assert.equal(Number.isFinite(entry.latencyMs), true);
    assert.equal(entry.budgetMs, 50);
  }
  assert.equal(Number.isFinite(first.latencyMs), true);
  assert.equal(instrumentation.getGuideUpdateStats().count, 2);
});

test('a pruner built with no instrument still measures every update (NFR-01)', () => {
  const { pruner, bloom } = createHarness({ prune: { instrumentation: null } });

  bloom('page');
  pruner.onToken({ token: 'D', sequence: ['D'] });

  const instrumentation = pruner.getInstrumentation();
  assert.equal(instrumentation.getGuideUpdateStats().count, 1);
  assert.equal(instrumentation.getLogEntriesByType(LOG_GUIDE_UPDATE).length, 1);
});

/* ------------------------------------------------------------------ *
 * 9 — construction contract
 * ------------------------------------------------------------------ */

test('the pruner refuses a missing document, trie or renderer', () => {
  const doc = createShimDocument();
  const { guide } = createHarness({ doc });

  assert.throws(() => createGuidePruner({ guide }), /document/);
  assert.throws(() => createGuidePruner({ guide, doc, trie: {} }), /reachableFrom/);
  assert.throws(() => createGuidePruner({ doc }), /guide/);
  assert.throws(() => createGuidePruner({ guide, doc, onPrune: 'no' }), /onPrune/);
  assert.throws(
    () => createGuidePruner({ guide, doc, instrumentation: { record: () => {} } }),
    /recordGuideUpdate/,
  );
});

/* ------------------------------------------------------------------ *
 * 10 — the return-to-origin cancel (FR-24)
 * ------------------------------------------------------------------ */

test('FR-24 acceptance: a cancel resets the prefix and re-renders the full set', () => {
  const { doc, clock, guide, pruner, bloom, prunes } = createHarness();

  bloom('page');
  const layer = guide.getLayer();
  pruner.onToken({ token: 'D', sequence: ['D'] });
  assert.equal(entryNodes(layer).length, 2, 'FR-12 has pruned to the two D survivors');

  const cancelled = pruner.cancelToOrigin({ at: clock.now(), radiusPx: 10, shown: true });

  assert.equal(cancelled.status, PRUNE_CANCELLED);
  assert.deepEqual(cancelled.discarded, ['D'], 'the emitted token is discarded, not kept');
  assert.deepEqual(pruner.getPrefix(), [], 'the prefix is back at the root of the trie');
  assert.equal(cancelled.rendered, true);
  assert.equal(cancelled.remaining, 6);

  // The guide shows all six page commands again, with their whole paths.
  assert.deepEqual(paintedCommands(layer), [
    'scroll-to-bottom',
    'close-tab',
    'scroll-to-top',
    'new-tab',
    'back',
    'forward',
  ]);
  assert.deepEqual(paintedPaths(layer), ['D', 'D,R', 'U', 'U,R', 'L', 'R']);
  // Nothing has been heard any more, so nothing is drawn as heard.
  assert.equal(layer.getAttribute(ATTR_PREFIX), '');
  assert.equal(childrenOf(layer, CLASS_TRAIL).length, 0);
  assert.equal(layer.className.split(' ').includes(CLASS_LAYER_MATCHED), false);
  // Same layer, same anchor: a cancel is a swap, never a re-bloom (OQ-1).
  assert.equal(guide.getLayer(), layer);
  assert.equal(doc.body.children.length, 1);
  assert.equal(layer.style.left, '400px');
  assert.equal(prunes[prunes.length - 1].status, PRUNE_CANCELLED);
});

test('a cancel followed by a valid stroke executes the right command (FR-24)', () => {
  const { guide, pruner, bloom } = createHarness();

  bloom('page');
  // Down, then back to the origin — which is itself an opposite token, and
  // exactly the garbage FR-24 exists to throw away.
  pruner.onToken({ token: 'D', sequence: ['D'] });
  pruner.onToken({ token: 'U', sequence: ['D', 'U'] });
  assert.equal(pruner.getEntries().length, 0, 'D,U reaches nothing — the guide is empty');

  pruner.cancelToOrigin({ radiusPx: 10 });
  assert.deepEqual(pruner.getPrefix(), []);

  // A fresh stroke from that origin. `main.js` hands the pruner the engine's
  // sequence minus what the cancel discarded, so it accumulates from empty.
  pruner.onToken({ token: 'D', sequence: ['D'] });
  assert.deepEqual(
    paintedCommands(guide.getLayer()),
    ['scroll-to-bottom', 'close-tab'],
    'the second D prunes from the root, exactly as a new stroke would',
  );
  pruner.onToken({ token: 'R', sequence: ['D', 'R'] });

  assert.deepEqual(pruner.getPrefix(), ['D', 'R']);
  assert.deepEqual(paintedCommands(guide.getLayer()), ['close-tab']);
  assert.deepEqual(paintedPaths(guide.getLayer()), ['']);
  // What a release at this point executes (FR-09): the command the post-cancel
  // sequence spells…
  assert.equal(commandIdFor('page', pruner.getPrefix()), 'close-tab');
  // …and never the one the whole path spells, which is nothing at all (FR-05).
  assert.equal(commandIdFor('page', ['D', 'U', 'D', 'R']), null);
});

test('releasing straight after a cancel executes no command (FR-24, FR-05)', () => {
  const { guide, pruner, bloom } = createHarness();

  bloom('page');
  pruner.onToken({ token: 'D', sequence: ['D'] });
  pruner.cancelToOrigin({ radiusPx: 10 });

  assert.deepEqual(pruner.getPrefix(), []);
  assert.equal(commandIdFor('page', pruner.getPrefix()), null, 'an empty sequence matches nothing');
  assert.equal(entryNodes(guide.getLayer()).length, 6, 'and the guide offers the lot again');
});

test('the cancel is visible in the structured event log (FR-24)', () => {
  const instrumentation = createInstrumentation();
  const { clock, pruner, bloom } = createHarness({ prune: { instrumentation } });

  bloom('page');
  pruner.onToken({ token: 'D', sequence: ['D'] });
  pruner.onToken({ token: 'U', sequence: ['D', 'U'] });
  const at = clock.now();
  pruner.cancelToOrigin({ at, radiusPx: 10, shown: true });

  const entries = instrumentation.getLogEntriesByType(LOG_GUIDE_CANCEL);
  assert.equal(entries.length, 1, 'one entry per cancel, in the session log');
  assert.equal(entries[0].at, at);
  assert.equal(entries[0].context, 'page');
  assert.equal(entries[0].discarded, 'D,U', 'the record says what was thrown away');
  assert.equal(entries[0].discardedCount, 2);
  assert.equal(entries[0].radiusPx, 10);
  assert.equal(entries[0].shown, true);
  assert.equal(entries[0].remaining, 6);
  assert.equal(pruner.getStats().cancels, 1);
  assert.equal(pruner.getStats().discarded, 2);

  // A cancel is not a token emission, so it must not enter NFR-01's sample:
  // the budget is token-to-render over 100 emissions, and two tokens were
  // emitted here.
  assert.equal(instrumentation.getLogEntriesByType(LOG_GUIDE_UPDATE).length, 2);
  assert.equal(instrumentation.getGuideUpdateStats().count, 2);
});

test('a cancel before the bloom resets the prefix and creates nothing (FR-24)', () => {
  const { doc, clock, guide, pruner } = createHarness();

  pruner.beginStroke({ context: 'page' });
  guide.beginStroke({ context: 'page', origin: ORIGIN });
  clock.advance(100);
  pruner.onToken({ token: 'D', sequence: ['D'] });

  const cancelled = pruner.cancelToOrigin({ radiusPx: 10 });

  assert.equal(cancelled.status, PRUNE_CANCELLED);
  assert.equal(cancelled.rendered, false, 'there is nothing on screen to repaint');
  assert.deepEqual(cancelled.discarded, ['D']);
  assert.deepEqual(pruner.getPrefix(), []);
  assert.equal(doc.created.length, 0, 'nothing is created before FR-10 allows it');

  // …and the bloom that follows draws the root, because that is where the
  // stroke now stands.
  clock.advance(DEFAULT_DWELL_MS);
  assert.equal(entryNodes(guide.getLayer()).length, 6);
});

test('a guide-off cancel still resets the prefix and still creates nothing (FR-13, FR-24)', () => {
  const { doc, clock, guide, pruner } = createHarness({ guide: { guideAllowed: false } });

  pruner.beginStroke({ context: 'page' });
  guide.beginStroke({ context: 'page', origin: ORIGIN });
  clock.advance(10_000);
  pruner.onToken({ token: 'D', sequence: ['D'] });

  const cancelled = pruner.cancelToOrigin({ radiusPx: 10 });

  assert.deepEqual(cancelled.discarded, ['D']);
  assert.deepEqual(pruner.getPrefix(), []);
  assert.equal(cancelled.rendered, false);
  assert.equal(doc.created.length, 0, 'not hidden — never created');
  assert.equal(doc.body.children.length, 0);
});

test('a cancel outside a stroke is idle and discards nothing', () => {
  const { pruner } = createHarness();
  const cancelled = pruner.cancelToOrigin({ radiusPx: 10 });
  assert.equal(cancelled.status, PRUNE_IDLE);
  assert.deepEqual(cancelled.discarded, []);
  assert.equal(pruner.getStats().cancels, 0);
});

test('the pruner never writes the layer class off the renderer\'s vocabulary', () => {
  const { guide, pruner, bloom } = createHarness();

  bloom('page');
  pruner.onToken({ token: 'D', sequence: ['D'] });

  const classes = guide.getLayer().className.split(' ');
  assert.deepEqual(classes, [CLASS_LAYER, CLASS_LAYER_MATCHED]);
});
