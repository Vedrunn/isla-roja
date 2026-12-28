// The Vehicle Component Detachment System. A car's panels are found once per model in its own mesh, by where they are: the triangles that cross a panel's edges are cut along them, so that a
// bonnet that comes away leaves a clean hole (with an engine in it). While it is fixed a panel is drawn with the body. A blow that crushes the metal it hangs on past what its latch,
// hinges or brackets stand (stages.js) frees it: first it hangs by what is left, swinging and dragging, then it goes, with the speed that spot of the car had, as a rigid body (bodies.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surface } from '../fx.js';
import { world } from './bodies.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// Where the panels are, in the car's frame (m): x0,x1, y0,y1, z0,z1. `kit`: only these finishes (carfuse.js: 0,1 paint, 2 trim, 3 chrome, 4 glass; 10 a picture: the number plate, which goes with its bumper). kg: what it weighs.
// `hang`: what it swings on once its latch has gone: where the hinge is, about which axis, how far, which way gravity pulls it (0: it swings freely, like a door).
const FIFTIES = {
  hood: { box: [-0.578, 0.578, 0.845, 1.4, 1.02, 2.47], kg: 24, hang: { at: [0, 1.02, 1.02], axis: 'x', to: -1.25, pull: 9, lift: 0.05 } },
  trunk: { box: [-0.62, 0.62, 0.84, 1.3, -2.45, -1.58], kg: 18, hang: { at: [0, 1.03, -1.58], axis: 'x', to: 1.15, pull: 9, lift: 0 } },
  bumperF: { box: [-1.1, 1.1, 0.28, 0.69, 2.1, 2.95], kit: [3, 10], kg: 22, hang: { at: [0.62, 0.52, 2.4], axis: 'z', to: 0.27, pull: 9 } },
  grille: { box: [-0.8, 0.8, 0.69, 0.93, 2.2, 2.95], kit: [3], kg: 6 },
  bumperR: { box: [-1.1, 1.1, 0.34, 0.76, -2.95, -2.12], kit: [3, 10], kg: 20, hang: { at: [0.62, 0.55, -2.4], axis: 'z', to: 0.3, pull: 9 } },
  mirrorL: { box: [0.86, 1.2, 1.0, 1.3, 0.48, 0.8], kg: 0.8 }, mirrorR: { box: [-1.2, -0.86, 1.0, 1.3, 0.48, 0.8], kg: 0.8 },
  exhaust: { box: [-0.9, 0.9, 0.1, 0.34, -2.75, -1.75], kg: 7, hang: { at: [0, 0.3, -1.75], axis: 'x', to: 0.12, pull: -9 } },
  doorR: { box: [-1.2, -0.5, 0.36, 1.5, -0.455, 0.88], kg: 30, hang: { at: [-0.98, 0.7, 0.88], axis: 'y', to: 1.15, pull: 0 } },
};
const FOUR = { doorR: { ...FIFTIES.doorR, box: [-1.2, -0.5, 0.38, 1.45, 0.0, 0.9] }, doorRR: { box: [-1.2, -0.5, 0.38, 1.45, -0.88, 0.0], kg: 26, hang: { at: [-0.98, 0.7, 0.0], axis: 'y', to: 1.1, pull: 0 } }, trunk: { ...FIFTIES.trunk, box: [-0.62, 0.62, 0.84, 1.3, -2.33, -1.58] } };
const panel = (base, o) => { const r = { ...base }; for (const [k, v] of Object.entries(o)) r[k] = { ...(base[k] || {}), ...v }; return r; };
export const PARTS = {
  coupe: FIFTIES, cabrio: FIFTIES, taxi: FIFTIES, sedan: { ...FIFTIES, ...FOUR }, police: { ...FIFTIES, ...FOUR },
  muscle: panel(FIFTIES, {
    hood: { box: [-0.62, 0.62, 0.77, 1.25, 0.9, 2.33], hang: { at: [0, 0.98, 0.9], axis: 'x', to: -1.25, pull: 9, lift: 0.05 } }, trunk: { box: [-0.62, 0.62, 0.86, 1.2, -2.22, -1.6], hang: { at: [0, 1.0, -1.6], axis: 'x', to: 1.15, pull: 9, lift: 0 } },
    bumperF: { box: [-1.1, 1.1, 0.34, 0.57, 2.15, 2.75] }, bumperR: { box: [-1.1, 1.1, 0.34, 0.57, -2.75, -2.15] }, grille: { box: [-0.8, 0.8, 0.57, 0.78, 2.1, 2.75], kit: [2, 3] }, doorR: { box: [-1.2, -0.5, 0.33, 1.3, -0.49, 0.67], hang: { at: [-0.96, 0.7, 0.67], axis: 'y', to: 1.1, pull: 0 } },
    mirrorL: { box: [0.8, 1.2, 0.9, 1.15, 0.45, 0.8] }, mirrorR: { box: [-1.2, -0.8, 0.9, 1.15, 0.45, 0.8] }, exhaust: { box: [-0.9, 0.9, 0.1, 0.33, -2.6, -1.8] } }),
  volga: panel({ ...FIFTIES, ...FOUR }, {
    hood: { box: [-0.6, 0.6, 0.9, 1.4, 1.0, 2.15], hang: { at: [0, 1.1, 1.0], axis: 'x', to: -1.2, pull: 9, lift: 0.05 } }, trunk: { box: [-0.6, 0.6, 0.84, 1.4, -2.25, -1.45], hang: { at: [0, 1.05, -1.45], axis: 'x', to: 1.1, pull: 9, lift: 0 } },
    bumperF: { box: [-1, 1, 0.34, 0.57, 1.9, 2.6], kit: null }, bumperR: { box: [-1, 1, 0.42, 0.72, -2.6, -2.1], kit: null }, grille: { box: [-0.6, 0.6, 0.6, 0.88, 2.0, 2.6], kit: null }, doorR: { box: [-1.1, -0.55, 0.45, 1.58, -0.12, 0.8], hang: { at: [-0.88, 0.8, 0.8], axis: 'y', to: 1.1, pull: 0 } }, doorRR: { box: [-1.1, -0.55, 0.45, 1.58, -0.95, -0.12], hang: { at: [-0.88, 0.8, -0.12], axis: 'y', to: 1.1, pull: 0 } } }),
  chevy: panel({ ...FIFTIES, ...FOUR }, {
    hood: { box: [-0.6, 0.6, 0.9, 1.4, 0.9, 2.2], hang: { at: [0, 1.1, 0.9], axis: 'x', to: -1.2, pull: 9, lift: 0.05 } }, trunk: { box: [-0.52, 0.52, 0.86, 1.4, -2.26, -1.64], hang: { at: [0, 1.06, -1.64], axis: 'x', to: 1.1, pull: 9, lift: 0 } },
    bumperF: { box: [-1.05, 1.05, 0.36, 0.63, 2.02, 2.75] }, bumperR: { box: [-1.05, 1.05, 0.38, 0.63, -2.7, -1.96] }, grille: { box: [-0.7, 0.7, 0.63, 0.88, 1.95, 2.75] }, doorR: { box: [-1.1, -0.55, 0.33, 1.58, -0.125, 0.93], hang: { at: [-0.93, 0.8, 0.93], axis: 'y', to: 1.1, pull: 0 } }, doorRR: { box: [-1.1, -0.55, 0.33, 1.58, -1.0, -0.125], hang: { at: [-0.93, 0.8, -0.125], axis: 'y', to: 1.1, pull: 0 } } }),
};
const M715 = { bumperF: { names: /^(bumper|bumper_end|shackle|guard_)/, kg: 45 }, mirrorL: { names: /^mirror/, side: 1, kg: 2 }, mirrorR: { names: /^mirror/, side: -1, kg: 2 }, trunk: { names: /^(bed_tail|slat_tail|tail_post)/, kg: 30 }, exhaust: { names: /^(muffler|exhaust)/, kg: 12 } };
PARTS.jeep = PARTS.truck = PARTS.armytruck = M715;

