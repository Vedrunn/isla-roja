// The world map and the radar, drawn from the live world rather than from a picture: land, sea, shelf and hills from the terrain's own heights,
// the towns from the city's blocks, streets and houses, the highways, bridges and railways from the island's roads, the airfields and the marks
// from their data. Move a road, a block or a bridge and both maps follow, because there is nothing else for them to draw from.
// Two palettes over the same geometry: ATLAS (the pause-screen map, bright) and RADAR (the minimap, darker so the streets and the route read at speed).
import { OX, OZ, GW, GH, SCALE, SEA, HM, EMAX, K, AIRPORTS, MARKS, REGIONS, WATERS, CITIES, DISTRICTS } from './nmdata.js';

const BX0 = OX, BZ0 = OZ, BW = GW * SCALE, BH = GH * SCALE;
const mix = (a, b, t) => a + (b - a) * t, clamp01 = (t) => Math.max(0, Math.min(1, t));
const lerp3 = (A, B, t) => [mix(A[0], B[0], t), mix(A[1], B[1], t), mix(A[2], B[2], t)];

export const ATLAS = {
  deep: [40, 82, 118], shallow: [92, 160, 184], reef: [146, 200, 204], lake: [86, 148, 178],
  beach: [234, 223, 182], low: [196, 210, 156], mid: [164, 182, 124], high: [150, 146, 110], peak: [196, 188, 168], coast: [70, 66, 52],
  urban: '#d3cdc0', block: '#ece7dc', plaza: '#e2d9c6', green: '#a6c98a', bld: '#d8d0c0', bldEdge: '#c2b8a4',
  street: '#ffffff', streetCase: '#a39d90', avenue: '#fff1c2', avenueCase: '#a08c58',
  major: '#f5c044', majorCase: '#7f5c10', minor: '#fff0bd', minorCase: '#9c8a55', rural: '#ffffff', ruralCase: '#8a8578', dirt: '#a5835a',
  rail: '#3c3c3c', railTie: '#f4f1ea', bridge: '#242424', runway: '#5a5a5a', apron: '#c4c0b6', veil: null,
};
export const RADAR = {
  ...ATLAS, veil: 'rgba(16,22,28,.46)', urban: '#565b5e', block: '#676c6e', plaza: '#707476', green: '#4c6a46', bld: '#7a7f81', bldEdge: '#7a7f81',
  street: '#d2d6d9', streetCase: '#26292c', avenue: '#eceff1', avenueCase: '#26292c',
  major: '#f4f6f7', majorCase: '#15171a', minor: '#dde1e3', minorCase: '#26292c', rural: '#c3c8cb', ruralCase: '#26292c', dirt: '#a08e70', // highways white by width: colour is kept for the GPS route
  rail: '#17191b', railTie: '#9da3a8', bridge: '#0c0d0e', runway: '#2a2b2d', apron: '#505457',
};

const GREEN = new Set(['park', 'garden', 'grove']);
const RANK = { rural: 0, mountain: 1, regional: 1, coastal: 2, national: 2, link: 2 };

