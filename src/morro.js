// El Morro as a Cold War military installation, built round the headland's castle and its lighthouse (nmlandmarks.js, lighthouse.js: both
// stay exactly as they are; nothing here is built within CASTLE_R of the castle). It is laid out from the ground itself:
//   - an axis runs from the castle up the headland to the plateau; the buildings stand in rows along it, their fronts to its centre line
//   - each building gets its own levelled pad (the ground is levelled before anything reads it), clear of roads and of the castle
//   - a convex perimeter of fence posts and wire surrounds the whole lot (the castle and the lighthouse included), open at the main
//     gate, where a checkpoint stands on a short concrete access strip to the nearest street, with guard posts either side
// Buildings: administration, barracks, military garages, warehouses, guard posts, a tank park, a helipad, a training ground and a
// flagpole, each a placeholder (placeholders.js) in olive, military green, grey, concrete and muted beige, with its label. Vehicles:
// AMX-30 tanks in the tank park, Kaiser Jeep M715 trucks by the garages, a Cheyenne helicopter on the helipad (main.js parks them).
import { quarterAt } from './districts.js';
import { Kit, fenceGeometry } from './placeholders.js';

export const CASTLE_R = 62;    // metres kept clear round the castle's spot (the castle is 56 x 40 m, the lighthouse 14 m from its middle)

const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** Levels H (the baked heights) to `ty` under the rect (cx, cz, hw, hd, c, s) and eases it out to the old ground over `blend` metres. */
export function levelPad(H, cols, rows, S, X0, Z0, r, ty, blend = 9) {
  const R = Math.hypot(r.hw, r.hd) + blend + S;
  for (let j = Math.max(0, Math.floor((r.cz - R - Z0) / S)); j <= Math.min(rows - 1, Math.ceil((r.cz + R - Z0) / S)); j++)
    for (let i = Math.max(0, Math.floor((r.cx - R - X0) / S)); i <= Math.min(cols - 1, Math.ceil((r.cx + R - X0) / S)); i++) {
      const dx = X0 + i * S - r.cx, dz = Z0 + j * S - r.cz, lx = dx * r.c - dz * r.s, lz = dx * r.s + dz * r.c;
      const d = Math.hypot(Math.max(Math.abs(lx) - r.hw, 0), Math.max(Math.abs(lz) - r.hd, 0));
      const w = d <= 0 ? 1 : 1 - smooth(d / blend);
      if (w > 0) { const k = j * cols + i; H[k] += (ty - H[k]) * w; }
    }
}

