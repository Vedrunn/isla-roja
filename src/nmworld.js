// The 1972 island (newmap/): its baked ground, sea, roads, houses and landmarks, put together into what the game drives, walks and
// fights on. It hands the game the same two objects the old map's modules did:
//   city   — the blocks (parks, plazas, the hospital and the gun shop's plots), houses, pavements, labels, lamps, sky, grass, roads for the maps
//   island — the ground's heights and bridges, the map's land raster, the per-frame streaming of the ground round the camera
// and the street graph the traffic, the police and the GPS run on.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoadGraph, ANCHORS, Grid } from './world.js';
import { slopeY, stairIn } from './stairs.js';
import { ground } from './ground.js';
import { Sea } from './water.js';
import { lawnMaterial, grassField } from './grass.js';
import { sceneryParts, depthMaterial, tickWind } from './foliage.js';
import { shopFloor, shopLift, addRoom } from './shops.js';
import { buildRoads, resample, roadIndex, ROAD_WIDTH, SIDEWALK, STEP, LIFT, LAND_Y, roadNear, PAVINGS } from './nmroads.js';
import { WALK_Y } from './sidewalks.js';
import { buildLandmarks } from './nmlandmarks.js';
import { bayBridgeBulbs } from './baybridge.js';
import { loadHeroBuildings, buildHeroes, heroMaps } from './herobuildings.js';
import { planStreetFronts } from './streetfronts.js';
import { buildVilla, villaLot } from './villa.js';
import { buildQuinta, quintaLot } from './quinta.js';
import { planYard, buildYardGround, YARD } from './hangars.js';
import { STATION, planStation } from './station.js';
import { planHospital, buildHospitalGrounds } from './hospital.js';
import { ARMERIA, planArmeria } from './armeria.js';
import { planBank } from './bank.js';
import { BANK } from './bankmodels.js';
import { loadProps, buildProps } from './props.js';
import { loadParks, planParks, gradeParks, buildParks } from './parks.js';
import { buildBarrio } from './barrio.js';
import { Streamer, loadRadius } from './streaming.js';
import { building03Spec, building03Levels } from './building03.js';
import { capitolioRoads, levelGrounds, capitolioPlan, buildCapitolio } from './nmcapitolio.js';
import { Culled, tileMode, view as seenView } from './viewcull.js';
import { BIG, SHADOW, shadowReach } from './shadows.js';
import { tidyRoads } from './nmstreets.js';
import { quarterAt as quarterOf, hudName, QUARTERS, INVENTORY } from './districts.js';
import { reorganize } from './reorganize.js';
import { planHotels } from './hotels.js';
import { planCivic, PRECINCT, PARISH, CHURCH_AT } from './civic.js';
import { CivicLife } from './civiclife.js';
import { planBeach, shapeShore } from './playa.js';
import { buildPlaceholders, addKit, installMarkerKey, MARKERS } from './placeholders.js';
import { planHouses } from './housemodels.js';
import { DATA, PX, K, SCALE, GW, GH, OX, OZ, DISTRICTS, MARKS, WATERS, SITES, REFUGES, ANCHOR_PX, ANCHOR_NAMES, MAIN_NAMES, SIDE_NAMES } from './nmdata.js';

const V3 = THREE.Vector3;
const BRIDGE = { A: PX(1085.0, 318.05), B: PX(1258.25, 330.52) };   // the bay bridge, over the head of the bay (pixels of the drawing: newmap/tools/bay.py BRIDGE)
const TOWN = 0.55;                                    // the densest share of the houses (by the houses in the 150 m square round each) counts as built-up town
const VILLA_COUNT = 8, VILLA_APART = 260;           // how many villas (the Villa del Vedado and its copies), and how far apart (metres)
const QUINTAS = 3, QUINTA_APART = 150;               // La Quinta's copies in the Zona Industrial: at least this far apart (metres)
const CHUNK = 64;                                     // ground samples per side of a ground mesh (about 139 m)

/** The quarter a pixel of the drawing lies in (as newmap/tools/houses.py has them): the port's industrial zone, the old town, Vedado. */
function zoneOf(px, py) {
  if (px > 1330 && py > 200 && py < 480) return 'industrial';
  if (px > 640 && px < 930 && py > 260 && py < 560) return 'centro';
  if (px > 290 && px < 640 && py > 240 && py < 460) return 'vedado';
  return 'town';
}

/** The bay bridge's frame: its two ends, the unit vector between them, and the deck's height at each end (the ground's, as baked). */
function bridgeFrame(hAt) {
  const { A, B } = BRIDGE, ex = B[0] - A[0], ez = B[1] - A[1], L = Math.hypot(ex, ez);
  return { A, B, ex, ez, L, ux: ex / L, uz: ez / L, y0: hAt(...A) + 0.03, y1: hAt(...B) + 0.03, hAt };
}
const deckHeight = (br, s) => br.y0 + (br.y1 - br.y0) * (s / br.L);

/**
 * A traced road with the stretch under the bridge's deck taken out (where the ground is more than 2.5 m below it and the road lies within the
 * deck's width): the pieces left, each of two points or more.
 */