// ---------------------------------------------------------------- the land: one raster from the height field, made once per palette
const rasters = new Map();
export function terrain(isl, pal = ATLAS, step = 4) {
  const key = (pal === RADAR ? 'r' : 'a') + step; if (rasters.has(key)) return rasters.get(key);
  const W = Math.ceil(BW / step), H = Math.ceil(BH / step), h = rasters.get('h' + step) || new Float32Array(W * H);
  if (!rasters.has('h' + step)) { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) h[j * W + i] = isl.hAt(BX0 + (i + 0.5) * step, BZ0 + (j + 0.5) * step); rasters.set('h' + step, h); }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), img = g.createImageData(W, H), D = img.data, top = HM * EMAX;
  // the relief is lit from a softened copy (the baked heights come in steps, which would read as terraces), and the sand is only where the
  // sea is near: the distance to water in pixels, two sweeps of a chamfer transform
  const sm = blur(blur(h, W, H, 2), W, H, 2), dw = new Float32Array(W * H);
  // water the ground texture shows on levelled ground (the Almendares in Havana's plane): read from the colour map, so the map shows what the eye sees
  if (isl.colorImg) {
  const ci = document.createElement('canvas'); ci.width = GW; ci.height = GH; const cg = ci.getContext('2d', { willReadFrequently: true }); cg.drawImage(isl.colorImg, 0, 0);
  const CP = cg.getImageData(0, 0, GW, GH).data;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i; if (h[o] < SEA) continue;
    const p = (Math.min(GH - 1, Math.floor(((j + 0.5) * step) / SCALE)) * GW + Math.min(GW - 1, Math.floor(((i + 0.5) * step) / SCALE))) * 4;
    if (CP[p + 2] > CP[p] + 45 && CP[p + 2] > CP[p + 1] + 5) h[o] = SEA - 1.6;
  }
  }
  for (let o = 0; o < W * H; o++) dw[o] = h[o] < SEA ? 0 : 1e9;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = j * W + i; if (i) dw[o] = Math.min(dw[o], dw[o - 1] + 1); if (j) dw[o] = Math.min(dw[o], dw[o - W] + 1, i ? dw[o - W - 1] + 1.41 : 1e9, i < W - 1 ? dw[o - W + 1] + 1.41 : 1e9); }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const o = j * W + i; if (i < W - 1) dw[o] = Math.min(dw[o], dw[o + 1] + 1); if (j < H - 1) dw[o] = Math.min(dw[o], dw[o + W] + 1, i < W - 1 ? dw[o + W + 1] + 1.41 : 1e9, i ? dw[o + W - 1] + 1.41 : 1e9); }
  const L = [-0.5, 0.7, -0.5], LL = Math.hypot(...L); // light from the north-west, as on a printed relief map
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, y = h[o], x = BX0 + (i + 0.5) * step, z = BZ0 + (j + 0.5) * step;
    let c;
    if (y < SEA) { const d = SEA - y; c = d < 1.2 ? lerp3(pal.reef, pal.shallow, d / 1.2) : lerp3(pal.shallow, pal.deep, clamp01((d - 1.2) / 14) ** 0.7); }
    else if (isl.inLake(x, z)) c = pal.lake;
    else {
      const e = y - SEA;
      const sand = clamp01(1 - (dw[o] * step - 14) / 22); // a beach is a strip along the water, not every low field
      c = e < 1.4 ? lerp3(pal.low, pal.beach, sand * clamp01(1 - (e - 0.6) / 0.8 + 0.4)) : e < 30 ? lerp3(pal.low, pal.mid, (e - 1.4) / 28.6) : e < 110 ? lerp3(pal.mid, pal.high, (e - 30) / 80) : lerp3(pal.high, pal.peak, clamp01((e - 110) / (top - 110)));
      const hx = ((sm[o + (i < W - 1 ? 1 : 0)] - sm[o - (i > 0 ? 1 : 0)]) / (2 * step)) * 2.2, hz = ((sm[o + (j < H - 1 ? W : 0)] - sm[o - (j > 0 ? W : 0)]) / (2 * step)) * 2.2;
      const s = ((-hx * L[0] + L[1] - hz * L[2]) / Math.hypot(hx, 1, hz) / LL) / (L[1] / LL), f = Math.max(0.55, Math.min(1.3, s));
      c = c.map((v) => v * mix(1, f, 0.85));
      const wet = (i > 0 && h[o - 1] < SEA) || (i < W - 1 && h[o + 1] < SEA) || (j > 0 && h[o - W] < SEA) || (j < H - 1 && h[o + W] < SEA);
      if (wet) c = lerp3(c, pal.coast, 0.55); // a crisp shoreline
    }
    D[o * 4] = c[0]; D[o * 4 + 1] = c[1]; D[o * 4 + 2] = c[2]; D[o * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0); rasters.set(key, cv); return cv;
}

