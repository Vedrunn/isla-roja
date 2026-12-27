// The beach at Playa del Este (tools/buildings/playa.py): thatched sombrillas and deck chairs in loose rows along the water, lifeguard
// towers, changing cabins and a thatched bar at the back of the sand, skiffs drawn up, a volleyball court; coconut palms and sea grapes
// where the sand meets the grass. The pieces are placed here and drawn as the buildings are (herobuildings.js: three detail levels,
// instanced, culled).

/** Each piece's own plot: [width along the shore, depth, height, seen to (metres)]. */
const SIZE = {
  playa_sombrilla: [4.0, 3.6, 3.3, 260], playa_sillas: [4.0, 3.6, 2.4, 220], playa_socorro: [3.0, 3.6, 5.6, 450],
  playa_casetas: [7.6, 3.4, 3.0, 400], playa_ranchon: [8.0, 8.0, 4.6, 450], playa_bote: [2.4, 4.8, 0.8, 220], playa_voley: [10, 16, 2.6, 220],
};
// solid boxes in the piece's frame [x from, x to, y from (the sea side), y to, height]; under 1.2 m one can get over them
const BOXES = {
  playa_sombrilla: [[1.85, 2.15, 2.0, 2.3, 1.1], [0.8, 1.5, 0.65, 2.55, 0.45], [2.5, 3.2, 0.65, 2.55, 0.45]],
  playa_sillas: [[0.85, 1.55, 1.1, 2.2, 0.5], [2.4, 3.1, 0.95, 2.05, 0.5]],
  playa_socorro: [[0.3, 2.7, 1.0, 3.3, 3.4]],
  playa_casetas: [[0.3, 7.3, 1.25, 3.15, 2.9]],
  playa_ranchon: [[2.5, 5.5, 2.8, 3.25, 1.15], [2.5, 2.95, 3.25, 5.2, 1.15], [5.05, 5.5, 3.25, 5.2, 1.15]],
  playa_bote: [[0.4, 2.0, 0.5, 4.3, 0.6]],
  playa_voley: [],
};

export const PLAYA_MODELS = Object.fromEntries(Object.entries(SIZE).map(([id, [LA, LB, H, max]]) =>
  [id, { name: id, kind: 'row', LA, LB, H, flat: 3.5, tex: 'stucco', boxes: BOXES[id], side: [0, 0, 0, 0], tallEnd: 0,
    dist: [0, 26, 70], max, ownShadow: true }]));

/**
 * The shore itself: where the land fell to the sea in one step, a beach that slopes into it over a shallow shelf, its waterline eased out
 * of the height grid's stairs. Changes H (the baked heights) in place; call before anything stands on them. Roads and lots are left.
 */
