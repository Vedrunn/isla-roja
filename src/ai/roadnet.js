// The streets as a driver knows them, made once from the street graph (nmworld.js makeGraph) and the road markings (nmroads.js approaches, roadsigns.js).
//
// The graph's nodes are the points of the traced lines: nine in ten of them are only a bend in a street, a few metres from the next. A driver needs the street:
//   road      one direction of a street from one junction to the next: its lanes as smooth lines, the speed limit, the stop line, the zebra crossings, who gives way
//   junction  where three or more ways meet (junctions a few metres apart, as a crossroads is often traced, are one), or a dead end
//   turn      the curve from a lane of one road into a lane of another, and which other turns it crosses
// Everything here is fixed but the list of blocked roads. Lines are polylines about 2.5 m apart: { n, x, z, s (metres along), k (curvature, 1/m), len }.
import { clamp } from '../util.js';

const STEP = 2.5;
const CLUSTER = 18;          // junctions joined by a street shorter than this are one junction (m)
const STUB = 14;             // a dead end shorter than this is a scrap of the trace, no street
const CELL = 20;
export const GIVE = { null: 0, yield: 1, stop: 2 };
const NEED = 2.55;           // two cars' middles nearer than this touch, or nearly (m)

// ---------------------------------------------------------------- lines
export function makeLine(pts) {
  const n = pts.length, x = new Float32Array(n), z = new Float32Array(n), s = new Float32Array(n), k = new Float32Array(n);
  for (let i = 0; i < n; i++) { x[i] = pts[i][0]; z[i] = pts[i][1]; if (i) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); }
  for (let i = 1; i < n - 1; i++) {
    const ax = x[i] - x[i - 1], az = z[i] - z[i - 1], bx = x[i + 1] - x[i], bz = z[i + 1] - z[i], la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    k[i] = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) / ((la + lb) / 2);
  }
  return { n, x, z, s, k, len: s[n - 1] };
}
/** The point `s` metres along a line, and the way it runs there, into `o` { x, z, dx, dz, i }. Before its start and past its end it goes straight on. */
export function lineAt(L, s, o, i = 0) {
  const S = L.s, n = L.n; if (i > n - 2 || S[i] > s) i = 0;
  while (i < n - 2 && S[i + 1] < s) i++;
  const l = S[i + 1] - S[i] || 1, t = (s - S[i]) / l, ex = L.x[i + 1] - L.x[i], ez = L.z[i + 1] - L.z[i];
  o.x = L.x[i] + ex * t; o.z = L.z[i] + ez * t; o.dx = ex / l; o.dz = ez / l; o.i = i; return o;
}
/** Where (x, z) lies along a line: { s, lat (metres to its right), d2 (squared distance), i }, looking only at the points i0..i1. */
export function lineNear(L, x, z, o, i0 = 0, i1 = L.n - 2) {
  let best = Infinity; const X = L.x, Z = L.z;
  for (let i = Math.max(0, i0), e = Math.min(L.n - 2, i1); i <= e; i++) {
    const ex = X[i + 1] - X[i], ez = Z[i + 1] - Z[i], l2 = ex * ex + ez * ez || 1, px = x - X[i], pz = z - Z[i], t0 = (px * ex + pz * ez) / l2, t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0, qx = px - ex * t, qz = pz - ez * t, d2 = qx * qx + qz * qz;
    if (d2 < best) { const l = Math.sqrt(l2); best = d2; o.i = i; o.over = t0; o.s = L.s[i] + l * t; o.lat = (pz * ex - px * ez) / l; o.dx = ex / l; o.dz = ez / l; }
  }
  o.d2 = best; return o;
}
const resample = (pts, step) => {
  const out = [pts[0]]; let total = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const m = Math.max(2, Math.round(total / step)), d = total / m; let i = 1, at = 0, next = d;
  while (i < pts.length && out.length < m) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (at + l >= next) { const t = (next - at) / (l || 1); out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]); next += d; } else { at += l; i++; }
  }
  out.push(pts[pts.length - 1]); return out;
};
const smooth = (pts, passes) => { let Q = pts; for (let p = 0; p < passes && Q.length > 2; p++) Q = Q.map((q, i) => (i && i < Q.length - 1 ? [(Q[i - 1][0] + 2 * q[0] + Q[i + 1][0]) / 4, (Q[i - 1][1] + 2 * q[1] + Q[i + 1][1]) / 4] : q)); return Q; };
/** A line `off` metres to the right of another. */
const beside = (pts, off) => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [p[0] - (dz / l) * off, p[1] + (dx / l) * off]; });
const cut = (pts, a, b) => { const L = makeLine(pts), o = {}, m = Math.max(1, Math.round((b - a) / STEP)); return Array.from({ length: m + 1 }, (_, i) => { lineAt(L, a + ((b - a) * i) / m, o); return [o.x, o.z]; }); };

