// The city's street fronts, built of the hero buildings alone (herobuildings.js MODELS, and El Balcón from building03.js) wherever the
// 1972 map's generated houses stood (newmap/data/houses.json): every built-up street front is lined wall to wall with them, each front on
// the back of the pavement, so a row reads as one street wall and no building stands forward of or behind its neighbours.
//   corners  every street corner where two streets meet between 60° and 120° (SQUARE) gets a corner building, both its fronts on the
//            pavements: La Esquina (building01) in one of its paints, now and then El Balcón (building03); mirrored where the second
//            street turns left, and off square sheared to the corner's angle, so each facade runs along its own street
//   rows     between them, along every street front where houses stood, and on across the bare stretches between them (BRIDGE) and
//            on to the corner (TO_CORNER); longer bare stretches and whole empty blocks stay open (parks, later projects): La Fila, El Malecón,
//            La Celeste and Los Arcos end to end with a 4 cm joint (JOINT), each a chord of the street's front line, so on a curve the row turns
//            building by building and the fronts still meet. A row that runs up to a building at either end (a corner building, or the
//            row of another street) is stretched or squeezed a little to fill the front exactly; one with a free end (a park, a lot, a
//            slope too steep, the end of the built-up stretch) stops at its last whole building. A gap too short for any row building is
//            closed by drawing out the buildings at its ends (GROW). Where a building does not fit its place another may.
//            The mix of the four goes by quarter (more of La Celeste in Centro, of El Malecón by the port); each is mirrored end to end
//            at random
//   backs    two rows back to back in one block may share the backs of their lots (behind CORE of their depth), never their fronts
// Returns the sites in nmworld.js's form (cx, cz, hw, hd, c, s; kind 'hero') with the building (hero: the model with its look, flip and
// stretches k along u and kz along b; corner, u, b, y; herobuildings.js buildHeroes puts them up) and its lot (o, u, b, L, D, core).
import { MODELS, ROWS, LOOKS } from './herobuildings.js';

const JOINT = 0.04;       // between two buildings of a row, and between a row and its corner building (m)
const CORE = 0.62;        // the front share of a row's depth no other building may stand in
const SQUARE = 0.87;      // how square two streets must meet for a corner building (the sine of their angle: 60° to 120°); off square
                          // it is sheared to the corner's angle, each facade along its own street
const KMIN = 0.72, KMAX = 1.25;  // how far a row building may be squeezed or stretched along its street to fill a front exactly
const GROW = 0.3;         // how far a corner building's facade may be drawn out along its street to close a gap too short for a row
const LONE_GAP = 6.0;      // Los Arcos keeps at least this far from another Los Arcos (m): never next to one
const BRIDGE = 160;       // a stretch this short where no house stood, between built ones, is built over all the same (m)
const PROBE = 1.0;        // metres between the probes along a street front
const DEPTHS = [0.35, 2.5, 5, 7.5, 9.5, 11.5, 13.5, 15.6];   // where a probe looks, back from the front (the deepest row is 16 m)
const EXT = 14;           // a street's ends carried on this far when looking for crossings (a street that stops at another still meets it)
// where no house stood: a stretch up to BRIDGE long between built ones is built over, and one up to TO_CORNER long between a built one
// and the cross street (or the water, a slope): the row then runs on to the corner. Longer bare stretches (whole empty blocks, long
// open sides) stay open, for parks and whatever the city gets later
const TO_CORNER = 100;
const SKIRT = 5.5, RISE = 3.0;   // how far the ground under a row building may fall below its floor, and rise behind its front over it (m)
const KZMIN = 0.62;       // how far a row building may be made shallower (its depth) where its lot is too shallow for it
const MIX = {             // the share of each row model by quarter
  centro: { building05: 0.3, building02: 0.24, building04: 0.18, building06: 0.12, building07: 0.2 },
  vedado: { building05: 0.22, building02: 0.28, building04: 0.2, building06: 0.1, building07: 0.25 },
  town: { building05: 0.12, building02: 0.22, building04: 0.22, building06: 0.14, building07: 0.3 },
  // the Zona Industrial is the poor quarter by the port: nothing but El Malecón and the three ruins (Las Columnas, La Baranda, La
  // Derrumbada), its corners included (see the corners below)
  industrial: { building05: 0, building02: 0, building04: 0.62, building06: 0, building07: 0, building10: 0.24, building11: 0.24, building12: 0.22 },
};
const RUINS = new Set(['building10', 'building11', 'building12']);
// the ruins follow one another as in the user's photo: after Las Columnas most often La Baranda, after La Baranda La Derrumbada
const CHAIN = { building10: 'building11', building11: 'building12' }, CHAIN_W = 5;
const share = (zone, id) => (MIX[zone] || MIX.town)[id] || 0;
const BALCON_SHARE = 0.2, BALCON_APART = 150;   // El Balcón on about one corner in five, never two within this many metres
const PAINTS = Object.keys(LOOKS).filter((k) => !LOOKS[k].faded);   // (the faded ones are for the poor streets)
// the paint of a row building (La Celeste keeps the cream and celeste it was made in): about half stay as modelled, the rest take one of
// Havana's pastels, chosen by where the building stands (no random draw: the layout is the same with or without paint)
const ROW_PAINTS = ['cream', 'cream', 'cream', 'rosa', 'ocre', 'celeste', 'verde', 'limon', 'salmon'];
const RUIN_PAINTS = ['cream', 'cream', 'gastado', 'arena', 'verdoso', 'rosado', 'ceniza'];
const rowPaint = (id, [x, z], zone) => {
  if (id === 'building05' || id === 'building06' || id === 'building07') return 'cream';   // Los Arcos is bare stone; La Calle de Colores keeps its own colours
  const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  const list = RUINS.has(id) || zone === 'industrial' ? RUIN_PAINTS : ROW_PAINTS;   // the ruins and the poor quarter: old, faded paint
  return list[Math.floor((h - Math.floor(h)) * list.length)];
};

