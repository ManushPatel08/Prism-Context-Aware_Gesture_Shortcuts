/**
 * Shared PNG container helpers for the PRISM asset tools (dev-only, zero
 * dependencies — SRS NFR-09). Used by `make-icons.mjs` and `make-promo.mjs`.
 *
 * PNGs are built by hand: IHDR / IDAT / IEND chunks, CRC-32 computed here,
 * pixel data compressed with Node's built-in `zlib`. No image library. The
 * encoder is deterministic: identical pixels always give identical bytes.
 */

import { deflateSync, inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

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
export function crc32(buffer) {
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
 * @param {number} width width in pixels
 * @param {number} height height in pixels
 * @param {Buffer} pixels `width * height * 4` RGBA bytes, row-major
 * @returns {Buffer} complete PNG file bytes
 */
export function encodePNG(width, height, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: truecolour with alpha
  ihdr[10] = 0; // compression: deflate
  ihdr[11] = 0; // filter method: adaptive
  ihdr[12] = 0; // interlace: none

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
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

/**
 * Re-read a written PNG, walk its chunks, validate every CRC and read IHDR.
 * @param {string} file absolute path to the PNG
 * @param {number} expectedWidth the width the file must declare
 * @param {number} expectedHeight the height the file must declare
 * @returns {{ ok: boolean, detail: string, bytes?: Buffer, idat?: Buffer, header?: object }}
 *   verdict, a printable summary, and the raw bytes for pixel decoding
 */
export function verifyPNG(file, expectedWidth, expectedHeight) {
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
  if (header.width !== expectedWidth || header.height !== expectedHeight) {
    return {
      ok: false,
      detail:
        `IHDR says ${header.width}x${header.height}, ` +
        `expected ${expectedWidth}x${expectedHeight}`,
    };
  }

  const detail =
    `IHDR ${header.width}x${header.height}, bit depth ${header.bitDepth}, ` +
    `colour type ${header.colourType} · chunks ${chunks.join('+')} · ` +
    `${chunks.length} CRCs OK · ${bytes.length} bytes`;
  return { ok: true, detail, bytes, idat: Buffer.concat(idatParts), header };
}

/**
 * Inflate and un-filter an 8-bit RGBA IDAT stream into pixels.
 * @param {Buffer} idat the concatenated IDAT payloads
 * @param {number} width width in pixels
 * @param {number} height height in pixels
 * @returns {Buffer} `width * height * 4` RGBA bytes
 */
export function decodeRGBA(idat, width, height) {
  const raw = inflateSync(idat);
  const stride = width * 4;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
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
