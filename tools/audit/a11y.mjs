#!/usr/bin/env node
/**
 * PRISM accessibility checker — mechanical WCAG 2.2 AA evidence for NFR-06
 * (P4-T4). Zero dependencies (SRS NFR-09): no axe-core, no headless browser,
 * no CSS engine but the small one below.
 *
 * WHAT THIS IS NOT. It is **not** an axe-core scan and not an equivalent of
 * one. It has no layout engine, no accessibility tree, no screen reader and no
 * renderer, so it can only judge what is decidable from the source of
 * `src/testbed/index.html`, the three stylesheets and the DOM the study's own
 * modules build. §6 of its report lists, by criterion number, what it cannot
 * see; `docs/pipeline/AUDIT-P4.md` repeats that list. Nothing here licenses
 * the claim "0 AA violations" on its own.
 *
 * WHAT IT DOES CHECK, and how:
 *   1. CONTRAST (1.4.3, 1.4.11). Parses `testbed.css`, `guide.css` and the
 *      inline `<style>` block into rules, resolves `var(--x)` from `:root`,
 *      applies them to the parsed page with real specificity + source order,
 *      inherits `color` / `font-size` / `font-weight`, composites translucent
 *      backgrounds (`rgba`, `opacity`) down the ancestor chain, and computes
 *      the WCAG relative-luminance ratio for every element that carries text.
 *      Thresholds come from the computed font size and weight (3:1 at >= 24 px,
 *      or >= 18.66 px bold; 4.5:1 otherwise). Borders, focus outlines and SVG
 *      figure text are measured too. Every number in the report is computed
 *      here; none is copied from a CSS comment.
 *   2. STATE VARIANTS. Every `[data-*='...']`, `:disabled` and `:focus-visible`
 *      rule is discovered in the CSS and replayed as a forced state, so the
 *      error, disabled and focused palettes are measured, not assumed.
 *   3. THE PAGE AS IT REALLY IS. The RTLX form, the SUS form and a real guide
 *      layer are built by `questionnaires.js` and `guide.js` into a DOM shim
 *      and spliced into the parsed tree, so the generated markup is audited
 *      rather than a hand-written imitation of it.
 *   4. KEYBOARD AND FOCUS (2.1.1, 2.4.7). Every focusable element is listed
 *      with its tag, its tabindex and the authored `:focus-visible` rule that
 *      matches it. Every element the modules bind a listener to is checked to
 *      be natively focusable.
 *   5. NAMES (1.1.1, 3.3.2, 4.1.2), duplicate ids (4.1.1), heading order
 *      (1.3.1), `aria-*` id references, status messages (4.1.3) and declared
 *      target size (2.5.8).
 *
 * Output is deterministic: no wall-clock, no durations, no absolute paths.
 *
 * Usage:
 *   node tools/audit/a11y.mjs            full report, exit 1 on any FAIL
 *   node tools/audit/a11y.mjs --json     the same findings as JSON
 *   node tools/audit/a11y.mjs --help
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createGuideRenderer } from '../../src/testbed/guide.js';
import { TESTBED_ELEMENT_IDS } from '../../src/testbed/main.js';
import {
  INSTRUMENT_RTLX,
  INSTRUMENT_SUS,
  renderQuestionnaire,
} from '../../src/testbed/questionnaires.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Read a repository file as text. @param {string} path repo-relative @returns {string} */
function readRepo(path) {
  return readFileSync(resolve(PROJECT_ROOT, ...path.split('/')), 'utf8');
}

/** The two viewports the UI requirements name. */
const VIEWPORTS = Object.freeze([
  { name: 'desktop 1440px', width: 1440 },
  { name: 'narrow 375px', width: 375 },
]);

/** AA thresholds. */
const AA_TEXT = 4.5;
const AA_LARGE = 3;
const AA_NON_TEXT = 3;
/** WCAG "large text": >= 24 px, or >= 18.66 px when bold. */
const LARGE_PX = 24;
const LARGE_BOLD_PX = 18.66;
/** SC 2.5.8 (AA in WCAG 2.2). */
const MIN_TARGET_PX = 24;

/* ------------------------------------------------------------------ *
 * Colour
 * ------------------------------------------------------------------ */

/** Colour keywords the stylesheets actually use. */
const NAMED_COLOURS = Object.freeze({
  white: '#ffffff',
  black: '#000000',
  transparent: 'rgba(0,0,0,0)',
});

/** Forced-colours system keywords: real values are the user's, not ours. */
const SYSTEM_COLOURS = new Set(['canvas', 'canvastext', 'highlight', 'highlighttext', 'buttontext']);

/**
 * @param {string} text a CSS colour
 * @returns {{r: number, g: number, b: number, a: number} | null} the colour, or null
 */
function parseColour(text) {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  if (value === '') return null;
  const lower = value.toLowerCase();
  if (SYSTEM_COLOURS.has(lower)) return null;
  const named = NAMED_COLOURS[lower];
  if (named) return parseColour(named);

  if (lower.startsWith('#')) {
    const hex = lower.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const parts = [...hex].map((char) => Number.parseInt(char + char, 16));
      if (parts.some((n) => Number.isNaN(n))) return null;
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length === 4 ? parts[3] / 255 : 1 };
    }
    if (hex.length === 6 || hex.length === 8) {
      const parts = [];
      for (let i = 0; i < hex.length; i += 2) parts.push(Number.parseInt(hex.slice(i, i + 2), 16));
      if (parts.some((n) => Number.isNaN(n))) return null;
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length === 4 ? parts[3] / 255 : 1 };
    }
    return null;
  }

  const fn = /^rgba?\(([^)]*)\)$/.exec(lower);
  if (fn !== null) {
    const parts = fn[1].split(/[,/\s]+/).filter((part) => part !== '');
    if (parts.length < 3) return null;
    const channel = (raw) => {
      if (raw.endsWith('%')) return Math.round((Number.parseFloat(raw) / 100) * 255);
      return Number.parseFloat(raw);
    };
    const [r, g, b] = parts.slice(0, 3).map(channel);
    const alphaRaw = parts[3];
    const a =
      alphaRaw === undefined
        ? 1
        : alphaRaw.endsWith('%')
          ? Number.parseFloat(alphaRaw) / 100
          : Number.parseFloat(alphaRaw);
    if ([r, g, b, a].some((n) => !Number.isFinite(n))) return null;
    return { r, g, b, a };
  }
  return null;
}

/** @param {object} colour a colour @returns {string} `#rrggbb` or `rgba(...)` */
function formatColour(colour) {
  const hex = (n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
  const base = `#${hex(colour.r)}${hex(colour.g)}${hex(colour.b)}`;
  return colour.a >= 1 ? base : `${base}@${colour.a}`;
}

/**
 * Paint `top` over `bottom`.
 *
 * @param {object} top the translucent colour
 * @param {object} bottom the opaque backdrop
 * @returns {object} the composited opaque colour
 */
function composite(top, bottom) {
  const a = Math.min(1, Math.max(0, top.a));
  return {
    r: top.r * a + bottom.r * (1 - a),
    g: top.g * a + bottom.g * (1 - a),
    b: top.b * a + bottom.b * (1 - a),
    a: 1,
  };
}

/** @param {object} colour an opaque colour @returns {number} WCAG relative luminance */
function relativeLuminance(colour) {
  const channel = (raw) => {
    const value = raw / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(colour.r) + 0.7152 * channel(colour.g) + 0.0722 * channel(colour.b);
}

/**
 * @param {object} one an opaque colour
 * @param {object} two an opaque colour
 * @returns {number} the WCAG contrast ratio, 1–21
 */
function contrastRatio(one, two) {
  const a = relativeLuminance(one);
  const b = relativeLuminance(two);
  const light = Math.max(a, b);
  const dark = Math.min(a, b);
  return (light + 0.05) / (dark + 0.05);
}

/** @param {number} ratio a contrast ratio @returns {string} e.g. `7.04:1` */
function formatRatio(ratio) {
  return `${ratio.toFixed(2)}:1`;
}

/* ------------------------------------------------------------------ *
 * Nodes — one shape for the parsed page, the shim and the generated DOM
 * ------------------------------------------------------------------ */

/** Attributes that are also element properties the study's modules assign. */
const PROPERTY_ATTRIBUTES = Object.freeze(['id', 'type', 'value', 'name', 'href', 'src']);

/**
 * @param {string} tag the tag name
 * @returns {object} a node usable as both a parse result and a DOM shim element
 */
function createNode(tag) {
  const node = {
    nodeType: 1,
    tagName: String(tag).toUpperCase(),
    tag: String(tag).toLowerCase(),
    attrs: Object.create(null),
    children: [],
    parent: null,
    parentNode: null,
    parentElement: null,
    text: '',
    style: {},
    listeners: Object.create(null),
    /** where this subtree came from, for the report */
    origin: 'index.html',
  };

  Object.defineProperty(node, 'className', {
    get: () => node.attrs.class ?? '',
    set: (value) => {
      node.attrs.class = String(value);
    },
  });
  Object.defineProperty(node, 'textContent', {
    get: () => node.text + node.children.map((child) => child.textContent).join(''),
    set: (value) => {
      node.text = String(value);
      node.children.length = 0;
    },
  });
  Object.defineProperty(node, 'hidden', {
    get: () => node.attrs.hidden !== undefined,
    set: (value) => {
      if (value) node.attrs.hidden = '';
      else delete node.attrs.hidden;
    },
  });
  for (const flag of ['disabled', 'checked']) {
    Object.defineProperty(node, flag, {
      get: () => node.attrs[flag] !== undefined,
      set: (value) => {
        if (value) node.attrs[flag] = '';
        else delete node.attrs[flag];
      },
    });
  }
  for (const attribute of PROPERTY_ATTRIBUTES) {
    Object.defineProperty(node, attribute, {
      get: () => node.attrs[attribute] ?? '',
      set: (value) => {
        node.attrs[attribute] = String(value);
      },
    });
  }

  node.setAttribute = (name, value) => {
    node.attrs[String(name)] = String(value);
  };
  node.getAttribute = (name) => (name in node.attrs ? node.attrs[name] : null);
  node.hasAttribute = (name) => name in node.attrs;
  node.removeAttribute = (name) => {
    delete node.attrs[name];
  };
  node.appendChild = (child) => {
    child.parent = node;
    child.parentNode = node;
    child.parentElement = node;
    child.origin = node.origin;
    for (const descendant of walk(child)) descendant.origin = node.origin;
    node.children.push(child);
    return child;
  };
  node.removeChild = (child) => {
    const index = node.children.indexOf(child);
    if (index >= 0) node.children.splice(index, 1);
    return child;
  };
  node.addEventListener = (type, handler) => {
    (node.listeners[type] ??= []).push(handler);
  };
  node.removeEventListener = (type, handler) => {
    const list = node.listeners[type] ?? [];
    const index = list.indexOf(handler);
    if (index >= 0) list.splice(index, 1);
  };
  node.focus = () => {};
  return node;
}

/** @param {object} node a node @returns {Generator<object>} the subtree, node first */
function* walk(node) {
  yield node;
  for (const child of node.children) yield* walk(child);
}

/** @param {object} node a node @returns {string[]} its classes */
function classesOf(node) {
  return String(node.attrs.class ?? '')
    .split(/\s+/)
    .filter((name) => name !== '');
}

/**
 * A short, stable description of where an element is.
 *
 * @param {object} node a node
 * @returns {string} e.g. `aside#experimenter-panel > button#panel-toggle.panel-toggle`
 */
function describe(node) {
  const own = `${node.tag}${node.attrs.id ? `#${node.attrs.id}` : ''}${classesOf(node)
    .map((name) => `.${name}`)
    .join('')}`;
  const parent = node.parent;
  if (!parent || parent.tag === 'html' || parent.tag === '#root') return own;
  const parentOwn = `${parent.tag}${parent.attrs.id ? `#${parent.attrs.id}` : ''}${
    classesOf(parent).length > 0 ? `.${classesOf(parent)[0]}` : ''
  }`;
  return `${parentOwn} > ${own}`;
}

/* ------------------------------------------------------------------ *
 * HTML
 * ------------------------------------------------------------------ */

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  times: '×',
  middot: '·',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
});

/** @param {string} text raw text @returns {string} with entities decoded */
function decodeEntities(text) {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body) => {
    if (body.startsWith('#')) {
      const code = body[1] === 'x' || body[1] === 'X'
        ? Number.parseInt(body.slice(2), 16)
        : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

const TAG_RE =
  /<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>`]+))?)*)\s*(\/?)>/gi;

