// The sky, and the light it throws on everything.
//   By day: a photographed sky (assets/sky/havana-sky.hdr: Poly Haven's CC0 "kloofendal_48d_partly_cloudy_puresky" by Greg Zaal and
//   Jarod Guest, cut to the upper half with its sun taken out), seen through the haze (haze.js: the air in
//   front of it is the air in front of the far end of the street, so the two meet without a line), drifting slowly.
//   At dawn, dusk and night: the clock's own colours (daynight.js STOPS), with the photo's clouds lit from the sun's side, then by the
//   moon and the glow of the city. A sun disc and a moon in HDR, so the bloom catches them; the stars are drawn first and show only
//   through the clear night sky.
// The same sky, without the discs and with the ground's colour below the horizon, goes into a small cube every few minutes of game
// time and is pre-filtered (PMREM): scene.environment, the reflections and the ambient light of every PBR material.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { AIR_GLSL, AIR_UNIFORMS, hazeOver, lightAir } from './haze.js';

const SKY_URL = './assets/sky/havana-sky.hdr';
const ENV_SIZE = 128;       // cube face size of the environment: sharp enough for chrome and wet streets, cheap to redo
const DRIFT = 0.0018;       // how fast the clouds turn round the sky, radians a second
const WHITE = new THREE.Color('#fff3d0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position; // the dome is centred on the camera, so its own position is the direction looked at
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = vec4(p.xy, p.w * 0.999999, p.w); // on the far plane: the sky fills only what nothing else covered
}`;

const FRAG = /* glsl */`
${AIR_GLSL}
uniform sampler2D tSky;
uniform float airVeil, hasSky, rot, envPass, dayK, photoK, glow, mglow, sunI, moonI, starsK, cityK, cloudK;
uniform vec3 hor, top, fogC, ground, sunDir, sunCol, moonDir, glowCol, cloudLit, cloudShade, cityCol;
varying vec3 vDir;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 photo(vec3 d) { // the sky picture: equirectangular, upper half only (v = 0 at the horizon, 1 overhead)
  float a = atan(d.z, d.x) + rot;
  return texture2D(tSky, vec2(a * 0.15915494 + 0.5, asin(clamp(d.y, 0.0, 1.0)) * 0.63661977)).rgb;
}
void main() {
  vec3 d = normalize(vDir);
  float y = d.y, up = max(y, 0.0), cs = dot(d, sunDir), cm = dot(d, moonDir), ds = max(cs, 0.0), dm = max(cm, 0.0);
  // the clock's sky: horizon to overhead, a glow round the sun at dawn and dusk, a faint one round the moon, the city's light on the haze
  vec3 sky = mix(hor, top, pow(up, 0.6));
  sky += glowCol * (pow(ds, 7.0) + 0.6 * pow(ds, 48.0)) * glow;
  sky += vec3(0.27, 0.35, 0.69) * pow(dm, 14.0) * mglow;
  sky += cityCol * pow(1.0 - up, 6.0) * cityK;
  float cloud = 0.0;
  if (hasSky > 0.5) {
    vec3 P = photo(d);
    cloud = smoothstep(0.55, 0.9, P.r / max(P.b, 1e-4)) * smoothstep(-0.01, 0.06, y) * cloudK; // white and grey, not blue: cloud
    vec3 lit = cloudShade + cloudLit * (0.3 + 0.7 * pow(ds, 4.0));                            // lit from the sun's side
    vec3 low = mix(sky, lit * lum(P) * 1.6, cloud);
    sky = mix(low, P * photoK, dayK);                                                           // by day, the photograph itself
  }
  vec3 air = airColor(fogC, d);              // all of it is behind the haze: the lower one looks, the more there is in the way
  sky = mix(air, sky, (1.0 - pow(1.0 - up, 12.0)) * exp(-airVeil / (up + 0.02)));
  if (y < 0.0) sky = mix(air, ground, envPass * smoothstep(0.0, -0.08, y)); // under the horizon: haze on screen, the ground in reflections
  float alpha = max(1.0 - starsK, cloud);   // the stars, drawn first, show through only the clear night sky
  if (envPass < 0.5) {                      // the discs (in reflections the sun's own light makes the highlights)
    float veil = 1.0 - 0.92 * cloud;
    sky += sunCol * sunI * veil * (smoothstep(0.99985, 0.99989, cs) + 0.012 * pow(ds, 1200.0) + 0.002 * pow(ds, 90.0));
    sky += vec3(0.78, 0.85, 1.0) * moonI * veil * (smoothstep(0.99979, 0.99983, cm) + 0.004 * pow(dm, 600.0));
  } else alpha = 1.0;
  gl_FragColor = vec4(sky, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene; this.dirty = true; this.envRT = null; this.t0 = performance.now();
    const col = (c) => ({ value: new THREE.Color(c) }), num = (v) => ({ value: v }), vec = () => ({ value: new THREE.Vector3(0, 1, 0) });
    this.u = {
      ...AIR_UNIFORMS, airVeil: num(0.05),
      tSky: { value: null }, hasSky: num(0), rot: num(0), envPass: num(0), dayK: num(1), photoK: num(1), glow: num(0), mglow: num(0),
      sunI: num(0), moonI: num(0), starsK: num(0), cityK: num(0), cloudK: num(1),
      hor: col('#f2d1a0'), top: col('#5e93b8'), fogC: col('#e6c79a'), ground: col('#4a3d30'), sunDir: vec(), sunCol: col('#fff3d0'), moonDir: vec(),
      glowCol: col('#ff7a3a'), cloudLit: col('#ffffff'), cloudShade: col('#8090a0'), cityCol: col('#ffb478'),
    };
    // premultiplied: sky + whatever was drawn behind it (the stars) * (1 - alpha); transparent so it comes after the opaque world
    this.material = new THREE.ShaderMaterial({ name: 'Sky', uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, fog: false,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), this.material);
    this.mesh.renderOrder = -1; this.mesh.frustumCulled = false; this.mesh.name = 'sky'; scene.add(this.mesh);

    // the environment: the same sky in a scene of its own, into a cube, then pre-filtered for rough and smooth reflections
    this.envScene = new THREE.Scene();
    const m = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.material); m.frustumCulled = false; this.envScene.add(m);
    this.cubeRT = new THREE.WebGLCubeRenderTarget(ENV_SIZE, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.cubeCam = new THREE.CubeCamera(1, 100, this.cubeRT);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.pmrem.compileCubemapShader();

    new RGBELoader().load(SKY_URL, (t) => {
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
      this.u.tSky.value = t; this.u.hasSky.value = 1; this.dirty = true;
    }, undefined, (e) => console.warn('sky: the photograph did not load, the clock colours carry on alone', e));
  }

  /** True once the sky picture is in (before that the sky is the clock's colours only). */
  get loaded() { return this.u.hasSky.value > 0; }

  /** The clock's state: c its current colours and numbers (linear), e the sun's height in degrees, v and mv the sun and moon directions. */
  set(c, e, v, mv) {
    const u = this.u;
    u.hor.value.copy(c.hor); u.top.value.copy(c.top); u.fogC.value.copy(c.fog);
    u.sunDir.value.copy(v); u.moonDir.value.copy(mv);
    u.dayK.value = smooth(6, 24, e);                                    // the photograph by day, the clock's colours round sunrise and sunset
    u.photoK.value = 0.95;
    u.glow.value = clamp(1 - Math.abs(e - 1) / 16, 0, 1) * 0.75;
    u.mglow.value = clamp(1 - (e + 2) / 14, 0, 1) * 0.12;
    u.sunCol.value.copy(c.sun).lerp(WHITE, clamp(e / 25, 0, 1));
    u.sunI.value = 60 * smooth(-1.2, 1.5, e) * (0.35 + 0.65 * smooth(0, 20, e)); // a red, dimmer disc low down
    u.moonI.value = mv.y > -0.04 ? 2.6 * clamp(1 - (e + 2) / 14, 0, 1) : 0;
    u.starsK.value = c.stars;
    u.cityK.value = 0.035 * c.lamps;
    // clouds when the sun is low: lit by its colour on the near side, the sky's own colour in the shade, the city from below at night
    u.cloudLit.value.copy(c.sun).multiplyScalar(0.55 * Math.min(c.sunI, 1.6));
    u.cloudShade.value.copy(c.hor).lerp(c.top, 0.5).multiplyScalar(0.6).add(this.tmp().copy(u.cityCol.value).multiplyScalar(0.008 * c.lamps));
    lightAir(c.fog, c.top, c.air, v, mv, e);
    // the ground under the horizon, for the reflections and the light bounced up off the streets
    const skyLum = 0.2126 * (c.hor.r + c.top.r) / 2 + 0.7152 * (c.hor.g + c.top.g) / 2 + 0.0722 * (c.hor.b + c.top.b) / 2;
    u.ground.value.copy(c.hg).multiplyScalar(0.8 * c.sunI * Math.max(v.y, 0) + 1.5 * skyLum).add(this.tmp().copy(u.cityCol.value).multiplyScalar(0.006 * c.lamps));
  }
  tmp() { return (this._c ??= new THREE.Color()); }

  /** Every frame: keep the dome round the camera and let the clouds drift. */
  follow(camera) {
    this.mesh.position.copy(camera.position); this.u.airVeil.value = hazeOver(camera.position.y);
    this.u.rot.value = ((performance.now() - this.t0) / 1000) * DRIFT;
  }

  /** Redo the environment from the sky as it is now (the clock calls this every few minutes of game time). */
  refresh() {
    const u = this.u; u.envPass.value = 1;
    this.cubeCam.update(this.r, this.envScene);
    u.envPass.value = 0;
    this.envRT = this.pmrem.fromCubemap(this.cubeRT.texture, this.envRT); // the same target every time: no new textures, no recompiles
    this.scene.environment = this.envRT.texture;
    this.dirty = false;
  }
}
