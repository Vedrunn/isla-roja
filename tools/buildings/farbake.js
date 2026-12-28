// Makes assets/buildings/far/ (src/farbuildings.js): the models the city is made of as a few plain blocks, and one small picture of their walls. Run it in the game's own page, by day,
// from the browser's console, after any of these models has changed, and put the three files it downloads in assets/buildings/far/:
//   (await import('/tools/buildings/farbake.js')).download(window.G)
// Each model's plainest level is photographed from its four sides and from above, in flat light, once for every paint: what changes with a paint is that paint's share.
import * as THREE from 'three';
import { NIGHT } from '../../src/city.js';

const SIZE = 512, DENSE = 3.3, GAP = 3, SS = 4, BASE = -6; // the picture's side, pixels a metre, pixels between two walls, samples across a pixel, the foot of the walls (they go into the ground)
// the blocks: x from, x to, z back, z front, top; then the height each side starts at where another block stands against it (l, r, f, b), null: no such side
const B = (x0, x1, z0, z1, top, o = {}) => ({ x0, x1, z0, z1, top, l: BASE, r: BASE, f: BASE, b: BASE, ...o });
const MODELS = {
  building01: [{ ...B(0, 17, -13.4, 0, 22.4), cut: 2.6 }],
  building02: [B(0, 9, -14, 0, 13.4, { r: 10.9 }), B(9, 18.6, -14, 0, 10.9, { l: null, r: null }), B(18.6, 29.4, -14, 0, 18.3, { l: 10.9 })],
  building04: [B(0, 8.4, -14, 0, 17.9, { r: 14 }), B(8.4, 32.4, -14, 0, 13.9, { l: null })],
  building05: [B(0, 22, -16, 0, 24.5)],
  building06: [{ ...B(0, 16.8, -12, 0, 9.2), hip: [-0.6, 17.4, -12.6, 0.6, 11.4] }],
  building07: [B(0, 23.4, -12, 0, 9.8, { r: null }), B(23.4, 29.4, -12, 0, 13.7, { l: 9.8 }), B(11.7, 14.8, -10.3, -8, 11.4, { l: 9.8, r: 9.8, f: 9.8, b: 9.8 })],
  building10: [B(0, 7.6, -14, 0, 13.4), B(0.6, 3.4, -13.3, -9.8, 15.8, { l: 13.4, r: 13.4, f: 13.4, b: 13.4 })],
  building11: [B(0, 10.4, -14, 0, 12.4)],
  building12: [B(0, 8.8, -14, -8, 10.2, { f: 5.1 }), { ...B(0, 8.8, -8, 0, 5.1, { b: null }), walls: [[0, 10.2], [3, 10.1], [4, 8.4], [5.2, 7], [6.2, 6.4], [7, 7.4], [8.2, 9.7], [8.8, 10.2]] }],
  building03: [B(-0.4, 19.3, -12.5, 0.4, 13)],
};
const VIEWS = { f: [0, 0, 1], b: [0, 0, -1], l: [-1, 0, 0], r: [1, 0, 0], t: [0, 1, 0] };

/** The faces of a model: { side, p: the corners, anticlockwise from outside }. */
function faces(blocks) {
  const out = [], quad = (side, a, b, y0, y1) => y0 !== null && y0 < y1 && out.push({ side, p: [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]] });
  for (const q of blocks) {
    const { x0, x1, z0, z1, top } = q, c = q.cut || 0;
    if (q.walls) { // walls standing open to the sky, the front one's top broken
      const hi = q.walls[0][1]; quad('l', [x0, z0], [x0, z1], q.l, hi); quad('r', [x1, z1], [x1, z0], q.r, hi);
      out.push({ side: 'f', p: [[x0, BASE, z1], [x1, BASE, z1], ...[...q.walls].reverse().map(([x, y]) => [x, y, z1])] });
    } else { quad('f', [x0 + c, z1], [x1, z1], q.f, top); quad('l', [x0, z0], [x0, z1 - c], q.l, top); quad('r', [x1, z1], [x1, z0], q.r, top); if (c) quad('f', [x0, z1 - c], [x0 + c, z1], BASE, top); }
    quad('b', [x1, z0], [x0, z0], q.b, top);
    if (q.hip) { const [a, b, d, e, y] = q.hip, m = (d + e) / 2, h = (e - d) / 2, R0 = [a + h, y, m], R1 = [b - h, y, m], P = [[a, top, e], [b, top, e], [b, top, d], [a, top, d]];
      out.push({ side: 't', p: [P[0], P[1], R1, R0] }, { side: 't', p: [P[1], P[2], R1] }, { side: 't', p: [P[2], P[3], R0, R1] }, { side: 't', p: [P[3], P[0], R0] });
    } else out.push({ side: 't', p: c ? [[x0 + c, top, z1], [x1, top, z1], [x1, top, z0], [x0, top, z0], [x0, top, z1 - c]] : [[x0, top, z1], [x1, top, z1], [x1, top, z0], [x0, top, z0]] });
  }
  return out;
}
/** Where a point is in a view, in metres from its top left corner; the view's size is `size`. */
const see = { f: (p, b) => [p[0] - b.x0, b.y1 - p[1]], b: (p, b) => [b.x1 - p[0], b.y1 - p[1]], l: (p, b) => [p[2] - b.z0, b.y1 - p[1]], r: (p, b) => [b.z1 - p[2], b.y1 - p[1]], t: (p, b) => [p[0] - b.x0, p[2] - b.z0] };
const size = (s, b) => (s === 't' ? [b.x1 - b.x0, b.z1 - b.z0] : [s === 'f' || s === 'b' ? b.x1 - b.x0 : b.z1 - b.z0, b.y1 - b.y0]);

