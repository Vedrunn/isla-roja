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

  // ---- the layout, along the axis (u up the headland from the castle, v across it)
  const admin = place({ kind: 'admin', w: 24, d: 14, h: 8, label: 'MILITARY ADMINISTRATION', top: 11 }, 92, 0, 1);
  const bks = [[120, 46, -1], [162, 46, -1], [120, -46, 1], [162, -46, 1]].map(([u, v, f], i) => place({ kind: 'barracks', w: 40, d: 12, h: 5, label: `BARRACKS ${i + 1}`, top: 8 }, u, v, f));
  const gar = [[205, 46, -1], [245, 46, -1]].map(([u, v, f], i) => place({ kind: 'garage', w: 34, d: 16, h: 5.8, label: `MILITARY GARAGE ${i + 1}`, top: 8 }, u, v, f));
  const wh = [[205, -46, 1], [245, -46, 1]].map(([u, v, f], i) => place({ kind: 'warehouse', w: 30, d: 16, h: 8, label: `MILITARY WAREHOUSE ${i + 1}`, top: 11 }, u, v, f));
  const tankpark = place({ kind: 'tankpark', w: 66, d: 34, h: 0.5, solid: false, label: 'TANK PARK', top: 6, front: 0 }, 192, 0, 1, { clearance: 3 });
  const heli = place({ kind: 'helipad', w: 30, d: 30, r: 14, h: 0.3, solid: false, label: 'HELIPAD', top: 6, front: 0 }, 70, 62, 1, { clearance: 3 });
  let train = null;
  for (const [u, v] of [[120, 120], [180, -130], [60, 120], [260, 0], [90, -120]]) { train = place({ kind: 'training', retry: true, w: 64, d: 40, h: 0.1, solid: false, label: 'TRAINING GROUND', top: 6, front: 0, flat: 12 }, u, v, 1, { clearance: 3 }); if (train) break; }
  const flag = place({ kind: 'flagpole', w: 4, d: 4, h: 14, solid: false, label: 'FLAGPOLE', top: 16, front: 0, flat: 6 }, 66, -18, 1, { clearance: 2 });
  // the helipad's disc is drawn about its centre, so its body sits in the middle of its pad
  if (heli) { const it = items.find((i) => i.site === heli.site); it.o.zc = 0; }
  if (train) { const it = items.find((i) => i.site === train.site); it.o.zc = 0; }
  if (tankpark) { const it = items.find((i) => i.site === tankpark.site); it.o.zc = 0; }

  if (!train) stats.failed.push('TRAINING GROUND');
  // ---- the perimeter: the convex hull of everything, a margin out, with the castle's circle inside it
  const pts = [];
  for (const p of placed) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([p.cx + (sx * (p.hw + 12)) * p.c + (sz * (p.hd + 12)) * p.s, p.cz - (sx * (p.hw + 12)) * p.s + (sz * (p.hd + 12)) * p.c]);
  for (let k = 0; k < 14; k++) { const t = (k / 14) * Math.PI * 2; pts.push([A[0] + Math.cos(t) * (CASTLE_R + 16), A[1] + Math.sin(t) * (CASTLE_R + 16)]); }
  const ring = hull(pts); ring.push(ring[0]);
  const cen = ring.slice(0, -1).reduce((q, p) => [q[0] + p[0] / (ring.length - 1), q[1] + p[1] / (ring.length - 1)], [0, 0]);
  // the access: the nearest street point to the compound, and where the line to it crosses the perimeter
  let road = null, bd = Infinity;
  for (const l of lines) if (!l.bridge) for (const p of l.pts) { const d = Math.hypot(p[0] - cen[0], p[1] - cen[1]); if (d < bd) { bd = d; road = [p[0], p[1], l.hw]; } }
  let gate = null, gs = 0, arc = 0, gd = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1], [bx, bz] = ring[i], L = Math.hypot(bx - ax, bz - az);
    for (let t = 0; t <= 1; t += 0.05) { const x = ax + (bx - ax) * t, z = az + (bz - az) * t, d = Math.hypot(x - road[0], z - road[1]); if (d < gd) { gd = d; gate = [x, z]; gs = arc + L * t; } }
    arc += L;
  }
  const gaps = [[gs - 6, gs + 6]];
  const fence = { poly: ring, gaps };
  const skip = (x, z) => idx.onAny(x, z) < 6;   // the fence stops short of any street and its pavement: traffic is never in its way
  // the access strip from the gate to the street: concrete slabs on the ground
  const kit = new Kit(), dx = road[0] - gate[0], dz = road[1] - gate[1], dl = Math.hypot(dx, dz) || 1, dir = [dx / dl, dz / dl], ang = Math.atan2(-dz, dx);
  const strip = Math.max(0, dl - road[2] - 3.4);
  for (let d = 0; d + 4.4 <= strip; d += 4.4) {   // (whole slabs only: the last one ends at the pavement's outer edge, none on it)
    const x = gate[0] + dir[0] * (d + 2.2), z = gate[1] + dir[1] * (d + 2.2), y = hAt(x, z);
    kit.add(boxGeo(4.4, 0.16, 8, x, y + 0.02, z, ang), '#8d8a80');
  }
  // the checkpoint on the strip just outside the gate, its barrier across it, and the guard posts either side
  const gy = hAt(gate[0], gate[1]), ca = Math.atan2(dir[0], dir[1]);
  const gx = gate[0] - dir[0] * 6, gz = gate[1] - dir[1] * 6;   // (inside the gate: nothing of the base stands on the street or its pavement)
  items.push({ kind: 'checkpoint', x: gx, z: gz, a: ca, y: hAt(gx, gz) + 0.1, o: { w: 8 }, label: 'VEHICLE CHECKPOINT', top: 6, mk: 'military' }); bump('checkpoint');
  const posts = [[gate[0] - dir[1] * 9 - dir[0] * 6, gate[1] + dir[0] * 9 - dir[1] * 6], [gate[0] + dir[1] * 9 - dir[0] * 6, gate[1] - dir[0] * 9 - dir[1] * 6]];
  // (more guard posts at the corners of the perimeter, the furthest from the gate)
  const far = ring.slice(0, -1).map((p, i) => ({ p, i, d: Math.hypot(p[0] - gate[0], p[1] - gate[1]) })).sort((a, b) => b.d - a.d).slice(0, 3);
  for (const e of far) posts.push([e.p[0] + (cen[0] - e.p[0]) * 0.03, e.p[1] + (cen[1] - e.p[1]) * 0.03]);
  posts.forEach(([x, z], i) => {
    const y = hAt(x, z); if (y < 1 || idx.onAny(x, z) < 9) return;   // (never near a street)
    items.push({ kind: 'guard', x, z, a: Math.atan2(cen[0] - x, cen[1] - z) + (i < 2 ? Math.PI : 0), y: y + 0.05, o: {}, collide: [[1.6, 1.6, 0, 0, 2.9]], label: i < 2 ? 'GUARD POST (GATE)' : 'GUARD POST', top: 5, mk: 'military' }); bump('guard');
  });

  // ---- the vehicles
  const vehicles = [], helipads = [];
  if (tankpark) { const p = tankpark.site; for (let i = 0; i < 4; i++) { const lx = -p.hw + 3 + 9 + i * ((2 * p.hw - 24) / 3), [x, z] = [p.cx + lx * p.c, p.cz - lx * p.s]; vehicles.push({ model: 'tank', x, z, heading: p.a + Math.PI }); } }
  const trucks = [];
  for (const g of gar) if (g) for (let i = 0; i < 2; i++) { const p = g.site, lx = -8 + i * 12, wx = p.cx + lx * p.c + (p.hd - 2) * p.s * 0.2, wz = p.cz - lx * p.s + (p.hd - 2) * p.c * 0.2; trucks.push({ model: 'jeep', x: wx + p.s * 3.5, z: wz + p.c * 3.5, heading: p.a }); }
  vehicles.push(...trucks);
  if (heli) helipads.push({ x: heli.x, z: heli.z, y: heli.y + 0.3, heading: heli.a });
  void admin; void bks; void wh; void train; void flag; void gy;
  stats.axis = { phi, anchor: A }; stats.ring = ring.length - 1; stats.gate = gate; stats.road = road;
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
