// Police on foot. Beat officers patrol the sidewalks; once you are wanted they run at you and open fire.
import * as THREE from 'three';
import { circleContacts, lineOfSight } from './world.js';
import { clamp, dist, angleWrap } from './util.js';
import { createHuman, LOOKS } from './humans.js';
import { staticGun, closedHands, shoulderGun } from './weaponrig.js';
import { popTyre } from './ballistics.js';
import { ground } from './ground.js';

const BEAT = 2;        // officers patrolling around the player
const CROWD = 6;       // most officers around at once
const tmp = [];

// The army (looks.js: soldier0-2) wears olive drab and carries a rifle.

function buildOfficer(soldier, look) {
  const human = createHuman(look && LOOKS[look] ? look : soldier ? `soldier${(Math.random() * 3) | 0}` : `police${(Math.random() * 3) | 0}`);
  const gun = staticGun(soldier ? 'rifle' : 'pistol', closedHands(human)); // an AK-47 or a .45, the same detailed models the player carries, held the same way
  human.bones.RightHand.add(gun);
  return { group: human.group, human, gun };
}

export class Officers {
  constructor(g, combat) {
    this.g = g; this.combat = combat; this.list = []; this.alert = false; this.beatT = 0; this.backupT = 0;
    this.unseenT = 0; this.last = { x: 0, z: 0 }; // where the police last saw you
  }

