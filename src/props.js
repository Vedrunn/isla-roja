// The user's models (Poly Haven, CC0: crates, barrels, tyres, carts, gas bottles, cans, bins, a car under its cover...) inside the hangars
// of the Almacenes del Puerto and about their yard. tools/buildings/props13.py brings them down to game size (assets/props: props.bin,
// IRM1, two levels a model: group 2i close up, 2i + 1 farther; one 2K atlas of their colour and one of their normals; props.json their
// sizes and surfaces); hangar13.py puts them in each model (MODELS[id].props: [name, x, y, z, yaw, tilt, light] in the model's own
// Blender frame, light the sky light baked where it stands). Each model is drawn instanced: one mesh per model and level for all its
// copies, each copy lit by its own baked light (instanceColor), the close level within NEAR, the far one to FAR, none past it.
// The lamps among them (the user's flood lights and torch: props.json glow) light up after dark: their glass and their own glow maps
// (props_emi.jpg) shine as the night's lamps come on (NIGHT); the light they throw is the game's lamp light (hangars.js yardBulbs).
import * as THREE from 'three';
import { loadMesh } from './meshbin.js';
import { NIGHT } from './city.js';

const DIR = 'assets/props/';
const NEAR = 18, FAR = 65;          // metres: the close level within NEAR, the far one out to FAR
let assets = null;

/** Loads the models, their atlases and their sizes (once). Resolves null if they cannot be had (the hangars stand empty of them). */
export function loadProps() {
  if (loadProps.p) return loadProps.p;
  const L = new THREE.TextureLoader();
  const tex = (n, srgb) => L.loadAsync(DIR + n).then((t) => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; });   // (Blender's UVs: flipY as three has it)
  return (loadProps.p = Promise.all([loadMesh(DIR + 'props.bin'), fetch(DIR + 'props.json').then((r) => r.json()), tex('props_diff.jpg', true), tex('props_nor.jpg', false),
    tex('props_emi.jpg', true)])
    .then(([mesh, info, diff, nor, emi]) => (assets = { mesh, info, diff, nor, emi }))
    .catch((e) => { console.warn('props: not loaded,', e); return null; }));
}

const _T = new THREE.Matrix4(), _R = new THREE.Matrix4(), _M = new THREE.Matrix4(), _e = new THREE.Euler(), _p = new THREE.Vector3();

/**
 * Puts every prop of the hero sites (the hangars' and the yard's: site.hero.props) in the scene. The site's frame as buildHeroes makes it
 * (a row: x along u, the model's depth along b), each prop at (x, z, -y) of its Blender place, tilted about its own x, then turned about
 * the vertical. Returns { update(camera) } (each frame: which level each copy shows) or null.
 */
export function buildProps(scene, sites) {
  if (!assets) return null;
  const { mesh, info, diff, nor, emi } = assets, byName = new Map(info.map((p, i) => [p.name, i]));
  const copies = info.map(() => []);
  for (const s of sites) {
    const list = s.hero?.props; if (!list?.length) continue;
    const [ux, uz] = s.u, [bx, bz] = s.b;
    _T.set(ux, 0, -bx, s.corner[0], 0, 1, 0, s.y, uz, 0, -bz, s.corner[1], 0, 0, 0, 1);
    for (const [name, x, y, z, yaw, tilt, light = 0.8] of list) {
      const i = byName.get(name); if (i === undefined) continue;
      _R.makeRotationFromEuler(_e.set(tilt, yaw, 0, 'YXZ')).setPosition(x, z, -y);
      const m = new THREE.Matrix4().multiplyMatrices(_T, _R);
      copies[i].push({ m, c: _p.setFromMatrixPosition(m).clone(), light });
    }
  }
  const root = new THREE.Group(); root.name = 'props'; scene.add(root);
  const kinds = [], glowing = [];
  info.forEach((p, i) => {
    const list = copies[i]; if (!list.length) return;
    const material = new THREE.MeshStandardMaterial({ map: diff, normalMap: nor, roughness: p.rough, metalness: p.metal,
      ...(p.glow ? { emissiveMap: emi, emissive: new THREE.Color('#ffe9c4'), emissiveIntensity: 0 } : {}) });
    if (p.glow) glowing.push(material);
    const levels = [mesh.parts[2 * i], mesh.parts[2 * i + 1]].map((geometry, level) => {
      const im = new THREE.InstancedMesh(geometry, material, list.length);
      im.count = 0; im.frustumCulled = false; im.castShadow = level === 0; im.receiveShadow = true;
      im.name = `prop ${p.name} ${level ? 'far' : 'near'}`;
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
      root.add(im);
      return im;
    });
    kinds.push({ list, levels, r: Math.hypot(...p.size) / 2 });
  });
  const total = kinds.reduce((n, k) => n + k.list.length, 0);
  console.info('props:', total, 'copies of', kinds.length, 'models');
  const frustum = new THREE.Frustum(), PM = new THREE.Matrix4(), sph = new THREE.Sphere(), col = new THREE.Color(), last = new THREE.Vector3(1e9, 0, 0);
  let lastQ = null;
  return {
    root,
    update(cam) {
      for (const m of glowing) m.emissiveIntensity = 2.2 * NIGHT.value;   // (the lamps' glass lit as the night's lamps come on)
      cam.updateMatrixWorld();
      const P = cam.position;
      // (re-sorted only when the camera has moved or turned: a still camera keeps last frame's lists)
      if (last.distanceToSquared(P) < 0.04 && lastQ && lastQ.angleTo(cam.quaternion) < 0.01) return;
      last.copy(P); lastQ = (lastQ || new THREE.Quaternion()).copy(cam.quaternion);
      frustum.setFromProjectionMatrix(PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      for (const k of kinds) {
        const [near, far] = k.levels; let a = 0, b = 0;
        for (const it of k.list) {
          const d = it.c.distanceTo(P);
          if (d - k.r > FAR) continue;
          sph.center.copy(it.c); sph.radius = k.r + 0.5;
          // (out of view, but near enough to cast a shadow into it: drawn close up all the same)
          if (!frustum.intersectsSphere(sph) && d > 12) continue;
          col.setScalar(it.light);
          if (d < NEAR) { near.setMatrixAt(a, it.m); near.setColorAt(a, col); a++; } else { far.setMatrixAt(b, it.m); far.setColorAt(b, col); b++; }
        }
        near.count = a; far.count = b;
        near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
        near.instanceColor.needsUpdate = far.instanceColor.needsUpdate = true;
      }
    },
  };
}
