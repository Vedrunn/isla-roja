// Stone: the masonry of the city's buildings, from five CC0 Poly Haven scans: large_sandstone_blocks, worn_brick_wall, stone_wall_05,
// japanese_stone_wall and seaworn_stone_tiles. tools/bake_stone.py (Blender) bakes them from the 4K originals into texture arrays in
// assets/stone/: stone_diff.jpg (1K albedo, halved from the 2K bake by tools/half_diff.py), stone_nor.jpg (1K OpenGL normals) and stone_arm.jpg (1K: R cavity occlusion, G roughness,
// B height), one layer per scan; the sandstone layer is its block courses only.
// - Every building is built in one of the five, picked at random from where it stands, and keeps its own paint: the stone is tinted with
//   the building's colour (the scan's light and shade, and a little of its own hue), so a pink house stays pink but is brick, ashlar or
//   rubble underneath. Where the paint has peeled the bare stone shows.
// - Walls: the scan is laid in real metres along each wall (u along the wall, v up; roofs in the ground plane, in the tiles of the seaworn
//   scan), with its normals, roughness and cavity occlusion, and parallax occlusion close to the camera (from Medium up).
// - Trim: the moulded band of the sandstone scan (its string course), cut out as a strip of its own (trim_*.jpg) with its profile measured
//   from the height scan (PROFILE), is real geometry: string courses, cornices, window hoods (trim.js). Dressed stone (quoins, sills,
//   plinths, parapets, brackets, the roof slabs) uses the same arrays, laid in world space.
// ?nostone: the old painted plaster, for comparison.
import * as THREE from 'three';

// (contrast: how much of the scan's light and shade shows through the paint. Kept low: a limewashed wall reads as one colour with the
// stones under it, not as a photograph of stones; the bare stone shows where the paint is gone.)
export const LAYERS = [ // metres one repeat covers (across, up), mean linear albedo, normal strength, relief depth (m), contrast
  { name: 'sandstone', size: [3.0, 1.8318], mean: [0.12312, 0.11382, 0.09155], normal: 0.95, depth: 0.028, contrast: 0.5 },
  { name: 'brick', size: [2.0, 2.0], mean: [0.2515, 0.21227, 0.17231], normal: 0.85, depth: 0.022, contrast: 0.42 },
  { name: 'blocks', size: [2.055, 2.055], mean: [0.08285, 0.06655, 0.0469], normal: 0.9, depth: 0.03, contrast: 0.38 },
  { name: 'rubble', size: [1.9, 1.9], mean: [0.22256, 0.20614, 0.17643], normal: 0.85, depth: 0.03, contrast: 0.4 },
  { name: 'tiles', size: [2.0, 2.0], mean: [0.24403, 0.21469, 0.15139], normal: 0.9, depth: 0.016, contrast: 0.5 },
];
export const ROOF_LAYER = 4;  // flat roofs are laid in the seaworn tiles
// the band strip: 3 m across, 0.61 m high in the scan
export const TRIM = { size: [3.0, 0.6116], mean: [0.05792, 0.05484, 0.04333] };
// the band's profile, bottom to top: [height fraction, depth fraction] (measured from the scan's height map, simplified)
export const PROFILE = [[0, 0], [0.0588, 0.148], [0.1451, 0.1743], [0.1954, 0.3198], [0.3621, 0.334], [0.4113, 0.4925], [0.4436, 0.7011],
  [0.4724, 0.7748], [0.4892, 0.7289], [0.536, 0.3254], [0.5671, 0.1815], [0.5851, 0.2003], [0.6307, 0.3777], [0.7878, 0.4014], [0.8285, 0.5753],
  [0.8585, 0.6478], [0.8957, 0.9445], [0.9269, 0.998], [0.9532, 0.9601], [0.97, 0.8498], [1, 0.0592], [1, 0]];
// the same, coarser (string courses and window hoods): the fascias, the roll, the cove and the cap
export const PROFILE_LITE = [[0, 0], [0.06, 0.15], [0.195, 0.32], [0.41, 0.49], [0.472, 0.775], [0.536, 0.325], [0.57, 0.18], [0.63, 0.378],
  [0.79, 0.4], [0.896, 0.945], [0.927, 1], [0.97, 0.85], [1, 0.06], [1, 0]];

