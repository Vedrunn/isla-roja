// Marks on the world: exhaust and tyre smoke, blood in the air and on the ground, skid marks.
// Smoke and blood droplets are camera-facing quads drawn in two instanced batches (one draw call each); blood stains and
// pools are flat instanced quads on the road; skid marks are one ribbon mesh that is written round like a ring buffer.
import * as THREE from 'three';
import { ground } from './ground.js';
import { clamp, lerp } from './util.js';

/** Height of whatever is underfoot at (x, z), as it is drawn: the road, the raised pavement, or the open land (which lies a hand below the height of the ground). */
export const surface = {
  sidewalks: null,
  drawn: null,       // (city.drawn: how far what is drawn at a spot lies above ground.y)
  stair: null,       // (city.stairAt: the stair at a spot, stairs.js)
  y(x, z) { return ground.y(x, z) + this.over(x, z); },
  over(x, z) { return this.drawn ? this.drawn(x, z) : this.sidewalks?.pointIn(x, z) ? 0.2 : 0; },
  /** The height a car at (x, z) stands at: what is done at a car (its door, its seat) is laid on this. */
  car(x, z) { return ground.y(x, z) + Math.max(0, this.over(x, z)); },
};

const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- textures
const puffTexture = () => canvasTex(96, (x, S) => {
  for (let i = 0; i < 34; i++) { // a cloud of soft blobs, thickest in the middle
    const a = Math.random() * TAU, d = Math.random() * S * 0.2, r = S * rnd(0.1, 0.2), cx = S / 2 + Math.cos(a) * d, cy = S / 2 + Math.sin(a) * d;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill();
  }
  x.globalCompositeOperation = 'destination-in'; // fade out towards the edge of the quad
  const m = x.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S * 0.5); m.addColorStop(0, '#fff'); m.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = m; x.fillRect(0, 0, S, S);
});
const dropTexture = () => canvasTex(32, (x, S) => {
  const g = x.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.5); g.addColorStop(0, '#fff'); g.addColorStop(0.7, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
});
const BLOOD = [104, 8, 12];
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
/** A blood stain seen from above: a main blot with a few satellite drops and streaks thrown out of it. */
function splatTexture(style) {
  return canvasTex(128, (x, S) => {
    const col = BLOOD, C = S / 2, blot = (cx, cy, r, a = 0.92) => { x.fillStyle = rgba(col, a); x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill(); };
    const lobes = style === 3 ? 4 : 7;
    for (let i = 0; i < lobes; i++) { const a = Math.random() * TAU, d = S * rnd(0.01, 0.1); blot(C + Math.cos(a) * d * (style === 3 ? 2.6 : 1), C + Math.sin(a) * d * (style === 3 ? 0.5 : 1), S * rnd(0.05, 0.11)); }
    const rays = style === 1 ? 9 : 6, flow = Math.random() * TAU;
    for (let i = 0; i < rays; i++) { // streaks flung outwards, ending in a drop
      const a = style === 3 ? flow + rnd(-0.35, 0.35) : Math.random() * TAU, d0 = S * rnd(0.08, 0.16), d1 = S * rnd(0.22, 0.46);
      x.strokeStyle = rgba(col, 0.88); x.lineCap = 'round'; x.lineWidth = S * rnd(0.01, 0.03);
      x.beginPath(); x.moveTo(C + Math.cos(a) * d0, C + Math.sin(a) * d0); x.lineTo(C + Math.cos(a) * d1, C + Math.sin(a) * d1); x.stroke();
      blot(C + Math.cos(a) * (d1 + S * 0.02), C + Math.sin(a) * (d1 + S * 0.02), S * rnd(0.012, 0.032));
    }
    for (let i = 0; i < 16; i++) { const a = Math.random() * TAU, d = S * rnd(0.2, 0.47); blot(C + Math.cos(a) * d, C + Math.sin(a) * d, S * rnd(0.006, 0.02), 0.85); }
  });
}
/** A pool: a rounded lump with a wavy edge, darker in the middle where it is deep. */
function poolTexture() {
  return canvasTex(128, (x, S) => {
    const C = S / 2, ph = [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU];
    x.filter = 'blur(1.5px)';
    const outline = (k) => { x.beginPath(); for (let i = 0; i <= 48; i++) { const a = (i / 48) * TAU, r = S * 0.42 * k * (0.86 + 0.07 * Math.sin(3 * a + ph[0]) + 0.05 * Math.sin(5 * a + ph[1]) + 0.04 * Math.sin(8 * a + ph[2])); x.lineTo(C + Math.cos(a) * r, C + Math.sin(a) * r); } x.closePath(); };
    outline(1); x.fillStyle = 'rgba(112,9,13,.94)'; x.fill();
    outline(0.72); x.fillStyle = 'rgba(86,5,9,.96)'; x.fill();
    outline(0.4); x.fillStyle = 'rgba(66,3,7,.98)'; x.fill();
  });
}

