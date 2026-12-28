// The bad air of a poor city: coal smoke, exhaust and dust that hang low over the streets. A layer of its own, on top of everything else and changing none of it:
// the lights, the sky, the materials, the weather and the distance fog (atmosphere.js) are as they are without it (?nosmog: exactly that, for comparison).
// - The smog: worked out once for each pixel of the finished picture from how far away it is (the depth the scene has drawn anyway), and laid over it. No
//   texture of the picture is read or copied, and nothing is drawn twice, however much of the city stands behind something else. As in photographs of such
//   air: the nearest metres are clear; it lies low, so that roofs and towers stand out of it and the sky over them stays as it was; it is patchy, and
//   moves with the wind; what is far off goes flat and cool by steps, but never disappears (THICKEST); towards the sun it turns brown.
// - The dust: motes in a box round the camera, moved and lit on the graphics card.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { ground } from './ground.js';
import { WIND } from './foliage.js';
import { WET } from './atmosphere.js';
import { LAMPF } from './lampfield.js';
import { NO_MAP } from './shadows.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), hill = (x, at, w) => Math.exp(-(((x - at) / w) ** 2));
const CLEAR = 14;                              // metres of clear air in front of the eye
const THICKEST = 0.68;                         // the most of a thing the smog ever hides
const WIDE = 0.0016, WIDE_TOP = 70;            // the haze everywhere: per metre at the ground, and the height it thins over
const LOW = 0.0052, LOW_TOP = 13;              // the layer that lies in the streets, the same
const COOL = [0.82, 1.0, 1.17], DULL = 0.3;     // its colour: the distance fog's brightness without its yellow, and duller than the sky (soot takes light)
const DUST_SUN = 0.17, DUST_LAMP = 0.09;       // how brightly a mote shows in the sun and by a lamp

// ---------------------------------------------------------------- the smog
const SMOG_FRAG = /* glsl */`
  uniform highp sampler2D tDepth; uniform sampler2D tPatches; uniform mat4 uProjInv, uCamWorld; uniform vec3 uCam, uSunDir, uColor, uSunny;
  uniform vec4 uAir; uniform vec2 uDrift; uniform float uFar, uGround; varying vec2 vUv;
  // how much of a layer that thins over 1 / k metres lies along the ray, as a share of its length
  float along( float k, float h0, float h1 ) { float d = h1 - h0; return abs( d ) > 0.02 ? ( exp( - k * h0 ) - exp( - k * h1 ) ) / ( k * d ) : exp( - k * h0 ); }
  void main() {
    float z = texture2D( tDepth, vUv ).x; vec4 v = uProjInv * vec4( vec3( vUv, z ) * 2.0 - 1.0, 1.0 ); vec3 e = v.xyz / v.w;
    float L = length( e ), D = z < 1.0 ? min( L, uFar ) : uFar, d = D - ${CLEAR.toFixed(1)};
    if ( d <= 0.0 ) discard;
    vec3 ray = mat3( uCamWorld ) * ( e / L ); float h0 = max( uCam.y - uGround, 0.0 ), h1 = max( uCam.y + ray.y * D - uGround, 0.0 );
    // thicker here, thinner there: three looks along the way, the near ones closer together
    float reach = min( D, 320.0 ); vec3 n;
    n.x = texture2D( tPatches, ( uCam.xz + ray.xz * reach * 0.2 ) * 0.0047 + uDrift ).r; n.y = texture2D( tPatches, ( uCam.xz + ray.xz * reach * 0.5 ) * 0.0047 + uDrift ).r;
    n.z = texture2D( tPatches, ( uCam.xz + ray.xz * reach * 0.9 ) * 0.0047 + uDrift ).r; float patches = dot( n, vec3( 0.3, 0.35, 0.35 ) );
    float a = uAir.x * along( uAir.y, h0, h1 ) * ( 0.75 + 0.5 * patches ) + uAir.z * along( uAir.w, h0, h1 ) * ( 0.25 + 1.5 * patches );
    a = ${THICKEST} * ( 1.0 - exp( - a * d / ${THICKEST} ) );
    if ( z >= 1.0 ) a *= 1.0 - smoothstep( 0.0, 0.24, ray.y );   // the sky: only the foot of it
    float s = max( dot( ray, uSunDir ), 0.0 ); s *= s; s *= s;
    gl_FragColor = vec4( mix( uColor, uSunny, 0.65 * s ), a );
  }`;

