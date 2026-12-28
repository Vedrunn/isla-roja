// The 1972 island map (newmap/): what the game knows about it besides its ground, roads and houses. Positions are given as pixels
// of the drawing it was traced from (newmap/source/reference.webp, 1672 x 941) and turned into game metres here; the map (atlas.js)
// and the HUD read the same names islandData.js gave them for the old island, so they draw this one instead.
// One pixel of the drawing is SCALE metres; its middle is the world's origin.

export const SCALE = 3550 / 1640;                 // metres per pixel of the drawing (and per sample of the baked heights): newmap/tools/world.py M_PER_PX
export const GW = 1672, GH = 941;                   // the drawing's size, and the height grid's
export const OX = -(GW / 2) * SCALE;                // game metres of pixel (0, 0)
export const OZ = -(GH / 2) * SCALE;
export const SEA = 0;                               // sea level: the heights were baked against it
export const HM = 140, EMAX = 0.8;                  // (the map's colour ramp: about 110 m at the top, the summit of Monte Verde)
export const DATA = 'newmap/data/';                 // where the baked terrain, roads and houses are

/** A pixel of the drawing in game metres. */
export const PX = (px, py) => [px * SCALE + OX, py * SCALE + OZ];
/** The same point in kilometres (what K() and the map's marks take). */
const KM = (px, py) => PX(px, py).map((v) => v / 1000);
/** Kilometres to metres (the old island's marks were given in km; the map code still calls this). */
export const K = (kx, kz) => [kx * 1000, kz * 1000];

// the quarters of the city, at their names on the drawing
export const DISTRICTS = [
  ['CENTRO', 803, 385], ['VEDADO', 418, 347], ['MIRAMAR', 299, 478], ['PLAYA DEL ESTE', 352, 617], ['LA VÍBORA', 790, 672],
  ['CERRO', 1141, 664], ['EL MORRO', 1116, 457], ['ZONA INDUSTRIAL', 1478, 320], ['AEROPUERTO', 1246, 115], ['MONTE VERDE', 615, 152],
].map(([name, px, py]) => ({ name, p: PX(px, py) }));

// the places the map marks with a symbol: [name, [km x, km z], icon, colour, on the minimap too]
export const MARKS = [
  ['Castillo del Morro', KM(1125, 405), 'fort', 'red'],
  ['Torre de Radio Monte Verde', KM(815, 58), 'radio', 'grey'],
  ['Puerto de La Habana', KM(1500, 505), 'anchor', 'blue'],
  ['Playa del Este', KM(250, 640), 'umbrella', 'teal'],
  ['Puente de la Bahía', KM(1172, 324), 'bridge', 'gold', false],
  ['Monumento · Plaza Central', KM(800, 430), 'obelisk', 'red'],
  ['Catedral', KM(760, 322), 'church', 'red', false],
];
export const AIRPORTS = [];   // the airport is built and drawn by nmlandmarks.js (its runway goes where the baked ground is levelled)
export const REGIONS = [];    // the HUD names the nearest quarter instead
export const WATERS = [['BAHÍA DE LA HABANA', KM(1260, 430), 0.8], ['ESTRECHO DE LA FLORIDA', KM(860, -20), 1.1], ['MAR CARIBE', KM(700, 925), 1.1]];
export const CITIES = [['LA HABANA', KM(140, 250), 1.1]];

