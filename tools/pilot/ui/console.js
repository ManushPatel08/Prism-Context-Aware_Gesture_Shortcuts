// PRISM pilot console — the page. Talks only to its own server on 127.0.0.1
// (token in the URL fragment, never sent); renders the step the session is at;
// saves every field as it is typed. No correctness and no dead-band numbers are
// shown while a piloter can see the screen: those appear in Review, after they
// have left (guide §2 rule 3, §6.2).
import {
  DEAD_BAND_FIELDS,
  SESSION_FIELDS,
  SETUP_FIELDS,
  SIMULATION_FIELDS,
  TRACKPAD_FIELDS,
  TWO_TOKEN_FIELDS,
  blockFields,
  skipFields,
} from './forms.mjs';

const token = new URLSearchParams(location.hash.slice(1)).get('k') ?? '';
const $ = (id) => document.getElementById(id);
let content = null;
let state = null;
let clockOffset = 0;
let lastKey = '';
// The block whose "skip it?" question is open (asked on this page only).
let askSkip = null;
const pendingNotes = new Map();
const noteTimers = new Map();

// --- helpers -------------------------------------------------------------------

const e = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inline = (text) =>
  e(text)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.+?)\*/g, '<i>$1</i>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/&amp;nbsp;/g, '&nbsp;');
const md = (text) =>
  String(text ?? '')
    .split(/\n{2,}/)
    .map((para) => {
      const p = para.trim();
      if (!p) return '';
      if (p === '---') return '<hr>';
      const heading = /^#+\s+(.*)$/.exec(p);
      if (heading) return `<h2>${inline(heading[1])}</h2>`;
      return `<p>${inline(p.replace(/\n/g, ' '))}</p>`;
    })
    .join('');
const now = () => Date.now() + clockOffset;
const mins = (from, to) => (Number.isFinite(from) ? ((Number.isFinite(to) ? to : now()) - from) / 60000 : null);
const mmss = (ms) => {
  if (!Number.isFinite(ms) || ms < 0) return '0:00';
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const condLabel = (id) => content?.conditions?.[id]?.replace(/^[A-D]\s+/, '') ?? id;
const guideOn = (id) => id === 'B' || id === 'D';
const skipped = (block) => block.status === 'skipped';
const nextToRun = (k) => state.blocks.find((block) => block.k > k && !skipped(block)) ?? null;
// The testbed counts only the blocks it completed, so after a skip its number runs behind.
const testbedNumber = (block) => 1 + state.blocks.filter((other) => other.k < block.k && other.status === 'done').length;

async function api(path, body) {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-pilot-token': token, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`the console answered ${response.status}`);
  return response.json();
}

function toast(text) {
  const element = $('toast');
  element.textContent = text;
  element.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (element.hidden = true), 5000);
}

async function act(type, extra = {}) {
  try {
    const answer = await api('/api/action', { type, ...extra });
    if (answer.state) apply(answer.state);
    if (!answer.ok) toast(answer.error);
    return answer.ok;
  } catch (error) {
    toast(`Could not reach the console: ${error.message}`);
    return false;
  }
}

function saveNote(key, value, immediate = false) {
  pendingNotes.set(key, value);
  clearTimeout(noteTimers.get(key));
  const send = async () => {
    const ok = await act('note', { key, value });
    if (ok && pendingNotes.get(key) === value) pendingNotes.delete(key);
  };
  if (immediate) send();
  else noteTimers.set(key, setTimeout(send, 450));
}

const noteValue = (key) => (pendingNotes.has(key) ? pendingNotes.get(key) : state?.notes?.[key] ?? '');

// --- fields --------------------------------------------------------------------

function fieldHtml(field, hint = '') {
  const value = noteValue(field.key);
  const id = `f-${field.key.replace(/\W/g, '-')}`;
  const help = hint ? `<span class="auto">${hint}</span>` : field.hint ? `<span class="auto">${e(field.hint)}</span>` : '';
  if (field.type === 'choice') {
    return `<div class="field" role="group" aria-labelledby="${id}"><span id="${id}">${e(field.label)}</span>${help}<div class="choices">${field.options
      .map(
        (option) =>
          `<label><input type="radio" name="${e(field.key)}" data-key="${e(field.key)}" value="${e(option)}" ${value === option ? 'checked' : ''}>${e(option)}</label>`,
      )
      .join('')}</div></div>`;
  }
  if (field.type === 'long') {
    return `<label class="field" for="${id}"><span>${e(field.label)}</span>${help}<textarea id="${id}" data-key="${e(field.key)}" rows="3">${e(value)}</textarea></label>`;
  }
  const type = field.type === 'number' ? 'number' : 'text';
  return `<label class="field" for="${id}"><span>${e(field.label)}</span>${help}<input id="${id}" type="${type}" ${type === 'number' ? 'min="0" step="1" inputmode="numeric"' : ''} data-key="${e(field.key)}" value="${e(value)}"></label>`;
}

const fieldsHtml = (fields, hints = {}) => `<div class="fields">${fields.map((field) => fieldHtml(field, hints[field.key] ?? '')).join('')}</div>`;

function blockFieldsFor(block) {
  return blockFields(block.k).filter((field) => !field.when || (field.when === 'guide') === guideOn(block.condition));
}

