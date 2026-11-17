#!/usr/bin/env node
/**
 * PRISM live-site check (W-T37) — the extension, in a real Chrome, on real
 * public websites, driven by trusted browser input.
 *
 * WHAT IT DOES
 * ------------
 *   1. Starts a separate, throwaway Chrome: a fresh `--user-data-dir` in the
 *      OS temp folder, the DevTools protocol on `--remote-debugging-pipe`
 *      (NUL-delimited JSON on fds 3 and 4). The user's own profile and any
 *      Chrome already running are never touched; the only process this tool
 *      ever stops is the one it started.
 *   2. Loads the unpacked extension from `src/` with CDP
 *      `Extensions.loadUnpacked` (needs `--enable-unsafe-extension-debugging`;
 *      branded Chrome has ignored `--load-extension` by default since 137). If
 *      that is refused, it relaunches with
 *      `--disable-features=DisableLoadExtensionCommandLineSwitch
 *      --load-extension=src` and says which route worked.
 *   3. Opens each site once, in its own tab, and — unless the page is a
 *      CAPTCHA, bot check, consent wall or login wall, which it never touches —
 *      performs real right-button strokes with `Input.dispatchMouseEvent`:
 *        (a) the content script is live: the `[PRISM] live on this page`
 *            console line (`Runtime.consoleAPICalled`), cross-checked by
 *            reading `window.__prism.host` in the extension's isolated world
 *        (b) page D (scroll to bottom) moves `scrollY` or the nearest scroller;
 *            n/a when the page has no scroll range and PRISM says so
 *        (c) a 400 ms hold blooms the guide: the `[data-prism-guide-host]`
 *            element on <html>, read through its closed shadow root with
 *            `DOM.describeNode({ pierce: true })`; the stroke then ends in page
 *            U at the top of the page, which runs a command but moves nothing
 *        (d) link D on an ordinary text link in view opens a new tab
 *            (`Target.targetCreated`), which is closed again at once
 *        (e) a <= 10 px right-click fires no command and its `contextmenu`
 *            event is not default-prevented (the native menu itself is not
 *            observable through CDP)
 *      Presses land on plain text (or a text link for (d)) whose 60 px stroke
 *      path stays over the page itself: a release over a cross-origin frame
 *      (an ad slot) is delivered to that frame and never reaches PRISM in the
 *      top frame. The wall check is repeated before every step, so a dialog
 *      that a step itself brings up (a sign-up wall after the first scroll)
 *      stops the run on that site.
 *   4. Prints a table and writes `tools/e2e/last-run.json` (git-ignored).
 *
 * The page is probed through a separate CDP isolated world, so none of the
 * probes' globals or listeners are visible to the site's own scripts. The
 * probes change two things only: the scroll position (put back after each
 * scrolling step) and the selection (cleared before each press, so a press
 * resolves as page or link, not selection).
 *
 * Usage:  npm run e2e:sites [-- --only=wiki,github] [-- --headless] [-- --route=flag]
 *         [-- --chrome=C:\path\to\chrome.exe] [-- --shots=<folder for one PNG per site>]
 *         npm run e2e:sites -- --guide-shots=<folder>   (W-T39: instead of the checks, three
 *         1280 x 800 PNGs of the bloomed guide on Wikipedia — page, link, selection)
 *         npm run e2e:sites -- --frame-strokes [--only=bbc]   (W-T40: instead of the checks,
 *         per site a 60 px stroke whose release is *over a cross-site frame* — the one pick
 *         that ignores the iframe avoidance — with the frame shield on, then the same stroke
 *         with it switched off in the extension's world as the control)
 *         npm run e2e:sites -- --release-check   (W-T42: instead of the checks, what 1.1.0
 *         added, on Wikipedia's Fitts's law article only, one PASS/FAIL line each:
 *           1 page D,L reopens a tab just closed (a second Wikipedia tab, closed with
 *             Target.closeTarget) — a page target with its URL must reappear
 *           2 page U,L opens a page in a new, non-default browser context (incognito)
 *           3 link U,L on an in-article link opens that URL in an incognito context
 *             (both closed again at once)
 *           4 trackpad mode: Alt + left-drag D (Alt bit on every mouse event, Alt
 *             rawKeyDown / keyUp around it) scrolls to the bottom; a short Alt+click runs
 *             nothing; the page's view of each Alt keyup's defaultPrevented is printed.
 *             Chrome's own menu highlight on Alt is not testable: CDP key events never
 *             reach Chrome's native menu handling
 *           5 sensitivity "larger": 30 px (and 45 px) runs nothing, 80 px runs page D
 *           6 en.wikipedia.org listed as a disabled site: right-drag D does nothing;
 *             unlisted: D scrolls again; no reload in between
 *         Settings are written with settings.js's createSettingsStore over
 *         chrome.storage.local in the extension's service worker (else its options page),
 *         exactly as the options page writes them, and put back to the defaults at the end)
 * Exit:   0 every check passed or was n/a, 1 a check failed, 2 the run itself failed.
 *
 * Not part of `npm test`: it needs a browser and the network. The pure parts
 * live in `helpers.mjs` and are tested in `tests/e2e-helpers.test.js`.
 */

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { findChrome } from '../session/launch.mjs';
import {
  CHECKS,
  STATUS,
  buildChromeArgs,
  classifyBlock,
  createFrameDecoder,
  encodeFrame,
  formatResultsTable,
  gesturePath,
  rightDragEvents,
  scrollChanges,
  summarize,
} from './helpers.mjs';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const EXTENSION_DIR = join(PROJECT_ROOT, 'src');
const RESULT_PATH = join(PROJECT_ROOT, 'tools', 'e2e', 'last-run.json');
const PROFILE_PREFIX = 'prism-e2e-';

/** The sites, in run order. One page load each. */
export const SITES = Object.freeze([
  { name: 'wikipedia', url: 'https://en.wikipedia.org/wiki/Fitts%27s_law' },
  { name: 'github', url: 'https://github.com/torvalds/linux' },
  { name: 'stackoverflow', url: 'https://stackoverflow.com/questions' },
  { name: 'hackernews', url: 'https://news.ycombinator.com/' },
  { name: 'mdn', url: 'https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events' },
  { name: 'youtube', url: 'https://www.youtube.com/' },
  { name: 'bbc', url: 'https://www.bbc.com/news' },
  { name: 'python-docs', url: 'https://docs.python.org/3/' },
  { name: 'reddit', url: 'https://www.reddit.com/r/chrome/' },
  { name: 'duckduckgo', url: 'https://duckduckgo.com/?q=fitts+law' },
  { name: 'medium', url: 'https://medium.com/@karpathy/software-2-0-a64152b37c35' },
  { name: 'amazon', url: 'https://www.amazon.com/' },
]);

/** Timings, ms. */
const LAUNCH_TIMEOUT_MS = 20000;
const LOAD_TIMEOUT_MS = 25000;
const SETTLE_MS = 2500;
const LIVE_TIMEOUT_MS = 10000;
const HOLD_MS = 400;
const STEP_MS = 16;
const SCROLL_WAIT_MS = 1500;
const TAB_WAIT_MS = 4000;
const MENU_WAIT_MS = 800;

/** The CDP isolated world the probes run in (never the page's own world). */
const PROBE_WORLD = 'e2e-probe';

/** The opening of the content script's one success line. */
const LIVE_LINE = '[PRISM] live on this page';

const delay = (ms) => new Promise((done) => setTimeout(done, ms));
const say = (line = '') => process.stdout.write(`${line}\n`);

// --- CDP over the pipe -------------------------------------------------------

/**
 * A minimal CDP client on Chrome's debugging pipe, with flattened sessions:
 * every command and event carries the `sessionId` of the target it is for.
 */
export class PipeCdp {
  /**
   * @param {import('node:stream').Writable} writable the child's fd 3
   * @param {import('node:stream').Readable} readable the child's fd 4
   */
  constructor(writable, readable) {
    this.writable = writable;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    this.closed = false;
    const decoder = createFrameDecoder();
    readable.on('data', (chunk) => {
      for (const text of decoder.push(chunk)) this.dispatch(text);
    });
    const fail = () => {
      this.closed = true;
      for (const { reject, timer, method } of this.pending.values()) {
        clearTimeout(timer);
        reject(new Error(`${method}: the browser pipe closed`));
      }
      this.pending.clear();
    };
    readable.on('close', fail);
    readable.on('error', fail);
    writable.on('error', fail);
  }

  /** @param {string} text one decoded frame */
  dispatch(text) {
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (typeof message.id === 'number' && this.pending.has(message.id)) {
      const entry = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(entry.timer);
      if (message.error) entry.reject(new Error(`${entry.method}: ${message.error.message ?? 'error'}`));
      else entry.resolve(message.result ?? {});
      return;
    }
    if (typeof message.method === 'string') {
      for (const listener of [...this.listeners]) {
        try {
          listener(message);
        } catch {
          // A listener's bug must not stop the others.
        }
      }
    }
  }

  /**
   * @param {string} method
   * @param {object} [params]
   * @param {string} [sessionId]
   * @param {number} [timeoutMs]
   * @returns {Promise<object>}
   */
  send(method, params = {}, sessionId = undefined, timeoutMs = 30000) {
    if (this.closed) return Promise.reject(new Error(`${method}: the browser pipe is closed`));
    const id = this.nextId;
    this.nextId += 1;
    const message = { id, method, params };
    if (sessionId !== undefined) message.sessionId = sessionId;
    return new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method}: no answer in ${timeoutMs} ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolvePromise, reject, timer, method });
      this.writable.write(encodeFrame(message));
    });
  }

  /** @returns {() => void} unsubscribe */
  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * @param {(event: object) => boolean} predicate
   * @param {number} timeoutMs
   * @returns {Promise<object | null>} the first matching event, or null on timeout
   */
  waitFor(predicate, timeoutMs) {
    return new Promise((done) => {
      const off = this.on((event) => {
        if (!predicate(event)) return;
        clearTimeout(timer);
        off();
        done(event);
      });
      const timer = setTimeout(() => {
        off();
        done(null);
      }, timeoutMs);
    });
  }
}

// --- the throwaway browser ---------------------------------------------------

/**
 * @param {string} dir
 * @returns {boolean} whether `dir` is a profile folder this tool made
 */
function isOwnProfileDir(dir) {
  return (
    typeof dir === 'string' &&
    resolve(dirname(dir)).toLowerCase() === resolve(tmpdir()).toLowerCase() &&
    basename(dir).startsWith(PROFILE_PREFIX) &&
    basename(dir).length > PROFILE_PREFIX.length
  );
}

/**
 * @param {object} options
 * @param {string} options.chromePath
 * @param {'cdp' | 'flag'} options.route
 * @param {boolean} options.headless
 * @returns {Promise<object>} the browser handle
 */
export async function launch({ chromePath, route, headless }) {
  const profileDir = await mkdtemp(join(tmpdir(), PROFILE_PREFIX));
  const args = buildChromeArgs({ profileDir, route, extensionPath: EXTENSION_DIR, headless });
  const child = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const exited = new Promise((done) => {
    child.once('exit', (code, signal) => done({ code, signal }));
    child.once('error', (error) => done({ code: null, signal: null, error: error.message }));
  });
  const cdp = new PipeCdp(child.stdio[3], child.stdio[4]);
  const browser = { child, cdp, profileDir, exited, route, args };
  try {
    browser.version = await cdp.send('Browser.getVersion', {}, undefined, LAUNCH_TIMEOUT_MS);
  } catch (error) {
    await shutdown(browser);
    throw new Error(`Chrome did not answer on the debugging pipe (${error.message})`);
  }
  return browser;
}

/**
 * Close the browser this tool started, then delete its profile.
 * @param {object} browser
 * @returns {Promise<void>}
 */
export async function shutdown(browser) {
  if (browser === null || browser === undefined) return;
  if (browser.child.exitCode === null && !browser.cdp.closed) {
    browser.cdp.send('Browser.close', {}, undefined, 5000).catch(() => {});
  }
  const finished = await Promise.race([browser.exited, delay(10000).then(() => null)]);
  if (finished === null && browser.child.exitCode === null) {
    browser.child.kill();
    await Promise.race([browser.exited, delay(5000)]);
  }
  if (isOwnProfileDir(browser.profileDir)) {
    await rm(browser.profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }).catch(() => {});
  }
}

/**
 * The extension's id, read off its service worker's URL (flag route only).
 * @param {PipeCdp} cdp
 * @returns {Promise<string | null>}
 */
async function findExtensionId(cdp) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const { targetInfos = [] } = await cdp.send('Target.getTargets');
    const worker = targetInfos.find(
      (info) => info.type === 'service_worker' && /^chrome-extension:\/\/[a-p]{32}\/extension\/background\.js/.test(info.url),
    );
    if (worker) return new URL(worker.url).host;
    await delay(250);
  }
  return null;
}

/**
 * Start Chrome and get the extension in: CDP first, the command-line flag
 * second. Returns the live browser and which route worked.
 *
 * @param {object} options
 * @returns {Promise<{browser: object, extensionId: string, route: string, attempts: object[]}>}
 */
async function startWithExtension({ chromePath, headless, routes }) {
  const attempts = [];
  for (const route of routes) {
    let browser = null;
    try {
      browser = await launch({ chromePath, route, headless });
      let extensionId = null;
      if (route === 'cdp') {
        const loaded = await browser.cdp.send('Extensions.loadUnpacked', { path: EXTENSION_DIR });
        extensionId = loaded.id ?? null;
      } else {
        extensionId = await findExtensionId(browser.cdp);
      }
      if (typeof extensionId !== 'string' || extensionId.length === 0) {
        throw new Error('no extension id came back');
      }
      attempts.push({ route, ok: true });
      return { browser, extensionId, route, attempts };
    } catch (error) {
      attempts.push({ route, ok: false, error: error.message });
      say(`  route ${route} failed: ${error.message}`);
      await shutdown(browser);
    }
  }
  const detail = attempts.map((attempt) => `${attempt.route}: ${attempt.error}`).join('; ');
  throw new Error(`the extension could not be loaded by either route (${detail})`);
}

// --- what was on disk --------------------------------------------------------

/**
 * A fingerprint of the build under test, and a `node --check` of the
 * extension's scripts, so a run against a half-written file says so.
 * @returns {object}
 */
function snapshotBuild() {
  const files = [];
  const problems = [];
  let manifest = null;
  try {
    manifest = JSON.parse(readFileSync(join(EXTENSION_DIR, 'manifest.json'), 'utf8'));
  } catch (error) {
    problems.push(`src/manifest.json does not parse: ${error.message}`);
  }
  const dirs = ['extension', 'engine', 'testbed'];
  for (const dir of dirs) {
    const absolute = join(EXTENSION_DIR, dir);
    if (!existsSync(absolute)) continue;
    for (const name of readdirSync(absolute).sort()) {
      if (!/\.(js|css|html|json)$/.test(name)) continue;
      const path = join(absolute, name);
      const bytes = readFileSync(path);
      files.push({
        path: relative(PROJECT_ROOT, path).split(sep).join('/'),
        bytes: bytes.length,
        modified: statSync(path).mtime.toISOString(),
        sha256: createHash('sha256').update(bytes).digest('hex').slice(0, 12),
      });
      if (dir === 'extension' && name.endsWith('.js')) {
        const check = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
        if (check.status !== 0) {
          const first = `${check.stderr ?? ''}`.split('\n').find((line) => /Error/.test(line)) ?? 'syntax error';
          problems.push(`src/extension/${name}: ${first.trim()}`);
        }
      }
    }
  }
  return {
    manifestName: manifest?.name ?? null,
    manifestVersion: manifest?.version ?? null,
    newestFileModified: files.map((file) => file.modified).sort().pop() ?? null,
    problems,
    files,
  };
}

// --- the in-page probe (runs in the CDP isolated world) ----------------------

/**
 * Installed into the probe world with `Runtime.evaluate`. Self-contained: it
 * is stringified, so it may not refer to anything in this module.
 * @returns {string}
 */