const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>`]+)))?/g;

/**
 * Parse a document. Not a conformant HTML parser — a tag walker that is enough
 * for a page written by hand, with void and self-closing tags handled and
 * `<style>` / `<script>` bodies taken verbatim.
 *
 * @param {string} html the document text
 * @returns {{root: object, styles: string[], scripts: string[]}} the tree
 */
function parseHtml(html) {
  const root = createNode('#root');
  const styles = [];
  const scripts = [];
  let current = root;
  let index = 0;
  TAG_RE.lastIndex = 0;

  for (let match = TAG_RE.exec(html); match !== null; match = TAG_RE.exec(html)) {
    const raw = html.slice(index, match.index);
    if (raw.trim() !== '') current.text += decodeEntities(raw);
    index = TAG_RE.lastIndex;

    const [whole, closeTag, openTag, attrText, selfClose] = match;
    if (whole.startsWith('<!')) continue;

    if (closeTag !== undefined) {
      const name = closeTag.toLowerCase();
      let node = current;
      while (node !== root && node.tag !== name) node = node.parent;
      if (node !== root) current = node.parent;
      continue;
    }

    const tag = openTag.toLowerCase();
    const node = createNode(tag);
    ATTR_RE.lastIndex = 0;
    for (let attr = ATTR_RE.exec(attrText ?? ''); attr !== null; attr = ATTR_RE.exec(attrText ?? '')) {
      const name = attr[1].toLowerCase();
      const value = attr[2] ?? attr[3] ?? attr[4] ?? '';
      node.attrs[name] = decodeEntities(value);
    }
    current.appendChild(node);

    if (tag === 'style' || tag === 'script') {
      const close = html.toLowerCase().indexOf(`</${tag}>`, index);
      const body = close < 0 ? '' : html.slice(index, close);
      if (tag === 'style') styles.push(body);
      else scripts.push(body);
      index = close < 0 ? html.length : close + tag.length + 3;
      TAG_RE.lastIndex = index;
      continue;
    }

    if (!VOID_TAGS.has(tag) && selfClose !== '/') current = node;
  }
  return { root, styles, scripts };
}

/* ------------------------------------------------------------------ *
 * CSS
 * ------------------------------------------------------------------ */

/** @param {string} css a stylesheet @returns {string} without comments */
function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * @param {string} text a declaration block body
 * @returns {Map<string, string>} property -> value, later wins
 */
function parseDeclarations(text) {
  const declarations = new Map();
  let depth = 0;
  let start = 0;
  const pieces = [];
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (char === ';' && depth === 0) {
      pieces.push(text.slice(start, i));
      start = i + 1;
    }
  }
  pieces.push(text.slice(start));
  for (const piece of pieces) {
    const colon = piece.indexOf(':');
    if (colon < 0) continue;
    const property = piece.slice(0, colon).trim().toLowerCase();
    const value = piece.slice(colon + 1).trim();
    if (property === '' || value === '') continue;
    declarations.set(property, value.replace(/\s*!important\s*$/i, ''));
  }
  return declarations;
}

/**
 * @param {string} prelude a selector list
 * @returns {string[]} the selectors, split on top-level commas
 */
function splitSelectors(prelude) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < prelude.length; i += 1) {
    const char = prelude[i];
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) {
      out.push(prelude.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(prelude.slice(start).trim());
  return out.filter((selector) => selector !== '');
}

/**
 * @param {string} css stylesheet text
 * @param {string} source the file it came from
 * @param {object} report collects at-rules that are not applied
 * @returns {object[]} flat rules
 */
function parseCss(css, source, report) {
  const rules = [];
  /**
   * @param {string} text the block body
   * @param {string | null} media the enclosing media query
   * @returns {void}
   */
  function parseBlock(text, media) {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const prelude = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '{') depth += 1;
        else if (text[j] === '}') depth -= 1;
        j += 1;
      }
      const body = text.slice(open + 1, j - 1);
      if (prelude.startsWith('@')) {
        if (/^@media/i.test(prelude)) parseBlock(body, prelude.replace(/^@media/i, '').trim());
        else report.unappliedAtRules.push({ source, rule: prelude.split(/\s+/)[0] });
      } else {
        const declarations = parseDeclarations(body);
        for (const selector of splitSelectors(prelude)) {
          rules.push({ source, media, selector, declarations, order: rules.length });
        }
      }
      i = j;
    }
  }
  parseBlock(stripCssComments(css), null);
  return rules;
}

/**
 * @param {string | null} media a media query
 * @param {number} width the viewport width being evaluated
 * @param {object} report collects queries that cannot be evaluated
 * @returns {boolean} whether it applies
 */
function mediaApplies(media, width, report) {
  if (media === null) return true;
  const query = media.toLowerCase();
  if (query.includes('forced-colors') || query.includes('prefers-')) {
    report.unevaluatedMedia.add(media);
    return false;
  }
  const max = /\(\s*max-width\s*:\s*(\d+)px\s*\)/.exec(query);
  const min = /\(\s*min-width\s*:\s*(\d+)px\s*\)/.exec(query);
  if (max === null && min === null) {
    report.unevaluatedMedia.add(media);
    return false;
  }
  if (max !== null && width > Number(max[1])) return false;
  if (min !== null && width < Number(min[1])) return false;
  return true;
}

/* ------------------------------------------------------------------ *
 * Selectors
 * ------------------------------------------------------------------ */

/** Pseudo-classes that need a state to be forced before they match. */
const STATE_PSEUDOS = new Set(['focus', 'focus-visible', 'focus-within', 'hover', 'active', 'disabled', 'checked', 'target', 'visited']);
/** Structural pseudo-classes this matcher evaluates. */
const STRUCTURAL_PSEUDOS = new Set(['root', 'empty', 'first-child', 'last-child', 'first-of-type', 'last-of-type', 'only-child']);

const UNIT_RE =
  /(::?[\w-]+)(\(([^()]*(?:\([^()]*\)[^()]*)*)\))?|#([\w-]+)|\.([\w-]+)|\[([^\]]*)\]|([a-zA-Z][\w-]*|\*)/g;

/**
 * @param {string} text one compound selector
 * @returns {object} the parsed compound
 */
function parseCompound(text) {
  const compound = { tag: null, id: null, classes: [], attrs: [], pseudos: [], unsupported: [] };
  UNIT_RE.lastIndex = 0;
  for (let match = UNIT_RE.exec(text); match !== null; match = UNIT_RE.exec(text)) {
    if (match[1] !== undefined) {
      const name = match[1].replace(/^::?/, '').toLowerCase();
      if (match[1].startsWith('::')) compound.unsupported.push(match[1]);
      else compound.pseudos.push({ name, args: match[3] ?? null });
    } else if (match[4] !== undefined) compound.id = match[4];
    else if (match[5] !== undefined) compound.classes.push(match[5]);
    else if (match[6] !== undefined) {
      const attr = /^\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(.*?)\s*)?$/.exec(match[6]);
      if (attr === null) compound.unsupported.push(`[${match[6]}]`);
      else {
        compound.attrs.push({
          name: attr[1].toLowerCase(),
          op: attr[2] ?? null,
          value: (attr[3] ?? '').replace(/^['"]|['"]$/g, ''),
        });
      }
    } else if (match[7] !== undefined) compound.tag = match[7].toLowerCase();
  }
  return compound;
}

/**
 * Split a complex selector into compounds and combinators, respecting
 * parentheses — `:is(button, input)` holds a space that is not a descendant
 * combinator.
 *
 * @param {string} selector a complex selector
 * @returns {string[]} compounds and combinator tokens, in order
 */
function splitCompounds(selector) {
  const parts = [];
  let depth = 0;
  let current = '';
  const push = () => {
    if (current.trim() !== '') parts.push(current.trim());
    current = '';
  };
  for (const char of selector) {
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    if (depth === 0 && /\s/.test(char)) {
      push();
      continue;
    }
    if (depth === 0 && (char === '>' || char === '+' || char === '~')) {
      push();
      parts.push(char);
      continue;
    }
    current += char;
  }
  push();
  return parts;
}

/**
 * @param {string} selector a complex selector
 * @returns {{units: object[], unsupported: string[]}} compounds and combinators
 */
function parseSelector(selector) {
  const units = [];
  const unsupported = [];
  const parts = splitCompounds(selector);
  let combinator = ' ';
  for (const part of parts) {
    if (part === '>' || part === '+' || part === '~') {
      combinator = part;
      continue;
    }
    const compound = parseCompound(part);
    unsupported.push(...compound.unsupported);
    units.push({ combinator, compound });
    combinator = ' ';
  }
  return { units, unsupported };
}

/**
 * @param {string} selector a complex selector
 * @returns {number[]} `[ids, classes, types]`
 */
function specificity(selector) {
  const { units } = parseSelector(selector);
  const score = [0, 0, 0];
  for (const unit of units) {
    const { compound } = unit;
    if (compound.id !== null) score[0] += 1;
    score[1] += compound.classes.length + compound.attrs.length;
    for (const pseudo of compound.pseudos) {
      if (pseudo.name === 'is' || pseudo.name === 'not' || pseudo.name === 'where') {
        if (pseudo.name === 'where') continue;
        const inner = splitSelectors(pseudo.args ?? '').map(specificity);
        const best = inner.reduce((a, b) => (compareSpecificity(a, b) >= 0 ? a : b), [0, 0, 0]);
        score[0] += best[0];
        score[1] += best[1];
        score[2] += best[2];
      } else score[1] += 1;
    }
    if (compound.tag !== null && compound.tag !== '*') score[2] += 1;
  }
  return score;
}

/** @param {number[]} a one @param {number[]} b another @returns {number} -1/0/1 */
function compareSpecificity(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/**
 * @param {object} node the element
 * @param {object} compound a parsed compound selector
 * @param {Set<string>} states forced state tokens for this node
 * @returns {boolean} whether it matches
 */
function matchCompound(node, compound, states) {
  if (node.tag === '#root') return false;
  if (compound.tag !== null && compound.tag !== '*' && compound.tag !== node.tag) return false;
  if (compound.id !== null && node.attrs.id !== compound.id) return false;
  const classes = classesOf(node);
  for (const name of compound.classes) if (!classes.includes(name)) return false;
  for (const attr of compound.attrs) {
    const forced = states.has(`attr:${attr.name}=${attr.value}`);
    const actual = node.attrs[attr.name];
    if (attr.op === null) {
      if (actual === undefined && !states.has(`attr:${attr.name}`)) return false;
    } else if (attr.op === '=') {
      if (actual !== attr.value && !forced) return false;
    } else if (attr.op === '*=') {
      if (typeof actual !== 'string' || !actual.includes(attr.value)) return false;
    } else if (attr.op === '^=') {
      if (typeof actual !== 'string' || !actual.startsWith(attr.value)) return false;
    } else if (attr.op === '$=') {
      if (typeof actual !== 'string' || !actual.endsWith(attr.value)) return false;
    } else return false;
  }
  for (const pseudo of compound.pseudos) {
    if (pseudo.name === 'is' || pseudo.name === 'where') {
      const any = splitSelectors(pseudo.args ?? '').some((inner) =>
        matchCompound(node, parseCompound(inner), states),
      );
      if (!any) return false;
    } else if (pseudo.name === 'not') {
      const any = splitSelectors(pseudo.args ?? '').some((inner) =>
        matchCompound(node, parseCompound(inner), states),
      );
      if (any) return false;
    } else if (STATE_PSEUDOS.has(pseudo.name)) {
      if (!states.has(`pseudo:${pseudo.name}`)) return false;
    } else if (STRUCTURAL_PSEUDOS.has(pseudo.name)) {
      if (!matchStructural(node, pseudo.name)) return false;
    } else return false;
  }
  return true;
}

/**
 * @param {object} node the element
 * @param {string} name the structural pseudo-class
 * @returns {boolean} whether it holds
 */
function matchStructural(node, name) {
  const siblings = node.parent ? node.parent.children : [node];
  const sameType = siblings.filter((sibling) => sibling.tag === node.tag);
  switch (name) {
    case 'root':
      return node.tag === 'html';
    case 'empty':
      return node.children.length === 0 && node.text.trim() === '';
    case 'first-child':
      return siblings[0] === node;
    case 'last-child':
      return siblings[siblings.length - 1] === node;
    case 'first-of-type':
      return sameType[0] === node;
    case 'last-of-type':
      return sameType[sameType.length - 1] === node;
    case 'only-child':
      return siblings.length === 1;
    default:
      return false;
  }
}

/**
 * @param {object} node the element
 * @param {object} compiled a compiled selector
 * @param {Map<object, Set<string>>} forced forced states, by node
 * @returns {boolean} whether the element matches
 */
function matchSelector(node, compiled, forced) {
  const { units } = compiled;
  if (units.length === 0) return false;
  const statesFor = (element) => forced.get(element) ?? EMPTY_STATES;

  /**
   * @param {number} unitIndex which compound is being matched
   * @param {object} element the candidate element
   * @returns {boolean} whether the tail matches
   */
  function matchFrom(unitIndex, element) {
    if (unitIndex < 0) return true;
    const unit = units[unitIndex];
    if (!matchCompound(element, unit.compound, statesFor(element))) return false;
    if (unitIndex === 0) return true;
    const next = units[unitIndex];
    if (next.combinator === ' ') {
      let ancestor = element.parent;
      while (ancestor && ancestor.tag !== '#root') {
        if (matchFrom(unitIndex - 1, ancestor)) return true;
        ancestor = ancestor.parent;
      }
      return false;
    }
    if (next.combinator === '>') {
      const parent = element.parent;
      return parent !== null && parent.tag !== '#root' && matchFrom(unitIndex - 1, parent);
    }
    if (next.combinator === '+' || next.combinator === '~') {
      const siblings = element.parent ? element.parent.children : [];
      const position = siblings.indexOf(element);
      if (next.combinator === '+') {
        return position > 0 && matchFrom(unitIndex - 1, siblings[position - 1]);
      }
      for (let i = position - 1; i >= 0; i -= 1) {
        if (matchFrom(unitIndex - 1, siblings[i])) return true;
      }
      return false;
    }
    return false;
  }

  return matchFrom(units.length - 1, node);
}

const EMPTY_STATES = new Set();

/* ------------------------------------------------------------------ *
 * Computed style
 * ------------------------------------------------------------------ */

/** Properties read off the cascade. */
const TRACKED = Object.freeze([
  'color',
  'background',
  'background-color',
  'font-size',
  'font-weight',
  'font',
  'border',
  'border-color',
  'border-left',
  'border-bottom',
  'outline',
  'opacity',
  'width',
  'height',
  'padding',
  'margin-bottom',
  'display',
]);

/**
 * @param {string} value a declaration value
 * @param {Map<string, string>} vars custom properties in scope
 * @param {number} [depth] recursion guard
 * @returns {string} the value with `var()` resolved
 */
function resolveVars(value, vars, depth = 0) {
  if (depth > 8 || !value.includes('var(')) return value;
  const replaced = value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (whole, name, fallback) => {
    if (vars.has(name)) return vars.get(name);
    return fallback ?? whole;
  });
  return replaced === value ? value : resolveVars(replaced, vars, depth + 1);
}

/** @param {string} value a CSS length @returns {number | null} pixels */
function pxOf(value) {
  const match = /^(-?[\d.]+)px$/.exec(String(value).trim());
  return match === null ? null : Number.parseFloat(match[1]);
}

/**
 * Pull the colour out of a shorthand like `2px solid #1a4fd6` or `var(--pad)`.
 *
 * @param {string} value the shorthand
 * @returns {object | null} the colour
 */