/** A box blur of radius r over a W x H field (rows, then columns). */
function blur(a, W, H, r) {
  const t = new Float32Array(W * H), o = new Float32Array(W * H), n = 2 * r + 1;
  for (let j = 0; j < H; j++) { let s = 0; for (let i = -r; i <= r; i++) s += a[j * W + Math.min(W - 1, Math.max(0, i))]; for (let i = 0; i < W; i++) { t[j * W + i] = s / n; s += a[j * W + Math.min(W - 1, i + r + 1)] - a[j * W + Math.max(0, i - r)]; } }
  for (let i = 0; i < W; i++) { let s = 0; for (let j = -r; j <= r; j++) s += t[Math.min(H - 1, Math.max(0, j)) * W + i]; for (let j = 0; j < H; j++) { o[j * W + i] = s / n; s += t[Math.min(H - 1, j + r + 1) * W + i] - t[Math.max(0, j - r) * W + i]; } }
  return o;
}

// ---------------------------------------------------------------- the geometry, in world units (call with the context already transformed)
/** `k`: screen pixels per metre (for line weights), `r`: the world box in view {x0, z0, x1, z1}. */
export function drawWorld(g, G, k, r, pal = ATLAS, opt = {}) {
  const isl = G.island, city = G.city, px = (p) => p / k;
  const vis = (x0, z0, x1, z1) => x1 > r.x0 && x0 < r.x1 && z1 > r.z0 && z0 < r.z1;
  const path = (P, close) => { g.beginPath(); P.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); if (close) g.closePath(); };
  g.imageSmoothingEnabled = true; g.drawImage(terrain(isl, pal), BX0, BZ0, BW, BH);
  if (pal.veil) { g.fillStyle = pal.veil; g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); }
  g.lineJoin = g.lineCap = 'round';
  // towns: the built-up area (each block grown by half a street, so the streets run through one surface), then blocks, then houses
  const blocks = city.blocks.filter((b) => vis(b.x0 - 20, b.z0 - 20, b.x1 + 20, b.z1 + 20));
  g.fillStyle = g.strokeStyle = pal.urban; g.lineWidth = 16;
  for (const b of blocks) if (!GREEN.has(b.kind) || !b.fill) { path(b.poly, true); g.fill(); g.stroke(); }
  for (const b of blocks) { g.fillStyle = GREEN.has(b.kind) ? pal.green : b.kind === 'plaza' ? pal.plaza : pal.block; path(b.poly, true); g.fill(); }
  if (k > 0.5 && opt.buildings !== false) {
    g.fillStyle = pal.bld; g.strokeStyle = pal.bldEdge; g.lineWidth = px(0.8);
    for (const b of city.buildings) { if (!vis(b.x0, b.z0, b.x1, b.z1)) continue; path(b.poly || [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]], true); g.fill(); if (k > 1) g.stroke(); }
  }
  for (const b of G.grid.items) { // landmark footprints (forts, stations, mills...) as they stand
    if (b.lm === undefined || !vis(b.x0, b.z0, b.x1, b.z1) || !b.hx) continue;
    g.save(); g.translate(b.cx, b.cz); g.rotate(-(b.a || 0)); g.fillStyle = pal.bld; g.fillRect(-b.hx, -b.hz, b.hx * 2, b.hz * 2); g.restore();
  }
  // airfields
  for (const a of AIRPORTS) {
    const [cx, cz] = K(...a.c), L = a.len * 1000; if (!vis(cx - L, cz - L, cx + L, cz + L)) continue;
    g.save(); g.translate(cx, cz); g.rotate(a.a);
    g.fillStyle = a.kind === 'strip' ? pal.dirt : pal.runway; g.fillRect(-L / 2, -a.w / 2, L, a.w);
    if (a.kind !== 'strip') { g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, px(0.8)); g.setLineDash([px(6), px(5)]); g.beginPath(); g.moveTo(-L / 2 + 40, 0); g.lineTo(L / 2 - 40, 0); g.stroke(); g.setLineDash([]); }
    g.restore();
  }
  // streets: casings first, then the surfaces, so crossings read as one network
  const streets = city.roads.filter((s) => vis(Math.min(s.ax, s.bx) - 30, Math.min(s.az, s.bz) - 30, Math.max(s.ax, s.bx) + 30, Math.max(s.az, s.bz) + 30));
  const big = (s) => s.style === 'avenue' || s.w >= 18, sw = (s) => Math.max(s.w * (opt.streetK || 1), px(big(s) ? opt.minAvenue ?? 1.8 : opt.minStreet ?? 1.1));
  for (const pass of [0, 1]) for (const s of streets) {
    g.strokeStyle = pass ? (big(s) ? pal.avenue : pal.street) : big(s) ? pal.avenueCase : pal.streetCase;
    g.lineWidth = sw(s) + (pass ? 0 : px(1.3)); g.beginPath(); g.moveTo(s.ax, s.az); g.lineTo(s.bx, s.bz); g.stroke();
  }
  // highways, the least first: casings, then surfaces; dirt tracks dashed
  const roads = isl.roads.filter((rd) => rd.pts.length > 1).sort((a, b) => (RANK[a.cls] ?? 1) - (RANK[b.cls] ?? 1));
  const look = (rd) => rd.surface === 'dirt' ? [pal.dirt, null, 1.4] : RANK[rd.cls] === 2 ? [pal.major, pal.majorCase, 3.4] : RANK[rd.cls] === 1 ? [pal.minor, pal.minorCase, 2.4] : [pal.rural, pal.ruralCase, 1.7];
  for (const pass of [0, 1]) for (const rd of roads) {
    const [fill, edge, min] = look(rd), w = Math.max(rd.w, px(min));
    if (!pass && !edge) continue;
    if (rd.surface === 'dirt') g.setLineDash([px(5), px(3)]);
    g.strokeStyle = pass ? fill : edge; g.lineWidth = pass ? w : w + px(1.8); path(rd.pts); g.stroke(); g.setLineDash([]);
  }
  // railways: a dark line with light ties
  for (const rl of isl.rails) {
    const w = px(rl.gauge === 'narrow' ? 1.5 : 2.3); g.strokeStyle = pal.rail; g.lineWidth = w; path(rl.pts); g.stroke();
    g.setLineDash([px(4), px(4)]); g.strokeStyle = pal.railTie; g.lineWidth = w * 0.45; g.stroke(); g.setLineDash([]);
  }
  // bridges: a rail bridge keeps its dark casing; a road bridge is drawn exactly like the avenues it joins (the same width, casing and colour, so it runs on
  // into them at each end), with a thin dark parapet line either side along the stretch where it stands on its own, over whatever it crosses
  for (const d of isl.decks) {
    g.lineCap = 'butt';
    if (d.rail) {
      const w = Math.max(d.hw * 2, px(2.3));
      g.strokeStyle = pal.bridge; g.lineWidth = w + px(3.2); path(d.pts); g.stroke();
      g.strokeStyle = pal.rail; g.lineWidth = w; g.stroke();
      g.setLineDash([px(4), px(4)]); g.strokeStyle = pal.railTie; g.lineWidth = w * 0.45; g.stroke(); g.setLineDash([]);
      continue;
    }
    const road = (d.hw - 1) * 2, w = Math.max(road * (opt.streetK || 1), px(opt.minAvenue ?? 1.8));
    g.lineCap = 'round';
    g.strokeStyle = pal.avenueCase; g.lineWidth = w + px(1.3); path(d.pts); g.stroke();
    g.strokeStyle = pal.avenue; g.lineWidth = w; g.stroke();
    const S = d.span || d.pts, ex = S[S.length - 1][0] - S[0][0], ez = S[S.length - 1][1] - S[0][1], L = Math.hypot(ex, ez) || 1, nx = -ez / L, nz = ex / L;
    g.lineCap = 'butt'; g.strokeStyle = pal.bridge; g.lineWidth = px(1.2);
    for (const e of [-1, 1]) { g.beginPath(); g.moveTo(S[0][0] + nx * e * w / 2, S[0][1] + nz * e * w / 2); g.lineTo(S[S.length - 1][0] + nx * e * w / 2, S[S.length - 1][1] + nz * e * w / 2); g.stroke(); }
  }
  g.lineCap = 'round';
}

