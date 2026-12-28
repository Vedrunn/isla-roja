// Fighting with the fists and feet: the moves of a street brawler. Every move is a short list of key poses (the guard, a wind-up, the blow,
// the follow-through) played through smooth easing, so a punch coils the hips and shoulders, shoots out and snaps back instead of just
// swinging an arm. Moves chain: the next click cancels the end of the one that is going, and the body crossfades from where it was into the
// first pose of the next, so a combo (jab, cross, hook, uppercut, roundhouse) flows. Against a man on the ground there is a stomp.
//
// Poses are bone rotations (radians), the same conventions as humans.js: a limb swings forward with a negative x (thighs, arms), a knee
// bends with a positive x, an elbow with a negative x, y turns about the vertical, z spreads an arm or a leg out. The skeleton faces +z with its
// left side towards +x. A pose names only the bones that differ from the guard.
import { B } from './rig.js';

const ALIAS = {
  Hp: B.Hips, Sp: B.Spine, Ch: B.Chest, Hd: B.Head, LSh: B.LeftShoulder, RSh: B.RightShoulder,
  LU: B.LeftUpperArm, LF: B.LeftForearm, RU: B.RightUpperArm, RF: B.RightForearm, RH: B.RightHand,
  LT: B.LeftThigh, LS: B.LeftShin, LFt: B.LeftFoot, RT: B.RightThigh, RS: B.RightShin, RFt: B.RightFoot,
};
const LEG_BONES = new Set([B.LeftThigh, B.LeftShin, B.LeftFoot, B.RightThigh, B.RightShin, B.RightFoot]);
const NB = 21, USED = Object.values(ALIAS).filter((b) => b !== B.RightHand);
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A boxer's guard: left foot and shoulder forward, fists up by the chin, chin down, knees soft. */
const GUARD = {
  Hp: [0, -0.28, 0], Sp: [0.15, 0, 0], Ch: [0.05, -0.14, 0], Hd: [0.14, 0.32, 0], LSh: [0, -0.12, 0], RSh: [0, -0.1, 0],
  LU: [-0.95, -0.3, 0.22], LF: [-1.95, 0, 0], RU: [-0.85, 0.5, -0.2], RF: [-2.1, 0, 0],
  LT: [-0.4, 0.06, 0.12], LS: [0.4, 0, 0], LFt: [0.05, 0, 0], RT: [0.18, 0, -0.12], RS: [0.5, 0, 0], RFt: [0, 0, 0],
  dy: -0.07,
};
/** With the machete: the blade held up and ready at the hip, the left hand out in front. */
const BLADE_GUARD = {
  ...GUARD, Ch: [0.05, -0.2, 0], RSh: [0, -0.08, 0], RU: [-0.3, 0.1, -0.28], RF: [-1.5, 0, 0], RH: [0.1, 0, 0], LU: [-0.75, -0.3, 0.3], LF: [-1.45, 0, 0],
};
const dense = (o, guard = GUARD) => {
  const a = new Float32Array(NB * 3 + 1);
  for (const k of Object.keys(guard)) { if (k === 'dy') continue; a.set(guard[k], ALIAS[k] * 3); }
  a[NB * 3] = guard.dy;
  for (const [k, v] of Object.entries(o)) { if (k === 'dy') a[NB * 3] = v; else a.set(v, ALIAS[k] * 3); }
  return a;
};
const guardPose = dense({}), bladeGuard = dense({}, BLADE_GUARD);

const SWING = [-0.4, 0, 0.4], WIDE = [-0.8, -0.4, 0, 0.4, 0.8];   // (blows that come round from the side)
/**
 * len: seconds; hit: when (0..1) the blow lands; cancel: from when the next click may cut the recovery short; dmg; reach (m); legs: the legs
 * belong to the move (a kick); blade: with the machete; chain: straight after another cut he is wound up already, and the move begins this
 * far in (s); near: how close to the man he stands when it lands (nearer, and the fist or the shin would be in him); room: { reach, y, fan }: how far from his middle it goes, at what
 * height and to which sides (rad), so that he keeps that far from a wall (elbowroom.js); blend: how long the cut before it takes to run out into this one (s); step: when he steps in (0..1; otherwise up to the blow); sweep: how many men it goes through; power: how hard the victim is thrown; lunge: how far he steps in; keys: [time, pose, 'out'?] (the blow itself eases out)
 */
