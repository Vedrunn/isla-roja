// The houses of the villa, mansion and beach villa lots (reorganize.js): five freestanding Havana houses as they stood in 1970, each with
// its front garden, modelled in Blender (tools/houses) and drawn as hero buildings (herobuildings.js: instanced, three levels, shadow
// stand-ins, occlusion). Closed houses: there is no way in. Here: what the game knows of each model, which house goes on which lot and in
// what colours, how it is set on its street (parallel to it, on one building line, its ground levelled), what is solid, and the wear its
// materials get in the shaders, so that no two copies look alike.
import { hash2 } from './districts.js';
import { COLOURS_OF, WALL, SHUTTER } from './housepaint.js';

// kind 'row' as the other rows (x along the street from the left end, y back from the front wall; negative y stands out in front).
// boxes: the body. porch: [x0, x1, depth]. steps: [centre x, width, porch depth]. posts: the columns along the porch's edge [x, y].
// rails: the porch's railings [x0, x1, y]. rise: the floor over the ground. yard: the garden's front wall before the front wall of the
// house. gx: the garden at each side. pole: which front corner its power pole stands in (-1 left, 1 right). occ: what hides things behind it [x0, x1, y0, y1, height over the floor]. As tools/houses/houses.py.
const house = (name, LA, LB, H, more) => ({ name, kind: 'row', LA, LB, H, tex: 'casa', side: [0, 0, 0, 0], posts: [], rails: [], ownShadow: true, ...more });
export const HOUSE_MODELS = {
  house_colonial: house('Casa Colonial', 17, 12, 8.4, { boxes: [[0, 17, 0, 12]], porch: [0.2, 16.8, 2.0], steps: [8.5, 3.0, 2.0], rise: 0.5, yard: 5.2, gx: 2, pole: -1,
    posts: [0.45, 3.7, 6.95, 10.05, 13.3, 16.55].map((x) => [x, -1.73]), rails: [[0.6, 3.55], [3.85, 6.8], [10.2, 13.15], [13.45, 16.4]].map(([a, b]) => [a, b, -1.73]),
    occ: [0.3, 16.7, 0.3, 11.7, 5.2] }),
  house_deco: house('Casa Art Deco', 17, 12, 9.6, { boxes: [[0, 17, 0, 12], [11.3, 16.2, -1.6, 0]], porch: [6.2, 9.4, 1.2], steps: [7.8, 2.4, 1.2],
    rise: 0.35, yard: 4.4, gx: 2, pole: -1, occ: [0.3, 16.7, 0.3, 11.7, 7.4] }),
  house_modern: house('Casa Moderna', 17, 12, 8.4, { boxes: [[0, 17, 0, 12]], porch: [0, 17, 1.6], steps: [9.8, 2.6, 1.6], rise: 0.25, yard: 4.6, gx: 2, pole: 1,
    posts: [0.25, 5.6, 8.6, 11.2, 16.75].map((x) => [x, -1.44]), occ: [0.3, 16.7, 0.3, 11.7, 6.3] }),
  house_mansion: house('Mansion', 26, 15.5, 11.6, { boxes: [[0, 26, 0, 15.5]], porch: [7.9, 18.1, 3.0], steps: [13.0, 4.6, 3.0], rise: 0.65, yard: 6.6, gx: 2.5, pole: -1,
    posts: [8.4, 11.35, 14.65, 17.6].map((x) => [x, -2.6]), occ: [0.3, 25.7, 0.3, 15.2, 8.8] }),
  house_beach: house('Casa de Playa', 11.5, 9, 5.4, { boxes: [[0, 11.5, 0, 9]], porch: [0, 11.5, 2.2], steps: [5.75, 2.0, 2.2], rise: 0.55, yard: 4.8, gx: 1.6, pole: -1,
    posts: [0.12, 3.1, 4.7, 6.8, 8.4, 11.38].map((x) => [x, -2.06]), rails: [[0.2, 4.7], [6.8, 11.3]].map(([a, b]) => [a, b, -2.06]),
    occ: [0.3, 11.2, 0.3, 8.7, 3.2] }),
  // the two palaces: big walled grounds with avenues of royal palms and fountains, drawn in full from further off (houses.py scales them by 1.4)
  house_palacio: house('Palacio', 42, 23.8, 24.5, { boxes: [[0, 42, 0, 23.8], [0, 8.4, -1.4, 0], [33.6, 42, -1.4, 0]], porch: [12.6, 29.4, 4.76],
    steps: [21, 11.2, 4.76], stair: [0.17, 0.33], rise: 1.1, yard: 22, gx: 11, back: 9, pole: -1, dist: [0, 80, 180],
    posts: [13.37, 16.17, 18.83, 23.17, 25.83, 28.63].map((x) => [x, -4.06]), basins: [[0.82, -12.2, 2.7]], occ: [0.4, 41.6, 0.4, 23.4, 13.7] }),
  house_palazzo: house('Palacio Colonial', 39.2, 22.4, 22.4, { boxes: [[0, 39.2, 0, 22.4], [0, 7.7, -4, 0], [31.5, 39.2, -4, 0]], porch: [7.7, 31.5, 3.64],
    steps: [19.6, 4.76, 3.64], stair: [0.17, 0.33], rise: 0.9, yard: 20, gx: 11, back: 9, pole: -1, dist: [0, 80, 180],
    posts: [7.7, 12.46, 17.22, 21.98, 26.74, 31.5].map((x) => [x, -3.81]), basins: [[0.82, -11.2, 2.7]], occ: [0.4, 38.8, 0.4, 22, 12.9] }),
};
const PALACES = ['house_palacio', 'house_palazzo'], PALACES_EACH = 3, APART = 260;   // how many of each, and how far from one another
const BACK = 1.3;   // the lot's back wall behind the house
const VERGE = 1.2;  // grass between the pavement and the garden wall (as tools/houses/houses.py)

