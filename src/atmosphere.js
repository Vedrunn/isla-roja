// The air and the weather.
// - Haze: on top of the distance fog (scene.fog), a haze that is thickest at sea level and thins with height, integrated along each view
//   ray: the far end of a street and the sea go milky while roofs and hills stand clearer, and it is a touch whiter than the fog (salt in
//   the air off the sea). It lives in three.js's own fog chunks, so every material with fog gets it for a few instructions.
// - Weather: tropical showers, mostly in the afternoon. Rain greys the sky and the fog, dims the sun, thickens the haze, falls as streaks
//   round the camera and stirs the wind (foliage.js). The streets get wet as it rains and dry slowly afterwards.
// - Wet ground: wettable(material) makes a street material darker and glossier while wet, with puddles in the low spots that mirror the
//   sky (flat water over the stones) and rings in them while it rains.
// Testing: ?rain=0.8 holds the rain at that strength, ?dry turns the showers off; in the console G.gfx.weather.set(1) starts one now.
import * as THREE from 'three';
import { wearTexture } from './surfaces.js';
import { WIND, tickWind } from './foliage.js';
import { inShop } from './shops.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SEA_LEVEL = -0.6; // islandData.js SEA

// ---------------------------------------------------------------- haze
/** x density per metre at sea level, y how fast it thins with height (per metre), z sea level, w how much whiter than the fog it is. */
export const HAZE = { x: 0.0007, y: 1 / 55, z: SEA_LEVEL, w: 0.3 };
const HAZE_BASE = { density: 0.0007, white: 0.3 };

// (A MeshStandardMaterial's pixels know where they are already, from vViewPosition: the fog's distance and place are worked out from that there,
// not carried from every corner of every triangle: four numbers less for each of the millions the city has.)
const HAZE_GLSL = `
	// height haze (atmosphere.js): exponential in height above the sea, integrated along the ray from the eye, then the distance fog
	float hk = max( hazeP.y, 1e-4 );
	float h0 = max( cameraPosition.y - hazeP.z, 0.0 ), h1 = max( vFogWorld.y - hazeP.z, 0.0 ), hd = h1 - h0;
	float hInt = abs( hd ) > 0.01 ? ( exp( - hk * h0 ) - exp( - hk * h1 ) ) / ( hk * hd ) : exp( - hk * h0 );
	float haze = 1.0 - exp( - hazeP.x * length( vFogWorld - cameraPosition ) * hInt );
	vec3 hazeColor = mix( fogColor, vec3( dot( fogColor, vec3( 0.2126, 0.7152, 0.0722 ) ) ) * vec3( 1.02, 1.04, 1.08 ), hazeP.w );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, hazeColor, haze );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );`;

let installed = false;
/** Puts the haze into three.js's fog chunks and gives every built-in material the uniform. Must run before the first shader is compiled. */
export function installHaze() {
  if (installed) return true;
  const C = THREE.ShaderChunk, edits = [
    ['fog_pars_vertex', 'varying float vFogDepth;', '#ifndef STANDARD\n\tvarying float vFogDepth;\n\tvarying vec3 vFogWorld;\n\t#endif'],
    // the world position from the view-space one (rigid view matrix: rotate back by its transpose)
    ['fog_vertex', 'vFogDepth = - mvPosition.z;', '#ifndef STANDARD\n\tvFogDepth = - mvPosition.z;\n\tvFogWorld = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );\n\t#endif'],
    ['fog_pars_fragment', 'varying float vFogDepth;', '#ifndef STANDARD\n\tvarying float vFogDepth;\n\tvarying vec3 vFogWorld;\n\t#endif\n\tuniform vec4 hazeP;'],
    ['fog_fragment', '#ifdef USE_FOG', '#ifdef USE_FOG\n\t#ifdef STANDARD\n\tfloat vFogDepth = vViewPosition.z;\n\tvec3 vFogWorld = - transpose( mat3( viewMatrix ) ) * ( vViewPosition + viewMatrix[ 3 ].xyz );\n\t#endif'],
    ['fog_fragment', '\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', HAZE_GLSL],
  ];
  if (!edits.every(([k, a]) => C[k].includes(a))) { console.warn('atmosphere: the fog chunks are not the expected ones, no haze'); return false; }
  for (const [k, a, b] of edits) C[k] = C[k].replace(a, b);
  // a plain object (not a THREE.Vector4) is not cloned with the uniforms, so every material shares this one and sees it change
  for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u && u.fogColor) u.hazeP = { value: HAZE }; }
  return (installed = true);
}

// ---------------------------------------------------------------- wet ground
/** x wetness 0..1, y rain 0..1, z time (s), w unused. Shared by every wettable material (a plain object: see installHaze). */
export const WET = { x: 0, y: 0, z: 0, w: 0 };
export const PUDDLE_MAP = { value: null }; // (postfx.js's reflections find the same puddles in it)

/**
 * Makes a ground material respond to the weather. `puddles`: 0..1, how much standing water it collects (cobbles and asphalt 1, pavements less).
 * Must be a MeshStandardMaterial without an onBeforeCompile of its own.
 */
