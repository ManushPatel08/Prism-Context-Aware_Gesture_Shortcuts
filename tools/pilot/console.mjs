#!/usr/bin/env node
/**
 * PRISM pilot console (operator tool, zero dependencies — Node built-ins only).
 *
 *   npm run pilot            one piloter, start to finish (data/pilot/)
 *   npm run pilot:bench      the bench check before the first piloter (data/smoke/)
 *
 * One command replaces the printed packet. It opens the clean session Chrome
 * the launcher opens (fresh profile, extensions disabled, maximised, every
 * export straight into the data folder — `tools/session/launch.mjs`), with the
 * testbed in the first tab and this console in the second, and then walks the
 * operator through PILOT-GUIDE §5 in order:
 *
 *   consent → blocks 1–4 → final questionnaire →
 *   §7.2 trackpad probe → §7.5 two-token probe → §9 debrief → review → finish
 *
 * STUDENT'S RULINGS, 2026-11-24 (docs/pipeline/PILOT-DAY.md). The pilot runs
 * with no setup screen, no §5.1 familiarisation script and no demonstration:
 * the piloter gets the consent text and each block's §5.2 announcement, and
 * nothing else. The guide-off blocks (A, C) stay, and the operator may skip
 * either of them, before it starts or after its practice. A skipped block
 * runs nothing more; the testbed asks its final questionnaire (SUS) only after
 * four completed blocks, so a session with a skip ends on its last block's
 * ratings, and §8.1 is held to the blocks that ran.
 *
 * WHAT IT DOES BY ITSELF. Picks the next piloter number (1–15) and enters it as
 * the participant index once consent is recorded; checks the participant ID,
 * ordering index and block order filled in; selects each block's condition and
 * sets 4 practice trials; presses Export session JSON after every rating set
 * and names the file by its content; runs the §8.1 audit and the §8.2 counts on
 * each export; tallies every right-press on the page (the §6.2 dead-band
 * tally, trials and ordinary browsing alike); runs both probes with an
 * on-screen card and scores them; times every segment; and watches the §12
 * stop rules the browser can see — any console error, any request off the
 * machine, a real tab opening or closing, a real download, a guide in a
 * guide-off block, an incomplete record. At the end it writes the piloter's
 * record (`P-0n.pilot-record.json` and `.md`), a network log
 * (`P-0n_network.har`) and the running `PILOT-SUMMARY.md`.
 *
 * WHAT IT NEVER DOES. Tick consent (the piloter does, guide §5 step 3); start a
 * logged block (the operator presses Start logged block (24) after practice,
 * as the guide says); change a threshold; show correctness while a piloter can
 * see the screen; ask for or store a name; change `src/` in any way. The page
 * observer (`observer.js`) runs in an isolated world and only listens. Every
 * browser fact comes over Chrome's debugging pipe, so nothing listens on a
 * port except this console's own page, on 127.0.0.1 with a per-run token.
 */

import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { release as osRelease, tmpdir, type as osType } from 'node:os';
import { dirname, join, resolve, win32 } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { CONDITIONS } from '../../src/testbed/conditions.js';
import { parseSessionExport } from '../../src/testbed/export.js';
import { PipeCdp } from '../e2e/live-sites.mjs';
import {
  CHROME_FLAGS,
  DATA_ROOT,
  PROJECT_ROOT,
  TESTBED_ORIGIN,
  TESTBED_URL,
  buildPreferences,
  chromeCandidates,
  dataDirFor,
  ensureServer,
  exportBaseName,
  finalizeSession,
  findChrome,
  formatSummary,
  isOwnProfileDir,
  listFiles,
  profilePrefix,
  readExportFacts,
} from '../session/launch.mjs';
import {
  COMPLETE_SESSION,
  GUIDE_ON,
  LABELS,
  PAGE_PLATES,
  PROBE_ATTEMPTS,
  TRACKPAD_PROBE,
  blockFindings,
  blockShape,
  checkProbePlan,
  classifyTravel,
  completeness,
  expectedSession,
  filesOf,
  formatGuideCounts,
  guideCounts,
  isOffMachine,
  isUnstartedRecord,
  minutes,
  PILOT_SLOTS,
  participantTag,
  pausedAfterFirstDirection,
  planFor,
  pressRan,
  probeVerdict,
  sawReleaseNow,
  splitBlocks,
  tallyByBlock,
  tallyPresses,
} from './analysis.mjs';
import { isKnownKey } from './forms.mjs';
import { loadPilotContent } from './content.mjs';
import { renderPilotSummary, renderRecordMarkdown } from './record.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/** The console page binds here only. */
export const CONSOLE_HOST = '127.0.0.1';

/** The observer's isolated world. */
export const WORLD_NAME = 'prism-pilot';

/** How often the console reads the page. */
export const POLL_MS = 500;

/** The bench check runs as this throwaway participant (guide §3 step 5). */
export const BENCH_INDEX = 16;
export const BENCH_ORDERING = 4;

/** Files the console writes into the data folder itself — never testbed exports. */
export function isConsoleFile(name) {
  return (
    /\.pilot-record\.(json|md)$/i.test(name) ||
    /_network\.har$/i.test(name) ||
    /^bench-check-.*\.json$/i.test(name) ||
    /^PILOT-SUMMARY\.md$/i.test(name)
  );
}

/** The record files for a participant tag. */
export function recordNames(tag) {
  return { json: `${tag}.pilot-record.json`, md: `${tag}.pilot-record.md`, har: `${tag}_network.har` };
}

/**
 * Read the command line.
 * @param {string[]} argv
 * @returns {{ mode: 'pilot' | 'bench', piloter: number | null, dataRoot: string, help: boolean, error?: string }}
 */
export function parseArgs(argv) {
  const args = { mode: 'pilot', piloter: null, dataRoot: DATA_ROOT, help: false };
  for (const arg of argv ?? []) {
    if (arg === '--bench') args.mode = 'bench';
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg.startsWith('--piloter=')) {
      const n = Number(arg.slice('--piloter='.length));
      if (!Number.isInteger(n) || !PILOT_SLOTS.includes(n)) return { ...args, error: `--piloter must be a number from 1 to ${PILOT_SLOTS.length}` };
      args.piloter = n;
    } else if (arg.startsWith('--data-root=')) args.dataRoot = resolve(arg.slice('--data-root='.length));
    else return { ...args, error: `unknown argument ${arg}` };
  }
  return args;
}

/**
 * A HAR 1.2 log of the testbed tab's requests, built from the DevTools
 * protocol (no bodies: the evidence is the list of hosts, guide §8.3).
 * @param {object[]} requests the console's request records
 * @param {object} meta `{ version, title, startedAt }`
 * @returns {object}
 */
export function buildHar(requests, meta) {
  const iso = (ms) => new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();
  return {
    log: {
      version: '1.2',
      creator: { name: 'PRISM pilot console', version: '1' },
      browser: { name: 'Chrome', version: meta.version ?? '' },
      pages: [{ startedDateTime: iso(meta.startedAt), id: 'testbed', title: meta.title ?? 'testbed', pageTimings: {} }],
      entries: requests.map((request) => ({
        pageref: 'testbed',
        startedDateTime: iso(request.wallTime),
        time: Number.isFinite(request.duration) ? request.duration : -1,
        request: {
          method: request.method ?? 'GET',
          url: request.url,
          httpVersion: request.protocol ?? '',
          headers: [],
          queryString: [],
          cookies: [],
          headersSize: -1,
          bodySize: -1,
        },
        response: {
          status: request.status ?? 0,
          statusText: request.failed ? `failed: ${request.failed}` : (request.statusText ?? ''),
          httpVersion: request.protocol ?? '',
          headers: [],
          cookies: [],
          content: { size: request.size ?? -1, mimeType: request.mimeType ?? '' },
          redirectURL: '',
          headersSize: -1,
          bodySize: request.size ?? -1,
        },
        cache: {},
        timings: { send: 0, wait: Number.isFinite(request.duration) ? request.duration : -1, receive: 0 },
        serverIPAddress: request.remoteIP ?? '',
        _resourceType: request.type ?? '',
        _offMachine: isOffMachine(request.url),
      })),
    },
  };
}

const delay = (ms) => new Promise((done) => setTimeout(done, ms));

/** The UI's static files: published path → file. */
const STATIC_FILES = Object.freeze({
  '/': { file: join(HERE, 'ui', 'index.html'), type: 'text/html; charset=utf-8' },
  '/console.css': { file: join(HERE, 'ui', 'console.css'), type: 'text/css; charset=utf-8' },
  '/console.js': { file: join(HERE, 'ui', 'console.js'), type: 'text/javascript; charset=utf-8' },
  '/forms.mjs': { file: join(HERE, 'forms.mjs'), type: 'text/javascript; charset=utf-8' },
});

/** The pilot steps in order. */
export const PILOT_STEPS = Object.freeze(['consent', 'block', 'final', 'trackpad', 'twotoken', 'debrief', 'review', 'done']);
export const BENCH_STEPS = Object.freeze(['consent', 'bench', 'done']);

/** The block states a guide-off block may be skipped from (with no block running). */
export const SKIPPABLE = Object.freeze(['ready', 'practice-done', 'ended-early']);

/** Only a guide-off block may be skipped (student's ruling, 2026-11-24). */
export function canSkipCondition(condition) {
  return !GUIDE_ON.includes(condition);
}

/**
 * One console run: one Chrome, one piloter (or the bench check).
 */
