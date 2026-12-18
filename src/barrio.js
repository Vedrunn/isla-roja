// The poor quarter's overhead wires: in the Zona Industrial (among El Malecón, the ruins and La Quinta) tarred wooden poles stand at the
// kerb about every 30 m, leaning a little, each with a cross-arm, and three cables sag from pole to pole along the street; here and there
// a service cable droops from a pole to the house behind the pavement. The poles are drawn instanced, the cables as lines (one draw each).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const STEP = 30, H = 8.2;              // metres between poles along a street; pole height

/**
 * env: { lines (nmworld's road lines), idx (roadIndex), zoneAt(x, z), gy(x, z) (the ground, decks included), lamps ([x, z, y] bulbs),
 *        clear(x, z) (true where nothing stands: no building, site or other solid), grid }
 */
export function buildBarrio(scene, env) {
  const { lines, idx, zoneAt, gy, lamps, clear, grid } = env;
  let seed = 4242; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // the lamps near each point (a 20 m hash), so a pole never stands at a lamp
  const LC = 20, lampAt = new Map(), lk = (x, z) => Math.floor(x / LC) * 65536 + Math.floor(z / LC);
  for (const [x, z] of lamps) (lampAt.get(lk(x, z)) || lampAt.set(lk(x, z), []).get(lk(x, z))).push([x, z]);
  const nearLamp = (x, z) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [lx, lz] of lampAt.get(lk(x + a * LC, z + b * LC)) || []) if (Math.hypot(lx - x, lz - z) < 5) return true; return false; };
  const poles = [], wires = [];
  lines.forEach((l, li) => {
    if (l.bridge || l.pts.length < 4) return;
    const side = li % 2 ? 1 : -1, off = l.hw + 0.55, P = l.pts;
    let run = [], acc = STEP * 0.5;
    const flush = () => {
      for (let k = 1; k < run.length; k++) {
        const a = run[k - 1], b = run[k];
        if (Math.hypot(a.x - b.x, a.z - b.z) > STEP * 1.6) continue;
        for (const [da, db] of [[0, 0], [0.55, 0.55], [-0.55, -0.55]]) {       // three cables from the arm's ends and middle
          const ax = a.x + a.tx * da, az = a.z + a.tz * da, bx = b.x + b.tx * db, bz = b.z + b.tz * db, ay = a.y + H - 0.3, by = b.y + H - 0.3;
          const sag = 0.45 + 0.25 * R();
          for (let i = 0; i < 8; i++) {
            const t0 = i / 8, t1 = (i + 1) / 8;
            wires.push(ax + (bx - ax) * t0, ay + (by - ay) * t0 - sag * 4 * t0 * (1 - t0), az + (bz - az) * t0,
              ax + (bx - ax) * t1, ay + (by - ay) * t1 - sag * 4 * t1 * (1 - t1), az + (bz - az) * t1);
          }
        }
      }
      run = [];
    };
    for (let i = 1; i < P.length - 1; i++) {
      acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      if (acc < STEP) continue;
      let tx = P[i + 1][0] - P[i - 1][0], tz = P[i + 1][1] - P[i - 1][1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      const nx = -tz * side, nz = tx * side, x = P[i][0] + nx * off, z = P[i][1] + nz * off;
      if (zoneAt(x, z) !== 'industrial') { flush(); acc = STEP * 0.5; continue; }
      // not at a junction (clear of every other road), not at a lamp, nothing standing there
      if (idx.onOther(li, x, z) < 4 || nearLamp(x, z) || !clear(x, z)) { acc = STEP - 6; continue; }
      acc = 0;
      const p = { x, z, y: gy(x, z), tx, tz, nx, nz, lean: (R() - 0.5) * 0.06, turn: (R() - 0.5) * 0.15 };
      poles.push(p); run.push(p);
      // now and then a service cable to the house behind the pavement
      if (R() < 0.45) {
        const hx = x + nx * 4.6, hz = z + nz * 4.6;
        if (!clear(hx, hz)) {
          const hy = gy(x, z) + 5.6 + R() * 1.5, ay = p.y + H - 0.55;
          for (let k = 0; k < 6; k++) {
            const t0 = k / 6, t1 = (k + 1) / 6, sag = 0.35;
            wires.push(x + (hx - x) * t0, ay + (hy - ay) * t0 - sag * 4 * t0 * (1 - t0), z + (hz - z) * t0, x + (hx - x) * t1, ay + (hy - ay) * t1 - sag * 4 * t1 * (1 - t1), z + (hz - z) * t1);
          }
        }
      }
    }
    flush();
  });
  if (!poles.length) return null;
  // one pole: a tapering tarred trunk, a cross-arm with two braces, a transformer can on every fourth
  const wood = new THREE.MeshStandardMaterial({ color: '#4a3d30', roughness: 0.92 });
  const trunk = new THREE.CylinderGeometry(0.11, 0.15, H, 7).translate(0, H / 2, 0);
  const arm = new THREE.BoxGeometry(1.5, 0.1, 0.1).translate(0, H - 0.35, 0);
  const brace = (s) => new THREE.BoxGeometry(0.05, 0.62, 0.05).rotateZ(s * 0.85).translate(s * 0.24, H - 0.6, 0);
  const pins = [-0.55, 0, 0.55].map((u) => new THREE.CylinderGeometry(0.03, 0.04, 0.14, 6).translate(u, H - 0.24, 0));
  const pole = mergeGeometries([trunk, arm, brace(1), brace(-1)]);
  const insul = mergeGeometries(pins);
  const can = new THREE.CylinderGeometry(0.26, 0.26, 0.75, 10).translate(0.3, H - 1.6, 0);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
  const mats = poles.map((p) => M4.compose(V.set(p.x, p.y - 0.05, p.z), Q.setFromEuler(E.set(p.lean, Math.atan2(p.tx, p.tz) + Math.PI / 2 + p.turn, p.lean * 0.5)), S).clone());
  const group = new THREE.Group(); group.name = 'barrio';
  const inst = (geo, mat, list) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); group.add(m); return m; };
  inst(pole, wood, mats);
  inst(insul, new THREE.MeshStandardMaterial({ color: '#d8d2c2', roughness: 0.35 }), mats);
  inst(can, new THREE.MeshStandardMaterial({ color: '#5d625f', roughness: 0.6, metalness: 0.4 }), mats.filter((_, i) => i % 4 === 1));
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); wg.computeBoundingSphere();
  const cables = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#161412' }));
  cables.name = 'barrio cables'; group.add(cables);
  scene.add(group);
  for (const p of poles) grid.add({ cx: p.x, cz: p.z, hx: 0.16, hz: 0.16, a: 0, h: p.y + H, small: true });
  console.info('barrio:', poles.length, 'poles,', wires.length / 6, 'cable segments');
  return group;
}
