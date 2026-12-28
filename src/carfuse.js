// One mesh for a car's paint, trim, chrome and lamps.
//
// A detailed car (carkit.js) comes as one mesh per finish: two paints, matte trim, chrome, head and tail lamps, for the body, the driver's door, the
// steering wheel and each road wheel: ~23 draw calls a car, and as many again for every shadow map it falls in. Drawing them was a quarter of the
// frame's JavaScript time on a street with a dozen cars. The finishes differ only in a handful of numbers (roughness, metalness, clear coat, glow), so
// here they become one geometry with a number per vertex, `kit` (the draw group it came from), and one material whose shader looks the finish up by it.
// The lighting sums are three.js's own, with the same numbers as before, so the picture is the same. Glass (it is see-through) and pictures (number
// plates, signs) stay meshes of their own.
//
// Most cars in a street are parked, and a parked car moves nothing: standing as it was built (car.js atRest), its body, door, steering wheel and road
// wheels are one mesh between them, with two of glass, and its parts' matrices are not worked out again until something about it changes.
//
// The separate meshes are still there for what needs them: a wreck burns each finish its own way (wreck.js), a flat tyre bends the rubber and not the
// hubcap (tyreflat.js), and from the driver's seat the paint alone is drawn from both sides (cabinView). Fusion.split() puts them back for that part.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hold, release } from './statics.js';

const SLOTS = 7;                                  // draw groups 0..6: paint 1, paint 2, matte, chrome, (glass), head lamps, tail lamps
const ORDER = [2, 3, 5, 6, 0, 1];                 // the order the separate meshes were drawn in, so that where two surfaces coincide the same one wins
const GLOW = { value: [new THREE.Vector3(), new THREE.Vector3()] };  // the lamps' light (head, tail), shared by every fused material: setGlow
export const FUSES = (group) => group < 4 || group === 5 || group === 6;

/** What a finish is, as the shader wants it: roughness, metalness, clear coat, the coat's roughness. */
export const finish = (m) => new THREE.Vector4(m.roughness, m.metalness, m.clearcoat ?? 0, m.clearcoatRoughness ?? 0);

/** The lamps' glow, from their own materials (carkit.js setKitGlow turns those up at night). */
export function setGlow(head, tail) {
  [head, tail].forEach((m, i) => GLOW.value[i].set(m.emissive.r, m.emissive.g, m.emissive.b).multiplyScalar(m.emissiveIntensity));
}

const swap = (src, from, to) => { if (!src.includes(from)) throw new Error(`carfuse: "${from}" is not in this version's shader`); return src.replace(from, to); };
const KEY = () => 'car kit';
/**
 * Makes `m` (a MeshPhysicalMaterial with vertexColors and a clear coat) look each vertex's finish up by its `kit` number. `finishes` has a Vector4 per
 * draw group (see finish()); `paints` the two body colours, or null: then the colour of every part is in its vertices.
 */
export function kitted(m, finishes, paints) {
  const par = { value: Array.from({ length: SLOTS }, (_, i) => finishes[i] || new THREE.Vector4(1, 0, 0, 0)) };
  const col = { value: paints ? paints.map((c) => new THREE.Vector3(c.r, c.g, c.b)) : [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1)] };
  const own = { value: paints ? 1 : 0 };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uKitPar: par, uKitCol: col, uKitOwn: own, uKitGlow: GLOW });
    shader.vertexShader = `attribute float kit;\nuniform vec4 uKitPar[${SLOTS}];\nuniform vec3 uKitCol[2];\nuniform float uKitOwn;\nuniform vec3 uKitGlow[2];\nvarying vec4 vKitPar;\nvarying vec3 vKitGlow;\n`
      + swap(shader.vertexShader, '#include <color_vertex>', `#include <color_vertex>
  int kitI = int(kit + 0.5);
  vKitPar = uKitPar[kitI];
  vKitGlow = kitI >= 5 ? uKitGlow[max(kitI - 5, 0)] : vec3(0.0);
  if (kitI < 2 && uKitOwn > 0.5) vColor = uKitCol[min(kitI, 1)];`);
    let f = shader.fragmentShader;
    f = swap(f, 'vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vKitGlow;');
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = vKitPar.x;');
    f = swap(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = vKitPar.y;');
    f = swap(f, '#include <lights_physical_fragment>', swap(swap(THREE.ShaderChunk.lights_physical_fragment,
      'material.clearcoat = clearcoat;', 'material.clearcoat = vKitPar.z;'), 'material.clearcoatRoughness = clearcoatRoughness;', 'material.clearcoatRoughness = vKitPar.w;'));
    shader.fragmentShader = `varying vec4 vKitPar;\nvarying vec3 vKitGlow;\n${f}`;
  };
  m.customProgramCacheKey = KEY;
  return m;
}

/** One draw group's geometry with the attributes a fused one has: position, normal, colour (white where the paint's own is used) and kit. */
export function tagged(geo, group, colors = geo.attributes.color?.array) {
  const n = geo.attributes.position.count, g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position); g.setAttribute('normal', geo.attributes.normal);
  g.setAttribute('color', new THREE.BufferAttribute(colors || new Float32Array(n * 3).fill(1), 3));
  g.setAttribute('kit', new THREE.BufferAttribute(new Float32Array(n).fill(group), 1));
  g.setIndex(geo.index);
  return g;
}

