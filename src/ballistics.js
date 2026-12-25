// What a bullet meets and what it does: heads, bodies, car windows and the drivers behind them.
import { Damage } from './cardamage.js';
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
const _b = new THREE.Vector3(), _w = new THREE.Vector3();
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
export function trace(g, officers, o, d, range) {
  let t = range * raycast(g.grid, o.x, o.y, o.z, o.x + d.x * range, o.y + d.y * range, o.z + d.z * range);
  t = Math.min(t, groundHit(o, d, t));
  const hit = { t, kind: null, target: null, head: false, lying: false };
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
    if (car === g.player.inCar || Math.abs(car.x - o.x) > range + 8 || Math.abs(car.z - o.z) > range + 8) continue;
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
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    for (const off of car.spec.offs) take(cylinder(o, d, car.x + fx * off, car.z + fz * off, car.spec.r * 0.85, belt + 0.3, hit.t, cy - 0.3), 'car', car);
    // the tyres stick out past the body: a shot that goes low meets the wheel first (a flat tyre is only rubber on the road, not worth a shot)
    if (car.flatTo && !car.spec.tank) {
      for (let i = 0; i < car.wheels.length; i++) {
        if (car.flatTo[i] >= 1) continue;
        car.wheelAt(i, _w);
        const k = sphere(o, d, _w.x, _w.y, _w.z, car.spec.wheelR * 1.12, hit.t);
        if (k < hit.t) { take(k, 'tyre', car); hit.wheel = i; }
      }
    }
  }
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

/** The crime of hurting, or killing (`dead`), somebody at (x, z). `who`: 'army', 'police' or anybody else. Their own man tells his station if he lives. */
export function harmed(g, victim, who, dead, x, z) {
  const kind = who === 'army' ? 'Army' : who === 'police' ? 'Police' : null;
  if (kind) g.wanted.crime('assault' + kind, { x, z, victim, told: !dead });
  else if (!dead) g.wanted.crime('assault', { x, z, victim });
  if (dead) g.wanted.crime(kind ? 'kill' + kind : 'murder', { x, z, victim });
}
/** A bullet that meets a car above the doors breaks the window it goes in by (cardamage.js). */
function throughGlass(car, hit) {
  const cy = car.group?.position.y || 0; if (!hit.d || hit.y - cy < 0.88 || car.wreck) return;
  const s = Math.sin(car.heading), c = Math.cos(car.heading), local = (x, z) => ({ x: x * c - z * s, z: x * s + z * c }), d = local(hit.d.x, hit.d.z), o = local(hit.x - hit.d.x * 1.5 - car.x, hit.z - hit.d.z * 1.5 - car.z);
  Damage.of(car)?.shot({ x: o.x, y: hit.y - hit.d.y * 1.5 - cy, z: o.z }, { x: d.x, y: hit.d.y, z: d.z });
}
/** A bullet of the player's has hit a vehicle: his fire, if it burns. Shooting at the police or the army is a crime of its own. */
function shotUp(g, car) {
  car.hurtByPlayer = true; car.crewed = !!(car.police || car.army) && !!car.driver && car.driver !== 'player';
  if (car.crewed) g.wanted.crime('shotAtPolice', { x: car.x, z: car.z, told: true });
}

/** Apply a bullet hit. */
export function apply(g, combat, hit, damage) {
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
    throughGlass(t, hit);
    const who = t.army ? 'army' : t.police ? 'police' : null, man = (t.driverId ??= { life: 0 });   // (the man is the victim, not the car)
    t.driverHp = (t.driverHp ?? 100) - harm;
    if (t.driverHp <= 0) killDriver(g, t, hitInfo(null, hit, damage));
    else if (t.driver?.cruise) t.driver.cruise = 18; // wounded: floors it
    harmed(g, man, who, t.driverHp <= 0, t.x, t.z);
  } else if (hit.kind === 'heli') {
    g.wanted.crime('shotAtHeli', { told: true });
    g.response.hitHeli(t, damage);
  } else if (hit.kind === 'tyre') {
    if (t.puncture(hit.wheel)) popTyre(g, t, hit.wheel, hit.d);
    t.health = Math.max(0, t.health - (damage * 0.03) / Math.sqrt(t.mass));
    shotUp(g, t);
  } else {
    throughGlass(t, hit);
    t.health = Math.max(0, t.health - (damage * 0.11) / Math.sqrt(t.mass));
    shotUp(g, t);
  }
}
