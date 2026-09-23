#!/usr/bin/env node
/**
 * PRISM Chrome Web Store small promo tile generator (dev-only tool, zero
 * dependencies — SRS NFR-09).
 *
 * Draws a 440 x 280 tile on the "S1 mint" ground: the full S1 mark (white beam
 * with press dot, white prism, three coloured arms with terminal nodes, dark
 * keyline) on the left, and the word PRISM on the right as hand-built bold
 * geometric glyphs with the same white-fill-plus-dark-keyline treatment.
 *
 * The mark's palette and geometry are imported from `make-icons.mjs`, so the
 * tile and the installed icon cannot drift apart. PNG encoding, CRC-32 and the
 * read-back decoder come from the shared `png.mjs` helper.
 *
 * There is no font engine: every letter is a set of centre-line strokes (arcs
 * are fine polylines) rendered as round-capped capsules. The whole word is one
 * union — its keyline is painted as a single outset band, then the white fill
 * on top — so strokes that meet inside a letter never show an internal seam.
 *
 * The tagline ("Gesture shortcuts that show you where they go") is deliberately
 * NOT drawn: at 440 x 280, with a ~180 px mark, the right-hand column is only
 * ~150 px wide, and 45 characters there would be ~3 px per glyph — illegible.
 * The Store guidance is to avoid excessive text on promo tiles.
 *
 * The file is written as PNG colour type 2 (8-bit RGB, 24-bit, no alpha
 * channel): the Chrome Web Store dashboard accepts promo tiles only as "JPEG or
 * 24-bit PNG (no alpha)". Any alpha is composited onto the mint ground first.
 *
 * Output is deterministic: the tile is a pure function of the constants below.
 *
 * Usage:
 *   node tools/icons/make-promo.mjs            generate, then verify
 *   node tools/icons/make-promo.mjs --verify   verify the existing file only
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLOUR_TYPE, decodeRGB, encodePNG, verifyPNG } from './png.mjs';
import {
  PALETTE,
  buildDrawList,
  colourAt,
  contrastRatio,
  distanceToSegment,
  relativeLuminance,
} from './make-icons.mjs';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUTPUT_FILE = join(PROJECT_ROOT, 'store-assets', 'promo-small-440x280.png');

const WIDTH = 440;
const HEIGHT = 280;
const SAMPLES_PER_AXIS = 8;

/** Rendered height of the S1 mark, keylines included, in pixels. */
const MARK_HEIGHT = 180;
/** Left margin before the mark and right margin after the word. */
const MARGIN = 14;
/** Space between the mark's rightmost keyline and the word. */
const GAP = 10;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const GROUND = rgb(PALETTE.ground);
const KEYLINE = rgb(PALETTE.keyline);
const WHITE = rgb(PALETTE.beam);
const ARMS = PALETTE.arms.map(rgb);

/* ------------------------------------------------------------------ *
 * The mark — the icon's FULL artwork, placed and scaled
 * ------------------------------------------------------------------ */

const MARK_OPS = buildDrawList('full');

/**
 * User-space bounding box of a draw list, keylines included.
 * @param {object[]} ops draw operations from `buildDrawList`
 * @returns {{ x0: number, y0: number, x1: number, y1: number }} the box
 */
function opsBounds(ops) {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grow = ([x, y], r) => {
    box.x0 = Math.min(box.x0, x - r);
    box.y0 = Math.min(box.y0, y - r);
    box.x1 = Math.max(box.x1, x + r);
    box.y1 = Math.max(box.y1, y + r);
  };
  for (const op of ops) {
    if (op.kind === 'triangle') op.points.forEach((p) => grow(p, op.keyRadius));
    else if (op.kind === 'segment') [op.from, op.to].forEach((p) => grow(p, op.keyRadius));
    else grow(op.at, op.keyRadius);
  }
  return box;
}

