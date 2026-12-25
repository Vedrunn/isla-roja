// El Capitolio on the 1972 island, where the real one stands: on the west side of the Paseo del Prado, between Calle San José (north),
// Calle Industria (behind it, west) and Calle Dragones (south), its front, the grand staircase and the dome's axis looking east across
// the Prado; the Parque Central to the north-east across the Prado with José Martí on his column, the Fuente de la India at the Prado's
// south end.
//   - The streets (capitolioRoads, before the road lines are made): the Prado straightened and widened along the block and the park,
//     San José and Dragones opened, the lanes that crossed the block taken away, the houses in the new streets' way pulled down.
//   - The ground (levelGrounds): the new streets' beds levelled across; the block brought to the Prado's pavement height (cut down
//     where it climbs), stone retaining walls and balustrades round it, flights of steps where a street stands above or below it.
//   - The building: the model built in Blender (tools/capitolio/build_capitolio.py, exported by export_irm.py to
//     assets/capitolio/capitolio.bin), one mesh per material, the stone in the game's scanned sandstone (stone.js dressedMaterial),
//     weathered (darker at the foot, streaked down the walls); the windows glow at night; the Cuban flag over the dome.
//   - The grounds: the forecourt, the esplanade to the steps, lawns with paths and round beds, royal palms in rows, white lamp posts
//     with black bands and lanterns, stone bollards; solid walls and columns in the collision grid, the terrace, the portico and the
//     grand staircase as decks.
import { splitChildren } from './streaming.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadMesh } from './meshbin.js';
import { STONE, dressedMaterial } from './stone.js';
import { sidewalkMaterial, paveLook, paveBox, WALK_Y } from './sidewalks.js';
import { ROAD_WIDTH, SIDEWALK, resample } from './nmroads.js';
import { PX } from './nmdata.js';

const S = 0.75;                                   // the model's scale (tools/capitolio/export_irm.py SCALE): it is built in real metres
const ORDER = ['stone', 'trim', 'dark', 'dome', 'roof', 'bronze', 'lead', 'glass', 'flag'];   // its groups (export_irm.py ORDER)
const TINT = { stone: '#ebe3d1', trim: '#f3eee3', lead: '#8f8d86', roof: '#c9673a' };
const TEATRO_TINT = { stone: '#f1ece1', trim: '#f6f2ea', lead: '#8f8d86', roof: '#c9673a' };
let MESH = null, TEATRO = null;

/** Fetch the models (main.js waits for this with the other assets): the Capitolio and the Gran Teatro (tools/capitolio/build_teatro.py).
 *  Without them the grounds are still laid out. */
export function loadCapitolio(url = 'assets/capitolio/capitolio.bin', teatro = 'assets/capitolio/teatro.bin') {
  const get = (u) => loadMesh(u).catch((e) => { console.warn('capitolio:', u, e); return null; });
  return (loadCapitolio.p ||= Promise.all([get(url), get(teatro)]).then(([m, t]) => { MESH = m; TEATRO = t; return m; }));
}

// ---------------------------------------------------------------- the block, the streets
const PRADO_W = 24;                                                     // the Prado's width along the Capitolio and the park
const PRADO_X = PX(921, 0)[0], SANJOSE_Z = PX(0, 428)[1], DRAGONES_Z = PX(0, 522)[1], INDUSTRIA_X = PX(850.1, 0)[0];
// the podium: the block inside its pavements' outer edges (world metres; Industria bends, so its side keeps clear of the bend)
const POD = { x0: INDUSTRIA_X + ROAD_WIDTH.side / 2 + SIDEWALK + 1, x1: PRADO_X - PRADO_W / 2 - SIDEWALK,
  z0: SANJOSE_Z + ROAD_WIDTH.side / 2 + SIDEWALK, z1: DRAGONES_Z - ROAD_WIDTH.side / 2 - SIDEWALK };
const BAND = 4.4;     // the retaining walls' thickness: the ground's step from the street's height to the podium's lies under them
const KEEP = 2.2;     // ground samples nearer the edge than this keep the street's height (one sample spacing and a little)
/** Where it goes: the middle of the wings' depth on the ground (cx, cz), turned by `a` (π/2: its front looks east, to +x, the Prado). */
export const capitolioSite = () => ({ cx: POD.x1 - 81, cz: (POD.z0 + POD.z1) / 2, a: Math.PI / 2 });

// the Parque Central across the Prado (between the Prado, the street along its north side, the one along its east and the one
// along its south that bends down to the Prado), and the little square of the Fuente de la India where the Prado meets the avenue
const PARK = { x0: PRADO_X + PRADO_W / 2 + SIDEWALK + 1.5, x1: PX(969, 0)[0] - ROAD_WIDTH.side / 2 - SIDEWALK - 1.5,
  z0: PX(0, 369)[1] + ROAD_WIDTH.side / 2 + SIDEWALK + 1.5, z1: PX(0, 425.5)[1] - ROAD_WIDTH.side / 2 - SIDEWALK - 1.5 };
const INDIA = { x0: PRADO_X + PRADO_W / 2 + SIDEWALK + 1.5, x1: PRADO_X + PRADO_W / 2 + SIDEWALK + 37, z0: PX(0, 528)[1], z1: PX(0, 559)[1] - ROAD_WIDTH.main / 2 - SIDEWALK - 1.5 };

// the traced roads the changes are made to, known by their first point (pixels of the drawing): nothing is changed if they differ
const SIG = { 10: [977, 558], 234: [896, 558], 238: [849, 501], 317: [885, 497], 418: [916, 518], 492: [850, 398], 668: [892, 521], 670: [850, 500] };
let BEDS = [];        // the new streets (world points, half width): levelGrounds levels their beds
/** A street laid where the traced ground was not levelled for it (nmstreets.js): its bed is levelled too. `pts`: world points, `hw`: half width. */
export const addBed = (pts, hw) => BEDS.push({ pts, hw });
const segDist = (x, z, ax, az, bx, bz) => { const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(ax + ex * t - x, az + ez * t - z); };
const polyDist = (P, x, z) => { let d = Infinity; for (let i = 1; i < P.length; i++) d = Math.min(d, segDist(x, z, P[i - 1][0], P[i - 1][1], P[i][0], P[i][1])); return d; };
const pxLen = (r) => { let s = 0; for (let i = 1; i < r.pts.length; i++) s += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); return s; };

/**
 * The streets round the Capitolio as they are in Havana. `roads`: the traced roads ({kind, pts} in pixels); `houses`: the traced houses
 * (those in the new streets' way are taken out, in place). Returns the roads to lay (a road may carry `w`, its width, and `name`).
 */
