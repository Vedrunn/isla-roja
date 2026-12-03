// World: the street plan of greater Havana, the collision grid and the road graph. Meshes live in city.js.
//
// Havana is a whole city to drive across, laid out the way the real one grew. Habana Vieja's crooked lanes by the harbour, the
// dense grid of Centro Habana, Vedado's leafy blocks turned to the sea, Miramar's villas across the Río Almendares, the Plaza de
// la Revolución, Cerro, Santos Suárez, Luyanó and the docks: each district is a street grid of its own, at its own angle. They are
// stitched together by the calzadas that fan out from the Parque de la Fraternidad, by the Malecón along the sea, and by a ring
// road round the south of the city that the island's highways run into. Four bridges cross the river.
//
// A district is a grid (origin + angle, lines in local coordinates, a little irregular) clipped to a polygon traced along the
// avenues that bound it. Some neighbouring blocks are joined, so streets stop at T-junctions and blocks come in different sizes.
// A block that an avenue cuts through is trimmed back to the biggest rectangle that still fits, and the triangle left over
// (`wedge`) becomes a little paved square. Coordinates are game metres: x east, z south (the sea is north).

import { ground } from './ground.js';
export const SIDEWALK = 2.6;
export const P = (x, y) => [x - 424, y - 330];
const PP = (pts) => pts.map(([x, y]) => P(x, y));

// ---------------------------------------------------------------- the shore
// The old map's shore, west to east along the Malecón, round the Punta and down the harbour. Land is on the right.
export const COAST = PP([[-10, 308], [60, 297], [120, 283], [170, 268], [215, 245], [255, 222], [290, 205], [312, 194], [335, 200], [352, 214], [372, 232], [402, 248], [440, 265],
  [480, 283], [520, 305], [548, 335], [566, 380], [572, 430], [580, 490], [588, 545], [580, 590], [572, 640]]);
export const LAND = [...COAST, ...PP([[-10, 640]])];
// The far side of the harbour: La Cabaña, Casablanca, Cristo (scenery)
export const FAR_SHORE = PP([[395, 125], [430, 105], [470, 70], [520, 40], [580, 0], [640, -30], [900, -30], [900, 330], [745, 326], [700, 305], [655, 285], [600, 262], [550, 238], [495, 212], [450, 192], [415, 170], [398, 148]]);
/** The printed city plan (hud.js): the whole of the city. */
export const BOUNDS = { minX: -2120, maxX: 480, minZ: -380, maxZ: 1130 };
export const WORLD = { x0: -2100, z1: 1100 };

// West of the old map the shore is the island's (sampled from its height map every 25 m), west to east.
const WEST_SHORE = [[-2075, 188], [-2050, 178], [-2025, 172], [-2000, 158], [-1975, 146], [-1950, 136], [-1925, 136], [-1900, 120], [-1875, 116], [-1850, 104], [-1825, 94], [-1800, 88],
  [-1775, 84], [-1750, 68], [-1725, 62], [-1700, 52], [-1675, 36], [-1650, 16], [-1625, 4], [-1600, -6], [-1575, -22], [-1550, -32], [-1525, -54], [-1500, -64], [-1475, -80],
  [-1450, -90], [-1425, -90], [-1400, -96], [-1375, -96], [-1350, -90], [-1325, -80], [-1300, -80], [-1275, -74], [-1250, -80], [-1225, -70], [-1200, -54], [-1175, -54],
  [-1150, -48], [-1125, -58], [-1100, -58], [-1075, -58], [-1050, -58], [-1025, -58], [-1000, -58], [-975, -58], [-950, -54], [-925, -54], [-900, -54], [-875, -48], [-850, -48],
  [-825, -48], [-800, -54], [-775, -48], [-750, -48], [-725, -48], [-700, -38], [-675, -38], [-650, -38], [-625, -32], [-600, -32], [-575, -32], [-550, -28], [-525, -28],
  [-500, -28], [-475, -22], [-450, -22], [-434, -22]];

// ---------------------------------------------------------------- geometry helpers
/** Catmull-Rom through the points, a point about every `step` metres. */
export function curve(pts, step = 16) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t, f = (a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts.at(-1).slice());
  return out;
}
const smooth = (pts, n = 2, passes = 2) => {
  let a = pts;
  for (let p = 0; p < passes; p++) a = a.map((q, i) => { if (i === 0 || i === a.length - 1) return q; let x = 0, z = 0, c = 0; for (let k = -n; k <= n; k++) { const r = a[Math.max(0, Math.min(a.length - 1, i + k))]; x += r[0]; z += r[1]; c++; } return [x / c, z / c]; });
  return a;
};
/** The polyline moved `d` metres to its right (x east, z south: right of the way along it). */
export function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [p[0] - (dz / l) * d, p[1] + (dx / l) * d];
  });
}
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** Where segments a→b and c→d cross: [t on ab, u on cd] or null. */
function cross(a, b, c, d) {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qx = c[0] - a[0], qz = c[1] - a[1];
  return [(qx * sz - qz * sx) / den, (qx * rz - qz * rx) / den];
}
const mulberry = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hashStr = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

export const frameOf = (cx, cz, a) => ({ cx, cz, a, c: Math.cos(a), s: Math.sin(a) });
/** Local → world for a frame (rotation about Y, then translation). */
export const toWorld = (F, x, z) => [F.cx + x * F.c + z * F.s, F.cz - x * F.s + z * F.c];
export const toLocal = (F, x, z) => { const dx = x - F.cx, dz = z - F.cz; return [dx * F.c - dz * F.s, dx * F.s + dz * F.c]; };

/** Ray-casting point-in-polygon for any polygon. */
export function pointInPoly(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
/** The stretches of segment p→q inside a polygon (any shape): [[a, b], ...]. */
function clipToPoly(p, q, poly) {
  const ts = [0, 1];
  for (let i = 0; i < poly.length; i++) { const c = cross(p, q, poly[i], poly[(i + 1) % poly.length]); if (c && c[0] > 0 && c[0] < 1 && c[1] >= 0 && c[1] <= 1) ts.push(c[0]); }
  ts.sort((a, b) => a - b);
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]), out = [];
  for (let i = 0; i < ts.length - 1; i++) {
    const t0 = ts[i], t1 = ts[i + 1]; if ((t1 - t0) * len < 0.5) continue;
    const m = lerp2(p, q, (t0 + t1) / 2); if (!pointInPoly(poly, m[0], m[1])) continue;
    const last = out.at(-1);
    if (last && Math.abs(last.t1 - t0) < 1e-6) last.t1 = t1; else out.push({ t0, t1 });
  }
  return out.filter((s) => (s.t1 - s.t0) * len > 6).map((s) => [lerp2(p, q, s.t0), lerp2(p, q, s.t1)]);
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
const nearRect = (c, r) => { const mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2; return segmentNearRect([c.a[0] - mx, c.a[1] - mz], [c.b[0] - mx, c.b[1] - mz], (r.x1 - r.x0) / 2, (r.z1 - r.z0) / 2, c.m); };
/** Keep the part of a polygon at least `off` metres on the side of the line a→b where `keep` lies (Sutherland–Hodgman, one edge). */
function clipHalf(poly, a, b, keep, off) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
  const sgn = Math.sign((keep[0] - a[0]) * nx + (keep[1] - a[1]) * nz) || 1, f = (p) => sgn * ((p[0] - a[0]) * nx + (p[1] - a[1]) * nz) - off;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) out.push(lerp2(p, q, fp / (fp - fq)));
  }
  return out;
}
const areaOf = (poly) => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };

