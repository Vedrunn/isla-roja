// Cascaded shadow maps for the sun (three.js CSM addon): sharp shadows at the player's feet and shadows out to a couple of hundred metres,
// instead of one 110 m box. The sun light itself (main.js) is switched off while the cascades are on; each cascade is a directional light of the
// sun's colour and strength, and every lit material is told which cascade a pixel falls in.
//
// Three things the stock addon leaves to the game:
// - Materials. CSM swaps the lights chunks for every shader, so every lit material has to be set up for it, or it would get every cascade's light
//   at full strength. setupMaterial() would overwrite the hooks some materials already have (the tinted facades, the terrain, the people), so the
//   patch here wraps them instead and keeps each program's cache key apart. Materials are patched the first time they are drawn (a hook on
//   Mesh.prototype.onBeforeRender, before the program is chosen), which also covers cars, people and wrecks made later.
// - Stability. The cascades are snapped to whole texels by the addon; the sun's direction is moved in small steps (not every frame), so
//   shadow edges do not crawl as the clock turns.
// - Cost. The far cascades draw only big casters (layer BIG: buildings, walls, trees, large props), so traffic and people are drawn into the
//   near cascades only. The city's instanced details (lamps, poles, trees, benches...) are each one mesh spread over the whole city, which every
//   cascade would draw in full: they get shadow-only copies cut into 100 m tiles (layer SHADOW, which the main camera does not see), so a
//   cascade draws only the tiles it covers. The originals still draw the picture, in one call each.
import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { freeze } from './statics.js';

export const BIG = 5;                // layer for casters drawn into the far cascades
export const SHADOW = 6;             // layer for shadow-only copies (drawn by the shadow cameras, never by the main camera)
const BIG_RADIUS = 3.5;              // metres: a caster at least this big counts as BIG
const SPREAD = 250, TILE = 100;      // instanced meshes wider than SPREAD metres get shadow copies in TILE-metre tiles
const STEP = THREE.MathUtils.degToRad(0.15); // the sun's direction is moved when it has turned this far
const TURNED = Math.cos(THREE.MathUtils.degToRad(2)); // a far cascade kept from an earlier frame is drawn again once the camera has turned this far
const MIN_SUN_Y = 0.12;              // the shadow light stays ~7° above the horizon (long evening shadows, but inside the cascades)
const LIGHT_FAR = 900, MARGIN = 260; // light-space depth range, and how far behind a cascade casters are looked for (tall buildings, low sun)
const DEPTH_BIAS = 0.035;            // metres, turned into the shadow camera's normalised depth

// per graphics level: the number of cascades, map size, and where each cascade ends (metres from the camera)
export const SHADOW_LEVELS = {
  medium: { cascades: 3, size: 1024, splits: [18, 60, 170], near: 2 },
  high: { cascades: 4, size: 2048, splits: [14, 40, 110, 260], near: 2 },
  ultra: { cascades: 4, size: 3072, splits: [12, 36, 110, 320], near: 3 },
};

// Shadow distance (the cascades' reach, as a share of the level's) and how often the two far cascades are redrawn: every Nth frame, for the
// second-to-last and the last (the performance settings; 'normal' is what the game always did).
export const SHADOW_DIST = { full: 1, mid: 0.75, near: 0.5 };
export const RATES = { normal: [2, 3], reduced: [3, 4], minimal: [4, 6] };

// How far from the camera something out of view can still throw a shadow into it: the cascades' reach and a margin for tall buildings and a
// low sun (0 with the cascades off). herobuildings.js draws its out-of-view copies that close as shadow-only boxes.
let REACH = 0;
export const shadowReach = () => REACH;

