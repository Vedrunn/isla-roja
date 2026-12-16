// Traffic drivers, pedestrians and police — kept simple on purpose.
import { CIVILIANS } from './looks.js';
import * as THREE from 'three';
import { clamp, dist } from './util.js';
import { now } from './deaths.js';
import { circleContacts, lineOfSight } from './world.js';
import { Crowd } from './humans.js';

const CORNER_V = (w) => (w < 9 ? 3.4 : w < 13 ? 5 : 7); // how fast a street lets you take its corner (m/s)
let drivers = 0;

/**
 * The rounded corner that takes lane L (a→b) onto lane L2 (b→c): a circular arc tangent to both lanes.
 * Returns null when the road runs straight on, { turnaround } at a dead end, else the arc's points.
 */
function corner(L, L2, wMin) {
  const dot = L.dx * L2.dx + L.dz * L2.dz, cross = L.dx * L2.dz - L.dz * L2.dx;
  if (dot > 0.98) return null;
  if (dot < -0.3 || Math.abs(cross) < 0.15) return { turnaround: true };
  const t1 = ((L2.sx - L.sx) * L2.dz - (L2.sz - L.sz) * L2.dx) / cross; // where the two lane lines cross
  const cx = L.sx + L.dx * t1, cz = L.sz + L.dz * t1;
  const th = Math.acos(clamp(dot, -1, 1)), R = clamp(wMin * 0.42, 2.6, 8), k = R * Math.tan(th / 2);
  const right = cross > 0, nx = right ? -L.dz : L.dz, nz = right ? L.dx : -L.dx; // unit normal towards the centre of the turn
  const p0x = cx - L.dx * k, p0z = cz - L.dz * k, ox = p0x + nx * R, oz = p0z + nz * R;
  const arc = [], N = 8;
  for (let i = 0; i <= N; i++) {
    const a = (th * i) / N;
    arc.push([ox + R * (-nx * Math.cos(a) + L.dx * Math.sin(a)), oz + R * (-nz * Math.cos(a) + L.dz * Math.sin(a))]);
  }
  return { arc, t0: t1 - k, mid: N / 2, right };
}

/** Nearest point on a polyline to (x, z), then the point `ahead` metres further along it. */
function follow(path, x, z, ahead) {
  let best = Infinity, bi = 0, bu = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], sx = bx - ax, sz = bz - az, l2 = sx * sx + sz * sz || 1;
    const u = clamp(((x - ax) * sx + (z - az) * sz) / l2, 0, 1), d2 = (ax + sx * u - x) ** 2 + (az + sz * u - z) ** 2;
    if (d2 < best) { best = d2; bi = i; bu = u; }
  }
  let i = bi, u = bu, rem = ahead;
  for (;;) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], l = Math.hypot(bx - ax, bz - az), left = l * (1 - u);
    if (rem <= left || i >= path.length - 2) { const k = l ? Math.min(1, u + rem / l) : 1; return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, index: bi }; }
    rem -= left; i++; u = 0;
  }
}

