#!/usr/bin/env node
/**
 * PRISM extension packager (dev-only tool, zero dependencies — SRS NFR-09).
 *
 * Builds the ZIP uploaded to the Chrome Web Store: dist/prism-extension-<version>.zip,
 * where <version> is read from src/manifest.json. The extension root is `src/`
 * (the folder that directly contains manifest.json), so manifest.json sits at
 * the ZIP root.
 *
 * WHAT SHIPS is decided by following references, not by guessing:
 *   1. every path src/manifest.json names (icons, background worker, content
 *      scripts, options page, web_accessible_resources);
 *   2. transitively, every relative static `import … from '…'`, `export … from '…'`,
 *      side-effect `import '…'`, dynamic `import('…')` and
 *      `chrome.runtime.getURL('…')` string literal in shipped JS; every
 *      `src=`/`href=` in shipped HTML; every `url(…)`/`@import` in shipped CSS.
 * Anything under src/ not reached is excluded and listed with the reason.
 * READMEs, dotfiles and test files never ship; if one is ever referenced the
 * script fails rather than silently dropping or shipping it.
 *
 * The ZIP is written by hand (node:zlib deflate-raw + local headers + central
 * directory + CRC-32) so output is identical on every machine: entries sorted,
 * fixed DOS timestamp 1980-01-01 00:00:00, fixed attributes. After writing,
 * the archive is read back, its central directory parsed and every entry's
 * CRC-32 and bytes checked against the source file.
 *
 * Usage: npm run pack
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXT_ROOT = join(PROJECT_ROOT, 'src');
const DIST = join(PROJECT_ROOT, 'dist');

// --- CRC-32 (IEEE 802.3, as ZIP requires) ------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** @param {Uint8Array} buf @returns {number} unsigned CRC-32 */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// --- helpers -------------------------------------------------------------------
function fail(msg) {
  console.error(`pack: FAIL — ${msg}`);
  process.exit(1);
}

/** All files under `dir`, as sorted posix paths relative to it. */
function listAll(dir, base = '') {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listAll(join(dir, e.name), rel));
    else if (e.isFile()) out.push(rel);
  }
  return out.sort();
}

/** Why a file must never ship, or null. */
function neverShipReason(rel) {
  const name = posix.basename(rel);
  if (rel.split('/').some((seg) => seg.startsWith('.'))) return 'dotfile';
  if (/^readme(\.|$)/i.test(name)) return 'README (documentation, never loaded)';
  if (/\.(test|spec)\.[cm]?js$/i.test(name) || rel.split('/').includes('tests')) return 'test file';
  return null;
}

