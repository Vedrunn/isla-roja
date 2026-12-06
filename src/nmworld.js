// The 1972 island (newmap/): its baked ground, sea, roads, houses and landmarks, put together into what the game drives, walks and
// fights on. It hands the game the same two objects the old map's modules did:
//   city   — the blocks (parks, plazas, the hospital and the gun shop's plots), houses, pavements, labels, lamps, sky, grass, roads for the maps
//   island — the ground's heights and bridges, the map's land raster, the per-frame streaming of the ground round the camera
// and the street graph the traffic, the police and the GPS run on.
import * as THREE from 'three';
import { RoadGraph, ANCHORS, Grid } from './world.js';
import { ground } from './ground.js';
import { Sea } from './water.js';
import { lawnMaterial, grassField } from './grass.js';
import { sceneryParts, depthMaterial, tickWind } from './foliage.js';
import { buildRoads, resample, roadIndex, ROAD_WIDTH, SIDEWALK, STEP, LIFT } from './nmroads.js';
import { WALK_Y } from './sidewalks.js';
import { buildHouses } from './nmhouses.js';
import { buildLandmarks } from './nmlandmarks.js';
import { HERO_SPOTS, ATTACHED, INLINE, INLINE2, EXTRA, loadHeroBuildings, placeHero } from './herobuildings.js';
import { buildVilla, villaLot } from './villa.js';
import { building03Spec, placeBuilding03 } from './building03.js';
import { capitolioRoads, levelGrounds, capitolioPlan, buildCapitolio } from './nmcapitolio.js';
import { DATA, PX, K, SCALE, GW, GH, OX, OZ, DISTRICTS, MARKS, WATERS, SITES, REFUGES, ANCHOR_PX, ANCHOR_NAMES, MAIN_NAMES, SIDE_NAMES } from './nmdata.js';

const V3 = THREE.Vector3;
const BRIDGE = { A: PX(1085.0, 318.05), B: PX(1258.25, 330.52) };   // the bay bridge, over the head of the bay (pixels of the drawing: newmap/tools/bay.py BRIDGE)
const TOWN = 0.55;                                    // the densest share of the houses (by the houses in the 150 m square round each) counts as built-up town
const VILLA_COUNT = 8, VILLA_APART = 260;           // how many villas (the Villa del Vedado and its copies), and how far apart (metres)
const B03_COUNT = 4, B03_SEED = 1955;                 // Building 03 "El Balcón": how many copies, and the seed that draws their corners
const CHUNK = 64;                                     // ground samples per side of a ground mesh (about 139 m)

/** Fetch the baked heights, the traced roads and the houses. */
export async function loadWorld() {
  const get = (f, t) => fetch(DATA + f).then((r) => { if (!r.ok) throw new Error(`${DATA + f}: ${r.status}`); return r[t](); });
  const [meta, bin, roads, houses, heroes] = await Promise.all([get('terrain.json', 'json'), get('terrain.bin', 'arrayBuffer'), get('roads.json', 'json'), get('houses.json', 'json'),
    loadHeroBuildings().catch((e) => { console.warn('nmworld: hero buildings not loaded,', e); return null; })]);
  const raw = new Uint16Array(bin), H = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) H[i] = raw[i] / 100 - 50;
  return { meta, H, roads: roads.roads, houses: houses.houses, heroes };
}

