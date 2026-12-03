// What surrounds the streets: the far side of the harbour (La Cabaña, El Morro, Casablanca, Cristo), the Castillo de la
// Punta, the names of the big avenues and places, and what the city plan (M) draws under the blocks.
import * as THREE from 'three';
import { P, LAND, FAR_SHORE, AVENUES, pointInPoly, RIVER, RIVER_W } from './world.js';
import { rng, pick } from './util.js';

const mats = {};
const M = (color, o = {}) => { const k = color + JSON.stringify(o); return (mats[k] ??= new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o })); };
function speckle(base, light, dark, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 12; i++) { g.fillStyle = Math.random() < 0.5 ? light : dark; g.fillRect(Math.random() * size, Math.random() * size, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function tablet(w, h, bg, fg, text, size) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  do { g.font = `700 ${size}px Oswald, Impact, sans-serif`; size -= 2; } while (size > 12 && g.measureText(text).width > w - 36);
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildHavana(scene, grid, graph, city) {
  const r = rng(1959);
  const add = (m) => { scene.add(m); return m; };
  const solid = (x0, z0, x1, z1, y0, y1, color, hit = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), M(color));
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; scene.add(m);
    if (hit) grid.add({ x0, z0, x1, z1, h: y1 });
    return m;
  };
  const sign = (text, x, y, z, w = 9, h = 2.2, ry = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tablet(512, Math.round(512 * h / w), '#1c1a16', '#efe3c6', text, 54), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
  };
  const inst = (geo, mat, list, place) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
    list.forEach((it, i) => { const [x, y, z, sx, sy, sz, ry] = place(it); m.setMatrixAt(i, M4.compose(V.set(x, y, z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry || 0), S.set(sx, sy, sz))); });
    m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
  };

  // ------------------------------------------------------------ the far side of the harbour
  const land = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(FAR_SHORE.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: speckle('#9a9a64', 'rgba(210,200,130,.4)', 'rgba(70,90,40,.4)'), roughness: 1 }));
  { const uv = land.geometry.attributes.uv, p = land.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 24, p.getZ(i) / 24); }
  land.position.y = 0.03; land.receiveShadow = true; add(land);
  const hills = [[P(500, 168), 80, 62, 34, '#7f9b5a'], [P(640, 262), 70, 52, 28, '#86a05e'], [P(395, 98), 38, 34, 16, '#7f9b5a'], [P(740, 150), 110, 90, 22, '#86a05e']];
  for (const [[x, z], rx, rz, h, color] of hills) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(rx, h, rz), M(color, { flatShading: true }));
    hill.position.set(x, 0, z); hill.receiveShadow = true; add(hill);
  }
  { // La Cabaña on its ridge
    const [cx, cz] = P(500, 168), stone = '#b8a67e';
    for (const [x0, z0, x1, z1] of [[-34, -26, 34, -22.5], [-34, -26, -30.5, 26], [30.5, -26, 34, 26], [-34, 22.5, 34, 26]]) solid(cx + x0, cz + z0, cx + x1, cz + z1, 8, 33, stone, false);
    solid(cx - 18, cz - 12, cx + 14, cz + 10, 28, 35, '#a99971', false);
    sign('LA CABAÑA', cx, 40, cz + 26.5, 14, 3, 0);
  }
  { // El Morro: the fortress and its lighthouse
    const [cx, cz] = P(395, 96);
    solid(cx - 22, cz - 16, cx + 22, cz + 16, 2, 11, '#b59f7a', false); solid(cx - 14, cz - 10, cx + 14, cz + 10, 11, 14, '#a99971', false);
    add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(2, 2.6, 22, 12), M('#e9e1cf')), { castShadow: true })).position.set(cx + 8, 25, cz);
    add(new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3, 12), M('#2b2b2b'))).position.set(cx + 8, 37.5, cz);
  }
  { // Cristo de La Habana on the hill above Casablanca
    const [cx, cz] = P(644, 254), base = 26;
    solid(cx - 3, cz - 3, cx + 3, cz + 3, base - 1, base + 3, '#d9d4c4', false);
    add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 12, 10), M('#f2efe6')), { castShadow: true })).position.set(cx, base + 9, cz);
    add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(11, 0.9, 1), M('#f2efe6')), { castShadow: true })).position.set(cx, base + 13.4, cz);
    add(Object.assign(new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), M('#f2efe6')), { castShadow: true })).position.set(cx, base + 16, cz);
  }
  // Casablanca: coloured houses on the slope
  const houses = [];
  for (let n = 0; n < 700 && houses.length < 420; n++) {
    const [x, z] = P(520 + r() * 330, 200 + r() * 150);
    if (!pointInPoly(FAR_SHORE, x, z) || Math.hypot(x - P(500, 168)[0], z - P(500, 168)[1]) < 36) continue;
    houses.push([x, z, 5 + r() * 6, 3 + r() * 3, 4 + r() * 5, pick(r, ['#e8a598', '#f2c46d', '#7fc8c0', '#e9d8a6', '#9fc5a8', '#f0e2c8', '#86b3c9', '#d98e73'])]);
  }
  const boxes = inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), houses, ([x, z, w, h, d]) => [x, h / 2 + 4, z, w, h, d, 0]);
  const tint = new THREE.Color(); houses.forEach((h, i) => boxes.setColorAt(i, tint.set(h[5])));
  inst(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), M('#b3593b', { flatShading: true }), houses, ([x, z, w, h, d]) => [x, h + 4.9, z, w * 0.75, 1.8, d * 0.75, 0]);

  { // Castillo de San Salvador de la Punta
    const [cx, cz] = P(322, 198), x0 = cx - 18, x1 = cx + 16, z0 = cz - 16, z1 = cz + 4;
    solid(x0, z0, x1, z1, -1.5, 2.4, '#b8a67e'); solid(x0 + 4, z0 + 4, x1 - 4, z1 - 3, 2.4, 6.4, '#c4b38a');
    for (const [x, z] of [[x0 + 2, z0 + 2], [x1 - 2, z0 + 2]]) {
      solid(x - 2.4, z - 2.4, x + 2.4, z + 2.4, 2.4, 9, '#b3a27a');
      add(Object.assign(new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.2, 4).rotateY(Math.PI / 4), M('#8a3d2a')), { castShadow: true })).position.set(x, 10, z);
    }
    sign('CASTILLO DE LA PUNTA', cx, 11, z1 + 0.4, 14, 2.4, 0);
  }

  // ------------------------------------------------------------ names of the avenues and places
  for (const av of AVENUES) { const a = av.pts[Math.floor(av.pts.length / 2)]; if (av.name) city.labels.push({ text: av.name, x: a[0], z: a[1], kind: 'street' }); }
  { // the districts' named streets (Galiano, Neptuno, Línea, Paseo...): the name at the middle of each one's longest stretch
    const best = new Map(), N = graph.nodes;
    for (const [a, b, len] of graph.edges) {
      const st = graph.street(a, b); if (!st || !st.name || st.owner === 'avenue') continue;
      const cur = best.get(st.name); if (!cur || len > cur.len) best.set(st.name, { len, x: (N[a].x + N[b].x) / 2, z: (N[a].z + N[b].z) / 2 });
    }
    for (const [name, e] of best) city.labels.push({ text: name, x: e.x, z: e.z, kind: 'street' });
  }
  const lab = (text, px, py, kind = 'poi') => { const [x, z] = P(px, py); city.labels.push({ text, x, z, kind }); };
  lab('CASTILLO DE LA PUNTA', 326, 180);
  lab('TÚNEL DE LA HABANA', 372, 150, 'water'); lab('BAHÍA DE LA HABANA', 500, 215, 'water'); lab('STRAITS OF FLORIDA', 120, 190, 'water'); lab('EL MORRO', 394, 76); lab('LA CABAÑA', 500, 150);
  lab('CRISTO', 644, 236); lab('CASABLANCA', 690, 300); lab('TERMINAL DE FERRIS', 600, 540); lab('MUELLE DE LUZ', 600, 484);

  // what the big map draws below the blocks: the far shore and the mainland
  city.extras = {
    paint(g, X, Z, MS) {
      const fill = (poly, color, stroke) => { g.fillStyle = color; g.beginPath(); poly.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); } };
      fill(FAR_SHORE, '#c9c9a0', 'rgba(60,45,30,.55)');
      g.fillStyle = '#b3b383'; for (const [[x, z], rx, rz] of hills.slice(0, 2)) { g.beginPath(); g.ellipse(X(x), Z(z), rx * MS, rz * MS, 0, 0, 7); g.fill(); }
      fill(LAND, '#c3cf9f', 'rgba(60,45,30,.6)');
      for (const d of city.districts || []) if (d.outline) fill(d.poly, d.style === 'vedado' ? '#cdd6a8' : '#d9d2b0'); // the city's districts, as the printer tints them
      g.strokeStyle = '#6fa3a0'; g.lineWidth = RIVER_W * MS; g.lineJoin = g.lineCap = 'round'; // the Almendares
      g.beginPath(); RIVER.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.stroke(); g.lineCap = 'butt';
    },
  };
  return city.extras;
}
