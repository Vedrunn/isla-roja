// Post-processing with core three.js only: the scene is drawn into a multisampled HDR target, a soft bloom is built
// from it, and one final pass does tone mapping, the 1970s colour grade, vignette and a touch of grain.
import * as THREE from 'three';

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BRIGHT = `
uniform sampler2D tSrc; uniform vec2 texel; uniform float threshold; varying vec2 vUv;
void main() {
  vec3 c = (texture2D(tSrc, vUv + texel * vec2(-1., 1.)).rgb + texture2D(tSrc, vUv + texel * vec2(1., 1.)).rgb
          + texture2D(tSrc, vUv + texel * vec2(-1., -1.)).rgb + texture2D(tSrc, vUv + texel * vec2(1., -1.)).rgb) * 0.25;
  float b = max(max(c.r, c.g), c.b), knee = 0.5;
  float soft = clamp(b - threshold + knee, 0.0, 2.0 * knee); soft = soft * soft / (4.0 * knee + 1e-4);
  c *= max(soft, b - threshold) / max(b, 1e-4);
  gl_FragColor = vec4(c, 1.0);
}`;

const DOWN = `
uniform sampler2D tSrc; uniform vec2 texel; varying vec2 vUv;
void main() {
  vec3 a = texture2D(tSrc, vUv + texel * vec2(-2., 2.)).rgb, b = texture2D(tSrc, vUv + texel * vec2(0., 2.)).rgb, c = texture2D(tSrc, vUv + texel * vec2(2., 2.)).rgb;
  vec3 d = texture2D(tSrc, vUv + texel * vec2(-2., 0.)).rgb, e = texture2D(tSrc, vUv).rgb, f = texture2D(tSrc, vUv + texel * vec2(2., 0.)).rgb;
  vec3 g = texture2D(tSrc, vUv + texel * vec2(-2., -2.)).rgb, h = texture2D(tSrc, vUv + texel * vec2(0., -2.)).rgb, i = texture2D(tSrc, vUv + texel * vec2(2., -2.)).rgb;
  vec3 j = texture2D(tSrc, vUv + texel * vec2(-1., 1.)).rgb, k = texture2D(tSrc, vUv + texel * vec2(1., 1.)).rgb;
  vec3 l = texture2D(tSrc, vUv + texel * vec2(-1., -1.)).rgb, m = texture2D(tSrc, vUv + texel * vec2(1., -1.)).rgb;
  gl_FragColor = vec4(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 1.0);
}`;

const UP = `
uniform sampler2D tSrc; uniform vec2 texel; varying vec2 vUv;
void main() {
  vec3 s = texture2D(tSrc, vUv + texel * vec2(-1., 1.)).rgb + texture2D(tSrc, vUv + texel * vec2(0., 1.)).rgb * 2. + texture2D(tSrc, vUv + texel * vec2(1., 1.)).rgb
         + texture2D(tSrc, vUv + texel * vec2(-1., 0.)).rgb * 2. + texture2D(tSrc, vUv).rgb * 4. + texture2D(tSrc, vUv + texel * vec2(1., 0.)).rgb * 2.
         + texture2D(tSrc, vUv + texel * vec2(-1., -1.)).rgb + texture2D(tSrc, vUv + texel * vec2(0., -1.)).rgb * 2. + texture2D(tSrc, vUv + texel * vec2(1., -1.)).rgb;
  gl_FragColor = vec4(s / 16.0, 1.0);
}`;

// Same ACES curve three.js uses, so switching post-processing on or off keeps the picture's look.
const FINAL = `
uniform sampler2D tScene; uniform sampler2D tBloom; uniform float bloom, exposure, time;
varying vec2 vUv;
vec3 rrt(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c) {
  const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c *= exposure / 0.6; c = inM * c; c = rrt(c); c = outM * c; return clamp(c, 0.0, 1.0);
}
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
void main() {
  vec3 c = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * bloom;
  c = srgb(aces(c));
  // the grade the CSS filter gave before: sepia .16, saturation 1.08, contrast 1.04
  vec3 sepia = vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)), dot(c, vec3(0.272, 0.534, 0.131)));
  c = mix(c, min(sepia, 1.0), 0.16);
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.08);
  c = (c - 0.5) * 1.04 + 0.5;
  // faded-print vignette
  float r = length((vUv - 0.5) * 2.0) / 1.41421356;
  c *= mix(vec3(1.0), vec3(0.157, 0.078, 0.039), 0.45 * clamp((r - 0.55) / 0.45, 0.0, 1.0));
  c += (hash(gl_FragCoord.xy) - 0.5) * (1.5 / 255.0) + (hash(gl_FragCoord.yx + 7.0) - 0.5) * 0.012; // dithering and film grain
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const LEVELS = 4;

export class Post {
  /** Returns null if this graphics card cannot draw into half-float targets. */
  static create(renderer) {
    const gl = renderer.getContext();
    const ok = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    return ok && gl ? new Post(renderer) : null;
  }

  constructor(renderer) {
    this.r = renderer; this.time = 0;
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const pass = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    this.m = {
      bright: pass(BRIGHT, { tSrc: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 1.0 } }),
      down: pass(DOWN, { tSrc: { value: null }, texel: { value: new THREE.Vector2() } }),
      up: pass(UP, { tSrc: { value: null }, texel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true }),
      final: pass(FINAL, { tScene: { value: null }, tBloom: { value: null }, bloom: { value: 0.3 }, exposure: { value: renderer.toneMappingExposure }, time: { value: 0 } }),
    };
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace };
    this.scene_rt = new THREE.WebGLRenderTarget(4, 4, { ...opts, depthBuffer: true, samples: 4 });
    this.levels = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, opts));
  }

  resize() {
    const size = this.r.getDrawingBufferSize(new THREE.Vector2());
    this.scene_rt.setSize(size.x, size.y);
    this.levels.forEach((rt, i) => rt.setSize(Math.max(2, size.x >> (i + 1)), Math.max(2, size.y >> (i + 1))));
  }

  pass(material, source, target, clear = true) {
    const r = this.r;
    material.uniforms.tSrc.value = source.texture;
    material.uniforms.texel.value.set(1 / source.width, 1 / source.height);
    this.quad.material = material;
    r.setRenderTarget(target); if (clear) r.clear();
    r.render(this.scene, this.cam);
  }

  /** Draw `scene` through `camera` to the screen. */
  render(scene, camera, bloom = 0.3, dt = 0.016) {
    const r = this.r, m = this.m, L = this.levels, keep = r.autoClear;
    this.time = (this.time + dt) % 100;
    r.autoClear = true;
    r.setRenderTarget(this.scene_rt); r.clear(); r.render(scene, camera);
    r.autoClear = false;
    if (bloom > 0) {
      this.pass(m.bright, this.scene_rt, L[0]);
      for (let i = 1; i < LEVELS; i++) this.pass(m.down, L[i - 1], L[i]);
      for (let i = LEVELS - 1; i > 0; i--) this.pass(m.up, L[i], L[i - 1], false);
    }
    m.final.uniforms.tScene.value = this.scene_rt.texture; m.final.uniforms.tBloom.value = L[0].texture;
    m.final.uniforms.bloom.value = bloom; m.final.uniforms.time.value = this.time;
    this.quad.material = m.final;
    r.setRenderTarget(null); r.clear();
    r.render(this.scene, this.cam);
    r.autoClear = keep;
  }
}
