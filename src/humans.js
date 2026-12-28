// Animated people: one skinned body on a 21-bone skeleton, posed in code.
// The bodies themselves (skin, face, hair, clothes) are modelled by person.js in web workers, see people.js. Until a person's real model has
// been built, a cheap low-poly stand-in (made below) is drawn in its place.
// Bone names and rest positions follow the user's HumanoidRig_21Bones, so a model on that rig can replace the body.
// A hero (herorig.js: Calvin) has a full skeleton of 137 bones instead; its first 21 are these, posed the same way, and the rest follow them.
import * as THREE from 'three';
import { RIG, B } from './rig.js';
import { HERO_RIGS, heroBones, HeroFollow, handsOf, GRIPPING } from './herorig.js';
import { peopleMaterial } from './peopleshader.js';
import { heroMaterial } from './heroshader.js';
import { personGeometry, decorate } from './people.js';

// ---------------------------------------------------------------- wardrobe
const BASE = { skin: '#c08a62', shirt: '#f2efe6', sleeves: 'short', pants: '#3a3a40', belt: '#2a1c14', shoes: '#241a14', hair: '#2b1b12', style: 'short', hat: null };
import { LOOKS, CIVILIANS } from './looks.js';
import { fightPose } from './melee.js';
import { poseBones } from './clips.js';
import { CalvinMove } from './calvinmove.js';
import { FootLock } from './footlock.js';
import { FootShade } from './footshade.js';
import { now } from './deaths.js';
import { Motion, footing } from './anim.js';
import { ground } from './ground.js';
import { showCount } from './viewcull.js';
import { restWhile } from './statics.js';
export { LOOKS, CIVILIANS };

// ---------------------------------------------------------------- body builder
const colors = new Map();
const rgb = (hex) => { if (!colors.has(hex)) colors.set(hex, new THREE.Color(hex)); return colors.get(hex); };
const shade = (hex, k) => '#' + rgb(hex).clone().multiplyScalar(k).getHexString();
const one = (bone) => [[bone, 1]];
const mix = (a, b, t) => [[a, 1 - t], [b, t]];

class Builder {
  constructor() { this.pos = []; this.col = []; this.si = []; this.sw = []; this.idx = []; }
  vert(x, y, z, color, bones) {
    this.pos.push(x, y, z);
    const c = rgb(color); this.col.push(c.r, c.g, c.b);
    for (let i = 0; i < 4; i++) { this.si.push(bones[i]?.[0] ?? 0); this.sw.push(bones[i]?.[1] ?? 0); }
    return this.pos.length / 3 - 1;
  }
  /** Rings from bottom to top: [y, x, z, rx, rz, color, bones]. color and bones may be functions of (angle, x, z). */
  tube(rings, seg = 10, caps = true) {
    const rows = rings.map(([y, x, z, rx, rz, color, bones]) => Array.from({ length: seg }, (_, k) => {
      const a = (k / seg) * Math.PI * 2, px = x + Math.sin(a) * rx, pz = z + Math.cos(a) * rz;
      return this.vert(px, y, pz, typeof color === 'function' ? color(a, px, pz) : color, typeof bones === 'function' ? bones(a, px, pz) : bones);
    }));
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < seg; k++) {
      const a = rows[i][k], b = rows[i][(k + 1) % seg], c = rows[i + 1][(k + 1) % seg], d = rows[i + 1][k];
      this.idx.push(a, b, c, a, c, d);
    }
    if (!caps) return;
    for (const [i, up] of [[0, false], [rows.length - 1, true]]) {
      const [y, x, z, , , color, bones] = rings[i];
      const mid = this.vert(x, y, z, typeof color === 'function' ? color(0, x, z) : color, typeof bones === 'function' ? bones(0, x, z) : bones);
      for (let k = 0; k < seg; k++) {
        const a = rows[i][k], b = rows[i][(k + 1) % seg];
        if (up) this.idx.push(mid, a, b); else this.idx.push(mid, b, a);
      }
    }
  }
  ball(x, y, z, rx, ry, rz, color, bones, seg = 8) {
    this.tube([-0.95, -0.7, -0.25, 0.25, 0.7, 0.95].map((v) => {
      const r = Math.sqrt(1 - v * v);
      return [y + v * ry, x, z, rx * r, rz * r, color, bones];
    }), seg);
  }
  box(x, y, z, w, h, d, color, bones) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), p = g.attributes.position, base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) this.vert(p.getX(i), p.getY(i), p.getZ(i), color, bones);
    for (const i of g.index.array) this.idx.push(base + i);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.5);
    return g;
  }
}

