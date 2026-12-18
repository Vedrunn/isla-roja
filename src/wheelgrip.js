// Calvin's hands closed on the rim of a steering wheel: where the rim runs through the hand, and how every finger joint and the thumb are turned. Worked
// out against his own skin (each bone of each finger bent until its pad lies on a rim 2.9 cm thick, the thumb hooked under it the other way, nothing sunk in
// more than flesh gives), in the space of the left hand bone of the unscaled figure: x out of the back of the hand, -y along the fingers, z the thumb's
// side. The right hand is its mirror image. Used by atwheel.js (where the hand goes) and herorig.js (the fingers).
import * as THREE from 'three';

const T = -0.435, TZ = Math.sqrt(1 - T * T);          // the rim lies slantwise across the palm, nearer the fingertips on the index finger's side
export const RIM = {
  centre: [-0.0291, -0.08, -0.0115],                  // a point on the middle of the rim's tube
  along: [0, T, TZ],                                  // the way the rim runs, towards the thumb
  reach: [0, -TZ, T],                                 // square to it, the way the fingers go over it
  tube: 0.0145,                                       // the rim's radius (m, in the game)
};
// the left hand's joints, thumb to little finger, three each, from the knuckle out (x y z w)
const JOINTS = [
  [-0.5025, -0.4146, 0.185, 0.7358], [0, -0.2094, -0.1739, 0.9622], [0, -0.1563, -0.1298, 0.9791],
  [-0.0206, 0.0573, -0.4163, 0.9072], [0, 0.0349, -0.2547, 0.9664], [0, 0.0449, -0.3275, 0.9438],
  [-0.0022, 0.1078, -0.4227, 0.8998], [0, 0.1211, -0.4739, 0.8722], [0, 0.024, -0.0938, 0.9953],
  [0.016, 0.1657, -0.4891, 0.8562], [0, 0.1031, -0.3103, 0.945], [0, 0.053, -0.1594, 0.9858],
  [0.0521, 0.1909, -0.501, 0.8425], [0, 0.051, -0.1397, 0.9889], [0, 0.0395, -0.1082, 0.9933],
];
export const WHEEL_JOINTS = {
  L: JOINTS.map(([x, y, z, w]) => new THREE.Quaternion(x, y, z, w).normalize()),
  R: JOINTS.map(([x, y, z, w]) => new THREE.Quaternion(x, -y, -z, w).normalize()),
};
