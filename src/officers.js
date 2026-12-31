// Police and soldiers on foot. Beat officers patrol the sidewalks. Once you are wanted, those near you go after you: to put you in a cell, or, when the
// wanted level lets them (wanted.js lethal), with their guns out. Like the cars (police.js) they act on what they see, or on where you were last known.
//   patrol  on the beat · chase  after him · search  looking round where he was last known · leave  walking off · down
// What a police officer (not a soldier) makes of him when he has him in view is policeai.js: the warning, and when they may shoot. Here they are moved, drawn and shot.
import { strayRound } from './carhits.js';
import * as THREE from 'three';
import { circleContacts, lineOfSight } from './world.js';
import { clamp, dist, angleWrap } from './util.js';
import { createHuman, LOOKS } from './humans.js';
import { staticGun, closedHands, shoulderGun } from './weaponrig.js';
import { hitTyre } from './ballistics.js';
import { ground } from './ground.js';
import { ARREST } from './wantedconfig.js';
import { surface } from './fx.js';
import { restWhile } from './statics.js';
import { view } from './viewcull.js';
import { PoliceAI } from './policeai.js';

const BEAT = 2;        // officers patrolling around the player
const HEAR = 95;       // officers on foot this near where you were last known join in (m)
const tmp = [], GUN_AT = new THREE.Vector3();

// The army (looks.js: soldier0-2) wears olive drab and carries a rifle.

/** A police or army vehicle with one of their own at the wheel. */
const ours = (c) => !!(c.police || c.army) && !!c.driver && c.driver !== 'player';

function buildOfficer(soldier, look) {
  const human = createHuman(look && LOOKS[look] ? look : soldier ? `soldier${(Math.random() * 3) | 0}` : `police${(Math.random() * 3) | 0}`);
  const gun = staticGun(soldier ? 'rifle' : 'pistol', closedHands(human)); // an AK-47 or a Beretta, the same detailed models the player carries, held the same way
  human.bones.RightHand.add(gun);
  restWhile(human.group, () => !human.mesh.visible);
  return { group: human.group, human, gun };
}

export class Officers {
  constructor(g, combat) {
    this.g = g; this.combat = combat; this.list = []; this.alert = false; this.beatT = 0; this.backupT = 0;
    this.ai = new PoliceAI(g, this);   // (the police among them: what they share, and the warning)
  }

  add(x, z, extra = {}) {
    const mesh = buildOfficer(extra.soldier, extra.look);
    const o = {
      x, z, heading: Math.random() * 6.28, hp: extra.soldier ? 140 : 100, mode: 'patrol', b: null, s: 0, dir: Math.random() < 0.5 ? 1 : -1,
      fireT: 0.3 + Math.random(), aimT: 0, sees: false, aware: 0, spot: null, spotT: 0, goT: 0, goal: -1, way: -1, stuckT: 0, downT: 0, phase: Math.random() * 6, mesh, burst: 0, ...extra,
    };
    this.g.scene.add(mesh.group);
    this.list.push(o);
    this.draw(o, 0);
    return o;
  }
  remove(o) { o.death?.release(); this.g.scene.remove(o.mesh.group); o.mesh.human.mesh.skeleton.dispose(); o.gone = true; }
  clear() {
    for (const o of this.list) this.remove(o);
    this.list = []; this.alert = false; this.beatT = 0; this.backupT = 0;
    for (const cop of this.g.police.cops) cop.deployed = false;
  }

  spawnBeat(P) {
    const peds = this.g.peds;
    for (let k = 0; k < 25; k++) {
      const b = peds.blocks[Math.floor(Math.random() * peds.blocks.length)];
      const s = Math.random() * 400, [x, z] = peds.ring(b, s), d = dist(x, z, P.x, P.z);
      if (d > 40 && d < 110 && (!this.g.unseen || this.g.unseen(x, z))) return this.add(x, z, { b, s });   // (a beat officer is not put down in front of the player)
    }
    return null;
  }

