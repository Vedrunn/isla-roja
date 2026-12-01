// World: the street plan, collision grid and road graph. Meshes live in city.js.
//
// The plan is a set of districts, each a street grid of its own orientation clipped to the shape between the big
// avenues, plus the avenues themselves (straight or diagonal). Blocks are rotated rectangles; the road graph is
// built from every street segment wherever they cross, so any angle works.

export const SIDEWALK = 2.6;
export const BOUNDS = { minX: -1100, maxX: 296, minZ: -237, maxZ: 800 }; // includes the countryside (outskirts.js)
export const SEAWALL_Z = -236;
export const RIVER = { x: -470, w: 24 }; // the Almendares, west of the city (see havana.js)

// ---------------------------------------------------------------- the plan
const L = (p, w = 7, o = {}) => ({ p, w, ...o });
const V = (p, w) => ({ p, w, virtual: true }); // a boundary avenue: spaces the blocks, draws no street of its own
/** Grid lines every `step` metres from a to b, alternating the widths in `ws`. */
const lines = (a, b, step, ws) => { const out = []; let i = 0; for (let p = a; p <= b + 0.01; p += step, i++) out.push(L(p, ws[i % ws.length])); return out; };

// Big avenues: polylines with a width. `median` gets a palm-lined strip down the middle.
export const AVENUES = [
  { id: 'malecon', name: 'MALECÓN', w: 16, pts: [[-290, -223], [284, -223]], malecon: true },
  { id: 'prado', name: 'PRADO', w: 18, median: true, pts: [[70, -223], [70, 250]] },
  { id: 'infanta', name: 'CALZADA DE INFANTA', w: 12, pts: [[-82, -223], [-82, 250]] },
  { id: 'oeste', name: 'AV. 1', w: 12, pts: [[-290, -223], [-290, 250]] },
  { id: 'puerto', name: 'AV. DEL PUERTO', w: 12, pts: [[284, -223], [284, 250]] },
  { id: 'sur', name: 'AV. 31', w: 12, pts: [[-290, 250], [284, 250]] },
  { id: 'egido', name: 'EGIDO', w: 16, pts: [[70, 60], [284, 60]] },
  { id: 'cerroe', name: 'AV. DE MONSERRATE', w: 10, pts: [[176, 60], [176, 250]] },
  { id: 'carlos3', name: 'AV. CARLOS III', w: 16, median: true, pts: [[70, 30], [-82, 88], [-134, 108]] },
  { id: 'cerro', name: 'CALZADA DEL CERRO', w: 14, median: true, pts: [[70, 95], [176, 160]] },
  { id: 'ayestaran', name: 'AV. DE AYESTARÁN', w: 14, pts: [[-82, 150], [70, 205]] },
  { id: 'zapata', name: 'AV. ZAPATA', w: 12, pts: [[-186, 89], [-134, 108]] },
];