function buildBody(look) {
  const L = { ...BASE, ...look }, b = new Builder(), f = !!L.female;
  const { Hips, Spine, Chest, Neck, Head } = B;

  // torso
  const waist = f ? 0.122 : 0.142, hip = f ? 0.172 : 0.165, shoulder = f ? 0.178 : 0.205;
  const low = L.skirt || L.pants;
  b.tube([
    [0.86, 0, 0, 0.12, 0.085, low, one(Hips)],
    [0.92, 0, 0, hip, 0.108, low, one(Hips)],
    [0.975, 0, 0, waist + 0.012, 0.1, low, mix(Hips, Spine, 0.3)],
    [0.977, 0, 0, waist + 0.015, 0.103, L.belt, mix(Hips, Spine, 0.3)],
    [1.012, 0, 0, waist + 0.013, 0.102, L.belt, mix(Hips, Spine, 0.45)],
    [1.014, 0, 0, waist + 0.007, 0.098, L.shirt, mix(Hips, Spine, 0.5)],
    [1.09, 0, 0, waist, 0.095, L.shirt, one(Spine)],
    [1.18, 0, 0.002, waist + 0.02, 0.105, L.shirt, mix(Spine, Chest, 0.5)],
    [1.27, 0, f ? 0.012 : 0.004, shoulder - 0.018, f ? 0.128 : 0.12, L.shirt, one(Chest)],
    [1.35, 0, 0.004, shoulder, 0.116, L.shirt, one(Chest)],
    [1.41, 0, 0, shoulder - 0.014, 0.1, L.shirt, one(Chest)],
    [1.45, 0, 0, 0.115, 0.074, L.shirt, one(Chest)],
    [1.472, 0, 0.004, 0.062, 0.058, L.shirt, mix(Chest, Neck, 0.4)],
  ], 12);
  if (L.pleats) for (const x of [0.065, -0.065]) {
    b.box(x, 1.13, 0.106, 0.012, 0.22, 0.012, shade(L.shirt, 0.82), one(Spine));
    b.box(x, 1.29, 0.121, 0.012, 0.14, 0.012, shade(L.shirt, 0.82), one(Chest));
  }
  for (const side of [1, -1]) b.box(side * 0.038, 1.445, 0.07, 0.05, 0.022, 0.03, shade(L.shirt, 0.9), one(Chest)); // collar
  if (L.police) {
    b.box(0.085, 1.33, 0.121, 0.042, 0.052, 0.012, '#d9a441', one(Chest));   // badge
    b.box(0, 0.995, 0.106, 0.05, 0.032, 0.012, '#c9a24f', one(Hips));        // buckle
    b.box(-0.18, 0.91, 0.01, 0.05, 0.14, 0.085, '#14110e', one(Hips));       // holster
    for (const side of [1, -1]) b.box(side * 0.14, 1.445, 0, 0.09, 0.016, 0.05, '#14213c', one(Chest));
  }

  // neck and head
  b.tube([[1.43, 0, 0.004, 0.052, 0.052, L.skin, mix(Chest, Neck, 0.6)], [1.505, 0, 0.008, 0.047, 0.047, L.skin, one(Neck)], [1.56, 0, 0.012, 0.046, 0.046, L.skin, one(Head)]], 8, false);
  const bald = L.style === 'bald';
  const scalp = (y) => (a) => {
    const back = Math.cos(a) < -0.1, side = Math.abs(Math.sin(a)) > 0.8;
    if (bald) return back && y < 1.69 && y > 1.62 ? L.hair : L.skin;
    return y >= 1.728 || (back && y >= 1.6) || (side && y >= 1.69) ? L.hair : L.skin;
  };
  b.tube([[1.535, 0.025, 0.045, 0.048], [1.556, 0.025, 0.068, 0.076], [1.585, 0.02, 0.082, 0.092], [1.62, 0.015, 0.092, 0.101], [1.66, 0.012, 0.096, 0.108],
    [1.70, 0.008, 0.095, 0.107], [1.73, 0.006, 0.085, 0.098], [1.756, 0.004, 0.063, 0.075], [1.772, 0.003, 0.03, 0.038]]
    .map(([y, z, rx, rz]) => [y, 0, z, rx, rz, scalp(y), one(Head)]), 12);
  for (const side of [1, -1]) {
    b.box(side * 0.034, 1.664, 0.116, 0.022, 0.011, 0.008, '#f4efe6', one(Head));   // eyes
    b.box(side * 0.032, 1.664, 0.1205, 0.01, 0.01, 0.004, '#1a120c', one(Head));
    b.box(side * 0.035, 1.684, 0.116, 0.034, 0.008, 0.01, shade(L.hair, 0.8), one(Head)); // brows
    b.ball(side * 0.099, 1.645, 0.005, 0.012, 0.028, 0.019, shade(L.skin, 0.92), one(Head), 6); // ears
  }
  b.ball(0, 1.632, 0.119, 0.014, 0.022, 0.017, shade(L.skin, 0.95), one(Head), 6);   // nose
  b.box(0, 1.592, 0.11, 0.036, 0.008, 0.008, f ? '#9a2f36' : shade(L.skin, 0.62), one(Head));
  if (L.moustache) b.box(0, 1.607, 0.117, 0.056, 0.012, 0.01, shade(L.hair, 0.9), one(Head));
  if (L.style === 'long') b.ball(0, 1.6, -0.055, 0.108, 0.17, 0.065, L.hair, mix(Head, Neck, 0.25), 10);
  if (L.style === 'bun') b.ball(0, 1.7, -0.115, 0.055, 0.055, 0.05, L.hair, one(Head));

  const hat = L.hat;
  if (hat?.type === 'straw') b.tube([
    [1.724, 0, 0.004, 0.178, 0.192, hat.color, one(Head)], [1.738, 0, 0.004, 0.182, 0.196, hat.color, one(Head)],
    [1.739, 0, 0.004, 0.108, 0.12, hat.band, one(Head)], [1.762, 0, 0.003, 0.106, 0.118, hat.band, one(Head)],
    [1.763, 0, 0.003, 0.105, 0.117, hat.color, one(Head)], [1.815, 0, 0, 0.092, 0.102, hat.color, one(Head)], [1.828, 0, 0, 0.06, 0.07, hat.color, one(Head)],
  ], 14);
  if (hat?.type === 'police' || hat?.type === 'cap') {
    const flare = hat.type === 'police' ? 0.128 : 0.102;
    b.tube([[1.72, 0, 0.006, 0.101, 0.114, hat.band, one(Head)], [1.746, 0, 0.006, 0.104, 0.117, hat.band, one(Head)],
      [1.747, 0, 0.006, 0.105, 0.118, hat.color, one(Head)], [1.795, 0, 0.004, flare, flare + 0.008, hat.color, one(Head)], [1.812, 0, 0, flare - 0.02, flare - 0.012, hat.color, one(Head)]], 14);
    b.box(0, 1.727, 0.137, 0.135, 0.012, 0.058, '#0d0d10', one(Head)); // peak
    if (hat.type === 'police') b.box(0, 1.77, 0.128, 0.032, 0.036, 0.012, '#d9a441', one(Head));
  }
  if (hat?.type === 'beret') b.ball(0.018, 1.752, -0.004, 0.118, 0.042, 0.128, hat.color, one(Head), 12);
  if (hat?.type === 'scarf') b.ball(0, 1.73, -0.018, 0.112, 0.062, 0.118, hat.color, one(Head), 12);

  // arms and legs
  for (const [side, Upper, Fore, Hand] of [[1, B.LeftUpperArm, B.LeftForearm, B.LeftHand], [-1, B.RightUpperArm, B.RightForearm, B.RightHand]]) {
    const cut = L.sleeves === 'long' ? 0.9 : 1.225, cloth = (y) => (y >= cut ? L.shirt : L.skin);
    const k = f ? 0.86 : 1;
    const rings = [[0.89, 0.258, 0.048, 0.027, one(Fore)], [0.94, 0.255, 0.042, 0.032, one(Fore)], [1.02, 0.25, 0.034, 0.039, one(Fore)],
      [1.10, 0.244, 0.025, 0.042, mix(Fore, Upper, 0.2)], [1.135, 0.241, 0.021, 0.042, mix(Fore, Upper, 0.5)], [1.17, 0.237, 0.018, 0.044, mix(Fore, Upper, 0.82)],
      [1.223, 0.232, 0.013, 0.048, one(Upper)], [1.227, 0.231, 0.013, L.sleeves === 'long' ? 0.049 : 0.055, one(Upper)],
      [1.34, 0.219, 0.003, 0.06, one(Upper)], [1.39, 0.206, 0, 0.064, mix(Upper, Chest, 0.3)], [1.432, 0.183, 0, 0.046, mix(Upper, Chest, 0.55)]];
    b.tube(rings.map(([y, x, z, r, bones]) => [y, side * x, z, r * k, r * k, cloth(y + 0.001), bones]), 8);
    b.ball(side * 0.263, 0.843, 0.056, 0.023 * k, 0.056, 0.037 * k, L.skin, one(Hand));
    b.box(side * 0.245, 0.855, 0.088, 0.018, 0.05, 0.02, L.skin, one(Hand)); // thumb
  }
  for (const [side, Thigh, Shin, Foot, Toe] of [[1, B.LeftThigh, B.LeftShin, B.LeftFoot, B.LeftToeBase], [-1, B.RightThigh, B.RightShin, B.RightFoot, B.RightToeBase]]) {
    const leg = L.skirt ? L.skin : L.pants, k = f ? 0.84 : 1;
    b.tube([[0.085, 0.11, 0.02, 0.041, one(Shin)], [0.15, 0.11, 0.018, 0.045, one(Shin)], [0.29, 0.11, 0.01, 0.058, one(Shin)], [0.4, 0.11, 0.01, 0.054, one(Shin)],
      [0.47, 0.11, 0.01, 0.056, mix(Shin, Thigh, 0.25)], [0.505, 0.11, 0.01, 0.058, mix(Shin, Thigh, 0.5)], [0.545, 0.109, 0.008, 0.062, mix(Shin, Thigh, 0.82)],
      [0.68, 0.106, 0.004, 0.074, one(Thigh)], [0.82, 0.101, 0.002, 0.084, one(Thigh)], [0.925, 0.092, 0, 0.087, mix(Thigh, Hips, 0.4)], [0.99, 0.07, 0, 0.066, one(Hips)]]
      .map(([y, x, z, r, bones]) => [y, side * x, z, r * k, r * k, leg, bones]), 9);
    const toe = (a, x, z) => (z > 0.1 ? mix(Foot, Toe, 0.7) : one(Foot));
    b.tube([[0.002, 0.052, 0.115, shade(L.shoes, 0.6)], [0.018, 0.055, 0.118, shade(L.shoes, 0.6)], [0.019, 0.054, 0.117, L.shoes], [0.048, 0.054, 0.108, L.shoes],
      [0.072, 0.046, 0.08, L.shoes], [0.1, 0.044, 0.05, L.shoes]]
      .map(([y, rx, rz, color], i) => [y, side * 0.11, [0.052, 0.052, 0.052, 0.048, 0.034, 0.022][i], rx * k, rz * k, color, toe]), 10);
  }
  if (L.skirt) {
    const sway = (t) => (a, x) => [[Hips, 1 - t], [x >= 0 ? B.LeftThigh : B.RightThigh, t]];
    b.tube([[0.56, 0, 0.004, 0.225, 0.17, L.skirt, sway(0.78)], [0.72, 0, 0.002, 0.205, 0.145, L.skirt, sway(0.62)], [0.86, 0, 0, 0.185, 0.122, L.skirt, sway(0.3)], [0.975, 0, 0, waist + 0.016, 0.106, L.skirt, one(Hips)]], 14, false);
  }
  return b.geometry();
}