export function wettable(m, puddles = 1) {
  PUDDLE_MAP.value ??= wearTexture();
  m.defines = { ...(m.defines || {}), PUDDLES: puddles.toFixed(2) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = { value: WET }; sh.uniforms.uPuddle = PUDDLE_MAP;
    sh.vertexShader = 'varying vec3 vWetW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWetW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = 'uniform vec4 uWet;\nuniform sampler2D uPuddle;\nvarying vec3 vWetW;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float wPud = 0.0;
        if ( uWet.x > 0.001 ) {
          // standing water in the low spots (the wear noise, a few metres across), spreading as the street gets wetter
          float low = 1.0 - texture2D( uPuddle, vWetW.xz * 0.043 ).b;
          wPud = smoothstep( 0.8 - 0.32 * uWet.x, 0.85 - 0.32 * uWet.x, low ) * smoothstep( 0.2, 0.7, uWet.x ) * PUDDLES;
          diffuseColor.rgb *= 1.0 - 0.42 * uWet.x;                     // soaked stone and tar go darker
          diffuseColor.rgb *= 1.0 - 0.5 * wPud;                        // under water darker still: the sky's reflection does the rest
          roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.4, uWet.x );
          roughnessFactor = mix( roughnessFactor, 0.02, wPud );
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if ( wPud > 0.0 ) {
          normal = normalize( mix( normal, nonPerturbedNormal, wPud ) ); // the water lies flat over the stones
          if ( uWet.y > 0.02 ) {
            // rain on the puddles: in a grid of ~45 cm cells, a drop lands at its own moment and a ring runs out from it
            vec2 rp = vWetW.xz * 2.2, cell = floor( rp ), f = fract( rp ) - 0.5;
            float h = fract( sin( dot( cell, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
            float t = fract( uWet.z * 1.1 + h ), r = length( f + ( vec2( h, fract( h * 7.3 ) ) - 0.5 ) * 0.3 );
            float ring = sin( ( r - t * 0.45 ) * 60.0 ) * exp( - abs( r - t * 0.45 ) * 30.0 ) * ( 1.0 - t ) * step( h, uWet.y );
            normal = normalize( normal + mat3( viewMatrix ) * vec3( f.x, 0.0, f.y ) * ring * 0.9 * wPud );
          }
        }`);
  };
  m.customProgramCacheKey = () => 'wet-v1';
  return m;
}

// ---------------------------------------------------------------- rain streaks
const RAIN_VERT = `
uniform vec3 uCam; uniform float uTime, uRain; uniform vec2 uSlant;
attribute vec4 seed; // x, y, z in 0..1, w: drops with w above the rain's strength are not drawn
attribute float tip; // 0 the head of the streak, 1 its tail
varying float vFade;
const vec3 BOX = vec3( 50.0, 24.0, 50.0 );
void main() {
  vec3 p;
  p.xz = uCam.xz + mod( seed.xz * BOX.xz - uCam.xz, BOX.xz ) - BOX.xz * 0.5; // fixed in the world, wrapped round the camera
  p.y = uCam.y - 9.0 + mod( seed.y * BOX.y - uTime * 13.0, BOX.y );
  p += vec3( uSlant.x, 1.0, uSlant.y ) * tip * 0.55;                         // a streak: where the drop was a moment ago
  float d = length( p.xz - uCam.xz );
  vFade = smoothstep( BOX.x * 0.5, BOX.x * 0.25, d ) * step( seed.w, uRain );
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
  if ( vFade <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`;
const RAIN_FRAG = `
uniform vec3 uColor; uniform float uRain;
varying float vFade;
void main() { gl_FragColor = vec4( uColor, 0.32 * vFade * ( 0.4 + 0.6 * uRain ) ); }`;

function rainStreaks(count = 7000) {
  const seed = new Float32Array(count * 8), tip = new Float32Array(count * 2), pos = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const s = [Math.random(), Math.random(), Math.random(), Math.random()];
    seed.set(s, i * 8); seed.set(s, i * 8 + 4); tip[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); // unused by the shader; three needs one
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4)); g.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
  const u = { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uRain: { value: 0 }, uSlant: { value: new THREE.Vector2(0.15, -0.1) }, uColor: { value: new THREE.Color('#aab4c0') } };
  const lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false, fog: false }));
  lines.frustumCulled = false; lines.renderOrder = 4; lines.visible = false; lines.name = 'rain';
  return { lines, u };
}

// ---------------------------------------------------------------- the weather
const GREY = new THREE.Color('#8d949c'), DARK_GREY = new THREE.Color('#5a616b');

export class Weather {
  constructor(G, scene, camera, sun) {
    Object.assign(this, { g: G, scene, camera, sun });
    const q = new URLSearchParams(location.search);
    this.forced = q.has('rain') ? clamp(Number(q.get('rain')) || 0, 0, 1) : null;
    this.showers = !q.has('dry');
    this.rain = this.forced ?? 0; this.target = this.rain; this.wet = this.rain; this.left = 0; this.hourSeen = -1; this.lastHour = null; this.time = 0;
    this.envRain = this.rain; this.hooked = null;
    this.streaks = rainStreaks(); scene.add(this.streaks.lines);
  }

  /** Start (or stop, 0) a shower of this strength now, for `hours` of game time. */
  set(strength, hours = 1) { this.target = clamp(strength, 0, 1); this.left = hours; this.forced = null; }

  /** Whether a shower starts this game hour: rare in the morning and at night, likelier in the afternoon heat. */
  decide(hour) {
    if (this.forced !== null || !this.showers || this.target > 0) return;
    const chance = hour >= 13 && hour < 19 ? 0.16 : 0.035;
    if (Math.random() < chance) { this.target = 0.35 + Math.random() * 0.65; this.left = 0.4 + Math.random() * 1.1; }
  }

  /** Rain greys the sky and the fog and dims the sun: done inside the clock's sky update, before it redraws the environment. */
  hook(clock) {
    const sky = clock.sky, set = sky.set.bind(sky);
    sky.set = (c, e, v, mv) => {
      set(c, e, v, mv);
      const r = this.rain; if (r <= 0.001) return;
      const u = sky.u, fog = this.scene.fog.color;
      const grey = (col, k, to = GREY) => { const l = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b; col.lerp(this.tmp.copy(to).multiplyScalar(l / 0.29), k); };
      grey(u.hor.value, 0.75 * r); grey(u.top.value, 0.8 * r, DARK_GREY); grey(u.fogC.value, 0.7 * r); grey(fog, 0.7 * r);
      // an overcast sky is a good deal darker than a clear one, and it is the sky that lights the streets (the environment map)
      const dim = 1 - 0.4 * r;
      u.hor.value.multiplyScalar(dim); u.top.value.multiplyScalar(dim); u.fogC.value.multiplyScalar(dim); fog.multiplyScalar(dim);
      // the sunny photograph gives way to the clock's grey ceiling, and its clouds lose the sun on their near side
      // (its bright cumulus are HDR: even a tenth of the photograph reads as white clouds in a blue sky)
      u.dayK.value *= (1 - r) * (1 - r); u.sunI.value *= 1 - r; u.glow.value *= 1 - r;
      u.cloudLit.value.multiplyScalar(1 - 0.85 * r); grey(u.cloudShade.value, r, DARK_GREY); u.cloudShade.value.multiplyScalar(1 - 0.35 * r);
      const hide = clamp(1 - 1.6 * r, 0, 1); // the clouds close over the moon and the stars (gone in a proper shower)
      u.moonI.value *= hide; u.mglow.value *= hide; u.starsK.value *= hide;
      this.sun.intensity *= 1 - (0.72 + 0.23 * (clock.night ?? 0)) * r; // overcast: little direct sun, and no moonlight to speak of
    };
    this.tmp = new THREE.Color();
    this.hooked = clock;
  }

  /** Once a frame, before the shadows and the picture. */
  update(dt) {
    const clock = this.g.clock;
    if (clock?.sky && this.hooked !== clock) this.hook(clock);
    if (clock) {
      const dh = this.lastHour === null ? 0 : (clock.hour - this.lastHour + 24) % 24; this.lastHour = clock.hour;
      if (dh < 1 && this.left > 0) { this.left -= dh; if (this.left <= 0) this.target = 0; } // (a jump of the clock is not time passing)
      const h = Math.floor(clock.hour); if (h !== this.hourSeen) { this.hourSeen = h; this.decide(clock.hour); }
    }
    if (this.forced !== null) this.target = this.forced;
    // the rain comes and goes over ~20 s; the street soaks in ~40 s of rain and dries in a few minutes (faster in the sun)
    this.rain += (this.target - this.rain) * Math.min(1, dt / 20);
    if (this.rain < 0.002 && this.target === 0) this.rain = 0;
    this.wet = this.rain > 0.05 ? Math.min(1, this.wet + (dt * this.rain) / 40) : Math.max(0, this.wet - dt / (clock?.night > 0.5 ? 400 : 200));
    this.time += dt;
    WET.x = this.wet; WET.y = this.rain; WET.z = this.time;
    HAZE.x = HAZE_BASE.density * (1 + 2.5 * this.rain); HAZE.w = HAZE_BASE.white + 0.3 * this.rain;
    WIND.value.x = 0.35 + 0.9 * this.rain; tickWind(dt);
    // the environment (reflections, sky light) is redone when the sky has changed enough
    if (clock?.sky && Math.abs(this.rain - this.envRain) > 0.06) { this.envRain = this.rain; clock.sky.dirty = true; }
    const s = this.streaks, cam = this.camera;
    s.lines.visible = this.rain > 0.01 && !inShop(cam.position.x, cam.position.z);   // (the drops fall round the camera: none under a shop's roof)
    if (s.lines.visible) {
      s.u.uCam.value.copy(cam.position); s.u.uTime.value = this.time; s.u.uRain.value = this.rain;
      const light = clamp(1 - (clock?.night ?? 0) * 0.75, 0.25, 1); s.u.uColor.value.set('#aab4c0').multiplyScalar(light);
    }
  }
}
