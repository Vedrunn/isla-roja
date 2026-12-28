// The roads of the 1972 map (newmap/data/roads.json, traced from the drawing): the game's asphalt laid on the ground vertex by vertex,
// its paint (a double yellow line down the main roads, a dashed white one down the side roads, white edge lines on the main roads),
// the granite kerbs and sett pavements either side, and cast-iron street lamps along the main roads. It also hands back what the rest
// of the game needs from them: the stretches of pavement people walk along, and the pavements' outlines (city.sidewalks).
// Main roads are 19 m wide and side roads 13 m, each with two lanes; the pavements are 3 m.
import * as THREE from 'three';
import { asphaltMaterial, buildPaintStrips } from './roads.js';
import { buildLamps } from './lamps.js';
import { splitChildren } from './streaming.js';
import { buildSigns } from './roadsigns.js';
import { createPlanner } from './signplan.js';
import { Grid } from './world.js';
import { sidewalkMaterial, kerbMaterial, WALK_Y, KERB_Y, KERB_W } from './sidewalks.js';

export const ROAD_WIDTH = { main: 19, side: 13 };   // (newmap/tools/world.py ROAD_HALF_M: the bake levels the ground for these)
export const SIDEWALK = 3.0;
// the asphalt lies just over the ground (the terrain itself is drawn 10 cm lower, so it never shows through); where two roads overlap at a
// junction the main road lies on top, and side roads differ by a hair so they never flicker
export const LIFT = { main: 0.03, side: 0.0 };
export const LAND_Y = -0.1;   // the land, as it is drawn
const ACROSS = 2.5;      // metres between the vertices across a road
const PAINT = 0.035;     // paint over the asphalt
export const STEP = 3;   // resample spacing, metres
const JUNCTION = 14;     // no paint and no lane wear this close to where a road meets another
const WALK_PIECE = 30;   // metres of pavement in one walking stretch

export function resample(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  return out;
}
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
// a direction as the doubled angle the asphalt shader takes (the same for a street and its reverse)
const dir2 = (dx, dz) => { const l = Math.hypot(dx, dz) || 1, x = dx / l, z = dz / l; return [z * z - x * x, 2 * x * z]; };

/** A point hash over the lines' segments, to ask how far a point is from any other road. */
export function roadIndex(lines) {
  const CELL = 40, grid = new Map(), NONE = [], key = (cx, cz) => (cx + 8192) * 16384 + (cz + 8192);   // (numbers for keys: this is asked a million times at start-up)
  lines.forEach((l, li) => { for (let i = 1; i < l.pts.length; i++) { const k = key(Math.floor(l.pts[i][0] / CELL), Math.floor(l.pts[i][1] / CELL)); (grid.get(k) || grid.set(k, []).get(k)).push([li, i]); } });
  const each = (x, z, f) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [lj, i] of grid.get(key(cx + a, cz + b)) || NONE) f(lj, i);
  };
  // the same, without the line's own segments (the most of what a road finds near itself): each line keeps its own list per cell
  const mine = new Map();
  const eachOther = (li, x, z, f) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), ck = key(cx, cz);
    let cells = mine.get(li); if (!cells) mine.set(li, (cells = new Map()));
    let list = cells.get(ck);
    if (!list) {
      list = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const e of grid.get(key(cx + a, cz + b)) || NONE) if (e[0] !== li) list.push(e);
      cells.set(ck, list);
    }
    for (let n = 0; n < list.length; n++) f(list[n][0], list[n][1]);
  };
  return {
    /** How far (x, z) is from the edge of any road but li (negative: on it). */
    onOther(li, x, z) { let best = Infinity; eachOther(li, x, z, (lj, i) => { const p = lines[lj].pts; best = Math.min(best, segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) - lines[lj].hw); }); return best; },
    /** How far (x, z) is from the edge of any road at all. */
    onAny(x, z) { return this.onOther(-1, x, z); },
    widestTouching(li, x, z, reach) { let w = 0; eachOther(li, x, z, (lj, i) => { const p = lines[lj].pts; if (segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) <= reach + lines[lj].hw) w = Math.max(w, lines[lj].hw); }); return w; },
    each, eachOther,
  };
}

/** How far the asphalt of a line lies over the ground. */
const liftOf = (l, li) => LIFT[l.kind] + (l.kind === 'side' ? (li % 4) * 0.006 : 0);

/** (x, z) => how far the asphalt there lies over the ground (the topmost one's, where roads meet), or null where there is none. Quick: asked for every foot, every frame. */
export function roadNear(lines) {
  const CELL = 8, cells = new Map(), key = (i, j) => (i + 32768) * 65536 + (j + 32768);
  lines.forEach((l, li) => {
    for (let i = 1; i < l.pts.length; i++) {
      const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], s = [ax, az, bx, bz, l.hw, liftOf(l, li)];
      for (let a = Math.floor((Math.min(ax, bx) - l.hw) / CELL); a <= Math.floor((Math.max(ax, bx) + l.hw) / CELL); a++)
        for (let b = Math.floor((Math.min(az, bz) - l.hw) / CELL); b <= Math.floor((Math.max(az, bz) + l.hw) / CELL); b++) { const k = key(a, b); (cells.get(k) || cells.set(k, []).get(k)).push(s); }
    }
  });
  return (x, z) => {
    let top = null; const c = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (c) for (const s of c) if ((top === null || s[5] > top) && segDist(x, z, s[0], s[1], s[2], s[3]) <= s[4]) top = s[5];
    return top;
  };
}

/**
 * The pavements (pavingMeshes, below, builds the paving and the kerbs) and where people walk on them: the walking stretches ({cx, cz, a,
 * len}: down the middle of the paving, beside each road where there is room for it) and the paving's outline boxes.
 */
