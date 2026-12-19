// The quarters of Havana as the building reorganization sees them (docs/havana-buildings.md): where each one lies, what it is built of and
// how it is painted. Pure data and small functions (no three.js), so the same rules can be read by nmworld.js, reorganize.js and the tools.
//
// Nothing here resizes a building: the models keep the size they have in the game (herobuildings.js MODELS). A quarter is changed by
// repainting its buildings, by leaving some lots open (gardens, planted by nmworld.js) and by putting the new buildings the quarter needs
// (villas, mansions, hotels...) on the open ground beside its streets, drawn at the size of the buildings already there.
//
// El Capitolio and the Zona Industrial are PRESERVED: no building in them is moved, repainted, swapped or removed.
import { PX, SCALE, GW, GH, OX, OZ } from './nmdata.js';

/** The quarters' outlines in pixels of the drawing (newmap/source/reference.webp, 1672 x 941), checked against the roads and the coast.
 *  The first one that holds a point names it; what none holds goes to the nearest quarter's centre (nmdata.js DISTRICTS). */
const RECT = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const QUARTERS = [
  { id: 'capitolio', name: 'EL CAPITOLIO', preserved: true, poly: RECT(830, 350, 990, 570) },   // the block of the Capitolio, the Parque Central, the Gran Teatro and the Fuente de la India
  { id: 'industrial', name: 'ZONA INDUSTRIAL', preserved: true, poly: RECT(1330, 200, 1672, 600) },
  { id: 'aeropuerto', name: 'AEROPUERTO', preserved: true, poly: RECT(1010, 20, 1672, 200) },
  { id: 'morro', name: 'EL MORRO', preserved: true, poly: [[1020, 360], [1110, 340], [1200, 380], [1260, 480], [1240, 560], [1180, 530], [1020, 560], [1000, 480]] },
  { id: 'centro', name: 'CENTRO', poly: [[600, 292], [700, 292], [840, 240], [1000, 230], [1050, 330], [1000, 350], [990, 570], [830, 570], [600, 570]] },
  { id: 'monteverde', name: 'MONTE VERDE', poly: [[300, 120], [560, 30], [1010, 60], [1010, 200], [840, 240], [700, 292], [600, 292], [495, 268], [330, 272], [300, 200]] },
  { id: 'vedado', name: 'VEDADO', poly: [[205, 326], [330, 272], [495, 268], [600, 292], [612, 345], [600, 545], [432, 545], [440, 430], [355, 388], [215, 358]] },
  { id: 'miramar', name: 'MIRAMAR', poly: [[100, 400], [205, 326], [215, 358], [355, 388], [440, 430], [432, 545], [386, 548], [235, 548], [150, 525], [110, 470]] },
  { id: 'playa', name: 'PLAYA DEL ESTE', poly: [[60, 520], [150, 525], [235, 548], [386, 548], [460, 585], [470, 700], [250, 700], [100, 600]] },
  { id: 'vibora', name: 'LA VÍBORA', poly: [[386, 548], [600, 570], [830, 570], [990, 570], [1020, 600], [1010, 700], [940, 840], [600, 830], [470, 700], [460, 585]] },
  { id: 'cerro', name: 'CERRO', poly: [[1020, 560], [1180, 530], [1300, 580], [1390, 700], [1300, 800], [1010, 800], [1010, 700], [1020, 600]] },
];
const CENTRES = { centro: [803, 385], vedado: [418, 347], miramar: [299, 478], playa: [352, 617], vibora: [790, 672], cerro: [1141, 664], morro: [1116, 457],
  industrial: [1478, 320], aeropuerto: [1246, 115], monteverde: [615, 152] };
const BY_ID = Object.fromEntries(QUARTERS.map((q) => [q.id, q]));
export const quarter = (id) => BY_ID[id];

const inPoly = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };

