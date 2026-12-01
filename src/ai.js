// Traffic drivers, pedestrians and police — kept simple on purpose.
import * as THREE from 'three';
import { clamp, dist } from './util.js';
import { circleContacts, lineOfSight } from './world.js';

// ---------------------------------------------------------------- AI driver (lane following on the road graph)
export class AIDriver {
  constructor(car, graph, cruise = 11) {
    Object.assign(this, { car, graph, cruise });
    this.from = 0; this.to = 0; this.next = -1;
    this.goal = -1; this.goals = []; this.goalField = null; this.stopAtGoal = false; this.finished = false;
    this.chase = null; this.stuckT = 0; this.reverseT = 0; this.blockedT = 0; this.ignoreT = 0; this.waitT = 0;
    car.driver = this;
  }
  placeOnEdge(a, b, t) {
    this.from = a; this.to = b; this.next = -1;
    const L = this.graph.lane(a, b);
    this.car.place(L.sx + L.dx * L.len * t, L.sz + L.dz * L.len * t, Math.atan2(L.dx, L.dz));
  }
  /** Re-attach to the nearest edge (after a chase or a shove). */
  resync() {
    const c = this.car, n = this.graph.nearest(c.x, c.z), fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    let best = null, bd = -Infinity;
    for (const e of this.graph.nodes[n].adj) {
      const B = this.graph.nodes[e.to], A = this.graph.nodes[n];
      const d = ((B.x - A.x) * fx + (B.z - A.z) * fz) / e.len;
      if (d > bd) { bd = d; best = e.to; }
    }
    this.from = n; this.to = best; this.next = -1;
  }
  setGoal(id) { if (id === this.goal) return; this.goal = id; this.goalField = this.graph.field(id); }
  clearGoal() { this.goal = -1; this.goalField = null; }
  chooseNext(at, prev) {
    if (this.goal === at) {
      if (this.goals.length) this.setGoal(this.goals.shift());
      else if (this.stopAtGoal) { this.finished = true; return -1; }
      else this.clearGoal();
    }
    const adj = this.graph.nodes[at].adj;
    if (this.goalField) {
      let best = -1, bv = Infinity;
      for (const e of adj) { const v = e.len + this.goalField[e.to] + (e.to === prev ? 80 : 0); if (v < bv) { bv = v; best = e.to; } }
      return best;
    }
    const opts = adj.filter((e) => e.to !== prev), list = opts.length ? opts : adj;
    return list[Math.floor(Math.random() * list.length)].to;
  }
  scanAhead(w, fx, fz, vF) {
    const c = this.car, range = 9 + Math.abs(vF) * 1.5; let best = Infinity;
    const half0 = c.spec.len / 2;
    const ahead = (x, z, half, gap) => {
      const dx = x - c.x, dz = z - c.z;
      if (Math.abs(dx) > range + 12 || Math.abs(dz) > range + 12) return;
      const lf = dx * fx + dz * fz; if (lf <= 0 || lf > range + gap) return;
      if (Math.abs(-dx * fz + dz * fx) < half) best = Math.min(best, lf - gap);
    };
    for (const o of w.cars) if (o !== c && !(this.chase && o === this.chase.car)) ahead(o.x, o.z, c.spec.r + o.spec.r + 0.3, half0 + o.spec.len / 2);
    for (const p of w.peds) if (!p.down) ahead(p.x, p.z, c.spec.r + 0.5, half0 - 1);
    if (w.playerOnFoot) ahead(w.playerOnFoot.x, w.playerOnFoot.z, c.spec.r + 0.5, half0 - 1);
    return best;
  }
  update(dt, w) {
    const c = this.car;
    if (c.health <= 0 || this.waitT > 0) { this.waitT -= dt; c.setControls(0, 1, 0, false, dt, true); return; }
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading), vF = c.vF;
    let tx, tz, target = this.cruise;

