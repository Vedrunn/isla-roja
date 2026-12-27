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
import { ROADS, RAILS, spline } from './islandData.js';

/** Ground a street or a block may stand on: the island's land test when there is one (a few metres back from the water), else the height. */
const dry = (x, z) => (ground.land ? ground.land(x, z) : ground.y(x, z) > -0.35);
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
/** Streets from a to b about `step` apart, every gap its own length (±jit), widths in turn from ws, now and then an alley (5 m). */
let US = 1519; const urnd = () => ((US = (US * 16807) % 2147483647) / 2147483647);
const uneven = (a, b, step, ws, jit = 0.3, alley = 0.15) => { const out = []; let p = a, i = 0; while (p <= b + 0.01) { out.push(L(Math.round(p), urnd() < alley ? 5 : ws[i % ws.length])); p += step * (1 + (urnd() * 2 - 1) * jit); i++; } return out; };
/** Grid lines every `step` metres from a to b; `ws` gives the widths in turn. */
const lines = (a, b, step, ws) => { const out = []; let i = 0; for (let p = a; p <= b + 0.01; p += step, i++) out.push(L(p, ws[i % ws.length])); return out; };

// Big avenues: polylines with a width. `median` gets a palm-lined strip down the middle.
export const AVENUES = [
  { id: 'malecon', name: 'MALECÓN', w: 16, malecon: true, pts: PP([[-10, 323], [60, 311], [120, 297], [172, 281], [214, 259], [252, 238], [286, 222], [312, 212]]) },
  { id: 'puerto', name: 'AV. DEL PUERTO', w: 14, pts: PP([[312, 212], [345, 224], [372, 241], [405, 259], [442, 277], [482, 296], [520, 319], [545, 349], [556, 391], [562, 441], [570, 496], [576, 546], [568, 591], [562, 630]]) },
  { id: 'prado', name: 'PASEO DEL PRADO', w: 18, median: true, pts: PP([[312, 212], [306, 232], [297, 285], [290, 345], [285, 405], [288, 460], [296, 515], [300, 560], [298, 610], [296, 630]]) },
  { id: 'sur', name: 'AV. DE BÉLGICA', w: 14, pts: PP([[-10, 600], [296, 600], [562, 600]]) },
  { id: 'oeste', name: 'CALLE SAN LÁZARO', w: 12, pts: PP([[-10, 323], [-10, 600]]) },
  // where the old city wall ran: the seam between Habana Vieja's two grids, which meet it each at its own angle
  { id: 'muralla', name: 'CALLE MURALLA', w: 10, pts: PP([[308, 425], [556, 440]]) },
];

