// The island ground: a height grid baked by tools/bake_terrain.py, drawn in one flat green.
import * as THREE from 'three';

export const COLORS = {
  water: 0x2f6fd0,
  terrain: 0x4f9a3a,
  houses: 0xf2d13a,
  roads: 0x141414,
  sky: 0x9cc7e8,
};

export async function loadTerrain() {
  const meta = await (await fetch('data/terrain.json')).json();
  const raw = new Uint16Array(await (await fetch('data/terrain.bin')).arrayBuffer());
  const h = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) h[i] = raw[i] / 100 - 50;
  const { cols, rows, metresPerSample: s } = meta;
  const x0 = -((cols - 1) * s) / 2, z0 = -((rows - 1) * s) / 2;

  // height at world (x, z): exactly on the ground mesh's own triangles (each grid square split along the b-c diagonal, as drawn
  // below), so whatever stands on the ground (roads, paint, lamps, the car) sits on it with no gap and nothing poking through
  function heightAt(x, z) {
    const fx = Math.min(Math.max((x - x0) / s, 0), cols - 1.001);
    const fz = Math.min(Math.max((z - z0) / s, 0), rows - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const a = h[j * cols + i], b = h[j * cols + i + 1];
    const c = h[(j + 1) * cols + i], d = h[(j + 1) * cols + i + 1];
    return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  }
  // picture pixel -> world
  const mpp = meta.metresPerPixel, [iw, ih] = meta.imageSize;
  const pxToWorld = (px, py) => [(px - iw / 2) * mpp, (py - ih / 2) * mpp];

  const pos = new Float32Array(cols * rows * 3);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = (j * cols + i) * 3;
    pos[k] = x0 + i * s; pos[k + 1] = h[j * cols + i]; pos[k + 2] = z0 + j * s;
  }
  const idx = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let n = 0;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    idx[n++] = a; idx[n++] = c; idx[n++] = b;
    idx[n++] = b; idx[n++] = c; idx[n++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();

  // still one green, just shaded so the land reads: lighter on the flats, deeper on steep
  // slopes and up on the hills
  const nrm = geo.attributes.normal.array;
  const col = new Float32Array(pos.length);
  const flat = new THREE.Color(0x63b047), steep = new THREE.Color(0x2c6b2a), high = new THREE.Color(0x3d7f33);
  const c = new THREE.Color();
  for (let v = 0; v < cols * rows; v++) {
    const slope = 1 - nrm[v * 3 + 1];                     // 0 flat .. 1 vertical
    const y = pos[v * 3 + 1];
    c.copy(flat).lerp(high, Math.min(Math.max((y - 25) / 150, 0), 1));
    c.lerp(steep, Math.min(slope * 3.2, 1));
    col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.receiveShadow = true;
  ground.castShadow = true;

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: COLORS.water }),
  );
  water.position.y = 0;
  water.receiveShadow = true;

  return { meta, heightAt, pxToWorld, ground, water, width: (cols - 1) * s, depth: (rows - 1) * s };
}
