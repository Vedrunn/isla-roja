// More vehicles in the style of the 1950s and 60s, built from extruded side profiles and a few primitives:
// a small Fiat-type coupé, a VW Samba van, a Ford Econoline pickup, a stake truck, a city bus and two motorcycles
// (a chopper with ape-hanger bars and a Harley-type roadster). Each builder returns the same shape as the
// other car builders: { group, body, wheels, pivots, lights, seat }. Cars face +z, the driver sits on the +x side.
import * as THREE from 'three';
import { driverFigure } from './carkit.js';

const mats = new Map();
const std = (color, o = {}) => { const k = color + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.1, ...o })); return mats.get(k); };
const paint = (c) => std(c, { roughness: 0.32 });
const chrome = () => std('#e6e8ea', { roughness: 0.22, metalness: 0.35, emissive: '#2a2c2e' });
const glass = () => std('#1d2d35', { roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.78 });
const rubber = () => std('#161616', { roughness: 0.9 });
const lens = () => std('#fff6d0', { emissive: '#fff0b0', emissiveIntensity: 0.55 });
const tail = () => std('#a31818', { emissive: '#ff2020', emissiveIntensity: 0.35 });
const geos = new Map();
const cache = (k, f) => { if (!geos.has(k)) geos.set(k, f()); return geos.get(k); };

/** Add a mesh to `parent` at a position with an optional rotation. */
function put(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; parent.add(m); return m;
}
const box = (w, h, d) => cache(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const tube = (r, len, seg = 8) => cache(`t${r},${len},${seg}`, () => new THREE.CylinderGeometry(r, r, len, seg));
const ball = (r) => cache(`s${r}`, () => new THREE.SphereGeometry(r, 12, 8));

/** A body slab from a side profile [[z, y], ...] (z forward), `width` wide, soft edges. */
function slab(profile, width, bevel = 0.035) {
  const key = JSON.stringify([profile, width, bevel]);
  return cache(key, () => {
    const sh = new THREE.Shape(); profile.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.02, width - 2 * bevel), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
    g.translate(0, 0, -(width - 2 * bevel) / 2); g.rotateY(-Math.PI / 2); g.computeVertexNormals(); return g;
  });
}

/** Wheel with tyre, optional whitewall and hubcap; spins about x. */
function wheel(R, width, white = true) {
  const g = new THREE.Group();
  put(g, cache(`ty${R},${width}`, () => new THREE.CylinderGeometry(R, R, width, 20).rotateZ(Math.PI / 2)), rubber(), 0, 0, 0);
  if (white) put(g, cache(`ww${R},${width}`, () => new THREE.CylinderGeometry(R * 0.82, R * 0.82, width + 0.01, 20).rotateZ(Math.PI / 2)), std('#ece8dc'), 0, 0, 0);
  put(g, cache(`hc${R},${width}`, () => new THREE.CylinderGeometry(R * 0.6, R * 0.6, width + 0.025, 16).rotateZ(Math.PI / 2)), chrome(), 0, 0, 0);
  put(g, cache(`hb${R}`, () => new THREE.CylinderGeometry(R * 0.2, R * 0.2, width + 0.045, 8).rotateZ(Math.PI / 2)), std('#b8bcc0'), 0, 0, 0);
  return g;
}
/** Spoked motorcycle wheel: tyre ring and a spoke disc. */
let spokeMat = null;
function spokes() {
  if (spokeMat) return spokeMat;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.clearRect(0, 0, 128, 128);
  g.strokeStyle = '#d8dadc'; g.lineWidth = 1.2;
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, b = a + 0.5; g.beginPath(); g.moveTo(64 + Math.cos(a) * 8, 64 + Math.sin(a) * 8); g.lineTo(64 + Math.cos(b) * 60, 64 + Math.sin(b) * 60); g.stroke(); }
  g.lineWidth = 4; g.strokeStyle = '#c9ccd0'; g.beginPath(); g.arc(64, 64, 59, 0, 7); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (spokeMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, alphaTest: 0.2 }));
}
function bikeWheel(R, width) {
  const g = new THREE.Group();
  put(g, cache(`bt${R},${width}`, () => new THREE.TorusGeometry(R - width * 0.45, width * 0.5, 8, 24).rotateY(Math.PI / 2)), rubber(), 0, 0, 0);
  put(g, cache(`bs${R}`, () => new THREE.CircleGeometry(R - width * 0.4, 24).rotateY(Math.PI / 2)), spokes(), 0, 0, 0);
  put(g, tube(0.06, width + 0.1, 12).clone().rotateZ(Math.PI / 2), chrome(), 0, 0, 0);
  return g;
}
const plate = (text) => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#ecece4'; g.fillRect(0, 0, 128, 64); g.strokeStyle = '#222'; g.lineWidth = 4; g.strokeRect(3, 3, 122, 58);
  g.fillStyle = '#111'; g.font = 'bold 30px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 34, 112);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 });
};

