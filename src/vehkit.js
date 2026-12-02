// Shared parts for the motorcycles in vehicles.js: materials, lofted bodies (tanks, seats, bags), pipes, lamps, spoked wheels.
// Everything faces +z, +y is up, +x is the rider's left. Geometry is cached by key because traffic is created all the time.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------- materials
const mats = new Map();
export const std = (color, o = {}) => {
  const k = color + JSON.stringify(o);
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.1, ...o }));
  return mats.get(k);
};
// real metals: they mirror the sky (scene.environment) instead of glowing a little to look shiny
export const chrome = () => std('#e6e8ea', { roughness: 0.14, metalness: 1 });
export const steel = () => std('#a4a9ae', { roughness: 0.36, metalness: 0.9 });
export const black = () => std('#0f0f10', { roughness: 0.8 });
export const rubber = () => std('#151515', { roughness: 0.92 });
export const lens = () => std('#fff4cc', { emissive: '#ffe9a0', emissiveIntensity: 0.6 });
export const amber = () => std('#e69a1c', { emissive: '#e07a00', emissiveIntensity: 0.35 });
export const tail = () => std('#a11616', { emissive: '#ff1c1c', emissiveIntensity: 0.4 });
export const leather = (c = '#3a2a1e') => std(c, { roughness: 0.65 });

const geos = new Map();
export const cache = (k, f) => { if (!geos.has(k)) geos.set(k, f()); return geos.get(k); };