function cutUnderBridge(raw, br) {
  const HW = ROAD_WIDTH.main / 2 + 4;
  const under = (x, z) => {
    const dx = x - br.A[0], dz = z - br.A[1], s = dx * br.ux + dz * br.uz, l = -dx * br.uz + dz * br.ux;
    return s > 0 && s < br.L && Math.abs(l) < HW && deckHeight(br, s) - br.hAt(x, z) > 2.5;
  };
  const crosses = (a, b) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let k = 0; k <= n; k++) if (under(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)) return true; return false; };
  const out = []; let cur = [];
  for (let i = 0; i < raw.length; i++) {
    if (i && crosses(raw[i - 1], raw[i])) { if (cur.length > 1) out.push(cur); cur = []; }
    if (!under(...raw[i])) cur.push(raw[i]);
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/**
 * Build up the ground at each end of the bridge to the deck's height, from the junction to a few metres past where the structure begins, as wide as
 * the road, its pavements and a shoulder that eases out into the land: the road goes onto the bridge level instead of floating over a slope, and
 * the deck's edge starts flush with the ground.
 */
function fillBridgeEnds(H, cols, rows, S, X0, Z0, br, s0, s1, hw) {
  const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  const lat0 = hw + SIDEWALK + 1, lat1 = lat0 + 9;
  for (const [E, sg, reach] of [[br.A, 1, s0], [br.B, -1, s1]]) {
    const R = reach + 12, ux = br.ux * sg, uz = br.uz * sg, nx = -uz, nz = ux, W = R + lat1 + 14;
    for (let j = Math.max(0, Math.floor((E[1] - W - Z0) / S)); j <= Math.min(rows - 1, Math.ceil((E[1] + W - Z0) / S)); j++)
      for (let i = Math.max(0, Math.floor((E[0] - W - X0) / S)); i <= Math.min(cols - 1, Math.ceil((E[0] + W - X0) / S)); i++) {
        const dx = X0 + i * S - E[0], dz = Z0 + j * S - E[1], s = dx * ux + dz * uz, l = Math.abs(dx * nx + dz * nz);
        if (s < -14 || s > R || l > lat1) continue;
        let w = l <= lat0 ? 1 : 1 - smooth((l - lat0) / (lat1 - lat0));
        if (s < 0) w *= 1 - smooth(-s / 14); else if (s > reach - 2) w *= 1 - smooth((s - (reach - 2)) / 14);
        const k = j * cols + i, t = Math.max(0, sg > 0 ? s : br.L - s), target = deckHeight(br, Math.min(br.L, t));
        H[k] += (target - H[k]) * w;
      }
  }
}

/** Fetch the baked heights, the traced roads and the houses. */
export async function loadWorld() {
  const get = (f, t) => fetch(DATA + f).then((r) => { if (!r.ok) throw new Error(`${DATA + f}: ${r.status}`); return r[t](); });
  let [meta, bin, roads, houses, heroes] = await Promise.all([get('terrain.json', 'json'), get('terrain.bin', 'arrayBuffer'), get('roads.json', 'json'), get('houses.json', 'json'),
    loadHeroBuildings().catch((e) => { console.warn('nmworld: hero buildings not loaded,', e); return null; }), loadProps(), loadParks()]);
  const hb = new Uint8Array(bin, 0, 2);
  if (hb[0] === 0x1f && hb[1] === 0x8b) bin = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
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
  const BR = bridgeFrame(hAt);
  const lines = [];
  for (const r of tidyRoads(capitolioRoads(data.roads, data.houses))) {   // (the streets round the Capitolio as in Havana: nmcapitolio.js; the avenue at La Víbora straightened: nmstreets.js)
    // a road that runs under the bridge's deck (the traced one that starts beneath it, on the far shore) is cut there: it is not on the bridge, and
    // a car that came to the end of it would be set on the deck, 4 m up, by the ground's height (and the street graph joined it to the bridge)
    for (const raw of cutUnderBridge(r.pts.map(([px, py]) => PX(px, py)), BR)) lines.push({ kind: r.kind, hw: (r.w || ROAD_WIDTH[r.kind]) / 2, raw, pts: resample(raw, STEP), name: r.name });
  }
  const bridge = (() => {
    const { A, B, y0, y1 } = BR;
    const yAt = (x, z) => { const t = Math.max(0, Math.min(1, ((x - A[0]) * BR.ex + (z - A[1]) * BR.ez) / (BR.L * BR.L))); return y0 + (y1 - y0) * t; };
    const l = { kind: 'main', hw: ROAD_WIDTH.main / 2, raw: [A, B], pts: resample([A, B], STEP), yAt, bridge: true, y0, y1 };
    lines.push(l); return l;
  })();
  const idx = roadIndex(lines);
  // where the bridge's own structure (deck edge, parapets, piers) begins at each end: past the junction, where the parapets stand clear of every other road
  const bi = lines.length - 1, clearAt = (E, sg, s) => [1, -1].every((side) => idx.onOther(bi, E[0] + sg * BR.ux * s - BR.uz * side * (bridge.hw + 1.5), E[1] + sg * BR.uz * s + BR.ux * side * (bridge.hw + 1.5)) > 1.2);
  for (const [key, E, sg] of [['s0', BR.A, 1], ['s1', BR.B, -1]]) {
    let s = 14; while (s < 80 && ![0, 2, 4, 6, 8].every((k) => clearAt(E, sg, s + k))) s += 2;
    bridge[key] = s;
  }
  fillBridgeEnds(H, cols, rows, S, X0, Z0, BR, bridge.s0, bridge.s1, bridge.hw);   // the approach is built up to the deck's height before anything reads the ground
  // El Capitolio's block brought to the Prado's pavement height, the new streets' beds levelled, before anything reads the heights
  const capPod = levelGrounds(H, cols, rows, S, X0, Z0), cap = capitolioPlan(capPod);

  // ---- the ground hook: heights (or a bridge deck, or a pier), slopes, deep water
  const decks = [], porches = new Map(), PC = 16, pk = (x, z) => Math.floor(x / PC) * 65536 + Math.floor(z / PC);   // (the houses' porches and steps, by cell)
  // each square's decks in the list's own order (the first that holds a point gives its height), a line's one entry a length
  const DECK_CELL = 16, deckCells = new Map(); let indexed = 0;
  const indexDecks = () => {
    deckCells.clear(); indexed = decks.length;
    const put = (q, x0, x1, z0, z1) => {
      for (let i = Math.floor(x0 / DECK_CELL); i <= Math.floor(x1 / DECK_CELL); i++) for (let j = Math.floor(z0 / DECK_CELL); j <= Math.floor(z1 / DECK_CELL); j++) {
        const k = i * 65536 + j, l = deckCells.get(k); if (l) l.push(q); else deckCells.set(k, [q]);
      }
    };
    for (const d of decks) {
      if (d.pad) { const c = d.a ? Math.abs(d.c) : 1, s = d.a ? Math.abs(d.s) : 0, rx = d.hx * c + d.hz * s + 0.1, rz = d.hx * s + d.hz * c + 0.1; put({ d }, d.cx - rx, d.cx + rx, d.cz - rz, d.cz + rz); continue; }
      const r = d.hw + 0.5;
      for (let i = 0; i < d.pts.length - 1; i++) {
        const [ax, az] = d.pts[i], [bx, bz] = d.pts[i + 1];
        put({ d, i, ax, az, ex: bx - ax, ez: bz - az }, Math.max(d.x0, Math.min(ax, bx) - r), Math.min(d.x1, Math.max(ax, bx) + r), Math.max(d.z0, Math.min(az, bz) - r), Math.min(d.z1, Math.max(az, bz) + r));
      }
    }
  };
  let greens = null;   // (the parks, once built: parks.js)
  const deckAt = (x, z) => {
    const shop = shopFloor(x, z); if (shop !== null) return shop;   // (inside a shop, or on the steps to its door)
    const step = greens?.floor(x, z) ?? null; if (step !== null) return step;   // (the parks' steps, the glorieta's floor)
    for (const d of porches.get(pk(x, z)) || []) {
      const dx = x - d.cx, dz = z - d.cz;
      if (Math.abs(dx * d.c - dz * d.s) <= d.hx && Math.abs(dx * d.s + dz * d.c) <= d.hz) return d.y;
    }
    // only what reaches this square of the map (DECK_CELL metres): asked over a thousand times a frame, and each time every pad and every length of every deck was tried
    if (indexed !== decks.length) indexDecks();
    const near = deckCells.get(Math.floor(x / DECK_CELL) * 65536 + Math.floor(z / DECK_CELL)); if (!near) return null;
    for (let n = 0; n < near.length; n++) {
      const q = near[n], d = q.d;
      if (d.pad) { // (a turned pad: the villa's terrace)
        const dx = x - d.cx, dz = z - d.cz, lx = d.a ? dx * d.c - dz * d.s : dx, lz = d.a ? dx * d.s + dz * d.c : dz;
        if (Math.abs(lx) <= d.hx && Math.abs(lz) <= d.hz) return d.stair ? slopeY(d, lx, lz) : d.y; continue;
      }
      if (x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) continue;
      const { ax, az, ex, ez, i } = q, t0 = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), t = Math.max(0, Math.min(1, t0));
      // (a bridge has no round cap beyond its ends: the half circle of deck height past each end stood up to 0.8 m off the sloping approach, a step across the road)
      if ((d.road || d.cut) && (t0 < 0 || t0 > 1)) continue;
      const off = Math.hypot(ax + ex * t - x, az + ez * t - z);
      if (off < d.hw + 0.4 && !(off < d.lo)) return d.hs[i] + (d.hs[i + 1] - d.hs[i]) * t + 0.02;   // (lo: a sidewalks' deck, from the kerbs out)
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
  // (kept in a hash of SBC m cells, each site in every cell it reaches plus SBM m: the street fronts put up a thousand of them)
  const sites = [], SB = new Map(), SBC = 32, SBM = 6, NONE = [];
  const sbKeys = (s) => {
    const r = Math.hypot(s.hw, s.hd) + SBM, k = [];
    for (let i = Math.floor((s.cx - r) / SBC); i <= Math.floor((s.cx + r) / SBC); i++) for (let j = Math.floor((s.cz - r) / SBC); j <= Math.floor((s.cz + r) / SBC); j++) k.push(i * 65536 + j);
    return k;
  };
  const addSite = (s) => { sites.push(s); for (const k of sbKeys(s)) (SB.get(k) || SB.set(k, []).get(k)).push(s); return s; };
  const removeSite = (s) => {
    const i = sites.indexOf(s); if (i >= 0) sites.splice(i, 1);
    for (const k of sbKeys(s)) { const l = SB.get(k), j = l ? l.indexOf(s) : -1; if (j >= 0) l.splice(j, 1); }
  };
  const sitesAt = (x, z) => SB.get(Math.floor(x / SBC) * 65536 + Math.floor(z / SBC)) || NONE;   // the sites that may reach (x, z)
  const inRect = (s, x, z, m) => { const dx = x - s.cx, dz = z - s.cz, lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c; return Math.abs(lx) < s.hw + m && Math.abs(lz) < s.hd + m; };
  const inSite = (x, z, m = 0, skip = null) => sitesAt(x, z).some((s) => s !== skip && inRect(s, x, z, m));       // (m up to SBM)
  const inPlace = (x, z, m = 0) => sitesAt(x, z).some((s) => s.kind !== 'hero' && inRect(s, x, z, m));          // the same, but for the buildings
  const toW = (s, lx, lz) => [s.cx + lx * s.c + lz * s.s, s.cz - lx * s.s + lz * s.c];
  /** Does the street `P` run straight past its point `i`, for `r` metres either way (never `off` metres out of line)? */
  const straight = (P, i, tx, tz, r, off = 0.35) => [-1, 1].every((d) => {
    const [x, z] = P[i];
    for (let j = i + d; j >= 0 && j < P.length; j += d) {
      const dx = P[j][0] - x, dz = P[j][1] - z;
      if (Math.abs(dx * tz - dz * tx) > off) return false;
      if (Math.abs(dx * tx + dz * tz) >= r) return true;
    }
    return false;   // (the street ends first)
  });
  /** `run`: how far (metres) the street must run straight past the lot's ends, for a building square to it (null: a bend will do). */
  function findSite(kind, [px, py], hw, hd, flat, reach = 320, quiet = false, run = null) {
    const [sx, sz] = PX(px, py), step = Math.max(3, Math.min(hw, hd) / 3);
    let best = null;
    lines.forEach((l) => {
      if (l.bridge) return;
      const P = l.pts;
      for (let i = 2; i < P.length - 2; i += 3) {
        const [x, z] = P[i]; if (Math.hypot(x - sx, z - sz) > reach) continue;
        let tx = P[i + 1][0] - P[i - 1][0], tz = P[i + 1][1] - P[i - 1][1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
        if (run !== null && !straight(P, i, tx, tz, hw + run)) continue;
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
    if (!best) { if (!quiet) console.warn('nmworld: no site for', kind); return null; }
    best.kind = kind; addSite(best); return best;
  }
  for (const r of cap.sites) addSite(r);   // the Capitolio's block, the Gran Teatro, the Parque Central, the Fuente de la India: nothing else goes there
  // the bay bridge's structure (baybridge.js: sidewalks and balustrade out to 14.6 m, the obelisks to 17 m): no street front leans on it
  { const s0 = bridge.s0 - 2, s1 = BR.L - bridge.s1 + 2, sm = (s0 + s1) / 2;
    addSite({ kind: 'bridge', cx: BR.A[0] + BR.ux * sm, cz: BR.A[1] + BR.uz * sm, hw: (s1 - s0) / 2, hd: 17.5, c: BR.ux, s: -BR.uz }); }
  let hospital = findSite('hospital', SITES.hospital, 25, 29, 5, 520);
  const shop = findSite('gunshop', SITES.gunshop, ARMERIA.LA / 2, ARMERIA.LB / 2, 1.6), armeria = data.heroes && shop ? planArmeria(shop, hAt) : null;   // (armeria.js)
  const safe = findSite('safehouse', SITES.safe, 6, 5.5, 1.6);
  const parks = REFUGES.slice(1).map(([name, px, py]) => { const p = findSite('park', [px, py], 20, 16, 3.5); if (p) p.name = name; return p; }).filter(Boolean);
  for (const p of cap.parks) parks.push({ ...p, y: hAt(p.cx, p.cz) });   // the Parque Central, across the Prado from the Capitolio
  const plazaAt = PX(REFUGES[0][1], REFUGES[0][2]);
  const plaza = { kind: 'plaza', name: REFUGES[0][0], cx: plazaAt[0], cz: plazaAt[1], hw: 24, hd: 24, a: 0, c: 1, s: 0, y: hAt(...plazaAt) };
  addSite(plaza);

  // ---- the villa from the Blender generator (villa.js): the Villa del Vedado at its spot, and copies of it about the residential
  // quarters (not the old town or the port), at houses drawn at random (seeded: the same in every game), each beside a street on its own
  // level lot and never close to another. They go before the street fronts, which keep clear of their lots
  const villas = [], lot = villaLot();
  if (lot) {
    const at = (px, py, reach, quiet = false) => {   // (quiet: the random tries mostly find nothing, which is no news)
      const v = findSite('villa', [px, py], lot.hw, lot.hd, 1.2, reach, quiet); if (!v) return null;
      if (villas.some((o) => Math.hypot(o.cx - v.cx, o.cz - v.cz) < VILLA_APART * 0.6)) { removeSite(v); return null; }
      villas.push(v); return v;
    };
    at(...SITES.villa, 320);
    const toPx = (x, z) => [(x - OX) / SCALE, (z - OZ) / SCALE];
    const homes = data.houses.filter(([x, z]) => { const [px, py] = toPx(x, z); return !(px > 1330 && py > 200 && py < 480) && !(px > 640 && px < 930 && py > 260 && py < 560); });
    let seed = 1924; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let tries = 0; homes.length && villas.length < VILLA_COUNT && tries < 400; tries++) {
      const [x, z] = homes[Math.floor(R() * homes.length)];
      if (villas.some((o) => Math.hypot(o.cx - x, o.cz - z) < VILLA_APART)) continue;
      at(...toPx(x, z), 120, true);
    }
  }
  const villa = villas[0] || null;
  // ---- the Almacenes del Puerto (hangars.js): five brick hangars round a walled yard, the middle of the Zona Industrial (before La
  // Quinta and the street fronts: the ruins close up round it)
  let yardLot = data.heroes ? findSite('hangars', SITES.hangars, YARD.YX / 2, YARD.YY / 2, 1.2, 260) : null;
  if (yardLot && zoneOf(yardLot.cx / SCALE + GW / 2, yardLot.cz / SCALE + GH / 2) !== 'industrial') { console.warn('nmworld: the hangars\' yard fell outside the Zona Industrial'); removeSite(yardLot); yardLot = null; }
  const yard = yardLot ? planYard(yardLot, hAt) : null;
  // ---- La Quinta (quinta.js): the ruined eclectic villa, three of it in the Zona Industrial, each beside a street on its own lot near its
  // spot (the street fronts of ruins then close up round them)
  const quintas = [], qlot = quintaLot();
  if (qlot) for (const spot of SITES.quintas) {
    if (quintas.length === QUINTAS) break;
    const q = findSite('quinta', spot, qlot.hw, qlot.hd, 1.6, 200, true); if (!q) continue;
    if (quintas.some((o) => Math.hypot(o.cx - q.cx, o.cz - q.cz) < QUINTA_APART) || zoneOf(q.cx / SCALE + GW / 2, q.cz / SCALE + GH / 2) !== 'industrial') { removeSite(q); continue; }
    quintas.push(q);
  }
  if (qlot && quintas.length < QUINTAS) console.warn('nmworld: La Quinta placed', quintas.length, 'of', QUINTAS);
  // ---- the police station (station.js) in Centro, on a straight street. Its lot is chosen here and the streets planned as if it were not there
  // (they draw on one run of chance: a lot kept free here would change houses all over the city); then the houses on it make way
  const stationLot = data.heroes ? findSite('police', SITES.police, STATION.LA / 2, STATION.LB / 2, 1, 120, false, 12) : null, station = stationLot ? planStation(stationLot, hAt) : null;
  // ---- the Banco Nacional (bank.js), the same way: its lot first, then out of the planner's way, then back
  const bankLot = data.heroes ? findSite('bank', SITES.bank, BANK.LA / 2, BANK.LB / 2, 1.2, 200, false, 12) : null, bank = bankLot ? planBank(bankLot, hAt) : null;
  if (stationLot) removeSite(stationLot);
  if (bankLot) removeSite(bankLot);
  // ---- the street fronts (streetfronts.js): where the generated houses stood, every street front lined wall to wall with the hero
  // buildings alone: La Esquina (and now and then El Balcón) on every square corner, rows of La Fila, El Malecón and La Celeste between
  const fronts = data.heroes ? planStreetFronts({ lines, hAt, houses: data.houses, sitesAt, addSite, SIDEWALK, Y0: LIFT.main + WALK_Y,
    spec03: building03Spec(), zoneAt: (x, z) => zoneOf(x / SCALE + GW / 2, z / SCALE + GH / 2) }) : { sites: [], balcones: [] };
  // the houses on a lot taken after they were planned make way for it
  const clearFor = (lot) => {
    const on = (a, b, m) => { for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) if (inRect(b, ...toW(a, a.hw * (i / 4 - 1), a.hd * (j / 4 - 1)), m)) return true; return false; };
    for (let i = fronts.sites.length - 1; i >= 0; i--) { const q = fronts.sites[i]; if (Math.hypot(q.cx - lot.cx, q.cz - lot.cz) < 110 && (on(q, lot, 0.3) || on(lot, q, 0.3))) { removeSite(q); fronts.sites.splice(i, 1); } }
    addSite(lot);
  };
  if (stationLot) clearFor(stationLot);
  if (bankLot) clearFor(bankLot);
  // ---- the Calixto García hospital (hospital.js): its whole lot, wider and deeper than the middle of it chosen above
  const calixto = data.heroes && hospital ? planHospital(hospital, hAt, (x, z) => idx.onAny(x, z), SIDEWALK) : null;
  if (calixto) { removeSite(hospital); hospital = calixto.s; clearFor(hospital); }
  // ---- the district reorganization (reorganize.js): the buildings classified and repainted by quarter, the spacious quarters thinned, their new
  // buildings (villas, mansions, hotels...) planned; El Capitolio and the Zona Industrial untouched. No building is resized.
  const reorg = data.heroes ? reorganize({ sites: fronts.sites, removeSite, addSite, inSite, lines, idx, hAt, SIDEWALK }) : { plots: [], extras: [], freed: [], stats: {} };
  shapeShore({ H, cols, rows, S, X0, Z0, idx, inSite, quarterAt: quarterOf });   // Playa del Este's beach runs gently into the sea (playa.js)
  // the beach hotels of Playa del Este (hotels.js) in the hotel plots; their grounds are graded here, before anything else reads the heights there
  const hotels = planHotels({ plots: reorg.plots.filter((p) => p.kind === 'hotel'), H, cols, rows, S, X0, Z0, hAt, idx, inSite, SIDEWALK });
  // more copies of the villa (villa.js) in the spacious quarters, on lots the reorganization left open
  if (lot) for (const [q, n] of [['monteverde', 4], ['miramar', 3], ['vedado', 2]]) {
    let made = 0;
    for (const { x: fx, z: fz } of reorg.freed.filter((f) => f.q === q)) {
      if (made >= n) break;
      const v = findSite('villa', [(fx - OX) / SCALE, (fz - OZ) / SCALE], lot.hw, lot.hd, 1.2, 60, true);
      if (!v) continue;
      if (quarterOf(v.cx, v.cz) !== q || villas.some((o) => Math.hypot(o.cx - v.cx, o.cz - v.cz) < 120)) { removeSite(v); continue; }
      villas.push(v); made++;
    }
  }
  // no villa stands in El Morro: it is a military base (the lot the planner reserved stays empty, so nothing else moves)
  for (let i = villas.length - 1; i >= 0; i--) if (villas[i] !== villa && quarterOf(villas[i].cx, villas[i].cz) === 'morro') { removeSite(villas[i]); villas.splice(i, 1); }

  // a signature of what the planner left in the preserved zones (El Capitolio's block, the Zona Industrial, the airport): the same sites, models, stretches,
  // floors and paints as the street fronts planned them, so it can be compared with the game as it was before the reorganization (docs/havana-buildings.md)
  const sigOf = (list, [x0, y0, x1, y1]) => {
    let h = 0, n = 0;
    for (const s of list) {
      const px = (s.cx - OX) / SCALE, py = (s.cz - OZ) / SCALE; if (px < x0 || px > x1 || py < y0 || py > y1) continue;
      n++; const str = [s.hero.id, s.cx.toFixed(2), s.cz.toFixed(2), (s.hero.k || 1).toFixed(3), (s.hero.kz || 1).toFixed(3), s.hero.flip ? 1 : 0, s.y.toFixed(2), typeof s.hero.look === 'string' ? s.hero.look : 'obj'].join('|');
      for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    }
    return n + ':' + h;
  };
  const heroSites = fronts.sites, balcones = fronts.balcones.filter((b) => heroSites.includes(b));
  if (station) heroSites.push(station.site);
  if (calixto) heroSites.push(calixto.site);
  if (armeria) heroSites.push(armeria.site);
  if (bank) heroSites.push(bank.site);
  if (yard) heroSites.push(...yard.sites);   // the hangars and their yard (hangars.js): hero buildings too, drawn the same way
  heroSites.push(...hotels.sites);
  console.info('nmworld: sites', sites.filter((s) => s.kind !== 'hero').map((s) => `${s.kind} ${s.cx.toFixed(0)},${s.cz.toFixed(0)} (${s.score?.toFixed(0) ?? '-'})`).join(' · '));

  // ---- the parks (parks.js), planned once everything else has its place: their walks go on to the pavements, and their ground is smoothed inside them
  const parkPlans = data.heroes ? planParks([...parks, plaza], (at) => {
    for (let d = 0; d <= 12; d += 0.4) { const [x, z] = at(d); if (d > 0.4 && inSite(x, z)) return 0.2; if (idx.onAny(x, z) < SIDEWALK - 0.15) return d; }
    return 0.2;
  }) : [];
  gradeParks(H, cols, rows, S, X0, Z0, parkPlans);

  // ---- the buildings (the hero buildings alone: herobuildings.js draws every copy instanced), the roads and their lamps
  const collide = (x0, z0, x1, z1, h, small = false) => grid.add({ x0, z0, x1, z1, h: h + hAt((x0 + x1) / 2, (z0 + z1) / 2), small });
  // the houses of the villa, mansion and beach villa lots (housemodels.js): hero buildings too, after the rest so nothing planned above moves
  // (each set parallel to its street, and its lot's ground levelled to it: before the ground, the pavements and the planting are built)
  const homes = data.heroes ? planHouses(reorg.plots, { lines, idx, sites, inSite, addSite, removeSite, SIDEWALK, hAt, H, cols, rows, S, X0, Z0, zoneAt: quarterOf }) : { sites: [], rest: reorg.plots, decks: [] };
  for (const d of homes.decks) {
    const r = Math.hypot(d.hx, d.hz);
    for (let i = Math.floor((d.cx - r) / PC); i <= Math.floor((d.cx + r) / PC); i++) for (let j = Math.floor((d.cz - r) / PC); j <= Math.floor((d.cz + r) / PC); j++) {
      const key = i * 65536 + j; (porches.get(key) || porches.set(key, []).get(key)).push(d);
    }
  }
  // (the lots' garden trees: not where a house turned to its street now stands, nor on its pavement)
  const planted = reorg.extras.filter(([, x, z]) => idx.onAny(x, z) > SIDEWALK + 0.5 && !homes.sites.some((q) => {
    const dx = x - q.cx, dz = z - q.cz, [c, ms] = q.u, h = q.hero, v = -dx * ms + dz * c;
    return Math.abs(dx * c + dz * ms) < (h.LA / 2 + h.gx) * h.k + 1 && v > -(h.LB / 2 + (h.back ?? 1.3)) * h.kz - 1 && v < (h.LB / 2 + h.yard) * h.kz + 1;
  }));
  const beach = planBeach({ hAt, idx, inSite, quarterAt: quarterOf });   // the furniture of the beach (playa.js): after the houses have their lots
  // the civic buildings (civic.js): the cathedral and its cemetery on the open ground west of the Plaza Central (after everything above has
  // its place, so nothing else moves), the safehouse, and the apartments and restaurants of Playa del Este
  const toPx = (x, z) => [(x - OX) / SCALE, (z - OZ) / SCALE];
  const churchLot = data.heroes ? findSite('church', toPx(...CHURCH_AT), PRECINCT.hw, PRECINCT.hd, 7, 220, true) || findSite('church', toPx(...CHURCH_AT), PRECINCT.hw, PRECINCT.hd, 12, 320) : null;
  // the parish church's garden: the first of its spots with a flat enough lot beside a street
  let parishLot = null;
  for (const at of data.heroes ? PARISH.at : []) if ((parishLot = findSite('parish', at, PARISH.hw, PARISH.hd, 7, 260, true))) break;
  const civic = data.heroes ? planCivic({ H, cols, rows, S, X0, Z0, hAt, idx, inSite, SIDEWALK, church: churchLot, parish: parishLot, safe, plots: reorg.plots }) : { sites: [], decks: [], labels: [], church: null };
  const heroes = data.heroes ? buildHeroes(scene, grid, [...heroSites, ...civic.sites, ...homes.sites, ...beach.sites], building03Levels(), { hAt, walk: LIFT.main + WALK_Y }) : { buildings: [], list: [], update() {} };
  const props = yard ? buildProps(scene, yard.sites) : null;   // the user's models in the hangars and their yard (props.js)
  const houses = { buildings: heroes.buildings, list: heroes.list };
  // the placeholders: whatever new civil buildings of the quarters still have no model, merged per 250 m square
  const modelled = data.heroes ? ['hotel', 'resort', 'restaurant'] : [];
  const ph = buildPlaceholders(scene, grid, homes.rest.filter((p) => !modelled.includes(p.kind)));
  for (const q of homes.sites) MARKERS.push({ x: q.cx, y: q.y + 9, z: q.cz, text: q.hero.name.toUpperCase(), kind: 'house' });
  installMarkerKey(scene);
  // no pavement or lamp on the game's own sites (a building's lot starts at the back of the pavement, so the paving runs up to its front)
  const keepOff = (x, z) => inPlace(x, z, 1);
  for (const l of lines) l.keepOff = keepOff;
  // (the streets are named before the roads are built: the signs at the junctions carry the names)
  nameLines(lines);
  const spots = landmarkSpots(H, cols, rows, S, X0, Z0, hAt, lines, idx, meta);
  const quarterAt = (x, z) => zoneOf(x / SCALE + GW / 2, z / SCALE + GH / 2);
  // how built-up a place is (0 open country .. 1 the old town): the houses and street fronts in the 300 m square round it. The road signs go by it.
  const crowd = new Map(), CELL = 100, ck = (i, j) => i * 65536 + j;
  for (const [x, z] of [...heroSites.map((q) => [q.cx, q.cz]), ...data.houses]) { const k = ck(Math.floor(x / CELL), Math.floor(z / CELL)); crowd.set(k, (crowd.get(k) || 0) + 1); }
  const density = (x, z) => { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) n += crowd.get(ck(i + a, j + b)) || 0; return Math.min(1, n / 60); };
  const solid = (x, z, m = 0.45) => inSite(x, z, m) || [[m, 0], [-m, 0], [0, m], [0, -m]].some(([a, b]) => !!grid.pointIn(x + a, z + b));   // (inside a building or one of the game's sites)
  const signEnv = { zoneAt: quarterAt, density, solid, districtAt, hospital, parks: [...parks, plaza], airport: spots.airport };
  const roads = buildRoads(scene, hAt, lines, collide, quarterAt, signEnv);   // (the paving's look goes by quarter)

  // ---- the landmarks
  spots.bridge = { A: bridge.raw[0], B: bridge.raw[1], y0: bridge.y0, y1: bridge.y1, hw: bridge.hw, s0: bridge.s0, s1: bridge.s1 };
  spots.plaza = parkPlans.length ? null : plazaAt;   // (the plain monument, only without the parks' own)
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
      pos.push(X0 + i * S, H[j * cols + i] + LAND_Y, Z0 + j * S);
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
    const m = new THREE.Mesh(g, groundMat); m.receiveShadow = true; m.name = 'ground'; m.renderOrder = 1;
    return m;
  }
  const lodFor = (d, cur) => { const k = (l) => (cur === l ? 1.1 : 1); return d < 520 * k(0) ? 1 : d < 1200 * k(1) ? 2 : 4; };
  const sea = new Sea({ color: '#3fb0b4', opacity: 0.6 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), sea.material);
  { // the sea is not drawn over solid land
    const lmask = new Uint8Array(GW * GH); for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) lmask[j * GW + i] = Hs(i, j) > 2.5 ? 255 : 0;
    const lt = new THREE.DataTexture(lmask, GW, GH, THREE.RedFormat, THREE.UnsignedByteType); lt.magFilter = lt.minFilter = THREE.LinearFilter; lt.needsUpdate = true;
    sea.setLand(lt, OX, OZ, GW * SCALE, GH * SCALE);
    // how deep the water is (the surface lies at -0.2), for the shallows and the surf: 0..255 = -1..8 m
    const depth = new Uint8Array(GW * GH); for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) depth[j * GW + i] = Math.round((Math.min(8, Math.max(-1, -0.2 - Hs(i, j))) + 1) / 9 * 255);
    const dt = new THREE.DataTexture(depth, GW, GH, THREE.RedFormat, THREE.UnsignedByteType); dt.magFilter = dt.minFilter = THREE.LinearFilter; dt.needsUpdate = true;
    sea.setDepth(dt);
  }
  water.position.y = -0.2; water.renderOrder = 2; water.receiveShadow = true; scene.add(water);
  const deep = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a3a78' }));
  deep.position.y = -40; scene.add(deep);

  // ---- open ground (not a road or pavement, a house, a site, the airfield): for the trees and the grass
  const OPEN = openGround(roads, lines, houses.list, inSite, hAt, meta, X0, Z0, cols, rows, S, grid);
  greens = parkPlans.length ? buildParks(scene, grid, hAt, parkPlans) : null;
  const trees = plantScenery(scene, grid, hAt, OPEN, X0, Z0, (cols - 1) * S, (rows - 1) * S, [...parks, plaza], cap, [...planted, ...hotels.gardens, ...beach.gardens], undefined, calixto?.plants, parkPlans, greens?.walkAt);
  const grassArea = grassField(scene, [], { ground: (x, z) => { const y = hAt(x, z); return y > 2.2 && (greens?.lawn(x, z) || (OPEN(x, z) && !greens?.walkAt(x, z))) ? y : null; }, blocked: (x, z) => !!grid.pointIn(x, z) });

  // ---- the safehouse: a small two-storey house with a green door, the taxi waits in the street in front of it
  if (safe && !data.heroes) buildSafehouse(scene, grid, safe);   // (the plain one, only if the models did not load)
  for (const s of villas) { const v = buildVilla(scene, grid, s); if (v) decks.push(...v.decks); } // each on its terrace, which is ground to stand on
  for (const s of quintas) { const q = buildQuinta(scene, grid, s); if (q) decks.push(...q.decks); } // each on its levelled yard
  if (station) { buildYardGround(scene, station, 'station ground'); decks.push(...station.decks); }
  if (calixto) { buildHospitalGrounds(scene, calixto, grassArea, PAVINGS[quarterAt(...calixto.lot.front)] || PAVINGS.centro); decks.push(...calixto.decks); }
  if (armeria) { buildYardGround(scene, armeria, 'gun shop ground', heroMaps('nave').dressed && { ...heroMaps('nave').dressed, tile: 4 }); decks.push(...armeria.decks); addRoom(armeria.site, ARMERIA.ROOM, armeria.top); }
  if (bank) { buildYardGround(scene, bank, 'bank ground'); decks.push(...bank.decks); bankLot.plan = bank; }
  if (yard) { buildYardGround(scene, yard); decks.push(...yard.decks); }   // the hangars' yard: its foundation, the ramp at its gate
  decks.push(...hotels.decks, ...civic.decks);   // the hotels' forecourts and pool terraces; the atrium, the cemetery, the terraces
  // the poor quarter's wooden poles and sagging cables along the streets of the Zona Industrial (barrio.js)
  buildBarrio(scene, { lines, idx, zoneAt: quarterAt, gy, lamps: roads.lamps.bulbs, clear: (x, z) => !solid(x, z, 0.5), grid });

  // ---- the street graph
  const graph = makeGraph(lines);
  nameStreets(lines, graph);
  graph.approaches = roads.approaches;   // (the stop lines, the give-ways and the crossings: ai/roadnet.js)

  // ---- the places the missions go: onto the nearest street (the safehouse: in front of its door)
  for (const [k, p] of Object.entries(ANCHOR_PX)) { const a = ANCHORS[k]; if (!a) continue; const [x, z] = PX(...p); a[0] = x; a[1] = z; }
  snapAll(graph, ANCHORS);
  if (safe) { const a = ANCHORS.safe; a[0] = safe.front[0]; a[1] = safe.front[1]; a[2] = safe.heading; }
  if (civic.church) { const a = ANCHORS.catedral; a[0] = civic.church.front[0]; a[1] = civic.church.front[1]; a[2] = civic.church.heading; }   // (the street before the church)

  // ---- blocks for the map and the game: the parks, the plaza, the hospital's and the shop's plots
  const blocks = [];
  const blockOf = (s, kind, extra = {}) => {
    const poly = [[-s.hw, -s.hd], [s.hw, -s.hd], [s.hw, s.hd], [-s.hw, s.hd]].map(([u, v]) => toW(s, u, v));
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    return { kind, cx: s.cx, cz: s.cz, a: s.a, c: s.c, s: s.s, hw: s.hw, hd: s.hd, y: s.y, poly, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), fill: true, ...extra };
  };
  if (hospital) blocks.push(blockOf(hospital, 'hospital', calixto ? { spot: calixto.spot, wake: calixto.wake } : {}));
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
  if (bank) labels.push({ text: 'BANCO NACIONAL', x: bankLot.cx, z: bankLot.cz, kind: 'poi' });
  if (station) labels.push({ text: 'ESTACIÓN DE POLICÍA', x: stationLot.cx, z: stationLot.cz, kind: 'poi' });
  labels.push(...hotels.labels, ...civic.labels);
  if (villa) labels.push({ text: 'VILLA DEL VEDADO', x: villa.cx, z: villa.cz, kind: 'poi' });
  if (quintas[0]) labels.push({ text: 'LA QUINTA', x: quintas[0].cx, z: quintas[0].cz, kind: 'poi' });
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
  const streetLamps = roads.lamps, nStreet = streetLamps.bulbs.length;
  if (spots.bridge) streetLamps.bulbs.push(...bayBridgeBulbs(spots.bridge));   // the bay bridge's globes light the deck like street lamps (no lamp model of the game's own)
  if (station) streetLamps.bulbs.push(...stationLot.bulbs);
  if (calixto) streetLamps.bulbs.push(...calixto.bulbs);
  if (armeria) streetLamps.bulbs.push(...shop.bulbs);
  if (greens) streetLamps.bulbs.push(...greens.bulbs);
  if (bank) streetLamps.bulbs.push(...bankLot.bulbs);
  if (yard) streetLamps.bulbs.push(...yard.s.bulbs);   // the hangars' and their yard's lamps (hangars.js): they light it after dark as the street lamps do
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
    // (the yard's lamps: on its raised floor; a lamp inside a hangar, a fraction of a street lamp (hangars.js), a smaller, fainter pool: some
    // twenty of them in one hall, at full size they ran together into one glaring floor)
    bulbs.forEach(([x, z, , floor, k], i) => { const s = k < 1 ? 6 : 14, c = k < 1 ? 0.55 : 1; pools.setMatrixAt(i, M.makeScale(s, 1, s).setPosition(x, (floor ?? gy(x, z)) + 0.3, z)); pools.setColorAt(i, new THREE.Color(c, c, c)); if (bulbs[i][5]) pools.setColorAt(i, new THREE.Color(...bulbs[i][5])); });
    pools.frustumCulled = false; pools.renderOrder = 3; pools.visible = false; scene.add(pools);
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flatMap(([x, z, y]) => [x, y, z]), 3));
    hg.setAttribute('color', new THREE.Float32BufferAttribute(bulbs.flatMap((b) => b[5] || [1, 1, 1]), 3));
    const haloMat = new THREE.PointsMaterial({ map: glowMap, color: '#ffd08a', size: 2.0, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, vertexColors: true });
    const halos = new THREE.Points(hg, haloMat); halos.frustumCulled = false; halos.renderOrder = 3; halos.visible = false; scene.add(halos);
    lampGlow = (v) => { streetLamps.setNight(v); poolMat.opacity = 0.5 * v; haloMat.opacity = 0.6 * v; pools.visible = halos.visible = v > 0.02; };
    const hc = hg.attributes.color, gcol = new THREE.Color();
    streetLamps.onLevel = (i, g) => { pools.setColorAt(i, gcol.setRGB(g, g, g)); pools.instanceColor.needsUpdate = true; hc.setXYZ(i, g, g, g); hc.needsUpdate = true; };
  }

  // ---- the people's walks: each stretch of pavement as a thin "block" they walk up one side of and back down the other
  const walks = roads.walks.map((w) => ({ cx: w.cx, cz: w.cz, hw: w.len / 2 + 1.3, hd: 1.5, c: Math.cos(w.a), s: Math.sin(w.a), kind: 'walk' }))
    .filter((w) => hAt(w.cx, w.cz) > 0.5 && !inPlace(w.cx, w.cz, 2));
  const sidewalks = new Grid(16); for (const b of roads.boxes) sidewalks.add({ ...b, h: 0, small: true });
  // how far what is drawn at a spot lies above (or below) the height of the ground there, for whatever stands or lies on it (fx.js surface): the feet, the bodies, the marks
  const laid = new Grid(16); for (const b of capitolio.paved) laid.add({ ...b, small: true });
  const under = roadNear(lines);
  const stairs = decks.filter((d) => d.stair), stairAt = (x, z) => stairIn(stairs, x, z);
  const drawn = (x, z) => {
    if (shopFloor(x, z) !== null) return shopLift(x, z);
    const h = hAt(x, z), d = decks.length ? deckAt(x, z) : null; if (d !== null && d > h - 1) return stairAt(x, z)?.over ?? 0;   // (the treads of a stair; a bridge, a terrace, a yard: exactly their own height)
    const p = laid.pointIn(x, z); if (p) return p.h - h;
    const w = greens?.lift(x, z) ?? null; if (w !== null) return w;
    const r = under(x, z); if (r !== null) return r;
    return sidewalks.pointIn(x, z) ? LIFT.main + WALK_Y : LAND_Y;
  };

  // ---- what is drawn only near the player (streaming.js): the roads' squares, the villas, the Capitolio
  const streamer = new Streamer();
  for (const o of scene.children) {   // (the villas and the Capitolio get their spheres from where they stand: measuring their heavy meshes took half a second)
    if (o.name === 'roads') for (const m of o.children) streamer.add(m);
    else if (o.name === 'villa') streamer.add(o, new THREE.Sphere(o.position.clone(), 70));
    else if (o.name === 'villa terrace') streamer.add(o);
    else if (o.name === 'quinta') streamer.add(o, new THREE.Sphere(o.position.clone(), 60));
    else if (o.name === 'quinta ground' || o.name === 'quinta trees') streamer.add(o, new THREE.Sphere(new THREE.Vector3(o.userData.at[0], 0, o.userData.at[1]), 30));
    else if (o.name === 'station ground' || o.name === 'gun shop ground' || o.name === 'bank ground') streamer.add(o, new THREE.Sphere(new THREE.Vector3(o.userData.at[0], 0, o.userData.at[1]), 30));
    else if (o.name === 'hangar yard ground') streamer.add(o, new THREE.Sphere(new THREE.Vector3(o.userData.at[0], 0, o.userData.at[1]), 90));
    else if (o.name === 'capitolio') streamer.add(o, new THREE.Sphere(new THREE.Vector3(cap.site.cx, 0, cap.site.cz), 280));
  }

  const life = civic.spots ? new CivicLife(scene, civic.spots) : null;
  for (const L of life?.lawns || []) grassArea.addLawn(L);   // the parish garden's grass
  const city = {
    blocks, buildings: houses.buildings, heroes, sidewalks, drawn, stairAt, labels, trees: [], walks,
    roads: graph.edges.map(([a, b]) => { const A = graph.nodes[a], B = graph.nodes[b], st = graph.street(a, b) || {}; return { ax: A.x, az: A.z, bx: B.x, bz: B.z, w: graph.width(a, b), style: st.style }; }),
    districts: DISTRICTS.map((d) => ({ name: d.name, poly: [[d.p[0] - 40, d.p[1] - 40], [d.p[0] + 40, d.p[1] - 40], [d.p[0] + 40, d.p[1] + 40], [d.p[0] - 40, d.p[1] + 40]] })),
    sky, sunDisc, sunDir, lamps: streetLamps.bulbs, signs: roads.signs, lampMat: null, lampGlow: (v) => { lampGlow(v); capitolio.setNight(v); }, streetLamps, lampLevel: (i) => (i < nStreet ? streetLamps.level(i) : streetLamps.bulbs[i][4] ?? 1), grass: grassArea,
    pois: [], helipads: lm.helipads, airportVehicles: lm.airportVehicles, sites: { hospital, shop, safe, parks, plaza, villa, villas, quintas, capitolio, balcones, yard: yardLot, station: stationLot, bank: bankLot },
    life,   // the civic buildings' signs, birds, lights and sounds (main.js gives it the game)
    update(dt, cam) {
      heroes.update(cam, scene.fog ? scene.fog.far * 1.05 : 3000);
      props?.update(cam);
      streamer.update(cam, loadRadius());
      streetLamps.update(dt, cam);
      roads.signs.update(dt, cam);
      trees.update(dt, cam);
      greens?.update(cam, dt);
      life?.update(dt, cam);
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
    return hudName(quarterOf(x, z));   // (districts.js: the quarters' outlines, the same ones the buildings follow)
  }

  // ---- development markers for the places that are not new buildings (F8 / ?labels=1: placeholders.js), and the implementation report
  const mk = (x, z, text, kind = 'landmark', up = 10) => MARKERS.push({ x, y: hAt(x, z) + up, z, text, kind });
  mk(spots.morro[0], spots.morro[1], 'CASTILLO DEL MORRO (UNCHANGED)', 'landmark', 14);
  mk(spots.morro[0] + 14 * Math.cos(0.5), spots.morro[1] - 14 * Math.sin(0.5), 'FARO / LIGHTHOUSE (UNCHANGED)', 'landmark', 70);
  mk(cap.site.cx, cap.site.cz, 'EL CAPITOLIO (PRESERVED)', 'landmark', 60);
  if (hospital) mk(hospital.cx, hospital.cz, 'HOSPITAL', 'shop', 14);
  if (shop) mk(shop.cx, shop.cz, 'GUN SHOP', 'shop', 8);
  if (station) mk(stationLot.cx, stationLot.cz, 'POLICE STATION', 'shop', 18);
  if (bank) mk(bankLot.cx, bankLot.cz, 'BANK', 'shop', 18);
  if (safe) mk(safe.cx, safe.cz, 'SAFEHOUSE', 'shop', 9);
  for (const v of villas) mk(v.cx, v.cz, 'VILLA (CLASSICAL MODEL)', 'landmark', 14);
  const byQuarter = {};
  for (const q of QUARTERS) byQuarter[q.id] = { buildings: 0, placeholders: 0 };
  for (const q of heroSites) { const id = q.quarter || quarterOf(q.cx, q.cz); (byQuarter[id] ||= { buildings: 0, placeholders: 0 }).buildings++; }
  for (const p of homes.rest) if (p.kind !== 'hotel') byQuarter[p.quarter].placeholders++;
  for (const q of homes.sites) byQuarter[q.quarter].houses = (byQuarter[q.quarter].houses || 0) + 1;
  for (const v of villas) { const id = quarterOf(v.cx, v.cz); (byQuarter[id] ||= { buildings: 0, placeholders: 0 }).villas = ((byQuarter[id].villas) || 0) + 1; }
  window.__sig = { capitolio: sigOf(heroSites, [830, 350, 990, 570]), industrial: sigOf(heroSites, [1330, 200, 1672, 600]), aeropuerto: sigOf(heroSites, [1010, 20, 1672, 200]) };
  window.__havana = { reorg: reorg.stats, byQuarter, villas: villas.length, placeholderTriangles: ph.triangles, markers: MARKERS.length, inventory: INVENTORY,
    sites: heroSites.map((q) => [q.hero.id, Math.round(q.cx), Math.round(q.cz), q.quarter || '', q.hero.paintName || '']),
    plots: reorg.plots.map((p) => [p.kind, Math.round(p.x), Math.round(p.z), p.quarter]), heroSites: heroSites.length,
    houses: homes.sites.map((q) => [q.hero.id, +q.cx.toFixed(1), +q.cz.toFixed(1), +q.y.toFixed(2), +q.u[0].toFixed(3), +q.u[1].toFixed(3), q.hero.paintName, q.quarter]) };
  console.info('havana: reorganization', JSON.stringify({ reorg: { ...reorg.stats, byModel: undefined, byQuarter: undefined }, byQuarter }));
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
        float px = fwidth( vWetW.x ) + fwidth( vWetW.z ), fine = 1.0 - smoothstep( 0.04, 0.2, px );   // (what is smaller than a pixel fades out)
        float gB = texture2D( uDryMap, vWetW.xz * 0.083 ).g, gS = texture2D( uDryMap, vWetW.zx * 1.9 ).r;
        // pale gold sand: broad warm and pale patches, wind ripples, grains and broken shell
        vec3 sandC = mix( vec3( 0.60, 0.48, 0.29 ), vec3( 0.71, 0.61, 0.43 ), gN ) * ( 0.88 + 0.2 * gF );
        float rip = sin( dot( vWetW.xz, vec2( 1.7, 4.6 ) ) + gB * 9.0 + gN * 14.0 );
        sandC *= 1.0 + 0.075 * rip * smoothstep( 0.35, 0.7, gB ) * ( 1.0 - smoothstep( 0.1, 0.45, px ) );
        sandC *= 1.0 + fine * ( 0.5 * smoothstep( 0.72, 0.9, gS ) - 0.22 * smoothstep( 0.3, 0.1, gS ) );
        // the tide: sand still wet at the water's edge, and above it the line of weed and shell the last high water left
        float lap = vWetW.y + ( gB - 0.5 ) * 0.22;
        float wet = 1.0 - smoothstep( 0.02, 0.42, lap );
        sandC = mix( sandC, sandC * vec3( 0.56, 0.54, 0.52 ), wet );
        float wrack = ( 1.0 - smoothstep( 0.03, 0.09, abs( lap - 0.62 ) ) ) * smoothstep( 0.42, 0.7, gF ) * ( 1.0 - smoothstep( 0.3, 1.2, px ) );
        sandC = mix( sandC, vec3( 0.10, 0.085, 0.045 ), wrack * 0.75 );
        sandC = mix( sandC, sandC * vec3( 0.72, 0.86, 0.82 ), 1.0 - smoothstep( -1.6, -0.25, vWetW.y ) );   // (seen through the water)
        diffuseColor.rgb = mix( diffuseColor.rgb, sandC, sand );
        diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.06, 1.0, 0.86 ), smoothstep( 60.0, 130.0, vWetW.y ) * 0.6 );
        vec3 gNrm = normalize( cross( dFdx( vWetW ), dFdy( vWetW ) ) );
        float slope = 1.0 - smoothstep( 0.72, 0.95, abs( gNrm.y ) );
        diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.62, 0.78, 0.55 ), slope * 0.75 );
        float bare = 1.0 - smoothstep( 0.5, 0.68, abs( gNrm.y ) + ( gN - 0.5 ) * 0.25 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.195, 0.18 ) * ( 0.75 + 0.5 * gF ), bare * 0.9 );
      }`);
  };
  m.customProgramCacheKey = function () { return 'map1972-ground2|' + key.call(this); };
  return m;
}

/** Where trees and grass may grow: not on a road or its pavement, not under a house or on a site, not on the airfield. `town`: within 45 m of a street. */
function openGround(roads, lines, houses, inSite, hAt, meta, X0, Z0, cols, rows, S, grid) {
  const C = 2, W = Math.ceil(((cols - 1) * S) / C), D = Math.ceil(((rows - 1) * S) / C);
  const road = new Uint8Array(W * D), house = new Uint8Array(W * D), gardens = new Uint8Array(W * D), town = new Uint8Array(W * D);
  const mark = (arr, x, z, r, v = 1) => {
    for (let i = Math.floor((x - r - X0) / C); i <= Math.floor((x + r - X0) / C); i++) for (let j = Math.floor((z - r - Z0) / C); j <= Math.floor((z + r - Z0) / C); j++) {
      if (i < 0 || j < 0 || i >= W || j >= D) continue;
      const cx = X0 + (i + 0.5) * C, cz = Z0 + (j + 0.5) * C;
      if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r) arr[j * W + i] = Math.max(arr[j * W + i], v);
    }
  };
  for (const l of lines) for (const [x, z] of l.pts) { mark(town, x, z, l.hw + SIDEWALK + 45); mark(road, x, z, l.hw + SIDEWALK + 1, 2); mark(road, x, z, l.hw + SIDEWALK + (l.kind === 'main' ? 8 : 3), 1); }
  for (const [x, z, , w, d] of houses) { mark(house, x, z, Math.hypot(w, d) / 2 + 2.5, 1); mark(gardens, x, z, Math.hypot(w, d) / 2 + 30, 1); }
  const airport = meta.airportHeight;
  return (x, z) => {
    const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C);
    if (i < 0 || j < 0 || i >= W || j >= D) return null;
    const k = j * W + i, y = hAt(x, z);
    if (road[k] === 2 || house[k] || inSite(x, z, 1)) return null;
    if (Math.abs(y - airport) < 0.3) return null;
    return { roadside: road[k] === 1, garden: gardens[k] === 1, shore: y < 6, town: town[k] === 1 };
  };
}

/** Trees, palms and bushes: woods up the hills, palms along the shore and the main roads, a few in the gardens, palms round the parks. Each trunk is solid. */
function plantScenery(scene, grid, hAt, free, X0, Z0, W, D, parks, formal = null, gardens = [], noTrees = null, raised = [], plans = [], paved = null) {
  const TILE = 250;
  let s = 72; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tiles = new Map();
  const add = (kind, x, z, sc, y = hAt(x, z)) => {   // (y: planted up on a terrace)
    if (paved?.(x, z)) { rnd(); rnd(); return; }   // (a park's walk, out to the pavement; the numbers drawn all the same: every other tree stays where it was)
    const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
    let t = tiles.get(k); if (!t) tiles.set(k, (t = { tree: [], palm: [], bush: [], cx: (Math.floor(x / TILE) + 0.5) * TILE, cz: (Math.floor(z / TILE) + 0.5) * TILE }));
    t[kind].push([x, y, z, sc, rnd() * 6.283, rnd()]);
    if (kind !== 'bush') grid.add({ x0: x - 0.3 * sc, z0: z - 0.3 * sc, x1: x + 0.3 * sc, z1: z + 0.3 * sc, h: y + 8 * sc, small: true });
  };
  for (let i = 0; i < (W * D) / 80; i++) {
    const x = X0 + rnd() * W, z = Z0 + rnd() * D;
    const y = hAt(x, z), f = free(x, z);
    if (y < 1.2 || !f || formal?.lawn(x, z) || noTrees?.(x, z)) continue;   // (no trees inside El Morro's fence)   // (the Capitolio's lawns are kept: only their own palms)
    const r = rnd();
    if (f.shore && r < 0.16) add('palm', x, z, 0.85 + rnd() * 0.35);
    else if (f.roadside && r < 0.07) add('palm', x, z, 0.95 + rnd() * 0.3);
    else if (f.town && y < 30 && r < 0.15) add(rnd() < 0.5 ? 'tree' : rnd() < 0.6 ? 'palm' : 'bush', x, z, 0.8 + rnd() * 0.5);   // the open ground of the town (a park, a vacant block): shade within reach of a street
    else if (f.garden && r < 0.06) add(rnd() < 0.55 ? 'tree' : rnd() < 0.5 ? 'palm' : 'bush', x, z, 0.7 + rnd() * 0.5);
    else if (!f.garden && y > 30 && r < 0.25 + Math.min(y / 300, 0.45)) add(rnd() < 0.75 ? 'tree' : 'bush', x, z, 0.8 + rnd() * 0.8);
    else if (!f.garden && r < 0.035) add(rnd() < 0.6 ? 'tree' : 'bush', x, z, 0.7 + rnd() * 0.7);
  }
  // the Capitolio's royal palms, in their rows
  if (formal) for (const [x, z, sc] of formal.palms) add('palm', x, z, sc * (0.95 + rnd() * 0.12));
  // the gardens of the new villas, mansions and hotels (reorganize.js)
  for (const [kind, x, z, sc] of gardens) if (hAt(x, z) > 1.2) add(kind, x, z, sc);
  // the parks as planned (parks.js); without their plan, royal palms round the edge
  for (const P of plans) for (const [kind, x, z, sc] of P.plants) add(kind, x, z, sc * (0.94 + rnd() * 0.12));
  if (!plans.length) for (const p of parks) {
    const n = p.kind === 'plaza' ? 12 : 16;
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2, u = Math.cos(t) * (p.hw - 3), v = Math.sin(t) * (p.hd - 3);
      add('palm', p.cx + u * p.c + v * p.s, p.cz - u * p.s + v * p.c, 1 + rnd() * 0.2);
    }
  }
  for (const [kind, x, z, sc, y] of raised) add(kind, x, z, sc, y);   // the hospital's, on its terrace
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  const PLACE = {
    tree: (e) => [e[0], e[1] - 0.1, e[2], e[3], e[3] * (0.9 + e[5] * 0.4), e[3], e[4]],
    palm: (e) => [e[0], e[1] - 0.1, e[2], e[3], e[3], e[3], e[4]],
    bush: (e) => [e[0], e[1] - 0.05, e[2], e[3], e[3], e[3], e[4]],
  };
  // each copy's ball for the culling (viewcull.js): [x, y, z, r, h], from the kind's size (top of the crown, reach of the crown or fronds, +1 m of sway)
  const SIZE = { tree: [6.6, 2.4], palm: [12.5, 3.8], bush: [1.9, 1.6] };
  const ball = (kind, e) => { const [x, y, z, sx, sy] = PLACE[kind](e), top = SIZE[kind][0] * sy, r = Math.max(top / 2, SIZE[kind][1] * sx) + 1; return [x, y + top / 2, z, r, top]; };
  // One mesh for each part of a kind, for the whole island, not one for each tile (dozens of draw calls a frame saved): the tiles' copies
  // stand in it tile after tile, and each frame the ones in view are packed at its front (viewcull.js cullRuns). A second set of meshes holds
  // the copies whose shadows can fall into the view, and only the shadow maps draw it (shadows.js: layer SHADOW), as far as the cascades reach.
  const group = new THREE.Group(), list = [...tiles.values()], pools = [];
  group.name = 'greenery'; // (never moved, only packed: statics.js)
  for (const t of list) {
    // the tile's ball holds every copy's ball, and throws a shadow as long as the tallest one's
    let y0 = Infinity, y1 = -Infinity, rh = 0, top = 0;
    for (const kind of ['tree', 'palm', 'bush']) for (const e of t[kind]) { const [x, y, z, r, h] = ball(kind, e); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); rh = Math.max(rh, Math.hypot(x - t.cx, z - t.cz) + r); top = Math.max(top, h); }
    if (y1 > y0) t.ball = [t.cx, (y0 + y1) / 2, t.cz, Math.hypot(rh, (y1 - y0) / 2), top];
  }
  for (const lod of [0, 1]) for (const kind of ['tree', 'palm', 'bush']) {
    const all = [], runs = [];
    for (const t of list) if (t[kind].length) { runs.push({ t, from: all.length, to: all.length + t[kind].length, mode: 0 }); all.push(...t[kind]); }
    if (!all.length) continue;
    const balls = all.map((e) => ball(kind, e));
    const make = () => sceneryParts(kind, lod).map(([geo, mat, tinted]) => {
      const m = new THREE.InstancedMesh(geo, mat, all.length);
      all.forEach((e, n) => {
        const [x, y, z, sx, sy, sz, ry] = PLACE[kind](e);
        m.setMatrixAt(n, M4.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), SC.set(sx, sy, sz)));
        if (tinted) m.setColorAt(n, C.setRGB(0.8 + ((e[4] * 7.13) % 1) * 0.26, 0.86 + ((e[4] * 3.31) % 1) * 0.2, 0.76 + ((e[4] * 5.77) % 1) * 0.22));
      });
      m.castShadow = true; m.receiveShadow = !tinted; m.customDepthMaterial = depthMaterial(mat);
      m.frustumCulled = false; group.add(m); return m;   // (its copies are culled one by one: update)
    });
    const seen = make(), shade = make();
    for (const m of shade) { m.layers.set(SHADOW); if (kind !== 'bush') m.layers.enable(BIG); m.receiveShadow = false; }
    pools.push({ lod, runs, seen: new Culled(seen, balls), shade: new Culled(shade, balls) });
  }
  scene.add(group);
  return {
    group,
    update(dt, camera) {
      tickWind(dt);
      const p = camera.position, R = loadRadius(), nearD = R ? Math.min(420, R * 0.5 + 60) : 420, farD = R ? R + 200 : 2600;   // (a tile is 250 m: its middle may be 180 m from its edge)
      for (const t of list) {
        const d = Math.hypot(t.cx - p.x, t.cz - p.z) + Math.max(0, p.y - 300) * 0.6;
        t.lod = d < nearD ? 0 : d < farD ? 1 : -1;
        t.mode = t.lod >= 0 && t.ball ? tileMode(seenView, ...t.ball) : 0;
      }
      // (no cascades, at the lowest shadow settings: the drawn copies cast into the one shadow map themselves)
      const reach = shadowReach();
      for (const P of pools) {
        for (const r of P.runs) r.mode = r.t.lod === P.lod ? r.t.mode : 0;
        P.seen.cullRuns(P.runs, seenView, Infinity, !reach);
        P.shade.cullRuns(P.runs, seenView, reach);
        for (const m of P.seen.meshes) m.castShadow = !reach;
      }
    },
  };
}

// ---------------------------------------------------------------- the landmarks' spots
function landmarkSpots(H, cols, rows, S, X0, Z0, hAt, lines, idx, meta) {
  const KM = (kp) => K(...kp), mark = (name) => MARKS.find((m) => m[0].startsWith(name))[1];
  const spots = { morro: KM(mark('Castillo')), radio: KM(mark('Torre de Radio')) };
  // (no airport: the old airfield, the Aeropuerto quarter, is left as bare levelled ground)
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
  const g = new THREE.Group(); g.name = 'safehouse'; g.position.set(s.cx, s.y, s.cz); g.rotation.y = s.a; scene.add(g);
  const M = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  // every box of one colour is one mesh (merged at the end): 8 draw calls for the house instead of 92, in the picture and in each shadow map
  const parts = new Map(), add = (geo, m) => { (parts.get(m) || parts.set(m, []).get(m)).push(geo); };
  const box = (w, h, d, x, y, z, m) => add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), m);
  const w = s.hw * 2 - 2, d = s.hd * 2 - 2;
  box(w, 7.4, d, 0, -1, 0, M('#c9b48a'));                                    // the walls (a metre into the ground: it stands on a slope)
  box(w + 0.6, 0.4, d + 0.6, 0, 6.4, 0, M('#a99a78'));                          // the cornice
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2 + 0.6, 2.2, d / Math.SQRT2 + 0.6), M('#a4513a'));
  roof.position.y = 6.8 + 1.1; roof.castShadow = true; g.add(roof);
  // the front (on the street side, +z) with its green door in a stone frame on a step; every wall has its windows, each with a frame, a sill
  // and two shutters, so the house you start beside is not a bare box
  const trim = M('#e4d9bd'), shut = M('#2f6b3a'), glass = M('#2c3a42'), dark = M('#4a3320');
  box(2.3, 3.2, 0.1, 0, 0, d / 2 + 0.02, trim);                                // the door's frame
  box(1.6, 2.6, 0.14, 0, 0, d / 2 + 0.06, shut);                               // the green door
  box(0.1, 0.9, 0.16, 0.45, 1.0, d / 2 + 0.08, dark);                          // its panel
  box(2.8, 0.2, 0.9, 0, -0.1, d / 2 + 0.4, M('#b8ad94'));                      // the step
  // a window at u along a wall, y up it: face 'z' (the front, +1, or the back, -1) or 'x' (the right side, +1, or the left, -1)
  const win = (face, sg, u, y) => {
    const side = face === 'x', n0 = sg * (side ? w / 2 : d / 2);
    const put = (bw, bh, bd, a, oy, n, m) => {   // a box bw along the wall, bh high, bd out from it, a along, n out
      add(new THREE.BoxGeometry(side ? bd : bw, bh, side ? bw : bd).translate(side ? n0 + sg * n : u + a, y + oy + bh / 2, side ? u + a : n0 + sg * n), m); };
    put(1.5, 1.8, 0.08, 0, -0.1, 0.02, trim);                                        // the frame
    put(1.1, 1.4, 0.1, 0, 0.1, 0.05, glass);                                         // the glass
    put(0.5, 1.5, 0.1, -0.8, 0.05, 0.07, shut); put(0.5, 1.5, 0.1, 0.8, 0.05, 0.07, shut);   // the shutters
    put(1.7, 0.12, 0.3, 0, -0.2, 0.15, trim);                                        // the sill
  };
  for (const x of [-w / 2 + 1.8, w / 2 - 1.8]) for (const y of [1, 4]) win('z', 1, x, y);   // the front's windows
  win('z', 1, 0, 4);
  for (const sg of [-1, 1]) for (const z of [-d / 4, d / 4]) for (const y of [1, 4]) win('x', sg, z, y);   // both sides
  for (const x of [-w / 4, w / 4]) for (const y of [1, 4]) win('z', -1, x, y);                      // the back
  for (const [m, list] of parts) { const b = new THREE.Mesh(mergeGeometries(list), m); b.castShadow = b.receiveShadow = true; g.add(b); list.forEach((x) => x.dispose()); }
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

/** Names for the longest roads: the main roads first, then the side streets (before the roads are built: the signs carry them). */
function nameLines(lines) {
  const len = (l) => { let s = 0; for (let i = 1; i < l.raw.length; i++) s += Math.hypot(l.raw[i][0] - l.raw[i - 1][0], l.raw[i][1] - l.raw[i - 1][1]); return s; };
  const taken = new Set();   // the streets named already (the Capitolio's: nmcapitolio.js) keep their names, and nobody else gets them
  for (const l of lines) if (l.name) taken.add(l.name);
  for (const [kind, all, min] of [['main', MAIN_NAMES, 200], ['side', SIDE_NAMES, 140]]) {
    const names = all.filter((n) => !taken.has(n));
    const L = lines.filter((l) => l.kind === kind && !l.bridge && !l.name).map((l) => [l, len(l)]).filter(([, n]) => n >= min).sort((p, q) => q[1] - p[1]);
    L.slice(0, names.length).forEach(([l], i) => { l.name = names[i]; });
  }
  const b = lines.find((l) => l.bridge); if (b) b.name = 'PUENTE DE LA BAHÍA';
}
/** The street graph's segments carry their line's name. */
function nameStreets(lines) { for (const l of lines) if (l.name) l.seg.name = l.name; }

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
