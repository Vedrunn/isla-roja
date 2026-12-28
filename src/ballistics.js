// What a bullet meets and what it does: heads, bodies, car windows and the drivers behind them.
import { ROUNDS, aimAt, shoot, shootTyre, wheelHit } from './carhits.js';
import * as THREE from 'three';
import { raycast } from './world.js';
import { FAILS } from './missions.js';
import { clamp } from './util.js';
import { now } from './deaths.js';
import { ground } from './ground.js';
import { footing } from './anim.js';

FAILS.courier = ['COURIER DOWN', 'You killed the man you were following.'];

const HEAD_Y = 1.66;   // height of a standing head
const HEAD_R = 0.17;
const NECK_Y = 1.52;   // the body ends here, the head begins
const LETHAL = 1000;

/** Distance along a ray to an upright cylinder standing on the ground (its foot at height `y0`), or Infinity. */
function cylinder(o, d, cx, cz, r, h, max, y0 = 0) {
  const ox = o.x - cx, oz = o.z - cz, a = d.x * d.x + d.z * d.z;
  if (a < 1e-8) return Infinity;
  const b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, disc = b * b - a * c;
  if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0 || t > max) return Infinity;
  const y = o.y + d.y * t;
  return y >= y0 && y <= y0 + h ? t : Infinity;
}
function sphere(o, d, cx, cy, cz, r, max) {
  const x = o.x - cx, y = o.y - cy, z = o.z - cz;
  const b = x * d.x + y * d.y + z * d.z, c = x * x + y * y + z * z - r * r, disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t >= 0 && t <= max ? t : Infinity;
}

/** Where the head of a car's driver is, in the world. null if the car has no visible seat. */
export function driverHead(car) {
  const body = car.seat?.children[0];
  if (!body) return null;
  const x = body.position.x, z = body.position.z - 0.05, c = Math.cos(car.heading), s = Math.sin(car.heading);
  return { x: car.x + x * c + z * s, y: (car.group?.position.y || 0) + body.position.y + 1.64 * body.scale.y, z: car.z - x * s + z * c }; // (the car stands on the terrain)
}

// What a lying body is made of, for a bullet: spheres on the joints of the skeleton as it lies (the pose deaths.js gives it).
// [bone, radius, lift along the bone, head?]
const BODY = [['Head', 0.14, 0.1, true], ['Chest', 0.2, 0.14, false], ['Spine', 0.19, 0.05, false], ['Hips', 0.19, 0, false], ['LeftThigh', 0.12, 0.1, false], ['RightThigh', 0.12, 0.1, false],
  ['LeftShin', 0.1, 0.12, false], ['RightShin', 0.1, 0.12, false], ['LeftUpperArm', 0.08, 0.1, false], ['RightUpperArm', 0.08, 0.1, false]];
const _b = new THREE.Vector3();
/** Distance to the first part of a body lying on the ground (a Death in progress or finished) that a ray meets, and whether it was the head. */
function lyingBody(o, d, death, max) {
  const dx = death.bx - o.x, dz = death.bz - o.z;
  if (dx * dx + dz * dz > (max + 3) * (max + 3) || sphere(o, d, death.bx, 0.4, death.bz, 1.7, max) === Infinity) return null;
  death.group.updateMatrixWorld(true);
  let best = null;
  for (const [name, r, lift, head] of BODY) {
    const bone = death.human.bones[name]; if (!bone) continue;
    _b.set(0, lift, 0).applyMatrix4(bone.matrixWorld);
    const k = sphere(o, d, _b.x, _b.y, _b.z, r, best ? best.t : max);
    if (k !== Infinity) best = { t: k, head };
  }
  return best;
}

/** Where a ray first goes into the ground (the terrain, hills and all), up to `max` metres along it. */
function groundHit(o, d, max) {
  const STEP = 1.5;
  let prev = 0, above = o.y - ground.y(o.x, o.z);
  if (above < 0) return 0;
  for (let t = STEP; ; t += STEP) {
    const k = Math.min(t, max), a = o.y + d.y * k - ground.y(o.x + d.x * k, o.z + d.z * k);
    if (a < 0) { // in between: narrow it down
      let lo = prev, hi = k;
      for (let n = 0; n < 6; n++) { const m = (lo + hi) / 2; if (o.y + d.y * m - ground.y(o.x + d.x * m, o.z + d.z * m) < 0) hi = m; else lo = m; }
      return hi;
    }
    if (k >= max) return max;
    prev = k;
  }
}

