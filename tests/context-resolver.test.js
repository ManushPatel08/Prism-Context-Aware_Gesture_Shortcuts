/**
 * Context resolver tests — SRS §3.1 FR-06 (with A-7), §3.2 FR-07; VRM FR-06.
 *
 * FR-06 is the DOM-derived half of context resolution that Phase 2 deferred
 * (CONTEXT-phase2.md): Phase 2 verified FR-07 with the context passed in, and
 * these tests supply the missing evidence — press target in, exactly one of
 * selection / image / link / page out, under the A-7 precedence.
 *
 * Everything runs under Node against the lightweight DOM and Selection shims
 * below. That is the point of the module's injection contract: no jsdom, no
 * browser, no dependencies (NFR-09).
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
  CONTEXT_PRECEDENCE,
  CONTEXT_SELECTION,
  DEFAULT_MARKER_ATTRIBUTES,
  MARKER_CONTEXTS,
  SOURCE_DEFAULT,
  SOURCE_INFERRED,
  SOURCE_MARKER,
  SOURCE_SELECTION,
  createContextResolver,
  resolveContext,
  resolveContextDetail,
} from '../src/engine/context-resolver.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// --- lightweight DOM shim ---------------------------------------------------

/**
 * Build an element node exposing only what the resolver contracts for:
 * `nodeType`, `tagName`, `getAttribute()` and a parent link.
 *
 * @param {string} tagName the tag name
 * @param {Record<string, string>} [attributes] attribute map
 * @param {object[]} [children] child nodes, linked to this parent
 * @returns {object} the element node
 */
function el(tagName, attributes = {}, children = []) {
  const element = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    attrs: { ...attributes },
    childNodes: [],
    parentNode: null,
    get parentElement() {
      return this.parentNode;
    },
    getAttribute(name) {
      return Object.hasOwn(this.attrs, name) ? this.attrs[name] : null;
    },
  };
  for (const child of children) {
    child.parentNode = element;
    element.childNodes.push(child);
  }
  return element;
}

/**
 * @param {string} value the text
 * @returns {object} a text node
 */
function textNode(value) {
  return {
    nodeType: 3,
    nodeValue: value,
    parentNode: null,
    get parentElement() {
      return this.parentNode;
    },
  };
}

/**
 * @param {number} left left edge, client px
 * @param {number} top top edge
 * @param {number} right right edge
 * @param {number} bottom bottom edge
 * @returns {{left: number, top: number, right: number, bottom: number}} a client rect
 */
function rect(left, top, right, bottom) {
  return { left, top, right, bottom };
}

/**
 * A Selection shim whose ranges expose client rects — the browser case, where
 * geometry decides whether the press landed inside the selected glyphs.
 *
 * @param {Array<object>} rects the selection's client rects
 * @param {string} [text] the selected text
 * @returns {object} the selection shim
 */
function rectSelection(rects, text = 'selected words') {
  return {
    isCollapsed: false,
    rangeCount: 1,
    toString: () => text,
    getRangeAt: () => ({ collapsed: false, getClientRects: () => rects }),
  };
}

/**
 * A Selection shim with no geometry, only node containment.
 *
 * @param {object[]} nodes the nodes the selection contains
 * @returns {object} the selection shim
 */
function containsNodeSelection(nodes) {
  return {
    isCollapsed: false,
    rangeCount: 1,
    toString: () => 'selected words',
    containsNode: (node) => nodes.includes(node),
    getRangeAt: () => ({ collapsed: false }),
  };
}

/**
 * A Selection shim with no geometry and no `containsNode`, only
 * `Range.intersectsNode`.
 *
 * @param {object[]} nodes the nodes the range intersects
 * @returns {object} the selection shim
 */
function intersectsNodeSelection(nodes) {
  return {
    isCollapsed: false,
    rangeCount: 1,
    toString: () => 'selected words',
    getRangeAt: () => ({ collapsed: false, intersectsNode: (node) => nodes.includes(node) }),
  };
}

