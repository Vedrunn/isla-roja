// Motorcycles of the 1950s and 60s: a chopper with ape-hanger bars and a Harley-type roadster.
// Each builder returns what the car builders return: { group, body, wheels, pivots, lights, seat }.
// Everything sits inside `body`, so the whole machine (wheels, forks, rider) leans, dives and pops wheelies together.
import * as THREE from 'three';
import { rideDriver } from './humans.js';
import { vintage } from './carkit.js';
import {
  std, chrome, steel, black, lens, amber, tail, leather, cache,
  put, box, ball, tube, torus, rod, pipe, loft, plate, plane, lamp, mirror, bikeWheel, bake,
} from './vehkit.js';

const alu = () => std('#a9aeb3', { roughness: 0.4, metalness: 0.5, emissive: '#1c1e20' });
const casting = () => std('#25272a', { roughness: 0.55, metalness: 0.4 });
const twoSided = (c) => std(c, { roughness: 0.3, metalness: 0.22, side: THREE.DoubleSide });
const side = (f) => { for (const s of [1, -1]) f(s); };

// ================================================================ motorcycles
function fender(parent, R, w, centre, arc, mat, x, y, z) {
  return put(parent, cache(`fnd${R},${w},${centre},${arc}`, () => new THREE.CylinderGeometry(R, R, w, 28, 1, true, centre - arc / 2, arc).rotateZ(Math.PI / 2)), mat, x, y, z);
}
/** 45-degree V-twin: crankcase, finned barrels, heads, rocker boxes, pushrods, plug leads. */
function vtwin(b, y0, z0, k = 1) {
  if (k !== 1) { const g = new THREE.Group(); g.position.set(0, y0, z0); g.scale.setScalar(k); b.add(g); b = g; y0 = z0 = 0; }
  put(b, ball(0.11, 1, 1.15, 1.7), alu(), 0, y0, z0); put(b, box(0.17, 0.2, 0.36), casting(), 0, y0 - 0.1, z0 - 0.06);
  for (const s of [1, -1]) {
    const cyl = new THREE.Group(); cyl.position.set(0, y0 + 0.05, z0 + 0.04 * s); cyl.rotation.x = s * 0.4; b.add(cyl);
    for (let i = 0; i < 7; i++) put(cyl, tube(0.072 - i * 0.0015, 0.016, 'y', 14), i % 2 ? alu() : casting(), 0, 0.07 + i * 0.034, 0);
    put(cyl, tube(0.05, 0.07, 'y', 12), alu(), 0, 0.04, 0); put(cyl, box(0.17, 0.07, 0.15), alu(), 0, 0.34, 0); put(cyl, tube(0.045, 0.2, 'x', 12), chrome(), 0, 0.4, 0);
    for (const x of [0.11, -0.11]) rod(cyl, [x, 0.06, 0.0], [x * 0.85, 0.36, 0.0], 0.008, chrome());
    rod(cyl, [0.0, 0.44, 0.0], [0.05, 0.5, 0.04], 0.006, black());
  }
  put(b, tube(0.1, 0.06, 'x', 16), chrome(), 0.2, y0 + 0.17, z0); put(b, ball(0.08, 0.6, 1, 1), chrome(), 0.24, y0 + 0.17, z0);            // air cleaner
  put(b, tube(0.14, 0.05, 'x', 20), chrome(), 0.13, y0 - 0.04, z0 - 0.2); put(b, ball(0.1, 0.5, 1, 1), chrome(), 0.16, y0 - 0.04, z0 - 0.2); // primary cover
}
const rotY = (gx, gz, a) => [gx * Math.cos(a) + gz * Math.sin(a), -gx * Math.sin(a) + gz * Math.cos(a)];
const flameCache = new Map();
function flames(c1, c2) {
  const key = c1 + c2;
  if (flameCache.has(key)) return flameCache.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = c1; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 9; i++) {
    const y = 8 + i * 14, grad = g.createLinearGradient(0, 0, 256, 0); grad.addColorStop(0, c2); grad.addColorStop(1, '#e8540a');
    g.fillStyle = grad; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(70, y - 18, 120, y + 22, 200 - (i % 3) * 20, y - 6); g.bezierCurveTo(130, y + 6, 70, y + 14, 0, y + 12); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; // flames run along the tank
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.28, metalness: 0.2 }); m.userData.far = new THREE.Color(c1); flameCache.set(key, m); return m; // the far model paints the tank c1
}
function newBike() { const group = new THREE.Group(), body = new THREE.Group(); group.add(body); return { group, body, wheels: [], pivots: [], lights: [] }; }
function bikeWheels(v, { rz, fz, Rr, Rf, rearW, frontW, headY, headZ, white = false }) {
  const b = v.body, rp = new THREE.Group(); rp.position.set(0, Rr, rz); b.add(rp);
  const rs = new THREE.Group(); rp.add(rs); rs.add(bikeWheel(Rr, rearW, { disc: false, white })); v.wheels.push(rs);
  const front = new THREE.Group(); front.position.set(0, headY, headZ); b.add(front); v.pivots.push(front);
  const wy = Rf - headY, wz = fz - headZ, fs = new THREE.Group(); fs.position.set(0, wy, wz); front.add(fs);
  const fsp = new THREE.Group(); fs.add(fsp); fsp.add(bikeWheel(Rf, frontW, { disc: true, white })); v.wheels.push(fsp);
  return { front, wy, wz };
}

