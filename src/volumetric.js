// Light you can see in the air. The haze (haze.js) does not know what stands in the light; this is where the light falls through it:
// - by day the sun, wherever it is not in a shadow: from the eye along each view ray, a dozen looks into the shadow cascades (shadows.js) say how
//   much of the way lies in the sun, so that beams stand between the houses and under the trees. Strongest looking towards a low sun, in the
//   damp of the early morning; faint at noon; none under a shower's clouds. As thick as the haze is, thinner with
//   height as it is, and a little uneven, so that a beam has some life in it.
// - by night the street lamps: how much of a lamp's light a view ray meets has an exact answer (the integral of 1 / distance² along a line), so
//   each lamp costs one line of arithmetic and no looks at all. And the headlights of the nearest cars, whose beams are stepped through.
// The light is only added: what the air takes away is the haze's business. It is worked out at a quarter of the picture's width and height (one pixel
// in sixteen), smoothed there, and laid over the picture by the depth of each pixel, so that it does not bleed round the edge of a near thing.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { LAMPF, LAMP_N } from './lampfield.js';
import { WET, PUDDLE_MAP } from './atmosphere.js';
import { HAZE, AIR_UNIFORMS } from './haze.js';
import { NO_MAP } from './shadows.js';

const OWN_BEAM = 0.04;   // how much of his own headlights' beams the driver sees in the air in first person
const STEPS = 12, NEAR_LAMPS = 5, LAMPS = 20, CARS = 4, MAPS = 3;
/** How thick the air is for the sun, for the lamps and for the headlights (per metre), and how far the sun's beams are followed (m). */
export const AIR = { sun: 0.0014, lamp: 0.0016, car: 0.0016, far: 120, damp: 1 };

const MarchShader = /* glsl */`
  #include <packing>
  uniform highp sampler2D tDepth; uniform highp sampler2DShadow tS0, tS1, tS2; uniform float uMap; uniform mat4 uS[ ${MAPS} ]; uniform vec3 uSplit;
  uniform mat4 uProjInv, uCamWorld; uniform vec3 uCam, uSunDir, uSun, uLampC, uCarC; uniform float uFar, uCarK;
  uniform vec4 hazeP, airSun; uniform sampler2D tUneven; uniform vec4 uLamp[ ${LAMPS} ]; uniform int uLamps, uCars; uniform vec4 uCarP[ ${CARS} ]; uniform vec4 uCarD[ ${CARS} ];
  varying vec2 vUv;
  // (the maps are depth textures that compare as they are read, shadows.js: at the middle of a texel, so that it is that texel alone)
  float open1( sampler2DShadow t, vec3 p ) { return any( lessThan( p, vec3( 0.0 ) ) ) || any( greaterThan( p, vec3( 1.0 ) ) ) ? 1.0 : textureLod( t, vec3( ( floor( p.xy * uMap ) + 0.5 ) / uMap, p.z - 0.0004 ), 0.0 ); }
  float sunAt( vec3 w, float z ) {
    if ( z < uSplit.x ) return open1( tS0, ( uS[ 0 ] * vec4( w, 1.0 ) ).xyz );
    if ( z < uSplit.y ) return open1( tS1, ( uS[ 1 ] * vec4( w, 1.0 ) ).xyz );
    if ( z < uSplit.z ) return open1( tS2, ( uS[ 2 ] * vec4( w, 1.0 ) ).xyz );
    return 1.0;
  }
  void main() {
    float d = texture2D( tDepth, vUv ).x;
    vec4 v = uProjInv * vec4( vec3( vUv, d ) * 2.0 - 1.0, 1.0 ); v.xyz /= v.w;
    float L = length( v.xyz ), depth = - v.z, D = min( L, uFar );
    vec3 ray = mat3( uCamWorld ) * ( v.xyz / L ), acc = vec3( 0.0 );
    float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), toZ = depth / L;
    if ( uSun.r + uSun.g + uSun.b > 0.0001 ) {
      float c = dot( ray, uSunDir ), g = 0.62, hg = ( 1.0 - g * g ) / ( 12.566 * pow( 1.0 + g * g - 2.0 * g * c, 1.5 ) ), sum = 0.0;
      for ( int i = 0; i < ${STEPS}; i ++ ) {
        float s = ( float( i ) + jit ) / ${STEPS.toFixed(1)}, t = D * s * s;                       // (closer together near the eye)
        vec3 w = uCam + ray * t;
        float uneven = 0.55 + 0.9 * textureLod( tUneven, w.xz * 0.021 + vec2( w.y * 0.03, airSun.w * 0.12732395 ), 2.0 ).b;   // (4 tiles in the 10 pi the drift goes round in: no jump)
        sum += 2.0 * s * sunAt( w, t * toZ ) * uneven * exp( - hazeP.y * max( w.y - hazeP.z, 0.0 ) );
      }
      acc += uSun * ( hg + 0.02 ) * sum * D / ${STEPS.toFixed(1)};
    }
    for ( int i = 0; i < ${LAMPS}; i ++ ) {
      if ( i >= uLamps ) break;
      vec3 o = uLamp[ i ].xyz - uCam; float t0 = dot( o, ray ), h = sqrt( max( dot( o, o ) - t0 * t0, 0.0 ) + 0.10 );
      acc += uLampC * uLamp[ i ].w * ( atan( ( L - t0 ) / h ) + atan( t0 / h ) ) / h * exp( - h * h * 0.035 );   // (the glow stays round the lamp: the air takes the rest)
    }
    if ( uCars > 0 ) {
      float N = min( L, 60.0 ); vec3 sum = vec3( 0.0 );
      for ( int k = 0; k < ${STEPS}; k ++ ) {
        float t = N * ( float( k ) + jit ) / ${STEPS.toFixed(1)}; vec3 w = uCam + ray * t;
        for ( int i = 0; i < ${CARS}; i ++ ) {
          if ( i >= uCars ) break;
          vec3 o = w - uCarP[ i ].xyz; float r2 = dot( o, o ), a = dot( o, uCarD[ i ].xyz ) * inversesqrt( max( r2, 0.01 ) );
          sum += uCarP[ i ].w * smoothstep( uCarD[ i ].w + 0.06, 0.985, a ) * max( 0.0, 1.0 - r2 / 900.0 ) / ( r2 + 6.0 );
        }
      }
      acc += uCarC * uCarK * sum * N / ${STEPS.toFixed(1)};
    }
    gl_FragColor = vec4( any( isnan( acc ) ) ? vec3( 0.0 ) : min( acc, vec3( 8.0 ) ), min( L, 2000.0 ) );
  }`;