function colourIn(value) {
  const tokens = String(value).match(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}|[a-zA-Z][\w-]*/g) ?? [];
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const colour = parseColour(tokens[i]);
    if (colour !== null) return colour;
  }
  return null;
}

/**
 * Resolve every element's colour, background, size and weight.
 *
 * @param {object} root the tree root
 * @param {object[]} rules parsed rules
 * @param {object} options `{ width, forced, report }`
 * @returns {Map<object, object>} node -> computed style
 */
function computeStyles(root, rules, options) {
  const { width, forced = new Map(), report } = options;
  const active = rules.filter((rule) => mediaApplies(rule.media, width, report));
  const compiled = active.map((rule) => ({
    rule,
    compiled: parseSelector(rule.selector),
    specificity: specificity(rule.selector),
  }));
  for (const entry of compiled) {
    for (const token of entry.compiled.unsupported) report.unsupportedSelectors.add(token);
  }

  const styles = new Map();

  /**
   * @param {object} node the element
   * @param {object | null} inherited the parent's computed style
   * @returns {void}
   */
  function visit(node, inherited) {
    const matched = [];
    for (const entry of compiled) {
      if (matchSelector(node, entry.compiled, forced)) matched.push(entry);
    }
    matched.sort((a, b) => {
      const order = compareSpecificity(a.specificity, b.specificity);
      return order !== 0 ? order : a.rule.order - b.rule.order;
    });

    const declarations = new Map();
    const vars = new Map(inherited?.vars ?? []);
    for (const entry of matched) {
      for (const [property, value] of entry.rule.declarations) {
        if (property.startsWith('--')) vars.set(property, value);
        else if (TRACKED.includes(property)) declarations.set(property, value);
      }
    }
    // The inline `style` attribute wins over the sheets.
    if (typeof node.attrs.style === 'string' && node.attrs.style !== '') {
      for (const [property, value] of parseDeclarations(node.attrs.style)) {
        if (TRACKED.includes(property)) declarations.set(property, value);
      }
    }
    for (const [property, value] of Object.entries(node.style ?? {})) {
      const dashed = property.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      if (TRACKED.includes(dashed)) declarations.set(dashed, String(value));
    }
    const get = (property) => {
      const raw = declarations.get(property);
      return raw === undefined ? null : resolveVars(raw, vars);
    };

    const style = {
      node,
      vars,
      matchedRules: matched.map((entry) => entry.rule),
      colour: inherited?.colour ?? parseColour('#000000'),
      ownBackground: null,
      fontSize: inherited?.fontSize ?? 16,
      fontWeight: inherited?.fontWeight ?? 400,
      opacity: 1,
      declarations,
      get,
    };

    const fontShorthand = get('font');
    if (fontShorthand !== null && fontShorthand.trim() === 'inherit') {
      style.fontSize = inherited?.fontSize ?? 16;
      style.fontWeight = inherited?.fontWeight ?? 400;
    }

    const colour = get('color');
    if (colour !== null) {
      const parsed = colour.trim() === 'inherit' ? style.colour : parseColour(colour);
      if (parsed !== null) style.colour = parsed;
      else if (SYSTEM_COLOURS.has(colour.trim().toLowerCase())) style.systemColour = colour.trim();
    }
    // SVG presentation attribute: `fill` paints text.
    if (typeof node.attrs.fill === 'string') {
      const filled = parseColour(node.attrs.fill);
      if (filled !== null) style.colour = filled;
    }

    const background = get('background-color') ?? get('background');
    if (background !== null) {
      const parsed = colourIn(background);
      if (parsed !== null) style.ownBackground = parsed;
    }

    const size = get('font-size') ?? (typeof node.attrs['font-size'] === 'string' ? `${node.attrs['font-size']}px` : null);
    if (size !== null) {
      const px = pxOf(size);
      if (px !== null) style.fontSize = px;
    }
    const weight = get('font-weight');
    if (weight !== null) {
      const numeric = Number.parseInt(weight, 10);
      if (Number.isFinite(numeric)) style.fontWeight = numeric;
      else if (weight.trim() === 'bold') style.fontWeight = 700;
      else if (weight.trim() === 'normal') style.fontWeight = 400;
    }
    if (['b', 'strong', 'th', 'h1', 'h2', 'h3', 'h4', 'legend'].includes(node.tag) && get('font-weight') === null) {
      style.fontWeight = Math.max(style.fontWeight, 700);
    }

    const opacity = get('opacity');
    if (opacity !== null) {
      const numeric = Number.parseFloat(opacity);
      if (Number.isFinite(numeric)) style.opacity = numeric;
    }

    styles.set(node, style);
    for (const child of node.children) visit(child, style);
  }

  for (const child of root.children) visit(child, null);
  return styles;
}

