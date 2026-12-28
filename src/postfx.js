// Post-processing on three.js's EffectComposer (the addons in vendor/three/addons are the stock r170 files).
//
//   scene ─► half-float HDR target (+ depth texture, MSAA on Ultra)
//         ─► GTAO ambient occlusion (half resolution on Medium)          linear HDR
//         ─► screen-space reflections on the wet streets, the puddles and the sea (Medium and up)
//         ─► the smog over the streets (smog.js), laid over the picture by its depth
//         ─► light in the air: sunbeams, the lamps' and headlights' glow (volumetric.js, Medium and up)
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
import { WET, PUDDLE_MAP } from './atmosphere.js';
import { VolumePass } from './volumetric.js';
import { SmogPass } from './smog.js';
import { LIGHT_LEVEL } from './daynight.js';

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
    const nw = Math.max(2, Math.round(w * this.scale)), nh = Math.max(2, Math.round(h * this.scale));
    this.normals.setSize(nw, nh); // matched to AO resolution: 4x fewer depth reads when AO is half-res (both GTAO and PD sample via UV)
    super.setSize(nw, nh);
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
    super(new THREE.Vector2(256, 256), 0.4, 0.55, 1.3 / LIGHT_LEVEL); this.scale = 1; this.highPassUniforms.smoothWidth.value = 0.5 / LIGHT_LEVEL;   // (the lights are turned down in the exposure, after the bloom: LIGHT_LEVEL)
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

// ---------------------------------------------------------------- anti-aliasing: the stock SMAA, the same result for less
// Its second pass searches along each edge, and is meant to skip the pixels that lie on none (most of them). But it read its textures with
// automatic level of detail inside those branches, which Direct3D only allows by running both sides: every pixel made the whole search. The
// textures have one level: asked for by number, the branch is a branch. Its two targets hold edges (0 or 1) and weights out of an 8-bit
// table: 8 bits each hold them exactly, for a half and a quarter of the memory traffic of the stock half floats.
class EdgePass extends SMAAPass {
  constructor(w, h) {
    super(w, h);
    Object.assign(this.edgesRT.texture, { type: THREE.UnsignedByteType, format: THREE.RGFormat }); this.weightsRT.texture.type = THREE.UnsignedByteType;
    const m = this.materialWeights, src = m.fragmentShader;
    m.fragmentShader = src.replace(/texture2D\( (\w+), (.+?), 0\.0 \)/g, 'textureLod( $1, $2, 0.0 )');
    if (m.fragmentShader === src) console.warn('postfx: SMAAShader has changed, its searches run on every pixel');
  }
}

