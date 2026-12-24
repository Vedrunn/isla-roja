// Meshes pulled out of the Poly Haven .blend files (see assets/lamp, assets/grass): a compact little-endian binary,
//   'IRM1', u32 vertex count, u32 index count, u32 group count, groups (u32 first index, u32 index count, u32 material or object),
//   f32 positions (x y z, metres, y up), f32 normals, f32 uvs, u32 indices.
import * as THREE from 'three';

/** Fetches and parses one; returns { geometry (all groups), parts: [BufferGeometry per group, in order], groups }. */
export async function loadMesh(url) {
  const res = await fetch(url); if (!res.ok) throw new Error(`mesh: cannot load ${url}`);
  let buf = await res.arrayBuffer();
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] === 0x1f && b[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const dv = new DataView(buf);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'IRM1') throw new Error(`mesh: ${url} is not IRM1`);
  const nv = dv.getUint32(4, true), ni = dv.getUint32(8, true), ng = dv.getUint32(12, true);
  let o = 16; const groups = [];
  for (let g = 0; g < ng; g++, o += 12) groups.push({ start: dv.getUint32(o, true), count: dv.getUint32(o + 4, true), id: dv.getUint32(o + 8, true) });
  const pos = new Float32Array(buf, o, nv * 3); o += nv * 12;
  const nor = new Float32Array(buf, o, nv * 3); o += nv * 12;
  const uv = new Float32Array(buf, o, nv * 2); o += nv * 8;
  const idx = new Uint32Array(buf, o, ni);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geometry.setIndex(new THREE.BufferAttribute(idx, 1));
  for (const g of groups) geometry.addGroup(g.start, g.count, g.id);
  // each group as its own compact geometry (only the vertices it uses)
  const parts = groups.map((g) => {
    const map = new Map(), P = [], N = [], U = [], I = [];
    for (let k = g.start; k < g.start + g.count; k++) {
      const v = idx[k]; let id = map.get(v);
      if (id === undefined) { id = map.size; map.set(v, id); P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); N.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); U.push(uv[v * 2], uv[v * 2 + 1]); }
      I.push(id);
    }
    const p = new THREE.BufferGeometry();
    p.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); p.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    p.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); p.setIndex(I); p.computeBoundingBox(); p.computeBoundingSphere();
    return p;
  });
  geometry.computeBoundingBox();
  return { geometry, parts, groups };
}
