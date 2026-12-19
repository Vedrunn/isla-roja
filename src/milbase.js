// The military base of the Aeropuerto quarter (the old airport field, flat and levelled): a Cold War installation behind a solid wall, laid out from the ground itself
// (it can also be given a quarter with a castle to keep clear of: `anchor`, CASTLE_R):
//   - the base is ALL the dry ground of its quarter that lies clear of the streets, found by a flood fill (the biggest connected piece); a perimeter of fence
//     concrete wall (3 m, barbed wire on top, solid to walk or drive into) follows its real outline and encloses every building (the castle and the
//     lighthouse too), open only at two guarded gates
//   - inside, a main road runs along the long axis of that ground with cross roads over it, joined to both gates; every building stands in a
//     row along one of them, its front to the road, on its own levelled pad (the ground is cut and filled before anything reads it)
//   - what a base needs, in the order it is placed: headquarters, parade ground, barracks, mess halls, a medical post, tank parks, helipads,
//     a motor pool (garages), warehouses and workshops, a fuel depot, ammunition bunkers, a radio and radar station, training grounds, a
//     rifle range, a flagpole; watch towers on the fence, guard posts and a checkpoint at each gate
// Buildings are placeholders (placeholders.js) in olive, military green, grey, concrete and muted beige, each with its dev label. Vehicles:
// AMX-30 tanks in the tank parks, Kaiser Jeep M715 trucks at the garages, Cheyenne helicopters on the helipads (main.js parks them).
import * as THREE from 'three';
import { quarterAt } from './districts.js';
import { Kit, fenceGeometry } from './placeholders.js';

export const CASTLE_R = 62;    // metres kept clear round the castle's spot (the castle is 56 x 40 m, the lighthouse 14 m from its middle)
const ROAD_HW = 3.6, ROAD_CLEAR = 5.4;   // the base's own roads: half the paved width; how far a pad keeps from a road's centre line

const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** Levels H (the baked heights) to `ty` under the rect (cx, cz, hw, hd, c, s) and eases it out to the old ground over `blend` metres. */
export function levelPad(H, cols, rows, S, X0, Z0, r, ty, blend = 9, protect = null) {
  const R = Math.hypot(r.hw, r.hd) + blend + S;
  for (let j = Math.max(0, Math.floor((r.cz - R - Z0) / S)); j <= Math.min(rows - 1, Math.ceil((r.cz + R - Z0) / S)); j++)
    for (let i = Math.max(0, Math.floor((r.cx - R - X0) / S)); i <= Math.min(cols - 1, Math.ceil((r.cx + R - X0) / S)); i++) {
      const dx = X0 + i * S - r.cx, dz = Z0 + j * S - r.cz, lx = dx * r.c - dz * r.s, lz = dx * r.s + dz * r.c;
      const d = Math.hypot(Math.max(Math.abs(lx) - r.hw, 0), Math.max(Math.abs(lz) - r.hd, 0));
      const w = d <= 0 ? 1 : 1 - smooth(d / blend);
      if (w > 0 && !(d > 0 && protect && protect(X0 + i * S, Z0 + j * S))) { const k = j * cols + i; H[k] += (ty - H[k]) * w; }
    }
}

/**
 * Grades the ground under all the pads and road beds at once, so that the ground between two pads of different heights is one smooth slope (never a cliff).
 * list: [{ r: rect (cx, cz, hw, hd, c, s), ty, blend }]. Inside a rect the ground is its height; outside, every rect pulls the ground towards its height with a
 * weight that is 8 at its edge and falls to nothing at `blend` metres, against a weight of 0.1 for the ground as it was.
 */
export function gradeAll(H, cols, rows, S, X0, Z0, list) {
  const num = new Map(), den = new Map(), pin = new Map();
  for (const { r, ty, blend } of list) {
    const R = Math.hypot(r.hw, r.hd) + blend + S;
    for (let j = Math.max(0, Math.floor((r.cz - R - Z0) / S)); j <= Math.min(rows - 1, Math.ceil((r.cz + R - Z0) / S)); j++)
      for (let i = Math.max(0, Math.floor((r.cx - R - X0) / S)); i <= Math.min(cols - 1, Math.ceil((r.cx + R - X0) / S)); i++) {
        const dx = X0 + i * S - r.cx, dz = Z0 + j * S - r.cz, lx = dx * r.c - dz * r.s, lz = dx * r.s + dz * r.c;
        const d = Math.hypot(Math.max(Math.abs(lx) - r.hw, 0), Math.max(Math.abs(lz) - r.hd, 0)), k = j * cols + i;
        if (d <= 0) { pin.set(k, ty); continue; }
        if (d >= blend) continue;
        const w = 8 * (1 - d / blend) ** 2;
        num.set(k, (num.get(k) || 0) + ty * w); den.set(k, (den.get(k) || 0) + w);
      }
  }
  const W0 = 0.1;
  for (const [k, w] of den) if (!pin.has(k)) H[k] = (H[k] * W0 + num.get(k)) / (W0 + w);
  for (const [k, ty] of pin) H[k] = ty;
}

const rectsOverlap = (A, B, m = 0) => {
  for (const R of [A, B]) for (const ax of [[R.c, -R.s], [R.s, R.c]]) {
    const ext = (Q) => { const e = (Q.hw + m) * Math.abs(ax[0] * Q.c - ax[1] * Q.s) + (Q.hd + m) * Math.abs(ax[0] * Q.s + ax[1] * Q.c), c = Q.cx * ax[0] + Q.cz * ax[1]; return [c - e, c + e]; };
    const [a0, a1] = ext(A), [b0, b1] = ext(B); if (a1 < b0 || b1 < a0) return false;
  }
  return true;
};

function boxGeo(w, h, d, x, y, z, ry) { return new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z); }

/**
 * ctx: { anchor: the castle's spot (x, z), H, cols, rows, S, X0, Z0, hAt, lines, idx, inSite, addSite }.
 * Levels the pads in H and returns the plan: { items (placeholders.js), fence, skip, kit (the roads and the access strips), vehicles, helipads, stats }.
 */