/** First thing a ray meets. Returns { t, kind, target, head, lying }. Windows do not stop bullets. */
export function trace(g, officers, o, d, range, skip = null) {
  let t = range * raycast(g.grid, o.x, o.y, o.z, o.x + d.x * range, o.y + d.y * range, o.z + d.z * range);
  t = Math.min(t, groundHit(o, d, t));
  const hit = { t, kind: null, target: null, head: false, lying: false, on: null, rim: false };   // (on: what of a car it met, carhits.js)
  const take = (k, kind, target, head = false, lying = false) => { if (k < hit.t) Object.assign(hit, { t: k, kind, target, head, lying }); };
  const person = (kind, q) => {
    if (Math.abs(q.x - o.x) > hit.t + 1 || Math.abs(q.z - o.z) > hit.t + 1) return;
    const y0 = footing(q.x, q.z); // he stands on the terrain (and on the kerb), not at sea level
    take(sphere(o, d, q.x, y0 + HEAD_Y, q.z, HEAD_R, hit.t), kind, q, true);
    take(cylinder(o, d, q.x, q.z, 0.36, NECK_Y, hit.t, y0), kind, q);
  };
  const lying = (kind, q) => { const k = q.death && !q.death.gone ? lyingBody(o, d, q.death, hit.t) : null; if (k) take(k.t, kind, q, k.head, true); };
  for (const c of officers.list) { if (c.mode !== 'down') person('officer', c); else lying('officer', c); }
  for (const q of g.peds.list) if (q.b) { if (!q.down) person('ped', q); else lying('ped', q); }
  for (const h of g.response.helis) if (h.mode !== 'wreck') take(sphere(o, d, h.x, h.y, h.z, 4.2, hit.t), 'heli', h);
  for (const car of g.cars) {
    if (car === g.player.inCar || car === skip || Math.abs(car.x - o.x) > hit.t + 8 || Math.abs(car.z - o.z) > hit.t + 8) continue;
    const head = driverHead(car);
    // metal reaches up to the window line; above it there is only glass
    const cy = car.group?.position.y || 0; // the car stands on the terrain
    const belt = head ? head.y - 0.28 - cy : car.spec.len > 7 ? 2.9 : 1.15;
    if (head && car.driver && car.driver !== 'player') {
      // only what shows above the doors can be hit
      const exposed = (k) => (o.y + d.y * k >= cy + belt - 0.03 ? k : Infinity);
      take(exposed(sphere(o, d, head.x, head.y, head.z, 0.19, hit.t)), 'driver', car, true);
      take(exposed(sphere(o, d, head.x, head.y - 0.36, head.z, 0.25, hit.t)), 'driver', car);
    }
    // its own shape: a round over the bonnet or under the sill goes on its way. (Its driver behind the glass is not saved by the pillar in between, but the round leaves its holes)
    const w = wheelHit(car, o, d, hit.t), tyre = w && !(car.spec.bike && w.rim) ? { t: w.t, i: w.i, rim: w.rim } : null;   // (the wheels: what of them shows under the wing. Between a bike's spokes there is nothing to hit)
    const on = aimAt(car, o, d, hit.t + 0.6), mine = hit.kind === 'driver' && hit.target === car; if (mine) hit.on = null;
    if (on) { if (mine) { if (on.p && on.t < hit.t && o.y + d.y * on.t < cy + belt - 0.08) take(on.t, 'car', car); hit.on = on; if (hit.kind === 'driver') { if (on.t > hit.t) on.p = null; on.panes = on.panes.filter((q) => q.t < hit.t); } } else if (on.p && on.t < hit.t) { take(on.t, 'car', car); hit.on = on; } else if (!on.p && on.panes.length && on.panes[0].t < hit.t) (hit.through ??= []).push(on); }
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    if (on === undefined && !(tyre && car.spec.bike)) for (const off of car.spec.offs) take(cylinder(o, d, car.x + fx * off, car.z + fz * off, car.spec.r * 0.85, belt + 0.3, hit.t, cy - 0.3), 'car', car), hit.kind === 'car' && hit.target === car && (hit.on = null);
    if (tyre && tyre.t < hit.t) { take(tyre.t, 'tyre', car); hit.on = null; hit.wheel = tyre.i; hit.rim = tyre.rim; }
  }
  if (hit.through) hit.through = hit.through.filter((q) => q.panes[0].t < hit.t);   // (in by one window and out by another, and on)
  hit.x = o.x + d.x * hit.t; hit.y = o.y + d.y * hit.t; hit.z = o.z + d.z * hit.t; hit.d = d; // where it landed, and which way it was going
  return hit;
}