// Where the game's places go (pixels of the drawing): each is moved to clear, level ground next to a street near its spot.
export const SITES = {
  hospital: [505, 295],     // Vedado
  gunshop: [665, 470],      // west Centro
  safe: [935, 470],         // east Centro, by the harbour
  police: [687, 455],       // Centro, on the straightest level street of the old quarters: the police station (station.js)
  bank: [806, 392],         // La Habana Vieja: the Banco Nacional (bank.js), on a straight level street
  villa: [455, 395],        // Vedado: the villa from the Blender generator (villa.js)
  // the Almacenes del Puerto (hangars.js): the hangars' walled yard, in the middle of the Zona Industrial
  hangars: [1458, 336],
  // La Quinta (quinta.js): three in the Zona Industrial, among the ruins of its poor streets (the spots in order of preference; the
  // first three that find a flat lot in the zone, far enough apart, are taken)
  quintas: [[1478, 320], [1395, 262], [1560, 410], [1420, 360], [1610, 300], [1520, 450], [1450, 230], [1380, 420]],
};
// the green refuges (the safehouse is one too): the open plaza in Centro, a Vedado park, a La Víbora park
export const REFUGES = [['PLAZA CENTRAL', 800, 432], ['PARQUE DE VEDADO', 575, 330], ['PARQUE DE LA VÍBORA', 790, 610]];
// the places the missions go (world.js ANCHORS keeps the names the missions use): each goes onto the nearest street
export const ANCHOR_PX = {
  safe: SITES.safe, capitolio: [921, 475], catedral: [760, 330], plazaVieja: [760, 500], plazaArmas: [880, 300],
  malecon1: [175, 440], malecon0: [235, 655], punta: [1100, 470], fraternidad: [575, 335], chinatown: [790, 640],
  neptuno: [440, 440], muelle: [1450, 455], almacen: [1440, 430], ferry: [1500, 470], parqueCentral: [946, 400],
};
// the names on the map for the mission places, so the briefing's words can be found
export const ANCHOR_NAMES = {
  catedral: 'CATEDRAL', plazaVieja: 'PLAZA VIEJA', plazaArmas: 'PLAZA DE ARMAS', fraternidad: 'PARQUE DE LA FRATERNIDAD', chinatown: 'BARRIO CHINO',
  neptuno: 'CALLE NEPTUNO', malecon1: 'MALECÓN', almacen: 'ALMACENES DEL PUERTO', ferry: 'TERMINAL DE FERRIS',
};

// street names, handed out to the longest roads first
export const MAIN_NAMES = ['AVENIDA DE LOS PRESIDENTES', 'CALZADA DEL CERRO', 'AVENIDA DEL PUERTO', 'CALZADA DE LA VÍBORA', 'AVENIDA DE MIRAMAR', 'MALECÓN',
  'AVENIDA DE LA BAHÍA', 'CALZADA DE MONTE VERDE', 'AVENIDA DEL AEROPUERTO', 'CALZADA DE LUYANÓ', 'AVENIDA REINA', 'CALZADA DE INFANTA',
  'AVENIDA SALVADOR ALLENDE', 'CALZADA DE 10 DE OCTUBRE', 'AVENIDA DE ACOSTA', 'CALZADA DE GUANABACOA', 'AVENIDA RANCHO BOYEROS', 'AVENIDA 26'];
export const SIDE_NAMES = ['CALLE NEPTUNO', 'CALLE SAN LÁZARO', 'CALLE OBISPO', 'CALLE O\'REILLY', 'CALLE EMPEDRADO', 'CALLE CONCORDIA', 'CALLE VIRTUDES',
  'CALLE ÁNIMAS', 'CALLE TROCADERO', 'CALLE CONSULADO', 'CALLE INDUSTRIA', 'CALLE AMISTAD', 'CALLE ÁGUILA', 'CALLE GALIANO', 'CALLE BELASCOAÍN',
  'CALLE ESCOBAR', 'CALLE GERVASIO', 'CALLE LEALTAD', 'CALLE PERSEVERANCIA', 'CALLE CAMPANARIO', 'CALLE MANRIQUE', 'CALLE SAN NICOLÁS',
  'CALLE ZANJA', 'CALLE DRAGONES', 'CALLE SALUD', 'CALLE REINA', 'CALLE ESTRELLA', 'CALLE MALOJA', 'CALLE SITIOS', 'CALLE CARMEN',
  'CALLE LÍNEA', 'CALLE CALZADA', 'CALLE 23', 'CALLE 17', 'CALLE 12', 'CALLE PASEO', 'CALLE G', 'CALLE L', 'CALLE M', 'CALLE J',
  'CALLE MERCED', 'CALLE PAULA', 'CALLE LUZ', 'CALLE ACOSTA', 'CALLE JESÚS MARÍA', 'CALLE TENIENTE REY', 'CALLE MURALLA', 'CALLE SOL',
  'CALLE CUBA', 'CALLE HABANA', 'CALLE COMPOSTELA', 'CALLE AGUACATE', 'CALLE VILLEGAS', 'CALLE BERNAZA', 'CALLE MONSERRATE', 'CALLE ZULUETA',
  'CALLE PRADO', 'CALLE CÁRCEL', 'CALLE GENIOS', 'CALLE REFUGIO', 'CALLE COLÓN', 'CALLE BLANCO', 'CALLE CRESPO', 'CALLE HOSPITAL',
  'CALLE SANTO TOMÁS', 'CALLE PEDROSO', 'CALLE ARAMBURU', 'CALLE HORNOS', 'CALLE SANTA ROSA', 'CALLE CONDESA', 'CALLE PEÑALVER', 'CALLE FIGURAS'];
