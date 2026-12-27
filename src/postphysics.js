// What a post does when something hits it: the street lamps (lamps.js) and the road signs (roadsigns.js) share this.
//   A post is { x, y, z (its foot), ry (turned about Y), tx, tz (its lean, radians, towards +x and +z), vx, vz (how fast the lean changes),
//   fall: null | { dx, dz (the way it goes down), a (the angle from upright), w (angular speed), bounced } }.
// - A knock sets it shuddering on a springy foot (shudder): a stiff, lightly damped spring that rings for a second or so. A post can also
//   be left bent (bx, bz: the lean it springs back to), which is how a road sign takes a moderate blow.
// - A hard knock sends it over (fall): a rod pivoting on its foot under gravity, which crashes down short of flat, bounces and lies there.
// postPose() turns whichever of the two it is in into the matrix of its instance.
import * as THREE from 'three';

const Q = new THREE.Quaternion(), Qy = new THREE.Quaternion(), AX = new THREE.Vector3(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);

/** The angle at which a fallen post lies (a hair short of flat: the head takes the blow). */
export const REST = Math.PI / 2 - 0.035;

/** Starts a post going over: it falls the way (ux, uz) (a unit vector), already leaning a little, with an angular speed of w. */
export function startFall(L, ux, uz, w) {
  L.fall = { dx: ux, dz: uz, a: Math.max(0.02, Math.hypot(L.tx, L.tz)), w, bounced: 0 };
  L.tx = L.tz = L.vx = L.vz = 0; L.bx = L.bz = 0;
}

/** The matrix of the post (written into `out`): at its foot, turned about Y, leaning or fallen. */
export function postPose(L, out) {
  let ang = Math.hypot(L.tx, L.tz), dx = L.tx, dz = L.tz;
  if (L.fall) { ang = L.fall.a; dx = L.fall.dx; dz = L.fall.dz; }
  Qy.setFromAxisAngle(Y, L.ry);
  if (ang > 1e-5) { const l = Math.hypot(dx, dz) || 1; Q.setFromAxisAngle(AX.set(dz / l, 0, -dx / l), ang).multiply(Qy); } else Q.copy(Qy);
  return out.compose(V.set(L.x, L.y, L.z), Q, S);
}

/** Is the post still moving (or off the lean it rests at)? */
export const swinging = (L) => !!(L.vx || L.vz || L.tx !== (L.bx || 0) || L.tz !== (L.bz || 0));

/** One step of the shudder: a spring (about 1.4 swings a second) about the lean it is bent to. Call it while swinging(L); the pose has to be written after it. */
export function shudder(L, dt) {
  const w = 9, z = 0.1, h = Math.min(dt, 0.05) / 2, bx = L.bx || 0, bz = L.bz || 0;
  for (let k = 0; k < 2; k++) { L.vx += (-w * w * (L.tx - bx) - 2 * z * w * L.vx) * h; L.vz += (-w * w * (L.tz - bz) - 2 * z * w * L.vz) * h; L.tx += L.vx * h; L.tz += L.vz * h; }
  const a = Math.hypot(L.tx, L.tz); if (a > 0.12 && !(bx || bz)) { L.tx *= 0.12 / a; L.tz *= 0.12 / a; }   // (the cap is for a lamp's stiff post: a bent sign may lean further)
  if (Math.hypot(L.tx - bx, L.tz - bz) < 0.0004 && Math.hypot(L.vx, L.vz) < 0.002) { L.tx = bx; L.tz = bz; L.vx = L.vz = 0; }
}

/**
 * One step of a fall: a rod pivoting on its foot, angular acceleration k sin(a) (k = 3g / 2h: 3.8 for a lamp 4 m tall). Returns 'bounce' the first
 * time it hits the ground hard (L.fall.hit: how fast it was turning then), 'rest' when it has come to rest, otherwise ''.
 */
export function fall(L, dt, k) {
  const F = L.fall; let ev = '';
  F.w += k * Math.sin(F.a) * dt; F.a += F.w * dt;
  if (F.a >= REST) {
    F.a = REST;
    if (F.w > 0.6 && F.bounced < 2) { F.hit = F.w; F.w *= -0.22; F.bounced++; if (F.bounced === 1) ev = 'bounce'; } else F.w = 0;
  }
  if (F.w === 0 && F.a >= REST) ev = ev || 'rest';
  return ev;
}
