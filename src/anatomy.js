// The human body as signed-distance shapes (torso, limbs, hands, head and face), plus the rule that ties every point of a person
// (skin or clothes) to the 21 bones. Pure numbers, no three.js, so it runs in a web worker.
import { Field, smooth, clamp, mix } from './sdf.js';
import { B } from './rig.js';

/** Body proportions from a look. Everything is a multiplier around an average adult. */
export function bodyParams(look) {
  const F = !!look.female, b = look.build || {}, face = look.face || {};
  return {
    F,
    waist: (F ? 0.86 : 1) * (b.waist ?? 1), hips: (F ? 1.1 : 1) * (b.hips ?? 1), chest: (F ? 0.9 : 1) * (b.chest ?? 1), belly: b.belly ?? 0,
    arm: (F ? 0.86 : 1) * (b.arms ?? 1), leg: (F ? 0.92 : 1) * (b.legs ?? 1), bust: F ? (b.bust ?? 1) : 0, muscle: b.muscle ?? (F ? 0.25 : 0.6), shoulder: (F ? 0.94 : 1) * (b.shoulders ?? 1),
    neck: (F ? 0.84 : 1) * (b.neck ?? 1),
    face: { width: 1, jaw: F ? 0.86 : 1, chin: 1, nose: 1, noseLen: 1, brow: F ? 0.5 : 1, lips: F ? 1.05 : 1, ears: 1, cheeks: 1, eyeSpace: 1, eyeSize: 1, ...face },
  };
}

// ---------------------------------------------------------------- the body
export function torso(f, P) {
  const { F } = P, w = P.waist, h = P.hips, c = P.chest, bl = P.belly;
  f.loft([
    [0.80, 0, -0.012, 0.118 * h, 0.088],
    [0.86, 0, -0.012, 0.145 * h, 0.1],
    [0.93, 0, -0.012, 0.152 * h, 0.104],
    [1.00, 0, -0.004, 0.142 * mix(1, w, 0.8), 0.098 + bl * 0.02],
    [1.06, 0, 0.002, 0.136 * w, 0.096 + bl * 0.03],
    [1.13, 0, 0.006, 0.138 * w, 0.099 + bl * 0.026],
    [1.20, 0, 0.007, 0.148 * mix(w, c, 0.5), 0.104],
    [1.27, 0, 0.006, 0.154 * c, 0.111],
    [1.33, 0, 0.003, 0.159 * c, 0.112],
    [1.385, 0, -0.002, 0.146 * c, 0.1],
    [1.43, 0, -0.005, 0.108, 0.078],
    [1.47, 0, -0.006, 0.066, 0.064],
  ], 0.04);
  if (bl > 0) f.ellipsoid(0, 1.07, 0.07, 0.12 + bl * 0.012, 0.115, 0.075 + bl * 0.055, 0.05);
  if (F) for (const s of [1, -1]) f.sphere(s * 0.08, 1.285, 0.082, 0.068 * P.bust, 0.04);        // breasts
  else for (const s of [1, -1]) f.ellipsoid(s * 0.07, 1.322, 0.074, 0.074 * (0.9 + P.muscle * 0.2), 0.05, 0.034, 0.04); // chest muscles
  // shoulders and the slope of the trapezius
  for (const s of [1, -1]) {
    f.ellipsoid(s * 0.194 * P.shoulder, 1.37, 0.0, 0.044 * P.arm, 0.054 * P.arm, 0.048 * P.arm, 0.04);
    f.cone(s * 0.02, 1.47, -0.018, s * 0.155 * P.shoulder, 1.4, -0.004, 0.044 * P.neck, 0.032, 0.04);
    if (!F) f.ellipsoid(s * 0.118, 1.245, -0.04, 0.05, 0.1, 0.052, 0.04);                          // back muscles
  }
  // hips and seat
  for (const s of [1, -1]) {
    f.sphere(s * 0.07, 0.905, -0.058, 0.082 * h, 0.05);
    f.sphere(s * 0.09, 0.93, 0.0, 0.08 * mix(1, h, 0.5), 0.05);
  }
  f.ellipsoid(0, 0.885, 0.004, 0.09, 0.07, 0.086, 0.05);
}