/** Which models a lot of each kind may take (the beach houses by the sea, the mansion on the big lots). */
const FOR_LOT = { villa: ['house_colonial', 'house_deco', 'house_modern'], mansion: ['house_mansion'], bungalow: ['house_beach'] };
// where a palace may stand, the grand quarters first (never the old town, the port, the airport, the Morro or the Capitolio)
const GRAND = ['miramar', 'vedado', 'monteverde'], OPEN = ['playa', 'vibora', 'cerro'];
const PALE = 0.14;   // how far the pale quarters' colours are washed toward white

/** The one of `names` least seen among `near`, ties broken by the lot's own chance. */
function rarest(names, near, key, x, z, salt) {
  let best = names[0], bs = Infinity;
  names.forEach((n, i) => { const s = near.filter((q) => q[key] === n).length + hash2(x, z, salt + i) * 0.9; if (s < bs) { bs = s; best = n; } });
  return best;
}

/** The nearest road to (x, z) on the side (fx, fz): the foot on its centre line, the unit normal from the road to the point, its half width.
 * Its direction is taken over `span` metres, the length of the frontage (on a bend: the chord the front runs along). */
function street(lines, x, z, fx, fz, span) {
  let best = null, bd = Infinity;
  for (const l of lines) {
    if (l.bridge) continue;
    const P = l.pts;
    for (let i = 1; i < P.length; i++) {
      const [ax, az] = P[i - 1], [bx, bz] = P[i];
      if (Math.abs(ax - x) > 80 || Math.abs(az - z) > 80) continue;
      const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      const px = ax + ex * t, pz = az + ez * t, d = Math.hypot(px - x, pz - z) - l.hw;
      if (d < bd && (px - x) * fx + (pz - z) * fz > 0) { bd = d; best = { l, i, px, pz }; }
    }
  }
  if (!best) return null;
  const P = best.l.pts, n = Math.max(2, Math.round(span / 6)), a = P[Math.max(0, best.i - n)], b = P[Math.min(P.length - 1, best.i - 1 + n)];
  const tx = b[0] - a[0], tz = b[1] - a[1], L = Math.hypot(tx, tz) || 1;
  let nx = -tz / L, nz = tx / L;
  if ((x - best.px) * nx + (z - best.pz) * nz < 0) { nx = -nx; nz = -nz; }
  return { px: best.px, pz: best.pz, nx, nz, hw: best.l.hw };
}

