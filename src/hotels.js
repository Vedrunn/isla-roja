// The beach hotels of Playa del Este (tools/buildings/building21.py): three modelled hotels in the plots the district reorganization lays
// out for hotels (reorganize.js). They are hero buildings like the rest of the city (herobuildings.js: three detail levels, instanced,
// culled, occluding, their rooms lit at night). This file says what each one is (size and solid boxes, in the model's own frame), grades
// each plot level with its pavement so one walks and drives straight up to the door, and lays the walkable paving. One cannot go inside.

/** The front of the building stands this far in front of the plot's middle; the model's grounds reach 11.6 m in front of it and 6.4 m
 *  behind it (building21.py APRON_Y, TERRACE_Y). */
const FRONT = 4, APRON = 11.6, TERRACE = 6.4, LA = 36, LB = 13;

// ---- the solid boxes: [x from, x to, y from, y to, height] (x along the front from its left end, y back from the front; no height: the
// whole building, and it hides what is behind it)
const post = (x, y, r = 0.2, h = 3.5) => [x - r, x + r, y - r, y + r, h];
const grounds = (door, px0, px1) => [
  [0.5, door - 7.6, -9.6, -7.8, 0.5], [door + 7.6, LA - 0.5, -9.6, -7.8, 0.5],   // the planters
  post(LA - 1, -10.6, 0.1, 8.6),                                                   // the flag pole
  [px0, px1, LB + 1.6, LB + 5.8, 0.46],                                           // the pool
  [-1.6, LA + 1.6, LB + TERRACE - 0.25, LB + TERRACE + 0.3, 1.3],                // the terrace's rail, over the drop to the shore
  [-1.75, -1.35, LB + 0.2, LB + TERRACE, 1.3], [LA + 1.35, LA + 1.75, LB + 0.2, LB + TERRACE, 1.3],
];
const HOTEL = (name, H, boxes) => ({ name, kind: 'row', LA, LB, H, flat: 3.5, tex: 'stucco', boxes, side: [0, 0, 0, 0], tallEnd: 0,
  dist: [0, 55, 130], ownShadow: true });

export const HOTEL_MODELS = {
  building21: HOTEL('Hotel Marazul', 25.5, [[0, LA, 3, LB], [2, 11, 2.05, 2.25, 3.7],
    ...Array.from({ length: 7 }, (_, i) => post(0.45 + (i * (LA - 0.9)) / 6, 0.45, 0.28, 4)), post(12.6, -5.9, 0.3), post(23.4, -5.9, 0.3), ...grounds(18, 5, 17)]),
  building22: HOTEL('Hotel Atlántico', 17, [[0, 29.5, 0.6, LB], [29.5, 33, 0.9, 12.1, 14.5], [33, 35.6, 2.8, 10.2, 14.5], [25.4, 26.5, -0.95, 0.6, 16],
    post(9.4, -4.8, 0.15), post(18.6, -4.8, 0.15), ...grounds(14, 4, 16)]),
  building23: HOTEL('Hotel Caribe', 27, [[10.5, 25.5, 0.5, LB], [0, 10.5, 1.6, LB, 10.4], [25.5, LA, 1.6, LB, 10.4], [0.5, 10, 0.85, 1.05, 2.7], [26, 35.5, 0.85, 1.05, 2.7],
    ...[3, 11].map((i) => post(11.5 + (13 * i) / 14, -2.15 - 3.6 * Math.sin((Math.PI * i) / 14), 0.12)), ...grounds(18, 13, 24)]),
};

/** Which hotel and which paint each plot takes, west to east: no two neighbours alike. */
const CAST = [
  ['building21', [1.0, 1.0, 1.0]], ['building22', [1.05, 0.95, 0.78]], ['building23', [0.86, 0.98, 1.08]],
  ['building22', [1.08, 0.9, 0.84]], ['building21', [1.03, 0.97, 0.82]],
];

/**
 * ctx: { plots (the hotel plots of reorganize.js), H (the height grid, changed here), cols, rows, S, X0, Z0, hAt, idx, inSite, SIDEWALK }.
 * Returns { sites (hero sites for buildHeroes), decks, gardens (trees [kind, x, z, scale]), labels }.
 */
