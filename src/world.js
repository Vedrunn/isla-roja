// World: district layout, road graph and collision grid. Meshes live in city.js.

const L = (p, w = 7) => ({ p, w });
export const SIDEWALK = 2.6;
export const BOUNDS = { minX: -1100, maxX: 296, minZ: -237, maxZ: 800 }; // includes the countryside (outskirts.js)
export const SEAWALL_Z = -236;
export const RIVER = { x: -470, w: 24 }; // the Almendares, west of the city (see havana.js)

// Each district is a grid of road centre-lines (p) with widths (w). Blocks fill the gaps.
export const DISTRICTS = [
  {
    id: 'vedado', name: 'VEDADO', style: 'vedado',
    xs: [L(-290, 12), L(-238, 11), L(-186, 11), L(-134, 11), L(-82, 11)],
    zs: [L(-223, 16), L(-171, 11), L(-119, 11), L(-67, 11), L(-15, 11), L(37, 11), L(89, 11), L(141, 11), L(193, 11), L(250, 12)],
    special: { '2,7': 'monument', '3,7': 'ministry', '2,8': 'plaza', '3,8': 'plaza', '2,1': 'tower', '3,1': 'focsa', '3,0': 'nacional', '1,4': 'park', '3,3': 'park', '0,6': 'park', '1,2': 'hospital', '2,5': 'cemetery', '3,2': 'university' },
  },
  {
    id: 'habana', name: 'CENTRO HABANA', style: 'habana',
    xs: [L(-82, 11), L(-56, 8), L(-30, 11), L(-4, 8), L(22, 11), L(46, 8), L(70, 18)],
    zs: [L(-223, 16), L(-197, 8), L(-171, 11), L(-145, 8), L(-119, 11), L(-93, 8), L(-67, 11), L(-41, 8), L(-15, 11), L(11, 8), L(37, 11),
      L(63, 8), L(89, 11), L(115, 8), L(141, 11), L(167, 8), L(193, 11), L(221, 8), L(250, 12)],
    special: { '2,9': 'park', '4,13': 'park', '3,4': 'gunshop' },
  },
  {
    id: 'vieja', name: 'HABANA VIEJA', style: 'vieja',
    xs: [L(70, 18), L(96), L(122), L(148), L(174), L(200), L(226), L(252), L(284, 12)],
    zs: [L(-223, 16), L(-197), L(-171), L(-145), L(-119), L(-93), L(-67), L(-41), L(-15), L(11), L(36), L(60, 16)],
    special: { '3,5': 'plaza', '4,1': 'cathedral', '0,10': 'park', '6,1': 'park', '7,0': 'fuerza', '1,7': 'bacardi' },
  },
  {
    id: 'centro', name: 'CERRO', style: 'centro',
    xs: [L(70, 18), L(104, 8), L(140, 8), L(176, 10)],
    zs: [L(60, 16), L(100, 8), L(140, 8), L(180, 8), L(220, 8), L(250, 12)],
    special: { '1,2': 'warehouse', '0,0': 'capitol', '0,1': 'teatro' },
  },
  {
    id: 'puerto', name: 'HARBOUR', style: 'puerto',
    xs: [L(176, 10), L(230, 12), L(284, 12)],
    zs: [L(60, 16), L(120, 12), L(180, 12), L(250, 12)],
    special: {},
  },
];

export function districtAt(x, z) {
  if (z < -214) return 'MALECÓN';
  if (x > 290 && z > 140 && z < 160) return 'FERRY PIER';
  for (const d of DISTRICTS) {
    if (x >= d.xs[0].p && x <= d.xs.at(-1).p && z >= d.zs[0].p && z <= d.zs.at(-1).p) return d.name;
  }
  return x < -312 || z > 262 ? 'AUTOPISTA' : 'HAVANA';
}

// ---------------------------------------------------------------- collision grid
export class Grid {
  constructor(cell = 16) { this.cell = cell; this.cells = new Map(); this.items = []; this.stamp = 1; }
  _k(cx, cz) { return (cx + 2048) * 4096 + (cz + 2048); }
  add(b) {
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
    if (a) for (const b of a) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b;
    return null;
  }
}

