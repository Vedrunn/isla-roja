// Working free. After a chase or a crash cars stand at all angles, across the lanes and into each other's way, and to follow a lane is no help. So he does what anybody does there:
// a bit back, a bit forward, wheel over, until he stands in his lane again with room in front.
//
//   plan()   a search over short arcs, forwards and backwards, against the outlines of the cars, the walls and the people near: the most promising place first (path so far
//            and how far it still is to his lane), no more than MOST places, SLICE of them a frame. He drives the first arc of what it finds, looks again at the end of it, and stops if something comes
//   turns    one at a time: while one of them moves the others round him stand and watch (`held`)
import { clamp, dist, angleWrap } from '../util.js';
import { circleContacts } from '../world.js';
import { DRIVE } from '../config.js';

const STEP = 0.6, AIR = 0.22, ARC = 2.4, MOST = 140, SLICE = 20, NEAR = [], HIT = [], AT = {}, END = {}, WHEELS = [-1, -0.5, 0, 0.5, 1];

/** Metres of air between two rectangles (centre, forward, half length, half width); below zero they overlap. */
export function boxGap(ax, az, afx, afz, al, aw, bx, bz, bfx, bfz, bl, bw) {
  const dx = bx - ax, dz = bz - az, c = Math.abs(afx * bfx + afz * bfz), s = Math.abs(afx * bfz - afz * bfx);
  return Math.max(Math.abs(dx * afx + dz * afz) - al - bl * c - bw * s, Math.abs(dx * afz - dz * afx) - aw - bl * s - bw * c, Math.abs(dx * bfx + dz * bfz) - bl - al * c - aw * s, Math.abs(dx * bfz - dz * bfx) - bw - al * s - aw * c);
}

export class Untangle {
  constructor(driver) { this.d = driver; this.t = 0; this.thinkT = 0; this.dir = 0; this.wheel = 0; this.moves = false; this.shutT = 0; this.far = 0; this.from = null; this.search = null; this.cars = []; this.people = []; this.bend = this.curve(); }
  /** How sharply he can turn at a walking pace (1 / radius). */
  curve() { const c = this.d.car, s = c.spec; return s.tracked ? 0.55 : Math.tan(Math.min(1, (s.steerLow ?? DRIVE.maxSteerLow) * c.steerMul)) / s.wheelbase * 0.85; }

  /** One frame of it. False once he is free, or has given up for now. */
  update(dt) {
    const d = this.d, c = d.car; this.t += dt; if (this.t > 25) return false;
    d.locate(); if ((this.thinkT -= dt) <= 0 && !this.search) { this.thinkT = 0.25; d.extend(30); if (!this.plan()) return false; }
    if (this.search) this.seek();
    if (this.dir || this.held) this.shutT = 0; else if ((this.shutT += dt) > 2.5) return false;   // (boxed in: let the others have a go)
    const go = this.dir && !this.held; this.moves = !!go; d.acc = 0; d.hold = 'works free'; c.signal = d.pro ? 0 : 2;
    if (!go || (this.dir > 0 ? c.vF < -0.3 : c.vF > 0.3)) { d.drive(0, 1, this.wheel, dt); return true; }
    if (this.dir > 0) { d.acc = clamp((1.6 - c.vF) * 1.5, -4, 1.4); d.drive(...d.effort(dt), this.wheel, dt); }
    else c.setControls(c.vF < -1.7 ? 0.3 : 0, c.vF < -1.4 ? 0 : 0.45, this.wheel, false, dt, false);
    return true;
  }