export function capitolioRoads(roads, houses) {
  BEDS = [];
  const near = (p, x, y, r = 0.6) => p && Math.abs(p[0] - x) < r && Math.abs(p[1] - y) < r;
  const prado = roads[10]?.pts, k = prado ? prado.findIndex((p) => near(p, 924.7, 367)) : -1;
  if (k < 0 || !Object.entries(SIG).every(([i, [x, y]]) => near(roads[i]?.pts?.[0], x, y))) {
    console.warn('capitolio: the roads round it are not the ones traced: its streets are left as they are'); return roads;
  }
  const out = roads.slice(), GONE = [317, 418, 668, 670];
  // the ends the old ways leave loose: the lanes across the block, the Prado's old curve east of the straight one
  const loose = [...GONE.flatMap((i) => roads[i].pts), ...prado.slice(0, k).filter(([, y]) => y > 431)];
  out[10] = { kind: 'main', w: PRADO_W, name: 'PASEO DEL PRADO', pts: [[921, 559.9], [921, 430], [922.1, 378], [924.7, 367]] };
  out.push({ kind: 'main', pts: prado.slice(k) });                                   // on north to the harbour, as it was
  out[234] = { ...roads[234], pts: [[896, 558], [894.2, 530.9], [893.6, 522]] };      // ends on Dragones now
  out[492] = { ...roads[492], name: 'CALLE INDUSTRIA' }; out[238] = { ...roads[238], name: 'CALLE INDUSTRIA' };
  const sanJose = { kind: 'side', name: 'CALLE SAN JOSÉ', pts: [[850.1, 428], [921, 428]] };
  const dragones = { kind: 'side', name: 'CALLE DRAGONES', pts: [[848.6, 522], [921, 522]] };
  out.push(sanJose, dragones);
  for (const i of GONE) out[i] = null;
  // the drawing's little joining pieces at those loose ends go too (not where a road that stays still ends)
  const ends = out.filter((r) => r && pxLen(r) >= 5).flatMap((r) => [r.pts[0], r.pts.at(-1)]);
  out.forEach((r, i) => {
    if (!r || pxLen(r) >= 5) return;
    if (r.pts.every(([x, y]) => loose.some((p) => near(p, x, y, 4))) && !r.pts.some(([x, y]) => ends.some((p) => near(p, x, y, 3)))) out[i] = null;
  });
  const cut = [[out[10].pts, PRADO_W / 2], [sanJose.pts, ROAD_WIDTH.side / 2], [dragones.pts, ROAD_WIDTH.side / 2], [out[234].pts.slice(1), ROAD_WIDTH.side / 2]]
    .map(([pts, hw]) => ({ pts: pts.map((p) => PX(...p)), hw }));
  BEDS = cut.slice(0, 3);
  let gone = 0;
  for (let i = houses.length; i--;) {
    const [x, z, , w, d] = houses[i], r = (Math.hypot(w, d) / 2) * 0.8;
    if (cut.some((c) => polyDist(c.pts, x, z) < c.hw + SIDEWALK + r)) { houses.splice(i, 1); gone++; }
  }
  console.info(`capitolio: the Prado straightened, San José and Dragones opened, ${gone} houses cleared`);
  return out.filter(Boolean);
}

// ---------------------------------------------------------------- the ground
/**
 * Level the new streets' beds across, then raise (or cut) the Capitolio's block to one level inside its retaining walls, the flights of
 * steps as ramps under their treads. H: the height grid (changed in place). Returns the podium: { level, flights, walls, cheeks }.
 */
export function levelGrounds(H, cols, rows, S0, X0, Z0) {
  const sample = (A, x, z) => {
    const fx = Math.min(Math.max((x - X0) / S0, 0), cols - 1.001), fz = Math.min(Math.max((z - Z0) / S0, 0), rows - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * cols + i;
    return (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + cols] * (1 - tx) + A[k + cols + 1] * tx) * tz;
  };
  const each = (x0, z0, x1, z1, f) => {
    for (let j = Math.max(0, Math.ceil((z0 - Z0) / S0)); j <= Math.min(rows - 1, Math.floor((z1 - Z0) / S0)); j++)
      for (let i = Math.max(0, Math.ceil((x0 - X0) / S0)); i <= Math.min(cols - 1, Math.floor((x1 - X0) / S0)); i++) f(X0 + i * S0, Z0 + j * S0, j * cols + i);
  };
  const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

  // 1. the new streets' beds: flat across, the heights along eased
  for (const bed of BEDS) {
    const P = resample(bed.pts, 2), h = P.map(([x, z]) => sample(H, x, z));
    for (let pass = 0; pass < 6; pass++) for (let i = 1; i < h.length - 1; i++) h[i] = (h[i - 1] + 2 * h[i] + h[i + 1]) / 4;
    const R0 = bed.hw + SIDEWALK + 2, R1 = R0 + 7, xs = P.map((p) => p[0]), zs = P.map((p) => p[1]), upd = [];
    each(Math.min(...xs) - R1, Math.min(...zs) - R1, Math.max(...xs) + R1, Math.max(...zs) + R1, (x, z, k) => {
      let best = Infinity, hc = 0;
      for (let i = 1; i < P.length; i++) {
        const [ax, az] = P[i - 1], [bx, bz] = P[i], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
        const d = Math.hypot(ax + ex * t - x, az + ez * t - z); if (d < best) { best = d; hc = h[i - 1] + (h[i] - h[i - 1]) * t; }
      }
      if (best < R1) upd.push([k, H[k] + (hc - H[k]) * smooth((R1 - best) / (R1 - R0))]);
    });
    for (const [k, v] of upd) H[k] = v;
  }

  // 2. the podium
  const Hb = H.slice(), hb = (x, z) => sample(Hb, x, z), { cx, cz } = capitolioSite();
  // a side: its edge (b), along x or z, and which way is out; a point on it: t along, d in from the edge
  const SIDES = { n: { b: POD.z0, axis: 'z', out: -1, t0: POD.x0, t1: POD.x1 }, s: { b: POD.z1, axis: 'z', out: 1, t0: POD.x0, t1: POD.x1 },
    w: { b: POD.x0, axis: 'x', out: -1, t0: POD.z0, t1: POD.z1 }, e: { b: POD.x1, axis: 'x', out: 1, t0: POD.z0, t1: POD.z1 } };
  const pt = (sd, t, d) => (sd.axis === 'x' ? [sd.b - sd.out * d, t] : [t, sd.b - sd.out * d]);
  const street = (sd, t) => hb(...pt(sd, t, -0.8));        // the pavement's height just outside the edge
  // the level: the Prado's pavement in front of it, so the building stands on the street as the real one does (the grand staircase
  // rises from the pavement); the block is cut down to it where the ground climbs towards Dragones and Industria
  let sum = 0, n = 0;
  for (let t = cz - 27; t <= cz + 27; t += 1.5) { sum += street(SIDES.e, t); n++; }
  const level = Math.round((sum / n) * 4) / 4;
  // the flights of steps: three side by side up from the Prado to the esplanade, one from San José and one from Dragones into the
  // gardens (on the line of the gardens' cross walks), each from its pavement's height to the podium's
  const rv = (31 + 72) / 2;                                  // (capitolioPlan: the cross walks' line, in the building's metres)
  const flights = [['e', cz - 16.4, 12], ['e', cz, 12], ['e', cz + 16.4, 12], ['n', cx + rv, 10], ['s', cx + rv, 10]].map(([side, t, w]) => {
    const sd = SIDES[side]; let hs = 0;
    for (let q = 0; q <= 8; q++) hs += street(sd, t - w / 2 + (w * q) / 8) / 9;
    // (where the street is nearly level with it, no steps: the paving just runs out to the pavement)
    const rise = level - hs, steps = Math.abs(rise) < 0.35 ? 0 : Math.max(2, Math.round(Math.abs(rise) / 0.16)), run = Math.max(KEEP + 1.5, steps * 0.38);
    return { side, sd, t, w, hs, rise, steps, run, at: (d) => hs + rise * Math.min(1, Math.max(0, d / run)) };
  });
  const inFlight = (side, t, d, m = KEEP) => flights.find((f) => f.side === side && Math.abs(t - f.t) <= f.w / 2 + m && d <= f.run);
  each(POD.x0, POD.z0, POD.x1, POD.z1, (x, z, k) => {
    const dist = { w: x - POD.x0, e: POD.x1 - x, n: z - POD.z0, s: POD.z1 - z };
    for (const side of ['e', 'n', 's']) { const f = inFlight(side, SIDES[side].axis === 'x' ? z : x, dist[side]); if (f) { H[k] = f.at(dist[side]); return; } }
    if (Math.min(dist.w, dist.e, dist.n, dist.s) >= KEEP) H[k] = level;
  });

  // the retaining walls along the edges (not across the flights), and the cheeks beside each flight
  const walls = [], cheeks = [];
  for (const [side, sd] of Object.entries(SIDES)) {
    const gaps = flights.filter((f) => f.side === side).map((f) => [f.t - f.w / 2, f.t + f.w / 2]).sort((p, q) => p[0] - q[0]);
    const runs = []; let t = sd.t0;
    for (const [g0, g1] of gaps) { runs.push([t, g0]); t = g1; }
    runs.push([t, sd.t1]);
    for (const [t0, t1] of runs) {
      if (t1 - t0 < 0.5) continue;
      const m = Math.max(1, Math.round((t1 - t0) / 2.5)), pts = [];
      let hsum = 0;
      for (let q = 0; q <= m; q++) {
        const tt = t0 + ((t1 - t0) * q) / m, hs = street(sd, tt), [x, z] = pt(sd, tt, 0); hsum += hs;
        pts.push([x, z, Math.max(hs, level), Math.min(hs, level) - 1.2]);
      }
      const nx = sd.axis === 'x' ? sd.out : 0, nz = sd.axis === 'z' ? sd.out : 0;
      walls.push({ pts, nx, nz, T: BAND, parapet: hsum / (m + 1) >= level - 1.2 ? 'outer' : 'inner' });
    }
  }
  for (const f of flights) for (const e of [-1, 1]) {
    // the cheek's face looks into the flight; it runs from the pavement to the flight's head
    const tt = f.t + e * (f.w / 2), m = Math.max(2, Math.round(f.run / 1.5)), pts = [];
    for (let q = 0; q <= m; q++) {
      const d = (f.run * q) / m, [x, z] = pt(f.sd, tt, d), lo = Math.min(f.at(d), level, f.hs) - 1.2;
      pts.push([x, z, Math.max(f.at(d), level), lo]);
    }
    const ax = f.sd.axis === 'x' ? 0 : 1;   // the cheek runs across the side: its face looks along the side's line
    cheeks.push({ pts, nx: ax ? -e : 0, nz: ax ? 0 : -e, T: BAND, parapet: 'mid', flight: f });
  }
  console.info(`capitolio: the podium at ${level} m; the flights`, flights.map((f) => `${f.side} ${f.rise.toFixed(1)} m in ${f.steps}`).join(', '));
  return { level, flights, walls, cheeks, SIDES };
}

