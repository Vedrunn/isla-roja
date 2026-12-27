// Cars that go over. As long as its wheels are down a car is a flat thing that slides about on the ground (car.js, tyres.js, contact.js) with its body on springs (suspension.js). What can tip it is
// kept account of here: a kerb that catches its wheels when it slides into it sideways, and a hard blow in the side, which shoves it low down and lifts it. When it has got enough of that to lift its
// wheels it becomes a rigid body in all three dimensions (Tumble): its weight, its real moments of inertia, and twenty-two spots of wheel, sill, waist and roof that meet the ground. It comes down on
// its wheels again, or rolls until the friction has eaten the speed, and lies on its side or its roof. Where the roof lands it is pushed in by the energy of that landing (structure.js crushRoof).
import * as THREE from 'three';
import { surface } from '../fx.js';
import { ground } from '../ground.js';
import { ROOF, LEFT, RIGHT, FRONT, REAR } from './structure.js';
import { structureOf } from './contact.js';
import { chassisOf } from './tyres.js';

const G = 9.81, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), Y = new THREE.Vector3(0, 1, 0);
const R = new THREE.Vector3(), V = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), K = new THREE.Vector3(), F = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), QI = new THREE.Quaternion(), E = new THREE.Euler();
/** How tall a model stands (m), for the roof's spots. */
const TALL = { taxi: 1.2, cabrio: 1.2, jeep: 2.1, truck: 2.1, armytruck: 2.1, bus: 3.0, muscle: 1.3, volga: 1.6, chevy: 1.6 };
/** What a landing is worth, for the sparks and the noise (crashfx.js): (car, x, y, z, speed, 'roof' | 'side' | 'wheel'). */
export const landings = { on: null };

