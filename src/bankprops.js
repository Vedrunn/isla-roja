// The bank's moving things, made of plain geometry and painted canvases (banktex.js): the bundles of notes, the vault's three cash
// drawers and the manager's desk drawer on their runners, the payroll sacks that are untied and sag as they empty, and the alarm lamp.
// Everything hangs from one group in the bank's own frame: a place [x, y] with a height h over the floor is at (x, h, -y) in it.
import * as THREE from 'three';
import { noteFace, noteEdge, noteBand, burlap, steel, walnut } from './banktex.js';

export const NOTE = { L: 0.17, H: 0.032, W: 0.076 };   // m: a bundle of notes

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);

// ---------------------------------------------------------------- the notes
let geo = null, edge = null;
const mats = new Map();
function noteGeometry() {
  if (geo) return geo;
  const { L, H, W } = NOTE, block = new THREE.BoxGeometry(L, H, W), band = new THREE.BoxGeometry(0.042, H + 0.003, W + 0.003);
  const pos = [], nor = [], uv = [], idx = [], groups = [];
  const add = (g, faces) => {   // faces: which material each of the box's six faces (+x -x +y -y +z -z) takes
    const base = pos.length / 3, start = idx.length;
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    const ix = g.index.array;
    for (let f = 0; f < 6; f++) { groups.push([start + f * 6, 6, faces[f]]); for (let k = 0; k < 6; k++) idx.push(base + ix[f * 6 + k]); }
  };
  add(block, [1, 1, 0, 0, 1, 1]); add(band, [2, 2, 2, 2, 2, 2]);
  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  for (const [a, n, m] of groups) geo.addGroup(a, n, m);
  return geo;
}
function noteMaterials(value) {
  let m = mats.get(value);
  if (!m) {
    edge ||= new THREE.MeshStandardMaterial({ map: noteEdge(), roughness: 0.9 });
    mats.set(value, (m = [new THREE.MeshStandardMaterial({ map: noteFace(value), roughness: 0.85 }), edge, new THREE.MeshStandardMaterial({ map: noteBand(value), roughness: 0.8 })]));
  }
  return m;
}
/** One bundle, on its own. */
export function bundleMesh(value = 100) {
  const m = new THREE.Mesh(noteGeometry(), noteMaterials(value)); m.castShadow = true; m.receiveShadow = true; m.name = 'bundle of notes';
  return m;
}
/** Up to `n` bundles drawn at once. */
export function bundles(n, value = 100) {
  const m = new THREE.InstancedMesh(noteGeometry(), noteMaterials(value), n);
  m.receiveShadow = true; m.name = 'bundles of notes'; m.frustumCulled = false;
  return m;
}

/** A heap of bundles in places of their own: `slots` [[x, y, z, yaw]] in the parent's frame; the last shown is the next taken. */
export class Heap {
  constructor(parent, slots, value) {
    this.slots = slots; this.mesh = bundles(slots.length, value); this.value = value; this.count = 0; parent.add(this.mesh);
    slots.forEach(([x, y, z, yaw = 0], i) => this.mesh.setMatrixAt(i, M4.compose(V.set(x, y, z), Q.setFromEuler(E.set(0, yaw, 0)), ONE)));
    this.mesh.instanceMatrix.needsUpdate = true; this.set(0);
  }
  set(n) { this.count = Math.min(n, this.slots.length); this.mesh.count = this.count; this.mesh.visible = this.count > 0; }
  /** Where slot i is, in the world; returns its yaw there. */
  world(i, out) {
    const [x, y, z, yaw = 0] = this.slots[clamp(i, 0, this.slots.length - 1)];
    this.mesh.updateWorldMatrix(true, false); out.set(x, y, z).applyMatrix4(this.mesh.matrixWorld);
    this.mesh.getWorldQuaternion(Q); E.setFromQuaternion(Q, 'YXZ');
    return E.y + yaw;
  }
}
const jitter = (i, k) => Math.sin(i * 12.9898 + k * 78.233) * 0.5;

