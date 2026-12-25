// The game's own car shapes, for Blender (crash.py). Run in the browser with the game open; returns { model: { spec, parts: [{ kind, p, i }] } } with every
// piece of the close-up model where it stands on the car (metres, +z the nose, +x the driver's side, y up). kind: paint, matte, chrome, glass, head, tail, door-*.
import * as THREE from 'three';
import { Car, MODELS } from '/src/car.js';

const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
export function shapes(only = null) {
  const out = {};
  for (const [name, spec] of Object.entries(MODELS)) {
    if ((only && !only.includes(name)) || spec.bike || spec.tank) continue;
    const c = new Car(new THREE.Scene(), { model: name });
    c.fusion?.split(); c.group.updateMatrixWorld(true);
    const lod = c.body.children[0], near = lod?.isLOD ? lod.levels[0].object : c.body, inv = c.body.matrixWorld.clone().invert(), parts = [];
    near.updateMatrixWorld(true);
    near.traverse((o) => {
      if (!o.isMesh) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material; let door = false; for (let q = o; q && q !== near; q = q.parent) if (q === c.door?.pivot) door = true;
      const kind = m.transparent && m.opacity < 0.95 ? 'glass' : m.emissive?.getHex() ? (m.emissive.r > m.emissive.b * 3 ? 'tail' : 'head') : m.metalness > 0.7 ? 'chrome' : m.vertexColors ? 'matte' : m.map ? 'picture' : 'paint';
      const g = o.geometry, M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), P = new Float32Array(g.attributes.position.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < P.length / 3; i++) v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(M).toArray(P, i * 3);
      const I = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: P.length / 3 }, (_, i) => i);
      if (I.length) parts.push({ kind: (door ? 'door-' : '') + kind, p: b64(P), i: b64(I) });
    });
    out[name] = { spec: { len: spec.len, wid: spec.wid, wheelR: spec.wheelR, wheelbase: spec.wheelbase }, detailed: !!c.seat, door: c.door && { x: c.door.x, z: c.door.z }, parts,
      hubs: c.pivots && c.squash.map((q) => { const w = new THREE.Vector3(); q.getWorldPosition(w); return w.toArray(); }) };
  }
  return out;
}
