// Measures the outside of every car model from above: how high its metal really is every 10 cm, over half its width (the two sides are taken together). The result is src/physics/cartops.js: what his hands
// and feet are put on when he climbs a car (traverse.js). Bake again when a car's model changes: with the game open in the browser, (await import('/tests/bake-tops.js')).bake(G, Car) gives the whole file.
import * as THREE from 'three';
export const STEP = 0.1;
const left = (o) => { const q = [].concat(o.material)[0]; return !o.isMesh || !q || /shadow|shade|glow|beam|antenna|aerial/i.test((o.name || '') + (q.name || '')) || q.blending === THREE.AdditiveBlending; };
/** [rows from the tail to the nose][from the middle outwards]: cm above the road, 0 where there is nothing. */
export function tops(car) {
  const L = car.spec.len, W = car.spec.wid, S = STEP, nz = Math.round(L / S) + 1, nx = Math.floor(W / 2 / S) + 1, H = new Float32Array(nz * nx), v = [0, 1, 2].map(() => new THREE.Vector3()), M = new THREE.Matrix4(), g = car.group;
  g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert();
  const walk = (o) => {
    if (!o.visible || o === car.seat) return; if (o.levels?.length) return walk(o.levels[0].object);
    if (!left(o) && o.geometry.attributes.position) {
      const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count; M.multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < n; i += 3) {
        for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(P, I ? I.getX(i + j) : i + j).applyMatrix4(M);
        const e = Math.max(v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[0].distanceTo(v[2])), k = Math.min(60, Math.ceil(e / 0.03));
        for (let a = 0; a <= k; a++) for (let b = 0; b <= k - a; b++) {
          const s = a / k, t = b / k, x = Math.abs(v[0].x + (v[1].x - v[0].x) * s + (v[2].x - v[0].x) * t), y = v[0].y + (v[1].y - v[0].y) * s + (v[2].y - v[0].y) * t, z = v[0].z + (v[1].z - v[0].z) * s + (v[2].z - v[0].z) * t;
          const ix = Math.round(x / S), iz = Math.round((z + L / 2) / S); if (Math.abs(x / S - ix) > 0.35 || ix >= nx || iz < 0 || iz >= nz) continue; if (y > H[iz * nx + ix]) H[iz * nx + ix] = y;
        }
      }
    }
    for (const q of o.children) walk(q);
  };
  walk(g); const out = []; for (let z = 0; z < nz; z++) out.push(Array.from(H.subarray(z * nx, z * nx + nx), (h) => Math.round(h * 100))); return out;
}
const two = (n) => n.toString(36).padStart(2, '0');
export function bake(G, Car, models = ['taxi', 'sedan', 'coupe', 'cabrio', 'muscle', 'soviet', 'compact', 'pickup', 'volga', 'chevy', 'police', 'truck']) {
  const lines = models.map((model) => { const c = new Car(G.scene, { x: 0, z: 0, heading: 0, model }), T = tops(c); G.scene.remove(c.group); return `  ${model}: [${T[0].length}, '${T.map((r) => r.map(two).join('')).join('')}'],`; });
  return `// How high the metal of each car really is, every 10 cm, from the tail to the nose and from the middle outwards: [points across, cm above the road in base 36, two letters each]. Made by tests/bake-tops.js.
const TOPS = {
${lines.join('\n')}
};
TOPS.armytruck = TOPS.jeep = TOPS.truck;
const grids = {};
function grid(model) { const T = TOPS[model]; if (!T) return null; const H = new Uint16Array(T[1].length / 2); for (let i = 0; i < H.length; i++) H[i] = parseInt(T[1].substr(i * 2, 2), 36); return { n: T[0], rows: H.length / T[0], H }; }
/** The height of the metal (m above the road) at the car's own (across, along), or 0 where it is not known. */
export function metalAt(car, across, along) {
  const g = (grids[car.model] ??= grid(car.model)); if (!g) return 0;
  const u = Math.abs(across) * 10, v = (along + car.spec.len / 2) * 10, i = Math.min(g.n - 1, u | 0), j = Math.min(g.rows - 1, Math.max(0, v | 0)), a = Math.min(1, u - i), b = Math.min(1, Math.max(0, v - j)); if (u > g.n || v < -0.6 || v > g.rows) return 0;
  let h = 0, w = 0; for (const [x, z, k] of [[i, j, (1 - a) * (1 - b)], [i + 1, j, a * (1 - b)], [i, j + 1, (1 - a) * b], [i + 1, j + 1, a * b]]) { if (x >= g.n || z >= g.rows || k <= 0) continue; const y = g.H[z * g.n + x]; if (y) { h += y * k; w += k; } }
  return w > 0.25 ? h / w / 100 : 0;
}
`;
}
