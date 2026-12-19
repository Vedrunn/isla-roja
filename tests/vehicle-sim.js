// Headless checks of the driving solver (src/vehphys.js + src/handling.js). No three.js, no DOM: runs in Node (tests/run-node.mjs) or a
// bare browser page (tests/vehicle.html). Each check returns { name, pass, detail }.
import { makeVehicle, stepVehicle, shiftUp, shiftDown, rpmIn, FIXED_DT } from '../src/vehphys.js';
import { HANDLING, SURFACES, surfaceGrip } from '../src/handling.js';

const DT = FIXED_DT;
const ARCHETYPES = ['LANDYACHT', 'MUSCLE', 'POLICE', 'COMPACT'];
const BODIES = {
  LANDYACHT: { len: 5.4, wid: 2.0, wheelbase: 3.0, redline: 4800 },
  MUSCLE: { len: 5.0, wid: 1.98, wheelbase: 2.85, redline: 5800 },
  POLICE: { len: 5.4, wid: 2.0, wheelbase: 3.0, redline: 4900 },
  COMPACT: { len: 3.7, wid: 1.6, wheelbase: 2.22, redline: 5600 },
};
const input = () => ({ throttle: 0, brake: 0, steer: 0, handbrake: false });
const car = (name, o) => makeVehicle(name, BODIES[name] || BODIES.LANDYACHT, o);
const fmt = (x, n = 2) => (Number.isFinite(x) ? x.toFixed(n) : String(x));

/** 1. A car left alone stays exactly where it is: 600 ticks of no input, no drift, no creep, no spin. */
function restStability() {
  const out = [];
  let pass = true;
  for (const name of Object.keys(HANDLING)) {
    const v = car(name, { x: 10, z: -4, heading: 0.7 }), I = input();
    for (let i = 0; i < 600; i++) stepVehicle(v, I, SURFACES.asphalt, DT);
    const drift = Math.hypot(v.x - 10, v.z + 4), turn = Math.abs(v.heading - 0.7), sp = Math.hypot(v.vx, v.vz);
    const ok = drift < 1e-6 && turn < 1e-9 && sp === 0 && v.yaw === 0;
    pass &&= ok;
    if (!ok || ARCHETYPES.includes(name)) out.push(`${name}: drift ${drift.toExponential(1)} m, turn ${turn.toExponential(1)} rad, v ${sp}`);
  }
  // the same on a hill (6% along, then across, then both): a car with nobody pressing anything, and one held on the handbrake
  let worst = 0;
  for (const name of Object.keys(HANDLING)) for (const [sx, sz] of [[0.06, 0], [0, 0.06], [0.05, -0.04]]) for (const hb of [false, true]) {
    const v = car(name, { x: 10, z: -4, heading: 0.7 }), I = input(); I.handbrake = hb; v.slopeX = sx; v.slopeZ = sz;
    for (let i = 0; i < 600; i++) stepVehicle(v, I, SURFACES.asphalt, DT);
    const drift = Math.hypot(v.x - 10, v.z + 4) + Math.abs(v.heading - 0.7);
    worst = Math.max(worst, drift); if (drift > 1e-3) { pass = false; out.push(`${name} on a slope (${sx}, ${sz})${hb ? ' on the handbrake' : ''}: crept ${fmt(drift, 4)} m`); }
  }
  out.push(`on 6% slopes, every line, with and without the handbrake: worst creep ${worst.toExponential(1)} m`);
  return { name: 'Stationary rest stability (600 ticks, zero input, every handling line, flat and on 6% slopes)', pass, detail: out.join('\n') };
}

/** 2. Full throttle on the flat: the speed climbs and settles near fInitialDriveMaxFlatVel (by drag and the limiter taper, no wall). */
function topSpeed() {
  const out = []; let pass = true;
  for (const name of ARCHETYPES) {
    const v = car(name), I = input(); I.throttle = 1;
    const vmax = HANDLING[name].fInitialDriveMaxFlatVel / 3.6;
    let t100 = null, maxJump = 0, last = 0, s5 = 0;
    const N = 60 * 90;
    for (let i = 0; i < N; i++) {
      stepVehicle(v, I, SURFACES.asphalt, DT);
      const sp = Math.hypot(v.vx, v.vz);
      if (t100 === null && sp >= 100 / 3.6) t100 = (i + 1) * DT;
      maxJump = Math.max(maxJump, sp - last); last = sp;
      if (i === N - 60 * 5) s5 = sp;
    }
    const fin = last, err = (fin - vmax) / vmax, settled = Math.abs(fin - s5) / fin;
    const ok = Math.abs(err) < 0.05 && settled < 0.01 && maxJump < 0.2 && t100 !== null;
    pass &&= ok;
    out.push(`${name}: top ${fmt(fin * 3.6, 1)} km/h vs ${HANDLING[name].fInitialDriveMaxFlatVel} (${fmt(err * 100, 1)}%), last 5 s ${fmt(settled * 100, 2)}%, 0-100 ${fmt(t100, 1)} s, gear ${v.gear}, max Δv/tick ${fmt(maxJump, 3)}`);
  }
  return { name: 'Flat-ground acceleration and top-speed convergence', pass, detail: out.join('\n') };
}

