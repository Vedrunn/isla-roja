// The player's map marks ("checkpoints") and the shortest way along the streets to them.
//
// findRoute() runs Dijkstra over the road graph. Both ends are first snapped onto the nearest street (to the exact point on it, not just to
// the nearest crossing), so a mark halfway along a block gets the true shortest way, whichever end of the block is closer.
import * as THREE from 'three';
import { dist } from './util.js';
import { store } from './prefs.js';

export const MAX_MARKS = 8;
const REACHED = 14;     // metres: close enough to a mark to count it as reached
const DRIVE_SPEED = 11; // m/s, for the time estimate

/** The nearest point on any street: which street segment it is on, how far along it, and where. */
export function snapToStreet(graph, x, z) {
  let best = null, bd = Infinity;
  for (const [a, b, len] of graph.edges) {
    const A = graph.nodes[a], B = graph.nodes[b], ex = B.x - A.x, ez = B.z - A.z, l2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - A.x) * ex + (z - A.z) * ez) / l2));
    const px = A.x + ex * t, pz = A.z + ez * t, d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) { bd = d; best = { a, b, t, len, x: px, z: pz, off: Math.sqrt(d) }; }
  }
  return best;
}

/** A tiny binary heap of [priority, node]. */
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(p, v) {
    const a = this.a; a.push([p, v]); let i = a.length - 1;
    while (i > 0) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m;
      }
    }
    return top;
  }
}

/**
 * The shortest route along the streets from (ax, az) to (bx, bz).
 * Returns { pts: [[x, z], ...], length, walkStart, walkEnd, direct } or null. `pts` begins at the start and ends at the goal;
 * the first segment is the walk onto the street (when walkStart > 3 m) and the last is the walk off it (walkEnd > 3 m).
 * If the two ends are not joined by streets, the result is a straight line with direct = true.
 */
export function findRoute(graph, ax, az, bx, bz) {
  const N = graph.nodes.length, S = N, T = N + 1;
  const s = snapToStreet(graph, ax, az), e = snapToStreet(graph, bx, bz);
  if (!s || !e) return null;
  // virtual edges: the start joins both ends of its street segment, and both ends of the goal's segment join the goal
  const extra = new Map(), link = (u, v, len) => { (extra.get(u) || extra.set(u, []).get(u)).push({ to: v, len }); };
  link(S, s.a, s.t * s.len); link(S, s.b, (1 - s.t) * s.len);
  link(e.a, T, e.t * e.len); link(e.b, T, (1 - e.t) * e.len);
  if (s.a === e.a && s.b === e.b) { const d = Math.abs(s.t - e.t) * s.len; link(S, T, d); }
  const d = new Float64Array(N + 2).fill(Infinity), from = new Int32Array(N + 2).fill(-1), heap = new Heap();
  d[S] = 0; heap.push(0, S);
  while (heap.size) {
    const [du, u] = heap.pop();
    if (du > d[u]) continue;
    if (u === T) break;
    const relax = (v, len) => { const nd = du + len; if (nd < d[v]) { d[v] = nd; from[v] = u; heap.push(nd, v); } };
    if (u < N) for (const edge of graph.nodes[u].adj) relax(edge.to, edge.len);
    const ex = extra.get(u); if (ex) for (const edge of ex) relax(edge.to, edge.len);
  }
  const walkStart = s.off, walkEnd = e.off;
  if (!Number.isFinite(d[T])) return { pts: [[ax, az], [bx, bz]], length: dist(ax, az, bx, bz), walkStart: 0, walkEnd: 0, direct: true };
  const chain = []; for (let v = T; v >= 0; v = from[v]) chain.push(v);
  chain.reverse();
  const pts = [[ax, az], [s.x, s.z]];
  for (const v of chain) if (v < N) pts.push([graph.nodes[v].x, graph.nodes[v].z]);
  pts.push([e.x, e.z], [bx, bz]);
  // squeeze out repeated points
  const clean = [pts[0]]; for (let i = 1; i < pts.length; i++) if (dist(pts[i][0], pts[i][1], clean[clean.length - 1][0], clean[clean.length - 1][1]) > 0.05) clean.push(pts[i]);
  if (clean.length < 2) clean.push([bx, bz]);
  return { pts: clean, length: d[T] + walkStart + walkEnd, walkStart, walkEnd, direct: false };
}

