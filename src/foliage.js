// Foliage: the trees and palms of the city and the countryside, their textures and wood, and how they move.
// - Textures, painted on canvases at start-up: leaf clusters of single leaves with midribs, folded halves and the sky's light on top,
//   twigs showing through; the flamboyán's feathery leaflets and flame-red flowers; palm fronds of tapering leaflets (and old yellowed
//   ones, some torn away); furrowed bark, a palm's ringed trunk and the royal palm's smooth grey one, each with a normal map (surfaces.js).
// - Geometry, in local space round the trunk (x = z = 0), for InstancedMesh: tapering, slightly crooked trunks with buttressed feet and
//   limbs reaching into the crown; curved palm trunks with coconuts, or a royal palm's green crownshaft; crowns of fronds folded along
//   their ribs; canopies of leaf cards in several lobes. Crowns shade as one volume (normals from the crown's middle), are cut out by the
//   texture (alpha test, no sorting) and glow a little when the sun is behind them.
// - Motion (vertex shader, shared by the wood, the leaves and their shadows, so the shadows move with the trees): each tree bends from its
//   foot like a cantilever, leaning with the wind and swinging about it at its own rate, with gusts rolling across the city; the crown's
//   branches swing a beat behind and bob, and the leaves flutter. WIND is its uniform (atmosphere.js turns it up in a storm).
// - Knocks: a car that hits a tree (car.js, hitTree) sets it swinging on a damped spring and shakes leaves (or the flamboyán's petals) out
//   of it. Leaves also drift down from the trees round the camera in the wind, rocking as they fall, and lie on the ground a while.
import * as THREE from 'three';
import { surfaceMaps } from './surfaces.js';
import { surface } from './fx.js';

const DEG = Math.PI / 180, TAU = Math.PI * 2;
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const f3 = (v) => Number(v).toFixed(4);

/** Wind for every tree: x strength (0.35 a breeze, 1 a squall), y time in seconds, zw the direction it blows towards. */
export const WIND = { value: new THREE.Vector4(0.35, 0, 0.8, -0.6) };
/** Advance the wind's clock (called once a frame by the weather). */
export function tickWind(dt) { WIND.value.y += dt; }

/**
 * How each kind of tree is built and moves. h: height the bending is measured against (m); stiff: how the bend grows up the trunk
 * (2 a stiff broadleaf trunk, lower a whippy palm); freq: its swing (rad/s); amp: how far the top leans in a squall (m); crown: radius
 * of the crown; branch, flutter: the crown's own motion (m); spring: a knock (w natural frequency, zeta damping, give: metres per second
 * of top speed per m/s of the blow, max: the furthest the top swings); fall: what drops out of it.
 */
export const KINDS = {
  tree: { h: 5.8, stiff: 2.0, freq: 2.3, amp: 0.26, crown: 2.6, branch: 0.07, flutter: 0.035, spring: { w: 3.4, zeta: 0.12, give: 0.15, max: 0.85 }, fall: 'leaf' },
  flam: { h: 5.0, stiff: 2.0, freq: 2.0, amp: 0.15, crown: 3.4, branch: 0.06, flutter: 0.03, spring: { w: 3.0, zeta: 0.14, give: 0.12, max: 0.7 }, fall: 'petal' },
  palm: { h: 8.4, stiff: 1.6, freq: 1.45, amp: 0.6, crown: 3.2, branch: 0.11, flutter: 0.05, spring: { w: 2.1, zeta: 0.08, give: 0.22, max: 1.4 }, fall: null },
  royal: { h: 15, stiff: 1.7, freq: 1.05, amp: 0.65, crown: 4, branch: 0.12, flutter: 0.05, spring: { w: 1.6, zeta: 0.07, give: 0.16, max: 1.2 }, fall: null },
  bush: { h: 2, stiff: 1.4, freq: 3.2, amp: 0.07, crown: 1.6, branch: 0.05, flutter: 0.03, spring: { w: 4.5, zeta: 0.2, give: 0.1, max: 0.4 }, fall: 'leaf' },
};

// ---------------------------------------------------------------- textures
const textures = new Map();
const once = (key, make) => { if (!textures.has(key)) textures.set(key, make()); return textures.get(key); };
function canvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const C = new THREE.Color();
const shade = (hex, k) => C.set(hex).multiplyScalar(k).getStyle();
const GREENS = ['#3c6a2a', '#4a7a2e', '#577f33', '#3f7030', '#62883a', '#2f5c26', '#6b8f3c'];
const FROND_GREENS = ['#2c5222', '#355e25', '#3f6828', '#315a24', '#4a7230']; // palm fronds: deeper, waxier greens than the broadleaf trees
const DRY = ['#8a8640', '#9c8a4a', '#7d7a3e', '#a08a50', '#6f7a35'];

/** One leaf on a canvas at (x, y), pointing `ang` (0: up), base to tip `len` long: ovate, its far half in the shade of the fold, a pale midrib. */
function drawLeaf(g, x, y, len, wid, ang, col, light) {
  g.save(); g.translate(x, y); g.rotate(ang);
  const grd = g.createLinearGradient(0, 0, 0, -len);
  grd.addColorStop(0, shade(col, light * 0.82)); grd.addColorStop(1, shade(col, light * 1.15));
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(0, 0);
  g.bezierCurveTo(wid * 0.62, -len * 0.08, wid * 0.55, -len * 0.72, 0, -len);
  g.bezierCurveTo(-wid * 0.55, -len * 0.72, -wid * 0.62, -len * 0.08, 0, 0); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.13)';
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-wid * 0.62, -len * 0.08, -wid * 0.55, -len * 0.72, 0, -len); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(232,240,190,0.32)'; g.lineWidth = Math.max(0.7, wid * 0.08);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len * 0.92); g.stroke();
  g.restore();
}