/** 3. Manual box: an upshift cuts the drive while the clutch is in and the rpm slides down to the new gear without a jump; a downshift the same, upwards. */
function manualShift() {
  const out = []; let pass = true;
  for (const name of ['LANDYACHT', 'MUSCLE']) {
    const v = car(name, { auto: false }), I = input(); I.throttle = 1;
    let i = 0;
    while (v.rpmN < 0.85 && i++ < 6000) stepVehicle(v, I, SURFACES.asphalt, DT);
    const before = v.rpmN;
    if (shiftUp(v) !== null) { pass = false; out.push(`${name}: upshift refused`); continue; }
    const fwd = () => v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
    let maxStep = 0, cutOK = true, prev = v.rpmN, ticks = 0, lastLong = fwd();
    while (v.shiftT > 0 && ticks < 120) {
      const clutchIn = v.shiftT > DT + 1e-9;   // (the clutch is in for the whole of this tick)
      stepVehicle(v, I, SURFACES.asphalt, DT); ticks++;
      maxStep = Math.max(maxStep, Math.abs(v.rpmN - prev)); prev = v.rpmN;
      if (clutchIn && fwd() > lastLong + 1e-9) cutOK = false;   // while the clutch is in nothing pushes the car on
      lastLong = fwd();
    }
    for (let k = 0; k < 90; k++) { stepVehicle(v, I, SURFACES.asphalt, DT); maxStep = Math.max(maxStep, Math.abs(v.rpmN - prev)); prev = v.rpmN; }
    const settled = Math.abs(v.rpmN - rpmIn(v, v.gear)) < 0.08 + v.wheelspin * 0.25;
    const upGear = v.gear;
    // and down again, at speed: slow until the lower gear is legal, then the rpm rises to it smoothly
    I.throttle = 0; I.brake = 0.6;
    for (let k = 0; k < 600 && rpmIn(v, v.gear - 1) > 0.8; k++) stepVehicle(v, I, SURFACES.asphalt, DT);
    I.brake = 0; I.throttle = 0.3;
    const down = shiftDown(v); let maxDown = 0; prev = v.rpmN;
    for (let k = 0; k < 60; k++) { stepVehicle(v, I, SURFACES.asphalt, DT); maxDown = Math.max(maxDown, Math.abs(v.rpmN - prev)); prev = v.rpmN; }
    // a downshift that would over-rev is refused
    const fast = car(name, { auto: false }); fast.gear = fast.d.n; fast.vLong = fast.d.vGear[fast.d.n - 1] * 0.9;
    const refused = shiftDown(fast) === 'over' || fast.d.n < 3;
    const ok = cutOK && ticks >= 3 && maxStep < 0.09 && settled && down === null && maxDown < 0.09 && refused;
    pass &&= ok;
    out.push(`${name}: rpm ${fmt(before)}, 1 → ${upGear} → ${v.gear}, cut ${ticks} ticks (${cutOK ? 'no drive' : 'DRIVE LEAKED'}), max Δrpm/tick up ${fmt(maxStep, 3)} down ${fmt(maxDown, 3)}, settled ${settled}, over-rev refused ${refused}`);
  }
  return { name: 'Manual upshift / downshift rpm continuity and clutch cut', pass, detail: out.join('\n') };
}

