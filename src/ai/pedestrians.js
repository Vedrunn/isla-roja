// The people of Havana on foot. Each of them is somebody (personality.js WALKERS, and the pace of his looks), is on his way somewhere along the pavements (pednet.js) and keeps his eyes open.
//
// mode   walk    along the pavement, on the right, round whoever comes the other way
//        wait    at the kerb, until there is a gap long enough for him, or they stop for him      cross  over the road, quicker if something comes after all
//        stand   he is there, or looks about                                                      chat   two who met        look  something has happened over there
//        flee    away from it, by the pavements                                                   cower  down, hands over his head, too frightened to run
//        dodge   out of the way of a car, now
// He thinks a few times a second (world.js pace), and moves every frame. `fleeT` > 0 whenever he is frightened (the silent kill and the officers go by it).
// Two friends go together: the second (`lead`) walks beside the first, and leaves the looking and the choosing to him until something happens.
import { CIVILIANS } from '../looks.js';
import { clamp, dist, angleWrap } from '../util.js';
import { now } from '../deaths.js';
import { circleContacts } from '../world.js';
import { roundSteps } from '../shops.js';
import { Crowd } from '../humans.js';
import { PedNet } from './pednet.js';
import { WALKERS, someone } from './personality.js';

const pc = [], rs = [0, 0], NC = [], NP = [], AT = {};
// how fast each of the looks (looks.js civ0 …) walks, against an ordinary stroll: the old and the stout go slowly, the young briskly
const PACE = { civ0: 0.75, civ5: 0.65, civ13: 0.7, civ17: 0.6, civ18: 0.85, civ12: 0.85, civ3: 0.95, civ1: 1.1, civ8: 1.2, civ9: 1.1, civ11: 1.2, civ14: 1.15, civ15: 1.05, civ19: 1.1,
  civ20: 0.7, civ21: 1.15, civ22: 1.2, civ23: 0.8, civ24: 1.0, civ25: 1.1, civ26: 1.25, civ27: 0.95, civ28: 1.0, civ29: 0.85, civ30: 1.05, civ31: 1.15, civ32: 0.65, civ33: 1.0 };
const margin = (b) => (b.kind === 'walk' ? 0.75 : 1.3), LANE = 0.5;
const capacity = (b) => clamp(Math.floor((4 * (b.hw - 1.3) + 3) / 20), 1, 4);   // people put on one stretch of pavement at most: one to four, by its length
const NEAR = 75;                      // beyond this from the player nobody minds the lamp posts and the elbows (m)

export class Pedestrians {
  constructor(scene, blocks, grid, count, w) {
    this.grid = grid; this.w = w; this.list = []; this.net = new PedNet(blocks, w.net, grid); w.walks = this.net;
    this.blocks = blocks.filter((b) => b.style !== 'puerto'); for (const b of this.blocks) b.peds = [];
    for (let i = 0; i < count; i++) this.list.push({ i, x: 0, z: 0, heading: 0, vx: 0, vz: 0, speed: 1.2, pause: 0, fleeT: 0, down: false, downT: 0, phase: Math.random() * 9, b: null, scale: 1, mode: 'walk', t: 0, thinkT: Math.random() * 0.2, path: [], way: null, s: 0, P: someone(WALKERS), lead: null, cross: null, heard: 0, crouch: 0 });
    this.crowd = new Crowd(scene, count);
    // how far out they are kept: the more people there are, the wider (there is only so much pavement round the player: ninety on the pavement within 115 m of the start stacked up)
    this.R = Math.max(100, Math.min(210, 105 * Math.sqrt(count / 50))); this.crowd.range = this.R + 5;
  }
  /** Round the block (or the stretch of pavement) `b`: the point `s` metres along, for the officers' beats (officers.js). */
  ring(b, s, off = 0) {
    const m = margin(b), x0 = -b.hw + m, x1 = b.hw - m, z0 = -b.hd + m, z1 = b.hd - m, w = Math.max(0.1, x1 - x0), h = Math.max(0.1, z1 - z0);
    s = ((s % (2 * (w + h))) + 2 * (w + h)) % (2 * (w + h));
    let lx, lz;
    if (s < w) { lx = x0 + s; lz = z0 - off; } else if (s < w + h) { lx = x1 + off; lz = z0 + s - w; } else if (s < 2 * w + h) { lx = x1 - (s - w - h); lz = z1 + off; } else { lx = x0 - off; lz = z1 - (s - 2 * w - h); }
    return [b.cx + lx * b.c + lz * b.s, b.cz - lx * b.s + lz * b.c];
  }
  near(x, z, r) { let n = 0; for (const p of this.list) if (!p.down && dist(p.x, p.z, x, z) < r) n++; return n; }