function blockHints(block) {
  const f = block.findings;
  if (!f) return {};
  const p = `b${block.k}`;
  return {
    [`${p}.guidePause`]: `Export: the guide was recorded on ${f.guideOnsets} of ${f.trials} trials.`,
    [`${p}.pausedOn`]: `Export: guide onset on ${f.guideOnsets} of ${f.trials}.`,
    [`${p}.drawn`]: `Export: guide recorded on ${f.guideOnsets} trials (must be 0).`,
    [`${p}.gaveUp`]: `Export: ${f.noCommand} trial(s) ran no command.`,
  };
}

// --- the frame ------------------------------------------------------------------

function stepList() {
  if (state.mode === 'bench') {
    return [
      { id: 'consent', label: 'Consent (you tick it)' },
      { id: 'bench', label: 'The three checks' },
      { id: 'done', label: 'Result' },
    ];
  }
  const blocks = state.blocks.map((block) => ({
    id: 'block',
    k: block.k,
    label: `Block ${block.k} · ${block.condition}`,
    sub: skipped(block) ? 'skipped' : condLabel(block.condition),
  }));
  return [
    { id: 'consent', label: 'Consent' },
    ...blocks,
    { id: 'final', label: state.blocksToRun === 4 ? 'Final questionnaire' : 'Blocks finished' },
    { id: 'trackpad', label: 'Trackpad probe' },
    { id: 'twotoken', label: 'Two-token probe' },
    { id: 'debrief', label: 'Debrief' },
    { id: 'review', label: 'Review and finish' },
  ];
}

function stepState(item) {
  const order = state.steps;
  const at = order.indexOf(state.step);
  const mine = order.indexOf(item.id);
  if (item.id === 'block') {
    const block = state.blocks[item.k - 1];
    if (skipped(block)) return 'skipped';
    if (state.step === 'block' && state.current === item.k) return 'now';
    if (block.status === 'done') return 'done';
    return at > mine ? 'done' : '';
  }
  if (item.id === state.step) return 'now';
  return mine < at ? 'done' : '';
}

function renderSteps() {
  $('steps').innerHTML = stepList()
    .map((item) => {
      const s = stepState(item);
      return `<li><button type="button" class="step ${s}" data-goto="${item.id}" ${item.k ? `data-k="${item.k}"` : ''} ${s === 'now' ? 'aria-current="step"' : ''}><span class="tick" aria-hidden="true"></span><span>${e(item.label)}${item.sub ? `<small>${e(item.sub)}</small>` : ''}</span></button></li>`;
    })
    .join('');
}

function segments() {
  const t = state.times;
  const b = state.blocks;
  if (state.mode === 'bench') return [];
  const run = b.filter((block) => !skipped(block));
  const list = [
    { id: 'consent', label: 'Consent', target: 1.5, from: t.consentShown ?? t.consentStart, to: t.consentDone },
    ...run.map((block) => ({ id: `block${block.k}`, label: `Block ${block.k}`, target: 6.2, from: block.practiceAt, to: block.ratingsAt ?? block.savedAt })),
    // The SUS comes only after four blocks; with a skip there is no final questionnaire.
    ...(run.length === 4 ? [{ id: 'final', label: 'Final', target: 2.5, from: run[3].ratingsAt, to: t.finalSaved }] : []),
    { id: 'probes', label: 'Probes', target: 12, from: t.trackpadStart, to: t.twotokenEnd },
    { id: 'debrief', label: 'Debrief', target: 8, from: t.debriefStart, to: t.debriefEnd },
  ];
  return list;
}

function renderStrip() {
  const list = segments();
  const strip = $('strip');
  strip.hidden = list.length === 0;
  const total = list.reduce((sum, seg) => sum + seg.target, 0);
  strip.innerHTML = list
    .map((seg) => {
      const used = mins(seg.from, seg.to);
      const running = Number.isFinite(seg.from) && !Number.isFinite(seg.to);
      const share = used === null ? 0 : Math.min(1, used / seg.target);
      const over = used !== null && used > seg.target * 1.25;
      const label = `${seg.label} ${used === null ? `· ${seg.target} min` : `${used.toFixed(1)} / ${seg.target}`}`;
      return `<div class="seg ${running ? 'now' : ''} ${over ? 'over' : ''}" style="flex:${seg.target / total}" title="${e(label)} minutes"><div class="seg-bar"><div class="seg-fill" style="width:${(share * 100).toFixed(1)}%"></div></div><div class="seg-label">${e(label)}</div></div>`;
    })
    .join('');
}

function renderTop() {
  const scope = state.mode === 'bench' ? 'bench check · P-16 · data\\smoke' : `piloter ${state.index} · ${state.tag}`;
  $('scope').textContent = scope;
  document.title = state.mode === 'bench' ? 'Bench check · pilot console' : `${state.tag} · pilot console`;
  const h = state.health;
  const healthy = h.offMachine.length === 0 && h.consoleErrorCount === 0 && h.unexpectedTabs.length === 0 && h.unexpectedDownloads.length === 0 && h.testbedOpen;
  const start = state.times.consentShown ?? state.times.consentStart;
  const facts = [];
  if (state.mode === 'pilot') {
    const order = state.blocks.map((block) => (skipped(block) ? `<s title="skipped">${block.condition}</s>` : block.condition)).join(' ');
    facts.push(`<span class="fact">Order <b>${order}</b></span>`);
  }
  facts.push(`<span class="fact">Session <b>${start ? mmss(now() - start) : '—'}</b></span>`);
  facts.push(`<span class="fact"><span class="dot ${healthy ? '' : 'bad'}"></span>${healthy ? 'Stop rules clear' : '<b>Stop rule tripped</b>'}</span>`);
  facts.push(`<span class="fact">Requests <b>${h.requests}</b> · off machine <b>${h.offMachine.length}</b></span>`);
  facts.push(`<span class="fact">Console errors <b>${h.consoleErrorCount}</b></span>`);
  $('facts').innerHTML = facts.join('');
  $('withdraw-open').hidden = state.mode !== 'pilot' || state.finishing;
  $('withdraw-tag').textContent = state.tag;
}