function installProbe() {
  if (window.__prismE2E) return 'present';
  const BLOCKERS =
    'a[href], area, img, picture, video, audio, canvas, svg, iframe, embed, object, button, input, ' +
    'textarea, select, option, label, summary, [role="button"], [role="link"], [role="menuitem"], ' +
    '[role="tab"], [role="textbox"], [role="slider"], [role="checkbox"], [contenteditable=""], ' +
    '[contenteditable="true"], [draggable="true"], [data-prism-guide-host], [data-prism-status]';
  const MEDIA = new Set(['IMG', 'PICTURE', 'VIDEO', 'CANVAS', 'IFRAME', 'EMBED', 'OBJECT', 'svg']);
  const log = { contextmenu: [], pointer: [], banner: [], alt: [] };
  const now = () => Date.now();
  const describe = (el) => {
    if (!el || el.nodeType !== 1) return String(el && el.nodeName);
    let out = String(el.tagName).toLowerCase();
    if (el.id) out += `#${el.id}`;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    if (cls.length > 0) out += `.${cls.join('.')}`;
    return out.slice(0, 80);
  };
  // Inside the viewport, with room below for the 60 px stroke.
  const inBounds = (x, y) => x >= 8 && x <= innerWidth - 8 && y >= 8 && y <= innerHeight - 80;
  const hasMedia = (stack) => stack.some((el) => MEDIA.has(el.tagName));

  window.addEventListener(
    'contextmenu',
    (event) => {
      const entry = { at: now(), x: event.clientX, y: event.clientY, target: describe(event.target), prevented: null };
      log.contextmenu.push(entry);
      setTimeout(() => {
        entry.prevented = event.defaultPrevented;
      }, 0);
    },
    true,
  );
  // What else reached the window during a stroke: every move (its `buttons`
  // tell whether the secondary button was still down), a cancel, a lost
  // capture, and the page losing focus or visibility.
  for (const type of ['pointermove', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(
      type,
      (event) => {
        log.pointer.push({ at: now(), type, buttons: event.buttons, prevented: null });
        if (log.pointer.length > 400) log.pointer.shift();
      },
      true,
    );
  }
  for (const type of ['blur', 'focus']) {
    window.addEventListener(type, (event) => {
      if (event.target === window) log.pointer.push({ at: now(), type, prevented: null });
    });
  }
  document.addEventListener('visibilitychange', () => {
    log.pointer.push({ at: now(), type: `visibility:${document.visibilityState}`, prevented: null });
  });
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) {
    window.addEventListener(
      type,
      (event) => {
        if (event.button !== 2) return;
        const entry = { at: now(), type, buttons: event.buttons, prevented: null };
        log.pointer.push(entry);
        if (log.pointer.length > 400) log.pointer.shift();
        setTimeout(() => {
          entry.prevented = event.defaultPrevented;
        }, 0);
      },
      true,
    );
  }
  // W-T42: what reached the window around an Alt stroke — the Alt key, the
  // primary button's down and up, and the click — and whether anything
  // default-prevented it (read once the dispatch is over).
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'click']) {
    window.addEventListener(
      type,
      (event) => {
        if (type.startsWith('key') ? event.key !== 'Alt' : event.button !== 0) return;
        const entry = { at: now(), type, altKey: event.altKey === true, prevented: null };
        log.alt.push(entry);
        if (log.alt.length > 200) log.alt.shift();
        setTimeout(() => {
          entry.prevented = event.defaultPrevented;
        }, 0);
      },
      true,
    );
  }
  // W-T42: on a site PRISM is off on, a right-drag ends in the native context
  // menu, which would stay up over the window. Armed for one stroke only, this
  // bubble-phase listener (after the page's own and PRISM's) notes whether the
  // event was already prevented, then keeps that one menu down.
  let menuShield = false;
  window.addEventListener('contextmenu', (event) => {
    if (!menuShield) return;
    menuShield = false;
    const entry = log.contextmenu[log.contextmenu.length - 1];
    if (entry) {
      entry.preventedBeforeHarness = event.defaultPrevented;
      entry.suppressedByHarness = true;
    }
    event.preventDefault();
  });
  new MutationObserver((records) => {
    for (const record of records) {
      const el = record.target;
      if (!el || typeof el.getAttribute !== 'function') continue;
      const tone = el.getAttribute('data-prism-status');
      if (tone === null || tone === 'idle') continue;
      log.banner.push({ at: now(), tone, text: String(el.textContent || '').slice(0, 200) });
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-prism-status'], subtree: true });

  const registry = new Map();
  const ids = new WeakMap();
  let nextId = 1;
  const keyOf = (el) => {
    let id = ids.get(el);
    if (id === undefined) {
      id = nextId;
      nextId += 1;
      ids.set(el, id);
    }
    const key = `${describe(el)}~${id}`;
    registry.set(key, el);
    return key;
  };

  /** A page point the resolver will call `page`: own text, no link, control or image there. */
  function okAt(x, y, owner) {
    const stack = document.elementsFromPoint(x, y);
    const top = stack[0];
    if (!top) return false;
    if (owner && !(top === owner || owner.contains(top))) return false;
    if (top.closest(BLOCKERS)) return false;
    return !hasMedia(stack);
  }

  /**
   * Whether a 60 px downward stroke from (x, y) stays over this document. A
   * release over a cross-origin frame (an ad slot) is delivered to that frame,
   * not to this one, so such a press measures the frame, not the site.
   */
  function pathClear(x, y) {
    for (const dy of [15, 30, 45, 60]) {
      const el = document.elementFromPoint(x, y + dy);
      if (!el || el.closest('iframe, embed, object, frame')) return false;
    }
    return true;
  }

  const endOf = (x, y) => describe(document.elementFromPoint(x, y + 60));

  const middleFirst = (list) =>
    list.sort(
      (p, q) =>
        Math.abs(p.y - innerHeight * 0.45) + 0.2 * Math.abs(p.x - innerWidth * 0.4) -
        (Math.abs(q.y - innerHeight * 0.45) + 0.2 * Math.abs(q.x - innerWidth * 0.4)),
    )[0] ?? null;

  function pickPagePoint() {
    const found = [];
    const root = document.body || document.documentElement;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let scanned = 0;
    for (let node = walker.nextNode(); node && scanned < 30000 && found.length < 60; node = walker.nextNode()) {
      scanned += 1;
      const text = String(node.nodeValue || '').trim();
      if (text.length < 4) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest(BLOCKERS)) continue;
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.width < 16 || rect.height < 8) continue;
        const x = Math.round(rect.left + Math.min(rect.width / 2, 30));
        const y = Math.round(rect.top + rect.height / 2);
        if (!inBounds(x, y) || !okAt(x, y, parent) || !pathClear(x, y)) continue;
        found.push({ x, y, element: describe(parent), text: text.slice(0, 40), via: 'text', end: endOf(x, y) });
        break;
      }
    }
    const best = middleFirst(found);
    if (best) return best;
    const grid = [];
    for (let fy = 0.3; fy <= 0.75; fy += 0.075) {
      for (let fx = 0.15; fx <= 0.85; fx += 0.1) {
        const x = Math.round(innerWidth * fx);
        const y = Math.round(innerHeight * fy);
        if (inBounds(x, y) && okAt(x, y, null) && pathClear(x, y)) {
          grid.push({ x, y, element: describe(document.elementFromPoint(x, y)), text: '', via: 'grid', end: endOf(x, y) });
        }
      }
    }
    return middleFirst(grid);
  }

  /** @param {string | null} [within] W-T39 shots: only links inside this selector (the article body) */
  function pickLink(within = null) {
    const here = location.href.split('#')[0];
    const found = [];
    const rejected = {
      scheme: 0,
      samePage: 0,
      role: 0,
      media: 0,
      control: 0,
      text: 0,
      size: 0,
      bounds: 0,
      covered: 0,
      framePath: 0,
    };
    const linkRange = document.createRange();
    const anchors = document.querySelectorAll(within ? `${within} a[href]` : 'a[href]');
    for (let index = 0; index < anchors.length && index < 6000 && found.length < 40; index += 1) {
      const a = anchors[index];
      let url;
      try {
        url = new URL(a.href, location.href);
      } catch {
        rejected.scheme += 1;
        continue;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        rejected.scheme += 1;
        continue;
      }
      if (url.href.split('#')[0] === here) {
        rejected.samePage += 1;
        continue;
      }
      const role = a.getAttribute('role');
      if (role && role !== 'link') {
        rejected.role += 1;
        continue;
      }
      // An <img> inside makes it an image press (A-7); an icon <svg> beside
      // the text does not, and the press lands on the text below anyway.
      if (a.querySelector('img, picture, video, canvas')) {
        rejected.media += 1;
        continue;
      }
      if (a.closest('button, [role="button"], [contenteditable=""], [contenteditable="true"]')) {
        rejected.control += 1;
        continue;
      }
      const text = String(a.textContent || '').trim();
      if (text.length < 3) {
        rejected.text += 1;
        continue;
      }
      // Press on the link's own text, not on whatever else its box holds.
      const rects = [];
      const words = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
      for (let node = words.nextNode(); node && rects.length < 6; node = words.nextNode()) {
        if (String(node.nodeValue || '').trim().length < 2) continue;
        linkRange.selectNodeContents(node);
        rects.push(...linkRange.getClientRects());
      }
      let why = 'size';
      for (const rect of rects) {
        if (rect.width < 12 || rect.height < 8) continue;
        const x = Math.round(rect.left + Math.min(rect.width / 2, 40));
        const y = Math.round(rect.top + rect.height / 2);
        if (!inBounds(x, y)) {
          why = 'bounds';
          continue;
        }
        const stack = document.elementsFromPoint(x, y);
        const top = stack[0];
        if (!top || !(top === a || a.contains(top)) || hasMedia(stack)) {
          why = 'covered';
          continue;
        }
        if (!pathClear(x, y)) {
          why = 'framePath';
          continue;
        }
        found.push({ x, y, href: url.href, text: text.slice(0, 50), element: describe(a), end: endOf(x, y) });
        why = null;
        break;
      }
      if (why !== null) rejected[why] += 1;
    }
    return { pick: middleFirst(found), scanned: anchors.length, rejected };
  }

  function pageFacts() {
    const page = document.scrollingElement || document.documentElement;
    const style = (el) => (el ? getComputedStyle(el).overflowY : null);
    return {
      innerWidth,
      innerHeight,
      devicePixelRatio,
      scrollingElement: page ? String(page.tagName).toLowerCase() : null,
      scrollHeight: page ? page.scrollHeight : null,
      clientHeight: page ? page.clientHeight : null,
      htmlOverflowY: style(document.documentElement),
      bodyOverflowY: style(document.body),
    };
  }

  function scrollSnapshot() {
    const page = document.scrollingElement || document.documentElement;
    const out = [{ key: 'page', top: Math.round(window.scrollY), range: page.scrollHeight - page.clientHeight }];
    const all = document.querySelectorAll('*');
    for (let index = 0; index < all.length && index < 40000; index += 1) {
      const el = all[index];
      if (el === page) continue;
      if (el.scrollHeight - el.clientHeight < 2 && el.scrollTop === 0) continue;
      const overflow = getComputedStyle(el).overflowY;
      if (el.scrollTop === 0 && overflow !== 'auto' && overflow !== 'scroll' && overflow !== 'overlay') continue;
      out.push({ key: keyOf(el), top: Math.round(el.scrollTop), range: el.scrollHeight - el.clientHeight });
    }
    return out;
  }

  function resetScroll(snapshot) {
    for (const entry of snapshot || []) {
      try {
        if (entry.key === 'page') window.scrollTo({ top: entry.top, left: window.scrollX, behavior: 'instant' });
        else registry.get(entry.key)?.scrollTo({ top: entry.top, behavior: 'instant' });
      } catch {
        // Best-effort.
      }
    }
    return true;
  }

  function blockInfo() {
    const text = document.body ? String(document.body.innerText || '') : '';
    let overlay = null;
    const area = innerWidth * innerHeight;
    for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.4], [0.7, 0.6], [0.5, 0.25], [0.5, 0.75]]) {
      let el = document.elementFromPoint(innerWidth * fx, innerHeight * fy);
      let outer = null;
      while (el && el !== document.documentElement && el !== document.body) {
        const fixed = getComputedStyle(el).position === 'fixed';
        if (fixed || (el.tagName === 'DIALOG' && el.open) || el.getAttribute('aria-modal') === 'true') outer = el;
        el = el.parentElement;
      }
      if (!outer || outer.closest('[data-prism-guide-host], [data-prism-status]')) continue;
      const r = outer.getBoundingClientRect();
      const w = Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left));
      const h = Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top));
      const coverage = area > 0 ? (w * h) / area : 0;
      if (overlay && overlay.coverage >= coverage) continue;
      let wallText = String(outer.innerText || '').slice(0, 2000);
      const frame = outer.querySelector('iframe[src*="consent"], iframe[src*="privacy"], iframe[src*="cmp"], iframe[id^="sp_message"]');
      if (frame && wallText.length < 200) wallText += ` consent (iframe ${String(frame.src).slice(0, 80)})`;
      overlay = { coverage: Math.round(coverage * 100) / 100, text: wallText, element: describe(outer) };
    }
    let httpStatus = null;
    try {
      httpStatus = performance.getEntriesByType('navigation')[0]?.responseStatus ?? null;
    } catch {
      // Not exposed; the text rules still apply.
    }
    return {
      url: location.href,
      title: document.title,
      text: text.slice(0, 4000),
      textLength: text.length,
      httpStatus,
      overlay,
    };
  }

  /**
   * W-T39 shots: select one word in the article body and return a press point
   * on it — `preferred` if it is on screen in the body, otherwise the first
   * word of 5+ letters in the first visible paragraph.
   */
  function selectWordForShot(preferred, within) {
    const scope = document.querySelector(within) || document.body;
    const visible = (rect) => rect.width > 0 && inBounds(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const range = document.createRange();
    const pick = (node, start, length) => {
      range.setStart(node, start);
      range.setEnd(node, start + length);
      const rect = range.getBoundingClientRect();
      if (!visible(rect)) return null;
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range.cloneRange());
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2), word: String(selection), preferred: false };
    };
    const texts = [];
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && texts.length < 20000; node = walker.nextNode()) {
      const parent = node.parentElement;
      // Link text may be selected: selection outranks link (A-7).
      if (!parent || parent.closest('sup, style, script, table, figure, .infobox, .hatnote, .shortdescription')) continue;
      texts.push(node);
    }
    for (const node of texts) {
      const at = String(node.nodeValue).search(new RegExp(`\\b${preferred}\\b`));
      if (at < 0) continue;
      const hit = pick(node, at, preferred.length);
      if (hit) return { ...hit, preferred: true };
    }
    for (const paragraph of scope.querySelectorAll('p')) {
      for (const node of texts.filter((text) => paragraph.contains(text))) {
        const match = /[A-Za-z]{5,}/.exec(String(node.nodeValue));
        const hit = match ? pick(node, match.index, match[0].length) : null;
        if (hit) return hit;
      }
    }
    return null;
  }

  // --- W-T40: strokes that end over a cross-site frame ---------------------

  /** A rough registrable domain: the last two labels, three under a two-letter ccTLD's co/com/org/… */
  const siteOf = (host) => {
    const parts = String(host).toLowerCase().split('.');
    const two = parts.slice(-2).join('.');
    return /^(?:co|com|org|net|gov|ac|edu)\.[a-z]{2}$/.test(two) ? parts.slice(-3).join('.') : two;
  };
  /** One element's inline pointer-events, as the shield records it. */
  const inlineOf = (el) => ({
    hasStyle: el.hasAttribute('style'),
    value: el.style.getPropertyValue('pointer-events'),
    priority: el.style.getPropertyPriority('pointer-events'),
  });

  /**
   * A cross-site frame in view and a plain page point beside it from which a
   * 60 px stroke *ends over that frame*: D from just above it, else U from
   * just below. This is the one pick that deliberately ignores `pathClear`
   * (the iframe avoidance every other check uses).
   */
  function pickFrameStroke() {
    const own = siteOf(location.hostname);
    const frames = [];
    let pick = null;
    for (const el of document.querySelectorAll('iframe, frame, embed, object')) {
      const r = el.getBoundingClientRect();
      const box = {
        left: Math.max(0, r.left),
        right: Math.min(innerWidth, r.right),
        top: Math.max(0, r.top),
        bottom: Math.min(innerHeight, r.bottom),
      };
      const raw = el.src || el.data || el.getAttribute('src') || '';
      let url = null;
      try {
        url = raw ? new URL(raw, location.href) : null;
      } catch {
        url = null;
      }
      const info = {
        element: describe(el),
        src: String(url ? url.href : raw).slice(0, 140),
        origin: url ? url.origin : null,
        crossSite: url !== null && /^https?:$/.test(url.protocol) && siteOf(url.hostname) !== own,
        width: Math.round(Math.max(0, box.right - box.left)),
        height: Math.round(Math.max(0, box.bottom - box.top)),
        inline: inlineOf(el),
      };
      frames.push(info);
      if (pick !== null || !info.crossSite || info.width < 40 || info.height < 40) continue;
      // The release lands 60 - k px inside the frame's edge; k may not exceed the frame's own height.
      const offsets = [14, 20, 30, 44, 52].filter((k) => 60 - k < info.height - 4);
      const above = offsets.map((k) => ['D', box.top - k]);
      const below = offsets.map((k) => ['U', box.bottom + k]);
      for (const [direction, rawY] of [...above, ...below]) {
        for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9]) {
          const x = Math.round(box.left + (box.right - box.left) * fx);
          const y = Math.round(rawY);
          if (x < 8 || x > innerWidth - 8 || y < 8 || y > innerHeight - 8) continue;
          const endY = direction === 'D' ? y + 60 : y - 60;
          if (document.elementFromPoint(x, endY) !== el) continue;
          if (!okAt(x, y, null)) continue;
          pick = { x, y, direction, endY, key: keyOf(el), frame: info, element: describe(document.elementFromPoint(x, y)) };
          break;
        }
        if (pick !== null) break;
      }
    }
    return { pick, frames: frames.slice(0, 24), count: frames.length };
  }

  /** Scroll the next cross-site frame of usable size (after `skip` of them) to 40% down the viewport. */
  function revealFrame(skip) {
    const own = siteOf(location.hostname);
    let seen = 0;
    for (const el of document.querySelectorAll('iframe, frame, embed, object')) {
      const raw = el.src || el.data || el.getAttribute('src') || '';
      let url = null;
      try {
        url = raw ? new URL(raw, location.href) : null;
      } catch {
        url = null;
      }
      if (url === null || !/^https?:$/.test(url.protocol) || siteOf(url.hostname) === own) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 60) continue;
      if (seen < skip) {
        seen += 1;
        continue;
      }
      window.scrollTo({ top: Math.max(0, window.scrollY + r.top - innerHeight * 0.4), behavior: 'instant' });
      return { element: describe(el), src: url.href.slice(0, 140), scrollY: Math.round(window.scrollY) };
    }
    return null;
  }

  /** @param {string} key a `keyOf` key @returns {object | null} that element's inline pointer-events now */
  const frameStyle = (key) => {
    const el = registry.get(key);
    return el ? inlineOf(el) : null;
  };

  window.__prismE2E = Object.freeze({
    log,
    pickPagePoint,
    pickLink,
    pickFrameStroke,
    revealFrame,
    frameStyle,
    hitAt: (x, y) => describe(document.elementFromPoint(x, y)),
    selectWordForShot,
    pageFacts,
    scrollSnapshot,
    resetScroll,
    blockInfo,
    clearSelection: () => {
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        // Nothing selected, or nothing to clear.
      }
      return true;
    },
    // W-T42: the page scroller alone, cheap enough to poll; the document's
    // timeOrigin, which only a reload changes; the one-stroke menu shield.
    pageScroll: () => {
      const page = document.scrollingElement || document.documentElement;
      return { top: Math.round(window.scrollY), range: page.scrollHeight - page.clientHeight };
    },
    timeOrigin: () => performance.timeOrigin,
    shieldNextMenu: (on) => {
      menuShield = on === true;
      return menuShield;
    },
    state: () => ({
      href: location.href,
      title: document.title,
      visibility: document.visibilityState,
      hostPresent: document.querySelector('[data-prism-guide-host]') !== null,
      counts: {
        contextmenu: log.contextmenu.length,
        pointer: log.pointer.length,
        banner: log.banner.length,
        alt: log.alt.length,
      },
    }),
    since: (name, index) => log[name].slice(index),
  });
  return 'installed';
}

