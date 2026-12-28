// The sea: a clear Caribbean surface over the baked sea floor (island.js). Two layers of waves drift with the trade wind; the surface mirrors
// the sky more and more towards the horizon (Fresnel: see-through below the camera, a mirror far out), the sun leaves a glitter path
// on the swell (a very smooth surface under the sun light, which the bloom picks up), and far off it calms into a soft sheen instead of
// sparkling noise. It stays a MeshStandardMaterial underneath, so the fog, the haze, the sky's light and the shadows all still apply.
import * as THREE from 'three';

const N = 256;          // wave texture size
const TILE_A = 23;      // metres per repeat of the small waves
const TILE_B = 71;      // and of the swell (a second, slower, turned copy)
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Wave normals from a sum of sines with whole-number wave vectors (so the texture tiles), most running roughly the same way. */
function waveNormals() {
  const rand = seeded(1959), waves = [];
  for (let i = 0; i < 18; i++) {
    const a = -0.4 + (rand() - 0.5) * 1.9, f = 2 + Math.floor(rand() * (5 + i * 1.6));
    const kx = Math.round(Math.cos(a) * f), ky = Math.round(Math.sin(a) * f);
    if (kx || ky) waves.push([kx, ky, 1 / Math.pow(Math.hypot(kx, ky), 1.15), rand() * Math.PI * 2]);
  }
  const out = new Uint8Array(N * N * 4), TAU = Math.PI * 2;
  let max = 0;
  const dx = new Float32Array(N * N), dy = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let gx = 0, gy = 0;
    for (const [kx, ky, A, ph] of waves) { const c = Math.cos((TAU * (kx * x + ky * y)) / N + ph) * A; gx += c * kx; gy += c * ky; }
    const i = y * N + x; dx[i] = gx; dy[i] = gy; max = Math.max(max, Math.hypot(gx, gy));
  }
  const k = 0.9 / max; // the steepest slope ends up at about 42°
  for (let i = 0; i < N * N; i++) {
    const nx = -dx[i] * k, ny = -dy[i] * k, l = 1 / Math.hypot(nx, ny, 1);
    out[i * 4] = (nx * l * 0.5 + 0.5) * 255; out[i * 4 + 1] = (ny * l * 0.5 + 0.5) * 255; out[i * 4 + 2] = (l * 0.5 + 0.5) * 255; out[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export class Sea {
  /** color: the water's own colour over the sea floor; opacity: how much of the floor it hides when looked straight down into. */
  constructor({ color = '#3fb0b4', opacity = 0.6 } = {}) {
    // uLand: where the ground is solid land (well back from the shore) the sea is not drawn at all: low ground such as Havana's
    // levelled suburbs lies only a metre over the water plane, and from high up the two would fight for the same pixels
    this.u = { uWave: { value: new THREE.Vector4() }, uLand: { value: null }, uLandRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uLandOn: { value: 0 }, uDepth: { value: null }, uDepthOn: { value: 0 }, uTime: { value: 0 } };
    const u = this.u;
    const m = (this.material = new THREE.MeshStandardMaterial({ color, roughness: 0.05, metalness: 0, normalMap: waveNormals(), normalScale: new THREE.Vector2(0.5, 0.5),
      transparent: true, opacity, depthWrite: false }));
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uWave = u.uWave; sh.uniforms.uLand = u.uLand; sh.uniforms.uLandRect = u.uLandRect; sh.uniforms.uLandOn = u.uLandOn;
      sh.uniforms.uDepth = u.uDepth; sh.uniforms.uDepthOn = u.uDepthOn; sh.uniforms.uTime = u.uTime;
      sh.vertexShader = 'varying vec3 vSeaW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vSeaW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      sh.fragmentShader = 'uniform vec4 uWave;\nuniform sampler2D uLand;\nuniform vec4 uLandRect;\nuniform float uLandOn;\nuniform sampler2D uDepth;\nuniform float uDepthOn;\nuniform float uTime;\nvarying vec3 vSeaW;\nfloat seaFoam;\n' + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if ( uLandOn > 0.5 ) { vec2 lu = ( vSeaW.xz - uLandRect.xy ) / uLandRect.zw; if ( lu.x > 0.0 && lu.y > 0.0 && lu.x < 1.0 && lu.y < 1.0 && texture2D( uLand, lu ).r > 0.5 ) discard; }`)
        // near the shore: the water turns a clear pale turquoise over the sand, and the surf breaks in lines that run in to the beach
        .replace('#include <color_fragment>', `#include <color_fragment>
          seaFoam = 0.0;
          if ( uDepthOn > 0.5 ) {
            vec2 du = ( vSeaW.xz - uLandRect.xy ) / uLandRect.zw;
            if ( du.x > 0.0 && du.y > 0.0 && du.x < 1.0 && du.y < 1.0 ) {
              float d = texture2D( uDepth, du ).r * 9.0 - 1.0;
              float shallow = 1.0 - smoothstep( 0.4, 7.0, d );
              diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.16, 0.62, 0.56 ), shallow * 0.8 );
              diffuseColor.a *= 1.0 - 0.45 * ( 1.0 - smoothstep( 0.0, 1.4, d ) );
              if ( d < 3.0 ) {
                float n1 = texture2D( normalMap, vSeaW.xz / 6.3 + uWave.xy * 2.0 ).x, n2 = texture2D( normalMap, vSeaW.zx / 17.0 - uWave.zw * 3.0 ).y;
                float lace = smoothstep( 0.4, 0.62, n1 * 0.55 + n2 * 0.45 );
                float run = fract( d * 0.8 + uTime * 0.17 + ( n2 - 0.5 ) * 0.9 );
                float line = smoothstep( 0.62, 0.9, run ) * ( 1.0 - smoothstep( 0.9, 1.0, run ) ) * ( 1.0 - smoothstep( 1.0, 3.0, d ) );
                float edge = 1.0 - smoothstep( 0.15, 0.75, d + ( n1 - 0.5 ) * 0.25 + 0.05 * sin( uTime * 1.1 + n2 * 9.0 ) );
                seaFoam = clamp( edge * ( 0.45 + 0.75 * lace ) + line * lace * 1.1, 0.0, 1.0 );
                diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.88, 0.84 ), seaFoam );
                diffuseColor.a = mix( diffuseColor.a, 0.95, seaFoam );
              }
            }
          }`)
        // far out the waves are smaller than a pixel: a rougher, calmer surface instead of glittering noise
        .replace('#include <roughnessmap_fragment>', `float seaDist = length( vViewPosition );
          float roughnessFactor = max( mix( roughness, 0.28, smoothstep( 60.0, 900.0, seaDist ) ), seaFoam * 0.8 );`)
        // two layers of waves in world space (the plane moves with the camera), the swell turned against the small waves
        // (the chunk is copied in and edited: includes are only expanded after this hook)
        .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps).replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `
          vec2 seaUv = vSeaW.xz;
          vec3 wA = texture2D( normalMap, seaUv / ${TILE_A.toFixed(1)} + uWave.xy ).xyz * 2.0 - 1.0;
          vec3 wB = texture2D( normalMap, mat2( 0.8, -0.6, 0.6, 0.8 ) * seaUv / ${TILE_B.toFixed(1)} + uWave.zw ).xyz * 2.0 - 1.0;
          vec3 mapN = vec3( wA.xy + wB.xy * 1.3, wA.z * wB.z );
          mapN.xy *= 1.0 - 0.7 * smoothstep( 40.0, 700.0, seaDist );`)
        // a wave face tilted towards the camera mirrors a ray that points down, into the environment map's ground (brown-olive patches on
        // the sea); on the real sea that ray meets the next wave and picks up the sky after all, so it is turned back up
        .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
          'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',
          'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );\n\t\treflectVec.y = abs( reflectVec.y );'))
        // Fresnel: looking down into it you see the sea floor, towards the horizon it turns into a mirror of the sky
        .replace('#include <opaque_fragment>', `float seaF = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 4.0 );
          diffuseColor.a = mix( diffuseColor.a, 1.0, seaF );
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'sea-v4';
  }

  /** The land mask (a red-channel texture: 1 = solid land) and the world rectangle it covers [x0, z0, width, depth]. */
  setLand(tex, x0, z0, w, d) { this.u.uLand.value = tex; this.u.uLandRect.value.set(x0, z0, w, d); this.u.uLandOn.value = 1; }

  /** The water's depth over the same rectangle (a red-channel texture: 0..1 = -1..8 m), for the shallows and the surf. */
  setDepth(tex) { this.u.uDepth.value = tex; this.u.uDepthOn.value = 1; }

  /** Once a frame: the waves drift (the small ones faster, the swell slowly and at an angle). */
  update(dt) {
    this.u.uTime.value = (this.u.uTime.value + dt) % 3600;
    const w = this.u.uWave.value;
    w.x = (w.x + dt * 0.011) % 1; w.y = (w.y + dt * 0.006) % 1; w.z = (w.z + dt * 0.0035) % 1; w.w = (w.w - dt * 0.002 + 1) % 1;
  }
}