export class PilotConsole {
  /**
   * @param {object} options
   * @param {'pilot' | 'bench'} options.mode
   * @param {number | null} [options.piloter] force a slot (1–15)
   * @param {string} [options.dataRoot]
   * @param {(line: string) => void} [options.say]
   * @param {Record<string, string | undefined>} [options.env]
   */
  constructor(options) {
    this.mode = options.mode;
    this.phase = this.mode === 'bench' ? 'smoke' : 'pilot';
    this.dataRoot = options.dataRoot ?? DATA_ROOT;
    this.dataDir = dataDirFor(this.phase, this.dataRoot);
    this.say = options.say ?? ((line) => process.stdout.write(`pilot: ${line}\n`));
    this.env = options.env ?? process.env;
    this.forcedPiloter = options.piloter ?? null;
    this.content = loadPilotContent(PROJECT_ROOT);
    const planProblems = checkProbePlan(this.content.trackpadStrokes);
    if (planProblems.length > 0) throw new Error(`the §7.2 probe plan does not match: ${planProblems.join('; ')}`);

    this.token = randomBytes(16).toString('hex');
    this.steps = this.mode === 'bench' ? BENCH_STEPS : PILOT_STEPS;
    this.step = 'consent';
    this.current = 1;
    this.notes = {};
    this.times = {};
    this.alerts = [];
    this.presses = [];
    this.effects = [];
    this.exports = [];
    this.network = new Map();
    this.consoleErrors = [];
    this.unexpectedTabs = [];
    this.unexpectedDownloads = [];
    this.downloads = new Map();
    this.exportedQuestionnaires = new Set();
    this.requestedExport = null;
    this.probe = null;
    this.probeResults = { trackpad: null, twotoken: null, bench: null };
    this.final = null;
    this.snapshot = null;
    this.firstViewport = null;
    this.contextId = null;
    this.testbedGone = false;
    this.navigations = 0;
    this.finishing = false;
    this.finished = false;
    this.withdrawn = false;
    this.gate = null;
    this.ticking = false;
    this.saveTimer = null;
  }

  // --- start-up -----------------------------------------------------------------

  async start() {
    await mkdir(this.dataDir, { recursive: true });
    const names = (await listFiles(this.dataDir)).map((entry) => entry.name);
    if (this.mode === 'bench') {
      this.index = BENCH_INDEX;
    } else if (this.forcedPiloter !== null) {
      if (!(await this.slotIsFree(names, this.forcedPiloter))) {
        throw new Error(
          `${participantTag(this.forcedPiloter)} already has a session in ${this.dataDir}. ` +
            'Pick another piloter number, or remove those files first.',
        );
      }
      this.index = this.forcedPiloter;
    } else {
      this.index = null;
      for (const slot of PILOT_SLOTS) {
        if (await this.slotIsFree(names, slot)) {
          this.index = slot;
          break;
        }
      }
      if (this.index === null) {
        throw new Error(`every pilot slot (P-01 to P-${PILOT_SLOTS.length}) already has a session in ${this.dataDir}.`);
      }
    }
    this.tag = participantTag(this.index);
    this.plan = this.mode === 'bench' ? { orderingIndex: BENCH_ORDERING, order: ['D', 'A', 'C', 'B'] } : planFor(this.index);
    this.blocks = this.plan.order.map((condition, i) => ({
      k: i + 1,
      condition,
      status: 'ready',
      practiceAt: null,
      loggedAt: null,
      loggedEndAt: null,
      ratingsAt: null,
      savedAt: null,
      doneAt: null,
      skippedAt: null,
      skippedAfter: null,
      exportFile: null,
      completeness: null,
      findings: null,
    }));

    const chrome = findChrome(this.env, existsSync);
    if (chrome === null) {
      const checked = chromeCandidates(this.env).map((path) => `  ${path}`).join('\n');
      throw new Error(`Chrome was not found. Looked for:\n${checked}`);
    }
    this.say(`PRISM ${this.mode === 'bench' ? 'bench check' : `pilot — piloter ${this.index} (${this.tag})`}`);
    this.say(`data folder  ${this.dataDir}`);
    this.server = await ensureServer(TESTBED_URL, this.say);

    await this.startConsoleServer();
    this.before = names;
    this.launchedAt = Date.now();
    this.times.launch = this.launchedAt;
    this.times.consentStart = this.launchedAt;
    await this.launchChrome(chrome);
    this.pollTimer = setInterval(() => {
      this.tick().catch((error) => this.note('warn', 'poll', `could not read the testbed: ${error.message}`));
    }, POLL_MS);
    this.say(`console      ${this.consoleUrl.replace(/#.*/, '')} (second tab)`);
    this.say('Everything happens in the Chrome window. Close it only from the console\'s Finish button.');
  }

  /**
   * A slot is free when it has no files, or only the record of a run that
   * closed before consent (which this run then replaces).
   */
  async slotIsFree(names, slot) {
    const mine = filesOf(names, slot);
    if (mine.length === 0) return true;
    const { json } = recordNames(participantTag(slot));
    if (!mine.every(isConsoleFile) || !mine.includes(json)) return false;
    try {
      return isUnstartedRecord(JSON.parse(await readFile(join(this.dataDir, json), 'utf8')));
    } catch {
      return false;
    }
  }

