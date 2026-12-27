// What is under the bonnet when it is open or gone: the engine each car had, in its bay (tools/engines builds and bakes them in Blender). The big Americans have a V8, the '53 Chevrolet and the
// Kaiser trucks a straight six, the Volga a four. One mesh and one set of maps each, shared by every car of the kind; fetched the first time a car's bonnet is in danger, and drawn on the near
// model only. Until they are here (and if they cannot be had) the plain engine of parts.js bay() stands in.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const KIND = { chevy: 'i6', jeep: 'i6', truck: 'i6', armytruck: 'i6', volga: 'i4' }, have = {}, wait = {};
/** The mesh and the material of one of them (v8, i6, i4, bay), or null while it is on its way. */
function get(name) {
  if (!(name in wait)) wait[name] = new GLTFLoader().loadAsync(`assets/engines/${name}.glb`).then(async (g) => {
    let m = null; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh && !m) m = o; }); const geo = m.geometry.applyMatrix4(m.matrixWorld), mat = m.material; mat.side = THREE.FrontSide; mat.metalness = 0.62; mat.envMapIntensity = 0.8;   // (there is not much for bare metal to mirror under a bonnet: part of its colour is given as paint, or it would be black)
    mat.aoMapIntensity = 1; mat.name = 'engine'; for (const k of ['map', 'normalMap', 'roughnessMap']) if (mat[k]) mat[k].anisotropy = 4;
    geo.computeBoundingSphere(); const probe = new THREE.Mesh(geo, mat); probe.receiveShadow = true; await engines.ahead?.(probe); have[name] = { geo, mat };   // (only once the graphics card has it all: graphics.js ahead())
  }).catch((e) => { console.warn('engine', name, e); have[name] = false; });
  return have[name] || null;
}
// Where each car's bonnet opens (m, its own frame): how wide, from the bulkhead z0 to the radiator z1, and how high the lip is at either end (the bay lies along that line). k: the engine's size.
const FIT = { fifties: { w: 1.2, z0: 1.0, z1: 2.42, y0: 1.035, y1: 0.89, k: 1.12 }, muscle: { w: 1.28, z0: 0.88, z1: 2.28, y0: 0.945, y1: 0.82, k: 1.04 }, volga: { w: 1.24, z0: 0.98, z1: 2.11, y0: 1.15, y1: 1.05, k: 1.1 }, chevy: { w: 1.24, z0: 0.88, z1: 2.15, y0: 1.155, y1: 0.99, k: 1.08 } };
for (const m of ['sedan', 'coupe', 'cabrio', 'taxi', 'police']) FIT[m] = FIT.fifties;
export const engineOf = (model) => KIND[model] || 'v8';
/** ahead(object): makes sure that it can be drawn without a wait (main.js sets it). */
export const engines = { ahead: null };
/** The same for anything else a crash brings (one of each kind of material is enough); what is asked for before the game is up waits for main.js to call ready(). */
const early = [], known = new Set();
export function prepare(geo, mat) {
  const key = [mat.type, mat.name, mat.side, mat.transparent, mat.vertexColors, !!mat.map, !!mat.normalMap, !!mat.envMap, Object.keys(geo.attributes).sort(), mat.customProgramCacheKey()].join('|'); if (known.has(key)) return; known.add(key);
  const o = new THREE.Mesh(geo, mat); o.castShadow = o.receiveShadow = true; if (engines.ahead) engines.ahead(o); else early.push(o);
}
export function ready(ahead) { engines.ahead = ahead; for (const o of early.splice(0)) ahead(o); }
/** All of them, one after the other, once the game has loaded. */
export async function fetchEngines() { for (const n of ['bay', 'v8', 'i6', 'i4']) { get(n); await wait[n]; } }
/** Asked for ahead of need. */
export function fetchEngine(model) { if (!FIT[model]) return; get(engineOf(model)); get('bay'); }
/** A group with the bay stretched to the car's opening and the engine, which stands with its radiator at the nose. Null while they load; false: there are none for this car. */
export function engineBay(model) {
  const fit = FIT[model]; if (!fit) return false;
  const e = get(engineOf(model)), b = get('bay'); if (have[engineOf(model)] === false || have.bay === false) return false; if (!e || !b) return null;
  const { w, y0, y1, z0, z1, k } = fit, L = z1 - z0, g = new THREE.Group(); g.name = 'engine bay'; const bay = new THREE.Mesh(b.geo, b.mat), eng = new THREE.Mesh(e.geo, e.mat);
  g.position.set(0, y0, z0); g.rotation.x = Math.atan2(y0 - y1, L); bay.scale.set(w / 1.24, k, L / 1.35); eng.scale.setScalar(k); eng.position.set(0, -0.004, L - 0.02); for (const m of [bay, eng]) { m.castShadow = false; m.receiveShadow = true; g.add(m); } g.userData.engine = eng; g.userData.bay = bay; return g;
}
