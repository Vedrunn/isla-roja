// World: the street plan, collision grid and road graph. Meshes live in city.js.
//
// The plan is traced from a map of central Havana (Castillo de la Punta, the Malecón curving round to it, the Prado, the
// harbour avenue along the bay, Habana Vieja's tilted grid, Centro Habana and Chinatown to the west). Coordinates are
// written as map pixels (x east, y south, 848 × 623) and turned into metres by P(): one pixel is one metre.
//
// The plan is a set of districts, each a street grid of its own orientation clipped to the shape between the big
// avenues, plus the avenues themselves. Blocks are rotated rectangles; the road graph is built from every street segment
// wherever they cross, so any angle works.

import { ground } from './ground.js';
export const SIDEWALK = 2.6;
export const P = (x, y) => [x - 424, y - 330];
const PP = (pts) => pts.map(([x, y]) => P(x, y));

// The shore of the mainland, west to east along the Malecón, round the Punta and down the harbour. Land is on the right.
export const COAST = PP([[-10, 308], [60, 297], [120, 283], [170, 268], [215, 245], [255, 222], [290, 205], [312, 194], [335, 200], [352, 214], [372, 232], [402, 248], [440, 265],
  [480, 283], [520, 305], [548, 335], [566, 380], [572, 430], [580, 490], [588, 545], [580, 590], [572, 640]]);
export const LAND = [...COAST, ...PP([[-10, 640]])];
// The far side of the harbour: La Cabaña, Casablanca, Cristo (scenery)
export const FAR_SHORE = PP([[395, 125], [430, 105], [470, 70], [520, 40], [580, 0], [640, -30], [900, -30], [900, 330], [745, 326], [700, 305], [655, 285], [600, 262], [550, 238], [495, 212], [450, 192], [415, 170], [398, 148]]);
export const BOUNDS = { minX: -440, maxX: 480, minZ: -380, maxZ: 320 };
export const WORLD = { x0: -424, z1: 293 }; // west and south edges of the playable map

// Places the missions and the map refer to: [x, z, heading], moved onto the nearest street when the graph exists.
export const ANCHORS = Object.fromEntries(Object.entries({
  safe: [468, 436], capitolio: [292, 500], catedral: [495, 350], plazaVieja: [516, 462], plazaArmas: [372, 275], malecon1: [140, 292], malecon0: [22, 320], punta: [325, 218],
  fraternidad: [272, 585], chinatown: [120, 505], neptuno: [150, 430], muelle: [566, 450], almacen: [570, 560], ferry: [616, 517], parqueCentral: [292, 440],
}).map(([k, [x, y]]) => [k, [...P(x, y), 0]]));

const L = (p, w = 7, o = {}) => ({ p, w, ...o });
const V = (p, w) => ({ p, w, virtual: true }); // a boundary avenue: spaces the blocks, draws no street of its own
/** Grid lines every `step` metres from a to b; `ws` gives the widths in turn. */
const lines = (a, b, step, ws) => { const out = []; let i = 0; for (let p = a; p <= b + 0.01; p += step, i++) out.push(L(p, ws[i % ws.length])); return out; };

// Big avenues: polylines with a width. `median` gets a palm-lined strip down the middle.
export const AVENUES = [
  { id: 'malecon', name: 'MALECÓN', w: 16, malecon: true, pts: PP([[-10, 323], [60, 311], [120, 297], [172, 281], [214, 259], [252, 238], [286, 222], [312, 212]]) },
  { id: 'puerto', name: 'AV. DEL PUERTO', w: 14, pts: PP([[312, 212], [345, 224], [372, 241], [405, 259], [442, 277], [482, 296], [520, 319], [545, 349], [556, 391], [562, 441], [570, 496], [576, 546], [568, 591], [562, 630]]) },
  { id: 'prado', name: 'PASEO DEL PRADO', w: 18, median: true, pts: PP([[312, 212], [306, 232], [297, 285], [290, 345], [285, 405], [288, 460], [296, 515], [300, 560], [298, 610], [296, 630]]) },
  { id: 'sur', name: 'AV. DE BÉLGICA', w: 14, pts: PP([[-10, 600], [296, 600], [562, 600]]) },
  { id: 'oeste', name: 'CALLE SAN LÁZARO', w: 12, pts: PP([[-10, 323], [-10, 600]]) },
];

