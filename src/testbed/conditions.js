/**
 * PRISM condition model — the study's 2 × 2 (SRS FR-15, FR-13, A-4;
 * LOFI-LAYOUT §2.6 and §4; DECISIONS F-3).
 *
 * Two factors, four cells, one letter each — the letters the protocol, the
 * experimenter panel (LOFI §4) and the log all use:
 *
 *   | id | vocabulary | guide   | panel label (LOFI §4)     |
 *   | A  | fixed      | absent  | A  fixed · guide off      |
 *   | B  | fixed      | present | B  fixed · guide on       |
 *   | C  | contextual | absent  | C  contextual · guide off |
 *   | D  | contextual | present | D  contextual · guide on  |
 *
 * WHAT EACH FACTOR MEANS, OPERATIONALLY
 *
 *   vocabulary = contextual (C/D) — the stroke is matched against the
 *     vocabulary of the context the press resolved to: link strokes hit the
 *     link column, image strokes the image column, and so on (FR-07).
 *
 *   vocabulary = fixed (A/B) — A-4: "the page-context vocabulary applies
 *     uniformly everywhere on the page". The *whole* vocabulary is swapped for
 *     the page column, regardless of what sits under the pointer; single cells
 *     never leak between columns. So `L` on a link is `Back` in A/B, not
 *     `Copy link`; and `R` on an image is `Forward` in A/B, while it matches
 *     nothing at all in C/D (an absent cell, `commands.js` ABSENT_CELLS).
 *
 *   guide = present (B/D) — the feedforward guide is *permitted*. Whether it
 *     actually blooms is FR-10's dwell rule, and drawing it is Phase 4.
 *
 *   guide = absent (A/C) — FR-13 / LOFI §2.6: the guide layer is never
 *     created, for any dwell of any length. Capture, tokenization, matching
 *     and execution are untouched: guidance is subtracted, recognition is not.
 *
 * RECORDING ≠ MATCHING (DECISIONS F-3, LEAD RULING)
 *
 * Context is resolved identically in all four conditions and FR-17 field 5
 * always records the DOM-resolved context. In A/B that recorded context is not
 * what the stroke is matched against — A-4's page vocabulary is — but it must
 * still be recorded, because it is what verifies the fixed conditions carried
 * the same target-context balance as the contextual ones. This module
 * therefore keeps the two values side by side and never collapses them:
 *
 *   `resolvedContext`  what the DOM said (FR-06) — logged, in all four
 *   `matchingContext`  which column the engine matches against (A-4 / FR-07)
 *
 * SWITCHING (FR-15)
 *
 * `setCondition` applies to every later trial with no page reload and no
 * rebuilt engine: the engine keeps one trie set and is simply handed a
 * different `matchingContext` at the next press. A switch requested while a
 * stroke is in flight is *deferred* — it cannot take effect partway through a
 * stroke, because the stroke's condition is latched at `beginStroke` and is
 * what the whole trial is matched, guided and logged under. The deferred
 * switch lands at `endStroke`.
 *
 * NO RENDERING. This module decides whether a guide is *permitted*; it never
 * draws one, measures one, or owns a dwell timer (FR-10 and the renderer are
 * Phase 4). It is DOM-free and runs under plain Node.
 */

import { CONTEXTS, CONTEXT_PAGE } from '../engine/context-resolver.js';
import { commandIdFor, commandsForContext, createVocabularyTrie } from './commands.js';

// --- the four conditions ----------------------------------------------------

/** Fixed vocabulary, guide absent. */
export const CONDITION_A = 'A';
/** Fixed vocabulary, guide present. */
export const CONDITION_B = 'B';
/** Contextual vocabulary, guide absent. */
export const CONDITION_C = 'C';
/** Contextual vocabulary, guide present. */
export const CONDITION_D = 'D';

/** Vocabulary factor: the page column applies everywhere (A-4). */
export const VOCABULARY_FIXED = 'fixed';
/** Vocabulary factor: the resolved context's column applies (FR-07). */
export const VOCABULARY_CONTEXTUAL = 'contextual';

/** Guidance factor: the guide may bloom on dwell (FR-10). */
export const GUIDE_PRESENT = 'present';
/** Guidance factor: the guide never renders (FR-13). */
export const GUIDE_ABSENT = 'absent';

/**
 * The single column the fixed conditions match against — A-4's "page-context
 * vocabulary … uniformly everywhere on the page".
 */