// --- the fixture page -------------------------------------------------------

/**
 * A miniature of the FR-14 testbed page: body text, a text link, a standalone
 * image, a linked image and a selectable passage, all carrying the
 * `data-prism-context` markers this module contracts for.
 *
 * @returns {Record<string, object>} the named nodes, for direct targeting
 */
function buildPage() {
  const bodyText = textNode('ordinary body copy');
  const paragraph = el('p', {}, [bodyText]);

  const linkText = textNode('a plain text link');
  const linkLabel = el('span', {}, [linkText]);
  const link = el('a', { href: '/article', 'data-prism-context': 'link' }, [linkLabel]);

  const image = el('img', { src: 'data:image/svg+xml,<svg/>', 'data-prism-context': 'image' });
  const figure = el('figure', {}, [image]);

  const linkedImage = el('img', { src: 'data:image/svg+xml,<svg/>', 'data-prism-context': 'image' });
  const imageLink = el('a', { href: '/photo', 'data-prism-context': 'link' }, [linkedImage]);

  const passageText = textNode('a passage the participant may select');
  const passage = el('p', { 'data-prism-context': 'page' }, [passageText]);

  const main = el('main', { 'data-prism-context': 'page' }, [
    paragraph,
    link,
    figure,
    imageLink,
    passage,
  ]);
  const body = el('body', {}, [main]);

  return {
    body,
    main,
    paragraph,
    bodyText,
    link,
    linkLabel,
    linkText,
    figure,
    image,
    imageLink,
    linkedImage,
    passage,
    passageText,
  };
}

// --- FR-06: the four contexts ----------------------------------------------

test('FR-06: a press on body text resolves to page', () => {
  const page = buildPage();

  const detail = resolveContextDetail({ target: page.paragraph, point: { x: 40, y: 40 } });

  assert.equal(detail.context, CONTEXT_PAGE);
  assert.equal(detail.source, SOURCE_MARKER);
  assert.equal(detail.element, page.main);
  assert.equal(detail.depth, 1);
});

test('FR-06: a press on a link resolves to link', () => {
  const page = buildPage();

  const detail = resolveContextDetail({ target: page.link, point: { x: 40, y: 80 } });

  assert.equal(detail.context, CONTEXT_LINK);
  assert.equal(detail.source, SOURCE_MARKER);
  assert.equal(detail.element, page.link);
  assert.equal(detail.depth, 0);
});

test('FR-06: a press on an image resolves to image', () => {
  const page = buildPage();

  const detail = resolveContextDetail({ target: page.image, point: { x: 40, y: 120 } });

  assert.equal(detail.context, CONTEXT_IMAGE);
  assert.equal(detail.source, SOURCE_MARKER);
  assert.equal(detail.element, page.image);
});

test('FR-06: a press inside the selected range resolves to selection', () => {
  const page = buildPage();
  const selection = rectSelection([rect(20, 200, 300, 220)]);

  const detail = resolveContextDetail(
    { target: page.passage, point: { x: 100, y: 210 } },
    { selection },
  );

  assert.equal(detail.context, CONTEXT_SELECTION);
  assert.equal(detail.source, SOURCE_SELECTION);
  assert.equal(detail.selection.active, true);
  assert.equal(detail.selection.hit, true);
  assert.equal(detail.selection.reason, 'point-in-selection-rect');
});

test('FR-06: every resolution is exactly one of the four contexts', () => {
  const page = buildPage();
  const targets = [
    page.body,
    page.main,
    page.paragraph,
    page.bodyText,
    page.link,
    page.linkLabel,
    page.image,
    page.linkedImage,
    page.passage,
    null,
  ];

  for (const target of targets) {
    const context = resolveContext({ target, point: { x: 5, y: 5 } });
    assert.ok(CONTEXTS.includes(context), `unexpected context ${context}`);
    assert.equal(typeof context, 'string');
  }
});