/** A cluster of leaves on a transparent card ('leaves', 'flame' with flowers, 'bush'): twigs, then leaves from the shaded inside out. */
function clusterTexture(kind) {
  const rand = seeded(kind === 'flame' ? 41 : kind === 'bush' ? 51 : kind === 'core' ? 57 : 31), S = kind === 'core' ? 256 : 512, R = S * 0.45;
  if (kind === 'core') return canvasTexture(S, S, (g) => { // the shaded mass inside a crown: leaves all over, no gaps (it tiles)
    g.fillStyle = '#1e3018'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 700; i++) {
      const x = rand() * S, y = rand() * S, col = GREENS[(rand() * GREENS.length) | 0], a = rand() * TAU;
      for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) drawLeaf(g, x + ox, y + oy, 14 + rand() * 8, 7 + rand() * 4, a, col, 0.42 + rand() * 0.3);
    }
  });
  return canvasTexture(S, S, (g) => {
    g.lineCap = 'round';
    for (let i = 0; i < 7; i++) { // twigs from the middle of the card
      const a = rand() * TAU, l = R * (0.5 + rand() * 0.45), x1 = S / 2 + Math.cos(a) * l, y1 = S / 2 + Math.sin(a) * l;
      g.strokeStyle = '#4a3a2a'; g.lineWidth = 4 + rand() * 3;
      g.beginPath(); g.moveTo(S / 2, S / 2 + 20); g.quadraticCurveTo(S / 2 + Math.cos(a + 0.4) * l * 0.5, S / 2 + Math.sin(a + 0.4) * l * 0.5, x1, y1); g.stroke();
    }
    const leaves = [];
    const n = kind === 'flame' ? 900 : kind === 'bush' ? 520 : 430;
    for (let i = 0; i < n; i++) {
      const a = rand() * TAU, r = R * Math.pow(rand(), 0.6), x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r * (kind === 'flame' ? 0.85 : 1);
      leaves.push({ x, y, depth: rand(), a: a + Math.PI / 2 + (rand() - 0.5) * 1.6 });
    }
    leaves.sort((p, q) => p.depth - q.depth); // the inner, shaded leaves first
    for (const L of leaves) {
      const light = (0.68 + 0.42 * (1 - L.y / S)) * (0.78 + 0.32 * L.depth);
      const col = rand() < 0.04 && kind !== 'flame' ? '#9a9a3e' : GREENS[(rand() * GREENS.length) | 0];
      if (kind === 'flame') drawLeaf(g, L.x, L.y, 9 + rand() * 6, 4 + rand() * 1.5, L.a, col, light * 1.05); // fine, feathery leaflets
      else if (kind === 'bush') drawLeaf(g, L.x, L.y, 15 + rand() * 8, 8 + rand() * 4, L.a, col, light * 0.9);
      else drawLeaf(g, L.x, L.y, 22 + rand() * 13, 11 + rand() * 6, L.a, col, light);
    }
    if (kind === 'flame') for (let c = 0; c < 26; c++) { // clusters of five-petalled flowers
      const a = rand() * TAU, r = R * Math.sqrt(rand()) * 0.95, cx = S / 2 + Math.cos(a) * r, cy = S / 2 + Math.sin(a) * r * 0.85;
      for (let f = 0; f < 6 + rand() * 6; f++) {
        const x = cx + (rand() - 0.5) * 34, y = cy + (rand() - 0.5) * 28, col = ['#d2361f', '#e5562a', '#f07a2c', '#c22a1c', '#e8432a'][(rand() * 5) | 0], pr = 4 + rand() * 3, rot = rand() * TAU;
        g.fillStyle = col;
        for (let p = 0; p < 5; p++) { const pa = rot + (p / 5) * TAU; g.beginPath(); g.ellipse(x + Math.cos(pa) * pr * 0.8, y + Math.sin(pa) * pr * 0.8, pr, pr * 0.62, pa, 0, TAU); g.fill(); }
        g.fillStyle = '#f2c94a'; g.beginPath(); g.arc(x, y, pr * 0.35, 0, TAU); g.fill();
      }
    }
  });
}

/** A palm frond seen flat: the rib along the middle (u = 0 at the trunk, 1 at the tip), tapering leaflets slanting out to both sides. */
function frondTexture(tired) {
  const rand = seeded(tired ? 21 : 11), W = 1024, H = 256, mid = H / 2;
  return canvasTexture(W, H, (g) => {
    for (let x = 22; x < W - 10; x += 6.5) {
      const s = x / W, L = 16 + 108 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 1.05 + 0.04)), 0.7);
      for (const side of [-1, 1]) {
        if (tired && rand() < 0.14) continue; // torn away
        const col = tired ? DRY[(rand() * DRY.length) | 0] : FROND_GREENS[(rand() * FROND_GREENS.length) | 0];
        const l = L * (tired && rand() < 0.25 ? 0.5 + rand() * 0.3 : 0.9 + rand() * 0.15), w0 = 6.5 - s * 3;
        const ex = x + l * (0.55 + rand() * 0.12), ey = mid + side * l * 0.95, cx = x + l * 0.18, cy = mid + side * l * 0.6;
        const pt = (u) => [(1 - u) * (1 - u) * x + 2 * (1 - u) * u * cx + u * u * ex, (1 - u) * (1 - u) * mid + 2 * (1 - u) * u * cy + u * u * ey];
        const left = [], right = [];
        for (let k = 0; k <= 8; k++) {
          const u = k / 8, [px, py] = pt(u), [qx, qy] = pt(Math.min(1, u + 0.01)), dx = qx - px, dy = qy - py, dl = Math.hypot(dx, dy) || 1, w = w0 * Math.pow(1 - u, 0.8) / 2;
          left.push([px - (dy / dl) * w, py + (dx / dl) * w]); right.push([px + (dy / dl) * w, py - (dx / dl) * w]);
        }
        const grd = g.createLinearGradient(x, mid, ex, ey);
        grd.addColorStop(0, shade(col, 0.8)); grd.addColorStop(1, shade(col, 1.18));
        g.fillStyle = grd; g.beginPath(); g.moveTo(...left[0]);
        for (const p of left) g.lineTo(...p);
        for (const p of right.reverse()) g.lineTo(...p);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(225,230,170,0.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, mid); g.quadraticCurveTo(cx, cy, ex, ey); g.stroke();
      }
    }
    const rib = g.createLinearGradient(0, 0, W, 0); rib.addColorStop(0, tired ? '#8c7a46' : '#7f7d40'); rib.addColorStop(1, tired ? '#a08c56' : '#94914e');
    g.fillStyle = rib; g.beginPath(); g.moveTo(0, mid - 5); g.lineTo(W - 6, mid - 1); g.lineTo(W - 6, mid + 1); g.lineTo(0, mid + 5); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,250,210,0.25)'; g.fillRect(0, mid - 1, W - 8, 1.5);
  });
}

