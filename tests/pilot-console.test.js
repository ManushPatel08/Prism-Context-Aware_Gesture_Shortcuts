/**
 * The pilot console's pure parts (`tools/pilot/`): the words it shows, the
 * numbers it computes, the record it writes, and its hand-off to the session
 * launcher. The browser half is exercised end to end by
 * `npm run pilot:selftest`, which needs Chrome and is not part of `npm test`.
 */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  COMPLETE_SESSION,
  LABELS,
  MENU_PX,
  TOKEN_PX,
  TRACKPAD_PROBE,
  TRIALS_PER_BLOCK,
  blockFindings,
  blockShape,
  checkProbePlan,
  classifyTravel,
  commandOfPress,
  completeness,
  expectedSession,
  filesOf,
  formatGuideCounts,
  guideCounts,
  isOffMachine,
  isUnstartedRecord,
  localDate,
  nextPiloter,
  planFor,
  probeVerdict,
  slotUsed,
  splitBlocks,
  tallyPresses,
} from '../tools/pilot/analysis.mjs';
import {
  BENCH_STEPS,
  PILOT_STEPS,
  SKIPPABLE,
  benchGuideChecks,
  buildHar,
  canSkipCondition,
  isConsoleFile,
  parseArgs,
  recordNames,
} from '../tools/pilot/console.mjs';
import { fillAnnouncement, loadPilotContent } from '../tools/pilot/content.mjs';
import { allFields, isKnownKey } from '../tools/pilot/forms.mjs';
import { renderPilotSummary, renderRecordMarkdown } from '../tools/pilot/record.mjs';
import { finalizeSession } from '../tools/session/launch.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = join(ROOT, 'tools', 'replay', 'fixtures', 'sessions', 'P-05_session_1.json');
const content = loadPilotContent(ROOT);

// --- the words -----------------------------------------------------------------

