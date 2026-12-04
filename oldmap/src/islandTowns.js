// The three cities' street grids beyond the old Havana map, for the same generator that built Habana Vieja and Centro.
// Each town is its own kind of place, as in Cuba: Vedado's long grid crossed by palm boulevards, Miramar's villa blocks either side
// of Quinta Avenida, Cerro and Marianao's working streets on grids that meet at an angle along the old calzadas, Trinidad's tight
// cobbled lanes on two crooked grids, Santiago's narrow streets climbing from the bay. Street spacing is never quite even: every
// gap between two streets is its own length, and here and there a lane is only an alley wide.
// Block sizes follow docs/WORLD.md: big blocks, each packed with many buildings (city.js fills them).
import { EXTRA, AVENUES } from './world.js';
import { K } from './islandData.js';

let SEED = 1;
const rnd = () => ((SEED = (SEED * 16807) % 2147483647) / 2147483647);
const L = (p, w = 7, o = {}) => ({ p, w, ...o });
const V = (p, w) => ({ p, w, virtual: true });
/** Streets from a to b about `step` apart (each gap ±jit of it), widths cycling through ws, an alley (5 m) with chance `alley`. */
const jl = (a, b, step, ws, jit = 0.22, alley = 0) => {
  const out = []; let p = a, i = 0;
  while (p <= b + 0.01) { out.push(L(Math.round(p), rnd() < alley ? 5 : ws[i % ws.length])); p += step * (1 + (rnd() * 2 - 1) * jit); i++; }
  return out;
};
/** Put a named boulevard (or wide street) at p, taking out the streets too close to it. */
const boulevard = (list, p, w, name, median = false) => [...list.filter((l) => l.virtual || Math.abs(l.p - p) > 32), L(p, w, { name, median })].sort((a, b) => a.p - b.p);
const at = (c, pts) => pts.map(([x, z]) => [c[0] + x, c[1] + z]);
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const edges = (poly, w) => poly.map(() => w);
/** A convex polygon cut in two by the line a→b: [left side, right side]. */
function split(poly, a, b) {
  const side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const clip = (keep) => {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], sp = side(p) * keep, sq = side(q) * keep;
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    return out;
  };
  return [clip(1), clip(-1)];
}
/** An avenue of the island's towns (world.js AVENUES): a street of its own that the grids either side run into. */
const avenue = (id, name, w, pts, median = false, trim = null) => { const av = { id, name, w, pts, median, island: true, trim }, k = AVENUES.findIndex((a) => a.id === id); if (k >= 0) AVENUES[k] = av; else AVENUES.push(av); };
const area = (poly) => { let s = 0; for (let i = 0; i < poly.length; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length]; s += ax * bz - bx * az; } return Math.abs(s) / 2; };
const centre = (poly) => [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
const inPoly = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
/** Where the line a→b crosses a convex polygon: the stretch inside it, or null. */
function chord(poly, a, b) {
  const [l, r] = split(poly, a, b); if (l.length < 3 || r.length < 3) return null;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), off = (p) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / len;
  const on = l.filter((p) => off(p) < 0.01); return on.length >= 2 ? [on[0], on[on.length - 1]] : null;
}
const CALLES = ['CALZADA DE INFANTA', 'CALLE REINA', 'CALZADA DE JESÚS DEL MONTE', 'CALLE MONTE', 'AV. CARLOS III', 'CALLE ZANJA', 'CALZADA DE LUYANÓ', 'CALLE CONCORDIA',
  'CALLE SAN RAFAEL', 'CALZADA DE LA REINA', 'CALLE NEPTUNO', 'AV. SALVADOR ALLENDE', 'CALLE LÍNEA', 'CALLE ENRAMADAS', 'CALLE AGUILERA', 'CALLE HEREDIA', 'CALLE DESAMPARADOS',
  'CALLE GUTIÉRREZ', 'CALLE AMARGURA', 'CALLE REAL DEL JIGÜE', 'CALZADA DE CRISTINA', 'CALLE PADRE PICO', 'TRINCHERA', 'AV. DE LA LIBERTAD'];