function buildSidewalks(hAt, lines, idx, zoneAt = null) {
  const walks = [], boxes = [];
  const rank = (l, li) => (l.kind === 'main' ? 0 : 1e6) + li;
  const onHigher = (li, x, z) => {
    let best = Infinity; const me = rank(lines[li], li);
    idx.eachOther(li, x, z, (lj, i) => {
      if (rank(lines[lj], lj) > me) return;
      const p = lines[lj].pts; best = Math.min(best, segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) - lines[lj].hw - SIDEWALK);
    });
    return best;
  };
  // a walking stretch and its paving box, from point i0 to i1 of a line on one side
  const stretch = (l, i0, i1, side) => {
    const { pts, hw } = l, mid = hw + (KERB_W + SIDEWALK) / 2;
    const n = (i) => { const [x0, z0] = pts[Math.max(i - 1, 0)], [x1, z1] = pts[Math.min(i + 1, pts.length - 1)], L = Math.hypot(x1 - x0, z1 - z0) || 1; return [-(z1 - z0) / L * side, (x1 - x0) / L * side]; };
    const A = pts[i0], B = pts[i1], [nax, naz] = n(i0), [nbx, nbz] = n(i1);
    const ax = A[0] + nax * mid, az = A[1] + naz * mid, bx = B[0] + nbx * mid, bz = B[1] + nbz * mid, len = Math.hypot(bx - ax, bz - az);
    if (len < 6) return;
    const a = Math.atan2(-(bz - az), bx - ax); // the frame's angle: local +x along the stretch (world.js toWorld)
    walks.push({ cx: (ax + bx) / 2, cz: (az + bz) / 2, a, len });
    const pc = (ax + bx) / 2, pz = (az + bz) / 2, ph = hw + SIDEWALK / 2;
    const cbx = (A[0] + B[0]) / 2 + ((nax + nbx) / 2) * ph, cbz = (A[1] + B[1]) / 2 + ((naz + nbz) / 2) * ph;
    boxes.push({ cx: cbx, cz: cbz, hx: len / 2 + 1, hz: SIDEWALK / 2, a, pc, pz });
  };

  lines.forEach((l, li) => {
    const { pts, hw } = l, n = pts.length;
    if (n < 2 || l.bridge) return;
    const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const tan = pts.map((_, i) => {
      const [x0, z0] = pts[Math.max(i - 1, 0)], [x1, z1] = pts[Math.min(i + 1, n - 1)];
      const L = Math.hypot(x1 - x0, z1 - z0) || 1; return [(x1 - x0) / L, (z1 - z0) / L];
    });

    for (const side of [-1, 1]) {
      // is there room for pavement beside the point (x, z) of the line, running along (tx, tz)?
      const okAt = (x, z, tx, tz) => {
        for (const o of [hw + 0.2, hw + KERB_W + 0.5, hw + SIDEWALK * 0.6, hw + SIDEWALK]) {
          const px = x - tz * o * side, pz = z + tx * o * side;
          if (hAt(px, pz) + LIFT.main < 0.9 || idx.onOther(li, px, pz) < 0.3 || onHigher(li, px, pz) < 0 || l.keepOff?.(px, pz)) return false;
        }
        return true;
      };
      const ok = pts.map((p, i) => okAt(p[0], p[1], tan[i][0], tan[i][1]));
      // the walking stretches: runs of good pavement, cut into pieces about WALK_PIECE long that stay close to straight
      for (let i = 0; i < n; ) {
        if (!ok[i]) { i++; continue; }
        let j = i; while (j + 1 < n && ok[j + 1] && s[j + 1] - s[i] <= WALK_PIECE) {
          const A = pts[i], Bp = pts[j + 1], ex = Bp[0] - A[0], ez = Bp[1] - A[1], L = Math.hypot(ex, ez) || 1;
          let bent = false; for (let k = i + 1; k <= j; k++) if (Math.abs((pts[k][0] - A[0]) * ez - (pts[k][1] - A[1]) * ex) / L > 0.8) { bent = true; break; }
          if (bent) break; j++;
        }
        if (j > i) stretch(l, i, j, side);
        i = j > i ? j : i + 1;
      }
    }
  });

  return { meshes: pavingMeshes(hAt, lines, idx, zoneAt), walks, boxes };
}

/**
 * The paving and its kerbs as one surface: everything within SIDEWALK of the edge of any road (and not on a carriageway), so where two
 * streets meet the pavements run round the corner into each other, and a street that ends in the open is paved round its end.
 * Built on a grid (PAVE_G m) of the distance to the nearest carriageway's edge: each grid triangle is clipped to the band between the
 * kerb (distance 0) and the paving's back edge (SIDEWALK), and away from the sea and the game's own sites (keepOff). The kerb stones run
 * along the clipped edges at distance 0, a skirt down to the ground along the others. The setts in each triangle are laid square to the
 * nearest road, in the frame of its stretch (CHUNK m) as before.
 */
const PAVE_G = 2.0, PAVE_TILE = 20, CHUNK = 24, KERB_STONE = 0.9, SKIRT = 0.3;
/**
 * The look of the setts by quarter (stones are those of sidewalks.js's palette: 1 grey granite, 2 reddish, 3 sandy, 4 dark basalt), laid square to the
 * kerb. One look to a quarter and not to a street: a look of each street's own showed as a hard seam, a lighter or darker patch, where two streets meet.
 */
