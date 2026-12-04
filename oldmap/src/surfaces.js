// Surface library: the relief and the shine of the game's painted textures, made from the pictures themselves when the game starts,
// plus the weathering noise the facades use. Nothing is downloaded.
// - Normal maps: a height field read from a texture (its brightness, or any function of the pixel), softened and differentiated. Dark joints,
//   cracks and window openings sink; bright stones, sills and plaster stand out.
// - Roughness maps: from the same height field (polished cobble tops, rough joints), in the green channel, where three.js reads roughness.
// - Wear: a tileable noise texture (R big blotches, G rain streaks, B mid-sized patches) for grime, faded and peeled paint.
// The colour textures are sRGB; everything made here is data, so it is linear (NoColorSpace) and the GPU never colour-converts it.
import * as THREE from 'three';

const made = new WeakMap(); // colour texture -> its maps, made once
const lum = (r, g, b) => r * 0.2126 + g * 0.7152 + b * 0.0722;

/** The pixels of a texture as the GPU sees them, bottom row first: data textures are uploaded as they are, canvases are flipped on upload. */
function pixels(tex) {
  const img = tex.image;
  if (img.data) return { w: img.width, h: img.height, d: img.data, flip: tex.flipY };
  let c = img;
  if (!c.getContext) { c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); }
  return { w: c.width, h: c.height, d: c.getContext('2d').getImageData(0, 0, c.width, c.height).data, flip: tex.flipY };
}

/** Height of every pixel, bottom row first. `fn(r, g, b, a)` gets the colour 0..1 and the alpha 0..255. */
function heights({ w, h, d, flip }, fn) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = flip ? h - 1 - y : y;
    for (let x = 0; x < w; x++) { const i = (sy * w + x) * 4; out[y * w + x] = fn(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, d[i + 3]); }
  }
  return out;
}

