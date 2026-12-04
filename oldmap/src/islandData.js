// The island of Isla Roja: a fictional Caribbean country in 1970, inspired by Cuba but with its own shape. This file is the whole
// design of the land: coast, relief, rivers, farming, roads, railways, airports, ports, villages and landmarks. The baker
// (tools/island/bake.html) turns it into the images in assets/island/; the game reads it to lay roads, rails and scenery.
//
// Coordinates are kilometres from the centre of the old Havana map (x east, z south): K() turns them into game metres, so one
// unit here is exactly 1000 m on the ground. North is up on every map. The island is about 13.7 km from cape to cape.
//
// Shape: a broad west (tobacco hills and mogotes, a long south-west peninsula), Havana on its north coast where the old map
// always had it, a compact sugar-growing middle with the Trinidad mountains, and a mountainous east that ends in a hooked
// peninsula. Exactly three cities: Havana (primary), Trinidad and Santiago de Cuba.

export const SCALE = 1000 / 190;                    // metres per pixel of the baked images
export const OX = -3940 - 220 * SCALE;              // game metres of pixel (0, 0): on the grid of the first island's images,
export const OZ = -1386 + 26 * SCALE;               // so Havana's own coast is carried over pixel for pixel
export const GW = 2730, GH = 1045;                  // size of the baked images (14.4 × 5.5 km)
export const SEA = -0.6;                            // sea level, as in the Havana map
export const HM = 140;                              // metres of height per unit of baked elevation
export const EMAX = 1.6;                            // elevation that a full white height pixel stands for

/** Design km → game metres. */
export const K = (kx, kz) => [kx * 1000, kz * 1000];
/** Game metres → pixel of the baked images. */
export const toPx = (x, z) => [(x - OX) / SCALE, (z - OZ) / SCALE];

// ---------------------------------------------------------------- coast
// The main island, as one ring: north coast west to east, round the hook of the east, then the south coast back west.
export const MAIN = [
  // the north-west cape and the Bahía del Rosal
  [-3.92, -0.62], [-3.62, -0.52], [-3.3, -0.36], [-3.0, -0.16], [-2.78, -0.04], [-2.76, 0.12], [-2.74, 0.3], [-2.62, 0.37], [-2.52, 0.27], [-2.54, 0.1],
  [-2.5, 0.06], [-2.3, 0.16], [-2.1, 0.19],
  // Havana (the baker keeps the old map's own shoreline here: the Malecón, the harbour mouth and the bay)
  [-1.9, 0.12], [-1.7, 0.05], [-1.5, -0.06], [-1.3, -0.08], [-1.0, -0.06], [-0.6, -0.03], [-0.3, -0.05], [-0.1, -0.13], [0.0, -0.22], [0.2, -0.36],
  [0.5, -0.31], [0.8, -0.26], [1.1, -0.23], [1.35, -0.25],
  // the cliffs of the Lomas del Norte, the Bahía de San Carlos and the sand spit of Playa Azul
  [1.6, -0.28], [1.85, -0.25], [2.04, -0.2], [2.08, -0.05], [2.12, 0.18], [2.26, 0.32], [2.42, 0.3], [2.5, 0.12], [2.54, -0.08], [2.6, -0.18], [2.85, -0.22],
  [3.05, -0.32], [3.35, -0.53], [3.65, -0.73], [3.88, -0.88], [3.96, -0.86], [3.92, -0.78], [3.7, -0.64], [3.42, -0.44], [3.2, -0.26],
  [3.22, -0.1], [3.45, -0.02], [3.8, -0.08], [4.2, -0.06], [4.6, 0.0], [5.0, 0.06], [5.4, 0.12],
  // the Bahía Grande, the red nickel coast and the north shore of the east
  [5.72, 0.14], [5.76, 0.38], [5.86, 0.58], [6.05, 0.66], [6.25, 0.6], [6.34, 0.4], [6.3, 0.2], [6.6, 0.22], [6.95, 0.32], [7.3, 0.5], [7.65, 0.72],
  [8.0, 0.86], [8.35, 0.93], [8.6, 0.96],
  // the hook: a narrow arm curling north round a sheltered bay, then the cliffs of Punta del Este
  [8.67, 0.8], [8.65, 0.56], [8.7, 0.38], [8.8, 0.4], [8.86, 0.66], [8.92, 1.0], [8.9, 1.32], [8.76, 1.58],
  // the dry south-east coast and the Bahía del Príncipe
  [8.45, 1.72], [8.1, 1.82], [7.85, 2.05], [7.68, 2.3], [7.62, 2.55], [7.6, 2.8], [7.52, 2.6], [7.42, 2.45], [7.28, 2.42], [7.2, 2.55], [7.24, 2.82],
  [7.05, 2.88], [6.75, 2.92], [6.5, 2.96],
  // Santiago: a narrow channel under the Morro opening into a pocket bay
  [6.45, 2.88], [6.46, 2.78], [6.56, 2.7], [6.6, 2.55], [6.55, 2.4], [6.4, 2.37], [6.27, 2.45], [6.26, 2.62], [6.34, 2.76], [6.38, 2.86], [6.36, 2.98],
  // the foot of the Sierra Maestra, Cabo Cruz-like cape and the Golfo de las Garzas
  [6.05, 3.04], [5.65, 3.08], [5.25, 3.02], [4.98, 2.92], [4.76, 2.88], [4.82, 2.74], [5.0, 2.58], [5.02, 2.38], [4.8, 2.26], [4.5, 2.24], [4.22, 2.15],
  // Trinidad's coast and the Ancón peninsula
  [3.98, 2.1], [3.75, 2.07], [3.55, 2.1], [3.45, 2.2], [3.3, 2.37], [3.17, 2.48], [3.13, 2.43], [3.28, 2.24], [3.36, 2.08], [3.1, 2.0], [2.8, 2.04],
  // the Bahía de los Tiburones and the swamp peninsula of the Ciénaga del Sur
  [2.64, 2.12], [2.6, 1.85], [2.53, 1.66], [2.45, 1.7], [2.47, 2.05], [2.4, 2.32], [2.2, 2.55], [1.8, 2.63], [1.4, 2.52], [1.1, 2.32],
  // the Golfo del Sur, shallow and lined with mangroves
  [0.8, 2.16], [0.4, 2.06], [0.0, 2.02], [-0.4, 2.06], [-0.8, 2.16], [-1.2, 2.36], [-1.6, 2.6], [-2.1, 2.84], [-2.7, 2.95], [-3.15, 2.82],
  // the Ensenada del Cabo and the long low Península del Cabo Rojo
  [-3.45, 2.52], [-3.68, 2.22], [-3.95, 2.08], [-4.3, 2.05], [-4.58, 1.96], [-4.78, 1.86], [-4.68, 1.72], [-4.42, 1.56], [-4.32, 1.32],
  // the west coast back up to the cape
  [-4.4, 0.92], [-4.32, 0.48], [-4.18, 0.04], [-4.06, -0.38],
];
// The second island (pines, citrus and the presidio) and the keys: rings and ellipses ({c, r: [rx, rz], a: radians}).
export const ISLES = [
  { name: 'ISLA DEL TESORO', ring: [[-1.62, 3.32], [-1.2, 3.18], [-0.75, 3.17], [-0.42, 3.3], [-0.3, 3.52], [-0.42, 3.78], [-0.8, 3.95], [-1.25, 3.92], [-1.62, 3.75], [-1.75, 3.52]] },
];
export const CAYS = [
  { name: 'CAYO DE LA VIGÍA', c: [-3.3, -0.66], r: [0.16, 0.04], a: 0.35 },
  { name: 'CAYO LARGO DEL NORTE', c: [4.45, -0.52], r: [0.32, 0.07], a: -0.08 },
  { name: 'CAYO FLAMENCO', c: [5.0, -0.45], r: [0.26, 0.06], a: 0.05 },
  { name: 'CAYO PAREDÓN', c: [5.45, -0.36], r: [0.18, 0.05], a: 0.2 },
  { name: 'CAYO BLANCO', c: [3.9, 2.5], r: [0.14, 0.04], a: -0.2 },
  { name: 'CAYO ANCLITAS', c: [5.7, 3.45], r: [0.3, 0.05], a: 0.05 },
  { name: 'CAYO CABALLONES', c: [6.15, 3.5], r: [0.2, 0.04], a: -0.1 },
  { name: 'CAYO DEL SUR', c: [1.75, 2.95], r: [0.12, 0.04], a: 0.3 },
];
// Inland water at sea level (lagoons): ellipses carved out of the land.
export const LAGOONS = [
  { name: 'LAGUNA DE LOS CAIMANES', c: [1.72, 2.29], r: [0.14, 0.08], a: 0.3 },
  { name: 'LAGUNA DE LA COLOMBA', c: [-2.85, 2.66], r: [0.18, 0.06], a: -0.15 },
  { name: 'LAGUNA DEL CABO', c: [-4.05, 1.92], r: [0.1, 0.04], a: 0.1 },
];
// A reservoir in the mountains: its own water surface at `level` metres, behind a dam.
export const LAKES = [
  { name: 'EMBALSE DE SAN JUAN', c: [3.12, 1.24], r: [0.24, 0.1], a: 0.5, level: 62, dam: [2.92, 1.15] },
];
// Havana's old shoreline is kept inside this window (km), feathered at its edges.
export const KEEP = { x0: -2.1, x1: 1.42, z0: -0.75, z1: 1.15, feather: 0.12 };
export const LEGACY = { file: 'tools/island/havana-coast.png', gx0: -3940 + 311 * SCALE - 0, gz0: -1386 + 111 * SCALE }; // the old coast crop

