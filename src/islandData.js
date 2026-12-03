// The island of Isla Roja: Cuba shrunk Leonida-style. Data is in concept kilometres (x east, z south, with the east half
// compressed by 0.86 like the map art) and turned into game metres by K(). One metre in the game is one metre on the ground
// here: the island is 11.4 km long and the old Havana map sits exactly where the Malecón and the bay are on it.
export const SCALE = 1000 / 190;           // metres per pixel of the baked map images
export const OX = -3940, OZ = -1386;       // game metres of pixel (0, 0)
export const GW = 2170, GH = 855;          // size of the baked images
export const SEA = -0.6;                   // sea level, as in the Havana map
export const HM = 140;                     // metres of height per unit of baked elevation
export const EMAX = 1.6;                   // elevation that a full white height pixel stands for

const tx = (kx) => (kx <= 4.3 ? kx : 4.3 + (kx - 4.3) * 0.86);
/** Concept km → game metres. */
export const K = (kx, kz) => [tx(kx) * 1000 - 3440, kz * 1000 - 1186];
/** Game metres → pixel of the baked images. */
export const toPx = (x, z) => [(x - OX) / SCALE, (z - OZ) / SCALE];

// Ground that is levelled to the city's sea-level plane: [centre km, radii km, blend km]
export const FLAT = [
  { name: 'havana', c: [2.72, 1.62], r: [1.45, 0.97], blend: 0.4 }, // the whole city, Miramar to Luyanó (world.js)
  { name: 'habana-este', c: [4.15, 1.5], r: [0.42, 0.34], blend: 0.3 },
  { name: 'trinidad', c: [7.0, 2.75], r: [0.52, 0.4], blend: 0.3 },
  { name: 'santiago', c: [10.05, 3.28], r: [0.6, 0.42], blend: 0.3 },
  { name: 'airport', c: [3.05, 2.64], r: [0.5, 0.2], blend: 0.25 },
  { name: 'varadero', c: [7.0, 0.55], r: [0.55, 0.14], blend: 0.2 },
];

// Roads in concept km, west to east where it matters. w = width in metres. The ends in Havana are tied to its street graph: the
// Autopista runs into the west end of the ring road, the Carretera Central and the Circuito Sur into its east end at Luyanó.
export const ROADS = [
  { id: 'central', name: 'CARRETERA CENTRAL', w: 11, pts: [[10.1, 3.18], [9.7, 2.8], [9.2, 2.4], [8.6, 2.15], [8.1, 2.3], [7.6, 2.62], [7.0, 2.68], [6.6, 2.4], [6.1, 2.1], [5.5, 1.85], [4.9, 1.72], [4.3, 1.92], [3.9, 2.1], [3.62, 2.07], [3.468, 2.037]] },
  { id: 'autopista', name: 'AUTOPISTA NACIONAL', w: 18, pts: [[0.28, 2.2], [0.6, 1.9], [0.95, 1.68], [1.22, 1.6], [1.41, 1.648]] },
  { id: 'viablanca', name: 'VÍA BLANCA', w: 16, pts: [[3.44, 1.03], [3.56, 1.02], [3.72, 0.99], [3.95, 1.02], [4.6, 1.04], [5.3, 0.98], [5.95, 0.96], [6.2, 1.2], [6.5, 0.98], [6.85, 0.68], [7.25, 0.45]] },
  { id: 'sur', name: 'CIRCUITO SUR', w: 11, pts: [[7.0, 2.75], [6.6, 2.85], [6.0, 3.0], [5.4, 3.18], [4.8, 3.15], [4.36, 3.18], [4.1, 2.9], [3.8, 2.5], [3.6, 2.22], [3.5, 2.1], [3.468, 2.037]] },
  { id: 'farola', name: 'LA FAROLA', w: 9, pts: [[10.1, 3.18], [10.5, 3.34], [11.0, 3.24], [11.3, 3.08], [11.36, 2.95], [11.44, 2.86], [11.5, 2.76]] },
  { id: 'east', name: 'CARRETERA ORIENTAL', w: 9, pts: [[8.6, 2.15], [9.3, 2.0], [9.9, 1.98], [10.5, 2.1]] },
  // the harbour tunnel from La Punta under the channel to La Cabaña (drawn as a causeway), in game metres
  { id: 'tunel', name: 'TÚNEL DE LA BAHÍA', w: 14, m: true, deck: 1.6, pts: [[-104, -128], [-56, -148], [0, -156]] },
];
export const DIRT = [[[9.7, 3.28], [9.4, 3.38], [9.05, 3.42]], [[7.0, 2.68], [7.12, 2.45], [7.15, 2.25]], [[1.3, 1.52], [1.2, 1.78], [1.1, 1.9]]];
export const RAIL = [[3.95, 1.12], [4.6, 1.09], [5.3, 1.03], [5.95, 1.0], [6.2, 1.22]];