// --- A-7 precedence: selection > image > link > page ------------------------

test('A-7: the precedence order is selection > image > link > page', () => {
  assert.deepEqual(Array.from(CONTEXT_PRECEDENCE), ['selection', 'image', 'link', 'page']);
  assert.deepEqual(Array.from(CONTEXTS), Array.from(CONTEXT_PRECEDENCE));
  assert.deepEqual(Array.from(MARKER_CONTEXTS), ['image', 'link', 'page']);
});

test('FR-06/A-7: a press on a linked image resolves to image, not link', () => {
  const page = buildPage();

  const detail = resolveContextDetail({ target: page.linkedImage, point: { x: 40, y: 160 } });

  assert.equal(detail.context, CONTEXT_IMAGE);
  assert.equal(detail.element, page.linkedImage);
  // The link marker was seen on the way up and lost on precedence, not on depth.
  assert.deepEqual(
    detail.candidates.map((candidate) => candidate.context),
    ['image', 'link', 'page'],
  );
});

test('FR-06/A-7: image beats link even when the link marker is the nearer one', () => {
  // An image-marked figure whose caption holds a link: walking up finds `link`
  // first, but A-7 is a precedence, not a proximity, rule.
  const caption = el('a', { href: '/credit', 'data-prism-context': 'link' }, [textNode('credit')]);
  const figure = el('figure', { 'data-prism-context': 'image' }, [caption]);
  el('main', { 'data-prism-context': 'page' }, [figure]);

  const detail = resolveContextDetail({ target: caption, point: { x: 10, y: 10 } });

  assert.equal(detail.context, CONTEXT_IMAGE);
  assert.equal(detail.element, figure);
  assert.equal(detail.candidates[0].context, CONTEXT_LINK);
  assert.equal(detail.candidates[0].depth, 0);
});

test('FR-06/A-7: selected text inside a link resolves to selection, not link', () => {
  const page = buildPage();
  const selection = rectSelection([rect(30, 70, 260, 92)]);

  const detail = resolveContextDetail(
    { target: page.linkText, point: { x: 120, y: 80 } },
    { selection },
  );

  assert.equal(detail.context, CONTEXT_SELECTION);
  assert.equal(detail.selection.hit, true);
  // The link is still on the chain; selection simply outranks it.
  assert.ok(detail.candidates.some((candidate) => candidate.context === CONTEXT_LINK));
});

test('FR-06/A-7: a nearer page marker never shadows an outer link marker', () => {
  const inner = el('span', { 'data-prism-context': 'page' }, [textNode('label')]);
  const link = el('a', { href: '/x', 'data-prism-context': 'link' }, [inner]);
  el('main', { 'data-prism-context': 'page' }, [link]);

  assert.equal(resolveContext({ target: inner, point: { x: 1, y: 1 } }), CONTEXT_LINK);
});

// --- FR-06: the upward walk -------------------------------------------------

test('FR-06: an unmarked descendant resolves to its nearest marked ancestor', () => {
  const page = buildPage();

  const fromSpan = resolveContextDetail({ target: page.linkLabel, point: { x: 40, y: 80 } });
  assert.equal(fromSpan.context, CONTEXT_LINK);
  assert.equal(fromSpan.element, page.link);
  assert.equal(fromSpan.depth, 1);

  const fromText = resolveContextDetail({ target: page.linkText, point: { x: 40, y: 80 } });
  assert.equal(fromText.context, CONTEXT_LINK);
  assert.equal(fromText.element, page.link);
});

test('FR-06: the walk climbs through any depth of unmarked elements', () => {
  let node = el('span', {}, [textNode('deep')]);
  const deepest = node;
  for (let i = 0; i < 12; i += 1) {
    node = el('div', {}, [node]);
  }
  const marked = el('section', { 'data-prism-context': 'image' }, [node]);
  el('main', { 'data-prism-context': 'page' }, [marked]);

  const detail = resolveContextDetail({ target: deepest, point: { x: 1, y: 1 } });

  assert.equal(detail.context, CONTEXT_IMAGE);
  assert.equal(detail.element, marked);
  assert.equal(detail.depth, 13);
});