  add(x, z, extra = {}) {
    const mesh = buildOfficer(extra.soldier, extra.look);
    const o = {
      x, z, heading: Math.random() * 6.28, hp: extra.soldier ? 140 : 100, mode: 'patrol', b: null, s: 0, dir: Math.random() < 0.5 ? 1 : -1,
      fireT: 0.3 + Math.random(), aimT: 0, way: -1, stuckT: 0, downT: 0, phase: Math.random() * 6, mesh, burst: 0, ...extra,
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

  /** Reinforcements come on foot from a block or two away, from a corner the player cannot see, and walk to them by the streets. None appear in front of the player: if no such corner is near, none come yet. */
  spawnBackup(P, soldier = false) {
    if (soldier ? this.soldiers >= this.soldierCap : this.cops >= this.crowd) return;
    const near = this.g.graph.nodes.filter((n) => { const d = dist(n.x, n.z, P.x, P.z); return d > 60 && d < 125; });
    if (!near.length) return;
    const hidden = near.filter((n) => (this.g.unseen ? this.g.unseen(n.x, n.z) : !lineOfSight(this.g.grid, n.x, n.z, P.x, P.z)));
    if (!hidden.length) { this.backupT = 1.5; return; }
    const list = hidden, n = list[Math.floor(Math.random() * list.length)];
    this.add(n.x + Math.random() * 2 - 1, n.z + Math.random() * 2 - 1, { mode: 'chase', soldier });
  }

  /** A pursuing patrol car (or army truck) that gets close stops, and its crew jump out. */
  deploy(P) {
    for (const cop of this.g.police.cops) {
      const c = cop.car, d = dist(c.x, c.z, P.x, P.z), army = !!c.army;
      if (cop.deployed && (!this.alert || d > 45)) { cop.driver.waitT = 0; if (!this.alert || d > 70) cop.deployed = false; }
      if (!this.alert || cop.deployed || cop.state !== 'pursue' || d > 28 || c.health <= 0 || c.speed > 14) continue;
      if (army ? this.soldiers >= this.soldierCap : this.cops >= this.crowd) continue;
      const crew = army ? (c.armyKind === 'truck' ? 4 : c.armyKind === 'jeep' ? 2 : 0) : 2;
      cop.deployed = true; if (!crew) continue;
      cop.driver.waitT = army ? 6 : 15;
      const lx = Math.cos(c.heading), lz = -Math.sin(c.heading), off = c.spec.r + 0.6;
      for (let i = 0; i < crew; i++) {
        const side = i % 2 ? -1 : 1, back = (i >> 1) * 1.6 - 0.8;
        const x = c.x + lx * off * side + Math.sin(c.heading) * back, z = c.z + lz * off * side + Math.cos(c.heading) * back;
        if (!this.g.grid.pointIn(x, z)) this.add(x, z, { mode: 'chase', soldier: army });
      }
    }
  }

  get cops() { return this.list.reduce((n, o) => n + (o.soldier ? 0 : 1), 0); }
  get soldiers() { return this.list.reduce((n, o) => n + (o.soldier ? 1 : 0), 0); }
  get crowd() { return [6, 6, 6, 7, 8, 9][this.g.wanted?.level || 0]; }
  get soldierCap() { return [0, 0, 0, 0, 10, 14][this.g.wanted?.level || 0]; } // four stars brings the army

  /** `info` says how he was hit (see ballistics.hitInfo), so he can fall the right way. */
  damage(o, amount, info = null) {
    if (info) o.hitInfo = info;
    o.hp -= amount;
    if (o.hp <= 0 && o.mode !== 'down') this.knockDown(o);
    else if (o.mode !== 'down') this.g.comms?.bark('cover', o); // wounded and still standing: he shouts for cover
  }
  knockDown(o) {
    o.mode = 'down'; o.downT = 20; this.g.places.drop(o.x, o.z, o.soldier ? 45 : 25);
    // the fall is played by deaths.js on his own skeleton, his gun still in his hand
    o.death = this.g.deaths?.start(o.mesh.human, { x: o.x, z: o.z, heading: o.heading, lethal: true, info: o.hitInfo });
    o.mesh.gun.visible = true;
  }

  update(dt, P) {
    this.dt = dt;
    const g = this.g;
    const hidden = !!g.hidden; // in a hideout: nobody can see you and they give up
    if (hidden || !g.wanted.armed) this.alert = false;
    else if (!this.alert) {
      this.alert = true; this.backupT = 3; this.unseenT = 0; this.last = { x: P.x, z: P.z };
      g.hud.toast('POLICE ARE ARMED', 'Lose them, or hide at a green REFUGIO', true);
    }

    this.beatT -= dt;
    if (this.beatT <= 0) { this.beatT = 0.7; if (this.list.filter((o) => o.b && o.mode !== 'down').length < BEAT) this.spawnBeat(P); }
    if (this.alert) {
      this.backupT -= dt;
      const stars = g.wanted.level;
      const active = this.list.filter((o) => o.mode === 'chase' && !o.soldier && dist(o.x, o.z, P.x, P.z) < 75).length;
      // No reinforcements once they have lost track of you.
      if (this.backupT <= 0) {
        this.backupT = [9, 9, 8, 6, 5, 4.8][stars];
        if (this.unseenT < 8 && active < [0, 0, 2, 4, 5, 5][stars]) this.spawnBackup(P);
      }
    }
    this.deploy(P);

    let seeing = 0, nearest = Infinity;
    for (const o of this.list) {
      const dx = P.x - o.x, dz = P.z - o.z, d = Math.hypot(dx, dz);
      if (o.mode === 'down') { o.downT -= dt; if (o.downT <= 0) this.remove(o); else this.draw(o, 0); continue; }
      if (d > 170) { this.remove(o); continue; }
      nearest = Math.min(nearest, d);
      const sight = !hidden && d < 55 && lineOfSight(g.grid, o.x, o.z, P.x, P.z);
      const facing = Math.cos(angleWrap(Math.atan2(dx, dz) - o.heading));
      if (sight && (this.alert ? d < 45 : d < 8 || (d < 28 && facing > 0.4))) seeing++;
      if (this.alert && d < 85) { if (o.mode !== 'chase' && sight) g.comms?.bark('spot', o); o.mode = 'chase'; }
      else if (!this.alert && o.mode === 'chase') o.mode = o.b ? 'patrol' : 'leave';

      let speed = 0, tx = o.x, tz = o.z;
      if (o.mode === 'patrol') {
        if (o.b) { // an officer with no beat (placed by hand) simply holds his post
          const [rx, rz] = g.peds.ring(o.b, o.s), gap = dist(o.x, o.z, rx, rz);
          if (gap < 1) o.s += o.dir * 1.3 * dt;
          tx = rx; tz = rz; speed = gap > 3 ? 2.6 : gap > 0.05 ? 1.3 : 0;
        }
      } else if (o.mode === 'leave') {
        if (d > 45 || (!sight && !hidden)) { this.remove(o); continue; } // when you hide they walk away
        tx = o.x - dx; tz = o.z - dz; speed = 1.6;
      } else if (sight) {
        o.way = -1; tx = P.x; tz = P.z;
        speed = d > 20 ? 5.2 : d > 10 ? 3.2 : 0;
      } else {
        // Head for you while the radio is fresh, then for the last place you were seen.
        const goal = this.unseenT < 5 ? P : this.last;
        if (dist(o.x, o.z, goal.x, goal.z) > 3) { [tx, tz] = this.route(o, goal); speed = 5.2; }
      }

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
      const look = o.mode === 'chase' && sight ? Math.atan2(dx, dz) : speed > 0 ? toward : o.heading;
      o.heading = angleWrap(o.heading + angleWrap(look - o.heading) * (1 - Math.exp(-10 * dt)));

      if (o.mode === 'chase' && sight && d < (o.soldier ? 55 : 32) && this.combat.health > 0) {
        o.aimT += dt; o.fireT -= dt;
        if (o.aimT > (o.soldier ? 0.4 : 0.7) && o.fireT <= 0) {
          // soldiers fire three-round bursts, officers single shots
          if (o.soldier) { o.burst = (o.burst + 1) % 4; o.fireT = o.burst ? 0.11 : 0.7 + Math.random() * 0.6; } else o.fireT = 0.9 + Math.random() * 0.8;
          this.fire(o, d, P);
        }
      } else o.aimT = 0;

      for (const c of g.cars) {
        if (Math.abs(c.x - o.x) > 8 || Math.abs(c.z - o.z) > 8 || c.speed < 4 || c.distTo(o.x, o.z) > 0.4) continue;
        this.knockDown(o);
        if (c === g.player.inCar) { this.combat.wanted(55, o.soldier ? 'RAN OVER A SOLDIER' : 'HIT A POLICE OFFICER'); g.wanted.kill(o.soldier ? 'soldier' : true); }
        break;
      }
      this.draw(o, speed);
    }
    this.list = this.list.filter((o) => !o.gone);
    if (seeing || g.copInfo.seeing) { this.unseenT = 0; this.last = { x: P.x, z: P.z }; } else this.unseenT += dt;
    return { seeing, nearest };
  }

  /** No line of sight: follow the street grid towards the player. */
  route(o, P) {
    const graph = this.g.graph, goal = graph.nearest(P.x, P.z);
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
      if (c.speed >= 4 || Math.abs(c.x - o.x) > c.spec.len || Math.abs(c.z - o.z) > c.spec.len) continue;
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
    const from = new THREE.Vector3(o.x + fx * 0.72 - fz * 0.1, ground.y(o.x, o.z) + 1.36, o.z + fz * 0.72 + fx * 0.1);
    const to = new THREE.Vector3(P.x + (Math.random() - 0.5) * miss * 2, aimY + (Math.random() - 0.5) * miss, P.z + (Math.random() - 0.5) * miss * 2);
    this.combat.tracer(from, to);
    this.combat.bang(o.soldier ? 1700 : 1400, 0.7 * (1 - d / 70), o.soldier ? 'rifle' : 'pistol', o.x, o.z);
    if (!hit) return;
    if (car) {
      car.health = Math.max(0, car.health - (o.soldier ? 2.4 : 1.8) / Math.sqrt(car.mass)); this.combat.hurt(o.soldier ? 4.5 : 3.5, o);
      if (!car.spec.tank && Math.random() < (o.soldier ? 0.1 : 0.07)) { // a bullet finds a tyre
        const i = (Math.random() * car.wheels.length) | 0;
        if (car.puncture(i)) popTyre(this.g, car, i);
      }
    }
    else { this.combat.hurt(o.soldier ? 6 : 7, o); this.g.fx?.hit(P.x, ground.y(P.x, P.z) + 1.3, P.z, { x: Math.sin(o.heading), y: 0.1, z: Math.cos(o.heading) }, 0.8, false); } // he is hit: blood
  }

  draw(o, speed) {
    const { group, human, gun } = o.mesh, dt = this.dt || 0, chasing = o.mode === 'chase';
    if (o.death && !o.death.gone) return; // falling or lying: deaths.js poses him
    group.position.set(o.x, ground.y(o.x, o.z), o.z); group.rotation.y = o.heading;   // (on the terrain, not at sea level)
    gun.visible = chasing || o.mode === 'down' || !!o.soldier; // holstered on the beat
    o.recoil = Math.max(0, (o.recoil || 0) - dt * 7);
    const hold = o.soldier ? 'long' : chasing ? 'pistol' : null;
    human.update(dt, { speed: o.mode === 'down' ? 0 : speed, hold, aim: chasing && o.aimT > 0, recoil: o.recoil, down: o.mode === 'down', stock: !!gun.userData.butt, twist: gun.userData.twist ?? 1 });
    if (o.soldier) shoulderGun(human, gun); // the AK's butt into his shoulder, his left hand on the handguard
  }
}
