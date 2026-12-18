// Hand corrections to the traced road network, for the places where the drawing's lines make a junction nobody would build. Like capitolioRoads
// (nmcapitolio.js) this works on the roads in pixels of the drawing, before they are laid; every road is found by its ends, so if the traced roads are
// not the ones a correction was written for it leaves them as they are.
import { PX, SCALE, OX, OZ } from './nmdata.js';
import { ROAD_WIDTH } from './nmroads.js';
import { addBed } from './nmcapitolio.js';

const UNPX = (x, z) => [(x - OX) / SCALE, (z - OZ) / SCALE];
const near = (p, x, y, r = 0.6) => !!p && Math.abs(p[0] - x) < r && Math.abs(p[1] - y) < r;

/** A cubic Hermite curve from p0 (heading t0) to p1 (heading t1), a point about every `step` metres between them (the ends not included). */
function hermite(p0, t0, p1, t1, step = 3) {
  const c = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), n = Math.max(2, Math.round(c / step)), out = [];
  for (let k = 1; k < n; k++) {
    const u = k / n, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, d = -2 * u3 + 3 * u2, e = u3 - u2;
    out.push([a * p0[0] + b * c * t0[0] + d * p1[0] + e * c * t1[0], a * p0[1] + b * c * t0[1] + d * p1[1] + e * c * t1[1]]);
  }
  return out;
}

/**
 * La Víbora, west of the street that runs north from the avenue (about (-208, 175)): the traced avenue climbs to a hump at (-237, 169), where the road
 * from the north-west also ends, a sharp left turn of the one into the other with the avenue's two halves a few metres apart. Laid out so that a driver
 * would know it: the avenue runs straight from west to east (the line of its western stretch, to where the traced one is again on it a hundred metres east),
 * the north-west road meets it at a right angle, and the street from the north (which stays where it is) ends on the avenue where the avenue now runs.
 * `roads`: the roads as traced and as capitolioRoads leaves them. Returns the roads to lay (a new array when something was changed).
 */
export function tidyRoads(roads) {
  const find = (f) => roads.findIndex((r) => r && f(r));
  const i2 = find((r) => r.pts.length > 5 && near(r.pts[0], 727, 549)),            // the avenue, east of the hump
    i62 = find((r) => r.pts.length > 5 && near(r.pts.at(-1), 726.5, 548.5)),        // the avenue, west of it
    i100 = find((r) => r.pts.length > 5 && near(r.pts[0], 726, 548)),               // the road to the north-west
    i538 = find((r) => r.pts.length === 2 && near(r.pts[0], 740, 500, 0.1) && near(r.pts[1], 739.98, 551.25, 0.1));   // the street from the north
  const k62 = i62 < 0 ? -1 : roads[i62].pts.findIndex((p) => near(p, 705.59, 556.09, 0.05)), k100 = i100 < 0 ? -1 : roads[i100].pts.findIndex((p) => near(p, 720.37, 540.62, 0.05));
  if ([i2, i62, i100, i538, k62, k100].some((v) => v < 0) || !near(roads[i2].pts[2], 768, 553, 0.05) || new Set([i2, i62, i100, i538]).size < 4) {
    console.warn('nmstreets: the avenue at La Víbora is not as traced: it is left as it is'); return roads;
  }
  const out = roads.slice();
  out.forEach((r, i) => { if (r && r.pts.length === 2 && r.pts.every((p) => near(p, 726.5, 548.5, 1.2))) out[i] = null; });   // (the three scraps of the hump)

  const A = PX(705.59, 556.09), E = PX(768, 553), axisZ = (x) => A[1] + ((E[1] - A[1]) * (x - A[0])) / (E[0] - A[0]);
  const L = Math.hypot(E[0] - A[0], E[1] - A[1]), ux = (E[0] - A[0]) / L, uz = (E[1] - A[1]) / L;
  const N = [-240, axisZ(-240)];                       // where the road from the north-west meets the avenue
  const toPx = ([x, z]) => UNPX(x, z);
  // the avenue: straight from the end of its western stretch, through the new junction, to its traced line again
  out[i62] = { ...roads[i62], pts: [...roads[i62].pts.slice(0, k62 + 1), toPx(N)] };
  out[i2] = { ...roads[i2], pts: [toPx(N), roads[i2].pts[2], ...roads[i2].pts.slice(3)] };
  // the road from the north-west: it leaves the avenue square, then bends to the line it was traced on
  const q = roads[i100].pts.map((p) => PX(...p)), p1 = q[k100], p2 = q[k100 + 1], t1 = [p2[0] - p1[0], p2[1] - p1[1]], tl = Math.hypot(...t1);
  const bend = hermite(N, [uz, -ux], p1, [t1[0] / tl, t1[1] / tl]);
  out[i100] = { ...roads[i100], pts: [toPx(N), ...bend.map(toPx), ...roads[i100].pts.slice(k100)] };
  // the ground under the new line is levelled like the streets round the Capitolio (the bake levelled it under the old one)
  addBed([A, N, E], ROAD_WIDTH.main / 2);
  addBed([N, ...bend, p1, PX(...roads[i100].pts[k100 + 1]), PX(...roads[i100].pts[k100 + 2])], ROAD_WIDTH.main / 2);
  // the street from the north goes on to the avenue
  const sx = PX(...roads[i538].pts[1])[0];
  out[i538] = { ...roads[i538], pts: [roads[i538].pts[0], UNPX(sx, axisZ(sx))] };
  console.info('nmstreets: the avenue at La Víbora straightened, the road from the north-west meets it at a right angle');
  return out.filter(Boolean);
}