// ---------------------------------------------------------------- relief (elevation units: 1 = 140 m)
// Ridges: a crest line with a half-width; `saddles` are passes where the crest drops for a road.
export const RIDGES = [
  { name: 'SIERRA DEL ROSAL', pts: [[-3.9, 0.32], [-3.45, 0.36], [-3.0, 0.46], [-2.55, 0.62], [-2.12, 0.8]], hw: 0.3, h: 0.85, saddles: [[-2.8, 0.53, 0.17]] },
  { name: 'LOMAS DEL NORTE', pts: [[1.25, 0.18], [1.6, 0.12], [1.98, 0.2]], hw: 0.24, h: 0.42 },
  { name: 'LOMAS DEL VALLE', pts: [[4.4, 1.15], [4.75, 1.3], [5.0, 1.38]], hw: 0.16, h: 0.4 },
  { name: 'SIERRA MAESTRA', pts: [[4.86, 2.74], [5.2, 2.7], [5.6, 2.68], [5.95, 2.7], [6.18, 2.74]], hw: 0.33, h: 1.3 },
  { name: 'GRAN PIEDRA', pts: [[7.12, 2.52], [7.27, 2.42]], hw: 0.14, h: 0.85 },
  { name: 'LOMAS DE CUBITAS', pts: [[4.85, 0.26], [5.3, 0.3]], hw: 0.12, h: 0.28 },
  { name: 'CORDILLERA DEL FARO', pts: [[7.35, 1.35], [7.75, 1.3], [8.2, 1.28], [8.55, 1.3]], hw: 0.26, h: 0.55, saddles: [[8.16, 1.46, 0.14]] },
];
// Massifs and hills: ellipses with a peak height.
export const MASSIFS = [
  { name: 'SIERRA DE SAN JUAN', c: [3.15, 1.4], r: [0.72, 0.44], a: -0.15, h: 1.05 },
  { name: 'CUCHILLAS DEL NORTE', c: [6.9, 1.0], r: [0.55, 0.36], a: 0.25, h: 0.95 },
  { name: 'PICO REAL', c: [5.55, 2.66], r: [0.12, 0.1], a: 0, h: 0.35 },
  { name: 'LOMA DE LOS HOYOS', c: [7.08, 2.1], r: [0.2, 0.13], a: 0.3, h: 0.38 },
  { name: 'LOMA DEL COBRE', c: [6.72, 2.13], r: [0.14, 0.1], a: 0, h: 0.3 },
  { name: 'ALTURAS DEL SEVERINO', c: [2.32, 0.6], r: [0.2, 0.14], a: 0.2, h: 0.3 },
  { name: 'SIERRA DE LAS CASAS', c: [-1.15, 3.38], r: [0.22, 0.1], a: 0.2, h: 0.35 },
  { name: 'LOMAS DE MARIANAO', c: [-0.95, 1.55], r: [0.25, 0.1], a: 0, h: 0.1 },
];
// Flat-topped mesas with sheer sides.
export const MESAS = [{ name: 'EL YUNQUE', c: [8.02, 1.18], r: [0.16, 0.12], a: 0.3, h: 0.75 }];
// Fields of mogotes: steep limestone haystacks rising out of the tobacco valley floor (placed by the baker from the seed).
export const MOGOTES = [
  { c: [-2.88, 1.02], r: [0.52, 0.22], a: 0.1, n: 30, h: [0.3, 0.62], rad: [0.035, 0.08], seed: 7 },
  { c: [-3.55, 0.84], r: [0.2, 0.14], a: 0, n: 6, h: [0.25, 0.45], rad: [0.035, 0.06], seed: 11 },
];
// Cliffs: the land rises `h` within a few tens of metres of the sea along these lines.
export const CLIFFS = [
  { pts: [[-3.95, -0.6], [-3.4, -0.45]], h: 0.18 },
  { pts: [[1.35, -0.24], [1.98, -0.22]], h: 0.22 },
  { pts: [[8.5, 1.7], [8.86, 1.4], [8.92, 1.0], [8.85, 0.6]], h: 0.28 },
  { pts: [[6.4, 2.95], [6.55, 2.93]], h: 0.24 },
  { pts: [[7.0, 2.88], [7.2, 2.84]], h: 0.2 },
  { pts: [[-0.42, 3.75], [-0.8, 3.94]], h: 0.12 },
];
// Rivers from source to mouth. w: width in metres; estuary: km of the lower course open to the sea; gorge: cut deep.
export const RIVERS = [
  { name: 'RÍO DEL VALLE', pts: [[-3.3, 0.45], [-3.15, 0.75], [-3.1, 1.05], [-3.05, 1.4], [-2.95, 1.9], [-2.92, 2.4], [-2.95, 2.9]], w: 14, estuary: 0.25 },
  { name: 'RÍO ROSAL', pts: [[-3.6, 0.42], [-3.55, 0.15], [-3.5, -0.2], [-3.47, -0.42]], w: 10, estuary: 0.12 },
  { name: 'RÍO SAN DIEGO', pts: [[-1.95, 1.6], [-1.98, 2.0], [-2.05, 2.4], [-2.1, 2.84]], w: 10, estuary: 0.1 },
  { name: 'RÍO ALMENDARES', pts: [[-1.2, 1.55], [-1.12, 1.0], [-1.1, 0.5], [-1.1, 0.1], [-1.11, -0.07]], w: 16, estuary: 0.09 },
  { name: 'RÍO DEL CAÑÓN', pts: [[1.6, 0.75], [1.62, 0.4], [1.62, 0.1], [1.6, -0.15], [1.6, -0.28]], w: 12, estuary: 0.12, gorge: true },
  { name: 'RÍO SAN JUAN', pts: [[2.75, 0.95], [2.55, 0.6], [2.38, 0.38], [2.32, 0.3]], w: 12, estuary: 0.08 },
  { name: 'RÍO ZAZA', pts: [[3.4, 1.0], [3.55, 0.6], [3.6, 0.2], [3.62, -0.06]], w: 14, estuary: 0.1 },
  { name: 'RÍO HANABANILLA', pts: [[2.92, 1.15], [2.85, 1.45], [2.75, 1.68], [2.56, 1.72]], w: 10, estuary: 0.05 },
  { name: 'RÍO AGABAMA', pts: [[4.65, 1.05], [4.45, 1.4], [4.3, 1.72], [4.18, 1.95], [4.15, 2.13]], w: 14, estuary: 0.1 },
  { name: 'RÍO MANATÍ', pts: [[3.78, 1.32], [3.98, 1.45], [4.1, 1.5], [4.3, 1.6]], w: 8, estuary: 0, gorge: true },
  { name: 'RÍO GRANDE', pts: [[6.2, 2.25], [5.95, 2.1], [5.6, 1.98], [5.3, 2.05], [5.1, 2.18], [4.92, 2.26]], w: 22, estuary: 0.25 },
  { name: 'RÍO CONTRAMAESTRE', pts: [[6.3, 1.4], [6.1, 1.75], [5.95, 2.08]], w: 10, estuary: 0 },
  { name: 'RÍO TOA', pts: [[7.1, 1.2], [7.3, 0.9], [7.45, 0.6]], w: 14, estuary: 0.1 },
  { name: 'RÍO DUABA', pts: [[8.1, 1.42], [8.3, 1.15], [8.35, 0.94]], w: 8, estuary: 0.05 },
  { name: 'RÍO GUANTÁNAMO', pts: [[7.35, 2.0], [7.38, 2.25], [7.36, 2.42]], w: 10, estuary: 0.05 },
  { name: 'RÍO DE LAS CASAS', pts: [[-1.0, 3.42], [-0.85, 3.26], [-0.78, 3.18]], w: 8, estuary: 0.05 },
];