/** Bark ('bark' furrowed brown, 'palm' grey-tan with ring scars, 'royal' smooth pale grey with faint rings); tiles both ways. */
function barkTexture(kind) {
  const rand = seeded(kind === 'bark' ? 61 : kind === 'palm' ? 71 : 81), W = 256, H = kind === 'bark' ? 512 : 256;
  return canvasTexture(W, H, (g) => {
    g.fillStyle = kind === 'bark' ? '#5e4b3a' : kind === 'palm' ? '#958670' : '#cfc9bd'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 5000; i++) { const v = rand() < 0.5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${0.04 + rand() * 0.06})`; g.fillRect(rand() * W, rand() * H, 1 + rand() * 2, 1 + rand() * 3); }
    const wave = (x0, ph, amp, k) => (y) => x0 + Math.sin((y / H) * TAU * k + ph) * amp;
    if (kind === 'bark') {
      for (let i = 0; i < 17; i++) { // deep vertical furrows and the ridges between them (drawn twice across the seam, so it tiles)
        const x0 = (i / 17) * W + rand() * 8, f = wave(x0, rand() * TAU, 3 + rand() * 3, 1 + ((rand() * 3) | 0)), w = 2 + rand() * 3;
        for (const off of [-W, 0, W]) {
          g.strokeStyle = 'rgba(28,20,13,0.6)'; g.lineWidth = w; g.beginPath(); for (let y = 0; y <= H; y += 8) g.lineTo(f(y) + off, y); g.stroke();
          g.strokeStyle = 'rgba(160,138,110,0.22)'; g.lineWidth = 3; g.beginPath(); for (let y = 0; y <= H; y += 8) g.lineTo(f(y) + off + 7, y); g.stroke();
        }
      }
      for (let i = 0; i < 40; i++) { const x = rand() * W, y = rand() * H; g.strokeStyle = 'rgba(30,22,15,0.45)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + rand() * 6, y + (rand() - 0.5) * 3); g.stroke(); }
      for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${140 + rand() * 30},${150 + rand() * 30},${110 + rand() * 20},0.16)`; g.beginPath(); g.ellipse(rand() * W, rand() * H, 8 + rand() * 18, 12 + rand() * 30, 0, 0, TAU); g.fill(); } // lichen
    } else {
      const step = kind === 'palm' ? 16 : 32;
      for (let y = 0; y < H; y += step) { // ring scars where old fronds fell
        g.strokeStyle = kind === 'palm' ? 'rgba(58,48,38,0.6)' : 'rgba(110,105,96,0.35)'; g.lineWidth = kind === 'palm' ? 2.5 : 1.5;
        g.beginPath(); for (let x = 0; x <= W; x += 8) g.lineTo(x, y + Math.sin((x / W) * TAU * 2 + y) * 1.5); g.stroke();
        g.fillStyle = kind === 'palm' ? 'rgba(205,190,165,0.25)' : 'rgba(240,236,228,0.25)'; g.fillRect(0, y + 2, W, kind === 'palm' ? 5 : 3);
      }
      for (let i = 0; i < (kind === 'palm' ? 260 : 90); i++) { const x = rand() * W, y = rand() * H; g.strokeStyle = `rgba(60,50,40,${kind === 'palm' ? 0.25 : 0.08})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.5) * 2, y + 6 + rand() * 14); g.stroke(); }
    }
  });
}

/** A single leaf (pale, tinted per instance) or a flamboyán petal, for the falling ones. */
function fallTexture(petal) {
  return canvasTexture(64, 64, (g) => {
    if (petal) { g.fillStyle = '#f4f0ee'; g.beginPath(); g.ellipse(32, 34, 20, 14, 0.3, 0, TAU); g.fill(); g.fillStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.ellipse(32, 38, 14, 6, 0.3, 0, TAU); g.fill(); return; }
    drawLeaf(g, 32, 58, 52, 28, 0, '#e4e8d8', 1);
    g.strokeStyle = 'rgba(60,50,30,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 58); g.lineTo(32, 63); g.stroke();
  });
}

/** 'leaves', 'flame', 'bush' (leaf cards), 'core' (inside a crown), 'frond', 'tired' (palm fronds), 'bark', 'palm', 'royal' (wood),
 *  'leaf', 'petal' (falling). */
export function foliageTexture(kind) {
  return once(kind, () => (kind === 'frond' || kind === 'tired' ? frondTexture(kind === 'tired')
    : kind === 'bark' || kind === 'palm' || kind === 'royal' ? barkTexture(kind)
      : kind === 'leaf' || kind === 'petal' ? fallTexture(kind === 'petal') : clusterTexture(kind)));
}

// ---------------------------------------------------------------- geometry
/** Collects vertices (position, normal, uv, colour) and triangles. */
class Geo {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; this.I = []; }
  get count() { return this.P.length / 3; }
  v(x, y, z, nx, ny, nz, u, w, c = [1, 1, 1]) { const l = Math.hypot(nx, ny, nz) || 1; this.P.push(x, y, z); this.N.push(nx / l, ny / l, nz / l); this.U.push(u, w); this.C.push(...c); return this.count - 1; }
  build(colors = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2)); if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setIndex(this.I); g.computeBoundingSphere(); return g;
  }
}

/**
 * A tube along a path: `at(t)` -> [x, y, z] for t 0..1, `radius(t, angle)`, `segs` round, `rings` along; uv: u round (uvU repeats),
 * v along (one repeat per uvV metres). Wound to face out.
 */
function tube(g, at, radius, { segs = 8, rings = 8, uvU = 1, uvV = 1.4, color, v0 = 0 } = {}) {
  const base = g.count, up = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3(), Nn = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3();
  let along = v0;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings; P.set(...at(t)); Q.set(...at(Math.min(1, t + 0.01))).sub(P);
    if (t >= 0.999) { Q.set(...at(t)).sub(new THREE.Vector3(...at(t - 0.01))); }
    T.copy(Q).normalize();
    up.set(0, 1, 0); if (Math.abs(T.dot(up)) > 0.95) up.set(1, 0, 0);
    B.crossVectors(T, up).normalize(); Nn.crossVectors(B, T).normalize();
    if (i) along += P.distanceTo(new THREE.Vector3(...at((i - 1) / rings)));
    for (let k = 0; k <= segs; k++) {
      const a = (k / segs) * TAU, ca = Math.cos(a), sa = Math.sin(a), r = radius(t, a);
      const nx = B.x * ca + Nn.x * sa, ny = B.y * ca + Nn.y * sa, nz = B.z * ca + Nn.z * sa;
      g.v(P.x + nx * r, P.y + ny * r, P.z + nz * r, nx, ny, nz, (k / segs) * uvU, along / uvV, color);
    }
  }
  // wind each quad outwards: test the first one against its own normal
  const p = (i) => new THREE.Vector3(g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]);
  const a0 = base, b0 = base + segs + 1, n0 = new THREE.Vector3().subVectors(p(b0), p(a0)).cross(new THREE.Vector3().subVectors(p(a0 + 1), p(a0)));
  const out = n0.dot(new THREE.Vector3(g.N[a0 * 3], g.N[a0 * 3 + 1], g.N[a0 * 3 + 2])) >= 0;
  for (let i = 0; i < rings; i++) for (let k = 0; k < segs; k++) {
    const a = base + i * (segs + 1) + k, b = a + segs + 1;
    if (out) g.I.push(a, b, a + 1, a + 1, b, b + 1); else g.I.push(a, a + 1, b, a + 1, b + 1, b);
  }
}

/** A ball (coconuts, crown cores). */
function ball(g, cx, cy, cz, rx, ry, rz, color, { w = 8, h = 6 } = {}) {
  const base = g.count;
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    const th = (j / h) * Math.PI, ph = (i / w) * TAU, x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
    g.v(cx + x * rx, cy + y * ry, cz + z * rz, x / rx, y / ry, z / rz, i / w, j / h, color);
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = base + j * (w + 1) + i, b = a + w + 1; g.I.push(a, a + 1, b, a + 1, b + 1, b); }
}

/**
 * A broadleaf tree's wood: a tapering, slightly crooked trunk with a buttressed foot, splitting into `limbs` that reach up and out into
 * the crown at `crownY`. `spread`: how flat the limbs go (the flamboyán's are nearly level). Bark: u twice round, v every 1.4 m.
 */
export function wood({ h = 3.4, r0 = 0.24, r1 = 0.13, limbs = 4, crownY = 4.4, reach = 1.6, spread = 0.45, segs = 8, rings = 7, limbSegs = 5, limbRings = 4, leader = true, seed = 1 } = {}) {
  const rand = seeded(seed), g = new Geo(), ph = rand() * TAU, lean = [(rand() - 0.5) * 0.25, (rand() - 0.5) * 0.25];
  const axis = (t) => [lean[0] * t * t * h + Math.sin(t * 3.1 + ph) * 0.04, h * t, lean[1] * t * t * h + Math.cos(t * 2.3 + ph) * 0.04];
  tube(g, axis, (t, a) => (r0 + (r1 - r0) * t) * (1 + 0.55 * Math.pow(1 - t, 9) * (0.6 + 0.4 * Math.max(0, Math.cos(a * 5 + ph)))), { segs, rings, uvU: 2, uvV: 1.4 });
  const top = axis(1);
  for (let i = 0; i < limbs; i++) {
    const az = ph + (i / limbs) * TAU + (rand() - 0.5) * 0.6, y0 = h * (0.72 + rand() * 0.26), [bx, , bz] = axis(y0 / h);
    // each limb climbs towards the crown and out: a broadleaf's mostly up, the flamboyán's (spread near 1) nearly level
    const out = reach * (0.75 + rand() * 0.5), ey = y0 + (crownY - y0) * (1 - 0.6 * spread) + (rand() - 0.5) * 0.4;
    const end = [bx + Math.cos(az) * out, ey, bz + Math.sin(az) * out];
    const mid = [bx + Math.cos(az) * out * 0.45, y0 + (ey - y0) * 0.7 + 0.15, bz + Math.sin(az) * out * 0.45];
    const at = (t) => [(1 - t) * (1 - t) * bx + 2 * (1 - t) * t * mid[0] + t * t * end[0], (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * mid[1] + t * t * end[1], (1 - t) * (1 - t) * bz + 2 * (1 - t) * t * mid[2] + t * t * end[2]];
    tube(g, at, (t) => r1 * (0.85 - 0.55 * t), { segs: limbSegs, rings: limbRings, uvU: 1, uvV: 1.4 });
  }
  if (leader) tube(g, (t) => [top[0], h + t * (crownY - h) * 0.8, top[2]], (t) => r1 * (1 - 0.6 * t), { segs: limbSegs, rings: 2, uvU: 1, uvV: 1.4 }); // the leader into the crown
  return g.build();
}

/** A palm trunk, curving as it rises (`bend` metres at the top) and ringed, with a cluster of coconuts under the crown at `h`. */
export function palmWood({ h = 7.9, r0 = 0.26, r1 = 0.17, bend = 0.6, coconuts = 5, segs = 8, rings = 10, seed = 2 } = {}) {
  const rand = seeded(seed), g = new Geo(), az = rand() * TAU, bx = Math.cos(az) * bend, bz = Math.sin(az) * bend;
  const axis = (t) => [bx * t * t, h * t, bz * t * t];
  tube(g, axis, (t) => (r0 + (r1 - r0) * t) * (1 + 0.35 * Math.pow(1 - t, 12)), { segs, rings, uvU: 1, uvV: 0.9 });
  ball(g, bx, h + 0.05, bz, r1 * 1.25, 0.28, r1 * 1.25, [0.75, 0.72, 0.5], { w: 6, h: 4 }); // the crown's base
  for (let i = 0; i < coconuts; i++) {
    const a = (i / coconuts) * TAU + rand(), r = 0.2 + rand() * 0.06;
    ball(g, bx + Math.cos(a) * r, h - 0.12 - rand() * 0.12, bz + Math.sin(a) * r, 0.11, 0.12, 0.11, rand() < 0.6 ? [0.42, 0.52, 0.2] : [0.5, 0.36, 0.18], { w: 5, h: 4 });
  }
  return g.build(true);
}

/** A royal palm: a tall pale trunk swelling a little near the foot and the middle, and the green crownshaft at the top. */
export function royalWood({ h = 13, segs = 10, rings = 14, seed = 4 } = {}) {
  const rand = seeded(seed), g = new Geo(), az = rand() * TAU, bx = Math.cos(az) * 0.25, bz = Math.sin(az) * 0.25;
  const axis = (t) => [bx * t * t, h * t, bz * t * t];
  tube(g, axis, (t) => 0.22 + 0.1 * Math.pow(1 - t, 3) + 0.04 * Math.sin(t * Math.PI), { segs, rings, uvU: 1, uvV: 1.6, color: [1, 1, 1] });
  tube(g, (t) => [bx, h + t * 1.7, bz], (t) => 0.25 - 0.04 * t, { segs, rings: 3, uvU: 1, uvV: 1.6, color: [0.55, 0.78, 0.38], v0: h }); // crownshaft
  return g.build(true);
}

/**
 * A palm crown at height `y`: `fronds` fronds round the top at golden-angle steps, each rising at `rise` degrees and bending down by `droop`
 * along its length, plus a few young ones standing up in the middle. Normals point out of the crown, so it shades as one round head.
 */
export function crown({ y = 8, fronds = 12, young = 3, length = [3, 3.8], width = 1.5, rise = [12, 50], droop = [75, 115], seed = 3, at = [0, 0] } = {}) {
  const rand = seeded(seed), g = new Geo(), S = 10;
  const frond = (az, el0, bend, L, W) => {
    const dx = Math.cos(az), dz = Math.sin(az), sx = -dz, sz = dx, base = g.count, twist = (rand() - 0.5) * 0.4;
    let x = at[0] + dx * 0.12, h = y, z = at[1] + dz * 0.12;
    for (let i = 0; i <= S; i++) {
      const s = i / S, th = (el0 - bend * Math.pow(s, 1.4)) * DEG;
      if (i) { const ds = L / S; x += Math.cos(th) * dx * ds; z += Math.cos(th) * dz * ds; h += Math.sin(th) * ds; }
      const w = (W / 2) * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.12 + s * 0.88)));
      for (const k of [-1, 0, 1]) { // left edge, rib, right edge: the leaflets slant up from the rib (a V that flattens towards the tip)
        const px = x + sx * w * k, pz = z + sz * w * k, py = h + (k ? w * (0.45 - 0.25 * s) + k * twist * w * s : 0);
        const ox = px - at[0], oz = pz - at[1];
        g.v(px, py, pz, ox, 1.1, oz, s, (k + 1) / 2);
      }
      if (i) { const a = base + (i - 1) * 3, b = base + i * 3; g.I.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
    }
  };
  const r = (a) => a[0] + rand() * (a[1] - a[0]);
  for (let i = 0; i < fronds; i++) frond(i * 2.39996 + rand() * 0.3, r(rise), r(droop), r(length), width * (0.85 + rand() * 0.3));
  for (let i = 0; i < young; i++) frond(rand() * TAU, 62 + rand() * 18, 25 + rand() * 20, length[0] * 0.65, width * 0.6);
  return g.build();
}

/**
 * Leaf cards in a crown made of `lobes` ([x, y, z, rx, ry, share]...): each card sits in one lobe and faces out from its middle at a
 * random twist. `lift` biases the cards upwards (a flat umbrella crown). Normals point out from the whole crown's middle, so it shades
 * as one volume; half the cards show the texture mirrored.
 */
export function canopy({ lobes, center = [0, 4.5, 0], rx = 2.2, ry = 1.6, cards = 16, size = 2.4, lift = 0.25, seed = 5 } = {}) {
  const rand = seeded(seed), g = new Geo(), L = lobes || [[...center, rx, ry, 1]];
  const total = L.reduce((s, l) => s + l[5], 0), mid = [0, 0, 0];
  for (const l of L) for (let k = 0; k < 3; k++) mid[k] += (l[k] * l[5]) / total;
  const ext = [Math.max(...L.map((l) => Math.abs(l[0] - mid[0]) + l[3])), Math.max(...L.map((l) => Math.abs(l[1] - mid[1]) + l[4])), Math.max(...L.map((l) => Math.abs(l[2] - mid[2]) + l[3]))];
  const n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3();
  for (let c = 0; c < cards; c++) {
    let pick = rand() * total, lobe = L[0]; for (const l of L) { pick -= l[5]; if (pick <= 0) { lobe = l; break; } }
    const [cx, cy, cz, lrx, lry] = lobe;
    n.set(rand() * 2 - 1, rand() * 2 - 1 + lift, rand() * 2 - 1).normalize();
    const px = cx + n.x * lrx * 0.55, py = cy + n.y * lry * 0.55, pz = cz + n.z * lrx * 0.55;
    t.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(n).normalize(); b.crossVectors(n, t);
    const base = g.count, h = (size * (0.8 + rand() * 0.4)) / 2, flip = rand() < 0.5;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      q.set(px, py, pz).addScaledVector(t, (u - 0.5) * 2 * h).addScaledVector(b, (v - 0.5) * 2 * h);
      g.v(q.x, q.y, q.z, (q.x - mid[0]) / ext[0], (q.y - mid[1]) / ext[1], (q.z - mid[2]) / ext[2], flip ? 1 - u : u, v);
    }
    g.I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return g.build();
}

// ---------------------------------------------------------------- the motion (vertex shader)
const HITS = 8;
/** The knocked trees: xy where the tree stands, zw how far its top is pushed (m). Shared by every tree material. */
export const TREE_HIT = { value: Array.from({ length: HITS }, () => new THREE.Vector4(1e5, 1e5, 0, 0)) };

const SWAY_PARS = `uniform vec4 uWind;\nuniform vec4 uTreeHit[ ${HITS} ];\n`;
const SWAY_VERTEX = /* glsl */ `
{
  #ifdef USE_INSTANCING
    vec3 tP = instanceMatrix[ 3 ].xyz; mat3 tM = mat3( instanceMatrix );
  #else
    vec3 tP = vec3( 0.0 ); mat3 tM = mat3( 1.0 );
  #endif
  float tS2 = max( dot( tM[ 0 ], tM[ 0 ] ), 1e-4 );
  float tT = uWind.y, tPh = fract( sin( dot( tP.xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) * 6.2831853;
  // gusts roll across the city; each tree swings at its own rate and phase, leaning with the wind and swinging about it, a little across it
  float tGust = 0.55 + 0.45 * sin( tT * 0.31 + tP.x * 0.017 + tP.z * 0.011 ) * sin( tT * 0.19 + tPh );
  float tW = uWind.x * tGust, tF = TREE_FREQ * ( 0.9 + 0.2 * fract( tPh * 3.7 ) );
  vec2 tDir = uWind.zw, tSide = vec2( - tDir.y, tDir.x );
  vec2 tSway = ( tDir * ( 0.55 + 0.3 * sin( tT * tF + tPh ) + 0.15 * sin( tT * tF * 2.31 + tPh * 1.7 ) )
    + tSide * 0.22 * sin( tT * tF * 0.83 + tPh * 2.3 ) ) * tW * TREE_AMP;
  // a knock: the spring of a tree a car has hit (foliage.js hitTree)
  float tKnock = 0.0;
  for ( int i = 0; i < ${HITS}; i ++ ) { vec4 h = uTreeHit[ i ]; vec2 d = h.xy - tP.xz; if ( dot( d, d ) < 0.36 ) { tSway += h.zw; tKnock += length( h.zw ); } }
  // the trunk bends from its foot (a cantilever): nothing at the ground, most at the top, and the top dips as it bends (keeps its length)
  float tH = max( position.y, 0.0 ) / TREE_H, tBend = pow( tH, TREE_STIFF );
  vec3 tD = vec3( tSway.x, - dot( tSway, tSway ) * 0.5 / TREE_H, tSway.y ) * tBend;
  #ifdef TREE_LEAF
    // the crown's branches swing a beat behind the trunk and bob, more towards the rim; the leaves flutter
    float tReach = smoothstep( 0.15, TREE_CROWN, length( position.xz ) ) * 0.7 + 0.3;
    float tB = sin( tT * tF * 1.9 + dot( position, vec3( 0.7, 0.5, 0.6 ) ) + tPh );
    float tAmp = tW + tKnock * 2.0;
    tD += ( vec3( tDir.x, 0.0, tDir.y ) * tB * 0.35 + vec3( 0.0, tB * 0.5, 0.0 ) ) * tAmp * tReach * TREE_BRANCH;
    float tFl = sin( tT * 9.0 + dot( position, vec3( 3.1, 2.3, 2.7 ) ) + tPh ) * 0.6 + sin( tT * 13.7 + dot( position, vec3( 1.7, 3.3, 2.1 ) ) ) * 0.4;
    transformed += normal * tFl * tAmp * tReach * LEAF_FLUTTER;
  #endif
  transformed += transpose( tM ) * tD / tS2; // the world-space bend, back into the tree's own (turned, scaled) space
}
`;

/** Puts the motion into a material (lit or depth) for a kind of tree; `leaf`: crown parts (branch swing, flutter, light through leaves). */
function sway(m, kind, leaf) {
  const K = KINDS[kind];
  m.defines = { ...(m.defines || {}), TREE_H: f3(K.h), TREE_STIFF: f3(K.stiff), TREE_FREQ: f3(K.freq), TREE_AMP: f3(K.amp), TREE_CROWN: f3(K.crown), TREE_BRANCH: f3(K.branch), LEAF_FLUTTER: f3(K.flutter) };
  if (leaf) m.defines.TREE_LEAF = '';
  m.userData.tree = { kind, leaf };
  const lit = !m.isMeshDepthMaterial;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND; sh.uniforms.uTreeHit = TREE_HIT;
    sh.vertexShader = SWAY_PARS + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY_VERTEX}`);
    if (leaf && lit) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '// (no flip: both sides of a leaf take the crown\'s normal)'))
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          { // the sun through the leaves: a crown seen against the light glows green
            float tBack = pow( saturate( dot( - geometryViewDir, directionalLights[ 0 ].direction ) ), 3.0 );
            reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[ 0 ].color * tBack * 0.4;
          }
          #endif`);
    }
  };
  m.customProgramCacheKey = () => `tree-v2|${leaf ? 'leaf' : 'wood'}|${lit ? 'lit' : 'depth'}`;
  return m;
}

