#!/usr/bin/env node
/**
 * PRISM pilot console — self-test (operator tool, Node built-ins only).
 *
 *   npm run pilot:selftest            a whole synthetic pilot session
 *   npm run pilot:selftest -- --skip  the same, skipping both guide-off blocks
 *                                     (A before it starts, C after its practice)
 *   npm run pilot:selftest -- --bench the bench check
 *
 * Runs the real console against the real testbed in a visible Chrome, with a
 * synthetic piloter: it ticks consent, draws every practice and logged stroke
 * (right-button drags through the DevTools protocol — pauses in guide-on blocks,
 * one dead-band press per block), answers the ratings and the final
 * questionnaire, does both probes and types debrief answers, pressing the
 * console's own buttons through its own API. Everything lands in a throwaway
 * data folder in the OS temp directory, never in `data/` — so no synthetic
 * file can be mistaken for a piloter's — and the folder is deleted when the
 * run passes. It proves the console end to end before a person sits down; it
 * is not pilot data and nothing from it is kept.
 */

import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PilotConsole } from './console.mjs';

const BENCH = process.argv.includes('--bench');
const SKIP = process.argv.includes('--skip');
const KEEP = process.argv.includes('--keep');
// --hold=DIR pauses on each console screen (for screenshots) until DIR/go-<screen> exists.
const HOLD = process.argv.find((arg) => arg.startsWith('--hold='))?.slice('--hold='.length) ?? null;
const delay = (ms) => new Promise((done) => setTimeout(done, ms));
const say = (line) => process.stdout.write(`selftest: ${line}\n`);
const problems = [];
const check = (ok, what) => {
  say(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

const dataRoot = await mkdtemp(join(tmpdir(), 'prism-pilot-selftest-'));
const run = new PilotConsole({ mode: BENCH ? 'bench' : 'pilot', dataRoot, say: (line) => say(`[console] ${line}`) });
await run.start();

const api = async (type, extra = {}) => {
  const response = await fetch(`${run.consoleOrigin}/api/action`, {
    method: 'POST',
    headers: { 'x-pilot-token': run.token, 'content-type': 'application/json' },
    body: JSON.stringify({ type, ...extra }),
  });
  const answer = await response.json();
  if (!answer.ok) throw new Error(`${type}: ${answer.error}`);
  return answer.state;
};
const state = async () => {
  const response = await fetch(`${run.consoleOrigin}/api/state`, { headers: { 'x-pilot-token': run.token } });
  return response.json();
};
const page = (expression) => run.evaluate(expression);
const until = async (what, test, timeoutMs = 20000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await test()) return true;
    await delay(150);
  }
  throw new Error(`timed out waiting for ${what}`);
};
const mouse = (type, x, y, buttons = 0, button = 'none', clickCount = 0) =>
  run.cdp.send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount }, run.session);
async function pause(label) {
  if (!HOLD) return;
  await writeFile(join(HOLD, 'at.txt'), `${label}
${run.consoleUrl}
`, 'utf8');
  say(`holding on "${label}" until ${join(HOLD, `go-${label}`)} exists`);
  while (!existsSync(join(HOLD, `go-${label}`))) await delay(300);
}
const VECTORS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };

/** A right-button stroke from (x, y): `dirs` of 60 px each, optional pauses. */
async function stroke(x, y, dirs, { step = 60, pauseMs = 0, holdFirstMs = 0 } = {}) {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y, 2, 'right', 1);
  if (holdFirstMs) await delay(holdFirstMs);
  let cx = x;
  let cy = y;
  for (const dir of dirs) {
    const [dx, dy] = VECTORS[dir];
    for (let i = 0; i < 6; i += 1) {
      cx += (dx * step) / 6;
      cy += (dy * step) / 6;
      await mouse('mouseMoved', cx, cy, 2, 'right');
      await delay(14);
    }
    if (pauseMs) await delay(pauseMs);
  }
  await mouse('mouseReleased', cx, cy, 0, 'right', 1);
}

