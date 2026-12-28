// Calvin's texture maps, made ready for the graphics card away from the game's own thread (heroshader.js asks for them once, while the game loads).
// Each layer comes as two small pictures: the colour, and a grey strip of three (the normal's x, its y, and the roughness, or for hair how solid it is).
// They leave here as compressed blocks with all their smaller sizes: BC7 (colour and roughness; BC3 where that is missing) and BC5 (normal), a quarter of the video memory of plain pictures.
// On a machine without those formats they are sent plain.
const pixels = async (url) => {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' });
  const c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close();
  return g.getImageData(0, 0, c.width, c.height).data;
};

/** Half the size: the mean of every four. */
function half(a, n, ch) {
  const m = n >> 1, o = new Uint8Array(m * m * ch);
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = (y * 2 * n + x * 2) * ch, j = i + n * ch, k = (y * m + x) * ch; for (let c = 0; c < ch; c++) o[k + c] = (a[i + c] + a[i + ch + c] + a[j + c] + a[j + ch + c] + 2) >> 2; }
  return o;
}

/** One channel of a 4 x 4 block (BC4): two ends and sixteen steps between them. */
function one(a, n, ch, c, bx, by, out, o) {
  let lo = 255, hi = 0; const at = (by * n + bx) * ch + c;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = a[at + (y * n + x) * ch]; if (v < lo) lo = v; if (v > hi) hi = v; }
  out[o] = hi; out[o + 1] = lo; for (let k = 2; k < 8; k++) out[o + k] = 0;
  if (hi === lo) return;
  const s = 7 / (hi - lo); let bits = 0, n_ = 0, p = o + 2;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const q = Math.round((hi - a[at + (y * n + x) * ch]) * s), i = q === 0 ? 0 : q === 7 ? 1 : q + 1;     // (0 is the high end, 1 the low one, 2 to 7 the steps down)
    bits |= i << n_; n_ += 3; while (n_ >= 8) { out[p++] = bits & 255; bits >>= 8; n_ -= 8; }
  }
}
/** The colour of a block (BC1): two ends on the line the sixteen colours lie along, and four steps. */
function colour(a, n, ch, bx, by, out, o) {
  const at = (by * n + bx) * ch; let r0 = 255, g0 = 255, b0 = 255, r1 = 0, g1 = 0, b1 = 0, mr = 0, mg = 0, mb = 0;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const i = at + (y * n + x) * ch, r = a[i], g = a[i + 1], b = a[i + 2]; if (r < r0) r0 = r; if (r > r1) r1 = r; if (g < g0) g0 = g; if (g > g1) g1 = g; if (b < b0) b0 = b; if (b > b1) b1 = b; mr += r; mg += g; mb += b; }
  mr /= 16; mg /= 16; mb /= 16; let rg = 0, gb = 0;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const i = at + (y * n + x) * ch, g = a[i + 1] - mg; rg += (a[i] - mr) * g; gb += (a[i + 2] - mb) * g; }
  const ir = (r1 - r0) / 16, ig = (g1 - g0) / 16, ib = (b1 - b0) / 16; r0 += ir; r1 -= ir; g0 += ig; g1 -= ig; b0 += ib; b1 -= ib;
  if (rg < 0) { const t = r0; r0 = r1; r1 = t; } if (gb < 0) { const t = b0; b0 = b1; b1 = t; }
  let A = (Math.round(r1 * 31 / 255) << 11) | (Math.round(g1 * 63 / 255) << 5) | Math.round(b1 * 31 / 255), B = (Math.round(r0 * 31 / 255) << 11) | (Math.round(g0 * 63 / 255) << 5) | Math.round(b0 * 31 / 255);
  if (A < B) { const t = A; A = B; B = t; }
  out[o] = A & 255; out[o + 1] = A >> 8; out[o + 2] = B & 255; out[o + 3] = B >> 8; if (A === B) { out[o + 4] = out[o + 5] = out[o + 6] = out[o + 7] = 0; return; }
  const ar = (A >> 11) * 255 / 31, ag = ((A >> 5) & 63) * 255 / 63, ab = (A & 31) * 255 / 31, dr = (B >> 11) * 255 / 31 - ar, dg = ((B >> 5) & 63) * 255 / 63 - ag, db = (B & 31) * 255 / 31 - ab, s = 3 / (dr * dr + dg * dg + db * db);
  for (let y = 0; y < 4; y++) { let row = 0; for (let x = 0; x < 4; x++) { const i = at + (y * n + x) * ch; let q = Math.round(((a[i] - ar) * dr + (a[i + 1] - ag) * dg + (a[i + 2] - ab) * db) * s); q = q <= 0 ? 0 : q >= 3 ? 1 : q + 1; row |= q << (x * 2); } out[o + 4 + y] = row; }
}
/** All four channels of a block (BC7, its mode 6): two ends on the line the sixteen values lie along, seven bits and a shared eighth each, and sixteen steps. */
const v4 = new Float64Array(64), ax = new Float64Array(4), mean = new Float64Array(4), w4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64], E = new Int32Array(8), step = new Int32Array(16);
function fineBlock(a, n, bx, by, out, o) {
  const at = (by * n + bx) * 4; mean.fill(0);
  for (let y = 0, k = 0; y < 4; y++) for (let x = 0; x < 4; x++, k += 4) { const i = at + (y * n + x) * 4; for (let c = 0; c < 4; c++) mean[c] += v4[k + c] = a[i + c]; }
  for (let c = 0; c < 4; c++) mean[c] /= 16;
  let far = -1, fd = -1; for (let k = 0; k < 64; k += 4) { let d = 0; for (let c = 0; c < 4; c++) { const e = v4[k + c] -= mean[c]; d += e * e; } if (d > fd) { fd = d; far = k; } }
  for (let c = 0; c < 4; c++) ax[c] = v4[far + c];
  for (let it = 0; it < 3; it++) { let s0 = 0, s1 = 0, s2 = 0, s3 = 0; for (let k = 0; k < 64; k += 4) { const d = v4[k] * ax[0] + v4[k + 1] * ax[1] + v4[k + 2] * ax[2] + v4[k + 3] * ax[3]; s0 += d * v4[k]; s1 += d * v4[k + 1]; s2 += d * v4[k + 2]; s3 += d * v4[k + 3]; } const l = Math.hypot(s0, s1, s2, s3) || 1; ax[0] = s0 / l; ax[1] = s1 / l; ax[2] = s2 / l; ax[3] = s3 / l; }
  let lo = 1e9, hi = -1e9; for (let k = 0; k < 64; k += 4) { const d = v4[k] * ax[0] + v4[k + 1] * ax[1] + v4[k + 2] * ax[2] + v4[k + 3] * ax[3]; if (d < lo) lo = d; if (d > hi) hi = d; }
  let p0 = 0, p1 = 0;
  for (let e = 0; e < 2; e++) { const t = e ? hi : lo; let best = 1e9, bp = 0; for (let p = 0; p < 2; p++) { let er = 0; for (let c = 0; c < 4; c++) { const v = Math.min(255, Math.max(0, mean[c] + ax[c] * t)), q = Math.min(127, Math.max(0, Math.round((v - p) / 2))); er += (q * 2 + p - v) ** 2; } if (er < best) { best = er; bp = p; } } for (let c = 0; c < 4; c++) { const v = Math.min(255, Math.max(0, mean[c] + ax[c] * t)); E[c * 2 + e] = Math.min(127, Math.max(0, Math.round((v - bp) / 2))); } e ? p1 = bp : p0 = bp; }
  let dd = 0, d0 = 0; for (let c = 0; c < 4; c++) { const b = E[c * 2] * 2 + p0, d = E[c * 2 + 1] * 2 + p1 - b; ax[c] = d; dd += d * d; d0 += (mean[c] - b) * d; }
  for (let k = 0; k < 16; k++) { let s = 0; if (dd) { s = (d0 + v4[k * 4] * ax[0] + v4[k * 4 + 1] * ax[1] + v4[k * 4 + 2] * ax[2] + v4[k * 4 + 3] * ax[3]) / dd * 64; let q = Math.min(15, Math.max(0, Math.round(s * 15 / 64))); while (q < 15 && Math.abs(w4[q + 1] - s) < Math.abs(w4[q] - s)) q++; while (q > 0 && Math.abs(w4[q - 1] - s) < Math.abs(w4[q] - s)) q--; s = q; } step[k] = s; }
  if (step[0] > 7) { for (let k = 0; k < 16; k++) step[k] = 15 - step[k]; for (let c = 0; c < 8; c += 2) { const t = E[c]; E[c] = E[c + 1]; E[c + 1] = t; } const t = p0; p0 = p1; p1 = t; }
  let acc = 64, bits = 7, p = o; const put = (v, b) => { acc |= v << bits; bits += b; while (bits >= 8) { out[p++] = acc & 255; acc >>>= 8; bits -= 8; } };
  for (let c = 0; c < 8; c++) put(E[c], 7); put(p0, 1); put(p1, 1); put(step[0], 3); for (let k = 1; k < 16; k++) put(step[k], 4);
}
function blocks(a, n, ch, fine) {
  const m = Math.max(1, n >> 2), out = new Uint8Array(m * m * 16); let o = 0; if (n < 4) { const b = new Uint8Array(16 * ch); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) for (let c = 0; c < ch; c++) b[(y * 4 + x) * ch + c] = a[((y % n) * n + (x % n)) * ch + c]; a = b; n = 4; }
  for (let y = 0; y < n; y += 4) for (let x = 0; x < n; x += 4) { if (ch === 4 && fine) fineBlock(a, n, x, y, out, o); else if (ch === 4) { one(a, n, 4, 3, x, y, out, o); colour(a, n, 4, x, y, out, o + 8); } else { one(a, n, 2, 0, x, y, out, o); one(a, n, 2, 1, x, y, out, o + 8); } o += 16; }
  return out;
}

onmessage = async (e) => {
  const { col, dat, layer, packed, fine } = e.data;
  try {
    const [C, D] = await Promise.all([pixels(col), pixels(dat)]), n = Math.round(Math.sqrt(C.length / 4)), N = n * n;
    // (the strip is drawn upside down with the picture: its first panel is at the bottom, so after the turn it is the first in memory again)
    let a = new Uint8Array(N * 4), b = new Uint8Array(N * 2);
    for (let i = 0; i < N; i++) { a[i * 4] = C[i * 4]; a[i * 4 + 1] = C[i * 4 + 1]; a[i * 4 + 2] = C[i * 4 + 2]; b[i * 2] = D[i * 4]; b[i * 2 + 1] = D[(i + N) * 4]; a[i * 4 + 3] = D[(i + N * 2) * 4]; }
    const cm = [], nm = [];
    for (let s = n; ; s >>= 1) { cm.push(packed ? blocks(a, s, 4, fine) : a); nm.push(packed ? blocks(b, s, 2) : b); if (s === 1) break; a = half(a, s, 4); b = half(b, s, 2); }
    postMessage({ layer, size: n, cm, nm }, [...cm, ...nm].map((x) => x.buffer));
  } catch (err) { postMessage({ layer, error: String(err) }); }
};