// --- one tab -----------------------------------------------------------------

/**
 * @param {Array<object>} args `Runtime.RemoteObject`s
 * @returns {string}
 */
function formatArgs(args = []) {
  return args
    .map((arg) => (arg.value !== undefined ? String(arg.value) : arg.description ?? arg.type ?? ''))
    .join(' ');
}

/**
 * Everything one site's run needs, and everything it saw.
 */
class SiteTab {
  constructor(run, site) {
    this.run = run;
    this.cdp = run.browser.cdp;
    this.site = site;
    this.targetId = null;
    this.sessionId = null;
    this.mainFrameId = null;
    this.worldId = null;
    this.contexts = new Map();
    this.prismConsole = [];
    this.liveConsole = { main: false, subFrames: 0, at: null };
    this.errors = [];
    this.off = null;
  }

  send(method, params = {}, timeoutMs = 30000) {
    return this.cdp.send(method, params, this.sessionId, timeoutMs);
  }

  /** @param {object} event a CDP event for this tab's session */
  observe(event) {
    const { method, params } = event;
    if (method === 'Runtime.executionContextCreated') {
      this.contexts.set(params.context.id, params.context);
    } else if (method === 'Runtime.executionContextDestroyed') {
      this.contexts.delete(params.executionContextId);
      if (params.executionContextId === this.worldId) this.worldId = null;
    } else if (method === 'Runtime.executionContextsCleared') {
      this.contexts.clear();
      this.worldId = null;
    } else if (method === 'Runtime.consoleAPICalled') {
      const text = formatArgs(params.args);
      if (!text.includes('[PRISM]')) return;
      const context = this.contexts.get(params.executionContextId);
      const frame = context?.auxData?.frameId === this.mainFrameId ? 'main' : 'sub';
      this.prismConsole.push({ at: Date.now(), level: params.type, frame, text: text.slice(0, 400) });
      if (text.startsWith(LIVE_LINE)) {
        if (frame === 'main') {
          this.liveConsole.main = true;
          this.liveConsole.at ??= Date.now();
        } else {
          this.liveConsole.subFrames += 1;
        }
      }
    } else if (method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails ?? {};
      const context = this.contexts.get(details.executionContextId);
      const description = details.exception?.description ?? details.text ?? '';
      if (this.isPrismContext(context) || description.includes('chrome-extension://')) {
        this.errors.push({ at: Date.now(), kind: 'exception', text: String(description).slice(0, 400) });
      }
    } else if (method === 'Log.entryAdded') {
      const text = String(params.entry?.text ?? '');
      if (text.includes('chrome-extension://') || (/Content Security Policy/i.test(text) && /prism|extension/i.test(text))) {
        this.errors.push({ at: Date.now(), kind: `log:${params.entry.source}`, text: text.slice(0, 400) });
      }
    }
  }

  /** @returns {boolean} whether a context is one of the extension's content-script worlds */
  isPrismContext(context) {
    if (!context || context.auxData?.type !== 'isolated') return false;
    const origin = String(context.origin ?? '');
    return origin.includes(this.run.extensionId) || context.name === this.run.build.manifestName;
  }

  async open() {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' });
    this.targetId = targetId;
    this.run.ownTargets.add(targetId);
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true });
    this.sessionId = sessionId;
    this.off = this.cdp.on((event) => {
      if (event.sessionId === this.sessionId) this.observe(event);
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
    await this.send('Page.bringToFront').catch(() => {});
  }

  /** @returns {Promise<{loadMs: number, loaded: boolean, error: string | null}>} */
  async navigate(url) {
    const started = Date.now();
    const loaded = this.cdp.waitFor(
      (event) => event.sessionId === this.sessionId && event.method === 'Page.loadEventFired',
      LOAD_TIMEOUT_MS,
    );
    const answer = await this.send('Page.navigate', { url }, LOAD_TIMEOUT_MS).catch((error) => ({
      errorText: error.message,
    }));
    if (answer.frameId) this.mainFrameId = answer.frameId;
    if (answer.errorText) return { loadMs: Date.now() - started, loaded: false, error: answer.errorText };
    const event = await loaded;
    return { loadMs: Date.now() - started, loaded: event !== null, error: null };
  }

  async ensureWorld() {
    if (this.worldId !== null) return;
    if (this.mainFrameId === null) {
      const { frameTree } = await this.send('Page.getFrameTree');
      this.mainFrameId = frameTree.frame.id;
    }
    const { executionContextId } = await this.send('Page.createIsolatedWorld', {
      frameId: this.mainFrameId,
      worldName: PROBE_WORLD,
    });
    this.worldId = executionContextId;
    await this.evaluate(`(${installProbe.toString()})()`);
  }

  async evaluate(expression, contextId = this.worldId) {
    const answer = await this.send('Runtime.evaluate', { expression, contextId, returnByValue: true, awaitPromise: true });
    if (answer.exceptionDetails) {
      throw new Error(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text ?? 'evaluate failed');
    }
    return answer.result?.value;
  }

  /** Call one of the probe's functions, re-creating the world if the page replaced it. */
  async probe(name, ...args) {
    const expression = `window.__prismE2E.${name}(${args.map((arg) => JSON.stringify(arg)).join(', ')})`;
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.ensureWorld();
        return await this.evaluate(expression);
      } catch (error) {
        if (attempt === 0 && /context|__prismE2E/i.test(error.message)) {
          this.worldId = null;
          continue;
        }
        throw error;
      }
    }
  }

  /** @returns {Promise<{present: boolean, live: boolean, alive: boolean} | null>} `window.__prism` as the extension's world sees it */
  async readPrismWorld() {
    const contexts = [...this.contexts.values()].filter(
      (context) => context.auxData?.frameId === this.mainFrameId && this.isPrismContext(context),
    );
    for (const context of contexts) {
      try {
        const value = await this.evaluate(
          '(() => { const p = window.__prism; return { present: typeof p === "object" && p !== null, ' +
            'live: !!(p && p.host), alive: !!(p && typeof p.isAlive === "function" && p.isAlive()) }; })()',
          context.id,
        );
        if (value?.present) return value;
      } catch {
        // That context went away; try the next.
      }
    }
    return contexts.length > 0 ? { present: false, live: false, alive: false } : null;
  }

  /**
   * The last entries of PRISM's own engine/trigger log, read through the
   * operator handle `window.__prism.host` in the extension's world. Only
   * primitive fields are copied out (an entry may hold a DOM node).
   * @returns {Promise<Array<object> | null>}
   */
  async readEngineLog() {
    const contexts = [...this.contexts.values()].filter(
      (context) => context.auxData?.frameId === this.mainFrameId && this.isPrismContext(context),
    );
    for (const context of contexts) {
      const value = await this.evaluate(
        '(() => { const h = window.__prism && window.__prism.host; const e = h && h.engine; ' +
          'if (!e || typeof e.getLog !== "function") return null; ' +
          'return e.getLog().slice(-12).map((entry) => { const out = {}; ' +
          'for (const [k, v] of Object.entries(entry)) { ' +
          'if (v === null || ["string", "number", "boolean"].includes(typeof v)) out[k] = v; ' +
          'else if (Array.isArray(v) && v.every((x) => typeof x === "string")) out[k] = v.join(","); } ' +
          'return out; }); })()',
        context.id,
      ).catch(() => null);
      if (Array.isArray(value)) return value;
    }
    return null;
  }

  async mouse(params) {
    await this.send('Input.dispatchMouseEvent', params);
  }

  /**
   * One right-button stroke, as trusted input.
   * @returns {Promise<{held: unknown, startedAt: number}>}
   */
  async stroke({ x, y, direction = 'D', distancePx = 60, steps = 6, holdMs = 0, onHold = null, beforeRelease = null }) {
    const events = rightDragEvents({ x, y, direction, distancePx, steps });
    const hover = events[0];
    const press = events[1];
    const moves = events.slice(2, -1);
    const release = events[events.length - 1];
    const startedAt = Date.now();
    let held = null;
    let last = null;
    await this.mouse(hover);
    await delay(60);
    await this.mouse(press);
    try {
      if (holdMs > 0) {
        await delay(holdMs);
        if (onHold !== null) held = await onHold().catch((error) => ({ error: error.message }));
      } else {
        await delay(STEP_MS);
      }
      for (const move of moves) {
        await this.mouse(move);
        await delay(STEP_MS);
      }
      // W-T40: a look at the page with the button still down, at the stroke's end point.
      if (beforeRelease !== null) last = await beforeRelease().catch((error) => ({ error: error.message }));
    } finally {
      await this.mouse(release);
    }
    return { held, last, startedAt };
  }

  /**
   * W-T40: evaluate in the extension's own isolated world in the main frame.
   * @param {string} expression the expression
   * @returns {Promise<unknown>} its value, or undefined when there is no such world
   */
  async evaluateInPrismWorld(expression) {
    const contexts = [...this.contexts.values()].filter(
      (context) => context.auxData?.frameId === this.mainFrameId && this.isPrismContext(context),
    );
    for (const context of contexts) {
      try {
        return await this.evaluate(expression, context.id);
      } catch {
        // That context went away; try the next.
      }
    }
    return undefined;
  }

  /** The guide, read through the host element's closed shadow root. */
  async readGuide() {
    const handle = await this.send('Runtime.evaluate', {
      expression: 'document.querySelector("[data-prism-guide-host]")',
      contextId: this.worldId,
      objectGroup: 'e2e',
    });
    const objectId = handle.result?.objectId;
    if (!objectId) return { host: false, layer: false, entries: 0, labels: [] };
    let described;
    try {
      described = await this.send('DOM.describeNode', { objectId, depth: -1, pierce: true });
    } catch {
      await this.send('DOM.enable').catch(() => {});
      described = await this.send('DOM.describeNode', { objectId, depth: -1, pierce: true });
    }
    const node = described.node;
    const shadow = node.shadowRoots?.[0] ?? null;
    const classes = (item) => {
      const attributes = item.attributes ?? [];
      const at = attributes.indexOf('class');
      return at === -1 ? [] : String(attributes[at + 1]).split(/\s+/);
    };
    const all = [];
    const walk = (item) => {
      if (!item) return;
      all.push(item);
      for (const child of item.children ?? []) walk(child);
      for (const root of item.shadowRoots ?? []) walk(root);
    };
    walk(shadow);
    const layer = all.find((item) => classes(item).includes('prism-guide')) ?? null;
    const entries = all.filter((item) => classes(item).includes('prism-guide__entry'));
    const labels = all
      .filter((item) => classes(item).includes('prism-guide__label'))
      .map((item) => (item.children ?? []).map((child) => child.nodeValue ?? '').join(''))
      .slice(0, 6);
    let plate = null;
    const firstPlate = all.find((item) => classes(item).includes('prism-guide__plate'));
    if (firstPlate) {
      try {
        const { object } = await this.send('DOM.resolveNode', {
          backendNodeId: firstPlate.backendNodeId,
          executionContextId: this.worldId,
          objectGroup: 'e2e',
        });
        const box = await this.send('Runtime.callFunctionOn', {
          objectId: object.objectId,
          functionDeclaration:
            'function () { const r = this.getBoundingClientRect(); const s = getComputedStyle(this); ' +
            'return { width: Math.round(r.width), height: Math.round(r.height), left: Math.round(r.left), ' +
            'top: Math.round(r.top), position: s.position, visibility: s.visibility, opacity: s.opacity }; }',
          returnByValue: true,
        });
        plate = box.result?.value ?? null;
      } catch (error) {
        plate = { error: error.message };
      }
    }
    await this.send('Runtime.releaseObjectGroup', { objectGroup: 'e2e' }).catch(() => {});
    return {
      host: true,
      shadowRootType: shadow?.shadowRootType ?? null,
      layer: layer !== null,
      entries: entries.length,
      labels,
      plate,
    };
  }

  /** @param {string} path where to write a PNG of the viewport */
  async screenshot(path) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(path, Buffer.from(data, 'base64'));
  }

  async close() {
    if (this.off !== null) this.off();
    if (this.targetId !== null) {
      await this.cdp.send('Target.closeTarget', { targetId: this.targetId }, undefined, 10000).catch(() => {});
    }
  }
}

