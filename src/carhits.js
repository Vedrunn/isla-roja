// What a bullet, a fist, a boot or a blade does to a car. Whoever strikes finds out here exactly what he meets (aimAt: the car's own triangles, physics/hits.js) and tells how: the mark is left there
// (physics/marks.js), the window, lamp, panel or tyre behind it takes its harm (cardamage.js, car.js pierce), and what flies off and what is heard fits the thing that was struck.
//   sheet metal   a bullet goes through: a hole with the paint chipped off round it, a ragged one where several met; at a flat angle it only ploughs a groove
//   chrome        thick and hard: a pistol's lead splashes on it and leaves a ding, a rifle goes through; no paint to lose
//   glass         toughened side windows burst, the laminated windscreen stars where it is hit, crazes, and falls in at last. Lamps break
//   fists         a smear in the polish; only a hard blow leaves the shallowest of dents, and many of them never a deep one
//   boots         a black scuff and a dent that deepens a little each time; a door's catch gives in the end
//   the machete   a cut along the way the edge went: the paint down to bare metal, a slit where the strong cut landed. No holes, no dents
//   tyres         a pistol's hole leaks for seconds, a rifle's faster, buckshot and a full cut burst it; one already flat is torn up (car.js)
import * as THREE from 'three';
import { Damage } from './cardamage.js';
import { rayCar } from './physics/hits.js';
import { KIND } from './physics/marks.js';
import { clamp } from './util.js';

const rnd = (a, b) => a + Math.random() * (b - a);
/** r: the hole it makes in sheet metal (m, a little larger than life, or nobody would see it from where the camera is), bite: how thick a metal it goes through, leak: the air a tyre loses by it, of the whole a second, snd: whose hits are heard (assets/audio/hits). */
export const ROUNDS = {
  pistol: { r: 0.0066, bite: 1, leak: 0.16, snd: 'BER' }, revolver: { r: 0.0064, bite: 1.2, leak: 0.2, snd: 'C96' }, smg: { r: 0.0078, bite: 0.9, leak: 0.17, snd: 'TOM' }, shotgun: { r: 0.0056, bite: 0.7, leak: 0.3, snd: 'REM' },
  rifle: { r: 0.007, bite: 1.9, leak: 0.42, snd: 'AK47' }, sniper: { r: 0.0074, bite: 3, leak: 1.6, snd: 'K98' },
};
const INV = new THREE.Matrix4(), O = new THREE.Vector3(), D = new THREE.Vector3(), P = new THREE.Vector3(), N = new THREE.Vector3(), W = new THREE.Vector3();

/** Is it a car whose own shape can be hit? (Bikes, and every car until the crash data has arrived: no.) */
const shaped = (car) => (car.spec.bike ? null : Damage.of(car));
/** Can the ray o + d t (t < max) come near the car at all? */
function passes(car, o, d, max) {
  const x = car.x - o.x, z = car.z - o.z, l = d.x * d.x + d.z * d.z, t = l > 1e-6 ? clamp((x * d.x + z * d.z) / l, 0, max) : 0, r = car.reach + 0.35; return (x - d.x * t) ** 2 + (z - d.z * t) ** 2 < r * r;
}
/**
 * What the ray meets on `car` before `max`: { car, dmg, t, p, n, kit, part, piece, panes, ... (physics/hits.js rayCar), d: the ray in the car's frame, at, out: the spot and the way out of the metal in the
 * world }, null if it goes past, or undefined if this car's shape is not known.
 */
export function aimAt(car, o, d, max, solid = false) {
  if (!passes(car, o, d, max)) return null; const dmg = shaped(car); if (!dmg) return undefined; if (car.offView) car.place();
  car.body.updateWorldMatrix(true, false); INV.copy(car.body.matrixWorld).invert(); O.set(o.x, o.y, o.z).applyMatrix4(INV); D.set(d.x, d.y, d.z).transformDirection(INV); const h = rayCar(dmg, O, D, max, solid); if (!h) return null;
  h.car = car; h.dmg = dmg; h.d = [D.x, D.y, D.z]; h.at = { x: o.x + d.x * h.t, y: o.y + d.y * h.t, z: o.z + d.z * h.t }; h.out = h.n ? outward(car, h.n, h.back) : null; return h;
}
function outward(car, n, back) { N.set(...n).transformDirection(car.body.matrixWorld); const s = back ? -1 : 1; return { x: N.x * s, y: N.y * s, z: N.z * s }; }
/** Which lamp is at a spot of the car: 0, 1 front left and right, 2, 3 rear. */
const lampAt = (p) => (p[2] > 0 ? 0 : 2) + (p[0] < 0 ? 1 : 0);
const world = (car, p) => { P.set(...p).applyMatrix4(car.body.matrixWorld); return P; };

