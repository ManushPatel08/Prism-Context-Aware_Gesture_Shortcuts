#!/usr/bin/env node
/**
 * PRISM privacy check — evidence for NFR-07 (P4-T4). Zero dependencies
 * (SRS NFR-09): no headless browser, no proxy, no capture tool.
 *
 * NFR-07 has three clauses and this file tests each one by running the real
 * modules, not by reading them:
 *
 *   1. NO NETWORK. Before a single module is touched, `fetch`,
 *      `XMLHttpRequest`, `WebSocket`, `EventSource`, `navigator.sendBeacon`,
 *      `Worker`, `importScripts`, `window.open` and `form.submit` are replaced
 *      with traps that **throw and record**. A whole session is then scripted
 *      through the real testbed — consent, four blocks of practice + 24 logged
 *      trials with real strokes through the real engine, the RTLX after each
 *      block, the SUS at the end, and the FR-19 export — with the real
 *      `createDomEffects` command effects, so the code path a participant
 *      drives is the code path audited. Any trap that fires is a violation and
 *      names its own stack.
 *   2. NO PII. The exported JSON is walked field by field. Every leaf is
 *      reported with its type, an example value and a verdict; every *string*
 *      value is checked against the closed vocabularies the source declares
 *      (`TRIAL_FIELDS`, the command table, the contexts, the conditions, the
 *      instruments, the questionnaire item ids) plus the `P-nn` label and ISO
 *      timestamps. Anything outside them is flagged as free text, because free
 *      text is the only place a name could ever land. A field may instead be
 *      declared **enumerated** (`ENUMERATED_FIELDS`): a closed set of permitted
 *      values, imported from the module that defines it. An enumerated field is
 *      *verified*, not exempted — every value seen at that path must be a member
 *      of its set, and one that is not is a FAIL that names the offending value.
 *      A negative control injects out-of-set values and proves the check bites.
 *   3. THE GATE. Starting without consent is attempted from five directions —
 *      the panel button, the trial engine, the logger, a refused consent, and a
 *      reload — and every one must fail.
 *
 * A static scan backs the runtime traps up: the stylesheets, the page and the
 * modules are searched for remote URLs, storage APIs and network calls, with
 * comments stripped first so a comment that merely names `fetch` is not
 * mistaken for a call to it.
 *
 * Output is deterministic: no wall-clock, no durations, no absolute paths. The
 * session clock is an injected counter, so two runs print the same bytes.
 *
 * Usage:
 *   node tools/audit/privacy.mjs           the full report, exit 1 on violation
 *   node tools/audit/privacy.mjs --json    the same findings as JSON
 *   node tools/audit/privacy.mjs --help
 */

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTEXTS } from '../../src/engine/context-resolver.js';
import { VOCABULARY, createDomEffects, getCommand } from '../../src/testbed/commands.js';
import { CONDITIONS } from '../../src/testbed/conditions.js';
import { EXPORT_SCHEMA, parseSessionExport } from '../../src/testbed/export.js';
import { GUIDE_TRIGGERS } from '../../src/testbed/guide.js';
import {
  CONDITIONAL_TRIAL_FIELDS,
  CONSENT_NOT_AFFIRMED,
  PHASES,
  TRIAL_FIELDS,
  createSessionLogger,
} from '../../src/testbed/logger.js';
import { TESTBED_ELEMENT_IDS, collectElements, createTestbed } from '../../src/testbed/main.js';
import { LOGGED_TRIALS_PER_BLOCK } from '../../src/testbed/panel.js';
import {
  INSTRUMENT_RTLX,
  INSTRUMENT_SUS,
  RTLX_SCALE_IDS,
  SUS_ITEM_IDS,
} from '../../src/testbed/questionnaires.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** @param {string} path repo-relative @returns {string} the file text */
function readRepo(path) {
  return readFileSync(resolve(PROJECT_ROOT, ...path.split('/')), 'utf8');
}

/* ------------------------------------------------------------------ *
 * 1 — the traps
 * ------------------------------------------------------------------ */

/** Every attempt any trap caught, in order. */
const escapes = [];
/** Local, non-network host calls worth naming in the report. */
const hostCalls = [];

/**
 * @param {string} name what was called
 * @param {unknown[]} args the arguments it was called with
 * @returns {Error} the error the trap throws
 */
function trapped(name, args) {
  const detail = args
    .map((arg) => (typeof arg === 'string' ? arg.slice(0, 120) : Object.prototype.toString.call(arg)))
    .join(', ');
  escapes.push({ api: name, detail, stack: (new Error(name).stack ?? '').split('\n').slice(2, 4).join(' | ') });
  return new Error(`NFR-07 trap: ${name}(${detail}) — study data must never leave the machine`);
}

/** Replace every egress API with something that throws. @returns {string[]} the trapped names */
function installTraps() {
  const installed = [];
  /**
   * @param {string} name the global to replace
   * @param {unknown} value the trap
   * @returns {void}
   */
  const define = (name, value) => {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    installed.push(name);
  };

  define('fetch', (...args) => {
    throw trapped('fetch', args);
  });
  define(
    'XMLHttpRequest',
    class {
      /** @param {...unknown} args open() arguments */
      open(...args) {
        throw trapped('XMLHttpRequest.open', args);
      }

      /** @param {...unknown} args send() arguments */
      send(...args) {
        throw trapped('XMLHttpRequest.send', args);
      }
    },
  );
  define(
    'WebSocket',
    class {
      /** @param {...unknown} args constructor arguments */
      constructor(...args) {
        throw trapped('new WebSocket', args);
      }
    },
  );
  define(
    'EventSource',
    class {
      /** @param {...unknown} args constructor arguments */
      constructor(...args) {
        throw trapped('new EventSource', args);
      }
    },
  );
  define(
    'Worker',
    class {
      /** @param {...unknown} args constructor arguments */
      constructor(...args) {
        throw trapped('new Worker', args);
      }
    },
  );
  define('importScripts', (...args) => {
    throw trapped('importScripts', args);
  });
  define('navigator', {
    sendBeacon: (...args) => {
      throw trapped('navigator.sendBeacon', args);
    },
    clipboard: {
      writeText: (text) => {
        hostCalls.push({ api: 'navigator.clipboard.writeText', detail: String(text).slice(0, 120) });
        return Promise.resolve();
      },
    },
    userAgent: 'node-audit',
  });
  return installed;
}

const TRAPPED_APIS = installTraps();

/* ------------------------------------------------------------------ *
 * 2 — a DOM shim, enough to run the real testbed
 * ------------------------------------------------------------------ */

const SECONDARY_BUTTON = 2;
const POINTER_ID = 7;
/** One token per 40 px step — past the 34 px threshold, once. */
const STEP_PX = 40;
const STEPS = Object.freeze({
  D: { dx: 0, dy: STEP_PX },
  U: { dx: 0, dy: -STEP_PX },
  L: { dx: -STEP_PX, dy: 0 },
  R: { dx: STEP_PX, dy: 0 },
});

/**
 * @param {object} doc the owning document
 * @param {string} tagName the tag
 * @param {string} id the element id
 * @returns {object} a minimal element
 */
function createElementShim(doc, tagName, id) {
  const attributes = new Map();
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();

  const element = {
    nodeType: 1,
    tagName: String(tagName).toUpperCase(),
    id,
    className: '',
    style: {},
    children: [],
    parentNode: null,
    parentElement: null,
    hidden: false,
    disabled: false,
    checked: false,
    value: '',
    textContent: '',
    scrollHeight: 4000,

    getAttribute: (name) => (attributes.has(name) ? attributes.get(name) : null),
    setAttribute: (name, value) => attributes.set(name, String(value)),
    removeAttribute: (name) => attributes.delete(name),
    hasAttribute: (name) => attributes.has(name),

    addEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    },
    dispatchEvent(event) {
      for (const handler of (listeners.get(event.type) ?? []).slice()) handler(event);
      return true;
    },
    /**
     * @param {string} type the event name
     * @param {object} [props] extra event properties
     * @returns {object} the event that was dispatched
     */
    fire(type, props = {}) {
      const event = { type, target: element, ...props };
      element.dispatchEvent(event);
      return event;
    },

    appendChild(child) {
      child.parentNode = element;
      child.parentElement = element;
      element.children.push(child);
      return child;
    },
    removeChild(child) {
      const index = element.children.indexOf(child);
      if (index >= 0) element.children.splice(index, 1);
      child.parentNode = null;
      child.parentElement = null;
      return child;
    },
    /** A form that tried to post would be an escape. @returns {never} */
    submit() {
      throw trapped('form.submit', [element.id]);
    },
    click() {
      element.fire('click');
    },
    focus() {
      doc.activeElement = element;
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 }),
  };
  return element;
}

/** @returns {object} a minimal document */
function createDocumentShim() {
  const byId = new Map();
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();

  const doc = {
    nodeType: 9,
    activeElement: null,
    body: null,
    documentElement: null,

    createElement: (tag) => createElementShim(doc, tag, ''),
    getElementById: (id) => byId.get(id) ?? null,

    addEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    },
    dispatchEvent(event) {
      for (const handler of (listeners.get(event.type) ?? []).slice()) handler(event);
      return true;
    },
    /**
     * @param {string} tag the tag name
     * @param {string} id the id to register
     * @returns {object} the element
     */
    make(tag, id) {
      const element = createElementShim(doc, tag, id);
      if (id) byId.set(id, element);
      return element;
    },
  };

  doc.documentElement = doc.make('html', '');
  doc.body = doc.make('body', '');
  doc.documentElement.appendChild(doc.body);
  return doc;
}

