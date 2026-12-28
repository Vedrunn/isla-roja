// The buildings at the far end of the view, deep in the haze. A copy that far off covers a few dozen pixels, but was still drawn as the 'box' level of herobuildings.js:
// 1,300 to 7,200 triangles, in three to five draw calls a model, each pixel through the stone's maps and its painted windows. Here the models the city is made of
// (assets/buildings/far/far.json) stand as a few plain blocks, 10 to 28 triangles, with one small picture of their walls, all of them in ONE draw call:
// every copy pulls its own model's corners out of a small table (uVerts) by the corner's number.
// - Only past `at`: half the way to where the haze closes, never nearer than 250 m and never within reach of the shadows (shadows.js), so no shadow
//   changes. Everything nearer is drawn exactly as before.
// - The walls' picture (far.jpg) is the box level itself, photographed in flat light; the mask (far_mask.png) says how much of each spot takes the copy's wall, trim and joinery paint
//   (its upper half: red, green, blue) and how bright it is lit at night (its lower half). Made by tools/buildings/farbake.js: run it again when one of these models changes.
// ?nofar: without, for testing.
import * as THREE from 'three';
import { NIGHT } from './city.js';

const DIR = 'assets/buildings/far/', NEAREST = 250, EDGE = 8; // EDGE: metres a copy keeps its level for on either side of the line, so that it does not go to and fro
let A = null;
/** Loads the table and the two pictures (once). Without them everything stays as it was. */
export function loadFarBuildings() {
  if (loadFarBuildings.p) return loadFarBuildings.p;
  if (new URLSearchParams(globalThis.location?.search || '').has('nofar')) return (loadFarBuildings.p = Promise.resolve(null));
  const L = new THREE.TextureLoader(), tex = (n, srgb) => L.loadAsync(DIR + n).then((t) => { t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; });
  return (loadFarBuildings.p = Promise.all([fetch(DIR + 'far.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }), tex('far.jpg', true), tex('far_mask.png', false)])
    .then(([data, map, mask]) => (A = { data, map, mask })).catch((e) => { console.warn('far buildings:', e); return null; }));
}

/** The table of corners: two rows a model (as it is, and wound the other way for its mirrored copies), two texels a corner (place and u, normal and v). */
function table(models) {
  const n = Math.max(...models.map((m) => m.v.length / 8)), rows = models.length * 2, d = new Float32Array(n * 2 * rows * 4);
  models.forEach(({ v }, k) => { for (const hand of [0, 1]) for (let i = 0; i < v.length / 8; i++) {
    const s = (hand ? i - (i % 3) + (2 - (i % 3)) : i) * 8, o = ((k * 2 + hand) * n * 2 + i * 2) * 4; // (the rest of the row stays zero: triangles of no size)
    d.set([v[s], v[s + 1], v[s + 2], v[s + 6], v[s + 3], v[s + 4], v[s + 5], v[s + 7]], o);
  } });
  const t = new THREE.DataTexture(d, n * 2, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return { t, n };
}

function material(verts) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide }); m.name = 'far buildings';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uVerts: { value: verts }, tFar: { value: A.map }, tFarMask: { value: A.mask }, uNight: NIGHT });
    sh.vertexShader = `uniform highp sampler2D uVerts; attribute vec3 iWall, iTrim, iWood; attribute vec2 iKind; varying vec3 vFarWall, vFarTrim, vFarWood; varying vec3 vFarUv;\n` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `ivec2 fAt = ivec2( int( position.x + 0.5 ) * 2, int( iKind.x + 0.5 ) ); vec4 fA = texelFetch( uVerts, fAt, 0 ), fB = texelFetch( uVerts, fAt + ivec2( 1, 0 ), 0 );
 vec3 objectNormal = fB.xyz; vFarUv = vec3( fA.w, fB.w, iKind.y ); vFarWall = iWall; vFarTrim = iTrim; vFarWood = iWood;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = fA.xyz;');
    sh.fragmentShader = `uniform sampler2D tFar, tFarMask; uniform float uNight; varying vec3 vFarWall, vFarTrim, vFarWood; varying vec3 vFarUv;\n` + sh.fragmentShader
      .replace('#include <map_fragment>', `vec3 fPart = texture2D( tFarMask, vec2( vFarUv.x, vFarUv.y * 0.5 ) ).rgb;
 diffuseColor.rgb = texture2D( tFar, vFarUv.xy ).rgb * ${A.data.scale.toFixed(3)} * ( fPart.r * vFarWall + fPart.g * vFarTrim + fPart.b * vFarWood + max( 0.0, 1.0 - fPart.r - fPart.g - fPart.b ) );
 // (the Calle de Colores houses that lose their colours in the pale quarters: as herobuildings.js does it)
 if ( vFarUv.z > 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) * 1.12 ) * mix( vec3( 1.0 ), vFarWall, 0.8 ), vFarUv.z * min( 1.0, fPart.r + fPart.g ) );`)
      .replace('#include <emissivemap_fragment>', `if ( uNight > 0.001 ) totalEmissiveRadiance += vec3( 1.0, 0.64, 0.34 ) * uNight * texture2D( tFarMask, vec2( vFarUv.x, 0.5 + vFarUv.y * 0.5 ) ).r;`);
  };
  m.customProgramCacheKey = () => 'far buildings';
  return m;
}

export class FarBuildings {
  /** `parent`: the hero buildings' group (herobuildings.js). null when the files are not there. */
  static create(parent) { return A ? new FarBuildings(parent) : null; }
  constructor(parent) { Object.assign(this, { parent, items: [], at: Infinity, count: 0, prevCount: -1 }); this.models = Object.entries(A.data.models).map(([id, v]) => ({ id, v })); }
  /** Takes on every copy of a herd whose model it has; each copy remembers its number here (it.far). */
  take(herd) {
    const k = this.models.findIndex((m) => m.id === herd.name); if (k < 0) return;
    herd.distant = this; for (const it of herd.items) { it.far = this.items.length; this.items.push([it, k * 2 + it.hand]); }
  }
  build() {
    const n = this.items.length; if (!n) return;
    const { t, n: corners } = table(this.models), g = new THREE.BufferGeometry(), slot = new Float32Array(corners * 3); for (let i = 0; i < corners; i++) slot[i * 3] = i;
    g.setAttribute('position', new THREE.BufferAttribute(slot, 3));
    this.sizes = [16, 3, 3, 3, 2]; this.src = this.sizes.map((s) => new Float32Array(n * s));
    this.items.forEach(([it, kind], i) => { const v = it.v, s = this.src; it.m.toArray(s[0], i * 16); for (let c = 0; c < 3; c++) for (let e = 0; e < 3; e++) s[1 + c][i * 3 + e] = v[c * 3 + e] ?? 1; s[4][i * 2] = kind; s[4][i * 2 + 1] = v[10] > 0 ? 0 : v[12] || 0; });
    this.out = this.sizes.map((s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); return a; });
    ['iWall', 'iTrim', 'iWood', 'iKind'].forEach((k, i) => g.setAttribute(k, this.out[i + 1]));
    const mesh = (this.mesh = new THREE.InstancedMesh(g, material(t), n)); mesh.instanceMatrix = this.out[0]; mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.name = 'far buildings';
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity); mesh.raycast = () => {};
    this.list = new Int32Array(n); this.prev = new Int32Array(n); this.parent.add(mesh);
  }
  /** Before the herds are gone through: where the far end begins (`haze`: where the haze closes; `reach`: how far shadows are cast). */
  begin(haze, reach) { this.count = 0; this.at = Math.max(NEAREST, haze * 0.5, reach + 20); }
  /** Is a copy `d` metres off this one's to draw? (Its nearest side counts, not its middle.) */
  has(it, d) { const on = d - it.r > this.at + (it.lv === 3 ? -EDGE : EDGE); if (on) { it.lv = 3; this.list[this.count++] = it.far; } return on; }
  /** After them: hands the graphics card the copies, when they are not the ones it has. */
  end(shown) {
    const c = this.count; let same = c === this.prevCount; for (let j = 0; same && j < c; j++) same = this.list[j] === this.prev[j]; if (same) return;
    this.sizes.forEach((s, k) => { const from = this.src[k], a = this.out[k], to = a.array; for (let j = 0; j < c; j++) for (let e = 0, i = this.list[j] * s, o = j * s; e < s; e++) to[o + e] = from[i + e]; a.clearUpdateRanges(); a.addUpdateRange(0, c * s); if (c) a.needsUpdate = true; });
    this.mesh.count = c; shown(this.mesh); this.prev.set(this.list.subarray(0, c)); this.prevCount = c;
  }
}