// ---------------------------------------------------------------- AI driver (lane following on the road graph)
export class AIDriver {
  constructor(car, graph, cruise = 11) {
    Object.assign(this, { car, graph, cruise });
    this.id = drivers++;
    this.from = 0; this.to = 0; this.next = -1;
    this.goal = -1; this.goals = []; this.goalField = null; this.stopAtGoal = false; this.finished = false;
    this.chase = null; this.stuckT = 0; this.reverseT = 0; this.blockedT = 0; this.ignoreT = 0; this.waitT = 0; this.yieldT = 0; this.yieldOffT = 0; this.stillT = 0;
    this.exitV = 0; this.detourT = 0; this.detourK = 0; this.blocker = null;
    car.driver = this; car.steerMul = 1.45; // traffic can lock the wheels round further, so it takes tight corners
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
  /** Distance to the first thing in the way along (ux, uz): a car, a pedestrian or the player on foot. Parked cars at the kerb are not in the way. */
  scanAhead(w, ux, uz, vF) {
    const c = this.car, range = 9 + Math.abs(vF) * 1.5; let best = Infinity;
    const half0 = c.spec.len / 2;
    this.blocker = null;
    const ahead = (x, z, reach, gap, who) => {
      const dx = x - c.x, dz = z - c.z;
      if (Math.abs(dx) > range + 12 || Math.abs(dz) > range + 12) return;
      const lf = dx * ux + dz * uz; if (lf <= 0 || lf > range + gap) return;
      if (Math.abs(-dx * uz + dz * ux) < reach && lf - gap < best) { best = lf - gap; this.blocker = who; }
    };
    for (const o of w.cars) if (o !== c && !(this.chase && o === this.chase.car)) ahead(o.x, o.z, c.spec.r + o.spec.r * (o.driver ? 1 : 0.72) + 0.25, half0 + o.spec.len / 2, o);
    for (const p of w.peds) if (!p.down) ahead(p.x, p.z, c.spec.r + 0.5, half0 - 1, p);
    if (w.playerOnFoot) ahead(w.playerOnFoot.x, w.playerOnFoot.z, c.spec.r + 0.5, half0 - 1, w.playerOnFoot);
    return best;
  }
  /**
   * Give way at the junction ahead. Returns how far the car may still travel before it must stop, or Infinity.
   * Whoever would arrive first goes first; a car already in the middle always goes on, and oncoming cars
   * only matter to a car that turns across them.
   */
  junction(w, L, t, left) {
    const node = this.graph.nodes[this.to], c = this.car, vF = c.vF;
    node.half ??= Math.max(...node.adj.map((e) => e.w)) / 2 + 1;
    const h = node.half, dNode = L.len - t;
    if (dNode > 20 + Math.abs(vF) * 0.8 || dNode < h + 0.6) return Infinity; // far away, or already committed
    const mine = (dNode - h) / Math.max(Math.abs(vF), 3);
    for (const o of w.cars) {
      if (o === c || o.health <= 0) continue;
      const dx = o.x - node.x, dz = o.z - node.z;
      if (Math.abs(dx) > h + 14 || Math.abs(dz) > h + 14) continue;
      const ofx = Math.sin(o.heading), ofz = Math.cos(o.heading), same = ofx * L.dx + ofz * L.dz;
      if (same > 0.7 || (same < -0.7 && !left)) continue; // same way: scanAhead deals with it; oncoming only crosses a left turn
      const os = o.speed, ai = o.driver instanceof AIDriver, run = os > 0.5 || ai;
      if (!run && os < 0.5) continue; // parked or abandoned
      const od = Math.hypot(dx, dz), inside = Math.abs(dx) < h && Math.abs(dz) < h;
      if (inside) { if (os > 0.3 || ai) return Math.max(0, dNode - h - 0.8); continue; }
      if (-(dx * ofx + dz * ofz) / (od || 1) < 0.35) continue; // not heading for the junction
      const theirs = (od - h) / Math.max(os, 3);
      const first = theirs < mine - 0.3 || (Math.abs(theirs - mine) <= 0.3 && (!ai || o.driver.id < this.id));
      if (first) return Math.max(0, dNode - h - 0.8);
    }
    return Infinity;
  }
  update(dt, w) {
    const c = this.car;
    if (c.health <= 0 || this.waitT > 0) { this.waitT -= dt; c.setControls(0, 1, 0, false, dt, true); return; }
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading), vF = c.vF;
    let tx, tz, target = this.cruise, steerLaw = null;

    if (this.chase) {
      tx = this.chase.x; tz = this.chase.z;
      const d = dist(tx, tz, c.x, c.z), stand = this.chase.standoff;
      const gap = d - stand - 2; // close in, then hold position instead of shoving the target
      if (gap < 8) target = Math.min(target, Math.max(0, gap) * 0.8 + this.chase.speed * clamp(gap / 6, 0, 1));
    } else {
      let L = this.graph.lane(this.from, this.to);
      let t = (c.x - L.sx) * L.dx + (c.z - L.sz) * L.dz;
      if (this.next < 0 && !this.finished && t > L.len - 45) this.next = this.chooseNext(this.to, this.from);
      let L2 = null, cor = null;
      if (this.next >= 0) {
        L2 = this.graph.lane(this.to, this.next);
        cor = corner(L, L2, Math.min(L.w, L2.w));
      }
      // the line to follow: this lane, round the corner, then the next lane
      const path = [[L.sx - L.dx * 10, L.sz - L.dz * 10]];
      const left = !!cor && !cor.turnaround && !cor.right;
      if (cor?.arc) {
        const a = cor.arc, p0 = a[0], p1 = a.at(-1);
        path.push([p0[0] - L.dx * 8, p0[1] - L.dz * 8], ...a, [p1[0] + L2.dx * 8, p1[1] + L2.dz * 8]);
      } else if (cor?.turnaround) path.push([L.sx + L.dx * L.len, L.sz + L.dz * L.len], [L2.sx + L2.dx * 6, L2.sz + L2.dz * 6]);
      else if (L2) path.push([L.sx + L.dx * L.len, L.sz + L.dz * L.len], [L2.sx + L2.dx * Math.min(L2.len, 30), L2.sz + L2.dz * Math.min(L2.len, 30)]);
      else path.push([L.sx + L.dx * L.len, L.sz + L.dz * L.len]);
      const look = clamp(2.8 + Math.abs(vF) * 0.55, 3.5, 11);
      let tgt = follow(path, c.x, c.z, look);
      // pass the middle of the corner (or the end of a straight lane): on to the next lane
      const passed = cor?.arc ? tgt.index >= 1 + cor.mid : cor?.turnaround ? t > L.len - 1 : L2 && t > L.len - 1;
      if (passed) {
        this.exitV = cor?.arc ? CORNER_V(Math.min(L.w, L2.w)) : 0; // keep the corner speed until the car has straightened up
        this.from = this.to; this.to = this.next; this.next = -1;
        L = this.graph.lane(this.from, this.to); t = (c.x - L.sx) * L.dx + (c.z - L.sz) * L.dz; cor = null; L2 = null;
        tgt = follow([[L.sx - L.dx * 10, L.sz - L.dz * 10], [L.sx + L.dx * L.len, L.sz + L.dz * L.len]], c.x, c.z, look);
      }
      tx = tgt.x; tz = tgt.z; steerLaw = 'pursuit';
      if (L.w < 9) target = Math.min(target, 7.5);
      if (cor?.arc) target = Math.min(target, Math.sqrt(CORNER_V(Math.min(L.w, L2.w)) ** 2 + 6.4 * Math.max(0, cor.t0 - t)));
      else if (cor?.turnaround) target = Math.min(target, 3 + (L.len - t) * 0.3);
      if (this.exitV) { if (t < 14) target = Math.min(target, this.exitV + Math.max(0, t) * 0.3); else this.exitV = 0; }
      // a car (or a wreck) stopped in the lane: go round it through the other lane once the road is clear
      this.detourT -= dt;
      const want = this.detourT > 0 && !cor && L.len - t > 22 ? 1 : 0;
      this.detourK += (want - this.detourK) * Math.min(1, dt * 1.6);
      if (this.detourK > 0.01) { tx += L.dz * 3.4 * this.detourK; tz -= L.dx * 3.4 * this.detourK; }
      if (this.finished) target = Math.min(target, Math.max(0, (L.len - 4 - t) * 0.5));
      if (this.yieldOffT <= 0) {
        const stop = this.junction(w, L, t, left);
        if (stop < Infinity) {
          target = Math.min(target, Math.sqrt(7 * stop));
          this.yieldT += dt; if (this.yieldT > 7) { this.yieldOffT = 4; this.yieldT = 0; } // gridlock: somebody has to go
        } else this.yieldT = Math.max(0, this.yieldT - dt);
      } else this.yieldOffT -= dt;
    }

    const dl = Math.hypot(tx - c.x, tz - c.z) || 1, obs = this.scanAhead(w, (tx - c.x) / dl, (tz - c.z) / dl, vF);
    if (obs < Infinity && this.ignoreT <= 0) target = Math.min(target, Math.max(0, (obs - 3) * 0.8));
    if (target < 0.5 && obs < Infinity) {
      this.blockedT += dt;
      if (this.blockedT > 2.5 && this.detourT <= 0 && this.blocker?.speed < 0.5 && !this.chase) this.detourT = 7;
      if (this.blockedT > 9) { this.ignoreT = 1.5; this.blockedT = 0; }
    } else this.blockedT = 0;
    this.ignoreT -= dt;
    this.stillT = Math.abs(vF) < 0.4 ? this.stillT + dt : 0; // how long this car has been going nowhere

    const dx = tx - c.x, dz = tz - c.z;
    const ang = Math.atan2(-dx * fz + dz * fx, dx * fx + dz * fz); // positive: the target is on the right
    if (this.chase) { // straight at the target: no faster than the arc there allows on this ground (6 m/s² of grip on dry asphalt, less on dirt, wet or cobbles)
      const s = Math.abs(Math.sin(Math.min(Math.abs(ang), Math.PI / 2))), R = s > 0.05 ? Math.hypot(dx, dz) / (2 * s) : Infinity;
      target = Math.min(target, Math.max(5, Math.sqrt(6 * (c.telemetry.surfaceGrip || 1) * R)));
    }
    if (this.reverseT > 0) { this.reverseT -= dt; c.setControls(0, 1, clamp(ang * 2, -1, 1), false, dt); return; }
    if (target > 2 && Math.abs(vF) < 0.7) { this.stuckT += dt; if (this.stuckT > 2.2) { this.reverseT = 1.3; this.stuckT = 0; } }
    else this.stuckT = Math.max(0, this.stuckT - dt);

    const err = target - vF;
    let thr = err > 0 ? clamp(err * 0.35, 0, 1) : 0, brk = err < 0 ? clamp(-err * 0.3, 0, 1) : 0;
    if (target < 0.3 && vF < 1) { thr = 0; brk = 1; }
    { const beta = Math.abs(Math.atan2(c.vLat || 0, Math.abs(c.vLong || 0) + 0.5)); if (beta > 0.2) thr *= Math.max(0, 1 - (beta - 0.2) * 3); } // sliding (after a shunt, on dirt): lift off until it gathers itself
    let steer;
    if (steerLaw === 'pursuit') { // pure pursuit: the wheel angle that arcs through the target point
      const delta = Math.atan2(2 * c.spec.wheelbase * Math.sin(ang), dl);
      const lock = c.steerLock(vF); // (the lock the handling solver gives at this speed: vehphys.js)
      steer = clamp(-delta / lock, -1, 1);
    } else steer = clamp(-ang * 2, -1, 1);
    c.setControls(thr, brk, steer, false, dt, true);
  }
}