/** The marks, the route to each one in turn, and the beacon that shows the next one in the world. */
export class Navigator {
  constructor(G) {
    this.g = G; this.marks = []; this.legs = []; this.last = null; this.dirty = true; this.t = 0;
    this.guide = null; this.guideTo = null; this.guideFrom = null; this.gt = 1; // the way to the mission objective, while the player has no mark of their own
    // a pillar of blue light with a ring on the ground, at the next mark
    const glow = new THREE.MeshBasicMaterial({ color: '#4f93ff', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const edge = new THREE.MeshBasicMaterial({ color: '#8dbbff', transparent: true, opacity: 0.85, depthWrite: false });
    this.beacon = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.8, 40).rotateX(-Math.PI / 2), edge); ring.position.y = 0.3;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 70, 32, 1, true), glow); pillar.position.y = 35;
    this.ring = ring; this.beacon.add(ring, pillar); this.beacon.visible = false; G.scene.add(this.beacon);
  }

  get next() { return this.marks[0] || null; }
  get leg() { return this.legs[0] || null; }
  /** Metres still to go to the next mark along the route, and the minutes that takes in a car. */
  get remaining() { return this.legs[0] ? this.legs[0].length : 0; }
  get total() { return this.legs.reduce((n, l) => n + (l ? l.length : 0), 0); }

  add(x, z) { if (this.marks.length >= MAX_MARKS) return false; this.marks.push({ x, z }); this.dirty = true; return true; }
  remove(i) { this.marks.splice(i, 1); this.dirty = true; }
  clear() { this.marks.length = 0; this.legs = []; this.dirty = true; this.beacon.visible = false; }
  /** The index of the mark within `r` metres of (x, z), or -1. */
  find(x, z, r) { return this.marks.findIndex((m) => Math.hypot(m.x - x, m.z - z) < r); }

  /** Work out the routes, drop marks that have been reached, and place the beacon. */
  update(dt, P) {
    this.t += dt;
    if (this.marks.length && Math.hypot(this.marks[0].x - P.x, this.marks[0].z - P.z) < REACHED) {
      const n = this.marks.length;
      this.marks.shift(); this.dirty = true;
      this.g.hud.toast('CHECKPOINT REACHED', n > 1 ? `${n - 1} more to go` : 'Route complete');
      this.g.sound.ding();
    }
    const moved = !this.last || Math.hypot(this.last[0] - P.x, this.last[1] - P.z) > 12;
    if (this.dirty || (this.marks.length && moved && this.t > 0.5)) { this.compute(P); this.t = 0; }
    const m = this.marks[0];
    this.beacon.visible = !!m;
    if (m) { this.beacon.position.set(m.x, 0, m.z); this.ring.rotation.y += dt * 0.8; }
    this.updateGuide(dt, P);
  }

  /** Without a mark of their own the player is going to the mission objective (the gold or red star): keep the way there up to date for the minimap. */
  updateGuide(dt, P) {
    const tg = this.marks.length ? null : this.g.missions?.target;
    this.gt += dt;
    if (!tg || Math.hypot(tg[0] - P.x, tg[1] - P.z) < 28) { this.guide = null; this.guideTo = null; return; } // already there, or nowhere to go
    const stale = !this.guide || Math.hypot(this.guideTo[0] - tg[0], this.guideTo[1] - tg[1]) > 12 || Math.hypot(this.guideFrom[0] - P.x, this.guideFrom[1] - P.z) > 12;
    if (!stale || this.gt < 0.5) return;
    this.gt = 0; this.guideTo = [tg[0], tg[1]]; this.guideFrom = [P.x, P.z];
    this.guide = findRoute(this.g.graph, P.x, P.z, tg[0], tg[1]);
  }

  compute(P) {
    this.dirty = false; this.last = [P.x, P.z];
    const graph = this.g.graph; let from = [P.x, P.z];
    this.legs = this.marks.map((m) => { const leg = findRoute(graph, from[0], from[1], m.x, m.z); from = [m.x, m.z]; return leg; });
  }

  /** "640 m" or "1.4 km". */
  static fmt(m) {
    if (store.get('units') === 'imperial') { const ft = m * 3.28084; return ft < 1000 ? `${Math.round(ft / 50) * 50} ft` : `${(m / 1609.34).toFixed(1)} mi`; } // the units setting
    return m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
  }
  /** About how long the drive takes, as "2 min". */
  static eta(m) { const s = m / DRIVE_SPEED; return s < 50 ? '< 1 min' : `${Math.round(s / 60)} min`; }
}