/** 4. At the same entry speed and lock, pulling the handbrake swings the tail: more rear slip angle and more yaw rate than a plain turn. */
function handbrakeTurn() {
  const out = []; let pass = true;
  for (const name of ARCHETYPES) {
    const run = (hb) => {
      const v = car(name), I = input();
      v.vx = 0; v.vz = 20; v.gear = 3; v.rpmN = rpmIn(v, 3);   // 72 km/h straight ahead
      let aR = 0, yaw = 0;
      for (let i = 0; i < 75; i++) {
        I.steer = 1; I.handbrake = hb && i < 45;
        stepVehicle(v, I, SURFACES.asphalt, DT);
        aR = Math.max(aR, Math.abs(v.alphaR)); yaw = Math.max(yaw, Math.abs(v.yaw));
      }
      return { aR: (aR * 180) / Math.PI, yaw };
    };
    const n = run(false), hb = run(true);
    const ok = hb.aR > n.aR * 1.2 && hb.yaw > n.yaw * 1.05;
    pass &&= ok;
    out.push(`${name}: rear slip ${fmt(n.aR, 1)}° → ${fmt(hb.aR, 1)}°, yaw rate ${fmt(n.yaw)} → ${fmt(hb.yaw)} rad/s`);
  }
  return { name: 'Handbrake turn-in: more rear slip and yaw than normal cornering', pass, detail: out.join('\n') };
}

/** 5. On a skidpad at a held speed, the cornering grip off asphalt drops by (1 − grip) × fTractionLossMult. */
function surfaces() {
  const out = []; let pass = true;
  const pad = (name, surf, mult) => {
    const v = car(name); if (mult !== undefined) v.h = { ...v.h, fTractionLossMult: mult };
    const I = input(); v.vz = 14; v.gear = 2; v.rpmN = rpmIn(v, 2);
    let peak = 0;
    for (let i = 0; i < 60 * 8; i++) {
      I.steer = 0.75; I.throttle = Math.max(0, Math.min(1, (14 - v.vLong) * 0.6));
      stepVehicle(v, I, surf, DT);
      if (i > 60 * 3) peak = Math.max(peak, Math.abs(v.aLatF));
    }
    return peak;
  };
  for (const name of ARCHETYPES) {
    const a = pad(name, SURFACES.asphalt);
    for (const s of ['cobblestone', 'wet', 'dirt']) {
      const b = pad(name, SURFACES[s]), want = surfaceGrip(HANDLING[name], SURFACES[s]), got = b / a;
      const ok = got < 1.0001 && Math.abs(got - want) < 0.1;
      pass &&= ok;
      if (s === 'dirt' || !ok) out.push(`${name} ${s}: lateral ${fmt(a)} → ${fmt(b)} m/s² (×${fmt(got)}, expected ×${fmt(want)})`);
    }
  }
  // the multiplier itself: a car that minds the surface twice as much loses more on dirt
  const a = pad('LANDYACHT', SURFACES.asphalt), soft = pad('LANDYACHT', SURFACES.dirt, 0.5) / a, hard = pad('LANDYACHT', SURFACES.dirt, 1.5) / a;
  const ok = hard < soft - 0.1;
  pass &&= ok;
  out.push(`fTractionLossMult 0.5 → ×${fmt(soft)} grip on dirt, 1.5 → ×${fmt(hard)}`);
  return { name: 'Off-asphalt surfaces reduce cornering grip by fTractionLossMult', pass, detail: out.join('\n') };
}

/** 6. Reverse at a standstill: a held brake selects it and backs the car up, the throttle takes it back to first and drives on.
 *  The same for an AI driver, who keeps out of reverse while driving forward (noReverse) but must still get out of it after backing away. */
function reverseGear() {
  const out = []; let pass = true;
  for (const ai of [false, true]) {
    const v = car('MUSCLE'), I = input(); v.driver = ai ? {} : 'player';
    v.noReverse = false; I.brake = 1;                                            // hold the brake: reverse, then backwards
    for (let i = 0; i < 90; i++) stepVehicle(v, I, SURFACES.asphalt, DT);
    const inRev = v.gear === -1, backV = -v.vLong;
    I.brake = 0; I.throttle = 1; v.noReverse = ai;                               // now forward (the AI flags noReverse)
    let t = 0; for (; t < 240 && !(v.gear >= 1 && v.vLong > 1); t++) stepVehicle(v, I, SURFACES.asphalt, DT);
    const ok = inRev && backV > 0.5 && v.gear >= 1 && v.vLong > 1;
    pass &&= ok;
    out.push(`${ai ? 'AI driver' : 'player'}: brake held → gear ${inRev ? 'R' : v.gear}, backing at ${fmt(backV, 1)} m/s; throttle → gear ${v.gear}, forward ${fmt(v.vLong, 1)} m/s after ${t} ticks`);
  }
  return { name: 'Reverse in and out at a standstill (player and AI)', pass, detail: out.join('\n') };
}