test('FR-06: a chain with no marker at all falls back to page', () => {
  const span = el('span', {}, [textNode('unmarked')]);
  const wrapper = el('div', {}, [span]);
  el('div', {}, [wrapper]);

  const detail = resolveContextDetail({ target: span, point: { x: 1, y: 1 } });

  assert.equal(detail.context, CONTEXT_PAGE);
  assert.equal(detail.source, SOURCE_DEFAULT);
  assert.equal(detail.element, null);
  assert.equal(detail.depth, -1);
  assert.deepEqual(detail.candidates, []);
});

test('FR-06: a detached or missing target falls back to page', () => {
  assert.equal(resolveContext(), CONTEXT_PAGE);
  assert.equal(resolveContext({}), CONTEXT_PAGE);
  assert.equal(resolveContext(null), CONTEXT_PAGE);
  assert.equal(resolveContext({ target: null }), CONTEXT_PAGE);
  assert.equal(resolveContext({ target: 'not-a-node' }), CONTEXT_PAGE);
  assert.equal(resolveContext({ target: el('div') }), CONTEXT_PAGE);
});

test('FR-06: candidates are reported nearest first', () => {
  const page = buildPage();

  const detail = resolveContextDetail({ target: page.linkText, point: { x: 1, y: 1 } });

  assert.deepEqual(
    detail.candidates.map((candidate) => [candidate.context, candidate.depth]),
    [
      [CONTEXT_LINK, 1],
      [CONTEXT_PAGE, 2],
    ],
  );
});

// --- FR-06: selection counts only where the press lands ---------------------

test('FR-06: a selection elsewhere on the page does not hijack the press', () => {
  const page = buildPage();
  // The participant selected a passage low on the page, then right-pressed a
  // link near the top.
  const selection = rectSelection([rect(20, 400, 300, 424)]);

  const onLink = resolveContextDetail(
    { target: page.link, point: { x: 60, y: 80 } },
    { selection },
  );
  assert.equal(onLink.context, CONTEXT_LINK);
  assert.equal(onLink.selection.active, true);
  assert.equal(onLink.selection.hit, false);
  assert.equal(onLink.selection.reason, 'point-outside-selection-rects');

  const onImage = resolveContext({ target: page.image, point: { x: 60, y: 120 } }, { selection });
  assert.equal(onImage, CONTEXT_IMAGE);

  const onBody = resolveContext({ target: page.paragraph, point: { x: 60, y: 40 } }, { selection });
  assert.equal(onBody, CONTEXT_PAGE);
});

test('FR-06: a press just outside the selected glyphs is not a selection press', () => {
  const page = buildPage();
  const selection = rectSelection([rect(20, 200, 300, 220)]);

  // Same paragraph, 1 px below the selected line.
  assert.equal(
    resolveContext({ target: page.passage, point: { x: 100, y: 221 } }, { selection }),
    CONTEXT_PAGE,
  );
  // And exactly on the edge, which counts as inside.
  assert.equal(
    resolveContext({ target: page.passage, point: { x: 300, y: 220 } }, { selection }),
    CONTEXT_SELECTION,
  );
});

test('FR-06: selectionTolerancePx widens the selection hit area', () => {
  const page = buildPage();
  const selection = rectSelection([rect(20, 200, 300, 220)]);
  const press = { target: page.passage, point: { x: 100, y: 223 } };

  assert.equal(resolveContext(press, { selection }), CONTEXT_PAGE);
  assert.equal(
    resolveContext(press, { selection, selectionTolerancePx: 4 }),
    CONTEXT_SELECTION,
  );
});