// ---------------------------------------------------------------- symbols and labels (screen space)
const GLYPH = {
  plane: '✈', anchor: '⚓', train: '▤', fort: '♜', church: '✝', basilica: '✝', cemetery: '✝', lighthouse: '☼', factory: '⚙', mill: '⚙', power: 'ϟ',
  nickel: '⚙', mine: '⛏', waterfall: '≋', cave: '∩', peak: '▲', mesa: '▲', boulder: '▲', palm: '♣', leaf: '♣', umbrella: '☂', star: '★', swim: '≋',
  bridge: '⌒', baseball: '◆', dome: '⌂', tower: '♖', towers: '♖', obelisk: '▲', wave: '~', plaza: '◆', radio: 'ϟ', radar: '◎', barracks: '⚑',
  prison: '▦', ruin: '⌂', rum: '◍', coffee: '◍', estate: '⌂', barn: '⌂', hat: '◍', croc: '◆', flamingo: '◆', dam: '≋', road: '∿', silo: '▮', water: '≋',
  cross: '✚', gun: '⌖', home: '⌂',
};
export const BLIP = { red: '#d6283c', gold: '#d99a14', teal: '#129aa0', blue: '#2f74d0', grey: '#77797b', olive: '#6d7a32', purple: '#9b4fd6', white: '#f2f2f2' };