export const FIXED_VOCABULARY_CONTEXT = CONTEXT_PAGE;

/**
 * @typedef {object} ConditionDefinition
 * @property {string} id one of A / B / C / D
 * @property {string} vocabulary `fixed` or `contextual`
 * @property {string} guide `present` or `absent`
 * @property {boolean} fixed whether the page vocabulary applies everywhere
 * @property {boolean} guideAllowed whether a guide may be shown at all
 * @property {string} label short label, letter included
 * @property {string} panelLabel the LOFI §4 radio label, verbatim
 * @property {string} vocabularyRule the operational vocabulary rule
 * @property {string} guideRule the operational guidance rule
 */

/**
 * @param {string} id the letter
 * @param {string} vocabulary the vocabulary factor
 * @param {string} guide the guidance factor
 * @param {string} panelLabel the LOFI §4 label
 * @returns {ConditionDefinition} the frozen definition
 */
function defineCondition(id, vocabulary, guide, panelLabel) {
  const fixed = vocabulary === VOCABULARY_FIXED;
  const guideAllowed = guide === GUIDE_PRESENT;
  return Object.freeze({
    id,
    vocabulary,
    guide,
    fixed,
    guideAllowed,
    label: `${id} — ${vocabulary} · guide ${guideAllowed ? 'on' : 'off'}`,
    panelLabel,
    vocabularyRule: fixed
      ? 'A-4: the page-context vocabulary applies everywhere, whatever the ' +
        'press resolved to; the resolved context is still recorded (F-3).'
      : 'FR-07: the stroke is matched against the vocabulary of the context ' +
        'the press resolved to.',
    guideRule: guideAllowed
      ? 'FR-10: the guide is permitted and blooms on a 250 ms dwell.'
      : 'FR-13: the guide never renders, for any dwell; capture, ' +
        'tokenization, matching and execution are unaffected.',
  });
}

/**
 * The four conditions in letter order — the order the LOFI §4 radio group
 * lists them in.
 *
 * @type {ReadonlyArray<ConditionDefinition>}
 */
export const CONDITIONS = Object.freeze([
  defineCondition(CONDITION_A, VOCABULARY_FIXED, GUIDE_ABSENT, 'A  fixed · guide off'),
  defineCondition(CONDITION_B, VOCABULARY_FIXED, GUIDE_PRESENT, 'B  fixed · guide on'),
  defineCondition(CONDITION_C, VOCABULARY_CONTEXTUAL, GUIDE_ABSENT, 'C  contextual · guide off'),
  defineCondition(CONDITION_D, VOCABULARY_CONTEXTUAL, GUIDE_PRESENT, 'D  contextual · guide on'),
]);

/** @type {ReadonlyArray<string>} the four letters, in order */
export const CONDITION_IDS = Object.freeze(CONDITIONS.map((condition) => condition.id));

/** The condition a fresh model starts in; the panel always sets one explicitly. */
export const DEFAULT_CONDITION = CONDITION_A;

/** @type {Map<string, ConditionDefinition>} */
const BY_ID = new Map(CONDITIONS.map((condition) => [condition.id, condition]));

/** @type {Map<string, ConditionDefinition>} keyed `${vocabulary}/${guide}` */
const BY_FACTORS = new Map(
  CONDITIONS.map((condition) => [`${condition.vocabulary}/${condition.guide}`, condition]),
);

/**
 * One trie set for the whole module: the study vocabulary, per context. It is
 * built once and never rebuilt, which is the point of FR-15 — switching
 * condition changes which context is matched against, not which engine or
 * which vocabulary exists.
 */
const VOCABULARY_TRIE = createVocabularyTrie();

// --- validation -------------------------------------------------------------

/**
 * @param {unknown} condition a condition id or definition
 * @param {string} where caller name, used in the error message
 * @returns {ConditionDefinition} the definition
 */
function requireCondition(condition, where) {
  const id =
    condition !== null && typeof condition === 'object' && 'id' in condition
      ? condition.id
      : condition;
  const definition = typeof id === 'string' ? BY_ID.get(id) : undefined;
  if (definition === undefined) {
    throw new TypeError(`${where}: condition must be one of ${CONDITION_IDS.join(', ')}`);
  }
  return definition;
}