export class Tumble {
  /** `w`: how fast it rolls to begin with (rad/s about its own length; over to its right is positive). */
  constructor(car, w) {
    this.car = car; const s = car.spec, h = (this.h = chassisOf(car).h), H = (this.H = TALL[car.model] ?? 1.48), m = s.mass; this.im = 1 / m;
    this.ii = [12 / (m * (s.len ** 2 + H * H) * 0.85), 12 / (m * (s.len ** 2 + s.wid ** 2)), 12 / (m * (s.wid ** 2 + H * H) * 0.85)];
    car.place(); this.q = car.group.quaternion.clone(); this.p = new THREE.Vector3(0, h, 0).applyQuaternion(this.q).add(car.group.position); this.vy = Math.abs(w) * s.wid * 0.42 /* (it turns about its outer wheels, so its weight goes up) */; this.w = new THREE.Vector3(0, 0, w).applyQuaternion(this.q); this.w.y += car.yaw;
    const x = s.wid / 2, l = s.len / 2, b = s.wheelbase / 2, half = s.len > 7 ? l * 0.94 : 0, z0 = half ? -half : -Math.min(1.35, l * 0.5), z1 = half || Math.min(0.55, l * 0.2), rx = x * (H > 1.9 ? 0.9 : 0.68), P = (this.pts = []), put = (kind, X, Yy, Z, more) => P.push({ kind, r: new THREE.Vector3(X, Yy - h, Z), ...more });
    for (let i = 0; i < 4; i++) put('wheel', (i & 1 ? -1 : 1) * s.wid * 0.42, 0, i < 2 ? b : -b, { i });
    for (const X of [x, -x]) { for (const Z of [l * 0.96, -l * 0.96]) put('end', X * 0.88, 0.42, Z, { u: X * 0.88, f: Z > 0 ? FRONT : REAR }); for (const Z of [l * 0.86, 0.3, -l * 0.86]) put('side', X, Math.min(0.92, H * 0.6), Z, { u: Z, f: X > 0 ? LEFT : RIGHT }); }
    for (let ix = 0; ix < 3; ix++) for (let iz = 0; iz < 2; iz++) put('roof', (ix - 1) * rx, H, iz ? z1 : z0, { ix, iz: iz ? 3 : 0 }); this.start = -1;
    this.t = 0; this.still = 0; this.asleep = false; this.turned = 0; this.memo = { E: 0, lost: 0 }; car.overturned = false; car.susp?.rest(); car.pitch = car.roll = 0;
  }
  get up() { return V.copy(Y).applyQuaternion(this.q).y; }
  spin(r, n, j) { T.copy(r).cross(n).multiplyScalar(j).applyQuaternion(QI); T.x *= this.ii[0]; T.y *= this.ii[1]; T.z *= this.ii[2]; this.w.add(T.applyQuaternion(this.q)); }
  felt(r, n) { T.copy(r).cross(n).applyQuaternion(QI); return this.im + T.x * T.x * this.ii[0] + T.y * T.y * this.ii[1] + T.z * T.z * this.ii[2]; }
  push(r, n, j) { const c = this.car; c.vx += n.x * j * this.im; this.vy += n.y * j * this.im; c.vz += n.z * j * this.im; this.spin(r, n, j); }
  at(r) { const c = this.car; return V.copy(this.w).cross(r).add(K.set(c.vx, this.vy, c.vz)); }
  /** One step. The flat things (walls, the other cars) have moved car.vx, vz and yaw since the last one. */
  step(dt, grid) {
    const c = this.car; if (this.asleep) { if (Math.hypot(c.vx, c.vz) + Math.abs(c.yaw) < 0.25) { c.vx = c.vz = c.yaw = 0; return; } this.asleep = false; this.still = 0; this.w.y = c.yaw; } else this.w.y += clamp(c.yaw - (this.yawWas ?? c.yaw), -3, 3);
    const K0 = this.kerb; if (K0) { // the kerb still has hold of its wheels: it stops them, and the rest of the car goes on over the top
      const sn = Math.sin(c.heading), cs = Math.cos(c.heading), left = c.vx * cs - c.vz * sn; if ((K0.t -= dt) <= 0 || left * -K0.a < 1.5 || this.up < 0.6) this.kerb = null; else { const dv = K0.a * dt; c.vx += cs * dv; c.vz -= sn * dv; this.w.addScaledVector(F.set(0, 0, 1).applyQuaternion(this.q), Math.sign(K0.a) * Math.max(0, K0.gain) * dt); }
    }
    this.t += dt; const n = 2, h = dt / n; for (let k = 0; k < n; k++) this.sub(h);
    F.set(0, 0, 1).applyQuaternion(this.q); if (Math.hypot(F.x, F.z) > 0.25) c.heading = Math.atan2(F.x, F.z); c.yaw = this.yawWas = this.w.y;
    c.collideStatic(grid, dt); if (ground.blocked(c.x, c.z)) { c.x -= c.vx * dt; c.z -= c.vz * dt; c.vx *= -0.2; c.vz *= -0.2; } this.w.y += c.yaw - this.yawWas; this.yawWas = c.yaw; this.p.x = c.x; this.p.z = c.z;
    const v = Math.hypot(c.vx, this.vy, c.vz), quiet = v < 0.25 && this.w.length() < 0.25; this.still = quiet ? this.still + dt : 0; const up = this.up;
    if (this.t > 0.2 && !this.kerb && up > 0.93 && this.down >= 3 && Math.abs(this.vy) < 1.4 && Math.hypot(this.w.x, this.w.z) < 1.3) return this.land();                                                      // on its wheels again
    if (this.still > 0.35 && up < 0.8) { this.asleep = true; c.vx = c.vz = c.yaw = this.vy = 0; this.w.set(0, 0, 0); if (!c.overturned) { c.overturned = true; } }
    if (this.still > 3 && up >= 0.8) this.land();
  }
  sub(h) {
    const c = this.car, st = structureOf(c); this.vy -= G * h; this.p.x = c.x += c.vx * h; this.p.z = c.z += c.vz * h; this.p.y += this.vy * h; const wl = this.w.length(); if (wl > 12) this.w.multiplyScalar(12 / wl); this.w.multiplyScalar(1 - 0.12 * h);
    this.turned += Math.abs(F.set(0, 0, 1).applyQuaternion(this.q).dot(this.w)) * h; Q.set(this.w.x * h * 0.5, this.w.y * h * 0.5, this.w.z * h * 0.5, 0).multiply(this.q); this.q.set(this.q.x + Q.x, this.q.y + Q.y, this.q.z + Q.z, this.q.w + Q.w).normalize(); QI.copy(this.q).invert();
    const gx = ground.gx(c.x, c.z), gz = ground.gz(c.x, c.z), g = surface.car(c.x, c.z); N.set(-gx, 1, -gz).normalize(); let deep = 0, borne = 0; this.down = 0; const total = this.pts.length;
    this.start = (this.start + 7) % total;                                   // (not always the same spot first)
    for (let k = 0; k < total; k++) {
      const P = this.pts[(this.start + k) % total]; R.copy(P.r); if (P.kind === 'roof') R.y -= st.roof[P.iz * 3 + P.ix]; else if (P.kind === 'side') R.x -= Math.sign(R.x) * st.faces[P.f].at(P.u); if (P.kind === 'wheel' && c.lost[P.i]) R.y += c.spec.wheelR * 0.6; R.applyQuaternion(this.q);
      const pen = g + gx * R.x + gz * R.z - (this.p.y + R.y); if (pen <= 0) continue; if (pen > deep) deep = pen; if (P.kind === 'wheel') this.down++;
      this.at(R); const vn = V.dot(N); let j = 0; if (vn < 0) { const f = this.felt(R, N); j = (-(1 + (P.kind === 'wheel' && vn < -1 ? 0.18 : 0.04)) * vn) / f; if (vn < -1.6) this.dent(P, st, 0.5 * vn * vn / f, -vn, R); this.push(R, N, j); if (P.kind !== 'wheel') borne += j; }
      this.at(R); S.copy(V).addScaledVector(N, -V.dot(N)); let mu = P.kind === 'wheel' ? 0.7 : 0.48;
      if (P.kind === 'wheel' && !c.lost[P.i]) { F.set(0, 0, 1).applyQuaternion(this.q); S.addScaledVector(F, -V.dot(F) * 0.96); }                       // (it rolls: only sideways does it grip)
      const vt = S.length(); if (vt > 0.01) { S.multiplyScalar(1 / vt); const f = Math.min(vt / this.felt(R, S), mu * Math.max(j, c.spec.mass * G * h * 0.25)); this.push(R, S, -f); if (P.kind !== 'wheel' && vt > 2) { const p = (f / h) * vt, s = (c.scraping ??= { x: 0, z: 0, vx: 0, vz: 0, power: 0, metal: false }); if (p > s.power) { s.x = c.x + R.x; s.z = c.z + R.z; s.vx = V.x; s.vz = V.z; s.power = p; s.metal = true; s.low = true; } } }
    }
    // edges of sheet metal dig in and fold under as it goes over them: rolling costs it speed (cars that tumble slow down by 0.4 to 0.5 g)
    if (borne > 0) { const turn = this.w.length(); if (turn > 0.01) this.w.multiplyScalar(Math.max(0, 1 - (0.3 * borne * this.ii[2]) / turn)); }
    if (deep > 0.01) { const by = (deep - 0.01) * 0.35, e = G * by, v2 = c.vx * c.vx + c.vz * c.vz; this.p.y += by; if (v2 > 2 * e) { const k = Math.sqrt(1 - (2 * e) / v2); c.vx *= k; c.vz *= k; } }   // (lifted out of the ground: not for nothing)
  }
  /** It comes down on a spot with `J` joules: the metal there gives. */
  dent(P, st, J, v, r) {
    const c = this.car; let dE = 0, f = -1; J *= 0.75; landings.on?.(c, c.x + r.x, this.p.y + r.y, c.z + r.z, v, P.kind); if (P.kind === 'wheel') { if (v > 6 && !c.spec.tank) { c.bent[P.i] = Math.min(1, c.bent[P.i] + (v - 6) * 0.05); } return; }
    if (P.kind === 'roof') { f = ROOF; const i = P.iz, was = st.roof[i * 3 + P.ix]; let d = was; while (dE < J && d < 0.5) { d += 0.01; dE += st.crushRoof(P.ix, i, d); } const by = d - was; if (by > 0) for (const [ix, iz, k] of [[P.ix, i ? 2 : 1, 0.85], [P.ix - 1, i, 0.6], [P.ix + 1, i, 0.6], [P.ix, i ? 1 : 2, 0.55]]) if (ix >= 0 && ix < 3) dE += st.crushRoof(ix, iz, Math.min(0.5, st.roof[iz * 3 + ix] + by * k)); }
    else { f = P.f; const face = st.faces[f], i = face.column(P.u), n = face.n; let left = J; for (let g = 0; g < 14 && left > 0; g++) for (let q = -3; q <= 3; q++) if (face.C[i + q] !== undefined && i + q < n) { const e = face.crush(i + q, face.C[i + q] + 0.002); dE += e; left -= e; } face.drape(); face.J += J; for (let q = -2; q <= 2; q++) if (face.C[i + q] !== undefined) face.bruise(i + q, J / 5); dE = Math.max(dE, J); st.touch(); }
    if (dE > 0) { this.memo.E += dE; c.crushed(dE, f, this.memo, 'E', 'lost'); }
  }
  /** Back on its wheels: a car like any other. */
  land() { const c = this.car; E.setFromQuaternion(this.q, 'YXZ'); c.rolling = null; c.overturned = false; c.yaw = this.w.y; c.place(); if (c.susp) { c.susp.rest(); c.spring(1 / 120, 0, 0); c.susp.kick(clamp(this.vy, -2, 0), 0, 0); c.susp.r += clamp(E.z - c.group.rotation.z, -0.18, 0.18); } }
  /** The model, where the body is. */
  pose(g) { g.quaternion.copy(this.q); g.position.copy(R.set(0, -this.h, 0).applyQuaternion(this.q)).add(this.p); }
}