test('FR-06: a multi-rect selection is hit on any of its rects', () => {
  const page = buildPage();
  const selection = rectSelection([rect(20, 200, 300, 220), rect(20, 220, 180, 240)]);

  assert.equal(
    resolveContext({ target: page.passage, point: { x: 60, y: 232 } }, { selection }),
    CONTEXT_SELECTION,
  );
  assert.equal(
    resolveContext({ target: page.passage, point: { x: 260, y: 232 } }, { selection }),
    CONTEXT_PAGE,
  );
});

test('FR-06: a collapsed or empty selection is not a selection context', () => {
  const page = buildPage();
  const press = { target: page.passage, point: { x: 100, y: 210 } };
  const hitRects = [rect(20, 200, 300, 220)];

  const collapsed = { ...rectSelection(hitRects), isCollapsed: true };
  assert.equal(resolveContext(press, { selection: collapsed }), CONTEXT_PAGE);
  assert.equal(resolveContextDetail(press, { selection: collapsed }).selection.reason, 'collapsed');

  const empty = rectSelection(hitRects, '');
  assert.equal(resolveContext(press, { selection: empty }), CONTEXT_PAGE);
  assert.equal(resolveContextDetail(press, { selection: empty }).selection.reason, 'empty');

  const noRange = { ...rectSelection(hitRects), rangeCount: 0 };
  assert.equal(resolveContextDetail(press, { selection: noRange }).selection.reason, 'no-range');

  const collapsedRange = {
    ...rectSelection(hitRects),
    getRangeAt: () => ({ collapsed: true, getClientRects: () => hitRects }),
  };
  assert.equal(
    resolveContextDetail(press, { selection: collapsedRange }).selection.reason,
    'no-range',
  );

  const noSelection = resolveContextDetail(press);
  assert.equal(noSelection.selection.active, false);
  assert.equal(noSelection.selection.reason, 'no-selection');
});

test('FR-06: without geometry, node containment decides the selection', () => {
  const page = buildPage();

  const inside = containsNodeSelection([page.passageText, page.passage]);
  assert.equal(resolveContext({ target: page.passage }, { selection: inside }), CONTEXT_SELECTION);
  assert.equal(
    resolveContextDetail({ target: page.passage }, { selection: inside }).selection.reason,
    'target-in-selection',
  );

  const elsewhere = containsNodeSelection([page.passage]);
  assert.equal(resolveContext({ target: page.link }, { selection: elsewhere }), CONTEXT_LINK);
  assert.equal(
    resolveContextDetail({ target: page.link }, { selection: elsewhere }).selection.reason,
    'target-outside-selection',
  );
});

test('FR-06: Range.intersectsNode is the last containment fallback', () => {
  const page = buildPage();

  const hit = intersectsNodeSelection([page.linkText]);
  assert.equal(resolveContext({ target: page.linkText }, { selection: hit }), CONTEXT_SELECTION);

  const miss = intersectsNodeSelection([page.passageText]);
  const detail = resolveContextDetail({ target: page.linkText }, { selection: miss });
  assert.equal(detail.context, CONTEXT_LINK);
  assert.equal(detail.selection.reason, 'target-outside-selection');
});

test('FR-06: an untestable selection leaves the DOM walk in charge', () => {
  const page = buildPage();
  const opaque = {
    isCollapsed: false,
    rangeCount: 1,
    toString: () => 'selected words',
    getRangeAt: () => ({ collapsed: false }),
  };

  const detail = resolveContextDetail({ target: page.link }, { selection: opaque });

  assert.equal(detail.context, CONTEXT_LINK);
  assert.equal(detail.selection.active, true);
  assert.equal(detail.selection.hit, false);
  assert.equal(detail.selection.reason, 'not-testable');
});

