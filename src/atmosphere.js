// The weather.
// - Air: how thick the haze is (haze.js) through the day: a low mist in the damp of the early morning that lifts as the sun climbs, clear at
//   noon, a little thicker again at dusk and at night; thick in a shower, and steaming off the wet streets for a while after it.
// - Weather: tropical showers, mostly in the afternoon. Rain greys the sky and the fog, dims the sun, thickens the haze, falls as streaks
//   round the camera and stirs the wind (foliage.js). The streets get wet as it rains and dry slowly afterwards.
// - Wet ground: wettable(material) makes a street material darker and glossier while wet, with puddles in the low spots that mirror the
//   sky (flat water over the stones) and rings in them while it rains.
// - Dust: the few motes that hang in any air, seen only where light falls on them: in a sunbeam, in the glow of a street lamp.
// Testing: ?rain=0.8 holds the rain at that strength, ?dry turns the showers off; in the console G.gfx.weather.set(1) starts one now.
import * as THREE from 'three';
import { wearTexture } from './surfaces.js';
import { WIND, tickWind } from './foliage.js';
import { inShop } from './shops.js';
import { lightAir, thicken } from './haze.js';
import { NO_MAP } from './shadows.js';
import { LAMPF } from './lampfield.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- wet ground
/** x wetness 0..1, y rain 0..1, z time (s), w unused. Shared by every wettable material (a plain object: see haze.js). */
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

// ---------------------------------------------------------------- dust in the air
// A box of motes round the camera, fixed in the world and wrapped at its edges like the rain, where they have long faded out: nothing is made or moved on the
// processor. Each works out how near the street lamps are and whether the sun reaches it (the nearest cascade, in the fragment shader: Direct3D has no such look in a
// vertex shader), and scatters that light mostly onwards: they show against the light and hardly at all with it behind you. A mote smaller than a pixel is drawn a pixel and a half
// wide and as much fainter, so that it does not twinkle.
const DUST_LAMPS = 5; // the real lights at the lamps nearest the player (daynight.js lampLights)
const DUST_VERT = `
uniform vec3 uCam, uSunDir, uSun, uLampC; uniform float uTime, uPx; uniform mat4 uS; uniform vec4 uLamp[ ${DUST_LAMPS} ];
attribute vec4 seed; // x, y, z in 0..1, w: its size and its own way of wandering
varying vec3 vLamps, vSun, vMap;
const vec3 BOX = vec3( 15.0, 7.0, 15.0 );
void main() {
  vec3 p = seed.xyz * BOX + vec3( 0.11, -0.012, 0.07 ) * uTime + 0.22 * sin( uTime * vec3( 0.31, 0.23, 0.27 ) + seed.w * vec3( 40.0, 70.0, 95.0 ) );
  p = uCam + mod( p - uCam, BOX ) - BOX * 0.5;
  vec3 v = p - uCam; float d = length( v ); vec3 dir = v / max( d, 0.01 );
  float fade = smoothstep( 0.6, 1.6, d ) * smoothstep( 7.0, 4.0, d ) * smoothstep( 3.4, 2.4, abs( v.y ) );
  float size = mix( 0.0025, 0.006, seed.w * seed.w ) * uPx / max( d, 0.3 ), drawn = max( size, 1.5 );
  fade *= min( 1.0, size * size / ( drawn * drawn ) );
  vMap = ( uS * vec4( p, 1.0 ) ).xyz; vSun = uSun * fade * ( 0.05 + min( 0.5 / pow( 1.42 - 1.3 * dot( dir, uSunDir ), 1.5 ), 2.2 ) ); vLamps = vec3( 0.0 );
  for ( int i = 0; i < ${DUST_LAMPS}; i ++ ) { vec3 o = uLamp[ i ].xyz - p; vLamps += uLampC * uLamp[ i ].w / ( 6.0 + dot( o, o ) ); }
  vLamps *= fade;
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); gl_PointSize = drawn * 1.6;
  if ( vSun.r + vLamps.r < 0.002 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`;
const DUST_FRAG = `
uniform highp sampler2DShadow tS; varying vec3 vLamps, vSun, vMap;
void main() {
  bool there = all( greaterThan( vMap, vec3( 0.0 ) ) ) && all( lessThan( vMap, vec3( 1.0 ) ) );
  vec3 light = vLamps + vSun * ( there ? textureLod( tS, vec3( vMap.xy, vMap.z - 0.0004 ), 0.0 ) : 0.0 );
  gl_FragColor = vec4( light * smoothstep( 1.0, 0.25, length( gl_PointCoord - 0.5 ) * 2.0 ), 1.0 );
}`;

