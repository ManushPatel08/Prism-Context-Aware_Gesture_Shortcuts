/**
 * Live-site check — the pure parts of `tools/e2e/helpers.mjs` (W-T37): the
 * CDP pipe framing, the right-drag geometry, the blocked-page rules, the
 * scroll diff, the launch flags and the printed table. The live run itself
 * (`npm run e2e:sites`) needs a browser and the network and is never run here.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHECKS,
  DIRECTION_VECTORS,
  FRAME_DELIMITER,
  STATUS,
  buildChromeArgs,
  classifyBlock,
  createFrameDecoder,
  encodeFrame,
  formatResultsTable,
  gesturePath,
  maxDisplacement,
  rightDragEvents,
  scrollChanges,
  summarize,
} from '../tools/e2e/helpers.mjs';

// --- pipe framing ------------------------------------------------------------

test('encodeFrame writes UTF-8 JSON followed by exactly one NUL', () => {
  const bytes = encodeFrame({ id: 1, method: 'Browser.getVersion', params: {} });
  assert.equal(bytes[bytes.length - 1], FRAME_DELIMITER);
  assert.equal(bytes.indexOf(FRAME_DELIMITER), bytes.length - 1);
  assert.deepEqual(JSON.parse(bytes.subarray(0, -1).toString('utf8')), {
    id: 1,
    method: 'Browser.getVersion',
    params: {},
  });
});

test('the decoder returns every frame a chunk completes, in order', () => {
  const decoder = createFrameDecoder();
  const chunk = Buffer.concat([encodeFrame({ id: 1 }), encodeFrame({ id: 2 }), encodeFrame({ id: 3 })]);
  assert.deepEqual(decoder.push(chunk).map((text) => JSON.parse(text).id), [1, 2, 3]);
  assert.equal(decoder.pendingBytes(), 0);
});

test('the decoder holds a partial frame until its NUL arrives', () => {
  const decoder = createFrameDecoder();
  const bytes = encodeFrame({ id: 7, result: { product: 'Chrome/157' } });
  assert.deepEqual(decoder.push(bytes.subarray(0, 10)), []);
  assert.equal(decoder.pendingBytes(), 10);
  assert.deepEqual(decoder.push(bytes.subarray(10, 20)), []);
  const frames = decoder.push(bytes.subarray(20));
  assert.equal(frames.length, 1);
  assert.deepEqual(JSON.parse(frames[0]), { id: 7, result: { product: 'Chrome/157' } });
  assert.equal(decoder.pendingBytes(), 0);
});

test('the decoder survives a multi-byte character split across chunks', () => {
  const decoder = createFrameDecoder();
  const bytes = encodeFrame({ text: 'PRISM — contextual gesture shortcuts →' });
  const dash = bytes.indexOf(0xe2); // first byte of the em dash
  assert.ok(dash > 0);
  assert.deepEqual(decoder.push(bytes.subarray(0, dash + 1)), []);
  const frames = decoder.push(bytes.subarray(dash + 1));
  assert.equal(JSON.parse(frames[0]).text, 'PRISM — contextual gesture shortcuts →');
});

test('the decoder splits a chunk that ends one frame and starts the next', () => {
  const decoder = createFrameDecoder();
  const first = encodeFrame({ id: 1 });
  const second = encodeFrame({ id: 2 });
  const joined = Buffer.concat([first, second]);
  const cut = first.length + 3;
  assert.deepEqual(decoder.push(joined.subarray(0, cut)).map((text) => JSON.parse(text).id), [1]);
  assert.equal(decoder.pendingBytes(), 3);
  assert.deepEqual(decoder.push(joined.subarray(cut)).map((text) => JSON.parse(text).id), [2]);
});

test('the decoder skips empty frames and accepts strings', () => {
  const decoder = createFrameDecoder();
  assert.deepEqual(decoder.push('\u0000\u0000{"id":4}\u0000'), ['{"id":4}']);
});

// --- gesture geometry --------------------------------------------------------

test('gesturePath steps evenly to exactly the requested distance', () => {
  const path = gesturePath({ x: 100, y: 200, direction: 'D', distancePx: 60, steps: 6 });
  assert.deepEqual(path, [
    { x: 100, y: 210 },
    { x: 100, y: 220 },
    { x: 100, y: 230 },
    { x: 100, y: 240 },
    { x: 100, y: 250 },
    { x: 100, y: 260 },
  ]);
});

test('gesturePath follows each direction vector', () => {
  for (const [direction, vector] of Object.entries(DIRECTION_VECTORS)) {
    const [end] = gesturePath({ x: 50, y: 50, direction, distancePx: 40, steps: 1 });
    assert.deepEqual(end, { x: 50 + vector.dx * 40, y: 50 + vector.dy * 40 }, direction);
  }
  assert.deepEqual(gesturePath({ x: 0, y: 100, direction: 'U', distancePx: 60, steps: 2 }), [
    { x: 0, y: 70 },
    { x: 0, y: 40 },
  ]);
});

test('gesturePath rejects a bad direction, distance or step count', () => {
  assert.throws(() => gesturePath({ x: 0, y: 0, direction: 'X' }), RangeError);
  assert.throws(() => gesturePath({ x: 0, y: 0, direction: 'D', distancePx: 0 }), RangeError);
  assert.throws(() => gesturePath({ x: 0, y: 0, direction: 'D', steps: 0 }), RangeError);
  assert.throws(() => gesturePath({ x: Number.NaN, y: 0, direction: 'D' }), TypeError);
});

test('rightDragEvents is hover, right press, held moves, right release', () => {
  const events = rightDragEvents({ x: 300.4, y: 400.6, direction: 'D', distancePx: 60, steps: 6 });
  assert.equal(events.length, 1 + 1 + 6 + 1);
  const [hover, press, ...rest] = events;
  const release = rest.pop();
  assert.deepEqual(
    { type: hover.type, buttons: hover.buttons, button: hover.button, x: hover.x, y: hover.y },
    { type: 'mouseMoved', buttons: 0, button: 'none', x: 300, y: 401 },
  );
  assert.equal(press.type, 'mousePressed');
  assert.equal(press.button, 'right');
  assert.equal(press.buttons, 2);
  assert.equal(press.clickCount, 1);
  assert.deepEqual([press.x, press.y], [300, 401]);
  for (const move of rest) {
    assert.equal(move.type, 'mouseMoved');
    assert.equal(move.buttons, 2);
    assert.equal(move.button, 'right');
  }
  assert.equal(release.type, 'mouseReleased');
  assert.equal(release.button, 'right');
  assert.equal(release.buttons, 0);
  assert.deepEqual([release.x, release.y], [300, 461]);
  assert.ok(events.every((event) => event.pointerType === 'mouse'));
});

test('a 60 px stroke clears the 34 px token; a 4 px click stays inside FR-02\'s 10 px', () => {
  const stroke = rightDragEvents({ x: 10, y: 10, direction: 'D', distancePx: 60, steps: 6 });
  assert.equal(maxDisplacement(stroke), 60);
  assert.ok(maxDisplacement(stroke) > 34);
  const click = rightDragEvents({ x: 10, y: 10, direction: 'D', distancePx: 4, steps: 2 });
  assert.equal(maxDisplacement(click), 4);
  assert.ok(maxDisplacement(click) <= 10);
  assert.equal(maxDisplacement([]), 0);
});

// --- blocked pages -----------------------------------------------------------

const ORDINARY = {
  requestedUrl: 'https://example.org/wiki/Page',
  url: 'https://example.org/wiki/Page',
  title: 'Page — Example',
  text: 'An ordinary article with plenty of words in it.',
  textLength: 40000,
  httpStatus: 200,
  overlay: null,
};

test('an ordinary page is not blocked', () => {
  assert.equal(classifyBlock(ORDINARY), null);
  assert.equal(classifyBlock({}), null);
});

test('a rate-limit answer is a bot check whatever the page says', () => {
  assert.equal(classifyBlock({ ...ORDINARY, httpStatus: 429 }), 'blocked: bot check (HTTP 429)');
});

test('a 403 or 503 is a bot check only on a short page', () => {
  assert.equal(classifyBlock({ ...ORDINARY, httpStatus: 403, textLength: 300 }), 'blocked: bot check (HTTP 403)');
  assert.equal(classifyBlock({ ...ORDINARY, httpStatus: 503, textLength: 300 }), 'blocked: bot check (HTTP 503)');
  assert.equal(classifyBlock({ ...ORDINARY, httpStatus: 403 }), null);
});

test('a challenge title, URL or short challenge page is a bot check', () => {
  assert.equal(classifyBlock({ ...ORDINARY, title: 'Just a moment...' }), 'blocked: bot check');
  // Reddit's interstitial: an ordinary URL, a long-enough page, the title gives it away.
  assert.equal(classifyBlock({ ...ORDINARY, title: 'Reddit - Prove your humanity' }), 'blocked: bot check');
  assert.equal(
    classifyBlock({ ...ORDINARY, url: 'https://example.org/errors/validateCaptcha?x=1' }),
    'blocked: bot check',
  );
  assert.equal(
    classifyBlock({ ...ORDINARY, text: 'Enter the characters you see below', textLength: 400 }),
    'blocked: bot check',
  );
});

test('a bot phrase deep inside a long ordinary page does not block it', () => {
  assert.equal(classifyBlock({ ...ORDINARY, text: 'A history of the CAPTCHA, and why.' }), null);
});

test('a consent wall is a large overlay with consent text, or a consent redirect', () => {
  const wall = { coverage: 0.9, text: 'We value your privacy. Accept all / Reject all' };
  assert.equal(classifyBlock({ ...ORDINARY, overlay: wall }), 'blocked: consent wall');
  assert.equal(
    classifyBlock({ ...ORDINARY, url: 'https://consent.example.org/?continue=x' }),
    'blocked: consent wall',
  );
});

test('a small cookie banner or a big app shell is not a wall', () => {
  assert.equal(classifyBlock({ ...ORDINARY, overlay: { coverage: 0.15, text: 'We use cookies. Accept all' } }), null);
  const shell = { coverage: 1, text: `Sign in ${'feed item '.repeat(400)}` };
  assert.equal(classifyBlock({ ...ORDINARY, overlay: shell }), null);
});

test('a login wall is a large overlay asking to sign in, or a redirect to a login page', () => {
  assert.equal(
    classifyBlock({ ...ORDINARY, overlay: { coverage: 0.8, text: 'Sign in to continue reading' } }),
    'blocked: login wall',
  );
  assert.equal(
    classifyBlock({ ...ORDINARY, url: 'https://example.org/ap/signin?return=/' }),
    'blocked: login wall',
  );
  // A sign-up dialog's reCAPTCHA notice does not make it a bot check.
  const signUp = {
    coverage: 1,
    text: 'Join for free. Your email. Create account. This site is protected by reCAPTCHA and the Google Privacy Policy.',
  };
  assert.equal(classifyBlock({ ...ORDINARY, overlay: signUp }), 'blocked: login wall');
  // Asking for a login page is not being walled.
  assert.equal(
    classifyBlock({ ...ORDINARY, requestedUrl: 'https://example.org/login', url: 'https://example.org/login' }),
    null,
  );
});

// --- scrolling ---------------------------------------------------------------

test('scrollChanges reports what moved and ignores the noisy and the tiny', () => {
  const before = [
    { key: 'page', top: 0 },
    { key: 'div.list~1', top: 10 },
    { key: 'div.ticker~2', top: 0 },
  ];
  const after = [
    { key: 'page', top: 0.5 },
    { key: 'div.list~1', top: 900 },
    { key: 'div.ticker~2', top: 40 },
    { key: 'div.new~3', top: 120 },
  ];
  assert.deepEqual(scrollChanges(before, after, { noisy: ['div.ticker~2'] }), [
    { key: 'div.list~1', from: 10, to: 900 },
    { key: 'div.new~3', from: 0, to: 120 },
  ]);
  assert.deepEqual(scrollChanges(before, before), []);
  assert.deepEqual(scrollChanges(null, undefined), []);
});

// --- launch ------------------------------------------------------------------

test('buildChromeArgs: the CDP route uses the pipe, a fresh profile and no --load-extension', () => {
  const args = buildChromeArgs({ profileDir: 'C:\\Temp\\prism-e2e-abc' });
  for (const flag of [
    '--remote-debugging-pipe',
    '--enable-unsafe-extension-debugging',
    '--user-data-dir=C:\\Temp\\prism-e2e-abc',
    '--no-first-run',
    '--no-default-browser-check',
  ]) {
    assert.ok(args.includes(flag), flag);
  }
  assert.ok(!args.some((arg) => arg.startsWith('--load-extension')));
  assert.ok(!args.includes('--headless=new'));
  assert.equal(args[args.length - 1], 'about:blank');
});

test('buildChromeArgs: the flag route re-enables --load-extension with the folder', () => {
  const args = buildChromeArgs({ profileDir: 'P', route: 'flag', extensionPath: 'C:\\proj\\src', headless: true });
  assert.ok(args.includes('--disable-features=DisableLoadExtensionCommandLineSwitch'));
  assert.ok(args.includes('--load-extension=C:\\proj\\src'));
  assert.ok(args.includes('--headless=new'));
});

test('buildChromeArgs refuses to run without a profile or with an unknown route', () => {
  assert.throws(() => buildChromeArgs({}), TypeError);
  assert.throws(() => buildChromeArgs({ profileDir: 'P', route: 'other' }), RangeError);
  assert.throws(() => buildChromeArgs({ profileDir: 'P', route: 'flag' }), TypeError);
});

// --- the table ---------------------------------------------------------------

const RESULTS = [
  {
    site: 'example',
    blocked: null,
    checks: {
      a: { status: STATUS.PASS },
      b: { status: STATUS.PASS },
      c: { status: STATUS.FAIL },
      d: { status: STATUS.NA },
      e: { status: STATUS.PASS },
    },
  },
  {
    site: 'walled-site',
    blocked: 'blocked: consent wall',
    checks: { a: { status: STATUS.PASS }, b: { status: STATUS.SKIPPED } },
  },
];

test('formatResultsTable prints a header, a rule and one row per site', () => {
  const lines = formatResultsTable(RESULTS).split('\n');
  assert.equal(lines.length, 2 + RESULTS.length);
  for (const check of CHECKS) assert.ok(lines[0].includes(check.heading), check.heading);
  assert.match(lines[1], /^\| -+ \| -+/);
  assert.match(lines[2], /^\| example +\| PASS +\| PASS +\| FAIL +\| n\/a +\| PASS +\|$/);
  // A blocked site shows (a) and the reason, and nothing in (b)–(e).
  assert.match(lines[3], /^\| walled-site \| PASS +\| - +\| - +\| - +\| - +\| blocked: consent wall$/);
  // Every row lines up with the header.
  const width = lines[0].length;
  assert.equal(lines[1].length, width);
  assert.equal(lines[2].length, width);
});

test('summarize counts passes and failures, and leaves a blocked site\'s (b)–(e) out', () => {
  assert.deepEqual(summarize(RESULTS), { sites: 2, blocked: 1, pass: 4, fail: 1, na: 1 });
  assert.deepEqual(summarize([]), { sites: 0, blocked: 0, pass: 0, fail: 0, na: 0 });
});