test('FR-06: a selection host that throws is treated as a miss, never a crash', () => {
  const page = buildPage();
  const throwingContains = {
    isCollapsed: false,
    rangeCount: 1,
    toString: () => 'selected words',
    containsNode: () => {
      throw new Error('detached node');
    },
    getRangeAt: () => ({
      collapsed: false,
      intersectsNode: () => {
        throw new Error('detached node');
      },
    }),
  };

  assert.equal(resolveContext({ target: page.link }, { selection: throwingContains }), CONTEXT_LINK);

  const throwingRange = {
    isCollapsed: false,
    rangeCount: 3,
    toString: () => 'selected words',
    getRangeAt: (index) => {
      if (index === 0) throw new Error('no such range');
      if (index === 1) return { collapsed: false, getClientRects: () => null };
      return {
        collapsed: false,
        getClientRects: () => {
          throw new Error('no layout');
        },
      };
    },
  };
  assert.equal(
    resolveContext({ target: page.link, point: { x: 10, y: 10 } }, { selection: throwingRange }),
    CONTEXT_LINK,
  );

  // A rect with non-finite edges is no rect at all.
  const brokenRects = rectSelection([{ left: Number.NaN, top: 0, right: 10, bottom: 10 }]);
  assert.equal(
    resolveContext({ target: page.link, point: { x: 5, y: 5 } }, { selection: brokenRects }),
    CONTEXT_LINK,
  );
});

// --- the marker attribute contract ------------------------------------------

test('the marker attribute contract is data-prism-context, with data-context as alias', () => {
  assert.deepEqual(Array.from(DEFAULT_MARKER_ATTRIBUTES), ['data-prism-context', 'data-context']);

  const aliased = el('span', { 'data-context': 'image' }, [textNode('x')]);
  el('main', { 'data-prism-context': 'page' }, [aliased]);
  assert.equal(resolveContext({ target: aliased }), CONTEXT_IMAGE);
});

test('marker values are trimmed and case-insensitive', () => {
  const shouty = el('span', { 'data-prism-context': '  LINK ' }, [textNode('x')]);
  el('main', { 'data-prism-context': 'page' }, [shouty]);

  assert.equal(resolveContext({ target: shouty }), CONTEXT_LINK);
});

test('a "selection" marker is not a static marker — the walk continues past it', () => {
  // Selection is live state (FR-06 rule 1), so markup can never assert it.
  const passage = el('p', { 'data-prism-context': 'selection' }, [textNode('selectable')]);
  const main = el('main', { 'data-prism-context': 'page' }, [passage]);

  const detail = resolveContextDetail({ target: passage });

  assert.equal(detail.context, CONTEXT_PAGE);
  assert.equal(detail.element, main);
});

test('an unknown or empty marker value is skipped, not treated as a context', () => {
  const typo = el('span', { 'data-prism-context': 'lnik' }, [textNode('x')]);
  const blank = el('span', { 'data-prism-context': '' }, [typo]);
  const link = el('a', { href: '/x', 'data-prism-context': 'link' }, [blank]);
  el('main', { 'data-prism-context': 'page' }, [link]);

  const detail = resolveContextDetail({ target: typo });

  assert.equal(detail.context, CONTEXT_LINK);
  assert.equal(detail.element, link);
});

test('markerAttributes is configurable for a page that marks differently', () => {
  const marked = el('div', { 'data-ctx': 'image' }, [textNode('x')]);
  el('main', { 'data-prism-context': 'page' }, [marked]);

  assert.equal(resolveContext({ target: marked }), CONTEXT_PAGE);
  assert.equal(resolveContext({ target: marked }, { markerAttributes: ['data-ctx'] }), CONTEXT_IMAGE);
});

test('an element whose getAttribute throws is treated as unmarked', () => {
  const hostile = el('span', {}, [textNode('x')]);
  hostile.getAttribute = () => {
    throw new Error('cross-origin');
  };
  const link = el('a', { href: '/x', 'data-prism-context': 'link' }, [hostile]);
  el('main', { 'data-prism-context': 'page' }, [link]);

  assert.equal(resolveContext({ target: hostile }), CONTEXT_LINK);
});

// --- element inference (the unmarked-content safety net) --------------------

