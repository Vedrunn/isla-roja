// The roads of the 1972 map (newmap/data/roads.json, traced from the drawing): the game's asphalt laid on the ground vertex by vertex,
// its paint (a double yellow line down the main roads, a dashed white one down the side roads, white edge lines on the main roads),
// the granite kerbs and sett pavements either side, and cast-iron street lamps along the main roads. It also hands back what the rest
// of the game needs from them: the stretches of pavement people walk along, and the pavements' outlines (city.sidewalks).
// Main roads are 19 m wide and side roads 13 m, each with two lanes; the pavements are 3 m.
import * as THREE from 'three';
import { asphaltMaterial, buildPaintStrips } from './roads.js';
import { buildLamps } from './lamps.js';
import { sidewalkMaterial, kerbMaterial, paveLook, WALK_Y, KERB_Y, KERB_W } from './sidewalks.js';

export const ROAD_WIDTH = { main: 19, side: 13 };   // (newmap/tools/world.py ROAD_HALF_M: the bake levels the ground for these)
export const SIDEWALK = 3.0;
// the asphalt lies just over the ground (the terrain itself is drawn 10 cm lower, so it never shows through); where two roads overlap at a
// junction the main road lies on top, and side roads differ by a hair so they never flicker
export const LIFT = { main: 0.03, side: 0.0 };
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
  const CELL = 40, grid = new Map();
  lines.forEach((l, li) => { for (let i = 1; i < l.pts.length; i++) { const k = `${Math.floor(l.pts[i][0] / CELL)},${Math.floor(l.pts[i][1] / CELL)}`; (grid.get(k) || grid.set(k, []).get(k)).push([li, i]); } });
  const each = (x, z, f) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [lj, i] of grid.get(`${cx + a},${cz + b}`) || []) f(lj, i);
  };
  return {
    /** How far (x, z) is from the edge of any road but li (negative: on it). */
    onOther(li, x, z) { let best = Infinity; each(x, z, (lj, i) => { if (lj === li) return; const p = lines[lj].pts; best = Math.min(best, segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) - lines[lj].hw); }); return best; },
    /** How far (x, z) is from the edge of any road at all. */
    onAny(x, z) { return this.onOther(-1, x, z); },
    widestTouching(li, x, z, reach) { let w = 0; each(x, z, (lj, i) => { if (lj === li) return; const p = lines[lj].pts; if (segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) <= reach + lines[lj].hw) w = Math.max(w, lines[lj].hw); }); return w; },
    each,
  };
}

/**
 * The pavements: Isla Roja's granite kerb at the asphalt's edge, sett paving out to SIDEWALK, an edging stone where it meets the grass.
 * Where another road crosses, the pavement stops at its kerb; where two would overlap, the main road's (or the earlier road's) runs through.
 * Returns the meshes, the walking stretches ({cx, cz, a, len}: down the middle of the paving) and the paving's outline boxes.
 */
