// The parks of Havana, as they stood in 1970: the Plaza Central round its monument, the Parque de Vedado with its glorieta, the Parque de la Víbora
// with its fountain, its domino tables and its playground, and the Parque Central round José Martí. Their pieces are modelled in Blender
// (tools/buildings/parkkit.py, exportpark.py: assets/buildings/park*.irb and parkmodels.js); this lays them out, from the ground up:
//   - gradeParks: the ground inside a park smoothed to an even slope, level where something stands on it, untouched at its edges;
//   - planPark: the walks (from the pavements in), what stands where, and what is planted (nmworld.js plants it with the island's trees);
//   - buildParks: the walks draped over the ground in the island's setts, and everything else of a park merged into a few meshes.
// Drawn as the buildings are (herobuildings.js): three levels of detail by distance, nothing out of view or behind a wall (viewcull.js), nothing past
// the load radius, no map of their own. A part of a park in view is one draw a material (some eight),
// whatever stands in it, and one more in each shadow map.
// Everything can be walked: no walk has a step in it, every park is open on several sides, and the glorieta's and the monuments' steps are ground.
import * as THREE from 'three';
import { NIGHT } from './city.js';
import { fetchIRB, heroMaps } from './herobuildings.js';
import { PARK_MATS, PARK_PIECES } from './parkmodels.js';
import { foliageTexture } from './foliage.js';
import { sidewalkMaterial, paveLook, paveCloth } from './sidewalks.js';
import { Grid } from './world.js';
import { loadRadius } from './streaming.js';
import { BIG, SHADOW } from './shadows.js';
import { LAND_Y } from './nmroads.js';
import { view } from './viewcull.js';

const LAMP = 0.32;                  // a park lamp's light, against a street lamp's: they stand low and close together
const LIFT = 0.12;                  // a walk's top above the ground (as the Capitolio's paving)
const DIST = [32, 95];              // metres from a park's nearest edge: where the far and the box level take over (the buildings': 38 and 100, from their middle)
const CELL = 52;                    // a park longer than this is cut into parts, each with its own level of detail
const TAU = Math.PI * 2, PIECE = new Map(PARK_PIECES.map((p, i) => [p.name, { ...p, i }]));
const WATER = PARK_MATS.indexOf('water'), PLAIN = PARK_MATS.indexOf('plain');
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

let KIT = null;
/** Loads the kit's three levels (once). Without them the parks stay the lawns they were. */
export function loadParks() {
  return (loadParks.p ||= Promise.all(['', '_far', '_box'].map((s) => fetchIRB(`assets/buildings/park${s}.irb`)))
    .then((lv) => (KIT = lv.map((g) => {
      const by = PARK_PIECES.map(() => []);
      for (const q of g.groups) by[q.materialIndex >> 4].push({ start: q.start, count: q.count, mat: q.materialIndex & 15 });
      return { g, by };
    }))).catch((e) => { console.warn('parks: kit not loaded,', e); return null; }));
}

// ---------------------------------------------------------------- the ground
/** Smooths the ground (the heights `H`, before anything is drawn on them) inside each plan's park; its outermost metres stay as they were. */
export function gradeParks(H, cols, rows, S, X0, Z0, plans) {
  for (const { s, flats } of plans) {
    const R = Math.hypot(s.hw, s.hd) + 4, i0 = Math.max(1, Math.floor((s.cx - R - X0) / S)), i1 = Math.min(cols - 2, Math.ceil((s.cx + R - X0) / S));
    const j0 = Math.max(1, Math.floor((s.cz - R - Z0) / S)), j1 = Math.min(rows - 2, Math.ceil((s.cz + R - Z0) / S)), w = i1 - i0 + 1, d = j1 - j0 + 1;
    let A = new Float32Array(w * d); for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) A[j * w + i] = H[(j + j0) * cols + i + i0];
    for (let pass = 0; pass < 14; pass++) {      // (a soft blur, some 8 m wide)
      const B = A.slice();
      for (let j = 1; j < d - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; B[k] = (A[k] * 2 + A[k - 1] + A[k + 1] + A[k - w] + A[k + w]) / 6; }
      A = B;
    }
    const at = (x, z) => { const fx = (x - X0) / S - i0, fz = (z - Z0) / S - j0, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * w + i; return (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + w] * (1 - tx) + A[k + w + 1] * tx) * tz; };
    const level = flats.map(([u, v, r]) => { const [x, z] = s.toW(u, v); return { u, v, r, h: at(x, z) }; });
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const [u, v] = s.toL(X0 + (i + i0) * S, Z0 + (j + j0) * S), edge = Math.min(s.hw - Math.abs(u), s.hd - Math.abs(v)); if (edge <= 0.5) continue;
      let h = A[j * w + i];
      for (const f of level) h += (f.h - h) * (1 - smooth((Math.hypot(u - f.u, v - f.v) - f.r - 1.6) / 6));   // (1.6: a sample's spacing, so what stands there is level to its edge)
      const k = (j + j0) * cols + i + i0; H[k] += (h - H[k]) * smooth((edge - 0.5) / 5);
    }
  }
}

