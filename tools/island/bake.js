// Isla Roja island baker. Reads the world design (src/islandData.js) and writes:
//   assets/island/height.png  R,G: 16-bit elevation (0..EMAX) · B: signed coast distance in pixels ((sd + 64) * 2)
//   assets/island/color.png   ground albedo (fields, forests, swamps, beaches, sea floor), lightly shaded
//   assets/island/bio1.png    R forest · G farmland · B swamp           (scenery density for island.js)
//   assets/island/bio2.png    R sand · G cattle · B scrub / red earth
//   assets/island/map.png     the printed map of the whole island (the M map in the game)
//   docs/maps/*.png           thematic maps for the design document (regions, roads, railways, transport, land use, landmarks, cities)
// Havana's shoreline (the old map: Malecón, harbour mouth and bay) is carried over from tools/island/havana-coast.png.
import * as D from '../../src/islandData.js';
import { registerTowns } from '../../src/islandTowns.js';
import { buildLayout, EXTRA } from '../../src/world.js';
import { ground } from '../../src/ground.js';

const { SCALE, OX, OZ, GW, GH, HM, EMAX } = D, N = GW * GH;
const $ = (id) => document.getElementById(id);
const logEl = $('log'); const log = (s) => { logEl.textContent += s + '\n'; console.log(s); };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const kmX = (x) => (OX + (x + 0.5) * SCALE) / 1000, kmZ = (z) => (OZ + (z + 0.5) * SCALE) / 1000;
const pxX = (kx) => (kx * 1000 - OX) / SCALE - 0.5, pxZ = (kz) => (kz * 1000 - OZ) / SCALE - 0.5;
const PXKM = 1000 / SCALE; // pixels per km
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------------------------------------------------------------- noise
function hash2(i, j, s) { let h = (i * 374761393 + j * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, z, s = 0) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(i, j, s), b = hash2(i + 1, j, s), c = hash2(i, j + 1, s), d = hash2(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, oct = 4, s = 0) { let t = 0, a = 0.5, f = 1, n = 0; for (let k = 0; k < oct; k++) { t += a * vnoise(x * f, z * f, s + k * 17); n += a; a *= 0.5; f *= 2.03; } return t / n; }
function ridged(x, z, oct = 4, s = 0) { let t = 0, a = 0.5, f = 1, n = 0; for (let k = 0; k < oct; k++) { const v = 1 - Math.abs(2 * vnoise(x * f, z * f, s + k * 31) - 1); t += a * v * v; n += a; a *= 0.5; f *= 2.1; } return t / n; }
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- geometry helpers
function segDist(px, pz, ax, az, bx, bz) {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez, t = l2 ? clamp(((px - ax) * ex + (pz - az) * ez) / l2, 0, 1) : 0;
  return [Math.hypot(ax + ex * t - px, az + ez * t - pz), t];
}
/** For every pixel within R km of a polyline (km): fn(index, distanceKm, kx, kz). */
function nearPolyline(pts, R, fn) {
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(pxX(Math.min(...xs) - R))), x1 = Math.min(GW - 1, Math.ceil(pxX(Math.max(...xs) + R)));
  const z0 = Math.max(0, Math.floor(pxZ(Math.min(...zs) - R))), z1 = Math.min(GH - 1, Math.ceil(pxZ(Math.max(...zs) + R)));
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const kx = kmX(x), kz = kmZ(z); let d = 1e9;
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; if (kx < Math.min(a[0], b[0]) - R || kx > Math.max(a[0], b[0]) + R || kz < Math.min(a[1], b[1]) - R || kz > Math.max(a[1], b[1]) + R) continue; const [dd] = segDist(kx, kz, a[0], a[1], b[0], b[1]); if (dd < d) d = dd; }
    if (d < R) fn(z * GW + x, d, kx, kz);
  }
}
function nearEllipse(e, scale, fn) {
  const R = Math.max(e.r[0], e.r[1]) * scale;
  const x0 = Math.max(0, Math.floor(pxX(e.c[0] - R))), x1 = Math.min(GW - 1, Math.ceil(pxX(e.c[0] + R))), z0 = Math.max(0, Math.floor(pxZ(e.c[1] - R))), z1 = Math.min(GH - 1, Math.ceil(pxZ(e.c[1] + R)));
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const kx = kmX(x), kz = kmZ(z), q = D.ellipseQ(e, kx, kz); if (q < scale) fn(z * GW + x, q, kx, kz); }
}
const ellipseRing = (e, n = 48) => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2, c = Math.cos(e.a || 0), s = Math.sin(e.a || 0), x = Math.cos(t) * e.r[0], z = Math.sin(t) * e.r[1]; return [e.c[0] + x * c - z * s, e.c[1] + x * s + z * c]; });
/** A coastline made natural: every edge cut into ~25 m pieces pushed in and out by noise. */
function jitter(ring, amp = 0.014) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 0.025)), nx = -(b[1] - a[1]) / (L || 1), nz = (b[0] - a[0]) / (L || 1);
    for (let k = 0; k < n; k++) {
      const t = k / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, o = amp * ((fbm(x * 14, z * 14, 3, 5) - 0.5) * 2.2 + (vnoise(x * 70, z * 70, 9) - 0.5) * 0.6);
      out.push([x + nx * o, z + nz * o]);
    }
  }
  return out;
}
function kmCanvas(w = GW, h = GH) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(PXKM, 0, 0, PXKM, -OX / SCALE, -OZ / SCALE); return [c, g]; }
const path = (g, ring, close = true) => { g.beginPath(); ring.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); if (close) g.closePath(); };

// ---------------------------------------------------------------- distance transform (Felzenszwalb)
function edt(feature) { // squared distance (px) from every pixel to the nearest pixel where feature is true
  const INF = 1e20, f = new Float64Array(Math.max(GW, GH)), d = new Float64Array(Math.max(GW, GH)), v = new Int32Array(Math.max(GW, GH)), zz = new Float64Array(Math.max(GW, GH) + 1), out = new Float32Array(N);
  const pass = (n) => {
    let k = 0; v[0] = 0; zz[0] = -INF; zz[1] = INF;
    for (let q = 1; q < n; q++) { let s; do { const r = v[k]; s = ((f[q] + q * q) - (f[r] + r * r)) / (2 * q - 2 * r); if (s <= zz[k]) k--; else break; } while (k >= 0); k++; v[k] = q; zz[k] = s; zz[k + 1] = INF; }
    k = 0; for (let q = 0; q < n; q++) { while (zz[k + 1] < q) k++; const r = v[k]; d[q] = (q - r) * (q - r) + f[r]; }
  };
  for (let x = 0; x < GW; x++) { for (let y = 0; y < GH; y++) f[y] = feature[y * GW + x] ? 0 : INF; pass(GH); for (let y = 0; y < GH; y++) out[y * GW + x] = d[y]; }
  for (let y = 0; y < GH; y++) { for (let x = 0; x < GW; x++) f[x] = out[y * GW + x]; pass(GW); for (let x = 0; x < GW; x++) out[y * GW + x] = d[x]; }
  return out;
}
function signedDistance(mask) {
  const land = edt(mask.map((m) => !m)), sea = edt(mask), sd = new Float32Array(N);
  for (let i = 0; i < N; i++) sd[i] = mask[i] ? Math.sqrt(land[i]) - 0.5 : -(Math.sqrt(sea[i]) - 0.5);
  return sd;
}
const loadImg = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('cannot load ' + url)); i.src = url; });
function imgData(img) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; }

