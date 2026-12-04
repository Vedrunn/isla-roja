// The island: terrain streamed in chunks from the baked map images, sea, roads laid on the land and tied into the road graph.
// Havana stays flat at sea level (its own ground and streets sit on top); everything else rises and falls with the land.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ground } from './ground.js';
import { SCALE, OX, OZ, GW, GH, SEA, HM, EMAX, K, FLAT, ROADS, RAILS, LAKES, REGIONS, spline, cropAt, ellipseQ } from './islandData.js';
import { Sea } from './water.js';
import { LAND } from './world.js';
import { asphaltMaterial, highwayGeometry, buildPaintStrips } from './roads.js';
import { sceneryParts, depthMaterial } from './foliage.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const loadImg = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(`island: cannot load ${url}`)); i.src = url; });
function pixels(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, c.width, c.height).data;
}
const CH = 256;                         // terrain chunk size (m)
const CORE = { x0: -450, x1: 500, z0: -400, z1: 340 }; // the old Havana map: its own ground, harbour piers and walls rule here
// Inside the rectangle only the old city's land counts (with 45 m round it for the Malecón's sea wall and the harbour piers): the
// far shore of the harbour and the open sea are the island's own ground, with its real heights. A 4 m raster of that test.
const CC = 4, CW = Math.ceil((CORE.x1 - CORE.x0) / CC), CHn = Math.ceil((CORE.z1 - CORE.z0) / CC), coreMask = (() => {
  const m = new Uint8Array(CW * CHn), n = LAND.length, BUF = 45;
  const inside = (x, z) => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const [xi, zi] = LAND[i], [xj, zj] = LAND[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  const near = (x, z) => { for (let i = 0; i < n; i++) { const [ax, az] = LAND[i], [bx, bz] = LAND[(i + 1) % n], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez, t = l2 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0; if (Math.hypot(ax + ex * t - x, az + ez * t - z) < BUF) return true; } return false; };
  for (let j = 0; j < CHn; j++) for (let i = 0; i < CW; i++) { const x = CORE.x0 + (i + 0.5) * CC, z = CORE.z0 + (j + 0.5) * CC; m[j * CW + i] = inside(x, z) ? 2 : near(x, z) ? 1 : 0; }
  return m;
})();
const inCore = (x, z) => x > CORE.x0 && x < CORE.x1 && z > CORE.z0 && z < CORE.z1 && coreMask[Math.floor((z - CORE.z0) / CC) * CW + Math.floor((x - CORE.x0) / CC)] >= 1;
const inOldLand = (x, z) => x > CORE.x0 && x < CORE.x1 && z > CORE.z0 && z < CORE.z1 && coreMask[Math.floor((z - CORE.z0) / CC) * CW + Math.floor((x - CORE.x0) / CC)] === 2;

export async function loadIsland(base = 'assets/island/') {
  const [colorImg, heightImg, bio1Img, bio2Img, mapImg] = await Promise.all(['color', 'height', 'bio1', 'bio2', 'map'].map((n) => loadImg(`${base}${n}.png`)));
  const hp = pixels(heightImg), b1 = pixels(bio1Img), b2 = pixels(bio2Img), N = GW * GH;

  // ---- height grid: land from the elevation map, sea floor from the coast distance, cities levelled
  const HG = new Float32Array(N), SD = new Float32Array(N);
  // levelled ground: the cities sit on Havana's sea-level plane; airfields (`local`) are levelled to their own mean height
  const zones = FLAT.map((z) => { const [cx, cz] = K(...z.c), rx = z.r[0] * 1000, rz = z.r[1] * 1000; return { cx, cz, rx, rz, ca: Math.cos(z.a || 0), sa: Math.sin(z.a || 0), b: (z.blend * 1000) / Math.min(rx, rz), local: !!z.local, target: 0, sum: 0, n: 0 }; });
  const zq = (z, x, y) => { const dx = x - z.cx, dz = y - z.cz; return Math.hypot((dx * z.ca + dz * z.sa) / z.rx, (-dx * z.sa + dz * z.ca) / z.rz); }; // a flat may lie at an angle (a runway)
  for (let i = 0, y = 0; y < GH; y++) for (let x = 0; x < GW; x++, i++) {
    const o = i * 4, e = (((hp[o] << 8) | hp[o + 1]) / 65535) * EMAX, sd = hp[o + 2] / 2 - 64; SD[i] = sd;
    let h;
    if (sd > 0) h = SEA + 1.6 * ss(0, 5, sd) + e * HM;
    else { const dm = -sd * SCALE; h = SEA - Math.min(70, dm * 0.06 + (dm / 400) ** 2 * 30); }
    HG[i] = h;
  }
  const zoneQ = (z, x, y) => zq(z, OX + (x + 0.5) * SCALE, OZ + (y + 0.5) * SCALE);
  for (const z of zones) {
    const R = Math.max(z.rx, z.rz) * (1 + z.b), x0 = Math.max(0, Math.floor((z.cx - R - OX) / SCALE)), x1 = Math.min(GW - 1, Math.ceil((z.cx + R - OX) / SCALE)), y0 = Math.max(0, Math.floor((z.cz - R - OZ) / SCALE)), y1 = Math.min(GH - 1, Math.ceil((z.cz + R - OZ) / SCALE));
    Object.assign(z, { x0, x1, y0, y1 });
    if (z.local) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (zoneQ(z, x, y) < 1 && SD[y * GW + x] > 0) { z.sum += HG[y * GW + x]; z.n++; } z.target = z.n ? z.sum / z.n : 0; }
  }
  for (const z of zones) for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) {
    const i = y * GW + x, sd = SD[i]; if (sd <= 0) continue;
    const w = 1 - ss(1, 1 + z.b, zoneQ(z, x, y)); if (w <= 0) continue;
    HG[i] += ((z.local ? Math.max(z.target, SEA + 1) : SEA + (-0.04 - SEA) * ss(0, 3, sd)) - HG[i]) * w;
  }
  const hAt = (x, z) => {
    const px = (x - OX) / SCALE - 0.5, pz = (z - OZ) / SCALE - 0.5, ix = Math.floor(px), iz = Math.floor(pz), fx = px - ix, fz = pz - iz;
    if (ix < 0 || iz < 0 || ix >= GW - 1 || iz >= GH - 1) return SEA - 45;
    const i = iz * GW + ix;
    return (HG[i] * (1 - fx) + HG[i + 1] * fx) * (1 - fz) + (HG[i + GW] * (1 - fx) + HG[i + GW + 1] * fx) * fz;
  };

  // ---- roads and railways: splines through the design points, profile smoothed and grade-limited, carved into the land.
  // A bridge span keeps a straight deck between its ends and leaves the ground under it alone.
  const nearestIdx = (pts, p) => { let b = 0, bd = Infinity; pts.forEach((q, k) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; b = k; } }); return b; };
  // pins: Map(point index -> height) that the profile must pass through (level crossings and junctions)
  const lay = (r, { grade, smooth }, pins = new Map()) => {
    const pts = r.ptsXZ || spline(r.m ? r.pts : r.pts.map(([kx, kz]) => K(kx, kz)), 3);
    const raw = pts.map(([x, z]) => (inCore(x, z) ? 0 : Math.max(-0.04, hAt(x, z)))), bridge = new Uint8Array(pts.length);
    for (const [a, b] of r.bridges || []) {
      const ia = nearestIdx(pts, K(...a)), ib = nearestIdx(pts, K(...b)), lo = Math.min(ia, ib), hi = Math.max(ia, ib);
      for (let k = lo; k <= hi; k++) { const t = (k - lo) / Math.max(1, hi - lo); bridge[k] = 1; raw[k] = raw[lo] + (raw[hi] - raw[lo]) * t + (r.rise || 0) * Math.sin(Math.PI * t); }
    }
    let hs = raw.map((_, i) => { let s = 0, c = 0; for (let k = -smooth; k <= smooth; k++) { const j = i + k; if (j >= 0 && j < raw.length && bridge[j] === bridge[i]) { s += raw[j]; c++; } } return s / c; }); // the road and a deck are smoothed apart
    for (let k = 0; k < hs.length; k++) if (bridge[k]) hs[k] = raw[k]; // a deck keeps its own shape: smoothing would lift its ends off the road
    for (const [k, h] of pins) hs[k] = h;
    const G = grade * 3; // over a 3 m step
    for (let i = 1; i < hs.length; i++) if (!pins.has(i)) hs[i] = clamp(hs[i], hs[i - 1] - G, hs[i - 1] + G);
    for (let i = hs.length - 2; i >= 0; i--) if (!pins.has(i)) hs[i] = clamp(hs[i], hs[i + 1] - G, hs[i + 1] + G);
    if (r.deck) hs = hs.map(() => 0.05); // the causeway across the harbour mouth stays at the Havana plane
    return { ...r, ptsXZ: pts, pts, hs, bridge };
  };
  // a point hash over lines' centre points, for crossings and junctions
  const lineHash = (lines) => {
    const cells = new Map(), C = 24, key = (cx, cz) => cx * 100003 + cz;
    return {
      add(li) { lines[li].pts.forEach((p, i) => { const k = key(Math.floor(p[0] / C), Math.floor(p[1] / C)); let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(li, i); }); },
      near(x, z, R, skip = -1) {
        let best = null, bd = R * R;
        for (let cx = Math.floor((x - R) / C); cx <= Math.floor((x + R) / C); cx++) for (let cz = Math.floor((z - R) / C); cz <= Math.floor((z + R) / C); cz++) {
          const l = cells.get(key(cx, cz)); if (!l) continue;
          for (let n = 0; n < l.length; n += 2) { if (l[n] === skip) continue; const q = lines[l[n]].pts[l[n + 1]], d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < bd) { bd = d; best = [l[n], l[n + 1], Math.sqrt(d)]; } }
        }
        return best;
      },
    };
  };
  // where a line crosses those in a hash: one hit per crossing, at its closest pair of points
  const crossingsOf = (A, H, self = -1) => {
    const out = []; let run = null;
    A.pts.forEach((p, i) => {
      const h = H.near(p[0], p[1], 2.6, self);
      if (h && (!run || run.li === h[0])) { if (!run) run = { li: h[0], best: null }; if (!run.best || h[2] < run.best.d) run.best = { i, j: h[1], d: h[2] }; return; }
      if (run) { out.push({ li: run.li, ...run.best }); run = null; }
      if (h) run = { li: h[0], best: { i, j: h[1], d: h[2] } };
    });
    if (run) out.push({ li: run.li, ...run.best });
    return out;
  };
  const ROADOPT = { grade: 0.1, smooth: 14 };
  const rails = RAILS.map((r) => ({ ...lay(r, { grade: r.gauge === 'narrow' ? 0.04 : 0.025, smooth: 24 }), w: r.gauge === 'narrow' ? 3.2 : 4.4, crossings: [] }));
  for (const rl of rails) rl.cross = new Uint8Array(rl.pts.length);
  const railH = lineHash(rails); rails.forEach((_, i) => railH.add(i));
  // roads in order, each one final before the next: a road takes the height of a railway where it crosses it (a level crossing),
  // and of an earlier road where they cross or where one ends on the other; there they share a node in the road graph too
  const roads = ROADS.map((r) => ({ ...lay(r, ROADOPT), joins: [], endAt: [null, null] }));
  const roadH = lineHash(roads);
  roads.forEach((A, ai) => {
    if (A.deck) { roadH.add(ai); return; }
    const pins = new Map(), pin = (i, h, m) => { for (let k = Math.max(0, i - m); k <= Math.min(A.pts.length - 1, i + m); k++) pins.set(k, h); };
    for (const c of crossingsOf(A, railH)) {
      const B = rails[c.li]; if (A.bridge[c.i] || B.bridge[c.j]) continue; // over or under it
      pin(c.i, B.hs[c.j], Math.ceil((B.w / 2 + 5) / 3));
      const m = Math.ceil((A.w / 2 + 1.5) / 3); for (let k = Math.max(0, c.j - m); k <= Math.min(B.pts.length - 1, c.j + m); k++) B.cross[k] = 1;
      B.crossings.push({ j: c.j, road: A, i: c.i });
    }
    for (const c of crossingsOf(A, roadH)) {
      const B = roads[c.li]; if (B.deck || A.bridge[c.i] || B.bridge[c.j]) continue;
      if (c.i < 5 || c.i > A.pts.length - 6) continue; // an end: handled as a junction below
      pin(c.i, B.hs[c.j], Math.ceil((B.w / 2 + 4) / 3));
      const x = (A.pts[c.i][0] + B.pts[c.j][0]) / 2, z = (A.pts[c.i][1] + B.pts[c.j][1]) / 2;
      A.joins.push({ i: c.i, x, z }); B.joins.push({ i: c.j, x, z });
    }
    [0, A.pts.length - 1].forEach((e, side) => { // this road ends on an earlier one
      const h = roadH.near(A.pts[e][0], A.pts[e][1], 15); if (!h) return;
      const B = roads[h[0]]; if (B.deck || B.bridge[h[1]]) return;
      pin(e, B.hs[h[1]], 4); A.endAt[side] = [B.pts[h[1]][0], B.pts[h[1]][1]]; B.joins.push({ i: h[1], x: B.pts[h[1]][0], z: B.pts[h[1]][1] });
    });
    roads.forEach((B, bi) => { // an earlier road ends on this one
      if (bi >= ai || B.deck) return;
      [0, B.pts.length - 1].forEach((e, side) => {
        if (B.endAt[side]) return;
        const j = nearestIdx(A.pts, B.pts[e]), d = Math.hypot(A.pts[j][0] - B.pts[e][0], A.pts[j][1] - B.pts[e][1]);
        if (d > 15 || A.bridge[j] || j < 2 || j > A.pts.length - 3) return;
        pin(j, B.hs[e], Math.ceil((B.w / 2 + 4) / 3)); B.endAt[side] = [A.pts[j][0], A.pts[j][1]]; A.joins.push({ i: j, x: A.pts[j][0], z: A.pts[j][1] });
      });
    });
    if (pins.size) Object.assign(A, lay(A, ROADOPT, pins));
    roadH.add(ai);
  });
  const roadNear = new Uint8Array(N);
  {
    const bestD = new Float32Array(N).fill(1e9), roadH = new Float32Array(N), roadW = new Float32Array(N);
    for (const r of [...roads, ...rails]) {
      if (r.deck) continue;
      const hw = r.w / 2, R = hw + 10;
      r.pts.forEach(([x, z], k) => {
        if (r.bridge[k]) return;
        const [px, pz] = [(x - OX) / SCALE, (z - OZ) / SCALE], rr = R / SCALE + 1;
        for (let iz = Math.max(0, Math.floor(pz - rr)); iz <= Math.min(GH - 1, Math.ceil(pz + rr)); iz++) for (let ix = Math.max(0, Math.floor(px - rr)); ix <= Math.min(GW - 1, Math.ceil(px + rr)); ix++) {
          const d = Math.hypot((ix + 0.5 - px) * SCALE, (iz + 0.5 - pz) * SCALE), i = iz * GW + ix;
          if (d < R && d < bestD[i]) { bestD[i] = d; roadH[i] = r.hs[k]; roadW[i] = hw; }
        }
      });
    }
    for (let i = 0; i < N; i++) if (bestD[i] < 1e8 && SD[i] > 1) HG[i] += (roadH[i] - HG[i]) * (1 - ss(roadW[i] + 1.5, roadW[i] + 10, bestD[i]));
    for (let i = 0; i < N; i++) if (bestD[i] < roadW[i] + 9) roadNear[i] = 1;
  }
  // bridge decks: the ground under a car on a bridge is the deck, not the gorge or the water
  const decks = [];
  for (const r of [...roads, ...rails]) {
    let k = 0;
    while (k < r.pts.length) {
      if (!r.bridge[k]) { k++; continue; }
      const a = Math.max(0, k - 1); while (k < r.pts.length && r.bridge[k]) k++; const b = Math.min(r.pts.length - 1, k);
      const pts = r.pts.slice(a, b + 1), hs = r.hs.slice(a, b + 1), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), m = r.w / 2 + 1;
      decks.push({ road: r, pts, hs, hw: r.w / 2, rail: !!r.gauge, x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, z0: Math.min(...zs) - m, z1: Math.max(...zs) + m });
    }
  }
  const deckAt = (x, z) => {
    for (const d of decks) {
      if (d.rail || x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) continue;
      for (let i = 0; i < d.pts.length - 1; i++) {
        const [ax, az] = d.pts[i], [bx, bz] = d.pts[i + 1], ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
        if (Math.hypot(ax + ex * t - x, az + ez * t - z) < d.hw + 0.4) return d.hs[i] + (d.hs[i + 1] - d.hs[i]) * t + 0.07;
      }
    }
    return null;
  };
  // the reservoir: its water stands at its own level, over the ground that is lower than it and joined to its middle (flood fill on
  // an 8 m grid, so the valley below the dam stays dry)
  const LC = 8;
  const lakes = LAKES.map((l) => {
    const y = SEA + 1.6 + l.level, e = { c: K(...l.c), r: [l.r[0] * 1000, l.r[1] * 1000], a: l.a }, R = Math.max(...e.r) * 1.5;
    const x0 = e.c[0] - R, z0 = e.c[1] - R, n = Math.ceil((2 * R) / LC), mask = new Uint8Array(n * n);
    const wet = (i, j) => { const x = x0 + (i + 0.5) * LC, z = z0 + (j + 0.5) * LC; return ellipseQ(e, x, z) < 1.45 && hAt(x, z) < y - 0.05; };
    const st = [[n >> 1, n >> 1]];
    while (st.length) {
      const [i, j] = st.pop(); if (i < 0 || j < 0 || i >= n || j >= n || mask[j * n + i] || !wet(i, j)) continue;
      mask[j * n + i] = 1; st.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
    }
    return { ...l, y, e, x0, z0, n, mask, at: (x, z) => { const i = Math.floor((x - x0) / LC), j = Math.floor((z - z0) / LC); return i >= 0 && j >= 0 && i < n && j < n && mask[j * n + i] === 1; } };
  });
  const inLake = (x, z) => lakes.find((l) => l.at(x, z) && hAt(x, z) < l.y - 0.45);

  // ---- the ground hook: heights, slopes, water. The old Havana map keeps its flat, walled ground.
  const gy = (x, z) => { const d = decks.length ? deckAt(x, z) : null; if (inCore(x, z)) return d !== null && d > -1 ? d : 0; const h = hAt(x, z); return d !== null && d > h - 1 ? d : h; };
  ground.set({
    y: gy,
    gx: (x, z) => (inCore(x, z) ? 0 : (gy(x + 2, z) - gy(x - 2, z)) / 4),
    gz: (x, z) => (inCore(x, z) ? 0 : (gy(x, z + 2) - gy(x, z - 2)) / 4),
    blocked: (x, z) => !inCore(x, z) && deckAt(x, z) === null && (hAt(x, z) < SEA - 0.45 || !!inLake(x, z)),
    /** Solid ground to build on: the old city's own land, or a point more than one grid cell (about 5 m) in from the shore. */
    land: (x, z) => { if (inOldLand(x, z)) return true; const ix = Math.floor((x - OX) / SCALE), iz = Math.floor((z - OZ) / SCALE); return ix >= 0 && iz >= 0 && ix < GW && iz < GH && SD[iz * GW + ix] > 1 && !inLake(x, z); },
  });

  const island = {
    hAt, HG, SD, roads, rails, decks, deckAt, lakes, inLake, LC, CH, roadNear, zones,
    /** Bio-region weights (0-1) at a point: forest, farmland, swamp, sand, cattle, scrub/red earth. */
    biome(x, z) {
      const ix = clamp(Math.floor((x - OX) / SCALE), 0, GW - 1), iz = clamp(Math.floor((z - OZ) / SCALE), 0, GH - 1), o = (iz * GW + ix) * 4;
      return { forest: b1[o] / 255, farm: b1[o + 1] / 255, swamp: b1[o + 2] / 255, sand: b2[o] / 255, cattle: b2[o + 1] / 255, scrub: b2[o + 2] / 255 };
    },
    colorImg, mapImg,
    /** What the HUD calls a spot out in the country: the nearest named region within 1.3 km, else the open country. */
    placeName(x, z) {
      if (!inCore(x, z) && hAt(x, z) < SEA - 1.5) return 'CARIBBEAN SEA';
      let best = null, bd = 1300 * 1300;
      for (const [name, kp] of REGIONS) { const [rx, rz] = K(...kp), d = (rx - x) ** 2 + (rz - z) ** 2; if (d < bd) { bd = d; best = name; } }
      return best || 'CAMPO CUBANO';
    },
  };
  island.build = (scene, grid, graph, city) => buildIsland(island, scene, grid, graph, city);
  return island;
}