/** Build the world into `scene` and `grid` (the collision grid). Returns { city, island, graph, districtAt }. */
export function buildWorld(scene, grid, data) {
  const { meta, H } = data, { cols, rows, metresPerSample: S } = meta;
  const X0 = -((cols - 1) * S) / 2, Z0 = -((rows - 1) * S) / 2;
  // the height at (x, z), exactly on the ground mesh's triangles (each grid square split along its b-c diagonal)
  const hAt = (x, z) => {
    const fx = Math.min(Math.max((x - X0) / S, 0), cols - 1.001), fz = Math.min(Math.max((z - Z0) / S, 0), rows - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const a = H[j * cols + i], b = H[j * cols + i + 1], c = H[(j + 1) * cols + i], d = H[(j + 1) * cols + i + 1];
    return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  };
  const Hs = (i, j) => H[Math.min(rows - 1, Math.max(0, j)) * cols + Math.min(cols - 1, Math.max(0, i))];

  // ---- the road lines (game metres, resampled every 3 m), and the bridge across the gap at the head of the bay
  const lines = capitolioRoads(data.roads, data.houses).map((r) => {   // (the streets round the Capitolio as in Havana: nmcapitolio.js)
    const rawPts = r.pts.map(([px, py]) => PX(px, py));
    return { kind: r.kind, hw: (r.w || ROAD_WIDTH[r.kind]) / 2, raw: rawPts, pts: resample(rawPts, STEP), name: r.name };
  });
  const bridge = (() => {
    const { A, B } = BRIDGE, y0 = hAt(...A) + 0.03, y1 = hAt(...B) + 0.03, ex = B[0] - A[0], ez = B[1] - A[1], L2 = ex * ex + ez * ez;
    const yAt = (x, z) => { const t = Math.max(0, Math.min(1, ((x - A[0]) * ex + (z - A[1]) * ez) / L2)); return y0 + (y1 - y0) * t; };
    const l = { kind: 'main', hw: ROAD_WIDTH.main / 2, raw: [A, B], pts: resample([A, B], STEP), yAt, bridge: true, y0, y1 };
    lines.push(l); return l;
  })();
  const idx = roadIndex(lines);
  // El Capitolio's block brought to the Prado's pavement height, the new streets' beds levelled, before anything reads the heights
  const capPod = levelGrounds(H, cols, rows, S, X0, Z0), cap = capitolioPlan(capPod);

  // ---- the ground hook: heights (or a bridge deck, or a pier), slopes, deep water
  const decks = [];
  const deckAt = (x, z) => {
    for (const d of decks) {
      if (d.pad) { // (a turned pad: the villa's terrace)
        const dx = x - d.cx, dz = z - d.cz, lx = d.a ? dx * d.c - dz * d.s : dx, lz = d.a ? dx * d.s + dz * d.c : dz;
        if (Math.abs(lx) <= d.hx && Math.abs(lz) <= d.hz) return d.y; continue;
      }
      if (x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) continue;
      for (let i = 0; i < d.pts.length - 1; i++) {
        const [ax, az] = d.pts[i], [bx, bz] = d.pts[i + 1], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
        if (Math.hypot(ax + ex * t - x, az + ez * t - z) < d.hw + 0.4) return d.hs[i] + (d.hs[i + 1] - d.hs[i]) * t + 0.02;
      }
    }
    return null;
  };
  const gy = (x, z) => { const h = hAt(x, z), d = decks.length ? deckAt(x, z) : null; return d !== null && d > h - 1 ? d : h; };
  ground.set({
    y: gy,
    gx: (x, z) => (gy(x + 2, z) - gy(x - 2, z)) / 4,
    gz: (x, z) => (gy(x, z + 2) - gy(x, z - 2)) / 4,
    blocked: (x, z) => hAt(x, z) < -0.45 && deckAt(x, z) === null,
    land: (x, z) => hAt(x, z) > 1,
  });

  // ---- the game's own places: on clear, nearly level ground beside a street near their spots
  const sites = [];
  const inSite = (x, z, m = 0, skip = null) => sites.some((s) => { if (s === skip) return false; const dx = x - s.cx, dz = z - s.cz, lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c; return Math.abs(lx) < s.hw + m && Math.abs(lz) < s.hd + m; });
  const toW = (s, lx, lz) => [s.cx + lx * s.c + lz * s.s, s.cz - lx * s.s + lz * s.c];
  function findSite(kind, [px, py], hw, hd, flat, reach = 320) {
    const [sx, sz] = PX(px, py), step = Math.max(3, Math.min(hw, hd) / 3);
    let best = null;
    lines.forEach((l) => {
      if (l.bridge) return;
      const P = l.pts;
      for (let i = 2; i < P.length - 2; i += 3) {
        const [x, z] = P[i]; if (Math.hypot(x - sx, z - sz) > reach) continue;
        let tx = P[i + 1][0] - P[i - 1][0], tz = P[i + 1][1] - P[i - 1][1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
        for (const side of [-1, 1]) {
          const nx = -tz * side, nz = tx * side, off = l.hw + SIDEWALK + 1.5 + hd, cx = x + nx * off, cz = z + nz * off;
          const dist = Math.hypot(cx - sx, cz - sz); if (best && dist > best.score) continue;
          const a = Math.atan2(-nx, -nz), s = { cx, cz, hw, hd, a, c: Math.cos(a), s: Math.sin(a) };
          let lo = Infinity, hi = -Infinity, ok = true;
          for (let lx = -hw; ok && lx <= hw + 0.01; lx += step) for (let lz = -hd; ok && lz <= hd + 0.01; lz += step) {
            const [wx, wz] = toW(s, lx, lz), h = hAt(wx, wz);
            if (h < 1.2 || inSite(wx, wz, 3)) { ok = false; break; }
            lo = Math.min(lo, h); hi = Math.max(hi, h);
            if (hi - lo > flat || idx.onAny(wx, wz) < SIDEWALK + 0.6) ok = false;
          }
          if (!ok) continue;
          const score = dist + (hi - lo) * 25;
          if (!best || score < best.score) best = { ...s, score, y: lo, front: [x + nx * (l.hw * 0.25), z + nz * (l.hw * 0.25)], heading: Math.atan2(tx, tz) };
        }
      }
    });
    if (!best) { console.warn('nmworld: no site for', kind); return null; }
    best.kind = kind; sites.push(best); return best;
  }
  for (const r of cap.sites) sites.push(r);   // the Capitolio's block, the Gran Teatro, the Parque Central, the Fuente de la India: nothing else goes there
  const hospital = findSite('hospital', SITES.hospital, 25, 29, 5, 520);
  const shop = findSite('gunshop', SITES.gunshop, 9, 8, 1.6);
  const safe = findSite('safehouse', SITES.safe, 6, 5.5, 1.6);
  const parks = REFUGES.slice(1).map(([name, px, py]) => { const p = findSite('park', [px, py], 20, 16, 3.5); if (p) p.name = name; return p; }).filter(Boolean);
  for (const p of cap.parks) parks.push({ ...p, y: hAt(p.cx, p.cz) });   // the Parque Central, across the Prado from the Capitolio
  const plazaAt = PX(REFUGES[0][1], REFUGES[0][2]);
  const plaza = { kind: 'plaza', name: REFUGES[0][0], cx: plazaAt[0], cz: plazaAt[1], hw: 24, hd: 24, a: 0, c: 1, s: 0, y: hAt(...plazaAt) };
  sites.push(plaza);

  // ---- the hero buildings (herobuildings.js): each on a street corner near its spot, where two streets meet at about a right angle
  // (where the second street turns left the copy is mirrored), and never close to another copy
  const heroes = [];
  function findCorner(h, reach = 450) {
    const [sx, sz] = PX(...h.px), segs = [];
    lines.forEach((l, li) => {
      if (l.bridge) return;
      for (let i = 1; i < l.pts.length; i++) { const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i]; if (Math.hypot(ax - sx, az - sz) < reach) segs.push([li, i, ax, az, bx, bz]); }
    });
    // the direction of line l away from a crossing at point index i, both ways: measured 24 m out, and only where the line runs on that far fairly straight
    const away = (l, i) => {
      const P = l.pts, out = [];
      for (const dir of [1, -1]) {
        const i0 = dir > 0 ? i : i - 1, i1 = i0 + dir * 8, i2 = i0 + dir * 4;
        if (i1 < 0 || i1 >= P.length) continue;
        let dx = P[i1][0] - P[i0][0], dz = P[i1][1] - P[i0][1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        const ex = P[i2][0] - P[i0][0], ez = P[i2][1] - P[i0][1], E = Math.hypot(ex, ez) || 1;
        if ((dx * ex + dz * ez) / E < 0.985) continue;
        out.push([dx, dz]);
      }
      return out;
    };
    // the crossings: only pieces that share a cell of a fine grid can cross (the pieces are 3 m), and each crossing is taken in the
    // one cell it lies in
    const CC = 12, cellsOf = new Map(), pairs = [];
    segs.forEach((g, k) => {
      for (let i = Math.floor(Math.min(g[2], g[4]) / CC); i <= Math.floor(Math.max(g[2], g[4]) / CC); i++)
        for (let j = Math.floor(Math.min(g[3], g[5]) / CC); j <= Math.floor(Math.max(g[3], g[5]) / CC); j++) {
          const key = `${i},${j}`; (cellsOf.get(key) || cellsOf.set(key, []).get(key)).push(k);
        }
    });
    for (const [key, list] of cellsOf) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) pairs.push(key, Math.min(list[a], list[b]), Math.max(list[a], list[b]));
    let best = null;
    for (let pi = 0; pi < pairs.length; pi += 3) {
      const A = segs[pairs[pi + 1]], B = segs[pairs[pi + 2]]; if (A[0] === B[0]) continue;
      const rx = A[4] - A[2], rz = A[5] - A[3], qx = B[4] - B[2], qz = B[5] - B[3], den = rx * qz - rz * qx;
      if (Math.abs(den) < 1e-6) continue;
      const t = ((B[2] - A[2]) * qz - (B[3] - A[3]) * qx) / den, v = ((B[2] - A[2]) * rz - (B[3] - A[3]) * rx) / den;
      if (t < 0 || t > 1 || v < 0 || v > 1) continue;
      const jx = A[2] + rx * t, jz = A[3] + rz * t, la = lines[A[0]], lb = lines[B[0]];
      if (`${Math.floor(jx / CC)},${Math.floor(jz / CC)}` !== pairs[pi]) continue;
      for (const [l1, d1s, l2, d2s] of [[la, away(la, A[1]), lb, away(lb, B[1])], [lb, away(lb, B[1]), la, away(la, A[1])]]) for (const u of d1s) for (const w of d2s) {
        const cross = u[0] * w[1] - u[1] * w[0];
        if (Math.abs(cross) < 0.92) continue;                     // the second street must turn off about square, to the right (or left: mirrored)
        const m = cross < 0 ? 1 : -1, b = [u[1] * m, -u[0] * m], g = SIDEWALK + 0.05;
        const cx = jx + u[0] * (l2.hw + g) + b[0] * (l1.hw + g), cz = jz + u[1] * (l2.hw + g) + b[1] * (l1.hw + g);
        const W = (x, y) => [cx + u[0] * x + b[0] * y, cz + u[1] * x + b[1] * y];
        let lo = Infinity, hi = -Infinity, ok = true;
        for (let x = 0; ok && x <= h.LA + 0.01; x += h.LA / 8) for (let y = 0; ok && y <= h.LB + 0.01; y += h.LB / 6) {
          if (x + y < h.C) continue;
          const [wx, wz] = W(x, y), hh = hAt(wx, wz);
          if (hh < 1.2 || inSite(wx, wz, 2) || idx.onAny(wx, wz) < SIDEWALK - 0.05) { ok = false; break; }
          lo = Math.min(lo, hh); hi = Math.max(hi, hh);
          if (hi - lo > h.flat) ok = false;
        }
        if (!ok) continue;
        const [mx, mz] = W(h.LA / 2, h.LB / 2), score = Math.hypot(mx - sx, mz - sz) + (hi - lo) * 30 + (1 - Math.abs(cross)) * 800;
        if (heroes.some((o) => Math.hypot(o.cx - mx, o.cz - mz) < (o.hero.id === h.id ? h.apart : h.ownNear ? h.near : Math.max(h.near, o.hero.near)))) continue;
        if (best && score >= best.score) continue;
        // stand it on the pavement's height along its fronts (the highest point of them)
        let y = -Infinity;
        for (const [x, yy] of [[0, h.C], [h.C, 0], [h.LA / 2, 0], [h.LA, 0], [0, h.LB / 2], [0, h.LB]]) y = Math.max(y, hAt(...W(x, yy) ) );
        const c = u[0], sn = -u[1];
        best = { kind: 'hero', hero: h, corner: [cx, cz], u, m, cx: mx, cz: mz, hw: h.LA / 2 + 0.6, hd: h.LB / 2 + 0.6, a: Math.atan2(sn, c), c, s: sn,
          y: y + LIFT.main + WALK_Y, score };
      }
    }
    if (!best) { console.warn(`nmworld: no corner for ${h.id} #${h.n} near pixel ${h.px}`); return null; }
    sites.push(best); heroes.push(best); return best;
  }
  // a row of town houses (kind 'row'): along a straight run of one street near its spot, its front on the pavement's inner edge
  function findFrontage(h, reach = 420) {
    const [sx, sz] = PX(...h.px), need = h.LA + 8, n = Math.ceil(need / STEP);
    let best = null;
    for (const l of lines) {
      if (l.bridge) continue;
      const P = l.pts;
      for (let i = 0; i + n < P.length; i += 2) {
        const [ax, az] = P[i], [bx, bz] = P[i + n], mx = (ax + bx) / 2, mz = (az + bz) / 2;
        if (Math.hypot(mx - sx, mz - sz) > reach) continue;
        let tx = bx - ax, tz = bz - az; const L = Math.hypot(tx, tz); if (L < need * 0.97) continue; tx /= L; tz /= L;
        let straight = true;
        for (let k = i + 1; straight && k < i + n; k++) if (Math.abs((P[k][0] - ax) * tz - (P[k][1] - az) * tx) > 0.8) straight = false;
        if (!straight) continue;
        for (const side of [1, -1]) {
          const b = [-tz * side, tx * side], u = [-b[1], b[0]], g = l.hw + SIDEWALK + 0.05;
          const ox = mx + b[0] * g - u[0] * h.LA / 2, oz = mz + b[1] * g - u[1] * h.LA / 2;
          const W = (x, y) => [ox + u[0] * x + b[0] * y, oz + u[1] * x + b[1] * y];
          const [cx, cz] = W(h.LA / 2, h.LB / 2), dist = Math.hypot(cx - sx, cz - sz);
          if (best && dist >= best.score) continue;
          if (heroes.some((o) => Math.hypot(o.cx - cx, o.cz - cz) < (o.hero.id === h.id ? h.apart : h.ownNear ? h.near : Math.max(h.near, o.hero.near)))) continue;
          let lo = Infinity, hi = -Infinity, ok = true;
          for (let x = 0; ok && x <= h.LA + 0.01; x += h.LA / 10) for (let y = 0; ok && y <= h.LB + 0.01; y += h.LB / 5) {
            const [wx, wz] = W(x, y), hh = hAt(wx, wz);
            if (hh < 1.2 || inSite(wx, wz, 2) || idx.onAny(wx, wz) < SIDEWALK - 0.05) { ok = false; break; }
            lo = Math.min(lo, hh); hi = Math.max(hi, hh);
            if (hi - lo > h.flat) ok = false;
          }
          if (!ok) continue;
          const score = dist + (hi - lo) * 30;
          if (best && score >= best.score) continue;
          // stand it on the pavement's height along its front (the highest point of it)
          let y = -Infinity;
          for (let x = 0; x <= h.LA + 0.01; x += h.LA / 6) y = Math.max(y, hAt(...W(x, 0)));
          const c = u[0], sn = -u[1];
          best = { kind: 'hero', hero: h, corner: [ox, oz], u, m: 1, cx, cz, hw: h.LA / 2 + 0.6, hd: h.LB / 2 + 0.6, a: Math.atan2(sn, c), c, s: sn,
            y: y + LIFT.main + WALK_Y, score };
        }
      }
    }
    if (!best) { console.warn(`nmworld: no street front for ${h.id} #${h.n} near pixel ${h.px}`); return null; }
    sites.push(best); heroes.push(best); return best;
  }
  // a row (ATTACHED) built on from both street fronts of a corner building: from the end of facade A on, and from the end of facade B on
  // (there the row's houses stand towards the corner building's u, so it is the other hand). Its front starts at the facade's end corner
  // and runs on in line with the facade; where the street is not square to the corner building and that line would run onto it, the row
  // turns at that corner to follow the street (at most 14°: the fronts still meet, nothing stands forward of the corner building).
  // Only where the street runs along the whole row, nothing else is in the way, and the ground is level enough (the skirt hides 6 m)
  const segD = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz, t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0; return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
  function streetDir(E, f, len) {
    let near = null;
    for (const l of lines) {
      if (l.bridge) continue;
      for (let i = 1; i < l.pts.length; i++) { const d = segD(E, l.pts[i - 1], l.pts[i]) - l.hw; if (!near || d < near.d) near = { d, l, i }; }
    }
    if (!near || near.d > SIDEWALK + 9) return null;
    const P = near.l.pts, n = Math.ceil(len / STEP);
    const fw = (P[near.i][0] - P[near.i - 1][0]) * f[0] + (P[near.i][1] - P[near.i - 1][1]) * f[1] > 0;
    const j0 = fw ? near.i - 1 : near.i, j1 = Math.max(0, Math.min(P.length - 1, fw ? j0 + n : j0 - n));
    const tx = P[j1][0] - P[j0][0], tz = P[j1][1] - P[j0][1], L = Math.hypot(tx, tz);
    return L < 12 ? null : [tx / L, tz / L];
  }
  function attachRows(s) {
    const make = ATTACHED[s.hero.id]; if (!make) return [];
    const C = s.hero, [ux, uz] = s.u, m = s.m, bx = uz * m, bz = -ux * m, G = 0.05, out = [];
    const W0 = (x, y) => [s.corner[0] + ux * x + bx * y, s.corner[1] + uz * x + bz * y];
    // per facade: its end corner, the way it runs, and the way into the corner building from it
    [[W0(C.LA, 0), [ux, uz], [bx, bz]], [W0(0, C.LB), [bx, bz], [ux, uz]]].forEach(([E, f, inw], side) => {
      const h = make(C.n, side), why = [];
      const t = streetDir(E, f, h.LA + 4), dirs = [f];
      if (t && t[0] * f[0] + t[1] * f[1] > 0.97) dirs.push(t);
      for (const [tx, tz] of dirs) {
        const rm = tz * inw[0] - tx * inw[1] > 0 ? 1 : -1, rbx = tz * rm, rbz = -tx * rm, o = [E[0] + tx * G, E[1] + tz * G];
        const W = (x, y) => [o[0] + tx * x + rbx * y, o[1] + tz * x + rbz * y];
        const test = () => {
          let lo = Infinity, hi = -Infinity;
          for (let x = 0.5; x <= h.LA + 0.01; x += (h.LA - 0.5) / 10) {
            if (idx.onAny(...W(x, 0)) > SIDEWALK + 7) return `street leaves at ${x.toFixed(0)}`;
            for (let y = 0; y <= h.LB + 0.01; y += h.LB / 5) {
              const [wx, wz] = W(x, y), hh = hAt(wx, wz);
              if (hh < 1.2) return `water at ${x.toFixed(0)},${y.toFixed(0)}`;
              if (inSite(wx, wz, 1, s)) return `site at ${x.toFixed(0)},${y.toFixed(0)}`;
              if (idx.onAny(wx, wz) < SIDEWALK - 0.6) return `road at ${x.toFixed(0)},${y.toFixed(0)}`;
              lo = Math.min(lo, hh); hi = Math.max(hi, hh);
            }
          }
          return hi - lo > h.flat + 1.5 ? `slope ${(hi - lo).toFixed(1)}` : '';
        };
        const bad = test(); if (bad) { why.push(bad); continue; }
        let y = -Infinity;
        for (let x = 0; x <= h.LA + 0.01; x += h.LA / 6) y = Math.max(y, hAt(...W(x, 0)));
        const [cx, cz] = W(h.LA / 2, h.LB / 2);
        const r = { kind: 'hero', hero: h, corner: o, u: [tx, tz], m: rm, cx, cz, hw: h.LA / 2 + 0.6, hd: h.LB / 2 + 0.6, a: Math.atan2(-tz, tx), c: tx, s: -tz,
          y: y + LIFT.main + WALK_Y, score: 0, beside: s, turned: tx !== f[0] };
        sites.push(r); heroes.push(r); out.push(r);
        return;
      }
      console.warn(`nmworld: no room for ${h.id} beside ${C.id} #${C.n} (${'AB'[side]}): ${why.join(' / ') || 'street turns'}`);
    });
    return out;
  }
  // El Malecón (INLINE) continuing a row of La Fila: the same front line and direction, butted against one of its ends (a 4 cm joint).
  // First at the row's tall end with El Malecón's own tall house next to it, else at the other end with its low house next to it. Only
  // where the street runs on straight along the whole of it, nothing else is in the way, and the ground is level enough (the skirt hides
  // 6 m). On nearly level ground it takes the row's own floor height, so the two read as one street front.
  function fits(h, W, skip) {
    let lo = Infinity, hi = -Infinity;
    for (let x = 0.5; x <= h.LA + 0.01; x += (h.LA - 0.5) / 12) {
      if (idx.onAny(...W(x, 0)) > SIDEWALK + 7) return `street leaves at ${x.toFixed(0)}`;
      for (let y = 0; y <= h.LB + 0.01; y += h.LB / 5) {
        const [wx, wz] = W(x, y), hh = hAt(wx, wz);
        if (hh < 1.2) return `water at ${x.toFixed(0)},${y.toFixed(0)}`;
        if (inSite(wx, wz, 1, skip)) return `site at ${x.toFixed(0)},${y.toFixed(0)}`;
        if (idx.onAny(wx, wz) < SIDEWALK - 0.6) return `road at ${x.toFixed(0)},${y.toFixed(0)}`;
        lo = Math.min(lo, hh); hi = Math.max(hi, hh);
      }
    }
    return hi - lo > h.flat + 1.5 ? `slope ${(hi - lo).toFixed(1)}` : '';
  }
  function attachInline(s, k, table = INLINE) {
    const make = table[s.hero.id]; if (!make) return null;
    const R = s.hero, h = make(R.n, k), [ux, uz] = s.u, m = s.m, bx = uz * m, bz = -ux * m, G = 0.04, why = [];
    const tallRight = (R.tallEnd === 1) !== !!R.flip;          // which end of the row (in its own frame) holds its tall house
    for (const [right, tallNext] of [[tallRight, true], [!tallRight, false]]) {
      const x0 = right ? R.LA + G : -h.LA - G, o = [s.corner[0] + ux * x0, s.corner[1] + uz * x0];
      const W = (x, y) => [o[0] + ux * x + bx * y, o[1] + uz * x + bz * y];
      const [cx, cz] = W(h.LA / 2, h.LB / 2);
      if (heroes.some((q) => q.hero.id === h.id && Math.hypot(q.cx - cx, q.cz - cz) < (h.inlineApart ?? 70))) { why.push(`another ${h.name} close by`); continue; }
      const bad = fits(h, W, s); if (bad) { why.push(bad); continue; }
      const nearEnd = right ? 0 : 1;                            // the end of the new row that meets the old one
      const flip = tallNext ? h.tallEnd !== nearEnd : h.tallEnd === nearEnd;
      let y = -Infinity;
      for (let x = 0; x <= h.LA + 0.01; x += h.LA / 6) y = Math.max(y, hAt(...W(x, 0)));
      y += LIFT.main + WALK_Y;
      if (Math.abs(y - s.y) < 0.6) y = s.y;
      const r = { kind: 'hero', hero: { ...h, flip }, corner: o, u: [ux, uz], m, cx, cz, hw: h.LA / 2 + 0.6, hd: h.LB / 2 + 0.6,
        a: Math.atan2(-uz, ux), c: ux, s: -uz, y, score: 0, beside: s };
      sites.push(r); heroes.push(r); return r;
    }
    inlineWhy.push(`${R.id} #${R.n}: ${why.join(' / ')}`);
    return null;
  }
  const inlineWhy = [];
  let heroSites = [];
  if (data.heroes) {
    const corners = HERO_SPOTS.filter((h) => h.kind !== 'row').map((h) => findCorner(h)).filter(Boolean);
    const attached = corners.flatMap(attachRows);
    heroSites = [...corners, ...attached, ...HERO_SPOTS.filter((h) => h.kind === 'row').map((h) => findFrontage(h)).filter(Boolean)];
    console.info(`nmworld: ${attached.length} rows built on beside ${corners.length} corner buildings (${attached.filter((r) => r.turned).length} turned to follow the street)`);
  }
  // ---- Building 03 "El Balcón" (building03.js, the Blender corner generator in tools/building03): B03_COUNT copies, each on a square street
  // corner near a house drawn at random from the whole city (seeded: the same in every game), placed like a corner hero building
  // (findCorner: level ground, both fronts on the pavement, mirrored where the second street turns left), 90 m or more from any
  // other hero building (its own spacing, not La Esquina's wider one: few free square corners are left after those) and 250 m from each other
  const balcones = [], spec03 = building03Spec();
  if (spec03 && data.houses.length) {
    const toPx = (x, z) => [(x - OX) / SCALE, (z - OZ) / SCALE];
    let seed = B03_SEED; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const t0 = performance.now(), warn = console.warn;
    console.warn = (...m) => { if (!String(m[0]).startsWith('nmworld: no corner for building03')) warn(...m); };   // most draws find no free corner
    let tries = 0;
    for (; balcones.length < B03_COUNT && tries < 160; tries++) {
      const [x, z] = data.houses[Math.floor(R() * data.houses.length)];
      if (heroes.some((o) => Math.hypot(o.cx - x, o.cz - z) < spec03.near) || balcones.some((o) => Math.hypot(o.cx - x, o.cz - z) < spec03.apart)) continue;
      const s = findCorner({ ...spec03, n: balcones.length, px: toPx(x, z) });
      if (s) balcones.push(s);
    }
    console.warn = warn;
    console.info(`nmworld: ${balcones.length} x building03 (El Balcón) after ${tries} draws, ${(performance.now() - t0).toFixed(0)} ms:`,
      balcones.map((b) => `${b.cx.toFixed(0)},${b.cz.toFixed(0)}`).join(' · '));
  }
  // ---- the villa from the Blender generator (villa.js): the Villa del Vedado at its spot, and copies of it about the residential
  // quarters (not the old town or the port), at houses drawn at random (seeded: the same in every game), each beside a street on its own
  // level lot and never close to another
  const villas = [], lot = villaLot();
  if (lot) {
    const at = (px, py, reach) => {
      const v = findSite('villa', [px, py], lot.hw, lot.hd, 1.2, reach); if (!v) return null;
      if (villas.some((o) => Math.hypot(o.cx - v.cx, o.cz - v.cz) < VILLA_APART * 0.6)) { sites.splice(sites.indexOf(v), 1); return null; }
      villas.push(v); return v;
    };
    at(...SITES.villa, 320);
    const toPx = (x, z) => [(x - OX) / SCALE, (z - OZ) / SCALE];
    const homes = data.houses.filter(([x, z]) => { const [px, py] = toPx(x, z); return !(px > 1330 && py > 200 && py < 480) && !(px > 640 && px < 930 && py > 260 && py < 560); });
    let seed = 1924; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let tries = 0; homes.length && villas.length < VILLA_COUNT && tries < 400; tries++) {
      const [x, z] = homes[Math.floor(R() * homes.length)];
      if (villas.some((o) => Math.hypot(o.cx - x, o.cz - z) < VILLA_APART)) continue;
      at(...toPx(x, z), 120);
    }
  }
  const villa = villas[0] || null;
  // ---- more hero buildings in place of the plain generated houses (herobuildings.js EXTRA). This comes after everything above, so the
  // Capitolio, El Balcón, the villas and the game's places keep their spots and these keep clear of them. Copies of La Esquina (with La
  // Fila along both its streets) and of La Fila at houses drawn at random (seeded: the same in every game) where the city is built up,
  // each on the corner or the straight street front nearest its house; then El Malecón butted on to every row of La Fila it fits beside;
  // then free-standing copies of El Malecón the same way
  if (data.heroes && data.houses.length) {
    const t0 = performance.now(), toPx = (x, z) => [(x - OX) / SCALE, (z - OZ) / SCALE];
    const C = 50, cell = new Map(), key = (i, j) => `${i},${j}`;
    for (const [x, z] of data.houses) { const k = key(Math.floor(x / C), Math.floor(z / C)); cell.set(k, (cell.get(k) || 0) + 1); }
    const around = (x, z) => { let n = 0; const i = Math.floor(x / C), j = Math.floor(z / C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) n += cell.get(key(i + a, j + b)) || 0; return n; };
    const dens = data.houses.map(([x, z]) => around(x, z)), cut = [...dens].sort((a, b) => b - a)[Math.floor(dens.length * TOWN)] ?? 0;
    const town = data.houses.filter((p, i) => dens[i] >= Math.max(cut, 6));
    let seed = 1972; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const warn = console.warn; console.warn = (...m) => { if (!String(m[0]).startsWith('nmworld: no ')) warn(...m); };   // most draws find no room
    const extra = [], counts = {};
    const draw = (spec) => {
      let got = 0, tries = 0;
      const pool = spec.within ? town.filter(([x, z]) => { const [px, py] = toPx(x, z); return Math.hypot(px - spec.within[0], py - spec.within[1]) < spec.within[2]; }) : town;
      for (; pool.length && got < spec.count && tries < spec.count * 10; tries++) {
        const [x, z] = pool[Math.floor(R() * pool.length)];
        if (heroes.some((o) => Math.hypot(o.cx - x, o.cz - z) < spec.near * 0.8)) continue;
        const h = { ...spec, n: spec.kind === 'row' ? `${spec.tag || ''}x${got}` : 100 + got, px: toPx(x, z), look: spec.looks[got % spec.looks.length], flip: got % 2 === 1, ownNear: true };
        const s = spec.kind === 'row' ? findFrontage(h, 140) : findCorner(h, 200);
        if (!s) continue;
        got++; extra.push(s);
        if (spec.kind !== 'row') extra.push(...attachRows(s));
      }
      counts[spec.tag ? `${spec.id} ${spec.tag}` : spec.id] = `${got}/${spec.count} in ${tries} draws`;
    };
    const inlineIds = new Set(Object.values(INLINE).map((f) => f(0, 0).id));
    EXTRA.filter((e) => !inlineIds.has(e.id)).forEach(draw);
    const inline = [...heroSites, ...extra].filter((s) => INLINE[s.hero.id]).map((s, k) => attachInline(s, k)).filter(Boolean);
    // La Celeste on a free end of the rows (INLINE2), El Malecón's new ones included
    inline.push(...[...heroSites, ...extra, ...inline].filter((s) => INLINE2[s.hero.id]).map((s, k) => attachInline(s, k, INLINE2)).filter(Boolean));
    EXTRA.filter((e) => inlineIds.has(e.id)).forEach(draw);
    console.warn = warn;
    heroSites.push(...extra, ...inline);
    console.info(`nmworld: ${town.length} of ${data.houses.length} houses are built-up town (${cut}+ round them); more hero buildings in ${(performance.now() - t0).toFixed(0)} ms:`,
      counts, `butted on to rows: ${inline.filter((s) => s.hero.id === 'building04').length} x El Malecón, ${inline.filter((s) => s.hero.id === 'building05').length} x La Celeste`, inlineWhy.length ? `(no room at ${inlineWhy.length}: ${inlineWhy.slice(0, 6).join(' | ')})` : '');
  }
  console.info('nmworld: hero buildings', HERO_SPOTS.map((h) => h.id).reduce((m, id) => ({ ...m, [id]: (m[id] || 0) + 1 }), {}),
    heroSites.reduce((m, s) => ({ ...m, [s.hero.id]: (m[s.hero.id] || 0) + 1 }), {}));
  console.info('nmworld: sites', sites.map((s) => `${s.kind} ${s.cx.toFixed(0)},${s.cz.toFixed(0)} (${s.score?.toFixed(0) ?? '-'})`).join(' · '));

  // ---- the houses (none where the game's places are), the roads and their lamps
  const collide = (x0, z0, x1, z1, h, small = false) => grid.add({ x0, z0, x1, z1, h: h + hAt((x0 + x1) / 2, (z0 + z1) / 2), small });
  const houses = buildHouses(scene, grid, data.houses, (x, z, r) => inSite(x, z, r + 1.5));
  for (const s of heroSites) houses.buildings.push(placeHero(scene, grid, s));
  for (const s of balcones) { const b = placeBuilding03(scene, grid, s); if (b) houses.buildings.push(b); }
  { // no pavement or lamp on a site: the sites (all placed by now) in a hash of 50 m cells, as the paving asks at every point of it
    const C = 50, bins = new Map();
    for (const s of sites) {
      const r = Math.hypot(s.hw, s.hd) + 1;
      for (let i = Math.floor((s.cx - r) / C); i <= Math.floor((s.cx + r) / C); i++) for (let j = Math.floor((s.cz - r) / C); j <= Math.floor((s.cz + r) / C); j++) {
        const k = (i + 1000) * 4096 + j + 1000; (bins.get(k) || bins.set(k, []).get(k)).push(s);
      }
    }
    const keepOff = (x, z) => (bins.get((Math.floor(x / C) + 1000) * 4096 + Math.floor(z / C) + 1000) || []).some((s) => {
      const dx = x - s.cx, dz = z - s.cz, lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c; return Math.abs(lx) < s.hw + 1 && Math.abs(lz) < s.hd + 1;
    });
    for (const l of lines) l.keepOff = keepOff;
  }
  const roads = buildRoads(scene, hAt, lines, collide);

  // ---- the landmarks
  const spots = landmarkSpots(H, cols, rows, S, X0, Z0, hAt, lines, idx, meta);
  spots.bridge = { A: bridge.raw[0], B: bridge.raw[1], y0: bridge.y0, y1: bridge.y1, hw: bridge.hw };
  spots.plaza = plazaAt;
  const lm = buildLandmarks(scene, grid, lines, spots);
  for (const d of lm.decks) { if (d.line) d.road = { cls: 'national', surface: 'paved' }; decks.push(d); }
  const capitolio = buildCapitolio(scene, grid, hAt, cap, capPod);
  for (const d of capitolio.decks) decks.push(d);
  houses.buildings.push(...capitolio.buildings);   // the Capitolio and the Gran Teatro

  // ---- the ground itself, streamed round the camera; the sea
  const groundMat = groundMaterial();
  const groupG = new THREE.Group(); groupG.name = 'ground'; scene.add(groupG);
  const chunks = new Map(), NCX = Math.ceil((cols - 1) / CHUNK), NCZ = Math.ceil((rows - 1) / CHUNK);
  function makeChunk(ci, cj, st) {
    const i0 = ci * CHUNK, j0 = cj * CHUNK, i1 = Math.min(i0 + CHUNK, cols - 1), j1 = Math.min(j0 + CHUNK, rows - 1);
    const is = [], js = [];
    for (let i = i0; i < i1; i += st) is.push(i); is.push(i1);
    for (let j = j0; j < j1; j += st) js.push(j); js.push(j1);
    const nx = is.length, nz = js.length, pos = [], nrm = [], ind = [];
    for (const j of js) for (const i of is) {
      pos.push(X0 + i * S, H[j * cols + i] - 0.1, Z0 + j * S);
      const dx = (Hs(i + st, j) - Hs(i - st, j)) / (2 * st * S), dz = (Hs(i, j + st) - Hs(i, j - st)) / (2 * st * S), l = Math.hypot(dx, 1, dz);
      nrm.push(-dx / l, 1 / l, -dz / l);
    }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      ind.push(a, c, b, b, c, d);
    }
    // skirts round the edge, so a coarser neighbour never shows a crack
    const edge = (list) => {
      for (let k = 0; k < list.length - 1; k++) {
        const e0 = list[k], e1 = list[k + 1], s0 = pos.length / 3;
        pos.push(pos[e0 * 3], pos[e0 * 3 + 1] - 4, pos[e0 * 3 + 2], pos[e1 * 3], pos[e1 * 3 + 1] - 4, pos[e1 * 3 + 2]);
        nrm.push(nrm[e0 * 3], nrm[e0 * 3 + 1], nrm[e0 * 3 + 2], nrm[e1 * 3], nrm[e1 * 3 + 1], nrm[e1 * 3 + 2]);
        ind.push(e0, s0, e1, e1, s0, s0 + 1, e1, s0, e0, s0 + 1, s0, e1);
      }
    };
    edge([...Array(nx).keys()]); edge([...Array(nx).keys()].map((i) => (nz - 1) * nx + i));
    edge([...Array(nz).keys()].map((j) => j * nx)); edge([...Array(nz).keys()].map((j) => j * nx + nx - 1));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setIndex(ind); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, groundMat); m.receiveShadow = true; m.name = 'ground';
    return m;
  }
  const lodFor = (d, cur) => { const k = (l) => (cur === l ? 1.1 : 1); return d < 520 * k(0) ? 1 : d < 1200 * k(1) ? 2 : 4; };
  const sea = new Sea({ color: '#3fb0b4', opacity: 0.6 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), sea.material);
  { // the sea is not drawn over solid land
    const lmask = new Uint8Array(GW * GH); for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) lmask[j * GW + i] = Hs(i, j) > 2.5 ? 255 : 0;
    const lt = new THREE.DataTexture(lmask, GW, GH, THREE.RedFormat, THREE.UnsignedByteType); lt.magFilter = lt.minFilter = THREE.LinearFilter; lt.needsUpdate = true;
    sea.setLand(lt, OX, OZ, GW * SCALE, GH * SCALE);
  }
  water.position.y = -0.2; water.renderOrder = 2; water.receiveShadow = true; scene.add(water);
  const deep = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a3a78' }));
  deep.position.y = -40; scene.add(deep);

  // ---- open ground (not a road or pavement, a house, a site, the airfield): for the trees and the grass
  const OPEN = openGround(roads, lines, houses.list, inSite, hAt, meta, X0, Z0, cols, rows, S, grid);
  const trees = plantScenery(scene, grid, hAt, OPEN, X0, Z0, (cols - 1) * S, (rows - 1) * S, [...parks, plaza], cap);
  const grassArea = grassField(scene, [], { ground: (x, z) => { const y = hAt(x, z); return y > 2.2 && OPEN(x, z) ? y : null; }, blocked: (x, z) => !!grid.pointIn(x, z) });

  // ---- the safehouse: a small two-storey house with a green door, the taxi waits in the street in front of it
  if (safe) buildSafehouse(scene, grid, safe);
  for (const s of villas) { const v = buildVilla(scene, grid, s); if (v) decks.push(...v.decks); } // each on its terrace, which is ground to stand on

  // ---- the street graph
  const graph = makeGraph(lines);
  nameStreets(lines, graph);

  // ---- the places the missions go: onto the nearest street (the safehouse: in front of its door)
  for (const [k, p] of Object.entries(ANCHOR_PX)) { const a = ANCHORS[k]; if (!a) continue; const [x, z] = PX(...p); a[0] = x; a[1] = z; }
  snapAll(graph, ANCHORS);
  if (safe) { const a = ANCHORS.safe; a[0] = safe.front[0]; a[1] = safe.front[1]; a[2] = safe.heading; }

  // ---- blocks for the map and the game: the parks, the plaza, the hospital's and the shop's plots
  const blocks = [];
  const blockOf = (s, kind, extra = {}) => {
    const poly = [[-s.hw, -s.hd], [s.hw, -s.hd], [s.hw, s.hd], [-s.hw, s.hd]].map(([u, v]) => toW(s, u, v));
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    return { kind, cx: s.cx, cz: s.cz, a: s.a, c: s.c, s: s.s, hw: s.hw, hd: s.hd, y: s.y, poly, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), fill: true, ...extra };
  };
  if (hospital) blocks.push(blockOf(hospital, 'hospital'));
  if (shop) blocks.push(blockOf(shop, 'gunshop'));
  for (const p of parks) blocks.push(blockOf(p, 'park', { name: p.name }));
  blocks.push(blockOf(plaza, 'plaza', { name: plaza.name }));

  // ---- the labels: quarters, waters, streets, the mission places
  const labels = [];
  for (const d of DISTRICTS) labels.push({ text: d.name, x: d.p[0], z: d.p[1], kind: 'district' });
  for (const [t, kp] of WATERS) { const [x, z] = K(...kp); labels.push({ text: t, x, z, kind: 'water' }); }
  for (const l of lines) if (l.name) { const m = l.pts[Math.floor(l.pts.length / 2)]; labels.push({ text: l.name, x: m[0], z: m[1], kind: 'street' }); }
  for (const [k, text] of Object.entries(ANCHOR_NAMES)) { const a = ANCHORS[k]; if (a) labels.push({ text, x: a[0], z: a[1], kind: 'poi' }); }
  for (const p of [...parks, plaza]) labels.push({ text: p.name, x: p.cx, z: p.cz, kind: 'poi' });
  if (villa) labels.push({ text: 'VILLA DEL VEDADO', x: villa.cx, z: villa.cz, kind: 'poi' });
  for (const b of capitolio.buildings) labels.push({ text: b.name, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, kind: 'poi' });

  // ---- the sky dome and the sun's disc (the clock moves them; with the photographed sky they stay hidden)
  const skyGeo = new THREE.SphereGeometry(1000, 32, 16), sc = [], top = new THREE.Color('#5e93b8'), hor = new THREE.Color('#f2d1a0'), low = new THREE.Color('#e6c79a');
  const sp = skyGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) { const y = sp.getY(i) / 1000, c = y > 0 ? hor.clone().lerp(top, Math.pow(y, 0.6)) : low; sc.push(c.r, c.g, c.b); }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1; scene.add(sky);
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(38, 32), new THREE.MeshBasicMaterial({ color: '#fff3d0', fog: false }));
  scene.add(sunDisc);
  const sunDir = new V3(-0.55, 0.35, 0.45).normalize();

  // ---- after dark: a halo round every lantern and a pool of light on the ground under it
  const streetLamps = roads.lamps;
  let lampGlow = (v) => streetLamps.setNight(v);
  if (streetLamps.bulbs.length) {
    const gc = document.createElement('canvas'); gc.width = gc.height = 128;
    const gx = gc.getContext('2d'), grad = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [s, a] of [[0, 1], [0.22, 0.6], [0.55, 0.16], [1, 0]]) grad.addColorStop(s, `rgba(255,255,255,${a})`);
    gx.fillStyle = grad; gx.fillRect(0, 0, 128, 128);
    const glowMap = new THREE.CanvasTexture(gc); glowMap.colorSpace = THREE.SRGBColorSpace;
    const bulbs = streetLamps.bulbs, M = new THREE.Matrix4();
    const poolMat = new THREE.MeshBasicMaterial({ map: glowMap, color: '#ffc470', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, bulbs.length);
    bulbs.forEach(([x, z], i) => { pools.setMatrixAt(i, M.makeScale(13, 1, 13).setPosition(x, gy(x, z) + 0.3, z)); pools.setColorAt(i, new THREE.Color(1, 1, 1)); });
    pools.frustumCulled = false; pools.renderOrder = 3; pools.visible = false; scene.add(pools);
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flatMap(([x, z, y]) => [x, y, z]), 3));
    hg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(bulbs.length * 3).fill(1), 3));
    const haloMat = new THREE.PointsMaterial({ map: glowMap, color: '#ffd08a', size: 2.6, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, vertexColors: true });
    const halos = new THREE.Points(hg, haloMat); halos.frustumCulled = false; halos.renderOrder = 3; halos.visible = false; scene.add(halos);
    lampGlow = (v) => { streetLamps.setNight(v); poolMat.opacity = 0.62 * v; haloMat.opacity = 0.95 * v; pools.visible = halos.visible = v > 0.02; };
    const hc = hg.attributes.color, gcol = new THREE.Color();
    streetLamps.onLevel = (i, g) => { pools.setColorAt(i, gcol.setRGB(g, g, g)); pools.instanceColor.needsUpdate = true; hc.setXYZ(i, g, g, g); hc.needsUpdate = true; };
  }

  // ---- the people's walks: each stretch of pavement as a thin "block" they walk up one side of and back down the other
  const walks = roads.walks.map((w) => ({ cx: w.cx, cz: w.cz, hw: w.len / 2 + 1.3, hd: 1.5, c: Math.cos(w.a), s: Math.sin(w.a), kind: 'walk' }))
    .filter((w) => hAt(w.cx, w.cz) > 0.5 && !inSite(w.cx, w.cz, 2));
  const sidewalks = new Grid(16); for (const b of roads.boxes) sidewalks.add({ ...b, h: 0, small: true });

  const city = {
    blocks, buildings: houses.buildings, sidewalks, labels, trees: [], walks,
    roads: graph.edges.map(([a, b]) => { const A = graph.nodes[a], B = graph.nodes[b], st = graph.street(a, b) || {}; return { ax: A.x, az: A.z, bx: B.x, bz: B.z, w: graph.width(a, b), style: st.style }; }),
    districts: DISTRICTS.map((d) => ({ name: d.name, poly: [[d.p[0] - 40, d.p[1] - 40], [d.p[0] + 40, d.p[1] - 40], [d.p[0] + 40, d.p[1] + 40], [d.p[0] - 40, d.p[1] + 40]] })),
    sky, sunDisc, sunDir, lamps: streetLamps.bulbs, lampMat: null, lampGlow: (v) => { lampGlow(v); capitolio.setNight(v); }, streetLamps, lampLevel: (i) => streetLamps.level(i), grass: grassArea,
    pois: [], sites: { hospital, shop, safe, parks, plaza, villa, villas, capitolio, balcones },
    update(dt, cam) {
      streetLamps.update(dt, cam);
      trees.update(dt, cam);
      sky.position.copy(cam.position);
      sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900); sunDisc.lookAt(cam.position);
    },
  };

  const island = {
    hAt, decks: decks.filter((d) => d.line && d.road) /* the bridges (the Capitolio's stair is a ramp, not one) */, deckAt, roads: [], rails: [], lakes: [], inLake: () => null, colorImg: null, water,
    roadNear: () => null,
    biome: () => ({ forest: 0, farm: 0, swamp: 0, sand: 0, cattle: 0, scrub: 0 }),
    placeName: (x, z) => districtAt(x, z),
    build() {},
    chunkCount: () => chunks.size,
    update(cam, dt, range = 1500, maxBuild = 5) {
      sea.update(dt);
      water.position.x = Math.round(cam.position.x / 100) * 100; water.position.z = Math.round(cam.position.z / 100) * 100;
      deep.position.x = cam.position.x; deep.position.z = cam.position.z;
      const span = CHUNK * S, up = Math.max(0, cam.position.y - gy(cam.position.x, cam.position.z) - 60);
      const R = range + up * 2;
      let budget = maxBuild;
      for (let cj = 0; cj < NCZ; cj++) for (let ci = 0; ci < NCX; ci++) {
        const mx = X0 + (ci + 0.5) * span - cam.position.x, mz = Z0 + (cj + 0.5) * span - cam.position.z, d = Math.hypot(mx, mz) + up * 0.5;
        const key = cj * 1000 + ci, cur = chunks.get(key);
        if (d > R + span) { if (cur && d > R + span * 3) { groupG.remove(cur.mesh); cur.mesh.geometry.dispose(); chunks.delete(key); } continue; }
        const st = lodFor(d, cur?.st);
        if (cur && cur.st === st) continue;
        if (budget <= 0 && cur) continue;
        budget--;
        const mesh = makeChunk(ci, cj, st); groupG.add(mesh);
        if (cur) { groupG.remove(cur.mesh); cur.mesh.geometry.dispose(); }
        chunks.set(key, { mesh, st });
      }
    },
  };

  /** The quarter of the city at a point (or the water it is on). */
  function districtAt(x, z) {
    if (hAt(x, z) < -1.5 && deckAt(x, z) === null) {
      let best = 'MAR CARIBE', bd = Infinity;
      for (const [t, kp] of WATERS) { const [wx, wz] = K(...kp), d = (wx - x) ** 2 + (wz - z) ** 2; if (d < bd) { bd = d; best = t; } }
      return best;
    }
    let best = 'LA HABANA', bd = Infinity;
    for (const d of DISTRICTS) { const e = (d.p[0] - x) ** 2 + (d.p[1] - z) ** 2; if (e < bd) { bd = e; best = d.name; } }
    return best;
  }

  return { city, island, graph, districtAt, lines, sites: city.sites };
}