test('unmarked links and images are inferred from their elements', () => {
  const anchor = el('a', { href: '/plain' }, [textNode('unmarked link')]);
  const image = el('img', { src: 'data:image/svg+xml,<svg/>' });
  const svg = el('svg', {}, [el('path')]);
  const ariaLink = el('div', { role: 'link' }, [textNode('fake link')]);
  const ariaImage = el('div', { role: 'img' });
  const picture = el('picture', {}, [el('source')]);
  el('main', {}, [anchor, image, svg, ariaLink, ariaImage, picture]);

  assert.equal(resolveContext({ target: anchor }), CONTEXT_LINK);
  assert.equal(resolveContext({ target: image }), CONTEXT_IMAGE);
  assert.equal(resolveContext({ target: svg.childNodes[0] }), CONTEXT_IMAGE);
  assert.equal(resolveContext({ target: ariaLink }), CONTEXT_LINK);
  assert.equal(resolveContext({ target: ariaImage }), CONTEXT_IMAGE);
  assert.equal(resolveContext({ target: picture.childNodes[0] }), CONTEXT_IMAGE);
  assert.equal(resolveContextDetail({ target: anchor }).source, SOURCE_INFERRED);
});

test('an anchor without href is not a link', () => {
  const anchor = el('a', {}, [textNode('named anchor')]);
  el('main', { 'data-prism-context': 'page' }, [anchor]);

  assert.equal(resolveContext({ target: anchor }), CONTEXT_PAGE);
});

test('inference can be switched off, leaving markers authoritative', () => {
  const anchor = el('a', { href: '/plain' }, [textNode('unmarked link')]);
  el('main', { 'data-prism-context': 'page' }, [anchor]);

  assert.equal(resolveContext({ target: anchor }, { inferFromElements: false }), CONTEXT_PAGE);
});

test('a marker on an element overrides that element inference', () => {
  // The escape hatch for an inline-SVG icon inside a text link.
  const icon = el('svg', { 'data-prism-context': 'link' }, [el('path')]);
  const link = el('a', { href: '/x', 'data-prism-context': 'link' }, [icon, textNode('Share')]);
  el('main', { 'data-prism-context': 'page' }, [link]);

  const detail = resolveContextDetail({ target: icon });

  assert.equal(detail.context, CONTEXT_LINK);
  assert.equal(detail.source, SOURCE_MARKER);
});

// --- the bound resolver and its injection contract --------------------------

test('createContextResolver binds options and reads the injected selection', () => {
  const page = buildPage();
  let selection = null;
  const resolver = createContextResolver({ getSelection: () => selection });

  assert.deepEqual(Array.from(resolver.markerAttributes), Array.from(DEFAULT_MARKER_ATTRIBUTES));
  assert.equal(resolver.inferFromElements, true);
  assert.equal(Object.isFrozen(resolver), true);

  assert.equal(resolver.resolve({ target: page.passage, point: { x: 100, y: 210 } }), CONTEXT_PAGE);

  selection = rectSelection([rect(20, 200, 300, 220)]);
  assert.equal(
    resolver.resolve({ target: page.passage, point: { x: 100, y: 210 } }),
    CONTEXT_SELECTION,
  );
  assert.equal(
    resolver.resolveDetail({ target: page.link, point: { x: 100, y: 80 } }).context,
    CONTEXT_LINK,
  );
  assert.equal(resolver.resolve(), CONTEXT_PAGE);
});

test('a getSelection that throws degrades to no selection', () => {
  const page = buildPage();
  const resolver = createContextResolver({
    getSelection: () => {
      throw new Error('no selection here');
    },
  });

  assert.equal(resolver.resolve({ target: page.link }), CONTEXT_LINK);
});