// Which cascades a caster can be in. A cascade's map is a box in the light's own frame: what lies wholly beside it leaves no trace in it. three.js
// leaves such a mesh out by itself, but an instanced mesh is drawn whole, so every building in view (hundreds of metres of street) was drawn into
// the maps of the nearest 14 and 40 metres as well. Whoever fills an instanced mesh copy by copy puts the copies in the order of `cascadeOf` (the
// first map each can be in, CASCADES.n: none) and says how many the maps up to each one take (`shadowRuns`): each map draws that many. Same picture.
const PAD = 2;                       // metres: the soft edge's samples and the normal offset reach a little past the box
export const CASCADES = { n: 0, box: [] };
export function cascadeOf(x, y, z, r) {
  const n = CASCADES.n;
  for (let i = 0; i < n; i++) {
    const b = CASCADES.box[i], dx = x - b.px, dy = y - b.py, dz = z - b.pz, R = r + PAD;
    if (Math.abs(dx * b.xx + dy * b.xy + dz * b.xz) < b.half + R && Math.abs(dx * b.yx + dy * b.yy + dz * b.yz) < b.half + R) return i;
  }
  return n;
}
const RUNS = new Map(); // instanced mesh -> how many of its copies the first, second... cascade draws (an array the mesh's owner keeps up to date)
export const shadowRuns = (mesh, counts) => RUNS.set(mesh, counts);

// The street lamps' point lights (daynight.js: five, reaching 30 m) were lit into every pixel of every lit material, by day too (at zero
// strength) and far beyond their reach. A light that does not reach a pixel has a colour of exactly zero there, and RE_Direct adds
// nothing for it; it is skipped instead. Same picture, a sliver of the work. Applied to whichever lights chunk is in use (the stock one,
// or the CSM addon's, which it installs when the cascades are made).
export function skipDarkPointLights() {
  const C = THREE.ShaderChunk, src = C.lights_fragment_begin;
  if (src.includes('/* dark point lights skipped */')) return;
  const at = src.indexOf('NUM_POINT_LIGHTS > 0'), end = src.indexOf('#pragma unroll_loop_end', at);
  if (at < 0 || end < 0) return;
  const loop = src.slice(at, end), call = 'RE_Direct( directLight,';
  if (loop.split(call).length !== 2) return; // not the chunk this was written for: leave it alone
  C.lights_fragment_begin = '/* dark point lights skipped */\n' + src.slice(0, at) + loop.replace(call, 'if ( directLight.visible ) ' + call) + src.slice(end);
}
skipDarkPointLights();

// Two savings on the sun's light, for the same picture.
// - Where a pixel falls in each cascade's map was worked out at every corner of every triangle and carried across it (sixteen numbers, the
//   most of what a corner carries, for the millions of corners in view), though a pixel is only ever in one cascade or two. A
//   MeshStandardMaterial's pixels know their own place and normal: they work it out themselves, for the cascades they are in.
// - A face turned away from the sun gets none of it, and neither does one in full shadow: the map is not read for the first, and the light
//   not worked out for either. (Not where the light comes through or round: the people's shader, LIT_ROUND, see patch().)
{
  const C = THREE.ShaderChunk, swap = (k, a, b) => { if (!C[k].includes(a)) throw new Error('shadows: three.js has changed its ' + k); C[k] = C[k].replace(a, b); };
  swap('shadowmap_pars_vertex', 'varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];', `#ifndef STANDARD
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		#elif defined( FLAT_SHADED )
		varying vec3 vSunN;
		#endif`);
  const from = C.shadowmap_vertex.indexOf('#pragma unroll_loop_start'), end = '#pragma unroll_loop_end', to = C.shadowmap_vertex.indexOf(end) + end.length, loop = C.shadowmap_vertex.slice(from, to);
  if (!loop.includes('vDirectionalShadowCoord')) throw new Error('shadows: three.js has changed its shadowmap_vertex');
  C.shadowmap_vertex = C.shadowmap_vertex.replace(loop, `#ifndef STANDARD
		${loop}
		#elif defined( FLAT_SHADED )
		vSunN = shadowWorldNormal;
		#endif`);
  swap('shadowmap_pars_fragment', 'varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];', `#ifndef STANDARD
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		#else
		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
		#ifdef FLAT_SHADED
		varying vec3 vSunN;
		#define SUN_N vSunN
		#else
		#define SUN_N ( transpose( mat3( viewMatrix ) ) * vNormal )
		#endif
		#endif`);
}
function leanSun() {
  const C = THREE.ShaderChunk, mark = '/* lean sun */'; let s = C.lights_fragment_begin;
  if (s.includes(mark)) return;
  const at = 'IncidentLight directLight;', coord = /vDirectionalShadowCoord\[ i \]/g, cascade = 'if( linearDepth >= csmx && ( linearDepth < csmy || UNROLLED_LOOP_INDEX == CSM_CASCADES - 1 ) ) {', call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  if (!s.includes(at) || !coord.test(s)) return; // not the chunk this was written for: leave it alone
  s = s.replace(at, `${at} ${mark}
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	#ifdef STANDARD
		vec3 sunP = - transpose( mat3( viewMatrix ) ) * ( vViewPosition + viewMatrix[ 3 ].xyz ), sunN = SUN_N;
		#define SUN_COORD( M ) ( M * vec4( sunP + sunN * directionalLightShadow.shadowNormalBias, 1.0 ) )
	#endif
	#if defined( STANDARD ) && ! defined( LIT_ROUND )
		#define SUN_FACED ( dot( geometryNormal, directLight.direction ) > 0.0 || dot( geometryClearcoatNormal, directLight.direction ) > 0.0 )
	#else
		#define SUN_FACED true
	#endif
#endif`).replace(coord, `
	#ifdef STANDARD
		SUN_COORD( directionalShadowMatrix[ i ] )
	#else
		vDirectionalShadowCoord[ i ]
	#endif
	`);
  const i = s.indexOf(cascade); // (the blended cascades: what the game uses)
  if (i > 0) { const j = s.indexOf(call, i); s = s.slice(0, i) + cascade.replace('if( ', 'if( SUN_FACED && ') + s.slice(i + cascade.length, j) + 'if ( any( greaterThan( directLight.color, vec3( 0.0 ) ) ) ) ' + s.slice(j); }
  C.lights_fragment_begin = s;
}
leanSun();