const bodySlip = (v) => { const fx = Math.sin(v.heading), fz = Math.cos(v.heading); return (Math.abs(Math.atan2(v.vx * fz - v.vz * fx, Math.abs(v.vx * fx + v.vz * fz))) * 180) / Math.PI; };
const rolling = (name, speed) => { const v = car(name); v.vz = speed; while (v.gear < v.d.n && speed > v.d.vGear[v.gear - 1] * 0.8) v.gear++; v.vLong = speed; v.rpmN = rpmIn(v, v.gear); return v; };
const GARAGE = Object.keys(HANDLING).filter((n) => n !== 'TANK' && n !== 'CHOPPER' && n !== 'ROADSTER');   // (bikes and tracks turn by their own rules)

/** 7. What a keyboard player does: full throttle and full lock held together, at every speed, dry and wet. The car corners; it does not slide or spin. */
function keyboardCorner() {
  const out = []; let pass = true;
  for (const surf of ['asphalt', 'wet']) for (const name of GARAGE) {
    let slip = 0, least = Infinity, after = 0;
    for (const kmh of [40, 60, 80, 110, 140]) {
      if (kmh > HANDLING[name].fInitialDriveMaxFlatVel * 0.95) continue;
      const v = rolling(name, kmh / 3.6), I = input(); I.throttle = 1; I.steer = 1;
      for (let i = 0; i < 240; i++) { stepVehicle(v, I, SURFACES[surf], DT); slip = Math.max(slip, bodySlip(v)); if (i === 120) least = Math.min(least, Math.abs(v.aLatF) / 9.81); }
      I.steer = 0; for (let i = 0; i < 90; i++) stepVehicle(v, I, SURFACES[surf], DT);   // and the wheel let go: straight again within a second and a half
      after = Math.max(after, Math.abs(v.yaw));
    }
    const ok = slip < 8 && after < 0.06 && least > 0.75 * 0.45 * HANDLING[name].fTractionCurveMax * surfaceGrip(HANDLING[name], SURFACES[surf]);
    pass &&= ok;
    if (!ok || ARCHETYPES.includes(name)) out.push(`${name} ${surf}: worst body slip ${fmt(slip, 1)}°, at least ${fmt(least)} g in the turn, ${fmt(after, 3)} rad/s left 1.5 s after letting go`);
  }
  return { name: 'Full throttle and full lock together: corners without sliding, straightens when let go', pass, detail: out.join('\n') };
}

/** 8. A handbrake slide comes back by itself once the keys are let go, and full lock in reverse does not swap the car's ends. */
function slideRecovery() {
  const out = []; let pass = true;
  for (const name of GARAGE) {
    const v = rolling(name, 20), I = input(); I.steer = 1; I.handbrake = true;
    for (let i = 0; i < 40; i++) stepVehicle(v, I, SURFACES.asphalt, DT);
    I.steer = 0; I.handbrake = false; let t = 0, worst = 0;
    for (; t < 300 && !(bodySlip(v) < 5 && Math.abs(v.yaw) < 0.15); t++) { stepVehicle(v, I, SURFACES.asphalt, DT); worst = Math.max(worst, bodySlip(v)); }
    const r = car(name), J = input(); J.brake = 1; let rev = 0;
    for (let i = 0; i < 360; i++) { if (i > 120) J.steer = 1; stepVehicle(r, J, SURFACES.asphalt, DT); if (Math.hypot(r.vx, r.vz) > 1) rev = Math.max(rev, bodySlip(r)); }
    const ok = t * DT < 2.5 && worst < 80 && rev < 25;
    pass &&= ok;
    if (!ok || ARCHETYPES.includes(name)) out.push(`${name}: slid to ${fmt(worst, 0)}°, straight again after ${fmt(t * DT, 1)} s; reversing on full lock ${fmt(rev, 0)}°`);
  }
  return { name: 'A handbrake slide recovers when let go; reversing on full lock does not swap ends', pass, detail: out.join('\n') };
}

export function runVehicleTests() {
  const res = [];
  for (const t of [restStability, topSpeed, manualShift, handbrakeTurn, surfaces, reverseGear, keyboardCorner, slideRecovery]) {
    try { res.push(t()); } catch (e) { res.push({ name: t.name, pass: false, detail: String(e?.stack || e) }); }
  }
  return res;
}
