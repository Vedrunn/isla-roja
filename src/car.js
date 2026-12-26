// Cars: engine + gearbox + tyre model, per-model specs and meshes, circle collisions.
import * as THREE from 'three';
import { DRIVE } from './config.js';
import { circleContacts } from './world.js';
import { hitTree } from './foliage.js';
import { LAMP_HITS, LAMP_DOWN } from './lamps.js';
import { SIGN_HITS, SIGN_DOWN } from './roadsigns.js';
import { ground } from './ground.js';
import { clamp, damp } from './util.js';
import { seatDriver } from './humans.js';
import { buildTaxi, buildCabrio } from './taxi.js';
import { buildCoupe, buildSedan } from './classics.js';
import { buildChevy } from './sedans1970.js';
import { buildVolga } from './imported1970.js';
import { buildMuscle } from './muscle.js';
import { buildCruiser } from './cruiser.js';
import { buildChopper, buildRoadster } from './vehicles.js';
import { useDoor, cabinView } from './carkit.js';
import { SINK, makeFlattenable, findTyre } from './tyreflat.js';
import { forget } from './viewcull.js';
import { buildVehicle, haveVehicle, setVehicleGlow } from './vehmodels.js';
import { surface } from './fx.js';
import { Suspension } from './suspension.js';
import { Damage } from './cardamage.js';

// ---------------------------------------------------------------- models
// torque in Nm, mass in kg, top = speed (m/s) at redline in top gear → final drive is derived.
export const MODELS = {
  taxi:    { label: 'HAVANA TAXI', len: 5.5, wid: 2.0, mass: 1600, torque: 360, redline: 4800, ratios: [2.94, 1.68, 1.0], top: 45, wheelR: 0.36, wheelbase: 3.0, brake: 8.5, latMax: 8.5, grip: 7.5, cda: 1.1,
             colors: [['#ffe606', '#101316']] },
  sedan:   { label: "'57 SEDAN", len: 5.4, wid: 2.0, mass: 1600, torque: 360, redline: 4800, ratios: [2.94, 1.68, 1.0], top: 45, wheelR: 0.36, wheelbase: 3.0, brake: 8.5, latMax: 8.5, grip: 7.5, cda: 1.1,
             colors: [['#3fa7a0', '#efe8d8'], ['#d9566b', '#f1ead8'], ['#e8c35a', '#f1ead8'], ['#6f9fd1', '#f1ead8'], ['#232325', '#c9c2b0'], ['#b33a2e', '#efe8d8'], ['#4d7a4a', '#efe8d8']] },
  coupe:   { label: "'55 COUPÉ", len: 5.4, wid: 2.0, mass: 1500, torque: 380, redline: 5000, ratios: [2.94, 1.68, 1.0], top: 48, wheelR: 0.36, wheelbase: 2.9, brake: 8.5, latMax: 9, grip: 8, cda: 1.0,
             colors: [['#e88aa0', '#f4ecdc'], ['#8fd0b8', '#f4ecdc'], ['#f08a3c', '#f4ecdc'], ['#a31f34', '#f4ecdc'], ['#f2e6c9', '#2c2c30'], ['#2a4f8f', '#e9eef2']] },
  cabrio:  { label: "'57 CONVERTIBLE", len: 5.4, wid: 2.0, mass: 1620, torque: 370, redline: 4900, ratios: [2.94, 1.68, 1.0], top: 46, wheelR: 0.36, wheelbase: 3.0, brake: 8.5, latMax: 8.5, grip: 7.5, cda: 1.15,
             colors: [['#c8102e', '#f4ecdc'], ['#1f9e96', '#f4ecdc'], ['#e8789a', '#f4ecdc'], ['#2f64b0', '#f4ecdc'], ['#f1ead8', '#b3202a'], ['#17181b', '#c8102e'], ['#6fc09a', '#f4ecdc'], ['#ee7424', '#f4ecdc']] },
  muscle:  { label: "'69 MUSCLE CAR", len: 5.0, wid: 1.98, mass: 1550, torque: 500, redline: 5800, ratios: [2.66, 1.78, 1.3, 1.0], top: 55, wheelR: 0.36, wheelbase: 2.85, brake: 9, latMax: 9.5, grip: 8, cda: 0.9,
             colors: [['#e8601c', '#141414'], ['#b3141f', '#f2f0ea'], ['#1b4f9c', '#f2f0ea'], ['#17181a', '#c8102e'], ['#2f5d3a', '#141414'], ['#f2b90f', '#141414'], ['#5b2a86', '#f2f0ea'], ['#cfd3d6', '#141414']] },
  soviet:  { label: 'SOVIET SEDAN', len: 4.6, wid: 1.85, mass: 1450, torque: 190, redline: 5200, ratios: [3.5, 2.26, 1.45, 1.0], top: 36, wheelR: 0.34, brake: 8.5, latMax: 8.5, grip: 8, cda: 1.0,
             colors: [['#8a9a7b', '#8a9a7b'], ['#c7c3b5', '#c7c3b5'], ['#5d7b93', '#5d7b93'], ['#9b3b2e', '#9b3b2e'], ['#e3d8b8', '#e3d8b8']] },
  compact: { label: 'COMPACT', len: 3.7, wid: 1.6, mass: 850, torque: 85, redline: 5600, ratios: [3.8, 2.1, 1.36, 1.0], top: 33, wheelR: 0.3, brake: 9, latMax: 9, grip: 8.5, cda: 0.8,
             colors: [['#e6d36a', '#e6d36a'], ['#7db3c9', '#7db3c9'], ['#d0473b', '#d0473b'], ['#f0ece0', '#f0ece0']] },
  pickup:  { label: 'PICKUP', len: 5.0, wid: 2.0, mass: 1750, torque: 320, redline: 4200, ratios: [2.9, 1.7, 1.0], top: 37, wheelR: 0.38, brake: 8, latMax: 8, grip: 7.5, cda: 1.3,
             colors: [['#6e8f5a', '#6e8f5a'], ['#a8442c', '#a8442c'], ['#4f6f8f', '#4f6f8f'], ['#d8c9a3', '#d8c9a3']] },
  // the saloons of 1970: the Volga is a downloaded model (imported1970.js; its paints are the copies of its texture), the Chevrolet is sedans1970.js
  volga:   { label: 'VOLGA GAZ-21', len: 4.81, wid: 1.8, mass: 1460, torque: 170, redline: 4800, ratios: [3.5, 2.26, 1.45, 1.0], top: 36, wheelR: 0.364, wheelbase: 2.67, brake: 7.8, latMax: 8, grip: 7.5, cda: 1.0,
             colors: [['#7c1517', '#c9b48c'], ['#1b1d21', '#1b1d21'], ['#3a7590', '#ded8c4'], ['#41614a', '#d8cdae']] },
  chevy:   { label: "'53 CHEVROLET", len: 4.98, wid: 1.91, mass: 1540, torque: 280, redline: 4200, ratios: [2.94, 1.68, 1.0], top: 40, wheelR: 0.36, wheelbase: 2.92, brake: 8, latMax: 8, grip: 7.2, cda: 1.15,
             colors: [['#6fb1c9', '#f1ede0'], ['#2f6b52', '#f1ede0'], ['#b3202a', '#f1ead8'], ['#8fd0b8', '#f4ecdc'], ['#17181b', '#17181b'], ['#e3b44a', '#f4ecdc'], ['#31496f', '#aeb4b8']] },
  jeep:    { label: 'KAISER M715', len: 5.45, wid: 2.1, mass: 2600, torque: 300, redline: 4200, ratios: [3.4, 1.9, 1.0], top: 31, wheelR: 0.5, wheelbase: 3.38, brake: 8, latMax: 7, grip: 7.5, cda: 1.8, lampY: 1.15,
             colors: [['#565c42', '#565c42']] },
  bus:     { label: 'GUAGUA', len: 10.5, wid: 2.5, mass: 9000, torque: 420, redline: 2800, ratios: [5.5, 3.1, 1.8, 1.0], top: 22, wheelR: 0.5, brake: 5.5, latMax: 4.5, grip: 5, cda: 6,
             colors: [['#c8102e', '#efe3c6'], ['#2f6f9a', '#efe3c6'], ['#e0a32e', '#efe3c6']] },
  police:  { label: 'PATROL SEDAN', len: 5.4, wid: 2.0, mass: 1650, torque: 330, redline: 4900, ratios: [2.94, 1.68, 1.0], top: 44, wheelR: 0.36, wheelbase: 3.0, brake: 9, latMax: 9, grip: 8.5, cda: 1.1,
             colors: [['#f1efe8', '#1f4f9a'], ['#16171a', '#16171a'], ['#16171a', '#f1efe8']] },   // white and blue, all black, black and white (a patrol car gets one of them)
  tank:    { label: 'AMX-30 TANK', len: 6.6, wid: 3.1, mass: 36000, torque: 2800, redline: 2400, ratios: [4.5, 2.4, 1.2], top: 17, wheelR: 0.38, wheelbase: 4.0, brake: 9, latMax: 6, grip: 12, cda: 6,
             tracked: true, slipRpm: 900, pivot: 0.95, track: 1.255, yawResp: 3.2,
             colors: [['#58693a', '#2e3f25']] },
  chopper: { label: 'CHOPPER', bike: true, len: 2.5, wid: 0.8, mass: 330, torque: 110, redline: 6500, ratios: [3.2, 2.1, 1.5, 1.0], top: 38, wheelR: 0.36, wheelbase: 1.9, brake: 9, latMax: 11, grip: 9, cda: 0.5, yawResp: 8, steerRate: 1.15, steerLow: 0.62, steerHigh: 0.06,
             colors: [['#8c1010', '#ffd23a']] },
  roadster: { label: 'ROADSTER', bike: true, len: 2.2, wid: 0.8, mass: 280, torque: 95, redline: 6800, ratios: [3.2, 2.1, 1.5, 1.0], top: 42, wheelR: 0.34, wheelbase: 1.62, brake: 9, latMax: 11, grip: 9, cda: 0.45, yawResp: 9, steerRate: 1.2, steerLow: 0.6, steerHigh: 0.07,
             colors: [['#2a6db0', '#f0eadb'], ['#b0201a', '#f0eadb'], ['#2f6a4a', '#e8e2cf'], ['#17181a', '#d8d3c4']] },};