// ---------------------------------------------------------------- drawers
let steelMat = null, brassMat = null, inMat = null, woodMat = null;
function materials() {
  steelMat ||= new THREE.MeshStandardMaterial({ map: steel(), roughness: 0.42, metalness: 0.55 });
  brassMat ||= new THREE.MeshStandardMaterial({ color: 0xb08d42, roughness: 0.3, metalness: 0.9 });
  inMat ||= new THREE.MeshStandardMaterial({ color: 0x24302a, roughness: 0.95 });
  woodMat ||= new THREE.MeshStandardMaterial({ map: walnut(), roughness: 0.5 });
}
function box(parent, w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m;
}

/**
 * A drawer. Its frame: the middle of its front at the closed position, +x into the furniture, so it comes out along -x.
 * `value` > 0: a heap of bundles lies in it.
 */
export class Drawer {
  constructor(root, { at, turn = 0, width, height, depth, travel, wood = false, value = 0, plate = null }) {
    materials();
    this.base = new THREE.Vector3(...at); this.travel = travel; this.out = 0; this.width = width; this.height = height;
    this.group = new THREE.Group(); this.group.name = wood ? 'desk drawer' : 'cash drawer'; this.group.position.copy(this.base); this.group.rotation.y = turn; root.add(this.group);
    this.axis = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    const g = this.group, front = wood ? woodMat : steelMat, side = wood ? woodMat : steelMat;
    box(g, 0.022, height, width, front, -0.011, 0, 0);
    box(g, depth, 0.008, width - 0.04, side, depth / 2, -height / 2 + 0.012, 0);
    box(g, depth - 0.02, 0.003, width - 0.06, inMat, depth / 2, -height / 2 + 0.0175, 0);   // (its felt)
    for (const s of [-1, 1]) box(g, depth, height * 0.62, 0.01, side, depth / 2, -height * 0.19, s * (width / 2 - 0.022));
    box(g, 0.01, height * 0.62, width - 0.05, side, depth - 0.005, -height * 0.19, 0);
    // the runners on its sides
    for (const s of [-1, 1]) box(g, depth, 0.012, 0.006, brassMat, depth / 2, -height * 0.1, s * (width / 2 - 0.013));
    // the bar to pull it by, on two posts
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.17, 10).rotateX(Math.PI / 2), brassMat); bar.position.set(-0.045, 0.012, 0); g.add(bar);
    for (const s of [-1, 1]) box(g, 0.026, 0.012, 0.012, brassMat, -0.033, 0.012, s * 0.072);
    this.bar = new THREE.Vector3(-0.045, 0.012, 0);
    if (!wood) {
      box(g, 0.004, 0.034, 0.08, brassMat, -0.024, 0.058, 0);   // its number plate
      for (const s of [-1, 1]) box(g, 0.006, 0.026, 0.026, brassMat, -0.025, -0.045, s * (width / 2 - 0.05));   // the lock and a stud
    }
    if (plate) { const p = box(g, 0.16, 0.002, 0.11, new THREE.MeshStandardMaterial({ map: plate, roughness: 0.9 }), 0.16, -height / 2 + 0.02, 0.04); p.rotation.y = 0.2; this.paper = p; }
    if (value) {
      // columns across it, the middle first; a front and a back row; two layers
      const slots = [], cols = [2, 3, 1, 4, 0, 5], y0 = -height / 2 + 0.019 + NOTE.H / 2;
      for (let layer = 0; layer < 2; layer++) for (const x of [0.12, 0.3]) for (const c of cols) {
        const i = slots.length;
        slots.push([x + jitter(i, 1) * 0.012, y0 + layer * (NOTE.H + 0.003), (c - 2.5) * (NOTE.W + 0.006), jitter(i, 2) * 0.09]);
      }
      this.heap = new Heap(g, slots, value);
    }
    this.set(0);
  }
  /** 0 shut .. 1 as far as it goes. */
  set(out) { this.out = clamp(out, 0, 1.02); this.group.position.copy(this.base).addScaledVector(this.axis, this.out * this.travel); }
  /** Where the bar is (the world's). */
  handle(out) { this.group.updateWorldMatrix(true, false); return out.copy(this.bar).applyMatrix4(this.group.matrixWorld); }
}