// --- the checks --------------------------------------------------------------

/**
 * @param {string} status
 * @param {string} reason
 * @param {object} [evidence]
 * @returns {{status: string, reason: string, evidence: object}}
 */
const verdict = (status, reason, evidence = {}) => ({ status, reason, evidence });

/**
 * What PRISM showed and logged since `since`, for a reason line.
 * @param {SiteTab} tab
 * @param {object} counts the probe counts before the stroke
 * @param {number} since epoch ms
 * @returns {Promise<object>}
 */
async function strokeEvidence(tab, counts, since) {
  const banners = await tab.probe('since', 'banner', counts.banner);
  const menus = await tab.probe('since', 'contextmenu', counts.contextmenu);
  const pointer = await tab.probe('since', 'pointer', counts.pointer);
  const prism = tab.prismConsole.filter((entry) => entry.at >= since && entry.level !== 'info');
  const errors = tab.errors.filter((entry) => entry.at >= since);
  const engine = await tab.readEngineLog(since).catch(() => null);
  return { banners, menus, pointer, prism, errors, engine };
}

/**
 * @param {object} evidence from `strokeEvidence`
 * @returns {string} what the evidence says, briefly
 */
function evidenceLine(evidence) {
  const parts = [];
  const downs = evidence.pointer.filter((entry) => entry.type === 'pointerdown');
  if (downs.length === 0) parts.push('no right pointerdown reached window capture');
  else if (downs.some((entry) => entry.prevented)) parts.push('pointerdown default-prevented');
  if (downs.length > 0 && !evidence.pointer.some((entry) => entry.type === 'pointerup')) {
    parts.push('the release never reached this frame (no pointerup at window capture)');
  }
  // Only the moves after the press: the hover before it has no button down.
  const pressAt = evidence.pointer.findIndex((entry) => entry.type === 'pointerdown');
  const moves = evidence.pointer.slice(pressAt + 1).filter((entry) => entry.type === 'pointermove');
  const unheld = moves.filter((entry) => (entry.buttons & 2) === 0);
  parts.push(`${moves.length} pointermove(s)${unheld.length > 0 ? `, ${unheld.length} with the secondary button up` : ''}`);
  const other = evidence.pointer.filter((entry) => !/^(pointer|mouse)(down|up|move)$/.test(entry.type));
  if (other.length > 0) parts.push(`also: ${other.map((entry) => entry.type).join(', ')}`);
  if (Array.isArray(evidence.engine) && evidence.engine.length > 0) {
    const trail = evidence.engine
      .map((entry) => (entry.type === 'state' ? `${entry.to}(${entry.reason})` : entry.type))
      .join(' > ');
    parts.push(`PRISM engine log: ${trail}`);
  }
  if (evidence.menus.length === 0) parts.push('no contextmenu event');
  else parts.push(`contextmenu prevented=${evidence.menus.map((entry) => entry.prevented).join('/')}`);
  if (evidence.banners.length > 0) parts.push(`banner: ${evidence.banners.map((entry) => `${entry.tone} "${entry.text}"`).join('; ')}`);
  else parts.push('no PRISM banner');
  for (const entry of evidence.prism.slice(0, 2)) parts.push(`console.${entry.level}: ${entry.text.slice(0, 120)}`);
  for (const entry of evidence.errors.slice(0, 2)) parts.push(`${entry.kind}: ${entry.text.slice(0, 120)}`);
  return parts.join('; ');
}

/** (b), and the stroke half of (c): a page stroke, and did anything scroll. */
async function pageStroke(tab, { direction = 'D', holdMs = 0, onHold = null } = {}) {
  await tab.probe('clearSelection');
  const point = await tab.probe('pickPagePoint');
  if (!point) return { point: null, changes: [], evidence: null, held: null, baseline: null };
  const first = await tab.probe('scrollSnapshot');
  await delay(300);
  const baseline = await tab.probe('scrollSnapshot');
  const noisy = scrollChanges(first, baseline).map((change) => change.key);
  const { counts } = await tab.probe('state');
  const { held, startedAt } = await tab.stroke({ x: point.x, y: point.y, direction, holdMs, onHold });
  await delay(SCROLL_WAIT_MS);
  const after = await tab.probe('scrollSnapshot');
  const changes = scrollChanges(baseline, after, { noisy });
  const evidence = await strokeEvidence(tab, counts, startedAt);
  await tab.probe('resetScroll', baseline);
  await delay(400);
  return { point, changes, evidence, held, baseline };
}

async function checkPageScroll(tab) {
  const outcome = await pageStroke(tab, { direction: 'D' });
  if (outcome.point === null) return verdict(STATUS.NA, 'no plain page point in view (harness could not place the press)');
  const where = `press at ${outcome.point.x},${outcome.point.y} on ${outcome.point.element}`;
  if (outcome.changes.length > 0) {
    const moved = outcome.changes[0];
    return verdict(STATUS.PASS, `${moved.key} scrolled ${moved.from}->${moved.to} (${where})`, outcome);
  }
  // A page with no scroll range has nothing for page D to move; saying so is
  // the right answer, not a failure — but only when PRISM did say so.
  const page = (outcome.baseline ?? []).find((entry) => entry.key === 'page');
  const saidNothing = outcome.evidence.banners.some((entry) => /Nothing to scroll here/.test(entry.text));
  if (page !== undefined && page.range <= 1 && saidNothing) {
    return verdict(
      STATUS.NA,
      `page cannot scroll (scrollHeight - clientHeight = ${page.range}); PRISM answered "Nothing to scroll here" (${where})`,
      outcome,
    );
  }
  return verdict(STATUS.FAIL, `nothing scrolled (${where}, stroke ends on ${outcome.point.end}); ${evidenceLine(outcome.evidence)}`, outcome);
}

/**
 * (c). The hold ends in page U from the top of the page — "Already at the
 * top", which changes nothing — so the guided stroke runs a real command
 * without scrolling, and a site that walls the page after the first scroll
 * (a sign-up dialog) still gets (d) measured.
 */
async function checkGuide(tab) {
  const outcome = await pageStroke(tab, { direction: 'U', holdMs: HOLD_MS, onHold: () => tab.readGuide() });
  if (outcome.point === null) return verdict(STATUS.NA, 'no plain page point in view (harness could not place the press)');
  const guide = outcome.held ?? {};
  const where = `press at ${outcome.point.x},${outcome.point.y}`;
  const answered = outcome.evidence.banners.map((entry) => `"${entry.text}"`).join(', ') || 'no banner';
  const after = `then U: ${answered}`;
  if (guide.error) return verdict(STATUS.FAIL, `guide read failed: ${guide.error}`, outcome);
  if (!guide.host) {
    return verdict(STATUS.FAIL, `no [data-prism-guide-host] on <html> after ${HOLD_MS} ms (${where}); ${evidenceLine(outcome.evidence)}`, outcome);
  }
  if (!guide.layer || guide.entries === 0) {
    return verdict(
      STATUS.FAIL,
      `host present (${guide.shadowRootType} shadow) but no .prism-guide layer after ${HOLD_MS} ms (${where}); ${evidenceLine(outcome.evidence)}`,
      outcome,
    );
  }
  const plate = guide.plate && !guide.plate.error ? `${guide.plate.width}x${guide.plate.height} ${guide.plate.visibility}` : 'unmeasured';
  if (guide.plate && !guide.plate.error && (guide.plate.width === 0 || guide.plate.visibility === 'hidden')) {
    return verdict(STATUS.FAIL, `layer bloomed but first plate not visible (${plate})`, outcome);
  }
  return verdict(
    STATUS.PASS,
    `bloomed in ${guide.shadowRootType} shadow: ${guide.entries} arms [${guide.labels.join(', ')}], plate ${plate}; ${after}`,
    outcome,
  );
}

async function checkLink(tab) {
  await tab.probe('clearSelection');
  const search = await tab.probe('pickLink');
  const link = search.pick;
  if (!link) {
    const why = Object.entries(search.rejected)
      .filter(([, count]) => count > 0)
      .map(([reason, count]) => `${reason} ${count}`)
      .join(', ');
    return verdict(STATUS.NA, `no ordinary text link in view (${search.scanned} anchors; rejected: ${why})`, search);
  }
  const before = await tab.probe('state');
  const { startedAt } = await tab.stroke({ x: link.x, y: link.y, direction: 'D' });
  const created = await waitForNewPage(tab.run, startedAt, TAB_WAIT_MS);
  await delay(400);
  const evidence = await strokeEvidence(tab, before.counts, startedAt);
  const after = await tab.probe('state').catch(() => ({ href: '(page gone)' }));
  const navigated = after.href !== before.href;
  const label = `"${link.text}" -> ${link.href}`;
  if (created !== null) {
    const info = tab.run.targets.get(created.targetId) ?? created;
    await tab.cdp.send('Target.closeTarget', { targetId: created.targetId }).catch(() => {});
    const status = navigated ? STATUS.FAIL : STATUS.PASS;
    const tail = navigated ? `; but this tab also navigated to ${after.href}` : `; this tab stayed ${after.visibility}`;
    return verdict(status, `new tab ${info.url || '(url pending)'} for ${label}${tail}`, { link, created: info, evidence });
  }
  return verdict(
    STATUS.FAIL,
    `no new tab within ${TAB_WAIT_MS} ms for ${label}${navigated ? `; tab navigated to ${after.href}` : ''}; ${evidenceLine(evidence)}`,
    { link, evidence },
  );
}

async function checkShortClick(tab) {
  await tab.probe('clearSelection');
  const point = await tab.probe('pickPagePoint');
  if (!point) return verdict(STATUS.NA, 'no plain page point in view (harness could not place the press)');
  const first = await tab.probe('scrollSnapshot');
  await delay(300);
  const baseline = await tab.probe('scrollSnapshot');
  const noisy = scrollChanges(first, baseline).map((change) => change.key);
  const before = await tab.probe('state');
  const { startedAt } = await tab.stroke({ x: point.x, y: point.y, direction: 'D', distancePx: 4, steps: 2 });
  await delay(MENU_WAIT_MS);
  const created = await waitForNewPage(tab.run, startedAt, 1);
  const after = await tab.probe('scrollSnapshot');
  const changes = scrollChanges(baseline, after, { noisy });
  const evidence = await strokeEvidence(tab, before.counts, startedAt);
  const now = await tab.probe('state');
  const fired = [];
  if (changes.length > 0) fired.push(`${changes[0].key} scrolled`);
  if (evidence.banners.length > 0) fired.push(`banner "${evidence.banners[0].text}"`);
  if (created !== null) fired.push('a tab opened');
  if (now.href !== before.href) fired.push(`navigated to ${now.href}`);
  const menu = evidence.menus[0] ?? null;
  const facts = { point, changes, evidence };
  if (fired.length > 0) return verdict(STATUS.FAIL, `a command fired: ${fired.join(', ')}`, facts);
  if (menu === null) return verdict(STATUS.FAIL, `no command fired, but no contextmenu event reached the window; ${evidenceLine(evidence)}`, facts);
  if (menu.prevented) {
    return verdict(STATUS.FAIL, 'no command fired, but contextmenu was default-prevented (native menu suppressed by PRISM or the site)', facts);
  }
  return verdict(STATUS.PASS, `4 px right-click: no command, contextmenu not prevented (native menu free to open)`, facts);
}

/**
 * The first page target created at or after `since` that this tool did not create.
 * @returns {Promise<object | null>}
 */
async function waitForNewPage(run, since, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = run.created.find((entry) => entry.at >= since && entry.type === 'page' && !run.ownTargets.has(entry.targetId));
    if (found) {
      run.ownTargets.add(found.targetId);
      return found;
    }
    if (Date.now() >= deadline) return null;
    await delay(100);
  }
}

// --- one site ----------------------------------------------------------------

async function runSite(run, site) {
  const result = {
    site: site.name,
    url: site.url,
    startedAt: new Date().toISOString(),
    finalUrl: null,
    title: null,
    load: null,
    blocked: null,
    checks: {},
    prismConsole: [],
    errors: [],
    serviceWorker: [],
  };
  const swFrom = run.swLog.length;
  const tab = new SiteTab(run, site);
  try {
    await tab.open();
    result.load = await tab.navigate(site.url);
    await delay(SETTLE_MS);

    // (a) — the console line, cross-checked in the extension's own world.
    const deadline = Date.now() + LIVE_TIMEOUT_MS;
    let world = null;
    for (;;) {
      world = await tab.readPrismWorld();
      if ((tab.liveConsole.main && world?.live) || Date.now() >= deadline) break;
      await delay(250);
    }
    const methods = [];
    if (tab.liveConsole.main) methods.push('console line (Runtime.consoleAPICalled)');
    if (world?.live) methods.push('window.__prism.host in isolated world');
    const loadFailure = result.load.error ? `navigation error ${result.load.error}` : null;
    if (methods.length > 0) {
      result.checks.a = verdict(STATUS.PASS, `${methods.join(' + ')}; ${tab.liveConsole.subFrames} in-process sub-frame(s) also live`, {
        console: tab.liveConsole,
        world,
      });
    } else {
      const why = [loadFailure, world === null ? 'no PRISM isolated world in the main frame' : 'PRISM world present but host not live']
        .filter(Boolean)
        .concat(tab.prismConsole.filter((entry) => entry.level !== 'info').slice(0, 2).map((entry) => `console.${entry.level}: ${entry.text.slice(0, 160)}`))
        .concat(tab.errors.slice(0, 2).map((entry) => `${entry.kind}: ${entry.text.slice(0, 160)}`));
      result.checks.a = verdict(STATUS.FAIL, why.join('; '), { console: tab.liveConsole, world });
    }

    // Blocked? Then nothing on the page is touched.
    const info = await tab.probe('blockInfo');
    result.finalUrl = info.url;
    result.title = info.title;
    result.blocked = classifyBlock({ requestedUrl: site.url, ...info });
    result.overlay = info.overlay;
    result.page = await tab.probe('pageFacts');
    if (run.shotsDir !== null) await tab.screenshot(join(run.shotsDir, `${site.name}.png`)).catch(() => {});
    if (result.blocked !== null) {
      for (const check of CHECKS) if (check.key !== 'a') result.checks[check.key] = verdict(STATUS.SKIPPED, result.blocked);
    } else {
      // A wall can also arrive *because* of a step (a sign-up dialog after
      // the first scroll). Look again before every step and stop touching
      // the page the moment one is up. Order: the steps that never scroll
      // first, the scroll next, and the <= 10 px click last, because the
      // native menu it opens stays up until the tab closes.
      let previous = null;
      for (const [key, check] of [
        ['c', checkGuide],
        ['d', checkLink],
        ['b', checkPageScroll],
        ['e', checkShortClick],
      ]) {
        if (previous !== null && result.wallAfter === undefined) {
          const now = await tab.probe('blockInfo').catch(() => null);
          const wall = now === null ? null : classifyBlock({ requestedUrl: site.url, ...now });
          if (wall !== null) {
            result.wallAfter = { reason: `${wall} (appeared after (${previous}))`, overlay: now.overlay };
            if (run.shotsDir !== null) await tab.screenshot(join(run.shotsDir, `${site.name}-wall.png`)).catch(() => {});
          }
        }
        if (result.wallAfter !== undefined) {
          result.checks[key] = verdict(STATUS.SKIPPED, result.wallAfter.reason);
          continue;
        }
        try {
          result.checks[key] = await check(tab);
        } catch (error) {
          result.checks[key] = verdict(STATUS.FAIL, `harness error: ${error.message}`);
        }
        previous = key;
      }
    }
  } catch (error) {
    result.harnessError = error.message;
    for (const check of CHECKS) result.checks[check.key] ??= verdict(STATUS.FAIL, `harness error: ${error.message}`);
  } finally {
    result.prismConsole = tab.prismConsole;
    result.errors = tab.errors;
    result.serviceWorker = run.swLog.slice(swFrom);
    await tab.close();
    await delay(500);
  }
  return result;
}

