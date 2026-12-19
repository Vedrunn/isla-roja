// The driving solver: a two-axle (single-track) tyre model run at a fixed 60 Hz, tuned by handling.meta data (handling.js).
// stepVehicle(vehicle, input, surface, dt) is the whole of it, in seven stages, in this order:
//   1 local frame        forward / side axes, vLong, vLat, speed
//   2 weight transfer    low-pass filtered longitudinal and lateral g move load between the axles and across them; body pitch and roll
//   3 steering           smoothed input, speed-sensitive lock, keyboard counter-steer assist
//   4 slip and traction  front and rear slip angles, the handling.meta traction curve, axle load, bias, downforce, surface
//   5 drivetrain         engine rpm, gears and clutch cut, rev limiter and lugging, drive split, launch wheelspin, brakes, handbrake
//   6 integration        friction circle per axle, yaw torque, drag and rolling resistance, position, rest damping
//   7 hooks              surface jitter and the telemetry; collisions are resolved by the caller (car.js) with fMass and the yaw inertia
// Nothing here allocates once a vehicle is set up (initVehicle), and nothing reads three.js, the DOM or the world: the caller passes in
// the ground's slope (vehicle.slopeX / slopeZ) and the surface, so the solver runs headless (tests/vehicle-sim.js).
//
// Axes: heading h turns forward f = (sin h, cos h); s = (cos h, −sin h) is the side the car turns towards when its yaw rate is positive.
// vLat is along s. Steering, slip angles and lateral forces are positive towards s.
import { FIXED_DT, G, K, SURFACES, HANDLING, derive, torqueCurve, tractionCurve, surfaceGrip } from './handling.js';

export { FIXED_DT };
/** Where between the last two physics states the picture is drawn (0..1), set by the game loop after it has run its ticks. */
export const RENDER = { alpha: 1 };

const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const slow = (v, a) => v - sgn(v) * Math.min(Math.abs(v), a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (i, j, k) => { let n = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) & 0xffff) / 32767.5 - 1; };

/**
 * Give `v` (a Car, or a bare object in the tests) everything the solver keeps. `h` is a handling line (handling.js HANDLING), `body` the
 * model's size and engine sound: { len, wid, wheelbase, bike, redline, steerRate }.
 */
export function initVehicle(v, h, body) {
  v.h = h; v.d = derive(h, body); v.redline = body.redline ?? 5000; v.steerRate = body.steerRate ?? 1;
  v.x ??= 0; v.z ??= 0; v.heading ??= 0; v.vx ??= 0; v.vz ??= 0; v.yaw ??= 0;
  v.prevX = v.x; v.prevZ = v.z; v.prevHeading = v.heading;
  v.steer = 0; v.steerAngle = 0; v.steerMul ??= 1;
  v.throttle ??= 0; v.brake ??= 0; v.handbrake ??= false; v.noReverse ??= false;
  v.gear = 1; v.rpmN = K.IDLE; v.rpm = K.IDLE * v.redline; v.shiftT = 0; v.limiter = false; v.wheelspin = 0; v.slip = 0; v.revHoldT = 0;
  v.health ??= 100; v.tyreK ??= { f: 0, r: 0, l: 0, rt: 0 }; v.tyreT ??= 0; v.wAngle ??= 0; v.spinT ??= 0;
  v.slopeX = 0; v.slopeZ = 0; v.tick = 0; v.vLong = 0; v.vLat = 0;
  v.aLongRaw = 0; v.aLatRaw = 0; v.aLongF = 0; v.aLatF = 0;
  v.alphaF = 0; v.alphaR = 0; v.gripF = 0; v.gripR = 0; v.loadF = v.d.lr / v.d.wb; v.loadL = 0.5;
  v.bodyPitch = 0; v.bodyRoll = 0; v.pitchV = 0; v.rollV = 0;
  v.mass = h.fMass / 1500; v.inertia = (h.fMass * (v.d.len * v.d.len + v.d.wid * v.d.wid)) / 12 * 1.1 / 1500;   // (normalised as the collision code in car.js has always had them; a shunt turns the whole box of the body)
  v.telemetry = {
    speedMs: 0, rpmNormalized: 0, gear: 1, isShifting: false, turboOrExhaustLoad: 0,
    frontSlipRatio: 0, rearSlipRatio: 0, frontSlipAngle: 0, rearSlipAngle: 0, isDrifting: false, isHandbraking: false, surfaceType: 'asphalt',
    pitchAngle: 0, rollAngle: 0, suspensionCompression: new Float32Array([0.5, 0.5, 0.5, 0.5]), steerAngleNormalized: 0, impactImpulse: 0,
    // (for the debug overlay)
    frontGripUsed: 0, rearGripUsed: 0, frontLoad: v.loadF, leftLoad: 0.5, wheelspin: 0, longAccel: 0, latAccel: 0, surfaceGrip: 1,
  };
  return v;
}

