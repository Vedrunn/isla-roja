// The driver's arms for first person in a car: Calvin's two hands on the steering wheel, each a fist (the fist of the fists picture, fist.js; the right
// hand is the left one mirrored) clasped round the rim at about nine and three o'clock, his forearms bare and his shirt sleeves rolled up above
// the elbow. The fists go round with the wheel (carkit.js helm) and slide back along the rim once it has turned them far; the arms are bent between
// the fixed shoulders and the hands by a two-bone solve, so the elbows swing as the wheel goes round. Made when the player first looks out from a car.
import * as THREE from 'three';
import { buildFist } from './fist.js';
import { gunMats } from './weaponrig.js';
import { store } from './prefs.js';

const CM = 0.01;                                     // the fist is modelled in centimetres
const GRASP = new THREE.Vector3(1.2, -0.2, 0);       // the centre of the loop its fingers make, in its own frame (cm): the rim runs through it
const HEM = new THREE.Vector3(-19, 0, 0).multiplyScalar(CM);     // the end of the sleeve that goes with each hand (a ball there is the joint with the forearm)
const REST = 0.5;                                    // where the hands rest on the rim: this far above nine and three o'clock (rad)
const LEAN = 1.0;                                    // how far the wheel may turn a hand before it slides back along the rim (rad)
const CLEAR = 0.4;                                   // how near an elbow may come to the eye (m)
const UPPER = 0.3, FORE = 0.2;                       // shoulder to elbow, elbow to the end of the hand's sleeve (m)
const Y = new THREE.Vector3(0, 1, 0), POLE = new THREE.Vector3(), tmp = new THREE.Vector3(), dir = new THREE.Vector3(), M4 = new THREE.Matrix4();
let FIST = null;

/** White vertex colours (the cloth material multiplies by them) and the weave at the scale of the fist's own sleeve (6.4 cm to a texture repeat). */
const white = (geo, u = 1, v = 1) => {
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return geo;
};
const limb = (r0, r1, length, material) => { const m = new THREE.Mesh(white(new THREE.CylinderGeometry(r1, r0, 1, 16, 1), 4.6, length * 15.6), material); m.frustumCulled = false; return m; };
/** Lays a unit-high cylinder from a to b. */
function lay(m, a, b) { dir.subVectors(b, a); const l = dir.length() || 1e-3; m.position.addVectors(a, b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(Y, dir.divideScalar(l)); m.scale.set(1, l, 1); }

/** Where the elbow is: the circle of radius UPPER about the shoulder S meets the one of radius FORE about the hem T, pushed down, outwards and back. */
function elbowAt(S, T, side, out) {
  dir.subVectors(T, S);
  const d = Math.min(Math.max(dir.length(), 0.08), UPPER + FORE - 0.002); dir.normalize();
  const along = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d), h = Math.sqrt(Math.max(0, UPPER * UPPER - along * along));
  POLE.set(side * 0.7, -1, 0); POLE.addScaledVector(dir, -POLE.dot(dir)).normalize();
  return out.copy(S).addScaledVector(dir, along).addScaledVector(POLE, h);
}

/** How far the driver's eyes are raised above where the seated figure's head is, so that he sees over the dashboard (m): more in the open cars, which have no roof over him. */
export const eyeRise = (model) => (model === 'taxi' || model === 'cabrio' ? 0.07 : model === 'muscle' ? 0.07 : 0.06) + store.get('eyeCar') / 100;   // (the setting is in cm)

/** The fist, modelled once for both hands and every car (0.7 s: done on the title screen, main.js, so that no frame of the game waits for it). */
export function warmDrivingFist() {
  if (!FIST) { FIST = buildFist(gunMats()); for (const c of FIST.children.slice(1)) FIST.remove(c); }   // (the skin only: the cuff and sleeve it comes with are hollow tubes, and are made solid below)
  return FIST;
}

/**
 * helm: carkit.js's steering wheel { pivot, spin, Rc, u, n, angle }; eye: the driver's eyes in the car body's frame, `rise` above his head (eyeRise). Returns { root, update(dt) }.
 * The hands rest at about nine and three o'clock. When the wheel turns they go round with it, up to LEAN either way; past that each slides back along
 * the rim to where it is comfortable, so the arms never wind up (and a driver who goes on turning is feeding the wheel through his hands).
 */