/**
 * The resolved context is validated even in the fixed conditions, where it does
 * not decide the match: F-3 requires it to be recorded, so a malformed one is
 * an error rather than something the fixed conditions quietly discard.
 *
 * @param {unknown} context the DOM-resolved context (FR-06)
 * @param {string} where caller name, used in the error message
 * @returns {string} the validated context
 */
function requireResolvedContext(context, where) {
  if (typeof context !== 'string' || !CONTEXTS.includes(context)) {
    throw new TypeError(`${where}: resolvedContext must be one of ${CONTEXTS.join(', ')}`);
  }
  return context;
}

// --- pure queries -----------------------------------------------------------

/**
 * @param {unknown} condition a candidate condition id
 * @returns {boolean} whether it names one of the four conditions
 */
export function isCondition(condition) {
  return typeof condition === 'string' && BY_ID.has(condition);
}

/**
 * @param {string} condition a condition id
 * @returns {ConditionDefinition | null} the definition, or null when unknown
 */
export function getCondition(condition) {
  return isCondition(condition) ? BY_ID.get(condition) : null;
}

/**
 * The inverse mapping: factors -> letter. Lets the panel and the protocol's
 * counterbalancing table agree without either hard-coding the pairing.
 *
 * @param {object} factors `{ vocabulary, guide }`; `guide` may also be boolean
 * @returns {ConditionDefinition | null} the condition, or null when unknown
 */
export function conditionFor(factors = {}) {
  const source = factors === null || typeof factors !== 'object' ? {} : factors;
  const guide =
    typeof source.guide === 'boolean'
      ? source.guide
        ? GUIDE_PRESENT
        : GUIDE_ABSENT
      : source.guide;
  return BY_FACTORS.get(`${source.vocabulary}/${guide}`) ?? null;
}

/**
 * @param {string} condition a condition id
 * @returns {boolean} whether the page vocabulary applies everywhere (A-4)
 */
export function usesFixedVocabulary(condition) {
  return requireCondition(condition, 'usesFixedVocabulary').fixed;
}

/**
 * Whether a guide may be shown at all (FR-13). False in A and C for every
 * stroke, every dwell, every context — nothing else in the system may relax it.
 *
 * @param {string} condition a condition id
 * @returns {boolean} whether the guide is permitted
 */
export function isGuideAllowed(condition) {
  return requireCondition(condition, 'isGuideAllowed').guideAllowed;
}

/**
 * The context the engine must match this stroke against — the one piece of
 * condition logic the engine would otherwise need. Hand the result to
 * `engine.setContext()` at press and the engine stays condition-blind.
 *
 * Fixed (A/B): always the page column (A-4), whatever was under the pointer.
 * Contextual (C/D): the resolved context itself (FR-07).
 *
 * @param {string} condition a condition id
 * @param {string} resolvedContext the DOM-resolved context (FR-06)
 * @returns {string} the context to match against
 */
export function matchingContextFor(condition, resolvedContext) {
  const definition = requireCondition(condition, 'matchingContextFor');
  const resolved = requireResolvedContext(resolvedContext, 'matchingContextFor');
  return definition.fixed ? FIXED_VOCABULARY_CONTEXT : resolved;
}

/**
 * @typedef {object} ConditionVocabulary
 * @property {string} condition the condition id
 * @property {string} vocabulary `fixed` or `contextual`
 * @property {string} resolvedContext what the DOM said (recorded — F-3)
 * @property {string} matchingContext what the engine matches against (A-4)
 * @property {boolean} guideAllowed whether a guide is permitted (FR-13)
 * @property {ReadonlyArray<object>} commands the commands in play, in table order
 */

/**
 * The vocabulary in force for a condition and a resolved context: which column
 * is matched, and which commands that column holds.
 *
 * @param {string} condition a condition id
 * @param {string} resolvedContext the DOM-resolved context (FR-06)
 * @returns {ConditionVocabulary} the frozen answer
 */
export function vocabularyFor(condition, resolvedContext) {
  const definition = requireCondition(condition, 'vocabularyFor');
  const resolved = requireResolvedContext(resolvedContext, 'vocabularyFor');
  const matchingContext = definition.fixed ? FIXED_VOCABULARY_CONTEXT : resolved;
  return Object.freeze({
    condition: definition.id,
    vocabulary: definition.vocabulary,
    resolvedContext: resolved,
    matchingContext,
    guideAllowed: definition.guideAllowed,
    commands: Object.freeze(commandsForContext(matchingContext)),
  });
}