/** A bare vehicle for the headless checks: handling line `name`, a body like a car.js model. */
export function makeVehicle(name, body = { len: 5.4, wid: 2.0, wheelbase: 3.0, redline: 4800 }, o = {}) {
  return initVehicle({ driver: 'player', auto: true, health: 100, ...o }, HANDLING[name], body);
}

// ---------------------------------------------------------------- gearbox
/** Normalised engine speed (of the redline) the wheels would turn it at in gear g. */
export function rpmIn(v, g) {
  if (g === 0) return v.rpmN;
  const vG = g > 0 ? v.d.vGear[Math.min(g, v.d.n) - 1] : v.d.vGear[0] * 0.9;
  return Math.abs(v.vLong) / vG;
}
const upTime = (v) => K.CLUTCH_TIME / v.h.fClutchChangeRateScaleUpShift, downTime = (v) => K.CLUTCH_TIME / v.h.fClutchChangeRateScaleDownShift;
/** Manual shift up. Null on success, else why not ('top', 'grind'). */
export function shiftUp(v) {
  if (v.gear >= v.d.n) return 'top';
  if (v.gear === -1 && v.vLong < -1.5) return 'grind';
  v.gear++; v.shiftT = upTime(v); return null;
}
/** Manual shift down. Null on success, else why not ('bottom', 'grind', 'over': the engine would over-rev). */
export function shiftDown(v) {
  if (v.gear <= -1) return 'bottom';
  if (v.gear === 0 && v.vLong > 1.5) return 'grind';
  if (v.gear > 1 && rpmIn(v, v.gear - 1) > 1.1) return 'over';
  v.gear--; v.shiftT = downTime(v); return null;
}
/** Reverse only once the car has stopped and the brake has been held there a moment (and back to first with the throttle). */
function reverseLogic(v, thr, brk, dt) {
  if (Math.abs(v.vLong) >= K.STOP_SPEED) { v.revHoldT = 0; return; }
  if (v.gear >= 0 && brk > 0 && thr === 0 && !v.noReverse)   // (noReverse, the AI going forward, keeps it out of reverse; it never keeps it in)
    { v.revHoldT += dt; if (v.revHoldT >= K.REVERSE_HOLD) { v.gear = -1; v.shiftT = 0.15; v.revHoldT = 0; } }
  else if (v.gear === -1 && thr > 0 && brk === 0) { v.revHoldT += dt; if (v.revHoldT >= K.REVERSE_HOLD * 0.5) { v.gear = 1; v.shiftT = 0.15; v.revHoldT = 0; } }
  else v.revHoldT = 0;
}
/** Manual box, player driving: the pedals still take it in and out of reverse at a standstill. */
export function pedalShift(v, thr, brk, dt) { reverseLogic(v, thr, brk, dt); }
/** Automatic box (and assisted manual). */
export function autoShift(v, thr, brk, dt) {
  if (v.gear === 0) v.gear = 1;
  reverseLogic(v, thr, brk, dt);
  if (v.shiftT > 0 || v.gear === -1) return;
  if (v.rpmN > 0.9 && v.gear < v.d.n && v.wheelspin < 0.3) { v.gear++; v.shiftT = upTime(v); }
  else if (v.gear > 1 && v.rpmN < 0.42 && rpmIn(v, v.gear - 1) < 0.78) { v.gear--; v.shiftT = downTime(v); }
}