/** Shell of every four-wheeler: group, body, wheel rig. */
function frame() {
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  return { group, body, wheels: [], pivots: [], lights: [] };
}
/** Four (or six) wheels: [x, z] pairs, front ones steer. */
function fit(v, R, width, spots, front, white = true) {
  for (const [x, z] of spots) {
    const pivot = new THREE.Group(); pivot.position.set(x, R, z); v.group.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin); spin.add(wheel(R, width, white));
    v.wheels.push(spin); if (z >= front) v.pivots.push(pivot);
  }
}
const seatOf = (v, x, y, z, hat = false) => { v.seat = driverFigure({ x, y, z, hat }); v.body.add(v.seat); };
const lamp = (b, x, y, z, r = 0.11) => { put(b, ball(r), chrome(), x, y, z); put(b, ball(r * 0.72), lens(), x, y, z + r * 0.35); };

// ---------------------------------------------------------------- Fiat 850 coupé: small, round, rear engine
export function buildFiat(c1) {
  const v = frame(), b = v.body;
  put(b, slab([[-1.80, 0.30], [-1.85, 0.52], [-1.80, 0.80], [-1.45, 0.91], [-0.40, 0.94], [0.40, 0.94], [1.05, 0.85], [1.55, 0.72], [1.83, 0.60], [1.87, 0.45], [1.82, 0.30]], 1.5), paint(c1), 0, 0, 0);
  put(b, slab([[0.34, 0.93], [0.02, 1.27], [-0.82, 1.27], [-1.26, 0.96]], 1.3), glass(), 0, 0, 0);
  put(b, slab([[0.05, 1.26], [-0.86, 1.26], [-0.9, 1.32], [0.0, 1.32]], 1.34), paint(c1), 0, 0, 0);
  for (const x of [0.66, -0.66]) put(b, box(0.04, 0.05, 1.5), chrome(), x, 0.62, -0.2); // trim along the flank
  lamp(b, 0.56, 0.66, 1.76, 0.12); lamp(b, -0.56, 0.66, 1.76, 0.12);
  put(b, box(1.52, 0.07, 0.1), chrome(), 0, 0.36, 1.9); put(b, box(1.5, 0.07, 0.1), chrome(), 0, 0.36, -1.88);
  put(b, box(0.5, 0.03, 0.03), chrome(), 0, 0.72, 1.86); put(b, tube(0.05, 0.03, 12).clone().rotateX(Math.PI / 2), chrome(), 0, 0.72, 1.87);
  put(b, new THREE.PlaneGeometry(0.34, 0.16), plate('35738 SD'), 0, 0.5, 1.895);
  for (const x of [0.62, -0.62]) put(b, box(0.16, 0.1, 0.05), tail(), x, 0.7, -1.86);
  fit(v, 0.29, 0.16, [[0.62, 1.18], [-0.62, 1.18], [0.62, -0.86], [-0.62, -0.86]], 0);
  seatOf(v, 0.36, 0.84, -0.12);
  return v;
}

