// PNG without a dependency, for the difference figure of the side-by-side comparison: decode (8-bit greyscale, grey
// with alpha, RGB, RGBA; not interlaced: what Chrome's screenshots are), encode RGBA, and compare two pictures. Pure:
// tested in tests/visual.test.js.
// @relation(STO-0036, scope=file)
'use strict';
const zlib = require('node:zlib');

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };

function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// → {width, height, data: RGBA Buffer}
function decode(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  let pos = 8, width = 0, height = 0, depth = 0, type = 0, interlace = 0;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos), kind = buf.toString('latin1', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (body.length !== len) throw new Error('truncated PNG');
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; type = body[9]; interlace = body[12];
    } else if (kind === 'IDAT') idat.push(body);
    else if (kind === 'IEND') break;
    pos += 12 + len;
  }
  if (!width || !height) throw new Error('PNG without IHDR');
  if (depth !== 8 || !(type in CHANNELS) || interlace) throw new Error('unsupported PNG (depth ' + depth + ', type ' + type + ', interlace ' + interlace + ')');
  const ch = CHANNELS[type], stride = width * ch;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  if (raw.length < (stride + 1) * height) throw new Error('truncated PNG data');
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0, b = y ? px[dst - stride + x] : 0, c = x >= ch && y ? px[dst - stride + x - ch] : 0;
      const v = raw[src + x];
      px[dst + x] = f === 0 ? v : f === 1 ? v + a : f === 2 ? v + b : f === 3 ? v + ((a + b) >> 1) : f === 4 ? v + paeth(a, b, c) : (() => { throw new Error('bad PNG filter ' + f); })();
    }
  }
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i++, j += ch) {
    const o = i * 4;
    if (ch === 1 || ch === 2) { data[o] = data[o + 1] = data[o + 2] = px[j]; data[o + 3] = ch === 2 ? px[j + 1] : 255; }
    else { data[o] = px[j]; data[o + 1] = px[j + 1]; data[o + 2] = px[j + 2]; data[o + 3] = ch === 4 ? px[j + 3] : 255; }
  }
  return { width, height, data };
}

function chunk(kind, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0); head.write(kind, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
  return Buffer.concat([head, body, crc]);
}

// {width, height, data: RGBA} → PNG (filter 0 on every row)
function encode(img) {
  const { width, height, data } = img;
  if (data.length !== width * height * 4) throw new Error('RGBA data of the wrong size');
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) data.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Compares a and b over the larger of their sizes: a pixel differs when a channel differs by more than `tolerance`
// or it lies outside one of them. → {width, height, differing, share, sameSize, image}: the figure is a faded
// grey copy of a, with the differing pixels in red.
function diff(a, b, tolerance = 0) {
  const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
  const out = Buffer.alloc(width * height * 4);
  let differing = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const inA = x < a.width && y < a.height, inB = x < b.width && y < b.height;
      const ia = (y * a.width + x) * 4, ib = (y * b.width + x) * 4;
      let same = inA && inB;
      for (let k = 0; same && k < 4; k++) if (Math.abs(a.data[ia + k] - b.data[ib + k]) > tolerance) same = false;
      if (same) {
        const g = Math.round((a.data[ia] * 0.3 + a.data[ia + 1] * 0.59 + a.data[ia + 2] * 0.11));
        out[o] = out[o + 1] = out[o + 2] = 255 - Math.round((255 - g) * 0.25); out[o + 3] = 255;
      } else { differing++; out[o] = 230; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 255; }
    }
  }
  return { width, height, differing, share: width * height ? differing / (width * height) : 0,
    sameSize: a.width === b.width && a.height === b.height, image: { width, height, data: out } };
}

module.exports = { decode, encode, diff };