// ---------------------------------------------------------------- chopper
export function buildChopper(c1, c2) {
  c1 = vintage(c1); c2 = vintage(c2);
  const v = newBike(), b = v.body, P = twoSided(c1), rz = -0.95, fz = 0.95, Rr = 0.34, Rf = 0.34, headY = 0.98, headZ = fz - 0.55;
  const { front, wy, wz } = bikeWheels(v, { rz, fz, Rr, Rf, rearW: 0.22, frontW: 0.075, headY, headZ });
  // springer front end: two rods per side with coil springs, a very long rake
  const L = Math.hypot(wy, wz), nx = [0, -wz / L, wy / L], tilt = -Math.atan2(wz, -wy);
  side((s) => {
    for (const o of [0.028, -0.028]) rod(front, [0.07 * s, 0.02 + nx[1] * o, nx[2] * o], [0.062 * s, wy + nx[1] * o, wz + nx[2] * o], 0.013, chrome());
    for (let i = 0; i < 9; i++) { const t = 0.1 + i * 0.045; put(front, torus(0.034, 0.008, 'y', Math.PI * 2, 10), chrome(), 0.066 * s, wy * t, wz * t).rotation.x = tilt; }
    rod(front, [0.062 * s, wy * 0.52, wz * 0.52], [0.062 * s, wy * 0.99, wz * 0.99], 0.018, steel());
  });
  put(front, box(0.2, 0.035, 0.09), chrome(), 0, 0.045, 0); put(front, tube(0.03, 0.16, 'x', 10), chrome(), 0, -0.02, 0);
  // ape hangers: rise from the risers, bend out and back; the hands end up above the shoulders
  side((s) => {
    pipe(front, [[0.05, 0.05, 0.0], [0.11, 0.18, -0.02], [0.19, 0.34, -0.05], [0.27, 0.46, -0.1], [0.32, 0.52, -0.19], [0.34, 0.53, -0.3]].map(([x, y, z]) => [x * s, y, z]), 0.016, chrome());
    put(front, tube(0.03, 0.13, 'x', 10), black(), 0.35 * s, 0.53, -0.32);
    rod(front, [0.34 * s, 0.55, -0.33], [0.3 * s, 0.56, -0.17], 0.007, chrome());                                                      // lever
    pipe(front, [[0.33 * s, 0.5, -0.3], [0.2 * s, 0.25, -0.05], [0.02 * s, 0.05, 0.02]], 0.005, black());                              // cable
  });
  put(front, ball(0.09, 1, 1, 0.9), chrome(), 0, -0.1, 0.12); put(front, ball(0.07, 1, 1, 0.5), lens(), 0, -0.1, 0.2); rod(front, [0, 0, 0], [0, -0.1, 0.1], 0.012, chrome());
  // frame: hardtail backbone, down tube, rigid rear triangle
  const fr = steel();
  pipe(b, [[0, 0.92, headZ - 0.04], [0, 0.88, 0.06], [0, 0.68, -0.14], [0, 0.61, -0.5], [0, 0.45, -0.78], [0, Rr, rz]], 0.028, fr);
  pipe(b, [[0, 0.88, headZ - 0.05], [0, 0.55, 0.28], [0, 0.34, 0.1], [0, 0.34, -0.3], [0, 0.4, -0.7]], 0.026, fr);
  side((s) => { pipe(b, [[0.07 * s, 0.34, -0.3], [0.09 * s, 0.34, -0.7], [0.1 * s, Rr, rz]], 0.022, fr); pipe(b, [[0.06 * s, 0.7, -0.52], [0.09 * s, 0.5, -0.8], [0.1 * s, Rr, rz]], 0.02, fr); });
  vtwin(b, 0.43, 0.13, 0.84);                                       // (small enough to stand under the tank, and between a rider's legs)
  // peanut tank with flames, thin solo seat, sissy bar, fender
  put(b, loft([[-0.02, 0.05, 0.9, 1.0, 2.6], [0.06, 0.12, 0.88, 1.06, 2.6], [0.22, 0.145, 0.88, 1.1, 2.8], [0.36, 0.11, 0.9, 1.07], [0.45, 0.05, 0.95, 1.02]]), flames(c1, c2));
  put(b, loft([[-0.68, 0.09, 0.7, 0.76, 3], [-0.5, 0.17, 0.66, 0.78, 3], [-0.2, 0.17, 0.66, 0.78, 3], [-0.02, 0.1, 0.7, 0.76, 3]]), leather('#241a14'));
  fender(b, Rr + 0.03, 0.25, 1.1, 2.1, P, 0, Rr, rz); put(b, box(0.1, 0.05, 0.04), tail(), 0, 0.5, rz - 0.31);
  pipe(b, [[0, 0.55, rz + 0.15], [0, 0.95, rz - 0.04], [0, 1.4, rz - 0.04], [0, 1.52, rz + 0.05]], 0.016, chrome());
  pipe(b, [[-0.17, 1.28, rz - 0.04], [0, 1.32, rz - 0.03], [0.17, 1.28, rz - 0.04]], 0.011, chrome());                                   // sissy bar
  // drag pipes on the right, forward controls, kick stand
  pipe(b, [[-0.19, 0.5, 0.18], [-0.22, 0.4, -0.1], [-0.22, 0.4, -0.7], [-0.2, 0.43, -1.08]], 0.035, chrome());
  pipe(b, [[-0.19, 0.57, 0.04], [-0.24, 0.46, -0.1], [-0.24, 0.46, -0.7], [-0.22, 0.48, -1.1]], 0.03, chrome());
  side((s) => { put(b, box(0.1, 0.03, 0.14), black(), 0.22 * s, 0.3, 0.45); rod(b, [0.1 * s, 0.34, 0.2], [0.22 * s, 0.3, 0.45], 0.012, chrome()); });
  rod(b, [0.1, 0.4, -0.2], [0.22, 0.02, -0.33], 0.014, steel());
  put(b, plane(0.2, 0.1), plate('3 5 1 8'), 0, 0.55, rz - 0.3).rotation.y = Math.PI;
  v.seat = new THREE.Group(); b.add(v.seat);
  rideDriver(v.seat, {
    id: 'chopper', hips: [0, 0.84, -0.15], scale: 1, spine: -0.12, chest: -0.08, head: 0.18, toe: 0.2,
    hands: (a) => [1, -1].map((s) => { const [gx, gz] = rotY(0.35 * s, -0.32, a); return [gx, headY + 0.53, headZ + gz]; }),
    feet: [[0.2, 0.36, 0.45], [-0.2, 0.36, 0.45]],
  });
  return bake(v, 'chopper'); // ~125 parts merged by material into a couple of dozen draw calls
}

