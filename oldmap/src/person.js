// Builds one person (skin, clothes, hair, eyes) as a single skinned mesh from a "look".
//
// The body and every garment are signed-distance shapes (see sdf.js / anatomy.js / wardrobe.js). Each is meshed with surface nets on its own;
// skin is carved away wherever a garment or hair covers it, and a garment is carved away wherever a thicker garment covers it, so no hidden
// triangles are spent under clothes. The head and the hands are meshed on a finer grid than the body and the pieces overlap a little where
// they meet (they have the same shape, normals and colour, so the overlap cannot be seen).
// Pure numbers, no three.js: this runs inside a web worker.
import { surfaceNets, refine } from './sdf.js';
import { bodyParams, bodyField, boneWeights } from './anatomy.js';
import { dress } from './wardrobe.js';

/** Cell sizes (metres) per level of detail. 0 is for the player's own character. */
export const QUALITY = [
  { body: 0.011, head: 0.0055, hand: 0.0075, eye: 24 },
  { body: 0.02, head: 0.0078, hand: 0.013, eye: 16 },
  { body: 0.032, head: 0.018, hand: 0.028, eye: 10 },
  { body: 0.06, head: 0.045, hand: 0.06, eye: 8 },
];

const SHRINK = 0.003;   // metres: a garment hides what is under it once this deep inside the next layer

function regions(q) {
  const useHead = q.head < q.body * 0.85, useHand = q.hand < q.body * 0.85, list = [];
  list.push({ h: q.body, box: [-0.5, -0.02, -0.32, 0.5, useHead ? 1.56 : 2.05, 0.32], keep: (cx, cy) => (!useHead || cy < 1.535) && (!useHand || !(Math.abs(cx) > 0.24 && cy < 0.915 && cy > 0.72)) });
  if (useHead) list.push({ h: q.head, box: [-0.3, 1.47, -0.32, 0.3, 2.05, 0.32], keep: (cx, cy) => cy >= 1.505 });
  if (useHand) for (const s of [1, -1]) list.push({ h: q.hand, box: [s > 0 ? 0.2 : -0.5, 0.7, -0.32, s > 0 ? 0.5 : -0.2, 0.95, 0.32], keep: (cx, cy) => Math.abs(cx) > 0.22 && cy < 0.93 && cy > 0.7 });
  return list;
}

/** Growing vertex buffers. */
class Out {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.col2 = []; this.surf = []; this.pat = []; this.si = []; this.sw = []; this.clip = []; this.idx = []; this.count = 0; }
  vertex(x, y, z, nx, ny, nz, S, bi, bw, clip = -1) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz);
    this.col.push(S.c[0], S.c[1], S.c[2]); this.col2.push(S.c2[0], S.c2[1], S.c2[2]);
    this.surf.push(S.s[0], S.s[1], S.s[2], S.s[3]); this.pat.push(S.p[0], S.p[1], S.p[2], S.p[3]);
    this.si.push(bi[0], bi[1], bi[2], bi[3]); this.sw.push(bw[0], bw[1], bw[2], bw[3]); this.clip.push(clip);
    return this.count++;
  }
  pack() {
    const f = (a) => new Float32Array(a);
    return {
      position: f(this.pos), normal: f(this.nor), color: f(this.col), color2: f(this.col2), surf: f(this.surf), pat: f(this.pat),
      clip: f(this.clip), skinIndex: new Uint16Array(this.si), skinWeight: f(this.sw), index: this.count > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), count: this.count,
    };
  }
}

const newShade = () => ({ c: [0, 0, 0], c2: [0, 0, 0], s: [0.8, 0, 0, 0], p: [0, 0, 0, 0] });

