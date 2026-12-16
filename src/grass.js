// Grass: Poly Haven's CC0 "grass_medium_01" (17 real clumps of blades in two levels of detail, their colour, a dry colour and the blades'
// cut-out), pulled out of its .blend (assets/grass).
// - Lawn: the ground under it is a texture rendered from those same clumps at start-up (looking straight down on a few hundred of them
//   over dark soil, tiled seamlessly), a green one and a dry one, blended across a lawn by a large noise: sun-scorched patches the way
//   Havana's lawns get them, and graded a little warm and dusty so the green sits with the setts and the asphalt. The open ground of the
//   old town takes the dry, dusty side of it.
// - Blades: round the camera, the clumps themselves stand on every lawn (deterministically scattered, dense near you, thinning out,
//   the full clumps close by and the lighter ones further off), each one in the same green-to-dry blend as the ground under it. Only the
//   4 m cells in the camera's view (with a margin for turning) are filled: what is behind or beside the camera is not drawn at all.
// - Motion: gusts roll across a lawn as waves, every clump leans and swings with them and its blade tips flutter (WIND, the trees' wind).
// - Physics: what walks or drives through the grass presses it down and aside (a trample map round the camera: where you, a car or a
//   bike passed, the blades are pushed away from it and flattened), and it springs slowly back up over a couple of seconds.
import * as THREE from 'three';
import { loadMesh } from './meshbin.js';
import { WIND } from './foliage.js';
import { wearTexture } from './surfaces.js';
import { wettable } from './atmosphere.js';

const LAWN_TILE = 2;                     // metres of lawn one repeat of the baked texture covers
const NEAR = 8, FAR = 26;                // full clumps out to NEAR m, the light ones out to FAR m
const STEP = 0.28;                       // the scatter grid (m)
const SPAN = Math.round(4 / STEP);       // clumps are made per cell of SPAN × SPAN scatter points (about 4 m) and kept while near
const CELL = SPAN * STEP;                 // the cell's true width (3.92 m): what a cell holds and where it is looked for must agree, or
                                         // the cells drift away from the camera the further it is from the middle of the map
// the clumps: name, weight, scale range; groups in grass.bin come in pairs (LOD0, LOD2) in this order
const KINDS = [['large_a', 1.2, 1.1, 1.5], ['large_b', 1.2, 1.1, 1.5], ['large_c', 1.2, 1.1, 1.5], ['mid_a', 1.5, 1, 1.4], ['mid_b', 1.5, 1, 1.4], ['mid_c', 1.5, 1, 1.4],
  ['small_a', 1.6, 1, 1.4], ['small_b', 1.6, 1, 1.4], ['tall_a', 0.9, 0.9, 1.3], ['tall_b', 0.9, 0.9, 1.3], ['tall_c', 0.9, 0.9, 1.3],
  ['tiny_a', 0.6, 1.2, 1.8], ['tiny_b', 0.4, 1.2, 1.8], ['tiny_c', 0.4, 1.2, 1.8], ['tiny_d', 0.5, 1.2, 1.8], ['tiny_e', 0.5, 1.2, 1.8], ['tiny_f', 0.5, 1.2, 1.8]];
const HEAVY = new Set([0, 1, 2, 3]); // clumps too heavy in full detail for a dense lawn: their light version even close up

let A = null;
/** Loads the grass meshes and textures (once). Await before building the city. */
export function loadGrassAssets() {
  if (loadGrassAssets.p) return loadGrassAssets.p;
  const L = new THREE.TextureLoader();
  const tex = (n, srgb) => L.loadAsync(`assets/grass/${n}`).then((t) => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; });
  return (loadGrassAssets.p = Promise.all([loadMesh('assets/grass/grass.bin'), tex('grass_diff.jpg', true), tex('grass_dry.jpg', true), tex('grass_alpha.jpg', false)])
    .then(([mesh, diff, dry, alpha]) => { A = { mesh, diff, dry, alpha }; return A; }));
}

// ---------------------------------------------------------------- the lawn's ground, rendered from the clumps
const LS = 1024;
const lawnTex = (srgb) => { const t = new THREE.DataTexture(new Uint8Array(LS * LS * 4).fill(90), LS, LS); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t; };
const LAWN = { green: lawnTex(true), dry: lawnTex(true), normal: lawnTex(false) };