// ---------------------------------------------------------------- the grounds' plan
// the model's plan in its own metres (x along the front, z out of the front), from the Blender build: [x0, x1, z0, z1, top]
const B = (xb0, xb1, yb0, yb1, top) => [xb0 * S, xb1 * S, -(yb1 - 25) * S, -(yb0 - 25) * S, top * S];
const SOLIDS = [
  B(27, 80, 0, 50, 30), B(-80, -27, 0, 50, 30),                    // the wings
  B(80, 98, 0, 50, 34), B(-98, -80, 0, 50, 34),                    // the hemicycles (their curve: two boxes each)
  B(98, 105, 10, 40, 34), B(-105, -98, 10, 40, 34),
  B(-27, 27, 0, 72, 40),                                           // the central block (the dome is above anyone's reach)
  B(15.5, 27, -9, 0, 36), B(-27, -15.5, -9, 0, 36),                // the piers either side of the portico
  B(15, 18.6, -34.5, -9, 6), B(-18.6, -15, -34.5, -9, 6),          // the stair's cheeks
  B(15, 19.2, -38.2, -34.5, 3), B(-19.2, -15, -38.2, -34.5, 3),    // the blocks at their foot
];
const TERRACE = B(-109.3, 109.3, -4.3, 54.3, 0.9);                 // the terrace the building stands on: a deck
const PORTICO = B(-15.5, 15.5, -9, 0, 8);                          // the portico's floor at the top of the stair
// the flight: from its foot to the portico (local z, heights over the model's base)
const STAIR = { x: 15 * S, z0: -(-34.5 - 25) * S, z1: -(-9 - 25) * S, y0: 0.9 * S, y1: 8 * S };
// the model is let down into the ground so its terrace's top is the paving's: the building stands on the pavement, not on a step
const SINK = TERRACE[4] - (WALK_Y - 0.03);

/**
 * The grounds' plan in world metres, before anything is built (nmworld.js needs it to keep the houses, the trees and the grass off the
 * paving, and to plant the palms): { sites: [rects], palms: [[x, z, scale]], lawn(x, z), parks }. `pod` from levelGrounds.
 */