/** The shared uniforms (every stone material reads the same ones). */
export const SU = {
  uStAlb: { value: null }, uStNor: { value: null }, uStArm: { value: null },
  uStSize: { value: LAYERS.map((l) => new THREE.Vector4(l.size[0], l.size[1], l.normal, l.depth)) },
  uStMean: { value: LAYERS.map((l) => new THREE.Vector4(...l.mean, l.contrast)) },
  uTrAlb: { value: null }, uTrNor: { value: null }, uTrArm: { value: null },
  uTrMean: { value: new THREE.Vector4(...TRIM.mean, 0.75) },
  uStPom: { value: 1 },
  uStNear: { value: 130 }, // within this the windows' shutters are 3D (trim.js) and the painted ones are taken off the wall
};
/** ready: the textures are in (otherwise the city keeps its painted plaster); far: how far the carved trim is drawn (metres);
 *  near: how far the wooden shutters are drawn in 3D. */
export const STONE = { ready: false, far: 220, near: 130 };
const DETAIL_FAR = { low: 140, medium: 220, high: 300, ultra: 420 };
const SHUTTER_NEAR = { low: 80, medium: 130, high: 170, ultra: 240 };

/** Graphics level: parallax relief from Medium up, and how far the carved stonework and the shutters are drawn (graphics.js calls this). */
export function setStoneQuality(name) {
  SU.uStPom.value = name === 'low' ? 0 : 1;
  STONE.far = DETAIL_FAR[name] ?? 220;
  STONE.near = SU.uStNear.value = SHUTTER_NEAR[name] ?? 130;
}

// ---------------------------------------------------------------- loading
/** A picture, decoded off the main thread where the browser can. WebGL ignores the flip setting for bitmaps, so a bitmap meant to be
 *  shown the usual way up (`flip`) is flipped as it is decoded; an <img> (the fallback) is flipped on upload instead. */
async function picture(url, flip) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const blob = await r.blob();
  try { return { img: await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: flip ? 'flipY' : 'from-image' }), bitmap: true }; } catch {
    return { img: await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(blob); }), bitmap: false };
  }
}
const mipped = (t, srgb) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
  t.needsUpdate = true; return t;
};
/** A texture array from one tall picture: its layers stacked top to bottom, each already upside down (arrays are uploaded unflipped). */
async function layers(url, srgb) {
  const { img } = await picture(url, false), n = LAYERS.length;
  const t = new THREE.DataArrayTexture(img, img.width, img.height / n, n); // (WebGL 2 slices a picture into layers: texSubImage3D)
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  return mipped(t, srgb);
}
async function flat(url, srgb) {
  const { img, bitmap } = await picture(url, true);
  const t = new THREE.Texture(img); t.flipY = !bitmap;
  return mipped(t, srgb);
}

/** Loads the stone (once). Resolves true when it is in; false (and the old look) if it could not be loaded. */
export function loadStoneTextures(base = 'assets/stone/') {
  if (loadStoneTextures.p) return loadStoneTextures.p;
  if (new URLSearchParams(location.search).has('nostone')) return (loadStoneTextures.p = Promise.resolve(false));
  return (loadStoneTextures.p = Promise.all([layers(base + 'stone_diff.jpg', true), layers(base + 'stone_nor.jpg', false), layers(base + 'stone_arm.jpg', false),
    flat(base + 'trim_diff.jpg', true), flat(base + 'trim_nor.jpg', false), flat(base + 'trim_arm.jpg', false)])
    .then(([a, n, m, ta, tn, tm]) => {
      SU.uStAlb.value = a; SU.uStNor.value = n; SU.uStArm.value = m; SU.uTrAlb.value = ta; SU.uTrNor.value = tn; SU.uTrArm.value = tm;
      return (STONE.ready = true);
    })
    .catch((e) => { console.warn('stone textures:', e); return false; }));
}