// ================================================================ the bake
async function bake() {
  logEl.textContent = ''; $('out').textContent = '';
  const T0 = performance.now(), t = (s) => log(`${((performance.now() - T0) / 1000).toFixed(1)}s  ${s}`);
  registerTowns();

  // ---- 1. the coast: polygons drawn and read back, Havana's old shore blended in, lagoons and river mouths cut out
  const [mc, mg] = kmCanvas();
  mg.fillStyle = '#000'; mg.fillRect(-10, -10, 30, 30); mg.fillStyle = '#fff';
  path(mg, jitter(D.MAIN)); mg.fill();
  for (const isle of D.ISLES) { path(mg, jitter(isle.ring)); mg.fill(); }
  for (const c of D.CAYS) { path(mg, jitter(ellipseRing(c), 0.006)); mg.fill(); }
  // the approved concept coast (tools/island/coast.png, exported by tools/island/preview/concept.html?export) replaces the polygons
  const coastImg = await loadImg('../../tools/island/coast.png?' + Date.now()).catch(() => null);
  if (coastImg && coastImg.width === GW && coastImg.height === GH) { mg.setTransform(1, 0, 0, 1, 0, 0); mg.drawImage(coastImg, 0, 0); log('coast: concept mask'); }
  let px = mg.getImageData(0, 0, GW, GH).data; const maskNew = new Uint8Array(N); for (let i = 0; i < N; i++) maskNew[i] = px[i * 4] > 127 ? 1 : 0;
  const sdNew = signedDistance(maskNew);
  const crop = await loadImg('../../' + D.LEGACY.file), cp = imgData(crop), cw = crop.width, chh = crop.height;
  const ox = Math.round((OX - D.LEGACY.gx0) / SCALE), oz = Math.round((OZ - D.LEGACY.gz0) / SCALE); // crop pixel of image pixel (0,0)
  const K = D.KEEP; let mask = new Uint8Array(N);
  for (let z = 0; z < GH; z++) for (let x = 0; x < GW; x++) {
    const i = z * GW + x, kx = kmX(x), kz = kmZ(z);
    const w = ss(0, K.feather, Math.min(kx - K.x0, K.x1 - kx, kz - K.z0, K.z1 - kz)), cx = x + ox, cz = z + oz;
    let sd = sdNew[i];
    if (w > 0 && cx >= 0 && cz >= 0 && cx < cw && cz < chh) sd = mix(sd, cp[(cz * cw + cx) * 4 + 2] / 2 - 64, w);
    mask[i] = sd > 0 ? 1 : 0;
  }
  const [wc, wg] = kmCanvas(); wg.fillStyle = '#000'; wg.fillRect(-10, -10, 30, 30); wg.fillStyle = wg.strokeStyle = '#fff'; wg.lineCap = 'round';
  for (const l of D.LAGOONS) { path(wg, jitter(ellipseRing(l), 0.008)); wg.fill(); }
  const riverSp = D.RIVERS.map((r) => ({ ...r, sp: D.spline(r.pts, 0.006) }));
  for (const r of riverSp) {
    if (!r.estuary) continue;
    let acc = 0; const L = []; r.sp.forEach((p, i) => { if (i) acc += Math.hypot(p[0] - r.sp[i - 1][0], p[1] - r.sp[i - 1][1]); L.push(acc); });
    for (let i = 1; i < r.sp.length; i++) { const left = acc - L[i]; if (left > r.estuary) continue; const k = 1 - left / r.estuary; wg.lineWidth = (r.w / 1000) * (0.55 + 0.9 * k); wg.beginPath(); wg.moveTo(...r.sp[i - 1]); wg.lineTo(...r.sp[i]); wg.stroke(); }
  }
  px = wg.getImageData(0, 0, GW, GH).data; for (let i = 0; i < N; i++) if (px[i * 4] > 127) mask[i] = 0;
  const SD = signedDistance(mask), DK = new Float32Array(N); for (let i = 0; i < N; i++) DK[i] = (SD[i] * SCALE) / 1000; // km to the coast (+ land)
  t('coast');
  ground.set({ y: (x, z) => { const ix = clamp(Math.round((x - OX) / SCALE - 0.5), 0, GW - 1), iz = clamp(Math.round((z - OZ) / SCALE - 0.5), 0, GH - 1); return mask[iz * GW + ix] ? 0.1 : -1; } });
  const layout = buildLayout(); t(`city layout: ${layout.blocks.length} blocks`);

  // ---- 2. elevation
  const E = new Float32Array(N);
  for (let z = 0; z < GH; z++) for (let x = 0; x < GW; x++) {
    const i = z * GW + x; if (!mask[i]) continue;
    const kx = kmX(x), kz = kmZ(z), d = DK[i];
    E[i] = 0.035 + 0.11 * ss(0, 1.3, d) + (fbm(kx * 2.6, kz * 2.6, 4, 1) - 0.5) * 0.12 * ss(0, 0.5, d) + (fbm(kx * 11, kz * 11, 3, 2) - 0.5) * 0.035 * ss(0, 0.15, d);
  }
  const roadsIn = (kx, kz, R) => D.ROADS.some((r) => !r.m && r.pts.some((p, i) => i < r.pts.length - 1 && segDist(kx, kz, p[0], p[1], r.pts[i + 1][0], r.pts[i + 1][1])[0] < R));
  for (const r of D.RIDGES) {
    const sp = D.spline(r.pts, 0.02);
    nearPolyline(sp, r.hw, (i, d, kx, kz) => {
      if (!mask[i]) return;
      const tt = d / r.hw, prof = (1 - tt * tt) ** 2; let h = r.h * prof * (0.55 + 0.65 * ridged(kx * 7, kz * 7, 4, 3)) * (0.78 + 0.44 * fbm(kx * 1.7, kz * 1.7, 2, 4));
      for (const [sx, sz, sr] of r.saddles || []) h *= 1 - 0.68 * ss(sr, 0, Math.hypot(kx - sx, kz - sz));
      E[i] += h;
    });
  }
  for (const m of D.MASSIFS) nearEllipse(m, 1, (i, q, kx, kz) => { if (mask[i]) E[i] += m.h * (1 - q * q) ** 2 * (0.5 + 0.7 * ridged(kx * 6, kz * 6, 4, 6)); });
  for (const m of D.MESAS) nearEllipse(m, 1.05, (i, q, kx, kz) => { if (mask[i]) E[i] += m.h * ss(1.02, 0.84, q + (fbm(kx * 30, kz * 30, 2, 7) - 0.5) * 0.08) * (0.96 + 0.06 * fbm(kx * 20, kz * 20, 2, 8)); });
  const mogotes = [];
  for (const f of D.MOGOTES) {
    const r = rng(f.seed);
    for (let k = 0, tries = 0; k < f.n && tries < 2000; tries++) {
      const u = (r() * 2 - 1), v = (r() * 2 - 1); if (u * u + v * v > 1) continue;
      const c = Math.cos(f.a), s = Math.sin(f.a), kx = f.c[0] + u * f.r[0] * c - v * f.r[1] * s, kz = f.c[1] + u * f.r[0] * s + v * f.r[1] * c;
      const rad = mix(f.rad[0], f.rad[1], r()), h = mix(f.h[0], f.h[1], r());
      if (roadsIn(kx, kz, rad + 0.05) || mogotes.some((m) => Math.hypot(m.kx - kx, m.kz - kz) < (m.rad + rad) * 0.9)) continue;
      mogotes.push({ kx, kz, rad, h }); k++;
    }
  }
  for (const m of mogotes) nearEllipse({ c: [m.kx, m.kz], r: [m.rad, m.rad * 0.85], a: m.kx * 3 }, 1, (i, q, kx, kz) => { if (mask[i]) E[i] += m.h * (1 - q ** 4) ** 0.55 * (0.85 + 0.3 * fbm(kx * 40, kz * 40, 2, 10)); });
  for (const c of D.CLIFFS) nearPolyline(c.pts, 0.3, (i, d) => { if (mask[i]) E[i] = Math.max(E[i], c.h * ss(0.3, 0.06, d) * ss(0, 0.05, DK[i])); });
  t(`relief (${mogotes.length} mogotes)`);
  // rivers: valleys (gorges cut deep), and the distance to the nearest channel for painting
  const RD = new Float32Array(N).fill(9), RW = new Float32Array(N);
  for (const r of riverSp) {
    const vw = r.gorge ? 0.075 : 0.06;
    nearPolyline(r.sp, vw, (i, d) => {
      if (d < RD[i]) { RD[i] = d; RW[i] = r.w; }
      if (!mask[i]) return;
      const k = ss(vw, 0, d); E[i] = E[i] * (1 - k * (r.gorge ? 0.93 : 0.5)) + 0.004 * k;
    });
  }
  // road and rail corridors: the ground along each is lowered to a profile no steeper than the road may climb, so roads find passes
  const corridor = (pts, hw, grade, spans = []) => {
    const sp = D.spline(pts, 0.01), n = sp.length, T = new Float32Array(n);
    sp.forEach(([kx, kz], k) => { const x = clamp(Math.round(pxX(kx)), 0, GW - 1), z = clamp(Math.round(pxZ(kz)), 0, GH - 1); T[k] = E[z * GW + x]; });
    const sm = T.map((_, k) => { let s = 0, c = 0; for (let j = -4; j <= 4; j++) if (T[k + j] !== undefined) { s += T[k + j]; c++; } return s / c; });
    const skip = new Uint8Array(n);
    for (const [a, b] of spans) { const ia = nearestIdx(sp, a), ib = nearestIdx(sp, b), lo = Math.min(ia, ib), hi = Math.max(ia, ib); for (let k = lo; k <= hi; k++) { skip[k] = 1; sm[k] = mix(sm[lo], sm[hi], (k - lo) / Math.max(1, hi - lo)); } }
    const g = (grade * 10) / HM, U = sm.slice();
    for (let k = 1; k < n; k++) U[k] = Math.min(U[k], U[k - 1] + g);
    for (let k = n - 2; k >= 0; k--) U[k] = Math.min(U[k], U[k + 1] + g);
    const W = hw / 1000 + 0.09, side = (0.45 * 1000) / HM, rp = Math.ceil(W * PXKM) + 1;
    sp.forEach(([kx, kz], k) => {
      if (skip[k]) return;
      const cx = pxX(kx), cz = pxZ(kz);
      for (let z = Math.max(0, Math.floor(cz - rp)); z <= Math.min(GH - 1, Math.ceil(cz + rp)); z++) for (let x = Math.max(0, Math.floor(cx - rp)); x <= Math.min(GW - 1, Math.ceil(cx + rp)); x++) {
        const d = Math.hypot(x - cx, z - cz) / PXKM; if (d > W) continue;
        const i = z * GW + x, allow = U[k] + Math.max(0, d - hw / 1000 - 0.006) * side; if (E[i] > allow) E[i] = allow;
      }
    });
  };
  const nearestIdx = (sp, p) => { let b = 0, bd = 1e9; sp.forEach((q, k) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; b = k; } }); return b; };
  for (const r of D.ROADS) if (!r.m) corridor(r.pts, r.w / 2, r.cls === 'mountain' || r.cls === 'rural' ? 0.085 : 0.065, r.bridges);
  for (const r of D.RAILS) corridor(r.pts, 3, r.gauge === 'narrow' ? 0.035 : 0.022, r.bridges);
  t('corridors');
  // the reservoir: a basin under the water line and a rim above it; swamps pressed flat; cities and airfields levelled
  const LK = new Uint8Array(N);
  for (const l of D.LAKES) nearEllipse(l, 1.7, (i, q, kx, kz) => {
    if (!mask[i]) return; const qq = q + (fbm(kx * 25, kz * 25, 3, 12) - 0.5) * 0.22, lv = l.level / HM;
    if (qq < 1) { E[i] = lv - (2 + 7 * (1 - qq * qq)) / HM; LK[i] = 1; } else E[i] = Math.max(E[i], (lv + 1.4 / HM) * (1 - ss(1.12, 1.6, qq)) + E[i] * ss(1.12, 1.6, qq) * 0);
  });
  const zoneW = new Float32Array(N), ZT = new Uint8Array(N), TYPES = ['', 'tobacco', 'cane', 'rice', 'citrus', 'veg', 'dairy', 'cattle', 'coffee', 'banana', 'coconut', 'pine', 'forest', 'swamp', 'mangrove', 'dry', 'mine'];
  // zone edges are frayed by noise so no field country ends in a clean ellipse
  const warp = (q, kx, kz, s) => q + (fbm(kx * 6, kz * 6, 3, s) - 0.5) * 0.55 + (vnoise(kx * 26, kz * 26, s + 1) - 0.5) * 0.12;
  for (const zn of D.AGRI) { const ti = TYPES.indexOf(zn.type); nearEllipse(zn, 1.35, (i, q, kx, kz) => { const qq = warp(q, kx, kz, 40); if (qq >= 1) return; const w = qq < 0.65 ? 1 : 1 - (qq - 0.65) / 0.35; if (w > zoneW[i]) { zoneW[i] = w; ZT[i] = ti; } }); }
  const swampW = new Float32Array(N);
  for (const zn of D.AGRI) if (zn.type === 'swamp' || zn.type === 'mangrove') nearEllipse(zn, 1.35, (i, q, kx, kz) => { swampW[i] = Math.max(swampW[i], ss(1, 0.55, warp(q, kx, kz, 40))); });
  for (let i = 0; i < N; i++) if (mask[i] && swampW[i] > 0) { const x = i % GW, z = (i / GW) | 0; E[i] = mix(E[i], 0.004 + 0.008 * fbm(kmX(x) * 9, kmZ(z) * 9, 2, 13), swampW[i] * 0.92); }
  for (const f of D.FLAT) if (!f.local) nearEllipse({ c: f.c, r: f.r, a: f.a || 0 }, 1 + f.blend / Math.min(...f.r), (i, q) => { const w = 1 - ss(1, 1 + f.blend / Math.min(...f.r), q); E[i] = mix(E[i], 0.002, w); });
  for (let i = 0; i < N; i++) E[i] = mask[i] ? clamp(E[i], 0.002, EMAX - 0.001) : 0;
  t('elevation');

  // ---- 3. slope, light, biomes
  const slope = new Float32Array(N), shade = new Float32Array(N), L = [-0.55, 0.62, -0.56], Ll = Math.hypot(...L), up = L[1] / Ll;
  for (let z = 1; z < GH - 1; z++) for (let x = 1; x < GW - 1; x++) {
    const i = z * GW + x, gx = ((E[i + 1] - E[i - 1]) * HM) / (2 * SCALE), gz = ((E[i + GW] - E[i - GW]) * HM) / (2 * SCALE), n = Math.hypot(gx, 1, gz);
    slope[i] = Math.hypot(gx, gz); shade[i] = ((-gx * L[0] + L[1] - gz * L[2]) / Ll / n) / up;
  }
  const B1 = new Uint8ClampedArray(N * 4), B2 = new Uint8ClampedArray(N * 4);
  for (let z = 0; z < GH; z++) for (let x = 0; x < GW; x++) {
    const i = z * GW + x, o = i * 4; B1[o + 3] = B2[o + 3] = 255; if (!mask[i]) continue;
    const kx = kmX(x), kz = kmZ(z), e = E[i], type = TYPES[ZT[i]], w = zoneW[i], d = DK[i], cliff = slope[i] > 0.5;
    let forest = clamp(ss(0.2, 0.55, e) + (slope[i] > 0.35 ? 0.4 : 0) + 0.45 * ss(0.05, 0.01, RD[i]), 0, 1), farm = e < 0.35 ? 0.42 * ss(0.4, 0.1, slope[i]) : 0, swamp = swampW[i], sand = 0, cattle = e < 0.3 ? 0.18 : 0, scrub = 0;
    forest *= 0.55 + 0.9 * fbm(kx * 6, kz * 6, 3, 14); // woods in patches
    if (['tobacco', 'cane', 'rice', 'citrus', 'veg', 'banana'].includes(type)) { farm = mix(farm, 1, w); forest *= 1 - 0.85 * w; }
    if (type === 'dairy' || type === 'cattle') { cattle = mix(cattle, 1, w); farm *= 1 - 0.6 * w; forest *= 1 - 0.6 * w; }
    if (type === 'coffee') { forest = Math.max(forest, 0.75 * w); farm = Math.max(farm, 0.35 * w); }
    if (type === 'pine' || type === 'forest') { forest = Math.max(forest, w); farm *= 1 - w; }
    if (type === 'coconut') { sand = Math.max(sand, 0.6 * w); forest *= 1 - 0.5 * w; }
    if (type === 'dry' || type === 'mine') { scrub = w; forest *= 1 - 0.7 * w; farm *= 1 - w; }
    if (!cliff && d < 0.04 && e < 0.09 && swamp < 0.3) sand = Math.max(sand, ss(0.04, 0.012, d));
    if (LK[i]) forest = farm = 0;
    farm *= 1 - swamp; forest *= 1 - 0.6 * swamp;
    B1[o] = forest * 255; B1[o + 1] = farm * 255; B1[o + 2] = swamp * 255; B2[o] = sand * 255; B2[o + 1] = cattle * 255; B2[o + 2] = scrub * 255;
  }
  blur(B1, 2); blur(B2, 2);
  t('biomes');

  // ---- 4. colour: fields in parcels, crops by country, woods, swamps, beaches, rivers and the sea floor
  const C = new Uint8ClampedArray(N * 4);
  const PAL = {
    tobacco: ['#7f9d47', '#97b55c', '#8a6d4b', '#d2ccb8', '#6f8f3f', '#a08156'], cane: ['#7f9b3b', '#8aa845', '#98b452', '#6d5c3d', '#b8a66a', '#86a240'],
    rice: ['#7ba89c', '#90c25c', '#a7ca60', '#c8b75f', '#6f9f92'], citrus: ['#55783a', '#5f833e', '#4f7236'], veg: ['#8fb25a', '#a5ba65', '#8b7456', '#7fa24f', '#b2a46b', '#99ad5d'],
    dairy: ['#a3b262', '#98ac5d', '#aab96b'], cattle: ['#a9b466', '#9dad5f', '#b0b46e', '#a1ae62'], banana: ['#5f9338', '#6a9b3f'], coconut: ['#6f9442', '#7a9c48'],
    coffee: ['#3f6532', '#4a7238'], generic: ['#9aae5e', '#8fa758', '#a6b468', '#88a052', '#b3b070', '#95aa5b'],
  };
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  for (const k in PAL) PAL[k] = PAL[k].map(hex);
  const col = (h) => hex(h), FOREST = col('#3b5f31'), FOREST2 = col('#2c4b27'), PINE = col('#4d6838'), SWAMP = col('#5a7350'), SWATER = col('#4f7c76'), MANG = col('#3b5733'), SAND = col('#e6d7ae'), WET = col('#c9bb93'),
    DRY = col('#ada37b'), DRYD = col('#7b8451'), RED = col('#a5503a'), RED2 = col('#8c3d2a'), ROCK = col('#8f8b7c'), RIVER = col('#4e8db0'), LAKEC = col('#2f7795'), TRACK = col('#b9a37c');
  const parcel = (kx, kz, ang, size) => {
    const c = Math.cos(ang), s = Math.sin(ang), wx = (fbm(kx * 5, kz * 5, 2, 20) - 0.5) * 0.06, u = ((kx + wx) * c + kz * s) / size, v = (-(kx + wx) * s + kz * c) / (size * 0.72);
    const ci = Math.floor(u), cj = Math.floor(v), fu = u - ci, fv = v - cj; return { h: hash2(ci, cj, 77), b: Math.min(fu, 1 - fu) * size, b2: Math.min(fv, 1 - fv) * size * 0.72 };
  };
  const SEACOLS = [[0, '#a7e2d0'], [20, '#7fd3c6'], [70, '#4fbcc2'], [160, '#2a8db8'], [330, '#1b5f9f'], [900, '#103f7c']].map(([m, h]) => [m, hex(h)]);
  const seaCol = (m) => { for (let k = 1; k < SEACOLS.length; k++) if (m < SEACOLS[k][0]) { const [m0, a] = SEACOLS[k - 1], [m1, b] = SEACOLS[k], tt = ss(m0, m1, m); return [mix(a[0], b[0], tt), mix(a[1], b[1], tt), mix(a[2], b[2], tt)]; } return SEACOLS.at(-1)[1]; };
  const lerp3 = (a, b, tt) => [mix(a[0], b[0], tt), mix(a[1], b[1], tt), mix(a[2], b[2], tt)];
  for (let z = 0; z < GH; z++) for (let x = 0; x < GW; x++) {
    const i = z * GW + x, o = i * 4, kx = kmX(x), kz = kmZ(z); C[o + 3] = 255;
    if (!mask[i]) { const m = -SD[i] * SCALE, c = seaCol(m + (fbm(kx * 8, kz * 8, 3, 21) - 0.5) * 30); const sh = 1 + (fbm(kx * 30, kz * 30, 2, 22) - 0.5) * 0.06; C[o] = c[0] * sh; C[o + 1] = c[1] * sh; C[o + 2] = c[2] * sh; continue; }
    const type = TYPES[ZT[i]], w = zoneW[i], e = E[i], n1 = fbm(kx * 9, kz * 9, 3, 23), n2 = vnoise(kx * 160, kz * 160, 24);
    // the lowland patchwork: everywhere there are fields of mixed farms; a crop zone paints its own parcels over them
    const pg = parcel(kx, kz, 0.35 + Math.floor(kx * 0.7) * 0.4, 0.11);
    let c = PAL.generic[(pg.h * PAL.generic.length) | 0].slice();
    if (type && PAL[type] && w > 0) {
      const size = type === 'cane' ? 0.16 : type === 'rice' ? 0.09 : type === 'tobacco' ? 0.07 : type === 'veg' ? 0.05 : type === 'cattle' || type === 'dairy' ? 0.2 : 0.1;
      const p = parcel(kx, kz, (D.AGRI.find((q) => q.type === type)?.a || 0) + 0.2 + (ZT[i] % 3) * 0.3, size), pal = PAL[type];
      let cc = pal[(p.h * pal.length) | 0].slice();
      if (type === 'citrus' || type === 'coconut' || type === 'coffee') cc = lerp3(cc, FOREST2, n2 > 0.62 ? 0.5 : 0);
      if ((type === 'cattle' || type === 'dairy') && n2 > 0.86) cc = lerp3(cc, FOREST, 0.6);
      if (p.b < 0.0045 || p.b2 < 0.0045) cc = lerp3(cc, TRACK, type === 'cattle' || type === 'dairy' ? 0.35 : 0.75);
      c = lerp3(c, cc, w);
    } else if (pg.b < 0.004 || pg.b2 < 0.004) c = lerp3(c, TRACK, 0.6);
    // woods by the biome weight, with ragged edges
    const fw = B1[o] / 255, sw = B1[o + 2] / 255, sa = B2[o] / 255, sc = B2[o + 2] / 255;
    const fc = type === 'pine' ? PINE : lerp3(FOREST, FOREST2, ss(0.3, 0.7, n1));
    c = lerp3(c, fc, ss(0.32, 0.6, fw + (n1 - 0.5) * 0.35));
    if (sw > 0) { const water = n1 > 0.6 && type !== 'mangrove'; c = lerp3(c, type === 'mangrove' ? MANG : water ? SWATER : SWAMP, ss(0.15, 0.55, sw)); }
    if (sc > 0) { const red = type === 'mine'; let dc = red ? (Math.sin((e * HM) * 0.9 + n1 * 4) > 0.3 ? RED2 : RED) : n2 > 0.75 ? DRYD : DRY; c = lerp3(c, dc, ss(0.2, 0.6, sc)); }
    if (sa > 0) c = lerp3(c, DK[i] < 0.008 ? WET : SAND, ss(0.25, 0.7, sa));
    if (slope[i] > 0.65) c = lerp3(c, ROCK, ss(0.65, 1.3, slope[i]) * 0.85);
    if (RD[i] < RW[i] / 2000 + 0.0028) c = lerp3(c, RIVER, 0.9);
    if (LK[i]) c = lerp3(LAKEC, FOREST2, 0.15);
    const sh = mix(1, clamp(shade[i], 0.4, 1.5), 0.32) * (0.96 + n2 * 0.06);
    C[o] = c[0] * sh; C[o + 1] = c[1] * sh; C[o + 2] = c[2] * sh;
  }
  t('colour');

  // ---- 5. the height image
  const H = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) { const v = Math.round((E[i] / EMAX) * 65535), o = i * 4; H[o] = v >> 8; H[o + 1] = v & 255; H[o + 2] = clamp(Math.round((SD[i] + 64) * 2), 0, 255); H[o + 3] = 255; }
  const canvasOf = (data, w = GW, h = GH) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0); return c; };
  const colorCanvas = canvasOf(C);
  const world = { E, SD, mask, slope, shade, RD, ZT, zoneW, TYPES, layout, colorCanvas, mogotes };
  const maps = renderMaps(world);
  t('maps');
  return { files: { 'assets/island/height.png': canvasOf(H), 'assets/island/color.png': colorCanvas, 'assets/island/bio1.png': canvasOf(B1), 'assets/island/bio2.png': canvasOf(B2), 'assets/island/map.png': maps.map }, docs: maps.docs };
}