export function blip(g, x, y, icon, cat, r = 9) {
  g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 3;
  g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r + 1.6, 0, 7); g.fill(); g.shadowBlur = 0;
  g.fillStyle = BLIP[cat] || cat; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = `700 ${Math.round(r * 1.25)}px "Segoe UI Symbol", "Segoe UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(GLYPH[icon] || '●', x, y + r * 0.06); g.restore();
}

function label(g, placed, text, x, y, { size = 12, weight = 600, color = '#1d1d1d', halo = 'rgba(255,255,255,.9)', track = 0, italic = false, font = 'Oswald, "Arial Narrow", sans-serif' } = {}) {
  g.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`;
  const s = track ? text.split('').join(' '.repeat(track)) : text, w = g.measureText(s).width, h = size;
  const box = [x - w / 2 - 3, y - h / 2 - 2, x + w / 2 + 3, y + h / 2 + 2];
  if (box[0] < 2 || box[1] < 2 || box[2] > g.canvas.width - 2 || box[3] > g.canvas.height - 2) return false; // cut by the edge: leave it out
  if (placed.some((b) => b[0] < box[2] && box[0] < b[2] && b[1] < box[3] && box[1] < b[3])) return false;
  placed.push(box);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (halo) { g.strokeStyle = halo; g.lineWidth = Math.max(2.5, size / 4); g.strokeText(s, x, y); }
  g.fillStyle = color; g.fillText(s, x, y); return true;
}

/** Towns by name (the districts that share a name are one town), each at the middle of its blocks. */
function towns(G) {
  const m = new Map();
  for (const d of G.city.districts || []) {
    if (!d.name || !d.poly) continue; let a = 0, cx = 0, cz = 0; const P = d.poly;
    for (let i = 0; i < P.length; i++) { const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % P.length], c = x0 * z1 - x1 * z0; a += c; cx += (x0 + x1) * c; cz += (z0 + z1) * c; }
    if (Math.abs(a) < 1) continue; cx /= 3 * a; cz /= 3 * a; a = Math.abs(a / 2);
    const t = m.get(d.name) || { name: d.name, a: 0, x: 0, z: 0 }; t.x = (t.x * t.a + cx * a) / (t.a + a); t.z = (t.z * t.a + cz * a) / (t.a + a); t.a += a; m.set(d.name, t);
  }
  return [...m.values()];
}

// ---------------------------------------------------------------- the full map
/** The island map (north up) as a canvas: `k` px per metre over the box {x0, z0, x1, z1} (default: the whole island). */
export function drawAtlas(G, { k = 0.25, box = null, legend = true, detail = null } = {}) {
  const r = box || { x0: BX0 + 200, z0: BZ0 + 150, x1: BX0 + BW - 200, z1: BZ0 + BH - 150 };
  const W = Math.round((r.x1 - r.x0) * k), H = Math.round((r.z1 - r.z0) * k);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  g.fillStyle = `rgb(${ATLAS.deep})`; g.fillRect(0, 0, W, H);
  g.save(); g.scale(k, k); g.translate(-r.x0, -r.z0); drawWorld(g, G, k, r, ATLAS, { minStreet: 0.9, minAvenue: 1.5 }); g.restore();
  drawAtlasLabels(g, G, (x, z) => [(x - r.x0) * k, (z - r.z0) * k], k, W, H, detail ?? k >= 0.5);
  if (legend) drawKey(g, W, H, k);
  return cv;
}

