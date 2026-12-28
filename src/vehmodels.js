// The army's vehicles, modelled in Blender (tools/vehicles/: amx30.py, m715.py, cheyenne.py; textures made by maketex.py) and loaded here as GLB:
//   assets/vehicles/amx30.glb      AMX-30 main battle tank, camouflage green (the tank: car.js `tank`)
//   assets/vehicles/m715.glb       Kaiser Jeep M715 1.25-ton truck, olive drab with a canvas top (the army jeep: car.js `jeep`)
//   assets/vehicles/cheyenne.glb   AH-56 Cheyenne gunship, olive drab with ARMY and a star on both sides (the army's gunship and the three helicopters at the airport)
//   assets/vehicles/<name>.json    which texture each material wears (assets/vehicles/tex/*.jpg), see texturize()
// The models are plain meshes with flat colours; the surface textures (camouflage, worn paint, wood grain, canvas weave, rubber, scratched steel) are laid on in the
// shader from each mesh's own coordinates (box mapping: three planes blended by the normal, no UV maps), the same way the Blender previews show them.
// Nodes the game moves are named in the model: wheel_* (axle on X), turret and gun (tank), rotor and prop (Cheyenne), gear (Cheyenne's wheels).
// If a file cannot be loaded the game keeps its old box-built versions (car.js, response.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { scarred } from './physics/deform.js';
import { starred } from './physics/marks.js';
import { prepare } from './physics/engines.js';
import { driverFigure } from './carkit.js';
import { Cabin, hasCabin } from './interiors.js';

const BASE = 'assets/vehicles/';
const NAMES = ['amx30', 'm715', 'cheyenne'];
const MODELS = {};                       // name -> the loaded scene (cloned for every vehicle)
const INFO = {};                         // name -> its JSON (the materials' textures, the tank's track path)
const texCache = new Map();
/** The materials of the lamps: the game brightens them after dark (car.js setCarGlow). */
export const LAMPS = { head: [], tail: [], amber: [] };

const FRAG = /* glsl */ `
{
  vec3 vbp = vec3(vVPos.x, -vVPos.z, vVPos.y), vbn = vec3(vVNor.x, -vVNor.z, vVNor.y);      // glTF's axes back to Blender's, so the maps lie the way they do in the previews
  vec3 vw = pow(abs(vbn), vec3(4.0)); vw /= (vw.x + vw.y + vw.z + 1e-5);
  vec3 vp = vbp * uVScale;
  vec3 vt = texture2D(uVTex, vp.yz).rgb * vw.x + texture2D(uVTex, vp.xz).rgb * vw.y + texture2D(uVTex, vp.xy).rgb * vw.z;
  #ifdef VTEX_ALBEDO
    diffuseColor.rgb = mix(diffuseColor.rgb, vt, uVK);
  #else
    diffuseColor.rgb *= mix(vec3(1.0), vt * 1.25, uVK);
  #endif
}
`;

