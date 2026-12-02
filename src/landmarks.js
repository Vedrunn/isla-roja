// The things that make Cuba Cuba, standing where the map says: low-poly models merged into one mesh each, set on the terrain.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ground } from './ground.js';
import { K } from './islandData.js';

const COL = { stone: '#b9ad94', sand: '#e3d9bd', white: '#f1eee6', cream: '#eadfbf', yellow: '#e2c25f', red: '#c8102e', brick: '#a0523a', tile: '#b3593b', green: '#4f7a3a', dark: '#3a3a38', blue: '#2f6fa0', grey: '#9a9a94', pink: '#f08aa0', wood: '#7a5a38', thatch: '#b79b55', brown: '#6b4a2e', grass: '#6f9448' };
const tint = (g, hex) => { const c = new THREE.Color(COL[hex] || hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };

export function buildLandmarks(scene, grid) {
  const placed = [];
  /** Run `fn(m)` with a part kit; the result becomes one mesh at the nearest dry land to the map position. */
  const place = (kx, kz, ry, fn, { dx = 0, dz = 0, solid = true } = {}) => {
    let [x, z] = K(kx, kz); x += dx; z += dz;
    for (let r = 0, ok = false; !ok && r <= 420; r += 20) for (let a = 0; a < (r ? 12 : 1) && !ok; a++) { const px = x + Math.cos(a * 0.52) * r, pz = z + Math.sin(a * 0.52) * r; if (ground.y(px, pz) > 0.4 && !ground.blocked(px, pz)) { x = px; z = pz; ok = true; } }
    const y = ground.y(x, z), parts = [], c = Math.cos(ry), s = Math.sin(ry);
    const kit = {
      box: (w, h, d, px, py, pz, col, rot = 0, hit = false) => {
        parts.push(tint(new THREE.BoxGeometry(w, h, d).rotateY(rot).translate(px, py + h / 2, pz), col));
        if (hit && solid) { const wx = x + px * c + pz * s, wz = z - px * s + pz * c; grid.add({ cx: wx, cz: wz, hx: w / 2, hz: d / 2, a: ry + rot, h: y + py + h + 2 }); }
      },
      cyl: (r0, r1, h, px, py, pz, col, seg = 14, open = false, hit = false) => {
        parts.push(tint(new THREE.CylinderGeometry(r0, r1, h, seg, 1, open).translate(px, py + h / 2, pz), col));
        if (hit && solid) { const wx = x + px * c + pz * s, wz = z - px * s + pz * c; grid.add({ cx: wx, cz: wz, hx: Math.max(r0, r1) * 0.9, hz: Math.max(r0, r1) * 0.9, a: 0, h: y + py + h }); }
      },
      cone: (r, h, px, py, pz, col, seg = 4, rot = Math.PI / 4) => parts.push(tint(new THREE.ConeGeometry(r, h, seg).rotateY(rot).translate(px, py + h / 2, pz), col)),
      dome: (r, px, py, pz, col) => parts.push(tint(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(px, py, pz), col)),
      ball: (r, px, py, pz, col, sy = 1) => parts.push(tint(new THREE.IcosahedronGeometry(r, 1).scale(1, sy, 1).translate(px, py + r * sy, pz), col)),
    };
    fn(kit);
    if (!parts.length) return;
    const geo = mergeGeometries(parts), m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); placed.push({ x, z, y });
  };
  const ring = (n, r, f) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; f(Math.cos(a) * r, Math.sin(a) * r, a, i); } };

  // Havana
  place(2.96, 1.97, 0, (m) => { // Estadio Latinoamericano: the baseball stadium, open ring with the field inside and four light towers
    m.cyl(60, 64, 17, 0, 0, 0, 'cream', 28, true); m.cyl(46, 46, 0.3, 0, 0, 0, 'grass', 28); m.cyl(56, 56, 3, 0, 14, 0, 'red', 28, true);
    ring(4, 52, (x, z) => { m.cyl(0.8, 1.1, 42, x, 0, z, 'grey', 6); m.box(7, 3, 1.4, x, 42, z, 'white'); });
  });
  place(3.05, 2.64, 0.12, (m) => { // José Martí airport: a runway with its dashes, apron, terminal and control tower
    m.box(1500, 0.3, 42, 0, 0.05, 0, 'dark'); for (let x = -700; x < 700; x += 60) m.box(26, 0.34, 1.4, x, 0.12, 0, 'white');
    m.box(300, 0.3, 70, 0, 0.05, 80, 'grey'); m.box(130, 13, 34, -30, 0, 130, 'white'); m.box(132, 2, 36, -30, 13, 130, 'blue'); m.cyl(4.2, 5, 38, 60, 0, 130, 'white', 10, false, true); m.box(11, 6, 11, 60, 38, 130, 'blue');
  }, { solid: false });
  // the country
  place(5.12, 1.12, 0.3, (m) => { // Hershey: the sugar mill with its chimney and silos, and the electric train's station
    m.box(60, 20, 30, 0, 0, 0, 'brick', 0, true); m.box(64, 3, 34, 0, 20, 0, 'tile'); m.cyl(2.3, 3, 56, 36, 0, -10, 'brick', 10, false, true); m.cyl(2.4, 2.4, 4, 36, 52, -10, 'white', 10);
    ring(3, 9, (x, z) => m.cyl(5, 5, 24, -44 + x, 0, 18 + z, 'grey', 12, false, true)); m.box(26, 5, 10, 0, 0, 40, 'wood', 0, true);
  });
  place(7.0, 0.56, 0.0, (m) => { // Varadero: the hotel strip, Xanadú and a beach full of umbrellas
    for (let i = 0; i < 6; i++) { m.box(34, 18 + (i % 3) * 6, 18, -150 + i * 62, 0, 0, 'white', 0, true); m.box(36, 1.6, 20, -150 + i * 62, 18 + (i % 3) * 6, 0, 'blue'); }
    m.box(28, 11, 18, 110, 0, 40, 'white', 0, true); m.cone(20, 7, 110, 11, 40, 'blue', 4);
    for (let i = 0; i < 26; i++) { const x = -170 + i * 14, z = 52 + (i % 3) * 6; m.cyl(0.12, 0.12, 2.6, x, 0, z, 'grey', 5); m.cone(1.9, 0.8, x, 2.4, z, i % 2 ? 'red' : 'white', 8, 0); }
  }, { dz: 60 });
  place(4.95, 3.0, 0.4, (m) => { // Ciénaga de Zapata: the crocodile at the swamp's gate
    m.box(14, 1.5, 3.4, 0, 0.5, 0, 'green', 0, true); m.box(5, 1.1, 2, 9.5, 0.5, 0, 'green'); m.box(14, 0.5, 1, -12, 0.4, 0, 'green'); for (const [x, z] of [[-4, 2], [-4, -2], [4, 2], [4, -2]]) m.box(1.1, 0.7, 1, x, 0, z, 'green');
    m.box(0.35, 0.35, 0.35, 11.4, 1.6, 0.7, 'yellow'); m.box(0.35, 0.35, 0.35, 11.4, 1.6, -0.7, 'yellow'); m.box(20, 0.4, 5, 0, 0, 14, 'wood'); m.box(0.4, 5, 0.4, -9, 0, 14, 'wood'); m.box(7, 1.6, 0.3, -9, 5, 14, 'red');
  }, { solid: false });
  place(4.27, 3.24, 0.5, (m) => { // Playa Girón: the monument and the museum
    m.box(14, 1.2, 14, 0, 0, 0, 'stone'); m.box(4, 22, 4, 0, 1.2, 0, 'stone', 0, true); m.cone(2.6, 4, 0, 23.2, 0, 'red', 5, 0); m.box(30, 7, 12, 22, 0, 6, 'white', 0, true); m.cyl(0.12, 0.12, 12, -12, 0, 8, 'grey', 5);
  });
  place(1.2, 1.9, 0, (m) => { // Valle de Viñales: tobacco-drying barns with thatched roofs
    for (const [x, z, r] of [[0, 0, 0], [40, 14, 0.4], [-34, 30, -0.3]]) { m.box(22, 6, 10, x, 0, z, 'wood', r, true); m.cone(14, 7, x, 6, z, 'thatch', 4, Math.PI / 4 + r); }
  });
  place(2.45, 3.68, 0, (m) => { // Presidio Modelo: the circular cell blocks round a watchtower
    ring(5, 70, (x, z) => { m.cyl(22, 22, 14, x, 0, z, 'stone', 22, true, true); m.cyl(21.5, 21.5, 0.3, x, 0, z, 'grey', 22); m.cyl(2.6, 2.6, 22, x, 0, z, 'stone', 8); });
    m.cyl(5, 6, 34, 0, 0, 0, 'cream', 10, false, true); m.cone(7, 6, 0, 34, 0, 'tile', 10, 0);
  });
  place(7.42, 2.52, 0.1, (m) => { // Torre Iznaga: the seven-tier tower of the sugar valley
    for (let i = 0; i < 7; i++) m.box(8 - i * 0.7, 5, 8 - i * 0.7, 0, i * 5, 0, i % 2 ? 'cream' : 'stone', 0, i === 0); m.box(4, 3, 4, 0, 35, 0, 'stone'); m.cone(3, 3, 0, 38, 0, 'tile', 4); m.box(30, 7, 14, 24, 0, 0, 'white', 0, true); m.box(32, 1, 16, 24, 7, 0, 'tile');
  });
  place(8.75, 3.4, 0, (m) => { // Pico Turquino: the summit monument and its flag
    m.box(5, 1.4, 5, 0, 0, 0, 'stone'); m.box(1.4, 3.4, 1.4, 0, 1.4, 0, 'stone'); m.ball(0.9, 0, 4.8, 0, 'brown'); m.cyl(0.1, 0.1, 9, 3, 0, 0, 'grey', 5); m.box(3, 1.8, 0.1, 4.6, 7, 0, 'red');
  }, { solid: false });
  place(8.15, 3.52, 0.3, (m) => { // Desembarco del Granma: the little yacht hauled up the beach, and the memorial
    m.box(14, 1.6, 4.4, 0, 0.3, 0, 'white', 0, true); m.cone(2.4, 4, 8.6, 0.3, 0, 'white', 4, Math.PI / 4); m.box(5, 2.2, 3.2, -1, 1.9, 0, 'cream'); m.cyl(0.14, 0.14, 8.5, 1.5, 1.9, 0, 'grey', 5); m.box(3, 4, 1, -14, 0, 8, 'stone', 0, true);
  }, { dz: -50 });
  place(10.1, 3.1, 0.4, (m) => { // Cuartel Moncada: the yellow barracks with its crenellated roof
    m.box(62, 12, 16, 0, 0, 0, 'yellow', 0, true); for (let x = -30; x < 31; x += 4) m.box(2, 1.6, 1.2, x, 12, 7, 'yellow'); m.box(12, 16, 18, -31, 0, 0, 'cream', 0, true); m.box(12, 16, 18, 31, 0, 0, 'cream', 0, true);
  });
  place(10.12, 3.52, 0.2, (m) => { // Castillo del Morro de Santiago: the fortress on its headland
    m.box(54, 9, 36, 0, 0, 0, 'stone', 0, true); m.box(40, 7, 24, 0, 9, 0, 'cream', 0, true); ring(4, 24, (x, z) => m.cyl(5, 5.4, 14, x * 1.1, 0, z * 0.8, 'stone', 10)); m.cyl(0.12, 0.12, 14, 0, 16, 0, 'grey', 5); m.box(3, 1.8, 0.1, 1.6, 27, 0, 'red');
  });
  place(9.62, 3.1, 0, (m) => { // Basílica del Cobre: twin towers and a dome on the hill
    m.box(38, 18, 24, 0, 0, 0, 'yellow', 0, true); m.box(40, 2, 26, 0, 18, 0, 'brown'); for (const x of [-13, 13]) { m.box(8, 30, 8, x, 0, 12, 'yellow', 0, true); m.cone(5.6, 8, x, 30, 12, 'brown', 4); }
    m.cyl(8, 8, 8, 0, 18, 0, 'cream', 12); m.dome(8, 0, 26, 0, 'brown');
  });
  place(10.5, 3.33, 0, (m) => { m.ball(15, 0, 0, 0, 'grey', 0.8); m.ball(6, 22, 0, 8, 'stone', 0.7); m.ball(4, -20, 0, 10, 'stone', 0.8); }, { solid: false }); // Gran Piedra
  place(10.98, 3.46, 0, (m) => { // the naval base at Guantánamo Bay: hangars, a radar dome, a water tower
    for (let i = 0; i < 3; i++) { m.box(34, 9, 22, -50 + i * 46, 0, 0, 'grey', 0, true); m.cone(17, 6, -50 + i * 46, 9, 0, 'white', 4); }
    m.dome(9, 70, 0, 20, 'white'); m.cyl(9, 9, 1, 70, 0, 20, 'grey', 14); m.cyl(3, 3, 22, -80, 0, 30, 'grey', 8, false, true); m.cyl(7, 7, 6, -80, 22, 30, 'grey', 10);
  });
  place(8.9, 1.0, 0, (m) => { // Cayo Coco: giant flamingos at the resort
    ring(5, 16, (x, z, a) => { m.box(3.6, 3, 5, x, 4, z, 'pink', a, false); m.box(0.5, 4, 0.5, x, 0, z + 0.6, 'pink'); m.box(0.7, 5, 0.7, x + 0.5, 6, z + 1.5, 'pink'); m.box(1, 0.7, 1.8, x + 0.5, 11, z + 2.2, 'red'); });
    m.box(40, 8, 16, 40, 0, 10, 'white', 0, true); m.box(42, 1, 18, 40, 8, 10, 'blue');
  }, { solid: false });
  place(8.85, 2.42, 0.2, (m) => { // Camagüey: a cattle ranch with its barn, windmill, corral and cows
    m.box(20, 7, 12, 0, 0, 0, 'red', 0, true); m.cone(13, 6, 0, 7, 0, 'tile', 4); m.box(1.6, 14, 1.6, 30, 0, -6, 'wood', 0, true); for (let i = 0; i < 4; i++) m.box(8, 0.5, 0.2, 30, 14, -6, 'white', i * 0.78);
    ring(18, 26, (x, z) => m.box(0.3, 1.5, 0.3, 4 + x, 0, 30 + z, 'wood')); for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 6 + (i % 5) * 3.4; m.box(2.2, 1.3, 0.9, 4 + Math.cos(a) * r, 0.6, 30 + Math.sin(a) * r, i % 3 ? 'brown' : 'white', a); }
  }, { solid: false });
  return placed;
}