// --- W-T39: the store screenshots --------------------------------------------

/** The guide shots are taken on the article the run starts with. */
const SHOT_SITE = SITES[0];
/** The Chrome Web Store screenshot size, CSS px at a device scale of 1. */
const SHOT_VIEWPORT = Object.freeze({ width: 1280, height: 800 });
/** Well past the 250 ms dwell, so the guide is fully bloomed. */
const SHOT_HOLD_MS = 700;
/** The article body, where the link and the selected word are taken from. */
const SHOT_BODY = '#mw-content-text';
const SHOT_WORD = 'ergonomics';
const RATE_LIMIT_WAIT_MS = 60000;

/** The three shots, in order: file name, and the context the press must resolve to. */
export const GUIDE_SHOTS = Object.freeze([
  Object.freeze({ file: '1-page-guide.png', context: 'page' }),
  Object.freeze({ file: '2-link-guide.png', context: 'link' }),
  Object.freeze({ file: '3-selection-guide.png', context: 'selection' }),
]);

/**
 * One attempt at one guide shot: a fresh tab at 1280 x 800, a right press held
 * still on the chosen point until the guide blooms, a PNG of the viewport.
 * The tab is closed with the button still down, so no command runs and no
 * native menu opens. A wall is never touched.
 *
 * @param {object} run the run
 * @param {object} shot one of `GUIDE_SHOTS`
 * @param {string} path where the PNG goes
 * @returns {Promise<object>} what happened
 */
async function attemptGuideShot(run, shot, path) {
  const tab = new SiteTab(run, SHOT_SITE);
  const result = { file: shot.file, ok: false, reason: null };
  try {
    await tab.open();
    await tab.send('Emulation.setDeviceMetricsOverride', { ...SHOT_VIEWPORT, deviceScaleFactor: 1, mobile: false });
    await tab.navigate(SHOT_SITE.url);
    await delay(SETTLE_MS);
    const info = await tab.probe('blockInfo');
    if (info.httpStatus === 429) return { ...result, rateLimited: true, reason: 'HTTP 429' };
    const blocked = classifyBlock({ requestedUrl: SHOT_SITE.url, ...info });
    if (blocked !== null) return { ...result, reason: `${blocked} — not touched` };
    const deadline = Date.now() + LIVE_TIMEOUT_MS;
    let world = await tab.readPrismWorld();
    while (!(tab.liveConsole.main && world?.live) && Date.now() < deadline) {
      await delay(250);
      world = await tab.readPrismWorld();
    }
    if (!world?.live) return { ...result, reason: 'PRISM did not go live' };

    let point = null;
    if (shot.context === 'selection') {
      point = await tab.probe('selectWordForShot', SHOT_WORD, SHOT_BODY);
    } else {
      await tab.probe('clearSelection');
      point = shot.context === 'link' ? (await tab.probe('pickLink', SHOT_BODY)).pick : await tab.probe('pickPagePoint');
    }
    if (!point) return { ...result, reason: `no ${shot.context} point in view` };
    result.point = point;
    await tab.mouse({ type: 'mouseMoved', x: point.x, y: point.y, button: 'none', buttons: 0, pointerType: 'mouse' });
    await delay(60);
    await tab.mouse({ type: 'mousePressed', x: point.x, y: point.y, button: 'right', buttons: 2, clickCount: 1, pointerType: 'mouse' });
    await delay(SHOT_HOLD_MS);
    const guide = await tab.readGuide();
    const press = ((await tab.readEngineLog()) ?? []).filter((entry) => entry.type === 'press').at(-1);
    result.context = press?.context ?? null;
    result.labels = guide.labels;
    result.plate = guide.plate;
    if (!guide.layer || guide.entries === 0) return { ...result, reason: 'the guide did not bloom' };
    if (result.context !== shot.context) return { ...result, reason: `the press resolved as ${result.context}` };
    await tab.screenshot(path);
    return { ...result, ok: true, path };
  } catch (error) {
    return { ...result, reason: `harness error: ${error.message}` };
  } finally {
    await tab.close();
  }
}

/**
 * `--guide-shots=<folder>`: the three store screenshots, the guide fully
 * bloomed over Wikipedia's Fitts's law article. HTTP 429 waits a minute and
 * retries once, then gives up and says so.
 *
 * @param {object} run the run
 * @param {string} dir the folder
 * @returns {Promise<object[]>} one result per shot
 */
async function captureGuideShots(run, dir) {
  await mkdir(dir, { recursive: true });
  const results = [];
  for (const shot of GUIDE_SHOTS) {
    const path = join(dir, shot.file);
    let result = await attemptGuideShot(run, shot, path);
    if (result.rateLimited) {
      say(`  ${shot.file}: HTTP 429 — waiting ${RATE_LIMIT_WAIT_MS / 1000} s, then one retry`);
      await delay(RATE_LIMIT_WAIT_MS);
      result = await attemptGuideShot(run, shot, path);
      if (result.rateLimited) result.reason = 'HTTP 429 twice: rate-limited, not retried again';
    }
    results.push(result);
    const where = result.point ? ` at ${result.point.x},${result.point.y}${result.point.word ? ` on "${result.point.word}"` : ''}${result.point.text ? ` on "${result.point.text}"` : ''}` : '';
    const plate = result.plate && !result.plate.error ? `; first plate ${result.plate.width}x${result.plate.height}` : '';
    say(`${shot.file.padEnd(22)} ${result.ok ? 'SAVED ' : 'FAILED'} ${result.context ?? '-'}${where}${plate}${result.ok ? '' : ` — ${result.reason}`}`);
    if (result.labels) say(`${''.padEnd(22)} labels: ${result.labels.join(' | ')}`);
    await delay(500);
  }
  return results;
}

// --- W-T40: strokes that end over a cross-site frame -------------------------

/** How many times a page is scrolled to bring a cross-site frame into view. */
const FRAME_REVEAL_TRIES = 4;
const FRAME_REVEAL_WAIT_MS = 1500;

/**
 * The control: the frame shield off, in the extension's own isolated world
 * only — its `style.setProperty('pointer-events', 'none', …)` does nothing, so
 * the stroke runs exactly as W-T39 left it. The page's world, and every other
 * extension call, are untouched; `SHIELD_ON` puts the method back.
 */
const SHIELD_OFF =
  '(() => { const proto = CSSStyleDeclaration.prototype; if (!proto.__e2eSetProperty) { ' +
  'proto.__e2eSetProperty = proto.setProperty; proto.setProperty = function (name, value, priority) { ' +
  'if (name === "pointer-events" && value === "none") return undefined; ' +
  'return proto.__e2eSetProperty.call(this, name, value, priority); }; } return true; })()';
const SHIELD_ON =
  '(() => { const proto = CSSStyleDeclaration.prototype; if (proto.__e2eSetProperty) { ' +
  'proto.setProperty = proto.__e2eSetProperty; delete proto.__e2eSetProperty; } return true; })()';

/** @param {object | null} style a `frameStyle` @returns {string} it, briefly */
const styleText = (style) =>
  style === null || style === undefined
    ? '(gone)'
    : style.value === ''
      ? `unset${style.hasStyle ? '' : ', no style attribute'}`
      : `${style.value}${style.priority ? ` !${style.priority}` : ''}`;

/**
 * One right-button stroke from `pick`, its last move over the frame, the
 * release there. Reads the frame's inline style before, with the button still
 * down at the end point, and after; and PRISM's own engine log for the stroke.
 *
 * @param {SiteTab} tab the tab
 * @param {object} pick from `pickFrameStroke`
 * @returns {Promise<object>} what happened
 */
async function frameStroke(tab, pick) {
  await tab.probe('clearSelection');
  const before = await tab.probe('frameStyle', pick.key);
  const lastSeq = ((await tab.readEngineLog()) ?? []).reduce((max, entry) => Math.max(max, Number(entry.seq) || 0), 0);
  const first = await tab.probe('scrollSnapshot');
  await delay(300);
  const baseline = await tab.probe('scrollSnapshot');
  const noisy = scrollChanges(first, baseline).map((change) => change.key);
  const { counts } = await tab.probe('state');
  const { last, startedAt } = await tab.stroke({
    x: pick.x,
    y: pick.y,
    direction: pick.direction,
    beforeRelease: async () => ({
      style: await tab.probe('frameStyle', pick.key),
      hit: await tab.probe('hitAt', pick.x, pick.endY),
    }),
  });
  await delay(SCROLL_WAIT_MS);
  const after = await tab.probe('scrollSnapshot');
  const changes = scrollChanges(baseline, after, { noisy });
  const evidence = await strokeEvidence(tab, counts, startedAt);
  const styleAfter = await tab.probe('frameStyle', pick.key);
  const engine = ((await tab.readEngineLog()) ?? []).filter((entry) => Number(entry.seq) > lastSeq);
  await tab.probe('resetScroll', baseline);
  await delay(400);
  return {
    before,
    during: last,
    after: styleAfter,
    changes,
    evidence,
    match: engine.find((entry) => entry.type === 'match') ?? null,
    execute: engine.find((entry) => entry.type === 'execute') ?? null,
  };
}

/** @param {object} outcome from `frameStroke` @returns {boolean} whether PRISM ran a command for it */
const ranCommand = (outcome) =>
  (outcome.match?.status === 'exact' && outcome.execute?.executed !== false) || outcome.changes.length > 0;

/**
 * One site: load it, find a cross-site frame in view (scrolling to one if
 * needed), stroke onto it with the shield on, then the control with it off.
 *
 * @param {object} run the run
 * @param {object} site one of `SITES`
 * @returns {Promise<object>} the result
 */
async function attemptFrameSite(run, site) {
  const tab = new SiteTab(run, site);
  const result = { site: site.name, url: site.url, status: STATUS.NA, reason: null };
  try {
    await tab.open();
    await tab.navigate(site.url);
    await delay(SETTLE_MS);
    const deadline = Date.now() + LIVE_TIMEOUT_MS;
    let world = await tab.readPrismWorld();
    while (!(tab.liveConsole.main && world?.live) && Date.now() < deadline) {
      await delay(250);
      world = await tab.readPrismWorld();
    }
    if (!world?.live) return { ...result, status: STATUS.FAIL, reason: 'PRISM did not go live' };
    const info = await tab.probe('blockInfo');
    const blocked = classifyBlock({ requestedUrl: site.url, ...info });
    if (blocked !== null) return { ...result, status: STATUS.SKIPPED, reason: `${blocked} — not touched` };

    let search = await tab.probe('pickFrameStroke');
    const reveals = [];
    for (let tries = 0; search.pick === null && tries < FRAME_REVEAL_TRIES; tries += 1) {
      const moved = await tab.probe('revealFrame', tries);
      if (moved === null) break;
      reveals.push(moved);
      await delay(FRAME_REVEAL_WAIT_MS);
      search = await tab.probe('pickFrameStroke');
    }
    Object.assign(result, { frameCount: search.count, frames: search.frames, reveals });
    const crossSite = search.frames.filter((frame) => frame.crossSite);
    if (search.pick === null) {
      return {
        ...result,
        reason:
          `no cross-site frame in view with a plain page point a 60 px stroke from which ends over it ` +
          `(${search.count} frame(s), ${crossSite.length} cross-site: ` +
          `${crossSite.slice(0, 3).map((frame) => `${frame.origin} ${frame.width}x${frame.height}`).join(', ') || 'none'})`,
      };
    }
    const { pick } = search;
    result.pick = pick;
    // A cross-site frame is its own renderer (site isolation): CDP lists it as an `iframe` target.
    result.oopif = [...run.targets.values()]
      .filter((target) => {
        if (target.type !== 'iframe') return false;
        try {
          return new URL(target.url).origin === pick.frame.origin;
        } catch {
          return false;
        }
      })
      .map((target) => target.url.slice(0, 140));

    const shielded = await frameStroke(tab, pick);
    result.shielded = shielded;
    const during = shielded.during?.style ?? null;
    const raised = during?.value === 'none' && during?.priority === 'important';
    const restored = JSON.stringify(shielded.after) === JSON.stringify(shielded.before);
    const ran = ranCommand(shielded);
    const command = shielded.match ? `${shielded.match.context} ${shielded.match.tokens} -> ${shielded.match.command} (${shielded.match.status})` : 'no match';
    const moved = shielded.changes.length > 0 ? `; ${shielded.changes[0].key} scrolled ${shielded.changes[0].from}->${shielded.changes[0].to}` : '';
    result.reason =
      `${pick.frame.element} ${pick.frame.origin} ${pick.frame.width}x${pick.frame.height}` +
      `${result.oopif.length > 0 ? ' (out-of-process iframe target)' : ' (no iframe target seen)'}; ` +
      `${pick.direction} from ${pick.x},${pick.y} on ${pick.element}, release at ${pick.x},${pick.endY} over the frame; ` +
      `inline pointer-events before: ${styleText(shielded.before)}, at the end point with the button down: ` +
      `${styleText(during)} (hit there: ${shielded.during?.hit ?? '?'}), after: ${styleText(shielded.after)}; ` +
      `PRISM: ${command}${moved}`;
    if (!ran) result.reason += `; ${evidenceLine(shielded.evidence)}`;
    result.status = ran && raised && restored ? STATUS.PASS : STATUS.FAIL;
    if (!raised) result.reason += '; FAIL: the frame was not shielded during the stroke';
    if (!restored) result.reason += '; FAIL: the inline value was not restored exactly';

    // The control, last: a lost release opens the ad frame's own menu, which
    // stays up until the tab closes.
    const off = await tab.evaluateInPrismWorld(SHIELD_OFF);
    if (off === true) {
      // The same stroke, if the frame is still where it was; ads move.
      const again = (await tab.probe('pickFrameStroke')).pick;
      const control = await frameStroke(tab, again?.key === pick.key ? again : pick);
      await tab.evaluateInPrismWorld(SHIELD_ON);
      result.control = control;
      result.controlReason = ranCommand(control)
        ? `ran anyway (${control.match?.command ?? 'scrolled'}); inline during: ${styleText(control.during?.style ?? null)}`
        : `lost — ${evidenceLine(control.evidence)}; inline during: ${styleText(control.during?.style ?? null)}`;
    } else {
      result.controlReason = 'not run: the extension world could not be reached';
    }
    return result;
  } catch (error) {
    return { ...result, status: STATUS.FAIL, reason: `harness error: ${error.message}` };
  } finally {
    await tab.close();
    await delay(500);
  }
}

/**
 * `--frame-strokes`: for each site, a stroke whose release is over a
 * cross-site frame, with the shield on (must run its command and put the
 * frame's inline style back exactly), then the same stroke with it off (the
 * control). Nothing is written to last-run.json.
 *
 * @param {object} run the run
 * @param {object[]} sites the sites
 * @returns {Promise<object[]>} one result per site
 */
async function runFrameStrokes(run, sites) {
  const results = [];
  for (const site of sites) {
    process.stdout.write(`${site.name.padEnd(14)} `);
    const result = await attemptFrameSite(run, site);
    results.push(result);
    say(`${result.status.padEnd(7)} ${result.reason}`);
    if (result.controlReason) say(`${''.padEnd(14)} control (shield off in the extension's world): ${result.controlReason}`);
  }
  return results;
}

// --- W-T42: the 1.1.0 release check ------------------------------------------