const mats = new Map();
const cached = (key, make) => { if (!mats.has(key)) mats.set(key, make()); return mats.get(key); };
/** The bark of a kind of tree ('bark', 'palm' or 'royal' texture), moving with it; `colors`: the geometry's vertex colours tint it. */
export function woodMaterial(kind, tex, colors = false) {
  return cached(`wood|${kind}|${tex}|${colors}`, () => {
    const map = foliageTexture(tex), { normalMap } = surfaceMaps(map, { normal: tex === 'bark' ? 5 : 3, soften: 1 });
    return sway(new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: colors, roughness: 0.92 }), kind, false);
  });
}
/** Alpha-tested, two-sided crown material (leaf cards or fronds) for a kind of tree. */
export function foliageMaterial(kind, tex) {
  return cached(`leaf|${kind}|${tex}`, () => sway(new THREE.MeshStandardMaterial({ map: foliageTexture(tex), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.78 }), kind, true));
}
/** The shaded mass inside a crown (so it never looks hollow): densely leaved, tinted by `color`, moving with the tree. */
export function coreMaterial(kind, color) {
  return cached(`core|${kind}|${color}`, () => {
    const map = foliageTexture('core');
    return sway(new THREE.MeshStandardMaterial({ color: C.set(color).multiplyScalar(2.8).getHex(), map, roughness: 0.9 }), kind, false);
  });
}
/** The shadow-casting twin of a tree material: the same motion, the same cut-out leaves. */
export function depthMaterial(material) {
  return cached(`depth|${material.uuid}`, () => {
    const { kind, leaf } = material.userData.tree;
    return sway(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leaf ? material.map : null, alphaTest: leaf ? 0.42 : 0, side: leaf ? THREE.DoubleSide : THREE.BackSide }), kind, leaf);
  });
}

