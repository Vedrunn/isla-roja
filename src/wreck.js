// A car that has burned out. When a wreck blows up (response.js) it is charred where it stands: every material on it is swapped for a burnt one, drawn
// by one procedural shader that works in the car's own coordinates (so it needs no texture coordinates, and every model gets it):
//   - soot, ash and scale in layers of noise, with long streaks running down the panels and soot thickest where the fire was,
//   - blistered paint that survived the fire in patches, cooked dark, over rust and bare metal,
//   - a rough, pitted surface (the normal is perturbed from the same noise) and no shine left,
//   - embers still glowing in the cracks, fading over half a minute,
//   - the body itself dented, sagging at the roof and buckled where the blast hit (a small vertex displacement).
// The windows are blown out (the glass is gone and the burnt seats show), the tyres are burst, the driver's door hangs open, the lamps are smashed,
// the whole thing settles lopsided, and the road under it is scorched.
import * as THREE from 'three';
import { surface } from './fx.js';
import { inheritFlat } from './tyreflat.js';

const NOISE = /* glsl */ `
float wHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float wFbm(vec3 p) { float a = 0.55, s = 0.0; for (int i = 0; i < 3; i++) { s += a * wNoise(p); p = p * 2.03 + 11.7; a *= 0.45; } return s * 1.05; }
`;

const VERT_BEGIN = /* glsl */ `
vec3 transformed = vec3( position );
vWreckPos = position;
#if WRECK_CRUSH > 0
  float wDent = wNoise(position * 2.1 + 3.0) - 0.5, wDent2 = wNoise(position * 5.3) - 0.5;
  float wTop = smoothstep(0.75, 1.5, position.y);
  transformed += normal * (wDent * 0.13 + wDent2 * 0.05);                                  // dents and buckles
  transformed.y -= wTop * (0.04 + 0.11 * wNoise(position * 1.3 + 9.0));                     // the roof and the glasshouse sag
  transformed.y -= smoothstep(0.5, 1.2, position.z) * (1.0 - smoothstep(0.4, 1.0, position.y)) * 0.045 * wNoise(position * 3.0 + 1.0); // the bonnet buckles
#endif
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
#if WRECK_KIND == 0
  float wPaint = smoothstep(0.46, 0.86, wN1 * 0.8 + wN2 * 0.3) * (1.0 - wSoot * 0.5);
  wCol = mix(wCol, wOrig * 0.3 * (0.7 + 0.6 * wN3), wPaint * 0.7);                        // blisters of paint that survived, cooked dark
#elif WRECK_KIND == 1
  wCol = mix(vec3(0.07, 0.065, 0.06), wCol, 0.6);                                         // blackened chrome
#elif WRECK_KIND == 2
  wCol = mix(wOrig * 0.15, wCol, 0.72);                                                   // trim and upholstery
#elif WRECK_KIND == 3
  wCol = mix(vec3(0.028), vec3(0.15, 0.14, 0.13), wN3 * 0.7 * (1.0 - wSoot * 0.5));      // burnt rubber
#elif WRECK_KIND == 4
  wCol = vec3(0.02) + vec3(0.05) * wN3;                                                   // smashed lamps
#elif WRECK_KIND == 5
  wCol = mix(vec3(0.02, 0.018, 0.016), vec3(0.11, 0.1, 0.09), wN3 * 0.8);                 // the burnt interior
#endif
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
#if WRECK_KIND != 4
  float wEmb = smoothstep(0.6, 0.78, wN3 * 0.55 + wN2 * 0.45 + 0.04) * uEmber;
  totalEmissiveRadiance += vec3(1.0, 0.33, 0.06) * wEmb * (WRECK_KIND == 5 ? 2.0 : 1.3);
#endif
`;

/** A burnt copy of `src`. kind: 0 paint, 1 chrome, 2 trim, 3 rubber, 4 lamp, 5 interior; crush: dent the mesh. */
function burnt(src, kind, crush, ember) {
  const m = src.clone();
  m.transparent = false; m.opacity = 1; m.depthWrite = true;
  m.emissive = new THREE.Color(0, 0, 0); m.emissiveIntensity = 1;
  m.metalness = kind === 1 ? 0.5 : 0.08; m.roughness = 0.85; m.envMapIntensity = (m.envMapIntensity ?? 1) * 0.18;
  m.defines = { ...(m.defines || {}), WRECK_KIND: kind, WRECK_CRUSH: crush ? 1 : 0 };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uEmber = ember;
    shader.vertexShader = `varying vec3 vWreckPos;\n${NOISE}\n${shader.vertexShader.replace('#include <begin_vertex>', VERT_BEGIN)}`;
    shader.fragmentShader = `varying vec3 vWreckPos;\nuniform float uEmber;\n${NOISE}\n${shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${FRAG_ROUGH}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAG_EMBER}`)}`;
  };
  m.customProgramCacheKey = () => `wreck${kind}${crush ? 'c' : ''}`;
  inheritFlat(src, m); // (a burst tyre goes on being pressed flat at the bottom: tyreflat.js)
  m.needsUpdate = true;
  return m;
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
  const ember = { value: 1 }, made = new Map(), fresh = [], wheelMeshes = new Set();
  let roomRef = null;
  if (!car.spec.tank) for (let i = 0; i < car.wheels.length; i++) car.prepTyre(i); // (before the materials are swapped, so the burnt tyres can go flat)
  for (const w of car.squash || []) w.traverse((o) => wheelMeshes.add(o));
  const detailed = !!car.seat && !car.spec.bike;                  // the finely modelled cars have real glass over a real cabin
  const pick = (src, wheel) => {
    const key = `${wheel ? 'w' : 'b'}`;
    let m = made.get(src); if (m?.[key]) return m[key];
    let kind = 0;
    if (src.transparent && src.opacity < 0.9) kind = 6;                                             // glass
    else if (src.emissive && src.emissiveIntensity > 0.1) kind = 4;                                 // lamps
    else if (src.metalness > 0.7) kind = 1;                                                         // chrome
    else if (src.vertexColors || src.map) kind = wheel ? 3 : 2;                                     // trim, rubber, upholstery
    else if (wheel) kind = 3;
    const out = kind === 6 ? null : burnt(src, kind, !wheel && kind !== 4, ember);
    if (out) fresh.push(out);
    (m ??= {})[key] = out; made.set(src, m);
    return out;
  };
  car.group.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const wheel = wheelMeshes.has(o), list = Array.isArray(o.material) ? o.material : [o.material], out = list.map((s) => pick(s, wheel));
    if (out.some((m) => !m)) { // glass
      if (detailed) { o.visible = false; return; }
      const solid = burnt(list[0], 5, true, ember); fresh.push(solid); o.material = solid; return; // the box-built cars keep a charred cabin block
    }
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  if (detailed) {
    const mat = burnt(new THREE.MeshStandardMaterial({ color: '#2a2724', side: THREE.DoubleSide }), 5, false, ember); fresh.push(mat);
    roomRef = interior(car, mat); car.body.add(roomRef);
  }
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
    update(dt) { this.age += dt; ember.value = Math.max(0, 1 - this.age / EMBER_LIFE); },
    dispose() { scene.remove(mark); for (const m of fresh) m.dispose(); if (roomRef) car.body.remove(roomRef); },
  };
  return (car.wreck = wreck);
}