// ---------------------------------------------------------------- the plan
/** Collects a park's layout in its own frame: u along its width, v towards its front (the street), a turn of 0 facing the front. */
class Plan {
  constructor(s, wayOut) {
    const c = Math.cos(s.a), n = Math.sin(s.a);
    this.s = { ...s, toW: (u, v) => [s.cx + u * c + v * n, s.cz - u * n + v * c], toL: (x, z) => { const dx = x - s.cx, dz = z - s.cz; return [dx * c - dz * n, dx * n + dz * c]; } };
    this.wayOut = wayOut; this.items = []; this.walks = []; this.plants = []; this.flats = []; this.sand = []; this.taken = []; this.ways = 0;
  }
  // -- the paving
  strip(u0, v0, u1, v1, w) { const L = Math.hypot(u1 - u0, v1 - v0), t = [(u1 - u0) / L, (v1 - v0) / L]; this.walks.push({ u0, v0, L, w, t, has: (u, v, m) => { const a = (u - u0) * t[0] + (v - v0) * t[1], b = (u - u0) * t[1] - (v - v0) * t[0]; return a > -m && a < L + m && Math.abs(b) < w / 2 + m; } }); }
  disc(u0, v0, r, r0 = 0) { this.walks.push({ u0, v0, r, r0, has: (u, v, m) => { const d = Math.hypot(u - u0, v - v0); return d < r + m && d > r0 - m; } }); }
  /** A walk from (u, v) straight out to the park's edge, and on to the pavement if there is one within reach. */
  way(u0, v0, du, dv, w) {
    const { hw, hd, toW } = this.s, l = Math.hypot(du, dv); du /= l; dv /= l;
    const L = Math.min(du ? (Math.sign(du) * hw - u0) / du : Infinity, dv ? (Math.sign(dv) * hd - v0) / dv : Infinity);
    const out = this.wayOut((d) => toW(u0 + du * (L + d), v0 + dv * (L + d))); if (out) this.ways++;
    this.strip(u0, v0, u0 + du * (L + out), v0 + dv * (L + out), w);
    return L;
  }
  loop(u, v, w) { for (const e of [-1, 1]) { this.strip(-u - w / 2, e * v, u + w / 2, e * v, w); this.strip(e * u, -v - w / 2, e * u, v + w / 2, w); } }
  onWalk(u, v, m = 0, but = null) { return this.walks.some((q) => q !== but && q.has(u, v, m)); }
  // -- what stands in it
  put(name, u, v, a = 0, o = {}) { this.items.push({ name, u, v, a, k: 1, y: LAND_Y, ...o });   // (y: over the ground's height; on a walk: LIFT)
    if (!o.drape) this.taken.push([u, v, o.r ?? 1.1]); return this; }
  free(u, v, r) { return Math.abs(u) < this.s.hw - 0.4 && Math.abs(v) < this.s.hd - 0.4 && !this.taken.some((t) => Math.hypot(u - t[0], v - t[1]) < t[2] + r) && !this.sand.some((q) => u > q[0] - r && u < q[2] + r && v > q[1] - r && v < q[3] + r); }
  /** Pieces `len` long end to end along a line of points, draped over the ground; none on a walk or on what stands there already. */
  row(name, pts, len, { gap = 0.35, clear = 0 } = {}) {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / len)), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (let j = 0; j < n; j++) {
        const q = (j + 0.5) * (L / n), u = a[0] + t[0] * q, v = a[1] + t[1] * q, h = L / n / 2;
        if ([-h, 0, h].some((e) => this.onWalk(u + t[0] * e, v + t[1] * e, gap)) || !this.free(u, v, clear)) continue;
        this.put(name, u, v, Math.atan2(-t[1], t[0]), { k: L / n / len, drape: true });
      }
    }
  }
  arc(u, v, r, t0, t1, n) { return Array.from({ length: n + 1 }, (_, i) => { const t = t0 + ((t1 - t0) * i) / n; return [u + Math.cos(t) * r, v + Math.sin(t) * r]; }); }
  /** A bed of flowers, nu by nv squares of 1.5 m, a kerb round it. */
  bed(name, u, v, nu, nv, a = 0) {
    const c = Math.cos(a), n = Math.sin(a), P = (x, y) => [u + x * c + y * n, v - x * n + y * c], hx = nu * 0.75, hy = nv * 0.75;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) this.put(name, ...P(-hx + 0.75 + i * 1.5, -hy + 0.75 + j * 1.5), a + ((i * 7 + j * 3) % 4) * (Math.PI / 2), { drape: true });
    const e = 0.06, R = [P(-hx - e, -hy - e), P(hx + e, -hy - e), P(hx + e, hy + e), P(-hx - e, hy + e)];
    this.row('kerb', [...R, R[0]], 1, { gap: -9 });
    this.taken.push([u, v, Math.hypot(hx, hy)]);
  }
  plant(kind, u, v, sc) { if (!this.onWalk(u, v, 0.5) && this.free(u, v, 0.4)) { this.plants.push([kind, ...this.s.toW(u, v), sc]); this.taken.push([u, v, 0.5]); } }
  /** The kerbs along both sides of every walk, wherever it borders the lawn. Last: when all the walks are known. */
  edges() {
    const { hw, hd } = this.s;
    for (const q of this.walks) {
      const lines = q.t ? [-1, 1].map((e) => [[q.u0 + e * q.t[1] * (q.w / 2 + 0.05), q.v0 - e * q.t[0] * (q.w / 2 + 0.05)], [q.u0 + q.t[0] * q.L + e * q.t[1] * (q.w / 2 + 0.05), q.v0 + q.t[1] * q.L - e * q.t[0] * (q.w / 2 + 0.05)]])
        : [this.arc(q.u0, q.v0, q.r + 0.05, 0, TAU, Math.round(TAU * q.r))];
      for (const pts of lines) for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L));
        for (let j = 0; j < n; j++) {
          // the longest stretch of this piece that borders no other walk: a kerb ends where a walk crosses it
          let from = 0, len = 0, run = 0; for (let e = 0; e <= 10; e++) { const f = (j + e / 10) / n; if (this.onWalk(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, -0.02, q)) run = 0; else if (++run > len) { len = run; from = e - run + 1; } }
          if (len < 3) continue;
          const part = (len - 1) / 10, t = (j + from / 10 + part / 2) / n, u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t;
          if (Math.abs(u) > hw + 0.6 || Math.abs(v) > hd + 0.6) continue;        // (outside the park the walk lies flush in the verge)
          this.items.push({ name: 'kerb', u, v, a: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), k: (L / n) * part, y: 0, drape: true });
        }
      }
    }
  }
}