/**
 * The opaque colour behind an element, composited down the ancestor chain.
 *
 * @param {object} node the element
 * @param {Map<object, object>} styles computed styles
 * @returns {object} an opaque colour
 */
function backgroundBehind(node, styles) {
  const layers = [];
  let current = node.parent;
  while (current && current.tag !== '#root') {
    const own = styles.get(current)?.ownBackground ?? null;
    if (own !== null && own.a > 0) {
      layers.push(own);
      if (own.a >= 1) break;
    }
    current = current.parent;
  }
  let result = { r: 255, g: 255, b: 255, a: 1 };
  for (let i = layers.length - 1; i >= 0; i -= 1) result = composite(layers[i], result);
  return result;
}

/**
 * The opaque colour an element's own text sits on.
 *
 * @param {object} node the element
 * @param {Map<object, object>} styles computed styles
 * @returns {object} an opaque colour
 */
function surfaceOf(node, styles) {
  const own = styles.get(node)?.ownBackground ?? null;
  const behind = backgroundBehind(node, styles);
  if (own === null || own.a <= 0) return behind;
  return own.a >= 1 ? own : composite(own, behind);
}

/* ------------------------------------------------------------------ *
 * SVG figure text: which painted shape is behind a label
 * ------------------------------------------------------------------ */

/**
 * @param {object} textNode an svg `<text>`
 * @param {object} svg the owning `<svg>`
 * @returns {{colour: object, from: string} | null} the local background
 */
function svgBackgroundFor(textNode, svg) {
  const x = Number.parseFloat(textNode.attrs.x ?? '');
  const y = Number.parseFloat(textNode.attrs.y ?? '');
  let canvas = null;
  let innermost = null;
  for (const node of walk(svg)) {
    if (node.tag !== 'rect') continue;
    const fill = parseColour(node.attrs.fill ?? '');
    if (fill === null) continue;
    const rectX = Number.parseFloat(node.attrs.x ?? '0');
    const rectY = Number.parseFloat(node.attrs.y ?? '0');
    const rectW = Number.parseFloat(node.attrs.width ?? '0');
    const rectH = Number.parseFloat(node.attrs.height ?? '0');
    if (canvas === null && rectX === 0 && rectY === 0) canvas = { colour: fill, from: 'svg canvas' };
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    // A text baseline sits above its anchor point, so treat the glyph box as
    // the 0.8em above the baseline.
    const size = Number.parseFloat(textNode.attrs['font-size'] ?? '14') || 14;
    const top = y - size * 0.8;
    const inside = x >= rectX && x <= rectX + rectW && top >= rectY && y <= rectY + rectH;
    if (inside && (rectX !== 0 || rectY !== 0)) {
      innermost = { colour: fill, from: `rect ${rectX},${rectY} ${rectW}x${rectH}` };
    }
  }
  return innermost ?? canvas;
}

/* ------------------------------------------------------------------ *
 * The page under audit
 * ------------------------------------------------------------------ */

/** @returns {object} a document shim the study's own modules can build into */
function createShimDocument() {
  return {
    nodeType: 9,
    createElement: (tag) => createNode(tag),
    createElementNS: (namespace, tag) => createNode(tag),
    getElementById: () => null,
    body: null,
  };
}

/**
 * Build the tree the checks run over: the parsed page, with the real RTLX
 * form, the real SUS form and a real guide layer mounted into it.
 *
 * @param {object} report collects notes
 * @returns {object} `{ root, rules, generated }`
 */
function buildPage(report) {
  const html = readRepo('src/testbed/index.html');
  const { root, styles } = parseHtml(html);

  const rules = [
    ...parseCss(readRepo('src/testbed/testbed.css'), 'testbed.css', report),
    ...parseCss(readRepo('src/testbed/guide.css'), 'guide.css', report),
    ...styles.flatMap((text, index) => parseCss(text, `index.html <style>#${index + 1}`, report)),
  ].map((rule, order) => ({ ...rule, order }));

  const byId = new Map();
  for (const node of walk(root)) {
    if (typeof node.attrs.id === 'string' && node.attrs.id !== '') {
      if (!byId.has(node.attrs.id)) byId.set(node.attrs.id, node);
    }
  }

  const generated = [];
  const doc = createShimDocument();

  // The two questionnaires, built by `questionnaires.js` into the page's own
  // mount — the markup the participant actually gets (FR-18, NFR-05).
  const mount = byId.get('questionnaire-mount');
  if (mount) {
    mount.origin = 'questionnaires.js';
    for (const instrument of [INSTRUMENT_RTLX, INSTRUMENT_SUS]) {
      const holder = createNode('div');
      holder.origin = `questionnaires.js (${instrument})`;
      holder.setAttribute('data-audit-mount', instrument);
      mount.appendChild(holder);
      holder.origin = `questionnaires.js (${instrument})`;
      renderQuestionnaire({
        document: doc,
        mount: holder,
        instrument,
        condition: instrument === INSTRUMENT_RTLX ? 'B' : null,
        idPrefix: instrument.toLowerCase(),
      });
      for (const node of walk(holder)) node.origin = `questionnaires.js (${instrument})`;
      generated.push({ what: `${instrument} form`, root: holder });
    }
  } else report.notes.push('questionnaire mount #questionnaire-mount not found in index.html');

  // A real guide layer, blooming at a page-context stroke origin (FR-11).
  const bodyNode = [...walk(root)].find((node) => node.tag === 'body');
  if (bodyNode) {
    let pending = null;
    const guide = createGuideRenderer({
      doc,
      layerParent: bodyNode,
      win: { innerWidth: 1440, innerHeight: 900 },
      setTimer: (fn) => {
        pending = fn;
        return 1;
      },
      clearTimer: () => {
        pending = null;
      },
      now: (() => {
        let clock = 0;
        return () => (clock += 10);
      })(),
    });
    guide.beginStroke({ context: 'page', origin: { x: 600, y: 420 }, guideAllowed: true });
    guide.sample({ x: 600, y: 423 });
    for (let i = 0; i < 40 && pending !== null && !guide.isVisible(); i += 1) {
      const fire = pending;
      pending = null;
      fire();
    }
    const layer = guide.getLayer?.() ?? null;
    if (layer !== null) {
      for (const node of walk(layer)) node.origin = 'guide.js';
      generated.push({ what: 'guide layer (page context, empty prefix)', root: layer });
    } else report.notes.push('guide layer did not bloom in the shim — guide pairs not measured');
  }

  return { root, rules, generated };
}

/* ------------------------------------------------------------------ *
 * Findings
 * ------------------------------------------------------------------ */

/** @returns {object} an empty finding collector */
function createReport() {
  return {
    contrast: [],
    focus: [],
    keyboard: [],
    names: [],
    structure: [],
    targets: [],
    liveRegions: [],
    notes: [],
    unsupportedSelectors: new Set(),
    unevaluatedMedia: new Set(),
    unappliedAtRules: [],
    counts: { pass: 0, fail: 0, warn: 0, info: 0 },
  };
}

/**
 * @param {object} report the collector
 * @param {string} bucket which list
 * @param {object} finding the row
 * @returns {void}
 */
function add(report, bucket, finding) {
  report[bucket].push(finding);
  const verdict = finding.verdict ?? 'INFO';
  if (verdict === 'PASS') report.counts.pass += 1;
  else if (verdict === 'FAIL') report.counts.fail += 1;
  else if (verdict === 'WARN') report.counts.warn += 1;
  else report.counts.info += 1;
}

/* ------------------------------------------------------------------ *
 * 1 — contrast
 * ------------------------------------------------------------------ */

/** @param {object} node an element @returns {boolean} whether it carries visible text */
function carriesText(node) {
  if (node.tag === 'script' || node.tag === 'style' || node.tag === 'title') return false;
  return node.text.trim() !== '';
}

/** @param {object} node an element @returns {boolean} whether it or an ancestor is hidden */
function isHidden(node) {
  let current = node;
  while (current && current.tag !== '#root') {
    if (current.attrs.hidden !== undefined) return true;
    if (current.attrs['aria-hidden'] === 'true') return true;
    current = current.parent;
  }
  return false;
}

/**
 * @param {number} fontSize px
 * @param {number} weight numeric weight
 * @returns {number} the AA threshold for this text
 */
function textThreshold(fontSize, weight) {
  if (fontSize >= LARGE_PX) return AA_LARGE;
  if (weight >= 700 && fontSize >= LARGE_BOLD_PX) return AA_LARGE;
  return AA_TEXT;
}

/**
 * Measure every text pair in a tree under one viewport and one state set.
 *
 * @param {object} options `{ root, rules, width, forced, label, report, pairs }`
 * @returns {void}
 */
