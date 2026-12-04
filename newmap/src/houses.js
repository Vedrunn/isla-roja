// Houses: yellow boxes placed by tools/houses.py, drawn as one instanced mesh.
import * as THREE from 'three';
import { COLORS } from './terrain.js';

export async function buildHouses() {
  const res = await fetch('data/houses.json');
  if (!res.ok) return null;
  const { houses } = await res.json();
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);   // origin at the base
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, houses.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3(), s = new THREE.Vector3();
  const base = new THREE.Color(COLORS.houses), c = new THREE.Color();
  houses.forEach(([x, z, y, w, d, h, a], i) => {
    q.setFromAxisAngle(up, -a);
    m.compose(p.set(x, y, z), q, s.set(w, h, d));
    mesh.setMatrixAt(i, m);
    // all yellow, just a touch lighter or deeper from house to house so the rows read
    const k = 0.86 + ((i * 2654435761) % 1000) / 1000 * 0.2;
    mesh.setColorAt(i, c.copy(base).multiplyScalar(k));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return { mesh, count: houses.length, list: houses };
}