/** Is the lot clear? Its middle of the body at (cx, cz), turned `a`: the front well off every pavement, the rest off roads, sites and sea. */
function clear(cx, cz, a, hw, zf, zb, { idx, inSite, SIDEWALK, hAt }, site) {
  const c = Math.cos(a), s = Math.sin(a), nu = Math.max(2, Math.ceil((2 * hw) / 1.5)), nv = Math.max(2, Math.ceil((zf - zb) / 1.5));
  // (the corners and the middle first: most places that fail, fail there)
  for (const [u, v] of [[-hw, zf], [hw, zf], [0, zf], [-hw, zb], [hw, zb], [0, 0]]) {
    const x = cx + u * c + v * s, z = cz - u * s + v * c;
    if (idx.onAny(x, z) < SIDEWALK + 0.6 || inSite(x, z, 0.2, site)) return false;
  }
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = -hw + (2 * hw * i) / nu, v = zb + ((zf - zb) * j) / nv, x = cx + u * c + v * s, z = cz - u * s + v * c;
    if (idx.onAny(x, z) < SIDEWALK + (j === nv ? VERGE - 0.3 : 0.6) || inSite(x, z, 0.2, site) || hAt(x, z) <= 1) return false;
  }
  return true;
}

/**
 * Sets the house on its street: turned parallel to it, its garden wall a verge's width behind the pavement. Returns the pose
 * { x, z (the body's middle), a, f (how much smaller it had to be made to fit) }, or null where no clear place is found.
 */
function seat(p, M, k, kz, ctx, site, sizes = [1, 0.92, 0.84], straight = Infinity) {
  const { x, z, a, o } = p, { lines, SIDEWALK } = ctx;
  const ox = x + o.zc * Math.sin(a), oz = z + o.zc * Math.cos(a);   // the lot's own body middle
  for (const f of sizes) {
    const front = M.yard * kz * f, back = (M.back ?? BACK) * kz * f, d = o.d * f, hw = (M.LA / 2 + M.gx) * k * f;
    const road = street(lines, ox, oz, Math.sin(a), Math.cos(a), 2 * hw);
    if (!road) return null;
    const { px, pz, nx, nz } = road, turn = Math.atan2(-nx, -nz), c = Math.cos(turn), s = Math.sin(turn);
    for (const slide of [0, 2, -2, 4, -4, 7, -7, 10, -10]) {
      for (const push of [0, 0.8, 1.6, 2.5, 3.5, 5, 7, 9]) {
        const D = road.hw + SIDEWALK + VERGE + push + front + d / 2, cx = px + nx * D + c * slide, cz = pz + nz * D - s * slide;
        // (straight: how much further from the road one end of the front may be than the other: a palace does not stand on a bend)
        const end = (u) => ctx.idx.onAny(cx + u * c + (d / 2 + front) * s, cz - u * s + (d / 2 + front) * c);
        if (Math.abs(end(-hw) - end(hw)) <= straight && clear(cx, cz, turn, hw, d / 2 + front, -d / 2 - back, ctx, site)) return { x: cx, z: cz, a: turn, f };
      }
    }
  }
  return null;
}

/**
 * Levels the ground of every lot to its street, blended into the land round it. The roads keep their heights, and so do the other sites.
 * H: the heightmap (changed here, before the ground, the roads' meshes and everything that stands on them are built).
 */