export function arms(f, P) {
  const a = P.arm, m = P.muscle;
  for (const s of [1, -1]) {
    f.cone(s * 0.208, 1.37, 0.0, s * 0.234, 1.14, 0.014, 0.05 * a, 0.041 * a, 0.04);
    f.ellipsoid(s * 0.221, 1.275, 0.012, 0.045 * a * (0.95 + m * 0.1), 0.078, 0.047 * a, 0.03);   // biceps
    f.ellipsoid(s * 0.224, 1.265, -0.014, 0.042 * a, 0.075, 0.042 * a, 0.03);                     // triceps
    f.sphere(s * 0.236, 1.135, 0.012, 0.038 * a, 0.03);                                            // elbow
    f.cone(s * 0.236, 1.14, 0.016, s * 0.261, 0.905, 0.048, 0.041 * a, 0.027 * a, 0.03);
    f.ellipsoid(s * 0.245, 1.06, 0.022, 0.042 * a, 0.076, 0.046 * a, 0.03);                        // forearm muscle
  }
}

function hands(f, P) {
  const a = P.arm, g = P.F ? 0.9 : 1;
  for (const s of [1, -1]) {
    const X = (x) => s * x;
    f.ellipsoid(X(0.266), 0.862, 0.058, 0.0165 * g, 0.048 * g, 0.041 * g, 0.012);                 // palm, with the broad side facing front and back
    f.sphere(X(0.264), 0.905, 0.05, 0.027 * a, 0.02);                                              // wrist
    // four fingers: index at the front, little finger at the back, each two bones curling in a little towards the palm
    const fingers = [[0.033, 0.074, 0.0088], [0.012, 0.08, 0.009], [-0.009, 0.074, 0.0086], [-0.029, 0.058, 0.0078]];
    for (const [dz, len, r] of fingers) {
      const z = 0.058 + dz * g, L = len * g, k0 = 0.826, mid = k0 - L * 0.5, end = k0 - L * 0.93;
      f.cone(X(0.262), k0, z, X(0.2575), mid, z + 0.004, r * 1.05 * g, r * g, 0.004);
      f.cone(X(0.2575), mid, z + 0.004, X(0.2495), end, z + 0.011, r * g, r * 0.82 * g, 0.004);
    }
    f.cone(X(0.262), 0.872, 0.092, X(0.268), 0.838, 0.101, 0.0125 * g, 0.0095 * g, 0.008);         // thumb
    f.cone(X(0.268), 0.838, 0.101, X(0.268), 0.806, 0.105, 0.0095 * g, 0.0082 * g, 0.004);
  }
}

export function legs(f, P) {
  const l = P.leg, m = P.muscle;
  for (const s of [1, -1]) {
    f.cone(s * 0.098, 0.9, 0.002, s * 0.108, 0.525, 0.012, 0.088 * l, 0.058 * l, 0.04);
    f.ellipsoid(s * 0.106, 0.72, 0.024, 0.068 * l, 0.16, 0.074 * l, 0.04);                          // thigh front
    f.ellipsoid(s * 0.102, 0.74, -0.028, 0.066 * l, 0.15, 0.062 * l, 0.04);                         // back of the thigh
    f.sphere(s * 0.109, 0.505, 0.016, 0.05 * l, 0.05);                                             // knee
    f.cone(s * 0.109, 0.5, 0.012, s * 0.108, 0.095, 0.02, 0.052 * l, 0.031 * l, 0.03);
    f.ellipsoid(s * 0.108, 0.365, -0.012, 0.048 * l * (1 + m * 0.08), 0.105, 0.054 * l, 0.04);     // calf
    f.sphere(s * 0.108, 0.085, 0.02, 0.033, 0.02);                                                  // ankle
    f.cone(s * 0.108, 0.058, 0.012, s * 0.108, 0.03, 0.15, 0.036, 0.028, 0.02);                       // foot
    f.sphere(s * 0.108, 0.05, -0.026, 0.032, 0.02);                                                 // heel
  }
}