export const PAVINGS = {
  centro: { a: 0, tile: 1, seed: 0.37, stone: 2, contrast: 0.85, wear: 0.12, kerb: '#d8d4cc', radius: 2 },        // the old town and the centre: red granite
  vedado: { a: 0, tile: 1.3, seed: 0.61, stone: 1, contrast: 0.7, wear: 0.08, kerb: '#e0d6c4', radius: 2 },       // Vedado: pale grey slabs, bigger and cleaner
  town: { a: 0, tile: 1.1, seed: 0.83, stone: 3, contrast: 0.8, wear: 0.16, kerb: '#cfc7bb', radius: 2 },         // the rest of the city: sandy setts
  industrial: { a: 0, tile: 1, seed: 0.19, stone: 4, contrast: 0.95, wear: 0.3, kerb: '#a9a49c', radius: 2 },      // the port: dark basalt, grimy
};
function pavingMeshes(hAt, lines, idx, zoneAt = null) {
  const lookAt = (x, z) => PAVINGS[zoneAt ? zoneAt(x, z) : 'centro'] || PAVINGS.centro;
  const t0 = performance.now(), keepOff = lines.find((l) => l.keepOff)?.keepOff;
  // the segments of every road (the traced points: the resampled ones lie on them), with their ends: a dead end is square, as the
  // asphalt's is; where a road runs into another its end is round
  const segs = [];
  lines.forEach((l, li) => {
    const P = l.raw || l.pts, n = P.length;
    if (n < 2) return;
    const open = [idx.widestTouching(li, ...P[0], 1.5) === 0, idx.widestTouching(li, ...P[n - 1], 1.5) === 0];
    const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    l.arc = s;
    for (let i = 1; i < n; i++) {
      const [ax, az] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax, bz - az);
      if (L < 1e-3) continue;
      segs.push({ ax, az, bx, bz, L, ux: (bx - ax) / L, uz: (bz - az) / L, hw: l.hw, li, s0: s[i - 1], bridge: !!l.bridge,
        flat0: i === 1 && open[0], flat1: i === n - 1 && open[1] });
    }
  });
  // signed distance from a segment's carriageway (negative on it)
  const sd = (g, x, z) => {
    const px = x - g.ax, pz = z - g.az, t = px * g.ux + pz * g.uz, lat = Math.abs(px * g.uz - pz * g.ux);
    let over = 0;
    if (t < 0) { if (!g.flat0) return Math.hypot(px, pz) - g.hw; over = -t; }
    else if (t > g.L) { if (!g.flat1) return Math.hypot(x - g.bx, z - g.bz) - g.hw; over = t - g.L; }
    else return lat - g.hw;
    return lat > g.hw ? Math.hypot(lat - g.hw, over) : over;
  };
  // the stretch a point of a road is in: its centre and laying angle (as the old per-road paving had them)
  const frames = new Map();
  const frameOf = (g, x, z) => {
    const l = lines[g.li], s = g.s0 + Math.max(0, Math.min(g.L, (x - g.ax) * g.ux + (z - g.az) * g.uz)), c = Math.floor(s / CHUNK), key = g.li * 100000 + c;
    let f = frames.get(key);
    if (!f) {
      const P = l.raw || l.pts, S = l.arc, at = (v) => {
        v = Math.max(0, Math.min(S[S.length - 1], v)); let i = 1; while (i < S.length - 1 && S[i] < v) i++;
        const k = (v - S[i - 1]) / ((S[i] - S[i - 1]) || 1); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k];
      };
      const A = at(c * CHUNK), B = at((c + 1) * CHUNK), tx = B[0] - A[0], tz = B[1] - A[1], L = Math.hypot(tx, tz);
      const [ux, uz] = L > 0.5 ? [tx / L, tz / L] : [g.ux, g.uz], look = lookAt((A[0] + B[0]) / 2, (A[1] + B[1]) / 2);
      f = { A: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, Math.atan2(-uz, ux) + look.a, look.tile], B: [look.seed, look.stone, look.contrast, look.wear] };
      frames.set(key, f);
    }
    return f;
  };
  // the segments near each tile
  let X0 = Infinity, Z0 = Infinity, X1 = -Infinity, Z1 = -Infinity;
  for (const g of segs) { X0 = Math.min(X0, g.ax, g.bx); Z0 = Math.min(Z0, g.az, g.bz); X1 = Math.max(X1, g.ax, g.bx); Z1 = Math.max(Z1, g.az, g.bz); }
  const REACH = SIDEWALK + 2 * PAVE_G, TS = PAVE_G * PAVE_TILE;
  X0 = Math.floor((X0 - 20) / PAVE_G) * PAVE_G; Z0 = Math.floor((Z0 - 20) / PAVE_G) * PAVE_G;
  const tiles = new Map();
  for (const g of segs) {
    const r = g.hw + REACH;
    // (a node farther from the carriageway than this box is more than REACH away: its distance is never needed exactly, see the node loop)
    g.bx0 = Math.min(g.ax, g.bx) - r - 1; g.bx1 = Math.max(g.ax, g.bx) + r + 1; g.bz0 = Math.min(g.az, g.bz) - r - 1; g.bz1 = Math.max(g.az, g.bz) + r + 1;
    for (let i = Math.floor((Math.min(g.ax, g.bx) - r - X0) / TS); i <= Math.floor((Math.max(g.ax, g.bx) + r - X0) / TS); i++)
      for (let j = Math.floor((Math.min(g.az, g.bz) - r - Z0) / TS); j <= Math.floor((Math.max(g.az, g.bz) + r - Z0) / TS); j++) {
        // only the tiles the segment's reach really touches
        const cx = X0 + (i + 0.5) * TS, cz = Z0 + (j + 0.5) * TS, t = Math.max(0, Math.min(g.L, (cx - g.ax) * g.ux + (cz - g.az) * g.uz));
        if (Math.max(Math.abs(g.ax + g.ux * t - cx), Math.abs(g.az + g.uz * t - cz)) > TS / 2 + r) continue;
        const k = `${i},${j}`; (tiles.get(k) || tiles.set(k, []).get(k)).push(g);
      }
  }

  const W = { P: [], A: [], B: [] }, cuts = { k: [], s: [] };
  // every edge of the paving's polygons, once each way round: an edge that only one polygon has is the paving's border (a kerb where it meets the road, else a skirt)
  const edges = new Map(), ekey = (x, z) => (Math.round(x * 200) + 1e6) * 4e6 + Math.round(z * 200) + 1e6;   // (an edge is filed under its lower end, as a number: strings for keys were slow here)
  const N = PAVE_TILE + 1;
  const dA = new Float32Array(N * N), dG = new Float32Array(N * N), ex = new Float32Array(N * N), hn = new Float64Array(N * N), near = new Array(N * N);
  // a polygon's vertex: x, z, the three fields that must not go negative, and the tag of the edge to the next vertex
  const lerpV = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, f: [p.f[0] + (q.f[0] - p.f[0]) * t, p.f[1] + (q.f[1] - p.f[1]) * t, p.f[2] + (q.f[2] - p.f[2]) * t], e: 0 });
  const clip = (poly, k, tag) => {
    if (poly[0].f[k] >= 0 && poly[1].f[k] >= 0 && poly[2].f[k] >= 0 && (poly.length < 4 || poly.slice(3).every((v) => v.f[k] >= 0))) return poly;
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], pin = p.f[k] >= 0, qin = q.f[k] >= 0;
      if (pin) out.push(p);
      if (pin !== qin) {
        const v = lerpV(p, q, p.f[k] / (p.f[k] - q.f[k]));
        if (pin) { v.e = tag; out.push(v); } else { v.e = p.e; out.push(v); }
      }
    }
    return out;
  };
  for (const [key, list] of tiles) {
    const [ti, tj] = key.split(',').map(Number), gx0 = X0 + ti * TS, gz0 = Z0 + tj * TS;
    let any = false;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = gx0 + i * PAVE_G, z = gz0 + j * PAVE_G, k = j * N + i;
      let a = 1e3, b = 1e3, nb = null;
      for (const g of list) { if (x < g.bx0 || x > g.bx1 || z < g.bz0 || z > g.bz1) continue; const d = sd(g, x, z); if (d < a) a = d; if (!g.bridge && d < b) { b = d; nb = g; } }
      dA[k] = a; dG[k] = b; near[k] = nb;
      if (a > -2 * PAVE_G && b < SIDEWALK + 2 * PAVE_G) {
        any = true;
        const h = hAt(x, z); hn[k] = h;   // (kept: the polygon's own corners need it again)
        ex[k] = Math.min(h + LIFT.main - 0.9, keepOff && keepOff(x, z) ? -0.5 : 0.5);
      } else ex[k] = -1;
    }
    if (!any) continue;
    for (let j = 0; j < PAVE_TILE; j++) for (let i = 0; i < PAVE_TILE; i++) {
      const c0 = j * N + i, c = [c0, c0 + 1, c0 + N + 1, c0 + N];
      // nothing to pave in the cell: all on a carriageway, all beyond the paving, or all off limits
      if ((dA[c[0]] < 0 && dA[c[1]] < 0 && dA[c[2]] < 0 && dA[c[3]] < 0) || (dG[c[0]] > SIDEWALK && dG[c[1]] > SIDEWALK && dG[c[2]] > SIDEWALK && dG[c[3]] > SIDEWALK)
        || (ex[c[0]] < 0 && ex[c[1]] < 0 && ex[c[2]] < 0 && ex[c[3]] < 0)) continue;
      const V = c.map((k, m) => ({ x: gx0 + (i + (m === 1 || m === 2 ? 1 : 0)) * PAVE_G, z: gz0 + (j + (m >= 2 ? 1 : 0)) * PAVE_G, f: [dA[k], SIDEWALK - dG[k], ex[k]], e: 0, h: ex[k] === -1 ? undefined : hn[k] }));   // (-1: a node the paving never reaches, its height was not looked up)
      // the frame of the nearest road at the cell's corner nearest its own road
      let best = -1; for (let m = 0; m < 4; m++) if (near[c[m]] && (best < 0 || Math.abs(dG[c[m]] - SIDEWALK / 2) < Math.abs(dG[c[best]] - SIDEWALK / 2))) best = m;
      if (best < 0) continue;
      const g = near[c[best]], fr = frameOf(g, V[best].x, V[best].z);
      for (const tri of [[V[0], V[1], V[2]], [V[0], V[2], V[3]]]) {
        let poly = tri;
        poly = clip(poly, 0, 'k'); if (poly.length < 3) continue;
        poly = clip(poly, 1, 's'); if (poly.length < 3) continue;
        poly = clip(poly, 2, 's'); if (poly.length < 3) continue;
        const y = poly.map((v) => (v.h ?? hAt(v.x, v.z)) + LIFT.main + WALK_Y);
        // fan, wound to face up (the grid's triangles turn the other way seen from above)
        const [a0, a1, a2, a3] = fr.A, [b0, b1, b2, b3] = fr.B;
        for (let m = 1; m + 1 < poly.length; m++) for (const q of [0, m + 1, m]) { W.P.push(poly[q].x, y[q], poly[q].z); W.A.push(a0, a1, a2, a3); W.B.push(b0, b1, b2, b3); }
        for (let m = 0; m < poly.length; m++) {
          const p = poly[m], q = poly[(m + 1) % poly.length];
          if (Math.hypot(q.x - p.x, q.z - p.z) < 0.02) continue;
          const a = ekey(p.x, p.z), b = ekey(q.x, q.z), lo = a < b ? a : b, hi = a < b ? b : a;
          let bucket = edges.get(lo); if (!bucket) edges.set(lo, (bucket = []));
          let e = null; for (const t of bucket) if (t.hi === hi) { e = t; break; }
          if (e) e.n++; else bucket.push({ hi, x0: p.x, z0: p.z, x1: q.x, z1: q.z, li: g.li, tag: p.e, list, n: 1 });
        }
      }
    }
  }
  // (the kerb used to be cut only where a clip had tagged the edge, and a border that fell on a grid line or a seam got none: the lawn showed through the crack between the road and the paving)
  for (const bucket of edges.values()) for (const e of bucket) {
    if (e.n !== 1) continue;
    let tag = e.tag;
    if (tag !== 'k' && tag !== 's') { const mx = (e.x0 + e.x1) / 2, mz = (e.z0 + e.z1) / 2; let d = 1e3; for (const g of e.list) d = Math.min(d, sd(g, mx, mz)); tag = d < 0.3 ? 'k' : 's'; }
    cuts[tag].push([e.x0, e.z0, e.x1, e.z1, e.li]);
  }

  // ---- the kerbs and skirts: the cut edges joined end to end into runs (the pavement on their left), simplified, then built along
  const chains = (list) => {
    const K = (x, z) => (Math.round(x * 200) + 1e6) * 4e6 + Math.round(z * 200) + 1e6, from = new Map(), ends = new Set();
    list.forEach((s, i) => { from.set(K(s[0], s[1]), i); ends.add(K(s[2], s[3])); });
    const used = new Uint8Array(list.length), out = [];
    const walk = (i) => {
      const run = [[list[i][0], list[i][1], list[i][4]]];
      while (i !== undefined && !used[i]) { used[i] = 1; const s = list[i]; run.push([s[2], s[3], s[4]]); i = from.get(K(s[2], s[3])); }
      return run;
    };
    list.forEach((s, i) => { if (!used[i] && !ends.has(K(s[0], s[1]))) out.push(walk(i)); });
    list.forEach((s, i) => { if (!used[i]) out.push(walk(i)); });
    return out;
  };
  const simplify = (pts, tol) => {   // Douglas-Peucker, then no piece longer than 3 m (so the stones follow the ground)
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(); const [ax, az] = pts[a], [bx, bz] = pts[b], L = Math.hypot(bx - ax, bz - az) || 1;
      let worst = -1, wd = tol;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * (bz - az) - (pts[i][1] - az) * (bx - ax)) / L; if (d > wd) { wd = d; worst = i; } }
      if (worst > 0) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
    }
    const k = pts.filter((_, i) => keep[i]), out = [k[0]];
    for (let i = 1; i < k.length; i++) {
      const [ax, az] = k[i - 1], [bx, bz] = k[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3);
      for (let m = 1; m <= n; m++) out.push(m === n ? k[i] : [ax + (bx - ax) * m / n, az + (bz - az) * m / n, k[i][2]]);
    }
    return out;
  };
  const K = { P: [], U: [], C: [], I: [] }, col = new THREE.Color();
  const quadK = (a0, a1, b0, b1, want) => {
    const v = (i, k) => K.P[i * 3 + k];
    const e1 = [v(b0, 0) - v(a0, 0), v(b0, 1) - v(a0, 1), v(b0, 2) - v(a0, 2)], e2 = [v(a1, 0) - v(a0, 0), v(a1, 1) - v(a0, 1), v(a1, 2) - v(a0, 2)];
    const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (c[0] * want[0] + c[1] * want[1] + c[2] * want[2] >= 0) K.I.push(a0, b0, a1, a1, b0, b1); else K.I.push(a0, a1, b0, a1, b1, b0);
  };
  // a band of faces along a run: rows [offset into the paving, height over the road, v], and for each band between two rows the way
  // its faces look: 'out' (away from the paving: the road, or the grass), 'in' (onto the paving), 'up'
  const strip = (run, rows, looksTo) => {
    const n = run.length; let s = 0, prev = null;
    for (let i = 0; i < n; i++) {
      const [x, z, li] = run[i], p = run[Math.max(i - 1, 0)], q = run[Math.min(i + 1, n - 1)];
      let tx = q[0] - p[0], tz = q[1] - p[1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      const nx = -tz, nz = tx;   // into the paving (it lies on the run's left)
      if (i) s += Math.hypot(x - run[i - 1][0], z - run[i - 1][1]);
      col.set(lookAt(x, z).kerb);
      const cur = rows.map(([o, dy, v]) => { const px = x + nx * o, pz = z + nz * o; K.P.push(px, hAt(px, pz) + LIFT.main + dy, pz); K.U.push(s / KERB_STONE, v); K.C.push(col.r, col.g, col.b); return K.P.length / 3 - 1; });
      if (prev) for (let r = 0; r + 1 < rows.length; r++) {
        const w = looksTo[r], want = w === 'up' ? [0, 1, 0] : w === 'in' ? [nx, 0, nz] : [-nx, 0, -nz];
        quadK(prev[r], prev[r + 1], cur[r], cur[r + 1], want);
      }
      prev = cur;
    }
  };
  let kerbRuns = 0, skirtRuns = 0;
  for (const run of chains(cuts.k)) {
    const r = simplify(run, 0.04); if (r.length < 2) continue; kerbRuns++;
    // the face (to the road), the top, the back down onto the setts
    strip(r, [[0, -0.06, 0], [0, KERB_Y, 0.7]], ['out']);
    strip(r, [[0, KERB_Y, 0.7], [KERB_W, KERB_Y, 1]], ['up']);
    strip(r, [[KERB_W, KERB_Y, 1], [KERB_W, WALK_Y - 0.01, 0.95]], ['in']);
  }
  for (const run of chains(cuts.s)) {
    const r = simplify(run, 0.04); if (r.length < 2) continue; skirtRuns++;
    strip(r, [[0, WALK_Y + 0.02, 0.6], [0, -SKIRT, 0]], ['out']);
  }

  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(W.P, 3));
  wg.setAttribute('aPaveA', new THREE.Float32BufferAttribute(W.A, 4));
  wg.setAttribute('aPaveB', new THREE.Float32BufferAttribute(W.B, 4));
  wg.computeVertexNormals();
  const kg = new THREE.BufferGeometry();
  kg.setAttribute('position', new THREE.Float32BufferAttribute(K.P, 3));
  kg.setAttribute('uv', new THREE.Float32BufferAttribute(K.U, 2));
  kg.setAttribute('color', new THREE.Float32BufferAttribute(K.C, 3));
  kg.setIndex(K.I); kg.computeVertexNormals();
  const walk = new THREE.Mesh(wg, sidewalkMaterial()), kerb = new THREE.Mesh(kg, kerbMaterial());
  walk.receiveShadow = kerb.receiveShadow = true;   // (the kerb does not cast: a shadow 18 cm high, drawn again in every cascade)
  walk.name = 'sidewalks'; kerb.name = 'kerbs';
  walk.renderOrder = 1;   // (after everything that stands on it: what is hidden behind a house or a car is then never shaded)
  console.info(`nmroads: paving ${W.P.length / 9} triangles in ${tiles.size} tiles, ${kerbRuns} kerb runs and ${skirtRuns} skirts (${K.I.length / 3} triangles), ${(performance.now() - t0).toFixed(0)} ms`);
  return [walk, kerb];
}