// ---------------------------------------------------------------- the river
// The Río Almendares, where the island's map paints it: from the sea between Vedado and Miramar, south through the city.
export const RIVER_W = 26;
export const RIVER = curve([[-1428, -150], [-1428, -60], [-1428, 40], [-1425, 170], [-1414, 300], [-1396, 370], [-1376, 440], [-1358, 500], [-1336, 570], [-1318, 660], [-1304, 760],
  [-1300, 870], [-1312, 990], [-1335, 1120], [-1365, 1250], [-1400, 1380], [-1450, 1520]], 10);
const BANK_W = offsetLine(RIVER, RIVER_W / 2 + 1.5), BANK_E = offsetLine(RIVER, -(RIVER_W / 2 + 1.5)); // (walking south, right is west)
/** The bridges (filled in by buildLayout): each a rectangle {cx, cz, a, hl (half length across the river), hw (half width), name}. */
export const BRIDGES = [];
export function onBridge(x, z) {
  for (const b of BRIDGES) {
    const dx = x - b.cx, dz = z - b.cz, l = dx * b.dx + dz * b.dz, s = -dx * b.dz + dz * b.dx;
    if (Math.abs(l) <= b.hl && Math.abs(s) <= b.hw) return b;
  }
  return null;
}
/** Distance from (x, z) to the river's centre line (the river's ground is carved by island.js). */
export function riverDist(x, z) {
  let best = Infinity;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const A = RIVER[i], B = RIVER[i + 1], ex = B[0] - A[0], ez = B[1] - A[1], t = Math.max(0, Math.min(1, ((x - A[0]) * ex + (z - A[1]) * ez) / (ex * ex + ez * ez)));
    const d = Math.hypot(A[0] + ex * t - x, A[1] + ez * t - z); if (d < best) best = d;
  }
  return best;
}

// ---------------------------------------------------------------- district frames
const FR = {
  vieja: { origin: [26, 100], angle: -0.26 },
  centro: { origin: [-330, 150], angle: 0.09 },
  vedado: { origin: [-950, 300], angle: 0.3 },
  miramar: { origin: [-1720, 250], angle: 0.4 },
  plaza: { origin: [-1080, 720], angle: 0.75 },
  cerro: { origin: [-600, 640], angle: -0.35 },
  santos: { origin: [-400, 760], angle: 0.12 },
  luyano: { origin: [-60, 700], angle: 0.22 },
  puerto: { origin: [-10, 400], angle: 0.04 },
};
for (const f of Object.values(FR)) Object.assign(f, frameOf(f.origin[0], f.origin[1], f.angle));
/** A street of a district's grid, as world points from local `from` to `to` along it (axis 'x': a line of constant local x). */
const gridLine = (f, axis, p, from, to) => [axis === 'x' ? toWorld(f, p, from) : toWorld(f, from, p), axis === 'x' ? toWorld(f, p, to) : toWorld(f, to, p)];

// ---------------------------------------------------------------- avenues
const PUNTA = [-112, -118], HUB = [-128, 292];
const shoreW = smooth(WEST_SHORE, 2, 3), malW = offsetLine(shoreW, 18); // the Malecón's centre line, 18 m in from the sea
// one line along the whole shore, cut in two west of the river mouth: 1ra Avenida (Miramar) and the Malecón
const SEAFRONT = curve([...malW.filter(([x]) => x <= -470), [-434, -7]], 14), SPLIT = SEAFRONT.findIndex(([x]) => x > -1466);
/** Big avenues: polylines (`pts` drawn through as curves unless `straight`) with a width. `median`: a palm-lined strip down the middle.
 *  Each end is run on or cut back to the avenue it meets; `reach` ('start', 'end'): that end goes on into a district, to its first street. */
export const AVENUES = [
  { id: 'malecon', name: 'MALECÓN', w: 16, malecon: true, straight: true, pts: [...SEAFRONT.slice(SPLIT - 1), ...curve(PP([[-10, 323], [60, 311], [120, 297], [172, 281], [214, 259], [252, 238], [286, 222], [312, 212]]), 14).slice(1)] },
  { id: 'primera', name: '1RA AVENIDA', w: 14, malecon: true, straight: true, pts: SEAFRONT.slice(0, SPLIT) },
  { id: 'prado', name: 'PASEO DEL PRADO', w: 18, median: true, pts: [PUNTA, [-118, -98], [-127, -45], [-134, 15], [-139, 75], [-136, 130], [-128, 185], [-124, 230], [-126, 270], HUB] },
  { id: 'puerto', name: 'AV. DEL PUERTO', w: 14, pts: [PUNTA, [-79, -106], [-52, -89], [-19, -71], [18, -53], [58, -34], [96, -11], [121, 19], [132, 61], [138, 111], [146, 166], [152, 216], [146, 261], [138, 300], [124, 370], [113, 440], [112, 510], [128, 568], [156, 618]] },
  { id: 'luyano', name: 'CALZADA DE LUYANÓ', w: 14, pts: [[156, 618], [120, 688], [76, 766], [36, 842], [20, 872]] },
  { id: 'egido', name: 'AV. DE BÉLGICA', w: 14, pts: [HUB, [-40, 296], [60, 300], [152, 300]] },
  { id: 'infanta', name: 'CALZADA DE INFANTA', w: 14, pts: [[-527, -25], [-522, 100], [-513, 220], [-504, 348]] },
  { id: 'carlos3', name: 'AV. SALVADOR ALLENDE', w: 18, median: true, pts: [HUB, [-230, 300], [-360, 313], [-505, 333], [-640, 386], [-760, 462], [-860, 560], [-930, 660], [-972, 735], [-998, 782]] },
  { id: 'cerro', name: 'CALZADA DEL CERRO', w: 12, pts: [HUB, [-200, 370], [-300, 470], [-400, 570], [-500, 680], [-590, 790], [-675, 915], [-722, 990]] },
  { id: 'diez', name: 'CALZADA DE 10 DE OCTUBRE', w: 12, pts: [[-168, 330], [-186, 420], [-190, 500], [-205, 640], [-240, 780], [-270, 920], [-290, 1040], [-296, 1085]] },
  { id: 'cristina', name: 'AV. DE MÉXICO', w: 14, pts: [[-212, 497], [-80, 505], [40, 508], [126, 512]] },
  { id: 'zapata', name: 'CALZADA DE ZAPATA', w: 14, pts: [[-835, 550], [-1000, 541], [-1150, 548], [-1236, 590], [-1268, 642], [-1276, 705]] },
  { id: 'boyeros', name: 'AV. RANCHO BOYEROS', w: 18, median: true, pts: [[-992, 702], [-963, 790], [-944, 900]] },
  { id: 'ring', name: 'AV. DE CIRCUNVALACIÓN', w: 18, median: true, pts: [[-2030, 462], [-1800, 540], [-1560, 608], [-1440, 638], [-1318, 664], [-1150, 760], [-1000, 848], [-850, 912], [-700, 962],
    [-520, 1030], [-290, 1058], [-120, 1015], [-20, 935], [34, 846], [52, 812]] },
  { id: 'calle23', name: 'CALLE 23 · LA RAMPA', w: 16, straight: true, reach: 'end', pts: gridLine(FR.vedado, 'z', -80, 500, -560) },
  { id: 'quinta', name: '5TA AVENIDA', w: 24, median: true, reach: 'start', pts: [...gridLine(FR.miramar, 'z', -20, 470, -290), [-2026, 392], [-2034, 440], [-2031, 470]] },
];
const AV = Object.fromEntries(AVENUES.map((a) => [a.id, a]));
for (const a of AVENUES) a.pts = a.straight ? curve(a.pts, a.id === 'calle23' ? 30 : 14) : curve(a.pts, 16);

