// Over, onto and up things. Before Calvin leaves the ground what is ahead of him is measured: how high it is, how deep, whether there is head room over it, and where he would come down. Only then is
// it decided what he does, so nothing carries him through a wall:
//   jump    nothing in the way (or something he cannot get over): a jump, higher if the key is held, with the speed he has
//   vault   up to 1.25 m high and no deeper than 1.1 m, with room to land behind it: a hand on it and over. Running at a low wall he does that by himself
//   mount   as high, but deep (a crate, a bonnet): hands down, a foot up, and he stands on it
//   climb   up to 2.35 m: he jumps for the edge, pulls himself up and gets a knee over it; if it is a mere wall he goes down the other side
// The hands are laid on the thing itself (IK), the body goes through key poses in between. What he can stand on (boxes of the collision grid, cars) is found by `support`.
import * as THREE from 'three';
import { ground } from './ground.js';
import { circleContacts } from './world.js';
import { topOf } from './physics/carshapes.js';
import { metalAt } from './physics/cartops.js';
import { newFrame, copyFrame, mixFrame } from './clips.js';
import { reachHand, reachFoot } from './humans.js';

export const STEP = 0.34, LOW = 1.25, HIGH = 2.35, G = 13;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, D = Math.PI / 180, near = [], tmp = [];

// ---- what is there
/** How high (world) the highest thing at (x, z) is that one could stand on or walk into, up to `most`; `over`: how low the lowest thing overhead hangs. `m`: how far round the point it counts. */
export function topAt(g, x, z, most, m = 0.02, out = {}) {
  const gy = ground.y(x, z); out.y = gy; out.over = Infinity; out.car = null; out.box = null;
  g.grid.query(x - m, z - m, x + m, z + m, near);
  for (const b of near) {
    if (b.prop && (b.prop.gone || b.prop.kind === 'bin')) continue; const dx = x - b.cx, dz = z - b.cz, lx = Math.abs(dx * b.c - dz * b.s), lz = Math.abs(dx * b.s + dz * b.c); if (lx > b.hx + m || lz > b.hz + m) continue; if (b.air) { out.over = Math.min(out.over, b.y0 ?? b.h); continue; }
    const h = b.h === undefined || b.h - gy < 0.05 ? gy + 9 : b.h; if (h > out.y && h <= most) { out.y = h; out.box = b; out.car = null; } else if (h > most) out.wall = true;
  }
  for (const c of g.cars || []) { if (c.gone || c.spec.bike || Math.abs(c.x - x) > 7 || Math.abs(c.z - z) > 7) continue; const s = Math.sin(c.heading), k = Math.cos(c.heading), dx = x - c.x, dz = z - c.z, f = dx * s + dz * k, l = dx * k - dz * s; if (Math.abs(f) > c.spec.len / 2 - 0.05 + m || Math.abs(l) > c.spec.wid / 2 - 0.05 + m) continue; const h = (c.group?.position.y ?? gy) + (c.overturned ? 1.35 : topOf(c, f)); if (h > out.y && h <= most) { out.y = h; out.car = c; out.box = null; } }
  return out;
}