/** An instanced part of a tree, casting a moving shadow. */
export function treePart(geo, material, matrices, { cast = true, receive = true } = {}) {
  if (!matrices.length) return null;
  const m = new THREE.InstancedMesh(geo, material, matrices.length);
  matrices.forEach((mx, i) => m.setMatrixAt(i, mx));
  m.castShadow = cast; m.receiveShadow = receive; m.customDepthMaterial = depthMaterial(material);
  m.computeBoundingSphere();
  return m;
}

// ---------------------------------------------------------------- the trees of a place
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const matrix = (x, y, z, s, ry, sy = s) => M.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), S3.set(s, sy, s)).clone();

/** A crown's core: its normals bent upwards, so the inside of a crown is lit like its top, not black on its shaded side. */
function core(geo) {
  const n = geo.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) { v.fromBufferAttribute(n, i); v.y += 0.9; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return geo;
}

/** The parts of each kind of city tree: [geometry, material, tinted?, lighter geometry for trees past LOD_NEAR (the wood only)]. Made once. */
const TREE_WOOD = { h: 3.3, r0: 0.25, r1: 0.13, limbs: 4, crownY: 4.5, reach: 1.5, spread: 0.35, seed: 11 };
const FLAM_WOOD = { h: 2.6, r0: 0.3, r1: 0.17, limbs: 5, crownY: 4.3, reach: 2.4, spread: 0.75, seed: 17 };
const LITE_WOOD = { segs: 5, rings: 4, limbSegs: 3, limbRings: 3 }; // the same trunk and limbs (same seed), fewer sides
let cityParts = null;
function partsOfCity() {
  if (cityParts) return cityParts;
  return (cityParts = {
    tree: [
      [wood(TREE_WOOD), woodMaterial('tree', 'bark'), false, wood({ ...TREE_WOOD, ...LITE_WOOD })],
      [core(new THREE.IcosahedronGeometry(0.95, 1).scale(1.1, 0.8, 1.1).translate(0.25, 4.6, 0.1)), coreMaterial('tree', '#2f4a24')],
      [canopy({ lobes: [[0.3, 4.7, 0.1, 1.7, 1.3, 2], [-0.9, 4.2, 0.6, 1.2, 1.0, 1], [1.1, 4.3, -0.7, 1.2, 1.0, 1], [0.2, 5.5, -0.2, 1.1, 0.8, 1]], cards: 34, size: 2.2, seed: 5 }), foliageMaterial('tree', 'leaves'), true],
    ],
    flam: [
      [wood(FLAM_WOOD), woodMaterial('flam', 'bark'), false, wood({ ...FLAM_WOOD, ...LITE_WOOD })],
      [core(new THREE.SphereGeometry(1, 10, 6).scale(1.6, 0.34, 1.6).translate(0.2, 4.45, -0.1)), coreMaterial('flam', '#3a4422')],
      [canopy({ lobes: [[0.2, 4.55, -0.1, 2.6, 0.7, 3], [-1.6, 4.35, 0.8, 1.4, 0.55, 1], [1.7, 4.4, -0.9, 1.4, 0.55, 1]], cards: 38, size: 2.4, lift: 0.75, seed: 7 }), foliageMaterial('flam', 'flame'), true],
    ],
    palm: [
      [palmWood({ h: 7.9, bend: 0.55, seed: 3 }), woodMaterial('palm', 'palm', true), false, palmWood({ h: 7.9, bend: 0.55, seed: 3, segs: 5, rings: 6 })],
      [crown({ y: 7.95, at: [0.55 * Math.cos(seeded(3)() * TAU), 0.55 * Math.sin(seeded(3)() * TAU)], fronds: 13, young: 3, length: [2.8, 3.6], width: 1.45, seed: 3 }), foliageMaterial('palm', 'frond'), true],
      [crown({ y: 7.7, at: [0.55 * Math.cos(seeded(3)() * TAU), 0.55 * Math.sin(seeded(3)() * TAU)], fronds: 4, young: 0, length: [2.2, 2.6], width: 1.1, rise: [-20, -5], droop: [40, 60], seed: 9 }), foliageMaterial('palm', 'tired')],
    ],
    royal: [
      [royalWood({ h: 13, seed: 4 }), woodMaterial('royal', 'royal', true), false, royalWood({ h: 13, seed: 4, segs: 6, rings: 7 })],
      [crown({ y: 14.6, at: [0.25 * Math.cos(seeded(4)() * TAU), 0.25 * Math.sin(seeded(4)() * TAU)], fronds: 15, young: 3, length: [3.6, 4.5], width: 1.7, rise: [18, 58], droop: [70, 110], seed: 4 }), foliageMaterial('royal', 'frond'), true],
    ],
  });
}