function level(H, grid, lots, { idx, inSite, hAt }) {
  const { cols, rows, S, X0, Z0 } = grid, sum = new Map();
  for (const L of lots) {
    const { x, z, c, s, hw, zf, zb } = L, reach = 14 + S;
    const r = Math.hypot(hw, Math.max(zf, -zb)) + reach;
    for (let j = Math.max(0, Math.ceil((z - r - Z0) / S)); j <= Math.min(rows - 1, Math.floor((z + r - Z0) / S)); j++) {
      for (let i = Math.max(0, Math.ceil((x - r - X0) / S)); i <= Math.min(cols - 1, Math.floor((x + r - X0) / S)); i++) {
        const k = j * cols + i, wx = X0 + i * S, wz = Z0 + j * S, dx = wx - x, dz = wz - z, u = dx * c - dz * s, v = dx * s + dz * c;
        const off = Math.hypot(Math.max(0, Math.abs(u) - hw - 1.6), Math.max(0, v - zf - VERGE, zb - 1.6 - v));
        const R = Math.min(14, Math.max(4, Math.abs(H[k] - L.y) * 2.6));
        if (off >= R || H[k] < 0.6 || idx.onAny(wx, wz) < 1.2 || (off > 0 && inSite(wx, wz, 1.2, L.site))) continue;
        const t = 1 - off / R, w = off === 0 ? 1 : t * t * (3 - 2 * t), e = sum.get(k) || sum.set(k, { w: 0, wy: 0, top: 0, n: 0, iy: 0 }).get(k);
        if (off === 0) { e.n++; e.iy += L.y; } else { e.w += w; e.wy += w * L.y; e.top = Math.max(e.top, w); }
      }
    }
  }
  for (const [k, e] of sum) H[k] = e.n ? e.iy / e.n : H[k] + (e.wy / e.w - H[k]) * e.top;
}

/** A site's rectangle: the lot's, from its middle. */
function claim(site, pose, hw, zf, zb, { addSite }) {
  const c = Math.cos(pose.a), s = Math.sin(pose.a), zm = (zf - 1 + zb) / 2;   // (the pavement runs right up to the garden wall)
  addSite(Object.assign(site, { cx: pose.x + zm * s, cz: pose.z + zm * c, a: pose.a, c, s, hw, hd: (zf - 1 - zb) / 2 }));
}

