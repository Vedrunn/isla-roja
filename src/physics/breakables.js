// The Environmental Destruction Manager: the street furniture that is not made of stone. An ash can goes over and loses its lid, an oil drum rolls away, a crate goes to pieces along its own nails, a bench loses
// its slats, a hydrant is sheared off its flange and the water stands four metres high until somebody has shut it off. Road signs, lamps and trees have their own (roadsigns.js, lamps.js, trees.js).
//   standing   one InstancedMesh a kind, holding only what is near the player, and a box in the collision grid (box.prop): people walk round it, climb it, are knocked against it
//   struck     by a car (car.js: it costs the car what it takes to break the thing, and leaves its dent), by a blast, by somebody running into it. The pieces become loose bodies (bodies.js) with the speed
//              the blow gave them; the models are built of the very pieces they break into (tools/props/build.py)
//   afterwards the pieces fade in their time, and a new one stands there once the player has been away
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ground } from '../ground.js';
import { surface } from '../fx.js';
import { circleContacts } from '../world.js';
import { lampLit } from '../lampfield.js';

/** down: the speed (m/s) from which it gives way to a car. E: what that costs (J). kick: how fast somebody has to run into it to upset it. kg: of the whole. half: its box. round: [radius, half height] of what rolls. */
export const KINDS = {
  bin: { down: 0.5, E: 180, kick: 3.4, kg: 9, half: [0.24, 0.24], h: 0.62, round: { body: [0.235, 0.29], lid: [0.25, 0.045] }, sound: 'metal' },
  crate: { down: 0.8, E: 500, kick: 99, kg: 14, half: [0.34, 0.25], h: 0.47, sound: 'wood', splits: true },
  drum: { down: 1, E: 650, kick: 99, kg: 21, half: [0.29, 0.29], h: 0.88, round: { body: [0.295, 0.44] }, sound: 'metal' },
  hydrant: { down: 6, E: 11000, kick: 99, kg: 62, half: [0.16, 0.16], h: 0.68, stays: 'base', sound: 'metal' },
  bench: { down: 2, E: 3200, kick: 99, kg: 48, half: [0.72, 0.27], h: 0.84, sound: 'wood', splits: true },
};
export const PROP_HITS = { hit: null, down: (b) => KINDS[b.prop.kind].down, cost: (b) => KINDS[b.prop.kind].E };
const SEEN = 95, CAP = 40, AWAY = 170, rnd = (a, b) => a + Math.random() * (b - a), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), LIE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2), tmp = [];
const noise = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

