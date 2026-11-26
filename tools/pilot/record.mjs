/**
 * PRISM pilot console — the written record (pure functions, unit-tested).
 *
 * `renderRecordMarkdown` turns one piloter's record into the readable sheet
 * that replaces the printed §6–§9 forms. `renderPilotSummary` lays every
 * record so far side by side under the eight headings of PILOT-GUIDE §10, so
 * the write-up starts from the evidence. It presents; it never recommends —
 * the threshold ruling is the student's (§10 item 1).
 */

import { DEAD_BAND_FIELDS, SESSION_FIELDS, SIMULATION_FIELDS, TRACKPAD_FIELDS, TWO_TOKEN_FIELDS, blockFields, skipFields } from './forms.mjs';

/** "block 4 (C, after practice)" for each skipped block, or null. */
function skippedText(record) {
  const list = record.skipped ?? [];
  if (list.length === 0) return null;
  return list
    .map((block) => `block ${block.k} (${block.condition}${block.after && block.after !== 'ready' ? `, after ${block.after === 'practice-done' ? 'practice' : 'it ended early'}` : ''})`)
    .join(', ');
}

const RESULT_WORDS = Object.freeze({ first: 'worked first time', retry: 'needed a second attempt', never: 'never worked' });

/**
 * What can be added to a record after the session, and its heading. A
 * clarification sits beside the words typed on the day; it never replaces them.
 */
const CLARIFIED = Object.freeze({
  device: 'Device preference',
  protocol: 'Per-block practice check',
  date: 'Date corrected',
  stop: 'Stop rule explained',
});

/**
 * A stop rule explained after the session (P-05, 2026-11-25: the operator opened a
 * tab by accident). The alert stays; the explanation is shown beside it.
 */
function explanation(record, alert) {
  const entry = Object.values(record.clarifications ?? {}).find((item) => item?.alert === alert.id);
  return entry ? ` — _explained after the session (${cell(entry.by)}): ${cell(entry.text)}_` : '';
}