// ---------------------------------------------------------------- primitives
/** Add a mesh to `parent`. */
export function put(parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; parent.add(m); return m;
}
export const box = (w, h, d) => cache(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const ball = (r, sx = 1, sy = 1, sz = 1) => cache(`s${r},${sx},${sy},${sz}`, () => new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz));
/** A cylinder along x, y or z; r2 is the radius at the far end. */
export const tube = (r, len, axis = 'y', seg = 10, r2 = r) => cache(`t${r},${r2},${len},${axis},${seg}`, () => {
  const g = new THREE.CylinderGeometry(r2, r, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
});
export const torus = (R, r, axis = 'z', arc = Math.PI * 2, seg = 20) => cache(`o${R},${r},${axis},${arc},${seg}`, () => {
  const g = new THREE.TorusGeometry(R, r, 8, seg, arc);
  if (axis === 'x') g.rotateY(Math.PI / 2); else if (axis === 'y') g.rotateX(Math.PI / 2);
  return g;
});
export const plane = (w, h) => cache(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h));
/** A thin rod between two points, added to `parent`. */
export function rod(parent, a, b, r, material, seg = 7) {
  const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), d = Bv.clone().sub(A), len = d.length();
  const m = new THREE.Mesh(cache(`rod${r},${seg}`, () => new THREE.CylinderGeometry(r, r, 1, seg)), material);
  m.scale.y = len; m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true; parent.add(m); return m;
}
/** A smooth tube through points [[x,y,z], ...]. */
export function pipe(parent, pts, r, material, seg = 7) {
  const g = cache(`pipe${JSON.stringify(pts)},${r},${seg}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), Math.max(8, pts.length * 6), r, seg));
  return put(parent, g, material);
}

// ---------------------------------------------------------------- lofted shapes
// A shape is a row of cross sections from the tail (-z) to the nose (+z): [z, halfWidth, yBottom, yTop, n, tuck, cx].
// n is the squareness (2 = ellipse, 4 = rounded box), tuck pulls the top in, cx shifts the section sideways.
const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
function resample(raw, sub) {
  const S = raw.map(([z, w, y0, y1, n = 3, tuck = 0, cx = 0]) => [z, w, y0, y1, n, tuck, cx]), out = [];
  for (let i = 0; i < S.length - 1; i++) {
    const p0 = S[Math.max(0, i - 1)], p1 = S[i], p2 = S[i + 1], p3 = S[Math.min(S.length - 1, i + 2)];
    for (let s = 0; s < sub; s++) { const t = s / sub; out.push(p1.map((_, k) => (k === 0 ? p1[0] + (p2[0] - p1[0]) * t : cr(p0[k], p1[k], p2[k], p3[k], t)))); }
  }
  out.push(S.at(-1)); return out;
}
export function loft(raw, seg = 24, sub = 4) {
  return cache(`loft${JSON.stringify(raw)},${seg},${sub}`, () => {
    const S = resample(raw, sub), pos = [], idx = [], uv = [];
    S.forEach(([z, w, y0, y1, n, tuck, cx], j) => {
      const ym = (y0 + y1) / 2, hh = Math.max(0.001, (y1 - y0) / 2);
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / Math.max(1.6, n);
        const ex = Math.sign(c) * Math.abs(c) ** e, ey = Math.sign(s) * Math.abs(s) ** e;
        pos.push(cx + Math.max(0.001, w) * ex * (1 - tuck * Math.max(0, ey)), ym + hh * ey, z);
        uv.push(k / seg, j / (S.length - 1)); // u runs round the section, v along the shape: lets a tank carry a painted texture
      }
    });
    const rows = S.length;
    for (let i = 0; i + 1 < rows; i++) for (let k = 0; k < seg; k++) {
      const a = i * seg + k, b = i * seg + ((k + 1) % seg), c = (i + 1) * seg + ((k + 1) % seg), d = (i + 1) * seg + k;
      idx.push(a, b, c, a, c, d);
    }
    for (const [i, up] of [[0, false], [rows - 1, true]]) { // end caps get their own vertices so the shading stays crisp
      const [z, , y0, y1, , , cx] = S[i], mid = pos.length / 3; pos.push(cx, (y0 + y1) / 2, z); uv.push(0.5, 0.5);
      const base = pos.length / 3;
      for (let k = 0; k < seg; k++) { pos.push(pos[(i * seg + k) * 3], pos[(i * seg + k) * 3 + 1], pos[(i * seg + k) * 3 + 2]); uv.push(0.5, 0.5); }
      for (let k = 0; k < seg; k++) { const a = base + k, b = base + ((k + 1) % seg); if (up) idx.push(mid, a, b); else idx.push(mid, b, a); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  });
}

// ---------------------------------------------------------------- details
const plates = new Map();
export const plate = (text) => {
  if (!plates.has(text)) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#ecece4'; g.fillRect(0, 0, 128, 64); g.strokeStyle = '#222'; g.lineWidth = 4; g.strokeRect(3, 3, 122, 58);
    g.fillStyle = '#111'; g.font = 'bold 30px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 34, 112);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; plates.set(text, new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }));
  }
  return plates.get(text);
};
/** Round lamp: chrome bezel, glass lens and a little chrome centre. */
export function lamp(parent, x, y, z, r = 0.1, material = lens(), dir = 1) {
  put(parent, torus(r, r * 0.16, 'z'), chrome(), x, y, z);
  put(parent, ball(r * 0.96, 1, 1, 0.45), material, x, y, z + dir * r * 0.1);
  put(parent, ball(r * 0.3, 1, 1, 0.5), chrome(), x, y, z + dir * r * 0.32);
}
export function mirror(parent, x, y, z, s = 1) {
  rod(parent, [x, y, z], [x + 0.1 * s, y + 0.07, z + 0.05], 0.011, chrome());
  put(parent, ball(0.06, 0.5, 1, 1.1), chrome(), x + 0.13 * s, y + 0.09, z + 0.06);
}

// ---------------------------------------------------------------- baking
// A bike is ~125 little meshes: 125 draw calls, and as many again for every shadow map it falls in. Once built, every part that moves
// with the same node (the body, the steering head, a wheel) and shares a material is merged into one mesh: ~25 draws a bike.
// The rider (v.seat) and the lamps are left alone. Merged shapes are cached, so the next bike of the same make costs no merging.
const baked = new Map();
const B_M = new THREE.Matrix4(), B_I = new THREE.Matrix4();
function prepared(mesh, m) {
  const src = mesh.geometry, g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position.clone()); g.setAttribute('normal', src.attributes.normal.clone());
  g.setAttribute('uv', src.attributes.uv ? src.attributes.uv.clone() : new THREE.Float32BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
  let idx = src.index ? Array.from(src.index.array) : Array.from({ length: src.attributes.position.count }, (_, i) => i);
  if (m.determinant() < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } // a mirrored part keeps its front faces
  g.setIndex(idx); g.applyMatrix4(m); return g;
}
/** Merge the parts of a vehicle built from vehkit pieces ({ group, body, wheels, pivots, lights, seat }); returns v. `make` names its kind. */
export function bake(v, make) {
  const movers = [v.body, ...v.pivots, ...v.wheels], keep = new Set([v.seat, ...(v.lights || [])].filter(Boolean));
  v.group.updateMatrixWorld(true);
  const far = farShape(v, make, keep); // from the separate parts, before they are merged, so the little ones can be left out
  const sets = new Map(); // "mover index|material|shadow" -> { mover, material, meshes }
  const walk = (node, mi) => {
    if (keep.has(node)) return;
    const k = movers.indexOf(node); if (k >= 0) mi = k;
    for (const c of [...node.children]) {
      if (c.isMesh && !c.isSkinnedMesh && !keep.has(c) && c.visible && !c.children.length && mi >= 0) {
        const key = `${mi}|${c.material.uuid}|${c.castShadow ? 1 : 0}${c.receiveShadow ? 1 : 0}`;
        if (!sets.has(key)) sets.set(key, { mi, material: c.material, cast: c.castShadow, receive: c.receiveShadow, meshes: [] });
        sets.get(key).meshes.push(c);
      } else walk(c, mi);
    }
  };
  walk(v.body, 0);
  let n = 0;
  for (const s of sets.values()) {
    if (s.meshes.length < 2) continue;
    const mover = movers[s.mi]; B_I.copy(mover.matrixWorld).invert();
    // the same make with the same parts in the same places gives the same shape: build it once
    const sig = `${make}|${s.mi}|${s.cast}|` + s.meshes.map((m) => m.geometry.uuid + B_M.multiplyMatrices(B_I, m.matrixWorld).elements.map((e) => e.toFixed(4)).join(',')).join(';');
    let geo = baked.get(sig);
    if (!geo) {
      geo = mergeGeometries(s.meshes.map((m) => prepared(m, B_M.multiplyMatrices(B_I, m.matrixWorld))), false);
      if (!geo) continue;
      geo.computeBoundingSphere(); baked.set(sig, geo);
    }
    const merged = new THREE.Mesh(geo, s.material); merged.castShadow = s.cast; merged.receiveShadow = s.receive; mover.add(merged);
    for (const m of s.meshes) m.removeFromParent();
    n += s.meshes.length - 1;
  }
  v.baked = n; // parts saved
  if (far) { // two detail levels: everything but the rider and lamps goes into the near level
    const near = new THREE.Group(), lod = new THREE.LOD(), mesh = new THREE.Mesh(far, farMaterial());
    for (const c of [...v.body.children]) if (!keep.has(c)) near.add(c); // `near` sits where the body is, so nothing moves
    mesh.castShadow = true; lod.addLevel(near, 0); lod.addLevel(mesh, FAR_BIKE, 0.08); v.body.add(lod);
  }
  return v;
}

// ---------------------------------------------------------------- far model
// Past FAR_BIKE metres a bike is one mesh in one material, each part's colour baked into its vertices and the little parts (bolts, spokes, leads)
// left out: 1 draw instead of ~25, and the same again in every shadow map. Wheels and forks stay put at that range; the rider and lamps stay as they are.
// A part is left out when it is thin both ways (a rod, a lead, a bolt): at 32 m a pixel is about 4 cm across. Flat parts (fenders, plates) stay.
const FAR_BIKE = 32, THIN = 0.03, farGeos = new Map(), F_C = new THREE.Color(), F_S = new THREE.Vector3();
let farMat = null;
const farMaterial = () => (farMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.15 }));
function farShape(v, make, keep) {
  B_I.copy(v.body.matrixWorld).invert();
  const parts = [];
  const walk = (node) => {
    if (keep.has(node) || node.visible === false) return;
    if (node.isMesh && !node.isSkinnedMesh) {
      const e = B_M.multiplyMatrices(B_I, node.matrixWorld).elements, g = node.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      g.boundingBox.getSize(F_S).multiply({ x: Math.hypot(e[0], e[1], e[2]), y: Math.hypot(e[4], e[5], e[6]), z: Math.hypot(e[8], e[9], e[10]) });
      const [, mid] = [F_S.x, F_S.y, F_S.z].sort((a, b) => a - b);
      if (mid >= THIN) parts.push({ m: node, matrix: B_M.clone(), colour: node.material.userData.far ?? node.material.color });
    }
    for (const c of node.children) walk(c);
  };
  walk(v.body);
  if (!parts.length) return null;
  const key = make + '|' + parts.map((p) => p.m.geometry.uuid + F_C.copy(p.colour).getHexString() + p.matrix.elements.map((e) => e.toFixed(3)).join(',')).join(';');
  let geo = farGeos.get(key);
  if (!geo) {
    geo = mergeGeometries(parts.map((p) => {
      const g = prepared(p.m, p.matrix), n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) p.colour.toArray(col, i * 3);
      g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
    }), false);
    if (!geo) return null;
    geo.computeBoundingSphere(); farGeos.set(key, geo);
  }
  return geo;
}

// ---------------------------------------------------------------- wheels
let spokeMat = null;
function spokes() {
  if (spokeMat) return spokeMat;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.strokeStyle = '#cfd2d6'; g.lineWidth = 1.6;
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2, b = a + 0.62; g.beginPath(); g.moveTo(128 + Math.cos(a) * 14, 128 + Math.sin(a) * 14); g.lineTo(128 + Math.cos(b) * 118, 128 + Math.sin(b) * 118); g.stroke(); }
  g.lineWidth = 7; g.strokeStyle = '#c4c8cc'; g.beginPath(); g.arc(128, 128, 117, 0, 7); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (spokeMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 }));
}
/** Motorcycle wheel: round tyre, wire spokes, hub and an optional brake disc. Spins about x. */
export function bikeWheel(R, width, { disc = true, white = false, hubW = 0.12 } = {}) {
  const g = new THREE.Group();
  put(g, cache(`bt${R},${width}`, () => {
    const pts = [], n = 12; // a round tyre section
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; pts.push(new THREE.Vector2(R - width * 0.5 + Math.cos(a) * width * 0.5, Math.sin(a) * width * 0.6)); }
    return new THREE.LatheGeometry(pts, 30).rotateZ(Math.PI / 2);
  }), rubber());
  if (white) for (const s of [1, -1]) put(g, cache(`bww${R}`, () => new THREE.RingGeometry(R - width * 0.95, R - width * 0.45, 28).rotateY(Math.PI / 2)), std('#efeadc'), s * (width * 0.32), 0, 0).scale.x = s;
  put(g, cache(`brim${R},${width}`, () => new THREE.TorusGeometry(R - width * 1.0, width * 0.1, 6, 30).rotateY(Math.PI / 2)), chrome(), 0, 0, 0);
  put(g, cache(`bs${R},${width}`, () => new THREE.CircleGeometry(R - width * 1.0, 30).rotateY(Math.PI / 2)), spokes(), 0, 0, 0);
  put(g, tube(0.055, hubW, 'x', 14), chrome(), 0, 0, 0);
  for (const s of [1, -1]) put(g, tube(0.085, 0.012, 'x', 16), chrome(), s * hubW * 0.5, 0, 0);
  if (disc) put(g, cache(`disc${R}`, () => new THREE.RingGeometry(R * 0.42, R * 0.62, 28).rotateY(Math.PI / 2)), std('#8e949a', { roughness: 0.4, metalness: 0.35, emissive: '#16181a', side: THREE.DoubleSide }), 0.04, 0, 0);
  return g;
}