/** The one site the release check touches. */
const RELEASE_SITE = SITES[0];
/** Check 1's second tab: another Wikipedia article, opened, then closed. */
const RELEASE_SECOND_URL = 'https://en.wikipedia.org/wiki/Hick%27s_law';
/** The module the options page writes the settings with; imported read-only. */
const SETTINGS_MODULE_URL = pathToFileURL(join(EXTENSION_DIR, 'extension', 'settings.js')).href;
/** The options page, inside the extension (manifest `options_ui.page`). */
const OPTIONS_PATH = 'extension/options.html';
const RELEASE_TAB_WAIT_MS = 8000;
const SETTINGS_WAIT_MS = 8000;
const BOTTOM_WAIT_MS = 5000;
/** One segment of a two-token stroke: past the 34 px token threshold, inside the viewport. */
const SEGMENT_PX = 60;
/** CDP's modifier bit for Alt (`Input.dispatchMouseEvent` / `dispatchKeyEvent`). */
const ALT_MODIFIER = 1;
const ALT_KEY = Object.freeze({ key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, nativeVirtualKeyCode: 18, location: 1 });

/** Reads the extension world's `window.__prism.host.engine` (null when PRISM is off). */
const PRISM_ENGINE = 'const h = window.__prism && window.__prism.host; const e = h && h.engine;';
const ENGINE_LAST_SEQ =
  `(() => { ${PRISM_ENGINE} if (!e || typeof e.getLog !== "function") return null; ` +
  'const log = e.getLog(); return log.length > 0 ? log[log.length - 1].seq : -1; })()';
const ENGINE_THRESHOLDS =
  `(() => { ${PRISM_ENGINE} return e ? { moveThresholdPx: e.moveThresholdPx, tokenThresholdPx: e.tokenThresholdPx } : null; })()`;
const PRISM_LIVE = '(() => !!(window.__prism && window.__prism.host))()';

/**
 * @param {number} seq the last entry seen before a stroke
 * @returns {string} an expression for the engine's entries after it, `samples` left out, primitives only
 */
function engineSince(seq) {
  return (
    `(() => { ${PRISM_ENGINE} if (!e || typeof e.getLog !== "function") return null; ` +
    `return e.getLog().filter((entry) => entry.seq > ${Number(seq)} && entry.type !== "samples").map((entry) => { ` +
    'const out = {}; for (const [k, v] of Object.entries(entry)) { ' +
    'if (v === null || ["string", "number", "boolean"].includes(typeof v)) out[k] = v; ' +
    'else if (Array.isArray(v) && v.every((x) => typeof x === "string")) out[k] = v.join(","); } ' +
    'return out; }); })()'
  );
}

/** @param {Array<object> | null | undefined} entries from `engineSince` @returns {string} the stroke, briefly */
function engineTrail(entries) {
  if (!Array.isArray(entries)) return 'engine log unreadable (no live host)';
  if (entries.length === 0) return 'engine log: nothing';
  return `engine: ${entries
    .map((entry) => {
      if (entry.type === 'state') return entry.to;
      if (entry.type === 'token') return `token ${entry.token}`;
      if (entry.type === 'match') return `match ${entry.context} ${entry.tokens} -> ${entry.command}`;
      if (entry.type === 'no-match') return `no-match ${entry.context} [${entry.tokens ?? ''}]`;
      if (entry.type === 'execute') return `execute ${entry.command} executed=${entry.executed}`;
      if (entry.type === 'no-capture') return `no-capture ${Math.round(Number(entry.distancePx))} px`;
      return entry.type;
    })
    .join(' > ')}`;
}

/** @param {Array<object> | null | undefined} entries @returns {object | null} the first match or execute */
const commandIn = (entries) =>
  Array.isArray(entries) ? (entries.find((entry) => entry.type === 'match' || entry.type === 'execute') ?? null) : null;

/** @param {Array<object>} banners probe banner entries @returns {string} */
const bannerText = (banners) =>
  banners.length > 0 ? `banner ${banners.map((entry) => `"${entry.text}"`).join(', ')}` : 'no PRISM banner';

/**
 * A stroke through straight segments, as `Input.dispatchMouseEvent`
 * parameters: a hover, the press, the moves with the button held, the
 * release. No segments is a click in place.
 *
 * @param {object} options
 * @param {number} options.x press x, CSS px
 * @param {number} options.y press y, CSS px
 * @param {Array<[string, number]>} options.segments `[direction, px]`, in order
 * @param {number} [options.steps] move events per segment
 * @param {'right' | 'left'} [options.button]
 * @param {number} [options.modifiers] CDP modifier bits (Alt = 1)
 * @returns {{hover: object, press: object, moves: object[], release: object}}
 */
function segmentStroke({ x, y, segments, steps = 6, button = 'right', modifiers = 0 }) {
  const start = { x: Math.round(x), y: Math.round(y) };
  const held = button === 'left' ? 1 : 2;
  const points = [];
  let at = start;
  for (const [direction, distancePx] of segments) {
    const path = gesturePath({ x: at.x, y: at.y, direction, distancePx, steps });
    points.push(...path);
    at = path[path.length - 1];
  }
  const common = { pointerType: 'mouse', modifiers };
  return {
    hover: { type: 'mouseMoved', x: start.x, y: start.y, button: 'none', buttons: 0, ...common },
    press: { type: 'mousePressed', x: start.x, y: start.y, button, buttons: held, clickCount: 1, ...common },
    moves: points.map((point) => ({ type: 'mouseMoved', x: point.x, y: point.y, button, buttons: held, ...common })),
    release: { type: 'mouseReleased', x: at.x, y: at.y, button, buttons: 0, clickCount: 1, ...common },
  };
}

/**
 * Dispatch a `segmentStroke`, paced like `SiteTab.stroke`.
 * @returns {Promise<number>} when it started, epoch ms
 */
async function driveStroke(tab, events) {
  const startedAt = Date.now();
  await tab.mouse(events.hover);
  await delay(60);
  await tab.mouse(events.press);
  try {
    await delay(STEP_MS);
    for (const move of events.moves) {
      await tab.mouse(move);
      await delay(STEP_MS);
    }
  } finally {
    await tab.mouse(events.release);
  }
  return startedAt;
}

/**
 * The same, with the Alt key held around it: `rawKeyDown` before the hover,
 * `keyUp` after the release (`Input.dispatchKeyEvent`).
 * @returns {Promise<number>} when it started, epoch ms
 */
async function driveAltStroke(tab, events) {
  await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: ALT_MODIFIER, ...ALT_KEY });
  try {
    return await driveStroke(tab, events);
  } finally {
    await delay(STEP_MS);
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 0, ...ALT_KEY });
  }
}

/**
 * Every target the browser reports from now on: its type, browser context,
 * every URL it has had (a restored or incognito tab may start on about:blank)
 * and whether it is gone.
 *
 * @param {PipeCdp} cdp
 * @returns {{seen: Map<string, object>, off: () => void}}
 */
function trackTargets(cdp) {
  const seen = new Map();
  const off = cdp.on((event) => {
    if (event.sessionId !== undefined) return;
    const { method, params } = event;
    if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged') {
      const info = params.targetInfo;
      let entry = seen.get(info.targetId);
      if (entry === undefined) {
        entry = {
          targetId: info.targetId,
          at: Date.now(),
          created: method === 'Target.targetCreated',
          type: info.type,
          browserContextId: info.browserContextId ?? null,
          urls: [],
          destroyed: false,
        };
        seen.set(info.targetId, entry);
      }
      entry.type = info.type;
      entry.browserContextId = info.browserContextId ?? entry.browserContextId;
      if (info.url && !entry.urls.includes(info.url)) entry.urls.push(info.url);
    } else if (method === 'Target.targetDestroyed') {
      const entry = seen.get(params.targetId);
      if (entry !== undefined) entry.destroyed = true;
    }
  });
  return { seen, off };
}

/** @returns {Array<object>} page targets created since `since` that this tool did not make */
const newPages = (run, seen, since) =>
  [...seen.values()].filter(
    (entry) => entry.created && entry.at >= since && entry.type === 'page' && !run.ownTargets.has(entry.targetId),
  );

/**
 * @param {(entry: object) => boolean} predicate
 * @returns {Promise<object | null>} the first new page target that satisfies it, polled until `timeoutMs`
 */
async function waitForPage(run, seen, since, predicate, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = newPages(run, seen, since).find(predicate);
    if (found !== undefined) return found;
    if (Date.now() >= deadline) return null;
    await delay(100);
  }
}

/** @returns {Promise<boolean>} whether every one of `entries` was closed */
async function closePages(run, seen, entries) {
  for (const entry of entries) {
    run.ownTargets.add(entry.targetId);
    await run.browser.cdp.send('Target.closeTarget', { targetId: entry.targetId }, undefined, 10000).catch(() => {});
  }
  const deadline = Date.now() + 4000;
  while (entries.some((entry) => !seen.get(entry.targetId)?.destroyed) && Date.now() < deadline) await delay(100);
  return entries.every((entry) => seen.get(entry.targetId)?.destroyed === true);
}

/** @returns {boolean} whether two URLs are the same document (fragment and percent-encoding aside) */
function samePage(a, b) {
  try {
    const x = new URL(a);
    const y = new URL(b);
    return x.origin === y.origin && decodeURIComponent(x.pathname) === decodeURIComponent(y.pathname) && x.search === y.search;
  } catch {
    return false;
  }
}

/** @returns {Promise<number | null>} the browser window a target is in */
async function windowOf(run, targetId) {
  try {
    const { windowId } = await run.browser.cdp.send('Browser.getWindowForTarget', { targetId });
    return windowId;
  } catch {
    return null;
  }
}

/** @returns {Promise<object | null>} the first PRISM console line from `from` on whose text matches */
async function waitForConsole(tab, from, pattern, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const hit = tab.prismConsole.slice(from).find((entry) => entry.frame === 'main' && pattern.test(entry.text));
    if (hit !== undefined) return hit;
    if (Date.now() >= deadline) return null;
    await delay(100);
  }
}

/** @returns {Promise<{top: number, range: number, bottom: boolean}>} the page scroller, once it is at the bottom or the time is up */
async function waitForBottom(tab, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const now = await tab.probe('pageScroll');
    const bottom = now.range > 0 && now.top >= now.range - 2;
    if (bottom || Date.now() >= deadline) return { ...now, bottom };
    await delay(150);
  }
}

/** Back to `top` on the page scroller, and a moment for the page to settle. */
async function scrollBack(tab, top) {
  await tab.probe('resetScroll', [{ key: 'page', top }]);
  await delay(600);
}

/**
 * Run an expression in the extension's own context: its service worker
 * (attached at launch), else — if no worker answers — its options page, in a
 * tab of its own that is closed again at once.
 *
 * @returns {Promise<unknown>} the value
 */
async function evaluateInExtension(ctx, expression) {
  const { cdp } = ctx.run.browser;
  const params = { expression, awaitPromise: true, returnByValue: true };
  const valueOf = (answer) => {
    if (answer.exceptionDetails) {
      throw new Error(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text ?? 'evaluate failed');
    }
    return answer.result?.value;
  };
  for (const sessionId of [...ctx.run.swSessions].reverse()) {
    try {
      const value = valueOf(await cdp.send('Runtime.evaluate', params, sessionId, 10000));
      ctx.via = 'the service worker';
      return value;
    } catch {
      // That worker is gone; the next one, or the options page.
    }
  }
  const { targetId } = await cdp.send('Target.createTarget', { url: `chrome-extension://${ctx.run.extensionId}/${OPTIONS_PATH}` });
  ctx.run.ownTargets.add(targetId);
  try {
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const ready = { expression: 'typeof chrome === "object" && !!chrome.storage && !!chrome.storage.local', returnByValue: true };
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const answer = await cdp.send('Runtime.evaluate', ready, sessionId).catch(() => null);
      if (answer?.result?.value === true) break;
      await delay(250);
    }
    const value = valueOf(await cdp.send('Runtime.evaluate', params, sessionId, 10000));
    ctx.via = 'the options page';
    return value;
  } finally {
    await cdp.send('Target.closeTarget', { targetId }, undefined, 10000).catch(() => {});
    await ctx.tab.send('Page.bringToFront').catch(() => {});
  }
}

/**
 * Write the settings exactly as the options page does — `createSettingsStore`
 * from `settings.js`, over `chrome.storage.local` in the extension's context —
 * then wait for the page to say it applied them.
 *
 * @param {object} ctx the release check's context
 * @param {object} next the fields to change from the defaults
 * @param {RegExp} pattern the PRISM console line that shows the change applied
 * @returns {Promise<{settings: object, line: object | null}>}
 */
async function writeSettings(ctx, next, pattern) {
  const from = ctx.tab.prismConsole.length;
  const written = await ctx.store.write({ ...ctx.settingsModule.DEFAULT_SETTINGS, ...next });
  if (!written.ok) throw new Error(`the settings write failed: ${written.error}`);
  const line = await waitForConsole(ctx.tab, from, pattern, SETTINGS_WAIT_MS);
  await delay(400);
  return { settings: written.settings, line };
}

/** The content script's start line, with the thresholds it is running. */
const liveLine = (movePx, trackpad) =>
  new RegExp(
    `^\\[PRISM\\] live on this page — right-drag${trackpad ? ' \\(or Alt \\+ left-drag\\)' : ''} to gesture.*right-click of ${movePx} px or less`,
  );
const OFF_LINE = /^\[PRISM\] turned off on this site in PRISM's settings/;

/** A plain page point a stroke of `segments` can be drawn from without leaving the viewport. */
async function placePage(tab, segments) {
  await tab.probe('clearSelection');
  const point = await tab.probe('pickPagePoint');
  if (!point) return null;
  const facts = await tab.probe('pageFacts');
  let { x, y } = point;
  for (const [direction, px] of segments) {
    if (direction === 'L') x -= px;
    if (direction === 'R') x += px;
    if (direction === 'U') y -= px;
    if (direction === 'D') y += px;
    if (x < 8 || y < 8 || x > facts.innerWidth - 8 || y > facts.innerHeight - 8) return null;
  }
  return point;
}

/** What the page and PRISM showed for one stroke, read after it. */
async function afterStroke(tab, before, seq) {
  const banners = await tab.probe('since', 'banner', before.counts.banner);
  const menus = await tab.probe('since', 'contextmenu', before.counts.contextmenu);
  const alt = await tab.probe('since', 'alt', before.counts.alt);
  const engine = seq === null || seq === undefined ? null : await tab.evaluateInPrismWorld(engineSince(seq));
  const state = await tab.probe('state');
  return { banners, menus, alt, engine, navigated: state.href !== before.href ? state.href : null };
}

/** What a stroke left behind before it: probe counts, scroll, the engine's last entry. */
async function beforeStroke(tab) {
  const before = await tab.probe('state');
  const scroll = await tab.probe('pageScroll');
  const seq = await tab.evaluateInPrismWorld(ENGINE_LAST_SEQ);
  return { before, scroll, seq };
}