const stands = new Map();
const stand = (look) => { if (!stands.has(look)) stands.set(look, decorate(buildBody(LOOKS[look]))); return stands.get(look); };
/** The model of a look at a level of detail (0 the player's own, 1 near, 2 middle, 3 far): the stand-in until the real one is built. */
const body = (look, level = 1) => personGeometry(look, LOOKS[look], level, () => stand(look));
const material = () => peopleMaterial();

// ---------------------------------------------------------------- posing
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
/** Blend bone `i` of pose `p` towards rotation (x, y, z). */
function to(p, i, x, y, z, t) { const r = p[i]; r[0] += (x - r[0]) * t; r[1] += (y - r[1]) * t; r[2] += (z - r[2]) * t; }

/** Fill `p` (rotations per bone) from blend weights `w`; returns the height of the hips. */
function compose(p, w, phase, time, s) {
  for (const r of p) r[0] = r[1] = r[2] = 0;
  const move = w.move, run = w.run, c = w.crouch;
  let hips = 0.96;

  // standing: breathing, arms easy at the sides
  const breath = Math.sin(time * 1.7);
  p[B.Chest][0] = breath * 0.016;
  p[B.Head][1] = Math.sin(time * 0.37) * 0.12 * (1 - move) * (1 - w.aim);
  for (const [side, U, F] of [[1, B.LeftUpperArm, B.LeftForearm], [-1, B.RightUpperArm, B.RightForearm]]) {
    p[U][0] = breath * 0.012; p[U][2] = side * 0.05; p[F][0] = -0.14;
  }

  // walking blending into running
  const swing = lerp(0.52, 0.92, run) * move * (1 - 0.3 * c), knee = lerp(1.05, 1.85, run) * move;
  for (const [offset, T, S, F, U, A] of [[0, B.LeftThigh, B.LeftShin, B.LeftFoot, B.LeftUpperArm, B.LeftForearm], [Math.PI, B.RightThigh, B.RightShin, B.RightFoot, B.RightUpperArm, B.RightForearm]]) {
    const a = phase + offset;
    p[T][0] = -Math.sin(a) * swing - run * 0.12;
    p[S][0] = Math.max(0, Math.cos(a)) * knee + (0.08 + run * 0.2) * move;
    p[F][0] = -(p[T][0] + p[S][0]) * 0.45 + Math.max(0, -Math.sin(a)) * 0.25 * move;
    p[U][0] += Math.sin(a) * lerp(0.42, 0.9, run) * move;
    p[A][0] += (-0.18 - run * 1.15) * move + Math.min(0, Math.sin(a)) * 0.2 * move;
  }
  p[B.Spine][0] = move * 0.05 + run * 0.2;
  p[B.Chest][1] = Math.sin(phase) * lerp(0.09, 0.16, run) * move;
  p[B.Hips][1] = -p[B.Chest][1] * 0.6;
  p[B.Head][0] = -run * 0.12;
  hips += (Math.abs(Math.cos(phase)) - 0.65) * lerp(0.045, 0.09, run) * move - run * 0.03;

  // crouching
  if (c > 0.001) {
    for (const [T, S, F] of [[B.LeftThigh, B.LeftShin, B.LeftFoot], [B.RightThigh, B.RightShin, B.RightFoot]]) {
      p[T][0] = p[T][0] * (1 - 0.35 * c) - 1.05 * c; p[S][0] = p[S][0] * (1 - 0.4 * c) + 1.68 * c; p[F][0] -= 0.6 * c;
    }
    p[B.Spine][0] += 0.34 * c; p[B.Head][0] -= 0.28 * c; hips -= 0.29 * c;
  }
  // in the air
  if (w.air > 0.001) {
    const a = w.air;
    to(p, B.LeftThigh, -0.95, 0, 0, a); to(p, B.LeftShin, 1.35, 0, 0, a); to(p, B.RightThigh, -0.2, 0, 0, a); to(p, B.RightShin, 0.85, 0, 0, a);
    to(p, B.LeftUpperArm, -0.45, 0, 0.55, a); to(p, B.RightUpperArm, -0.45, 0, -0.55, a); to(p, B.LeftForearm, -0.6, 0, 0, a); to(p, B.RightForearm, -0.6, 0, 0, a);
  }

  // a pistol is carried at the low ready: elbow bent, the muzzle down and forward
  if (w.hold * (1 - w.long) > 0.001) {
    const k = w.hold * (1 - w.long);
    to(p, B.RightUpperArm, -0.34 - 0.06 * move, 0.1, -0.08, k); to(p, B.RightForearm, -0.92, 0, 0, k); to(p, B.RightHand, 0.22, 0, 0, k);
  }
  // a long gun is carried across the body when not aiming
  const lean = p[B.Spine][0];
  if (w.long * w.hold > 0.001) {
    const k = w.long * w.hold;
    to(p, B.RightUpperArm, -0.28, 0.05, -0.1, k); to(p, B.RightForearm, -0.82, 0, 0, k); to(p, B.RightHand, 0, 0, 0, k);
    to(p, B.LeftUpperArm, -0.5, -0.72, 0.05, k); to(p, B.LeftForearm, -0.75, 0, 0, k);
  }
  if (w.aim > 0.001) {
    const k = w.aim, pitch = (s.pitch || 0) - lean * w.aim, long = w.long;
    p[B.Chest][1] *= 1 - k;
    to(p, B.RightUpperArm, lerp(-1.55, -0.78, long) + pitch, lerp(0.36, 0.08, long), 0, k);
    to(p, B.RightForearm, lerp(0, -0.95, long), 0, 0, k);
    to(p, B.RightHand, lerp(0, 0.15, long), 0, 0, k);
    to(p, B.LeftUpperArm, lerp(-1.55, -1.1, long) + pitch, lerp(-0.38, -0.76, long), 0, k);
    to(p, B.LeftForearm, lerp(0, -0.35, long), 0, 0, k);
    p[B.Head][0] += (s.pitch || 0) * 0.6 * k;
    // a rifle with a stock: the cheek goes down onto it, the head bowed and leant over to the right to bring the eye behind the sights
    const cheek = k * w.stock * long;
    if (cheek > 0.001) { p[B.Neck][0] += 0.24 * cheek; p[B.Head][0] += 0.16 * cheek; p[B.Head][2] += 0.14 * cheek; }
  }
  if (w.reload > 0.001) { // the gun comes in to the chest, muzzle up, while the left hand (placed by weaponrig.js) does the work
    const k = w.reload, ks = k * w.stock * w.long, kc = k - ks;
    if (kc > 0.001) { to(p, B.RightUpperArm, -0.62 + (s.pitch || 0) * 0.3, 0.2, -0.04, kc); to(p, B.RightForearm, -1.2, 0, 0, kc); to(p, B.RightHand, -0.35, 0, 0, kc); }
    // a rifle with a stock stays in the shoulder (weaponrig.js), the muzzle low and to the front: the hand only sets which way it points
    if (ks > 0.001) { to(p, B.RightUpperArm, -0.36 + (s.pitch || 0) * 0.3, 0.06, -0.08, ks); to(p, B.RightForearm, -0.86, 0, 0, ks); to(p, B.RightHand, 0.04, 0, 0, ks); }
    to(p, B.LeftUpperArm, -0.65, -0.75, 0, k); to(p, B.LeftForearm, -1.2, 0, 0, k);
    p[B.Head][0] += 0.28 * k; p[B.Spine][0] += 0.05 * k;
  }
  // a rifle with a true-length stock (the AK) is held bladed: the chest turns to the right so that the left shoulder comes forward and the left
  // hand reaches the handguard; the neck turns the head back to the front (weaponrig.js puts the butt into the shoulder and keeps the gun's aim)
  const blade = STOCK_TWIST * w.stock * w.twist * w.long * w.hold;
  if (blade < -0.001) { p[B.Spine][1] += blade * 0.45; p[B.Chest][1] += blade * 0.55; p[B.Neck][1] -= blade * 0.55; p[B.Head][1] -= blade * 0.45; }
  // fists up: the guard, and the punches and kicks of a fight (melee.js)
  if (w.fight > 0.001) hips += fightPose(p, w.fight, s.cur, s.from, s.mix ?? 1, move, s.blade);
  if (s.recoil > 0) { p[B.RightUpperArm][0] -= 0.2 * s.recoil; p[B.LeftUpperArm][0] -= 0.14 * s.recoil; p[B.Chest][0] -= 0.06 * s.recoil; }

  // hands up (a robbery: bank.js)
  if (w.up > 0.001) {
    const k = w.up;
    to(p, B.LeftUpperArm, -2.7, 0, 0.42, k); to(p, B.RightUpperArm, -2.7, 0, -0.42, k); to(p, B.LeftForearm, -0.4, 0, 0, k); to(p, B.RightForearm, -0.4, 0, 0, k);
  }

  // knocked down: limbs go slack (the body itself is tipped over by the caller)
  if (w.down > 0.001) {
    const k = w.down;
    to(p, B.LeftUpperArm, -0.2, 0, 1.15, k); to(p, B.RightUpperArm, 0.15, 0, -0.8, k); to(p, B.LeftForearm, -0.4, 0, 0, k); to(p, B.RightForearm, -0.9, 0, 0, k);
    to(p, B.LeftThigh, -0.1, 0, 0.18, k); to(p, B.RightThigh, -0.45, 0, -0.14, k); to(p, B.LeftShin, 0.15, 0, 0, k); to(p, B.RightShin, 0.7, 0, 0, k);
    to(p, B.Spine, 0, 0, 0, k); to(p, B.Head, -0.15, 0.5, 0, k); hips = lerp(hips, 0.96, k);
  }
  return hips;
}