let calle = 0;
// Havana does not stop at a ruler line: to the south and west its last streets thin out into the fields along a ragged edge that
// reaches further out along the calzadas leading into the country. Metres inside that edge (negative: beyond it).
const hn = (x, s) => { const h = (k) => { let v = Math.imul(k ^ Math.imul(s, 0x9e3779b1), 2654435761); v ^= v >>> 15; v = Math.imul(v, 2246822519); v ^= v >>> 13; return ((v >>> 0) / 4294967296) * 2 - 1; }; const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h(i) + (h(i + 1) - h(i)) * u; };
const ribbon = (x, xc, w) => Math.exp(-(((x - xc) / w) ** 2));
/** Regla's edge: the bay on its west, fields to the north, east and south; it reaches out along the calzada and up to the Vía Blanca. */
export function reglaEdge(x, z) {
  const zc = 700 - (0.39 * (x - 540)), calz = 130 * Math.exp(-(((z - zc) / 75) ** 2));
  const east = 990 + 85 * hn(z / 190, 21) + 30 * hn(z / 60, 22) + calz - x;
  const south = 705 - 0.2 * (x - 565) + 60 * hn(x / 200, 23) + 22 * hn(x / 65, 24) - z;
  const north = z - (-45 + 45 * hn(x / 170, 25) + 15 * hn(x / 55, 26));
  return Math.min(east, south, north);
}
/** Guanabacoa's edge: a rounded town in the fields, longer along the calzada coming in from Regla. */
export function guanabacoaEdge(x, z) {
  const dx = (x - 1235) / 215, dz = (z - 445) / 175, r = Math.hypot(dx, dz);
  return (1 - r) * 190 + 30 * hn(Math.atan2(dz, dx) * 2.2, 31) + 70 * Math.exp(-(((z - (700 - 0.39 * (x - 540))) / 70) ** 2));
}
/** Casablanca's edge: the water on one side (the land test does that), the slope of La Cabaña behind it. */
export function casablancaEdge(x, z) {
  const via = -0.17 * 1000 + (x < 320 ? -0.06 * (x - 140) : -10.8 + 0.055 * (x - 320)) - 0; // the Vía Blanca along its top: the town stops at its kerb
  return Math.min(z - via - 12, x - 105, 555 - x);
}
export function havanaEdge(x, z) {
  const calz = 120 * ribbon(x, -1320 + (140 * (z - 800)) / 620, 85) + 110 * ribbon(x, -300 - (45 * (z - 800)) / 920, 75) + 90 * ribbon(x, -160 + (240 * (z - 905)) / 455, 80);
  const south = 1075 + 85 * hn(x / 230, 11) + 30 * hn(x / 70, 12) + calz - z;
  const west = x + 1820 - 95 * hn(z / 170, 13) - 35 * hn(z / 55, 14) + 40 * Math.exp(-(((z - 120) / 60) ** 2));
  return Math.min(south, west);
}
/**
 * A town grown rather than planned: its outline cut into patches along crooked calzadas (given ones first, then random cuts across
 * the longest way of the biggest patch), each patch a grid of its own turned its own way, with its own spacing and street widths.
 * The streets of two patches run into the calzada between them at whatever angle they meet it.
 */
