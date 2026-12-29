// The sun's shadow maps hold only depths, and a depth only asks where a corner is. But a building's meshes have each corner several times over, once for every face that meets there with a normal and a place in
// the picture of its own, and the graphics card worked out every one of them again for each map: some five million a frame in the middle of town, where 2.4 million places are all there is.
// So every big mesh of the scenery gets a second index: the same triangles in the same order, over the same positions (the same buffer on the graphics card), each corner by the first vertex that is exactly
// there. The maps drawn with it are the same to the last bit. It is worked out in a worker while the menu is up; until a mesh has its own, and for everything else (cut-outs, what sways or is skinned, cars and
// people, which come and go), it is drawn as it always was. Nothing else is touched: shadows.js still decides what is drawn into which map.
import * as THREE from 'three';

const LEAST = 900;                                   // (vertices: a small mesh is not worth it)
const twins = new WeakMap(), STOCK = THREE.Material.prototype.onBeforeCompile;
export const shadowWeld = { on: true, meshes: 0, before: 0, after: 0, waiting: 0 };   // (on: false draws them the old way, to compare)

const fit = (g) => { const p = g.attributes.position; return !!p && !p.isInterleavedBufferAttribute && !g.isInstancedBufferGeometry && p.itemSize === 3 && p.array instanceof Float32Array && p.usage === THREE.StaticDrawUsage && p.count >= LEAST && !g.morphAttributes.position; };
/** Is it three.js' own depth material, with nothing in it that asks for more than the place? */
const bare = (m) => m.isMeshDepthMaterial && m.onBeforeCompile === STOCK && !(m.alphaTest > 0) && !m.alphaMap && !m.displacementMap && !m.wireframe;

/** Once, when the scenery stands and before the first frame of it (what is far off is taken out of the scene then): `skip` are the things that come and go (cars, people), left out with all that is in them; the work begins when `after` is over. */
export function weldShadows(renderer, scene, skip, after = null) {
  const list = new Map();
  (function walk(o) { if (skip.has(o)) return; if (o.isMesh && o.castShadow && !o.isSkinnedMesh && !o.isBatchedMesh && o.geometry && fit(o.geometry)) list.set(o.geometry.id, o.geometry); for (const c of o.children) walk(c); })(scene);
  if (!list.size) return; let w; try { w = new Worker(new URL('./shadowweldworker.js', import.meta.url), { type: 'module' }); } catch (e) { console.warn('shadow meshes: no worker, drawn as they are', e); return; }
  const queue = [...list.values()]; let now = null; shadowWeld.waiting = queue.length;
  const next = () => {
    now = null; shadowWeld.waiting = queue.length; const g = queue.shift(); if (!g) { w.terminate(); return; } const p = g.attributes.position, pos = p.array.slice(), idx = g.index ? g.index.array.slice() : null; now = { g, p, v: p.version, i: g.index, iv: g.index?.version };
    w.postMessage({ id: g.id, pos, idx }, idx ? [pos.buffer, idx.buffer] : [pos.buffer]);
  };
  w.onmessage = ({ data }) => {
    const { g, p, v, i, iv } = now;
    if (data.index && g.attributes.position === p && p.version === v && g.index === i && i?.version === iv) {   // (not changed meanwhile)
      const t = new THREE.BufferGeometry(); t.name = g.name; t.setAttribute('position', p); t.setIndex(new THREE.BufferAttribute(data.index, 1)); twins.set(g, { t, p, v, i, iv }); g.addEventListener('dispose', () => twins.delete(g));
      shadowWeld.meshes++; shadowWeld.before += data.of; shadowWeld.after += data.kept;
    }
    next();
  };
  w.onerror = (e) => { console.warn('shadow meshes: the worker stopped, the rest are drawn as they are', e.message); w.terminate(); };
  // (three.js draws a caster into a map by this same call, with no scene)
  const draw = renderer.renderBufferDirect;
  renderer.renderBufferDirect = function (camera, sc, geometry, material, object, group) {
    if (sc === null && shadowWeld.on) {
      const q = twins.get(geometry);
      if (q && bare(material) && geometry.attributes.position === q.p && q.p.version === q.v && geometry.index === q.i && q.i?.version === q.iv) { q.t.drawRange = geometry.drawRange; geometry = q.t; }
    }
    return draw.call(this, camera, sc, geometry, material, object, group);
  };
  Promise.resolve(after).catch(() => {}).then(next);
}