const face = (du, dv) => Math.atan2(du, dv);          // the turn that faces (du, dv)
/** Benches (or anything) in a ring, facing its middle. */
const ringOf = (P, name, r, angles, out = false, o = {}) => { for (const t of angles) P.put(name, Math.cos(t) * r, Math.sin(t) * r, out ? face(Math.cos(t), Math.sin(t)) : face(-Math.cos(t), -Math.sin(t)), o); };
const quarters = (off) => [1, 3, 5, 7].flatMap((k) => off.map((o) => (k * Math.PI) / 4 + o));
/** The low wall along the front, a gate pier either side of the way in and at its ends; beyond them the front is open. */
function frontWall(P, v, from, to) {
  for (const e of [-1, 1]) { P.put('pier', e * from, v, 0, { r: 0.4 }); P.row('wall', [[e * (from + 0.28), v], [e * (to - 0.28), v]], 2, { gap: 0.1 }); P.put('pier', e * to, v, 0, { r: 0.4 }); }
}

const LAYOUTS = {
  /** Vedado: the glorieta in the middle, a walk round the lawns, big trees. */
  'PARQUE DE VEDADO'(P) {
    P.flats.push([0, 0, 8.4]); P.disc(0, 0, 8.4); P.loop(17, 13, 2);
    P.way(0, 7.5, 0, 1, 3.6); P.way(0, -7.5, 0, -1, 2.4); P.way(7.5, 0, 1, 0, 2.4); P.way(-7.5, 0, -1, 0, 2.4);
    P.put('glorieta', 0, 0, 0, { r: 5.5, y: LIFT });
    ringOf(P, 'bench', 7.75, quarters([-0.2, 0.2]), false, { y: LIFT });
    ringOf(P, 'lamp', 8.95, quarters([0]), true, { r: 0.4 });
    ringOf(P, 'urn', 8.95, [0.24, -0.24, Math.PI - 0.24, Math.PI + 0.24, Math.PI / 2 - 0.29, Math.PI / 2 + 0.29], true, { r: 0.5 });
    for (const e of [-1, 1]) { P.put('lamp', e * 2.5, 14.6, 0, { r: 0.4 }); P.put('lamp', e * 15.4, -11.4, Math.PI / 4, { r: 0.4 }); P.put('bench', e * 9, 14.55, Math.PI); P.put('bench', e * 9, -14.55, 0); P.put('bin', e * 11, 14.5, 0, { r: 0.4 }); }
    P.put('hoarding', 16.4, 15.1, 0, { r: 2.6 });
    frontWall(P, 15.55, 2.4, 13);
    for (const eu of [-1, 1]) for (const ev of [-1, 1]) {
      P.bed(eu * ev > 0 ? 'flowersRed' : 'flowersMix', eu * 12.4, ev * 5, 2, 2);
      P.plant('tree', eu * 10.4, ev * 9.3, 1.35); P.plant('tree', eu * 14.2, ev * 8.6, 1.15); P.plant('palm', eu * 4.2, ev * 10.6, 1.1); P.plant('palm', eu * 19, ev * 14.6, 1.05); P.plant('palm', eu * 19, ev * 5.5, 1.1);
    }
    for (const e of [-1, 1]) { P.row('hedge', [[-15.4, e * 11.5], [15.4, e * 11.5]], 1.5); P.row('hedge', [[e * 15.5, -11], [e * 15.5, 11]], 1.5); }
  },
  /** La Víbora: the neighbourhood's park: the fountain, Martí's bust, dominoes under the trees, swings. */
  'PARQUE DE LA VÍBORA'(P) {
    P.flats.push([0, 0, 6.8]); P.disc(0, 0, 6.8); P.loop(17, 13, 2);
    P.way(0, 6, 0, 1, 3.6); P.strip(0, -6, 0, -13, 2.6); P.way(6, 0, 1, 0, 2.4); P.way(-6, 0, -1, 0, 2.4);
    P.put('fountain', 0, 0, 0, { r: 4.4, y: LIFT - 0.05 });
    ringOf(P, 'benchStone', 6.15, quarters([-0.22, 0.22]), false, { y: LIFT }); ringOf(P, 'lamp', 7.35, quarters([0]), true, { r: 0.4 });
    P.put('bust', 0, -14.9, 0, { r: 1.2 }); P.put('urn', -1.9, -14.8, 0, { r: 0.5 }); P.put('urn', 1.9, -14.8, 0, { r: 0.5 });
    // the domino corner: its own bit of paving, off the walk to the bust
    P.strip(1, -7.6, 13.6, -7.6, 1.8); P.strip(6.6, -7.6, 14.4, -7.6, 5.4);
    P.put('domino', 8.6, -7.6, 0, { r: 1.3, y: LIFT }); P.put('domino', 12.2, -7.4, 0.35, { r: 1.3, y: LIFT }); P.put('bench', 10.4, -4.35, Math.PI); P.put('lamp', 14.9, -10.7, 0, { r: 0.4 });
    // the playground: raked sand
    P.sand.push([-15.2, 2.2, -7.4, 11.2]); P.put('swings', -11.6, 9.3, 0, { r: 0 }); P.put('slide', -9, 5.6, 0, { r: 0 }); P.put('seesaw', -13.1, 4.9, 0.12, { r: 0 }); P.put('bench', -11.3, 14.55, Math.PI); P.put('bin', -13.2, 14.5, 0, { r: 0.4 });
    for (const e of [-1, 1]) { P.put('lamp', e * 2.5, 14.6, 0, { r: 0.4 }); P.put('bin', e * 5.4, 14.5, 0, { r: 0.4 }); }
    P.put('bench', 8.4, 14.55, Math.PI); P.put('bench', 15.4, 5, face(1, 0)); P.put('bench', -15.4, -6, face(-1, 0));
    frontWall(P, 15.55, 2.4, 13);
    P.bed('flowersRed', 10.8, 6.6, 3, 2); P.bed('flowersMix', -10.6, -6.6, 3, 2);
    for (const [u, v, k] of [[6.6, -11.2, 1.25], [14.9, -4, 1.3], [10.4, -11.3, 1.3], [6, 10.4, 1.2], [13.8, 10.2, 1.3], [-6, -10.4, 1.3], [-14.2, -9.6, 1.35], [-14.6, -2.6, 1.1]]) P.plant('tree', u, v, k);
    for (const eu of [-1, 1]) for (const ev of [-1, 1]) { P.plant('palm', eu * 19, ev * 14.6, 1.05); P.plant('palm', eu * 19, ev * 6, 1.1); }
    P.row('hedge', [[-15.4, -11.5], [15.4, -11.5]], 1.5); P.row('hedge', [[2.6, 11.5], [15.4, 11.5]], 1.5); P.row('hedge', [[-15.5, -11], [-15.5, -1.8]], 1.5); P.row('hedge', [[15.5, -11], [15.5, 11]], 1.5);
  },
  /** The Plaza Central: the obelisk on its steps, a wide round of paving, four walks and four paths, the coffee stand. */
  'PLAZA CENTRAL'(P) {
    P.flats.push([0, 0, 14], [9.4, 18, 2.4]); P.disc(0, 0, 13.6, 7.4); P.loop(21, 21, 2.2);
    const d = Math.SQRT1_2;
    for (const [u, v] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) P.way(u * 13, v * 13, u, v, 5);
    for (const u of [-1, 1]) for (const v of [-1, 1]) P.strip(u * 13 * d, v * 13 * d, u * 21, v * 21, 2.6);
    P.put('obelisk', 0, 0, 0, { r: 8.2, y: 0.02 });
    ringOf(P, 'benchStone', 12.7, [1, 3, 5, 7, 9, 11, 13, 15].map((k) => (k * Math.PI) / 8), false, { y: LIFT });
    ringOf(P, 'lamp', 14.2, [1, 3, 5, 7, 9, 11, 13, 15].map((k) => (k * Math.PI) / 8), true, { r: 0.4 });
    P.strip(2, 18, 11.4, 18, 3.6); P.put('kiosk', 9.4, 18, face(-1, 0), { r: 2.4, y: LIFT - 0.1 });
    P.put('hoarding', -15, 22.9, 0, { r: 2.6 });
    for (const eu of [-1, 1]) for (const ev of [-1, 1]) {
      P.put('urn', eu * 3, ev * 14.6, 0, { r: 0.5 }); P.put('urn', eu * 14.6, ev * 3, 0, { r: 0.5 });
      P.put('lamp', eu * 3.1, ev * 22.9, 0, { r: 0.4 }); P.put('lamp', eu * 22.9, ev * 3.1, Math.PI / 2, { r: 0.4 });
      if (!(eu > 0 && ev > 0)) P.put('bench', eu * 3.2, ev * 18.3, face(-eu, 0)); P.put('bench', eu * 18.3, ev * 3.2, face(0, -ev));
      P.put('bin', eu * 16.4, ev * 3, 0, { r: 0.4 });
      if (!(eu > 0 && ev > 0)) P.bed('flowersRed', eu * 8.2, ev * 16.4, 2, 2); P.bed('flowersMix', eu * 16.4, ev * 8.2, 2, 2);
      P.plant('palm', eu * 5.4, ev * 14.1, 1.15); P.plant('palm', eu * 14.1, ev * 5.4, 1.15); P.plant('palm', eu * 22.8, ev * 22.8, 1.1); P.plant('palm', eu * 22.9, ev * 12, 1.1); P.plant('palm', eu * 12, ev * 22.9, 1.1);
      P.plant('tree', eu * 12.6, ev * 18, 1.25); P.plant('tree', eu * 18, ev * 12.6, 1.25);
    }
    for (const e of [-1, 1]) { P.row('hedge', [[-19.4, e * 19.4], [19.4, e * 19.4]], 1.5); P.row('hedge', [[e * 19.4, -18.8], [e * 19.4, 18.8]], 1.5); }
  },
  /** The Parque Central: Martí, looking west to the Prado and the Capitolio, eight walks, a small fountain on each diagonal, royal palms along them. */
  'PARQUE CENTRAL'(P) {
    const { hw, hd } = P.s, d = 23, D = d * Math.SQRT1_2;
    P.flats.push([0, 0, 14]); P.disc(0, 0, 14); P.loop(hw - 4.4, hd - 4.4, 2.4);
    P.put('marti', 0, 0, face(-1, 0), { r: 4.4, y: LIFT - 0.08 });
    for (const [t0, t1] of [0, 1, 2, 3].map((k) => [k * Math.PI / 2 + 0.42, (k + 1) * Math.PI / 2 - 0.42])) for (let j = 0; j < 5; j++) { const t = t0 + ((t1 - t0) * (j + 0.5)) / 5; P.put(j % 2 ? 'flowersRed' : 'flowersMix', Math.cos(t) * 7.2, Math.sin(t) * 7.2, -t, { r: 1, y: LIFT }); }
    ringOf(P, 'benchStone', 13.2, [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ((k + 0.5) * Math.PI) / 4), false, { y: LIFT });
    for (let k = 0; k < 8; k++) {
      const t = (k * Math.PI) / 4, u = Math.cos(t), v = Math.sin(t), diag = k % 2, w = diag ? 3.6 : 5;
      const L = diag ? Math.min((hw - 4.4) / Math.abs(u), (hd - 4.4) / Math.abs(v)) : 13 + P.way(u * 13, v * 13, u, v, w);
      if (diag) P.strip(u * 13, v * 13, u * L, v * L, w);
      if (diag) { const x = Math.sign(u) * D, z = Math.sign(v) * D; P.flats.push([x, z, 4.4]); P.disc(x, z, 4.4); P.put('fountainSmall', x, z, 0, { r: 2.4, y: LIFT - 0.05 }); }
    }
    for (let k = 0; k < 8; k++) {       // (all the walks are known: what lines them)
      const t = (k * Math.PI) / 4, u = Math.cos(t), v = Math.sin(t), diag = k % 2, w = diag ? 3.6 : 5, L = Math.min(Math.abs(u) > 0.01 ? (hw - 4) / Math.abs(u) : Infinity, Math.abs(v) > 0.01 ? (hd - 4) / Math.abs(v) : Infinity);
      const beside = (r, e, off) => [u * r - v * e * (w / 2 + off), v * r + u * e * (w / 2 + off)];
      for (const e of [-1, 1]) {
        P.put('lamp', ...beside(diag ? 16.5 : 15.6, e, 0.6), t + Math.PI / 2, { r: 0.4 });
        for (let r = diag ? 30.5 : 19.5; r < L - 3; r += 9) { const q = beside(r, e, 0.65); if (!P.onWalk(...q, 0.3)) P.put('bench', ...q, face(v * e, -u * e)); }
        for (let r = diag ? 34.5 : 24; r < L - 1; r += 18) { const q = beside(r, -e, 0.6); if (!P.onWalk(...q, 0.2)) P.put('lamp', ...q, t + Math.PI / 2, { r: 0.4 }); }
        for (let r = 17; r < L; r += 9) P.plant('palm', ...beside(r, e, 1.9), 1.15);
        P.put('bin', ...beside(diag ? 31.9 : 21, e, 0.6), t, { r: 0.4 });
      }
    }
    for (const eu of [-1, 1]) for (const ev of [-1, 1]) {
      P.bed('flowersRed', eu * 8.6, ev * 25, 3, 2); P.bed('flowersMix', eu * 25, ev * 8.2, 3, 2);
      for (const [u, v, k] of [[10, 36, 1.5], [11, 42, 1.3], [22, 30.5, 1.4], [28.5, 40, 1.4], [30, 14, 1.4], [18.5, 36.5, 1.3]]) P.plant('tree', eu * u, ev * v, k);
      P.put('urn', eu * 3.4, ev * (hd - 1.6), 0, { r: 0.5 }); P.put('urn', eu * (hw - 1.6), ev * 3.4, 0, { r: 0.5 });
    }
    for (const e of [-1, 1]) { P.row('hedge', [[-hw + 6.3, e * (hd - 6.3)], [hw - 6.3, e * (hd - 6.3)]], 1.5); P.row('hedge', [[e * (hw - 6.3), -hd + 7], [e * (hw - 6.3), hd - 7]], 1.5); }
  },
};