// Regular cars have five forward gears and muscle cars six. Buses and trucks keep their own.
const FIVE = [2.94, 2.05, 1.55, 1.22, 1.0], FIVE_SHORT = [3.6, 2.45, 1.75, 1.3, 1.0], SIX = [2.94, 2.12, 1.62, 1.28, 1.0, 0.82];
for (const [key, s] of Object.entries(MODELS)) {
  if (key === 'bus' || key === 'truck' || key === 'armytruck' || key === 'tank') continue;
  if (s.muscle || /muscle/i.test(`${key} ${s.label}`)) { if (s.ratios.length !== 6) s.ratios = SIX; }
  else if (s.ratios.length < 5) s.ratios = s.ratios[0] > 3.2 ? FIVE_SHORT : FIVE;
}
// The trucks are the Kaiser M715 too (the army's, and the cargo truck): the same body and the same numbers as the jeep, so they are as big as the model.
MODELS.armytruck = { ...MODELS.jeep, label: 'ARMY TRUCK', colors: [['#4a5a2c', '#5b6b36']] };
MODELS.truck = { ...MODELS.jeep, label: 'CARGO TRUCK', colors: [['#596037', '#7a7650']] };
for (const s of Object.values(MODELS)) {
  s.idle = 800;
  s.reverse = s.ratios[0] * 1.1;
  s.final = ((s.redline * Math.PI) / 30) * s.wheelR / (s.top * s.ratios.at(-1));
  s.wheelbase ??= s.len * 0.6;
  s.r = s.wid / 2;
  const n = Math.max(2, Math.round(s.len / 2));
  s.offs = Array.from({ length: n }, (_, i) => -(s.len / 2 - s.r) + (i * (s.len - 2 * s.r)) / (n - 1));
}
export const TRAFFIC_MIX = [['sedan', 22], ['coupe', 18], ['cabrio', 18], ['muscle', 14], ['taxi', 10], ['volga', 12], ['chevy', 16], ['roadster', 6], ['chopper', 4]];
export function randomModel() {
  let t = Math.random() * TRAFFIC_MIX.reduce((sum, [, w]) => sum + w, 0);
  for (const [m, w] of TRAFFIC_MIX) if ((t -= w) < 0) return m;
  return 'sedan';
}
const torqueCurve = (x) => clamp(1 - 2.2 * (x - 0.55) ** 2, 0.55, 1);

// ---------------------------------------------------------------- meshes
const mats = new Map();
const mat = (color, o = {}) => {
  const k = color + JSON.stringify(o);
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.15, ...o }));
  return mats.get(k);
};
/** The glow of a car's lamps at night: soft additive halos at the head and tail lamps of a car that is being driven (opacity follows the night, see setCarGlow). */
let HALO = null;
function halos() {
  if (HALO) return HALO;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.22, 'rgba(255,255,255,0.5)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(c), mk = (color) => new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false });
  return (HALO = { head: mk('#fff0c4'), tail: mk('#ff2412') });
}
/** After dark the simple cars' headlights and tail lamps glow brighter. k is 0 by day, 1 at night. */
export function setCarGlow(k) {
  setVehicleGlow(k);
  { const h = halos(); h.head.opacity = 0.7 * k; h.tail.opacity = 0.5 * k; h.head.visible = h.tail.visible = k > 0.02; }
  for (const [key, m] of mats) { // the lamps are the materials made by lightsFB() below
    if (key.startsWith('#fff6d0')) m.emissiveIntensity = 0.7 + 2.3 * k; else if (key.startsWith('#9e1b1b')) m.emissiveIntensity = 0.5 + 1.0 * k;
  }
}
const GLASS = () => mat('#22323a', { roughness: 0.15, metalness: 0.4 });
const CHROME = () => mat('#e2e2da', { metalness: 0.95, roughness: 0.2 });
const geos = new Map();
/** Box whose top face is scaled (tx, tz) and shifted (sz) — gives slanted screens and rounded-ish roofs. */
function taper(tx = 1, tz = 1, sz = 0) {
  const k = `${tx},${tz},${sz}`;
  if (geos.has(k)) return geos.get(k);
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * tx); p.setZ(i, p.getZ(i) * tz + sz); }
  g.computeVertexNormals(); geos.set(k, g); return g;
}
function part(parent, w, h, d, x, y, z, material, geo = taper()) {
  const m = new THREE.Mesh(geo, material);
  m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = true;
  parent.add(m); return m;
}
const WHEEL = new THREE.CylinderGeometry(1, 1, 1, 14).rotateZ(Math.PI / 2);