// ---------------------------------------------------------------- pedestrians (walk around block sidewalks)
const CLOTHES = ['#f2efe6', '#e9e2cf', '#c8102e', '#3f8f8a', '#d9a441', '#596037', '#8aa7c4', '#e8a598', '#4a4a4a'];
const SKIN = ['#8d5a3b', '#c08a62', '#e0b48c', '#5c3a24', '#a8714c'];
const pc = [];
// how fast each of the looks (looks.js civ0 …) walks, against an ordinary stroll: the old and the stout go slowly, the young briskly
const PACE = { civ0: 0.75, civ5: 0.65, civ13: 0.7, civ17: 0.6, civ18: 0.85, civ12: 0.85, civ3: 0.95, civ1: 1.1, civ8: 1.2, civ9: 1.1, civ11: 1.2, civ14: 1.15, civ15: 1.05, civ19: 1.1,
  civ20: 0.7, civ21: 1.15, civ22: 1.2, civ23: 0.8, civ24: 1.0, civ25: 1.1, civ26: 1.25, civ27: 0.95, civ28: 1.0, civ29: 0.85, civ30: 1.05, civ31: 1.15, civ32: 0.65, civ33: 1.0 };
/** How far in from the edge of its box the walk of a stretch of pavement runs (a thin box: the four lanes of a three metre pavement), and the metres of one lane. */
const margin = (b) => (b.kind === 'walk' ? 0.75 : 1.3), LANE = 0.4;
const perimeter = (b) => { const m = margin(b); return b._per || (b._per = 2 * (Math.max(0.1, 2 * b.hw - 2 * m) + Math.max(0.1, 2 * b.hd - 2 * m))); };
const capacity = (b) => Math.max(1, Math.min(4, Math.floor(perimeter(b) / 20)));   // people at most on one stretch of pavement: one to four, by its length