// ---------------------------------------------------------------- the ground's look
/** The game's lawn, sand at the water's edge, deeper scrub on the slopes and grey rock where it is too steep to hold any. */
function groundMaterial() {
  const base = lawnMaterial(), lawn = base.onBeforeCompile, key = base.customProgramCacheKey;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 }); m.defines = { ...(base.defines || {}) };
  m.onBeforeCompile = function (sh, r) {
    lawn.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('diffuseColor.rgb = grassGrade( lawn );', /* glsl */ `diffuseColor.rgb = grassGrade( lawn );
      {
        float gN = texture2D( uDryMap, vWetW.xz * 0.021 ).r, gF = texture2D( uDryMap, vWetW.xz * 0.37 ).g;
        float sand = 1.0 - smoothstep( 1.4, 2.8, vWetW.y + ( gN - 0.5 ) * 2.2 );
        vec3 sandC = vec3( 0.56, 0.47, 0.31 ) * ( 0.86 + 0.24 * gF );
        diffuseColor.rgb = mix( diffuseColor.rgb, sandC, sand );
        diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.06, 1.0, 0.86 ), smoothstep( 60.0, 130.0, vWetW.y ) * 0.6 );
        vec3 gNrm = normalize( cross( dFdx( vWetW ), dFdy( vWetW ) ) );
        float slope = 1.0 - smoothstep( 0.72, 0.95, abs( gNrm.y ) );
        diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.62, 0.78, 0.55 ), slope * 0.75 );
        float bare = 1.0 - smoothstep( 0.5, 0.68, abs( gNrm.y ) + ( gN - 0.5 ) * 0.25 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.195, 0.18 ) * ( 0.75 + 0.5 * gF ), bare * 0.9 );
      }`);
  };
  m.customProgramCacheKey = function () { return 'map1972-ground|' + key.call(this); };
  return m;
}