// Districts: a grid (origin + angle, lines in local coordinates) clipped to a convex polygon whose edges are avenues.
// `edgeW[i]` is the width of the avenue along the edge from vertex i to i+1. `merge` points take out two grid lines so
// that one big block (a hospital, say) fits there.
export const DISTRICTS = [
  {
    id: 'vieja', name: 'HABANA VIEJA', style: 'vieja', origin: P(450, 430), angle: -0.26,
    xs: [V(-330, 18), ...lines(-300, 300, 28, [7, 7, 8]), V(330, 12)],
    zs: [V(-330, 16), ...lines(-300, 300, 24, [7, 7, 8]), V(330, 14)],
    poly: PP([[312, 238], [405, 264], [495, 307], [538, 347], [554, 420], [563, 500], [568, 555], [556, 596], [304, 596]]), edgeW: [14, 14, 14, 14, 14, 14, 14, 14, 18],
    special: { at: [[P(335, 300), 'bacardi'], [P(372, 262), 'park'], [P(402, 254), 'fuerza'], [P(492, 342), 'cathedral'], [P(517, 470), 'plaza'], [P(545, 418), 'plaza'], [P(350, 255), 'park'], [P(470, 380), 'gunshop']] },
  },
  {
    id: 'centro', name: 'CENTRO HABANA', style: 'habana', origin: P(150, 440), angle: 0.09,
    xs: [V(-200, 12), ...lines(-170, 170, 30, [8, 8, 12]), V(200, 18)],
    zs: [V(-250, 16), ...lines(-220, 190, 26, [8, 12, 8]), V(220, 14)],
    poly: PP([[-4, 326], [292, 240], [296, 596], [-4, 596]]), edgeW: [16, 18, 14, 12],
    merge: [P(70, 395)],
    special: { at: [[P(70, 395), 'hospital'], [P(292, 497), 'capitol'], [P(250, 442), 'teatro'], [P(277, 445), 'park'], [P(270, 573), 'park'], [P(200, 520), 'plaza']] },
  },
];

/** Districts added by the island (Trinidad, Santiago, the Havana suburbs): same format as DISTRICTS. */
export const EXTRA = [];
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
  const districts = [...DISTRICTS, ...EXTRA].map((d) => {
    if (!d.merge) return d;
    const F = frameOf(d.origin[0], d.origin[1], d.angle); let xs = d.xs, zs = d.zs;
    for (const [x, z] of d.merge) {
      const [lx, lz] = toLocal(F, x, z), near = (list, v) => list.reduce((b, l) => (!l.virtual && (!b || Math.abs(l.p - v) < Math.abs(b.p - v)) ? l : b), null);
      const a = near(xs, lx), c = near(zs, lz); xs = xs.filter((l) => l !== a); zs = zs.filter((l) => l !== c);
    }
    return { ...d, xs, zs };
  });
  for (const av of AVENUES) for (let i = 0; i < av.pts.length - 1; i++) segments.push({ a: av.pts[i], b: av.pts[i + 1], w: av.w, median: !!av.median, name: av.name, owner: 'avenue', style: 'avenue', malecon: !!av.malecon });
  for (const d of districts) {
    const W = rotor(d.origin, d.angle), xr = [d.xs[0].p - 40, d.xs.at(-1).p + 40], zr = [d.zs[0].p - 40, d.zs.at(-1).p + 40];
    const onLand = (x, z) => ground.y(x, z) > -0.35;
    const pieces = (p, q) => { // the stretches of a street that are on dry land
      if (!d.island) return [[p, q]];
      const out = [], len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(len / 6)); let a0 = null;
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t, ok = onLand(x, z);
        if (ok && a0 === null) a0 = [x, z]; if ((!ok || k === n) && a0 !== null) { const e = ok ? [x, z] : [p[0] + (q[0] - p[0]) * ((k - 1) / n), p[1] + (q[1] - p[1]) * ((k - 1) / n)]; if (Math.hypot(e[0] - a0[0], e[1] - a0[1]) > 24) out.push([a0, e]); a0 = null; }
      }
      return out;
    };
    for (const line of d.xs) if (!line.virtual) { const s = clipSegment(W(line.p, zr[0]), W(line.p, zr[1]), d.poly); if (s) for (const [pa, pb] of pieces(s[0], s[1])) segments.push({ a: pa, b: pb, w: line.w, median: !!line.median, name: line.name, owner: d.id, style: d.style }); }
    for (const line of d.zs) if (!line.virtual) { const s = clipSegment(W(xr[0], line.p), W(xr[1], line.p), d.poly); if (s) for (const [pa, pb] of pieces(s[0], s[1])) segments.push({ a: pa, b: pb, w: line.w, median: !!line.median, name: line.name, owner: d.id, style: d.style }); }
  }
  // a street that stops short of the avenue it belongs to (the district outline is only a rough chord) is carried on to meet it
  const avenues = segments.filter((s) => s.owner === 'avenue');
  for (const s of segments) {
    if (s.owner === 'avenue') continue;
    for (const end of ['a', 'b']) {
      const p = s[end], q = s[end === 'a' ? 'b' : 'a'], dx = p[0] - q[0], dz = p[1] - q[1], len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
      let best = null;
      for (const av of avenues) {
        const ex = av.b[0] - av.a[0], ez = av.b[1] - av.a[1], den = ux * ez - uz * ex;
        if (Math.abs(den) < 1e-6) continue;
        const rx = av.a[0] - p[0], rz = av.a[1] - p[1], t = (rx * ez - rz * ex) / den, v = (rx * uz - rz * ux) / den;
        if (v < -0.02 || v > 1.02 || Math.abs(t) > 30) continue;
        if (!best || Math.abs(t) < Math.abs(best)) best = t;
      }
      if (best !== null && Math.abs(best) > 0.5) { s[end] = [p[0] + ux * best, p[1] + uz * best]; }
    }
  }  for (const d of districts) {
    const W = rotor(d.origin, d.angle), margins = d.edgeW.map((w) => w / 2 - 0.3), found = [];
    for (let i = 0; i < d.xs.length - 1; i++) for (let j = 0; j < d.zs.length - 1; j++) {
      const A = d.xs[i], B = d.xs[i + 1], C = d.zs[j], E = d.zs[j + 1];
      const x0 = A.p + A.w / 2, x1 = B.p - B.w / 2, z0 = C.p + C.w / 2, z1 = E.p - E.w / 2;
      if (x1 - x0 < 8 || z1 - z0 < 8) continue;
      const [cx, cz] = W((x0 + x1) / 2, (z0 + z1) / 2), F = frameOf(cx, cz, d.angle), hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
      const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => toWorld(F, x, z));
      if (!corners.every(([x, z]) => polyInside(d.poly, x, z, margins))) continue;
      if (d.island && !(corners.every(([x, z]) => ground.y(x, z) > -0.35) && ground.y(cx, cz) > -0.35)) continue; // not into the sea
      // a street of another district, or a diagonal avenue, may not cut through it
      let cut = false;
      for (const s of segments) {
        if (s.owner === d.id) continue;
        if (segmentNearRect(toLocal(F, ...s.a), toLocal(F, ...s.b), hw, hd, s.w / 2 - 0.5)) { cut = true; break; }
      }
      if (cut) continue;
      found.push({
        id: `${d.id}:${i},${j}`, district: d.id, style: d.style, low: !!d.low, kind: d.special[`${i},${j}`] || 'normal',
        ...F, hw, hd, rw: { w: A.w, e: B.w, n: C.w, s: E.w }, poly: corners,
        x0: Math.min(...corners.map((c) => c[0])), x1: Math.max(...corners.map((c) => c[0])), z0: Math.min(...corners.map((c) => c[1])), z1: Math.max(...corners.map((c) => c[1])),
      });
    }
    // landmarks of rotated districts are placed by position instead of grid index
    for (const [[x, z], kind] of d.special.at || []) {
      let best = null, bd = kind === 'hospital' ? 60 : 45;
      for (const b of found) { const dd = Math.hypot(b.cx - x, b.cz - z); if (b.kind !== 'normal') continue; if (kind === 'hospital' ? dd < 60 && (!best || b.hw * b.hd > best.hw * best.hd) : dd < bd) { bd = dd; best = b; } }
      if (best) best.kind = kind;
    }
    blocks.push(...found);
  }
  return { segments, blocks, districts };
}