/** The finish of a mesh that has no number per vertex: from its material. */
const kitOf = (m) => (Array.isArray(m) ? 2 : m.map && !m.isMeshPhysicalMaterial ? 10 : m.transparent && m.opacity < 0.9 ? 4 : m.metalness > 0.8 && !m.map ? 3 : m.isMeshPhysicalMaterial ? 0 : 2);
const AXES = [0, 0, 1, 1, 2, 2], cutOf = new WeakMap(), P3 = new THREE.Vector3();

/**
 * `geo` with its panels told apart: the same geometry, its triangles cut along the edges of the panels in `defs`, and userData.part: which panel each triangle is in (an index into userData.names, 0: none).
 * `m`: where the piece stands on the car. Worked out once for each shape and shared by all the cars that have it.
 */
export function partition(geo, defs, m, material, key) {
  let by = cutOf.get(geo); if (!by) cutOf.set(geo, (by = new Map())); if (by.has(key)) return by.get(key);
  const names = ['', ...Object.keys(defs)], list = Object.values(defs), I = geo.index?.array || Uint32Array.from({ length: geo.attributes.position.count }, (_, i) => i), P = geo.attributes.position, kit = geo.attributes.kit?.array, one = kitOf(material), ox = m.elements[12], oy = m.elements[13], oz = m.elements[14], off = [ox, oy, oz];
  const attrs = Object.entries(geo.attributes), size = attrs.reduce((s, [, a]) => s + a.itemSize, 0), at = {}; { let k = 0; for (const [n, a] of attrs) { at[n] = k; k += a.itemSize; } }
  const pull = (i) => { const v = new Array(size); let k = 0; for (const [, a] of attrs) for (let c = 0; c < a.itemSize; c++) v[k++] = a.getComponent(i, c); return v; }, Q = P.array instanceof Float32Array && !P.isInterleavedBufferAttribute ? P.array : Float32Array.from({ length: P.count * 3 }, (_, i) => P.getComponent((i / 3) | 0, i % 3));
  const extra = [], index = [], part = [], n0 = P.count, lo = [0, 0, 0], hi = [0, 0, 0], emit = (poly, id) => { const b = n0 + extra.length; extra.push(...poly); for (let i = 1; i < poly.length - 1; i++) { index.push(b, b + i, b + i + 1); part.push(id); } };
  const pos = at.position, clip = (poly, axis, value, above) => { const inn = [], out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = (a[pos + axis] - value) * above, db = (b[pos + axis] - value) * above; (da >= 0 ? inn : out).push(a); if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db), v = a.map((x, k) => x + (b[k] - x) * t); inn.push(v); out.push(v); } } return [inn, out]; };
  const same = (a, b) => a.length === b.length;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2], k = kit ? kit[a] : one;
    for (let x = 0; x < 3; x++) { const u = Q[a * 3 + x], v = Q[b * 3 + x], w = Q[c * 3 + x]; lo[x] = (u < v ? (u < w ? u : w) : v < w ? v : w) + off[x]; hi[x] = (u > v ? (u > w ? u : w) : v > w ? v : w) + off[x]; }
    let whole = 0, cuts = null;
    for (let d = 0; d < list.length; d++) { const { box: B, kit: only } = list[d]; if (!B || (only && !only.includes(k)) || k === 4) continue; if (hi[0] <= B[0] || lo[0] >= B[1] || hi[1] <= B[2] || lo[1] >= B[3] || hi[2] <= B[4] || lo[2] >= B[5]) continue;
      if (only) { const x = (lo[0] + hi[0]) / 2, y = (lo[1] + hi[1]) / 2, z = (lo[2] + hi[2]) / 2; if (x > B[0] && x < B[1] && y > B[2] && y < B[3] && z > B[4] && z < B[5]) { whole = d + 1; break; } continue; }      // (chrome: whole pieces, not sheets)
      if (lo[0] >= B[0] && hi[0] <= B[1] && lo[1] >= B[2] && hi[1] <= B[3] && lo[2] >= B[4] && hi[2] <= B[5]) { whole = d + 1; break; } (cuts ??= []).push(d); }
    if (whole || !cuts) { index.push(a, b, c); part.push(whole); continue; }
    let rest = [[pull(a), pull(b), pull(c)]];
    for (const d of cuts) { const next = []; for (let poly of rest) { for (let q = 0; q < 6 && poly.length >= 3; q++) { const [inn, out] = clip(poly, AXES[q], list[d].box[q] - off[AXES[q]], q & 1 ? -1 : 1); if (out.length >= 3 && !same(out, []) ) next.push(out); poly = inn; } if (poly.length >= 3) emit(poly, d + 1); } rest = next; }
    for (const poly of rest) emit(poly, 0);
  }
  const total = n0 + extra.length, out = new THREE.BufferGeometry();
  for (const [n, a] of attrs) { const A = new Float32Array(total * a.itemSize); if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) A.set(a.array); else for (let i = 0; i < n0; i++) for (let c = 0; c < a.itemSize; c++) A[i * a.itemSize + c] = a.getComponent(i, c); extra.forEach((v, i) => { for (let c = 0; c < a.itemSize; c++) A[(n0 + i) * a.itemSize + c] = v[at[n] + c]; }); out.setAttribute(n, new THREE.BufferAttribute(A, a.itemSize)); }
  out.setIndex(new THREE.BufferAttribute(total > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1)); out.boundingSphere = (geo.boundingSphere || (geo.computeBoundingSphere(), geo.boundingSphere)).clone();
  out.userData.part = Uint8Array.from(part); out.userData.names = names; out.userData.cut = extra.length; by.set(key, out); return out;
}

