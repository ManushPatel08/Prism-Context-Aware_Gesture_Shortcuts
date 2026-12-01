// One-off: PRISM's guide on Laws of UX's "Fitts's Law" page, for the talk slides.
// Reuses the project's e2e launcher (throwaway profile, extension loaded over CDP, headless).
// For each context: fresh tab, right press held still past the 250 ms dwell, PNG at 2x, plate boxes.
// The tab is closed with the button still down, so no command runs and no menu opens.
//   cd presentation/build && node capture-guide.mjs <out-dir>   (then: node deck-images.js <out-dir>)
import { launch, shutdown } from '../../tools/e2e/live-sites.mjs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { writeFile, mkdir } from 'node:fs/promises';

const CHROME = process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const EXT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
const PAGE = 'https://lawsofux.com/fittss-law/';
const OUT = process.argv[2];
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const sleep = 'const sleep = (ms) => new Promise((r) => setTimeout(r, ms));';
const SHOTS = [
  {
    name: 'page',
    want: 'page',
    prep: `(async () => { ${sleep} scrollTo(0, 0); getSelection().removeAllRanges(); await sleep(500);
      return { x: 610, y: 400 }; })()`,
  },
  {
    name: 'link',
    want: 'link',
    prep: `(async () => { ${sleep} getSelection().removeAllRanges();
      const a = [...document.querySelectorAll('a[href]')].find((e) => /Law on Wikipedia/.test(e.textContent));
      scrollTo(0, a.getBoundingClientRect().top + scrollY - 330); await sleep(600);
      const range = document.createRange(); range.selectNodeContents(a);
      const r = [...range.getClientRects()].find((q) => q.width > 20) ?? a.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`,
  },
  {
    name: 'selection',
    want: 'selection',
    prep: `(async () => { ${sleep}
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node = null; let n;
      while ((n = walker.nextNode())) {
        if (!/acquire a target/.test(n.nodeValue)) continue;
        const r = n.parentElement.getBoundingClientRect();
        if (n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 300 && r.height > 20) { node = n; break; }
      }
      const el = node.parentElement;
      scrollTo(0, el.getBoundingClientRect().top + scrollY - 360); await sleep(600);
      const at = node.nodeValue.indexOf('target');
      const range = document.createRange(); range.setStart(node, at); range.setEnd(node, at + 'target'.length);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); await sleep(200);
      const r = range.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), word: sel.toString() }; })()`,
  },
];

/** Every guide plate: its text and its box in CSS px (the closed shadow root, read over CDP). */
async function readPlates(send) {
  await send('DOM.enable').catch(() => {});
  const { root } = await send('DOM.getDocument', { depth: -1, pierce: true });
  const out = [];
  const cls = (n) => {
    const a = n.attributes ?? [];
    const i = a.indexOf('class');
    return i === -1 ? '' : String(a[i + 1]);
  };
  const text = (n) => (n.nodeType === 3 ? n.nodeValue : (n.children ?? []).map(text).join(' ') + (n.shadowRoots ?? []).map(text).join(' '));
  const walk = async (n) => {
    if (!n) return;
    if (/\bprism-guide__plate\b/.test(cls(n))) {
      try {
        const { model } = await send('DOM.getBoxModel', { backendNodeId: n.backendNodeId });
        const q = model.border;
        out.push({ text: text(n).replace(/\s+/g, ' ').trim(), x: Math.round(q[0]), y: Math.round(q[1]), w: Math.round(q[2] - q[0]), h: Math.round(q[5] - q[1]) });
      } catch { /* not laid out */ }
    }
    for (const c of n.children ?? []) await walk(c);
    for (const s of n.shadowRoots ?? []) await walk(s);
    if (n.contentDocument) await walk(n.contentDocument);
  };
  await walk(root);
  return out;
}

await mkdir(OUT, { recursive: true });
const browser = await launch({ chromePath: CHROME, route: 'cdp', headless: true });
const report = [];
try {
  const { id } = await browser.cdp.send('Extensions.loadUnpacked', { path: EXT });
  console.log(`extension loaded: ${id}`);
  for (const shot of SHOTS) {
    const cdp = browser.cdp;
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p = {}) => cdp.send(m, p, sessionId);
    const prismLive = cdp.waitFor((e) => e.sessionId === sessionId && e.method === 'Runtime.consoleAPICalled' &&
      (e.params.args ?? []).some((a) => String(a.value ?? '').startsWith('[PRISM] live on this page')), 20000);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
    const loaded = cdp.waitFor((e) => e.sessionId === sessionId && e.method === 'Page.loadEventFired', 25000);
    await send('Page.navigate', { url: PAGE });
    await loaded;
    const live = await prismLive;
    await delay(2500);
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const blocked = await ev(`(() => { const t = document.body.innerText.slice(0, 3000); return /cookie|consent|verify you are human|captcha/i.test(t) ? t.slice(0, 120) : null; })()`);
    const point = await ev(shot.prep);
    await delay(300);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button: 'none', buttons: 0, pointerType: 'mouse' });
    await delay(80);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'right', buttons: 2, clickCount: 1, pointerType: 'mouse' });
    await delay(900);
    const plates = await readPlates(send);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`${OUT}/${shot.name}.png`, Buffer.from(data, 'base64'));
    report.push({ shot: shot.name, live: live !== null, blocked, point, plates });
    console.log(`${shot.name}: live=${live !== null} blocked=${blocked} point=${JSON.stringify(point)} plates=${plates.length}`);
    for (const p of plates) console.log(`   ${p.text.padEnd(32)} ${p.x},${p.y} ${p.w}x${p.h}`);
    await cdp.send('Target.closeTarget', { targetId });
    await delay(500);
  }
} finally {
  await shutdown(browser);
}
await writeFile(`${OUT}/report.json`, JSON.stringify(report, null, 2));