/** The quarter's id at a pixel of the drawing. */
export function quarterAtPx(px, py) {
  for (const q of QUARTERS) if (inPoly(q.poly, px, py)) return q.id;
  let best = 'centro', bd = Infinity;
  for (const [id, [cx, cy]] of Object.entries(CENTRES)) { const d = (cx - px) ** 2 + (cy - py) ** 2; if (d < bd) { bd = d; best = id; } }
  return best;
}
/** The quarter's id at game metres (x, z). */
export const quarterAt = (x, z) => quarterAtPx((x - OX) / SCALE, (z - OZ) / SCALE);
/** The name the HUD and the road signs use for a quarter (the Capitolio's block is part of CENTRO there). */
export const hudName = (id) => (id === 'capitolio' ? 'CENTRO' : (BY_ID[id] || BY_ID.centro).name);
export const isPreserved = (id) => !!BY_ID[id]?.preserved;

// ---------------------------------------------------------------- paint
// A paint is a multiplier on a model's cream stone (wall), its paler trim and its dark joinery (wood), as herobuildings.js LOOKS: { wall, trim, wood }.
const P = (wall, wood = [1, 1, 1], trim = [1.04, 1.03, 1.0]) => ({ wall, trim, wood });
export const PAINT = {
  // the pale quarters: white, ivory, cream, beige, sand, very light grey, a little pale blue by the sea
  blanco:  P([1.12, 1.12, 1.10], [0.9, 0.95, 1.0], [1.08, 1.08, 1.06]),
  marfil:  P([1.08, 1.05, 0.94], [1, 1, 1]),
  crema:   P([1.04, 0.98, 0.84], [1, 1, 1]),
  cream:   P([1.0, 1.0, 1.0]),
  beige:   P([0.97, 0.89, 0.75], [1, 0.95, 0.9]),
  arena:   P([0.98, 0.87, 0.68], [1, 0.95, 0.85]),
  gris:    P([0.90, 0.92, 0.95], [0.9, 0.95, 1.0], [1.02, 1.03, 1.05]),
  azulpal: P([0.86, 0.95, 1.06], [0.6, 1.0, 1.5], [1.04, 1.06, 1.08]),
  // the colourful quarters
  rosa:    P([1.02, 0.80, 0.86], [0.35, 1.7, 2.1]),
  naranja: P([1.10, 0.64, 0.32], [0.3, 1.4, 1.6]),
  amarillo:P([1.10, 1.04, 0.52], [0.25, 1.8, 1.9]),
  verde:   P([0.70, 1.03, 0.80], [0.9, 1.0, 1.0]),
  turquesa:P([0.52, 1.04, 1.0], [0.3, 1.5, 1.5]),
  azul:    P([0.50, 0.72, 1.30], [0.3, 1.4, 3.0]),
  celeste: P([0.60, 0.88, 1.40], [0.3, 1.6, 5.0]),
  lavanda: P([0.96, 0.78, 1.16], [0.6, 0.8, 1.6]),
  terracota:P([0.98, 0.56, 0.42], [0.35, 1.3, 1.4]),
  salmon:  P([1.08, 0.70, 0.56], [0.35, 1.5, 1.6]),
};
const PALE = { blanco: 5, marfil: 4, crema: 4, cream: 1, beige: 3, gris: 2 };
export const PALETTE = {
  centro: { ...PALE, arena: 1 },
  vedado: { ...PALE },
  miramar: { blanco: 5, marfil: 4, crema: 3, beige: 3, gris: 2, cream: 1 },
  monteverde: { blanco: 5, marfil: 5, crema: 4, beige: 3, arena: 1, gris: 2 },
  playa: { blanco: 5, crema: 4, beige: 3, arena: 4, azulpal: 3, marfil: 2 },
  vibora: { rosa: 3, turquesa: 4, naranja: 3, amarillo: 3, azul: 3, verde: 3, lavanda: 2, terracota: 2, celeste: 2, salmon: 2, blanco: 2 },
  cerro: { amarillo: 4, verde: 3, lavanda: 3, terracota: 4, rosa: 2, azul: 3, turquesa: 2, naranja: 3, celeste: 3, salmon: 2, blanco: 2 },
};
export const COLOURFUL = new Set(['vibora', 'cerro']);
/** Weathering of a colourful quarter's paint: how far it is faded toward the plain stone (0 bright .. 1 chalky) and how much the dirt darkens it. */
const WEAR = { vibora: [[0.35, 0.2, 1.0], [0.4, 0.5, 0.98], [0.25, 0.72, 0.9]], cerro: [[0.25, 0.2, 1.0], [0.4, 0.55, 0.96], [0.35, 0.78, 0.86]] };
const SOFT = 0.68;   // how much of a colourful paint's strength is kept (1 = the full colour): the colours are pastel, not saturated