/**
 * Plants the city's trees: `sets` maps a kind ('tree', 'palm', 'flam', 'royal') to [x, z, scale, turn] records. One instanced mesh per part
 * of each kind; crowns get a slightly different shade of green each. Registers every tree for knocks and falling leaves.
 */
export function plantTrees(scene, sets) {
  const P = partsOfCity(), rand = seeded(1959), tint = new THREE.Color(), TILE = 240;
  for (const [kind, list] of Object.entries(sets)) {
    if (!list.length || !P[kind]) continue;
    // one set of meshes per 240 m tile, so the camera skips the trees behind it (an instanced mesh is drawn whole or not at all)
    const tiles = new Map();
    for (const e of list) { const k = `${Math.floor(e[0] / TILE)},${Math.floor(e[1] / TILE)}`; (tiles.get(k) || tiles.set(k, []).get(k)).push(e); }
    for (const group of tiles.values()) {
      const mx = group.map(([x, z, s = 1, ry = 0]) => matrix(x, 0, z, s, ry)), tints = group.map(() => [0.86 + rand() * 0.2, 0.9 + rand() * 0.16, 0.82 + rand() * 0.18]);
      const lod = { trees: group.map(([x, z], i) => ({ x, z, mx: mx[i], near: true })), pairs: [], cx: 0, cz: 0, r: 0 };
      for (const [geo, mat, tinted, lite] of P[kind]) {
        const m = treePart(geo, mat, mx, { receive: !tinted }); if (!m) continue;
        if (tinted) tints.forEach((c, i) => m.setColorAt(i, tint.setRGB(...c)));
        m.name = `tree:${kind}`; scene.add(m);
        if (lite) { // the same trees in the lighter wood, drawn for those past LOD_NEAR (none to start with: see treeLOD)
          const f = treePart(lite, mat, mx, { receive: !tinted }); f.boundingSphere = m.boundingSphere; f.count = 0; f.visible = false;
          f.name = `tree:${kind}:far`; scene.add(f); lod.pairs.push([m, f]);
        }
      }
      if (lod.pairs.length) {
        for (const t of lod.trees) { lod.cx += t.x / group.length; lod.cz += t.z / group.length; }
        for (const t of lod.trees) lod.r = Math.max(lod.r, Math.hypot(t.x - lod.cx, t.z - lod.cz));
        LOD_TILES.push(lod);
      }
    }
    for (const [x, z, s = 1] of list) registerTree(x, z, kind, s);
  }
}