// ---------------------------------------------------------------- VW Samba: two-tone van with the V on the nose
export function buildKombi(c1, c2) {
  const v = frame(), b = v.body;
  put(b, slab([[-2.12, 0.32], [-2.16, 0.55], [-2.14, 1.05], [1.98, 1.05], [2.12, 0.95], [2.16, 0.6], [2.1, 0.32]], 1.72), paint(c1), 0, 0, 0);
  put(b, slab([[-2.1, 1.05], [-2.08, 1.8], [-1.7, 1.9], [1.5, 1.9], [1.95, 1.78], [2.02, 1.05]], 1.64), glass(), 0, 0, 0);
  put(b, slab([[-2.12, 1.8], [-1.75, 1.94], [1.55, 1.94], [2.06, 1.84], [2.06, 1.74], [-2.12, 1.74]], 1.74), paint(c2), 0, 0, 0);
  for (const z of [1.45, 0.9, 0.3, -0.35, -1.0, -1.6]) for (const x of [0.84, -0.84]) put(b, box(0.05, 0.82, 0.07), paint(c2), x, 1.42, z);
  put(b, box(0.05, 0.8, 0.05), paint(c2), 0, 1.42, 2.0); // the split windscreen
  put(b, box(1.7, 0.3, 0.04), paint(c2), 0, 0.86, 2.15); // upper nose in the second colour
  for (const s of [1, -1]) put(b, box(0.95, 0.05, 0.03), chrome(), 0.48 * s, 0.76, 2.19, 0, 0, -0.55 * s); // the V
  put(b, tube(0.13, 0.03, 16).clone().rotateX(Math.PI / 2), chrome(), 0, 0.84, 2.18);
  for (const s of [1, -1]) { lamp(b, 0.62 * s, 0.62, 2.12, 0.12); put(b, ball(0.05), chrome(), 0.85 * s, 0.85, 2.0); }
  put(b, box(1.8, 0.09, 0.12), chrome(), 0, 0.42, 2.2); put(b, box(1.8, 0.09, 0.12), chrome(), 0, 0.42, -2.2);
  put(b, new THREE.PlaneGeometry(0.46, 0.14), plate('H·VW 251E'), 0, 0.53, 2.265);
  for (const s of [1, -1]) put(b, box(0.1, 0.18, 0.04), tail(), 0.8 * s, 0.82, -2.16);
  for (const s of [1, -1]) put(b, box(0.7, 0.02, 0.012), chrome(), 0.86 * s, 1.05, 0.3).rotation.y = 0; // belt trim
  fit(v, 0.33, 0.18, [[0.78, 1.38], [-0.78, 1.38], [0.78, -1.0], [-0.78, -1.0]], 0);
  seatOf(v, 0.4, 1.18, 1.25, true);
  return v;
}