// The sun's maps are read by the graphics card's own depth comparison. three.js (r170) keeps a shadow map as a depth packed into the colours of an
// RGBA picture, and its soft filter read 16 of them for every pixel, unpacked each one and compared it. Those 16 are weighted (1 - f, 1, 1, f) / 3
// across and down, which is exactly four bilinear samples of a depth texture that compares as it filters: the same soft edge (to the filter's
// 1/256 of a texel), a quarter of the reads. And with the depth itself kept, the casters need no colour: the maps are drawn with the colour
// switched off, so that a caster's pixels cost nothing but their depth.
{
  const C = THREE.ShaderChunk, sampler = 'uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];', at = 'float getShadow( sampler2D shadowMap,';
  if (!C.shadowmap_pars_fragment.includes(sampler) || !C.shadowmap_pars_fragment.includes(at)) throw new Error('shadows: three.js has changed its shadow shader');
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(sampler, sampler.replace('sampler2D', 'sampler2DShadow')).replace(at, `float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		shadowCoord.xyz /= shadowCoord.w;
		shadowCoord.z += shadowBias;
		if ( shadowCoord.x < 0.0 || shadowCoord.x > 1.0 || shadowCoord.y < 0.0 || shadowCoord.y > 1.0 || shadowCoord.z > 1.0 ) return 1.0;
		vec2 u = shadowCoord.xy * shadowMapSize + 0.5, f = fract( u ), c = floor( u ) - 0.5, w0 = 2.0 - f, w1 = 1.0 + f;
		vec2 p0 = ( c - 1.0 + 1.0 / w0 ) / shadowMapSize, p1 = ( c + 1.0 + f / w1 ) / shadowMapSize;
		float z = shadowCoord.z;
		float shadow = ( w0.y * ( w0.x * textureLod( shadowMap, vec3( p0, z ), 0.0 ) + w1.x * textureLod( shadowMap, vec3( p1.x, p0.y, z ), 0.0 ) )
			+ w1.y * ( w0.x * textureLod( shadowMap, vec3( p0.x, p1.y, z ), 0.0 ) + w1.x * textureLod( shadowMap, vec3( p1, z ), 0.0 ) ) ) / 9.0;
		return mix( 1.0, shadow, shadowIntensity );
	}
	` + at);
}
/** What a pass that reads the sun's maps holds until it is given one (volumetric.js): three.js puts a plain texture where there is none, and a shader that compares depths may not read that. */
export const NO_MAP = Object.assign(new THREE.DepthTexture(1, 1, THREE.UnsignedIntType), { compareFunction: THREE.LessEqualCompare, name: 'no sun map', needsUpdate: true });
/** Gives a directional light its map: a depth texture, and the target it is drawn through (its colour, which WebGL's three.js wants, is one byte a texel and never written). */
function depthMap(l, r) {
  const s = l.shadow, w = s.mapSize.x, h = s.mapSize.y; let d = l.userData.depthMap;
  if (d && s.map === d.read && d.draw.width === w && d.draw.height === h) return d;
  s.map?.dispose();
  const t = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); t.compareFunction = THREE.LessEqualCompare; t.minFilter = t.magFilter = THREE.LinearFilter; t.name = 'sun depth';
  const draw = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: t });
  // (three.js hands the shaders `shadow.map.texture`: between the drawings that is the depth)
  d = l.userData.depthMap = { draw, read: { texture: t, dispose() { draw.dispose(); t.dispose(); } } };
  s.map = d.read; s.camera.updateProjectionMatrix();
  // (a far cascade is not drawn every frame: until it is, its new map must be there and hold no shadow. The graphics card refuses to draw anything that reads a depth map which is not there yet: the town was missing from that frame)
  const was = r.getRenderTarget(), f = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(); r.setRenderTarget(draw); r.clear(false, true, false); r.setRenderTarget(was, f, mip);
  return d;
}
let DEPTH_ONLY = false;
// three.js draws every caster with one depth material. The people (skinned) and the instanced meshes need another program of it than the plain ones, so it was worked
// out again which, a long key of text put together and looked up, each time one kind followed the other: each kind has one of its own. (Not where three.js makes a copy
// for the material itself: cut-outs, displacement, clipping.)
const plain = (m) => !(m.alphaTest > 0 || m.displacementMap || m.clippingPlanes?.length);
for (const C of [THREE.InstancedMesh, THREE.SkinnedMesh]) {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), own = new WeakMap();
  Object.defineProperty(C.prototype, 'customDepthMaterial', { configurable: true,
    get() { const o = own.get(this); if (o) return o; const m = this.material; return m && (Array.isArray(m) ? m.every(plain) : plain(m)) ? depth : undefined; },
    set(m) { if (m) own.set(this, m); else own.delete(this); } });
}
const beforeShadow = THREE.Mesh.prototype.onBeforeShadow;
THREE.Mesh.prototype.onBeforeShadow = function (r, o, c, sc, g, depthMaterial, group) { depthMaterial.colorWrite = !DEPTH_ONLY; beforeShadow.call(this, r, o, c, sc, g, depthMaterial, group); };

