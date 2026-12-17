// The Puente de la Bahía: the bay bridge as a 1930s concrete arch bridge, modelled in Blender (tools/baybridge): a tied truss arch over
// the water, massive piers on round stepped cutwater drums with bronze plaques and crests, open-spandrel deck arches on the approaches,
// a pierced lattice balustrade, cast-iron globe lamps, and obelisk pylons at the ends. Two detail levels ('IRB1', as the hero
// buildings): assets/baybridge/baybridge.irb up close, baybridge_far.irb past FAR metres from its middle. The model is in the bridge's
// own frame (x along A->B from the middle, y the world's height, z across), so it is set at the middle of A-B and turned to its heading.
// The road on it is the game's own (nmroads.js); the parapets' collision and the deck the cars ride on stay in nmlandmarks.js.
import * as THREE from 'three';
import { fetchIRB } from './herobuildings.js';
import { NIGHT } from './city.js';

const DIR = 'assets/baybridge/';
const FAR = 330;

function texture(name, srgb) {
  const t = new THREE.TextureLoader().load(DIR + name);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The bridge's materials, in the exporter's order: 0 cast concrete, 1 plain concrete, 2 dressed blocks, 3 sidewalk slabs, 4 kerb granite,
 *  5 metal, 6 the opal globes (they light up after dark). */
function materials() {
  const tex = {};
  for (const k of ['cast', 'plain', 'block']) tex[k] = [texture(`bridge_${k}_diff.jpg`, true), texture(`bridge_${k}_nor.jpg`, false)];
  const conc = (k, rough = 0.86) => new THREE.MeshStandardMaterial({ vertexColors: true, map: tex[k][0], normalMap: tex[k][1], roughness: rough,
    metalness: 0, side: THREE.DoubleSide });
  const globe = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0, emissive: 0xffd9a0, emissiveIntensity: 0.12 });
  globe.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = NIGHT;
    sh.fragmentShader = 'uniform float uNight;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3( 1.0, 0.8, 0.52 ) * 3.0 * uNight;');
  };
  globe.customProgramCacheKey = () => 'bay bridge globe';
  return [conc('cast'), conc('plain'), conc('block'), conc('block', 0.92),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide }), globe];
}

/** Loads the bridge and sets it over the bay (async: the old flat deck is gone, the road and its collision are already there). */
export function addBayBridge(scene, { A, B }) {
  const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], ex = B[0] - A[0], ez = B[1] - A[1], L = Math.hypot(ex, ez);
  return Promise.all([fetchIRB(DIR + 'baybridge.irb'), fetchIRB(DIR + 'baybridge_far.irb')]).then(([near, far]) => {
    const mats = materials(), lod = new THREE.LOD();
    for (const [g, d] of [[near, 0], [far, FAR]]) {
      const m = new THREE.Mesh(g, mats);
      m.castShadow = m.receiveShadow = true;
      m.name = 'bay bridge';
      lod.addLevel(m, d);
    }
    lod.position.set(mid[0], 0, mid[1]);
    lod.rotation.y = Math.atan2(-ez / L, ex / L);   // the model's +x onto A->B (its +z then falls on the road's left-hand normal, as nmworld's)
    lod.name = 'bay bridge';
    scene.add(lod);
    return lod;
  }).catch((e) => console.warn('baybridge: not loaded,', e));
}

// ---- the model's layout (as tools/baybridge/bridge.py builds it), in metres along A->B (s) and across it (l, either side)
export const BAY = {
  P: [64, 250],            // the main piers (the arch springs from the pylons over them)
  RIB: 11.75,              // the arch ribs' and the hangers' line
  BAL: 14.15,              // the balustrade's centre line
  EDGE: 14.6,              // the deck's outer edge
  KERB: 9.62,              // the kerbs' faces (the sidewalks from there out)
  WALK: 0.2,               // the sidewalks' top over the road
};
const frame = ({ A, B, y0, y1, s0 = 0, s1 = 0 }) => {
  const ex = B[0] - A[0], ez = B[1] - A[1], L = Math.hypot(ex, ez), ux = ex / L, uz = ez / L;
  return { L, ux, uz, T0: s0, T1: L - s1, ang: Math.atan2(ux, uz), at: (s, l) => [A[0] + ux * s - uz * l, A[1] + uz * s + ux * l], y: (s) => y0 + (y1 - y0) * (s / L) };
};