    if (this.chase) {
      tx = this.chase.x; tz = this.chase.z;
      const d = dist(tx, tz, c.x, c.z), stand = this.chase.standoff;
      const gap = d - stand - 2; // close in, then hold position instead of shoving the target
      if (gap < 8) target = Math.min(target, Math.max(0, gap) * 0.8 + this.chase.speed * clamp(gap / 6, 0, 1));
    } else {
      let L = this.graph.lane(this.from, this.to);
      let t = (c.x - L.sx) * L.dx + (c.z - L.sz) * L.dz;
      if (this.next < 0 && !this.finished && t > L.len - 22) this.next = this.chooseNext(this.to, this.from);
      if (this.next >= 0 && t > L.len - this.graph.width(this.to, this.next) * 0.5 - 0.5) {
        this.from = this.to; this.to = this.next; this.next = -1;
        L = this.graph.lane(this.from, this.to);
        t = (c.x - L.sx) * L.dx + (c.z - L.sz) * L.dz;
      }
      const tt = t + 4.5 + Math.abs(vF) * 0.45;
      if (tt <= L.len || this.next < 0) {
        const k = Math.min(tt, L.len); tx = L.sx + L.dx * k; tz = L.sz + L.dz * k;
        if (this.finished) target = Math.min(target, Math.max(0, (L.len - 4 - t) * 0.5));
      } else {
        const L2 = this.graph.lane(this.to, this.next), o = Math.min(tt - L.len, L2.len);
        tx = L2.sx + L2.dx * o; tz = L2.sz + L2.dz * o;
        if (L.dx * L2.dx + L.dz * L2.dz < 0.7) target = Math.min(target, 5.5 + (L.len - t) * 0.3);
      }
    }

    const obs = this.scanAhead(w, fx, fz, vF);
    if (obs < Infinity && this.ignoreT <= 0) target = Math.min(target, Math.max(0, (obs - 3) * 0.8));
    if (target < 0.5 && obs < Infinity) { this.blockedT += dt; if (this.blockedT > 5) { this.ignoreT = 1.5; this.blockedT = 0; } } else this.blockedT = 0;
    this.ignoreT -= dt;

    const dx = tx - c.x, dz = tz - c.z;
    const ang = Math.atan2(-dx * fz + dz * fx, dx * fx + dz * fz);
    if (this.reverseT > 0) { this.reverseT -= dt; c.setControls(0, 1, clamp(ang * 2, -1, 1), false, dt); return; }
    if (target > 2 && Math.abs(vF) < 0.7) { this.stuckT += dt; if (this.stuckT > 2.2) { this.reverseT = 1.3; this.stuckT = 0; } }
    else this.stuckT = Math.max(0, this.stuckT - dt);

    const err = target - vF;
    let thr = err > 0 ? clamp(err * 0.35, 0, 1) : 0, brk = err < 0 ? clamp(-err * 0.3, 0, 1) : 0;
    if (target < 0.3 && vF < 1) { thr = 0; brk = 1; }
    c.setControls(thr, brk, clamp(-ang * 2, -1, 1), false, dt, true);
  }
}

// ---------------------------------------------------------------- pedestrians (walk around block sidewalks)
const CLOTHES = ['#f2efe6', '#e9e2cf', '#c8102e', '#3f8f8a', '#d9a441', '#596037', '#8aa7c4', '#e8a598', '#4a4a4a'];
const SKIN = ['#8d5a3b', '#c08a62', '#e0b48c', '#5c3a24', '#a8714c'];
const pc = [];