const T0 = {}, T1 = {};
/** What lies ahead of (x, y, z) along (dx, dz): null, or { s0 (how far to it), H (how high above his feet), depth, land (can he come down behind it, and how far below), head, car }. */
export function probe(g, x, y, z, dx, dz, reach) {
  const rows = [-0.24, 0, 0.24]; let s0 = Infinity, face = [0, 0, 0], car = null, box = null;
  rows.forEach((w, i) => { face[i] = Infinity; for (let s = 0.1; s <= reach + 0.45; s += 0.06) { topAt(g, x + dx * s + dz * w, z + dz * s - dx * w, 1e9, 0.0, T0); if (T0.y - y > STEP) { face[i] = s; if (s < s0) { s0 = s; car = T0.car; box = T0.box; } break; } } });
  if (s0 > reach) return null; const slant = face.every(Number.isFinite) ? Math.abs(face[0] - face[2]) / 0.48 : Infinity;
  let H = 0, s1 = s0, over = Infinity, low = Infinity; for (let s = s0; s < s0 + 2.2; s += 0.08) { let h = 0; for (const w of rows) { topAt(g, x + dx * s + dz * w, z + dz * s - dx * w, 1e9, 0, T0); h = Math.max(h, T0.y - y); over = Math.min(over, T0.over - y); } if (s < s0 + 0.35) H = Math.max(H, h); else if (h > H + STEP) { low = Math.min(low, s - s0); break; } if (h < H - 0.45) break; s1 = s; }   // (low: where something higher stands on it)
  const e = s1 + 0.55, lx = x + dx * e, lz = z + dz * e; topAt(g, lx, lz, 1e9, 0.3, T1); const drop = T1.y - y, clear = drop < H - 0.45 && drop > -3.2 && !ground.blocked(lx, lz) && !circleContacts(g.grid, lx, lz, 0.3, tmp).some((c) => (c.box.h ?? 9) - y > drop + STEP);
  return { s0, s1, H, depth: s1 - s0 + 0.06, low, slant, land: clear ? { s: e, drop } : null, head: over - H, car, box };
}
/** What he can do about it. */
export function choose(o) {
  if (!o || o.car && o.car.speed > 1) return 'jump'; if (o.H > HIGH || o.slant > 1.1) return 'jump';
  if (o.H <= LOW && o.depth <= 1.1 && o.land && o.head > 0.95) return 'vault'; const room = o.head > 1.75 && o.low > 0.6 && !(o.box && o.box.hx * o.box.hz < 0.05);
  if (o.H <= LOW) return room && o.depth > 0.45 ? 'mount' : 'jump'; if (o.depth >= 0.4 && room) return 'climb'; return o.land && o.head > 1 ? 'over' : 'jump';
}