// ---------------------------------------------------------------- shader pieces
/** Fragment declarations and the two lookups: stoneAt (a scan laid in world space) and stoneTint (its light and shade, for tinting). */
export const STONE_FRAG = /* glsl */ `
uniform highp sampler2DArray uStAlb, uStNor, uStArm;
uniform vec4 uStSize[ ${LAYERS.length} ];
uniform vec4 uStMean[ ${LAYERS.length} ];
uniform float uStPom;
varying vec4 vStone;      // x layer, y seed
varying vec3 vStW, vStN;  // world position and normal

// The stone at a point. Walls: u runs along the wall, v up; floors and roofs: the ground's x and z, in the roof tiles. Close to the camera
// the height map is ray-marched (parallax occlusion), so the joints sink and the stones stand out as the view slides along a wall.
void stoneAt( vec3 W, vec3 Nw, float layerIn, float seed, out vec3 alb, out vec3 nW, out vec3 arm, out int L ) {
  bool top = abs( Nw.y ) > 0.6;
  L = top ? ${ROOF_LAYER} : clamp( int( layerIn + 0.5 ), 0, ${LAYERS.length - 1} );
  vec3 T = top ? vec3( 1.0, 0.0, 0.0 ) : normalize( vec3( - Nw.z, 0.0, Nw.x ) );
  vec3 B = top ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );
  vec4 S = uStSize[ L ];
  vec2 uv = vec2( dot( W, T ), dot( W, B ) ) / S.xy + seed * vec2( 7.31, 3.17 );
  vec2 gx = dFdx( uv ), gy = dFdy( uv );
  float fl = float( L );
  vec3 toEye = cameraPosition - W; float dist = length( toEye ); vec3 V = toEye / max( dist, 1e-3 );
  float vz = dot( V, Nw );
  float depth = uStPom * S.w * ( 1.0 - smoothstep( 8.0, 22.0, dist ) );
  if ( depth > 1e-4 && vz > 0.06 ) {
    vec2 shift = vec2( dot( V, T ), dot( V, B ) ) / max( vz, 0.3 ) * depth / S.xy; // the whole depth, in repeats
    const int STEPS = 12;
    vec2 d = shift / float( STEPS ), p = uv;
    float cur = 1.0, h = textureGrad( uStArm, vec3( p, fl ), gx, gy ).b, ph = h, pc = cur;
    for ( int i = 0; i < STEPS; i ++ ) {
      if ( h >= cur ) break;
      pc = cur; ph = h; cur -= 1.0 / float( STEPS ); p -= d;
      h = textureGrad( uStArm, vec3( p, fl ), gx, gy ).b;
    }
    float a = h - cur, b = ph - pc;
    uv = mix( p, p + d, clamp( a / max( a - b, 1e-4 ), 0.0, 1.0 ) );
  }
  alb = textureGrad( uStAlb, vec3( uv, fl ), gx, gy ).rgb;
  arm = textureGrad( uStArm, vec3( uv, fl ), gx, gy ).rgb;
  vec3 n = textureGrad( uStNor, vec3( uv, fl ), gx, gy ).xyz * 2.0 - 1.0;
  n.xy *= S.z;
  nW = normalize( T * n.x + B * n.y + Nw * n.z );
}
// The scan's light and shade around 1 (its mean is 1), mostly grey with a little of its own colour: what tints the paint.
vec3 stoneTint( vec3 alb, vec4 M ) {
  vec3 rel = alb / M.rgb;
  float l = dot( rel, vec3( 0.2126, 0.7152, 0.0722 ) );
  rel = mix( vec3( l ), rel, 0.18 );
  return clamp( mix( vec3( 1.0 ), rel, M.w ), 0.35, 1.8 );
}
`;

/** Vertex declarations and the line that fills them (after begin_vertex; works with and without instancing). */
export const STONE_VERT_PARS = 'attribute vec4 aStone;\nvarying vec4 vStone;\nvarying vec3 vStW, vStN;\n';
export const STONE_VERT = /* glsl */ `
  vStone = aStone;
  {
    vec4 sw = vec4( transformed, 1.0 ); vec3 sn = objectNormal;
    #ifdef USE_INSTANCING
      sw = instanceMatrix * sw;
      mat3 sim = mat3( instanceMatrix );
      sn = sim * ( sn / vec3( dot( sim[ 0 ], sim[ 0 ] ), dot( sim[ 1 ], sim[ 1 ] ), dot( sim[ 2 ], sim[ 2 ] ) ) );
    #endif
    vStW = ( modelMatrix * sw ).xyz; vStN = normalize( mat3( modelMatrix ) * sn );
  }
`;