  /** Reinforcements come on foot from a block or two away from where you were last known, from a corner you cannot see, and walk there by the streets. None appear in front of you: if no such corner is near, none come yet. */
  spawnBackup(P, soldier = false) {
    const K = this.g.wanted.known;
    if (soldier ? this.soldiers >= this.soldierCap : this.cops >= this.crowd) return;
    const list = this.g.graph.nodes.filter((n) => { const d = dist(n.x, n.z, K.x, K.z); return d > 60 && d < 125 && dist(n.x, n.z, P.x, P.z) > 55; }).filter((n) => this.g.unseen(n.x, n.z));
    if (!list.length) { if (!soldier) this.backupT = 1.5; return; }
    const n = list[Math.floor(Math.random() * list.length)];
    this.add(n.x + Math.random() * 2 - 1, n.z + Math.random() * 2 - 1, { mode: 'chase', soldier });
  }

  /** A pursuing patrol car (or army truck) that gets close stops, and its crew jump out: with a man to shoot at, or to run down one who is on foot. */
  deploy(P) {
    const W = this.g.wanted, R = W.response, onFoot = !this.g.player.inCar;
    for (const cop of this.g.police.cops) {
      const c = cop.car, d = dist(c.x, c.z, P.x, P.z), army = !!c.army, wanted = this.alert || (W.level > 0 && onFoot);
      if ((cop.role === 'block' && !this.alert) || cop.role === 'cordon') continue;   // (the cordon's men are already out)
      if (cop.deployed && (!wanted || d > 45)) { if (cop.role !== 'block') cop.driver.waitT = 0; if (!wanted || d > 70) cop.deployed = false; }
      if (!wanted || cop.deployed || !cop.sees || (cop.state !== 'pursue' && cop.state !== 'block') || d > (this.alert ? 28 : 18) || c.speed > 14) continue;
      if (army ? this.soldiers >= this.soldierCap : this.cops >= this.crowd) continue;
      const crew = army ? (c.armyKind === 'truck' ? 4 : c.armyKind === 'jeep' ? 2 : 0) : R.crew;
      cop.deployed = true; if (!crew) continue;
      if (cop.role !== 'block') cop.driver.waitT = army ? 6 : 15;
      const lx = Math.cos(c.heading), lz = -Math.sin(c.heading), off = c.spec.r + 0.6;
      for (let i = 0; i < crew; i++) {
        const side = i % 2 ? -1 : 1, back = (i >> 1) * 1.6 - 0.8;
        const x = c.x + lx * off * side + Math.sin(c.heading) * back, z = c.z + lz * off * side + Math.cos(c.heading) * back;
        if (!this.g.grid.pointIn(x, z)) this.add(x, z, { mode: 'chase', soldier: army, heading: c.heading, aware: 1 });
      }
    }
  }

  get cops() { return this.list.reduce((n, o) => n + (o.soldier ? 0 : 1), 0); }
  get soldiers() { return this.list.reduce((n, o) => n + (o.soldier ? 1 : 0), 0); }
  get crowd() { return this.g.wanted.response.foot; }   // most officers around at once
  get soldierCap() { return this.g.wanted.response.soldiers; }

  /** `info` says how he was hit (see ballistics.hitInfo), so he can fall the right way. */
  damage(o, amount, info = null) {
    if (info) o.hitInfo = info;
    o.hp -= amount;
    if (o.hp <= 0 && o.mode !== 'down') this.knockDown(o);
  }
  knockDown(o) {
    o.mesh.human.mesh.visible = true; o.mode = 'down'; o.downT = 20; this.g.places.drop(o.x, o.z, o.soldier ? 45 : 25);
    // the fall is played by deaths.js on his own skeleton, his gun still in his hand
    o.death = this.g.deaths?.start(o.mesh.human, { x: o.x, z: o.z, heading: o.heading, lethal: true, info: o.hitInfo });
    o.mesh.gun.visible = true; o.holds = !!o.soldier;   // (his rifle is heard hitting the ground: update)
  }

