// Corrections to the street plan, made after buildLayout() and before the road graph is built:
//  - a street that runs on a few metres past its last crossing into the fields is cut back to the crossing
//  - neighbouring dead ends along a town's edge are joined by a lane, so the edge streets make loops instead of stubs
//  - a piece of street left on its own (a quay, a hillside grid) is tied to the nearest street of the rest of the town
//  - the bare ground a town's grid leaves between its blocks gets a use: a small park, a garden or a grove of trees
// And the carriageway test (`carriageway`) that buildings, lamps, trees and benches use to keep off the road.
import { ROADS, RAILS, spline } from './islandData.js';
import { frameOf, toWorld, toLocal, pointInPoly } from './world.js';
import { ground } from './ground.js';

const dry = (x, z) => (ground.land ? ground.land(x, z) : ground.y(x, z) > -0.35);
const segDist = (px, pz, ax, az, bx, bz) => { const ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / l)); return Math.hypot(ax + ex * t - px, az + ez * t - pz); };
/** Where segment p-q crosses a-b: [t along p-q, u along a-b], or null. */
const cross = (p, q, a, b) => {
  const rx = q[0] - p[0], rz = q[1] - p[1], sx = b[0] - a[0], sz = b[1] - a[1], den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a[0] - p[0]) * sz - (a[1] - p[1]) * sx) / den, u = ((a[0] - p[0]) * rz - (a[1] - p[1]) * rx) / den;
  return t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 ? [t, u] : null;
};

/** A spatial hash of line pieces with a half-width: what is on the road. */
export class Lines {
  constructor(cell = 32) { this.C = cell; this.m = new Map(); }
  add(a, b, hw, tag = null) {
    const C = this.C, r = hw + 1, x0 = Math.floor((Math.min(a[0], b[0]) - r) / C), x1 = Math.floor((Math.max(a[0], b[0]) + r) / C), z0 = Math.floor((Math.min(a[1], b[1]) - r) / C), z1 = Math.floor((Math.max(a[1], b[1]) + r) / C);
    const e = { a, b, hw, tag };
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i * 65536 + j; let l = this.m.get(k); if (!l) this.m.set(k, (l = [])); l.push(e); }
  }
  /** How far a point is inside the nearest carriageway (> 0: on it), with the piece it is on. */
  depth(x, z) {
    let best = -Infinity, on = null;
    for (const e of this.m.get(Math.floor(x / this.C) * 65536 + Math.floor(z / this.C)) || []) { const v = e.hw - segDist(x, z, e.a[0], e.a[1], e.b[0], e.b[1]); if (v > best) { best = v; on = e; } }
    return [best, on];
  }
}

/** The island's highways and railways as line pieces (they cross the towns but are not streets of the plan). */
function highwayPieces() {
  const out = [];
  for (const r of [...ROADS, ...RAILS]) {
    const P = r.m ? r.pts.map(([x, z]) => [x / 1000, z / 1000]) : r.pts, S = spline(P, 0.008).map(([x, z]) => [x * 1000, z * 1000]), hw = (r.w || (r.gauge === 'narrow' ? 3.2 : 4.4)) / 2;
    for (let i = 0; i < S.length - 1; i++) out.push({ a: S[i], b: S[i + 1], hw, rail: !!r.gauge, id: r.id });
  }
  return out;
}

/** The carriageways of the plan and the island's roads: buildings, lamps and trees ask it whether a spot is on the road. */
export function carriageway(segments) {
  const L = new Lines(32);
  for (const s of segments) L.add(s.a, s.b, s.w / 2, s.median ? 'median' : 'street');
  for (const h of highwayPieces()) L.add(h.a, h.b, h.hw + (h.rail ? 1 : 0.5), h.rail ? 'rail' : 'road');
  return L;
}