/**
 * The command a token sequence selects under a condition. A-4 in one call: the
 * same tokens on the same link answer `back` in A/B and `copy-link` in C/D.
 * An absent cell stays absent — `R` on an image is `forward` in A/B (it is a
 * page stroke there) and null in C/D.
 *
 * @param {string} condition a condition id
 * @param {string} resolvedContext the DOM-resolved context (FR-06)
 * @param {ReadonlyArray<string>} tokens the token sequence
 * @returns {string | null} the command id, or null when nothing matches
 */
export function commandIdForCondition(condition, resolvedContext, tokens) {
  return commandIdFor(matchingContextFor(condition, resolvedContext), tokens);
}

/**
 * What a guide *would* show, if one were permitted: the entries Phase 4 will
 * render (`trie.reachableFrom`, LOFI §2.3). In A and C this is always empty —
 * the guide-absent conditions have nothing to render, at any prefix, after any
 * dwell. Nothing here draws anything.
 *
 * @param {string} condition a condition id
 * @param {string} resolvedContext the DOM-resolved context (FR-06)
 * @param {ReadonlyArray<string>} [prefix] tokens consumed so far
 * @returns {object[]} reachable entries, or `[]` when the guide is not permitted
 */
export function guideEntriesFor(condition, resolvedContext, prefix = []) {
  const definition = requireCondition(condition, 'guideEntriesFor');
  const matchingContext = matchingContextFor(definition.id, resolvedContext);
  if (!definition.guideAllowed) return [];
  return VOCABULARY_TRIE.reachableFrom(matchingContext, prefix);
}

// --- the live model ---------------------------------------------------------

/** A guide request was permitted and is the stroke's guide onset. */
export const GUIDE_PERMITTED = 'guide-permitted';
/** A guide request was refused: this condition never shows a guide (FR-13). */
export const GUIDE_REFUSED_ABSENT = 'guide-absent';
/** A guide request was refused: no stroke is in flight, so there is nothing to guide. */
export const GUIDE_REFUSED_NO_STROKE = 'no-stroke';
/** A guide request was permitted earlier in this stroke; onset already recorded. */
export const GUIDE_ALREADY_OPEN = 'guide-already-open';

/** @returns {number} wall-clock milliseconds */
function defaultNow() {
  return Date.now();
}

/**
 * @typedef {object} ConditionStroke
 * @property {string} condition the condition latched for this stroke
 * @property {string} vocabulary `fixed` or `contextual`
 * @property {string} guide `present` or `absent`
 * @property {boolean} guideAllowed whether a guide is permitted (FR-13)
 * @property {string} resolvedContext what the DOM resolved — always recorded (F-3)
 * @property {string} matchingContext which column this stroke matches against (A-4)
 * @property {number} startedAt when the stroke was latched
 * @property {number | null} guideOnsetAt first permitted guide request, else null
 */

/**
 * The live condition model: one active condition, switchable at any time, and
 * a per-stroke latch that keeps a switch from landing mid-stroke.
 *
 * Wiring (the trial engine's job, not this module's):
 *
 *   on pointerdown   const stroke = model.beginStroke(resolver.resolve(event));
 *                    engine.setContext(stroke.matchingContext);
 *   on dwell         if (model.requestGuide({ dwellMs }).allowed) …Phase 4…
 *   on release       model.endStroke();   // also lands any deferred switch
 *
 * @param {object} [options]
 * @param {string} [options.condition=DEFAULT_CONDITION] the starting condition
 * @param {(change: {from: string, to: string, deferred: boolean}) => void} [options.onChange]
 *   called when a switch actually takes effect — never when it is merely queued
 * @param {(detail: object) => void} [options.onGuide] called once per stroke,
 *   at the first permitted guide request; never called in A or C
 * @param {() => number} [options.now=defaultNow] injectable clock
 * @returns {object} the frozen model
 */