/** The bones of a look: the 21 of rig.js, or a hero's whole skeleton (whose first 21 are the same bones). */
function skeleton(look) {
  if (HERO_RIGS[look]) return heroBones(HERO_RIGS[look]);
  const bones = RIG.map(([name, , x, y, z]) => { const bone = new THREE.Bone(); bone.name = name; bone.position.set(x, y, z); bone.rotation.order = 'YXZ'; return bone; });
  RIG.forEach(([, parent], i) => { if (parent >= 0) bones[parent].add(bones[i]); });
  return bones;
}

/**
 * A hero's extra bones follow the 21 just before the skeleton is drawn (after everything that poses him this frame: the animation, the foot IK,
 * the hands put on a gun or the wheel, a death). three.js updates a skeleton once a frame, after the scene's world matrices.
 */
function follow(human, skel) {
  const rig = HERO_RIGS[human.look];
  if (!rig) return null;
  const f = new HeroFollow(rig, skel.bones), update = skel.update.bind(skel);
  let last = performance.now();
  skel.update = () => {
    const t = performance.now(), dt = Math.min(0.1, (t - last) / 1000); last = t;
    f.frame = human.frame;
    const want = handsOf(human.w, !!human.seated, human.wheel);
    if (human.grips) for (const s of ['L', 'R']) for (let i = 0; i < 4; i++) want[s][i] = Math.max(want[s][i] || 0, human.grips[s][i] || 0); // (what his hands are closed on: bankacts.js)
    f.tick(dt, want);
    f.apply();
    update();
  };
  return f;
}
const blank = () => ({ move: 0, run: 0, crouch: 0, air: 0, aim: 0, long: 0, hold: 0, reload: 0, down: 0, fight: 0, stock: 0, twist: 1, blade: 0, up: 0 });
/** How far (radians, to the right) the chest turns to hold a rifle that has a true-length stock (s.stock). */
export const STOCK_TWIST = -0.6;

