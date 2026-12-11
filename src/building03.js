// Building 03 "El Balcón": a weathered Havana corner building of three storeys, made by the procedural Blender add-on in tools/building03
// (havana_architecture_generator.py) and baked for the game by tools/building03/export_building03.py. Two street facades meet at a
// square corner under a heavy projecting balcony slab on brackets that wraps round it, with an iron railing, shoring posts and props;
// tall recessed wooden windows with louvred persianas (open, ajar, closed, missing leaves); plaster fallen away to the brick in patches;
// roll-up shutters, doors and grilles on the ground floor; a partly ruined upper floor on the roof with exposed brick, a stair hut and
// water tanks.
//   assets/building03/building03.bin, _mid.bin, _far.bin   the model, near to far (IRM1, meshbin.js; group 0 opaque, group 1 glass)
//   assets/building03/building03.jpg   the baked colour: the add-on's procedural materials with their streaks, damp and dirt, under baked AO
//   assets/building03/building03.json  the footprint W x D, the height and the triangle counts
// The model's frame is a corner building's (streetfronts.js): the street corner at the origin, facade A along +x, the block behind it
// along -z (b), so a copy is put up exactly like La Esquina (herobuildings.js buildHeroes draws every copy instanced).
import * as THREE from 'three';
import { loadMesh } from './meshbin.js';

const BASE = 'assets/building03/';
const DIST = [0, 35, 90];           // metres: where the mid and far levels take over
let A = null;

/** Loads the meshes, the atlas and the layout (once). Resolves null (and no Building 03) if they cannot be loaded. */
export function loadBuilding03() {
  if (loadBuilding03.p) return loadBuilding03.p;
  const tex = new THREE.TextureLoader().loadAsync(BASE + 'building03.jpg').then((t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; // (Blender's UVs: the default flip is right)
  });
  return (loadBuilding03.p = Promise.all([loadMesh(BASE + 'building03.bin'), loadMesh(BASE + 'building03_mid.bin'),
    loadMesh(BASE + 'building03_far.bin'), tex, fetch(BASE + 'building03.json').then((r) => r.json())])
    .then(([hi, mid, far, map, meta]) => (A = { hi, mid, far, map, meta }))
    .catch((e) => { console.warn('building03:', e); return null; }));
}

/** The model as a corner building for streetfronts.js (null until the assets are in): facades LA along the first street and LB along
 *  the second, the cut corner C, how much the ground may fall across it, the top of the crown (H) and of its solid walls (Hsolid). */
export function building03Spec() {
  if (!A) return null;
  return { id: 'building03', name: 'El Balcón', kind: 'corner', LA: A.meta.W, LB: A.meta.D, C: 1.6, H: A.meta.top, Hsolid: A.meta.H, flat: 3.5, solid: true };
}

let mats = null;
function materials() {
  if (mats) return mats;
  // double-sided: mirrored copies (scale -1) turn the winding over
  const walls = new THREE.MeshStandardMaterial({ map: A.map, roughness: 0.88, side: THREE.DoubleSide });
  const glass = new THREE.MeshStandardMaterial({ map: A.map, color: '#9aa4a8', roughness: 0.08, metalness: 0.55, side: THREE.DoubleSide });
  const plain = new THREE.MeshStandardMaterial({ map: A.map, roughness: 0.9, side: THREE.DoubleSide });
  for (const m of [walls, glass, plain]) m.name = 'building03';
  return (mats = { walls, glass, plain });
}

/**
 * The model's detail levels for herobuildings.js buildHeroes, which draws every copy instanced: per level its parts ({ geometry, material }:
 * group 1 the glass, the rest the walls, plainer on the far level) and the distances the levels take over at. Its frame is a corner
 * building's (the street corner at the origin, facade A along +x, the block behind it along -z), so a copy goes up like La Esquina.
 */
export function building03Levels() {
  if (!A) return null;
  const { walls, glass, plain } = materials();
  const levels = [[A.hi, true], [A.mid, true], [A.far, false]].map(([mesh, near]) =>
    mesh.parts.map((geometry, i) => ({ geometry, material: mesh.groups[i].id === 1 ? glass : near ? walls : plain })));
  return { levels, dist: DIST };
}