/** The triangles (I) of panel `id` (`part`: which panel each is in; null: all of them) of a (bent) piece as a shape of its own, about `mid`; what each of its vertices was (userData.from) is kept, to bend it on with the car. */
export function lift(geo, I, part, id, m, mid) {
  const map = new Map(), order = [], index = []; for (let t = 0; t < I.length / 3; t++) if (!part || part[t] === id) for (let k = 0; k < 3; k++) { const v = I[t * 3 + k]; let n = map.get(v); if (n === undefined) { map.set(v, (n = order.length)); order.push(v); } index.push(n); }
  if (!index.length) return null; const out = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(geo.attributes)) { if (n === 'hurt') continue; const A = new Float32Array(order.length * a.itemSize);   // (one number for the whole mesh: cardamage.js dress())
    for (let i = 0; i < order.length; i++) for (let c = 0; c < a.itemSize; c++) A[i * a.itemSize + c] = a.array[order[i] * a.itemSize + c]; out.setAttribute(n, new THREE.BufferAttribute(A, a.itemSize)); }
  out.setIndex(index); out.userData.from = order; out.translate(m.elements[12] - mid[0], m.elements[13] - mid[1], m.elements[14] - mid[2]); return out;
}

// ---------------------------------------------------------------- what is under the bonnet and in the boot
const bays = new Map();
const tint = (g, hex, kit) => { const n = g.attributes.position.count, c = new THREE.Color(hex), C = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(C, i * 3); g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const m = g.attributes.position.count, D = new Float32Array(m * 3); for (let i = 0; i < m; i++) c.toArray(D, i * 3); g.setAttribute('color', new THREE.BufferAttribute(D, 3)); g.setAttribute('kit', new THREE.BufferAttribute(new Float32Array(m).fill(kit), 1)); return g; };
/** An open tray with its inside showing: x, y, z of its middle and its size. */
const tray = (w, h, d, x, y, z, hex) => { const g = new THREE.BoxGeometry(w, h, d); const I = g.index.array, keep = []; for (let i = 0; i < I.length; i += 3) { const f = (i / 6) | 0; if (f === 2) continue; keep.push(I[i], I[i + 2], I[i + 1]); } g.setIndex(keep); const N = g.attributes.normal.array; for (let i = 0; i < N.length; i++) N[i] = -N[i]; g.translate(x, y, z); return tint(g, hex, 2); };
export function bay(model, defs, spec) {
  if (!defs.hood) model += '|boot'; if (bays.has(model)) return bays.get(model); const H = defs.hood?.box, T = defs.trunk?.box, box = (w, h, d, x, y, z, hex, kit = 2) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, kit), tube = (r, l, x, y, z, hex, kit = 2, ax = 'y') => { const g = new THREE.CylinderGeometry(r, r, l, 12); if (ax === 'x') g.rotateZ(Math.PI / 2); if (ax === 'z') g.rotateX(Math.PI / 2); return tint(g.translate(x, y, z), hex, kit); }, L = [];
  if (H) { const y = H[2] - 0.03, zc = (H[4] + H[5]) / 2, d = H[5] - H[4], w = H[1] - H[0], e = H[4] + d * 0.42;
    L.push(tray(w, 0.36, d * 0.7, 0, y - 0.2, H[4] + d * 0.35, '#15130f'), box(0.42, 0.28, 0.66, 0, y - 0.3, e, '#3a2a20'), box(0.13, 0.09, 0.58, 0.2, y - 0.14, e, '#7a1f16'), box(0.13, 0.09, 0.58, -0.2, y - 0.14, e, '#7a1f16'), tube(0.17, 0.09, 0, y - 0.09, e + 0.04, '#1c1c1c'), tube(0.06, 0.05, 0, y - 0.03, e + 0.04, '#b9b9b0', 3),
      box(w * 0.62, 0.36, 0.07, 0, y - 0.24, H[4] + d * 0.68, '#26241f'), tube(0.17, 0.02, 0, y - 0.26, H[4] + d * 0.62, '#8f8b80', 2, 'z'), box(0.17, 0.2, 0.27, w * 0.36, y - 0.22, H[4] + d * 0.5, '#101010'), tube(0.05, 0.16, -w * 0.38, y - 0.14, H[4] + 0.18, '#6f6a5c'), tube(0.02, 0.5, -w * 0.2, y - 0.12, H[4] + d * 0.46, '#0c0c0c', 2, 'z')); }
  if (T) { const y = T[2] - 0.02, w = T[1] - T[0], d = T[5] - T[4]; L.push(tray(w, 0.42, d, 0, y - 0.22, (T[4] + T[5]) / 2, '#1b1916'), tube(0.31, 0.17, -w * 0.18, y - 0.31, (T[4] + T[5]) / 2, '#121212'), tube(0.16, 0.18, -w * 0.18, y - 0.31, (T[4] + T[5]) / 2, '#8d8d86', 3)); }
  const g = L.length ? mergeGeometries(L, false) : null; bays.set(model, g); return g;
}