function lightsFB(b, s, y, wFrac = 0.33) {
  const hx = s.wid * wFrac, fz = s.len / 2 + 0.01;
  for (const x of [hx, -hx]) {
    part(b, 0.3, 0.2, 0.06, x, y, fz, mat('#fff6d0', { emissive: '#fff0b0', emissiveIntensity: 0.7 }));
    part(b, 0.25, 0.16, 0.06, x, y, -fz, mat('#9e1b1b', { emissive: '#ff2020', emissiveIntensity: 0.5 }));
  }
}

const BUILD = {
  soviet(b, s, c1) {
    part(b, s.wid, 0.72, s.len, 0, 0.72, 0, mat(c1));
    part(b, 1.66, 0.6, 2.1, 0, 1.38, -0.15, GLASS(), taper(0.92, 0.78));
    part(b, 1.55, 0.07, 1.65, 0, 1.71, -0.15, mat(c1));
    part(b, s.wid + 0.05, 0.12, 0.16, 0, 0.42, s.len / 2, CHROME()); part(b, s.wid + 0.05, 0.12, 0.16, 0, 0.42, -s.len / 2, CHROME());
    lightsFB(b, s, 0.82);
  },
  compact(b, s, c1) {
    part(b, s.wid, 0.62, s.len, 0, 0.62, 0, mat(c1), taper(0.96, 0.95));
    part(b, 1.46, 0.62, 2.0, 0, 1.23, -0.1, GLASS(), taper(0.88, 0.7));
    part(b, 1.3, 0.07, 1.45, 0, 1.56, -0.12, mat(c1));
    lightsFB(b, s, 0.72);
  },
  pickup(b, s, c1) {
    part(b, s.wid, 0.7, s.len, 0, 0.75, 0, mat(c1));
    part(b, 1.8, 0.7, 1.5, 0, 1.45, 0.75, GLASS(), taper(0.9, 0.75));
    part(b, 1.65, 0.07, 1.15, 0, 1.82, 0.72, mat(c1));
    for (const x of [0.93, -0.93]) part(b, 0.1, 0.4, 2.3, x, 1.3, -1.3, mat(c1));
    part(b, s.wid, 0.4, 0.1, 0, 1.3, -s.len / 2 + 0.05, mat(c1));
    part(b, 1.7, 0.3, 0.6, 0, 1.25, -0.9, mat('#8b6a43'));                                 // load
    part(b, s.wid + 0.08, 0.18, 0.2, 0, 0.45, s.len / 2, CHROME());
    lightsFB(b, s, 0.85);
  },
  jeep(b, s, c1) {
    part(b, s.wid, 0.7, s.len, 0, 0.8, 0, mat(c1));
    part(b, 1.7, 0.5, 0.06, 0, 1.4, 0.4, GLASS());                                          // windscreen
    part(b, 1.7, 0.06, 0.06, 0, 1.65, 0.4, mat(c1));
    for (const x of [0.82, -0.82]) part(b, 0.06, 0.7, 0.06, x, 1.5, -1.0, mat('#2b2b2b'));
    part(b, 1.7, 0.06, 0.06, 0, 1.85, -1.0, mat('#2b2b2b'));
    const sp = new THREE.Mesh(WHEEL, mat('#1a1a1a')); sp.scale.set(0.22, 0.38, 0.38); sp.rotation.y = Math.PI / 2; sp.position.set(0, 1.0, -s.len / 2 - 0.12); b.add(sp);
    lightsFB(b, s, 0.95, 0.3);
  },
  bus(b, s, c1, c2) {
    part(b, s.wid, 1.3, s.len, 0, 1.25, 0, mat(c1));
    part(b, s.wid + 0.02, 0.85, s.len - 0.6, 0, 2.3, -0.1, GLASS());
    part(b, s.wid, 0.35, s.len, 0, 2.9, 0, mat(c2), taper(0.94, 0.98));
    part(b, s.wid - 0.2, 0.9, 0.05, 0, 2.2, s.len / 2 + 0.01, GLASS());
    part(b, s.wid + 0.04, 0.14, s.len + 0.04, 0, 1.4, 0, mat(c2));
    lightsFB(b, s, 0.95, 0.36);
  },
  truck(b, s, c1, c2) {
    part(b, s.wid, 1.4, 2.2, 0, 1.55, s.len / 2 - 1.1, mat(c1));
    part(b, s.wid - 0.1, 0.6, 0.05, 0, 1.95, s.len / 2 + 0.01, GLASS());
    part(b, s.wid - 0.3, 0.3, 0.8, 0, 0.75, s.len / 2 - 0.3, mat('#2b2b2b'));
    part(b, s.wid, 0.25, s.len - 2.4, 0, 1.0, -1.1, mat('#3a3a3a'));
    part(b, s.wid, 2.1, s.len - 2.5, 0, 2.15, -1.15, mat(c2), taper(0.97, 0.99));          // canvas cargo
    lightsFB(b, s, 1.0, 0.38);
  },
  armytruck(b, s, c1, c2) { BUILD.truck(b, s, c1, c2); },
  tank(b, s, c1, c2) {
    const track = mat('#2a2a26', { roughness: 0.9 });
    for (const x of [1.25, -1.25]) {
      part(b, 0.75, 0.9, s.len, x, 0.65, 0, track);                              // track
      part(b, 0.85, 0.12, s.len * 0.96, x, 1.18, 0, mat(c2));                    // mudguard
    }
    part(b, 2.3, 0.9, s.len - 0.5, 0, 1.0, 0, mat(c1), taper(0.9, 0.86));        // hull
    const turret = new THREE.Group(); turret.position.set(0, 1.5, -0.2); b.add(turret);
    part(turret, 2.2, 0.85, 2.8, 0, 0.42, 0, mat(c1), taper(0.84, 0.72));
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.8, 10).rotateX(Math.PI / 2), mat('#2e3128'));
    gun.position.set(0, 0.5, 3.0); gun.castShadow = true; turret.add(gun);
    part(turret, 0.7, 0.3, 0.7, 0.55, 0.95, -0.5, mat(c2));
    b.userData.turret = turret;
  },
};

const DETAILED = { chopper: buildChopper, roadster: buildRoadster, taxi: buildTaxi, cabrio: buildCabrio, sedan: buildSedan, coupe: buildCoupe, muscle: buildMuscle, police: buildCruiser,
  volga: buildVolga, chevy: buildChevy };

// The driver's door of each detailed model, in car coordinates (+x is the driver's side): it is cut out of the close-up mesh between the front edge zf
// (the hinge) and the rear edge zr, from the sill y0 to the roof line, and swings up to `max` radians. Bikes and the box-built cars have none.
const DOORS = {
  sedan: { x0: 0.5, zf: 0.92, zr: -0.3, y0: 0.4, top: 1.45, max: 1.2 },
  coupe: { x0: 0.5, zf: 0.87, zr: -0.455, y0: 0.36, top: 1.38, max: 1.05 },
  cabrio: { x0: 0.5, zf: 0.88, zr: -0.44, y0: 0.36, top: 1.3, max: 1.1 },
  taxi: { x0: 0.5, zf: 0.88, zr: -0.44, y0: 0.36, top: 1.3, max: 1.1 },
  muscle: { x0: 0.5, zf: 0.67, zr: -0.49, y0: 0.33, top: 1.2, max: 1.0 },
  police: { x0: 0.5, zf: 0.92, zr: -0.3, y0: 0.4, top: 1.45, max: 1.2 },   // (the patrol car is the '57 sedan: cruiser.js)
  volga: { x0: 0.65, zf: 0.8, zr: -0.12, y0: 0.45, top: 1.58, max: 1.1 },   // (the saloons' doors, read off their side views)
  chevy: { x0: 0.6, zf: 0.93, zr: -0.125, y0: 0.33, top: 1.58, max: 1.1 },
};

