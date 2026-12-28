// Cars hitting things (Vehicle Collision Manager). No instant bounces: while two outlines overlap, every strip of metal that is being pushed in pushes back with the
// force it takes to crush it (structure.js), and those forces, at the places where they act, slow and turn the cars. So a crash takes the tenth of a second it takes a
// real one, the nose goes in while the car is still travelling, an off-centre blow spins it, and what is left of the speed is what the metal did not take.
import { FRONT, REAR, LEFT, RIGHT, Structure } from './structure.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const TUNE = {
  wallGrip: 0.38, carGrip: 0.5,   // friction of sheet metal on stone, and on another car (they hook into each other)
  rebound: 0.05,                  // how much of the push is left when the metal springs back: a car leaves a wall at a fifth of its speed after 5 m/s, a seventh after 25, as in crash tests (tests/bounce.html)
  episode: 0.3,                   // s without touching before the next touch is a new crash
};
const N = 48, D = [0, 1, 2, 3].map(() => new Float64Array(N)), DB = [0, 1, 2, 3].map(() => new Float64Array(N)), Q = [], QB = [], M4 = [0, 0, 0, 0];
export const structureOf = (car) => (car.structure ??= new Structure(car.spec, car.model));

/** How deep the convex polygon `P` (x, z pairs in the car's frame) reaches into each strip of the face, from the plane of the face. Into `out`; returns the deepest overlap with the metal there. */
export function intrude(f, P, out) {
  const { n, w, half, H, id } = f, m = P.length; for (let i = 0; i < n; i++) out[i] = -1e9;
  const end = id < 2, s = id === FRONT || id === LEFT ? 1 : -1; let pu = end ? P[m - 2] : P[m - 1], pd = H - s * (end ? P[m - 1] : P[m - 2]);
  for (let k = 0; k < m; k += 2) {
    const qu = end ? P[k] : P[k + 1], qd = H - s * (end ? P[k + 1] : P[k]); let u0 = pu, d0 = pd, u1 = qu, d1 = qd; pu = qu; pd = qd;
    if (u0 > u1) { let t = u0; u0 = u1; u1 = t; t = d0; d0 = d1; d1 = t; }
    if (u1 < -half || u0 > half) continue;
    const i0 = Math.max(0, Math.floor((u0 + half) / w)), i1 = Math.min(n - 1, Math.floor((u1 + half) / w)), g = u1 - u0 > 1e-9 ? (d1 - d0) / (u1 - u0) : 0;
    for (let i = i0; i <= i1; i++) { const a = Math.max(u0, -half + i * w), b = Math.min(u1, -half + (i + 1) * w), e = g ? Math.max(d0 + g * (a - u0), d0 + g * (b - u0)) : Math.max(d0, d1); if (e > out[i]) out[i] = e; }
  }
  let most = -1e9; for (let i = 0; i < n; i++) { const o = out[i] - f.r0[i] - f.C[i]; if (o > most) most = o; } return most;
}
/** Which face the obstacle came in by: the one it is least deep in. -1: it does not touch the car. `was`: the face it was in a moment ago, kept unless another is clearly shallower. */
function entry(S, P, bufs, was) {
  let best = -1, at = Infinity; const F = S.faces;
  for (let f = 0; f < 4; f++) { const o = (M4[f] = intrude(F[f], P, bufs[f])); if (o <= 0) return -1; const k = f === was ? o * 0.6 : o; if (k < at) { at = k; best = f; } }
  return best;
}
const toLocal = (car, sn, cs, x, z, out, k) => { const dx = x - car.x, dz = z - car.z; out[k] = dx * cs - dz * sn; out[k + 1] = dx * sn + dz * cs; };
/** The place in the car's frame at `d` in from face f, `u` along it. */
const spotX = (F, u, d) => (F.id === FRONT || F.id === REAR ? u : F.id === LEFT ? F.H - d : d - F.H), spotZ = (F, u, d) => (F.id === FRONT ? F.H - d : F.id === REAR ? d - F.H : u);