/** Mission places and the map's spots: [x, z, heading], moved onto the nearest street once the graph exists. */
export const ANCHORS = Object.fromEntries(Object.entries({
  safe: [44, 106], capitolio: [-150, 180], catedral: [71, 20], plazaVieja: [92, 132], plazaArmas: [-52, -55], punta: [-99, -112], parqueCentral: [-132, 110],
  fraternidad: [-140, 300], chinatown: [-300, 196], neptuno: [-274, 100], muelle: [142, 120], ferry: [192, 187],
  malecon1: [-820, -30], malecon0: [-1800, 106], almacen: [104, 452],
  nacional: [-600, 20], focsa: [-650, 80], universidad: [-760, 240], cementerio: [-1150, 330], riviera: [-1220, -40], revolucion: [-1050, 740],
  estadio: [-660, 690], estacion: [-40, 330], miramar: [-1700, 250], coney: [-1960, 380],
}).map(([k, a]) => [k, [a[0], a[1], 0]]));

// ---------------------------------------------------------------- districts
const L = (p, w = 7, o = {}) => ({ p, w, ...o });
const V = (p, w) => ({ p, w, virtual: true }); // a line that spaces the blocks round an avenue drawn on its own, and draws no street
/** Grid lines about every `step` metres from a to b, each moved by up to ±jit·step; widths in turn from `ws`. */
function jlines(a, b, step, ws, jit, R) { const out = []; let i = 0; for (let p = a; p <= b + 0.01; p += step, i++) out.push(L(p + (i ? (R() - 0.5) * 2 * jit * step : 0), ws[i % ws.length])); return out; }
/** Put a named street (or a virtual line) exactly at `p`: the nearest line moves there, any other too close goes. */
function pin(lines, p, w, o = {}, step = 30) {
  const near = lines.reduce((b, l) => (!l.virtual && (!b || Math.abs(l.p - p) < Math.abs(b.p - p)) ? l : b), null);
  const rest = lines.filter((l) => l !== near && (l.virtual || Math.abs(l.p - p) > Math.max(step * 0.45, w / 2 + 6)));
  rest.push(o.virtual ? V(p, w) : L(p, w, o)); rest.sort((a, b) => a.p - b.p); return rest;
}