// ---------------------------------------------------------------- billboard clouds (smoke, mist, droplets)
const CLOUD_VERT = `
attribute vec3 aPos; attribute vec4 aColor; attribute vec2 aSS; // size, spin
varying vec2 vUv; varying vec4 vColor;
void main() {
  vUv = uv; vColor = aColor;
  float c = cos(aSS.y), s = sin(aSS.y);
  vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * aSS.x;
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  mv.xy += q;
  gl_Position = projectionMatrix * mv;
}`;
const CLOUD_FRAG = `
uniform sampler2D uMap; uniform vec3 uLight; varying vec2 vUv; varying vec4 vColor;
void main() {
  float a = texture2D(uMap, vUv).a * vColor.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb * uLight, a);
}`;

class Cloud {
  constructor(scene, max, map, order = 6) {
    this.max = max; this.next = 0; this.live = 0;
    this.density = 1; // the particle density setting: the share of emitted particles that are made
    this.idle = true; // nothing alive and nothing left to tidy: update() has nothing to do until the next emit()
    const geo = (this.geo = new THREE.InstancedBufferGeometry()), quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.ss = new Float32Array(max * 2);
    for (const [name, arr, n] of [['aPos', this.pos, 3], ['aColor', this.col, 4], ['aSS', this.ss, 2]]) geo.setAttribute(name, new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = max;
    this.uLight = { value: new THREE.Vector3(1, 1, 1) };
    const mat = new THREE.ShaderMaterial({ vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, uniforms: { uMap: { value: map }, uLight: this.uLight }, transparent: true, depthWrite: false });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; scene.add(this.mesh);
    // simulation state, per particle
    this.v = new Float32Array(max * 3); this.age = new Float32Array(max).fill(1e9); this.life = new Float32Array(max).fill(1);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.a0 = new Float32Array(max); this.rgb = new Float32Array(max * 3);
    this.spinV = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.rise = new Float32Array(max); this.kind = new Uint8Array(max);
  }
  emit(o) {
    if (this.density < 1 && Math.random() > this.density) return;
    this.idle = false;
    const i = this.next; this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = o.x; this.pos[i * 3 + 1] = o.y; this.pos[i * 3 + 2] = o.z;
    this.v[i * 3] = o.vx || 0; this.v[i * 3 + 1] = o.vy || 0; this.v[i * 3 + 2] = o.vz || 0;
    this.age[i] = 0; this.life[i] = o.life; this.s0[i] = o.s0; this.s1[i] = o.s1 ?? o.s0; this.a0[i] = o.a;
    this.rgb[i * 3] = o.r; this.rgb[i * 3 + 1] = o.g; this.rgb[i * 3 + 2] = o.b;
    this.ss[i * 2 + 1] = Math.random() * TAU; this.spinV[i] = o.spin ?? rnd(-0.8, 0.8);
    this.grav[i] = o.grav || 0; this.drag[i] = o.drag ?? 1.5; this.rise[i] = o.rise || 0; this.kind[i] = o.kind || 0;
  }
  update(dt, light, onLand) {
    this.uLight.value.copy(light);
    if (this.idle) return; // (most of the time: no smoke, no blood in the air)
    let live = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.age[i] >= this.life[i]) { if (this.ss[i * 2]) { this.ss[i * 2] = 0; this.dirty = true; } continue; }
      live++;
      const a = (this.age[i] += dt), u = a / this.life[i], k = Math.exp(-this.drag[i] * dt), j = i * 3;
      this.v[j] *= k; this.v[j + 2] *= k; this.v[j + 1] = this.v[j + 1] * k - this.grav[i] * dt + this.rise[i] * dt;
      this.pos[j] += this.v[j] * dt; this.pos[j + 1] += this.v[j + 1] * dt; this.pos[j + 2] += this.v[j + 2] * dt;
      if (this.kind[i]) { // a droplet of blood: lands as a stain (kind 2 just vanishes)
        const y = surface.y(this.pos[j], this.pos[j + 2]) + 0.01;
        if (this.pos[j + 1] <= y) { this.age[i] = 1e9; if (this.kind[i] === 1 && onLand) onLand(this.pos[j], y, this.pos[j + 2], this.s0[i]); continue; }
      }
      this.ss[i * 2] = lerp(this.s0[i], this.s1[i], 1 - (1 - u) * (1 - u)); this.ss[i * 2 + 1] += this.spinV[i] * dt;
      this.col[i * 4] = this.rgb[j]; this.col[i * 4 + 1] = this.rgb[j + 1]; this.col[i * 4 + 2] = this.rgb[j + 2];
      this.col[i * 4 + 3] = this.a0[i] * Math.min(1, u * 14) * (1 - u) * (1 - u * 0.4); // quick fade in, long fade out
    }
    this.live = live;
    if (live || this.dirty) { for (const n of ['aPos', 'aColor', 'aSS']) this.geo.attributes[n].needsUpdate = true; this.dirty = false; }
    this.idle = live === 0; // (the upload above has hidden the dead ones)
  }
  /** Every particle gone; update() tidies the sizes on its next pass. */
  clear() { this.age.fill(1e9); this.idle = false; }
}