function dustMotes(count = 700) {
  const seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4)); // (position: unused, three needs one)
  const u = { uCam: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Color(0, 0, 0) }, uTime: { value: 0 }, uPx: { value: 500 }, uS: { value: new THREE.Matrix4() }, tS: { value: NO_MAP },
    uLamp: { value: Array.from({ length: DUST_LAMPS }, () => new THREE.Vector4()) }, uLampC: LAMPF.color };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({ name: 'Dust', uniforms: u, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  points.frustumCulled = false; points.renderOrder = 4; points.visible = false; points.name = 'dust';
  return { points, u };
}

// ---------------------------------------------------------------- the weather
const HAZE_DAY = 0.0014;                      // haze per metre at sea level on a dry noon
const DUST_SUN = 0.09, DUST_LAMP = 0.05;      // how brightly a mote shows in the sun and by a lamp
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
    this.dust = dustMotes(); this.dustOn = true; this.eye = camera.position.clone(); this.speed = 0; scene.add(this.dust.points);
    // (just before they are drawn: the sun's map and its matrix are this frame's then)
    this.dust.points.onBeforeRender = () => { const u = this.dust.u, l = this.sunlight()?.shadow; if (l?.map) { u.tS.value = l.map.texture; u.uS.value.copy(l.matrix); } else { u.tS.value = NO_MAP; u.uSun.value.setRGB(0, 0, 0); } };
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
      lightAir(fog, u.top.value, c.air, v, mv, e, (1 - r) * (1 - r)); // (and no bright side to the air)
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
    this.air(clock);
    WIND.value.x = 0.35 + 0.9 * this.rain; tickWind(dt);
    // the environment (reflections, sky light) is redone when the sky has changed enough
    if (clock?.sky && Math.abs(this.rain - this.envRain) > 0.06) { this.envRain = this.rain; clock.sky.dirty = true; }
    const s = this.streaks, cam = this.camera;
    s.lines.visible = this.rain > 0.01 && !inShop(cam.position.x, cam.position.z);   // (the drops fall round the camera: none under a shop's roof)
    if (s.lines.visible) {
      s.u.uCam.value.copy(cam.position); s.u.uTime.value = this.time; s.u.uRain.value = this.rain;
      const light = clamp(1 - (clock?.night ?? 0) * 0.75, 0.25, 1); s.u.uColor.value.set('#aab4c0').multiplyScalar(light);
    }
    this.motes(dt, clock);
  }

  /** How thick the haze is now. */
  air(clock) {
    const h = clock?.hour ?? 12, dawn = Math.exp(-(((h - 6.8) / 1.6) ** 2)), dusk = Math.exp(-(((h - 20) / 1.8) ** 2)), night = clock?.night ?? 0;
    const steam = this.wet * (1 - this.rain); // (off the wet streets once the rain has gone)
    thicken(HAZE_DAY * (1 + 1.4 * dawn + 0.35 * dusk + 0.4 * night) * (1 + 2.2 * this.rain + 0.7 * steam), 60 - 26 * dawn - 14 * steam, (this.time * 0.02) % (Math.PI * 10));
  }

  /** The nearest cascade's light, if the sun's shadows are being drawn (what the dust is lit by). */
  sunlight() { const l = this.g.gfx?.fx?.air.light?.(); return l && l.on ? l.csm?.lights[0] : null; }
  motes(dt, clock) {
    const d = this.dust, u = d.u, cam = this.camera, sun = this.sunlight(), lamps = clock?.lamps ?? 0;
    // (from a moving car they would be streaks: they fade as the eye speeds up; a jump of the camera is not speed)
    const moved = this.eye.distanceTo(cam.position); if (dt > 0 && moved < 8) this.speed += (moved / dt - this.speed) * Math.min(1, dt * 4);
    this.eye.copy(cam.position);
    const k = this.dustOn ? clamp((14 - this.speed) / 8, 0, 1) * clamp(1 - 4 * this.rain - 0.6 * this.wet, 0, 1) : 0; // (rain washes them out of the air)
    d.points.visible = k > 0.01 && (!!sun || lamps > 0.03);
    if (!d.points.visible) return;
    u.uCam.value.copy(cam.position); u.uTime.value = this.time; u.uPx.value = this.g.renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    if (sun) { u.uSun.value.copy(sun.color).multiplyScalar(sun.intensity * DUST_SUN * k); u.uSunDir.value.copy(this.g.gfx.shadows.csm.lightDirection).negate(); } else u.uSun.value.setRGB(0, 0, 0);
    u.uLamp.value.forEach((v, i) => { const l = clock?.lampLights?.[i]; if (l) v.set(l.position.x, l.position.y, l.position.z, l.intensity * DUST_LAMP * k); });
  }
}