/** Where trees and grass may grow: not on a road or its pavement, not under a house or on a site, not on the airfield. */
function openGround(roads, lines, houses, inSite, hAt, meta, X0, Z0, cols, rows, S, grid) {
  const C = 2, W = Math.ceil(((cols - 1) * S) / C), D = Math.ceil(((rows - 1) * S) / C);
  const road = new Uint8Array(W * D), house = new Uint8Array(W * D), gardens = new Uint8Array(W * D);
  const mark = (arr, x, z, r, v = 1) => {
    for (let i = Math.floor((x - r - X0) / C); i <= Math.floor((x + r - X0) / C); i++) for (let j = Math.floor((z - r - Z0) / C); j <= Math.floor((z + r - Z0) / C); j++) {
      if (i < 0 || j < 0 || i >= W || j >= D) continue;
      const cx = X0 + (i + 0.5) * C, cz = Z0 + (j + 0.5) * C;
      if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r) arr[j * W + i] = Math.max(arr[j * W + i], v);
    }
  };
  for (const l of lines) for (const [x, z] of l.pts) { mark(road, x, z, l.hw + SIDEWALK + 1, 2); mark(road, x, z, l.hw + SIDEWALK + (l.kind === 'main' ? 8 : 3), 1); }
  for (const [x, z, , w, d] of houses) { mark(house, x, z, Math.hypot(w, d) / 2 + 2.5, 1); mark(gardens, x, z, Math.hypot(w, d) / 2 + 30, 1); }
  const airport = meta.airportHeight;
  return (x, z) => {
    const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C);
    if (i < 0 || j < 0 || i >= W || j >= D) return null;
    const k = j * W + i, y = hAt(x, z);
    if (road[k] === 2 || house[k] || inSite(x, z, 1)) return null;
    if (Math.abs(y - airport) < 0.3) return null;
    return { roadside: road[k] === 1, garden: gardens[k] === 1, shore: y < 6 };
  };
}

