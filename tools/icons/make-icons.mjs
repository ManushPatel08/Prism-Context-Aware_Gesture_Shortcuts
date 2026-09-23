#!/usr/bin/env node
/**
 * PRISM Chrome Web Store icon generator (dev-only tool, zero dependencies —
 * SRS NFR-09).
 *
 * Draws the student-chosen mark, "S1 mint" (see `docs/pipeline/icon-lab.html`,
 * candidate `S1 · fan + terminals` on the `GR.mint` ground): a white beam
 * entering low-left, a white prism triangle, and coloured arms fanning out to
 * command terminals. Every shape carries a heavy dark keyline, the "sticker"
 * treatment, so the mark survives on any browser chrome.
 *
 * Two pieces of artwork, not one:
 *   - FULL       48 and 128 px — press dot, three arms, three terminals.
 *   - SIMPLIFIED 16 and 32 px — no press dot, a bigger prism, two fatter arms.
 * Chrome maps each declared size to its own file, so the small sizes get
 * deliberately coarser geometry rather than a shrunken version of the full one.
 *
 * All geometry is authored in a 128 x 128 user space and scaled to the target
 * size, matching the lab's `ctx.scale(px / 128, px / 128)`. Shapes are painted
 * in order (painter's algorithm) with 8 x 8 supersampling per pixel; each shape
 * paints its keyline outset first, then its own colour on top, exactly as the
 * lab's `seg` / `dot` / `tri` helpers do.
 *
 * PNGs are built by hand: IHDR / IDAT / IEND chunks, CRC-32 computed here,
 * pixel data compressed with Node's built-in `zlib`. No image library.
 *
 * The output is deterministic: the artwork is a pure function of the size, so
 * re-running the script reproduces byte-identical files.
 *
 * Usage:
 *   node tools/icons/make-icons.mjs            generate, then verify
 *   node tools/icons/make-icons.mjs --verify   verify the existing files only
 */