// ---------------------------------------------------------------- land use
// Each kind of farming has its own country, as it did in 1970: tobacco in the west, sugar in the middle, coffee up in the eastern
// mountains, rice in the wet southern plains, citrus on the Isla del Tesoro and by the swamp, cattle in the central llanos, dairy
// and vegetables round Havana, coconuts and bananas in the far east. Ellipses: {type, c, r, a}.
export const AGRI = [
  ['tobacco', [-2.88, 1.02], [0.55, 0.25], 0.1], ['tobacco', [-3.05, 1.64], [0.75, 0.3], 0], ['tobacco', [-3.8, 1.15], [0.3, 0.32], 0], ['tobacco', [-2.15, 1.8], [0.35, 0.28], 0],
  ['rice', [-2.62, 2.48], [0.55, 0.22], 0.1], ['rice', [-3.4, 2.25], [0.25, 0.15], 0], ['rice', [5.45, 2.04], [0.5, 0.18], 0.1], ['rice', [5.95, 1.88], [0.2, 0.15], 0],
  ['citrus', [-0.95, 3.6], [0.4, 0.22], 0], ['citrus', [-1.3, 1.95], [0.32, 0.2], 0], ['citrus', [1.1, 1.65], [0.3, 0.2], 0],
  ['veg', [-0.75, 1.42], [0.35, 0.12], 0], ['dairy', [0.42, 1.45], [0.35, 0.2], 0], ['veg', [0.12, 1.25], [0.3, 0.14], 0], ['dairy', [-1.75, 1.75], [0.25, 0.15], 0],
  ['cane', [1.0, 0.75], [0.55, 0.35], 0], ['cane', [1.75, 0.92], [0.5, 0.3], 0], ['cane', [2.55, 0.95], [0.4, 0.22], 0], ['cane', [3.65, 0.62], [0.55, 0.35], 0],
  ['cane', [4.2, 0.75], [0.3, 0.3], 0], ['cane', [4.25, 1.66], [0.3, 0.14], -0.4], ['cane', [0.65, 1.75], [0.4, 0.22], 0], ['cane', [1.6, 1.55], [0.4, 0.2], 0],
  ['cane', [5.85, 1.5], [0.3, 0.22], 0], ['cane', [6.4, 1.85], [0.2, 0.2], 0], ['cane', [-1.5, 2.15], [0.35, 0.18], 0], ['cane', [2.1, 1.3], [0.25, 0.16], 0],
  ['cattle', [5.05, 0.95], [0.6, 0.42], 0], ['cattle', [4.65, 1.52], [0.22, 0.16], 0], ['cattle', [5.5, 1.55], [0.3, 0.2], 0], ['cattle', [-0.8, 3.75], [0.3, 0.12], 0],
  ['cattle', [-3.95, 0.05], [0.2, 0.3], 0], ['cattle', [2.15, 1.55], [0.2, 0.12], 0], ['cattle', [7.6, 1.85], [0.25, 0.12], 0],
  ['coffee', [5.6, 2.45], [0.6, 0.2], 0], ['coffee', [3.0, 1.62], [0.3, 0.15], 0], ['coffee', [3.5, 1.52], [0.2, 0.12], 0], ['coffee', [6.95, 2.46], [0.22, 0.1], -0.5],
  ['coffee', [7.0, 1.28], [0.25, 0.15], 0.25], ['coffee', [-3.3, 0.6], [0.25, 0.1], 0.1],
  ['banana', [7.25, 1.75], [0.25, 0.2], 0], ['banana', [6.25, 1.6], [0.2, 0.15], 0], ['banana', [-1.7, 1.48], [0.18, 0.1], 0],
  ['coconut', [8.25, 1.05], [0.35, 0.12], 0.15], ['coconut', [8.62, 1.42], [0.2, 0.15], 0], ['coconut', [-0.5, 3.32], [0.15, 0.1], 0],
  ['pine', [-1.3, 3.5], [0.35, 0.2], 0], ['pine', [6.95, 0.98], [0.42, 0.26], 0.25], ['forest', [-4.3, 1.75], [0.45, 0.2], 0.25],
  ['swamp', [1.75, 2.3], [0.65, 0.3], 0], ['swamp', [-2.9, 2.62], [0.4, 0.15], 0], ['swamp', [5.05, 2.25], [0.2, 0.08], 0.3], ['swamp', [-1.0, 3.85], [0.4, 0.1], 0],
  ['mangrove', [1.75, 2.56], [0.6, 0.08], 0], ['mangrove', [0.4, 2.05], [0.5, 0.05], 0], ['mangrove', [-2.6, 2.9], [0.5, 0.06], 0], ['mangrove', [4.8, 2.27], [0.3, 0.06], 0],
  ['mangrove', [3.3, -0.08], [0.15, 0.05], 0], ['mangrove', [-2.64, 0.3], [0.08, 0.05], 0],
  ['dry', [7.35, 2.75], [0.45, 0.18], 0], ['dry', [8.4, 1.7], [0.3, 0.12], -0.3], ['dry', [-4.5, 1.9], [0.25, 0.08], 0.3],
  ['mine', [6.95, 0.66], [0.3, 0.18], 0.1], ['mine', [6.75, 0.86], [0.2, 0.15], 0], ['mine', [6.36, 2.18], [0.06, 0.05], 0],
].map(([type, c, r, a]) => ({ type, c, r, a }));