const MARK_BOX = opsBounds(MARK_OPS);
const MARK_SCALE = MARK_HEIGHT / (MARK_BOX.y1 - MARK_BOX.y0);
/** Pixel position of user-space (0, 0). */
const MARK_ORIGIN = [
  MARGIN - MARK_BOX.x0 * MARK_SCALE,
  (HEIGHT - MARK_HEIGHT) / 2 - MARK_BOX.y0 * MARK_SCALE,
];
const MARK_PX = {
  x0: MARGIN,
  x1: MARK_ORIGIN[0] + MARK_BOX.x1 * MARK_SCALE,
  y0: (HEIGHT - MARK_HEIGHT) / 2,
  y1: (HEIGHT + MARK_HEIGHT) / 2,
};

/* ------------------------------------------------------------------ *
 * The word — bold geometric glyphs in design units
 * ------------------------------------------------------------------ */

/** Bowl height of P and R, and the M vertex depth, in design units. */
const BOWL = 34;
const M_VERTEX = 38;
/** Centre-line cap height, stroke width and keyline outset, in design units. */
const CAP = 60;
const STROKE = 8;
const KEY = 3;
/** Outer-edge to outer-edge space between letters, in design units. */
const TRACKING = 1;

/**
 * An elliptical arc as a polyline (canvas angles: degrees, y down).
 * @param {number} cx centre x
 * @param {number} cy centre y
 * @param {number} rx x radius
 * @param {number} ry y radius
 * @param {number} fromDeg start angle
 * @param {number} toDeg end angle
 * @returns {number[][]} points along the arc
 */
function arc(cx, cy, rx, ry, fromDeg, toDeg) {
  const steps = 32;
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    points.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return points;
}

/**
 * Each glyph: centre-line width and a list of polylines (strokes).
 * @type {Record<string, { width: number, strokes: number[][][] }>}
 */
const GLYPHS = {
  P: {
    width: 19,
    strokes: [
      [[0, CAP], [0, 0], [5, 0]],
      arc(5, BOWL / 2, 14, BOWL / 2, -90, 90),
      [[5, BOWL], [0, BOWL]],
    ],
  },
  R: {
    width: 19,
    strokes: [
      [[0, CAP], [0, 0], [5, 0]],
      arc(5, BOWL / 2, 14, BOWL / 2, -90, 90),
      [[5, BOWL], [0, BOWL]],
      [[7, BOWL], [19, CAP]],
    ],
  },
  I: { width: 0, strokes: [[[0, 0], [0, CAP]]] },
  S: {
    width: 19,
    strokes: [
      arc(9.5, CAP / 4, 9.5, CAP / 4, -25, -270),
      arc(9.5, (CAP * 3) / 4, 9.5, CAP / 4, -90, 155),
    ],
  },
  M: {
    width: 32,
    strokes: [[[0, CAP], [0, 0], [16, M_VERTEX], [32, 0], [32, CAP]]],
  },
};

const WORD = 'PRISM';

/** Word width in design units, outer keyline edges included. */
const WORD_UNITS =
  [...WORD].reduce((sum, ch) => sum + GLYPHS[ch].width + STROKE + 2 * KEY, 0) +
  TRACKING * (WORD.length - 1);
const TEXT_LEFT = Math.ceil(MARK_PX.x1 + GAP);
const TEXT_SCALE = (WIDTH - MARGIN - TEXT_LEFT) / WORD_UNITS;
const HALF_STROKE_PX = (STROKE / 2) * TEXT_SCALE;
const KEY_PX = KEY * TEXT_SCALE;
/** The word's vertical centre sits on the fan origin, so the amber arm points at it. */
const FAN_Y = MARK_ORIGIN[1] + 62 * MARK_SCALE;
const TEXT_TOP = FAN_Y - (CAP / 2) * TEXT_SCALE;