export class Pedestrians {
  constructor(scene, blocks, grid, count = 70) {
    this.grid = grid; this.list = [];
    this.blocks = blocks.filter((b) => b.style !== 'puerto');
    const body = new THREE.BoxGeometry(0.46, 1.5, 0.3).translate(0, 0.75, 0);
    const head = new THREE.SphereGeometry(0.16, 8, 6).translate(0, 1.68, 0);
    this.bodies = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 0.9 }), count);
    this.heads = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ roughness: 0.8 }), count);
    this.bodies.castShadow = true;
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      this.bodies.setColorAt(i, col.set(CLOTHES[i % CLOTHES.length]));
      this.heads.setColorAt(i, col.set(SKIN[i % SKIN.length]));
      this.list.push({ x: 0, z: 0, heading: 0, s: 0, dir: 1, speed: 1.2, pause: 0, ox: 0, oz: 0, fvx: 0, fvz: 0, fleeT: 0, down: false, downT: 0, phase: Math.random() * 9, b: null });
    }
    scene.add(this.bodies, this.heads);
    this.dummy = new THREE.Object3D();
  }
  ring(b, s) {
    const x0 = b.x0 + 1.3, x1 = b.x1 - 1.3, z0 = b.z0 + 1.3, z1 = b.z1 - 1.3, w = x1 - x0, h = z1 - z0;
    s = ((s % (2 * (w + h))) + 2 * (w + h)) % (2 * (w + h));
    if (s < w) return [x0 + s, z0];
    if (s < w + h) return [x1, z0 + s - w];
    if (s < 2 * w + h) return [x1 - (s - w - h), z1];
    return [x0, z1 - (s - 2 * w - h)];
  }
  respawn(p, px, pz, min, max) {
    for (let k = 0; k < 20; k++) {
      const b = this.blocks[Math.floor(Math.random() * this.blocks.length)];
      const d = dist((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, px, pz);
      if (d < min || d > max) continue;
      Object.assign(p, { b, s: Math.random() * 400, dir: Math.random() < 0.5 ? 1 : -1, speed: 1 + Math.random() * 0.7, ox: 0, oz: 0, down: false, fleeT: 0 });
      [p.x, p.z] = this.ring(b, p.s); return;
    }
  }
  /** Returns peds knocked down this frame by `car` objects: [{ped, car}] */
  update(dt, cars, px, pz) {
    const hits = [];
    for (const p of this.list) {
      if (!p.b || dist(p.x, p.z, px, pz) > 125) { this.respawn(p, px, pz, p.b ? 60 : 8, 115); if (!p.b) continue; }
      if (p.down) { p.downT -= dt; if (p.downT <= 0) { p.down = false; p.fleeT = 2; } }
      else {
        for (const c of cars) {
          const d = dist(c.x, c.z, p.x, p.z), sp = c.speed;
          if (d > c.spec.len / 2 + 12) continue;
          const edge = c.distTo(p.x, p.z);
          if (edge < 0.35 && sp > 3) { p.down = true; p.downT = 9; hits.push({ ped: p, car: c }); c.vx *= 0.95; c.vz *= 0.95; break; }
          if (edge < 0.4) { const k = (0.4 - edge) / (d || 1); p.ox += (p.x - c.x) * k; p.oz += (p.z - c.z) * k; }
          if (sp > 6 && d < 11 && p.fleeT <= 0) { p.fleeT = 1.4; p.fvx = (p.x - c.x) / (d || 1); p.fvz = (p.z - c.z) / (d || 1); }
        }
        if (!p.down) {
          if (p.fleeT > 0) { p.fleeT -= dt; p.ox += p.fvx * 4.5 * dt; p.oz += p.fvz * 4.5 * dt; }
          else {
            if (p.pause > 0) p.pause -= dt;
            else { p.s += p.dir * p.speed * dt; if (Math.random() < 0.002) p.pause = 1 + Math.random() * 3; }
            const k = Math.exp(-0.8 * dt); p.ox *= k; p.oz *= k;
          }
          const ol = Math.hypot(p.ox, p.oz); if (ol > 4) { p.ox *= 4 / ol; p.oz *= 4 / ol; }
        }
      }
      const [bx, bz] = this.ring(p.b, p.s);
      let x = bx + p.ox, z = bz + p.oz;
      for (const c of circleContacts(this.grid, x, z, 0.3, pc)) { x += c.nx * c.pen; z += c.nz * c.pen; }
      p.ox = x - bx; p.oz = z - bz;
      const mx = x - p.x, mz = z - p.z;
      if (!p.down && mx * mx + mz * mz > 1e-5) { p.heading = Math.atan2(mx, mz); p.phase += Math.hypot(mx, mz) * 6; }
      p.x = x; p.z = z;
    }
    this.draw();
    return hits;
  }
  draw() {
    const d = this.dummy;
    this.list.forEach((p, i) => {
      if (p.down) { d.position.set(p.x, 0.17, p.z); d.rotation.set(-Math.PI / 2, p.heading, 0, 'YXZ'); }
      else { d.position.set(p.x, Math.abs(Math.sin(p.phase)) * 0.05, p.z); d.rotation.set(0, p.heading, 0); }
      d.updateMatrix(); this.bodies.setMatrixAt(i, d.matrix); this.heads.setMatrixAt(i, d.matrix);
    });
    this.bodies.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
  }
  near(x, z, r) { let n = 0; for (const p of this.list) if (!p.down && dist(p.x, p.z, x, z) < r) n++; return n; }
}