/** 0..1+ position inside an ellipse {c, r, a} (1 on its edge), from a point in km. */
export function ellipseQ(e, kx, kz) {
  const dx = kx - e.c[0], dz = kz - e.c[1], c = Math.cos(e.a || 0), s = Math.sin(e.a || 0);
  return Math.hypot((dx * c + dz * s) / e.r[0], (-dx * s + dz * c) / e.r[1]);
}
/** What grows at a point (km): the strongest zone and its weight (1 well inside, fading to 0 at the edge). */
export function cropAt(kx, kz) {
  let best = null, bw = 0;
  for (const z of AGRI) {
    if (Math.abs(kx - z.c[0]) > z.r[0] + z.r[1] || Math.abs(kz - z.c[1]) > z.r[0] + z.r[1]) continue;
    const q = ellipseQ(z, kx, kz); if (q >= 1) continue;
    const w = q < 0.7 ? 1 : 1 - (q - 0.7) / 0.3;
    if (w > bw) { bw = w; best = z.type; }
  }
  return { type: best, w: bw };
}

// ---------------------------------------------------------------- ground levelled for the cities and airfields
// [centre km, radii km, blend km]; `local` levels to the zone's own mean height instead of the city's sea-level plane.
export const FLAT = [
  { name: 'havana-west', c: [-1.52, 0.42], r: [0.62, 0.6], blend: 0.3 },
  { name: 'havana', c: [-0.62, 0.42], r: [0.72, 0.62], blend: 0.3 },
  { name: 'cerro', c: [-0.16, 0.62], r: [0.42, 0.44], blend: 0.3 },
  { name: 'regla', c: [0.86, 0.38], r: [0.42, 0.5], blend: 0.3 },
  { name: 'marianao', c: [-1.3, 1.11], r: [0.5, 0.42], blend: 0.3 },
  { name: 'nuevo-vedado', c: [-0.69, 1.1], r: [0.34, 0.38], blend: 0.28 },
  { name: 'diez-octubre', c: [-0.05, 1.12], r: [0.5, 0.3], blend: 0.28 },
  { name: 'atares', c: [0.31, 0.62], r: [0.26, 0.36], blend: 0.25 },
  { name: 'casablanca', c: [0.33, -0.095], r: [0.23, 0.08], a: 0.03, blend: 0.08 },
  { name: 'guanabacoa', c: [1.235, 0.445], r: [0.25, 0.21], blend: 0.2 },
  { name: 'luyano', c: [0.81, 0.89], r: [0.29, 0.19], blend: 0.2 },
  { name: 'trinidad', c: [3.68, 1.86], r: [0.36, 0.28], blend: 0.22 },
  { name: 'santiago', c: [6.79, 2.5], r: [0.26, 0.28], blend: 0.14 },
  { name: 'santiago-altos', c: [6.99, 2.27], r: [0.15, 0.12], blend: 0.1 },
];