function buildSidewalks(hAt, lines, idx) {
  const STYLES = ['habana', 'centro', 'vedado', 'vieja'], CHUNK = 24, KERB_STONE = 0.9, SKIRT = 0.3;
  const W = { P: [], A: [], B: [], I: [] }, K = { P: [], U: [], C: [], I: [] }, walks = [], boxes = [];
  const rank = (l, li) => (l.kind === 'main' ? 0 : 1e6) + li;
  const onHigher = (li, x, z) => {
    let best = Infinity; const me = rank(lines[li], li);
    idx.each(x, z, (lj, i) => {
      if (lj === li || rank(lines[lj], lj) > me) return;
      const p = lines[lj].pts; best = Math.min(best, segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) - lines[lj].hw - SIDEWALK);
    });
    return best;
  };
  function quad(buf, a0, a1, b0, b1, want) {
    const P = buf.P, v = (i, k) => P[i * 3 + k];
    const e1 = [v(b0, 0) - v(a0, 0), v(b0, 1) - v(a0, 1), v(b0, 2) - v(a0, 2)], e2 = [v(a1, 0) - v(a0, 0), v(a1, 1) - v(a0, 1), v(a1, 2) - v(a0, 2)];
    const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (c[0] * want[0] + c[1] * want[1] + c[2] * want[2] >= 0) buf.I.push(a0, b0, a1, a1, b0, b1); else buf.I.push(a0, a1, b0, a1, b1, b0);
  }
  const col = new THREE.Color();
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
    const look = paveLook(pts[0][0], pts[0][1], 0, STYLES[li % 4]);
    col.set(look.kerb);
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
      // The paving itself follows the line's points, plus, where it starts or stops between two of them, the exact point where it does:
      // so it runs right up to the kerb (or the pavement) of the road it meets, with no strip of grass left at the corner.
      const P = [], T = [], SS = [], OK = [];
      const put = (x, z, tx, tz, sv, k) => { P.push([x, z]); T.push([tx, tz]); SS.push(sv); OK.push(k); };
      for (let i = 0; i < n; i++) {
        if (i > 0 && ok[i] !== ok[i - 1]) {
          const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [tax, taz] = tan[i - 1], [tbx, tbz] = tan[i];
          const pt = (t) => { const tx = tax + (tbx - tax) * t, tz = taz + (tbz - taz) * t, L = Math.hypot(tx, tz) || 1; return [ax + (bx - ax) * t, az + (bz - az) * t, tx / L, tz / L]; };
          let lo = 0, hi = 1; // lo keeps the state of point i - 1, hi that of point i
          for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2, q = pt(m); if (okAt(q[0], q[1], q[2], q[3]) === ok[i - 1]) lo = m; else hi = m; }
          const t = ok[i - 1] ? lo : hi, q = pt(t);
          if (t > 0.02 && t < 0.98) put(q[0], q[1], q[2], q[3], s[i - 1] + (s[i] - s[i - 1]) * t, true);
        }
        put(pts[i][0], pts[i][1], tan[i][0], tan[i][1], s[i], ok[i]);
      }
      const at = (i, o) => { const x = P[i][0] - T[i][1] * o * side, z = P[i][1] + T[i][0] * o * side; return [x, z, hAt(x, z) + LIFT.main]; };
      const row = (i, c) => {
        const no = [-T[i][1] * side, T[i][0] * side], A = attrA(c), r = {};
        const w = (o, dy) => { const [x, z, g] = at(i, o); W.P.push(x, g + dy, z); W.A.push(...A); W.B.push(...B); return W.P.length / 3 - 1; };
        r.walk = [w(hw + KERB_W - 0.02, WALK_Y), w(hw + (KERB_W + SIDEWALK) / 2, WALK_Y), w(hw + SIDEWALK, WALK_Y)];
        const k = (o, dy, v) => { const [x, z, g] = at(i, o); K.P.push(x, g + dy, z); K.U.push(SS[i] / KERB_STONE, v); K.C.push(col.r, col.g, col.b); return K.P.length / 3 - 1; };
        r.face = [k(hw, -0.06, 0), k(hw, KERB_Y, 0.7)];
        r.top = [k(hw, KERB_Y, 0.7), k(hw + KERB_W, KERB_Y, 1)];
        r.back = [k(hw + KERB_W, KERB_Y, 1), k(hw + KERB_W, WALK_Y - 0.01, 0.95)];
        r.skirt = [k(hw + SIDEWALK, WALK_Y + 0.02, 0.6), k(hw + SIDEWALK, -SKIRT, 0)];
        r.no = no; r.i = i;
        return r;
      };
      const cap = (r, dir) => {
        const i = r.i, k = (o, dy) => { const [x, z, g] = at(i, o); K.P.push(x, g + dy, z); K.U.push(o / KERB_STONE, dy + SKIRT); K.C.push(col.r, col.g, col.b); return K.P.length / 3 - 1; };
        const t0 = k(hw, KERB_Y), t1 = k(hw + KERB_W, KERB_Y), t2 = k(hw + KERB_W, WALK_Y), t3 = k(hw + SIDEWALK, WALK_Y);
        const b0 = k(hw, -0.06), b1 = k(hw + KERB_W, -SKIRT), b3 = k(hw + SIDEWALK, -SKIRT);
        const want = [T[i][0] * dir, 0, T[i][1] * dir];
        quad(K, b0, b1, t0, t1, want); quad(K, b1, b3, t2, t3, want);
      };
      let prev = null;
      for (let i = 0; i < P.length; i++) {
        if (!OK[i] || (i > 0 && !OK[i - 1])) { if (prev) cap(prev, 1); prev = null; if (!OK[i]) continue; }
        const c = Math.floor(SS[i] / CHUNK);
        if (!prev) { prev = row(i, c); prev.c = c; cap(prev, -1); continue; }
        if (prev.c !== c) { prev = row(i - 1, c); prev.c = c; }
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
  return { meshes: [walk, kerb], walks, boxes };
}