/** Build a person. Returns typed arrays ready for a THREE.BufferGeometry (transfer them from a worker with their .buffer). */
export function buildPerson(look, level = 1, stats = null) {
  const q = QUALITY[level], P = bodyParams(look), body = bodyField(P), out = new Out();
  const parts = dress(P, look, body, q);
  parts.list.sort((a, b) => a.order - b.order);
  const solids = parts.list.map((p) => p.F);
  const solid = (x, y, z) => { let d = 1e9; for (let i = 0; i < solids.length; i++) { const v = solids[i](x, y, z); if (v < d) d = v; } return d; };
  // ambient occlusion: how much solid is near the point along its normal (creases, armpits, under the chin and the hat brim go dark)
  const AO_H = [0.012, 0.035, 0.08], AO_W = [0.4, 0.35, 0.25];
  const ao = (x, y, z, nx, ny, nz) => {
    let occ = 0;
    for (let i = 0; i < 3; i++) { const h = AO_H[i], d = solid(x + nx * h, y + ny * h, z + nz * h), k = (h - d) / h; occ += AO_W[i] * (k < 0 ? 0 : k > 1 ? 1 : k); }
    return 1 - occ * 0.9;
  };
  const S = newShade(), R = regions(q), tmp = new Float32Array(6), bi = [0, 0, 0, 0], bw = [0, 0, 0, 0];

  parts.list.forEach((part, pi) => {
    const outer = [];
    parts.list.forEach((o, oi) => { if (o.order > part.order && o.hides !== false && oi !== pi) outer.push(o.Fc || o.F); });
    const F = part.Fm || part.F, covered = part.hides === false ? null : outer;
    const f = !covered || !covered.length ? F : (x, y, z) => {
      const d = F(x, y, z);
      if (d > 0.03) return d;
      let o = 1e9; for (let i = 0; i < covered.length; i++) { const v = covered[i](x, y, z); if (v < o) o = v; }
      const c = -(o + SHRINK); return d > c ? d : c;
    };
    for (const reg of R) { const T0 = performance.now(), V0 = out.count;
      const h = Math.max(reg.h, part.cell || 0), pb = part.box, rb = reg.box;
      const x0 = Math.max(pb[0], rb[0]), y0 = Math.max(pb[1], rb[1]), z0 = Math.max(pb[2], rb[2]), x1 = Math.min(pb[3], rb[3]), y1 = Math.min(pb[4], rb[4]), z1 = Math.min(pb[5], rb[5]);
      if (x1 - x0 < h || y1 - y0 < h || z1 - z0 < h) continue;
      const m = surfaceNets(f, x0, y0, z0, Math.ceil((x1 - x0) / h), Math.ceil((y1 - y0) / h), Math.ceil((z1 - z0) / h), h);
      const pos = m.pos, idx = m.idx, map = new Int32Array(pos.length / 3).fill(-1), tris = [];
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const cx = (pos[a] + pos[b] + pos[c]) / 3, cy = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, cz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
        if (!reg.keep(cx, cy, cz) || (part.keep && !part.keep(cx, cy, cz))) continue;
        tris.push(idx[t], idx[t + 1], idx[t + 2]);
      }
      for (const v of tris) if (map[v] < 0) {
        map[v] = -2;
      }
      for (let v = 0; v < map.length; v++) if (map[v] === -2) {
        const px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2];
        refine(f, px, py, pz, 0.0007, tmp);
        let x = tmp[0], y = tmp[1], z = tmp[2];
        const dx = x - px, dy = y - py, dz = z - pz, dl = Math.hypot(dx, dy, dz), lim = h * 0.7;
        if (dl > lim) { const k = lim / dl; x = px + dx * k; y = py + dy * k; z = pz + dz * k; }
        const nx = tmp[3], ny = tmp[4], nz = tmp[5];
        part.shade(x, y, z, nx, ny, nz, ao(x, y, z, nx, ny, nz), S);
        if (part.bone >= 0) { bi[0] = part.bone; bi[1] = bi[2] = bi[3] = 0; bw[0] = 1; bw[1] = bw[2] = bw[3] = 0; } else boneWeights(x, y, z, bi, bw, part.legPull ?? 1, part.arms !== false);
        map[v] = out.vertex(x, y, z, nx, ny, nz, S, bi, bw, part.clip ? part.clip(x, y, z) : -1);
      }
      for (let t = 0; t < tris.length; t += 3) out.idx.push(map[tris[t]], map[tris[t + 1]], map[tris[t + 2]]);
      if (stats) stats.push(`${part.name} h=${h} verts=${out.count - V0} ${(performance.now() - T0).toFixed(0)}ms`);
    }
  });
  for (const mesh of parts.meshes) mesh(out, q, S);
  return out.pack();
}
