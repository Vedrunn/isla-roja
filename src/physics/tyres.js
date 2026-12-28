// The tyres and the drivetrain: four contact patches, and nothing else, hold a car to the road and move it.
//   load       how hard each tyre is pressed down: the car's weight, moved to the front under braking, to the back under power and to the outside in a bend, by how high its weight sits
//   grip       what a patch can pass on, in any direction, is limited by its load (the friction circle): a tyre that is busy braking or driving has less left to steer with
//   slip       the sideways force grows with the angle between where the wheel points and where it goes, is greatest at about seven degrees (cross-ply tyres), and falls off beyond
//   drive      the engine's pull goes to the rear wheels (all four on the army's M715) through an open differential, which gives both sides no more than the poorer one can hold
//   brakes     drums, two thirds of the work at the front; past the grip the wheel locks and only slides. No ABS and no traction control: it is 1970
// A flat, bent or missing wheel is that wheel's own business here, and what the car then does (pulling to one side, a tail that will not hold) follows from it.
// Bikes and tanks do not come here (car.js). Units: m, kg, s, N. Sideways is positive to the left, like the car's x.
import { surface } from '../fx.js';

const G = 9.81, PEAK = 0.13, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// h: how high the weight sits (m); front: the share of it on the front wheels; lsd: a limited-slip differential; four: driven on all wheels
const CHASSIS = { muscle: { h: 0.5, front: 0.55, lsd: true }, compact: { h: 0.52, front: 0.5 }, pickup: { h: 0.66, front: 0.56 }, jeep: { h: 0.92, front: 0.52, four: true }, bus: { h: 1.15, front: 0.42 }, volga: { h: 0.6, front: 0.53 }, soviet: { h: 0.58, front: 0.52 }, chevy: { h: 0.6, front: 0.53 } };
CHASSIS.truck = CHASSIS.armytruck = CHASSIS.jeep;
const PLAIN = { h: 0.56, front: 0.54 };
export const chassisOf = (car) => CHASSIS[car.model] || PLAIN;
const N = [0, 0, 0, 0], FD = [0, 0, 0, 0];

/**
 * One step of `dt`. a: what the engine asks of the driven wheels (m/s² for the whole car, the gearbox's figure); brk 0..1.
 * Changes the car's vx, vz, yaw; sets car.slip (how fast the tail goes sideways, m/s), car.wheelspin, car.load, and car.trip (the sideways push of a kerb, m/s²: rollover.js).
 */
