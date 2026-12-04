// Roads: the centre lines traced from your drawing (tools/roads.py), laid in Isla Roja's asphalt (its scanned, hex-tiled tar with
// worn wheel paths and gutters, /game/roads.js) and painted like its streets: a double yellow line down the main roads, a dashed
// white one down the side roads, white edge lines on the main roads. Cast-iron street lamps (/game/lamps.js) stand along the main roads.
// Main roads (your black strokes) are wider than side roads (your grey strokes); every one has two lanes.
import * as THREE from 'three';
import { asphaltMaterial, buildPaintStrips } from '/game/roads.js';
import { buildLamps } from '/game/lamps.js';
import { sidewalkMaterial, kerbMaterial, paveLook, WALK_Y, KERB_Y, KERB_W } from '/game/sidewalks.js';

export const ROAD_WIDTH = { main: 22, side: 15 };  // metres: two wide lanes each
export const SIDEWALK = 3.0;                       // the pavement each side: a granite kerb and sett paving (the bake levels the ground under it)
// the asphalt lies on the ground, following it vertex by vertex (across the road too); just a few centimetres up so the ground never
// shows through. Where two roads overlap at a junction the main road lies on top, and side roads differ by a hair so they never flicker
const LIFT = { main: 0.12, side: 0.06 };
const ACROSS = 2.5;                                 // metres between the vertices across a road
const PAINT = 0.035;                                // paint over the asphalt
const STEP = 3;                                     // resample spacing, metres
const JUNCTION = 14;                                // no paint and no lane wear this close to where a road meets another

function resample(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  return out;
}

// distance from point p to segment ab
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
// a direction as the doubled angle the asphalt shader takes (the same for a street and its reverse)
const dir2 = (dx, dz) => { const l = Math.hypot(dx, dz) || 1, x = dx / l, z = dz / l; return [z * z - x * x, 2 * x * z]; };

/**
 * Sidewalks for people along both sides of every road: Isla Roja's granite kerb at the asphalt's edge, then sett paving out to SIDEWALK,
 * finished with a granite edging stone where it meets the grass. Each follows the ground like the road does. Where another road crosses,
 * the pavement stops at its kerb; where two pavements would overlap, the main road's (or else the earlier road's) runs through.
 */