// ---------------------------------------------------------------- Ford Econoline pickup: cab over the engine, short bed
export function buildEconoline(c1, c2) {
  const v = frame(), b = v.body;
  put(b, slab([[-0.7, 0.38], [-0.7, 1.0], [2.1, 1.0], [2.27, 0.9], [2.3, 0.6], [2.24, 0.38]], 1.78), paint(c1), 0, 0, 0);
  put(b, slab([[-0.7, 1.0], [-0.7, 1.74], [1.3, 1.76], [1.95, 1.02]], 1.7), glass(), 0, 0, 0);
  put(b, slab([[-0.73, 1.72], [1.32, 1.72], [1.4, 1.8], [-0.73, 1.8]], 1.78), paint(c2), 0, 0, 0);
  put(b, box(0.05, 0.75, 0.07), paint(c2), 0.86, 1.38, 1.55); put(b, box(0.05, 0.75, 0.07), paint(c2), -0.86, 1.38, 1.55);
  put(b, box(1.64, 0.06, 0.6), std('#5a4a3a'), 0, 0.66, -1.5); // bed floor
  for (const x of [0.88, -0.88]) put(b, box(0.06, 0.46, 1.7), paint(c1), x, 0.93, -1.5);
  put(b, box(1.78, 0.46, 0.06), paint(c1), 0, 0.93, -2.3); put(b, box(1.78, 0.46, 0.06), paint(c1), 0, 0.93, -0.72);
  for (const x of [0.72, -0.72]) put(b, box(0.24, 0.42, 0.78), paint(c1), x, 0.84, -1.42); // wheel wells
  for (const s of [1, -1]) { // oval grilles with round lights
    put(b, new THREE.SphereGeometry(0.3, 14, 8).scale(1, 0.62, 0.22), chrome(), 0.52 * s, 0.7, 2.28);
    put(b, new THREE.SphereGeometry(0.24, 14, 8).scale(1, 0.5, 0.15), std('#8f9296', { roughness: 0.6 }), 0.52 * s, 0.7, 2.31);
    lamp(b, 0.58 * s, 0.71, 2.32, 0.1);
    put(b, box(0.12, 0.3, 0.06), std('#1c1c1c'), 0.98 * s, 1.35, 1.78); // mirror
  }
  put(b, box(1.9, 0.1, 0.12), paint(c2), 0, 0.38, 2.34); put(b, box(1.9, 0.1, 0.12), paint(c2), 0, 0.38, -2.34);
  put(b, new THREE.PlaneGeometry(0.34, 0.15), plate('7ZQ 214'), 0, 0.55, 2.4);
  for (const s of [1, -1]) put(b, box(0.1, 0.16, 0.04), tail(), 0.8 * s, 0.9, -2.32);
  fit(v, 0.34, 0.2, [[0.84, 1.2], [-0.84, 1.2], [0.84, -1.15], [-0.84, -1.15]], 0);
  seatOf(v, 0.4, 1.12, 0.3, false);
  return v;
}

// ---------------------------------------------------------------- 1950s stake truck: round fenders, wooden bed
export function buildTruck(c1, c2) {
  const v = frame(), b = v.body;
  put(b, slab([[0.9, 0.55], [0.9, 1.35], [2.0, 1.38], [2.7, 1.2], [3.05, 0.95], [3.12, 0.6], [3.0, 0.5]], 1.35), paint(c1), 0, 0, 0);
  for (const s of [1, -1]) put(b, slab([[1.2, 0.5], [1.2, 1.05], [1.8, 1.3], [2.7, 1.12], [3.05, 0.82], [3.05, 0.5]], 0.45), paint(c2), 0.84 * s, 0, 0);
  put(b, slab([[-0.6, 0.7], [-0.6, 2.25], [0.9, 2.3], [1.25, 1.55], [1.3, 0.7]], 1.9), paint(c1), 0, 0, 0);
  put(b, box(1.5, 0.62, 0.05), glass(), 0, 1.95, 1.2).rotation.x = -0.35;
  for (const s of [1, -1]) { put(b, box(0.05, 0.6, 0.95), glass(), 0.96 * s, 1.95, 0.45); put(b, box(0.05, 0.7, 0.05), paint(c1), 0.97 * s, 1.55, -0.45); }
  put(b, box(1.3, 0.5, 0.05), glass(), 0, 1.95, -0.62);
  put(b, box(2.0, 0.12, 2.4), std('#6b4a2a', { roughness: 0.85 }), 0, 0.9, -1.9); // wooden bed
  for (const s of [1, -1]) {
    put(b, box(0.05, 0.1, 2.4), std('#6b4a2a'), 0.99 * s, 1.35, -1.9); put(b, box(0.05, 0.1, 2.4), std('#6b4a2a'), 0.99 * s, 1.75, -1.9);
    for (let z = -3.0; z <= -0.8; z += 0.55) put(b, box(0.07, 0.9, 0.07), std('#5b3d22'), 0.99 * s, 1.3, z);
  }
  put(b, box(2.0, 0.1, 0.05), std('#6b4a2a'), 0, 1.35, -3.12); put(b, box(2.0, 0.1, 0.05), std('#6b4a2a'), 0, 1.75, -3.12);
  put(b, box(0.95, 0.75, 0.06), chrome(), 0, 0.95, 3.1); // grille
  for (const x of [0.62, 0.78, 0.94].map((q) => q - 0.62)) put(b, box(0.02, 0.7, 0.07), std('#303236'), x - 0.15, 0.95, 3.12);
  for (const s of [1, -1]) lamp(b, 0.78 * s, 1.17, 2.94, 0.15);
  put(b, box(2.2, 0.14, 0.14), chrome(), 0, 0.46, 3.18); put(b, box(2.2, 0.14, 0.14), paint(c2), 0, 0.5, -3.2);
  put(b, new THREE.PlaneGeometry(0.4, 0.16), plate('P 372 981'), 0, 0.72, 3.2);
  fit(v, 0.45, 0.28, [[0.96, 2.0], [-0.96, 2.0], [1.02, -1.6], [-1.02, -1.6]], 0, false);
  fit(v, 0.45, 0.28, [[0.7, -1.6], [-0.7, -1.6]], 99, false); // dual rear wheels
  seatOf(v, 0.42, 1.48, 0.3, true);
  return v;
}

