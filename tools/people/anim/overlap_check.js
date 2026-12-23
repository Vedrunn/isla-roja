// Calvin's body against itself: does any part of him go into another part, in any frame of any clip (or any pose you hand it)?
// A dev tool, run in the browser on the game's own page (it uses the game's mesh, skeleton and clip player):
//   const C = await (await import('/tools/people/anim/overlap_check.js')).checker();
//   C.clip('guard')           -> { worst, at, pair, frames: [...] }      one clip, every frame
//   await C.all(onProgress)   -> [{ name, worst, at, pair }]              every clip
//   C.pose(frame)             -> { depth, pair, n }                      one pose (a clips.js frame)
// A frame shows it when 6 or more vertices are over 1 cm in, or 3 over 2.5 cm: fewer is the skin of a joint folding on itself (the armpit, the
// groin), which every skinned body does. frames: [t, depth, pair, n] per sampled frame.
// How: the mesh is skinned on the CPU; every vertex belongs to the body part its strongest bone moves (torso, head, each upper arm, forearm,
// hand, thigh, shin, foot). A vertex of one part that lies more than TOL behind the surface of another part (its nearest vertex there, along
// that vertex's normal) is inside it. Neighbours that meet at a joint (upper arm and forearm, the shoulder's root against the chest, the top
// of the thigh against the hips and the other thigh) are not tested against each other where they meet.
import * as THREE from 'three';
import { createHuman } from '/src/humans.js';
import { clip, clipNames, poseBones, newFrame } from '/src/clips.js';

export const TOL = 0.004, NEAR = 0.05;