  async launchChrome(chrome) {
    this.profileDir = await mkdtemp(join(tmpdir(), profilePrefix(new Date())));
    await mkdir(join(this.profileDir, 'Default'), { recursive: true });
    await writeFile(
      join(this.profileDir, 'Default', 'Preferences'),
      JSON.stringify(buildPreferences(this.dataDir, { origin: TESTBED_ORIGIN })),
      'utf8',
    );
    const args = [...CHROME_FLAGS, `--user-data-dir=${this.profileDir}`, '--remote-debugging-pipe', 'about:blank'];
    this.child = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: false });
    this.exited = new Promise((done) => {
      this.child.once('exit', (code) => done(code));
      this.child.once('error', () => done(null));
    });
    this.cdp = new PipeCdp(this.child.stdio[3], this.child.stdio[4]);
    this.cdp.on((message) => this.onCdpEvent(message));
    const version = await this.cdp.send('Browser.getVersion', {}, undefined, 20000);
    this.browserVersion = version.product;
    this.say(`Chrome       ${chrome} (${version.product})`);

    await this.cdp.send('Target.setDiscoverTargets', { discover: true });
    let page = null;
    for (let attempt = 0; attempt < 40 && page === null; attempt += 1) {
      const { targetInfos = [] } = await this.cdp.send('Target.getTargets');
      page = targetInfos.find((info) => info.type === 'page') ?? null;
      if (page === null) await delay(150);
    }
    if (page === null) throw new Error('Chrome opened no tab');
    this.testbedTarget = page.targetId;
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
    this.session = sessionId;
    const send = (method, params = {}) => this.cdp.send(method, params, sessionId);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Network.enable');
    const observer = readFileSync(join(HERE, 'observer.js'), 'utf8').replace(
      '__PRISM_PILOT_CONFIG__',
      JSON.stringify({ pauseMs: 300, stillPx: 4, settleMs: 450 }),
    );
    await send('Page.addScriptToEvaluateOnNewDocument', { source: observer, worldName: WORLD_NAME });
    await this.cdp.send('Browser.setDownloadBehavior', {
      behavior: 'allowAndName',
      downloadPath: this.dataDir,
      eventsEnabled: true,
    });
    await send('Page.navigate', { url: TESTBED_URL });
    const created = await this.cdp.send('Target.createTarget', { url: this.consoleUrl });
    this.consoleTarget = created.targetId;
  }

  // --- the console page's server ------------------------------------------------------

  async startConsoleServer() {
    this.http = createServer((request, response) => {
      this.handleHttp(request, response).catch((error) => {
        if (!response.headersSent) {
          response.writeHead(500, { 'content-type': 'application/json' });
        }
        response.end(JSON.stringify({ ok: false, error: error.message }));
      });
    });
    await new Promise((done, fail) => {
      this.http.once('error', fail);
      this.http.listen(0, CONSOLE_HOST, done);
    });
    this.port = this.http.address().port;
    this.consoleOrigin = `http://${CONSOLE_HOST}:${this.port}`;
    this.consoleUrl = `${this.consoleOrigin}/#k=${this.token}`;
  }

  async handleHttp(request, response) {
    const headers = {
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    };
    if (request.headers.host !== `${CONSOLE_HOST}:${this.port}`) {
      response.writeHead(403, headers);
      response.end();
      return;
    }
    const path = new URL(request.url, this.consoleOrigin).pathname;
    if (request.method === 'GET' && STATIC_FILES[path]) {
      const entry = STATIC_FILES[path];
      response.writeHead(200, { ...headers, 'content-type': entry.type });
      response.end(await readFile(entry.file));
      return;
    }
    if (!path.startsWith('/api/')) {
      response.writeHead(404, headers);
      response.end();
      return;
    }
    if (request.headers['x-pilot-token'] !== this.token) {
      response.writeHead(403, headers);
      response.end();
      return;
    }
    const json = (status, body) => {
      response.writeHead(status, { ...headers, 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(body));
    };
    if (request.method === 'GET' && path === '/api/content') {
      json(200, this.publicContent());
      return;
    }
    if (request.method === 'GET' && path === '/api/state') {
      json(200, this.publicState());
      return;
    }
    if (request.method === 'POST' && path === '/api/action') {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 64_000) throw new Error('request too large');
      }
      let action;
      try {
        action = JSON.parse(body);
      } catch {
        json(400, { ok: false, error: 'not JSON' });
        return;
      }
      try {
        await this.action(action);
        json(200, { ok: true, state: this.publicState() });
      } catch (error) {
        json(200, { ok: false, error: error.message, state: this.publicState() });
      }
      return;
    }
    json(404, { ok: false, error: 'no such route' });
  }

  publicContent() {
    return {
      ...this.content,
      conditions: Object.fromEntries(CONDITIONS.map((condition) => [condition.id, condition.panelLabel])),
      labels: LABELS,
      trackpadPlan: TRACKPAD_PROBE,
      pagePlates: PAGE_PLATES,
      complete: COMPLETE_SESSION,
    };
  }

  publicState() {
    const s = this.snapshot;
    const now = Date.now();
    const trialPresses = this.trialPresses();
    return {
      mode: this.mode,
      phase: this.phase,
      index: this.index,
      tag: this.tag,
      plan: this.plan,
      steps: this.steps,
      step: this.step,
      current: this.current,
      blocks: this.blocks,
      times: this.times,
      now,
      dataDir: this.dataDir,
      snapshot: s
        ? {
            ready: s.ready,
            consentGateHidden: s.consentGateHidden,
            participantId: s.participantId,
            orderingIndex: s.orderingIndex,
            blockOrder: s.blockOrder,
            condition: s.condition,
            statusBlock: s.statusBlock,
            statusTrial: s.statusTrial,
            block: s.block,
            questionnaireOpen: s.questionnaireOpen,
            questionnaireStored: s.questionnaireStored,
            exportCounts: s.exportCounts,
            panelMessage: s.panelMessage,
            viewport: s.viewport,
          }
        : null,
      health: {
        browser: this.browserVersion ?? null,
        requests: this.network.size,
        offMachine: [...this.network.values()].filter((request) => isOffMachine(request.url)).map((request) => request.url),
        consoleErrors: this.consoleErrors.slice(-6),
        consoleErrorCount: this.consoleErrors.length,
        unexpectedTabs: this.unexpectedTabs,
        unexpectedDownloads: this.unexpectedDownloads,
        testbedOpen: !this.testbedGone,
        reloads: Math.max(0, this.navigations - 1),
      },
      alerts: this.alerts,
      exports: this.exports.map(({ file, at, rtlx, sus }) => ({ file, at, rtlx, sus })),
      final: this.final,
      presses: { overall: tallyPresses(trialPresses), byBlock: tallyByBlock(trialPresses) },
      blocksToRun: this.runBlocks().length,
      probe: this.probe ? this.publicProbe() : null,
      probeResults: this.probeResults,
      notes: this.notes,
      gate: this.gate,
      finishing: this.finishing,
      finished: this.finished,
      withdrawn: this.withdrawn,
      files: this.recordFiles ?? null,
    };
  }

  publicProbe() {
    const probe = this.probe;
    return {
      kind: probe.kind,
      i: probe.i,
      steps: probe.steps.map((step) => ({ id: step.id, text: step.text, result: step.result ?? null, attempts: step.attempts.length })),
    };
  }

  // --- the operator's actions -------------------------------------------------------

  async action(input) {
    const type = input?.type;
    if (this.finishing && !['show'].includes(type)) throw new Error('the session is closing');
    switch (type) {
      case 'note': {
        const { key, value } = input;
        if (typeof key !== 'string' || !isKnownKey(key)) throw new Error(`unknown field ${key}`);
        if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) throw new Error('bad value');
        if (typeof value === 'string' && value.length > 6000) throw new Error('too long');
        this.notes[key] = value;
        this.scheduleSave();
        return;
      }
      case 'show':
        await this.activate(input.target === 'testbed' ? 'testbed' : 'console');
        return;
      case 'goto': {
        if (!this.steps.includes(input.step)) throw new Error(`no step ${input.step}`);
        this.enterStep(input.step);
        return;
      }
      case 'consent-open':
        this.times.consentShown ??= Date.now();
        await this.activate('testbed');
        return;
      case 'start-practice':
        await this.startPractice();
        return;
      case 'start-logged':
        await this.startLogged();
        return;
      case 'next-block': {
        const status = this.blocks[this.current - 1].status;
        if (status !== 'done' && status !== 'skipped') throw new Error('this block is not finished yet');
        const next = this.nextRunnable(this.current);
        if (next) this.current = next.k;
        this.scheduleSave();
        return;
      }
      case 'skip-block':
        if (input.confirm !== true) throw new Error('skipping a block needs confirm: true');
        await this.skipBlock(Number(input.k));
        return;
      case 'skip-guide-off':
        this.skipGuideOffUpFront(input.on === true);
        return;
      case 'export-now':
        await this.requestExport(null);
        return;
      case 'probe-start':
        await this.startProbe(input.kind);
        return;
      case 'probe-skip':
        await this.skipProbeStep();
        return;
      case 'probe-stop':
        await this.stopProbe('stopped by the operator');
        return;
      case 'run-gate':
        this.runGate();
        return;
      case 'dismiss':
        this.alerts = this.alerts.filter((alert) => alert.id !== input.id || alert.level === 'stop');
        return;
      case 'finish':
        await this.finish();
        return;
      case 'withdraw':
        if (input.confirm !== true) throw new Error('withdrawal needs confirm: true');
        await this.withdraw();
        return;
      case 'bench-delete':
        await this.deleteBenchExports();
        return;
      default:
        throw new Error(`unknown action ${type}`);
    }
  }

  enterStep(step) {
    this.step = step;
    const now = Date.now();
    if (step === 'consent') this.times.consentStart ??= now;
    if (step === 'trackpad') this.times.trackpadStep ??= now;
    if (step === 'debrief') this.times.debriefStart ??= now;
    if (step === 'review') {
      this.times.debriefEnd ??= now;
      this.times.reviewStart ??= now;
    }
    this.scheduleSave();
  }

  // --- the block plan, with skips -------------------------------------------------------

  /** The blocks that will run: every block not skipped. */
  runBlocks() {
    return this.blocks.filter((block) => block.status !== 'skipped');
  }

  /** The next block after block k that will run, or null. */
  nextRunnable(k) {
    return this.blocks.find((block) => block.k > k && block.status !== 'skipped') ?? null;
  }

  /** No block after this one will run. */
  isLastToRun(block) {
    return this.nextRunnable(block.k) === null;
  }

  /**
   * The testbed's own number for a block. It counts only the blocks it
   * completed, so after a skip its "block n of 4" runs behind the console's k.
   */
  ordinalOf(block) {
    return 1 + this.blocks.filter((other) => other.k < block.k && other.status === 'done').length;
  }

  /** The block the testbed's RTLX count n belongs to: the n-th block that ran. */
  blockByOrdinal(n) {
    return this.runBlocks()[n - 1] ?? null;
  }

  /** Every non-probe press, numbered by the console's block (each condition runs once). */
  trialPresses() {
    return this.presses
      .filter((press) => !press.tag)
      .map((press) => {
        if (!Number.isInteger(press.block)) return press;
        const block = this.blocks.find((candidate) => candidate.condition === press.condition);
        return block ? { ...press, block: block.k } : press;
      });
  }

  /**
   * Skip one guide-off block (student's ruling, 2026-11-24): before it starts,
   * after its practice, or after it ended early. It runs nothing more.
   * @param {number} k 1–4
   */
  async skipBlock(k) {
    if (this.mode !== 'pilot') throw new Error('only a pilot session skips blocks');
    const block = this.blocks[k - 1];
    if (!block) throw new Error(`no block ${k}`);
    if (!canSkipCondition(block.condition)) throw new Error(`block ${k} is guide on (${block.condition}); only guide-off blocks can be skipped`);
    if (block.status === 'skipped') return;
    if (k < this.current) throw new Error(`block ${k} is already behind you`);
    if (k === this.current) {
      if (this.snapshot?.block?.block !== null && this.snapshot?.block?.block !== undefined) {
        throw new Error('a block is running on the testbed; let it end (practice is only 4 trials), then skip');
      }
      if (this.snapshot?.questionnaireOpen) throw new Error('the rating questions are open on the testbed');
      if (!SKIPPABLE.includes(block.status)) throw new Error(`block ${k} cannot be skipped now (${block.status})`);
    } else if (block.status !== 'ready') {
      throw new Error(`block ${k} has already started`);
    }
    block.skippedAfter = block.status;
    block.status = 'skipped';
    block.skippedAt = Date.now();
    this.say(`skipped      block ${k} (${block.condition}, guide off)${block.skippedAfter === 'ready' ? '' : ` after ${block.skippedAfter}`}`);
    const current = this.blocks[this.current - 1];
    if (current.status === 'skipped') {
      const next = this.nextRunnable(this.current);
      if (next) this.current = next.k;
    }
    await this.closeBlocksIfOver();
    this.scheduleSave();
  }

  /**
   * Skip (or un-skip) both guide-off blocks before any block has started —
   * the up-front choice on the consent screen.
   * @param {boolean} on
   */
  skipGuideOffUpFront(on) {
    if (this.mode !== 'pilot') throw new Error('only a pilot session skips blocks');
    if (this.blocks.some((block) => block.practiceAt !== null || block.loggedAt !== null)) {
      throw new Error('a block has already started; skip the remaining guide-off blocks one at a time');
    }
    for (const block of this.blocks) {
      if (!canSkipCondition(block.condition)) continue;
      if (on && block.status === 'ready') {
        block.status = 'skipped';
        block.skippedAfter = 'ready';
        block.skippedAt = Date.now();
      } else if (!on && block.status === 'skipped') {
        block.status = 'ready';
        block.skippedAfter = null;
        block.skippedAt = null;
      }
    }
    this.current = this.blocks.find((block) => block.status !== 'skipped')?.k ?? 1;
    this.scheduleSave();
  }

  /**
   * When every block that will run is done, the session part is over. With a
   * skip there is no SUS, so the latest export is the session's last record.
   */
  async closeBlocksIfOver() {
    const left = this.runBlocks().filter((block) => block.status !== 'done');
    if (left.length > 0 || this.runBlocks().length === COMPLETE_SESSION.blocks) return;
    const latest = this.lastExport;
    if (latest && this.trialCount() > (latest.parsed.trials ?? []).length) {
      // Trials ran after the last export (the skipped block's practice): export
      // once more, so the session's last file holds every record.
      await this.requestExport(null);
      for (let wait = 0; wait < 60 && this.lastExport === latest; wait += 1) await delay(250);
      if (this.lastExport === latest) {
        this.note('warn', 'skip-export', 'The export after the skip has not landed. Press Export session JSON in the panel.');
      }
    }
    if (!this.final && this.lastExport) this.analyseFinal(this.lastExport.parsed, this.lastExport.entry);
    if (this.final && this.step === 'block' && !this.snapshot?.questionnaireOpen) {
      this.enterStep('final');
      await this.activate('console');
    }
  }

  // --- the page ----------------------------------------------------------------------

  async evaluate(expression, options = {}) {
    if (this.contextId === null) throw new Error('the testbed page is not ready');
    const answer = await this.cdp.send(
      'Runtime.evaluate',
      { expression, contextId: this.contextId, returnByValue: true, awaitPromise: false, ...options },
      this.session,
      10000,
    );
    if (answer.exceptionDetails) {
      const detail = answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text;
      throw new Error(String(detail).split('\n')[0]);
    }
    return answer.result?.value;
  }

  act(name, ...args) {
    return this.evaluate(`__prismPilot.act(${JSON.stringify(name)}, ${JSON.stringify(args)})`, { userGesture: true });
  }

  async activate(which) {
    const targetId = which === 'testbed' ? this.testbedTarget : this.consoleTarget;
    if (!targetId) return;
    await this.cdp.send('Target.activateTarget', { targetId }).catch(() => {});
  }

  onCdpEvent(message) {
    const { method, params = {}, sessionId } = message;
    if (method === 'Target.targetCreated') {
      const info = params.targetInfo;
      if (info?.type === 'page' && info.targetId !== this.testbedTarget && info.targetId !== this.consoleTarget) {
        if (this.consoleOrigin && String(info.url).startsWith(this.consoleOrigin)) return;
        if (info.url === '' || info.url === 'about:blank') {
          // Created blank and navigated a moment later; judged on its URL then.
          this.pendingTabs ??= new Set();
          this.pendingTabs.add(info.targetId);
          return;
        }
        this.flagTab(info);
      }
      return;
    }
    if (method === 'Target.targetInfoChanged') {
      const info = params.targetInfo;
      if (info?.targetId === this.testbedTarget || info?.targetId === this.consoleTarget) {
        this.pendingTabs?.delete(info.targetId);
        return;
      }
      if (this.pendingTabs?.has(info?.targetId) && info.url && info.url !== 'about:blank') {
        this.pendingTabs.delete(info.targetId);
        if (!String(info.url).startsWith(this.consoleOrigin)) this.flagTab(info);
      }
      return;
    }
    if (method === 'Target.targetDestroyed') {
      if (params.targetId === this.testbedTarget && !this.finishing) {
        this.testbedGone = true;
        this.note('stop', 'testbed-closed', 'The testbed tab closed. Guide §12: stop. Anything not exported is gone.');
      }
      if (params.targetId === this.consoleTarget && !this.finishing) {
        this.consoleTarget = null;
        setTimeout(() => {
          if (this.finishing || this.cdp.closed) return;
          this.cdp
            .send('Target.createTarget', { url: this.consoleUrl })
            .then((created) => {
              this.consoleTarget = created.targetId;
            })
            .catch(() => {});
        }, 600);
      }
      return;
    }
    if (method === 'Browser.downloadWillBegin') {
      this.downloads.set(params.guid, { suggested: params.suggestedFilename, url: params.url, at: Date.now() });
      return;
    }
    if (method === 'Browser.downloadProgress') {
      if (params.state === 'completed') this.onDownloadDone(params.guid).catch((error) => this.note('warn', `dl-${params.guid}`, `export could not be filed: ${error.message}`));
      else if (params.state === 'canceled') this.note('warn', `dl-${params.guid}`, 'A download was cancelled. Press Export session JSON again.');
      return;
    }
    if (sessionId !== this.session) return;
    if (method === 'Runtime.executionContextCreated') {
      if (params.context?.name === WORLD_NAME) this.contextId = params.context.id;
      return;
    }
    if (method === 'Runtime.executionContextDestroyed') {
      if (params.executionContextId === this.contextId) this.contextId = null;
      return;
    }
    if (method === 'Runtime.executionContextsCleared') {
      this.contextId = null;
      return;
    }
    if (method === 'Page.frameNavigated') {
      if (!params.frame?.parentId && String(params.frame?.url).startsWith(TESTBED_ORIGIN)) {
        this.navigations += 1;
        if (this.navigations > 1 && this.times.consentDone) {
          this.note('stop', 'reload', 'The testbed page reloaded. Everything not yet exported is gone. Guide §12: stop.');
        }
      }
      return;
    }
    if (method === 'Runtime.consoleAPICalled') {
      if (params.type === 'error' || params.type === 'assert') {
        const text = (params.args ?? []).map((arg) => arg.value ?? arg.description ?? '').join(' ').slice(0, 300);
        this.consoleError(`console.${params.type}: ${text}`);
      }
      return;
    }
    if (method === 'Runtime.exceptionThrown') {
      const detail = params.exceptionDetails;
      this.consoleError(`uncaught: ${(detail?.exception?.description ?? detail?.text ?? '').split('\n')[0]}`);
      return;
    }
    if (method === 'Log.entryAdded') {
      const entry = params.entry;
      if (entry?.level === 'error' && !/\/favicon\.ico$/.test(entry.url ?? '')) {
        this.consoleError(`${entry.source}: ${String(entry.text).slice(0, 300)}`);
      }
      return;
    }
    if (method === 'Network.requestWillBeSent') {
      const request = {
        id: params.requestId,
        url: params.request?.url,
        method: params.request?.method,
        type: params.type,
        wallTime: Number.isFinite(params.wallTime) ? params.wallTime * 1000 : Date.now(),
        started: params.timestamp,
      };
      this.network.set(`${params.requestId}:${this.network.size}`, request);
      this.lastRequest = request;
      if (isOffMachine(request.url)) {
        this.note('stop', `net-${request.url}`, `A request left the machine: ${request.url}. Guide §12: stop.`);
      }
      return;
    }
    if (method === 'Network.responseReceived') {
      const request = [...this.network.values()].reverse().find((entry) => entry.id === params.requestId);
      if (request) {
        request.status = params.response?.status;
        request.statusText = params.response?.statusText;
        request.mimeType = params.response?.mimeType;
        request.remoteIP = params.response?.remoteIPAddress;
        request.protocol = params.response?.protocol;
      }
      return;
    }
    if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
      const request = [...this.network.values()].reverse().find((entry) => entry.id === params.requestId);
      if (request) {
        request.duration = Number.isFinite(request.started) ? Math.round((params.timestamp - request.started) * 1000) : null;
        if (method === 'Network.loadingFinished') request.size = params.encodedDataLength;
        else request.failed = params.errorText;
      }
    }
  }

  flagTab(info) {
    this.unexpectedTabs.push({ url: info.url, at: Date.now() });
    this.note('stop', `tab-${info.targetId}`, `A real tab opened (${info.url || 'blank'}). Guide §12: stop.`);
  }

  consoleError(text) {
    this.consoleErrors.push({ at: Date.now(), text });
    this.note('stop', `console-${this.consoleErrors.length}`, `Console error on the testbed: ${text}. Guide §12: stop.`);
  }

  note(level, id, text) {
    if (this.alerts.some((alert) => alert.id === id)) return;
    this.alerts.push({ id, level, text, at: Date.now() });
    if (level === 'stop') this.say(`STOP — ${text}`);
    this.scheduleSave();
  }

  // --- exports -------------------------------------------------------------------------

  questionnaireCount() {
    const match = /(\d+) questionnaire record/.exec(this.snapshot?.exportCounts ?? '');
    return match ? Number(match[1]) : 0;
  }

  /** The trial records the testbed would export now ("60 trials · 2 questionnaire records …"). */
  trialCount() {
    const match = /(\d+) trials?\b/.exec(this.snapshot?.exportCounts ?? '');
    return match ? Number(match[1]) : 0;
  }

  /** A file the console has recorded was renamed: follow it everywhere. */
  renameReferences(from, to) {
    for (const entry of this.exports) if (entry.file === from) entry.file = to;
    for (const block of this.blocks) if (block.exportFile === from) block.exportFile = to;
    if (this.lastExport?.entry.file === from) this.lastExport.entry.file = to;
    if (this.final?.file === from) {
      this.final.file = to;
      this.final.countLines = formatGuideCounts(to, this.final.counts);
    }
  }

  async requestExport(count) {
    this.requestedExport = { count, at: Date.now() };
    try {
      await this.act('click', 'export-button');
    } catch (error) {
      this.note('warn', `export-${count}`, `Could not press Export session JSON (${error.message}). Press it in the panel.`);
      return;
    }
    const asked = this.requestedExport;
    setTimeout(() => {
      if (this.requestedExport === asked && !this.exportedQuestionnaires.has(count ?? -1) && count !== null) {
        this.note('warn', `export-late-${count}`, 'The export has not landed after 10 s. Press Export session JSON in the panel.');
      }
    }, 10000);
  }

  async onDownloadDone(guid) {
    const info = this.downloads.get(guid) ?? { suggested: '' };
    const from = join(this.dataDir, guid);
    if (!/^P-\d{2}_.*\.json$/.test(info.suggested ?? '')) {
      this.unexpectedDownloads.push({ suggested: info.suggested, url: info.url, at: Date.now() });
      const safe = String(info.suggested || 'file').replace(/[^\w.-]+/g, '_').slice(0, 80);
      await rename(from, join(this.dataDir, `unexpected-download_${guid.slice(0, 8)}_${safe}`)).catch(() => {});
      this.note('stop', `download-${guid}`, `A real file downloaded (${info.suggested}). Guide §12: stop.`);
      return;
    }
    const text = await readFile(from, 'utf8');
    const facts = readExportFacts(text);
    if (!facts.ok) {
      this.note('stop', `bad-export-${guid}`, `An export does not parse: ${facts.reason}`);
      return;
    }
    const base = exportBaseName(facts) ?? `${this.tag}_unnamed`;
    const names = new Set((await listFiles(this.dataDir)).map((entry) => entry.name.toLowerCase()));
    const target = `${base}.json`;
    if (names.has(target.toLowerCase())) {
      // The launcher's rule (planRenames): the newest export of a name takes the
      // plain name and older ones step down to _dup1, _dup2 … — so its rename at
      // wrap-up finds them in place and the record's file names stay true.
      let top = 1;
      while (names.has(`${base}_dup${top}.json`.toLowerCase())) top += 1;
      for (let i = top; i >= 1; i -= 1) {
        const older = i === 1 ? target : `${base}_dup${i - 1}.json`;
        const moved = `${base}_dup${i}.json`;
        await rename(join(this.dataDir, older), join(this.dataDir, moved));
        this.renameReferences(older, moved);
      }
    }
    await rename(from, join(this.dataDir, target));
    this.downloads.delete(guid);
    const parsed = parseSessionExport(text.replace(/^﻿/, ''));
    const entry = { file: target, at: Date.now(), rtlx: facts.rtlx, sus: facts.sus };
    this.exports.push(entry);
    this.exportedQuestionnaires.add(facts.rtlx + facts.sus);
    this.say(`saved        ${target}`);
    this.analyseExport(parsed, entry);
    this.scheduleSave();
  }

  analyseExport(parsed, entry) {
    const logged = splitBlocks(parsed.trials).filter((block) => block.phase === 'test');
    if (this.mode === 'bench') {
      this.benchExport = { file: entry.file, ok: true };
      return;
    }
    if (entry.sus > 0) {
      this.analyseFinal(parsed, entry);
      return;
    }
    this.lastExport = { parsed, entry };
    // The RTLX count is the testbed's block number, which skips skipped blocks.
    const block = this.blockByOrdinal(entry.rtlx);
    if (!block) return;
    const k = block.k;
    block.exportFile = entry.file;
    block.savedAt = entry.at;
    block.completeness = completeness(parsed, entry.file);
    const latest = logged[logged.length - 1];
    if (latest) block.findings = blockFindings(latest);
    if (latest && latest.condition !== block.condition) {
      this.note('stop', `order-${k}`, `Block ${k} ran in condition ${latest.condition}; the block order says ${block.condition}.`);
    }
    for (const problem of block.completeness.problems) this.note('stop', `audit-${k}-${problem}`, `Block ${k} export: ${problem}`);
    for (const defect of block.findings?.defects ?? []) this.note('stop', `defect-${k}-${defect}`, `Block ${k}: ${defect}`);
    for (const warning of block.findings?.warnings ?? []) this.note('warn', `warn-${k}-${warning}`, `Block ${k}: ${warning}`);
    block.shape = blockShape(parsed.trials, block.condition);
    for (const deviation of block.shape) this.note('warn', `shape-${k}-${deviation}`, `Block ${k}: ${deviation}. Note it under Review → anything you had to intervene in.`);
    // With a block skipped there is no SUS: the last block's export is the final one.
    const skipped = this.blocks.length - this.runBlocks().length;
    if (skipped > 0 && this.isLastToRun(block)) this.analyseFinal(parsed, entry);
  }

  /**
   * §8.1 and §8.2 on the session's last export: the `_final` file after the SUS,
   * or, when a block was skipped, the last block's export (held to the blocks
   * that ran).
   */
  analyseFinal(parsed, entry) {
    const skipped = this.blocks.filter((block) => block.status === 'skipped');
    const ran = this.runBlocks().length;
    const options = { final: true };
    if (skipped.length > 0) {
      const gone = new Set(skipped.map((block) => block.condition));
      const extraTrials = (parsed.trials ?? []).filter((trial) => gone.has(trial.condition)).length;
      options.expected = expectedSession({ ran, extraTrials });
    }
    const check = completeness(parsed, entry.file, options);
    const counts = guideCounts(parsed);
    const runs = splitBlocks(parsed.trials).filter((run) => run.phase === 'test');
    const findings = runs.map((run) => blockFindings(run));
    const protocol = this.runBlocks().flatMap((block) =>
      blockShape(parsed.trials, block.condition).map((deviation) => ({ k: block.k, text: `Block ${block.k}: ${deviation}` })),
    );
    for (const deviation of protocol) {
      this.note('warn', `shape-${deviation.k}-${deviation.text.replace(/^Block \d+: /, '')}`, `${deviation.text}. Note it under Review → anything you had to intervene in.`);
    }
    this.final = {
      protocol: protocol.map((deviation) => deviation.text),
      file: entry.file,
      completeness: check,
      counts,
      countLines: formatGuideCounts(entry.file, counts),
      findings,
      blocksRun: ran,
      skipped: skipped.map((block) => ({ k: block.k, condition: block.condition })),
      noSus: entry.sus === 0,
    };
    this.times.finalSaved = entry.at;
    for (const problem of check.problems) this.note('stop', `final-${problem}`, `Final export: ${problem}`);
    // Each condition runs once, so a logged run belongs to the block of its condition.
    runs.forEach((run, i) => {
      const block = this.blocks.find((candidate) => candidate.condition === run.condition);
      if (block && block.status !== 'skipped') block.findings = findings[i];
      const label = block ? `Block ${block.k}` : `Logged run ${i + 1}`;
      for (const defect of findings[i].defects) this.note('stop', `defect-${block?.k ?? `r${i}`}-${defect}`, `${label}: ${defect}`);
    });
  }

  // --- the poll -------------------------------------------------------------------------

  async tick() {
    if (this.ticking || this.cdp?.closed || this.contextId === null) return;
    this.ticking = true;
    try {
      const out = await this.evaluate('__prismPilot.drain()');
      if (!out) return;
      this.snapshot = out.snapshot;
      // A tab in the background reports no outer size; take the first full reading.
      if ((!this.firstViewport || this.firstViewport.outerWidth === 0) && out.snapshot.ready && out.snapshot.viewport.outerWidth > 0) {
        this.firstViewport = out.snapshot.viewport;
        const { innerWidth, innerHeight } = out.snapshot.viewport;
        if (innerWidth < 1280 || innerHeight < 640) {
          this.note('warn', 'window', `The testbed window is ${innerWidth} × ${innerHeight}; the guide asks for at least 1280 × 720 (maximised).`);
        }
      }
      this.effects.push(...out.effects);
      for (const press of out.presses) {
        this.presses.push(press);
        await this.onPress(press);
      }
      await this.advance();
    } finally {
      this.ticking = false;
    }
  }

  /** Read the page now (after an action), waiting out a read already in flight. */
  async refresh() {
    for (let wait = 0; wait < 40 && this.ticking; wait += 1) await delay(25);
    await this.tick();
  }

  async advance() {
    const s = this.snapshot;
    if (!s?.ready) return;
    if (s.consentGateHidden === true && !this.times.consentDone) {
      this.times.consentDone = Date.now();
      await this.act('setParticipant', this.index);
      if (this.mode === 'bench') {
        await this.act('setOrdering', BENCH_ORDERING);
        await this.act('selectCondition', 'D');
      }
      this.identityPending = true;
      this.scheduleSave();
      return;
    }
    if (this.identityPending) {
      this.identityPending = false;
      this.identity = { participantId: s.participantId, orderingIndex: Number(s.orderingIndex), blockOrder: s.blockOrder };
      if (s.participantId !== this.tag) {
        this.note('stop', 'identity', `The panel shows participant ${s.participantId || 'nothing'}, not ${this.tag}.`);
      }
      if (Number(s.orderingIndex) !== this.plan.orderingIndex) {
        this.note('stop', 'ordering', `The ordering index shows ${s.orderingIndex}, not ${this.plan.orderingIndex}.`);
      }
      if (this.mode === 'bench') {
        this.enterStep('bench');
        await this.startProbe('bench');
      } else if (this.step === 'consent') {
        // No script and no demonstration (student's ruling, 2026-11-24): block 1 is next.
        this.enterStep('block');
        await this.activate('console');
      }
      return;
    }

    // Export after every stored rating set (guide §5 step 8) and after the final questionnaire.
    // A stored set is exported while its "saved" screen shows, or — if the
    // piloter moved on before the next read — once the questionnaire has closed.
    const stored = this.questionnaireCount();
    if (
      (s.questionnaireStored || !s.questionnaireOpen) &&
      stored > 0 &&
      !this.exportedQuestionnaires.has(stored) &&
      this.requestedExport?.count !== stored
    ) {
      await this.requestExport(stored);
    }
    if (this.mode === 'pilot' && this.times.consentDone) await this.trackBlock();
  }

  async trackBlock() {
    const s = this.snapshot;
    let block = this.blocks[this.current - 1];
    const running = s.block;
    if (running.block !== null && (block.status === 'done' || block.status === 'skipped')) {
      // The operator started the next block from the testbed's panel.
      const next = this.nextRunnable(block.k);
      if (next && running.block === this.ordinalOf(next)) {
        this.current = next.k;
        block = next;
      }
    }
    if (block.status === 'skipped') return;
    const ordinal = this.ordinalOf(block);
    const last = this.isLastToRun(block);
    const now = Date.now();
    const fix = 'Note it under Review → anything you had to intervene in.';
    if (running.block === ordinal && running.phase === 'practice') {
      block.practiceAt ??= now;
      if (block.status !== 'practice') {
        block.practiceRuns = (block.practiceRuns ?? 0) + 1;
        if (block.practiceRuns > 1) {
          this.note('warn', `practice-again-${block.k}-${block.practiceRuns}`, `Block ${block.k}: practice is running again. Guide §5.5: practice ends after 4 trials, however it went. ${fix}`);
        }
      }
      if (running.condition !== block.condition) {
        this.note('warn', `practice-cond-${block.k}`, `Block ${block.k}'s practice is running in condition ${running.condition}; the block is ${block.condition}. ${fix}`);
      }
      block.status = 'practice';
    } else if (running.block === ordinal && running.phase === 'test') {
      block.loggedAt ??= now;
      if (block.status !== 'logged') {
        block.loggedRuns = (block.loggedRuns ?? 0) + 1;
        if (!block.practiceAt) {
          this.note('warn', `no-practice-${block.k}`, `Block ${block.k}'s logged trials started with no practice. Guide §5 step 6: the 4 practice trials come first. ${fix}`);
        }
      }
      block.status = 'logged';
      if (running.condition !== block.condition) {
        this.note('stop', `cond-${block.k}`, `Block ${block.k} is running in condition ${running.condition}; the block order says ${block.condition}.`);
      }
    } else if (running.block === null) {
      if (block.status === 'practice') block.status = 'practice-done';
      if (block.status === 'logged') {
        block.loggedEndAt = now;
        if (s.questionnaireOpen) block.status = 'ratings';
        else {
          block.status = 'ended-early';
          this.note('warn', `early-${block.k}-${block.loggedRuns}`, `Block ${block.k} ended before its last trial. Re-run it from its first trial (guide §9.2): press Start logged block (24).`);
        }
      }
    }
    if (block.status === 'ratings' && (s.questionnaireStored || this.questionnaireCount() >= ordinal)) block.ratingsAt ??= now;
    if (last && this.final && block.status !== 'done' && block.status !== 'ready') {
      block.status = 'done';
      block.ratingsAt ??= now;
      block.doneAt = now;
    }
    const watching = this.step === 'block';
    // After the fourth block's ratings the SUS follows at once, so that block is
    // done while a questionnaire is still open; any other block waits for it to close.
    const susFollows = last && this.runBlocks().length === COMPLETE_SESSION.blocks;
    if (block.status === 'ratings' && block.exportFile) {
      if (susFollows) {
        block.status = 'done';
        block.doneAt = now;
      } else if (!s.questionnaireOpen) {
        block.status = 'done';
        block.doneAt = now;
        if (watching && !last) await this.activate('console');
      }
    }
    if (watching && last && block.status === 'done' && !s.questionnaireOpen) {
      if (this.final) {
        this.enterStep('final');
        await this.activate('console');
      } else {
        // The blocks after this one were skipped after its export landed.
        await this.closeBlocksIfOver();
      }
    }
    if (block.status !== this.lastBlockStatus) {
      this.lastBlockStatus = block.status;
      this.scheduleSave();
    }
    await this.syncCondition();
  }

  /**
   * Between blocks, keep the testbed's selected condition on the block that
   * runs next. The testbed picks its own next condition from the block order by
   * how many blocks it completed, which is wrong after a skip, so a block
   * started from its panel would otherwise run in the wrong condition.
   */
  async syncCondition() {
    const s = this.snapshot;
    if (this.step !== 'block' || s?.block?.block !== null || s?.questionnaireOpen) return;
    const current = this.blocks[this.current - 1];
    const upcoming =
      current.status === 'ready'
        ? current
        : current.status === 'done' || current.status === 'skipped'
          ? this.nextRunnable(current.k)
          : null;
    if (!upcoming || upcoming.status !== 'ready' || s.condition === upcoming.condition) return;
    await this.act('selectCondition', upcoming.condition).catch(() => {});
  }

  async startPractice() {
    const s = this.snapshot;
    if (!s) throw new Error('the testbed is not ready');
    if (s.block.block !== null) throw new Error('a block is already running');
    const block = this.blocks[this.current - 1];
    if (block.status === 'done') throw new Error(`block ${block.k} is finished — press Next block first`);
    if (block.status === 'skipped') throw new Error(`block ${block.k} was skipped`);
    if (block.status !== 'ready') {
      throw new Error(`block ${block.k} has had its practice — guide §5.5: practice ends after 4 trials, however it went. Next is Start logged block (24).`);
    }
    if (s.condition !== block.condition) await this.act('selectCondition', block.condition);
    await this.act('setPractice', 4);
    await this.act('click', 'start-practice');
    block.practiceRequestedAt = Date.now();
    await this.expectRunning('practice');
    await this.activate('testbed');
  }

  /** After a start click, wait for the testbed to report the block, or say why not. */
  async expectRunning(phase) {
    const marker = phase === 'practice' ? '· practice ·' : '· logged ·';
    for (let wait = 0; wait < 12; wait += 1) {
      await delay(150);
      const line = await this.evaluate('document.getElementById("status-block")?.textContent ?? ""').catch(() => '');
      if (String(line).includes(marker)) {
        await this.refresh();
        return;
      }
    }
    const message = await this.evaluate('document.getElementById("panel-message")?.textContent ?? ""').catch(() => '');
    throw new Error(`the testbed did not start the block${message ? `: ${String(message).trim()}` : ''}`);
  }

  async startLogged() {
    const s = this.snapshot;
    if (!s) throw new Error('the testbed is not ready');
    if (s.block.block !== null) throw new Error('a block is already running');
    const block = this.blocks[this.current - 1];
    if (block.status === 'done') throw new Error(`block ${block.k} is finished — press Next block first`);
    if (block.status === 'skipped') throw new Error(`block ${block.k} was skipped`);
    if (block.status === 'ready') throw new Error(`run block ${block.k}'s 4 practice trials first: Start practice (4)`);
    if (!['practice-done', 'ended-early'].includes(block.status)) throw new Error(`block ${block.k}'s logged trials have already run`);
    if (s.condition !== block.condition) await this.act('selectCondition', block.condition);
    await this.act('click', 'start-block');
    await this.expectRunning('test');
    await this.activate('testbed');
  }

  // --- probes --------------------------------------------------------------------------

  probeSteps(kind) {
    if (kind === 'trackpad') {
      return TRACKPAD_PROBE.map((plan, i) => ({
        id: `t${i + 1}`,
        kind: 'stroke',
        command: plan.command,
        condition: 'D',
        text: this.content.trackpadStrokes[i],
        card: {
          kicker: `Trackpad · stroke ${i + 1} of ${TRACKPAD_PROBE.length}`,
          main: this.content.trackpadStrokes[i].replace(/^./, (c) => c.toUpperCase()),
        },
        attempts: [],
      }));
    }
    if (kind === 'twotoken') {
      return [
        {
          id: 'hold',
          kind: 'hold',
          condition: 'D',
          text: this.content.twoTokenSteps[0],
          card: { kicker: 'With the guide · 1 of 4', main: 'Press on body text and **hold still without moving**. Say what you see.', sub: 'Then let go. If the browser menu opens, press Esc.' },
          attempts: [],
        },
        {
          id: 'close',
          kind: 'stroke',
          command: 'close-tab',
          condition: 'D',
          text: this.content.twoTokenSteps[1],
          card: { kicker: 'With the guide · 2 of 4', main: '"Using what\'s on screen, run **Close tab**."' },
          attempts: [],
        },
        {
          id: 'new',
          kind: 'stroke',
          command: 'new-tab',
          condition: 'D',
          text: this.content.twoTokenSteps[2],
          card: { kicker: 'With the guide · 3 of 4', main: '"Using what\'s on screen, run **New tab**."' },
          attempts: [],
        },
        {
          id: 'memory',
          kind: 'stroke',
          command: 'close-tab',
          condition: 'C',
          text: this.content.twoTokenSteps[3],
          card: { kicker: 'Guide off · 4 of 4', main: '"Run **Close tab** again — from memory."' },
          attempts: [],
        },
      ];
    }
    if (kind === 'bench') {
      return [
        {
          id: 'guide',
          kind: 'bench-guide',
          condition: 'D',
          text: 'Condition D: press on body text, about 60 px down, hold still → the guide blooms at the press point with two plates; move right → Scroll to bottom goes, Close tab reads release now; release → SIMULATED Close tab, the tab stays.',
          card: {
            kicker: 'Bench check · 1 of 3 · condition D',
            main: 'Right-press on body text, move about **60 px down**, then **hold still** until the guide appears.',
            sub: 'Still holding, move **right** about 60 px. Then release.',
          },
          attempts: [],
        },
        {
          id: 'quiet-c',
          kind: 'bench-quiet',
          condition: 'C',
          text: 'Condition C: press, about 60 px down, hold still 10 s → nothing drawn; release → Scroll to bottom.',
          card: { kicker: 'Bench check · 2 of 3 · condition C', main: 'Right-press, move about **60 px down**, then hold completely still for **10 seconds**. Then release.', sub: 'Nothing may be drawn.' },
          attempts: [],
        },
        {
          id: 'quiet-a',
          kind: 'bench-quiet',
          condition: 'A',
          text: 'Condition A: the same → nothing drawn.',
          card: { kicker: 'Bench check · 3 of 3 · condition A', main: 'Again: right-press, about **60 px down**, hold completely still for **10 seconds**, release.', sub: 'Nothing may be drawn.' },
          attempts: [],
        },
      ];
    }
    throw new Error(`unknown probe ${kind}`);
  }

  async startProbe(kind) {
    const s = this.snapshot;
    if (!s) throw new Error('the testbed is not ready');
    if (s.block.block !== null) throw new Error('a block is running — probes run with no block running');
    if (s.questionnaireOpen) throw new Error('a questionnaire is open on the testbed');
    if (this.probe) await this.stopProbe('restarted');
    this.probe = { kind, steps: this.probeSteps(kind), i: 0, startedAt: Date.now() };
    this.times[`${kind}Start`] = this.probe.startedAt;
    if (kind !== 'bench') this.enterStep(kind);
    await this.enterProbeStep();
    await this.activate('testbed');
  }

  async enterProbeStep(sub = null) {
    const probe = this.probe;
    const step = probe.steps[probe.i];
    await this.act('selectCondition', step.condition);
    await this.act('setTag', `${probe.kind}:${step.id}`);
    await this.act('hud', { ...step.card, sub: sub ?? step.card.sub ?? null, tone: sub ? 'ok' : 'info' });
  }

  async onPress(press) {
    const probe = this.probe;
    if (!probe || !press.tag) return;
    const step = probe.steps[probe.i];
    if (press.tag !== `${probe.kind}:${step.id}`) return;
    step.attempts.push(press);
    const n = step.attempts.length;
    let outcome = null;
    let retry = null;

    if (step.kind === 'stroke') {
      if (pressRan(press, step.command)) outcome = 'hit';
      else if (n >= PROBE_ATTEMPTS) outcome = 'miss';
      else retry = `Once more — attempt ${n + 1} of ${PROBE_ATTEMPTS}.`;
    } else if (step.kind === 'hold') {
      if (press.guideFrames.length > 0) outcome = 'hit';
      else if (n >= PROBE_ATTEMPTS) outcome = 'miss';
      else retry = 'Hold still a little longer before letting go.';
    } else if (step.kind === 'bench-guide') {
      const checks = benchGuideChecks(press, this.testbedGone);
      step.checks = checks;
      const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
      if (failed.length === 0) outcome = 'hit';
      else if (n >= PROBE_ATTEMPTS) outcome = 'miss';
      else retry = `Not yet: ${failed.join(', ')}. Try again (attempt ${n + 1} of ${PROBE_ATTEMPTS}).`;
    } else if (step.kind === 'bench-quiet') {
      const drawn = press.guideFrames.length > 0;
      const long = press.durationMs >= 9500;
      const moved = classifyTravel(press.travel) === 'gesture';
      step.checks = { 'nothing drawn': !drawn, 'held 10 s': long, 'moved past 34 px': moved };
      if (drawn) outcome = 'miss';
      else if (long && moved) outcome = 'hit';
      else if (n >= PROBE_ATTEMPTS) outcome = 'miss';
      else retry = !long ? 'Hold still for the full 10 seconds before releasing.' : 'Move a little further down before holding still.';
    }

    if (retry !== null) {
      await this.act('hud', { ...step.card, sub: retry, tone: 'warn' });
      return;
    }
    step.result = this.scoreStep(step, outcome);
    this.scheduleSave();
    await this.nextProbeStep();
  }

  scoreStep(step, outcome) {
    const hitPress = outcome === 'hit' ? step.attempts[step.attempts.length - 1] : null;
    if (step.kind === 'stroke') {
      const verdict = probeVerdict(step.attempts, step.command);
      const press = hitPress ?? step.attempts[step.attempts.length - 1] ?? null;
      return {
        ...verdict,
        pausedAfterFirst: press ? pausedAfterFirstDirection(press) : false,
        sawReleaseNow: press ? sawReleaseNow(press, step.command) : false,
        guideShown: press ? press.guideFrames.length > 0 : false,
      };
    }
    if (step.kind === 'hold') {
      const press = hitPress;
      const plates = press ? [...new Set((press.guideFrames[0]?.entries ?? []).map((entry) => entry.command))].sort() : [];
      const expected = [...PAGE_PLATES].sort();
      return {
        result: press ? 'first' : 'never',
        attempts: step.attempts.length,
        plates,
        sixPlates: plates.length === expected.length && plates.every((id, i) => id === expected[i]),
      };
    }
    return { result: outcome === 'hit' ? 'pass' : 'fail', attempts: step.attempts.length, checks: step.checks ?? {} };
  }

  async nextProbeStep() {
    const probe = this.probe;
    probe.i += 1;
    if (probe.i < probe.steps.length) {
      // The next step is live at once (condition and tag), so a quick press counts for it.
      const at = probe.i;
      await this.enterProbeStep('Thanks — this is the next one.');
      setTimeout(() => {
        if (this.probe === probe && probe.i === at) this.enterProbeStep().catch(() => {});
      }, 1400);
      return;
    }
    await this.act('hud', { kicker: 'Done', main: 'That\'s all for this part — thank you.', tone: 'ok' });
    await delay(1300);
    await this.endProbe();
  }

  async skipProbeStep() {
    const probe = this.probe;
    if (!probe) throw new Error('no probe is running');
    const step = probe.steps[probe.i];
    step.result = { ...this.scoreStep(step, 'miss'), skipped: true };
    await this.nextProbeStep();
  }

  async endProbe() {
    const probe = this.probe;
    if (!probe) return;
    this.probe = null;
    await this.act('hud', null).catch(() => {});
    await this.act('setTag', null).catch(() => {});
    const results = probe.steps.map((step) => ({ id: step.id, text: step.text, command: step.command ?? null, condition: step.condition, ...step.result }));
    this.probeResults[probe.kind] = { at: Date.now(), steps: results };
    this.times[`${probe.kind}End`] = Date.now();
    if (probe.kind === 'bench') await this.finishBench();
    this.scheduleSave();
    await this.activate('console');
  }

  async stopProbe(reason) {
    const probe = this.probe;
    if (!probe) return;
    this.probe = null;
    await this.act('hud', null).catch(() => {});
    await this.act('setTag', null).catch(() => {});
    this.probeResults[probe.kind] = {
      at: Date.now(),
      stopped: reason,
      steps: probe.steps.map((step) => ({ id: step.id, text: step.text, ...(step.result ?? { result: 'not run' }) })),
    };
    await this.activate('console');
  }

  // --- bench ---------------------------------------------------------------------------

  async finishBench() {
    await this.requestExport(null);
    for (let wait = 0; wait < 40 && !this.benchExport; wait += 1) await delay(250);
    const steps = this.probeResults.bench?.steps ?? [];
    const checks = [
      ...steps.map((step) => ({ name: step.text, ok: step.result === 'pass', detail: step.checks })),
      { name: 'Export session JSON works', ok: Boolean(this.benchExport?.ok), detail: this.benchExport?.file ?? 'no file landed' },
      { name: 'Console: zero errors', ok: this.consoleErrors.length === 0, detail: this.consoleErrors.map((entry) => entry.text) },
      { name: 'No request left the machine', ok: [...this.network.values()].every((request) => !isOffMachine(request.url)), detail: null },
      { name: 'The tab never closed; no real tab or download', ok: !this.testbedGone && this.unexpectedTabs.length === 0 && this.unexpectedDownloads.length === 0, detail: null },
    ];
    this.bench = { at: Date.now(), pass: checks.every((check) => check.ok), checks, browser: this.browserVersion, window: this.firstViewport };
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await writeFile(join(this.dataDir, `bench-check-${stamp}.json`), `${JSON.stringify(this.bench, null, 2)}\n`, 'utf8');
    this.probeResults.bench.summary = this.bench;
    this.enterStep('done');
  }

  async deleteBenchExports() {
    if (this.mode !== 'bench') throw new Error('only the bench check deletes its own export');
    const mine = this.exports.map((entry) => entry.file).filter((name) => name.startsWith(`${participantTag(BENCH_INDEX)}_`));
    for (const name of mine) await unlink(join(this.dataDir, name)).catch(() => {});
    this.benchDeleted = mine;
    this.exports = [];
  }

  // --- the gate -------------------------------------------------------------------------

  runGate() {
    if (this.gate?.running) return;
    this.gate = { running: true, startedAt: Date.now() };
    const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'verify'], {
      cwd: PROJECT_ROOT,
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output = (output + chunk).slice(-20000);
    });
    child.stderr.on('data', (chunk) => {
      output = (output + chunk).slice(-20000);
    });
    child.on('exit', (code) => {
      const pass = Number((/ℹ pass (\d+)/.exec(output) ?? [])[1] ?? NaN);
      const fail = Number((/ℹ fail (\d+)/.exec(output) ?? [])[1] ?? NaN);
      this.gate = { running: false, code, pass, fail, at: Date.now(), ok: code === 0 && fail === 0 };
    });
  }

  // --- the record -----------------------------------------------------------------------

  scheduleSave() {
    if (this.mode === 'bench' || this.withdrawn) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveRecord().catch((error) => this.say(`could not save the record: ${error.message}`));
    }, 1200);
  }

  buildRecord() {
    const trialPresses = this.trialPresses();
    const t = this.times;
    const blockTimes = this.blocks.map((block) => ({
      k: block.k,
      condition: block.condition,
      skipped: block.status === 'skipped',
      started: block.practiceAt,
      finished: block.status === 'skipped' ? block.skippedAt : (block.ratingsAt ?? block.savedAt),
      minutes: minutes(block.practiceAt, block.status === 'skipped' ? block.skippedAt : (block.ratingsAt ?? block.savedAt)),
    }));
    return {
      schema: 'prism-pilot-record',
      version: 2,
      // Student's rulings, 2026-11-24: no setup, no §5.1 script, no demonstration;
      // guide-off blocks may be skipped.
      protocol: { familiarisation: 'none (no script, no demonstration)', skippable: ['A', 'C'] },
      participant: this.tag,
      participantIndex: this.index,
      orderingIndex: this.plan.orderingIndex,
      blockOrder: this.plan.order,
      date: new Date(this.launchedAt).toISOString().slice(0, 10),
      browser: this.browserVersion ?? null,
      os: `${osType()} ${osRelease()}`,
      window: this.firstViewport,
      identityOnScreen: this.identity ?? null,
      times: {
        consent: { started: t.consentShown ?? t.consentStart ?? null, finished: t.consentDone ?? null, minutes: minutes(t.consentShown ?? t.consentStart, t.consentDone) },
        blocks: blockTimes,
        sessionMinutes: minutes(t.consentShown ?? t.consentStart, t.finalSaved),
        probes: { trackpad: minutes(t.trackpadStart, t.trackpadEnd), twotoken: minutes(t.twotokenStart, t.twotokenEnd) },
        debriefMinutes: minutes(t.debriefStart, t.debriefEnd),
        raw: t,
      },
      exports: this.exports.map(({ file, at }) => ({ file, at })),
      final: this.final
        ? {
            file: this.final.file,
            completeness: { ok: this.final.completeness.ok, lines: this.final.completeness.lines, problems: this.final.completeness.problems },
            counts: this.final.counts,
            countLines: this.final.countLines,
            protocol: this.final.protocol ?? [],
            blocksRun: this.final.blocksRun,
            skipped: this.final.skipped,
            noSus: this.final.noSus,
          }
        : null,
      skipped: this.blocks
        .filter((block) => block.status === 'skipped')
        .map((block) => ({ k: block.k, condition: block.condition, after: block.skippedAfter, at: block.skippedAt })),
      blocks: this.blocks.map((block) => ({
        k: block.k,
        condition: block.condition,
        status: block.status,
        skippedAfter: block.skippedAfter,
        practiceRuns: block.practiceRuns ?? 0,
        shape: block.shape ?? null,
        exportFile: block.exportFile,
        loggedRuns: block.loggedRuns ?? 0,
        audit: block.completeness ? { ok: block.completeness.ok, lines: block.completeness.lines, problems: block.completeness.problems } : null,
        findings: block.findings,
      })),
      presses: { overall: tallyPresses(trialPresses), byBlock: tallyByBlock(trialPresses) },
      probes: this.probeResults,
      notes: this.notes,
      health: {
        requests: this.network.size,
        offMachine: [...this.network.values()].filter((request) => isOffMachine(request.url)).map((request) => request.url),
        consoleErrors: this.consoleErrors,
        unexpectedTabs: this.unexpectedTabs,
        unexpectedDownloads: this.unexpectedDownloads,
        testbedClosed: this.testbedGone,
        reloads: Math.max(0, this.navigations - 1),
      },
      alerts: this.alerts,
      complete: Boolean(this.final?.completeness?.ok),
    };
  }

  async saveRecord(options = {}) {
    if (this.mode === 'bench' || this.withdrawn) return null;
    // A run that closes before consent has nothing to keep, and must not take the slot.
    if (!this.times.consentDone) return null;
    const names = recordNames(this.tag);
    const record = this.buildRecord();
    await writeFile(join(this.dataDir, names.json), `${JSON.stringify(record, null, 2)}\n`, 'utf8');
    if (options.final) {
      await writeFile(join(this.dataDir, names.md), renderRecordMarkdown(record, this.content), 'utf8');
      await writeFile(
        join(this.dataDir, names.har),
        `${JSON.stringify(buildHar([...this.network.values()], { version: this.browserVersion, title: 'PRISM testbed', startedAt: this.launchedAt }), null, 1)}\n`,
        'utf8',
      );
      await this.writeSummary();
      this.recordFiles = [names.json, names.md, names.har, 'PILOT-SUMMARY.md'];
    }
    return record;
  }

  async writeSummary() {
    const names = (await readdir(this.dataDir)).filter((name) => /^P-\d{2}\.pilot-record\.json$/.test(name)).sort();
    const records = [];
    for (const name of names) {
      try {
        const record = JSON.parse(await readFile(join(this.dataDir, name), 'utf8'));
        // A run that closed before consent is not a piloter.
        if (!isUnstartedRecord(record)) records.push(record);
      } catch {
        // A half-written record is skipped, not fatal.
      }
    }
    await writeFile(join(this.dataDir, 'PILOT-SUMMARY.md'), renderPilotSummary(records), 'utf8');
  }

  // --- the end ---------------------------------------------------------------------------

  async finish() {
    if (this.finishing) return;
    if (this.probe) await this.stopProbe('finished');
    clearTimeout(this.saveTimer);
    this.times.finishedAt = Date.now();
    if (this.mode === 'pilot') await this.saveRecord({ final: true });
    this.finishing = true;
    this.finished = true;
    setTimeout(() => this.closeBrowser(), 2500);
  }

  async withdraw() {
    this.withdrawn = true;
    this.finishing = true;
    clearTimeout(this.saveTimer);
    if (this.probe) this.probe = null;
    await this.closeBrowser();
    await this.exited;
    const names = (await listFiles(this.dataDir)).map((entry) => entry.name);
    const doomed = [...filesOf(names, this.index), ...[...this.downloads.keys()].filter((guid) => names.includes(guid))];
    this.deleted = [];
    for (const name of doomed) {
      try {
        await unlink(join(this.dataDir, name));
        this.deleted.push(name);
      } catch {
        // Reported below as not deleted.
      }
    }
    if (this.mode === 'pilot') await this.writeSummary().catch(() => {});
  }

  async closeBrowser() {
    this.finishing = true;
    clearInterval(this.pollTimer);
    if (this.child && this.child.exitCode === null && !this.cdp.closed) {
      await this.cdp.send('Browser.close', {}, undefined, 5000).catch(() => {});
    }
    const exited = await Promise.race([this.exited, delay(10000).then(() => 'timeout')]);
    if (exited === 'timeout' && this.child.exitCode === null) this.child.kill();
  }

  /** After Chrome has gone: file the session the way the launcher does, then clean up. */
  async wrapUp() {
    clearInterval(this.pollTimer);
    clearTimeout(this.saveTimer);
    if (this.mode === 'pilot' && !this.withdrawn && !this.finished) {
      // Chrome closed without Finish: keep everything typed so far.
      await this.saveRecord({ final: true }).catch(() => {});
    }
    const report = await finalizeSession({
      phase: this.phase,
      dataRoot: this.dataRoot,
      dataDir: this.dataDir,
      launchedAt: this.launchedAt,
      before: this.before,
      downloadsDir: this.env.USERPROFILE ? win32.join(this.env.USERPROFILE, 'Downloads') : null,
      isSessionFile: (name) => !isConsoleFile(name),
    });
    this.http?.close();
    this.server?.stop();
    if (this.profileDir && isOwnProfileDir(this.profileDir, tmpdir())) {
      await rm(this.profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }).catch(() => {});
    }
    return { phase: this.phase, dataDir: this.dataDir, ...report, profileDir: this.profileDir };
  }

  summaryLines(report) {
    const lines = formatSummary({ ...report, profileDeleted: !existsSync(report.profileDir) });
    // The launcher's smoke reminder is moot once the bench check deleted its own export.
    const out = this.benchDeleted ? lines.filter((line) => !line.includes('Reminder: delete the P-00')) : [...lines];
    if (this.benchDeleted?.length) out.push(`  Bench export deleted: ${this.benchDeleted.join(', ')}`);
    if (this.withdrawn) {
      out.push(`  WITHDRAWN — deleted ${this.deleted?.length ?? 0} file(s) of ${this.tag}: ${(this.deleted ?? []).join(', ') || 'none'}`);
      return out;
    }
    if (this.mode === 'bench') {
      out.push(this.bench ? `  Bench check: ${this.bench.pass ? 'PASS — piloters may start' : 'FAIL — run no piloter; tell Claude'}` : '  Bench check: not finished');
      for (const check of this.bench?.checks ?? []) out.push(`    ${check.ok ? 'ok  ' : 'FAIL'} ${check.name}`);
      return out;
    }
    out.push(`  Pilot record: ${recordNames(this.tag).json}, ${recordNames(this.tag).md}, ${recordNames(this.tag).har}`);
    const skipped = this.blocks.filter((block) => block.status === 'skipped');
    if (skipped.length > 0) {
      out.push(`  Skipped (guide off): ${skipped.map((block) => `block ${block.k} (${block.condition})`).join(', ')} — no final questionnaire (SUS) this session.`);
    }
    if (this.final) {
      out.push(`  §8.1 ${this.final.completeness.ok ? 'OK' : 'NOT OK'} — ${this.final.completeness.lines.join(' · ')}`);
      for (const line of this.final.countLines) out.push(`  §8.2 ${line}`);
    } else {
      out.push('  No final export: the session did not reach the final questionnaire.');
    }
    const stops = this.alerts.filter((alert) => alert.level === 'stop');
    out.push(stops.length === 0 ? '  Stop rules: none tripped.' : `  STOP RULES TRIPPED (${stops.length}):`);
    for (const alert of stops) out.push(`    ${alert.text}`);
    out.push(`  Next: tell Claude "piloter ${this.index} done".`);
    return out;
  }
}