// Districts: a grid (origin + angle, lines in local coordinates) clipped to a convex polygon whose edges are avenues.
// `edgeW[i]` is the width of the avenue along the edge from vertex i to i+1.
export const DISTRICTS = [
  {
    id: 'vedado', name: 'VEDADO', style: 'vedado', origin: [0, 0], angle: 0,
    xs: [V(-290, 12), L(-238, 16, { median: true, name: 'LÍNEA' }), L(-186, 11), L(-134, 16, { median: true, name: 'CALLE 23 · LA RAMPA' }), V(-82, 12)],
    zs: [V(-223, 16), L(-171, 11), L(-119, 18, { median: true, name: 'AV. DE LOS PRESIDENTES' }), L(-67, 11), L(-15, 16, { median: true, name: 'PASEO' }), L(37, 11), L(89, 11), L(141, 11), L(193, 11), V(250, 12)],
    poly: [[-290, -223], [-82, -223], [-82, 250], [-290, 250]], edgeW: [16, 12, 12, 12],
    special: { '2,7': 'monument', '3,7': 'ministry', '2,8': 'plaza', '3,8': 'plaza', '2,1': 'tower', '3,1': 'focsa', '3,0': 'nacional', '1,4': 'park', '3,3': 'park', '0,6': 'park', '1,2': 'hospital', '2,5': 'cemetery', '3,2': 'university' },
  },
  {
    id: 'habana', name: 'CENTRO HABANA', style: 'habana', origin: [-6, -80], angle: 0.2,
    xs: [V(-130, 12), ...lines(-104, 104, 26, [11, 8]), V(130, 18)],
    zs: [V(-190, 16), ...lines(-164, 190, 26, [8, 11]), V(220, 16)],
    poly: [[-82, -223], [70, -223], [70, 30], [-82, 88]], edgeW: [16, 18, 16, 12],
    special: { at: [[[8, -99], 'gunshop'], [[-17, 30], 'park'], [[35, -35], 'park'], [[-50, -140], 'plaza']] },
  },
  {
    id: 'cayo', name: 'CAYO HUESO', style: 'centro', origin: [-6, 170], angle: -0.29,
    xs: [V(-130, 12), ...lines(-104, 104, 34, [10, 8]), V(130, 18)],
    zs: [V(-130, 16), ...lines(-100, 130, 34, [8, 10]), V(160, 12)],
    poly: [[-82, 88], [70, 30], [70, 250], [-82, 250]], edgeW: [16, 18, 12, 12],
    special: { at: [[[-10, 150], 'park'], [[0, 205], 'plaza']] },
  },
  {
    id: 'vieja', name: 'HABANA VIEJA', style: 'vieja', origin: [0, 0], angle: 0,
    xs: [V(70, 18), L(96), L(122), L(148), L(174), L(200), L(226), L(252), V(284, 12)],
    zs: [V(-223, 16), L(-197), L(-171), L(-145), L(-119), L(-93), L(-67), L(-41), L(-15), L(11), L(36), V(60, 16)],
    poly: [[70, -223], [284, -223], [284, 60], [70, 60]], edgeW: [16, 12, 16, 18],
    special: { '3,5': 'plaza', '4,1': 'cathedral', '0,10': 'park', '6,1': 'park', '7,0': 'fuerza', '1,7': 'bacardi' },
  },
  {
    id: 'cerro', name: 'CERRO', style: 'centro', origin: [0, 0], angle: 0,
    xs: [V(70, 18), L(104, 8), L(140, 8), V(176, 10)],
    zs: [V(60, 16), L(100, 8), L(140, 8), L(180, 8), L(220, 8), V(250, 12)],
    poly: [[70, 60], [176, 60], [176, 250], [70, 250]], edgeW: [16, 10, 12, 18],
    special: { '1,2': 'warehouse', '0,0': 'capitol', '0,1': 'teatro' },
  },
  {
    id: 'puerto', name: 'HARBOUR', style: 'puerto', origin: [0, 0], angle: 0,
    xs: [V(176, 10), L(230, 12), V(284, 12)],
    zs: [V(60, 16), L(120, 12), L(180, 12), V(250, 12)],
    poly: [[176, 60], [284, 60], [284, 250], [176, 250]], edgeW: [16, 12, 12, 10],
    special: {},
  },
];

const rotor = (o, a) => { const c = Math.cos(a), s = Math.sin(a); return (x, z) => [o[0] + x * c + z * s, o[1] - x * s + z * c]; };
export const frameOf = (cx, cz, a) => ({ cx, cz, a, c: Math.cos(a), s: Math.sin(a) });
/** Local → world for a frame (rotation about Y, then translation). */
export const toWorld = (F, x, z) => [F.cx + x * F.c + z * F.s, F.cz - x * F.s + z * F.c];
export const toLocal = (F, x, z) => { const dx = x - F.cx, dz = z - F.cz; return [dx * F.c - dz * F.s, dx * F.s + dz * F.c]; };