export function shapeShore({ H, cols, rows, S, X0, Z0, idx, inSite, quarterAt }) {
  const i0 = Math.floor((-1760 - X0) / S), i1 = Math.ceil((-600 - X0) / S), j0 = Math.floor((60 - Z0) / S), j1 = Math.ceil((660 - Z0) / S);
  const w = i1 - i0 + 1, h = j1 - j0 + 1, land = new Uint8Array(w * h);
  // land or water, by the majority of the cells round about (which takes the teeth off the waterline)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let n = 0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) n += H[(j0 + j + b) * cols + i0 + i + a] > -0.2 ? 1 : 0;
    land[j * w + i] = n > 12 ? 1 : 0;
  }
  /** Metres from every cell to the nearest cell of the other kind (two sweeps). */
  const away = (kind) => {
    const d = new Float32Array(w * h);
    for (let k = 0; k < w * h; k++) d[k] = land[k] === kind ? 1e9 : 0;
    const look = (i, j, a, b, c) => { if (i + a >= 0 && i + a < w && j + b >= 0 && j + b < h) d[j * w + i] = Math.min(d[j * w + i], d[(j + b) * w + i + a] + c * S); };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { look(i, j, -1, 0, 1); look(i, j, 0, -1, 1); look(i, j, -1, -1, 1.414); look(i, j, 1, -1, 1.414); }
    for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { look(i, j, 1, 0, 1); look(i, j, 0, 1, 1); look(i, j, 1, 1, 1.414); look(i, j, -1, 1, 1.414); }
    return d;
  };
  const dl = away(1), dw = away(0);
  let sd = new Float32Array(w * h);   // (+ inland, - out at sea)
  for (let k = 0; k < w * h; k++) sd[k] = land[k] ? dl[k] - S / 2 : S / 2 - dw[k];
  for (let pass = 0; pass < 2; pass++) {
    const out = Float32Array.from(sd);
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { let t = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) t += sd[(j + b) * w + i + a]; out[j * w + i] = t / 9; }
    sd = out;
  }
  const ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = (j0 + j) * cols + i0 + i, x = X0 + (i0 + i) * S, z = Z0 + (j0 + j) * S, d = sd[j * w + i], old = H[k];
    if (d > 15 || d < -24 || idx.onAny(x, z) < 5 || inSite(x, z, 1) || (quarterAt(x, z) !== 'playa' && quarterAt(x, z - 30) !== 'playa')) continue;
    const beach = -0.2 + d * (d > 0 ? 0.1 : 0.085);
    let t = d > 0 ? (1 - ease(7, 15, d)) * (1 - ease(1.6, 2.6, old)) : 1 - ease(14, 24, -d);   // (banks and rocks keep their height)
    t *= ease(-1760, -1700, x) * (1 - ease(-660, -600, x));
    H[k] = old + (beach - old) * t;
  }
}

/**
 * ctx: { hAt, idx, inSite, quarterAt }. Returns { sites (for buildHeroes), gardens (trees [kind, x, z, scale]), lifeguards }.
 * The same beach in every game.
 */