/** Do the two rectangles (sites) overlap? */
function cross(A, B) {
  for (const R of [A, B]) for (const [ax, az] of [[R.c, -R.s], [R.s, R.c]]) {
    const at = (Q) => { const e = Q.hw * Math.abs(ax * Q.c - az * Q.s) + Q.hd * Math.abs(ax * Q.s + az * Q.c), m = Q.cx * ax + Q.cz * az; return [m - e, m + e]; };
    const [a0, a1] = at(A), [b0, b1] = at(B);
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

/**
 * The palaces: too big for any house lot, they look for open ground along the streets of the garden quarters. A palace never touches a road
 * or its pavement (clear), another building or another lot (hotels...); the house lots its grounds cover are given up to it. It stands square
 * to a straight stretch, on land that does not need deep cutting or filling.
 */
function palaces(plots, ctx, siteOf, taken, lots, placed) {
  const { sites: all, lines, SIDEWALK, removeSite, hAt, zoneAt } = ctx;
  const lotOf = new Map(plots.filter((p) => FOR_LOT[p.kind]).map((p) => [siteOf(p), p])), homes = new Set(lotOf.keys()), made = [];
  const CELL = 100, key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL), cells = new Map();
  const file = (q) => { const k = key(q.cx, q.cz); (cells.get(k) || cells.set(k, []).get(k)).push(q); };
  for (const q of all) if (!homes.has(q)) file(q);   // (the island has a thousand sites: by cell)
  const around = (x, z) => { const out = []; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) out.push(...(cells.get(key(x + i * CELL, z + j * CELL)) || [])); return out; };
  // every few metres along every street, both sides
  const spots = [];
  lines.forEach((l) => {
    if (l.bridge) return;
    for (let i = 4; i < l.pts.length - 4; i += 3) {
      const [x, z] = l.pts[i], [ax, az] = l.pts[i - 4], [bx, bz] = l.pts[i + 4], L = Math.hypot(bx - ax, bz - az) || 1;
      for (const sg of [-1, 1]) {
        const nx = (-(bz - az) / L) * sg, nz = ((bx - ax) / L) * sg, q = zoneAt(x + nx * 40, z + nz * 40);
        if (GRAND.includes(q) || OPEN.includes(q)) spots.push({ x, z, nx, nz, hw: l.hw, rank: hash2(x, z, 41 + sg) + (GRAND.includes(q) ? 0 : 1) });
      }
    }
  });
  spots.sort((a, b) => a.rank - b.rank);
  const from = {};   // (where each palace's search has got to: a spot it has passed over never becomes free again)
  for (let turn = 0; turn < PALACES_EACH; turn++) for (const id of PALACES) {
    const M = HOUSE_MODELS[id], d = M.LB, hw = M.LA / 2 + M.gx, zf = d / 2 + M.yard, zb = -d / 2 - M.back;
    for (let n = from[id] || 0; n < spots.length; n++) {
      const q = spots[n];
      from[id] = n + 1;
      const D = q.hw + SIDEWALK + VERGE + M.yard + d / 2, x = q.x + q.nx * D, z = q.z + q.nz * D;
      const quarter = zoneAt(x, z);
      if (!(GRAND.includes(quarter) || OPEN.includes(quarter)) || made.some((m) => Math.hypot(m.x - x, m.z - z) < APART)) continue;
      const near = around(x, z), others = (u, v, m) => near.some((o) => {
        const dx = u - o.cx, dz = v - o.cz;
        return Math.abs(dx * o.c - dz * o.s) < o.hw + m && Math.abs(dx * o.s + dz * o.c) < o.hd + m;
      });
      const a = Math.atan2(-q.nx, -q.nz), c = Math.cos(a), s = Math.sin(a);
      const end = (u) => ctx.idx.onAny(x + u * c + zf * s, z - u * s + zf * c);
      if (Math.abs(end(-hw) - end(hw)) > 1.4 || !clear(x, z, a, hw, zf, zb, { ...ctx, inSite: others }, null)) continue;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
        const u = -hw + (hw * i) / 4, v = zb + ((zf - zb) * j) / 8, h = hAt(x + u * c + v * s, z - u * s + v * c);
        lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
      if (hi - lo > 8) continue;
      const site = { kind: 'plot', plot: id, y: hi };
      claim(site, { x, z, a }, hw, zf, zb, ctx); file(site);
      for (const [o, lot] of lotOf) if (!taken.has(lot) && cross(site, o)) { removeSite(o); taken.add(lot); }
      const C = COLOURS_OF[id], like = made.filter((m) => m.id === id);
      const wall = rarest(C.wall, like, 'wall', x, z, 61), shutter = rarest(C.shutter, like, 'shutter', x, z, 71);
      made.push({ x, z, id, wall, shutter }); placed.push({ x, z, id, wall, shutter });
      const p = { x, z, a, quarter };
      lots.push({ x, z, c, s, hw, zf, zb, site, p, id, M, k: 1, kz: 1, w: M.LA, d, wall, shutter, a });
      break;
    }
  }
}

/**
 * plots: reorganize.js's new lots. ctx: { lines, idx, sites, inSite, addSite, removeSite, SIDEWALK, hAt, H, cols, rows, S, X0, Z0 }.
 * Returns { sites: the hero building sites of the houses (herobuildings.js buildHeroes), rest: the lots that are not houses (hotels,
 * apartments, restaurants: placeholders.js draws them), decks: the porches, which are ground to stand on }. The same in every game.
 */