  update(dt, P) {
    this.dt = dt;
    const g = this.g, W = g.wanted, R = W.response, K = W.known, hidden = !!g.hidden;
    if (!W.lethal) this.alert = false;                                // `alert`: the guns are out
    else if (!this.alert) { this.alert = true; this.backupT = 3; W.emit('armed', {}); }

    this.beatT -= dt;
    if (this.beatT <= 0) { this.beatT = 0.7; if (this.list.filter((o) => o.b && o.mode !== 'down').length < BEAT) this.spawnBeat(P); }
    if (this.alert && R.backup && (this.backupT -= dt) <= 0) {        // (none are sent once they have lost track of you)
      this.backupT = R.backup;
      if (W.state === 'pursuit' && W.onFoot && this.list.filter((o) => o.mode === 'chase' && !o.soldier && dist(o.x, o.z, K.x, K.z) < 75).length < R.backupMax) this.spawnBackup(P);
    }
    this.deploy(P);
    this.ai.begin(dt, P);

    for (const o of this.list) {
      const dx = P.x - o.x, dz = P.z - o.z, d = Math.hypot(dx, dz);
      if (o.mode === 'down' && o.rises) { if (o.death && !o.death.done) continue; o.death?.release(); o.death = null; o.rises = false; o.mode = o.b ? 'patrol' : 'leave'; }   // (he tore himself loose: takedown.js)
      if (o.holds && o.mode === 'down') { const q = o.mesh.gun.getWorldPosition(GUN_AT); if (q.y < surface.y(q.x, q.z) + 0.22) { o.holds = false; g.sound.weapons?.dropped(q.x, q.y, q.z); } }
      if (o.mode === 'down') { o.downT -= dt; if (o.downT <= 0) this.remove(o); else this.draw(o, 0); continue; }
      if (d > 170) { this.remove(o); continue; }
      if (o.held > 0) { o.held -= dt; this.draw(o, 0); continue; }   // (somebody is right behind him, and he has not noticed: takedown.js)
      if (o.confront) { this.confront(o, d, dx, dz, P, dt); continue; }   // (a guard with his gun on him: bank.js)
      const sight = W.look(o, o.soldier ? 'soldier' : 'officer', o.x, o.z, o.heading, P, dt), sure = sight && o.aware >= 1;
      const dk = dist(o.x, o.z, K.x, K.z), army = !o.soldier || !!R.army, was = o.mode;
      if (W.level && army && (o.mode === 'chase' || o.mode === 'search' || sure || dk < HEAR)) o.mode = W.state === 'pursuit' ? 'chase' : 'search';
      else if (o.mode === 'chase' || o.mode === 'search') o.mode = o.b ? 'patrol' : 'leave';
      if (o.mode !== was) { o.spot = null; o.goT = 0; o.way = -1; }
      // a policeman shouts before he shoots (policeai.js): 'warn' he stands with his gun on him, 'cover' he comes to arrest him, the gun still on him
      const stance = (o.stance = o.soldier || (o.mode !== 'chase' && o.mode !== 'search') ? null : this.ai.warning(o, d, sure, P, dt));

      let speed = 0, tx = o.x, tz = o.z;
      if (stance === 'warn') {   // (on the spot)
      } else if (o.mode === 'patrol') {
        if (o.b) { // an officer with no beat (placed by hand) simply holds his post
          const [rx, rz] = g.peds.ring(o.b, o.s), gap = dist(o.x, o.z, rx, rz);
          if (gap < 1) o.s += o.dir * 1.3 * dt;
          tx = rx; tz = rz; speed = gap > 3 ? 2.6 : gap > 0.05 ? 1.3 : 0;
        }
      } else if (o.mode === 'leave') {
        if (d > 45 || (!sight && !hidden)) { this.remove(o); continue; } // when you hide they walk away
        tx = o.x - dx; tz = o.z - dz; speed = 1.6;
      } else if (o.cordon && !W.yielding) {   // (he holds his place behind the cars)
      } else if (g.bank?.raid?.way(o)) {   // in the bank after him: round the counter and in at the vault (bankraid.js)
        [tx, tz] = g.bank.raid.way(o); o.mode = 'chase'; o.way = -1; speed = sight && d < (stance === 'cover' ? ARREST.foot * 0.7 : 8) ? 0 : sight && d < 13 ? 1.9 : 3.6;
      } else if (sight) {
        o.way = -1; tx = P.x; tz = P.z;
        // guns out, they keep their distance; to arrest him they have to get to him. Not sure yet that it is him: a closer look
        speed = !sure ? 1.8 : stance === 'cover' ? (d > ARREST.foot * 0.7 ? this.ai.cfg.WARNING.approach : 0) : this.alert ? (d > 20 ? 5.2 : d > 10 ? 3.2 : 0) : d > ARREST.foot * 0.7 ? 5.6 : 0;
      } else if (o.mode === 'chase') { // out of his own sight, but the others have him, or had a moment ago
        if (dk > 3) { [tx, tz] = this.route(o, K, dt); speed = 5.2; }
      } else { // search: first where he was last known, then round it, and on to the next place
        o.spotT -= dt;
        if (!o.spot || o.spotT <= 0 || dist(o.x, o.z, o.spot.x, o.spot.z) < 2.5) {
          const s = o.spot ? g.police.place(W, 0.2 + Math.random() * 0.5) : { x: K.x + Math.random() * 8 - 4, z: K.z + Math.random() * 8 - 4 };
          o.spot = s; o.spotT = 12; o.goT = 0; o.way = -1;
        }
        [tx, tz] = this.route(o, o.spot, dt); speed = dk > 30 ? 4.6 : 2.6;
      }
      if (o.mode === 'chase' || o.mode === 'search') { W.arrive(o.x, o.z); W.arrestBy(o, d, g.player.inCar ? ARREST.foot + 1.2 : ARREST.foot, P); }

      const toward = Math.atan2(tx - o.x, tz - o.z);
      if (speed > 0) {
        const step = Math.min(speed * dt, dist(o.x, o.z, tx, tz));
        const bx = o.x, bz = o.z;
        o.x += Math.sin(toward) * step; o.z += Math.cos(toward) * step;
        this.collide(o);
        o.stuckT = dist(bx, bz, o.x, o.z) < step * 0.3 ? o.stuckT + dt : 0;
        if (o.stuckT > 1) { o.stuckT = 0; o.way = -1; o.x += Math.cos(toward) * 0.5 * o.dir; o.z -= Math.sin(toward) * 0.5 * o.dir; this.collide(o); }
        o.phase += step * 4;
      }
      const look = o.mode !== 'patrol' && o.mode !== 'leave' && sight ? Math.atan2(dx, dz) : speed > 0 ? toward : o.heading;
      o.heading = angleWrap(o.heading + angleWrap(look - o.heading) * (1 - Math.exp(-10 * dt)));

      if (stance) o.aimT += dt;
      else if (this.alert && o.mode === 'chase' && sure && d < (o.soldier ? 55 : 32) && this.combat.health > 0 && (o.soldier || this.ai.fight)) {
        o.aimT += dt; o.fireT -= dt;
        if (o.aimT > (o.soldier ? 0.4 : 0.7) && o.fireT <= 0) {
          // soldiers fire three-round bursts, officers single shots
          if (o.soldier) { o.burst = (o.burst + 1) % 4; o.fireT = o.burst ? 0.11 : 0.7 + Math.random() * 0.6; } else o.fireT = 0.9 + Math.random() * 0.8;
          this.fire(o, d, P);
        }
      } else o.aimT = 0;

      for (const c of g.cars) {
        if (Math.abs(c.x - o.x) > 8 || Math.abs(c.z - o.z) > 8 || c.speed < 4 || c.distTo(o.x, o.z) > 0.4) continue;
        if (ours(c)) { this.collide(o); continue; }                  // (he jumps clear of his own side's cars)
        g.sound.impacts?.runOver(o.x, ground.y(o.x, o.z), o.z, c.speed); this.knockDown(o);
        if (c === g.player.inCar) W.crime(o.soldier ? 'killArmy' : 'killPolice', { x: o.x, z: o.z, victim: o });
        break;
      }
      this.draw(o, speed);
    }
    this.list = this.list.filter((o) => !o.gone);
    this.ai.end();
  }

