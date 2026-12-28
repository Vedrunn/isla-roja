// Calvin's clenched fist: how every finger joint is turned. Solved against his own skin by tools/people/detail/fist.py: the four fingers rolled in side by side with
// their pads on the palm, the thumb across the index and middle finger, and none of them sunk into another. The right hand is the mirror image. Used by herorig.js.
import * as THREE from 'three';

// the left hand's joints, thumb to little finger, three each, from the knuckle out (x y z w)
const JOINTS = [
  [-0.1756, -0.3803, 0.1814, 0.8898], [-0.0173, -0.3214, -0.2178, 0.9214], [0.0, -0.4221, -0.3504, 0.8361],
  [-0.014, -0.0328, -0.5914, 0.8056], [0.0, 0.0836, -0.61, 0.788], [0.0, 0.0226, -0.1647, 0.9861],
  [0.0441, 0.0841, -0.6649, 0.7409], [0.0, 0.1617, -0.6331, 0.757], [0.0, 0.0291, -0.1138, 0.9931],
  [-0.0116, 0.1393, -0.5804, 0.8022], [0.0, 0.2139, -0.6437, 0.7348], [0.0, 0.0465, -0.14, 0.9891],
  [0.0072, 0.2457, -0.5716, 0.7829], [0.0, 0.2194, -0.6008, 0.7687], [0.0, 0.022, -0.0601, 0.9979],
];
export const FIST_JOINTS = {
  L: JOINTS.map(([x, y, z, w]) => new THREE.Quaternion(x, y, z, w).normalize()),
  R: JOINTS.map(([x, y, z, w]) => new THREE.Quaternion(x, -y, -z, w).normalize()),
};