  // ---------------------------------------------------------------- coming and going
  /** Onto stretch `way`, `s` metres from its middle (null: off the pavements altogether). */
  enter(p, way, s) {
    if (p.way !== way) { if (p.b?.peds) { const l = p.b.peds, k = l.indexOf(p); if (k >= 0) l.splice(k, 1); } if (p.way) p.way.n--; p.way = way; p.b = way?.b || null; if (way) { way.n++; way.b.peds.push(p); } }
    p.s = s;
  }
  respawn(p, px, pz, min, max) {
    this.leaveKerb(p); const mate = p.i % 4 === 1 ? this.list[p.i - 1] : null; let way = null, s = 0;
    if (mate?.b && !mate.down && !(mate.fleeT > 0) && mate.mode === 'walk' && mate.P.social > 0.3 && dist(mate.x, mate.z, px, pz) > min) { way = mate.way; s = mate.s; p.lead = mate; } else p.lead = null;
    if (!way) {
      // the stretches in a 100 m grid: pick among those round the player (the city is far too big to hit them at random)
      if (!this.cells) { this.cells = new Map(); for (const w of this.net.ways) { const k = Math.floor(w.x / 100) * 65536 + Math.floor(w.z / 100); (this.cells.get(k) || this.cells.set(k, []).get(k)).push(w); } }
      const near = this.nearWays || (this.nearWays = []); near.length = 0;
      const r = Math.ceil(max / 100), gx = Math.floor(px / 100), gz = Math.floor(pz / 100);
      for (let i = gx - r; i <= gx + r; i++) for (let j = gz - r; j <= gz + r; j++) { const l = this.cells.get(i * 65536 + j); if (l) for (const w of l) near.push(w); }
      // one that is not full, the emptiest seen if they all are (of three such, the one nearest the player: the crowd thickens towards them, where it is seen)
      let least = 99, best = Infinity, found = 0;
      for (let k = 0; k < 48 && near.length; k++) {
        const w = near[Math.floor(Math.random() * near.length)], d = dist(w.x, w.z, px, pz); if (d < min || d > max) continue; const n = w.b.peds.length;
        if (n < capacity(w.b)) { if (d < best) { best = d; way = w; least = -1; } if (++found >= 3) break; } else if (least >= 0 && n < least) { least = n; way = w; }
      }
      if (!way) return;
      for (let t = 0; t < 10; t++) { s = (Math.random() * 2 - 1) * way.half; if (!way.b.peds.some((o) => o !== p && Math.abs(o.s - s) < 4)) break; }   // (not on somebody's toes)
    }
    const P = p.lead ? { ...p.lead.P, kind: p.lead.P.kind } : someone(WALKERS);
    Object.assign(p, { P, speed: (1.05 + Math.random() * 0.45) * P.pace * (PACE[CIVILIANS[p.i % CIVILIANS.length]] ?? 1), mode: 'walk', t: 0, down: false, dead: false, told: false, hp: 100, fleeT: 0, life: (p.life || 0) + 1, scale: 0.94 + Math.random() * 0.12, side: Math.random() * 0.5 - 0.15, path: [], vx: 0, vz: 0, crouch: 0, stuckT: 0, stucks: 0, heard: this.w.eventId, sirenT: 0, chatT: 5 + Math.random() * 30, avoid: 0, cross: null, turn: 1, src: null });
    if (p.lead) p.speed = p.lead.speed;
    this.enter(p, way, s); const a = p.lead ? 0.75 : LANE + p.side; p.x = way.x + way.dx * s - way.dz * a; p.z = way.z + way.dz * s + way.dx * a; p._at = null; p.wx = p.wz = 0; p.heading = Math.atan2(way.dx, way.dz);
  }