/**
 * Renders the lawn textures (green and dry) looking straight down on a 2 m square of soil covered in the pack's clumps, each clump also
 * drawn again across the edges so the square tiles. Then a normal map from the green one's brightness. Call once, before the first frame.
 */
export function bakeLawn(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  cam.position.set(0, 5, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  const rt = new THREE.WebGLRenderTarget(LS, LS, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
  let s = 1970; const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const mats = [A.diff, A.dry].map((map) => {
    const m = new THREE.MeshBasicMaterial({ map, alphaMap: A.alpha, alphaTest: 0.45, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => { // darker towards the roots (the blades shade each other), a touch of variety per clump
      sh.vertexShader = 'varying float vH;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;');
      sh.fragmentShader = 'varying float vH;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix( 0.42, 1.12, smoothstep( 0.0, 0.16, vH ) );');
    };
    return m;
  });
  const soil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#364024' }));
  scene.add(soil);
  // the clumps, the same set for both colours
  const placed = [];
  for (let i = 0; i < 1900; i++) { // a thick sward: seen from straight above, thin blades only cover the soil when there are a great many
    const k = (rand() * KINDS.length) | 0, x = rand() * 2 - 1, z = rand() * 2 - 1, ry = rand() * 6.283, sc = (KINDS[k][2] + rand() * (KINDS[k][3] - KINDS[k][2])) * 1.8;
    for (const ox of [-2, 0, 2]) for (const oz of [-2, 0, 2]) if (Math.abs(x + ox) < 1.3 && Math.abs(z + oz) < 1.3) placed.push([k, x + ox, z + oz, ry, sc]);
  }
  const parts = A.mesh.parts, out = [];
  const meshes = placed.map(([k, x, z, ry, sc]) => { const m = new THREE.Mesh(parts[k * 2 + 1], mats[0]); m.position.set(x, 0.002, z); m.rotation.y = ry; m.scale.setScalar(sc); scene.add(m); return m; });
  const was = renderer.getRenderTarget(), wasColor = renderer.getClearColor(new THREE.Color()), wasAlpha = renderer.getClearAlpha();
  for (const [which, mat] of [['green', mats[0]], ['dry', mats[1]]]) {
    for (const m of meshes) m.material = mat;
    soil.material.color.set(which === 'green' ? '#364024' : '#5e5036');
    renderer.setRenderTarget(rt); renderer.setClearColor('#364024', 1); renderer.clear(); renderer.render(scene, cam);
    const px = new Uint8Array(LS * LS * 4); renderer.readRenderTargetPixels(rt, 0, 0, LS, LS, px);
    LAWN[which].image.data.set(px); LAWN[which].needsUpdate = true; out.push(px);
  }
  renderer.setRenderTarget(was); renderer.setClearColor(wasColor, wasAlpha);
  rt.dispose(); for (const m of mats) m.dispose(); soil.geometry.dispose(); soil.material.dispose();
  // the normal map: the green lawn's brightness as height (blades up, soil down), softened once
  const g = out[0], h = new Float32Array(LS * LS), n = LAWN.normal.image.data;
  for (let i = 0; i < LS * LS; i++) h[i] = (g[i * 4] * 0.3 + g[i * 4 + 1] * 0.6 + g[i * 4 + 2] * 0.1) / 255;
  for (let y = 0; y < LS; y++) for (let x = 0; x < LS; x++) {
    const at = (xx, yy) => h[((yy + LS) % LS) * LS + ((xx + LS) % LS)];
    const gx = (at(x + 1, y) - at(x - 1, y)) * 3, gy = (at(x, y + 1) - at(x, y - 1)) * 3, l = Math.hypot(gx, gy, 1), i = (y * LS + x) * 4;
    n[i] = (0.5 - 0.5 * gx / l) * 255; n[i + 1] = (0.5 - 0.5 * gy / l) * 255; n[i + 2] = (0.5 + 0.5 / l) * 255; n[i + 3] = 255;
  }
  LAWN.normal.needsUpdate = true;
}

// how dry the grass is at a world point (shared by the ground and the blades, so a clump matches the lawn under it)
const DRY_GLSL = /* glsl */ `
uniform sampler2D uDryMap;
uniform float uDryBase;
float grassDry( vec2 w ) {
  float n = texture2D( uDryMap, w * 0.019 ).r * 0.65 + texture2D( uDryMap, w * 0.071 + 0.3 ).b * 0.35;
  return clamp( uDryBase + smoothstep( 0.45, 0.8, n ) * 0.8, 0.0, 1.0 );
}
vec3 grassGrade( vec3 c ) { // a little warm and dusty: the green sits with the setts and the asphalt in the Havana sun
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  return mix( c, vec3( l ) * vec3( 1.12, 1.04, 0.86 ), 0.18 );
}
`;

const lawnMats = {};
/** The lawn (`dusty`: the open ground of the old town: mostly dry, sparser). World-mapped, so any geometry will do; wet in the rain. */
export function lawnMaterial(dusty = false) {
  const key = dusty ? 'dusty' : 'lawn';
  if (lawnMats[key]) return lawnMats[key];
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  wettable(m, 0.15);
  const wet = m.onBeforeCompile, wetKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    wet.call(this, sh, r);
    sh.uniforms.uLawnG = { value: LAWN.green }; sh.uniforms.uLawnD = { value: LAWN.dry }; sh.uniforms.uLawnN = { value: LAWN.normal };
    sh.uniforms.uDryMap = { value: wearTexture() }; sh.uniforms.uDryBase = { value: dusty ? 0.55 : 0.08 };
    sh.fragmentShader = 'uniform sampler2D uLawnG, uLawnD, uLawnN;\n' + DRY_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */ `
        vec2 luv = vWetW.xz / ${LAWN_TILE.toFixed(1)};
        float dry = grassDry( vWetW.xz );
        vec3 lawn = mix( texture2D( uLawnG, luv ).rgb, texture2D( uLawnD, luv + 0.37 ).rgb, dry );
        lawn *= 0.85 + 0.3 * texture2D( uDryMap, vWetW.xz * 0.043 + 0.6 ).g;          // mown and unmown stripes of shade
        ${dusty ? 'lawn = mix( lawn, vec3( 0.36, 0.31, 0.22 ), 0.35 * smoothstep( 0.6, 0.9, dry ) );' : ''}
        // the edge of a raised lawn is the soil it grows in, not the grass smeared down the side
        float lSide = 1.0 - smoothstep( 0.5, 0.8, abs( normalize( cross( dFdx( vWetW ), dFdy( vWetW ) ) ).y ) );
        lawn = mix( lawn, vec3( 0.12, 0.1, 0.07 ) * ( 0.75 + 0.5 * texture2D( uLawnN, vWetW.xy * 3.0 + vWetW.zy * 3.0 ).r ), lSide );
        diffuseColor.rgb = grassGrade( lawn );`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        { vec3 T = normalize( ( viewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz ), B = normalize( ( viewMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xyz );
          vec3 mapN = texture2D( uLawnN, luv ).xyz * 2.0 - 1.0; mapN.xy *= 0.8; normal = normalize( mat3( T, B, normal ) * mapN ); }`);
  };
  m.customProgramCacheKey = function () { return `lawn-v1-${key}|${wetKey.call(this)}`; };
  return (lawnMats[key] = m);
}

// ---------------------------------------------------------------- the blades
const TR = 128, TRC = 0.5; // the trample map: 128 × 128 cells of half a metre, wrapped round the world (it follows the camera)
const trample = new THREE.DataTexture(new Uint8Array(TR * TR * 4), TR, TR);
for (let i = 0; i < TR * TR; i++) { trample.image.data[i * 4] = 128; trample.image.data[i * 4 + 1] = 128; }
trample.wrapS = trample.wrapT = THREE.RepeatWrapping; trample.magFilter = THREE.LinearFilter; trample.minFilter = THREE.LinearFilter; trample.needsUpdate = true;
const amount = new Float32Array(TR * TR), pdx = new Float32Array(TR * TR), pdz = new Float32Array(TR * TR);

const BLADE_VERTEX = /* glsl */ `
{
  #ifdef USE_INSTANCING
    vec3 gP = instanceMatrix[ 3 ].xyz; mat3 gM = mat3( instanceMatrix );
  #else
    vec3 gP = vec3( 0.0 ); mat3 gM = mat3( 1.0 );
  #endif
  float gS2 = max( dot( gM[ 0 ], gM[ 0 ] ), 1e-6 ), gS = sqrt( gS2 );
  vec3 gW = gP + gM * position;                                    // this vertex in the world
  float gH = clamp( position.y / 0.16, 0.0, 2.0 ), gBend = min( gH * gH, 1.5 ); // tips move, roots stay
  // wind: gusts rolling across the lawn as waves, the clump leaning and swinging with them, the tips fluttering
  float gT = uWind.y;
  float gWave = sin( dot( gW.xz, uWind.zw ) * 0.55 - gT * 2.6 ) * 0.5 + 0.5;
  float gGust = uWind.x * ( 0.35 + 0.65 * gWave ) * ( 0.75 + 0.25 * sin( gT * 0.37 + gW.x * 0.05 ) );
  vec2 gD = uWind.zw * gGust * 0.07 + vec2( sin( gT * 5.3 + gW.x * 7.1 + gW.z * 3.3 ), cos( gT * 4.7 + gW.z * 6.3 ) ) * 0.012 * ( 0.4 + uWind.x );
  // trampled: pushed away from what passed and pressed down, springing back over a couple of seconds
  vec4 gTr = texture2D( uTrample, gW.xz / ${(TR * TRC).toFixed(1)} );
  float gA = gTr.b;
  gD += ( gTr.rg * 2.0 - 1.0 ) * gA * 0.18;
  vec3 gDisp = vec3( gD.x, 0.0, gD.y ) * gBend * gS;
  gDisp.y = - position.y * gS * ( 0.72 * gA ) - dot( gD, gD ) * 0.4 * gBend;
  transformed += transpose( gM ) * gDisp / gS2;
  vGrassW = gW;
}
`;

let bladeMat = null;
function bladeMaterial() {
  if (bladeMat) return bladeMat;
  const m = new THREE.MeshStandardMaterial({ map: A.diff, alphaMap: A.alpha, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.82 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uWind: WIND, uTrample: { value: trample }, uDryMap: { value: wearTexture() }, uDryBase: { value: 0.08 }, uDryCol: { value: A.dry } });
    sh.vertexShader = 'uniform vec4 uWind;\nuniform sampler2D uTrample;\nvarying vec3 vGrassW;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${BLADE_VERTEX}`);
    sh.fragmentShader = 'uniform sampler2D uDryCol;\nvarying vec3 vGrassW;\n' + DRY_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */ `
        vec4 gG = texture2D( map, vMapUv ), gDr = texture2D( uDryCol, vMapUv );
        diffuseColor.rgb *= grassGrade( mix( gG.rgb, gDr.rgb, grassDry( vGrassW.xz ) ) );`)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '// (both sides of a blade lit alike)') +
        '\nnormal = normalize( mix( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz, 0.55 ) ); // a lawn is lit like the ground it covers')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[ 0 ].color * pow( saturate( dot( - geometryViewDir, directionalLights[ 0 ].direction ) ), 3.0 ) * 0.35;
        #endif`);
  };
  m.customProgramCacheKey = () => 'grass-blades-v1';
  return (bladeMat = m);
}