const made = new WeakMap(); // a list of parts (carkit.js caches them, so every car of a model has the same one) -> its fused shape
/** Joins the parts [{ group, geo }] that can be: { geo, take: the parts in it, rest: those that stay as they are }. `paint` false leaves the first body colour out (a livery has a shader of its own). */
export function fuse(parts, paint = true) {
  let by = made.get(parts); if (!by) made.set(parts, (by = {}));
  const key = paint ? 'all' : 'unpainted';
  if (by[key]) return by[key];
  const take = [], rest = [];
  for (const p of parts) (FUSES(p.group) && (paint || p.group !== 0) && p.geo.index.count ? take : rest).push(p);
  let geo = null;
  if (take.length) {
    const sorted = [...take].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
    geo = join(sorted.map((p) => tagged(p.geo, p.group)));
  }
  return (by[key] = { geo, take, rest });
}

const join = (list) => { const g = mergeGeometries(list, false); g.computeBoundingSphere(); return g; };
/** A copy of a geometry seen from behind: its triangles turned round and its normals with them. With the original, what a two-sided material draws. */
function reversed(geo) {
  const g = geo.clone(), I = g.index.array, N = g.attributes.normal.array;
  for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; }
  for (let i = 0; i < N.length; i++) N[i] = -N[i];
  return g;
}
/**
 * Joins pieces [{ parts, matrix, both }] standing where `matrix` puts them (`both`: drawn from both sides, like the door) into
 * { geo, panes: [{ geo, matrix }], rest: [{ group, geo }] }. The door's glass is a pane of its own, in its own place: three.js draws glass from the
 * furthest to the nearest by where each mesh stands, and what is seen through two panes depends on it. `rest` has one shape per group of pictures.
 */
export function fuseWhole(pieces) {
  const solid = [], glass = [], panes = [], pictures = new Map();
  for (const { parts, matrix, both } of pieces) for (const { group, geo } of parts) {
    if (!geo.index.count) continue;
    if (group === 4 && both) { panes.push({ geo: join([reversed(geo), geo]), matrix }); continue; }
    const g = geo.clone().applyMatrix4(matrix);
    if (FUSES(group)) { if (both) solid.push([group, tagged(reversed(g), group)]); solid.push([group, tagged(g, group)]); }
    else if (group === 4) glass.push(g);
    else { if (!pictures.has(group)) pictures.set(group, []); if (both) pictures.get(group).push(reversed(g)); pictures.get(group).push(g); }
  }
  solid.sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]));
  if (glass.length) panes.push({ geo: join(glass), matrix: new THREE.Matrix4() });
  return { geo: solid.length ? join(solid.map((s) => s[1])) : null, panes, rest: [...pictures].map(([group, list]) => ({ group, geo: join(list) })) };
}

/** What has been fused on one car, and how to take it apart again. */
export class Fusion {
  /** `group` is the car; `lod` shows its near model or, while it is parked, the whole one that build() makes. */
  constructor(group) { this.group = group; this.pieces = []; this.lod = null; this.build = null; this.parked = false; this.at = new Float64Array(6); }
  /**
   * Once a frame for a car in view, after it has been put in its place (car.js syncMesh): `still`, does it stand as it was built? Then it is drawn as
   * one mesh, and once they have been worked out, for as long as it has not been moved, the matrices of its ~60 parts are left alone.
   */
  rest(still) {
    if (!still || !this.build || this.lod.cabin?.level === 0 || this.pieces.some((p) => p.apart && p.at !== 'far')) { this.wake(); return; }
    const g = this.group, A = this.at, p = g.position, r = g.rotation;
    const same = A[0] === p.x && A[1] === p.y && A[2] === p.z && A[3] === r.x && A[4] === r.y && A[5] === r.z;
    if (this.parked && same) return;
    A[0] = p.x; A[1] = p.y; A[2] = p.z; A[3] = r.x; A[4] = r.y; A[5] = r.z;
    if (!this.lod.whole) this.lod.add((this.lod.whole = this.build()));
    this.parked = this.lod.parked = true; hold(g);
  }
  /** Back to a mesh per piece, each free to move. */
  wake() { if (!this.parked) return; this.parked = this.lod.parked = false; release(this.group); }
  /** `one` stands in `parent` for the meshes that loose() makes; `at` names the piece ('body', 'door', 'helm', 'far', or a wheel's number). */
  add(at, parent, one, loose) { this.pieces.push({ at, parent, one, loose, parts: null, apart: false }); }
  /** Puts the separate meshes back (on), or the one mesh again (off), for the piece called `at`, or all of them. */
  split(at = null, on = true) {
    this.wake(); let any = false;
    for (const p of this.pieces) {
      if ((at !== null && p.at !== at) || p.apart === on) continue;
      p.apart = on; any = true;
      if (on) { p.parts ??= p.loose(); p.one.removeFromParent(); p.parent.add(...p.parts); }
      else { for (const m of p.parts) m.removeFromParent(); p.parent.add(p.one); }
    }
    if (any) this.onSplit?.();   // (a car with dents: the meshes just put in are bent as well, cardamage.js)
  }
}