  // ---------------------------------------------------------------- the road
  leaveKerb(p) { if (p.cross) { p.cross.c.waiting.delete(p); p.cross = null; } if (p.mode === 'wait' || p.mode === 'cross') p.mode = 'walk'; }
  /** Where a car will be in `t` seconds, as far as one can tell from the pavement. */
  carAt(c, t, o) { const D = c.driver; if (D && D !== 'player' && D.soon) return D.soon(t, o); const h = c.heading + c.yaw * Math.min(t, 1) * 0.6; o.x = c.x + Math.sin(h) * c.vF * t; o.z = c.z + Math.cos(h) * c.vF * t; o.dx = Math.sin(c.heading + c.yaw * Math.min(t, 1)); o.dz = Math.cos(c.heading + c.yaw * Math.min(t, 1)); return o; }
  /** Walking on from `q` metres over crossing X at `v` m/s: the seconds until a car is where he is then, give or take `spare` seconds (Infinity: nothing comes). Looks `ahead` seconds. */
  gap(X, q, v, spare, ahead) {
    const w = this.w, c = X.c, T = Math.min(ahead, (X.len - q) / Math.max(v, 0.1)); let first = Infinity;
    for (const o of w.carsNear(c.x, c.z, 85, NC)) {
      if (o.stood > 1.5 || o.health <= 0 || dist(o.x, o.z, c.x, c.z) > 12 + o.speed * (T + spare) * 1.4) continue; const wild = o.driver === 'player' ? 0.5 : 0, hl = o.spec.len / 2 + 0.7, hw = o.spec.wid / 2 + 0.55;
      for (let t = 0; t <= T + spare && t < first; t += 0.3) {
        this.carAt(o, t, AT);
        for (let k = -1; k <= 1; k++) { const u = q + v * clamp(t + k * (spare + wild), 0, T), x = X.x + X.dx * u - AT.x, z = X.z + X.dz * u - AT.z; if (u > 0.4 && Math.abs(x * AT.dx + z * AT.dz) < hl && Math.abs(z * AT.dx - x * AT.dz) < hw) { first = t; break; } }
      }
    }
    return first;
  }
  /** To the kerb: he is going over at crossing `l.cross`. */
  toKerb(p, l) {
    const c = l.cross, k = l.side < 0 ? 1 : -1, a = l.side < 0 ? c.a : c.b, off = ((p.i * 0.37) % 1) * 1.6 - 0.8;   // (not all on one spot)
    p.cross = { c, link: l, dx: c.nx * k, dz: c.nz * k, x: a[0] + c.nz * off, z: a[1] - c.nx * off, len: c.len, q: 0, t: 0, v: 0 }; p.mode = 'wait'; p.t = 0;
  }
  over(p) { const l = p.cross.link; this.leaveKerb(p); this.enter(p, l.to, l.back); if (p.path[0] === l) p.path.shift(); p.mode = p.fleeT > 0 ? 'flee' : 'walk'; if (p.mode === 'flee') this.escape(p); }