export function planBase(ctx) {
  const { anchor, bounds, quarter = 'morro', H, cols, rows, S, X0, Z0, hAt, lines, idx, inSite, addSite } = ctx;
  const A = anchor || [-1e7, -1e7];   // (no castle to keep clear of, when the base stands in a quarter of its own)
  const placed = [], items = [], grades = [], stats = { placed: {}, failed: [] };   // grades: the pads and road beds to be graded together (gradeAll)
  const bump = (k) => { stats.placed[k] = (stats.placed[k] || 0) + 1; };

  // ---- the empty ground of the headland: every dry cell of El Morro's quarter, 10 m off the streets; the biggest connected piece of it is the base
  const RC = 8, RX = bounds ? bounds.x0 : A[0] - 520, RZ = bounds ? bounds.z0 : A[1] - 360, RW = bounds ? Math.ceil((bounds.x1 - bounds.x0) / RC) : 140, RD = bounds ? Math.ceil((bounds.z1 - bounds.z0) / RC) : 110, ok = new Uint8Array(RW * RD), reg = new Uint8Array(RW * RD);
  for (let j = 0; j < RD; j++) for (let i = 0; i < RW; i++) { const x = RX + (i + 0.5) * RC, z = RZ + (j + 0.5) * RC; ok[j * RW + i] = hAt(x, z) > 1.5 && quarterAt(x, z) === quarter && idx.onAny(x, z) >= 10 && (bounds || Math.hypot(x - A[0], z - A[1]) < 380) ? 1 : 0; }
  { const seen = new Uint8Array(RW * RD); let best = [];
    for (let j0 = 0; j0 < RD; j0++) for (let i0 = 0; i0 < RW; i0++) {
      if (!ok[j0 * RW + i0] || seen[j0 * RW + i0]) continue;
      const q = [[i0, j0]], comp = []; seen[j0 * RW + i0] = 1;
      while (q.length) { const [i, j] = q.pop(); comp.push(j * RW + i); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= RW || nj >= RD) continue; const k = nj * RW + ni; if (ok[k] && !seen[k]) { seen[k] = 1; q.push([ni, nj]); } } }
      if (comp.length > best.length) best = comp;
    }
    for (const k of best) reg[k] = 1; }
  const inReg = (x, z) => { const i = Math.floor((x - RX) / RC), j = Math.floor((z - RZ) / RC); return i >= 0 && j >= 0 && i < RW && j < RD && reg[j * RW + i] === 1; };
  const regionPts = []; for (let j = 0; j < RD; j++) for (let i = 0; i < RW; i++) if (reg[j * RW + i]) regionPts.push([RX + (i + 0.5) * RC, RZ + (j + 0.5) * RC]);
  stats.regionArea = Math.round(regionPts.length * RC * RC);
  stats.region = { RX, RZ, RC, RW, RD, cells: reg };
  const cen = regionPts.reduce((q, p) => [q[0] + p[0] / regionPts.length, q[1] + p[1] / regionPts.length], [0, 0]);

  // ---- the frame of the layout: the long axis of that ground (P along it, Q across), so that the rows of buildings and the roads run with the headland
  let sxx = 0, szz = 0, sxz = 0; for (const [x, z] of regionPts) { sxx += (x - cen[0]) ** 2; szz += (z - cen[1]) ** 2; sxz += (x - cen[0]) * (z - cen[1]); }
  const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), P = [Math.cos(th), Math.sin(th)], Q = [-Math.sin(th), Math.cos(th)];
  const toPQ = (x, z) => [(x - cen[0]) * P[0] + (z - cen[1]) * P[1], (x - cen[0]) * Q[0] + (z - cen[1]) * Q[1]];
  const fromPQ = (p, q) => [cen[0] + P[0] * p + Q[0] * q, cen[1] + P[1] * p + Q[1] * q];
  let pMin = Infinity, pMax = -Infinity, qMin = Infinity, qMax = -Infinity;
  for (const [x, z] of regionPts) { const [p, q] = toPQ(x, z); pMin = Math.min(pMin, p); pMax = Math.max(pMax, p); qMin = Math.min(qMin, q); qMax = Math.max(qMax, q); }

  // ---- the perimeter: the outline of the region (its boundary edges chained into loops, the longest one simplified). Where it passes over water or
  // within 6 m of a street the fence is simply not drawn, so the sea and the streets are its limit there
  const inR = (i, j) => i >= 0 && j >= 0 && i < RW && j < RD && reg[j * RW + i] === 1, edges = new Map();
  const addE = (a1, b1, a2, b2) => { const k = a1 * 1000 + b1; (edges.get(k) || edges.set(k, []).get(k)).push([a2, b2]); };
  for (let j = 0; j < RD; j++) for (let i = 0; i < RW; i++) if (reg[j * RW + i]) {
    if (!inR(i, j - 1)) addE(i, j, i + 1, j); if (!inR(i + 1, j)) addE(i + 1, j, i + 1, j + 1);
    if (!inR(i, j + 1)) addE(i + 1, j + 1, i, j + 1); if (!inR(i - 1, j)) addE(i, j + 1, i, j);
  }
  let loop = [];
  for (const [k0] of edges) {
    const cur = [], start = k0; let k = k0, guard = 0;
    while (edges.get(k)?.length && guard++ < 20000) { const [ni, nj] = edges.get(k).pop(); cur.push([Math.floor(k / 1000), k % 1000]); k = ni * 1000 + nj; if (k === start) break; }
    if (cur.length > loop.length) loop = cur;
  }
  const dp = (Pp, tol) => {   // Douglas-Peucker on a closed loop, cut at its furthest point from its start
    if (Pp.length < 8) return Pp;
    let cut = 1, bd = -1; for (let i = 1; i < Pp.length; i++) { const d = Math.hypot(Pp[i][0] - Pp[0][0], Pp[i][1] - Pp[0][1]); if (d > bd) { bd = d; cut = i; } }
    const rec = (L0) => { if (L0.length < 3) return L0; const [ax, az] = L0[0], [bx, bz] = L0[L0.length - 1], L = Math.hypot(bx - ax, bz - az) || 1; let mi = 0, md = -1; for (let i = 1; i < L0.length - 1; i++) { const d = Math.abs((bx - ax) * (az - L0[i][1]) - (ax - L0[i][0]) * (bz - az)) / L; if (d > md) { md = d; mi = i; } } return md > tol ? [...rec(L0.slice(0, mi + 1)).slice(0, -1), ...rec(L0.slice(mi))] : [L0[0], L0[L0.length - 1]]; };
    return [...rec(Pp.slice(0, cut + 1)).slice(0, -1), ...rec([...Pp.slice(cut), Pp[0]]).slice(0, -1)];
  };
  // (the traced outline is a staircase of 8 m cells: it is averaged out, thinned, and its corners are cut twice, so that the wall runs in long soft curves)
  // the wall runs 12 m off every street's edge, parallel to it, and along the shore's own contour: a marching-squares contour of a smooth field (the distance to the
  // streets, the height of the ground, whether it is the quarter) on a 3 m grid, so that it follows the road's curves and the coast instead of the 8 m cells
  const CS = 3, cnx = Math.ceil((RW * RC) / CS), cnz = Math.ceil((RD * RC) / CS), fld = new Float32Array((cnx + 1) * (cnz + 1));
  for (let j = 0; j <= cnz; j++) for (let i = 0; i <= cnx; i++) { const x = RX + i * CS, z = RZ + j * CS; fld[j * (cnx + 1) + i] = (i === 0 || j === 0 || i === cnx || j === cnz) ? -3 : quarterAt(x, z) === quarter ? Math.min(idx.onAny(x, z) - 12, (hAt(x, z) - 1.5) * 2.5, 20) : -3; }
  const loops = [];
  { const seg = new Map(), pt = (k, i, j, vert) => { const a0 = fld[j * (cnx + 1) + i], a1 = vert ? fld[(j + 1) * (cnx + 1) + i] : fld[j * (cnx + 1) + i + 1], t = a0 / (a0 - a1); return vert ? [RX + i * CS, RZ + (j + t) * CS] : [RX + (i + t) * CS, RZ + j * CS]; };
    const key = (i, j, vert) => `${vert ? 'v' : 'h'}${i},${j}`, link = (k1, k2) => { (seg.get(k1) || seg.set(k1, []).get(k1)).push(k2); (seg.get(k2) || seg.set(k2, []).get(k2)).push(k1); }, P = new Map();
    for (let j = 0; j < cnz; j++) for (let i = 0; i < cnx; i++) {
      const v = [fld[j * (cnx + 1) + i], fld[j * (cnx + 1) + i + 1], fld[(j + 1) * (cnx + 1) + i + 1], fld[(j + 1) * (cnx + 1) + i]].map((q) => q > 0 ? 1 : 0), m = v[0] | (v[1] << 1) | (v[2] << 2) | (v[3] << 3);
      if (m === 0 || m === 15) continue;
      const eT = key(i, j, false), eR = key(i + 1, j, true), eB = key(i, j + 1, false), eL = key(i, j, true);
      for (const [k, ii, jj, vert] of [[eT, i, j, false], [eR, i + 1, j, true], [eB, i, j + 1, false], [eL, i, j, true]]) if (!P.has(k)) P.set(k, pt(k, ii, jj, vert));
      const pairs = { 1: [[eL, eT]], 2: [[eT, eR]], 3: [[eL, eR]], 4: [[eR, eB]], 5: [[eL, eT], [eR, eB]], 6: [[eT, eB]], 7: [[eL, eB]], 8: [[eL, eB]], 9: [[eT, eB]], 10: [[eL, eB], [eT, eR]], 11: [[eR, eB]], 12: [[eL, eR]], 13: [[eT, eR]], 14: [[eL, eT]] }[m];
      for (const [x1, x2] of pairs) link(x1, x2);
    }
    const used = new Set();
    for (const [k0] of seg) { if (used.has(k0)) continue; const lp = []; let prev = null, k = k0, guard = 0;
      while (k && !used.has(k) && guard++ < 40000) { used.add(k); lp.push(P.get(k)); const nx = seg.get(k).find((q) => q !== prev && !used.has(q)); prev = k; k = nx; }
      if (lp.length > 12) loops.push(lp); } }
  const polyArea = (L) => { let a2 = 0; for (let i = 0; i < L.length; i++) { const p = L[i], q = L[(i + 1) % L.length]; a2 += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a2) / 2; };
  const pip = (L, x, z) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) if ((L[i][1] > z) !== (L[j][1] > z) && x < ((L[j][0] - L[i][0]) * (z - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0]) c = !c; return c; };
  let raw = loops.filter((L) => pip(L, cen[0], cen[1]) || regionPts.some(([x, z], n) => n % 40 === 0 && pip(L, x, z))).sort((p, q) => polyArea(q) - polyArea(p))[0];
  if (!raw) raw = loop.map(([i, j]) => [RX + i * RC, RZ + j * RC]);   // (the staircase outline, if no contour was found)
  for (let pass = 0; pass < 2; pass++) raw = raw.map((_, i) => { let sx = 0, sz = 0; for (let d = -2; d <= 2; d++) { const q = raw[(i + d + raw.length) % raw.length]; sx += q[0]; sz += q[1]; } return [sx / 5, sz / 5]; });
  let ring = dp(raw, 1.3);
  { const nr = []; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; nr.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } ring = nr; }
  ring.push(ring[0]);
  const ringDist = (x, z) => { let d = Infinity; for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1; let t = ((x - ax) * dx + (z - az) * dz) / L2; t = Math.max(0, Math.min(1, t)); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return d; };
  const insidePoly = (x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > z) !== (ring[j][1] > z) && x < ((ring[j][0] - ring[i][0]) * (z - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; return c; };
  const wdc = new Float32Array(RW * RD).fill(-1);   // (every cell's centre distance to the wall, found when first asked)
  const wallOk = (x, z, m = 3.5) => {   // inside the wall, and at least m metres from it
    const i = Math.floor((x - RX) / RC), j = Math.floor((z - RZ) / RC); if (i < 0 || j < 0 || i >= RW || j >= RD) return false;
    const k = j * RW + i; if (wdc[k] < 0) wdc[k] = ringDist(RX + (i + 0.5) * RC, RZ + (j + 0.5) * RC);
    return wdc[k] > 12 || (insidePoly(x, z) && ringDist(x, z) >= m);
  };
  const skip = (x, z) => idx.onAny(x, z) < 3;   // the wall stops short of any street's pavement (the base keeps 10 m from them, so this is the odd corner): traffic is never in its way

  // ---- the gates: the perimeter's points nearest a street, the main one and a second at least 150 m from it; each opens onto a short concrete strip to
  // that street (ending at the pavement's outer edge), with a checkpoint and two guard posts inside it
  const roadPts = []; for (const l of lines) if (!l.bridge) for (const p of l.pts) roadPts.push([p[0], p[1], l.hw]);
  const arcAt = (x, z) => { let best = null, bd = Infinity, arc = 0; for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i], L = Math.hypot(bx - ax, bz - az); for (let t = 0; t <= 1; t += 0.05) { const px = ax + (bx - ax) * t, pz = az + (bz - az) * t, d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; best = { p: [px, pz], s: arc + L * t, d }; } } arc += L; } return best; };
  const gates = [], cand = [];
  for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i], L = Math.hypot(bx - ax, bz - az); for (let t = 0; t < L; t += 3) { const x = ax + ((bx - ax) * t) / L, z = az + ((bz - az) * t) / L, d = idx.onAny(x, z); if (d >= 10 && d < 60 && hAt(x, z) > 4 && Math.hypot(x - A[0], z - A[1]) > CASTLE_R + 14) cand.push({ p: [x, z], d }); } }
  cand.sort((p, q) => p.d - q.d);
  for (const c of cand) {
    if (gates.length >= 2) break;
    if (gates.some((g) => Math.hypot(g.p[0] - c.p[0], g.p[1] - c.p[1]) < 150)) continue;
    let road = null, bd = Infinity; for (const r of roadPts) { const d = Math.hypot(r[0] - c.p[0], r[1] - c.p[1]); if (d < bd) { bd = d; road = r; } }
    const e = arcAt(c.p[0], c.p[1]); gates.push({ p: c.p, s: e.s, road });
  }
  const gaps = gates.map((g) => [g.s - 6, g.s + 6]);
  const fence = { poly: ring, gaps };

  const lh = null;   // (the lighthouse stays where it is, beside the castle at El Morro)

  // ---- the base's own roads: a main road along P (at the offset across the ground that runs longest), cross roads along Q, and a road from each gate
  // to the nearest of them. Each is kept to the ground that is inside the region and clear of the castle; the paving itself is laid last, on the final ground
  const roads = [];   // { a: [x, z], b: [x, z], gate }
  const roadOk = (x, z) => inReg(x, z) && wallOk(x, z, 6) && Math.hypot(x - A[0], z - A[1]) > CASTLE_R + 10 && !inSite(x, z, 3);
  const runsAlong = (p0, q0, p1, q1, minLen = 28, lenient = false) => {   // the stretches of a straight line that are all road ground (both shoulders too)
    const L = Math.hypot(p1 - p0, q1 - q0) || 1, out = [], nx = -(q1 - q0) / L, nz = (p1 - p0) / L; let st = null;
    for (let t = 0; t <= L + 1e-6; t += 3) {
      const p = p0 + ((p1 - p0) * t) / L, q = q0 + ((q1 - q0) * t) / L;
      const [x0, z0] = fromPQ(p - 4 * (p1 - p0) / L, q - 4 * (q1 - q0) / L), [x1, z1] = fromPQ(p + 4 * (p1 - p0) / L, q + 4 * (q1 - q0) / L);
      const [lx, lz] = fromPQ(p + nx * ROAD_CLEAR, q + nz * ROAD_CLEAR), [rx, rz] = fromPQ(p - nx * ROAD_CLEAR, q - nz * ROAD_CLEAR);
      const good = Math.abs(hAt(x1, z1) - hAt(x0, z0)) / 8 <= (lenient ? 0.22 : 0.12) && Math.abs(hAt(lx, lz) - hAt(rx, rz)) / (2 * ROAD_CLEAR) <= (lenient ? 0.4 : 0.22) && [[0, 0], [nx * ROAD_CLEAR, nz * ROAD_CLEAR], [-nx * ROAD_CLEAR, -nz * ROAD_CLEAR]].every(([dp2, dq]) => { const [x, z] = fromPQ(p + dp2, q + dq); return roadOk(x, z); });   // (and no steeper than 12 in 100 along it, 22 in 100 across it: no road climbs the hill)
      if (good && st === null) st = t;
      if (st !== null && (!good || t + 3 > L + 1e-6)) { const e = good ? t : t - 3; if (e - st >= minLen) out.push([st, e]); st = null; }
    }
    return out.map(([s, e]) => [[p0 + ((p1 - p0) * s) / L, q0 + ((q1 - q0) * s) / L], [p0 + ((p1 - p0) * e) / L, q0 + ((q1 - q0) * e) / L]]);
  };
  const lenWithin = (p0, q0, p1, q1) => runsAlong(p0, q0, p1, q1, 3).reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
  let qS = 0, best = -1; for (let q = -70; q <= 70; q += 8) { const l = lenWithin(pMin - 20, q, pMax + 20, q); if (l > best) { best = l; qS = q; } }
  const addRun = (r, gate = false) => { roads.push({ a: fromPQ(...r[0]), b: fromPQ(...r[1]), gate }); };
  for (const r of runsAlong(pMin - 20, qS, pMax + 20, qS, 40, true)) addRun(r);   // (the main road is the one that must run right through: it may be a little steeper than the cross roads)
  let pC = 0, bl = -1; for (let p = pMin + 60; p <= pMax - 60; p += 10) { const l = lenWithin(p, qMin - 20, p, qMax + 20); if (l > bl) { bl = l; pC = p; } }
  for (let k = -3; k <= 3; k++) { const p = pC + k * 130; if (p < pMin + 30 || p > pMax - 30) continue; for (const r of runsAlong(p, qMin - 20, p, qMax + 20, 40)) addRun(r); }
  const segDist = (x, z, r) => { const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], L2 = dx * dx + dz * dz || 1; let t = ((x - r.a[0]) * dx + (z - r.a[1]) * dz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - (r.a[0] + dx * t), z - (r.a[1] + dz * t)); };
  const roadDist = (x, z) => { let d = Infinity; for (const r of roads) d = Math.min(d, segDist(x, z, r)); return d; };
  for (const g of gates) {   // a road from the gate to the nearest road of the base (if the ground between them allows it)
    const inside = [g.p[0] - (g.p[0] - cen[0]) * 0.02, g.p[1] - (g.p[1] - cen[1]) * 0.02];
    let tgt = null, bd = Infinity; for (const r of roads) for (const t of [0, 0.25, 0.5, 0.75, 1]) { const x = r.a[0] + (r.b[0] - r.a[0]) * t, z = r.a[1] + (r.b[1] - r.a[1]) * t, d = Math.hypot(x - inside[0], z - inside[1]); if (d < bd) { bd = d; tgt = [x, z]; } }
    if (!tgt) continue;
    const L = Math.hypot(tgt[0] - inside[0], tgt[1] - inside[1]), n = Math.max(2, Math.ceil(L / 3));
    let last = null; for (let i = 0; i <= n; i++) { const x = inside[0] + ((tgt[0] - inside[0]) * i) / n, z = inside[1] + ((tgt[1] - inside[1]) * i) / n; if (i === 0 || (idx.onAny(x, z) >= 9 && Math.hypot(x - A[0], z - A[1]) > CASTLE_R + 10)) last = [x, z]; else break; }
    const gr = { a: inside, b: last || inside, gate: true };
    if (Math.hypot(gr.b[0] - tgt[0], gr.b[1] - tgt[1]) < 1 && Math.abs(hAt(tgt[0], tgt[1]) - hAt(inside[0], inside[1])) / (L || 1) <= 0.25) roads.push(gr);   // (only a road that really reaches the base's roads, and on a gentle grade)
  }
  stats.roads = roads.length; stats.roadLength = Math.round(roads.reduce((s, r) => s + Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), 0));
  // the road bed is cut and filled first (the ground under each 4.4 m of road is brought to its neighbours' mean, so that the road does not climb in steps)
  roads.forEach((r, ri) => {
    const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), n = Math.max(1, Math.round(L / 4.4)), dir = [(r.b[0] - r.a[0]) / (L || 1), (r.b[1] - r.a[1]) / (L || 1)];
    const pts = []; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; pts.push([r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t]); }
    const hs = pts.map(([x, z]) => hAt(x, z)), sm = hs.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) { s += hs[k]; c++; } return s / c; });
    pts.forEach(([x, z], i) => { grades.push({ r: { cx: x, cz: z, hw: L / n / 2 + 0.3, hd: ROAD_HW + 0.8, c: dir[0], s: -dir[1] }, ty: sm[i], blend: 9 }); });
  });

  // ---- the buildings, packed along the roads. A candidate is a spot on a 5 m lattice and a facing (the front to one side of the road or the other)
  const front = (face) => Math.abs(face) === 2 ? [-P[0] * face / 2, -P[1] * face / 2] : [-Q[0] * face, -Q[1] * face];   // (1, -1: the front to one side of a road running along P; 2, -2: along Q)
  const big = stats.regionArea > 250000 ? 2 : 1;   // (a base on a whole quarter of flat ground: twice as many of everything)
  const LAT = big > 1 ? 6 : 4;
  const packed = { bigpark: [], smallpark: [], barracks: [], tankpark: [], helipad: [], garage: [], warehouse: [], parade: [], admin: [], training: [] };
  let hq = null; const centreOf = (arr) => arr.length ? arr.reduce((q, r) => [q[0] + r.x / arr.length, q[1] + r.z / arr.length], [0, 0]) : null;
  // (what the cut and fill of a new pad leaves alone: the pads already made and the roads' beds)
  const protect = (x, z) => { if (roadDist(x, z) < ROAD_HW + 0.8 || idx.onAny(x, z) < 7) return true; for (const o of placed) { const dx = x - o.cx, dz = z - o.cz; if (Math.abs(dx) > o.hw + o.hd) continue; const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c; if (Math.abs(lx) <= o.hw && Math.abs(lz) <= o.hd) return true; } return false; };
  const pack = (spec, pref = () => 0) => {
    const cl = spec.clearance ?? 3, fr = spec.front ?? 3, hw0 = spec.w / 2 + cl, hd0 = spec.d / 2 + cl, hw = hw0 + 0.5, hd = hd0 + fr, tol = spec.flat ?? 15;
    let bestC = null, bs = -Infinity;
    for (let p = pMin; p <= pMax; p += LAT) for (let q = qMin; q <= qMax; q += LAT) {
      const [x, z] = fromPQ(p, q); if (!inReg(x, z) || inSite(x, z, 4)) continue;
      const gd = (() => { const gx = (hAt(x + 6, z) - hAt(x - 6, z)) / 12, gz = (hAt(x, z + 6) - hAt(x, z - 6)) / 12, m = Math.hypot(gx, gz); return m < 0.12 ? null : [-gx / m, -gz / m]; })();   // (downhill, on a slope)
      for (const face of spec.faces ?? [1, -1, 2, -2, 'down', 'up']) {
        if ((face === 'down' || face === 'up') && !gd) continue;   // (on a slope a building may also turn to run along the contour: terraces)
        const f = face === 'down' ? gd : face === 'up' ? [-gd[0], -gd[1]] : front(face), a = Math.atan2(f[0], f[1]), c = Math.cos(a), s = Math.sin(a), rect = { cx: x, cz: z, hw, hd, c, s };
        let lo = Infinity, hi = -Infinity, sum = 0, n = 0, bad = false;
        for (let ix = 0; ix <= 6 && !bad; ix++) for (let iz = 0; iz <= 5; iz++) {
          const lx = -hw + (2 * hw * ix) / 6, lz = -hd + (2 * hd * iz) / 5, wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
          if (!inReg(wx, wz) || !wallOk(wx, wz) || idx.onAny(wx, wz) < 10 || Math.hypot(wx - A[0], wz - A[1]) < CASTLE_R + 4 || roadDist(wx, wz) < ROAD_CLEAR) { bad = true; break; }
          const h = hAt(wx, wz); lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n++;
        }
        if (bad || hi - lo > tol) continue;
        let clash = false; for (const o of placed) { if (Math.abs(o.cx - x) > o.hw + o.hd + hw + hd + 4) continue; if (rectsOverlap(o, rect, 0.6)) { clash = true; break; } }
        if (clash) continue;
        // a building looks onto a road when its front edge is within a few metres of one
        const fx = x + f[0] * (hd + 1), fz = z + f[1] * (hd + 1), gap = roadDist(fx, fz) - ROAD_HW;
        const sc = (spec.road === false ? 0 : gap < 7 ? 40 - gap * 2 : 0) - 2.2 * (hi - lo) + pref(x, z, sum / n, spec);
        if (sc > bs) { bs = sc; bestC = { x, z, a, c, s, rect, ty: Math.round((sum / n) * 2) / 2, face, range: hi - lo, gap: spec.road === false ? 99 : gap, lo, hi }; }
      }
    }
    if (!bestC) { if (!spec.quiet) stats.failed.push(spec.label); return null; }
    if (bestC.gap < 9) {   // a building on a road stands level with it (no step between its apron and the road): its pad takes the road's height there, within the ground's own range
      let bp = null, bd = Infinity; for (const r of roads) { const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], L2 = dx * dx + dz * dz || 1; let t = ((bestC.x - r.a[0]) * dx + (bestC.z - r.a[1]) * dz) / L2; t = Math.max(0, Math.min(1, t)); const px = r.a[0] + dx * t, pz = r.a[1] + dz * t, d = Math.hypot(bestC.x - px, bestC.z - pz); if (d < bd) { bd = d; bp = [px, pz]; } }
      if (bp) bestC.ty = Math.round(Math.min(bestC.hi, Math.max(bestC.lo, hAt(bp[0], bp[1]))) * 2) / 2;
    }
    const { x, z, a, c, s, rect, ty } = bestC;
    grades.push({ r: rect, ty, blend: Math.max(12, bestC.range * 3.5) });   // (a gentle grading: the cut and fill is eased out over 3.5 m for every metre of height it moves)
    const site = { kind: 'military', cx: x, cz: z, hw: rect.hw, hd: rect.hd, a, c, s, y: ty }; addSite(site); placed.push(site);
    bump(spec.kind);
    const o = { w: spec.w, d: spec.d, h: spec.h, zc: 0, r: spec.r, n: spec.n, bw: spec.bw };
    items.push({ kind: spec.kind, x, z, a, y: ty + 0.05, o, collide: spec.solid === false ? null : [[spec.w / 2, spec.d / 2, 0, 0, spec.h || 6]], label: spec.label, top: spec.top ?? 8, mk: 'military', site });
    return { x, z, a, y: ty + 0.05, site };
  };
  const dist = (x, z, c) => c ? Math.hypot(x - c[0], z - c[1]) : 0;
  const near = (c, k = 0.25) => (x, z) => -k * dist(x, z, c());
  const far = (cs, k = 0.4) => (x, z) => { let m = Infinity; for (const c of cs()) m = Math.min(m, dist(x, z, c)); return m === Infinity ? 0 : k * Math.min(m, 160); };
  const gA = () => gates[0]?.p, gB = () => gates[1]?.p || gates[0]?.p, hqC = () => hq ? [hq.x, hq.z] : cen, paradeAt = () => centreOf(packed.parade) || hqC();
  let topPt = cen, topH = -Infinity; for (const [x, z] of regionPts) { const h = hAt(x, z); if (h > topH && Math.hypot(x - A[0], z - A[1]) > CASTLE_R + 30) { topH = h; topPt = [x, z]; } }
  const nm = (base, i, total) => (total > 1 ? `${base} ${i + 1}` : base);
  const many = (n, make, into) => { for (let i = 0; i < n; i++) { const r = make(i, n); if (r && into) into.push(r); } };

  // (the order is the priority: what every base must have first, then what makes it a big one, then whatever else the ground still takes)
  const nearGate = (x, z, c) => -0.3 * dist(x, z, centreOf(c) || gA()) - 0.08 * dist(x, z, gA());
  const BARRACKS = { kind: 'barracks', w: 50, d: 14, h: 7.4, label: 'BARRACKS', top: 10 }, GARAGE = { kind: 'garage', w: 44, d: 18, h: 6, label: 'MILITARY GARAGE', top: 8 };
  const WAREHOUSE = { kind: 'warehouse', w: 36, d: 20, h: 9, label: 'MILITARY WAREHOUSE', top: 11 }, WORKSHOP = { kind: 'warehouse', w: 30, d: 20, h: 8, label: 'MAINTENANCE WORKSHOP', top: 10 };
  const TANKPARK = { kind: 'tankpark', w: 52, d: 26, h: 0.5, solid: false, label: 'TANK PARK', top: 6, front: 0, clearance: 3, road: false, flat: 12 };
  const TRAINING = { kind: 'training', w: 56, d: 34, h: 0.1, solid: false, label: 'TRAINING GROUND', top: 6, front: 0, clearance: 3, road: false, flat: 16 };
  const barracksPref = (x, z) => -0.3 * dist(x, z, centreOf(packed.barracks) || paradeAt());
  hq = pack({ kind: 'admin', w: 36, d: 18, h: 9, label: 'MILITARY HEADQUARTERS', top: 12 }, (x, z) => -0.3 * dist(x, z, cen)); if (hq) packed.admin.push(hq);
  many(1, () => pack({ kind: 'parade', w: 64, d: 40, h: 0.3, solid: false, label: 'PARADE GROUND', top: 6, road: false, front: 2, flat: 11 }, near(hqC, 0.5)), packed.parade);
  many(6 * big, () => pack(BARRACKS, barracksPref), packed.barracks);
  many(2 * big, () => pack({ kind: 'mess', w: 30, d: 16, h: 5, label: 'MESS HALL', top: 8 }, near(paradeAt, 0.3)));
  pack({ kind: 'medical', w: 26, d: 16, h: 5.5, label: 'MEDICAL POST', top: 9 }, near(paradeAt, 0.3));
  many(2 * big, () => pack(TANKPARK, (x, z) => -0.3 * dist(x, z, centreOf(packed.tankpark) || gB()) - 0.05 * dist(x, z, gB())), packed.tankpark);
  many(3 * big - (big - 1), () => pack({ kind: 'helipad', w: 30, d: 30, r: 14, h: 0.3, solid: false, label: 'HELIPAD', top: 6, front: 0, clearance: 3, road: false, flat: 9 },
    (x, z) => far(() => packed.helipad.map((r) => [r.x, r.z]), 0.5)(x, z) - 0.06 * dist(x, z, cen)), packed.helipad);
  many(1, () => pack(TRAINING, (x, z) => 0.1 * dist(x, z, cen)), packed.training);
  pack({ kind: 'range', w: 80, d: 20, h: 3, solid: false, label: 'RIFLE RANGE', top: 6, front: 0, clearance: 3, road: false, flat: 15 }, (x, z) => 0.1 * dist(x, z, cen));
  pack({ kind: 'fuel', w: 28, d: 24, h: 6.8, label: 'FUEL DEPOT', top: 10, front: 2, flat: 13 }, (x, z) => 0.25 * Math.min(dist(x, z, hqC()), 220) - 0.08 * dist(x, z, gA()));
  many(2 * big, () => pack(GARAGE, (x, z) => nearGate(x, z, packed.garage)), packed.garage);
  many(2 * big, () => pack(WAREHOUSE, (x, z) => -0.25 * dist(x, z, centreOf(packed.warehouse) || centreOf(packed.garage) || gA())), packed.warehouse);
  pack(WORKSHOP, (x, z) => nearGate(x, z, packed.garage));
  // the parks for the trucks: six bays for the big (army cargo) trucks, six for the small ones (Kaiser jeeps), both beside the motor pool
  const BIGPARK = { kind: 'vehiclepark', w: 31, d: 11, n: 6, bw: 4.8, h: 0.2, solid: false, label: 'BIG TRUCK PARK', top: 5, front: 1, clearance: 2, flat: 6 }, SMALLPARK = { kind: 'vehiclepark', w: 27, d: 10, n: 6, bw: 4.2, h: 0.2, solid: false, label: 'SMALL TRUCK PARK', top: 5, front: 1, clearance: 2, flat: 6 };
  many(big, () => pack(BIGPARK, (x, z) => nearGate(x, z, packed.garage)), packed.bigpark);
  many(big, () => pack(SMALLPARK, (x, z) => nearGate(x, z, packed.garage)), packed.smallpark);
  many(5 * big, () => pack({ kind: 'bunker', w: 16, d: 9, h: 5, label: 'AMMUNITION BUNKER', top: 8, flat: 10 }, (x, z, h) => 1.2 * h + 0.2 * Math.min(dist(x, z, hqC()), 200)));
  pack({ kind: 'radar', w: 18, d: 10, h: 30, label: 'RADIO AND RADAR STATION', top: 33, road: false, flat: 10, faces: [1] }, (x, z, h) => 4 * h - 0.05 * dist(x, z, topPt));
  many(1, () => pack(TANKPARK, (x, z) => -0.3 * dist(x, z, centreOf(packed.tankpark) || gB())), packed.tankpark);
  many(1, () => pack(TRAINING, (x, z) => 0.1 * dist(x, z, cen)), packed.training);
  pack(WORKSHOP, (x, z) => nearGate(x, z, packed.garage));
  // whatever ground is left takes more barracks, warehouses, garages and bunkers, until four in a row will not fit
  { let miss = 0; const rot = [BARRACKS, WAREHOUSE, GARAGE, BARRACKS, { kind: 'bunker', w: 16, d: 9, h: 5, label: 'AMMUNITION BUNKER', top: 8, flat: 10 }, { ...BARRACKS, w: 36, d: 13 }];
    for (let i = 0; i < 24 * big && miss < 6; i++) { const spec = { ...rot[i % rot.length], quiet: true }; const r = pack(spec, (x, z) => -0.2 * dist(x, z, cen)); if (r) { miss = 0; if (spec.kind === 'barracks') packed.barracks.push(r); if (spec.kind === 'garage') packed.garage.push(r); if (spec.kind === 'warehouse') packed.warehouse.push(r); } else miss++; } }
  pack({ kind: 'flagpole', w: 4, d: 4, h: 14, solid: false, label: 'FLAGPOLE', top: 16, front: 0, clearance: 2, road: false, flat: 6 }, near(hqC, 0.5));
  // (every kind of building numbered one to n, unless there is only one of it)
  { const byLabel = new Map(); for (const it of items) if (it.site) { const l = byLabel.get(it.label) || []; l.push(it); byLabel.set(it.label, l); }
    for (const [base, list] of byLabel) if (list.length > 1) list.forEach((it, i) => { it.label = `${base} ${i + 1}`; }); }
  // (a disc, a pad or a ground is drawn about its own middle; main.js parks the helicopters on `helipads`)
  const parks = packed.tankpark, pads = packed.helipad, gar = packed.garage;

  // ---- all the pads and road beds are graded at once (the ground between two of them is one smooth slope), then softened: a few passes of smoothing over the base's ground and its edge (never the pads and road beds themselves,
  // the castle, the street pavements or the lighthouse's plateau), so the cuts and fills run into the hill as natural slopes
  gradeAll(H, cols, rows, S, X0, Z0, grades);
  { const i0 = Math.max(1, Math.floor((RX - X0) / S)), i1 = Math.min(cols - 2, Math.ceil((RX + RW * RC - X0) / S)), j0 = Math.max(1, Math.floor((RZ - Z0) / S)), j1 = Math.min(rows - 2, Math.ceil((RZ + RD * RC - Z0) / S));
    const live = []; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X0 + i * S, z = Z0 + j * S;
      if (!(inReg(x, z) || inReg(x + RC, z) || inReg(x - RC, z) || inReg(x, z + RC) || inReg(x, z - RC)) || idx.onAny(x, z) < 8 || Math.hypot(x - A[0], z - A[1]) < CASTLE_R + 8 || protect(x, z)) continue; live.push(j * cols + i); }
    for (let pass = 0; pass < 28; pass++) { const nv = live.map((k) => { let sum = 0; for (const dk of [-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1]) sum += H[k + dk]; return H[k] + 0.5 * (sum / 8 - H[k]); }); live.forEach((k, n) => { H[k] = nv[n]; }); } }

  // ---- the gates and the fence furniture: a checkpoint and two guard posts inside each gate, a watch tower about every 110 m of fence
  const kit = new Kit(), posts = [], towers = [];
  gates.forEach((g, gi) => {
    const [gx0, gz0] = g.p, dx = g.road[0] - gx0, dz = g.road[1] - gz0, dl = Math.hypot(dx, dz) || 1, dir = [dx / dl, dz / dl], ang = Math.atan2(-dz, dx), strip = Math.max(0, dl - g.road[2] - 3.4);
    for (let d = 0; d + 4.4 <= strip; d += 4.4) { const x = gx0 + dir[0] * (d + 2.2), z = gz0 + dir[1] * (d + 2.2); kit.add(boxGeo(4.4, 0.16, 8, x, hAt(x, z) + 0.02, z, ang), '#8d8a80'); }   // (whole slabs only: none on the pavement)
    const x = gx0 - dir[0] * 6, z = gz0 - dir[1] * 6;   // (inside the gate: nothing of the base stands on the street or its pavement)
    items.push({ kind: 'checkpoint', x, z, a: Math.atan2(dir[0], dir[1]), y: hAt(x, z) + 0.1, o: { w: 8 }, label: gi ? 'VEHICLE CHECKPOINT 2' : 'VEHICLE CHECKPOINT', top: 6, mk: 'military' }); bump('checkpoint');
    posts.push([gx0 - dir[1] * 9 - dir[0] * 6, gz0 + dir[0] * 9 - dir[1] * 6], [gx0 + dir[1] * 9 - dir[0] * 6, gz0 - dir[0] * 9 - dir[1] * 6]);
  });
  { let run = 0; ring.slice(0, -1).forEach((p, i) => { if (i) run += Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]); if (run >= 110) { run = 0; towers.push([p[0] + (cen[0] - p[0]) * 0.03, p[1] + (cen[1] - p[1]) * 0.03]); } }); }
  posts.forEach(([x, z]) => {
    const y = hAt(x, z); if (y < 1.5 || idx.onAny(x, z) < 9 || inSite(x, z, 2)) return;   // (never near a street, never on another building)
    items.push({ kind: 'guard', x, z, a: Math.atan2(cen[0] - x, cen[1] - z) + Math.PI, y: y + 0.05, o: {}, collide: [[1.6, 1.6, 0, 0, 2.9]], label: 'GUARD POST (GATE)', top: 5, mk: 'military' }); bump('guard');
  });
  towers.forEach(([x, z]) => {
    const y = hAt(x, z); if (y < 1.5 || idx.onAny(x, z) < 9 || inSite(x, z, 2) || !inReg(x, z) || placed.some((p) => rectsOverlap(p, { cx: x, cz: z, hw: 3, hd: 3, c: 1, s: 0 }, 1))) return;
    items.push({ kind: 'tower', x, z, a: Math.atan2(cen[0] - x, cen[1] - z), y: y + 0.05, o: {}, collide: [[1.9, 1.9, 0, 0, 9.8]], label: 'WATCH TOWER', top: 12, mk: 'military' }); bump('tower');
  });

  // ---- the roads themselves: a ribbon along each, its two edges laid on the final ground every 3 m (so that it follows the cross-fall and never steps),
  // with a dashed yellow centre line
  const ribbon = (pts, col) => {   // pts: [[x, y, z] left, [x, y, z] right] per station -> one strip of quads facing up
    const pos = [];
    for (let i = 1; i < pts.length; i++) {
      const [l0, r0] = pts[i - 1], [l1, r1] = pts[i];
      for (const tri of [[l0, r0, l1], [r0, r1, l1]]) {
        const [a, b, c] = tri, ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);   // (the triangle's up-facing winding)
        for (const v of (ny > 0 ? [a, b, c] : [a, c, b])) pos.push(...v);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); kit.add(g, col);
  };
  roads.forEach((r, ri) => {
    const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), n = Math.max(1, Math.ceil(L / 2)), dx = (r.b[0] - r.a[0]) / (L || 1), dz = (r.b[1] - r.a[1]) / (L || 1), nx = -dz, nz = dx;
    const road = [], dash = [];
    for (let i = 0; i <= n; i++) {
      const cx = r.a[0] + (r.b[0] - r.a[0]) * (i / n), cz = r.a[1] + (r.b[1] - r.a[1]) * (i / n), y0 = 0.2 + ri * 0.004, hc = Math.max(hAt(cx, cz), hAt(cx + nx * 1.8, cz + nz * 1.8), hAt(cx - nx * 1.8, cz - nz * 1.8));   // (the road rides on the highest ground across it, so no hump shows through)
      const pt = (off, w) => { const x = cx + nx * off * w, z = cz + nz * off * w; return [x, Math.max(hAt(x, z), hc - 0.15) + y0, z]; };
      road.push([pt(1, ROAD_HW), pt(-1, ROAD_HW)]);
      if (i % 2 === 0 && i < n) { const x1 = cx + dx * 1.6, z1 = cz + dz * 1.6; const q = (xx, zz, off) => [xx + nx * off, Math.max(hAt(xx + nx * off, zz + nz * off), hc - 0.15) + y0 + 0.04, zz + nz * off]; dash.push([[q(cx, cz, 0.1), q(cx, cz, -0.1)], [q(x1, z1, 0.1), q(x1, z1, -0.1)]]); }
    }
    ribbon(road, 'asphalt'); for (const d of dash) ribbon(d, 'yellow');
  });

  // ---- the vehicles: four tanks in each tank park, two trucks in front of each military garage
  const vehicles = [], helipads = [];
  for (const park of parks) { const p = park.site; for (let i = 0; i < 4; i++) { const lx = -p.hw + 3 + 9 + i * ((2 * p.hw - 24) / 3), [x, z] = [p.cx + lx * p.c, p.cz - lx * p.s]; vehicles.push({ model: 'tank', x, z, heading: p.a + Math.PI }); } }
  for (const g of gar) for (let i = 0; i < 2; i++) { const p = g.site, lx = -9 + i * 14, off = p.hd - 1.2; vehicles.push({ model: 'jeep', x: p.cx + lx * p.c + p.s * off, z: p.cz - lx * p.s + p.c * off, heading: p.a }); }
  for (const [list, model, n, bw] of [[packed.bigpark, 'armytruck', 6, 4.8], [packed.smallpark, 'jeep', 6, 4.2]]) for (const park of list) for (let i = 0; i < n; i++) {   // (one vehicle in each bay)
    const p = park.site, spec = items.find((it) => it.site === p), w = spec.o.w, lx = -w / 2 + 1 + (i + 0.5) * bw;
    vehicles.push({ model, x: p.cx + lx * p.c, z: p.cz - lx * p.s, heading: p.a });
  }
  for (const pad of pads) helipads.push({ x: pad.x, z: pad.z, y: pad.y + 0.3, heading: pad.a });

  // a foundation under every building where the ground falls away below its pad (placeholders.js builds it down to `foot`)
  for (const it of items) if (it.site) {
    const { cx, cz, hw, hd, c, s } = it.site; let lo = Infinity;
    for (let k = 0; k < 40; k++) { const t = (k / 40) * 4, side = Math.floor(t), u = (t - side) * 2 - 1, lx = side % 2 ? (side === 1 ? hw + 0.6 : -hw - 0.6) : u * hw, lz = side % 2 ? u * hd : (side === 0 ? hd + 0.6 : -hd - 0.6); lo = Math.min(lo, hAt(cx + lx * c + lz * s, cz - lx * s + lz * c)); }
    it.foot = Math.max(lo, it.site.y - 1.6);   // (a low plinth at most: the ground is graded, not walled) it.plinth = [2 * hw, 2 * hd, 0, 0];
  }
  stats.axis = { theta: th, qS, pC }; stats.ring = ring.length - 1; stats.gates = gates.map((g) => g.p.map(Math.round));
  stats.coverage = Math.round((placed.reduce((s, p) => s + 4 * p.hw * p.hd, 0) / (regionPts.length * RC * RC)) * 100);
  // how close anything of the base comes to a public street's edge (metres), for the report
  let nearest = Infinity;
  for (const p of placed) for (let ix = 0; ix <= 8; ix++) for (let iz = 0; iz <= 8; iz++) { const lx = -p.hw + (2 * p.hw * ix) / 8, lz = -p.hd + (2 * p.hd * iz) / 8; nearest = Math.min(nearest, idx.onAny(p.cx + lx * p.c + lz * p.s, p.cz - lx * p.s + lz * p.c)); }
  for (const it of items) nearest = Math.min(nearest, idx.onAny(it.x, it.z));
  stats.nearestRoadEdge = Math.round(nearest * 10) / 10;
  stats.vehicles = { tanks: vehicles.filter((v) => v.model === 'tank').length, smallTrucks: vehicles.filter((v) => v.model === 'jeep').length, bigTrucks: vehicles.filter((v) => v.model === 'armytruck').length, helicopters: helipads.length };
  return { items, fence, skip, kit, vehicles, helipads, stats, placed, A, roads };
}