// `poly`: the outline, as runs along avenues ({ av, from, to }: the avenue's points from the one nearest `from` to the one nearest
// `to`) and single points ([x, z], an edge that is no street: the river bank, the city's edge). `special.at`: [x, z, kind, {n: cells
// across [x, z], name}]. `merge`: the share of blocks joined to a neighbour. `villas`: the share of Vedado-style blocks built as villas.
const RUN = (av, from, to) => ({ av, from, to });
const BANK = (side, from, to) => ({ bank: side, from, to });
export const DISTRICTS = [
  { id: 'vieja', name: 'HABANA VIEJA', style: 'vieja', f: FR.vieja, label: [30, 110],
    xs: [-320, 320, 27, [7, 7, 8], 0.16], zs: [-320, 320, 23, [7, 7, 8], 0.16], merge: 0.14,
    poly: [RUN('prado', PUNTA, HUB), RUN('egido', HUB, [138, 300]), RUN('puerto', [138, 300], PUNTA)],
    special: [[-89, -30, 'bacardi'], [-58, -64, 'park', { name: 'PLAZA DE ARMAS' }], [-22, -78, 'fuerza'], [68, 12, 'cathedral'], [93, 138, 'plaza', { name: 'PLAZA VIEJA' }],
      [121, 88, 'plaza', { name: 'PLAZA DE SAN FRANCISCO' }], [-104, 112, 'park', { name: 'PARQUE CENTRAL' }], [46, 52, 'gunshop'], [10, 220, 'park'], [-60, 180, 'plaza']] },
  { id: 'centro', name: 'CENTRO HABANA', style: 'habana', f: FR.centro, label: [-330, 150],
    xs: [-260, 260, 31, [8, 8, 9], 0.14], zs: [-240, 240, 27, [8, 9, 8], 0.14], merge: 0.12,
    pins: [['x', -100, 12, { name: 'BELASCOAÍN' }], ['x', 82, 12, { name: 'GALIANO' }], ['z', -60, 9, { name: 'NEPTUNO' }], ['z', -150, 11, { name: 'SAN LÁZARO' }], ['z', 40, 9, { name: 'ZANJA' }]],
    poly: [RUN('malecon', PUNTA, [-527, -3]), RUN('infanta', [-527, -3], [-505, 333]), RUN('carlos3', [-505, 333], HUB), RUN('prado', HUB, PUNTA)],
    special: [[-470, 115, 'hospital', { n: [2, 2] }], [-172, 182, 'capitol', { n: [1, 2] }], [-168, 100, 'teatro'], [-172, 262, 'park', { name: 'PARQUE DE LA FRATERNIDAD', n: [2, 1] }],
      [-300, 200, 'chinatown', { name: 'BARRIO CHINO' }], [-380, 60, 'park'], [-250, 240, 'plaza']] },
  { id: 'vedado', name: 'VEDADO', style: 'vedado', f: FR.vedado, label: [-930, 260], villas: 0.45,
    xs: [-520, 520, 66, [10, 10, 11], 0.1], zs: [-480, 480, 60, [10, 11, 10], 0.1], merge: 0.1,
    pins: [['x', -170, 24, { name: 'PASEO', median: true }], ['x', 110, 22, { name: 'AV. DE LOS PRESIDENTES', median: true }], ['z', -250, 13, { name: 'LÍNEA' }], ['z', -170, 10, { name: 'CALLE 17' }],
      ['z', -80, 16, { virtual: true }], ['z', 60, 11, { name: 'CALLE 27' }]],
    poly: [RUN('malecon', [-527, -3], [-1413, -62]), BANK('E', [-1413, -62], [-1286, 676]), RUN('zapata', [-1276, 690], [-848, 548]), RUN('carlos3', [-848, 548], [-505, 333]), RUN('infanta', [-505, 333], [-527, -3])],
    special: [[-610, 30, 'nacional', { n: [1, 1] }], [-655, 92, 'focsa'], [-700, 148, 'tower', { name: 'HABANA LIBRE' }], [-745, 228, 'university', { n: [2, 2] }], [-725, 180, 'park', { name: 'COPPELIA' }],
      [-1120, 370, 'cemetery', { n: [3, 3] }], [-1225, -2, 'riviera'], [-1000, 150, 'park'], [-860, 320, 'park'], [-1300, 200, 'park']] },
  { id: 'miramar', name: 'MIRAMAR', style: 'vedado', f: FR.miramar, label: [-1740, 260], villas: 0.8,
    xs: [-420, 420, 78, [10, 10, 11], 0.1], zs: [-300, 360, 62, [10, 11, 10], 0.1], merge: 0.08,
    pins: [['z', -20, 24, { virtual: true }], ['z', 150, 13, { name: 'AVENIDA 31' }], ['x', 60, 12, { name: 'CALLE 60' }]],
    poly: [RUN('primera', [-1446, -58], [-2066, 190]), [-2048, 466], RUN('ring', [-2030, 462], [-1335, 662]), BANK('W', [-1335, 662], [-1443, -62])],
    special: [[-1950, 380, 'coney', { n: [2, 2], name: 'CONEY ISLAND' }], [-1690, 300, 'cathedral', { name: 'IGLESIA DE JESÚS DE MIRAMAR' }], [-1580, 200, 'park'], [-1840, 220, 'park']] },
  { id: 'plaza', name: 'PLAZA DE LA REVOLUCIÓN', style: 'vedado', f: FR.plaza, label: [-1100, 690], villas: 0.2,
    xs: [-320, 320, 72, [11, 11, 12], 0.08], zs: [-300, 300, 64, [11, 12, 11], 0.08], merge: 0.05,
    poly: [RUN('zapata', [-1276, 700], [-848, 548]), RUN('carlos3', [-848, 548], [-978, 735]), RUN('boyeros', [-985, 725], [-946, 880]), RUN('ring', [-946, 880], [-1276, 690])],
    special: [[-1084, 710, 'revolucion', { n: [2, 2] }], [-1131, 660, 'ministry'], [-1079, 612, 'teatro', { name: 'TEATRO NACIONAL' }], [-1180, 640, 'park', { name: 'ZOOLÓGICO', n: [2, 1] }]] },
  { id: 'cerro', name: 'CERRO', style: 'centro', f: FR.cerro, label: [-640, 600],
    xs: [-420, 420, 40, [8, 8, 10], 0.15], zs: [-420, 420, 34, [8, 9, 8], 0.15], merge: 0.16,
    poly: [RUN('carlos3', HUB, [-978, 735]), RUN('boyeros', [-985, 725], [-946, 880]), RUN('ring', [-946, 880], [-706, 960]), RUN('cerro', [-706, 960], HUB)],
    special: [[-660, 700, 'stadium', { n: [3, 3] }], [-620, 430, 'park', { name: 'QUINTA DE LOS MOLINOS', n: [2, 2] }], [-420, 420, 'plaza'], [-790, 600, 'park']] },
  { id: 'santos', name: 'SANTOS SUÁREZ', style: 'centro', f: FR.santos, label: [-430, 820],
    xs: [-340, 340, 40, [8, 8, 9], 0.15], zs: [-420, 420, 34, [8, 9, 8], 0.15], merge: 0.16,
    poly: [RUN('cerro', [-170, 338], [-706, 960]), RUN('ring', [-706, 960], [-292, 1058]), RUN('diez', [-292, 1058], [-170, 338])],
    special: [[-300, 700, 'cathedral', { name: 'IGLESIA DE JESÚS DEL MONTE' }], [-420, 880, 'park'], [-300, 520, 'plaza']] },
  { id: 'luyano', name: 'LUYANÓ', style: 'centro', f: FR.luyano, label: [-60, 760],
    xs: [-330, 330, 38, [8, 8, 9], 0.15], zs: [-330, 330, 33, [8, 9, 8], 0.15], merge: 0.16,
    poly: [RUN('cristina', [-190, 500], [112, 511]), RUN('puerto', [112, 511], [156, 618]), RUN('luyano', [156, 618], [28, 856]), RUN('ring', [28, 856], [-292, 1058]), RUN('diez', [-292, 1058], [-190, 500])],
    special: [[-60, 640, 'park'], [-180, 900, 'plaza']] },
  { id: 'puerto', name: 'LOS MUELLES', style: 'puerto', f: FR.puerto, label: [-10, 420],
    xs: [-260, 260, 56, [12, 12, 12], 0.1], zs: [-160, 160, 48, [12, 12, 12], 0.1], merge: 0.1,
    poly: [RUN('egido', HUB, [138, 300]), RUN('puerto', [138, 300], [112, 511]), RUN('cristina', [112, 511], [-190, 500]), RUN('diez', [-190, 500], [-170, 338]), RUN('cerro', [-170, 338], HUB)],
    special: [[-40, 345, 'station', { n: [2, 1], name: 'ESTACIÓN CENTRAL' }], [96, 452, 'warehouse']] },
];
/** Districts added by the island (Trinidad, Santiago): same format (old style: `origin`, `angle`, convex `poly`, `edgeW`). */
export const EXTRA = [];
export const SEAWALL_PTS = [shoreW]; // the island's shore west of the old map: the sea wall runs along it (city.js)