// Places that make Cuba Cuba: [name, km position, icon, category (red landmark · gold history · teal nature), priority]
export const MARKS = [
  ['El Capitolio', [3.0, 1.37], 'dome', 'red'], ['Castillo del Morro', [3.43, 0.99], 'fort', 'red'], ['Cristo de La Habana', [3.58, 1.02], 'statue', 'red'], ['Malecón', [2.6, 1.1], 'wave', 'teal'],
  ['Hotel Nacional', [2.3, 1.15], 'tower', 'red'], ['Habana Libre · FOCSA', [2.42, 1.34], 'towers', 'red'], ['Plaza de la Revolución', [2.3, 1.9], 'obelisk', 'red'], ['Estadio Latinoamericano', [2.96, 1.97], 'baseball', 'gold'],
  ['Aeropuerto José Martí', [3.05, 2.64], 'plane', 'gold'], ['Hershey · electric train', [5.12, 1.12], 'mill', 'gold'], ['Puente de Bacunayagua', [5.95, 0.92], 'bridge', 'gold'], ['Varadero · Xanadú', [7.0, 0.56], 'umbrella', 'teal'],
  ['Ciénaga de Zapata', [4.95, 3.0], 'croc', 'teal'], ['Playa Girón', [4.27, 3.24], 'star', 'red'], ['Valle de Viñales', [1.2, 1.9], 'leaf', 'teal'], ['Presidio Modelo', [2.45, 3.68], 'prison', 'gold'],
  ['Trinidad · Plaza Mayor', [7.0, 2.72], 'church', 'red'], ['Torre Iznaga', [7.42, 2.52], 'lighthouse', 'gold'], ['Pico Turquino', [8.75, 3.4], 'peak', 'teal'], ['Desembarco del Granma', [8.15, 3.52], 'yacht', 'gold'],
  ['Cuartel Moncada', [10.02, 3.22], 'barracks', 'red'], ['Morro de Santiago', [10.12, 3.5], 'fort', 'red'], ['Basílica del Cobre', [9.62, 3.1], 'basilica', 'gold'], ['Gran Piedra', [10.5, 3.33], 'boulder', 'teal'],
  ['Guantánamo Bay', [10.98, 3.46], 'anchor', 'gold'], ['El Yunque · La Farola', [11.36, 2.8], 'mesa', 'teal'], ['Cayo Coco', [8.9, 1.0], 'flamingo', 'teal'], ['Camagüey cattle country', [8.85, 2.42], 'hat', 'gold'],
];
export const REGIONS = [
  ['SIERRA GUANIGUANICO', [1.45, 2.42]], ['ESCAMBRAY', [6.7, 1.7]], ['SIERRA DE CUBITAS', [8.55, 1.46]], ['SIERRA MAESTRA', [8.3, 3.0]], ['BARACOA RANGE', [10.8, 2.97]],
  ['ZAPATA SWAMP', [5.15, 2.74]], ['SUGAR PLAINS', [4.7, 1.55]], ['CATTLE PLAINS', [9.1, 2.68]], ['TOBACCO VALLEY', [1.62, 1.6]],
];