function polyInside(poly, x, z, margins) {
  // convex polygon: the point must lie inside every edge by at least margins[i]
  let area = 0; for (let i = 0; i < poly.length; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length]; area += ax * bz - bx * az; }
  const sign = area > 0 ? 1 : -1;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], len = Math.hypot(bx - ax, bz - az);
    const d = (sign * ((bx - ax) * (z - az) - (bz - az) * (x - ax))) / len; // distance inside the edge
    if (d < (margins ? margins[i] : 0)) return false;
  }
  return true;
}
/** Clip the segment p→q to a convex polygon (Cyrus–Beck). Returns [p', q'] or null. */
function clipSegment(p, q, poly) {
  let area = 0; for (let i = 0; i < poly.length; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length]; area += ax * bz - bx * az; }
  const sign = area > 0 ? 1 : -1; let t0 = 0, t1 = 1; const dx = q[0] - p[0], dz = q[1] - p[1];
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length];
    const nx = -sign * (bz - az), nz = sign * (bx - ax); // inward normal (not normalised)
    const num = nx * (p[0] - ax) + nz * (p[1] - az), den = nx * dx + nz * dz;
    if (Math.abs(den) < 1e-9) { if (num < 0) return null; continue; }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [[p[0] + dx * t0, p[1] + dz * t0], [p[0] + dx * t1, p[1] + dz * t1]];
}
/** Does the segment p→q come within `margin` of the rectangle |x|≤hx, |z|≤hz (block-local)? */
function segmentNearRect(p, q, hx, hz, margin) {
  let t0 = 0, t1 = 1; const dx = q[0] - p[0], dz = q[1] - p[1];
  for (const [a, d, h] of [[p[0], dx, hx + margin], [p[1], dz, hz + margin]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(a) > h) return false; continue; }
    let u = (-h - a) / d, v = (h - a) / d; if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false;
  }
  return true;
}

/** The whole plan: street segments and blocks. */
export function buildLayout() {
  const segments = [], blocks = [];
  for (const av of AVENUES) for (let i = 0; i < av.pts.length - 1; i++) segments.push({ a: av.pts[i], b: av.pts[i + 1], w: av.w, median: !!av.median, name: av.name, owner: 'avenue', style: 'avenue', malecon: !!av.malecon });
  for (const d of DISTRICTS) {
    const W = rotor(d.origin, d.angle), xr = [d.xs[0].p - 40, d.xs.at(-1).p + 40], zr = [d.zs[0].p - 40, d.zs.at(-1).p + 40];
    for (const line of d.xs) if (!line.virtual) { const s = clipSegment(W(line.p, zr[0]), W(line.p, zr[1]), d.poly); if (s) segments.push({ a: s[0], b: s[1], w: line.w, median: !!line.median, name: line.name, owner: d.id, style: d.style }); }
    for (const line of d.zs) if (!line.virtual) { const s = clipSegment(W(xr[0], line.p), W(xr[1], line.p), d.poly); if (s) segments.push({ a: s[0], b: s[1], w: line.w, median: !!line.median, name: line.name, owner: d.id, style: d.style }); }
  }
  for (const d of DISTRICTS) {
    const W = rotor(d.origin, d.angle), margins = d.edgeW.map((w) => w / 2 - 0.3), found = [];
    for (let i = 0; i < d.xs.length - 1; i++) for (let j = 0; j < d.zs.length - 1; j++) {
      const A = d.xs[i], B = d.xs[i + 1], C = d.zs[j], E = d.zs[j + 1];
      const x0 = A.p + A.w / 2, x1 = B.p - B.w / 2, z0 = C.p + C.w / 2, z1 = E.p - E.w / 2;
      if (x1 - x0 < 8 || z1 - z0 < 8) continue;
      const [cx, cz] = W((x0 + x1) / 2, (z0 + z1) / 2), F = frameOf(cx, cz, d.angle), hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
      const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => toWorld(F, x, z));
      if (!corners.every(([x, z]) => polyInside(d.poly, x, z, margins))) continue;
      // a street of another district, or a diagonal avenue, may not cut through it
      let cut = false;
      for (const s of segments) {
        if (s.owner === d.id) continue;
        if (segmentNearRect(toLocal(F, ...s.a), toLocal(F, ...s.b), hw, hd, s.w / 2 - 0.5)) { cut = true; break; }
      }
      if (cut) continue;
      found.push({
        id: `${d.id}:${i},${j}`, district: d.id, style: d.style, kind: d.special[`${i},${j}`] || 'normal',
        ...F, hw, hd, rw: { w: A.w, e: B.w, n: C.w, s: E.w }, poly: corners,
        x0: Math.min(...corners.map((c) => c[0])), x1: Math.max(...corners.map((c) => c[0])), z0: Math.min(...corners.map((c) => c[1])), z1: Math.max(...corners.map((c) => c[1])),
      });
    }
    // landmarks of rotated districts are placed by position instead of grid index
    for (const [[x, z], kind] of d.special.at || []) {
      let best = null, bd = 45;
      for (const b of found) { const dd = Math.hypot(b.cx - x, b.cz - z); if (dd < bd && b.kind === 'normal') { bd = dd; best = b; } }
      if (best) best.kind = kind;
    }
    blocks.push(...found);
  }
  // Malecón promenade between the road and the sea wall, in walkable segments
  for (let x = -310; x < 290; x += 50) {
    const x1 = Math.min(x + 50, 290), F = frameOf((x + x1) / 2, (SEAWALL_Z - 231) / 2, 0);
    blocks.push({ id: `promenade:${x}`, district: 'malecon', style: 'promenade', kind: 'promenade', ...F, hw: (x1 - x) / 2, hd: 2.5, rw: {}, poly: [[x, SEAWALL_Z], [x1, SEAWALL_Z], [x1, -231], [x, -231]], x0: x, x1, z0: SEAWALL_Z, z1: -231 });
  }
  return { segments, blocks };
}

