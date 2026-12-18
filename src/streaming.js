// The load radius: only the part of the island round the player is drawn, and the rest is plain haze.
//   loadRadius (the Render distance setting: 400 m on Medium, 0 = the whole island) is how far the world reaches. graphics.js sets the fog to end there, the
//   ground (island.js), the buildings (herobuildings.js) and the trees (nmworld.js) draw only what is inside it, and the big static meshes
//   (the roads, the pavements and the kerbs, cut into squares by splitMesh; the villas, the Capitolio) come and go with it, a square at a time,
//   as the player moves: what comes in range appears, what falls out of range is dropped from the frame. Nothing is rebuilt on the way (the
//   data is made once, at the start), so a move costs a few visibility flags, not a load.
import * as THREE from 'three';

// An instanced mesh with no copies to draw is not drawn. three.js still made a draw call (of nothing) for each one, and the city has dozens at
// any moment: the hero buildings' levels with no copy at that distance, the grass, the far people, the effects waiting for their next use.
// `visible` stays what the game sets it to; it only reads false while `count` is 0 (the shadow maps and the picture both skip it then).
// While the shaders are built ahead (graphics.js warmShaders) the empty ones count as shown, so their programs are ready before first use.
let WARMING = false;
export const warmingShaders = (on) => { WARMING = on; };
{
  const IM = THREE.InstancedMesh.prototype;
  if (!Object.getOwnPropertyDescriptor(IM, 'visible')) {
    Object.defineProperty(IM, 'visible', {
      configurable: true,
      get() { return this._shown !== false && (this.count > 0 || WARMING); },
      set(v) { this._shown = v; },
    });
    const copy = IM.copy;
    IM.copy = function (source, recursive) { copy.call(this, source, recursive); this._shown = source._shown; return this; };
  }
}

// The camera's far plane is the end of the haze (graphics.js setFog), so what lies past it is not drawn. A material that ignores the fog is
// meant to be seen through it (the sky dome, the sun, the moon and the stars, the map pins, the glow of the lamps at night): it is held on
// the far plane, behind everything, instead of being cut. Shadow depth passes (DEPTH_PACKING) are left as they are.
if (!THREE.ShaderChunk.logdepthbuf_vertex.includes('past the far plane')) {
  THREE.ShaderChunk.logdepthbuf_vertex = `#if ! defined( USE_FOG ) && ! defined( DEPTH_PACKING )
	gl_Position.z = min( gl_Position.z, gl_Position.w * 0.999999 ); // (no fog: kept on the far plane, not cut past the far plane)
#endif
` + THREE.ShaderChunk.logdepthbuf_vertex;
}

let RADIUS = 400;
/** The load radius in metres (0: no limit): the render distance setting (graphics.js sets it). */
export const loadRadius = () => RADIUS;
export const setLoadRadius = (r) => { RADIUS = r || 0; };

/**
 * Cuts a mesh into squares `cell` metres wide (by where each triangle's middle is), so that each can be left out of a frame on its own, and
 * the graphics card does not draw a whole city's roads for the one street in view. The squares share the mesh's material and settings.
 * Returns the new meshes (the caller puts them where the mesh was, and drops the mesh).
 */
export function splitMesh(mesh, cell = 160) {
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index, n = (idx ? idx.count : pos.count) / 3;
  const names = Object.keys(g.attributes), buckets = new Map();
  for (let t = 0; t < n; t++) {
    const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const key = (Math.floor(x / cell) + 4096) * 8192 + (Math.floor(z / cell) + 4096);
    let list = buckets.get(key); if (!list) buckets.set(key, (list = []));
    list.push(a, b, c);
  }
  if (buckets.size < 2) return [mesh];
  const remap = new Int32Array(pos.count).fill(-1), out = [];
  for (const list of buckets.values()) {
    const used = [];
    for (let i = 0; i < list.length; i++) { const v = list[i]; if (remap[v] < 0) { remap[v] = used.length; used.push(v); } }
    const ng = new THREE.BufferGeometry();
    for (const name of names) {
      const A = g.attributes[name], size = A.itemSize, arr = new A.array.constructor(used.length * size);
      for (let i = 0; i < used.length; i++) for (let k = 0; k < size; k++) arr[i * size + k] = A.array[used[i] * size + k];
      ng.setAttribute(name, new THREE.BufferAttribute(arr, size, A.normalized));
    }
    const I = used.length > 65535 ? new Uint32Array(list.length) : new Uint16Array(list.length);
    for (let i = 0; i < list.length; i++) I[i] = remap[list[i]];
    ng.setIndex(new THREE.BufferAttribute(I, 1));
    ng.computeBoundingSphere();
    for (const v of used) remap[v] = -1;
    const m = new THREE.Mesh(ng, mesh.material);
    m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.name = mesh.name; m.renderOrder = mesh.renderOrder; m.position.copy(mesh.position);
    out.push(m);
  }
  return out;
}

/** Cuts every big mesh among a group's children into squares (splitMesh), in place. */
export function splitChildren(group, minTriangles = 20000, cell = 160) {
  for (const m of [...group.children]) {
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh) continue;
    const g = m.geometry, tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    if (tris < minTriangles) continue;
    const parts = splitMesh(m, cell);
    if (parts.length < 2) continue;
    group.remove(m); group.add(...parts); g.dispose();
  }
}

/** Things that are drawn only inside the load radius: each is shown when it comes within R of the camera and dropped again past R + MARGIN. */
export class Streamer {
  constructor() { this.items = []; this.at = new THREE.Vector3(1e9, 0, 1e9); this.R = -1; this.shown = 0; }
  /** Add an object with a bounding sphere (measured from the object itself unless one is given). */
  add(obj, sphere = null) {
    if (!sphere) {
      if (obj.isMesh && obj.geometry.boundingSphere) sphere = obj.geometry.boundingSphere.clone().applyMatrix4(obj.matrixWorld);
      else { obj.updateMatrixWorld(true); sphere = new THREE.Box3().setFromObject(obj).getBoundingSphere(new THREE.Sphere()); }
    }
    this.items.push({ obj, x: sphere.center.x, z: sphere.center.z, r: sphere.radius, on: true });
  }
  /** Call every frame: it does its work only when the camera has moved 24 m since the last time (or the radius changed). */
  update(cam, R) {
    const p = cam.position;
    if (R === this.R && Math.hypot(p.x - this.at.x, p.z - this.at.z) < 24) return;
    this.R = R; this.at.copy(p);
    for (const it of this.items) {
      const d = Math.hypot(it.x - p.x, it.z - p.z) - it.r;
      if (!R) { if (!it.on) { it.obj.visible = it.on = true; } }
      else if (it.on) { if (d > R + 70) { it.obj.visible = false; it.on = false; } }
      else if (d < R) { it.obj.visible = true; it.on = true; }
    }
    this.shown = this.items.reduce((s, it) => s + (it.on ? 1 : 0), 0);
  }
}
