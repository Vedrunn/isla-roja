// The villa in Vedado: a weathered two-storey classical house (curved corner balcony, two loggias of slender columns, turned stone
// balustrades, the broad front stair and the side stair, water tanks on the roof, an iron fence along the street). It is made by the
// Blender add-on in tools/villa (architectural_generator.py) and baked for the game by tools/villa/export_villa_for_game.py:
//   assets/villa/villa.bin, villa_mid.bin, villa_far.bin  the model, near to far (IRM1, meshbin.js; group 0 opaque, group 1 glass)
//   assets/villa/villa.jpg   the baked colour: the add-on's procedural materials with their dirt and streaks, under baked occlusion
//   assets/villa/villa.json  the lot's half-sizes, the house's body and the export's origin (metres; y up; the street side on +z)
// Close to the camera the city's stone scans (stone.js) add their grain, relief and roughness under the baked colour.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
  // the two-sided parts' shadows have a material of their own, so that its program is built when the game loads (graphics.js drawAll): on
  // three's shared one, which of its programs gets built depends on what happened to be drawn before, and the game stood still for it later
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  return (mats = { walls, glass, plain, depth });
}

/**
 * Builds the villa on the lot `s` (nmworld.js findSite: cx, cz, a, c, s, y; its local +z faces the street). The house's body, the two
 * stairs and the fence are solid; the footprint goes on the map. It stands on a stone terrace levelled just above the lot's highest
 * ground. Returns { lod, decks }: the terrace's top and its steps, for the ground under feet and wheels (nmworld.js decks).
 */
export function buildVilla(scene, grid, s) {
  if (!A) return null;
  const { walls, glass, plain, depth } = materials();
  const toW = (lx, lz) => [s.cx + lx * s.c + lz * s.s, s.cz - lx * s.s + lz * s.c];

  // ---- the terrace: the house's ground, levelled just above the highest ground under the house (so it never sinks into a slope)
  // and at least two steps above the pavement at the front gate. It reaches out to the pavement's edge, held by a low wall of the
  // house's own stone (darker where the damp rises from the ground), with flights of steps down to the pavement at the two gateways.
  // Its top and its steps are ground to walk and drive on (the returned decks).
  const hx = A.meta.hw + 0.3, zBack = -(A.meta.hd + 0.3), zFence = A.meta.hd + 0.3, zWalk = s.hd + 1.5 + 0.08; // (the pavement's outer edge, under its skirt)
  const fence = A.meta.solids.filter((b) => b[1] > A.meta.hd - 0.8).sort((p, q) => p[0] - q[0]);
  const gates = []; for (let i = 1; i < fence.length; i++) if (fence[i][0] - fence[i - 1][2] > 1) gates.push([fence[i - 1][2], fence[i][0]]);
  const [house] = A.meta.solids;
  let lo = Infinity, underHouse = -Infinity;
  for (let lx = -hx; lx <= hx + 0.01; lx += hx / 8) for (let lz = zBack; lz <= zWalk + 0.01; lz += (zWalk - zBack) / 12) {
    const h = ground.y(...toW(lx, lz)); lo = Math.min(lo, h);
    if (lx >= house[0] - 0.5 && lx <= house[2] + 0.5 && lz >= house[1] - 0.5 && lz <= 8.8) underHouse = Math.max(underHouse, h);  // the house and its stairs
  }
  const walkAt = (lx) => ground.y(...toW(lx, zWalk + 0.4)) + 0.18;   // the pavement's top (nmroads: lift + WALK_Y)
  const STEP = 0.15, TREAD = 0.34;
  const top = Math.max(underHouse + 0.05, gates.length ? walkAt((gates[0][0] + gates[0][1]) / 2) + 2 * STEP : -Infinity), foot = lo - 0.7;
  s.y = top;
  const boxes = [[-hx, zBack, hx, zFence, top]], decks = [];
  // the band between the fence and the pavement: level, except the steps down to the pavement at each gateway
  let x = -hx;
  for (const [g0, g1] of gates) {
    boxes.push([x, zFence, g0, zWalk, top]);
    const rise = top - walkAt((g0 + g1) / 2), n = Math.max(0, Math.round(Math.abs(rise) / STEP));
    const depth = Math.min(TREAD, (zWalk - zFence) / Math.max(n, 1));
    let z = zWalk;
    for (let i = 1; i <= n; i++) {              // from the pavement up (or down, where the pavement stands higher): each tread a box
      const y = top - rise + (rise * i) / n, z0 = i === n ? zFence : z - depth;
      boxes.push([g0, z0, g1, z, y]); decks.push([g0, z0, g1, z, y]); z = z0;
    }
    if (!n) boxes.push([g0, zFence, g1, zWalk, top]);
    x = g1;
  }
  boxes.push([x, zFence, hx, zWalk, top]);
  {
    const stone = new THREE.Color('#9a8a70'), paving = new THREE.Color('#857c70'), damp = stone.clone().multiplyScalar(0.6), parts = [];
    for (const [x0, z0, x1, z1, y] of boxes) {
      const g = new THREE.BoxGeometry(x1 - x0, y - foot, z1 - z0).translate((x0 + x1) / 2, (y + foot) / 2 - 0.01, (z0 + z1) / 2);
      const p = g.attributes.position, nr = g.attributes.normal, n = p.count, col = new Float32Array(n * 3), st = new Float32Array(n * 4), c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const t = THREE.MathUtils.clamp((y - p.getY(i)) / 0.9, 0, 1);   // the damp: darker down the wall, from the top's edge to the ground
        if (nr.getY(i) > 0.5) c.copy(paving); else c.copy(stone).lerp(damp, t);   // the paving on top: worn and grey, like the house's steps
        col.set([c.r, c.g, c.b], i * 3); st.set([0, 0.61, 0, 0], i * 4);   // the sandstone courses
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aStone', new THREE.BufferAttribute(st, 4));
      parts.push(g.index ? g.toNonIndexed() : g);
    }
    const terrace = new THREE.Mesh(mergeGeometries(parts), STONE.ready ? dressedMaterial() : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    terrace.position.set(s.cx, 0, s.cz); terrace.rotation.y = s.a;
    terrace.castShadow = terrace.receiveShadow = true; terrace.name = 'villa terrace'; scene.add(terrace);
  }

  const lod = new THREE.LOD(); lod.name = 'villa';
  lod.position.set(s.cx, s.y, s.cz); lod.rotation.y = s.a;
  for (const [mesh, dist, near] of [[A.hi, 0, true], [A.mid, 55, true], [A.far, 160, false]]) {
    const g = new THREE.Group();
    mesh.parts.forEach((geo, i) => {
      const m = new THREE.Mesh(geo, mesh.groups[i].id === 1 ? glass : near ? walls : plain);
      m.castShadow = true; m.receiveShadow = near; m.name = 'villa'; g.add(m);
      if (m.material.side === THREE.DoubleSide) m.customDepthMaterial = depth;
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
  // the decks: the steps first (the first pad that holds a point gives its height), then the whole terrace
  const pad = ([x0, z0, x1, z1, y]) => { const [cx, cz] = toW((x0 + x1) / 2, (z0 + z1) / 2); return { pad: true, cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: s.a, c: s.c, s: s.s, y }; };
  return { lod, decks: [...decks.map(pad), pad([-hx, zBack, hx, zWalk, top])] };
}