export const MOVES = {
  jab: {
    near: 0.95, room: { reach: 0.92, y: 1.25 }, len: 0.3, hit: 0.4, cancel: 0.55, dmg: 22, reach: 1.9, power: 0.45, lunge: 0.3,
    keys: [
      [0.16, { Ch: [0.05, -0.24, 0], LU: [-1.0, -0.3, 0.2], LF: [-2.15, 0, 0], Hd: [0.16, 0.3, 0] }],
      [0.4, { LSh: [0, -0.34, 0], Ch: [0.08, 0.14, 0], Sp: [0.22, 0, 0], Hp: [0, -0.1, 0], LU: [-1.52, -0.12, 0.06], LF: [-0.08, 0, 0], LT: [-0.55, 0.06, 0.1], LS: [0.3, 0, 0], dy: -0.09 }, 'out'],
      [0.6, { LSh: [0, -0.3, 0], Ch: [0.08, 0.1, 0], Sp: [0.2, 0, 0], LU: [-1.45, -0.12, 0.06], LF: [-0.2, 0, 0], LT: [-0.5, 0.06, 0.1], LS: [0.32, 0, 0], dy: -0.08 }],
    ],
  },
  cross: {
    near: 1.12, room: { reach: 0.98, y: 1.29 }, len: 0.4, hit: 0.46, cancel: 0.6, dmg: 34, reach: 1.95, power: 0.7, lunge: 0.4,
    keys: [
      [0.22, { Hp: [0, -0.52, 0], Ch: [0.06, -0.44, 0], Hd: [0.14, 0.55, 0], RSh: [0, -0.22, 0], RU: [-0.7, 0.7, -0.3], RF: [-2.3, 0, 0], RT: [0.3, 0, -0.12], RS: [0.75, 0, 0], dy: -0.11 }],
      [0.46, { Hp: [0, 0.28, 0], Ch: [0.1, 0.58, 0], Sp: [0.32, 0, 0], Hd: [0.1, -0.4, 0], RSh: [0, 0.42, 0], RU: [-1.55, 0.28, -0.1], RF: [-0.06, 0, 0], LU: [-1.15, -0.2, 0.2], LF: [-2.1, 0, 0], RT: [0.15, 0, -0.12], RS: [1.05, 0, 0], LT: [-0.62, 0, 0.1], LS: [0.45, 0, 0], dy: -0.1 }, 'out'],
      [0.64, { Hp: [0, 0.24, 0], Ch: [0.1, 0.52, 0], Sp: [0.3, 0, 0], RSh: [0, 0.38, 0], RU: [-1.45, 0.28, -0.1], RF: [-0.18, 0, 0], LU: [-1.1, -0.2, 0.2], LF: [-2.1, 0, 0], RT: [0.15, 0, -0.12], RS: [1.0, 0, 0], LT: [-0.6, 0, 0.1], LS: [0.45, 0, 0], dy: -0.1 }],
    ],
  },
  hook: {
    near: 0.92, room: { reach: 0.66, y: 1.33, fan: SWING }, len: 0.44, hit: 0.48, cancel: 0.62, dmg: 38, reach: 1.8, power: 0.85, lunge: 0.25,
    keys: [
      [0.24, { Hp: [0, -0.46, 0], Ch: [0.05, -0.48, 0], Hd: [0.12, 0.5, 0], LU: [-0.15, 0.4, 1.25], LF: [-1.05, 0, 0], LT: [-0.35, 0, 0.12], dy: -0.1 }],
      [0.5, { Hp: [0, 0.22, 0], Ch: [0.08, 0.66, 0], Sp: [0.2, 0, 0], Hd: [0.1, -0.35, 0], LSh: [0, -0.3, 0], LU: [-0.2, -0.95, 1.28], LF: [-1.5, 0, 0], RU: [-0.9, 0.5, -0.2], RF: [-2.1, 0, 0], LT: [-0.5, 0.2, 0.1], LS: [0.5, 0, 0], dy: -0.1 }, 'out'],
      [0.66, { Hp: [0, 0.2, 0], Ch: [0.08, 0.6, 0], Sp: [0.2, 0, 0], LU: [-0.25, -0.85, 1.25], LF: [-1.5, 0, 0], RU: [-0.9, 0.5, -0.2], RF: [-2.1, 0, 0], LT: [-0.5, 0.2, 0.1], dy: -0.09 }],
    ],
  },
  uppercut: {
    near: 0.9, room: { reach: 0.68, y: 1.35 }, len: 0.46, hit: 0.5, cancel: 0.64, dmg: 42, reach: 1.7, power: 1.0, lunge: 0.25,
    keys: [
      [0.26, { Hp: [0, -0.36, 0], Ch: [0.22, -0.36, 0], Sp: [0.38, 0, 0], Hd: [0.2, 0.4, 0], RU: [0.15, 0.35, -0.25], RF: [-1.1, 0, 0], RT: [0.25, 0, -0.12], RS: [0.95, 0, 0], LT: [-0.55, 0.06, 0.12], LS: [0.8, 0, 0], dy: -0.22 }],
      [0.52, { Hp: [0, 0.2, 0], Ch: [-0.1, 0.42, 0], Sp: [-0.06, 0, 0], Hd: [-0.06, -0.3, 0], RSh: [0, 0.3, 0], RU: [-1.25, 0.2, -0.12], RF: [-1.75, 0, 0], RT: [-0.2, 0, -0.12], RS: [0.2, 0, 0], LT: [-0.5, 0, 0.1], LS: [0.4, 0, 0], LU: [-1.1, -0.2, 0.2], dy: 0.0 }, 'out'],
      [0.68, { Hp: [0, 0.18, 0], Ch: [-0.06, 0.38, 0], Sp: [0, 0, 0], RSh: [0, 0.26, 0], RU: [-1.2, 0.2, -0.12], RF: [-1.8, 0, 0], RT: [-0.15, 0, -0.12], RS: [0.25, 0, 0], LT: [-0.5, 0, 0.1], LS: [0.42, 0, 0], dy: -0.03 }],
    ],
  },
  kick: {
    near: 1.3, room: { reach: 1.18, y: 0.92 }, len: 0.62, hit: 0.46, cancel: 0.68, dmg: 36, reach: 2.2, power: 1.0, lunge: 0.2, legs: true,
    keys: [
      [0.24, { RT: [-1.45, 0, -0.1], RS: [1.85, 0, 0], RFt: [0.5, 0, 0], LT: [0.05, 0, 0.05], LS: [0.15, 0, 0], Sp: [0.05, 0, 0], Ch: [-0.1, -0.1, 0], Hp: [0, -0.2, 0], LU: [-0.7, -0.2, 0.8], RU: [-0.6, 0.2, -0.8], LF: [-1.3, 0, 0], RF: [-1.3, 0, 0], dy: 0 }],
      [0.46, { RT: [-1.62, 0, -0.08], RS: [0.12, 0, 0], RFt: [0.4, 0, 0], LT: [0.05, 0, 0.05], LS: [0.12, 0, 0], Sp: [-0.14, 0, 0], Ch: [-0.24, -0.1, 0], Hp: [0, 0.1, 0], Hd: [0.1, 0.1, 0], LU: [-0.55, -0.2, 0.9], RU: [-0.5, 0.2, -0.9], LF: [-1.2, 0, 0], RF: [-1.2, 0, 0], dy: 0.01 }, 'out'],
      [0.62, { RT: [-1.5, 0, -0.08], RS: [0.3, 0, 0], RFt: [0.3, 0, 0], LT: [0.05, 0, 0.05], LS: [0.15, 0, 0], Sp: [-0.1, 0, 0], Ch: [-0.2, -0.1, 0], LU: [-0.6, -0.2, 0.9], RU: [-0.55, 0.2, -0.9], LF: [-1.2, 0, 0], RF: [-1.2, 0, 0], dy: 0 }],
    ],
  },
  roundhouse: {
    near: 1.35, room: { reach: 1.3, y: 0.88, fan: WIDE }, len: 0.72, hit: 0.5, cancel: 0.74, dmg: 46, reach: 2.2, power: 1.25, lunge: 0.15, legs: true,
    keys: [
      [0.28, { Hp: [0, -0.7, 0], Ch: [0, -0.36, 0], RT: [-0.7, 0, -0.95], RS: [1.65, 0, 0], RFt: [0.4, 0, 0], LT: [0, 0, 0.05], LS: [0.2, 0, 0], LU: [-0.5, 0, 0.8], RU: [-0.4, 0, -0.9], LF: [-0.9, 0, 0], RF: [-0.9, 0, 0], Sp: [0.05, 0, 0], dy: -0.02 }],
      [0.52, { Hp: [0, 0.72, 0], Ch: [-0.1, 0.2, 0], RT: [-1.25, 0.7, -0.5], RS: [0.2, 0, 0], RFt: [0.3, 0, 0], LT: [0, 0, 0.05], LS: [0.25, 0, 0], Sp: [-0.2, 0, 0], LU: [-0.2, 0, 1.2], RU: [-0.3, 0, -1.1], LF: [-0.5, 0, 0], RF: [-0.5, 0, 0], Hd: [0.05, -0.5, 0], dy: 0 }, 'out'],
      [0.72, { Hp: [0, 0.78, 0], Ch: [-0.08, 0.2, 0], RT: [-1.15, 0.65, -0.45], RS: [0.35, 0, 0], LT: [0, 0, 0.05], LS: [0.25, 0, 0], Sp: [-0.15, 0, 0], LU: [-0.25, 0, 1.15], RU: [-0.35, 0, -1.05], LF: [-0.6, 0, 0], RF: [-0.6, 0, 0], dy: 0 }],
    ],
  },
  stomp: {
    len: 0.56, hit: 0.5, cancel: 0.7, dmg: 30, reach: 1.6, power: 0.6, lunge: 0.0, legs: true,
    keys: [
      [0.28, { RT: [-1.55, 0, -0.12], RS: [1.55, 0, 0], RFt: [0.4, 0, 0], LT: [-0.1, 0, 0.08], LS: [0.3, 0, 0], Sp: [0.12, 0, 0], Ch: [-0.05, 0, 0], Hp: [0, -0.1, 0], LU: [-0.6, 0, 0.9], RU: [-0.5, 0, -0.9], LF: [-0.9, 0, 0], RF: [-0.9, 0, 0], dy: 0.0 }],
      [0.52, { RT: [-0.6, 0, -0.1], RS: [0.2, 0, 0], RFt: [-0.1, 0, 0], Sp: [0.5, 0, 0], Ch: [0.2, 0, 0], Hd: [0.3, 0, 0], Hp: [0, -0.05, 0], LT: [-0.45, 0, 0.1], LS: [0.8, 0, 0], LU: [-0.9, 0, 0.5], RU: [-0.8, 0, -0.5], LF: [-0.9, 0, 0], RF: [-0.9, 0, 0], dy: -0.13 }, 'out'],
      [0.7, { RT: [-0.55, 0, -0.1], RS: [0.25, 0, 0], Sp: [0.45, 0, 0], Ch: [0.18, 0, 0], LT: [-0.45, 0, 0.1], LS: [0.8, 0, 0], LU: [-0.9, 0, 0.5], RU: [-0.8, 0, -0.5], dy: -0.12 }],
    ],
  },
  // the machete. RH: x cocks the wrist back (-) or lays the blade out along the arm (+), y rolls the palm up (-) or down (+), so that the edge leads
  slash: { near: 1.35, room: { reach: 1.2, y: 1.2, fan: WIDE }, // from the right shoulder down across to the left hip
    len: 0.62, hit: 0.484, cancel: 0.64, chain: 0.11, dmg: 55, reach: 2.35, power: 0.9, lunge: 0.45, blade: true,
    keys: [
      [0.26, { Sp: [0.06, -0.1, 0], Ch: [0.02, -0.5, 0], Hd: [0.1, 0.5, 0], RSh: [0, -0.25, 0], RU: [-1.75, -0.95, -0.25], RF: [-1.5, 0, 0], RH: [-0.35, -0.5, 0], LU: [-0.9, -0.3, 0.35], LF: [-1.4, 0, 0] }],
      [0.46, { Sp: [0.22, 0.05, 0], Ch: [0.15, 0.3, 0], Hd: [0.1, -0.25, 0], RSh: [0, 0.3, 0], RU: [-1.35, 0.15, -0.05], RF: [-0.3, 0, 0], RH: [0.75, -0.9, 0], LU: [-0.3, -0.1, 0.6], LF: [-1.3, 0, 0] }, 'out'],
      [0.66, { Sp: [0.3, 0.1, 0], Ch: [0.22, 0.6, 0], Hd: [0.08, -0.5, 0], RSh: [0, 0.35, 0], RU: [-0.85, 0.95, 0], RF: [-0.55, 0, 0], RH: [0.6, -0.9, 0], LU: [0.1, 0, 0.6], LF: [-1.1, 0, 0] }],
    ],
  },
  backslash: { near: 1.35, room: { reach: 1.15, y: 1.2, fan: WIDE }, // back again, from the left shoulder out to the right
    len: 0.56, hit: 0.473, cancel: 0.66, chain: 0.08, dmg: 50, reach: 2.35, power: 0.85, lunge: 0.35, blade: true,
    keys: [
      [0.24, { Sp: [0.15, 0.1, 0], Ch: [0.1, 0.6, 0], Hd: [0.1, -0.4, 0], RSh: [0, 0.35, 0], RU: [-1.5, 1.1, 0], RF: [-1.7, 0, 0], RH: [-0.2, 0.6, 0], LU: [-0.2, 0, 0.6], LF: [-1.2, 0, 0] }],
      [0.46, { Sp: [0.18, 0, 0], Ch: [0.1, -0.05, 0], Hd: [0.1, 0, 0], RSh: [0, 0, 0], RU: [-1.45, 0, -0.1], RF: [-0.2, 0, 0], RH: [0.75, 0.9, 0], LU: [-0.4, 0, 0.6], LF: [-1.2, 0, 0] }, 'out'],
      [0.64, { Sp: [0.12, -0.05, 0], Ch: [0.05, -0.45, 0], Hd: [0.1, 0.4, 0], RSh: [0, -0.2, 0], RU: [-1.3, -0.95, -0.2], RF: [-0.3, 0, 0], RH: [0.5, 0.9, 0], LU: [-0.7, -0.2, 0.4], LF: [-1.3, 0, 0] }],
    ],
  },
  chop: { near: 1.35, room: { reach: 1.2, y: 1.1 }, // over the head and straight down
    len: 0.72, hit: 0.472, cancel: 0.76, blend: 0.23, dmg: 100, reach: 2.3, power: 1.2, lunge: 0.5, blade: true,
    keys: [
      [0.32, { Sp: [-0.1, 0, 0], Ch: [-0.2, -0.2, 0], Hd: [0.2, 0.2, 0], RSh: [0, -0.1, 0], RU: [-2.75, -0.1, -0.15], RF: [-1.35, 0, 0], RH: [-0.5, 0, 0], LU: [-1.1, -0.3, 0.3], LF: [-1.3, 0, 0] }],
      [0.5, { Sp: [0.42, 0, 0], Ch: [0.28, 0.2, 0], Hd: [-0.1, -0.1, 0], RSh: [0, 0.15, 0], RU: [-1.75, 0.1, 0], RF: [-0.2, 0, 0], RH: [0.6, 0, 0], LU: [-0.3, 0, 0.4], LF: [-1.2, 0, 0] }, 'out'],
      [0.7, { Sp: [0.5, 0, 0], Ch: [0.3, 0.3, 0], Hd: [-0.15, -0.2, 0], RSh: [0, 0.15, 0], RU: [-0.95, 0.25, 0], RF: [-0.25, 0, 0], RH: [0.6, 0, 0], LU: [0.1, 0, 0.4], LF: [-1.1, 0, 0] }],
    ],
  },
  heavy: { near: 1.35, room: { reach: 1.25, y: 1, fan: WIDE }, // the strong one (right click): the blade drawn right back, a step in, and through everybody in front of him with his whole weight
    len: 1.02, hit: 0.549, cancel: 0.84, chain: 0.04, blend: 0.24, dmg: 160, reach: 2.6, power: 1.25, lunge: 0.8, step: [0.33, 0.52], sweep: 3, blade: true,
    keys: [
      [0.34, { Hp: [0, -0.7, 0], Sp: [-0.05, -0.25, 0], Ch: [-0.05, -0.6, 0], Hd: [0.1, 0.9, 0], RSh: [0, -0.3, 0], RU: [-2.3, -0.9, -0.4], RF: [-1.6, 0, 0], RH: [-0.5, -0.4, 0], LU: [-1.45, -0.3, 0.2], LF: [-0.5, 0, 0] }],
      [0.55, { Hp: [0, 0.1, 0], Sp: [0.35, 0.1, 0], Ch: [0.2, 0.35, 0], Hd: [0, -0.3, 0], RSh: [0, 0.3, 0], RU: [-1.4, 0.15, -0.05], RF: [-0.25, 0, 0], RH: [0.75, -0.8, 0], LU: [0, -0.1, 0.6], LF: [-1.2, 0, 0], LT: [-0.8, 0, 0.1], LS: [0.6, 0, 0], dy: -0.12 }, 'out'],
      [0.78, { Hp: [0, 0.4, 0], Sp: [0.5, 0.2, 0], Ch: [0.3, 0.6, 0], Hd: [-0.1, -0.6, 0], RSh: [0, 0.35, 0], RU: [-0.75, 0.95, 0], RF: [-0.5, 0, 0], RH: [0.6, -0.9, 0], LU: [0.4, 0, 0.5], LF: [-1.0, 0, 0], LT: [-0.85, 0, 0.1], LS: [0.7, 0, 0], dy: -0.15 }],
    ],
  },
};
// two blows that exist only as Blender clips (tools/people/anim/clips_combat.py), named by `clip`: the right hook that ends the combo's four, and the heavy
// overhand right that is one of the finishers. Their keys (the cross's) only pose him if the clip file is missing.
MOVES.hook_r = { near: 0.95, room: { reach: 0.7, y: 1.35, fan: SWING }, len: 0.5, hit: 0.52, cancel: 0.7, dmg: 36, reach: 1.8, power: 0.9, lunge: 0.25, clip: 'COMBAT_Hook_Right', keys: [...MOVES.cross.keys] };
MOVES.overhand = { near: 1.14, room: { reach: 1, y: 1.33 }, len: 0.62, hit: 0.61, cancel: 0.8, dmg: 52, reach: 1.9, power: 1.25, lunge: 0.2, clip: 'COMBAT_Punch_Heavy', keys: [...MOVES.cross.keys] };
// resolve every pose into a full array, and note which bones each move uses
for (const m of Object.values(MOVES)) { m.keys = m.keys.map(([t, p, e]) => ({ t, p: dense(p, m.blade ? BLADE_GUARD : GUARD), out: e === 'out' })); }