export function capitolioPlan(pod, site = capitolioSite()) {
  const { cx, cz, a } = site, c = Math.cos(a), s = Math.sin(a);
  // local (u along the front, v out of the front) to world, and back
  const W = (u, v) => [cx + u * c + v * s, cz - u * s + v * c];
  const L = (x, z) => { const dx = x - cx, dz = z - cz; return [dx * c - dz * s, dx * s + dz * c]; };
  const rect = (u0, u1, v0, v1, kind) => { const [x, z] = W((u0 + u1) / 2, (v0 + v1) / 2); return { kind, cx: x, cz: z, hw: Math.abs(u1 - u0) / 2, hd: Math.abs(v1 - v0) / 2, a, c, s, u0, u1, v0, v1 }; };
  const box = (x0, x1, z0, z1, kind) => ({ kind, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, a: 0, c: 1, s: 0 });
  const uMax = Math.min(Math.abs(L(cx, POD.z0 + BAND)[0]), Math.abs(L(cx, POD.z1 - BAND)[0])) - 2;   // the lawns' reach along the front, inside the walls
  const F = TERRACE[3];                                   // the terrace's front edge (v)
  const front = pod.flights.filter((f) => f.side === 'e'), sideF = pod.flights.filter((f) => f.side !== 'e');
  const vTop = POD.x1 - Math.max(...front.map((f) => f.run)) - cx;   // the front flights' heads: the esplanade ends there
  const vEnd = POD.x1 - BAND - cx;                                   // the front wall's inner face
  const rv = (sideF[0] ? sideF[0].t : cx + (F + 9 + vEnd - 4) / 2) - cx;   // the cross walks' line: the side flights come down onto it
  const paths = [];
  paths.push(rect(-uMax, uMax, F, F + 9, 'forecourt'));                 // along the whole front
  paths.push(rect(-22.4, 22.4, F + 9, vTop, 'esplanade'));             // the wide way from the stair to the flights down to the Prado
  for (const e of [-1, 1]) {
    paths.push(rect(e * 26.8, e * uMax, vEnd - 4, vEnd, 'border'));   // along the front wall, beside the flights
    const ru = e * 53;                                                  // the round bed where the garden walks cross
    paths.push(rect(ru - 2, ru + 2, F + 9, rv - 9, 'path'), rect(ru - 2, ru + 2, rv + 9, vEnd - 4, 'path'));
    paths.push(rect(e * 22.4, ru - e * 9, rv - 2, rv + 2, 'path'));
    // out to the side flight's foot
    const f = sideF.find((g) => g.side === (e > 0 ? 'n' : 's'));   // (u grows to the north)
    const uFoot = f ? Math.abs(L(cx, f.side === 'n' ? POD.z0 + f.run : POD.z1 - f.run)[0]) : uMax;
    paths.push(rect(ru + e * 9, e * Math.min(uMax + 2, uFoot), rv - 2, rv + 2, 'path'));
  }
  const rings = [-1, 1].map((e) => { const [x, z] = W(e * 53, rv); return { x, z, r0: 6.5, r1: 9 }; });
  const building = rect(TERRACE[0], TERRACE[1], TERRACE[2], TERRACE[3], 'building');
  // the flights' ground and their cheeks: no palms, lamps or paving there
  const stairZone = (x, z, m = 0) => pod.flights.some((f) => {
    const t = f.sd.axis === 'x' ? z : x, d = f.sd.axis === 'x' ? (f.sd.out > 0 ? f.sd.b - x : x - f.sd.b) : (f.sd.out > 0 ? f.sd.b - z : z - f.sd.b);
    return Math.abs(t - f.t) < f.w / 2 + BAND + m && d < f.run + m;
  });
  // royal palms: in rows along the lawns' outer edges and down both sides of the esplanade, a ring round each round bed
  const palms = [], palm = (u, v, sc) => { const [x, z] = W(u, v); if (!stairZone(x, z, 1.5)) palms.push([x, z, sc]); };
  for (const e of [-1, 1]) {
    for (let v = F + 14; v <= vTop - 3; v += 10) { palm(e * 26.5, v, 1.08); palm(e * (uMax - 3), v, 1.0); }
    for (let u = 32; u <= uMax - 4; u += 12) palm(e * u, vEnd - 6.5, 1.05);
    for (let k = 0; k < 6; k++) { const t = (k / 6) * Math.PI * 2 + Math.PI / 6; palm(e * 53 + Math.cos(t) * 13, rv + Math.sin(t) * 13, 0.95); }
    for (const u of [92, 100]) if (u < uMax) { palm(e * u, 0, 1.1); palm(e * u, -16, 1.0); }   // beside the hemicycles
  }
  // the Parque Central: royal palms down the walks; the Fuente de la India's square: a pair either side
  const park = { kind: 'park', name: 'PARQUE CENTRAL', ...box(PARK.x0, PARK.x1, PARK.z0, PARK.z1, 'park') };
  const pcx = park.cx, pcz = park.cz;
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * Math.PI * 2, ex = Math.cos(t), ez = Math.sin(t);
    const reach = Math.min(Math.abs(ex) > 1e-3 ? (park.hw - 4) / Math.abs(ex) : Infinity, Math.abs(ez) > 1e-3 ? (park.hd - 4) / Math.abs(ez) : Infinity);
    for (let r = 20; r < reach - 4; r += 11) for (const sd of [-1, 1]) palms.push([pcx + ex * r - ez * 3.6 * sd, pcz + ez * r + ex * 3.6 * sd, 1.05]);
  }
  const india = box(INDIA.x0, INDIA.x1, INDIA.z0, INDIA.z1, 'plaza');
  // the Gran Teatro: on the corner of the Prado and San José, across San José from the Capitolio, its front on the Prado's pavement
  const TH = 22.93, TW = 25.18;                                   // its half depth and half width (game metres: teatro.bin's extent)
  const tcx = POD.x1 - TH - 0.6, tcz = SANJOSE_Z - ROAD_WIDTH.side / 2 - SIDEWALK - 0.6 - TW;
  const teatro = { ...box(tcx - TH - 0.5, tcx + TH + 0.5, tcz - TW - 0.5, tcz + TW + 0.5, 'teatro'), a: Math.PI / 2, mhw: TH, mhd: TW, front: [tcx + TH + 1.5, tcz] };
  teatro.c = 1; teatro.s = 0;   // (its site rect is axis-aligned; the model itself is turned to face the Prado)
  for (const e of [-1, 1]) palms.push([india.cx + e * (india.hw - 3), india.cz - india.hd + 3, 1.0], [india.cx + e * (india.hw - 3), india.cz + india.hd - 3, 1.0]);
  // what is the podium's and the parks' (the houses stay off it; no random trees; the grass grows): kept 1.5 m inside the pavements'
  // edges, so the pavements are still laid along them
  const podium = box(POD.x0 + 1.5, POD.x1 - 1.5, POD.z0 + 1.5, POD.z1 - 1.5, 'podium');
  const inBox = (b, x, z) => Math.abs(x - b.cx) < b.hw && Math.abs(z - b.cz) < b.hd;
  const lawn = (x, z) => inBox(podium, x, z) || inBox(park, x, z) || inBox(india, x, z);
  return { site, W, L, F, vTop, vEnd, rv, uMax, sites: [podium, building, park, india, { ...teatro, a: 0 }, ...paths], paths, rings, palms, lawn, building, park, india, teatro, parks: [park], stairZone };
}