// ---------------------------------------------------------------- roads (1970: no motorways yet)
// cls: national (the Carretera Central, the Circuito Sur), coastal (the Vía Blanca and the scenic south coast), regional, mountain,
// rural (dirt tracks) and link (short city connections). An end that falls within 40 m of a town street joins it; an end that lies on
// another road makes a junction with it. bridges: spans [[from], [to]] carried on a deck over the ground below.
export const ROADS = [
  { id: 'central-w', name: 'CARRETERA CENTRAL', cls: 'national', w: 11, pts: [[-1.247, 1.121], [-1.33, 1.25], [-1.42, 1.35], [-1.5, 1.42], [-1.68, 1.38], [-1.85, 1.37], [-2.15, 1.45], [-2.5, 1.52], [-2.82, 1.55], [-3.2, 1.54], [-3.55, 1.47], [-3.85, 1.4], [-4.12, 1.33]] },
  { id: 'central-e', name: 'CARRETERA CENTRAL', cls: 'national', w: 11, pts: [[0.33, 1.063], [0.45, 1.075], [0.6, 1.1], [1.0, 1.12], [1.5, 1.06], [2.0, 0.94], [2.5, 0.86], [3.0, 0.8], [3.5, 0.8], [4.0, 0.86], [4.5, 1.02], [5.0, 1.14], [5.5, 1.28], [5.85, 1.55], [6.12, 1.88], [6.35, 2.08], [6.55, 2.2], [6.7, 2.28], [6.7417, 2.318]] }, // (on into Santiago's own street, not stopping short of it)
  { id: 'viablanca', name: 'VÍA BLANCA', cls: 'coastal', w: 14, pts: [[0.022, -0.16], [0.14, -0.17], [0.32, -0.18], [0.55, -0.17], [0.85, -0.13], [1.15, -0.1], [1.42, -0.12], [1.62, -0.13], [1.82, -0.1], [1.98, -0.04], [2.03, 0.12], [2.1, 0.34], [2.22, 0.44], [2.4, 0.43], [2.56, 0.3], [2.62, 0.08], [2.75, -0.1], [2.95, -0.22], [3.15, -0.33], [3.42, -0.52], [3.7, -0.71]], bridges: [[[1.53, -0.128], [1.71, -0.122]]] },
  // the harbour bridge from La Punta over the channel to La Cabaña, where the Vía Blanca begins: a concrete deck on piers that
  // rises over the water so the boats pass under it (points in game metres, the span's ends in km like every bridge)
  { id: 'tunel', name: 'PUENTE DE LA BAHÍA', cls: 'coastal', w: 14, m: true, rise: 7, bridges: [[[-0.068, -0.106], [0.022, -0.16]]], pts: [[-70, -104], [-24, -133], [22, -160]] },
  // west of Havana the Circuito Norte runs on from Quinta Avenida along the shore, round the Bahía del Rosal and into the hills
  { id: 'norte-w', name: 'CIRCUITO NORTE', cls: 'regional', w: 9, pts: [[-1.843, 0.123], [-1.89, 0.1545], [-1.935, 0.1724], [-1.98, 0.1933], [-2.025, 0.2154], [-2.07, 0.232], [-2.115, 0.2423], [-2.16, 0.2468], [-2.205, 0.2444], [-2.25, 0.2361], [-2.295, 0.223], [-2.34, 0.2034], [-2.385, 0.1759], [-2.43, 0.15], [-2.455, 0.185], [-2.462, 0.25], [-2.462, 0.31], [-2.47, 0.39], [-2.58, 0.47], [-2.72, 0.48], [-2.86, 0.32], [-2.97, 0.08], [-3.2, -0.14], [-3.5, -0.3], [-3.8, -0.4], [-3.98, -0.3], [-4.1, 0.05], [-4.18, 0.45], [-4.24, 0.9], [-4.12, 1.33]] },
  { id: 'mogotes', name: 'CARRETERA DE LOS MOGOTES', cls: 'mountain', w: 8, pts: [[-2.82, 1.55], [-2.85, 1.3], [-2.8, 1.08], [-2.86, 0.9], [-2.78, 0.76], [-2.84, 0.64], [-2.76, 0.55], [-2.79, 0.47], [-2.8032, 0.4016]] },
  { id: 'colomba', name: 'CARRETERA DE LA COLOMBA', cls: 'regional', w: 8, pts: [[-2.15, 1.45], [-2.18, 1.7], [-2.2, 1.9], [-2.24, 2.2], [-2.32, 2.55], [-2.36, 2.78]] },
  // south of Havana: the old roads into the country, every one ending on another road or a town street
  { id: 'mediodia', name: 'CARRETERA DEL MEDIODÍA', cls: 'regional', w: 8, pts: [[-1.5, 1.42], [-1.52, 1.6], [-1.58, 1.8], [-1.72, 2.02], [-1.95, 2.14], [-2.2344, 2.168]] },
  { id: 'columbia', name: 'ACCESO A CIUDAD MILITAR', cls: 'rural', w: 7, pts: [[-2.1925, 1.831], [-2.12, 1.85], [-2.05, 1.88]] },
  { id: 'bejucal', name: 'CALZADA DE BEJUCAL', cls: 'regional', w: 8, pts: [[-0.3379, 1.6012], [-0.1, 1.63], [0.12, 1.6], [0.3592, 1.4995]] },
  { id: 'guines', name: 'CALZADA DE GÜINES', cls: 'regional', w: 8, pts: [[0.6, 1.1], [0.62, 1.25], [0.66, 1.38], [0.75, 1.55], [0.95, 1.7], [1.12, 1.645], [1.2168, 1.5878]] },
  { id: 'rosario', name: 'CARRETERA DE SANTA MARÍA DEL ROSARIO', cls: 'regional', w: 8, pts: [[1.24, 0.612], [1.28, 0.67], [1.33, 0.75], [1.42, 0.95], [1.52, 1.1], [1.7, 1.25], [1.95, 1.4], [2.06, 1.47], [2.15, 1.55], [2.241, 1.6318]] },
  { id: 'arroceras', name: 'CAMINO DE LAS ARROCERAS', cls: 'rural', w: 6, surface: 'dirt', pts: [[-3.55, 1.47], [-3.55, 1.9], [-3.45, 2.3], [-3.43, 2.45]] }, // down to the beach
  { id: 'cabo', name: 'CAMINO DEL CABO', cls: 'rural', w: 6, surface: 'dirt', pts: [[-4.12, 1.33], [-4.3, 1.55], [-4.5, 1.72], [-4.7, 1.83]] },
  { id: 'cueva', name: 'CAMINO DE LA CAVERNA', cls: 'rural', w: 6, surface: 'dirt', pts: [[-2.85, 1.3], [-3.02, 1.12], [-3.12, 0.99]] },
  { id: 'boyeros', name: 'AV. DE BOYEROS', cls: 'link', w: 12, pts: [[-0.312, 1.212], [-0.322, 1.35], [-0.332, 1.5], [-0.3379, 1.6012], [-0.35, 1.72]] },
  { id: 'surgidero', name: 'CARRETERA DEL SURGIDERO', cls: 'regional', w: 8, pts: [[0.33, 1.063], [0.335, 1.25], [0.3592, 1.4995], [0.4, 1.8], [0.42, 2.0]] },
  { id: 'sur', name: 'CIRCUITO SUR', cls: 'national', w: 10, pts: [[1.0, 1.12], [1.1, 1.4], [1.3, 1.68], [1.6, 1.85], [2.0, 1.86], [2.3, 1.58], [2.55, 1.5], [2.78, 1.62], [3.0, 1.88], [3.25, 1.97], [3.42, 1.92]] },
  { id: 'cienaga', name: 'CAMINO DE LA CIÉNAGA', cls: 'rural', w: 6, surface: 'dirt', pts: [[1.6, 1.85], [1.68, 2.05], [1.72, 2.16]] },
  { id: 'honda', name: 'CAMINO DE PLAYA HONDA', cls: 'rural', w: 6, surface: 'dirt', pts: [[2.78, 1.62], [2.72, 1.85], [2.68, 2.06]] },
  { id: 'cumbres', name: 'CARRETERA DE LAS CUMBRES', cls: 'mountain', w: 8, pts: [[3.62, 1.67], [3.55, 1.55], [3.44, 1.52], [3.48, 1.42], [3.36, 1.36], [3.3, 1.22], [3.22, 1.1], [3.08, 1.0], [3.0, 0.8]] },
  { id: 'ancon', name: 'CARRETERA DE ANCÓN', cls: 'regional', w: 8, pts: [[3.6, 2.04], [3.45, 2.15], [3.3, 2.32], [3.2, 2.43]] },
  { id: 'sur-e', name: 'CIRCUITO SUR', cls: 'national', w: 10, pts: [[3.95, 1.84], [4.2, 1.86], [4.5, 1.8], [4.8, 1.62], [5.1, 1.48], [5.5, 1.28]] },
  { id: 'iznaga', name: 'CAMINO DE LOS INGENIOS', cls: 'rural', w: 6, surface: 'dirt', pts: [[4.2, 1.86], [4.25, 1.72], [4.3, 1.62]] },
  { id: 'matanzas', name: 'CARRETERA DE SAN CARLOS', cls: 'regional', w: 9, pts: [[2.5, 0.86], [2.45, 0.68], [2.38, 0.52], [2.32, 0.44]] },
  { id: 'norte-e', name: 'CARRETERA DEL NORTE', cls: 'regional', w: 9, pts: [[4.5, 1.02], [4.75, 0.72], [5.1, 0.52], [5.45, 0.4], [5.66, 0.42], [5.7, 0.65], [5.84, 0.8], [6.05, 0.85], [6.3, 0.8], [6.42, 0.55], [6.62, 0.42], [6.95, 0.42], [7.25, 0.6], [7.6, 0.8], [7.95, 0.96], [8.25, 1.05], [8.55, 1.12], [8.72, 1.22]], bridges: [[[7.39, 0.686], [7.42, 0.696]]] },
  { id: 'mina', name: 'CAMINO DE LA MINA', cls: 'rural', w: 7, surface: 'dirt', pts: [[6.95, 0.42], [6.96, 0.62], [6.9, 0.78]] },
  { id: 'faro', name: 'CAMINO DEL FARO', cls: 'rural', w: 6, surface: 'dirt', pts: [[8.72, 1.22], [8.8, 1.27], [8.85, 1.3]] },
  { id: 'farola', name: 'LA FAROLA', cls: 'mountain', w: 8, pts: [[7.95, 1.9], [7.97, 1.78], [8.04, 1.62], [8.2, 1.56], [8.12, 1.46], [8.28, 1.38], [8.3, 1.22], [8.25, 1.05]] },
  { id: 'oriental', name: 'CARRETERA DE GUANTÁNAMO', cls: 'regional', w: 10, pts: [[6.99, 2.42], [7.1, 2.3], [7.3, 2.22], [7.5, 2.26], [7.7, 2.22], [7.85, 2.0], [7.95, 1.9], [8.05, 1.81], [8.15, 1.75], [8.3, 1.71], [8.45, 1.665], [8.6, 1.615], [8.68, 1.5], [8.72, 1.22]] },
  { id: 'granpiedra', name: 'CAMINO DE LA GRAN PIEDRA', cls: 'mountain', w: 7, pts: [[7.1963, 2.2492], [7.16, 2.35], [7.12, 2.43], [7.07, 2.48], [7.13, 2.52]] },
  { id: 'costa', name: 'CARRETERA DE LA COSTA', cls: 'coastal', w: 8, pts: [[6.7166, 2.334], [6.66, 2.29], [6.45, 2.3], [6.3, 2.32], [6.18, 2.45], [6.16, 2.65], [6.2, 2.85], [6.1, 2.97], [5.8, 3.0], [5.45, 3.0], [5.3, 2.94], [5.15, 2.885], [5.0, 2.83], [4.86, 2.8]] },
  { id: 'pico', name: 'CAMINO DEL PICO REAL', cls: 'rural', w: 6, surface: 'dirt', pts: [[5.5, 1.28], [5.45, 1.6], [5.48, 1.9], [5.55, 2.12], [5.5, 2.3], [5.6, 2.4], [5.52, 2.5]] },
  { id: 'tesoro', name: 'CARRETERA DEL TESORO', cls: 'rural', w: 7, pts: [[-0.66, 3.24], [-0.95, 3.38], [-1.25, 3.5], [-1.38, 3.62]] },
  // Havana: short links that tie the suburbs' street grids to each other and to the harbour towns
  { id: 'chorrera', name: 'PUENTE DE LA CHORRERA', cls: 'link', w: 12, pts: [[-1.075, -0.014], [-1.12, 0.021]], bridges: [[[-1.075, -0.014], [-1.12, 0.021]]] }, // the shore streets of Vedado and Miramar, across the Almendares mouth
  { id: 'primera', name: 'AVENIDA PRIMERA', cls: 'coastal', w: 12, pts: [[-1.533, -0.042], [-1.575, 0.012], [-1.62, 0.0371], [-1.665, 0.062], [-1.71, 0.085], [-1.77, 0.1215]] }, // Miramar's sea front, on into Quinta Avenida
  { id: 'quinta', name: 'QUINTA AVENIDA', cls: 'link', w: 14, pts: [[-1.12, 0.116], [-1.075, 0.131]], bridges: [[[-1.12, 0.116], [-1.075, 0.131]]] },
  { id: 'almendares', name: 'PUENTE ALMENDARES', cls: 'link', w: 12, pts: [[-1.194, 0.3602], [-1.17, 0.36], [-1.077, 0.354]], bridges: [[[-1.125, 0.358], [-1.08, 0.354]]] },
  { id: 'calzada-marianao', name: 'CALZADA DE MARIANAO', cls: 'link', w: 12, pts: [[-1.3198, 0.7072], [-1.32, 0.72], [-1.317, 0.814]] },
  { id: 'calzada-cerro', name: 'CALZADA DEL CERRO', cls: 'link', w: 10, pts: [[-0.5, 0.55], [-0.39, 0.55]] },
  { id: 'regla-n', name: 'CALZADA DE REGLA', cls: 'link', w: 10, pts: [[0.72, 0.06], [0.73, -0.05], [0.75, -0.145]] },
  { id: 'guanabacoa', name: 'CALZADA DE GUANABACOA', cls: 'link', w: 11, pts: [[0.54, 0.8], [0.6, 0.72], [0.649, 0.658]] },
];

