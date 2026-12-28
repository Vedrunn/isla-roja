// A car that has burned out. When a wreck blows up (response.js) it is charred where it stands: every material on it is swapped for a burnt one, drawn
// by one procedural shader that works in the car's own coordinates (so it needs no texture coordinates, and every model gets it):
//   - soot, ash and scale in layers of noise, with long streaks running down the panels and soot thickest where the fire was,
//   - blistered paint that survived the fire in patches, cooked dark, over rust and bare metal,
//   - a rough, pitted surface (the normal is perturbed from the same noise) and no shine left,
//   - embers still glowing in the cracks, fading over half a minute,
//   - the body itself dented, sagging at the roof and buckled where the blast hit (a small vertex displacement).
// The windows are blown out (the glass is gone and the burnt seats show), the tyres are burst, the driver's door hangs open, the lamps are smashed,
// the whole thing settles lopsided, and the road under it is scorched.
//
// Cost. Building a shader program is slow on Windows (the browser translates it for Direct3D): this one took ~1.6 s, and a wreck used to need about
// ten of them (one per kind of part, per crush, per feature of the material it replaced), built the moment the wreck was first seen, so the game
// stood still for many seconds when a car blew up or when you walked up to a wreck. Now:
//   - the noise is read from a small tiling 3D texture instead of being worked out with hashes (a few texture reads, quick to build and to draw),
//   - every burnt part is the same plain material: the kind of part and the crush are uniforms, not defines, so ALL wrecks share one program
//     (two more for two-sided parts and for the burst tyres),
//   - and those few programs are built in the background while the game loads (warmWrecks, called by graphics.js), before any car can blow up.
import * as THREE from 'three';
import { surface } from './fx.js';
import { inheritFlat, makeFlattenable } from './tyreflat.js';
import { looseMeshes } from './carkit.js';
import { Damage, shardProbe } from './cardamage.js';

const NOISE_N = 32; // the noise texture is NOISE_N³ random values that tile
const NOISE = /* glsl */ `
uniform highp sampler3D uWNoise;
float wNoise(vec3 x) { // value noise: the texture's own trilinear filter, with the smooth (smoothstep) weights put into the coordinate
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return texture(uWNoise, (i + f + 0.5) * ${(1 / NOISE_N).toFixed(6)}).r;
}
float wFbm(vec3 p) { return (0.55 * wNoise(p) + 0.2475 * wNoise(p * 2.03 + 11.7) + 0.111375 * wNoise(p * 4.1209 + 35.451)) * 1.05; }
`;

const VERT_BEGIN = /* glsl */ `
vec3 transformed = vec3( position );
vWreckPos = position;
if (uWCrush > 0.5) {
  float wDent = wNoise(position * 2.1 + 3.0) - 0.5, wDent2 = wNoise(position * 5.3) - 0.5;
  float wTop = smoothstep(0.75, 1.5, position.y);
  transformed += normal * (wDent * 0.13 + wDent2 * 0.05);                                  // dents and buckles
  transformed.y -= wTop * (0.04 + 0.11 * wNoise(position * 1.3 + 9.0));                     // the roof and the glasshouse sag
  transformed.y -= smoothstep(0.5, 1.2, position.z) * (1.0 - smoothstep(0.4, 1.0, position.y)) * 0.045 * wNoise(position * 3.0 + 1.0); // the bonnet buckles
}
`;