/**
 * Plans the parks (sites with a name of LAYOUTS). `wayOut(at)`: how far on from a park's edge a walk must go to reach a pavement (0: none near),
 * `at(d)` the world point d metres out. Returns [{ s, items, walks, plants, flats, sand }], or none if the kit is not there.
 */
export function planParks(sites, wayOut) {
  if (!KIT) return [];
  return sites.filter((s) => LAYOUTS[s.name]).map((s) => { const P = new Plan(s, wayOut); LAYOUTS[s.name](P); P.edges(); return P; });
}

// ---------------------------------------------------------------- the materials
const TIME = { value: 0 }, SHADOW_ONLY = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false });
let mats = null;
function materials() {
  if (mats) return mats;
  const T = heroMaps('policia'), std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  // (a map's own mean and tint taken out: the vertex colours are the colours seen, as on the buildings)
  const mapped = (t, hue, o) => std({ map: t.diff, normalMap: t.nor, color: new THREE.Color(...hue.map((h) => h / t.mean)), ...o });
  const sign = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.75 });
  const water = std({ transparent: true, depthWrite: false, roughness: 0.07, metalness: 0.1, side: THREE.DoubleSide, forceSinglePass: true });
  water.onBeforeCompile = (sh) => {     // still water ripples; a falling curtain is drawn in threads running down
    sh.uniforms.uParkT = TIME;
    sh.vertexShader = 'varying vec3 vPw; varying vec2 vPuv; varying float vPup;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPw = position; vPuv = uv; vPup = abs( normal.y );');
    sh.fragmentShader = `uniform float uParkT; varying vec3 vPw; varying vec2 vPuv; varying float vPup;
      float pkH( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
      float pkN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( pkH( i ), pkH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( pkH( i + vec2( 0.0, 1.0 ) ), pkH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
      ` + sh.fragmentShader
      .replace('#include <map_fragment>', `float pkFall = 1.0 - smoothstep( 0.75, 0.9, vPup );
        if ( pkFall > 0.5 ) { float s = pkN( vec2( vPuv.x * 5.0, vPuv.y * 1.6 + uParkT * 3.2 ) ) * pkN( vec2( vPuv.x * 13.0, vPuv.y * 4.0 + uParkT * 5.5 ) ); diffuseColor.a = smoothstep( 0.1, 0.55, s ) * 0.62; }`)
      .replace('#include <normal_fragment_maps>', `if ( pkFall < 0.5 ) { vec2 q = vPw.xz * 7.0; float t = uParkT * 1.7;
        vec2 g = vec2( pkN( q + vec2( t, 0.0 ) ) - pkN( q + vec2( 0.6 + t, 0.0 ) ), pkN( q.yx - vec2( t, 3.0 ) ) - pkN( q.yx + vec2( 0.6 - t, -3.0 ) ) );
        normal = normalize( normal + ( viewMatrix * vec4( g.x, 0.0, g.y, 0.0 ) ).xyz * 0.35 ); }`);
  };
  water.customProgramCacheKey = () => 'park water';
  const by = {
    stone: mapped(T.dressed, [0.871, 0.971, 1.217], { roughness: 0.86 }), paint: mapped(T.paint, [1, 1, 1], { roughness: 0.5, metalness: 0.25 }), timber: mapped(T.door, [0.72, 1.05, 1.6], { roughness: 0.78 }),
    plaster: mapped(T.inner, [1, 1, 1], { roughness: 0.9 }), leaf: std({ map: foliageTexture('core'), color: new THREE.Color(3.2, 3.2, 3.2), roughness: 0.85 }), plain: std({ roughness: 0.62, side: THREE.DoubleSide, forceSinglePass: true }),
    globe: std({ roughness: 0.25, emissive: '#ffd9a0', emissiveIntensity: 0 }), water, sign,
  };
  return (mats = PARK_MATS.map((n) => by[n]));
}