// Districts: a grid (origin + angle, lines in local coordinates) clipped to a convex polygon whose edges are avenues.
// `edgeW[i]` is the width of the avenue along the edge from vertex i to i+1. `merge` points take out two grid lines so
// that one big block (a hospital, say) fits there.
export const DISTRICTS = [
  // Habana Vieja: the narrow streets inside the old wall, on two grids that never quite line up (the north one round the Plaza de
  // Armas and the cathedral, the south one round the Plaza Vieja), blocks of every size, the odd alley, the edges filled to the avenues.
  {
    id: 'vieja', name: 'HABANA VIEJA', style: 'vieja', island: true, origin: P(440, 340), angle: -0.33,
    xs: [V(-260, 18), ...uneven(-230, 230, 37, [9, 8, 10], 0.3, 0.06), V(260, 12)],
    zs: [V(-200, 16), ...uneven(-170, 170, 33, [9, 10, 8], 0.3, 0.06), V(200, 14)],
    poly: PP([[312, 238], [405, 264], [495, 307], [538, 347], [554, 420], [556, 440], [308, 425]]), edgeW: [14, 14, 14, 14, 14, 10, 18],
    special: { at: [[P(335, 300), 'bacardi'], [P(372, 262), 'park'], [P(402, 254), 'fuerza'], [P(492, 342), 'cathedral'], [P(545, 418), 'plaza'], [P(350, 255), 'park'], [P(470, 380), 'gunshop'], [P(440, 300), 'plaza'], [P(520, 395), 'park']] },
  },
  {
    id: 'vieja-sur', name: 'HABANA VIEJA', style: 'vieja', island: true, origin: P(440, 515), angle: -0.19,
    xs: [V(-230, 18), ...uneven(-200, 200, 39, [9, 10, 8], 0.3, 0.06), V(230, 12)],
    zs: [V(-150, 16), ...uneven(-120, 120, 34, [10, 8, 9], 0.3, 0.06), V(150, 14)],
    poly: PP([[308, 425], [556, 440], [563, 500], [568, 555], [556, 596], [304, 596]]), edgeW: [10, 14, 14, 14, 14, 18],
    special: { at: [[P(517, 470), 'plaza'], [P(395, 525), 'park'], [P(470, 565), 'plaza']] },
  },
  // Centro Habana: the long dense streets west of the Prado, block after block of tenements with porches, the spacing never even.
  {
    id: 'centro', name: 'CENTRO HABANA', style: 'habana', island: true, origin: P(150, 440), angle: 0.09,
    xs: [V(-200, 12), ...uneven(-175, 175, 42, [10, 11, 14], 0.28, 0.05), V(200, 18)],
    zs: [V(-250, 16), ...uneven(-225, 195, 37, [10, 14, 10], 0.28, 0.05), V(220, 14)],
    poly: PP([[-4, 326], [292, 240], [296, 596], [-4, 596]]), edgeW: [16, 18, 14, 12],
    merge: [P(70, 395)],
    special: { at: [[P(70, 395), 'hospital'], [P(292, 497), 'capitol'], [P(250, 442), 'teatro'], [P(250, 414), 'telegrafo'], [P(277, 445), 'park'], [P(270, 573), 'park'], [P(200, 520), 'plaza'], [P(120, 350), 'park'], [P(55, 520), 'plaza'], [P(175, 465), 'park']] },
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

/** Do two convex polygons overlap, with `gap` metres kept between them? (separating axes) */
function polysOverlap(A, B, gap) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length], l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of A) { const v = x * nx + z * nz; a0 = Math.min(a0, v); a1 = Math.max(a1, v); }
    for (const [x, z] of B) { const v = x * nx + z * nz; b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
    if (a1 + gap <= b0 || b1 + gap <= a0) return false;
  }
  return true;
}
/**
 * The ground a grid leaves bare along the slanting edges of its patch (where it meets a calzada at an angle): filled with blocks
 * turned to the calzada itself, as the houses along a real calzada face it whatever the streets behind them do. Each is fitted
 * between the calzada and the grid's own blocks, a street's width clear of them.
 */