/** `n` passes of a 3 × 3 box blur, wrapping round the edges (the textures tile): rounded bevels instead of one-pixel steps. */
function blur(f, w, h, n) {
  let a = f, b = new Float32Array(f.length);
  for (let k = 0; k < n; k++) {
    for (let y = 0; y < h; y++) {
      const r0 = ((y + h - 1) % h) * w, r1 = y * w, r2 = ((y + 1) % h) * w;
      for (let x = 0; x < w; x++) {
        const x0 = (x + w - 1) % w, x2 = (x + 1) % w;
        b[r1 + x] = (a[r0 + x0] + a[r0 + x] + a[r0 + x2] + a[r1 + x0] + a[r1 + x] + a[r1 + x2] + a[r2 + x0] + a[r2 + x] + a[r2 + x2]) / 9;
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

/** A tiling, mipmapped data texture (linear: normals, roughness, noise). */
function dataTexture(arr, w, h) {
  const t = new THREE.DataTexture(arr, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/**
 * Normal and roughness maps for a colour texture (made once per texture, then shared).
 * o.height(r, g, b, a) -> height (default: brightness); o.soften: blur passes (default 1);
 * o.normal: relief strength, per texel of a texture o.base texels wide (default: the texture's own width), so a sharper copy of a texture
 * gets the same relief; o.rough: [smooth, rough], the roughness of the highest and the lowest points (no roughness map without it).
 * Returns { normalMap, roughnessMap }; set them on the material with the colour map (same texture coordinates, same repeat).
 */
export function surfaceMaps(tex, o = {}) {
  if (made.has(tex)) return made.get(tex);
  const p = pixels(tex), { w, h } = p;
  const f = blur(heights(p, o.height || lum), w, h, o.soften ?? 1);
  const k = (o.normal ?? 2) * (w / (o.base ?? w)) / 8; // the Sobel sums below are 8 × the slope per texel
  const nm = new Uint8Array(w * h * 4), rough = o.rough ? new Uint8Array(w * h * 4) : null;
  let lo = Infinity, hi = -Infinity;
  for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let y = 0; y < h; y++) {
    const r0 = ((y + h - 1) % h) * w, r1 = y * w, r2 = ((y + 1) % h) * w; // r2 is the row above (bottom row first)
    for (let x = 0; x < w; x++) {
      const x0 = (x + w - 1) % w, x2 = (x + 1) % w;
      const gx = (f[r0 + x2] + 2 * f[r1 + x2] + f[r2 + x2] - f[r0 + x0] - 2 * f[r1 + x0] - f[r2 + x0]) * k; // slope along u
      const gy = (f[r2 + x0] + 2 * f[r2 + x] + f[r2 + x2] - f[r0 + x0] - 2 * f[r0 + x] - f[r0 + x2]) * k; // slope along v
      const inv = 1 / Math.hypot(gx, gy, 1), i = (r1 + x) * 4;
      nm[i] = (0.5 - 0.5 * gx * inv) * 255; nm[i + 1] = (0.5 - 0.5 * gy * inv) * 255; nm[i + 2] = (0.5 + 0.5 * inv) * 255; nm[i + 3] = 255;
      if (rough) {
        const t = (f[r1 + x] - lo) / (hi - lo || 1), r = o.rough[1] + (o.rough[0] - o.rough[1]) * t;
        rough[i] = rough[i + 1] = rough[i + 2] = r * 255; rough[i + 3] = 255;
      }
    }
  }
  const out = { normalMap: dataTexture(nm, w, h), roughnessMap: rough ? dataTexture(rough, w, h) : null };
  for (const t of [out.normalMap, out.roughnessMap]) if (t) { t.repeat.copy(tex.repeat); t.offset.copy(tex.offset); }
  made.set(tex, out);
  return out;
}

// ---------------------------------------------------------------- weathering noise
/** Deterministic random numbers (mulberry32), so every run weathers the city the same way. */
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Tileable value noise, `cx` × `cy` cells over an S × S image. */
function valueNoise(S, cx, cy, rand) {
  const g = Float32Array.from({ length: cx * cy }, rand), out = new Float32Array(S * S), sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < S; y++) {
    const fy = (y / S) * cy, iy = Math.floor(fy), ty = sm(fy - iy), y0 = (iy % cy) * cx, y1 = ((iy + 1) % cy) * cx;
    for (let x = 0; x < S; x++) {
      const fx = (x / S) * cx, ix = Math.floor(fx), tx = sm(fx - ix), x0 = ix % cx, x1 = (ix + 1) % cx;
      const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * tx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * tx;
      out[y * S + x] = a + (b - a) * ty;
    }
  }
  return out;
}

/** Octaves of value noise ([cells across, cells down, weight]...), stretched to fill 0..1 (so shader thresholds read as shares of the area). */
function fbm(S, layers, rand) {
  const sum = new Float32Array(S * S);
  for (const [cx, cy, wgt] of layers) { const n = valueNoise(S, cx, cy, rand); for (let i = 0; i < sum.length; i++) sum[i] += n[i] * wgt; }
  let lo = Infinity, hi = -Infinity;
  for (const v of sum) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < sum.length; i++) sum[i] = (sum[i] - lo) / (hi - lo || 1);
  return sum;
}

let wear = null;
/** The facades' weathering noise: R big blotches, G rain streaks (narrow, long), B mid-sized patches. 128 × 128, tiles both ways. */
export function wearTexture() {
  if (wear) return wear;
  const S = 128, rand = seeded(1970), out = new Uint8Array(S * S * 4);
  const R = fbm(S, [[4, 4, 0.5], [8, 8, 0.3], [16, 16, 0.2]], rand);
  const G = fbm(S, [[32, 4, 0.7], [64, 8, 0.3]], rand);
  const B = fbm(S, [[8, 8, 0.5], [16, 16, 0.3], [32, 32, 0.2]], rand);
  for (let i = 0; i < S * S; i++) { out[i * 4] = R[i] * 255; out[i * 4 + 1] = G[i] * 255; out[i * 4 + 2] = B[i] * 255; out[i * 4 + 3] = 255; }
  return (wear = dataTexture(out, S, S));
}