/**
 * Lay the roads. `lines`: [{kind, hw, pts (resampled every STEP m), yAt?(x, z) for a bridge deck, bridge?}]; `hAt` the ground;
 * `collide(x0, z0, x1, z1, h)` makes a lamp post solid; `env` is what the road signs are chosen by (signplan.js: the quarters, how built-up a place is, the game's sites).
 * Returns { group, walks, boxes, lamps, signs, idx, approaches }.
 */
export function buildRoads(scene, hAt, lines, collide, zoneAt = null, env = {}) {
  const idx = roadIndex(lines);
  const pos = [], road = [], dir = [], ind = [];
  const strips = [], lampList = [], zebraStat = { now: 0 }, approaches = []; let joinCount = 0;   // (approaches: every way in to a junction, for the drivers: ai/roadnet.js)
  const planner = createPlanner({ zoneAt: zoneAt || (() => 'town'), density: () => 0.5, solid: () => false, districtAt: () => '', parks: [], hAt, ...env }, lines);   // (the signs: signplan.js)
  const lampCells = new Map(), cellOf = (x, z) => Math.floor(x / 16) * 100003 + Math.floor(z / 16);
  const lampNear = (x, z, r) => {   // is there a lamp within r (<= 16) m of (x, z)?
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = lampCells.get(cellOf(x + i * 16, z + j * 16)); if (c) for (const q of c) if (Math.hypot(q[0] - x, q[1] - z) < r) return true; }
    return false;
  };
  const addLamp = (x, z, ry, y) => { lampList.push([x, z, ry, y]); const k = cellOf(x, z); (lampCells.get(k) || lampCells.set(k, []).get(k)).push([x, z]); };
  // the widest road (and its kind) whose carriageway comes within `reach` of the point, other than line li: what a junction here is made of
  const touching = (li, x, z, reach) => {
    let hw = 0, kind = null, other;
    idx.eachOther(li, x, z, (lj, i) => { const o = lines[lj], p = o.pts; if (o.hw > hw && segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) <= reach + o.hw) { hw = o.hw; kind = o.bridge ? 'bridge' : o.kind; other = lj; } });
    return { hw, kind, other };
  };
  const vert = (x, y, z, lat, hw, k, d) => { pos.push(x, y, z); road.push(lat, hw, k); dir.push(d[0], d[1]); return pos.length / 3 - 1; };
  const YELLOW = '#e8b828', WHITE = '#efeee8';
  // What a road's end runs into. The traced network is untidy: a street is often in pieces that meet end to end (a few metres apart, with scraps of a few metres between
  // them), or drawn twice. A junction is a place where three or more DIFFERENT ways meet; the end of a road that meets one other way (or only scraps) is a 'join': the street just
  // goes on, with no stop line, no sign and no break in the paint. (Scraps: pieces shorter than STUB metres. The same way: roads within 25 degrees of one another.)
  const STUB = 15, lenOf = new Map();
  const lineLen = (lj) => { let v = lenOf.get(lj); if (v === undefined) { const p = lines[lj].pts; v = 0; for (let i = 1; i < p.length; i++) v += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); lenOf.set(lj, v); } return v; };
  // Where three or more roads end at one node, the two that are most nearly one straight road go on through (no sign, no line for them) and the other waits.
  // Worked out once for the whole node, so that every road that ends there agrees (each looking only at its own neighbours gave a stop to all three arms of a fork).
  const endThrough = new Map(), endGrid = new Map(), EK = (x, z) => Math.floor(x / 6) * 65536 + Math.floor(z / 6);
  const endsNear = (x, z, r) => { const out = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of endGrid.get(EK(x + a * 6, z + b * 6)) || []) if (Math.hypot(o.x - x, o.z - z) < r) out.push(o); return out; };
  {
    const ends = [], grid = endGrid, K = EK;
    lines.forEach((l, li) => {
      const P = l.pts, n = P.length; if (n < 2 || l.bridge) return;
      for (const which of [0, 1]) {
        const e = which ? n - 1 : 0, k = which ? Math.max(0, e - 4) : Math.min(n - 1, 4), dx = P[k][0] - P[e][0], dz = P[k][1] - P[e][1], L = Math.hypot(dx, dz) || 1;
        const q = { id: li * 2 + which, x: P[e][0], z: P[e][1], dx: dx / L, dz: dz / L }; ends.push(q); const key = K(q.x, q.z); (grid.get(key) || grid.set(key, []).get(key)).push(q);
      }
    });
    const done = new Set();
    for (const q of ends) {
      if (done.has(q.id)) continue;
      const group = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of grid.get(K(q.x + a * 6, q.z + b * 6)) || []) if (Math.hypot(o.x - q.x, o.z - q.z) < 4.5 && lineLen(Math.floor(o.id / 2)) >= STUB) group.push(o);
      for (const o of group) done.add(o.id);
      if (group.length < 2) continue;
      let bi = -1, bj = -1, bd = group.length < 3 ? -0.8 : -0.7;   // (two pieces of one road meeting end to end are the same road; of three or more, the straightest pair is)
      for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) { const d = group[i].dx * group[j].dx + group[i].dz * group[j].dz; if (d < bd) { bd = d; bi = i; bj = j; } }
      if (bi >= 0) { endThrough.set(group[bi].id, true); endThrough.set(group[bj].id, true); }
    }
  }
  const endKind = (li, which) => {
    const P = lines[li].pts, n = P.length, e = which ? n - 1 : 0, [x, z] = P[e], k = which ? Math.max(0, e - 4) : Math.min(n - 1, 4);
    const arms = [[P[k][0] - x, P[k][1] - z]];   // (the way this road goes from its end)
    const near = new Map();
    idx.eachOther(li, x, z, (lj, i) => {
      const p = lines[lj].pts, a = p[i - 1], b = p[i], ex = b[0] - a[0], ez = b[1] - a[1], t0 = ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1), t = Math.max(0, Math.min(1, t0));
      const d = Math.hypot(a[0] + ex * t - x, a[1] + ez * t - z), c = near.get(lj);
      if (!c || d < c.d) near.set(lj, { d, i, t0 });
    });
    const ids = [];
    for (const [lj, c] of near) {
      const o = lines[lj]; if (c.d > 1.5 + o.hw) continue;
      ids.push(lj);
      if (lineLen(lj) < STUB) continue;
      const q = o.pts, m = q.length, a = q[c.i - 1], b = q[c.i];
      if (c.i === 1 && c.t0 <= 0.001) arms.push([q[Math.min(m - 1, 4)][0] - q[0][0], q[Math.min(m - 1, 4)][1] - q[0][1]]);                       // it begins here
      else if (c.i === m - 1 && c.t0 >= 0.999) arms.push([q[Math.max(0, m - 5)][0] - q[m - 1][0], q[Math.max(0, m - 5)][1] - q[m - 1][1]]);   // it ends here
      else arms.push([b[0] - a[0], b[1] - a[1]], [a[0] - b[0], a[1] - b[1]]);                                                                     // it passes by: two ways
    }
    const dirs = [];
    for (const [dx, dz] of arms) { const l = Math.hypot(dx, dz) || 1; if (!dirs.some(([ux, uz]) => (ux * dx + uz * dz) / l > 0.9)) dirs.push([dx / l, dz / l]); }
    return { kind: !ids.length ? null : dirs.length >= 3 ? 'junction' : 'join', ids, through: endThrough.get(li * 2 + which) === true };
  };
  /** Does another road (not a scrap, not running along this one) cross the carriageway at (x, z), where this road runs (tx, tz)? `skip`: lines to leave out. */
  const crossAt = (li, x, z, tx, tz, skip) => {
    let hit = false;
    idx.eachOther(li, x, z, (lj, k) => {
      if (hit || (skip && skip.includes(lj)) || lineLen(lj) < STUB) return;
      const p = lines[lj].pts, a = p[k - 1], b = p[k], ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez) || 1;
      if (segDist(x, z, a[0], a[1], b[0], b[1]) - lines[lj].hw >= 1) return;
      if (Math.abs((ex * tx + ez * tz) / el) > 0.9) return;   // (it runs along this road: the same road drawn twice, not a crossing)
      hit = true;
    });
    return hit;
  };

  lines.forEach((l, li) => {
    const { pts, hw } = l, n = pts.length;
    if (n < 2) return;
    const nrm = [];
    const ek = [endKind(li, 0), endKind(li, 1)], endsMeet = ek.map((e) => e.kind === 'junction');
    joinCount += ek.filter((e) => e.kind === 'join').length;
    const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const crossing = pts.map(([x, z], i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // (near an end where this road simply goes on as another, that other road is not crossing it)
      const skip = ek[0].kind === 'join' && s[i] < 24 ? ek[0].ids : ek[1].kind === 'join' && s[n - 1] - s[i] < 24 ? ek[1].ids : null;
      return crossAt(li, x, z, (b[0] - a[0]) / tl, (b[1] - a[1]) / tl, skip);
    });
    const toJunction = pts.map((_, i) => {
      let d = Math.min(endsMeet[0] ? s[i] : Infinity, endsMeet[1] ? s[n - 1] - s[i] : Infinity);
      for (let j = Math.max(0, i - 8); j < Math.min(n, i + 9); j++) if (crossing[j]) d = Math.min(d, Math.abs(s[j] - s[i]));
      return d;
    });
    const lift = liftOf(l, li);
    const on = l.yAt ? (x, z) => l.yAt(x, z) + 0.02 : (x, z) => hAt(x, z) + lift;
    const NX = Math.max(2, Math.ceil((2 * hw) / ACROSS));
    for (let i = 0; i < n; i++) {
      const [x, z] = pts[i];
      const [x0, z0] = pts[Math.max(i - 1, 0)], [x1, z1] = pts[Math.min(i + 1, n - 1)];
      let tx = x1 - x0, tz = z1 - z0; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      const nx = -tz, nz = tx;
      nrm.push([nx, nz]);
      const k = Math.min(1, Math.max(0, (toJunction[i] - 4) / (JUNCTION - 4))), d = dir2(tx, tz);
      const row = [];
      for (let j = 0; j <= NX; j++) {
        const o = -hw + (2 * hw * j) / NX, px = x + nx * o, pz = z + nz * o;
        row.push(vert(px, on(px, pz), pz, o, hw, k, d));
      }
      if (i > 0) for (let j = 0; j < NX; j++) {
        const p0 = row[j] - (NX + 1), p1 = row[j + 1] - (NX + 1);
        ind.push(p0, p1, row[j], p1, row[j + 1], row[j]);
      }
    }
    // where this road ends on another one, round the end off so the corner closes; dead ends stay square
    if (!l.bridge) for (const end of [0, n - 1]) {
      const [x, z] = pts[end];
      const r = Math.min(hw, idx.widestTouching(li, x, z, 1.5));
      if (r <= 0) continue;
      const seg = 16, d = dir2(...nrm[end]), at = (px, pz) => on(px, pz) - 0.005;
      const c = vert(x, at(x, z), z, 0, hw, 0, d);
      let pi = -1, po = -1;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const vi = vert(x + ca * r * 0.5, at(x + ca * r * 0.5, z + sa * r * 0.5), z + sa * r * 0.5, r * 0.5, hw, 0, d);
        const vo = vert(x + ca * r, at(x + ca * r, z + sa * r), z + sa * r, r, hw, 0, d);
        if (pi >= 0) ind.push(c, vi, pi, pi, vo, po, pi, vi, vo);
        pi = vi; po = vo;
      }
    }
    // paint: runs of points clear of the junctions. The line is smoothed first (the traced centre line has a kink at every vertex, and paint laid straight on it
    // wavered), so the double yellow and the edge lines run in clean, even curves; only the paint is smoothed, the asphalt keeps the traced line
    const runs = []; let run = null;
    for (let i = 0; i < n; i++) { if (toJunction[i] > JUNCTION) { if (!run) runs.push((run = [])); run.push(i); } else run = null; }
    const smoothRun = (r) => {
      let Q = r.map((i) => [pts[i][0], pts[i][1]]);
      for (let pass = 0; pass < 6 && Q.length > 2; pass++) { const R = Q.map((q) => q.slice()); for (let k = 1; k < Q.length - 1; k++) { R[k][0] = (Q[k - 1][0] + 2 * Q[k][0] + Q[k + 1][0]) / 4; R[k][1] = (Q[k - 1][1] + 2 * Q[k][1] + Q[k + 1][1]) / 4; } Q = R; }
      return Q.map((q, k) => { const a = Q[Math.max(0, k - 1)], b = Q[Math.min(Q.length - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0], q[1], -(b[1] - a[1]) / L, (b[0] - a[0]) / L]; });
    };
    for (const r of runs) {
      if (r.length < 2) continue;
      const Sm = smoothRun(r), at = (k, off) => { const x = Sm[k][0] + Sm[k][2] * off, z = Sm[k][1] + Sm[k][3] * off; return [x, on(x, z) + PAINT, z]; }, ks = r.map((_, k) => k);
      if (l.kind === 'main') {
        for (const off of [-0.2, 0.2]) strips.push({ pts: ks.map((k) => at(k, off)), width: 0.13, color: YELLOW });
        for (const off of [-(hw - 0.55), hw - 0.55]) strips.push({ pts: ks.map((k) => at(k, off)), width: 0.16, color: WHITE });
      } else {
        for (let j = 0; j + 1 < r.length; j += 3) strips.push({ pts: [at(j, 0), at(j + 1, 0)], width: 0.14, color: WHITE });
      }
    }
    // junction approaches: where this road ends on another, or another ends on it or crosses it, each way in has its stop line (and sign) or its zebra crossing
    if (!l.bridge) {
      const total = s[n - 1], ev = [];
      for (const [e, i] of [[-1, 0], [1, n - 1]]) if (endsMeet[e > 0 ? 1 : 0]) ev.push({ s: s[i], end: e, through: ek[e > 0 ? 1 : 0].through, ...touching(li, pts[i][0], pts[i][1], 1.5) });
      for (let i = 0; i < n; ) {
        if (!crossing[i]) { i++; continue; }
        let j = i; while (j + 1 < n && crossing[j + 1]) j++;
        const m = (i + j) >> 1;
        if (i > 0 && j < n - 1 && s[m] > 8 && s[m] < total - 8) ev.push({ s: s[m], end: 0, ...touching(li, pts[m][0], pts[m][1], 1.5) });
        i = j + 1;
      }
      const spot = (sv) => {   // the point of the line sv metres along it, and its right-hand normal there
        sv = Math.max(0, Math.min(total, sv)); let lo = 0, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid] <= sv) lo = mid; else hi = mid; }
        const t = (sv - s[lo]) / (s[hi] - s[lo] || 1); let nx = nrm[lo][0] + (nrm[hi][0] - nrm[lo][0]) * t, nz = nrm[lo][1] + (nrm[hi][1] - nrm[lo][1]) * t; const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
        return { x: pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, z: pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t, nx, nz };
      };
      const clearOf = (sv, skip, m = 3) => ev.every((e) => e === skip || Math.abs(e.s - sv) > Math.max(e.hw, 6.5) + m);   // (not at another junction)
      // a junction at a sharp angle (a fork, a skewed crossing) is no place for a crossing or a stop line across the road: the usual spot lies inside the other road
      const tangentNear = (lj, x, z) => {
        const p = lines[lj].pts; let best = 1e18, bi = 1;
        for (let i = 1; i < p.length; i++) { const d = (p[i][0] - x) ** 2 + (p[i][1] - z) ** 2; if (d < best) { best = d; bi = i; } }
        const a = p[Math.max(0, bi - 1)], b = p[Math.min(p.length - 1, bi + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      };
      for (const e of ev) if (e.other !== undefined) {
        const c = spot(e.s), [ox, oz] = tangentNear(e.other, c.x, c.z);
        e.acute = Math.abs(c.nz * ox - c.nx * oz) > 0.72;
        e.tee = e.end === 0 && endsNear(c.x, c.z, 14).filter((q) => Math.floor(q.id / 2) !== li && !endThrough.get(q.id)).length === 1;   // (one other road ends on this one, and is not half of a road that goes on: this is the road that goes on)
      }
      // is the strip across this road at sv (`w` metres to each side of its middle) clear of every other road's carriageway, with a little to spare?
      const clearStrip = (sv, w) => { const c = spot(sv); for (let o = -w; o <= w + 0.01; o += 1.5) if (idx.onOther(li, c.x + c.nx * o, c.z + c.nz * o) < 0.6) return false; return true; };
      const pl = planner.line({ li, l, pts, s, nrm, hw, total, toJunction });   // (what signs this line gets, signplan.js)
      // Every way in to a junction: who gives way, and where the crossing and the stop line go. The place is found from the road itself, not from a distance:
      // the first stretch of the way in that lies wholly clear of the other roads (a junction at a slant, or a fork, has its mouth further out than a square one).
      const arms = [];
      for (const e of ev) {
        const ho = Math.max(e.hw, 6.5);
        for (const dir of [1, -1]) {
          if ((e.end === -1 && dir === 1) || (e.end === 1 && dir === -1)) continue;   // (the end of a road is only approached going towards it)
          { // a lamp on the right-hand verge a few metres before the junction (it lights the crossing and the corner)
            const ls = e.s - dir * (ho + 9);
            if (ls > 4 && ls < total - 4 && clearOf(ls, e, 2)) {
              const c = spot(ls), x = c.x + c.nx * (hw + 1.1) * dir, z = c.z + c.nz * (hw + 1.1) * dir;
              if (!(l.keepOff?.(x, z) || idx.onOther(li, x, z) < 2 || hAt(x, z) < 1 || lampNear(x, z, 16))) addLamp(x, z, Math.atan2(-c.nx * dir, -c.nz * dir), (l.yAt ? l.yAt(x, z) : hAt(x, z) + LIFT.main + WALK_Y) - 0.02);
            }
          }
          const c0 = spot(e.s), dn = env.density ? env.density(c0.x, c0.z) : 0.5, zn = zoneAt ? zoneAt(c0.x, c0.z) : null, built = dn > 0.3 || zn === 'centro' || zn === 'vedado';
          // a zebra crossing: on every way in along the avenues, and on a street that meets an avenue in the built-up quarters
          const wantZebra = (l.kind === 'main' && hw >= 9) || (l.kind === 'side' && hw >= 5.5 && e.kind === 'main' && built);
          const w = hw - 0.3, len = wantZebra ? 4.2 : 1.6;
          let d = -1;
          for (let t = Math.max(2.5, e.hw * 0.9); t <= 36; t += 0.5) {
            const a0 = e.s - dir * t, a1 = e.s - dir * (t + len);
            if (a0 < 3 || a0 > total - 3 || a1 < 3 || a1 > total - 3) break;
            if (clearStrip(a0, w) && clearStrip(e.s - dir * (t + len / 2), w) && clearStrip(a1, w)) { d = t; break; }
          }
          arms.push({ e, dir, ho, d, w, give: pl.giveWay(e, dir), zebra: wantZebra && d >= 0 && d < 30, paint: true, cs: e.s - dir * (d + 2.1) });
        }
      }
      // two crossings on one stretch between two junctions are one: in the middle, if the middle is clear (a crossing at each end, a few metres apart, was what the traced
      // junctions at La Víbora got), else the one that was first
      const zs = arms.filter((a) => a.zebra);
      for (let i = 0; i < zs.length; i++) for (let j = i + 1; j < zs.length; j++) {
        const a = zs[i], b = zs[j];
        if (!a.zebra || !b.zebra || !a.paint || !b.paint || a.e === b.e || Math.abs(a.cs - b.cs) > 20) continue;
        const m = (a.cs + b.cs) / 2, wide = Math.max(a.w, b.w);
        if (clearStrip(m - 1.5, wide) && clearStrip(m, wide) && clearStrip(m + 1.5, wide)) { a.cs = b.cs = m; b.paint = false; } else { b.zebra = false; b.paint = false; }
      }
      for (const a of arms) {
        const { e, dir, give, w } = a;
        let cs = a.cs, ss, line = true;
        if (a.zebra) ss = cs - dir * 2.9;                                  // (the stop line stands before the crossing)
        else if (a.d >= 0) ss = e.s - dir * (a.d + 1.2);
        else { ss = e.s - dir * (a.ho + 2.0); line = false; }
        if (ss < 3 || ss > total - 3) continue;
        if (give && line && !clearStrip(ss, w)) line = false;
        { // what the drivers are told of it: the way in, who gives way, where the stop line is, and the crossing before it
          const c = spot(ss), z = a.zebra ? spot(cs) : null;
          approaches.push({ x: c.x, z: c.z, dx: c.nz * dir, dz: -c.nx * dir, give: give || null, zebra: z ? [z.x, z.z] : null });
        }
        // a zebra crossing, its bars along the traffic, across the whole carriageway
        if (a.zebra && a.paint) {
          zebraStat.now++;
          for (let o = -(a.w - 0.7); o <= a.w - 0.6; o += 1.2) {
            const p0 = spot(cs - 1.5), p1 = spot(cs + 1.5), P = (q) => { const x = q.x + q.nx * o, z = q.z + q.nz * o; return [x, on(x, z) + PAINT, z]; };
            strips.push({ pts: [P(p0), P(p1)], width: 0.5, color: WHITE });
          }
        }
        // the road that gives way has its stop line across its right-hand lane (a STOP) or a row of dashes (a yield), and its sign beside it (signplan.js decides which)
        if (give && line) {
          const c = spot(ss), P = (o) => { const x = c.x + c.nx * o * dir, z = c.z + c.nz * o * dir; return [x, on(x, z) + PAINT, z]; };
          if (give === 'stop') strips.push({ pts: [P(0.3), P(hw - 0.5)], width: 0.55, color: WHITE });
          else for (let o = 0.4; o < hw - 0.9; o += 1.2) strips.push({ pts: [P(o), P(o + 0.6)], width: 0.4, color: WHITE });
        }
        pl.approach(e, dir, give, { cs: a.zebra ? cs : e.s - dir * (a.ho + 2.4), ss, ho: a.d >= 0 ? a.d + (a.zebra ? 3.6 : 0) : a.ho, zebra: a.zebra });
      }
      pl.along();   // limits, bends, schools, no parking, the boards at the edge of a quarter
    }
    // (the bay bridge has no street lamps: its own globe lamps are on its model, and light the deck at night: baybridge.js)
    // lamps: along the main roads, every ~40 m on alternate sides, on the pavement just off the kerb
    if (l.kind === 'main' && !l.bridge) {
      let next = 20, side = 1;
      for (let i = 0; i < n; i++) {
        if (s[i] < next || toJunction[i] < JUNCTION) continue;
        next = s[i] + 40; side = -side;
        const off = hw + 1.1, x = pts[i][0] + nrm[i][0] * off * side, z = pts[i][1] + nrm[i][1] * off * side;
        if (idx.onOther(li, x, z) < 2 || hAt(x, z) < 1 || l.keepOff?.(x, z)) continue;
        addLamp(x, z, Math.atan2(-nrm[i][0] * side, -nrm[i][1] * side), hAt(x, z) + LIFT.main + WALK_Y - 0.02);
      }
    }
    // the side streets had none, and were pitch black at night: a lamp every ~46 m on alternate sides, off the junctions
    if (l.kind === 'side' && !l.bridge && s[n - 1] > 30) {
      let next = 22, side = 1;
      for (let i = 0; i < n; i++) {
        if (s[i] < next || toJunction[i] < 9) continue;
        next = s[i] + 46; side = -side;
        const off = hw + 1.1, x = pts[i][0] + nrm[i][0] * off * side, z = pts[i][1] + nrm[i][1] * off * side;
        if (idx.onOther(li, x, z) < 2 || hAt(x, z) < 1 || l.keepOff?.(x, z) || lampNear(x, z, 18)) continue;
        addLamp(x, z, Math.atan2(-nrm[i][0] * side, -nrm[i][1] * side), hAt(x, z) + LIFT.main + WALK_Y - 0.02);
      }
    }
  });

  const side = buildSidewalks(hAt, lines, idx, zoneAt);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 3));
  geo.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 2));
  geo.setIndex(ind);
  geo.computeVertexNormals();
  const group = new THREE.Group(); group.name = 'roads';
  const mesh = new THREE.Mesh(geo, asphaltMaterial());
  mesh.receiveShadow = true; mesh.name = 'asphalt'; mesh.renderOrder = 1;   // (the dearest surface there is, drawn once the houses and cars that hide it are)
  group.add(mesh, ...side.meshes);
  buildPaintStrips(group, strips);
  // the signs: every candidate checked against the carriageways, the buildings, the slope, the lamps and each other, then built
  const paved = new Grid(16); for (const b of side.boxes) paved.add({ ...b, h: 0, small: true });
  const planned = planner.finish({ paved, idx, lampNear, groundY: (x, z, onPavement) => (onPavement ? hAt(x, z) + LIFT.main + WALK_Y - 0.02 : hAt(x, z) - 0.02) });
  const signs = buildSigns(scene, planned, collide);
  const c = signs.counts;
  console.info(`nmroads: zebra crossings ${zebraStat.now}`);
  console.info(`nmroads: ${Math.round(joinCount / 2)} street joins (not junctions), ${planned.length} road signs, ${lampList.length} street lamps`);
  console.info(`nmroads: signs by kind`, Object.entries(c).map(([k, n]) => `${k} ${n}`).join(', '), `(${planner.stats.dropped || 0} candidates dropped: no room)`);
  for (const [q, kinds] of Object.entries(planner.stats)) if (q !== 'dropped') console.info(`nmroads: signs in ${q}:`, Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', '));
  splitChildren(group, 20000, 320);   // the roads, pavements and kerbs in squares, so that only those near the player are drawn (streaming.js); big squares: each one is a draw call, and their triangles are cheap
  scene.add(group);
  const lamps = buildLamps(scene, lampList, collide);
  for (const [li, dir] of planner.oneWay) lines[li].oneWay = dir;   // (1: along its points, -1: against them)
  return { group, walks: side.walks, boxes: side.boxes, lamps, signs, idx, approaches };
}