// ---------------------------------------------------------------- hanging and gone
const HM = new THREE.Matrix4(), HQ = new THREE.Quaternion(), HV = new THREE.Vector3(), HS = new THREE.Vector3(), BOX = new THREE.Box3();
/** One panel that is no longer part of the body: hanging on the car, or gone from it. `meshes`: [{ mesh, piece }]. */
export class Loose {
  constructor(car, name, def, meshes, mid) { this.car = car; this.name = name; this.def = def; this.meshes = meshes; this.mid = mid; this.a = 0; this.w = 0; this.pivot = new THREE.Group(); this.pivot.name = `loose ${name}`; this.pivot.position.set(...mid); for (const m of meshes) this.pivot.add(m.mesh); this.off = false; this.hits = 0; }
  /** Swings on what is left of its hinges. `ax`, `az`: how the car is accelerating, in its own frame (m/s²); `v` its speed forwards. Returns how hard it hit its stop (rad/s). */
  swing(dt, ax, az, v) {
    const h = this.def.hang; if (!h || !(dt > 0)) return 0; dt = Math.min(dt, 0.04); const s = Math.sign(h.to), n = Math.ceil(dt / 0.008), d = dt / n; let knock = 0;
    for (let i = 0; i < n; i++) {
      let f; const open = this.a * s;
      if (h.axis === 'x' && h.pull > 0) { const L = Math.abs(h.to) > 0.6 ? 0.7 : 1; f = (-h.pull * Math.cos(open) + (h.lift || 0) * v * Math.abs(v) * Math.sin(open + 0.12) * 1.6 + (s < 0 ? az : -az) * Math.sin(open + 0.05)) / L - 0.8 * this.w * s; }   // (a bonnet: its weight shuts it, the wind gets under it and throws it open)
      else if (h.axis === 'y') f = (ax * Math.cos(open) - az * Math.sin(open) - Math.sign(v) * 0.03 * v * v * Math.sin(open)) * 1.3 - 0.9 * this.w * s;                                                                      // (a door: thrown open by the car turning away from it, shut by its speed)
      else f = 14 - 3 * this.w * s;                                                                                                                                                               // (a bumper or an exhaust: down it goes, onto the road)
      this.w += f * s * d; this.a += this.w * d; const o = this.a * s; if (o < 0) { knock = Math.max(knock, -this.w * s); this.a = 0; this.w *= -0.25; } else if (o > Math.abs(h.to)) { knock = Math.max(knock, this.w * s); this.a = h.to; this.w *= -0.3; }
    }
    const [x, y, z] = h.at, p = this.pivot; p.rotation[h.axis] = this.a; HV.set(this.mid[0] - x, this.mid[1] - y, this.mid[2] - z).applyEuler(p.rotation); p.position.set(x + HV.x, y + HV.y, z + HV.z); return knock;
  }
  /** Lets go of the car: from here on it is a thing of its own, moving as that spot of the car did, and pushed (px, py, pz) m/s more. */
  leave(push = [0, 0, 0]) {
    if (this.off) return null; this.off = true; const car = this.car, p = this.pivot; for (const m of this.meshes) if (m.mesh.material.side === THREE.FrontSide) m.mesh.material = twoSided(m.mesh.material); if (!world.bodies || !p.parent) { p.removeFromParent(); this.free(); return null; }
    car.group.updateMatrixWorld(true); p.matrixWorld.decompose(HV, HQ, HS); BOX.makeEmpty(); for (const m of this.meshes) { m.mesh.geometry.computeBoundingBox(); BOX.union(m.mesh.geometry.boundingBox); }
    const c = BOX.getCenter(new THREE.Vector3()), half = BOX.getSize(new THREE.Vector3()).multiplyScalar(0.5), g = new THREE.Group(); for (const m of this.meshes) { m.mesh.position.sub(c); g.add(m.mesh); m.mesh.castShadow = true; } p.removeFromParent();
    const at = c.clone().applyQuaternion(HQ).add(HV), s = Math.sin(car.heading), k = Math.cos(car.heading), rx = at.x - car.x, rz = at.z - car.z, r = () => Math.random() - 0.5;
    this.body = world.bodies.add({ mesh: g, x: at.x, y: Math.max(at.y, surface.y(at.x, at.z) + 0.08), z: at.z, q: HQ, vx: car.vx + car.yaw * rz + push[0] * k + push[2] * s, vy: (car.vyBody || 0) + push[1], vz: car.vz - car.yaw * rx - push[0] * s + push[2] * k, wx: r() * 7, wy: r() * 5 + car.yaw, wz: r() * 7,
      mass: this.def.kg, hx: half.x, hy: half.y, hz: half.z, bounce: 0.24, grip: 0.42, life: 70, from: car, drag: this.def.kg > 15 ? 0.012 : 0.006, kind: 'metal', onHit: hitSound, onGone: () => this.free() }); return this.body;
  }
  free() { for (const m of this.meshes) { m.mesh.geometry.deleteAttribute('hurt'); m.mesh.geometry.dispose(); } this.pivot.removeFromParent(); }
}
/** Told when a loose thing hits something: (body, m/s). crashfx.js sets it. */
export const heard = { hit: null }; const hitSound = (b, v) => heard.hit?.(b, v);
const twins = new Map();
/** The back of a panel shows once it is off. */
export function twoSided(m) { if (m.transparent || m.userData.cabin) return m; if (!twins.has(m)) { const t = m.clone(); t.side = THREE.DoubleSide; t.onBeforeCompile = m.onBeforeCompile; t.customProgramCacheKey = m.customProgramCacheKey; twins.set(m, t); } return twins.get(m); }

