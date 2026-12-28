// What a post does when something hits it: the street lamps (lamps.js) and the road signs (roadsigns.js) share this.
//   A post is { x, y, z (its foot), ry (turned about Y), tx, tz (its lean, radians, towards +x and +z), vx, vz (how fast the lean changes),
//   fall: null | { dx, dz (the way it goes down), a (the angle from upright), w (angular speed), bounced } }.
// - A knock sets it shuddering on a springy foot (shudder): a stiff, lightly damped spring that rings for a second or so. A post can also
//   be left bent (bx, bz: the lean it springs back to), which is how a road sign takes a moderate blow.
// - A hard knock breaks it off (startFall): from then on it is a body of its own among the cars (physics/poles.js), and fall() moves it on.
// postPose() turns whichever of the two it is in into the matrix of its instance.
import * as THREE from 'three';
import { Pole } from './physics/poles.js';

const Q = new THREE.Quaternion(), Qy = new THREE.Quaternion(), AX = new THREE.Vector3(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), S1 = new THREE.Vector3(), MX = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0);

/** Starts a post going over, the way (ux, uz) (a unit vector), with an angular speed of w. `o`: its weight and shape (poles.js Pole). `by`: the car that has done it, if one has: then it is that car's metal that throws it. */
export function startFall(L, ux, uz, w, o, by = null) {
  postPose(L, MX); MX.decompose(V, Q, S1); const body = new Pole(L, Q, o); if (!by) body.tip(ux, uz, w);
  L.fall = { dx: ux, dz: uz, a: Math.max(0.02, Math.hypot(L.tx, L.tz)), w, bounced: 0, body };
  L.tx = L.tz = L.vx = L.vz = 0; L.bx = L.bz = 0;
}

/** The matrix of the post (written into `out`): at its foot, turned about Y, leaning or fallen. */
export function postPose(L, out) {
  if (L.fall) return out.compose(V.set(L.x, L.y, L.z), L.fall.body.q, S);
  const ang = Math.hypot(L.tx, L.tz), dx = L.tx, dz = L.tz;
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
 * One step of a post that has broken off: its foot (L.x, L.y, L.z) and the way it points (L.fall.dx, dz, a) follow its body. Returns 'bounce' the first time it hits the ground
 * hard (L.fall.hit: the speed of that, in radians a second about its foot), 'rest' when it has come to rest, otherwise ''.
 */
export function fall(L, dt) {
  const F = L.fall, B = F.body, going = B.update(dt); V.set(0, 1, 0).applyQuaternion(B.q); const l = Math.hypot(V.x, V.z); if (l > 0.02) { F.dx = V.x / l; F.dz = V.z / l; } F.a = Math.atan2(l, V.y);
  L.x = B.p.x - V.x * B.o.com; L.y = B.p.y - V.y * B.o.com; L.z = B.p.z - V.z * B.o.com;
  if (!F.bounced && F.a > 0.9 && B.hard > 1.5) { F.bounced = 1; F.hit = Math.min(6, B.hard / B.o.len + 0.6); return 'bounce'; }
  return going ? '' : 'rest';
}