const BLENDER = new Set(['tank', 'jeep', 'armytruck', 'truck']);   // (the tank is the AMX-30; the jeep and both trucks are the M715)
function buildMesh(model, s, c1, c2) {
  if (BLENDER.has(model) && haveVehicle(model === 'tank' ? 'amx30' : 'm715')) { const v = buildVehicle(model, s); if (v) return v; }   // the Blender models (vehmodels.js)
  if (DETAILED[model]) { useDoor(DOORS[model] || null); return DETAILED[model](c1, c2); }
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  BUILD[model](body, s, c1, c2);
  const lights = [];
  const wheels = [], pivots = [], R = s.wheelR;
  const zf = s.len / 2 - (s.len > 6 ? 2.0 : 0.95), zr = -s.len / 2 + (s.len > 6 ? 2.4 : 0.95);
  for (const [x, z] of [[s.wid / 2 - 0.12, zf], [-s.wid / 2 + 0.12, zf], [s.wid / 2 - 0.12, zr], [-s.wid / 2 + 0.12, zr]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, R, z); group.add(pivot);
    const w = new THREE.Group(); pivot.add(w);
    const tyre = new THREE.Mesh(WHEEL, mat('#161616', { roughness: 0.9 })); tyre.scale.set(0.26, R, R); tyre.castShadow = true; w.add(tyre);
    const cap = new THREE.Mesh(WHEEL, CHROME()); cap.scale.set(0.27, R * 0.45, R * 0.45); w.add(cap);
    wheels.push(w); if (z > 0) pivots.push(pivot);
  }
  return { group, body, wheels, pivots, lights };
}