// Railways. gauge: std (passenger and freight, 1435 mm) or narrow (the sugar estates' cane lines). Level crossings wherever a road
// meets them; bridges as for roads (an iron truss).
export const RAILS = [
  { id: 'central', name: 'FERROCARRIL CENTRAL', gauge: 'std', pts: [[0.15, 0.76], [0.3, 0.84], [0.55, 0.86], [0.85, 0.88], [1.2, 0.95], [1.6, 1.0], [2.0, 1.0], [2.4, 0.92], [2.8, 0.7], [3.3, 0.66], [3.8, 0.7], [4.05, 0.78], [4.4, 0.88], [4.85, 0.95], [5.3, 1.06], [5.7, 1.3], [6.0, 1.62], [6.25, 1.95], [6.45, 2.15], [6.6, 2.33]] },
  { id: 'oeste', name: 'FERROCARRIL DEL OESTE', gauge: 'std', pts: [[0.15, 0.76], [0.14, 0.92], [0.0, 1.03], [-0.25, 1.12], [-0.6, 1.28], [-0.9, 1.48], [-1.3, 1.5], [-1.7, 1.55], [-2.15, 1.62], [-2.6, 1.68], [-3.0, 1.68], [-3.35, 1.62], [-3.6, 1.56]] },
  { id: 'trinidad', name: 'RAMAL DE TRINIDAD', gauge: 'std', pts: [[4.05, 0.78], [4.12, 1.0], [4.18, 1.22], [4.12, 1.42], [4.0, 1.6], [3.98, 1.72]], bridges: [[[4.115, 1.43], [4.035, 1.555]]] },
  { id: 'norte', name: 'FERROCARRIL DEL NORTE (ELÉCTRICO)', gauge: 'std', electric: true, pts: [[0.5, -0.08], [0.7, -0.05], [1.0, -0.02], [1.3, 0.0], [1.62, 0.0], [1.9, 0.08], [1.97, 0.2]], bridges: [[[1.53, 0.0], [1.71, 0.004]]] },
  { id: 'cana-n', name: 'VÍA ESTRECHA AMISTAD', gauge: 'narrow', pts: [[1.85, 0.86], [1.7, 0.62], [1.45, 0.47], [1.2, 0.42]] },
  { id: 'cana-s', name: 'VÍA ESTRECHA AMISTAD', gauge: 'narrow', pts: [[1.85, 0.86], [2.05, 1.15], [2.2, 1.4]] },
  { id: 'cana-w', name: 'VÍA ESTRECHA AMISTAD', gauge: 'narrow', pts: [[1.85, 0.86], [1.5, 1.14], [1.2, 1.3], [0.95, 1.55]] },
  { id: 'cana-valle', name: 'VÍA ESTRECHA DEL VALLE', gauge: 'narrow', pts: [[3.98, 1.72], [4.15, 1.78], [4.4, 1.72], [4.6, 1.6]] },
  { id: 'cana-oriente', name: 'VÍA ESTRECHA ORIENTE', gauge: 'narrow', pts: [[5.9, 1.58], [5.75, 1.8], [5.6, 1.92]] },
];

// Airports and airstrips: runway centre, length (km), heading (radians from east), kind.
export const AIRPORTS = [
  { id: 'havana', name: 'AEROPUERTO INTERNACIONAL JOSÉ MARTÍ', c: [-0.3, 1.86], len: 1.2, w: 45, a: -0.12, kind: 'intl' },
  { id: 'santiago', name: 'AEROPUERTO DE SANTIAGO', c: [6.78, 2.8], len: 0.6, w: 36, a: 0.03, kind: 'regional' },
  { id: 'trinidad', name: 'AEROPUERTO DE TRINIDAD', c: [4.5, 2.0], len: 0.5, w: 30, a: -0.05, kind: 'small' },
  { id: 'sanjulian', name: 'AERÓDROMO MILITAR SAN JULIÁN', c: [-1.9, 1.88], len: 0.4, w: 28, a: -0.418, kind: 'military' }, // the strip of the Ciudad Militar
  { id: 'tesoro', name: 'AERÓDROMO DEL TESORO', c: [-1.0, 3.3], len: 0.4, w: 24, a: 0.2, kind: 'small' },
  { id: 'vegas', name: 'PISTA DE FUMIGACIÓN LAS VEGAS', c: [-3.25, 1.84], len: 0.32, w: 18, a: 0, kind: 'strip' },
  { id: 'amistad', name: 'PISTA DEL CENTRAL AMISTAD', c: [2.1, 1.24], len: 0.3, w: 18, a: 0.3, kind: 'strip' },
  { id: 'llanos', name: 'PISTA DE LOS LLANOS', c: [5.3, 0.8], len: 0.35, w: 18, a: -0.2, kind: 'strip' },
];
for (const a of AIRPORTS) FLAT.push({ name: `air-${a.id}`, c: a.c, a: a.a, r: [a.len / 2 + 0.07, a.w / 2000 + ({ intl: 0.22, regional: 0.2, military: 0.18, small: 0.1 }[a.kind] || 0.05)], blend: 0.12, local: a.kind !== 'intl' }); // room each side for the apron, hangars and terminal
// the bases stand on their own levelled ground
FLAT.push({ name: 'base-columbia', c: [-1.97, 1.74], a: -0.418, r: [0.13, 0.1], blend: 0.1, local: true }, { name: 'base-campo', c: [0.75, 1.5], r: [0.1, 0.1], blend: 0.08, local: true });