// ---------------------------------------------------------------- the plan
/** The run of avenue points from the one nearest `from` to the one nearest `to`. */
function runOf(pts, from, to) {
  const near = (q) => { let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
  const i0 = near(from), i1 = near(to);
  return i0 <= i1 ? pts.slice(i0, i1 + 1) : pts.slice(i1, i0 + 1).reverse();
}
/** A district's outline: points and, for the edge leaving each point, how far a block must keep from it. */
function outline(d) {
  const pts = [], margin = [];
  for (const it of d.poly) {
    let run, m;
    if (Array.isArray(it)) { run = [it]; m = 4; }
    else if (it.bank) { run = runOf(it.bank === 'E' ? BANK_E : BANK_W, it.from, it.to); m = 5; }
    else { const av = AV[it.av]; run = runOf(av.pts, it.from, it.to); m = av.w / 2 - 0.3; }
    for (const p of run) {
      const last = pts.at(-1);
      if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < 2) { margin[margin.length - 1] = Math.max(margin.at(-1), m); continue; }
      pts.push(p); margin.push(m);
    }
  }
  if (Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 2) { pts.pop(); margin.pop(); }
  return { pts, margin };
}
/** Cut an avenue back to where it meets another, if its end runs on past it (or stop short and reach it), within `reach` metres. */
function trimEnd(av, others, reach, atStart) {
  const pts = atStart ? [...av.pts].reverse() : av.pts;
  let acc = 0, best = null;
  for (let i = pts.length - 1; i > 0 && acc < reach; i--) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const o of others) for (let k = 0; k < o.length - 1; k++) {
      const c = cross(a, b, o[k], o[k + 1]); if (!c || c[1] < -0.01 || c[1] > 1.01) continue;
      if (c[0] < 0 || c[0] > 1.0001) continue;
      const back = acc + (1 - c[0]) * l; if (back > reach) continue;
      if (!best || back < best.back) best = { back, i, p: lerp2(a, b, c[0]) };
    }
    if (best) break;
    acc += l;
  }
  if (!best) return;
  const kept = [...pts.slice(0, best.i), best.p];
  av.pts = atStart ? kept.reverse() : kept;
}

/** The whole plan: street segments, blocks, the districts and the bridges. */
export function buildLayout() {
  const segments = [], blocks = [];
  // the avenues meet one another exactly: each end runs on to the avenue it should meet, or is cut back to it
  for (const av of AVENUES) {
    const others = AVENUES.filter((o) => o !== av).map((o) => o.pts);
    if (av.reach !== 'end') trimEnd(av, others, 45, false);
    if (av.reach !== 'start') trimEnd(av, others, 45, true);
  }
  const avSegs = (av) => av.pts.slice(0, -1).map((a, i) => ({ a, b: av.pts[i + 1], w: av.w, median: !!av.median, name: av.name, owner: 'avenue', av: av.id, style: 'avenue', malecon: !!av.malecon }));
  for (const av of AVENUES) segments.push(...avSegs(av));

  const all = [...DISTRICTS.map((d) => ({ ...d, outline: outline(d) })), ...EXTRA];
  const onLand = (x, z) => ground.y(x, z) > -0.35 && riverDist(x, z) > RIVER_W / 2 + 3;
  for (const d of all) {
    if (d.outline) streetsOf(d, segments, onLand); else oldStreets(d, segments, onLand);
  }
  // a street that stops short of the avenue it belongs to is carried on to meet it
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
      if (best !== null && Math.abs(best) > 0.5) s[end] = [p[0] + ux * best, p[1] + uz * best];
    }
  }
  // the avenues that cross into a district (Calle 23, 5ta Avenida over the river) stop at its first street past the bridge
  for (const av of AVENUES.filter((a) => a.reach)) {
    const streets = segments.filter((s) => s.owner !== 'avenue').map((s) => [s.a, s.b]);
    trimEnd(av, streets, 140, av.reach === 'start');
    for (let i = segments.length - 1; i >= 0; i--) if (segments[i].av === av.id) segments.splice(i, 1);
    segments.push(...avSegs(av));
  }
  for (const d of all) blocks.push(...(d.outline ? blocksOf(d, segments, onLand) : oldBlocks(d, segments, onLand)));
  findBridges(segments);
  return { segments, blocks, districts: all.map((d) => (d.outline ? { ...d, poly: d.outline.pts } : d)) };
}

/** A district's grid lines (with its pinned streets) and which cells are joined into one block. */
function gridOf(d) {
  if (d.grid) return d.grid;
  const R = mulberry(hashStr(d.id)), [xa, xb, xst, xw, xj] = d.xs, [za, zb, zst, zw, zj] = d.zs;
  let xs = jlines(xa, xb, xst, xw, xj, R), zs = jlines(za, zb, zst, zw, zj, R);
  for (const [axis, p, w, o] of d.pins || []) { if (axis === 'x') xs = pin(xs, p, w, o, xst); else zs = pin(zs, p, w, o, zst); }
  const nx = xs.length - 1, nz = zs.length - 1, group = new Int32Array(nx * nz).fill(-1), groups = [];
  const at = (i, j) => i * nz + j;
  const cellOf = (lx, lz) => { let i = -1, j = -1; for (let k = 0; k < nx; k++) if (lx >= xs[k].p && lx < xs[k + 1].p) i = k; for (let k = 0; k < nz; k++) if (lz >= zs[k].p && lz < zs[k + 1].p) j = k; return [i, j]; };
  const free = (i0, i1, j0, j1, wide = false) => {
    if (i0 < 0 || j0 < 0 || i1 >= nx || j1 >= nz) return false;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (group[at(i, j)] >= 0) return false;
    // never join across an avenue, nor (unless it is a landmark's big block) across a wide street
    for (let i = i0 + 1; i <= i1; i++) if (xs[i].virtual || xs[i].median || (!wide && xs[i].w >= 12)) return false;
    for (let j = j0 + 1; j <= j1; j++) if (zs[j].virtual || zs[j].median || (!wide && zs[j].w >= 12)) return false;
    return true;
  };
  const make = (i0, i1, j0, j1, o) => { const id = groups.length; groups.push({ i0, i1, j0, j1, ...o }); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) group[at(i, j)] = id; };
  for (const [x, z, kind, o = {}] of d.special || []) {
    const [lx, lz] = toLocal(d.f, x, z), [ci, cj] = cellOf(lx, lz), [ni, nj] = o.n || [1, 1];
    if (ci < 0 || cj < 0) continue;
    let done = false;
    for (let di = 0; di < ni && !done; di++) for (let dj = 0; dj < nj && !done; dj++) {
      const i0 = ci - di, j0 = cj - dj;
      if (free(i0, i0 + ni - 1, j0, j0 + nj - 1, true)) { make(i0, i0 + ni - 1, j0, j0 + nj - 1, { kind, name: o.name }); done = true; }
    }
    if (!done && group[at(ci, cj)] < 0) make(ci, ci, cj, cj, { kind, name: o.name });
  }
  const order = Array.from({ length: nx * nz }, (_, k) => k);
  for (let k = order.length - 1; k > 0; k--) { const m = (R() * (k + 1)) | 0; [order[k], order[m]] = [order[m], order[k]]; }
  for (const k of order) {
    const i = Math.floor(k / nz), j = k % nz;
    if (group[k] >= 0) continue;
    if (R() < (d.merge || 0)) {
      const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]], s = (R() * 4) | 0; let done = false;
      for (let t = 0; t < 4 && !done; t++) {
        const [di, dj] = dirs[(s + t) % 4], i0 = Math.min(i, i + di), i1 = Math.max(i, i + di), j0 = Math.min(j, j + dj), j1 = Math.max(j, j + dj);
        if (free(i0, i1, j0, j1)) { make(i0, i1, j0, j1, { kind: 'normal' }); done = true; }
      }
      if (done) continue;
    }
    make(i, i, j, j, { kind: 'normal' });
  }
  return (d.grid = { xs, zs, nx, nz, group, groups, at });
}