/** The parts of the countryside's trees at a level of detail (0 near, 1 far): [geometry, material, tinted?]. Made once each. */
const sceneryCache = new Map();
export function sceneryParts(kind, lod) {
  const key = `${kind}|${lod}`;
  if (sceneryCache.has(key)) return sceneryCache.get(key);
  let parts;
  // (lighter than the city's: a forest has thousands of them; the wood is a few sides, the core a plain twenty-sided ball)
  if (kind === 'tree') parts = lod === 0
    ? [[wood({ h: 3.0, r0: 0.26, r1: 0.14, limbs: 3, crownY: 4.4, reach: 1.4, segs: 5, rings: 4, limbSegs: 4, limbRings: 3, leader: false, seed: 23 }), woodMaterial('tree', 'bark')],
      [core(new THREE.IcosahedronGeometry(1.05, 0).scale(1.1, 0.85, 1.1).translate(0, 4.6, 0)), coreMaterial('tree', '#2d4a26'), true],
      [canopy({ lobes: [[0, 4.8, 0, 1.9, 1.4, 2], [-0.9, 4.3, 0.7, 1.3, 1.0, 1], [1.0, 4.4, -0.6, 1.3, 1.0, 1]], cards: 24, size: 2.8, seed: 29 }), foliageMaterial('tree', 'leaves'), true]]
    : [[new THREE.CylinderGeometry(0.16, 0.3, 3.4, 5).translate(0, 1.7, 0), woodMaterial('tree', 'bark')],
      [core(new THREE.IcosahedronGeometry(2.1, 1).scale(1, 0.9, 1).translate(0, 4.7, 0)), coreMaterial('tree', '#3f6a33'), true]];
  else if (kind === 'palm') parts = lod === 0
    ? [[palmWood({ h: 9.2, r0: 0.24, r1: 0.16, bend: 0.8, coconuts: 3, segs: 6, rings: 7, seed: 31 }), woodMaterial('palm', 'palm', true)],
      [crown({ y: 9.25, at: [0.8 * Math.cos(seeded(31)() * TAU), 0.8 * Math.sin(seeded(31)() * TAU)], fronds: 11, young: 2, length: [2.9, 3.6], width: 1.4, seed: 33 }), foliageMaterial('palm', 'frond'), true]]
    : [[new THREE.CylinderGeometry(0.17, 0.27, 9.4, 5).translate(0, 4.7, 0), woodMaterial('palm', 'palm')],
      [crown({ y: 9.3, fronds: 7, young: 0, length: [2.9, 3.4], width: 1.5, seed: 35 }), foliageMaterial('palm', 'frond'), true]];
  else parts = lod === 0 // bush
    ? [[core(new THREE.IcosahedronGeometry(0.8, 0).scale(1.1, 0.75, 1.1).translate(0, 0.85, 0)), coreMaterial('bush', '#24402a'), true],
      [canopy({ lobes: [[0, 1.0, 0, 1.2, 0.8, 2], [0.6, 0.8, 0.5, 0.8, 0.6, 1]], cards: 10, size: 1.7, lift: 0.4, seed: 41 }), foliageMaterial('bush', 'bush'), true]]
    : [[core(new THREE.IcosahedronGeometry(1.4, 1).scale(1.1, 0.7, 1.1).translate(0, 0.9, 0)), coreMaterial('bush', '#2f5a3a'), true]];
  sceneryCache.set(key, parts);
  return parts;
}

// ---------------------------------------------------------------- knocks and falling leaves
const REG = new Map(), RC = 24; // registered trees in 24 m cells: { x, z, kind, s }
const rkey = (cx, cz) => cx * 65536 + cz;
/** Makes a tree known to the knocks and the falling leaves. */
export function registerTree(x, z, kind, s = 1) {
  const k = rkey(Math.floor(x / RC), Math.floor(z / RC)); let l = REG.get(k); if (!l) REG.set(k, (l = []));
  l.push({ x, z, kind, s });
}
function treeAt(x, z) {
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const l = REG.get(rkey(Math.floor(x / RC) + dx, Math.floor(z / RC) + dz)); if (!l) continue;
    for (const t of l) if (Math.abs(t.x - x) < 0.45 && Math.abs(t.z - z) < 0.45) return t;
  }
  return null;
}

const springs = Array.from({ length: HITS }, () => ({ on: false, x: 0, z: 0, dx: 0, dz: 0, vx: 0, vz: 0, w: 3, zeta: 0.1, max: 1 }));
/**
 * A knock on the tree standing at (x, z) (a car, a blast): pushed towards (ix, iz) by a blow of `speed` m/s. The tree swings on its
 * damped spring and leaves come down. Returns false when no tree stands there.
 */
export function hitTree(x, z, ix, iz, speed) {
  const t = treeAt(x, z); if (!t || speed < 0.8) return false;
  const K = KINDS[t.kind], sp = K.spring;
  let s = springs.find((q) => q.on && Math.abs(q.x - t.x) < 0.3 && Math.abs(q.z - t.z) < 0.3) || springs.find((q) => !q.on);
  if (!s) s = springs.reduce((a, b) => (Math.hypot(a.dx, a.dz, a.vx / a.w, a.vz / a.w) < Math.hypot(b.dx, b.dz, b.vx / b.w, b.vz / b.w) ? a : b));
  if (!s.on || s.x !== t.x || s.z !== t.z) Object.assign(s, { dx: 0, dz: 0, vx: 0, vz: 0 });
  Object.assign(s, { on: true, x: t.x, z: t.z, w: sp.w, zeta: sp.zeta, max: sp.max * t.s });
  const l = Math.hypot(ix, iz) || 1, v = Math.min(speed * sp.give, sp.max * sp.w * 1.3) * t.s;
  s.vx += (ix / l) * v; s.vz += (iz / l) * v;
  if (K.fall && leaves) leaves.burst(t, Math.min(46, 6 + speed * 2.6));
  return true;
}
/** Shakes every tree within `r` metres of (x, z) away from it (an explosion). */
export function blastTrees(x, z, r, speed) {
  const n = Math.ceil(r / RC);
  for (let dx = -n; dx <= n; dx++) for (let dz = -n; dz <= n; dz++) {
    const l = REG.get(rkey(Math.floor(x / RC) + dx, Math.floor(z / RC) + dz)); if (!l) continue;
    for (const t of l) { const d = Math.hypot(t.x - x, t.z - z); if (d < r) hitTree(t.x, t.z, t.x - x, t.z - z, speed * (1 - d / r)); }
  }
}

let leafK = 1;
/** The particle density setting: how often a leaf lets go (1: as always). */
export function setLeafDensity(k) { leafK = k; }

