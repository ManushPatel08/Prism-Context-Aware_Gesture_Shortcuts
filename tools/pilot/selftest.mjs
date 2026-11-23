#!/usr/bin/env node
/**
 * PRISM pilot console — self-test (operator tool, Node built-ins only).
 *
 *   npm run pilot:selftest            a whole synthetic pilot session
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
  let firstPress = deadBandFirst;
  for (;;) {
    const snap = (await state()).snapshot;
    if (snap.block.block === null) return n;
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
    } catch {
      // A dead-band press may not advance the trial; the next stroke will.
    }
    await delay(120);
  }
}

async function pilot() {
  await until('the testbed', async () => (await state()).snapshot?.ready === true);
  await pause('setup');
  await api('setup-done');
  await pause('consent');
  await api('consent-open');
  await page(`document.getElementById('consent-affirm').click(); document.getElementById('consent-start').click();`);
  await until('the script step', async () => (await state()).step === 'script');
  await pause('script');
  let s = await state();
  check(s.snapshot.participantId === run.tag, `participant ID filled in as ${run.tag} (${s.snapshot.participantId})`);
  check(Number(s.snapshot.orderingIndex) === run.plan.orderingIndex, `ordering index ${run.plan.orderingIndex}`);
  await api('script-start');
  await api('blocks-begin');
  await pause('block');

  for (let k = 1; k <= 4; k += 1) {
    const condition = run.plan.order[k - 1];
    await api('start-practice');
    await until('practice to show', async () => (await state()).snapshot.block.phase === 'practice', 5000).catch(() => {});
    s = await state();
    check(s.snapshot.block.phase === 'practice' && s.snapshot.block.condition === condition, `block ${k}: practice running in ${condition}`);
    const practiced = await trials(condition);
    check(practiced === 4, `block ${k}: 4 practice trials (${practiced})`);
    await until('the panel to settle', async () => (await state()).blocks[k - 1].status === 'practice-done');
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
  check(s.final.completeness.ok, `§8.1 on the final export: ${s.final.completeness.lines.join(' · ')}`);
  check(s.final.counts.trials === 112 && s.final.counts.questionnaires === 5, '112 trial records and 5 questionnaires');
  check(s.final.counts.guideOnsets > 0, `guide onsets recorded (${s.final.counts.guideOnsets})`);
  check(s.presses.overall.deadBand >= 4, `the observer saw the dead-band presses (${s.presses.overall.deadBand})`);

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
  await api('setup-done');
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
    for (const name of ['P-01_after-block-1.json', 'P-01_after-block-2.json', 'P-01_after-block-3.json', 'P-01_final.json', 'P-01.pilot-record.json', 'P-01.pilot-record.md', 'P-01_network.har', 'PILOT-SUMMARY.md']) {
      check(names.includes(name), `wrote ${name}`);
    }
    check(report.validations.every((result) => result.ok), 'the launcher validation passes every export');
    const record = JSON.parse(await readFile(join(run.dataDir, 'P-01.pilot-record.json'), 'utf8'));
    check(record.complete === true, 'the record says complete');
    check(record.health.offMachine.length === 0, 'no request left the machine');
    const markdown = await readFile(join(run.dataDir, 'P-01.pilot-record.md'), 'utf8');
    check(markdown.includes('(self-test answer 4)') && markdown.includes('## Q-A'), 'the Markdown record carries the answers');
  }
  const stops = run.alerts.filter((alert) => alert.level === 'stop');
  check(stops.length === 0, `no stop rule tripped${stops.length ? `: ${stops.map((alert) => alert.text).join(' | ')}` : ''}`);
}

say(problems.length === 0 ? 'PASS' : `FAIL (${problems.length}): ${problems.join(' | ')}`);
if (problems.length === 0 && !KEEP) await rm(dataRoot, { recursive: true, force: true }).catch(() => {});
else say(`files kept in ${dataRoot}`);
process.exitCode = problems.length === 0 ? 0 : 1;
if (existsSync(dataRoot) && problems.length === 0 && !KEEP) say('could not delete the throwaway folder');
