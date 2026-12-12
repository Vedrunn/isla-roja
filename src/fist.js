// The fist of the fists picture (HUD, weapon wheel, gun shop): a clenched left hand with its shirt cuff, in the same centimetres as the guns.
// The hand is modelled the way the people are (sdf.js): bones and muscles as solids joined smoothly into one skin, meshed with surface nets, so
// the knuckles, the tendons across the back of the hand, the folds between the fingers and the thumb crossing the fingers all come out of one
// continuous surface instead of a pile of capsules. Colour rides on the vertices (blood in the knuckles, veins, liver spots, shadow in the folds);
// the pores and wrinkles come from the skin textures in guntex.js. The knuckles point to +x, the back of the hand is up (+y) and the index
// finger and the thumb are on the +z side, the side the camera looks from.
import * as THREE from 'three';
import { Field, surfaceNets } from './sdf.js';
import { noise3 } from './anatomy.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

// the four fingers: where across the hand they are (z), how thick, the length of the first two bones and how far forward the knuckle is
const FINGERS = [
  { z: 3.0, r: 1.0, a: 3.9, b: 2.5, dx: 0 },       // index
  { z: 1.0, r: 1.05, a: 4.3, b: 2.8, dx: 0.2 },    // middle
  { z: -1.05, r: 0.97, a: 4.0, b: 2.7, dx: 0.05 }, // ring
  { z: -3.0, r: 0.84, a: 3.2, b: 2.1, dx: -0.25 }, // little
];
// every finger is bent three times: the knuckle at the top front, the middle joint at the bottom front, the tip tucked into the palm
for (const f of FINGERS) {
  f.mcp = [2.0 + f.dx, 2.05, f.z];
  f.pip = [f.mcp[0] + 0.28 * f.a, f.mcp[1] - 0.96 * f.a, f.z];
  f.dip = [f.pip[0] - 0.97 * f.b, f.pip[1] - 0.24 * f.b, f.z];
  f.tip = [f.dip[0] - 1.4, f.dip[1] + 0.75, f.z];
}
// the thumb, folded across the front of the first two fingers
const THUMB = { base: [-2.7, -1.1, 3.9], mcp: [1.2, -2.3, 4.1], ip: [3.1, -2.95, 2.6], tip: [3.8, -3.0, 0.5] };
// the veins on the back of the hand, as paths [x, z]
const VEINS = [
  [[1.5, 2.1], [-0.8, 1.5], [-3.0, 1.0], [-5.6, 0.5], [-8.5, 0.2]],
  [[1.3, 0.1], [-1.4, -0.2], [-3.6, -0.9], [-6.2, -1.2], [-9.0, -1.0]],
  [[1.0, -2.0], [-1.6, -1.9], [-4.0, -1.8], [-6.5, -1.9], [-9.2, -2.0]],
];
const veinDist = (x, z) => {
  let best = 9;
  for (const v of VEINS) for (let i = 0; i < v.length - 1; i++) {
    const ax = v[i][0], az = v[i][1], bx = v[i + 1][0] - ax, bz = v[i + 1][1] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - bx * t, z - az - bz * t));
  }
  return best;
};

