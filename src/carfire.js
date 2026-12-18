// Fire and explosions, from flipbooks simulated and rendered in Blender (tools/carfire/carfire.py: a Mantaflow gas simulation, fire and smoke,
// rendered side on in EEVEE and packed 8 x 8 into assets/carfire/).
//
// A car whose health has run out catches fire and burns for seven seconds before its tank goes up (response.js counts the time with car.burnT,
// which this module advances):
//   0-1.5 s  smoke pours out from under the bonnet, the first tongues of flame lick out of the engine bay
//   1.5-4 s  the engine bay is ablaze, flames come out of the front wheel arches and under the car where the petrol runs
//   4-7 s    the fire is in the cabin: flames roll out of the windows and over the roof, black smoke goes up in a column
//   7 s      the tank blows: a fireball the height of a house, a flash that lights the street, debris, a burning wheel bouncing away,
//            sparks, a ring of dust; the car is charred (wreck.js) a moment later, inside the fireball, so the change is never seen
//   after    the wreck goes on burning hard for eight seconds, then the flames die down to nothing over twenty more
// Flames stay on the car: each one is narrowed so it never reaches past the car's outline as the camera sees it.
// Every helicopter that crashes and every tank shell uses the same fireball (boom()).
//
// Drawing: two instanced batches of quads (the flames stand upright and turn about the vertical to face the camera; the fireballs face it
// fully), one draw call each, sorted far to near every frame. Each quad plays its own place in the flipbook, blending between frames. The
// atlases carry the flames' light (sqrt(x / (1 + x)), so the core can be much brighter than white: it blooms) and a mask with the smoke's
// cover (alpha) and its shading (lit from above in Blender), so the smoke is lit by the game's own day and night. Blending is premultiplied.
// Two point lights, made with the game (a light added later would rebuild every material's program), follow the brightest fires.
import * as THREE from 'three';
import { surface } from './fx.js';

const BASE = 'assets/carfire/';
const META = { // sprite size in metres, the height of its middle, frame rate: replaced by assets/carfire/carfire.json (written by the Blender script) once it loads
  explosion: { grid: 8, frames: 64, size: 10, center: 4.8, fps: 18.46, tint: 0.1 },
  flames: { grid: 8, frames: 64, size: 3.2, center: 1.55, fps: 24, tint: 0.16 },
};
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const BURN_TIME = 7;      // seconds from catching fire to the blast (response.js)
const PACE = BURN_TIME / 9;      // the timings below were laid out for a nine-second fire: scaled to this one
const CHAR_AT = 0.16;            // the wreck is charred this long into the fireball, when it covers the car
const AFTER = { hard: 8, out: 30 }; // the wreck burns hard this long after the blast, and is out by this
const FLAME_RATE = 1.3;          // the flames' flipbook plays this much faster than it was simulated: livelier, quicker tongues
const FILL = 0.37;               // half the width of a flame sprite that the fire fills (the rest of the frame is empty)
const MARGIN = 0.12;             // how far (m) a flame may lick past the car's outline