// ---- the poses: degrees about x (forward: thighs and arms negative, knees positive, the back positive), y, z; and where the hips are (above and ahead of his feet)
const NAMES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'LeftShoulder', 'LeftUpperArm', 'LeftForearm', 'LeftHand', 'RightShoulder', 'RightUpperArm', 'RightForearm', 'RightHand', 'LeftThigh', 'LeftShin', 'LeftFoot', 'LeftToeBase', 'RightThigh', 'RightShin', 'RightFoot', 'RightToeBase'];
const E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), V = new THREE.Vector3(), W = new THREE.Vector3(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion();
let order = null;
function pose(b, hy = 0.96, hz = 0) { const f = newFrame(); f.f.fill(0.35); f.k = 1; for (let i = 0; i < 21; i++) { const a = b[order[i]] || [0, 0, 0]; Q.setFromEuler(E.set(a[0] * D, (a[1] || 0) * D, (a[2] || 0) * D)).toArray(f.q, i * 4); } f.hips[0] = 0; f.hips[1] = hy; f.hips[2] = hz; return f; }
const KEYS = {}; // each: [when (0..1), pose]
function build() {
  const leg = (l, ll, r, rr, lf = 0, rf = 0) => ({ LeftThigh: [l, 0, 3], LeftShin: [ll], LeftFoot: [lf], RightThigh: [r, 0, -3], RightShin: [rr], RightFoot: [rf] }), arm = (l, ll, r, rr, out = 12) => ({ LeftUpperArm: [l, 0, out], LeftForearm: [ll], RightUpperArm: [r, 0, -out], RightForearm: [rr], LeftHand: [18], RightHand: [18] }), back = (h, s, c, n = 0, tw = 0, side = 0) => ({ Hips: [h, tw, side], Spine: [s, -tw * 0.3], Chest: [c, -tw * 0.4], Neck: [-(h + s + c) * 0.25 + n], Head: [-(h + s + c) * 0.3 + n] });
  const P = (hy, hz, ...a) => pose(Object.assign({}, ...a), hy, hz);
  KEYS.vault = [ // his right hand goes down on it, the legs are drawn up and pass on the left, the left foot reaches for the ground
    [0.16, P(0.9, 0.05, back(14, 8, 8), leg(-62, 78, 18, 35, 10, 25), arm(35, -60, -55, -20))], [0.36, P(1.0, 0.04, back(24, 12, 8, 0, -14, 10), leg(-98, 88, -48, 104, 15, 25), arm(20, -55, -18, -8, 26))],
    [0.56, P(1.02, 0.0, back(20, 12, 8, 0, -12, 12), leg(-88, 62, -104, 112, 10, 25), arm(-20, -50, 26, -6, 30))], [0.78, P(1.0, -0.03, back(10, 8, 6), leg(-38, 22, -78, 86, 8, 15), arm(-32, -55, 30, -40, 20))], [1, P(0.93, 0, back(12, 8, 6), leg(-20, 26, 12, 40, -4, 20), arm(25, -60, -28, -60))]];
  KEYS.mount = [ // both hands, a spring, the left foot, and up (where his hips and his feet are: MOUNT)
    [0.16, P(0.9, 0.0, back(15, 8, 6), leg(-20, 26, 4, 14), arm(-28, -88, -28, -88, 16))], [0.34, P(0.9, 0.0, back(28, 12, 8), leg(-20, 40, 0, 30), arm(-40, -20, -40, -20, 14))], [0.5, P(0.9, 0.0, back(36, 14, 8), leg(-90, 100, -10, 40), arm(-30, -14, -30, -14, 14))],
    [0.64, P(0.9, 0.0, back(34, 15, 8), leg(-80, 90, -10, 50), arm(-30, -20, -30, -20, 14))], [0.8, P(0.9, 0.0, back(22, 10, 6), leg(-50, 70, -40, 80), arm(-6, -40, -6, -40))], [0.92, P(0.93, 0.0, back(9, 5, 4), leg(-16, 24, -14, 24), arm(-4, -26, 2, -26, 8))], [1, P(0.95, 0, back(4, 3, 2), leg(-8, 12, -2, 8, -4, -4), arm(-4, -18, 4, -18, 6))]];
  KEYS.climb = [ // up for the edge, a pull with the feet against the wall, elbows over it, a knee, and up
    [0.08, P(0.74, -0.04, back(16, 10, 6, -10), leg(-46, 82, -46, 82, -28, -28), arm(20, -40, 20, -40))], [0.2, P(0.98, -0.06, back(-4, -4, -6, -16), leg(-18, 40, 6, 18, 25, 30), arm(-160, -12, -160, -12, 8))], [0.34, P(0.96, -0.08, back(4, 2, 0, -14), leg(-58, 84, -22, 52, 10, 18), arm(-150, -34, -150, -34, 12))],
    [0.52, P(0.98, -0.04, back(20, 12, 8, -8), leg(-30, 62, -72, 96, 15, 12), arm(-82, -78, -82, -78, 22))], [0.68, P(0.98, 0.0, back(42, 18, 10, -4), leg(-112, 118, -12, 34, 5, 30), arm(-34, -24, -34, -24, 18))], [0.82, P(0.56, 0.0, back(40, 18, 8), leg(-102, 116, -72, 118, -10, 20), arm(-50, -36, -50, -36, 16))], [0.92, P(0.78, 0, back(20, 10, 6), leg(-58, 76, -34, 66, -14, 0), arm(-12, -40, -12, -40))], [1, P(0.95, 0, back(4, 3, 2), leg(-8, 12, -2, 8, -4, -4), arm(-4, -18, 4, -18, 6))]];
  KEYS.over = [...KEYS.climb.slice(0, 5), [0.84, P(0.95, 0.0, back(34, 16, 8, 0, -16, 8), leg(-92, 80, -84, 108, 10, 20), arm(-10, -40, 14, -12, 24))], [1, P(0.98, 0, back(8, 6, 4), leg(-34, 34, -14, 40, 12, 18), arm(-34, -50, -20, -50, 22))]];
}
/** Where he is on his way: [when, ahead (0 where he started, 1 at the edge, 2 where he ends), feet above where he stood (0) or below the top (as a height under it)]. */
const lerpKeys = (keys, u, f) => { let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1]; return f(a, b, sm((u - a[0]) / (b[0] - a[0]))); };