/** The physics' own clock (s): it stands still when the game does. Moved on by vehicles.js. */
export const clock = { t: 0 };
const BOX = [], NORM = { x: 0, z: 0, narrow: false };
/** A standing block (world.js Grid), its corners in the car's frame, once round. NORM: which way its side that faces the car faces, and whether it is a post. */
export function corners(car, b) {
  const sn = Math.sin(car.heading), cs = Math.cos(car.heading), dx = b.cx - car.x, dz = b.cz - car.z, { hx, hz, c, s } = b;
  for (let i = 0; i < 4; i++) { const u = i === 0 || i === 3 ? -hx : hx, w = i < 2 ? -hz : hz, x = dx + u * c + w * s, z = dz - u * s + w * c; BOX[i * 2] = x * cs - z * sn; BOX[i * 2 + 1] = x * sn + z * cs; }
  BOX.length = 8; const lx = -(dx * c - dz * s), lz = -(dx * s + dz * c), ex = Math.abs(lx) - hx, ez = Math.abs(lz) - hz, u = ex > ez ? Math.sign(lx) || 1 : 0, w = ex > ez ? 0 : Math.sign(lz) || 1;
  NORM.x = u * c + w * s; NORM.z = -u * s + w * c; NORM.narrow = hx < 0.4 && hz < 0.4; return BOX;
}
/** Do the outlines of a car and `o`, a block or another car, overlap at all? (As they are: crushed.) */
export function touching(car, o) {
  const S = structureOf(car); if (!o.spec) return entry(S, corners(car, o), D, -1) >= 0;
  const B = structureOf(o).outline(), sa = Math.sin(car.heading), ca = Math.cos(car.heading), sb = Math.sin(o.heading), cb = Math.cos(o.heading); Q.length = B.length;
  for (let k = 0; k < B.length; k += 2) toLocal(car, sa, ca, o.x + B[k] * cb + B[k + 1] * sb, o.z - B[k] * sb + B[k + 1] * cb, Q, k);
  return entry(S, Q, D, -1) >= 0;
}
/** Something that gives way (a lamp post, a road sign): it takes `E` joules to bring it down, which the car loses, two thirds of them in a dent as wide as the post. Returns the energy taken, 0 if it was not touched. */
export function fell(car, poly, key, E, out) {
  const S = structureOf(car), f = entry(S, poly, D, -1); if (f < 0) return 0; const F = S.faces[f], sn = Math.sin(car.heading), cs = Math.cos(car.heading), m = car.spec.mass, v = Math.hypot(car.vx, car.vz) || 1;
  let i = 0, best = -1; for (let k = 0; k < F.n; k++) { const o = D[f][k] - F.r0[k] - F.C[k]; if (o > best) { best = o; i = k; } }
  E = Math.min(E, 0.35 * m * v * v); let left = E * 0.65, dE = 0, C = F.C[i]; for (let k = 0; k < 40 && left > 0; k++) { C += 0.006; const e = F.crush(i, C) * 2.4; dE += e; left -= e; }
  F.drape(); S.touch(); F.J += E * 0.65; F.bruise(i, E * 0.4); dE = Math.max(dE, E * 0.65); const memo = memoOf(car, key, clock.t); memo.E += dE; memo.t = clock.t; car.crushed?.(dE, f, memo, 'E', 'lost');
  const lx = spotX(F, F.u[i], F.r0[i]), lz = spotZ(F, F.u[i], F.r0[i]), ox = lx * cs + lz * sn, oz = -lx * sn + lz * cs, dv = v - Math.sqrt(Math.max(0, v * v - (2 * E) / m)), nx = -car.vx / v, nz = -car.vz / v;
  car.vx += nx * dv; car.vz += nz * dv; car.yaw += ((oz * nx - ox * nz) * m * dv) / (car.inertia * 1500);
  out.nx = nx; out.nz = nz; out.off = lz; out.x = car.x + ox; out.z = car.z + oz; return E;
}

/** What has gone on between a car and one obstacle since they first touched. */
function memoOf(car, key, now) { const T = (car.touching ??= new Map()); let m = T.get(key); if (!m || now - m.t > TUNE.episode) { if (T.size > 24) for (const [k, v] of T) if (now - v.t > 1) T.delete(k); T.set(key, (m = { t: now, t0: now, face: -1, faceB: -1, v: 0, E: 0, EB: 0, lost: 0, lostB: 0, ghost: false, first: true })); } return m; }

const W = { fx: 0, fz: 0, my: 0, u: 0, n: 0, peak: 0, E: 0, EB: 0, cx: 0, cz: 0 };