/** A wheel that has come off: a copy of it rolls away. */
export function throwWheel(car, i, push = [0, 0, 0]) {
  const w = car.wheels[i], sq = car.squash[i]; if (!w || !world.bodies) return null; car.place(); car.group.updateMatrixWorld(true); const g = new THREE.Group(), inner = w.clone(true); inner.position.set(0, 0, 0); inner.rotation.set(0, 0, 0); g.add(inner); inner.traverse((o) => { o.visible = true; if (o.isMesh) o.castShadow = true; }); w.getWorldPosition(HV);
  const s = Math.sin(car.heading), k = Math.cos(car.heading), R = car.spec.wheelR, rx = HV.x - car.x, rz = HV.z - car.z, side = i % 2 ? -1 : 1; HQ.setFromEuler(new THREE.Euler(0, car.heading + (sq.parent.rotation?.y || 0), 0));
  return world.bodies.add({ mesh: g, x: HV.x, y: Math.max(HV.y, surface.y(HV.x, HV.z) + R), z: HV.z, q: HQ, vx: car.vx + car.yaw * rz + push[0] * k + push[2] * s, vy: 1 + push[1], vz: car.vz - car.yaw * rx - push[0] * s + push[2] * k, wx: (car.vF / R) * k, wy: (Math.random() - 0.5) * 2, wz: -(car.vF / R) * s - side * 0.4,
    mass: 24, hx: 0.1, hy: R, hz: R, wheel: R, bounce: 0.5, grip: 0.7, life: 90, from: car, drag: 0.004, kind: 'wheel', onHit: hitSound });
}