const qa = [];
/** Circle vs every AABB nearby → [{nx,nz,pen}] (normal points out of the box). */
export function circleContacts(grid, x, z, r, out) {
  out.length = 0;
  grid.query(x - r, z - r, x + r, z + r, qa);
  for (const b of qa) {
    const px = x < b.x0 ? b.x0 : x > b.x1 ? b.x1 : x;
    const pz = z < b.z0 ? b.z0 : z > b.z1 ? b.z1 : z;
    const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); out.push({ nx: dx / d, nz: dz / d, pen: r - d }); continue; }
    const l = x - b.x0, rr = b.x1 - x, t = z - b.z0, bt = b.z1 - z, m = Math.min(l, rr, t, bt);
    if (m === l) out.push({ nx: -1, nz: 0, pen: l + r });
    else if (m === rr) out.push({ nx: 1, nz: 0, pen: rr + r });
    else if (m === t) out.push({ nx: 0, nz: -1, pen: t + r });
    else out.push({ nx: 0, nz: 1, pen: bt + r });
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
    tr[0] = 0; tr[1] = 1;
    if (slab(ax, dx, b.x0, b.x1) && slab(az, dz, b.z0, b.z1) && slab(ay, dy, 0, b.h) && tr[0] < best) best = tr[0];
  }
  return best;
}
export const lineOfSight = (grid, ax, az, bx, bz) => raycast(grid, ax, 1.6, az, bx, 1.6, bz) >= 0.999;

// ---------------------------------------------------------------- blocks & road graph
export function computeBlocks() {
  const blocks = [];
  for (const d of DISTRICTS)
    for (let i = 0; i < d.xs.length - 1; i++)
      for (let j = 0; j < d.zs.length - 1; j++) {
        const a = d.xs[i], b = d.xs[i + 1], c = d.zs[j], e = d.zs[j + 1];
        blocks.push({
          x0: a.p + a.w / 2, x1: b.p - b.w / 2, z0: c.p + c.w / 2, z1: e.p - e.w / 2,
          style: d.style, kind: d.special[`${i},${j}`] || 'normal', rw: { w: a.w, e: b.w, n: c.w, s: e.w }, id: `${d.id}:${i},${j}`,
        });
      }
  // Malecón promenade between the road and the sea wall, in walkable segments.
  for (let x = -310; x < 290; x += 50) blocks.push({ x0: x, x1: Math.min(x + 50, 290), z0: SEAWALL_Z, z1: -231, style: 'promenade', kind: 'promenade', rw: {} });
  return blocks;
}

export class RoadGraph {
  constructor() {
    const H = [], V = [];
    for (const d of DISTRICTS) {
      const x0 = d.xs[0].p, x1 = d.xs.at(-1).p, z0 = d.zs[0].p, z1 = d.zs.at(-1).p;
      for (const x of d.xs) V.push({ c: x.p, a: z0, b: z1, w: x.w });
      for (const z of d.zs) H.push({ c: z.p, a: x0, b: x1, w: z.w });
    }
    this.lines = { H, V };
    this.nodes = []; this.edges = []; this.cache = new Map();
    const index = new Map(), seen = new Set();
    const node = (x, z) => {
      const k = `${Math.round(x)},${Math.round(z)}`; let id = index.get(k);
      if (id === undefined) { id = this.nodes.length; this.nodes.push({ id, x, z, adj: [] }); index.set(k, id); }
      return id;
    };
    const link = (a, b, w) => {
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (a === b || seen.has(k)) return; seen.add(k);
      const A = this.nodes[a], B = this.nodes[b], len = Math.hypot(B.x - A.x, B.z - A.z);
      A.adj.push({ to: b, w, len }); B.adj.push({ to: a, w, len }); this.edges.push([a, b, len]);
    };
    const E = 0.5;
    for (const h of H) {
      const pts = V.filter((v) => v.c >= h.a - E && v.c <= h.b + E && h.c >= v.a - E && h.c <= v.b + E).map((v) => v.c).sort((p, q) => p - q);
      for (let k = 1; k < pts.length; k++) if (pts[k] - pts[k - 1] > 1) link(node(pts[k - 1], h.c), node(pts[k], h.c), h.w);
    }
    for (const v of V) {
      const pts = H.filter((h) => h.c >= v.a - E && h.c <= v.b + E && v.c >= h.a - E && v.c <= h.b + E).map((h) => h.c).sort((p, q) => p - q);
      for (let k = 1; k < pts.length; k++) if (pts[k] - pts[k - 1] > 1) link(node(v.c, pts[k - 1]), node(v.c, pts[k]), v.w);
    }
  }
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

