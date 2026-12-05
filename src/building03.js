// Building 03 "El Balcón": a weathered Havana corner building of three storeys, made by the procedural Blender add-on in tools/building03
// (havana_architecture_generator.py) and baked for the game by tools/building03/export_building03.py. Two street facades meet at a
// square corner under a heavy projecting balcony slab on brackets that wraps round it, with an iron railing, shoring posts and props;
// tall recessed wooden windows with louvred persianas (open, ajar, closed, missing leaves); plaster fallen away to the brick in patches;
// roll-up shutters, doors and grilles on the ground floor; a partly ruined upper floor on the roof with exposed brick, a stair hut and
// water tanks.
//   assets/building03/building03.bin, _mid.bin, _far.bin   the model, near to far (IRM1, meshbin.js; group 0 opaque, group 1 glass)
//   assets/building03/building03.jpg   the baked colour: the add-on's procedural materials with their streaks, damp and dirt, under baked AO
//   assets/building03/building03.json  the footprint W x D, the height and the triangle counts
// The model's frame is findCorner's (nmworld.js): the street corner at the origin, facade A along +x, the block behind it along -z (b),
// so a copy is put up exactly like a corner hero building (herobuildings.js placeHero).
import * as THREE from 'three';
import { loadMesh } from './meshbin.js';

const BASE = 'assets/building03/';
const DIST = [0, 60, 170];          // metres: where the mid and far levels take over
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

/** The model as a corner hero building for nmworld.js findCorner (null until the assets are in): facades LA along the first street and
 *  LB along the second, the cut corner C, how much the ground may fall across it, how far apart its copies stay and how far from any
 *  other hero building (ownNear: its own 90 m only, not the others' wider spacing, so it can stand a block or two from them). */
export function building03Spec() {
  if (!A) return null;
  return { id: 'building03', name: 'El Balcón', kind: 'corner', LA: A.meta.W, LB: A.meta.D, C: 1.6, H: A.meta.top, flat: 3.5, apart: 250, near: 90, ownNear: true };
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
 * Puts one up at its corner site `s` (nmworld.js findCorner: corner [x, z] where the two facades' lines meet, u = facade A's direction,
 * m = 1 when the second street turns off to the right, -1 for a mirrored copy; y = the pavement's height) and makes its body solid.
 * Returns its outline for the maps, like placeHero.
 */
export function placeBuilding03(scene, grid, s) {
  if (!A) return null;
  const { walls, glass, plain } = materials(), m = s.m || 1, { W, D } = A.meta;
  const lod = new THREE.LOD(); lod.name = `building03 ${s.hero.n}`;
  for (const [mesh, dist, near] of [[A.hi, DIST[0], true], [A.mid, DIST[1], true], [A.far, DIST[2], false]]) {
    const g = new THREE.Group();
    mesh.parts.forEach((geo, i) => {
      const me = new THREE.Mesh(geo, mesh.groups[i].id === 1 ? glass : near ? walls : plain);
      me.castShadow = true; me.receiveShadow = near; me.name = 'building03'; g.add(me);
    });
    lod.addLevel(g, dist);
  }
  const [ux, uz] = s.u, bx = uz * m, bz = -ux * m;
  const Wd = (x, y) => [s.corner[0] + ux * x + bx * y, s.corner[1] + uz * x + bz * y];
  lod.position.set(s.corner[0], s.y, s.corner[1]);
  lod.rotation.y = Math.atan2(-uz, ux);
  if (m < 0) lod.scale.z = -1;                         // mirrored: the building stands on the other side of facade A
  lod.updateMatrixWorld(true);
  scene.add(lod);
  // solid: the walls' block (the balcony and the shoring over the pavement stay open to walk under)
  const top = s.y + A.meta.H, a = Math.atan2(uz, ux);
  const [cx, cz] = Wd(W / 2, D / 2);
  grid.add({ cx, cz, hx: W / 2, hz: D / 2, a: -a, h: top });
  const poly = [Wd(0, 0), Wd(W, 0), Wd(W, D), Wd(0, D)], xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  return { poly, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), style: 'habana', h: top, hero: 'building03', lod };
}