/**
 * The bench check's step-1 checks on one press (guide §3 step 5).
 * @param {object} press an observer record
 * @param {boolean} tabGone whether the testbed tab closed
 * @returns {Record<string, boolean>}
 */
export function benchGuideChecks(press, tabGone) {
  const frames = press.guideFrames ?? [];
  const first = frames[0] ?? null;
  const near = (a, b) => Math.abs(Number.parseFloat(a) - b) <= 2;
  const twoPlates = frames.find(
    (frame) =>
      frame.entries.length === 2 &&
      frame.entries.some((entry) => entry.command === 'scroll-to-bottom' && entry.release) &&
      frame.entries.some((entry) => entry.command === 'close-tab' && !entry.release),
  );
  const pruned = frames.some(
    (frame) => frame.entries.length === 1 && frame.entries[0].command === 'close-tab' && frame.entries[0].release,
  );
  return {
    'guide appeared': first !== null,
    'at the press point': first !== null && near(first.left, press.x0) && near(first.top, press.y0),
    'two plates after down': Boolean(twoPlates),
    'pruned after right': pruned,
    'never moved': first !== null && press.guideMoved !== true,
    'SIMULATED Close tab': press.effect?.title === LABELS['close-tab'] && press.effect?.simulated === true,
    'tab stayed open': !tabGone,
  };
}

