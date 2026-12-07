// Minimal PNG reader/writer for 8-bit non-interlaced RGBA, plus premultiplied area resize.
import zlib from 'node:zlib';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function decode(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG');
  let off = 8, w = 0, h = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error('expected 8-bit RGBA, non-interlaced');
    }
    if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * 4, px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= 4 ? px[y * stride + x - 4] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= 4 && y ? px[(y - 1) * stride + x - 4] : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * stride + x] = (v + pred) & 255;
    }
  }
  return { w, h, px };
}

const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = TABLE[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]), out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), data.length + 8);
  return out;
}
export function encode({ w, h, px }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export function bbox({ w, h, px }, threshold = 127) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > threshold) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// Colour is weighted by alpha, so transparent black never darkens the white edges.
export function resize(img, box, outW) {
  const outH = Math.round((box.h * outW) / box.w), sx = box.w / outW, sy = box.h / outH, px = Buffer.alloc(outW * outH * 4);
  for (let y = 0; y < outH; y++) for (let x = 0; x < outW; x++) {
    const left = box.x + x * sx, right = left + sx, top = box.y + y * sy, bottom = top + sy;
    let r = 0, g = 0, b = 0, a = 0, area = 0;
    for (let j = Math.floor(top); j < Math.ceil(bottom); j++) for (let i = Math.floor(left); i < Math.ceil(right); i++) {
      const weight = (Math.min(right, i + 1) - Math.max(left, i)) * (Math.min(bottom, j + 1) - Math.max(top, j));
      const o = (j * img.w + i) * 4, alpha = img.px[o + 3] * weight;
      r += img.px[o] * alpha; g += img.px[o + 1] * alpha; b += img.px[o + 2] * alpha; a += alpha; area += weight;
    }
    const o = (y * outW + x) * 4;
    if (a > 0) { px[o] = Math.round(r / a); px[o + 1] = Math.round(g / a); px[o + 2] = Math.round(b / a); }
    px[o + 3] = Math.round(a / area);
  }
  return { w: outW, h: outH, px };
}

// Recover the artwork's own pixel grid: every x and y where the silhouette steps,
// then merge filled cells into horizontal runs.
export function trace(img) {
  const on = (x, y) => img.px[(y * img.w + x) * 4 + 3] > 127;
  const edges = (count, other, at) => {
    const diff = [];
    for (let i = 1; i < count; i++) { let n = 0; for (let j = 0; j < other; j++) if (at(i, j) !== at(i - 1, j)) n++; if (n > 8) diff.push([i, n]); }
    const groups = [];
    for (const [i, n] of diff) { const g = groups.at(-1); if (g && i - g.at(-1)[0] <= 6) g.push([i, n]); else groups.push([[i, n]]); }
    return groups.map((g) => Math.round(g.reduce((s, [i, n]) => s + i * n, 0) / g.reduce((s, [, n]) => s + n, 0)));
  };
  const xs = edges(img.w, img.h, (x, y) => on(x, y)), ys = edges(img.h, img.w, (y, x) => on(x, y));
  const runs = [];
  for (let j = 0; j < ys.length - 1; j++) {
    const cy = (ys[j] + ys[j + 1]) >> 1;
    let start = -1;
    for (let i = 0; i < xs.length; i++) {
      const filled = i < xs.length - 1 && on((xs[i] + xs[i + 1]) >> 1, cy);
      if (filled && start < 0) start = i;
      if (!filled && start >= 0) { runs.push({ x: xs[start] - xs[0], y: ys[j] - ys[0], w: xs[i] - xs[start], h: ys[j + 1] - ys[j], i: start, j }); start = -1; }
    }
  }
  return { width: xs.at(-1) - xs[0], height: ys.at(-1) - ys[0], runs, cols: xs.length - 1, rows: ys.length - 1 };
}