function measureTextPairs(options) {
  const { root, rules, width, forced, label, report, pairs } = options;
  const styles = computeStyles(root, rules, { width, forced, report });

  for (const node of walk(root)) {
    const style = styles.get(node);
    if (style === undefined) continue;

    if (node.tag === 'text') {
      const svg = (() => {
        let current = node.parent;
        while (current && current.tag !== 'svg') current = current.parent;
        return current;
      })();
      if (!svg) continue;
      const background = svgBackgroundFor(node, svg);
      if (background === null) continue;
      const size = Number.parseFloat(node.attrs['font-size'] ?? '') || style.fontSize;
      record({
        pairs,
        node,
        key: `${formatColour(style.colour)}|${formatColour(background.colour)}|${size}|400|text`,
        where: `${describe(svg)} <text>"${node.text.trim().slice(0, 24)}"`,
        origin: 'index.html (SVG figure)',
        viewport: label,
        kind: 'svg text',
        foreground: style.colour,
        background: background.colour,
        backgroundFrom: background.from,
        fontSize: size,
        weight: 400,
        threshold: textThreshold(size, 400),
      });
      continue;
    }
    if (!carriesText(node)) continue;
    if (node.tag === 'svg' || node.tag === 'g') continue;

    const background = surfaceOf(node, styles);
    const foreground =
      style.opacity < 1 ? composite({ ...style.colour, a: style.opacity }, background) : style.colour;
    record({
      pairs,
      node,
      key: `${formatColour(foreground)}|${formatColour(background)}|${style.fontSize}|${style.fontWeight}|text`,
      where: describe(node),
      origin: node.origin,
      viewport: label,
      kind: isHidden(node) ? 'text (hidden until shown)' : 'text',
      foreground,
      background,
      backgroundFrom: null,
      fontSize: style.fontSize,
      weight: style.fontWeight,
      threshold: textThreshold(style.fontSize, style.fontWeight),
    });
  }

  // Non-text: borders and focus outlines against what they sit on (1.4.11).
  for (const node of walk(root)) {
    const style = styles.get(node);
    if (style === undefined) continue;
    const behind = backgroundBehind(node, styles);
    const forcedStates = forced.get(node) ?? EMPTY_STATES;
    const inactive =
      node.attrs.disabled !== undefined ||
      forcedStates.has('attr:disabled') ||
      forcedStates.has('pseudo:disabled');

    // One effective border colour per side: `border-color` beats the colour in
    // the `border` shorthand, and a side shorthand beats both for that side.
    const borderColours = new Map();
    const shorthand = colourIn(style.get('border') ?? '');
    const explicit = colourIn(style.get('border-color') ?? '');
    const base = explicit ?? shorthand;
    if (base !== null) borderColours.set('border', base);
    for (const side of ['border-left', 'border-bottom']) {
      const declared = style.get(side);
      if (declared === null) continue;
      const colour = colourIn(declared);
      if (colour !== null) borderColours.set(side, colour);
    }

    for (const [side, colour] of borderColours) {
      const fill = surfaceOf(node, styles);
      const painted = style.opacity < 1 ? composite({ ...colour, a: style.opacity }, behind) : colour;
      // A boundary is perceivable if either the border or the component's own
      // fill separates it from what is outside it.
      const edge = Math.max(contrastRatio(painted, behind), contrastRatio(fill, behind));
      // 1.4.11 covers the boundary that *identifies a control*. A link is
      // identified by its colour and underline (1.4.1), not by a box, so only
      // form controls are held to the 3:1 edge here.
      const interactive = INTERACTIVE_TAGS.has(node.tag);
      record({
        pairs,
        node,
        key: `${formatColour(painted)}|${formatColour(fill)}|${formatColour(behind)}|${side}|${interactive}|${inactive}`,
        where: `${describe(node)} { ${side} }`,
        origin: node.origin,
        viewport: label,
        kind: inactive
          ? 'boundary (disabled — exempt)'
          : interactive
            ? 'component boundary'
            : 'decorative rule',
        foreground: painted,
        background: behind,
        overrideRatio: edge,
        backgroundFrom:
          edge > contrastRatio(painted, behind) ? 'boundary carried by the fill, not the border' : null,
        fontSize: null,
        weight: null,
        threshold: AA_NON_TEXT,
        exempt: inactive || !interactive,
      });
    }

    const outline = style.get('outline');
    const outlineColour = outline === null ? null : colourIn(outline);
    if (outlineColour !== null && !/^none|^0\b/.test(outline.trim())) {
      record({
        pairs,
        node,
        key: `${formatColour(outlineColour)}|${formatColour(behind)}|outline`,
        where: `${describe(node)} { outline }`,
        origin: node.origin,
        viewport: label,
        kind: 'focus ring',
        foreground: outlineColour,
        background: behind,
        backgroundFrom: 'the surface the 2 px offset puts the ring on',
        fontSize: null,
        weight: null,
        threshold: AA_NON_TEXT,
      });
    }
    // Painted guide arms (LOFI §2.2): a bar, not text.
    const classes = classesOf(node);
    if (classes.includes('prism-guide__stem') || classes.includes('prism-guide__trail-segment')) {
      const own = style.ownBackground;
      if (own !== null) {
        const against = backgroundBehind(node, styles);
        const painted = style.opacity < 1 ? composite({ ...own, a: style.opacity }, against) : own;
        record({
          pairs,
          node,
          key: `${formatColour(painted)}|${formatColour(against)}|guide-arm`,
          where: `${describe(node)} { background }`,
          origin: node.origin,
          viewport: label,
          kind: 'guide arm',
          foreground: painted,
          background: against,
          backgroundFrom: null,
          fontSize: null,
          weight: null,
          threshold: AA_NON_TEXT,
        });
      }
    }
  }
}

/**
 * The guide is painted over whatever the participant pressed on. Its arms and
 * plate edge are therefore measured against every distinct opaque fill the
 * content box declares, not only against the page background (LOFI §2.2 rule 5
 * makes the plate opaque for exactly this reason; the arms are not).
 *
 * @param {object} options `{ root, rules, report, pairs }`
 * @returns {void}
 */
function measureGuideOverContent(options) {
  const { root, rules, report, pairs } = options;
  const styles = computeStyles(root, rules, { width: 1440, forced: new Map(), report });
  const content = [...walk(root)].find((node) => node.attrs.id === 'testbed-content');
  if (content === undefined) return;

  /** @type {Map<string, {colour: object, where: string}>} */
  const fills = new Map();
  for (const node of walk(content)) {
    const own = styles.get(node)?.ownBackground ?? null;
    if (own !== null && own.a >= 1) {
      fills.set(formatColour(own), { colour: own, where: `${describe(node)} background` });
    }
    const fill = parseColour(node.attrs.fill ?? '');
    if (fill !== null && fill.a >= 1 && node.tag !== 'text') {
      fills.set(formatColour(fill), { colour: fill, where: `<${node.tag} fill> in ${describe(node.parent ?? node)}` });
    }
  }

  const guideParts = [];
  for (const node of walk(root)) {
    const classes = classesOf(node);
    const style = styles.get(node);
    if (style === undefined) continue;
    if (classes.includes('prism-guide__stem') && style.ownBackground !== null) {
      guideParts.push({ what: 'guide arm', colour: style.ownBackground, opacity: style.opacity });
    }
    if (classes.includes('prism-guide__trail-segment') && style.ownBackground !== null) {
      guideParts.push({ what: 'guide trail', colour: style.ownBackground, opacity: style.opacity });
    }
    if (classes.includes('prism-guide__plate')) {
      const border = colourIn(style.get('border') ?? '');
      if (border !== null) guideParts.push({ what: 'guide plate edge', colour: border, opacity: 1 });
    }
  }

  const seen = new Set();
  for (const part of guideParts) {
    if (seen.has(part.what)) continue;
    seen.add(part.what);
    for (const [, fill] of fills) {
      const painted = part.opacity < 1 ? composite({ ...part.colour, a: part.opacity }, fill.colour) : part.colour;
      record({
        pairs,
        key: `${formatColour(painted)}|${formatColour(fill.colour)}|${part.what}`,
        where: `${part.what} over ${fill.where}`,
        origin: 'guide.js over index.html',
        viewport: 'desktop 1440px',
        kind: `${part.what} over content`,
        foreground: painted,
        background: fill.colour,
        backgroundFrom: 'a fill the stroke origin can land on',
        fontSize: null,
        weight: null,
        threshold: AA_NON_TEXT,
        exempt: true,
      });
    }
  }
}

/**
 * Record one measured pair, grouping identical ones.
 *
 * @param {object} row the pair
 * @returns {void}
 */
function record(row) {
  const { pairs, key } = row;
  const ratio = row.overrideRatio ?? contrastRatio(row.foreground, row.background);
  const existing = pairs.get(key);
  if (existing !== undefined) {
    if (row.node !== undefined) existing.elements.add(row.node);
    if (existing.examples.length < 3 && !existing.examples.includes(row.where)) {
      existing.examples.push(row.where);
    }
    existing.viewports.add(row.viewport);
    existing.origins.add(row.origin);
    return;
  }
  pairs.set(key, {
    kind: row.kind,
    foreground: formatColour(row.foreground),
    background: formatColour(row.background),
    backgroundFrom: row.backgroundFrom,
    fontSize: row.fontSize,
    weight: row.weight,
    ratio,
    threshold: row.threshold,
    pass: ratio + 5e-3 >= row.threshold,
    exempt: row.exempt === true,
    elements: new Set(row.node === undefined ? [] : [row.node]),
    examples: [row.where],
    viewports: new Set([row.viewport]),
    origins: new Set([row.origin]),
  });
}

/**
 * Discover the state variants the CSS itself declares, so error, disabled and
 * focused palettes are measured rather than assumed.
 *
 * @param {object[]} rules parsed rules
 * @param {object} root the tree
 * @returns {object[]} `{ label, forced }`
 */
function discoverStateVariants(rules, root) {
  const variants = [];
  const seen = new Set();
  for (const rule of rules) {
    const compiled = parseSelector(rule.selector);
    const last = compiled.units[compiled.units.length - 1];
    if (last === undefined) continue;
    const tokens = [];
    for (const attr of last.compound.attrs) {
      if (attr.op === '=' && attr.name.startsWith('data-')) tokens.push(`attr:${attr.name}=${attr.value}`);
      else if (attr.op === null && (attr.name === 'disabled' || attr.name === 'hidden')) {
        tokens.push(`attr:${attr.name}`);
      }
    }
    for (const pseudo of last.compound.pseudos) {
      if (STATE_PSEUDOS.has(pseudo.name)) tokens.push(`pseudo:${pseudo.name}`);
    }
    if (tokens.length === 0) continue;
    const label = `${rule.selector}`;
    if (seen.has(label)) continue;
    seen.add(label);

    const forced = new Map();
    for (const node of walk(root)) {
      const candidate = new Map([[node, new Set(tokens)]]);
      if (matchSelector(node, compiled, candidate)) forced.set(node, new Set(tokens));
    }
    if (forced.size > 0) variants.push({ label, forced });
  }
  return variants;
}

/* ------------------------------------------------------------------ *
 * 2 — keyboard and focus
 * ------------------------------------------------------------------ */

const FOCUSABLE_TAGS = new Set(['a', 'button', 'input', 'select', 'textarea', 'summary']);
/** Tags whose visible boundary 1.4.11 requires to be perceivable. */
const INTERACTIVE_TAGS = new Set(['button', 'input', 'select', 'textarea']);

/** Which surface an element belongs to, for grouping the focus table. */
const REGIONS = Object.freeze({
  'experimenter-panel': 'experimenter panel',
  'consent-gate': 'consent gate',
  'questionnaire-gate': 'questionnaire',
  'testbed-content': 'article content',
});