/** Seeded hash in [0,1) of a point (and a salt): the layout is the same in every game. */
export const hash2 = (x, z, salt = 0) => { const h = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453; return h - Math.floor(h); };
const pickW = (table, r) => { const e = Object.entries(table), tot = e.reduce((a, [, w]) => a + w, 0); let t = r * tot; for (const [k, w] of e) if ((t -= w) <= 0) return k; return e[e.length - 1][0]; };

/** The paint name for a building at (x, z) in quarter q, avoiding `not` (a neighbour's), and the wear of a colourful one: { name, look }. */
export function paintFor(q, x, z, not = null, saltBase = 0) {
  const table = PALETTE[q]; if (!table) return null;
  let name = pickW(table, hash2(x, z, saltBase + 1));
  for (let t = 2; t < 6 && name === not; t++) name = pickW(table, hash2(x, z, saltBase + t));
  const base = PAINT[name];
  if (!COLOURFUL.has(q)) return { name, look: base, fade: 0 };
  let r = hash2(x, z, saltBase + 9), fade = 0, dark = 1;
  for (const [w, f, d] of WEAR[q]) { if ((r -= w) <= 0) { fade = f; dark = d; break; } fade = f; dark = d; }
  const mix = (a) => a.map((v) => (1 + (v - 1) * SOFT * (1 - fade * 0.7)) * dark);
  return { name, look: { wall: mix(base.wall), trim: base.trim, wood: base.wood }, fade };
}

// ---------------------------------------------------------------- density and character
/** What share of the buildings the street fronts put up stands in each quarter (the rest of the lots stay open, as gardens), and what the
 *  freed ground is for. `main`: the share kept beside a main road (apartment blocks and shops line the avenues). */
export const RULES = {
  centro: { keep: 1.0, main: 1.0, density: 'high' },
  vedado: { keep: 0.82, main: 1.0, density: 'medium-high', infill: { villa: 0.5, mansion: 0.0 } },
  miramar: { keep: 0.5, main: 0.85, density: 'low-medium', infill: { villa: 0.55, mansion: 0.4 } },
  monteverde: { keep: 0.03, main: 0.08, density: 'low', infill: { villa: 0.45, mansion: 1.0 } },
  playa: { keep: 0.3, main: 0.5, density: 'low-medium', infill: { hotel: 1, resort: 1, villa: 0.5 } },
  vibora: { keep: 0.94, main: 1.0, density: 'medium-high' },
  cerro: { keep: 0.94, main: 1.0, density: 'medium-high' },
  morro: { keep: 0.0, main: 0.0, density: 'military' },
};

// ---------------------------------------------------------------- what each hero model is (the inventory: docs/havana-buildings.md)
/** The architectural reading of every modelled building, from the models themselves (tools/buildings, herobuildings.js MODELS): style,
 *  use, size, paint and which quarters suit it. `repaint`: whether a copy takes the quarter's paint. */
