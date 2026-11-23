/*
 * PRISM pilot console — the page observer.
 *
 * Runs in its own isolated world on the testbed page (CDP
 * `Page.addScriptToEvaluateOnNewDocument` with a `worldName`), the way a
 * content script does: it shares the DOM, never the page's JavaScript. It
 * changes nothing the testbed does — every listener is passive, nothing calls
 * preventDefault, stopPropagation or setPointerCapture — and it is never part
 * of the study build.
 *
 * What it sees, per right-press: how far the pointer travelled, whether the
 * browser menu opened, which command announced itself, what the guide showed
 * (and whether it moved), and where the piloter held still. That is the half of
 * PILOT-GUIDE §6.2 an export cannot hold, since the export only has trials.
 *
 * The console reads it every half second with `__prismPilot.drain()` and acts
 * on the panel with `__prismPilot.act()` — the same clicks the operator would
 * make. The one thing it ever draws is the probe card (`hud`), shown only while
 * no block is running.
 */
(function install(CONFIG) {
  'use strict';
  if (globalThis.__prismPilot) return;

  const PAUSE_MS = CONFIG.pauseMs;
  const STILL_PX = CONFIG.stillPx;
  const SETTLE_MS = CONFIG.settleMs;
  const MAX_FRAMES = 16;

  const completed = [];
  const effects = [];
  const notes = [];
  let current = null;
  let ending = [];
  let seq = 0;
  let tag = null;
  let bannerObserved = null;

  const byId = (id) => document.getElementById(id);
  const text = (id) => (byId(id)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const hidden = (id) => {
    const element = byId(id);
    return element ? element.hidden === true || element.getAttribute('hidden') !== null : null;
  };

  /** "block 2 of 4 · logged · condition C" → { block: 2, phase: 'test', condition: 'C' } */
  function parseBlockLine(line) {
    const match = /^block (\d+) of \d+ · (practice|logged) · condition ([A-D])/.exec(line);
    if (!match) {
      const idle = /condition ([A-D])/.exec(line);
      return { block: null, phase: null, condition: idle ? idle[1] : null };
    }
    return { block: Number(match[1]), phase: match[2] === 'logged' ? 'test' : 'practice', condition: match[3] };
  }

  function guideFrame() {
    const layer = document.querySelector('[data-prism-guide="layer"]');
    if (!layer) return null;
    return {
      left: layer.style.left,
      top: layer.style.top,
      trail: layer.querySelector('[data-prism-trail]')?.getAttribute('data-prism-trail') ?? null,
      entries: [...layer.querySelectorAll('[data-prism-command]')].map((node) => ({
        command: node.getAttribute('data-prism-command'),
        tokens: node.getAttribute('data-prism-tokens'),
        chip: node.querySelector('.prism-guide__path')?.textContent ?? '',
        label: node.querySelector('.prism-guide__label')?.textContent ?? '',
        release: node.querySelector('.prism-guide__plate--release') !== null,
      })),
    };
  }

  // --- the guide, watched only while a press is in progress ---------------------

  let guideWatch = null;
  function watchGuide(record) {
    unwatchGuide();
    guideWatch = new MutationObserver(() => {
      const frame = guideFrame();
      if (frame === null) return;
      const key = JSON.stringify(frame);
      if (record.lastFrameKey === key) return;
      record.lastFrameKey = key;
      if (record.guideFirstAt === null) record.guideFirstAt = Date.now() - record.t0;
      const first = record.guideFrames[0];
      if (first && (first.left !== frame.left || first.top !== frame.top)) record.guideMoved = true;
      if (record.guideFrames.length < MAX_FRAMES) record.guideFrames.push(frame);
      record.trailNow = frame.trail;
    });
    guideWatch.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'data-prism-trail'],
      characterData: true,
    });
  }
  function unwatchGuide() {
    if (guideWatch) guideWatch.disconnect();
    guideWatch = null;
  }

  // --- the effect banner -----------------------------------------------------------

  function readBanner(banner) {
    const state = banner.getAttribute('data-prism-effect');
    if (!state || state === 'idle') return;
    const effect = {
      at: Date.now(),
      title: banner.querySelector('.prism-effect-banner__title')?.textContent ?? '',
      detail: banner.querySelector('.prism-effect-banner__detail')?.textContent ?? '',
      simulated: state === 'simulated',
    };
    effects.push(effect);
    if (effects.length > 400) effects.shift();
    const owner = [...ending].reverse().find((record) => record.effect === null) ?? current;
    if (owner && owner.effect === null) owner.effect = effect;
  }
  function observeBanner(banner) {
    if (bannerObserved === banner) return;
    bannerObserved = banner;
    new MutationObserver(() => readBanner(banner)).observe(banner, {
      attributes: true,
      attributeFilter: ['data-prism-effect'],
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  function findBanner() {
    const banner = document.querySelector('.prism-effect-banner');
    if (banner) observeBanner(banner);
  }
  function watchBody() {
    if (!document.body) return;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && node.classList?.contains('prism-effect-banner')) {
            observeBanner(node);
            readBanner(node);
          }
        }
      }
    }).observe(document.body, { childList: true });
    findBanner();
  }
  if (document.body) watchBody();
  else document.addEventListener('DOMContentLoaded', watchBody, { once: true });

  // --- right-presses -------------------------------------------------------------

  function closePause(record, t, travelNow) {
    const still = record.still;
    if (still && t - still.t >= PAUSE_MS) {
      record.pauses.push({ at: still.t - record.t0, dur: t - still.t, trail: record.trailNow ?? null, travel: Math.round(travelNow) });
    }
  }

  addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 2) return;
      const t = Date.now();
      const line = parseBlockLine(text('status-block'));
      const target = event.target instanceof Element ? event.target : null;
      const holder = target?.closest('[data-prism-context]');
      current = {
        seq: (seq += 1),
        t0: t,
        t1: null,
        x0: event.clientX,
        y0: event.clientY,
        travel: 0,
        pointerType: event.pointerType,
        context: holder?.getAttribute('data-prism-context') ?? null,
        selection: String(getSelection?.() ?? '').trim().length > 0,
        inBlock: line.block !== null,
        block: line.block,
        phase: line.phase,
        condition: line.condition,
        prompt: text('prompt-command'),
        tag,
        menuOpened: false,
        effect: null,
        guideFrames: [],
        guideFirstAt: null,
        guideMoved: false,
        lastFrameKey: null,
        trailNow: null,
        pauses: [],
        still: { x: event.clientX, y: event.clientY, t },
      };
      watchGuide(current);
    },
    { capture: true, passive: true },
  );

  addEventListener(
    'pointermove',
    (event) => {
      const record = current;
      if (!record) return;
      const t = Date.now();
      const travel = Math.hypot(event.clientX - record.x0, event.clientY - record.y0);
      if (travel > record.travel) record.travel = travel;
      const still = record.still;
      if (Math.hypot(event.clientX - still.x, event.clientY - still.y) > STILL_PX) {
        closePause(record, t, travel);
        record.still = { x: event.clientX, y: event.clientY, t };
      }
    },
    { capture: true, passive: true },
  );

  function endPress(event) {
    const record = current;
    if (!record) return;
    if (event.type === 'pointerup' && event.button !== 2) return;
    const t = Date.now();
    closePause(record, t, record.travel);
    record.t1 = t;
    record.cancelled = event.type === 'pointercancel';
    current = null;
    ending.push(record);
    setTimeout(() => {
      unwatchGuide();
      ending = ending.filter((entry) => entry !== record);
      const { still, lastFrameKey, trailNow, ...kept } = record;
      kept.travel = Math.round(record.travel * 10) / 10;
      kept.durationMs = record.t1 - record.t0;
      completed.push(kept);
      if (completed.length > 2000) completed.shift();
    }, SETTLE_MS);
  }
  addEventListener('pointerup', endPress, { capture: true, passive: true });
  addEventListener('pointercancel', endPress, { capture: true, passive: true });

  // The menu decision is the page's: read it once the event has been dispatched.
  addEventListener('contextmenu', (event) => {
    const record = current ?? ending[ending.length - 1] ?? null;
    if (!record) return;
    setTimeout(() => {
      record.menuOpened = !event.defaultPrevented;
    }, 0);
  });

  // --- the probe card ----------------------------------------------------------

  let hudHost = null;
  let hudRoot = null;
  function hud(card) {
    if (!card) {
      hudHost?.remove();
      hudHost = null;
      hudRoot = null;
      return;
    }
    if (!hudHost) {
      hudHost = document.createElement('div');
      hudHost.setAttribute('data-prism-pilot', 'probe-card');
      hudHost.setAttribute('aria-live', 'polite');
      hudHost.style.cssText =
        'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;' +
        'pointer-events:none;width:min(760px,calc(100vw - 380px));min-width:320px';
      hudRoot = hudHost.attachShadow({ mode: 'closed' });
      document.documentElement.appendChild(hudHost);
    }
    const tones = { info: '#2f6fed', ok: '#1f9d55', warn: '#c27803' };
    const accent = tones[card.tone] ?? tones.info;
    const esc = (value) => String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const bold = (value) => esc(value).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
    hudRoot.innerHTML =
      `<style>
        .card{font:500 15px/1.45 "Segoe UI",system-ui,sans-serif;color:#10131a;background:#fff;border-radius:14px;
          border:1px solid #d9dee8;border-left:6px solid ${accent};box-shadow:0 10px 30px rgba(16,19,26,.18);padding:14px 18px}
        .kicker{font:700 12px/1.2 "Segoe UI",system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:${accent};margin:0 0 6px}
        .main{font:600 22px/1.3 "Segoe UI",system-ui,sans-serif;margin:0}
        .sub{margin:8px 0 0;color:#3d4554}
        code{font:600 14px ui-monospace,Consolas,monospace;background:#eef2f8;border-radius:4px;padding:1px 5px}
      </style>
      <div class="card"><p class="kicker">${esc(card.kicker)}</p><p class="main">${bold(card.main)}</p>${
        card.sub ? `<p class="sub">${bold(card.sub)}</p>` : ''
      }</div>`;
  }

  // --- the panel, clicked the way the operator would -------------------------------

  function setValue(id, value) {
    const element = byId(id);
    if (!element) throw new Error(`no #${id}`);
    element.value = String(value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const actions = {
    setParticipant: (index) => setValue('participant-index', index),
    setOrdering: (index) => setValue('ordering-index', index),
    setPractice: (count) => setValue('practice-count', count),
    selectCondition(id) {
      const radio = byId(`condition-${String(id).toLowerCase()}`);
      if (!radio) throw new Error(`no condition ${id}`);
      if (!radio.checked) radio.click();
      return radio.checked;
    },
    click(id) {
      const element = byId(id);
      if (!element) throw new Error(`no #${id}`);
      if (element.disabled) throw new Error(`#${id} is disabled`);
      element.click();
    },
    hud,
    setTag(value) {
      tag = value ?? null;
    },
  };

  function snapshot() {
    const checked = document.querySelector('input[name="prism-condition"]:checked');
    const questionnaire = byId('questionnaire-mount');
    return {
      url: location.href,
      ready: byId('consent-gate') !== null,
      consentGateHidden: hidden('consent-gate'),
      consentStatus: text('consent-status'),
      participantId: text('participant-id'),
      participantIndex: byId('participant-index')?.value ?? null,
      orderingIndex: byId('ordering-index')?.value ?? null,
      blockOrder: text('block-order'),
      condition: checked?.value ?? null,
      statusBlock: text('status-block'),
      block: parseBlockLine(text('status-block')),
      statusTrial: text('status-trial'),
      statusEngine: text('status-engine'),
      prompt: text('prompt-command'),
      questionnaireOpen: hidden('questionnaire-gate') === false,
      questionnaireKind: questionnaire?.querySelector('form')?.id ?? questionnaire?.firstElementChild?.id ?? null,
      questionnaireStored: hidden('questionnaire-continue') === false,
      questionnaireContinue: text('questionnaire-continue'),
      exportCounts: text('export-counts'),
      exportState: byId('export-status')?.getAttribute('data-state') ?? null,
      exportStatus: text('export-status'),
      panelMessage: text('panel-message'),
      practiceCount: byId('practice-count')?.value ?? null,
      pressing: current !== null,
      viewport: {
        innerWidth,
        innerHeight,
        outerWidth,
        outerHeight,
        screenWidth: screen.width,
        screenHeight: screen.height,
        dpr: devicePixelRatio,
      },
    };
  }

  globalThis.__prismPilot = Object.freeze({
    drain() {
      findBanner();
      const presses = completed.splice(0, completed.length);
      const fired = effects.splice(0, effects.length);
      const said = notes.splice(0, notes.length);
      return { snapshot: snapshot(), presses, effects: fired, notes: said, guideNow: current ? guideFrame() : null };
    },
    act(name, args) {
      const action = actions[name];
      if (typeof action !== 'function') throw new Error(`unknown action ${name}`);
      return action(...(Array.isArray(args) ? args : [])) ?? null;
    },
  });
})(__PRISM_PILOT_CONFIG__);