function handField() {
  const f = new Field();
  // the back of the hand and the two pads at the heel of the palm
  f.ellipsoid(-1.2, 0.5, 0, 3.8, 2.2, 4.2, 0.9);
  f.ellipsoid(-1.5, -0.8, 3.9, 3.1, 1.9, 1.7, 0.8);
  f.ellipsoid(-1.5, -0.6, -3.7, 3.0, 1.8, 1.7, 0.8);
  // the wrist and the forearm, flat from the back to the palm and narrowest at the wrist
  for (let i = 0; i <= 6; i++) { const t = i / 6; f.ellipsoid(-4.2 - 6.2 * t, 0.2 + 0.1 * t, 0, 1.6, 1.85 + 0.95 * t * t + 0.35 * t, 2.95 + 0.75 * t, 0.9); }
  f.sphere(-5.2, -0.3, 3.0, 0.95, 0.6);   // the wrist bone on the thumb side
  f.sphere(-5.3, 0.15, -3.0, 0.95, 0.6);  // and the one on the little finger side
  // the tendons that run from the wrist to every knuckle
  for (const g of FINGERS) f.cone(-5.8, 2.3, g.z * 0.55, g.mcp[0] - 0.3, 2.55, g.z, 0.3, 0.42, 0.45);
  for (const g of FINGERS) {
    const r = g.r * 1.08;
    f.sphere(g.mcp[0], g.mcp[1], g.mcp[2], r * 1.04, 0.4);
    f.cone(...g.mcp, ...g.pip, r, r * 0.93, 0.3);
    f.sphere(g.pip[0], g.pip[1], g.pip[2], r * 1.0, 0.28);
    f.cone(...g.pip, ...g.dip, r * 0.93, r * 0.86, 0.28);
    f.cone(...g.dip, ...g.tip, r * 0.85, r * 0.74, 0.25);
  }
  const T = THUMB;
  f.ellipsoid(-1.4, -1.5, 3.9, 3.2, 1.8, 1.7, 0.7);
  f.cone(...T.base, ...T.mcp, 1.5, 1.3, 0.35);
  f.sphere(...T.mcp, 1.3, 0.3);
  f.cone(...T.mcp, ...T.ip, 1.3, 1.1, 0.18);
  f.sphere(...T.ip, 1.12, 0.15);
  f.cone(...T.ip, ...T.tip, 1.08, 0.98, 0.15);
  return f;
}

/** How much the skin folds in at (x, y, z): rings round the middle joints of the fingers, where the skin wrinkles when they bend. 0..1. */
function creaseAt(x, y, z) {
  let w = 0;
  for (const g of FINGERS) {
    if (Math.abs(z - g.z) > g.r + 0.2) continue;
    const d = Math.hypot(x - g.pip[0], y - g.pip[1], z - g.pip[2]);
    if (d > 1.0 && d < 2.0) for (const R of [1.3, 1.62, 1.94]) { const e = (d - R) / 0.11; if (e > -3 && e < 3) w += Math.exp(-e * e); }
  }
  return Math.min(1, w);
}

/** Smooth a mesh without shrinking it (two passes of Taubin: pull every vertex towards the middle of its neighbours, then push it back a little more). */
function smoothMesh(P, idx, iters = 2) {
  const n = P.length / 3, nb = Array.from({ length: n }, () => []), Q = new Float32Array(P.length);
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = idx[t + k], b = idx[t + ((k + 1) % 3)]; nb[a].push(b); nb[b].push(a); }
  for (let it = 0; it < iters; it++) for (const lam of [0.5, -0.53]) {
    for (let i = 0; i < n; i++) {
      const l = nb[i], m = l.length; if (!m) { Q[i * 3] = P[i * 3]; Q[i * 3 + 1] = P[i * 3 + 1]; Q[i * 3 + 2] = P[i * 3 + 2]; continue; }
      let sx = 0, sy = 0, sz = 0; for (let j = 0; j < m; j++) { const q = l[j] * 3; sx += P[q]; sy += P[q + 1]; sz += P[q + 2]; }
      Q[i * 3] = P[i * 3] + lam * (sx / m - P[i * 3]); Q[i * 3 + 1] = P[i * 3 + 1] + lam * (sy / m - P[i * 3 + 1]); Q[i * 3 + 2] = P[i * 3 + 2] + lam * (sz / m - P[i * 3 + 2]);
    }
    P.set(Q);
  }
}