/** Just the feet (what shoes are made from). */
export function foot(f) {
  for (const s of [1, -1]) {
    f.sphere(s * 0.108, 0.085, 0.02, 0.033, 0.02);
    f.cone(s * 0.108, 0.058, 0.012, s * 0.108, 0.03, 0.15, 0.036, 0.028, 0.02);
    f.sphere(s * 0.108, 0.05, -0.026, 0.032, 0.02);
  }
}

/** Landmarks (metres): crown 1.775, eye line 1.667, base of the nose 1.612, mouth 1.588, chin 1.54. Returns the eyeballs for the polygon parts. */
function head(f, P) {
  const q = P.face, F = P.F, w = q.width, jw = q.jaw, eyes = [];
  // neck, set slightly forward at the top
  f.cone(0, 1.43, -0.008, 0, 1.585, 0.008, 0.054 * P.neck, 0.047 * P.neck, 0.04);
  if (!F) f.sphere(0, 1.505, 0.043, 0.0105, 0.012);                                               // Adam's apple
  // cranium and the plane of the forehead
  f.ellipsoid(0, 1.687, -0.012, 0.0775 * w, 0.088, 0.0975, 0.02);
  f.ellipsoid(0, 1.668, 0.0, 0.07 * w, 0.075, 0.084, 0.02);
  // face below: upper jaw and cheeks, lower jaw and chin
  f.ellipsoid(0, 1.614, 0.014, 0.053 * w * q.cheeks, 0.056, 0.066, 0.03);
  f.ellipsoid(0, 1.572, 0.01, 0.047 * w * jw, 0.032, 0.062, 0.025);
  for (const s of [1, -1]) {
    f.sphere(s * 0.04 * w * jw, 1.587, -0.014, 0.019 * jw, 0.025);                              // angle of the jaw
    f.ellipsoid(s * 0.046 * w * q.cheeks, 1.644, 0.034, 0.019 * q.cheeks, 0.016, 0.026 * q.cheeks, 0.02); // cheekbone
  }
  f.ellipsoid(0, 1.553, 0.062, 0.025 * q.chin * jw, 0.02 * q.chin, 0.022 * q.chin, 0.02);        // chin
  f.cone(-0.04 * w, 1.686, 0.077, 0.04 * w, 1.686, 0.077, 0.0105 * q.brow, 0.0105 * q.brow, 0.02); // brow ridge
  // eyes: a shallow socket, the lids round it; the eyeball itself is a separate polygon part
  for (const s of [1, -1]) {
    const ex = s * 0.0315 * q.eyeSpace, ey = 1.667, er = 0.0135 * q.eyeSize;
    f.ellipsoid(ex, ey, 0.108, 0.026, 0.0175, 0.0245, 0.01, true);                                // shallow socket round the eye
    f.ellipsoid(ex, ey + 0.0128, 0.0775, 0.0175, 0.0066, 0.0112, 0.006);                           // upper lid
    f.ellipsoid(ex, ey - 0.0128, 0.0765, 0.0165, 0.0056, 0.01, 0.006);                           // lower lid
    eyes.push([ex, ey, 0.0728, er]);
  }
  // nose
  const n = q.nose, nl = q.noseLen, tipY = 1.628 - (nl - 1) * 0.012, tipZ = 0.1 + (nl - 1) * 0.012;
  f.cone(0, 1.672, 0.082, 0, tipY + 0.004, tipZ - 0.006, 0.0098 * n, 0.0118 * n, 0.014);
  f.sphere(0, tipY - 0.003, tipZ + 0.0075, 0.0135 * n, 0.01);
  for (const s of [1, -1]) {
    f.sphere(s * 0.0128 * n, tipY - 0.01, tipZ - 0.006, 0.0098 * n, 0.01);                       // wings of the nose
    f.ellipsoid(s * 0.0078 * n, tipY - 0.0125, tipZ - 0.0035, 0.0048, 0.0042, 0.0075, 0.003, true); // nostrils
  }
  // mouth
  const lp = q.lips;
  f.ellipsoid(0, 1.5955, 0.0818, 0.0195, 0.0052 * lp, 0.0095, 0.005);                             // upper lip
  f.ellipsoid(0, 1.5805, 0.0808, 0.0182, 0.0066 * lp, 0.01, 0.005);                             // lower lip
  for (const s of [1, -1]) f.sphere(s * 0.0205, 1.5885, 0.0735, 0.0052, 0.01);                      // corners of the mouth
  f.ellipsoid(0, 1.5885, 0.0985, 0.0185, 0.0012, 0.0075, 0.0005, true);                            // the line between the lips
  // ears
  for (const s of [1, -1]) {
    f.ellipsoid(s * 0.0765 * w, 1.656, -0.006, 0.0075 * q.ears, 0.031 * q.ears, 0.0205 * q.ears, 0.006);
    f.sphere(s * 0.0765 * w, 1.626, -0.002, 0.0072 * q.ears, 0.008);
    f.ellipsoid(s * 0.0735 * w, 1.652, -0.002, 0.0045, 0.012, 0.009, 0.004, true);
  }
  return eyes;
}