export function bake(G) {
  const R = G.renderer, herds = G.city.heroes.herds, tiles = [], models = {};
  for (const [id, blocks] of Object.entries(MODELS)) {
    const F = faces(blocks), all = F.flatMap((f) => f.p), mm = (k, f) => f(...all.map((p) => p[k]));
    const b = { x0: mm(0, Math.min), x1: mm(0, Math.max), y0: mm(1, Math.min), y1: mm(1, Math.max), z0: mm(2, Math.min), z1: mm(2, Math.max) };
    for (const s of Object.keys(VIEWS)) { const [w, h] = size(s, b); tiles.push({ id, s, b, F: F.filter((f) => f.side === s), w: Math.ceil(w * DENSE), h: Math.ceil(h * DENSE), mw: w, mh: h }); }
  }
  // the walls packed in shelves, the tallest first
  let x = GAP, y = GAP, row = 0; for (const t of [...tiles].sort((p, q) => q.h - p.h)) { if (x + t.w + GAP > SIZE) { x = GAP; y += row + GAP; row = 0; } t.x = x; t.y = y; x += t.w + GAP; row = Math.max(row, t.h); }
  if (y + row + GAP > SIZE) throw new Error(`does not fit: ${y + row}`);
  const N = SIZE * SIZE, alb = new Float32Array(N * 3), part = new Float32Array(N * 3), lit = new Float32Array(N), full = new Float32Array(N), night = NIGHT.value;
  const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2], clear = R.getClearColor(new THREE.Color()), alpha = R.getClearAlpha(); R.setClearColor(0, 0);
  for (const id of Object.keys(MODELS)) {
    const herd = herds[id], scene = new THREE.Scene(), lamp = new THREE.AmbientLight('#ffffff', Math.PI), per = {}; scene.add(lamp);
    for (const [k, n] of Object.entries(herd.attrs)) per[k] = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), n);
    if (per.iSide) { const v = herd.items[0].v; per.iSide.array.set(v.slice(9, 13)); if (!(v[10] > 0)) per.iSide.array.fill(0); per.iDim.array.set(v.slice(13, 15)); }
    for (const { geometry, material } of herd.levels[herd.levels.length - 1]) {
      const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(geometry.attributes)) g.setAttribute(k, a); g.setIndex(geometry.index); for (const q of geometry.groups) g.addGroup(q.start, q.count, q.materialIndex);
      for (const [k, a] of Object.entries(per)) g.setAttribute(k, a); const m = new THREE.InstancedMesh(g, material, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = false; scene.add(m);
    }
    const paint = (a, b, c) => { [['iWall', a], ['iTrim', b], ['iWood', c]].forEach(([k, v]) => { if (per[k]) { per[k].array.fill(v); per[k].needsUpdate = true; } }); };
    for (const t of tiles.filter((q) => q.id === id)) {
      const { b, s, w, h } = t, W = w * SS, H = h * SS, rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType }), d = VIEWS[s], mid = new THREE.Vector3((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
      const cam = new THREE.OrthographicCamera(-t.mw / 2, t.mw / 2, t.mh / 2, -t.mh / 2, 0.1, 200); if (s === 't') cam.up.set(0, 0, -1); cam.position.copy(mid).addScaledVector(new THREE.Vector3(...d), 80); cam.lookAt(mid); cam.updateMatrixWorld();
      const shot = () => { const p = new Float32Array(W * H * 4); R.setRenderTarget(rt); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, W, H, p); return p; };
      NIGHT.value = 0; lamp.intensity = Math.PI; paint(1, 1, 1); const all = shot(); paint(0, 0, 0); const none = shot(); paint(1, 0, 0); const wall = shot(); paint(0, 1, 0); const trim = shot(); paint(0, 0, 1); const wood = shot();
      paint(1, 1, 1); lamp.intensity = 0; NIGHT.value = 1; const glow = shot(); NIGHT.value = 0; const dark = shot(); rt.dispose();
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const o = (t.y + j) * SIZE + t.x + i; let n = 0, L = 0, g = 0; const c = [0, 0, 0], q = [0, 0, 0];
        for (let v = 0; v < SS; v++) for (let u = 0; u < SS; u++) { const k = ((H - 1 - (j * SS + v)) * W + i * SS + u) * 4; if (all[k + 3] < 0.5) continue; n++; const z = lum(none, k); for (let e = 0; e < 3; e++) c[e] += all[k + e]; L += lum(all, k); q[0] += lum(wall, k) - z; q[1] += lum(trim, k) - z; q[2] += lum(wood, k) - z; g += lum(glow, k) - lum(dark, k); }
        if (!n) continue; full[o] = 1; for (let e = 0; e < 3; e++) { alb[o * 3 + e] = c[e] / n; part[o * 3 + e] = Math.min(1, Math.max(0, L > 1e-5 ? q[e] / L : 0)); } lit[o] = g / n / lum([1, 0.64, 0.34], 0);
      }
    }
  }
  NIGHT.value = night; R.setRenderTarget(null); R.setClearColor(clear, alpha);
  // spread each wall's edge into the empty pixels round it, so that nothing else shows at its edge when it is drawn small
  for (let pass = 0; pass < 24; pass++) { const had = full.slice(); let left = 0; for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) { const o = j * SIZE + i; if (had[o]) continue; let n = 0; const s = new Float32Array(7);
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + u, c = j + v, k = c * SIZE + a; if (a < 0 || c < 0 || a >= SIZE || c >= SIZE || !had[k]) continue; n++; for (let e = 0; e < 3; e++) { s[e] += alb[k * 3 + e]; s[3 + e] += part[k * 3 + e]; } s[6] += lit[k]; }
    if (!n) { left++; continue; } full[o] = 1; for (let e = 0; e < 3; e++) { alb[o * 3 + e] = s[e] / n; part[o * 3 + e] = s[3 + e] / n; } lit[o] = s[6] / n; } if (!left) break; }
  const sorted = Float32Array.from(alb).sort(), scale = Math.max(1, sorted[Math.floor(sorted.length * 0.9995)]), srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const pic = (w, h, f) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'), im = g.createImageData(w, h); for (let i = 0; i < w * h; i++) { const p = f(i); for (let e = 0; e < 3; e++) im.data[i * 4 + e] = Math.round(255 * Math.min(1, Math.max(0, p[e]))); im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); return c; };
  const half = SIZE / 2, four = (k) => { const o = Math.floor(k / half) * 2 * SIZE + (k % half) * 2; return [o, o + 1, o + SIZE, o + SIZE + 1]; };
  const map = pic(SIZE, SIZE, (i) => [0, 1, 2].map((e) => srgb(alb[i * 3 + e] / scale))), mask = pic(half, SIZE, (i) => (i < half * half ? [0, 1, 2].map((e) => four(i).reduce((s, o) => s + part[o * 3 + e], 0) / 4) : Array(3).fill(four(i - half * half).reduce((s, o) => s + lit[o], 0) / 4)));
  for (const id of Object.keys(MODELS)) {
    const v = (models[id] = []);
    for (const t of tiles.filter((q) => q.id === id)) for (const { p } of t.F) {
      const e = (i, k) => p[i][k] - p[0][k], n = [0, 1, 2].map((k) => e(1, (k + 1) % 3) * e(2, (k + 2) % 3) - e(1, (k + 2) % 3) * e(2, (k + 1) % 3)), l = Math.hypot(...n);
      for (let i = 1; i + 1 < p.length; i++) for (const c of [p[0], p[i], p[i + 1]]) { const [mx, my] = see[t.s](c, t.b); v.push(...c, ...n.map((k) => k / l), (t.x + Math.min(t.w - 0.5, Math.max(0.5, (mx / t.mw) * t.w))) / SIZE, (t.y + Math.min(t.h - 0.5, Math.max(0.5, (my / t.mh) * t.h))) / SIZE); }
    }
    models[id] = v.map((k) => +k.toFixed(4) || 0);
  }
  return { json: JSON.stringify({ scale: +scale.toFixed(3), models }), map, mask, triangles: Object.fromEntries(Object.entries(models).map(([k, v]) => [k, v.length / 24])), used: y + row };
}
export async function files(G) { const b = bake(G), blob = (c, t, q) => new Promise((r) => c.toBlob(r, t, q)); return { info: [b.triangles, b.used], list: [['far.json', new Blob([b.json])], ['far.jpg', await blob(b.map, 'image/jpeg', 0.93)], ['far_mask.png', await blob(b.mask, 'image/png')]] }; }
export async function download(G) { const f = await files(G); for (const [name, b] of f.list) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); } return f.info; }