/** A person to place in the scene: move `group`, then call update() with what they are doing. */
export function createHuman(look = 'calvin', level = 1) {
  const group = new THREE.Group(), list = skeleton(look);
  const mesh = new THREE.SkinnedMesh(body(look, level), look === 'calvin' ? heroMaterial(true) : peopleMaterial(true)); // (a material of his own: his hair and skirt sway by it)
  mesh.add(list[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.castShadow = true;
  mesh.boundingSphere = mesh.geometry.boundingSphere.clone();
  group.add(mesh);
  const rest = list.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone() }));
  const w = blank(), pose = RIG.map(() => [0, 0, 0]);   // (the animation poses the 21; a hero's other bones follow them)
  const clipped = look === 'calvin', add = RIG.map(() => [0, 0, 0]);   // (Calvin moves by his Blender clips, calvinmove.js: the pose worked out here is only for his arms when he holds a gun)
  const human = {
    group, mesh, look, level, list, w, bones: Object.fromEntries(list.map((bone) => [bone.name, bone])),
    /** In a seat with the hands on the wheel or the bars (driveby.js): a hero's fingers close on them. */
    seated: false, wheel: null,
    phase: Math.random() * 6.28, time: Math.random() * 20,
    motion: new Motion(),
    /** The clip pose he is in (clips.js), or null: his fingers and jaw follow it. */
    frame: null, moves: clipped ? new CalvinMove() : null,
    /** Switch to a coarser or finer model (the skeleton stays the same). */
    reset() {   // everything he carries over from one frame to the next, as on the day he was made (a new start after a death; or a number in it has gone bad, which would stay for good)
      for (const k in w) if (k !== 'twist') w[k] = 0; w.twist = 1; this.phase = 0; this.seated = false; this.frame = null; this.grips = null;
      Object.assign(this.motion, new Motion(), { lock: this.motion.lock }); this.motion.lock?.reset(); if (this.moves) this.moves = new CalvinMove();
      list.forEach((b, i) => { b.position.copy(rest[i].p); b.quaternion.copy(rest[i].q); b.scale.set(1, 1, 1); }); mesh.position.set(0, 0, 0); mesh.quaternion.identity(); group.quaternion.identity(); if (!(group.scale.y > 0)) group.scale.setScalar(1);
      const f = this.follow; if (f) { f.state = { L: [0, 0, 0, 0], R: [0, 0, 0, 0] }; f.f.fill(0); f.clipW = f.jaw = f.blink = 0; f.eye = [0, 0]; f.eyeTo = [0, 0]; }
    },
    setLevel(n) { if (n !== this.level) { this.level = n; mesh.geometry = body(look, n); } },
    /**
     * s: { speed (m/s, negative walks backwards), crouch 0-1, air, hold: null|'pistol'|'long', aim, pitch, fight (guard up), cur / from / mix
     * (the move that is going, see melee.js), reload, recoil 0-1, down, look (a world point to turn the head to), lookW, ik (false: no foot IK),
     * stock (the long gun has a true-length stock: hold it bladed, see STOCK_TWIST), blade (a machete in the right hand) }
     * Place `group` first: the leaning, the footing and the sway (anim.js) follow how it moves.
     */
    update(dt, s = {}) {
      const speed = s.speed || 0, v = Math.abs(speed);
      const ease = (key, target, rate) => { w[key] += (target - w[key]) * (1 - Math.exp(-rate * dt)); };
      ease('move', clamp01(v / 1.1), 10); ease('run', clamp01((v - 2.9) / 2.2), 8);
      ease('crouch', s.crouch || 0, 16); ease('air', s.air ? 1 : 0, 16);
      ease('hold', s.hold ? 1 : 0, 14); if (s.hold) ease('long', s.hold === 'long' ? 1 : 0, 18); ease('stock', s.stock && s.hold === 'long' ? 1 : 0, 12); ease('twist', s.twist ?? 1, 12);
      ease('aim', s.aim && s.hold ? 1 : 0, 18); ease('reload', s.reload ? 1 : 0, 12); ease('down', s.down ? 1 : 0, 7); ease('fight', s.fight ? 1 : 0, s.fight ? 14 : 6); ease('blade', s.blade ? 1 : 0, 14); ease('up', s.up ? 1 : 0, 9);
      // longer strides when running, so the feet keep pace with the ground
      this.phase += (speed * dt * Math.PI * 2) / lerp(1.4, 2.8, w.run);
      this.time += dt;
      const hips = compose(pose, w, this.phase, this.time, s);
      if (clipped && CalvinMove.ready) {
        for (const a of add) a[0] = a[1] = a[2] = 0;
        const up = this.motion.before(this, dt, s, add), f = (this.frame = this.moves.update(dt, this, s, pose, add));
        poseBones(list, f); list[0].position.y += up; s.react?.fit?.(this, up);
        mesh.rotation.x = 0; mesh.position.y = 0;
        this.motion.after(this, dt, s);
        return;
      }
      const up = this.motion.before(this, dt, s, pose); // lean and look (into `pose`); how high the ground under him is
      list[0].position.y = hips + up;
      for (let i = 0; i < pose.length; i++) list[i].rotation.set(pose[i][0], pose[i][1], pose[i][2]);
      const fall = w.down * w.down * (3 - 2 * w.down);
      mesh.rotation.x = (-Math.PI / 2) * fall; mesh.position.y = 0.15 * fall;
      this.motion.after(this, dt, s);                    // feet on the ground, hair and skirt sway
    },
  };
  if (clipped) { human.motion.lock = new FootLock(); human.shade = new FootShade(human); }
  human.follow = follow(human, mesh.skeleton);
  human.update(0);
  return human;
}