/**
 * Lay the roads. `lines`: [{kind, hw, pts (resampled every STEP m), yAt?(x, z) for a bridge deck, bridge?}]; `hAt` the ground;
 * `collide(x0, z0, x1, z1, h)` makes a lamp post solid. Returns { group, walks, boxes, lamps, idx }.
 */
export function buildRoads(scene, hAt, lines, collide) {
  const idx = roadIndex(lines);
  const pos = [], road = [], dir = [], ind = [];
  const strips = [], lampList = [];
  const vert = (x, y, z, lat, hw, k, d) => { pos.push(x, y, z); road.push(lat, hw, k); dir.push(d[0], d[1]); return pos.length / 3 - 1; };
  const YELLOW = '#e8b828', WHITE = '#efeee8';

  lines.forEach((l, li) => {
    const { pts, hw } = l, n = pts.length;
    if (n < 2) return;
    const nrm = [];
    const endsMeet = [idx.widestTouching(li, ...pts[0], 1.5) > 0, idx.widestTouching(li, ...pts[n - 1], 1.5) > 0];
    const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const crossing = pts.map(([x, z]) => idx.onOther(li, x, z) < 1);
    const toJunction = pts.map((_, i) => {
      let d = Math.min(endsMeet[0] ? s[i] : Infinity, endsMeet[1] ? s[n - 1] - s[i] : Infinity);
      for (let j = Math.max(0, i - 8); j < Math.min(n, i + 9); j++) if (crossing[j]) d = Math.min(d, Math.abs(s[j] - s[i]));
      return d;
    });
    const lift = LIFT[l.kind] + (l.kind === 'side' ? (li % 4) * 0.006 : 0);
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
    // paint: runs of points clear of the junctions
    const runs = []; let run = null;
    for (let i = 0; i < n; i++) { if (toJunction[i] > JUNCTION) { if (!run) runs.push((run = [])); run.push(i); } else run = null; }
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
    // lamps: along the main roads, every ~40 m on alternate sides, on the pavement just off the kerb
    if (l.kind === 'main' && !l.bridge) {
      let next = 20, side = 1;
      for (let i = 0; i < n; i++) {
        if (s[i] < next || toJunction[i] < JUNCTION) continue;
        next = s[i] + 40; side = -side;
        const off = hw + 1.1, x = pts[i][0] + nrm[i][0] * off * side, z = pts[i][1] + nrm[i][1] * off * side;
        if (idx.onOther(li, x, z) < 2 || hAt(x, z) < 1 || l.keepOff?.(x, z)) continue;
        lampList.push([x, z, Math.atan2(-nrm[i][0] * side, -nrm[i][1] * side), hAt(x, z) + LIFT.main + WALK_Y - 0.02]);
      }
    }
  });

  const side = buildSidewalks(hAt, lines, idx);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 3));
  geo.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 2));
  geo.setIndex(ind);
  geo.computeVertexNormals();
  const group = new THREE.Group(); group.name = 'roads';
  const mesh = new THREE.Mesh(geo, asphaltMaterial());
  mesh.receiveShadow = true; mesh.name = 'asphalt';
  group.add(mesh, ...side.meshes);
  buildPaintStrips(group, strips);
  scene.add(group);
  const lamps = buildLamps(scene, lampList, collide);
  return { group, walks: side.walks, boxes: side.boxes, lamps, idx };
}