function renderAlerts() {
  const alerts = [...state.alerts].sort((a, b) => (a.level === 'stop' ? -1 : 1) - (b.level === 'stop' ? -1 : 1));
  $('alerts').innerHTML = alerts
    .map(
      (alert) =>
        `<div class="alert ${alert.level === 'stop' ? 'stop' : 'warn'}" role="alert"><span class="pill ${alert.level === 'stop' ? 'bad' : 'warn'}">${alert.level === 'stop' ? 'Stop' : 'Check'}</span><div><b>${e(alert.text)}</b>${
          alert.level === 'stop' ? '<span>Stop the pilot, write down exactly what you saw and at which step, and tell Claude. Do not adjust a step to make it pass.</span>' : ''
        }</div>${alert.level === 'stop' ? '' : `<button type="button" class="btn quiet" data-dismiss="${e(alert.id)}">Dismiss</button>`}</div>`,
    )
    .join('');
}

function renderLive() {
  const s = state.snapshot;
  const h = state.health;
  const parts = [];
  if (s) {
    const q = s.questionnaireOpen ? (s.questionnaireStored ? 'ratings saved — waiting for them to continue' : 'rating questions on screen') : 'none open';
    parts.push(`<section class="panel"><h2>Testbed now</h2>
      <p class="line"><b>${e(s.statusBlock || '—')}</b></p>
      <p class="line muted">${e(s.statusTrial || '')}</p>
      <p class="line muted">Questionnaire: ${e(q)}</p>
      <p class="line muted">Participant ${e(s.participantId || '—')} · ordering ${e(s.orderingIndex || '—')}</p>
      <p class="line muted">${e(s.exportCounts || '')}</p>
      ${s.panelMessage ? `<p class="line">Panel: ${e(s.panelMessage)}</p>` : ''}</section>`);
  } else {
    parts.push('<section class="panel"><h2>Testbed now</h2><p class="muted">Loading the testbed…</p></section>');
  }
  const checks = [
    ['Requests off the machine', h.offMachine.length],
    ['Console errors', h.consoleErrorCount],
    ['Real tabs opened', h.unexpectedTabs.length],
    ['Real downloads', h.unexpectedDownloads.length],
    ['Testbed reloads', h.reloads],
  ];
  parts.push(`<section class="panel"><h2>Stop rules the browser can see</h2><ul>${checks
    .map(([name, n]) => `<li><span><span class="dot ${n === 0 ? '' : 'bad'}" style="display:inline-block;margin-right:8px"></span>${name}</span><b>${n}</b></li>`)
    .join('')}<li><span><span class="dot ${h.testbedOpen ? '' : 'bad'}" style="display:inline-block;margin-right:8px"></span>Testbed tab open</span><b>${h.testbedOpen ? 'yes' : 'NO'}</b></li></ul>
    <p class="muted" style="margin:10px 0 0">The rest of §12 is yours to watch: the guide in A or C, plates that don't prune, a guide that follows the pointer, a trial that won't advance.</p></section>`);
  if (state.exports.length) {
    parts.push(`<section class="panel"><h2>Saved to ${e(state.phase === 'smoke' ? 'data\\smoke' : 'data\\pilot')}</h2><ul>${state.exports
      .map((entry) => `<li><span>${e(entry.file)}</span><span class="muted">${new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></li>`)
      .join('')}</ul></section>`);
  }
  $('live').innerHTML = parts.join('');
}

// --- the steps -------------------------------------------------------------------

function orderChips(currentK = null) {
  return state.blocks
    .map((block) => {
      const tone = skipped(block) ? 'skipped' : block.k === currentK ? 'now' : block.status === 'done' ? 'done' : '';
      return `<span class="cond ${tone}" ${skipped(block) ? 'title="skipped"' : ''}><b>${block.k}</b>${block.condition}${currentK === null ? ` · ${e(condLabel(block.condition))}` : ''}</span>`;
    })
    .join('');
}

function viewConsent() {
  if (state.mode === 'bench') {
    const done = Boolean(state.times.consentDone);
    return `<div class="panel"><div class="head"><h1>Bench check — before anyone arrives</h1>
      <p class="lede">You play the piloter, as P-16 in condition D, then C, then A. The console checks what the guide asks you to check in §3 step 5 and says pass or fail. Its files go to <code>data\\smoke</code>.</p></div>
      <ol class="next"><li>Press the button below. The testbed comes to the front with its consent box.</li><li>Tick it and press <b>Start session</b> yourself.</li><li>A card at the top of the testbed tells you each move. Follow it.</li></ol>
      <div class="actions"><button type="button" class="btn primary big" data-act="consent-open" ${done ? 'disabled' : ''}>Show the consent box</button></div></div>`;
  }
  const done = Boolean(state.times.consentDone);
  const started = state.blocks.some((block) => block.practiceAt !== null || block.loggedAt !== null);
  const offSkipped = state.blocks.filter((block) => !guideOn(block.condition)).every(skipped);
  const skipChoice = started
    ? ''
    : `<div class="skip-box"><ul class="checklist"><li><label><input type="checkbox" data-skip-up-front ${offSkipped ? 'checked' : ''}><span><b>Skip both guide-off blocks (A and C) for this piloter.</b> Only B and D run. The testbed asks its final questionnaire only after four blocks, so there will be none.</span></label></li></ul>
        <p class="note" style="margin:10px 0 0">Or leave it, and decide when you reach each one: a guide-off block can be skipped before it starts or after its four practice trials.</p></div>`;
  return `<div class="panel"><div class="head"><h1>Piloter ${state.index} — ${e(state.tag)}</h1>
      <p class="lede">The participant index (${state.index}) and the ordering index (${state.plan.orderingIndex}) go in by themselves once they have agreed. The blocks run in this order:</p>
      <div class="order">${orderChips()}</div>${skipChoice}</div>
      <h2>Consent</h2>
      <p class="say">Say only: <q>Please read this and confirm if you agree; the session can't start otherwise.</q></p>
      <p class="note">Let them read the text below at their own pace. They tick the box and press <b>Start session</b> on the testbed themselves — never do it for them. Block 1 follows straight after: there is no script and no demonstration.</p>
      <div class="actions" style="margin:0 0 18px"><button type="button" class="btn primary big" data-act="consent-open" ${done ? 'disabled' : ''}>${done ? 'Consent recorded' : 'They have read it — show the consent box'}</button><button type="button" class="btn secondary" data-print="consent">Print their consent copy</button></div>
      <div class="read">${md(content.consentText)}</div></div>`;
}

const BLOCK_STATUS = {
  ready: ['neutral', 'Not started'],
  practice: ['now', 'Practice running'],
  'practice-done': ['now', 'Practice done — press Start logged block (24) in the panel'],
  logged: ['now', 'Logged block running'],
  ratings: ['now', 'Rating questions'],
  'ended-early': ['warn', 'Ended before its last trial'],
  done: ['ok', 'Saved'],
  skipped: ['neutral', 'Skipped'],
};

const SKIPPABLE = ['ready', 'practice-done', 'ended-early'];

function skipBoxHtml(block) {
  if (guideOn(block.condition)) return '';
  if (!SKIPPABLE.includes(block.status)) {
    return block.status === 'practice'
      ? '<p class="note" style="margin-top:16px">Guide off: you can skip this block once the four practice trials are over.</p>'
      : '';
  }
  const next = nextToRun(block.k);
  const after = next
    ? `Block ${next.k} (${next.condition}) comes next.`
    : 'That ends the blocks: the probes come next.';
  if (askSkip !== block.k) {
    return `<div class="skip-box"><h3>Guide off: skip this block?</h3>
      <p class="note">If they can't make anything of the strokes without the guide, you can skip it${block.status === 'practice-done' ? ' now, instead of the 24 logged trials' : ''}. ${e(after)}</p>
      <div class="actions"><button type="button" class="btn quiet" data-ask-skip="${block.k}">Skip block ${block.k}…</button></div></div>`;
  }
  return `<div class="skip-box"><h3>Skip block ${block.k} (${block.condition})?</h3>
    <p>It runs nothing more, and this can't be undone. ${e(after)} With a block skipped, the testbed asks no final questionnaire: it asks that only after four blocks.</p>
    ${fieldsHtml(skipFields(block.k))}
    <div class="actions"><button type="button" class="btn danger" data-act="skip-block" data-k="${block.k}">Yes, skip block ${block.k}</button><button type="button" class="btn secondary" data-ask-skip="">Keep it</button></div></div>`;
}

function viewBlock() {
  const block = state.blocks[state.current - 1];
  const [tone, words] = BLOCK_STATUS[block.status] ?? ['neutral', block.status];
  const order = orderChips(block.k);
  const next = nextToRun(block.k);
  const last = next === null;
  const susFollows = last && state.blocksToRun === 4;
  const number = testbedNumber(block);
  const counted = number !== block.k ? ` <span class="muted">(the testbed calls it block ${number})</span>` : '';
  if (skipped(block)) {
    return `<div class="panel"><div class="head"><h1>Block ${block.k} of 4 was skipped</h1>
        <p class="lede">Condition ${block.condition}, guide off.</p><div class="order">${order}</div></div>
        <div class="actions">${
          next
            ? `<button type="button" class="btn primary big" data-act="next-block">Next: block ${next.k} · ${next.condition}</button>`
            : state.final
              ? '<button type="button" class="btn primary big" data-goto="final">Continue</button>'
              : '<span class="muted">Waiting for the last export…</span>'
        }</div></div>`;
  }
  if (block.status === 'done') {
    const audit = block.completeness;
    return `<div class="panel"><div class="head"><h1>Block ${block.k} of 4 is done</h1>
        <p class="lede">${susFollows ? 'The final questionnaire comes next on the testbed.' : last ? 'That was the last block to run. The probes come next.' : 'Let them rest a moment. Thank them; say nothing about how it went.'}</p><div class="order">${order}</div></div>
        <p><span class="pill ok">Saved ${e(block.exportFile ?? '')}</span> ${audit ? `<span class="pill ${audit.ok ? 'ok' : 'bad'}">Audit: ${audit.ok ? '0 incomplete' : audit.problems.join('; ')}</span>` : ''}</p>
        <div class="actions">${
          last
            ? state.final
              ? `<button type="button" class="btn primary big" data-goto="final">${susFollows ? 'Final questionnaire saved — continue' : 'Continue'}</button>`
              : '<button type="button" class="btn secondary" data-act="show" data-target="testbed">Show the testbed</button>'
            : `<button type="button" class="btn primary big" data-act="next-block">Next: block ${next.k} · ${next.condition}</button>`
        }</div>
        <details class="more"><summary>Your notes for block ${block.k} (optional now — you can finish them in Review)</summary>${fieldsHtml(blockFieldsFor(block))}</details></div>`;
  }
  // Practice once, then the logged block (guide §5 step 6, §5.5): each button works only at its moment.
  const canPractice = block.status === 'ready';
  const canLog = block.status === 'practice-done' || block.status === 'ended-early';
  const rating = `<q>${inline(content.ratingScript)}</q>`;
  return `<div class="panel"><div class="head"><h1>Block ${block.k} of 4 — condition ${block.condition}${counted}</h1>
      <p class="lede">${e(condLabel(block.condition))}. <span class="pill ${tone}">${e(words)}</span></p><div class="order">${order}</div></div>
      <h2>Read this aloud</h2><p class="say">${inline(content.announcements[block.condition])}</p>
      <h2>Then</h2><ol class="next">
        <li>Press <b>Start practice (4)</b> below. The testbed comes to the front with the condition and the four practice trials set.</li>
        <li>After the fourth practice trial, press <b>Start logged block (24)</b>, here or in the testbed's panel. Practice runs once and ends after 4, however it went.</li>
        <li>When the six rating questions appear, say: ${rating} Do not read the items aloud.</li>
        ${susFollows ? `<li>When the final questionnaire appears, say: <q>${inline(content.finalScript)}</q></li>` : ''}
        <li>The console exports the file and comes back by itself${susFollows ? ' once the last questionnaire is saved' : ''}.</li></ol>
      <div class="actions"><button type="button" class="btn ${canPractice ? 'primary big' : 'secondary'}" data-act="start-practice" ${canPractice ? '' : 'disabled'}>Start practice (4)</button>
        <button type="button" class="btn ${canLog ? 'primary big' : 'secondary'}" data-act="start-logged" ${canLog ? '' : 'disabled'}>Start logged block (24)</button>
        <button type="button" class="btn quiet" data-act="show" data-target="testbed">Show the testbed</button></div>
      ${block.status === 'ended-early' ? '<p class="note">The block ended early. Re-run the logged block from its first trial (guide §9.2) with <b>Start logged block (24)</b>; note it under Review → anything you had to intervene in.</p>' : ''}
      ${skipBoxHtml(block)}</div>`;
}

function viewFinal() {
  const f = state.final;
  const skippedList = state.blocks.filter(skipped);
  const noSus = skippedList.length > 0
    ? `<p class="note">${skippedList.map((block) => `Block ${block.k} (${block.condition})`).join(' and ')} skipped, so there was no final questionnaire: the testbed asks it only after four blocks. The last block's export is this session's last record, and §8.1 is held to the ${state.blocksToRun} blocks that ran.</p>`
    : '';
  return `<div class="panel"><div class="head"><h1>The session part is complete</h1>
      <p class="lede">${f ? `Saved <b>${e(f.file)}</b>.` : 'Waiting for the final export…'} Next, with no block running: the trackpad probe, then the two-token probe.</p></div>
      ${noSus}
      ${f ? `<p><span class="pill ${f.completeness.ok ? 'ok' : 'bad'}">§8.1 ${f.completeness.ok ? 'complete' : 'not complete'}</span> <span class="muted">${e(f.completeness.lines.join(' · '))}</span></p>` : ''}
      <h2>Now</h2><p class="say">Hand them the trackpad. The testbed shows each stroke in a card at the top; read each one out as it appears.</p>
      <div class="actions"><button type="button" class="btn primary big" data-act="probe-start" data-kind="trackpad">Begin the trackpad probe</button></div></div>`;
}

function probeListHtml(kind) {
  const running = state.probe && state.probe.kind === kind ? state.probe : null;
  const done = state.probeResults[kind];
  const steps = running ? running.steps : done?.steps ?? [];
  if (!steps.length) return '';
  const words = { first: ['ok', 'first time'], retry: ['warn', 'second try or later'], never: ['bad', 'never worked'], pass: ['ok', 'pass'], fail: ['bad', 'fail'] };
  return `<ul class="probe-list">${steps
    .map((step, i) => {
      const result = step.result?.result ?? step.result ?? null;
      const [tone, label] = words[result] ?? (running && running.i === i ? ['now', 'now'] : ['neutral', 'waiting']);
      return `<li class="${running && running.i === i ? 'now' : ''}"><span class="n">${i + 1}</span><span>${inline(step.text)}</span><span class="pill ${tone}">${e(label)}${step.attempts ? ` · ${typeof step.attempts === 'number' ? step.attempts : step.attempts.length}` : ''}</span></li>`;
    })
    .join('')}</ul>`;
}

function viewTrackpad() {
  const running = state.probe?.kind === 'trackpad';
  const done = state.probeResults.trackpad;
  return `<div class="panel"><div class="head"><h1>Trackpad probe (§7.2)</h1>
      <p class="lede">No block is running; condition D is selected for them. Eight strokes on the trackpad, each shown in a card on the testbed. A stroke gets three presses at most; the console scores each one.</p></div>
      ${probeListHtml('trackpad')}
      <div class="actions">${
        running
          ? '<button type="button" class="btn secondary" data-act="show" data-target="testbed">Show the testbed</button><button type="button" class="btn quiet" data-act="probe-skip">Skip this stroke</button>'
          : `<button type="button" class="btn ${done ? 'secondary' : 'primary big'}" data-act="probe-start" data-kind="trackpad">${done ? 'Run it again' : 'Begin the trackpad probe'}</button>`
      }</div>
      ${done && !running ? `<h2 style="margin-top:22px">Ask, and write their words</h2>${fieldsHtml(TRACKPAD_FIELDS)}<div class="actions"><button type="button" class="btn primary big" data-goto="twotoken">Next: the two-token probe</button></div>` : ''}</div>`;
}

function viewTwoToken() {
  const running = state.probe?.kind === 'twotoken';
  const done = state.probeResults.twotoken;
  return `<div class="panel"><div class="head"><h1>Two-token strokes with the guide (§7.5)</h1>
      <p class="lede">Back to the mouse. Condition D, then C for the last one; the console switches it. Watch: do they follow the <code>D,R</code> plate, pause after the first direction, see <i>release now</i>?</p></div>
      ${probeListHtml('twotoken')}
      <div class="actions">${
        running
          ? '<button type="button" class="btn secondary" data-act="show" data-target="testbed">Show the testbed</button><button type="button" class="btn quiet" data-act="probe-skip">They gave up — next</button>'
          : `<button type="button" class="btn ${done ? 'secondary' : 'primary big'}" data-act="probe-start" data-kind="twotoken">${done ? 'Run it again' : 'Begin the two-token probe'}</button>`
      }</div>
      ${done && !running ? `<h2 style="margin-top:22px">Your notes</h2>${fieldsHtml(TWO_TOKEN_FIELDS)}<div class="actions"><button type="button" class="btn primary big" data-goto="debrief">Next: the debrief</button></div>` : ''}</div>`;
}

function viewDebrief() {
  const questions = content.debrief
    .map(
      (q) => `<div class="question"><p class="say"><b>${q.number}.</b> ${inline(q.text)}</p>${q.note ? `<p class="tag">${inline(q.note)}</p>` : ''}${fieldHtml({ key: `debrief.${q.number}`, label: 'Their words', type: 'long' })}</div>`,
    )
    .join('');
  return `<div class="panel"><div class="head"><h1>Debrief — in this order, in their words</h1>
      <p class="lede">Type what they say, not a verdict. Ask question 1 openly, before you have taught them anything.</p></div>
      ${questions}
      <h2 style="margin-top:18px">Then</h2><p class="note">${inline(content.explain)}</p><p class="say">${inline(content.closing)}</p>
      <div class="actions"><button type="button" class="btn primary big" data-goto="review">They have left — review</button></div></div>`;
}

function tallyRow(name, t) {
  return `<tr><td>${e(name)}</td><td class="num">${t.presses}</td><td class="num">${t.menuOpened}</td><td class="num">${t.deadBand}</td><td class="num">${t.nothingPastToken}</td><td class="num">${t.commands}</td></tr>`;
}

function viewReview() {
  const f = state.final;
  const blocksTable = state.blocks
    .map((block) => {
      const x = block.findings;
      if (skipped(block)) return `<tr><td>${block.k} · ${block.condition}</td><td colspan="4" class="muted">skipped</td></tr>`;
      return `<tr><td>${block.k} · ${block.condition}</td><td class="num">${x ? `${x.guideOnsets} / ${x.trials}` : '—'}</td><td class="num">${x ? x.noCommand : '—'}</td><td class="num">${x ? `${x.copyWrong.copy} · ${x.copyWrong['copy-link']} · ${x.copyWrong['copy-image']}` : '—'}</td><td class="num">${x ? x.deadBand : '—'}</td></tr>`;
    })
    .join('');
  const byBlock = state.presses.byBlock.map((group) => tallyRow(group.block === null ? 'Between blocks' : `Block ${group.block}`, group.tally)).join('');
  const blockNotes = state.blocks
    .map((block) =>
      skipped(block)
        ? `<h3>Block ${block.k} — ${block.condition} (guide off) — skipped</h3>${fieldsHtml(skipFields(block.k))}`
        : `<h3>Block ${block.k} — ${block.condition} (guide ${guideOn(block.condition) ? 'on' : 'off'})</h3>${fieldsHtml(blockFieldsFor(block), blockHints(block))}`,
    )
    .join('');
  const gate = state.gate;
  const gateLine = !gate
    ? '<span class="muted">Guide §8.4: once, after the last piloter. About a minute.</span>'
    : gate.running
      ? '<span class="pill now">Running npm run verify…</span>'
      : gate.ok
        ? `<span class="pill ok">Gate passed — ${gate.pass} tests, 0 failed</span>`
        : `<span class="pill bad">Gate failed — exit ${gate.code}, ${Number.isFinite(gate.fail) ? gate.fail : '?'} failed</span>`;
  return `<div class="panel"><div class="head"><h1>Review — after they have left</h1>
      <p class="lede">The numbers below are the console's; the questions are the parts of sheets 6.1–6.3 and 7.3 only you saw. Everything saves as you type. Then save and close.</p></div>
      <h2>§8.1 completeness and §8.2 counts</h2>
      ${f ? `<p><span class="pill ${f.completeness.ok ? 'ok' : 'bad'}">${f.completeness.ok ? 'Complete' : 'Not complete'}</span> ${f.completeness.problems.map((p) => `<span class="pill bad">${e(p)}</span>`).join(' ')}</p><pre class="out">${e(f.completeness.lines.join('\n'))}\n\n${e(f.countLines.join('\n'))}</pre>` : '<p class="muted">No final export.</p>'}
      <h2 style="margin-top:20px">Every right-press the console saw (§6.2)</h2>
      <table><thead><tr><th></th><th class="num">Presses</th><th class="num">Menu opened</th><th class="num">Nothing · dead band</th><th class="num">Nothing · past 34 px</th><th class="num">Ran a command</th></tr></thead><tbody>${byBlock}${tallyRow('All', state.presses.overall)}</tbody></table>
      <h2 style="margin-top:20px">Per block, from the exports (§6.3, §7.4)</h2>
      <table><thead><tr><th>Block</th><th class="num">Guide onsets</th><th class="num">No command</th><th class="num">Copy… wrong kind (copy · link · image)</th><th class="num">Dead band</th></tr></thead><tbody>${blocksTable}</tbody></table>
      <h2 style="margin-top:20px">§6.1 Session</h2>${fieldsHtml([...SETUP_FIELDS, ...SESSION_FIELDS])}
      <h2 style="margin-top:20px">§6.2 The dead band</h2>${fieldsHtml(DEAD_BAND_FIELDS)}
      <h2 style="margin-top:20px">§6.3 Per block</h2>${blockNotes}
      <h2 style="margin-top:20px">§7.3 The simulations</h2>${fieldsHtml(SIMULATION_FIELDS)}
      <h2 style="margin-top:20px">Test gate</h2>
      <div class="actions" style="align-items:center;margin-top:0"><button type="button" class="btn secondary" data-act="run-gate" ${gate?.running ? 'disabled' : ''}>Run the test gate</button>${gateLine}</div>
      <div class="actions"><button type="button" class="btn primary big" data-act="finish">Save the record and close Chrome</button></div>
      <p class="note">Writes <code>${e(state.tag)}.pilot-record.json</code>, <code>.md</code>, <code>${e(state.tag)}_network.har</code> and <code>PILOT-SUMMARY.md</code> to <code>data\\pilot</code>, closes Chrome, and prints the summary in the terminal. Then tell Claude <q>piloter ${state.index} done</q>.</p></div>`;
}

function viewBench() {
  const running = state.probe?.kind === 'bench';
  return `<div class="panel"><div class="head"><h1>The three checks</h1>
      <p class="lede">Follow the card at the top of the testbed. Each check gets three tries; the console reads the guide, the banner and the tab itself.</p></div>
      ${probeListHtml('bench')}
      <div class="actions">${running ? '<button type="button" class="btn primary" data-act="show" data-target="testbed">Show the testbed</button><button type="button" class="btn quiet" data-act="probe-skip">Mark this check failed</button>' : '<button type="button" class="btn primary" data-act="probe-start" data-kind="bench">Start the checks again</button>'}</div></div>`;
}

function viewDone() {
  if (state.mode === 'bench') {
    const b = state.probeResults.bench?.summary;
    if (!b) return '<div class="panel"><h1>Finishing the bench check…</h1></div>';
    return `<div class="panel"><div class="head"><h1>${b.pass ? 'Bench check passed' : 'Bench check failed'}</h1>
        <p class="lede">${b.pass ? 'The piloters may start: close this window, then run <code>npm run pilot</code> for piloter 1.' : 'Run no piloter. Tell Claude which line failed.'}</p></div>
        <table><tbody>${b.checks.map((check) => `<tr><td><span class="pill ${check.ok ? 'ok' : 'bad'}">${check.ok ? 'ok' : 'fail'}</span></td><td>${e(check.name)}${check.detail && typeof check.detail === 'object' && !Array.isArray(check.detail) ? `<div class="muted">${Object.entries(check.detail).map(([k, v]) => `${e(k)}: ${v ? 'yes' : 'no'}`).join(' · ')}</div>` : ''}</td></tr>`).join('')}</tbody></table>
        <div class="actions"><button type="button" class="btn secondary" data-act="bench-delete">Delete the bench export (P-16)</button><button type="button" class="btn primary big" data-act="finish">Close Chrome</button></div>
        <p class="note">The result is saved as <code>bench-check-….json</code> in <code>data\\smoke</code>.</p></div>`;
  }
  return '<div class="panel"><h1>Saved</h1><p class="lede">Chrome is closing. The terminal prints the summary.</p></div>';
}

function viewFinishing() {
  if (state.withdrawn) return '<div class="panel"><h1>Deleting this piloter\'s files</h1><p class="lede">Chrome closes now; the terminal lists every file deleted.</p></div>';
  return `<div class="panel"><h1>Saved</h1><p class="lede">${state.files ? `Wrote ${state.files.map((f) => `<code>${e(f)}</code>`).join(', ')}.` : ''} Chrome closes in a moment; the terminal prints the summary.</p></div>`;
}

const VIEWS = { consent: viewConsent, block: viewBlock, final: viewFinal, trackpad: viewTrackpad, twotoken: viewTwoToken, debrief: viewDebrief, review: viewReview, bench: viewBench, done: viewDone };

function viewKey() {
  const block = state.blocks?.[state.current - 1];
  return JSON.stringify([
    state.step,
    state.current,
    block?.status,
    block?.exportFile,
    Boolean(state.final),
    state.probe ? [state.probe.kind, state.probe.i, state.probe.steps.map((s) => s.result?.result ?? s.attempts)] : null,
    Object.keys(state.probeResults).map((k) => Boolean(state.probeResults[k])),
    state.gate,
    state.finishing,
    state.withdrawn,
    state.blocks?.map((b) => b.status),
    askSkip,
    state.step === 'review' ? state.presses.overall.presses : null,
    Boolean(state.times.consentDone),
    state.probeResults.bench?.summary ? 1 : 0,
  ]);
}

function renderView(force = false) {
  const key = viewKey();
  if (!force && key === lastKey) return;
  const active = document.activeElement;
  const activeKey = active?.dataset?.key;
  const caret = active && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  lastKey = key;
  $('view').innerHTML = state.finishing ? viewFinishing() : (VIEWS[state.step] ?? viewConsent)();
  if (activeKey) {
    const again = $('view').querySelector(`[data-key="${CSS.escape(activeKey)}"]:not([type="radio"])`);
    if (again) {
      again.focus();
      if (caret) {
        try {
          again.setSelectionRange(caret[0], caret[1]);
        } catch {
          // number inputs have no selection
        }
      }
    }
  }
}

function apply(next) {
  const stepChanged = state && (state.step !== next.step || state.current !== next.current);
  state = next;
  clockOffset = next.now - Date.now();
  renderTop();
  renderStrip();
  renderSteps();
  renderAlerts();
  renderLive();
  renderView();
  if (stepChanged) window.scrollTo({ top: 0 });
}

// --- events ----------------------------------------------------------------------

document.addEventListener('click', async (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.id === 'show-testbed') return act('show', { target: 'testbed' });
  if (target.id === 'withdraw-open') {
    $('withdraw').hidden = false;
    $('withdraw').scrollIntoView({ block: 'start' });
    return;
  }
  if (target.id === 'withdraw-no') {
    $('withdraw').hidden = true;
    return;
  }
  if (target.id === 'withdraw-yes') {
    $('withdraw').hidden = true;
    return act('withdraw', { confirm: true });
  }
  if (target.dataset.dismiss) return act('dismiss', { id: target.dataset.dismiss });
  if ('askSkip' in target.dataset) {
    askSkip = target.dataset.askSkip ? Number(target.dataset.askSkip) : null;
    renderView(true);
    return;
  }
  if (target.dataset.print === 'consent') {
    $('print').innerHTML = `<div class="read">${md(content.consentText)}</div>`;
    window.print();
    return;
  }
  if (target.dataset.goto) {
    if (target.dataset.goto === 'block' && target.dataset.k) return act('goto', { step: 'block' }).then(() => null);
    return act('goto', { step: target.dataset.goto });
  }
  const type = target.dataset.act;
  if (!type) return;
  target.disabled = true;
  const extra = {};
  if (target.dataset.kind) extra.kind = target.dataset.kind;
  if (target.dataset.target) extra.target = target.dataset.target;
  if (type === 'skip-block') {
    extra.k = Number(target.dataset.k);
    extra.confirm = true;
  }
  const ok = await act(type, extra);
  if (ok && type === 'skip-block') {
    askSkip = null;
    renderView(true);
  }
  target.disabled = false;
});