const LIT = (m) => m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial;
const DEFAULT_KEY = THREE.Material.prototype.customProgramCacheKey;
const V = new THREE.Vector3(), M = new THREE.Matrix4(), LOOK = new THREE.Vector3(), ORIGIN = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

let OWN = null; const HOOKED = new WeakSet(), NONE = [];
/** Has the renderer draw the sun's maps the way the shaders above read them, with the cascades (`own`: the Shadows they belong to) or without: every lit shader reads a depth now, whatever the sun is. */
export function sunMaps(renderer, own = null) {
  OWN = own; if (HOOKED.has(renderer.shadowMap)) return; HOOKED.add(renderer.shadowMap);
  // three.js picks shadow casters by the MAIN camera's layers, so each light's map is rendered on its own with the main camera's layers set
  // from that light's userData.layers (a mask, or minus the bits to add to the camera's own), then put back
  const map = renderer.shadowMap, render = map.render.bind(map), one = [];
  map.render = (lights, scene, cam) => {
    if (!map.enabled || !lights.length) return render(lights, scene, cam);
    const swapped = OWN ? OWN.oneDraw() : NONE; // (multi-material casters: one draw each while the shadows are drawn, see oneMaterial)
    const mask = cam.layers.mask;
    try {
      for (const l of lights) {
        one[0] = l; const v = l.userData.layers, s = l.shadow; cam.layers.mask = v === undefined ? mask : v < 0 ? mask | -v : v;
        const due = map.autoUpdate && (s.autoUpdate || s.needsUpdate), depth = l.isDirectionalLight && (due || !s.map) ? depthMap(l, renderer) : null;
        const i = s.autoUpdate && OWN?.runs ? l.userData.cascade : undefined, cut = i === undefined ? null : OWN.cutRuns(i);
        if (depth) { s.map = depth.draw; DEPTH_ONLY = true; }
        try { render(one, scene, cam); } finally {
          if (depth) { s.map = depth.read; DEPTH_ONLY = false; }
          if (cut) for (let k = 0; k < cut.length; k += 3) { cut[k].count = cut[k + 1]; cut[k].visible = cut[k + 2]; }
        }
      }
    } finally { cam.layers.mask = mask; for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1]; swapped.length = 0; }
  };
}