/** Soft patches, 64 x 64 and seamless: the same every time, a few kilobytes. */
function patches() {
  const N = 64, sum = new Float32Array(N * N), out = new Uint8Array(N * N); let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, ease = (t) => t * t * (3 - 2 * t);
  for (const [cells, k] of [[4, 1], [8, 0.55], [16, 0.28]]) {
    const g = Array.from({ length: cells * cells }, rnd), at = (x, y) => g[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x / N) * cells, w = (y / N) * cells, i = u | 0, j = w | 0, a = ease(u - i), b = ease(w - j);
      sum[y * N + x] += k * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
    }
  }
  const lo = Math.min(...sum), hi = Math.max(...sum); for (let i = 0; i < sum.length; i++) out[i] = Math.round((255 * (sum[i] - lo)) / (hi - lo));
  const t = new THREE.DataTexture(out, N, N, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Lays the smog over the picture where it stands (blended: no copy of the picture). `depth`: the scene's depth texture. */
export class SmogPass extends Pass {
  constructor(camera, depth) {
    super(); this.camera = camera; this.needsSwap = false;
    this.u = { tDepth: { value: depth }, tPatches: { value: patches() }, uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uColor: { value: new THREE.Color() }, uSunny: { value: new THREE.Color() }, uAir: { value: new THREE.Vector4(0, 1, 0, 1) }, uDrift: { value: new THREE.Vector2() }, uFar: { value: 600 }, uGround: { value: 0 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ name: 'Smog', vertexShader: CopyShader.vertexShader, fragmentShader: SMOG_FRAG, uniforms: this.u, depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
  }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.u, c = this.camera, keep = renderer.autoClear; u.uProjInv.value.copy(c.projectionMatrixInverse); u.uCamWorld.value.copy(c.matrixWorld); u.uCam.value.setFromMatrixPosition(c.matrixWorld);
    renderer.autoClear = false; renderer.setRenderTarget(this.renderToScreen ? null : readBuffer); this.quad.render(renderer); renderer.autoClear = keep;
  }
  dispose() { this.u.tPatches.value.dispose(); this.quad.material.dispose(); this.quad.dispose(); }
}

// ---------------------------------------------------------------- the dust
// Fixed in the world and wrapped at the edges of the box, where the motes have long faded out: nothing is made or moved on the processor. The sun reaches a mote if the nearest
// shadow cascade says so (looked up in the fragment shader: Direct3D has no such look in a vertex shader), and it scatters that light mostly onwards: it
// shows against the light and hardly at all with it behind you. A mote smaller than a pixel is drawn a pixel and a half wide and as much fainter: no twinkling.
const LAMPS = 5, MOTES = 2600; // LAMPS: the real lights at the lamps nearest the player (daynight.js lampLights)
const DUST_VERT = /* glsl */`
uniform vec3 uCam, uSunDir, uSun, uLampC, uDrift; uniform float uTime, uPx; uniform mat4 uS; uniform vec4 uLamp[ ${LAMPS} ];
attribute vec4 seed; // x, y, z in 0..1, w: its size and its own way of wandering
varying vec3 vLamps, vSun, vMap;
const vec3 BOX = vec3( 18.0, 8.0, 18.0 );
void main() {
  vec3 p = seed.xyz * BOX + uDrift + 0.25 * sin( uTime * vec3( 0.31, 0.23, 0.27 ) + seed.w * vec3( 40.0, 70.0, 95.0 ) );
  p = uCam + mod( p - uCam, BOX ) - BOX * 0.5;
  vec3 v = p - uCam; float d = length( v ); vec3 dir = v / max( d, 0.01 );
  float fade = smoothstep( 0.7, 1.8, d ) * smoothstep( 8.6, 5.0, d ) * smoothstep( 3.9, 2.8, abs( v.y ) );
  float size = mix( 0.003, 0.0095, seed.w * seed.w ) * uPx / max( d, 0.3 ), drawn = max( size, 1.5 ); fade *= min( 1.0, size * size / ( drawn * drawn ) );
  vMap = ( uS * vec4( p, 1.0 ) ).xyz; vSun = uSun * fade * ( 0.07 + min( 0.5 / pow( 1.42 - 1.3 * dot( dir, uSunDir ), 1.5 ), 1.0 ) ); vLamps = vec3( 0.0 );
  for ( int i = 0; i < ${LAMPS}; i ++ ) { vec3 o = uLamp[ i ].xyz - p; vLamps += uLampC * uLamp[ i ].w / ( 6.0 + dot( o, o ) ); }
  vLamps *= fade; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); gl_PointSize = drawn * 1.6;
  if ( vSun.r + vLamps.r < 0.002 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`;
const DUST_FRAG = /* glsl */`
uniform highp sampler2DShadow tS; varying vec3 vLamps, vSun, vMap;
void main() {
  bool there = all( greaterThan( vMap, vec3( 0.0 ) ) ) && all( lessThan( vMap, vec3( 1.0 ) ) );
  vec3 light = vLamps + vSun * ( there ? textureLod( tS, vec3( vMap.xy, vMap.z - 0.0004 ), 0.0 ) : 0.0 );
  gl_FragColor = vec4( light * smoothstep( 1.0, 0.25, length( gl_PointCoord - 0.5 ) * 2.0 ), 1.0 );
}`;

function motes() {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, seed = new Float32Array(MOTES * 4); for (let i = 0; i < seed.length; i++) seed[i] = rnd();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4)); // (position: unused, three needs one)
  const vec = () => ({ value: new THREE.Vector3() }), u = { uCam: vec(), uDrift: vec(), uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Color(0, 0, 0) }, uTime: { value: 0 }, uPx: { value: 500 },
    uS: { value: new THREE.Matrix4() }, tS: { value: NO_MAP }, uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, uLampC: LAMPF.color };
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ name: 'Dust', uniforms: u, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  p.frustumCulled = false; p.renderOrder = 4; p.visible = false; p.name = 'dust'; return { points: p, u };
}