// Ports and harbours: commercial, ferry, fishing, industrial.
export const PORTS = [
  { name: 'PUERTO DE LA HABANA', c: [0.56, 0.42], kind: 'commercial', a: 1.5 },
  { name: 'PUERTO DE SANTIAGO', c: [6.6, 2.6], kind: 'commercial', a: 1.4 },
  { name: 'PUERTO DE SAN CARLOS', c: [2.47, 0.24], kind: 'commercial', a: 2.4 },
  { name: 'SURGIDERO · FERRY AL TESORO', c: [0.42, 2.05], kind: 'ferry', a: 1.57 },
  { name: 'NUEVA ESPERANZA', c: [-0.68, 3.2], kind: 'ferry', a: -1.4 },
  { name: 'CASILDA', c: [3.75, 2.07], kind: 'fishing', a: 1.57 },
  { name: 'PUERTO GRANDE', c: [6.04, 0.68], kind: 'industrial', a: -1.57 },
  { name: 'MUELLE DEL NÍQUEL', c: [6.85, 0.31], kind: 'industrial', a: -1.4 },
  { name: 'LA COLOMBA', c: [-2.36, 2.84], kind: 'fishing', a: 1.5 },
  { name: 'PUERTO ESPERANZA', c: [-3.25, -0.3], kind: 'fishing', a: -1.2 },
  { name: 'PUERTO ESCONDIDO', c: [8.5, 0.93], kind: 'fishing', a: -1.57 },
  { name: 'PUERTO DEL GOLFO', c: [4.9, 2.25], kind: 'fishing', a: 2.2 },
  { name: 'CAIMANERA', c: [7.3, 2.42], kind: 'fishing', a: 1.57 },
];

// Villages: each is there for a reason (a mill, a mine, a harbour, a crop). Houses line the road through them; kind sets the look.
export const VILLAGES = [
  { name: 'SAN DIEGO DEL VALLE', c: [-2.8, 0.98], kind: 'tobacco', n: 22, church: true },
  { name: 'LA FORTUNA', c: [-3.62, 1.47], kind: 'town', n: 30, church: true },
  { name: 'PUERTO ESPERANZA', c: [-3.25, -0.22], kind: 'fishing', n: 14 },
  { name: 'LA COLOMBA', c: [-2.35, 2.72], kind: 'fishing', n: 16, church: true },
  { name: 'PUEBLO VIEJO', c: [-4.22, 1.66], kind: 'ruin', n: 9, church: true },
  { name: 'SURGIDERO', c: [0.4, 1.96], kind: 'fishing', n: 16 },
  { name: 'NUEVA ESPERANZA', c: [-0.72, 3.27], kind: 'town', n: 18, church: true },
  { name: 'SAN CARLOS', c: [2.2, 0.52], kind: 'town', n: 26, church: true },
  { name: 'BATEY AMISTAD', c: [1.95, 0.95], kind: 'batey', n: 20 },
  { name: 'BATEY DEL NORTE', c: [1.3, 0.1], kind: 'batey', n: 12 },
  { name: 'CASILDA', c: [3.76, 2.03], kind: 'fishing', n: 10 },
  { name: 'MANACAS', c: [4.22, 1.7], kind: 'tobacco', n: 8 },
  { name: 'LA ERMITA', c: [5.15, 1.02], kind: 'cattle', n: 10, church: true },
  { name: 'PUERTO GRANDE', c: [5.98, 0.8], kind: 'batey', n: 14 },
  { name: 'PUNTA ROJA', c: [6.68, 0.48], kind: 'mining', n: 24 },
  { name: 'PUERTO ESCONDIDO', c: [8.3, 1.02], kind: 'fishing', n: 16, church: true },
  { name: 'EL COBRE', c: [6.3, 2.12], kind: 'town', n: 10 },
  { name: 'LA CUMBRE', c: [5.52, 2.47], kind: 'coffee', n: 7 },
  { name: 'TOPES', c: [3.4, 1.4], kind: 'coffee', n: 7 },
  { name: 'PUERTO DEL GOLFO', c: [4.98, 2.2], kind: 'fishing', n: 12 },
  { name: 'CAIMANERA', c: [7.36, 2.33], kind: 'fishing', n: 12 },
  { name: 'LA CIÉNAGA', c: [1.65, 2.08], kind: 'fishing', n: 6 },
  { name: 'BATEY ORIENTE', c: [5.78, 1.6], kind: 'batey', n: 12 },
];