export class Shadows {
  constructor(renderer, scene, camera, sun) {
    Object.assign(this, { r: renderer, scene, camera, sun });
    this.csm = null; this.level = null; this.dir = new THREE.Vector3(-0.5, -0.77, -0.38).normalize();
    this.view = { fov: 0, aspect: 0, near: 0, far: 0 };
    // one set of uniforms shared by every patched shader: updating them here updates them all
    this.U = { cascades: { value: [] }, near: { value: camera.near }, far: { value: 1 } };
    this.patched = new WeakMap(); // material -> the cascade setup it was patched for
    this.big = new WeakSet(); this.frame = 0;
    this.runs = true; this.cut = []; // (runs = false: every cascade draws every copy, to compare)
    sunMaps(renderer, this);
    this.single = new Map(); this.swapped = []; // caster -> [its material list, the one material its shadow is drawn with]
    const self = this, before = THREE.Mesh.prototype.onBeforeRender;
    THREE.Mesh.prototype.onBeforeRender = function (r, s, c, g, material) {
      if (self.csm && material && self.patched.get(material) !== self.key && LIT(material)) self.patch(material);
      before.call(this, r, s, c, g, material);
    };
  }

  get on() { return !!this.csm; }

  /** The level's cascades with their reach scaled by the shadow distance setting (made once per level and distance, so the same one is found again). */
  levelFor(name, dist) {
    const base = SHADOW_LEVELS[name]; if (!base) return null;
    const k = SHADOW_DIST[dist] ?? 1; if (k === 1) return base;
    const cache = (this.scaled ??= new Map()), key = `${name}|${dist}`;
    if (!cache.has(key)) cache.set(key, { ...base, splits: base.splits.map((s) => Math.max(8, Math.round(s * k))) });
    return cache.get(key);
  }

  /** Turns the cascades on for a graphics level ('medium', 'high', 'ultra') or off (anything else: no sun shadows). `dist` shortens how far they
   *  reach ('full', 'mid', 'near'), `rate` how often the far ones are redrawn ('normal', 'reduced', 'minimal'; takes effect at once). */
  apply(name, dist = 'full', rate = 'normal') {
    this.rate = RATES[rate] ? rate : 'normal';
    const L = this.levelFor(name, dist);
    if (this.csm && L && this.level === L) return;
    this.off();
    this.level = L;
    if (!L) return;
    const far = L.splits.at(-1);
    REACH = far + 60;
    this.stock = [THREE.ShaderChunk.lights_fragment_begin, THREE.ShaderChunk.lights_pars_begin]; // (the addon replaces both: off() puts them back)
    this.csm = new CSM({
      camera: this.camera, parent: this.scene, cascades: L.cascades, maxFar: far, mode: 'custom', shadowMapSize: L.size,
      lightDirection: this.dir.clone(), lightIntensity: this.sun.intensity, lightNear: 1, lightFar: LIGHT_FAR, lightMargin: MARGIN,
      customSplitsCallback: (n, near, f, out) => { for (const s of L.splits) out.push(Math.min(1, s / f)); },
    });
    skipDarkPointLights(); leanSun(); // (the addon has just put in its own lights chunk)
    this.csm.fade = true; // neighbouring cascades are blended, no seam where one ends
    this.key = `${L.cascades}|fade`;
    this.csm.lights.forEach((l, i) => {
      l.shadow.bias = -DEPTH_BIAS / LIGHT_FAR;
      l.userData.cascade = i;
      l.userData.layers = i >= L.near ? 1 << BIG : -(1 << SHADOW); // far cascades: big casters only; near ones: what the camera sees, plus the tiles (negative: added)
    });
    this.sun.visible = false; // the cascades are the sun now
    this.csm.updateFrustums(); this.sizes(); this.uniforms();
    this.view.fov = -1; this.frame = 0; this.drawn = [];
  }