/** Trees, palms and bushes: woods up the hills, palms along the shore and the main roads, a few in the gardens, palms round the parks. Each trunk is solid. */
function plantScenery(scene, grid, hAt, free, X0, Z0, W, D, parks, formal = null) {
  const TILE = 250;
  let s = 72; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tiles = new Map();
  const add = (kind, x, z, sc) => {
    const y = hAt(x, z), k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
    let t = tiles.get(k); if (!t) tiles.set(k, (t = { tree: [], palm: [], bush: [], cx: (Math.floor(x / TILE) + 0.5) * TILE, cz: (Math.floor(z / TILE) + 0.5) * TILE }));
    t[kind].push([x, y, z, sc, rnd() * 6.283, rnd()]);
    if (kind !== 'bush') grid.add({ x0: x - 0.3 * sc, z0: z - 0.3 * sc, x1: x + 0.3 * sc, z1: z + 0.3 * sc, h: y + 8 * sc, small: true });
  };
  for (let i = 0; i < (W * D) / 80; i++) {
    const x = X0 + rnd() * W, z = Z0 + rnd() * D;
    const y = hAt(x, z), f = free(x, z);
    if (y < 1.2 || !f || formal?.lawn(x, z)) continue;   // (the Capitolio's lawns are kept: only their own palms)
    const r = rnd();
    if (f.shore && r < 0.16) add('palm', x, z, 0.85 + rnd() * 0.35);
    else if (f.roadside && r < 0.07) add('palm', x, z, 0.95 + rnd() * 0.3);
    else if (f.garden && r < 0.06) add(rnd() < 0.55 ? 'tree' : rnd() < 0.5 ? 'palm' : 'bush', x, z, 0.7 + rnd() * 0.5);
    else if (!f.garden && y > 30 && r < 0.25 + Math.min(y / 300, 0.45)) add(rnd() < 0.75 ? 'tree' : 'bush', x, z, 0.8 + rnd() * 0.8);
    else if (!f.garden && r < 0.035) add(rnd() < 0.6 ? 'tree' : 'bush', x, z, 0.7 + rnd() * 0.7);
  }
  // the Capitolio's royal palms, in their rows
  if (formal) for (const [x, z, sc] of formal.palms) add('palm', x, z, sc * (0.95 + rnd() * 0.12));
  // the parks and the plaza: royal palms round the edge
  for (const p of parks) {
    const n = p.kind === 'plaza' ? 12 : 16;
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2, u = Math.cos(t) * (p.hw - 3), v = Math.sin(t) * (p.hd - 3);
      add('palm', p.cx + u * p.c + v * p.s, p.cz - u * p.s + v * p.c, 1 + rnd() * 0.2);
    }
  }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  const PLACE = {
    tree: (e) => [e[0], e[1] - 0.1, e[2], e[3], e[3] * (0.9 + e[5] * 0.4), e[3], e[4]],
    palm: (e) => [e[0], e[1] - 0.1, e[2], e[3], e[3], e[3], e[4]],
    bush: (e) => [e[0], e[1] - 0.05, e[2], e[3], e[3], e[3], e[4]],
  };
  const build = (t, lod) => {
    const g = new THREE.Group();
    for (const kind of ['tree', 'palm', 'bush']) {
      const list = t[kind]; if (!list.length) continue;
      for (const [geo, mat, tinted] of sceneryParts(kind, lod)) {
        const m = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((e, n) => {
          const [x, y, z, sx, sy, sz, ry] = PLACE[kind](e);
          m.setMatrixAt(n, M4.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), SC.set(sx, sy, sz)));
          if (tinted) m.setColorAt(n, C.setRGB(0.8 + ((e[4] * 7.13) % 1) * 0.26, 0.86 + ((e[4] * 3.31) % 1) * 0.2, 0.76 + ((e[4] * 5.77) % 1) * 0.22));
        });
        m.castShadow = true; m.receiveShadow = !tinted; m.customDepthMaterial = depthMaterial(mat);
        m.computeBoundingSphere(); g.add(m);
      }
    }
    return g;
  };
  const group = new THREE.Group(), list = [];
  for (const t of tiles.values()) {
    const near = build(t, 0), far = build(t, 1);
    near.visible = false; group.add(near, far);
    list.push({ t, near, far });
  }
  scene.add(group);
  return {
    group,
    update(dt, camera) {
      tickWind(dt);
      const p = camera.position;
      for (const { t, near, far } of list) {
        const d = Math.hypot(t.cx - p.x, t.cz - p.z) + Math.max(0, p.y - 300) * 0.6;
        near.visible = d < 420; far.visible = !near.visible && d < 2600;
      }
    },
  };
}