/** The whole naked body; `.eyes` lists the eyeballs [x, y, z, radius]. */
export function bodyField(P) {
  const f = new Field();
  torso(f, P); arms(f, P); legs(f, P); hands(f, P); f.eyes = head(f, P);
  return f;
}
/** Only the shapes a garment is cut from (no face, hands or feet). */
export function torsoField(P, inflate) { const f = new Field().inflate(inflate); torso(f, P); return f; }
export function armsField(P, inflate) { const f = new Field().inflate(inflate); arms(f, P); return f; }
export function legsField(P, inflate) { const f = new Field().inflate(inflate); legs(f, P); return f; }

// ---------------------------------------------------------------- skin weights
/** Where a point is attached: up to four bones with weights, written to `idx` and `w` (arrays of 4). */
const tmpI = new Int32Array(14), tmpW = new Float32Array(14);
export function boneWeights(x, y, z, idx, w, legPull = 1, arms = true) {
  const ax = x < 0 ? -x : x, left = x >= 0;
  let n = 0; const put = (bone, wt) => { if (wt > 1e-4) { tmpI[n] = bone; tmpW[n] = wt; n++; } };
  const s1 = smooth(1.01, 1.15, y), s2 = smooth(1.19, 1.33, y), s3 = smooth(1.42, 1.49, y), s4 = smooth(1.515, 1.565, y);
  // arms
  // The arm hangs beside the body: its inner edge is at |x| ~0.2 from the elbow down, and the hip and thigh reach about as far (trousers
  // included). So the arm may only claim points beyond that outline there; closer in (shoulder joint, armpit) it starts at the torso's side.
  // Starting at 0.125 everywhere made the sides of the trousers and the shirt hem follow the swinging arms while running.
  const armEdge = 0.2 - 0.035 * smooth(0.95, 1.09, y) - 0.04 * smooth(1.12, 1.30, y), armSoft = 0.022 + 0.028 * smooth(1.1, 1.3, y);
  // `arms` is false for what never covers an arm (trousers, skirts, belts): a skirt flared out to the hands must not be swung by them.
  const wArm = !arms ? 0 : smooth(armEdge, armEdge + armSoft, ax) * (1 - smooth(1.40, 1.50, y)) * smooth(0.55, 0.75, y);
  // legs: each leg takes over from the hips below the seat, split down the middle
  // trousers split hard between the legs; a skirt (legPull < 1) shares the middle between both, otherwise it tears open down the front
  // and back whenever one leg swings forward and the other back
  const split = legPull < 1 ? 0.16 : 0.03;
  const wL = smooth(0.99, 0.86, y) * smooth(-split * 0.9, split, x) * (1 - smooth(0.18, 0.22, ax)) * legPull;
  const wR = smooth(0.99, 0.86, y) * smooth(-split * 0.9, split, -x) * (1 - smooth(0.18, 0.22, ax)) * legPull;
  let wArmL = left ? wArm : 0, wArmR = left ? 0 : wArm, total = wArmL + wArmR + wL + wR;
  let spineK = 1;
  if (total > 1) { const k = 1 / total; wArmL *= k; wArmR *= k; spineK = 0; } else spineK = 1 - total;
  const kk = total > 1 ? 1 / total : 1, legL = wL * kk, legR = wR * kk;
  // spine, neck and head
  put(B.Hips, (1 - s1) * spineK); put(B.Spine, s1 * (1 - s2) * spineK); put(B.Chest, s2 * (1 - s3) * spineK); put(B.Neck, s3 * (1 - s4) * spineK); put(B.Head, s4 * spineK);
  // arm: upper arm, forearm, hand
  const toFore = smooth(1.19, 1.07, y), toHand = smooth(0.945, 0.885, y);
  for (const [wa, U, Fo, H] of [[wArmL, B.LeftUpperArm, B.LeftForearm, B.LeftHand], [wArmR, B.RightUpperArm, B.RightForearm, B.RightHand]]) {
    if (wa <= 0) continue;
    put(U, wa * (1 - toFore)); put(Fo, wa * toFore * (1 - toHand)); put(H, wa * toFore * toHand);
  }
  // leg: thigh, shin, foot, toes
  const toShin = smooth(0.58, 0.44, y), toFoot = smooth(0.125, 0.05, y), toToe = smooth(0.085, 0.15, z);
  for (const [wl, T, S, Fo, To] of [[legL, B.LeftThigh, B.LeftShin, B.LeftFoot, B.LeftToeBase], [legR, B.RightThigh, B.RightShin, B.RightFoot, B.RightToeBase]]) {
    if (wl <= 0) continue;
    put(T, wl * (1 - toShin)); put(S, wl * toShin * (1 - toFoot)); put(Fo, wl * toShin * toFoot * (1 - toToe)); put(To, wl * toShin * toFoot * toToe);
  }
  // legPull < 1 (skirts): what the legs do not take stays on the hips
  if (legPull < 1) { let sum = 0; for (let i = 0; i < n; i++) sum += tmpW[i]; if (sum < 1) put(B.Hips, 1 - sum); }
  // keep the four heaviest
  for (let a = 0; a < 4; a++) {
    let best = -1, bw = 0;
    for (let i = 0; i < n; i++) if (tmpW[i] > bw) { bw = tmpW[i]; best = i; }
    if (best < 0) { idx[a] = 0; w[a] = 0; continue; }
    idx[a] = tmpI[best]; w[a] = bw; tmpW[best] = 0;
  }
  const sum = w[0] + w[1] + w[2] + w[3] || 1;
  w[0] /= sum; w[1] /= sum; w[2] /= sum; w[3] /= sum;
}

// ---------------------------------------------------------------- colours
const cache = new Map();
/** '#rrggbb' to linear [r, g, b] in 0..1 (what vertex colours expect). */
export function rgb(hex) {
  let c = cache.get(hex);
  if (!c) { const n = parseInt(hex.slice(1), 16), lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; c = [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]; cache.set(hex, c); }
  return c;
}
export const mixRgb = (a, b, t, out) => { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out; };

/** Cheap smooth value noise in 3D (0..1), used for freckles, stubble, hair streaks. */
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const h = (i, j, k) => { let n = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177 | 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), t = zf * zf * (3 - 2 * zf);
  const a = mix(mix(h(xi, yi, zi), h(xi + 1, yi, zi), u), mix(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v);
  const b = mix(mix(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), mix(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v);
  return mix(a, b, t);
}

export { clamp, smooth, mix };