// ---------------------------------------------------------------- frozen poses (far crowds, drivers)
const frozen = new Map();
/** A plain (unskinned) copy of a look in one pose, for things that never move their limbs. */
function bake(look, name, rotations, level = 2) {
  const key = `${look}:${name}:${level}`;
  if (frozen.has(key)) return frozen.get(key);
  const list = skeleton(look), root = new THREE.Group(); root.add(list[0]); root.updateMatrixWorld(true);
  const inverse = list.map((bone) => bone.matrixWorld.clone().invert());
  if (typeof rotations === 'function') rotations(list, root);
  else for (const [bone, [x, y, z]] of Object.entries(rotations)) list[B[bone]].rotation.set(x, y, z);
  root.updateMatrixWorld(true);
  if (HERO_RIGS[look]) {   // a hero's other bones follow; standing he hangs his hands loosely, seated they hold the wheel or the bars
    const f = new HeroFollow(HERO_RIGS[look], list);
    f.tick(10, name === 'stand' ? { L: [0, 0], R: [0, 0] } : GRIPPING);
    f.blink = 0; f.eye = [0, 0];
    f.apply();
  }
  const matrices = list.map((bone, i) => bone.matrixWorld.clone().multiply(inverse[i]));
  const geo = new THREE.BufferGeometry(), v = new THREE.Vector3(), sum = new THREE.Vector3(), t = new THREE.Vector3(), nsum = new THREE.Vector3();
  // pose the model; done again when the real model replaces the stand-in
  const fill = (source) => {
    const P = source.attributes.position, N = source.attributes.normal, I = source.attributes.skinIndex, W = source.attributes.skinWeight;
    const out = new Float32Array(P.count * 3), nor = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); sum.set(0, 0, 0); nsum.set(0, 0, 0);
      const n = N ? t.fromBufferAttribute(N, i).clone() : null;
      for (let k = 0; k < 4; k++) {
        const weight = W.getComponent(i, k);
        if (!weight) continue;
        const m = matrices[I.getComponent(i, k)];
        sum.addScaledVector(t.copy(v).applyMatrix4(m), weight);
        if (n) nsum.addScaledVector(t.copy(n).transformDirection(m), weight);
      }
      sum.toArray(out, i * 3); if (n) nsum.normalize().toArray(nor, i * 3);
    }
    geo.dispose();
    geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
    if (N) geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    for (const name of ['color', 'color2', 'surf', 'pat', 'clip']) geo.setAttribute(name, source.attributes[name]);
    geo.setIndex(source.index);
    if (!N) geo.computeVertexNormals();
    geo.computeBoundingSphere();
  };
  const source = body(look, level);
  fill(source);
  if (!source.userData.ready) source.userData.listeners.push(fill);
  frozen.set(key, geo);
  return geo;
}
const STAND = { LeftUpperArm: [0, 0, 0.06], RightUpperArm: [0, 0, -0.06], LeftForearm: [-0.14, 0, 0], RightForearm: [-0.14, 0, 0] };
const SEATED = {
  LeftThigh: [-1.45, 0, 0.05], RightThigh: [-1.45, 0, -0.05], LeftShin: [0.75, 0, 0], RightShin: [0.75, 0, 0], Spine: [-0.07, 0, 0],
  LeftUpperArm: [-0.85, -0.12, 0.08], RightUpperArm: [-0.85, 0.12, -0.08], LeftForearm: [-0.55, 0, 0], RightForearm: [-0.55, 0, 0],
};

/**
 * Swap a car's box-built driver for a seated person. `seat` keeps its dress(isPlayer) hook and remembers who is at the wheel in
 * seat.userData.look (so he can be thrown out of the door when the car is taken). `look` picks the man: a police car's driver is
 * always an officer; with no look given it is a random civilian.
 */
export function seatDriver(seat, look = null) {
  const torso = seat.children[0]?.position;
  if (!torso) return;
  const at = torso.clone();
  seat.clear();
  const men = CIVILIANS.filter((k) => !LOOKS[k].female);
  const other = look && LOOKS[look] ? look : men[(Math.random() * men.length) | 0];
  seat.userData.look = other;
  const mesh = new THREE.Mesh(bake(other, 'seat', SEATED, 2), material());
  const k = 0.95;
  mesh.scale.setScalar(k);
  mesh.position.set(at.x, at.y - 0.25 - 0.96 * k, at.z);
  seat.add(mesh);
  seat.userData.dress = (isPlayer) => { mesh.geometry = bake(isPlayer ? 'calvin' : other, 'seat', SEATED, isPlayer ? 1 : 2); mesh.material = isPlayer ? heroMaterial() : material(); };
}