/** Command-line entry point. */
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.error) {
    if (args.error) process.stderr.write(`pilot: ${args.error}\n`);
    process.stdout.write(
      'PRISM pilot console\n' +
        '  npm run pilot              the next piloter (1–15), start to finish\n' +
        '  npm run pilot -- --piloter=2   a specific piloter slot\n' +
        '  npm run pilot:bench        the bench check (before the first piloter)\n',
    );
    process.exitCode = args.error ? 1 : 0;
    return;
  }
  let run;
  try {
    run = new PilotConsole({ mode: args.mode, piloter: args.piloter, dataRoot: args.dataRoot });
    await run.start();
  } catch (error) {
    process.stderr.write(`pilot: ${error instanceof Error ? error.message : String(error)}\n`);
    if (run?.child && run.child.exitCode === null) run.child.kill();
    run?.server?.stop();
    run?.http?.close();
    process.exitCode = 1;
    return;
  }
  let interrupts = 0;
  process.on('SIGINT', () => {
    interrupts += 1;
    if (interrupts === 1) {
      run.say('Ctrl+C — closing Chrome; everything typed so far is kept. Press Ctrl+C again to stop at once.');
      run.closeBrowser();
      return;
    }
    process.exit(130);
  });
  await run.exited;
  const report = await run.wrapUp();
  for (const line of run.summaryLines(report)) process.stdout.write(`${line}\n`);
  const failed =
    report.validations.some((result) => !result.ok) ||
    run.alerts.some((alert) => alert.level === 'stop') ||
    (run.mode === 'bench' && !run.bench?.pass);
  process.exitCode = failed ? 1 : 0;
}

const runDirectly =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly) {
  main();
}