function buildSidewalks(world, lines, onOther) {
  const STYLES = ['habana', 'centro', 'vedado', 'vieja'], CHUNK = 24, KERB_STONE = 0.9, SKIRT = 0.3;
  const W = { P: [], A: [], B: [], I: [] }, K = { P: [], U: [], C: [], I: [] };
  const rank = (l, li) => (l.kind === 'main' ? 0 : 1e6) + li;           // who runs through where two pavements meet
  // how far a point is from the far edge of the pavement of any road that outranks this one (negative: on that pavement)
  const CELL = 40, grid = new Map();
  lines.forEach((l, li) => { for (let i = 1; i < l.pts.length; i++) { const k = `${Math.floor(l.pts[i][0] / CELL)},${Math.floor(l.pts[i][1] / CELL)}`; (grid.get(k) || grid.set(k, []).get(k)).push([li, i]); } });
  function onHigher(li, x, z) {
    let best = Infinity; const me = rank(lines[li], li), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [lj, i] of grid.get(`${cx + a},${cz + b}`) || []) {
      if (lj === li || rank(lines[lj], lj) > me) continue;
      const p = lines[lj].pts, ax = p[i - 1][0], az = p[i - 1][1], dx = p[i][0] - ax, dz = p[i][1] - az, L2 = dx * dx + dz * dz;
      const t = L2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - lines[lj].hw - SIDEWALK);
    }
    return best;
  }
  // a quad, wound to face `want`
  function quad(buf, a0, a1, b0, b1, want) {
    const P = buf.P, v = (i, k) => P[i * 3 + k];
    const e1 = [v(b0, 0) - v(a0, 0), v(b0, 1) - v(a0, 1), v(b0, 2) - v(a0, 2)], e2 = [v(a1, 0) - v(a0, 0), v(a1, 1) - v(a0, 1), v(a1, 2) - v(a0, 2)];
    const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (c[0] * want[0] + c[1] * want[1] + c[2] * want[2] >= 0) buf.I.push(a0, b0, a1, a1, b0, b1); else buf.I.push(a0, a1, b0, a1, b1, b0);
  }
  const col = new THREE.Color();

  lines.forEach((l, li) => {
    const { pts, hw } = l, n = pts.length;
    if (n < 2) return;
    const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const tan = pts.map((_, i) => {
      const [x0, z0] = pts[Math.max(i - 1, 0)], [x1, z1] = pts[Math.min(i + 1, n - 1)];
      const L = Math.hypot(x1 - x0, z1 - z0) || 1; return [(x1 - x0) / L, (z1 - z0) / L];
    });
    const look = paveLook(pts[0][0], pts[0][1], 0, STYLES[li % 4]);
    col.set(look.kerb);
    // each stretch of ~24 m is laid square to its own bit of road
    const chunkA = new Map();
    const attrA = (c) => {
      if (!chunkA.has(c)) {
        const i0 = s.findIndex((v) => v >= c * CHUNK), i1 = Math.max(i0, s.findLastIndex((v) => v < (c + 1) * CHUNK));
        const tx = pts[i1][0] - pts[i0][0], tz = pts[i1][1] - pts[i0][1], L = Math.hypot(tx, tz);
        const [ux, uz] = L > 0.5 ? [tx / L, tz / L] : tan[i0];
        chunkA.set(c, [(pts[i0][0] + pts[i1][0]) / 2, (pts[i0][1] + pts[i1][1]) / 2, Math.atan2(-uz, ux) + look.a, look.tile]);
      }
      return chunkA.get(c);
    };
    const B = [look.seed, look.stone, look.contrast, look.wear];

    for (const side of [-1, 1]) {
      const at = (i, o) => { const x = pts[i][0] - tan[i][1] * o * side, z = pts[i][1] + tan[i][0] * o * side; return [x, z, world.heightAt(x, z) + LIFT.main]; };
      const ok = pts.map((_, i) => {
        for (const o of [hw + 0.2, hw + KERB_W + 0.5, hw + SIDEWALK * 0.6, hw + SIDEWALK]) {
          const [x, z, g] = at(i, o);
          if (g < 0.9 || onOther(li, x, z) < 0.3 || onHigher(li, x, z) < 0) return false;
        }
        return true;
      });
      // one cross-section's vertices at point i, for paving stretch c
      const row = (i, c) => {
        const no = [-tan[i][1] * side, tan[i][0] * side], A = attrA(c), r = {};
        const w = (o, dy) => { const [x, z, g] = at(i, o); W.P.push(x, g + dy, z); W.A.push(...A); W.B.push(...B); return W.P.length / 3 - 1; };
        r.walk = [w(hw + KERB_W - 0.02, WALK_Y), w(hw + (KERB_W + SIDEWALK) / 2, WALK_Y), w(hw + SIDEWALK, WALK_Y)];
        const k = (o, dy, v) => { const [x, z, g] = at(i, o); K.P.push(x, g + dy, z); K.U.push(s[i] / KERB_STONE, v); K.C.push(col.r, col.g, col.b); return K.P.length / 3 - 1; };
        r.face = [k(hw, -0.06, 0), k(hw, KERB_Y, 0.7)];                                   // the kerb's face to the road
        r.top = [k(hw, KERB_Y, 0.7), k(hw + KERB_W, KERB_Y, 1)];                           // its top
        r.back = [k(hw + KERB_W, KERB_Y, 1), k(hw + KERB_W, WALK_Y - 0.01, 0.95)];         // its back, down to the setts
        r.skirt = [k(hw + SIDEWALK, WALK_Y + 0.02, 0.6), k(hw + SIDEWALK, -SKIRT, 0)];     // the edging stone to the grass
        r.no = no; r.i = i;
        return r;
      };
      const cap = (r, dir) => {                                                       // close off where a pavement stops
        const i = r.i, k = (o, dy) => { const [x, z, g] = at(i, o); K.P.push(x, g + dy, z); K.U.push(o / KERB_STONE, dy + SKIRT); K.C.push(col.r, col.g, col.b); return K.P.length / 3 - 1; };
        const t0 = k(hw, KERB_Y), t1 = k(hw + KERB_W, KERB_Y), t2 = k(hw + KERB_W, WALK_Y), t3 = k(hw + SIDEWALK, WALK_Y);
        const b0 = k(hw, -0.06), b1 = k(hw + KERB_W, -SKIRT), b3 = k(hw + SIDEWALK, -SKIRT);
        const want = [tan[i][0] * dir, 0, tan[i][1] * dir];
        quad(K, b0, b1, t0, t1, want); quad(K, b1, b3, t2, t3, want);
      };
      let prev = null;
      for (let i = 0; i < n; i++) {
        if (!ok[i] || (i > 0 && !ok[i - 1])) { if (prev) cap(prev, 1); prev = null; if (!ok[i]) continue; }
        const c = Math.floor(s[i] / CHUNK);
        if (!prev) { prev = row(i, c); prev.c = c; cap(prev, -1); continue; }
        if (prev.c !== c) { prev = row(i - 1, c); prev.c = c; }                     // a new stretch starts: the last row again, in its frame
        const cur = row(i, c); cur.c = c;
        const up = [0, 1, 0], toRoad = [-cur.no[0], 0, -cur.no[1]], away = [cur.no[0], 0, cur.no[1]];
        for (let j = 0; j < 2; j++) quad(W, prev.walk[j], prev.walk[j + 1], cur.walk[j], cur.walk[j + 1], up);
        quad(K, prev.face[0], prev.face[1], cur.face[0], cur.face[1], toRoad);
        quad(K, prev.top[0], prev.top[1], cur.top[0], cur.top[1], up);
        quad(K, prev.back[0], prev.back[1], cur.back[0], cur.back[1], away);
        quad(K, prev.skirt[0], prev.skirt[1], cur.skirt[0], cur.skirt[1], away);
        prev = cur;
      }
      if (prev) cap(prev, 1);
    }
  });

  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(W.P, 3));
  wg.setAttribute('aPaveA', new THREE.Float32BufferAttribute(W.A, 4));
  wg.setAttribute('aPaveB', new THREE.Float32BufferAttribute(W.B, 4));
  wg.setIndex(W.I); wg.computeVertexNormals();
  const kg = new THREE.BufferGeometry();
  kg.setAttribute('position', new THREE.Float32BufferAttribute(K.P, 3));
  kg.setAttribute('uv', new THREE.Float32BufferAttribute(K.U, 2));
  kg.setAttribute('color', new THREE.Float32BufferAttribute(K.C, 3));
  kg.setIndex(K.I); kg.computeVertexNormals();
  const walk = new THREE.Mesh(wg, sidewalkMaterial()), kerb = new THREE.Mesh(kg, kerbMaterial());
  walk.receiveShadow = kerb.receiveShadow = true; kerb.castShadow = true;
  walk.name = 'sidewalks'; kerb.name = 'kerbs';
  return [walk, kerb];
}