/** @param {object} node an element @returns {string} its surface */
function regionOf(node) {
  let current = node;
  while (current && current.tag !== '#root') {
    const region = REGIONS[current.attrs.id ?? ''];
    if (region !== undefined) return region;
    current = current.parent;
  }
  return 'page chrome';
}

/** @param {object} node an element @returns {boolean} whether it is focusable */
function isFocusable(node) {
  if (node.attrs.tabindex !== undefined) return Number.parseInt(node.attrs.tabindex, 10) >= 0;
  if (!FOCUSABLE_TAGS.has(node.tag)) return false;
  if (node.tag === 'a' && node.attrs.href === undefined) return false;
  if (node.tag === 'input' && node.attrs.type === 'hidden') return false;
  return true;
}

/**
 * The accessible name, as far as source alone can decide it.
 *
 * @param {object} node an element
 * @param {Map<string, object>} byId id -> element
 * @returns {{name: string, from: string} | null} the name
 */
function accessibleName(node, byId, labels = new Map()) {
  if (typeof node.attrs['aria-label'] === 'string' && node.attrs['aria-label'].trim() !== '') {
    return { name: node.attrs['aria-label'].trim(), from: 'aria-label' };
  }
  const labelledBy = node.attrs['aria-labelledby'];
  if (typeof labelledBy === 'string') {
    const parts = labelledBy
      .split(/\s+/)
      .map((id) => byId.get(id))
      .filter((target) => target !== undefined)
      .map((target) => target.textContent.trim());
    if (parts.length > 0 && parts.join(' ').trim() !== '') {
      return { name: parts.join(' ').trim(), from: 'aria-labelledby' };
    }
  }
  const label = node.attrs.id === undefined ? undefined : labels.get(node.attrs.id);
  if (label !== undefined && label.textContent.trim() !== '') {
    return { name: label.textContent.trim(), from: '<label for>' };
  }
  // A wrapping <label> names the control it contains.
  let ancestor = node.parent;
  while (ancestor && ancestor.tag !== '#root') {
    if (ancestor.tag === 'label' && ancestor.textContent.trim() !== '') {
      return { name: ancestor.textContent.trim(), from: '<label> wrapper' };
    }
    ancestor = ancestor.parent;
  }
  // Content names a button or a link, never a text field or a select.
  const namedByContent = !['input', 'select', 'textarea'].includes(node.tag);
  const own = node.textContent.trim();
  if (namedByContent && own !== '') return { name: own, from: 'content' };
  if (typeof node.attrs.title === 'string' && node.attrs.title.trim() !== '') {
    return { name: node.attrs.title.trim(), from: 'title' };
  }
  if (
    node.tag === 'input' &&
    ['button', 'submit', 'reset'].includes(node.attrs.type ?? '') &&
    typeof node.attrs.value === 'string' &&
    node.attrs.value !== ''
  ) {
    return { name: node.attrs.value, from: 'value' };
  }
  return null;
}

/**
 * Every `<label for>` in the tree, including generated ones.
 *
 * @param {object} root the tree
 * @returns {Map<string, object>} target id -> label
 */
function collectLabels(root) {
  const labels = new Map();
  for (const node of walk(root)) {
    if (node.tag !== 'label') continue;
    const target = node.attrs.for;
    if (typeof target === 'string' && target !== '') labels.set(target, node);
  }
  return labels;
}

/* ------------------------------------------------------------------ *
 * The run
 * ------------------------------------------------------------------ */

