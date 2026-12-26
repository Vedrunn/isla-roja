// Every street lamp in sight lights the street at night, not only the five nearest (daynight.js keeps those as real point lights, so
// cars and people are lit by them too). The next LAMP_N lamps round the camera go into one shared uniform array, and the world's own
// materials (streets, pavements, kerbs, facades, lawns, trim: everything built before the traffic and the people) add their light in the
// shader: a warm pool with the same falloff as the point lights (intensity over distance squared, cut off smoothly at RANGE), on the
// surfaces that face the lamp. No shadows; the pool decals under the lamps (city.js) stay as the glow on the ground.
import * as THREE from 'three';

export const LAMP_N = 32;
const RANGE = 28;
export const CAR_N = 10;      // the headlights of this many cars light the road and the walls in front of them
const CAR_RANGE = 36;
const CAR_MAX = 6;           // the most the headlights light anything up: near the car the beam levels off towards this instead of whiting out the road and the walls (and, through the bloom, the driver's whole view)
/** xyz: the bulb, w: its intensity (0: no lamp in this slot). `on`: 0 by day, else the night's lamp level (daynight.js). */
export const LAMPF = {
  pos: { value: Array.from({ length: LAMP_N }, () => new THREE.Vector4()) }, on: { value: 0 }, color: { value: new THREE.Color('#ffcf85') },
  lampCount: { value: 0 }, carCount: { value: 0 }, own: -1,   // (own: the slot of the car the player looks out of in first person, -1: none)
  carP: { value: Array.from({ length: CAR_N }, () => new THREE.Vector4()) },   // xyz: the car's lamps, w: their strength (0: no car in this slot)
  carD: { value: Array.from({ length: CAR_N }, () => new THREE.Vector4(0, 0, 1, 0.8)) },   // xyz: the way they point, w: the cosine of the edge of the beam
  carC: { value: new THREE.Color('#ffeec4') },
};
let lampCap = LAMP_N;
/** Caps how many street lamps shade the world at night (graphics.js sets this per preset). */
export const setLampCap = (n) => { lampCap = Math.max(0, Math.min(LAMP_N, n | 0)); };