/** A point to press on for a context, scrolled into view first. */
async function pointFor(context) {
  const point = await page(`(() => {
    const kind = ${JSON.stringify(context)};
    let el = null;
    if (kind === 'link') el = document.querySelector('main [data-prism-context="link"]');
    else if (kind === 'image') el = document.querySelector('main [data-prism-context="image"]');
    else el = [...document.querySelectorAll('main p')].find((p) => !p.querySelector('a, img') && p.textContent.trim().length > 120);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    if (kind === 'selection') {
      const text = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim().length > 30);
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, 24);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      const b = range.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    }
    getSelection().removeAllRanges();
    if (kind === 'page') return { x: r.left + Math.min(80, r.width / 3), y: r.top + 12 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!point) throw new Error(`no ${context} target on the testbed`);
  return point;
}

async function fillQuestionnaire() {
  const answered = await page(`(() => {
    const m = document.getElementById('questionnaire-mount');
    const ranges = [...m.querySelectorAll('input[type=range]')];
    ranges.forEach((r, i) => { r.value = String(Number(r.min) + (Number(r.max) - Number(r.min)) * ((i % 4) + 1) / 5); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
    const groups = [...new Set([...m.querySelectorAll('input[type=radio]')].map((x) => x.name))];
    for (const g of groups) { const options = [...m.querySelectorAll('input[type=radio]')].filter((x) => x.name === g); options[Math.min(2, options.length - 1)].click(); }
    m.querySelector('.questionnaire__submit, button[type=submit]').click();
    return ranges.length + groups.length;
  })()`);
  await until('the questionnaire to be stored', async () => (await state()).snapshot?.questionnaireStored === true);
  return answered;
}

async function trials(condition, { deadBandFirst = false } = {}) {
  const guide = condition === 'B' || condition === 'D';
  let n = 0;
  let stuck = 0;
  let firstPress = deadBandFirst;
  for (;;) {
    const snap = (await state()).snapshot;
    if (snap.block.block === null) return n;
    if (stuck >= 12) {
      throw new Error(`no trial advanced for 12 strokes in ${condition} (${snap.statusBlock} · ${snap.statusTrial} · panel: ${snap.panelMessage || '—'})`);
    }
    const before = snap.statusTrial;
    const { x, y } = await pointFor('page');
    if (firstPress) {
      firstPress = false;
      await stroke(x, y, ['D'], { step: 20 });
    } else {
      await stroke(x, y, n % 3 === 0 ? ['D', 'R'] : ['L'], { pauseMs: guide && n % 2 === 0 ? 380 : 0 });
    }
    try {
      await until('the next trial', async () => {
        const s = (await state()).snapshot;
        return s.statusTrial !== before || s.block.block === null;
      }, 2500);
      n += 1;
      stuck = 0;
    } catch {
      // A dead-band press may not advance the trial; the next stroke will.
      stuck += 1;
    }
    await delay(120);
  }
}

async function pilot() {
  await until('the testbed', async () => (await state()).snapshot?.ready === true);
  let s = await state();
  check(s.step === 'consent', `the console opens on consent, with no setup screen (${s.step})`);
  if (SKIP) {
    s = await api('skip-guide-off', { on: true });
    const marked = s.blocks.filter((block) => block.status === 'skipped').map((block) => block.condition).sort().join('');
    check(marked === 'AC' && s.current === 2, `skipping both guide-off blocks up front marks A and C and starts at block 2 (${marked}, block ${s.current})`);
    await pause('consent');
    s = await api('skip-guide-off', { on: false });
    check(s.blocks.every((block) => block.status === 'ready') && s.current === 1, 'the up-front skip can be undone before block 1');
  } else {
    await pause('consent');
  }
  await api('consent-open');
  await page(`document.getElementById('consent-affirm').click(); document.getElementById('consent-start').click();`);
  await until('block 1, straight after consent', async () => (await state()).step === 'block');
  s = await state();
  check(s.snapshot.participantId === run.tag, `participant ID filled in as ${run.tag} (${s.snapshot.participantId})`);
  check(Number(s.snapshot.orderingIndex) === run.plan.orderingIndex, `ordering index ${run.plan.orderingIndex}`);
  await pause('block');

  for (let k = 1; k <= 4; k += 1) {
    const condition = run.plan.order[k - 1];
    if (SKIP && condition === 'A') {
      // Skipped before it starts.
      s = await api('skip-block', { k, confirm: true });
      check(s.blocks[k - 1].status === 'skipped' && s.current === k + 1, `block ${k} (A) skipped before it started; block ${s.current} is next`);
      continue;
    }
    await api('start-practice');
    await until('practice to show', async () => (await state()).snapshot.block.phase === 'practice', 5000).catch(() => {});
    s = await state();
    check(s.snapshot.block.phase === 'practice' && s.snapshot.block.condition === condition, `block ${k}: practice running in ${condition}`);
    const practiced = await trials(condition);
    check(practiced === 4, `block ${k}: 4 practice trials (${practiced})`);
    await until('the panel to settle', async () => (await state()).blocks[k - 1].status === 'practice-done');
    if (SKIP && condition === 'C') {
      // Skipped after its practice: the last block, so the blocks are over.
      await pause('skip');
      await api('note', { key: `b${k}.skipWhy`, value: '(self-test: skipped after practice)' });
      s = await api('skip-block', { k, confirm: true });
      check(s.blocks[k - 1].status === 'skipped', `block ${k} (C) skipped after its practice`);
      await until('the final step', async () => (await state()).step === 'final');
      continue;
    }
    await api('start-logged');
    await until('the logged block to show', async () => (await state()).snapshot.block.phase === 'test', 5000);
    const logged = await trials(condition, { deadBandFirst: true });
    check(logged >= 24, `block ${k}: 24 logged trials (${logged} presses advanced)`);
    await until('the ratings', async () => (await state()).snapshot.questionnaireOpen === true);
    await fillQuestionnaire();
    await until(`block ${k}'s export`, async () => (await state()).blocks[k - 1].exportFile !== null, 15000);
    if (k < 4) {
      await page(`document.getElementById('questionnaire-continue').click()`);
      await until(`block ${k} done`, async () => (await state()).blocks[k - 1].status === 'done');
      s = await state();
      check(s.blocks[k - 1].completeness?.ok === true, `block ${k}: export audited, 0 incomplete (${s.blocks[k - 1].exportFile})`);
      if (k === 1) await pause('block-done');
      await api('next-block');
    } else {
      await page(`document.getElementById('questionnaire-continue').click()`);
      await until('the final questionnaire', async () => {
        const q = (await state()).snapshot;
        return q.questionnaireOpen && !q.questionnaireStored;
      });
      await fillQuestionnaire();
      await until('the final export', async () => (await state()).final !== null, 15000);
      await page(`document.getElementById('questionnaire-continue').click()`);
      await until('the final step', async () => (await state()).step === 'final');
    }
  }
  s = await state();
  check(s.final.completeness.ok, `§8.1 on the final export: ${s.final.completeness.lines.join(' · ')}${s.final.completeness.problems.length ? ` — ${s.final.completeness.problems.join('; ')}` : ''}`);
  if (SKIP) {
    // B and D ran in full (2 × 28); C's 4 practice trials stay in the file; no SUS.
    check(s.final.counts.trials === 60 && s.final.counts.questionnaires === 2, `60 trial records and 2 questionnaires (${s.final.counts.trials}, ${s.final.counts.questionnaires})`);
    check(s.final.noSus === true && s.final.blocksRun === 2, 'the last block\'s export stands as final: 2 blocks ran, no SUS');
    check(s.blocks.filter((block) => block.findings).map((block) => block.condition).join('') === 'BD', 'findings belong to blocks B and D');
  } else {
    check(s.final.counts.trials === 112 && s.final.counts.questionnaires === 5, '112 trial records and 5 questionnaires');
  }
  check(s.final.counts.guideOnsets > 0, `guide onsets recorded (${s.final.counts.guideOnsets})`);
  check(s.presses.overall.deadBand >= (SKIP ? 2 : 4), `the observer saw the dead-band presses (${s.presses.overall.deadBand})`);
  const ranAny = (b) => b && (b.status === 'done' || (b.status === 'skipped' && b.skippedAfter !== 'ready'));
  check(s.presses.byBlock.every((group) => group.block === null || ranAny(s.blocks[group.block - 1])), `every press is filed under a block that ran (${s.presses.byBlock.map((group) => group.block).join(', ')})`);

  await pause('final');
  // §7.2 — the eight strokes, each first time.
  await api('probe-start', { kind: 'trackpad' });
  const plan = [
    ['page', ['D']],
    ['page', ['U']],
    ['link', ['D']],
    ['link', ['L']],
    ['image', ['D']],
    ['selection', ['L']],
    ['page', ['D', 'R']],
    ['page', ['U', 'R']],
  ];
  for (const [i, [context, dirs]] of plan.entries()) {
    await until(`trackpad stroke ${i + 1}`, async () => (await state()).probe?.i === i, 8000);
    await delay(250);
    const { x, y } = await pointFor(context);
    await stroke(x, y, dirs);
    await delay(700);
  }
  await until('the trackpad results', async () => (await state()).probeResults.trackpad !== null, 10000);
  s = await state();
  const firsts = s.probeResults.trackpad.steps.filter((step) => step.result === 'first').length;
  check(firsts === 8, `trackpad probe scored 8 of 8 first time (${s.probeResults.trackpad.steps.map((step) => step.result).join(', ')})`);

  await pause('trackpad-done');
  // §7.5 — hold still, close tab, new tab, close tab from memory in C.
  await api('probe-start', { kind: 'twotoken' });
  const two = [
    { dirs: ['D'], holdFirstMs: 700 },
    { dirs: ['D', 'R'], pauseMs: 400 },
    { dirs: ['U', 'R'], pauseMs: 400 },
    { dirs: ['D', 'R'] },
  ];
  for (const [i, move] of two.entries()) {
    await until(`two-token step ${i + 1}`, async () => (await state()).probe?.i === i, 8000);
    await delay(250);
    const { x, y } = await pointFor('page');
    await stroke(x, y, move.dirs, move);
    await delay(700);
  }
  await until('the two-token results', async () => (await state()).probeResults.twotoken !== null, 10000);
  s = await state();
  const byId = Object.fromEntries(s.probeResults.twotoken.steps.map((step) => [step.id, step]));
  check(byId.hold?.sixPlates === true, `holding still showed the six page plates (${(byId.hold?.plates ?? []).join(', ')})`);
  check(byId.close?.result === 'first' && byId.new?.result === 'first' && byId.memory?.result === 'first', 'two-token strokes scored');
  check(byId.close?.pausedAfterFirst === true, 'the pause after the first direction was seen');
  check(byId.close?.sawReleaseNow === true, 'the Close tab plate read "release now"');

  for (let q = 1; q <= 7; q += 1) await api('note', { key: `debrief.${q}`, value: `(self-test answer ${q})` });
  await api('note', { key: 'trackpad.prefer', value: '(self-test)' });
  await api('note', { key: 'b1.quotes', value: '(self-test quote)' });
  await api('goto', { step: 'debrief' });
  await pause('debrief');
  await api('goto', { step: 'review' });
  await pause('review');
  await api('finish');
}

async function bench() {
  await until('the testbed', async () => (await state()).snapshot?.ready === true);
  await api('consent-open');
  await page(`document.getElementById('consent-affirm').click(); document.getElementById('consent-start').click();`);
  await until('the bench checks', async () => (await state()).probe?.kind === 'bench');
  let { x, y } = await pointFor('page');
  await stroke(x, y, ['D', 'R'], { pauseMs: 450 });
  await until('check 2', async () => (await state()).probe?.i === 1, 6000);
  ({ x, y } = await pointFor('page'));
  await stroke(x, y, ['D'], { pauseMs: 10200 });
  await until('check 3', async () => (await state()).probe?.i === 2, 8000);
  ({ x, y } = await pointFor('page'));
  await stroke(x, y, ['D'], { pauseMs: 10200 });
  await until('the bench result', async () => Boolean((await state()).probeResults.bench?.summary), 20000);
  const s = await state();
  for (const line of s.probeResults.bench.summary.checks) check(line.ok, `bench: ${line.name}`);
  await api('bench-delete');
  await api('finish');
}

let crashed = null;
try {
  await (BENCH ? bench() : pilot());
} catch (error) {
  crashed = error;
  say(`FAIL ${error.message}`);
  try {
    const s = await state();
    say(`at: step ${s.step}, probe ${JSON.stringify(s.probe)}, results ${JSON.stringify(s.probeResults)}`);
    say(`snapshot: ${JSON.stringify(s.snapshot)}`);
    say(`last presses: ${JSON.stringify(run.presses.slice(-3).map(({ guideFrames, ...rest }) => ({ ...rest, frames: guideFrames.length })))}`);
  } catch {
    // the console may already be gone
  }
  problems.push(error.message);
  await run.closeBrowser();
}
await run.exited;
const report = await run.wrapUp();
for (const line of run.summaryLines(report)) say(line);

if (!crashed) {
  const names = await readdir(run.dataDir);
  if (BENCH) {
    check(names.some((name) => /^bench-check-.*\.json$/.test(name)), 'bench-check file written');
    check(!names.some((name) => name.startsWith('P-16_')), 'bench export deleted on request');
  } else {
    const expected = SKIP
      ? ['P-01_after-block-1.json', 'P-01_after-block-2.json']
      : ['P-01_after-block-1.json', 'P-01_after-block-2.json', 'P-01_after-block-3.json', 'P-01_final.json'];
    for (const name of [...expected, 'P-01.pilot-record.json', 'P-01.pilot-record.md', 'P-01_network.har', 'PILOT-SUMMARY.md']) {
      check(names.includes(name), `wrote ${name}`);
    }
    if (SKIP) {
      check(!names.includes('P-01_final.json'), 'no _final file: no SUS was asked');
      // C's practice ran after D's export, so the console exported once more: the
      // newer file takes the plain name, D's own export steps down to _dup1.
      check(names.includes('P-01_after-block-2_dup1.json'), 'the export taken after the skip keeps the earlier one as _dup1');
      check(run.final?.file === 'P-01_after-block-2.json', `the final record is the newest export (${run.final?.file})`);
    }
    check(report.validations.every((result) => result.ok), 'the launcher validation passes every export');
    const record = JSON.parse(await readFile(join(run.dataDir, 'P-01.pilot-record.json'), 'utf8'));
    check(record.complete === true, 'the record says complete');
    check(record.health.offMachine.length === 0, 'no request left the machine');
    check(record.times.script === undefined, 'the record has no script timing');
    if (SKIP) {
      check(record.skipped.map((block) => `${block.condition}:${block.after}`).join(' ') === 'A:ready C:practice-done', `the record lists the skips (${record.skipped.map((block) => `${block.condition}:${block.after}`).join(' ')})`);
    }
    const markdown = await readFile(join(run.dataDir, 'P-01.pilot-record.md'), 'utf8');
    check(markdown.includes('(self-test answer 4)') && markdown.includes('## Q-A'), 'the Markdown record carries the answers');
    if (SKIP) check(markdown.includes('**skipped**') && markdown.includes('(self-test: skipped after practice)'), 'the Markdown record shows the skipped blocks and why');
  }
  const stops = run.alerts.filter((alert) => alert.level === 'stop');
  check(stops.length === 0, `no stop rule tripped${stops.length ? `: ${stops.map((alert) => alert.text).join(' | ')}` : ''}`);
}

say(problems.length === 0 ? 'PASS' : `FAIL (${problems.length}): ${problems.join(' | ')}`);
if (problems.length === 0 && !KEEP) await rm(dataRoot, { recursive: true, force: true }).catch(() => {});
else say(`files kept in ${dataRoot}`);
process.exitCode = problems.length === 0 ? 0 : 1;
if (existsSync(dataRoot) && problems.length === 0 && !KEEP) say('could not delete the throwaway folder');