/** Tags that matter; everything else is a div. */
const SHIM_TAGS = Object.freeze({
  'testbed-content': 'main',
  'prompt-banner': 'header',
  'experimenter-panel': 'aside',
  'participant-index': 'input',
  'ordering-index': 'select',
  'practice-count': 'input',
  'consent-affirm': 'input',
  'condition-a': 'input',
  'condition-b': 'input',
  'condition-c': 'input',
  'condition-d': 'input',
  'panel-toggle': 'button',
  'consent-start': 'button',
  'start-practice': 'button',
  'start-block': 'button',
  'end-block': 'button',
  'export-button': 'button',
  'condition-confirm-apply': 'button',
  'condition-confirm-cancel': 'button',
  'recovery-expand': 'button',
  'recovery-cancel': 'button',
  'questionnaire-continue': 'button',
});

/**
 * Build a page shim and wire the real testbed into it.
 *
 * @param {object} [options] `{ realEffects }`
 * @returns {object} the harness
 */
function createHarness(options = {}) {
  const doc = createDocumentShim();
  for (const id of Object.values(TESTBED_ELEMENT_IDS)) {
    doc.body.appendChild(doc.make(SHIM_TAGS[id] ?? 'div', id));
  }
  doc.getElementById('practice-count').value = '4';
  doc.getElementById('ordering-index').value = '';
  doc.getElementById('condition-a').checked = true;

  const surface = doc.getElementById('testbed-content');
  surface.setAttribute('data-prism-context', 'page');

  const link = doc.make('a', 'audit-link');
  link.setAttribute('data-prism-context', 'link');
  link.setAttribute('href', '#glossary-accession');
  surface.appendChild(link);

  const image = doc.make('img', 'audit-image');
  image.setAttribute('data-prism-context', 'image');
  surface.appendChild(image);

  const paragraph = doc.make('p', 'audit-passage');
  surface.appendChild(paragraph);

  const exported = [];
  const win = {
    innerWidth: 1440,
    innerHeight: 900,
    /** @type {object | null} */
    selection: null,
    getSelection: () => win.selection,
    addEventListener() {},
    removeEventListener() {},
    setTimeout: () => 0,
    clearTimeout() {},
    scrollTo(...args) {
      hostCalls.push({ api: 'window.scrollTo', detail: JSON.stringify(args[0] ?? null) });
    },
    history: {
      go(delta) {
        hostCalls.push({ api: 'history.go', detail: String(delta) });
      },
    },
    open(...args) {
      throw trapped('window.open', args);
    },
    URL: {
      createObjectURL: () => 'blob:prism-audit',
      revokeObjectURL() {},
    },
  };

  let clock = 1_000;
  const now = () => (clock += 10);

  const effects = options.realEffects
    ? createDomEffects({ doc, win, nav: globalThis.navigator, openRealPages: false })
    : undefined;

  /** @type {{fn: Function} | null} */
  let guideTimer = null;
  const app = createTestbed({
    doc,
    win,
    elements: collectElements(doc),
    now,
    ...(effects === undefined ? {} : { effects }),
    guideEnv: {
      setTimer: (fn) => {
        guideTimer = { fn };
        return 1;
      },
      clearTimer: () => {
        guideTimer = null;
      },
    },
    exportEnv: {
      document: doc,
      url: win.URL,
      createBlob: (parts) => {
        exported.push(parts.join(''));
        return { parts };
      },
    },
  });

  /**
   * @param {string} context page / link / image / selection
   * @param {{x: number, y: number}} point where the press lands
   * @returns {object} the element to press on
   */
  function targetFor(context, point) {
    win.selection = null;
    if (context === 'link') return link;
    if (context === 'image') return image;
    if (context === 'selection') {
      win.selection = {
        isCollapsed: false,
        rangeCount: 1,
        toString: () => 'a selected passage',
        getRangeAt: () => ({
          collapsed: false,
          getClientRects: () => [
            { left: point.x - 40, right: point.x + 40, top: point.y - 10, bottom: point.y + 10 },
          ],
        }),
      };
      return paragraph;
    }
    return surface;
  }

  /**
   * @param {string} type the pointer event type
   * @param {object} options x, y, target, buttons
   * @returns {object} a synthetic pointer event
   */
  function pointerEvent(type, { x, y, target, buttons = 2 }) {
    const event = {
      type,
      target,
      pointerId: POINTER_ID,
      pointerType: 'mouse',
      button: SECONDARY_BUTTON,
      buttons,
      clientX: x,
      clientY: y,
      timeStamp: (clock += 5),
      defaultPrevented: false,
      preventDefault() {
        event.defaultPrevented = true;
      },
      getCoalescedEvents: () => (type === 'pointermove' ? [event] : []),
    };
    return event;
  }

  /**
   * Draw one right-drag: press, one step per token, release.
   *
   * @param {ReadonlyArray<string>} tokens the directions
   * @param {object} target the element under the press
   * @param {{x: number, y: number}} origin the press point
   * @param {boolean} [withDwell] hold still first, so the guide blooms
   * @returns {void}
   */
  function stroke(tokens, target, origin, withDwell = false) {
    let { x, y } = origin;
    surface.dispatchEvent(pointerEvent('pointerdown', { x, y, target }));
    if (withDwell) {
      surface.dispatchEvent(pointerEvent('pointermove', { x, y: y + 12, target }));
      for (let i = 0; i < 40 && guideTimer !== null && !app.guide.isVisible(); i += 1) {
        const pending = guideTimer;
        guideTimer = null;
        pending.fn();
      }
      y += 12;
    }
    for (const token of tokens) {
      x += STEPS[token].dx;
      y += STEPS[token].dy;
      surface.dispatchEvent(pointerEvent('pointermove', { x, y, target }));
    }
    surface.dispatchEvent(pointerEvent('pointerup', { x, y, target, buttons: 0 }));
  }

  /**
   * Answer the prompt on screen with the gesture it asks for.
   *
   * @param {boolean} withDwell whether to dwell first
   * @returns {object | null} the prompt that was answered
   */
  function answerPrompt(withDwell) {
    const prompt = app.trials.getPrompt();
    if (prompt === null) return null;
    const point = { x: 600, y: 400 };
    stroke(getCommand(prompt.command).tokens, targetFor(prompt.context, point), point, withDwell);
    return prompt;
  }

  /**
   * Answer and submit the questionnaire on screen.
   *
   * @param {number} value the answer for every item
   * @returns {Promise<object | null>} the verdict
   */
  async function answerQuestionnaire(value) {
    const form = app.getQuestionnaireForm();
    if (form === null) return null;
    const ids = form.getInstrument() === INSTRUMENT_RTLX ? RTLX_SCALE_IDS : SUS_ITEM_IDS;
    for (const id of ids) form.setAnswer(id, value);
    return form.submit();
  }

  return {
    app,
    doc,
    win,
    exported,
    surface,
    stroke,
    targetFor,
    answerPrompt,
    answerQuestionnaire,
    consent() {
      doc.getElementById('consent-affirm').checked = true;
      doc.getElementById('consent-start').fire('click');
    },
    identify(index) {
      const input = doc.getElementById('participant-index');
      input.value = String(index);
      input.fire('change');
    },
    click: (id) => doc.getElementById(id).fire('click'),
    text: (id) => String(doc.getElementById(id).textContent ?? ''),
  };
}

/* ------------------------------------------------------------------ *
 * 3 — the scripted session
 * ------------------------------------------------------------------ */

const PARTICIPANT_INDEX = 5;
const PRACTICE_TRIALS = 2;
const BLOCKS = 4;

/**
 * Run a whole session end to end through the real modules.
 *
 * @returns {Promise<object>} what happened
 */
async function runFullSession() {
  const harness = createHarness({ realEffects: true });
  const { app, doc } = harness;
  const timeline = [];

  harness.consent();
  timeline.push({ step: 'consent given', trials: app.logger.getTrialCount() });
  harness.identify(PARTICIPANT_INDEX);

  doc.getElementById('practice-count').value = String(PRACTICE_TRIALS);
  doc.getElementById('practice-count').fire('change');

  let strokes = 0;
  for (let block = 1; block <= BLOCKS; block += 1) {
    const condition = app.conditionModel.getCondition();
    harness.click('start-practice');
    while (app.trials.getPrompt() !== null) {
      harness.answerPrompt(true);
      strokes += 1;
    }
    harness.click('start-block');
    while (app.trials.getPrompt() !== null) {
      harness.answerPrompt(strokes % 3 === 0);
      strokes += 1;
    }
    const rtlx = await harness.answerQuestionnaire(55);
    timeline.push({
      step: `block ${block} (${condition}) + RTLX`,
      trials: app.logger.getTrialCount(),
      questionnaires: app.logger.getQuestionnaires().length,
      rtlxRecorded: rtlx?.recorded ?? false,
    });
    harness.click('questionnaire-continue');
    if (app.getQuestionnaireForm()?.getInstrument() === INSTRUMENT_SUS) {
      const sus = await harness.answerQuestionnaire(4);
      timeline.push({ step: 'SUS at session end', susRecorded: sus?.recorded ?? false });
      harness.click('questionnaire-continue');
    }
    // Protocol §9.1: export after every block, each file cumulative.
    harness.click('export-button');
  }

  const json = harness.exported[harness.exported.length - 1];
  const parsed = parseSessionExport(json);
  const summary = {
    strokes,
    timeline,
    trialCount: app.logger.getTrialCount(),
    loggedTrials: app.logger.getTrials().filter((trial) => trial.phase === 'test').length,
    questionnaires: app.logger.getQuestionnaires().map((record) => record.instrument),
    exports: harness.exported.length,
    bytes: json.length,
    parsed,
    hostCalls: hostCalls.slice(),
  };
  app.destroy();
  return summary;
}