/** The skin: one mesh with smooth normals, a colour on every vertex and texture coordinates for the skin maps. */
const skinMade = new Map();
/** The skin, modelled once per cell size (0.6 s) and handed out as copies: the fists picture and the hands on the steering wheel (drivearms.js) share it. */
function skinGeometry(h = 0.14) {
  if (!skinMade.has(h)) skinMade.set(h, makeSkin(h));
  return skinMade.get(h).clone();
}
function makeSkin(h) {   // (cells of 1.4 mm: the faceting is far below a pixel at the size of the picture, and the normals are smooth)
  const field = handField(), eval3 = (x, y, z) => field.eval(x, y, z);
  const ox = -10.5, oy = -4.5, oz = -5.9, nx = Math.ceil(16.3 / h), ny = Math.ceil(8.4 / h), nz = Math.ceil(11.9 / h);
  // (the coarse search for the surface trusts the distances, and the ellipsoids overstate them: shrink them so that no cell of the skin is missed)
  const { pos, idx } = surfaceNets((x, y, z) => eval3(x, y, z) * 0.5, ox, oy, oz, nx, ny, nz, h);
  const n = pos.length / 3, P = Float32Array.from(pos), C = new Float32Array(n * 3), UV = new Float32Array(n * 2);
  smoothMesh(P, idx, 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const N = geo.attributes.normal.array;
  // the veins stand out a little and the skin folds in round the joints
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    let d = -0.03 * creaseAt(x, y, z);
    if (y > 1.2) { const dv = veinDist(x, z); if (dv < 0.8) d += 0.06 * Math.exp(-((dv / 0.28) ** 2)) * clamp((y - 1.2) * 2, 0, 1); }
    P[i * 3] += N[i * 3] * d; P[i * 3 + 1] += N[i * 3 + 1] * d; P[i * 3 + 2] += N[i * 3 + 2] * d;
  }
  geo.computeVertexNormals();
  const base = [1, 1, 1];
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx_ = N[i * 3], ny_ = N[i * 3 + 1], nz_ = N[i * 3 + 2];
    // shadow in the folds: how much of the space just above the skin is free
    let k = lerp(0.4, 1, Math.pow(clamp(eval3(x + nx_ * 0.6, y + ny_ * 0.6, z + nz_ * 0.6) / 0.6, 0, 1), 0.8)) * (1 - 0.22 * creaseAt(x, y, z));
    let r = 1, g = 1, b = 1;
    // blood in the skin round the knuckles, which go pale where the skin is stretched over the bone
    for (const fg of FINGERS) for (const [c, rad] of [[fg.mcp, fg.r], [fg.pip, fg.r]]) {
      const d = Math.hypot(x - c[0], y - c[1], z - c[2]), t = Math.exp(-((d / (rad * 1.5)) ** 2));
      if (t > 0.02) { r *= lerp(1, 1.03, t); g *= lerp(1, 0.84, t); b *= lerp(1, 0.82, t); if (d < rad * 0.7 && nx_ + ny_ > 0.3) { g *= 1.05; b *= 1.07; } }
    }
    // veins, bluish and a little darker; liver spots
    if (y > 1.3) { const dv = veinDist(x, z), t = Math.exp(-((dv / 0.3) ** 2)) * clamp((y - 1.3) * 2.5, 0, 1); r *= lerp(1, 0.8, t); g *= lerp(1, 0.9, t); b *= lerp(1, 0.97, t); }
    const sp = noise3(x * 0.7 + 9, y * 0.7, z * 0.7);
    if (sp > 0.72) { const t = clamp((sp - 0.72) * 9, 0, 1) * 0.5; r *= lerp(1, 0.84, t); g *= lerp(1, 0.74, t); b *= lerp(1, 0.64, t); }
    // the hand tans darker than the wrist
    const tone = 0.66 + 0.12 * noise3(x * 0.35, y * 0.35, z * 0.35 + 4);
    C[i * 3] = base[0] * r * k * tone; C[i * 3 + 1] = base[1] * g * k * tone; C[i * 3 + 2] = base[2] * b * k * tone;
    // the skin maps are laid on from whichever side the surface faces (a stochastic texture hides the seams)
    const ax = Math.abs(nx_), ay = Math.abs(ny_), az = Math.abs(nz_), s = 0.22;
    if (ax >= ay && ax >= az) { UV[i * 2] = z * s; UV[i * 2 + 1] = y * s; } else if (ay >= az) { UV[i * 2] = x * s; UV[i * 2 + 1] = z * s; } else { UV[i * 2] = x * s; UV[i * 2 + 1] = y * s; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  return geo;
}

/** A tube round the x axis, elliptical, with folds: `shape(x, t)` gives [radius y, radius z, fold] along it. */
function sleeve(x0, x1, shape, rows = 48, cols = 120, dark = 1) {
  const P = [], C = [], UV = [], I = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, x = lerp(x0, x1, t);
    for (let j = 0; j <= cols; j++) {
      const a = (j / cols) * Math.PI * 2, [ry, rz, fold, dx = 0] = shape(x, t, a), s = 1 + fold;
      P.push(x + dx, ry * s * Math.sin(a), rz * s * Math.cos(a));
      const c = dark * clamp(0.9 + fold * 1.6, 0.5, 1.08); C.push(c, c, c);
      UV.push((a / (Math.PI * 2)) * (rz + ry) * Math.PI * 0.156, x * 0.156);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.setIndex(I); geo.computeVertexNormals();
  const nrm = geo.attributes.normal; // the seam where the tube closes
  for (let i = 0; i <= rows; i++) {
    const a = i * (cols + 1), b = a + cols, x = nrm.getX(a) + nrm.getX(b), y = nrm.getY(a) + nrm.getY(b), z = nrm.getZ(a) + nrm.getZ(b), l = Math.hypot(x, y, z) || 1;
    nrm.setXYZ(a, x / l, y / l, z / l); nrm.setXYZ(b, x / l, y / l, z / l);
  }
  return geo;
}

/** The skin of the fist, the shirt cuff and the sleeve behind it, as meshes in the gun materials `M` (skin, cloth). */
export function buildFist(M) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(skinGeometry(), M.skin));
  const X0 = -9.9, X1 = -13.9, X2 = -18.6;
  // the turned-back cuff: a rolled lip at the front edge, a line of stitching and a few soft creases
  const cuff = (x, t, a) => {
    const lip = 0.05 * Math.exp(-(((x - X0) / 0.3) ** 2)), seam = -0.022 * Math.exp(-(((x - (X0 - 0.5)) / 0.08) ** 2)), seam2 = -0.02 * Math.exp(-(((x - X1) / 0.08) ** 2));
    const crease = 0.018 * Math.sin(a * 3 + x * 0.7) + 0.012 * Math.sin(a * 7 - x * 1.3);
    return [3.3, 3.9, lip + seam + seam2 + crease];
  };
  g.add(new THREE.Mesh(sleeve(X0, X1, cuff, 40, 120), M.cloth));
  g.add(new THREE.Mesh(sleeve(X0 + 0.02, X0 - 1.6, (x, t, a) => [3.17, 3.77, 0], 4, 60, 0.3), M.cloth)); // the dark inside of the cuff, where it stands off the wrist
  // the loose sleeve above it: it widens, with deep folds that hang from the cuff, and a slightly uneven hem
  const loose = (x, t, a) => {
    const u = clamp((X1 - x) / (X1 - X2), 0, 1), amp = lerp(0.03, 0.1, u), fold = amp * (Math.sin(a * 5 + 1.2 + u * 1.5) + 0.55 * Math.sin(a * 9 - u * 2.2) + 0.25 * Math.sin(a * 13 + u * 3));
    return [lerp(3.3, 4.3, u) * 0.985, lerp(3.9, 4.9, u) * 0.985, fold, 0.5 * u * Math.sin(a * 2 + 0.6) + 0.18 * u * Math.sin(a * 5)];
  };
  g.add(new THREE.Mesh(sleeve(X1 + 0.5, X2, loose, 38, 140), M.cloth));   // (it starts inside the cuff, so that no crack shows between them)
  return g;
}