// ---------------------------------------------------------------- scene
function noiseTex(size, seed) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), im = g.createImageData(size, size);
  let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const base = new Float32Array(size * size); for (let i = 0; i < base.length; i++) base[i] = r();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { // a few blurred octaves, tileable
    let v = 0, a = 0.5;
    for (const [st, w] of [[1, 0.35], [3, 0.35], [9, 0.3]]) { let t = 0, n = 0; for (let k = -st; k <= st; k += Math.max(1, st >> 1)) for (let m = -st; m <= st; m += Math.max(1, st >> 1)) { t += base[((y + k + size) % size) * size + ((x + m + size) % size)]; n++; } v += (t / n) * w; }
    const o = (y * size + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = clamp(Math.round(v * 255 * 1.15 - 18), 0, 255); im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// ---------------------------------------------------------------- highways: junctions, wear and paint
/**
 * busy(road, i): does point i of a highway lie on a town's street or across another highway? Tested against the street graph as it is
 * before the highways join it (Havana and the towns) and every other highway's centre line, through a 40 m grid.
 */
function junctionTest(roads, graph) {
  const C = 40, cells = new Map(), key = (cx, cz) => cx * 65536 + cz;
  const put = (s, margin) => {
    for (let cx = Math.floor((Math.min(s.ax, s.bx) - margin) / C); cx <= Math.floor((Math.max(s.ax, s.bx) + margin) / C); cx++)
      for (let cz = Math.floor((Math.min(s.az, s.bz) - margin) / C); cz <= Math.floor((Math.max(s.az, s.bz) + margin) / C); cz++) {
        const k = key(cx, cz); let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(s);
      }
  };
  const N = graph.nodes;
  for (const [a, b] of graph.edges) {
    const A = N[a], B = N[b]; if (A.rural || B.rural) continue;
    const hw = graph.width(a, b) / 2; put({ ax: A.x, az: A.z, bx: B.x, bz: B.z, hw, road: null }, hw + 11);
  }
  for (const r of roads) for (let i = 0; i < r.pts.length - 1; i++) put({ ax: r.pts[i][0], az: r.pts[i][1], bx: r.pts[i + 1][0], bz: r.pts[i + 1][1], hw: r.w / 2, road: r }, r.w / 2 + 11);
  return (r, i) => {
    const [x, z] = r.pts[i], list = cells.get(key(Math.floor(x / C), Math.floor(z / C))); if (!list) return false;
    for (const s of list) {
      if (s.road === r) continue;
      const ex = s.bx - s.ax, ez = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * ex + (z - s.az) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(s.ax + ex * t - x, s.az + ez * t - z) < s.hw + r.w / 2 + 1) return true;
    }
    return false;
  };
}

/** Lane wear along a highway: 1 on the open road, 0 at a junction, eased in over 9 m either side of it. */
function laneWear(P, busy) {
  const n = P.length, d = new Float32Array(n).fill(1e9), step = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]);
  for (let i = 0; i < n; i++) if (busy(i)) d[i] = 0;
  for (let i = 1; i < n; i++) d[i] = Math.min(d[i], d[i - 1] + step(i, i - 1));
  for (let i = n - 2; i >= 0; i--) d[i] = Math.min(d[i], d[i + 1] + step(i, i + 1));
  return Array.from(d, (v) => Math.min(1, v / 9));
}