/** Ray-casting point-in-polygon for any polygon (the coast is not convex). */
export function pointInPoly(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Move every anchor onto the nearest street and turn it along that street (the ferry pier stays where it is). */
export function snapAnchors(graph) {
  for (const [name, a] of Object.entries(ANCHORS)) {
    if (name === 'ferry') continue;
    let best = null, bd = Infinity;
    for (const [i, j] of graph.edges) {
      const A = graph.nodes[i], B = graph.nodes[j], ex = B.x - A.x, ez = B.z - A.z, t = Math.max(0, Math.min(1, ((a[0] - A.x) * ex + (a[1] - A.z) * ez) / (ex * ex + ez * ez)));
      const px = A.x + ex * t, pz = A.z + ez * t, d = (px - a[0]) ** 2 + (pz - a[1]) ** 2;
      if (d < bd) { bd = d; best = [px, pz, Math.atan2(ex, ez)]; }
    }
    if (best) { a[0] = best[0]; a[1] = best[1]; a[2] = best[2]; }
  }
}
export function districtAt(x, z) {
  for (const d of DISTRICTS) if (polyInside(d.poly, x, z)) return d.name;
  for (const d of EXTRA) if (polyInside(d.poly, x, z)) return d.name;
  if (!pointInPoly(LAND, x, z)) return z < -100 ? 'STRAITS OF FLORIDA' : 'HAVANA HARBOUR';
  return 'HAVANA';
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
      if (Math.abs(lx) > b.hx || Math.abs(lz) > b.hz) continue;
      if (b.rc) { // rounded corners (a sidewalk's kerb curving round onto the next street): outside the curve is the road
        const r = b.rc[lz < 0 ? (lx < 0 ? 0 : 1) : (lx < 0 ? 3 : 2)], ex = Math.abs(lx) - (b.hx - r), ez = Math.abs(lz) - (b.hz - r);
        if (ex > 0 && ez > 0 && ex * ex + ez * ez > r * r) continue;
      }
      return b;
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
    out.push({ nx: nlx * b.c + nlz * b.s, nz: -nlx * b.s + nlz * b.c, pen, box: b }); // local normal back to world (and what was hit)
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