  /** Standing where he is, his gun on him; shooting once `o.confront.fire` says so. */
  confront(o, d, dx, dz, P, dt) {
    o.heading = angleWrap(o.heading + angleWrap(Math.atan2(dx, dz) - o.heading) * (1 - Math.exp(-7 * dt)));
    o.aimT += dt; o.fireT -= dt; o.aware = 1; o.guard = !!o.confront.warned;
    if (o.confront.fire && o.aimT > 0.6 && o.fireT <= 0 && this.combat.health > 0) { o.fireT = 0.9 + Math.random() * 0.7; this.fire(o, d, P); }
    this.draw(o, 0);
  }

  /** By the street grid towards `P` (which crossing that is, is worked out twice a second). */
  route(o, P, dt) {
    if (dist(o.x, o.z, P.x, P.z) < 45 && (o.wayT = (o.wayT ?? 0) - dt) <= 0) { o.wayT = 0.4; o.straight = lineOfSight(this.g.grid, o.x, o.z, P.x, P.z); }   // (near, and nothing in between: across)
    if (o.straight && dist(o.x, o.z, P.x, P.z) < 45) { o.way = -1; return [P.x, P.z]; }
    const graph = this.g.graph; if ((o.goT -= dt) <= 0 || o.goal < 0) { o.goT = 0.5; o.goal = graph.nearest(P.x, P.z); }
    const goal = o.goal;
    if (o.way < 0) o.way = graph.nearest(o.x, o.z);
    let n = graph.nodes[o.way];
    if (dist(o.x, o.z, n.x, n.z) < 1.5) {
      if (o.way === goal) return [P.x, P.z];
      const field = graph.field(goal);
      let best = o.way, bv = Infinity;
      for (const e of n.adj) { const v = e.len + field[e.to]; if (v < bv) { bv = v; best = e.to; } }
      o.way = best; n = graph.nodes[best];
    }
    return [n.x, n.z];
  }