/** The map's words and symbols over a drawn view: `S` turns world metres into canvas pixels, the canvas is W x H. */
export function drawAtlasLabels(g, G, S, k, W, H, zoom = k >= 0.5) {
  const placed = [];
  // labels, the most important first (a label that would cover one already placed is left out)
  for (const [t, kp, s] of CITIES) { const [x, y] = S(...K(...kp)); label(g, placed, t, x, y, { size: Math.round(26 * s * Math.max(1, k / 0.25) ** 0.3), weight: 700, track: 1, color: '#151515' }); }
  for (const [t, kp, s] of WATERS) { const [x, y] = S(...K(...kp)); label(g, placed, t, x, y, { size: Math.round(16 * s + 3), weight: 500, italic: true, color: '#e9f3f7', halo: 'rgba(20,50,80,.55)', track: 2 }); }
  // the marks: a round symbol each, its name beside it when the map is close enough
  const marks = MARKS.map(([name, kp, icon, cat]) => { const [x, y] = S(...K(...kp)); return { name, x, y, icon, cat }; }).filter((m) => m.x > 0 && m.y > 0 && m.x < W && m.y < H);
  for (const mk of marks) placed.push([mk.x - 11, mk.y - 11, mk.x + 11, mk.y + 11]);
  // the quarters of the city by name, at every zoom (a little bigger as the map comes closer)
  for (const d of DISTRICTS) { const [x, y] = S(d.p[0], d.p[1]); if (x > 0 && y > 0 && x < W && y < H) label(g, placed, d.name, x, y, { size: Math.round(11 + 6 * Math.min(1, k / 0.9)), weight: 700, track: 1, color: '#8a1a24', halo: 'rgba(255,252,240,.92)' }); }
  if (zoom) for (const t of towns(G)) { const [x, y] = S(t.x, t.z); if (x > 0 && y > 0 && x < W && y < H) label(g, placed, t.name, x, y, { size: 13, weight: 600, track: 1, color: '#2a2a2a' }); }
  if (zoom) for (const l of G.city.labels || []) { // street names, laid along their street and kept upright
    if (l.kind !== 'street') continue;
    let best = null, bd = 900;
    for (const s of G.city.roads) { const ex = s.bx - s.ax, ez = s.bz - s.az, t = clamp01(((l.x - s.ax) * ex + (l.z - s.az) * ez) / (ex * ex + ez * ez || 1)), d = (s.ax + ex * t - l.x) ** 2 + (s.az + ez * t - l.z) ** 2; if (d < bd) { bd = d; best = s; } }
    let a = best ? Math.atan2(best.bz - best.az, best.bx - best.ax) : 0; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
    const [x, y] = S(l.x, l.z); g.font = '600 10.5px Oswald, "Arial Narrow", sans-serif';
    const w = g.measureText(l.text).width + 6, h = 13, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), hx = (w * c + h * s) / 2, hy = (w * s + h * c) / 2;
    const box = [x - hx, y - hy, x + hx, y + hy];
    if (box[0] < 2 || box[1] < 2 || box[2] > W - 2 || box[3] > H - 2 || placed.some((b) => b[0] < box[2] && box[0] < b[2] && b[1] < box[3] && box[1] < b[3])) continue;
    placed.push(box); g.save(); g.translate(x, y); g.rotate(a); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; g.strokeText(l.text, 0, 0); g.fillStyle = '#4a4740'; g.fillText(l.text, 0, 0); g.restore();
  }
  for (const [t, kp] of REGIONS) { const [x, y] = S(...K(...kp)); label(g, placed, t, x, y, { size: 11, weight: 500, track: 3, color: '#4b4a3c', halo: 'rgba(240,236,220,.75)' }); }
  for (const mk of marks) blip(g, mk.x, mk.y, mk.icon, mk.cat, zoom ? 9 : 7.5);
  if (zoom) for (const mk of marks) label(g, placed, mk.name, mk.x, mk.y + 21, { size: 10.5, weight: 500, color: '#222' });
}