  off() {
    REACH = 0; CASCADES.n = 0;
    if (!this.csm) return;
    for (const l of this.csm.lights) l.shadow.dispose();
    this.csm.remove(); this.csm = null; this.key = null;
    // The stock lights chunks again. Materials patched for the cascades keep their defines and hooks (the next apply() relies on that), and with
    // the addon's chunk still in, they would take the lone sun for the first cascade and light nothing past its end, 18 m or so.
    [THREE.ShaderChunk.lights_fragment_begin, THREE.ShaderChunk.lights_pars_begin] = this.stock;
    this.sun.visible = true;
  }

  /** Each cascade's normal offset follows its texel size, so near shadows stay tight and far ones free of acne. */
  sizes() {
    for (const l of this.csm.lights) {
      const c = l.shadow.camera, texel = (c.right - c.left) / this.level.size;
      l.shadow.normalBias = Math.max(0.02, texel * 1.4);
    }
  }

  uniforms() {
    const U = this.U, csm = this.csm;
    csm.getExtendedBreaks(U.cascades.value);
    U.near.value = this.camera.near; U.far.value = Math.min(this.camera.far, csm.maxFar);
  }

  /** Sets a material up for the cascades, keeping its own compile hook and a cache key of its own. */
  patch(m) {
    const csm = this.csm, U = this.U;
    m.defines = m.defines || {};
    m.defines.USE_CSM = 1; m.defines.CSM_CASCADES = csm.cascades;
    if (csm.fade) m.defines.CSM_FADE = ''; else delete m.defines.CSM_FADE;
    if (!this.patched.has(m) && !m.onBeforeCompile.csm) {   // (csm: the copy of a material that has it already, a door seen from behind: done twice it would count as another program, and be built in the middle of a crash)
      const before = m.onBeforeCompile, beforeKey = m.customProgramCacheKey;
      // the default cache key is the hook's source text: keep the original hook's, or every patched material would look alike
      const base = beforeKey === DEFAULT_KEY ? before.toString() : null;
      m.onBeforeCompile = function (shader, renderer) {
        before.call(this, shader, renderer);
        if (shader.fragmentShader.includes('#define RE_Direct ')) shader.fragmentShader = '#define LIT_ROUND\n' + shader.fragmentShader; // (a light of its own: it may light what is turned from the sun)
        shader.uniforms.CSM_cascades = U.cascades; shader.uniforms.cameraNear = U.near; shader.uniforms.shadowFar = U.far;
      };
      m.onBeforeCompile.csm = true;
      m.customProgramCacheKey = function () { return (base ?? beforeKey.call(this)) + '#csm'; };
    }
    this.patched.set(m, this.key);
    m.needsUpdate = true;
  }