// ---------------------------------------------------------------- riders
// A motorcyclist is posed with two-bone IK so the hands really hold the grips and the feet sit on the pegs.
const vec = (b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
/** Turn `bone` so that the line to `child` points at `target`. */
function aim(root, bone, child, target) {
  const a = vec(bone), dq = new THREE.Quaternion().setFromUnitVectors(vec(child).sub(a).normalize(), target.clone().sub(a).normalize());
  const qw = new THREE.Quaternion(), qp = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  bone.matrixWorld.decompose(p, qw, s); bone.parent.matrixWorld.decompose(p, qp, s);
  bone.quaternion.copy(qp.invert().multiply(dq.multiply(qw)));
  root.updateMatrixWorld(true);
}
/** Two-bone limb (upper, lower, end) reaching `target`, the middle joint bending towards `pole`. Returns how far short it fell. */
function reach(root, list, u, l, e, target, pole) {
  const A = vec(list[u]), l1 = A.distanceTo(vec(list[l])), l2 = vec(list[l]).distanceTo(vec(list[e]));
  const D = target.clone().sub(A); let d = D.length(); const miss = Math.max(0, d - (l1 + l2 - 1e-3));
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3); D.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const P = pole.clone().sub(D.clone().multiplyScalar(pole.dot(D))).normalize();
  const knee = A.clone().addScaledVector(D, x).addScaledVector(P, h), end = A.clone().addScaledVector(D, d);
  aim(root, list[u], list[l], knee); aim(root, list[l], list[e], end);
  return miss;
}
/**
 * Put one hand of an animated person on a point (world coordinates), by two-bone IK on the arm. `side` 1 is the left arm, -1 the right.
 * `pole` (in the person's own space: x left, y up, z forward) says where the elbow bends to. `weight` blends from the animation (0) to the IK (1).
 * Call after human.update(); returns how far short of the point the hand fell.
 */
const _q = new THREE.Quaternion();
export function reachHand(human, side, target, pole, weight = 1) {
  return reachLimb(human, side > 0 ? [B.LeftUpperArm, B.LeftForearm, B.LeftHand] : [B.RightUpperArm, B.RightForearm, B.RightHand], target, pole, weight);
}
/** The same for a leg: put one foot (the ankle) on a point, the knee bending towards `pole`. `side` 1 is the left leg. */
export function reachFoot(human, side, target, pole, weight = 1) {
  return reachLimb(human, side > 0 ? [B.LeftThigh, B.LeftShin, B.LeftFoot] : [B.RightThigh, B.RightShin, B.RightFoot], target, pole, weight);
}
function reachLimb(human, [u, l, e], target, pole, weight) {
  if (weight < 0.001) return 0;
  const list = human.list;
  const fk = [list[u].quaternion.clone(), list[l].quaternion.clone()];
  human.group.updateMatrixWorld(true);
  const miss = reach(human.group, list, u, l, e, target, pole.clone().applyQuaternion(human.group.getWorldQuaternion(_q)));
  if (weight < 0.999) for (const [i, idx] of [u, l].entries()) { const ik = list[idx].quaternion.clone(); list[idx].quaternion.copy(fk[i]).slerp(ik, weight); }
  return miss;
}
const ridePoses = new Map();
/**
 * Seat a person on a motorcycle. `P` (bike coordinates): { id, hips, scale, spine, chest, head, hands(steer) → [left, right], feet: [left, right] }.
 * The pose is baked once per steering step, so riding costs nothing per frame.
 */
export function rideDriver(seat, P) {
  seat.clear();
  const men = CIVILIANS.filter((k) => !LOOKS[k].female), other = men[(Math.random() * men.length) | 0], k = P.scale || 1;
  seat.userData.look = other;
  const bakeFor = (look, steer) => {
    const bucket = Math.max(-3, Math.min(3, Math.round(steer / 0.14))), key = `${P.id}:${bucket}`;
    return bake(look, `ride:${key}`, (list, root) => {
      list[B.Spine].rotation.set(P.spine, 0, 0); list[B.Chest].rotation.set(P.chest, 0, 0); list[B.Head].rotation.set(P.head, 0, 0);
      root.updateMatrixWorld(true);
      const at = ([x, y, z]) => new THREE.Vector3((x - P.hips[0]) / k, (y - P.hips[1]) / k + 0.96, (z - P.hips[2]) / k);
      const hands = P.hands(bucket * 0.14);
      const q = new THREE.Quaternion();
      [[B.LeftThigh, B.LeftShin, B.LeftFoot, P.feet[0], 1], [B.RightThigh, B.RightShin, B.RightFoot, P.feet[1], -1]].forEach(([u, l, e, f, s]) => {
        reach(root, list, u, l, e, at(f), new THREE.Vector3(0.55 * s, 0.1, 1));
        const foot = list[e], parent = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
        foot.parent.matrixWorld.decompose(p, parent, sc); foot.quaternion.copy(parent.invert().multiply(q.setFromEuler(new THREE.Euler(P.toe ?? 0.12, 0, 0))));
        root.updateMatrixWorld(true);
      });
      [[B.LeftUpperArm, B.LeftForearm, B.LeftHand, hands[0], 1], [B.RightUpperArm, B.RightForearm, B.RightHand, hands[1], -1]].forEach(([u, l, e, h, s]) => {
        P.miss = Math.max(P.miss || 0, reach(root, list, u, l, e, at(h), new THREE.Vector3(1.0 * s, -0.55, -0.35)));
      });
    }, 2);
  };
  const mesh = new THREE.Mesh(bakeFor(other, 0), material());
  mesh.scale.setScalar(k);
  mesh.position.set(P.hips[0], P.hips[1] - 0.96 * k, P.hips[2]);
  seat.add(mesh);
  seat.userData.dress = (isPlayer, steer = 0) => { mesh.geometry = bakeFor(isPlayer ? 'calvin' : other, steer); mesh.material = isPlayer ? heroMaterial() : material(); };
  // where the hands hold the grips, in the figure's own space (driveby.js keeps the off hand on the bar while he aims with the other)
  const local = ([x, y, z]) => [(x - P.hips[0]) / k, (y - P.hips[1]) / k + 0.96, (z - P.hips[2]) / k];
  seat.userData.grip = (steer = 0) => P.hands(steer).map(local);
  seat.userData.feet = P.feet.map(local);                                                          // (the pegs)
  seat.userData.pose = { spine: P.spine, chest: P.chest, head: P.head, toe: P.toe ?? 0.12 };      // (how he sits, so the live figure starts from the same pose)
}

