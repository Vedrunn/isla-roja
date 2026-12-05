// The villa in Vedado: a weathered two-storey classical house (curved corner balcony, two loggias of slender columns, turned stone
// balustrades, the broad front stair and the side stair, water tanks on the roof, an iron fence along the street). It is made by the
// Blender add-on in tools/villa (architectural_generator.py) and baked for the game by tools/villa/export_villa_for_game.py:
//   assets/villa/villa.bin, villa_mid.bin, villa_far.bin  the model, near to far (IRM1, meshbin.js; group 0 opaque, group 1 glass)
//   assets/villa/villa.jpg   the baked colour: the add-on's procedural materials with their dirt and streaks, under baked occlusion
//   assets/villa/villa.json  the lot's half-sizes, the house's body and the export's origin (metres; y up; the street side on +z)
// Close to the camera the city's stone scans (stone.js) add their grain, relief and roughness under the baked colour.
import * as THREE from 'three';
import { loadMesh } from './meshbin.js';
import { SU, STONE, STONE_FRAG, STONE_VERT_PARS, STONE_VERT, dressedMaterial } from './stone.js';
import { ground } from './ground.js';

const BASE = 'assets/villa/';
let A = null;

/** Loads the villa's meshes, atlas and layout (once). Resolves null (and no villa) if they cannot be loaded. */
export function loadVillaAssets() {
  if (loadVillaAssets.p) return loadVillaAssets.p;
  const tex = new THREE.TextureLoader().loadAsync(BASE + 'villa.jpg').then((t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; // (the UVs are Blender's: the default flip is right)
  });
  return (loadVillaAssets.p = Promise.all([loadMesh(BASE + 'villa.bin'), loadMesh(BASE + 'villa_mid.bin'), loadMesh(BASE + 'villa_far.bin'), tex,
    fetch(BASE + 'villa.json').then((r) => r.json())])
    .then(([hi, mid, far, map, meta]) => (A = { hi, mid, far, map, meta }))
    .catch((e) => { console.warn('villa:', e); return null; }));
}
/** The lot the villa needs (half-sizes in metres, along the street and away from it), once the assets are in. */
export const villaLot = () => (A ? { hw: A.meta.hw + 0.4, hd: A.meta.hd + 0.4 } : null);

let mats = null;
function materials() {
  if (mats) return mats;
  const walls = new THREE.MeshStandardMaterial({ map: A.map, roughness: 0.88, side: THREE.DoubleSide });
  if (STONE.ready) { // the scans' grain (kept faint: the baked colour already has the stone, the paint and the dirt) and relief
    walls.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, SU);
      sh.vertexShader = STONE_VERT_PARS + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + STONE_VERT)
        .replace('vStone = aStone;', 'vStone = vec4( 3.0, 0.37, 0.0, 0.0 );');
      sh.fragmentShader = STONE_FRAG + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 sAlb, sNw, sArm; int sL;
          stoneAt( vStW, normalize( vStN ) * ( gl_FrontFacing ? 1.0 : - 1.0 ), vStone.x, vStone.y, sAlb, sNw, sArm, sL );
          float sNear = 1.0 - smoothstep( 25.0, 60.0, length( cameraPosition - vStW ) );
          diffuseColor.rgb *= mix( vec3( 1.0 ), stoneTint( sAlb, vec4( uStMean[ sL ].rgb, 0.3 ) ), sNear );`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( 0.88, clamp( sArm.g * 1.05, 0.45, 1.0 ), sNear );')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize( mix( normal, ( viewMatrix * vec4( sNw, 0.0 ) ).xyz, 0.6 * sNear ) );');
    };
    walls.customProgramCacheKey = () => 'villa-stone-v1';
  }
  const glass = new THREE.MeshStandardMaterial({ map: A.map, color: '#9aa4a8', roughness: 0.08, metalness: 0.55, side: THREE.DoubleSide });
  const plain = new THREE.MeshStandardMaterial({ map: A.map, roughness: 0.9 });
  return (mats = { walls, glass, plain });
}

/**
 * Builds the villa on the lot `s` (nmworld.js findSite: cx, cz, a, c, s, y; its local +z faces the street). The house's body, the two
 * stairs and the fence are solid; the footprint goes on the map. It stands on a stone terrace levelled just above the lot's highest
 * ground. Returns { lod, deck }: the deck is the terrace's top, for the ground under feet and wheels (nmworld.js decks).
 */
export function buildVilla(scene, grid, s) {
  if (!A) return null;
  const { walls, glass, plain } = materials();
  const toW = (lx, lz) => [s.cx + lx * s.c + lz * s.s, s.cz - lx * s.s + lz * s.c];

  // ---- the terrace: the lot is levelled a little above its highest ground and held by a dressed stone retaining wall down to the
  // terrain all round, so the house never sinks into a slope; its top is paved and is ground to walk and drive on (the returned deck)
  const hx = A.meta.hw + 0.3, hz = A.meta.hd + 0.3;
  let lo = Infinity, hi = -Infinity;
  for (let lx = -hx; lx <= hx + 0.01; lx += hx / 8) for (let lz = -hz; lz <= hz + 0.01; lz += hz / 10) {
    const h = ground.y(...toW(lx, lz)); lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  const top = hi + 0.3, foot = lo - 0.8;   // a step up from the highest corner; the wall's foot well into the lowest
  s.y = top;
  {
    const geo = new THREE.BoxGeometry(hx * 2, top - foot, hz * 2), n = geo.attributes.position.count;
    const col = new Float32Array(n * 3), st = new Float32Array(n * 4), cream = new THREE.Color('#d6c9ab');
    for (let i = 0; i < n; i++) { col.set([cream.r, cream.g, cream.b], i * 3); st.set([0, 0.61, 0, 0], i * 4); } // the sandstone courses
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aStone', new THREE.BufferAttribute(st, 4));
    const terrace = new THREE.Mesh(geo, STONE.ready ? dressedMaterial() : new THREE.MeshStandardMaterial({ color: '#cdbf9f', roughness: 0.9 }));
    terrace.position.set(s.cx, (top + foot) / 2 - 0.02, s.cz); terrace.rotation.y = s.a;
    terrace.castShadow = terrace.receiveShadow = true; terrace.name = 'villa terrace'; scene.add(terrace);
  }

  const lod = new THREE.LOD(); lod.name = 'villa';
  lod.position.set(s.cx, s.y, s.cz); lod.rotation.y = s.a;
  for (const [mesh, dist, near] of [[A.hi, 0, true], [A.mid, 55, true], [A.far, 160, false]]) {
    const g = new THREE.Group();
    mesh.parts.forEach((geo, i) => {
      const m = new THREE.Mesh(geo, mesh.groups[i].id === 1 ? glass : near ? walls : plain);
      m.castShadow = true; m.receiveShadow = near; m.name = 'villa'; g.add(m);
    });
    lod.addLevel(g, dist);
  }
  lod.updateMatrixWorld(true);
  scene.add(lod);

  // solid: the house, the front stair, the side stair and the fence (with its two gateways open); [x0, z0, x1, z1, height] local boxes
  for (const [x0, z0, x1, z1, h, map] of A.meta.solids) {
    const [cx, cz] = toW((x0 + x1) / 2, (z0 + z1) / 2);
    const b = grid.add({ cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: s.a, h: s.y + h });
    if (map) b.lm = 'villa';   // the house's footprint is drawn on the map (atlas.js draws the landmarks' boxes)
  }
  return { lod, deck: { pad: true, cx: s.cx, cz: s.cz, hx, hz, a: s.a, c: s.c, s: s.s, y: top } };
}
