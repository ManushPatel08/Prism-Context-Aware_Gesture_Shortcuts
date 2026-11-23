/**
 * PRISM pilot console — the operator's questions (shared by the console page
 * and the record writer, so a label is written once).
 *
 * These are the human halves of PILOT-GUIDE §6.1–§6.3, §7.2–§7.5 and §9 — the
 * things only a person watching can answer. Everything a machine can count
 * (times, presses, the dead band, guide onsets, Copy… confusions, network,
 * console errors, completeness) is filled in by the console and never asked.
 *
 * Field types: `choice` (one of `options`), `number`, `text` (one line),
 * `long` (a paragraph). Keys are what the record stores the answer under.
 * Nothing here asks for, or has room for, a name (CONSENT §2).
 */

/** @typedef {{ key: string, label: string, type: 'choice' | 'number' | 'text' | 'long', options?: string[], when?: string, hint?: string }} Field */

/**
 * The per-block sheet (§6.3) for block k, as fields. `when` limits a field to
 * guide-on (`guide`) or guide-off (`noguide`) blocks.
 * @param {number} k 1–4
 * @returns {Field[]}
 */
export function blockFields(k) {
  const p = `b${k}`;
  return [
    { key: `${p}.guideSeen`, label: 'Guide actually seen?', type: 'choice', options: ['yes', 'no'] },
    { key: `${p}.guidePause`, label: 'Did it appear when they paused?', type: 'choice', options: ['yes', 'no', 'not once'], when: 'guide' },
    { key: `${p}.pausedOn`, label: 'Roughly how many trials did they pause on? (of 24)', type: 'number', when: 'guide' },
    { key: `${p}.readIt`, label: 'Did they read it, or glance and move on?', type: 'text', when: 'guide' },
    {
      key: `${p}.unhelpful`,
      label: 'Did it ever appear somewhere unhelpful (off-screen, over the thing they were looking at, on top of the prompt band)?',
      type: 'text',
      when: 'guide',
    },
    { key: `${p}.pruned`, label: 'Did plates disappear as they added a direction?', type: 'choice', options: ['yes', 'no', "didn't see"], when: 'guide' },
    {
      key: `${p}.drawn`,
      label: 'Did anything at all get drawn during a pause? (YES is a defect: stop)',
      type: 'choice',
      options: ['NO', 'YES'],
      when: 'noguide',
    },
    { key: `${p}.hunting`, label: 'Trials where they seemed to hunt for the right target', type: 'number' },
    { key: `${p}.gaveUp`, label: 'Trials where they gave up and released on nothing', type: 'number' },
    { key: `${p}.copyHesitation`, label: 'Visible hesitation on a Copy… prompt (count)', type: 'number' },
    { key: `${p}.quotes`, label: 'Anything they said out loud (quote it)', type: 'long' },
  ];
}

/** §6.2 — the parts of the dead-band sheet only a watcher can fill. */
export const DEAD_BAND_FIELDS = Object.freeze([
  { key: 'deadband.said', label: 'Piloter said something about it? (quote)', type: 'long' },
  { key: 'deadband.repeat', label: 'Did they repeat the stroke immediately?', type: 'choice', options: ['yes', 'no', 'sometimes'] },
  { key: 'deadband.lookedAt', label: 'Did they look at you, or at the screen?', type: 'text' },
]);

/** §7.3 — simulation observations. */
export const SIMULATION_FIELDS = Object.freeze([
  { key: 'sim.confused', label: 'Did they ever look confused after a SIMULATED banner?', type: 'text' },
  {
    key: 'sim.checked',
    label: 'Did they ever check whether the tab had really closed / a new tab had really opened / a file had really downloaded?',
    type: 'text',
  },
  { key: 'sim.dismissed', label: 'Did they ever laugh at, comment on, or dismiss the curtain?', type: 'text' },
  {
    key: 'sim.lessReal',
    label: 'Did they seem to treat simulated commands as less "real", e.g. faster, more careless, less checked?',
    type: 'text',
  },
  { key: 'sim.didThatWork', label: 'Did they ever say "did that work?"', type: 'text' },
]);

/** §6.1 — what the console cannot see. */
export const SESSION_FIELDS = Object.freeze([
  { key: 'session.pauses', label: 'Pauses taken (when, how long, why)', type: 'long' },
  { key: 'session.intervened', label: 'Anything the operator had to intervene in', type: 'long' },
]);

/** §7.2 — after the eight trackpad strokes. */
export const TRACKPAD_FIELDS = Object.freeze([
  {
    key: 'trackpad.rightPress',
    label: 'Did the right-press itself give them trouble (two-finger tap, corner, ctrl-click)?',
    type: 'long',
  },
  { key: 'trackpad.prefer', label: 'ASK: "Which of the two would you rather do this on, and why?"', type: 'long' },
]);

/** §7.5 — after the two-token strokes. */
export const TWO_TOKEN_FIELDS = Object.freeze([
  { key: 'twotoken.noticedRelease', label: 'Did they notice the plate change to "release now"?', type: 'choice', options: ['yes', 'no'] },
  { key: 'twotoken.said', label: 'What they said about the corner / second direction', type: 'long' },
]);

/** Setup — the one thing the console cannot detect is which device is in use. */
export const SETUP_FIELDS = Object.freeze([
  { key: 'setup.device', label: 'Device used for the session', type: 'choice', options: ['MOUSE', 'trackpad'], hint: 'Guide §7.2: normally MOUSE' },
]);

/** The setup checklist (guide §1 and PILOT-DAY). Ticks, not data. */
export const SETUP_CHECKLIST = Object.freeze([
  'A mouse is plugged in and works; the trackpad works too',
  'The laptop is on mains power',
  'Do not disturb is on; other apps are closed',
  'The piloter has never seen PRISM and will never be a study participant',
]);

/** Every human field, for the record writer. */
export function allFields() {
  return [
    ...SETUP_FIELDS,
    ...SESSION_FIELDS,
    ...[1, 2, 3, 4].flatMap((k) => blockFields(k)),
    ...DEAD_BAND_FIELDS,
    ...SIMULATION_FIELDS,
    ...TRACKPAD_FIELDS,
    ...TWO_TOKEN_FIELDS,
  ];
}

/**
 * Is `key` a field this console asks (or a debrief answer)? The server stores
 * nothing else.
 * @param {string} key
 * @returns {boolean}
 */
export function isKnownKey(key) {
  if (/^debrief\.[1-7]$/.test(key)) return true;
  if (/^checklist\.[0-9]$/.test(key)) return true;
  return allFields().some((field) => field.key === key);
}