function blur(a, r) { // separable box blur of the RGB channels
  const tmp = new Float32Array(N * 3);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < GH; y++) for (let ch = 0; ch < 3; ch++) { let s = 0; for (let x = -r; x <= r; x++) s += a[(y * GW + clamp(x, 0, GW - 1)) * 4 + ch]; for (let x = 0; x < GW; x++) { tmp[(y * GW + x) * 3 + ch] = s / (2 * r + 1); s += a[(y * GW + clamp(x + r + 1, 0, GW - 1)) * 4 + ch] - a[(y * GW + clamp(x - r, 0, GW - 1)) * 4 + ch]; } }
    for (let x = 0; x < GW; x++) for (let ch = 0; ch < 3; ch++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[(clamp(y, 0, GH - 1) * GW + x) * 3 + ch]; for (let y = 0; y < GH; y++) { a[(y * GW + x) * 4 + ch] = s / (2 * r + 1); s += tmp[(clamp(y + r + 1, 0, GH - 1) * GW + x) * 3 + ch] - tmp[(clamp(y - r, 0, GH - 1) * GW + x) * 3 + ch]; } }
  }
}

// ================================================================ printed maps
const CAT = { red: '#c8102e', gold: '#d99a14', teal: '#0d8f93', blue: '#2a5fb0', grey: '#6b6b66', olive: '#5d6b2f' };
const ROADSTYLE = {
  national: { w: 5.2, casing: '#5b3a1f', fill: '#e9a23b' }, coastal: { w: 4.6, casing: '#5b3a1f', fill: '#f3d24c' }, regional: { w: 3.4, casing: '#6a5136', fill: '#fbf3df' },
  mountain: { w: 3.0, casing: '#6a5136', fill: '#fbf3df' }, link: { w: 3.2, casing: '#6a5136', fill: '#fbf3df' }, rural: { w: 1.7, casing: null, fill: '#7d5f3c', dash: [5, 4] },
};
function renderMaps(W) {
  const docs = {};
  const map = drawMap(W, { kind: 'world' });
  if ($('docs').checked) {
    docs['docs/maps/01-island.png'] = drawMap(W, { kind: 'silhouette' });
    docs['docs/maps/02-world.png'] = map;
    docs['docs/maps/03-regions.png'] = drawMap(W, { kind: 'regions' });
    docs['docs/maps/04-havana.png'] = drawCity(W, { title: 'LA HABANA', sub: 'Primary city · six districts, harbour, airport, railway terminus', box: [-2.05, -0.45, 1.25, 1.98], scale: 1.6 });
    docs['docs/maps/05-trinidad.png'] = drawCity(W, { title: 'TRINIDAD', sub: 'Colonial town · Plaza Mayor, Valle de los Ingenios, Ancón', box: [3.05, 1.35, 4.8, 2.55], scale: 1.6 });
    docs['docs/maps/06-santiago.png'] = drawCity(W, { title: 'SANTIAGO DE CUBA', sub: 'Eastern port · pocket bay, Morro, hills, Moncada', box: [6.1, 2.0, 7.4, 3.05], scale: 1.6 });
    docs['docs/maps/07-roads.png'] = drawMap(W, { kind: 'roads' });
    docs['docs/maps/08-railways.png'] = drawMap(W, { kind: 'rails' });
    docs['docs/maps/09-air-sea.png'] = drawMap(W, { kind: 'transport' });
    docs['docs/maps/10-land-use.png'] = drawMap(W, { kind: 'agri' });
    docs['docs/maps/11-landmarks.png'] = drawMap(W, { kind: 'landmarks' });
  }
  return { map, docs };
}