/** Smoothly through all the points of a path: [when, ahead, up], from one to the next without stopping. */
function along(keys, u, out) {
  const n = keys.length; let i = 0; while (i < n - 2 && u > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((u - a[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
  for (const c of [1, 2]) {
    const m = (j) => { if (j <= 0 || j >= n - 1) return 0; const p = keys[j - 1], q = keys[j], r = keys[j + 1], d0 = (q[c] - p[c]) / (q[0] - p[0]), d1 = (r[c] - q[c]) / (r[0] - q[0]); return d0 * d1 <= 0 ? 0 : (2 * d0 * d1) / (d0 + d1); };   // (never past a key: a foot that is down stays down)
    out[c - 1] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * m(i) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * m(i + 1);
  }
  return out;
}
const HIP = 0.95, ANKLE = 0.11, O2 = [0, 0], MOUNT = { pitch: { L: [[0, 0, 0], [0.3, 12, 0], [0.44, 38, 0], [0.56, 8, 0], [0.64, 0, 0], [1, 0, 0]], R: [[0, 0, 0], [0.16, 14, 0], [0.34, 42, 0], [0.74, 48, 0], [0.84, 8, 0], [0.91, -6, 0], [0.95, 0, 0], [1, 0, 0]] } };
/**
 * Up on something with his hands on it, measured from its edge: [when, ahead of the edge, above its top]. He stops short of it, presses himself up on his arms, and only when his hips are
 * higher than the edge does the left foot come round it from outside and stand on top, then the right one: nothing goes through the side of a car. H: how high, s0: how far off, e: where he ends.
 */
function mountPaths(H, s0, e, top, sink) {
  const g = sink - H, near = -Math.min(s0, 0.42), st = HIP + g, low = (y) => Math.max(y, g + ANKLE), eL = e + 0.03, eR = e - 0.03, sole = (s, w) => Math.max(...[-0.06, 0, 0.06, 0.13].map((d) => Math.max(top(s + d, w - 0.04), top(s + d, w + 0.04)))) + 0.005, hL = sole(eL, 0.1), hR = sole(eR, -0.1), hE = top(e);
  return {
    hips: [[0, -s0, st], [0.16, near, st - 0.02], [0.34, near + 0.05, Math.max(st + 0.08, 0.22)], [0.5, near + 0.15, Math.max(st + 0.1, 0.43)], [0.64, near + 0.32, 0.53], [0.78, e - 0.3, 0.7], [0.9, e - 0.07, 0.88], [1, e, HIP + hE]],
    L: [[0, -s0, g + ANKLE], [0.08, (near - s0) / 2 + 0.02, g + ANKLE + 0.06], [0.16, near + 0.04, g + ANKLE], [0.28, near + 0.04, g + ANKLE + 0.03], [0.4, near - 0.02, low(-0.42)], [0.49, Math.min(near + 0.1, -0.27), low(-0.06)], [0.55, -0.14, 0.2], [0.6, eL * 0.55, 0.25], [0.66, eL, ANKLE + hL], [1, eL, ANKLE + hL]],
    R: [[0, -s0, g + ANKLE], [0.16, Math.max(-s0, near - 0.3), g + ANKLE + 0.03], [0.34, near - 0.18, low(-0.56)], [0.52, near - 0.12, low(-0.38)], [0.66, near - 0.04, low(-0.2)], [0.74, -0.3, 0.06], [0.8, -0.14, 0.25], [0.88, e * 0.55, 0.28], [0.95, eR, ANKLE + hR], [1, eR, ANKLE + hR]],
  };
}
const F2 = {};
/** The metal of car `c` at the world's (x, z), as it is drawn (cartops.js), with the car standing on a slope or not: how high in the world, or null where it has none. */
function metal(c, x, z) {
  const e = c.group.matrixWorld.elements; let h = 1, a = 0, l = 0;
  for (let n = 0; n < 2; n++) { const dx = x - e[12] - e[4] * h, dz = z - e[14] - e[6] * h; a = dx * e[0] + dz * e[2]; l = dx * e[8] + dz * e[10]; h = metalAt(c, a, l); if (!h) return null; }
  return e[13] + e[1] * a + e[5] * h + e[9] * l;
}
/** How high what is there really is (world), not higher than `most`: on a car its metal as it is drawn, which falls away towards the edges (cartops.js). */
function surfaceAt(g, x, z, most) {
  topAt(g, x, z, most, 0, F2); const c = F2.car; if (!c || c.overturned) return F2.y;
  return metal(c, x, z) ?? F2.y;
}
export class Traverse {
  constructor(g) { this.g = g; this.on = null; this.fy = 0; this.car = null; this.flat = () => this.fy;
    this.floor = (x, z) => { // (under the whole shoe: the metal is not level)
      let y = -Infinity; const c = this.car, h = g.player.heading, a = Math.sin(h), b = Math.cos(h);
      if (c) for (const f of [0, 0.06, -0.04]) y = Math.max(y, metal(c, x + a * f, z + b * f) ?? -Infinity);
      if (y === -Infinity) y = surfaceAt(g, x, z, this.fy + 0.2); return Math.abs(y - this.fy) > 0.22 ? this.fy : y + 0.01;
    }; this.frame = newFrame(); this.k = 0; this.stats = { vault: 0, mount: 0, climb: 0, over: 0 }; }
  /** What his feet are on, if that is not the ground: how high it is at (x, z). Null on the ground and in the air. */
  under(p) { const A = this.on; if (p.inCar || (A ? A.what === 'vault' || A.what === 'over' || A.t / A.len < 0.3 : p.air || p.y < 0.05)) return null; this.fy = ground.y(p.x, p.z) + p.y; if (A && A.t / A.len < 0.9) return this.flat; topAt(this.g, p.x, p.z, this.fy + 0.2, 0, F2); this.car = F2.car && !F2.car.overturned ? F2.car : null; return this.floor; }
  /** He wants over what is ahead along `dir` (`auto`: he only runs at it). True if he is on his way. */
  start(p, dir, auto) {
    const g = this.g, dx = Math.sin(dir), dz = Math.cos(dir), gy = ground.y(p.x, p.z), y = gy + p.y, v = Math.hypot(p.vx || 0, p.vz || 0), reach = auto ? 0.62 + v * 0.09 : 0.85 + v * 0.1, o = probe(g, p.x, y, p.z, dx, dz, reach), what = choose(o); this.saw = o; this.chose = what; if (what === 'jump' || (auto && (what !== 'vault' || o.car || o.box?.low || o.slant > 0.7 || o.H > 1.12 || o.land.drop < -1.2))) return false;
    if (!order) { order = p.human.list.slice(0, 21).map((b) => b.name); build(); void NAMES; }
    const far = what === 'vault' || what === 'over' ? o.land.s : Math.min(o.s0 + (what === 'mount' ? 0.46 : o.car ? 0.62 : 0.42), o.s0 + o.depth / 2 + 0.05), end = what === 'vault' ? y + o.land.drop : y + o.H, sp = what === 'vault' ? clamp(v, 2.9, 5.6) : 0, len = what === 'vault' ? clamp(far / sp, 0.46, 0.85) : what === 'mount' ? 0.7 + o.H * 0.24 : what === 'climb' ? 0.95 + o.H * 0.2 : 0.9 + o.H * 0.16;
    this.on = { what, t: 0, len, x: p.x, z: p.z, y, dx, dz, h0: p.heading, dir, s0: o.s0, far, top: y + o.H, end, H: o.H, depth: o.depth, v: what === 'vault' ? sp : v * 0.2, car: o.car }; const T = y + o.H, over = (s, w) => surfaceAt(g, p.x + dx * (o.s0 + s) + dz * w, p.z + dz * (o.s0 + s) - dx * w, T + 0.05) - T;
    if (what === 'mount') this.on.way = mountPaths(o.H, o.s0, far - o.s0, (s, w = 0) => Math.max(-0.25, Math.min(0.14, over(s, w))), g.player.human?.motion.lift || 0);
    if (what !== 'vault') this.on.grip = [1, -1].map((side) => { for (const w of [0.23, 0.16, 0.1]) for (let s = 0.07; s < 0.4; s += 0.04) { const h = over(s, side * w); if (h > -0.14 && h < 0.14) return [s + (s > 0.08 ? 0.05 : 0), Math.max(h, over(s + 0.05, side * w), over(s + 0.12, side * w) - 0.02, over(s - 0.04, side * (w + 0.01)) - 0.01, over(s - 0.09, side * (w + 0.03)) - 0.04), w]; } return [0.07, 0, 0.23]; });      // (where there is something to hold on to: the nose of a car is lower than its bonnet)
    this.stats[what]++; this.k = 0; p.busy = true; p.crouching = false; p.vy = 0; p.guard = false; return true;
  }
  /** Where his feet are, `u` of the way: [along, height]. */
  at(A, u) {
    if (A.what === 'vault') { const mid = clamp((A.s0 + A.depth / 2) / A.far, 0.3, 0.7), peak = Math.max(A.y + 0.32, A.top - 0.5), y = u < mid ? A.y + (peak - A.y) * Math.sin((u / mid) * Math.PI * 0.5) : peak + (A.end - peak) * (1 - Math.cos(((u - mid) / (1 - mid)) * Math.PI * 0.5)); return [A.far * u, y]; }
    if (A.way) return [A.s0 + along(A.way.hips, u, O2)[0], A.y + (A.top - A.y) * sm((u - 0.2) / 0.5)];      // (under his hips)
    const wall = Math.max(0, A.s0 - 0.36), T = A.top, up = A.what === 'climb' ? [[0, 0, A.y], [0.08, wall * 0.7, A.y], [0.2, wall, Math.max(A.y, T - 1.86)], [0.34, wall, Math.max(A.y, T - 1.78)], [0.52, wall + 0.04, T - 1.12], [0.68, wall + 0.2, T - 0.62], [0.82, A.far, T], [1, A.far, T]] : [[0, 0, A.y], [0.08, wall * 0.7, A.y], [0.2, wall, Math.max(A.y, T - 1.86)], [0.34, wall, Math.max(A.y, T - 1.78)], [0.52, wall + 0.04, T - 1.12], [0.68, wall + 0.22, T - 0.56], [0.84, A.s0 + A.depth / 2, T - 0.42], [1, A.far, T - 0.5]];
    return lerpKeys(up, u, (a, b, k) => [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
  }
  /** One frame of it: moves `p` (player.js). */
  step(p, dt) {
    const A = this.on; A.t += dt; const u = Math.min(1, A.t / A.len), [s, y] = this.at(A, u), x = A.x + A.dx * s, z = A.z + A.dz * s; if (A.car && A.car.speed > 1.5) return this.stop(p, true);
    let turn = A.dir - A.h0; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); p.heading = A.h0 + turn * sm(u / 0.2); p.x = x; p.z = z; p.y = Math.max(0, y - ground.y(x, z)); p.speed = 0; p.vx = p.vz = 0; this.k = Math.min(sm(u / 0.14), A.what === 'vault' ? sm((1 - u) / 0.16) * 0.999 + 0.001 : 1);
    const K = KEYS[A.what]; if (u <= K[0][0]) copyFrame(this.frame, K[0][1]); else lerpKeys(K, u, (a, b, k) => { copyFrame(this.frame, a[1]); mixFrame(this.frame, b[1], k); }); if (A.way) { this.frame.hips[1] = A.top + along(A.way.hips, u, O2)[1] - y; this.frame.hips[2] = 0; } if (u >= 1) this.stop(p, false);
  }
  stop(p, fell) { const A = this.on; this.on = null; p.busy = false; if (!A) return; const v = fell ? 0 : A.v; p.vx = A.dx * v; p.vz = A.dz * v; p.speed = v; p.vy = A.what === 'over' || fell ? -0.5 : 0; this.fade = 1; }
  /** His hands, on it. After the pose has been laid on the bones. */
  hands(human, p) {
    const A = this.on; if (!A) return; const u = A.t / A.len; if (A.way) this.feet(human, A, Math.min(1, u)); const one = A.what === 'vault', a = one ? [0.14, 0.3, 0.56, 0.72] : A.way ? [0.06, 0.2, 0.62, 0.76] : [0.1, 0.2, 0.74, 0.86], k = Math.min(sm((u - a[0]) / (a[1] - a[0])), sm((a[3] - u) / (a[3] - a[2]))) * (A.way ? sm((A.H - 0.55) / 0.2) : 1);      // (something low he just steps up on)
    if (k < 0.01) return;
    for (const side of one ? [-1] : [1, -1]) { const G2 = A.grip?.[side > 0 ? 0 : 1], s = A.s0 + (one ? Math.min(0.2, A.depth / 2) : G2[0]), w = side * (one ? 0.3 : G2[2]), x = A.x + A.dx * s + A.dz * w, z = A.z + A.dz * s - A.dx * w; V.set(x, A.top + (one ? 0.05 : G2[1] + 0.065) + (A.way ? 0.14 * (1 - sm((u - 0.16) / 0.18)) : 0), z);      // (down onto it from above, as his shoulders come up)
      reachHand(human, side, V, A.way ? W.set(side, 0.35 + Math.max(0, Math.min(1.2, (A.H - 0.6) * 2.4)) * (1 - 0.6 * sm((u - 0.3) / 0.2)), -0.5) : W.set(side * 0.7, -0.25, -0.6), k); } void p;
  }
  /** His feet on their paths (mountPaths), each shoe level when it is down and hanging when it is not. */
  feet(human, A, u) {
    const k = Math.min(sm(u / 0.14), sm((1 - u) / 0.05)); if (k < 0.01) return; const g = human.group, H = human.bones.Hips; H.updateWorldMatrix(true, false);
    H.position.y += (A.top + along(A.way.hips, u, O2)[1] - H.matrixWorld.elements[13]) * this.k * sm((1 - u) / 0.12) / (g.scale.y || 1); H.updateMatrixWorld(true);      // (his hips where the path has them, whatever the ground did to them)
    for (const [side, n] of [[1, 'L'], [-1, 'R']]) {
      const [s, y] = along(A.way[n], u, O2), l = A.s0 + s, w = side * 0.1; V.set(A.x + A.dx * l + A.dz * w, A.top + y, A.z + A.dz * l - A.dx * w); reachFoot(human, side, V, W.set(side * 0.25, 0.1, 1), k);
      const f = human.bones[side > 0 ? 'LeftFoot' : 'RightFoot']; f.parent.updateWorldMatrix(true, false); f.parent.matrixWorld.decompose(V, Q, W); Q.invert().multiply(g.getWorldQuaternion(Q2)).multiply(Q3.setFromEuler(E.set(along(MOUNT.pitch[n], u, O2)[0] * D, 0, 0))); f.quaternion.slerp(Q, k); f.updateMatrixWorld(true);
    }
  }
}