/**
 * `car` against a fixed block `key` (poly: its corners in the car's frame, from corners(), just now). Moves the car; returns the speed (m/s) it struck with if this is the first moment of a crash, else 0. `out` gets { nx, nz, off, x, z }.
 */
export function hitFixed(car, poly, key, dt, out) {
  const now = clock.t, narrow = NORM.narrow; let nx = NORM.x, nz = NORM.z; const S = structureOf(car), sn = Math.sin(car.heading), cs = Math.cos(car.heading), old = car.touching?.get(key), f = entry(S, poly, D, old && now - old.t < TUNE.episode ? old.face : -1);
  if (f < 0) return 0;
  const memo = memoOf(car, key, now), F = S.faces[f], depth = D[f], m = car.spec.mass, I = car.inertia * 1500, ke = S.ke; memo.face = f; const fresh = memo.first; memo.first = false;
  // the way the metal pushes: away from the block's near side, or, round a post, straight back into the face
  const inx = f === FRONT ? -sn : f === REAR ? sn : f === LEFT ? -cs : cs, inz = f === FRONT ? -cs : f === REAR ? cs : f === LEFT ? sn : -sn;
  if (narrow || nx * inx + nz * inz < 0.3) { nx = inx; nz = inz; }
  if (fresh && M4[f] > 0.16 + car.speed * dt * 2.5) memo.ghost = true;          // (put down inside something: eased out of it, not crushed by it)
  if (memo.ghost) { memo.t = now; const k = Math.min(M4[f], 0.02 + 2 * dt); car.x += nx * k; car.z += nz * k; const vn = car.vx * nx + car.vz * nz; if (vn < 0) { car.vx -= vn * nx; car.vz -= vn * nz; } return 0; }
  let fn = 0, my = 0, px = 0, pz = 0, changed = false, close = 0, dE = 0, hits = 0; for (let i = 0; i < F.n; i++) if (depth[i] > F.r0[i] + F.C[i]) hits++;
  const sup = 1 + 1.6 * (1 / hits - 1 / F.n);                                   // (a post does not push on one strip alone: the bumper and the frame behind it carry the blow to the strips on either side)
  for (let i = 0; i < F.n; i++) {
    const o = depth[i] - F.r0[i] - F.C[i]; if (o <= 0) continue;
    const lx = spotX(F, F.u[i], F.r0[i] + F.C[i]), lz = spotZ(F, F.u[i], F.r0[i] + F.C[i]), ox = lx * cs + lz * sn, oz = -lx * sn + lz * cs, vn = -((car.vx + car.yaw * oz) * nx + (car.vz - car.yaw * ox) * nz);
    let p = ke * o; const y = F.yield(F.C[i]) * sup;
    if (p > y) { const h = F.slopeAt(F.C[i]) * sup, dC = (p - y) / (ke + h); dE += F.crush(i, F.C[i] + dC) * sup; p = Math.min(p, ke * (o - dC)); changed = true; }
    if (vn < 0) p *= TUNE.rebound; else p += Math.min(p * 0.1, 0.3 * Math.sqrt(ke * m / F.half) * vn);     // (what springs back is little; and a touch of damping, or a car leaning on a wall would tremble)
    const P = p * F.w; fn += P; my += (oz * nx - ox * nz) * P; px += ox * P; pz += oz * P; if (vn > close) close = vn;
  }
  memo.t = now; if (!(fn > 0)) return 0;
  if (changed) { F.drape(); S.touch(); }
  px /= fn; pz /= fn;
  // no harder than it takes to stop the touching side dead and send it back a little
  const arm = pz * nx - px * nz, inv = 1 / m + (arm * arm) / I, vc = -((car.vx + car.yaw * pz) * nx + (car.vz - car.yaw * px) * nz), most = (Math.max(0, vc) * 1.12 + 0.35) / inv / dt; const g = fn > most ? most / fn : 1; fn *= g; my *= g;
  car.vx += (nx * fn * dt) / m; car.vz += (nz * fn * dt) / m; car.yaw += (my * dt) / I;
  // it drags along the wall
  const tx = -nz, tz = nx, vt = (car.vx + car.yaw * pz) * tx + (car.vz - car.yaw * px) * tz, at = pz * tx - px * tz, jt = clamp(-vt / (1 / m + (at * at) / I) * 0.6, -TUNE.wallGrip * fn * dt, TUNE.wallGrip * fn * dt);
  car.vx += (tx * jt) / m; car.vz += (tz * jt) / m; car.yaw += (at * jt) / I; if (Math.abs(vt) > 1.5) { car.rub = { v: Math.abs(vt), car: false }; scrape(car, px, pz, vt * tx, vt * tz, fn * Math.abs(vt), false); }
  if (Math.abs(vt) > 1.5) { const J = Math.abs(jt * vt); let seen = false; for (let i = 0; i < F.n; i++) if (depth[i] > F.r0[i] && F.scrape(i, J / hits)) seen = true; if (seen) { S.touch(); car.crushed?.(0, f, memo, 'E', 'lost'); } }
  // what the blow did, all told: where it bent nothing it has still marked the paint
  if (vc > 0.6) { const J = Math.max(dE, fn * dt * Math.max(0, vc - 0.5 * fn * dt * inv));   /* (force times the way it went: the mean of the speeds before and after) */ F.J += J; memo.E += J; let seen = false; for (let i = 0; i < F.n; i++) if (depth[i] > F.r0[i] && F.bruise(i, J / hits)) seen = true; if (seen) S.touch(); if (seen || dE > 0) car.crushed?.(J, f, memo, 'E', 'lost'); }
  out.nx = nx; out.nz = nz; out.off = px * sn + pz * cs; out.x = car.x + px; out.z = car.z + pz;
  if (close > memo.v + 2 || (fresh && close > 0)) { memo.v = Math.max(close, memo.v); return close; } return 0;
}
/** The last scrape on a car, for the sparks and the sound (crashfx.js): where, which way it moves over it, and with how much power (W). */
function scrape(car, x, z, vx, vz, power, metal) { const s = (car.scraping ??= { x: 0, z: 0, vx: 0, vz: 0, power: 0, metal: false }); if (power < s.power) return; s.x = car.x + x; s.z = car.z + z; s.vx = vx; s.vz = vz; s.power = power; s.metal = metal; }