// ---------------------------------------------------------------- city bus ("guagua"): rounded, two-tone, big windows
export function buildBus(c1, c2) {
  const v = frame(), b = v.body;
  put(b, slab([[-4.3, 0.45], [-4.35, 0.9], [-4.35, 2.7], [-4.0, 3.0], [3.9, 3.0], [4.25, 2.75], [4.36, 1.9], [4.3, 0.9], [4.2, 0.45]], 2.4), paint(c1), 0, 0, 0);
  for (const s of [1, -1]) {
    put(b, box(0.05, 0.95, 7.6), glass(), 1.21 * s, 2.05, -0.2);
    for (let z = -3.8; z <= 3.4; z += 1.2) put(b, box(0.07, 1.0, 0.07), paint(c1), 1.215 * s, 2.05, z);
    put(b, box(0.06, 0.22, 8.4), paint(c2), 1.21 * s, 1.3, 0); put(b, box(0.06, 0.12, 8.4), paint(c2), 1.21 * s, 0.95, 0);
  }
  put(b, box(2.1, 1.0, 0.05), glass(), 0, 2.15, 4.3).rotation.x = -0.12;
  put(b, box(2.1, 1.0, 0.05), glass(), 0, 2.15, -4.38);
  put(b, box(2.2, 0.28, 0.05), std('#f4e9b8', { emissive: '#f4e9b8', emissiveIntensity: 0.4 }), 0, 2.85, 4.2); // destination sign
  put(b, box(2.38, 0.2, 8.4), paint(c2), 0, 2.95, 0);
  for (const s of [1, -1]) lamp(b, 0.8 * s, 0.9, 4.3, 0.15);
  put(b, box(2.5, 0.16, 0.16), chrome(), 0, 0.5, 4.4); put(b, box(2.5, 0.16, 0.16), chrome(), 0, 0.5, -4.42);
  put(b, new THREE.PlaneGeometry(0.4, 0.16), plate('B 40 118'), 0, 0.78, 4.43);
  for (const s of [1, -1]) put(b, box(0.12, 0.3, 0.04), tail(), 0.9 * s, 1.0, -4.4);
  fit(v, 0.5, 0.3, [[1.0, 2.9], [-1.0, 2.9], [1.0, -1.8], [-1.0, -1.8]], 0);
  seatOf(v, 0.7, 1.7, 3.3, true);
  return v;
}