/** The slip in the manager's drawer. */
export function slip() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 176;
  const g = c.getContext('2d'); g.fillStyle = '#e8dfc4'; g.fillRect(0, 0, 256, 176);
  g.strokeStyle = 'rgba(80,110,150,.35)'; for (let y = 40; y < 176; y += 26) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  g.fillStyle = '#2c2a26'; g.font = 'italic 28px Georgia, serif'; g.fillText('bóveda', 30, 60); g.font = 'bold 44px Georgia, serif'; g.fillText('4 · 18 · 61', 34, 118);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- the payroll sacks
const RINGS = 22, SEGS = 30;
// [height 0..1, radius (m)] tied, and untied with its rim rolled down
const TIED = [[0, 0.02], [0.015, 0.175], [0.1, 0.215], [0.3, 0.212], [0.52, 0.18], [0.68, 0.115], [0.78, 0.045], [0.82, 0.042], [0.88, 0.065], [1, 0.11]];
const OPEN = [[0, 0.02], [0.015, 0.18], [0.1, 0.225], [0.3, 0.222], [0.52, 0.2], [0.68, 0.17], [0.78, 0.162], [0.82, 0.172], [0.84, 0.188], [0.8, 0.198]];
function ring(profile, v) {
  const f = v * (profile.length - 1), i = Math.min(profile.length - 2, Math.floor(f)), k = f - i;
  return [profile[i][0] + (profile[i + 1][0] - profile[i][0]) * k, profile[i][1] + (profile[i + 1][1] - profile[i][1]) * k];
}