/** The painted boards, one map: above the hoarding of the great harvest of 1970, below the coffee stand's name. */
function signTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  g.fillStyle = '#e9dfc4'; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#b3261e'; g.fillRect(0, 0, 1024, 372); g.fillStyle = '#e8a628'; g.beginPath(); g.arc(196, 372, 150, Math.PI, 0); g.fill();
  g.strokeStyle = '#e8a628'; g.lineWidth = 10; for (let i = 0; i <= 12; i++) { const t = Math.PI + (i / 12) * Math.PI; g.beginPath(); g.moveTo(196 + Math.cos(t) * 168, 372 + Math.sin(t) * 168); g.lineTo(196 + Math.cos(t) * 232, 372 + Math.sin(t) * 232); g.stroke(); }
  for (let i = 0; i < 9; i++) {           // the cane, cut-paper flat as the posters of the day
    const x = 60 + i * 34, h = 210 + ((i * 53) % 90); g.fillStyle = i % 2 ? '#1f4a35' : '#2f6a45'; g.fillRect(x, 372 - h, 13, h);
    g.fillStyle = '#b3261e'; for (let y = 372 - h + 26; y < 372; y += 34) g.fillRect(x, y, 13, 3);
    g.fillStyle = i % 2 ? '#1f4a35' : '#2f6a45'; for (const e of [-1, 1]) { g.beginPath(); g.moveTo(x + 6, 372 - h + 12); g.quadraticCurveTo(x + 6 + e * 34, 372 - h - 46, x + 6 + e * 62, 372 - h + 18); g.quadraticCurveTo(x + 6 + e * 30, 372 - h - 14, x + 6, 372 - h + 12); g.fill(); }
  }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f4ead0';
  g.font = '700 76px Oswald, Impact, sans-serif'; g.fillText('LOS DIEZ', 712, 82); g.font = '700 112px Oswald, Impact, sans-serif'; g.fillText('MILLONES', 712, 184); g.font = '700 128px Oswald, Impact, sans-serif'; g.fillText('¡VAN!', 712, 302);
  g.fillStyle = '#1e1c1a'; g.font = '700 58px Oswald, Impact, sans-serif'; g.fillText('1970 · AÑO DE LOS DIEZ MILLONES', 512, 444);
  g.fillStyle = '#1d5a58'; g.fillRect(0, 614, 1024, 154); g.strokeStyle = '#efe3c6'; g.lineWidth = 7; g.strokeRect(12, 626, 1000, 130);
  g.fillStyle = '#efe3c6'; g.font = '700 82px Oswald, Impact, sans-serif'; g.fillText('CAFÉ  ·  REFRESCOS', 512, 695);
  let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;      // sun-bleached, rain-streaked, chipped
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '240,232,210' : '40,30,22'},${0.03 + R() * 0.05})`; g.fillRect(R() * 1024, R() * 768, 2 + R() * 9, 30 + R() * 160); }
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(120,104,84,${0.25 + R() * 0.4})`; g.fillRect(R() * 1024, R() * 768, 1 + R() * 4, 1 + R() * 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------------------------------------------------------------- the meshes
/** A bucket of triangles in one material. */
class Bucket {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; this.I = []; }
  get n() { return this.P.length / 3; }
}