// ---------------------------------------------------------------- flat things on the ground
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), UP = new THREE.Vector3(0, 1, 0);
class Stains {
  /** One InstancedMesh per texture; stains are handed out round-robin so the oldest is the first to be painted over. */
  constructor(scene, textures, cap, rough = 0.5) {
    this.meshes = textures.map((map) => {
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({
        map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, roughness: rough, metalness: 0,
      }), cap);
      m.count = 0; m.frustumCulled = false; m.renderOrder = 2; m.receiveShadow = true;
      m.setColorAt(0, _c.set(1, 1, 1)); scene.add(m); m.cursor = 0; return m;
    });
    this.cap = cap;
  }
  /** Returns a handle: { mesh, i, x, y, z, rot } that can be resized or tinted later. */
  add(variant, x, y, z, size, rot, tint = 1, squash = 1) {
    const mesh = this.meshes[variant % this.meshes.length], i = mesh.cursor; mesh.cursor = (i + 1) % this.cap; mesh.count = Math.max(mesh.count, i + 1);
    const h = { mesh, i, x, y, z, rot, squash };
    this.set(h, size, tint); return h;
  }
  set(h, size, tint = 1) {
    _q.setFromAxisAngle(UP, h.rot).multiply(FLAT);
    _m.compose(_p.set(h.x, h.y, h.z), _q, _s.set(size, size * h.squash, 1));
    h.mesh.setMatrixAt(h.i, _m); h.mesh.setColorAt(h.i, _c.setRGB(tint, tint * 0.92, tint * 0.92));
    h.mesh.instanceMatrix.needsUpdate = true; h.mesh.instanceColor.needsUpdate = true;
  }
  clear() { for (const m of this.meshes) { m.count = 0; m.cursor = 0; } }
}