import { deflateSync, inflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUTPUT_DIR = join(PROJECT_ROOT, 'src', 'icons');

/** The four sizes the Chrome Web Store and the browser UI ask for. */
const SIZES = [16, 32, 48, 128];

/** Which artwork each size uses. */
const VARIANT_FOR_SIZE = { 16: 'simplified', 32: 'simplified', 48: 'full', 128: 'full' };

/** The user-space edge length every coordinate below is expressed in. */
const USER_SPACE = 128;

/**
 * "S1 mint" palette, copied from `GR.mint` in `docs/pipeline/icon-lab.html`.
 * @type {{ ground: string, keyline: string, beam: string, arms: string[] }}
 */
const PALETTE = {
  ground: '#2de0a5',
  keyline: '#0d2019',
  beam: '#ffffff',
  arms: ['#ff5d5d', '#ffd166', '#4d7cff'],
};

/** Supersampling factor per axis; 8 x 8 = 64 samples per pixel. */
const SAMPLES_PER_AXIS = 8;

/**
 * Parse a `#rrggbb` string into an RGB triple.
 * @param {string} hex colour as `#rrggbb`
 * @returns {number[]} `[r, g, b]`, each 0…255
 */
function rgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

const GROUND = rgb(PALETTE.ground);
const KEYLINE = rgb(PALETTE.keyline);
const BEAM = rgb(PALETTE.beam);
const ARMS = PALETTE.arms.map(rgb);

/* ------------------------------------------------------------------ *
 * Artwork — "S1 mint", in 128 x 128 user space
 * ------------------------------------------------------------------ */

/** Corner radius of the rounded-rect ground, in user space. */
const CORNER_RADIUS = 27;

/**
 * The two pieces of artwork. Angles are degrees about the horizontal, positive
 * downwards (canvas convention), so `-spread` points up and to the right.
 */
const ARTWORK = {
  full: {
    keylineWidth: 9,
    beam: { from: [14, 104], to: [40, 82], width: 13 },
    pressDot: { at: [14, 104], radius: 8 },
    triangle: { centre: [58, 62], size: 40 },
    fan: {
      origin: [74, 62],
      spread: 34,
      length: 32,
      width: 11,
      terminalDistance: 44,
      terminalRadius: 8,
      colours: [ARMS[0], ARMS[1], ARMS[2]],
    },
  },
  simplified: {
    keylineWidth: 10,
    beam: { from: [16, 100], to: [40, 80], width: 17 },
    pressDot: null,
    triangle: { centre: [58, 62], size: 48 },
    fan: {
      // Was origin x 78 / terminalDistance 40: the terminal keylines reached
      // x = 128.95 and were clipped. At 73 / 36 they end at x = 120.36.
      origin: [73, 62],
      spread: 26,
      length: 30,
      width: 15,
      terminalDistance: 36,
      terminalRadius: 10,
      colours: [ARMS[0], ARMS[2]],
    },
  },
};

/**
 * A round-capped stroke: keyline outset of `keylineWidth / 2`, colour inside.
 * @param {number[]} from `[x, y]` start
 * @param {number[]} to `[x, y]` end
 * @param {number} width stroke width
 * @param {number[]} colour `[r, g, b]`
 * @param {number} keylineWidth keyline width
 * @returns {object} a draw operation
 */
function segmentOp(from, to, width, colour, keylineWidth) {
  return {
    kind: 'segment',
    from,
    to,
    fillRadius: width / 2,
    keyRadius: width / 2 + keylineWidth / 2,
    colour,
  };
}

/**
 * A filled disc with a keyline ring around it.
 * @param {number[]} at `[x, y]` centre
 * @param {number} radius disc radius
 * @param {number[]} colour `[r, g, b]`
 * @param {number} keylineWidth keyline width
 * @returns {object} a draw operation
 */
function dotOp(at, radius, colour, keylineWidth) {
  return {
    kind: 'dot',
    at,
    fillRadius: radius,
    keyRadius: radius + keylineWidth / 2,
    colour,
  };
}

/**
 * The white prism triangle, keylined with a round join.
 * @param {number[]} centre `[x, y]`
 * @param {number} size the lab's `s`
 * @param {number} keylineWidth keyline width
 * @returns {object} a draw operation
 */
function triangleOp(centre, size, keylineWidth) {
  const [cx, cy] = centre;
  return {
    kind: 'triangle',
    points: [
      [cx, cy - size * 0.64],
      [cx + size * 0.58, cy + size * 0.5],
      [cx - size * 0.58, cy + size * 0.5],
    ],
    keyRadius: keylineWidth / 2,
    colour: BEAM,
  };
}

/**
 * Build the ordered draw list for one variant. Painting order is the lab's:
 * beam, press dot, prism, then each arm followed by its terminal.
 * @param {'full' | 'simplified'} variant which artwork to build
 * @returns {object[]} draw operations, back to front
 */
function buildDrawList(variant) {
  const art = ARTWORK[variant];
  const kw = art.keylineWidth;
  const ops = [];

  ops.push(segmentOp(art.beam.from, art.beam.to, art.beam.width, BEAM, kw));
  if (art.pressDot) ops.push(dotOp(art.pressDot.at, art.pressDot.radius, BEAM, kw));
  ops.push(triangleOp(art.triangle.centre, art.triangle.size, kw));

  const { origin, spread, length, width, terminalDistance, terminalRadius, colours } = art.fan;
  const count = colours.length;
  const step = count > 1 ? (spread * 2) / (count - 1) : 0;
  for (let i = 0; i < count; i += 1) {
    const angle = ((-spread + i * step) * Math.PI) / 180;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    ops.push(
      segmentOp(
        origin,
        [origin[0] + dx * length, origin[1] + dy * length],
        width,
        colours[i],
        kw,
      ),
    );
    ops.push(
      dotOp(
        [origin[0] + dx * terminalDistance, origin[1] + dy * terminalDistance],
        terminalRadius,
        colours[i],
        kw,
      ),
    );
  }
  return ops;
}

/* ------------------------------------------------------------------ *
 * Geometry — coverage of one sample point
 * ------------------------------------------------------------------ */

/**
 * Shortest distance from a point to a line segment.
 * @param {number} px sample x
 * @param {number} py sample y
 * @param {number[]} a segment start `[x, y]`
 * @param {number[]} b segment end `[x, y]`
 * @returns {number} distance in user-space units
 */
function distanceToSegment(px, py, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  let t = 0;
  if (lengthSquared > 0) {
    t = ((px - a[0]) * dx + (py - a[1]) * dy) / lengthSquared;
    t = Math.min(1, Math.max(0, t));
  }
  const cx = a[0] + t * dx;
  const cy = a[1] + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/**
 * Is a point inside a triangle? Sign-of-cross-product test.
 * @param {number} px sample x
 * @param {number} py sample y
 * @param {number[][]} triangle three `[x, y]` corners
 * @returns {boolean} true when the point is inside or on an edge
 */
function insideTriangle(px, py, triangle) {
  const [a, b, c] = triangle;
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, [px, py]);
  const d2 = cross(b, c, [px, py]);
  const d3 = cross(c, a, [px, py]);
  const hasNegative = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPositive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNegative && hasPositive);
}