/** The fence and its collision (thin solid boxes along each stretch, the gates left open). */
export function buildFence(scene, grid, plan, ground, addKit) {
  const { poly, gaps } = plan.fence;
  addKit(scene, fenceGeometry(poly, ground, gaps, { skip: plan.skip }), 'morro fence');
  let s = 0;
  for (let i = 1; i < poly.length; i++) {
    const [ax, az] = poly[i - 1], [bx, bz] = poly[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 4));
    for (let j = 0; j < n; j++) {
      const t0 = j / n, t1 = (j + 1) / n, a0 = s + L * t0, a1 = s + L * t1;
      if (gaps.some(([g0, g1]) => a1 >= g0 && a0 <= g1)) continue;
      if (plan.skip(ax + (bx - ax) * t0, az + (bz - az) * t0) || plan.skip(ax + (bx - ax) * t1, az + (bz - az) * t1)) continue;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const y = Math.max(ground(x0, z0), ground(x1, z1)); if (Math.min(ground(x0, z0), ground(x1, z1)) < -0.8) continue;
      grid.add({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: Math.hypot(x1 - x0, z1 - z0) / 2 + 0.2, hz: 0.32, a: -Math.atan2(z1 - z0, x1 - x0), h: y + 3.4, small: true });
    }
    s += L;
  }
}