/** The kit's piece of one item, at a level, into the buckets by material. */
function addItem(out, level, it, s, hAt) {
  const { g, by } = KIT[level], pos = g.attributes.position.array, nor = g.attributes.normal.array, uv = g.attributes.uv.array, col = g.attributes.color.array, idx = g.index.array;
  const t = s.a + it.a, c = Math.cos(t), n = Math.sin(t), [X, Z] = s.toW(it.u, it.v), y0 = hAt(X, Z) + it.y;
  for (const q of by[PIECE.get(it.name).i]) {
    const b = (out[q.mat] ||= new Bucket()), seen = new Map();
    for (let i = q.start; i < q.start + q.count; i++) {
      const k = idx[i]; let j = seen.get(k);
      if (j === undefined) {
        const px = pos[k * 3] * it.k, pz = pos[k * 3 + 2], x = X + px * c + pz * n, z = Z - px * n + pz * c, nx = nor[k * 3], nz = nor[k * 3 + 2];
        j = b.n; seen.set(k, j);
        b.P.push(x, (it.drape ? hAt(x, z) + it.y : y0) + pos[k * 3 + 1], z); b.N.push(nx * c + nz * n, nor[k * 3 + 1], -nx * n + nz * c); b.U.push(uv[k * 2], uv[k * 2 + 1]);
        b.C.push(col[k * 4], col[k * 4 + 1], col[k * 4 + 2], col[k * 4 + 3]);
      }
      b.I.push(j);
    }
  }
}