/** A block near a town's ragged edge: inside it, and in the last 90 m only now and then, so the houses thin out into the fields. */
function townEdgeKeeps(trim, corners, cx, cz) {
  if (!corners.every(([x, z]) => trim(x, z) > 3)) return false;
  const m = trim(cx, cz); if (m > 90) return true;
  let h = Math.imul(Math.round(cx) * 73856093 ^ Math.round(cz) * 19349663, 2654435761); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296 < 0.3 + (0.7 * m) / 90;
}
function fringe(d, W, margins, found, segments) {
  let r = 0; for (const ch of d.id) r = (r * 31 + ch.charCodeAt(0)) % 2147483647; r = r || 7;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const n = d.poly.length, own = found.map((b) => b.poly), made = [];
  for (let e = 0; e < n; e++) {
    const p = d.poly[e], q = d.poly[(e + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 24) continue;
    const ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len;
    // the inward side of this edge
    const [cx0, cz0] = [d.poly.reduce((s, v) => s + v[0], 0) / n, d.poly.reduce((s, v) => s + v[1], 0) / n];
    let nx = -uz, nz = ux; if ((cx0 - p[0]) * nx + (cz0 - p[1]) * nz < 0) { nx = -nx; nz = -nz; }
    const m = margins[e] + 0.6;
    // the streets near this edge, its own grid's included: the stubs past the grid run out through this band, and a block laid
    // across one would stand on the road. A block that would reach one is made shorter to stop at it instead.
    const bx0 = Math.min(p[0], q[0]) - 50, bx1 = Math.max(p[0], q[0]) + 50, bz0 = Math.min(p[1], q[1]) - 50, bz1 = Math.max(p[1], q[1]) + 50;
    const near = segments.filter((s) => Math.max(s.a[0], s.b[0]) > bx0 && Math.min(s.a[0], s.b[0]) < bx1 && Math.max(s.a[1], s.b[1]) > bz0 && Math.min(s.a[1], s.b[1]) < bz1);
    for (let t = 6; t < len - 14; ) {
      const wAlong = 15 + rnd() * 22;
      let placed = false;
      for (const deep of [30, 24, 18, 13, 10]) {
        const a0 = t;
        for (let a1 = Math.min(len - 6, t + wAlong); a1 - a0 >= 12 && !placed; a1 -= 3) {
          const P = [[a0, m], [a1, m], [a1, m + deep], [a0, m + deep]].map(([s, o]) => [p[0] + ux * s + nx * o, p[1] + uz * s + nz * o]);
          if (!P.every(([x, z]) => polyInside(d.poly, x, z, margins))) continue;
          if (!P.every(([x, z]) => dry(x, z))) continue;
          if (d.trim && !townEdgeKeeps(d.trim, P, P.reduce((s, v) => s + v[0], 0) / 4, P.reduce((s, v) => s + v[1], 0) / 4)) continue;
          if ([...own, ...made].some((B) => polysOverlap(P, B, 5.5))) continue;
          const cx = P.reduce((s, v) => s + v[0], 0) / 4, cz = P.reduce((s, v) => s + v[1], 0) / 4, a = Math.atan2(-uz, ux), F = frameOf(cx, cz, a), hw = (a1 - a0) / 2, hd = deep / 2;
          if (near.some((s) => segmentNearRect(toLocal(F, ...s.a), toLocal(F, ...s.b), hw, hd, s.w / 2 - 0.5))) continue;
          const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => toWorld(F, x, z));
          made.push(corners);
          found.push({ id: `${d.id}:f${e},${Math.round(t)}`, district: d.id, style: d.style, low: !!d.low, villas: !!d.villas, kind: 'normal', ...F, hw, hd, rw: { w: 6, e: 6, n: 6, s: 6 }, poly: corners,
            x0: Math.min(...corners.map((c) => c[0])), x1: Math.max(...corners.map((c) => c[0])), z0: Math.min(...corners.map((c) => c[1])), z1: Math.max(...corners.map((c) => c[1])) });
          t = a1 + 5.5 + rnd() * 3; placed = true;
        }
        if (placed) break;
      }
      if (!placed) t += 4;
    }
  }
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
  const landPieces = (p, q, trim) => { // the stretches of a street that are on dry land (and inside its town's edge)
    const out = [], len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(len / 6)); let a0 = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t, ok = dry(x, z) && (!trim || trim(x, z) > -6);
      if (ok && a0 === null) a0 = [x, z]; if ((!ok || k === n) && a0 !== null) { const e = ok ? [x, z] : [p[0] + (q[0] - p[0]) * ((k - 1) / n), p[1] + (q[1] - p[1]) * ((k - 1) / n)]; if (Math.hypot(e[0] - a0[0], e[1] - a0[1]) > 24) out.push([a0, e]); a0 = null; }
    }
    return out;
  };
  for (const av of AVENUES) for (let i = 0; i < av.pts.length - 1; i++) {
    const parts = av.island ? landPieces(av.pts[i], av.pts[i + 1], av.trim) : [[av.pts[i], av.pts[i + 1]]];
    for (const [a, b] of parts) segments.push({ a, b, w: av.w, median: !!av.median, name: av.name, owner: 'avenue', style: 'avenue', malecon: !!av.malecon });
  }
  for (const d of districts) {
    const W = rotor(d.origin, d.angle), xr = [d.xs[0].p - 40, d.xs.at(-1).p + 40], zr = [d.zs[0].p - 40, d.zs.at(-1).p + 40];
    const onLand = (x, z) => dry(x, z) && (!d.trim || d.trim(x, z) > -6);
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
  }
  // the island's highways and railways run through the towns: no block may stand on them (they are not streets of the plan)
  const corridors = [];
  for (const r of [...ROADS, ...RAILS]) {
    if (r.m) continue; const P = spline(r.pts, 0.02).map(([x, z]) => [x * 1000, z * 1000]), w = (r.w || (r.gauge === 'narrow' ? 3.2 : 4.4)) + 8;
    for (let i = 0; i < P.length - 1; i++) corridors.push({ a: P[i], b: P[i + 1], w, owner: 'corridor' });
  }
  for (const d of districts) {
    const W = rotor(d.origin, d.angle), margins = d.edgeW.map((w) => w / 2 - 0.3), found = [];
    const px = d.poly.map((p) => p[0]), pz = d.poly.map((p) => p[1]), bx0 = Math.min(...px) - 60, bx1 = Math.max(...px) + 60, bz0 = Math.min(...pz) - 60, bz1 = Math.max(...pz) + 60;
    const blockers = d.island ? [...segments, ...corridors.filter((s) => Math.max(s.a[0], s.b[0]) > bx0 && Math.min(s.a[0], s.b[0]) < bx1 && Math.max(s.a[1], s.b[1]) > bz0 && Math.min(s.a[1], s.b[1]) < bz1)] : segments;
    const inP = (x, z) => { const [wx, wz] = W(x, z); return polyInside(d.poly, wx, wz, margins); };
    const fits = (x0, x1, z0, z1) => {
      const [cx, cz] = W((x0 + x1) / 2, (z0 + z1) / 2), F = frameOf(cx, cz, d.angle), hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
      const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => toWorld(F, x, z));
      if (!corners.every(([x, z]) => polyInside(d.poly, x, z, margins))) return null;
      if (d.island && !(corners.every(([x, z]) => dry(x, z)) && dry(cx, cz))) return null; // not into the sea
      if (d.trim && !townEdgeKeeps(d.trim, corners, cx, cz)) return null; // nor out past the town's ragged edge
      // a street of another district, or a diagonal avenue, may not cut through it
      for (const s of blockers) if (s.owner !== d.id && segmentNearRect(toLocal(F, ...s.a), toLocal(F, ...s.b), hw, hd, s.w / 2 - 0.5)) return { cut: true };
      return { cx, cz, F, hw, hd, corners };
    };
    // one rectangle of the plan -> the block that stands in it (or null): cut back to the patch edge, clear of highways and railways
    const solve = (x0, x1, z0, z1) => {
      if (d.island) { // a cell cut by the patch's edge (a calzada at an angle) keeps the part of it that fits: odd-sized blocks
        for (let k = 0; k < 40; k++) {
          const o = [inP(x0, z0), inP(x1, z0), inP(x1, z1), inP(x0, z1)];
          if (o.every(Boolean) || x1 - x0 < 13 || z1 - z0 < 13) break;
          if (!o[0] || !o[3]) x0 += 1.5; if (!o[1] || !o[2]) x1 -= 1.5; if (!o[0] || !o[1]) z0 += 1.5; if (!o[2] || !o[3]) z1 -= 1.5;
        }
        if (x1 - x0 < 12 || z1 - z0 < 12) return null;
      }
      let fit = fits(x0, x1, z0, z1), r = [x0, x1, z0, z1];
      if (fit?.cut && d.island) { // a highway or railway clips it: keep the biggest piece that stays clear, not nothing
        let best = null;
        for (let side = 0; side < 4; side++) for (let k = 3; k < 60; k += 3) {
          const q = [x0 + (side === 0 ? k : 0), x1 - (side === 1 ? k : 0), z0 + (side === 2 ? k : 0), z1 - (side === 3 ? k : 0)];
          if (q[1] - q[0] < 13 || q[3] - q[2] < 13) break;
          const f = fits(...q); if (!f) break; if (f.cut) continue;
          const a = (q[1] - q[0]) * (q[3] - q[2]); if (!best || a > best.a) best = { a, q, f }; break;
        }
        if (best) { r = best.q; fit = best.f; }
      }
      return !fit || fit.cut ? null : { ...fit, area: (r[1] - r[0]) * (r[3] - r[2]) };
    };
    const push = (id, kind, fit, rw) => {
      const { F, hw, hd, corners } = fit;
      found.push({
        id, district: d.id, style: d.style, low: !!d.low, villas: !!d.villas, kind,
        ...F, hw, hd, rw, poly: corners,
        x0: Math.min(...corners.map((c) => c[0])), x1: Math.max(...corners.map((c) => c[0])), z0: Math.min(...corners.map((c) => c[1])), z1: Math.max(...corners.map((c) => c[1])),
      });
    };
    for (let i = 0; i < d.xs.length - 1; i++) for (let j = 0; j < d.zs.length - 1; j++) {
      const A = d.xs[i], B = d.xs[i + 1], C = d.zs[j], E = d.zs[j + 1];
      const x0 = A.p + A.w / 2, x1 = B.p - B.w / 2, z0 = C.p + C.w / 2, z1 = E.p - E.w / 2;
      if (x1 - x0 < 8 || z1 - z0 < 8) continue;
      const rw = { w: A.w, e: B.w, n: C.w, s: E.w }, whole = (x1 - x0) * (z1 - z0), one = solve(x0, x1, z0, z1);
      // a cell the patch edge clips badly is split by a passage into two blocks, each cut back on its own: the edge fills in steps
      if (d.island && (!one || one.area < whole * 0.7) && Math.max(x1 - x0, z1 - z0) > 34) {
        const alongX = x1 - x0 >= z1 - z0, mid = alongX ? (x0 + x1) / 2 : (z0 + z1) / 2, g = 3;
        const halves = alongX ? [[x0, mid - g, z0, z1], [mid + g, x1, z0, z1]] : [[x0, x1, z0, mid - g], [x0, x1, mid + g, z1]];
        const two = halves.map((h) => solve(...h)), sum = two.reduce((s, h) => s + (h ? h.area : 0), 0);
        if (sum > (one ? one.area : 0) * 1.15) {
          two.forEach((h, k) => { if (h) push(`${d.id}:${i},${j}${'ab'[k]}`, 'normal', h, alongX ? { ...rw, [k ? 'w' : 'e']: 6 } : { ...rw, [k ? 'n' : 's']: 6 }); });
          continue;
        }
      }
      if (one) push(`${d.id}:${i},${j}`, d.special[`${i},${j}`] || 'normal', one, rw);
    }
    // landmarks of rotated districts are placed by position instead of grid index
    for (const [[x, z], kind] of d.special.at || []) {
      let best = null, bd = kind === 'hospital' ? 60 : 45;
      for (const b of found) { const dd = Math.hypot(b.cx - x, b.cz - z); if (b.kind !== 'normal') continue; if (kind === 'hospital' ? dd < 60 && (!best || b.hw * b.hd > best.hw * best.hd) : dd < bd) { bd = dd; best = b; } }
      if (best) best.kind = kind;
    }
    if (d.island) fringe(d, W, margins, found, blockers);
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
      if (b.prop?.gone) continue;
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
/**
 * Circle vs every box nearby → [{nx,nz,pen}] (normal points out of the box). A box marked `air` is over one's head (the floors above a shop one can
 * walk into, shops.js): walked under, and met only by what asks for `all` (cars and helicopters).
 */