// ---------------------------------------------------------------- the last pass: the player's picture settings, vignette, grain, dithering
// On the finished, display-ready picture (after the grade and SMAA), each step skipped when its setting is neutral:
//   chromatic aberration (red and blue pulled apart towards the edges), contrast-adaptive sharpening (AMD's CAS, simplified: four
//   neighbours, sharpened less where the local contrast is already high), gamma, contrast round mid grey, saturation, and colour-blind
//   daltonisation (the colours a protan / deutan / tritan eye cannot tell apart are worked out in LMS cone space and that difference is
//   moved into channels the eye does see: Fidaner, Lin & Ozguven's method).
const FilmShader = {
  name: 'FilmShader',
  uniforms: {
    tDiffuse: { value: null }, time: { value: 0 }, vignette: { value: 0.32 }, grain: { value: 0.022 }, aspect: { value: 1.78 }, texel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) },
    gamma: { value: 1 }, contrast: { value: 1 }, saturation: { value: 1 }, chroma: { value: 0 }, sharpen: { value: 0 }, cb: { value: 0 }, cbK: { value: 1 },
  },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float time, vignette, grain, aspect, gamma, contrast, saturation, chroma, sharpen, cb, cbK; uniform vec2 texel; varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031 + time); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 daltonize(vec3 c) {
      vec3 lms = mat3(17.8824, 3.45565, 0.0299566, 43.5161, 27.1554, 0.184309, 4.11935, 3.86714, 1.46709) * c;
      vec3 s = lms;
      if (cb < 1.5) s.x = 2.02344 * lms.y - 2.52581 * lms.z;            // protanopia: no long-wave cones
      else if (cb < 2.5) s.y = 0.494207 * lms.x + 1.24827 * lms.z;      // deuteranopia: no medium-wave cones
      else s.z = -0.395913 * lms.x + 0.801109 * lms.y;                  // tritanopia: no short-wave cones
      vec3 seen = mat3(0.0809444479, -0.0102485335, -0.000365296938, -0.130504409, 0.0540193266, -0.00412161469, 0.116721066, -0.113614708, 0.693511405) * s;
      vec3 e = c - seen;
      return c + vec3(0.0, 0.7 * e.r + e.g, 0.7 * e.r + e.b) * cbK;
    }
    void main() {
      vec3 c;
      if (chroma > 0.0) { vec2 o = (vUv - 0.5) * chroma * 0.012; c = vec3(texture2D(tDiffuse, vUv - o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + o).b); }
      else c = texture2D(tDiffuse, vUv).rgb;
      if (sharpen > 0.0) {
        vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb, s = texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;
        vec3 e = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb, w = texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb;
        vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
        vec3 amp = sqrt(clamp(min(mn, 2.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
        vec3 wt = amp * (-1.0 / mix(8.0, 4.5, sharpen));
        c = clamp((c + (n + s + e + w) * wt) / (1.0 + 4.0 * wt), 0.0, 1.0);
      }
      if (gamma != 1.0) c = pow(max(c, vec3(0.0)), vec3(1.0 / gamma));
      if (contrast != 1.0) c = (c - 0.45) * contrast + 0.45;
      if (saturation != 1.0) { float g = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(g), c, saturation); }
      if (cb > 0.5) c = daltonize(clamp(c, 0.0, 1.0));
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

// ---------------------------------------------------------------- screen-space reflections: the street, the puddles and the sea mirror the city
// The materials' own reflection is of the sky alone (an environment map). Here, on the surfaces that lie flat and are wet (the street as
// it rains and after: its puddles, the same ones the wet shader makes, from the same noise; and the sea, the harbour and the river, whose
// surface does not write depth, found by meeting the view ray with the water's level), a ray is marched through the depth buffer from
// each pixel along its mirror direction; where it passes behind something on screen, that pixel's colour is the reflection: facades,
// cars, people, the lamps and lit windows at night. Where the ray leaves the screen or comes back towards the camera, it fades out to the
// sky reflection the material already has. Medium quality and up, and only on those pixels: on a dry day, only the water.
const WATER_Y = -1.0; // the sea's surface (islandData.js SEA, less the 0.4 the island sinks it by)
const ReflectShader = {
  uniforms: { tColor: { value: null }, tDepth: { value: null }, tPuddle: PUDDLE_MAP, uWet: { value: WET }, uRes: { value: new THREE.Vector2(1, 1) },
    uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() }, uTime: { value: 0 } },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tColor, tPuddle; uniform highp sampler2D tDepth;
    uniform mat4 uProj, uProjInv, uCamWorld, uView; uniform vec4 uWet; uniform vec2 uRes; uniform float uTime;
    varying vec2 vUv;
    vec3 viewAt( vec2 uv, float d ) { vec4 c = uProjInv * vec4( vec3( uv, d ) * 2.0 - 1.0, 1.0 ); return c.xyz / c.w; }
    float sceneZ( vec2 uv ) { return viewAt( uv, texture2D( tDepth, uv ).x ).z; }
    vec2 toUv( vec3 p ) { vec4 c = uProj * vec4( p, 1.0 ); return c.xy / c.w * 0.5 + 0.5; }
    void main() {
      vec4 base = texture2D( tColor, vUv );
      gl_FragColor = base;
      float d = texture2D( tDepth, vUv ).x;
      if ( d >= 0.99999 ) return;                                      // the sky
      vec3 P = viewAt( vUv, d ), W = ( uCamWorld * vec4( P, 1.0 ) ).xyz, cam = uCamWorld[ 3 ].xyz;
      vec3 N, Nw = vec3( 0.0, 1.0, 0.0 );
      float m = 0.0, water = 0.0;
      if ( W.y < ${(WATER_Y - 0.05).toFixed(2)} && cam.y > ${WATER_Y.toFixed(2)} ) {
        // under the sea's surface: the reflection starts where the view ray meets the water
        vec3 dir = W - cam; if ( dir.y > -1e-4 ) return;
        float t = ( ${WATER_Y.toFixed(2)} - cam.y ) / dir.y;
        W = cam + dir * t; P = ( uView * vec4( W, 1.0 ) ).xyz;
        N = normalize( mat3( uView ) * Nw ); water = 1.0; m = 1.0;
      } else {
        if ( uWet.x < 0.002 || W.y > 0.45 ) return;
        // the surface's normal from the depth of the pixels beside it: only what lies flat (streets, pavements, plazas) takes part
        vec2 px = 1.0 / uRes;
        vec3 Pr = viewAt( vUv + vec2( px.x, 0.0 ), texture2D( tDepth, vUv + vec2( px.x, 0.0 ) ).x ), Pu = viewAt( vUv + vec2( 0.0, px.y ), texture2D( tDepth, vUv + vec2( 0.0, px.y ) ).x );
        N = normalize( cross( Pr - P, Pu - P ) ); if ( dot( N, -P ) < 0.0 ) N = -N;
        float level = smoothstep( 0.95, 0.99, ( mat3( uCamWorld ) * N ).y );
        if ( ! ( level > 0.0 ) ) return;                               // (also when a neighbour is the sky: its position is infinite, the normal NaN)
        N = normalize( mat3( uView ) * Nw );
        float low = 1.0 - texture2D( tPuddle, W.xz * 0.043 ).b;
        float pud = smoothstep( 0.8 - 0.32 * uWet.x, 0.85 - 0.32 * uWet.x, low ) * smoothstep( 0.2, 0.7, uWet.x ) * step( W.y, 0.12 );
        m = level * mix( uWet.x * 0.45, 1.0, pud );                    // a sheen on the soaked street, a mirror in its puddles
      }
      if ( m < 0.01 ) return;
      vec3 V = normalize( P ), R = normalize( reflect( V, N ) );
      if ( R.z > 0.6 ) return;                                         // straight back at the camera: nothing on screen to mirror
      float F = 0.02 + 0.98 * pow( 1.0 - max( dot( -V, N ), 0.0 ), 5.0 );
      float stepL = max( 0.12, -P.z * 0.018 );
      float jit = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
      vec3 ray = P + R * stepL * jit;
      vec2 hit = vec2( -1.0 ); float travelled = 0.0;
      for ( int i = 0; i < 40; i ++ ) {
        ray += R * stepL; travelled += stepL;
        vec2 uv = toUv( ray );
        if ( uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ray.z > -0.3 ) break;
        float dz = sceneZ( uv ) - ray.z;                               // > 0: the ray has gone behind what is drawn there
        if ( dz > 0.0 && dz < stepL * 3.0 + 0.4 ) {
          vec3 a = ray - R * stepL, b = ray;
          for ( int k = 0; k < 5; k ++ ) { vec3 c = ( a + b ) * 0.5; if ( sceneZ( toUv( c ) ) - c.z > 0.0 ) b = c; else a = c; }
          hit = toUv( b ); break;
        }
        stepL *= 1.08;
      }
      if ( hit.x < 0.0 ) return;
      if ( water > 0.0 ) hit += ( texture2D( tPuddle, W.xz * 0.11 + vec2( uTime * 0.013, uTime * 0.009 ) ).rg - 0.5 ) * 0.025 * min( 1.0, 30.0 / max( 1.0, -P.z ) ); // the waves break it up
      vec2 e = smoothstep( 0.0, 0.1, hit ) * smoothstep( 0.0, 0.1, 1.0 - hit );
      float fade = e.x * e.y * ( 1.0 - smoothstep( 0.15, 0.6, R.z ) ) * ( 1.0 - smoothstep( 60.0, 140.0, travelled ) );
      vec3 refl = texture2D( tColor, hit ).rgb;
      float k = clamp( mix( F, 0.25 + 0.75 * F, water ) * m * fade, 0.0, 0.92 );
      if ( any( isnan( refl ) ) || ! ( k > 0.0 ) ) return;
      refl = clamp( refl, vec3( 0.0 ), vec3( 64.0 ) );
      gl_FragColor = vec4( mix( base.rgb, refl, k ), base.a );
    }`,
};
// premultiplied half-res reflection buffer (refl * k, k): eliminates dark fringes on bilinear upsample over full-res color
const ReflectHalfShader = {
  uniforms: ReflectShader.uniforms,
  vertexShader: CopyShader.vertexShader,
  fragmentShader: ReflectShader.fragmentShader
    .replace('vec4 base = texture2D( tColor, vUv );\n      gl_FragColor = base;', 'gl_FragColor = vec4( 0.0 );')
    .replace('gl_FragColor = vec4( mix( base.rgb, refl, k ), base.a );', 'gl_FragColor = vec4( refl * k, k );'),
};
const ReflectMixShader = {
  uniforms: { tColor: { value: null }, tRefl: { value: null } },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tColor, tRefl; varying vec2 vUv;
    void main() {
      vec4 base = texture2D( tColor, vUv );
      vec4 r = texture2D( tRefl, vUv );
      gl_FragColor = vec4( base.rgb * ( 1.0 - r.a ) + r.rgb, base.a );
    }`,
};
class ReflectPass extends Pass {
  constructor(camera, depth) {
    super();
    this.camera = camera; this.scale = 0.5; this.full = [2, 2];
    const uniforms = { ...THREE.UniformsUtils.clone(ReflectShader.uniforms), tPuddle: PUDDLE_MAP, uWet: { value: WET } };
    uniforms.tDepth.value = depth;
    this.u = uniforms;
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ ...ReflectShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    this.halfQuad = new FullScreenQuad(new THREE.ShaderMaterial({ ...ReflectHalfShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    this.mixQuad = new FullScreenQuad(new THREE.ShaderMaterial({ ...ReflectMixShader, uniforms: THREE.UniformsUtils.clone(ReflectMixShader.uniforms), depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.mixQuad.material.uniforms.tRefl.value = this.rt.texture;
  }
  setScale(k) { if (k !== this.scale) { this.scale = k; this.setSize(...this.full); } }
  setSize(w, h) {
    this.full = [w, h];
    this.u.uRes.value.set(w, h);
    if (this.scale < 1) this.rt.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale)));
  }
  render(renderer, writeBuffer, readBuffer, dt) {
    const u = this.u, c = this.camera;
    u.tColor.value = readBuffer.texture;
    u.uProj.value.copy(c.projectionMatrix); u.uProjInv.value.copy(c.projectionMatrixInverse);
    u.uCamWorld.value.copy(c.matrixWorld); u.uView.value.copy(c.matrixWorldInverse);
    u.uTime.value = (u.uTime.value + (dt || 0.016)) % 1000;
    if (this.scale < 1) {
      renderer.setRenderTarget(this.rt); this.halfQuad.render(renderer);
      this.mixQuad.material.uniforms.tColor.value = readBuffer.texture;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.mixQuad.render(renderer);
    } else {
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
    }
  }
  dispose() { this.quad.dispose(); this.halfQuad.dispose(); this.mixQuad.dispose(); this.rt.dispose(); }
}

// ---------------------------------------------------------------- camera motion blur, from the depth the scene already wrote
// Each pixel's place in the world is rebuilt from its depth and put back through last frame's camera: the difference on screen is how
// far that pixel moved while the "shutter" was open, and the picture is averaged along it. The shutter is a fixed time (amount × 1/60 s),
// so the blur looks the same at any frame rate. What is close to the lens (the player's car, Calvin, who move with the camera) is left
// sharp, and a cut of the camera (a teleport, the menu) blurs nothing.
const BlurShader = {
  uniforms: { tColor: { value: null }, tDepth: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uScale: { value: 0 } },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tColor; uniform highp sampler2D tDepth; uniform mat4 uInvVP, uPrevVP; uniform vec3 uCam; uniform float uScale; varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tColor, vUv);
      float d = texture2D(tDepth, vUv).x;
      vec4 w = uInvVP * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); w /= w.w;
      vec4 p = uPrevVP * vec4(w.xyz, 1.0);
      if (p.w <= 0.0) { gl_FragColor = base; return; }
      vec2 vel = (vUv - (p.xy / p.w * 0.5 + 0.5)) * uScale * smoothstep(5.0, 16.0, distance(w.xyz, uCam));
      float len = length(vel);
      if (len < 0.0006) { gl_FragColor = base; return; }
      vel *= min(1.0, 0.035 / len);
      vec3 acc = vec3(0.0);
      for (int i = 0; i < 10; i++) acc += texture2D(tColor, vUv + vel * (float(i) / 9.0 - 0.5)).rgb;
      gl_FragColor = vec4(acc / 10.0, base.a);
    }`,
};
class MotionBlurPass extends Pass {
  constructor(camera, depth) {
    super();
    this.camera = camera; this.amount = 0; this.prev = new THREE.Matrix4(); this.prevPos = new THREE.Vector3(); this.prevQ = new THREE.Quaternion(); this.fresh = true;
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ ...BlurShader, uniforms: THREE.UniformsUtils.clone(BlurShader.uniforms), depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    this.quad.material.uniforms.tDepth.value = depth;
  }
  render(renderer, writeBuffer, readBuffer, dt) {
    const u = this.quad.material.uniforms, c = this.camera;
    const vp = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const cut = this.fresh || c.position.distanceTo(this.prevPos) > 6 || c.quaternion.angleTo(this.prevQ) > 0.6;
    u.tColor.value = readBuffer.texture; u.uInvVP.value.copy(vp).invert(); u.uPrevVP.value.copy(cut ? vp : this.prev); u.uCam.value.copy(c.position);
    u.uScale.value = this.amount * (1 / 60) / Math.max(1 / 240, dt || 1 / 60);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
    this.prev.copy(vp); this.prevPos.copy(c.position); this.prevQ.copy(c.quaternion); this.fresh = false;
  }
  dispose() { this.quad.dispose(); }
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
    // (three.js gives every target a depth buffer; the scene has its own, and all that is drawn into these is one full-screen triangle after another)
    this.flat = [this.composer.renderTarget1, this.composer.renderTarget2];
    this.scenePass = new ScenePass(scene, camera);
    this.ao = new AOPass(scene, camera, this.scenePass.depth, this.scenePass.target);
    this.ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.ao.blendIntensity = 0.85;
    this.ssr = new ReflectPass(camera, this.scenePass.depth);
    this.smog = new SmogPass(camera, this.scenePass.depth);
    this.air = new VolumePass(camera, this.scenePass.depth);
    this.bloom = new BloomPass();
    this.dof = new DofPass(scene, camera, this.scenePass.depth);
    this.blur = new MotionBlurPass(camera, this.scenePass.depth);
    this.output = new GradePass(makeLUT()); // tone mapping, sRGB and the colour grade in one pass
    this.smaa = new EdgePass(2, 2);
    this.film = new ShaderPass(FilmShader);
    for (const p of [this.scenePass, this.ao, this.ssr, this.smog, this.air, this.blur, this.bloom, this.dof, this.output, this.smaa, this.film]) this.composer.addPass(p);
    for (const t of [...this.flat, this.bloom.renderTargetBright, ...this.bloom.renderTargetsHorizontal, ...this.bloom.renderTargetsVertical, this.smaa.edgesRT, this.smaa.weightsRT]) t.depthBuffer = false;
    this.ao.enabled = false; this.dof.enabled = false; this.blur.enabled = false;
    this.time = 0;
    this.resize();
  }

  /** p: the quality options in use ({ ao, aoScale, ssr, bloom, bloomScale, msaa, smaa }: graphics.js compose()). */
  apply(p) {
    this.ao.enabled = this.scenePass.handOff = !!p.ao; this.ao.setScale(p.aoScale ?? 0.5);
    this.ssr.enabled = p.ssr ?? !!p.ao; // reflections (from Medium up in the presets)
    this.ssr.setScale((p.aoScale ?? 0.5) < 1 ? 0.5 : 1); // half-res SSR on Medium/High (4x faster raymarch), full-res on Ultra
    this.air.active = !!p.air;
    this.bloomOn = (p.bloom ?? 0) > 0; this.bloom.enabled = this.bloomOn && this.bloom.strength > 0; this.bloom.setScale(p.bloomScale ?? 1);
    this.scenePass.setSamples(p.msaa ?? 0);
    this.smaa.enabled = p.smaa !== false;
    this.resize();
  }

  /** The picture settings (graphics.js look()): uniforms only, nothing is rebuilt. */
  setLook(o) {
    const u = this.film.uniforms;
    for (const k of ['gamma', 'contrast', 'saturation', 'chroma', 'sharpen', 'cb', 'cbK', 'grain', 'vignette']) if (o[k] !== undefined) u[k].value = o[k];
    if (o.grade !== undefined) this.output.material.uniforms.lutIntensity.value = o.grade;
    if (o.bloom !== undefined) { this.bloom.strength = o.bloom; this.bloom.enabled = !!this.bloomOn && o.bloom > 0; }
    if (o.blur !== undefined) { if (!this.blur.enabled && o.blur > 0) this.blur.fresh = true; this.blur.amount = o.blur; this.blur.enabled = o.blur > 0; }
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
    const pr = r.getPixelRatio(); this.film.uniforms.texel.value.set(1 / Math.max(1, size.x * pr), 1 / Math.max(1, size.y * pr));
  }

  render(dt = 0.016) {
    this.time = (this.time + dt) % 1000; this.film.uniforms.time.value = this.time;
    this.air.needed();
    this.composer.render(dt);
  }
}