/** The raked sand of a playground, a sheet over the ground. */
function addSand(out, [u0, v0, u1, v1], s, hAt) {
  const b = (out[PLAIN] ||= new Bucket()), nu = Math.ceil((u1 - u0) / 1.2), nv = Math.ceil((v1 - v0) / 1.2), at = b.n;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const [x, z] = s.toW(u0 + ((u1 - u0) * i) / nu, v0 + ((v1 - v0) * j) / nv), k = 0.52 + 0.2 * Math.abs(Math.sin(i * 12.9 + j * 78.2));
    b.P.push(x, hAt(x, z) + LAND_Y + 0.05, z); b.N.push(0, 1, 0); b.U.push(0, 0); b.C.push(112 * k, 88 * k, 56 * k, 255);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = at + j * (nu + 1) + i, d = a + nu + 1; b.I.push(a, d, a + 1, a + 1, d, d + 1); }
}

/** One geometry of all the buckets named, a group for each; null if there is nothing in them. */
function toMesh(out, keep) {
  const list = Object.entries(out).filter(([m]) => keep(+m)); if (!list.length) return null;
  const nv = list.reduce((k, [, b]) => k + b.n, 0), ni = list.reduce((k, [, b]) => k + b.I.length, 0), g = new THREE.BufferGeometry(), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4); let v = 0, i = 0;
  for (const [m, b] of list) { P.set(b.P, v * 3); N.set(b.N, v * 3); U.set(b.U, v * 2); C.set(b.C, v * 4); for (let k = 0; k < b.I.length; k++) I[i + k] = b.I[k] + v; g.addGroup(i, b.I.length, +m); v += b.n; i += b.I.length; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true));
  g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** The walks of a park in the island's setts, draped over the ground: a net fine enough to lie on it. */
function pave(P, hAt) {
  const { s } = P, look = paveLook(s.cx, s.cz, s.a, 'plaza'), quads = [], pt = (u, v) => { const [x, z] = s.toW(u, v); return [x, hAt(x, z) + LIFT, z]; };
  for (const q of P.walks) {
    if (q.t) {
      const n = Math.ceil(q.L / 1.1), m = Math.max(2, Math.ceil(q.w / 1.3)), at = (i, j) => { const a = (q.L * i) / n, b = q.w * (j / m - 0.5); return pt(q.u0 + q.t[0] * a + q.t[1] * b, q.v0 + q.t[1] * a - q.t[0] * b); };
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quads.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
    } else {
      const n = Math.max(24, Math.ceil(q.r * 5)), m = Math.ceil((q.r - q.r0) / 1.6), at = (i, j) => { const t = (i / n) * TAU, r = q.r0 + ((q.r - q.r0) * j) / m; return pt(q.u0 + Math.cos(t) * r, q.v0 + Math.sin(t) * r); };
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quads.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
    }
  }
  return paveCloth(quads, look, s.cx, s.cz);
}

/**
 * Builds the planned parks into `scene` and the collision `grid`. Returns { floor(x, z): the height of a step or a floor there, or null; lift(x, z): how far a
 * walk lies over the ground there, or null; lawn(x, z): is it a park's grass; bulbs (as nmworld.js's street lamps); update(camera, dt) }.
 */