/** A cell or line, with pipes and line breaks made table-safe. */
function cell(value) {
  if (value === null || value === undefined || value === '') return '—';
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

/** A quoted answer block, or a dash. */
function answer(value) {
  if (value === null || value === undefined || String(value).trim() === '') return '_(not recorded)_';
  return String(value)
    .trim()
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n');
}

function plain(markdown) {
  return String(markdown ?? '').replace(/\*\*|\*|`/g, '');
}

function clock(ms) {
  if (!Number.isFinite(ms)) return '—';
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function fieldLines(fields, notes) {
  return fields.map((field) => `- **${field.label}** ${cell(notes?.[field.key])}`);
}

/**
 * One piloter's record as Markdown.
 * @param {object} record `PilotConsole.buildRecord()` output
 * @param {object} content `loadPilotContent()` output, for the question wording
 * @returns {string}
 */
export function renderRecordMarkdown(record, content) {
  const notes = record.notes ?? {};
  const out = [];
  out.push(`# Pilot record — ${record.participant}`);
  out.push('');
  out.push(
    `Pilot data: never analysed, never part of the study (PILOT-GUIDE §0). No name is recorded anywhere; ` +
      `this file is filed under the code number only.`,
  );
  out.push('');
  out.push('| | |');
  out.push('|---|---|');
  out.push(`| Date | ${cell(record.date)} |`);
  out.push(`| Participant index · ordering index | ${record.participantIndex} · ${record.orderingIndex} |`);
  out.push(`| Block order | ${record.blockOrder.join(' ')} |`);
  out.push(`| Familiarisation | none: no §5.1 script, no demonstration (student's ruling, 2026-11-24) |`);
  out.push(`| Blocks skipped (guide off) | ${skippedText(record) ?? 'none'} |`);
  out.push(`| Device for the session | ${cell(notes['setup.device'] ?? 'MOUSE')} |`);
  out.push(`| Browser · OS | ${cell(record.browser)} · ${cell(record.os)} |`);
  const w = record.window;
  out.push(`| Window at start | ${w ? `${w.innerWidth} × ${w.innerHeight} (outer ${w.outerWidth} × ${w.outerHeight}, screen ${w.screenWidth} × ${w.screenHeight}, scale ${w.dpr})` : '—'} |`);
  out.push(`| On screen after consent | ${record.identityOnScreen ? `${cell(record.identityOnScreen.participantId)}, ordering ${record.identityOnScreen.orderingIndex}, ${cell(record.identityOnScreen.blockOrder)}` : '—'} |`);
  out.push('');

  const added = Object.entries(record.clarifications ?? {});
  if (added.length > 0) {
    out.push('## Added after the session');
    out.push('');
    for (const [key, entry] of added) out.push(`- **${cell(CLARIFIED[key] ?? key)}** (${cell(entry.by)}, ${cell(entry.date)}): ${cell(entry.text)}`);
    out.push('');
  }

  out.push('## §8.1 Completeness');
  out.push('');
  if (record.final) {
    out.push(`\`${record.final.file}\` — **${record.final.completeness.ok ? 'OK' : 'NOT OK'}**`);
    out.push('');
    if (record.final.noSus) {
      out.push(
        `A block was skipped, so the testbed asked no final questionnaire (it asks the SUS only after four blocks). ` +
          `This is the last block's export, held to the ${record.final.blocksRun} blocks that ran.`,
      );
      out.push('');
    }
    for (const line of record.final.completeness.lines) out.push(`- ${line}`);
    for (const problem of record.final.completeness.problems) out.push(`- **Problem:** ${problem}`);
    for (const deviation of record.final.protocol ?? []) out.push(`- **Protocol:** ${deviation}`);
  } else {
    out.push('**No final export** — the session did not reach the final questionnaire.');
  }
  out.push('');

  out.push('## §8.2 The three counts (the guide\'s one-liner, on the final export)');
  out.push('');
  if (record.final) {
    out.push('```');
    for (const line of record.final.countLines) out.push(line);
    out.push('```');
  } else out.push('—');
  out.push('');

  out.push('## §6.1 Timing');
  out.push('');
  out.push('| Segment | Started | Finished | Minutes |');
  out.push('|---|---|---|---|');
  const t = record.times;
  out.push(`| Consent | ${clock(t.consent.started)} | ${clock(t.consent.finished)} | ${cell(t.consent.minutes)} |`);
  for (const block of t.blocks) {
    out.push(
      `| Block ${block.k} (${block.condition})${block.skipped ? ' **skipped**' : ''} | ${clock(block.started)} | ${clock(block.finished)} | ${block.skipped && block.minutes === null ? 'skipped' : cell(block.minutes)} |`,
    );
  }
  out.push(`| **Session total** (consent → last export; the guide's ~34 assumed a 5-minute script and four blocks) | | | **${cell(t.sessionMinutes)}** |`);
  out.push(`| Trackpad probe · two-token probe | | | ${cell(t.probes.trackpad)} · ${cell(t.probes.twotoken)} |`);
  out.push(`| Debrief | | | ${cell(t.debriefMinutes)} |`);
  out.push('');
  out.push(...fieldLines(SESSION_FIELDS, notes));
  out.push('');

  out.push('## Q-A — the dead band (§6.2, §7.1)');
  out.push('');
  const all = record.presses.overall;
  out.push(
    `Every right-press the console saw (trials and ordinary reading, probes excluded): **${all.presses}** — ` +
      `menu opened normally **${all.menuOpened}**, ran a command **${all.commands}**, ` +
      `**nothing happened at all in the dead band (10–34 px) ${all.deadBand}**${all.deadBandPx.length ? ` [${all.deadBandPx.join(' ')} px]` : ''}, ` +
      `nothing happened past 34 px (a stroke that named no command) ${all.nothingPastToken}.`,
  );
  out.push('');
  out.push('| | menu opened | dead band | nothing, past 34 px | commands | presses |');
  out.push('|---|---|---|---|---|---|');
  for (const group of record.presses.byBlock) {
    const name = group.block === null ? 'between blocks' : `block ${group.block}`;
    const g = group.tally;
    out.push(`| ${name} | ${g.menuOpened} | ${g.deadBand} | ${g.nothingPastToken} | ${g.commands} | ${g.presses} |`);
  }
  out.push('');
  if (record.final) {
    const c = record.final.counts;
    out.push(`From the export (trials only, §8.2): dead band **${c.deadBand}** of ${c.trials} [${c.deadBandPx.join(' ')}].`);
    out.push('');
  }
  out.push(...fieldLines(DEAD_BAND_FIELDS, notes));
  out.push('');

  out.push('## §6.3 Per block');
  out.push('');
  out.push('| Block | Cond. | Guide onsets | No command | Copy… on the wrong kind (copy · link · image) | Dead band (export) | Export |');
  out.push('|---|---|---|---|---|---|---|');
  for (const block of record.blocks) {
    const f = block.findings;
    if (block.status === 'skipped') {
      out.push(`| ${block.k} | ${block.condition} | skipped | | | | |`);
      continue;
    }
    out.push(
      `| ${block.k} | ${block.condition} | ${f ? `${f.guideOnsets} of ${f.trials}` : '—'} | ${f ? f.noCommand : '—'} | ${
        f ? `${f.copyWrong.copy} · ${f.copyWrong['copy-link']} · ${f.copyWrong['copy-image']}` : '—'
      } | ${f ? f.deadBand : '—'} | ${cell(block.exportFile)} |`,
    );
  }
  out.push('');
  for (const block of record.blocks) {
    const guideOn = block.condition === 'B' || block.condition === 'D';
    if (block.status === 'skipped') {
      out.push(`### Block ${block.k} — condition ${block.condition} (guide OFF) — **skipped**`);
      out.push('');
      out.push(...fieldLines(skipFields(block.k), notes));
      out.push('');
      continue;
    }
    const fields = blockFields(block.k).filter((field) => !field.when || (field.when === 'guide') === guideOn);
    out.push(`### Block ${block.k} — condition ${block.condition} (guide ${guideOn ? 'ON' : 'OFF'})`);
    out.push('');
    out.push(...fieldLines(fields, notes));
    for (const deviation of block.shape ?? []) out.push(`- **Protocol:** ${deviation}`);
    for (const defect of block.findings?.defects ?? []) out.push(`- **DEFECT:** ${defect}`);
    for (const warning of block.findings?.warnings ?? []) out.push(`- **Check:** ${warning}`);
    out.push('');
  }

  out.push('## Q-C — the simulations (§7.3)');
  out.push('');
  out.push(...fieldLines(SIMULATION_FIELDS, notes));
  out.push('');

  out.push('## Q-B — the trackpad probe (§7.2)');
  out.push('');
  const trackpad = record.probes?.trackpad;
  if (trackpad?.steps?.length) {
    out.push('| # | Stroke | Result | Presses | Dead band | Ran instead |');
    out.push('|---|---|---|---|---|---|');
    trackpad.steps.forEach((step, i) => {
      out.push(
        `| ${i + 1} | ${cell(plain(step.text))} | ${cell(RESULT_WORDS[step.result] ?? step.result)}${step.skipped ? ' (skipped)' : ''} | ${cell(step.attempts)} | ${cell(step.deadBand)} | ${cell((step.ranInstead ?? []).join(', '))} |`,
      );
    });
    const count = (result) => trackpad.steps.filter((step) => step.result === result).length;
    out.push('');
    out.push(`Worked first time **${count('first')}** of 8 · needed a second attempt **${count('retry')}** · never worked **${count('never')}**.`);
    const twoTokens = trackpad.steps.slice(6).map((step) => step.result);
    out.push(`The two-token strokes (7 and 8) on the trackpad: ${twoTokens.every((r) => r === 'first' || r === 'retry') ? 'both fine' : twoTokens.some((r) => r === 'first' || r === 'retry') ? 'one failed' : 'both failed'}.`);
  } else out.push('_Not run._');
  out.push('');
  out.push(...fieldLines(TRACKPAD_FIELDS, notes));
  out.push('');

  out.push('## The two-token strokes with the guide (§7.5)');
  out.push('');
  const two = record.probes?.twotoken;
  if (two?.steps?.length) {
    const byId = Object.fromEntries(two.steps.map((step) => [step.id, step]));
    const word = (step) => {
      if (!step) return 'not run';
      if (step.result === 'first') return 'ok';
      if (step.result === 'retry') return `needed ${step.attempts} tries`;
      return step.skipped ? 'gave up' : 'failed';
    };
    out.push(`- Holding still: ${byId.hold?.plates?.length ?? 0} plates (${cell((byId.hold?.plates ?? []).join(', '))}) — ${byId.hold?.sixPlates ? 'the six expected' : '**not** the six expected'}`);
    // A stroke made without a pause never brings the guide up (P-03, 2026-11-25).
    const unseen = (step) => (step?.guideShown === false ? ' _(the guide never appeared: no pause)_' : '');
    out.push(`- With the guide, Close tab: **${word(byId.close)}**${unseen(byId.close)} · New tab: **${word(byId.new)}**${unseen(byId.new)}`);
    out.push(`- Paused again after the first direction: Close tab ${byId.close?.pausedAfterFirst ? 'yes' : 'no'} · New tab ${byId.new?.pausedAfterFirst ? 'yes' : 'no'} _(from the pointer: a still spell of 300 ms or more while the trail showed one direction)_`);
    out.push(`- The plate read "release now" during the stroke: Close tab ${byId.close?.sawReleaseNow ? 'yes' : 'no'} · New tab ${byId.new?.sawReleaseNow ? 'yes' : 'no'}`);
    out.push(`- Without the guide (C), Close tab from memory: **${word(byId.memory)}**`);
  } else out.push('_Not run._');
  out.push('');
  out.push(...fieldLines(TWO_TOKEN_FIELDS, notes));
  out.push('');

  out.push('## §9 Debrief — in their words');
  out.push('');
  for (const question of content?.debrief ?? []) {
    out.push(`**${question.number}.** ${plain(question.text)}`);
    out.push('');
    out.push(answer(notes[`debrief.${question.number}`]));
    out.push('');
  }

  out.push('## Health — the §12 stop rules the browser can see');
  out.push('');
  const h = record.health;
  out.push(`- Requests from the testbed tab: ${h.requests}; off the machine: **${h.offMachine.length}**${h.offMachine.length ? ` (${h.offMachine.join(', ')})` : ''}`);
  out.push(`- Console errors: **${h.consoleErrors.length}**${h.consoleErrors.length ? ` — ${h.consoleErrors.map((entry) => cell(entry.text)).join('; ')}` : ''}`);
  out.push(`- Real tabs opened: ${h.unexpectedTabs.length} · real downloads: ${h.unexpectedDownloads.length} · testbed tab closed: ${h.testbedClosed ? 'YES' : 'no'} · reloads: ${h.reloads}`);
  const stops = (record.alerts ?? []).filter((alert) => alert.level === 'stop');
  const warns = (record.alerts ?? []).filter((alert) => alert.level !== 'stop');
  out.push(`- Stop rules tripped: **${stops.length}**`);
  for (const alert of stops) out.push(`  - ${clock(alert.at)} ${cell(alert.text)}${explanation(record, alert)}`);
  if (warns.length) {
    out.push(`- Notes: ${warns.length}`);
    for (const alert of warns) out.push(`  - ${clock(alert.at)} ${cell(alert.text)}`);
  }
  out.push('');
  return `${out.join('\n')}\n`;
}

/**
 * Every record so far, under PILOT-GUIDE §10's eight headings.
 * @param {object[]} records
 * @returns {string}
 */
export function renderPilotSummary(records) {
  const list = [...records].sort((a, b) => a.participantIndex - b.participantIndex);
  const out = [];
  out.push('# PRISM pilot — the evidence so far (PILOT-GUIDE §10)');
  out.push('');
  out.push(
    `Generated by the pilot console from ${list.length} piloter record(s): ${list.map((r) => r.participant).join(', ') || 'none'}. ` +
      'It lays the evidence out; it recommends nothing. **The threshold ruling is the student\'s**, and a ruling that ' +
      'changes code voids every pilot session (§10 item 1).',
  );
  out.push('');
  const orders = new Set(list.map((r) => r.orderingIndex));
  const untested = [1, 2, 3, 4].filter((n) => !orders.has(n));
  out.push(`Block orders run: ${[...orders].sort().join(', ') || 'none'}${untested.length ? ` · **untested: ${untested.join(', ')}**` : ' · all four'}.`);
  out.push('');
  out.push(
    'Run without the §5.1 script or a demonstration (student\'s ruling, 2026-11-24): each piloter had only the consent ' +
      'text and the §5.2 announcement before each block, so this pilot does not test the study\'s familiarisation (NFR-03).',
  );
  const skips = list.filter((r) => skippedText(r));
  out.push('');
  out.push(
    skips.length === 0
      ? 'Guide-off blocks skipped: none.'
      : `Guide-off blocks skipped: ${skips.map((r) => `${r.participant} ${skippedText(r)}`).join('; ')}. A piloter with a skip has no final questionnaire (SUS).`,
  );
  out.push('');

  out.push('## 1. Q-A — the dead band');
  out.push('');
  out.push('| Piloter | All presses | Dead band (all) | Menu opened | Export: dead band / trials | Noticed? (debrief 1) |');
  out.push('|---|---|---|---|---|---|');
  let allPresses = 0;
  let allBand = 0;
  let exportBand = 0;
  let exportTrials = 0;
  for (const r of list) {
    const o = r.presses.overall;
    allPresses += o.presses;
    allBand += o.deadBand;
    if (r.final) {
      exportBand += r.final.counts.deadBand;
      exportTrials += r.final.counts.trials;
    }
    out.push(
      `| ${r.participant} | ${o.presses} | ${o.deadBand} | ${o.menuOpened} | ${r.final ? `${r.final.counts.deadBand} / ${r.final.counts.trials}` : '—'} | ${cell(r.notes?.['debrief.1'])} |`,
    );
  }
  out.push('');
  out.push(
    `Totals: **${allBand} of ${allPresses}** observed presses in the dead band` +
      `${allPresses ? ` (${((allBand / allPresses) * 100).toFixed(1)} %)` : ''}; ` +
      `**${exportBand} of ${exportTrials}** logged trials${exportTrials ? ` (${((exportBand / exportTrials) * 100).toFixed(1)} %)` : ''}.`,
  );
  out.push('');
  out.push('What piloters said about it:');
  for (const r of list) if (r.notes?.['deadband.said']) out.push(`- ${r.participant}: ${cell(r.notes['deadband.said'])}`);
  out.push('');
  out.push('The three options on the table (§7.1), for the student to weigh: raise the arm gate toward 34 px · require a token before suppressing the menu · restore the menu on a release that produced no token.');
  out.push('');

  out.push('## 2. Q-B — the device');
  out.push('');
  out.push('| Piloter | Trackpad: first · retry · never | Two-token on trackpad | Prefers (their words) |');
  out.push('|---|---|---|---|');
  for (const r of list) {
    const steps = r.probes?.trackpad?.steps ?? [];
    const n = (result) => steps.filter((step) => step.result === result).length;
    const two = steps.slice(6).map((step) => step.result);
    out.push(
      `| ${r.participant} | ${steps.length ? `${n('first')} · ${n('retry')} · ${n('never')}` : 'not run'} | ${two.length ? two.join(', ') : '—'} | ${
        r.clarifications?.device ? `${cell(r.clarifications.device.text)} _(clarified after the session)_` : cell(r.notes?.['trackpad.prefer'] ?? r.notes?.['debrief.5'])
      } |`,
    );
  }
  out.push('');

  out.push('## 3. Q-C — the simulations');
  out.push('');
  for (const r of list) {
    out.push(`- **${r.participant}** — felt like they worked: ${cell(r.notes?.['debrief.2'])} · treated differently: ${cell(r.notes?.['debrief.3'])} · seen: ${cell(r.notes?.['sim.lessReal'])}`);
  }
  out.push('');

  out.push('## 4. Q-D — the Copy… names');
  out.push('');
  out.push('| Piloter | Copy on the wrong kind | Copy link on the wrong kind | Copy image on the wrong kind | Their words (debrief 4) |');
  out.push('|---|---|---|---|---|');
  for (const r of list) {
    const sum = (id) => r.blocks.reduce((total, block) => total + (block.findings?.copyWrong?.[id] ?? 0), 0);
    out.push(`| ${r.participant} | ${sum('copy')} | ${sum('copy-link')} | ${sum('copy-image')} | ${cell(r.notes?.['debrief.4'])} |`);
  }
  out.push('');

  out.push('## 5. The two-token strokes');
  out.push('');
  out.push('| Piloter | Six plates when still | Close tab (guide) | New tab (guide) | Paused after first direction | Close tab from memory (C) |');
  out.push('|---|---|---|---|---|---|');
  for (const r of list) {
    const by = Object.fromEntries((r.probes?.twotoken?.steps ?? []).map((step) => [step.id, step]));
    const w = (step) => (step ? step.result : '—');
    const wg = (step) => (step ? `${step.result}${step.guideShown === false ? ' (no guide shown)' : ''}` : '—');
    out.push(
      `| ${r.participant} | ${by.hold ? (by.hold.sixPlates ? 'yes' : 'no') : '—'} | ${wg(by.close)} | ${wg(by.new)} | ${by.close || by.new ? [by.close?.pausedAfterFirst && 'Close tab', by.new?.pausedAfterFirst && 'New tab'].filter(Boolean).join(', ') || 'no' : '—'} | ${w(by.memory)} |`,
    );
  }
  out.push('');

  out.push('## 6. Timing');
  out.push('');
  out.push('| Piloter | Session (consent → last export) | Block 1 | Block 2 | Block 3 | Block 4 |');
  out.push('|---|---|---|---|---|---|');
  for (const r of list) {
    const b = r.times.blocks.map((block) => (block.skipped ? `skipped (${block.condition})` : cell(block.minutes)));
    out.push(`| ${r.participant} | ${cell(r.times.sessionMinutes)} | ${b.join(' | ')} |`);
  }
  out.push('');

  out.push('## 7. Completeness');
  out.push('');
  for (const r of list) {
    out.push(
      `- ${r.participant}: ${r.final ? `${r.final.completeness.ok ? 'OK' : 'NOT OK'} — ${r.final.completeness.lines.join(' · ')}${r.final.noSus ? ` (${r.final.blocksRun} blocks ran; no SUS)` : ''}` : 'no final export'}`,
    );
    for (const deviation of r.final?.protocol ?? []) out.push(`  - protocol: ${deviation}`);
  }
  out.push('');

  out.push('## 8. Defects — every stop rule tripped');
  out.push('');
  let any = false;
  for (const r of list) {
    for (const alert of (r.alerts ?? []).filter((entry) => entry.level === 'stop')) {
      any = true;
      out.push(`- ${r.participant}: ${cell(alert.text)}${explanation(r, alert)}`);
    }
  }
  if (!any) out.push('None recorded by the console. Add anything a person saw that the browser could not.');
  out.push('');
  return `${out.join('\n')}\n`;
}