const stripQuery = (p) => p.replace(/[?#].*$/, '');
const isExternal = (p) => /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(p);

// --- 1. manifest roots ---------------------------------------------------------
const manifestPath = join(EXT_ROOT, 'manifest.json');
if (!existsSync(manifestPath)) fail('src/manifest.json not found');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const version = String(manifest.version);
if (!/^\d+(\.\d+){0,3}$/.test(version)) fail(`bad manifest version: ${version}`);

/** Every path the manifest itself names — also re-checked against the written ZIP. */
const manifestRefs = [];
for (const p of Object.values(manifest.icons ?? {})) manifestRefs.push(p);
for (const p of Object.values(manifest.action?.default_icon ?? {})) manifestRefs.push(p);
if (manifest.action?.default_popup) manifestRefs.push(manifest.action.default_popup);
if (manifest.background?.service_worker) manifestRefs.push(manifest.background.service_worker);
if (manifest.options_ui?.page) manifestRefs.push(manifest.options_ui.page);
if (manifest.options_page) manifestRefs.push(manifest.options_page);
for (const cs of manifest.content_scripts ?? []) manifestRefs.push(...(cs.js ?? []), ...(cs.css ?? []));
for (const war of manifest.web_accessible_resources ?? []) manifestRefs.push(...(war.resources ?? []));
for (const p of manifestRefs) if (p.includes('*')) fail(`wildcard in manifest not supported: ${p}`);

// --- 2. follow references ------------------------------------------------------
/** rel path -> first reason it was included */
const included = new Map([['manifest.json', 'extension manifest']]);
const queue = [];

function add(rel, why) {
  const norm = posix.normalize(rel).replace(/^\.\//, '');
  if (norm.startsWith('../') || posix.isAbsolute(norm)) fail(`reference escapes src/: ${rel} (${why})`);
  const abs = join(EXT_ROOT, norm);
  if (!existsSync(abs) || !statSync(abs).isFile()) fail(`referenced file missing: src/${norm} (${why})`);
  const bad = neverShipReason(norm);
  if (bad) fail(`src/${norm} is referenced (${why}) but is a ${bad}`);
  if (included.has(norm)) return;
  included.set(norm, why);
  queue.push(norm);
}
for (const p of manifestRefs) add(p, 'named in manifest.json');

const JS_PATTERNS = [
  /\bfrom\s*['"]([^'"]+)['"]/g, //             import … from '…' / export … from '…'
  /\bimport\s*['"]([^'"]+)['"]/g, //           import '…'
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // import('…')
];
const GETURL = /\bgetURL\s*\(\s*['"]([^'"]+)['"]\s*\)/g; // extension-root-relative
const HTML_PATTERNS = [/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi];
const CSS_PATTERNS = [/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi, /@import\s+['"]([^'"]+)['"]/gi];

while (queue.length) {
  const rel = queue.shift();
  const ext = posix.extname(rel).toLowerCase();
  const isJs = ext === '.js' || ext === '.mjs';
  const isHtml = ext === '.html' || ext === '.htm';
  const isCss = ext === '.css';
  if (!isJs && !isHtml && !isCss) continue;
  const text = readFileSync(join(EXT_ROOT, rel), 'utf8');
  const dir = posix.dirname(rel);
  const relTo = (p) => (p.startsWith('/') ? p.slice(1) : posix.join(dir, p));
  const patterns = isCss ? CSS_PATTERNS : isHtml ? HTML_PATTERNS : JS_PATTERNS;
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const p = stripQuery(m[1].trim());
      if (!p || isExternal(p)) continue;
      // Bare JS specifiers are not files in this zero-dependency tree.
      if (isJs && !/^(\.{1,2}\/|\/)/.test(p)) continue;
      add(relTo(p), `referenced by ${rel}`);
    }
  }
  if (isJs) {
    for (const m of text.matchAll(GETURL)) {
      const p = stripQuery(m[1].trim());
      if (p && !isExternal(p)) add(p.replace(/^\//, ''), `chrome.runtime.getURL in ${rel}`);
    }
  }
}

const shipped = [...included.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const excluded = listAll(EXT_ROOT)
  .filter((f) => !included.has(f))
  .map((f) => ({ path: f, why: neverShipReason(f) ?? 'not referenced by the manifest or any shipped file' }));

// --- 3. write the ZIP ----------------------------------------------------------
const DOS_TIME = 0x0000; // 00:00:00
const DOS_DATE = 0x0021; // 1980-01-01

function buildZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const rel of files) {
    const data = readFileSync(join(EXT_ROOT, rel));
    const name = Buffer.from(rel, 'utf8');
    const crc = crc32(data);
    const deflated = deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;
    const flags = /[^\x20-\x7e]/.test(rel) ? 0x0800 : 0; // UTF-8 name flag only if needed

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4); // version needed
    lh.writeUInt16LE(flags, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(DOS_TIME, 10);
    lh.writeUInt16LE(DOS_DATE, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    lh.writeUInt16LE(0, 28); // extra length
    locals.push(lh, name, body);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4); // version made by (MS-DOS, 2.0)
    ch.writeUInt16LE(20, 6); // version needed
    ch.writeUInt16LE(flags, 8);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(DOS_TIME, 12);
    ch.writeUInt16LE(DOS_DATE, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(body.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    // extra, comment, disk, internal attrs, external attrs all zero
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);

    offset += lh.length + name.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const sha = (b) => createHash('sha256').update(b).digest('hex');
const zip = buildZip(shipped);
if (sha(zip) !== sha(buildZip(shipped))) fail('two in-process builds differ — output is not deterministic');

mkdirSync(DIST, { recursive: true });
const outName = `prism-extension-${version}.zip`;
const outPath = join(DIST, outName);
writeFileSync(outPath, zip);

// --- 4. read back and verify ---------------------------------------------------
const disk = readFileSync(outPath);
const eocdAt = disk.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
if (eocdAt < 0) fail('no end-of-central-directory record');
const count = disk.readUInt16LE(eocdAt + 10);
const cdSize = disk.readUInt32LE(eocdAt + 12);
const cdOff = disk.readUInt32LE(eocdAt + 16);
if (cdOff + cdSize !== eocdAt) fail('central directory bounds inconsistent');

const entries = [];
let p = cdOff;
for (let i = 0; i < count; i++) {
  if (disk.readUInt32LE(p) !== 0x02014b50) fail(`bad central header signature at offset ${p}`);
  const method = disk.readUInt16LE(p + 10);
  const crc = disk.readUInt32LE(p + 16);
  const csize = disk.readUInt32LE(p + 20);
  const usize = disk.readUInt32LE(p + 24);
  const nlen = disk.readUInt16LE(p + 28);
  const xlen = disk.readUInt16LE(p + 30);
  const clen = disk.readUInt16LE(p + 32);
  const lho = disk.readUInt32LE(p + 42);
  const name = disk.subarray(p + 46, p + 46 + nlen).toString('utf8');
  p += 46 + nlen + xlen + clen;

  if (disk.readUInt32LE(lho) !== 0x04034b50) fail(`${name}: bad local header signature`);
  const lnlen = disk.readUInt16LE(lho + 26);
  const lxlen = disk.readUInt16LE(lho + 28);
  if (disk.subarray(lho + 30, lho + 30 + lnlen).toString('utf8') !== name) fail(`${name}: local/central name mismatch`);
  if (disk.readUInt32LE(lho + 14) !== crc) fail(`${name}: local/central CRC mismatch`);
  const start = lho + 30 + lnlen + lxlen;
  const raw = disk.subarray(start, start + csize);
  if (method !== 8 && method !== 0) fail(`${name}: unexpected compression method ${method}`);
  const data = method === 8 ? inflateRawSync(raw) : raw;
  if (data.length !== usize) fail(`${name}: uncompressed size mismatch`);
  if (crc32(data) !== crc) fail(`${name}: CRC of extracted data does not match header`);
  const source = readFileSync(join(EXT_ROOT, name));
  if (crc32(source) !== crc) fail(`${name}: CRC does not match source file src/${name}`);
  if (!source.equals(data)) fail(`${name}: extracted bytes differ from source`);
  entries.push({ name, usize, csize, method, crc });
}
if (p !== eocdAt) fail('central directory length does not match its entries');
if (entries.length !== shipped.length) fail('entry count differs from the file list');

const names = new Set(entries.map((e) => e.name));
if (!names.has('manifest.json')) fail('manifest.json is not at the ZIP root');
if ([...names].some((n) => n.startsWith('src/'))) fail('an entry sits under src/ — wrong root');
const missing = manifestRefs.filter((r) => !names.has(posix.normalize(r)));
if (missing.length) fail(`manifest references missing from ZIP: ${missing.join(', ')}`);
const leaked = [...names].filter((n) => neverShipReason(n));
if (leaked.length) fail(`never-ship files in ZIP: ${leaked.join(', ')}`);

// --- 5. report -----------------------------------------------------------------
const hex = (n) => n.toString(16).padStart(8, '0');
console.log(`pack: wrote dist/${outName} (${disk.length} bytes)`);
console.log(`pack: sha256 ${sha(disk)}`);
console.log(`pack: ${entries.length} entries — every CRC-32 matches its source file:`);
console.log('     size  zipped  meth  crc32     path');
for (const e of entries) {
  const m = e.method === 8 ? 'defl' : 'stor';
  console.log(`  ${String(e.usize).padStart(7)} ${String(e.csize).padStart(7)}  ${m}  ${hex(e.crc)}  ${e.name}`);
}
console.log(`pack: manifest.json at ZIP root; all ${manifestRefs.length} manifest-referenced paths present.`);
console.log(`pack: ${excluded.length} files under src/ excluded:`);
for (const x of excluded) console.log(`  src/${x.path} — ${x.why}`);