/** The streets of a district: every grid line, cut where two joined cells close it, clipped to the outline and kept to dry land. */
function streetsOf(d, segments, onLand) {
  const { xs, zs, nx, nz, group, at } = gridOf(d), poly = d.outline.pts, F = d.f;
  const land = (p, q) => { // the stretches of a street that are on dry land
    const out = [], len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(len / 6)); let a0 = null, prev = p;
    for (let k = 0; k <= n; k++) {
      const pt = lerp2(p, q, k / n), ok = onLand(pt[0], pt[1]);
      if (ok && !a0) a0 = pt;
      if ((!ok || k === n) && a0) { const e = ok ? pt : prev; if (Math.hypot(e[0] - a0[0], e[1] - a0[1]) > 16) out.push([a0, e]); a0 = null; }
      prev = pt;
    }
    return out;
  };
  const emit = (axis, line, ranges) => {
    for (const [r0, r1] of ranges) {
      const [p, q] = gridLine(F, axis, line.p, r0, r1);
      for (const [a, b] of clipToPoly(p, q, poly)) for (const [pa, pb] of land(a, b)) segments.push({ a: pa, b: pb, w: line.w, median: !!line.median, name: line.name, owner: d.id, style: d.style });
    }
  };
  // the stretches of line k (between cells k-1 and k) that are not inside a joined block
  const open = (lines, k, cross, joined) => {
    const out = [], ext0 = cross[0].p - 60, ext1 = cross.at(-1).p + 60; let s = ext0;
    for (let j = 0; j < cross.length - 1; j++) {
      if (k > 0 && k < lines.length - 1 && joined(k, j)) { if (cross[j].p > s) out.push([s, cross[j].p]); s = cross[j + 1].p; }
    }
    out.push([s, ext1]);
    return out.filter(([a, b]) => b - a > 1);
  };
  xs.forEach((line, k) => { if (!line.virtual) emit('x', line, open(xs, k, zs, (k2, j) => group[at(k2 - 1, j)] >= 0 && group[at(k2 - 1, j)] === group[at(k2, j)])); });
  zs.forEach((line, k) => { if (!line.virtual) emit('z', line, open(zs, k, xs, (k2, i) => group[at(i, k2 - 1)] >= 0 && group[at(i, k2 - 1)] === group[at(i, k2)])); });
}

/** The blocks of a district: each joined cell group inside the outline, trimmed back where an avenue or the outline cuts it. */
function blocksOf(d, segments, onLand) {
  const { xs, zs, groups } = gridOf(d), F = d.f, { pts: poly, margin } = d.outline, out = [];
  const edges = poly.map((p, i) => ({ a: p, b: poly[(i + 1) % poly.length], m: margin[i], w: margin[i] + 0.3 }));
  const bx0 = Math.min(...poly.map((p) => p[0])) - 80, bx1 = Math.max(...poly.map((p) => p[0])) + 80, bz0 = Math.min(...poly.map((p) => p[1])) - 80, bz1 = Math.max(...poly.map((p) => p[1])) + 80;
  const foreign = segments.filter((s) => s.owner !== d.id && Math.max(s.a[0], s.b[0]) > bx0 && Math.min(s.a[0], s.b[0]) < bx1 && Math.max(s.a[1], s.b[1]) > bz0 && Math.min(s.a[1], s.b[1]) < bz1)
    .map((s) => ({ a: s.a, b: s.b, m: s.w / 2 - 0.5, w: s.w / 2 }));
  const MIN = d.style === 'vedado' ? 22 : 13;
  for (const g of groups) {
    const A = xs[g.i0], B = xs[g.i1 + 1], C = zs[g.j0], E = zs[g.j1 + 1];
    const x0 = A.p + A.w / 2, x1 = B.p - B.w / 2, z0 = C.p + C.w / 2, z1 = E.p - E.w / 2;
    if (x1 - x0 < 8 || z1 - z0 < 8) continue;
    const [cx, cz] = toWorld(F, (x0 + x1) / 2, (z0 + z1) / 2), F0 = frameOf(cx, cz, F.a), hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => toWorld(F0, x, z));
    if (!pointInPoly(poly, cx, cz) && !corners.some(([x, z]) => pointInPoly(poly, x, z))) continue;
    // what may cut it: the outline's edges and every street that is not the district's own, in the block's frame
    const R2 = (hw + hd + 30) ** 2, loc = (c) => ({ a: toLocal(F0, ...c.a), b: toLocal(F0, ...c.b), m: c.m, w: c.w });
    const nearby = (c) => { const ex = c.b[0] - c.a[0], ez = c.b[1] - c.a[1], t = Math.max(0, Math.min(1, ((cx - c.a[0]) * ex + (cz - c.a[1]) * ez) / (ex * ex + ez * ez || 1))); return (c.a[0] + ex * t - cx) ** 2 + (c.a[1] + ez * t - cz) ** 2 < R2; };
    const cutters = [...edges.filter(nearby), ...foreign.filter(nearby)].map(loc);
    let r = { x0: -hw, x1: hw, z0: -hd, z1: hd }, ok = true;
    for (let it = 0; it < 8; it++) {
      const c = cutters.find((q) => nearRect(q, r)); if (!c) break;
      let best = null;
      for (const side of ['x0', 'x1', 'z0', 'z1']) {
        const size = side[0] === 'x' ? r.x1 - r.x0 : r.z1 - r.z0, room = size - MIN; if (room <= 0) continue;
        const cut = (t) => ({ ...r, [side]: r[side] + (side.endsWith('0') ? t : -t) });
        if (nearRect(c, cut(room))) continue;
        let lo = 0, hi = room; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (nearRect(c, cut(m))) lo = m; else hi = m; }
        const nr = cut(hi), area = (nr.x1 - nr.x0) * (nr.z1 - nr.z0);
        if (!best || area > best.area) best = { r: nr, area };
      }
      if (!best) { ok = false; break; }
      r = best.r;
    }
    if (!ok || cutters.some((q) => nearRect(q, r))) continue;
    const trimmed = r.x0 !== -hw || r.x1 !== hw || r.z0 !== -hd || r.z1 !== hd;
    const mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2, [bx, bz] = toWorld(F0, mx, mz), B0 = frameOf(bx, bz, F.a), bw = (r.x1 - r.x0) / 2, bd = (r.z1 - r.z0) / 2;
    const bc = [[-bw, -bd], [bw, -bd], [bw, bd], [-bw, bd]].map(([x, z]) => toWorld(B0, x, z));
    if (d.island !== false && !(bc.every(([x, z]) => onLand(x, z)) && onLand(bx, bz))) continue; // not into the sea or the river
    if (!pointInPoly(poly, bx, bz)) continue;
    // the triangle the trimming left: the old block's ground clipped back to the kerb of every street that crosses it
    let wedge = null;
    if (trimmed) {
      let wp = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
      for (const c of cutters) {
        if (!segmentNearRect(c.a, c.b, hw, hd, c.m)) continue;
        const inside = (p) => Math.abs(p[0]) < hw + c.m && Math.abs(p[1]) < hd + c.m;
        if (inside(c.a) || inside(c.b)) continue; // a street that ends inside: leave it alone
        wp = clipHalf(wp, c.a, c.b, [mx, mz], c.w + 0.2);
        if (wp.length < 3) break;
      }
      if (wp.length >= 3 && areaOf(wp) - bw * bd * 4 > 40) wedge = wp.map(([x, z]) => toWorld(F0, x, z));
    }
    const side = (ln, cut) => (cut ? 0 : ln.w);
    out.push({
      id: `${d.id}:${g.i0},${g.j0}`, district: d.id, style: d.style, low: !!d.low, kind: g.kind || 'normal', name: g.name, villas: d.villas,
      ...B0, hw: bw, hd: bd, rw: { w: side(A, r.x0 !== -hw), e: side(B, r.x1 !== hw), n: side(C, r.z0 !== -hd), s: side(E, r.z1 !== hd) }, poly: bc, wedge,
      x0: Math.min(...bc.map((c) => c[0])), x1: Math.max(...bc.map((c) => c[0])), z0: Math.min(...bc.map((c) => c[1])), z1: Math.max(...bc.map((c) => c[1])),
    });
  }
  return out;
}

