// La Quinta: a big eclectic villa of about 1915 gone to ruin in the Zona Industrial, after the user's photo. A raised portico of six fluted
// columns (paired at the corners) carries a balcony whose broken balustrade is mended with an iron pipe; tall shuttered windows under
// pediments, a heavy cornice, an attic with pedestals and a scrolled crest; a one-storey wing with a pale blue door, a two-storey wing
// fallen to the brick, a grey concrete annex built on in front of it. Its lot is part of the picture: a half-fallen front wall, chain-link
// on concrete posts, a dirt yard with rubble, oil drums, blocks and an old sedan on blocks, a neighbour's plank shack with a tin roof, a
// block shed, a water tank, washing on a line, two wooden poles with sagging cables; palms and bushes (the game's own) in the yard, and in
// its corner one of the game's own cars, long since burnt out (wreck.js; main.js parks it where `s.wrecks` says).
// Made by the Blender scripts in tools/quinta and baked by tools/quinta/export_quinta.py:
//   assets/quinta/quinta.bin, _mid.bin, _far.bin   the lot near to far (IRM1, meshbin.js; group 0 opaque, 1 glass, 2 chain-link)
//   assets/quinta/quinta.jpg       the baked colour (procedural materials with their dirt, under baked occlusion)
//   assets/quinta/quinta_nor.jpg   the baked relief (brick joints, peeled render, boards, rust) as a tangent-space normal map
//   assets/quinta/quinta.json      the lot's half-sizes, the solids, the decks, the palms, the burnt-out car's place, the gate
// The lot's frame: metres, y up, its middle at the origin, the street side on +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadMesh } from './meshbin.js';
import { ground } from './ground.js';
import { sceneryParts, depthMaterial, registerTree } from './foliage.js';
import { BIG, SHADOW } from './shadows.js';

const BASE = 'assets/quinta/';
const DIST = [0, 45, 130];          // metres: where the mid and far levels take over
let A = null;

/** Loads the meshes, the two maps and the layout (once). Resolves null (and no Quinta) if they cannot be loaded. */
export function loadQuinta() {
  if (loadQuinta.p) return loadQuinta.p;
  const tex = (f, srgb) => new THREE.TextureLoader().loadAsync(BASE + f).then((t) => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8; return t;                          // (Blender's UVs: the default flip is right)
  });
  return (loadQuinta.p = Promise.all([loadMesh(BASE + 'quinta.bin'), loadMesh(BASE + 'quinta_mid.bin'), loadMesh(BASE + 'quinta_far.bin'),
    tex('quinta.jpg', true), tex('quinta_nor.jpg', false), fetch(BASE + 'quinta.json').then((r) => r.json())])
    .then(([hi, mid, far, map, nor, meta]) => (A = { hi, mid, far, map, nor, meta }))
    .catch((e) => { console.warn('quinta:', e); return null; }));
}

/** The lot it needs (half-sizes in metres, along the street and away from it), once the assets are in. */
export const quintaLot = () => (A ? { hw: A.meta.hw + 0.3, hd: A.meta.hd + 0.3 } : null);

/** Chain-link: a diamond mesh of galvanised wire, 10 cm a diamond, cut out by its alpha (the UVs on the fence are metres). */
function chainTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = '#fff'; g.lineWidth = 5; g.lineCap = 'round';
  for (const [a, b, p, q] of [[0, 0, 64, 64], [64, 0, 0, 64], [-64, 0, 64, 128], [0, -64, 128, 64], [128, 0, 0, 128], [64, -64, -64, 64]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(p, q); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); t.anisotropy = 8;
  return t;
}

let mats = null;
function materials() {
  if (mats) return mats;
  // double-sided: the generated sheets are not all wound one way
  const walls = new THREE.MeshStandardMaterial({ map: A.map, normalMap: A.nor, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.9, side: THREE.DoubleSide });
  const mid = new THREE.MeshStandardMaterial({ map: A.map, normalMap: A.nor, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.9, side: THREE.DoubleSide });
  const plain = new THREE.MeshStandardMaterial({ map: A.map, roughness: 0.92, side: THREE.DoubleSide });
  const glass = new THREE.MeshStandardMaterial({ map: A.map, color: '#9aa4a8', roughness: 0.1, metalness: 0.5, side: THREE.DoubleSide });
  const chain = new THREE.MeshStandardMaterial({ color: '#8a8b88', alphaMap: chainTexture(), alphaTest: 0.5, metalness: 0.55, roughness: 0.5, side: THREE.DoubleSide });
  for (const m of [walls, mid, plain, glass, chain]) m.name = 'quinta';
  return (mats = { walls, mid, plain, glass, chain });
}