export function planHouses(plots, ctx) {
  const { sites: all, addSite, removeSite, hAt } = ctx;
  const sites = [], rest = [], placed = [], lots = [], decks = [];
  const siteOf = (p) => all.find((q) => q.kind === 'plot' && q.cx === p.x && q.cz === p.z), taken = new Set();
  palaces(plots, ctx, siteOf, taken, lots, placed);
  for (const p of plots) {
    const ids = FOR_LOT[p.kind];
    if (!ids) { rest.push(p); continue; }
    if (taken.has(p)) continue;
    const { x, z, o } = p, near = placed.filter((q) => Math.hypot(q.x - x, q.z - z) < 70);
    const id = rarest(ids, near, 'id', x, z, 51), M = HOUSE_MODELS[id], C = COLOURS_OF[id];
    const wall = rarest(C.wall, near, 'wall', x, z, 61), shutter = rarest(C.shutter, near, 'shutter', x, z, 71);
    placed.push({ x, z, id, wall, shutter });
    const k = o.w / M.LA, kz = o.d / M.LB;
    const site = siteOf(p);
    const pose = seat(p, M, k, kz, ctx, site);
    if (!pose) { if (site) removeSite(site); continue; }   // (no room for it clear of the pavements: the lot stays a garden)
    const c = Math.cos(pose.a), s = Math.sin(pose.a), f = pose.f, d = o.d * f;
    // the lot, from the body's middle: half width, front and back. Its site is the garden's (the pavement runs right up to its wall)
    const hw = (M.LA / 2 + M.gx) * k * f, zf = d / 2 + M.yard * kz * f, zb = -d / 2 - (M.back ?? BACK) * kz * f, zm = (zf - 1 + zb) / 2;
    if (site) {
      removeSite(site);
      Object.assign(site, { cx: pose.x + zm * s, cz: pose.z + zm * c, a: pose.a, c, s, hw, hd: (zf - 1 - zb) / 2 });
      addSite(site);
    }
    lots.push({ x: pose.x, z: pose.z, c, s, hw, zf, zb, site, p, id, M, k: k * f, kz: kz * f, w: o.w * f, d, wall, shutter, a: pose.a });
  }
  // each lot's ground at its street's height (read before any of it is changed)
  for (const L of lots) {
    const W = (u, v) => [L.x + u * L.c + v * L.s, L.z - u * L.s + v * L.c];
    const hs = [-0.8, -0.4, 0, 0, 0.4, 0.8].map((t) => hAt(...W(t * L.hw, L.zf + VERGE)));
    L.y = hs.reduce((a, b) => a + b, 0) / hs.length;
  }
  level(ctx.H, ctx, lots, ctx);
  for (const L of lots) {
    const { x, z, c, s, p, id, M, k, kz, w, d, wall, shutter } = L, { x: ox, z: oz } = p;
    const y = L.y + M.rise, lz = d / 2, lx = -w / 2;   // the front's left end, from the body's middle
    const corner = [x + lx * c + lz * s, z - lx * s + lz * c];
    const shade = 0.9 + hash2(ox, oz, 81) * 0.16, base = 0.78;   // (the models' paint is white at `base`: these are the colours themselves)
    const look = {
      wall: WALL[wall].map((v) => ((v + (0.78 - v) * PALE) / base) * shade),
      trim: [shade, shade * (0.97 + hash2(ox, oz, 82) * 0.04), shade * (0.92 + hash2(ox, oz, 83) * 0.1)],
      wood: SHUTTER[shutter].map((v) => v / base),
    };
    const flip = hash2(ox, oz, 91) < 0.5;
    const hero = { ...M, id, k, kz, look, paintName: `${wall}, ${shutter}`, flip,
      // (side: the copy's seed, the ground under its floor, its wear: read by the shaders below; no painted windows, no paling)
      side: [hash2(ox, oz, 92), -(M.rise + 0.1), 0.35 + hash2(ox, oz, 93) * 0.65, 0] };
    sites.push({ hero, corner, u: [c, -s], y, cx: x, cz: z, quarter: p.quarter });
    // the porch and the steps up to it are ground to stand on
    const stand = (x0, x1, y0, y1, top) => {   // (in the model's frame: y0..y1 metres out from the body's front)
      const u = ((x0 + x1) / 2 - M.LA / 2) * k * (flip ? -1 : 1), v = d / 2 + ((y0 + y1) / 2) * kz;
      decks.push({ pad: true, cx: x + u * c + v * s, cz: z - u * s + v * c, a: L.a, c, s, hx: ((x1 - x0) / 2) * k, hz: ((y1 - y0) / 2) * kz, y: top });
    };
    const [x0, x1, depth] = M.porch, [xc, sw] = M.steps, [riser, tread] = M.stair || [0.19, 0.27];
    stand(x0, x1, 0, depth, y);
    for (let i = 0; riser * (i + 1) < M.rise; i++) stand(xc - sw / 2, xc + sw / 2, depth + tread * i, depth + tread * (i + 1), y - riser * (i + 1));
  }
  return { sites, rest, decks };
}