export function buildParks(scene, grid, hAt, plans) {
  const root = new THREE.Group(); root.name = 'parks'; scene.add(root);
  const floors = new Grid(8), bulbs = [], parts = [];
  for (const P of plans) {
    const { s } = P;
    // ---- what stops you, what you stand on, the lamps
    for (const it of P.items) {
      const p = PIECE.get(it.name), t = s.a + it.a, [X, Z] = s.toW(it.u, it.v), y = hAt(X, Z) + it.y, c = Math.cos(t), n = Math.sin(t);
      const at = (x, by) => [X + x * it.k * c - by * n, Z - x * it.k * n - by * c];        // (Blender's y runs back: game z = -y)
      for (const [x, by, hx, hy, a, h] of p.solids) { const [cx, cz] = at(x, by); grid.add({ cx, cz, hx: hx * it.k, hz: hy, a: t + a, h: y + h, small: h < 5 }); }
      for (const [x, by, hx, hy, a, h] of [...p.pads].sort((e, f) => f[5] - e[5])) { const [cx, cz] = at(x, by); floors.add({ cx, cz, hx, hz: hy, a: t + a, y: y + h }); }
      for (const [x, by, h] of p.bulbs) { const [bx, bz] = at(x, by); bulbs.push([bx, bz, y + h, y, LAMP]); }
    }
    // ---- the walks
    const walk = new THREE.Mesh(pave(P, hAt), sidewalkMaterial()); walk.receiveShadow = true; walk.name = 'park walks';
    // ---- everything else, in one to four parts, each in three levels
    const nu = Math.max(1, Math.ceil((2 * s.hw) / CELL)), nv = Math.max(1, Math.ceil((2 * s.hd) / CELL)), cells = Array.from({ length: nu * nv }, () => []);
    const cellOf = (u, v) => Math.min(nv - 1, Math.max(0, Math.floor(((v + s.hd) / (2 * s.hd)) * nv))) * nu + Math.min(nu - 1, Math.max(0, Math.floor(((u + s.hw) / (2 * s.hw)) * nu)));
    for (const it of P.items) cells[cellOf(it.u, it.v)].push(it);
    const part = (levels, box) => { const b = box.getBoundingSphere(new THREE.Sphere()); parts.push({ levels, box, x: b.center.x, y: b.center.y, z: b.center.z, r: b.radius, h: box.max.y - box.min.y, at: -1 }); };
    root.add(walk); part([[walk], [walk], [walk]], walk.geometry.boundingBox || (walk.geometry.computeBoundingBox(), walk.geometry.boundingBox));
    cells.forEach((items, ci) => {
      if (!items.length) return;
      let box = null;
      const levels = [0, 1, 2].map((L) => {
        const out = {}; for (const it of items) addItem(out, L, it, s, hAt);
        for (const q of P.sand) if (cellOf((q[0] + q[2]) / 2, (q[1] + q[3]) / 2) === ci) addSand(out, q, s, hAt);
        const solid = toMesh(out, (m) => m !== WATER), wet = toMesh(out, (m) => m === WATER), list = [];
        if (solid) { const m = new THREE.Mesh(solid, materials()); m.receiveShadow = true; list.push(m); }
        if (wet) { const m = new THREE.Mesh(wet, materials()); m.receiveShadow = true; m.renderOrder = 2; list.push(m); }
        for (const m of list) { m.name = `park ${['near', 'far', 'box'][L]}`; m.visible = false; root.add(m); }
        box ||= solid.boundingBox.clone(); return list;
      });
      // the shadows: only the shadow maps draw them (layer SHADOW, which the camera does not see; BIG for the far cascades), each level's from the next
      // coarser one, all of it in one draw
      const shade = [1, 2].map((L) => {
        const src = levels[L][0].geometry, g = new THREE.BufferGeometry(); g.setAttribute('position', src.attributes.position); g.setIndex(src.index); g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox;
        const m = new THREE.Mesh(g, SHADOW_ONLY); m.castShadow = true; m.receiveShadow = false; m.layers.set(SHADOW); m.layers.enable(BIG); m.name = 'park shadow'; m.visible = false; root.add(m); return m;
      });
      levels[0].push(shade[0]); levels[1].push(shade[1]); levels[2].push(shade[1]);
      part(levels, box);
    });
  }
  const at = (x, z) => { for (const P of plans) { const { s } = P, [u, v] = s.toL(x, z); if (Math.abs(u) < s.hw + 16 && Math.abs(v) < s.hd + 16) return [P, u, v]; } return null; };
  // the lawns' bitmap: half a metre a square, 1 where the grass grows (not on a walk, in a bed, under what stands there)
  for (const P of plans) {
    const { s } = P, W = Math.ceil(s.hw * 4), D = Math.ceil(s.hd * 4), B = (P.grass = new Uint8Array(W * D)); P.gw = W;
    for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) { const u = (i + 0.5) / 2 - s.hw, v = (j + 0.5) / 2 - s.hd; B[j * W + i] = !P.onWalk(u, v, 0.3) && P.free(u, v, 0) ? 1 : 0; }
    for (const it of P.items) if (it.name === 'hedge') B[Math.floor((it.v + s.hd) * 2) * W + Math.floor((it.u + s.hw) * 2)] = 0;
  }
  const walkAt = (x, z) => { const q = at(x, z); return !!q && q[0].onWalk(q[1], q[2], 0); };
  console.info('parks:', plans.map((P) => `${P.s.name} ${P.items.length} pieces, ${P.ways} ways in`).join(' · '));
  return {
    root, bulbs, parts, walkAt,
    floor: (x, z) => floors.pointIn(x, z)?.y ?? null,
    lift: (x, z) => (walkAt(x, z) ? LIFT : null),
    lawn: (x, z) => { const q = at(x, z); if (!q) return false; const [P, u, v] = q, { hw, hd } = P.s; return Math.abs(u) < hw && Math.abs(v) < hd && P.grass[Math.floor((v + hd) * 2) * P.gw + Math.floor((u + hw) * 2)] === 1; },
    update(cam, dt) {
      TIME.value = (TIME.value + dt) % 3600;
      mats[PARK_MATS.indexOf('globe')].emissiveIntensity = 2.4 * NIGHT.value;
      const p = cam.position, R = loadRadius();
      for (const q of parts) {
        const d = Math.hypot(Math.max(q.box.min.x - p.x, 0, p.x - q.box.max.x), Math.max(q.box.min.z - p.z, 0, p.z - q.box.max.z), Math.max(0, p.y - q.box.max.y));
        // (a level is kept a little past where it was taken up: no flicker between two at the line)
        const near = DIST[0] * (q.at === 0 ? 1.08 : 1), far = DIST[1] * (q.at >= 0 && q.at < 2 ? 1.08 : 1);
        const level = R && d > R ? -1 : !view.caster(q.x, q.y, q.z, q.r, q.h) ? -1 : d < near ? 0 : d < far ? 1 : 2;
        if (level === q.at) continue;
        if (q.at >= 0) for (const m of q.levels[q.at]) m.visible = false;
        if (level >= 0) for (const m of q.levels[level]) m.visible = true;
        q.at = level;
      }
    },
  };
}