// ---------------------------------------------------------------------------------------------------- the billboards
const VERT = /* glsl */ `
attribute vec3 aPos; attribute vec4 aSize; attribute vec2 aFrame;   // aSize: width (negative: mirrored), height, toward the camera (m), spare; aFrame: frame, heat
attribute float aAlpha;
uniform float uCenter; uniform float uUpright; uniform float uGrid;
varying vec2 vUv; varying vec2 vFrame; varying float vAlpha;
void main() {
  vUv = vec2(aSize.x < 0.0 ? 1.0 - uv.x : uv.x, uv.y); vFrame = aFrame; vAlpha = aAlpha;
  float w = abs(aSize.x), h = aSize.y;
  vec3 base = aPos;
  vec3 toCam = cameraPosition - base; float dCam = length(toCam);
  vec3 dir = toCam / max(dCam, 1e-3);
  base += dir * min(aSize.z, dCam * 0.2);                         // drawn a little toward the camera, so the car's panels do not cut it off
  vec4 mv;
  if (uUpright > 0.5) {                                            // flames: upright, turned about the vertical
    vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-5, 0.0, 0.0));
    vec3 p = base + right * position.x * w + vec3(0.0, (position.y + uCenter) * h, 0.0);
    mv = viewMatrix * vec4(p, 1.0);
  } else {                                                         // fireballs: face the camera
    mv = viewMatrix * vec4(base + vec3(0.0, uCenter * h, 0.0), 1.0);
    mv.xy += position.xy * vec2(w, h);
  }
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
uniform sampler2D uFire; uniform sampler2D uMask; uniform float uGrid; uniform float uFrames; uniform float uLoop;
uniform vec3 uLight; uniform vec3 uSmoke; uniform float uGain; uniform float uOcc;
varying vec2 vUv; varying vec2 vFrame; varying float vAlpha;
vec2 cell(float f) {
  float c = mod(f, uGrid), r = floor(f / uGrid);
  vec2 uv = clamp(vUv, 0.004, 0.996);
  return vec2((c + uv.x) / uGrid, 1.0 - (r + 1.0 - uv.y) / uGrid);
}
vec4 sampleAt(float f, out vec3 fire) {
  vec3 e = texture2D(uFire, cell(f)).rgb; vec3 y = e * e; fire = y / (1.0001 - y);
  return texture2D(uMask, cell(f));
}
void main() {
  float f = vFrame.x, f0 = floor(f), k = f - f0;
  float f1 = f0 + 1.0;
  if (uLoop > 0.5) { f0 = mod(f0, uFrames); f1 = mod(f1, uFrames); } else { f0 = min(f0, uFrames - 1.0); f1 = min(f1, uFrames - 1.0); }
  vec3 fa, fb; vec4 ma = sampleAt(f0, fa), mb = sampleAt(f1, fb);
  vec3 fire = mix(fa, fb, k) * uGain * vFrame.y;
  vec4 m = mix(ma, mb, k);
  float a = m.r * vAlpha, shade = m.g * 1.6;
  vec3 smoke = uSmoke * shade * uLight * a;
  smoke += fire * 0.06 * a;                                          // the fire lights the smoke round it from within
  float lum = dot(fire, vec3(0.3, 0.55, 0.15));
  float occ = clamp(lum * uOcc, 0.0, 0.92) * vAlpha;               // bright flame is opaque enough to hide what is behind it (it reads orange, not washed out)
  vec3 col = fire + smoke * (1.0 - occ);
  float alpha = max(a, occ);
  if (alpha < 0.002 && lum < 0.002) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Board {
  constructor(scene, meta, fire, mask, max, { upright, gain, occ, loop, order }) {
    this.max = max; this.n = 0; this.meta = meta;
    const geo = (this.geo = new THREE.InstancedBufferGeometry()), q = new THREE.PlaneGeometry(1, 1);
    geo.index = q.index; geo.setAttribute('position', q.attributes.position); geo.setAttribute('uv', q.attributes.uv);
    this.pos = new Float32Array(max * 3); this.size = new Float32Array(max * 4); this.frame = new Float32Array(max * 2); this.alpha = new Float32Array(max);
    for (const [name, arr, n] of [['aPos', this.pos, 3], ['aSize', this.size, 4], ['aFrame', this.frame, 2], ['aAlpha', this.alpha, 1]]) geo.setAttribute(name, new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = 0;
    this.uLight = { value: new THREE.Vector3(1, 1, 1) };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uFire: { value: fire }, uMask: { value: mask }, uGrid: { value: meta.grid }, uFrames: { value: meta.frames }, uLoop: { value: loop ? 1 : 0 },
        uCenter: { value: meta.center / meta.size }, uUpright: { value: upright ? 1 : 0 }, uLight: this.uLight,
        uSmoke: { value: new THREE.Vector3(1, 0.93, 0.87).multiplyScalar(meta.tint ?? 0.3) }, uGain: { value: gain }, uOcc: { value: occ }, // (soot: near black, a little brown)
      },
    });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; scene.add(this.mesh);
    this.list = []; // this frame's quads, sorted before upload
  }
  /** Queue a quad: ground point (x, y, z), width (negative mirrors it), height, how far toward the camera, frame, heat (fire brightness), alpha. */
  add(x, y, z, w, h, out, frame, heat, alpha) { if (this.list.length < this.max) this.list.push([x, y, z, w, h, out, frame, heat, alpha, 0]); }
  flush(cam) {
    const L = this.list;
    for (const q of L) q[9] = (q[0] - cam.x) ** 2 + (q[1] - cam.y) ** 2 + (q[2] - cam.z) ** 2;
    L.sort((a, b) => b[9] - a[9]); // far to near
    for (let i = 0; i < L.length; i++) {
      const q = L[i];
      this.pos[i * 3] = q[0]; this.pos[i * 3 + 1] = q[1]; this.pos[i * 3 + 2] = q[2];
      this.size[i * 4] = q[3]; this.size[i * 4 + 1] = q[4]; this.size[i * 4 + 2] = q[5];
      this.frame[i * 2] = q[6]; this.frame[i * 2 + 1] = q[7]; this.alpha[i] = q[8];
    }
    this.geo.instanceCount = L.length;
    if (L.length || this.n) for (const n of ['aPos', 'aSize', 'aFrame', 'aAlpha']) this.geo.attributes[n].needsUpdate = true;
    this.n = L.length; L.length = 0;
  }
}

// ---------------------------------------------------------------------------------------------------- sparks
/** Sparks drawn as short glowing streaks along their flight (additive lines, one draw call), hot yellow cooling to red, falling with gravity. */
class Sparks {
  constructor(scene, max) {
    this.max = max; this.p = []; this.pos = new Float32Array(max * 6); this.col = new Float32Array(max * 6);
    const geo = (this.geo = new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.hide(); geo.setDrawRange(0, 2);   // one black segment far under the ground is always drawn, so the program compiles with the game, not at the first blast
    this.mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; scene.add(this.mesh);
  }
  burst(x, y, z, n, scale = 1) {
    for (let i = 0; i < n; i++) {
      if (this.p.length >= this.max) this.p.shift();
      const a = rnd(0, TAU), up = Math.pow(Math.random(), 0.6), v = rnd(6, 24) * Math.sqrt(scale);   // most fly up and out, a few skim the road
      this.p.push({ x: x + rnd(-1, 1), y: y + rnd(-0.5, 1.5), z: z + rnd(-1, 1), vx: Math.cos(a) * v * (1 - up * 0.6), vy: up * v * 1.15 + rnd(0, 4), vz: Math.sin(a) * v * (1 - up * 0.6),
        t: -rnd(0, 0.35), life: rnd(0.8, 2.6), heat: rnd(0.7, 1.3) });
    }
  }
  update(dt) {
    let n = 0;
    for (const s of this.p) {
      s.t += dt; if (s.t < 0 || s.t > s.life) continue;
      const k = Math.exp(-0.9 * dt); s.vx *= k; s.vz *= k; s.vy = s.vy * k - 9.8 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const fl = surface.y(s.x, s.z); if (s.y < fl) { s.y = fl + 0.02; s.vy *= -0.3; s.vx *= 0.5; s.vz *= 0.5; }
      const u = s.t / s.life, b = s.heat * (1 - u) * (1 - u) * 4, L = 0.045;                  // a streak as long as 45 ms of flight
      this.pos.set([s.x, s.y, s.z, s.x - s.vx * L, s.y - s.vy * L, s.z - s.vz * L], n * 6);
      const r = b, g = b * (0.75 - 0.5 * u), bb = b * (0.3 - 0.28 * u);
      this.col.set([r, g, bb, r * 0.3, g * 0.15, bb * 0.05], n * 6);
      if (++n >= this.max) break;
    }
    this.p = this.p.filter((s) => s.t <= s.life);
    if (!n) this.hide();
    this.geo.setDrawRange(0, Math.max(2, n * 2));
    if (n || this.n) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; }
    this.n = n;
  }
  hide() { this.pos.fill(0, 0, 6); this.pos[1] = this.pos[4] = -500; this.col.fill(0, 0, 6); }
  clear() { this.p.length = 0; this.hide(); this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true; }
}

// ---------------------------------------------------------------------------------------------------- where a car burns
/**
 * The places a car burns from, in its own frame (x to the left, z forward, y up from the ground under it), with when each catches (seconds into the
 * fire), how big its flames get, and what part of the car it is (the cabin burns on hardest after the blast).
 */
function spotsFor(car) {
  const s = car.spec, L = s.len, W = s.wid, out = [];
  const add = (x, y, z, t0, size, kind) => out.push({ x, y, z, t0: t0 * PACE, size, kind, phase: Math.random() * 64, rate: rnd(0.85, 1.12), flip: Math.random() < 0.5 ? -1 : 1, seed: Math.random() * TAU });
  if (s.bike) {
    add(0, 0.45, 0.1, 0.6, 1.1, 'engine'); add(0, 0.55, -0.4, 2.5, 1.3, 'cabin'); add(0.1, 0.1, 0.3, 4, 0.9, 'under');
    return out;
  }
  const front = L / 2 - Math.min(1.05, L * 0.22), hood = s.len > 6 ? 1.3 : 0.92, roof = s.len > 6 ? 2.2 : 1.25;
  add(0.0, hood - 0.25, front, 0.35, 1.05, 'engine');                   // through the gap at the back of the bonnet, then the grille
  add(W * 0.24, hood - 0.3, front + 0.3, 1.0, 0.95, 'engine');
  add(-W * 0.26, hood - 0.3, front - 0.15, 1.6, 1.05, 'engine');
  add(W * 0.05, hood - 0.35, L / 2 - 0.35, 2.3, 0.8, 'engine');          // out of the grille
  add(W * 0.46, 0.35, L * 0.31, 2.8, 0.85, 'arch');                     // the front wheel arches and the wings
  add(-W * 0.46, 0.35, L * 0.31, 3.4, 0.85, 'arch');
  add(W * 0.44, hood - 0.45, L * 0.18, 4.2, 0.8, 'arch');
  add(-W * 0.44, hood - 0.45, L * 0.2, 4.7, 0.8, 'arch');
  add(0.15, 0.08, L * 0.05, 3.2, 1.25, 'under');                        // petrol burning on the road under it
  add(-0.35, 0.08, -L * 0.18, 4.6, 1.15, 'under');
  add(0.25, roof - 0.6, L * 0.08, 4.2, 1.55, 'cabin');                  // the cabin: out of the windscreen, the side windows, over the roof
  add(W * 0.36, roof - 0.75, -L * 0.02, 5.0, 1.3, 'cabin');
  add(-0.3, roof - 0.55, -L * 0.08, 5.4, 1.7, 'cabin');
  add(-W * 0.38, roof - 0.75, -L * 0.12, 6.0, 1.3, 'cabin');
  add(0.0, roof - 0.5, -L * 0.2, 6.6, 1.6, 'cabin');
  add(W * 0.3, roof - 0.65, -L * 0.33, 7.2, 1.3, 'boot');               // the back seat and the boot
  add(-W * 0.28, hood - 0.35, -L / 2 + 0.6, 7.8, 1.15, 'boot');
  add(W * 0.1, hood - 0.4, -L / 2 + 0.25, 8.4, 0.95, 'boot');
  return out;
}

const _v = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _m4 = new THREE.Matrix4(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _s3 = new THREE.Vector3(), _p3 = new THREE.Vector3();
export class CarFire {
  constructor(g, camera) {
    this.g = g; this.camera = camera; const scene = g.scene, L = new THREE.TextureLoader();
    const tex = (name, srgb) => {
      const t = L.load(BASE + name, (t) => g.renderer?.initTexture(t)); // (uploaded as soon as it loads, not at the first fire: a stall)
      t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2;
      return t;
    };
    this.flames = new Board(scene, META.flames, tex('flames_fire.jpg'), tex('flames_mask.png'), 320, { upright: true, gain: 1.35, occ: 1.6, loop: true, order: 6 });
    this.balls = new Board(scene, META.explosion, tex('explosion_fire.jpg'), tex('explosion_mask.png'), 48, { upright: false, gain: 1.05, occ: 1.4, loop: false, order: 6 });
    this.booms = []; this.pending = []; this.bits = []; this.t = 0;
    // the light of the fires on the street, the walls and the cars (made now, with the game: see the header)
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight('#ff8a3c', 0, 34, 2); l.position.set(0, -60, 0); scene.add(l); return l; });
    // debris: charred lumps of the car, and a wheel; drawn as two instanced meshes (warmed with the scene: always in it, count 0 when idle)
    const lump = new THREE.DodecahedronGeometry(0.5, 0); lump.scale(1, 0.45, 0.8);
    this.lumpMesh = new THREE.InstancedMesh(lump, new THREE.MeshStandardMaterial({ color: '#1d1a18', roughness: 0.92, metalness: 0.25 }), 64);
    const tyre = new THREE.TorusGeometry(0.31, 0.12, 8, 18), hub = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 12).rotateX(Math.PI / 2);
    this.tyreMesh = new THREE.InstancedMesh(tyre, new THREE.MeshStandardMaterial({ color: '#151414', roughness: 0.95, metalness: 0 }), 8);
    this.hubMesh = new THREE.InstancedMesh(hub, new THREE.MeshStandardMaterial({ color: '#2c2724', roughness: 0.7, metalness: 0.55 }), 8);
    for (const m of [this.lumpMesh, this.tyreMesh, this.hubMesh]) { m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; scene.add(m); }
    this.sparks = new Sparks(scene, 700);
    this.density = 1;
    fetch(BASE + 'carfire.json').then((r) => r.json()).then((j) => {
      for (const [k, b] of [['flames', this.flames], ['explosion', this.balls]]) if (j[k]) { Object.assign(META[k], j[k]); b.mat.uniforms.uCenter.value = META[k].center / META[k].size; b.mat.uniforms.uSmoke.value.set(1, 0.93, 0.87).multiplyScalar(META[k].tint ?? 0.3); }
    }).catch(() => {});
  }
  setDensity(k) { this.density = k; }

  /** A blast at (x, y, z), `scale` 1 for a car (12 m fireball). `car`: the car whose tank it is (debris, its wheel, the char a moment later). */
  boom(x, y, z, scale = 1, car = null) {
    const b = { x, y, z, scale, t: 0, quads: [] };
    b.quads.push({ dx: 0, dz: 0, s: 1, delay: 0, rate: 1, flip: Math.random() < 0.5 ? -1 : 1, heat: 1 });
    { // a second lobe, smaller, a moment later, off to one side: the blast is not one shape
      const a = rnd(0, TAU), r = rnd(1.2, 2.0) * scale;
      b.quads.push({ dx: Math.cos(a) * r, dz: Math.sin(a) * r, s: rnd(0.45, 0.6), delay: rnd(0.06, 0.18), rate: rnd(1.05, 1.25), flip: Math.random() < 0.5 ? -1 : 1, heat: 0.85 });
    }
    this.booms.push(b);
    if (this.booms.length > 12) this.booms.shift();
    const fx = this.g.fx;
    if (fx) {
      this.sparks.burst(x, y + 1, z, Math.round(260 * scale * Math.max(0.4, this.density)), scale); // streaks of burning metal and petrol shooting out and falling
      const nS = Math.round(50 * scale);
      for (let i = 0; i < nS; i++) { // sparks and burning bits thrown out
        const a = rnd(0, TAU), up = rnd(0.25, 1), v = rnd(5, 17) * Math.sqrt(scale);
        fx.drops.emit({ x: x + rnd(-0.8, 0.8), y: y + rnd(0.4, 1.6), z: z + rnd(-0.8, 0.8), vx: Math.cos(a) * v * (1 - up * 0.5), vy: up * v * 1.1, vz: Math.sin(a) * v * (1 - up * 0.5), life: rnd(0.7, 2.0), s0: rnd(0.05, 0.11), s1: 0.02, a: 1, r: 1, g: rnd(0.45, 0.8), b: rnd(0.1, 0.25), grav: 9.8, drag: 0.4, kind: 2, spin: 0 });
      }
      for (let i = 0; i < 26; i++) { // the ring of dust the blast pushes along the ground
        const a = (i / 26) * TAU + rnd(-0.1, 0.1), v = rnd(7, 12) * Math.sqrt(scale);
        fx.smoke.emit({ x: x + Math.cos(a) * 1.2, y: y + 0.3, z: z + Math.sin(a) * 1.2, vx: Math.cos(a) * v, vy: rnd(0.2, 1), vz: Math.sin(a) * v, life: rnd(1.6, 2.8), s0: 0.8, s1: rnd(2.8, 4.2) * scale, a: 0.3, r: 0.52, g: 0.47, b: 0.42, drag: 2.6, rise: 0.4 });
      }
    }
    if (car) {
      this.pending.push({ car, t: 0 });
      this.debris(car, scale);
    }
  }

  /** Bits of the car: lumps of charred metal, and one of its wheels, flung out; some burn as they fly and for a while where they land. */
  debris(car, scale) {
    const n = Math.round(14 * Math.max(0.5, this.density));
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), v = rnd(4, 11), up = rnd(5, 13);
      this.bits.push({ kind: 'lump', x: car.x + rnd(-1, 1), y: rnd(0.6, 1.4), z: car.z + rnd(-1, 1), vx: Math.cos(a) * v, vy: up, vz: Math.sin(a) * v,
        rx: rnd(0, TAU), ry: rnd(0, TAU), rz: rnd(0, TAU), wx: rnd(-9, 9), wy: rnd(-9, 9), wz: rnd(-9, 9), s: rnd(0.25, 0.75) * scale, t: 0, life: rnd(30, 45),
        burn: 0, phase: rnd(0, 64), rest: false }); // (no flames on the lumps: a big flame over a small dark lump read as fire burning on bare road)
    }
    if (!car.spec.bike && !car.spec.tank) { // a front wheel comes off and bowls away down the road
      const a = car.heading + (Math.random() < 0.5 ? 1 : -1) * rnd(0.6, 1.4), v = rnd(6, 10);
      this.bits.push({ kind: 'tyre', x: car.x + Math.sin(car.heading) * car.spec.len * 0.3, y: 0.6, z: car.z + Math.cos(car.heading) * car.spec.len * 0.3, vx: Math.sin(a) * v, vy: rnd(5, 8), vz: Math.cos(a) * v,
        rx: rnd(0, TAU), ry: a, rz: 0, wx: rnd(-4, 4), wy: rnd(-2, 2), wz: 0, s: (car.spec.wheelR || 0.36) / 0.36, t: 0, life: 60, burn: rnd(6, 10), phase: rnd(0, 64), rest: false, roll: 0 });
    }
    while (this.bits.length > 60) this.bits.shift();
  }

  update(dt) {
    const g = this.g, cam = this.camera.position, P = g.playerPos(), fx = g.fx;
    this.t += dt;
    const night = g.clock?.night || 0, k = 1 - night * 0.82;
    this.flames.uLight.value.set(k, k, k * 1.02); this.balls.uLight.value.set(k, k, k * 1.02);
    const glow = []; // [x, y, z, strength] of every fire, for the two lights
    // the charring, a moment into the fireball
    for (const p of this.pending) { p.t += dt; if (p.t >= CHAR_AT && !p.done) { p.done = true; g.response?.burnOutCar(p.car); } }
    this.pending = this.pending.filter((p) => !p.done);

    // burning cars
    for (const c of g.cars) {
      if (c.cold) continue;                 // (a wreck burnt out long ago: quinta.js)
      if (c.health > 0) { if (c._fire && !c.burned) { c._fire = null; c.burnT = 0; c.warned = false; } continue; } // (put out: mended at the safehouse)
      const dx = c.x - P.x, dz = c.z - P.z;
      if (Math.abs(dx) > 160 || Math.abs(dz) > 160) continue;
      if (!c.burned && Math.abs(dx) < 120 && Math.abs(dz) < 120) c.burnT = (c.burnT || 0) + dt; // (the clock response.js reads to blow it up)
      if (!c._fire && !this.soundReady) { this.soundReady = true; try { this.g.sound?.shotTakes?.('boom'); } catch {} } // (the blast's sound is made now, not in the blast's frame)
      const F = (c._fire ??= { spots: spotsFor(c), smoke: 0 });
      const t = c.burned ? BURN_TIME + (c.wreck?.age ?? 0) : c.burnT || 0;
      const after = c.burned ? (c.wreck?.age ?? 0) : -1;
      const fade = after < 0 ? 1 : after < AFTER.hard ? 1 : 1 - smooth(AFTER.hard, AFTER.out, after);
      if (fade <= 0) continue;
      c.group.updateMatrixWorld();
      // the car's outline as the camera sees it: how far it reaches either side of its middle, across the view (the flames face the camera
      // and turn about the vertical, so their width lies along this line); no flame is let out past it, so only the car is seen to burn
      c.group.getWorldPosition(_c);
      let rx = cam.z - _c.z, rz = -(cam.x - _c.x); const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const me = c.group.matrixWorld.elements, hw = c.spec.wid / 2, hl = c.spec.len / 2;
      const reach = Math.abs(rx * me[0] + rz * me[2]) * hw + Math.abs(rx * me[8] + rz * me[10]) * hl + MARGIN;
      let total = 0;
      for (const s of F.spots) {
        if (t < s.t0) continue;
        const grow = smooth(s.t0, s.t0 + 1.4, t);                                        // a flame catches small and grows
        const build = after < 0 ? 0.75 + 0.35 * smooth(4 * PACE, BURN_TIME, t) : (s.kind === 'cabin' || s.kind === 'boot' ? 1.25 : 0.95); // and the whole fire grows
        let size = s.size * grow * build * (after < 0 ? 1 : 0.35 + 0.65 * fade);
        if (after >= 0 && s.kind === 'under') size *= 1 - smooth(0, 12, after);           // the petrol under it burns away first
        if (size < 0.06) continue;
        size *= 1 + 0.08 * Math.sin(this.t * 7.3 + s.seed) + 0.05 * Math.sin(this.t * 13.1 + s.seed * 2);
        _v.set(s.x, s.y, s.z); c.group.localToWorld(_v);
        if (s.kind === 'under') _v.y = surface.y(_v.x, _v.z) + 0.02;
        let w = size * META.flames.size * 0.95, h = size * META.flames.size;
        const room = Math.max(0.12, reach - Math.abs(rx * (_v.x - _c.x) + rz * (_v.z - _c.z))); // from this spot to the car's edge, across the view
        if (w * FILL > room) { const k = room / (w * FILL); w *= k; h *= Math.sqrt(k); }  // narrowed to fit, and a little shorter
        const frame = this.t * META.flames.fps * FLAME_RATE * s.rate + s.phase;
        this.flames.add(_v.x, _v.y - 0.18 * size, _v.z, w * s.flip, h, 0.55 * size, frame, 0.75 + 0.35 * grow, Math.min(1, grow * 1.6));
        total += size;
      }
      // before the flames, and under them: smoke pouring out from under the bonnet, grey at first, black as the rubber and the oil catch
      if (fx && after < 0 && Math.abs(dx) < 110 && Math.abs(dz) < 110) {
        F.hood = (F.hood || 0) + dt * (12 + 12 * smooth(0, 4 * PACE, t)) * this.density;
        const e = F.spots[0], black = smooth(0.5 * PACE, 4 * PACE, t);
        while (F.hood >= 1) {
          F.hood -= 1;
          _v.set(e.x + rnd(-0.5, 0.5), e.y + 0.3, e.z + rnd(-0.3, 0.4)); c.group.localToWorld(_v);
          const sh = (0.3 - 0.22 * black) + rnd(-0.03, 0.03);
          fx.smoke.emit({ x: _v.x, y: _v.y, z: _v.z, vx: rnd(-0.4, 0.4) + c.vx * 0.5, vy: rnd(1.0, 2.0), vz: rnd(-0.4, 0.4) + c.vz * 0.5,
            life: rnd(2.8, 4.6), s0: rnd(0.35, 0.55), s1: rnd(2.0, 3.2), a: 0.5 + 0.15 * black, r: sh, g: sh * 0.97, b: sh * 0.95, drag: 0.9, rise: 0.8 });
        }
      }
      if (!total) continue;
      c.group.getWorldPosition(_c);
      glow.push([_c.x, _c.y + 1.6, _c.z, total]);
      // black smoke up out of the fire, a column once the cabin is alight
      if (fx && Math.abs(dx) < 110 && Math.abs(dz) < 110) {
        F.smoke += dt * (3 + total * 3) * this.density;
        while (F.smoke >= 1) {
          F.smoke -= 1;
          const s = F.spots[(Math.random() * F.spots.length) | 0]; _v.set(s.x * 0.6, 0, s.z * 0.6); c.group.localToWorld(_v);
          const top = 1.4 + Math.min(1.6, total * 0.09), sh = rnd(0.06, 0.13);
          fx.smoke.emit({ x: _v.x + rnd(-0.3, 0.3), y: _c.y + top + rnd(0, 0.5), z: _v.z + rnd(-0.3, 0.3), vx: rnd(-0.35, 0.35) + 0.5, vy: rnd(1.4, 2.6), vz: rnd(-0.35, 0.35) + 0.2,
            life: rnd(4.5, 7.5), s0: rnd(0.5, 0.9), s1: rnd(3.2, 5.2), a: clamp(0.25 + total * 0.04, 0.25, 0.62), r: sh, g: sh * 0.95, b: sh * 0.92, drag: 0.6, rise: 0.7 });
        }
        if (Math.random() < dt * total * 0.25) { _v.set(rnd(-0.5, 0.5), 1.1, rnd(-1, 1)); c.group.localToWorld(_v); this.sparks.burst(_v.x, _v.y, _v.z, 5 + ((Math.random() * 8) | 0), 0.12); } // something pops in the fire
        if (Math.random() < dt * total * 1.5) { // a spark now and then, and embers carried up
          _v.set(rnd(-0.6, 0.6), 1.2, rnd(-1, 1)); c.group.localToWorld(_v);
          fx.drops.emit({ x: _v.x, y: _v.y, z: _v.z, vx: rnd(-0.8, 0.8), vy: rnd(2, 4.5), vz: rnd(-0.8, 0.8), life: rnd(0.9, 1.8), s0: 0.05, s1: 0.015, a: 1, r: 1, g: rnd(0.45, 0.7), b: 0.12, grav: -0.6, drag: 0.8, kind: 2, spin: 0 });
        }
      }
    }

    // fireballs
    for (const b of this.booms) {
      b.t += dt;
      const M = META.explosion;
      let alive = false;
      for (const q of b.quads) {
        const tt = b.t - q.delay; if (tt < 0) { alive = true; continue; }
        const frame = tt * M.fps * q.rate;
        if (frame >= M.frames - 1) continue;
        alive = true;
        const s = b.scale * q.s, w = M.size * s, out = Math.min(4, 2.2 * s);
        const grow = 0.55 + 0.45 * smooth(0, 0.22, tt);                                  // it bursts out from the car, it does not appear full size
        this.balls.add(b.x + q.dx, b.y - 0.1, b.z + q.dz, w * grow * q.flip, w * grow, out, frame, q.heat, 1);
      }
      if (b.t < 2) glow.push([b.x, b.y + 3 * b.scale, b.z, 0, b.scale * (b.t < 0.1 ? 1 : Math.exp(-(b.t - 0.1) * 2.6))]);
      // the fireball rolls up into a column of black smoke that hangs on
      if (fx && b.t > 0.5 && b.t < 3.5) {
        b.sm = (b.sm || 0) + dt * 12 * b.scale * this.density;
        while (b.sm >= 1) {
          b.sm -= 1; const sh = rnd(0.05, 0.11);
          fx.smoke.emit({ x: b.x + rnd(-1.5, 1.5) * b.scale, y: b.y + rnd(4, 8) * b.scale, z: b.z + rnd(-1.5, 1.5) * b.scale, vx: rnd(-0.6, 0.6) + 0.5, vy: rnd(1.2, 2.4), vz: rnd(-0.6, 0.6),
            life: rnd(6, 9), s0: 2 * b.scale, s1: rnd(5, 8) * b.scale, a: 0.5, r: sh, g: sh * 0.95, b: sh * 0.92, drag: 0.5, rise: 0.5 });
        }
      }
      b.gone = !alive && b.t > 3.5;
    }
    this.booms = this.booms.filter((b) => !b.gone);

    this.updateBits(dt, glow);
    this.sparks.update(dt);
    this.flames.flush(cam); this.balls.flush(cam);
    this.light(glow, cam, dt);
  }

  updateBits(dt, glow) {
    const m4 = _m4, q = _q2, e = _e, s3 = _s3, p3 = _p3;
    let nl = 0, nt = 0;
    for (const b of this.bits) {
      b.t += dt;
      const r = b.kind === 'tyre' ? 0.43 * b.s : 0.22 * b.s, floor = surface.y(b.x, b.z) + r;
      if (!b.rest) {
        b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        b.rx += b.wx * dt; b.ry += b.wy * dt; b.rz += b.wz * dt;
        if (b.kind === 'tyre') { b.roll += Math.hypot(b.vx, b.vz) * dt / (0.43 * b.s); }
        if (b.y < floor) {
          b.y = floor;
          if (b.vy < -1.5) { b.vy *= -0.35; b.vx *= 0.6; b.vz *= 0.6; b.wx *= 0.5; b.wy *= 0.5; b.wz *= 0.5; }
          else { b.vy = 0; const f = Math.exp(-(b.kind === 'tyre' ? 0.6 : 5) * dt); b.vx *= f; b.vz *= f; b.wx *= f; b.wy *= f; b.wz *= f; if (Math.hypot(b.vx, b.vz) < 0.15) b.rest = true; }
        }
        if (this.g.grid?.pointIn?.(b.x, b.z)) { b.vx *= -0.4; b.vz *= -0.4; b.x += b.vx * dt * 2; b.z += b.vz * dt * 2; } // off a wall
      }
      const sink = smooth(b.life - 4, b.life, b.t) * 0.6;                                  // (gone at the end of its life: sinks into the road)
      if (b.kind === 'tyre') {
        const lie = b.rest ? 1 : 0; b.lean = (b.lean || 0) + (lie * 1.45 - (b.lean || 0)) * Math.min(1, dt * 3);
        e.set(0, b.ry, 0, 'YXZ'); q.setFromEuler(e);
        // stood on its tread, it rolls about its axle; at rest it falls over on its side (the torus lies in its XY plane: its axle is z)
        q.multiply(_q.setFromAxisAngle(Z, b.lean)).multiply(_q.setFromAxisAngle(Y, Math.PI / 2)).multiply(_q.setFromAxisAngle(Z, -(b.roll || 0)));
        const yy = b.y - sink - (b.rest ? (0.43 - 0.14) * b.s * Math.sin(b.lean) : 0);
        m4.compose(p3.set(b.x, yy, b.z), q, s3.setScalar(b.s));
        if (nt < 8) { this.tyreMesh.setMatrixAt(nt, m4); this.hubMesh.setMatrixAt(nt, m4); nt++; }
      } else {
        e.set(b.rx, b.ry, b.rz); q.setFromEuler(e);
        m4.compose(p3.set(b.x, b.y - sink, b.z), q, s3.setScalar(b.s));
        if (nl < 64) this.lumpMesh.setMatrixAt(nl++, m4);
      }
      if (b.burn > 0 && b.t < b.burn) { // the wheel burns as it flies and where it lands: a small flame, no wider than the tyre, that goes out
        const f = 1 - smooth(b.burn * 0.6, b.burn, b.t), size = 0.3 * b.s * f;
        if (size > 0.05) this.flames.add(b.x, b.y - r * 0.6 - sink, b.z, size * META.flames.size * 0.8, size * META.flames.size, 0.2, this.t * META.flames.fps * FLAME_RATE + b.phase, 0.9, 1);
        glow.push([b.x, b.y + 0.5, b.z, size * 0.6]);
      }
    }
    this.bits = this.bits.filter((b) => b.t < b.life);
    this.lumpMesh.count = nl; this.tyreMesh.count = nt; this.hubMesh.count = nt;
    for (const m of [this.lumpMesh, this.tyreMesh, this.hubMesh]) m.instanceMatrix.needsUpdate = true;
  }

  /** The two lights go to the strongest fires near the camera: a burning car is a flickering orange glow, a blast a flash. */
  light(glow, cam, dt) {
    const score = (f) => (f[3] + (f[4] || 0) * 40) / (1 + ((f[0] - cam.x) ** 2 + (f[2] - cam.z) ** 2) / 900);
    glow.sort((a, b) => score(b) - score(a));
    this.lights.forEach((l, i) => {
      const f = glow[i];
      if (!f || score(f) < 0.02) { l.intensity = 0; l.position.y = -60; return; }
      const flick = 0.78 + 0.14 * Math.sin(this.t * 17 + i * 2) + 0.1 * Math.sin(this.t * 31.7 + i) + 0.06 * Math.random();
      l.position.set(f[0], f[1], f[2]);
      l.intensity = Math.min(70, f[3] * 9) * flick + (f[4] || 0) * 1400;
      l.distance = 26 + (f[4] || 0) * 30;
    });
  }

  /** Every fire out (a new game, a reload of the save). */
  clear() {
    for (const p of this.pending) if (!p.done) { p.done = true; this.g.response?.burnOutCar(p.car); } // (a car that was blowing up is charred at once)
    this.booms.length = 0; this.pending.length = 0; this.bits.length = 0; this.sparks.clear();
    this.flames.flush({ x: 0, y: 0, z: 0 }); this.balls.flush({ x: 0, y: 0, z: 0 });
    this.lumpMesh.count = this.tyreMesh.count = this.hubMesh.count = 0;
    for (const l of this.lights) { l.intensity = 0; l.position.y = -60; }
  }
}