/** Every word stroke as a pixel-space segment. */
const TEXT_SEGMENTS = [];
{
  let penUnits = 0;
  for (const ch of WORD) {
    const glyph = GLYPHS[ch];
    const inset = STROKE / 2 + KEY;
    const left = TEXT_LEFT + (penUnits + inset) * TEXT_SCALE;
    for (const line of glyph.strokes) {
      for (let i = 0; i + 1 < line.length; i += 1) {
        const map = ([x, y]) => [left + x * TEXT_SCALE, TEXT_TOP + y * TEXT_SCALE];
        TEXT_SEGMENTS.push([map(line[i]), map(line[i + 1])]);
      }
    }
    penUnits += glyph.width + 2 * inset + TRACKING;
  }
}
const TEXT_PX = {
  x0: TEXT_LEFT,
  x1: WIDTH - MARGIN,
  y0: TEXT_TOP - HALF_STROKE_PX - KEY_PX,
  y1: TEXT_TOP + CAP * TEXT_SCALE + HALF_STROKE_PX + KEY_PX,
};

/* ------------------------------------------------------------------ *
 * Raster
 * ------------------------------------------------------------------ */

/**
 * Colour of one sample point on the tile.
 * @param {number} px sample x in pixels
 * @param {number} py sample y in pixels
 * @returns {number[]} `[r, g, b]`
 */
function sampleColour(px, py) {
  if (px >= MARK_PX.x0 - 1 && px <= MARK_PX.x1 + 1 && py >= MARK_PX.y0 - 1 && py <= MARK_PX.y1 + 1) {
    const ux = (px - MARK_ORIGIN[0]) / MARK_SCALE;
    const uy = (py - MARK_ORIGIN[1]) / MARK_SCALE;
    let colour = GROUND;
    for (const op of MARK_OPS) {
      const painted = colourAt(op, ux, uy);
      if (painted) colour = painted;
    }
    return colour;
  }
  if (px >= TEXT_PX.x0 - 1 && px <= TEXT_PX.x1 + 1 && py >= TEXT_PX.y0 - 1 && py <= TEXT_PX.y1 + 1) {
    let nearest = Infinity;
    for (const [a, b] of TEXT_SEGMENTS) {
      const d = distanceToSegment(px, py, a, b);
      if (d < nearest) nearest = d;
    }
    if (nearest <= HALF_STROKE_PX) return WHITE;
    if (nearest <= HALF_STROKE_PX + KEY_PX) return KEYLINE;
  }
  return GROUND;
}

/**
 * Render the tile as 8-bit RGBA with 8 x 8 supersampling (alpha is 255
 * everywhere today; `flattenOntoGround` removes it before encoding).
 * @returns {Buffer} `WIDTH * HEIGHT * 4` bytes
 */
function renderRGBA() {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4);
  const total = SAMPLES_PER_AXIS * SAMPLES_PER_AXIS;
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SAMPLES_PER_AXIS; sy += 1) {
        const py = y + (sy + 0.5) / SAMPLES_PER_AXIS;
        for (let sx = 0; sx < SAMPLES_PER_AXIS; sx += 1) {
          const c = sampleColour(x + (sx + 0.5) / SAMPLES_PER_AXIS, py);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const offset = (y * WIDTH + x) * 4;
      pixels[offset] = Math.round(r / total);
      pixels[offset + 1] = Math.round(g / total);
      pixels[offset + 2] = Math.round(b / total);
      pixels[offset + 3] = 255;
    }
  }
  return pixels;
}

/**
 * Flatten RGBA onto the mint ground and drop the alpha channel.
 * @param {Buffer} rgba `WIDTH * HEIGHT * 4` RGBA bytes
 * @returns {Buffer} `WIDTH * HEIGHT * 3` RGB bytes
 */