// ---------------------------------------------------------------- skid marks
class Skids {
  constructor(scene, quads = 3600) {
    this.max = quads; this.head = 0; this.tracks = new Map();
    this.pos = new Float32Array(quads * 12); this.col = new Float32Array(quads * 16);
    const index = new Uint32Array(quads * 6);
    for (let q = 0; q < quads; q++) index.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3], q * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; scene.add(this.mesh); this.geo = geo; this.dirty = false;
  }
  /** A tyre at (x, z) heading (dx, dz) leaves a mark of strength k (0 = lifting off). Call every frame for every wheel. */
  mark(key, x, z, dx, dz, k, width = 0.24) {
    let t = this.tracks.get(key);
    if (k < 0.06) { if (t && t.on) { this.quad(t, x, z, dx, dz, 0, width); t.on = false; } return; }
    if (!t) this.tracks.set(key, (t = { on: false }));
    if (!t.on) { Object.assign(t, { on: true, x, z, a: 0, lx: x, lz: z, dx, dz }); t.l = t.r = null; this.prime(t, x, z, dx, dz, width); return; }
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < 0.22) return;
    if (d > 4) { t.on = false; return; } // teleported
    this.quad(t, x, z, dx, dz, k, width);
  }
  prime(t, x, z, dx, dz, w) { const n = Math.hypot(dx, dz) || 1; t.px = -dz / n * w / 2; t.pz = dx / n * w / 2; t.x = x; t.z = z; }
  quad(t, x, z, dx, dz, k, w) {
    const n = Math.hypot(dx, dz) || 1, px = -dz / n * w / 2, pz = dx / n * w / 2, q = this.head, p = q * 12, c = q * 16;
    this.head = (q + 1) % this.max;
    const y0 = surface.y(t.x, t.z) + 0.012, y1 = surface.y(x, z) + 0.012, a0 = t.a, a1 = k;
    this.pos.set([t.x - t.px, y0, t.z - t.pz, t.x + t.px, y0, t.z + t.pz, x - px, y1, z - pz, x + px, y1, z + pz], p);
    for (let i = 0; i < 4; i++) { const a = (i < 2 ? a0 : a1) * 0.62; this.col.set([0.035, 0.032, 0.03, a], c + i * 4); }
    t.x = x; t.z = z; t.px = px; t.pz = pz; t.a = a1; this.dirty = true;
  }
  flush() { if (this.dirty) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; this.dirty = false; } }
  clear() { this.pos.fill(0); this.col.fill(0); this.tracks.clear(); this.dirty = true; }
}

// ---------------------------------------------------------------- the whole thing
const _v = new THREE.Vector3();
export class Fx {
  constructor(g) {
    this.g = g; const scene = g.scene;
    this.smoke = new Cloud(scene, 1100, puffTexture(), 6);
    this.drops = new Cloud(scene, 700, dropTexture(), 7);
    this.stains = new Stains(scene, [0, 1, 2, 3].map(splatTexture), 70, 0.42);
    this.pools = new Stains(scene, [poolTexture(), poolTexture()], 40, 0.22);
    this.skids = new Skids(scene);
    this.growing = []; this.light = new THREE.Vector3(1, 1, 1);
  }
  clear() { this.stains.clear(); this.pools.clear(); this.skids.clear(); this.growing.length = 0; for (const c of [this.smoke, this.drops]) c.clear(); }
  /** Particle density (0..1): smoke, sparks and blood spray are made at this share; the stains they leave are unchanged. */
  setDensity(k) { this.smoke.density = this.drops.density = k; }

  update(dt) {
    const night = this.g.clock?.night || 0, k = 1 - night * 0.78;
    this.light.set(k, k, k * 1.02);
    this.smoke.update(dt, this.light);
    this.drops.update(dt, _v.set(1, 1, 1), (x, y, z, size) => this.splat(x, y, z, size * rnd(5, 9)));
    // pools grow, then dry (and go darker)
    for (let i = this.growing.length - 1; i >= 0; i--) {
      const p = this.growing[i]; p.t += dt;
      if (p.t < p.delay) continue;
      const u = Math.min(1, (p.t - p.delay) / p.grow), size = p.max * (1 - (1 - u) * (1 - u)) + 0.05, dry = clamp(1 - (p.t - p.delay) / 90 * 0.45, 0.55, 1);
      this.pools.set(p.h, size, dry);
      if (u >= 1 && dry <= 0.56) this.growing.splice(i, 1);
    }
    this.skids.flush();
  }