test('content: every passage comes out of the guide and the consent text', () => {
  assert.match(content.consentText, /^# Before we start/);
  assert.match(content.script, /^Thanks for coming in\./);
  assert.match(content.script, /Do you have any questions before we start\?$/);
  assert.match(content.distanceRule, /never state it/);
  assert.equal(content.trackpadStrokes.length, 8);
  assert.equal(content.twoTokenSteps.length, 4);
  assert.deepEqual(content.debrief.map((q) => q.number), [1, 2, 3, 4, 5, 6, 7]);
  assert.match(content.debrief[0].note, /\[Q-A\]/);
  assert.match(content.closing, /please don't describe the strokes/);
  assert.equal(content.trackpadAsk, 'Which of the two would you rather do this on, and why?');
});

test('content: the §5.2 announcement is filled from the guide\'s own key', () => {
  assert.match(content.announcements.A, /the same command everywhere on the page\*\*, and the prototype \*\*would not\*\*/);
  assert.match(content.announcements.B, /the same command everywhere on the page\*\*, and the prototype \*\*will\*\*/);
  assert.match(content.announcements.C, /something different depending on what you start on\*\*, and the prototype \*\*would not\*\*/);
  assert.match(content.announcements.D, /something different depending on what you start on\*\*, and the prototype \*\*will\*\*/);
  for (const text of Object.values(content.announcements)) assert.doesNotMatch(text, /\[|\]/);
  assert.throws(() => fillAnnouncement(content.announcementTemplate, 'E'), /unknown condition/);
});

test('content: the probe plan matches the vocabulary and the guide\'s list', () => {
  assert.deepEqual(checkProbePlan(content.trackpadStrokes), []);
  assert.equal(TRACKPAD_PROBE.length, 8);
  assert.ok(checkProbePlan(content.trackpadStrokes.slice(1)).length > 0);
});

// --- the numbers -----------------------------------------------------------------

test('analysis: §8.2 reproduces the guide\'s printed example on the same file', async () => {
  const parsed = JSON.parse(await readFile(FIXTURE, 'utf8'));
  const counts = guideCounts(parsed);
  assert.deepEqual(
    { trials: counts.trials, q: counts.questionnaires, menu: counts.menuKept, band: counts.deadBand, gesture: counts.gesture, guide: counts.guideOnsets, copy: counts.copyMiss },
    { trials: 24, q: 0, menu: 0, band: 1, gesture: 23, guide: 0, copy: 2 },
  );
  assert.deepEqual(counts.deadBandPx, [12.8]);
  assert.deepEqual(formatGuideCounts('P-05_session_1.json', counts).slice(1), [
    ' trials 24  questionnaires 0',
    ' presses: menu-kept 0  DEAD BAND 10-34px 1 [12.8]  real gesture 23',
    ' guide onset recorded on 0 trials',
    ' copy prompts started on a non-selection target 2',
  ]);
});

test('analysis: the three bands use the engine\'s thresholds', () => {
  assert.equal(MENU_PX, 10);
  assert.equal(TOKEN_PX, 34);
  assert.equal(classifyTravel(0), 'menu');
  assert.equal(classifyTravel(10), 'menu');
  assert.equal(classifyTravel(10.1), 'deadband');
  assert.equal(classifyTravel(34), 'deadband');
  assert.equal(classifyTravel(34.1), 'gesture');
});

test('analysis: per-block findings flag a guide in a guide-off block and count "none"', () => {
  const trial = (condition, extra = {}) => ({
    phase: 'test',
    condition,
    promptedCommand: 'back',
    resolvedContext: 'page',
    executedCommand: 'back',
    strokePath: [{ x: 0, y: 0 }, { x: 0, y: 60 }],
    guideOnsetAt: null,
    ...extra,
  });
  const blocks = splitBlocks([
    trial('A'),
    trial('A', { guideOnsetAt: 5 }),
    trial('B'),
    trial('B', { executedCommand: 'none', strokePath: [{ x: 0, y: 0 }, { x: 20, y: 0 }] }),
    trial('B', { promptedCommand: 'copy-link', resolvedContext: 'page' }),
  ]);
  assert.equal(blocks.length, 2);
  const a = blockFindings(blocks[0]);
  assert.equal(a.defects.length, 1);
  const b = blockFindings(blocks[1]);
  assert.equal(b.defects.length, 0);
  assert.equal(b.warnings.length, 1, 'a guide-on block with no onset is a check');
  assert.equal(b.noCommand, 1);
  assert.equal(b.deadBand, 1);
  assert.equal(b.copyWrong['copy-link'], 1);
});

test('analysis: a press is read back to its command, Copy… by what it started on', () => {
  const copied = { title: 'Copied', detail: '', simulated: false };
  assert.equal(commandOfPress({ effect: copied, context: 'page', selection: true }), 'copy');
  assert.equal(commandOfPress({ effect: copied, context: 'link', selection: false }), 'copy-link');
  assert.equal(commandOfPress({ effect: copied, context: 'image', selection: false }), 'copy-image');
  assert.equal(commandOfPress({ effect: { title: 'Copy failed' }, context: 'link' }), 'copy-link');
  assert.equal(commandOfPress({ effect: { title: 'Close tab', simulated: true }, context: 'page' }), 'close-tab');
  assert.equal(commandOfPress({ effect: { title: 'Open in new tab', detail: 'https://en.wiktionary.org/…' }, context: 'page', selection: true }), 'define');
  assert.equal(commandOfPress({ effect: null }), null);
  assert.equal(LABELS['scroll-to-bottom'], 'Scroll to bottom');
});

test('analysis: probe verdicts — first time, a retry, never', () => {
  const ran = (title, context = 'page') => ({ effect: { title }, context, travel: 60, menuOpened: false });
  const dead = { effect: null, travel: 20, menuOpened: false, context: 'page' };
  assert.equal(probeVerdict([ran('Scroll to bottom')], 'scroll-to-bottom').result, 'first');
  const retry = probeVerdict([dead, ran('Scroll to top'), ran('Scroll to bottom')], 'scroll-to-bottom');
  assert.deepEqual([retry.result, retry.attempts, retry.deadBand, retry.ranInstead], ['retry', 3, 1, ['Scroll to top']]);
  assert.equal(probeVerdict([dead, dead, dead], 'close-tab').result, 'never');
});

test('analysis: the press tally sorts menu, dead band, nothing past 34 px, commands', () => {
  const tally = tallyPresses([
    { travel: 3, menuOpened: true, effect: null, inBlock: false },
    { travel: 22, menuOpened: false, effect: null, inBlock: true },
    { travel: 80, menuOpened: false, effect: null, inBlock: true },
    { travel: 80, menuOpened: false, effect: { title: 'Back' }, inBlock: true },
  ]);
  assert.deepEqual(
    [tally.presses, tally.menuOpened, tally.deadBand, tally.nothingPastToken, tally.commands, tally.inTrial, tally.outsideTrial],
    [4, 1, 1, 1, 1, 3, 1],
  );
  assert.deepEqual(tally.deadBandPx, [22]);
});

test('analysis: a session with skipped blocks is held to the blocks that ran', async () => {
  assert.equal(TRIALS_PER_BLOCK, 28);
  assert.deepEqual(expectedSession({ ran: 4 }), COMPLETE_SESSION, 'four blocks is the complete session, SUS included');
  assert.deepEqual(expectedSession({ ran: 2, extraTrials: 4 }), { trialRecords: 60, questionnaires: 2, blocks: 2 });
  assert.deepEqual(expectedSession({ ran: 3 }), { trialRecords: 84, questionnaires: 3, blocks: 3 });

  // The fixture is one 24-trial block with no questionnaire: wrong for a whole
  // session, right for a "session" of 24 records and 0 questionnaires.
  const parsed = JSON.parse(await readFile(FIXTURE, 'utf8'));
  const whole = completeness(parsed, 'f.json', { final: true });
  assert.ok(whole.problems.some((problem) => /a complete session has 112/.test(problem)));
  const shaped = completeness(parsed, 'f.json', { final: true, expected: { trialRecords: 24, questionnaires: 0, blocks: 1 } });
  assert.ok(!shaped.problems.some((problem) => /trial records|questionnaires \(/.test(problem)), shaped.problems.join('; '));
  const short = completeness(parsed, 'f.json', { final: true, expected: expectedSession({ ran: 2 }) });
  assert.ok(short.problems.some((problem) => /24 trial records \(a session of 2 blocks has 56\)/.test(problem)), short.problems.join('; '));
});

test('analysis: each block must run its own 4 practice and 24 logged trials (P-01, 2026-11-24)', () => {
  const run = (condition, phase, n) => Array.from({ length: n }, () => ({ condition, phase }));
  // What P-01's export held: practice twice in B, none in D. The totals still add up to 56.
  const trials = [...run('B', 'practice', 8), ...run('B', 'test', 24), ...run('D', 'test', 24)];
  assert.equal(trials.length, 2 * TRIALS_PER_BLOCK);
  assert.deepEqual(blockShape(trials, 'B'), ['8 practice trials in B (4 expected — practice ran again; guide §5.5: it ends after 4, however it went)']);
  assert.deepEqual(blockShape(trials, 'D'), ['0 practice trials in D (4 expected — the logged trials started with no practice)']);
  const right = [...run('B', 'practice', 4), ...run('B', 'test', 24)];
  assert.deepEqual(blockShape(right, 'B'), []);
  assert.deepEqual(blockShape([...right, ...run('B', 'test', 5)], 'B'), ['29 logged trials in B (24 expected)']);
});

test('analysis: slots, files of a piloter, and the network rule', () => {
  assert.equal(nextPiloter([]), 1);
  assert.equal(nextPiloter(['P-01_final.json', 'P-02.pilot-record.json']), 3);
  assert.equal(nextPiloter(['P-01_a.json', 'P-02_a.json', 'P-03_a.json', 'P-04_a.json']), 5, 'a fifth piloter runs order 1 again');
  assert.equal(planFor(5).orderingIndex, 1);
  assert.equal(slotUsed(['P-010_x.json'], 1), false);
  assert.deepEqual(filesOf(['P-01_final.json', 'P-01.pilot-record.md', 'P-01_network.har', 'P-02_final.json'], 1), [
    'P-01_final.json',
    'P-01.pilot-record.md',
    'P-01_network.har',
  ]);
  assert.deepEqual(planFor(1), { orderingIndex: 1, order: ['A', 'B', 'D', 'C'] });
  // A run that closed before consent leaves a record that holds nothing; its slot stays free.
  assert.equal(isUnstartedRecord({ times: { consent: { started: 1, finished: null } }, exports: [] }), true);
  assert.equal(isUnstartedRecord({ times: { consent: { started: 1, finished: 2 } }, exports: [] }), false);
  assert.equal(isUnstartedRecord({ times: { consent: { started: 1, finished: null } }, exports: [{ file: 'x' }] }), false);
  assert.equal(isUnstartedRecord(null), false);
  assert.equal(isOffMachine('http://localhost:8080/src/testbed/index.html'), false);
  assert.equal(isOffMachine('http://127.0.0.1:5000/x'), false);
  assert.equal(isOffMachine('blob:http://localhost:8080/abc'), false);
  assert.equal(isOffMachine('https://duckduckgo.com/?q=x'), true);
});

// --- the console -----------------------------------------------------------------

test('console: no setup, script or demonstration step; only guide-off blocks can be skipped', () => {
  assert.deepEqual(PILOT_STEPS, ['consent', 'block', 'final', 'trackpad', 'twotoken', 'debrief', 'review', 'done']);
  assert.deepEqual(BENCH_STEPS, ['consent', 'bench', 'done']);
  assert.deepEqual(['A', 'B', 'C', 'D'].filter(canSkipCondition), ['A', 'C']);
  assert.deepEqual(SKIPPABLE, ['ready', 'practice-done', 'ended-early']);
});

test('console: arguments, its own files, and the HAR it writes', () => {
  assert.equal(parseArgs([]).mode, 'pilot');
  assert.equal(parseArgs(['--bench']).mode, 'bench');
  assert.equal(parseArgs(['--piloter=3']).piloter, 3);
  assert.equal(parseArgs(['--piloter=9']).piloter, 9, 'more than four piloters is fine');
  assert.match(parseArgs(['--piloter=16']).error, /1 to 15/);
  assert.match(parseArgs(['--what']).error, /unknown/);
  assert.deepEqual(recordNames('P-02'), { json: 'P-02.pilot-record.json', md: 'P-02.pilot-record.md', har: 'P-02_network.har' });
  for (const name of ['P-02.pilot-record.json', 'P-02.pilot-record.md', 'P-02_network.har', 'bench-check-2026.json', 'PILOT-SUMMARY.md']) {
    assert.equal(isConsoleFile(name), true, name);
  }
  assert.equal(isConsoleFile('P-02_final.json'), false);
  const har = buildHar(
    [
      { url: 'http://localhost:8080/src/testbed/index.html', method: 'GET', status: 200, wallTime: 0 },
      { url: 'https://example.org/x', method: 'GET', status: 0, failed: 'blocked', wallTime: 0 },
    ],
    { version: 'Chrome/158', startedAt: 0 },
  );
  assert.equal(har.log.version, '1.2');
  assert.deepEqual(har.log.entries.map((entry) => entry._offMachine), [false, true]);
});

test('console: the bench check reads the guide, the prune and the banner off one press', () => {
  const plates = (entries) => ({ left: '100px', top: '200px', trail: 'D', entries });
  const press = {
    x0: 100,
    y0: 200,
    guideMoved: false,
    effect: { title: 'Close tab', simulated: true },
    guideFrames: [
      plates([
        { command: 'scroll-to-bottom', release: true },
        { command: 'close-tab', release: false },
      ]),
      plates([{ command: 'close-tab', release: true }]),
    ],
  };
  assert.ok(Object.values(benchGuideChecks(press, false)).every(Boolean));
  const moved = benchGuideChecks({ ...press, guideMoved: true, x0: 140 }, true);
  assert.equal(moved['never moved'], false);
  assert.equal(moved['at the press point'], false);
  assert.equal(moved['tab stayed open'], false);
});

test('forms: the server stores only the questions it asks, and none asks for a name', () => {
  assert.equal(isKnownKey('debrief.1'), true);
  assert.equal(isKnownKey('debrief.8'), false);
  assert.equal(isKnownKey('b3.quotes'), true);
  assert.equal(isKnownKey('b4.skipWhy'), true);
  assert.equal(isKnownKey('setup.device'), true);
  assert.equal(isKnownKey('checklist.2'), false, 'the setup checklist is gone');
  assert.equal(isKnownKey('participant.name'), false);
  for (const field of allFields()) assert.doesNotMatch(`${field.key} ${field.label}`, /\bname\b|e-?mail|student number/i);
});

// --- the record ---------------------------------------------------------------------

function sampleRecord(index) {
  const counts = { trials: 112, questionnaires: 5, menuKept: 0, deadBand: 3, deadBandPx: [12, 20, 30], gesture: 109, guideOnsets: 30, copyMiss: 1 };
  return {
    participant: `P-0${index}`,
    participantIndex: index,
    orderingIndex: index,
    blockOrder: planFor(index).order,
    date: '2026-11-24',
    browser: 'Chrome/158',
    os: 'Windows_NT 10',
    window: { innerWidth: 1707, innerHeight: 932, outerWidth: 1707, outerHeight: 1019, screenWidth: 1707, screenHeight: 1067, dpr: 1.5 },
    identityOnScreen: { participantId: `P-0${index}`, orderingIndex: index, blockOrder: 'A → B' },
    times: {
      consent: { started: 0, finished: 60000, minutes: 1 },
      blocks: [1, 2, 3, 4].map((k) => ({ k, condition: 'A', skipped: false, started: 0, finished: 0, minutes: 6 })),
      sessionMinutes: 33.2,
      probes: { trackpad: 4, twotoken: 3 },
      debriefMinutes: 7,
    },
    final: { file: `P-0${index}_final.json`, completeness: { ok: true, lines: ['INCOMPLETE 0'], problems: [] }, counts, countLines: formatGuideCounts('f', counts), blocksRun: 4, skipped: [], noSus: false },
    skipped: [],
    blocks: [1, 2, 3, 4].map((k) => ({ k, condition: 'D', status: 'done', skippedAfter: null, exportFile: null, findings: { trials: 24, guideOnsets: 8, noCommand: 1, deadBand: 1, copyWrong: { copy: 1, 'copy-link': 0, 'copy-image': 0 }, defects: [], warnings: [] } })),
    presses: { overall: tallyPresses([{ travel: 20, effect: null, menuOpened: false }]), byBlock: [] },
    probes: {
      trackpad: { steps: TRACKPAD_PROBE.map((step, i) => ({ text: content.trackpadStrokes[i], result: i === 6 ? 'retry' : 'first', attempts: i === 6 ? 2 : 1, deadBand: 0, ranInstead: [] })) },
      twotoken: { steps: [{ id: 'hold', plates: ['a'], sixPlates: false }, { id: 'close', result: 'first', pausedAfterFirst: true, sawReleaseNow: true }, { id: 'new', result: 'never' }, { id: 'memory', result: 'first' }] },
    },
    notes: { 'debrief.1': 'Once, I thought it froze.', 'deadband.said': 'nothing happened?' },
    health: { requests: 21, offMachine: [], consoleErrors: [], unexpectedTabs: [], unexpectedDownloads: [], testbedClosed: false, reloads: 0 },
    alerts: [],
    complete: true,
  };
}

test('record: one piloter\'s sheet carries every section and their words', () => {
  const markdown = renderRecordMarkdown(sampleRecord(1), content);
  for (const heading of ['## §8.1 Completeness', '## §6.1 Timing', '## Q-A', '## §6.3 Per block', '## Q-C', '## Q-B', '## The two-token strokes', '## §9 Debrief', '## Health']) {
    assert.ok(markdown.includes(heading), heading);
  }
  assert.ok(markdown.includes('> Once, I thought it froze.'));
  assert.ok(markdown.includes('Worked first time **7** of 8'));
  assert.ok(markdown.includes('| Blocks skipped (guide off) | none |'));
  assert.doesNotMatch(markdown, /Script/);
  assert.doesNotMatch(markdown, /undefined|NaN|\[object Object\]/);
});

function skippedRecord(index) {
  const record = sampleRecord(index);
  const order = record.blockOrder; // P-01: A B D C
  record.skipped = [
    { k: 1, condition: order[0], after: 'ready', at: 0 },
    { k: 4, condition: order[3], after: 'practice-done', at: 0 },
  ];
  record.blocks = record.blocks.map((block, i) => ({
    ...block,
    condition: order[i],
    status: i === 0 || i === 3 ? 'skipped' : 'done',
    findings: i === 0 || i === 3 ? null : block.findings,
  }));
  record.times.blocks = record.times.blocks.map((block, i) => ({ ...block, condition: order[i], skipped: i === 0 || i === 3, minutes: i === 0 ? null : block.minutes }));
  record.final = { ...record.final, file: `P-0${index}_after-block-2.json`, blocksRun: 2, skipped: [{ k: 1, condition: 'A' }, { k: 4, condition: 'C' }], noSus: true };
  record.notes['b4.skipWhy'] = 'Gave up on every practice stroke.';
  return record;
}

test('record: a clarification added after the session sits beside the words of the day', () => {
  const record = sampleRecord(1);
  record.notes['trackpad.prefer'] = 'i would right click on trackpad';
  record.clarifications = { device: { by: 'operator', date: '2026-11-24', text: 'Mouse preferred; on the trackpad a right-click opens the gesture menu.' } };
  const markdown = renderRecordMarkdown(record, content);
  assert.ok(markdown.includes('## Added after the session'));
  assert.ok(markdown.includes('- **Device preference** (operator, 2026-11-24): Mouse preferred'));
  assert.ok(markdown.includes('i would right click on trackpad'), 'the words of the day stay');
  const summary = renderPilotSummary([record]);
  assert.match(summary, /Mouse preferred; on the trackpad a right-click opens the gesture menu\. _\(clarified after the session\)_/);

  // P-05, 2026-11-25: a stop rule the operator explained. The alert stays; the reason sits beside it.
  record.alerts = [{ id: 'tab-1', level: 'stop', text: 'A real tab opened (view-source:x). Guide §12: stop.', at: 0 }];
  record.clarifications.stop = { by: 'operator', date: '2026-11-25', alert: 'tab-1', text: 'Opened by the operator by accident.' };
  const explained = '— _explained after the session (operator): Opened by the operator by accident._';
  assert.ok(renderRecordMarkdown(record, content).includes(`Guide §12: stop. ${explained}`));
  assert.ok(renderPilotSummary([record]).includes(`- P-01: A real tab opened (view-source:x). Guide §12: stop. ${explained}`));
});

test('record: skipped guide-off blocks are shown as skipped, with why, and no SUS', () => {
  const markdown = renderRecordMarkdown(skippedRecord(1), content);
  assert.ok(markdown.includes('| Blocks skipped (guide off) | block 1 (A), block 4 (C, after practice) |'), markdown.split('\n').find((line) => line.includes('skipped (guide')));
  assert.ok(markdown.includes('### Block 4 — condition C (guide OFF) — **skipped**'));
  assert.ok(markdown.includes('Gave up on every practice stroke.'));
  assert.ok(markdown.includes('held to the 2 blocks that ran'));
  assert.ok(markdown.includes('| Block 1 (A) **skipped** |'));
  assert.doesNotMatch(markdown, /undefined|NaN|\[object Object\]/);

  const summary = renderPilotSummary([skippedRecord(1), sampleRecord(2)]);
  assert.match(summary, /Guide-off blocks skipped: P-01 block 1 \(A\), block 4 \(C, after practice\)\./);
  assert.match(summary, /does not test the study's familiarisation \(NFR-03\)/);
  assert.match(summary, /\| P-01 \| 33\.2 \| skipped \(A\) \| 6 \| 6 \| skipped \(C\) \|/);
  assert.match(summary, /2 blocks ran; no SUS/);
  assert.doesNotMatch(summary, /Script/);
  assert.doesNotMatch(summary, /undefined|NaN/);
});

test('record: the date is this machine\'s calendar day, not UTC\'s (P-02, 2026-11-25 at 20:59 EST)', () => {
  assert.equal(localDate(new Date(2026, 10, 25, 20, 59).getTime()), '2026-11-25');
  assert.equal(localDate(new Date(2026, 10, 25, 23, 59).getTime()), '2026-11-25');
  assert.equal(localDate(new Date(2026, 0, 5, 0, 1).getTime()), '2026-01-05');
  const record = sampleRecord(2);
  record.clarifications = { date: { by: 'Claude', date: '2026-11-25', text: 'Recorded as 2026-11-26, the UTC date.' } };
  assert.ok(renderRecordMarkdown(record, content).includes('- **Date corrected** (Claude, 2026-11-25): Recorded as 2026-11-26'));
});

test('record: the summary lays piloters side by side and recommends nothing', () => {
  const summary = renderPilotSummary([sampleRecord(2), sampleRecord(1)]);
  assert.ok(summary.indexOf('| P-01 |') < summary.indexOf('| P-02 |'));
  assert.match(summary, /\| P-01 \| no \| first \| never \| Close tab \| first \|/, 'the pause column names the stroke');
  const fluent = sampleRecord(3);
  fluent.probes.twotoken.steps[1] = { ...fluent.probes.twotoken.steps[1], guideShown: false };
  assert.match(renderPilotSummary([fluent]), /\| P-03 \| no \| first \(no guide shown\) \| never \|/, 'a stroke with no pause did not test the guide');
  assert.ok(renderRecordMarkdown(fluent, content).includes('Close tab: **ok** _(the guide never appeared: no pause)_'));
  assert.match(summary, /untested: 3, 4/);
  assert.match(summary, /\*\*2 of 2\*\* observed presses in the dead band/);
  assert.match(summary, /The threshold ruling is the student's/);
  assert.doesNotMatch(summary, /undefined|NaN/);
});

// --- the hand-off to the launcher -----------------------------------------------------

test('launcher: finalizeSession files the exports and leaves the console\'s own files alone', async () => {
  const dataRoot = await mkdtemp(join(tmpdir(), 'prism-pilot-test-'));
  try {
    const dataDir = join(dataRoot, 'pilot');
    await (await import('node:fs/promises')).mkdir(dataDir, { recursive: true });
    await writeFile(join(dataDir, 'P-05_session.json'), await readFile(FIXTURE, 'utf8'));
    await writeFile(join(dataDir, 'P-05.pilot-record.json'), '{"not":"an export"}');
    const report = await finalizeSession({
      phase: 'pilot',
      dataRoot,
      dataDir,
      launchedAt: 0,
      before: [],
      downloadsDir: null,
      isSessionFile: (name) => !isConsoleFile(name),
    });
    assert.deepEqual(report.files, ['P-05_after-practice.json']);
    assert.equal(report.validations.length, 1);
    assert.ok((await readdir(dataDir)).includes('P-05.pilot-record.json'));
    assert.match(await readFile(join(dataRoot, 'session-log.csv'), 'utf8'), /P-05_after-practice\.json/);
  } finally {
    await rm(dataRoot, { recursive: true, force: true });
  }
});