/**
 * The grass field round the camera. `lawns`: oriented rectangles { cx, cz, hx, hz, a, y } of lawn; `ground(x, z)`: the open ground's
 * height where grass may grow there (or null), `blocked(x, z)`: something solid stands there. update(dt, cam, pushers) each frame,
 * `pushers`: [x, z, radius] of what walks or drives through.
 */
export function grassField(scene, lawns, { ground = () => null, blocked = () => false } = {}) {
  const mat = bladeMaterial(), parts = A.mesh.parts, meshes = [];
  const CAP = [4200, 3600]; // per kind and level: room enough for the densest lawn
  for (let k = 0; k < KINDS.length; k++) meshes.push([0, 1].map((lod) => {
    const m = new THREE.InstancedMesh(parts[k * 2 + lod], mat, Math.round(CAP[lod] * KINDS[k][1] / 10) + 40);
    m.count = 0; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.name = 'grass'; scene.add(m); return m;
  }));
  // lawns in a 32 m grid, so a point finds its lawn fast
  const LG = 32, lawnGrid = new Map(), lk = (x, z) => x * 65536 + z;
  const addLawn = (L) => {
    L.c = Math.cos(L.a); L.s = Math.sin(L.a); const r = Math.hypot(L.hx, L.hz);
    for (let x = Math.floor((L.cx - r) / LG); x <= Math.floor((L.cx + r) / LG); x++) for (let z = Math.floor((L.cz - r) / LG); z <= Math.floor((L.cz + r) / LG); z++) {
      const k = lk(x, z); let l = lawnGrid.get(k); if (!l) lawnGrid.set(k, (l = [])); l.push(L);
    }
  };
  for (const L of lawns) addLawn(L);
  const lawnAt = (x, z) => {
    const l = lawnGrid.get(lk(Math.floor(x / LG), Math.floor(z / LG))); if (!l) return null;
    for (const L of l) { const dx = x - L.cx, dz = z - L.cz, lx = dx * L.c - dz * L.s, lz = dx * L.s + dz * L.c; if (Math.abs(lx) < L.hx - 0.1 && Math.abs(lz) < L.hz - 0.1) return L; }
    return null;
  };
  // the clumps of a 4 m cell: [x, y, z, kind, turn, scale, keep] (keep 0..1: how far out it is still drawn), made once while near
  const cells = new Map(), hash = (a, b) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const total = KINDS.reduce((s, k) => s + k[1], 0);
  const cellOf = (cx, cz) => {
    const key = lk(cx, cz); let c = cells.get(key); if (c) return c;
    c = [];
    const n = SPAN;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const gx = cx * n + i, gz = cz * n + j, x = (gx + 0.15 + hash(gx, gz) * 0.7) * STEP, z = (gz + 0.15 + hash(gz + 9, gx - 3) * 0.7) * STEP;
      const L = lawnAt(x, z); let y = L ? L.y : ground(x, z), sparse = L ? 1 : 0.3;
      if (y === null || y === undefined || blocked(x, z)) continue;
      if (hash(gx * 3 + 1, gz * 5 + 2) > sparse) continue;
      let pick = hash(gx + 17, gz + 31) * total, kind = 0; for (let k = 0; k < KINDS.length; k++) { pick -= KINDS[k][1]; if (pick <= 0) { kind = k; break; } }
      const K = KINDS[kind];
      c.push([x, y, z, kind, hash(gx - 7, gz + 11) * 6.283, (K[2] + hash(gx + 5, gz + 5) * (K[3] - K[2])) * 1.35, hash(gx + 41, gz - 19)]); // (a little taller than the scan's: an unmown city lawn)
    }
    c.cx = cx; c.cz = cz; c.y0 = Infinity; c.y1 = -Infinity;
    for (const e of c) { if (e[1] < c.y0) c.y0 = e[1]; if (e[1] > c.y1) c.y1 = e[1]; }
    cells.set(key, c); return c;
  };
  // Only the cells the camera can see are filled: a cell's box (its 4 m square, from its lowest clump to its highest plus the blades) is
  // tested against the camera's view, widened by VIEW_PAD on every side so that a quick turn does not show bare lawn before the next
  // rebuild, which a turn of TURN or more brings on at once. Behind the camera, nothing is drawn.
  const VIEW_PAD = THREE.MathUtils.degToRad(10), TURN = Math.cos(THREE.MathUtils.degToRad(8)), BOX_PAD = 2, BLADE_H = 1.2;
  const view = new THREE.Frustum(), viewCam = new THREE.PerspectiveCamera(), PV = new THREE.Matrix4(), INV = new THREE.Matrix4(), box = new THREE.Box3(), fwd = new THREE.Vector3(), lastFwd = new THREE.Vector3();
  let lastFov = 0, lastAspect = 0;
  /** Sets `view` to the camera's view widened by VIEW_PAD each way; false when the camera is not a perspective one (then nothing is culled). */
  const setView = (cam) => {
    if (!cam.isPerspectiveCamera) return false;
    const v = THREE.MathUtils.degToRad(cam.fov) / 2, h = Math.atan(Math.tan(v) * cam.aspect);
    const v2 = Math.min(v + VIEW_PAD, 1.45), h2 = Math.min(h + VIEW_PAD, 1.45);
    viewCam.fov = THREE.MathUtils.radToDeg(v2 * 2); viewCam.aspect = Math.tan(h2) / Math.tan(v2);
    viewCam.near = 0.05; viewCam.far = far + CELL * 2; viewCam.updateProjectionMatrix();
    view.setFromProjectionMatrix(PV.multiplyMatrices(viewCam.projectionMatrix, INV.copy(cam.matrixWorld).invert()));
    return true;
  };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  let lastX = 1e9, lastZ = 1e9, timer = 0, far = FAR, trT = 0;
  const api = {
    trample, // (for inspection: R, G the push direction, B how pressed down)
    /** Another lawn (a building's court added after the city): { cx, cz, hx, hz, a, y }. */
    addLawn(L) { addLawn(L); cells.clear(); lastX = 1e9; },
    /** How far the blades reach (the graphics level: Low keeps them close). */
    setRange(r) { far = r; lastX = 1e9; },
    update(dt, cam, pushers = []) {
      const px = cam.position.x, pz = cam.position.z;
      // where the clumps are drawn: rebuilt when the camera has moved half a metre, turned TURN, zoomed, or every half second
      timer -= dt;
      cam.updateMatrixWorld(); cam.getWorldDirection(fwd);
      if (Math.hypot(px - lastX, pz - lastZ) > 0.5 || timer <= 0 || fwd.dot(lastFwd) < TURN || cam.fov !== lastFov || cam.aspect !== lastAspect) {
        timer = 0.5; lastX = px; lastZ = pz; lastFwd.copy(fwd); lastFov = cam.fov; lastAspect = cam.aspect;
        for (const row of meshes) for (const m of row) m.count = 0;
        const R = Math.ceil(far / CELL), cull = setView(cam);
        for (let cx = Math.floor(px / CELL) - R; cx <= Math.floor(px / CELL) + R; cx++) for (let cz = Math.floor(pz / CELL) - R; cz <= Math.floor(pz / CELL) + R; cz++) {
          const ccx = (cx + 0.5) * CELL - px, ccz = (cz + 0.5) * CELL - pz; if (ccx * ccx + ccz * ccz > (far + CELL) ** 2) continue;
          const cell = cellOf(cx, cz); if (!cell.length) continue;
          if (cull && !view.intersectsBox(box.set(V.set(cx * CELL - BOX_PAD, cell.y0 - BOX_PAD, cz * CELL - BOX_PAD), S.set((cx + 1) * CELL + BOX_PAD, cell.y1 + BLADE_H + BOX_PAD, (cz + 1) * CELL + BOX_PAD)))) continue;
          for (const [x, y, z, kind, ry, sc, keep] of cell) {
            const d = Math.hypot(x - px, z - pz); if (d > far) continue;
            const near = d < NEAR;
            if (!near && keep > 0.12) continue; // thinner further out
            const lod = near && !HEAVY.has(kind) ? 0 : 1, m = meshes[kind][lod];
            if (m.count >= m.instanceMatrix.count) continue;
            const fade = Math.min(1, (far - d) / 3); // grows in at the edge instead of popping
            m.setMatrixAt(m.count++, M.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), S.set(sc, sc * fade, sc)));
          }
        }
        for (const row of meshes) for (const m of row) { // (only the copies in use go to the graphics card, not the whole buffer)
          const im = m.instanceMatrix; im.clearUpdateRanges(); if (m.count) { im.addUpdateRange(0, m.count * 16); im.needsUpdate = true; }
        }
        for (const [key, c] of cells) if (Math.abs((c.cx + 0.5) * CELL - px) > far + 40 || Math.abs((c.cz + 0.5) * CELL - pz) > far + 40) cells.delete(key); // forget the far ones
      }
      // the trample map: everything springs back (about two seconds), then what is in the grass now presses it down again
      if ((trT += dt) >= 1 / 30) {
        const k = Math.exp(-trT / 1.6); trT = 0;
        for (let i = 0; i < amount.length; i++) amount[i] *= k;
        for (const [x, z, r] of pushers) {
          const c0 = Math.floor((x - r) / TRC), c1 = Math.floor((x + r) / TRC), r0 = Math.floor((z - r) / TRC), r1 = Math.floor((z + r) / TRC);
          for (let cx = c0; cx <= c1; cx++) for (let cz = r0; cz <= r1; cz++) {
            const wx = (cx + 0.5) * TRC, wz = (cz + 0.5) * TRC, dx = wx - x, dz = wz - z, d = Math.hypot(dx, dz); if (d > r) continue;
            const i = (((cz % TR) + TR) % TR) * TR + (((cx % TR) + TR) % TR), a = Math.min(1, (1 - d / r) * 1.6);
            if (a > amount[i]) { amount[i] = a; pdx[i] = d > 0.01 ? dx / d : 0; pdz[i] = d > 0.01 ? dz / d : 0; }
          }
        }
        const D = trample.image.data;
        for (let i = 0; i < amount.length; i++) { D[i * 4] = 128 + pdx[i] * 127; D[i * 4 + 1] = 128 + pdz[i] * 127; D[i * 4 + 2] = amount[i] * 255; }
        trample.needsUpdate = true;
      }
    },
  };
  return api;
}