// ---------------------------------------------------------------- the island's towns (Trinidad, Santiago): convex outlines, as before
function polyInside(poly, x, z, margins) {
  let area = 0; for (let i = 0; i < poly.length; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length]; area += ax * bz - bx * az; }
  const sign = area > 0 ? 1 : -1;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], len = Math.hypot(bx - ax, bz - az);
    const d = (sign * ((bx - ax) * (z - az) - (bz - az) * (x - ax))) / len;
    if (d < (margins ? margins[i] : 0)) return false;
  }
  return true;
}
const rotor = (o, a) => { const c = Math.cos(a), s = Math.sin(a); return (x, z) => [o[0] + x * c + z * s, o[1] - x * s + z * c]; };
function oldStreets(d, segments, onLand) {
  const W = rotor(d.origin, d.angle), xr = [d.xs[0].p - 40, d.xs.at(-1).p + 40], zr = [d.zs[0].p - 40, d.zs.at(-1).p + 40];
  const pieces = (p, q) => {
    const out = [], len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(len / 6)); let a0 = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t, ok = onLand(x, z);
      if (ok && a0 === null) a0 = [x, z]; if ((!ok || k === n) && a0 !== null) { const e = ok ? [x, z] : [p[0] + (q[0] - p[0]) * ((k - 1) / n), p[1] + (q[1] - p[1]) * ((k - 1) / n)]; if (Math.hypot(e[0] - a0[0], e[1] - a0[1]) > 24) out.push([a0, e]); a0 = null; }
    }
    return out;
  };
  for (const line of d.xs) if (!line.virtual) for (const [s0, s1] of clipToPoly(W(line.p, zr[0]), W(line.p, zr[1]), d.poly)) for (const [pa, pb] of pieces(s0, s1)) segments.push({ a: pa, b: pb, w: line.w, owner: d.id, style: d.style });
  for (const line of d.zs) if (!line.virtual) for (const [s0, s1] of clipToPoly(W(xr[0], line.p), W(xr[1], line.p), d.poly)) for (const [pa, pb] of pieces(s0, s1)) segments.push({ a: pa, b: pb, w: line.w, owner: d.id, style: d.style });
}
function oldBlocks(d, segments, onLand) {
  const W = rotor(d.origin, d.angle), margins = d.edgeW.map((w) => w / 2 - 0.3), found = [];
  for (let i = 0; i < d.xs.length - 1; i++) for (let j = 0; j < d.zs.length - 1; j++) {
    const A = d.xs[i], B = d.xs[i + 1], C = d.zs[j], E = d.zs[j + 1];
    const x0 = A.p + A.w / 2, x1 = B.p - B.w / 2, z0 = C.p + C.w / 2, z1 = E.p - E.w / 2;
    if (x1 - x0 < 8 || z1 - z0 < 8) continue;
    const [cx, cz] = W((x0 + x1) / 2, (z0 + z1) / 2), F = frameOf(cx, cz, d.angle), hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => toWorld(F, x, z));
    if (!corners.every(([x, z]) => polyInside(d.poly, x, z, margins))) continue;
    if (!(corners.every(([x, z]) => onLand(x, z)) && onLand(cx, cz))) continue;
    if (segments.some((s) => s.owner !== d.id && segmentNearRect(toLocal(F, ...s.a), toLocal(F, ...s.b), hw, hd, s.w / 2 - 0.5))) continue;
    found.push({ id: `${d.id}:${i},${j}`, district: d.id, style: d.style, low: !!d.low, kind: 'normal', ...F, hw, hd, rw: { w: A.w, e: B.w, n: C.w, s: E.w }, poly: corners,
      x0: Math.min(...corners.map((c) => c[0])), x1: Math.max(...corners.map((c) => c[0])), z0: Math.min(...corners.map((c) => c[1])), z1: Math.max(...corners.map((c) => c[1])) });
  }
  for (const [[x, z], kind] of d.special.at || []) {
    let best = null, bd = 45;
    for (const b of found) { const dd = Math.hypot(b.cx - x, b.cz - z); if (b.kind === 'normal' && dd < bd) { bd = dd; best = b; } }
    if (best) best.kind = kind;
  }
  return found;
}