// ---------------------------------------------------------------- police: patrol → tail → pursue → search
export class Police {
  constructor() { this.cops = []; }
  add(car, driver) { this.cops.push({ car, driver, state: 'patrol', lostT: 99, lastX: 0, lastZ: 0, arrestT: 0, repath: 0 }); }
  remove(car) { this.cops = this.cops.filter((c) => c.car !== car); }
  update(dt, g, P) {
    const s = g.susp.value; let seeing = 0, nearest = Infinity, arrested = false;
    for (const cop of this.cops) {
      const c = cop.car, d = dist(P.x, P.z, c.x, c.z); nearest = Math.min(nearest, d);
      let sees = false;
      if (d < 60 && c.health > 0 && !g.hidden) {
        const cos = ((P.x - c.x) * Math.sin(c.heading) + (P.z - c.z) * Math.cos(c.heading)) / (d || 1);
        if (d < 18 || cos > 0.35) sees = lineOfSight(g.grid, c.x, c.z, P.x, P.z);
      }
      cop.sees = sees;
      if (sees) { seeing++; cop.lastX = P.x; cop.lastZ = P.z; cop.lostT = 0; } else cop.lostT += dt;

      if (g.hidden) cop.state = 'patrol'; // the player is in a hideout
      else if (s >= 100) { cop.state = 'pursue'; cop.lastX = P.x; cop.lastZ = P.z; }
      else if (s >= 75 && (sees || cop.lostT < 6)) cop.state = 'pursue';
      else if (s >= 50 && sees) cop.state = 'tail';
      else if (cop.state !== 'patrol') cop.state = cop.lostT < 14 && s >= 25 ? 'search' : 'patrol';

      const drv = cop.driver, wasChasing = !!drv.chase;
      if (cop.state === 'pursue' || cop.state === 'tail') {
        const tail = cop.state === 'tail';
        drv.cruise = tail ? 16 : 30;
        if (sees && d < 45) drv.chase = { x: P.x, z: P.z, standoff: tail ? 16 : 3, speed: P.speed, car: g.player.inCar };
        else { drv.chase = null; cop.repath -= dt; if (cop.repath <= 0) { drv.setGoal(g.graph.nearest(cop.lastX, cop.lastZ)); cop.repath = 1; } }
      } else if (cop.state === 'search') {
        drv.chase = null; drv.cruise = 15; drv.setGoal(g.graph.nearest(cop.lastX, cop.lastZ));
      } else { drv.chase = null; drv.cruise = 11; drv.clearGoal(); }
      if (wasChasing && !drv.chase) drv.resync();
      c.siren = cop.state === 'pursue';

      if (cop.state === 'pursue' && d < 8 && P.speed < 2.5) cop.arrestT += dt; else cop.arrestT = 0;
      if (cop.arrestT > 2.2) arrested = true;
    }
    return { seeing, nearest, arrested };
  }
}