// ---------------------------------------------------------------- geometry helpers
/** Flat-shaded triangles with colours and the stone's attribute; faces turned out from a reference point. */
class Geo {
  constructor() { this.p = []; this.c = []; }
  quad(A, B, C, D, ref, col) {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (A[0] + C[0]) / 2 - ref[0], my = (A[1] + C[1]) / 2 - ref[1], mz = (A[2] + C[2]) / 2 - ref[2];
    const q = nx * mx + ny * my + nz * mz >= 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C];
    for (const v of q) { this.p.push(v[0], v[1], v[2]); this.c.push(col.r, col.g, col.b); }
  }
  box(x0, x1, y0, y1, z0, z1, col) {
    const r = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const P = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const f of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) this.quad(P(f[0]), P(f[1]), P(f[2]), P(f[3]), r, col);
  }
  /** A run of blocks along a line: pts [[x, z, ...]], from o0 to o1 in from the line (against the normal n), heights y0(i)..y1(i). */
  slab(pts, nx, nz, o0, o1, y0, y1, col) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const at = (x, z, o, y) => [x - nx * o, y, z - nz * o];
      const a0 = at(ax, az, o0, y0(i)), a1 = at(ax, az, o0, y1(i)), a2 = at(ax, az, o1, y1(i)), a3 = at(ax, az, o1, y0(i));
      const b0 = at(bx, bz, o0, y0(i + 1)), b1 = at(bx, bz, o0, y1(i + 1)), b2 = at(bx, bz, o1, y1(i + 1)), b3 = at(bx, bz, o1, y0(i + 1));
      const ref = [(ax + bx) / 2 - nx * (o0 + o1) / 2, (y0(i) + y1(i) + y0(i + 1) + y1(i + 1)) / 4, (az + bz) / 2 - nz * (o0 + o1) / 2];
      this.quad(a0, b0, b1, a1, ref, col); this.quad(a1, b1, b2, a2, ref, col); this.quad(a2, b2, b3, a3, ref, col); this.quad(a3, b3, b0, a0, ref, col);
      if (i === 0) this.quad(a0, a1, a2, a3, ref, col);
      if (i + 2 === pts.length) this.quad(b0, b1, b2, b3, ref, col);
    }
  }
  geometry(layer = 0.37) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry(), n = this.p.length / 3, st = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) st[i * 4 + 1] = layer;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aStone', new THREE.BufferAttribute(st, 4)); g.computeVertexNormals();
    return g;
  }
}
const stoneMat = () => (STONE.ready ? dressedMaterial() : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
const hash = (a, b = 0) => { let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** The Cuban flag: five stripes, blue and white, the red triangle at the hoist with the white star. */
function flagTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#f3f2ee' : '#21409a'; g.fillRect(0, (i * 128) / 5, 256, 128 / 5 + 1); }
  g.fillStyle = '#cf2030'; g.beginPath(); g.moveTo(0, 0); g.lineTo(128 * 0.866, 64); g.lineTo(0, 128); g.closePath(); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath();
  for (let k = 0; k < 10; k++) { const r = k % 2 ? 7.5 : 19, t = -Math.PI / 2 + (k * Math.PI) / 5; g.lineTo(37 + Math.cos(t) * r, 64 + Math.sin(t) * r); }
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** The lamp posts of the grounds: a white column with black bands, a black lantern with its glass. Returns { solid, glass } geometries
 *  (merged, in world space) and the lanterns' positions. */
function lampPosts(points) {
  const solid = [], glass = [], tops = [];
  const col = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
  for (const [x, y, z, twin] of points) {
    const put = (g, hex, list = solid) => list.push(col(g.translate(x, y, z), hex));
    put(new THREE.BoxGeometry(0.9, 0.5, 0.9).translate(0, 0.25, 0), '#e9e5dc');
    put(new THREE.CylinderGeometry(0.34, 0.42, 0.5, 10).translate(0, 0.75, 0), '#e9e5dc');
    put(new THREE.CylinderGeometry(0.2, 0.27, 3.4, 10).translate(0, 2.7, 0), '#f1eee8');
    for (const h of [1.35, 2.3, 3.25]) put(new THREE.CylinderGeometry(0.29, 0.29, 0.18, 10).translate(0, h, 0), '#1c1c1c');   // the black bands
    put(new THREE.CylinderGeometry(0.3, 0.2, 0.3, 10).translate(0, 4.55, 0), '#1c1c1c');
    const heads = twin ? [[-0.55, 0], [0.55, 0]] : [[0, 0]];
    if (twin) put(new THREE.BoxGeometry(1.4, 0.1, 0.1).translate(0, 4.75, 0), '#1c1c1c');
    for (const [hx, hz] of heads) {
      put(new THREE.CylinderGeometry(0.1, 0.24, 0.16, 8).translate(hx, 4.78, hz), '#1c1c1c');
      glass.push(col(new THREE.CylinderGeometry(0.27, 0.2, 0.62, 8).translate(x + hx, y + 5.17, z + hz), '#fff6dc'));
      put(new THREE.ConeGeometry(0.36, 0.34, 8).translate(hx, 5.65, hz), '#1c1c1c');
      put(new THREE.SphereGeometry(0.07, 6, 4).translate(hx, 5.86, hz), '#1c1c1c');
      tops.push([x + hx, y + 5.17, z + hz]);
    }
  }
  return { solid: mergeGeometries(solid), glass: mergeGeometries(glass), tops };
}

/** A figure of marble (or bronze) from simple solids, standing at (x, y, z) facing `face` (radians about y, 0 = +z): about 2 m × s. */
function statueFigure(list, x, y, z, s, face, pose = 'orator') {
  const m = new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(face)).multiply(new THREE.Matrix4().makeScale(s, s, s));
  const add = (g) => list.push(g.applyMatrix4(m));
  const limb = (ax, ay, az, bx, by, bz, r0, r1) => {
    const A = new THREE.Vector3(ax, ay, az), Bv = new THREE.Vector3(bx, by, bz), d = Bv.clone().sub(A), L = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, L, 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); add(g);
  };
  const ball = (px, py, pz, rx, ry, rz) => add(new THREE.SphereGeometry(1, 10, 7).scale(rx, ry, rz).translate(px, py, pz));
  if (pose === 'seated') {   // the Indian woman of the fountain: seated, the shield and the cornucopia
    ball(0, 0.55, 0, 0.42, 0.3, 0.38); limb(-0.15, 0.55, 0.1, -0.15, 0.55, 0.55, 0.12, 0.1); limb(0.15, 0.55, 0.1, 0.15, 0.55, 0.55, 0.12, 0.1);
    limb(-0.15, 0.55, 0.55, -0.15, 0.05, 0.6, 0.1, 0.08); limb(0.15, 0.55, 0.55, 0.15, 0.05, 0.6, 0.1, 0.08);
    ball(0, 1.0, 0, 0.26, 0.38, 0.2); ball(0, 1.5, 0.02, 0.13, 0.16, 0.14);
    limb(-0.25, 1.25, 0, -0.45, 0.95, 0.2, 0.07, 0.06); limb(0.25, 1.25, 0, 0.5, 1.45, 0.1, 0.07, 0.06);
    add(new THREE.ConeGeometry(0.18, 0.7, 8).rotateZ(-0.6).translate(0.62, 1.6, 0.1));            // the horn of plenty
    add(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 12).rotateX(Math.PI / 2).translate(-0.55, 0.85, 0.25));   // the shield
    for (let k = 0; k < 7; k++) { const t = -0.9 + k * 0.3; limb(0, 1.62, -0.05, Math.sin(t) * 0.12, 1.95, -0.08, 0.025, 0.015); }   // the feathered crown
    return;
  }
  // José Martí: standing, his right arm raised to the people, in a long coat
  limb(-0.13, 0, 0, -0.12, 0.9, 0, 0.11, 0.13); limb(0.13, 0, 0.08, 0.12, 0.9, 0, 0.11, 0.13);
  add(new THREE.CylinderGeometry(0.26, 0.36, 0.75, 10).translate(0, 0.95, 0));                  // the coat's skirts
  ball(0, 1.35, 0, 0.27, 0.36, 0.18); ball(0, 1.62, 0, 0.32, 0.12, 0.17);
  limb(0, 1.68, 0, 0, 1.78, 0, 0.07, 0.07); ball(0, 1.9, 0.01, 0.11, 0.13, 0.12);
  limb(-0.3, 1.62, 0, -0.36, 1.2, 0.08, 0.075, 0.06); limb(-0.36, 1.2, 0.08, -0.3, 0.92, 0.15, 0.06, 0.05);
  limb(0.3, 1.62, 0, 0.5, 1.95, 0.15, 0.075, 0.06); limb(0.5, 1.95, 0.15, 0.62, 2.3, 0.3, 0.06, 0.05);
}

/** One of the Blender models into `parent` at (x, y, z) turned by `a`: a mesh per material; the stone weathered, the glass lit at night.
 *  `look`: { tint (per material), dome: the dome's axis (model x, z) } */
function placeModel(model, parent, x, y, z, a, look, night, label) {
  const m = new THREE.Group(); m.position.set(x, y, z); m.rotation.y = a; m.name = label; parent.add(m);
  model.groups.forEach((g, gi) => {
      const name = ORDER[g.id], geo = model.parts[gi], P = geo.attributes.position, n = P.count, TINT = look.tint;
      let mat;
      if (TINT[name]) {
        // weathering: darker at the foot (splash and soot), a streak down from each cornice, a little from block to block
        const base = new THREE.Color(TINT[name]), cols = new Float32Array(n * 3), st = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
          const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
          const foot = 0.8 + 0.2 * Math.min(1, Math.max(0, (y - 0.4) / 5));
          const streak = 1 - 0.09 * hash(Math.floor(x * 1.1), Math.floor(z * 1.1)) * Math.min(1, Math.max(0, (24 - y) / 18));
          const k = foot * streak * (0.95 + 0.05 * hash(Math.floor(x * 0.6) + 31, Math.floor(y * 0.6) + Math.floor(z * 0.6) * 7));
          cols.set([base.r * k, base.g * k, base.b * k], i * 3); st.set([0, name === 'trim' ? 0.61 : 0.37, 0, 0], i * 4);
        }
        geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.setAttribute('aStone', new THREE.BufferAttribute(st, 4));
        mat = stoneMat();
      } else if (name === 'dome') {
        // the dome's sheathing weathered unevenly: paler up top, streaked down its panels
        const cols = new Float32Array(n * 3), c0 = new THREE.Color('#c3c9ba');
        for (let i = 0; i < n; i++) {
          const x = P.getX(i), y = P.getY(i), t = Math.atan2(P.getZ(i) - look.dome[1], x - look.dome[0]);   // (about the dome's axis)
          const k = (0.86 + 0.14 * Math.min(1, Math.max(0, (y - look.domeY) / 12))) * (0.93 + 0.07 * hash(Math.floor(t * 30)));
          cols.set([c0.r * k, c0.g * k, c0.b * k * 1.01], i * 3);
        }
        geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.08 });
      } else if (name === 'bronze') mat = new THREE.MeshStandardMaterial({ color: '#4d5a47', roughness: 0.45, metalness: 0.75 });
      else if (name === 'glass') {
        mat = new THREE.MeshStandardMaterial({ color: '#1e2a33', roughness: 0.12, metalness: 0.55, emissive: '#ffc77a', emissiveIntensity: 0 });
        night.push((v) => { mat.emissiveIntensity = 0.22 * v; });
      } else if (name === 'flag') {
        // the flag's own 0..1 coordinates from its extent (the hoist at the pole, the top up)
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < n; i++) { x0 = Math.min(x0, P.getX(i)); x1 = Math.max(x1, P.getX(i)); y0 = Math.min(y0, P.getY(i)); y1 = Math.max(y1, P.getY(i)); }
        const uv = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) uv.set([(P.getX(i) - x0) / (x1 - x0), (P.getY(i) - y0) / (y1 - y0)], i * 2);
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        mat = new THREE.MeshStandardMaterial({ map: flagTexture(), roughness: 0.8, side: THREE.DoubleSide });
      } else mat = new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.9 });
      const mesh = new THREE.Mesh(geo, mat); mesh.name = label + '_' + name;
      mesh.castShadow = name !== 'glass'; mesh.receiveShadow = true; m.add(mesh);
  });
  splitChildren(m, 20000, 24);   // (the stonework in squares: a view, and each shadow map, takes the squares it needs instead of the whole palace)
  return m;
}