// a 4 x 4 box as wide as the jitter's pattern, leaving out what lies at another depth
const SmoothShader = /* glsl */`
  uniform sampler2D tAir; uniform vec2 uTexel; varying vec2 vUv;
  void main() {
    vec4 c = texture2D( tAir, vUv ); vec3 acc = vec3( 0.0 ); float n = 0.0;
    for ( int y = 0; y < 4; y ++ ) for ( int x = 0; x < 4; x ++ ) {
      vec4 s = texture2D( tAir, vUv + ( vec2( float( x ), float( y ) ) - 1.5 ) * uTexel );
      float k = 1.0 / ( 0.02 + abs( s.a - c.a ) / ( 0.05 * c.a + 0.2 ) ); acc += s.rgb * k; n += k;
    }
    gl_FragColor = vec4( acc / n, c.a );
  }`;
const MixShader = /* glsl */`
  uniform sampler2D tColor, tAir; uniform highp sampler2D tDepth; uniform mat4 uProjInv; uniform vec2 uTexel; varying vec2 vUv;
  void main() {
    vec4 base = texture2D( tColor, vUv );
    vec4 v = uProjInv * vec4( vec3( vUv, texture2D( tDepth, vUv ).x ) * 2.0 - 1.0, 1.0 ); float L = min( length( v.xyz / v.w ), 2000.0 );
    vec2 p = vUv / uTexel - 0.5, f = fract( p ), o = ( floor( p ) + 0.5 ) * uTexel; vec3 acc = vec3( 0.0 ); float n = 0.0;
    for ( int y = 0; y < 2; y ++ ) for ( int x = 0; x < 2; x ++ ) {
      vec2 q = vec2( float( x ), float( y ) ); vec4 s = texture2D( tAir, o + q * uTexel ); vec2 w = mix( 1.0 - f, f, q );
      float k = ( w.x * w.y + 0.001 ) / ( 0.02 + abs( s.a - L ) / ( 0.05 * L + 0.2 ) ); acc += s.rgb * k; n += k;
    }
    gl_FragColor = vec4( base.rgb + acc / n, base.a );
  }`;

const quad = (fragmentShader, uniforms) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: CopyShader.vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false }));
const target = () => { const t = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); t.texture.name = 'Air'; return t; };
const vec4s = (n) => Array.from({ length: n }, () => new THREE.Vector4());