/** Lay texture `tex` on material `m` from the mesh's own coordinates. mode 'albedo': the map is the colour; 'mul': it multiplies the colour (neutral at 0.8). */
function texturize(m, tex, scale, mode, strength) {
  const u = { uVTex: { value: tex }, uVScale: { value: 1 / scale }, uVK: { value: strength } }, albedo = mode === 'albedo';
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    before?.call(m, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec3 vVPos; varying vec3 vVNor;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvVPos = position; vVNor = normal;');
    sh.fragmentShader = `${albedo ? '#define VTEX_ALBEDO\n' : ''}uniform sampler2D uVTex; uniform float uVScale; uniform float uVK; varying vec3 vVPos; varying vec3 vVNor;\n`
      + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG}`);
  };
  m.customProgramCacheKey = () => `vtex-${albedo ? 'a' : 'm'}`;
  m.needsUpdate = true;
}

function loadTexture(name, srgb) {
  const k = name + srgb;
  if (!texCache.has(k)) {
    texCache.set(k, new THREE.TextureLoader().loadAsync(`${BASE}tex/${name}.jpg`).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
    }));
  }
  return texCache.get(k);
}

/** Loads the three models and their textures (once). Resolves false (and the game keeps its old vehicles) if anything fails. */
export function loadVehicleModels() {
  if (loadVehicleModels.p) return loadVehicleModels.p;
  const gl = new GLTFLoader();
  return (loadVehicleModels.p = Promise.all(NAMES.map(async (name) => {
    const [gltf, info] = await Promise.all([gl.loadAsync(`${BASE}${name}.glb`), fetch(`${BASE}${name}.json`).then((r) => r.json())]);
    const mats = new Map();
    gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = o.frustumCulled; (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.set(m.name, m)); } });
    for (const [mn, d] of Object.entries(info.materials || {})) {
      const m = mats.get(mn); if (!m) continue;
      texturize(m, await loadTexture(d.tex, d.mode === 'albedo'), d.scale, d.mode, d.strength);
    }
    for (const m of mats.values()) {
      if (m.name === 'lamp') LAMPS.head.push(m); else if (m.name === 'tail') LAMPS.tail.push(m); else if (m.name === 'amber') LAMPS.amber.push(m);
      if (m.transparent) { m.depthWrite = false; starred(m); } else if (!/^(lamp|tail|amber)$/.test(m.name)) scarred(m);   // (now: done at the first crash its shader would have to be built again then)
    }
    MODELS[name] = gltf.scene; INFO[name] = info;
    if (name === 'cheyenne') MODELS.cheyenne_police = await variant(name, info, { paint: '#ecebe3', belly: '#2a5aa8' }, /^(army|flash|flash_arrow|roundel|missile|missile_nose|pod|pod_nose|pylon|chin_gun|chin_gun_collar|chin_turret)\d*$/);
  })).then(() => { for (const m of Object.values(MODELS)) m.traverse((o) => { if (o.isMesh && !Array.isArray(o.material)) prepare(o.geometry, o.material); }); return true; }).catch((e) => { console.warn('vehicles:', e); for (const k of Object.keys(MODELS)) delete MODELS[k]; return false; }));
}

/**
 * A copy of a loaded model in other paint: the materials named in `tints` get their own copy in the new colour (and the same texture again), the nodes whose names match `hide` are not drawn.
 * (The police helicopter is the Cheyenne in white and blue, without the army's lettering, the roundels, the missiles and the guns.)
 */
async function variant(name, info, tints, hide) {
  const scene = MODELS[name].clone(true), own = new Map();
  const mine = (m) => {
    if (!tints[m.name]) return m;
    if (!own.has(m)) {
      const c = m.clone(); c.color.set(tints[m.name]); const d = info.materials?.[m.name];
      if (d) loadTexture(d.tex, d.mode === 'albedo').then((t) => texturize(c, t, d.scale, d.mode, d.strength));
      own.set(m, c);
    }
    return own.get(m);
  };
  scene.traverse((o) => {
    if (hide.test(o.name)) o.visible = false;
    if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(mine) : mine(o.material);
  });
  return scene;
}

export const haveVehicle = (name) => !!MODELS[name];
/** After dark the lamps of these models glow brighter (k: 0 by day, 1 at night). */
export function setVehicleGlow(k) {
  for (const m of LAMPS.head) m.emissiveIntensity = 0.7 + 2.3 * k;
  for (const m of LAMPS.tail) m.emissiveIntensity = 0.5 + 1.0 * k;
  for (const m of LAMPS.amber) m.emissiveIntensity = 0.6 + 0.8 * k;
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
/**
 * Take node `node` out of a model whose root is turned (Blender's nose-to-+Z half turn) and put it in a wrapper of its own at the same place, so the game can turn the
 * WRAPPER about its own axes (the wheel's axle is the wrapper's x, a turret turns about the wrapper's y) without undoing the model's orientation.
 * Returns { piv, spin }: `piv` (steers about y) holds `spin` (turns about x) which holds the node.
 */
function lift(body, node) {
  body.updateMatrixWorld(true);
  _m.copy(node.matrixWorld).decompose(_p, _q, _s);
  node.parent.remove(node);
  const piv = new THREE.Group(), spin = new THREE.Group();
  piv.position.copy(_p); piv.add(spin); body.add(piv);
  node.position.set(0, 0, 0); node.quaternion.copy(_q); node.scale.copy(_s); spin.add(node);
  return { piv, spin, node };
}

// glTF's axes (y up, z back) are Blender's turned: (x, y, z)blender -> (x, z, -y). A pad's pose is worked out in Blender's frame and carried over.
const _C = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1), _Ci = _C.clone().invert();
const _mb = new THREE.Matrix4(), _mt = new THREE.Matrix4(), _ax = new THREE.Vector3(1, 0, 0), _ay = new THREE.Vector3(), _az = new THREE.Vector3();

/** The two tracks of the tank: one pad (the model's 'trackpad') repeated round the loop the belt follows, run along it as the wheels turn. */
class TrackBelt {
  constructor(parts, d, parent) {
    this.d = d; this.n = d.n; this.cum = [0]; this.meshes = [];
    for (let i = 0; i < d.path.length; i++) { const a = d.path[i], b = d.path[(i + 1) % d.path.length]; this.cum.push(this.cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    this.len = this.cum[d.path.length]; this.step = this.len / this.n;
    for (const side of [1, -1]) {                                   // +1 the model's right-hand track, -1 its left
      const group = [];
      for (const p of parts) { const im = new THREE.InstancedMesh(p.geometry, p.material, this.n); im.frustumCulled = false; im.castShadow = true; parent.add(im); group.push(im); }
      this.meshes.push({ side, group });
    }
    this.run(0, 0);
  }
  /** Where the belt is at arc length s: Blender-frame position (y, z) and tangent (ty, tz). */
  at(s, out) {
    const P = this.d.path, c = this.cum; s = ((s % this.len) + this.len) % this.len;
    let lo = 0, hi = P.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c[m] <= s) lo = m; else hi = m - 1; }
    const a = P[lo], b = P[(lo + 1) % P.length], l = c[lo + 1] - c[lo], f = l ? (s - c[lo]) / l : 0;
    out[0] = a[0] + (b[0] - a[0]) * f; out[1] = a[1] + (b[1] - a[1]) * f; out[2] = l ? (b[0] - a[0]) / l : 1; out[3] = l ? (b[1] - a[1]) / l : 0;
  }
  /** `dr`, `dl`: how far (m) the right and the left track have run (the car's wheel turns times its radius). The belt's lower run goes backwards as the vehicle goes forwards. */
  run(dr, dl) {
    const o = [0, 0, 0, 0];
    for (const { side, group } of this.meshes) {
      const dist = side > 0 ? dr : dl;
      for (let i = 0; i < this.n; i++) {
        this.at(i * this.step + this.step * 0.5 - dist, o);
        _ay.set(0, o[2], o[3]); _az.set(0, o[3], -o[2]);
        _mb.makeBasis(_ax, _ay, _az).setPosition(side * this.d.x, o[0], o[1]);
        _mt.copy(_C).multiply(_mb).multiply(_Ci);
        for (const im of group) im.setMatrixAt(i, _mt);
      }
      for (const im of group) im.instanceMatrix.needsUpdate = true;
    }
    this.dr = dr; this.dl = dl;
  }
}

const TANK_R = { road: 0.38, idler: 0.33, sprocket: 0.35, roller: 0.105 };

// The truck's place at the wheel: the figure in the seat, and the steering wheel (centre, the rim's middle line, how far it leans), as tools/interiors has them.
const TRUCK = { driver: { x: 0.42, y: 1.347, z: -0.125 }, helm: { x: 0.42, y: 1.5, z: 0.28, Rc: 0.2, tilt: 0.62 }, paint: '#565c42' }, CAB_FAR = 45;
/** What carkit.js's CarLOD is to a car's cabin: told by the renderer where the camera is. The model itself has one level; its cabin is not drawn beyond CAB_FAR metres. */
class CabHost extends THREE.LOD {
  constructor() { super(); this.far = false; this.cabin = null; }
  getCurrentLevel() { return this.far ? 1 : 0; }
  update(camera) { this.far = _p.setFromMatrixPosition(this.matrixWorld).distanceToSquared(_s.setFromMatrixPosition(camera.matrixWorld)) > CAB_FAR * CAB_FAR; this.cabin.update(camera); }
}
function truckCab(body) {
  if (!hasCabin('m715')) return {};
  const h = TRUCK.helm, pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(h.x, h.y, h.z); pivot.add(spin); body.add(pivot);
  const sn = Math.sin(h.tilt), cs = Math.cos(h.tilt);
  const helm = { pivot, spin, Rc: h.Rc, u: new THREE.Vector3(0, cs, sn), n: new THREE.Vector3(0, -sn, cs), angle: 0, turn(a) { this.angle = a; spin.quaternion.setFromAxisAngle(this.n, a); spin.updateMatrix(); } };
  const host = new CabHost(); body.add(host); host.cabin = new Cabin('m715', { lod: host, helm, body }, TRUCK.paint, TRUCK.paint);
  const seat = driverFigure(TRUCK.driver); body.add(seat);
  return { seat, helm, interior: host.cabin };
}

/** A vehicle from the model files: { group, body, wheels, pivots, lights } in the shape car.js builds its own. kind: 'tank' (the AMX-30), anything else (the M715). */
export function buildVehicle(kind, spec) {
  const src = MODELS[kind === 'tank' ? 'amx30' : 'm715']; if (!src) return null;
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const root = src.clone(true); body.add(root);
  const wheels = [], pivots = [];
  if (kind !== 'tank') {
    // [front left, front right, rear left, rear right]: the game's +x is the driver's (left) side, which is the model's -X (the right-hand side is the model's +X)
    for (const n of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
      const w = lift(body, root.getObjectByName(n));
      wheels.push(w.spin); if (n.startsWith('wheel_f')) pivots.push(w.piv);
    }
  } else {
    const names = []; root.traverse((o) => { if (o.name.startsWith('wheel_')) names.push(o.name); });
    for (const n of names) {
      const w = lift(body, root.getObjectByName(n));
      const type = n.split('_')[1];
      w.spin.userData.spinK = spec.wheelR / TANK_R[type]; w.spin.userData.side = /_L/.test(n) ? 1 : -1;   // (the model's left is the game's +x)
      wheels.push(w.spin);
    }
    const pad = root.getObjectByName('trackpad'), parts = [];
    if (pad && INFO.amx30?.track) {
      pad.traverse((o) => { if (o.isMesh) parts.push({ geometry: o.geometry, material: o.material }); });
      pad.parent.remove(pad);
      body.userData.tracks = new TrackBelt(parts, INFO.amx30.track, root.getObjectByName('ROOT') || root);
    }
    const t = lift(body, root.getObjectByName('turret'));
    body.userData.turret = t.piv;
    body.userData.gun = t.node.getObjectByName('gun') || null;
    if (body.userData.gun) body.userData.gun.userData.z0 = body.userData.gun.position.z;
  }
  group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { group, body, wheels, pivots, lights: [], ...(kind === 'tank' ? null : truckCab(body)) };
}

/** The Cheyenne for response.js buildHeli / aircraft.js: { group, rotor, tail, tailAxis, gear }. `police`: white and blue, unarmed. `scale`: the model is full size (16.6 m); the group's origin is under the
 *  rotor mast with the wheels' bottom `skid` metres below it. */
export function buildCheyenne(scale = 0.74, skid = 1.55, police = false) {
  const src = police ? MODELS.cheyenne_police : MODELS.cheyenne; if (!src) return null;
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const root = src.clone(true); inner.add(root);
  const rotor = lift(inner, root.getObjectByName('rotor')), prop = lift(inner, root.getObjectByName('prop'));   // (while `inner` is still at full size and in place: lift() reads world matrices)
  const gear = root.getObjectByName('gear');
  // the rotor turns about y and the pusher propeller about z (the model's forward axis); the faint disc is the blur of the rotor
  const disc = new THREE.Mesh(new THREE.CircleGeometry(7.98, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#111', transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  disc.position.copy(rotor.piv.position); disc.position.y += 0.1; inner.add(disc);
  inner.scale.setScalar(scale); inner.position.y = -skid;      // (the model is 16.6 m long: scaled down to fit the pads; its wheels' bottom is `skid` below the origin)
  // (culled like everything else: each helicopter is some 70 meshes, and the three parked at the airport were drawn every frame from anywhere on the island)
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { group: g, rotor: rotor.piv, tail: prop.piv, tailAxis: 'z', gear, disc };
}