export class Pedestrians {
  constructor(scene, blocks, grid, count = 70) {
    this.grid = grid; this.list = [];
    this.blocks = blocks.filter((b) => b.style !== 'puerto'); for (const b of this.blocks) b.peds = [];
    for (let i = 0; i < count; i++) {
      this.list.push({ i, x: 0, z: 0, heading: 0, s: 0, dir: 1, speed: 1.2, pause: 0, ox: 0, oz: 0, fvx: 0, fvz: 0, fleeT: 0, down: false, downT: 0, phase: Math.random() * 9, b: null, jit: 0, scale: 1 });
    }
    this.crowd = new Crowd(scene, count);
    // how far out they are kept: the more people there are, the wider (there is only so much pavement round the player: ninety on the pavement within 115 m of the start stacked up)
    this.R = Math.max(100, Math.min(210, 105 * Math.sqrt(count / 50))); this.crowd.range = this.R + 5;
  }
  ring(b, s, off = 0) {
    // walk the sidewalk round the block: a rectangle in the block's own frame, turned into place (`off`: metres out from the loop, or in if negative: people going
    // the one way keep to the outer lane and people going the other way to the inner, so two who meet pass each other instead of through each other)
    const m = margin(b), x0 = -b.hw + m, x1 = b.hw - m, z0 = -b.hd + m, z1 = b.hd - m, w = Math.max(0.1, x1 - x0), h = Math.max(0.1, z1 - z0);
    s = ((s % (2 * (w + h))) + 2 * (w + h)) % (2 * (w + h));
    let lx, lz;
    if (s < w) { lx = x0 + s; lz = z0 - off; } else if (s < w + h) { lx = x1 + off; lz = z0 + s - w; } else if (s < 2 * w + h) { lx = x1 - (s - w - h); lz = z1 + off; } else { lx = x0 - off; lz = z1 - (s - 2 * w - h); }
    return [b.cx + lx * b.c + lz * b.s, b.cz - lx * b.s + lz * b.c];
  }
  respawn(p, px, pz, min, max) {
    // the blocks in a 100 m grid: pick among those round the player (the city is far too big to hit them at random)
    if (!this.cells) { this.cells = new Map(); for (const b of this.blocks) { const k = Math.floor(b.cx / 100) * 65536 + Math.floor(b.cz / 100); (this.cells.get(k) || this.cells.set(k, []).get(k)).push(b); } }
    const near = this.nearBlocks || (this.nearBlocks = []); near.length = 0;
    const r = Math.ceil(max / 100), gx = Math.floor(px / 100), gz = Math.floor(pz / 100);
    for (let i = gx - r; i <= gx + r; i++) for (let j = gz - r; j <= gz + r; j++) { const l = this.cells.get(i * 65536 + j); if (l) for (const b of l) near.push(b); }
    if (!near.length) return;
    // a stretch of pavement that is not full (one to three people on each, by its length), the emptiest seen if they all are
    // (of three such, the one nearest the player: the crowd thickens towards them, where it is seen, instead of being spread thin over the whole ring)
    let pick = null, least = 99, best = Infinity, found = 0;
    for (let k = 0; k < 48; k++) {
      const b = near[Math.floor(Math.random() * near.length)], d = dist(b.cx, b.cz, px, pz);
      if (d < min || d > max) continue;
      const n = b.peds.length;
      if (n < capacity(b)) { if (d < best) { best = d; pick = b; least = -1; } if (++found >= 3) break; }
      else if (least >= 0 && n < least) { least = n; pick = b; }
    }
    if (!pick) return;
    const b = pick, per = perimeter(b);
    let s = 0;
    for (let t = 0; t < 10; t++) {   // somewhere along it that is not within a few metres of the others
      s = Math.random() * per; let clear = true;
      for (const o of b.peds) { const ds = (((o.s - s) % per) + per) % per; if (Math.min(ds, per - ds) < 8) { clear = false; break; } }
      if (clear) break;
    }
    if (p.b) { const l = p.b.peds, k = l.indexOf(p); if (k >= 0) l.splice(k, 1); }
    b.peds.push(p);
    Object.assign(p, { b, s, dir: Math.random() < 0.5 ? 1 : -1, speed: (1 + Math.random() * 0.7) * (PACE[CIVILIANS[p.i % CIVILIANS.length]] ?? 1), ox: 0, oz: 0, down: false, dead: false, hp: 100, fleeT: 0, jit: (Math.random() - 0.5) * 0.2, scale: 0.94 + Math.random() * 0.12 });
    [p.x, p.z] = this.ring(b, p.s, LANE * p.dir);
  }
  /** Returns peds knocked down this frame by `car` objects: [{ped, car}] */
  update(dt, cars, px, pz) {
    const hits = [], L = this.list;
    // people keep apart: two that come within 0.8 m ease away from each other, sideways off their line (and are brought back to it as they part)
    for (let a = 0; a < L.length; a++) {
      const p = L[a]; if (!p.b || p.down || Math.abs(p.x - px) > 70 || Math.abs(p.z - pz) > 70) continue;
      for (let c = a + 1; c < L.length; c++) {
        const q = L[c]; if (!q.b || q.down) continue;
        let dx = q.x - p.x, dz = q.z - p.z; if (Math.abs(dx) > 0.8 || Math.abs(dz) > 0.8) continue;
        let d = Math.hypot(dx, dz); if (d >= 0.8) continue;
        if (d < 0.02) { dx = Math.random() - 0.5; dz = Math.random() - 0.5; d = Math.hypot(dx, dz) || 1; }
        const k = (0.8 - d) * Math.min(1, dt * 5) * 0.5 / d;
        p.ox -= dx * k; p.oz -= dz * k; q.ox += dx * k; q.oz += dz * k;
      }
    }
    for (const p of this.list) {
      const dd = p.b ? dist(p.x, p.z, px, pz) : Infinity;
      if (dd > this.R + 10) { this.respawn(p, px, pz, dd > this.R * 1.8 ? 8 : this.R * 0.52, this.R); if (!p.b) continue; }   // (those that wander out of range come back at its far side; after a jump across the island they fill in all round)
      if (p.down) { p.downT -= dt; if (p.downT <= 0) { if (p.dead) this.respawn(p, px, pz, this.R * 0.52, this.R); else { p.down = false; p.fleeT = 2; } } }
      else {
        for (const c of cars) {
          const d = dist(c.x, c.z, p.x, p.z), sp = c.speed;
          if (d > c.spec.len / 2 + 12) continue;
          const edge = c.distTo(p.x, p.z);
          if (edge < 0.35 && sp > 3) {
            p.down = true; p.dead = sp > 9; p.downT = p.dead ? 45 : 9; hits.push({ ped: p, car: c }); c.vx *= 0.95; c.vz *= 0.95;
            p.hitInfo = { kind: 'car', power: Math.min(1.7, sp / 14), speed: sp, dx: c.vx / (sp || 1), dz: c.vz / (sp || 1), vx: c.vx, vz: c.vz, time: now.t };
            if (p.dead) this.fx?.hit(p.x, 0.9, p.z, { x: p.hitInfo.dx, y: 0.4, z: p.hitInfo.dz }, 1.1, false); // blood on the bonnet
            break;
          }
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
      const [bx, bz] = this.ring(p.b, p.s, LANE * p.dir + p.jit);
      let x = bx + p.ox, z = bz + p.oz;
      for (const c of circleContacts(this.grid, x, z, 0.3, pc)) { x += c.nx * c.pen; z += c.nz * c.pen; }
      p.ox = x - bx; p.oz = z - bz;
      const mx = x - p.x, mz = z - p.z;
      if (!p.down && mx * mx + mz * mz > 1e-5) { p.heading = Math.atan2(mx, mz); p.phase += Math.hypot(mx, mz) * 6; }
      p.x = x; p.z = z;
    }
    this.draw(dt, px, pz);
    return hits;
  }
  draw(dt, px, pz) {
    this.crowd.update(this.list, dt, px, pz);
  }
  near(x, z, r) { let n = 0; for (const p of this.list) if (!p.down && dist(p.x, p.z, x, z) < r) n++; return n; }
}

// ---------------------------------------------------------------- police: patrol → tail → pursue → search
export class Police {
  constructor() { this.cops = []; }
  add(car, driver) { this.cops.push({ car, driver, state: 'patrol', lostT: 99, lastX: 0, lastZ: 0, arrestT: 0, repath: 0 }); }
  remove(car) { this.cops = this.cops.filter((c) => c.car !== car); }
  update(dt, g, P) {
    const s = g.susp.value, L = g.wanted.level; let seeing = 0, nearest = Infinity, arrested = false;
    for (const cop of this.cops) {
      const c = cop.car, d = dist(P.x, P.z, c.x, c.z); nearest = Math.min(nearest, d);
      let sees = false;
      if (d < 60 && c.health > 0 && !g.hidden) {
        const cos = ((P.x - c.x) * Math.sin(c.heading) + (P.z - c.z) * Math.cos(c.heading)) / (d || 1);
        if (d < 18 || cos > 0.35) sees = lineOfSight(g.grid, c.x, c.z, P.x, P.z);
      }
      cop.sees = sees;
      if (sees) { seeing++; cop.lastX = P.x; cop.lastZ = P.z; cop.lostT = 0; } else cop.lostT += dt;
      // a car sent to the player (main.js spawnTraffic) knows where they are for a while, and drives to them by the streets
      if (cop.respond > 0) { cop.respond -= dt; if (!g.hidden && L >= 1) { cop.lastX = P.x; cop.lastZ = P.z; cop.lostT = Math.min(cop.lostT, 2); } }

      // one star: they follow you; two and up: they chase; four stars and the army always knows where you are
      if (g.hidden) cop.state = 'patrol'; // the player is in a hideout
      else if (cop.respond > 0 && L >= 1) cop.state = 'pursue';
      else if (L >= 4 || (cop.car.army && L >= 3)) { cop.state = 'pursue'; cop.lastX = P.x; cop.lastZ = P.z; }
      else if (L >= 2 && (sees || cop.lostT < (L >= 3 ? 10 : 6))) cop.state = 'pursue';
      else if (L >= 1 && sees) cop.state = d < 45 ? 'pursue' : 'tail';           // one star: a patrol that has you in sight and close gives chase, one further off closes in
      else if (L === 1 && cop.state === 'pursue' && cop.lostT < 4) cop.state = 'pursue'; // ... and does not give up at the first corner
      else if (cop.state !== 'patrol') cop.state = cop.lostT < 14 && s >= 25 ? 'search' : 'patrol';
      if (cop.car.army && L < 4) cop.state = 'patrol'; // the army goes home

      const drv = cop.driver, wasChasing = !!drv.chase;
      if (cop.state === 'pursue' || cop.state === 'tail') {
        const tail = cop.state === 'tail';
        drv.cruise = tail ? 21 : L === 1 ? 26 : 30;
        const stand = tail ? 12 : cop.car.armyKind === 'tank' ? 34 : cop.car.army ? 11 : 3;
        if (sees && d < 45 || (cop.car.army && d < 80 && cop.sees)) drv.chase = { x: P.x, z: P.z, standoff: stand, speed: P.speed, car: g.player.inCar };
        else { drv.chase = null; cop.repath -= dt; if (cop.repath <= 0) { drv.setGoal(g.graph.nearest(cop.lastX, cop.lastZ)); cop.repath = 1; } }
      } else if (cop.state === 'search') {
        drv.chase = null; drv.cruise = 15; drv.setGoal(g.graph.nearest(cop.lastX, cop.lastZ));
      } else { drv.chase = null; drv.cruise = 11; drv.clearGoal(); }
      if (wasChasing && !drv.chase) drv.resync();
      c.siren = cop.state === 'pursue';

      // with the guns out nobody is arrested any more
      if (cop.state === 'pursue' && !g.wanted.armed && d < 8 && P.speed < 2.5) cop.arrestT += dt; else cop.arrestT = 0;
      if (cop.arrestT > 2.2) arrested = true;
    }
    return { seeing, nearest, arrested };
  }
}

