/**
 * PRISM pilot console — the words it shows (operator tool, Node built-ins only).
 *
 * Everything a piloter reads or hears comes out of two documents, verbatim:
 * `docs/protocol/CONSENT.md` §2 (the consent text) and
 * `docs/protocol/PILOT-GUIDE.md` (the scripts, the per-block announcement, the
 * probes and the debrief). Nothing here retypes them: the blockquotes and
 * numbered lists are extracted at start-up, and if an extraction comes back
 * short the console refuses to start, so the console cannot drift from the guide.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The documents, relative to the project root. */
export const GUIDE_PATH = join('docs', 'protocol', 'PILOT-GUIDE.md');
export const CONSENT_PATH = join('docs', 'protocol', 'CONSENT.md');

/** How the guide's §5.2 brackets are filled, per condition (the guide's own key). */
export const ANNOUNCEMENT_KEY = Object.freeze({
  A: Object.freeze({ vocabulary: 0, guide: 1 }),
  B: Object.freeze({ vocabulary: 0, guide: 0 }),
  C: Object.freeze({ vocabulary: 1, guide: 1 }),
  D: Object.freeze({ vocabulary: 1, guide: 0 }),
});

/**
 * The lines of one section: from the heading that starts with `heading` to the
 * next heading of the same or a higher level.
 * @param {string} source markdown
 * @param {string} heading the heading's opening text, `##` marks included
 * @returns {string}
 */