  collide(o) {
    for (const c of circleContacts(this.g.grid, o.x, o.z, 0.36, tmp)) { o.x += c.nx * c.pen; o.z += c.nz * c.pen; }
    for (const c of this.g.cars) {
      if ((c.speed >= 4 && !ours(c)) || Math.abs(c.x - o.x) > c.spec.len || Math.abs(c.z - o.z) > c.spec.len) continue;
      for (const off of c.spec.offs) {
        const dx = o.x - c.x - Math.sin(c.heading) * off, dz = o.z - c.z - Math.cos(c.heading) * off, d = Math.hypot(dx, dz), r = c.spec.r + 0.36;
        if (d < r && d > 1e-4) { o.x += (dx / d) * (r - d); o.z += (dz / d) * (r - d); }
      }
    }
    for (const q of this.list) {
      if (q === o || q.mode === 'down') continue;
      const dx = o.x - q.x, dz = o.z - q.z, d = Math.hypot(dx, dz);
      if (d < 0.7 && d > 1e-4) { o.x += (dx / d) * (0.7 - d) * 0.5; o.z += (dz / d) * (0.7 - d) * 0.5; }
    }
  }

  /** Is the crouching player hidden behind a car from this officer? */
  covered(o, P) {
    const vx = P.x - o.x, vz = P.z - o.z, len2 = vx * vx + vz * vz || 1;
    return this.g.cars.some((c) => {
      if (dist(c.x, c.z, P.x, P.z) > c.spec.len / 2 + 1.8) return false;
      return c.spec.offs.some((off) => {
        const cx = c.x + Math.sin(c.heading) * off, cz = c.z + Math.cos(c.heading) * off;
        const t = clamp(((cx - o.x) * vx + (cz - o.z) * vz) / len2, 0, 1);
        return t < 0.98 && dist(o.x + vx * t, o.z + vz * t, cx, cz) < c.spec.r;
      });
    });
  }

