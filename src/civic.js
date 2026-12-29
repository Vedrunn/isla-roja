// The civic buildings of 1970 Cuba (tools/civic): the cathedral with its atrium and its cemetery, the holiday apartments and the
// restaurant of Playa del Este, and the safehouse. They are hero buildings like the rest of the city (herobuildings.js: three detail
// levels, instanced, culled, occluding). This file says what each one is, stands each on its lot square to its street, grades the lot
// level with its pavement and lays its walkable floors (atrium, cemetery, terraces). One cannot go inside any of them.

import { CIVIC } from './civicdata.js';

const MODEL = (id, more) => {
  const c = CIVIC[id];
  return { name: c.name, kind: 'row', LA: c.LA, LB: c.LB, H: c.H, boxes: c.boxes, hides: c.hides, tex: 'casa', flat: 2, side: [0, 0, 0, 0], tallEnd: 0, ...more };
};
// (dist: where the far and box levels take over, from the model's middle. The big ones are 30 m to their corners, and have open ground
// beside them: their own box level throws their shadow, not a solid block round them.)
export const CIVIC_MODELS = {
  iglesia: MODEL('iglesia', { dist: [0, 65, 170], ownShadow: true, tex: 'sillar' }),   // (the houses' maps, and dressed stone)
  parroquia: MODEL('parroquia', { dist: [0, 75, 180], ownShadow: true, tex: 'sillar' }),
  camposanto: MODEL('camposanto', { dist: [0, 55, 130], ownShadow: true, noMap: true }),
  apartamentos: MODEL('apartamentos', { dist: [0, 55, 130], ownShadow: true }),
  restaurante: MODEL('restaurante', { dist: [0, 45, 120], ownShadow: true }),
  casa_segura: MODEL('casa_segura', {}),
};

/** The paint of each copy (multipliers on the models' white render and joinery, which are 0.78). */
const LOOK = (wall, wood) => ({ wall: wall.map((v) => v / 0.78), trim: [1, 1, 1], wood: wood.map((v) => v / 0.78) });
const PAINT = {
  iglesia: [LOOK([0.72, 0.64, 0.48], [0.3, 0.2, 0.12])],
  parroquia: [LOOK([0.74, 0.6, 0.34], [0.07, 0.2, 0.24])],
  camposanto: [LOOK([0.76, 0.74, 0.68], [0.25, 0.18, 0.1])],
  apartamentos: [LOOK([0.78, 0.76, 0.68], [0.74, 0.74, 0.7]), LOOK([0.56, 0.7, 0.76], [0.76, 0.76, 0.72])],
  restaurante: [LOOK([0.78, 0.73, 0.6], [0.1, 0.3, 0.45])],
  casa_segura: [LOOK([0.74, 0.55, 0.3], [0.07, 0.25, 0.12])],
};

/** The parish church's yard, and where its lot is sought (pixels of the drawing, in turn until one has room): a quiet quarter. */
export const PARISH = { hw: 26, hd: 30, FRONT: 28, at: [[560, 330], [820, 600], [480, 300], [620, 560]] };   // (hd: 2 m spare before the wall, for a bending street)
/** Where the cathedral's lot is sought (game metres): the open ground north-west of the Plaza Central. */
export const CHURCH_AT = [-135, -128];
/** The church's precinct: the atrium and church 26 m wide, a metre's way, the cemetery 28 m, both 46 m deep. */
export const PRECINCT = { hw: 28, hd: 24, CHURCH: -27.5, CEMETERY: -0.5, FRONT: 23.5 };

/**
 * One model on a lot. `lot`: { cx, cz, a } (the lot's +z faces its street); lx: where the model's left end stands along the lot, lz: where
 * its front line stands across it; y: its floor. Returns { site (for buildHeroes), decks, at(x, y): a point of the model in the world }.
 */
function stand(id, lot, lx, lz, y, quarter, copy = 0) {
  const M = CIVIC_MODELS[id], F = CIVIC[id], c = Math.cos(lot.a), s = Math.sin(lot.a);
  const W = (px, pz) => [lot.cx + px * c + pz * s, lot.cz - px * s + pz * c];
  const at = (x, v) => W(lx + x, lz - v);   // (the model's frame: x along its front, v back from it)
  const [cx, cz] = at(M.LA / 2, M.LB / 2), paint = PAINT[id];
  // (side: the copy's seed, the ground under its floor, its wear: read by the wall shaders of housemodels.js)
  const hero = { ...M, id, k: 1, kz: 1, C: 0, look: paint[copy % paint.length], side: [0.17 + 0.31 * copy, -0.05, 0.3, 0] };
  const site = { kind: 'hero', hero, corner: at(0, 0), u: [c, -s], b: [-s, -c], m: 1, y, cx, cz, hw: M.LA / 2, hd: M.LB / 2, c, s, quarter };
  // the floors one walks on; the higher first (where two overlap, the first gives the height)
  const decks = [...F.floors].sort((p, q) => q[4] - p[4]).map(([x0, x1, y0, y1, h]) => {
    const [px, pz] = at((x0 + x1) / 2, (y0 + y1) / 2);
    return { pad: true, cx: px, cz: pz, hx: (x1 - x0) / 2, hz: (y1 - y0) / 2, a: lot.a, c, s, y: y + 0.02 + h };
  });
  return { site, decks, at, y, a: lot.a };
}

/**
 * ctx: { H (the height grid, changed here), cols, rows, S, X0, Z0, hAt, idx, inSite, SIDEWALK, church (the precinct's lot, found by
 * nmworld), safe (the safehouse's lot), plots (the 'resort' and 'restaurant' plots of reorganize.js) }.
 * Returns { sites (hero sites for buildHeroes), decks, labels, church: { x, z, front, heading } | null, spots (civiclife.js) }.
 */