// ---------------------------------------------------------------- car
const contacts = [];
export class Car {
  constructor(scene, { x = 0, z = 0, heading = 0, model = 'sedan', colors = null }) {
    const s = (this.spec = MODELS[model]);
    this.model = model; this.police = model === 'police';
    const [c1, c2] = colors || s.colors[(Math.random() * s.colors.length) | 0];
    Object.assign(this, { x, z, heading });
    this.vx = 0; this.vz = 0; this.yaw = 0;
    this.steer = 0; this.steerAngle = 0; this.steerMul = 1; this.throttle = 0; this.brake = 0; this.handbrake = false; this.noReverse = false;
    this.gear = 1; this.rpm = s.idle; this.shiftT = 0; this.auto = true; this.manualBox = Math.random() < 0.5; this.limiter = false; this.wheelspin = 0;
    this.health = 100; this.driver = null;
    this.mass = s.mass / 1500; this.inertia = (this.mass * (s.len * s.len + s.wid * s.wid)) / 12;
    this.spinT = 0; this.roll = 0; this.pitch = 0; this.spin = 0; this.prevVF = 0;
    this.wheelie = false; this.wAngle = 0; // bikes: CTRL asks for a wheelie, wAngle is how far the front wheel is up (rad)
    this.downSide = 0;                     // bikes: ±1 once the rider has come off and it lies on that side
    this.impact = 0; this.impactKind = null; this.impactWith = null; this.slip = 0; this.siren = false;
    this.paint = [c1, c2]; this.seatHide = 0; this.door = null;
    Object.assign(this, buildMesh(model, s, c1, c2));
    // tyres: 0 (inflated) .. 1 (flat), eased towards flatTo; each wheel gets a wrapper that lowers its hub without the move spinning with the wheel, and a
    // flat tyre is pressed flat at the bottom only (tyreflat.js, in the shader of its own copy of the tyre's material, made when it is first needed).
    // Cars list their wheels front pair first (left, right) then the rear pair; a bike lists the rear wheel and then the front one.
    this.flat = this.wheels.map(() => 0); this.flatTo = this.wheels.map(() => 0); this.flatMax = 0; this.tyreK = { f: 0, r: 0, l: 0, rt: 0 }; this.tyreT = Math.random() * 6;
    this.tyreU = this.wheels.map(() => null);
    this.susp = null; this.damage = null;   // (its springs, from the first time it moves: suspension.js; what crashes have done to it: cardamage.js)
    this.squash = this.wheels.map((w) => {
      const sq = new THREE.Group(); sq.position.copy(w.position); w.parent.add(sq); sq.add(w); w.position.set(0, 0, 0); sq.userData.y0 = sq.position.y; return sq;
    });
    // the head and tail lamps' halos (shown at night, on a car that has a driver: update())
    this.halo = [];
    if (!s.tank) {
      const H = halos(), bike = !!s.bike, hx = bike ? [0] : [-s.wid * 0.34, s.wid * 0.34], hy = bike ? 0.95 : s.lampY ?? (s.len > 6 ? 1.0 : 0.78), hz = s.len / 2 + 0.1;
      for (const x of hx) {
        const a = new THREE.Sprite(H.head), b = new THREE.Sprite(H.tail);
        a.position.set(x, hy, hz); a.scale.setScalar(bike ? 0.9 : 1.15); b.position.set(x, hy + 0.04, -hz); b.scale.setScalar(bike ? 0.45 : 0.6);
        a.visible = b.visible = false; this.body.add(a, b); this.halo.push(a, b);
      }
    }
    // a police car always has a police officer at the wheel; bikes seat their rider themselves, posed on the bars and pegs
    if (this.seat && !s.bike) seatDriver(this.seat, this.police ? `police${(Math.random() * 3) | 0}` : null);
    scene.add(this.group);
  }
  get len() { return this.spec.len; }
  get vF() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }
  get speed() { return Math.hypot(this.vx, this.vz); }
  /** A bullet through wheel `i`: the tyre goes flat (the squash, the handling and the sound follow). False if it already was, or the machine has no tyres to shoot. */
  puncture(i) {
    if (this.spec.tank || this.flatTo[i] >= 1) return false;
    this.prepTyre(i); this.flatTo[i] = 1; return true;
  }
  /** Give wheel `i`'s tyre its own material that can be pressed flat at the bottom (tyreflat.js). Done once, when the tyre first needs it. */
  prepTyre(i) {
    if (this.tyreU[i] || this.spec.tank) return;
    this.fusion?.split(i);   // (the rubber alone is pressed flat, not the hubcap: carfuse.js)
    const t = findTyre(this.wheels[i]);
    if (!t) return;
    const src = t.mesh.material; t.mesh.material = src.clone(); t.mesh.material.onBeforeCompile = src.onBeforeCompile; t.mesh.material.customProgramCacheKey = src.customProgramCacheKey;   // (the clone keeps the surface texture)
    this.tyreU[i] = makeFlattenable(t.mesh.material, t.flip, t.radius);
  }
  /** Where wheel `i` is in the world (into `v`). */
  wheelAt(i, v) { if (this.offView) this.place(); return this.wheels[i].getWorldPosition(v); } // (out of view the body is not kept in place: main.js cullCars)
  /** Standing as it was built: never driven off, nobody in it, wheels straight, door shut, nothing broken. (Then it is drawn as one mesh and its parts are left alone: carfuse.js.) */
  get atRest() {
    const B = this.body, D = this.door;
    return !this.driver && !this.slumped && !this.wreck && !this.damage && this.health > 0 && Math.abs(this.spin) < 0.01 && Math.abs(this.steerAngle) < 0.002 && this.flatMax < 0.001
      && !(D && (Math.abs(D.pivot.rotation.y) > 0.001 || D.target > 0)) && Math.abs(B.rotation.x) < 0.001 && Math.abs(B.rotation.z) < 0.001 && Math.abs(B.position.y) < 0.002;
  }
  /** How many of its tyres are flat. */
  get flats() { let n = 0; for (const f of this.flatTo) n += f; return n; }
  /** Distance from (x,z) to the car's outline (≤0 means inside). */
  distTo(x, z) {
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading); let best = Infinity;
    for (const o of this.spec.offs) best = Math.min(best, Math.hypot(x - this.x - fx * o, z - this.z - fz * o));
    return best - this.spec.r;
  }
  setControls(throttle, brake, steerTarget, handbrake, dt, noReverse = false) {
    this.throttle = throttle; this.brake = brake; this.handbrake = handbrake; this.noReverse = noReverse;
    const rate = (steerTarget === 0 || Math.sign(steerTarget) !== Math.sign(this.steer) ? DRIVE.steerOut : DRIVE.steerIn) * (this.spec.steerRate ?? 1); // buses turn the wheel slowly, bikes flick
    const d = steerTarget - this.steer, step = rate * dt;
    this.steer += Math.abs(d) < step ? d : Math.sign(d) * step;
  }

  ratio(g) { return g > 0 ? this.spec.ratios[g - 1] : g < 0 ? this.spec.reverse : 0; }
  rpmIn(g) { return (Math.abs(this.vF) / this.spec.wheelR) * this.ratio(g) * this.spec.final * (30 / Math.PI); }
  /** Manual shifting. Returns null on success or a reason string. */
  shiftUp() {
    if (this.gear >= this.spec.ratios.length) return 'top';
    if (this.gear === -1 && this.vF < -1.5) return 'grind';
    this.gear++; this.shiftT = DRIVE.shiftTime; return null;
  }
  shiftDown() {
    if (this.gear <= -1) return 'bottom';
    if (this.gear === 0 && this.vF > 1.5) return 'grind';
    if (this.gear > 1 && this.rpmIn(this.gear - 1) > this.spec.redline * 1.1) return 'over';
    this.gear--; this.shiftT = DRIVE.shiftTime; return null;
  }
  /** Manual box, player driving: S brakes and, once stopped, selects reverse; W brakes out of reverse into first. */
  pedalShift() {
    if (Math.abs(this.vF) >= 0.6 || this.noReverse) return;
    if (this.gear >= 0 && this.brake > 0 && this.throttle === 0) { this.gear = -1; this.shiftT = 0.15; }
    else if (this.gear === -1 && this.throttle > 0 && this.brake === 0) { this.gear = 1; this.shiftT = 0.15; }
  }
  autoShift() {
    const s = this.spec, v = this.vF;
    if (this.shiftT > 0) return;
    if (this.gear === 0) this.gear = 1;
    if (this.gear === -1) { if (this.throttle > 0 && Math.abs(v) < 0.6) this.gear = 1; return; }
    if (this.brake > 0 && this.throttle === 0 && Math.abs(v) < 0.6 && !this.noReverse) { this.gear = -1; return; }
    if (this.rpm > s.redline * 0.9 && this.gear < s.ratios.length) { this.gear++; this.shiftT = 0.3; }
    else if (this.gear > 1 && this.rpm < s.redline * 0.42 && this.rpmIn(this.gear - 1) < s.redline * 0.75) { this.gear--; this.shiftT = 0.2; }
  }

  step(dt, grid) {
    const s = this.spec, P = DRIVE, h = this.heading, fx = Math.sin(h), fz = Math.cos(h), rx = -fz, rz = fx;
    let vF = this.vx * fx + this.vz * fz, vR = this.vx * rx + this.vz * rz;
    const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
    const slow = (v, a) => v - sgn(v) * Math.min(Math.abs(v), a);
    if (this.burned) { this.throttle = 0; this.brake = 1; this.handbrake = true; this.steer = 0; } // a burnt-out wreck: seized, on burst tyres, it goes nowhere
    const alive = this.health > 0;
    if (alive && this.auto) this.autoShift();
    else if (alive && this.driver === 'player') this.pedalShift();
    let thr = alive ? this.throttle : 0, brk = this.brake; const fly = !!this.susp && this.susp.air > 0.9;   // (off the ground: nothing to push, brake or steer against)
    if (fly) thr = brk = 0;
    if ((this.auto || this.driver === 'player') && this.gear === -1) { const t = thr; thr = alive ? brk : 0; brk = t; }

    // wheelie: with the throttle open in a low gear the weight goes to the back and the front wheel comes up; brakes or throttle off drop it
    if (s.bike) {
      const up = alive && this.driver && this.wheelie && vF > 1.5 && thr > 0.25 && brk === 0 && this.gear >= 1 && this.gear <= 3;
      const target = up ? 0.8 : 0;
      this.wAngle += (target - this.wAngle) * (1 - Math.exp(-(target > this.wAngle ? 3.2 : 4.5) * dt));
      if (this.wheelie && !up && this.wAngle < 0.03) this.wheelie = false;
    }

    // engine & clutch
    const drive = this.ratio(this.gear) * s.final;
    this.shiftT -= dt; this.wheelspin = 0;
    if (drive === 0 || !alive) {
      this.rpm = damp(this.rpm, alive ? s.idle + thr * (s.redline - s.idle) : 0, 5, dt);
    } else {
      const wheelRpm = (Math.abs(vF) / s.wheelR) * drive * (30 / Math.PI);
      const clutchSlip = wheelRpm < 1100;
      this.rpm = clutchSlip ? damp(this.rpm, Math.max(wheelRpm, s.idle + thr * (s.slipRpm ?? 1500)), 10, dt) : wheelRpm;
      let t = thr * (1 - 0.22 * (this.tyreK.f + this.tyreK.r)); // a flat tyre will not put the power down
      this.limiter = this.rpm >= s.redline;
      if (this.limiter || this.shiftT > 0) t = 0;
      if (this.gear === -1 && vF < -7.5) t = 0; // nobody reverses at 50 km/h: reverse tops out around 27 km/h
      const dir = this.gear > 0 ? 1 : -1;
      let a = (dir * t * s.torque * torqueCurve(Math.min(this.rpm, s.redline) / s.redline) * drive) / s.wheelR / s.mass;
      const tmax = P.traction;
      if (Math.abs(a) > tmax) { this.wheelspin = (Math.abs(a) - tmax) / tmax; a = sgn(a) * tmax; }
      if (t === 0 && this.shiftT <= 0 && !clutchSlip) {
        a -= sgn(vF) * Math.min(1, this.rpm / s.redline) * P.engineBrake * s.torque * drive / s.wheelR / s.mass;
      }
      vF += a * dt;
    }
    { // hills: uphill slows the car, downhill speeds it up, a side slope pulls it down the hill a little. (Before the brakes, so a held
      // brake can stop the car dead on a slope: after them, the pull would be added back every frame and a braked car would creep.)
      const sx = ground.gx(this.x, this.z), sz = ground.gz(this.x, this.z);
      if (sx || sz) { vF -= 9.81 * (sx * fx + sz * fz) * dt; vR -= 9.81 * 0.4 * (sx * rx + sz * rz) * dt; }
    }
    if (brk > 0) vF = slow(vF, s.brake * brk * dt);
    if (this.handbrake) {
      vF = slow(vF, P.handbrakeDecel * dt);
      // nearly stopped, the locked wheels hold the car where it is on any hill the road climbs (a hill start: hold Space, give it gas, let go)
      if (Math.abs(vF) < P.handbrakeHold) { vF = slow(vF, 30 * dt); vR = slow(vR, 12 * dt); }
    }
    if (!this.driver) { vF = slow(vF, 8 * dt); this.steer = damp(this.steer, 0, 4, dt); } // nobody holds the wheel: it swings back to centre, so an empty car rolls straight
    vF = slow(vF, (P.rolling + ((s.cda * 0.6) / s.mass) * vF * vF) * dt);

    // tyres
    const K = this.tyreK, flat = K.f + K.r; // 0..2: how flat the front and the rear pair are
    if (flat > 0) vF = slow(vF, flat * 1.7 * Math.min(1, Math.abs(vF) / 6) * dt); // the rim drags
    let grip = s.grip;
    if (this.handbrake) grip *= 1 - (1 - P.handbrakeGrip) * Math.min(1, Math.max(0, (Math.abs(vF) - 3) / 5)); // it slides only on the move: a parked car keeps its grip on a side slope
    if (flat > 0) {
      // a flat tyre will not hold the car: it sways on its rim, more at the back and the faster it goes, and it lets go of the road much sooner
      grip *= 1 - 0.46 * K.r - 0.28 * K.f;
      this.tyreT += dt;
      vR += (Math.sin(this.tyreT * 6.3) + 0.6 * Math.sin(this.tyreT * 9.7 + 1)) * (K.r * 3.4 + K.f * 1.9) * Math.min(1, Math.abs(vF) / 14) * dt * 3;
    }
    if (Math.abs(vR) > P.slideThreshold * (1 - 0.5 * Math.max(K.f, K.r))) grip *= P.slideGrip;
    if (this.wheelspin > 0) grip /= 1 + this.wheelspin * 1.5;
    if (brk > 0.5 && Math.abs(vF) > 10) grip *= 0.8;            // weight off the rear under hard braking
    if (!this.driver) grip = s.grip * 1.4;
    if (fly) grip = 0.05;
    vR *= Math.exp(-grip * dt);
    this.slip = Math.abs(vR);

    const sp = Math.abs(vF), sf = Math.min(1, sp / P.steerSpeedRef);
    const lo = s.steerLow ?? P.maxSteerLow, hi = s.steerHigh ?? P.maxSteerHigh;
    this.steerAngle = this.steer * (lo + (hi - lo) * sf) * this.steerMul * (1 - 0.3 * K.f); // a flat front tyre barely answers the wheel
    let yawT = (vF * Math.tan(this.steerAngle)) / s.wheelbase;
    if (s.tracked) yawT = this.steer * s.pivot * (1 - 0.45 * sf) * (vF < -0.5 ? -1 : 1);   // tracks: it turns about its middle, standing still or moving (the faster, the wider the turn)
    if (s.bike) { // a bike turns by leaning: full lock asks for ~40 degrees of lean at walking pace, less and less as it gets faster
      const g = 9.81, leanCap = 0.72 - 0.2 * sf, yawLean = (vF >= 0 ? 1 : -1) * this.steer * this.steerMul * ((g * Math.tan(leanCap)) / Math.max(sp, 2.5));
      yawT = Math.abs(yawT) < Math.abs(yawLean) ? yawT : yawLean;
      yawT *= 1 - 0.55 * (this.wAngle / 0.8); // hard to steer with the front wheel in the air
    }
    const cap = (s.latMax * (this.handbrake ? 1.8 : 1 + Math.min(0.5, this.wheelspin * 0.4)) * (1 - 0.34 * Math.max(K.f, K.r))) / Math.max(sp, 1);
    yawT = clamp(yawT, -cap, cap);
    if (flat > 0) yawT = yawT * (1 + 0.3 * K.r) + (K.l - K.rt) * 0.15 * clamp(sp / 9, 0, 1); // the tail steps out, and the car pulls towards the flat side
    if (this.handbrake && sp > 5) yawT *= P.handbrakeYaw;
    if (!fly) this.yaw += (yawT - this.yaw) * Math.min(1, (this.spinT > 0 ? 2.5 : s.yawResp ?? P.yawResponse) * dt);
    this.spinT -= dt;

    this.vx = fx * vF + rx * vR; this.vz = fz * vF + rz * vR;
    this.heading += this.yaw * dt;
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.collideStatic(grid);
    if (ground.blocked(this.x, this.z)) { // the sea is a wall
      this.x -= this.vx * dt; this.z -= this.vz * dt;
      const v = Math.hypot(this.vx, this.vz); if (v > 3) this.hit(v * 0.5, 'wall', null);
      this.vx *= -0.25; this.vz *= -0.25; this.yaw *= 0.5;
    }
  }

  collideStatic(grid) {
    const s = this.spec, fx = Math.sin(this.heading), fz = Math.cos(this.heading), e = DRIVE.restitution;
    let worst = 0, soft = 0, wn = null, wo = 0, tree = null, treeV = 0, lamp = null, lampV = 0, sign = null, signV = 0;
    for (const off of s.offs) {
      const ox = fx * off, oz = fz * off;
      for (const c of circleContacts(grid, this.x + ox, this.z + oz, s.r, contacts, true)) {
        this.x += c.nx * c.pen; this.z += c.nz * c.pen;
        const pvx = this.vx + this.yaw * oz, pvz = this.vz - this.yaw * ox;
        const vn = pvx * c.nx + pvz * c.nz;
        if (vn >= 0) continue;
        if (c.box.tree && -vn > treeV) { tree = c; treeV = -vn; }
        if (c.box.lamp !== undefined && -vn > lampV) { lamp = c; lampV = -vn; }
        if (c.box.lamp !== undefined && -vn > LAMP_DOWN) { this.vx *= 0.82; this.vz *= 0.82; if (-vn * 0.45 > worst) { worst = -vn * 0.45; wn = c; wo = off; } soft = worst; continue; } // it gives way: the car ploughs on, slowed
        if (c.box.sign !== undefined && -vn > signV) { sign = c; signV = -vn; }
        if (c.box.sign !== undefined && -vn > SIGN_DOWN) { this.vx *= 0.93; this.vz *= 0.93; if (-vn * 0.25 > worst) { worst = -vn * 0.25; wn = c; wo = off; } soft = worst; continue; } // a road sign goes over the same way, with less to stop the car
        const pn = oz * c.nx - ox * c.nz;
        const j = (-(1 + e) * vn) / (1 / this.mass + (pn * pn) / this.inertia);
        this.vx += (j * c.nx) / this.mass; this.vz += (j * c.nz) / this.mass; this.yaw += (j * pn) / this.inertia;
        const tx = -c.nz, tz = c.nx, vt = pvx * tx + pvz * tz; if (Math.abs(vt) > 1.5) this.rub = { v: Math.abs(vt), car: false };   // (its side drags along it: carsound.js)
        this.vx -= vt * 0.15 * tx; this.vz -= vt * 0.15 * tz;
        if (-vn > worst) { worst = -vn; wn = c; wo = off; }
      }
    }
    if (worst > 2) { this.struck = worst === soft || Math.max(lampV, signV) > worst * 0.9 ? 'post' : treeV > worst * 0.9 ? 'tree' : 'wall'; this.hit(worst, 'wall', null, wn.nx, wn.nz, wo); }   // (struck: for the sound of it)
    if (tree) hitTree(tree.box.cx, tree.box.cz, -tree.nx, -tree.nz, treeV); // the tree swings away from the car and sheds leaves
    if (lamp) LAMP_HITS.hit?.(lamp.box.lamp, -lamp.nx, -lamp.nz, lampV); // the lamp shudders, or goes down if it was hard (lamps.js)
    if (sign) SIGN_HITS.hit?.(sign.box.sign, -sign.nx, -sign.nz, signV);  // the sign bends, or goes down if it was hard (roadsigns.js)
  }

  /** A knock of `strength` m/s. (nx, nz): the way it pushes the car, if known; `off`: how far towards the nose it landed. */
  hit(strength, kind, other, nx, nz, off = 0) {
    if (strength > 4) this.spinT = 0.35;
    const own = kind === 'car' && !!other?.driver && !!this.driver && other.driver !== 'player' && this.driver !== 'player' && !this.police && !other.police && strength < 11;   // two of the traffic's drivers nudging each other at a junction: it happens all day, and must not wreck the town
    if (strength > (own ? 6 : 5)) this.health = Math.max(0, this.health - ((strength - (own ? 6 : 5)) * (own ? 1.2 : 2.4)) / Math.sqrt(this.mass));
    if (nx !== undefined && strength > 2.5) {
      const s = Math.sin(this.heading), c = Math.cos(this.heading), lx = nz * s - nx * c, lz = -nx * s - nz * c, v = Math.min(strength, 18);   // (towards what it hit, in the car's own frame)
      const mark = own ? strength * 0.5 : strength; if (mark > 2.5) Damage.of(this)?.blow(mark, lx, lz, off, this.struck === 'post' || this.struck === 'tree');
      if (!this.spec.bike) this.susp?.kick(v * 0.03, lz * v * 0.055, -lx * v * 0.06);                                                          // the body goes on when the wheels have stopped: down at that end, and back
    }
    if (strength > this.impact) { this.impact = strength; this.impactKind = kind; this.impactWith = other; }
  }

  /** Tyres going flat (or mended): each eases towards where it is going; sets flatMax (the sound) and tyreK (the grip reads it). */
  easeFlats(dt) {
    const fl = this.flat, to = this.flatTo, K = this.tyreK; let mx = 0;
    for (let i = 0; i < fl.length; i++) {
      if (fl[i] !== to[i]) fl[i] = Math.abs(to[i] - fl[i]) < 0.004 ? to[i] : fl[i] + (to[i] - fl[i]) * (1 - Math.exp(-7 * Math.max(dt, 0.016)));
      if (fl[i] > mx) mx = fl[i];
    }
    this.flatMax = mx;
    if (this.spec.bike) { K.r = fl[0]; K.f = fl[1]; K.l = K.rt = 0; }
    else { K.f = (fl[0] + fl[1]) / 2; K.r = (fl[2] + fl[3]) / 2; K.l = (fl[0] + fl[2]) / 2; K.rt = (fl[1] + fl[3]) / 2; }
    return fl;
  }

  /**
   * The body on the ground where the car is: its height from the four corners, tilted to the slope. place(x, z, heading) first puts the car
   * there, stopped, in first gear.
   */
  place(x, z, heading) {
    if (x !== undefined) Object.assign(this, { x, z, heading, vx: 0, vz: 0, yaw: 0, steer: 0, steerAngle: 0, gear: 1, rpm: this.spec.idle, shiftT: 0, wheelspin: 0, slip: 0 });
    const sp = this.spec, fx = Math.sin(this.heading), fz = Math.cos(this.heading), L = sp.len * 0.4, Wd = sp.wid * 0.4;
    const gF = ground.y(this.x + fx * L, this.z + fz * L), gR = ground.y(this.x - fx * L, this.z - fz * L), gL = ground.y(this.x + fz * Wd, this.z - fx * Wd), gT = ground.y(this.x - fz * Wd, this.z + fx * Wd);
    this.group.position.set(this.x, (gF + gR + gL + gT) / 4, this.z);
    this.group.rotation.set(Math.atan2(gR - gF, 2 * L), this.heading, Math.atan2(gL - gT, 2 * Wd), 'YXZ');
  }
  /** The body on its springs for this frame (suspension.js): the ground under each wheel, a kerb included, and what pulls at it. */
  spring(dt, aLong, aLat) {
    const S = this.susp ??= new Suspension(this.spec), g = this.group, P = g.position, R = g.rotation, s = Math.sin(this.heading), c = Math.cos(this.heading), rel = this.rel ??= [0, 0, 0, 0], still = !this.driver && this.speed < 0.05;
    for (let i = 0; i < 4; i++) { const X = S.X[i], Z = S.Z[i], h = surface.car(this.x + s * Z + c * X, this.z + c * Z - s * X) - (P.y - R.x * Z + R.z * X); rel[i] = Math.abs(h) < 0.03 ? 0 : clamp(h, -0.35, 0.35); }   // (3 cm: the road's own unevenness, and a slope that twists)
    S.step(dt, P.y, R.x, R.z, rel, aLong, aLat); if (still) S.settle(rel);
    this.pitch = S.dp; this.roll = S.dr; if (S.landed) { this.landed = S.landed; S.landed = 0; }
  }
  /** Repaired: every dent out, every window in. */
  mend() { this.damage?.mend(); this.health = 100; }
  /**
   * Puts the model where the car is (on the ground, leaning, wheels turning, the driver in his seat...). `seen` false (main.js: out of the
   * camera's view, its shadow too): only what the game itself reads goes on (the tyres' grip, the wreck's clock, the seat's countdown), and
   * nothing that is only drawn; the model stays where it was, hidden, until it comes back into view (or a shot looks for its tyres: wheelAt).
   */
  syncMesh(dt, seen = true) {
    if (!seen) {
      if (this.susp?.on) { this.susp.rest(); this.pitch = this.roll = 0; }   // (on its springs again from rest when it comes back)
      this.prevVF = this.vF;   // (no lurch of the body from the speed it gained meanwhile when it is drawn again)
      this.easeFlats(dt);
      if (this.wreck) this.wreck.update(dt);
      if (this.seatHide > 0) this.seatHide -= dt;
      return;
    }
    const vF = this.vF;
    this.place();
    if (dt > 0) {
      const aLong = (vF - this.prevVF) / dt; this.prevVF = vF;
      const sp = this.spec;
      if (sp.bike) {
        // the whole machine, wheels and rider included, leans into the turn by the angle that balances the sideways pull (tan = v·ω/g)
        const upright = this.driver || this.speed > 1;
        if (this.driver) this.downSide = 0;                                                                                          // somebody picked it up
        if (this.downSide) this.roll = damp(this.roll, this.downSide * 1.3, 4.5, dt);                                                  // a bike whose rider came off goes over on its side
        else this.roll = damp(this.roll, upright ? -clamp(Math.atan((vF * this.yaw) / 9.81), -0.8, 0.8) : -0.15, upright ? 8 : 3, dt); // parked, it rests on its side stand
        this.pitch = damp(this.pitch, clamp(-aLong * 0.0075, -0.08, 0.11), 8, dt);                                                   // forks dive under braking, the tail squats when accelerating
      } else {
        if (!sp.tracked && (this.susp || this.driver || this.speed > 0.05)) this.spring(dt, aLong, vF * this.yaw);
        else {
          this.roll = damp(this.roll, clamp(vF * this.yaw * (sp.rollK ?? 0.008), -(sp.rollMax ?? 0.08), sp.rollMax ?? 0.08), 7, dt);
          this.pitch = damp(this.pitch, clamp(-aLong * (sp.pitchK ?? 0.006), -0.06 - (sp.pitchK ?? 0) * 3, 0.06 + (sp.pitchK ?? 0) * 3), 7, dt);
        }
      }
      this.spin += (vF * dt) / this.spec.wheelR;
      if (sp.tracked) this.spinYaw = (this.spinYaw || 0) + (this.yaw * dt * sp.track) / sp.wheelR;   // (the outer track runs faster than the inner one)
    }
    // tyres going flat: the bottom of the tyre is pressed flat (shader), the hub lets down by the same amount, and that corner of the car settles
    const fl = this.easeFlats(dt), K = this.tyreK, sink = this.sink ??= { f: 0, r: 0, l: 0, rt: 0, mean: 0 };
    {
      const R = this.spec.wheelR;
      for (let i = 0; i < fl.length; i++) {
        const u = this.tyreU[i];
        if (u) { u.uTyreK.value = fl[i]; u.uTyreSpin.value = this.spin; }   // (the spin too: the flat spot stays under the wheel as it turns)
        this.squash[i].position.y = this.squash[i].userData.y0 - SINK * R * fl[i] + (this.susp && fl.length === 4 ? this.susp.wheel[i] : 0);
      }
      sink.f = SINK * R * K.f; sink.r = SINK * R * K.r; sink.l = SINK * R * K.l; sink.rt = SINK * R * K.rt; sink.mean = (sink.f + sink.r) / 2;
    }
    let hop = 0;
    if (this.popV !== undefined && (this.popV !== 0 || this.popY > 0)) { // the blast of a burning wreck lifts it off its wheels, and it drops back, bouncing smaller
      if (dt > 0) { this.popY += this.popV * dt; this.popV -= 15 * dt; if (this.popY < 0) { this.popY = 0; this.popV = this.popV < -1.2 ? -this.popV * 0.28 : 0; } }
      hop = this.popY;
    }
    if (this.wreck) this.wreck.update(dt);
    // the body settles onto a flat tyre: it sinks by what the tyres let down on average, nose down on a flat front, down on the side of a flat wheel
    const dip = (sink.f - sink.r) / this.spec.wheelbase + (this.wreckP || 0) + hop * 0.04;
    if (this.spec.bike) {
      // pitch about the tyre that stays on the ground, roll about the line the tyres run on
      const p = this.pitch - this.wAngle + dip, pz = p > 0 ? this.spec.wheelbase / 2 : -this.spec.wheelbase / 2;
      this.body.rotation.set(p, 0, this.roll + (this.wreckR || 0)); this.body.position.set(0, pz * Math.sin(p) + hop - sink.mean, pz * (1 - Math.cos(p)));
    } else { this.body.rotation.set(this.pitch + dip, 0, this.roll + (sink.rt - sink.l) / (this.spec.wid * 0.8) + (this.wreckR || 0) + hop * 0.03); this.body.position.y = -sink.mean + hop + (this.susp ? this.susp.dy : 0); }
    if (this.seatHide > 0) this.seatHide -= dt;
    { // the lamps' glow at night: only a car that is being driven has its lamps on. (Not in first person: from the driver's seat the headlamps' halos hung over the bonnet like fog, in front of the road)
      const lit = this.driver && this.health > 0 ? (this.fpv && this.driver === 'player' ? 1 : 2) : 0;
      if (lit !== this._lit) { this._lit = lit; this.halo.forEach((h, i) => { h.visible = lit === 2 || (lit === 1 && i % 2 === 1); }); }   // (head, tail, head, tail)
    }
    // (peek: Calvin himself is leaning out, see driveby.js)
    if (this.seat) { this.seat.visible = (!!this.driver || !!this.slumped) && this.seatHide <= 0 && !(this.peek > 0.004) && !(this.fpv && this.driver === 'player'); this.seat.userData.dress(this.driver === 'player', this.steerAngle); } // show who is driving
    if (!this.spec.bike && this.model !== 'taxi' && this.model !== 'cabrio') cabinView(this, !!this.fpv && this.driver === 'player');   // (first person in a closed car: its roof is painted inside; the taxi and the convertible have none)
    if (this.spec.tracked) {
      for (const w of this.wheels) w.rotation.x = (this.spin - (w.userData.side || 0) * (this.spinYaw || 0)) * (w.userData.spinK ?? 1);
      const tr = this.body.userData.tracks;   // the belts run with the wheels (the model's right-hand track is the game's -x side)
      if (tr) { const R = this.spec.wheelR, sy = this.spinYaw || 0, dr = (this.spin + sy) * R, dl = (this.spin - sy) * R; if (Math.abs(dr - tr.dr) > 0.002 || Math.abs(dl - tr.dl) > 0.002) tr.run(dr, dl); }
    }
    else for (const w of this.wheels) w.rotation.x = this.spin;
    for (const p of this.pivots) p.rotation.y = this.steerAngle;
    if (this.helm) this.helm.turn(-this.steerAngle * 4);   // (the steering wheel turns about 4 times as far as the tyres, to the left when they do; Calvin's hands go with it, atwheel.js)
    if (this.lights.length) {
      const on = (performance.now() / 160) % 2 < 1;
      this.lights[0].material.emissiveIntensity = this.siren ? (on ? 3 : 0.2) : 0;
      this.lights[1].material.emissiveIntensity = this.siren ? (on ? 0.2 : 3) : 0;
    }
    this.fusion?.rest(this.atRest);
  }
  remove(scene) { this.damage?.mend(); forget(this.group); scene.remove(this.group); this.wreck?.dispose(); this.wreck = null; }
}

