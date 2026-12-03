// Post-processing on three.js's EffectComposer (the addons in vendor/three/addons are the stock r170 files).
//
//   scene ─► half-float HDR target (+ depth texture, MSAA on Ultra)
//         ─► GTAO ambient occlusion (half resolution on Medium)          linear HDR
//         ─► bloom (only what is brighter than white: lamps, neon, glints)
//         ─► depth of field (cinematic cameras only)
//         ─► ACES Filmic tone mapping with the exposure, then sRGB,
//            then the "Havana 1970" colour grade, a 32³ LUT built here     (GradePass: OutputPass + LUTPass in one)
//         ─► SMAA anti-aliasing
//         ─► vignette, film grain and dithering ─► screen
//
// Every pass reads the settings it needs from `apply(preset)`, so graphics.js decides what runs at each quality level.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

// ---------------------------------------------------------------- the scene, drawn once into an HDR target that keeps its depth
class ScenePass extends Pass {
  constructor(scene, camera) {
    super();
    Object.assign(this, { scene, camera });
    this.needsSwap = false;
    this.depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: this.depth, samples: 0 });
    this.target.texture.name = 'Scene.hdr';
    // The copy also cleans the picture: some pixels (a very smooth surface in full sun, measured on the live map) come out of the scene as
    // infinity or NaN, past the half float's largest number (65504), and the bloom blurred them into huge black blocks that flickered with
    // every movement of the camera. Anything above 64 (far brighter than any lamp, and the bloom caps at 8) is brought down to it; NaN becomes mid-bright.
    const clean = CopyShader.fragmentShader.replace('gl_FragColor = opacity * texel;',
      'if ( any( isnan( texel.rgb ) ) ) texel.rgb = vec3( 1.0 );\n\t\t\ttexel.rgb = clamp( texel.rgb, vec3( 0.0 ), vec3( 64.0 ) );\n\t\t\tgl_FragColor = opacity * texel;');
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({ ...CopyShader, fragmentShader: clean, uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms), depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
  }
  /** MSAA samples (0 = off). Changing them rebuilds the target. */
  setSamples(n) { if (this.target.samples !== n) { this.target.samples = n; this.target.dispose(); } }
  setSize(w, h) { this.target.setSize(w, h); }
  render(renderer, writeBuffer, readBuffer) {
    const keep = renderer.autoClear; renderer.autoClear = true;
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(this.scene, this.camera);
    renderer.autoClear = keep;
    if (this.handOff) return; // the AO pass reads the target itself, cleaning it as it darkens it (one full-screen pass instead of three)
    this.copy.material.uniforms.tDiffuse.value = this.target.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer); this.copy.render(renderer);
  }
  dispose() { this.target.dispose(); this.depth.dispose(); this.copy.dispose(); }
}