/**
 * Pedestrians: nearby ones are fully animated, distant ones are cheap standing copies. `view` (viewcull.js, set by main.js): the standing
 * copies are drawn only inside the camera's view (cull, once the camera is placed), and an animated one out of view and too far off to cast
 * a shadow is not animated (he goes on walking, his limbs catch up when he is seen again).
 */
export class Crowd {
  constructor(scene, count) {
    this.scene = scene; this.near = []; this.last = []; this.view = null;
    this.farRec = []; this.farN = 0; // the standing copies of this update: { v (variant), m (matrix), x, y, z }
    this.dummy = new THREE.Object3D(); this.eye = new THREE.Vector3();
    this.far = CIVILIANS.map((look) => {
      const m = new THREE.InstancedMesh(bake(look, 'stand', STAND, 3), material(), Math.ceil(count / CIVILIANS.length));
      m.frustumCulled = false; m.count = 0; scene.add(m); return m;
    });
  }
  update(list, dt, px, pz) {
    const d = this.dummy, view = this.view;
    this.farN = 0;
    list.forEach((q, i) => {
      const variant = i % CIVILIANS.length, away = q.b ? Math.hypot(q.x - px, q.z - pz) : Infinity;
      let h = this.near[i];
      // how fast they are really moving, ignoring jumps from respawning
      const was = this.last[i] || (this.last[i] = { x: q.x, z: q.z, speed: 0 });
      const step = Math.hypot(q.x - was.x, q.z - was.z);
      if (dt > 0) was.speed += ((step < 1.5 ? Math.min(5.5, step / dt) : 0) - was.speed) * (1 - Math.exp(-8 * dt));
      was.x = q.x; was.z = q.z;
      if (away < 48) {
        if (!h) { h = this.near[i] = createHuman(q.look || CIVILIANS[variant], 2); this.scene.add(h.group); const man = h; restWhile(man.group, () => !man.group.visible || !man.mesh.visible); }   // (statics.js)
        if (!h.group.visible) { h.w.move = h.w.run = 0; h.motion.reset(); } // (back from a far standing copy: start from standing too)
        h.group.visible = true;
        h.mesh.castShadow = away < 32 && !q.staff;   // (the bank's people are indoors: no sun on them)
        const close = q.staff ? 3 : 12;                // (and there are many of them in one room: detailed only face to face)
        if (away < close) h.setLevel(1); else if (away > close + 2) h.setLevel(2);   // the detailed model only when they are close
        // somebody who goes down in front of us is handed to deaths.js, which plays the fall (and the getting up); a body that was
        // already lying when we came near simply appears in its final pose
        const D = this.deaths;
        if (q.death && (q.death.gone || q.death.human !== h)) q.death = null;
        if (q.down && !q.death && D) {
          const info = q.hitInfo; q.hitInfo = null;
          q.death = D.start(h, { x: q.x, z: q.z, heading: q.heading, lethal: !!q.dead, lie: q.downT, info, instant: !info || now.t - info.time > 0.6, vx: info?.vx, vz: info?.vz });
        } else if (!q.down && q.death) { q.death.release(); q.death = null; }
        if (q.death) return;
        const gy = ground.y(q.x, q.z);
        h.group.position.set(q.x, gy, q.z); h.group.rotation.y = q.heading; h.group.scale.setScalar(q.scale || 1);   // (everybody a little taller or shorter than the next)   // (on the terrain: at y 0 he stood inside any hill, and was never seen)
        // out of view and past the shadows' reach: not animated (the time is kept, so the walk carries on from where it would be)
        if (view && !view.caster(q.x, gy + 0.9, q.z, 1.3, 1.9)) { h.skipT = (h.skipT || 0) + dt; h.mesh.visible = false; return; }   // (hidden: behind a wall, three.js would still draw him, in his old pose)
        h.mesh.visible = true;
        const t = dt + Math.min(h.skipT || 0, 0.1); h.skipT = 0;
        // close by, some of them look at you as they pass (a hash of the slot picks who); the feet are fitted to the kerbs within 25 m
        const curious = (i * 0.618) % 1 < 0.6 && away < 7;
        if (curious) this.eye.set(px, footing(px, pz) + 1.6, pz);
        h.update(t, { speed: q.down ? 0 : was.speed, down: q.down, up: q.up && !q.down, crouch: q.cower ? 1 : q.crouch || 0, look: curious ? this.eye : null, lookW: clamp01((7 - away) / 3), ik: away < 25 });
        return;
      }
      if (h) { if (q.death) { q.death.release(); q.death = null; } h.group.visible = false; }
      if (away > (this.range || 150)) return;
      const y = footing(q.x, q.z);
      d.scale.setScalar(q.scale || 1);
      if (q.down) { d.position.set(q.x, y + 0.15, q.z); d.rotation.set(-Math.PI / 2, q.heading, 0, 'YXZ'); }
      else { d.position.set(q.x, y + Math.abs(Math.sin(q.phase)) * 0.04, q.z); d.rotation.set(0, q.heading, 0); }
      d.updateMatrix();
      const r = this.farRec[this.farN++] ??= { v: 0, m: new THREE.Matrix4(), x: 0, y: 0, z: 0 };
      r.v = variant; r.m.copy(d.matrix); r.x = q.x; r.y = y; r.z = q.z;
    });
    if (!this.view) this.cull(); // when view is set, main.js calls cull() once after view.set(camera) — avoids double culling & double GPU uploads
  }
  /** Fills the standing copies' meshes with those in view (all of them with no view); main.js calls it again once the camera is placed. */
  cull() {
    const view = this.view;
    for (const m of this.far) m.count = 0;
    for (let i = 0; i < this.farN; i++) {
      const r = this.farRec[i], m = this.far[r.v];
      if (view && !view.caster(r.x, r.y + 0.9, r.z, 1.2, 1.9)) continue;   // (in view, or its shadow is)
      if (m.count < m.instanceMatrix.count) m.setMatrixAt(m.count++, r.m);
    }
    for (const m of this.far) { const im = m.instanceMatrix; im.clearUpdateRanges(); if (m.count) { im.addUpdateRange(0, m.count * 16); im.needsUpdate = true; } showCount(m); } // (an empty one is hidden: viewcull.js)
  }
}