export function createConditionModel(options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const {
    condition = DEFAULT_CONDITION,
    onChange,
    onGuide,
    now = defaultNow,
  } = settings;

  for (const [name, handler] of [
    ['onChange', onChange],
    ['onGuide', onGuide],
  ]) {
    if (handler !== undefined && typeof handler !== 'function') {
      throw new TypeError(`createConditionModel: ${name} must be a function`);
    }
  }
  if (typeof now !== 'function') {
    throw new TypeError('createConditionModel: now must be a function');
  }

  let active = requireCondition(condition, 'createConditionModel');
  /** @type {ConditionDefinition | null} a switch waiting for the stroke to end */
  let pending = null;
  /** @type {ConditionStroke | null} the mutable latch for the stroke in flight */
  let stroke = null;
  /** @type {{from: string, to: string, deferred: boolean, at: number}[]} */
  const changes = [];

  /** @returns {ConditionStroke | null} an immutable copy of the latch */
  function snapshot() {
    return stroke === null ? null : Object.freeze({ ...stroke });
  }

  /**
   * @param {ConditionDefinition} next the condition to switch to
   * @param {boolean} deferred whether it was held back by a stroke in flight
   * @returns {string} the id now active
   */
  function apply(next, deferred) {
    const from = active.id;
    active = next;
    changes.push({ from, to: next.id, deferred, at: now() });
    if (onChange) onChange({ from, to: next.id, deferred });
    return next.id;
  }

  return Object.freeze({
    /** The four definitions, for the panel's radio group (LOFI §4). */
    conditions: CONDITIONS,

    /** @returns {string} the condition every later trial runs under (FR-15) */
    getCondition: () => active.id,

    /** @returns {ConditionDefinition} the active definition */
    getDefinition: () => active,

    /** @returns {string | null} a switch queued behind the stroke in flight */
    getPendingCondition: () => (pending === null ? null : pending.id),

    /** @returns {boolean} whether a stroke currently holds a latched condition */
    isStrokeInFlight: () => stroke !== null,

    /** @returns {ConditionStroke | null} the latch, as an immutable copy */
    getStroke: snapshot,

    /** @returns {string | null} what the DOM resolved for this stroke (F-3) */
    getResolvedContext: () => (stroke === null ? null : stroke.resolvedContext),

    /** @returns {string | null} the column this stroke matches against (A-4) */
    getMatchingContext: () => (stroke === null ? null : stroke.matchingContext),

    /** @returns {boolean} whether the page vocabulary applies everywhere now */
    usesFixedVocabulary: () =>
      stroke === null ? active.fixed : stroke.vocabulary === VOCABULARY_FIXED,

    /**
     * Guide permission for the stroke in flight, or for the active condition
     * when idle. Never consults a dwell: a dwell can only ever ask.
     *
     * @returns {boolean} whether a guide is permitted (FR-13)
     */
    isGuideAllowed: () => (stroke === null ? active.guideAllowed : stroke.guideAllowed),

    /** @returns {{from: string, to: string, deferred: boolean, at: number}[]} the switch history */
    getChanges: () => changes.map((change) => ({ ...change })),

    /**
     * Select a condition (FR-15). It applies to every later trial, with no
     * page reload and no rebuilt engine — the next press simply receives a
     * different `matchingContext`.
     *
     * A switch asked for while a stroke is in flight is *deferred*, never
     * applied partway through that stroke: the stroke keeps the condition it
     * was latched with, and the switch lands at `endStroke`.
     *
     * @param {string} next the condition id to select
     * @returns {{requested: string, condition: string, applied: boolean, deferred: boolean, pending: string | null}}
     *   what happened
     */
    setCondition(next) {
      const definition = requireCondition(next, 'setCondition');

      if (stroke !== null) {
        // Mid-stroke: hold it. Re-selecting the condition already in flight
        // cancels any queued switch rather than queueing a no-op.
        pending = definition.id === active.id ? null : definition;
        return Object.freeze({
          requested: definition.id,
          condition: active.id,
          applied: false,
          deferred: pending !== null,
          pending: pending === null ? null : pending.id,
        });
      }

      if (definition.id === active.id) {
        return Object.freeze({
          requested: definition.id,
          condition: active.id,
          applied: false,
          deferred: false,
          pending: null,
        });
      }

      apply(definition, false);
      return Object.freeze({
        requested: definition.id,
        condition: active.id,
        applied: true,
        deferred: false,
        pending: null,
      });
    },

    /**
     * Latch the condition and the resolved context for one stroke. Called at
     * press, after FR-06 has resolved the context. Both values are kept: the
     * resolved one for the log (F-3), the matching one for the engine (A-4).
     *
     * @param {string | object} input the resolved context, or
     *   `{ resolvedContext | context, at }`
     * @returns {ConditionStroke} the latch, as an immutable copy
     */
    beginStroke(input) {
      if (stroke !== null) {
        throw new Error('beginStroke: a stroke is already in flight — call endStroke first');
      }
      const source = typeof input === 'string' ? { resolvedContext: input } : (input ?? {});
      const resolved = requireResolvedContext(
        source.resolvedContext ?? source.context,
        'beginStroke',
      );

      stroke = {
        condition: active.id,
        vocabulary: active.vocabulary,
        guide: active.guide,
        guideAllowed: active.guideAllowed,
        // F-3: recorded in all four conditions, identically.
        resolvedContext: resolved,
        // A-4: the fixed conditions match the page column instead.
        matchingContext: active.fixed ? FIXED_VOCABULARY_CONTEXT : resolved,
        startedAt: typeof source.at === 'number' ? source.at : now(),
        guideOnsetAt: null,
      };
      return snapshot();
    },

    /**
     * End the stroke — on execution or on abandonment alike (FR-16) — and land
     * any switch that was deferred while it ran.
     *
     * @returns {{stroke: ConditionStroke | null, condition: string, applied: string | null}}
     *   the finished latch, the condition now active, and the switch applied
     */
    endStroke() {
      const finished = snapshot();
      stroke = null;
      let applied = null;
      if (pending !== null) {
        applied = apply(pending, true);
        pending = null;
      }
      return Object.freeze({ stroke: finished, condition: active.id, applied });
    },

    /**
     * Ask whether a guide may be shown right now. This is the whole of FR-13
     * in this module: in A and C the answer is no for every dwell, however
     * long, and `onGuide` is never called — so no guide signal ever leaves the
     * model, let alone a rendered guide. Recognition is not consulted and not
     * affected either way.
     *
     * @param {object} [detail] free-form, e.g. `{ dwellMs, at }`; passed through
     * @returns {{allowed: boolean, reason: string, condition: string | null, onsetAt: number | null}}
     *   the decision
     */
    requestGuide(detail = {}) {
      const info = detail === null || typeof detail !== 'object' ? {} : detail;

      if (stroke === null) {
        return Object.freeze({
          allowed: false,
          reason: GUIDE_REFUSED_NO_STROKE,
          condition: active.id,
          onsetAt: null,
        });
      }
      if (!stroke.guideAllowed) {
        return Object.freeze({
          allowed: false,
          reason: GUIDE_REFUSED_ABSENT,
          condition: stroke.condition,
          onsetAt: null,
        });
      }
      if (stroke.guideOnsetAt !== null) {
        return Object.freeze({
          allowed: true,
          reason: GUIDE_ALREADY_OPEN,
          condition: stroke.condition,
          onsetAt: stroke.guideOnsetAt,
        });
      }

      // FR-17 field 11 is conditional (DECISIONS Q2): the onset exists only
      // where a guide was permitted and asked for.
      stroke.guideOnsetAt = typeof info.at === 'number' ? info.at : now();
      if (onGuide) {
        onGuide({
          ...info,
          condition: stroke.condition,
          resolvedContext: stroke.resolvedContext,
          matchingContext: stroke.matchingContext,
          onsetAt: stroke.guideOnsetAt,
        });
      }
      return Object.freeze({
        allowed: true,
        reason: GUIDE_PERMITTED,
        condition: stroke.condition,
        onsetAt: stroke.guideOnsetAt,
      });
    },

    /**
     * The command the stroke in flight would select for `tokens`, under the
     * latched condition. Identical to what the engine will resolve, because
     * both consult the same column.
     *
     * @param {ReadonlyArray<string>} tokens the token sequence
     * @returns {string | null} the command id, or null when nothing matches
     */
    matchFor(tokens) {
      if (stroke === null) return null;
      return commandIdFor(stroke.matchingContext, tokens);
    },

    /**
     * The vocabulary in force for the stroke in flight.
     *
     * @returns {ConditionVocabulary | null} the answer, or null when idle
     */
    getVocabulary() {
      if (stroke === null) return null;
      return vocabularyFor(stroke.condition, stroke.resolvedContext);
    },

    /**
     * What a guide would show for the stroke in flight — empty in A and C.
     * Permission only; Phase 4 renders.
     *
     * @param {ReadonlyArray<string>} [prefix] tokens consumed so far
     * @returns {object[]} reachable entries, or `[]`
     */
    guideEntries(prefix = []) {
      if (stroke === null || !stroke.guideAllowed) return [];
      return VOCABULARY_TRIE.reachableFrom(stroke.matchingContext, prefix);
    },
  });
}