/**
 * A highway's paint, as strips for roads.js: white edge lines, and down the middle a dashed white line (3 m on, 6 m off) or, on the
 * divided highways, a double yellow one. Only on the open road (where the lane wear is full), each point lying on the ribbon's surface.
 */
function highwayPaint(P, hw, yAt, k, divided) {
  const n = P.length, acc = [0], NX = [], NZ = [], YL = [], YR = [], out = [];
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    NX.push(-dz / l); NZ.push(dx / l);
    if (i) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    YL.push(yAt(P[i][0] + NX[i] * hw, P[i][1] + NZ[i] * hw)); YR.push(yAt(P[i][0] - NX[i] * hw, P[i][1] - NZ[i] * hw)); // the ribbon's two edges
  }
  // a point `lat` metres left of the centre line, between points i and i + 1 (t 0..1), on the straight line from edge to edge
  const at = (i, t, lat) => {
    const j = Math.min(n - 1, i + 1), f = (A) => A[i] + (A[j] - A[i]) * t, nx = f(NX), nz = f(NZ), nl = Math.hypot(nx, nz) || 1;
    const x = P[i][0] + (P[j][0] - P[i][0]) * t, z = P[i][1] + (P[j][1] - P[i][1]) * t, yl = f(YL), yr = f(YR);
    return [x + (nx / nl) * lat, yr + (yl - yr) * (lat + hw) / (2 * hw) + 0.008, z + (nz / nl) * lat];
  };
  const atS = (s, lat, i0) => { let i = i0; while (i < n - 2 && acc[i + 1] < s) i++; const L = acc[i + 1] - acc[i] || 1; return at(i, Math.max(0, Math.min(1, (s - acc[i]) / L)), lat); };
  const WHITE = '#ebe5d2', YELLOW = '#d9b54a', PIECE = 40; // points per strip (so the camera can skip the far ones)
  for (let i0 = 0; i0 < n; ) {
    if (k[i0] < 0.999) { i0++; continue; }
    let i1 = i0; while (i1 + 1 < n && k[i1 + 1] >= 0.999) i1++;
    if (i1 > i0) {
      for (let a = i0; a < i1; a += PIECE) {
        const b = Math.min(i1, a + PIECE), solid = (lat, width, color) => { const pts = []; for (let i = a; i <= b; i++) pts.push(at(i, 0, lat)); out.push({ pts, width, color }); };
        solid(hw - 0.35, 0.14, WHITE); solid(-(hw - 0.35), 0.14, WHITE);
        if (divided) { solid(0.13, 0.1, YELLOW); solid(-0.13, 0.1, YELLOW); }
      }
      if (!divided) for (let s = Math.ceil(acc[i0] / 9) * 9; s < acc[i1] - 0.5; s += 9) {
        const e = Math.min(s + 3, acc[i1]); let i = i0; while (i < i1 && acc[i + 1] <= s) i++;
        const pts = [atS(s, 0, i)]; for (let j = i + 1; j <= i1 && acc[j] < e; j++) pts.push(at(j, 0, 0)); pts.push(atS(e, 0, i));
        out.push({ pts, width: 0.13, color: WHITE });
      }
    }
    i0 = i1 + 1;
  }
  return out;
}