  /** Patch every lit material under `root` now, instead of when it is first drawn (so its program can be built ahead: graphics.js warm()). */
  patchAll(root) {
    if (!this.csm) return;
    root.traverse((o) => {
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && this.patched.get(m) !== this.key && LIT(m)) this.patch(m);
    });
  }

  /** Big casters join layer BIG, city-wide instanced meshes get tiled shadow copies (looked at a few times a second, each object once). */
  tagBig() {
    const spread = [];
    this.scene.traverse((o) => {
      if (!(o.isMesh && o.castShadow) || this.big.has(o)) return;
      if (o.isInstancedMesh && !o.count && o.parent !== this.scene) return; // (none of its copies drawn yet, viewcull.js: sized once it has some)
      this.big.add(o); this.oneMaterial(o);
      const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      o.getWorldScale(V); // (a mirrored copy's scale is negative: its size is not)
      let r = g.boundingSphere.radius * Math.max(Math.abs(V.x), Math.abs(V.y), Math.abs(V.z));
      if (o.isInstancedMesh) {
        if (o.count) { o.getMatrixAt(0, M); r *= M.getMaxScaleOnAxis(); } // one instance's size, not the whole set's
        if (!o.boundingSphere) o.computeBoundingSphere();
        if (o.parent === this.scene && o.boundingSphere.radius > SPREAD) spread.push([o, r >= BIG_RADIUS]);
      }
      if (r >= BIG_RADIUS) o.layers.enable(BIG);
    });
    for (const [o, big] of spread) this.tile(o, big);
  }

  /** A caster with a list of materials (the hero buildings: walls, trim, wood... in one geometry) is drawn into a shadow map once per
   *  material, though a shadow map only keeps depth and every one of its materials gives the same depth. When they all would (the same
   *  sides, no cut-outs, nothing that moves vertices, every part of the geometry drawn), it is drawn in one call, with the first of them:
   *  the same shadow, a fraction of the draw calls. */
  oneMaterial(o) {
    const list = o.material, g = o.geometry;
    if (!Array.isArray(list) || !g.groups.length) return;
    const m0 = list[g.groups[0].materialIndex];
    const same = (m) => m && m.visible && m.side === m0.side && m.shadowSide === m0.shadowSide && !m.alphaTest && !m.alphaToCoverage && !m.alphaMap
      && !m.displacementMap && !m.clippingPlanes?.length && m.wireframe === m0.wireframe;
    // the groups must cover the whole geometry, end to end (a part left out of every group is not drawn, and must stay so)
    const end = g.index ? g.index.count : g.attributes.position.count;
    const groups = [...g.groups].sort((a, b) => a.start - b.start);
    let at = 0;
    for (const gr of groups) { if (gr.start > at || !same(list[gr.materialIndex])) return; at = Math.max(at, gr.start + gr.count); }
    if (at < end) return;
    this.single.set(o, [list, m0]);
  }

  /** For the while cascade i is drawn, each instanced mesh that keeps its copies in order is cut to those that can be in it (returns what to put back). */
  cutRuns(i) {
    const out = this.cut; out.length = 0;
    for (const [m, counts] of RUNS) {
      if (!m.visible || counts[i] === undefined || counts[i] >= m.count) continue;
      out.push(m, m.count, m.visible); m.count = counts[i]; if (!counts[i]) m.visible = false;
    }
    return out;
  }

  /** Puts the one material on each such caster for the shadow pass (and returns what to put back). */
  oneDraw() {
    const out = this.swapped;
    for (const [o, [list, m]] of this.single) if (o.material === list) { out.push(o, list); o.material = m; } else if (!o.parent) this.single.delete(o);
    return out;
  }

  /** Shadow-only copies of a city-wide instanced mesh, one per tile; the mesh itself stops casting. */
  tile(o, big) {
    const tiles = new Map();
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, M); const k = `${Math.floor(M.elements[12] / TILE)},${Math.floor(M.elements[14] / TILE)}`;
      (tiles.get(k) || tiles.set(k, []).get(k)).push(i);
    }
    for (const list of tiles.values()) {
      const t = new THREE.InstancedMesh(o.geometry, o.material, list.length);
      t.customDepthMaterial = o.customDepthMaterial; t.customDistanceMaterial = o.customDistanceMaterial; // (trees: shadows that sway with them)
      list.forEach((i, j) => { o.getMatrixAt(i, M); t.setMatrixAt(j, M); });
      t.position.copy(o.position); t.quaternion.copy(o.quaternion); t.scale.copy(o.scale);
      t.castShadow = true; t.receiveShadow = false; t.layers.set(SHADOW); if (big) t.layers.enable(BIG);
      t.computeBoundingSphere(); t.name = 'shadow tile'; this.big.add(t); this.oneMaterial(t); this.scene.add(t); freeze(t); // (they never move: statics.js)
    }
    o.castShadow = false;
  }

  /**
   * Where this frame's cascades lie: the camera's framing, the sun's direction, each map's box. main.js calls it once the camera is placed, before
   * anything is culled (cascadeOf reads it); update() does it itself if nobody has. `sunVec` points at the sun.
   */
  place(sunVec) {
    const csm = this.csm; if (!csm) return;
    const cam = this.camera, v = this.view;
    if (cam.fov !== v.fov || cam.aspect !== v.aspect || cam.near !== v.near || cam.far !== v.far) { // resize, aiming, the rifle scope, the render distance (the far plane)
      v.fov = cam.fov; v.aspect = cam.aspect; v.near = cam.near; v.far = cam.far;
      csm.updateFrustums(); this.sizes(); this.uniforms(); this.all = true;
    }
    if (sunVec) {
      V.copy(sunVec); V.y = Math.max(V.y, MIN_SUN_Y); V.normalize().negate(); // from the sun towards the ground
      if (V.angleTo(csm.lightDirection) > STEP) { csm.lightDirection.copy(V); this.all = true; }
    }
    cam.updateMatrixWorld(); // this frame's camera, not last frame's: no lag at speed
    csm.update();
    M.lookAt(ORIGIN, csm.lightDirection, UP); const e = M.elements; // the light's own right and up, as its shadow camera has them
    CASCADES.n = csm.lights.length;
    csm.lights.forEach((l, i) => {
      const b = (CASCADES.box[i] ??= {}), c = l.shadow.camera, p = l.position;
      b.px = p.x; b.py = p.y; b.pz = p.z; b.half = Math.max(c.right, c.top);
      b.xx = e[0]; b.xy = e[1]; b.xz = e[2]; b.yx = e[4]; b.yy = e[5]; b.yz = e[6];
    });
    this.placed = true;
  }

  /** Once a frame, before rendering: follows the camera, the sun's direction, colour and strength. `sunVec` points at the sun. */
  update(sunVec) {
    const csm = this.csm;
    if (!csm) return;
    if (!this.placed) this.place(sunVec);
    this.placed = false;
    const cam = this.camera;
    let all = this.all; this.all = false; // every cascade redrawn this frame (the framing or the sun changed)
    const sun = this.sun, lit = sun.intensity > 0.01;
    if (lit && !this.wasLit) all = true;
    this.wasLit = lit;
    const f = this.frame++;
    if (f % 120 === 0 || this.scene.children.length !== this._childCount) { this._childCount = this.scene.children.length; this.tagBig(); }
    // The two far cascades take turns (Ultra: 36-110 m every second frame, 110-320 m, big casters only, every third), which saves a third
    // of the shadow work; the near two, where shadows are sharp and traffic and people move, are drawn every frame. A cascade not redrawn
    // keeps its last map AND the matrix it was drawn with (three.js only updates a shadow's matrix when it draws it), so map and lookup
    // always agree: the ground does not see a shadow slide, only something moving 36+ m away has its shadow a frame behind. And a stale
    // map is only kept while it still covers all of its slice of the view (checked below): a fast turn redraws it at once.
    const n = csm.lights.length, period = RATES[this.rate] || RATES.normal;
    this.lookAt ??= []; cam.getWorldDirection(LOOK);
    csm.lights.forEach((l, i) => {
      l.color.copy(sun.color); l.intensity = sun.intensity;
      const turn = i < n - 2 ? 0 : i === n - 2 ? f % period[0] : f % period[1]; // 0: due this frame
      l.shadow.autoUpdate = lit && (all || turn === 0 || !this.covers(i));
      if (l.shadow.autoUpdate) { this.drawn[i] = true; (this.lookAt[i] ??= new THREE.Vector3()).copy(LOOK); } // its matrix is set when it is drawn, this frame (and which way the camera looked)
    });
  }

  /** Whether cascade i's last-drawn map still covers its whole slice of the view (with the cross-fade margin), as seen through the matrix
   *  it was drawn with. */
  covers(i) {
    const csm = this.csm, cam = this.camera, l = csm.lights[i], fr = csm.frustums[i];
    if (!this.drawn?.[i]) return false;
    // only what was in view (or cast a shadow into it) was drawn into it (viewcull.js): after a turn past that view's margin, draw it again
    if (!this.lookAt[i] || this.lookAt[i].dot(LOOK) < TURNED) return false;
    const range = Math.max(cam.far, csm.maxFar) - cam.near;
    for (const set of [fr.vertices.near, fr.vertices.far]) {
      for (const p of set) {
        const z = Math.abs(p.z), fade = 0.25 * (z / range) ** 2 * range; // the cascades' cross-fade reaches this far past each end
        const k = set === fr.vertices.far ? (z + fade + 1) / z : Math.max(cam.near, z - fade - 1) / z;
        V.copy(p).multiplyScalar(k).applyMatrix4(cam.matrixWorld).applyMatrix4(l.shadow.matrix);
        if (V.x < 0.01 || V.x > 0.99 || V.y < 0.01 || V.y > 0.99 || V.z < 0 || V.z > 1) return false;
      }
    }
    return true;
  }
}