/**
 * Signed distance from a point to a triangle: negative inside, positive out.
 * Exact for a convex polygon, so outsetting it reproduces a round-join stroke.
 * @param {number} px sample x
 * @param {number} py sample y
 * @param {number[][]} triangle three `[x, y]` corners
 * @returns {number} signed distance in user-space units
 */
function triangleSignedDistance(px, py, triangle) {
  let nearest = Infinity;
  for (let i = 0; i < 3; i += 1) {
    const d = distanceToSegment(px, py, triangle[i], triangle[(i + 1) % 3]);
    if (d < nearest) nearest = d;
  }
  return insideTriangle(px, py, triangle) ? -nearest : nearest;
}

/**
 * Is a point inside the rounded-rect ground?
 * @param {number} px sample x
 * @param {number} py sample y
 * @returns {boolean} true when the point is inside the rounded square
 */
function insideGround(px, py) {
  const half = USER_SPACE / 2;
  const r = CORNER_RADIUS;
  // Signed distance to a rounded box of half-extent `half` centred on the art.
  const qx = Math.abs(px - half) - (half - r);
  const qy = Math.abs(py - half) - (half - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r <= 0;
}

/**
 * Which part of one draw operation covers a sample point.
 * @param {object} op a draw operation
 * @param {number} px sample x
 * @param {number} py sample y
 * @returns {number[] | null} the colour painted here, or null for no coverage
 */
function colourAt(op, px, py) {
  if (op.kind === 'triangle') {
    const d = triangleSignedDistance(px, py, op.points);
    if (d <= 0) return op.colour;
    return d <= op.keyRadius ? KEYLINE : null;
  }
  const d =
    op.kind === 'segment'
      ? distanceToSegment(px, py, op.from, op.to)
      : Math.hypot(px - op.at[0], py - op.at[1]);
  if (d <= op.fillRadius) return op.colour;
  return d <= op.keyRadius ? KEYLINE : null;
}

/* ------------------------------------------------------------------ *
 * Raster
 * ------------------------------------------------------------------ */

/**
 * Render one variant at one size as non-premultiplied 8-bit RGBA.
 * @param {number} size edge length in pixels
 * @returns {Buffer} `size * size * 4` bytes, row-major
 */
function renderRGBA(size) {
  const ops = buildDrawList(VARIANT_FOR_SIZE[size]);
  const pixels = Buffer.alloc(size * size * 4);
  const total = SAMPLES_PER_AXIS * SAMPLES_PER_AXIS;
  // One sample step, expressed in user space.
  const step = USER_SPACE / (size * SAMPLES_PER_AXIS);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let covered = 0;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      for (let sy = 0; sy < SAMPLES_PER_AXIS; sy += 1) {
        const py = (y * SAMPLES_PER_AXIS + sy + 0.5) * step;
        for (let sx = 0; sx < SAMPLES_PER_AXIS; sx += 1) {
          const px = (x * SAMPLES_PER_AXIS + sx + 0.5) * step;
          let colour = insideGround(px, py) ? GROUND : null;
          for (const op of ops) {
            const painted = colourAt(op, px, py);
            if (painted) colour = painted;
          }
          if (!colour) continue;
          covered += 1;
          sumR += colour[0];
          sumG += colour[1];
          sumB += colour[2];
        }
      }
      const offset = (y * size + x) * 4;
      if (covered > 0) {
        pixels[offset] = Math.round(sumR / covered);
        pixels[offset + 1] = Math.round(sumG / covered);
        pixels[offset + 2] = Math.round(sumB / covered);
      }
      pixels[offset + 3] = Math.round((covered / total) * 255);
    }
  }
  return pixels;
}