// ---------------------------------------------------------------- the tick
/**
 * Advance `v` one physics tick. input: { throttle 0..1, brake 0..1, steer −1..1 (target; positive towards s), handbrake bool }.
 * surface: a SURFACES entry (or anything with type, grip, rollingDrag, jitter). dt is FIXED_DT in the game.
 */
export function stepVehicle(v, input, surface, dt) {
  const h = v.h, d = v.d, T = v.telemetry, m = h.fMass, Kf = v.tyreK;
  surface ||= SURFACES.asphalt;
  v.tick++;
  v.prevX = v.x; v.prevZ = v.z; v.prevHeading = v.heading;
  T.impactImpulse = 0;
  const alive = v.health > 0;
  let thr = alive ? clamp(input.throttle, 0, 1) : 0, brk = clamp(input.brake, 0, 1), steerIn = clamp(input.steer, -1, 1), hb = !!input.handbrake;
  if (v.burned) { thr = 0; brk = 1; hb = true; steerIn = 0; }   // a burnt-out wreck: seized, on burst tyres
  if (!v.driver) { thr = 0; steerIn = 0; }

  // ---- 1. local frame
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading), sx = fz, sz = -fx;
  const vx0 = v.vx, vz0 = v.vz;
  let vLong = vx0 * fx + vz0 * fz, vLat = vx0 * sx + vz0 * sz;
  const speed = Math.hypot(vLong, vLat), w = v.yaw;
  v.vLong = vLong; v.vLat = vLat;

  // ---- 2. weight transfer (from the last tick's accelerations, low-pass filtered)
  const kf = 1 - Math.exp(-6 * dt);
  v.aLongF += (v.aLongRaw - v.aLongF) * kf; v.aLatF += (v.aLatRaw - v.aLatF) * kf;
  const shareF = clamp(d.lr / d.wb - (v.aLongF * d.cgH) / (G * d.wb), d.bike ? 0.04 : 0.18, d.bike ? 0.96 : 0.82); // braking loads the front, throttle the rear
  const latT = d.bike ? 0 : clamp((v.aLatF * d.cgH) / (G * d.track), -0.5, 0.5);                                    // share of each axle's load moved to the outside
  const roll = h.fSuspensionForce * 0.6 + h.fAntiRollBarForce * 0.8;                                                     // roll stiffness
  const tF = latT * 2 * h.fAntiRollBarBiasFront, tR = latT * 2 * (1 - h.fAntiRollBarBiasFront);                       // the stiffer end carries more of it …
  const lsF = 1 - 0.3 * Math.min(1, tF * tF), lsR = 1 - 0.3 * Math.min(1, tR * tR);                                  // … and loses grip for it (tyre load sensitivity)
  v.loadF = shareF; v.loadL = 0.5 + latT;
  { // the sprung body: pitch and roll chase their targets on a damped spring (compression and rebound damped apart)
    const stiff = Math.max(0.3, h.fSuspensionForce * 0.5);
    const arm = clamp((d.cgH - 0.5 * (h.fRollCentreHeightFront + h.fRollCentreHeightRear)) / d.cgH, 0.3, 1) / 0.64; // CG over the roll centre (0.64: the base car's)
    const pT = clamp((-v.aLongF * 0.0085) / stiff, -0.09, 0.09), rT = d.bike ? 0 : clamp((v.aLatF * 0.011 * arm) / roll, -0.12, 0.12);
    const kS = 60 * h.fSuspensionForce, kP = kS / h.vecInertiaMultiplier.x, kR = kS / h.vecInertiaMultiplier.y;  // (a heavier-feeling body pitches and rolls slower)
    const dP = Math.abs(pT) > Math.abs(v.bodyPitch) ? h.fSuspensionCompDamp : h.fSuspensionReboundDamp, dR = Math.abs(rT) > Math.abs(v.bodyRoll) ? h.fSuspensionCompDamp : h.fSuspensionReboundDamp;
    v.pitchV += (kP * (pT - v.bodyPitch) - 2 * Math.sqrt(kP) * 0.6 * dP * v.pitchV) * dt; v.bodyPitch += v.pitchV * dt;
    v.rollV += (kR * (rT - v.bodyRoll) - 2 * Math.sqrt(kR) * 0.6 * dR * v.rollV) * dt; v.bodyRoll += v.rollV * dt;
  }

  // ---- 3. steering
  {
    const rate = ((steerIn === 0 || sgn(steerIn) !== sgn(v.steer) ? K.STEER_OUT : K.STEER_IN) * v.steerRate) / (1 + speed / K.STEER_CALM), dd = steerIn - v.steer, step = rate * dt;
    v.steer += Math.abs(dd) < step ? dd : sgn(dd) * step;
  }
  const fullLock = d.lock * v.steerMul;
  let delta = d.tracked ? 0 : v.steer * (fullLock / (1 + speed / K.STEER_FADE)) * (1 - 0.3 * Kf.f) * (1 - 0.55 * (v.wAngle / 0.8));   // (tracks have no wheels to turn: step 6)
  if (vLong > 3 && !d.tracked) { // on the move the wheels are never turned past the angle the front tyres grip best at, measured from the way the front axle is travelling: full lock on the keys is the tightest turn the tyres have in them, not a scrubbing front
    const thetaF = Math.atan2(vLat + w * d.lf, vLong), cap = d.peak * K.SLIP_CAP, k = smooth(4, 12, speed);
    const capped = delta > 0 ? Math.min(delta, Math.max(0, thetaF + cap)) : Math.max(delta, Math.min(0, thetaF - cap)); // (it only ever takes lock off)
    delta += (capped - delta) * k;
  } else if (vLong < -2 && !d.tracked) { // backing up, the wheels that steer are the trailing ones: past the rear's grip it would swap ends, so the lock narrows with speed
    const cap = Math.atan((K.REVERSE_G * d.mu * G * d.wb) / (vLong * vLong)); delta = clamp(delta, -cap, cap);
  }
  if (vLong > 2 && !hb && !d.tracked) { // counter-steer: once the rear is past its peak slip angle, the wheels are turned towards the slide
    // (with the wheel let go that is the castor of the front axle pulling it straight; a key held into the turn is still partly overruled,
    // because a key has no way to ask for less lock)
    const beta = Math.atan2(vLat, Math.max(Math.abs(vLong), 0.5)), past = smooth(d.peak, d.peak * 1.6, Math.abs(v.alphaR));
    const k = v.driver !== 'player' ? K.AI_ASSIST : sgn(v.steer) === sgn(beta) && v.steer !== 0 ? K.COUNTER_ASSIST : v.steer === 0 ? K.CASTOR : K.HELD_ASSIST;
    if (k > 0 && past > 0) delta += k * past * (clamp(beta, -fullLock, fullLock) - delta);
  }
  v.steerAngle = delta;

  // ---- 4. slip angles and the traction curve
  const cd = Math.cos(delta), sd = Math.sin(delta);
  const vyF = vLat + w * d.lf, vyR = vLat - w * d.lr;
  const uF = vLong * cd + vyF * sd, wF = -vLong * sd + vyF * cd;                   // front contact patch velocity in the wheel's own frame
  const aF = Math.atan2(wF, Math.max(Math.abs(uF), 0.5)), aR = Math.atan2(vyR, Math.max(Math.abs(vLong), 0.5)); // (no division by ~0 when slow)
  v.alphaF = aF; v.alphaR = aR;
  const sGrip = surfaceGrip(h, surface), down = 1 + h.fDownforceModifier * (speed / d.vmax) * (speed / d.vmax);
  const wheelie = v.wAngle / 0.8;
  const NF = m * G * shareF * down * (1 - 0.9 * wheelie), NR = m * G * (1 - shareF) * down;
  // tyre load sensitivity: an axle the weight moves onto gains less grip than load, one it leaves loses less (a braking car turns in, not round)
  const s0 = d.lr / d.wb, lkF = clamp(1 - 0.35 * (shareF / s0 - 1), 0.7, 1.2), lkR = clamp(1 - 0.35 * ((1 - shareF) / (1 - s0) - 1), 0.7, 1.2);
  const BF = d.mu * 2 * h.fTractionBiasFront * sGrip * lsF * lkF * (1 - 0.45 * Kf.f) * NF;      // the axles' grip budgets (N)
  const BR = d.mu * 2 * (1 - h.fTractionBiasFront) * sGrip * lsR * lkR * (1 - 0.55 * Kf.r) * NR;
  const minR = d.muMin / d.mu, spring = h.fTractionSpringDeltaMax;
  let gF = tractionCurve(Math.abs(aF) / d.peak, minR), gR = tractionCurve(Math.abs(aR) / d.peak, minR);
  { // breakaway: near its peak, a patch dragged sideways further than fTractionSpringDeltaMax in a tick lets go towards the sliding grip
    const bF = smooth(spring, spring * 2.5, Math.abs(wF) * FIXED_DT) * smooth(0.75, 1.0, Math.abs(aF) / d.peak);
    const bR = smooth(spring, spring * 2.5, Math.abs(vyR) * FIXED_DT) * smooth(0.75, 1.0, Math.abs(aR) / d.peak);
    if (gF > minR) gF += (minR - gF) * bF; if (gR > minR) gR += (minR - gR) * bR;
  }
  const hbK = hb ? smooth(2, 5, speed) : 0;                                            // the handbrake only slides a car that is moving
  if (hbK > 0) gR += (minR * 0.6 - gR) * hbK;                                         // the locked rear lets go and swings round the front
  let FyF = -sgn(aF) * gF * BF, FyR = -sgn(aR) * gR * BR;
  { // no tyre pushes back harder than it takes to stop its own sideways slide this tick (stable at a standstill and at 60 Hz)
    const mF = 1 / (1 / m + (d.lf * d.lf) / d.Izz), mR = 1 / (1 / m + (d.lr * d.lr) / d.Izz);
    const capF = (0.5 * mF * Math.abs(wF)) / dt, capR = (0.5 * mR * Math.abs(vyR)) / dt;
    if (Math.abs(FyF) > capF) FyF = sgn(FyF) * capF; if (Math.abs(FyR) > capR) FyR = sgn(FyR) * capR;
  }

  // ---- 5. engine, gears, brakes, handbrake
  if (alive && v.auto) autoShift(v, thr, brk, dt);
  else if (alive && v.driver === 'player') pedalShift(v, thr, brk, dt);
  if ((v.auto || v.driver === 'player') && v.gear === -1) { const t = thr; thr = alive ? brk : 0; brk = t; } // in reverse the pedals swap
  v.shiftT = Math.max(0, v.shiftT - dt);
  const g = v.gear, inGear = g !== 0 && alive;
  let rpmTarget, tq = 0;
  if (!inGear) rpmTarget = alive ? K.IDLE + thr * (1 - K.IDLE) : 0;
  else {
    const wheelN = rpmIn(v, g) + v.wheelspin * 0.25;
    rpmTarget = wheelN < K.IDLE + 0.12 ? Math.max(wheelN, K.IDLE + thr * 0.45) : wheelN; // the clutch slips at a launch
  }
  v.rpmN += (rpmTarget - v.rpmN) * (1 - Math.exp(-10 * h.fDriveInertia * dt));          // the engine spools by its inertia: no jump at a shift
  v.rpm = v.rpmN * v.redline;
  let Fdrive = 0;
  if (inGear) {
    const r = v.rpmN;
    tq = thr * torqueCurve(Math.min(r, 1)) * (1 - smooth(0.96, 1.0, r));                 // the rev limiter tapers the torque away, no wall
    v.limiter = r >= 0.985 && thr > 0;
    if (!v.auto && g >= 2 && r < 0.32) tq *= 0.35 + (0.65 * r) / 0.32;                   // lugging: shifted up too early
    if (v.shiftT > 0) tq = 0;                                                             // the clutch is in
    if (g === -1 && vLong < -7.5) tq = 0;                                                 // reverse tops out round 27 km/h
    tq *= 1 - 0.22 * (Kf.f + Kf.r);                                                       // a flat will not put the power down
    const gi = g > 0 ? Math.min(g, d.n) - 1 : 0, ratio = d.ratios[gi] / d.ratios[0];
    const boost = 1 + (d.topBoost - 1) * (d.n > 1 ? gi / (d.n - 1) : 1);
    const aGear = d.a1 * ratio * boost;
    Fdrive = (g > 0 ? 1 : -1) * tq * aGear * m;
    if (thr === 0 && v.shiftT <= 0 && rpmIn(v, g) > K.IDLE + 0.12) Fdrive -= sgn(vLong) * 0.2 * Math.min(1, v.rpmN) * aGear * m; // engine braking
  } else v.limiter = false;
  const launch = 1 / (1 + h.fLowSpeedTractionLossMult), longK = launch + (1 - launch) * smooth(0.5, K.LAUNCH_SPEED, Math.abs(vLong)); // launch wheelspin
  let FxF = Fdrive * h.fDriveBiasFront, FxR = Fdrive * (1 - h.fDriveBiasFront), spin = 0;
  // cornering comes first: the driven axle only puts down what the turn leaves of its grip, plus the handling line's own share of throttle
  // slide (fPowerSlide). Full throttle is the only throttle a keyboard has: without this, W held through a corner spins a rear-driven car.
  const leftF = Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(FyF) / Math.max(1, BF)) ** 2)), leftR = Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(FyR) / Math.max(1, BR)) ** 2));
  const calm = 1 - 0.8 * smooth(d.peak, d.peak * 2, Math.abs(aR));                       // (and the power eases off while the tail is out)
  const maxF = 1.15 * BF * (leftF + (1 - leftF) * h.fPowerSlide), maxR = 1.15 * BR * (leftR + (1 - leftR) * h.fPowerSlide) * calm;
  if (Math.abs(FxF) > maxF) FxF = sgn(FxF) * maxF;
  if (Math.abs(FxR) > maxR) FxR = sgn(FxR) * maxR;
  if (Math.abs(FxF) > BF * longK) { spin = Math.max(spin, (Math.abs(FxF) - BF * longK) / Math.max(1, BF * longK)); FxF = sgn(FxF) * BF * longK; }
  if (Math.abs(FxR) > BR * longK) { spin = Math.max(spin, (Math.abs(FxR) - BR * longK) / Math.max(1, BR * longK)); FxR = sgn(FxR) * BR * longK; }
  v.wheelspin = spin;
  // brakes: an ABS-like limit at each axle's grip, and the rear foot brake proportioned down as the rear goes light (it never locks the
  // tail out of a hard stop) and, like the drive, left only what the turn does not need; the handbrake on the rear may take all of it
  const brakeN = brk * h.fBrakeForce * G * m;
  const FbF = Math.min(brakeN * h.fBrakeBiasFront, 0.9 * BF);
  const FbR = Math.min(Math.min(brakeN * (1 - h.fBrakeBiasFront), 0.45 * BR * (0.25 + 0.75 * leftR)) + (hb ? h.fHandBrakeForce * G * m : 0), BR);

  // ---- 6. friction circle, yaw, drag, integration
  { // what the brakes and the drive take of an axle's grip is not there for cornering (trail braking and power slides follow); a tyre holds
    // a little more along than across (the ellipse is 1.15 times as long), and a locked or spinning one still keeps a fifth of its side grip
    const xF = Math.min(1, (Math.abs(FxF) + FbF) / Math.max(1, 1.15 * BF)), xR = Math.min(1, (Math.abs(FxR) + FbR) / Math.max(1, 1.15 * BR));
    const capF = BF * Math.max(0.2, Math.sqrt(1 - xF * xF)), capR = BR * Math.max(0.2, Math.sqrt(1 - xR * xR));
    if (Math.abs(FyF) > capF) FyF = sgn(FyF) * capF; if (Math.abs(FyR) > capR) FyR = sgn(FyR) * capR;
    v.gripF = BF > 1 ? Math.abs(FyF) / BF : 0; v.gripR = BR > 1 ? Math.abs(FyR) / BR : 0;
  }
  const Fx = FxF * cd - FyF * sd + FxR, Fy = FxF * sd + FyF * cd + FyR;
  let torque = d.lf * (FxF * sd + FyF * cd) - d.lr * FyR;
  // the tail settles: the body may not swing faster or slower than its path bends (a steady turn is untouched, the sway before and after it is damped)
  if (!d.bike) torque += (Fy / (m * Math.max(speed, 4)) - w) * d.Izz * K.SWAY_DAMP * smooth(5, 25, vLong) * (1 - 0.8 * hbK);
  torque -= w * d.Izz * 2.2 * (1 - smooth(0, 4, speed));                                // low-speed yaw stabiliser (parking, hard stops)
  if (d.bike) { // a bike steers by leaning and rights itself: its yaw is drawn to the lean-limited turn the bars ask for (≈ 40° of lean at walking pace, less when fast)
    const leanCap = 0.72 - 0.2 * Math.min(1, speed / 32), yawLean = (G * Math.tan(leanCap)) / Math.max(speed, 2.5), kin = (vLong * Math.tan(delta)) / d.wb;
    const target = clamp(kin, -yawLean, yawLean) * (1 - 0.55 * wheelie);
    torque += (target - w) * d.Izz * 9 * smooth(1, 4, speed);
  }
  // tracks (the tank): it turns about its middle, the one track run against the other, standing still or moving; full lock asks for `pivot`
  // rad/s, a little less the faster it goes (a wider turn), the other way round in reverse. Its yaw is drawn to that (the tyres' own pull
  // left out: it skids round on its tracks), and the tyres still hold it from sliding sideways.
  if (d.tracked) {
    const target = v.steer * d.pivot * (1 - 0.45 * Math.min(1, speed / 32)) * (vLong < -0.5 ? -1 : 1);
    torque = (target - w) * d.Izz * 3.2;
  }
  if (Kf.f + Kf.r > 0) {                                                                   // flat tyres: the car sways on its rims and pulls to the flat side
    v.tyreT += dt;
    torque += (Kf.l - Kf.rt) * 0.15 * clamp(speed / 9, 0, 1) * d.Izz;
    vLat += (Math.sin(v.tyreT * 6.3) + 0.6 * Math.sin(v.tyreT * 9.7 + 1)) * (Kf.r * 3.4 + Kf.f * 1.9) * Math.min(1, Math.abs(vLong) / 14) * dt * 3;
  }
  v.yaw = w + (torque / d.Izz) * dt;
  // forces (and the hill under it) in the world, then the resistances along the velocity, then the brakes along the car
  const slopeL = v.slopeX * fx + v.slopeZ * fz, slopeS = v.slopeX * sx + v.slopeZ * sz;
  const aL = Fx / m - G * slopeL, aS = Fy / m - G * slopeS;
  vLong += aL * dt; vLat += aS * dt;
  {
    const sp = Math.hypot(vLong, vLat);
    if (sp > 1e-6) {
      const res = (h.fInitialDragCoeff * K.AIR_K * sp * sp + K.ROLLING * (surface.rollingDrag ?? 1) + (Kf.f + Kf.r) * 1.7 * Math.min(1, sp / 6)) * dt;
      const k = Math.max(0, sp - res) / sp; vLong *= k; vLat *= k;
    }
  }
  vLong = slow(vLong, ((FbF + FbR) / m) * dt);
  if (hb && Math.abs(vLong) < 2.5) { vLong = slow(vLong, 30 * dt); vLat = slow(vLat, 12 * dt); } // nearly stopped, the handbrake holds it on any hill
  if (!v.driver) { vLong = slow(vLong, 8 * dt); }                                       // nobody at the wheel: it rolls to a stop
  if (thr === 0 && Math.hypot(vLong, vLat) < K.REST_SPEED) {                            // at rest it stays at rest: no creep, not even down a hill
    const k = Math.exp(-25 * dt), hold = G * K.REST_HOLD * dt; vLong = slow(vLong * k, hold); vLat = slow(vLat * k, hold);
    if (!(d.tracked && v.steer !== 0)) v.yaw *= k;                                      // (a tank turning on the spot is not at rest)
    if (Math.abs(vLong) < 1e-3 && Math.abs(vLat) < 1e-3) { vLong = 0; vLat = 0; }
    if (Math.abs(v.yaw) < 1e-3) v.yaw = 0;
  }
  v.vx = fx * vLong + sx * vLat; v.vz = fz * vLong + sz * vLat;
  v.heading += v.yaw * dt;
  v.x += v.vx * dt; v.z += v.vz * dt;
  v.aLongRaw = ((v.vx - vx0) * fx + (v.vz - vz0) * fz) / dt;
  v.aLatRaw = ((v.vx - vx0) * sx + (v.vz - vz0) * sz) / dt;   // (world-frame: the centripetal pull is in it)
  v.slip = Math.abs(vLat);
  v.spinT -= dt;

  // ---- 7. surface jitter and telemetry
  const sp = Math.hypot(v.vx, v.vz);
  const jit = (surface.jitter || 0) * Math.min(1, sp / 8) * hash(Math.floor(v.x * 3), Math.floor(v.z * 3), v.tick >> 1);
  T.speedMs = sp; T.rpmNormalized = clamp(v.rpmN, 0, 1); T.gear = v.gear; T.isShifting = v.shiftT > 0;
  T.turboOrExhaustLoad = clamp(tq * (0.4 + 0.6 * v.rpmN), 0, 1);
  T.frontSlipAngle = (aF * 180) / Math.PI; T.rearSlipAngle = (aR * 180) / Math.PI;
  T.frontSlipRatio = Math.abs(aF) / d.peak; T.rearSlipRatio = Math.abs(aR) / d.peak;
  T.isDrifting = sp > 6 && Math.abs(Math.atan2(vLat, Math.abs(vLong) + 0.5)) > 0.17 && T.rearSlipRatio > 0.45;
  T.isHandbraking = hb; T.surfaceType = surface.type || 'asphalt'; T.surfaceGrip = sGrip;
  T.pitchAngle = v.bodyPitch + jit * 0.004; T.rollAngle = v.bodyRoll + jit * 0.006;
  {
    const travel = Math.max(0.05, h.fSuspensionUpperLimit - h.fSuspensionLowerLimit), c = T.suspensionCompression;
    const p = (v.bodyPitch * d.wb * 0.5) / travel, r = (v.bodyRoll * d.track * 0.5) / travel, j = jit * 0.08;
    const pF = p * 2 * (1 - h.fSuspensionBiasFront), pR = p * 2 * h.fSuspensionBiasFront;   // (the stiffer end moves less)
    c[0] = clamp(0.5 + pF + r + j, 0, 1); c[1] = clamp(0.5 + pF - r - j, 0, 1); c[2] = clamp(0.5 - pR + r - j, 0, 1); c[3] = clamp(0.5 - pR - r + j, 0, 1);
  }
  T.steerAngleNormalized = clamp(delta / Math.max(1e-6, fullLock), -1, 1);
  T.frontGripUsed = v.gripF; T.rearGripUsed = v.gripR; T.frontLoad = shareF; T.leftLoad = v.loadL; T.wheelspin = spin;
  T.longAccel = v.aLongF; T.latAccel = v.aLatF;
}