/** Where an avenue crosses the river: a bridge, its deck at street level (island.js keeps the ground there). */
function findBridges(segments) {
  BRIDGES.length = 0;
  for (const s of segments) {
    if (s.owner !== 'avenue') continue;
    for (let i = 0; i < RIVER.length - 1; i++) {
      const c = cross(s.a, s.b, RIVER[i], RIVER[i + 1]); if (!c || c[0] < 0 || c[0] > 1 || c[1] < 0 || c[1] > 1) continue;
      const [x, z] = lerp2(s.a, s.b, c[0]), l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), dx = (s.b[0] - s.a[0]) / l, dz = (s.b[1] - s.a[1]) / l;
      const rx = RIVER[i + 1][0] - RIVER[i][0], rz = RIVER[i + 1][1] - RIVER[i][1], sin = Math.abs(dx * rz - dz * rx) / (Math.hypot(rx, rz) || 1);
      BRIDGES.push({ cx: x, cz: z, dx, dz, hl: (RIVER_W / 2 + 6) / Math.max(0.4, sin), hw: s.w / 2 + 1.6, w: s.w, name: s.name });
    }
  }
}

/** Move every anchor onto the nearest street and turn it along that street (the ferry pier stays where it is). */
export function snapAnchors(graph) {
  for (const [name, a] of Object.entries(ANCHORS)) {
    if (name === 'ferry') continue;
    let best = null, bd = Infinity;
    for (const [i, j] of graph.edges) {
      const A = graph.nodes[i], B = graph.nodes[j]; if (A.rural || B.rural) continue;
      const ex = B.x - A.x, ez = B.z - A.z, t = Math.max(0, Math.min(1, ((a[0] - A.x) * ex + (a[1] - A.z) * ez) / (ex * ex + ez * ez)));
      const px = A.x + ex * t, pz = A.z + ez * t, d = (px - a[0]) ** 2 + (pz - a[1]) ** 2;
      if (d < bd) { bd = d; best = [px, pz, Math.atan2(ex, ez)]; }
    }
    if (best) { a[0] = best[0]; a[1] = best[1]; a[2] = best[2]; }
  }
}
let DPOLYS = null;
/** The name of the district at (x, z), the water's name in the old map's sea and harbour, or null out in the country. */
export function districtAt(x, z) {
  DPOLYS ??= DISTRICTS.map((d) => ({ name: d.name, poly: outline(d).pts }));
  for (const d of DPOLYS) if (pointInPoly(d.poly, x, z)) return d.name;
  for (const d of EXTRA) if (pointInPoly(d.poly, x, z)) return d.name;
  if (riverDist(x, z) < RIVER_W / 2 && z < 1300) return 'RÍO ALMENDARES';
  if (x > -450 && x < 500 && z > -400 && z < 340) return pointInPoly(LAND, x, z) ? 'LA HABANA' : z < -100 ? 'STRAITS OF FLORIDA' : 'HAVANA HARBOUR';
  if (x > BOUNDS.minX && x < BOUNDS.maxX && z > BOUNDS.minZ && z < BOUNDS.maxZ) return ground.blocked(x, z) ? 'STRAITS OF FLORIDA' : 'LA HABANA';
  return null;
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
    // every place two streets cross becomes a node (segments sorted into a 64 m grid so only neighbours are tested)
    const cuts = segments.map(() => [0, 1]), tol = 1.5, C = 64, cells = new Map(), key = (x, z) => x * 65536 + z;
    segments.forEach((s, i) => {
      for (let x = Math.floor((Math.min(s.a[0], s.b[0]) - 2) / C); x <= Math.floor((Math.max(s.a[0], s.b[0]) + 2) / C); x++)
        for (let z = Math.floor((Math.min(s.a[1], s.b[1]) - 2) / C); z <= Math.floor((Math.max(s.a[1], s.b[1]) + 2) / C); z++) { const k = key(x, z); (cells.get(k) || cells.set(k, []).get(k)).push(i); }
    });
    const tested = new Set();
    for (const list of cells.values()) for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const i = Math.min(list[p], list[q]), j = Math.max(list[p], list[q]), pk = i * 100003 + j; if (tested.has(pk)) continue; tested.add(pk);
      const s = segments[i], t = segments[j];
      const rx = s.b[0] - s.a[0], rz = s.b[1] - s.a[1], sx = t.b[0] - t.a[0], sz = t.b[1] - t.a[1], den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-6) continue;
      const qx = t.a[0] - s.a[0], qz = t.a[1] - s.a[1], u = (qx * sz - qz * sx) / den, v = (qx * rz - qz * rx) / den;
      const li = Math.hypot(rx, rz), lj = Math.hypot(sx, sz);
      if (u < -tol / li || u > 1 + tol / li || v < -tol / lj || v > 1 + tol / lj) continue;
      cuts[i].push(Math.min(1, Math.max(0, u))); cuts[j].push(Math.min(1, Math.max(0, v)));
    }
    const ncell = new Map(), NC = 8;
    const node = (x, z) => {
      const gx = Math.floor(x / NC), gz = Math.floor(z / NC);
      for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++) for (const id of ncell.get(key(a, b)) || []) { const n = this.nodes[id]; if (Math.abs(n.x - x) < 1.2 && Math.abs(n.z - z) < 1.2) return id; }
      const id = this.nodes.length; this.nodes.push({ id, x, z, adj: [] });
      const k = key(gx, gz); (ncell.get(k) || ncell.set(k, []).get(k)).push(id);
      return id;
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
  /** Graph edges whose middle lies within [min, max] metres of (x, z) (a 100 m grid of the edges, built on first use). */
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
  /** Dijkstra distances to `goal` from every node (cached). */
  field(goal) {
    let d = this.cache.get(goal); if (d) return d;
    if (this.cache.size > 80) this.cache.clear();
    const N = this.nodes.length; d = new Float32Array(N).fill(Infinity); const done = new Uint8Array(N); d[goal] = 0;
    // a binary heap: the city's graph is a few thousand nodes
    const heap = [[0, goal]];
    const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [du, u] = pop(); if (done[u]) continue; done[u] = 1;
      for (const e of this.nodes[u].adj) if (du + e.len < d[e.to]) { d[e.to] = du + e.len; push([d[e.to], e.to]); }
    }
    this.cache.set(goal, d); return d;
  }
}
