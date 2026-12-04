// Buildings: every house tools/houses.py placed, dressed in Isla Roja's facades (/game/city.js facadeKit): its painted window and
// shopfront tiles over its scanned stone walls, a dressed stone cornice, terracotta hip roofs on the small houses.
//   Centro: three to six storeys of the old town's styles, shops on the ground floor (arches, awnings)
//   Vedado: deco and modern blocks, a lobby at the foot, the odd tower
//   elsewhere: one and two storey houses in the old pastels, shuttered windows, tiled roofs (a corner shop now and then)
//   the industrial zone by the port: warehouses
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { facadeKit } from '/game/city.js';

const CELL = 700;   // one mesh per material per 700 m square

function zoneOf(px, py) {
  if (px > 1330 && py > 200 && py < 480) return 'industrial';
  if (px > 640 && px < 930 && py > 260 && py < 560) return 'centro';
  if (px > 290 && px < 640 && py > 240 && py < 460) return 'vedado';
  return 'town';
}

export async function buildBuildings(world) {
  const res = await fetch('data/houses.json');
  if (!res.ok) return null;
  const { houses } = await res.json();
  const K = facadeKit();
  const { TEX, PAL, FLOOR_H, UPPER, GROUND, prism, offsetPoly, colorize, shade, shopKind, STONE, dressedMaterial, tinted } = K;
  const stone = STONE.ready;
  const { metresPerPixel: mpp, imageSize: [iw, ih] } = world.meta;

  const walls = new Map(), dressed = [], plain = [];
  const push = (map, k, g) => { (map.get(k) || map.set(k, []).get(k)).push(g); };
  const cellOf = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

  houses.forEach(([x, z, base, w, d, h, a], i) => {
    // a sequence of its own, from where it stands
    let s = (Math.imul(Math.round(x * 8) | 0, 73856093) ^ Math.imul(Math.round(z * 8) | 0, 19349663)) >>> 0;
    const R = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = (list) => list[Math.floor(R() * list.length)];
    const zone = zoneOf(x / mpp + iw / 2, z / mpp + ih / 2);
    const top = base + h, tall = h - 0.6;                       // h counts the 0.6 m sunk into the ground

    let style, up, gr, tileRoof = false;
    if (zone === 'industrial') { style = 'puerto'; up = gr = 'warehouse'; }
    else if (zone === 'centro') { style = pick(['habana', 'centro', 'vieja', 'habana']); up = pick(UPPER[style]); gr = pick(GROUND[style]); }
    else if (zone === 'vedado') { style = 'vedado'; up = tall > 18 ? 'modern' : pick(['deco', 'deco', 'modern', 'green']); gr = tall > 18 || R() < 0.6 ? 'lobby' : up; }
    else {
      style = R() < 0.6 ? 'vieja' : 'habana';
      up = pick(['green', 'blue', 'wood', 'green', 'deco']);
      gr = R() < 0.1 ? 'shopAwning' : up;                       // now and then a bodega on the corner
      tileRoof = R() < 0.65;
    }
    gr = shopKind(gr, x, z);
    const color = pick(PAL[style]);
    const fh = FLOOR_H[style];
    // stone: the scan and where in it this house's walls start
    const st = stone ? [Math.floor(R() * 4), R()] : undefined;
    const balc = stone && (style === 'vieja' || style === 'habana' || style === 'centro') && TEX[up + 'B'] && R() < 0.45;
    if (balc) up += 'B';

    // the footprint, turned to its street
    const c = Math.cos(a), sn = Math.sin(a);
    const poly = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [x + u * c - v * sn, z + u * sn + v * c]);
    const cell = cellOf(x, z), facade = () => true, side = shade(color, 0.86), roof = '#9b968c';
    const groundTop = Math.min(top, base + 0.6 + fh);
    push(walls, gr + '|' + cell, prism(poly, base, groundTop, shade(color, 0.9), { uv: 'facade', fh: groundTop - base, facade, side, roof, ao: 0.62, stone: st }));
    if (top > groundTop + 0.5) push(walls, up + '|' + cell, prism(poly, groundTop, top, color, { uv: 'facade', fh, facade, side, roof, stone: st }));
    // the cornice: a dressed stone band round the top
    const roofTop = '#' + new THREE.Color(shade(color, 0.82)).lerp(new THREE.Color('#b7795a'), 0.5).getHexString();
    const cornice = prism(offsetPoly(poly, 0.3), top - 0.15, top + 0.35, shade(color, 0.82), stone ? { roof: roofTop, stone: [0, st[1]] } : {});
    if (stone) dressed.push(cornice); else plain.push(colorize(cornice, shade(color, 0.82)));
    // terracotta hip roofs on the small houses
    if (tileRoof) {
      const roofC = pick(['#b3593b', '#a4513a', '#bf6a45', '#9c4a35']);
      plain.push(colorize(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2 + 0.5, 2.4, d / Math.SQRT2 + 0.5)
        .rotateY(-a).translate(x, top + 0.35 + 1.2, z), roofC));
    }
  });

  const group = new THREE.Group();
  const add = (list, material) => {
    if (!list.length) return;
    const m = new THREE.Mesh(mergeGeometries(list), material);
    m.castShadow = true; m.receiveShadow = true; group.add(m);
  };
  const mats = new Map();
  for (const [k, list] of walls) {
    const tex = k.split('|')[0];
    if (!mats.has(tex)) mats.set(tex, tinted(TEX[tex], tex.startsWith('shop') || tex.startsWith('lobby') || tex === 'warehouse'));
    add(list, mats.get(tex));
  }
  // the dressed stone and the plain parts, per cell too
  const byCell = (list) => { const m = new Map(); for (const g of list) { g.computeBoundingBox(); const b = g.boundingBox; push(m, cellOf((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2), g); } return m; };
  if (dressed.length) for (const list of byCell(dressed).values()) add(list, dressedMaterial());
  const plainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  for (const list of byCell(plain).values()) add(list, plainMat);

  return { mesh: group, count: houses.length, list: houses };
}