/** Where the lanes of one direction run, metres right of the middle: a street has one, an avenue two abreast. */
const laneOffsets = (w) => (w >= 23 ? [3.2, 7.2] : w >= 17 ? [2.6, 6.4] : [w < 10 ? w / 4 : w * 0.2]);

// ---------------------------------------------------------------- the network
export class RoadNet {
  constructor(graph, signs = []) {
    this.graph = graph; this.roads = []; this.junctions = []; this.crossings = []; this.blocked = new Map(); this.version = 0; this.fields = new Map(); this.time = 0;
    this.trace(graph); this.index(); this.rules(graph.approaches || [], signs); this.oneWays(graph);
  }

  // ---- the roads and the junctions
  trace(graph) {
    const N = graph.nodes, knot = N.map((n) => n.adj.length !== 2), chains = [], seen = new Set(), key = (a, b) => (a < b ? a * 1e5 + b : b * 1e5 + a);
    const walk = (a, b) => {
      const ids = [a, b]; seen.add(key(a, b)); let len = Math.hypot(N[a].x - N[b].x, N[a].z - N[b].z);
      while (!knot[b]) { const e = N[b].adj.find((q) => q.to !== a) || null; if (!e || seen.has(key(b, e.to))) break; a = b; b = e.to; seen.add(key(a, b)); ids.push(b); len += e.len; }
      knot[b] = true; chains.push({ ids, len, a: ids[0], b });
    };
    for (const n of N) if (knot[n.id]) for (const e of n.adj) if (!seen.has(key(n.id, e.to))) walk(n.id, e.to);
    for (const n of N) for (const e of n.adj) if (!seen.has(key(n.id, e.to))) { knot[n.id] = true; walk(n.id, e.to); }   // (a ring with no junction on it)
    // scraps go; junctions a few metres apart are one
    const up = new Map(), root = (i) => { while (up.has(i)) i = up.get(i); return i; }, live = chains.filter((c) => !((N[c.a].adj.length === 1 || N[c.b].adj.length === 1) && c.len < STUB));
    for (const c of live) if (N[c.a].adj.length > 2 && N[c.b].adj.length > 2 && c.len < CLUSTER) { const a = root(c.a), b = root(c.b); if (a !== b) up.set(a, b); }
    const J = new Map(), junction = (id) => { const r = root(id); let j = J.get(r); if (!j) { J.set(r, (j = { i: this.junctions.length, nodes: new Set(), x: 0, z: 0, r: 0, out: [], in: [], users: [], turns: new Map(), cross: new Map() })); this.junctions.push(j); } j.nodes.add(id); return j; };
    const kept = live.map((c) => ({ c, a: junction(c.a), b: junction(c.b) })).filter((k) => !(k.a === k.b && k.c.len < 40));
    for (const j of this.junctions) { for (const id of j.nodes) { j.x += N[id].x / j.nodes.size; j.z += N[id].z / j.nodes.size; } }
    const arms = new Map();   // junction -> [{ k, end, pts (going out), hw }]
    for (const k of kept) {
      const { ids } = k.c; let m = 0; for (let i = 1; i < ids.length; i++) m += graph.width(ids[i - 1], ids[i]) * Math.hypot(N[ids[i]].x - N[ids[i - 1]].x, N[ids[i]].z - N[ids[i - 1]].z);
      k.w = m / (k.c.len || 1); k.w = k.w > 21 ? 24 : k.w > 16 ? 19 : k.w; k.st = graph.street(ids[ids.length >> 1], ids[(ids.length >> 1) - 1]) || {};
      const raw = ids.map((i) => [N[i].x, N[i].z]); k.pts = smooth(resample(raw, STEP), 8);
      for (const [j, end] of [[k.a, 0], [k.b, 1]]) (arms.get(j) || arms.set(j, []).get(j)).push({ k, end, pts: end ? [...k.pts].reverse() : k.pts, hw: k.w / 2 });
    }
    // how far out from the junction each road begins: where its whole width is clear of the others
    const o = {};
    for (const [, list] of arms) for (const A of list) {
      const L = makeLine(A.pts), others = list.filter((B) => B !== A).map((B) => ({ hw: B.hw, L: makeLine(B.pts.slice(0, 18)) })), most = Math.min(26, L.len * 0.42), p = {};
      let t = others.length > 1 ? 4 : 1.5;
      if (others.length > 1) for (; t < most; t += 0.5) {
        lineAt(L, t, o); let clear = true;
        for (const lat of [-A.hw, 0, A.hw]) for (const B of others) if (lineNear(B.L, o.x - o.dz * lat, o.z + o.dx * lat, p).d2 < (B.hw + 0.4) ** 2) { clear = false; break; }
        if (clear) break;
      }
      A.k[A.end ? 'trimB' : 'trimA'] = Math.min(t, most);
    }
    for (const k of kept) {
      const len = makeLine(k.pts).len, mid = cut(k.pts, k.trimA, Math.max(k.trimA + 1, len - k.trimB));
      const make = (pts, from, to) => {
        const lanes = laneOffsets(k.w).map((off) => makeLine(beside(pts, off))), mid = makeLine(pts);
        const r = { i: this.roads.length, from, to, mid, len: mid.len, lanes, offs: laneOffsets(k.w), w: k.w, hw: k.w / 2, limit: k.w >= 17 ? 13.9 : 11.1, limits: [], give: 0, stopS: null, zebras: [], cross: [], dashed: k.w < 17, wrong: false, name: k.st.name || '', st: k.st, twin: null, seenT: -1e3 };
        this.roads.push(r); from.out.push(r); to.in.push(r); return r;
      };
      const f = make(mid, k.a, k.b), g = make([...mid].reverse(), k.b, k.a); f.twin = g; g.twin = f; f.ids = k.c.ids;
    }
    for (const j of this.junctions) { j.dead = j.out.length < 2; for (const r of j.out) j.r = Math.max(j.r, Math.hypot(r.mid.x[0] - j.x, r.mid.z[0] - j.z)); }
    this.junctions = this.junctions.filter((j) => j.out.length); this.junctions.forEach((j, i) => { j.i = i; });
  }