  fire(o, d, P) {
    const p = this.g.player, car = p.inCar;
    let chance = o.soldier ? clamp(0.8 - d / 80, 0.18, 0.7) : clamp(0.7 - d / 55, 0.1, 0.65);
    if (P.speed > 4) chance *= o.soldier ? 0.7 : 0.55;
    if (car) chance *= 0.7;
    else {
      if (p.crouching) chance *= this.covered(o, P) ? 0 : 0.6;
      if (p.y > 0.1) chance *= 0.6;
    }
    o.recoil = 1;
    const hit = Math.random() < chance;
    const miss = hit ? 0 : 1.2;
    const aimY = ground.y(P.x, P.z) + (car ? 1.1 : 1.25 + p.y - p.crouch * 0.4); // (everybody stands on the terrain)
    const fx = Math.sin(o.heading), fz = Math.cos(o.heading);
    const from = new THREE.Vector3(o.x + fx * 0.72 - fz * 0.1, surface.y(o.x, o.z) + 1.36, o.z + fz * 0.72 + fx * 0.1);
    const to = new THREE.Vector3(P.x + (Math.random() - 0.5) * miss * 2, aimY + (Math.random() - 0.5) * miss, P.z + (Math.random() - 0.5) * miss * 2);
    this.combat.tracer(from, to, o.soldier ? 'rifle' : 'pistol');
    this.combat.bang(o.soldier ? 1700 : 1400, 0.7 * (1 - d / 70), o.soldier ? 'rifle' : 'pistol', o.x, o.z);
    if (!hit) { this.g.sound.weapons?.missed(o.soldier ? 'rifle' : 'pistol', from, to); return; }
    if (car) {
      strayRound(this.g, car, from.x, from.y, from.z, o.soldier ? 'rifle' : 'pistol', o.soldier ? 30 : 34);
      car.health = Math.max(0, car.health - (o.soldier ? 2.4 : 1.8) / Math.sqrt(car.mass)); this.combat.hurt(o.soldier ? 4.5 : 3.5, o);
      if (!car.spec.tank && Math.random() < (o.soldier ? 0.1 : 0.07)) { // a bullet finds a tyre
        const i = (Math.random() * car.wheels.length) | 0;
        hitTyre(this.g, car, i, o.soldier ? 'rifle' : 'pistol', from, to);
      }
    }
    else { this.combat.hurt(o.soldier ? 6 : 7, o); this.g.fx?.hit(P.x, ground.y(P.x, P.z) + 1.3, P.z, { x: Math.sin(o.heading), y: 0.1, z: Math.cos(o.heading) }, 0.8, false); } // he is hit: blood
  }

  draw(o, speed) {
    const { group, human, gun } = o.mesh, dt = this.dt || 0, chasing = !!o.confront || o.warnT > 0 || ((o.mode === 'chase' || o.mode === 'search') && this.alert);   // (the gun stays in its holster while they only want to arrest him)
    if (o.death && !o.death.gone) return; // falling or lying: deaths.js poses him
    group.position.set(o.x, ground.y(o.x, o.z), o.z); group.rotation.y = o.heading;   // (on the terrain, not at sea level)
    gun.visible = chasing || o.mode === 'down' || !!o.soldier; // holstered on the beat, and to make an arrest
    o.recoil = Math.max(0, (o.recoil || 0) - dt * 7);
    // neither he nor his shadow in the view, or behind a wall: not drawn and not posed (as the passers-by: humans.js)
    if (!view.caster(o.x, group.position.y + 0.9, o.z, 1.3, 1.9)) { human.mesh.visible = gun.visible = false; return; }
    human.mesh.visible = true;
    const hold = o.soldier ? 'long' : chasing ? 'pistol' : null;
    human.update(dt, { speed: o.mode === 'down' ? 0 : speed, hold, aim: chasing && o.aimT > 0, recoil: o.recoil, down: o.mode === 'down', stock: !!gun.userData.butt, twist: gun.userData.twist ?? 1 });
    if (o.soldier) shoulderGun(human, gun); // the AK's butt into his shoulder, his left hand on the handguard
  }
}