// the body part of each of the 137 bones (CALVIN_RIG order)
const PART = (() => {
  const p = new Array(137).fill('head');
  const set = (part, ...ids) => { for (const i of ids) p[i] = part; };
  set('torso', 0, 1, 2, 3, 5, 9, 21, 24, 27, 28, 29, 30, 31, 32, 54, 76, 77);
  set('upperL', 6, 33); set('foreL', 7, 34); set('handL', 8); for (let i = 35; i <= 53; i++) p[i] = 'handL';
  set('upperR', 10, 55); set('foreR', 11, 56); set('handR', 12); for (let i = 57; i <= 75; i++) p[i] = 'handR';
  set('thighL', 13, 22); set('shinL', 14, 23); set('footL', 15, 16);
  set('thighR', 17, 25); set('shinR', 18, 26); set('footR', 19, 20);
  return p;
})();
const PARTS = ['torso', 'head', 'upperL', 'foreL', 'handL', 'upperR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
// parts a part is never tested against (its own neighbours along the limb)
const SKIP = {
  torso: ['head'], head: ['torso'],
  upperL: ['foreL'], foreL: ['upperL', 'handL'], handL: ['foreL'],
  upperR: ['foreR'], foreR: ['upperR', 'handR'], handR: ['foreR'],
  thighL: ['shinL'], shinL: ['thighL', 'footL'], footL: ['shinL'],
  thighR: ['shinR'], shinR: ['thighR', 'footR'], footR: ['shinR'],
};
const ARM = { upperL: 6, foreL: 6, handL: 6, upperR: 10, foreR: 10, handR: 10 }, LEG = { thighL: 13, shinL: 13, footL: 13, thighR: 17, shinR: 17, footR: 17 };
const SH_GAP = 0.13, HIP_GAP = 0.2;    // (how far from the shoulder / the hip joint a limb's own vertices start to count against the trunk and the other leg)

export async function checker(level = 1, lib = null) {
  const CL = lib || { clip, clipNames, poseBones, newFrame };   // (lib: another copy of clips.js, to check a rebuild without reloading the page: import('/src/clips.js?v=2'), then loadClips())
  const h = createHuman('calvin', level), mesh = h.mesh, geo = mesh.geometry;
  while (geo.userData.ready === false) await new Promise((ok) => setTimeout(ok, 100));   // (the stand-in is drawn until his real model has loaded)
  const N = geo.attributes.position.count;
  const skin = geo.attributes.skinIndex, wt = geo.attributes.skinWeight, idx = geo.index.array;
  const part = new Uint8Array(N), rootD = new Float32Array(N);
  const rest = new THREE.Vector3(), jw = new THREE.Vector3();
  mesh.updateMatrixWorld(true);
  const jointRest = (b) => h.list[b].getWorldPosition(new THREE.Vector3());
  const shL = jointRest(6), shR = jointRest(10), hipL = jointRest(13), hipR = jointRest(17);
  for (let i = 0; i < N; i++) {
    let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = wt.getComponent(i, k); if (w > bw) { bw = w; best = skin.getComponent(i, k); } }
    const name = PART[best]; part[i] = PARTS.indexOf(name);
    rest.fromBufferAttribute(geo.attributes.position, i);
    const j = ARM[name] === 6 ? shL : ARM[name] === 10 ? shR : LEG[name] === 13 ? hipL : LEG[name] === 17 ? hipR : null;
    rootD[i] = j ? rest.distanceTo(j) : 9;
  }
  // the seams between parts (a vertex sharing a triangle with another part's): the skin of either part is open there, so its side says nothing
  const edge = new Uint8Array(N);
  for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (part[a] !== part[b] || part[b] !== part[c]) edge[a] = edge[b] = edge[c] = 1; }
  const P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), v = new THREE.Vector3();
  const CELL = NEAR, grid = new Map();
  const key = (x, y, z) => ((Math.floor(x / CELL) + 512) * 1024 + (Math.floor(y / CELL) + 512)) * 1024 + (Math.floor(z / CELL) + 512);

  /** Skin the mesh in its current pose into P (positions) and Nn (normals from the triangles). */
  function skinNow() {
    mesh.updateMatrixWorld(true); mesh.skeleton.update();
    for (let i = 0; i < N; i++) { mesh.getVertexPosition(i, v); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
    Nn.fill(0);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      for (const q of [a, b, c]) { Nn[q] += nx; Nn[q + 1] += ny; Nn[q + 2] += nz; }
    }
    for (let i = 0; i < N * 3; i += 3) { const l = Math.hypot(Nn[i], Nn[i + 1], Nn[i + 2]) || 1; Nn[i] /= l; Nn[i + 1] /= l; Nn[i + 2] /= l; }
    grid.clear();
    for (let i = 0; i < N; i++) { const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(i); }
  }
  const skipOf = PARTS.map((a) => new Set((SKIP[a] || []).map((b) => PARTS.indexOf(b))));
  const isArm = (p) => p >= 2 && p <= 7, isLeg = (p) => p >= 8, T = 0;
  /** May vertex i (of part a) be tested against part b? */
  function testable(i, a, b) {
    if (a === b || skipOf[a].has(b)) return false;
    if (isArm(a) && b === T && rootD[i] < SH_GAP) return false;                           // the root of the arm against the shoulder and chest
    if (isLeg(a) && (b === T || isLeg(b)) && rootD[i] < HIP_GAP) return false;            // the top of the thigh against the hips and the other thigh
    if (a === T && isArm(b)) return false;                                                // (tested the other way round: limb into trunk)
    if (a === T && isLeg(b)) return false;
    return true;
  }
  /** The deepest vertex inside another part, in the current pose. */
  let bad = null;
  /** The deepest vertex inside another part, in the current pose (list: an array to fill with every such vertex: index, its part, the other part, depth). */
  function measure(list = null) {
    bad = list; skinNow();
    let depth = 0, pair = null, n = 0, where = null;
    for (let i = 0; i < N; i++) {
      const a = part[i], x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL);
      let bj = -1, bd = NEAR * NEAR;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const c = grid.get(((cx + dx + 512) * 1024 + (cy + dy + 512)) * 1024 + (cz + dz + 512)); if (!c) continue;
        for (const j of c) {
          const b = part[j]; if (!testable(i, a, b)) continue;
          const ex = x - P[j * 3], ey = y - P[j * 3 + 1], ez = z - P[j * 3 + 2], d2 = ex * ex + ey * ey + ez * ez;
          if (d2 < bd) { bd = d2; bj = j; }
        }
      }
      if (bj < 0 || edge[bj]) continue;
      const s = (x - P[bj * 3]) * Nn[bj * 3] + (y - P[bj * 3 + 1]) * Nn[bj * 3 + 1] + (z - P[bj * 3 + 2]) * Nn[bj * 3 + 2];
      if (s < -TOL) { n++; if (bad) bad.push(i, a, part[bj], -s); if (-s > depth) { depth = -s; pair = PARTS[a] + '>' + PARTS[part[bj]]; where = [x, y, z].map((q) => +q.toFixed(3)); } }
    }
    return { depth: +depth.toFixed(4), pair, n, where };
  }
  const fr = CL.newFrame();
  /** Pose him by a clips.js frame (hips over the origin). */
  function setPose(f) {
    CL.poseBones(h.list, f); h.frame = f;
    if (h.follow) { h.follow.frame = f; for (let k = 0; k < 4; k++) h.follow.tick(1, { L: [0, 0], R: [0, 0] }); h.follow.apply(); }   // (a few ticks: the followers that ease settle, whatever was posed before)
  }
  return {
    human: h, measure, setPose, PARTS, part, P, Nn, rootD,
    pose(f) { setPose(f); return measure(); },
    /** Every frame of a clip (step: every nth). */
    clip(name, step = 1) {
      const c = CL.clip(name); if (!c) return null;
      const out = { name, worst: 0, at: -1, pair: null, frames: [] };
      for (let k = 0; k < c.n; k += step) {
        const t = (k / (c.n - 1)) * c.dur; c.sample(t, fr); setPose(fr);
        const r = measure(); out.frames.push([+t.toFixed(3), r.depth, r.pair, r.n]);
        if (r.depth > out.worst) { out.worst = r.depth; out.at = +t.toFixed(3); out.pair = r.pair; out.where = r.where; }
      }
      return out;
    },
    async all(onProgress, step = 1, names = CL.clipNames()) {
      const res = [], seen = new Set();
      for (const name of names) {
        const c = CL.clip(name); if (!c || seen.has(c)) continue; seen.add(c);
        const r = this.clip(c.name, step); res.push({ name: c.name, worst: r.worst, at: r.at, pair: r.pair, where: r.where, bad: r.frames.filter((f) => f[1] > 0).length, n: r.frames.length });
        onProgress?.(res.length); await new Promise((ok) => setTimeout(ok, 0));
      }
      return res.sort((a, b) => b.worst - a.worst);
    },
  };
}