// ---------------------------------------------------------------- ambient occlusion from the scene's own depth (no second scene render)
// The stock pass rebuilt each pixel's normal from nine depth reads every time it needed one: once for the AO, then 13 more times in
// the denoise (once per neighbour it weighs), 126 depth reads a pixel. Here the same normals (the same code, the same depth texels) are
// worked out once into a texture both read. And instead of copying the picture and then darkening the copy, one pass reads the scene
// target, cleans it (see ScenePass) and multiplies the AO in.
const NormalShader = {
  uniforms: { tDepth: { value: null }, cameraProjectionMatrixInverse: { value: new THREE.Matrix4() } },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform highp sampler2D tDepth; uniform mat4 cameraProjectionMatrixInverse; varying vec2 vUv;
    vec3 getViewPosition(const in vec2 screenPosition, const in float depth) {
      vec4 clipSpacePosition = vec4(vec3(screenPosition, depth) * 2.0 - 1.0, 1.0);
      vec4 viewSpacePosition = cameraProjectionMatrixInverse * clipSpacePosition;
      return viewSpacePosition.xyz / viewSpacePosition.w;
    }
    float fetchDepth(const ivec2 uv) { return texelFetch(tDepth, uv.xy, 0).x; }
    // GTAOShader's computeNormalFromDepth (three r170), unchanged
    vec3 computeNormalFromDepth(const vec2 uv) {
      vec2 size = vec2(textureSize(tDepth, 0));
      ivec2 p = ivec2(uv * size);
      float c0 = fetchDepth(p);
      float l2 = fetchDepth(p - ivec2(2, 0));
      float l1 = fetchDepth(p - ivec2(1, 0));
      float r1 = fetchDepth(p + ivec2(1, 0));
      float r2 = fetchDepth(p + ivec2(2, 0));
      float b2 = fetchDepth(p - ivec2(0, 2));
      float b1 = fetchDepth(p - ivec2(0, 1));
      float t1 = fetchDepth(p + ivec2(0, 1));
      float t2 = fetchDepth(p + ivec2(0, 2));
      float dl = abs((2.0 * l1 - l2) - c0);
      float dr = abs((2.0 * r1 - r2) - c0);
      float db = abs((2.0 * b1 - b2) - c0);
      float dt = abs((2.0 * t1 - t2) - c0);
      vec3 ce = getViewPosition(uv, c0).xyz;
      vec3 dpdx = (dl < dr) ? ce - getViewPosition((uv - vec2(1.0 / size.x, 0.0)), l1).xyz : -ce + getViewPosition((uv + vec2(1.0 / size.x, 0.0)), r1).xyz;
      vec3 dpdy = (db < dt) ? ce - getViewPosition((uv - vec2(0.0, 1.0 / size.y)), b1).xyz : -ce + getViewPosition((uv + vec2(0.0, 1.0 / size.y)), t1).xyz;
      return normalize(cross(dpdx, dpdy));
    }
    void main() { gl_FragColor = vec4(computeNormalFromDepth(vUv), 1.0); }`,
};
const ComposeShader = {
  uniforms: { tScene: { value: null }, tAO: { value: null }, intensity: { value: 1 } },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tScene, tAO; uniform float intensity; varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tScene, vUv);
      if (any(isnan(texel.rgb))) texel.rgb = vec3(1.0);         // ScenePass's clean
      texel.rgb = clamp(texel.rgb, vec3(0.0), vec3(64.0));
      vec4 ao = texture2D(tAO, vUv);                             // GTAOBlendShader, as its multiply blend did it
      gl_FragColor = texel * vec4(mix(vec3(1.0), ao.rgb, intensity), ao.a);
    }`,
};

class AOPass extends GTAOPass {
  constructor(scene, camera, depth, sceneTarget) {
    super(scene, camera, 2, 2);
    this.scale = 0.5; this.sceneTarget = sceneTarget;
    this.normals = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.normals.texture.name = 'AO.normals';
    this.normalQuad = new FullScreenQuad(new THREE.ShaderMaterial({ ...NormalShader, uniforms: THREE.UniformsUtils.clone(NormalShader.uniforms), depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    this.normalQuad.material.uniforms.tDepth.value = depth;
    this.setGBuffer(depth, this.normals.texture); // after the constructor: r170 crashes if the depth texture is handed to it directly (it reads a target it has not made)
    for (const m of [this.gtaoMaterial, this.pdMaterial]) { m.defines.NORMAL_VECTOR_TYPE = 2; m.needsUpdate = true; } // read as stored (not packed in 0-1)
    this.output = GTAOPass.OUTPUT.Off; // the compose below is the output
    this.compose = new FullScreenQuad(new THREE.ShaderMaterial({ ...ComposeShader, uniforms: THREE.UniformsUtils.clone(ComposeShader.uniforms), depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
  }
  setSize(w, h) {
    this.full = [w, h];
    this.normals.setSize(w, h); // the depth texture's size: one normal per depth texel, as the shaders computed them
    super.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale)));
  }
  setScale(k) { if (k !== this.scale) { this.scale = k; if (this.full) this.setSize(...this.full); } }
  render(renderer, writeBuffer, readBuffer) {
    this.normalQuad.material.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse);
    renderer.setRenderTarget(this.normals); this.normalQuad.render(renderer);
    super.render(renderer, writeBuffer, readBuffer); // AO, then its denoise
    const u = this.compose.material.uniforms;
    u.tScene.value = this.sceneTarget.texture; u.tAO.value = this.pdRenderTarget.texture; u.intensity.value = this.blendIntensity;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.compose.render(renderer);
  }
  dispose() { super.dispose(); this.normals.dispose(); this.normalQuad.dispose(); this.compose.dispose(); }
}

// ---------------------------------------------------------------- bloom at a chosen resolution (half of the screen on High, a quarter on Medium)
class BloomPass extends UnrealBloomPass {
  // threshold 1.3 in linear HDR (before exposure): a sunlit white wall is about 1, a lit lamp or a neon tube 3 and more
  constructor() {
    super(new THREE.Vector2(256, 256), 0.4, 0.55, 1.3); this.scale = 1; this.highPassUniforms.smoothWidth.value = 0.5;
    // no fireflies: a single pixel of the sun's mirror image on smooth water is thousands of times brighter than white, and the blur's
    // small mip levels turned it into a glowing square; capped (at 8: above any lamp or neon tube), it blooms like any other glint
    const hp = this.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );',
      'vec4 texel = texture2D( tDiffuse, vUv );\n\t\t\ttexel.rgb *= min( 1.0, 8.0 / max( max( texel.r, max( texel.g, texel.b ) ), 1e-4 ) );');
  }
  setSize(w, h) { this.full = [w, h]; super.setSize(Math.max(4, Math.round(w * this.scale)), Math.max(4, Math.round(h * this.scale))); }
  setScale(k) { if (k !== this.scale) { this.scale = k; if (this.full) this.setSize(...this.full); } }
}