  index() {
    this.cells = new Map();
    for (const r of this.roads) if (r.i < r.twin.i) for (let i = 0; i < r.mid.n - 1; i++) {
      const k = Math.floor((r.mid.x[i] + r.mid.x[i + 1]) / 2 / CELL) * 65536 + Math.floor((r.mid.z[i] + r.mid.z[i + 1]) / 2 / CELL); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = []));
      const q = c[c.length - 1]; if (q && q.r === r && q.i1 === i - 1) q.i1 = i; else c.push({ r, i0: i, i1: i });
    }
  }
  /** The road nearest (x, z), in the direction that suits `heading` (null: either): { road, s, lat }, or null with none within `reach` metres. A road running another way counts as further off. */
  near(x, z, heading = null, reach = 30) {
    const g = Math.ceil(reach / CELL), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), fx = heading === null ? 0 : Math.sin(heading), fz = heading === null ? 0 : Math.cos(heading), o = {};
    let best = null, bd = reach * reach;
    for (let a = -g; a <= g; a++) for (let b = -g; b <= g; b++) for (const c of this.cells.get((cx + a) * 65536 + cz + b) || []) {
      lineNear(c.r.mid, x, z, o, c.i0, c.i1); const along = o.dx * fx + o.dz * fz, d = o.d2 + (heading === null ? 0 : (1 - Math.abs(along)) * 90);
      if (d < bd) { bd = d; best = along < 0 ? { road: c.r.twin, s: c.r.len - o.s, lat: -o.lat } : { road: c.r, s: o.s, lat: o.lat }; }
    }
    return best;
  }
  /** Is (x, z) on a carriageway? */
  onRoad(x, z, spare = 0) { const n = this.near(x, z, null, 16); return !!n && Math.abs(n.lat) < n.road.hw + spare; }

  // ---- the rules of the road
  rules(approaches, signs) {
    const o = {};
    for (const a of approaches) {
      const n = this.near(a.x, a.z, Math.atan2(a.dx, a.dz), 9); if (!n || Math.abs(n.lat) > 4) continue;
      const r = n.road; lineNear(r.mid, a.x, a.z, o); if (o.dx * a.dx + o.dz * a.dz < 0.75) continue;
      if (r.len - o.s < 34 && !r.to.dead) { r.stopS = Math.min(o.s, r.len - 0.3); r.give = GIVE[a.give]; }
      if (a.zebra) { lineNear(r.mid, a.zebra[0], a.zebra[1], o); if (!r.zebras.some((z) => Math.abs(z.s - o.s) < 6)) this.crossing(r, o.s, true); }
    }
    // where the streets meet and nothing is painted, people still cross at the corner
    for (const r of this.roads) if (!r.to.dead && r.len > 14 && !r.cross.some((c) => r.len - c.at(r) < 16)) this.crossing(r, r.len - 1.6, false);
    for (const s of signs) {
      const m = /^speed(\d+)$/.exec(s.kind); if (!m) continue;
      const n = this.near(s.x, s.z, s.ry + Math.PI, 14); if (n) n.road.limits.push({ s: n.s, v: m[1] / 3.6 });
    }
    for (const r of this.roads) { r.limits.sort((a, b) => a.s - b.s); if (r.limits.length) r.limit = r.limits[0].v; }
    for (const r of this.roads) if (!r.limits.length && r.twin.limits.length) r.limit = r.twin.limit;
  }
  /** A place to cross: from one kerb to the other of road `r`, `s` metres along it. Both directions of the road know it. */
  crossing(r, s, zebra) {
    const p = lineAt(r.mid, s, {}), reach = r.hw + 1.75, t = r.twin, c = { i: this.crossings.length, road: r, s, zebra, x: p.x, z: p.z, nx: -p.dz, nz: p.dx, hw: r.hw, reach, len: 2 * reach, a: [p.x - -p.dz * reach, p.z - p.dx * reach], b: [p.x + -p.dz * reach, p.z + p.dx * reach], waiting: new Set(), at: (q) => (q === r ? s : t.len - s) };
    this.crossings.push(c); for (const q of [r, t]) { q.cross.push(c); if (zebra) q.zebras.push({ s: c.at(q), c }); q.cross.sort((a, b) => a.at(q) - b.at(q)); q.zebras.sort((a, b) => a.s - b.s); }
    return c;
  }
  /** The old town's one-way streets, as their signs say, one after another: each only if everybody can still get everywhere (else its sign is a dead letter). */
  oneWays(graph) {
    const N = graph.nodes, lines = new Map();
    for (const r of this.roads) {
      if (!r.ids) continue; const l = r.st.line; if (!l?.oneWay) continue;
      const at = (id) => { let b = 0, d = Infinity; l.raw.forEach((p, i) => { const q = (p[0] - N[id].x) ** 2 + (p[1] - N[id].z) ** 2; if (q < d) { d = q; b = i; } }); return b; };
      const along = Math.sign(at(r.ids[r.ids.length - 1]) - at(r.ids[0])) * l.oneWay; if (along) (lines.get(l) || lines.set(l, []).get(l)).push(along > 0 ? r.twin : r);
    }
    const hub = this.roads.reduce((a, b) => (b.to.out.length + b.from.out.length > a.to.out.length + a.from.out.length ? b : a), this.roads[0]);
    const reach = (dir) => { const seen = new Set([hub]), q = [hub]; while (q.length) { const r = q.pop(), j = dir > 0 ? r.to : r.from; for (const n of dir > 0 ? j.out : j.in) if (!n.wrong && !seen.has(n) && (n !== r.twin || j.dead)) { seen.add(n); q.push(n); } } return seen; };
    const all = [reach(1).size, reach(-1).size]; let shut = 0;
    for (const list of lines.values()) {
      if (list.includes(hub)) continue;
      for (const r of list) r.wrong = true; shut += list.length;
      if (reach(1).size < all[0] - shut || reach(-1).size < all[1] - shut) { for (const r of list) r.wrong = false; shut -= list.length; }
    }
  }
  limitAt(r, s) { let v = r.limit; for (const l of r.limits) { if (l.s > s + 4) break; v = l.v; } return v; }

  // ---- turns
  /** The curve from lane `li` of road `a` into lane `lo` of road `b`: { line, kind 'left' | 'right' | 'straight' | 'back', a, b, li, lo }. */
  turn(a, li, b, lo) {
    const j = a.to, key = `${a.i}:${li}:${b.i}:${lo}`; let t = j.turns.get(key); if (t) return t;
    const A = a.lanes[li], B = b.lanes[lo], p = lineAt(A, A.len, {}), q = lineAt(B, 0, {}), dist = Math.hypot(q.x - p.x, q.z - p.z);
    const cos = p.dx * q.dx + p.dz * q.dz, sin = p.dx * q.dz - p.dz * q.dx, kind = b === a.twin || cos < -0.9 ? 'back' : cos > 0.82 ? 'straight' : sin > 0 ? 'right' : 'left';
    const h = kind === 'back' ? Math.max(5, dist * 0.9) : dist * (cos > 0.82 ? 0.34 : 0.39), n = Math.max(4, Math.round((dist * (kind === 'back' ? 2.2 : 1.15)) / 1.4)), pts = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, v = 1 - u, c0 = v * v * v, c1 = 3 * v * v * u, c2 = 3 * v * u * u, c3 = u * u * u;
      pts.push([p.x * c0 + (p.x + p.dx * h) * c1 + (q.x - q.dx * h) * c2 + q.x * c3, p.z * c0 + (p.z + p.dz * h) * c1 + (q.z - q.dz * h) * c2 + q.z * c3]);
    }
    t = { i: j.turns.size, key, line: makeLine(pts), kind, a, b, li, lo, j }; j.turns.set(key, t); return t;
  }
  /** Where turn `t` meets turn `u` of the same junction: { a0, a1 (metres along t), b0, b1 (along u) }, or null if they keep clear of each other. */
  meets(t, u) {
    if (t.a === u.a) return null;                                     // (out of the same road: one follows the other)
    const j = t.j, key = `${t.key}|${u.key}`; let m = j.cross.get(key); if (m !== undefined) return m;
    m = null; const A = t.line, B = u.line, o = {}, p = {};
    for (let s = 0; s <= A.len; s += 0.7) { lineAt(A, s, o); lineNear(B, o.x, o.z, p); if (p.d2 < NEED * NEED) { if (!m) m = { a0: s, a1: s, b0: p.s, b1: p.s }; m.a1 = s; m.b0 = Math.min(m.b0, p.s); m.b1 = Math.max(m.b1, p.s); } }
    j.cross.set(key, m); j.cross.set(`${u.key}|${t.key}`, m && { a0: m.b0, a1: m.b1, b0: m.a0, b1: m.a1 }); return m;
  }
  /** The lanes of road `r` from which one may turn into road `b` (the inner one to the left, the outer one to the right). */
  laneFor(r, b) { if (r.lanes.length < 2) return 0; const k = this.turn(r, 0, b, 0).kind; return k === 'left' || k === 'back' ? 0 : k === 'right' ? 1 : -1; }

  // ---- the way there
  /** Nobody gets through road `r` for the next `sec` seconds: the ways are worked out round it. */
  block(r, sec = 60) { const until = this.time + sec; if (!(this.blocked.get(r) > this.time)) this.version++; this.blocked.set(r, until); this.blocked.set(r.twin, until); }
  isBlocked(r) { return this.blocked.get(r) > this.time; }
  tick(dt) { this.time += dt; if (this.blocked.size) for (const [r, t] of this.blocked) if (t < this.time) { this.blocked.delete(r); this.version++; } }
  /** Seconds from the start of each road to the goal { road, s }, by the shortest way. `law`: one-way streets are kept to (the police need not). */
  field(goal, law = true) {
    const g = goal.road.i < goal.road.twin.i ? goal.road : goal.road.twin, key = `${g.i}|${law ? 1 : 0}|${this.version}`; let d = this.fields.get(key); if (d) return d;
    if (this.fields.size > 60) this.fields.clear();
    d = new Float32Array(this.roads.length).fill(Infinity);
    const cost = (r) => (r.len + 14) / (r.limit + 3) * (this.isBlocked(r) ? 12 : 1) * (r.wrong ? (law ? 40 : 1.4) : 1), heap = [], push = (r, v) => { let i = heap.length; heap.push([v, r]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= v) break; heap[i] = heap[p]; heap[p] = [v, r]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let m = i * 2 + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[m][0] >= last[0]) break; heap[i] = heap[m]; i = m; } heap[i] = last; } return top; };
    for (const r of [g, g.twin]) { d[r.i] = cost(r) * 0.5; push(r, d[r.i]); }
    while (heap.length) {
      const [v, r] = pop(); if (v > d[r.i] + 1e-4) continue;
      for (const p of r.from.in) { if (p === r.twin && !r.from.dead) continue; const c = v + cost(p); if (c < d[p.i]) { d[p.i] = c; push(p, c); } }
    }
    this.fields.set(key, d); return d;
  }
  /** Seconds a car doing about `v` m/s needs from (road, s) to each junction, up to `most` seconds: [{ j, t, via (the road it comes in by), first (the road out of the first junction) }]. */
  reach(road, s, v, most, law = false) {
    const best = new Map(), q = [{ j: road.to, t: Math.max(0, road.len - s) / v, via: road, first: null }], out = [];
    while (q.length) {
      let m = 0; for (let i = 1; i < q.length; i++) if (q[i].t < q[m].t) m = i; const c = q.splice(m, 1)[0]; if (best.has(c.j) || c.t > most) continue; best.set(c.j, c); out.push(c);
      for (const r of c.j.out) if ((r !== c.via.twin || c.j.dead) && !(law && r.wrong)) q.push({ j: r.to, t: c.t + (r.len + 12) / v, via: r, first: c.first || r });
    }
    return out;
  }
}
export const wrapLane = (r, l) => clamp(l, 0, r.lanes.length - 1);