function organic(o) {
  const parts = [{ poly: o.poly, n: 0 }], cutSegs = [];
  const cut = (a, b, w, name, median) => {
    const id = `${o.id}-c${calle}`, seg = chord(o.poly, a, b); if (!seg) return;
    avenue(id, name || CALLES[calle % CALLES.length], w, seg, median, o.trim); calle++; cutSegs.push({ a: seg[0], b: seg[1], w });
    for (const P of [...parts]) { const [l, r] = split(P.poly, a, b); if (l.length >= 3 && r.length >= 3 && area(l) > 400 && area(r) > 400) { parts.splice(parts.indexOf(P), 1, { poly: l }, { poly: r }); } }
  };
  for (const [a, b, w, name, median] of o.cuts || []) cut(a, b, w, name, median);
  for (let guard = 0; guard < 60; guard++) {
    parts.sort((p, q) => area(q.poly) - area(p.poly));
    const P = parts[0]; if (area(P.poly) < o.patch * o.patch) break;
    const xs = P.poly.map((p) => p[0]), zs = P.poly.map((p) => p[1]), wx = Math.max(...xs) - Math.min(...xs), wz = Math.max(...zs) - Math.min(...zs), [cx, cz] = centre(P.poly);
    const across = (wx > wz ? Math.PI / 2 : 0) + (rnd() - 0.5) * 1.1, ux = Math.cos(across), uz = Math.sin(across);
    const px = cx + (rnd() - 0.5) * wx * 0.35, pz = cz + (rnd() - 0.5) * wz * 0.35, a = [px - ux * 3000, pz - uz * 3000], b = [px + ux * 3000, pz + uz * 3000];
    const [l, r] = split(P.poly, a, b);
    if (l.length < 3 || r.length < 3 || Math.min(area(l), area(r)) < o.patch * o.patch * 0.3) continue;
    const seg = chord(P.poly, a, b), w = o.avW[(rnd() * o.avW.length) | 0];
    avenue(`${o.id}-c${calle}`, CALLES[calle % CALLES.length], w, seg, false, o.trim); calle++; cutSegs.push({ a: seg[0], b: seg[1], w });
    parts.splice(0, 1, { poly: l }, { poly: r });
  }
  parts.forEach((P, k) => {
    const [cx, cz] = centre(P.poly), R = Math.max(...P.poly.map(([x, z]) => Math.hypot(x - cx, z - cz))) + 20;
    const step = o.step * (0.85 + rnd() * 0.35), stepZ = step * (0.8 + rnd() * 0.3), ws = o.ws, j = o.jit ?? 0.3;
    const d = {
      id: k ? `${o.id}-${k}` : o.id, name: o.name, trim: o.trim, style: typeof o.style === 'function' ? o.style(k, rnd) : o.style, low: o.low, villas: o.villas,
      origin: [cx, cz], angle: o.angle + (rnd() * 2 - 1) * o.spread,
      xs: [V(-R - 40, 10), ...jl(-R, R, step, ws, j, o.alley || 0), V(R + 40, 10)], zs: [V(-R - 40, 10), ...jl(-R, R, stepZ, ws, j, o.alley || 0), V(R + 40, 10)],
      // each edge kept clear by the width of the calzada along it (the town's outer edge by a plain street's)
      poly: P.poly, edgeW: P.poly.map((p, i) => {
        const q = P.poly[(i + 1) % P.poly.length], mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
        const on = cutSegs.find((c) => { const ex = c.b[0] - c.a[0], ez = c.b[1] - c.a[1], t = Math.max(0, Math.min(1, ((mx - c.a[0]) * ex + (mz - c.a[1]) * ez) / (ex * ex + ez * ez))); return Math.hypot(c.a[0] + ex * t - mx, c.a[1] + ez * t - mz) < 1; });
        return on ? on.w + 2 : o.edge || 8;
      }),
      special: { at: (o.special || []).filter(([[x, z]]) => inPoly(P.poly, x, z)) },
    };
    EXTRA.push(d);
  });
}