export function planBeach({ hAt, idx, inSite, quarterAt }) {
  const sites = [], gardens = [], placed = [];
  const rnd = (x, z, s = 0) => { const h = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return h - Math.floor(h); };
  // ---- the shoreline: walking south (towards the sea) down each line across the coast, the first water after the sand
  const shore = [];
  for (let x = -1720; x <= -640; x += 2) {
    for (let z = 90; z < 620; z += 1) {
      if (hAt(x, z) > 0 && hAt(x, z + 1) <= 0 && hAt(x, z + 14) < -0.6 && quarterAt(x, z - 10) === 'playa') { shore.push([x, z]); break; }
    }
  }
  /** The way to the sea at shore point i (the normal of the shoreline round it). */
  const seaward = (i) => {
    const a = shore[Math.max(0, i - 6)], b = shore[Math.min(shore.length - 1, i + 6)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    return [-tz, tx];   // (x runs west to east: this points south, to the water)
  };
  /** Room for `id` this far inland of shore point i? Then it is put there. */
  const put = (id, i, inland, turn = 0, along = 0) => {
    const [sx, sz] = shore[i], [nx, nz] = seaward(i), [LA, LB, H] = SIZE[id];
    const cx = sx - nx * inland + nz * along, cz = sz - nz * inland - nx * along;
    const a = Math.atan2(nx, nz) + turn, c = Math.cos(a), s = Math.sin(a);   // the piece's open side (+z of the game's frame) to the sea
    const W = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    let lo = Infinity, hi = -Infinity;
    for (const [lx, lz] of [[0, 0], [-LA / 2, -LB / 2], [LA / 2, -LB / 2], [-LA / 2, LB / 2], [LA / 2, LB / 2]]) {
      const [wx, wz] = W(lx, lz), h = hAt(wx, wz);
      if (h < 0.15 || h > 2.6 || idx.onAny(wx, wz) < 4 || inSite(wx, wz, 1)) return false;
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    const r = Math.hypot(LA, LB) / 2;
    if (hi - lo > 0.9 || placed.some(([px, pz, pr]) => Math.hypot(px - cx, pz - cz) < pr + r + 0.4)) return false;
    placed.push([cx, cz, r]);
    const y = hAt(cx, cz) - 0.08;
    const tint = [[1, 1, 1], [1, 0.9, 0.8], [0.85, 1, 1.1], [1.1, 1.0, 0.85]][Math.floor(rnd(cx, cz, 5) * 4)];
    const hero = { id, kind: 'row', LA, LB, H, C: 0, k: 1, kz: 1, boxes: BOXES[id], side: [0, 0, 0, 0], noMap: true,
      look: { wall: [1, 1, 1], trim: [1, 1, 1], wood: id === 'playa_sombrilla' ? tint : [1, 1, 1] } };
    sites.push({ kind: 'hero', hero, corner: W(-LA / 2, LB / 2), u: [c, -s], b: [-s, -c], m: 1, y, cx, cz, hw: LA / 2, hd: LB / 2, c, s, quarter: 'playa' });
    return true;
  };
  const n = shore.length;
  if (n < 40) { console.warn('playa: no beach found'); return { sites, gardens }; }
  // the big pieces first, spread along the shore, then the chairs between them. Each tries a few places round its share of the beach
  const spread = (id, count, inlands, phase = 0.5) => {
    for (let k = 0; k < count; k++) {
      const mid = Math.floor(((k + phase) / count) * n);
      search: for (let d = 0; d < 80; d += 4) for (const sg of [1, -1]) for (const inl of inlands) {
        const i = mid + d * sg;
        if (i >= 0 && i < n && put(id, i, inl)) break search;
      }
    }
  };
  spread('playa_ranchon', 3, [20, 16, 24, 13], 0.45);
  spread('playa_socorro', 5, [7, 9, 11], 0.5);
  spread('playa_casetas', 4, [22, 18, 14, 11], 0.2);
  spread('playa_voley', 2, [15, 18, 12], 0.7);
  spread('playa_bote', 7, [4, 5, 6.5], 0.3);
  // two loose rows of sombrillas and chairs, broken into groups with bare sand between
  for (const [inland, step, salt] of [[9, 6.5, 1], [16, 8, 2]]) {
    let gone = 0;
    for (let i = 2; i < n - 2; i++) {
      gone += Math.hypot(shore[i][0] - shore[i - 1][0], shore[i][1] - shore[i - 1][1]);
      if (gone < step) continue;
      gone = 0;
      const [x, z] = shore[i];
      if (rnd(Math.floor(x / 45), salt, 7) < 0.3) continue;   // (a stretch left empty)
      const r = rnd(x, z, salt);
      if (r < 0.14) continue;
      put(r < 0.72 ? 'playa_sombrilla' : 'playa_sillas', i, inland + (rnd(x, z, salt + 1) - 0.5) * 2.4, (rnd(x, z, salt + 2) - 0.5) * 0.35);
    }
  }
  // where the sand ends: coconut palms leaning over it, and thickets of sea grape
  let gone = 0;
  for (let i = 0; i < n; i++) {
    if (i) gone += Math.hypot(shore[i][0] - shore[i - 1][0], shore[i][1] - shore[i - 1][1]);
    if (gone < 7) continue;
    gone = 0;
    const [sx, sz] = shore[i], [nx, nz] = seaward(i);
    for (let inl = 10; inl < 60; inl += 2) {
      const x = sx - nx * inl, z = sz - nz * inl;
      if (hAt(x, z) < 1.7) continue;
      const jx = x + (rnd(x, z, 11) - 0.5) * 6, jz = z + (rnd(x, z, 12) - 0.5) * 6, r = rnd(x, z, 13);
      if (idx.onAny(jx, jz) > 4 && !inSite(jx, jz, 1.5) && !placed.some(([px, pz, pr]) => Math.hypot(px - jx, pz - jz) < pr + 1.5) && r < 0.75)
        gardens.push([r < 0.45 ? 'palm' : 'bush', jx, jz, 0.85 + rnd(x, z, 14) * 0.45]);
      break;
    }
  }
  console.info('playa: shore', n, 'pieces', sites.length, 'palms and bushes', gardens.length);
  return { sites, gardens };
}