/* ------------------------------------------------------------------ *
 * PNG container — built by hand
 * ------------------------------------------------------------------ */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Standard PNG/zlib CRC-32 table, built once. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

/**
 * CRC-32 of a buffer, per the PNG specification.
 * @param {Buffer} buffer bytes to checksum
 * @returns {number} unsigned 32-bit CRC
 */
function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Build one PNG chunk: length, type, data, CRC of (type + data).
 * @param {string} type four-character chunk type
 * @param {Buffer} data chunk payload
 * @returns {Buffer} the framed chunk
 */
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

/**
 * Encode RGBA pixels as a PNG file (8-bit, colour type 6, no interlace).
 * @param {number} size edge length in pixels
 * @param {Buffer} pixels `size * size * 4` RGBA bytes
 * @returns {Buffer} complete PNG file bytes
 */
function encodePNG(size, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); // width
  ihdr.writeUInt32BE(size, 4); // height
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: truecolour with alpha
  ihdr[10] = 0; // compression: deflate
  ihdr[11] = 0; // filter method: adaptive
  ihdr[12] = 0; // interlace: none

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0; // filter type 0 (None) on every scanline
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------ *
 * Verification — re-read each file and parse it back
 * ------------------------------------------------------------------ */

/**
 * Re-read a written PNG, walk its chunks, validate every CRC and read IHDR.
 * @param {string} file absolute path to the PNG
 * @param {number} expectedSize the width and height the file must declare
 * @returns {{ ok: boolean, detail: string, bytes?: Buffer, idat?: Buffer }}
 *   verdict, a printable summary, and the raw bytes for pixel decoding
 */
function verifyPNG(file, expectedSize) {
  let bytes;
  try {
    bytes = readFileSync(file);
  } catch (error) {
    return { ok: false, detail: `unreadable: ${error.message}` };
  }
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { ok: false, detail: 'bad PNG signature' };
  }

  const chunks = [];
  const idatParts = [];
  let header = null;
  let offset = 8;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) return { ok: false, detail: 'truncated chunk header' };
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) return { ok: false, detail: `truncated ${type} chunk` };
    const declared = bytes.readUInt32BE(dataEnd);
    const actual = crc32(bytes.subarray(offset + 4, dataEnd));
    if (declared !== actual) {
      return { ok: false, detail: `${type} CRC mismatch (declared ${declared}, computed ${actual})` };
    }
    if (type === 'IHDR') {
      header = {
        width: bytes.readUInt32BE(dataStart),
        height: bytes.readUInt32BE(dataStart + 4),
        bitDepth: bytes[dataStart + 8],
        colourType: bytes[dataStart + 9],
      };
    }
    if (type === 'IDAT') idatParts.push(bytes.subarray(dataStart, dataEnd));
    chunks.push(type);
    offset = dataEnd + 4;
    if (type === 'IEND') break;
  }

  if (!header) return { ok: false, detail: 'no IHDR chunk' };
  if (chunks[0] !== 'IHDR') return { ok: false, detail: 'IHDR is not the first chunk' };
  if (chunks[chunks.length - 1] !== 'IEND') return { ok: false, detail: 'no IEND chunk' };
  if (!chunks.includes('IDAT')) return { ok: false, detail: 'no IDAT chunk' };
  if (header.width !== expectedSize || header.height !== expectedSize) {
    return {
      ok: false,
      detail: `IHDR says ${header.width}x${header.height}, expected ${expectedSize}x${expectedSize}`,
    };
  }

  const detail =
    `IHDR ${header.width}x${header.height}, bit depth ${header.bitDepth}, ` +
    `colour type ${header.colourType} · chunks ${chunks.join('+')} · ` +
    `${chunks.length} CRCs OK · ${bytes.length} bytes`;
  return { ok: true, detail, bytes, idat: Buffer.concat(idatParts), header };
}