// ---------------------------------------------------------------- the landmarks' spots
function landmarkSpots(H, cols, rows, S, X0, Z0, hAt, lines, idx, meta) {
  const KM = (kp) => K(...kp), mark = (name) => MARKS.find((m) => m[0].startsWith(name))[1];
  const spots = { morro: KM(mark('Castillo')), radio: KM(mark('Torre de Radio')) };
  // the cathedral faces its nearest street
  {
    const [x, z] = KM(mark('Catedral')); let best = null, bd = Infinity;
    for (const l of lines) for (const p of l.pts) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; best = p; } }
    spots.catedral = [[x, z], best ? Math.atan2(-(best[0] - x), -(best[1] - z)) : 0];
  }
  // the airport: the levelled field round its mark, its long axis the runway's
  {
    const [mx, mz] = KM(mark('Aeropuerto')), R = 700, ah = meta.airportHeight, P = [];
    for (let z = mz - R; z <= mz + R; z += 6) for (let x = mx - R; x <= mx + R; x += 6) if (Math.abs(hAt(x, z) - ah) < 0.2) P.push([x, z]);
    if (P.length > 200) {
      let cx = 0, cz = 0; for (const [x, z] of P) { cx += x; cz += z; } cx /= P.length; cz /= P.length;
      let a = 0, b = 0, c = 0; for (const [x, z] of P) { const dx = x - cx, dz = z - cz; a += dx * dx; b += dx * dz; c += dz * dz; }
      const ang = 0.5 * Math.atan2(2 * b, a - c), ux = Math.cos(ang), uz = Math.sin(ang);
      const along = P.map(([x, z]) => (x - cx) * ux + (z - cz) * uz).sort((p, q) => p - q);
      const lo = along[Math.floor(along.length * 0.01)], hi = along[Math.floor(along.length * 0.99)], mid = (lo + hi) / 2;
      spots.airport = { cx: cx + ux * mid, cz: cz + uz * mid, ang, len: Math.min(2400, (hi - lo) * 0.92) };
    } else console.warn('nmworld: no levelled ground for the airport', P.length);
  }
  // the beach: up to three rows of umbrellas on the sand by Playa del Este
  {
    const [bx, bz] = KM(mark('Playa')), out = [];
    for (let r = 0; r <= 320 && out.length < 3; r += 12) for (let k = 0; k < 24 && out.length < 3; k++) {
      const t = (k / 24) * Math.PI * 2, x = bx + Math.cos(t) * r, z = bz + Math.sin(t) * r, h = hAt(x, z);
      if (h > 0.5 && h < 1.6 && idx.onAny(x, z) > 8 && out.every(([px, pz]) => Math.hypot(px - x, pz - z) > 80)) out.push([x, z]);
    }
    spots.beach = out;
  }
  // the harbour's piers: out from the shore below the industrial quarter
  {
    // (where, going south from the quarter, the shore comes within 260 m and deep water runs on for a pier's length past it)
    const [px] = KM(mark('Puerto')), z0 = PX(0, 400)[1], cand = [];
    for (let x = px - 420; x <= px + 420; x += 15) {
      let z = z0; while (z < z0 + 260 && hAt(x, z) > 0.2) z += 2;
      if (z >= z0 + 260 || hAt(x - 12, z) > 0.2 || hAt(x + 12, z) > 0.2) continue;
      let ok = true; for (let d = 10; d <= 120 && ok; d += 10) ok = hAt(x - 12, z + d) < -1 && hAt(x + 12, z + d) < -1 && hAt(x + 40, z + d) < -1 && hAt(x - 40, z + d) < -1;
      if (ok) cand.push([x, z0, Math.abs(x - px)]);
    }
    const out = [];
    for (const c of cand.sort((p, q) => p[2] - q[2])) if (out.length < 4 && out.every(([x]) => Math.abs(x - c[0]) >= 85)) out.push([c[0], c[1]]);
    console.info('nmworld: piers at', out.map(([x]) => Math.round(x)).join(', '));
    spots.docks = out;
  }
  return spots;
}