export class Sack {
  constructor(root, x, y, turn = 0) {
    this.group = new THREE.Group(); this.group.name = 'payroll sack'; this.group.position.set(x, 0, -y); this.group.rotation.y = turn; root.add(this.group);
    const skin = Sack.skin || (Sack.skin = burlap());
    const out = new THREE.MeshStandardMaterial({ map: skin.map, normalMap: skin.normalMap, roughness: 0.95 });
    const inside = Sack.inside || (Sack.inside = new THREE.MeshStandardMaterial({ color: 0x3f3320, roughness: 1, side: THREE.BackSide }));
    const g = new THREE.BufferGeometry(), n = (RINGS + 1) * (SEGS + 1), uv = new Float32Array(n * 2), idx = [];
    for (let r = 0; r <= RINGS; r++) for (let s = 0; s <= SEGS; s++) { const k = r * (SEGS + 1) + s; uv[k * 2] = s / SEGS; uv[k * 2 + 1] = r / RINGS; }
    for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEGS; s++) { const a = r * (SEGS + 1) + s, b = a + SEGS + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.body = new THREE.Mesh(g, out); this.body.castShadow = true; this.body.receiveShadow = true;
    this.liner = new THREE.Mesh(g, inside);
    this.group.add(this.body, this.liner);
    this.twine = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.008, 6, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b5330, roughness: 1 })); this.group.add(this.twine);
    const slots = [];
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4, r = i < 4 ? 0.035 : 0.085;
      slots.push([Math.cos(a) * r, 0, Math.sin(a) * r, a * 1.7]);
    }
    this.heap = new Heap(this.group, slots, 250);
    this.was = ''; this.fill = 1; this.open = 0; this.shape(10, 0);
  }
  /** `count` of its ten bundles left, `open` 0 tied .. 1 rolled open. */
  shape(count, open) {
    this.fill = count / 10; this.open = open;
    const key = `${count} ${open.toFixed(3)}`; if (key === this.was) return; this.was = key;
    const P = this.body.geometry.attributes.position, H = 0.3 + 0.24 * this.fill, o = smooth(open), slack = 1 - this.fill;
    for (let r = 0; r <= RINGS; r++) {
      const v = r / RINGS, [h0, r0] = ring(TIED, v), [h1, r1] = ring(OPEN, v), h = (h0 + (h1 - h0) * o) * H;
      const rad = (r0 + (r1 - r0) * o) * (1 + slack * 0.14 * (1 - v)), ears = smooth((v - 0.8) / 0.2) * (1 - o);
      for (let s = 0; s <= SEGS; s++) {
        const a = (s / SEGS) * Math.PI * 2 + Math.PI, fold = 1 + 0.035 * Math.sin(a * 5 + v * 7) + 0.03 * Math.sin(a * 11 - v * 13) * (0.3 + slack) + ears * 0.35 * Math.sin(a * 4);
        const squash = Math.min(1, Math.max(0, (v - 0.04) * 8));
        P.array.set([Math.sin(a) * rad * fold, Math.max(0.002, h + squash * 0.012 * Math.sin(a * 3 + v * 9) + ears * 0.02 * Math.cos(a * 4)), Math.cos(a) * rad * fold * 0.92], (r * (SEGS + 1) + s) * 3);
      }
    }
    P.needsUpdate = true; this.body.geometry.computeVertexNormals(); this.body.geometry.computeBoundingSphere();
    this.twine.position.y = 0.8 * H; this.twine.visible = open < 0.35; this.twine.scale.setScalar(1 + open);
    // what is seen in it: the top of the pile
    this.top = H * (0.34 + 0.36 * this.fill);
    for (let i = 0; i < 10; i++) {
      const [x, , z, yaw] = this.heap.slots[i], y = this.top - (count - 1 - i) * 0.012;
      this.heap.slots[i][1] = Math.max(0.03, y);
      this.heap.mesh.setMatrixAt(i, M4.compose(V.set(x, this.heap.slots[i][1], z), Q.setFromEuler(E.set(jitter(i, 3) * 0.6, yaw, jitter(i, 4) * 0.6)), ONE));
    }
    this.heap.mesh.instanceMatrix.needsUpdate = true; this.heap.set(open > 0.5 ? count : 0);
  }
  /** Its neck (the world's). */
  neck(out) { this.group.updateWorldMatrix(true, false); return out.set(0, (0.3 + 0.24 * this.fill) * (0.8 - 0.02 * this.open), 0).applyMatrix4(this.group.matrixWorld); }
  /** A point of its rim at bearing `a` about it (the world's). */
  rim(a, out) { this.group.updateWorldMatrix(true, false); const r = 0.05 + 0.13 * this.open; return out.set(Math.sin(a) * r, (0.3 + 0.24 * this.fill) * 0.82, Math.cos(a) * r).applyMatrix4(this.group.matrixWorld); }
}

// ---------------------------------------------------------------- the lamp that goes with the bells
export class AlarmLamp {
  constructor(root, x, y, h, facing = 0) {
    const g = new THREE.Group(); g.position.set(x, h, -y); g.rotation.y = facing; root.add(g);
    this.glass = new THREE.MeshStandardMaterial({ color: 0x5a0d08, emissive: 0xff2a14, emissiveIntensity: 0, roughness: 0.2, transparent: true, opacity: 0.92 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), this.glass); dome.position.z = 0.04; g.add(dome);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 18).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2b2a27, roughness: 0.5, metalness: 0.5 })));
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const k = c.getContext('2d'), q = k.createRadialGradient(32, 32, 0, 32, 32, 32);
    q.addColorStop(0, 'rgba(255,90,60,1)'); q.addColorStop(0.3, 'rgba(255,40,20,.45)'); q.addColorStop(1, 'rgba(255,0,0,0)');
    k.fillStyle = q; k.fillRect(0, 0, 64, 64);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    this.glow.position.z = 0.14; g.add(this.glow); this.t = 0;
  }
  /** `on`: the alarm is ringing. */
  update(dt, on) {
    this.t = on ? this.t + dt : 0;
    const beam = on ? Math.pow(0.5 + 0.5 * Math.sin(this.t * 7.5), 3) : 0;
    this.glass.emissiveIntensity = on ? 0.35 + 2.4 * beam : 0;
    this.glow.material.opacity = beam * 0.8; this.glow.scale.setScalar(0.3 + beam * 1.5); this.glow.visible = on;
  }
}
