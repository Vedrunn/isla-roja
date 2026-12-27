// A driver: civilian, patrol car or army truck. He looks, he judges, he acts, in that order, a few times a second (world.js LOD); his hands and feet follow every frame.
//
//   the way     a track of lines ahead of him, lane, turn, lane (roadnet.js), long enough for his speed
//   look()      everything near is put on that track: how far ahead, how far to the side, how fast it moves along and across it. People too
//   judge       how fast? The least of what each thing allows: the limit, the bends to come, the car in front (Intelligent Driver Model), the stop line and whoever goes first
//               there (traffic.js), people crossing or about to, the end of the way
//               where? Every way past what is in front of him is weighed: stay behind, the other lane, round it through the oncoming lane, close by the kerb
//               danger? Where will that car and I be in two seconds: if we touch, brake, swerve or get out of its way, whichever keeps most air between us
//   act()       pure-pursuit steering onto the track (plus `off`, metres beside it), the pedals from the acceleration he wants
//
// mode: drive · evade (danger, see above) · swerve (the player scrapes past him: a jerk aside, and on he goes) · shaken (hit or nearly hit: he stops and gets his breath back) · panic (shots: away from here) · aside (a siren behind) · back (reversing out of
// a corner) · chase (the police: straight at a place, off the track) · wait (told to stand: waitT)
import { clamp, dist, angleWrap } from '../util.js';
import { DRIVE } from '../config.js';
import { raycast } from '../world.js';
import { lineAt, lineNear, makeLine } from './roadnet.js';
import { Untangle } from './untangle.js';
import { DRIVERS, SIREN, someone, vary } from './personality.js';

let count = 0;
const half = (c) => c.spec.len / 2, HARD = 7.5;                     // the hardest anybody can brake (m/s²)
const NB = [], NP = [], P0 = {}, P1 = {}, P2 = {}, O = [];
const obstacle = (i) => O[i] || (O[i] = { car: null, s: 0, lat: 0, vs: 0, vl: 0, hs: 0, hl: 0, dead: false });

export class AIDriver {
  constructor(car, graph, cruise = 11) {
    this.car = car; this.graph = graph; this.w = graph.ai; this.net = graph.ai.net; this.id = count++; this.cruise = this.cruise0 = cruise;
    const pro = car.police || car.army || /^(jeep|armytruck|tank)$/.test(car.model); this.P = this.calmP = pro ? vary(DRIVERS, 'pro') : someone(DRIVERS); this.pro = pro;
    this.urgent = false; this.siren = false; this.chase = null; this.waitT = 0; this.ignoreT = 0; this.creepT = 0; this.free = null; this.freeT = 0; this.finished = false; this.stopAtGoal = false; this.goals = []; this.goal = -1; this.place = null; this.law = !pro;
    this.segs = []; this.plan = []; this.pos = 0; this.i = 0; this.lat = 0; this.off = 0; this.offT = 0; this.offV = 2; this.pass = null;
    this.mode = 'drive'; this.modeT = 0; this.acc = 0; this.thinkT = Math.random() * 0.07; this.blocker = null; this.lead = null; this.hold = null;
    this.stillT = 0; this.blockedT = 0; this.stuckT = 0; this.stuckN = 0; this.reverseT = 0; this.moveT = 0; this.round = null; this.laneT = 3 + Math.random() * 4; this.fear = null; this.heard = this.w.eventId; this.yieldT = 0; this.jamT = 0; this.turnT = 0;
    car.driver = this; car.steerMul = 1.45; car.signal = 0;           // (traffic can lock the wheels round further, so it takes tight corners)
  }

  // ---------------------------------------------------------------- the way
  /** Put on the street from node a to node b of the street graph, `t` (0..1) of the way. */
  placeOnEdge(a, b, t) {
    const A = this.graph.nodes[a], B = this.graph.nodes[b], h = Math.atan2(B.x - A.x, B.z - A.z); let n = this.net.near(A.x + (B.x - A.x) * t, A.z + (B.z - A.z) * t, h, 60);
    if (n.road.wrong && this.law) n = { road: n.road.twin, s: n.road.len - n.s };
    const lane = n.road.lanes.length > 1 && Math.random() < 0.6 ? 1 : 0, L = n.road.lanes[lane], s = clamp((n.s / n.road.len) * L.len, Math.min(3, L.len / 3), Math.max(L.len - 14, L.len / 3)); lineAt(L, s, P0);
    this.car.place(P0.x, P0.z, Math.atan2(P0.dx, P0.dz)); this.begin(n.road, lane, s);
  }
  /** Already on the move (a car that is put on the road was there all the time, round the corner). */
  roll(v = 6) { const c = this.car; c.vx = Math.sin(c.heading) * v; c.vz = Math.cos(c.heading) * v; }
  begin(road, lane, s) { this.w.traffic.leave(this); this.segs = [{ line: road.lanes[lane], road, lane, turn: null, a: 0, b: road.lanes[lane].len }]; this.plan.length = 0; this.pos = s; this.i = 0; this.off = this.offT = 0; this.round = null; this.locate(true); }
  /** Back onto the streets from wherever he is (after a chase, a shove, a fright): the nearest lane that runs his way. */
  resync() {
    const c = this.car, n = this.net.near(c.x, c.z, c.heading, 45) || this.net.near(c.x, c.z, c.heading, 260); if (!n) return;
    let lane = 0; if (n.road.lanes.length > 1 && Math.abs(n.lat - n.road.offs[1]) < Math.abs(n.lat - n.road.offs[0])) lane = 1;
    const L = n.road.lanes[lane]; lineNear(L, c.x, c.z, P0); this.begin(n.road, lane, P0.s); { const e = Math.max(0.2, n.road.hw - c.spec.wid / 2 - 0.3), m = n.road.offs[lane]; this.off = clamp(this.lat, -e - m, e - m); } if (this.mode === 'chase') this.set('drive');
  }
  setGoal(id) { if (id === this.goal) return; const n = this.graph.nodes[id]; this.goTo(n.x, n.z); this.goal = id; }
  /** Drive to (x, z), by the shortest way (round what is known to be blocked). */
  goTo(x, z) {
    if (this.place && dist(x, z, this.place.x, this.place.z) < 6) return;
    const at = this.net.near(x, z, null, 120) || this.net.near(x, z, null, 500); if (!at) return;
    this.goal = -2; this.place = { x, z, road: at.road, s: at.s, px: 0, pz: 0 }; lineAt(at.road.mid, at.s, P0); this.place.px = P0.x; this.place.pz = P0.z; this.finished = false; this.replan();
  }
  clearGoal() { this.goal = -1; this.place = null; this.plan.length = 0; }
  /** Think again about every turn he has not started yet. */
  replan() {
    this.plan.length = 0; const s0 = this.segs[0]; if (!s0) return;
    const keep = s0.turn ? 2 : 1; if (this.segs.length > keep) { if (!s0.turn) this.w.traffic.leave(this); this.segs.length = keep; }
  }
  /** Which road next, at the end of `r`? */
  next(r) {
    const j = r.to, net = this.net, opts = j.out.filter((q) => (q !== r.twin || j.dead) && !(q.wrong && this.law)); if (!opts.length) return j.out.find((q) => q !== r.twin) || r.twin;
    if (opts.length === 1) return opts[0];
    const c = this.car, fear = this.fear;
    if (this.place && !fear) { const d = net.field(this.place, this.law); let best = null, bv = Infinity; for (const q of opts) { const v = d[q.i] + (net.turn(r, 0, q, 0).kind === 'left' ? 1.5 : 0); if (v < bv) { bv = v; best = q; } } return best; }
    let sum = 0; const lane = this.segs.at(-1)?.lane ?? 0, W = opts.map((q) => {
      const k = net.turn(r, 0, q, 0).kind, fit = r.lanes.length < 2 || k === 'straight' || (k === 'right') === (lane === 1);
      let v = (k === 'straight' ? 3 : k === 'right' ? 1.5 : 1.1) * (q.w >= 17 ? 1.5 : 1) * (net.isBlocked(q) ? 0.01 : 1) * (q.to.dead ? 0.04 : 1) * (fit ? 1 : 0.25) * (q.name && q.name === r.name ? 1.4 : 1);
      if (fear) { const m = q.mid, e = m.n - 1; v *= dist(m.x[e], m.z[e], fear.x, fear.z) > dist(c.x, c.z, fear.x, fear.z) ? 6 : 0.1; }
      sum += v; return v;
    });
    let t = Math.random() * sum; for (let i = 0; i < opts.length; i++) if ((t -= W[i]) < 0) return opts[i]; return opts[0];
  }
  /** Metres of way he has ahead. */
  get ahead() { let d = -this.pos; for (const g of this.segs) d += g.b - (g === this.segs[0] ? 0 : g.a); return d; }
  extend(need) {
    for (let guard = 0; guard < 8 && this.ahead < need; guard++) {
      const last = this.segs.at(-1), r = last.road; if (this.stopAtGoal && this.place && (r === this.place.road || r === this.place.road.twin)) return;
      const q = this.plan.shift() || this.next(r); if (!q) return;
      const kind = this.net.turn(r, 0, q, 0).kind, lo = q.lanes.length < 2 ? 0 : kind === 'left' || kind === 'back' ? 0 : kind === 'right' ? 1 : r.lanes.length > 1 ? last.lane : Math.random() < 0.6 ? 1 : 0, t = this.net.turn(r, last.lane, q, lo);
      this.segs.push({ line: t.line, road: null, lane: 0, turn: t, a: 0, b: t.line.len }, { line: q.lanes[lo], road: q, lane: lo, turn: null, a: 0, b: q.lanes[lo].len });
    }
  }
  /** Where he is on his way: `pos` metres along the line he is on, `lat` metres right of it. */
  locate(all = false) {
    const c = this.car; let g = this.segs[0]; if (!g) return;
    for (let k = 0; k < 4; k++) {
      lineNear(g.line, c.x, c.z, P0, all ? 0 : this.i - 2, all ? g.line.n : this.i + 5); this.i = P0.i; this.pos = P0.s; this.lat = P0.lat; this.dx = P0.dx; this.dz = P0.dz;
      if (this.segs.length > 1 && (this.pos >= g.b - 0.05 || (P0.i >= g.line.n - 2 && P0.over >= 1))) {
        this.segs.shift(); g = this.segs[0]; this.i = 0; all = !!g.a; if (g.turn) { this.w.traffic.inside(this, 0); this.moveT = 0; } else { this.plan.length = 0; if (g.road) g.road.usedT = this.w.time; }
      } else break;
    }
    const u = this.pass; if (u?.inside) { const s = g.turn === u.turn ? this.pos : g.road === u.turn.b ? u.turn.line.len + this.pos : Infinity; if (s > u.turn.line.len + c.spec.len / 2 + 0.6) this.w.traffic.leave(this); else this.w.traffic.inside(this, s); }
  }
  /** The point `d` metres further along his way, into `o`. */
  at(d, o) {
    let s = this.pos + d;
    for (let k = 0; k < this.segs.length; k++) { const g = this.segs[k]; if (k) s += g.a; if (s <= g.b || k === this.segs.length - 1) return lineAt(g.line, s, o, k ? 0 : Math.max(0, this.i - 1)); s -= g.b; }
    return o;
  }
  /** Puts (x, z) on his way, up to `most` metres ahead and `behind` metres back, into `o`: { s (metres ahead of him), lat, dx, dz, d2 }. */
  onWay(x, z, most, behind, o) {
    let base = -this.pos, best = Infinity;
    for (let k = 0; k < this.segs.length && base < most; k++) {
      const g = this.segs[k], L = g.line, step = L.len / (L.n - 1); let i0 = 0, i1 = L.n; if (k) base -= g.a;
      if (!k) { i0 = Math.floor((this.pos - behind) / step) - 1; i1 = Math.ceil((this.pos + most) / step) + 1; } else { i0 = Math.floor(g.a / step); i1 = Math.ceil((most - base) / step) + 1; }
      lineNear(L, x, z, P1, i0, i1); if (P1.d2 < best - 0.01) { best = P1.d2; o.s = base + P1.s + (P1.over > 1 && k === this.segs.length - 1 ? (P1.over - 1) * step : P1.over < 0 && !k ? P1.over * step : 0); o.lat = P1.lat; o.dx = P1.dx; o.dz = P1.dz; o.k = k; }
      base += g.b;
    }
    o.d2 = best; return o;
  }
  /** Where he will be in `t` seconds, if nothing happens (others ask him: his indicators and his line say as much). */
  soon(t, o) {
    const c = this.car; if (this.chase || this.free || !this.segs.length || Math.abs(this.lat - this.off) > 2.5 || this.mode === 'back') { o.x = c.x + c.vx * t; o.z = c.z + c.vz * t; o.dx = Math.sin(c.heading); o.dz = Math.cos(c.heading); return o; }
    const v = Math.max(0, c.vF), d = v * t + clamp(this.acc, -HARD, 2) * 0.5 * Math.min(t, this.acc < 0 ? v / -this.acc : t) ** 2; this.at(Math.max(0, d), o); const l = this.lat + (this.off - this.lat) * Math.min(1, t); o.x -= o.dz * l; o.z += o.dx * l; return o;
  }