export class Breakables {
  constructor(g, scene) { this.g = g; this.scene = scene; this.list = []; this.cells = new Map(); this.kinds = null; this.t = 0; this.scanT = 0; this.jets = []; this.count = { broken: 0 }; PROP_HITS.hit = (p, ...a) => this.hit(p, ...a); }
  /** They stand along the kerbs, beside the lamps: the strip of the pavement where nobody walks. */
  plant(lamps) {
    lamps.forEach((b, i) => {
      if (noise(i, 1) > 0.42) return; const L = b.ry ?? 0, dx = Math.cos(L), dz = -Math.sin(L), way = noise(i, 2) < 0.5 ? -1 : 1, r = noise(i, 3), kind = r < 0.36 ? 'bin' : r < 0.56 ? 'crate' : r < 0.68 ? 'drum' : r < 0.84 ? 'hydrant' : 'bench', d = (kind === 'bench' ? 1.7 : 1.15) + noise(i, 4) * 0.8, x = b.x + dx * way * d, z = b.z + dz * way * d;
      if (!this.put(kind, x, z, L + (kind === 'bench' || kind === 'hydrant' ? 0 : (noise(i, 5) - 0.5) * 0.8))) return; if (kind === 'crate' && noise(i, 6) < 0.6) { this.put('crate', x + dx * way * 0.78, z + dz * way * 0.78, L + (noise(i, 7) - 0.5) * 0.5); if (noise(i, 8) < 0.5) this.put('crate', x + dx * way * 0.36, z + dz * way * 0.36, L + (noise(i, 9) - 0.5) * 0.6, KINDS.crate.h); }
    });
    return this.list.length;
  }
  put(kind, x, z, ry, up = 0, free = false) {
    const K = KINDS[kind], g = this.g; if (!free && !up && (ground.blocked(x, z) || circleContacts(g.grid, x, z, Math.max(...K.half) + 0.12, tmp).length)) return null; const y = surface.y(x, z) + up, p = { kind, x, y, z, ry, up, gone: false, i: this.list.length };
    p.box = g.grid.add({ cx: x, cz: z, hx: K.half[0], hz: K.half[1], a: ry, h: y + K.h, small: true, prop: p }); this.list.push(p); const k = this.key(x, z); (this.cells.get(k) || this.cells.set(k, []).get(k)).push(p); return p;
  }
  key(x, z) { return Math.floor(x / 60) * 65536 + Math.floor(z / 60); }
  /** The models. Until they are here nothing is drawn of them (they load with the game). */
  async load() {
    const gl = await new GLTFLoader().loadAsync('assets/props/street.glb'); let mat = null; const parts = {}; gl.scene.updateMatrixWorld(true);
    gl.scene.traverse((o) => { if (!o.isMesh) return; const full = o.name || o.parent?.name || '', kind = Object.keys(KINDS).find((k) => full.startsWith(k)), name = full.slice(kind?.length || 0).replace('.', ''); if (!kind) return; mat ??= o.material; (parts[kind] ??= []).push({ name, geo: o.geometry.applyMatrix4(o.matrixWorld) }); });
    mat.metalness = 0.6; mat.envMapIntensity = 0.8; mat.name = 'street furniture'; mat.side = THREE.FrontSide; for (const k of ['map', 'normalMap', 'roughnessMap']) if (mat[k]) mat[k].anisotropy = 4; lampLit(mat); this.mat = mat; const kinds = {};
    for (const [kind, list] of Object.entries(parts)) {
      const K = KINDS[kind], all = merge(list.map((p) => p.geo)), mesh = new THREE.InstancedMesh(all, mat, CAP); mesh.count = 0; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'street furniture'; this.scene.add(mesh); let vol = 0;
      const pieces = list.map((p) => { const g = p.geo; g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()), s = g.boundingBox.getSize(new THREE.Vector3()), round = K.round?.[p.name]; g.translate(-c.x, -c.y, -c.z); if (round) g.rotateZ(-Math.PI / 2); vol += s.x * s.y * s.z; return { name: p.name, geo: g, at: c, half: [s.x / 2, s.y / 2, s.z / 2], v: s.x * s.y * s.z, round }; });
      for (const p of pieces) p.kg = Math.max(0.35, (K.kg * p.v) / vol); kinds[kind] = { mesh, pieces }; if (K.stays) { const b = pieces.find((p) => p.name === K.stays), m = new THREE.InstancedMesh(b.geo, mat, CAP); m.count = 0; m.receiveShadow = true; m.frustumCulled = false; m.name = 'street furniture'; this.scene.add(m); kinds[kind].stump = m; kinds[kind].foot = b; }
    }
    this.kinds = kinds; this.scanT = 0;
  }

  /** Struck: (dx, dz) the way it is thrown, at `v` m/s. `soft`: by a man. True if it gave way. */
  hit(p, dx, dz, v, soft = false) {
    const K = KINDS[p.kind]; if (p.gone || (soft && v < K.kick)) return false; p.gone = true; p.box.felled = Infinity; p.box.h = p.y - 0.3; p.t = this.t; this.count.broken++; this.scanT = 0; const g = this.g, P = g.playerPos(), far = Math.hypot(p.x - P.x, p.z - P.z);
    if (this.kinds && far < 90) {
      Q.setFromAxisAngle(UP, p.ry); for (const c of this.kinds[p.kind].pieces) {
        if (c.name === K.stays) continue; V.copy(c.at).applyQuaternion(Q); const m = new THREE.Mesh(c.geo, this.mat); m.castShadow = m.receiveShadow = true; const k = K.splits ? rnd(0.45, 1.15) : rnd(0.75, 1.05), low = Math.max(0.2, 1 - c.at.y), out = K.splits ? 1.6 : 0.3, q = c.round ? Q.clone().multiply(LIE) : Q.clone(), s = Math.min(1, v / 8);
        g.bodies.add({ mesh: m, x: p.x + V.x, y: p.y + V.y + 0.01, z: p.z + V.z, q, vx: dx * v * k + V.x * out * s + rnd(-0.4, 0.4) * s, vy: v * 0.13 * low + rnd(0.2, 1.3) * s, vz: dz * v * k + V.z * out * s + rnd(-0.4, 0.4) * s, wx: dz * v * rnd(0.6, 1.5) + rnd(-2, 2) * s, wy: rnd(-3, 3) * s, wz: -dx * v * rnd(0.6, 1.5) + rnd(-2, 2) * s, mass: c.kg, hx: c.round ? c.round[1] : c.half[0], hy: c.half[1], hz: c.half[2], wheel: c.round ? c.round[0] : 0, bounce: K.sound === 'metal' ? 0.28 : 0.16, grip: K.sound === 'metal' ? 0.42 : 0.6, life: rnd(45, 70), kind: K.sound, onHit: (b, w) => g.crashfx.clatter(b, w) });
      }
      const y = p.y + K.h * 0.5; if (K.sound === 'wood') { g.crashfx.chips(p.x, y, p.z, 14, dx * v * 0.4, dz * v * 0.4, [0.42, 0.3, 0.17], 1.3); g.crashfx.dust(p.x, y, p.z, 4, dx * v * 0.2, dz * v * 0.2, [0.5, 0.42, 0.32], 0.6, 0.16); } else if (v > 4) g.crashfx.sparks(p.x, y, p.z, 5, dx * v * 0.4, 0.8, dz * v * 0.4, 1.6);
      g.crashfx.play(v > 7 ? 'Crash_2_Bump' : 'Crash_1_Tap', p.x, p.z, Math.min(0.55, 0.12 + v * 0.03) * (soft ? 0.6 : 1), K.sound === 'wood' ? { lp: 1900, rate: rnd(0.8, 0.95) } : { lp: 6000, rate: rnd(1.15, 1.35) }, 0.06);
    }
    if (p.kind === 'hydrant') this.jets.push({ p, t: 0, n: 0 }); if (!soft && !p.up) for (const q of this.near(p.x, p.z)) if (!q.gone && q.up > 0 && Math.hypot(q.x - p.x, q.z - p.z) < 0.6) this.hit(q, dx, dz, v * 0.6);   // (what stood on it comes down as well)
    return true;
  }
  near(x, z, out = []) { out.length = 0; const a = Math.floor(x / 60), b = Math.floor(z / 60); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = this.cells.get((a + i) * 65536 + b + j); if (c) for (const p of c) out.push(p); } return out; }
  /** A blast at (x, z): what is near flies, what is not so near falls over. */
  blast(x, z, radius, power) { for (const p of this.near(x, z)) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 0.1; if (p.gone || d > radius * 1.2) continue; const v = (power / 6) * (1 - d / (radius * 1.35)); if (v > KINDS[p.kind].down * 0.8) this.hit(p, dx / d, dz / d, v); } }

  update(dt) {
    this.t += dt; const P = this.g.playerPos(); if ((this.scanT -= dt) <= 0 && this.kinds) { this.scanT = 0.4; this.scan(P); }
    for (let i = this.jets.length - 1; i >= 0; i--) { const j = this.jets[i]; j.t += dt; if (j.t > 32 || !j.p.gone) { this.jets.splice(i, 1); continue; } if (Math.hypot(j.p.x - P.x, j.p.z - P.z) < 80) this.water(j, dt); }
  }
  /** The water of a broken hydrant: a column that breaks up and falls round about, and its mist. */
  water(j, dt) {
    const f = this.g.fx, k = Math.min(1, (32 - j.t) / 6) * Math.min(1, j.t * 4), { x, y, z } = j.p, up = Math.sqrt(k);
    for (j.n += dt * 85 * k; j.n > 1; j.n--) f.smoke.emit({ x: x + rnd(-0.04, 0.04), y: y + 0.1 + rnd(0, 0.12), z: z + rnd(-0.04, 0.04), vx: rnd(-0.42, 0.42), vy: rnd(6.9, 8.3) * up, vz: rnd(-0.42, 0.42), life: rnd(1.25, 1.6), s0: 0.3, s1: rnd(0.9, 1.4), a: 0.85, r: 0.86, g: 0.91, b: 0.95, grav: 9.8, drag: 0.12 });   // the column itself
    for (j.d = (j.d || 0) + dt * 150 * k; j.d > 1; j.d--) f.drops.emit({ x: x + rnd(-0.08, 0.08), y: y + 0.1, z: z + rnd(-0.08, 0.08), vx: rnd(-1.1, 1.1), vy: rnd(5.6, 8.8) * up, vz: rnd(-1.1, 1.1), life: rnd(1.1, 1.7), s0: rnd(0.05, 0.1), s1: 0.05, a: 0.85, r: 0.78, g: 0.86, b: 0.92, grav: 9.8, drag: 0.12, kind: 2 });
    for (j.m = (j.m || 0) + dt * 16 * k; j.m > 1; j.m--) { const a = rnd(0, 6.283), r = rnd(0.3, 1.5); f.smoke.emit({ x: x + Math.cos(a) * r, y: y + 0.1, z: z + Math.sin(a) * r, vx: Math.cos(a) * 0.7, vy: rnd(0.3, 1), vz: Math.sin(a) * 0.7, life: rnd(0.5, 1), s0: 0.2, s1: rnd(0.7, 1.2), a: 0.34, r: 0.84, g: 0.89, b: 0.93, drag: 1.6 }); }   // where it comes down
  }
  /** Which of them are drawn: the nearest, forty of a kind at most. And what was broken stands again when nobody is about. */
  scan(P) {
    const a = Math.floor(P.x / 60), b = Math.floor(P.z / 60), by = {}; for (const k in this.kinds) by[k] = []; const stumps = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const c = this.cells.get((a + i) * 65536 + b + j); if (c) for (const p of c) { const d = Math.hypot(p.x - P.x, p.z - P.z); if (d > SEEN) continue; if (!p.gone) by[p.kind].push([d, p]); else if (KINDS[p.kind].stays) stumps.push(p); } }
    for (const p of this.list) if (p.gone && this.t - p.t > 90 && Math.hypot(p.x - P.x, p.z - P.z) > AWAY) { p.gone = false; delete p.box.felled; p.box.h = p.y + KINDS[p.kind].h; }
    for (const [k, list] of Object.entries(by)) { const m = this.kinds[k].mesh; list.sort((q, r) => q[0] - r[0]); m.count = Math.min(CAP, list.length); for (let i = 0; i < m.count; i++) { const [d, p] = list[i]; m.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.ry), S.setScalar(Math.min(1, (SEEN - d) / 6 + 0.02)))); } m.instanceMatrix.needsUpdate = true; m.visible = m.count > 0; }
    const H = this.kinds.hydrant; if (H?.stump) { const c = H.foot.at; H.stump.count = Math.min(CAP, stumps.length); for (let i = 0; i < H.stump.count; i++) { const p = stumps[i]; H.stump.setMatrixAt(i, M.compose(V.set(p.x, p.y + c.y, p.z), Q.setFromAxisAngle(UP, p.ry), S.setScalar(1))); } H.stump.instanceMatrix.needsUpdate = true; H.stump.visible = H.stump.count > 0; }
  }
  /** Everything stands again (a new game, a test). */
  mend() { for (const p of this.list) if (p.gone) { p.gone = false; delete p.box.felled; p.box.h = p.y + KINDS[p.kind].h; } this.jets.length = 0; this.scanT = 0; }
}
function merge(list) {
  const names = ['position', 'normal', 'uv'], out = new THREE.BufferGeometry(); let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; } const index = new Uint32Array(ni); let v = 0, i = 0;
  for (const n of names) { const s = n === 'uv' ? 2 : 3, a = new Float32Array(nv * s); let o = 0; for (const g of list) { const b = g.attributes[n]; for (let k = 0; k < b.count; k++) { a[o++] = b.getX(k); a[o++] = b.getY(k); if (s === 3) a[o++] = b.getZ(k); } } out.setAttribute(n, new THREE.BufferAttribute(a, s)); }
  for (const g of list) { const c = g.index ? g.index.count : g.attributes.position.count; for (let k = 0; k < c; k++) index[i++] = (g.index ? g.index.getX(k) : k) + v; v += g.attributes.position.count; } out.setIndex(new THREE.BufferAttribute(index, 1)); return out;
}