// ---------------------------------------------------------------- the safehouse
function buildSafehouse(scene, grid, s) {
  const g = new THREE.Group(); g.position.set(s.cx, s.y, s.cz); g.rotation.y = s.a; scene.add(g);
  const M = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y + h / 2, z); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  const w = s.hw * 2 - 2, d = s.hd * 2 - 2;
  box(w, 7.4, d, 0, -1, 0, M('#c9b48a'));                                    // the walls (a metre into the ground: it stands on a slope)
  box(w + 0.6, 0.4, d + 0.6, 0, 6.4, 0, M('#a99a78'));                          // the cornice
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2 + 0.6, 2.2, d / Math.SQRT2 + 0.6), M('#a4513a'));
  roof.position.y = 6.8 + 1.1; roof.castShadow = true; g.add(roof);
  box(1.6, 2.6, 0.12, 0, 0, d / 2 + 0.02, M('#2f6b3a'));                       // the green door, on the street side
  for (const x of [-w / 2 + 1.8, w / 2 - 1.8]) for (const y of [1, 4]) box(1.3, 1.6, 0.1, x, y, d / 2 + 0.02, M('#3a4a50'));
  for (const y of [4]) box(1.3, 1.6, 0.1, 0, y, d / 2 + 0.02, M('#3a4a50'));
  grid.add({ cx: s.cx, cz: s.cz, hx: w / 2, hz: d / 2, a: s.a, h: s.y + 7 });
}