/* ------------------------------------------------------------------ *
 * 4 — the consent gate
 * ------------------------------------------------------------------ */

/**
 * Attempt to start without consent, from every direction there is.
 *
 * @returns {object[]} one row per attempt
 */
function probeConsentGate() {
  const rows = [];

  // (a) The panel's own start buttons, on a fresh page.
  const harness = createHarness();
  const { app, doc } = harness;
  rows.push({
    attempt: 'the consent gate is showing on load',
    blocked: doc.getElementById('consent-gate').hidden === false,
    evidence: `#consent-gate hidden=${doc.getElementById('consent-gate').hidden}`,
  });
  harness.identify(PARTICIPANT_INDEX);
  harness.click('start-practice');
  rows.push({
    attempt: '"Start practice" pressed before consent',
    blocked: app.trials.getPrompt() === null && !app.isBlockRunning(),
    evidence: harness.text('panel-message').replace(/\s+/g, ' ').slice(0, 96) || '(no prompt, no block)',
  });
  harness.click('start-block');
  rows.push({
    attempt: '"Start logged block" pressed before consent',
    blocked: app.trials.getPrompt() === null && app.logger.getTrialCount() === 0,
    evidence: `${app.logger.getTrialCount()} trials written`,
  });

  // (b) A stroke on the page before consent writes nothing.
  const point = { x: 600, y: 400 };
  harness.stroke(['D'], harness.targetFor('page', point), point);
  rows.push({
    attempt: 'a full right-drag drawn before consent',
    blocked: app.logger.getTrialCount() === 0,
    evidence: `${app.logger.getTrialCount()} trials written`,
  });

  // (c) The consent checkbox left unticked.
  doc.getElementById('consent-affirm').checked = false;
  harness.click('consent-start');
  rows.push({
    attempt: '"Start session" with the box unticked',
    blocked: app.logger.hasConsent() === false && doc.getElementById('consent-gate').hidden === false,
    evidence: harness.text('consent-status').replace(/\s+/g, ' ').slice(0, 96),
  });

  // (d) The logger refuses directly, whatever the UI does.
  const logger = createSessionLogger({ now: () => 1 });
  logger.identify({ participantId: 1, orderingIndex: 1 });
  let loggerError = '(no error)';
  let loggerBlocked = false;
  try {
    logger.recordTrial({
      condition: 'A',
      phase: 'practice',
      promptedCommand: 'scroll-to-bottom',
      resolvedContext: 'page',
      tokens: ['D'],
      executedCommand: 'scroll-to-bottom',
      strokePath: [{ x: 1, y: 1, t: 1 }],
      captureStartAt: 1,
      releaseAt: 2,
    });
  } catch (error) {
    loggerBlocked = true;
    loggerError = error instanceof Error ? error.message : String(error);
  }
  rows.push({
    attempt: 'logger.recordTrial() called directly before consent',
    blocked: loggerBlocked && logger.getTrialCount() === 0,
    evidence: loggerError.slice(0, 96),
  });

  const refused = logger.recordConsent({ affirmed: false });
  rows.push({
    attempt: 'recordConsent({ affirmed: false })',
    blocked: refused.recorded === false && refused.reason === CONSENT_NOT_AFFIRMED,
    evidence: `recorded=${refused.recorded} reason=${refused.reason}`,
  });

  // (e) Consent does not persist: a fresh load starts closed again.
  harness.consent();
  const consentedGate = doc.getElementById('consent-gate').hidden;
  app.destroy();
  const reloaded = createHarness();
  rows.push({
    attempt: 'a reload after consent (crash recovery, protocol §9.1)',
    blocked:
      consentedGate === true &&
      reloaded.app.logger.hasConsent() === false &&
      reloaded.doc.getElementById('consent-gate').hidden === false,
    evidence: `gate closed after consent=${consentedGate}; fresh load hasConsent=${reloaded.app.logger.hasConsent()}`,
  });

  // An export taken before consent must carry nothing.
  reloaded.click('export-button');
  const emptyExport = reloaded.exported.length > 0 ? parseSessionExport(reloaded.exported[0]) : null;
  rows.push({
    attempt: 'export pressed before consent',
    blocked:
      emptyExport !== null && emptyExport.trials.length === 0 && emptyExport.session.consent === null,
    evidence:
      emptyExport === null
        ? '(no file written)'
        : `${emptyExport.trials.length} trials, consent=${JSON.stringify(emptyExport.session.consent)}`,
  });
  reloaded.app.destroy();

  return rows;
}

/* ------------------------------------------------------------------ *
 * 5 — the schema, field by field
 * ------------------------------------------------------------------ */

/** Key names that would be personal data if they ever appeared. */
const PII_KEY_PATTERNS = [
  /name/i,
  /mail/i,
  /\bip\b|ipaddr/i,
  /address/i,
  /postcode|zip/i,
  /phone|mobile|telephone/i,
  /dob|birth/i,
  /student|matric/i,
  /user(id|name)/i,
  /initials/i,
  /signature/i,
  /photo|image|camera|audio|video|screen(shot|record)/i,
  /cookie|session(id|token)|device|fingerprint/i,
  /geo|location|latitude|longitude/i,
  /comment|note|free ?text|remark/i,
];

/** Every string value the export is allowed to contain. @returns {Set<string>} */
function allowedStrings() {
  const allowed = new Set([
    EXPORT_SCHEMA,
    'session',
    'none',
    INSTRUMENT_RTLX,
    INSTRUMENT_SUS,
    ...TRIAL_FIELDS,
    ...PHASES,
    ...CONTEXTS,
    ...CONDITIONS.map((condition) => condition.id ?? condition),
    ...VOCABULARY.map((entry) => entry.command),
    ...VOCABULARY.flatMap((entry) => entry.tokens),
    ...RTLX_SCALE_IDS,
    ...SUS_ITEM_IDS,
  ]);
  for (const letter of ['A', 'B', 'C', 'D']) allowed.add(letter);
  return allowed;
}

/**
 * Fields declared with a **closed set of permitted values**.
 *
 * This is not an exemption list. A field named here is held to a *stricter*
 * standard than the free-text heuristic it replaces: the heuristic only asks
 * "does this string look like a vocabulary word?", whereas an enumerated field
 * must have **every** value it carries be a member of its declared set, and any
 * value outside it is a FAIL that prints the offending value.
 *
 * The sets are imported from the modules that define them — never retyped —
 * so a vocabulary that gains a member in source cannot drift away from the one
 * this audit checks. Nothing here is added to `allowedStrings()`: `press-hold`
 * is permitted at `trials[].guideTrigger` and nowhere else in the file, so a
 * trigger name appearing in some other field would still be flagged.
 *
 * `nullable` is read from `CONDITIONAL_TRIAL_FIELDS` rather than asserted here,
 * so FR-17's "conditional" list stays the single source of what may be empty.
 */
const ENUMERATED_FIELDS = Object.freeze([
  {
    path: 'trials[].guideTrigger',
    field: 'guideTrigger',
    values: GUIDE_TRIGGERS,
    source: 'GUIDE_TRIGGERS, src/testbed/guide.js',
  },
]);

/** The declarations above, indexed by field path. */
const ENUM_BY_PATH = new Map(
  ENUMERATED_FIELDS.map((entry) => [
    entry.path,
    {
      ...entry,
      permitted: new Set(entry.values),
      nullable: CONDITIONAL_TRIAL_FIELDS.includes(entry.field),
      nullSource: 'CONDITIONAL_TRIAL_FIELDS, src/testbed/logger.js',
    },
  ]),
);

/**
 * Classify one value of an enumerated field.
 *
 * @param {string} path the field path, array indices collapsed to `[]`
 * @param {unknown} value the value at that path
 * @returns {{verdict: string, why: string} | null} null when the path is not enumerated
 */
