/**
 * Guide plate sizing — W-T31; docs/design/LOFI-LAYOUT.md §2.2 ("plate max
 * width 200 px, label wraps to 2 lines"), SRS §3.3 FR-11 (the plate is how the
 * guide shows each command's label).
 *
 * The defect: `.prism-guide` is a 0x0 fixed layer (the anchor depends on it),
 * so an absolutely positioned plate with `width: auto` resolves shrink-to-fit
 * against an available width of <= 0, collapses to its min-content width, and
 * the label wraps one word per line ("Scroll / to / top"). The fix sizes the
 * plate to `max-content`, which the existing `max-width` then caps at 200 px
 * (168 px under the <= 479 px media query), so a label wraps only past the cap.
 *
 * Why this reads the CSS text instead of measuring a plate: the tests run in
 * Node against a DOM shim with no layout engine and no box model, so there is
 * no rendered width to measure. Asserting the declarations themselves is the
 * honest test available here; the rendered result is a browser check.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { CLASS_LABEL, CLASS_LAYER, CLASS_PLATE } from '../src/testbed/guide.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GUIDE_CSS = readFileSync(resolve(PROJECT_ROOT, 'src/testbed/guide.css'), 'utf8');

/**
 * Parse a declaration block into a property -> value map. Values are
 * whitespace-collapsed; later declarations win, as in the cascade.
 *
 * @param {string} block the text between a rule's braces
 * @returns {Map<string, string>} its declarations
 */
function parseDeclarations(block) {
  const declarations = new Map();
  for (const part of block.split(';')) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    const property = part.slice(0, colon).trim().toLowerCase();
    const value = part
      .slice(colon + 1)
      .trim()
      .replace(/\s+/g, ' ');
    if (property !== '') declarations.set(property, value);
  }
  return declarations;
}

/**
 * A minimal parser for this stylesheet: comments stripped, every style rule
 * returned with its selectors and the at-rule preludes it is nested in. It is
 * sufficient for guide.css (no strings containing braces, no nesting beyond
 * `@media`) and is not a general CSS parser.
 *
 * @param {string} css the stylesheet
 * @returns {{selectors: string[], media: string, declarations: Map<string, string>}[]} its rules
 */
function parseRules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  /** @type {{prelude: string, atRule: boolean}[]} */
  const stack = [];
  let buffer = '';
  for (const char of text) {
    if (char === '{') {
      const prelude = buffer.trim().replace(/\s+/g, ' ');
      stack.push({ prelude, atRule: prelude.startsWith('@') });
      buffer = '';
    } else if (char === '}') {
      const open = stack.pop();
      assert.ok(open !== undefined, 'guide.css has an unbalanced closing brace');
      if (!open.atRule) {
        rules.push({
          selectors: open.prelude.split(',').map((selector) => selector.trim()),
          media: stack
            .filter((entry) => entry.atRule)
            .map((entry) => entry.prelude)
            .join(' '),
          declarations: parseDeclarations(buffer),
        });
      }
      buffer = '';
    } else {
      buffer += char;
    }
  }
  assert.equal(stack.length, 0, 'guide.css has an unclosed block');
  return rules;
}

const RULES = parseRules(GUIDE_CSS);
const PLATE = `.${CLASS_PLATE}`;
const LABEL = `.${CLASS_LABEL}`;
const LAYER = `.${CLASS_LAYER}`;
const NARROW = '@media (max-width: 479px)';

/**
 * @param {string} selector an exact selector
 * @param {string} media the at-rule prelude(s) it sits in ('' = top level)
 * @returns {Map<string, string>} the merged declarations of every matching rule
 */
function declarationsFor(selector, media) {
  const merged = new Map();
  for (const rule of RULES) {
    if (rule.media !== media || !rule.selectors.includes(selector)) continue;
    for (const [property, value] of rule.declarations) merged.set(property, value);
  }
  return merged;
}

test('the plate sizes to its content, capped at the 200 px LOFI width', () => {
  const plate = declarationsFor(PLATE, '');
  assert.equal(plate.get('width'), 'max-content');
  assert.equal(plate.get('max-width'), '200px');
  // Still absolutely positioned inside the layer: only its width changed.
  assert.equal(plate.get('position'), 'absolute');
});

test('the narrow media query keeps its 168 px cap and does not undo the sizing', () => {
  const narrow = declarationsFor(PLATE, NARROW);
  assert.equal(narrow.get('max-width'), '168px');
  assert.equal(narrow.has('width'), false, 'the narrow override must not reset the plate width');
});

test('no other rule sets the plate width back to a shrink-to-fit value', () => {
  // `auto` and `fit-content` both resolve against the 0x0 layer and collapse
  // to min-content, which is the one-word-per-line defect.
  const widthRules = RULES.filter(
    (rule) =>
      rule.declarations.has('width') &&
      rule.selectors.some((selector) => selector === PLATE || selector === `${LAYER} *`),
  );
  assert.deepEqual(
    widthRules.map((rule) => ({ media: rule.media, width: rule.declarations.get('width') })),
    [{ media: '', width: 'max-content' }],
  );
});

test('the label may still wrap once the plate reaches its cap', () => {
  const label = declarationsFor(LABEL, '');
  assert.notEqual(label.get('white-space'), 'nowrap');
  assert.equal(label.get('min-width'), '0');
});

test('the layer stays a 0x0 fixed box, because the anchor depends on it', () => {
  const layer = declarationsFor(LAYER, '');
  assert.equal(layer.get('position'), 'fixed');
  assert.equal(layer.get('width'), '0');
  assert.equal(layer.get('height'), '0');
});