export function circleContacts(grid, x, z, r, out, all = false) {
  out.length = 0;
  grid.query(x - r, z - r, x + r, z + r, qa);
  for (const b of qa) {
    if ((b.air && !all) || b.prop?.gone) continue;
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
/** 3D segment vs boxes (y from 0..h, or from their own base y0 for what is overhead). Returns first hit fraction in [0,1]; 1 = clear. `low`: a shop's counters and furniture count too (the camera). */
export function raycast(grid, ax, ay, az, bx, by, bz, low = false) {
  const dx = bx - ax, dy = by - ay, dz = bz - az; let best = 1;
  grid.query(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), qb);
  for (const b of qb) {
    if (b.small && !(low && b.low)) continue;
    const ox = ax - b.cx, oz = az - b.cz, lax = ox * b.c - oz * b.s, laz = ox * b.s + oz * b.c, ldx = dx * b.c - dz * b.s, ldz = dx * b.s + dz * b.c;
    tr[0] = 0; tr[1] = 1;
    if (slab(lax, ldx, -b.hx, b.hx) && slab(laz, ldz, -b.hz, b.hz) && slab(ay, dy, b.y0 || 0, b.h) && tr[0] < best) best = tr[0];
  }
  return best;
}
export const lineOfSight = (grid, ax, az, bx, bz) => raycast(grid, ax, 1.6, az, bx, 1.6, bz) >= 0.999;

// ---------------------------------------------------------------- road graph
export class RoadGraph {
  /** The street edges whose middle lies between min and max metres from (x, z) (a 100 m grid, rebuilt when edges are added). */
  edgesNear(x, z, min, max, out = []) {
    const C = 100;
    if (!this.ecell || this.ecellN !== this.edges.length) {
      this.ecell = new Map(); this.ecellN = this.edges.length;
      for (const e of this.edges) { const A = this.nodes[e[0]], B = this.nodes[e[1]], k = Math.floor((A.x + B.x) / 2 / C) * 65536 + Math.floor((A.z + B.z) / 2 / C); (this.ecell.get(k) || this.ecell.set(k, []).get(k)).push(e); }
    }
    out.length = 0; const r = Math.ceil(max / C);
    for (let gx = Math.floor(x / C) - r; gx <= Math.floor(x / C) + r; gx++) for (let gz = Math.floor(z / C) - r; gz <= Math.floor(z / C) + r; gz++)
      for (const e of this.ecell.get(gx * 65536 + gz) || []) {
        const A = this.nodes[e[0]], B = this.nodes[e[1]], d = Math.hypot((A.x + B.x) / 2 - x, (A.z + B.z) / 2 - z);
        if (d >= min && d <= max) out.push(e);
      }
    return out;
  }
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
    // (a binary heap of [node, distance]: the police ask for a new goal every second or so, and the plain search over all the crossings took 10 ms each)
    const N = this.nodes.length; d = new Float32Array(N).fill(Infinity); d[goal] = 0;
    const id = [goal], key = [0];
    while (id.length) {
      const u = id[0], best = key[0], li = id.pop(), lk = key.pop(), n = id.length;
      if (n) { // the last one down from the top
        let i = 0;
        for (;;) { let m = i * 2 + 1; if (m >= n) break; if (m + 1 < n && key[m + 1] < key[m]) m++; if (key[m] >= lk) break; id[i] = id[m]; key[i] = key[m]; i = m; }
        id[i] = li; key[i] = lk;
      }
      if (best > d[u] + 1e-3) continue; // (a shorter way was found since)
      for (const e of this.nodes[u].adj) {
        const v = best + e.len; if (v >= d[e.to] - 1e-4) continue;
        d[e.to] = v; let i = id.length; id.push(e.to); key.push(v);
        while (i > 0) { const q = (i - 1) >> 1; if (key[q] <= v) break; id[i] = id[q]; key[i] = key[q]; i = q; }
        id[i] = e.to; key[i] = v;
      }
    }
    this.cache.set(goal, d); return d;
  }
}

// ---------------------------------------------------------------- names other modules share with the old street plan
// The new island map has no separate Almendares channel or sea-wall line of its own here (its rivers are carved into the island's
// ground, the old city keeps its walls): river.js, outskirts.js and city.js find empty lists and build nothing for them.
export const RIVER_W = 26;
export const RIVER = [];
export const BRIDGES = [];
export const onBridge = () => false;
export const riverDist = () => Infinity;
export const SEAWALL_PTS = [];
export const SEAWALL_Z = 320;
/** The polyline moved `d` metres to its right (x east, z south: right of the way along it). */
export function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [p[0] - (dz / l) * d, p[1] + (dx / l) * d];
  });
}