  /** Looks round; carries on with the arc he is on, or chooses the next. False if he need not go on: he stands right and the way is clear. */
  plan() {
    const c = this.d.car; this.see(); this.walls0 = this.walls(c.x, c.z, Math.sin(c.heading), Math.cos(c.heading), c.spec.len / 2, c.spec.wid / 2);
    const h0 = this.left(c.x, c.z, c.heading); if (h0 === 0) return false;
    if (this.dir) { const gone = dist(c.x, c.z, this.from.x, this.from.z), more = Math.min(this.far - gone, 1.2); if (more > 0.3 && this.arc(c.x, c.z, c.heading, this.dir, this.wheel, more, END) >= more - STEP) return true; }
    this.dir = 0; if (!this.held) this.search = { open: [{ x: c.x, z: c.z, h: c.heading, g: 0, f: h0, left: h0, dir: 0, first: null }], seen: new Set(), best: null, bv: h0 - 0.4, n: 0 };
    return true;
  }
  /** A frame's worth of the search. He stands while he thinks. */
  seek() {
    const S = this.search, { open, seen } = S; let done = false;
    for (let k = 0; k < SLICE && !done; k++) {
      if (S.n++ >= MOST || !open.length) { done = true; break; }
      let m = 0; for (let i = 1; i < open.length; i++) if (open[i].f < open[m].f) m = i; const q = open[m]; open[m] = open[open.length - 1]; open.pop();
      if (q.first && q.left === 0) { S.best = q; done = true; break; } if (q.first && q.left + q.g * 0.12 < S.bv) { S.bv = q.left + q.g * 0.12; S.best = q; }
      for (const dir of [1, -1]) for (const wheel of WHEELS) {
        const far = this.arc(q.x, q.z, q.h, dir, wheel, ARC, END); if (far < STEP) continue; const { x, z, h } = END, key = `${Math.round(x)},${Math.round(z)},${Math.round(angleWrap(h) * 3)},${dir}`; if (seen.has(key)) continue; seen.add(key);
        const g = q.g + far * (dir > 0 ? 1 : 1.3) + (q.dir && q.dir !== dir ? 1.5 : 0) + Math.abs(wheel) * 0.1, left = this.left(x, z, h); open.push({ x, z, h, g, left, f: g + left * 1.4, dir, first: q.first || { dir, wheel, far } });
      }
    }
    if (!done) return; const f = S.best?.first, c = this.d.car; this.search = null; if (!f) return;
    this.dir = f.dir; this.wheel = f.wheel; this.far = f.far; this.from = { x: c.x, z: c.z };
  }
  /** Who and what is round him now. */
  see() {
    const c = this.d.car, w = this.d.w, hl = c.spec.len / 2, hw = c.spec.wid / 2, fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    this.cars.length = this.people.length = 0; this.held = false; w.carsNear(c.x, c.z, 20, NEAR);
    for (const o of NEAR) {
      if (o === c || dist(o.x, o.z, c.x, c.z) > 22) continue; const F = o.driver?.free; if (F?.moves && F.t >= this.t && dist(o.x, o.z, c.x, c.z) < 14) this.held = true;   // (whoever began first; it is his turn)
      const k = o.speed > 0.4 && !F ? 1.2 : 0, x = o.x + o.vx * k, z = o.z + o.vz * k, bfx = Math.sin(o.heading), bfz = Math.cos(o.heading), bl = o.spec.len / 2, bw = o.spec.wid / 2;
      this.cars.push({ x, z, fx: bfx, fz: bfz, l: bl, w: bw, r: Math.hypot(bl, bw) + Math.hypot(hl, hw) + AIR, least: Math.min(AIR, boxGap(c.x, c.z, fx, fz, hl, hw, x, z, bfx, bfz, bl, bw) - 0.02) });   // (one that touches him already: only not closer still)
    }
    for (const p of w.pedsNear(c.x, c.z, 14, NEAR)) { const x = p.x + (p.wx || 0) * 0.8, z = p.z + (p.wz || 0) * 0.8; this.people.push({ x, z, least: Math.min(0.5, boxGap(c.x, c.z, fx, fz, hl, hw, x, z, 1, 0, 0.3, 0.3) - 0.02) }); }
  }
  /** How far he gets along an arc (at most `most` metres), and where that is, into `out`. */
  arc(x, z, h, dir, wheel, most, out) {
    let far = 0; for (; far < most - 0.01; far += STEP) {
      const h1 = h + dir * wheel * this.bend * STEP, m = (h + h1) / 2, x1 = x + Math.sin(m) * STEP * dir, z1 = z + Math.cos(m) * STEP * dir; if (!this.fits(x1, z1, h1)) break; x = x1; z = z1; h = h1;
    }
    out.x = x; out.z = z; out.h = h; return far;
  }
  fits(x, z, h) {
    const s = this.d.car.spec, l = s.len / 2, w = s.wid / 2, fx = Math.sin(h), fz = Math.cos(h);
    for (const o of this.cars) if (Math.abs(x - o.x) < o.r && Math.abs(z - o.z) < o.r && boxGap(x, z, fx, fz, l, w, o.x, o.z, o.fx, o.fz, o.l, o.w) < o.least) return false;
    for (const p of this.people) if (boxGap(x, z, fx, fz, l, w, p.x, p.z, 1, 0, 0.3, 0.3) < p.least) return false;
    return this.walls(x, z, fx, fz, l, w) <= this.walls0;
  }
  /** How many walls his nose, his middle and his tail touch. */
  walls(x, z, fx, fz, l, w) { const g = this.d.w.g.grid, k = Math.max(0, l - w); let n = 0; for (let i = -1; i <= 1; i++) n += circleContacts(g, x + fx * k * i, z + fz * k * i, w, HIT).length; return n; }
  /** Roughly how many metres of it are left from there: 0 in his lane, pointing down it, with nothing before his nose. */
  left(x, z, h) {
    const d = this.d; d.onWay(x, z, 30, 12, AT); const lat = Math.abs(AT.lat), turn = Math.abs(angleWrap(Math.atan2(AT.dx, AT.dz) - h)), clear = this.ahead(x, z, h); if (lat < 0.9 && turn < 0.3 && clear) return 0;
    return 0.5 + Math.max(0, lat - 0.5) + turn * 2.5 + (clear ? 0 : 3) + Math.max(0, -AT.s - 2) * 0.5;
  }
  /** Is there a car's length free in front of him, there? */
  ahead(x, z, h) {
    const s = this.d.car.spec, fx = Math.sin(h), fz = Math.cos(h), k = s.len / 2 + 2.2; for (const o of this.cars) if (boxGap(x + fx * k, z + fz * k, fx, fz, 2, s.wid / 2, o.x, o.z, o.fx, o.fz, o.l, o.w) < 0.1) return false;
    for (const p of this.people) if (boxGap(x + fx * k, z + fz * k, fx, fz, 2, s.wid / 2, p.x, p.z, 1, 0, 0.3, 0.3) < 0.6) return false;   // (as much as he wants to have beside him on the road, driver.js)
    return true;
  }
}
