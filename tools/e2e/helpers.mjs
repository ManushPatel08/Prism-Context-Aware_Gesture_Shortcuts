/**
 * PRISM live-site check — the pure parts (W-T37).
 *
 * Everything here is a function of its arguments: no browser, no network, no
 * file system. `live-sites.mjs` does the process work and imports these, and
 * `tests/e2e-helpers.test.js` covers them, so the parts a live run cannot
 * check on its own (the pipe framing, the gesture geometry, the blocked-page
 * rules, the table) are tested in `npm test` like everything else.
 *
 *   encodeFrame / createFrameDecoder   CDP over --remote-debugging-pipe: JSON
 *                                      messages, each ended by one NUL byte
 *   gesturePath / rightDragEvents      the right-drag, as Input.dispatchMouseEvent
 *                                      parameters (trusted browser input)
 *   classifyBlock                      CAPTCHA / bot check / consent / login wall
 *   scrollChanges                      which scroller moved, and by how much
 *   buildChromeArgs                    the throwaway-profile launch flags
 *   formatResultsTable                 the printed per-site table
 */

/** The byte that ends one message on Chrome's debugging pipe. */
export const FRAME_DELIMITER = 0;

/** The five checks, in table order, with their column headings. */
export const CHECKS = Object.freeze([
  Object.freeze({ key: 'a', heading: '(a) loaded' }),
  Object.freeze({ key: 'b', heading: '(b) page D' }),
  Object.freeze({ key: 'c', heading: '(c) guide' }),
  Object.freeze({ key: 'd', heading: '(d) link D' }),
  Object.freeze({ key: 'e', heading: '(e) <=10px' }),
]);

/** The status words a check can end with. */
export const STATUS = Object.freeze({
  PASS: 'PASS',
  FAIL: 'FAIL',
  NA: 'n/a',
  SKIPPED: 'skipped',
});

/** Unit vectors for the four stroke directions (screen y grows downward). */
export const DIRECTION_VECTORS = Object.freeze({
  U: Object.freeze({ dx: 0, dy: -1 }),
  D: Object.freeze({ dx: 0, dy: 1 }),
  L: Object.freeze({ dx: -1, dy: 0 }),
  R: Object.freeze({ dx: 1, dy: 0 }),
});

// --- pipe framing ------------------------------------------------------------

/**
 * One CDP message as it goes down the pipe: UTF-8 JSON, then a NUL.
 *
 * @param {object} message the command object (`{ id, method, params, sessionId? }`)
 * @returns {Buffer} the bytes to write to fd 3
 */
export function encodeFrame(message) {
  return Buffer.concat([Buffer.from(JSON.stringify(message), 'utf8'), Buffer.from([FRAME_DELIMITER])]);
}

/**
 * A decoder for the bytes Chrome writes on fd 4. Chunks arrive at arbitrary
 * boundaries — mid-message, mid-UTF-8 sequence, several messages at once — so
 * bytes are held until a NUL closes a frame, and only then decoded.
 *
 * @returns {{push: (chunk: Buffer | Uint8Array | string) => string[], pendingBytes: () => number}}
 *   `push` returns every frame the chunk completed, in order (empty frames skipped)
 */
export function createFrameDecoder() {
  /** @type {Buffer[]} */
  let held = [];
  let heldLength = 0;

  return {
    push(chunk) {
      const bytes = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk);
      const frames = [];
      let start = 0;
      let end = bytes.indexOf(FRAME_DELIMITER, start);
      while (end !== -1) {
        const piece = bytes.subarray(start, end);
        const whole = heldLength > 0 ? Buffer.concat([...held, piece]) : piece;
        held = [];
        heldLength = 0;
        if (whole.length > 0) frames.push(whole.toString('utf8'));
        start = end + 1;
        end = bytes.indexOf(FRAME_DELIMITER, start);
      }
      if (start < bytes.length) {
        const rest = Buffer.from(bytes.subarray(start));
        held.push(rest);
        heldLength += rest.length;
      }
      return frames;
    },
    pendingBytes: () => heldLength,
  };
}

// --- gesture geometry --------------------------------------------------------

/**
 * The points a straight stroke passes through, origin excluded, evenly spaced
 * and rounded to whole CSS pixels; the last point is exactly `distancePx` away.
 *
 * @param {object} options
 * @param {number} options.x origin x, CSS px
 * @param {number} options.y origin y, CSS px
 * @param {'U' | 'D' | 'L' | 'R'} options.direction stroke direction
 * @param {number} [options.distancePx] total length (default 60)
 * @param {number} [options.steps] how many move events (default 6)
 * @returns {Array<{x: number, y: number}>}
 */