// ---------------------------------------------------------------- build
/**
 * Build it: the podium, the building (if its model loaded), the paving, the lamp posts and the bollards, the park and the fountain,
 * their collision and decks. `plan` from capitolioPlan, `pod` from levelGrounds. Returns { decks, setNight(v), building (for the map) }.
 */
export function buildCapitolio(scene, grid, hAt, plan, pod) {
  const { site, W, F, vTop, vEnd, rv, uMax } = plan, { cx, cz, a } = site, level = pod.level, base = level - SINK;
  const group = new THREE.Group(); group.name = 'capitolio'; scene.add(group);
  const night = [];

  // ---- the building, and the Gran Teatro across San José
  if (MESH) placeModel(MESH, group, cx, base, cz, a, { tint: TINT, dome: [0, -(33 - 25) * S], domeY: 51 }, night, 'capitolio');
  let teatro = null;
  if (TEATRO) {
    const t = plan.teatro, y = hAt(t.front[0], t.front[1]) + WALK_Y - 0.03;   // its arcade's floor at the Prado's pavement
    placeModel(TEATRO, group, t.cx, y, t.cz, t.a, { tint: TEATRO_TINT, dome: [0, 0], domeY: 26 }, night, 'teatro');
    grid.add({ cx: t.cx, cz: t.cz, hx: t.mhw, hz: t.mhd, a: 0, h: y + 23 });
    const poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([e, f]) => [t.cx + e * t.mhw, t.cz + f * t.mhd]);
    teatro = { poly, x0: t.cx - t.mhw, x1: t.cx + t.mhw, z0: t.cz - t.mhd, z1: t.cz + t.mhd, style: 'capitolio', h: y + 29, name: 'GRAN TEATRO' };
  }

  // ---- collision: the walls (oriented boxes), the decks: the terrace, the portico, the stair
  const c = Math.cos(a), s = Math.sin(a);
  const L2W = (u, v) => [cx + u * c + v * s, cz - u * s + v * c];
  for (const [u0, u1, v0, v1, top] of SOLIDS) { const [x, z] = L2W((u0 + u1) / 2, (v0 + v1) / 2); grid.add({ cx: x, cz: z, hx: (u1 - u0) / 2, hz: (v1 - v0) / 2, a, h: base + top }); }
  const decks = [];
  const pad = ([u0, u1, v0, v1, top]) => { const [x, z] = L2W((u0 + u1) / 2, (v0 + v1) / 2), turned = Math.abs(s) > 0.5; decks.push({ pad: true, cx: x, cz: z, hx: (turned ? v1 - v0 : u1 - u0) / 2, hz: (turned ? u1 - u0 : v1 - v0) / 2, y: base + top }); };
  pad(PORTICO); pad(TERRACE);   // (the site is turned by a quarter, so these stay axis-aligned)
  {
    const A = L2W(0, STAIR.z0), Bp = L2W(0, STAIR.z1), y0 = base + STAIR.y0, y1 = base + STAIR.y1;
    decks.unshift({ line: true, A, B: Bp, y0, y1, hw: STAIR.x, x0: Math.min(A[0], Bp[0]) - STAIR.x - 2, x1: Math.max(A[0], Bp[0]) + STAIR.x + 2,
      z0: Math.min(A[1], Bp[1]) - STAIR.x - 2, z1: Math.max(A[1], Bp[1]) + STAIR.x + 2, pts: [A, Bp], hs: [y0, y1] });
  }
  // the portico's sixteen columns stand on its floor
  for (let i = 0; i < 8; i++) for (const yb of [-7.5, -3.8]) {
    const [x, z] = L2W((-13.5 + (27 * i) / 7) * S, -(yb - 25) * S);
    grid.add({ cx: x, cz: z, hx: 0.75, hz: 0.75, a, h: base + 22 * S, small: true });
  }

  // ---- the podium: the retaining walls with their cornice and parapet, the cheeks, the flights of steps
  const wallG = new Geo(), wallCol = new THREE.Color('#ddd5c3'), copeCol = new THREE.Color('#ece6d8');
  const wallRun = (w) => {
    const { pts, nx, nz, T, parapet } = w, top = (i) => pts[i][2], bot = (i) => pts[i][3];
    wallG.slab(pts, nx, nz, 0, T, bot, top, wallCol);
    const [p0, p1] = parapet === 'outer' ? [0, 0.55] : parapet === 'inner' ? [T - 0.55, T] : [T / 2 - 0.3, T / 2 + 0.3];
    wallG.slab(pts, nx, nz, p0 - 0.08, p1 + 0.08, top, (i) => top(i) + 0.22, copeCol);            // the parapet's base
    wallG.slab(pts, nx, nz, p0, p1, (i) => top(i) + 0.22, (i) => top(i) + 0.95, wallCol);
    wallG.slab(pts, nx, nz, p0 - 0.1, p1 + 0.1, (i) => top(i) + 0.95, (i) => top(i) + 1.08, copeCol);   // its coping
    // the cornice under the top, on the face that stands high above its ground
    if (parapet !== 'outer') wallG.slab(pts, nx, nz, -0.22, 0, (i) => top(i) - 0.45, (i) => top(i) - 0.12, copeCol);
    if (parapet !== 'inner') wallG.slab(pts, nx, nz, T, T + 0.22, (i) => top(i) - 0.45, (i) => top(i) - 0.12, copeCol);
    // its blocks in the grid: everything over the wall's length and thickness, to the parapet's top
    for (let i = 0; i + 1 < pts.length; i++) {
      const xs = [pts[i][0], pts[i + 1][0], pts[i][0] - nx * T, pts[i + 1][0] - nx * T], zs = [pts[i][1], pts[i + 1][1], pts[i][1] - nz * T, pts[i + 1][1] - nz * T];
      grid.add({ x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs), h: Math.max(top(i), top(i + 1)) + 1.08 });
    }
  };
  for (const w of pod.walls) wallRun(w);
  for (const w of pod.cheeks) wallRun(w);
  for (const f of pod.flights) {
    const sd = f.sd, tread = f.run / f.steps, r = f.rise / f.steps, lo = Math.min(f.hs, level) - 1.0;
    for (let k = 0; k < f.steps; k++) {
      const d0 = k * tread, d1 = (k + 1) * tread, top = f.hs + r * (k + 0.5), t0 = f.t - f.w / 2, t1 = f.t + f.w / 2;
      const [ax, az] = sd.axis === 'x' ? [sd.b - sd.out * d0, t0] : [t0, sd.b - sd.out * d0], [bx, bz] = sd.axis === 'x' ? [sd.b - sd.out * d1, t1] : [t1, sd.b - sd.out * d1];
      wallG.box(Math.min(ax, bx), Math.max(ax, bx), lo, top, Math.min(az, bz), Math.max(az, bz), k % 2 ? wallCol : copeCol);
    }
  }
  // bronze lamp standards on the front cheeks' heads, by the pavement
  const standards = [];
  for (const w of pod.cheeks) if (w.flight.side === 'e') { const [x, z, top] = w.pts[0]; standards.push([x - 0.7, top + 1.08, z - w.nz * BAND / 2]); }
  const wg = wallG.geometry(0.5);
  if (wg) { const wm = new THREE.Mesh(wg, stoneMat()); wm.castShadow = wm.receiveShadow = true; wm.name = 'capitolio_podium'; group.add(wm); }

  // ---- the paving: the forecourt, the esplanade, the walks, the rings round the round beds (the island's setts, the plaza's stone)
  const look = paveLook(cx, cz, a, 'plaza'), parts = [], paved = [];   // (paved: the pieces' outlines and tops, for the feet on them)
  const top = level + WALK_Y - 0.03;
  for (const r of plan.paths) {
    if (r.hw < 0.5 || r.hd < 0.5) continue;
    const g = paveBox(-r.hw, -r.hd, r.hw, r.hd, level - 0.6, top, look, cx, cz);
    if (g) { parts.push(g.rotateY(a).translate(r.cx, 0, r.cz)); paved.push({ cx: r.cx, cz: r.cz, hx: r.hw, hz: r.hd, a, h: top }); }
  }
  for (const ring of plan.rings) {
    const n = 28, rm = (ring.r0 + ring.r1) / 2, w = ring.r1 - ring.r0, len = (2 * Math.PI * ring.r1) / n + 0.25;
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2, g = paveBox(-w / 2, -len / 2, w / 2, len / 2, level - 0.6, top, look, cx, cz);
      if (g) { const x = ring.x + Math.cos(t) * rm, z = ring.z + Math.sin(t) * rm; parts.push(g.rotateY(-t).translate(x, 0, z)); paved.push({ cx: x, cz: z, hx: w / 2, hz: len / 2, a: -t, h: top }); }
    }
  }

  // ---- the lamp posts: down both sides of the esplanade, along the forecourt, round the round beds, along the front wall
  const lp = [];
  const lamp = (x, z, y, twin = false) => { lp.push([x, y, z, twin]); grid.add({ x0: x - 0.45, z0: z - 0.45, x1: x + 0.45, z1: z + 0.45, h: y + 5, small: true }); };
  const lampUV = (u, v, twin) => { const [x, z] = W(u, v); if (!plan.stairZone(x, z, 1)) lamp(x, z, level + WALK_Y, twin); };
  for (const e of [-1, 1]) {
    for (let v = F + 14; v <= vTop - 2; v += 10) lampUV(e * 20.6, v, true);
    for (let u = 26; u <= uMax - 2; u += 14) lampUV(e * u, F + 8.2);
    for (let k = 0; k < 4; k++) { const t = (k / 4) * Math.PI * 2 + Math.PI / 4; lampUV(e * 53 + Math.cos(t) * 10, rv + Math.sin(t) * 10); }
    for (let u = 34; u <= uMax - 2; u += 16) lampUV(e * u, vEnd - 2);
  }

  // ---- the stone bollards: a row along the forecourt's edge and the big plain blocks at the esplanade's corners
  const stones = [];
  const block = (u, v, w, h, d) => { const [x, z] = W(u, v); if (plan.stairZone(x, z, 0.5)) return; stones.push(new THREE.BoxGeometry(w, h, d).translate(x, level + h / 2, z)); grid.add({ cx: x, cz: z, hx: w / 2, hz: d / 2, a, h: level + h, small: true }); };
  for (const e of [-1, 1]) {
    for (let u = 24; u <= uMax - 2; u += 6) block(e * u, F + 9.3, 0.45, 0.8, 0.45);
    block(e * 24.5, vTop - 2, 2.4, 1.6, 2.4); block(e * 24.5, F + 11, 2.4, 1.6, 2.4);
  }

  // ---- the Parque Central: walks from José Martí's column to the corners and the sides' middles, a ring round it, the column with
  // his statue in white marble, benches along the walks, lamp posts
  const marble = [], benches = [];
  {
    const pk = plan.park, pcx = pk.cx, pcz = pk.cz, plook = paveLook(pcx, pcz, 0, 'plaza'), y0 = hAt(pcx, pcz);
    const pave = (x0, z0, x1, z1, w) => {   // a walk in short flat pieces, each at its own ground's height
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 3.5)), ang = Math.atan2(x1 - x0, z1 - z0);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, h = hAt(x, z);
        const g = paveBox(-w / 2, -L / n / 2 - 0.15, w / 2, L / n / 2 + 0.15, h - 0.6, h + WALK_Y - 0.03, plook, pcx, pcz);
        if (g) { parts.push(g.rotateY(ang).translate(x, 0, z)); paved.push({ cx: x, cz: z, hx: w / 2, hz: L / n / 2 + 0.15, a: ang, h: h + WALK_Y - 0.03 }); }
      }
    };
    for (let k = 0; k < 8; k++) {
      const t = (k / 8) * Math.PI * 2, ex = Math.cos(t), ez = Math.sin(t);
      const reach = Math.min(Math.abs(ex) > 1e-3 ? (pk.hw - 0.5) / Math.abs(ex) : Infinity, Math.abs(ez) > 1e-3 ? (pk.hd - 0.5) / Math.abs(ez) : Infinity);
      pave(pcx + ex * 15, pcz + ez * 15, pcx + ex * reach, pcz + ez * reach, k % 2 ? 4 : 5.5);
      for (let r = 25; r < reach - 6; r += 11) for (const sd of [-1, 1]) {   // a bench either side, facing the walk
        const bx = pcx + ex * r - ez * 3.6 * sd, bz = pcz + ez * r + ex * 3.6 * sd, h = hAt(bx, bz), f = Math.atan2(ez * sd, -ex * sd);
        const m4 = new THREE.Matrix4().makeTranslation(bx, h, bz).multiply(new THREE.Matrix4().makeRotationY(f));
        benches.push(new THREE.BoxGeometry(1.9, 0.08, 0.5).translate(0, 0.45, 0).applyMatrix4(m4), new THREE.BoxGeometry(1.9, 0.45, 0.07).translate(0, 0.72, -0.24).applyMatrix4(m4));
        for (const e of [-0.8, 0.8]) benches.push(new THREE.BoxGeometry(0.08, 0.45, 0.45).translate(e, 0.22, 0).applyMatrix4(m4));
      }
      const lx = pcx + ex * (reach * 0.55) + ez * 2.8, lz = pcz + ez * (reach * 0.55) - ex * 2.8;
      lamp(lx, lz, hAt(lx, lz) + WALK_Y);
    }
    for (let k = 0; k < 32; k++) {   // the ring round the column
      const t = (k / 32) * Math.PI * 2, rm = 12.5, len = (2 * Math.PI * 15) / 32 + 0.3, x = pcx + Math.cos(t) * rm, z = pcz + Math.sin(t) * rm, h = hAt(x, z);
      const g = paveBox(-2.5, -len / 2, 2.5, len / 2, h - 0.6, h + WALK_Y - 0.03, plook, pcx, pcz);
      if (g) { parts.push(g.rotateY(-t).translate(x, 0, z)); paved.push({ cx: x, cz: z, hx: 2.5, hz: len / 2, a: -t, h: h + WALK_Y - 0.03 }); }
    }
    // the monument: a stepped base, the tall pedestal with its cornice, the figure in marble looking west, to the Capitolio
    const steps = [[7, 0.35], [6.2, 0.7], [5.4, 1.05]];
    for (const [w, h] of steps) marble.push(new THREE.BoxGeometry(w, 0.4, w).translate(pcx, y0 - 0.05 + h - 0.2, pcz));
    marble.push(new THREE.BoxGeometry(3.2, 4.6, 3.2).translate(pcx, y0 + 1.05 + 2.3, pcz));
    marble.push(new THREE.BoxGeometry(3.8, 0.5, 3.8).translate(pcx, y0 + 1.05 + 0.25, pcz));
    marble.push(new THREE.BoxGeometry(3.9, 0.45, 3.9).translate(pcx, y0 + 5.65 + 0.22, pcz));
    marble.push(new THREE.BoxGeometry(2.4, 1.3, 2.4).translate(pcx, y0 + 6.1 + 0.65, pcz));
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) marble.push(new THREE.BoxGeometry(dz ? 2.0 : 0.12, 2.2, dx ? 2.0 : 0.12).translate(pcx + dx * 1.62, y0 + 3.2, pcz + dz * 1.62));   // its panels
    statueFigure(marble, pcx, y0 + 7.4, pcz, 1.55, -Math.PI / 2);
    grid.add({ cx: pcx, cz: pcz, hx: 3.5, hz: 3.5, a: 0, h: y0 + 1.1 });
    grid.add({ cx: pcx, cz: pcz, hx: 1.9, hz: 1.9, a: 0, h: y0 + 11 });
  }

  // ---- the Fuente de la India: her square at the Prado's south end, the round basin, the pedestal with its dolphins, her seated figure
  {
    const q = plan.india, h = hAt(q.cx, q.cz), qlook = paveLook(q.cx, q.cz, 0, 'plaza');
    const g = paveBox(-q.hw, -q.hd, q.hw, q.hd, h - 0.8, h + WALK_Y - 0.03, qlook, q.cx, q.cz);
    if (g) { parts.push(g.translate(q.cx, 0, q.cz)); paved.push({ cx: q.cx, cz: q.cz, hx: q.hw, hz: q.hd, a: 0, h: h + WALK_Y - 0.03 }); }
    const fx = q.cx, fz = q.cz, y = h + WALK_Y;
    const ring = new THREE.LatheGeometry([[4.6, 0], [4.9, 0], [4.9, 0.75], [4.5, 0.85], [4.3, 0.75], [4.3, 0.2]].map(([r, z]) => new THREE.Vector2(r, z)), 40);
    marble.push(ring.translate(fx, y, fz));
    marble.push(new THREE.CylinderGeometry(1.5, 1.8, 1.6, 16).translate(fx, y + 0.8, fz));
    marble.push(new THREE.BoxGeometry(2.2, 1.6, 2.2).translate(fx, y + 2.4, fz));
    marble.push(new THREE.BoxGeometry(2.6, 0.3, 2.6).translate(fx, y + 3.35, fz));
    for (let k = 0; k < 4; k++) {   // the four dolphins at the pedestal's foot
      const t = (k / 4) * Math.PI * 2 + Math.PI / 4, dx = Math.cos(t), dz = Math.sin(t);
      marble.push(new THREE.SphereGeometry(1, 8, 6).scale(0.35, 0.35, 0.7).rotateY(-t + Math.PI / 2).rotateX(0.5).translate(fx + dx * 1.9, y + 0.9, fz + dz * 1.9));
      marble.push(new THREE.ConeGeometry(0.22, 0.6, 6).translate(fx + dx * 2.35, y + 0.55, fz + dz * 2.35));
    }
    statueFigure(marble, fx, y + 3.5, fz, 1.5, -Math.PI / 2, 'seated');
    const water = new THREE.Mesh(new THREE.CircleGeometry(4.35, 40).rotateX(-Math.PI / 2).translate(fx, y + 0.62, fz),
      new THREE.MeshStandardMaterial({ color: '#3d6f7c', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.85 }));
    water.receiveShadow = true; group.add(water);
    grid.add({ cx: fx, cz: fz, hx: 4.9, hz: 4.9, a: 0, h: y + 0.85 });
    grid.add({ cx: fx, cz: fz, hx: 1.3, hz: 1.3, a: 0, h: y + 6 });
    for (const e of [-1, 1]) lamp(fx + e * 8, fz - 7, y);
  }

  if (parts.length) { const pave = new THREE.Mesh(mergeGeometries(parts), sidewalkMaterial()); pave.receiveShadow = true; pave.name = 'capitolio_paving'; group.add(pave); }
  if (marble.length) {
    const g = mergeGeometries(marble.map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => { for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k); return x; }));
    const mm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#efece4', roughness: 0.42 })); mm.castShadow = mm.receiveShadow = true; mm.name = 'capitolio_marble'; group.add(mm);
  }
  if (benches.length) {
    const g = mergeGeometries(benches.map((x) => x.toNonIndexed()));
    const bm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#2f3b2c', roughness: 0.6, metalness: 0.3 })); bm.castShadow = true; group.add(bm);
  }

  // the bronze standards on the front cheeks, and the lamp posts
  for (const [x, y, z] of standards) lp.push([x, y, z, false]);
  const posts = lampPosts(lp);
  const postMesh = new THREE.Mesh(posts.solid, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 }));
  postMesh.castShadow = postMesh.receiveShadow = true; postMesh.name = 'capitolio_lamps'; group.add(postMesh);
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, transparent: true, opacity: 0.85, emissive: '#ffcf86', emissiveIntensity: 0 });
  group.add(new THREE.Mesh(posts.glass, glassMat));
  // after dark: the lanterns lit, a halo round each
  const gc = document.createElement('canvas'); gc.width = gc.height = 64;
  const gx = gc.getContext('2d'), grad = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [t, al] of [[0, 1], [0.25, 0.55], [0.6, 0.12], [1, 0]]) grad.addColorStop(t, `rgba(255,255,255,${al})`);
  gx.fillStyle = grad; gx.fillRect(0, 0, 64, 64);
  const halo = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(gc), color: '#ffd08a', size: 2.2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(posts.tops.flat(), 3));
  const halos = new THREE.Points(hg, halo); halos.visible = false; halos.renderOrder = 3; group.add(halos);
  night.push((v) => { glassMat.emissiveIntensity = 2.2 * v; halo.opacity = 0.9 * v; halos.visible = v > 0.02; });

  if (stones.length) {
    const g = mergeGeometries(stones), n = g.attributes.position.count, cl = new Float32Array(n * 3), st = new Float32Array(n * 4), col = new THREE.Color('#e6dfcf');
    for (let i = 0; i < n; i++) { cl.set([col.r, col.g, col.b], i * 3); st.set([0, 0.61, 0, 0], i * 4); }
    g.setAttribute('color', new THREE.BufferAttribute(cl, 3)); g.setAttribute('aStone', new THREE.BufferAttribute(st, 4));
    const sm = new THREE.Mesh(g, stoneMat());
    sm.castShadow = sm.receiveShadow = true; group.add(sm);
  }

  // ---- the map: the building's outline (the wings, the hemicycles' ends, the central block and the stair)
  const out = [[-109, 0], [-105, -12], [-98, -20], [-80, -25], [-27, -25], [-27, -47], [27, -47], [27, -25], [80, -25], [98, -20], [105, -12], [109, 0],
    [105, 12], [98, 20], [80, 25], [27, 25], [27, 26], [19, 26], [19, 47], [-19, 47], [-19, 26], [-27, 26], [-27, 25], [-80, 25], [-98, 20], [-105, 12]]
    .map(([u, v]) => L2W(u * S, v * S));   // (u, v) in the Blender plan's metres about the wings' middle; v out of the front
  const xs = out.map((p) => p[0]), zs = out.map((p) => p[1]);
  const building = { poly: out, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), style: 'capitolio', h: base + 72 };
  building.name = 'EL CAPITOLIO';
  return { decks, paved, building, buildings: [building, teatro].filter(Boolean), setNight: (v) => night.forEach((f) => f(v)), level };
}
