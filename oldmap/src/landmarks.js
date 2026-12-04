// The things that make the island what it is, standing where the map marks them (islandData MARKS): low-poly models merged into one
// mesh each, set on the terrain. The airports and airstrips are built from AIRPORTS, the bases from their marks. Nothing is put on a
// highway, a town street or a building: a landmark looks for clear dry ground near its mark, and the parts of an airfield or a base
// that would lie across a road are left out.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ground } from './ground.js';
import { K, MARKS, AIRPORTS, ROADS, spline } from './islandData.js';

const COL = { stone: '#b9ad94', sand: '#e3d9bd', white: '#f1eee6', cream: '#eadfbf', yellow: '#e2c25f', red: '#c8102e', brick: '#a0523a', tile: '#b3593b', green: '#4f7a3a', dark: '#3a3a38', blue: '#2f6fa0', grey: '#9a9a94', pink: '#f08aa0', wood: '#7a5a38', thatch: '#b79b55', brown: '#6b4a2e', grass: '#6f9448',
  asphalt: '#3e3e3b', taxi: '#4b4b47', apron: '#8e8d86', dirt: '#a08a62', olive: '#5d6b3a', khaki: '#c4b68c', drab: '#6f6a52', orange: '#e2671c' };
const tint = (g, hex) => { const c = new THREE.Color(COL[hex] || hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };

export function buildLandmarks(scene, grid, layout = null) {
  const placed = [];
  // ---- what must stay clear: highway and street centrelines (points about every 8 m, with their half-width), in 64 m cells
  const CELL = 64, lines = new Map();
  const addPt = (x, z, hw) => { const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; let a = lines.get(k); if (!a) lines.set(k, (a = [])); a.push(x, z, hw); };
  for (const r of ROADS) {
    const P = spline(r.m ? r.pts.map(([x, z]) => [x / 1000, z / 1000]) : r.pts, 0.008);
    for (const [x, z] of P) addPt(x * 1000, z * 1000, (r.w || 8) / 2);
  }
  for (const sg of layout?.segments || []) {
    const n = Math.max(1, Math.ceil(Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]) / 8));
    for (let i = 0; i <= n; i++) addPt(sg.a[0] + ((sg.b[0] - sg.a[0]) * i) / n, sg.a[1] + ((sg.b[1] - sg.a[1]) * i) / n, (sg.w || 8) / 2);
  }
  const found = [];
  /** Is a box of half-sizes hw×hd at (x, z), turned by `a` (three.js rotation.y), clear of roads, streets, buildings and water? */
  const clear = (x, z, a, hw, hd, own = null, margin = 4) => {
    const c = Math.cos(a), s = Math.sin(a), ex = hw * Math.abs(c) + hd * Math.abs(s), ez = hw * Math.abs(s) + hd * Math.abs(c), R = 12;
    for (let cx = Math.floor((x - ex - R) / CELL); cx <= Math.floor((x + ex + R) / CELL); cx++)
      for (let cz = Math.floor((z - ez - R) / CELL); cz <= Math.floor((z + ez + R) / CELL); cz++) {
        const L = lines.get(`${cx},${cz}`); if (!L) continue;
        for (let i = 0; i < L.length; i += 3) {
          const dx = L[i] - x, dz = L[i + 1] - z, lx = dx * c - dz * s, lz = dx * s + dz * c, m = L[i + 2] + margin; // into the box's frame
          if (Math.abs(lx) < hw + m && Math.abs(lz) < hd + m) return false;
        }
      }
    for (const b of grid.query(x - ex, z - ez, x + ex, z + ez, found)) if (b.lm === undefined || b.lm !== own) return false;
    for (const [px, pz] of [[0, 0], [hw, hd], [hw, -hd], [-hw, hd], [-hw, -hd]]) { const wx = x + px * c + pz * s, wz = z - px * s + pz * c; if (ground.y(wx, wz) < -0.3 || ground.blocked(wx, wz)) return false; }
    return true;
  };
  let LM = 0;
  /**
   * Run `fn(m)` with a part kit; the result becomes one mesh. The landmark goes to the nearest clear dry ground to the map position
   * (`exact`: right on it). With `clip`, every part is tested on its own and the ones that would lie across a road, a street or a
   * building are dropped (an airfield's runway sets `m.free` while it is drawn: it is the reason the place is there).
   */
  const place = (kx, kz, ry, fn, { dx = 0, dz = 0, solid = true, exact = false, clip = false, r: fr = 30, d: fd = fr } = {}) => {
    let [x, z] = K(kx, kz); x += dx; z += dz;
    let ok = exact; // (the search box is the landmark's own footprint, fr x fd half-sizes, not a square round its longest side)
    if (!exact) for (let r = 0; !ok && r <= 600; r += 20) for (let a = 0; a < (r ? Math.max(8, Math.round(r / 12)) : 1) && !ok; a++) {
      const t = (a / Math.max(8, Math.round(r / 12))) * Math.PI * 2, px = x + Math.cos(t) * r, pz = z + Math.sin(t) * r;
      if (clear(px, pz, ry, fr, fd, null, 2)) { x = px; z = pz; ok = true; }
    }
    if (!ok) clip = true; // no clear ground near its mark: it stands on the mark, but no part of it may lie across a road or a building
    const y = ground.y(x, z), parts = [], c = Math.cos(ry), s = Math.sin(ry), id = ++LM;
    const keep = (w, d, px, pz, rot) => m0.free || !clip || clear(x + px * c + pz * s, z - px * s + pz * c, ry + rot, w / 2, d / 2, id, 3);
    const m0 = {
      free: false,
      box: (w, h, d, px, py, pz, col, rot = 0, hit = false) => {
        if (!keep(w, d, px, pz, rot)) return false;
        parts.push(tint(new THREE.BoxGeometry(w, h, d).rotateY(rot).translate(px, py + h / 2, pz), col));
        if (hit && solid) { const wx = x + px * c + pz * s, wz = z - px * s + pz * c; grid.add({ cx: wx, cz: wz, hx: w / 2, hz: d / 2, a: ry + rot, h: y + py + h + 2, lm: id }); }
        return true;
      },
      cyl: (r0, r1, h, px, py, pz, col, seg = 14, open = false, hit = false) => {
        const R = Math.max(r0, r1); if (!keep(R * 2, R * 2, px, pz, 0)) return false;
        parts.push(tint(new THREE.CylinderGeometry(r0, r1, h, seg, 1, open).translate(px, py + h / 2, pz), col));
        if (hit && solid) { const wx = x + px * c + pz * s, wz = z - px * s + pz * c; grid.add({ cx: wx, cz: wz, hx: R * 0.9, hz: R * 0.9, a: 0, h: y + py + h, lm: id }); }
        return true;
      },
      cone: (r, h, px, py, pz, col, seg = 4, rot = Math.PI / 4) => keep(r * 2, r * 2, px, pz, 0) && !!parts.push(tint(new THREE.ConeGeometry(r, h, seg).rotateY(rot).translate(px, py + h / 2, pz), col)),
      dome: (r, px, py, pz, col) => keep(r * 2, r * 2, px, pz, 0) && !!parts.push(tint(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(px, py, pz), col)),
      ball: (r, px, py, pz, col, sy = 1) => keep(r * 2, r * 2, px, pz, 0) && !!parts.push(tint(new THREE.IcosahedronGeometry(r, 1).scale(1, sy, 1).translate(px, py + r * sy, pz), col)),
    };
    fn(m0, { x, z, y, clear: (px, pz, w, d, rot = 0) => clear(x + px * c + pz * s, z - px * s + pz * c, ry + rot, w / 2, d / 2, id, 3) });
    if (!parts.length) return;
    const geo = mergeGeometries(parts), m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); placed.push({ x, z, y });
  };
  /** A landmark at the map mark of that name. */
  const at = (name, ry, fn, opts) => { const mk = MARKS.find((q) => q[0] === name); if (mk) place(mk[1][0], mk[1][1], ry, fn, opts); };
  const ring = (n, r, f) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; f(Math.cos(a) * r, Math.sin(a) * r, a, i); } };

  // Havana
  at('Estadio Latinoamericano', 0, (m) => { // Estadio Latinoamericano: the baseball stadium, open ring with the field inside and four light towers
    m.cyl(60, 64, 17, 0, 0, 0, 'cream', 28, true); m.cyl(46, 46, 0.3, 0, 0, 0, 'grass', 28); m.cyl(56, 56, 3, 0, 14, 0, 'red', 28, true);
    ring(4, 52, (x, z) => { m.cyl(0.8, 1.1, 42, x, 0, z, 'grey', 6); m.box(7, 3, 1.4, x, 42, z, 'white'); });
  }, { r: 66 });
  at('Central del Norte · tren eléctrico', 0.3, (m) => { // Hershey: the sugar mill with its chimney and silos, and the electric train's station
    m.box(60, 20, 30, 0, 0, 0, 'brick', 0, true); m.box(64, 3, 34, 0, 20, 0, 'tile'); m.cyl(2.3, 3, 56, 36, 0, -10, 'brick', 10, false, true); m.cyl(2.4, 2.4, 4, 36, 52, -10, 'white', 10);
    ring(3, 9, (x, z) => m.cyl(5, 5, 24, -44 + x, 0, 18 + z, 'grey', 12, false, true)); m.box(26, 5, 10, 0, 0, 40, 'wood', 0, true);
  }, { r: 60 });
  at('Playa Azul', 0.0, (m) => { // Varadero: the hotel strip, Xanadú and a beach full of umbrellas
    for (let i = 0; i < 6; i++) { m.box(34, 18 + (i % 3) * 6, 18, -150 + i * 62, 0, 0, 'white', 0, true); m.box(36, 1.6, 20, -150 + i * 62, 18 + (i % 3) * 6, 0, 'blue'); }
    m.box(28, 11, 18, 110, 0, 40, 'white', 0, true); m.cone(20, 7, 110, 11, 40, 'blue', 4);
    for (let i = 0; i < 26; i++) { const x = -170 + i * 14, z = 52 + (i % 3) * 6; m.cyl(0.12, 0.12, 2.6, x, 0, z, 'grey', 5); m.cone(1.9, 0.8, x, 2.4, z, i % 2 ? 'red' : 'white', 8, 0); }
  }, { r: 60, clip: true });
  at('Ciénaga del Sur · cocodrilos', 0.4, (m) => { // Ciénaga de Zapata: the crocodile at the swamp's gate
    m.box(14, 1.5, 3.4, 0, 0.5, 0, 'green', 0, true); m.box(5, 1.1, 2, 9.5, 0.5, 0, 'green'); m.box(14, 0.5, 1, -12, 0.4, 0, 'green'); for (const [x, z] of [[-4, 2], [-4, -2], [4, 2], [4, -2]]) m.box(1.1, 0.7, 1, x, 0, z, 'green');
    m.box(0.35, 0.35, 0.35, 11.4, 1.6, 0.7, 'yellow'); m.box(0.35, 0.35, 0.35, 11.4, 1.6, -0.7, 'yellow'); m.box(20, 0.4, 5, 0, 0, 14, 'wood'); m.box(0.4, 5, 0.4, -9, 0, 14, 'wood'); m.box(7, 1.6, 0.3, -9, 5, 14, 'red');
  }, { solid: false });
  at('Vegas finas · casas de tabaco', 0, (m) => { // Valle de Viñales: tobacco-drying barns with thatched roofs
    for (const [x, z, r] of [[0, 0, 0], [40, 14, 0.4], [-34, 30, -0.3]]) { m.box(22, 6, 10, x, 0, z, 'wood', r, true); m.cone(14, 7, x, 6, z, 'thatch', 4, Math.PI / 4 + r); }
  }, { r: 50 });
  at('Isla del Tesoro · Presidio', 0, (m) => { // Presidio Modelo: the circular cell blocks round a watchtower
    ring(5, 70, (x, z) => { m.cyl(22, 22, 14, x, 0, z, 'stone', 22, true, true); m.cyl(21.5, 21.5, 0.3, x, 0, z, 'grey', 22); m.cyl(2.6, 2.6, 22, x, 0, z, 'stone', 8); });
    m.cyl(5, 6, 34, 0, 0, 0, 'cream', 10, false, true); m.cone(7, 6, 0, 34, 0, 'tile', 10, 0);
  }, { r: 95 });
  at('Torre de los Ingenios', 0.1, (m) => { // Torre Iznaga: the seven-tier tower of the sugar valley
    for (let i = 0; i < 7; i++) m.box(8 - i * 0.7, 5, 8 - i * 0.7, 0, i * 5, 0, i % 2 ? 'cream' : 'stone', 0, i === 0); m.box(4, 3, 4, 0, 35, 0, 'stone'); m.cone(3, 3, 0, 38, 0, 'tile', 4); m.box(30, 7, 14, 24, 0, 0, 'white', 0, true); m.box(32, 1, 16, 24, 7, 0, 'tile');
  }, { r: 40 });
  at('Pico Real · 224 m', 0, (m) => { // Pico Turquino: the summit monument and its flag
    m.box(5, 1.4, 5, 0, 0, 0, 'stone'); m.box(1.4, 3.4, 1.4, 0, 1.4, 0, 'stone'); m.ball(0.9, 0, 4.8, 0, 'brown'); m.cyl(0.1, 0.1, 9, 3, 0, 0, 'grey', 5); m.box(3, 1.8, 0.1, 4.6, 7, 0, 'red');
  }, { solid: false });
  at('Cuartel Moncada', 0.4, (m) => { // Cuartel Moncada: the yellow barracks with its crenellated roof
    m.box(62, 12, 16, 0, 0, 0, 'yellow', 0, true); for (let x = -30; x < 31; x += 4) m.box(2, 1.6, 1.2, x, 12, 7, 'yellow'); m.box(12, 16, 18, -31, 0, 0, 'cream', 0, true); m.box(12, 16, 18, 31, 0, 0, 'cream', 0, true);
  }, { r: 45 });
  at('Castillo del Morro de Santiago', 0.2, (m) => { // Castillo del Morro de Santiago: the fortress on its headland
    m.box(54, 9, 36, 0, 0, 0, 'stone', 0, true); m.box(40, 7, 24, 0, 9, 0, 'cream', 0, true); ring(4, 24, (x, z) => m.cyl(5, 5.4, 14, x * 1.1, 0, z * 0.8, 'stone', 10)); m.cyl(0.12, 0.12, 14, 0, 16, 0, 'grey', 5); m.box(3, 1.8, 0.1, 1.6, 27, 0, 'red');
  }, { r: 40 });
  at('Santuario del Cobre', 0, (m) => { // Basílica del Cobre: twin towers and a dome on the hill
    m.box(38, 18, 24, 0, 0, 0, 'yellow', 0, true); m.box(40, 2, 26, 0, 18, 0, 'brown'); for (const x of [-13, 13]) { m.box(8, 30, 8, x, 0, 12, 'yellow', 0, true); m.cone(5.6, 8, x, 30, 12, 'brown', 4); }
    m.cyl(8, 8, 8, 0, 18, 0, 'cream', 12); m.dome(8, 0, 26, 0, 'brown');
  }, { r: 30 });
  at('Gran Piedra', 0, (m) => { m.ball(15, 0, 0, 0, 'grey', 0.8); m.ball(6, 22, 0, 8, 'stone', 0.7); m.ball(4, -20, 0, 10, 'stone', 0.8); }, { solid: false }); // Gran Piedra
  at('Base naval de la bahía', 0, (m) => { // the naval base at Guantánamo Bay: hangars, a radar dome, a water tower
    for (let i = 0; i < 3; i++) { m.box(34, 9, 22, -50 + i * 46, 0, 0, 'grey', 0, true); m.cone(17, 6, -50 + i * 46, 9, 0, 'white', 4); }
    m.dome(9, 70, 0, 20, 'white'); m.cyl(9, 9, 1, 70, 0, 20, 'grey', 14); m.cyl(3, 3, 22, -80, 0, 30, 'grey', 8, false, true); m.cyl(7, 7, 6, -80, 22, 30, 'grey', 10);
  }, { r: 90, clip: true });
  at('Cayos del Norte', 0, (m) => { // Cayo Coco: giant flamingos at the resort
    ring(5, 16, (x, z, a) => { m.box(3.6, 3, 5, x, 4, z, 'pink', a, false); m.box(0.5, 4, 0.5, x, 0, z + 0.6, 'pink'); m.box(0.7, 5, 0.7, x + 0.5, 6, z + 1.5, 'pink'); m.box(1, 0.7, 1.8, x + 0.5, 11, z + 2.2, 'red'); });
    m.box(40, 8, 16, 40, 0, 10, 'white', 0, true); m.box(42, 1, 18, 40, 8, 10, 'blue');
  }, { solid: false });
  at('Hato ganadero La Ermita', 0.2, (m) => { // Camagüey: a cattle ranch with its barn, windmill, corral and cows
    m.box(20, 7, 12, 0, 0, 0, 'red', 0, true); m.cone(13, 6, 0, 7, 0, 'tile', 4); m.box(1.6, 14, 1.6, 30, 0, -6, 'wood', 0, true); for (let i = 0; i < 4; i++) m.box(8, 0.5, 0.2, 30, 14, -6, 'white', i * 0.78);
    ring(18, 26, (x, z) => m.box(0.3, 1.5, 0.3, 4 + x, 0, 30 + z, 'wood')); for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 6 + (i % 5) * 3.4; m.box(2.2, 1.3, 0.9, 4 + Math.cos(a) * r, 0.6, 30 + Math.sin(a) * r, i % 3 ? 'brown' : 'white', a); }
  }, { solid: false, r: 45 });

  // ---- the far side of the harbour mouth, on the island's own ground
  at('Castillo del Morro', 0.5, (m) => { // El Morro: the stepped fortress on its point and the lighthouse
    m.box(56, 8, 40, 0, -1.5, 0, '#b59f7a', 0, true); m.box(40, 5, 28, 0, 6.5, 0, '#a99971', 0, true); m.box(30, 3, 4, 0, 6.5, -22, '#b59f7a');
    for (const [x, z] of [[-28, -20], [28, -20], [-28, 20], [28, 20]]) { m.box(8, 10, 8, x, -1.5, z, '#b3a27a', Math.PI / 4); m.box(9, 1, 9, x, 8.5, z, '#a99971', Math.PI / 4); }
    m.cyl(2.2, 2.8, 24, 14, 11.5, 0, '#e9e1cf', 12, false, true); m.cyl(2.4, 2.4, 3, 14, 35.5, 0, '#2b2b2b', 12); m.cone(2.6, 2, 14, 38.5, 0, '#8a3d2a', 12, 0);
  }, { r: 40 });
  at('Fortaleza de La Cabaña', 0.12, (m) => { // La Cabaña: the long bastioned walls on the ridge, barracks inside
    for (const [w, d, x, z] of [[150, 5, 0, -34], [150, 5, 0, 34], [5, 72, -75, 0], [5, 72, 75, 0]]) m.box(w, 9, d, x, -1, z, '#b8a67e', 0, true);
    for (const [x, z] of [[-75, -34], [75, -34], [-75, 34], [75, 34]]) m.box(14, 10, 14, x, -1, z, '#ad9b72', Math.PI / 4, true);
    for (let i = 0; i < 3; i++) { m.box(36, 8, 12, -46 + i * 46, 0, -12, '#c9b98e', 0, true); m.box(37, 1.4, 13, -46 + i * 46, 8, -12, '#8a3d2a'); }
    m.box(60, 0.3, 26, 0, 0.05, 14, '#a59a80'); m.cyl(0.14, 0.14, 14, 0, 0, 14, 'grey', 5); m.box(4.2, 2.6, 0.12, 2.2, 11, 14, 'red');
  }, { r: 84, d: 43 }); // (its real footprint: the search finds the ridge between the VÃ­a Blanca and the sea, off the road from the harbour bridge)
  place(0.24, -0.075, 0, (m) => { // the Cristo de La Habana on the hill above Casablanca
    m.box(7, 4, 7, 0, 0, 0, '#d9d4c4', 0, true); m.cyl(1.1, 1.8, 12, 0, 4, 0, '#f2efe6', 10); m.box(11, 0.9, 1, 0, 12.6, 0, '#f2efe6'); m.ball(1.1, 0, 15, 0, '#f2efe6');
  }, { r: 6 });

  // ---- airports and airstrips (islandData AIRPORTS): the runway on its levelled ground, and beside it what the field is for
  const plane = (m, px, pz, rot, sc = 1, col = 'white', tail = 'red') => { // a parked airliner (sc 1) or a fighter / light plane
    const c = Math.cos(rot), s = Math.sin(rot), P = (u, v) => [px + u * c + v * s, pz - u * s + v * c];
    m.box(30 * sc, 3.6 * sc, 3.6 * sc, ...[P(0, 0)].flatMap(([a, b]) => [a, 1.4 * sc, b]), col, rot);
    m.box(7 * sc, 0.5 * sc, 30 * sc, ...[P(1 * sc, 0)].flatMap(([a, b]) => [a, 2.6 * sc, b]), col, rot);
    m.box(3.5 * sc, 0.4 * sc, 11 * sc, ...[P(-13 * sc, 0)].flatMap(([a, b]) => [a, 4 * sc, b]), col, rot);
    m.box(4 * sc, 5.5 * sc, 0.5 * sc, ...[P(-13.5 * sc, 0)].flatMap(([a, b]) => [a, 4.4 * sc, b]), tail, rot);
  };
  const hangar = (m, px, pz, w, d, h, wall, roof) => { if (m.box(w, h, d, px, 0, pz, wall, 0, true)) { m.box(w + 1, h * 0.28, d * 0.7, px, h, pz, roof); m.box(w + 0.6, h * 0.14, d * 0.36, px, h * 1.28, pz, roof); } };
  const sock = (m, px, pz) => { m.cyl(0.12, 0.12, 7, px, 0, pz, 'grey', 5); m.box(3.2, 0.9, 0.9, px + 1.6, 6.2, pz, 'orange'); };
  const tower = (m, px, pz, h, col = 'white', cab = 'blue') => { if (m.cyl(3.6, 4.4, h, px, 0, pz, col, 10, false, true)) { m.box(10, 5, 10, px, h, pz, cab); m.box(11, 0.8, 11, px, h + 5, pz, col); } };
  for (const a of AIRPORTS) {
    const L = a.len * 1000, W = a.w, ry = -a.a, kind = a.kind, big = kind === 'intl' || kind === 'regional', mil = kind === 'military';
    place(a.c[0], a.c[1], ry, (m, at) => {
      m.free = true; // the runway itself
      if (kind === 'strip') { m.box(L, 0.14, W, 0, 0.02, 0, 'dirt'); m.box(L - 20, 0.16, 1.2, 0, 0.02, -W / 2 + 2, '#c9b98e'); m.box(L - 20, 0.16, 1.2, 0, 0.02, W / 2 - 2, '#c9b98e'); }
      else {
        m.box(L, 0.22, W, 0, 0.03, 0, 'asphalt');
        for (let x = -L / 2 + 70; x < L / 2 - 70; x += 50) m.box(24, 0.24, 1, x, 0.03, 0, 'white');
        for (const e of [-1, 1]) { m.box(L - 4, 0.24, 0.7, 0, 0.03, e * (W / 2 - 1.4), 'white'); for (let k = 0; k < 10; k++) if (k !== 4 && k !== 5) m.box(20, 0.24, W / 24, e * (L / 2 - 16), 0.03, -W / 2 + (W * (k + 0.5)) / 10, 'white'); m.box(4, 0.24, W - 4, e * (L / 2 - 34), 0.03, 0, 'white'); }
      }
      m.free = false;
      // the buildings go on the side with room for them (away from the roads)
      const deep = big ? 180 : mil ? 150 : kind === 'small' ? 70 : 34, room = (sd) => { let n = 0; for (let x = -L / 2 + 40; x <= L / 2 - 40; x += 40) for (let v = W / 2 + 20; v < W / 2 + deep; v += 30) n += at.clear(x, sd * v, 30, 24) ? 1 : 0; return n; };
      const S = room(-1) >= room(1) ? -1 : 1, Z = (v) => S * v;
      if (kind === 'strip') { m.box(9, 3.4, 6, -L / 2 + 30, 0, Z(W / 2 + 14), 'wood', 0, true); m.box(10, 0.5, 7, -L / 2 + 30, 3.4, Z(W / 2 + 14), 'tile'); sock(m, L / 2 - 30, Z(W / 2 + 10)); plane(m, -L / 2 + 52, Z(W / 2 + 16), 0.4, 0.32, 'yellow', 'yellow'); return; }
      const tz = W / 2 + 40, ap = big ? 70 : 46, az = tz + 9 + ap / 2 + 4;
      m.box(L * 0.82, 0.2, 18, 0, 0.02, Z(tz), 'taxi');
      for (const x of [-L * 0.39, 0, L * 0.39]) m.box(16, 0.2, tz - W / 2, x, 0.02, Z((tz + W / 2) / 2), 'taxi');
      if (big) {
        const aw = kind === 'intl' ? 340 : 200, tw = kind === 'intl' ? 150 : 80, tzc = az + ap / 2 + 18;
        for (let x = -aw / 2 + 20; x < aw / 2; x += 40) for (let v = -ap / 2 + 17.5; v < ap / 2; v += 35) m.box(40, 0.2, 35, 60 + x, 0.02, Z(az + v), 'apron'); // in tiles: a road only takes out what it crosses
        if (m.box(tw, 12, 30, 60, 0, Z(tzc), 'white', 0, true)) { m.box(tw + 2, 2, 32, 60, 12, Z(tzc), 'blue'); m.box(tw * 0.4, 6, 14, 60, 0, Z(tzc - 21), 'white'); m.box(tw - 10, 0.6, 3, 60, 4, Z(tzc - 16), 'blue'); }
        tower(m, 60 - aw / 2 - 30, Z(tzc), kind === 'intl' ? 36 : 26);
        for (let i = 0; i < (kind === 'intl' ? 4 : 2); i++) plane(m, 60 - aw / 2 + 50 + i * 75, Z(az - 6), S * Math.PI / 2, kind === 'intl' ? 1 : 0.75, 'white', i % 2 ? 'blue' : 'red');
        hangar(m, -L * 0.3, Z(az + 8), 64, 46, 16, 'grey', 'grey'); hangar(m, -L * 0.3 - 80, Z(az + 8), 64, 46, 16, 'grey', 'grey');
        m.box(120, 0.2, 60, 60 + aw / 2 + 80, 0.02, Z(tzc + 10), 'apron'); // the car park
        sock(m, L / 2 - 60, Z(W / 2 + 22));
      } else if (mil) {
        m.box(L * 0.7, 0.2, 60, 0, 0.02, Z(az + 6), 'taxi');
        for (let i = 0; i < 4; i++) { const x = -L * 0.3 + i * (L * 0.2); hangar(m, x, Z(az + 62), 40, 30, 11, 'olive', 'drab'); plane(m, x, Z(az + 18), S * Math.PI / 2, 0.42, 'grey', 'red'); }
        for (let i = 0; i < 3; i++) { const x = L * 0.32 + i * 0; m.box(14, 2.6, 2, x, 0, Z(az - 10 + i * 22), 'drab'); } // revetments
        tower(m, -L * 0.42, Z(az + 40), 16, 'khaki', 'olive');
        sock(m, L / 2 - 30, Z(W / 2 + 14));
      } else { // a small field: an apron, a hangar, the office with its little tower
        m.box(110, 0.2, ap, -L * 0.25, 0.02, Z(az), 'apron');
        hangar(m, -L * 0.25 - 30, Z(az + ap / 2 + 18), 34, 26, 9, 'grey', 'grey');
        if (m.box(20, 5, 10, -L * 0.25 + 30, 0, Z(az + ap / 2 + 12), 'cream', 0, true)) { m.box(21, 0.8, 11, -L * 0.25 + 30, 5, Z(az + ap / 2 + 12), 'tile'); m.box(5, 4, 5, -L * 0.25 + 36, 5.8, Z(az + ap / 2 + 12), 'blue'); }
        plane(m, -L * 0.25 - 20, Z(az), 0.3, 0.4, 'white', 'blue'); plane(m, -L * 0.25 + 15, Z(az - 4), -0.2, 0.36, 'yellow', 'red');
        sock(m, L / 2 - 30, Z(W / 2 + 12));
      }
    }, { exact: true, clip: true, solid: true });
  }

  // ---- the military: the Ciudad Militar, the training camp, radar and radio, the coastal posts
  const base = (m, n) => { // barracks round a parade ground, the headquarters and its flag, water tower, motor pool, a wall with towers
    const hw = 40 + n * 22, hd = 80;
    m.box(n * 30 + 30, 0.15, 56, 0, 0.02, 0, 'apron');
    m.box(30, 11, 18, 0, 0, -58, 'khaki', 0, true) && m.box(32, 1.4, 20, 0, 11, -58, 'olive');
    m.cyl(0.16, 0.16, 15, 0, 0, -36, 'grey', 5) && m.box(4.2, 2.6, 0.12, 2.2, 12, -36, 'red');
    for (let i = 0; i < n; i++) { const x = -hw + 32 + i * ((2 * hw - 64) / Math.max(1, n - 1)); for (const z of [-58, 50]) if (!(z < 0 && Math.abs(x) < 26)) { if (m.box(34, 7, 11, x, 0, z, 'khaki', 0, true)) m.box(35, 1.2, 12, x, 7, z, 'olive'); } }
    m.box(52, 6, 14, -hw + 34, 0, 72, 'drab', 0, true); for (let i = 0; i < 4; i++) m.box(6, 2.6, 2.4, -hw + 18 + i * 10, 0, 60, 'olive');
    if (m.cyl(1, 1, 18, hw - 18, 0, -hd + 14, 'grey', 6)) m.cyl(5, 5, 6, hw - 18, 18, -hd + 14, 'khaki', 12);
    const wall = (w, d, px, pz) => m.box(w, 2.6, d, px, 0, pz, 'drab', 0, true);
    wall(2 * hw, 0.4, 0, -hd); wall(0.4, 2 * hd, -hw, 0); wall(0.4, 2 * hd, hw, 0); wall(hw - 9, 0.4, -(hw + 9) / 2, hd); wall(hw - 9, 0.4, (hw + 9) / 2, hd);
    for (const [px, pz] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]]) if (m.box(3.4, 9, 3.4, px, 0, pz, 'drab', 0, true)) m.box(5, 2.4, 5, px, 9, pz, 'olive');
  };
  at('Ciudad Militar Columbia', 0.418, (m) => base(m, 5), { exact: true, clip: true });
  at('Campo de entrenamiento', 0, (m) => { base(m, 3); for (let i = 0; i < 5; i++) m.box(2, 1.2, 8, -30 + i * 15, 0, 110, 'brown'); }, { r: 110, clip: true });
  const radar = (m) => { if (m.box(18, 5, 12, 0, 0, 0, 'khaki', 0, true)) m.box(19, 0.8, 13, 0, 5, 0, 'olive'); m.cyl(5, 5, 4, 14, 0, 0, 'grey', 14, false, true) && m.dome(5.5, 14, 4, 0, 'white'); m.cyl(0.4, 0.4, 22, -12, 0, 6, 'grey', 5) && m.box(7, 2.6, 0.3, -12, 21, 6, 'grey'); };
  at('Estación de radar', 0, radar, { r: 30 });
  at('Puesto de observación costera', 0, (m) => { if (m.box(4, 12, 4, 0, 0, 0, 'drab', 0, true)) m.box(6, 3, 6, 0, 12, 0, 'olive'); m.box(10, 3, 6, 9, 0, 0, 'khaki', 0, true); }, { r: 14 });
  at('Torre de Radio Rebelde', 0, (m) => { for (let i = 0; i < 9; i++) m.box(3.2 - i * 0.3, 9, 3.2 - i * 0.3, 0, i * 9, 0, i % 2 ? 'red' : 'white', 0, i === 0); m.box(14, 4, 10, 12, 0, 8, 'cream', 0, true); }, { r: 20 });
  at('Base naval del Rosal', 0, (m) => {
    for (let i = 0; i < 3; i++) { m.box(34, 9, 22, -50 + i * 46, 0, 0, 'grey', 0, true); m.cone(17, 6, -50 + i * 46, 9, 0, 'white', 4); }
    m.cyl(3, 3, 22, 70, 0, 20, 'grey', 8, false, true) && m.cyl(7, 7, 6, 70, 22, 20, 'grey', 10); m.box(30, 6, 12, 60, 0, -24, 'khaki', 0, true);
  }, { r: 90, clip: true });
  return placed;
}