/* ------------------------------------------------------------------ *
 * Artwork check — decode the IDAT back and look at the pixels
 * ------------------------------------------------------------------ */

/**
 * Inflate and un-filter an IDAT stream into RGBA pixels.
 * @param {Buffer} idat the concatenated IDAT payloads
 * @param {number} size edge length in pixels
 * @returns {Buffer} `size * size * 4` RGBA bytes
 */
function decodeRGBA(idat, size) {
  const raw = inflateSync(idat);
  const stride = size * 4;
  const out = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i += 1) {
      const a = i >= 4 ? out[y * stride + i - 4] : 0;
      const b = y > 0 ? out[(y - 1) * stride + i] : 0;
      const c = i >= 4 && y > 0 ? out[(y - 1) * stride + i - 4] : 0;
      let value = line[i];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + i] = value & 0xff;
    }
  }
  return out;
}

/** The palette entries the decoder classifies pixels against. */
const NAMED_COLOURS = [
  ['ground', GROUND],
  ['keyline', KEYLINE],
  ['white', BEAM],
  ['arm-red', ARMS[0]],
  ['arm-amber', ARMS[1]],
  ['arm-blue', ARMS[2]],
];

/**
 * Count fully opaque pixels that sit close to each palette colour, ignoring
 * antialiased blends between shapes.
 * @param {Buffer} pixels RGBA bytes
 * @param {number} size edge length in pixels
 * @param {number} tolerance maximum per-channel difference
 * @returns {Map<string, number>} colour name to pixel count
 */
function countColours(pixels, size, tolerance = 18) {
  const counts = new Map(NAMED_COLOURS.map(([name]) => [name, 0]));
  for (let i = 0; i < size * size; i += 1) {
    const offset = i * 4;
    if (pixels[offset + 3] < 250) continue;
    for (const [name, colour] of NAMED_COLOURS) {
      if (
        Math.abs(pixels[offset] - colour[0]) <= tolerance &&
        Math.abs(pixels[offset + 1] - colour[1]) <= tolerance &&
        Math.abs(pixels[offset + 2] - colour[2]) <= tolerance
      ) {
        counts.set(name, counts.get(name) + 1);
        break;
      }
    }
  }
  return counts;
}

/**
 * Read one pixel as `[r, g, b, a]`.
 * @param {Buffer} pixels RGBA bytes
 * @param {number} size edge length in pixels
 * @param {number} x column
 * @param {number} y row
 * @returns {number[]} the pixel
 */
function pixelAt(pixels, size, x, y) {
  const offset = (y * size + x) * 4;
  return [pixels[offset], pixels[offset + 1], pixels[offset + 2], pixels[offset + 3]];
}

/**
 * Is a pixel close to a colour?
 * @param {number[]} pixel `[r, g, b, a]`
 * @param {number[]} colour `[r, g, b]`
 * @param {number} tolerance maximum per-channel difference
 * @returns {boolean} true when every channel is within tolerance
 */
function near(pixel, colour, tolerance = 18) {
  return (
    Math.abs(pixel[0] - colour[0]) <= tolerance &&
    Math.abs(pixel[1] - colour[1]) <= tolerance &&
    Math.abs(pixel[2] - colour[2]) <= tolerance
  );
}

/**
 * Decode one file's pixels and assert the artwork actually rendered: ground in
 * the corner regions, a transparent rounded corner, a white prism mass, the
 * right number of distinct arm colours, and keyline between the shapes.
 * @param {Buffer} idat the concatenated IDAT payloads
 * @param {number} size edge length in pixels
 * @returns {{ ok: boolean, lines: string[] }} verdict and printable findings
 */