// ---------------------------------------------------------------- the street plan
export function refineLayout(layout) {
  const S = layout.segments, report = { trimmed: 0, removed: 0, joined: 0, linked: 0, parks: 0, gardens: 0, groves: 0 };
  const hw = highwayPieces().filter((h) => !h.rail), roadsNear = new Lines(64);
  for (const h of hw) roadsNear.add(h.a, h.b, h.hw + 60);
  const nearHighway = (x, z, d) => { const [v, e] = roadsNear.depth(x, z); return e && v > 60 - d; };
  const blocksAt = new Lines(48); for (const b of layout.blocks) for (let i = 0; i < b.poly.length; i++) blocksAt.add(b.poly[i], b.poly[(i + 1) % b.poly.length], 0.1, b);
  const inBlock = (x, z, m) => {
    for (const b of layout.blocks) if (x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m) { const [lx, lz] = toLocal(b, x, z); if (Math.abs(lx) < b.hw + m && Math.abs(lz) < b.hd + m) return true; }
    return false;
  };
  const onLine = (p, skip, tol = 2) => S.some((o) => o !== skip && segDist(p[0], p[1], o.a[0], o.a[1], o.b[0], o.b[1]) < Math.max(tol, o.w / 2 - 1));

  // 1. stubs: the free end of a street, cut back to its last crossing when it runs on less than 26 m past it
  for (let pass = 0; pass < 2; pass++) for (const s of [...S]) {
    if (!S.includes(s)) continue;
    for (const end of ['a', 'b']) {
      const p = s[end]; if (onLine(p, s) || nearHighway(p[0], p[1], 45)) continue;
      const q = s[end === 'a' ? 'b' : 'a'], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      let tMin = Infinity; // the nearest crossing from the free end
      for (const o of S) {
        if (o === s) continue;
        const c = cross(p, q, o.a, o.b); if (c && c[0] * len > 0.5) tMin = Math.min(tMin, c[0]);
        for (const e of [o.a, o.b]) { const d = segDist(e[0], e[1], p[0], p[1], q[0], q[1]); if (d < o.w / 2 + 0.5) { const t = ((e[0] - p[0]) * (q[0] - p[0]) + (e[1] - p[1]) * (q[1] - p[1])) / (len * len); if (t * len > 0.5) tMin = Math.min(tMin, t); } }
      }
      const stub = tMin === Infinity ? len : tMin * len;
      if (tMin === Infinity && len < 40) { S.splice(S.indexOf(s), 1); report.removed++; break; }
      if (tMin < Infinity && stub < 26) {
        s[end] = [p[0] + (q[0] - p[0]) * tMin, p[1] + (q[1] - p[1]) * tMin]; report.trimmed++;
        if (Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) < 3) { S.splice(S.indexOf(s), 1); report.removed++; break; }
      }
    }
  }

  // 2. dead ends left: join neighbours along the town's edge with a lane that keeps clear of every block
  const ends = [];
  for (const s of S) for (const end of ['a', 'b']) {
    const p = s[end]; if (onLine(p, s) || nearHighway(p[0], p[1], 45)) continue;
    const q = s[end === 'a' ? 'b' : 'a'], l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    ends.push({ s, p, u: [(p[0] - q[0]) / l, (p[1] - q[1]) / l], used: false });
  }
  const clearLine = (a, b, w, skip) => {
    const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
    for (let i = 1; i < n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n;
      if (!dry(x, z) || inBlock(x, z, w / 2 + 0.6)) return false;
    }
    // it may cross a street (a new junction), not run along one
    for (const o of S) { if (skip.includes(o)) continue; const da = segDist(a[0], a[1], o.a[0], o.a[1], o.b[0], o.b[1]), db = segDist(b[0], b[1], o.a[0], o.a[1], o.b[0], o.b[1]), m = (o.w + w) / 2 + 2; if (da < m && db < m) return false; }
    return true;
  };
  const pairs = [];
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
    const A = ends[i], B = ends[j]; if (A.s === B.s) continue;
    const dx = B.p[0] - A.p[0], dz = B.p[1] - A.p[1], d = Math.hypot(dx, dz); if (d < 12 || d > 120) continue;
    const ux = dx / d, uz = dz / d, ca = ux * A.u[0] + uz * A.u[1], cb = -(ux * B.u[0] + uz * B.u[1]);
    if (ca < -0.3 || cb < -0.3) continue; // the lane must not double back into the town
    pairs.push({ A, B, d: d * (1 + Math.max(0, Math.abs(ca) - 0.7) + Math.max(0, Math.abs(cb) - 0.7)) });
  }
  pairs.sort((p, q) => p.d - q.d);
  for (const { A, B } of pairs) {
    if (A.used || B.used) continue;
    const w = Math.min(A.s.w, B.s.w, 7);
    if (!clearLine(A.p, B.p, w, [A.s, B.s])) continue;
    S.push({ a: A.p.slice(), b: B.p.slice(), w, median: false, name: A.s.name || B.s.name, owner: A.s.owner, style: A.s.style, edge: true });
    A.used = B.used = true; report.joined++;
  }

  // 3. pieces of street on their own: tied to the nearest street of the rest (the highways count as joining what they pass)
  const parent = S.map((_, i) => i), find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i]))), join = (i, j) => { parent[find(i)] = find(j); };
  const touch = (s, o) => cross(s.a, s.b, o.a, o.b) || [s.a, s.b].some((e) => segDist(e[0], e[1], o.a[0], o.a[1], o.b[0], o.b[1]) < Math.max(2, o.w / 2)) || [o.a, o.b].some((e) => segDist(e[0], e[1], s.a[0], s.a[1], s.b[0], s.b[1]) < Math.max(2, s.w / 2));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const s = S[i], o = S[j];
    if (Math.max(s.a[0], s.b[0]) + 20 < Math.min(o.a[0], o.b[0]) || Math.max(o.a[0], o.b[0]) + 20 < Math.min(s.a[0], s.b[0]) || Math.max(s.a[1], s.b[1]) + 20 < Math.min(o.a[1], o.b[1]) || Math.max(o.a[1], o.b[1]) + 20 < Math.min(s.a[1], s.b[1])) continue;
    if (touch(s, o)) join(i, j);
  }
  const hwy = S.map((s) => [s.a, s.b].some(([x, z]) => nearHighway(x, z, 35))); // within reach of a highway: island.js ties it on
  const comps = new Map(); S.forEach((s, i) => { const r = find(i); let c = comps.get(r); if (!c) comps.set(r, (c = { ids: [], len: 0, hwy: false })); c.ids.push(i); c.len += Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); c.hwy ||= hwy[i]; });
  const list = [...comps.values()].sort((p, q) => q.len - p.len);
  for (const c of list.slice(1)) {
    if (c.hwy && c.len > 400) continue; // a town of its own on the highway: island.js joins it
    let best = null;
    for (const i of c.ids) for (const p of [S[i].a, S[i].b]) for (let j = 0; j < S.length; j++) {
      if (find(j) === find(i)) continue; const o = S[j], ex = o.b[0] - o.a[0], ez = o.b[1] - o.a[1], l2 = ex * ex + ez * ez || 1, t = Math.max(0.02, Math.min(0.98, ((p[0] - o.a[0]) * ex + (p[1] - o.a[1]) * ez) / l2));
      const q = [o.a[0] + ex * t, o.a[1] + ez * t], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < 150 && (!best || d < best.d)) best = { d, p, q, s: S[i], o, j };
    }
    if (best && clearLine(best.p, best.q, 7, [best.s, best.o])) {
      S.push({ a: best.p.slice(), b: best.q.slice(), w: Math.min(best.s.w, 8), median: false, name: best.s.name, owner: best.s.owner, style: best.s.style, edge: true });
      parent.push(S.length - 1); join(S.length - 1, best.j); join(c.ids[0], best.j); report.linked++;
    }
  }
  fillGaps(layout, report);
  return report;
}