export function gesturePath({ x, y, direction, distancePx = 60, steps = 6 } = {}) {
  const vector = DIRECTION_VECTORS[direction];
  if (vector === undefined) throw new RangeError(`gesturePath: unknown direction ${String(direction)}`);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('gesturePath: x and y must be finite');
  if (!Number.isFinite(distancePx) || distancePx <= 0) {
    throw new RangeError('gesturePath: distancePx must be a positive number');
  }
  if (!Number.isInteger(steps) || steps < 1) throw new RangeError('gesturePath: steps must be a positive integer');
  const points = [];
  for (let step = 1; step <= steps; step += 1) {
    const travelled = (distancePx * step) / steps;
    points.push({
      x: Math.round(x + vector.dx * travelled),
      y: Math.round(y + vector.dy * travelled),
    });
  }
  return points;
}

/**
 * A right-button stroke as `Input.dispatchMouseEvent` parameter objects, in
 * dispatch order: a hover at the origin, the press (`button: 'right',
 * buttons: 2`), the moves with the button held (`buttons: 2`), the release.
 * The caller decides the timing between them (and where to hold still).
 *
 * @param {object} options as for `gesturePath`
 * @returns {Array<object>} the event parameters
 */
export function rightDragEvents(options = {}) {
  const x = Math.round(options.x);
  const y = Math.round(options.y);
  const path = gesturePath({ ...options, x, y });
  const last = path[path.length - 1];
  return [
    { type: 'mouseMoved', x, y, button: 'none', buttons: 0, pointerType: 'mouse' },
    { type: 'mousePressed', x, y, button: 'right', buttons: 2, clickCount: 1, pointerType: 'mouse' },
    ...path.map((point) => ({
      type: 'mouseMoved',
      x: point.x,
      y: point.y,
      button: 'right',
      buttons: 2,
      pointerType: 'mouse',
    })),
    { type: 'mouseReleased', x: last.x, y: last.y, button: 'right', buttons: 0, clickCount: 1, pointerType: 'mouse' },
  ];
}

/**
 * The farthest any event in a sequence lands from the press, CSS px. FR-02's
 * gate is decided on this distance (≤ 10 px opens the native menu).
 *
 * @param {Array<{type: string, x: number, y: number}>} events from `rightDragEvents`
 * @returns {number}
 */
export function maxDisplacement(events) {
  const press = events.find((event) => event.type === 'mousePressed');
  if (press === undefined) return 0;
  let farthest = 0;
  for (const event of events) {
    farthest = Math.max(farthest, Math.hypot(event.x - press.x, event.y - press.y));
  }
  return farthest;
}

// --- blocked pages -----------------------------------------------------------