function inspectArtwork(idat, size) {
  const pixels = decodeRGBA(idat, size);
  const counts = countColours(pixels, size);
  const lines = [];
  let ok = true;

  /**
   * Record one named check.
   * @param {string} label what was checked
   * @param {boolean} pass the verdict
   * @param {string} detail the measurement
   * @returns {void}
   */
  const check = (label, pass, detail) => {
    if (!pass) ok = false;
    lines.push(`      ${pass ? 'ok  ' : 'FAIL'} ${label.padEnd(26)} ${detail}`);
  };

  // Corner regions: just inside the rounded arc must be opaque ground; the
  // extreme corner pixel must be transparent (this is how W-T10 caught an
  // inverted rounded-corner test). The bottom-left corner is the one place the
  // artwork reaches the arc — the beam enters there — so it must be opaque and
  // dark (its keyline) rather than mint.
  const inset = Math.max(1, Math.round((12 / USER_SPACE) * size));
  const mintCorners = [
    ['top-left', inset, inset],
    ['top-right', size - 1 - inset, inset],
    ['bottom-right', size - 1 - inset, size - 1 - inset],
  ];
  const mintOK = mintCorners.filter(([, x, y]) => {
    const pixel = pixelAt(pixels, size, x, y);
    return pixel[3] === 255 && near(pixel, GROUND, 30);
  });
  check(
    'corner regions = ground',
    mintOK.length === 3,
    `${mintOK.length}/3 opaque mint at inset ${inset} px (TL, TR, BR)`,
  );
  const beamCorner = pixelAt(pixels, size, inset, size - 1 - inset);
  check(
    'beam occupies bottom-left',
    beamCorner[3] === 255 && !near(beamCorner, GROUND, 30),
    `rgba(${beamCorner.join(',')}) at (${inset},${size - 1 - inset})`,
  );
  const extreme = [
    pixelAt(pixels, size, 0, 0),
    pixelAt(pixels, size, size - 1, 0),
    pixelAt(pixels, size, 0, size - 1),
    pixelAt(pixels, size, size - 1, size - 1),
  ];
  check(
    'rounded corner cut out',
    extreme.every((p) => p[3] === 0),
    `alpha at the 4 extreme pixels: ${extreme.map((p) => p[3]).join(',')}`,
  );
  const edge = pixelAt(pixels, size, Math.floor(size / 2), 0);
  check(
    'mid-edge = ground',
    edge[3] === 255 && near(edge, GROUND, 30),
    `rgba(${edge.join(',')}) at (${Math.floor(size / 2)},0)`,
  );

  const minimumWhite = Math.max(4, Math.round(size * size * 0.03));
  check(
    'white prism mass',
    counts.get('white') >= minimumWhite,
    `${counts.get('white')} white px (need >= ${minimumWhite})`,
  );

  const expectedArms = VARIANT_FOR_SIZE[size] === 'full' ? 3 : 2;
  const armNames =
    expectedArms === 3 ? ['arm-red', 'arm-amber', 'arm-blue'] : ['arm-red', 'arm-blue'];
  const present = armNames.filter((name) => counts.get(name) >= 2);
  check(
    `${expectedArms} distinct arm colours`,
    present.length === expectedArms && (expectedArms === 3 || counts.get('arm-amber') === 0),
    armNames.map((n) => `${n}=${counts.get(n)}`).join(' ') +
      (expectedArms === 2 ? ` arm-amber=${counts.get('arm-amber')}` : ''),
  );

  // Keyline pixels: at 16 px the keyline is barely one pixel wide, so almost
  // every one of them is an antialiased blend and an exact colour match finds
  // none. Count dark pixels by luminance instead — nothing else in the palette
  // is anywhere near this dark (mint is L = 0.45, the keyline L = 0.013).
  let dark = 0;
  for (let i = 0; i < size * size; i += 1) {
    const offset = i * 4;
    if (pixels[offset + 3] < 250) continue;
    const luminance = relativeLuminance([pixels[offset], pixels[offset + 1], pixels[offset + 2]]);
    if (luminance < 0.1) dark += 1;
  }
  const minimumDark = Math.max(6, Math.round(size * size * 0.04));
  check(
    'keyline between shapes',
    dark >= minimumDark,
    `${dark} dark px (need >= ${minimumDark}), ${counts.get('keyline')} an exact keyline match`,
  );

  // The keyline must actually separate the prism from the ground: walk left
  // from the prism centre and confirm white -> dark keyline -> ground.
  const cy = Math.round((62 / USER_SPACE) * size);
  const cx = Math.round((58 / USER_SPACE) * size);
  const isDark = (pixel) =>
    pixel[3] >= 250 && relativeLuminance([pixel[0], pixel[1], pixel[2]]) < 0.1;
  let sawWhite = false;
  let sawKeyline = false;
  let separated = false;
  for (let x = cx; x >= 0; x -= 1) {
    const pixel = pixelAt(pixels, size, x, cy);
    if (!sawWhite && near(pixel, BEAM, 24)) sawWhite = true;
    else if (sawWhite && !sawKeyline && isDark(pixel)) sawKeyline = true;
    else if (sawKeyline && near(pixel, GROUND, 40)) {
      separated = true;
      break;
    }
  }
  check(
    'prism edge keylined',
    separated,
    `scan left from (${cx},${cy}): white->keyline->ground ${separated ? 'seen' : 'not seen'}`,
  );

  const tally = NAMED_COLOURS.map(([name]) => `${name}:${counts.get(name)}`).join('  ');
  lines.push(`      pixels  ${tally}`);
  return { ok, lines };
}