export function districtAt(x, z) {
  if (z < -214) return 'MALECÓN';
  if (x > 290 && z > 140 && z < 160) return 'FERRY PIER';
  for (const d of DISTRICTS) if (polyInside(d.poly, x, z)) return d.name;
  return x < -312 || z > 262 ? 'AUTOPISTA' : 'HAVANA';
}

// ---------------------------------------------------------------- collision grid
/**
 * Boxes (oriented) in a coarse grid. `add` takes either an axis-aligned { x0, z0, x1, z1, h } or an oriented
 * { cx, cz, hx, hz, a, h }, where a is the rotation about Y (local → world: x' = x·cos + z·sin, z' = -x·sin + z·cos).
 */
export class Grid {
  constructor(cell = 16) { this.cell = cell; this.cells = new Map(); this.items = []; this.stamp = 1; }
  _k(cx, cz) { return (cx + 2048) * 4096 + (cz + 2048); }
  add(b) {
    if (b.hx === undefined) { b.cx = (b.x0 + b.x1) / 2; b.cz = (b.z0 + b.z1) / 2; b.hx = (b.x1 - b.x0) / 2; b.hz = (b.z1 - b.z0) / 2; b.a = 0; }
    b.c = Math.cos(b.a || 0); b.s = Math.sin(b.a || 0);
    const ex = b.hx * Math.abs(b.c) + b.hz * Math.abs(b.s), ez = b.hx * Math.abs(b.s) + b.hz * Math.abs(b.c);
    b.x0 = b.cx - ex; b.x1 = b.cx + ex; b.z0 = b.cz - ez; b.z1 = b.cz + ez;
    b._s = 0; this.items.push(b);
    const c = this.cell;
    for (let cx = Math.floor(b.x0 / c); cx <= Math.floor(b.x1 / c); cx++)
      for (let cz = Math.floor(b.z0 / c); cz <= Math.floor(b.z1 / c); cz++) {
        const k = this._k(cx, cz); let a = this.cells.get(k);
        if (!a) this.cells.set(k, (a = []));
        a.push(b);
      }
    return b;
  }
  query(x0, z0, x1, z1, out) {
    out.length = 0; const s = ++this.stamp, c = this.cell;
    for (let cx = Math.floor(x0 / c); cx <= Math.floor(x1 / c); cx++)
      for (let cz = Math.floor(z0 / c); cz <= Math.floor(z1 / c); cz++) {
        const a = this.cells.get(this._k(cx, cz)); if (!a) continue;
        for (const b of a) {
          if (b._s === s) continue; b._s = s;
          if (b.x1 < x0 || b.x0 > x1 || b.z1 < z0 || b.z0 > z1) continue;
          out.push(b);
        }
      }
    return out;
  }
  pointIn(x, z) {
    const a = this.cells.get(this._k(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (a) for (const b of a) {
      const dx = x - b.cx, dz = z - b.cz, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      if (Math.abs(lx) <= b.hx && Math.abs(lz) <= b.hz) return b;
    }
    return null;
  }
}

const qa = [];
/** Circle vs every box nearby → [{nx,nz,pen}] (normal points out of the box). */
export function circleContacts(grid, x, z, r, out) {
  out.length = 0;
  grid.query(x - r, z - r, x + r, z + r, qa);
  for (const b of qa) {
    const dx = x - b.cx, dz = z - b.cz, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
    const px = lx < -b.hx ? -b.hx : lx > b.hx ? b.hx : lx, pz = lz < -b.hz ? -b.hz : lz > b.hz ? b.hz : lz;
    const ex = lx - px, ez = lz - pz, d2 = ex * ex + ez * ez;
    if (d2 >= r * r) continue;
    let nlx, nlz, pen;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); nlx = ex / d; nlz = ez / d; pen = r - d; }
    else {
      const l = lx + b.hx, rr = b.hx - lx, t = lz + b.hz, bt = b.hz - lz, m = Math.min(l, rr, t, bt);
      if (m === l) { nlx = -1; nlz = 0; pen = l + r; } else if (m === rr) { nlx = 1; nlz = 0; pen = rr + r; }
      else if (m === t) { nlx = 0; nlz = -1; pen = t + r; } else { nlx = 0; nlz = 1; pen = bt + r; }
    }
    out.push({ nx: nlx * b.c + nlz * b.s, nz: -nlx * b.s + nlz * b.c, pen }); // local normal back to world
  }
  return out;
}