/** Titles that only a bot check / challenge page carries. */
const BOT_TITLE = /just a moment|attention required|are you a robot|robot check|security check|captcha|access denied|verify you are human|prove your humanity|human verification|pardon our interruption|you('ve| have) been blocked/i;

/** Body phrases of a bot check. Only trusted when the page is short or the phrase is on a wall. */
const BOT_TEXT = /verify (that )?you('re| are) (a )?human|prove your humanity|performing security verification|verifies you are not a bot|are you a robot|not a robot|unusual traffic|too many requests|enter the characters you see|type the characters you see|complete the security check|checking (if the site connection is secure|your browser)|press (and|&) hold|blocked by network security|you('ve| have) been blocked|click the button below to continue shopping|solve the captcha|complete the captcha/i;

/** URLs a bot check redirects to. */
const BOT_URL = /captcha|\/sorry\/|cdn-cgi\/challenge|validatecaptcha|\/challenge/i;

/** URLs a consent wall redirects to. */
const CONSENT_URL = /^https?:\/\/consent\.|\/consent(\/|\?|$)|privacy-?gate/i;

/** URLs a login wall redirects to. */
const LOGIN_URL = /\/login|\/signin|\/sign-in|\/ap\/signin|accounts\.google\.|\/account\/register/i;

/** Text on a consent wall. */
const CONSENT_TEXT = /cookie|consent|before you continue|privacy choices|we value your privacy|accept all|reject all|manage (your )?preferences/i;

/** Text on a login wall. */
const LOGIN_TEXT = /\bsign in\b|\blog ?in\b|\bsign up\b|create (an |your )?account/i;

/** A page whose whole text is shorter than this is short enough that a bot phrase in it is the page. */
export const SHORT_PAGE_CHARS = 2500;

/** An overlay covering at least this fraction of the viewport is a wall, not a banner. */
export const WALL_COVERAGE = 0.5;

/** An overlay with more text than this is the site's own app shell, not a wall. */
export const WALL_MAX_TEXT = 1500;

/**
 * Whether a loaded page is a CAPTCHA, bot check, consent wall or login wall —
 * in which case the run must not touch it (W-T37's rules) — and which.
 *
 * @param {object} page what the probe read
 * @param {string} page.requestedUrl the URL the run asked for
 * @param {string} page.url where the page ended up
 * @param {string} [page.title] `document.title`
 * @param {string} [page.text] the start of `document.body.innerText`
 * @param {number} [page.textLength] the full `innerText` length
 * @param {number | null} [page.httpStatus] the document's HTTP status, when exposed
 * @param {{coverage: number, text: string} | null} [page.overlay] the largest
 *   fixed / modal element over the viewport, if any
 * @returns {string | null} `'blocked: bot check'` (with the status when it was
 *   an HTTP refusal), `'blocked: consent wall'`, `'blocked: login wall'`, or
 *   null when the page is ordinary
 */
export function classifyBlock({
  requestedUrl = '',
  url = '',
  title = '',
  text = '',
  textLength,
  httpStatus = null,
  overlay = null,
} = {}) {
  const length = Number.isFinite(textLength) ? textLength : String(text).length;
  // A rate-limit answer is a refusal whatever it says; a 403 / 503 only when
  // the page is too short to be the site itself.
  if (httpStatus === 429) return 'blocked: bot check (HTTP 429)';
  if ((httpStatus === 403 || httpStatus === 503) && length < SHORT_PAGE_CHARS) {
    return `blocked: bot check (HTTP ${httpStatus})`;
  }
  const moved = urlPath(url) !== urlPath(requestedUrl);
  const wall =
    overlay !== null &&
    typeof overlay === 'object' &&
    Number(overlay.coverage) >= WALL_COVERAGE &&
    String(overlay.text ?? '').length <= WALL_MAX_TEXT
      ? String(overlay.text ?? '')
      : null;

  if (BOT_TITLE.test(title)) return 'blocked: bot check';
  if (moved && BOT_URL.test(url)) return 'blocked: bot check';
  if (BOT_TEXT.test(text) && (length < SHORT_PAGE_CHARS || (wall !== null && BOT_TEXT.test(wall)))) {
    return 'blocked: bot check';
  }
  if (wall !== null && BOT_TEXT.test(wall)) return 'blocked: bot check';
  if (moved && CONSENT_URL.test(url)) return 'blocked: consent wall';
  if (wall !== null && CONSENT_TEXT.test(wall)) return 'blocked: consent wall';
  if (moved && LOGIN_URL.test(url) && !LOGIN_URL.test(requestedUrl)) return 'blocked: login wall';
  if (wall !== null && LOGIN_TEXT.test(wall)) return 'blocked: login wall';
  return null;
}

/**
 * @param {string} url any URL
 * @returns {string} host + path, lowercased, without a trailing slash; the input on failure
 */
function urlPath(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`.replace(/\/+$/, '').toLowerCase();
  } catch {
    return String(url);
  }
}

// --- scrolling ---------------------------------------------------------------

/**
 * Which scrollers moved between two snapshots. A key present in `noisy` (it
 * moved on its own while nobody touched the page — a ticker, a carousel) is
 * ignored, as is any change smaller than `minDeltaPx`.
 *
 * @param {Array<{key: string, top: number}>} before
 * @param {Array<{key: string, top: number}>} after
 * @param {object} [options]
 * @param {Iterable<string>} [options.noisy] keys to ignore
 * @param {number} [options.minDeltaPx] smallest change that counts (default 1)
 * @returns {Array<{key: string, from: number, to: number}>} in `after` order
 */
export function scrollChanges(before, after, { noisy = [], minDeltaPx = 1 } = {}) {
  const ignored = new Set(noisy);
  const earlier = new Map((before ?? []).map((entry) => [entry.key, Number(entry.top)]));
  const changes = [];
  for (const entry of after ?? []) {
    if (ignored.has(entry.key)) continue;
    const from = earlier.has(entry.key) ? earlier.get(entry.key) : 0;
    const to = Number(entry.top);
    if (Number.isFinite(from) && Number.isFinite(to) && Math.abs(to - from) >= minDeltaPx) {
      changes.push({ key: entry.key, from, to });
    }
  }
  return changes;
}

// --- launch ------------------------------------------------------------------

/**
 * Chrome's flags for the throwaway browser. Always a fresh `--user-data-dir`
 * and the debugging pipe; `route` picks how the extension gets in:
 *   - `'cdp'`  (default) `--enable-unsafe-extension-debugging`, then CDP
 *              `Extensions.loadUnpacked` once the browser is up
 *   - `'flag'` the fallback: re-enable `--load-extension` (off by default in
 *              branded Chrome since 137) and pass the folder on the command line
 *
 * @param {object} options
 * @param {string} options.profileDir the fresh profile folder
 * @param {'cdp' | 'flag'} [options.route]
 * @param {string} [options.extensionPath] required for `'flag'`
 * @param {boolean} [options.headless]
 * @param {{width: number, height: number}} [options.windowSize]
 * @returns {string[]}
 */
export function buildChromeArgs({
  profileDir,
  route = 'cdp',
  extensionPath = '',
  headless = false,
  windowSize = { width: 1280, height: 900 },
} = {}) {
  if (typeof profileDir !== 'string' || profileDir.length === 0) {
    throw new TypeError('buildChromeArgs: profileDir is required');
  }
  if (route !== 'cdp' && route !== 'flag') throw new RangeError(`buildChromeArgs: unknown route ${String(route)}`);
  if (route === 'flag' && (typeof extensionPath !== 'string' || extensionPath.length === 0)) {
    throw new TypeError('buildChromeArgs: the flag route needs extensionPath');
  }
  const args = [
    '--remote-debugging-pipe',
    '--enable-unsafe-extension-debugging',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-search-engine-choice-screen',
    // A covered or unfocused window must not throttle the page's timers: the
    // guide's 250 ms dwell and the smooth scroll are what is being measured.
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--mute-audio',
    '--lang=en-US',
    `--window-size=${windowSize.width},${windowSize.height}`,
  ];
  if (route === 'flag') {
    args.push('--disable-features=DisableLoadExtensionCommandLineSwitch', `--load-extension=${extensionPath}`);
  }
  if (headless) args.push('--headless=new');
  args.push('about:blank');
  return args;
}

// --- the table ---------------------------------------------------------------

/**
 * @param {string} text
 * @param {number} width
 * @returns {string} `text` padded (or cut, with an ellipsis) to `width`
 */
function fit(text, width) {
  const value = String(text);
  if (value.length <= width) return value.padEnd(width);
  return `${value.slice(0, Math.max(0, width - 1))}…`;
}

/**
 * The printed results: one row per site, one column per check, and the
 * blocked reason in place of the checks for a site that was not touched.
 *
 * @param {Array<{site: string, blocked?: string | null, checks?: Record<string, {status: string}>}>} results
 * @returns {string} the table, newline-separated, no trailing newline
 */
export function formatResultsTable(results) {
  const siteWidth = Math.max(4, ...results.map((result) => String(result.site).length));
  const widths = CHECKS.map((check) => Math.max(check.heading.length, 7));
  const header = [fit('Site', siteWidth), ...CHECKS.map((check, index) => fit(check.heading, widths[index]))];
  const rule = header.map((cell) => '-'.repeat(cell.length));
  const rows = results.map((result) => {
    const checks = result.checks ?? {};
    const cells = CHECKS.map((check, index) => {
      if (check.key !== 'a' && result.blocked) return fit('-', widths[index]);
      return fit(checks[check.key]?.status ?? '-', widths[index]);
    });
    const tail = result.blocked ? ` ${result.blocked}` : '';
    return `| ${[fit(result.site, siteWidth), ...cells].join(' | ')} |${tail}`;
  });
  return [`| ${header.join(' | ')} |`, `| ${rule.join(' | ')} |`, ...rows].join('\n');
}

/**
 * Totals across a run.
 *
 * @param {Array<{blocked?: string | null, checks?: Record<string, {status: string}>}>} results
 * @returns {{sites: number, blocked: number, pass: number, fail: number, na: number}}
 */
export function summarize(results) {
  const totals = { sites: results.length, blocked: 0, pass: 0, fail: 0, na: 0 };
  for (const result of results) {
    if (result.blocked) totals.blocked += 1;
    for (const check of CHECKS) {
      if (check.key !== 'a' && result.blocked) continue;
      const status = result.checks?.[check.key]?.status;
      if (status === STATUS.PASS) totals.pass += 1;
      else if (status === STATUS.FAIL) totals.fail += 1;
      else totals.na += 1;
    }
  }
  return totals;
}