/** North arrow, scale bar and the key. */
function drawKey(g, W, H, k) {
  // north
  g.save(); g.translate(W - 46, 52); g.fillStyle = 'rgba(255,255,255,.88)'; g.beginPath(); g.arc(0, 0, 26, 0, 7); g.fill();
  g.fillStyle = '#c8102e'; g.beginPath(); g.moveTo(0, -20); g.lineTo(8, 4); g.lineTo(0, -1); g.lineTo(-8, 4); g.closePath(); g.fill();
  g.fillStyle = '#222'; g.font = '700 13px Oswald, sans-serif'; g.textAlign = 'center'; g.fillText('N', 0, 18); g.restore();
  // scale
  const m = [100, 250, 500, 1000, 2000].find((v) => v * k >= 90) || 2000, L = m * k, x = 24, y = H - 26;
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x - 8, y - 22, L + 70, 34);
  g.fillStyle = '#222'; g.fillRect(x, y, L, 4); g.fillStyle = '#fff'; g.fillRect(x + L / 2, y + 1, L / 2 - 1, 2);
  g.font = '600 11px Oswald, sans-serif'; g.textAlign = 'left'; g.fillStyle = '#222'; g.fillText(m >= 1000 ? `${m / 1000} km` : `${m} m`, x + L + 8, y + 5); g.fillText('0', x - 2, y - 7);
  // key
  const rows = [['major', 'Highway'], ['minor', 'Regional road'], ['rural', 'Local road'], ['dirt', 'Track'], ['avenue', 'City avenue'], ['street', 'Street'], ['rail', 'Railway'], ['bridge', 'Bridge']];
  const bx = 18, by = 18, bw = 150, bh = 22 + rows.length * 18;
  g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(bx, by, bw, bh); g.font = '700 12px Oswald, sans-serif'; g.fillStyle = '#222'; g.fillText('KEY', bx + 10, by + 15);
  rows.forEach(([key, text], i) => {
    const y0 = by + 30 + i * 18; g.lineCap = 'round';
    if (key === 'rail') { g.strokeStyle = ATLAS.rail; g.lineWidth = 3; line(g, bx + 10, y0, bx + 46, y0); g.setLineDash([4, 4]); g.strokeStyle = ATLAS.railTie; g.lineWidth = 1.3; line(g, bx + 10, y0, bx + 46, y0); g.setLineDash([]); }
    else if (key === 'bridge') { g.lineCap = 'butt'; g.strokeStyle = ATLAS.bridge; g.lineWidth = 8; line(g, bx + 10, y0, bx + 46, y0); g.strokeStyle = ATLAS.major; g.lineWidth = 4; line(g, bx + 10, y0, bx + 46, y0); }
    else if (key === 'dirt') { g.setLineDash([5, 3]); g.strokeStyle = ATLAS.dirt; g.lineWidth = 2.5; line(g, bx + 10, y0, bx + 46, y0); g.setLineDash([]); }
    else { const w = { major: 5, minor: 4, rural: 3, avenue: 3.5, street: 2.5 }[key]; g.strokeStyle = ATLAS[key + 'Case'] || ATLAS.streetCase; g.lineWidth = w + 2; line(g, bx + 10, y0, bx + 46, y0); g.strokeStyle = ATLAS[key]; g.lineWidth = w; line(g, bx + 10, y0, bx + 46, y0); }
    g.fillStyle = '#222'; g.font = '500 11px Oswald, sans-serif'; g.fillText(text, bx + 56, y0 + 4);
  });
}
const line = (g, x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };

// ---------------------------------------------------------------- the radar
/**
 * The minimap: a rounded panel turned with the camera (or north up), drawn round the player.
 * o: { w, h, P: {x, z}, dir: [dx, dz] the way the camera looks, face: [dx, dz] the way the player faces (default dir), speed (m/s), north,
 *      route: [[x, z]...] the GPS line, routeColor, target: [x, z] mission objective, marks: [{x, z}], name: the place under the player }
 */