/** The pose to draw between the last two ticks (alpha 0 = previous, 1 = current), into v.drawX, drawZ, drawHeading. */
export function interpolate(v, alpha = RENDER.alpha) {
  let dh = v.heading - v.prevHeading;
  if (dh > Math.PI || dh < -Math.PI) dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  // moved further than any tick can (code set x, z or heading directly: a spawn, a mission placing it): a teleport, drawn where it is now
  if (Math.abs(v.x - v.prevX) + Math.abs(v.z - v.prevZ) > 4 || Math.abs(dh) > 0.6) { snapPose(v); return; }
  v.drawX = v.prevX + (v.x - v.prevX) * alpha; v.drawZ = v.prevZ + (v.z - v.prevZ) * alpha; v.drawHeading = v.heading - dh * (1 - alpha);
}
/** A teleport: no interpolation smear from where it was. */
export function snapPose(v) { v.prevX = v.x; v.prevZ = v.z; v.prevHeading = v.heading; v.drawX = v.x; v.drawZ = v.z; v.drawHeading = v.heading; }
/** Front-wheel lock at speed `speed` before the slip cap (rad): what the AI's pure pursuit steers by. */
export function steerLockAt(v, speed) { return (v.d.lock * v.steerMul) / (1 + Math.abs(speed) / K.STEER_FADE); }