/** @returns {object} the whole audit */
function runAudit() {
  const report = createReport();
  const { root, rules, generated } = buildPage(report);

  const allNodes = [...walk(root)];
  const byId = new Map();
  const duplicateIds = new Map();
  for (const node of allNodes) {
    const id = node.attrs.id;
    if (typeof id !== 'string' || id === '') continue;
    if (byId.has(id)) duplicateIds.set(id, (duplicateIds.get(id) ?? 1) + 1);
    else byId.set(id, node);
  }
  const labels = collectLabels(root);

  /* -------------------------------------------------- 1. contrast ---- */

  const pairs = new Map();
  const variants = discoverStateVariants(rules, root);
  for (const viewport of VIEWPORTS) {
    measureTextPairs({
      root,
      rules,
      width: viewport.width,
      forced: new Map(),
      label: viewport.name,
      report,
      pairs,
    });
    for (const variant of variants) {
      measureTextPairs({
        root,
        rules,
        width: viewport.width,
        forced: variant.forced,
        label: `${viewport.name} · ${variant.label}`,
        report,
        pairs,
      });
    }
  }

  measureGuideOverContent({ root, rules, report, pairs });

  for (const pair of [...pairs.values()].sort((a, b) => a.ratio - b.ratio)) {
    add(report, 'contrast', {
      verdict: pair.pass ? 'PASS' : pair.exempt ? 'WARN' : 'FAIL',
      kind: pair.kind,
      foreground: pair.foreground,
      background: pair.background,
      backgroundFrom: pair.backgroundFrom,
      fontSize: pair.fontSize,
      weight: pair.weight,
      ratio: pair.ratio,
      ratioText: formatRatio(pair.ratio),
      threshold: pair.threshold,
      elements: Math.max(pair.elements.size, 1),
      examples: pair.examples,
      origins: [...pair.origins].sort(),
    });
  }

  /* -------------------------------------- 2. keyboard and focus ------ */

  const focusRules = rules.filter((rule) => /:focus(-visible)?\b/.test(rule.selector));
  const focusable = allNodes.filter(isFocusable);

  for (const node of focusable) {
    const forced = new Map([[node, new Set(['pseudo:focus-visible', 'pseudo:focus'])]]);
    const matching = focusRules.filter((rule) => {
      const compiled = parseSelector(rule.selector);
      if (!matchSelector(node, compiled, forced)) return false;
      const outline = rule.declarations.get('outline');
      return outline !== undefined && !/^none|^0\b/.test(outline.trim());
    });
    const suppressing = rules.filter((rule) => {
      const compiled = parseSelector(rule.selector);
      if (!matchSelector(node, compiled, forced)) return false;
      const outline = rule.declarations.get('outline');
      return outline !== undefined && /^none|^0\b/.test(outline.trim());
    });
    const tabindex = node.attrs.tabindex;
    add(report, 'focus', {
      verdict: suppressing.length > 0 ? 'FAIL' : matching.length > 0 ? 'PASS' : 'WARN',
      control: describe(node),
      label: node.attrs.id !== undefined && node.attrs.id !== '' ? `#${node.attrs.id}` : describe(node),
      region: regionOf(node),
      origin: node.origin,
      tag: node.tag,
      type: node.attrs.type ?? null,
      tabindex: tabindex === undefined ? '(natural)' : tabindex,
      focusRule: matching.length > 0 ? matching[0].selector : null,
      suppressed: suppressing.length > 0,
      hiddenAtRest: isHidden(node),
      disabledAtRest: node.attrs.disabled !== undefined,
    });
  }

  // Positive tabindex would reorder the tab sequence (2.4.3).
  const positiveTabindex = allNodes.filter(
    (node) => node.attrs.tabindex !== undefined && Number.parseInt(node.attrs.tabindex, 10) > 0,
  );
  add(report, 'structure', {
    verdict: positiveTabindex.length === 0 ? 'PASS' : 'FAIL',
    check: 'tab order (2.4.3) — no positive tabindex',
    detail:
      positiveTabindex.length === 0
        ? 'every focusable element takes its DOM position'
        : positiveTabindex.map(describe).join(', '),
  });

  const autofocus = allNodes.filter((node) => node.attrs.autofocus !== undefined);
  add(report, 'structure', {
    verdict: autofocus.length <= 1 ? 'PASS' : 'FAIL',
    check: 'a single autofocus target',
    detail: autofocus.length === 0 ? 'none' : autofocus.map(describe).join(', '),
  });

  const guideFocusable = generated
    .filter((item) => item.what.startsWith('guide'))
    .flatMap((item) => [...walk(item.root)])
    .filter(isFocusable);
  add(report, 'structure', {
    verdict: guideFocusable.length === 0 ? 'PASS' : 'FAIL',
    check: 'the guide overlay adds nothing to the tab order',
    detail:
      guideFocusable.length === 0
        ? 'the rendered layer holds 0 focusable elements and is aria-hidden'
        : guideFocusable.map(describe).join(', '),
  });

  // Every element a module binds a listener to must be natively focusable.
  const moduleSources = ['main.js', 'panel.js', 'questionnaires.js'].map((file) => ({
    file,
    text: readRepo(`src/testbed/${file}`),
  }));
  const boundKeys = new Map();
  for (const { file, text } of moduleSources) {
    const pattern = /elements\.(\w+)(?:\?)?\.addEventListener\(\s*'(\w+)'/g;
    for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
      const key = match[1];
      const entry = boundKeys.get(key) ?? { key, events: new Set(), files: new Set() };
      entry.events.add(match[2]);
      entry.files.add(file);
      boundKeys.set(key, entry);
    }
  }
  const ACTIVATION_EVENTS = new Set(['click', 'change', 'input', 'submit', 'keydown', 'keyup']);
  for (const [key, entry] of [...boundKeys.entries()].sort()) {
    const id = TESTBED_ELEMENT_IDS[key];
    const node = id === undefined ? undefined : byId.get(id);
    const focusableTag = node !== undefined && isFocusable(node);
    const activation = [...entry.events].filter((event) => ACTIVATION_EVENTS.has(event));
    // Pointer listeners on the content surface are the gesture technique
    // itself, which NFR-06 scopes out ("all interface elements other than the
    // gesture technique under study"). They are not a control.
    const gestureSurface = activation.length === 0;
    add(report, 'keyboard', {
      verdict: node === undefined ? 'FAIL' : focusableTag ? 'PASS' : gestureSurface ? 'INFO' : 'FAIL',
      control: id ?? `(unknown key ${key})`,
      tag: node?.tag ?? '(absent)',
      events: [...entry.events].sort().join(', '),
      boundIn: [...entry.files].sort().join(', '),
      detail: focusableTag
        ? 'native control — pointer and keyboard activation are the same event'
        : gestureSurface
          ? 'the stroke surface, not a control: the technique under study, scoped out of NFR-06'
          : 'an activation listener is bound to something that cannot take focus',
    });
  }

  /* ------------------------------------------- 3. names and labels --- */

  for (const node of allNodes) {
    if (node.tag === 'input' && ['hidden', 'submit', 'button', 'reset'].includes(node.attrs.type ?? '')) continue;
    const needsLabel = ['input', 'select', 'textarea'].includes(node.tag);
    const needsName = node.tag === 'button' || (node.tag === 'a' && node.attrs.href !== undefined);
    if (!needsLabel && !needsName) continue;
    const name = accessibleName(node, byId, labels);
    add(report, 'names', {
      verdict: name !== null && name.name !== '' ? 'PASS' : 'FAIL',
      element: node.attrs.id ? `#${node.attrs.id}` : describe(node),
      region: regionOf(node),
      origin: node.origin,
      kind: needsLabel ? 'form control (3.3.2, 4.1.2)' : 'control name (4.1.2)',
      from: name?.from ?? '(none)',
      name: name === null ? '(none)' : name.name.replace(/\s+/g, ' ').slice(0, 72),
    });
  }

  for (const node of allNodes) {
    if (node.tag === 'img') {
      add(report, 'names', {
        verdict: node.attrs.alt !== undefined ? 'PASS' : 'FAIL',
        element: describe(node),
        region: regionOf(node),
        origin: node.origin,
        kind: 'image alt (1.1.1)',
        from: node.attrs.alt === undefined ? '(none)' : 'alt',
        name: node.attrs.alt ?? '(none)',
      });
    }
    if (node.tag === 'svg') {
      const role = node.attrs.role ?? null;
      const name = accessibleName(node, byId, labels);
      const decorative = node.attrs['aria-hidden'] === 'true';
      add(report, 'names', {
        verdict: decorative || (role === 'img' && name !== null) ? 'PASS' : 'FAIL',
        element: describe(node),
        region: regionOf(node),
        origin: node.origin,
        kind: 'svg alternative (1.1.1)',
        from: decorative ? 'aria-hidden' : (name?.from ?? '(none)'),
        name: decorative ? '(decorative)' : (name?.name ?? '(none)').replace(/\s+/g, ' ').slice(0, 72),
      });
    }
  }

  /* --------------------------------------------- 4. structure -------- */

  add(report, 'structure', {
    verdict: duplicateIds.size === 0 ? 'PASS' : 'FAIL',
    check: 'unique ids (4.1.1), page + generated forms + guide layer',
    detail:
      duplicateIds.size === 0
        ? `${byId.size} ids, all unique`
        : [...duplicateIds.entries()].map(([id, n]) => `#${id} x${n}`).join(', '),
  });

  const missingRefs = [];
  for (const node of allNodes) {
    for (const attribute of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'for']) {
      const value = node.attrs[attribute];
      if (typeof value !== 'string' || value === '') continue;
      if (attribute === 'for' && node.tag !== 'label' && node.tag !== 'output') continue;
      for (const id of value.split(/\s+/)) {
        if (!byId.has(id)) missingRefs.push(`${describe(node)} ${attribute}="${id}"`);
      }
    }
  }
  add(report, 'structure', {
    verdict: missingRefs.length === 0 ? 'PASS' : 'FAIL',
    check: 'every aria-labelledby / describedby / controls / for points at a real id',
    detail: missingRefs.length === 0 ? 'all references resolve' : missingRefs.join('; '),
  });

  const headings = allNodes.filter((node) => /^h[1-6]$/.test(node.tag));
  const jumps = [];
  let previous = 0;
  for (const heading of headings) {
    const level = Number(heading.tag[1]);
    if (previous !== 0 && level > previous + 1) jumps.push(`${heading.tag} after h${previous}`);
    previous = level;
  }
  add(report, 'structure', {
    verdict: jumps.length === 0 ? 'PASS' : 'WARN',
    check: 'heading levels do not skip (1.3.1)',
    detail:
      jumps.length === 0
        ? `${headings.length} headings, ${headings.filter((heading) => heading.tag === 'h1').length} x h1`
        : jumps.join(', '),
  });

  const htmlNode = allNodes.find((node) => node.tag === 'html');
  add(report, 'structure', {
    verdict: htmlNode?.attrs.lang ? 'PASS' : 'FAIL',
    check: 'page language (3.1.1)',
    detail: htmlNode?.attrs.lang ? `lang="${htmlNode.attrs.lang}"` : 'no lang attribute',
  });

  const viewportMeta = allNodes.find((node) => node.tag === 'meta' && node.attrs.name === 'viewport');
  const blocksZoom = /user-scalable\s*=\s*no|maximum-scale\s*=\s*1/.test(viewportMeta?.attrs.content ?? '');
  add(report, 'structure', {
    verdict: viewportMeta === undefined ? 'WARN' : blocksZoom ? 'FAIL' : 'PASS',
    check: 'zoom is not blocked (1.4.4, 1.4.10)',
    detail: viewportMeta?.attrs.content ?? '(no viewport meta)',
  });

  const skipLink = allNodes.find((node) => classesOf(node).includes('skip-link'));
  add(report, 'structure', {
    verdict: skipLink === undefined ? 'WARN' : 'PASS',
    check: 'bypass block (2.4.1)',
    detail: skipLink === undefined ? 'no skip link' : `${describe(skipLink)} -> ${skipLink.attrs.href}`,
  });

  /* ------------------------------------------ 5. status messages ----- */

  const writtenIds = new Map();
  for (const { file, text } of moduleSources) {
    const patterns = [
      /setText\(\s*elements\.(\w+)/g,
      /elements\.(\w+)(?:\?)?\.textContent\s*=/g,
    ];
    for (const pattern of patterns) {
      for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
        const id = TESTBED_ELEMENT_IDS[match[1]];
        if (id === undefined) continue;
        const entry = writtenIds.get(id) ?? new Set();
        entry.add(file);
        writtenIds.set(id, entry);
      }
    }
  }
  for (const [id, files] of [...writtenIds.entries()].sort()) {
    const node = byId.get(id);
    if (node === undefined) continue;
    // A control whose own label the script rewrites ("Start practice (4)") is
    // not a status message: its name is read when it takes focus.
    if (isFocusable(node)) continue;

    let live = null;
    let from = '(none)';
    if (node.attrs.role === 'status' || node.attrs.role === 'alert') {
      live = node.attrs['aria-live'] ?? 'implicit';
      from = `role="${node.attrs.role}"`;
    } else if (node.tag === 'output') {
      // HTML-AAM: <output> maps to role=status, which is an aria-live region.
      live = 'polite';
      from = '<output> implicit role=status';
    }
    if (live === null) {
      let current = node;
      while (current && current.tag !== '#root') {
        if (typeof current.attrs['aria-live'] === 'string') {
          live = current.attrs['aria-live'];
          from = current === node ? 'aria-live' : `inherited from ${describe(current)}`;
          break;
        }
        current = current.parent;
      }
    }
    const announced = live !== null;
    add(report, 'liveRegions', {
      verdict: announced ? 'PASS' : 'WARN',
      region: `#${id}`,
      role: from,
      live: live ?? '(none)',
      writtenBy: [...files].sort().join(', '),
      detail: announced
        ? 'script-written text is announced (4.1.3)'
        : 'script-written text with no live region — a screen-reader user is not told it changed (4.1.3)',
    });
  }

  /* --------------------------------------- 6. declared target size --- */

  const styles1440 = computeStyles(root, rules, { width: 1440, forced: new Map(), report });
  for (const node of focusable) {
    const style = styles1440.get(node);
    if (style === undefined) continue;
    const width = pxOf(style.get('width') ?? '');
    const height = pxOf(style.get('height') ?? '');
    if (width === null && height === null) continue;
    const smallest = Math.min(width ?? Infinity, height ?? Infinity);
    if (!Number.isFinite(smallest)) continue;
    const siblingGap = pxOf(
      styles1440.get(node.parent)?.get('margin-bottom') ?? '',
    );
    const spacingOk = smallest + (siblingGap ?? 0) >= MIN_TARGET_PX;
    const named = accessibleName(node, byId, labels);
    add(report, 'targets', {
      // Never a FAIL: the bound <label> enlarges the activation area and the
      // 2.5.8 spacing exception is a rendered-geometry question. Reported so a
      // human can settle it in a browser.
      verdict: smallest >= MIN_TARGET_PX ? 'PASS' : 'WARN',
      control: describe(node),
      declared: `${width ?? '(auto)'} x ${height ?? '(auto)'} px`,
      spacing:
        siblingGap === null
          ? '(no row gap declared)'
          : `${siblingGap}px row gap -> ${smallest + siblingGap}px between centres`,
      detail:
        smallest >= MIN_TARGET_PX
          ? 'at or above the 24 x 24 px minimum'
          : `${spacingOk ? 'spacing exception holds on declared geometry' : 'spacing exception unproven'}; ` +
            `a clickable <label> (${named === null ? 'none' : 'present'}) extends the real target — needs a browser`,
    });
  }

  report.generated = generated.map((item) => ({
    what: item.what,
    elements: [...walk(item.root)].length,
  }));
  report.pairCount = pairs.size;
  report.focusableCount = focusable.length;
  report.variantCount = variants.length;
  report.ruleCount = rules.length;
  report.nodeCount = allNodes.length;
  return report;
}

/* ------------------------------------------------------------------ *
 * Output
 * ------------------------------------------------------------------ */

/** What this checker cannot decide, by criterion. Printed every run. */
const NOT_CHECKED = Object.freeze([
  ['1.4.3 / 1.4.11 under forced colours', 'the `@media (forced-colors: active)` block resolves to the user\'s own system colours; no author value exists to measure.'],
  ['1.4.3 over images', 'a guide arm or plate painted over a photograph or an SVG figure sits on whatever pixels are there; only the declared figure fills are measured here.'],
  ['1.4.10 Reflow (400% zoom)', 'needs a rendering engine. Only the declared 375 px and 1440 px rules are evaluated.'],
  ['1.4.12 Text spacing', 'needs a renderer to apply the user stylesheet and detect clipping.'],
  ['1.4.13 Content on hover or focus', 'no CSS hover tooltip exists, but dismissible/hoverable/persistent is a behavioural judgement.'],
  ['2.4.3 Focus order (sense)', 'DOM order is checked; whether that order is *meaningful* to a person is not.'],
  ['2.4.7 / 2.4.11 Focus appearance and obscuring', 'the authored ring is measured, but whether the fixed banner or the docked panel covers a focused control at some scroll position needs a browser.'],
  ['2.5.7 Dragging movements', 'the right-drag gesture is the technique under study and is scoped out of NFR-06; the native context menu remains the non-dragging path to the same commands.'],
  ['2.5.8 Target size', 'only *declared* width/height are read. Rendered boxes, label hit areas and the UA-drawn checkbox/radio/slider thumb are not measured.'],
  ['3.2.x Consistent navigation / help', 'a single-page testbed; judgement, not a parse.'],
  ['4.1.2 Name, Role, Value as computed', 'there is no accessibility tree here. Names are derived from source; roles are read from `role` attributes and tag names, not computed.'],
  ['Screen-reader output', 'nothing in this repository can produce it. NVDA/VoiceOver passes remain a human job.'],
  ['Motion and animation (2.3.1, 2.2.2)', 'the CSS declares `transition: none` and `animation: none` on the guide, and no other animation exists in source; a rendered check is still a human one.'],
]);