/* ------------------------------------------------------------------ *
 * Contrast — the mark's colours against the mint ground
 * ------------------------------------------------------------------ */

/**
 * WCAG 2.2 relative luminance of an sRGB colour.
 * @param {number[]} colour `[r, g, b]`, each 0…255
 * @returns {number} relative luminance, 0…1
 */
function relativeLuminance(colour) {
  const [r, g, b] = colour.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG 2.2 contrast ratio between two colours.
 * @param {number[]} a `[r, g, b]`
 * @param {number[]} b `[r, g, b]`
 * @returns {number} contrast ratio, 1…21
 */
function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Print the contrast of each mark colour against the mint ground.
 * @returns {void}
 */
function reportContrast() {
  const rows = [
    ['white prism / beam', PALETTE.beam, BEAM],
    ['arm 1 red', PALETTE.arms[0], ARMS[0]],
    ['arm 2 amber', PALETTE.arms[1], ARMS[1]],
    ['arm 3 blue', PALETTE.arms[2], ARMS[2]],
    ['keyline', PALETTE.keyline, KEYLINE],
  ];
  process.stdout.write(`icons: contrast against the mint ground ${PALETTE.ground}\n`);
  for (const [label, hex, colour] of rows) {
    const ratio = contrastRatio(colour, GROUND).toFixed(2);
    process.stdout.write(`icons:   ${label.padEnd(20)} ${hex}  ${ratio}:1\n`);
  }
}

/* ------------------------------------------------------------------ *
 * Entry point
 * ------------------------------------------------------------------ */

function main() {
  const verifyOnly = process.argv.includes('--verify');

  if (!verifyOnly) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
    for (const size of SIZES) {
      const file = join(OUTPUT_DIR, `icon${size}.png`);
      writeFileSync(file, encodePNG(size, renderRGBA(size)));
      process.stdout.write(
        `icons: wrote ${relative(PROJECT_ROOT, file).split(sep).join('/')} ` +
          `(${VARIANT_FOR_SIZE[size]} artwork)\n`,
      );
    }
  }

  let failures = 0;
  for (const size of SIZES) {
    const file = join(OUTPUT_DIR, `icon${size}.png`);
    const name = relative(PROJECT_ROOT, file).split(sep).join('/');
    const { ok, detail, idat } = verifyPNG(file, size);
    if (!ok) failures += 1;
    process.stdout.write(`icons: ${ok ? 'OK  ' : 'FAIL'} ${name} — ${detail}\n`);
    if (!ok) continue;
    const art = inspectArtwork(idat, size);
    if (!art.ok) failures += 1;
    process.stdout.write(`${art.lines.join('\n')}\n`);
  }

  reportContrast();

  if (failures > 0) {
    process.stderr.write(`\nicons: ${failures} check group(s) failed verification\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`icons: ${SIZES.length} of ${SIZES.length} verified\n`);
}

main();