// ---------------------------------------------------------------- depth of field from the scene's depth texture (no depth re-render)
class DofPass extends BokehPass {
  constructor(scene, camera, depth) {
    super(scene, camera, { focus: 60, aperture: 0.00005, maxblur: 0.005 });
    this.materialBokeh.defines.DEPTH_PACKING = 0; this.materialBokeh.needsUpdate = true;
    this.uniforms.tDepth.value = depth;
    this.renderTargetDepth.dispose();
  }
  setSize(w, h) { this.materialBokeh.uniforms.aspect.value = w / h; }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tColor.value = readBuffer.texture;
    this.uniforms.nearClip.value = this.camera.near; this.uniforms.farClip.value = this.camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.fsQuad.render(renderer);
  }
}

// ---------------------------------------------------------------- the last pass: vignette, grain, dithering
const FilmShader = {
  name: 'FilmShader',
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vignette: { value: 0.32 }, grain: { value: 0.022 }, aspect: { value: 1.78 } },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float time, vignette, grain, aspect; varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031 + time); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // a faded print darkens towards the corners, a little warmer than black
      vec2 d = (vUv - 0.5) * vec2(aspect, 1.0) / sqrt(aspect * aspect + 1.0) * 2.0;
      float v = smoothstep(0.42, 1.08, length(d));
      c *= mix(vec3(1.0), vec3(0.30, 0.20, 0.13), v * vignette);
      // grain: triangular noise, strongest in the mid tones like film
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float n = hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 17.0) - 1.0;
      c += n * grain * (0.3 + 0.7 * (1.0 - abs(l * 2.0 - 1.0)));
      c += (hash(gl_FragCoord.xy * 1.371 + 5.0) - 0.5) / 255.0; // dither: no banding in the sky or the fog
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

// ---------------------------------------------------------------- the colour grade
/** The warm "Havana 1970" look as a function of an sRGB colour: a gentle S-curve, amber highlights, faintly teal shadows,
 *  greens pushed towards olive, a touch more saturation and the lifted blacks of a faded print. */