// ---------------------------------------------------------------- both, once a frame
export class Smog {
  /** `pass`: the SmogPass in the picture's chain (null: no chain on this card, only the dust). `gfx`: the Graphics it belongs to, whose shadows, light and fog it reads and never writes. */
  constructor(gfx, scene, camera, pass) {
    Object.assign(this, { gfx, scene, camera, pass }); this.dust = motes(); this.eye = camera.position.clone(); this.speed = 0; this.time = 0; this.floor = null;
    scene.add(this.dust.points);
    // (just before they are drawn: the sun's map and its matrix are this frame's then)
    this.dust.points.onBeforeRender = () => { const u = this.dust.u, l = this.sunlight()?.shadow; if (l?.map) { u.tS.value = l.map.texture; u.uS.value.copy(l.matrix); } else { u.tS.value = NO_MAP; u.uSun.value.setRGB(0, 0, 0); } };
  }
  /** Fewer motes with the level's fewer particles (graphics.js). */
  setDensity(k) { this.dust.points.geometry.setDrawRange(0, Math.round(MOTES * clamp(k, 0.3, 1))); }
  sunlight() { const l = this.gfx.fx?.air.light?.(); return l && l.on ? l.csm?.lights[0] : null; }

  /** After the clock and the weather, before the picture. */
  update(dt) {
    const clock = this.gfx.g.clock, cam = this.camera.position, fog = this.scene.fog; if (!clock || !fog) return;
    const h = clock.hour ?? 12, lamps = clock.lamps ?? 0, night = clock.night ?? 0, wind = WIND.value; this.time = (this.time + dt) % 20000;
    // a jump of the camera is not speed; it takes the ground under it at once, and otherwise slowly, up a hill and down
    const moved = this.eye.distanceTo(cam), jump = moved >= 8; this.eye.copy(cam); if (dt > 0 && !jump) this.speed += (moved / dt - this.speed) * Math.min(1, dt * 4);
    const y = Math.max(ground.y(cam.x, cam.z) || 0, -0.6); this.floor = this.floor === null || jump ? y : this.floor + (y - this.floor) * Math.min(1, dt * 0.5);
    this.air(h, lamps, night, fog, wind, dt); this.motes(lamps, wind, dt);
  }
  air(h, lamps, night, fog, wind, dt) {
    if (!this.pass) return;
    const u = this.pass.u, thick = (1 + 0.55 * hill(h, 6.8, 1.7) + 0.25 * hill(h, 19, 2)) * (1 + 0.25 * WET.y) * (1 - 0.3 * night);
    u.uAir.value.set(WIDE * thick, 1 / WIDE_TOP, LOW * thick, 1 / LOW_TOP); u.uFar.value = fog.far; u.uGround.value = this.floor;
    u.uDrift.value.x = (u.uDrift.value.x - wind.z * wind.x * dt * 0.004) % 1; u.uDrift.value.y = (u.uDrift.value.y - wind.w * wind.x * dt * 0.004) % 1;
    // its colour is the distance fog's own light (whatever hour and weather it is), without the colour; by night also what the lamps of the town throw up
    const c = fog.color, l = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * DULL, k = lamps * (0.4 + 0.6 * night) * 0.013;
    u.uColor.value.setRGB(l * COOL[0] + k * 1.15, l * COOL[1] + k, l * COOL[2] + k * 0.9); u.uSunny.value.copy(c).multiplyScalar(0.42);
    if (this.gfx.g.clock.sunVec) u.uSunDir.value.copy(this.gfx.g.clock.sunVec);
  }
  motes(lamps, wind, dt) {
    const d = this.dust, u = d.u, sun = this.sunlight(), cam = this.camera;
    const k = clamp((14 - this.speed) / 8, 0, 1) * clamp(1 - 4 * WET.y - 0.6 * WET.x, 0, 1); // (at speed they would be streaks; rain washes them out of the air)
    d.points.visible = k > 0.01 && (!!sun || lamps > 0.03); if (!d.points.visible) return;
    const w = wind.x * 0.35 * dt; u.uDrift.value.set((u.uDrift.value.x + wind.z * w) % 18, (u.uDrift.value.y - 0.012 * dt) % 8, (u.uDrift.value.z + wind.w * w) % 18);
    u.uCam.value.copy(cam.position); u.uTime.value = this.time; u.uPx.value = this.gfx.r.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    if (sun) { u.uSun.value.copy(sun.color).multiplyScalar(sun.intensity * DUST_SUN * k); u.uSunDir.value.copy(this.gfx.shadows.csm.lightDirection).negate(); } else u.uSun.value.setRGB(0, 0, 0);
    u.uLamp.value.forEach((v, i) => { const l = this.gfx.g.clock.lampLights?.[i]; if (l) v.set(l.position.x, l.position.y, l.position.z, l.intensity * DUST_LAMP * k); });
  }
}