export function tyres(car, dt, a, brk, fly) {
  const s = car.spec, m = s.mass, C = chassisOf(car), I = car.inertia * 1500, sn = Math.sin(car.heading), cs = Math.cos(car.heading), L = s.wheelbase, half = s.wid * 0.4, zf = L * (1 - C.front), zr = -L * C.front;
  let u = car.vx * sn + car.vz * cs, v = car.vx * cs - car.vz * sn, w = car.yaw; car.trip = 0; car.wheelspin = 0;
  const T = (car.tyreState ??= { along: 0, side: 0, up: 0 }), W = m * G;
  // the drag of the air, and of the tyres' own rolling
  const drag = (0.15 + ((s.cda * 0.6) / m) * u * u) * dt; u -= Math.sign(u) * Math.min(Math.abs(u), drag);
  if (fly) { car.slip = Math.abs(v); T.along = T.side = 0; put(car, u, v, w, sn, cs); return; }
  // the load on each
  const shift = clamp((T.along * C.h * m) / L, -W * C.front * 0.9, W * (1 - C.front) * 0.9), roll = (T.side * C.h * m) / (2 * half), F = W * C.front - shift, R = W * (1 - C.front) + shift;
  N[0] = F / 2 - roll * 0.55; N[1] = F / 2 + roll * 0.55; N[2] = R / 2 - roll * 0.45; N[3] = R / 2 + roll * 0.45; for (let i = 0; i < 4; i++) if (N[i] < 0) { N[i ^ 1] += N[i]; N[i] = 0; } for (let i = 0; i < 4; i++) if (N[i] < 0) N[i] = 0;
  const idle = !car.driver, mu0 = (s.latMax / G) * 1.06, near = W / 4;
  const grip = (i) => mu0 * (i < 2 ? 0.97 : 1.04) * (1 - 0.07 * (N[i] / near - 1)) * (1 - 0.42 * (car.flat[i] || 0)) * (1 - 0.2 * (car.rag?.[i] || 0)) * (car.lost[i] ? 0.55 : 1);
  // the pull of the engine, through the differential (or two)
  FD[0] = FD[1] = FD[2] = FD[3] = 0; if (a) { const ax = C.four ? [0, 2] : [2]; let ask = 0, got = 0; for (const k of ax) { const each = (a * m) / ax.length / 2, l = car.lost[k] ? 0 : grip(k) * 1.05 * N[k], r = car.lost[k + 1] ? 0 : grip(k + 1) * 1.05 * N[k + 1], most = Math.min(l, r), cap = C.lsd ? [Math.min(l, most * 2.2), Math.min(r, most * 2.2)] : [most, most]; for (let j = 0; j < 2; j++) { FD[k + j] = clamp(each, -cap[j] * 0.96, cap[j] * 0.96); ask += Math.abs(each); got += Math.abs(FD[k + j]); } } if (ask > got * 1.045 && got > 0) car.wheelspin = Math.min(3, ask / got - 1); else if (ask > 0 && got === 0) car.wheelspin = 3; }
  let Fu = 0, Fv = 0, M = 0, lead = 0; const share = m / 4, eff = (m * 0.2) / dt;
  for (let i = 0; i < 4; i++) {
    const X = i & 1 ? -half : half, Z = i < 2 ? zf : zr, fu = u - w * X, fv = v + w * Z, toe = (car.bent[i] || 0) * 0.09 * (i & 1 ? -1 : 1), d = (i < 2 ? car.steerAngle : 0) + toe, c = Math.cos(d), k = Math.sin(d), al = fu * c + fv * k, si = fv * c - fu * k, mu = grip(i), cap = mu * N[i], sp = Math.hypot(al, si);
    if (Math.abs(fv) > Math.abs(lead)) lead = fv;
    let brake = s.brake * brk * m * (i < 2 ? 0.32 : 0.18) + ((car.flat[i] || 0) + 0.35 * (car.rag?.[i] || 0)) * 0.85 * share * 4 * 0.5 * Math.min(1, sp / 6) + (car.bent[i] || 0) * 0.7 * share * Math.min(1, sp / 3), fa, fs;
    const locked = car.lost[i] || idle || (car.handbrake && i > 1) || brake > cap * 1.06;
    if (locked) { // it slides, and drags the way it is going
      const f = Math.min(cap * (idle ? 0.95 : 0.86), sp * eff); fa = sp > 1e-6 ? (-al / sp) * f : 0; fs = sp > 1e-6 ? (-si / sp) * f : 0; if (!idle && FD[i] && !car.handbrake) fa += FD[i] * 0.5;
    } else {
      fa = FD[i] - Math.sign(al) * Math.min(brake, Math.abs(al) * (share / dt) + Math.abs(FD[i])); fa = clamp(fa, -cap * 0.98, cap * 0.98);
      const soft = PEAK * (1 + 0.8 * (car.flat[i] || 0)) * (i < 2 ? 1.05 : 0.97), q = Math.atan2(Math.abs(si), Math.abs(al) + 0.5) / soft, f = q < 1 ? q * (1.5 - 0.5 * q * q) : Math.max(0.86, 1 - 0.05 * (q - 1)), left = Math.sqrt(Math.max(0.04, 1 - (fa / (cap || 1)) ** 2));
      fs = -Math.sign(si) * Math.min(cap * f * left, Math.abs(si) * eff);
    }
    const x = fa * c - fs * k, y = fa * k + fs * c; Fu += x; Fv += y; M += Z * y - X * x;
  }
  // sliding sideways into a kerb: its face holds the rims until they have climbed it (the higher, the longer), and the car would go over it (rollover.js)
  if (Math.abs(lead) > 3 && Math.abs(v) > 2.5 && !car.offView) {
    const side = Math.sign(v), X = side * (half + 0.12), reach = Math.max(0.1, Math.abs(v) * dt * 1.5); let step = 0;
    for (const Z of [zf, zr]) { const x = car.x + cs * X + sn * Z, z = car.z - sn * X + cs * Z, up = surface.car(x + cs * side * reach, z - sn * side * reach) - surface.car(x - cs * side * 0.12, z + sn * side * 0.12); if (up > step) step = up; }
    if (step > 0.07 && !(T.up > 0)) { T.up = Math.min(0.14 + step * 1.7, 0.5); T.hold = Math.min(step * 190, 30); } if (T.up > 0) { const f = Math.min(T.hold, Math.abs(v) / dt); Fv -= side * f * m; car.trip = -side * f; car.tripT = T.up; T.up -= dt; }
  } else T.up = 0;
  u += (Fu * dt) / m; v += (Fv * dt) / m; w += (M * dt) / I;
  const e = 1 - Math.exp(-dt * 12); T.along += (clamp(Fu / m, -11, 11) - T.along) * e; T.side += (clamp((Fv / m), -11, 11) - T.side) * e;
  const still = Math.hypot(u, v) < 0.06 && Math.abs(w) < 0.05; if (still && (idle || car.handbrake || (brk > 0.2 && !(a > 0.3)))) { u = v = w = 0; }          // (held)
  car.slip = Math.abs(v + w * zr); car.load = N; put(car, u, v, w, sn, cs);
}
function put(car, u, v, w, sn, cs) { car.vx = u * sn + v * cs; car.vz = u * cs - v * sn; car.yaw = w; }
/** The most steering a driver puts on at `u` m/s: what bends the car's way as tight as the tyres can, and a little over. Winding on more would only scrub the front wheels along. */
export const lockAt = (s, u) => (Math.abs(u) < 4 ? 9 : Math.atan((s.wheelbase * s.latMax * 1.08) / (u * u)) + PEAK * 0.6);