// ---------------------------------------------------------------- the map: places, regions, waters
// [name, km, icon, category, on the minimap?]. Categories: red landmark · gold history · teal nature · blue transport · grey industry · olive military.
export const MARKS = [
  // Havana
  ['El Capitolio', [-0.13, 0.17], 'dome', 'red'], ['Castillo del Morro', [-0.01, -0.2], 'fort', 'red'], ['Fortaleza de La Cabaña', [0.13, -0.18], 'fort', 'red'],
  ['Malecón', [-0.3, -0.06], 'wave', 'teal'], ['Hotel Nacional', [-0.56, 0.02], 'tower', 'red'], ['Habana Libre · FOCSA', [-0.67, 0.12], 'towers', 'gold'],
  ['Plaza de la Revolución', [-0.82, 0.7], 'obelisk', 'red'], ['Estación Central', [0.15, 0.72], 'train', 'blue'], ['Puerto de La Habana', [0.56, 0.42], 'anchor', 'blue'],
  ['Aeropuerto José Martí', [-0.35, 1.74], 'plane', 'blue'], ['Estadio Latinoamericano', [0.42, 0.96], 'baseball', 'gold'],
  ['Refinería y astilleros de Regla', [0.98, 0.62], 'factory', 'grey', false], ['Patio de carga', [0.85, 0.92], 'train', 'grey', false],
  ['Ciudad Militar Columbia', [-1.97, 1.74], 'barracks', 'olive', false], ['Aeródromo Militar San Julián', [-1.9, 1.88], 'plane', 'olive', false],
  ['Textilera del Sur', [-1.32, 1.64], 'factory', 'grey', false], ['Planta potabilizadora', [0.2, 1.32], 'water', 'grey', false], ['Torre de Radio Rebelde', [-0.75, 1.3], 'radio', 'olive', false],
  // the west
  ['Valle de los Mogotes', [-2.88, 1.04], 'leaf', 'teal'], ['Gran Caverna de los Mogotes', [-3.15, 0.95], 'cave', 'teal'], ['Vegas finas · casas de tabaco', [-3.05, 1.72], 'barn', 'gold'],
  ['Fábrica de Tabacos La Fortuna', [-3.62, 1.42], 'factory', 'gold'], ['Faro de Punta Negra', [-3.9, -0.6], 'lighthouse', 'gold'], ['Faro del Cabo Rojo', [-4.73, 1.84], 'lighthouse', 'gold'],
  ['Estación de radar', [-3.2, 0.39], 'radar', 'olive', false], ['Salto del Rosal', [-3.47, 0.52], 'waterfall', 'teal'], ['Cementos del Rosal', [-2.66, 0.46], 'factory', 'grey', false],
  ['Central Térmica del Rosal', [-2.488, 0.215], 'power', 'grey', false], ['Base naval del Rosal', [-2.72, 0.06], 'anchor', 'olive', false], ['Pueblo Viejo (abandonado)', [-4.22, 1.66], 'ruin', 'gold'],
  ['Cayo de la Vigía', [-3.3, -0.66], 'palm', 'teal'], ['Estación de San Andrés (1861)', [-2.6, 1.72], 'train', 'gold'], ['Isla del Tesoro · Presidio', [-1.38, 3.66], 'prison', 'gold'],
  ['Cantera de mármol', [-0.95, 3.45], 'mine', 'grey', false], ['Poza Azul', [-3.42, 0.6], 'swim', 'teal'],
  // the middle
  ['Puente del Cañón', [1.62, -0.13], 'bridge', 'gold'], ['Central Azucarero Amistad', [1.85, 0.86], 'mill', 'gold'], ['Central del Norte · tren eléctrico', [1.25, 0.06], 'train', 'gold'],
  ['Castillo de San Carlos', [2.05, -0.14], 'fort', 'gold'], ['Cuevas del Severino', [2.3, 0.62], 'cave', 'teal'], ['Ronera Santa Cruz (1878)', [3.3, -0.03], 'rum', 'gold'],
  ['Playa Azul', [3.55, -0.62], 'umbrella', 'teal'], ['Faro de la Punta', [3.92, -0.86], 'lighthouse', 'gold'], ['Cayos del Norte', [4.9, -0.47], 'flamingo', 'teal'],
  ['Ciénaga del Sur · cocodrilos', [1.72, 2.16], 'croc', 'teal'], ['Playa Honda', [2.68, 2.1], 'star', 'teal'], ['Depósito de acopio', [2.55, 0.97], 'silo', 'grey', false],
  ['Campo de entrenamiento', [0.75, 1.5], 'barracks', 'olive', false],
  // Trinidad
  ['Trinidad · Plaza Mayor', [3.66, 1.84], 'church', 'red'], ['Valle de los Ingenios', [4.25, 1.64], 'mill', 'gold'], ['Torre de los Ingenios', [4.3, 1.6], 'tower', 'gold'],
  ['Hacienda Guachinango', [4.12, 1.66], 'estate', 'gold'], ['Península de Ancón', [3.22, 2.4], 'umbrella', 'teal'], ['Aeropuerto de Trinidad', [4.5, 2.0], 'plane', 'blue'],
  ['Presa de San Juan · hidroeléctrica', [2.92, 1.15], 'dam', 'teal'], ['Salto del Caburní', [3.38, 1.58], 'waterfall', 'teal'], ['Puente de Hierro', [4.075, 1.49], 'bridge', 'gold'],
  ['Central Trinidad (ruinas)', [4.42, 1.76], 'ruin', 'gold'],
  // the east
  ['Pico Real · 224 m', [5.55, 2.66], 'peak', 'teal'], ['Faro del Cabo', [4.78, 2.86], 'lighthouse', 'gold'], ['Beneficio de café La Cumbre', [5.52, 2.47], 'coffee', 'gold'],
  ['Salto de la Maestra', [5.78, 2.5], 'waterfall', 'teal'], ['Central Oriente', [5.9, 1.58], 'mill', 'grey', false], ['Ermita del Campo', [5.18, 1.0], 'church', 'gold'],
  ['Hato ganadero La Ermita', [5.3, 1.12], 'hat', 'gold'], ['Planta de Níquel Punta Roja', [6.82, 0.54], 'nickel', 'grey'], ['Mina a cielo abierto', [6.95, 0.72], 'mine', 'grey', false],
  ['Puerto Grande · azúcar', [6.04, 0.68], 'anchor', 'blue', false], ['El Yunque', [8.02, 1.18], 'mesa', 'teal'], ['La Farola', [8.12, 1.58], 'road', 'teal'],
  ['Faro de Punta del Este', [8.88, 1.3], 'lighthouse', 'red'], ['Puerto Escondido', [8.4, 1.0], 'palm', 'teal'], ['Puesto de observación costera', [8.77, 0.46], 'radar', 'olive', false],
  // Santiago
  ['Castillo del Morro de Santiago', [6.49, 2.95], 'fort', 'red'], ['Puerto de Santiago', [6.6, 2.6], 'anchor', 'blue'], ['Parque Céspedes', [6.8, 2.5], 'plaza', 'red'],
  ['Cementerio de Santa Ifigenia', [6.5, 2.22], 'cemetery', 'gold'], ['Cuartel Moncada', [7.03, 2.58], 'barracks', 'red'], ['Aeropuerto de Santiago', [6.78, 2.8], 'plane', 'blue'],
  ['Santuario del Cobre', [6.33, 2.17], 'basilica', 'gold'], ['Gran Piedra', [7.15, 2.5], 'boulder', 'teal'], ['Cafetal La Francesa', [7.24, 2.42], 'estate', 'gold'],
  ['Base naval de la bahía', [7.52, 2.72], 'anchor', 'olive'], ['Central Térmica de Santiago', [6.22, 2.78], 'power', 'grey', false], ['Estación de Santiago', [6.6, 2.33], 'train', 'blue', false],
];
// Regions: the HUD names the nearest within 1.3 km; the map writes them in spaced capitals.
export const REGIONS = [
  ['SIERRA DEL ROSAL', [-3.0, 0.5]], ['VALLE DE LOS MOGOTES', [-2.88, 1.0]], ['VEGAS DE VUELTA ABAJO', [-3.1, 1.66]], ['PENÍNSULA DEL CABO ROJO', [-4.4, 1.76]],
  ['LLANURA DEL SUR', [-2.5, 2.45]], ['COSTA DEL ROSAL', [-3.5, -0.3]], ['ISLA DEL TESORO', [-1.0, 3.6]], ['CINTURÓN DE LA HABANA', [0.25, 1.35]],
  ['LLANURA AZUCARERA', [1.5, 0.95]], ['LOMAS DEL NORTE', [1.6, 0.15]], ['PENÍNSULA DE PLAYA AZUL', [3.5, -0.55]], ['CIÉNAGA DEL SUR', [1.75, 2.35]],
  ['SIERRA DE SAN JUAN', [3.15, 1.35]], ['VALLE DE LOS INGENIOS', [4.25, 1.65]], ['PENÍNSULA DE ANCÓN', [3.25, 2.35]], ['LLANOS DEL CENTRO', [5.1, 0.95]],
  ['VALLE DEL RÍO GRANDE', [5.5, 2.0]], ['SIERRA MAESTRA', [5.55, 2.72]], ['CUCHILLAS DEL NORTE', [6.9, 1.0]], ['COSTA DEL NÍQUEL', [6.8, 0.42]],
  ['COSTA SECA', [7.6, 2.4]], ['PENÍNSULA DEL FARO', [8.4, 1.3]], ['CAYOS DEL NORTE', [4.9, -0.45]], ['SAN CARLOS', [2.3, 0.45]],
];
// Water names for the map: [text, km, size].
export const WATERS = [
  ['STRAITS OF FLORIDA', [-0.4, -0.85], 1], ['ATLANTIC OCEAN', [7.6, -0.2], 1], ['CARIBBEAN SEA', [3.0, 3.75], 1], ['WINDWARD PASSAGE', [8.45, 2.75], 0.8],
  ['YUCATÁN CHANNEL', [-4.55, 0.5], 0.7], ['GOLFO DEL SUR', [0.15, 2.55], 0.8], ['GOLFO DE LAS GARZAS', [4.45, 2.52], 0.7], ['BAHÍA DE LOS TIBURONES', [2.53, 1.95], 0.45],
  ['BAHÍA DE SAN CARLOS', [2.3, 0.08], 0.45], ['BAHÍA GRANDE', [6.03, 0.38], 0.5], ['BAHÍA DEL ROSAL', [-2.65, 0.15], 0.42], ['BAHÍA DEL PRÍNCIPE', [7.42, 2.62], 0.42],
  ['ENSENADA DEL CABO', [-3.75, 2.45], 0.5],
];
// The three cities, for the map's big labels.
export const CITIES = [['LA HABANA', [-0.6, -0.42], 1.25], ['TRINIDAD', [3.68, 2.28], 0.85], ['SANTIAGO DE CUBA', [6.85, 3.16], 0.85]];

// ---------------------------------------------------------------- shared geometry
/** Catmull-Rom spline through the points, about `step` units between samples. */
export function spline(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t, f = (a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[pts.length - 1].slice()); return out;
}