/** The yard's ground beyond the model (out to the pavement) and its foundation: packed earth on top, rough concrete on the sides. */
function slabGeometry(boxes, foot) {
  const earth = new THREE.Color('#6f5a45'), side = new THREE.Color('#7b766d'), damp = side.clone().multiplyScalar(0.62), parts = [];
  for (const [x0, z0, x1, z1, y] of boxes) {
    const g = new THREE.BoxGeometry(x1 - x0, y - foot, z1 - z0).translate((x0 + x1) / 2, (y + foot) / 2, (z0 + z1) / 2);
    const p = g.attributes.position, nr = g.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      if (nr.getY(i) > 0.5) c.copy(earth); else c.copy(side).lerp(damp, THREE.MathUtils.clamp((y - p.getY(i)) / 1.2, 0, 1));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  return mergeGeometries(parts);
}

/**
 * Builds a Quinta on the lot `s` (nmworld.js findSite: cx, cz, a, c, s, hw, hd; its local +z faces the street). The lot is levelled just
 * above its highest ground (the model's own skirt and a concrete foundation reach down to the lowest), and its yard runs on to the
 * pavement, with steps down at the gate where the pavement lies lower. Every wall, the car, the poles and the posts are solid; the house's
 * footprint goes on the map. Returns { lod, decks } (the yard and its steps, for the ground under feet and wheels).
 */
export function buildQuinta(scene, grid, s, name = 'quinta') {
  if (!A) return null;
  const M = materials(), meta = A.meta;
  const toW = (lx, lz) => [s.cx + lx * s.c + lz * s.s, s.cz - lx * s.s + lz * s.c];
  const hx = meta.hw, hz = meta.hd, zWalk = s.hd + 1.5 + 0.08;   // (the pavement's outer edge, under its skirt)
  let lo = Infinity, hi = -Infinity;
  for (let lx = -hx; lx <= hx + 0.01; lx += hx / 10) for (let lz = -hz; lz <= zWalk + 0.01; lz += (zWalk + hz) / 12) {
    const h = ground.y(...toW(lx, lz)); lo = Math.min(lo, h); if (lz <= hz) hi = Math.max(hi, h);
  }
  const [g0, g1] = meta.gate, gm = (g0 + g1) / 2;
  const walkAt = (lx) => ground.y(...toW(lx, zWalk + 0.4)) + 0.18;     // the pavement's top (nmroads: lift + WALK_Y)
  const top = Math.max(hi + 0.04, walkAt(gm) + 0.02);
  s.y = top;

  // ---- the band from the model's front edge to the pavement (level with the yard, steps down at the gate), and the foundation
  // (the foundation: its top just under the model's yard, its sides 4 cm inside the model's skirt, so the two never fight)
  const STEP = 0.15, decks = [], boxes = [[-hx + 0.04, -hz + 0.04, hx - 0.04, hz - 0.04, top - 0.06]];
  const rise = top - walkAt(gm), n = Math.max(0, Math.round(rise / STEP));
  const depth = Math.min(0.34, (zWalk - hz) / Math.max(n, 1));
  boxes.push([-hx, hz, g0, zWalk, top], [g1, hz, hx, zWalk, top]);
  let z = zWalk;
  for (let i = 1; i <= n; i++) {             // from the pavement up: each tread a box
    const y = top - rise + (rise * i) / n, z0 = i === n ? hz : z - depth;
    boxes.push([g0, z0, g1, z, y]); decks.push([g0, z0, g1, z, y]); z = z0;
  }
  if (!n) boxes.push([g0, hz, g1, zWalk, top]);
  const slab = new THREE.Mesh(slabGeometry(boxes, Math.min(lo, top - 1.2) - 0.5), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  slab.position.set(s.cx, 0, s.cz); slab.rotation.y = s.a; slab.receiveShadow = true; slab.castShadow = true;
  slab.name = name + ' ground'; scene.add(slab);

  // ---- the model, three levels. None of them casts: the far level's shapes (12k triangles, every wall, cornice and column) cast for all
  // three, drawn only into the shadow maps (shadows.js: layer SHADOW, which the camera does not see; BIG for the far cascades), so each
  // cascade draws an eighth of the near level's triangles for the same shadow
  const lod = new THREE.LOD(); lod.name = name;
  lod.position.set(s.cx, top, s.cz); lod.rotation.y = s.a;
  [[A.hi, M.walls], [A.mid, M.mid], [A.far, M.plain]].forEach(([mesh, wall], k) => {
    const g = new THREE.Group();
    mesh.parts.forEach((geo, i) => {
      const id = mesh.groups[i].id, m = new THREE.Mesh(geo, id === 1 ? M.glass : id === 2 ? M.chain : wall);
      m.castShadow = false; m.receiveShadow = k < 2; m.name = name; g.add(m);
    });
    lod.addLevel(g, DIST[k]);
  });
  A.far.parts.forEach((geo, i) => {
    if (A.far.groups[i].id === 2) return;
    const m = new THREE.Mesh(geo, M.plain);
    m.castShadow = true; m.receiveShadow = false; m.layers.set(SHADOW); m.layers.enable(BIG); m.name = name + ' shadow';
    lod.add(m);        // (a child of the LOD that is not one of its levels: always there)
  });
  lod.updateMatrixWorld(true);
  scene.add(lod);

  // ---- the yard's palms and bushes: the game's own (they sway in the wind), the near look
  const byKind = new Map();
  for (const [x, z, sc, kind] of meta.palms) (byKind.get(kind) || byKind.set(kind, []).get(kind)).push([x, z, sc]);
  const trees = new THREE.Group(); trees.name = name + ' trees';
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  for (const [kind, list] of byKind) {
    for (const [geo, mat] of sceneryParts(kind, 0)) {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, z, sc], i) => {
        const [wx, wz] = toW(x, z);
        m.setMatrixAt(i, M4.compose(V.set(wx, top - 0.05, wz), Q.setFromAxisAngle(Y, (x * 7.3 + z * 3.1) % 6.28), SC.set(sc, sc, sc)));
      });
      m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = depthMaterial(mat);
      m.computeBoundingSphere(); trees.add(m);
    }
    if (kind !== 'bush') for (const [x, z, sc] of list) {
      const [wx, wz] = toW(x, z);
      registerTree(wx, wz, kind, sc);
      grid.add({ cx: wx, cz: wz, hx: 0.22, hz: 0.22, a: 0, h: top + 6, small: true });
    }
  }
  slab.userData.at = trees.userData.at = [s.cx, s.cz];   // (for the streamer: the trees are in world space)
  scene.add(trees);

  // ---- solid: the house's blocks, the shack, the shed, the walls and fences, the car, the poles and the tank ([x0, z0, x1, z1, top, map])
  for (const [x0, z0, x1, z1, h, map] of meta.solids) {
    const [cx, cz] = toW((x0 + x1) / 2, (z0 + z1) / 2);
    const b = grid.add({ cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: s.a, h: top + h, small: h < 1.2 });
    if (map) b.lm = name;          // (atlas.js draws the landmarks' boxes on the map)
  }
  const pad = ([x0, z0, x1, z1, y]) => { const [cx, cz] = toW((x0 + x1) / 2, (z0 + z1) / 2); return { pad: true, cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: s.a, c: s.c, s: s.s, y }; };
  // the decks: the portico and its steps first, the steps from the pavement, then the whole yard (the first pad holding a point gives its height)
  // the burnt-out car's place in the world: [x, z, heading] (the game's own wreck, parked by main.js once the cars are made)
  s.wrecks = (meta.wrecks || []).map(([x, z, h]) => [...toW(x, z), h + s.a]);
  const own = (meta.decks || []).map(([x0, z0, x1, z1, h]) => [x0, z0, x1, z1, top + h]);
  return { lod, slab, trees, decks: [...own.map(pad), ...decks.map(pad), pad([-hx, -hz, hx, zWalk, top])] };
}