document.addEventListener('input', (event) => {
  const key = event.target.dataset?.key;
  if (!key || event.target.type === 'radio' || event.target.type === 'checkbox') return;
  const value = event.target.type === 'number' ? (event.target.value === '' ? null : Number(event.target.value)) : event.target.value;
  saveNote(key, value);
});
document.addEventListener('change', (event) => {
  if (event.target.matches?.('[data-skip-up-front]')) {
    act('skip-guide-off', { on: event.target.checked });
    return;
  }
  const key = event.target.dataset?.key;
  if (!key) return;
  if (event.target.type === 'radio') saveNote(key, event.target.value, true);
  else if (event.target.type === 'checkbox') saveNote(key, event.target.checked, true);
});

// --- start -------------------------------------------------------------------------

async function poll() {
  try {
    apply(await api('/api/state'));
  } catch {
    if (state?.finishing) {
      $('view').innerHTML = '<div class="panel"><h1>Closed</h1><p class="lede">The console has stopped. The terminal has the summary.</p></div>';
      return;
    }
  }
  setTimeout(poll, 700);
}

(async function start() {
  try {
    content = await api('/api/content');
  } catch (error) {
    document.body.innerHTML = `<p style="padding:24px">The console did not answer (${e(error.message)}). Open it from the link the terminal printed.</p>`;
    return;
  }
  $('rules-list').innerHTML = content.rules.map((rule) => `<li>${inline(rule)}</li>`).join('');
  poll();
})();