/** What is solid before and round a house's body: [x0, x1, y0, y1, height over the floor] in the model's frame. */
export function houseSolids(h) {
  const out = [], g = -(h.rise + 0.1), [xc, w] = h.steps, ga = xc - w / 2 - 0.25, gb = xc + w / 2 + 0.25;
  const x0 = -h.gx, x1 = h.LA + h.gx, y = -h.yard, yb = h.LB + (h.back ?? BACK);
  out.push([x0, ga, y - 0.17, y + 0.17, g + 1.25], [gb, x1, y - 0.17, y + 0.17, g + 1.25]);   // the front wall, open at the gate
  out.push([x0 - 0.1, x0 + 0.1, y, yb, g + 1.05], [x1 - 0.1, x1 + 0.1, y, yb, g + 1.05], [x0, x1, yb - 0.1, yb + 0.1, g + 1.55]);
  const px = h.pole < 0 ? x0 + 0.4 : x1 - 0.4;
  out.push([px - 0.14, px + 0.14, y + 0.36, y + 0.64, 4]);   // the power pole
  for (const [px, py] of h.posts) out.push([px - 0.17, px + 0.17, py - 0.17, py + 0.17, 3.6]);
  for (const [a, b, ry] of h.rails) out.push([a, b, ry - 0.06, ry + 0.06, 0.92]);
  for (const [t, by, r] of h.basins || []) for (const sg of [-1, 1]) {   // the fountains in the palaces' lawns (palace_garden, houses.py)
    const bx = xc + sg * (h.LA / 2 + h.gx - 8) * t, o = r * 1.03, i = r * 0.74;
    out.push([bx - o, bx + o, by - i, by + i, g + 0.7], [bx - i, bx + i, by - o, by - i, g + 0.7], [bx - i, bx + i, by + i, by + o, g + 0.7]);
  }
  return out;
}

// ---------------------------------------------------------------- the wear, in the shaders
// Every copy carries its seed and its wear (iSide.x, iSide.z): sun-faded stretches, flakes down to the older coat and here and there to
// the brick, rain runs, damp at the foot; on the clay roofs a shade of their own and moss; on the joinery bleaching. (nvN, nvF: the noise
// of herobuildings.js.)
const WALL_WEAR = /* glsl */ `
 {
   vec3 cn = abs( vHeroN );
   float sd = vHeroSide.x, wear = vHeroSide.z, painted = step( 0.25, heroA );
   vec2 q = vec2( cn.x > cn.z ? vHeroP.z : vHeroP.x, vHeroP.y ) + vec2( sd * 41.3, sd * 17.9 );
   vec3 col = diffuseColor.rgb;
   col *= 0.87 + 0.26 * nvF( q * 0.23 + 3.1 );
   float fade = smoothstep( 0.44, 0.72, nvF( q * 0.55 + 19.0 ) ) * wear * painted;
   col = mix( col, vec3( dot( col, vec3( 0.3, 0.59, 0.11 ) ) ) * vec3( 1.2, 1.15, 1.05 ), fade * 0.5 );
   if ( cn.y < 0.5 ) {
     float shade = clamp( dot( diffuseColor.rgb, vec3( 0.333 ) ) / max( dot( vHeroWall, vec3( 0.26 ) ), 0.05 ), 0.35, 1.15 );
     float hg = vHeroP.y - vHeroSide.y;   // over the ground
     float low = 1.0 - smoothstep( 0.0, 1.6, hg );
     float n = nvF( q * vec2( 1.3, 1.7 ) ) * 0.72 + nvF( q * 6.0 ) * 0.14 + nvF( q * 0.4 + 7.0 ) * 0.22;
     float th = 0.79 - 0.1 * wear - 0.05 * low;
     if ( painted > 0.5 && n > th - 0.02 ) {
       float peel = smoothstep( th, th + 0.006, n ), rim = smoothstep( th - 0.02, th, n ) * ( 1.0 - peel );
       vec3 under = mix( vec3( 0.62, 0.55, 0.42 ), vec3( 0.46, 0.55, 0.55 ), step( 0.55, fract( sd * 7.7 ) ) ) * ( 0.85 + 0.3 * nvN( q * 14.0 ) );
       float row = floor( q.y / 0.075 ), bx = q.x / 0.25 + 0.5 * mod( row, 2.0 );
       float joint = max( step( fract( bx ), 0.05 ), step( fract( q.y / 0.075 ), 0.16 ) );
       vec3 brick = mix( vec3( 0.34, 0.11, 0.055 ) * ( 0.7 + 0.6 * nvH( vec2( floor( bx ), row ) ) ), vec3( 0.42, 0.36, 0.27 ), joint );
       under = mix( under, brick, smoothstep( th + 0.07, th + 0.076, n ) );
       col = mix( col, under * shade, peel );
       col *= 1.0 - 0.35 * rim;
     }
     float runs = smoothstep( 0.5, 0.8, nvN( vec2( q.x * 5.5, q.y * 0.28 ) ) * 0.7 + nvN( vec2( q.x * 17.0, q.y * 0.7 ) ) * 0.3 );
     col *= 1.0 - 0.24 * wear * runs;
     float damp = 1.0 - smoothstep( 0.0, 0.25 + 0.7 * nvF( vec2( q.x * 0.8, 1.0 ) ), hg );
     col = mix( col, col * vec3( 0.6, 0.6, 0.5 ), damp * ( 0.3 + 0.4 * wear ) );
   } else col *= 0.74 + 0.34 * nvF( vHeroP.xz * 0.8 + sd * 13.0 );
   diffuseColor.rgb = col;
 }
`;