export async function buildRoads(world) {
  const { roads } = await (await fetch('data/roads.json')).json();
  const lines = roads.map((r) => ({
    kind: r.kind, hw: ROAD_WIDTH[r.kind] / 2,
    pts: resample(r.pts.map(([px, py]) => world.pxToWorld(px, py)), STEP),
  }));

  // segments in a coarse grid, to find which roads an end touches
  const CELL = 40, grid = new Map();
  const key = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  lines.forEach((l, li) => {
    for (let i = 1; i < l.pts.length; i++) {
      const k = key(l.pts[i][0], l.pts[i][1]);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push([li, i]);
    }
  });
  function widestTouching(li, x, z, reach) {
    let w = 0;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const [lj, i] of grid.get(`${cx + a},${cz + b}`) || []) {
        if (lj === li) continue;
        const p = lines[lj].pts, d = segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]);
        if (d <= reach + lines[lj].hw) w = Math.max(w, lines[lj].hw);
      }
    }
    return w;
  }
  /** How far a point is from the edge of any other road (negative: on it). */
  function onOther(li, x, z) {
    let best = Infinity;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const [lj, i] of grid.get(`${cx + a},${cz + b}`) || []) {
        if (lj === li) continue;
        const p = lines[lj].pts;
        best = Math.min(best, segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) - lines[lj].hw);
      }
    }
    return best;
  }

  const pos = [], road = [], dir = [], idx = [];
  const strips = [], lampList = [];
  const vert = (x, y, z, lat, hw, k, d) => { pos.push(x, y, z); road.push(lat, hw, k); dir.push(d[0], d[1]); return pos.length / 3 - 1; };
  const YELLOW = '#e8b828', WHITE = '#efeee8';

  lines.forEach((l, li) => {
    const { pts, hw } = l, n = pts.length;
    const ys = [], nrm = [];
    // how far each point is from a junction (an end that meets another road, or a road crossing this one)
    const endsMeet = [widestTouching(li, ...pts[0], 1.5) > 0, widestTouching(li, ...pts[n - 1], 1.5) > 0];
    const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const crossing = pts.map(([x, z]) => onOther(li, x, z) < 1);
    const toJunction = pts.map((_, i) => {
      let d = Math.min(endsMeet[0] ? s[i] : Infinity, endsMeet[1] ? s[n - 1] - s[i] : Infinity);
      for (let j = Math.max(0, i - 8); j < Math.min(n, i + 9); j++) if (crossing[j]) d = Math.min(d, Math.abs(s[j] - s[i]));
      return d;
    });
    const lift = LIFT[l.kind] + (l.kind === 'side' ? (li % 4) * 0.008 : 0);
    const on = (x, z) => world.heightAt(x, z) + lift;              // the road's surface: the ground, just above it
    const NX = Math.max(2, Math.ceil((2 * hw) / ACROSS));
    for (let i = 0; i < n; i++) {
      const [x, z] = pts[i];
      const [x0, z0] = pts[Math.max(i - 1, 0)], [x1, z1] = pts[Math.min(i + 1, n - 1)];
      let tx = x1 - x0, tz = z1 - z0; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      const nx = -tz, nz = tx;
      ys.push(on(x, z)); nrm.push([nx, nz]);
      const k = Math.min(1, Math.max(0, (toJunction[i] - 4) / (JUNCTION - 4))), d = dir2(tx, tz);
      // a row of vertices from the left kerb to the right one, each on the ground under it
      const row = [];
      for (let j = 0; j <= NX; j++) {
        const o = -hw + (2 * hw * j) / NX, px = x + nx * o, pz = z + nz * o;
        row.push(vert(px, on(px, pz), pz, o, hw, k, d));
      }
      if (i > 0) for (let j = 0; j < NX; j++) {                     // wound to face up
        const p0 = row[j] - (NX + 1), p1 = row[j + 1] - (NX + 1);
        idx.push(p0, p1, row[j], p1, row[j + 1], row[j]);
      }
    }
    // where this road ends on another one, round the end off so the corner closes (never wider than the road it meets); dead ends stay square
    for (const end of [0, n - 1]) {
      const [x, z] = pts[end];
      const r = Math.min(hw, widestTouching(li, x, z, 1.5));
      if (r <= 0) continue;
      const seg = 16, d = dir2(...nrm[end]), at = (px, pz) => on(px, pz) - 0.005;
      const c = vert(x, at(x, z), z, 0, hw, 0, d);
      let pi = -1, po = -1;
      for (let k = 0; k <= seg; k++) {                                // two rings, each vertex on the ground
        const a = (k / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const vi = vert(x + ca * r * 0.5, at(x + ca * r * 0.5, z + sa * r * 0.5), z + sa * r * 0.5, r * 0.5, hw, 0, d);
        const vo = vert(x + ca * r, at(x + ca * r, z + sa * r), z + sa * r, r, hw, 0, d);
        if (pi >= 0) idx.push(c, vi, pi, pi, vo, po, pi, vi, vo);
        pi = vi; po = vo;
      }
    }

    // paint: runs of points clear of the junctions
    const runs = []; let run = null;
    for (let i = 0; i < n; i++) {
      if (toJunction[i] > JUNCTION) { if (!run) runs.push((run = [])); run.push(i); } else run = null;
    }
    const along = (i, off) => { const x = pts[i][0] + nrm[i][0] * off, z = pts[i][1] + nrm[i][1] * off; return [x, on(x, z) + PAINT, z]; };
    for (const r of runs) {
      if (r.length < 2) continue;
      if (l.kind === 'main') {
        for (const off of [-0.16, 0.16]) strips.push({ pts: r.map((i) => along(i, off)), width: 0.13, color: YELLOW });
        for (const off of [-(hw - 0.55), hw - 0.55]) strips.push({ pts: r.map((i) => along(i, off)), width: 0.16, color: WHITE });
      } else {
        for (let j = 0; j + 1 < r.length; j += 3) strips.push({ pts: [along(r[j], 0), along(r[j + 1], 0)], width: 0.14, color: WHITE });
      }
    }
    // lamps: along the main roads, every ~40 m, on alternate sides, just off the kerb
    if (l.kind === 'main') {
      let next = 20, side = 1;
      for (let i = 0; i < n; i++) {
        if (s[i] < next || toJunction[i] < JUNCTION) continue;
        next = s[i] + 40; side = -side;
        const off = hw + 1.1, x = pts[i][0] + nrm[i][0] * off * side, z = pts[i][1] + nrm[i][1] * off * side;
        if (onOther(li, x, z) < 2 || world.heightAt(x, z) < 1) continue;
        lampList.push([x, z, Math.atan2(-nrm[i][0] * side, -nrm[i][1] * side), world.heightAt(x, z) - 0.05]);
      }
    }
  });

  const walks = buildSidewalks(world, lines, onOther);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 3));
  geo.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geo, asphaltMaterial());
  mesh.receiveShadow = true;
  group.add(mesh);
  group.add(...walks);
  buildPaintStrips(group, strips);
  const lamps = buildLamps(group, lampList, () => ({}));        // (no collision boxes here: the car bumps only houses)
  lamps.setNight(0);
  return { mesh: group, lines, lamps, count: { lamps: lampList.length } };
}