const FRAG_COLOR = /* glsl */ `
vec3 wp = vWreckPos;
float wN1 = wFbm(wp * 1.5), wN2 = wFbm(wp * 3.6 + 5.0), wN3 = wFbm(wp * 8.0 + 2.0);
float wStreak = wFbm(vec3(wp.x * 5.0, wp.y * 0.8, wp.z * 5.0) + 1.0);                   // soot running down the panels
vec3 wOrig = diffuseColor.rgb;
float wSoot = clamp(0.74 + (wN1 - 0.5) * 0.9 + (wStreak - 0.5) * 0.7 + smoothstep(0.0, 0.9, wp.z) * 0.1, 0.25, 1.0);
float wRust = smoothstep(0.52, 0.86, wN1 * 0.55 + wN2 * 0.5 + (wStreak - 0.5) * 0.3);
vec3 wChar = mix(vec3(0.03, 0.027, 0.025), vec3(0.085, 0.077, 0.07), wN3);
vec3 wAsh = vec3(0.30, 0.285, 0.262) * (0.7 + 0.5 * wN3);
vec3 wCol = mix(wAsh, wChar, wSoot);
wCol = mix(wCol, vec3(0.2, 0.085, 0.035) * (0.55 + 0.7 * wN3), wRust * 0.5);            // rust where the metal is bare
int wK = int(uWKind + 0.5);
if (wK == 0) {
  float wPaint = smoothstep(0.46, 0.86, wN1 * 0.8 + wN2 * 0.3) * (1.0 - wSoot * 0.5);
  wCol = mix(wCol, wOrig * 0.3 * (0.7 + 0.6 * wN3), wPaint * 0.7);                        // blisters of paint that survived, cooked dark
} else if (wK == 1) {
  wCol = mix(vec3(0.07, 0.065, 0.06), wCol, 0.6);                                         // blackened chrome
} else if (wK == 2) {
  wCol = mix(wOrig * 0.15, wCol, 0.72);                                                   // trim and upholstery
} else if (wK == 3) {
  wCol = mix(vec3(0.028), vec3(0.15, 0.14, 0.13), wN3 * 0.7 * (1.0 - wSoot * 0.5));      // burnt rubber
} else if (wK == 4) {
  wCol = vec3(0.02) + vec3(0.05) * wN3;                                                   // smashed lamps
} else {
  wCol = mix(vec3(0.02, 0.018, 0.016), vec3(0.11, 0.1, 0.09), wN3 * 0.8);                 // the burnt interior
}
float wH = wN2 * 0.65 + wN3 * 0.35 + wRust * 0.25;
diffuseColor.rgb = wCol;
`;

const FRAG_ROUGH = /* glsl */ `
roughnessFactor = clamp(0.66 + 0.34 * wN2 + 0.2 * wRust, 0.5, 1.0);
`;

const FRAG_NORMAL = /* glsl */ `
{ // pits and scale: tilt the normal by the slope of the noise height
  vec3 wSx = dFdx(-vViewPosition), wSy = dFdy(-vViewPosition);
  vec2 wGrad = vec2(dFdx(wH), dFdy(wH)) * 0.4;
  vec3 wR1 = cross(wSy, normal), wR2 = cross(normal, wSx);
  float wDet = dot(wSx, wR1);
  vec3 wG = sign(wDet) * (wGrad.x * wR1 + wGrad.y * wR2);
  normal = normalize(abs(wDet) * normal - wG);
}
`;

const FRAG_EMBER = /* glsl */ `
if (wK != 4) {
  float wEmb = smoothstep(0.6, 0.78, wN3 * 0.55 + wN2 * 0.45 + 0.04) * uEmber;
  totalEmissiveRadiance += vec3(1.0, 0.33, 0.06) * wEmb * (wK == 5 ? 2.0 : 1.3);
}
`;

// the noise: NOISE_N³ random bytes, tiling, filtered by the GPU (made once, shared by every wreck)
const NOISE_U = { value: null };
function noiseTexture() {
  if (NOISE_U.value) return NOISE_U;
  const d = new Uint8Array(NOISE_N ** 3);
  let s = 0x9e3779b9;
  for (let i = 0; i < d.length; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; d[i] = s & 255; }
  const t = new THREE.Data3DTexture(d, NOISE_N, NOISE_N, NOISE_N);
  t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.unpackAlignment = 1;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.needsUpdate = true;
  NOISE_U.value = t;
  return NOISE_U;
}