function classifyEnumValue(path, value) {
  const declared = ENUM_BY_PATH.get(path);
  if (declared === undefined) return null;
  const set = [...declared.permitted].join(' | ');
  if (value === null) {
    return declared.nullable
      ? {
          verdict: 'PASS',
          why: `a null — ${declared.field} is conditional (${declared.nullSource}); no guide bloomed`,
        }
      : { verdict: 'FAIL', why: `empty, but ${declared.field} is not a conditional field` };
  }
  if (typeof value === 'string' && declared.permitted.has(value)) {
    return {
      verdict: 'PASS',
      why: `verified value by value against the closed set {${set}} declared in ${declared.source}`,
    };
  }
  return {
    verdict: 'FAIL',
    why: `${JSON.stringify(value)} is outside the declared set {${set}} (${declared.source})`,
  };
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const PARTICIPANT_LABEL_RE = /^P-\d{2,}$/;
const EXPORT_LABEL_RE = /^[a-z0-9-]+$/;

/**
 * Walk the export and classify every leaf.
 *
 * @param {object} payload the parsed export
 * @returns {{fields: object[], enums: object[]}} one row per distinct field
 *   path, plus one row per declared enumerated field with what it was verified
 *   against and what was actually seen
 */
function reviewSchema(payload) {
  const allowed = allowedStrings();
  /** @type {Map<string, object>} */
  const fields = new Map();
  /** Observations per enumerated path: what turned up, and what fell outside. */
  const enums = new Map(
    [...ENUM_BY_PATH.entries()].map(([path, declared]) => [
      path,
      { declared, seen: new Map(), nulls: 0, outside: [] },
    ]),
  );

  /**
   * @param {string} path the enumerated field path
   * @param {unknown} value the value seen there
   * @param {string} verdict this value's verdict
   * @returns {void}
   */
  function observeEnum(path, value, verdict) {
    const record = enums.get(path);
    if (record === undefined) return;
    if (value === null && verdict === 'PASS') {
      record.nulls += 1;
      return;
    }
    if (verdict !== 'PASS') {
      record.outside.push(String(JSON.stringify(value)).slice(0, 40));
      return;
    }
    const key = String(value);
    record.seen.set(key, (record.seen.get(key) ?? 0) + 1);
  }

  /**
   * @param {string} path the field path, with array indices collapsed to `[]`
   * @param {unknown} value the value
   * @returns {void}
   */
  function visit(path, value) {
    if (Array.isArray(value)) {
      for (const item of value) visit(`${path}[]`, item);
      if (value.length === 0) {
        note(path, 'array', '(empty)', 'PASS', 'an empty list — an abandoned stroke emits no tokens');
      }
      return;
    }
    if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        const child = path === '' ? key : `${path}.${key}`;
        const offending = PII_KEY_PATTERNS.find((pattern) => pattern.test(key));
        if (offending !== undefined && !/^participantLabel$|^instrument$|^schema/.test(key)) {
          note(child, typeof item, String(item).slice(0, 40), 'FAIL', `key name matches ${offending}`);
        }
        visit(child, item);
      }
      return;
    }
    const type = value === null ? 'null' : typeof value;
    // The export stamps itself with the host clock. The value is checked, but
    // it is not printed, so two runs of this tool produce the same bytes.
    const wallClock = path === 'exportedAt' || path === 'exportedAtIso';
    // A field declared as an enum is checked against its own set — a stronger
    // test than the free-text heuristic below, and one no other field gets.
    const enumerated = classifyEnumValue(path, value);
    if (enumerated !== null) {
      observeEnum(path, value, enumerated.verdict);
      note(path, type, String(value).slice(0, 40), enumerated.verdict, enumerated.why);
      return;
    }
    if (type === 'string') {
      const text = String(value);
      let verdict = 'FAIL';
      let why = 'free text — a person could be named here';
      if (allowed.has(text)) {
        verdict = 'PASS';
        why = 'a value from a closed vocabulary declared in source';
      } else if (ISO_RE.test(text)) {
        verdict = 'PASS';
        why = 'an ISO timestamp';
      } else if (PARTICIPANT_LABEL_RE.test(text)) {
        verdict = 'PASS';
        why = 'the opaque P-nn index — the only identity NFR-07 allows';
      } else if (EXPORT_LABEL_RE.test(text) && path.endsWith('label')) {
        verdict = 'PASS';
        why = 'the §9.1 file label, reduced to [a-z0-9-]';
      }
      note(path, type, wallClock ? '(host clock)' : text.slice(0, 40), verdict, why);
      return;
    }
    note(
      path,
      type,
      wallClock ? '(host clock)' : String(value).slice(0, 40),
      'PASS',
      type === 'number' ? 'a number — an index, a count, a coordinate or a timestamp' : `a ${type}`,
    );
  }

  /**
   * @param {string} path the field path
   * @param {string} type the value type
   * @param {string} example an example value
   * @param {string} verdict PASS or FAIL
   * @param {string} why the reason
   * @returns {void}
   */
  function note(path, type, example, verdict, why) {
    const existing = fields.get(path);
    if (existing === undefined) {
      fields.set(path, {
        path,
        types: new Set([type]),
        example,
        verdict,
        why,
        count: 1,
        distinct: new Set([example]),
      });
      return;
    }
    existing.count += 1;
    existing.types.add(type);
    if (existing.distinct.size < 6) existing.distinct.add(example);
    // A field that is sometimes null and sometimes a number is a number field
    // that may be empty — FR-17's one conditional value.
    if (type !== 'null' && existing.why.startsWith('a null')) existing.why = why;
    if (verdict === 'FAIL') {
      existing.verdict = 'FAIL';
      existing.why = why;
      existing.example = example;
    }
  }

  visit('', payload);
  return {
    fields: [...fields.values()].map((field) => ({
      ...field,
      type: [...field.types].sort().join(' | '),
      types: undefined,
      distinct: [...field.distinct].slice(0, 4).join(' | '),
    })),
    enums: [...enums.values()].map((record) => ({
      path: record.declared.path,
      set: [...record.declared.permitted].join(' | '),
      source: record.declared.source,
      nullable: record.declared.nullable,
      values: [...record.seen.entries()].map(([value, count]) => `${value} x${count}`).join(', ') || '(none)',
      nulls: record.nulls,
      checked: [...record.seen.values()].reduce((sum, count) => sum + count, 0) + record.nulls + record.outside.length,
      outside: record.outside,
    })),
  };
}

/* ------------------------------------------------------------------ *
 * 5b — the negative control: prove the enum check bites
 * ------------------------------------------------------------------ */

/**
 * Values no declared set contains. The first is the thing NFR-07 exists to
 * keep out; the rest are near-misses that a looser check would wave through.
 */
const OUT_OF_SET_VALUES = Object.freeze(['Rebecca Whitfield', 'PRESS-HOLD', 'press_hold', '', 7]);

/**
 * Inject out-of-set values and confirm the checker fails on every one.
 *
 * Two levels: each value is put through `classifyEnumValue` directly, and one
 * is spliced into a copy of the real export and taken through the whole
 * `reviewSchema` walk, so the end-to-end path is proved and not just the unit.
 *
 * @param {object} payload the parsed export from the scripted session
 * @returns {object[]} one row per injected value
 */
function probeEnumGuard(payload) {
  const rows = [];
  for (const declared of ENUM_BY_PATH.values()) {
    for (const value of declared.permitted) {
      const verdict = classifyEnumValue(declared.path, value)?.verdict ?? '(not enumerated)';
      rows.push({
        path: declared.path,
        injected: JSON.stringify(value),
        expected: 'PASS',
        got: verdict,
        held: verdict === 'PASS',
        note: 'a declared member of the set',
      });
    }
    const nullVerdict = classifyEnumValue(declared.path, null)?.verdict ?? '(not enumerated)';
    const nullExpected = declared.nullable ? 'PASS' : 'FAIL';
    rows.push({
      path: declared.path,
      injected: 'null',
      expected: nullExpected,
      got: nullVerdict,
      held: nullVerdict === nullExpected,
      note: declared.nullable ? `conditional per ${declared.nullSource}` : 'not a conditional field',
    });
    for (const value of OUT_OF_SET_VALUES) {
      const result = classifyEnumValue(declared.path, value);
      rows.push({
        path: declared.path,
        injected: JSON.stringify(value),
        expected: 'FAIL',
        got: result?.verdict ?? '(not enumerated)',
        held: result?.verdict === 'FAIL',
        note: (result?.why ?? '').slice(0, 64),
      });
    }
  }

  // End to end: a name spliced into a real trial must surface as a FAIL row
  // carrying the offending value, through the same walk the report prints.
  const first = ENUMERATED_FIELDS[0];
  const tampered = JSON.parse(JSON.stringify(payload));
  tampered.trials[0][first.field] = OUT_OF_SET_VALUES[0];
  const row = reviewSchema(tampered).fields.find((field) => field.path === first.path);
  rows.push({
    path: first.path,
    injected: `${JSON.stringify(OUT_OF_SET_VALUES[0])} spliced into trials[0]`,
    expected: 'FAIL',
    got: row?.verdict ?? '(field vanished)',
    held: row?.verdict === 'FAIL' && String(row?.why ?? '').includes(OUT_OF_SET_VALUES[0]),
    note: String(row?.why ?? '').slice(0, 64),
  });
  return rows;
}

/* ------------------------------------------------------------------ *
 * 6 — the static scan
 * ------------------------------------------------------------------ */

/** Files the scan reads. */
const SCANNED = Object.freeze([
  'src/testbed/index.html',
  'src/testbed/testbed.css',
  'src/testbed/guide.css',
  'src/testbed/main.js',
  'src/testbed/panel.js',
  'src/testbed/logger.js',
  'src/testbed/export.js',
  'src/testbed/commands.js',
  'src/testbed/conditions.js',
  'src/testbed/trial-engine.js',
  'src/testbed/questionnaires.js',
  'src/testbed/ordering.js',
  'src/testbed/guide.js',
  'src/testbed/guide-prune.js',
  'src/testbed/instrumentation.js',
  'src/engine/engine.js',
  'src/engine/tokenizer.js',
  'src/engine/trie.js',
  'src/engine/trigger-controller.js',
  'src/engine/context-resolver.js',
]);