export function registerTowns() {
  EXTRA.length = 0; SEED = 19700726; calle = 0;
  for (let i = AVENUES.length - 1; i >= 0; i--) if (AVENUES[i].island) AVENUES.splice(i, 1);
  // ---------------------------------------------------------------- Havana
  // Vedado: between the old city and the Almendares, cut by its palm boulevards (Paseo, Avenida de los Presidentes) and Calle 23;
  // between them the quarters lie each on its own slightly different grid. Hotels on the Malecón, the Habana Libre and FOCSA, the
  // Plaza de la Revolución to the south. Big blocks of 20-40 houses and flats.
  organic({
    id: 'vedado', name: 'VEDADO', style: 'vedado', poly: rect(-1075, -120, -450, 805), angle: 0, spread: 0.2, step: 80, ws: [9, 11, 10], alley: 0.08, avW: [9, 11, 13], patch: 380,
    cuts: [[[-935, -400], [-935, 1100], 26, 'PASEO', true], [[-610, -400], [-610, 1100], 24, 'AV. DE LOS PRESIDENTES', true], [[-1200, 230], [-300, 200], 16, 'CALLE 23']],
    special: [[[-560, 30], 'nacional'], [[-640, 130], 'focsa'], [[-700, 90], 'tower'], [[-820, 700], 'monument'], [[-880, 700], 'plaza'], [[-760, 700], 'plaza'], [[-990, 300], 'park'], [[-540, 420], 'park'], [[-800, 480], 'park']],
  });
  // Miramar: across the river, the wealthy west: villas and embassies in gardens either side of Quinta Avenida.
  organic({
    id: 'miramar', name: 'MIRAMAR', style: 'vedado', villas: true, poly: rect(-1975, -120, -1120, 805), trim: havanaEdge, angle: -0.04, spread: 0.16, step: 128, ws: [11, 12, 11], avW: [12, 14], patch: 480,
    cuts: [[[-2100, 125], [-1000, 115], 26, 'QUINTA AVENIDA', true]],
    special: [[[-1540, 290], 'park'], [[-1300, 560], 'park'], [[-1800, 520], 'park']],
  });
  // Marianao: the old town beside the Columbia barracks and the newer repartos round it, grown along the Calzada de Marianao.
  organic({
    id: 'marianao', name: 'MARIANAO', style: (k) => (k % 3 === 2 ? 'vedado' : 'centro'), poly: rect(-1650, 819, -950, 1400), trim: havanaEdge, angle: 0.1, spread: 0.45, step: 70, ws: [6, 7, 9], alley: 0.15, avW: [8, 10, 12], patch: 300,
    cuts: [[[-1320, 800], [-1180, 1420], 14, 'CALZADA DE MARIANAO']],
    special: [[[-1460, 1110], 'plaza'], [[-1550, 1000], 'park'], [[-1050, 1250], 'park']],
  });
  // El Cerro: dense working streets south of Centro, tight and uneven, the old quintas along the Calzada del Cerro.
  organic({
    id: 'cerro', name: 'EL CERRO', style: (k) => (k % 3 === 1 ? 'habana' : 'centro'), poly: rect(-436, 292, 104, 910), angle: 0.07, spread: 0.5, step: 56, ws: [6, 7, 8], alley: 0.2, avW: [7, 9, 11], patch: 220,
    cuts: [[[-330, 275], [115, 890], 14, 'CALZADA DEL CERRO']],
    special: [[[-300, 520], 'park'], [[-300, 780], 'plaza'], [[0, 420], 'plaza']],
  });
  // Nuevo Vedado and La Ceiba: the newer quarters between Vedado, Marianao and El Cerro, so the city runs on without a break: 1950s
  // houses and small blocks of flats on curving repartos, the Avenida de Rancho Boyeros heading south through them to the airport.
  organic({
    id: 'nuevo-vedado', name: 'NUEVO VEDADO', style: (k) => (k % 3 === 2 ? 'centro' : 'vedado'), poly: rect(-945, 819, -450, 1390), trim: havanaEdge, angle: -0.12, spread: 0.5, step: 74, ws: [7, 8, 10], alley: 0.1, avW: [8, 10, 12], patch: 230,
    cuts: [[[-300, 800], [-345, 1720], 16, 'AV. RANCHO BOYEROS']],
    special: [[[-700, 1000], 'park'], [[-560, 1250], 'plaza']],
  });
  // Diez de Octubre, La Víbora and Luyanó: the long working-class south of the city along the Calzada de Diez de Octubre, dense
  // streets of one to three floors, shops under porches, workshops in the yards.
  organic({
    id: 'diez-octubre', name: 'DIEZ DE OCTUBRE', style: (k) => (k % 3 === 1 ? 'habana' : 'centro'), poly: rect(-436, 920, 330, 1330), trim: havanaEdge, angle: 0.15, spread: 0.55, step: 56, ws: [6, 7, 8], alley: 0.2, avW: [7, 9, 12], patch: 220,
    cuts: [[[-160, 905], [80, 1360], 14, 'CALZADA DE DIEZ DE OCTUBRE'], [[-450, 1150], [360, 1060], 12, 'CALZADA DE LUYANÓ']],
    special: [[[-250, 1050], 'plaza'], [[150, 1200], 'park'], [[-60, 1250], 'park']],
  });
  // the seams: where one quarter ends and the next begins there is a calzada, not a strip of waste ground; the houses of both face it
  avenue('hav-26', 'AVENIDA 26', 14, [[-1990, 812], [-443, 812]], false, havanaEdge);
  avenue('hav-zapata', 'CALZADA DE ZAPATA', 12, [[-443, 345], [-443, 1395]], false, havanaEdge);
  avenue('hav-cerro-diez', 'CALZADA DE JESÚS DEL MONTE', 10, [[-443, 915], [335, 915]], false, havanaEdge);
  // Atarés and Jesús María: between El Cerro and the bay, round the Estación Central and the railway yards: warehouses, workshops
  // and tenements, the castle of Atarés on its hill.
  organic({
    id: 'atares', name: 'ATARÉS', style: (k) => (k % 2 ? 'puerto' : 'centro'), poly: rect(112, 300, 540, 905), angle: 0.3, spread: 0.45, step: 66, ws: [7, 8, 10], alley: 0.12, avW: [9, 11], patch: 220,
    special: [[[200, 450], 'plaza']],
  });
  // Regla and the road to Guanabacoa: across the bay a working town grown along its shore and up the Calzada de Guanabacoa, docks
  // and warehouses by the water, ordinary streets of one- and two-floor houses behind them, crooked grids meeting at the calzada,
  // and the last houses scattering into the fields.
  // Its streets run with the shore: two or three big grids turned only a little from each other, not a patchwork.
  organic({
    id: 'regla', name: 'REGLA', style: (k) => (k === 0 ? 'puerto' : 'centro'), poly: rect(548, -70, 1010, 712), trim: reglaEdge, angle: 0.06, spread: 0.12, step: 60, ws: [7, 8, 9], alley: 0.08, avW: [10, 11], patch: 330, jit: 0.18,
    cuts: [[[540, 700], [1200, 442], 12, 'CALZADA DE GUANABACOA'], [[548, 380], [1010, 395], 11, 'CALLE MARTÍ'], [[548, 110], [1010, 125], 10, 'CALLE SANTUARIO']],
    special: [[[640, 260], 'plaza'], [[860, 470], 'park'], [[700, 560], 'park']],
  });
  // Guanabacoa: the old town inland where the calzada ends, its own square and church, streets on a steadier grid.
  organic({
    id: 'guanabacoa', name: 'GUANABACOA', style: (k) => (k % 2 ? 'centro' : 'habana'), poly: rect(1010, 250, 1460, 640), trim: guanabacoaEdge, angle: 0.18, spread: 0.15, step: 58, ws: [6, 7, 8], alley: 0.12, avW: [9, 11], patch: 260, jit: 0.2,
    cuts: [[[1100, 455], [1320, 705], 10, 'CALZADA DE ROSARIO']],
    special: [[[1230, 440], 'plaza'], [[1200, 410], 'cathedral'], [[1340, 540], 'park']],
  });
  // Casablanca: the fishermen's town on the far side of the bay, a strip of streets along the water below La Cabaña.
  organic({
    id: 'casablanca', name: 'CASABLANCA', style: 'centro', low: true, poly: rect(110, -250, 550, -20), trim: casablancaEdge, angle: 0.42, spread: 0.12, step: 46, ws: [6, 6, 7], alley: 0.15, avW: [8, 9], patch: 210, jit: 0.25,
    special: [[[300, -70], 'plaza'], [[420, -120], 'park']],
  });
  // Luyanó and the refinery: south of the bay, between Atarés and the Carretera Central, warehouses, rail sidings and workshops.
  organic({
    id: 'luyano', name: 'LUYANÓ', style: 'puerto', poly: rect(545, 712, 1080, 1060), trim: havanaEdge, angle: 0.1, spread: 0.1, step: 78, ws: [9, 10, 12], alley: 0, avW: [11, 12], patch: 340, jit: 0.15,
    special: [[[700, 900], 'park']],
  });
  organic({
    id: 'luyano-w', name: 'LUYANÓ', style: (k) => (k % 2 ? 'puerto' : 'centro'), poly: rect(335, 912, 545, 1062), trim: havanaEdge, angle: 0.15, spread: 0.1, step: 62, ws: [7, 8, 9], alley: 0.1, avW: [10], patch: 400, jit: 0.2,
  });

  SEED = 1689915881; // Trinidad and Santiago keep the streets they always had, whatever Havana's quarters above take from the dice
  // ---------------------------------------------------------------- Trinidad
  // A small colonial town on a slope above its harbour: tight cobbled lanes 5-6 m wide, crooked, meeting at every angle round
  // the Plaza Mayor and the Calle Real; low houses with red tile roofs.
  const T = K(3.68, 1.86);
  organic({
    id: 'trinidad', name: 'TRINIDAD', style: 'vieja', low: true, poly: at(T, [[-270, -60], [-180, -185], [0, -215], [175, -190], [275, -65], [255, 110], [110, 190], [-130, 190], [-255, 115]]),
    angle: 0.1, spread: 0.55, step: 48, ws: [5, 6, 6], alley: 0.25, jit: 0.35, avW: [6, 7, 9], patch: 175, edge: 8,
    cuts: [[at(T, [[-300, 55]])[0], at(T, [[300, -15]])[0], 9, 'CALLE REAL']],
    special: [[at(T, [[0, 0]])[0], 'plaza'], [at(T, [[30, -38]])[0], 'cathedral'], [at(T, [[-70, -20]])[0], 'park'], [at(T, [[-120, -90]])[0], 'park'], [at(T, [[110, 110]])[0], 'cathedral']],
  });

  // ---------------------------------------------------------------- Santiago de Cuba
  // An irregular city round the head of its bay: a historic centre of narrow streets on many small grids, a harbour strip turned
  // to the shore, and hill streets climbing towards the Loma de los Hoyos.
  const S = K(6.8, 2.5), H = K(6.98, 2.27), W = K(6.625, 2.57);
  organic({
    id: 'santiago', name: 'SANTIAGO DE CUBA', style: 'habana', poly: at(S, [[-140, -130], [-30, -200], [90, -190], [165, -60], [160, 120], [60, 195], [-100, 185], [-145, 60]]),
    angle: 0.32, spread: 0.5, step: 50, ws: [6, 7, 9], alley: 0.2, avW: [7, 9, 11], patch: 160,
    special: [[at(S, [[0, 0]])[0], 'plaza'], [at(S, [[-34, 28]])[0], 'cathedral'], [at(S, [[70, -90]])[0], 'park'], [at(S, [[-80, 120]])[0], 'park']],
  });
  EXTRA.push({
    id: 'santiago-puerto', name: 'SANTIAGO · PUERTO', style: 'puerto', origin: W, angle: 1.25,
    xs: [V(-200, 12), ...jl(-170, 170, 110, [12, 12, 12], 0.15), V(200, 12)], zs: [V(-70, 12), L(-40, 12), L(40, 12), V(70, 12)],
    poly: at(W, [[-50, -175], [18, -175], [22, 175], [-50, 170]]), edgeW: [12, 12, 12, 12],
    special: { at: [] },
  });
  organic({
    id: 'santiago-altos', name: 'SANTIAGO · LOS HOYOS', style: 'vieja', low: true, poly: at(H, [[-60, -80], [60, -90], [110, -20], [100, 60], [0, 85], [-70, 40]]),
    angle: -0.3, spread: 0.5, step: 44, ws: [5, 6, 7], alley: 0.25, avW: [6, 8], patch: 170, special: [[at(H, [[0, 0]])[0], 'park']],
  });
  for (const d of EXTRA) d.island = true; // streets and blocks keep to dry land
}