/** What a hit did to a body, as deaths.js wants to hear it: which way he is pushed, how hard, where the wound is. Pellets of one blast add up. */
export function hitInfo(prev, hit, damage, kind = 'bullet') {
  const power = clamp(damage / 45, 0.25, 1.7) * (hit?.head ? 1.3 : 1);
  if (prev && now.t - prev.time < 0.12 && prev.kind === kind) { prev.power += power * 0.7; prev.head ||= !!hit?.head; return prev; }
  const d = hit?.d;
  return { kind, power, head: !!hit?.head, dx: d ? d.x : undefined, dz: d ? d.z : undefined, x: hit?.x, y: hit?.y, z: hit?.z, time: now.t };
}

/** A driver dies: the car rolls to a stop and can be taken. A man on a motorbike is thrown off it instead (riders.js). */
export function killDriver(g, car, info = null) {
  if (g.missions.courier && car === g.missions.courier.car) g.missions.end(false, 'courier');
  g.ais = g.ais.filter((a) => a.car !== car);
  g.police.remove(car);
  Object.assign(car, { driver: null, slumped: true, abandoned: true, crewed: false, traffic: false, siren: false, throttle: 0, brake: 0, steer: 0 });
  const body = car.seat?.children[0];
  const head = driverHead(car); if (head) g.fx?.hit(head.x, head.y - 0.1, head.z, { x: Math.sin(car.heading), y: 0.1, z: Math.cos(car.heading) }, 1, false);
  if (car.spec.bike) g.riders.fall(car, { dead: true, info, head: !!info?.head });
  else if (body) body.rotation.x = 0.45; // slumped over the wheel
}

/** A pedestrian is hurt. Returns true if that killed them. (Whose crime it is, if anybody's, is for the caller to say.) */
export function hurtPed(g, q, damage, info = null) {
  const power = clamp(damage / 45, 0.3, 1.3);
  if (q.dead) { q.death?.struck(info, true, power); return false; }               // a body on the ground is only hit again
  const lying = q.down && q.death && !q.death.gone;                              // knocked down and still on the ground: a kick or a bullet finds him there
  q.hp = (q.hp ?? 100) - damage;
  const dead = q.hp <= 0;
  if (lying) { q.hitInfo = null; q.death.struck(info, dead, power); }
  else if (!q.down || q.hitInfo) q.hitInfo = info || q.hitInfo || null;
  q.down = true; q.dead = dead; q.downT = dead ? 45 : lying ? Math.max(q.downT, q.death.eta() + 0.3) : 3;
  if (dead) g.places.drop(q.x, q.z, 8);
  return dead;
}

/** Wheel `i` of `car` bursts (a bullet, or a cop's): the bang, the hiss, rubber and dust off the rim, and a driver who lifts off. */
export function popTyre(g, car, i, dir = null) {
  const P = g.playerPos(), d = Math.hypot(car.x - P.x, car.z - P.z);
  g.sound.tyrePop?.(clamp(1.1 - d / 160, 0.12, 1));
  g.fx?.tyrePop?.(car, i, dir);
  if (car.driver && car.driver !== 'player' && car.driver.cruise && !car.police && !car.army) car.driver.cruise = Math.min(car.driver.cruise, 8); // limps away
  if (car.driver === 'player') { g.rig.shake = Math.max(g.rig.shake, 0.6); g.hud.toast('TYRE BLOWN', 'The car pulls to the flat side', true); }
}

/** Wheel `i` has a hole in it (`did` 'leak': its first; 'more'): bits of rubber, and the air goes. */
export function leakTyre(g, car, i, at, did) {
  g.crashfx?.rubber(at, at.d, 4);
  if (did !== 'leak') return; if (car.driver && car.driver !== 'player' && car.driver.cruise && !car.police && !car.army) car.driver.cruise = Math.min(car.driver.cruise, 11);
  if (car.driver === 'player') g.hud.toast('TYRE HIT', 'It is losing air', true);
}