test('an explicit selection option overrides both the press and getSelection', () => {
  const page = buildPage();
  const hit = rectSelection([rect(0, 0, 500, 500)]);
  const miss = rectSelection([rect(900, 900, 950, 950)]);

  assert.equal(
    resolveContext({ target: page.link, point: { x: 10, y: 10 }, selection: miss }, { selection: hit }),
    CONTEXT_SELECTION,
  );
  assert.equal(
    resolveContext({ target: page.link, point: { x: 10, y: 10 }, selection: hit }),
    CONTEXT_SELECTION,
  );
  assert.equal(
    resolveContext(
      { target: page.link, point: { x: 10, y: 10 } },
      { selection: miss, getSelection: () => hit },
    ),
    CONTEXT_LINK,
  );
});

test('a pointer event is accepted directly, clientX/clientY as the press point', () => {
  const page = buildPage();
  const selection = rectSelection([rect(20, 200, 300, 220)]);
  const pointerDown = { type: 'pointerdown', button: 2, target: page.passage, clientX: 100, clientY: 210 };

  assert.equal(resolveContext(pointerDown, { selection }), CONTEXT_SELECTION);

  const elsewhere = { ...pointerDown, clientY: 400 };
  assert.equal(resolveContext(elsewhere, { selection }), CONTEXT_PAGE);

  // A point given as {clientX, clientY} is read the same way.
  assert.equal(
    resolveContext({ target: page.passage, point: { clientX: 100, clientY: 210 } }, { selection }),
    CONTEXT_SELECTION,
  );
  // With no coordinates at all the walk still resolves.
  assert.equal(resolveContext({ target: page.image }), CONTEXT_IMAGE);
});

// --- guards -----------------------------------------------------------------

test('the upward walk is bounded and survives a cyclic parent chain', () => {
  const inner = el('div', {});
  const outer = el('div', {}, [inner]);
  inner.childNodes.push(outer);
  outer.parentNode = inner; // a cycle no real DOM can have, but a shim can

  assert.equal(resolveContext({ target: inner }), CONTEXT_PAGE);

  let node = el('span', {}, [textNode('x')]);
  const deepest = node;
  for (let i = 0; i < 30; i += 1) {
    node = el('div', {}, [node]);
  }
  el('main', { 'data-prism-context': 'link' }, [node]);

  assert.equal(resolveContext({ target: deepest }), CONTEXT_LINK);
  assert.equal(resolveContext({ target: deepest }, { maxDepth: 5 }), CONTEXT_PAGE);
});

test('invalid options are rejected with a TypeError', () => {
  const press = { target: el('div') };

  assert.throws(() => resolveContext(press, { markerAttributes: null }), TypeError);
  assert.throws(() => resolveContext(press, { markerAttributes: [] }), TypeError);
  assert.throws(() => resolveContext(press, { markerAttributes: ['ok', ''] }), TypeError);
  assert.throws(() => resolveContext(press, { markerAttributes: [42] }), TypeError);
  assert.throws(() => resolveContext(press, { inferFromElements: 'yes' }), TypeError);
  assert.throws(() => resolveContext(press, { maxDepth: 0 }), TypeError);
  assert.throws(() => resolveContext(press, { maxDepth: Number.NaN }), TypeError);
  assert.throws(() => resolveContext(press, { selectionTolerancePx: -1 }), TypeError);
  assert.throws(() => createContextResolver({ getSelection: 'nope' }), TypeError);

  // Options themselves may be omitted or nonsense without throwing.
  assert.equal(resolveContext(press, null), CONTEXT_PAGE);
  assert.equal(createContextResolver(null).resolve(press), CONTEXT_PAGE);
});

test('the resolver reads no browser global — it runs under plain Node', () => {
  const source = readFileSync(resolve(PROJECT_ROOT, 'src/engine/context-resolver.js'), 'utf8');
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  for (const forbidden of ['window', 'document', 'navigator', 'globalThis']) {
    assert.equal(
      new RegExp(`\\b${forbidden}\\b`).test(code),
      false,
      `context-resolver.js must not reference ${forbidden}`,
    );
  }
});
