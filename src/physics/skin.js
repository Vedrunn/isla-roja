// Where somebody's skin and clothes really are under his bones, so that nobody who lies, falls or gets up is drawn sunk into the road. From each look's own model, once: for each of the 21 bones the
// outermost vertices in 26 directions (fingers count with the hand). From those, for the pose he is in:
//   depths()   how far his skin hangs below each point of the ragdoll: the height that point has to keep above whatever he lies on (ragdoll.js)
//   settle()   nothing of him goes through the ground: his trunk is lifted onto it, his limbs are turned at their joints, his hands laid flat. For the falls that are played rather than worked out, and for getting up
import * as THREE from 'three';
import { surface } from '../fx.js';
import { HIPS, CHEST, NECK, HEAD, SL, EL, HL, SR, ER, HR, TL, KL, AL, OL, TR, KR, AR, OR, N } from './joints.js';

const V3 = THREE.Vector3, DIRS = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) DIRS.push(new V3(x, y, z).normalize());
/** The points of the ragdoll a bone's skin is held up by. */
const HOLD = { Hips: [HIPS, TL, TR], Spine: [HIPS, CHEST], Chest: [CHEST, NECK, SL, SR], Neck: [NECK, HEAD], Head: [HEAD], LeftShoulder: [SL], RightShoulder: [SR], LeftUpperArm: [SL, EL], RightUpperArm: [SR, ER], LeftForearm: [EL, HL], RightForearm: [ER, HR], LeftThigh: [TL, KL], RightThigh: [TR, KR], LeftShin: [KL, AL], RightShin: [KR, AR], LeftFoot: [AL, OL], RightFoot: [AR, OR], LeftToeBase: [OL], RightToeBase: [OR] };
const AT = { [HIPS]: 'Hips', [CHEST]: 'Chest', [NECK]: 'Neck', [SL]: 'LeftUpperArm', [EL]: 'LeftForearm', [HL]: 'LeftHand', [SR]: 'RightUpperArm', [ER]: 'RightForearm', [HR]: 'RightHand', [TL]: 'LeftThigh', [KL]: 'LeftShin', [AL]: 'LeftFoot', [OL]: 'LeftToeBase', [TR]: 'RightThigh', [KR]: 'RightShin', [AR]: 'RightFoot', [OR]: 'RightToeBase' };
const cache = new Map(), a = new V3(), b = new V3(), c = new V3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion(), floor = new Float32Array(21);

