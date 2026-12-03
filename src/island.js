// The island: terrain streamed in chunks from the baked map images, sea, roads laid on the land and tied into the road graph.
// Havana stays flat at sea level (its own ground and streets sit on top); everything else rises and falls with the land.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ground } from './ground.js';
import { SCALE, OX, OZ, GW, GH, SEA, HM, EMAX, K, FLAT, ROADS, REGIONS } from './islandData.js';
import { RIVER, RIVER_W, BRIDGES, onBridge, riverDist } from './world.js';
import { Sea } from './water.js';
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
const inCore = (x, z) => x > CORE.x0 && x < CORE.x1 && z > CORE.z0 && z < CORE.z1;

export async function loadIsland(base = 'assets/island/') {
  const [colorImg, heightImg, bio1Img, bio2Img, mapImg] = await Promise.all(['color', 'height', 'bio1', 'bio2', 'map'].map((n) => loadImg(`${base}${n}.png`)));
  const hp = pixels(heightImg), b1 = pixels(bio1Img), b2 = pixels(bio2Img), N = GW * GH;

  // ---- height grid: land from the elevation map, sea floor from the coast distance, cities levelled
  const HG = new Float32Array(N), SD = new Float32Array(N);
  const zones = FLAT.map((z) => { const [cx, cz] = K(...z.c), k = z.c[0] > 4.3 ? 0.86 : 1; return { cx, cz, rx: z.r[0] * 1000 * k, rz: z.r[1] * 1000, b: (z.blend * 1000) / Math.min(z.r[0] * 1000 * k, z.r[1] * 1000) }; });
  for (let i = 0, y = 0; y < GH; y++) for (let x = 0; x < GW; x++, i++) {
    const o = i * 4, e = (((hp[o] << 8) | hp[o + 1]) / 65535) * EMAX, sd = hp[o + 2] / 2 - 64; SD[i] = sd;
    let h;
    if (sd > 0) h = SEA + 1.6 * ss(0, 5, sd) + e * HM;
    else { const dm = -sd * SCALE; h = SEA - Math.min(70, dm * 0.06 + (dm / 400) ** 2 * 30); }
    if (sd > 0) {
      const wx = OX + (x + 0.5) * SCALE, wz = OZ + (y + 0.5) * SCALE; let w = 0;
      for (const z of zones) { const q = Math.hypot((wx - z.cx) / z.rx, (wz - z.cz) / z.rz); w = Math.max(w, 1 - ss(1, 1 + z.b, q)); }
      if (w > 0) h += (SEA + (-0.04 - SEA) * ss(0, 3, sd) - h) * w;
    }
    HG[i] = h;
  }
  // the Río Almendares (world.js): a channel between stone quays, its bed under the sea's level so the water shows in it
  const RV = new Uint8Array(N); // the pixels near the river: there the ground is the quays' (flat), not the coarse carved grid
  {
    const half = RIVER_W / 2, bed = SEA - 2.8;
    for (let k = 0; k < RIVER.length - 1; k++) {
      const [ax, az] = RIVER[k], [bx, bz] = RIVER[k + 1], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1, R = half + 8;
      const px0 = Math.floor((Math.min(ax, bx) - R - OX) / SCALE), px1 = Math.ceil((Math.max(ax, bx) + R - OX) / SCALE);
      const pz0 = Math.floor((Math.min(az, bz) - R - OZ) / SCALE), pz1 = Math.ceil((Math.max(az, bz) + R - OZ) / SCALE);
      for (let iz = Math.max(0, pz0); iz <= Math.min(GH - 1, pz1); iz++) for (let ix = Math.max(0, px0); ix <= Math.min(GW - 1, px1); ix++) {
        const wx = OX + (ix + 0.5) * SCALE, wz = OZ + (iz + 0.5) * SCALE, t = Math.max(0, Math.min(1, ((wx - ax) * ex + (wz - az) * ez) / l2));
        const d = Math.hypot(ax + ex * t - wx, az + ez * t - wz), i = iz * GW + ix;
        if (d < half + 1) HG[i] = Math.min(HG[i], bed + (d > half - 3 ? (d - half + 3) * 0.35 : 0));
        if (d < half + 12 && SD[i] > 0) RV[i] = 1;
      }
    }
  }
  const hAt = (x, z) => {
    const px = (x - OX) / SCALE - 0.5, pz = (z - OZ) / SCALE - 0.5, ix = Math.floor(px), iz = Math.floor(pz), fx = px - ix, fz = pz - iz;
    if (ix < 0 || iz < 0 || ix >= GW - 1 || iz >= GH - 1) return SEA - 45;
    const i = iz * GW + ix;
    return (HG[i] * (1 - fx) + HG[i + 1] * fx) * (1 - fz) + (HG[i + GW] * (1 - fx) + HG[i + GW + 1] * fx) * fz;
  };

  // ---- roads: splines through the concept points, profile smoothed and grade-limited, carved into the land
  const spline = (pts, step) => {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t, f = (a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3);
        out.push([f(0), f(1)]);
      }
    }
    out.push(pts[pts.length - 1].slice()); return out;
  };
  const roads = ROADS.map((r) => {
    const pts = spline(r.m ? r.pts : r.pts.map(([kx, kz]) => K(kx, kz)), 3);
    const raw = pts.map(([x, z]) => Math.max(-0.04, hAt(x, z)));
    let hs = raw.map((_, i) => { let s = 0, c = 0; for (let k = -14; k <= 14; k++) { const j = i + k; if (j >= 0 && j < raw.length) { s += raw[j]; c++; } } return s / c; });
    const G = 0.1 * 3; // 10% grade over a 3 m step
    for (let i = 1; i < hs.length; i++) hs[i] = clamp(hs[i], hs[i - 1] - G, hs[i - 1] + G);
    for (let i = hs.length - 2; i >= 0; i--) hs[i] = clamp(hs[i], hs[i + 1] - G, hs[i + 1] + G);
    if (r.deck) hs = hs.map(() => 0.05); // the causeway across the harbour mouth stays at the Havana plane
    return { ...r, pts, hs };
  });
  const roadNear = new Uint8Array(N);
  {
    const bestD = new Float32Array(N).fill(1e9), roadH = new Float32Array(N), roadW = new Float32Array(N);
    for (const r of roads) {
      if (r.deck) continue;
      const hw = r.w / 2, R = hw + 10;
      r.pts.forEach(([x, z], k) => {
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

  // ---- the ground hook: heights, slopes, water. The old Havana map keeps its flat, walled ground; a bridge's deck is street level.
  const nearRiver = (x, z) => { const ix = Math.floor((x - OX) / SCALE), iz = Math.floor((z - OZ) / SCALE); return ix >= 0 && iz >= 0 && ix < GW && iz < GH && RV[iz * GW + ix] === 1; };
  const flat = (x, z) => inCore(x, z) || (BRIDGES.length && onBridge(x, z)) || (nearRiver(x, z) && riverDist(x, z) > RIVER_W / 2 + 0.2);
  const gy = (x, z) => (flat(x, z) ? 0 : hAt(x, z));
  ground.set({
    y: gy,
    gx: (x, z) => (flat(x, z) ? 0 : (hAt(x + 2, z) - hAt(x - 2, z)) / 4),
    gz: (x, z) => (flat(x, z) ? 0 : (hAt(x, z + 2) - hAt(x, z - 2)) / 4),
    blocked: (x, z) => !flat(x, z) && hAt(x, z) < SEA - 0.45,
  });

  const island = {
    hAt, HG, SD, roads, CH, roadNear, zones,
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

function buildIsland(isl, scene, grid, graph, city) {
  const { hAt, zones } = isl;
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
  };
  const SM = { house: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }) };
  const WALLS = ['#e8a598', '#f2c46d', '#7fc8c0', '#e9d8a6', '#9fc5a8', '#f0e2c8', '#86b3c9'];
  const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3(), YA = new THREE.Vector3(0, 1, 0), C3 = new THREE.Color();
  const inZone = (x, z) => zones.some((zn) => Math.hypot((x - zn.cx) / zn.rx, (z - zn.cz) / zn.rz) < 1.08);
  function makeScenery(ix, iz, lod) {
    let seed = (ix * 73856093) ^ (iz * 19349663) ^ 0x9e3779b9;
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const L = { tree: [], palm: [], bush: [], house: [] }, x0 = ix * CH, z0 = iz * CH, tries = lod === 0 ? 1100 : 380, dens = lod === 0 ? 1 : 2.2;
    for (let k = 0; k < tries; k++) {
      const x = x0 + rnd() * CH, z = z0 + rnd() * CH, px = Math.floor((x - OX) / SCALE), pz = Math.floor((z - OZ) / SCALE);
      if (px < 1 || pz < 1 || px >= GW - 1 || pz >= GH - 1) continue;
      const i = pz * GW + px, y = hAt(x, z);
      if (y < SEA + 0.5 || isl.roadNear[i] || inZone(x, z)) continue;
      const b = isl.biome(x, z), r = rnd();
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
    return g;
  }

  // ---- sea: a see-through plane over the baked sea floor (water.js: moving waves, the sky mirrored towards the horizon, the sun's glitter),
  // and a deep dark floor under everything
  const sea = new Sea({ color: '#3fb0b4', opacity: 0.6 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), sea.material);
  water.position.y = SEA - 0.4; water.renderOrder = 2; scene.add(water); // a little under the shoreline: a wet-sand strip, and no z-fighting far off
  const deep = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a3a78' }));
  deep.position.y = -72; scene.add(deep);

  // ---- roads: ribbons of the streets' asphalt (roads.js) that follow the carved land, their paint, and the road graph the traffic drives on
  // Where a highway runs into a town's streets or across another highway it is plain asphalt: no lane wear, no lines over the junction.
  const busy = junctionTest(isl.roads, graph);
  const strips = [];
  for (const r of isl.roads) {
    const hw = r.w / 2, P = r.pts, yAt = (x, z) => (r.deck ? 0 : hAt(x, z)) + 0.07;
    const k = laneWear(P, (i) => busy(r, i));
    const g = highwayGeometry(P, hw, yAt, (i) => k[i]);
    if (g) { const m = new THREE.Mesh(g, asphaltMaterial()); m.receiveShadow = true; m.name = 'highway'; scene.add(m); }
    strips.push(...highwayPaint(P, hw, yAt, k, r.w >= 14));
  }
  buildPaintStrips(scene, strips);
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
  const cityNode = (x, z) => { // the nearest street junction of Havana, if it is close
    let best = null, bd = 40 * 40;
    for (const n of graph.nodes) if (!n.rural) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  };
  for (const r of isl.roads) {
    const w = r.w, P = r.pts, st = { style: 'road', name: r.name, w, owner: 'island' };
    // graph: a node about every 70 m, the ends tied to Havana's streets where they meet them
    let prev = null, last = 0;
    P.forEach((p, i) => {
      if (i !== 0 && i !== P.length - 1 && i - last < 23) return;
      last = i;
      let n = i === 0 || i === P.length - 1 ? cityNode(p[0], p[1]) : null; n ||= addNode(p[0], p[1]);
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
    sea.update(dt);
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