function flattenOntoGround(rgba) {
  const out = Buffer.alloc(WIDTH * HEIGHT * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    const alpha = rgba[i + 3] / 255;
    for (let k = 0; k < 3; k += 1) {
      out[j + k] = Math.round(rgba[i + k] * alpha + GROUND[k] * (1 - alpha));
    }
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Verification — decode the file back and inspect the pixels
 * ------------------------------------------------------------------ */

/**
 * Is a pixel close to a colour?
 * @param {Buffer} pixels RGBA bytes
 * @param {number} offset byte offset of the pixel
 * @param {number[]} colour `[r, g, b]`
 * @param {number} tolerance maximum per-channel difference
 * @returns {boolean} true when every channel is within tolerance
 */
function near(pixels, offset, colour, tolerance = 18) {
  return (
    Math.abs(pixels[offset] - colour[0]) <= tolerance &&
    Math.abs(pixels[offset + 1] - colour[1]) <= tolerance &&
    Math.abs(pixels[offset + 2] - colour[2]) <= tolerance
  );
}

/**
 * Count pixels near a colour inside a column range.
 * @param {Buffer} pixels RGBA bytes
 * @param {number[]} colour `[r, g, b]`
 * @param {number} x0 first column
 * @param {number} x1 column after the last
 * @returns {number} the count
 */
function countIn(pixels, colour, x0, x1) {
  let n = 0;
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = x0; x < x1; x += 1) if (near(pixels, (y * WIDTH + x) * 4, colour)) n += 1;
  }
  return n;
}

/**
 * Decode the tile and assert the artwork rendered.
 * @param {Buffer} idat concatenated IDAT payloads
 * @param {{ bitDepth: number, colourType: number }} header the file's IHDR fields
 * @returns {{ ok: boolean, lines: string[] }} verdict and findings
 */