  // -- blood
  splat(x, y, z, size, tint = 1) { return this.stains.add((Math.random() * 4) | 0, x, y + 0.012 + Math.random() * 0.004, z, size, Math.random() * TAU, tint, rnd(0.7, 1.2)); }
  /**
   * A bullet (or a blow) opens a wound at (x, y, z). `d` is the direction it was travelling: blood is flung out of the far side as
   * well as sprayed back. `power` 0..1+ scales how much; a headshot is a lot.
   */
  hit(x, y, z, d, power = 1, head = false) {
    const n = Math.round((10 + 16 * power) * (head ? 1.5 : 1)), D = this.drops;
    for (let i = 0; i < n; i++) {
      const fwd = i % 3 !== 0, sp = fwd ? rnd(1.5, 6.5) * (0.6 + power * 0.5) : rnd(0.6, 2.6);
      const dx = (fwd ? d.x : -d.x) + rnd(-0.55, 0.55), dy = (fwd ? d.y : -d.y) * 0.5 + rnd(-0.1, 0.8), dz = (fwd ? d.z : -d.z) + rnd(-0.55, 0.55), t = rnd(0, 0.35);
      const s = rnd(0.022, 0.06) * (fwd ? 1 : 0.7), shade = rnd(0.82, 1.2);
      D.emit({ x: x + dx * t * 0.15, y, z: z + dz * t * 0.15, vx: dx * sp, vy: dy * sp, vz: dz * sp, life: 1.6, s0: s, s1: s * 0.8, a: 0.96, r: 0.43 * shade, g: 0.035 * shade, b: 0.045 * shade, grav: 9.8, drag: 0.4, kind: i % 5 ? 1 : 2, spin: 0 });
    }
    for (let i = 0; i < (head ? 7 : 4); i++) { // the red mist that hangs for a moment
      this.smoke.emit({ x, y, z, vx: d.x * rnd(0.3, 1.8) + rnd(-0.5, 0.5), vy: rnd(0, 0.7), vz: d.z * rnd(0.3, 1.8) + rnd(-0.5, 0.5), life: rnd(0.35, 0.6), s0: 0.1, s1: rnd(0.35, 0.6), a: 0.42, r: 0.5, g: 0.02, b: 0.03, drag: 3.2 });
    }
    if (power > 0.5) this.dropAt(x + d.x * 0.7, z + d.z * 0.7, rnd(0.3, 0.6)); // a stain on the ground behind
  }
  /** A stain on whatever is on the ground at x, z. */
  dropAt(x, z, size) { this.splat(x, surface.y(x, z), z, size * rnd(0.8, 1.2)); }
  /** A body bleeds onto the ground at x, z: a pool that spreads over the next while. `amount` 0..1.5 is how much blood there is to lose. */
  pool(x, z, amount = 1, delay = 0.6, rot = Math.random() * TAU, full = false) {
    const y = surface.y(x, z) + 0.016 + this.growing.length % 7 * 0.0006;
    const h = this.pools.add((Math.random() * 2) | 0, x, y, z, 0.05, rot, 1, rnd(0.8, 1.2));
    this.growing.push({ h, t: full ? 999 : 0, delay, grow: 11 + amount * 8, max: rnd(1.0, 1.4) * (0.8 + amount * 0.6) * 1.15 });
    if (this.growing.length > 36) this.growing.shift();
    return h;
  }
  /** A body dragged along the ground leaves a smear (call as it slides). */
  smear(x, z, size = 0.35) { this.splat(x, surface.y(x, z), z, size, 0.9); }