const tr = [0, 1], qb = [];
function slab(a, d, lo, hi) {
  if (Math.abs(d) < 1e-9) return a >= lo && a <= hi;
  let t1 = (lo - a) / d, t2 = (hi - a) / d;
  if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
  if (t1 > tr[0]) tr[0] = t1;
  if (t2 < tr[1]) tr[1] = t2;
  return tr[0] <= tr[1];
}
/** 3D segment vs boxes (y from 0..h). Returns first hit fraction in [0,1]; 1 = clear. */
export function raycast(grid, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az; let best = 1;
  grid.query(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), qb);
  for (const b of qb) {
    if (b.small) continue;
    const ox = ax - b.cx, oz = az - b.cz, lax = ox * b.c - oz * b.s, laz = ox * b.s + oz * b.c, ldx = dx * b.c - dz * b.s, ldz = dx * b.s + dz * b.c;
    tr[0] = 0; tr[1] = 1;
    if (slab(lax, ldx, -b.hx, b.hx) && slab(laz, ldz, -b.hz, b.hz) && slab(ay, dy, 0, b.h) && tr[0] < best) best = tr[0];
  }
  return best;
}
export const lineOfSight = (grid, ax, az, bx, bz) => raycast(grid, ax, 1.6, az, bx, 1.6, bz) >= 0.999;