const WH = { t: 0, i: -1, rim: false };
/** Which wheel the ray meets first, as the drum it is: { t, i, rim: the steel in the middle of it, not the rubber }, or null. */
export function wheelHit(car, o, d, max) {
  if (!car.flat || car.spec.tracked || !passes(car, o, d, max)) return null; let best = max, at = -1, rim = false; const sx = Math.cos(car.heading), sz = -Math.sin(car.heading), R = car.spec.wheelR, half = car.spec.bike ? 0.07 : 0.11;   // (the axle's way)
  for (let i = 0; i < car.wheels.length; i++) {
    if (car.lost[i]) continue; car.wheelAt(i, W); const x = o.x - W.x, y = o.y - W.y, z = o.z - W.z, a = x * sx + z * sz, da = d.x * sx + d.z * sz, px = x - sx * a, pz = z - sz * a, dx = d.x - sx * da, dz = d.z - sz * da;
    if (Math.abs(da) > 1e-5) { const t = ((a > 0 ? half : -half) - a) / da; if (t > 0 && t < best) { const r = Math.hypot(px + dx * t, y + d.y * t, pz + dz * t); if (r < R * 1.03) { best = t; at = i; rim = r < R * 0.58; } } }          // its side
    const A = dx * dx + dz * dz + d.y * d.y, B = px * dx + pz * dz + y * d.y, C = px * px + pz * pz + y * y - R * R, q = B * B - A * C; if (q > 0 && A > 1e-8) { const t = (-B - Math.sqrt(q)) / A; if (t > 0 && t < best && Math.abs(a + da * t) < half) { best = t; at = i; rim = false; } }   // its tread
  }
  if (at < 0) return null; WH.t = best; WH.i = at; WH.rim = rim; return WH;
}

/** A round of `gun` into a tyre: it leaks, bursts, or, flat already, is torn. Returns true if the driver has something to feel. */
export function shootTyre(g, car, hit, gun = 'pistol') {
  const G = ROUNDS[gun] || ROUNDS.pistol, i = hit.wheel; if (hit.rim) { g.crashfx?.spall(hit, hit.d, 'steel', null, 0.8); g.sound.impacts?.strike?.('metal', G.snd, hit, 0.8); if (G.bite < 1.5 || Math.random() < 0.5) return null; }   // (a steel wheel stops a pistol)
  const did = car.pierce(i, G.leak * rnd(0.8, 1.25)); if (did === null) g.crashfx?.rubber(hit, hit.d, 5); return did;
}