/** What tips a car, this step: `lat` m/s² of sideways push at the road (+: to its left), dv, dw: a blow. Starts it rolling when its wheels have left the ground. */
export function tip(car, dt) {
  const s = car.spec, C = chassisOf(car), t = s.wid * 0.42, k = (s.wid ** 2 + (TALL[car.model] ?? 1.48) ** 2) * 0.071 + C.h * C.h + t * t, side = car.trip || 0; let w = car.tipW || 0;
  if (side || w) {
    const push = Math.abs(side) + (side ? 7 : 0), up = (push * C.h - G * t) / k; if (side && up > 0) w += Math.sign(side) * up * dt;   // (pushed to its left at the wheels, it goes over to its right: see below)
    if (Math.abs(w) > 1.35) { car.tipW = 0; car.rolling = new Tumble(car, w); if (side) car.rolling.kerb = { a: side, t: car.tripT || 0, gain: up }; return true; }
    w -= Math.sign(w) * Math.min(Math.abs(w), side ? 0 : (G * t) / k * dt); car.tipW = w;
  }
  return false;
}
// About the car's own length (z, the nose) a positive turn carries its left side (+x) up: over to its right. r × F for a push F to the left at the road: (0, -h, 0) × (F, 0, 0) = +h·F about z.
/** A car has pushed it, `dv` m/s along (nx, nz) (contact.js). Low in the side, as a bumper does, it is lifted as well as shoved. */
export function shoved(car, nx, nz, dv, other) {
  if (car.spec.bike || car.spec.tracked) return; const sn = Math.sin(car.heading), cs = Math.cos(car.heading), left = nx * cs - nz * sn; if (Math.abs(left) < 0.6) return; const C = chassisOf(car), s = car.spec, high = other?.spec.wheelR >= 0.45 ? 0.68 : 0.5, i = (s.wid ** 2 + (TALL[car.model] ?? 1.48) ** 2) * 0.071 + (s.wid * 0.42) ** 2;   // (it turns about its far wheels, which stand on the road)
  // the blow comes in on one side at the bumper's height, a little upwards (the crushed sill rides up on it): that side is lifted, and it goes over away from whoever hit it
  const dw = (left * dv * (C.h - high - 0.09 * (s.wid / 2))) / i; if (car.rolling) { if (car.rolling.up > 0.7) car.rolling.w.addScaledVector(F.set(0, 0, 1).applyQuaternion(car.rolling.q), dw); } else car.tipW = (car.tipW || 0) + dw;
}