  // -- cars
  /** Exhaust, tyre smoke and skid marks for one car. Called every frame for every car near the player. */
  car(c, dt) {
    const s = c.spec, f = c._fx || (c._fx = this.rig(c));
    const sin = Math.sin(c.heading), cos = Math.cos(c.heading), lx = cos, lz = -sin; // forward = (sin, cos), left = (cos, -sin)
    const at = (x, z) => [c.x + lx * x + sin * z, c.z + lz * x + cos * z];
    const sp = c.speed, running = !!c.driver, thr = running ? c.throttle : 0, vF = c.vF;
    // exhaust
    if (running && c.health > 0) {
      const rate = (6 + thr * 26 + (c.rpm / s.redline) * 10) * (s.len > 6 ? 1.4 : 1);
      f.exhaust += rate * dt;
      while (f.exhaust >= 1) {
        f.exhaust -= 1;
        const [x, z] = at(...f.pipes[f.pipe++ % f.pipes.length]), heavy = clamp(thr * (1 - sp / 25), 0, 1), shade = 0.78 - heavy * 0.36 + rnd(-0.05, 0.05);
        this.smoke.emit({
          x, y: f.pipeY + rnd(-0.03, 0.03), z, vx: c.vx * 0.55 - sin * (0.8 + thr * 2.2) + rnd(-0.18, 0.18), vy: rnd(0.1, 0.5), vz: c.vz * 0.55 - cos * (0.8 + thr * 2.2) + rnd(-0.18, 0.18),
          life: rnd(1.0, 1.8) + thr * 0.5, s0: rnd(0.07, 0.12), s1: rnd(0.55, 0.95) * (1 + thr * 0.6), a: 0.08 + thr * 0.2 + heavy * 0.08, r: shade, g: shade, b: shade * 1.03, drag: 1.7, rise: 0.4,
        });
      }
    }
    // a hurt engine smokes under the bonnet, a wrecked one burns
    if (c.health < 40 && !c.cold) {      // (a wreck burnt out long ago is cold)
      const bad = 1 - c.health / 40, rate = 6 + bad * 22 + (c.health <= 0 ? 16 : 0);
      f.hot += rate * dt;
      while (f.hot >= 1) {
        f.hot -= 1; const [x, z] = at(rnd(-0.4, 0.4), s.len / 2 - 0.9), black = c.health <= 0 ? 0.1 : 0.26 + (1 - bad) * 0.3, g = black + rnd(0, 0.06);
        this.smoke.emit({ x, y: 1.0 + rnd(0, 0.1), z, vx: c.vx * 0.5 + rnd(-0.3, 0.3), vy: rnd(1.0, 1.9), vz: c.vz * 0.5 + rnd(-0.3, 0.3), life: rnd(1.6, 2.6), s0: 0.2, s1: rnd(1.1, 1.7), a: 0.3 + bad * 0.3, r: g, g: g, b: g, drag: 0.9, rise: 0.9 });
      }
    }
    // tyres: sliding sideways, burning rubber, locking up under the brakes
    let k = clamp((c.slip - 2.4) / 3.2, 0, 1) * clamp(sp / 4, 0, 1);
    if (c.wheelspin > 0.12 && c.throttle > 0.5) k = Math.max(k, clamp(c.wheelspin * 1.4, 0, 1));
    if (c.brake > 0.6 && vF > 11) k = Math.max(k, clamp((vF - 11) / 14, 0, 0.72));
    if (c.handbrake && sp > 6) k = Math.max(k, 0.85);
    if (!running) k = 0;
    f.k += (k - f.k) * Math.min(1, dt * 14);
    const dx = c.vx, dz = c.vz, dn = Math.hypot(dx, dz), hx = dn > 1 ? dx / dn : sin, hz = dn > 1 ? dz / dn : cos; // marks follow where the tyre travels, not where the car points
    f.wheels.forEach((w, i) => {
      const [x, z] = at(w[0], w[1]), fl = c.flat ? c.flat[i] : 0, rag = c.lost?.[i] ? 1 : c.rag ? c.rag[i] : 0;
      let kw = w[1] < 0 ? f.k : f.k * 0.55; // the rear tyres do most of the sliding
      if (fl > 0.35 && sp > 1.5) { // a flat tyre: the rim digs a dark track into the road, throws sparks and shreds of rubber
        kw = Math.max(kw, clamp(sp / 5, 0, 1) * fl * 0.85);
        const sa = ((f.spark ??= [])[i] = (f.spark[i] || 0) + (6 + sp * 2.4) * fl * (0.12 + 0.88 * rag) * clamp((sp - 1.5) / 6, 0, 1) * dt);   // (rubber does not spark: the more of it is gone, the more steel is on the road)
        if (rag > 0.02 && rag < 0.97 && Math.random() < dt * Math.min(9, sp * 0.8)) this.drops.emit({ x, y: 0.14, z, vx: c.vx * 0.55 - hx * rnd(0, 3) + rnd(-1.2, 1.2), vy: rnd(1, 3.4), vz: c.vz * 0.55 - hz * rnd(0, 3) + rnd(-1.2, 1.2), life: rnd(0.5, 1.1), s0: rnd(0.04, 0.1), s1: 0.04, a: 1, r: 0.05, g: 0.05, b: 0.05, grav: 9.8, drag: 0.35, kind: 2, spin: rnd(-9, 9) });   // a rag of it
        for (let n = Math.floor(sa); n > 0; n--) {
          f.spark[i] -= 1;
          this.drops.emit({ x: x + rnd(-0.1, 0.1), y: 0.07 + rnd(0, 0.08), z: z + rnd(-0.1, 0.1), vx: c.vx * 0.35 - hx * rnd(1, 4) + rnd(-1.6, 1.6), vy: rnd(0.8, 2.8), vz: c.vz * 0.35 - hz * rnd(1, 4) + rnd(-1.6, 1.6), life: rnd(0.18, 0.5), s0: 0.04, s1: 0.012, a: 1, r: 1, g: rnd(0.55, 0.85), b: 0.25, grav: 9.8, drag: 0.3, kind: 2, spin: 0 });
        }
        if (Math.random() < dt * 14 * fl) this.smoke.emit({ x: x + rnd(-0.1, 0.1), y: 0.12, z: z + rnd(-0.1, 0.1), vx: c.vx * 0.3 + rnd(-0.4, 0.4), vy: rnd(0.2, 0.7), vz: c.vz * 0.3 + rnd(-0.4, 0.4), life: rnd(0.9, 1.5), s0: 0.2, s1: rnd(0.9, 1.4), a: 0.22, r: 0.46, g: 0.44, b: 0.42, drag: 1.4, rise: 0.25 });
      }
      this.skids.mark(`${c.id ??= ++Fx.ids}:${i}`, x, z, hx, hz, kw, s.bike ? 0.16 : 0.26);
      if (kw > 0.2) {
        f.smokeAcc[i] += (18 + 60 * kw) * dt;
        while (f.smokeAcc[i] >= 1) {
          f.smokeAcc[i] -= 1;
          this.smoke.emit({ x: x + rnd(-0.12, 0.12), y: 0.12 + rnd(0, 0.1), z: z + rnd(-0.12, 0.12), vx: c.vx * 0.3 + rnd(-0.5, 0.5), vy: rnd(0.25, 0.8), vz: c.vz * 0.3 + rnd(-0.5, 0.5), life: rnd(1.3, 2.2), s0: 0.3, s1: rnd(1.5, 2.6), a: 0.2 + kw * 0.25, r: 0.88, g: 0.88, b: 0.9, drag: 1.2, rise: 0.25 });
        }
      }
    });
  }
  /** A tyre bursts: a blast of air and dust from the wheel arch, a spray of rubber and, with the car on the move, a flash of sparks. */
  tyrePop(c, i, dir) {
    const v = new THREE.Vector3(); c.wheelAt(i, v);
    let ox = v.x - c.x, oz = v.z - c.z; const on = Math.hypot(ox, oz) || 1; ox /= on; oz /= on; // out of the car, sideways
    for (let n = 0; n < 9; n++) this.smoke.emit({ x: v.x + ox * 0.2 + rnd(-0.12, 0.12), y: v.y - 0.15 + rnd(0, 0.35), z: v.z + oz * 0.2 + rnd(-0.12, 0.12), vx: ox * rnd(1.5, 4.2) + c.vx * 0.6 + rnd(-0.6, 0.6), vy: rnd(0.2, 1.1), vz: oz * rnd(1.5, 4.2) + c.vz * 0.6 + rnd(-0.6, 0.6), life: rnd(0.6, 1.4), s0: 0.16, s1: rnd(0.7, 1.3), a: 0.34, r: 0.62, g: 0.6, b: 0.57, drag: 2.2, rise: 0.2 });
    for (let n = 0; n < 12; n++) this.drops.emit({ x: v.x + rnd(-0.15, 0.15), y: v.y - 0.05 + rnd(-0.15, 0.2), z: v.z + rnd(-0.15, 0.15), vx: ox * rnd(1, 5) + c.vx * 0.7 + rnd(-1.5, 1.5), vy: rnd(1.2, 4.2), vz: oz * rnd(1, 5) + c.vz * 0.7 + rnd(-1.5, 1.5), life: rnd(0.35, 0.8), s0: rnd(0.05, 0.1), s1: 0.04, a: 1, r: 0.07, g: 0.07, b: 0.07, grav: 9.8, drag: 0.25, kind: 2, spin: rnd(-8, 8) });
    if (c.speed > 4) for (let n = 0; n < 10; n++) this.drops.emit({ x: v.x, y: v.y - 0.3, z: v.z, vx: c.vx * 0.4 + rnd(-2, 2), vy: rnd(1, 3), vz: c.vz * 0.4 + rnd(-2, 2), life: rnd(0.2, 0.5), s0: 0.04, s1: 0.012, a: 1, r: 1, g: rnd(0.6, 0.85), b: 0.3, grav: 9.8, drag: 0.3, kind: 2, spin: 0 });
  }
  rig(c) { // where the tyres and the exhaust pipes are, in the car's own frame
    const s = c.spec, v = new THREE.Vector3(), wheels = [];
    c.group.updateWorldMatrix(true, true);
    for (const w of c.wheels || []) { w.getWorldPosition(v); c.group.worldToLocal(v); wheels.push([v.x, v.z]); }
    if (!wheels.length) wheels.push([-s.wid * 0.4, -s.len * 0.3], [s.wid * 0.4, -s.len * 0.3]);
    const pipes = s.bike ? [[0.22, -s.len / 2 + 0.15]] : [[s.wid * 0.28, -s.len / 2 + 0.06], [-s.wid * 0.28, -s.len / 2 + 0.06]];
    return { wheels, pipes, pipe: 0, pipeY: s.bike ? 0.3 : 0.27, exhaust: 0, hot: 0, k: 0, smokeAcc: wheels.map(() => 0) };
  }
  /** A cold engine catches: a thick puff from the tailpipes. */
  startup(c) {
    const f = c._fx || (c._fx = this.rig(c)), sin = Math.sin(c.heading), cos = Math.cos(c.heading);
    for (let i = 0; i < 12; i++) {
      const [px, pz] = f.pipes[i % f.pipes.length], x = c.x + cos * px + sin * pz, z = c.z - sin * px + cos * pz;
      this.smoke.emit({ x, y: f.pipeY, z, vx: -sin * rnd(0.8, 2.4) + rnd(-0.2, 0.2), vy: rnd(0.1, 0.5), vz: -cos * rnd(0.8, 2.4) + rnd(-0.2, 0.2), life: rnd(1.0, 1.8), s0: 0.1, s1: rnd(0.7, 1.2), a: 0.3, r: 0.45, g: 0.45, b: 0.47, drag: 1.6, rise: 0.4 });
    }
  }
}
Fx.ids = 0;