// ---------------------------------------------------------------- bare ground inside the towns
/**
 * The ground inside a district that no block, street or highway uses, on a 4 m raster in the district's own frame. Every patch of it
 * over 300 m² is given rectangles turned with the streets: a park (lawn, crossing paths, trees, benches) where it is big, a garden
 * (hedged beds, fruit trees, a bench under them) where it is middling, and a grove of trees with a footpath where it is narrow.
 */
function fillGaps(layout, report) {
  const C = 4, S = layout.segments, hp = highwayPieces(), made = [];
  const L = new Lines(32); for (const s of S) L.add(s.a, s.b, s.w / 2 + 0.6); for (const h of hp) L.add(h.a, h.b, h.hw + (h.rail ? 4 : 5));
  const blocks = new Lines(48); for (const b of layout.blocks) blocks.add([b.cx, b.cz], [b.cx, b.cz], Math.hypot(b.hw, b.hd) + 2, b);
  const inBlock = (x, z, m) => { for (const e of blocks.m.get(Math.floor(x / 48) * 65536 + Math.floor(z / 48)) || []) { const b = e.tag; if (Math.hypot(x - b.cx, z - b.cz) > e.hw) continue; const [lx, lz] = toLocal(b, x, z); if (Math.abs(lx) < b.hw + m && Math.abs(lz) < b.hd + m) return true; } return false; };
  const taken = (x, z) => made.some((b) => { const [lx, lz] = toLocal(b, x, z); return Math.abs(lx) < b.hw + 3 && Math.abs(lz) < b.hd + 3; });
  for (const d of layout.districts) {
    if (!d.poly || d.poly.length < 3) continue;
    const F = frameOf(d.origin[0], d.origin[1], d.angle), loc = d.poly.map(([x, z]) => toLocal(F, x, z));
    const lx0 = Math.min(...loc.map((p) => p[0])), lx1 = Math.max(...loc.map((p) => p[0])), lz0 = Math.min(...loc.map((p) => p[1])), lz1 = Math.max(...loc.map((p) => p[1]));
    const W = Math.ceil((lx1 - lx0) / C), H = Math.ceil((lz1 - lz0) / C); if (W * H > 260000) continue;
    const free = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const [x, z] = toWorld(F, lx0 + (i + 0.5) * C, lz0 + (j + 0.5) * C);
      if (!pointInPoly(d.poly, x, z) || !dry(x, z) || (d.trim && d.trim(x, z) < 12)) continue;
      if (L.depth(x, z)[0] > -1 || inBlock(x, z, 1.5) || taken(x, z)) continue;
      free[j * W + i] = 1;
    }
    // greedy: the biggest rectangle of free cells (histogram method), again and again
    const hgt = new Int32Array(W);
    for (let guard = 0; guard < 400; guard++) {
      let best = null; hgt.fill(0);
      for (let j = 0; j < H; j++) {
        for (let i = 0; i < W; i++) hgt[i] = free[j * W + i] ? hgt[i] + 1 : 0;
        const st = [];
        for (let i = 0; i <= W; i++) {
          const h = i < W ? hgt[i] : 0; let start = i;
          while (st.length && st.at(-1)[1] >= h) {
            const [s0, h0] = st.pop(), w = i - s0, hh = Math.min(h0, 24), ww = Math.min(w, 24), a = ww * hh;
            if (ww >= 4 && hh >= 4 && (!best || a > best.a)) best = { a, i0: s0, i1: s0 + ww, j0: j - hh + 1, j1: j + 1 };
            start = s0;
          }
          st.push([start, h]);
        }
      }
      if (!best || best.a * C * C < 280) break;
      for (let j = best.j0 - 1; j <= best.j1; j++) for (let i = best.i0 - 1; i <= best.i1; i++) if (i >= 0 && j >= 0 && i < W && j < H) free[j * W + i] = 0;
      const x0 = lx0 + best.i0 * C + 0.5, x1 = lx0 + best.i1 * C - 0.5, z0 = lz0 + best.j0 * C + 0.5, z1 = lz0 + best.j1 * C - 0.5;
      const [cx, cz] = toWorld(F, (x0 + x1) / 2, (z0 + z1) / 2), B = frameOf(cx, cz, d.angle), hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
      const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => toWorld(B, x, z));
      const area = hw * hd * 4, kind = area >= 1300 && Math.min(hw, hd) >= 13 ? 'park' : area >= 420 && Math.min(hw, hd) >= 8 ? 'garden' : 'grove';
      // which sides face a street (a kerb and a sidewalk there; elsewhere the lawn meets the fields)
      const face = (ox, oz) => { const [x, z] = toWorld(B, ox, oz); return L.depth(x, z)[0] > -3; };
      const blk = { id: `${d.id}:g${made.length}`, district: d.id, style: d.style || 'habana', low: true, villas: false, kind, fill: true, ...B, hw, hd,
        rw: { w: 6, e: 6, n: 6, s: 6 }, streets: { w: face(-hw - 2, 0), e: face(hw + 2, 0), n: face(0, -hd - 2), s: face(0, hd + 2) }, poly: corners, noWalk: false,
        x0: Math.min(...corners.map((c) => c[0])), x1: Math.max(...corners.map((c) => c[0])), z0: Math.min(...corners.map((c) => c[1])), z1: Math.max(...corners.map((c) => c[1])) };
      blk.noWalk = kind !== 'park' && !Object.values(blk.streets).some(Boolean);
      made.push(blk); report[kind === 'park' ? 'parks' : kind === 'garden' ? 'gardens' : 'groves']++;
    }
  }
  layout.blocks.push(...made);
}