/** Two cars. Moves both; returns the closing speed (m/s) if this is the first moment of a crash (or it has got harder), else 0. `soft`: a nudge between two drivers of the traffic, which marks nobody. */
export function hitCars(a, b, dt, out, soft = false) {
  const now = clock.t;
  let SA = structureOf(a), SB = structureOf(b), sa = Math.sin(a.heading), ca = Math.cos(a.heading), sb = Math.sin(b.heading), cb = Math.cos(b.heading);
  const PB = SB.outline(); Q.length = PB.length; for (let k = 0; k < PB.length; k += 2) toLocal(a, sa, ca, b.x + PB[k] * cb + PB[k + 1] * sb, b.z - PB[k] * sb + PB[k + 1] * cb, Q, k);
  let old = a.touching?.get(b); if (old && now - old.t > TUNE.episode) old = null;
  let fa = entry(SA, Q, D, old ? old.face : -1); if (fa < 0) return 0;
  const PA = SA.outline(); QB.length = PA.length; for (let k = 0; k < PA.length; k += 2) toLocal(b, sb, cb, a.x + PA[k] * ca + PA[k + 1] * sa, a.z - PA[k] * sa + PA[k + 1] * ca, QB, k);
  const deepA = M4[fa]; let fb = entry(SB, QB, DB, old ? old.faceB : -1); if (fb < 0) return 0;
  const memo = memoOf(a, b, now), fresh = memo.first; memo.first = false; memo.face = fa; memo.faceB = fb; memo.t = now;
  // the car that goes in end first leads: its strips are the ones worked through
  const swap = fa > 1 && fb < 2, A = swap ? b : a, B = swap ? a : b, FA = swap ? SB.faces[fb] : SA.faces[fa], FB = swap ? SA.faces[fa] : SB.faces[fb], dep = swap ? DB[fb] : D[fa], kE = swap ? ['EB', 'E'] : ['E', 'EB'];
  if (swap) { let t = SA; SA = SB; SB = t; t = sa; sa = sb; sb = t; t = ca; ca = cb; cb = t; }
  const f = FA.id, g = FB.id;
  let nx = f === FRONT ? -sa : f === REAR ? sa : f === LEFT ? -ca : ca, nz = f === FRONT ? -ca : f === REAR ? ca : f === LEFT ? sa : -sa;            // pushes A back into itself...
  const gx = g === FRONT ? sb : g === REAR ? -sb : g === LEFT ? cb : -cb, gz = g === FRONT ? cb : g === REAR ? -cb : g === LEFT ? -sb : sb;              // ...and away from B's face
  if (nx * gx + nz * gz > 0.3) { nx += gx; nz += gz; const l = Math.hypot(nx, nz); nx /= l; nz /= l; }
  const mA = A.spec.mass, mB = B.spec.mass, IA = A.inertia * 1500, IB = B.inertia * 1500, rvx = A.vx - B.vx, rvz = A.vz - B.vz;
  if (fresh && deepA > 0.18 + Math.hypot(rvx, rvz) * dt * 2.5) memo.ghost = true;
  if (memo.ghost) { const k = Math.min(deepA, 0.02 + 2 * dt), wa = mB / (mA + mB); A.x += nx * k * wa; A.z += nz * k * wa; B.x -= nx * k * (1 - wa); B.z -= nz * k * (1 - wa); const vn = rvx * nx + rvz * nz; if (vn < 0) { A.vx -= vn * nx * wa; A.vz -= vn * nz * wa; B.vx += vn * nx * (1 - wa); B.vz += vn * nz * (1 - wa); } return 0; }
  const K = 1 / (1 / SA.ke + 1 / SB.ke), hard = soft ? 2.6 : 1; let fn = 0, mAy = 0, mBy = 0, px = 0, pz = 0, close = 0, eA = 0, eB = 0, chA = false, chB = false, hits = 0; for (let i = 0; i < FA.n; i++) if (dep[i] > FA.r0[i] + FA.C[i]) hits++;
  const supA = hard * (1 + 1.6 * (1 / hits - 1 / FA.n)), supB = hard * (1 + 1.6 * Math.max(0, 1 / hits - 1 / FB.n));
  for (let i = 0; i < FA.n; i++) {
    const o = dep[i] - FA.r0[i] - FA.C[i]; if (o <= 0) continue;
    const d = FA.r0[i] + FA.C[i], lx = spotX(FA, FA.u[i], d), lz = spotZ(FA, FA.u[i], d), ox = lx * ca + lz * sa, oz = -lx * sa + lz * ca, wx = A.x + ox - B.x, wz = A.z + oz - B.z;
    const j = FB.column(FB.end ? wx * cb - wz * sb : wx * sb + wz * cb), vn = -((A.vx + A.yaw * oz - B.vx - B.yaw * wz) * nx + (A.vz - A.yaw * ox - B.vz + B.yaw * wx) * nz);
    let left = o, p = K * left, cA = FA.C[i], cB = FB.C[j];
    for (let k = 0; k < 3; k++) { // whichever is softer gives way, until what is left between them is a spring they can both bear
      const yA = FA.yield(cA) * supA, yB = FB.yield(cB) * supB; if (p <= Math.min(yA, yB)) break;
      if (yA <= yB) { const h = FA.slopeAt(cA) * supA, to = Math.min(p, yB + 1e3), c = Math.max((p - yA) / (K + h) * (to < p ? 0.5 : 1), 1e-5); cA += c; left -= c; } else { const h = FB.slopeAt(cB) * supB, to = Math.min(p, yA + 1e3), c = Math.max((p - yB) / (K + h) * (to < p ? 0.5 : 1), 1e-5); cB += c; left -= c; }
      p = Math.max(0, K * left);
    }
    if (cA > FA.C[i]) { eA += FA.crush(i, cA); chA = true; } if (cB > FB.C[j]) { eB += FB.crush(j, cB); chB = true; }
    if (vn < 0) p *= TUNE.rebound; else p += Math.min(p * 0.1, 0.3 * Math.sqrt((K * Math.min(mA, mB)) / FA.half) * vn);
    const P = p * FA.w; fn += P; mAy += (oz * nx - ox * nz) * P; mBy -= (wz * nx - wx * nz) * P; px += ox * P; pz += oz * P; if (vn > close) close = vn;
  }
  if (!(fn > 0)) return 0;
  if (chA) { FA.drape(); SA.touch(); } if (chB) { FB.drape(); SB.touch(); }
  px /= fn; pz /= fn; const qx = A.x + px - B.x, qz = A.z + pz - B.z, aa = pz * nx - px * nz, ab = qz * nx - qx * nz, inv = 1 / mA + 1 / mB + (aa * aa) / IA + (ab * ab) / IB, vc = -((A.vx + A.yaw * pz - B.vx - B.yaw * qz) * nx + (A.vz - A.yaw * px - B.vz + B.yaw * qx) * nz), most = (Math.max(0, vc) * 1.12 + 0.3) / inv / dt, s = fn > most ? most / fn : 1;
  fn *= s; mAy *= s; mBy *= s; const J = fn * dt;
  A.vx += (nx * J) / mA; A.vz += (nz * J) / mA; A.yaw += (mAy * dt) / IA; B.vx -= (nx * J) / mB; B.vz -= (nz * J) / mB; B.yaw += (mBy * dt) / IB;
  const tx = -nz, tz = nx, vt = (A.vx + A.yaw * pz - B.vx - B.yaw * qz) * tx + (A.vz - A.yaw * px - B.vz + B.yaw * qx) * tz, ta = pz * tx - px * tz, tb = qz * tx - qx * tz, jt = clamp((-vt / (1 / mA + 1 / mB + (ta * ta) / IA + (tb * tb) / IB)) * 0.6, -TUNE.carGrip * J, TUNE.carGrip * J);
  A.vx += (tx * jt) / mA; A.vz += (tz * jt) / mA; A.yaw += (ta * jt) / IA; B.vx -= (tx * jt) / mB; B.vz -= (tz * jt) / mB; B.yaw -= (tb * jt) / IB;
  if (Math.abs(vt) > 1.5) { A.rub = B.rub = { v: Math.abs(vt), car: true }; scrape(A, px, pz, vt * tx, vt * tz, fn * Math.abs(vt), true); }
  if (Math.abs(vt) > 1.5) { const w = Math.abs(jt * vt) / 2, i = FA.column(FA.end ? px * ca - pz * sa : px * sa + pz * ca), j = FB.column(FB.end ? qx * cb - qz * sb : qx * sb + qz * cb); if (FA.scrape(i, w)) { SA.touch(); A.crushed?.(0, f, memo, kE[0], kE[0] === 'E' ? 'lost' : 'lostB'); } if (FB.scrape(j, w)) { SB.touch(); B.crushed?.(0, g, memo, kE[1], kE[1] === 'E' ? 'lost' : 'lostB'); } }
  A.pushed?.(nx, nz, J / mA, B); B.pushed?.(-nx, -nz, J / mB, A);              // (what it does to the body on its springs, and whether it goes over: rollover.js)
  if (vc > 0.6 && !soft) { // what it did to each: what bent it, and half of what neither kept
    const rest = Math.max(0, J * Math.max(0, vc - 0.5 * J * inv) - eA - eB) / 2, wA = eA + rest, wB = eB + rest; FA.J += wA; FB.J += wB; memo[kE[0]] += wA; memo[kE[1]] += wB; let sA = false, sB = false;
    for (let i = 0; i < FA.n; i++) if (dep[i] > FA.r0[i] + FA.C[i] - 0.01) { if (FA.bruise(i, wA / hits)) sA = true; const lx = spotX(FA, FA.u[i], FA.r0[i]), lz = spotZ(FA, FA.u[i], FA.r0[i]), wx = A.x + lx * ca + lz * sa - B.x, wz = A.z - lx * sa + lz * ca - B.z; if (FB.bruise(FB.column(FB.end ? wx * cb - wz * sb : wx * sb + wz * cb), wB / hits)) sB = true; }
    if (sA) SA.touch(); if (sB) SB.touch(); if (sA || eA > 0) A.crushed?.(wA, f, memo, kE[0], kE[0] === 'E' ? 'lost' : 'lostB'); if (sB || eB > 0) B.crushed?.(wB, g, memo, kE[1], kE[1] === 'E' ? 'lost' : 'lostB');
  }
  out.nx = swap ? -nx : nx; out.nz = swap ? -nz : nz; out.x = A.x + px; out.z = A.z + pz; const oA = px * sa + pz * ca, oB = qx * sb + qz * cb; out.offA = swap ? oB : oA; out.offB = swap ? oA : oB;
  if (close > memo.v + 2 || (fresh && close > 0)) { memo.v = Math.max(close, memo.v); return close; } return 0;
}