/**
 * Dressed stone: boxes, brackets, roof slabs and parapets, laid in world space in a layer of the arrays (aStone.x, aStone.y its seed),
 * tinted with the vertex (or instance) colour. Roof tops take the tiles.
 */
export function dressedMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SU);
    sh.vertexShader = STONE_VERT_PARS + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + STONE_VERT);
    sh.fragmentShader = STONE_FRAG + sh.fragmentShader
      .replace('#include <map_fragment>', `vec3 sAlb, sNw, sArm; int sL;
        stoneAt( vStW, normalize( vStN ), vStone.x, vStone.y, sAlb, sNw, sArm, sL );`)
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor * stoneTint( sAlb, uStMean[ sL ] ) * mix( 1.0, sArm.r, 0.45 ) * 0.88;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( sArm.g * 1.05, 0.35, 1.0 );')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( sNw, 0.0 ) ).xyz );')
      .replace('#include <aomap_fragment>', '{ float sAo = mix( 1.0, sArm.r, 0.85 ); reflectedLight.indirectDiffuse *= sAo; reflectedLight.indirectSpecular *= sAo; }');
  };
  m.customProgramCacheKey = () => 'stone-dressed-v1';
  return m;
}

/**
 * The carved band (string courses, cornices, window hoods): instanced runs of the profile (trim.js), textured with the band strip.
 * A run's ends are mitred where it meets the next one round a corner (aStone.z, .w: the mitre of its start and end, tan of half the turn).
 */
export function bandMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SU);
    sh.vertexShader = 'attribute vec4 aStone;\nvarying vec2 vBand;\nvarying vec3 vBandT;\nvarying float vBandSeed;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float bLen = 1.0, bDep = 1.0;
        #ifdef USE_INSTANCING
          bLen = length( instanceMatrix[ 0 ].xyz ); bDep = length( instanceMatrix[ 2 ].xyz );
        #endif
        // mitre: the end of a run reaches as far past the corner as the profile stands out there
        transformed.x += ( uv.x < 0.5 ? - aStone.z : aStone.w ) * position.z * bDep / bLen;
        vBand = vec2( transformed.x * bLen / ${TRIM.size[0].toFixed(2)} + aStone.y * 5.0, uv.y );
        vBandSeed = aStone.y;
        vec3 bT = vec3( 1.0, 0.0, 0.0 );
        #ifdef USE_INSTANCING
          bT = mat3( instanceMatrix ) * bT;
        #endif
        vBandT = normalize( mat3( modelViewMatrix ) * bT );`);
    sh.fragmentShader = `uniform sampler2D uTrAlb, uTrNor, uTrArm;\nuniform vec4 uTrMean;\nvarying vec2 vBand;\nvarying vec3 vBandT;\nvarying float vBandSeed;\n` + sh.fragmentShader
      .replace('#include <map_fragment>', `vec3 tA = texture2D( uTrAlb, vBand ).rgb, tM = texture2D( uTrArm, vBand ).rgb;
        vec3 tRel = tA / uTrMean.rgb; float tL = dot( tRel, vec3( 0.2126, 0.7152, 0.0722 ) );
        tRel = clamp( mix( vec3( 1.0 ), mix( vec3( tL ), tRel, 0.3 ), uTrMean.w ), 0.2, 2.2 );`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor * tRel * mix( 1.0, tM.r, 0.5 ) * 0.9;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( tM.g * 1.05, 0.4, 1.0 );')
      .replace('#include <normal_fragment_maps>', `{
          vec3 bT = normalize( vBandT - normal * dot( normal, vBandT ) ), bB = cross( normal, bT );
          vec3 tn = texture2D( uTrNor, vBand ).xyz * 2.0 - 1.0;
          normal = normalize( bT * tn.x + bB * tn.y + normal * tn.z );
        }`)
      .replace('#include <aomap_fragment>', '{ float tAo = mix( 1.0, tM.r, 0.8 ); reflectedLight.indirectDiffuse *= tAo; reflectedLight.indirectSpecular *= tAo; }');
  };
  m.customProgramCacheKey = () => 'stone-band-v1';
  return m;
}