/** Adds the lamp field to a MeshStandardMaterial (after whatever onBeforeCompile it already has). */
export function lampLit(m) {
  if (m.userData.lampLit) return m;
  m.userData.lampLit = true;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.uniforms.uLampP = LAMPF.pos; sh.uniforms.uLampOn = LAMPF.on; sh.uniforms.uLampC = LAMPF.color; sh.uniforms.uCarP = LAMPF.carP; sh.uniforms.uCarD = LAMPF.carD; sh.uniforms.uCarC = LAMPF.carC;
    sh.uniforms.uLampCount = LAMPF.lampCount; sh.uniforms.uCarCount = LAMPF.carCount;
    sh.vertexShader = 'varying vec3 vLampW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vLampW = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
      #else
        vLampW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
      #endif`);
    sh.fragmentShader = `uniform vec4 uLampP[ ${LAMP_N} ];\nuniform vec4 uCarP[ ${CAR_N} ];\nuniform vec4 uCarD[ ${CAR_N} ];\nuniform vec3 uCarC;\nuniform float uLampOn;\nuniform vec3 uLampC;\nuniform int uLampCount, uCarCount;\nvarying vec3 vLampW;\n` + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if ( uLampOn > 0.001 ) {
        vec3 lN = inverseTransformDirection( normal, viewMatrix ), lAcc = vec3( 0.0 );
        for ( int i = 0; i < ${LAMP_N}; i ++ ) {
          if ( i >= uLampCount ) break;
          vec4 L = uLampP[ i ];
          vec3 d = L.xyz - vLampW;
          float r2 = dot( d, d );
          if ( r2 > ${(RANGE * RANGE).toFixed(1)} ) continue;
          float cut = 1.0 - r2 / ${(RANGE * RANGE).toFixed(1)};
          lAcc += L.w * max( dot( lN, d * inversesqrt( r2 ) ), 0.0 ) * cut * cut / max( r2, 2.5 ); // (no hot spot on the wall right behind a lamp)
        }
        reflectedLight.directDiffuse += lAcc * uLampOn * uLampC * BRDF_Lambert( material.diffuseColor );
        // the headlights of the cars about: a beam (full in the middle, falling off to its edge) that reaches out ahead of each car, and lights the road it falls on as
        // well as the wall (a wall facing the car takes it in full, the flat road a third of it: the lamps sit low and graze the road)
        vec3 cAcc = vec3( 0.0 );
        for ( int i = 0; i < ${CAR_N}; i ++ ) {
          if ( i >= uCarCount ) break;
          vec4 C = uCarP[ i ];
          vec3 d = C.xyz - vLampW;
          float r2 = dot( d, d );
          if ( r2 > ${(CAR_RANGE * CAR_RANGE).toFixed(1)} ) continue;
          vec3 toS = - d * inversesqrt( r2 );
          vec4 D = uCarD[ i ];
          float beam = smoothstep( D.w, D.w + 0.2, dot( toS, D.xyz ) );
          if ( beam <= 0.0 ) continue;
          float cut = 1.0 - r2 / ${(CAR_RANGE * CAR_RANGE).toFixed(1)};
          float face = 0.34 + 0.66 * max( dot( lN, - toS ), 0.0 );
          cAcc += C.w * beam * face * cut * cut / max( r2, 5.0 );
        }
        cAcc *= ${CAR_MAX.toFixed(1)} / ( ${CAR_MAX.toFixed(1)} + max( cAcc.r, max( cAcc.g, cAcc.b ) ) );
        reflectedLight.directDiffuse += cAcc * uLampOn * uCarC * BRDF_Lambert( material.diffuseColor );
      }`);
  };
  m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|lampfield3'; };
  m.needsUpdate = true;
  return m;
}

/** Puts the lamp field on every opaque standard material under `root` (call once the world is built, before the first frame). */
export function lightWorld(root) {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || !m.isMeshStandardMaterial || m.transparent || m.userData.noLamps || m.userData.lampLit) continue;
      lampLit(m); n++;
    }
  });
  return n;
}

/** Fills the field: `L` the lamps ([x, z, y] each), the lamps to leave out (lit by real point lights), the camera's x, z, the level
 *  of each lamp (flicker, knocked down), and the night's lamp level. Call a few times a second. */
const near = [];
export function fillLamps(L, skip, cx, cz, level, on, intensity) {
  LAMPF.on.value = on;
  near.length = 0;
  if (on > 0.001 && lampCap > 0) for (let i = 0; i < L.length; i++) {
    if (skip.has(i)) continue;
    const d = (L[i][0] - cx) ** 2 + (L[i][1] - cz) ** 2;
    if (d < 140 * 140 && level(i) > 0.001) near.push(Math.floor(d) * 100000 + i); // (sorted by distance, the lamp's index in the low digits)
  }
  near.sort((a, b) => a - b);
  const P = LAMPF.pos.value, count = Math.min(lampCap, near.length);
  for (let k = 0; k < count; k++) {
    const i = near[k] % 100000;
    P[k].set(L[i][0], L[i][2] ?? 4.5, L[i][1], intensity * level(i));
  }
  LAMPF.lampCount.value = count;
}

/**
 * The headlights of the cars that are being driven: `cars` the car list, `skip` a car to leave out (none now: the player's own car is in it, with a real spot light besides, daynight.js), the camera's x, z, and the
 * night's lamp level. The nearest CAR_N of them go into the field: a beam about 35 degrees either way, reaching out ahead of the car.
 */
const lit = [];
export function fillCars(cars, skip, cx, cz, on) {
  const P = LAMPF.carP.value, D = LAMPF.carD.value;
  lit.length = 0;
  if (on > 0.03) for (const c of cars) {
    if (c === skip || !c.driver || c.health <= 0 || c.damage?.dark) continue;   // (dark: both headlights smashed, cardamage.js)
    const d = (c.x - cx) ** 2 + (c.z - cz) ** 2;
    if (d < 90 * 90) lit.push([d, c]);
  }
  lit.sort((a, b) => a[0] - b[0]);
  const count = Math.min(CAR_N, lit.length); LAMPF.own = -1;
  for (let k = 0; k < count; k++) {
    const c = lit[k][1], fx = Math.sin(c.heading), fz = Math.cos(c.heading), ahead = c.spec.len / 2 - 0.3, bike = !!c.spec.bike;
    if (c.fpv && c.driver === 'player') LAMPF.own = k;
    P[k].set(c.x + fx * ahead, c.group.position.y + 0.78, c.z + fz * ahead, (bike ? 520 : 1050) * (c.driver === 'player' ? 1.6 : 1) * on);   // (the player's own a little stronger: it is the one whose road they are watching)
    D[k].set(fx * 0.995, -0.06, fz * 0.995, bike ? 0.9 : 0.82);
  }
  LAMPF.carCount.value = count;
}
