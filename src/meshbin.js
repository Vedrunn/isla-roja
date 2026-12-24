// Meshes pulled out of the Poly Haven .blend files (see assets/lamp, assets/grass): a compact little-endian binary,
//   'IRM1', u32 vertex count, u32 index count, u32 group count, groups (u32 first index, u32 index count, u32 material or object),
//   f32 positions (x y z, metres, y up), f32 normals, f32 uvs, u32 indices. May be gzipped (0x1f 0x8b).
import * as THREE from 'three';

async function gunzipIfNeeded(buf) {
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] === 0x1f && b[1] === 0x8b) return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return buf;
}

/** Fetches and parses one; returns { geometry (all groups), parts: [BufferGeometry per group, in order], groups }. */
export async function loadMesh(url, { parts: buildParts = true } = {}) {
  const res = await fetch(url); if (!res.ok) throw new Error(`mesh: cannot load ${url}`);
  const buf = await gunzipIfNeeded(await res.arrayBuffer()), dv = new DataView(buf);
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
  // each group as its own compact geometry (only the vertices it uses, typed-array remap instead of Map + JS push)
  let parts = [];
  if (buildParts) {
    const remap = new Int32Array(nv).fill(-1);
    parts = groups.map((g) => {
      const end = g.start + g.count, used = [];
      for (let k = g.start; k < end; k++) {
        const v = idx[k];
        if (remap[v] < 0) { remap[v] = used.length; used.push(v); }
      }
      const un = used.length, P = new Float32Array(un * 3), N = new Float32Array(un * 3), U = new Float32Array(un * 2);
      for (let i = 0; i < un; i++) {
        const v = used[i], v3 = v * 3, i3 = i * 3, v2 = v * 2, i2 = i * 2;
        P[i3] = pos[v3]; P[i3 + 1] = pos[v3 + 1]; P[i3 + 2] = pos[v3 + 2];
        N[i3] = nor[v3]; N[i3 + 1] = nor[v3 + 1]; N[i3 + 2] = nor[v3 + 2];
        U[i2] = uv[v2]; U[i2 + 1] = uv[v2 + 1];
      }
      const I = un > 65535 ? new Uint32Array(g.count) : new Uint16Array(g.count);
      for (let k = g.start, j = 0; k < end; k++, j++) I[j] = remap[idx[k]];
      for (let i = 0; i < un; i++) remap[used[i]] = -1;
      const p = new THREE.BufferGeometry();
      p.setAttribute('position', new THREE.BufferAttribute(P, 3)); p.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      p.setAttribute('uv', new THREE.BufferAttribute(U, 2)); p.setIndex(new THREE.BufferAttribute(I, 1));
      p.computeBoundingBox(); p.computeBoundingSphere();
      return p;
    });
  }
  geometry.computeBoundingBox();
  return { geometry, parts, groups };
}