const rectsOverlap = (A, B, m = 0) => {
  for (const R of [A, B]) for (const ax of [[R.c, -R.s], [R.s, R.c]]) {
    const ext = (Q) => { const e = (Q.hw + m) * Math.abs(ax[0] * Q.c - ax[1] * Q.s) + (Q.hd + m) * Math.abs(ax[0] * Q.s + ax[1] * Q.c), c = Q.cx * ax[0] + Q.cz * ax[1]; return [c - e, c + e]; };
    const [a0, a1] = ext(A), [b0, b1] = ext(B); if (a1 < b0 || b1 < a0) return false;
  }
  return true;
};
const hull = (pts) => {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = []; for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  const up = []; for (const p of P.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
};

/**
 * ctx: { anchor: the castle's spot (x, z), toward: a point up the headland (x, z), H, cols, rows, S, X0, Z0, hAt, lines, idx, inSite, addSite }.
 * Levels the pads in H and returns the plan: { items (placeholders.js), fence, kit (the access strip), vehicles, helipads, stats }.
 */
export function planMorro(ctx) {
  const { anchor: A, toward: Pt, H, cols, rows, S, X0, Z0, hAt, lines, idx, inSite, addSite } = ctx;
  const phi = Math.atan2(Pt[1] - A[1], Pt[0] - A[0]), U = [Math.cos(phi), Math.sin(phi)], V = [-Math.sin(phi), Math.cos(phi)];
  const at = (cu, cv) => [A[0] + U[0] * cu + V[0] * cv, A[1] + U[1] * cu + V[1] * cv];
  const placed = [], items = [], stats = { placed: {}, failed: [] };
  const bump = (k) => { stats.placed[k] = (stats.placed[k] || 0) + 1; };

  // a building of `spec` ({ kind, w, d, label, flat }): its front looks at the centre line (face: +1 looks to -v, -1 to +v); searched outward from (cu, cv)
  const place = (spec, cu, cv, face = 1, { clearance = 4 } = {}) => {
    const f = [-V[0] * face, -V[1] * face], a = Math.atan2(f[0], f[1]), c = Math.cos(a), s = Math.sin(a);
    const hw = spec.w / 2 + clearance, hd = spec.d / 2 + clearance + (spec.front ?? 4);
    for (let r = 0; r <= 240; r += 6) for (let k = 0, n = r ? 14 : 1; k < n; k++) {
      const t = (k / n) * Math.PI * 2 + r, [x, z] = at(cu + Math.cos(t) * r, cv + Math.sin(t) * r);
      const rect = { cx: x, cz: z, hw, hd, c, s };
      if (Math.hypot(x - A[0], z - A[1]) < CASTLE_R + Math.hypot(hw, hd) * 0.6) continue;
      if (quarterAt(x, z) !== 'morro') continue;
      let lo = Infinity, hi = -Infinity, sum = 0, n2 = 0, bad = false;
      for (let ix = 0; ix <= 6 && !bad; ix++) for (let iz = 0; iz <= 5; iz++) {
        const lx = -hw + (2 * hw * ix) / 6, lz = -hd + (2 * hd * iz) / 5, wx = x + lx * c + lz * s, wz = z - lx * s + lz * c, h = hAt(wx, wz);
        if (h < 4 || idx.onAny(wx, wz) < 9 || Math.hypot(wx - A[0], wz - A[1]) < CASTLE_R - 6) { bad = true; break; }
        lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n2++;
      }
      if (bad || hi - lo > (spec.flat ?? 9) || inSite(x, z, 4) || placed.some((p) => rectsOverlap(p, rect, 5))) continue;
      const ty = Math.round((sum / n2) * 2) / 2;
      levelPad(H, cols, rows, S, X0, Z0, rect, ty, 9);
      const site = { kind: 'military', cx: x, cz: z, hw, hd, a, c, s, y: ty }; addSite(site); placed.push(site);
      bump(spec.kind);
      const zc = hd - (spec.front ?? 4) - clearance - spec.d / 2 + (spec.front ?? 4) * 0;   // the body's centre, local z (its front clearance on the +z side)
      const o = { w: spec.w, d: spec.d, h: spec.h, zc, r: spec.r };
      items.push({ kind: spec.kind, x, z, a, y: ty + 0.05, o, collide: spec.solid === false ? null : [[spec.w / 2, spec.d / 2, 0, zc, spec.h || 6]], label: spec.label, top: spec.top ?? 8, mk: 'military', site });
      return { x, z, a, y: ty + 0.05, site, zc };
    }
    if (!spec.retry) stats.failed.push(spec.label); return null;
  };

  // ---- the empty ground of the headland: every dry cell of El Morro's quarter, off the streets, joined to the castle (the fence encloses all of it)
  const RC = 8, RX = A[0] - 520, RZ = A[1] - 360, RW = 140, RD = 110, reg = new Uint8Array(RW * RD);
  const okCell = (x, z) => hAt(x, z) > 4 && quarterAt(x, z) === 'morro' && idx.onAny(x, z) >= 11 && Math.hypot(x - A[0], z - A[1]) < 380;
  { const q = [], seed = at(60, 0); const ci = (x, z) => [Math.floor((x - RX) / RC), Math.floor((z - RZ) / RC)];
    const [si, sj] = ci(...seed); if (si >= 0 && sj >= 0 && si < RW && sj < RD) { reg[sj * RW + si] = 1; q.push([si, sj]); }
    while (q.length) { const [i, j] = q.pop(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= RW || nj >= RD || reg[nj * RW + ni]) continue; if (okCell(RX + (ni + 0.5) * RC, RZ + (nj + 0.5) * RC)) { reg[nj * RW + ni] = 1; q.push([ni, nj]); } } } }
  const regionPts = []; let regionCells = 0;
  for (let j = 0; j < RD; j++) for (let i = 0; i < RW; i++) if (reg[j * RW + i]) { regionCells++; regionPts.push([RX + (i + 0.5) * RC, RZ + (j + 0.5) * RC]); }
  stats.regionArea = Math.round(regionCells * RC * RC);

  // ---- the layout, along the axis (u up the headland from the castle, v across it). Core buildings first, then the rest of the ground fills up
  const WIDE = [[150, 150], [250, 150], [150, -150], [250, -150], [350, 60], [350, -60], [100, -120], [100, 120], [420, 0], [300, 200], [300, -200]];   // (where else to look when a building's own spot is taken)
  const one = (spec, prefs, face) => { for (const [u, v] of [...prefs, ...WIDE]) { const r = place({ ...spec, retry: true }, u, v, face); if (r) return r; } stats.failed.push(spec.label); return null; };
  const admin = one({ kind: 'admin', w: 24, d: 14, h: 8, label: 'MILITARY ADMINISTRATION', top: 11 }, [[92, 0]], 1);
  const parks = [], pads = [], trains = [];
  [[192, 0], [300, 70], [330, -80]].forEach(([u, v], i) => { const r = place({ kind: 'tankpark', retry: true, w: 66, d: 34, h: 0.5, solid: false, label: i ? `TANK PARK ${i + 1}` : 'TANK PARK', top: 6, front: 0, flat: 12 }, u, v, 1, { clearance: 3 }); if (r) parks.push(r); else stats.failed.push(`TANK PARK ${i + 1}`); });
  [[70, 62], [60, -62], [330, 0]].forEach(([u, v], i) => { const r = place({ kind: 'helipad', retry: true, w: 30, d: 30, r: 14, h: 0.3, solid: false, label: i ? `HELIPAD ${i + 1}` : 'HELIPAD', top: 6, front: 0 }, u, v, 1, { clearance: 3 }); if (r) pads.push(r); });
  [[[120, 160], [60, 120], [90, 200]], [[180, -160], [260, -150], [90, -120]]].forEach((prefs, i) => { for (const [u, v] of prefs) { const r = place({ kind: 'training', retry: true, w: 64, d: 40, h: 0.1, solid: false, label: i ? 'TRAINING GROUND 2' : 'TRAINING GROUND', top: 6, front: 0, flat: 12 }, u, v, 1, { clearance: 3 }); if (r) { trains.push(r); break; } } });
  const bks = [], gar = [], wh = [];
  [[120, 46, -1], [162, 46, -1], [120, -46, 1], [162, -46, 1], [120, 100, -1], [162, 100, -1], [120, -100, 1], [162, -100, 1], [205, 100, -1], [245, 100, -1]]
    .forEach(([u, v, f], i) => bks.push(one({ kind: 'barracks', w: 40, d: 12, h: 5, label: `BARRACKS ${i + 1}`, top: 8 }, [[u, v], [u + 40, v], [u - 40, v]], f)));
  [[205, 46, -1], [245, 46, -1], [285, 46, -1]].forEach(([u, v, f], i) => gar.push(one({ kind: 'garage', w: 34, d: 16, h: 5.8, label: `MILITARY GARAGE ${i + 1}`, top: 8 }, [[u, v], [u + 40, v + 30]], f)));
  [[205, -46, 1], [245, -46, 1], [205, -100, 1], [245, -100, 1]].forEach(([u, v, f], i) => wh.push(one({ kind: 'warehouse', w: 30, d: 16, h: 8, label: `MILITARY WAREHOUSE ${i + 1}`, top: 11 }, [[u, v], [u + 40, v - 30]], f)));
  const admin2 = one({ kind: 'admin', w: 24, d: 14, h: 8, label: 'MILITARY ADMINISTRATION 2', top: 11 }, [[300, 0], [260, 0], [330, -40]], 1);
  const flag = one({ kind: 'flagpole', w: 4, d: 4, h: 14, solid: false, label: 'FLAGPOLE', top: 16, front: 0, flat: 6 }, [[66, -18]], 1);
  // (discs and pads are drawn about their centre, so their body sits in the middle of the pad)
  for (const r of [...parks, ...pads, ...trains]) { const it = items.find((i) => i.site === r.site); if (it) it.o.zc = 0; }
  const heli = pads[0], train = trains[0], tankpark = parks[0];

  // ---- the perimeter: the convex hull of all the empty ground and everything built on it (and the castle's circle). Where it passes over water or
  // within 6 m of a street the fence is simply not drawn, so the sea and the streets are its limit there
  // the outline of the region: its boundary edges (cell sides with no region cell beyond them) chained into loops, the longest loop simplified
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
  const dp = (P, tol) => {   // Douglas-Peucker on a closed loop, cut at its two furthest points
    if (P.length < 8) return P;
    const far = (Q) => { let bi = 0, bd = -1; for (let i = 1; i < Q.length; i++) { const d = Math.hypot(Q[i][0] - Q[0][0], Q[i][1] - Q[0][1]); if (d > bd) { bd = d; bi = i; } } return bi; };
    const cut = far(P), rec = (Q) => { if (Q.length < 3) return Q; const [ax, az] = Q[0], [bx, bz] = Q[Q.length - 1], L = Math.hypot(bx - ax, bz - az) || 1; let mi = 0, md = -1; for (let i = 1; i < Q.length - 1; i++) { const d = Math.abs((bx - ax) * (az - Q[i][1]) - (ax - Q[i][0]) * (bz - az)) / L; if (d > md) { md = d; mi = i; } } return md > tol ? [...rec(Q.slice(0, mi + 1)).slice(0, -1), ...rec(Q.slice(mi))] : [Q[0], Q[Q.length - 1]]; };
    return [...rec(P.slice(0, cut + 1)).slice(0, -1), ...rec([...P.slice(cut), P[0]]).slice(0, -1)];
  };
  const ring = dp(loop.map(([i, j]) => [RX + i * RC, RZ + j * RC]), 9); ring.push(ring[0]);
  const cen = regionPts.reduce((q, p) => [q[0] + p[0] / regionPts.length, q[1] + p[1] / regionPts.length], [0, 0]);
  void hull;
  const skip = (x, z) => idx.onAny(x, z) < 6;   // the fence stops short of any street and its pavement: traffic is never in its way
  // the gates: the perimeter's points nearest the street, the main one and a second one at least 150 m round from it; each opens onto a concrete strip
  // to the street (ending at the pavement's outer edge), with a checkpoint and two guard posts inside it
  const roadPts = []; for (const l of lines) if (!l.bridge) for (const p of l.pts) roadPts.push([p[0], p[1], l.hw]);
  const arcAt = (x, z) => { let best = null, bd = Infinity, arc = 0; for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i], L = Math.hypot(bx - ax, bz - az); for (let t = 0; t <= 1; t += 0.05) { const px = ax + (bx - ax) * t, pz = az + (bz - az) * t, d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; best = { p: [px, pz], s: arc + L * t, d }; } } arc += L; } return best; };
  const gates = [], cand = [];
  for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i], L = Math.hypot(bx - ax, bz - az); for (let t = 0; t < L; t += 3) { const x = ax + ((bx - ax) * t) / L, z = az + ((bz - az) * t) / L, d = idx.onAny(x, z); if (d >= 10 && d < 60 && hAt(x, z) > 4) cand.push({ p: [x, z], d }); } }
  cand.sort((p, q) => p.d - q.d);
  for (const c of cand) {
    if (gates.length >= 2) break;
    if (gates.some((g) => Math.hypot(g.p[0] - c.p[0], g.p[1] - c.p[1]) < 150)) continue;
    let road = null, bd = Infinity; for (const r of roadPts) { const d = Math.hypot(r[0] - c.p[0], r[1] - c.p[1]); if (d < bd) { bd = d; road = r; } }
    const e = arcAt(c.p[0], c.p[1]); gates.push({ p: c.p, s: e.s, road });
  }
  const gaps = gates.map((g) => [g.s - 6, g.s + 6]);
  const fence = { poly: ring, gaps };
  const kit = new Kit(), posts = [];
  gates.forEach((g, gi) => {
    const [gx0, gz0] = g.p, dx = g.road[0] - gx0, dz = g.road[1] - gz0, dl = Math.hypot(dx, dz) || 1, dir = [dx / dl, dz / dl], ang = Math.atan2(-dz, dx), strip = Math.max(0, dl - g.road[2] - 3.4);
    for (let d = 0; d + 4.4 <= strip; d += 4.4) { const x = gx0 + dir[0] * (d + 2.2), z = gz0 + dir[1] * (d + 2.2); kit.add(boxGeo(4.4, 0.16, 8, x, hAt(x, z) + 0.02, z, ang), '#8d8a80'); }   // (whole slabs only: none on the pavement)
    const x = gx0 - dir[0] * 6, z = gz0 - dir[1] * 6;   // (inside the gate: nothing of the base stands on the street or its pavement)
    items.push({ kind: 'checkpoint', x, z, a: Math.atan2(dir[0], dir[1]), y: hAt(x, z) + 0.1, o: { w: 8 }, label: gi ? 'VEHICLE CHECKPOINT 2' : 'VEHICLE CHECKPOINT', top: 6, mk: 'military' }); bump('checkpoint');
    posts.push([gx0 - dir[1] * 9 - dir[0] * 6, gz0 + dir[0] * 9 - dir[1] * 6, 1], [gx0 + dir[1] * 9 - dir[0] * 6, gz0 - dir[0] * 9 - dir[1] * 6, 1]);
  });
  // (more guard posts round the perimeter, one at every sixth vertex)
  { let run = 0; ring.slice(0, -1).forEach((p, i) => { if (i) run += Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]); if (run >= 90) { run = 0; posts.push([p[0] + (cen[0] - p[0]) * 0.04, p[1] + (cen[1] - p[1]) * 0.04, 0]); } }); }
  posts.forEach(([x, z, gate]) => {
    const y = hAt(x, z); if (y < 1.5 || idx.onAny(x, z) < 9 || inSite(x, z, 2)) return;   // (never near a street, never on another building)
    items.push({ kind: 'guard', x, z, a: Math.atan2(cen[0] - x, cen[1] - z) + (gate ? Math.PI : 0), y: y + 0.05, o: {}, collide: [[1.6, 1.6, 0, 0, 2.9]], label: gate ? 'GUARD POST (GATE)' : 'GUARD POST', top: 5, mk: 'military' }); bump('guard');
  });

  // ---- the vehicles: four tanks in each tank park, two trucks at each military garage
  const vehicles = [], helipads = [];
  for (const park of parks) { const p = park.site; for (let i = 0; i < 4; i++) { const lx = -p.hw + 3 + 9 + i * ((2 * p.hw - 24) / 3), [x, z] = [p.cx + lx * p.c, p.cz - lx * p.s]; vehicles.push({ model: 'tank', x, z, heading: p.a + Math.PI }); } }
  for (const g of gar) if (g) for (let i = 0; i < 2; i++) { const p = g.site, lx = -8 + i * 12, wx = p.cx + lx * p.c, wz = p.cz - lx * p.s; vehicles.push({ model: 'jeep', x: wx + p.s * 3.5, z: wz + p.c * 3.5, heading: p.a }); }
  for (const pad of pads) helipads.push({ x: pad.x, z: pad.z, y: pad.y + 0.3, heading: pad.a });
  void admin; void admin2; void bks; void wh; void train; void flag; void heli; void tankpark;
  stats.axis = { phi, anchor: A }; stats.ring = ring.length - 1; stats.gates = gates.map((g) => g.p.map(Math.round));
  // how close anything of the base comes to a street's edge (metres), for the report
  let near = Infinity;
  for (const p of placed) for (let ix = 0; ix <= 8; ix++) for (let iz = 0; iz <= 8; iz++) { const lx = -p.hw + (2 * p.hw * ix) / 8, lz = -p.hd + (2 * p.hd * iz) / 8; near = Math.min(near, idx.onAny(p.cx + lx * p.c + lz * p.s, p.cz - lx * p.s + lz * p.c)); }
  for (const it of items) near = Math.min(near, idx.onAny(it.x, it.z));
  stats.nearestRoadEdge = Math.round(near * 10) / 10;
  return { items, fence, skip, kit, vehicles, helipads, stats, placed, A };
}

import * as THREE from 'three';
function boxGeo(w, h, d, x, y, z, ry) { return new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z); }

/** The fence and its collision (thin solid boxes along each stretch, the gate left open). */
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
      const y = Math.max(ground((x0 + x1) / 2, (z0 + z1) / 2), 0); if (y < 0.4) continue;
      grid.add({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: Math.hypot(x1 - x0, z1 - z0) / 2, hz: 0.18, a: -Math.atan2(z1 - z0, x1 - x0), h: y + 2.4, small: true });
    }
    s += L;
  }
}