/** Falling leaves: a pool of small alpha-tested quads that fall rocking and drifting in the wind, land, and fade away. */
class Leaves {
  constructor(scene) {
    this.max = 360; this.p = []; this.free = [];
    const geo = new THREE.PlaneGeometry(0.11, 0.11);
    const mat = new THREE.MeshStandardMaterial({ map: foliageTexture('leaf'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75 });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.max);
    this.petals = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.06, 0.05), new THREE.MeshStandardMaterial({ map: foliageTexture('petal'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }), this.max);
    for (const m of [this.mesh, this.petals]) {
      m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.count = 0; m.name = 'falling leaves';
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, C.set('#ffffff')); scene.add(m);
    }
    this.spawnT = 0;
  }
  /** A leaf (or petal) from the crown of tree `t`. */
  spawn(t, burst = false) {
    if (this.p.length >= this.max * 2) return;
    const K = KINDS[t.kind], petal = K.fall === 'petal', a = Math.random() * TAU, r = Math.sqrt(Math.random()) * K.crown * 0.8 * t.s;
    const y = (t.kind === 'bush' ? 0.9 + Math.random() * 0.6 : 3.8 + Math.random() * 1.4) * t.s;
    const col = petal ? C.set(['#d2361f', '#e5562a', '#f07a2c', '#c22a1c'][(Math.random() * 4) | 0])
      : C.set(Math.random() < 0.55 ? ['#6f8a34', '#5d7a2e', '#87953a'][(Math.random() * 3) | 0] : ['#b8a040', '#a8803a', '#8a6a34', '#c0a050'][(Math.random() * 4) | 0]);
    this.p.push({
      x: t.x + Math.cos(a) * r, y, z: t.z + Math.sin(a) * r, vx: burst ? (Math.random() - 0.5) * 2.4 : 0, vy: burst ? Math.random() * 1.5 : 0, vz: burst ? (Math.random() - 0.5) * 2.4 : 0,
      ph: Math.random() * TAU, rock: 2.2 + Math.random() * 1.6, spin: (Math.random() - 0.5) * 2, yaw: Math.random() * TAU, sz: 0.8 + Math.random() * 0.5,
      landed: -1, life: 0, petal, r: col.r, g: col.g, b: col.b,
    });
  }
  burst(t, n) { for (let i = 0; i < n; i++) this.spawn(t, true); }
  update(dt, cam) {
    const w = WIND.value, drift = 0.4 + 1.6 * w.x;
    // a leaf now and then from the broadleaf trees round the camera, more in a strong wind
    this.spawnT -= dt * (0.8 + 3.5 * Math.max(0, w.x - 0.2)) * leafK;
    while (this.spawnT < 0) {
      this.spawnT += 1;
      const cx = Math.floor((cam.position.x + (Math.random() - 0.5) * 70) / RC), cz = Math.floor((cam.position.z + (Math.random() - 0.5) * 70) / RC);
      const l = REG.get(rkey(cx, cz)); if (!l) continue;
      const t = l[(Math.random() * l.length) | 0]; if (KINDS[t.kind].fall) this.spawn(t);
    }
    let nl = 0, np = 0;
    const E = new THREE.Euler(), cut = this.p.length > this.max ? this.p.length - this.max : 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const q = this.p[i]; q.life += dt;
      if (q.landed < 0) {
        // falling: drag pulls it to a slow sink and to the wind's drift; it swings side to side like a pendulum as it goes
        const sway = Math.sin(q.life * q.rock + q.ph), k = Math.min(1, dt * 2.5);
        q.vx += (w.z * drift + Math.cos(q.yaw) * sway * 0.9 - q.vx) * k; q.vz += (w.w * drift + Math.sin(q.yaw) * sway * 0.9 - q.vz) * k;
        q.vy += (-(q.petal ? 0.6 : 0.85) - 0.25 * Math.abs(sway) - q.vy) * Math.min(1, dt * 1.6);
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.yaw += q.spin * dt;
        const gy = surface.y(q.x, q.z) + 0.012;
        if (q.y <= gy) { q.y = gy; q.landed = q.life; }
        E.set(sway * 0.9, q.yaw, Math.cos(q.life * q.rock * 0.7 + q.ph) * 0.5, 'YXZ');
      } else E.set(-Math.PI / 2, q.yaw, 0, 'YXZ');
      const fade = q.landed < 0 ? 1 : Math.max(0, 1 - (q.life - q.landed - 7) / 2);
      if (fade <= 0 || q.life > 40 || i < cut || Math.abs(q.x - cam.position.x) > 120 || Math.abs(q.z - cam.position.z) > 120) { this.p.splice(i, 1); continue; }
      const m = q.petal ? this.petals : this.mesh, j = q.petal ? np++ : nl++;
      if (j >= this.max) continue;
      m.setMatrixAt(j, M.compose(V.set(q.x, q.y, q.z), Q.setFromEuler(E), S3.setScalar(q.sz * fade)));
      m.setColorAt(j, C.setRGB(q.r, q.g, q.b));
    }
    this.mesh.count = Math.min(nl, this.max); this.petals.count = Math.min(np, this.max);
    for (const m of [this.mesh, this.petals]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}
let leaves = null;
/** Starts the falling leaves (once, with the city). */
export function startLeaves(scene) { if (!leaves) leaves = new Leaves(scene); return leaves; }

/** Once a frame: the knocked trees' springs and the falling leaves. */
export function updateTrees(dt, cam) {
  const h = Math.min(dt, 0.05) / 2;
  springs.forEach((s, i) => {
    if (!s.on) return;
    for (let k = 0; k < 2; k++) { // semi-implicit Euler, two half steps: steady at any frame rate
      s.vx += (-s.w * s.w * s.dx - 2 * s.zeta * s.w * s.vx) * h; s.vz += (-s.w * s.w * s.dz - 2 * s.zeta * s.w * s.vz) * h;
      s.dx += s.vx * h; s.dz += s.vz * h;
    }
    const L = Math.hypot(s.dx, s.dz); if (L > s.max) { s.dx *= s.max / L; s.dz *= s.max / L; s.vx *= 0.5; s.vz *= 0.5; }
    if (L < 0.002 && Math.hypot(s.vx, s.vz) < 0.006) { s.on = false; TREE_HIT.value[i].set(1e5, 1e5, 0, 0); return; }
    TREE_HIT.value[i].set(s.x, s.z, s.dx, s.dz);
  });
  if (leaves && cam) leaves.update(dt, cam);
  if (cam) treeLOD(dt, cam);
}

// ---------------------------------------------------------------- the city trees' wood in two levels of detail
// Past LOD_NEAR metres a trunk is a few pixels wide: its wood is drawn with fewer sides and rings (the same trunk and limbs, from the same
// seed; leaves, cores and everything else unchanged), well under half the triangles, in the picture and in the shadows. Each tile keeps
// both meshes and splits its trees between them, re-sorted a few times a second; a tree near the line keeps its side for a few metres.
let LOD_NEAR = 75; // metres (the tree detail setting changes it: setTreeLod)
const LOD_STICK = 4, LOD_TILES = [];
let lodWait = 0;
function treeLOD(dt, cam) {
  if ((lodWait -= dt) > 0) return;
  lodWait = 0.15;
  const px = cam.position.x, pz = cam.position.z;
  for (const T of LOD_TILES) {
    if (T.allFar && Math.hypot(T.cx - px, T.cz - pz) - T.r > LOD_NEAR + LOD_STICK) continue; // nothing in this tile is near, and it is drawn so already
    let changed = T.allFar === undefined; // (the first time: everything starts in the full meshes)
    for (const t of T.trees) {
      const near = Math.hypot(t.x - px, t.z - pz) < LOD_NEAR + (t.near ? LOD_STICK : 0);
      if (near !== t.near) { t.near = near; changed = true; }
    }
    if (!changed) continue;
    let n = 0, f = 0;
    for (const t of T.trees) {
      for (const [near, far] of T.pairs) { if (t.near) near.setMatrixAt(n, t.mx); else far.setMatrixAt(f, t.mx); }
      if (t.near) n++; else f++;
    }
    for (const [near, far] of T.pairs) {
      near.count = n; far.count = f; near.visible = n > 0; far.visible = f > 0;
      near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
    }
    T.allFar = n === 0;
  }
}

/** The tree detail distance setting: how far from the camera trees keep their full wood (75 m as the game was made; closer is fewer triangles). */
export function setTreeLod(metres) { LOD_NEAR = metres; lodWait = 0; }