// Every burnt material compiles the same shader text; the program also depends on the side (two-sided parts) and on the burst-tyre hook
// (tyreflat.js), so a wreck needs at most four programs, shared by all wrecks. The key must not change with the part: see the header.
function hook(shader) {
  shader.uniforms.uEmber = this.userData.ember; shader.uniforms.uWKind = this.userData.kind; shader.uniforms.uWCrush = this.userData.crush;
  shader.uniforms.uWNoise = noiseTexture();
  shader.vertexShader = `varying vec3 vWreckPos;\nuniform float uWCrush;\n${NOISE}\n${shader.vertexShader.replace('#include <begin_vertex>', VERT_BEGIN)}`;
  shader.fragmentShader = `varying vec3 vWreckPos;\nuniform float uEmber;\nuniform float uWKind;\n${NOISE}\n${shader.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${FRAG_ROUGH}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAG_EMBER}`)}`;
}
const KEY = () => 'wreck';

/** A burnt stand-in for `src`: a plain material of its colour (no maps or vertex colours: they would each need a program of their own).
 *  kind: 0 paint, 1 chrome, 2 trim, 3 rubber, 4 lamp, 5 interior; crush: dent the mesh. */
function burnt(src, kind, crush, ember) {
  const m = new THREE.MeshStandardMaterial({ color: src?.color ?? 0xffffff, side: src?.side === THREE.FrontSide || !src ? THREE.FrontSide : THREE.DoubleSide });
  m.metalness = kind === 1 ? 0.5 : 0.08; m.roughness = 0.85; m.envMapIntensity = 0.18;
  m.userData.ember = ember; m.userData.kind = { value: kind }; m.userData.crush = { value: crush ? 1 : 0 };
  m.onBeforeCompile = hook;
  m.customProgramCacheKey = KEY;
  if (src) inheritFlat(src, m); // (a burst tyre goes on being pressed flat at the bottom: tyreflat.js)
  return m;
}

/**
 * Build the wreck programs ahead of time, in the background (the browser compiles them on its own threads where it can), so the first car that blows
 * up does not stop the game. `shadows` (shadows.js) sets the materials up for the sun's cascades the way they will be drawn. Called again after a
 * change of graphics level, which changes the programs. Safe to call often: it only builds what is missing.
 */
let warmTarget = null, warmed = [], building = Promise.resolve(); // (the materials are kept: disposing them would release the programs they built)
export function warmWrecks(renderer, scene, camera, shadows, post) {
  const ember = { value: 0 }, mats = [];
  for (const side of [THREE.FrontSide, THREE.DoubleSide]) for (const tyre of [false, true]) {
    const m = burnt({ color: new THREE.Color(0x777777), side }, 0, false, ember);
    if (tyre) makeFlattenable(m, 1, 0.3);
    if (shadows?.on) shadows.patch(m);
    mats.push(m);
  }
  const group = new THREE.Group(), geo = new THREE.BoxGeometry(0.01, 0.01, 0.01);
  for (const m of mats) { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; group.add(o); }
  const [sg, sm] = scorch(); group.add(new THREE.Mesh(sg, sm)); // the scorch on the road (shared by every wreck, never disposed)
  for (const o of [...looseMeshes(geo), shardProbe()]) { if (shadows?.on) shadows.patchAll(o); group.add(o); } // and the finishes of a car taken apart (carkit.js: these materials are the game's own, and stay)
  // the scene is drawn into the post-processing chain's buffers, not the screen, and three.js builds a slightly different program for each
  // (tone mapping and colour space are done at the end of the chain): build them for the same kind of target
  const prev = renderer.getRenderTarget();
  if (post) renderer.setRenderTarget(warmTarget ??= new THREE.WebGLRenderTarget(1, 1));
  let done;
  try { done = renderer.compileAsync(group, camera, scene); }
  finally { renderer.setRenderTarget(prev); }
  const old = warmed, before = building; warmed = mats; building = Promise.resolve(done).catch(() => {});
  // the programs of an older graphics level (the new ones are held by `mats` now) go once theirs are built: three.js fails on a material
  // disposed while it is still waiting for it
  before.then(() => { for (const m of old) m.dispose(); });
  return building;
}

// the scorch on the road: soft, dark in the middle, ragged at the edge; one texture and one quad geometry for every wreck
let scorchMat = null, scorchGeo = null;
function scorch() {
  if (!scorchMat) {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), rnd = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 70; i++) { // overlapping soft blots, thickest near the middle
      const a = Math.random() * Math.PI * 2, d = Math.pow(Math.random(), 1.6) * S * 0.36, r = rnd(S * 0.06, S * 0.17), cx = S / 2 + Math.cos(a) * d, cy = S / 2 + Math.sin(a) * d;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(8,7,6,.34)'); g.addColorStop(1, 'rgba(8,7,6,0)');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    }
    x.globalCompositeOperation = 'destination-in';
    const m = x.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.5); m.addColorStop(0, '#fff'); m.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = m; x.fillRect(0, 0, S, S);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    scorchMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    scorchGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  }
  return [scorchGeo, scorchMat];
}

/** The seats, dash and wheel of the burnt cabin, seen through the blown-out windows. Built from the baked driver's place so it fits every model. */
function interior(car, material) {
  const s = car.spec, g = new THREE.Group(), box = (w, h, d, x, y, z, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
  const body = car.seat?.children[0], bx = body ? body.position.x : 0.4, by = body ? body.position.y - 0.38 : 0.62, bz = body ? body.position.z : -0.05;
  const half = Math.min(1.5, s.wid * 0.72) / 2;
  box(half * 2, 0.16, 0.56, 0, by, bz + 0.04);                          // front bench
  box(half * 2, 0.66, 0.15, 0, by + 0.38, bz - 0.28, -0.2);              // its back, slumped
  box(half * 2, 0.16, 0.5, 0, by - 0.02, bz - Math.min(1.25, s.len * 0.23));       // rear bench
  box(half * 2, 0.6, 0.14, 0, by + 0.34, bz - Math.min(1.25, s.len * 0.23) - 0.26, -0.14);
  box(s.wid * 0.74, 0.2, 0.42, 0, by + 0.48, bz + 0.78);                // dash
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 6, 14), material); wheel.position.set(bx, by + 0.52, bz + 0.5); wheel.rotation.x = -0.95; g.add(wheel);
  return g;
}

/**
 * Burn `car` out. `ember` glow fades over `EMBER_LIFE` seconds; update(dt) is called by the car every frame. Returns the wreck handle (car.wreck).
 */
const EMBER_LIFE = 30;
export function burnOut(car, scene) {
  if (car.wreck) return car.wreck;
  const damage = Damage.of(car);   // (its windows are blown out below)
  const ember = { value: 1 }, made = new Map(), fresh = [], wheelMeshes = new Set();
  let roomRef = null;
  car.fusion?.split();   // (each finish burns its own way: the car's separate meshes are put back, carfuse.js)
  if (!car.spec.tank) for (let i = 0; i < car.wheels.length; i++) car.prepTyre(i); // (before the materials are swapped, so the burnt tyres can go flat)
  for (const w of car.squash || []) w.traverse((o) => wheelMeshes.add(o));
  const detailed = !!car.seat && !car.spec.bike;                  // the finely modelled cars have real glass over a real cabin
  const pick = (src, wheel) => {
    const key = `${wheel ? 'w' : 'b'}`;
    let m = made.get(src); if (m?.[key]) return m[key];
    let kind = 0;
    if (src.userData.cabin) kind = 5;                                                               // (a door's lining, on the road with it)
    else if (src.transparent && src.opacity < 0.9) kind = 6;                                             // glass
    else if (src.emissive && src.emissive.getHex() !== 0) kind = 4;                                 // lamps (a glow colour; every lit material has an emissiveIntensity)
    else if (src.userData.coat) kind = wheel ? 3 : 0;                                               // a downloaded model's painted texture
    else if (src.metalness > 0.7) kind = 1;                                                         // chrome
    else if (src.vertexColors || src.map) kind = wheel ? 3 : 2;                                     // trim, rubber, upholstery
    else if (wheel) kind = 3;
    const out = kind === 6 ? null : burnt(src, kind, !wheel && kind !== 4 && kind !== 5, ember);
    if (out) fresh.push(out);
    (m ??= {})[key] = out; made.set(src, m);
    return out;
  };
  car.group.traverse((o) => {
    if (!o.isMesh || !o.material || o.userData.cabin) return;
    const wheel = wheelMeshes.has(o), list = Array.isArray(o.material) ? o.material : [o.material], out = list.map((s) => pick(s, wheel));
    if (out.some((m) => !m)) { // glass
      if (detailed) { o.visible = false; return; }
      const solid = burnt(list[0], 5, true, ember); fresh.push(solid); o.material = solid; return; // the box-built cars keep a charred cabin block
    }
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  if (detailed) {
    const mat = burnt({ color: new THREE.Color('#2a2724'), side: THREE.DoubleSide }, 5, false, ember); fresh.push(mat);
    if (car.interior) { car.interior.eye = car.seat.children[0].position.y + 1.58; car.interior.burn(mat); } else { roomRef = interior(car, mat); car.body.add(roomRef); }   // (its own seats and dashboard, burnt: interiors.js)
  }
  damage?.shatterAll();
  // tyres burst, the door hangs open, the lamps are out, the whole car settles lopsided
  if (!car.spec.tank) for (let i = 0; i < car.flatTo.length; i++) car.flatTo[i] = 1;
  car.wreckP = (Math.random() - 0.5) * 0.07; car.wreckR = (Math.random() - 0.5) * 0.1;
  car.popV = 3.4; car.popY = 0;                                         // the blast lifts it and drops it
  car.siren = false; car.lights.length = 0;
  const [geo, smat] = scorch(), mark = new THREE.Mesh(geo, smat), s = car.spec;
  mark.scale.set(s.wid * 2.3, 1, s.len * 1.5); mark.rotation.y = car.heading; mark.renderOrder = 1;
  mark.position.set(car.x, surface.y(car.x, car.z) + 0.03, car.z); scene.add(mark);
  const wreck = {
    ember, age: 0, mark,
    /** Something that comes to light on it afterwards (the engine under a bonnet that falls off) is burnt as well. */
    char(o) { o.traverse((m) => { if (m.isMesh && m.material) m.material = pick(m.material, false) || m.material; }); },
    update(dt) { this.age += dt; ember.value = Math.max(0, 1 - this.age / EMBER_LIFE); },
    dispose() { scene.remove(mark); for (const m of fresh) m.dispose(); if (roomRef) car.body.remove(roomRef); },
  };
  return (car.wreck = wreck);
}