function inspectTile(idat, header) {
  const lines = [];
  const noAlpha = header.bitDepth === 8 && header.colourType === COLOUR_TYPE.RGB;
  lines.push(
    `      ${noAlpha ? 'ok  ' : 'FAIL'} ${'24-bit PNG, no alpha'.padEnd(28)} ` +
      `bit depth ${header.bitDepth}, colour type ${header.colourType} (Store needs 8 / 2)`,
  );
  if (!noAlpha) return { ok: false, lines };
  // Expand to RGBA (alpha 255) so the checks below keep 4-byte pixel offsets.
  const rgb = decodeRGB(idat, WIDTH, HEIGHT);
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4, 255);
  for (let i = 0, j = 0; j < rgb.length; i += 4, j += 3) rgb.copy(pixels, i, j, j + 3);
  let ok = true;
  const check = (label, pass, detail) => {
    if (!pass) ok = false;
    lines.push(`      ${pass ? 'ok  ' : 'FAIL'} ${label.padEnd(28)} ${detail}`);
  };
  const at = (x, y) => (y * WIDTH + x) * 4;
  const half = WIDTH / 2;

  const probes = [[2, 2], [WIDTH - 3, 2], [2, HEIGHT - 3], [WIDTH - 3, HEIGHT - 3], [half, 2], [half, HEIGHT - 3]];
  const mint = probes.filter(([x, y]) => near(pixels, at(x, y), GROUND, 2)).length;
  check('mint ground', mint === probes.length, `${mint}/${probes.length} corner and edge probes = ${PALETTE.ground}`);

  const prismX = Math.round(MARK_ORIGIN[0] + 58 * MARK_SCALE);
  const prismY = Math.round(MARK_ORIGIN[1] + 62 * MARK_SCALE);
  const leftWhite = countIn(pixels, WHITE, 0, half);
  check(
    'white prism mass (left half)',
    near(pixels, at(prismX, prismY), WHITE, 4) && leftWhite >= 2500,
    `(${prismX},${prismY}) white · ${leftWhite} white px in left half (need >= 2500)`,
  );

  const armNames = ['red', 'amber', 'blue'];
  const armCounts = ARMS.map((c) => countIn(pixels, c, 0, half));
  check(
    'three arm colours (left half)',
    armCounts.every((n) => n >= 150),
    armCounts.map((n, i) => `${armNames[i]}=${n}`).join(' ') + ' (each >= 150)',
  );

  const rightWhite = countIn(pixels, WHITE, half, WIDTH);
  let rightDark = 0;
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = half; x < WIDTH; x += 1) {
      const o = at(x, y);
      if (relativeLuminance([pixels[o], pixels[o + 1], pixels[o + 2]]) < 0.1) rightDark += 1;
    }
  }
  const rightArms = ARMS.reduce((sum, c) => sum + countIn(pixels, c, Math.ceil(MARK_PX.x1) + 2, WIDTH), 0);
  check(
    'letterforms in right half',
    rightWhite >= 1500 && rightDark >= 1500 && rightArms === 0,
    `${rightWhite} white fill px, ${rightDark} dark keyline px, ${rightArms} arm px beside the mark`,
  );

  // Letter separation: columns right of the mark that contain white fill form
  // one run per glyph. PRISM must give exactly five, with I the narrowest.
  const runs = [];
  let start = -1;
  for (let x = Math.ceil(MARK_PX.x1) + 2; x <= WIDTH; x += 1) {
    let white = false;
    if (x < WIDTH) for (let y = 0; y < HEIGHT && !white; y += 1) white = near(pixels, at(x, y), WHITE, 24);
    if (white && start < 0) start = x;
    if (!white && start >= 0) {
      runs.push([start, x - start]);
      start = -1;
    }
  }
  const widths = runs.map(([, w]) => w);
  check(
    'five separate glyphs',
    runs.length === 5 && widths[2] === Math.min(...widths),
    `${runs.length} white column runs, widths ${widths.join('/')} px (P R I S M)`,
  );

  // Every glyph edge is keylined: walk left from the first white column of
  // each letter along the word's centre line until something else appears.
  const midY = Math.round(FAN_Y);
  const keylined = runs.filter(([x0]) => {
    for (let y = midY - 20; y <= midY + 20; y += 1) {
      if (!near(pixels, at(x0, y), WHITE, 24)) continue;
      for (let x = x0 - 1; x > x0 - 12; x -= 1) {
        const o = at(x, y);
        if (relativeLuminance([pixels[o], pixels[o + 1], pixels[o + 2]]) < 0.1) return true;
      }
    }
    return false;
  }).length;
  check('glyph edges keylined', keylined === runs.length, `${keylined}/${runs.length} letters show dark keyline left of their fill`);

  lines.push(
    `      layout  mark ${MARK_PX.x0}-${MARK_PX.x1.toFixed(1)} x ${MARK_PX.y0}-${MARK_PX.y1} px ` +
      `(scale ${MARK_SCALE.toFixed(3)}) · word ${TEXT_PX.x0}-${TEXT_PX.x1} x ` +
      `${TEXT_PX.y0.toFixed(1)}-${TEXT_PX.y1.toFixed(1)} px (stroke ${(2 * HALF_STROKE_PX).toFixed(1)} px, ` +
      `keyline ${KEY_PX.toFixed(1)} px)`,
  );
  lines.push(
    `      contrast keyline/mint ${contrastRatio(KEYLINE, GROUND).toFixed(2)}:1 · ` +
      `white/keyline ${contrastRatio(WHITE, KEYLINE).toFixed(2)}:1`,
  );
  return { ok, lines };
}

/* ------------------------------------------------------------------ *
 * Entry point
 * ------------------------------------------------------------------ */

function main() {
  const name = relative(PROJECT_ROOT, OUTPUT_FILE).split(sep).join('/');
  if (!process.argv.includes('--verify')) {
    mkdirSync(dirname(OUTPUT_FILE), { recursive: true });
    writeFileSync(OUTPUT_FILE, encodePNG(WIDTH, HEIGHT, flattenOntoGround(renderRGBA()), { colourType: COLOUR_TYPE.RGB }));
    process.stdout.write(`promo: wrote ${name}\n`);
  }
  const { ok, detail, idat, header } = verifyPNG(OUTPUT_FILE, WIDTH, HEIGHT);
  process.stdout.write(`promo: ${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}\n`);
  if (!ok) {
    process.exitCode = 1;
    return;
  }
  const tile = inspectTile(idat, header);
  process.stdout.write(`${tile.lines.join('\n')}\n`);
  if (!tile.ok) {
    process.stderr.write('\npromo: artwork checks failed\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write('promo: verified\n');
}

main();
