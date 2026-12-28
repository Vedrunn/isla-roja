// The heavy end of the state's answer (what each star brings is in wantedconfig.js RESPONSE): helicopters, the army's vehicles and soldiers. Like the police
// they go by what they see and by where you were last known (wanted.js). Also: wrecks smoke, and explosions hurt whatever is near them.
import { strayRound } from './carhits.js';
import * as THREE from 'three';
import { raycast } from './world.js';
import { ground } from './ground.js';
import { hurtPed } from './ballistics.js';
import { clamp, dist, angleWrap } from './util.js';
import { now } from './deaths.js';
import { burnOut } from './wreck.js';
import { BURN_TIME } from './carfire.js';
import { blastTrees } from './foliage.js';
import { buildCheyenne } from './vehmodels.js';

const _top = [];
/** The highest thing within `r` m of (x, z): the ground (eight samples round it) or the top of a solid building. Helicopters keep above this, so none flies into a hill or a roof. */
export function topAt(grid, x, z, r = 30) {
  let top = ground.y(x, z);
  for (let a = 0; a < 8; a++) { const t = (a * Math.PI) / 4; top = Math.max(top, ground.y(x + Math.cos(t) * r, z + Math.sin(t) * r)); }
  grid.query(x - r, z - r, x + r, z + r, _top);
  for (const b of _top) if (!b.small && b.h > top && b.h < 400) top = b.h;
  return top;
}

const HELI_HP = 110, GUNSHIP_HP = 170; // (a magazine or two brings one down: they used to take four or five)
const ARMY = { truck: 'armytruck', jeep: 'jeep', tank: 'tank' };

const mats = {};
const M = (color, o = {}) => { const k = color + JSON.stringify(o); return (mats[k] ??= new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.2, ...o })); };

/** A helicopter (the Cheyenne; the box-built one below only if the model file did not load): white and blue for the police, olive drab for the army (`paint`: the ones at the airport). */
export function buildHeli(army, paint = null) {
  { const c = buildCheyenne(undefined, undefined, !army && !paint); if (c) return c; }   // the AH-56 Cheyenne from Blender (vehmodels.js): olive for the army's gunship and the ones at the airport, white and blue for the police
  const g = new THREE.Group();
  const body = paint?.body ?? (army ? '#4a5a2c' : '#f1efe8'), trim = paint?.trim ?? (army ? '#394622' : '#1f4f9a'), dark = '#1c1f22';
  const glass = M('#1b2a33', { roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.85 });
  const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  put(new THREE.SphereGeometry(1, 16, 12).scale(1.35, 1.3, 3.0), M(body), 0, 0, 0);
  put(new THREE.SphereGeometry(1, 12, 10).scale(1.2, 1.0, 1.55), glass, 0, 0.28, 1.85);
  put(new THREE.BoxGeometry(1.5, 0.45, 2.6), M(trim), 0, -0.7, 0);
  put(new THREE.CylinderGeometry(0.2, 0.42, 5.6, 8).rotateX(Math.PI / 2), M(body), 0, 0.35, -5.0);
  put(new THREE.BoxGeometry(0.12, 1.7, 1.3), M(trim), 0, 1.05, -7.5);
  const tail = new THREE.Group(); tail.position.set(0.3, 1.15, -7.55); g.add(tail);
  for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.7, 0.14), M(dark)); b.rotation.x = r; tail.add(b); }
  put(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 8), M(dark), 0, 1.5, 0);
  const rotor = new THREE.Group(); rotor.position.y = 1.9; g.add(rotor);
  for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.05, 0.3), M(dark)); b.rotation.y = r; rotor.add(b); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4.9, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#111', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  disc.position.y = 1.92; g.add(disc);
  for (const x of [1.05, -1.05]) {
    put(new THREE.BoxGeometry(0.08, 0.08, 3.8), M(dark), x, -1.5, 0.2);
    for (const z of [-0.8, 1.2]) put(new THREE.BoxGeometry(0.06, 0.85, 0.06), M(dark), x * 0.95, -1.1, z);
    if (army) put(new THREE.BoxGeometry(0.28, 0.28, 1.5), M(dark), x * 1.15, -0.45, 1.1);
  }
  return { group: g, rotor, tail };
}