// ---------------------------------------------------------------- roadster
export function buildRoadster(c1, c2) {
  c1 = vintage(c1); c2 = vintage(c2);
  const v = newBike(), b = v.body, P = twoSided(c1), C = twoSided(c2), rz = -0.81, fz = 0.81, Rr = 0.37, Rf = 0.35, headY = 1.0, headZ = fz - 0.3;
  const { front, wy, wz } = bikeWheels(v, { rz, fz, Rr, Rf, rearW: 0.16, frontW: 0.12, headY, headZ, white: true });
  side((s) => {   // fork legs with chrome covers, pullback bars, mirrors, indicators
    rod(front, [0.13 * s, 0.03, 0.0], [0.075 * s, wy, wz], 0.03, chrome()); rod(front, [0.1 * s, wy * 0.45, wz * 0.45 + 0.01], [0.075 * s, wy, wz], 0.021, steel());
    pipe(front, [[0.07 * s, 0.07, 0.01], [0.13 * s, 0.2, -0.02], [0.26 * s, 0.25, -0.12], [0.39 * s, 0.19, -0.27], [0.42 * s, 0.17, -0.31]], 0.0135, chrome());
    put(front, tube(0.03, 0.13, 'x', 10), black(), 0.42 * s, 0.17, -0.31);
    rod(front, [0.4 * s, 0.2, -0.33], [0.36 * s, 0.22, -0.18], 0.007, chrome());
    pipe(front, [[0.4 * s, 0.15, -0.27], [0.2 * s, 0.0, 0.02], [0.1 * s, -0.05, 0.1]], 0.005, black());
    put(front, ball(0.045, 1, 1, 1), amber(), 0.18 * s, -0.12, 0.13); mirror(front, 0.42 * s, 0.19, -0.2, s);
    lamp(front, 0.22 * s, -0.06, 0.2, 0.05);
  });
  put(front, box(0.34, 0.035, 0.1), chrome(), 0, 0.05, 0);
  put(front, ball(0.125, 1, 1, 1.0), chrome(), 0, 0.06, 0.2); put(front, torus(0.118, 0.016, 'z'), chrome(), 0, 0.06, 0.31); put(front, ball(0.105, 1, 1, 0.4), lens(), 0, 0.06, 0.31);   // headlight
  fender(front, Rf + 0.05, 0.19, 0.95, 2.6, P, 0, wy, wz); put(front, box(0.2, 0.02, 0.26), chrome(), 0, wy + Rf + 0.09, wz + 0.05);
  put(front, cache('ws', () => new THREE.CylinderGeometry(0.45, 0.45, 0.46, 20, 1, true, -0.6, 1.2)), std('#bcd6e0', { transparent: true, opacity: 0.32, side: THREE.DoubleSide, roughness: 0.05 }), 0, 0.38, -0.36).rotation.x = -0.28;
  // frame, swingarm, shocks
  const fr = casting();
  pipe(b, [[0, 0.92, headZ - 0.04], [0, 0.88, 0.32], [0, 0.72, 0.1], [0, 0.7, -0.25], [0, 0.66, rz + 0.1]], 0.03, fr); pipe(b, [[0, 0.86, headZ - 0.06], [0, 0.5, 0.3], [0, 0.3, 0.1], [0, 0.32, -0.3]], 0.028, fr);
  side((s) => {
    pipe(b, [[0.1 * s, 0.34, -0.3], [0.12 * s, 0.33, -0.6], [0.115 * s, Rr, rz]], 0.024, fr);
    rod(b, [0.17 * s, 0.34, rz + 0.22], [0.19 * s, 0.7, rz + 0.1], 0.02, chrome()); rod(b, [0.17 * s, 0.4, rz + 0.2], [0.185 * s, 0.62, rz + 0.12], 0.034, std('#3a3d41', { metalness: 0.4 }));
  });
  vtwin(b, 0.42, 0.14, 0.88);
  // exhaust: two pipes on the right, long mufflers with flared ends
  for (const [x, y] of [[-0.2, 0.46], [-0.22, 0.3]]) pipe(b, [[x + 0.02, y + 0.1, 0.26], [x - 0.03, y, 0.1], [x - 0.03, y - 0.03, -0.3], [x - 0.04, y - 0.02, -0.5]], 0.03, chrome());
  side((s) => { put(b, tube(0.07, 0.62, 'z', 14, 0.058), chrome(), 0.21 * s, 0.3, -0.72); put(b, tube(0.075, 0.05, 'z', 14, 0.07), chrome(), 0.21 * s, 0.3, -1.06); });
  // tank, console, seat, saddlebags, rear fender, floorboards
  put(b, loft([[0.04, 0.05, 0.86, 0.98, 2.6], [0.14, 0.15, 0.8, 1.06, 2.7], [0.32, 0.18, 0.78, 1.1, 2.8], [0.52, 0.15, 0.82, 1.08], [0.68, 0.07, 0.88, 1.02]]), P);
  put(b, loft([[0.14, 0.04, 1.06, 1.1, 2.6], [0.32, 0.055, 1.095, 1.125, 2.8], [0.52, 0.045, 1.07, 1.1]]), C);                           // stripe along the top
  put(b, tube(0.06, 0.03, 'y', 16), chrome(), 0, 1.11, 0.42); put(b, ball(0.06, 1, 0.3, 1), black(), 0, 1.115, 0.42);
  put(b, ball(0.05, 0.4, 1, 1.2), chrome(), 0.18, 0.96, 0.32); put(b, ball(0.05, 0.4, 1, 1.2), chrome(), -0.18, 0.96, 0.32);
  put(b, loft([[-0.46, 0.1, 0.72, 0.8, 3], [-0.4, 0.17, 0.71, 0.84, 3], [-0.1, 0.2, 0.7, 0.86, 3], [0.15, 0.15, 0.7, 0.81, 3], [0.28, 0.06, 0.73, 0.78, 3]]), leather('#241a14'));
  side((s) => {
    put(b, loft([[-0.28, 0.06, 0.4, 0.62, 3.2, 0, 0.3 * s], [-0.2, 0.09, 0.38, 0.67, 3.4, 0, 0.3 * s], [0.2, 0.09, 0.38, 0.67, 3.4, 0, 0.3 * s], [0.28, 0.06, 0.4, 0.62, 3.2, 0, 0.3 * s]]), leather('#3a2a1e'), 0, 0, rz + 0.1);
    for (const z of [0.02, 0.18]) { put(b, box(0.012, 0.2, 0.025), std('#2a1d14'), 0.385 * s, 0.53, rz + z); put(b, ball(0.014), chrome(), 0.393 * s, 0.57, rz + z); }   // straps and buckles
    put(b, box(0.15, 0.03, 0.38), black(), 0.31 * s, 0.22, 0.18); put(b, box(0.15, 0.012, 0.4), steel(), 0.31 * s, 0.24, 0.18); rod(b, [0.1 * s, 0.34, 0.1], [0.31 * s, 0.22, 0.25], 0.013, chrome());
    pipe(b, [[0.3 * s, 0.62, 0.5], [0.34 * s, 0.4, 0.34], [0.32 * s, 0.22, 0.0]], 0.015, chrome());                                    // crash bar
  });
  fender(b, Rr + 0.05, 0.24, 1.15, 3.0, P, 0, Rr, rz); put(b, box(0.08, 0.05, 0.05), tail(), 0, 0.56, rz - 0.4); put(b, plane(0.2, 0.1), plate('3 5 1 8'), 0, 0.46, rz - 0.4).rotation.y = Math.PI;
  put(b, ball(0.04, 1, 1, 0.8), amber(), 0.22, 0.6, rz - 0.36); put(b, ball(0.04, 1, 1, 0.8), amber(), -0.22, 0.6, rz - 0.36);
  pipe(b, [[0.18, 0.78, rz + 0.1], [0.2, 0.92, rz - 0.15], [-0.2, 0.92, rz - 0.15], [-0.18, 0.78, rz + 0.1]], 0.012, chrome());          // luggage rack
  rod(b, [0.1, 0.4, -0.2], [0.22, 0.02, -0.33], 0.014, steel());                                                                         // kick stand
  v.seat = new THREE.Group(); b.add(v.seat);
  rideDriver(v.seat, {
    id: 'roadster', hips: [0, 0.9, -0.2], scale: 1, spine: 0.28, chest: 0.12, head: -0.3, toe: 0.12,
    hands: (a) => [1, -1].map((s) => { const [gx, gz] = rotY(0.42 * s, -0.31, a); return [gx, headY + 0.17, headZ + gz]; }),
    feet: [[0.31, 0.33, 0.2], [-0.31, 0.33, 0.2]],
  });
  return bake(v, 'roadster');
}