// ---------------------------------------------------------------- the street graph
/** The traced roads as the game's street graph: a node where roads meet (ends within 3.5 m are one junction), an edge per traced stretch. */
function makeGraph(lines) {
  // a road ending on the middle of another (a T the trace left open) cuts that one there
  const segIdx = new Map(), C = 30, key = (x, z) => `${Math.floor(x / C)},${Math.floor(z / C)}`;
  lines.forEach((l, li) => l.raw.forEach((p, i) => { if (i) for (const q of [p, l.raw[i - 1]]) { const k = key(...q); (segIdx.get(k) || segIdx.set(k, []).get(k)).push([li, i]); } }));
  const inserts = lines.map(() => []);
  lines.forEach((l, li) => {
    for (const E of [l.raw[0], l.raw[l.raw.length - 1]]) {
      let best = null, bd = 4;
      const cx = Math.floor(E[0] / C), cz = Math.floor(E[1] / C), seen = new Set();
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [lj, i] of segIdx.get(`${cx + a},${cz + b}`) || []) {
        if (lj === li || seen.has(lj * 1e5 + i)) continue; seen.add(lj * 1e5 + i);
        const A = lines[lj].raw[i - 1], B = lines[lj].raw[i], ex = B[0] - A[0], ez = B[1] - A[1], L2 = ex * ex + ez * ez || 1;
        const t = ((E[0] - A[0]) * ex + (E[1] - A[1]) * ez) / L2, L = Math.sqrt(L2);
        if (t * L < 3.5 || (1 - t) * L < 3.5) continue;   // near that stretch's own ends: the node merge joins them
        const d = Math.hypot(A[0] + ex * t - E[0], A[1] + ez * t - E[1]);
        if (d < bd) { bd = d; best = [lj, i, t, [A[0] + ex * t, A[1] + ez * t]]; }
      }
      if (best) inserts[best[0]].push(best);
    }
  });
  lines.forEach((l, li) => {
    if (!inserts[li].length) return;
    inserts[li].sort((p, q) => q[1] - p[1] || q[2] - p[2]);
    for (const [, i, , P] of inserts[li]) l.raw.splice(i, 0, P);
  });

  const g = Object.create(RoadGraph.prototype);
  Object.assign(g, { segments: [], nodes: [], edges: [], cache: new Map(), info: new Map() });
  const NC = 8, cells = new Map();
  const node = (x, z) => {
    const cx = Math.floor(x / NC), cz = Math.floor(z / NC);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const id of cells.get(`${cx + a},${cz + b}`) || []) { const n = g.nodes[id]; if (Math.hypot(n.x - x, n.z - z) < 3.5) return id; }
    const id = g.nodes.length; g.nodes.push({ id, x, z, adj: [] });
    const k = `${cx},${cz}`; (cells.get(k) || cells.set(k, []).get(k)).push(id); return id;
  };
  for (const l of lines) {
    const seg = { w: l.hw * 2, style: l.kind === 'main' ? 'avenue' : 'street', name: '', line: l };
    l.seg = seg;
    let prev = node(...l.raw[0]);
    for (let i = 1; i < l.raw.length; i++) {
      const id = node(...l.raw[i]);
      if (id === prev) continue;
      const k = prev < id ? `${prev}-${id}` : `${id}-${prev}`;
      if (!g.info.has(k)) {
        const A = g.nodes[prev], B = g.nodes[id], len = Math.hypot(B.x - A.x, B.z - A.z);
        A.adj.push({ to: id, w: seg.w, len }); B.adj.push({ to: prev, w: seg.w, len }); g.edges.push([prev, id, len]); g.info.set(k, seg);
        g.segments.push({ a: [A.x, A.z], b: [B.x, B.z], w: seg.w, style: seg.style });
      }
      prev = id;
    }
  }
  console.info(`nmworld: street graph ${g.nodes.length} nodes, ${g.edges.length} edges`);
  return g;
}

/** Names for the longest roads: the main roads first, then the side streets. */
function nameStreets(lines) {
  const len = (l) => { let s = 0; for (let i = 1; i < l.raw.length; i++) s += Math.hypot(l.raw[i][0] - l.raw[i - 1][0], l.raw[i][1] - l.raw[i - 1][1]); return s; };
  const taken = new Set();   // the streets named already (the Capitolio's: nmcapitolio.js) keep their names, and nobody else gets them
  for (const l of lines) if (l.name) { l.seg.name = l.name; taken.add(l.name); }
  for (const [kind, all, min] of [['main', MAIN_NAMES, 200], ['side', SIDE_NAMES, 140]]) {
    const names = all.filter((n) => !taken.has(n));
    const L = lines.filter((l) => l.kind === kind && !l.bridge && !l.name).map((l) => [l, len(l)]).filter(([, n]) => n >= min).sort((p, q) => q[1] - p[1]);
    L.slice(0, names.length).forEach(([l], i) => { l.name = names[i]; l.seg.name = names[i]; });
  }
  const b = lines.find((l) => l.bridge); if (b) { b.name = 'PUENTE DE LA BAHÍA'; b.seg.name = b.name; }
}

/** The nearest point on a street to (x, z), with the street's heading there. */
function snapPoint(graph, x, z) {
  let best = [x, z, 0], bd = Infinity;
  for (const [i, j] of graph.edges) {
    const A = graph.nodes[i], B = graph.nodes[j], ex = B.x - A.x, ez = B.z - A.z, t = Math.max(0, Math.min(1, ((x - A.x) * ex + (z - A.z) * ez) / (ex * ex + ez * ez)));
    const px = A.x + ex * t, pz = A.z + ez * t, d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) { bd = d; best = [px, pz, Math.atan2(ex, ez)]; }
  }
  return best;
}
function snapAll(graph, anchors) { for (const a of Object.values(anchors)) { const p = snapPoint(graph, a[0], a[1]); a[0] = p[0]; a[1] = p[1]; a[2] = p[2]; } }