export function planCivic({ H, cols, rows, S, X0, Z0, hAt, idx, inSite, SIDEWALK, church, parish, safe, plots }) {
  const sites = [], decks = [], labels = [];
  const spots = { atrium: null, cemetery: null, parish: null, safehouse: null, apartments: [], restaurants: [] };
  const put = (m) => { sites.push(m.site); decks.push(...m.decks); return m; };

  /** The middle height of the ground along the front of a lot, out by its pavement. */
  const street = (lot, half, out) => {
    const c = Math.cos(lot.a), s = Math.sin(lot.a), h = [];
    for (let lx = -half; lx <= half + 0.01; lx += half / 4) h.push(hAt(lot.cx + lx * c + out * s, lot.cz - lx * s + out * c));
    h.sort((p, q) => p - q);
    return Math.max(1.3, h[h.length >> 1]);
  };
  /** The lot's ground to the height g, running out into the land round it over `fade` m. Roads, their pavements and other lots stay. */
  const grade = (lot, hw, hd, g, fade, own) => {
    const c = Math.cos(lot.a), s = Math.sin(lot.a), R = Math.hypot(hw, hd) + fade + 2;
    for (let j = Math.max(0, Math.floor((lot.cz - R - Z0) / S)); j <= Math.min(rows - 1, Math.ceil((lot.cz + R - Z0) / S)); j++) {
      for (let i = Math.max(0, Math.floor((lot.cx - R - X0) / S)); i <= Math.min(cols - 1, Math.ceil((lot.cx + R - X0) / S)); i++) {
        const x = X0 + i * S, z = Z0 + j * S, dx = x - lot.cx, dz = z - lot.cz, lx = dx * c - dz * s, lz = dx * s + dz * c;
        const d = Math.hypot(Math.max(0, Math.abs(lx) - hw), Math.max(0, Math.abs(lz) - hd)), k = j * cols + i;
        if (d >= fade || H[k] < 0.4 || idx.onAny(x, z) < SIDEWALK + 0.3 || inSite(x, z, 1, own)) continue;
        const t = 1 - d / fade;
        H[k] += (g - H[k]) * t * t * (3 - 2 * t);
      }
    }
  };

  // ---- the cathedral and its cemetery
  let churchAt = null;
  if (church) {
    const g = street(church, church.hw, church.hd + 2), y = g + 0.06;
    grade(church, church.hw + 1.5, church.hd + 1.5, g, 14, church);
    const m = put(stand('iglesia', church, PRECINCT.CHURCH, PRECINCT.FRONT, y, 'centro'));
    const yard = put(stand('camposanto', church, PRECINCT.CEMETERY, PRECINCT.FRONT, y, 'centro'));
    spots.atrium = m; spots.cemetery = { ...yard, candles: CIVIC.camposanto.candles };
    const [x, z] = m.at(13, 25);
    churchAt = { x, z, front: church.front, heading: church.heading };
    const [gx, gz] = yard.at(14, 23);
    labels.push({ text: 'CAMPOSANTO', x: gx, z: gz, kind: 'poi' });
  }

  // ---- the parish church in its garden
  if (parish) {
    const g = street(parish, parish.hw, parish.hd + 2), y = g + 0.06;
    grade(parish, parish.hw + 1.5, parish.hd + 1.5, g, 16, parish);
    spots.parish = put(stand('parroquia', parish, -PARISH.hw, PARISH.FRONT, y, 'centro'));
    const [x, z] = spots.parish.at(26, 37);
    labels.push({ text: 'PARROQUIA DEL SANTO ÁNGEL', x, z, kind: 'poi' });
  }

  // ---- the safehouse: the house with the green door, on the lot the taxi's street goes by
  if (safe) {
    const M = CIVIC_MODELS.casa_segura, g = street(safe, 4, M.LB / 2 + 1), y = g + 0.06;
    grade(safe, safe.hw, safe.hd, g, 6, safe);
    spots.safehouse = put(stand('casa_segura', safe, -M.LA / 2, M.LB / 2, y, 'centro'));
  }

  // ---- Playa del Este: the apartment blocks and the restaurants in the plots laid out for them
  let flats = 0, meals = 0;
  for (const p of plots.slice().sort((a, b) => a.x - b.x)) {
    const id = p.kind === 'resort' ? 'apartamentos' : p.kind === 'restaurant' ? 'restaurante' : null;
    if (!id) continue;
    const M = CIVIC_MODELS[id], lot = { cx: p.x, cz: p.z, a: p.a };
    const front = p.o.zc + p.o.d / 2, half = p.o.pw / 2, hd = p.o.fz + 1.2;   // (the model's front stands where the plot's building would)
    const g = street(lot, Math.min(14, half), hd + 2), y = g + 0.06;
    // only under the building and its walk, running out gently behind: levelling the whole plot left a cliff down to the beach
    const walk = id === 'apartamentos' ? 6 : 7, mid = front + (walk - M.LB) / 2;
    grade({ cx: lot.cx + mid * Math.sin(lot.a), cz: lot.cz + mid * Math.cos(lot.a), a: lot.a }, Math.min(half, M.LA / 2 + 2), (walk + M.LB) / 2 + 1.5, g, 14, p.site);
    const m = put(stand(id, lot, -M.LA / 2, front, y, p.quarter, id === 'apartamentos' ? flats++ : meals++));
    spots[id === 'apartamentos' ? 'apartments' : 'restaurants'].push(m);
    const [x, z] = m.at(M.LA / 2, M.LB / 2);
    labels.push({ text: M.name.toUpperCase(), x, z, kind: 'poi' });
  }
  return { sites, decks, labels, church: churchAt, spots };
}
