// Where people walk: every stretch of pavement (nmroads.js walks), joined to the next one along the street, round the corner, and over the road at the crossings (roadnet.js).
//   way    one stretch: { i, b (its block, as the officers' beats use it), x, z (its middle), dx, dz (the way it runs), half (metres from the middle to each end), links }
//   link   a way off it, or on: { at (metres along it from the middle), to (way), back (metres along that one), cross (the crossing it goes over, or null), side (-1, 1: from which kerb) }
import { dist } from '../util.js';
import { lineOfSight } from '../world.js';

const CELL = 24, JOIN = 6.5;      // two stretches whose ends are nearer than this are one pavement (m)
const key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

export class PedNet {
  constructor(blocks, net, grid) {
    this.net = net; this.cells = new Map();
    this.ways = blocks.filter((b) => b.kind === 'walk').map((b, i) => (b.way = { i, b, x: b.cx, z: b.cz, dx: b.c, dz: -b.s, half: Math.max(0.5, b.hw - 1.3), links: [], n: 0 }));
    for (const w of this.ways) for (let s = -w.half; ; s = Math.min(w.half, s + CELL / 2)) { const k = key(w.x + w.dx * s, w.z + w.dz * s); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = [])); if (!c.includes(w)) c.push(w); if (s >= w.half) break; }
    // end to end, and round the corners: not over a carriageway, not through a house
    for (const w of this.ways) for (const e of [-1, 1]) {
      const x = w.x + w.dx * w.half * e, z = w.z + w.dz * w.half * e;
      for (const o of this.around(x, z, JOIN)) {
        if (o === w) continue; const s = this.along(o, x, z), px = o.x + o.dx * s, pz = o.z + o.dz * s, d = dist(px, pz, x, z);
        if (d > JOIN || w.links.some((l) => l.to === o && Math.abs(l.at - w.half * e) < 2)) continue;
        const mx = (x + px) / 2, mz = (z + pz) / 2; if (d > 2.5 && (net.onRoad(mx, mz, -0.6) || !lineOfSight(grid, x, z, px, pz))) continue;
        this.join(w, w.half * e, o, s);
      }
    }
    // over the road
    this.crossings = 0;
    for (const c of net.crossings) {
      const A = this.near(c.a[0], c.a[1], 4.5), B = this.near(c.b[0], c.b[1], 4.5); if (!A || !B || A.way === B.way) continue; this.crossings++;
      A.way.links.push({ at: A.s, to: B.way, back: B.s, cross: c, side: -1 }); B.way.links.push({ at: B.s, to: A.way, back: A.s, cross: c, side: 1 });
    }
    for (const w of this.ways) w.links.sort((a, b) => a.at - b.at);
  }
  join(w, at, o, s) { w.links.push({ at, to: o, back: s, cross: null, side: 0 }); if (!o.links.some((l) => l.to === w && Math.abs(l.at - s) < 2)) o.links.push({ at: s, to: w, back: at, cross: null, side: 0 }); }
  along(w, x, z) { const s = (x - w.x) * w.dx + (z - w.z) * w.dz; return Math.max(-w.half, Math.min(w.half, s)); }
  around(x, z, r) { const out = new Set(); for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) for (const w of this.cells.get(a * 65536 + b) || []) out.add(w); return out; }
  /** The stretch nearest (x, z): { way, s }, or null. */
  near(x, z, r) { let best = null, bd = r; for (const w of this.around(x, z, r)) { const s = this.along(w, x, z), d = dist(w.x + w.dx * s, w.z + w.dz * s, x, z); if (d < bd) { bd = d; best = { way: w, s }; } } return best; }

  /**
   * A walk from (way, s) to somewhere `far` metres off or so: the links to take, in order. `law` (0..1): how much of a way round he will go to cross at a zebra.
   * The search goes out over the pavements by the distance walked, and stops at the first stretch that is far enough and lies his way.
   */
  walk(way, s, far, law, rnd = Math.random) {
    const seen = new Map([[way, { d: 0, s, from: null, link: null }]]), q = [way], a = rnd() * Math.PI * 2, gx = Math.sin(a), gz = Math.cos(a); let end = null, ev = -Infinity;
    for (let n = 0; q.length && n < 90; n++) {
      let m = 0; for (let i = 1; i < q.length; i++) if (seen.get(q[i]).d < seen.get(q[m]).d) m = i; const w = q.splice(m, 1)[0], me = seen.get(w);
      const v = Math.min(me.d, far) + ((w.x - way.x) * gx + (w.z - way.z) * gz) * 0.7 - w.n * 6; if (w !== way && v > ev) { ev = v; end = w; } if (me.d > far) continue;
      for (const l of w.links) {
        const d = me.d + Math.abs(l.at - me.s) + (l.cross ? l.cross.len + (l.cross.zebra ? 8 : 14 + 60 * law) : 2), o = seen.get(l.to); if (o && o.d <= d) continue;
        if (!o) q.push(l.to); seen.set(l.to, { d, s: l.back, from: w, link: l });
      }
    }
    const out = []; for (let w = end, g = 0; w && w !== way && g < 90; w = seen.get(w).from, g++) out.push(seen.get(w).link); return out.reverse();
  }
  /** The link off this stretch that takes him furthest from (fx, fz) (a fright): over the road only if there is nothing else. `s`: where he is on it. */
  away(way, s, fx, fz) {
    let best = null, bv = -Infinity;
    for (const l of way.links) { const o = l.to, x = o.x + o.dx * l.back, z = o.z + o.dz * l.back, far = dist(o.x, o.z, fx, fz), here = dist(x, z, fx, fz), mx = way.x + way.dx * (s + l.at) / 2, mz = way.z + way.dz * (s + l.at) / 2; const v = far + here * 0.6 - (l.cross ? 25 : 0) - Math.abs(l.at - s) * 0.15 - Math.max(0, 12 - dist(mx, mz, fx, fz)) * 3; if (v > bv) { bv = v; best = l; } }
    return best;
  }
}