/** What the scan looks for, with comments already stripped. */
const FORBIDDEN_PATTERNS = Object.freeze([
  ['network call', /\bfetch\s*\(|\bnew\s+XMLHttpRequest|sendBeacon\s*\(|new\s+WebSocket|new\s+EventSource|new\s+Worker\b/],
  ['remote URL', /(?:src|href|url)\s*[=(]\s*['"(]?https?:\/\//i],
  ['remote import', /@import\s+(?:url\()?['"]?https?:\/\//i],
  ['persistent storage', /localStorage|sessionStorage|indexedDB|document\.cookie/],
  ['telemetry or analytics', /analytics|gtag\(|dataLayer|googletagmanager|sentry|posthog|mixpanel/i],
  ['extension messaging', /chrome\.runtime|browser\.runtime|postMessage\s*\(/],
]);

/**
 * @param {string} path the file path
 * @param {string} text its contents
 * @returns {string} the text with comments removed
 */
function stripComments(path, text) {
  if (path.endsWith('.html')) return text.replace(/<!--[\s\S]*?-->/g, '');
  if (path.endsWith('.css')) return text.replace(/\/\*[\s\S]*?\*\//g, '');
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
}

/** @returns {object[]} one row per file/pattern hit, plus a clean summary row */
function staticScan() {
  const rows = [];
  const hits = new Map(FORBIDDEN_PATTERNS.map(([what]) => [what, []]));
  for (const path of SCANNED) {
    const stripped = stripComments(path, readRepo(path));
    for (const [what, pattern] of FORBIDDEN_PATTERNS) {
      const match = pattern.exec(stripped);
      if (match === null) continue;
      const line = stripped.slice(0, match.index).split('\n').length;
      hits.get(what).push(`${path}:${line} ${match[0].slice(0, 48)}`);
    }
  }
  for (const [what, found] of hits) {
    rows.push({
      verdict: found.length === 0 ? 'PASS' : 'FAIL',
      file: `${SCANNED.length} files`,
      what,
      evidence: found.length === 0 ? '0 hits' : found.join('; ').slice(0, 96),
    });
  }
  // The one sanctioned egress: a blob URL and an anchor click (FR-19).
  const exportText = stripComments('src/testbed/export.js', readRepo('src/testbed/export.js'));
  rows.push({
    verdict: /createObjectURL/.test(exportText) ? 'PASS' : 'FAIL',
    file: 'src/testbed/export.js',
    what: 'the only data path out',
    evidence: 'Blob -> createObjectURL -> anchor.click() -> revokeObjectURL — a local file, no request',
  });
  return rows;
}

/* ------------------------------------------------------------------ *
 * 7 — the extension scan (F-10)
 * ------------------------------------------------------------------ *
 * The testbed scan above is NFR-07's evidence and is left exactly as it was.
 * The MV3 demonstrator in `src/extension/` is scanned here, separately,
 * because its rules differ: `chrome.runtime` messaging and
 * `chrome.storage.local` are how an extension works (docs/extension/PRIVACY.md
 * §2–§4), so the testbed's "extension messaging" rule cannot apply. What must
 * never appear is **network egress**. The detectors are the testbed's own
 * `FORBIDDEN_PATTERNS` entries, reused by name, plus the two the extension
 * adds (a remote `importScripts` and a bare remote literal).
 *
 * Opening a page the user asked for is navigation, not egress, but it is still
 * the only way anything leaves the machine, so it is allowlisted by name, by
 * file, and — for hosts — by the constant that carries it. Anything else fails.
 *
 * One egress call is allowlisted (W-T20): copy image's `fetch` of the image the
 * user gestured on, confined by file, by enclosing function and by call shape,
 * and to a single occurrence. Every other `fetch` still fails, and the
 * negative control injects two to prove it. W-T39 adds one `fetch` that is not
 * egress at all — content.js reading the extension's own `testbed/guide.css`
 * by `chrome.runtime.getURL` — confined the same way, with three injections.
 *
 * W-T43 adds one host carried by HTML rather than by a constant: the options
 * page's "Rate or review PRISM" link to the Chrome Web Store. A plain `<a>`
 * the user clicks is navigation, but its `href="https://…"` also trips the
 * `remote URL` detector, so both hits are excused only inside that one
 * anchor: in options.html, inside its `href` value, with exactly that address,
 * `target="_blank"`, `rel="noopener noreferrer"` and no `ping`, and once.
 * Five injections prove each of those still fails.
 */

const EXTENSION_DIR = 'src/extension';

/**
 * Every `.js` and `.html` file under `src/extension/`, enumerated rather than
 * listed so a file added later is scanned without editing this tool.
 *
 * @param {string} [dir] repo-relative directory
 * @returns {string[]} repo-relative paths, sorted
 */
function listExtensionFiles(dir = EXTENSION_DIR) {
  const found = [];
  for (const entry of readdirSync(resolve(PROJECT_ROOT, ...dir.split('/')), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) found.push(...listExtensionFiles(path));
    else if (entry.isFile() && /\.(?:js|html)$/.test(entry.name)) found.push(path);
  }
  return found.sort();
}

/** A relative static `import … from '…'`, `export … from '…'` or bare `import '…'`. */
const RELATIVE_IMPORT =
  /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]|\bimport\s*['"](\.{1,2}\/[^'"]+)['"]/g;

/**
 * The shared engine/testbed modules the extension actually loads: the
 * manifest's web-accessible resources plus every relative import reachable
 * from the extension's own files. They carry the two allowlisted hosts.
 *
 * @param {string[]} extensionFiles the enumerated extension files
 * @param {(path: string) => string} read the file reader
 * @returns {string[]} repo-relative paths outside `src/extension/`, sorted
 */
function listSharedModules(extensionFiles, read) {
  const manifest = JSON.parse(read('src/manifest.json'));
  const queue = [...extensionFiles];
  for (const block of manifest.web_accessible_resources ?? []) {
    for (const resource of block.resources ?? []) {
      if (/\.(?:js|css)$/.test(resource)) queue.push(`src/${resource}`);
    }
  }
  const seen = new Set();
  while (queue.length > 0) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    seen.add(path);
    if (!path.endsWith('.js')) continue;
    for (const match of stripComments(path, read(path)).matchAll(RELATIVE_IMPORT)) {
      queue.push(posix.join(posix.dirname(path), match[1] ?? match[2]));
    }
  }
  return [...seen].filter((path) => !path.startsWith(`${EXTENSION_DIR}/`)).sort();
}

/** @param {string} what a FORBIDDEN_PATTERNS name @returns {Array} that entry, reused unchanged */
function forbidden(what) {
  const entry = FORBIDDEN_PATTERNS.find(([name]) => name === what);
  if (entry === undefined) throw new Error(`privacy: no FORBIDDEN_PATTERNS entry named ${what}`);
  return entry;
}

/** Programmatic egress. Any hit in an extension file or a module it loads is a FAIL. */
const EXTENSION_EGRESS_PATTERNS = Object.freeze([
  forbidden('network call'),
  forbidden('remote URL'),
  forbidden('remote import'),
  forbidden('telemetry or analytics'),
  ['remote importScripts', /\bimportScripts\s*\(\s*(?:['"`](?:[a-z][a-z0-9+.-]*:|\/\/)|[^'"`\s])/i],
]);

/**
 * Anything that sends the browser somewhere. Run over the extension's own
 * files; every hit must match an allowlist entry. The shared modules are held
 * to the egress and remote-host rules instead: their one opener, `win.open` in
 * commands.js, is reached from the extension only for a `blob:` URL of inline
 * SVG markup, because commands-bridge.js routes every real address through
 * `chrome.tabs.create`.
 */
const NAVIGATION_API =
  /\b(?:chrome|browser)\s*\.\s*(?:tabs|windows)\s*\.\s*(?:create|update|duplicate)\s*\(|\.open\s*(?:\?\.)?\s*\(|\blocation\s*\.\s*(?:assign|replace)\s*\(|\blocation(?:\s*\.\s*href)?\s*=(?!=)|\.submit\s*\(|\b(?:chrome|browser)\s*\.\s*downloads\s*\.\s*download\s*\(/g;

/** Any absolute remote URL literal. Every hit must match an allowlisted host. */
const REMOTE_LITERAL = /\b(?:https?|wss?|ftp):\/\/([^\s'"`/?#)\\]+)/gi;

/** The options page's one outbound link (W-T43), hard-coded: an unpacked copy has another runtime id. */
const STORE_REVIEWS_URL = 'https://chromewebstore.google.com/detail/dffefhigobgkdlfhgcogefngbkffkphn/reviews';

/**
 * The extension's only sanctioned ways off the page. Narrow on purpose: a
 * name, the files it may appear in, and — for a host — the constant whose
 * declaration must carry it, or (HTML) the exact `href` of the one plain
 * new-tab link that may carry it. Anything not matched here fails the scan.
 */
const EXTENSION_NAVIGATION_ALLOWLIST = Object.freeze([
  {
    kind: 'api',
    name: 'chrome.tabs.create',
    files: ['src/extension/background.js'],
    reason: 'user-drawn link/page gestures open a tab via the service worker — docs/extension/PRIVACY.md §3–§4',
  },
  {
    kind: 'api',
    name: 'chrome.windows.create',
    files: ['src/extension/background.js'],
    reason: 'the user-drawn "open link in new window" gesture — docs/extension/PRIVACY.md §3–§4',
  },
  {
    kind: 'api',
    name: 'chrome.downloads.download',
    files: ['src/extension/background.js'],
    reason: 'image D (Save image) saves the gestured image to the Downloads folder — docs/extension/PRIVACY.md §3',
  },
  {
    kind: 'egress',
    name: 'fetch',
    pattern: 'network call',
    files: ['src/extension/background.js'],
    within: 'fetchImageAsPng',
    call: 'fetch(imageUrl,',
    max: 1,
    reason: 'image L (Copy image) re-fetches the gestured image once; bytes go only to the local clipboard — docs/extension/PRIVACY.md §5',
  },
  {
    // W-T39: not network egress — the target is the extension's own packaged
    // stylesheet, by chrome.runtime.getURL, from the content script only.
    kind: 'egress',
    name: 'fetch (own stylesheet)',
    pattern: 'network call',
    files: ['src/extension/content.js'],
    within: 'readGuideStyles',
    call: "fetch(chrome.runtime.getURL('testbed/guide.css'))",
    max: 1,
    reason: "content.js reads its own extension's testbed/guide.css once per page (a chrome-extension:// URL; nothing leaves the machine) — W-T39",
  },
  {
    kind: 'host',
    name: 'en.wiktionary.org',
    files: ['src/testbed/commands.js'],
    constant: 'DEFINE_URL_TEMPLATE',
    reason: 'selection D (Define), opened because content.js sets openRealPages: true — docs/extension/PRIVACY.md §6',
  },
  {
    kind: 'host',
    name: 'duckduckgo.com',
    files: ['src/testbed/commands.js'],
    constant: 'SEARCH_URL_TEMPLATE',
    reason: 'selection U (Search this), opened because content.js sets openRealPages: true — docs/extension/PRIVACY.md §6',
  },
  {
    kind: 'host',
    name: 'chromewebstore.google.com',
    files: ['src/extension/options.html'],
    anchor: STORE_REVIEWS_URL,
    max: 1,
    reason: "the options page's \"Rate or review PRISM\" link: a plain new-tab link the user clicks; the extension sends nothing — docs/extension/PRIVACY.md §6 (W-T43)",
  },
]);

/**
 * @param {string} text stripped source
 * @param {number} index a match offset
 * @returns {number} the 1-based line
 */
function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

/**
 * `stripComments`, but keeping every newline so a reported line number is the
 * line in the file on disk.
 *
 * @param {string} path the file path
 * @param {string} text its contents
 * @returns {string} the text with comments blanked
 */
function stripKeepingLines(path, text) {
  const blank = (comment) => comment.replace(/[^\n]/g, '');
  if (path.endsWith('.html')) return text.replace(/<!--[\s\S]*?-->/g, blank);
  if (path.endsWith('.css')) return text.replace(/\/\*[\s\S]*?\*\//g, blank);
  return text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/^[ \t]*\/\/.*$/gm, '');
}

/**
 * Whether `index` lies inside the body of the top-level function `name` —
 * from its declaration to the first `}` at column 0 after it.
 *
 * @param {string} text stripped source
 * @param {number} index a match offset
 * @param {string} name the function name
 * @returns {boolean} whether the offset is inside that function
 */
function insideFunction(text, index, name) {
  const declaration = new RegExp(`\\b(?:async\\s+)?function\\s+${name}\\s*\\(`).exec(text);
  if (declaration === null) return false;
  const end = text.indexOf('\n}', declaration.index);
  return index > declaration.index && (end === -1 || index < end);
}

/**
 * The egress allowlist entry a hit matches, if any: right detector, right
 * file, inside the named function, and the exact call shape.
 *
 * @param {string} what the detector name
 * @param {string} path the file
 * @param {string} text stripped source
 * @param {number} index the hit offset
 * @returns {object | undefined} the entry
 */
function egressEntryFor(what, path, text, index) {
  return EXTENSION_NAVIGATION_ALLOWLIST.find(
    (item) =>
      item.kind === 'egress' &&
      item.pattern === what &&
      item.files.includes(path) &&
      insideFunction(text, index, item.within) &&
      text.slice(index, index + 80).replace(/\s+/g, '').startsWith(item.call),
  );
}

/**
 * The `href` of the plain new-tab link a hit sits in, if any. HTML only. The
 * hit must lie inside the `href="…"` attribute itself (so a `ping` or `src`
 * on the same tag is never excused), of an `<a>` tag with `target="_blank"`,
 * `rel` naming both `noopener` and `noreferrer`, and no `ping` attribute.
 * Anything it cannot parse returns null, which fails closed.
 *
 * @param {string} path the file
 * @param {string} text stripped source
 * @param {number} index the hit offset
 * @returns {string | null} the link's href
 */
function plainLinkAt(path, text, index) {
  if (!path.endsWith('.html')) return null;
  const start = text.lastIndexOf('<', index);
  const end = text.indexOf('>', index);
  if (start < 0 || end < 0 || text.lastIndexOf('>', index - 1) > start) return null;
  const tag = text.slice(start, end + 1);
  if (!/^<a\s/i.test(tag) || /\sping\s*=/i.test(tag)) return null;
  const attributes = new Map();
  let href = null;
  for (const match of tag.matchAll(/\s([a-z-]+)\s*=\s*"([^"]*)"/gi)) {
    const name = match[1].toLowerCase();
    attributes.set(name, match[2]);
    const from = start + match.index;
    if (name === 'href' && index >= from && index < from + match[0].length) href = match[2];
  }
  const rel = (attributes.get('rel') ?? '').toLowerCase().split(/\s+/);
  if (attributes.get('target') !== '_blank' || !rel.includes('noopener') || !rel.includes('noreferrer')) return null;
  return href;
}

/**
 * Whether a remote-host hit is carried the way its entry says: on the line
 * declaring the named constant, or as the exact href of a plain new-tab link.
 *
 * @param {object} item the host entry
 * @param {string} path the file
 * @param {string} text stripped source
 * @param {string} lineText the stripped line the hit is on
 * @param {number} index the hit offset
 * @returns {boolean} whether the entry's carrier holds the hit
 */
function hostCarried(item, path, text, lineText, index) {
  if (item.constant !== undefined) return new RegExp(`\\bconst\\s+${item.constant}\\s*=`).test(lineText);
  return item.anchor !== undefined && plainLinkAt(path, text, index) === item.anchor;
}

/**
 * The host entry whose allowlisted link a `remote URL` hit is the `href=` of.
 * That hit is excused without being counted: the same link's host hit is the
 * one counted against `max`.
 *
 * @param {string} what the detector name
 * @param {string} path the file
 * @param {string} text stripped source
 * @param {number} index the hit offset
 * @returns {object | undefined} the entry
 */
function linkEntryFor(what, path, text, index) {
  if (what !== 'remote URL') return undefined;
  const href = plainLinkAt(path, text, index);
  return EXTENSION_NAVIGATION_ALLOWLIST.find(
    (item) => item.kind === 'host' && item.anchor !== undefined && item.anchor === href && item.files.includes(path),
  );
}

/**
 * Scan the extension. `read` is injectable so the negative control can feed
 * it an in-memory copy; the files on disk are never written.
 *
 * @param {(path: string) => string} [read] the file reader
 * @returns {object} the findings
 */
function extensionScan(read = readRepo) {
  const files = listExtensionFiles();
  const shared = listSharedModules(files, read);
  const egress = new Map(EXTENSION_EGRESS_PATTERNS.map(([what]) => [what, []]));
  const unlistedNavigation = [];
  const unlistedHosts = [];
  const allowed = new Map(EXTENSION_NAVIGATION_ALLOWLIST.map((entry) => [entry.name, []]));

  for (const path of [...files, ...shared]) {
    const stripped = stripKeepingLines(path, read(path));
    const lines = stripped.split('\n');
    const ownFile = path.startsWith(`${EXTENSION_DIR}/`);
    for (const [what, pattern] of EXTENSION_EGRESS_PATTERNS) {
      // Every hit, not just the first: one allowlisted call must not hide a second.
      const every = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
      for (const match of stripped.matchAll(every)) {
        const where = `${path}:${lineOf(stripped, match.index)}`;
        const entry = ownFile ? egressEntryFor(what, path, stripped, match.index) : undefined;
        const link = ownFile && entry === undefined ? linkEntryFor(what, path, stripped, match.index) : undefined;
        if (entry !== undefined) allowed.get(entry.name).push(where);
        else if (link === undefined) egress.get(what).push(`${where} ${match[0].slice(0, 48)}`);
      }
    }
    for (const match of ownFile ? stripped.matchAll(NAVIGATION_API) : []) {
      const name = match[0].replace(/[\s(]/g, '');
      const where = `${path}:${lineOf(stripped, match.index)}`;
      const entry = EXTENSION_NAVIGATION_ALLOWLIST.find(
        (item) => item.kind === 'api' && item.name === name && item.files.includes(path),
      );
      if (entry === undefined) unlistedNavigation.push(`${where} ${match[0].slice(0, 48)}`);
      else allowed.get(entry.name).push(where);
    }
    for (const match of stripped.matchAll(REMOTE_LITERAL)) {
      const host = match[1].toLowerCase();
      const line = lineOf(stripped, match.index);
      const where = `${path}:${line}`;
      const entry = EXTENSION_NAVIGATION_ALLOWLIST.find(
        (item) =>
          item.kind === 'host' &&
          item.name === host &&
          item.files.includes(path) &&
          hostCarried(item, path, stripped, lines[line - 1], match.index),
      );
      if (entry === undefined) unlistedHosts.push(`${where} ${match[0].slice(0, 48)}`);
      else allowed.get(entry.name).push(where);
    }
  }

  const label = `${files.length} ext + ${shared.length} shared`;
  const row = (what, found) => ({
    verdict: found.length === 0 ? 'PASS' : 'FAIL',
    file: label,
    what,
    evidence: found.length === 0 ? '0 hits' : found.join('; ').slice(0, 96),
  });
  const rows = [...egress].map(([what, found]) => row(what, found));
  rows.push(row('navigation API not allowlisted', unlistedNavigation));
  rows.push(row('remote host not allowlisted', unlistedHosts));
  rows.push(
    row(
      'allowlisted egress beyond its count',
      EXTENSION_NAVIGATION_ALLOWLIST.filter(
        (entry) => Number.isInteger(entry.max) && allowed.get(entry.name).length > entry.max,
      ).map((entry) => `${entry.name} x${allowed.get(entry.name).length} (max ${entry.max}): ${allowed.get(entry.name).join(', ')}`),
    ),
  );

  return {
    files,
    shared,
    rows,
    egressApis: [...egress.values()].reduce((sum, found) => sum + found.length, 0),
    unlistedNavigation,
    unlistedHosts,
    allowlist: EXTENSION_NAVIGATION_ALLOWLIST.map((entry) => ({ ...entry, foundAt: allowed.get(entry.name) })),
    failures: rows.filter((item) => item.verdict !== 'PASS').length,
  };
}

/** The injections the negative control makes, each into an in-memory copy only. */
const EXTENSION_INJECTIONS = Object.freeze([
  { name: 'synthetic fetch', code: "fetch('https://example.com');" },
  { name: 'unlisted navigation', code: "chrome.tabs.create({ url: 'https://tracker.example/' });" },
  // The allowlisted fetch is confined: the same call anywhere else in its own
  // file, or a second one inside its own handler, must still fail.
  {
    name: 'fetch in background.js outside the copy-image handler',
    target: `${EXTENSION_DIR}/background.js`,
    code: 'fetch(imageUrl, {});',
  },
  {
    name: 'second fetch inside the copy-image handler',
    target: `${EXTENSION_DIR}/background.js`,
    insert: { before: 'const response = await fetch(imageUrl', code: "await fetch(imageUrl, { method: 'POST' });\n  " },
  },
  // W-T39: the stylesheet read is confined the same way — that one call, in
  // content.js only, once.
  {
    name: 'own-stylesheet fetch outside content.js',
    target: `${EXTENSION_DIR}/gesture-host.js`,
    code: "fetch(chrome.runtime.getURL('testbed/guide.css'));",
  },
  {
    name: 'second own-stylesheet fetch in content.js',
    target: `${EXTENSION_DIR}/content.js`,
    insert: {
      before: 'const response = await window.fetch(chrome.runtime.getURL',
      code: "await window.fetch(chrome.runtime.getURL('testbed/guide.css'));\n      ",
    },
  },
  {
    name: 'content.js fetch of another extension file',
    target: `${EXTENSION_DIR}/content.js`,
    insert: {
      before: 'const response = await window.fetch(chrome.runtime.getURL',
      code: "await window.fetch(chrome.runtime.getURL('extension/settings.js'));\n      ",
    },
  },
  // W-T43: the Store review link is confined to that one anchor — once, that
  // exact address, a plain new-tab link with rel="noopener noreferrer".
  {
    name: 'second Store review link in options.html',
    target: `${EXTENSION_DIR}/options.html`,
    code: `<a href="${STORE_REVIEWS_URL}" target="_blank" rel="noopener noreferrer">again</a>`,
  },
  {
    name: 'Store review address loaded as an image in options.html',
    target: `${EXTENSION_DIR}/options.html`,
    code: `<img src="${STORE_REVIEWS_URL}" alt="" />`,
  },
  {
    name: 'link to another Store page in options.html',
    target: `${EXTENSION_DIR}/options.html`,
    code: '<a href="https://chromewebstore.google.com/detail/another-item" target="_blank" rel="noopener noreferrer">x</a>',
  },
  {
    name: 'Store review link without rel="noopener noreferrer"',
    target: `${EXTENSION_DIR}/options.html`,
    code: `<a href="${STORE_REVIEWS_URL}" target="_blank">x</a>`,
  },
  {
    name: 'Store review link with a ping',
    target: `${EXTENSION_DIR}/options.html`,
    code: `<a href="${STORE_REVIEWS_URL}" target="_blank" rel="noopener noreferrer" ping="/count">x</a>`,
  },
]);

/**
 * Prove the extension scan bites: inject each synthetic egress into an
 * in-memory copy of an extension file and expect FAIL, then feed the same
 * in-memory copy back without the injection and expect PASS. Nothing on disk
 * is written.
 *
 * @returns {object[]} one row per injection
 */
function probeExtensionScan() {
  const files = listExtensionFiles();
  const fallbackTarget = files.includes(`${EXTENSION_DIR}/content.js`) ? `${EXTENSION_DIR}/content.js` : files[0];
  const rows = [];
  for (const injection of EXTENSION_INJECTIONS) {
    const target = injection.target ?? fallbackTarget;
    const original = readRepo(target);
    let injectedText = `${original}\n${injection.code}\n`;
    if (injection.insert !== undefined) {
      const at = original.indexOf(injection.insert.before);
      // An anchor that is gone must not pass silently as "bit": leave the file
      // unchanged, so the injected run finds nothing and the row reports FAIL.
      injectedText = at < 0 ? original : `${original.slice(0, at)}${injection.insert.code}${original.slice(at)}`;
    }
    const memory = new Map([[target, injectedText]]);
    const read = (path) => (memory.has(path) ? memory.get(path) : readRepo(path));
    const injected = extensionScan(read);
    memory.set(target, original);
    const restored = extensionScan(read);
    rows.push({
      injection: injection.name,
      target,
      code: injection.code ?? injection.insert.code.trim(),
      injectedFailures: injected.failures,
      restoredFailures: restored.failures,
      held: injected.failures > 0 && restored.failures === 0,
    });
  }
  return rows;
}

/* ------------------------------------------------------------------ *
 * Report
 * ------------------------------------------------------------------ */

/**
 * @param {object[]} rows the rows
 * @param {string[]} columns column keys
 * @param {string[]} headers column headings
 * @returns {string} a padded table
 */
function table(rows, columns, headers) {
  const body = rows.map((row) => columns.map((key) => String(row[key] ?? '')));
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...body.map((cells) => cells[index].length), 0),
  );
  const line = (cells) => cells.map((cell, index) => cell.padEnd(widths[index])).join('  ').trimEnd();
  return [line(headers), line(widths.map((width) => '-'.repeat(width))), ...body.map(line)].join('\n');
}

/** What this checker cannot decide. Printed every run. */
const NOT_CHECKED = Object.freeze([
  'A real browser may make requests this process cannot see — favicon, DNS prefetch, extension traffic. The page loads three local files and nothing else, but a DevTools capture on the study machine is still the confirming evidence.',
  'The host page is served by `tools/serve.mjs` over localhost. Whether the study machine is otherwise offline is an operator matter, not a code one.',
  'Clipboard writes (FR-08 copy commands) are page content, not study data, and are not network traffic; they are listed above so the reader can see what they carry.',
  'Nothing here proves the *exported file* is handled safely after it is written. Protocol §9.1 and the consent text own that.',
  'A participant typing a name into a field is impossible because no free-text field exists — this run confirms the absence, not a policy.',
]);

/** @param {object} audit the findings @returns {void} */
function print(audit) {
  const out = [];
  out.push('PRISM privacy check (NFR-07) — the real modules, run with every network API trapped.');
  out.push('');
  out.push(`Traps installed before any import ran: ${TRAPPED_APIS.join(', ')}, window.open, form.submit.`);
  out.push('');

  out.push('1. A SCRIPTED FULL SESSION, WITH EVERY EGRESS API THROWING');
  out.push('');
  out.push(
    table(
      audit.session.timeline.map((row) => ({
        step: row.step,
        trials: row.trials ?? '',
        questionnaires: row.questionnaires ?? '',
        recorded: row.rtlxRecorded ?? row.susRecorded ?? '',
      })),
      ['step', 'trials', 'questionnaires', 'recorded'],
      ['STEP', 'TRIALS', 'QUESTIONNAIRES', 'RECORDED'],
    ),
  );
  out.push('');
  out.push(
    `Session: ${audit.session.strokes} strokes drawn through the real engine, ` +
      `${audit.session.trialCount} trial records (${audit.session.loggedTrials} logged), ` +
      `${audit.session.questionnaires.join(' + ')}, ${audit.session.exports} exports, ` +
      `${audit.session.bytes} bytes in the last file.`,
  );
  out.push(
    `NETWORK REQUESTS ATTEMPTED: ${audit.escapes.length}` +
      (audit.escapes.length === 0 ? ' — no trap fired at any point.' : ''),
  );
  for (const escape of audit.escapes) out.push(`  FAIL  ${escape.api}(${escape.detail}) at ${escape.stack}`);
  out.push('');
  out.push('Local host APIs the commands did use (not network, listed so nothing is hidden):');
  if (audit.session.hostCalls.length === 0) out.push('  (none)');
  for (const call of audit.hostCallSummary) {
    out.push(`  ${call.api} x${call.count} — e.g. ${call.example}`);
  }
  out.push('');

  out.push('2. THE EXPORTED JSON, FIELD BY FIELD (0 PII fields)');
  out.push('');
  out.push(
    table(
      audit.schema.map((row) => ({
        verdict: row.verdict,
        path: row.path,
        type: row.type,
        count: row.count,
        values: row.distinct,
        why: row.why,
      })),
      ['verdict', 'path', 'type', 'count', 'values', 'why'],
      ['RESULT', 'FIELD', 'TYPE', 'N', 'VALUES SEEN', 'WHY IT IS NOT PERSONAL DATA'],
    ),
  );
  out.push('');
  const schemaFails = audit.schema.filter((row) => row.verdict !== 'PASS');
  out.push(
    schemaFails.length === 0
      ? `0 of ${audit.schema.length} fields carry personal data; 0 free-text fields exist anywhere in the file.`
      : `${schemaFails.length} field(s) need a decision: ${schemaFails.map((row) => row.path).join(', ')}`,
  );
  out.push('');

  out.push('2a. ENUMERATED FIELDS — a closed set declared in source, checked value by value');
  out.push('');
  out.push(
    table(
      audit.enums.map((row) => ({
        verdict: row.outside.length === 0 ? 'PASS' : 'FAIL',
        path: row.path,
        set: `{${row.set}}`,
        source: row.source,
        nullable: row.nullable ? 'null allowed' : 'never null',
        seen: `${row.checked} values: ${row.values}${row.nulls > 0 ? `, null x${row.nulls}` : ''}`,
        outside: row.outside.length === 0 ? '0' : `${row.outside.length}: ${row.outside.join(', ')}`,
      })),
      ['verdict', 'path', 'set', 'source', 'nullable', 'seen', 'outside'],
      ['RESULT', 'FIELD', 'PERMITTED SET', 'DECLARED IN', 'EMPTY?', 'VALUES CHECKED', 'OUTSIDE THE SET'],
    ),
  );
  out.push('');
  out.push(
    'These fields are not exempt from the PII review — they are held to a stricter rule than the ' +
      'free-text heuristic: a value outside the set is a FAIL naming the value. Every other string ' +
      'field keeps the conservative free-text treatment.',
  );
  out.push('');
  out.push('2b. NEGATIVE CONTROL — the same check, fed values it must reject');
  out.push('');
  out.push(
    table(
      audit.enumProbe.map((row) => ({
        verdict: row.held ? 'AS EXPECTED' : 'CHECK IS BLIND',
        path: row.path,
        injected: row.injected,
        expected: row.expected,
        got: row.got,
        note: row.note,
      })),
      ['verdict', 'path', 'injected', 'expected', 'got', 'note'],
      ['RESULT', 'FIELD', 'VALUE INJECTED', 'EXPECTED', 'GOT', 'WHY'],
    ),
  );
  out.push('');
  const blind = audit.enumProbe.filter((row) => !row.held);
  out.push(
    blind.length === 0
      ? `${audit.enumProbe.length} injected values classified exactly as required — the enum check fails when it should.`
      : `${blind.length} injected value(s) were not classified as required: ${blind.map((row) => row.injected).join(', ')}`,
  );
  out.push('');

  out.push('3. THE CONSENT GATE — starting without consent, from every direction');
  out.push('');
  out.push(
    table(
      audit.consent.map((row) => ({
        verdict: row.blocked ? 'BLOCKED' : 'LEAKED',
        attempt: row.attempt,
        evidence: row.evidence,
      })),
      ['verdict', 'attempt', 'evidence'],
      ['RESULT', 'ATTEMPT', 'EVIDENCE'],
    ),
  );
  out.push('');

  out.push('4. STATIC SCAN (comments stripped first)');
  out.push('');
  out.push(
    table(
      audit.scan.map((row) => ({ verdict: row.verdict, file: row.file, what: row.what, evidence: row.evidence })),
      ['verdict', 'file', 'what', 'evidence'],
      ['RESULT', 'FILE', 'WHAT', 'EVIDENCE'],
    ),
  );
  out.push('');
  out.push(
    `${SCANNED.length} source files scanned for network calls, remote URLs, storage APIs, analytics and extension messaging.`,
  );
  out.push('');

  const ext = audit.extensionScan;
  out.push('5. EXTENSION STATIC SCAN (src/extension/, reported separately; not part of NFR-07)');
  out.push('');
  out.push(`Extension files (enumerated): ${ext.files.join(', ')}.`);
  out.push(`Shared modules it loads: ${ext.shared.join(', ')}.`);
  out.push('');
  out.push(
    table(
      ext.rows.map((row) => ({ verdict: row.verdict, file: row.file, what: row.what, evidence: row.evidence })),
      ['verdict', 'file', 'what', 'evidence'],
      ['RESULT', 'FILE', 'WHAT', 'EVIDENCE'],
    ),
  );
  out.push('');
  out.push('Allowlisted navigations (user-initiated, disclosed):');
  out.push('');
  out.push(
    table(
      ext.allowlist.map((entry) => ({
        kind: entry.kind,
        name: entry.name,
        found: entry.foundAt.length === 0 ? 'not present' : entry.foundAt.join(', '),
        reason: entry.reason,
      })),
      ['kind', 'name', 'found', 'reason'],
      ['KIND', 'ALLOWED', 'FOUND AT', 'REASON'],
    ),
  );
  out.push('');
  out.push('Negative control (in-memory copy only; nothing on disk is written):');
  out.push('');
  out.push(
    table(
      audit.extensionProbe.map((row) => ({
        verdict: row.held ? 'PASS' : 'FAIL',
        injection: `${row.injection} into ${row.target}`,
        injected: row.injectedFailures > 0 ? `FAIL (${row.injectedFailures} findings)` : 'PASS — did not bite',
        restored: row.restoredFailures === 0 ? 'PASS' : `FAIL (${row.restoredFailures} findings)`,
      })),
      ['verdict', 'injection', 'injected', 'restored'],
      ['RESULT', 'INJECTION', 'WITH INJECTION', 'INJECTION REMOVED'],
    ),
  );
  out.push('');
  out.push(
    `extension: ${ext.files.length} files scanned · ${ext.egressApis} egress APIs · ` +
      `${ext.unlistedNavigation.length + ext.unlistedHosts.length} unlisted navigations · ` +
      `${ext.allowlist.filter((entry) => entry.foundAt.length > 0).length} allowlisted navigations ` +
      `(${ext.allowlist.filter((entry) => entry.kind === 'api' && entry.foundAt.length > 0).length} APIs, ` +
      `${ext.allowlist.filter((entry) => entry.kind === 'host' && entry.foundAt.length > 0).length} hosts, ` +
      `${ext.allowlist.filter((entry) => entry.kind === 'egress' && entry.foundAt.length > 0).length} egress) · ` +
      `negative control ${audit.extensionProbe.every((row) => row.held) ? 'bites' : 'DID NOT BITE'}.`,
  );
  out.push('');

  out.push('WHAT THIS RUN COULD NOT CHECK');
  out.push('');
  for (const note of NOT_CHECKED) out.push(`  · ${note}`);
  out.push('');

  out.push(
    `SUMMARY: ${audit.escapes.length} network attempts · ${audit.schema.filter((row) => row.verdict !== 'PASS').length} PII fields · ` +
      `${audit.enumProbe.filter((row) => !row.held).length} blind enum checks · ` +
      `${audit.consent.filter((row) => !row.blocked).length} consent bypasses · ` +
      `${audit.scan.filter((row) => row.verdict !== 'PASS').length} static findings.`,
  );
  out.push(audit.violations === 0 ? 'privacy: NFR-07 holds on every clause tested here.' : `privacy: ${audit.violations} violation(s).`);
  process.stdout.write(`${out.join('\n')}\n`);
}

/* ------------------------------------------------------------------ *
 * CLI
 * ------------------------------------------------------------------ */

const HELP = `PRISM privacy checker (NFR-07) — zero dependencies.

  node tools/audit/privacy.mjs          the full report; exit 1 on any violation
  node tools/audit/privacy.mjs --json   the same findings as JSON
  node tools/audit/privacy.mjs --help   this text

It runs a whole scripted session through the real testbed with fetch,
XMLHttpRequest, sendBeacon, WebSocket and friends replaced by traps that throw,
then reviews the exported JSON field by field and attacks the consent gate.
`;

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  process.stdout.write(HELP);
  process.exit(0);
}
const unknown = argv.filter((arg) => arg !== '--json');
if (unknown.length > 0) {
  process.stderr.write(`privacy: unknown argument ${unknown[0]}\n${HELP}`);
  process.exit(2);
}

const session = await runFullSession();
const consent = probeConsentGate();
const review = reviewSchema(session.parsed);
const schema = review.fields;
const enums = review.enums;
const enumProbe = probeEnumGuard(session.parsed);
const scan = staticScan();
const extScan = extensionScan();
const extensionProbe = probeExtensionScan();

const hostCallSummary = [];
for (const call of session.hostCalls) {
  const existing = hostCallSummary.find((entry) => entry.api === call.api);
  if (existing === undefined) hostCallSummary.push({ api: call.api, count: 1, example: call.detail });
  else existing.count += 1;
}

// A negative control that did not fire is itself a violation: a check that
// cannot fail proves nothing about the fields it passes.
const violations =
  escapes.length +
  schema.filter((row) => row.verdict !== 'PASS').length +
  enumProbe.filter((row) => !row.held).length +
  consent.filter((row) => !row.blocked).length +
  scan.filter((row) => row.verdict !== 'PASS').length +
  extScan.failures +
  extensionProbe.filter((row) => !row.held).length +
  (session.loggedTrials === BLOCKS * LOGGED_TRIALS_PER_BLOCK ? 0 : 1);

const audit = {
  escapes,
  session: { ...session, parsed: undefined },
  hostCallSummary,
  schema,
  enums,
  enumProbe,
  consent,
  scan,
  extensionScan: extScan,
  extensionProbe,
  violations,
};

if (argv.includes('--json')) process.stdout.write(`${JSON.stringify(audit, null, 2)}\n`);
else print(audit);
process.exit(violations === 0 ? 0 : 1);