/** The marks and the harm of one round of `gun` (ROUNDS) that has met `on` (from aimAt), `damage` as in WEAPONS. `far`: how far it has flown. */
export function shoot(g, on, gun = 'pistol', damage = 34, far = 0) {
  const { car, dmg } = on, G = ROUNDS[gun] || ROUNDS.pistol, d = on.d, fx = g.crashfx, snd = g.sound.impacts; let bite = G.bite * (gun === 'shotgun' ? clamp(1.3 - far / 22, 0.25, 1.2) : 1), glass = false;
  if (car.wreck) { if (on.p) { fx?.spall(on.at, on.out, 'steel', null, 0.8); snd?.strike?.('metal', G.snd, on.at, 0.8); } return; }
  for (const w of on.panes) { // through a window
    const front = w.name === 'windscreen', cos = Math.abs(w.n[0] * d[0] + w.n[1] * d[1] + w.n[2] * d[2]); if (front) dmg.mark({ k: KIND.star, p: w.p, n: w.n, d: [1, 0, 0], r: G.r * rnd(0.9, 1.2), l: rnd(0.07, 0.13) * (0.7 + 0.3 * Math.min(2, G.bite)), s: rnd(0.4, 1) });
    const got = dmg.pane(w.name, front ? damage * rnd(1.3, 1.8) : 999); if (got === 'star' || got === 'crazed') { const at = world(car, w.p); fx?.spall(at, outward(car, w.n, false), 'glass', null, 0.6); snd?.strike?.('glass', G.snd, at, 0.7); } glass = true; bite *= cos < 0.3 ? 0.6 : 0.92;
  }
  if (car.spec.tracked) { if (on.p) { dmg.mark({ k: KIND.splat, p: on.p, n: on.n, d, r: G.r * rnd(0.6, 0.9), s: rnd(0.2, 0.6) }); fx?.spall(on.at, on.out, 'steel', null, 1); snd?.strike?.('metal', G.snd, on.at, 0.9); } return; }   // (armour: the lead splashes on it)
  if (!on.p) return; const inside = on.panes.length > 0, cos = Math.abs(on.n[0] * d[0] + on.n[1] * d[1] + on.n[2] * d[2]), lamp = on.kit === 5 || on.kit === 6 || on.glass;
  if (inside && !on.back) return;                                           // (it has ended up in the seats)
  if (on.back) { if (on.kit < 2 && bite > 0.85 && Math.random() < 0.55) dmg.mark({ k: KIND.hole, p: on.p, n: on.n, d, r: G.r * rnd(1.05, 1.4), s: rnd(0.4, 0.7) }); return; }   // out again on the far side, the edges torn outwards
  dmg.wear(on.part, damage);
  if (lamp) { if (dmg.smash(lampAt(on.p))) { snd?.strike?.('glass', G.snd, on.at, 0.8); return; } if (on.glass) return; }
  const hard = on.kit === 3, s = { p: on.p, n: on.n, d };
  if (on.kit === 4) return;
  if (cos < 0.2 && bite < 3.2) dmg.mark({ ...s, k: KIND.gouge, r: rnd(0.0024, 0.0036), l: rnd(0.025, 0.05), s: cos > 0.12 && !hard ? rnd(0.5, 0.8) : 0.2 });
  else if (bite > (hard ? 1.6 : 0.55)) { dmg.mark({ ...s, k: KIND.hole, r: G.r * rnd(0.9, 1.12) * (hard ? 1.1 : 1), q: clamp((1 / Math.max(cos, 0.3) - 1) * 0.42, 0, 1), s: rnd(0.08, 0.35) }); if (gun !== 'shotgun' || Math.random() < 0.2) dmg.mark({ ...s, k: KIND.dent, r: rnd(0.035, 0.05), q: rnd(0.03, 0.06), s: 0, cap: 0.22 }); }
  else dmg.mark({ ...s, k: KIND.splat, r: G.r * rnd(0.6, 0.8), s: rnd(0.2, 0.6) });
  if (on.p[2] > car.spec.len / 2 - 0.75 && Math.abs(on.p[0]) < 0.5 && on.p[1] > 0.35 && on.p[1] < 0.95 && d[2] < -0.5 && bite > 0.8 && !glass && Math.random() < 0.3) dmg.hole();
  fx?.spall(on.at, on.out, hard ? 'steel' : 'paint', car, gun === 'shotgun' ? 0.45 : 0.8 + 0.2 * G.bite); snd?.strike?.('metal', G.snd, on.at, gun === 'shotgun' ? 0.5 : 1);
}
/** Somebody else's round at a car, from (x, y, z): it meets it wherever it does. */
export function strayRound(g, car, x, y, z, gun = 'pistol', damage = 30) {
  const s = car.spec, c = Math.cos(car.heading), k = Math.sin(car.heading), u = rnd(-0.36, 0.36) * s.wid, v = rnd(-0.42, 0.42) * s.len, tx = car.x + u * c + v * k, tz = car.z - u * k + v * c, ty = (car.group?.position.y || 0) + rnd(0.45, 1.25), dx = tx - x, dy = ty - y, dz = tz - z, l = Math.hypot(dx, dy, dz) || 1;
  const on = aimAt(car, { x, y, z }, { x: dx / l, y: dy / l, z: dz / l }, l + 3); if (on) shoot(g, on, gun, damage, l); return on;
}