export function section(source, heading) {
  const lines = source.split('\n');
  const at = lines.findIndex((line) => line.startsWith(heading));
  if (at < 0) throw new Error(`pilot content: no heading "${heading}"`);
  const level = heading.match(/^#+/)[0].length;
  let end = lines.length;
  for (let index = at + 1; index < lines.length; index += 1) {
    const match = lines[index].match(/^(#+)\s/);
    if (match && match[1].length <= level) {
      end = index;
      break;
    }
  }
  return lines.slice(at + 1, end).join('\n');
}

/**
 * The blockquoted text of a passage, with the `> ` markers removed. Consecutive
 * blockquotes are separated by a blank line.
 * @param {string} text markdown
 * @returns {string}
 */
export function quoted(text) {
  const out = [];
  let inQuote = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('>')) {
      out.push(line.replace(/^> ?/, ''));
      inQuote = true;
    } else if (inQuote) {
      out.push('');
      inQuote = false;
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Fill the §5.2 announcement's two brackets for one condition.
 * @param {string} template the announcement, brackets included
 * @param {string} condition A–D
 * @returns {string}
 */
export function fillAnnouncement(template, condition) {
  const key = ANNOUNCEMENT_KEY[condition];
  if (!key) throw new TypeError(`fillAnnouncement: unknown condition "${condition}"`);
  const brackets = [...template.matchAll(/\[([^\]]+)\]/g)];
  if (brackets.length !== 2) {
    throw new Error(`pilot content: the §5.2 announcement has ${brackets.length} brackets, expected 2`);
  }
  const pick = (match, which) => {
    const options = match[1].split('/').map((option) => option.trim().replace(/\s+/g, ' '));
    if (options.length !== 2) throw new Error('pilot content: a §5.2 bracket does not hold two options');
    return options[which];
  };
  const first = pick(brackets[0], key.vocabulary);
  const second = pick(brackets[1], key.guide);
  let filled = template;
  filled = filled.replace(brackets[0][0], first);
  filled = filled.replace(brackets[1][0], second);
  return filled;
}

/**
 * Numbered list items (`1. …`), joined across wrapped lines.
 * @param {string} text markdown
 * @returns {string[]}
 */
export function numberedItems(text) {
  const items = [];
  let open = false;
  for (const line of text.split('\n')) {
    if (/^\d+\. /.test(line)) {
      items.push(line.replace(/^\d+\. /, '').trim());
      open = true;
    } else if (open && /^\s{2,}\S/.test(line)) {
      items[items.length - 1] += ` ${line.trim()}`;
    } else {
      open = false;
    }
  }
  return items;
}

/**
 * Checklist items (`- [ ] …`), joined across wrapped lines.
 * @param {string} text markdown
 * @returns {string[]}
 */
export function checklistItems(text) {
  const items = [];
  let open = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('- [ ] ')) {
      items.push(line.slice(6).trim());
      open = true;
    } else if (open && /^\s{2,}\S/.test(line)) {
      items[items.length - 1] += ` ${line.trim()}`;
    } else {
      open = false;
    }
  }
  return items;
}

/**
 * The §9 debrief: seven questions in order, each with its annotation
 * (`[Q-A]` …) when the guide gives one.
 * @param {string} debrief the §9 section
 * @returns {{ number: number, text: string, note: string | null }[]}
 */
export function debriefQuestions(debrief) {
  const questions = [];
  let current = null;
  for (const line of debrief.split('\n')) {
    const body = line.replace(/^> ?/, '');
    const start = /^> \*\*(\d)\.\*\*\s*(.*)$/.exec(line);
    if (start) {
      current = { number: Number(start[1]), text: start[2].trim(), note: null };
      questions.push(current);
      continue;
    }
    if (current !== null && line.startsWith('>') && body.trim()) {
      if (body.startsWith('**[')) {
        current.note = body.trim();
      } else if (current.note !== null) {
        current.note += ` ${body.trim()}`;
      } else {
        current.text += ` ${body.trim()}`;
      }
      continue;
    }
    if (!line.startsWith('>')) current = null;
  }
  return questions;
}

/**
 * Load every piece of text the console shows, verbatim from the two documents.
 * @param {string} projectRoot the project root
 * @returns {object} the frozen content
 */
export function loadPilotContent(projectRoot) {
  const read = (path) => readFileSync(join(projectRoot, path), 'utf8').replace(/\r\n/g, '\n');
  const guide = read(GUIDE_PATH);
  const consent = read(CONSENT_PATH);

  const consentText = quoted(section(consent, '## 2. Consent screen'));

  const s51 = section(guide, '### 5.1 Familiarisation script');
  const [beforeDemo, demoPart = ''] = s51.split('**Then demonstrate**');
  const script = quoted(beforeDemo);
  const demonstration = `**Then demonstrate**${demoPart.split('\n\n')[0]}`.replace(/\n/g, ' ').trim();
  const distanceRule = quoted(demoPart);

  const announcementTemplate = quoted(section(guide, '### 5.2 Per-block announcement'));
  const ratingScript = quoted(section(guide, '### 5.3 Rating-questions script'));
  const finalScript = quoted(section(guide, '### 5.4 Final-questionnaire script'));

  const rules = [];
  for (const line of section(guide, '### 5.5 Standing rules during a session').split('\n')) {
    if (line.startsWith('- ')) rules.push(line.slice(2).trim());
    else if (rules.length > 0 && /^\s{2,}\S/.test(line)) rules[rules.length - 1] += ` ${line.trim()}`;
  }

  const s72 = section(guide, '### 7.2 Q-B');
  const trackpadStrokes = numberedItems(s72);
  const trackpadAsk = (/ASK:\s+"([^"]+)"/.exec(s72) ?? [])[1] ?? null;

  const s75 = section(guide, '### 7.5 The two-token strokes');
  const twoTokenSteps = checklistItems(s75);

  const s9 = section(guide, '## 9. Debrief');
  const debrief = debriefQuestions(s9);
  const explain = (/\*\*Then explain the study\*\*([\s\S]*?)\n\nFinally:/.exec(s9) ?? [])[1] ?? '';
  const closing = quoted(s9.split('Finally:')[1] ?? '');

  const content = {
    consentText,
    script,
    demonstration,
    distanceRule,
    announcementTemplate,
    announcements: Object.freeze(
      Object.fromEntries(['A', 'B', 'C', 'D'].map((id) => [id, fillAnnouncement(announcementTemplate, id)])),
    ),
    ratingScript,
    finalScript,
    rules: Object.freeze(rules),
    trackpadStrokes: Object.freeze(trackpadStrokes),
    trackpadAsk,
    twoTokenSteps: Object.freeze(twoTokenSteps),
    debrief: Object.freeze(debrief.map((question) => Object.freeze(question))),
    explain: `**Then explain the study**${explain}`.replace(/\n/g, ' ').trim(),
    closing,
  };

  const checks = [
    ['the consent text (CONSENT.md §2)', consentText.length > 1500 && consentText.includes('Before we start')],
    ['the §5.1 script', script.length > 1500 && script.startsWith('Thanks for coming in.')],
    ['the §5.1 distance rule', distanceRule.includes('never state it')],
    ['the §5.2 announcement', announcementTemplate.includes('practice trials')],
    ['the §5.3 script', ratingScript.length > 20],
    ['the §5.4 script', finalScript.length > 20],
    ['the §5.5 rules', rules.length >= 6],
    ['the §7.2 strokes', trackpadStrokes.length === 8],
    ['the §7.2 question', typeof trackpadAsk === 'string'],
    ['the §7.5 steps', twoTokenSteps.length === 4],
    ['the §9 questions', debrief.length === 7 && debrief.every((q, i) => q.number === i + 1)],
    ['the §9 closing line', closing.length > 20],
  ];
  const failed = checks.filter(([, ok]) => !ok).map(([name]) => name);
  if (failed.length > 0) {
    throw new Error(
      `pilot content: could not read ${failed.join(', ')} from the protocol documents — ` +
        'the console will not start with text that differs from the guide.',
    );
  }
  return Object.freeze(content);
}