/**
 * lines: the streets (nmworld.js: pts every 3 m, hw, kind); hAt: the ground's height; houses: the generated houses ([x, z, base, w, d,
 * h, angle]); sitesAt(x, z): the sites that may reach (x, z); addSite: takes a new site; SIDEWALK: the pavement's width; Y0: a
 * building's floor over the pavement's ground; zoneAt(x, z): 'centro', 'vedado', 'industrial' or 'town'; spec03: El Balcón
 * (building03.js building03Spec) or null.
 */
export function planStreetFronts({ lines, hAt, houses, sitesAt, addSite, SIDEWALK, Y0, zoneAt, spec03, seed = 1972 }) {
  const t0 = performance.now();
  let rs = seed; const R = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
  const out = [], anchors = [], balcones = [], st = { corners: 0, balcon: 0, rows: 0, dropped: 0, shallow: 0, gaps: 0, swapped: 0, grown: 0, shrunk: 0, k: [] };
  const g = SIDEWALK + 0.05;   // a front's distance from its road's edge

  // ---- where the houses stood: their footprints widened by 3 m (bit 1: a row may stand here) and by 9 m (bit 2: a corner may)
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z, , w, d] of houses) { const r = Math.hypot(w, d) / 2 + 12; x0 = Math.min(x0, x - r); z0 = Math.min(z0, z - r); x1 = Math.max(x1, x + r); z1 = Math.max(z1, z + r); }
  const MC = 1.5, MW = Math.max(1, Math.ceil((x1 - x0) / MC) + 1), MD = Math.max(1, Math.ceil((z1 - z0) / MC) + 1), mask = new Uint8Array(MW * MD);
  for (const [x, z, , w, d, , a] of houses) {
    const c = Math.cos(a), s = Math.sin(a), r = Math.hypot(w, d) / 2 + 9;
    for (let i = Math.max(0, Math.floor((x - r - x0) / MC)); i <= Math.min(MW - 1, Math.ceil((x + r - x0) / MC)); i++)
      for (let j = Math.max(0, Math.floor((z - r - z0) / MC)); j <= Math.min(MD - 1, Math.ceil((z + r - z0) / MC)); j++) {
        const px = x0 + i * MC - x, pz = z0 + j * MC - z, du = Math.abs(px * c + pz * s) - w / 2, dv = Math.abs(-px * s + pz * c) - d / 2;
        if (du < 3 && dv < 3) mask[j * MW + i] |= 3; else if (du < 9 && dv < 9) mask[j * MW + i] |= 2;
      }
  }
  const built = (x, z, bit) => { const i = Math.round((x - x0) / MC), j = Math.round((z - z0) / MC); return i >= 0 && j >= 0 && i < MW && j < MD && (mask[j * MW + i] & bit) !== 0; };

  // ---- how far a point is from the nearest carriageway's edge (idx.onAny, to 6 m): a 1 m raster of it, read bilinear, as the probes
  // ask it millions of times (it is exact across a straight street, a few cm out at most round a corner)
  let rx0 = Infinity, rz0 = Infinity, rx1 = -Infinity, rz1 = -Infinity;
  for (const l of lines) for (const [x, z] of l.pts) { rx0 = Math.min(rx0, x - l.hw - 8); rz0 = Math.min(rz0, z - l.hw - 8); rx1 = Math.max(rx1, x + l.hw + 8); rz1 = Math.max(rz1, z + l.hw + 8); }
  const RW = Math.ceil(rx1 - rx0) + 2, RD = Math.ceil(rz1 - rz0) + 2, clr = new Uint8Array(RW * RD).fill(60);
  for (const l of lines) {
    const P = l.pts, reach = l.hw + 6.5, R2 = reach * reach;
    for (let i = 1; i < P.length; i++) {
      const [ax, az] = P[i - 1], [bx, bz] = P[i], ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1;
      const j0 = Math.max(0, Math.floor(Math.min(az, bz) - reach - rz0)), j1 = Math.min(RD - 1, Math.ceil(Math.max(az, bz) + reach - rz0));
      for (let ii = Math.max(0, Math.floor(Math.min(ax, bx) - reach - rx0)); ii <= Math.min(RW - 1, Math.ceil(Math.max(ax, bx) + reach - rx0)); ii++) {
        const px = rx0 + ii - ax;
        for (let jj = j0; jj <= j1; jj++) {
          const pz = rz0 + jj - az, t = Math.max(0, Math.min(1, (px * ex + pz * ez) / L2)), qx = px - ex * t, qz = pz - ez * t, d2 = qx * qx + qz * qz;
          if (d2 >= R2) continue;
          const k = jj * RW + ii, v = Math.round((Math.sqrt(d2) - l.hw) * 10);
          if (v < clr[k]) clr[k] = v < 0 ? 0 : v;
        }
      }
    }
  }
  const clear = (x, z) => {
    const fx = x - rx0, fz = z - rz0, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= RW - 1 || j >= RD - 1) return 6;
    const tx = fx - i, tz = fz - j, k = j * RW + i;
    return ((clr[k] * (1 - tx) + clr[k + 1] * tx) * (1 - tz) + (clr[k + RW] * (1 - tx) + clr[k + RW + 1] * tx) * tz) / 10;
  };

  // ---- is (x, z) taken? A point in the back of a lot (back) may lie in the back of another row's lot. Returns the site there (skip: one
  // site not to count). A lot is a parallelogram: L along u, D along b (b square to u, or along the second street of a sheared corner)
  const taken = (x, z, back, skip = null) => {
    for (const s of sitesAt(x, z)) {
      if (s === skip) continue;
      if (s.lot) {
        const L = s.lot, dx = x - L.o[0], dz = z - L.o[1], det = L.u[0] * L.b[1] - L.u[1] * L.b[0];
        const a = (dx * L.b[1] - dz * L.b[0]) / det, b = (L.u[0] * dz - L.u[1] * dx) / det;
        if (!(a > -0.02 && a < L.L + 0.02 && b > -0.02 && b < (back ? L.D * L.core : L.D) + 0.02)) continue;
        // a sheared corner building keeps only what lies square behind each of its facades: the row along either street starts square
        // to it at the facade's end (where an acute corner's back leans over, the two backs overlap, out of sight)
        if (L.shear && (dx * L.u[0] + dz * L.u[1] > L.L + 0.02 || dx * L.b[0] + dz * L.b[1] > L.D + 0.02)) continue;
        return s;
      } else {
        const dx = x - s.cx, dz = z - s.cz, lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c;
        if (Math.abs(lx) < s.hw + 1 && Math.abs(lz) < s.hd + 1) return s;
      }
    }
    return null;
  };
  const Wl = (lot, x, y) => [lot.o[0] + lot.u[0] * x + lot.b[0] * y, lot.o[1] + lot.u[1] * x + lot.b[1] * y];
  // the site's rectangle (for nmworld.js's own tests) round its lot
  const rect = (s) => {
    const { L, D, u, b } = s.lot, ub = u[0] * b[0] + u[1] * b[1], S = Math.sqrt(Math.max(0, 1 - ub * ub)), [cx, cz] = Wl(s.lot, L / 2, D / 2);
    Object.assign(s, { cx, cz, hw: L / 2 + (D * Math.abs(ub)) / 2, hd: (D * S) / 2, a: Math.atan2(-u[1], u[0]), c: u[0], s: -u[1] });
  };
  const siteOf = (h, corner, u, b, y, core, look) => {
    const s = { kind: 'hero', hero: { ...h, look }, corner, u, b, y,
      lot: { o: corner, u, b, L: h.LA * (h.k || 1), D: h.LB * (h.kz || 1), core, shear: Math.abs(u[0] * b[0] + u[1] * b[1]) > 0.01 } };
    s.W = (x, yy) => Wl(s.lot, x, yy);
    rect(s);
    return s;
  };
  // is the strip x0..x1 (along u) by y0..y1 (along b) of s's lot, as it would be drawn out, clear and on dry, built land?
  const stripFree = (s, x0, x1, y0, y1) => {
    const L = s.lot, nx = Math.max(2, Math.ceil((x1 - x0) / 1.5)), ny = Math.max(3, Math.ceil((y1 - y0) / 2));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
      const x = x0 + ((x1 - x0) * i) / nx, y = y0 + ((y1 - y0) * j) / ny, [wx, wz] = Wl(L, x, y);
      if (hAt(wx, wz) < 1.2 || clear(wx, wz) < SIDEWALK - 0.6 || taken(wx, wz, y > L.D * L.core, s)) return false;
    }
    return true;
  };

  // ================================================================ the corners
  const segs = [];
  lines.forEach((l, li) => {
    if (l.bridge) return;
    const P = l.pts, n = P.length; if (n < 2) return;
    for (let i = 1; i < n; i++) segs.push([li, i, P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]]);
    const e = (a, b) => { const dx = a[0] - b[0], dz = a[1] - b[1], L = Math.hypot(dx, dz) || 1; return [a[0] + (dx / L) * EXT, a[1] + (dz / L) * EXT]; };
    const s0 = e(P[0], P[1]), s1 = e(P[n - 1], P[n - 2]);
    segs.push([li, 0, s0[0], s0[1], P[0][0], P[0][1]], [li, n, P[n - 1][0], P[n - 1][1], s1[0], s1[1]]);
  });
  // the direction of line l away from a crossing on its piece i (from point i - 1 to i), both ways: measured 24 m out, and only where the
  // line runs on that far fairly straight
  const away = (l, i) => {
    const P = l.pts, res = [];
    for (const dir of [1, -1]) {
      const i0 = dir > 0 ? i : i - 1, i1 = i0 + dir * 8, i2 = i0 + dir * 4;
      if (i0 < 0 || i0 >= P.length || i1 < 0 || i1 >= P.length) continue;
      let dx = P[i1][0] - P[i0][0], dz = P[i1][1] - P[i0][1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const ex = P[i2][0] - P[i0][0], ez = P[i2][1] - P[i0][1], E = Math.hypot(ex, ez) || 1;
      if ((dx * ex + dz * ez) / E < 0.985) continue;
      res.push([dx, dz]);
    }
    return res;
  };
  const CC = 12, cells = new Map(), cands = [];
  segs.forEach((sg, k) => {
    for (let i = Math.floor(Math.min(sg[2], sg[4]) / CC); i <= Math.floor(Math.max(sg[2], sg[4]) / CC); i++)
      for (let j = Math.floor(Math.min(sg[3], sg[5]) / CC); j <= Math.floor(Math.max(sg[3], sg[5]) / CC); j++) {
        const key = i * 65536 + j; (cells.get(key) || cells.set(key, []).get(key)).push(k);
      }
  });
  for (const [key, list] of cells) for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
    const A = segs[list[p]], B = segs[list[q]]; if (A[0] === B[0]) continue;
    const rx = A[4] - A[2], rz = A[5] - A[3], qx = B[4] - B[2], qz = B[5] - B[3], den = rx * qz - rz * qx;
    if (Math.abs(den) < 1e-6) continue;
    const t = ((B[2] - A[2]) * qz - (B[3] - A[3]) * qx) / den, v = ((B[2] - A[2]) * rz - (B[3] - A[3]) * rx) / den;
    if (t < 0 || t > 1 || v < 0 || v > 1) continue;
    const jx = A[2] + rx * t, jz = A[3] + rz * t;
    if (Math.floor(jx / CC) * 65536 + Math.floor(jz / CC) !== key) continue;   // each crossing once, in the cell it lies in
    const la = lines[A[0]], lb = lines[B[0]];
    for (const [l1, d1s, l2, d2s] of [[la, away(la, A[1]), lb, away(lb, B[1])], [lb, away(lb, B[1]), la, away(la, A[1])]])
      for (const u of d1s) for (const w of d2s) {
        const cross = u[0] * w[1] - u[1] * w[0];
        if (Math.abs(cross) >= SQUARE) cands.push({ j: [jx, jz], l1, l2, u, w, cross });
      }
  }
  // a corner building h on the corner c: facade A along street 1 (u), facade B along street 2 (b = w, street 2's way off the crossing;
  // off square the building is sheared so), the corner where both streets' front lines meet. null where it does not fit (water, a road
  // or pavement, something already there, ground too steep, no houses stood there)
  const fitCorner = (c, h) => {
    const { j, l1, l2, u, w, cross } = c, S = Math.abs(cross), b = w;
    const corner = [j[0] + (u[0] * (l2.hw + g) + w[0] * (l1.hw + g)) / S, j[1] + (u[1] * (l2.hw + g) + w[1] * (l1.hw + g)) / S];
    const W = (x, y) => [corner[0] + u[0] * x + b[0] * y, corner[1] + u[1] * x + b[1] * y];
    if (!built(...W(h.LA / 2, h.LB / 2), 2)) return null;
    let lo = Infinity, hi = -Infinity, n = 0, nb = 0;
    for (let ix = 0; ix <= 8; ix++) for (let iy = 0; iy <= 6; iy++) {
      const x = 0.15 + ((h.LA - 0.3) * ix) / 8, y = 0.15 + ((h.LB - 0.3) * iy) / 6; if (x + y < h.C) continue;
      const [wx, wz] = W(x, y), hh = hAt(wx, wz);
      if (hh < 1.2 || clear(wx, wz) < SIDEWALK - 0.1 || taken(wx, wz, false)) return null;
      lo = Math.min(lo, hh); hi = Math.max(hi, hh); n++; if (built(wx, wz, 2)) nb++;
    }
    if (hi - lo > h.flat || nb < n * 0.5) return null;
    let y = -Infinity;
    for (const [x, yy] of [[0, h.C], [h.C, 0], [h.LA / 2, 0], [h.LA, 0], [0, h.LB / 2], [0, h.LB]]) y = Math.max(y, hAt(...W(x, yy)));
    return { corner, u, b, y: y + Y0, score: (1 - nb / n) * 2 + (1 - S) * 20 + (hi - lo) * 0.1 };
  };
  const esquina = { ...MODELS.building01, id: 'building01' };
  const ranked = cands.map((c) => ({ c, f: fitCorner(c, esquina) })).filter((e) => e.f).sort((a, b) => a.f.score - b.f.score);
  for (const { c } of ranked) {
    let h = null, f = null;
    if (spec03 && R() < BALCON_SHARE) {
      f = fitCorner(c, spec03);
      if (f) { const [mx, mz] = [f.corner[0] + (f.u[0] + f.b[0]) * 8, f.corner[1] + (f.u[1] + f.b[1]) * 8]; if (balcones.some((o) => Math.hypot(o.cx - mx, o.cz - mz) < BALCON_APART)) f = null; else h = spec03; }
    }
    if (!f) { f = fitCorner(c, esquina); h = esquina; }
    if (!f) continue;
    const look = h === esquina ? PAINTS[Math.floor(R() * PAINTS.length)] : 'cream';
    // the Zona Industrial has no corner buildings: its rows of ruins run on to the cross street (the draws above are still made)
    if (zoneAt(...f.corner) === 'industrial') continue;
    const s = siteOf(h, f.corner, f.u, f.b, f.y, 1, look);
    addSite(s); out.push(s); st.corners++;
    if (h === spec03) { balcones.push(s); st.balcon++; }
    anchors.push({ p: s.W(h.LA, 0), dir: f.u, s, face: 0, end: 1 }, { p: s.W(0, h.LB), dir: f.b, s, face: 1, end: 1 });
  }
  const tc = performance.now();

  // ================================================================ the rows
  // Los Arcos never stands next to another Los Arcos (side by side, back to back or across a narrow gap): only by other buildings
  const ALONE = new Set(['building06']), lone = [];
  const nearLone = (id, W, L, D) => {
    if (!ALONE.has(id)) return false;
    for (let i = 0; i <= 12; i++) for (const [x, y] of [[(L * i) / 12, 0], [(L * i) / 12, D], [0, (D * i) / 12], [L, (D * i) / 12]]) {
      const [px, pz] = W(x, y);
      for (const o of lone) {
        if (o.id !== id) continue;
        const ex = px - o.o[0], ez = pz - o.o[1], a = ex * o.u[0] + ez * o.u[1], b = ex * o.b[0] + ez * o.b[1];
        if (a > -LONE_GAP && a < o.L + LONE_GAP && b > -LONE_GAP && b < o.D + LONE_GAP) return true;
      }
    }
    return false;
  };
  const pick = (zone, prev) => {
    const w = MIX[zone] || MIX.town; let tot = 0;
    const e = ROWS.map((id) => { const v = (w[id] || 0) * (id === prev ? (ALONE.has(id) ? 0 : 0.35) : CHAIN[prev] === id ? CHAIN_W : 1); tot += v; return [id, v]; });
    let r = R() * tot; for (const [id, v] of e) if ((r -= v) <= 0) return id;
    return e[e.length - 1][0];
  };
  // the buildings for a front L long: fixA / fixB, that end is held (a corner building or a bend: filled exactly, by a common stretch);
  // a free end is left short of a whole building
  const compose = (L, fixA, fixB, zone) => {
    let best = null;
    for (let t = 0; t < 40; t++) {
      const seq = []; let sum = 0, prev = null;
      while (sum < L) { const id = pick(zone, prev); seq.push(id); sum += MODELS[id].LA + (seq.length > 1 ? JOINT : 0); prev = id; }
      for (const c of [seq, seq.slice(0, -1)]) {
        if (!c.length) continue;
        const nat = c.reduce((a, id) => a + MODELS[id].LA, 0), room = L - JOINT * (c.length - 1), kf = room / nat;
        let k, left, cost;
        if (fixA && fixB) { if (kf < KMIN || kf > KMAX) continue; k = kf; left = 0; cost = Math.abs(k - 1) * (k < 0.92 || k > 1.09 ? 40 : 12); }
        else { if (kf < 0.92) continue; k = Math.min(kf, 1.06); left = room - nat * k; cost = left * 0.35 + Math.abs(k - 1) * 12; }
        cost += R() * 0.25;
        if (!best || cost < best.cost) best = { seq: c, k, left, cost };
      }
    }
    return best;
  };
  const anchorNear = (p, t) => {
    let best = null, bd = 4.5;
    for (const A of anchors) {
      const d = Math.hypot(A.p[0] - p[0], A.p[1] - p[1]);
      if (d < bd && Math.abs(A.dir[0] * t[0] + A.dir[1] * t[1]) > 0.94) { bd = d; best = A; }
    }
    return best;
  };
  const MINROW = Math.min(...ROWS.filter((id) => !RUINS.has(id)).map((id) => MODELS[id].LA)) * KMIN;   // the shortest front a row building fills
  // (the ruins are shorter, but stand only where their quarter takes them: the gaps are judged as before)
  // ---- a building drawn out along its street at an anchor (one of its ends on a front), to close a gap too short for a row: a corner
  // building's facade by up to GROW of it, a row building to KMAX in all; each end once. dry: only see whether it may
  const capOf = (A) => {
    if (!A || A.used) return 0;
    const s = A.s, h = s.hero;
    return h.kind === 'row' ? Math.max(0, h.LA * KMAX - s.lot.L) : (A.face ? h.LB : h.LA) * GROW;
  };
  const grow = (A, e, dry) => {
    const s = A.s, L = s.lot, h = s.hero;
    if (A.face === 1) { if (!stripFree(s, 0.3, L.L - 0.3, L.D, L.D + e)) return false; if (dry) return true; L.D += e; h.kz = L.D / h.LB; }
    else if (A.end === 1) { if (!stripFree(s, L.L, L.L + e, 0.3, L.D - 0.3)) return false; if (dry) return true; L.L += e; h.k = L.L / h.LA; }
    else {
      if (!stripFree(s, -e, 0, 0.3, L.D - 0.3)) return false; if (dry) return true;
      L.o = [L.o[0] - L.u[0] * e, L.o[1] - L.u[1] * e]; s.corner = L.o; L.L += e; h.k = L.L / h.LA;
    }
    A.used = true; A.p = [A.p[0] + A.dir[0] * e, A.p[1] + A.dir[1] * e]; rect(s); st.grown++;
    return true;
  };
  // ... or drawn in (a corner building's facade by up to GROW of it, a row building to KMIN), to make room for a row building there
  const roomOf = (A) => {
    if (!A || A.used) return 0;
    const s = A.s, h = s.hero;
    return h.kind === 'row' ? Math.max(0, s.lot.L - h.LA * KMIN) : (A.face ? h.LB : h.LA) * GROW;
  };
  const shrink = (A, e) => {
    const s = A.s, L = s.lot, h = s.hero;
    if (A.face === 1) { L.D -= e; h.kz = L.D / h.LB; }
    else if (A.end === 1) { L.L -= e; h.k = L.L / h.LA; }
    else { L.o = [L.o[0] + L.u[0] * e, L.o[1] + L.u[1] * e]; s.corner = L.o; L.L -= e; h.k = L.L / h.LA; }
    A.used = true; A.p = [A.p[0] - A.dir[0] * e, A.p[1] - A.dir[1] * e]; rect(s); st.shrunk++;
  };

  function front(l, sd) {
    const P = l.pts, n = P.length, off = l.hw + g;
    // the front line: the street's points moved out to this side by `off` (each along the normal of its neighbours), and its length
    const F = P.map((p, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
      return [p[0] - (dz / L) * sd * off, p[1] + (dx / L) * sd * off];
    });
    const S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(F[i][0] - F[i - 1][0], F[i][1] - F[i - 1][1]));
    const len = S[n - 1]; if (len < 20) return;
    const at = (s) => {
      s = Math.max(0, Math.min(len, s));
      let a = 0, b = n - 1; while (b - a > 1) { const c = (a + b) >> 1; if (S[c] <= s) a = c; else b = c; }
      const t = (s - S[a]) / (S[b] - S[a] || 1); return [F[a][0] + (F[b][0] - F[a][0]) * t, F[a][1] + (F[b][1] - F[a][1]) * t];
    };
    const tan = (s) => { const a = at(s - 2), b = at(s + 2), dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };
    const nrm = (t) => [-t[1] * sd, t[0] * sd];       // into the block
    // 0: a building may stand here; 1: road, pavement or water; 2: a hero building; 3: another site; 4: no house stood here (any: 0 then)
    const probe = (s, any = false) => {
      const [x, z] = at(s), [nx, nz] = nrm(tan(s));
      let b = any;
      for (const d of DEPTHS) {
        const px = x + nx * d, pz = z + nz * d;
        if (hAt(px, pz) < 1.2 || clear(px, pz) < SIDEWALK - 0.1) return 1;
        const tk = taken(px, pz, d > 16 * CORE); if (tk) return tk.lot ? 2 : 3;
        if (!b && d > 2 && d < 12 && built(px, pz, 1)) b = true;
      }
      return b ? 0 : 4;
    };
    const K = Math.floor(len / PROBE) + 1, code = new Int8Array(K);
    for (let k = 0; k < K; k++) code[k] = probe(k * PROBE);
    // a stretch where no house stood, between built ones (or hero buildings), is built over: the row carries on across it; and one
    // between a built one and the cross street (or the water, a slope), so the row runs on to the corner. Long bare ones stay open
    for (let k = 0; k < K; k++) {
      if (code[k] !== 4) continue;
      let e = k; while (e + 1 < K && code[e + 1] === 4) e++;
      const ok = (c) => c === 0 || c === 2, n = (e - k + 1) * PROBE, ca = k > 0 ? code[k - 1] : -1, cb = e + 1 < K ? code[e + 1] : -1;
      if ((ok(ca) && ok(cb) && n <= BRIDGE) || (((ok(ca) && cb === 1) || (ca === 1 && ok(cb))) && n <= TO_CORNER)) code.fill(0, k, e + 1);
      k = e;
    }
    // where a run of free probes ends against a hero building, the exact edge (to 3 cm)
    const edge = (sOk, sBad) => { for (let it = 0; it < 6; it++) { const m = (sOk + sBad) / 2; if (probe(m, true) === 0) sOk = m; else sBad = m; } return sOk; };
    // a gap too short for a row, with buildings at both ends (A, B: anchors): closed by drawing them out, or else opened up to take a
    // row building by drawing them in. Returns 'closed', 'opened' (A.p, B.p moved: fill from them) or null
    const close = (A, B, sa, sb, softA, softB) => {
      if ((!A && !softA) || (!B && !softB) || (!A && !B)) return null;
      const ea = A ? A.p : at(sa), eb = B ? B.p : at(sb), need = Math.hypot(eb[0] - ea[0], eb[1] - ea[1]) - (A && B ? JOINT : 0);
      if (need < 0.03) return 'closed';
      const ca = capOf(A), cb = capOf(B);
      if (ca + cb >= need) {
        const eA = (need * ca) / (ca + cb), eB = need - eA;
        if ((eA > 0.001 && !grow(A, eA, true)) || (eB > 0.001 && !grow(B, eB, true))) return null;
        if (eA > 0.001) grow(A, eA); if (eB > 0.001) grow(B, eB);
        return 'closed';
      }
      const ra = roomOf(A), rb = roomOf(B), want = MINROW + 2 * JOINT + 0.05 - need;
      if (ra + rb < want) return null;
      const eA = (want * ra) / (ra + rb), eB = want - eA;
      if (eA > 0.001) shrink(A, eA); if (eB > 0.001) shrink(B, eB);
      return 'opened';
    };
    for (let k = 0; k < K; k++) {
      if (code[k] !== 0) continue;
      let e = k; while (e + 1 < K && code[e + 1] === 0) e++;
      let sa = k * PROBE, sb = e * PROBE;
      const softA = k > 0 && code[k - 1] === 2, softB = e + 1 < K && code[e + 1] === 2, endA = k === 0, endB = e === K - 1;
      // an end at the cross street (or the water, a slope) is held there too: the row runs right up to the corner, no lot left bare
      const roadA = k > 0 && code[k - 1] === 1, roadB = e + 1 < K && code[e + 1] === 1;
      if (softA || roadA) sa = edge(sa, sa - PROBE) + (softA ? 0.02 : 0);
      if (softB || roadB) sb = edge(sb, sb + PROBE) - (softB ? 0.02 : 0);
      k = e;
      // an end against a hero building (or at the street's end) takes up a building's end there that runs along this front
      const pa = at(sa), pb = at(sb), A = softA || endA ? anchorNear(pa, tan(sa)) : null, B = softB || endB ? anchorNear(pb, tan(sb)) : null;
      let pA = pa, pB = pb;
      if (A) { pA = [A.p[0] + A.dir[0] * JOINT, A.p[1] + A.dir[1] * JOINT]; sa = proj(pA, sa); }
      if (B) { pB = [B.p[0] + B.dir[0] * JOINT, B.p[1] + B.dir[1] * JOINT]; sb = proj(pB, sb); }
      // an end against a hero building is held as well: the row runs right up to it
      const fixA = !!A || softA || roadA, fixB = !!B || softB || roadB;
      if (sb - sa < MINROW) {
        const r = close(A, B, sa, sb, softA, softB);
        if (!r && fixA && fixB) st.gaps++;
        if (r !== 'opened') continue;
        if (A) { pA = [A.p[0] + A.dir[0] * JOINT, A.p[1] + A.dir[1] * JOINT]; sa = proj(pA, sa); }
        if (B) { pB = [B.p[0] + B.dir[0] * JOINT, B.p[1] + B.dir[1] * JOINT]; sb = proj(pB, sb); }
      }
      fill(sa, pA, fixA, sb, pB, fixB, softA, softB, 0);
    }
    // the arc position on the front nearest the point p, near s
    function proj(p, s) { let best = s, bd = Infinity; for (let x = s - 7; x <= s + 7; x += 0.1) { const q = at(x), d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = x; } } return best; }
    // the arc position past s where the front is `want` from p (a building's chord), or null where the front ends first
    function reach(s, p, want) {
      let a = s, b = s + want * 1.25 + 1;
      const f = (x) => { const q = at(x); return Math.hypot(q[0] - p[0], q[1] - p[1]) - want; };
      if (b > len) { b = len; if (f(b) < 0) return null; }
      for (let it = 0; it < 30; it++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; }
      return (a + b) / 2;
    }
    // fill the front from sA (point pA) to sB (point pB); fixA / fixB: that end is held. Splits itself at a bend too sharp for a building
    // (where both parts still take a building; where they would not, a building may stand a little further off the curve: relax)
    function fill(sA, pA, fixA, sB, pB, fixB, softA, softB, depth, relax = false) {
      const zone = zoneAt(...at((sA + sB) / 2)), plan = compose(sB - sA, fixA, fixB, zone);
      if (!plan) { if (fixA && fixB) st.gaps++; return; }
      const { seq } = plan;
      const lead = fixA ? 0 : fixB ? plan.left : softA && !softB ? 0 : softB && !softA ? plan.left : plan.left / 2;
      let k = plan.k, bl = null;
      for (let it = 0; it < 6; it++) {
        bl = []; let s = sA + lead, p = fixA ? pA : at(s);
        for (let i = 0; i < seq.length; i++) {
          const want = MODELS[seq[i]].LA * k, last = i === seq.length - 1;
          let q, sq;
          if (last && fixB) { q = pB; sq = sB; } else { sq = reach(s, p, want); if (sq === null) { bl = null; break; } q = at(sq); }
          bl.push({ id: seq[i], p, q, s, sq, first: i === 0 && fixA, last: last && fixB });
          s = sq + JOINT; p = at(s);
        }
        if (!bl || !fixB) break;
        const L = bl[bl.length - 1], got = Math.hypot(L.q[0] - L.p[0], L.q[1] - L.p[1]), was = MODELS[L.id].LA * k;
        if (Math.abs(got - was) < 0.01) break;
        k += (got - was) / seq.reduce((a, id) => a + MODELS[id].LA, 0);
      }
      if (!bl) return;
      // each a chord of the front: none may stand out onto the pavement nor back from it (bar the ends held by a corner building)
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i], cx = b.q[0] - b.p[0], cz = b.q[1] - b.p[1], cl = Math.hypot(cx, cz) || 1, ki = cl / MODELS[b.id].LA;
        let fwd = 0, back = 0;
        for (let t = 0.1; t < 0.95; t += 0.2) {
          const ss = b.s + (b.sq - b.s) * t, f = at(ss), ex = f[0] - b.p[0], ez = f[1] - b.p[1], along = (ex * cx + ez * cz) / cl;
          const ox = ex - (cx / cl) * along, oz = ez - (cz / cl) * along, nn = nrm(tan(ss)), sgn = ox * nn[0] + oz * nn[1];
          fwd = Math.max(fwd, sgn); back = Math.max(back, -sgn);
        }
        if (ki < KMIN - 0.02 || ki > KMAX + 0.02 || fwd > (relax ? 0.9 : 0.5) || back > (b.first || b.last ? 3.6 : relax ? 2.5 : 1.2)) {
          if (depth >= 4) return;
          // split at the sharpest bend near this building's stretch where both halves still take a building, both held there
          let sBend = null, best = -1;
          for (let ss = Math.max(b.s - 8, sA + MINROW); ss <= Math.min(b.sq + 8, sB - MINROW); ss += 1) {
            const t1 = tan(ss - 3), t2 = tan(ss + 3), turn = 1 - (t1[0] * t2[0] + t1[1] * t2[1]);
            if (turn > best) { best = turn; sBend = ss; }
          }
          if (sBend === null) { if (!relax) fill(sA, pA, fixA, sB, pB, fixB, softA, softB, depth, true); else if (fixA && fixB) st.gaps++; return; }
          fill(sA, pA, fixA, sBend, at(sBend), true, softA, false, depth + 1, relax);
          fill(sBend + JOINT, at(sBend + JOINT), true, sB, pB, fixB, false, softB, depth + 1, relax);
          return;
        }
        b.k = ki;
      }
      // each where it stands: its lot clear (its back may share another row's back), level enough; the floor at the pavement's height.
      // Where the building drawn for a place does not fit it (too deep for the lot, or the ground too steep), another of the three may
      const made = [];
      let prevY = null, steep = false; const lone0 = lone.length;
      for (const b of bl) {
        const cx = b.q[0] - b.p[0], cz = b.q[1] - b.p[1], cl = Math.hypot(cx, cz), d = [cx / cl, cz / cl], nb = nrm(d);
        const flipFrame = d[1] * nb[0] - d[0] * nb[1] < 0;      // placement's b is (u.z, -u.x): run the frame from the far end if need be
        const corner = flipFrame ? b.q : b.p, u = flipFrame ? [-d[0], -d[1]] : d, bb = [u[1], -u[0]];
        const W = (x, y) => [corner[0] + u[0] * x + bb[0] * y, corner[1] + u[1] * x + bb[1] * y];
        // (at an end held against a building, the two side walls are a degree or two off parallel: their backs may overlap a little)
        const heldEnd = (x, t) => { const xs = flipFrame ? cl - x : x; return t.lot && ((b.first && xs < 4) || (b.last && xs > cl - 4)); };
        // (its depth: the model's, or where the lot is too shallow for that, made shallower down to KZMIN of it)
        const fits = (id, kz) => {
          const h0 = MODELS[id], k = cl / h0.LA, D = h0.LB * kz; if (k < KMIN - 0.02 || k > KMAX + 0.02) return null;
          // on a slope: the floor goes at the front's highest ground, the 6 m foundation skirt hides ground up to SKIRT below it, and
          // ground rising behind may stand up to RISE over it (inside the back rooms, out of sight)
          let lo = Infinity, hi = -Infinity, yF = -Infinity;
          for (let ix = 0; ix <= 6; ix++) yF = Math.max(yF, hAt(...W((cl * ix) / 6, 0)));
          for (let ix = 0; ix <= 8; ix++) for (const y of [0.3, 3, 6, D * CORE - 0.3, D * CORE + 0.3, D - 0.3]) {
            const x = 0.3 + ((cl - 0.6) * ix) / 8, [wx, wz] = W(x, y), hh = hAt(wx, wz);
            if (hh < 1.2 || clear(wx, wz) < SIDEWALK - 0.6) return null;
            const t = taken(wx, wz, y > D * CORE); if (t && !heldEnd(x, t)) return null;
            lo = Math.min(lo, hh); hi = Math.max(hi, hh);
          }
          if (lo < yF - SKIRT || hi > yF + RISE) { tooSteep = true; return null; }
          return k;
        };
        const alts = [b.id, ...ROWS.filter((i) => i !== b.id && share(zone, i) > 0).sort((p, q) => Math.abs(cl / MODELS[p].LA - 1) - Math.abs(cl / MODELS[q].LA - 1))];
        let id = b.id, k = null, kz = 1, tooSteep = false;
        for (const z of [1, 0.81, KZMIN]) {
          for (const alt of alts) if (!nearLone(alt, W, cl, MODELS[alt].LB * z) && (k = fits(alt, z)) !== null) { id = alt; kz = z; break; }
          if (k !== null) break;
        }
        if (k === null) { if (tooSteep) steep = true; st.dropped++; prevY = null; continue; }
        if (id !== b.id) st.swapped++;
        if (kz < 1) st.shallow++;
        let y = -Infinity;
        for (let ix = 0; ix <= 6; ix++) y = Math.max(y, hAt(...W((cl * ix) / 6, 0)));
        y += Y0;
        if (prevY !== null && Math.abs(y - prevY) < 0.6) y = prevY;   // on nearly level ground the row keeps one floor height
        prevY = y;
        made.push(siteOf({ ...MODELS[id], id, k, ...(kz < 1 ? { kz } : {}), flip: R() < 0.5 }, corner, u, bb, y, CORE, rowPaint(id, corner, zone)));
        if (ALONE.has(id)) lone.push({ id, o: corner, u, b: bb, L: cl, D: MODELS[id].LB * kz });
      }
      // a building left out on a slope: the stretch is split in two (both halves held there) and filled with shorter buildings, each
      // on its own floor level, where the halves still take a building each
      if (steep && depth < 4 && sB - sA >= 2 * MINROW + JOINT + 0.2) {
        const sM = (sA + sB) / 2;
        lone.length = lone0;
        fill(sA, pA, fixA, sM, at(sM), true, softA, false, depth + 1, relax);
        fill(sM + JOINT, at(sM + JOINT), true, sB, pB, fixB, false, softB, depth + 1, relax);
        return;
      }
      for (const s of made) {
        st.k.push(s.hero.k);
        addSite(s); out.push(s); st.rows++;
        anchors.push({ p: s.W(0, 0), dir: [-s.u[0], -s.u[1]], s, face: 0, end: 0 }, { p: s.W(s.lot.L, 0), dir: s.u, s, face: 0, end: 1 });
      }
    }
  }
  const order = lines.map((_, i) => i).filter((i) => !lines[i].bridge && lines[i].pts.length > 2)
    .sort((a, b) => (lines[a].kind !== 'main') - (lines[b].kind !== 'main') || lines[b].pts.length - lines[a].pts.length);
  // twice: a stretch left open on the first round (its ends free then) may since have buildings on both sides, so it is filled now
  for (let pass = 0; pass < 2; pass++) for (const li of order) for (const sd of [1, -1]) front(lines[li], sd);

  const ks = st.k.sort((a, b) => a - b), q = (f) => (ks.length ? ks[Math.floor(f * (ks.length - 1))].toFixed(3) : '-');
  const count = out.reduce((m, s) => ({ ...m, [s.hero.id]: (m[s.hero.id] || 0) + 1 }), {});
  console.info(`streetfronts: ${st.corners} corner buildings (${st.balcon} El Balcón) in ${(tc - t0).toFixed(0)} ms, ${st.rows} row buildings in ${(performance.now() - tc).toFixed(0)} ms;`,
    count, `stretch min ${q(0)} · 5% ${q(0.05)} · median ${q(0.5)} · 95% ${q(0.95)} · max ${q(1)}; ${st.swapped} swapped for another to fit, ${st.shallow} made shallower, ${st.dropped} left out (lot taken or too steep), ${st.grown} drawn out to close a gap and ${st.shrunk} drawn in to make room for a row, ${st.gaps} gaps too short to fill`);
  for (const s of out) delete s.W;
  return { sites: out, balcones };
}