// ---------------------------------------------------------------- motorcycles
/** Fork tubes from the steering head down to a wheel centre (relative to the head). */
function forks(front, toY, toZ, spread, mat) {
  const len = Math.hypot(toY, toZ), ang = Math.atan2(toZ, toY);
  for (const s of [1, -1]) { const t = put(front, tube(0.026, len, 8), mat, spread * s, toY / 2, toZ / 2); t.rotation.x = ang; }
}
/** A handlebar from a list of [x, y, z] control points (mirrored about x). */
function bars(front, pts, mat = chrome()) {
  for (const s of [1, -1]) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x * s, y, z)));
    put(front, new THREE.TubeGeometry(curve, 16, 0.017, 6), mat, 0, 0, 0);
    const [gx, gy, gz] = pts.at(-1); put(front, tube(0.03, 0.12, 8), std('#161616'), gx * s, gy, gz).rotation.z = Math.PI / 2;
  }
}
function fenderArc(R, width, mat, from = 0.25, span = 1.7) { // an arc over a wheel
  return new THREE.Mesh(new THREE.CylinderGeometry(R, R, width, 20, 1, true, Math.PI / 2 - span / 2, span).rotateZ(Math.PI / 2), mat);
}
function flames() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#8c1010'; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 9; i++) {
    const y = 8 + i * 14, grad = g.createLinearGradient(0, 0, 256, 0); grad.addColorStop(0, '#ffd23a'); grad.addColorStop(1, '#e8540a');
    g.fillStyle = grad; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(70, y - 18, 120, y + 22, 200 - (i % 3) * 20, y - 6); g.bezierCurveTo(130, y + 6, 70, y + 14, 0, y + 12); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function buildBike({ chopper }, c1, c2) {
  const v = { group: new THREE.Group(), body: new THREE.Group(), wheels: [], pivots: [], lights: [] };
  v.group.add(v.body); const b = v.body;
  const wb = chopper ? 2.05 : 1.5, rz = -wb / 2, fz = wb / 2, Rr = chopper ? 0.36 : 0.34, Rf = chopper ? 0.38 : 0.34;
  // rear wheel
  const rp = new THREE.Group(); rp.position.set(0, Rr, rz); v.group.add(rp); const rs = new THREE.Group(); rp.add(rs); rs.add(bikeWheel(Rr, chopper ? 0.2 : 0.12)); v.wheels.push(rs);
  // front end: pivot at the steering head, forks, wheel, bars, lamp
  const headY = chopper ? 1.0 : 0.98, headZ = chopper ? fz - 0.55 : fz - 0.22;
  const front = new THREE.Group(); front.position.set(0, headY, headZ); v.group.add(front); v.pivots.push(front);
  const wy = Rf - headY, wz = fz - headZ;
  forks(front, wy, wz, 0.07, chrome());
  const fs = new THREE.Group(); fs.position.set(0, wy, wz); front.add(fs); const fspin = new THREE.Group(); fs.add(fspin); fspin.add(bikeWheel(Rf, chopper ? 0.1 : 0.12)); v.wheels.push(fspin);
  if (!chopper) { const fa = fenderArc(Rf + 0.04, 0.14, paint(c1), 0, 2.2); fa.position.set(0, wy, wz); front.add(fa); }
  if (chopper) bars(front, [[0.06, 0.04, -0.02], [0.14, 0.32, -0.05], [0.28, 0.62, -0.02], [0.33, 0.84, 0.06], [0.35, 0.9, 0.2]]);
  else bars(front, [[0.06, 0.05, 0.0], [0.2, 0.2, -0.02], [0.36, 0.26, -0.1], [0.39, 0.22, -0.22]]);
  put(front, ball(0.12), chrome(), 0, 0.02, 0.24); put(front, ball(0.085), lens(), 0, 0.02, 0.33);
  // engine, tank, seat, exhaust, frame
  const engineY = 0.5;
  put(b, box(0.22, 0.3, 0.5), chrome(), 0, engineY, 0.05);
  for (const s of [1, -1]) { const cyl = put(b, tube(0.085, 0.3, 10), std('#7c8084', { metalness: 0.3 }), 0, engineY + 0.26, 0.05 + 0.1 * s, 0.5 * s, 0, 0); put(cyl, tube(0.1, 0.05, 10), chrome(), 0, 0.12, 0); }
  put(b, tube(0.13, 0.1, 14).clone().rotateZ(Math.PI / 2), chrome(), 0.16, engineY + 0.2, -0.16);
  put(b, tube(0.03, 1.1, 8).clone().rotateX(Math.PI / 2), std('#2a2c30'), 0, 0.72, (rz + headZ) / 2); // top tube
  put(b, tube(0.025, 0.9, 8).clone().rotateX(Math.PI / 2), std('#2a2c30'), 0, 0.42, (rz + fz) / 2 - 0.1);
  const tankMat = chopper ? new THREE.MeshStandardMaterial({ map: flames(), roughness: 0.3 }) : null;
  if (chopper) put(b, new THREE.SphereGeometry(1, 14, 10).scale(0.16, 0.14, 0.3), tankMat, 0, 0.97, 0.22);
  else {
    put(b, new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.18, 0.16, 0.34), paint(c2), 0, 0.96, 0.2);
    put(b, new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.18, 0.16, 0.34), paint(c1), 0, 0.96, 0.2);
  }
  put(b, new THREE.SphereGeometry(1, 12, 8).scale(chopper ? 0.14 : 0.18, 0.06, chopper ? 0.26 : 0.36), std('#17120e', { roughness: 0.7 }), 0, chopper ? 0.82 : 0.86, chopper ? -0.3 : -0.3); // seat
  if (!chopper) { const ra = fenderArc(Rr + 0.04, 0.16, paint(c1), 0, 2.2); ra.position.set(0, Rr, rz); b.add(ra); put(b, box(0.08, 0.05, 0.04), tail(), 0, 0.5, rz - 0.36); }
  else {
    const ra = fenderArc(Rr + 0.03, 0.2, paint(c1), 0, 1.4); ra.position.set(0, Rr, rz); b.add(ra);
    const sissy = new THREE.CatmullRomCurve3([[0.0, 0.5, rz + 0.1], [0, 0.95, rz - 0.12], [0, 1.35, rz - 0.1], [0, 1.5, rz - 0.06]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    put(b, new THREE.TubeGeometry(sissy, 12, 0.02, 6), chrome(), 0, 0, 0); put(b, box(0.1, 0.05, 0.04), tail(), 0, 0.52, rz - 0.28);
  }
  for (const s of [1, -1]) { // exhaust pipes
    put(b, tube(0.04, wb * 0.95, 8).clone().rotateX(Math.PI / 2), chrome(), 0.2 * s, chopper ? 0.5 : 0.33, -0.06 - (chopper ? 0.05 : 0));
    put(b, tube(0.06, 0.4, 10).clone().rotateX(Math.PI / 2), chrome(), 0.2 * s, chopper ? 0.5 : 0.33, rz - 0.1);
    if (!chopper) put(b, tube(0.02, 0.45, 6), chrome(), 0.18 * s, 0.62, rz + 0.05, 0.25, 0, 0); // rear shocks
  }
  put(b, new THREE.PlaneGeometry(0.2, 0.1), plate('3 5 1 8'), 0, 0.55, rz - (chopper ? 0.34 : 0.42)).rotation.y = Math.PI;
  v.seat = driverFigure({ x: 0, y: chopper ? 1.1 : 1.22, z: chopper ? -0.45 : -0.3, hat: false }); b.add(v.seat);
  return v;
}
export const buildChopper = (c1, c2) => buildBike({ chopper: true }, c1, c2);
export const buildRoadster = (c1, c2) => buildBike({ chopper: false }, c1, c2);