  // ---------------------------------------------------------------- looking
  look(far) {
    const c = this.car, w = this.w, half = c.spec.len / 2; let n = 0;
    for (const o of w.carsNear(c.x, c.z, far, NB)) {
      if (o === c || (this.chase && o === this.chase.car)) continue;
      const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > (far + 6) ** 2) continue;
      this.onWay(o.x, o.z, far, 40, P2); if (P2.d2 > 144) continue;
      const b = obstacle(n++), fx = Math.sin(o.heading), fz = Math.cos(o.heading), cs = Math.abs(fx * P2.dx + fz * P2.dz), sn = Math.sqrt(Math.max(0, 1 - cs * cs));
      b.car = o; b.s = P2.s; b.lat = P2.lat; b.vs = o.vx * P2.dx + o.vz * P2.dz; b.vl = o.vz * P2.dx - o.vx * P2.dz; b.hs = cs * o.spec.len / 2 + sn * o.spec.wid / 2; b.hl = sn * o.spec.len / 2 + cs * o.spec.wid / 2;
      const D = o.driver; b.ai = D && D !== 'player' ? D : null;
      b.dead = o.health <= 0 || o.overturned || !D || (D === 'player' ? o.stood > 3.5 : o.stood > 1.5 && (D.waitT > 0 || D.mode === 'shaken' || D.mode === 'aside' || D.jamT > 9));   // (it is not in a queue: it stands there)
      b.gap = b.s - b.hs - half;
    }
    this.nO = n;
  }
  /** What limits him at `lat` metres beside his line: the nearest thing in that strip, coming or going. Into this.f: { gap, vs, o }. */
  strip(lat, from, rate, spare) {
    const c = this.car, v = Math.max(c.vF, 0), hw = c.spec.wid / 2, f = this.f ||= {}; f.gap = Infinity; f.vs = 0; f.o = null; let worst = Infinity;
    for (let i = 0; i < this.nO; i++) {
      const b = O[i]; if (b.s + b.hs < -half(c) * 0.5 || (b.s < 0 && b.vs >= v - 0.5)) continue;
      const tau = clamp(b.gap / Math.max(v - b.vs, 2), 0, 3), mine = lat > from ? Math.min(lat, from + rate * tau) : Math.max(lat, from - rate * tau), its = b.lat + b.vl * Math.min(tau, b.ai && !b.ai.chase ? 0.6 : b.car.driver === 'player' ? 0.7 : 1.6), need = hw + b.hl + spare;
      if (Math.abs(its - mine) >= need && !(b.gap < 1.5 && Math.abs(b.lat - from) < need - 0.1)) continue;
      const g = b.gap, k = g - Math.max(0, v - b.vs) * 1.5 + Math.max(b.vs, 0); if (k < worst) { worst = k; f.gap = g; f.vs = b.vs; f.o = b; }
    }
    return f;
  }

  // ---------------------------------------------------------------- judging
  /** The Intelligent Driver Model: the acceleration that brings him to `v0` on a free road, and to a steady distance behind something `gap` metres off that does `vs`. */
  idm(v, v0, gap, vs, s0, T) {
    const { accel: a, brake: b } = this.P, free = v <= v0 ? 1 - (v / Math.max(v0, 0.1)) ** 4 : -Math.min(b / a, (v - v0) * 0.9); if (gap === Infinity) return a * free;
    const want = s0 + Math.max(0, v * T + (v * (v - vs)) / (2 * Math.sqrt(a * b))), need = v > vs ? ((v - vs) * (v - vs)) / (2 * Math.max(gap - s0 * 0.5, 0.2)) : 0, r = a * (Math.min(free, 1) - (want / Math.max(gap, 0.15)) ** 2);
    return Math.max(Math.min(r, a * free), -Math.max(b * 1.3, need * 1.25));   // (never harder than it takes: the model alone stamps on the brake when somebody pulls in)
  }
  /** The acceleration that stops him `gap` metres on (a line, a crossing). */
  stopIn(v, gap) { if (gap <= 0.25) return v > 0.2 ? -Math.max(3, v * 3) : -1; const need = (v * v) / (2 * gap), b = this.P.brake, k = clamp((need / b - 0.45) / 0.35, 0, 1), free = Math.min(this.idm(v, this.v0, Infinity, 0, 0, 0), 0.9 * gap); return free * (1 - k) - need * 1.04 * k; }
  set(mode, t = 0) { if (mode !== this.mode) this.w.note(mode, this); this.mode = mode; this.modeT = t; }

  think(dt) {
    this.dt = dt;   // (the seconds since he last thought)
    const c = this.car, w = this.w, net = this.net, v = Math.max(0, c.vF), hf = c.spec.len / 2; this.siren = !!c.siren;
    this.P = this.urgent || this.siren ? (this.hurryP ||= { ...this.calmP, ...SIREN }) : this.calmP; const P = this.P;
    const far = clamp(26 + v * 3.6, 34, this.urgent ? 110 : 85); this.extend(far);
    // --- how fast he would like to go
    const g0 = this.segs[0]; let limit = 0; { const r = g0.road || g0.turn.b, s = g0.road ? this.pos : 0; limit = net.limitAt(r, s); }
    let v0 = this.urgent || this.cruise > this.cruise0 + 0.5 ? this.cruise : Math.min(limit * P.speed, this.cruise < this.cruise0 ? this.cruise : 99); if (this.fear) v0 = Math.max(v0 * 1.45, 13);
    if (c.flatMax > 0.3 || c.health < 25) v0 *= 0.6; if (this.mode === 'aside') v0 = Math.min(v0, 5); if (this.slowT > 0) { this.slowT -= dt; v0 *= 0.6; }
    v0 = Math.min(v0, c.spec.top * 0.9); if (Math.abs(this.lat - this.off) > 1.6 && this.mode !== 'evade') v0 = Math.min(v0, Math.abs(this.lat - this.off) > 2.8 ? 3 : 7);   // (beside the road: back onto it first)
    // --- the bends to come
    { let base = -this.pos; for (let k = 0; k < this.segs.length && base < far; k++) { const g = this.segs[k], L = g.line, step = L.len / (L.n - 1); if (k) base -= g.a; for (let i = Math.max(1, k ? Math.floor(g.a / step) : this.i); i < L.n - 1; i++) { const d = base + L.s[i] - 2; if (d > far) break; const K = (L.k[i - 1] + 2 * L.k[i] + (L.k[i + 1] || 0)) / 4; if (K < 0.012) continue; const vk = Math.max(2.6, Math.sqrt(P.corner / K)), lim = d <= 0 ? vk : Math.sqrt(vk * vk + 2 * P.brake * 0.8 * d); if (lim < v0) v0 = lim; } base += g.b; } }
    this.v0 = v0;
    this.look(far); this.hold = null; this.blocker = null;
    let a = this.idm(v, v0, Infinity, 0, 0, 0);
    const least = (x, why, who = null) => { if (x < a) { a = x; this.hold = why; this.blocker = who; } };
    if (this.freeT > 0 && Math.abs(this.lat - this.off) > 2.2 && v < 1) least(-1, 'boxed in');   // (untangle.js found no way out: he waits for the next try)
    // --- fright, and other people's trouble
    this.listen(); if (this.w.sirens.length && !this.siren) this.makeWay(v);
    // --- where to be on the road, and what is in front of him there
    this.merge = false; this.choose(dt, v, v0, far); if (this.merge) least(v > 2 ? -2.2 : this.idm(v, 2, Infinity, 0, 0, 0), 'merge');
    const f = this.strip(this.offT, this.lat, this.offV, 0.3), lead = f.o; this.lead = lead ? { car: lead.car, gap: f.gap, vs: f.vs, dead: lead.dead } : null;
    if (lead && this.creepT > 0) least(this.idm(v, 1.3, f.gap, Math.max(0, lead.vs), 0.7, 0.8), 'creeps', lead.car);   // (nothing else has helped: closer up, at a walking pace)
    else if (lead && this.ignoreT <= 0) {
      if (lead.vs < -1) { const close = v - lead.vs, t = f.gap / Math.max(close, 1); if (t < (this.passing(lead) ? 2.2 : 4)) least(-Math.min(HARD, Math.max(1.5, (v * v) / (2 * Math.max(f.gap * 0.45 - 1, 0.5)))), 'oncoming', lead.car); }
      else least(this.idm(v, v0, f.gap, Math.max(0, lead.vs), lead.dead ? Math.max(P.gap, 4.6) : P.gap, P.T), lead.dead ? 'obstacle' : 'lead', lead.car);
    }
    // --- the junction ahead
    this.junction(v, least);
    this.crossings(v, least, far);
    // --- the end of the way: the place he was to go to
    if (this.place && dist(c.x, c.z, this.place.px, this.place.pz) < 15) { if (this.goals.length) { const id = this.goals.shift(); this.goal = -1; this.setGoal(id); } else if (this.stopAtGoal) this.finished = true; else { this.goal = -1; this.place = null; this.plan.length = 0; } }
    if (this.finished) least(this.stopIn(v, 5), 'arrived');
    if (this.mode === 'shaken') least(this.stopIn(v, Math.max(1.5, (v * v) / 7)), 'shaken');
    if (this.mode === 'aside') least(this.stopIn(v, Math.max(2.5, (v * v) / 5)), 'siren');
    // --- danger
    a = this.danger(a, v, dt);
    // moving off takes a moment
    if (v < 0.3 && a > 0) { this.moveT += dt; if (this.moveT < P.react) a = -1; } else if (v > 1) this.moveT = 0;
    this.acc = clamp(a, -HARD, P.accel); this.indicate();
    this.unblock(dt, v, lead);
  }

  /** The junction ahead: who goes first, the STOP, whether there is room beyond it. */
  junction(v, least) {
    const c = this.car, hf = c.spec.len / 2, g = this.segs[0], t = this.segs[1]; if (!t?.turn || !t.turn.j) { if (!g.turn) this.w.traffic.leave(this); return; }
    if (g.turn) return;
    const turn = t.turn, r = g.road, end = g.b - this.pos, line = Math.min(r.stopS !== null ? (r.stopS / r.len) * g.line.len : g.b, g.b) - this.pos - hf, reach = Math.max(28, v * 3.4 + 8);
    if (end - hf > reach) return;
    const u = this.w.traffic.announce(this, turn, Math.max(0, end - hf), v); if (turn.j.out.length < 3 || turn.kind === 'back') { u.go = true; return; }
    const past = line < -2.2, stopAt = past ? end - hf : line, can = (v * v) / (2 * 6) < Math.max(stopAt, 0) + 0.4; if (end - hf < -0.3) { this.w.traffic.inside(this, 0); return; }
    // a STOP is a stop, for all but a siren
    if (r.give === 2 && !this.siren && !u.stopped) {
      if (line < 3.2 && v < 0.5) { u.dwell = (u.dwell || 0) + this.dt; if (u.dwell > this.P.dwell * 0.6) u.stopped = true; }
      if (past && end - hf < 2) u.stopped = true; if (!u.stopped) { u.go = false; least(this.stopIn(v, Math.max(0, line)), 'stop sign'); return; }
    }
    // is there room beyond? (not into a junction he cannot leave)
    if (turn.j.out.length > 2 && this.ignoreT <= 0 && this.creepT <= 0) { const out = end + turn.line.len, L = this.lead; if (L && L.vs < 1.5 && can) { const room = L.gap + hf - out; if (room < c.spec.len + 1.5 && L.gap + hf > end) { u.go = false; this.room = (this.room || 0) + this.dt; if (this.room < 14) { least(this.stopIn(v, Math.max(0, stopAt)), 'no room', L.car); return; } } else this.room = 0; } else this.room = 0; }
    // somebody who is nobody's pupil: the player, a car off its way. Where will he be when I am there?
    let who = this.w.traffic.may(this, Math.max(0.15, this.P.margin * (1 - Math.min(0.8, this.yieldT / 14)))), wild = null; if (!who) wild = this.wild(turn, end - hf, v);
    if ((who || wild) && (can || v < 1)) { u.go = false; u.hold = who; if (v < 1) this.yieldT += this.dt; if (this.siren && !wild && v > 5) least(this.stopIn(v, Math.max(1, stopAt + 3)), 'junction'); else least(this.stopIn(v, Math.max(0, stopAt)), 'junction', who ? who.d.car : wild); }
    else { u.go = true; u.hold = null; this.yieldT = 0; if (this.siren && turn.j.users.length > 1) least(this.idm(v, 15, Infinity, 0, 0, 0), 'siren through'); }
  }
  /** A car that says nothing about where it is going (the player's, or one in a chase), about to cross his turn. */
  wild(turn, far, v) {
    const j = turn.j, c = this.car, hf = c.spec.len / 2;
    for (const o of this.w.carsNear(j.x, j.z, 45, NB)) {
      if (o === c || (o.driver !== 'player' && !(o.driver && o.driver.chase)) || o.speed < 1.5) continue;
      const D = o.driver; if (D === 'player' && this.pass && dist(o.x, o.z, c.x, c.z) < 14 && (o.x - c.x) * this.dx + (o.z - c.z) * this.dz < 0) continue;   // (he is behind me)
      for (let t = 0.2; t < 4; t += 0.3) {
        const h = o.heading + o.yaw * Math.min(t, 0.8) * 0.5, x = o.x + Math.sin(h) * o.vF * t, z = o.z + Math.cos(h) * o.vF * t; lineNear(turn.line, x, z, P1); if (P1.d2 > 9) continue;
        const mine0 = (far + P1.s) / Math.max(v, 3.5), mine1 = (far + P1.s + 2 * hf + 2) / Math.max(v, 3.5); if (t > mine0 - 1.1 - this.P.margin * 0.4 && t < mine1 + 0.9) return o;
      }
    }
    return null;
  }

  /** People: those on the road in front of him or about to be, and those who wait at a crossing. */
  crossings(v, least, far) {
    const c = this.car, w = this.w, hf = c.spec.len / 2, hw = c.spec.wid / 2, reach = Math.min(far, 16 + v * 2.6);
    for (const p of w.pedsNear(c.x, c.z, reach, NP)) {
      if (p.down && !p.dead && p.b === undefined) continue;
      const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > reach * reach || dx * this.dx + dz * this.dz < -2) continue;
      if (v < 1 && dx * dx + dz * dz < 12 && p.mode === 'cross' && this.stillT < 6) { const fx = Math.sin(c.heading), fz = Math.cos(c.heading), s = dx * fx + dz * fz, l = dz * fx - dx * fz, vl = (p.wz || 0) * fx - (p.wx || 0) * fz; if (s > 0 && s < hf + 0.5 && Math.abs(l) < hw + 1.3 && l * vl <= 0) { least(-1, 'person', p); continue; } }   // (right beside his bonnet, on the way over)
      this.onWay(p.x, p.z, reach, 0, P2); const s = P2.s - hf; if (s < -0.6 || P2.d2 > 100) continue;
      const vl = (p.wz || 0) * P2.dx - (p.wx || 0) * P2.dz, at = P2.lat - this.off, t = s / Math.max(v, 1.5), need = hw + 0.75;
      const now = Math.abs(at) < need, l0 = at + vl * Math.max(0, t - 0.6), l1 = at + vl * (t + 0.9), soon = Math.abs(vl) > 0.35 && (l0 * l1 < 0 || Math.min(Math.abs(l0), Math.abs(l1)) < need) && !(at * vl > 0 && !now);
      if (!now && !(soon && t < 3.6)) continue;
      if (this.pro && this.urgent && this.chase) continue;
      least(this.stopIn(v, Math.max(0, s - (p.down ? 2.4 : 1.7))), 'person', p);
    }
    // a crossing: he stops for those who wait at it if that is his way, and never stands on it
    let base = -this.pos;
    for (let k = 0; k < this.segs.length && base < reach + 6; k++) {
      const g = this.segs[k]; if (g.road) for (const z of g.road.cross) {
        const d = base + (z.at(g.road) / g.road.len) * g.line.len - hf; if (d < 0.5 || d > reach) continue; const stop = d - 2.2;
        if (z.zebra && this.lead && this.lead.vs < 1 && this.lead.gap > d - 1.5 && this.lead.gap < d + c.spec.len + 2.5 && stop > (v * v) / 9) { least(this.stopIn(v, Math.max(0, stop)), 'keep clear'); continue; }
        if (!z.waiting.size || this.siren || this.fear) continue;
        const kind = z.zebra ? this.P.polite : this.P.polite * 0.22; if (((this.id * 0.618 + z.i * 0.381 + Math.floor(w.time / 20) * 0.17) % 1) > kind) continue;   // (the same answer all the way up to it)
        if ((v * v) / (2 * Math.max(stop, 0.1)) > 2.8) continue;       // (too late to stop decently)
        if (this.politeAt === z && (this.politeT += this.dt) > 6) continue; if (this.politeAt !== z) { this.politeAt = z; this.politeT = 0; }
        least(this.stopIn(v, Math.max(0, stop)), 'crossing', null); this.gives = z;
      }
      base += g.b;
    }
  }

  /** Where on the road: behind what is in front, in the other lane, or round it. Each way is tried in the head; the best one is kept to unless another is clearly better. */
  choose(dt, v, v0, far) {
    const c = this.car, g = this.segs[0], P = this.P, hw = c.spec.wid / 2; this.laneT -= dt; if (this.mode === 'evade' || this.mode === 'aside' || this.mode === 'swerve') return;
    const r = g.road, left = g.b - this.pos, mid = r ? r.offs[g.lane] : 0, room = r ? r.hw : 3.7, f = this.strip(this.round?.on ? this.round.lat : 0, this.lat, 2.4, 0.3), o = f.o;
    // somebody comes at him in his own lane and is not going to look out for him: over to the kerb while he still rolls (once he stands he cannot get away)
    if (r && o && o.vs < -3 && v > 0.8 && (!o.ai || o.ai.chase) && f.gap < (v - o.vs) * (this.passing(o) ? 2.2 : 4.5) && f.gap > 0) {
      const to = Math.min(room - hw - 0.35 - mid, this.passing(o) ? Math.max(1.1, o.lat + o.hl + hw + 0.8) : 99); let free = to > 1; for (let i = 0; i < this.nO && free; i++) { const b = O[i]; if (b !== o && b.vs > -1 && b.s + b.hs > 0 && b.gap < 4 + v * 2 && Math.abs(b.lat - to) < hw + b.hl + 0.2) free = false; }
      if (free) { this.round = null; this.offT = to; this.offV = 3; if (!this.dodged) { this.dodged = true; this.w.note('keeps right', this); } return; }
    } else this.dodged = false;
    // round something: until it is behind him, or it cannot be done after all
    if (this.round?.on) {
      const R = this.round; let still = false; for (let i = 0; i < this.nO; i++) { const b = O[i]; if (b.vs > -0.5 && b.vs < 0.6 * v0 + 0.5 && b.s + b.hs > -c.spec.len / 2 - 0.8 && b.gap < 14 && Math.abs(b.lat) < hw + b.hl + 0.25) still = true; }
      if (!still || (R.t += dt) > 14 || (R.pass && !this.siren && left < 16 + v * 1.5)) {   // (nor up to a junction)
        this.round = null; this.offT = 0; this.offV = clamp(v * 0.3, 0.8, 2.4); this.laneT = 3; } else { this.offT = R.lat; this.offV = clamp(v * 0.38, 0.9, 2.8); if (R.lat < -1.5 && o && o.vs < -1 && v < 3 && f.gap < 12 && o.car.driver !== 'player') this.reverseT = this.canBack() ? 1.2 : 0; }
      return;
    }
    this.offT = 0; this.offV = clamp(v * 0.3, 0.7, 2.4);
    if (Math.abs(this.off) > 0.8 && this.beside() && (this.mergeT = (this.mergeT || 0) + dt) < 7) { this.offT = this.off; this.merge = true; return; } if (Math.abs(this.off) < 0.3) this.mergeT = 0;   // (somebody is where he wants to go back to: let him by first)
    // the lane for the turn to come, and the faster of two lanes
    if (r?.lanes.length > 1) {
      const nx = this.segs[1]?.turn, want = nx ? this.net.laneFor(r, nx.b) : -1;
      if (want >= 0 && want !== g.lane && left > 18) { if (left < 90 && this.laneFree(g.lane, want, v)) return this.toLane(want); if (left < 45 && !this.place) { this.replan(); } }
      else if (this.laneT <= 0 && o && f.vs < v0 * 0.75 && f.gap < 10 + v * 2.2 && left > 45 && P.bold > 0.15 && !(o.ai && o.ai.hold === 'stop sign' && left < 60)) {
        const to = g.lane ? 0 : 1, k = this.strip(r.offs[to] - mid, r.offs[to] - mid, 1, 0.3), gain = (k.o ? k.vs + Math.max(0, k.gap - 8) / 4 : v0) - (f.vs + Math.max(0, f.gap - 8) / 4); this.laneT = 1.2;
        if (gain > 3.2 - 2 * P.bold - (this.siren ? 2 : 0) && (want < 0 || want === to || left > 130) && this.laneFree(g.lane, to, v)) return this.toLane(to);
      }
    }
    // round what stands there, or what crawls
    if (!o || (left < 9 && !o.dead)) return;
    const dead = o.dead, slow = dead || (this.siren && f.vs < v0 * 0.75) || (P.bold > 0.62 && r?.dashed && !r.st.bridge && o.car.stood < 1 && f.vs > 0.5 && f.vs < v0 * 0.5 && left > 60 && v > 1); if (!slow || f.gap > 8 + v * 2.4) return;
    if (dead && o.car.stood < 1.5 + 1.5 * (1 - P.bold) && !this.siren && o.car.health > 0) return;
    if (!dead && !this.siren && !r?.dashed) return;                    // (a double yellow line: nobody crosses it for a slow car)
    const spare = this.siren ? 0.3 : 0.5, L = o.lat - o.hl - hw - spare, R = o.lat + o.hl + hw + spare; let best = null, bv = -Infinity;
    for (const lat of [L, R, L - 0.8]) {
      if (lat === R && !dead && !this.siren) continue;                 // (nobody overtakes on the right)
      const side = mid + lat, edge = room - hw; if (side > edge - 0.05 || side < -edge + 0.4) continue;
      const over = !!r && side - hw < 0, long = o.gap + 2 * o.hs + c.spec.len + 5, vp = clamp(dead ? Math.max(v, 5.5) : v0, 4, 20), t = long / Math.max(dead ? vp * 0.8 : vp - f.vs, 1.5); if (!dead && left < long + 12 + f.vs * t) continue;
      let ok = true;
      for (let i = 0; i < this.nO && ok; i++) {
        const b = O[i]; if (b === o || Math.abs(b.lat - lat) > hw + b.hl + 0.25) continue;
        if (b.vs < -0.8 && b.s > 0) ok = b.gap > (vp - b.vs) * t * 0.75 + 6; else if (b.vs < -0.8) continue;
        else if (b.s > 0) ok = b.gap > o.gap + 2 * o.hs + c.spec.len + 1 || b.vs > 3; else ok = b.gap + c.spec.len + 2 * b.hs < 0 && b.vs - v < -b.s / 4;
      }
      if (over && !dead && far < (vp + 12) * t) ok = false; if (!ok) continue;
      const u = -Math.abs(lat - this.lat) * 0.3 - (over ? 1.2 : 0) - (side + hw > room - 0.3 ? 1 : 0); if (u > bv) { bv = u; best = lat; }
    }
    if (best !== null) { this.round = { on: true, lat: best, t: 0, car: o.car, pass: !dead }; this.offT = best; this.w.note(dead ? 'goes round' : 'overtakes', this); }
  }
  /** Is somebody next to him, on the line he is beside? */
  beside() {
    const hw = this.car.spec.wid / 2, hf = this.car.spec.len / 2;
    for (let i = 0; i < this.nO; i++) { const b = O[i], need = hw + b.hl; if (Math.abs(b.lat) < need + 0.15 && b.gap < 0.8 && b.s + b.hs > -hf - 0.5 && Math.abs(b.lat - this.off) > need - 0.15) return true; }
    return false;
  }
  /** Is there room to move from one lane into the other? */
  laneFree(from, to, v) {
    const r = this.segs[0].road, lat = r.offs[to] - r.offs[from], c = this.car, hw = c.spec.wid / 2;
    for (let i = 0; i < this.nO; i++) { const b = O[i]; if (Math.abs(b.lat - lat) > hw + b.hl + 0.4) continue; if (b.s >= 0 ? b.gap < 3 + Math.max(0, v - b.vs) * 1.6 : -b.s - b.hs - c.spec.len / 2 < 3.5 + Math.max(0, b.vs - v) * 2.2) return false; }
    return true;
  }
  toLane(to) {
    const g = this.segs[0], r = g.road, d = r.offs[g.lane] - r.offs[to], next = this.segs[1]?.turn?.b; this.w.traffic.leave(this);
    this.segs = [{ line: r.lanes[to], road: r, lane: to, turn: null, a: 0, b: r.lanes[to].len }]; this.plan.length = 0; if (next) this.plan.push(next); this.off += d; this.offT = 0; this.laneT = 5 + Math.random() * 5; this.swap = Math.sign(-d); this.locate(true); this.w.note('changes lane', this);
  }

  /** Will he and another be in the same place in the next two seconds? Then what: brake, swerve, or get out of the way. Returns the acceleration to use. */
  danger(a, v, dt) {
    const c = this.car, w = this.w, r1 = c.spec.wid / 2; if (this.mode === 'evade' && (this.modeT -= dt) <= 0) {
      const o = this.foe, dx = o ? o.x - c.x : 0, dz = o ? o.z - c.z : 0; if (o && o.speed > 2 && dx * this.dx + dz * this.dz > -2 && dx * (o.vx - c.vx) + dz * (o.vz - c.vz) < 0 && dx * dx + dz * dz < 2500) this.modeT = 0.25; else { this.set('drive'); this.offT = 0; this.foe = null; }   // (not back into his way before he has gone by)
    }
    if (this.mode === 'evade' && this.foe?.driver === 'player' && this.foe.speed > 2 && !this.crosses(this.foe)) { this.set('drive'); this.offT = 0; this.foe = null; }   // (he has gone back to his own side)
    a = this.scrape(a, v, dt) ?? a;
    let foe = null, when = 9, air = 9, long = 1.9;
    for (const o of w.carsNear(c.x, c.z, 55, NB)) {
      if (o === c || (this.chase && o === this.chase.car)) continue; const dx = o.x - c.x, dz = o.z - c.z, rv = Math.hypot(o.vx - c.vx, o.vz - c.vz); if (rv < 2 || dx * dx + dz * dz > (8 + rv * 2) ** 2) continue;
      const D = o.driver, tame = D && D !== 'player' && !D.chase; if (o.speed < 1.5 && (dx * this.dx + dz * this.dz < 0 || this.lead?.car === o)) continue;
      if (tame && dx * this.dx + dz * this.dz < -half(c) && Math.sin(o.heading) * this.dx + Math.cos(o.heading) * this.dz > 0.6) continue;   // (he comes from behind, the same way: he is the one to brake)
      const mine = D === 'player'; if (mine && !this.crosses(o)) continue;   // (he drives past: scrape() sees to that)
      const head = !tame && (o.vx * this.dx + o.vz * this.dz) < -4, horizon = tame ? 1.3 : head ? 3 : mine ? 1.6 : 2.2, touch = mine && !head ? 0.05 : 0.35;
      for (let t = 0.15; t <= horizon; t += 0.25) { const d = this.apart(o, t, v, a, 0); if (d < air && d < touch) { air = d; foe = o; when = t; long = head ? 3.6 : 1.9; } if (d < 0) break; }
    }
    const calm = (x) => (this.mode === 'evade' && Math.abs(this.off) > 0.5 && v > 2.5 ? Math.min(x, -2.5) : x);   // (out of his lane among the others: he slows down, he does not drive on past them)
    if (!foe) return this.foe?.driver === 'player' ? a : calm(a);
    const D = foe.driver, tame = D && D !== 'player' && !D.chase; if (tame && w.traffic.first && this.pass?.inside && !D.pass?.inside) return calm(a);   // (he is in the junction and the other is not: the other stops)
    // the ways out: go on, brake, brake and swerve, get on with it
    const g = this.segs[0], road = g.road, mid = road ? road.offs[g.lane] : 0, room = road ? [Math.max(-2.6, -(road.hw - r1) - mid - 0.2), Math.min(3.2, road.hw - r1 - mid + 0.4)] : [-1.6, 1.6];
    if (D === 'player') { if (foe.vx * this.dx + foe.vz * this.dz > -4) { room[0] = Math.max(room[0], -2.3); room[1] = Math.min(room[1], 2.3); } else if (room[1] > 1) room[0] = 0; }   // (head on he keeps to the right: the player will go back to his own side)
    const ways = [[Math.min(a, 0), room[0]], [Math.min(a, 0), room[1]], [a, 0], [-3.5, 0], [-HARD, 0], [-HARD, room[0]], [-HARD, room[1]], [-1, room[0]], [-1, room[1]]]; if (D !== 'player') ways.push([this.P.accel * 1.3, 0]);   // (nobody races away from the player)
    let best = ways[2], bv = -Infinity; const on = best;
    const same = tame && this.dx * Math.sin(foe.heading) + this.dz * Math.cos(foe.heading) > 0.6; let stops = same; if (same) for (let t = 0.15; t <= long && stops; t += 0.25) stops = this.apart(foe, t, v, -HARD, 0) > 0.02;   // (one of the queue in front: he brakes. Out of the lane and past it only if that is not enough)
    for (const q of ways) { if (tame && Math.abs(q[1]) > 0.1 && (stops || when > 0.7)) continue; if (q[0] > Math.max(a, 0) && this.lead && this.lead.gap < 5 + v * 1.6) continue; let m = 3; for (let t = 0.15; t <= long; t += 0.25) m = Math.min(m, this.apart(foe, t, v, q[0], q[1])); if (q[1]) for (let i = 0; i < this.nO; i++) { const b = O[i]; if (b.car !== foe && b.gap < 6 + v && b.s + b.hs > -3 && Math.abs(b.lat - q[1]) < r1 + b.hl + 0.1) m = Math.min(m, 0.1); } const u = Math.min(m, 1.1) * 4 - Math.abs(q[1]) * 0.12 - Math.abs(q[0] - a) * 0.03 - (tame && Math.abs(q[1]) > 0.1 ? 1.2 : 0); if (u > bv) { bv = u; best = q; } }
    if (best === on) return tame ? calm(a) : a;
    if (this.mode !== 'evade' && this.mode !== 'shaken') { this.set('evade', 0.6); if (D === 'player') w.note('avoids the player', this); }
    this.foe = foe; if (this.mode === 'evade') { this.modeT = Math.max(this.modeT, 0.35); if (Math.abs(best[1]) > 0.1) { this.offT = best[1]; this.offV = 4.2; } }
    return this.mode === 'shaken' ? Math.min(a, best[0]) : tame ? calm(best[0]) : best[0];
  }
  /** The player's car as look() has put it on the road (so a bend does not count as a turn towards him), or null. */
  his() { const o = this.w.playerCar; if (o) for (let i = 0; i < this.nO; i++) if (O[i].car === o) return O[i]; return null; }
  /** Is obstacle `b` the player, coming the other way but not in his lane (yet)? */
  passing(b) { return b.car.driver === 'player' && !this.crosses(b.car); }
  /** Is the player on his way into him: head on in his lane, or from the side? (Not when he only drives past, either way.) */
  crosses(o) {
    const b = this.his(), cs = (b ? b.vs : o.vx * this.dx + o.vz * this.dz) / Math.max(o.speed, 0.1); if (!b) return Math.abs(cs) < 0.7;   // (too far off to tell the lane)
    if (cs > 0.7) return false; if (cs > -0.7) return true;
    return b.s > 0 && Math.abs(b.lat - this.lat) < (this.car.spec.wid + o.spec.wid) / 2 - 0.1;
  }
  /** The player drives past, the same way or the other. Nobody minds that, unless he is about to scrape along him (the faster he comes, the more air he should leave): then a jerk of the wheel away from him,
   *  as far as there is road, and on at the same speed. Returns the acceleration to use, or null: nothing of the kind. */
  scrape(a, v, dt) {
    const c = this.car, o = this.w.playerCar, b = o && o !== c && !this.chase ? this.his() : null; if (this.mode === 'swerve' && ((this.modeT -= dt) <= 0 || !b)) { this.set('drive'); this.offT = 0; }
    if (!b) return null; const rs = b.vs - v, by = half(c) + half(o), there = b.s * rs < 0 ? Math.max(0, Math.abs(b.s) - by) / Math.max(Math.abs(rs), 0.1) : Math.abs(b.s) < by ? 0 : 9;   // (seconds until they are side by side)
    if (this.mode === 'swerve') { if (there < 0.6) this.modeT = Math.max(this.modeT, 0.3); return Math.min(a, rs > 0 ? 0.2 : -1); }   // (he holds it until he has gone by)
    if (v < 2.5 || o.speed < 6 || Math.abs(rs) < 2 || there > 1.1 - 0.3 * this.P.nerve || (this.mode !== 'drive' && this.mode !== 'aside') || this.crosses(o)) return null;
    const r1 = c.spec.wid / 2, want = (0.3 + 0.55 * clamp((o.speed - 9) / 12, 0, 1)) * (1.2 - 0.4 * this.P.nerve), l = b.lat + b.vl * Math.min(there, 0.4) - this.lat, air = Math.abs(l) - r1 - o.spec.wid / 2; if (air > want) return null;
    const g = this.segs[0], road = g.road, mid = road ? road.offs[g.lane] : 0, away = Math.abs(l) < 0.4 ? 1 : -Math.sign(l), edge = Math.max(0, road ? road.hw - r1 - mid * away + 0.2 : 1);   // (right behind him: over to the kerb)
    for (const k of [1, 0.6]) {
      const off = away * Math.min(away * this.lat + clamp(want - air + 0.5, 0.8, 1.9) * k, edge); if ((off - this.lat) * away < 0.25) continue;
      let free = true; for (let i = 0; i < this.nO && free; i++) { const q = O[i]; if (q !== b && q.gap < 5 + v && q.s + q.hs > -half(c) - 1 && Math.abs(q.lat - off) < r1 + q.hl + 0.15) free = false; }
      if (free) { this.round = null; this.set('swerve', 0.6); this.offT = off; this.offV = 4; return Math.min(a, rs > 0 ? 0.2 : -1); }
    }
    return null;
  }
  /** How far over a car can get while it goes `d` metres on (it cannot step sideways: he who brakes first cannot swerve any more). */
  sideways(d) { return Math.min(d * 0.3, d * d * 0.035); }
  /** Metres of air between him and car `o` in `t` seconds, if he accelerates by `a` and moves `side` metres over. */
  apart(o, t, v, a, side) {
    const c = this.car, D = o.driver; if (D && D !== 'player' && D.soon) D.soon(t, P1); else { const h = o.heading + o.yaw * (D === 'player' ? Math.min(t, 0.4) * 0.5 : Math.min(t, 0.7) * 0.6), k = o.driver ? 1 : Math.max(0, 1 - t); P1.x = o.x + (Math.sin(h) * o.vF + (o.vx - Math.sin(o.heading) * o.vF)) * t * k; P1.z = o.z + (Math.cos(h) * o.vF + (o.vz - Math.cos(o.heading) * o.vF)) * t * k; P1.dx = Math.sin(o.heading + o.yaw * Math.min(t, 0.7)); P1.dz = Math.cos(o.heading + o.yaw * Math.min(t, 0.7)); }
    const T = a < 0 ? Math.min(t, v / -a) : t, d = Math.max(0, v * T + 0.5 * a * T * T); this.at(d, P2); const l = this.lat + clamp(side ? side - this.lat : (this.offT - this.lat) * Math.min(1, t), -this.sideways(d), this.sideways(d)), x = P2.x - P2.dz * l, z = P2.z + P2.dx * l;
    const ha = c.spec.len / 2 - c.spec.wid / 2, hb = o.spec.len / 2 - o.spec.wid / 2; let m = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = (x + P2.dx * ha * i - P1.x - P1.dx * hb * j) ** 2 + (z + P2.dz * ha * i - P1.z - P1.dz * hb * j) ** 2; if (q < m) m = q; }
    return Math.sqrt(m) - c.spec.wid / 2 - o.spec.wid / 2;
  }

  /** What he has heard: shots, a blast, a crash. */
  listen() {
    const c = this.car, w = this.w, P = this.P;
    if (this.pro) return; if (this.fear && w.time > this.fear.until) this.fear = null;
    if (w.eventId <= this.heard) return; const e = w.news(c.x, c.z, this.heard); this.heard = w.eventId; if (!e || e.by === c) return;
    const d = dist(e.x, e.z, c.x, c.z), front = (e.x - c.x) * this.dx + (e.z - c.z) * this.dz > 0;
    if (e.type === 'gunfire' || e.type === 'explosion') {
      const was = this.fear; this.fear = { x: e.x, z: e.z, until: w.time + 7 + Math.random() * 6 }; if (was) return;
      this.replan(); if (P.nerve < 0.3 && d < 25) this.set('shaken', 2 + Math.random() * 3); else { w.note('flees', this); if (front && d > 9) this.turnRound(); }
    } else if (e.type === 'crash' && front) this.slowT = 2.5;
    else if (e.type === 'danger') this.slowT = 1.2;
  }
  /** A siren behind him, or coming: over to the kerb, and stop until it has gone by. */
  makeWay(v) {
    const c = this.car; let near = false; const g = this.segs[0], r = g.road;
    for (const q of this.w.sirens) {
      const dx = q.x - c.x, dz = q.z - c.z, d2 = dx * dx + dz * dz; if (d2 > 60 * 60 || q.speed < 4) continue;
      const along = dx * this.dx + dz * this.dz, side = Math.abs(dz * this.dx - dx * this.dz), vs = q.vx * this.dx + q.vz * this.dz; if (side < 11 && along < 3 && vs > 3 && (vs > v - 2)) { near = true; break; }
    }
    if (near && r && g.b - this.pos > 7 && this.mode !== 'shaken') {
      if (this.mode !== 'aside') this.set('aside'); this.modeT = 1.4; const max = r.hw - c.spec.wid / 2 - 0.25 - r.offs[g.lane]; let to = clamp(max, 0, 4.2);
      for (let i = 0; i < this.nO; i++) { const b = O[i]; if (b.gap < 16 && b.s + b.hs > -c.spec.len / 2 && b.lat > 0.5) to = Math.min(to, Math.max(0, b.lat - b.hl - c.spec.wid / 2 - 0.35)); }
      this.round = null; this.offT = to; this.offV = clamp(v * 0.35, 0.6, 2.2);
    }
  }

  /** Is there something at the head of this queue that will not go away by itself (a wreck, a car without a driver, one that has broken down)? A queue at a junction is only a queue. */
  shut() {
    let d = this; for (let k = 0; k < 12; k++) { const L = d.lead, D = L?.car.driver; if (!L || L.gap > 14) return false; if (d.hold === 'obstacle' && (!D || D === 'player' || L.car.health <= 0 || D.waitT > 0 || D.mode === 'shaken')) return true; if (!D || D === 'player' || (D.hold !== 'lead' && D.hold !== 'obstacle')) return false; d = D; }
    return false;
  }
  /** Nothing moves: whose fault is it, and what can be done? Round it, another way, back; and never the same thing for ever. */
  unblock(dt, v, lead) {
    const L = this.lead; if (v > 1.2) { this.blockedT = this.jamT = Math.max(0, this.blockedT - dt * 3); return; }
    const ob = this.hold === 'obstacle', held = ob || this.hold === 'lead' || this.hold === 'oncoming'; if (!held) { this.jamT = Math.max(0, this.jamT - dt * 2); if (this.hold !== 'no room') this.blockedT = Math.max(0, this.blockedT - dt); return; }
    this.blockedT += dt; if (this.shut()) this.jamT += dt; else this.jamT = Math.max(0, this.jamT - dt * 2);
    // two who stand nose to nose: the younger backs off
    const o = lead?.ai; if (o && this.blockedT > 2.5 && o.lead?.car === this.car && o.car.speed < 0.5 && this.id > o.id && this.reverseT <= 0) { if (this.canBack()) { this.reverseT = 1.4; this.blockedT = 1; this.round = null; this.offT = 0; this.w.note('backs off', this); return; } }
    if (this.jamT > (this.segs[0]?.road && this.net.isBlocked(this.segs[0].road) ? 1.5 : 5 + 4 * this.P.nerve) && this.turnT <= 0) {
      this.turnT = 6; const g = this.segs[0]; let at = 0, base = -this.pos; for (const q of this.segs) { if (L && base + (q.b - q.a) > L.gap + this.car.spec.len / 2) break; base += q.b - q.a; at++; }
      const road = this.segs[Math.min(at, this.segs.length - 1)]; if (road.road) this.net.block(road.road, 45);
      if (at > 0 && g.road && !this.pass?.inside) { this.replan(); this.w.note('another way', this); }   // (it is past the next junction: turn off there)
      else if (!this.turnRound() && L && L.gap < 6 && this.canBack()) this.reverseT = 1.5;
    }
    if (this.blockedT > 22) { this.creepT = 1.5; this.blockedT = 10; }
  }
  /** Is it a heap he stands in, not a queue? He, or somebody close to him that stands too, is at an angle or half out of his lane; or a person stands before him and will not move. */
  heap() {
    const c = this.car, at = (o, dx, dz) => dx * Math.sin(o.heading) + dz * Math.cos(o.heading), g = this.segs[0]; if (this.hold === 'person') return this.stillT > 8 && !!this.blocker && Math.hypot(this.blocker.wx || 0, this.blocker.wz || 0) < 0.3;
    if (!this.lead || this.lead.gap > 5 || (this.hold !== 'lead' && this.hold !== 'obstacle' && this.hold !== 'no room' && this.hold !== 'oncoming' && this.hold !== 'merge' && this.hold !== 'junction')) return false;
    if (this.ring() || Math.abs(this.lat) > 1.6 || (g.road && at(c, this.dx, this.dz) < 0.85)) return true;
    const o = this.lead.car, D = o.driver; if (o.stood < 4 || !D || D === 'player') return this.stillT > 14 && o.stood > 4; if (D.free?.moves) return false;
    return !!D.segs?.length && (Math.abs(D.lat) > 1.6 || (!!D.segs[0].road && at(o, D.dx, D.dz) < 0.85) || (!!g.road && at(o, this.dx, this.dz) < 0.7 && !D.segs[0].turn));
  }
  /** Does he wait for somebody who waits, perhaps through others, for him? Then nobody ever goes. */
  ring() { let D = this; for (let k = 0; k < 8; k++) { D = D.blocker?.driver; if (!D || D === 'player' || D.car.stood < 4) return false; if (D === this) return true; } return false; }
  /** Round in the road, onto the other side of it, if nobody is coming. */
  turnRound() {
    const g = this.segs[0], r = g.road, c = this.car; if (!r || r.w < 12 || c.spec.len > 7 || r.st.bridge || (r.twin.wrong && this.law) || this.pos < 6 || g.b - this.pos < 12) return false;
    for (let i = 0; i < this.nO; i++) { const b = O[i]; if (b.lat < -1 && Math.abs(b.s) < 7 + Math.abs(b.vs) * 3 && (b.s > 0 ? b.vs < 1 : true) && b.lat > -9) return false; if (b.s < 0 && b.s > -9 - b.vs * 2.2 && Math.abs(b.lat) < 2 && b.vs > 2) return false; }
    const t = r.twin, lane = t.lanes.length - 1, B = t.lanes[lane]; lineNear(B, c.x, c.z, P1); const s = Math.min(B.len - 4, P1.s + 1.5); lineAt(B, s, P2); const x = P2.x, z = P2.z, ex = P2.dx, ez = P2.dz, fx = Math.sin(c.heading), fz = Math.cos(c.heading), h = Math.max(6, dist(x, z, c.x, c.z)), pts = [];
    for (let i = 0; i <= 10; i++) { const u = i / 10, q = 1 - u, c0 = q * q * q, c1 = 3 * q * q * u, c2 = 3 * q * u * u, c3 = u * u * u; pts.push([c.x * c0 + (c.x + fx * h) * c1 + (x - ex * h) * c2 + x * c3, c.z * c0 + (c.z + fz * h) * c1 + (z - ez * h) * c2 + z * c3]); }
    this.w.traffic.leave(this); const line = makeLine(pts); this.segs = [{ line, road: null, lane: 0, turn: { kind: 'back', b: t, j: null, line }, a: 0, b: line.len }, { line: B, road: t, lane, turn: null, a: s, b: B.len }];
    this.plan.length = 0; this.pos = 0; this.i = 0; this.off = this.offT = 0; this.round = null; this.blockedT = this.jamT = 0; this.w.note('turns round', this); return true;
  }
  /** Backwards, slowly, looking over his shoulder all the time. False once he has done. */
  back(dt, steer, top = 2.4) {
    const c = this.car; if ((this.lookT = (this.lookT ?? 0) - dt) <= 0) { this.lookT = 0.12; this.clearBack = this.canBack(); } this.reverseT -= dt;
    if (this.reverseT <= 0 || (!this.clearBack && c.vF < 0.1)) this.reverseT = Math.min(this.reverseT, 0);
    if (this.reverseT <= 0) { this.drive(0, 1, 0, dt); if (c.vF > -0.5) return false; this.reverseT = 0.01; return true; }
    c.signal = this.pro ? 0 : 2; c.setControls(c.vF < -top - 0.3 ? 0.3 : 0, c.vF > 0.4 ? 1 : c.vF < -top ? 0 : 0.45, steer, false, dt, false); return true;
  }
  /** Is there room behind him? */
  canBack() {
    const c = this.car, fx = Math.sin(c.heading), fz = Math.cos(c.heading), hf = c.spec.len / 2;
    for (const o of this.w.carsNear(c.x, c.z, 14, NB)) { if (o === c) continue; const s = -((o.x - c.x) * fx + (o.z - c.z) * fz), l = Math.abs((o.z - c.z) * fx - (o.x - c.x) * fz); if (s > 0 && s < hf + o.spec.len / 2 + 2.6 + Math.max(0, o.vx * fx + o.vz * fz) * 1.6 && l < c.spec.wid / 2 + o.spec.wid / 2 + 0.3) return false; }
    for (const p of this.w.pedsNear(c.x, c.z, 8, NP)) { const s = -((p.x - c.x) * fx + (p.z - c.z) * fz), l = Math.abs((p.z - c.z) * fx - (p.x - c.x) * fz); if (s > 0 && s < hf + 3 && l < 1.6) return false; }
    return raycast(this.w.g.grid, c.x, 0.9, c.z, c.x - fx * (hf + 2.2), 0.9, c.z - fz * (hf + 2.2)) > 0.98;
  }
  indicate() {
    const c = this.car; let s = 0; if (this.mode === 'shaken' || this.jamT > 4) s = 2; else if (this.mode === 'aside') s = 1; else if (this.round?.on) s = Math.sign(this.round.lat); else if (Math.abs(this.off) > 1) s = -Math.sign(this.off);
    else { let d = -this.pos; for (const g of this.segs) { if (g.turn) { if (d < 32 && g.turn.kind !== 'straight') s = g.turn.kind === 'right' ? 1 : -1; break; } d += g.b - g.a; if (d > 32) break; } }
    c.signal = s;
  }

  // ---------------------------------------------------------------- doing
  update(dt) {
    const c = this.car; this.turnT -= dt; this.ignoreT -= dt; this.creepT -= dt; this.freeT -= dt; this.stillT = c.speed < 0.4 ? this.stillT + dt : 0;
    if (c.health <= 0 || c.overturned) { this.w.traffic.leave(this); c.signal = 0; this.drive(0, 1, 0, dt); return; }
    if (this.waitT > 0) { this.waitT -= dt; if (this.pass) this.w.traffic.leave(this); if (this.waitT <= 0) this.resync(); c.signal = this.pro ? 0 : 2; this.drive(0, 1, 0, dt); return; }
    if (!this.segs.length) { this.resync(); if (!this.segs.length) { this.drive(0, 1, 0, dt); return; } }
    if (c.impact > 2.5 && c.impactKind) this.struck(c.impact, c.impactWith);
    if (this.chase) { this.free = null; return this.hunt(dt); }
    this.locate(); if (this.mode === 'shaken' && (this.modeT -= dt) <= 0) this.set('drive'); if (this.mode === 'aside' && (this.modeT -= dt) <= 0) { this.set('drive'); this.offT = 0; }
    if (this.free) { if (!this.free.update(dt)) { this.free = null; this.freeT = 4; this.stillT = this.blockedT = 0; this.resync(); this.thinkT = 0; } return; }
    if (this.freeT <= 0 && this.mode !== 'shaken' && ((this.stillT > 1 && Math.abs(this.lat - this.off) > 2.2) || (this.stillT > 5 + (this.id % 5) * 0.7 && this.reverseT <= 0 && this.heap()))) { this.resync(); this.free = new Untangle(this); this.w.note('works free', this); return; }
    if (this.reverseT > 0) { const h = angleWrap(Math.atan2(this.dx, this.dz) - c.heading); if (!this.back(dt, clamp(-h * 1.6, -1, 1))) { this.resync(); this.thinkT = 0; } return; }
    if ((this.thinkT -= dt) <= 0) { const p = this.urgent ? 0.07 : this.w.pace(c.x, c.z); this.think(Math.max(p, dt)); this.thinkT = Math.max(this.thinkT + p, 0); }
    if (Math.abs(this.lat) > 7 + Math.abs(this.off) || (c.vF > 1 && this.dx * Math.sin(c.heading) + this.dz * Math.cos(c.heading) < -0.3 && !this.segs[0].turn)) { this.resync(); }   // (off his way altogether)
    if (this.mode === 'evade') this.off = this.offT; const d = this.offT - this.off, step = this.offV * dt * Math.min(1, (Math.abs(this.lat - this.off) < 0.9 || (this.offT - this.off) * (this.lat - this.off) > 0 ? 0.15 : 0) + Math.abs(c.vF) / 2.5);   // (not away from where he really is while he stands)
    this.off += Math.abs(d) < step ? d : Math.sign(d) * step;
    this.steer(dt); this.stuck(dt);
  }
  /** The pedals for the acceleration `a`, and the wheel for the line. */
  steer(dt) {
    const c = this.car, v = c.vF;
    const look = clamp(2.6 + Math.abs(v) * (this.mode === 'evade' || this.mode === 'swerve' ? 0.3 : 0.52), 3.4, 13) + (this.mode === 'evade' ? 0 : Math.min(4, Math.abs(this.lat - this.off) * 0.8)); this.at(look, P0);
    const tx = P0.x - P0.dz * this.off, tz = P0.z + P0.dx * this.off; this.drive(...this.effort(dt), this.wheel(tx, tz), dt);
  }
  /** The pedals for `acc`; uphill it takes more gas than he thought. */
  effort(dt) { const v = this.car.vF; if (this.car.shiftT > 0) { this.lastV = v; return this.pedals(this.acc); }   // (the clutch is down: more gas would not help)
    this.push = this.acc > 0.1 && v < 4 ? clamp((this.push || 0) + (this.acc - (v - (this.lastV ?? v)) / dt) * dt * 1.5, 0, 4) : 0; this.lastV = v; return this.pedals(this.acc); }
  /** Forwards, or standing. (In reverse gear the pedals change places, car.js: the brake would drive him backwards. He stops first, then takes first gear.) */
  drive(throttle, brake, steer, dt) {
    const c = this.car; if (c.gear === -1) { if (c.vF < -0.6) { c.setControls(1, 0, steer, false, dt, true); return; } c.gear = 1; }
    c.setControls(throttle, brake, steer, false, dt, true);
  }
  /** What the car does with the gas all the way down, and with the foot off it (m/s², both positive), in the gear it is in (gearbox.js). */
  engine() {
    const c = this.car, s = c.spec, B = c.box, k = B.box, G = B.ratio(Math.max(1, c.gear)) * B.final, w = this.eng ||= { pull: 0, drag: 0 };
    const wheel = (Math.abs(c.vF) / s.wheelR) * G * (30 / Math.PI), fluid = k.kind === 'manual' ? 1 : (1 + (k.tr - 1) * clamp(1 - wheel / Math.max(c.rpm, 1) / 0.88, 0, 1)) * k.eff, heavy = s.mass * (wheel > s.idle ? 1 + (k.spin * G * G) / (s.mass * s.wheelR * s.wheelR) : 1);
    w.pull = clamp((s.torque * (s.power ?? 1) * 0.85 * fluid * G) / s.wheelR / heavy, 0.5, DRIVE.traction); w.drag = (DRIVE.engineBrake * (k.kind === 'manual' ? 1 : 0.7) * s.torque * Math.min(1, c.rpm / s.redline) * G) / s.wheelR / heavy; return w;
  }
  pedals(a) {
    const c = this.car, s = c.spec, v = c.vF; if (a <= 0.02 && v < 0.35) return [0, 1];
    const drag = DRIVE.rolling + ((s.cda * 0.6) / s.mass) * v * v, { pull, drag: lift } = this.engine();
    if (a > -0.12) return [clamp((a + drag + 0.1 + (this.push || 0)) / pull, 0, 1), 0];
    return a > -(drag + lift) ? [0, 0] : [0, clamp((-a - drag - lift) / s.brake, 0.02, 1)];   // (off the gas first; the brake for what is left)
  }
  /** Pure pursuit: the wheel that takes him along the arc through (x, z). Each machine by its own lock: a bike leans, a tank turns on its tracks. */
  wheel(x, z) {
    const c = this.car, s = c.spec, dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz) || 1, fx = Math.sin(c.heading), fz = Math.cos(c.heading), ang = Math.atan2(dz * fx - dx * fz, dx * fx + dz * fz), sp = Math.abs(c.vF);
    if (s.tracked) return clamp(-ang * 1.8, -1, 1);
    const sf = Math.min(1, sp / DRIVE.steerSpeedRef), lo = s.steerLow ?? DRIVE.maxSteerLow, hi = s.steerHigh ?? DRIVE.maxSteerHigh, lock = (lo + (hi - lo) * sf) * c.steerMul * (1 - 0.3 * c.tyreK.f); let w = Math.atan2(2 * s.wheelbase * Math.sin(ang), d) / lock;
    if (s.bike) { const lean = (9.81 * Math.tan(0.72 - 0.2 * sf)) / Math.max(sp, 2.5) * c.steerMul, y = (2 * sp * Math.sin(ang)) / d / lean; if (Math.abs(y) > Math.abs(w)) w = y; }
    return clamp(-w, -1, 1);
  }
  /** Two patrol cars after the same man: whoever has the other in front of him, or came later, gives way. The speed that keeps them apart. */
  mates(v) {
    const c = this.car, fx = Math.sin(c.heading), fz = Math.cos(c.heading); let top = 99;
    for (const o of NB) {
      const D = o.driver; if (o === c || o === this.chase.car || !D) continue; const px = o.x - c.x, pz = o.z - c.z, ux = o.vx - c.vx, uz = o.vz - c.vz, u2 = ux * ux + uz * uz; if (u2 < 1) continue;
      const t = -(px * ux + pz * uz) / u2; if (t <= 0 || t > 1.8 || Math.hypot(px + ux * t, pz + uz * t) > (c.spec.wid + o.spec.wid) / 2 + 1.1) continue;
      const front = px * fx + pz * fz; if (front < 0 || (D.chase && o.vx * fx + o.vz * fz < v * 0.5 && D.id > this.id && front < 4)) continue; top = Math.min(top, Math.max(0, o.vx * fx + o.vz * fz) + Math.max(0, front - half(c) - half(o) - 1.5) * 0.8);
    }
    return top;
  }
  stuck(dt) {
    const c = this.car; if (this.acc > 0.4 && Math.abs(c.vF) < 0.35 && !(this.lead && this.lead.gap < 6)) this.stuckT += dt; else { this.stuckT = Math.max(0, this.stuckT - dt); if (c.vF > 3) this.stuckN = Math.max(0, this.stuckN - dt * 0.05); }
    if (this.stuckT < 2) return; this.stuckT = 0; this.stuckN++; this.w.note('stuck', this);
    if (this.canBack()) this.reverseT = 1.1 + Math.min(1.4, this.stuckN * 0.35); else this.creepT = 1; if (this.stuckN > 3) { this.stuckN = 0; if (this.segs[0].road) this.net.block(this.segs[0].road, 30); this.turnRound(); }
  }
  /** Somebody has run into him, or he into something. */
  struck(force, by) {
    if (this.w.time - (this.hitT ?? -9) < 1.5) return; this.hitT = this.w.time; if (this.pro && (this.urgent || this.chase)) return;
    if (by?.driver === 'player' && this.P.nerve > 0.8 && force < 6) return;   // (one of those: he drives on as if nothing had happened)
    this.round = null; this.set('shaken', clamp(1.5 + force * 0.35 + (1 - this.P.nerve) * 2.5, 2, 8));
  }

  // ---------------------------------------------------------------- the police, near and in view: straight at his place
  /** A dozen headings are weighed: towards the place, clear of walls, of the others' paths and of people. */
  hunt(dt) {
    const c = this.car, w = this.w, T = this.chase, v = c.vF, hf = c.spec.len / 2; if (this.mode !== 'chase') { this.set('chase'); w.traffic.leave(this); this.segs.length = 0; this.dx = Math.sin(c.heading); this.dz = Math.cos(c.heading); this.huntH = 0; } this.segs.length = 0; this.dx = Math.sin(c.heading); this.dz = Math.cos(c.heading); this.P = this.hurryP ||= { ...this.calmP, ...SIREN };
    if (this.reverseT > 0) { this.back(dt, clamp((this.huntH || 0.4) * 1.5, -1, 1), 4.5); return; }
    const dx = T.x - c.x, dz = T.z - c.z, d = Math.hypot(dx, dz) || 1, gap = d - T.standoff - 2; let top = this.cruise; if (gap < 14) top = Math.min(top, Math.max(0, gap) * 0.9 + T.speed * clamp(gap / 6, 0, 1));
    if ((this.thinkT -= dt) <= 0) {
      this.thinkT = 0.09; const want = angleWrap(Math.atan2(dx, dz) - c.heading), reach = clamp(8 + Math.abs(v) * 1.1, 9, 32); let best = 0, bv = -Infinity, clear = reach, ahead = reach; const cx = Math.sin(c.heading), cz = Math.cos(c.heading), hw = c.spec.wid / 2 + 0.15;
      w.carsNear(c.x, c.z, reach + 10, NB); w.pedsNear(c.x, c.z, 24, NP);
      for (let i = -6; i <= 6; i++) {
        const t = i * 0.16 + (i === 0 ? clamp(want, -0.15, 0.15) : 0), h = c.heading + t, sx = Math.sin(h), sz = Math.cos(h); const far = Math.min(reach, d + 4) + hf; let free = far; for (const e of [-1, 1]) { const x = c.x - cz * hw * e, z = c.z + cx * hw * e; free = Math.min(free, far * raycast(w.g.grid, x, 0.9, z, x + sx * far, 0.9, z + sz * far)); } free = Math.max(0, free - hf); const wall = free; if (!i) ahead = wall;   // (from both his front wings: a car is not a line)
        for (const o of NB) { if (o === c || o === T.car) continue; const tt = clamp(dist(o.x, o.z, c.x, c.z) / Math.max(8, Math.abs(v)), 0, 1.4), ox = o.x + o.vx * tt - c.x, oz = o.z + o.vz * tt - c.z, s = ox * sx + oz * sz, l = Math.abs(oz * sx - ox * sz); if (s > 0 && s < free + o.spec.len / 2 && l < c.spec.r + o.spec.r + 0.7) free = Math.min(free, Math.max(0, s - o.spec.len / 2 - hf)); }
        for (const p of NP) { if (p === w.playerOnFoot) continue; const ox = p.x + (p.wx || 0) * 0.6 - c.x, oz = p.z + (p.wz || 0) * 0.6 - c.z, s = ox * sx + oz * sz, l = Math.abs(oz * sx - ox * sz); if (s > 0 && s < free && l < c.spec.r + 0.9) { const f = Math.max(0, s - hf - 0.5); free = Math.min(free, f); if (!i) ahead = Math.min(ahead, f - 1.5); } }
        const u = Math.cos(want - t) * 1.4 + (free / reach) * 1.5 - Math.abs(t - (this.huntH || 0)) * 0.25 - (wall < 2 ? 2 : 0); if (u > bv) { bv = u; best = t; clear = free; }
      }
      this.huntH = best; this.clear = clear; this.huntV = Math.min(Math.sqrt(2 * 5.5 * Math.max(0, clear - 1.5)), Math.abs(best) > 0.5 ? 9 : 99, Math.sqrt(2 * 5 * Math.max(0, ahead - 1)) + (Math.abs(best) > 0.1 ? 3 : 0.5));
      this.huntV = Math.min(this.huntV, this.mates(v));
    }
    const vt = Math.min(top, this.huntV ?? top), h = c.heading + this.huntH, a = clamp((vt - v) * 1.6, -HARD, 6); this.acc = a; c.signal = 0; this.drive(...this.pedals(vt < 0.3 && v < 1 ? -3 : a), this.wheel(c.x + Math.sin(h) * 7, c.z + Math.cos(h) * 7), dt);
    if (vt > 2 && Math.abs(v) < 0.6 || (gap > 6 && Math.abs(v) < 0.4)) { this.stuckT += dt; if (this.stuckT > 1.6) { this.stuckT = 0; if (this.canBack()) this.reverseT = 1.2; } } else this.stuckT = 0;
  }
}