export class VolumePass extends Pass {
  /** `depth`: the scene's depth texture. `light()` gives this frame's lights: { csm, on (the maps are being drawn), sun (Light), real (the lamps lit by point lights), lamps (how much they are on) }. */
  constructor(camera, depth) {
    super();
    this.camera = camera; this.light = null; this.strength = 1; this.active = true;
    this.a = target(); this.b = target();
    const proj = { value: new THREE.Matrix4() }, texel = { value: new THREE.Vector2() };
    this.u = {
      tDepth: { value: depth }, tS0: { value: NO_MAP }, tS1: { value: NO_MAP }, tS2: { value: NO_MAP }, uMap: { value: 1024 }, uS: { value: Array.from({ length: MAPS }, () => new THREE.Matrix4()) }, uSplit: { value: new THREE.Vector3() },
      uProjInv: proj, uCamWorld: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3() }, uSun: { value: new THREE.Color() }, uFar: { value: AIR.far },
      uLamp: { value: vec4s(LAMPS) }, uLamps: { value: 0 }, uLampC: LAMPF.color, uCars: { value: 0 }, uCarP: { value: vec4s(CARS) }, uCarD: { value: vec4s(CARS) }, uCarC: LAMPF.carC, uCarK: { value: 0 },
      hazeP: AIR_UNIFORMS.hazeP, airSun: AIR_UNIFORMS.airSun, tUneven: PUDDLE_MAP,
    };
    this.march = quad(MarchShader, this.u);
    this.smooth = quad(SmoothShader, { tAir: { value: this.a.texture }, uTexel: texel });
    this.mix = quad(MixShader, { tColor: { value: null }, tAir: { value: this.b.texture }, tDepth: { value: depth }, uProjInv: proj, uTexel: texel });
    this.texel = texel.value;
  }
  setSize(w, h) {
    const W = Math.max(2, Math.ceil(w / 4)), H = Math.max(2, Math.ceil(h / 4));
    this.a.setSize(W, H); this.b.setSize(W, H); this.texel.set(1 / W, 1 / H);
  }
  /** This frame's lights into the uniforms; false if there is nothing to see. */
  gather() {
    const u = this.u, c = this.camera, l = this.light?.(); if (!l) return false;
    u.uProjInv.value.copy(c.projectionMatrixInverse); u.uCamWorld.value.copy(c.matrixWorld); u.uCam.value.setFromMatrixPosition(c.matrixWorld);
    // the sun, if its cascades are drawn (with no shadows there are no beams, only a brighter haze)
    const k = this.strength, L = l.csm?.lights, sun = l.on && L && L.every((q, i) => i >= MAPS || q.shadow.map);
    u.uSun.value.setRGB(0, 0, 0);
    if (sun) {
      const thick = HAZE.x / 0.0014, dry = 1 - 0.9 * WET.y;                    // (the damp of the early morning; no beams through a shower's clouds)
      u.uSun.value.copy(l.sun.color).multiplyScalar(l.sun.intensity * AIR.sun * AIR.damp * thick * dry * k);
      u.uSunDir.value.copy(l.csm.lightDirection).negate();
      const s = [0, 0, 0];
      for (let i = 0; i < MAPS; i++) {
        const q = L[Math.min(i, L.length - 1)]; u['tS' + i].value = q.shadow.map.texture; u.uS.value[i].copy(q.shadow.matrix);
        s[i] = i < L.length ? (l.csm.breaks[i] * Math.min(c.far, l.csm.maxFar)) : 0;
      }
      u.uSplit.value.set(...s); u.uMap.value = L[0].shadow.mapSize.x;
    }
    // the lamps: those of the world's shaders and the five real lights nearest the player; the furthest fade out before they are dropped
    const cam = u.uCam.value, damp = AIR.lamp * k * (1 + 1.4 * WET.y + 0.5 * WET.x), out = u.uLamp.value; let n = 0;
    const put = (x, y, z, w) => {
      if (n >= LAMPS || !(w > 0)) return;
      const d = Math.hypot(x - cam.x, z - cam.z), f = 1 - Math.min(1, Math.max(0, (d - 70) / 60)); if (f > 0) out[n++].set(x, y, z, w * damp * f);
    };
    if (l.lamps > 0.01) {
      for (const q of l.real) if (q.intensity > 0 && q.userData.lamp >= 0) put(q.position.x, q.position.y, q.position.z, q.intensity);
      const F = LAMPF.pos.value; for (let i = 0; i < Math.min(LAMP_N, LAMPF.lampCount.value); i++) put(F[i].x, F[i].y, F[i].z, F[i].w * l.lamps);
    }
    u.uLamps.value = n;
    const cars = l.lamps > 0.03 ? Math.min(CARS, LAMPF.carCount.value) : 0;
    for (let i = 0; i < cars; i++) {
      const p = u.uCarP.value[i].copy(LAMPF.carP.value[i]), d = u.uCarD.value[i].copy(LAMPF.carD.value[i]);
      // Looking down a beam from its own end, the air throws hardly any of it back. From the driver's seat his own beams filled the whole view with white fog; and so,
      // less, did those of a car behind that shone past his head: an eye inside a beam sees little of it.
      if (i === LAMPF.own) { p.w *= OWN_BEAM; continue; }
      const x = cam.x - p.x, y = cam.y - p.y, z = cam.z - p.z, a = (x * d.x + y * d.y + z * d.z) / (Math.hypot(x, y, z) || 1);
      p.w *= 1 - 0.85 * THREE.MathUtils.smoothstep(a, d.w - 0.04, d.w + 0.1);
    }
    u.uCars.value = cars; u.uCarK.value = AIR.car * k * (1 + 1.4 * WET.y);
    return sun || n > 0 || cars > 0;
  }
  render(renderer, writeBuffer, readBuffer) {
    this.gather(); // (after the scene and its shadow maps are drawn: the maps' matrices are this frame's)
    renderer.setRenderTarget(this.a); this.march.render(renderer);
    renderer.setRenderTarget(this.b); this.smooth.render(renderer);
    this.mix.material.uniforms.tColor.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.mix.render(renderer);
  }
  /** Asked before the chain runs: switches the pass off for frames with nothing in the air. */
  needed() { this.enabled = this.active && this.gather(); }
  dispose() { this.a.dispose(); this.b.dispose(); this.march.dispose(); this.smooth.dispose(); this.mix.dispose(); }
}