// ---------------------------------------------------------------- road graph
export class RoadGraph {
  constructor(segments) {
    this.segments = segments; this.nodes = []; this.edges = []; this.cache = new Map(); this.info = new Map();
    // every place two streets cross becomes a node
    const cuts = segments.map(() => [0, 1]), tol = 1.5;
    for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
      const s = segments[i], t = segments[j];
      const rx = s.b[0] - s.a[0], rz = s.b[1] - s.a[1], sx = t.b[0] - t.a[0], sz = t.b[1] - t.a[1], den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-6) continue;
      const qx = t.a[0] - s.a[0], qz = t.a[1] - s.a[1], u = (qx * sz - qz * sx) / den, v = (qx * rz - qz * rx) / den;
      const li = Math.hypot(rx, rz), lj = Math.hypot(sx, sz);
      if (u < -tol / li || u > 1 + tol / li || v < -tol / lj || v > 1 + tol / lj) continue;
      cuts[i].push(Math.min(1, Math.max(0, u))); cuts[j].push(Math.min(1, Math.max(0, v)));
    }
    const node = (x, z) => {
      for (const n of this.nodes) if (Math.abs(n.x - x) < 1.2 && Math.abs(n.z - z) < 1.2) return n.id;
      const id = this.nodes.length; this.nodes.push({ id, x, z, adj: [] }); return id;
    };
    const seen = new Set();
    segments.forEach((s, i) => {
      const ts = [...new Set(cuts[i].map((t) => Math.round(t * 1e4) / 1e4))].sort((p, q) => p - q);
      let prev = null;
      for (const t of ts) {
        const id = node(s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t);
        if (prev !== null && prev !== id) {
          const k = prev < id ? `${prev}-${id}` : `${id}-${prev}`;
          if (!seen.has(k)) {
            const A = this.nodes[prev], B = this.nodes[id], len = Math.hypot(B.x - A.x, B.z - A.z);
            if (len > 1.5) { seen.add(k); A.adj.push({ to: id, w: s.w, len }); B.adj.push({ to: prev, w: s.w, len }); this.edges.push([prev, id, len]); this.info.set(k, s); }
          }
        }
        prev = id;
      }
    });
  }
  /** The street a graph edge belongs to (width, median, style, name). */
  street(a, b) { return this.info.get(a < b ? `${a}-${b}` : `${b}-${a}`); }
  width(a, b) { const e = this.nodes[a].adj.find((e) => e.to === b); return e ? e.w : 8; }
  /** Right-hand lane from node a to node b (Cuba drives on the right). */
  lane(a, b) {
    const A = this.nodes[a], B = this.nodes[b];
    const len = Math.hypot(B.x - A.x, B.z - A.z) || 1, dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
    const w = this.width(a, b), off = w < 10 ? w / 4 : w < 14 ? w * 0.2 : w * 0.25;
    return { sx: A.x - dz * off, sz: A.z + dx * off, dx, dz, len, w };
  }
  nearest(x, z) {
    let best = 0, bd = Infinity;
    for (const n of this.nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n.id; } }
    return best;
  }
  /** Closest point on any street to (x, z), and how far away it is. */
  snap(x, z) {
    let best = [x, z], bd = Infinity;
    for (const [a, b] of this.edges) {
      const A = this.nodes[a], B = this.nodes[b], ex = B.x - A.x, ez = B.z - A.z, t = Math.max(0, Math.min(1, ((x - A.x) * ex + (z - A.z) * ez) / (ex * ex + ez * ez)));
      const px = A.x + ex * t, pz = A.z + ez * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bd) { bd = d; best = [px, pz]; }
    }
    return best;
  }
  /** Dijkstra distances to `goal` from every node (cached). */
  field(goal) {
    let d = this.cache.get(goal); if (d) return d;
    if (this.cache.size > 80) this.cache.clear();
    const N = this.nodes.length; d = new Float32Array(N).fill(Infinity); const done = new Uint8Array(N); d[goal] = 0;
    for (;;) {
      let u = -1, best = Infinity;
      for (let i = 0; i < N; i++) if (!done[i] && d[i] < best) { best = d[i]; u = i; }
      if (u < 0) break; done[u] = 1;
      for (const e of this.nodes[u].adj) if (best + e.len < d[e.to]) d[e.to] = best + e.len;
    }
    this.cache.set(goal, d); return d;
  }
}