/** Fill `out` with the pose of move `m` at progress `u` (0..1). */
function sample(m, u, out) {
  const K = m.keys, guardPose0 = m.blade ? bladeGuard : guardPose;
  let a = guardPose0, ta = 0, b = K[0].p, tb = K[0].t, fast = false;
  if (u >= K[K.length - 1].t) { a = K[K.length - 1].p; ta = K[K.length - 1].t; b = guardPose0; tb = 1; }
  else { let i = 0; while (i < K.length - 1 && u >= K[i + 1].t) i++; if (u >= K[0].t) { a = K[i].p; ta = K[i].t; b = K[i + 1].p; tb = K[i + 1].t; fast = K[i + 1].out; } else fast = false; }
  let k = Math.min(1, Math.max(0, (u - ta) / (tb - ta || 1)));
  k = fast ? 1 - (1 - k) * (1 - k) * (1 - k) : k * k * (3 - 2 * k);
  for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  return out;
}

const SA = new Float32Array(NB * 3 + 1), SB = new Float32Array(NB * 3 + 1);
/**
 * Pose a person fighting. `p`: rotations per bone ([x, y, z]); `fight` 0..1: how much the guard is up; `cur` { id, u }: the move that is going
 * (or null: just the guard); `from` { id, u }: the move that was cut short by the one that is going, `mix` 0..1 how far the crossfade is;
 * `move` 0..1: how much he is walking or running (the legs keep going). Returns how far the hips drop (m).
 */
export function fightPose(p, fight, cur, from, mix, move, blade = false) {
  if (fight < 0.001) return 0;
  const m = cur && MOVES[cur.id];
  if (m) sample(m, cur.u, SA); else SA.set(blade ? bladeGuard : guardPose);
  if (from && mix < 1) { const f = MOVES[from.id]; if (f) { sample(f, from.u, SB); for (let i = 0; i < SA.length; i++) SA[i] = SB[i] + (SA[i] - SB[i]) * mix * mix * (3 - 2 * mix); } }
  const arms = fight * (1 - 0.25 * move), legs = m && m.legs ? Math.max(fight, 1) : fight * (1 - 0.85 * move);
  for (const i of USED) {
    const r = p[i], t = LEG_BONES.has(i) ? legs : arms, j = i * 3;
    r[0] += (SA[j] - r[0]) * t; r[1] += (SA[j + 1] - r[1]) * t; r[2] += (SA[j + 2] - r[2]) * t;
  }
  return SA[NB * 3] * fight;
}