export const INVENTORY = {
  building01: { name: 'La Esquina', category: 'Commercial / mixed-use', style: 'Neoclassical-eclectic corner block, chamfered corner, balconies', use: 'shops below, flats above', size: '17.0 x 13.4 m, 24.5 m high', colour: 'cream stone (repainted by quarter)', suits: 'Centro, Vedado, Miramar, La Víbora, Cerro', repaint: true },
  building02: { name: 'La Fila', category: 'Residential / mixed-use', style: 'Neoclassical row of three town houses, one behind an arcade', use: 'apartments over a portal, shops', size: '29.4 x 14.0 m, 21.5 m high', colour: 'cream stucco (repainted)', suits: 'all urban quarters', repaint: true },
  building03: { name: 'El Balcón', category: 'Residential (traditional apartment)', style: 'Spanish-colonial corner tenement with a wrapping balcony, weathered', use: 'apartments, shops below', size: '13 x 13 m corner, 3 storeys', colour: 'cream plaster, weathered', suits: 'Centro, La Víbora, Cerro, Vedado', repaint: false },
  building04: { name: 'El Malecón', category: 'Residential / traditional apartment', style: 'Seafront portico houses (Havana eclectic)', use: 'flats, cafés under the portals', size: '32.4 x 14.0 m, 19.0 m high', colour: 'cream, pale grey, warm white (repainted)', suits: 'Centro, Vedado, Miramar, La Víbora, Cerro', repaint: true },
  building05: { name: 'La Celeste', category: 'Commercial / office-apartment palace', style: 'Neoclassical palace, five-arch portal, balustraded crest', use: 'offices, flats, shops under the arcade', size: '22.0 x 16.0 m, 26.0 m high', colour: 'cream and celeste (repainted)', suits: 'Centro, Vedado, Miramar', repaint: true },
  building06: { name: 'Los Arcos', category: 'Commercial (shop house)', style: 'Two-storey colonial arcaded shop house in golden sandstone', use: 'bodega, watchmaker, houses above', size: '16.8 x 12.0 m, 11.5 m high', colour: 'bare golden sandstone (not repainted)', suits: 'Centro, La Víbora, Cerro', repaint: false },
  building07: { name: 'Calle de Colores', category: 'Residential (traditional Cuban houses)', style: 'Five narrow pastel Cuban town houses with iron balconies', use: 'family houses', size: '29.4 x 12.0 m, 15.0 m high', colour: 'five pastel paints (kept in La Víbora and Cerro; paled elsewhere)', suits: 'La Víbora, Cerro', repaint: false },
  building10: { name: 'Las Columnas', category: 'Residential (ruined town house)', style: 'Crumbling arcaded Havana house, two arches on a Tuscan column', use: 'abandoned house', size: '7.6 x 14.0 m, 15.8 m high', colour: 'fallen render over brick, faded paint', suits: 'Zona Industrial (preserved)', repaint: false },
  building11: { name: 'La Baranda', category: 'Residential (ruined town house)', style: 'Crumbling house, two big arches on rusticated piers, stone balcony', use: 'abandoned house', size: '10.4 x 14.0 m, 13.2 m high', colour: 'fallen render over brick, faded paint', suits: 'Zona Industrial (preserved)', repaint: false },
  building12: { name: 'La Derrumbada', category: 'Residential (ruined town house)', style: 'Half-collapsed house, stepped broken brick front', use: 'abandoned house', size: '8.8 x 14.0 m, 10.95 m high', colour: 'fallen render over brick', suits: 'Zona Industrial (preserved)', repaint: false },
  quinta: { name: 'La Quinta', category: 'Residential (ruined eclectic villa)', style: 'Big ruined eclectic villa on its own levelled yard', use: 'abandoned villa', size: 'villa lot', colour: 'ruined stone', suits: 'Zona Industrial (preserved)', repaint: false },
  villa: { name: 'Villa del Vedado', category: 'Residential (neoclassical villa)', style: 'Weathered two-storey classical villa, corner balcony, loggias, fence', use: 'detached house on its own terraced lot', size: '15.5 x 19.8 m lot, 13.4 m high', colour: 'weathered cream stone', suits: 'Vedado, Miramar, Monte Verde', repaint: false },
  capitolio: { name: 'El Capitolio / Gran Teatro', category: 'Public / government (landmark)', style: 'Neoclassical', use: 'landmark', size: 'landmark', colour: 'stone', suits: 'El Capitolio (preserved)', repaint: false },
  lighthouse: { name: 'Faro del Morro', category: 'Public (landmark)', style: 'Riveted iron tower, black and white bands', use: 'lighthouse', size: '65 m', colour: 'black and white', suits: 'El Morro (preserved exactly)', repaint: false },
  safehouse: { name: 'Safehouse', category: 'Residential', style: 'Plain two-storey house with a green door', use: 'the player\'s start', size: '~14 x 12 m', colour: 'tan', suits: 'Centro', repaint: false },
};
/** What a hero model's ground floor is, for the development markers: [label, share of copies that carry one]. */
export const SHOPS = { building01: ['SHOP', 0.6], building02: ['SHOP', 0.35], building04: ['CAFÉ', 0.45], building05: ['BANK', 0.4], building06: ['BODEGA', 0.8] };
export const SHOP_KINDS = ['SHOP', 'CAFÉ', 'RESTAURANT', 'BAKERY', 'PHARMACY', 'MARKET', 'SUPERMARKET', 'BANK'];