/** 1. Page D,L reopens the tab just closed. */
async function releaseReopen(ctx) {
  const { run, tab, seen } = ctx;
  const second = new SiteTab(run, { name: 'wikipedia-second', url: RELEASE_SECOND_URL });
  await second.open();
  let closedUrl = null;
  try {
    const load = await second.navigate(RELEASE_SECOND_URL);
    if (!load.loaded) return verdict(STATUS.FAIL, `harness: the second tab did not load (${load.error ?? 'no load event'})`);
    await delay(1500);
    closedUrl = (await run.browser.cdp.send('Target.getTargetInfo', { targetId: second.targetId })).targetInfo.url;
  } finally {
    // Target.closeTarget closes it the browser's own way (onto the recently-closed list).
    await second.close();
  }
  const closing = Date.now() + 5000;
  while (seen.get(second.targetId)?.destroyed !== true && Date.now() < closing) await delay(100);
  const gone = seen.get(second.targetId)?.destroyed === true;
  await tab.send('Page.bringToFront').catch(() => {});
  await delay(1000);

  const segments = [['D', SEGMENT_PX], ['L', SEGMENT_PX]];
  const point = await placePage(tab, segments);
  if (point === null) return verdict(STATUS.NA, 'harness could not place a page press with room for D then L');
  const { before, scroll, seq } = await beforeStroke(tab);
  const startedAt = await driveStroke(tab, segmentStroke({ x: point.x, y: point.y, segments }));
  const restored = await waitForPage(run, seen, startedAt, (entry) => entry.urls.some((url) => samePage(url, closedUrl)), RELEASE_TAB_WAIT_MS);
  await delay(500);
  const seen1 = await afterStroke(tab, before, seq);
  const others = newPages(run, seen, startedAt).filter((entry) => entry !== restored);
  const where = `D,L from ${point.x},${point.y}; ${engineTrail(seen1.engine)}; ${bannerText(seen1.banners)}`;
  let closedAgain = null;
  if (restored !== null) closedAgain = await closePages(run, seen, [restored]);
  if (others.length > 0) await closePages(run, seen, others);
  await tab.send('Page.bringToFront').catch(() => {});
  await scrollBack(tab, scroll.top);
  const closedNote = `closed ${closedUrl} with Target.closeTarget${gone ? '' : ' (no targetDestroyed seen)'}`;
  if (restored === null) {
    const extra = others.length > 0 ? `; other new page(s): ${others.map((entry) => entry.urls.join(' > ')).join(', ')}` : '';
    return verdict(STATUS.FAIL, `${closedNote}; no tab with that URL within ${RELEASE_TAB_WAIT_MS} ms; ${where}${extra}`);
  }
  return verdict(
    STATUS.PASS,
    `${closedNote}; it reappeared as a new page target (${restored.urls.join(' > ')}), closed again: ${closedAgain}; ${where}`,
  );
}

/**
 * The page targets in a non-default browser context since `since`, and
 * whether the expected one (`predicate`) came up within the wait.
 */
async function waitForIncognito(ctx, since, predicate) {
  const incognito = (entry) => entry.browserContextId !== null && entry.browserContextId !== ctx.defaultContextId;
  const found = await waitForPage(ctx.run, ctx.seen, since, (entry) => incognito(entry) && predicate(entry), RELEASE_TAB_WAIT_MS);
  await delay(500);
  const all = newPages(ctx.run, ctx.seen, since);
  return { found, incognito: all.filter(incognito), ordinary: all.filter((entry) => !incognito(entry)) };
}

/** @returns {Promise<string>} the window facts for a reason line */
async function windowNote(ctx, entry) {
  const theirs = await windowOf(ctx.run, entry.targetId);
  const ours = await windowOf(ctx.run, ctx.tab.targetId);
  if (theirs === null || ours === null) return 'window not readable';
  return theirs === ours ? `in this tab's own window ${ours} (not a new window)` : `in a new window ${theirs} (this tab's is ${ours})`;
}

/** 2. Page U,L opens a new incognito window. */
async function releaseIncognitoWindow(ctx) {
  const { run, tab, seen } = ctx;
  const segments = [['U', SEGMENT_PX], ['L', SEGMENT_PX]];
  const point = await placePage(tab, segments);
  if (point === null) return verdict(STATUS.NA, 'harness could not place a page press with room for U then L');
  const { before, scroll, seq } = await beforeStroke(tab);
  const startedAt = await driveStroke(tab, segmentStroke({ x: point.x, y: point.y, segments }));
  const { found, incognito, ordinary } = await waitForIncognito(ctx, startedAt, () => true);
  const after = await afterStroke(tab, before, seq);
  const where = `U,L from ${point.x},${point.y}; ${engineTrail(after.engine)}; ${bannerText(after.banners)}`;
  const windowFacts = found === null ? '' : await windowNote(ctx, found);
  const closed = incognito.length > 0 ? await closePages(run, seen, incognito) : null;
  if (ordinary.length > 0) await closePages(run, seen, ordinary);
  await tab.send('Page.bringToFront').catch(() => {});
  await scrollBack(tab, scroll.top);
  if (found === null) {
    const extra = ordinary.length > 0 ? `; but a page opened in the default context: ${ordinary.map((entry) => entry.urls.join(' > ')).join(', ')}` : '';
    return verdict(STATUS.FAIL, `no page target in a non-default browser context within ${RELEASE_TAB_WAIT_MS} ms; ${where}${extra}`);
  }
  const status = ordinary.length === 0 && after.navigated === null ? STATUS.PASS : STATUS.FAIL;
  const extra = ordinary.length > 0 ? `; FAIL: also a page in the default context` : after.navigated ? `; FAIL: this tab navigated to ${after.navigated}` : '';
  return verdict(
    status,
    `new page ${found.urls.join(' > ')} in browser context ${found.browserContextId.slice(0, 8)}… ` +
      `(default ${String(ctx.defaultContextId).slice(0, 8)}…), ${windowFacts}; closed again: ${closed}; ${where}${extra}`,
  );
}

/** 3. Link U,L opens that link in an incognito window. */
async function releaseLinkIncognito(ctx) {
  const { run, tab, seen } = ctx;
  await tab.probe('clearSelection');
  const search = await tab.probe('pickLink', SHOT_BODY);
  const link = search.pick;
  if (!link) return verdict(STATUS.NA, `no ordinary in-article text link in view (${search.scanned} anchors)`);
  if (link.x - SEGMENT_PX < 8 || link.y - SEGMENT_PX < 8) {
    return verdict(STATUS.NA, `harness could not place: the link at ${link.x},${link.y} has no room for U then L`);
  }
  const { before, scroll, seq } = await beforeStroke(tab);
  const segments = [['U', SEGMENT_PX], ['L', SEGMENT_PX]];
  const startedAt = await driveStroke(tab, segmentStroke({ x: link.x, y: link.y, segments }));
  const { found, incognito, ordinary } = await waitForIncognito(ctx, startedAt, (entry) =>
    entry.urls.some((url) => samePage(url, link.href)),
  );
  const after = await afterStroke(tab, before, seq);
  const where = `U,L from "${link.text}" at ${link.x},${link.y} -> ${link.href}; ${engineTrail(after.engine)}; ${bannerText(after.banners)}`;
  const windowFacts = found === null ? '' : await windowNote(ctx, found);
  const closed = incognito.length > 0 ? await closePages(run, seen, incognito) : null;
  if (ordinary.length > 0) await closePages(run, seen, ordinary);
  await tab.send('Page.bringToFront').catch(() => {});
  await scrollBack(tab, scroll.top);
  if (found === null) {
    const got = incognito.length > 0 ? `; incognito page(s) with other URLs: ${incognito.map((entry) => entry.urls.join(' > ')).join(', ')}` : '';
    const plain = ordinary.length > 0 ? `; page(s) in the default context: ${ordinary.map((entry) => entry.urls.join(' > ')).join(', ')}` : '';
    return verdict(STATUS.FAIL, `no incognito page target with the link's URL within ${RELEASE_TAB_WAIT_MS} ms; ${where}${got}${plain}`);
  }
  const status = ordinary.length === 0 && after.navigated === null ? STATUS.PASS : STATUS.FAIL;
  const extra = ordinary.length > 0 ? '; FAIL: also a page in the default context' : after.navigated ? `; FAIL: this tab navigated to ${after.navigated}` : '';
  return verdict(
    status,
    `incognito page ${found.urls.join(' > ')} in context ${found.browserContextId.slice(0, 8)}…, ${windowFacts}; ` +
      `closed again: ${closed}; this tab stayed put; ${where}${extra}`,
  );
}

/** @param {Array<object>} alt probe `alt` entries @returns {string} what the page saw of the Alt keyup */
const keyupNote = (alt) => {
  const keyup = alt.find((entry) => entry.type === 'keyup');
  return keyup === undefined ? 'no Alt keyup reached the page' : `Alt keyup defaultPrevented=${keyup.prevented}`;
};

/** 4. Trackpad mode: Alt + left-drag D scrolls to the bottom; a short Alt+click runs nothing. */
async function releaseTrackpad(ctx) {
  const { run, tab, seen } = ctx;
  const applied = await writeSettings(ctx, { trackpadMode: true }, liveLine(10, true));
  if (applied.line === null) {
    return verdict(STATUS.FAIL, `trackpadMode written via ${ctx.via}, but no "live … (or Alt + left-drag)" restart line within ${SETTINGS_WAIT_MS} ms`);
  }
  const notes = [`applied live via ${ctx.via} (restart line "(or Alt + left-drag)")`];
  const failures = [];

  // The drag: Alt + left button, 60 px down, the Alt bit on every mouse event.
  const segments = [['D', SEGMENT_PX]];
  const point = await placePage(tab, segments);
  if (point === null) return verdict(STATUS.NA, 'harness could not place a page press with room for D');
  const drag = await beforeStroke(tab);
  await driveAltStroke(tab, segmentStroke({ x: point.x, y: point.y, segments, button: 'left', modifiers: ALT_MODIFIER }));
  const bottom = await waitForBottom(tab, BOTTOM_WAIT_MS);
  await delay(200);
  const dragged = await afterStroke(tab, drag.before, drag.seq);
  const click = dragged.alt.find((entry) => entry.type === 'click');
  notes.push(
    `Alt+left drag D from ${point.x},${point.y} on ${point.element}: page ${drag.scroll.top}->${bottom.top} of ${bottom.range}` +
      `${bottom.bottom ? ' (bottom)' : ' (NOT the bottom)'}; ${engineTrail(dragged.engine)}; ${keyupNote(dragged.alt)}` +
      `${click ? `; its click defaultPrevented=${click.prevented}` : '; no click event'}`,
  );
  if (!bottom.bottom) failures.push('the Alt drag did not scroll to the bottom');
  if (dragged.navigated) failures.push(`the drag navigated to ${dragged.navigated}`);
  await scrollBack(tab, drag.scroll.top);

  // The short Alt+click: press and release in place.
  const spot = await placePage(tab, []);
  if (spot === null) {
    failures.push('harness could not place the Alt+click');
  } else {
    const tap = await beforeStroke(tab);
    const startedAt = await driveAltStroke(tab, segmentStroke({ x: spot.x, y: spot.y, segments: [], button: 'left', modifiers: ALT_MODIFIER }));
    await delay(MENU_WAIT_MS);
    const tapped = await afterStroke(tab, tap.before, tap.seq);
    const now = await tab.probe('pageScroll');
    const opened = newPages(run, seen, startedAt);
    const fired = [];
    if (Math.abs(now.top - tap.scroll.top) >= 1) fired.push(`page scrolled ${tap.scroll.top}->${now.top}`);
    if (tapped.banners.length > 0) fired.push(bannerText(tapped.banners));
    if (commandIn(tapped.engine) !== null) fired.push('the engine matched/executed');
    if (opened.length > 0) fired.push(`a page opened (${opened.map((entry) => entry.urls.join(' > ')).join(', ')})`);
    if (tapped.navigated) fired.push(`navigated to ${tapped.navigated}`);
    if (opened.length > 0) await closePages(run, seen, opened);
    notes.push(
      `short Alt+click at ${spot.x},${spot.y}: ${fired.length === 0 ? 'no command' : `FIRED: ${fired.join(', ')}`}; ` +
        `${engineTrail(tapped.engine)}; ${keyupNote(tapped.alt)}`,
    );
    if (fired.length > 0) failures.push('the short Alt+click ran a command');
    await scrollBack(tab, tap.scroll.top);
  }
  notes.push("whether Chrome's own ⋮ menu highlights on the Alt release is NOT tested: CDP key events never reach Chrome's native menu handling");
  return verdict(failures.length === 0 ? STATUS.PASS : STATUS.FAIL, `${failures.length > 0 ? `${failures.join('; ')} — ` : ''}${notes.join('; ')}`);
}

/** 5. Sensitivity "larger": 30 px runs nothing, ~80 px runs page D. */
async function releaseSensitivity(ctx) {
  const { tab } = ctx;
  const applied = await writeSettings(ctx, { trackpadMode: false, sensitivity: 'larger' }, liveLine(20, false));
  if (applied.line === null) {
    return verdict(STATUS.FAIL, `sensitivity "larger" written via ${ctx.via}, but no "live … 20 px or less" restart line within ${SETTINGS_WAIT_MS} ms`);
  }
  const thresholds = await tab.evaluateInPrismWorld(ENGINE_THRESHOLDS);
  const notes = [`applied live via ${ctx.via}; engine thresholds ${thresholds?.moveThresholdPx} px arm / ${thresholds?.tokenThresholdPx} px token`];
  const failures = [];
  if (thresholds?.moveThresholdPx !== 20 || thresholds?.tokenThresholdPx !== 60) failures.push('the engine is not on 20 / 60 px');

  // 30 px as asked; 45 px too, because 30 px is under the standard 34 px
  // token threshold as well and so cannot tell the two settings apart.
  for (const distance of [30, 45, 80]) {
    const segments = [['D', distance]];
    const point = await placePage(tab, segments);
    if (point === null) {
      failures.push(`harness could not place the ${distance} px stroke`);
      continue;
    }
    const { before, scroll, seq } = await beforeStroke(tab);
    await driveStroke(tab, segmentStroke({ x: point.x, y: point.y, segments, steps: Math.max(3, Math.round(distance / 10)) }));
    const end = distance === 80 ? await waitForBottom(tab, BOTTOM_WAIT_MS) : await delay(SCROLL_WAIT_MS).then(() => tab.probe('pageScroll'));
    const after = await afterStroke(tab, before, seq);
    const ran = commandIn(after.engine);
    const moved = Math.abs(end.top - scroll.top) >= 1;
    const armed = Array.isArray(after.engine) && after.engine.some((entry) => entry.type === 'state' && entry.to === 'capturing');
    notes.push(
      `${distance} px D: ${ran ? `ran ${ran.command}` : 'no command'}, page ${scroll.top}->${end.top}, ` +
        `${armed ? 'armed' : 'not armed'}; ${engineTrail(after.engine)}`,
    );
    if (distance === 80) {
      if (!ran || !end.bottom) failures.push('80 px did not run page D to the bottom');
    } else if (ran || moved) {
      failures.push(`${distance} px ran a command`);
    }
    await scrollBack(tab, scroll.top);
  }
  return verdict(failures.length === 0 ? STATUS.PASS : STATUS.FAIL, `${failures.length > 0 ? `${failures.join('; ')} — ` : ''}${notes.join('; ')}`);
}