export function planHotels({ plots, H, cols, rows, S, X0, Z0, hAt, idx, inSite, SIDEWALK }) {
  const sites = [], decks = [], gardens = [], labels = [];
  plots.slice().sort((a, b) => a.x - b.x).forEach((p, n) => {
    const [id, wall] = CAST[n % CAST.length], M = HOTEL_MODELS[id];
    const c = Math.cos(p.a), s = Math.sin(p.a), W = (lx, lz) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
    const hw = p.o.pw / 2, hd = p.o.fz + 1.2;
    // the ground floor at the pavement's height before the door (the middle of what the street does along the front)
    const along = [];
    for (let lx = -14; lx <= 14; lx += 3.5) along.push(hAt(...W(lx, hd + 2)));
    along.sort((a, b) => a - b);
    const g = Math.max(1.3, along[along.length >> 1]), y = g + 0.06;
    grade(p, g, hw, hd);
    const at = (x, z) => W(x - LA / 2, FRONT - z);   // the model's frame (x along the front, z back from it) to the world
    const [cx, cz] = at(LA / 2, LB / 2);
    const hero = { id, kind: 'row', LA, LB, H: M.H, C: 0, k: 1, kz: 1, boxes: M.boxes, side: M.side,
      look: { wall, trim: [1, 1, 1], wood: [1, 1, 1] } };
    sites.push({ kind: 'hero', hero, corner: at(0, 0), u: [c, -s], b: [-s, -c], m: 1, y, cx, cz, hw: LA / 2, hd: LB / 2, c, s, quarter: p.quarter });
    // the forecourt (to under the lobby's front) and the pool terrace: flat floors one walks and drives on
    const pad = (lx0, lz0, lx1, lz1) => { const [x, z] = W((lx0 + lx1) / 2, (lz0 + lz1) / 2); return { pad: true, cx: x, cz: z, hx: (lx1 - lx0) / 2, hz: (lz1 - lz0) / 2, a: p.a, c, s, y: y + 0.05 }; };
    decks.push(pad(-LA / 2 - 1.5, FRONT - 3.2, LA / 2 + 1.5, FRONT + APRON), pad(-LA / 2 - 1.5, FRONT - LB - TERRACE, LA / 2 + 1.5, FRONT - LB));
    // palms round the grounds, clear of the paving
    for (const [lx, lz, sc] of [[-21, 14, 1.0], [21, 13, 1.1], [-21.5, 4, 0.9], [21.5, 2, 0.95], [-21, -8, 1.05], [21, -10, 0.9], [-14, -19.5, 1.1], [-2, -20.5, 0.95], [13, -19.5, 1.05]]) {
      const [x, z] = W(lx, lz);
      if (idx.onAny(x, z) > SIDEWALK + 0.5 && !inSite(x, z, 0.5, p.site)) gardens.push(['palm', x, z, sc]);
    }
    // where the land falls away under the terrace wall, thickets of sea grape hold the bank
    for (let lx = -21; lx <= 21; lx += 2.3) for (let k = 0; k < 3; k++) {
      const h = Math.sin((p.x + lx) * 12.9898 + k * 78.233) * 43758.5453, r = h - Math.floor(h);
      const [x, z] = W(lx + r * 1.6 - 0.8, FRONT - LB - TERRACE - 1.2 - k * 2.2 - r), gy = hAt(x, z);
      if (gy > 0.9 && gy < y - 0.8 && idx.onAny(x, z) > SIDEWALK + 0.5 && !inSite(x, z, 0.5, p.site)) gardens.push(['bush', x, z, 0.9 + r * 0.8]);
    }
    labels.push({ text: M.name.toUpperCase(), x: cx, z: cz, kind: 'poi' });
  });

  /** The plot's ground to the height g, running out into the land round it over 9 m. Roads, their pavements and other buildings' lots
   *  are left as they are. */
  function grade(p, g, hw, hd) {
    const c = Math.cos(p.a), s = Math.sin(p.a), FADE = 9, R = Math.hypot(hw, hd) + FADE + 2;
    // levelled no wider than the terrace and its wall, and a little short of the wall at the back: the fall to the shore stays behind it
    const half = Math.min(hw, LA / 2 + 1), back = -(FRONT - LB - TERRACE) - 1.4;
    for (let j = Math.max(0, Math.floor((p.z - R - Z0) / S)); j <= Math.min(rows - 1, Math.ceil((p.z + R - Z0) / S)); j++) {
      for (let i = Math.max(0, Math.floor((p.x - R - X0) / S)); i <= Math.min(cols - 1, Math.ceil((p.x + R - X0) / S)); i++) {
        const x = X0 + i * S, z = Z0 + j * S, dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
        const d = Math.hypot(Math.max(0, Math.abs(lx) - half), Math.max(0, lz - hd - 1.5, -back - lz));
        const k = j * cols + i;
        if (d >= FADE || H[k] < 0.4 || idx.onAny(x, z) < SIDEWALK + 0.3 || inSite(x, z, 1, p.site)) continue;
        if (d > 0 && H[k] < 2.4) continue;   // (the beach and the sea are never filled in round a plot: it would stand a cliff at the water)
        const t = 1 - d / FADE;
        H[k] += (g - H[k]) * t * t * (3 - 2 * t);
      }
    }
  }
  return { sites, decks, gardens, labels };
}