export function drivingArms(helm, eye, rise = 0) {
  const M = gunMats();
  const sleeveCloth = M.cloth.clone(); sleeveCloth.side = THREE.FrontSide;   // (one-sided: where the camera's near plane cuts an arm it is not seen from inside)
  const bare = M.skin.clone(); bare.side = THREE.FrontSide;
  warmDrivingFist();
  const root = new THREE.Group(); root.name = 'driving arms'; root.visible = false;
  const arms = [];
  for (const side of [1, -1]) {   // +x is the car's left, the driver's left hand
    const rest = side > 0 ? REST : Math.PI - REST;
    const hand = new THREE.Group();
    const fist = FIST.clone(); fist.scale.set(CM, CM, side > 0 ? CM : -CM); hand.add(fist);
    root.add(hand);
    // his sleeves are rolled up above the elbow, so the forearm is bare: the wrist and the forearm that go with the hand, closed and in line with it,
    // and a ball at their end (the joint where the forearm, which comes from the elbow, bends away from it)
    const part = (geo, x) => { const m = new THREE.Mesh(geo, bare); m.position.x = x; m.rotation.z = Math.PI / 2; m.frustumCulled = false; hand.add(m); return m; };
    part(white(new THREE.CylinderGeometry(0.036, 0.028, 0.09, 20, 1), 4.6, 1.4), -0.145); part(white(new THREE.CylinderGeometry(0.029, 0.027, 0.028, 20, 1), 4.6, 0.45), -0.115);
    const knob = (r, material) => { const m = new THREE.Mesh(white(new THREE.SphereGeometry(r, 16, 12), 4.6, 2.3), material); m.frustumCulled = false; return m; };
    const end = knob(0.036, bare); end.position.set(-0.19, 0, 0); hand.add(end);
    const upper = limb(0.05, 0.047, UPPER, sleeveCloth), fore = limb(0.041, 0.036, FORE, bare), elbow = knob(0.042, bare);
    const roll = limb(0.056, 0.056, 0.055, sleeveCloth);   // the rolled cuff, just above the elbow
    root.add(upper, fore, elbow, roll);
    arms.push({ side, rest, psi: rest, hand, shoulder: eye.clone().add(new THREE.Vector3(side * 0.28, -0.5 - rise, -0.42)), upper, fore, elbow, roll, hem: new THREE.Vector3(), el: new THREE.Vector3(), at: new THREE.Vector3() });
  }
  const X = new THREE.Vector3(1, 0, 0), q = new THREE.Quaternion(), r = new THREE.Vector3(), t = new THREE.Vector3(), f = new THREE.Vector3(), e0 = new THREE.Vector3();
  const xl = new THREE.Vector3(), yl = new THREE.Vector3(), zl = new THREE.Vector3(), zt = new THREE.Vector3();
  function update(dt = 0.016) {
    const k = 1 - Math.exp(-9 * dt);
    for (const a of arms) {
      // where on the rim the hand is: its angle round the wheel is psi, and the wheel has turned by helm.angle: past LEAN from rest it slides back
      const w = a.psi + helm.angle, over = w > a.rest + LEAN ? w - (a.rest + LEAN) : w < a.rest - LEAN ? w - (a.rest - LEAN) : 0;
      a.psi -= over * k;
      r.copy(X).multiplyScalar(Math.cos(a.psi)).addScaledVector(helm.u, Math.sin(a.psi));       // out from the hub, in the wheel's plane
      t.copy(X).multiplyScalar(-Math.sin(a.psi)).addScaledVector(helm.u, Math.cos(a.psi));      // along the rim
      q.copy(helm.spin.quaternion);
      r.applyQuaternion(q).multiplyScalar(helm.Rc); t.applyQuaternion(q);
      a.at.copy(helm.pivot.position).add(r);                                                      // the rim's centre line, where the hand closes on it
      // the fist's own frame: x along the forearm (found with the arm bent once, from the straight line to the shoulder), z mostly along the rim (the
      // fingers close round it) and a little towards square to the forearm, which is the bend of the wrist, y across the back of the hand
      const S = a.shoulder;
      f.subVectors(a.at, S).normalize();
      elbowAt(S, tmp.copy(a.at).addScaledVector(f, -HEM.length()), a.side, e0);
      xl.subVectors(a.at, e0).normalize();
      zt.copy(t).multiplyScalar(a.side > 0 ? 1 : -1);
      zl.copy(zt).multiplyScalar(0.6).addScaledVector(tmp.copy(zt).addScaledVector(xl, -zt.dot(xl)).normalize(), 0.4).normalize();
      xl.addScaledVector(zl, -xl.dot(zl)).normalize(); yl.crossVectors(zl, xl);
      a.hand.quaternion.setFromRotationMatrix(M4.makeBasis(xl, yl, zl));
      a.hand.position.copy(a.at).sub(tmp.copy(GRASP).multiplyScalar(CM).applyQuaternion(a.hand.quaternion));
      a.hem.copy(HEM).applyQuaternion(a.hand.quaternion).add(a.hand.position);
      const T = a.hem;
      elbowAt(S, T, a.side, a.el);
      tmp.subVectors(a.el, eye); const away = tmp.length(); if (away < CLEAR) a.el.copy(eye).addScaledVector(tmp.divideScalar(away || 1), CLEAR);   // (an elbow never comes inside the camera's near plane, where the arm would be cut open)
      lay(a.upper, S, a.el); lay(a.fore, a.el, T); a.elbow.position.copy(a.el);
      lay(a.roll, tmp.copy(a.el).lerp(S, 0.1), e0.copy(a.el).lerp(S, 0.28));   // (e0 is free again by now)
    }
  }
  update();
  return { root, update };
}