/** The whole island at one pixel per baked pixel: base, then the layers that the map kind calls for. */
function drawMap(W, { kind }) {
  const c = document.createElement('canvas'); c.width = GW; c.height = GH; const g = c.getContext('2d');
  // base: the coloured terrain with strong relief shading (or a pale version for the network maps)
  const im = W.colorCanvas.getContext('2d').getImageData(0, 0, GW, GH), d = im.data, pale = ['roads', 'rails', 'transport', 'regions', 'agri', 'silhouette'].includes(kind);
  const AG = { tobacco: '#9c6b3c', cane: '#c9d35a', rice: '#7fc8b0', citrus: '#f0a43a', veg: '#9fd06a', dairy: '#e7e1a0', cattle: '#d8c48a', coffee: '#6b3f2a', banana: '#f2dc4a', coconut: '#b7e07a', pine: '#2f6a46', forest: '#3d7a3a', swamp: '#4f8a7a', mangrove: '#2f5f45', dry: '#d6b98a', mine: '#b8432f' };
  const agHex = Object.fromEntries(Object.entries(AG).map(([k, h]) => [k, [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]]));
  for (let i = 0; i < N; i++) {
    const o = i * 4; if (!W.mask[i]) { if (pale) { const m = -W.SD[i] * SCALE, tt = ss(0, 400, m); d[o] = mix(178, 118, tt); d[o + 1] = mix(214, 168, tt); d[o + 2] = mix(220, 200, tt); } else { d[o] *= 0.92; d[o + 1] *= 0.95; } continue; }
    const sh = clamp(W.shade[i], 0.25, 1.6);
    if (kind === 'silhouette') { const e = W.E[i]; const v = e > 0.6 ? [150, 120, 84] : e > 0.3 ? [190, 172, 120] : [226, 214, 170]; const k = mix(1, sh, 0.55); d[o] = v[0] * k; d[o + 1] = v[1] * k; d[o + 2] = v[2] * k; continue; }
    if (kind === 'agri') { const ty = W.TYPES[W.ZT[i]], w = W.zoneW[i], base = [236, 230, 210], a = ty && agHex[ty] ? agHex[ty] : base, k = mix(1, sh, 0.35); d[o] = mix(base[0], a[0], w) * k; d[o + 1] = mix(base[1], a[1], w) * k; d[o + 2] = mix(base[2], a[2], w) * k; continue; }
    if (pale) { const l = (d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11), k = mix(1, sh, 0.5); d[o] = mix(l, d[o], 0.35) * 0.35 * k + 160; d[o + 1] = mix(l, d[o + 1], 0.35) * 0.35 * k + 155; d[o + 2] = mix(l, d[o + 2], 0.35) * 0.3 * k + 132; continue; }
    const k = mix(1, sh, 0.85); d[o] = clamp(d[o] * k * 1.04 + 8, 0, 255); d[o + 1] = clamp(d[o + 1] * k * 1.02 + 6, 0, 255); d[o + 2] = clamp(d[o + 2] * k + 2, 0, 255);
  }
  g.putImageData(im, 0, 0);
  g.save(); g.setTransform(PXKM, 0, 0, PXKM, -OX / SCALE, -OZ / SCALE);
  const px = 1 / PXKM; // one image pixel in km
  // rivers and the reservoir
  g.lineCap = g.lineJoin = 'round';
  if (kind !== 'silhouette') for (const r of D.RIVERS) { g.strokeStyle = '#3f86b8'; g.lineWidth = Math.max(1.3, r.w / 9) * px; path(g, D.spline(r.pts, 0.01), false); g.stroke(); }
  for (const l of D.LAKES) { g.fillStyle = '#3f86b8'; path(g, ellipseRing(l)); g.fill(); }
  // the cities: every block of the street plan
  if (kind !== 'silhouette') {
    const BC = { vieja: '#e8b48f', habana: '#efc9a6', centro: '#f0d2b2', vedado: '#f3dfc0', puerto: '#cdbfae' };
    for (const b of W.layout.blocks) { g.fillStyle = BC[b.style] || '#efd2b0'; g.strokeStyle = 'rgba(120,70,40,.55)'; g.lineWidth = 0.5 * px; path(g, b.poly.map(([x, z]) => [x / 1000, z / 1000])); g.fill(); if (kind === 'world') g.stroke(); }
  }
  // railways under the roads
  const rails = ['world', 'rails', 'transport', 'roads', 'agri'].includes(kind);
  if (rails) for (const r of D.RAILS) {
    const sp = D.spline(r.pts, 0.006), narrow = r.gauge === 'narrow', big = kind === 'rails' ? 1.5 : 1;
    g.setLineDash([]); g.strokeStyle = '#2b2622'; g.lineWidth = (narrow ? 1.6 : 2.8) * big * px; path(g, sp, false); g.stroke();
    g.setLineDash([(narrow ? 3 : 6) * px, (narrow ? 3 : 6) * px]); g.strokeStyle = narrow ? '#d8c9a0' : '#f6efe0'; g.lineWidth = (narrow ? 0.7 : 1.4) * big * px; path(g, sp, false); g.stroke(); g.setLineDash([]);
  }
  // roads by class: casing, then fill
  const roadsOn = kind !== 'silhouette' && kind !== 'regions';
  if (roadsOn) {
    const order = ['rural', 'link', 'mountain', 'regional', 'coastal', 'national'], big = kind === 'roads' ? 1.45 : kind === 'rails' || kind === 'agri' ? 0.75 : 1;
    for (const pass of [0, 1]) for (const cls of order) for (const r of D.ROADS) {
      if (r.cls !== cls) continue; const st = ROADSTYLE[cls], sp = r.m ? r.pts.map(([x, z]) => [x / 1000, z / 1000]) : D.spline(r.pts, 0.004);
      if (pass === 0) { if (!st.casing) continue; g.strokeStyle = st.casing; g.lineWidth = (st.w + 2) * big * px; path(g, sp, false); g.stroke(); continue; }
      g.strokeStyle = st.fill; g.lineWidth = st.w * big * px; if (st.dash) g.setLineDash(st.dash.map((v) => v * px)); path(g, sp, false); g.stroke(); g.setLineDash([]);
      for (const [a, b] of r.bridges || []) { g.strokeStyle = '#1b130c'; g.lineWidth = 1.2 * px; for (const s of [-1, 1]) { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = (-dz / l) * (st.w * big * 0.5 + 2) * px * s, nz = (dx / l) * (st.w * big * 0.5 + 2) * px * s; g.beginPath(); g.moveTo(a[0] + nx, a[1] + nz); g.lineTo(b[0] + nx, b[1] + nz); g.stroke(); } }
    }
  }
  // airports
  const air = kind !== 'silhouette' && kind !== 'regions';
  if (air) for (const a of D.AIRPORTS) {
    g.save(); g.translate(...a.c); g.rotate(a.a); const big = kind === 'transport' ? 1.6 : 1;
    g.fillStyle = a.kind === 'strip' ? '#9c8a66' : '#55524c'; g.fillRect(-a.len / 2, (-a.w / 2000) * big, a.len, (a.w / 1000) * big);
    if (a.kind === 'intl' || a.kind === 'regional') { g.fillStyle = '#8a877e'; g.fillRect(-a.len * 0.18, -0.09, a.len * 0.36, 0.06); }
    g.strokeStyle = '#f6efe0'; g.lineWidth = 0.8 * px; g.setLineDash([4 * px, 4 * px]); g.beginPath(); g.moveTo(-a.len / 2 + 0.02, 0); g.lineTo(a.len / 2 - 0.02, 0); g.stroke(); g.setLineDash([]); g.restore();
  }
  // villages: a little cluster of roofs
  if (kind !== 'silhouette') for (const v of D.VILLAGES) {
    const r = rng(v.name.length * 977 + v.n);
    for (let k = 0; k < v.n; k++) { const a = r() * 6.28, dd = Math.sqrt(r()) * (0.035 + v.n * 0.0018); g.fillStyle = v.kind === 'ruin' ? '#8a8072' : ['#c8553d', '#d9a066', '#e9dcc0', '#b5543a'][(r() * 4) | 0]; g.fillRect(v.c[0] + Math.cos(a) * dd - 1.6 * px, v.c[1] + Math.sin(a) * dd - 1.2 * px, 3.2 * px, 2.4 * px); }
  }
  // the ferry
  if (kind === 'world' || kind === 'transport') { g.strokeStyle = 'rgba(20,40,80,.65)'; g.lineWidth = 1.4 * px; g.setLineDash([5 * px, 5 * px]); g.beginPath(); g.moveTo(0.42, 2.08); g.quadraticCurveTo(-0.2, 2.75, -0.66, 3.17); g.stroke(); g.setLineDash([]); }
  g.restore();

  // ---------------- labels (screen space: one image pixel each)
  const placed = [], to = (k) => [pxX(k[0]) + 0.5, pxZ(k[1]) + 0.5];
  const free = (x, y, w, h) => !placed.some((r) => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y) && x > 4 && y > 4 && x + w < GW - 4 && y + h < GH - 4;
  const take = (x, y, w, h) => placed.push({ x, y, w, h });
  const spaced = (text, x, y, size, color, halo, spacing, style = '700', font = 'Oswald') => {
    g.font = `${style} ${size}px ${font}, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
    const chars = [...text], widths = chars.map((ch) => g.measureText(ch).width), total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
    let cx = x - total / 2; if (!free(cx - 4, y - size * 0.6, total + 8, size * 1.2)) return false; take(cx - 4, y - size * 0.6, total + 8, size * 1.2);
    chars.forEach((ch, k) => { if (halo) { g.lineWidth = Math.max(2.5, size * 0.22); g.strokeStyle = halo; g.strokeText(ch, cx, y); } g.fillStyle = color; g.fillText(ch, cx, y); cx += widths[k] + spacing; });
    return true;
  };
  if (kind !== 'silhouette') for (const [name, k, s] of D.WATERS) spaced(name, ...to(k), Math.round(15 * s + 5), 'rgba(240,248,255,.9)', 'rgba(20,50,90,.35)', 4 * s + 1, 'italic 600');
  if (['world', 'regions', 'agri', 'silhouette'].includes(kind)) for (const [name, k] of D.REGIONS) spaced(name, ...to(k), kind === 'regions' ? 16 : 12, kind === 'regions' ? '#3a2e22' : 'rgba(40,32,20,.78)', kind === 'regions' ? 'rgba(250,245,230,.85)' : 'rgba(246,238,216,.55)', 3.5);
  for (const [name, k, s] of D.CITIES) spaced(name, ...to(k), Math.round(30 * s), '#c8102e', 'rgba(250,244,228,.95)', 7 * s);
  if (kind === 'silhouette') for (const isle of D.ISLES) spaced(isle.name, ...to([-1.0, 4.08]), 14, '#3a2e22', 'rgba(250,244,228,.8)', 3);
  // villages
  if (['world', 'roads', 'transport', 'agri'].includes(kind)) for (const v of D.VILLAGES) { const [x, y] = to(v.c); g.font = '600 11px "Special Elite", serif'; const w = g.measureText(v.name).width; const lx = x - w / 2, ly = y + 16; if (free(lx - 2, ly - 7, w + 4, 14)) { take(lx - 2, ly - 7, w + 4, 14); g.lineWidth = 3; g.strokeStyle = 'rgba(250,244,228,.85)'; g.strokeText(v.name, lx, ly); g.fillStyle = '#3a2e22'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(v.name, lx, ly); } }
  // places: icons, and a label beside each where there is room
  const marks = kind === 'world' || kind === 'landmarks' ? D.MARKS : kind === 'transport' ? D.MARKS.filter((m) => m[3] === 'blue' || ['plane', 'anchor', 'train'].includes(m[2])) : kind === 'agri' ? D.MARKS.filter((m) => ['mill', 'factory', 'nickel', 'mine', 'rum', 'silo', 'coffee', 'barn', 'power', 'hat', 'estate'].includes(m[2])) : kind === 'rails' ? D.MARKS.filter((m) => m[2] === 'train' || m[2] === 'mill') : [];
  const big = kind === 'landmarks' ? 1.25 : 1;
  for (const [, k] of marks) { const [x, y] = to(k); take(x - 8 * big, y - 8 * big, 16 * big, 16 * big); }
  if (kind === 'transport') for (const p of D.PORTS) { const [x, y] = to(p.c); icon(g, 'anchor', x, y, CAT.blue, 8); label(g, p.name, x, y, 8, free, take, 11); }
  for (const [name, k, ic, cat] of marks) { const [x, y] = to(k); icon(g, ic, x, y, CAT[cat] || '#555', 8 * big); }
  for (const [name, k, , cat] of marks) { const [x, y] = to(k); label(g, name, x, y, 8 * big, free, take, kind === 'landmarks' ? 13 : 11.5); }
  if (kind === 'transport') for (const a of D.AIRPORTS) { const [x, y] = to(a.c); icon(g, 'plane', x, y, a.kind === 'military' ? CAT.olive : CAT.blue, 8); label(g, a.name, x, y, 8, free, take, 11); }
  if (kind === 'roads') {
    const seen = new Set();
    for (const r of D.ROADS) { if (r.m || r.cls === 'link' || seen.has(r.name)) continue; seen.add(r.name); const sp = D.spline(r.pts, 0.01), mid = sp[(sp.length / 2) | 0]; const [x, y] = to(mid); g.font = '700 11px Oswald, sans-serif'; const w = g.measureText(r.name).width + 10; if (free(x - w / 2, y - 18, w, 15)) { take(x - w / 2, y - 18, w, 15); g.fillStyle = r.cls === 'national' ? '#5b3a1f' : r.cls === 'coastal' ? '#7a5a10' : '#6a5136'; g.fillRect(x - w / 2, y - 18, w, 15); g.fillStyle = '#fbf3df'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(r.name, x, y - 10.5); } }
  }
  if (kind === 'rails') { const seen = new Set(); for (const r of D.RAILS) { if (seen.has(r.name)) continue; seen.add(r.name); const sp = D.spline(r.pts, 0.01), mid = sp[(sp.length * 0.45) | 0]; const [x, y] = to(mid); label(g, r.name, x, y, 4, free, take, 11); } }
  // frame, title, legend, scale and north
  frameAndLegend(g, kind);
  return c;
}

function label(g, text, x, y, r, free, take, size = 11.5) {
  g.font = `600 ${size}px Oswald, sans-serif`; const w = g.measureText(text).width + 12, h = size + 6;
  for (const [lx, ly] of [[x + r + 3, y - h / 2], [x - r - 3 - w, y - h / 2], [x - w / 2, y - r - 3 - h], [x - w / 2, y + r + 3]]) {
    if (!free(lx, ly, w, h)) continue; take(lx, ly, w, h);
    g.fillStyle = 'rgba(32,38,44,.82)'; roundRect(g, lx, ly, w, h, h / 2); g.fill();
    g.fillStyle = '#f6efe0'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(text, lx + 6, ly + h / 2 + 0.5); return true;
  }
  return false;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

/** A round badge with a small drawn symbol. */
function icon(g, name, x, y, color, r = 8) {
  g.save(); g.translate(x, y);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, r + 1.6, 0, 7); g.fill(); g.fillStyle = color; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = Math.max(1.2, r * 0.16); g.lineCap = g.lineJoin = 'round'; const s = r / 8; g.scale(s, s);
  const P = (pts, fill = false, close = false) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); if (close) g.closePath(); fill ? g.fill() : g.stroke(); };
  switch (name) {
    case 'plane': P([[-5, 1], [5, -1]]); P([[-1, -4], [1, 4]]); P([[-5, -2], [-4, 2]]); break;
    case 'anchor': P([[0, -4], [0, 4]]); P([[-3, -2], [3, -2]]); g.beginPath(); g.arc(0, 1.5, 3.5, 0.2, Math.PI - 0.2); g.stroke(); break;
    case 'train': g.strokeRect(-3.5, -4, 7, 6); P([[-2, 4], [-3.5, 5.5]]); P([[2, 4], [3.5, 5.5]]); P([[-3.5, -1], [3.5, -1]]); break;
    case 'fort': P([[-4.5, 4], [-4.5, -2], [-3, -2], [-3, -4], [-1, -4], [-1, -2], [1, -2], [1, -4], [3, -4], [3, -2], [4.5, -2], [4.5, 4]], true, true); break;
    case 'lighthouse': P([[-2, 5], [-1.2, -3], [1.2, -3], [2, 5]], true, true); P([[-2.6, -3.5], [2.6, -3.5]]); P([[-4.5, -5], [-2.5, -4.2]]); P([[4.5, -5], [2.5, -4.2]]); break;
    case 'mill': case 'factory': case 'nickel': case 'rum': case 'power': P([[-5, 5], [-5, -1], [-2, 1], [-2, -1], [1, 1], [1, -5], [3.5, -5], [3.5, 5]], true, true); if (name === 'power') { g.fillStyle = color; P([[1, -3], [-0.5, 1], [1.2, 1], [-0.2, 4]], false); } break;
    case 'church': case 'basilica': case 'cemetery': P([[0, -5], [0, 5]]); P([[-3, -2], [3, -2]]); break;
    case 'leaf': case 'coffee': g.beginPath(); g.ellipse(0, 0, 2.8, 5, 0.6, 0, 7); g.fill(); g.strokeStyle = color; P([[-2.5, 3.5], [2.5, -3.5]]); break;
    case 'wave': for (const yy of [-2, 2]) { g.beginPath(); g.moveTo(-5, yy); g.bezierCurveTo(-2.5, yy - 3, -1.5, yy + 3, 1, yy); g.bezierCurveTo(2.5, yy - 3, 3.5, yy + 2, 5, yy); g.stroke(); } break;
    case 'star': { const pts = []; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? 2.2 : 5.2; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); } P(pts, true, true); break; }
    case 'cave': g.beginPath(); g.arc(0, 3, 4.5, Math.PI, 0); g.closePath(); g.fill(); g.fillStyle = color; g.beginPath(); g.arc(0, 3.5, 2, Math.PI, 0); g.fill(); break;
    case 'waterfall': case 'swim': case 'water': P([[-3, -5], [-3, 4]]); P([[0, -5], [0, 4]]); P([[3, -5], [3, 4]]); P([[-5, 5], [5, 5]]); break;
    case 'peak': case 'mesa': case 'boulder': P(name === 'mesa' ? [[-5, 4], [-3, -2], [3, -2], [5, 4]] : [[-5, 4], [-1, -4], [1, -1], [2, -3], [5, 4]], true, true); break;
    case 'bridge': P([[-5.5, -1], [5.5, -1]]); g.beginPath(); g.arc(0, 4, 4, Math.PI, 0); g.stroke(); P([[-4.5, -1], [-4.5, 4]]); P([[4.5, -1], [4.5, 4]]); break;
    case 'umbrella': g.beginPath(); g.arc(0, -0.5, 5, Math.PI, 0); g.closePath(); g.fill(); P([[0, -0.5], [0, 5]]); break;
    case 'palm': case 'flamingo': case 'turtle': P([[0, 5], [0.8, -2]]); P([[0.8, -2], [-4, -1]]); P([[0.8, -2], [5, -0.5]]); P([[0.8, -2], [-2, -5]]); P([[0.8, -2], [3.5, -5]]); break;
    case 'barracks': case 'prison': P([[-2, 5], [-2, -5]]); P([[-2, -5], [4, -3], [-2, -1]], true, true); break;
    case 'radar': case 'radio': g.beginPath(); g.arc(0, -1, 4, Math.PI * 0.85, Math.PI * 2.15); g.stroke(); P([[0, -1], [0, 5]]); P([[-3, 5], [3, 5]]); break;
    case 'dam': P([[-5, -3], [5, -3], [3, 4], [-3, 4]], true, true); break;
    case 'tower': case 'towers': case 'obelisk': P([[-1.5, 5], [-1, -5], [1, -5], [1.5, 5]], true, true); if (name === 'towers') P([[3, 5], [3, -2]]); break;
    case 'dome': g.beginPath(); g.arc(0, 1, 4, Math.PI, 0); g.fill(); g.fillRect(-5, 1, 10, 3.5); P([[0, -3], [0, -5.5]]); break;
    case 'croc': P([[-5, 1], [4, 1], [5, -0.5], [1, -1.5], [-5, 1]], true, true); P([[-3, 1], [-3.5, 3]]); P([[1, 1], [1.5, 3]]); break;
    case 'mine': P([[-4, 4], [4, -4]]); P([[1, -5], [5, -1]]); break;
    case 'estate': case 'barn': case 'hat': case 'ruin': P([[-5, 0], [0, -5], [5, 0]]); g.strokeRect(-3.5, 0, 7, 4.5); break;
    case 'silo': g.strokeRect(-3, -3, 3, 8); g.strokeRect(0.5, -1, 3, 6); break;
    case 'baseball': g.beginPath(); g.arc(0, 0, 4.5, 0, 7); g.stroke(); break;
    case 'plaza': g.strokeRect(-4, -4, 8, 8); break;
    case 'road': P([[-2.5, 5], [-0.5, -5]]); P([[2.5, 5], [0.5, -5]]); break;
    case 'yacht': P([[-5, 2], [5, 2], [3, 4.5], [-3, 4.5]], true, true); P([[0, 2], [0, -5], [4, 1]]); break;
    default: g.font = '700 9px Oswald'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((name || '?')[0].toUpperCase(), 0, 0.5);
  }
  g.restore();
}

function frameAndLegend(g, kind) {
  // cream margin and a thin red rule, like a 1970 tourist map
  g.save(); g.lineWidth = 26; g.strokeStyle = '#f2e8cf'; g.strokeRect(0, 0, GW, GH); g.lineWidth = 3; g.strokeStyle = '#c8102e'; g.strokeRect(14, 14, GW - 28, GH - 28); g.restore();
  // title cartouche in the Atlantic, top right
  const TITLES = {
    world: ['ISLA ROJA', 'MAPA DE LA REPÚBLICA · 1970'], silhouette: ['ISLA ROJA', '1 · THE ISLAND: SILHOUETTE AND RELIEF'], regions: ['ISLA ROJA', '3 · GEOGRAPHICAL REGIONS'],
    roads: ['ISLA ROJA', '7 · NATIONAL ROAD NETWORK'], rails: ['ISLA ROJA', '8 · RAILWAY NETWORK'], transport: ['ISLA ROJA', '9 · AIRPORTS, PORTS AND FERRIES'],
    agri: ['ISLA ROJA', '10 · AGRICULTURE AND INDUSTRY'], landmarks: ['ISLA ROJA', '11 · LANDMARKS AND POINTS OF INTEREST'],
  };
  const [t1, t2] = TITLES[kind];
  const bx = GW - 640, by = 34, bw = 600, bh = 132;
  g.fillStyle = 'rgba(246,238,216,.96)'; g.fillRect(bx, by, bw, bh); g.strokeStyle = '#c8102e'; g.lineWidth = 3; g.strokeRect(bx + 5, by + 5, bw - 10, bh - 10);
  g.fillStyle = '#c8102e'; g.font = '700 58px Oswald, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText('★ ' + t1, bx + 22, by + 72);
  g.fillStyle = '#1f4f9a'; g.font = '600 17px Oswald, sans-serif'; g.fillText(t2, bx + 26, by + 98);
  g.fillStyle = '#5a4a34'; g.font = '13px "Special Elite", serif'; g.fillText('A fictional Caribbean country · 13.7 km · three cities · north is up', bx + 26, by + 118);
  // legend, bottom left
  const lx = 30, ly = GH - 300, lw = 430, lh = 270;
  g.fillStyle = 'rgba(246,238,216,.95)'; g.fillRect(lx, ly, lw, lh); g.strokeStyle = '#c8102e'; g.lineWidth = 2; g.strokeRect(lx + 4, ly + 4, lw - 8, lh - 8);
  g.fillStyle = '#3a2e22'; g.font = '700 14px Oswald, sans-serif'; g.fillText('LEYENDA · LEGEND', lx + 16, ly + 26);
  let row = 0; const item = (draw, text) => { const x = lx + 16 + (row % 2) * 170, y = ly + 48 + Math.floor(row / 2) * 22; draw(x, y); g.fillStyle = '#3a2e22'; g.font = '12px Oswald, sans-serif'; g.textBaseline = 'middle'; g.fillText(text, x + 34, y); g.textBaseline = 'alphabetic'; row++; };
  const line = (st) => (x, y) => { if (st.casing) { g.strokeStyle = st.casing; g.lineWidth = st.w + 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 26, y); g.stroke(); } g.strokeStyle = st.fill; g.lineWidth = st.w; if (st.dash) g.setLineDash(st.dash); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 26, y); g.stroke(); g.setLineDash([]); };
  const sw = (hex) => (x, y) => { g.fillStyle = hex; g.fillRect(x, y - 6, 26, 12); };
  const rail = (narrow) => (x, y) => { g.strokeStyle = '#2b2622'; g.lineWidth = narrow ? 1.8 : 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 26, y); g.stroke(); g.setLineDash(narrow ? [3, 3] : [5, 5]); g.strokeStyle = '#f6efe0'; g.lineWidth = narrow ? 0.8 : 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 26, y); g.stroke(); g.setLineDash([]); };
  if (kind === 'agri') {
    for (const [k, h, t] of [['tobacco', '#9c6b3c', 'Tobacco (vegas)'], ['cane', '#c9d35a', 'Sugar cane'], ['coffee', '#6b3f2a', 'Coffee'], ['rice', '#7fc8b0', 'Rice'], ['citrus', '#f0a43a', 'Citrus'], ['cattle', '#d8c48a', 'Cattle ranches'], ['dairy', '#e7e1a0', 'Dairy'], ['veg', '#9fd06a', 'Vegetables · poultry'], ['banana', '#f2dc4a', 'Bananas'], ['coconut', '#b7e07a', 'Coconut groves'], ['pine', '#2f6a46', 'Pine forest'], ['swamp', '#4f8a7a', 'Swamp · mangrove'], ['mine', '#b8432f', 'Nickel · red earth'], ['dry', '#d6b98a', 'Dry scrub']]) item(sw(h), t);
  } else {
    item(line(ROADSTYLE.national), 'Carretera Central · Circuito Sur'); item(line(ROADSTYLE.coastal), 'Vía Blanca · coast roads'); item(line(ROADSTYLE.regional), 'Regional road'); item(line(ROADSTYLE.rural), 'Dirt track');
    item(rail(false), 'Railway'); item(rail(true), 'Narrow-gauge cane line'); item(sw('#efc9a6'), 'City blocks'); item(sw('#55524c'), 'Airport · airstrip');
    item((x, y) => icon(g, 'star', x + 13, y, CAT.red, 7), 'Landmark'); item((x, y) => icon(g, 'fort', x + 13, y, CAT.gold, 7), 'History');
    item((x, y) => icon(g, 'leaf', x + 13, y, CAT.teal, 7), 'Nature'); item((x, y) => icon(g, 'plane', x + 13, y, CAT.blue, 7), 'Transport');
    item((x, y) => icon(g, 'factory', x + 13, y, CAT.grey, 7), 'Industry'); item((x, y) => icon(g, 'barracks', x + 13, y, CAT.olive, 7), 'Military · restricted');
  }
  // scale bar: 0 - 1 - 2 km
  const sy = ly + lh - 30, kmp = PXKM; g.fillStyle = '#3a2e22'; g.fillRect(lx + 16, sy, kmp * 2, 6); g.fillStyle = '#f6efe0'; g.fillRect(lx + 16 + kmp, sy + 1, kmp, 4);
  g.font = '11px Oswald, sans-serif'; g.fillStyle = '#3a2e22'; for (let k = 0; k <= 2; k++) { g.textAlign = 'center'; g.fillText(`${k} km`, lx + 16 + kmp * k, sy - 4); } g.textAlign = 'left';
  // north arrow, bottom right
  g.save(); g.translate(GW - 80, GH - 90); g.fillStyle = 'rgba(246,238,216,.95)'; g.beginPath(); g.arc(0, 0, 46, 0, 7); g.fill(); g.strokeStyle = '#c8102e'; g.lineWidth = 2.5; g.stroke();
  g.fillStyle = '#c8102e'; g.beginPath(); g.moveTo(0, -34); g.lineTo(9, 6); g.lineTo(0, 0); g.closePath(); g.fill(); g.fillStyle = '#3a2e22'; g.beginPath(); g.moveTo(0, -34); g.lineTo(-9, 6); g.lineTo(0, 0); g.closePath(); g.fill();
  g.fillStyle = '#3a2e22'; g.beginPath(); g.moveTo(0, 34); g.lineTo(9, -6); g.lineTo(0, 0); g.closePath(); g.fill(); g.fillStyle = '#9a8a6a'; g.beginPath(); g.moveTo(0, 34); g.lineTo(-9, -6); g.lineTo(0, 0); g.closePath(); g.fill();
  g.font = '700 16px Oswald, sans-serif'; g.fillStyle = '#c8102e'; g.textAlign = 'center'; g.fillText('N', 0, -36 + 0); g.restore();
}

/** A city sheet: the street plan from the generator over the terrain, at `scale` image pixels per baked pixel. */
function drawCity(W, { title, sub, box: [x0, z0, x1, z1], scale }) {
  const k = PXKM * scale, w = Math.round((x1 - x0) * k), h = Math.round((z1 - z0) * k), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.save(); g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
  g.drawImage(W.colorCanvas, OX / 1000, OZ / 1000, (GW * SCALE) / 1000, (GH * SCALE) / 1000);
  g.fillStyle = 'rgba(246,238,216,.25)'; g.fillRect(x0, z0, x1 - x0, z1 - z0);
  const px = 1 / k; g.lineCap = g.lineJoin = 'round';
  for (const r of D.RIVERS) { g.strokeStyle = '#3f86b8'; g.lineWidth = Math.max(2, r.w / 6) * px; path(g, D.spline(r.pts, 0.005), false); g.stroke(); }
  for (const l of D.LAKES) { g.fillStyle = '#3f86b8'; path(g, ellipseRing(l)); g.fill(); }
  // streets first (pale), then the blocks
  for (const s of W.layout.segments) { g.strokeStyle = s.owner === 'avenue' ? '#fff7e4' : '#f7efdc'; g.lineWidth = Math.max(1.2, s.w * k / 1000) * px; g.beginPath(); g.moveTo(s.a[0] / 1000, s.a[1] / 1000); g.lineTo(s.b[0] / 1000, s.b[1] / 1000); g.stroke(); }
  const BC = { vieja: '#e3a983', habana: '#ecc29f', centro: '#efcfae', vedado: '#f1dcbc', puerto: '#c9baa8' }, SP = { park: '#9cc27a', plaza: '#e9dcc2', cathedral: '#d6905e', capitol: '#d9cba8', monument: '#e9dcc2', hospital: '#e7e1d6' };
  for (const b of W.layout.blocks) { g.fillStyle = SP[b.kind] || BC[b.style] || '#efd2b0'; g.strokeStyle = 'rgba(110,64,36,.6)'; g.lineWidth = 0.6 * px; path(g, b.poly.map(([x, z]) => [x / 1000, z / 1000])); g.fill(); g.stroke(); }
  for (const r of D.RAILS) { const sp = D.spline(r.pts, 0.004); g.strokeStyle = '#2b2622'; g.lineWidth = (r.gauge === 'narrow' ? 2 : 3.4) * px; path(g, sp, false); g.stroke(); g.setLineDash([6 * px, 6 * px]); g.strokeStyle = '#f6efe0'; g.lineWidth = 1.6 * px; path(g, sp, false); g.stroke(); g.setLineDash([]); }
  for (const pass of [0, 1]) for (const r of D.ROADS) { const st = ROADSTYLE[r.cls], sp = r.m ? r.pts.map(([x, z]) => [x / 1000, z / 1000]) : D.spline(r.pts, 0.003); if (pass === 0) { if (!st.casing) continue; g.strokeStyle = st.casing; g.lineWidth = (r.w / 1000 * k + 3) * px; } else { g.strokeStyle = st.fill; g.lineWidth = (r.w / 1000 * k + 1) * px; if (st.dash) g.setLineDash(st.dash.map((v) => v * px)); } path(g, sp, false); g.stroke(); g.setLineDash([]); }
  for (const a of D.AIRPORTS) { g.save(); g.translate(...a.c); g.rotate(a.a); g.fillStyle = '#55524c'; g.fillRect(-a.len / 2, -a.w / 2000, a.len, a.w / 1000); if (a.kind === 'intl' || a.kind === 'regional') { g.fillStyle = '#8a877e'; g.fillRect(-a.len * 0.18, -0.1, a.len * 0.36, 0.07); } g.restore(); }
  g.restore();
  const placed = [], free = (x, y, ww, hh) => !placed.some((r) => x < r.x + r.w && x + ww > r.x && y < r.y + r.h && y + hh > r.y) && x > 2 && y > 2 && x + ww < w - 2 && y + hh < h - 2, take = (x, y, ww, hh) => placed.push({ x, y, w: ww, h: hh });
  const to = ([kx, kz]) => [(kx - x0) * k, (kz - z0) * k];
  take(0, 0, 560, 96);
  // district names
  const byName = new Map(); // a district grown from several patches is named once, at the middle of them all (area-weighted)
  for (const d of W.layout.districts) {
    if (!d.poly) continue; let a = 0; for (let i = 0; i < d.poly.length; i++) { const [ax, az] = d.poly[i], [bx, bz] = d.poly[(i + 1) % d.poly.length]; a += ax * bz - bx * az; } a = Math.abs(a) / 2;
    const e = byName.get(d.name) || { name: d.name, x: 0, z: 0, a: 0 }; e.x += (d.poly.reduce((s, p) => s + p[0], 0) / d.poly.length) * a; e.z += (d.poly.reduce((s, p) => s + p[1], 0) / d.poly.length) * a; e.a += a; byName.set(d.name, e);
  }
  for (const e of byName.values()) {
    const d = e, cx = e.x / e.a / 1000, cz = e.z / e.a / 1000; if (cx < x0 || cx > x1 || cz < z0 || cz > z1) continue;
    const [x, y] = to([cx, cz]); g.font = '700 22px Oswald, sans-serif'; const tw = g.measureText(d.name).width; if (!free(x - tw / 2 - 4, y - 14, tw + 8, 28)) continue; take(x - tw / 2 - 4, y - 14, tw + 8, 28);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = 'rgba(250,244,228,.92)'; g.strokeText(d.name, x, y); g.fillStyle = '#c8102e'; g.fillText(d.name, x, y);
  }
  for (const [, kk] of D.MARKS) { const [x, y] = to(kk); take(x - 10, y - 10, 20, 20); }
  for (const [name, kk, ic, cat] of D.MARKS) { const [x, y] = to(kk); if (x < 0 || y < 0 || x > w || y > h) continue; icon(g, ic, x, y, CAT[cat] || '#555', 10); label(g, name, x, y, 10, free, take, 13); }
  // title, scale, north
  g.fillStyle = 'rgba(246,238,216,.96)'; g.fillRect(16, 16, 540, 78); g.strokeStyle = '#c8102e'; g.lineWidth = 2.5; g.strokeRect(20, 20, 532, 70);
  g.fillStyle = '#c8102e'; g.font = '700 36px Oswald, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(title, 34, 60); g.fillStyle = '#5a4a34'; g.font = '13px "Special Elite", serif'; g.fillText(sub, 34, 80);
  const bar = k * 0.5; g.fillStyle = 'rgba(246,238,216,.95)'; g.fillRect(16, h - 54, bar + 40, 40); g.fillStyle = '#3a2e22'; g.fillRect(36, h - 26, bar, 6); g.fillStyle = '#f6efe0'; g.fillRect(36 + bar / 2, h - 25, bar / 2, 4);
  g.font = '12px Oswald, sans-serif'; g.fillStyle = '#3a2e22'; g.textAlign = 'center'; g.fillText('0', 36, h - 32); g.fillText('250 m', 36 + bar / 2, h - 32); g.fillText('500 m', 36 + bar, h - 32);
  g.save(); g.translate(w - 48, h - 52); g.fillStyle = 'rgba(246,238,216,.95)'; g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill(); g.fillStyle = '#c8102e'; g.beginPath(); g.moveTo(0, -22); g.lineTo(7, 6); g.lineTo(0, 1); g.lineTo(-7, 6); g.closePath(); g.fill(); g.font = '700 13px Oswald'; g.textAlign = 'center'; g.fillText('N', 0, 20); g.restore();
  return c;
}

// ================================================================ UI
const show = (files) => { const out = $('out'); out.textContent = ''; for (const [name, c] of Object.entries(files)) { const h = document.createElement('div'); h.textContent = name; out.append(h); c.style.width = '100%'; out.append(c); } };
const blobOf = (c) => new Promise((r) => c.toBlob(r, 'image/png'));
async function run(save) {
  try {
    await document.fonts.load('700 20px Oswald'); await document.fonts.load('600 20px Oswald'); await document.fonts.load('13px "Special Elite"'); await tick();
    const { files, docs } = await bake(); const all = { ...files, ...docs };
    show({ 'assets/island/map.png': files['assets/island/map.png'], 'assets/island/color.png': files['assets/island/color.png'], ...docs });
    if (save) for (const [p, c] of Object.entries(all)) { const res = await fetch(`/save?path=${encodeURIComponent(p)}`, { method: 'POST', body: await blobOf(c) }); log(`${res.ok ? 'saved' : 'FAILED'} ${p}`); }
    log('done'); window.__baked = true;
  } catch (e) { log('ERROR ' + (e.stack || e)); window.__bakeError = String(e); }
}
$('bake').onclick = () => run(false);
$('save').onclick = () => run(true);
window.bakeIsland = run;
/** Debug: bake and write the images to tools/island/preview/ (not committed). */
window.bakePreview = async (docs = false) => {
  $('docs').checked = docs; await document.fonts.load('700 20px Oswald'); await document.fonts.load('13px "Special Elite"');
  const { files, docs: d } = await bake(); const all = { ...files, ...d };
  for (const [p, c] of Object.entries(all)) await fetch(`/save?path=${encodeURIComponent('tools/island/preview/' + p.split('/').pop())}`, { method: 'POST', body: await blobOf(c) });
  return logEl.textContent;
};
