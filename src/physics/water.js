// The water of a broken hydrant. Pieces of a column are thrown up by the main's pressure, are torn into strands and drops on the way, come down as veils and burst where they land, on the road or on the car
// that is standing there: each is a picture of water (assets/props/water.webp, made by tools/water/build.py) that lies along the way it is flying. Round the stump the road is under water, with the rings
// of what falls into it, for as long as it runs and a while after. One draw call for all the water in the air.
import * as THREE from 'three';
import { surface } from '../fx.js';
import { pushOut } from './hull.js';

const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), MAX = 340, RUNS = 32, DRY = 40, WIDE = 3.4, HIT = {}, UP = 0, FALL = 1, CROWN = 2;
const VERT = `
attribute vec3 aPos; attribute vec3 aAlong; attribute vec4 aForm; attribute vec3 aSize; varying vec2 vUv; varying float vShade; varying vec4 vForm;   // form: cell, the next cell's share, how much is seen, mirrored
void main() {
  vUv = vec2(aForm.w > 0.0 ? uv.x : 1.0 - uv.x, uv.y); vForm = aForm; vShade = aSize.z; vec3 eye = normalize(cameraPosition - aPos), side = cross(aAlong, eye); float l = length(side);
  side = l > 0.05 ? side / l : vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 along = mix(cross(eye, side), aAlong, smoothstep(0.0, 0.5, l));   // (coming straight at the eye it is round)
  gl_Position = projectionMatrix * viewMatrix * vec4(aPos + side * position.x * aSize.x + along * position.y * aSize.y, 1.0);
}`;
const FRAG = `
uniform sampler2D uMap; uniform vec3 uLight; varying float vShade; varying vec2 vUv; varying vec4 vForm;
vec4 cell(float i) { vec2 q = clamp(vUv, 0.006, 0.994); vec4 c = texture2D(uMap, vec2((mod(i, 4.0) + q.x) / 4.0, 1.0 - (floor(i / 4.0) + 1.0 - q.y) / 4.0)); return vec4(c.rgb * sqrt(c.rgb) * 0.98 * c.a, c.a); }   // (squared: the grey of thin water kept apart from the white of the foam)
void main() {
  vec4 c = cell(vForm.x); if (vForm.y > 0.01) c = mix(c, cell(vForm.x + 1.0), vForm.y); c *= vForm.z; if (c.a < 0.004) discard;
  gl_FragColor = vec4(c.rgb * uLight * vShade, c.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const POOL_VERT = `varying vec3 vW; varying vec2 vR; void main() { vR = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const POOL_FRAG = `
uniform vec3 uLight; uniform vec3 uSun; uniform float uT, uGrow, uRun, uSeen; varying vec3 vW; varying vec2 vR;
float h1(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
vec2 rings(vec2 p, float size, float t) { // the slope of the rings round where drops have fallen: one in every cell, again and again
  vec2 s = vec2(0.0), c0 = floor(p / size); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 c = c0 + vec2(float(i), float(j)); float o = h1(c + size), k = t * (1.3 + o) + o * 7.0, n = floor(k), u = fract(k); vec2 q = p - (c + vec2(h1(c + n), h1(c - n + 3.7))) * size; float d = length(q), r = u * size * 0.95; s += (q / max(d, 0.004)) * sin((d - r) * 42.0 / size * 0.35) * exp(-pow((d - r) / (size * 0.16), 2.0)) * (1.0 - u) * smoothstep(0.0, 0.25, u); } return s; }
void main() {
  float e = n2(vR * 2.3 + 5.0) * 0.55 + n2(vR * 6.0) * 0.25, r = length(vR) + (e - 0.4) * 0.42, wet = smoothstep(uGrow, uGrow - 0.10, r) * uSeen; if (wet < 0.01) discard;
  float deep = smoothstep(uGrow - 0.05, uGrow - 0.45, r + (n2(vW.xz * 1.7) - 0.5) * 0.35); vec2 s = (rings(vW.xz, 0.34, uT) + rings(vW.xz + 9.1, 0.21, uT * 1.2)) * 0.07 * uRun + (vec2(n2(vW.xz * 7.0 + uT * 1.6), n2(vW.xz * 7.0 - uT * 1.4 + 20.0)) - 0.5) * 0.10 * uRun;
  vec3 n = normalize(vec3(-s.x * deep, 1.0, -s.y * deep)), v = normalize(cameraPosition - vW), h = normalize(v + uSun); float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0), g = pow(max(dot(n, h), 0.0), 420.0) * 3.0 * deep;
  vec3 up = reflect(-v, n); vec3 sky = uLight * mix(vec3(0.50, 0.54, 0.58), vec3(0.30, 0.42, 0.60), clamp(up.y, 0.0, 1.0)); float a = wet * mix(0.34, 0.50, deep); f *= mix(0.25, 1.0, deep) * wet;
  float foam = deep * uRun * smoothstep(0.62, 0.80, n2(vW.xz * 11.0 + vR * uT * -0.7)) * smoothstep(0.55, 0.10, length(vR)) * 0.22 * wet;
  gl_FragColor = vec4(vec3(0.012, 0.014, 0.015) * uLight * a + sky * f + uLight * g * wet + uLight * 0.7 * foam, clamp(a + f + g + foam, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const BLEND = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

export class Water {
  constructor(g, scene) {
    this.g = g; this.p = []; this.jets = []; this.light = { value: new THREE.Vector3(1, 1, 1) }; this.sun = { value: new THREE.Vector3(0, 1, 0) };
    const map = new THREE.TextureLoader().load('assets/props/water.webp'); map.generateMipmaps = true; map.anisotropy = 2; map.colorSpace = THREE.SRGBColorSpace;
    const geo = (this.geo = new THREE.InstancedBufferGeometry()), q = new THREE.PlaneGeometry(1, 1); geo.index = q.index; geo.setAttribute('position', q.attributes.position); geo.setAttribute('uv', q.attributes.uv); this.A = {};
    for (const [n, k] of [['aPos', 3], ['aAlong', 3], ['aForm', 4], ['aSize', 3]]) geo.setAttribute(n, (this.A[n] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * k), k).setUsage(THREE.DynamicDrawUsage))); geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uMap: { value: map }, uLight: this.light }, ...BLEND })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false; this.mesh.name = 'water'; scene.add(this.mesh);
    this.pools = Array.from({ length: 3 }, () => { // a disc laid on the ground, whatever its shape there: its edge is drawn in the shader
      const P = [0, 0, 0], U = [0, 0], I = [], R = 9, S = 28; for (let r = 1; r <= R; r++) for (let s = 0; s < S; s++) { const a = (s / S) * TAU, k = r / R; P.push(Math.cos(a) * k, 0, Math.sin(a) * k); U.push(Math.cos(a) * k, Math.sin(a) * k); }
      for (let s = 0; s < S; s++) { I.push(0, 1 + ((s + 1) % S), 1 + s); for (let r = 0; r < R - 1; r++) { const a = 1 + r * S + s, b = 1 + r * S + ((s + 1) % S); I.push(a, b, a + S, b, b + S, a + S); } }
      const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); d.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); d.setIndex(I);
      const m = new THREE.Mesh(d, new THREE.ShaderMaterial({ vertexShader: POOL_VERT, fragmentShader: POOL_FRAG, uniforms: { uLight: this.light, uSun: this.sun, uT: { value: 0 }, uGrow: { value: 0 }, uRun: { value: 1 }, uSeen: { value: 0 } }, ...BLEND, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.frustumCulled = false; m.visible = false; m.renderOrder = 2; m.name = 'water'; scene.add(m); return { m, j: null };
    });
    (async () => { while (!g.gfx) await new Promise((r) => setTimeout(r, 100)); g.gfx.ahead(this.mesh); g.gfx.ahead(this.pools[0].m); })();   // (not at the moment of the crash)
  }
  /** The main is open at (x, y, z). */
  start(x, y, z) {
    const j = { x, y, z, t: 0, n: 0, mist: 0, pool: null }; this.jets.push(j); const p = this.pools.find((q) => !q.j) || this.pools.reduce((a, b) => (a.j.t > b.j.t ? a : b)); if (p.j) p.j.pool = null; p.j = j; j.pool = p;
    const A = p.m.geometry.attributes, V = A.position, U = A.uv; for (let i = 0; i < V.count; i++) { const dx = U.getX(i) * WIDE, dz = U.getY(i) * WIDE; V.setXYZ(i, dx, surface.y(x + dx, z + dz) - y + 0.014, dz); } V.needsUpdate = true; p.m.position.set(x, y, z); return j;
  }
  clear() { this.jets.length = this.p.length = 0; for (const p of this.pools) { p.j = null; p.m.visible = false; } this.mesh.visible = false; }
  add(kind, x, y, z, vx, vy, vz, life, w, h, a) { if (this.p.length < MAX) this.p.push({ kind, x, y, z, vx, vy, vz, t: 0, life, w, h, a, flip: Math.random() < 0.5 ? -1 : 1, look: 8 + ((Math.random() * 4) | 0), shade: rnd(0.62, 1.12), d: 0, hit: false }); }
  update(dt) {
    if (!this.jets.length && !this.p.length) { if (this.mesh.visible) this.mesh.visible = false; return; }
    const g = this.g, cam = g.gfx?.camera?.position ?? g.playerPos(), P = g.playerPos(); this.light.value.copy(g.fx.smoke.uLight.value); if (g.clock?.sunVec) this.sun.value.copy(g.clock.sunVec).normalize();
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i]; j.t += dt; const run = Math.min(1, Math.max(0, (RUNS - j.t) / 7)) * Math.min(1, j.t * 5), far = Math.hypot(j.x - P.x, j.z - P.z), p = j.pool;
      if (p) { const u = p.m.material.uniforms; p.m.visible = far < 80; u.uT.value = j.t; u.uGrow.value = Math.min(0.92, 0.16 + 0.76 * (1 - Math.exp(-j.t / 7))); u.uRun.value = run; u.uSeen.value = Math.min(1, j.t * 2, Math.max(0, (RUNS + DRY - j.t) / 18)); }
      if (j.t > RUNS + DRY) { if (p) { p.j = null; p.m.visible = false; } this.jets.splice(i, 1); continue; } if (far > 80 || !(run > 0)) continue; const f = Math.sqrt(run), surge = 1 + 0.05 * Math.sin(j.t * 9) + 0.04 * Math.sin(j.t * 23 + 1);
      for (j.n += dt * 52; j.n > 1; j.n--) { const a = rnd(0, TAU), o = Math.sqrt(Math.random()) * 0.95; this.add(UP, j.x + rnd(-0.03, 0.03), j.y + 0.12 + rnd(0, 0.14), j.z + rnd(-0.03, 0.03), Math.cos(a) * o, rnd(6.6, 9.3) * f * surge, Math.sin(a) * o, 4, rnd(0.85, 1.2), rnd(0.9, 1.25), 1); }
      for (j.mist += dt * 7 * run; j.mist > 1; j.mist--) { const a = rnd(0, TAU), r = rnd(0.2, 1.2); g.fx.smoke.emit({ x: j.x + Math.cos(a) * r, y: j.y + rnd(0.1, 3) * f, z: j.z + Math.sin(a) * r, vx: Math.cos(a) * 0.5, vy: rnd(-0.6, 0.3), vz: Math.sin(a) * 0.5, life: rnd(0.9, 1.6), s0: 0.6, s1: rnd(1.3, 2.1), a: 0.075, r: 0.88, g: 0.92, b: 0.95, drag: 1.2 }); }
    }
    const cars = (this.cars ??= []); cars.length = 0; for (const c of g.cars) if (!c.gone && !c.spec.bike && this.jets.some((j) => j.t < RUNS && Math.abs(c.x - j.x) < 8 && Math.abs(c.z - j.z) < 8)) cars.push(c);
    let n = 0; const L = this.p; for (const q of L) {
      q.t += dt; if (q.t >= q.life) continue; L[n++] = q; q.d = (q.x - cam.x) ** 2 + (q.y - cam.y) ** 2 + (q.z - cam.z) ** 2; if (q.kind === CROWN) { q.x += q.vx * dt; q.z += q.vz * dt; continue; }
      const k = 1 - 0.16 * dt; q.vx *= k; q.vz *= k; q.vy = q.vy * k - 9.81 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.kind === UP && q.vy < -1.2) { q.kind = FALL; q.t0 = q.t; q.w *= rnd(0.9, 1.25); }
      if (!q.hit) for (const c of cars) if (pushOut(c, 0, q.x, q.y, q.z, 0.05, true, HIT)) { // it bursts on the metal and runs off it
        q.hit = true; const under = HIT.ny < 0, a = rnd(0, TAU), s = under ? rnd(5, 9) : rnd(1.2, 3.2);   // (under it: beaten flat, it shoots out all round the car)
        q.x += HIT.nx * HIT.deep; q.y += HIT.ny * HIT.deep; q.z += HIT.nz * HIT.deep; if (HIT.ny > 0) this.burst(q, 0.8, HIT.vx, HIT.vz); q.vx = HIT.vx + HIT.nx * 1.4 + Math.cos(a) * s; q.vz = HIT.vz + HIT.nz * 1.4 + Math.sin(a) * s; q.vy = HIT.ny > 0 ? rnd(0.4, 1.4) : under ? rnd(0.5, 1.6) : q.vy * 0.3; if (under) { q.w *= 0.7; q.h *= 0.8; q.y = Math.min(q.y, surface.y(q.x, q.z) + 0.16); } q.kind = FALL; q.t0 = q.t - (under ? 0.3 : 0); if (!under) { q.w *= 0.8; q.h *= 0.6; q.a *= 0.7; } break;
      }
      if (q.y < surface.y(q.x, q.z) + 0.12 && q.vy < 0) { q.y = surface.y(q.x, q.z); q.life = 0; if (Math.random() < 0.75) this.burst(q, 1, 0, 0); }
    }
    L.length = Math.min(n, L.length); for (let i = L.length - 1; i >= 0; i--) if (L[i].t >= L[i].life) L.splice(i, 1); for (const b of this.born ?? []) if (L.length < MAX) { b.d = (b.x - cam.x) ** 2 + (b.y - cam.y) ** 2 + (b.z - cam.z) ** 2; L.push(b); } this.born = []; L.sort((a, b) => b.d - a.d); this.draw();
  }
  /** A crown of water where a piece of it lands. */
  burst(q, k, vx, vz) { const s = rnd(0.45, 0.95) * k; (this.born ??= []).push({ kind: CROWN, x: q.x, y: q.y, z: q.z, vx, vy: 0, vz, t: 0, life: rnd(0.26, 0.42), w: s * rnd(1, 1.4), h: s, a: 0.8, flip: Math.random() < 0.5 ? -1 : 1, look: 12, shade: rnd(0.7, 1.05), d: 0 }); }
  draw() {
    const { aPos: p, aAlong: v, aForm: f, aSize: s } = this.A, L = this.p; for (let i = 0; i < L.length; i++) {
      const q = L[i]; if (q.kind === CROWN) { const u = (q.t / q.life) * 3, c = Math.min(2, u | 0); p.setXYZ(i, q.x, q.y + q.h * 0.45, q.z); v.setXYZ(i, 0, 1, 0); f.setXYZW(i, 12 + c, u - c, q.a * Math.min(1, (3 - u) * 1.4), q.flip); s.setXYZ(i, q.w, q.h, q.shade); continue; }
      const sp = Math.hypot(q.vx, q.vy, q.vz) || 1, along = Math.min(1, sp / 2.5); p.setXYZ(i, q.x, q.y, q.z); const ux = (q.vx / sp) * along, uy = (q.vy / sp) * along + (1 - along), uz = (q.vz / sp) * along, l = Math.hypot(ux, uy, uz) || 1; v.setXYZ(i, ux / l, uy / l, uz / l);
      if (q.kind === UP) { const u = Math.min(6.99, (q.t / 0.95) * 7), c = u | 0; f.setXYZW(i, c, u - c, q.a * Math.min(1, q.t * 30 + 0.5) * 0.85 * (1 - 0.45 * (u / 7)), q.flip); const w = 0.42 + 0.95 * Math.min(1.3, q.t); s.setXYZ(i, q.w * w, q.h * (0.85 + 0.35 * Math.min(1, q.t)), q.shade); }
      else { const u = q.t - (q.t0 ?? 0); f.setXYZW(i, q.look, 0, q.a * 0.42 * Math.min(1, 0.35 + u * 4), q.flip); s.setXYZ(i, q.w * 1.1, q.h * (1.0 + 0.06 * sp), q.shade * 0.9); }
    }
    this.geo.instanceCount = L.length; this.mesh.visible = L.length > 0; for (const k in this.A) { const a = this.A[k]; a.clearUpdateRanges(); a.addUpdateRange(0, L.length * a.itemSize); a.needsUpdate = true; }
  }
}
