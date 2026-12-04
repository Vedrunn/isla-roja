// The 21-bone skeleton shared by the game and by the person generator (pure data, so it also loads inside a worker).
// name, parent index, offset from the parent. The character faces +z; its left is +x.
export const RIG = [
  ['Hips', -1, 0, 0.96, 0], ['Spine', 0, 0, 0.12, 0], ['Chest', 1, 0, 0.18, 0], ['Neck', 2, 0, 0.2, 0], ['Head', 3, 0, 0.08, 0.01],
  ['LeftShoulder', 2, 0.1, 0.15, 0], ['LeftUpperArm', 5, 0.11, -0.02, 0], ['LeftForearm', 6, 0.03, -0.26, 0.02], ['LeftHand', 7, 0.02, -0.24, 0.03],
  ['RightShoulder', 2, -0.1, 0.15, 0], ['RightUpperArm', 9, -0.11, -0.02, 0], ['RightForearm', 10, -0.03, -0.26, 0.02], ['RightHand', 11, -0.02, -0.24, 0.03],
  ['LeftThigh', 0, 0.1, -0.03, 0], ['LeftShin', 13, 0.01, -0.43, 0.01], ['LeftFoot', 14, 0, -0.42, 0.01], ['LeftToeBase', 15, 0, -0.06, 0.12],
  ['RightThigh', 0, -0.1, -0.03, 0], ['RightShin', 17, -0.01, -0.43, 0.01], ['RightFoot', 18, 0, -0.42, 0.01], ['RightToeBase', 19, 0, -0.06, 0.12],
];
export const B = Object.fromEntries(RIG.map(([name], i) => [name, i]));
/** Where every joint sits in the rest pose, in metres. */
export const REST = (() => {
  const out = [];
  RIG.forEach(([, parent, x, y, z]) => { const p = parent < 0 ? [0, 0, 0] : out[parent]; out.push([p[0] + x, p[1] + y, p[2] + z]); });
  return out;
})();