/** Turns the main rotor and the tail rotor / propeller of a helicopter `speed` (0..1) of full speed. A rotor of four blades looks like it turns backwards (or stands still) once a frame
 *  moves it by 45 degrees or more, which a slow frame does at full speed: the turn per frame is held under 30 degrees, which keeps it going round the right way at any frame rate. */
export function spinRotors(h, dt, speed) {
  h.rotor.rotation.y += Math.min(dt * 42 * speed, 0.5);
  h.tail.rotation[h.tailAxis || 'x'] += Math.min(dt * 50 * speed, 0.5);
}

export class Response {
  constructor(g) {
    this.g = g; this.helis = []; this.effects = []; this.shells = [];
    this.heliT = 6; this.refuel = false; this.armyT = 3; this.soldierT = 4; this.smokeT = 0;
    this.shadow = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.32, depthWrite: false });
    this.puffGeo = new THREE.SphereGeometry(1, 8, 6);
    this.flashGeo = new THREE.SphereGeometry(1, 12, 10);
  }

  reset() {
    for (const h of this.helis) this.g.scene.remove(h.group, h.blob);
    this.helis = []; this.shells = [];
    for (const e of this.effects) this.g.scene.remove(e.mesh);
    this.effects = []; this.g.carfire?.clear(); this.heliT = 6; this.refuel = false; this.armyT = 3; this.soldierT = 4;
    for (const cop of [...this.g.police.cops]) if (cop.car.army) this.g.removeAI(cop.car);
    this.sound(0);
  }

  // ---------------------------------------------------------------- effects
  puff(x, y, z, color = '#2b2b2b', size = 1.2, life = 2.4, rise = 2.2) {
    if (this.effects.length > 110) return;
    const m = new THREE.Mesh(this.puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }));
    m.position.set(x, y, z); m.scale.setScalar(size); this.g.scene.add(m);
    this.effects.push({ mesh: m, t: 0, life, rise, size, kind: 'puff' });
  }
  flash(x, y, z, size) {
    const m = new THREE.Mesh(this.flashGeo, new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.95, depthWrite: false }));
    m.position.set(x, y, z); this.g.scene.add(m);
    this.effects.push({ mesh: m, t: 0, life: 0.55, rise: 0.5, size, kind: 'flash' });
  }

  /** A wreck has blown up: it is left burnt, trashed and on burst tyres (wreck.js), its door hanging open, with a shower of sparks and fire from the cabin. */
  burnOutCar(c) {
    const g = this.g;
    if (c.wreck) return;
    burnOut(c, g.scene);
    c.seatHide = Infinity; // whoever was at the wheel is gone from the seat
    if (c.door) { const d = c.door; d.target = d.max * 0.5; d.hold = Infinity; d.shut = false; g.doors.active.add(c); }
    if (g.fx) for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 7;
      g.fx.drops.emit({ x: c.x + (Math.random() - 0.5) * 1.5, y: 0.8 + Math.random() * 0.8, z: c.z + (Math.random() - 0.5) * 1.5, vx: Math.cos(a) * v, vy: 4 + Math.random() * 7, vz: Math.sin(a) * v, life: 0.8 + Math.random() * 0.9, s0: 0.06, s1: 0.015, a: 1, r: 1, g: 0.5 + Math.random() * 0.3, b: 0.15, grav: 9.8, drag: 0.35, kind: 2, spin: 0 });
    }
  }

  /**
   * Blast at (x, z): hurts the player, cars, bystanders and officers within `radius`. `own`: the car whose tank it is (carfire.js throws its debris and chars it).
   * `mine`: the player's doing (his shell, a car he shot up). Only then are the blast and those it kills his crimes: the army's shells are its own affair.
   */
  explode(x, y, z, radius, damage, own = null, mine = false) {
    const g = this.g, P = g.playerPos();
    if (mine) g.wanted.crime('explosion', { x, z });
    if (g.carfire) g.carfire.boom(x, y, z, radius / 7, own); // the fireball (simulated in Blender), sparks, debris, the flash on the street
    else {
      this.flash(x, y + 1, z, radius * 0.55);
      for (let i = 0; i < 6; i++) this.puff(x + (Math.random() - 0.5) * radius * 0.5, y + 0.5 + Math.random() * 2, z + (Math.random() - 0.5) * radius * 0.5, '#2a2623', radius * 0.3 + Math.random(), 3.2, 3);
    }
    g.combat.bang(240, clamp(1 - dist(x, z, P.x, P.z) / 260, 0, 1), undefined, x, z);
    g.rig.shake = Math.max(g.rig.shake, clamp(1 - dist(x, z, P.x, P.z) / 60, 0, 1));
    g.props?.blast(x, z, radius * 1.3, damage);   // (street furniture: physics/breakables.js)
    blastTrees(x, z, radius * 2.2, 14); // the trees round the blast are thrown back and shed their leaves
    const d = dist(x, z, P.x, P.z);
    if (d < radius) {
      const k = 1 - d / radius, car = g.player.inCar;
      if (car && car === own) { /* (his own car blew up under him: G.blownOut has thrown him out and hurt him) */ }
      else if (car) { car.health = Math.max(0, car.health - (damage * 0.75 * k) / Math.sqrt(car.mass)); g.combat.hurt(damage * 0.3 * k); }
      else g.combat.hurt(damage * k);
    }
    for (const c of g.cars) {
      const dc = dist(x, z, c.x, c.z); if (dc > radius || c === g.player.inCar) continue;
      if (c.health > 0) { c.hurtByPlayer = mine; if (mine) c.crewed = !!(c.police || c.army) && !!c.driver; }
      c.health = Math.max(0, c.health - (damage * (1 - dc / radius)) / Math.sqrt(c.mass));
      const k = (1 - dc / radius) * 6 / Math.sqrt(c.mass), nx = (c.x - x) / (dc || 1), nz = (c.z - z) / (dc || 1);
      c.vx += nx * k * 4; c.vz += nz * k * 4;
    }
    const thrown = (q) => { const dq = dist(x, z, q.x, q.z) || 1; return { kind: 'blast', power: 1.5, dx: (q.x - x) / dq, dz: (q.z - z) / dq, time: now.t }; }; // away from the centre
    for (const p of g.peds.list) if (p.b && !p.down && dist(x, z, p.x, p.z) < radius * 0.8) { if (hurtPed(g, p, 200, thrown(p)) && mine) g.wanted.crime('murder', { x: p.x, z: p.z, victim: p }); g.fx?.hit(p.x, 1.2, p.z, { x: 0, y: 1, z: 0 }, 1.3, false); }
    for (const o of g.combat.officers.list) if (o.mode !== 'down' && dist(x, z, o.x, o.z) < radius * 0.8) {
      g.combat.officers.damage(o, damage * 1.5, thrown(o));
      if (o.mode === 'down' && mine) g.wanted.crime(o.soldier ? 'killArmy' : 'killPolice', { x: o.x, z: o.z, victim: o });
    }
  }

  // ---------------------------------------------------------------- helicopters
  spawnHeli(army, slot) {
    const K = this.g.wanted.known, a = Math.random() * Math.PI * 2, built = buildHeli(army);
    const blob = new THREE.Mesh(new THREE.CircleGeometry(5.5, 16).rotateX(-Math.PI / 2), this.shadow); blob.position.y = 0.06;
    const sx = K.x + Math.cos(a) * 330, sz = K.z + Math.sin(a) * 330;
    const h = {
      ...built, blob, army, slot, mode: 'arrive', hp: army ? GUNSHIP_HP : HELI_HP, x: sx, z: sz, y: topAt(this.g.grid, sx, sz, 40) + 70,
      vx: 0, vy: 0, vz: 0, heading: 0, pitch: 0, roll: 0, theta: a, dir: slot % 2 ? -1 : 1, fireT: 3 + Math.random() * 2, burst: 0, t: 0, spin: 0, sees: false, aware: 0,
    };
    this.g.scene.add(h.group, blob);
    this.helis.push(h);
    this.g.hud.toast(army ? 'ARMY GUNSHIP' : 'POLICE HELICOPTER', 'Get under cover, or shoot it down', true);
  }

  hitHeli(h, damage) {
    if (h.mode === 'wreck' || h.mode === 'gone') return;
    h.hp -= damage * 1.4; // helicopters are not armoured
    if (h.hp <= 0) {
      h.mode = 'wreck'; h.spin = 3 + Math.random() * 3; h.vy = 0;
      this.g.wanted.crime('downHeli', { x: h.x, z: h.z, victim: h }); this.g.hud.toast('HELICOPTER DOWN', '', true);
      this.g.sound.ding();
    }
  }

  updateHeli(h, dt, P, level) {
    const g = this.g;
    h.t += dt;
    if (h.hp < (h.army ? GUNSHIP_HP : HELI_HP) * 0.45 && h.mode !== 'wreck' && Math.random() < dt * 8) this.puff(h.x, h.y, h.z - 1, '#2a2623', 1.2, 1.6, 2); // trailing smoke when badly hit
    spinRotors(h, dt, h.mode === 'wreck' ? 0.33 : 1);
    if (h.disc) h.disc.material.opacity = h.mode === 'wreck' ? 0.03 : 0.1;
    if (h.mode === 'wreck') {
      h.vy -= 14 * dt; h.y += h.vy * dt; h.x += h.vx * dt * 0.3; h.z += h.vz * dt * 0.3; h.heading += h.spin * dt;
      this.puff(h.x, h.y, h.z, '#1c1a18', 1.8, 2.4, 3);
      const floor = topAt(g.grid, h.x, h.z, 3);
      if (h.y <= floor + 1.4) { this.explode(h.x, floor, h.z, 15, 95); h.mode = 'gone'; }
    } else {
      const want = h.army ? level >= 4 : level >= 3, W = g.wanted, K = W.known;
      // where it goes: round him while they have him; else round the places they search, one after another
      if (W.state === 'search') { if (!h.spot || (h.spotT -= dt) <= 0 || h.spot.age > K.age + 0.5) { h.spot = !h.spot || h.spot.age > K.age + 0.5 ? { x: K.x, z: K.z } : g.police.place(W, 0.4 + Math.random() * 0.5); h.spotT = 9; } h.spot.age = Math.max(h.spot.age ?? 0, K.age); } else h.spot = null;
      const T = h.spot || K, lead = h.spot ? 0 : 0.7;
      if (h.mode !== 'leave' && !want) { h.mode = 'leave'; h.t = 0; }
      const arriving = h.mode === 'arrive' && dist(h.x, h.z, T.x, T.z) > 90;
      if (h.mode === 'arrive' && !arriving) { h.mode = 'hunt'; h.fuel = W.response.fuel[0]; }
      if (h.mode === 'hunt' && (h.fuel -= dt) <= 0) { h.mode = 'leave'; h.t = 0; this.refuel = true; }   // (back for fuel: a chance to get away)
      // (slow, heavy machines: they climb to the chase and swing after a car in wide curves instead of darting after it)
      // (its height is over what is under it and what lies ahead: the ground, a hill, the top of a tall building; high in the sky, not a few metres up)
      let gx, gy, gz, k = 1.35, vmax = 24;
      const here = topAt(g.grid, h.x, h.z, 36), ahead = topAt(g.grid, h.x + h.vx * 3, h.z + h.vz * 3, 36), safe = Math.max(here, ahead, ground.y(T.x, T.z));
      if (h.mode === 'leave') { const away = Math.atan2(h.x - K.x, h.z - K.z); gx = h.x + Math.sin(away) * 200; gz = h.z + Math.cos(away) * 200; gy = safe + 95; vmax = 22; if (h.t > 26) h.mode = 'gone'; }
      else if (h.mode === 'arrive') { gx = T.x; gz = T.z; gy = safe + 60; vmax = 30; }
      else {
        // circle the player, keeping a little ahead of a moving target
        const R = 34 + h.slot * 10;
        h.theta += (h.dir * 0.36 * dt) * (30 / R);
        gx = T.x + K.vx * lead + Math.cos(h.theta) * R; gz = T.z + K.vz * lead + Math.sin(h.theta) * R;
        gy = safe + 34 + h.slot * 7 + Math.sin(h.t * 0.7) * 2.5; // in the sky, over the roofs, but near enough to shoot from
      }
      const ax = (gx - h.x) * k - h.vx * 2.4, ay = (gy - h.y) * 1.6 - h.vy * 2.2, az = (gz - h.z) * k - h.vz * 2.4;
      h.vx += ax * dt; h.vy += ay * dt; h.vz += az * dt;
      const sp = Math.hypot(h.vx, h.vz); if (sp > vmax) { h.vx *= vmax / sp; h.vz *= vmax / sp; }
      h.x += h.vx * dt; h.y += h.vy * dt; h.z += h.vz * dt;
      h.y = Math.max(h.y, Math.max(here, topAt(g.grid, h.x, h.z, 12)) + 18);   // (never lower than that, whatever the climb: nothing underground, nothing through a roof)
      const face = h.mode === 'leave' || h.mode === 'arrive' ? Math.atan2(h.vx, h.vz) : Math.atan2(T.x - h.x, T.z - h.z);
      h.heading += angleWrap(face - h.heading) * (1 - Math.exp(-1.8 * dt));
      h.pitch += (clamp(sp * 0.014, 0, 0.3) - h.pitch) * Math.min(1, dt * 3);
      h.roll += (clamp(-(ax * Math.cos(h.heading) - az * Math.sin(h.heading)) * 0.02, -0.4, 0.4) - h.roll) * Math.min(1, dt * 3);

      // the crew look for you, and fire when they have a clear shot
      const d = dist(h.x, h.z, P.x, P.z);
      const clear = h.mode === 'hunt' && W.look(h, 'heli', h.x, h.z, null, P, dt, h.y - 1) && h.aware >= 1;
      if (h.mode === 'hunt') W.arrive(h.x, h.z);
      if (clear && W.lethal) {
        h.fireT -= dt;
        if (h.fireT <= 0 && g.combat.health > 0) {
          h.burst++;
          const size = h.army ? 4 : 3;
          if (h.burst >= size) { h.burst = 0; h.fireT = (h.army ? 3.4 + Math.random() * 1.2 : 5.2 + Math.random() * 2) * (level >= 5 ? 1.25 : 1); } else h.fireT = 0.11;
          this.fireHeli(h, P, d);
        }
      }
    }
    h.group.position.set(h.x, h.y, h.z);
    h.group.rotation.set(h.mode === 'wreck' ? 0.3 : h.pitch, h.heading, h.mode === 'wreck' ? 0.4 : h.roll, 'YXZ');
    const under = ground.y(h.x, h.z);
    h.blob.position.set(h.x, under + 0.06, h.z); h.blob.scale.setScalar(clamp(1 - (h.y - under) / 120, 0.4, 1));
  }

  fireHeli(h, P, d) {
    const g = this.g, car = g.player.inCar, spread = 1.6 + d * 0.06;
    const fx = Math.sin(h.heading), fz = Math.cos(h.heading);
    const from = new THREE.Vector3(h.x + fx * 3 + (h.army ? Math.cos(h.heading) * 1.3 * (h.burst % 2 ? 1 : -1) : 0), h.y - 0.9, h.z + fz * 3);
    const to = new THREE.Vector3(P.x + (Math.random() - 0.5) * spread * 2, 1.0 + Math.random() * 0.5, P.z + (Math.random() - 0.5) * spread * 2);
    g.combat.tracer(from, to, 'rifle');
    g.combat.bang(h.army ? 1500 : 1700, 0.5 * (1 - d / 140), 'smg', h.x, h.z, h.y);
    let chance = (h.army ? 0.08 : 0.045) * (g.wanted.level >= 5 ? 0.8 : 1);   // all-out war is fierce, but it is not meant to be hopeless
    if (car && car.speed > 12) chance *= 0.7;
    if (g.player.crouching) chance *= 0.6;
    if (Math.random() > chance) return;
    if (car) { if (Math.random() < 0.5) strayRound(g, car, h.x, h.y - 0.9, h.z, 'rifle', 30); car.health = Math.max(0, car.health - (h.army ? 0.55 : 0.35) / Math.sqrt(car.mass)); g.combat.hurt(h.army ? 1.6 : 1.1); }
    else g.combat.hurt(h.army ? 2.3 : 1.5);
  }

  // ---------------------------------------------------------------- the army on the ground
  spawnArmy(kind) {
    const g = this.g, K = g.wanted.known, e = g.randomEdgeNear(K.x, K.z, 130, 235, true);   // (from a street the player cannot see, not in front of them)
    if (!e) return;
    const jeep = kind === 'jeep';
    const { car, ai } = g.spawnAI({ model: ARMY[kind], colors: jeep ? ['#4a5a2c', '#4a5a2c'] : null, cruise: 18, from: e[0], to: e[1] });
    car.traffic = true; car.army = true; car.armyKind = kind;
    if (kind === 'tank') car.tank = { aim: car.heading, reload: 3 + Math.random() * 2 };
    g.police.add(car, ai);
  }

  updateTank(car, cop, dt, P) {
    const g = this.g, t = car.tank, d = dist(car.x, car.z, P.x, P.z);
    const turret = car.body.userData.turret;
    const want = cop.state === 'pursue' ? Math.atan2(g.wanted.known.x - car.x, g.wanted.known.z - car.z) : car.heading;
    t.aim += angleWrap(want - t.aim) * (1 - Math.exp(-2.2 * dt));
    if (turret) turret.rotation.y = t.aim - car.heading;
    t.reload -= dt;
    if (t.reload > 0 || car.health <= 0 || cop.state !== 'pursue' || !cop.sees || cop.aware < 1 || d > 100 || d < 8 || g.combat.health <= 0) return;
    if (raycast(g.grid, car.x, ground.y(car.x, car.z) + 2.2, car.z, P.x, ground.y(P.x, P.z) + 1.2, P.z) < 0.97) return;
    t.reload = g.wanted.level >= 5 ? 5 : 6;
    const from = new THREE.Vector3(car.x + Math.sin(t.aim) * 3.5, 2.1, car.z + Math.cos(t.aim) * 3.5), err = 2 + d * 0.05;
    const hx = P.x + P.vF * Math.sin(P.heading) * 0.6 + (Math.random() - 0.5) * err * 2, hz = P.z + P.vF * Math.cos(P.heading) * 0.6 + (Math.random() - 0.5) * err * 2;
    g.combat.tracer(from, new THREE.Vector3(hx, 1, hz), 'shell');
    g.combat.bang(220, 1, undefined, from.x, from.z);
    this.puff(from.x, from.y, from.z, '#bdb6a8', 1.6, 1.2, 0.8);
    this.shells.push({ t: 0.35 + d / 260, x: hx, z: hz });
  }

  // ---------------------------------------------------------------- sound
  sound(volume) {
    const S = this.g.sound; if (!S.ctx) return;
    if (!this.rotor) {
      const C = S.ctx, src = C.createBufferSource(), lp = C.createBiquadFilter(), am = C.createGain(), lfo = C.createOscillator(), lg = C.createGain(), out = C.createGain();
      src.buffer = S.noise; src.loop = true; lp.type = 'lowpass'; lp.frequency.value = 260;
      am.gain.value = 0.55; lfo.frequency.value = 15; lg.gain.value = 0.5; out.gain.value = 0;
      lfo.connect(lg).connect(am.gain); src.connect(lp).connect(am).connect(out).connect(S.bus?.vehicle || S.out); src.start(); lfo.start();
      this.rotor = out;
    }
    this.rotor.gain.setTargetAtTime(volume, S.ctx.currentTime, 0.2);
  }

  // ---------------------------------------------------------------- per frame
  update(dt, P) {
    const g = this.g, W = g.wanted, level = W.level, R = W.response;

    // helicopters
    const target = R.helis;
    const live = this.helis.filter((h) => h.mode !== 'leave' && h.mode !== 'wreck' && h.mode !== 'gone');
    this.heliT -= dt;
    if (this.refuel) { if (live.length) this.heliT = Math.max(this.heliT, 1); else { this.refuel = false; this.heliT = R.fuel[1]; } }   // (they come and go as one flight: while one is away for fuel the others are not relieved)
    if (live.length < target && this.heliT <= 0) {
      const slot = [0, 1, 2].find((s) => !live.some((h) => h.slot === s));
      this.spawnHeli(slot > 0 || level >= 4, slot ?? 0);
      this.heliT = level >= 4 ? 9 : 16;
    }
    if (!target && !this.helis.length) this.heliT = 6;
    let nearest = Infinity;
    for (const h of this.helis) { this.updateHeli(h, dt, P, level); nearest = Math.min(nearest, dist(h.x, h.z, P.x, P.z)); }
    for (const h of this.helis) if (h.mode === 'gone') { g.scene.remove(h.group, h.blob); }
    this.helis = this.helis.filter((h) => h.mode !== 'gone');
    this.sound(Math.max(this.helis.length ? clamp(1 - nearest / 220, 0, 1) * 0.7 : 0, g.aircraft?.noise || 0));   // (and the rotor of one the player is flying)

    // army vehicles and soldiers
    const want = R.army;
    if (want) {
      this.armyT -= dt;
      if (this.armyT <= 0) {
        this.armyT = level >= 5 ? 4 : 5;
        const have = (kind) => g.police.cops.filter((c) => c.car.armyKind === kind && c.car.health > 0).length;
        for (const [i, kind] of ['truck', 'jeep', 'tank'].entries()) if (have(kind) < want[i]) { this.spawnArmy(kind); break; }
      }
      this.soldierT -= dt;
      if (this.soldierT <= 0 && W.state === 'pursuit' && W.onFoot) { this.soldierT = R.soldierEvery; g.combat.officers.spawnBackup(P, true); }
    } else {
      for (const cop of [...g.police.cops]) { // the army pulls out
        if (cop.car.army && dist(cop.car.x, cop.car.z, P.x, P.z) > 70 && g.unseen(cop.car.x, cop.car.z)) g.removeAI(cop.car);
      }
    }
    for (const cop of g.police.cops) if (cop.car.tank) this.updateTank(cop.car, cop, dt, P);

    // shells in flight
    for (const s of this.shells) { s.t -= dt; if (s.t <= 0) { this.explode(s.x, ground.y(s.x, s.z), s.z, 8, 70); s.done = true; } }
    this.shells = this.shells.filter((s) => !s.done);

    // wrecks smoke
    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      this.smokeT = 0.3;
      let n = 0;
      for (const c of g.cars) {
        if (c.health > 0 || c.cold) continue;   // (a wreck burnt out long ago: no smoke)
        // a wreck burns for BURN_TIME seconds (carfire.js shows the fire taking hold, and keeps car.burnT), then its tank blows up: get out of it
        if (!c.burned && Math.abs(c.x - P.x) < 120 && Math.abs(c.z - P.z) < 120) {
          if (!g.carfire) c.burnT = (c.burnT || 0) + 0.3;
          if (c === g.player.inCar && !c.warned) { c.warned = true; g.hud.toast('CAR ON FIRE', 'Get out before it blows up (F)', true); }
          if ((c.burnT || 0) > BURN_TIME) {
            c.burned = true;                                // (a wreck from now on: brakes locked, nobody gets in, R does not move it)
            const inside = c === g.player.inCar, mine = !!c.hurtByPlayer;
            if (mine && c.crewed) W.crime('destroyPolice', { x: c.x, z: c.z, victim: c });
            this.explode(c.x, c.group.position.y, c.z, 7, 60, c, mine); // (spares him: he is thrown out, below)
            if (inside) g.blownOut?.(c);                     // the blast throws him out of the door, badly burnt
            if (!g.carfire) this.burnOutCar(c);
          }
        }
        if (g.carfire || n > 6 || Math.abs(c.x - P.x) > 70 || Math.abs(c.z - P.z) > 70) continue;
        // (without carfire.js) flames while it burns, and for a while after the blast
        const flame = c.burned ? 0.35 * Math.max(0, 1 - (c.wreck?.age ?? 99) / 25) : 0.4;
        n++; this.puff(c.x + (Math.random() - 0.5) * 0.8, 1.2, c.z + (Math.random() - 0.5) * 0.8, Math.random() < flame ? '#ff7a1a' : '#37322d', 0.7 + Math.random() * 0.5, 2.2, 1.6);
      }
    }

    for (const e of this.effects) {
      e.t += dt; const k = e.t / e.life;
      e.mesh.position.y += e.rise * dt;
      if (e.kind === 'flash') { e.mesh.scale.setScalar(e.size * (0.4 + k * 1.2)); e.mesh.material.opacity = 0.95 * (1 - k); }
      else { e.mesh.scale.setScalar(e.size * (1 + k * 1.6)); e.mesh.material.opacity = 0.5 * (1 - k); }
    }
    for (const e of this.effects) if (e.t >= e.life) { g.scene.remove(e.mesh); e.mesh.material.dispose(); e.gone = true; }
    this.effects = this.effects.filter((e) => !e.gone);
  }
}