/** 6. A disabled site: listed, a right-drag D does nothing; unlisted again, D scrolls — all without a reload. */
async function releaseDisabledSite(ctx) {
  const { tab } = ctx;
  const host = new URL(RELEASE_SITE.url).hostname;
  const originBefore = await tab.probe('timeOrigin');
  const failures = [];
  const notes = [];

  const off = await writeSettings(ctx, { disabledSites: [host] }, OFF_LINE);
  const live = await tab.evaluateInPrismWorld(PRISM_LIVE);
  notes.push(`listed ${host} via ${ctx.via}: ${off.line ? '"turned off on this site" line' : 'NO "turned off" line'}, host live=${live}`);
  if (off.line === null) failures.push(`no "turned off" line within ${SETTINGS_WAIT_MS} ms`);
  const segments = [['D', SEGMENT_PX]];
  let point = await placePage(tab, segments);
  if (point === null) return verdict(STATUS.NA, 'harness could not place a page press with room for D');
  const quiet = await beforeStroke(tab);
  await tab.probe('shieldNextMenu', true);
  await driveStroke(tab, segmentStroke({ x: point.x, y: point.y, segments }));
  await delay(SCROLL_WAIT_MS);
  await tab.probe('shieldNextMenu', false);
  const stillTop = await tab.probe('pageScroll');
  const quietAfter = await afterStroke(tab, quiet.before, quiet.seq);
  const menu = quietAfter.menus[0];
  const menuNote =
    menu === undefined
      ? 'no contextmenu event'
      : `contextmenu fired, prevented before the harness=${menu.preventedBeforeHarness ?? '?'} (the native menu would open; the harness kept it down)`;
  notes.push(`right-drag D while listed: page ${quiet.scroll.top}->${stillTop.top}; ${bannerText(quietAfter.banners)}; ${menuNote}`);
  if (Math.abs(stillTop.top - quiet.scroll.top) >= 1) failures.push('the page scrolled while the site was listed');
  if (quietAfter.banners.length > 0) failures.push('PRISM answered while the site was listed');
  if (menu !== undefined && menu.preventedBeforeHarness === true) failures.push('the contextmenu was suppressed while the site was listed');
  await scrollBack(tab, quiet.scroll.top);

  const on = await writeSettings(ctx, { disabledSites: [] }, liveLine(10, false));
  notes.push(`unlisted again: ${on.line ? '"live on this page" line' : 'NO "live" line'}`);
  if (on.line === null) failures.push(`no "live" line within ${SETTINGS_WAIT_MS} ms of unlisting`);
  point = await placePage(tab, segments);
  if (point === null) {
    failures.push('harness could not place the second D');
  } else {
    const loud = await beforeStroke(tab);
    await driveStroke(tab, segmentStroke({ x: point.x, y: point.y, segments }));
    const end = await waitForBottom(tab, BOTTOM_WAIT_MS);
    const loudAfter = await afterStroke(tab, loud.before, loud.seq);
    notes.push(`right-drag D unlisted: page ${loud.scroll.top}->${end.top} of ${end.range}${end.bottom ? ' (bottom)' : ''}; ${engineTrail(loudAfter.engine)}`);
    if (!end.bottom) failures.push('D did not scroll to the bottom after unlisting');
    await scrollBack(tab, loud.scroll.top);
  }
  const originAfter = await tab.probe('timeOrigin');
  notes.push(originAfter === originBefore ? 'no reload (same document timeOrigin throughout)' : 'the page RELOADED');
  if (originAfter !== originBefore) failures.push('the page reloaded');
  return verdict(failures.length === 0 ? STATUS.PASS : STATUS.FAIL, `${failures.length > 0 ? `${failures.join('; ')} — ` : ''}${notes.join('; ')}`);
}

/** The six checks, in run order. */
const RELEASE_CHECKS = Object.freeze([
  Object.freeze({ id: 1, name: 'page D,L reopen closed tab', run: releaseReopen }),
  Object.freeze({ id: 2, name: 'page U,L new incognito window', run: releaseIncognitoWindow }),
  Object.freeze({ id: 3, name: 'link U,L open in incognito window', run: releaseLinkIncognito }),
  Object.freeze({ id: 4, name: 'trackpad mode (Alt + left-drag)', run: releaseTrackpad }),
  Object.freeze({ id: 5, name: 'sensitivity "larger"', run: releaseSensitivity }),
  Object.freeze({ id: 6, name: 'disabled site, applied live', run: releaseDisabledSite }),
]);

/** @param {object} entry a release-check result @returns {string} its printed line */
const releaseLine = (entry) => `${entry.id} ${entry.name.padEnd(34)} ${entry.status.padEnd(7)} ${entry.reason}`;

/**
 * `--release-check`: the six checks of what 1.1.0 added, on Wikipedia's
 * Fitts's law article only, one PASS / FAIL line each as it finishes. The
 * settings are put back to the defaults at the end, whatever happened.
 *
 * @param {object} run the run
 * @returns {Promise<{results: object[], restored: object | null, harnessError: string | null}>}
 */
async function runReleaseCheck(run) {
  const results = [];
  const tab = new SiteTab(run, RELEASE_SITE);
  const { seen, off } = trackTargets(run.browser.cdp);
  let ctx = null;
  let restored = null;
  let harnessError = null;
  const finish = (check, status, reason) => {
    const entry = { id: check.id, name: check.name, status, reason };
    results.push(entry);
    say(releaseLine(entry));
  };
  try {
    await tab.open();
    const load = await tab.navigate(RELEASE_SITE.url);
    await delay(SETTLE_MS);
    const deadline = Date.now() + LIVE_TIMEOUT_MS;
    let world = await tab.readPrismWorld();
    while (!(tab.liveConsole.main && world?.live) && Date.now() < deadline) {
      await delay(250);
      world = await tab.readPrismWorld();
    }
    const info = await tab.probe('blockInfo');
    say(`page         ${info.url} (${info.title}); load ${load.loadMs} ms${load.error ? `, ${load.error}` : ''}`);
    let stop = null;
    if (!world?.live) stop = { status: STATUS.FAIL, reason: 'PRISM did not go live on the article' };
    const blocked = classifyBlock({ requestedUrl: RELEASE_SITE.url, ...info });
    if (blocked !== null) stop = { status: STATUS.SKIPPED, reason: `${blocked} — not touched` };
    if (stop === null) {
      const { targetInfo } = await run.browser.cdp.send('Target.getTargetInfo', { targetId: tab.targetId });
      const settingsModule = await import(SETTINGS_MODULE_URL);
      ctx = { run, tab, seen, settingsModule, store: null, defaultContextId: targetInfo.browserContextId ?? null, via: null };
      const context = ctx;
      ctx.store = settingsModule.createSettingsStore({
        storage: {
          get: (key) => evaluateInExtension(context, `chrome.storage.local.get(${JSON.stringify(key)})`),
          set: async (items) => {
            await evaluateInExtension(context, `chrome.storage.local.set(${JSON.stringify(items)}).then(() => true)`);
          },
        },
      });
      say('');
    }
    for (const check of RELEASE_CHECKS) {
      if (stop === null && check.id > 1) {
        const now = await tab.probe('blockInfo').catch(() => null);
        const wall = now === null ? null : classifyBlock({ requestedUrl: RELEASE_SITE.url, ...now });
        if (wall !== null) stop = { status: STATUS.SKIPPED, reason: `${wall} (appeared before check ${check.id})` };
      }
      if (stop !== null) {
        finish(check, stop.status, stop.reason);
        continue;
      }
      let outcome;
      try {
        outcome = await check.run(ctx);
      } catch (error) {
        outcome = verdict(STATUS.FAIL, `harness error: ${error.message}`);
      }
      finish(check, outcome.status, outcome.reason);
    }
  } catch (error) {
    harnessError = error.message;
    for (const check of RELEASE_CHECKS) {
      if (!results.some((entry) => entry.id === check.id)) finish(check, STATUS.FAIL, `harness error: ${error.message}`);
    }
  } finally {
    if (ctx !== null) {
      const written = await ctx.store.write(ctx.settingsModule.DEFAULT_SETTINGS);
      const readBack = await ctx.store.read();
      restored = { ok: written.ok && readBack.ok, via: ctx.via, error: written.error ?? readBack.error, settings: readBack.settings };
    }
    off();
    await tab.close();
  }
  return { results, restored, harnessError };
}

// --- the run -----------------------------------------------------------------

/** @returns {{only: string[], headless: boolean, routes: string[], chrome: string | null, shots: string | null, guideShots: string | null, frameStrokes: boolean, releaseCheck: boolean}} */
function parseArgs(argv) {
  const options = {
    only: [],
    headless: false,
    routes: ['cdp', 'flag'],
    chrome: null,
    shots: null,
    guideShots: null,
    frameStrokes: false,
    releaseCheck: false,
  };
  for (const arg of argv) {
    if (arg === '--headless') options.headless = true;
    else if (arg === '--frame-strokes') options.frameStrokes = true;
    else if (arg === '--release-check') options.releaseCheck = true;
    else if (arg.startsWith('--guide-shots=')) options.guideShots = resolve(arg.slice(14));
    else if (arg.startsWith('--only=')) options.only = arg.slice(7).split(',').map((part) => part.trim()).filter(Boolean);
    else if (arg === '--route=flag') options.routes = ['flag'];
    else if (arg === '--route=cdp') options.routes = ['cdp'];
    else if (arg.startsWith('--chrome=')) options.chrome = arg.slice(9);
    else if (arg.startsWith('--shots=')) options.shots = resolve(arg.slice(8));
  }
  return options;
}

/** Follow the extension's service worker(s) and keep their console. */
function watchTargets(run) {
  const attaching = new Set();
  const attachWorker = async (info) => {
    if (run.extensionId === null || attaching.has(info.targetId)) return;
    if (info.type !== 'service_worker' || !info.url.startsWith(`chrome-extension://${run.extensionId}/`)) return;
    attaching.add(info.targetId);
    try {
      const { sessionId } = await run.browser.cdp.send('Target.attachToTarget', { targetId: info.targetId, flatten: true });
      run.swSessions.add(sessionId);
      await run.browser.cdp.send('Runtime.enable', {}, sessionId);
    } catch (error) {
      run.swLog.push({ at: Date.now(), level: 'harness', text: `could not attach to the service worker: ${error.message}` });
    }
  };
  run.attachWorker = attachWorker;
  run.browser.cdp.on((event) => {
    const { method, params, sessionId } = event;
    if (sessionId === undefined) {
      if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged') {
        const info = params.targetInfo;
        run.targets.set(info.targetId, info);
        if (method === 'Target.targetCreated') run.created.push({ at: Date.now(), targetId: info.targetId, type: info.type, url: info.url });
        attachWorker(info);
      } else if (method === 'Target.targetDestroyed') {
        run.targets.delete(params.targetId);
      }
      return;
    }
    if (!run.swSessions.has(sessionId)) return;
    if (method === 'Runtime.consoleAPICalled') {
      run.swLog.push({ at: Date.now(), level: params.type, text: formatArgs(params.args).slice(0, 400) });
    } else if (method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails ?? {};
      run.swLog.push({ at: Date.now(), level: 'exception', text: String(details.exception?.description ?? details.text).slice(0, 400) });
    }
  });
}

async function writeResults(report) {
  await writeFile(RESULT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const startedAt = new Date();
  const build = snapshotBuild();
  say(`PRISM live-site check — ${startedAt.toString()}`);
  say(`build        ${build.manifestName} ${build.manifestVersion}; newest file on disk ${build.newestFileModified}`);
  for (const problem of build.problems) say(`  WARNING (in-progress edit?) ${problem}`);

  const chromePath = options.chrome ?? findChrome(process.env, existsSync);
  if (chromePath === null || !existsSync(chromePath)) {
    process.stderr.write('e2e: Chrome was not found (pass --chrome=C:\\path\\to\\chrome.exe)\n');
    process.exitCode = 2;
    return;
  }
  const sites = options.only.length === 0 ? SITES : SITES.filter((site) => options.only.some((part) => site.name.includes(part)));

  const run = {
    browser: null,
    extensionId: null,
    build,
    targets: new Map(),
    created: [],
    ownTargets: new Set(),
    swSessions: new Set(),
    swLog: [],
    shotsDir: options.shots,
  };
  const report = {
    startedAt: startedAt.toISOString(),
    finishedAt: null,
    chrome: { path: chromePath, product: null },
    headless: options.headless,
    loadRoute: null,
    loadAttempts: [],
    extensionId: null,
    build,
    results: [],
  };

  const stop = async () => {
    await shutdown(run.browser);
    process.exit(2);
  };
  process.once('SIGINT', stop);

  try {
    const started = await startWithExtension({ chromePath, headless: options.headless, routes: options.routes });
    run.browser = started.browser;
    run.extensionId = started.extensionId;
    report.chrome.product = started.browser.version.product ?? null;
    report.loadRoute = started.route === 'cdp' ? 'CDP Extensions.loadUnpacked' : '--load-extension (DisableLoadExtensionCommandLineSwitch disabled)';
    report.loadAttempts = started.attempts;
    report.extensionId = started.extensionId;
    say(`chrome       ${report.chrome.product} (${options.headless ? 'headless' : 'windowed'}), throwaway profile`);
    say(`extension    ${started.extensionId} via ${report.loadRoute}`);

    watchTargets(run);
    await run.browser.cdp.send('Target.setDiscoverTargets', { discover: true });
    const { targetInfos = [] } = await run.browser.cdp.send('Target.getTargets');
    for (const info of targetInfos) {
      run.targets.set(info.targetId, info);
      run.ownTargets.add(info.targetId);
      await run.attachWorker(info);
    }
    await delay(1000);
    say('');

    // W-T39: the store screenshots instead of the checks. Nothing is written
    // to last-run.json, so the last check run's record stands.
    if (options.guideShots !== null) {
      const shots = await captureGuideShots(run, options.guideShots);
      if (shots.some((shot) => !shot.ok)) process.exitCode = 1;
      return;
    }

    // W-T40: strokes onto cross-site frames instead of the checks; likewise
    // nothing is written to last-run.json.
    if (options.frameStrokes) {
      const results = await runFrameStrokes(run, sites);
      const passed = results.filter((result) => result.status === STATUS.PASS).length;
      say('');
      say(`${results.length} sites; ${passed} PASS, ${results.filter((result) => result.status === STATUS.FAIL).length} FAIL, ` +
        `${results.length - passed - results.filter((result) => result.status === STATUS.FAIL).length} n/a or skipped`);
      if (results.some((result) => result.status === STATUS.FAIL)) process.exitCode = 1;
      return;
    }

    // W-T42: what 1.1.0 added, on Wikipedia only, instead of the checks;
    // likewise nothing is written to last-run.json.
    if (options.releaseCheck) {
      say(`release check — ${build.manifestName} ${build.manifestVersion} from src/ on ${RELEASE_SITE.url}`);
      const outcome = await runReleaseCheck(run);
      const count = (status) => outcome.results.filter((entry) => entry.status === status).length;
      say('');
      if (outcome.restored === null) say('settings     not restored: the run never reached the settings store');
      else {
        say(
          `settings     restored to the defaults via ${outcome.restored.via ?? '?'}, read back: ` +
            `${JSON.stringify(outcome.restored.settings)}${outcome.restored.ok ? '' : ` (FAILED: ${outcome.restored.error})`}`,
        );
      }
      say(
        `release check: ${outcome.results.length} checks; ${count(STATUS.PASS)} PASS, ${count(STATUS.FAIL)} FAIL, ` +
          `${outcome.results.length - count(STATUS.PASS) - count(STATUS.FAIL)} n/a or skipped`,
      );
      if (outcome.harnessError !== null) process.exitCode = 2;
      else if (count(STATUS.FAIL) > 0 || outcome.restored?.ok === false) process.exitCode = 1;
      return;
    }

    for (const site of sites) {
      process.stdout.write(`${site.name.padEnd(14)} ${site.url} … `);
      const result = await runSite(run, site);
      report.results.push(result);
      const line = result.blocked ?? CHECKS.map((check) => `${check.key}:${result.checks[check.key]?.status ?? '-'}`).join(' ');
      say(line);
      await writeResults({ ...report, finishedAt: null });
    }
  } catch (error) {
    report.harnessError = error.message;
    process.stderr.write(`e2e: ${error.message}\n`);
  } finally {
    process.off('SIGINT', stop);
    await shutdown(run.browser);
  }

  report.finishedAt = new Date().toISOString();
  await writeResults(report);

  say('');
  say(formatResultsTable(report.results));
  say('');
  for (const result of report.results) {
    say(`${result.site}  ${result.finalUrl ?? result.url}`);
    if (result.blocked) say(`   ${result.blocked} — not touched (title "${result.title}")`);
    for (const check of CHECKS) {
      const entry = result.checks[check.key];
      if (!entry || (result.blocked && check.key !== 'a')) continue;
      say(`   ${check.heading.padEnd(12)} ${entry.status.padEnd(7)} ${entry.reason}`);
    }
  }
  const totals = summarize(report.results);
  say('');
  say(`${totals.sites} sites, ${totals.blocked} blocked; ${totals.pass} pass, ${totals.fail} fail, ${totals.na} n/a or skipped`);
  say(`details      ${relative(PROJECT_ROOT, RESULT_PATH).split(sep).join('/')}`);
  if (report.harnessError) process.exitCode = 2;
  else if (totals.fail > 0) process.exitCode = 1;
}

const runDirectly =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly) {
  main();
}