export function drawRadar(ctx, G, o) {
  const { w, h, P } = o, dir = o.dir, face = o.face || dir;
  // zoom out with speed (about 330 m across on foot, about 870 m at 35 m/s), and look further ahead
  const sp = clamp01((o.speed || 0) / 35), m = mix(1.0, 0.38, sp) * (o.zoom || 1), ahead = mix(0.06, 0.2, sp);
  const phi = o.north ? 0 : -Math.PI / 2 - Math.atan2(dir[1], dir[0]);
  const cx = w / 2, cy = h / 2 + h * ahead, cos = Math.cos(phi), sin = Math.sin(phi);
  const to = (x, z) => { const dx = (x - P.x) * m, dz = (z - P.z) * m; return [cx + dx * cos - dz * sin, cy + dx * sin + dz * cos]; };
  const rr = 14;
  ctx.save();
  round(ctx, 0, 0, w, h, rr); ctx.clip();
  ctx.fillStyle = `rgb(${RADAR.deep})`; ctx.fillRect(0, 0, w, h);
  const R = Math.hypot(w, h) / m; // world box that covers the panel at any turn
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(phi); ctx.scale(m, m); ctx.translate(-P.x, -P.z);
  drawWorld(ctx, G, m, { x0: P.x - R, z0: P.z - R, x1: P.x + R, z1: P.z + R }, RADAR, { minStreet: 2.2, minAvenue: 3.2, streetK: 0.5, buildings: false });
  ctx.restore();
  // GPS: the route along the streets, with chevrons pointing the way
  if (o.route && o.route.length > 1) {
    const pts = o.route.map(([x, z]) => to(x, z)), col = o.routeColor || BLIP.purple;
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const [lw, c] of [[9, 'rgba(10,10,14,.85)'], [5.5, col]]) { ctx.lineWidth = lw; ctx.strokeStyle = c; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.stroke(); }
  }
  // blips: the marks and the game's own places, pinned to the edge when they are off the panel
  const pin = (x, y, pad) => {
    const dx = x - cx, dy = y - cy; let t = 1;
    if (dx > 0) t = Math.min(t, (w - pad - cx) / dx); else if (dx < 0) t = Math.min(t, (pad - cx) / dx);
    if (dy > 0) t = Math.min(t, (h - pad - cy) / dy); else if (dy < 0) t = Math.min(t, (pad - cy) / dy);
    return [cx + dx * t, cy + dy * t, t < 1];
  };
  for (const [, kp, icon, cat, show = true] of MARKS) {
    if (!show) continue; const [x, y] = to(...K(...kp));
    if (x < 10 || y < 10 || x > w - 10 || y > h - 10) continue; blip(ctx, x, y, icon, cat, 7.5);
  }
  for (const p of G.hud?.pois || []) { const [x, y] = to(p.x, p.z); if (x > 10 && y > 10 && x < w - 10 && y < h - 10) blip(ctx, x, y, p.icon, p.icon === 'gun' ? 'grey' : 'red', 7); }
  if (o.target) { const [x, y, edge] = pin(...to(...o.target), 12); ctx.save(); star(ctx, x, y, edge ? 7 : 9); ctx.fillStyle = BLIP.gold; ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke(); ctx.restore(); }
  for (const mk of o.marks || []) { const [x, y] = pin(...to(mk.x, mk.z), 12); blip(ctx, x, y, 'home', 'purple', 7); }
  // north: an N riding the edge on the side where north is
  { const [nx, ny] = pin(...to(P.x, P.z - 1e5), 11); ctx.fillStyle = 'rgba(12,14,16,.85)'; ctx.beginPath(); ctx.arc(nx, ny, 9, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '700 12px Oswald, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny + 0.5); }
  // the player: a white arrow the way they face, with a soft cone of view
  const fa = Math.atan2(face[1], face[0]) + phi + Math.PI / 2;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(fa);
  const cone = ctx.createRadialGradient(0, 0, 6, 0, 0, 56); cone.addColorStop(0, 'rgba(255,255,255,.35)'); cone.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 56, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  // frame
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,8,10,.9)'; round(ctx, 1.5, 1.5, w - 3, h - 3, rr); ctx.stroke();
  if (o.name) { ctx.font = '600 13px Oswald, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = 'rgba(8,8,10,.6)'; const tw = ctx.measureText(o.name).width; ctx.fillRect(8, h - 26, tw + 14, 19); ctx.fillStyle = '#fff'; ctx.fillText(o.name, 15, h - 12); }
}
function round(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function star(g, x, y, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); }