/** Adds `chunk` after the colour is worked out, with the copy's iSide, iWood and the model's own coordinates at hand. */
function hook(m, key, noise, chunk) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec4 iSide;\nattribute vec3 iWood;\nvarying vec4 vCasaSide;\nvarying vec3 vCasaWood;\nvarying vec3 vCasaP;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCasaSide = iSide; vCasaWood = iWood; vCasaP = position;');
    sh.fragmentShader = 'varying vec4 vCasaSide;\nvarying vec3 vCasaWood;\nvarying vec3 vCasaP;\n' + noise +
      sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${chunk}`);
  };
  m.customProgramCacheKey = () => key;
}

/** The 'casa' set's materials, once herobuildings.js has made them: render, joinery, clay, limestone, tiles. */
export function casaMaterials({ stone, paint, clay, rock, floor, metal }, noise) {
  const base = stone.onBeforeCompile;
  stone.onBeforeCompile = (sh) => {
    base(sh);
    sh.fragmentShader = noise + sh.fragmentShader.replace(' diffuseColor.a = opacity;', `${WALL_WEAR} diffuseColor.a = opacity;`);
  };
  stone.customProgramCacheKey = () => 'hero stone casa';
  hook(paint, 'casa paint', noise, ` {
   float n = nvF( vCasaP.xy * 1.7 + vCasaP.z + vCasaSide.x * 23.0 );
   diffuseColor.rgb *= vCasaWood * ( 0.8 + 0.4 * n );
   float l = dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) );
   diffuseColor.rgb = mix( diffuseColor.rgb, vec3( l * 1.25 ), smoothstep( 0.45, 0.75, n ) * vCasaSide.z * 0.5 );
 }`);
  hook(clay, 'casa clay', noise, ` {
   float h = fract( vCasaSide.x * 13.7 );
   vec3 tint = h < 0.25 ? vec3( 1.2, 1.12, 1.0 ) : h < 0.5 ? vec3( 0.72, 0.68, 0.7 ) : h < 0.75 ? vec3( 0.95, 1.15, 1.1 ) : vec3( 1.0 );
   vec2 q = vCasaP.xz + vec2( vCasaP.y, vCasaSide.x * 9.0 );
   diffuseColor.rgb *= tint * ( 0.76 + 0.48 * nvF( q * 0.7 ) );
   float moss = smoothstep( 0.52, 0.68, nvF( q * 1.1 + 31.0 ) ) * vCasaSide.z;
   diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.05, 0.052, 0.032 ), moss * 0.6 );
 }`);
  rock.roughness = 0.95; rock.metalness = 0;
  floor.roughness = 0.62; clay.roughness = 0.84; metal.metalness = 0.35;
}