  // ---------------------------------------------------------------- fright
  /** Frightened by something at (x, z), for `t` seconds. */
  scare(p, x, z, t, hard = true) {
    if (p.down || p.held > 0) return; const again = p.fleeT > 0 && p.src; p.src = { x, z }; p.fleeT = Math.max(p.fleeT, t); if (again && p.mode !== 'walk') return;
    p.crouch = 0; p.pause = 0; if (p.mode === 'cross') { p.cross.v = 3.6; return; }   // (in the middle of the road he runs on over it)
    this.leaveKerb(p); const d = dist(p.x, p.z, x, z);
    if (hard && p.P.nerve < 0.42 && d < 28 && Math.random() < 0.4) { p.mode = 'cower'; p.t = 0; } else { p.mode = 'flee'; p.t = -0.1 - (1 - p.P.nerve) * 0.5 * Math.random(); this.escape(p); }
  }
  escape(p) { const l = p.way && this.net.away(p.way, p.s, p.src?.x ?? this.w.px, p.src?.z ?? this.w.pz); p.path = l ? [l] : []; }
  /** Is a car about to run him over? Then out of its way, to the nearer side. */
  peril(p) {
    let worst = null, when = 9, side = 1;
    for (const c of this.w.carsNear(p.x, p.z, 34, NC)) {
      const sp = c.speed; if (sp < 3.2) continue; const D = c.driver, tame = D && D !== 'player' && D.soon, dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d > 5 + sp * 1.5 || dx * c.vx + dz * c.vz < 0) continue;
      const most = tame ? 0.85 : 1.35, hl = c.spec.len / 2 + 0.3, hw = c.spec.wid / 2 + (tame ? 0.25 : 0.6);
      for (let t = 0.05; t < most && t < when; t += 0.1) { this.carAt(c, t, AT); const x = p.x + p.vx * t * 0.7 - AT.x, z = p.z + p.vz * t * 0.7 - AT.z, l = z * AT.dx - x * AT.dz; if (Math.abs(x * AT.dx + z * AT.dz) < hl && Math.abs(l) < hw) { when = t; worst = c; side = Math.sign(l) || 1; p.dx = -AT.dz * side; p.dz = AT.dx * side; break; } }
    }
    if (!worst) return false;
    if (p.mode !== 'dodge') { if (worst.driver === 'player') this.w.emit('danger', p.x, p.z, worst); this.w.note('jumps aside'); }
    p.freeze = p.mode !== 'dodge' && p.P.nerve < 0.35 && Math.random() < 0.3 ? 0.35 : p.freeze || 0; p.mode = 'dodge'; p.t = 0.45; p.src = { x: worst.x, z: worst.z }; p.fleeT = Math.max(p.fleeT, worst.driver === 'player' ? 2.5 : 1); p.crouch = 0; return true;
  }
  /** What he has heard and seen since he last thought. */
  listen(p) {
    const w = this.w, P = p.P;
    if (w.eventId > p.heard) {
      const e = w.news(p.x, p.z, p.heard); p.heard = w.eventId;
      if (e && e.by !== p) {
        const d = dist(e.x, e.z, p.x, p.z), on = p.mode === 'cross';
        if (e.type === 'explosion' || e.type === 'gunfire') { if (e.type === 'gunfire' && P.nerve > 0.85 && d > 25) this.watch(p, e, 3); else this.scare(p, e.x, e.z, 5 + Math.random() * 5 + (1 - P.nerve) * 5); }
        else if (e.type === 'danger' && d < 7) this.scare(p, e.x, e.z, 1.5 + Math.random() * 1.5, false);
        else if (e.type === 'assault' && P.nerve < 0.75) this.scare(p, e.x, e.z, 3 + Math.random() * 4);
        else if (e.type === 'crash' && d < 7 && P.nerve < 0.6) this.scare(p, e.x, e.z, 1.5 + Math.random() * 2, false);
        else if (!on && !(p.fleeT > 0)) { if (Math.random() < 0.25 + P.curious * 0.7) this.watch(p, e, 3 + Math.random() * 6 * (0.4 + P.curious)); else if (e.type === 'body') this.scare(p, e.x, e.z, 2 + Math.random() * 3, false); }
      }
    }
    const G = w.playerOnFoot; if (G?.aiming && !(p.fleeT > 0)) { const dx = p.x - G.x, dz = p.z - G.z, d = Math.hypot(dx, dz); if (d < 16 && (dx * Math.sin(G.heading) + dz * Math.cos(G.heading)) / (d || 1) > 0.95) this.scare(p, G.x, G.z, 5 + Math.random() * 4); }   // (a gun pointed at him)
    if (w.sirens.length && (p.sirenT -= p.dt) <= 0 && p.mode === 'walk') for (const c of w.sirens) if (c.speed > 6 && dist(c.x, c.z, p.x, p.z) < 26) { p.sirenT = 15 + Math.random() * 20; if (Math.random() < 0.3 + P.curious * 0.5) this.watch(p, c, 1.8 + Math.random() * 1.5); break; }
  }
  watch(p, e, t) { if (p.mode === 'cross' || p.fleeT > 0) return; this.leaveKerb(p); p.mode = 'look'; p.t = t; p.eye = e; this.w.note('looks'); }

  // ---------------------------------------------------------------- thinking
  think(p, dt) {
    p.dt = dt; const w = this.w, P = p.P; if (w.carsNear(p.x, p.z, 34, NC).length && this.peril(p)) return; this.listen(p);
    if (p.fleeT > 0 && (p.mode === 'walk' || p.mode === 'stand' || p.mode === 'chat' || p.mode === 'look')) this.scare(p, p.src?.x ?? w.px, p.src?.z ?? w.pz, p.fleeT, false);   // (somebody else has frightened him: takedown.js)
    const m = p.lead; if (m) { if (m.down || !m.b || m.fleeT > 0 !== p.fleeT > 0 || dist(m.x, m.z, p.x, p.z) > 22) { if (m.down && !m.dead) this.watch(p, m, 6); p.lead = null; p.path = []; } }
    if (p.mode === 'wait') {
      const X = p.cross, c = X.c, dk = dist(p.x, p.z, X.x, X.z), hurry = p.fleeT > 0; X.t += dt; if (dk < 1.6) { c.waiting.add(p); const v = hurry ? 3.6 : p.speed * 1.15; if (this.gap(X, 0, v, hurry ? 0.15 : P.margin * Math.max(0.45, 1 - X.t / 40), 9) === Infinity) { c.waiting.delete(p); p.mode = 'cross'; X.v = v; X.q = 0; w.note('crosses'); } }
      if (X.t > 30 || (hurry && X.t > 2)) { this.leaveKerb(p); p.mode = hurry ? 'flee' : 'walk'; p.path = []; if (hurry) p.path = p.way.links.filter((l) => !l.cross).slice(0, 1); }
    } else if (p.mode === 'cross') {
      const X = p.cross, base = p.fleeT > 0 ? 3.6 : p.speed * 1.15; if (this.gap(X, X.q, X.v, 0.25, 1.9) < 1.9) {     // (something comes after all: what is best? on, run, stand, back)
        let best = X.v, bt = -1; for (const v of [base, 3.6, 0.01, X.q < 4 ? -1.8 : 0.01]) { const t = v < 0 ? 1.8 : this.gap(X, X.q, v, 0.2, 2.2); if (t > bt + 0.15) { bt = t; best = v; } } X.v = best;
      } else X.v = base;
    } else if (p.mode === 'walk') {
      p.chatT -= dt; if (!p.lead && p.chatT < 0 && P.social > 0.35) { p.chatT = 6; for (const q of w.pedsNear(p.x, p.z, 3, NP)) if (q !== p && q.mode === 'walk' && q.P && !q.lead && q.b && !q.down && !(q.fleeT > 0) && q.P.social > 0.35 && dist(q.x, q.z, p.x, p.z) < 2 && Math.random() < 0.35 && !this.list.some((o) => o.lead === q || o.lead === p)) { const t = 6 + Math.random() * 14; for (const [a, b] of [[p, q], [q, p]]) { a.mode = 'chat'; a.t = t; a.eye = b; a.chatT = 60 + Math.random() * 60; } w.note('chats'); break; } }
    }
    if (dist(p.x, p.z, w.px, w.pz) < NEAR) this.elbows(p);
  }
  /** Whoever comes towards him: a step to the side in good time, each to his own right. */
  elbows(p) {
    let push = 0, hold = 1; const v = Math.hypot(p.vx, p.vz); if (v < 0.2) { p.avoid = 0; p.hold = 1; return; } const fx = p.vx / v, fz = p.vz / v;
    for (const q of this.w.pedsNear(p.x, p.z, 4, NP)) {              // (the player too, when he is on foot)
      if (q === p || q === p.lead || q.lead === p) continue; const dx = q.x - p.x, dz = q.z - p.z, s = dx * fx + dz * fz; if (s < 0 || s > 4) continue; const l = dz * fx - dx * fz, close = v - ((q.wx || 0) * fx + (q.wz || 0) * fz); if (Math.abs(l) > 0.75 || close < 0.15) continue;
      const near = 1 - s / 4, side = l > 0.12 ? -1 : l < -0.12 ? 1 : 1; push += side * near * (0.8 - Math.abs(l)); if (s < 0.8 && Math.abs(l) < 0.35) hold = 0.4;
    }
    p.avoid = clamp(push * 1.6, -0.9, 0.9); p.hold = hold;
  }

  // ---------------------------------------------------------------- moving
  /** The next link of his walk; when there is none left he is there, and looks about before he goes on somewhere else. */
  next(p) {
    if (p.path.length) return p.path[0]; if (!p.way) return null; if (p.fleeT > 0) { this.escape(p); return p.path[0] || null; }
    const idle = p.P.kind === 'idler'; if (p.been && Math.random() < (idle ? 0.8 : 0.35)) { p.mode = 'stand'; p.t = 2 + Math.random() * (idle ? 14 : 5); p.been = false; return null; }
    if (this.searched === this.w.tick) return null; this.searched = this.w.tick;   // (one search a frame)
    p.been = true; p.path = this.net.walk(p.way, p.s, 50 + Math.random() * 160, p.P.law); return p.path[0] || null;
  }
  step(p, dt) {
    let tx = p.x, tz = p.z, v = 0, face = null; const w = p.way, m = p.mode;
    if (m === 'walk' || m === 'flee') {
      p.s = this.net.along(w, p.x, p.z); if (m === 'flee') { p.t += dt; if (p.t > 0) v = 3.4 + 1.4 * p.P.nerve; } else v = p.pause > 0 ? 0 : p.speed; if (p.pause > 0) p.pause -= dt;
      if (p.lead && m === 'walk') {   // beside his friend
        const q = p.lead, lv = Math.hypot(q.vx, q.vz), h = lv > 0.3 ? Math.atan2(q.vx, q.vz) : q.heading, sx = Math.cos(h) * 0.72, sz = -Math.sin(h) * 0.72; tx = q.x + sx + q.vx * 0.5; tz = q.z + sz + q.vz * 0.5; const d = dist(tx, tz, p.x, p.z); v = d < 0.25 && lv < 0.2 ? 0 : Math.min(d * 2, Math.max(q.speed * 1.5, lv * 1.3)); if (v < 0.1) face = Math.atan2(q.x - p.x, q.z - p.z) * 0.5 + q.heading * 0.5; if (q.way && q.way !== p.way && !q.cross) this.enter(p, q.way, q.s);
      } else {
        const l = this.next(p); if (p.mode !== m) return this.go(p, 0, 0, 0, dt, null);
        let at; if (l) { at = l.at; if (Math.abs(at - p.s) < 0.9) { if (l.cross) { this.toKerb(p, l); return this.go(p, tx, tz, v * 0.6, dt, null); } p.path.shift(); this.enter(p, l.to, l.back); return this.step2(p, v, dt); } } else { at = p.turn * w.half; if (Math.abs(at - p.s) < 0.9) p.turn = -p.turn; }
        return this.step2(p, v, dt, at);
      }
    } else if (m === 'wait') { const X = p.cross; tx = X.x + X.dx * 0.7; tz = X.z + X.dz * 0.7; const d = dist(tx, tz, p.x, p.z); v = d > 0.3 ? (p.fleeT > 0 ? 3.2 : p.speed) : 0; if (!v) face = Math.atan2(X.dx, X.dz) + Math.sin(this.w.time * 0.9 + p.i) * 0.7; }   // (he looks left and right)
    else if (m === 'cross') { const X = p.cross; X.q = clamp((p.x - X.x) * X.dx + (p.z - X.z) * X.dz, 0, X.len); if (X.q > X.len - 0.7) { this.over(p); return; } const k = X.v < 0 ? -1 : 1; tx = X.x + X.dx * (X.q + 1.5 * k); tz = X.z + X.dz * (X.q + 1.5 * k); v = Math.abs(X.v); if (v < 0.1) face = Math.atan2(X.dx, X.dz); if (k < 0 && X.q < 0.8) { p.mode = 'wait'; X.t = 0; } }
    else if (m === 'dodge') { p.t -= dt; if (p.freeze > 0) p.freeze -= dt; else v = 4.6; tx = p.x + p.dx * 2; tz = p.z + p.dz * 2; if (p.t <= 0) { this.leaveKerb(p); const n = this.net.near(p.x, p.z, 14); if (n) this.enter(p, n.way, n.s); p.mode = 'flee'; p.t = 0; this.escape(p); } }
    else if (m === 'cower') { p.t += dt; p.crouch = Math.min(1, p.crouch + dt * 4); if (p.fleeT < 1.5 || (p.t > 2.5 && Math.random() < dt * 0.25)) { p.mode = 'flee'; p.crouch = 0; p.t = 0; p.fleeT = Math.max(p.fleeT, 3); this.escape(p); } }
    else { p.t -= dt; const e = p.eye; if (m !== 'stand' && e) { face = Math.atan2(e.x - p.x, e.z - p.z); if (m === 'chat' && (e.mode !== 'chat' || e.eye !== p)) p.t = 0; } if (p.t <= 0) { p.mode = 'walk'; p.eye = null; } }
    this.go(p, tx, tz, v, dt, face);
  }
  /** Along his stretch of pavement towards `at`, on the right-hand side of it. */
  step2(p, v, dt, at = null) {
    const w = p.way; if (at === null) { const l = p.path[0]; at = l ? l.at : p.turn * w.half; } const d = at - p.s, k = d < 0 ? -1 : 1, s = p.s + k * Math.min(Math.abs(d), 1.7), off = clamp((LANE + p.side) * k + (p.avoid || 0) * k, -1.15, 1.15);
    this.go(p, w.x + w.dx * s - w.dz * off, w.z + w.dz * s + w.dx * off, v * (p.hold ?? 1), dt, null);
  }
  /** Towards (tx, tz) at `v` m/s; nobody stops or turns on the spot. */
  go(p, tx, tz, v, dt, face) {
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), k = Math.min(1, dt * (v > 2.5 ? 9 : 6)), wx = d > 0.05 ? (dx / d) * v : 0, wz = d > 0.05 ? (dz / d) * v : 0; p.vx += (wx - p.vx) * k; p.vz += (wz - p.vz) * k;
    let x = p.x + p.vx * dt, z = p.z + p.vz * dt; const near = Math.abs(p.x - this.w.px) < NEAR && Math.abs(p.z - this.w.pz) < NEAR;
    if (near) {
      for (const q of p.by || []) { const ex = x - q.x, ez = z - q.z, e2 = ex * ex + ez * ez; if (e2 < 0.3 && q.b && !q.down) { const e = Math.sqrt(e2) || 0.1, m = (0.55 - e) * Math.min(1, dt * 7) * 0.5; x += (ex / e) * m; z += (ez / e) * m; } }
      if (roundSteps(x, z, rs)) [x, z] = rs;                    // (round the steps of a shop's door)
      for (const c of circleContacts(this.grid, x, z, 0.3, pc)) { x += c.nx * c.pen; z += c.nz * c.pen; }
      if (v > 0.5 && dt > 0) { const went = Math.hypot(x - p.x, z - p.z) / dt; p.stuckT = went < v * 0.3 ? (p.stuckT || 0) + dt : Math.max(0, (p.stuckT || 0) - dt); if (p.stuckT > 1.2) { p.stuckT = 0; p.side = p.side > -0.4 ? -1 : 0.3; if (++p.stucks > 2) { p.stucks = 0; p.path = []; p.turn = -p.turn; if (p.mode === 'cross') { this.leaveKerb(p); p.mode = 'walk'; const n = this.net.near(p.x, p.z, 14); if (n) this.enter(p, n.way, n.s); } } } }   // (a lamp post, a parked car: the other side of the pavement)
    }
    const mx = x - p.x, mz = z - p.z, mv = Math.hypot(mx, mz); p.x = x; p.z = z; p.phase += mv * 6;
    const want = mv > 0.15 * dt && v > 0.1 ? Math.atan2(mx, mz) : face; if (want !== null) p.heading = angleWrap(p.heading + angleWrap(want - p.heading) * Math.min(1, dt * 9));
  }

  /** One step for everybody. Returns those knocked down in it by cars: [{ ped, car }]. */
  update(dt, cars, px, pz) {
    const hits = [], w = this.w;
    for (const p of this.list) {
      if (p.staff) { if (p.down && !p.dead && (p.downT -= dt) <= 0 && !(p.death && !p.death.gone && !p.death.done)) p.down = false; continue; }   // (the bank's people stay where bank.js puts them)
      const dd = p.b ? dist(p.x, p.z, px, pz) : Infinity;
      if (dd > this.R + 10) { this.respawn(p, px, pz, dd > this.R * 1.8 ? 8 : this.R * 0.52, this.R); if (!p.b) continue; }   // (those that wander out of range come back at its far side; after a jump across the island they fill in all round)
      if (p.down) {
        if (!p.told) { p.told = true; this.leaveKerb(p); p.crouch = 0; p.lead = null; w.emit(p.dead ? 'body' : 'assault', p.x, p.z, p); } p.vx = p.vz = 0;
        if (p.held > 0) p.held -= dt; else if ((p.downT -= dt) <= 0 && !(p.death && !p.death.gone && !p.dead && !p.death.done)) { if (p.dead) this.respawn(p, px, pz, this.R * 0.52, this.R); else { p.down = false; p.told = false; p.mode = 'walk'; p.src = { x: px, z: pz }; p.fleeT = p.hp < 45 ? 0 : 4; if (p.death && !p.death.gone) { p.x = p.death.px; p.z = p.death.pz; p.heading = p.death.yaw; } if (p.hp < 60) { p.speed *= 0.7; p.pause = 1 + Math.random() * 2.5; } const n = this.net.near(p.x, p.z, 25); if (n) this.enter(p, n.way, n.s); } }
        continue;
      }
      if (p.held > 0) { p.held -= dt; continue; }               // (somebody is right behind him: takedown.js)
      p.told = false;
      for (const c of w.carsNear(p.x, p.z, 11, NC)) {
        const reach = c.spec.len / 2 + 2; if (Math.abs(c.x - p.x) > reach || Math.abs(c.z - p.z) > reach) continue; const edge = c.distTo(p.x, p.z), sp = c.speed; if (edge > 0.4) continue;
        const fx = Math.sin(c.heading), fz = Math.cos(c.heading), along = Math.abs((p.x - c.x) * fx + (p.z - c.z) * fz), brush = sp < 6 && along < c.spec.len / 2 - 0.3 && Math.abs(c.vz * fx - c.vx * fz) < 1.5;   // (beside a car that pulls away slowly: it pushes past him, it does not run him over)
        if (edge < 0.35 && sp > 3 && !brush) {
          const on = Math.max(0, c.vF * Math.sign((p.x - c.x) * fx + (p.z - c.z) * fz)), hard = along > c.spec.len / 2 - 0.5 ? sp : Math.hypot(sp - on * 0.6, 0);   // (square on, or brushed by its flank)
          p.hp = (p.hp ?? 100) - Math.max(0, hard - 2) * (5 + Math.random() * 5); p.dead = p.hp <= 0 || Math.random() < 1 / (1 + Math.exp((14 - hard) / 1.7));   // (about how it is in life: few die at 30 km/h, half at 50 to 60)
          p.down = true; p.downT = p.dead ? 45 : 3 + Math.min(8, hard * 0.45) + Math.random() * 3; hits.push({ ped: p, car: c }); const m = 75 / (c.spec.mass + 75); c.vx *= 1 - m; c.vz *= 1 - m;
          p.hitInfo = { kind: 'car', power: Math.min(1.7, sp / 14), speed: sp, dx: c.vx / (sp || 1), dz: c.vz / (sp || 1), vx: c.vx, vz: c.vz, own: [p.vx || 0, 0, p.vz || 0], time: now.t };
          if (p.dead) this.fx?.hit(p.x, 0.9, p.z, { x: p.hitInfo.dx, y: 0.4, z: p.hitInfo.dz }, 1.1, false); // blood on the bonnet
          break;
        }
        const d = dist(c.x, c.z, p.x, p.z) || 1, k = 0.4 - edge; p.x += ((p.x - c.x) / d) * k; p.z += ((p.z - c.z) / d) * k;
      }
      if (p.down) continue;
      if (p.fleeT > 0 && (p.fleeT -= dt) <= 0) { p.fleeT = 0; p.crouch = 0; p.src = null; if (p.mode === 'flee' || p.mode === 'cower') { p.mode = 'walk'; p.path = []; p.been = true; } }
      if ((p.thinkT -= dt) <= 0) { const t = w.pace(p.x, p.z); p.thinkT = Math.max(p.thinkT + t, 0); this.think(p, Math.max(t, dt)); if (dd < NEAR) { const by = p.by ||= []; by.length = 0; for (const q of w.pedsNear(p.x, p.z, 2, NP)) if (q !== p && q.b && Math.abs(q.x - p.x) < 2 && Math.abs(q.z - p.z) < 2) by.push(q); } }
      this.step(p, dt);
    }
    this.draw(dt, px, pz);
    return hits;
  }
  draw(dt, px, pz) { this.crowd.update(this.list, dt, px, pz); }
}