/**
 * @param {object[]} rows the rows
 * @param {string[]} columns column keys
 * @param {string[]} headers column headings
 * @returns {string} a padded text table
 */
function table(rows, columns, headers) {
  const body = rows.map((row) => columns.map((key) => String(row[key] ?? '')));
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...body.map((cells) => cells[index].length), 0),
  );
  const line = (cells) => cells.map((cell, index) => cell.padEnd(widths[index])).join('  ').trimEnd();
  return [line(headers), line(widths.map((width) => '-'.repeat(width))), ...body.map(line)].join('\n');
}

/** @param {object} report the audit @returns {void} */
function print(report) {
  const out = [];
  out.push('PRISM accessibility check (NFR-06) — static source checker, zero dependencies.');
  out.push('NOT an axe-core scan and not equivalent to one: see "WHAT THIS RUN COULD NOT CHECK".');
  out.push('');
  out.push(
    `Scope: src/testbed/index.html + testbed.css + guide.css + inline <style>; ` +
      `${report.ruleCount} CSS rules, ${report.nodeCount} elements ` +
      `(page + ${report.generated.map((item) => `${item.what}: ${item.elements}`).join(', ')}).`,
  );
  out.push(
    `Viewports evaluated: ${VIEWPORTS.map((viewport) => viewport.name).join(', ')}. ` +
      `State variants replayed from the CSS: ${report.variantCount}.`,
  );
  out.push('');

  out.push('1. CONTRAST (1.4.3 text, 1.4.11 non-text) — every distinct pair, computed');
  out.push('');
  out.push(
    table(
      report.contrast.map((row) => ({
        verdict: row.verdict,
        ratio: row.ratioText,
        need: `${row.threshold}:1`,
        kind: row.kind,
        fg: row.foreground,
        bg: row.background,
        size: row.fontSize === null ? '-' : `${row.fontSize}px/${row.weight}`,
        n: row.elements,
        example: row.examples[0],
      })),
      ['verdict', 'ratio', 'need', 'kind', 'fg', 'bg', 'size', 'n', 'example'],
      ['RESULT', 'RATIO', 'NEEDS', 'KIND', 'FOREGROUND', 'BACKGROUND', 'SIZE/WEIGHT', 'N', 'EXAMPLE'],
    ),
  );
  const contrastFails = report.contrast.filter((row) => row.verdict !== 'PASS');
  out.push('');
  if (contrastFails.length === 0) out.push('No pair falls below its AA threshold.');
  else {
    out.push('Pairs below threshold, or needing a human judgement:');
    for (const row of contrastFails) {
      out.push(
        `  ${row.verdict}  ${row.foreground} on ${row.background} = ${row.ratioText} ` +
          `(needs ${row.threshold}:1) — ${row.elements} element(s), e.g. ${row.examples[0]}`,
      );
    }
  }
  out.push('');

  out.push('2. KEYBOARD OPERABILITY AND FOCUS VISIBILITY (2.1.1, 2.4.7)');
  out.push('');
  out.push(
    'Every experimenter control is listed one by one, as NFR-06 asks. Repeated',
  );
  out.push('participant controls (SUS radios, RTLX sliders, article links) are grouped.');
  out.push('');
  const focusRows = [];
  const grouped = new Map();
  for (const row of report.focus) {
    const tag = row.type === null ? row.tag : `${row.tag}[${row.type}]`;
    const state = [row.hiddenAtRest ? 'hidden at rest' : '', row.disabledAtRest ? 'disabled at rest' : '']
      .filter((part) => part !== '')
      .join(', ');
    const rule = row.focusRule ?? '(UA default ring only)';
    const listSeparately = row.region === 'experimenter panel' || row.region === 'consent gate';
    if (listSeparately) {
      focusRows.push({ verdict: row.verdict, control: row.label, region: row.region, tag, rule, state });
      continue;
    }
    const key = `${row.verdict}|${tag}|${rule}|${state}|${row.region}`;
    const existing = grouped.get(key);
    if (existing === undefined) {
      grouped.set(key, {
        verdict: row.verdict,
        control: `${row.label} + 0 more`,
        first: row.label,
        count: 1,
        region: row.region,
        tag,
        rule,
        state,
      });
    } else {
      existing.count += 1;
      existing.control = `${existing.first} + ${existing.count - 1} more`;
    }
  }
  focusRows.push(...grouped.values());
  out.push(
    table(focusRows, ['verdict', 'control', 'region', 'tag', 'rule', 'state'], [
      'RESULT',
      'CONTROL',
      'SURFACE',
      'TAG',
      'AUTHORED :focus-visible RULE',
      'AT REST',
    ]),
  );
  out.push('');
  out.push(
    table(
      report.keyboard.map((row) => ({
        verdict: row.verdict,
        control: `#${row.control}`,
        tag: row.tag,
        events: row.events,
        detail: row.detail,
      })),
      ['verdict', 'control', 'tag', 'events', 'detail'],
      ['RESULT', 'BOUND CONTROL', 'TAG', 'EVENTS', 'WHY IT IS KEYBOARD-OPERABLE'],
    ),
  );
  out.push('');

  out.push('3. NAMES, LABELS AND TEXT ALTERNATIVES (1.1.1, 3.3.2, 4.1.2)');
  out.push('');
  const nameFails = report.names.filter((row) => row.verdict !== 'PASS');
  out.push(
    `${report.names.length} named things checked — ${report.names.length - nameFails.length} PASS, ${nameFails.length} FAIL.`,
  );
  out.push('');
  const namedRows = [];
  const namedGroups = new Map();
  for (const row of report.names) {
    const listSeparately =
      row.verdict !== 'PASS' || row.region === 'experimenter panel' || row.region === 'consent gate';
    if (listSeparately) {
      namedRows.push({ verdict: row.verdict, element: row.element, kind: row.kind, from: row.from, name: row.name });
      continue;
    }
    const key = `${row.verdict}|${row.kind}|${row.from}|${row.region}`;
    const existing = namedGroups.get(key);
    if (existing === undefined) {
      namedGroups.set(key, {
        verdict: row.verdict,
        element: `${row.region}: 1 element`,
        count: 1,
        kind: row.kind,
        from: row.from,
        name: row.name,
        region: row.region,
      });
    } else {
      existing.count += 1;
      existing.element = `${existing.region}: ${existing.count} elements`;
      existing.name = `e.g. ${row.name}`;
    }
  }
  namedRows.push(...namedGroups.values());
  out.push(
    table(namedRows, ['verdict', 'element', 'kind', 'from', 'name'], [
      'RESULT',
      'ELEMENT',
      'KIND',
      'NAME FROM',
      'ACCESSIBLE NAME',
    ]),
  );
  out.push('');

  out.push('4. STRUCTURE (1.3.1, 2.4.1, 2.4.3, 3.1.1, 4.1.1)');
  out.push('');
  out.push(
    table(
      report.structure.map((row) => ({ verdict: row.verdict, check: row.check, detail: row.detail })),
      ['verdict', 'check', 'detail'],
      ['RESULT', 'CHECK', 'DETAIL'],
    ),
  );
  out.push('');

  out.push('5. STATUS MESSAGES (4.1.3) — regions the modules write text into');
  out.push('');
  out.push(
    table(
      report.liveRegions.map((row) => ({
        verdict: row.verdict,
        region: row.region,
        role: row.role,
        live: row.live,
        writtenBy: row.writtenBy,
      })),
      ['verdict', 'region', 'role', 'live', 'writtenBy'],
      ['RESULT', 'REGION', 'ROLE', 'ARIA-LIVE', 'WRITTEN BY'],
    ),
  );
  out.push('');

  out.push('6. TARGET SIZE (2.5.8, WCAG 2.2 AA) — declared geometry only');
  out.push('');
  out.push(
    report.targets.length === 0
      ? 'No control declares an explicit width/height; every one is sized by its content.'
      : table(
          report.targets.map((row) => ({
            verdict: row.verdict,
            control: row.control,
            declared: row.declared,
            spacing: row.spacing,
            detail: row.detail,
          })),
          ['verdict', 'control', 'declared', 'spacing', 'detail'],
          ['RESULT', 'CONTROL', 'DECLARED', 'SPACING', 'NOTE'],
        ),
  );
  out.push('');

  out.push('WHAT THIS RUN COULD NOT CHECK');
  out.push('');
  for (const [criterion, why] of NOT_CHECKED) out.push(`  · ${criterion} — ${why}`);
  if (report.unsupportedSelectors.size > 0) {
    out.push(`  · CSS this matcher does not implement: ${[...report.unsupportedSelectors].join(', ')}`);
  }
  if (report.unevaluatedMedia.size > 0) {
    out.push(`  · media queries not evaluated: ${[...report.unevaluatedMedia].join(' | ')}`);
  }
  for (const note of report.notes) out.push(`  · ${note}`);
  out.push('');

  const fails = report.counts.fail;
  out.push(
    `SUMMARY: ${report.pairCount} contrast pairs, ${report.focusableCount} focusable controls, ` +
      `${report.counts.pass} PASS · ${report.counts.warn} WARN · ${fails} FAIL.`,
  );
  out.push(fails === 0 ? 'a11y: no mechanical AA failure found.' : `a11y: ${fails} FAIL row(s).`);
  process.stdout.write(`${out.join('\n')}\n`);
}

/* ------------------------------------------------------------------ *
 * CLI
 * ------------------------------------------------------------------ */

const HELP = `PRISM accessibility checker (NFR-06) — zero dependencies.

  node tools/audit/a11y.mjs           the full report; exit 1 if any row FAILs
  node tools/audit/a11y.mjs --json    the same findings as JSON
  node tools/audit/a11y.mjs --help    this text

It is a source checker, not an axe-core scan: it has no layout engine, no
accessibility tree and no screen reader. Its report ends with the list of WCAG
2.2 AA criteria it cannot decide.
`;

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  process.stdout.write(HELP);
  process.exit(0);
}
const unknown = argv.filter((arg) => arg !== '--json');
if (unknown.length > 0) {
  process.stderr.write(`a11y: unknown argument ${unknown[0]}\n${HELP}`);
  process.exit(2);
}

const audit = runAudit();
if (argv.includes('--json')) {
  process.stdout.write(
    `${JSON.stringify(
      {
        ...audit,
        unsupportedSelectors: [...audit.unsupportedSelectors],
        unevaluatedMedia: [...audit.unevaluatedMedia],
      },
      null,
      2,
    )}\n`,
  );
} else {
  print(audit);
}
process.exit(audit.counts.fail === 0 ? 0 : 1);