/** How a blow of each move is dealt: with what, and how hard for a car (0..1.3). */
export const BLOWS = {
  jab: ['fist', 0.4, 1], cross: ['fist', 0.65, -1], hook: ['fist', 0.75, 1], hook_r: ['fist', 0.75, -1], overhand: ['fist', 1, -1], uppercut: ['fist', 0.7, -1], kick: ['boot', 1, -1], roundhouse: ['boot', 1.25, -1],
  slash: ['blade', 0.6, -1], backslash: ['blade', 0.55, -1], chop: ['blade', 0.85, -1], heavy: ['blade', 1.2, -1],
};
/** A blow `id` (melee.js MOVES) has landed on a car at `on` (from aimAt, solid); a blade's cut runs `way` (in the car's frame) for `len` metres. Returns what it struck: 'glass', 'chrome', 'metal'. */
export function strike(g, on, id, way = null, len = 0.2) {
  const [what, power] = BLOWS[id] || BLOWS.cross, { car, dmg } = on, fx = g.crashfx, snd = g.sound.impacts, w = on.panes[0], first = w && (!on.p || w.t < on.t + 1e-3) ? w : null, burnt = !!car.wreck; car.hurtByPlayer = true;
  rock(car, on, what === 'boot' ? power : what === 'fist' ? power * 0.35 : power * 0.3);
  if (first && !burnt) { // a window
    const front = first.name === 'windscreen', at = world(car, first.p), out = outward(car, first.n, false), harm = what === 'fist' ? 30 * power + 8 : what === 'boot' ? 58 * power : 62 * power;
    if (front) { if (what === 'blade') dmg.mark({ k: KIND.line, p: first.p, n: first.n, d: way || [1, 0, 0], r: 0.0016, l: len * 0.5, s: 0.5 + 0.4 * power }); if (what !== 'fist' || power > 0.6) dmg.mark({ k: KIND.star, p: first.p, n: first.n, d: [1, 0, 0], r: 0.004 + 0.003 * power, l: 0.07 + 0.08 * power, s: 0.3 + 0.5 * power }); }
    const got = dmg.pane(first.name, harm); fx?.spall(at, out, 'glass', null, got === 'whole' ? 0.15 : 0.7 * power); if (got !== 'gone') snd?.strike?.('glass', 'MCH', at, 0.35 + 0.35 * power, got === 'whole'); return 'glass';
  }
  if (!on.p) return null; const s = { p: on.p, n: on.n, d: way || on.d }, chrome = on.kit === 3, lamp = on.kit === 5 || on.kit === 6 || on.glass;
  if (burnt || car.spec.tracked) { if (!burnt && what !== 'fist') dmg.mark({ ...s, k: KIND.scuff, r: 0.02, l: what === 'boot' ? 0.06 : len * 0.4, s: 0.4, q: 0.3 }); if (what === 'blade') fx?.spall(on.at, on.out, 'blade', null, 0.7); hitSound(g, what, on.at, power, true); return 'metal'; }
  if (lamp && what !== 'fist' ? true : lamp && power > 0.6) { if (dmg.smash(lampAt(on.p))) { dmg.wear(on.part, 20); return 'glass'; } }
  if (what === 'fist') {
    dmg.mark({ ...s, k: KIND.scuff, r: rnd(0.028, 0.036), l: rnd(0.034, 0.046), s: 0.25 + 0.3 * power, q: 0.08 }); dmg.wear(on.part, 8 * power);
    if (power > 0.6 && !chrome && on.kit !== 2) dmg.mark({ ...s, k: KIND.dent, r: rnd(0.05, 0.062) + 0.012 * power, q: 0.03 + 0.055 * power, s: 0.05, cap: 0.22 });   // (a millimetre or two; never more than six)
  } else if (what === 'boot') {
    dmg.mark({ ...s, k: KIND.scuff, r: rnd(0.035, 0.045), l: rnd(0.06, 0.09), s: 0.45 + 0.3 * power, q: 0.75 }); dmg.wear(on.part, 46 * power);
    if (on.kit !== 2) dmg.mark({ ...s, k: KIND.dent, r: (chrome ? 0.07 : rnd(0.1, 0.12)) + 0.015 * power, q: (chrome ? 0.06 : 0.19) * power, s: chrome ? 0 : 0.22 * power, cap: chrome ? 0.2 : 0.55 });
    if (/^hood|^trunk/.test(on.part) || power > 1.1) fx?.spall(on.at, on.out, 'dust', car, 0.5);
  } else {
    const deep = clamp(power - 0.25 + rnd(-0.1, 0.1), 0.1, 1); dmg.mark({ ...s, k: KIND.slash, r: (chrome ? 0.001 : 0.0016) + 0.0012 * power, l: len * 0.5, s: chrome ? 0.15 : deep }); dmg.wear(on.part, 22 * power);
    if (on.kit !== 2) fx?.spall(on.at, on.out, chrome ? 'blade' : 'cut', car, 0.4 + 0.6 * power);
  }
  hitSound(g, what, on.at, power, chrome); return chrome ? 'chrome' : 'metal';
}
/** What a blow on a car's metal sounds like: a blade rings, a boot booms on the sheet (the lightest of the crash sounds, a good deal quieter), a fist is a dull knock. */
function hitSound(g, what, at, power, hard) {
  if (what === 'blade') { g.sound.impacts?.strike?.(hard ? 'metal' : 'sheet', 'MCH', at, 0.55 + 0.35 * power); return; }
  g.crashfx?.play?.('Crash_1_Tap', at.x, at.z, what === 'boot' ? 0.16 + 0.14 * power : 0.05 + 0.06 * power, { rate: what === 'boot' ? rnd(0.86, 0.96) : rnd(0.74, 0.84) }, 0.05);
}
/** The car gives on its springs as it is struck. */
function rock(car, on, k) { const S = car.susp; if (!S?.on || !on.p || car.offView) return; const d = on.d, h = on.p[1] - 0.45, m = 0.16 * k / Math.max(0.7, car.mass); S.kick(0, -d[2] * m * (0.4 + h), d[0] * -m * (0.4 + h) * 1.6); }
/** A blade into a tyre. */
export function cutTyre(g, car, i, at, dir, id) { const power = BLOWS[id]?.[1] || 0.6, did = car.pierce(i, power > 1 ? 1.3 : 0.18 + 0.4 * power * Math.random()); g.crashfx?.rubber(at, dir, 4 + 6 * power); return did; }