/** Where the model's lamps are ([x, z, y] of each globe): the lamp standards on every eighth balustrade post, the pylons' candelabras and the end
 *  obelisks. The street lamps' night lights (daynight.js, lampfield.js) use them as they use the street lamps' bulbs. */
export function bayBridgeBulbs(br) {
  const f = frame(br), out = [];
  const a = f.T0 + 0.6, b = f.T1 - 0.6, n = Math.max(1, Math.round((b - a) / 2.5)), st = (b - a) / n;
  for (let i = 4; i <= n; i += 8) {
    const s = a + i * st;
    if (BAY.P.some((p) => Math.abs(s - p) <= 6)) continue;
    for (const e of [-1, 1]) { const [x, z] = f.at(s, e * BAY.BAL); out.push([x, z, f.y(s) + 6.5]); }
  }
  for (const p of BAY.P) for (const e of [-1, 1]) { const [x, z] = f.at(p, e * BAY.RIB); out.push([x, z, f.y(p) + 13.4]); }
  for (const s of [f.T0 + 2.5, f.T1 + 0.2]) for (const e of [-1, 1]) { const [x, z] = f.at(s, e * 15.6); out.push([x, z, f.y(s) + 9.4]); }
  return out;
}

/** The solid parts for the collision grid: the balustrades (on the deck's edges, past the sidewalks), the pylons over the main piers, the hangers
 *  and the end obelisks. Returns the sidewalks' deck (the ground under the walkers and the cars that mount the kerb), for nmworld's deckAt. */
export function bayBridgeCollision(grid, br) {
  const f = frame(br), { ang } = f;
  for (let s = f.T0; s < f.T1 - 1e-6; s += 6) for (const e of [-1, 1]) {
    const step = Math.min(6, f.T1 - s), [x, z] = f.at(s + step / 2, e * (BAY.BAL - 0.2));
    grid.add({ cx: x, cz: z, hx: 0.3, hz: step / 2 + 0.1, a: ang, h: f.y(s) + 1.45, small: true }); // (a box's local z runs along (sin a, cos a))
  }
  for (const p of BAY.P) for (const e of [-1, 1]) { const [x, z] = f.at(p, e * BAY.RIB); grid.add({ cx: x, cz: z, hx: 1.45, hz: 3.4, a: ang, h: f.y(p) + 9 }); }
  const Sa = BAY.P[0] + 3.2, Sb = BAY.P[1] - 3.2;
  for (let k = 1; k < 40; k++) for (const e of [-1, 1]) {
    const s = Sa + ((Sb - Sa) * k) / 40, [x, z] = f.at(s, e * BAY.RIB);
    grid.add({ cx: x, cz: z, hx: 0.32, hz: 0.32, a: ang, h: f.y(s) + 30, small: true });
  }
  for (const s of [f.T0 + 2.5, f.T1 + 0.2]) for (const e of [-1, 1]) { const [x, z] = f.at(s, e * 15.6); grid.add({ cx: x, cz: z, hx: 1.5, hz: 1.5, a: ang, h: f.y(s) + 9 }); }
  const [ax, az] = f.at(f.T0, 0), [bx, bz] = f.at(f.T1, 0), hw = BAY.BAL - 0.4;
  return { cut: true, lo: BAY.KERB, pts: [[ax, az], [bx, bz]], hs: [f.y(f.T0) + BAY.WALK, f.y(f.T1) + BAY.WALK], hw,
    x0: Math.min(ax, bx) - hw - 1, x1: Math.max(ax, bx) + hw + 1, z0: Math.min(az, bz) - hw - 1, z1: Math.max(az, bz) + hw + 1 };
}