/** Somebody's round, from `from` towards `to`, has found wheel `i`. */
export function hitTyre(g, car, i, gun, from, to) {
  car.wheelAt(i, _b); const x = to.x - from.x, z = to.z - from.z, l = Math.hypot(x, z) || 1, hit = { x: _b.x, y: _b.y, z: _b.z, wheel: i, rim: false, d: { x: x / l, y: 0, z: z / l } }, did = shootTyre(g, car, hit, gun);
  if (did === 'burst') popTyre(g, car, i, hit.d); else if (did) leakTyre(g, car, i, hit, did);
}

/** The crime of hurting, or killing (`dead`), somebody at (x, z). `who`: 'army', 'police' or anybody else. Their own man tells his station if he lives. */
export function harmed(g, victim, who, dead, x, z) {
  const kind = who === 'army' ? 'Army' : who === 'police' ? 'Police' : null;
  if (kind) g.wanted.crime('assault' + kind, { x, z, victim, told: !dead });
  else if (!dead) g.wanted.crime('assault', { x, z, victim });
  if (dead) g.wanted.crime(kind ? 'kill' + kind : 'murder', { x, z, victim });
}
/** A bullet of the player's has hit a vehicle: his fire, if it burns. Shooting at the police or the army is a crime of its own. */
function shotUp(g, car) {
  car.hurtByPlayer = true; car.crewed = !!(car.police || car.army) && !!car.driver && car.driver !== 'player';
  if (car.crewed) g.wanted.crime('shotAtPolice', { x: car.x, z: car.z, told: true });
}

/** Apply a bullet hit. */
export function apply(g, combat, hit, damage, gun = 'pistol') {
  if (hit.through) for (const on of hit.through) { shoot(g, on, gun, damage, hit.t); shotUp(g, on.car); }
  if (!hit.kind) return;
  const t = hit.target, harm = hit.head ? LETHAL : damage;
  combat.hitT = 0.12; combat.headshot = hit.head; g.sound.tick(hit.head);
  if (hit.kind === 'officer' || hit.kind === 'ped' || hit.kind === 'driver') g.fx?.hit(hit.x, hit.y, hit.z, hit.d, clamp(damage / 40, 0.3, 1.5), hit.head); // blood
  if (hit.kind === 'officer' && t.mode === 'down') {
    t.death?.struck(hitInfo(null, hit, damage), true, clamp(damage / 45, 0.3, 1.2));              // a body on the ground is only hit again
  } else if (hit.kind === 'officer') {
    combat.officers.damage(t, harm, hitInfo(t.hitInfo, hit, damage));
    harmed(g, t, t.soldier ? 'army' : 'police', t.mode === 'down', t.x, t.z);
  } else if (hit.kind === 'ped') {
    const was = t.dead, dead = hurtPed(g, t, harm, hitInfo(t.hitInfo, hit, damage));
    if (!was) harmed(g, t, null, dead, t.x, t.z);
  } else if (hit.kind === 'driver') {
    if (hit.on) shoot(g, hit.on, gun, damage, hit.t);
    const who = t.army ? 'army' : t.police ? 'police' : null, man = (t.driverId ??= { life: 0 });   // (the man is the victim, not the car)
    t.driverHp = (t.driverHp ?? 100) - harm;
    if (t.driverHp <= 0) killDriver(g, t, hitInfo(null, hit, damage));
    else if (t.driver?.cruise) t.driver.cruise = 18; // wounded: floors it
    harmed(g, man, who, t.driverHp <= 0, t.x, t.z);
  } else if (hit.kind === 'heli') {
    g.wanted.crime('shotAtHeli', { told: true });
    g.response.hitHeli(t, damage);
  } else if (hit.kind === 'tyre') {
    const did = shootTyre(g, t, hit, gun); if (did === 'burst') popTyre(g, t, hit.wheel, hit.d); else if (did) leakTyre(g, t, hit.wheel, hit, did);
    t.health = Math.max(0, t.health - (damage * 0.03) / Math.sqrt(t.mass));
    shotUp(g, t);
  } else {
    if (hit.on) shoot(g, hit.on, gun, damage, hit.t); else { g.crashfx?.spall(hit, { x: -hit.d.x, y: 0.2, z: -hit.d.z }, 'steel', null, 0.9); g.sound.impacts?.strike?.('metal', (ROUNDS[gun] || ROUNDS.pistol).snd, hit, 0.8); }   // (a bike, a tank)
    t.health = Math.max(0, t.health - (damage * 0.11) / Math.sqrt(t.mass));
    shotUp(g, t);
  }
}