/** For each of the 21 bones: { name, pts: [x, y, z ... in the bone's frame], to: the ragdoll's point each is held up by }. */
export function skinOf(human) {
  let S = cache.get(human.look); if (S) return S; const { mesh, list } = human, sk = mesh.skeleton, G = mesh.geometry.attributes, n = G.position.count, step = Math.max(1, Math.floor(n / 9000)), own = sk.bones.map((q) => { while (q && list.indexOf(q) > 20) q = q.parent; const i = list.indexOf(q); return i; });
  const best = Array.from({ length: 21 }, () => DIRS.map(() => ({ d: -9, p: null }))), inv = list.slice(0, 21).map((q) => sk.boneInverses[sk.bones.indexOf(q)]);
  for (let i = 0; i < n; i += step) { let j = 0; for (let k = 1; k < 4; k++) if (G.skinWeight.getComponent(i, k) > G.skinWeight.getComponent(i, j)) j = k; const o = own[G.skinIndex.getComponent(i, j)]; if (!(o >= 0) || G.skinWeight.getComponent(i, j) < 0.5) continue; a.fromBufferAttribute(G.position, i).applyMatrix4(mesh.bindMatrix).applyMatrix4(inv[o]); best[o].forEach((q, k) => { const d = a.dot(DIRS[k]); if (d > q.d) { q.d = d; q.p = a.clone(); } }); }
  // where each point is in the bind pose, to give each vertex to the nearer end of its limb
  const at = (i) => (i === HEAD ? a.set(0, 0.1, 0.015).applyMatrix4(M.copy(inv[list.findIndex((q) => q.name === 'Head')]).invert()) : a.setFromMatrixPosition(M.copy(inv[list.findIndex((q) => q.name === AT[i])]).invert())).clone(), P = Array.from({ length: N }, (_, i) => at(i));
  S = best.map((l, i) => { const seen = [...new Set(l.map((q) => q.p).filter(Boolean))], hold = HOLD[list[i].name] || [], back = M.copy(inv[i]).invert().clone(); return { name: list[i].name, hand: /Hand$/.test(list[i].name), pts: seen, to: seen.map((p) => { b.copy(p).applyMatrix4(back); let m = 9, w = -1; for (const h of hold) { const d = b.distanceTo(P[h]); if (d < m) { m = d; w = h; } } return w; }) }; });
  cache.set(human.look, S); return S;
}
/** How far below each of the ragdoll's points `P` his skin hangs (m), into `out`. The skeleton's world matrices must be up to date. */
export function depths(human, P, out) {
  out.fill(0); const S = skinOf(human), { list } = human; for (let i = 0; i < 21; i++) { const s = S[i], m = list[i].matrixWorld.elements; for (let k = 0; k < s.pts.length; k++) { const to = s.to[k]; if (to < 0) continue; const p = s.pts[k], d = P[to * 3 + 1] - (m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13]); if (d > out[to]) out[to] = d; } } return out;
}
/** The part of him that hangs on bone i (`set`: the bones it is made of) is turned about its joint, by `most` radians at the furthest, until the lowest of its skin is on the ground and no longer in it. */
function raise(human, set, most) {
  const { list } = human, S = skinOf(human), bone = list[set[0]]; for (let it = 0; it < 3; it++) {
    a.setFromMatrixPosition(bone.matrixWorld); let deep = 0.003, y = 0, found = false; for (const i of set) { const m = list[i].matrixWorld.elements; for (const p of S[i].pts) { const h = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13]; if (floor[i] - h > deep) { deep = floor[i] - h; y = floor[i]; found = true; b.set(m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], h, m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14]); } } }
    if (!found) return; b.sub(a); const l = b.length(); if (l < 0.02) return; const now = Math.asin(Math.max(-1, Math.min(1, b.y / l))), to = Math.asin(Math.max(-1, Math.min(1, (y + 0.002 - a.y) / l))), t = Math.min(most, to - now); if (!(t > 0)) return; most -= t;
    c.set(-b.z, 0, b.x); if (c.lengthSq() < 1e-6) c.set(1, 0, 0); Q.setFromAxisAngle(c.normalize(), t); bone.parent.getWorldQuaternion(Q2); bone.quaternion.premultiply(Q.premultiply(Q3.copy(Q2).invert()).multiply(Q2)); bone.updateMatrixWorld(true);
  }
}
const TRUNK = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder'], LIMBS = ['Left', 'Right'].flatMap((s) => [[`${s}Thigh`, `${s}Shin`, `${s}Foot`, `${s}ToeBase`], [`${s}Shin`, `${s}Foot`, `${s}ToeBase`], [`${s}UpperArm`, `${s}Forearm`], [`${s}Forearm`], [`${s}Hand`]]), MOST = [0.9, 0.5, 0.9, 0.7, 1.3];
let sets = null;
/** After he has been posed for this frame: nothing of him in the ground. His trunk lies on it, arms and legs that would go through it are turned at the hip and the shoulder, hands lie flat. `keep`: his, from frame to frame. */
export function settle(human, dt, keep) {
  const { group, list } = human; if (keep.y !== undefined && group.position.y === keep.y) return; group.updateMatrixWorld(true); const S = skinOf(human); sets ??= { trunk: TRUNK.map((n) => list.findIndex((q) => q.name === n)), limbs: LIMBS.map((l) => l.map((n) => list.findIndex((q) => q.name === n))) };
  const pen = (set) => { let d = 0; for (const i of set) { const m = list[i].matrixWorld.elements; for (const p of S[i].pts) d = Math.max(d, floor[i] - (m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13])); } return d; };
  for (let i = 0; i < 21; i++) { const m = list[i].matrixWorld.elements; floor[i] = surface.y(m[12], m[14]) + (S[i].hand ? 0.012 : 0); }   // (his fingers are curled a little more than in the model)
  const need = pen(sets.trunk); keep.up = Math.max(need, (keep.up ?? 0) - 0.8 * dt); if (keep.up > 0) { group.position.y += keep.up; group.updateMatrixWorld(true); }
  sets.limbs.forEach((l, k) => { if (l[0] > 0) raise(human, l, MOST[k % 5]); }); const left = pen(ALL); if (left > 0.004) { group.position.y += left; group.updateMatrixWorld(true); }   // (what no joint can take: a foot he stands on, an elbow)
  keep.y = group.position.y;
}
const ALL = Array.from({ length: 21 }, (_, i) => i);