// ---------------------------------------------------------------- swept shapes: dirt tracks, railways, bridges
/**
 * A cross-section of [lat, dy] points (left to right) swept along a line P at heights ys. uv: u across the section (0..1), v the
 * distance along over vScale. skip(i): leave point i out (the shape breaks there).
 */
function sweep(P, ys, section, vScale = 1, skip = null) {
  const pos = [], uv = [], idx = [], ns = section.length, u0 = section[0][0], u1 = section[ns - 1][0];
  let acc = 0, prev = -1;
  for (let i = 0; i < P.length; i++) {
    if (i) acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (skip && skip(i)) { prev = -1; continue; }
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    const base = pos.length / 3;
    for (const [lat, dy] of section) { pos.push(P[i][0] + nx * lat, ys[i] + dy, P[i][1] + nz * lat); uv.push((lat - u0) / (u1 - u0 || 1), acc / vScale); }
    if (prev >= 0) for (let k = 0; k < ns - 1; k++) { const p0 = prev + k, p1 = base + k; idx.push(p0, p0 + 1, p1, p1, p0 + 1, p1 + 1); }
    prev = base;
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
/** A box from a to b ([x, y, z]), w wide and h high across it. */
function beam(a, b, w, h) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 0.01;
  const g = new THREE.BoxGeometry(w, h, L), m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(dx, dy, dz), Math.abs(dy) > L * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
  g.applyMatrix4(m); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return g.index ? g.toNonIndexed() : g;
}
/** Canvas textures: a dirt track (wheel ruts, grass at the edges) and railway ballast with its sleepers, tiled along the line. */
function trackTexture(kind) {
  const W = 64, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  let sd = kind === 'dirt' ? 11 : 23; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  if (kind === 'dirt') {
    g.fillStyle = '#9c6b45'; g.fillRect(0, 0, W, H);
    for (const u of [0.3, 0.7]) { const gr = g.createLinearGradient((u - 0.09) * W, 0, (u + 0.09) * W, 0); gr.addColorStop(0, 'rgba(70,40,22,0)'); gr.addColorStop(0.5, 'rgba(70,40,22,0.45)'); gr.addColorStop(1, 'rgba(70,40,22,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
    { const gr = g.createLinearGradient(0, 0, W * 0.5, 0); gr.addColorStop(0.42, 'rgba(160,120,80,0)'); gr.addColorStop(0.5, 'rgba(176,138,96,0.5)'); gr.addColorStop(0.58, 'rgba(160,120,80,0)'); g.fillStyle = gr; g.fillRect(W * 0.25, 0, W * 0.5, H); }
    for (let k = 0; k < 900; k++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(60,36,20,${0.15 + r() * 0.2})` : `rgba(205,170,120,${0.15 + r() * 0.2})`; g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2); }
    for (let k = 0; k < 260; k++) { const u = r() < 0.5 ? r() * 0.12 : 1 - r() * 0.12; g.fillStyle = `rgba(${70 + r() * 30},${100 + r() * 40},${40 + r() * 20},${0.6 + r() * 0.3})`; g.fillRect(u * W, r() * H, 2, 2 + r() * 4); }
  } else {
    g.fillStyle = '#7a7268'; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 2200; k++) { const v = 90 + r() * 90; g.fillStyle = `rgb(${v},${v * 0.95},${v * 0.88})`; g.fillRect(r() * W, r() * H, 1 + r() * 1.5, 1 + r() * 1.5); }
    const s0 = kind === 'narrow' ? 0.16 : 0.13, s1 = 1 - s0; // sleepers: dark oiled wood, one per tile
    g.fillStyle = '#3e2f24'; g.fillRect(s0 * W, H * 0.12, (s1 - s0) * W, H * 0.4);
    for (let k = 0; k < 80; k++) { g.fillStyle = `rgba(20,14,10,${0.3 * r()})`; g.fillRect(s0 * W + r() * (s1 - s0) * W, H * 0.12 + r() * H * 0.4, 3 + r() * 6, 1); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function buildIsland(isl, scene, grid, graph, city) {
  const { hAt, zones } = isl;
  const zq = (zn, x, z) => { const dx = x - zn.cx, dz = z - zn.cz; return Math.hypot((dx * zn.ca + dz * zn.sa) / zn.rx, (-dx * zn.sa + dz * zn.ca) / zn.rz); };
  // ---- terrain material: the baked albedo, lit by the game's sun, with fine detail breaking up the 5 m pixels near the camera
  const albedo = new THREE.Texture(isl.colorImg); albedo.colorSpace = THREE.SRGBColorSpace; albedo.anisotropy = 8; albedo.flipY = false; albedo.generateMipmaps = true;
  albedo.minFilter = THREE.LinearMipmapLinearFilter; albedo.magFilter = THREE.LinearFilter; albedo.needsUpdate = true;
  const detail = noiseTex(128, 77);
  const mat = new THREE.MeshStandardMaterial({ map: albedo, roughness: 0.96, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detail };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ;\nuniform sampler2D detailMap;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dn = texture2D(detailMap, vXZ * 0.115).r * 0.6 + texture2D(detailMap, vXZ * 0.0165).r * 0.4;
        float fd = smoothstep(700.0, 90.0, length(vViewPosition));
        diffuseColor.rgb *= mix(1.0, 0.7 + 0.62 * dn, fd);`);
  };

  // ---- streamed terrain chunks
  const group = new THREE.Group(); scene.add(group);
  const cx0 = Math.floor(OX / CH), cx1 = Math.floor((OX + GW * SCALE) / CH), cz0 = Math.floor(OZ / CH), cz1 = Math.floor((OZ + GH * SCALE) / CH);
  const idxCache = {};
  const indexFor = (n) => idxCache[n] ||= (() => {
    const w = n + 1, idx = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i, b = (j + 1) * w + i, c = j * w + i + 1, d = (j + 1) * w + i + 1; idx.push(a, b, c, b, d, c); }
    const sk = w * w; // skirts: a strip dropped under each border so that two detail levels never leave a crack
    const edge = (list) => { for (let k = 0; k < n; k++) { const a = list[k], b = list[k + 1], a2 = sk + a2i.get(a), b2 = sk + a2i.get(b); idx.push(a, a2, b, b, a2, b2); } };
    const a2i = new Map(); let m = 0;
    const border = [Array.from({ length: w }, (_, i) => i), Array.from({ length: w }, (_, i) => n * w + i), Array.from({ length: w }, (_, j) => j * w), Array.from({ length: w }, (_, j) => j * w + n)];
    for (const list of border) for (const v of list) if (!a2i.has(v)) a2i.set(v, m++);
    for (const list of border) edge(list);
    return { idx: new Uint32Array(idx), skirtOrder: [...a2i.keys()] };
  })();
  function makeChunk(ix, iz, lod) {
    const n = [32, 16, 8][lod], w = n + 1, step = CH / n, x0 = ix * CH, z0 = iz * CH, { idx, skirtOrder } = indexFor(n);
    const V = w * w + skirtOrder.length, pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), uv = new Float32Array(V * 2);
    const put = (k, x, z, y, ny) => {
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      const hx = (hAt(x + 4, z) - hAt(x - 4, z)) / 8, hz = (hAt(x, z + 4) - hAt(x, z - 4)) / 8, l = Math.hypot(hx, 1, hz);
      nor[k * 3] = -hx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = -hz / l;
      uv[k * 2] = (x - OX) / (SCALE * GW); uv[k * 2 + 1] = (z - OZ) / (SCALE * GH);
    };
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const x = x0 + i * step, z = z0 + j * step; put(j * w + i, x, z, hAt(x, z)); }
    skirtOrder.forEach((v, s) => { const k = w * w + s; put(k, pos[v * 3], pos[v * 3 + 2], pos[v * 3 + 1] - 7); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
  }
  const chunks = new Map(); // key -> { mesh, lod, scen }
  const lodFor = (d, cur) => { const k = cur === undefined ? 1 : 1.12; return d < 780 * (cur === 0 ? k : 1) ? 0 : d < 1750 * (cur === 1 ? k : 1) ? 1 : 2; };

  // ---- scenery per chunk: forest, palms, mangroves and farmhouses, scattered by the baked biome weights (deterministic per chunk)
  const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
  const merge = (...gs) => mergeGeometries(gs);
  const GEO = {
    house: merge(paint(new THREE.BoxGeometry(5.2, 2.6, 4).translate(0, 1.3, 0), '#e9d8a6'), paint(new THREE.ConeGeometry(4.6, 1.9, 4).rotateY(Math.PI / 4).translate(0, 3.5, 0), '#a88c4c')),
    // a tobacco curing barn (casa de tabaco): tall plank walls under a steep thatched gable
    barn: merge(paint(new THREE.BoxGeometry(11, 3.4, 6).translate(0, 1.7, 0), '#7b5b3c'), paint(new THREE.CylinderGeometry(4, 4, 11.8, 3, 1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1.15, 1).translate(0, 3.4 + 2.3, 0), '#9a8657')),
    // a cow: body, neck and head, four legs (the instance colour gives the coat)
    cow: merge(paint(new THREE.BoxGeometry(1.7, 0.85, 0.62).translate(0, 1.05, 0), '#ffffff'), paint(new THREE.BoxGeometry(0.5, 0.42, 0.36).translate(1.05, 1.32, 0), '#ffffff'),
      ...[[0.62, 0.22], [0.62, -0.22], [-0.62, 0.22], [-0.62, -0.22]].map(([x, z]) => paint(new THREE.BoxGeometry(0.16, 0.66, 0.16).translate(x, 0.33, z), '#e6e0d6'))),
  };
  const SM = { house: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }) };
  const COATS = ['#2a2522', '#f1ece2', '#8a5a36', '#c9a477', '#3b2a20', '#e8e0d0'];
  const WALLS = ['#e8a598', '#f2c46d', '#7fc8c0', '#e9d8a6', '#9fc5a8', '#f0e2c8', '#86b3c9'];
  const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3(), YA = new THREE.Vector3(0, 1, 0), C3 = new THREE.Color();
  const inZone = (x, z) => zones.some((zn) => zq(zn, x, z) < 1.08);
  function makeScenery(ix, iz, lod) {
    let seed = (ix * 73856093) ^ (iz * 19349663) ^ 0x9e3779b9;
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const L = { tree: [], palm: [], bush: [], house: [], barn: [], cow: [] }, x0 = ix * CH, z0 = iz * CH, tries = lod === 0 ? 1100 : 380, dens = lod === 0 ? 1 : 2.2;
    for (let k = 0; k < tries; k++) {
      const x = x0 + rnd() * CH, z = z0 + rnd() * CH, px = Math.floor((x - OX) / SCALE), pz = Math.floor((z - OZ) / SCALE);
      if (px < 1 || pz < 1 || px >= GW - 1 || pz >= GH - 1) continue;
      const i = pz * GW + px, y = hAt(x, z);
      if (y < SEA + 0.5 || isl.roadNear[i] || inZone(x, z) || isl.inLake(x, z)) continue;
      const b = isl.biome(x, z), r = rnd();
      // what the land is farmed for (islandData AGRI): each crop has its own look
      const crop = cropAt(x / 1000, z / 1000), ct = crop.w > 0.3 && b.swamp < 0.4 ? crop.type : null;
      if (ct === 'cane' || ct === 'rice') { // open fields: a royal palm here and there, a farmstead
        if (r < 0.007 * dens) L.palm.push([x, y, z, 1.0 + rnd() * 0.35, rnd() * 6]); else if (r < 0.0095 * dens && (lod === 0 || rnd() < 0.5)) L.house.push([x, y, z, 1 + rnd() * 0.4, rnd() * 3.14, rnd()]);
        continue;
      }
      if (ct === 'tobacco') { // low fields under the curing barns, palms along the edges
        if (r < 0.011 * dens) L.barn.push([x, y, z, 0.9 + rnd() * 0.25, rnd() * 3.14]); else if (r < 0.022 * dens) L.palm.push([x, y, z, 0.95 + rnd() * 0.3, rnd() * 6]); else if (r < 0.026 * dens) L.house.push([x, y, z, 1, rnd() * 3.14, rnd()]);
        continue;
      }
      if (ct === 'citrus') { // orchards: small round trees in rows 7 m apart
        if (r < 0.4 * dens) { const gx = Math.round(x / 7) * 7, gz = Math.round(z / 7) * 7; L.tree.push([gx, hAt(gx, gz), gz, 0.36 + rnd() * 0.08, rnd() * 6, 0.1]); }
        continue;
      }
      if (ct === 'banana') { if (r < 0.32 * dens) L.bush.push([x, y, z, 1.35 + rnd() * 0.5, rnd() * 6]); else if (r < 0.34 * dens) L.palm.push([x, y, z, 0.9, rnd() * 6]); continue; }
      if (ct === 'coconut') { if (r < 0.34 * dens) L.palm.push([x, y, z, 0.9 + rnd() * 0.4, rnd() * 6]); continue; }
      if (ct === 'coffee') { // shade-grown: bushes under a thin canopy
        if (r < 0.3 * dens) L.bush.push([x, y, z, 0.55 + rnd() * 0.2, rnd() * 6]); else if (r < 0.48 * dens) L.tree.push([x, y, z, 0.9 + rnd() * 0.6, rnd() * 6, rnd()]);
        continue;
      }
      if (ct === 'cattle' || ct === 'dairy') { // pasture: cattle, a lone ceiba or palm
        if (r < 0.02 * dens && lod === 0) L.cow.push([x, y, z, 0.95 + rnd() * 0.15, rnd() * 6.28, rnd()]); else if (r < 0.028 * dens) L.tree.push([x, y, z, 0.9 + rnd() * 0.7, rnd() * 6, rnd()]); else if (r < 0.033 * dens) L.palm.push([x, y, z, 1, rnd() * 6]);
        continue;
      }
      if (ct === 'mine' || ct === 'dry') { if (r < 0.05 * dens) L.bush.push([x, y, z, 0.5 + rnd() * 0.4, rnd() * 6]); continue; }
      if (b.swamp > 0.4 && r < 0.5 * b.swamp) L.bush.push([x, y, z, 0.8 + rnd() * 0.9, rnd() * 6]);
      else if (b.forest > 0.25 && r < 0.62 * b.forest * dens) L.tree.push([x, y, z, 0.8 + rnd() * 0.8, rnd() * 6, rnd()]);
      else if (b.sand > 0.35 && r < 0.2) L.palm.push([x, y, z, 0.85 + rnd() * 0.35, rnd() * 6]);
      else if (b.farm > 0.3 && r < 0.045 * dens) { if (rnd() < 0.7) L.palm.push([x, y, z, 0.9 + rnd() * 0.4, rnd() * 6]); else if (lod === 0 || rnd() < 0.5) L.house.push([x, y, z, 1 + rnd() * 0.4, rnd() * 3.14, rnd()]); }
      else if (b.forest < 0.25 && b.farm < 0.3 && r < 0.03) L.tree.push([x, y, z, 0.7 + rnd() * 0.8, rnd() * 6, rnd()]);
    }
    const g = new THREE.Group(), cast = lod === 0;
    const inst = (geo, mat, list, place, color) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((e, n) => { const [x, y, z, sx, sy, sz, ry] = place(e); m.setMatrixAt(n, M4.compose(V3.set(x, y, z), Q4.setFromAxisAngle(YA, ry), S3.set(sx, sy, sz))); if (color) m.setColorAt(n, C3.set(color(e))); });
      m.castShadow = cast; m.frustumCulled = true; g.add(m); return m;
    };
    // trees, palms and bushes (foliage.js): bark and leaf-card or frond crowns near, simpler shapes further off; all of them move in the
    // wind, their shadows too, and each crown takes its own shade of green
    const plant = (kind, list, place) => {
      if (!list.length) return;
      for (const [geo, mat, tinted] of sceneryParts(kind, lod)) {
        const m = inst(geo, mat, list, place);
        m.customDepthMaterial = depthMaterial(mat); m.receiveShadow = !tinted;
        if (tinted) list.forEach((e, n) => m.setColorAt(n, C3.setRGB(0.8 + ((e[4] * 7.13) % 1) * 0.26, 0.86 + ((e[4] * 3.31) % 1) * 0.2, 0.76 + ((e[4] * 5.77) % 1) * 0.22)));
      }
    };
    plant('tree', L.tree, (e) => [e[0], e[1] - 0.1, e[2], e[3], e[3] * (0.9 + e[5] * 0.4), e[3], e[4]]);
    plant('palm', L.palm, (e) => [e[0], e[1] - 0.1, e[2], e[3], e[3], e[3], e[4]]);
    plant('bush', L.bush, (e) => [e[0], e[1] - 0.05, e[2], e[3], e[3], e[3], e[4]]);
    inst(GEO.house, SM.house, L.house, (e) => [e[0], e[1], e[2], e[3], e[3], e[3], e[4]], (e) => WALLS[(e[5] * WALLS.length) | 0]);
    inst(GEO.barn, SM.house, L.barn, (e) => [e[0], e[1] - 0.1, e[2], e[3], e[3], e[3], e[4]]);
    inst(GEO.cow, SM.house, L.cow, (e) => [e[0], e[1], e[2], e[3], e[3], e[3], e[4]], (e) => COATS[(e[5] * COATS.length) | 0]);
    return g;
  }

  // ---- sea: a see-through plane over the baked sea floor (water.js: moving waves, the sky mirrored towards the horizon, the sun's glitter),
  // and a deep dark floor under everything
  const sea = new Sea({ color: '#3fb0b4', opacity: 0.6 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), sea.material);
  { // the sea is not drawn over solid land (more than four grid cells, about 21 m, in from the shore)
    const lm = new Uint8Array(GW * GH); for (let i = 0; i < lm.length; i++) lm[i] = isl.SD[i] > 4 ? 255 : 0;
    const lt = new THREE.DataTexture(lm, GW, GH, THREE.RedFormat, THREE.UnsignedByteType); lt.magFilter = lt.minFilter = THREE.LinearFilter; lt.needsUpdate = true;
    sea.setLand(lt, OX, OZ, GW * SCALE, GH * SCALE);
  }
  water.position.y = SEA - 0.4; water.renderOrder = 2; scene.add(water); // a little under the shoreline: a wet-sand strip, and no z-fighting far off
  const deep = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a3a78' }));
  deep.position.y = -72; scene.add(deep);

  // ---- roads: ribbons of the streets' asphalt (roads.js) that follow the carved land, their paint, and the road graph the traffic drives on
  // Where a highway runs into a town's streets or across another highway it is plain asphalt: no lane wear, no lines over the junction.
  const busy = junctionTest(isl.roads, graph);
  const strips = [];
  const surfY = (x, z) => { const h = hAt(x, z), d = isl.deckAt(x, z); return d !== null && d > h - 1 ? d - 0.07 : h; }; // the land, or a bridge deck
  const dirtMat = new THREE.MeshStandardMaterial({ map: trackTexture('dirt'), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  for (const r of isl.roads) {
    const hw = r.w / 2, P = r.pts, yAt = (x, z) => (r.deck ? 0 : surfY(x, z)) + 0.07;
    if (r.surface === 'dirt') { // a dirt track: a ribbon of beaten earth with wheel ruts, its edges sinking into the grass, no paint
      const g = sweep(P, P.map(([x, z]) => surfY(x, z)), [[-hw - 0.7, -0.12], [-hw, 0.05], [hw, 0.05], [hw + 0.7, -0.12]], 9);
      if (g) { const m = new THREE.Mesh(g, dirtMat); m.receiveShadow = true; m.name = 'track'; scene.add(m); }
      continue;
    }
    const k = laneWear(P, (i) => busy(r, i));
    const g = highwayGeometry(P, hw, yAt, (i) => k[i]);
    if (g) { const m = new THREE.Mesh(g, asphaltMaterial()); m.receiveShadow = true; m.name = 'highway'; scene.add(m); }
    strips.push(...highwayPaint(P, hw, yAt, k, r.w >= 14));
  }
  // joints: where one highway (or a bridge deck) ends at the start of another at an angle, each ribbon stops square to its own line and leaves
  // a wedge of grass on the outside of the bend. A short mitred piece of plain asphalt over the meeting point closes it.
  const ends = [];
  for (const r of isl.roads) if (r.surface !== 'dirt' && r.pts.length > 1) { const P = r.pts, n = P.length; ends.push([P[0], P[1], r, -1], [P[n - 1], P[n - 2], r, 1]); }
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
    const [p, pa, a] = ends[i], [q, qb, b] = ends[j];
    if (a === b || Math.hypot(p[0] - q[0], p[1] - q[1]) > 3) continue;
    let ux = p[0] - pa[0], uz = p[1] - pa[1], vx = qb[0] - q[0], vz = qb[1] - q[1]; // in along a, out along b
    const lu = Math.hypot(ux, uz) || 1, lv = Math.hypot(vx, vz) || 1; ux /= lu; uz /= lu; vx /= lv; vz /= lv;
    const cos = ux * vx + uz * vz; if (cos > 0.985 || cos < -0.2) continue; // straight on (no wedge) or doubling back (not a joint)
    const hw = Math.max(a.w, b.w) / 2 / Math.sqrt((1 + cos) / 2), J = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], s = Math.min(a.w, b.w) / 2;
    const yJ = (x, z) => (a.deck || b.deck ? 0 : surfY(x, z)) + 0.074;
    const g = highwayGeometry([[J[0] - ux * s, J[1] - uz * s], J, [J[0] + vx * s, J[1] + vz * s]], hw, yJ, () => 0);
    if (g) { const m = new THREE.Mesh(g, asphaltMaterial()); m.receiveShadow = true; m.name = 'highway-joint'; scene.add(m); }
  }
  buildPaintStrips(scene, strips);

  // ---- bridges: a concrete deck with parapets on piers for a road, an iron truss for a railway
  const concrete = new THREE.MeshStandardMaterial({ color: '#c4bcab', roughness: 0.92 });
  const iron = new THREE.MeshStandardMaterial({ color: '#46494a', roughness: 0.6, metalness: 0.45 });
  for (const d of isl.decks) {
    const P = d.pts, ys = d.hs, hw = d.hw, cg = [], ig = [];
    const s1 = sweep(P, ys, [[-hw - 0.5, 0.06], [-hw - 0.5, -1.3], [hw + 0.5, -1.3], [hw + 0.5, 0.06]]); if (s1) cg.push(s1.toNonIndexed());
    if (!d.rail) for (const sg of [-1, 1]) { const s = sweep(P, ys, sg < 0 ? [[-hw - 0.5, 0.0], [-hw - 0.5, 1.05], [-hw - 0.15, 1.05], [-hw - 0.15, 0.0]] : [[hw + 0.15, 0.0], [hw + 0.15, 1.05], [hw + 0.5, 1.05], [hw + 0.5, 0.0]]); if (s) cg.push(s.toNonIndexed()); }
    // piers about every 24 m, down to the floor of the gorge or the river bed
    let acc = 0, next = 12;
    for (let i = 1; i < P.length; i++) {
      acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      if (acc < next || i >= P.length - 2) continue; next += 24;
      const [x, z] = P[i], a = P[i - 1], dx = x - a[0], dz = z - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, top = ys[i] - 1.3, bot = Math.min(hAt(x, z), top) - 3;
      if (top - bot < 1) continue;
      cg.push(beam([x - nx * (hw - 0.6), top, z - nz * (hw - 0.6)], [x - nx * (hw - 0.6), bot, z - nz * (hw - 0.6)], 1.4, 1.4), beam([x + nx * (hw - 0.6), top, z + nz * (hw - 0.6)], [x + nx * (hw - 0.6), bot, z + nz * (hw - 0.6)], 1.4, 1.4));
      cg.push(beam([x - nx * (hw + 0.3), top - 0.5, z - nz * (hw + 0.3)], [x + nx * (hw + 0.3), top - 0.5, z + nz * (hw + 0.3)], 1.2, 1.0));
    }
    if (d.rail) { // a Warren truss either side: top and bottom chords, diagonals every 5 m
      const side = (sg) => P.map(([x, z], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [x - (dz / l) * sg * (hw + 0.2), z + (dx / l) * sg * (hw + 0.2)]; });
      for (const sg of [-1, 1]) {
        const S = side(sg); let a2 = 0, nx2 = 0, up = false, prev = null;
        for (let i = 0; i < S.length; i++) {
          if (i) a2 += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]);
          if (i && i < S.length - 1 && a2 < nx2) continue; nx2 = a2 + 5;
          const p = [S[i][0], ys[i] + (up ? 4.6 : 0.1), S[i][1]];
          if (prev) ig.push(beam(prev, p, 0.25, 0.25));
          ig.push(beam([S[i][0], ys[i] + 0.1, S[i][1]], [S[i][0], ys[i] + 4.6, S[i][1]], 0.2, 0.2));
          prev = p; up = !up;
        }
        for (const hy of [0.1, 4.6]) { const s = sweep(S, ys, [[-0.18, hy - 0.18], [-0.18, hy + 0.18], [0.18, hy + 0.18], [0.18, hy - 0.18]]); if (s) ig.push(s.toNonIndexed()); }
      }
      for (let i = 0; i < P.length; i += 4) { const [x, z] = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l; ig.push(beam([x - nx * (hw + 0.2), ys[i] + 4.6, z - nz * (hw + 0.2)], [x + nx * (hw + 0.2), ys[i] + 4.6, z + nz * (hw + 0.2)], 0.18, 0.18)); }
    }
    const clean = (gs) => gs.map((g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); return g; });
    if (cg.length) { const m = new THREE.Mesh(mergeGeometries(clean(cg)), concrete); m.castShadow = m.receiveShadow = true; m.name = 'bridge'; scene.add(m); }
    if (ig.length) { const m = new THREE.Mesh(mergeGeometries(clean(ig)), iron); m.castShadow = true; m.name = 'truss'; scene.add(m); }
  }

  // ---- railways: ballast with sleepers, two steel rails, level crossings flush with the road, crossbuck signs, and on the electric
  // line the catenary: poles every 50 m and the contact wire
  const steel = new THREE.MeshStandardMaterial({ color: '#7d756c', roughness: 0.38, metalness: 0.7 });
  const ballastMat = { std: new THREE.MeshStandardMaterial({ map: trackTexture('std'), roughness: 1 }), narrow: new THREE.MeshStandardMaterial({ map: trackTexture('narrow'), roughness: 1 }) };
  const signGeo = mergeGeometries([beam([0, 0, 0], [0, 2.9, 0], 0.1, 0.1), ...[0.62, -0.62].map((a) => { const g = new THREE.BoxGeometry(1.25, 0.2, 0.04).rotateZ(a).translate(0, 2.5, 0.07); return g.toNonIndexed(); })].map((g) => { g.deleteAttribute('uv'); return g; }));
  const signMat = new THREE.MeshStandardMaterial({ color: '#ece6da', roughness: 0.7 }), signs = [];
  const poles = [], wires = [];
  for (const rl of isl.rails) {
    const P = rl.pts, narrow = rl.gauge === 'narrow', hw = rl.w / 2, gw = narrow ? 0.46 : 0.72, top = narrow ? 0.18 : 0.22;
    const ys = P.map(([x, z], i) => (rl.bridge[i] ? rl.hs[i] + 0.25 : Math.max(hAt(x, z), rl.hs[i] - 0.3)));
    const crossY = P.map(([x, z]) => hAt(x, z) + 0.07); // at a level crossing the rails lie in the road
    const bal = sweep(P, ys, [[-hw, -0.3], [-hw + 0.55, top - 0.04], [hw - 0.55, top - 0.04], [hw, -0.3]], narrow ? 0.55 : 0.65, (i) => rl.cross[i]);
    if (bal) { const m = new THREE.Mesh(bal, ballastMat[narrow ? 'narrow' : 'std']); m.receiveShadow = true; m.name = 'railway'; scene.add(m); }
    for (const g of [-gw, gw]) {
      const s = sweep(P, ys, [[g - 0.035, top - 0.05], [g - 0.035, top + 0.13], [g + 0.035, top + 0.13], [g + 0.035, top - 0.05]], 4, (i) => rl.cross[i]);
      if (s) { const m = new THREE.Mesh(s, steel); m.castShadow = true; m.name = 'rail'; scene.add(m); }
      const c = sweep(P, crossY, [[g - 0.04, 0.012], [g + 0.04, 0.012]], 4, (i) => !rl.cross[i]);
      if (c) scene.add(new THREE.Mesh(c, steel));
    }
    for (const c of rl.crossings) { // a crossbuck at each corner of the crossing, facing the road
      const R = c.road, ri = c.i, a = R.pts[Math.max(0, ri - 1)], b = R.pts[Math.min(R.pts.length - 1, ri + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
      for (const along of [-1, 1]) {
        const off = (hw + 2.5) * along, lat = (R.w / 2 + 1.2) * -along, x = R.pts[ri][0] + ux * off - uz * lat, z = R.pts[ri][1] + uz * off + ux * lat;
        signs.push([x, hAt(x, z), z, Math.atan2(ux * along, uz * along)]);
      }
    }
    if (rl.electric) {
      let acc = 0, next = 0;
      for (let i = 0; i < P.length; i++) {
        if (i) acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
        if (acc < next) continue; next = acc + 50;
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, y = ys[i];
        const bx = P[i][0] + nx * (hw + 1.1), bz = P[i][1] + nz * (hw + 1.1);
        poles.push(beam([bx, hAt(bx, bz) - 0.5, bz], [bx, y + 6.6, bz], 0.26, 0.26), beam([bx, y + 6.3, bz], [P[i][0] - nx * 0.4, y + 6.3, P[i][1] - nz * 0.4], 0.12, 0.12), beam([P[i][0], y + 6.3, P[i][1]], [P[i][0], y + 5.7, P[i][1]], 0.05, 0.05));
      }
      const w = sweep(P, ys, [[-0.02, 5.68], [-0.02, 5.72], [0.02, 5.72], [0.02, 5.68]]); if (w) wires.push(w.toNonIndexed());
    }
  }
  if (signs.length) {
    const m = new THREE.InstancedMesh(signGeo, signMat, signs.length);
    signs.forEach(([x, y, z, ry], n) => m.setMatrixAt(n, M4.compose(V3.set(x, y, z), Q4.setFromAxisAngle(YA, ry), S3.set(1, 1, 1)))); m.castShadow = true; scene.add(m);
  }
  if (poles.length) { const g = mergeGeometries([...poles, ...wires].map((g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; })); const m = new THREE.Mesh(g, iron); m.castShadow = true; m.name = 'catenary'; scene.add(m); }

  // ---- the reservoir: its own water at its own level, over the flooded cells (one cell more all round, tucked under the shore)
  const lakeSeas = [];
  for (const l of isl.lakes) {
    const pos = [], uv = [], idx = [], n = l.n, LC = isl.LC, on = (i, j) => i >= 0 && j >= 0 && i < n && j < n && l.mask[j * n + i];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!(on(i, j) || on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1))) continue;
      const x = l.x0 + i * LC, z = l.z0 + j * LC, b = pos.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { pos.push(x + u * LC, 0, z + v * LC); uv.push((x + u * LC) / 40, (z + v * LC) / 40); }
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); g.computeBoundingSphere();
    const ls = new Sea({ color: '#3d8a7c', opacity: 0.78 }), m = new THREE.Mesh(g, ls.material);
    m.position.y = l.y; m.renderOrder = 2; m.name = 'lake'; scene.add(m); lakeSeas.push(ls);
  }
  const links = (a, b) => { const ax = a[0], az = a[1]; return Math.hypot(b[0] - ax, b[1] - az); };
  const addNode = (x, z) => {
    for (const n of graph.nodes) if (Math.abs(n.x - x) < 2.5 && Math.abs(n.z - z) < 2.5) return n;
    const n = { id: graph.nodes.length, x, z, adj: [], rural: true }; graph.nodes.push(n); return n;
  };
  const link = (a, b, w, st) => {
    if (a === b || a.adj.some((e) => e.to === b.id)) return;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    a.adj.push({ to: b.id, w, len }); b.adj.push({ to: a.id, w, len }); graph.edges.push([a.id, b.id, len]);
    graph.info.set(a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`, st);
  };
  const cityNode = (x, z, within = 40) => { // the nearest street junction of a town, if it is close
    let best = null, bd = within * within;
    for (const n of graph.nodes) if (!n.rural) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  };
  // a road that ends beside a town street (not at a crossing of it) is tied to the street there: the street is split for it
  const streetAt = (x, z, maxD) => {
    let best = null;
    for (let k = 0; k < graph.edges.length; k++) {
      const [a, b] = graph.edges[k], A = graph.nodes[a], B = graph.nodes[b]; if (A.rural || B.rural) continue;
      const ex = B.x - A.x, ez = B.z - A.z, l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - A.x) * ex + (z - A.z) * ez) / l2)), d = Math.hypot(A.x + ex * t - x, A.z + ez * t - z);
      if (d < maxD && (!best || d < best.d)) best = { d, k, A, B, t, x: A.x + ex * t, z: A.z + ez * t };
    }
    if (!best) return null;
    const { A, B, t, k } = best, L = Math.hypot(B.x - A.x, B.z - A.z);
    if (t * L < 6) return A; if ((1 - t) * L < 6) return B;
    const key = (p, q) => (p < q ? p + "-" + q : q + "-" + p), st = graph.info.get(key(A.id, B.id)), w = A.adj.find((e) => e.to === B.id)?.w || 8;
    graph.edges.splice(k, 1); A.adj = A.adj.filter((e) => e.to !== B.id); B.adj = B.adj.filter((e) => e.to !== A.id); graph.info.delete(key(A.id, B.id));
    const n = { id: graph.nodes.length, x: best.x, z: best.z, adj: [] }; graph.nodes.push(n);
    link(A, n, w, st); link(n, B, w, st);
    return n;
  };
  for (const r of isl.roads) {
    const w = r.w, P = r.pts, st = { style: 'road', name: r.name, w, owner: 'island' };
    // graph: a node about every 70 m, the ends tied to Havana's streets where they meet them
    // and where it crosses another road or ends on one, a node shared with it (junctions found in loadIsland)
    const J = new Map(r.joins.map((j) => [j.i, j]));
    let prev = null, last = 0;
    P.forEach((p, i) => {
      const end = i === 0 ? 0 : i === P.length - 1 ? 1 : -1;
      if (end < 0 && !J.has(i) && i - last < 23) return;
      if (end < 0 && !J.has(i) && P.length - 1 - i < 8) return; // no stub just before the end
      last = i;
      let n = null;
      if (J.has(i)) n = addNode(J.get(i).x, J.get(i).z);
      else if (end >= 0 && r.endAt[end]) n = addNode(...r.endAt[end]);
      else if (end >= 0) n = cityNode(p[0], p[1], 8) || streetAt(p[0], p[1], 14) || cityNode(p[0], p[1]);
      n ||= addNode(p[0], p[1]);
      if (prev) link(prev, n, w, st);
      prev = n;
    });
  }
  // a highway that brushes a town's streets joins them (nodes within 30 m)
  for (const n of graph.nodes.filter((q) => q.rural)) {
    let best = null, bd = 30 * 30;
    for (const c of graph.nodes) if (!c.rural) { const d = (c.x - n.x) ** 2 + (c.z - n.z) ** 2; if (d < bd) { bd = d; best = c; } }
    if (best) link(n, best, n.adj[0]?.w || 9, { style: 'road', name: 'ACCESS', w: n.adj[0]?.w || 9, owner: 'island' });
  }
  graph.cache.clear();

  // ---- per frame: stream the terrain round the camera, keep the sea under it
  isl.update = (cam, dt, range = 1500, maxBuild = 5) => {
    sea.update(dt); for (const ls of lakeSeas) ls.update(dt);
    water.position.x = Math.round(cam.position.x / 100) * 100; water.position.z = Math.round(cam.position.z / 100) * 100; deep.position.x = cam.position.x; deep.position.z = cam.position.z;
    const R = Math.ceil(range / CH) + 1, ccx = Math.floor(cam.position.x / CH), ccz = Math.floor(cam.position.z / CH);
    let budget = maxBuild;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const ix = ccx + dx, iz = ccz + dz; if (ix < cx0 || ix > cx1 || iz < cz0 || iz > cz1) continue;
      const mx = (ix + 0.5) * CH - cam.position.x, mz = (iz + 0.5) * CH - cam.position.z, d = Math.hypot(mx, mz); if (d > range + CH) continue;
      const key = ix * 4096 + iz, cur = chunks.get(key), lod = lodFor(d, cur?.lod);
      if (!cur || (cur.lod !== lod && budget > 0)) {
        if (budget <= 0) continue; budget--;
        if (cur) { group.remove(cur.mesh); cur.mesh.geometry.dispose(); if (cur.scen) { group.remove(cur.scen); cur.scen.traverse((o) => o.dispose?.()); } }
        const mesh = makeChunk(ix, iz, lod); group.add(mesh);
        const scen = lod < 2 ? makeScenery(ix, iz, lod) : null; if (scen) group.add(scen);
        chunks.set(key, { mesh, lod, scen });
      }
    }
    for (const [key, c] of chunks) { // drop what fell far behind
      const ix = Math.floor(key / 4096 + 0.5), iz = key - ix * 4096, d = Math.hypot((ix + 0.5) * CH - cam.position.x, (iz + 0.5) * CH - cam.position.z);
      if (d > range + CH * 3) { group.remove(c.mesh); c.mesh.geometry.dispose(); if (c.scen) { group.remove(c.scen); c.scen.traverse((o) => o.dispose?.()); } chunks.delete(key); }
    }
  };
  isl.chunkCount = () => chunks.size;
  isl.water = water;
  return isl;
}