/** Circle-vs-circle impulses between two cars. Returns impact strength. */
export function collideCars(a, b) {
  const reach = (a.spec.len + b.spec.len) / 2 + 1;
  if (Math.abs(a.x - b.x) > reach || Math.abs(a.z - b.z) > reach) return 0;
  const e = DRIVE.restitution, rr = a.spec.r + b.spec.r; let worst = 0, ax = 0, az = 0, ao = 0, bo = 0;
  const afx = Math.sin(a.heading), afz = Math.cos(a.heading), bfx = Math.sin(b.heading), bfz = Math.cos(b.heading);
  for (const oa of a.spec.offs) for (const ob of b.spec.offs) {
    const rax = afx * oa, raz = afz * oa, rbx = bfx * ob, rbz = bfz * ob;
    const dx = a.x + rax - (b.x + rbx), dz = a.z + raz - (b.z + rbz), d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr || d2 < 1e-6) continue;
    const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = rr - d;
    const ia = 1 / a.mass, ib = 1 / b.mass, wa = ia / (ia + ib);
    a.x += nx * pen * wa; a.z += nz * pen * wa; b.x -= nx * pen * (1 - wa); b.z -= nz * pen * (1 - wa);
    const vax = a.vx + a.yaw * raz, vaz = a.vz - a.yaw * rax, vbx = b.vx + b.yaw * rbz, vbz = b.vz - b.yaw * rbx;
    const vn = (vax - vbx) * nx + (vaz - vbz) * nz;
    if (vn >= 0) continue;
    const pa = raz * nx - rax * nz, pb = rbz * nx - rbx * nz;
    if (-vn > worst) { ax = nx; az = nz; ao = oa; bo = ob; }
    const j = (-(1 + e) * vn) / (ia + ib + (pa * pa) / a.inertia + (pb * pb) / b.inertia);
    { const vt = Math.abs((vbx - vax) * nz - (vbz - vaz) * nx); if (vt > 1.5) a.rub = b.rub = { v: vt, car: true }; }
    a.vx += j * nx * ia; a.vz += j * nz * ia; a.yaw += (j * pa) / a.inertia;
    b.vx -= j * nx * ib; b.vz -= j * nz * ib; b.yaw -= (j * pb) / b.inertia;
    worst = Math.max(worst, -vn);
  }
  if (worst > 2) { a.struck = b.struck = 'car'; a.hit(worst, 'car', b, ax, az, ao); b.hit(worst, 'car', a, -ax, -az, bo); }
  return worst;
}