function havana(r, g, b) {
  const S = (x) => x + (x * x * (3 - 2 * x) - x) * 0.3;          // S-curve, 30% of a smoothstep
  r = S(r); g = S(g); b = S(b);
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b, sh = (1 - L) * (1 - L), hi = L * L;
  r = r * (1 + 0.05 * hi) + 0.006 * sh - 0.004 * sh;             // highlights: amber
  g = g * (1 + 0.012 * hi) + 0.006 * sh;
  b = b * (1 - 0.11 * hi) + 0.018 * sh;                            // shadows: a little teal
  r *= 1.025; b *= 0.965;                                          // the whole picture a shade warmer
  if (g > r && g > b) { const k = (g - Math.max(r, b)) * 0.28; r += k; g -= k * 0.25; } // greens towards olive
  const M = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  r = M + (r - M) * 1.07; g = M + (g - M) * 1.07; b = M + (b - M) * 1.07;            // saturation
  const lo = 0.028, top = 0.975;                                    // the faded print: blacks never quite black
  return [lo + Math.min(1, Math.max(0, r)) * (top - lo), lo + Math.min(1, Math.max(0, g)) * (top - lo), lo + Math.min(1, Math.max(0, b)) * (top - lo)];
}
export function makeLUT(fn = havana, N = 32) {
  const data = new Uint8Array(N * N * N * 4);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [r, g, b] = fn(x / (N - 1), y / (N - 1), z / (N - 1)), i = ((z * N + y) * N + x) * 4;
    data[i] = Math.round(r * 255); data[i + 1] = Math.round(g * 255); data[i + 2] = Math.round(b * 255); data[i + 3] = 255;
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

/** three.js's OutputPass (tone mapping with the exposure, then sRGB) with LUTPass's lookup added at its end: the same maths as the two
 *  passes one after the other, without writing the picture out and reading it back in between. */
class GradePass extends OutputPass {
  constructor(lut, intensity = 1) {
    super();
    const m = this.material;
    m.uniforms.lut = { value: lut }; m.uniforms.lutSize = { value: lut.image.width }; m.uniforms.lutIntensity = { value: intensity };
    // OutputShader is GLSL ES 1.0, which has no 3D textures: the same shader in GLSL ES 3.0
    m.glslVersion = THREE.GLSL3;
    m.vertexShader = m.vertexShader.replace(/\battribute\b/g, 'in').replace(/\bvarying\b/g, 'out');
    m.fragmentShader = m.fragmentShader
      .replace(/\bvarying\b/g, 'in').replace(/\btexture2D\b/g, 'texture')
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\n\t\tprecision highp sampler3D;\n\t\tuniform sampler3D lut;\n\t\tuniform float lutSize, lutIntensity;\n\t\tout highp vec4 pc_fragColor;\n\t\t#define gl_FragColor pc_fragColor')
      .replace(/(#ifdef SRGB_TRANSFER[\s\S]*?#endif)/, `$1
			// rounded to half floats, as when OutputPass wrote it into the half-float target LUTPass read (the result is the same to the bit)
			gl_FragColor.rgb = vec3( unpackHalf2x16( packHalf2x16( gl_FragColor.rg ) ), unpackHalf2x16( packHalf2x16( vec2( gl_FragColor.b, 0.0 ) ) ).x );
			// LUTPass (three r170): pulled in by half a texel so the lookup starts at the centre of the edge texels
			vec3 uvw = vec3( 0.5 / lutSize ) + gl_FragColor.rgb * ( 1.0 - 1.0 / lutSize );
			gl_FragColor = mix( gl_FragColor, vec4( texture( lut, uvw ).rgb, gl_FragColor.a ), lutIntensity );`);
    if (!m.fragmentShader.includes('texture( lut')) throw new Error('postfx: OutputShader has changed, the grade cannot be added');
  }
}

export class PostFX {
  /** Returns null if this graphics card cannot draw into half-float targets (the game then draws straight to the screen). */
  static create(renderer, scene, camera) {
    const ok = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    return ok ? new PostFX(renderer, scene, camera) : null;
  }

  constructor(renderer, scene, camera) {
    Object.assign(this, { r: renderer, scene, camera });
    this.composer = new EffectComposer(renderer); // its two ping-pong targets are half float
    this.scenePass = new ScenePass(scene, camera);
    this.ao = new AOPass(scene, camera, this.scenePass.depth, this.scenePass.target);
    this.ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.ao.blendIntensity = 0.85;
    this.bloom = new BloomPass();
    this.dof = new DofPass(scene, camera, this.scenePass.depth);
    this.output = new GradePass(makeLUT()); // tone mapping, sRGB and the colour grade in one pass
    this.smaa = new SMAAPass(2, 2);
    this.film = new ShaderPass(FilmShader);
    for (const p of [this.scenePass, this.ao, this.bloom, this.dof, this.output, this.smaa, this.film]) this.composer.addPass(p);
    this.ao.enabled = false; this.dof.enabled = false;
    this.time = 0;
    this.resize();
  }

  /** p: the quality preset ({ ao, aoScale, bloom, bloomScale, msaa, smaa, grain, vignette }). */
  apply(p) {
    this.ao.enabled = this.scenePass.handOff = !!p.ao; this.ao.setScale(p.aoScale ?? 0.5);
    this.bloom.enabled = (p.bloom ?? 0) > 0; this.bloom.strength = p.bloom ?? 0; this.bloom.setScale(p.bloomScale ?? 1);
    this.scenePass.setSamples(p.msaa ?? 0);
    this.smaa.enabled = p.smaa !== false;
    this.film.uniforms.grain.value = p.grain ?? 0.022; this.film.uniforms.vignette.value = p.vignette ?? 0.32;
    this.resize();
  }

  /** Depth of field for cinematic cameras: focus distance in metres, or null to turn it off. */
  setDof(focus, aperture = 0.00005) {
    this.dof.enabled = focus != null;
    if (focus != null) { this.dof.uniforms.focus.value = focus; this.dof.uniforms.aperture.value = aperture; }
  }

  resize() {
    const r = this.r, size = r.getSize(new THREE.Vector2());
    this.composer.setPixelRatio(r.getPixelRatio()); this.composer.setSize(size.x, size.y);
    this.film.uniforms.aspect.value = size.x / Math.max(1, size.y);
  }

  render(dt = 0.016) {
    this.time = (this.time + dt) % 1000; this.film.uniforms.time.value = this.time;
    this.composer.render(dt);
  }
}
