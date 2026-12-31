// Isla Roja — game bootstrap, state machine and per-frame glue.
import * as THREE from 'three';
import { Input, IDLE, keyName } from './input.js';
import { store } from './prefs.js';
import { Grid, ANCHORS, circleContacts, lineOfSight, raycast } from './world.js';
import { lightWorld } from './lampfield.js';
import { loadWorld, buildWorld } from './nmworld.js';
import { loadCapitolio } from './nmcapitolio.js';
import { loadRoadTextures } from './roads.js';
import { loadSidewalkTextures } from './sidewalks.js';
import { loadStoneTextures } from './stone.js';
import { loadLampAssets } from './lamps.js';
import { loadVillaAssets } from './villa.js';
import { loadBuilding03 } from './building03.js';
import { loadQuinta } from './quinta.js';
import { loadVehicleModels } from './vehmodels.js';
import { loadInteriors, readyCabins } from './interiors.js';
import { loadClips } from './clips.js';
import { TankGun } from './tankfire.js';
import { loadGrassAssets, bakeLawn } from './grass.js';
import { loadGunAssets } from './gunmodels.js';
import { ground } from './ground.js';
import { Car, randomModel, MODELS } from './car.js';
import { stepVehicles } from './physics/vehicles.js';
import { ready, fetchEngines } from './physics/engines.js';
import { Occupants } from './physics/occupants.js';
import { Bodies, world as loose } from './physics/bodies.js';
import { around } from './physics/poles.js';
import { Breakables } from './physics/breakables.js';
import { CrashFx } from './physics/crashfx.js';
import { AIDriver, Pedestrians } from './ai.js';
import { AIWorld } from './ai/world.js';
import { Signals } from './ai/signals.js';
import { AIDebug } from './ai/debug.js';
import { Police } from './police.js';
import { stationGuards } from './station.js';
import { gunsmith } from './armeria.js';
import { WantedHud } from './wantedhud.js';
import { TRAFFIC } from './wantedconfig.js';
import { Player, carPush } from './player.js';
import { Traverse } from './traverse.js';
import { CameraRig } from './camera.js';
import { MissionRunner, MISSIONS, FAILS, PASSAGE } from './missions.js';
import { HUD } from './hud.js';
import { Sound, preloadSounds } from './audio.js';
import { Bank } from './bank.js';
import { Radio } from './radio.js';
import { SAFEHOUSE } from './config.js';
import { dist, ROMAN, clamp, angleWrap } from './util.js';
import { Combat } from './combat.js';
import { Cheats } from './cheats.js';
import { Ejected } from './ejected.js';
import { Riders } from './riders.js';
import { DriveBy } from './driveby.js';
import { Doors } from './cardoors.js';
import { Fx, surface } from './fx.js';
import { CarFire } from './carfire.js';
import { performs, spot } from './calvinacts.js';
import { clip } from './clips.js';
import { Deaths, ridePose, now, drivePose, CAR_OUT_Q, CAR_IN_Q } from './deaths.js';
import { ScreenFx } from './screenfx.js';
import { Wanted } from './wanted.js';
import { Response } from './response.js';
import { burnOut } from './wreck.js';
import { loadCrash, primeAhead, updateDamage, onGlass, damageStats } from './cardamage.js';
import { Aircraft } from './aircraft.js';
import { Pins } from './pins.js';
import { Places, START_CASH } from './places.js';
import { Graphics } from './graphics.js';
import { BG_FPS } from './perfmode.js';
import { Hideouts, HIDEOUTS } from './hideouts.js';
import { DayNight, START_HOUR } from './daynight.js';
import { installHudStyle } from './hudstyle.js';
import { installUiStyle } from './uistyles.js';
import { Navigator } from './route.js';
import { Settings } from './settings.js';
import { SettingsMenu } from './settingsmenu.js';
import { Cues } from './cues.js';
import { warmGunImages } from './gunicons.js';
import { progress, finish } from './loading.js';
import { lighthouseLoaded } from './lighthouse.js';
import { view, park, unpark, showIf } from './viewcull.js';
import { freezeStatics } from './statics.js';
import { weldShadows } from './shadowweld.js';
import { TitleMenu } from './title/menu.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'islaRoja.v1';
const CROWD = { low: 45, medium: 90, high: 140 };
/** The name of the key (or pad button, if the pad is in use) an action is bound to, for prompts and hints. */
const kn = (id) => { const b = Input.binding(id); return keyName(Input.padActive && b?.pad ? b.pad : b?.keys[0] || b?.keys[1] || b?.pad); };

await progress(0.03, 'Setting the type');
await Promise.race([Promise.all([document.fonts.load('700 30px Oswald'), document.fonts.load('20px "Special Elite"')]), new Promise((r) => setTimeout(r, 2500))]);
await progress(0.06, 'Lighting the lamps');

// ---------------------------------------------------------------- renderer & scene
const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: false, powerPreference: 'high-performance' }); // the post chain does the anti-aliasing (SMAA, or MSAA on its own target)
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#e6c79a');
scene.fog = new THREE.Fog('#e6c79a', 90, 430);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.25, 3500);
const hemi = new THREE.HemisphereLight('#fff1d6', '#6b5a48', 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffd7a0', 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 400 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); window.G?.gfx?.resize(); }); // (window.G: a resize during loading came before G existed)

// ---------------------------------------------------------------- game object
const grid = new Grid(16);
await progress(0.08, 'Surveying the island');
const [mapData] = await Promise.all([loadWorld(), loadRoadTextures(), loadSidewalkTextures(), loadStoneTextures(), loadLampAssets(), loadGrassAssets(), loadGunAssets(), loadVillaAssets(), loadBuilding03(), loadQuinta(), loadCapitolio(), loadVehicleModels(), loadInteriors(), loadClips()]); // La Habana 1972 (newmap/data): the baked ground, the traced roads, the houses
await progress(0.3, 'Drawing the streets of Havana');
const havana = buildWorld(scene, grid, mapData); // ground, sea, roads, houses, landmarks, the street graph and the places the missions go (nmworld.js)
const { city, island, graph } = havana;
bakeLawn(renderer); // the lawn's ground, rendered from the grass scan's clumps (grass.js)
await progress(0.8, 'Raising the landmarks');
{ // the safehouse: the taxi waits in the street, you start on the pavement at its green door
  const [ax, az, h] = ANCHORS.safe, s = havana.sites.safe;
  const door = s ? [s.cx + (s.hd + 1.6) * s.s, s.cz + (s.hd + 1.6) * s.c] : [ax - Math.cos(h) * 2.8, az + Math.sin(h) * 2.8];
  Object.assign(SAFEHOUSE, { carX: ax, carZ: az, carH: h, x: door[0], z: door[1] });
}
const G = {
  scene, grid, city, graph, island, input: Input,
  cars: [], ais: [], state: 'title',
  police: new Police(), rig: new CameraRig(camera), sound: new Sound(),
  save: loadSave(),
};
await progress(0.84, 'Hiring the extras');
G.player = new Player(scene); G.player.traverse = new Traverse(G);   // (over walls and up on things: traverse.js)
G.places = new Places(G); // the hospital and the gun shop add their buildings to the city and to the map
G.pins = new Pins(G);     // and their pins (and El Capitolio's), on the maps and floating over the places themselves (pins.js)
G.props = new Breakables(G, scene); surface.sidewalks = city.sidewalks; surface.drawn = city.drawn || null; surface.stair = city.stairAt || null; G.props.plant(city.streetLamps.lamps || []); G.props.load().catch((e) => console.warn('street furniture', e));   // bins, crates, drums, hydrants, benches (physics/breakables.js)
lightWorld(scene); // every street lamp in sight lights the world's own surfaces at night (lampfield.js)
G.aiw = new AIWorld(G);  // the streets, the rules of the road and the news, which every driver, passer-by and policeman goes by (ai/world.js)
G.signals = new Signals(scene); G.aidebug = new AIDebug(G);   // indicators and brake lights; what the AI thinks (F9)
G.peds = new Pedestrians(scene, city.walks, grid, CROWD.medium, G.aiw); // people on the sidewalks of every Havana district (crowd density is no setting: always Medium)
await progress(0.88, 'Printing the maps');
G.hud = new HUD(city, island);
G.radio = new Radio(G); // the car radio (radio.js)
G.nav = new Navigator(G); G.hud.nav = G.nav; // the player's map marks and the routes to them
G.passage = PASSAGE;
G.missions = new MissionRunner(G);
G.combat = new Combat(G, camera);
G.cheats = new Cheats(G);   // typed words: "poopy" is God Mode (cheats.js)
surface.sidewalks = city.sidewalks; surface.drawn = city.drawn || null; surface.stair = city.stairAt || null;
G.fx = new Fx(G);               // smoke, blood and skid marks (fx.js)
G.bodies = loose.bodies = new Bodies(scene, 70); G.bodies.grid = around.grid = grid;   // loose things: panels and wheels off cars, broken street furniture (physics/bodies.js)
G.crashfx = new CrashFx(G);     // sparks, dust, steam and clatter where things meet (physics/crashfx.js)
G.carfire = new CarFire(G, camera); // burning cars and fireballs, from flipbooks simulated in Blender (carfire.js)
city.streetLamps.sound = G.sound; city.streetLamps.fx = G.fx; // a flickering lamp's hum and tick, a knocked lamp's clang and sparks (lamps.js)
city.signs.sound = G.sound; city.signs.fx = G.fx;           // a road sign's ring when it is hit and its clatter when it goes over, with sparks (roadsigns.js)
if (city.life) city.life.game = G;                          // the clock for the candles, the player for the pigeons, the sound for the bells (civiclife.js)
G.deaths = new Deaths(G);       // the many ways to fall down (deaths.js)
G.screenfx = new ScreenFx(G);   // blood on the lens, the red pulse at low health (screenfx.js)
G.peds.crowd.deaths = G.deaths; G.peds.fx = G.fx; G.peds.crowd.view = view; G.view = view;
G.ejected = new Ejected(G); // drivers thrown out of the cars you take
G.occupants = new Occupants(G);   // who is hurt, dazed, thrown out or knocked down when cars crash (physics/occupants.js)
G.riders = new Riders(G);   // riders who come off their motorbikes (riders.js)
G.doors = new Doors(G);     // the driver's door swings open and shut (cardoors.js)
G.driveby = new DriveBy(G); // Calvin leaning out of a car window / turned round on a bike to shoot (driveby.js)
// refuges: the safehouse, the Plaza Central (beside its monument) and the parks of Vedado and La Víbora
HIDEOUTS.length = 0; HIDEOUTS.push({ x: SAFEHOUSE.x, z: SAFEHOUSE.z, name: 'SAFEHOUSE' });
for (const b of city.blocks) if (b.kind === 'park' || b.kind === 'plaza') HIDEOUTS.push({ x: Math.round(b.cx), z: Math.round(b.cz + (b.kind === 'plaza' ? 15 : 0)), name: b.name, park: true, up: b.name === 'PARQUE CENTRAL' ? 13 : b.name === 'PARQUE DE VEDADO' ? 10.5 : 7.5 });   // (up: the sign over the glorieta's roof, over Martí)
G.hideouts = new Hideouts(G); G.hideouts.list = HIDEOUTS;
G.wanted = new Wanted(G);      // the stars, the crimes behind them and what the police know (wanted.js; every number: wantedconfig.js)
G.stars = new WantedHud(G);    // and how they are shown (wantedhud.js)
G.response = new Response(G);
G.tank = new TankGun(G, camera);   // the AMX-30's 105 mm gun: left click while you drive one (tankfire.js)
G.aircraft = new Aircraft(G, city.helipads);   // the three helicopters on the airport's pads, which the player can fly (aircraft.js)
G.renderer = renderer; G.gfx = new Graphics(G, renderer, camera, sun, scene);
G.clock = new DayNight(G, { scene, sun, hemi, renderer, city, camera }); // the 24-hour clock, the sun and moon, the night
G.cues = new Cues(G);         // the visual sound cues (accessibility)
G.bank = new Bank(G, { kn, writeSave: () => writeSave() }); // the Banco Nacional: its people, its vault and the robbery (bank.js, heist.js)
G.settings = new Settings(G); // every setting, pushed into the system it belongs to (settings.js; the values are kept by prefs.js)
G.menu = new SettingsMenu(G); // the settings screen (settingsmenu.js)
installHudStyle(); // the quiet HUD look (hudstyle.js)
await progress(0.94, 'Parking the cars');
G.playerCar = new Car(scene, { x: SAFEHOUSE.carX, z: SAFEHOUSE.carZ, heading: SAFEHOUSE.carH, model: 'taxi' });
G.manual = true;
G.playerCar.owned = true;
G.cars.push(G.playerCar);
// A muscle car and a red convertible parked just up the street from the safehouse.
for (const [model, back, colors] of [['muscle', 11.5, ['#e8601c', '#141414']], ['cabrio', 22, ['#c8102e', '#f4ecdc']]]) {
  G.cars.push(new Car(scene, { x: SAFEHOUSE.carX - Math.sin(SAFEHOUSE.carH) * back, z: SAFEHOUSE.carZ - Math.cos(SAFEHOUSE.carH) * back, heading: SAFEHOUSE.carH, model, colors }));
}

// The army's vehicles on the airport apron beside the helicopter pads, and in El Morro's tank park and motor pool: tanks and Kaiser Jeeps, yours to take (F)
for (const v of city.airportVehicles || []) { const c = new Car(scene, { x: v.x, z: v.z, heading: v.heading, model: v.model }); c.owned = true; G.cars.push(c); }
// In the corner of each Quinta's yard (quinta.js): a pale blue '57 sedan that burned out long ago (wreck.js), charred, on burst tyres, its
// door hanging open. Cold: no fire, no smoke, no glow (`cold`: fx.js, carfire.js and response.js pass it by).
for (const q of city.sites?.quintas || []) for (const [x, z, heading] of q.wrecks || []) {
  const c = new Car(scene, { x, z, heading, model: 'sedan', colors: ['#6f9fd1', '#f1ead8'] });
  c.health = 0; c.burned = true; c.cold = true;
  burnOut(c, scene);
  c.wreck.age = 1e6; c.wreck.ember.value = 0; c.popV = 0; c.popY = 0;   // (no blast to lift it: it has stood here for years)
  if (c.door) { const d = c.door; d.target = d.max * 0.5; d.hold = Infinity; d.shut = false; G.doors.active.add(c); }
  G.cars.push(c);
}
// The patrol cars in the police station's yard (station.js): nobody in them
for (const v of city.sites?.station?.cars || []) G.cars.push(new Car(scene, { x: v.x, z: v.z, heading: v.heading, model: v.model }));
// In the hangars of the Almacenes del Puerto and their yard (hangars.js, hangar13.py): the game's own classics, parked where they were
// driven in through the doors (yours to take: F), and in the yard cars and a cargo truck burnt out long ago, cold, like the Quintas' one
for (const v of city.sites?.yard?.cars || []) {
  const c = new Car(scene, { x: v.x, z: v.z, heading: v.heading, model: v.model, colors: v.colors || null });
  if (v.state === 'wreck') {
    c.health = 0; c.burned = true; c.cold = true;
    burnOut(c, scene);
    c.wreck.age = 1e6; c.wreck.ember.value = 0; c.popV = 0; c.popY = 0;
  }
  G.cars.push(c);
}

function loadSave() { try { const s = { done: 0, pesos: 0, cash: START_CASH, ...JSON.parse(localStorage.getItem(SAVE_KEY)) }; s.cash = Math.round(s.cash) || 0; return s; } catch { return { done: 0, pesos: 0, cash: START_CASH }; } }
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch { /* private window: play on without saving */ } }
G.writeSave = writeSave;

G.playerPos = () => {
  const c = G.player.inCar, ac = G.aircraft?.pilot;
  if (ac) return { x: ac.x, z: ac.z, speed: Math.hypot(ac.vx, ac.vz), heading: ac.heading, vF: ac.vx * Math.sin(ac.heading) + ac.vz * Math.cos(ac.heading), y: ac.y };   // (flying a helicopter)
  return c ? { x: c.x, z: c.z, speed: c.speed, heading: c.heading, vF: c.vF } : { x: G.player.x, z: G.player.z, speed: Math.abs(G.player.speed), heading: G.player.heading, vF: G.player.speed };
};

G.spawnAI = ({ model = 'sedan', colors = null, cruise = 11, from, to, t = 0.5 }) => {
  const car = new Car(scene, { model, colors });
  const police = model === 'police';
  const ai = new AIDriver(car, G.graph, cruise);
  ai.placeOnEdge(from, to, t);
  G.cars.push(car); G.ais.push(ai);
  if (police) G.police.add(car, ai);
  return { car, ai };
};
G.removeAI = (car) => {
  car.remove(scene);
  G.cars = G.cars.filter((c) => c !== car);
  G.ais = G.ais.filter((a) => a.car !== car);
  G.police.remove(car);
};

/** Out of the player's sight: beside or behind the camera (outside its view by a margin), or with a building in the way. Police and the army are put where this holds. */
const _look = new THREE.Vector3();
function unseen(x, z) {
  const P = G.playerPos(), c = camera.position; camera.getWorldDirection(_look);
  const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz) || 1, f = Math.hypot(_look.x, _look.z) || 1;
  if ((_look.x * dx + _look.z * dz) / f / d < 0.15) return true;   // (more than 80 degrees off where the camera looks)
  return !lineOfSight(grid, x, z, P.x, P.z);
}
G.unseen = unseen;
/** Can somebody at (x, z), `y` metres up (null: standing there), see the player, who may be in the air himself? */
G.sightLine = (x, y, z, P) => raycast(grid, x, y ?? ground.y(x, z) + 1.6, z, P.x, P.y ?? ground.y(P.x, P.z) + 1.2, P.z) >= 0.97;
const nearEdges = [];
/** A street between min and max metres from the player, with no car on it; `hidden`: one the player cannot see (see unseen), so the ones sent after them come from round a corner. */
function randomEdgeNear(px, pz, min, max, hidden = false) {
  const E = G.graph.edgesNear(px, pz, min, max, nearEdges), N = G.graph.nodes; // (the city is too big to pick at random from all of it)
  if (!E.length) return null;
  for (let k = 0; k < (hidden ? 48 : 24); k++) {
    const [a, b] = E[Math.floor(Math.random() * E.length)];
    const mx = (N[a].x + N[b].x) / 2, mz = (N[a].z + N[b].z) / 2;
    if (!G.aiw.room(mx, mz)) continue;
    if (hidden && dist(mx, mz, G.playerPos().x, G.playerPos().z) < 90) continue;   // (the place it is looked for round may be where he was, not where he is)
    if (hidden && !(unseen(N[a].x, N[a].z) && unseen(mx, mz) && unseen(N[b].x, N[b].z))) continue;
    return Math.random() < 0.5 ? [a, b] : [b, a];
  }
  return null;
}
G.randomEdgeNear = randomEdgeNear;
function spawnTraffic(px, pz, min, max, police = false) {
  const e = randomEdgeNear(px, pz, police ? Math.max(min, 130) : min, police ? Math.min(max, 235) : max, police); if (!e) return;
  const r = G.spawnAI(police
    ? { model: 'police', cruise: 11, from: e[0], to: e[1] }
    : (() => { const model = randomModel(), big = MODELS[model].len > 6; return { model, cruise: big ? 7 + Math.random() * 2 : 9 + Math.random() * 4, from: e[0], to: e[1] }; })());
  r.car.traffic = true; r.ai.roll();
}

// Parked cars along the kerbs of the wide streets.
{
  const N = G.graph.nodes, wide = G.graph.edges.filter(([a, b]) => !N[a].rural && !N[b].rural && G.graph.width(a, b) >= 11 && G.graph.width(a, b) < 17);
  const PARK = ['sedan', 'coupe', 'cabrio', 'muscle', 'volga', 'chevy', 'roadster', 'chopper'];
  for (let i = 0, tries = 0; i < 48 && tries < 400; tries++) {
    let [a, b] = wide[(Math.random() * wide.length) | 0];
    if (Math.random() < 0.5) [a, b] = [b, a];
    const A = N[a], B = N[b], len = Math.hypot(B.x - A.x, B.z - A.z), dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
    const model = PARK[(Math.random() * PARK.length) | 0], s = MODELS[model], w = G.graph.width(a, b);
    const t = 12 + Math.random() * (len - 24), off = w / 2 - s.r - 0.02; // right against the kerb, clear of the traffic lane
    const x = A.x + dx * t - dz * off, z = A.z + dz * t + dx * off;
    if (G.cars.some((c) => dist(c.x, c.z, x, z) < 7)) continue;
    G.cars.push(new Car(scene, { x, z, heading: Math.atan2(dx, dz), model })); i++;
  }
}

/** The player's own car, unless it has burned out: a burnt-out wreck is never given back. It stays where it burned, and a new car of the same kind waits at the safehouse. */
function playerCar() {
  const old = G.playerCar;
  if (!old.burned && !old.wreck) return old;
  old.owned = false;
  const c = (G.playerCar = new Car(scene, { x: SAFEHOUSE.carX, z: SAFEHOUSE.carZ, heading: SAFEHOUSE.carH, model: old.model, colors: old.paint }));
  c.owned = true; G.cars.push(c);
  return c;
}
G.putInCar = (x, z, h) => {
  clearArea(x, z);
  const c = playerCar(); c.place(x, z, h); c.mend(); c.driver = 'player';
  if (!G.cars.includes(c)) G.cars.push(c);
  c.auto = gearbox(c); G.player.inCar = c; G.player.sync(); G.rig.snap({ heading: h, inCar: true });
};
/** The okokok cheat (cheats.js): an AMX-30 8 m ahead of the player, who is put at the wheel (not from a helicopter or while dying). */
G.giveTank = () => {
  const p = G.player; if (G.aircraft?.pilot || G.dying) return;
  const from = p.inCar ? { x: p.inCar.x, z: p.inCar.z, h: p.inCar.heading } : { x: p.x, z: p.z, h: p.heading || 0 };
  if (p.inCar) { p.inCar.driver = null; p.inCar.throttle = 0; p.inCar.auto = true; p.inCar = null; }
  const h = from.h, x = from.x + Math.sin(h) * 8, z = from.z + Math.cos(h) * 8;
  const c = new Car(scene, { x, z, heading: h, model: 'tank' }); c.owned = true; c.health = 100; c.driver = 'player'; G.cars.push(c);
  p.walk = null; c.auto = gearbox(c); p.inCar = c; p.sync(); G.rig.snap({ heading: h, inCar: true });
  G.hud.toast('TANK', 'An AMX-30: aim with the mouse, move the triangle with the mouse, the shell goes where it points, left click fires', false, true);
};
G.putOnFoot = (x, z, h) => {
  if (G.aircraft?.pilot) { G.aircraft.pilot = null; G.aircraft.el.style.display = 'none'; }
  G.tank?.clear();
  letGo(); clearArea(x, z); G.player.human.reset(); G.player.vx = G.player.vz = G.player.vy = G.player.y = G.player.crouch = 0; G.player.air = false;
  G.player.inCar = null; G.player.x = x; G.player.z = z; G.player.heading = h; G.player.sync();
  const c = playerCar(); c.place(SAFEHOUSE.carX, SAFEHOUSE.carZ, SAFEHOUSE.carH); c.mend(); c.driver = null;
  G.rig.snap({ heading: h, inCar: false });
};
/** Nobody is at the wheel of the car he was in (he woke up in the hospital, or was led away): it was still down as his, and went on hurting him from there for as long as it rolled. A wreck is cleared away like the others (recycleT). */
function letGo() {
  for (const c of G.cars) if (c.driver === 'player') { c.driver = null; c.throttle = 0; c.auto = true; c.gear = 1; if (c !== G.playerCar && (c.health <= 0 || c.overturned || c.rolling)) c.abandoned = true; }
}
/** The player and the camera are where they can be drawn. A number gone bad in either (a division by nothing somewhere) would stay in them for good: a white screen, a man who is not there. They start afresh from the last good place. */
const good = { x: 0, z: 0, h: 0 };
function sane(p) {
  const h = p.human, cam = G.gfx.camera, m = h.group.position, c = p.inCar; let s = p.x + p.z + p.heading + p.speed + (p.y || 0) + m.x + m.y + m.z + cam.position.x + cam.position.y + cam.position.z + cam.quaternion.w + cam.fov + G.rig.yaw + G.rig.pitch + h.w.move + h.motion.lift + (c ? c.x + c.z + c.heading + c.vx + c.vz + c.yaw : 0);
  for (let i = 0; i < 21; i++) { const q = h.list[i].quaternion; s += q.x + q.w; } if (Number.isFinite(s)) { good.x = c ? c.x : p.x; good.z = c ? c.z : p.z; good.h = c ? c.heading : p.heading; return; }
  G.mends = (G.mends || 0) + 1; console.warn('a number has gone bad: he starts afresh where he was', p.x, p.z, m, cam.position); if (c) c.place(good.x, good.z, good.h); const dead = !!G.dying && !G.dying.thrown;
  if (!dead) endDying(); else if (!c) { G.dying.death?.release(); h.reset(); G.dying.death = G.deaths.start(h, { x: good.x, z: good.z, heading: good.h, lethal: true, instant: true, info: { kind: 'bullet' } }); }   // (dead: he lies there. The fall he was in would hand the bad number back every frame)
  p.x = good.x; p.z = good.z; p.heading = good.h; p.y = p.vx = p.vy = p.vz = p.speed = 0; h.reset(); if (!Number.isFinite(G.rig.yaw + G.rig.pitch)) G.rig.yaw = G.rig.pitch = 0; cam.position.set(good.x, ground.y(good.x, good.z) + 3, good.z - 4); cam.quaternion.identity(); p.sync(); G.rig.snap({ heading: good.h, inCar: !!c });
}
function clearArea(x, z) { G.player.walk = null; G.player.speed = 0; if (G.dying?.board) endDying(); G.combat.reset(); G.police.reset(); G.ejected.clear(); G.riders.clear(); G.bodies.clear(); G.props.mend(); G.occupants.reset(); G.doors.reset(); G.response.reset(); for (const a of [...G.ais]) if (a.car.traffic && dist(a.car.x, a.car.z, x, z) < 25) G.removeAI(a.car); }

// ---------------------------------------------------------------- screens
function show(id, v) { $(id).classList.toggle('hidden', !v); }
function setState(s) {
  if (s === 'pause' && G.state === 'play') G.menu?.sfx('select'); // (the pause menu sounds like the main menu: settingsmenu.js sfx)
  G.state = s; document.body.dataset.state = s;   // (the interface hides what belongs to the street while a screen is up)
  for (const id of ['title', 'brief', 'result', 'pause', 'bigmap', 'ending', 'shop', 'settings']) show(id, id === s);
  G.hud.show(s === 'play' || s === 'bigmap');
  if (s !== 'play') G.radio?.pause();
  if (s !== 'play') G.releaseMouse?.();   // (pausing with P, or a shop, a briefing, the map: the mouse is needed for the screen, and was still captured)
}
G.setState = setState;
/** The settings screen opens from the main menu or the pause menu and goes back to whichever it came from. */
G.openSettings = (back) => { clearTimeout(G.settingsOutT); G.settingsBack = back; setState('settings'); G.menu.open(); };
/** Back to where it came from once the screen has faded out (a quarter of a second); the main menu's type fades back in over its scene. */
G.closeSettings = () => {
  if (!G.menu.isOpen) return;
  G.menu.close();
  const back = G.settingsBack || 'pause';
  clearTimeout(G.settingsOutT);
  G.settingsOutT = setTimeout(() => {
    if (G.state !== 'settings') return;
    setState(back);
    if (back === 'title') { const t = $('title'); t.classList.remove('t-return'); void t.offsetWidth; t.classList.add('t-return'); setTimeout(() => t.classList.remove('t-return'), 900); }
  }, G.menu.outMs);
};
/**
 * Capture the mouse (with raw input, if it is on and the browser has it; a browser that refuses the option gets a plain lock). The browser
 * will not hand the mouse back at once after the player has left it with Esc (and Esc itself is no click or key press that may ask for it), so
 * a request made too soon is held back until it can succeed, and one that is refused is tried again a few times: one click is enough.
 */
let lockTimer = 0, lockLostAt = -1e9, lockAsked = -1e9, lockPageExit = false;
const LOCK_COOLDOWN = 1300;   // ms after Esc during which a lock is refused
function requestLock(tries = 0) {
  lockTimer = 0;
  if (document.pointerLockElement || G.state !== 'play') return;
  lockAsked = performance.now();
  const c = $('game'), o = G.settings.lockOptions();
  const retry = () => { if (tries < 4 && G.state === 'play' && !document.pointerLockElement) lockTimer = setTimeout(() => requestLock(tries + 1), 400); };
  const plain = () => { try { c.requestPointerLock()?.catch?.(retry); } catch { retry(); } };
  if (!o) return plain();
  try { c.requestPointerLock(o)?.catch?.((e) => { if (e?.name === 'NotSupportedError') plain(); else retry(); }); } catch { plain(); }
}
G.lockMouse = () => {
  if (document.pointerLockElement || performance.now() - lockAsked < 120) return;   // (a click and a button's own handler both ask: once is enough)
  clearTimeout(lockTimer);
  const wait = Math.max(0, LOCK_COOLDOWN - (performance.now() - lockLostAt));
  if (wait > 0) lockTimer = setTimeout(requestLock, wait); else requestLock();
};
/** Give the mouse back (a menu is up): the pointer is shown again at once, and the browser lets the game take it again without a click. */
G.releaseMouse = () => { if (document.pointerLockElement) { lockPageExit = true; document.exitPointerLock?.(); } };
/** Which gearbox a car gets: its own, or the one the gearbox setting forces. */
function gearbox(c) { const t = store.get('transmission'); return t === 'auto' ? true : t === 'manual' ? false : !c.manualBox; }
function resume() { if (G.state === 'pause') G.menu?.sfx('back'); setState('play'); G.lockMouse(); }
// the pause menu's buttons: the main menu's hover, once for each button the mouse comes to
{ let over = null; $('pause').addEventListener('pointerover', (e) => { const b = e.target.closest('.mbtn'); if (b && b !== over) G.menu?.sfx('hover'); over = b; }); }
G.resume = resume;
function deleteSave() { localStorage.removeItem(SAVE_KEY); location.reload(); }
const LAB = new URLSearchParams(location.search).has('policelab') ? await import('./policelab.js') : null;   // (?policelab: the police test area)
function playGame(fresh) { G.sound.init(); startGame(fresh); LAB?.start(G); }
// the menu buttons (main menu, pause menu, settings); the same things the keys do
document.addEventListener('click', (e) => {
  const go = e.target.closest?.('[data-go]')?.dataset.go; if (!go) return;
  document.activeElement?.blur?.(); // a focused button would answer the ENTER key a second time
  if (go === 'play') playGame(false); else if (go === 'new') playGame(true);
  else if (go === 'settings') G.openSettings(G.state === 'pause' ? 'pause' : 'title');
  else if (go === 'back') G.closeSettings();
  else if (go === 'resume') resume();
  else if (go === 'delete') deleteSave();
});
G.leaveShop = () => { G.places.close(); setState('play'); };
// Mouse look: click to capture the mouse; losing it (Esc, alt-tab) pauses the game.
addEventListener('pointerdown', () => { if (G.state === 'play' && !document.pointerLockElement) G.lockMouse(); }, true);   // (on the press, not the release)
addEventListener('click', () => { if (G.state === 'play' && !document.pointerLockElement) G.lockMouse(); });
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement) { lockLostAt = lockPageExit ? -1e9 : performance.now(); lockPageExit = false; }   // (only Esc and alt-tab start the wait)
  if (!document.pointerLockElement && G.state === 'play') { Input.endFrame(); setState('pause'); }
});
document.addEventListener('pointerlockerror', () => { if (G.state === 'play' && !document.pointerLockElement) lockTimer = lockTimer || setTimeout(() => requestLock(2), 400); });
/** 'HARBOUR RUM' -> 'Harbour Rum': the plain styles set it in capitals again, the script ones cannot use capitals. */
const nameCase = (t) => t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
G.openBrief = (m) => {
  const i = MISSIONS.indexOf(m);
  $('brief-num').textContent = `FILE No. ${String(i + 1).padStart(2, '0')} · OPERATION ${ROMAN[i]}`;
  $('brief-title').textContent = nameCase(m.title); $('brief-en').textContent = m.sub;
  $('brief-text').innerHTML = m.brief.map((p) => `<p>${p}</p>`).join('');
  $('brief-reward').textContent = `PAYMENT: $${m.reward}`;
  G.pendingMission = m; setState('brief');
};
G.missionEnded = (m, win, reason) => {
  G.lastMission = m; G.lastWin = win; G.lastReason = reason;
  if (win) {
    const cash = Math.round(m.reward * 0.25); // pocket money for the gun shop and the hospital, apart from the passage fund
    G.save.done = Math.max(G.save.done, MISSIONS.indexOf(m) + 1); G.save.pesos += m.reward; G.save.cash = (G.save.cash || 0) + cash; G.combat.saveArms();
    $('res-stamp').textContent = 'COMPLETE'; $('res-stamp').className = 'stamp ok';
    $('res-title').textContent = nameCase(m.title); $('res-reason').textContent = 'Nobody will remember your face.';
    $('res-reward').textContent = `+$${m.reward}  ·  PASSAGE $${G.save.pesos} / $${PASSAGE}  ·  +$${cash} CASH`;
    $('res-keys').innerHTML = '<b>ENTER</b> CONTINUE';
  } else {
    const [es, en] = FAILS[reason] || ['FAILED', ''];
    $('res-stamp').textContent = 'FAILED'; $('res-stamp').className = 'stamp';
    $('res-title').textContent = nameCase(es); $('res-reason').textContent = en;
    $('res-reward').textContent = m ? m.title : '';
    $('res-keys').innerHTML = m ? '<b>R</b> RETRY &nbsp; <b>ENTER</b> CONTINUE' : '<b>ENTER</b> CONTINUE';
  }
  setState('result');
};

function arrested(reason = 'arrest') {
  G.bank.lost();
  const m = G.missions.active;
  if (m) { G.missions.end(false, reason); return; }
  G.missionEnded(null, false, reason);
}
/** Health ran out: he goes down (on foot, in the same death animations as everybody else; in a car he slumps over the wheel), slowly, before WASTED. */
function startDying() {
  G.aircraft?.crash();   // (dead at the controls: the helicopter falls, the man is on the ground below it)
  if (!(G.player.inCar && G.driveby.sitting && !G.player.inCar.spec.bike)) G.driveby.release();   // (at the wheel of a car he stays where he is, and folds over it)
  const b = G.dying?.board;
  if (b) { // hit while he was getting into or out of a car
    if (b.car.door) G.driveby.pane(b.car, 0);
    if (G.dying.death?.within(b.kind === 'jack' || !G.dying.death.plan || b.car.spec.bike ? 0.3 : 0.85)) backToSeat(b);                              // as good as in the seat: he slumps over the wheel like any driver who is shot
    else if (G.dying.death?.plan) { G.doors.free(b.car, 0.4); if (b.car.driver === 'held') shoved(b.car); }
    else if (b.kind === 'in' && b.opened && !b.shut) G.doors.open(b.car, 0.4); // otherwise he goes down beside the car, and its door shuts when nobody stands in its swing
  }
  const p = G.player, car = p.inCar, h = G.combat.lastHit || {}, dx = h.dx ?? -Math.sin(p.heading), dz = h.dz ?? -Math.cos(p.heading);
  p.walk?.drop?.(); p.walk = null; // (he was on his way to a car door: he is not any more)
  if (G.dying?.thrown) { // he died while he was lying in the road after a crash: he drops back and goes limp
    G.dying.death?.relapse(); G.dying.thrown = false; G.dying.t = 0;
    G.fx.hit(p.x, 0.3, p.z, { x: dx, y: 0.3, z: dz }, 1, false);
    return;
  }
  G.dying = { t: 0 };
  if (car?.spec.bike) { // shot off his bike: he goes over in one of the falls, at the speed he was doing
    p.human.setLevel(1);
    const e = G.riders.fall(car, { dead: true, human: p.human, info: { kind: 'bullet', power: h.power ?? 0.8, dx, dz, head: false, time: now.t } });
    p.inCar = null; p.mesh.visible = true; car.throttle = 0; car.auto = true; car.gear = 1; car.wheelie = false;
    G.rig.snap({ heading: p.heading, inCar: false });
    G.dying.death = e.death; p.x = e.death.bx; p.z = e.death.bz;
    G.fx.hit(p.x, 1.2, p.z, { x: dx, y: 0.1, z: dz }, 1.2, false);
    return;
  }
  if (car) {
    if (G.driveby.sitting) G.driveby.sitter.dead = true;
    else { const body = car.seat?.children[0]; if (body) body.rotation.x = 0.5; }
    G.fx.hit(car.x, 1.2, car.z, { x: dx, y: 0.1, z: dz }, 1.2, false);
    return;
  }
  p.human.setLevel(1);
  G.dying.death = G.deaths.start(p.human, { x: p.x, z: p.z, heading: p.heading, lethal: true, vx: Math.sin(p.heading) * p.speed, vz: Math.cos(p.heading) * p.speed, info: { kind: 'bullet', power: h.power ?? 0.8, dx, dz, head: false, time: now.t } });
  G.fx.hit(p.x, 1.3, p.z, { x: dx, y: 0.1, z: dz }, 1.2, false);
}
/** Hit when he is all but in the seat: he is in it (the figure that sits there takes over from the live one) and the usual death at the wheel follows. */
function backToSeat(b) {
  const car = b.car, plan = G.dying.death?.plan;
  if (plan && b.kind === 'in' && G.dying.death.tc > plan.at('shut', 99)) G.doors.close(car); else G.doors.free(car, 0.4);   // (a door he was pulling shut goes on shutting)
  if (plan && !car.spec.bike) { G.driveby.sitter.reset(); G.driveby.sitter.arrive(plan.out, plan.seat || 0); G.driveby.sitting = true; }   // (he folds over the wheel from the pose he is in)
  G.player.inCar = car; endDying();
  car.driver = 'player'; car.seatHide = 0; car.slumped = false; car.owned = true; car.throttle = 0;
  if (b.kind === 'in' && b.opened && !b.shut) G.doors.open(car, 0.4);   // (the door he held open shuts; one that was already shutting goes on doing so)
}
/** A hard crash on two wheels: the rider is thrown off in one of the falls (deaths.js), lies stunned a moment and gets up again. */
function throwRider(car, s) {
  G.driveby.release();
  const p = G.player, vx = car.vx0 ?? car.vx, vz = car.vz0 ?? car.vz, sp = Math.hypot(vx, vz), fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const info = { kind: 'ride', power: Math.min(1.4, Math.max(0.5, s / 14)), dx: sp > 1 ? vx / sp : fx, dz: sp > 1 ? vz / sp : fz };   // he goes on the way the bike was going
  p.human.setLevel(1);
  const e = G.riders.fall(car, { dead: false, human: p.human, info, vx, vz, lie: 3.2 });
  if (!e) return;
  p.inCar = null; p.mesh.visible = true; car.throttle = 0; car.auto = true; car.gear = 1; car.wheelie = false;
  p.heading = car.heading; p.x = e.death.bx; p.z = e.death.bz;
  G.rig.snap({ heading: p.heading, inCar: false });
  G.dying = { t: 0, thrown: true, death: e.death };
  G.combat.hurt((s - 6) * 2.2); G.hud.toast('THROWN FROM THE BIKE', '', true);
}
/** Below 30 km/h he simply steps out; from 30 to 60 km/h he jumps out of the side of the car (or off the bike); faster than that he will not. */
const WALK_OUT_MAX = 30 / 3.6, BAIL_MAX = 60 / 3.6;
/**
 * Is there room to land beside the driver's door? He leaps out of that side and rolls, so a wall, a lamp post, the water or another car there and he cannot
 * (a car is a hard thing: he may not go through it, and there is no other way out of this one).
 */
function roomToJump(car) {
  const lx = Math.cos(car.heading), lz = -Math.sin(car.heading), fx = Math.sin(car.heading), fz = Math.cos(car.heading), hit = [];
  for (const l of car.spec.bike ? [1.0, 1.6, 2.2] : [1.5, 2.1, 2.7, 3.3]) for (const f of [-1, 0, 1]) {
    const x = car.x + lx * l + fx * f, z = car.z + lz * l + fz * f;
    if (grid.pointIn(x, z) || ground.blocked(x, z) || circleContacts(grid, x, z, 0.5, hit).length) return false;
    for (const o of G.cars) if (o !== car && Math.abs(o.x - x) < 4 && Math.abs(o.z - z) < 4 && carPush(x, z, o, 0.6)) return false;
  }
  return true;
}
/**
 * The open door is a panel too: hinged at its front edge it stands out from the car with its rear edge (the tip) pointing out and a little forward. How far
 * back along the car (metres, 0 or less) does he have to go to leave behind that tip, so that he leaps past the end of the door and not into it?
 */
function backOfDoor(car, at) {
  const d = car.door; if (!d) return 0;
  const fwd = (at.x - car.x) * Math.sin(car.heading) + (at.z - car.z) * Math.cos(car.heading);   // how far ahead of the middle of the car his hips are
  const tip = d.z - d.len * Math.cos(d.max * 1.03);                                              // where the tip of the wide open door is, along the car
  return clamp(tip - 0.62 - 0.14 - fwd, -0.9, 0);                                                 // (his feet and hands reach 0.6 m ahead of his hips, and a hand's width to spare)
}
/** Out of a car (or off a bike) that is still rolling: the door flies open, he leaps out of the side, hits the road, rolls, and gets up again. Returns false if it could not be done. */
function bailOut(car, speed) {
  G.driveby.release();
  if (!roomToJump(car)) { G.hud.toast('NO ROOM TO JUMP', 'Something is in the way on the driver’s side', true); return true; }
  const p = G.player, bike = car.spec.bike, vx = car.vx, vz = car.vz, n = speed || 1;
  const info = { kind: 'ride', power: Math.min(1.2, 0.4 + speed / 16), dx: vx / n, dz: vz / n };
  p.human.setLevel(1);
  let death;
  if (bike) { // he rolls off the side of the seat and the bike goes over behind him
    const e = G.riders.fall(car, { dead: false, human: p.human, fall: 'rideSide', side: -1, vx, vz, lie: 2.2, info, solid: true });
    if (!e) return false;
    death = e.death; car.throttle = 0; car.auto = true; car.gear = 1; car.wheelie = false;
  } else {
    const at = car.seat ? G.ejected.seatAt(car) : { x: car.x, z: car.z, y: 0.8 };
    drivePose(p.human);
    G.doors.open(car, 1.8); // the door flies open as he leaves the seat
    death = G.deaths.start(p.human, { x: at.x, z: at.z, heading: car.heading, lethal: false, fall: 'carBail', side: -1, hips: at.y, k0: seatScale(car), vx, vz, carry: 0.92, speed, lie: 2.2, info, car, solid: true, zOut: backOfDoor(car, at) });
    car.driver = null; car.throttle = 0; car.auto = true; car.gear = 1;
  }
  p.inCar = null; p.mesh.visible = true; p.heading = car.heading; p.x = death.bx; p.z = death.bz;
  G.rig.snap({ heading: p.heading, inCar: false });
  G.dying = { t: 0, thrown: true, death };
  const hurt = Math.max(0, speed - 9) * 1.5; if (hurt > 0) G.combat.hurt(hurt);
  G.hud.toast(bike ? 'BAILED OFF THE BIKE' : 'JUMPED OUT', speed > 9 ? 'Landing hard' : '', true);
  return true;
}
/**
 * His car blows up with him still in it: the blast throws him out of the driver's side, burnt, into the road (where he gets up, if he lives). Called by
 * response.js the moment the tank goes. A man already dead at the wheel stays there.
 */
G.blownOut = (car) => {
  const p = G.player;
  if (p.inCar !== car || (G.dying && !G.dying.thrown)) return;
  G.driveby.release();
  G.combat.hurt(45);
  const lx = Math.cos(car.heading), lz = -Math.sin(car.heading), v = 7;
  const info = { kind: 'blast', power: 1.5, dx: lx, dz: lz, time: now.t };
  p.human.setLevel(1);
  let death;
  if (car.spec.bike) {
    const e = G.riders.fall(car, { dead: false, human: p.human, fall: 'rideSide', side: -1, vx: lx * v, vz: lz * v, lie: 3, info, solid: true });
    if (!e) return;
    death = e.death; car.wheelie = false;
  } else {
    const at = car.seat ? G.ejected.seatAt(car) : { x: car.x, z: car.z, y: 0.8 };
    drivePose(p.human);
    G.doors.open(car, 2.2);
    death = G.deaths.start(p.human, { x: at.x, z: at.z, heading: car.heading, lethal: false, fall: 'carBail', side: -1, hips: at.y, k0: seatScale(car), vx: lx * v, vz: lz * v, carry: 0.92, speed: v, lie: 3, info, car, solid: true, zOut: backOfDoor(car, at) });
  }
  car.driver = null; car.throttle = 0; car.auto = true; car.gear = 1;
  p.inCar = null; p.mesh.visible = true; p.heading = car.heading; p.x = death.bx; p.z = death.bz;
  G.rig.snap({ heading: p.heading, inCar: false });
  G.dying = { t: 0, thrown: true, death };
  G.hud.toast('BLOWN OUT OF THE CAR', '', true);
};
/**
 * Moving calls it off: on his way to a car door, or at it, a push on the movement keys (or the stick) and he lets it be. What was already held down when he set off
 * does not count until it has been let go or turned well away from. Once he is in the seat it is too late: from there he drives.
 */
let taking = null;      // the car he is after, as it was before: { car, driver, slumped, bend, traffic, owned, cop, ej, x, y, free }
function movedOff() {
  const x = Input.axis('right', 'left'), y = Input.axis('back', 'forward'), m = Math.hypot(x, y), T = taking;
  if (m < 0.3) { T.free = true; return false; }
  return m > 0.5 && (T.free || (x * T.x + y * T.y) / (m * Math.hypot(T.x, T.y) || 1) < 0.5);
}
function boardingCancel() {
  const p = G.player, b = G.dying?.board, D = G.dying?.death;
  if (b?.kind === 'out') { // (out of the car and only pushing the door to: he may go)
    if (D.plan && D.tc > D.plan.at('free') && Math.hypot(Input.axis('right', 'left'), Input.axis('back', 'forward')) > 0.3) stepAway(b);
    return;
  }
  if (!taking) return;
  if (!p.walk && !b) { taking = null; return; }
  if (b && (!D.plan || !G.dying.thrown)) return;
  if (D?.back) { if (D.tc <= 0 || clearOf(b.car, D)) stepAway(b); return; }      // (one foot in the car already: he takes it out again, then he is free)
  if (b?.kind === 'in' && D.tc >= D.plan.at('sit')) return;
  if (!movedOff()) return;
  if (!b) { p.walk = null; spareDriver(); G.doors.close(taking.car); taking = null; return; }
  if (b.kind !== 'jack' && !clearOf(b.car, D)) { D.back = true; return; }
  stepAway(b);
}
/** Is he far enough out from the side of it to walk off? */
function clearOf(car, D) { return (D.px - car.x) * Math.cos(car.heading) - (D.pz - car.z) * Math.sin(car.heading) > car.spec.wid / 2 + 0.4; }
function stepAway(b) {
  const p = G.player, D = G.dying.death, spared = b.kind !== 'out' && spareDriver();
  p.heading = D.yaw; p.x = D.px; p.z = D.pz; endDying();
  if (!b.car.spec.bike) G.doors.free(b.car, b.kind === 'jack' && !spared ? 2 : 0.15);      // (a man who is half out of the car still has to come through the door)
  taking = null;
}
/** Nobody laid a hand on the driver yet: he is at the wheel as before, and drives on. */
function spareDriver() {
  const T = taking, c = T?.car; if (!T) return false;
  c.seatHide = 0;
  if (T.ej ? !G.ejected.spare(T.ej) : !(c.spec.bike && c.driver === 'held')) return false;
  c.driver = T.driver; c.slumped = T.slumped; c.owned = T.owned; c.traffic = T.traffic; c.seat.children[0].rotation.x = T.bend;
  if (T.driver) { G.ais.push(T.driver); if (T.cop) G.police.cops.push(T.cop); }
  return true;
}
function endDying() {
  G.player.walk = null; G.player.speed = 0;
  if (G.driveby.sitter.dead) { G.driveby.sitter.dead = false; G.driveby.release(); }
  if (!G.dying) return;
  if (G.dying.board?.car.door) G.driveby.pane(G.dying.board.car, 0);
  G.dying.death?.release();
  const car = G.player.inCar; if (car?.seat?.children[0]) car.seat.children[0].rotation.x = 0;
  G.dying = null; G.player.human.setLevel(0); G.player.sync();
}

// ---------------------------------------------------------------- getting in and out of a car
// A man does not teleport into a car: he steps out through the door (FALLS.carExit in deaths.js) and, to get in, walks to the door (round the car if need be), the
// door swings open and he ducks in, sits and turns to the wheel (FALLS.carEnter), the door shuts. The figure that does it is Calvin himself, posed bone by bone like
// the falls, and at the end he and the figure baked into the car trade places in exactly the same pose and size, so there is nothing to see. Motorbikes and the box-built
// vehicles without a door are entered and left at once, as they always were.
/** The seated figure baked into every car is a little smaller than Calvin on foot: the live figure takes its size for the moment the two trade places. */
function seatScale(car) { return car.seat?.children[0]?.scale.x || 0.95; }
/** Can a man stand here: nothing solid, no water, not inside another car? */
function standable(x, z, car) {
  const hit = [];
  if (grid.pointIn(x, z) || ground.blocked(x, z) || circleContacts(grid, x, z, 0.45, hit).length) return false;
  for (const o of G.cars) if (o !== car && Math.abs(o.x - x) < 4 && Math.abs(o.z - z) < 4 && carPush(x, z, o, 0.5)) return false;
  return true;
}
/**
 * Where he stands beside the driver's door, to get in and after getting out: out of the swing of the door (hinged at its front edge, standing out about 2.2 m from the
 * middle of the car with its tip a little ahead of the seat). In the car's own frame (lat to the left, fwd), as an offset from the seat (X, Z), and in the world.
 */
function doorstep(car, at) {
  const d = car.door, sn = Math.sin(car.heading), cs = Math.cos(car.heading);
  const seatLat = (at.x - car.x) * cs - (at.z - car.z) * sn, seatFwd = (at.x - car.x) * sn + (at.z - car.z) * cs;
  const lat = d.x + 0.9, fwd = Math.min(seatFwd - 0.3, d.z - d.len * Math.cos(d.max * 1.03) - 0.6);
  return { lat, fwd, X: lat - seatLat, Z: fwd - seatFwd, x: car.x + cs * lat + sn * fwd, z: car.z - sn * lat + cs * fwd };
}
/** The same for where one of Calvin's clips has him at a moment (calvinacts.js spot). */
function clipSpot(car, at, name, when) {
  const [X, Z, w] = spot(name, when), sn = Math.sin(car.heading), cs = Math.cos(car.heading), x = at.x + cs * X + sn * Z, z = at.z - sn * X + cs * Z;
  return { X, Z, w, x, z, lat: (x - car.x) * cs - (z - car.z) * sn, fwd: (x - car.x) * sn + (z - car.z) * cs };
}
/** Out of a car he has slowed to a walking pace, through the driver's door. False if there is no room to stand beside it. */
function stepOut(car) {
  const p = G.player, at = G.ejected.seatAt(car), acted = performs(p.human, 'carExit'), st = acted ? clipSpot(car, at, 'exit', 'end') : doorstep(car, at);
  if (!standable(st.x, st.z, car)) return false;
  p.human.setLevel(acted ? 0 : 1); drivePose(p.human);
  const death = G.deaths.start(p.human, { x: at.x, z: at.z, heading: car.heading, lethal: false, fall: 'carExit', side: -1, hips: at.y, k0: seatScale(car), car, stepX: st.X, stepZ: st.Z, info: { kind: 'step' } });
  car.driver = null; car.throttle = 0; car.auto = true; car.gear = 1;
  p.inCar = null; p.mesh.visible = true; p.heading = car.heading; p.x = death.px; p.z = death.pz; p.speed = 0;
  G.dying = { t: 0, thrown: true, death, board: { car, kind: 'out' } };
  return true;
}
/** Off a motorbike, to its left. */
function stepOff(car) {
  const p = G.player, at = G.ejected.seatAt(car), st = performs(p.human, 'dismount') ? clipSpot(car, at, 'dismount', 'end') : null;
  if (!st || !standable(st.x, st.z, car)) return false;
  p.human.setLevel(0); ridePose(p.human);
  const death = G.deaths.start(p.human, { x: at.x, z: at.z, heading: car.heading, lethal: false, fall: 'dismount', hips: at.y, car, info: { kind: 'step' } });
  car.driver = null; car.throttle = 0; car.auto = true; car.gear = 1;
  p.inCar = null; p.mesh.visible = true; p.heading = car.heading; p.x = death.px; p.z = death.pz; p.speed = 0;
  G.dying = { t: 0, thrown: true, death, board: { car, kind: 'out' } };
  return true;
}
/**
 * Onto a motorbike that stands: to its left side, the rider shoved off first if it has one (he sits there till then: 'held'), and the leg over it.
 * Returns false if there is no room beside it, or no clip.
 */
function climbOn(car, swap, ridden) {
  const p = G.player, at = G.ejected.seatAt(car), st = performs(p.human, 'mount') ? clipSpot(car, at, 'mount', 'start') : null;
  if (!st) return false;
  const out = car.spec.wid / 2 + 0.5 - st.lat; if (out > 0) { st.x += Math.cos(car.heading) * out; st.z -= Math.sin(car.heading) * out; }   // (as near as the bike lets him walk: the clip takes the last step)
  if (!standable(st.x, st.z, car)) return false;
  car.driver = ridden ? 'held' : null; car.throttle = 0; car.auto = true; car.gear = 1; if (ridden) car.seatHide = 0;
  const board = (kind) => { const death = act(car, kind === 'in' ? 'mount' : 'unseat', {}); G.dying = { t: 0, thrown: true, death, board: { car, kind, swap } }; };
  const go = () => board(ridden ? 'unseat' : 'in');
  if (dist(p.x, p.z, st.x, st.z) < 0.3) go();
  else p.walk = { path: routeTo(car, st), i: 0, t: 0, max: 8, done: go, drop: () => { if (ridden) shoved(car); }, fail: () => { if (ridden) shoved(car); sitDown(car, swap); car.seatHide = 0; } };
  return true;
}
/** The rider goes off the far side; the bike stays up. */
function shoved(car) {
  G.riders.fall(car, { dead: false, fall: 'rideSide', side: 1, vx: -Math.cos(car.heading) * 1.2, vz: Math.sin(car.heading) * 1.2, lie: 3.2, info: { kind: 'ride', power: 0.6 } });
  car.downSide = 0;
}
/** The way to the doorstep from where he stands: straight, if he is alongside the car on the driver's side, otherwise round the nearer end of it. */
function routeTo(car, st) {
  const p = G.player, sn = Math.sin(car.heading), cs = Math.cos(car.heading), dx = p.x - car.x, dz = p.z - car.z;
  const lat = dx * cs - dz * sn, fwd = dx * sn + dz * cs, hl = car.spec.len / 2 + 0.9, hw = car.spec.wid / 2 + 0.9;
  const at = (la, fo) => [car.x + cs * la + sn * fo, car.z - sn * la + cs * fo];
  if (lat > car.spec.wid / 2 + 0.2 && Math.abs(fwd) < hl - 0.3) return [[st.x, st.z]];
  const end = Math.abs(fwd) > 0.3 ? Math.sign(fwd) : (st.fwd >= 0 ? 1 : -1), path = [];
  if (lat < 0.2 && Math.abs(fwd) < hl - 0.2) path.push(at(-hw, end * hl)); // by its right side: round the end, not through the car
  path.push(at(hw, end * hl), [st.x, st.z]);
  return path;
}
/**
 * Where he stands to pull the driver out and to get in: the doorstep, or, where a wall or another car is in the way of it, the nearest spot beside the door that is
 * free (a little closer to the car, or further back along it: never ahead of the door, which swings out there). Null if there is none.
 */
function doorSpot(car, at) {
  const st = doorstep(car, at), sn = Math.sin(car.heading), cs = Math.cos(car.heading);
  for (const dl of [0, -0.25, -0.45]) for (const df of [0, -0.5, -1.0, -1.5]) {
    const lat = st.lat + dl, fwd = st.fwd + df, x = car.x + cs * lat + sn * fwd, z = car.z - sn * lat + cs * fwd;
    if (standable(x, z, car)) return { ...st, lat, fwd, x, z };
  }
  return null;
}
/** Into a car that stands still: he walks to the door, then climbs in. False if there is no room beside the door (he is in at once). */
function climbIn(car, swap, ej) {
  const p = G.player, at = G.ejected.seatAt(car);
  if (ej?.act) return pullOut(car, swap, ej);
  let st = performs(p.human, 'carEnter') ? clipSpot(car, at, 'enter', 'start') : null;
  if (!st || !standable(st.x, st.z, car)) st = doorSpot(car, at);
  if (!st) return false;
  car.driver = null; car.throttle = 0; car.auto = true; car.gear = 1;    // (nobody is at the wheel until he sits down)
  const go = () => beginEnter(car, swap), fail = () => { G.ejected.release(ej); sitDown(car, swap); };
  // the man at the wheel sits there scared until the player is at the door; then he is pulled out (the player's hand on his collar) and thrown clear:
  // the player stands at the door until the other is down in the road
  const hold = ej ? () => {
    G.ejected.arrive(ej);
    const w = G.player.walk; if (w) w.max = Math.max(w.max, w.t + 5);   // (the pull takes a few seconds: the walk must not give up in the middle of it)
    return G.ejected.busy(ej);
  } : null;
  const there = dist(p.x, p.z, st.x, st.z) < 0.3;
  if (there && !(hold && hold())) go();
  else p.walk = { path: there ? [[st.x, st.z]] : routeTo(car, st), i: 0, t: 0, max: 8, hold, done: go, fail };
  return true;
}
/** Which way he gets a driver out of this car: there are three, and the two that drag the man away from it need the room (null: no room for any). */
const JACKS = { a: ['jackA', 'jack_a', 'vic_a'], b: ['jackB', 'jack_b', 'vic_b'], dead: ['jackDead', 'jack_dead', 'vic_dead'] };
function chooseJack(car, at, dead) {
  const fits = (k) => {
    const c = clip(JACKS[k][1]); let n = 0;
    for (let t = 0; t <= c.dur; t += 0.35) { const s = clipSpot(car, at, JACKS[k][1], t); if (s.lat > car.spec.wid / 2 + 0.5 && !standable(s.x, s.z, car)) n++; }
    return n === 0;
  };
  if (dead) return fits('dead') ? 'dead' : null;
  const order = G.jackForce ? [G.jackForce] : Math.random() < 0.5 ? ['a', 'b'] : ['b', 'a'];
  return order.find(fits) || null;
}
/**
 * The carjack in Calvin's clips: he walks to the door, opens it, and takes hold of the driver (the three ways of JACKS); the driver's half of it runs on the
 * same clock (ejected.js seize). Then he climbs in, walking back to the door first if he has dragged the man away from it.
 */
function pullOut(car, swap, ej) {
  const p = G.player, at = G.ejected.seatAt(car), how = chooseJack(car, at, ej.dead);
  if (!how) return false;
  const [fall, mine, his] = JACKS[how], st = clipSpot(car, at, mine, 'start');
  car.driver = null; car.throttle = 0; car.auto = true; car.gear = 1;
  const go = () => {
    const death = act(car, fall, {});
    G.ejected.seize(ej, his, death); death.other = ej.h;
    G.dying = { t: 0, thrown: true, death, board: { car, kind: 'jack', swap, how, ej } };
  };
  if (dist(p.x, p.z, st.x, st.z) < 0.3) go();
  else p.walk = { path: routeTo(car, st), i: 0, t: 0, max: 8, done: go, fail: () => { G.ejected.release(ej); sitDown(car, swap); } };
  return true;
}
/** One of Calvin's clips at a car: it is laid down at the driver's seat. */
function act(car, fall, o) {
  const p = G.player, at = G.ejected.seatAt(car);
  p.human.setLevel(0);
  const death = G.deaths.start(p.human, { x: at.x, z: at.z, heading: car.heading, lethal: false, fall, seatY: at.y, car, info: { kind: 'step' }, ...o });
  p.speed = 0; p.x = death.px; p.z = death.pz;
  return death;
}
/** The man is out of the car: into it himself. */
function afterJack(b) {
  const p = G.player, at = G.ejected.seatAt(b.car), st = clipSpot(b.car, at, 'enter', 'in');
  endDying(); G.doors.free(b.car, Infinity);
  const go = () => beginEnter(b.car, b.swap, clip('enter').at('in'));
  if (dist(p.x, p.z, st.x, st.z) < 0.45) go();
  else p.walk = { path: [...roundHim(b.car, b.ej, st), [st.x, st.z]], i: 0, t: 0, max: 6, done: go, fail: () => sitDown(b.car, b.swap) };
}
/** The man he has thrown down lies between him and the door: he goes round behind him (the open door is on the other side), not over him. */
function roundHim(car, ej, st) {
  const p = G.player, B = ej?.h?.bones; if (!B || ej.gone) return [];
  const sn = Math.sin(car.heading), cs = Math.cos(car.heading), local = (x, z) => [(x - car.x) * cs - (z - car.z) * sn, (x - car.x) * sn + (z - car.z) * cs];
  const a = local(p.x, p.z), b = local(st.x, st.z), dl = b[0] - a[0], df = b[1] - a[1], ll = dl * dl + df * df || 1; let near = Infinity, back = Infinity, lo = Infinity, hi = -Infinity;
  for (const n of ['Head', 'Chest', 'Hips', 'LeftShin', 'RightShin', 'LeftFoot', 'RightFoot', 'LeftHand', 'RightHand']) {
    const m = B[n].matrixWorld.elements, [la, fo] = local(m[12], m[14]), u = clamp(((la - a[0]) * dl + (fo - a[1]) * df) / ll, 0, 1);
    near = Math.min(near, Math.hypot(la - a[0] - dl * u, fo - a[1] - df * u)); back = Math.min(back, fo); lo = Math.min(lo, la); hi = Math.max(hi, la);
  }
  if (near > 0.4) return [];
  const fo = Math.min(back - 0.55, a[1], b[1]), out = [];
  for (const la of [Math.min(a[0], hi + 0.1), Math.max(b[0], lo - 0.1)]) { const x = car.x + cs * la + sn * fo, z = car.z - sn * la + cs * fo; if (!standable(x, z, car)) return []; out.push([x, z]); }
  return out;
}
function beginEnter(car, swap, from = 0) {
  if (performs(G.player.human, 'carEnter')) { const death = act(car, 'carEnter', { from }); G.dying = { t: 0, thrown: true, death, board: { car, kind: 'in', swap } }; return; }
  const p = G.player, at = G.ejected.seatAt(car), sn = Math.sin(car.heading), cs = Math.cos(car.heading), dx = p.x - at.x, dz = p.z - at.z;
  p.human.setLevel(1);
  const root = { X: dx * cs - dz * sn, Z: dx * sn + dz * cs, w: angleWrap(p.heading - car.heading) };   // where he stands, from the seat, and which way he faces
  const death = G.deaths.start(p.human, { x: at.x, z: at.z, heading: car.heading, lethal: false, fall: 'carEnter', root, seatY: at.y, kSeat: seatScale(car), car, info: { kind: 'step' } });
  p.speed = 0; p.x = death.px; p.z = death.pz;
  G.dying = { t: 0, thrown: true, death, board: { car, kind: 'in', swap } };
}
/** The door and the sequence of the climb: the door swings open as his hand reaches it, and shuts behind him as he sits. */
function boardingStep() {
  const b = G.dying.board, tc = G.dying.death.tc, plan = G.dying.death.plan;
  if (plan) { // (the door is in his hand: the clip knows how far it is open)
    if (b.car.door) G.doors.drive(b.car, plan.curve('door', tc) / 1.2);
    G.ejected.hold(b.ej, plan, tc);
    if (b.car.door) G.driveby.pane(b.car, clamp(Math.min(tc / 0.35, (plan.end - tc) / 0.35), 0, 1));     // (his arm goes over the door: its window is down for that)
    if (b.car.spec.bike) {
      if (b.kind === 'unseat') { if (!b.done && tc >= plan.at('hit')) { b.done = true; shoved(b.car); if (!G.sound.impacts?.blow({ x: b.car.x, y: ground.y(b.car.x, b.car.z) + 1.3, z: b.car.z, power: 0.6 })) G.sound.punch?.(true); } } else G.driveby.sitter.board(b.car, G.player.human, plan, tc);
    }
    return;
  }
  if (b.kind === 'out') { if (!b.opened && tc > 0.12 * CAR_OUT_Q) { b.opened = true; G.doors.open(b.car, 0.35); } }  // (it waits while he stands in its way)
  else {
    if (!b.opened && tc > 0.1 * CAR_IN_Q) { b.opened = true; G.doors.open(b.car, Infinity); }
    if (!b.shut && tc > 1.05 * CAR_IN_Q) { b.shut = true; G.doors.close(b.car); }
  }
}
function finishEnter() {
  const b = G.dying.board, plan = G.dying.death.plan;
  if (plan) { G.driveby.sitter.reset(); G.driveby.sitter.arrive(plan.out, plan.seat || 0); G.doors.free(b.car, 0.3); }
  G.player.inCar = b.car; endDying();     // (the live figure goes back to full size and is hidden: the seat takes over)
  b.car.seatHide = 0;
  sitDown(b.car, b.swap);
  if (plan && b.car.seat) b.car.seat.visible = false;      // (Calvin himself is in it from the first frame: not the figure of the car and he together)
}
/** He is at the wheel: the engine starts, and the figure in the seat is Calvin's. */
function sitDown(car, swap) {
  const p = G.player;
  G.fx.startup?.(car);
  car.slumped = false; car.abandoned = false; car.driverHp = 100;
  if (car.seat) car.seat.children[0].rotation.x = 0;
  car.owned = true; car.driver = 'player'; car.steerMul = 1; car.auto = car.spec.tracked || gearbox(car); car.gear = 1; p.inCar = car; p.walk = null; p.sync(); car.syncMesh(0);
  Input.unlatch('sprint'); Input.unlatch('aim');
  G.hud.toast(car.spec.label, car.auto ? 'Automatic' : `Manual: ${kn('shiftUp')} shift up · ${kn('shiftDown')} shift down · ${kn('brake')} brake / reverse`);
  if (swap) G.wanted.swap(car);
}
function afterResult(retry) {
  endDying();
  const m = G.lastMission;
  if (retry && m && !G.lastWin) { setState('play'); G.missions.begin(m); return; }
  if (G.lastWin && m && m.final) { setState('ending'); return; }
  if (!G.lastWin) {
    G.wanted.reset(G.lastReason); G.combat.saveArms();
    if (G.lastReason === 'killed') G.places.respawn(); // you wake up in the hospital
    else G.putOnFoot(SAFEHOUSE.x, SAFEHOUSE.z, Math.PI);
  }
  setState('play');
}

// ---------------------------------------------------------------- play
function toggleCar() {
  const p = G.player;
  if (G.aircraft.interact()) return;   // (getting into a helicopter beside it, or out of one that has landed)
  if (p.inCar) {
    const c = p.inCar;
    G.driveby.release(); // (he is not leaning out of the window when he gets out)
    const sp = c.speed;
    if (c.overturned) { if (sp < 2 && !G.occupants.crawlOut(c)) G.hud.toast('NO WAY OUT'); return; }   // (on its side or its roof)
    if (sp > BAIL_MAX) { G.hud.toast('TOO FAST TO JUMP', 'Slow down below 60 km/h'); return; }
    if (sp > WALK_OUT_MAX && bailOut(c, sp)) return; // 30-60 km/h: jump out of the side and roll
    if (c.door && !c.spec.bike && c.seat && stepOut(c)) return; // below 30 km/h: he gets out the way a man does
    if (c.spec.bike && sp < 2.5 && stepOff(c)) return;          // the same for a motorbike that stands
    const lx = Math.cos(c.heading), lz = -Math.sin(c.heading), fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    // he steps out behind the open door (the door swings out ahead of him, so he stands a little back from it)
    p.speed = 0; p.x = c.x + lx * 1.75 - fx * 0.35; p.z = c.z + lz * 1.75 - fz * 0.35;
    if (grid.pointIn(p.x, p.z)) { p.x = c.x - lx * 2; p.z = c.z - lz * 2; } // blocked on the driver's side: out of the other door, no animation
    else G.doors.open(c, 0.85);
    p.heading = c.heading; c.driver = null; c.throttle = 0; c.auto = true; c.gear = 1; p.inCar = null; p.sync();
    return;
  }
  let best = null, bd = 2.2;
  for (const c of G.cars) { const d = c.distTo(p.x, p.z); if (d < bd) { bd = d; best = c; } }
  if (!best) return;
  if (best.health <= 0 || best.overturned) { G.hud.toast('WRECKED'); return; }
  const swap = G.wanted.swapping(best); // a different car throws the police off, if they do not see it
  let ej = null;                        // the man who is dragged out of the car, if there is one
  // a car that stands still: he walks to the door, pulls the driver out and climbs in; one that is rolling is jumped into at once (the driver is thrown out as he gets in)
  const walkIn = !!(best.door && !best.spec.bike && best.seat && Math.hypot(best.vx, best.vz) < 3);
  const climb = !!(best.spec.bike && best.seat && Math.hypot(best.vx, best.vz) < 3);   // (the same for a motorbike)
  const acted = walkIn && performs(p.human, 'jackA') && !!chooseJack(best, G.ejected.seatAt(best), !(best.driver instanceof AIDriver));
  const was = { car: best, driver: best.driver, slumped: best.slumped, bend: best.seat?.children[0].rotation.x || 0, traffic: best.traffic, owned: best.owned, cop: G.police.cops.find((c) => c.car === best),
    x: Input.axis('right', 'left'), y: Input.axis('back', 'forward') };
  if (best.driver instanceof AIDriver) {
    if (G.missions.courier && best === G.missions.courier.car) return;
    G.wanted.crime(best.police || best.army ? 'stealPolice' : 'carjack', { x: best.x, z: best.z, victim: best });
    if (climb && climbOn(best, swap, true)) {
      taking = was;
      best.owned = true; G.ais = G.ais.filter((a) => a.car !== best); G.police.remove(best); best.traffic = false; return;
    }
    if (best.spec.bike) { // a rider is hauled off his bike on the side you stand, and lands in the road
      const sx = (p.x - best.x) * Math.cos(best.heading) - (p.z - best.z) * Math.sin(best.heading); // + : you are on its left
      G.riders.fall(best, { dead: false, fall: 'rideSide', side: sx > 0 ? -1 : 1, vx: best.vx * 0.6, vz: best.vz * 0.6, lie: 3.2, info: { kind: 'ride', power: 0.6 } });
    } else {
      // the driver stays in his seat (scared) until you are at the door: then it is yanked open and he is pulled out and thrown into the road
      if (!walkIn) G.doors.open(best, 1.1);
      ej = G.ejected.eject(best, { wait: walkIn, acted: walkIn && acted });
    }
    best.seatHide = 0.9;     // you slide into the seat once he is out of it (a rolling car: he is hauled out over the seat in the first 0.8 s)
    G.ais = G.ais.filter((a) => a.car !== best); G.police.remove(best); best.traffic = false;
  } else {
    if (!(walkIn && (best.slumped || performs(p.human, 'carEnter')))) G.doors.open(best, best.slumped ? 1.3 : 0.7);
    if (best.slumped) { ej = G.ejected.eject(best, { dead: true, wait: walkIn, acted: walkIn && acted }); best.seatHide = 1.15; } // a driver who was shot at the wheel is pulled out too
    else best.seatHide = 0.22;
    if (!best.owned) G.wanted.crime('breakIn', { x: best.x, z: best.z, victim: best });
  }
  best.owned = true;
  if (walkIn && climbIn(best, swap, ej)) { taking = was; was.ej = ej; return; }
  if (climb && climbOn(best, swap, false)) { taking = was; best.seatHide = 0; return; }
  G.ejected.release(ej);     // (no room beside the door, or a car that is rolling: he comes out as the player gets in)
  sitDown(best, swap);
}

function resetCar(c) {
  if (c.health <= 0) { G.hud.toast(c.burned ? 'BURNT OUT' : 'CAR ON FIRE', 'Get out (F)', true); return; } // (a wreck cannot be put back on the road)
  const n = G.graph.nearest(c.x, c.z), e = G.graph.nodes[n].adj[0], L = G.graph.lane(n, e.to);
  c.place(L.sx + L.dx * 6, L.sz + L.dz * 6, Math.atan2(L.dx, L.dz));
}

/** Did `car` run into `o`, more than `o` ran into it? By the speeds before the crash, along the line between them. */
function ranInto(car, o) {
  const dx = o.x - car.x, dz = o.z - car.z, d = Math.hypot(dx, dz) || 1, mine = (car.vx0 * dx + car.vz0 * dz) / d, his = -((o.vx0 ?? 0) * dx + (o.vz0 ?? 0) * dz) / d;
  return mine > 3 && mine > his;
}

G.ranInto = ranInto;
/** Out of health: he goes down, and three seconds later that is that. True once it is over. (One who is thrown, or climbing out of a car, goes limp where he is.) */
function mortal() {
  if (G.combat.health > 0) return false;
  if (!G.dying || G.dying.thrown) startDying(); else if (G.dying.t > 2.9) { arrested('killed'); return true; }
  return false;
}
/**
 * Something in a frame of play threw. The rest of that frame is lost, but not the picture, which used to stand still for as long as it went on, nor his death, which has to come to its end.
 * It is said in the console with its stack, once for each kind of fault, and counted (G.faults): this hides nothing, it only keeps one broken sound from stopping the game.
 */
const faults = (G.faults = new Map());
function fault(e) { const k = String(e?.stack || e).split('\n').slice(0, 4).join(' | '), n = (faults.get(k) || 0) + 1; faults.set(k, n); if (n === 1) console.error('a frame of play was cut short:', e); }
function play(dt) {
  try { updatePlay(dt); } catch (e) { fault(e); if (G.state === 'play') try { mortal(); } catch (e2) { fault(e2); G.dying ||= { t: 0 }; } }
}
let recycleT = 0;
function updatePlay(dt) {
  const p = G.player; let heli = G.aircraft.pilot; let I = G.dying || p.walk || heli ? IDLE : Input;        // nobody drives a dead man (or one lying in the road after a crash), or one on his way to a car door
  if (Input.hit('pause')) return setState('pause');
  dt = Math.max(dt, 0.001);   // (never nothing: speeds are worked out per second)
  if (G.dying) { G.dying.t += dt; if (!G.dying.thrown && store.get('deathSlow')) dt *= 0.45; } // the last seconds go by in slow motion
  dt *= G.combat.controls(dt, I); // the weapon wheel slows time
  if (G.combat.takedown.on) I = IDLE;   // (the silent kill: only the view is still his)
  dt *= G.timeScale ?? 1;         // debugging: G.timeScale = 0.1 in the console plays the game in slow motion
  G.dtPlay = dt;                   // ... and the clock with it
  if (I.hit('map')) { setState('bigmap'); G.hud.openMap($('bigmap-canvas'), G); document.exitPointerLock?.(); return; }
  if (Input.hit('camera')) G.settings.toggleCamera();
  if (Input.hit('mute')) G.hud.toast(G.sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON', '', false, true);
  if (Input.hit('fps')) G.settings.cyclePerf();
  if (I.hit('interact') || (heli && Input.hit('interact'))) { toggleCar(); heli = G.aircraft.pilot; }   // (got into a helicopter, or out of one: the rest of this frame is already about the new state, so the camera does not take a frame to be on foot)
  if (taking || G.dying?.board?.kind === 'out') boardingCancel();   // (moving calls it off)
  if (I.hit('resetCar') && p.inCar && Math.abs(p.inCar.vF) < 3) resetCar(p.inCar);
  if (p.inCar && !p.inCar.auto) { // each car comes with its own gearbox (or the one the gearbox setting gives every car)
    const why = I.hit('shiftUp') ? p.inCar.shiftUp() : I.hit('shiftDown') ? p.inCar.shiftDown() : null;
    if (why === 'over') G.hud.toast('TOO FAST TO DOWNSHIFT', 'The engine would over-rev');
    else if (why === 'grind') G.hud.toast('*GRIND*', 'Stop before changing direction');
  }

  G.rig.free = !!document.pointerLockElement || Input.padActive;
  { // the mouse (sensitivity, inversion, smoothing) and the right stick; slower while aiming, by the aiming sensitivity
    const k = G.combat.lookScale, look = (G.combat.takedown.on ? Input : I).look(dt), s = k > 0 && k < 1 ? k * G.settings.aimK : k;
    const [lx, ly] = G.tank ? G.tank.steer(look.x * s, look.y * s) : [look.x * s, look.y * s];   // (in a tank the mouse moves the crosshair first: tankfire.js)
    G.rig.orbit(lx, ly);
    G.combat.recoilView(dt);   // (the guns' recoil on the view, and its recovery: after the mouse, so a pull against the climb is counted; before the camera is placed)
  }

  const car = p.inCar;
  if (car) {
    car.setControls(I.value('accelerate'), I.value('brake'), I.axis('steerRight', 'steerLeft'), I.held('handbrake'), dt, false, true);
    // on a bike: pop a wheelie (hold the throttle in a low gear to keep it; brake or let go to drop it)
    if (car.spec.bike && I.hit('wheelie')) {
      if (car.wheelie) car.wheelie = false;
      else if (car.vF > 1.5) { car.wheelie = true; G.hud.toast('WHEELIE', `Hold ${kn('accelerate')} · brake to drop it`); }
      else G.hud.toast('WHEELIE', `Get moving first, then ${kn('wheelie')}`);
    }
  }
  _worldPeds.length = 0;
  for (const q of G.peds.list) _worldPeds.push(q);
  for (const o of G.combat.officers.list) if (o.mode !== 'down') _worldPeds.push(o);
  for (const e of G.ejected.list) _worldPeds.push(e);
  G.worldPeds = _worldPeds; p.room ||= G.combat.room;
  const P0 = G.playerPos();
  G.aiw.begin(dt, G.cars, _worldPeds, car || heli ? null : p, P0.x, P0.z);
  for (const ai of G.ais) ai.update(dt);

  for (const c of G.cars) { c.impact = 0; c.vx0 = c.vx; c.vz0 = c.vz; } // (the speed before a crash: a thrown rider keeps it)
  const awake = sleepCars(P0);
  stepVehicles(awake, ASLEEP, dt, grid);   // (physics/vehicles.js)
  for (const c of G.cars) if (c.impact > 3) G.aiw.emit('crash', c.x, c.z, c, Math.min(1.5, c.impact / 9));   // (whoever is near hears it, and looks: ai/world.js)
  for (const c of G.cars) c.syncMesh(dt, !c.offView); // (out of view: only what the game reads, see cullCars)
  updateDamage(dt, car, G.cars, G.player);                              // (dents going in, glass falling: cardamage.js)
  G.occupants.update(dt);
  around.cars = G.cars; G.crashfx.update(dt); G.bodies.update(dt, G.cars, P0); G.props.update(dt);   // (sparks and dust where they met; what has come off them: physics/)
  for (const c of G.cars) if (c.landed) { landed(c, c.landed); c.landed = 0; }
  if (!car && !G.dying && !heli) p.update(dt, I, grid, G.cars, G.rig);
  else if (!car && G.dying?.death) { p.x = G.dying.death.px; p.z = G.dying.death.pz; } // the camera follows a body that slides on

  const P = G.playerPos();
  G.aircraft.update(dt, P);
  for (const c of G.cars) if (Math.abs(c.x - P.x) < 70 && Math.abs(c.z - P.z) < 70) G.fx.car(c, dt); // exhaust, tyre smoke, skid marks
  const hits = G.peds.update(dt, G.cars, P.x, P.z);
  for (const { ped, car: by } of hits) G.sound.impacts?.runOver(ped.x, ground.y(ped.x, ped.z), ped.z, ped.hitInfo?.speed ?? by.speed);
  G.hidden = !G.aircraft.pilot && G.hideouts.check(P);   // (nobody hides in the air)
  G.police.update(dt, G, P);
  G.cheats.update();   // (God Mode keeps health and ammunition full)
  G.combat.update(dt, P);
  stationGuards(G, P, dt);
  gunsmith(G, P, dt);
  G.tank.update(dt, I);
  G.ejected.update(dt, P);
  G.doors.update(dt);
  G.deaths.update(dt); G.riders.update(dt, P); G.fx.update(dt); G.carfire.update(dt);
  if (G.dying?.board && G.dying.thrown) boardingStep();
  if (G.dying?.board?.kind === 'in' && G.dying.thrown && G.dying.death.plan && G.dying.death.tc >= G.dying.death.plan.at('control')) finishEnter();   // (both hands on the wheel: the car is his)
  if (G.dying?.thrown && G.dying.death.done) { // he is back on his feet, or at the wheel
    if (G.dying.board?.kind === 'in') finishEnter();
    else if (G.dying.board?.kind === 'jack') { p.heading = G.dying.death.yaw; p.x = G.dying.death.px; p.z = G.dying.death.pz; afterJack(G.dying.board); }
    else if (G.dying.board?.kind === 'unseat') { const b = G.dying.board; endDying(); if (!climbOn(b.car, b.swap, false)) { sitDown(b.car, b.swap); b.car.seatHide = 0; } }
    else { if (G.dying.board) G.doors.free(G.dying.board.car, 0.2); p.heading = G.dying.death.yaw; p.x = G.dying.death.px; p.z = G.dying.death.pz; endDying(); }
  }
  G.response.update(dt, P);

  if (car) for (const hit of hits) if (hit.car === car) G.wanted.crime(hit.ped.dead ? 'murder' : 'hitPed', { x: hit.ped.x, z: hit.ped.z, victim: hit.ped });
  if (car && car.impact > 4) {
    const s = car.impact; G.sound.crash(s, car); G.rig.shake = Math.min(1, s / 15); Input.rumble(Math.min(1, s / 12), Math.min(1, s / 18), 120 + s * 15);
    G.missions.onImpact(car, s);
    const o = car.impactKind === 'car' ? car.impactWith : null;
    if (o?.driver && ranInto(car, o)) { // (a patrol car that rams him is not his crime)
      if (o.police || o.army) G.wanted.crime('hitPoliceCar', { told: true }); else if (s > TRAFFIC.crash) G.wanted.crime('crash');
    }
    if (car.health <= 0) G.hud.toast('CAR WRECKED', 'Find another one', true);
    if (car.spec.bike && s > 7 && p.inCar === car) throwRider(car, s); // a hard crash on two wheels throws the rider off
  }

  G.wanted.driving(dt, car ? {
    speed: P.x < -312 || P.z > 262 ? Math.min(P.speed, 20) : P.speed, // nobody minds speed out on the highway
    walk: !!city.sidewalks.pointIn(car.x, car.z), slip: car.slip,
  } : {});
  G.wanted.update(dt);     // (after every unit has looked: the state changes here, once a frame)
  G.hideouts.show(dt); G.stars.update();
  if (mortal()) return;
  if (G.wanted.arrested && !G.dying) return arrested();

  // keep traffic and patrols around the player
  recycleT -= dt;
  if (recycleT <= 0) {
    recycleT = 0.5;
    for (const a of [...G.ais]) {
      if (!a.car.traffic) continue;
      const d = dist(a.car.x, a.car.z, P.x, P.z);
      const cop = G.police.cops.find((c) => c.car === a.car);
      if (d > (!cop ? 170 : cop.state === 'patrol' ? 240 : 340)) G.removeAI(a.car);   // (one that has been left far behind makes room for one that is nearer)
      else if (!cop && d > 55 && (a.stillT > 25 || a.car.health <= 0)) G.removeAI(a.car); // jammed or wrecked and out of sight
    }
    for (const c of G.cars.filter((c) => c.abandoned && c !== G.player.inCar && dist(c.x, c.z, P.x, P.z) > 200)) {
      c.remove(scene); G.cars = G.cars.filter((o) => o !== c); // clear away dead drivers' cars
    }
    const civ = G.ais.filter((a) => a.car.traffic && !a.car.police).length;
    if (civ < G.gfx.traffic) spawnTraffic(P.x, P.z, G.state === 'play' && performance.now() > 4000 ? 90 : 20, 150);
    if (G.police.cars < Math.max(G.wanted.alert ? 4 : 2, G.wanted.response.cars)) { const W = G.wanted, at = W.level ? W.known : P; spawnTraffic(at.x, at.z, 100, 220, true); }   // (sent to where he was last known)
  }

  // prompts
  if (!car && !G.dying && !p.walk) {   // (nobody climbs on a bike while he is flat on the road)
    const near = G.cars.find((c) => Math.abs(c.x - p.x) < 12 && Math.abs(c.z - p.z) < 12 && c.distTo(p.x, p.z) < 2.2);
    if (near) G.hud.prompt(kn('interact'), near.driver instanceof AIDriver ? 'STEAL CAR' : 'GET IN');
    if (G.combat.takedown.offer(dt)) G.hud.prompt(kn('reload'), 'SILENT KILL', I.raw('reload'));
  }
  G.bank.update(dt, I);   // (after the prompts: indoors its own is the one that counts)
  G.missions.update(dt);
  G.places.update(dt); G.pins.update(dt, camera);

  G.hud.districtName = havana.districtAt(P.x, P.z); // a district of the city (or its river, sea, harbour), else the country's region
  // first person: from Calvin's eyes, or the driver's head; not through the rifle scope, not leaning out of a car to shoot, not while he falls, nor in the silent kill (his eyes would be in the other man's back)
  const first = G.rig.first && !G.dying && !G.combat.takedown.on && !G.aircraft.pilot && !G.combat.scopeFov && !(car && G.combat.driveBy);
  if (car) car.fpv = first; else if (G.playerCar) G.playerCar.fpv = false;
  { const cut = first && car && !car.spec.bike ? 0.1 : 0.25; if (camera.near !== cut) { camera.near = cut; camera.updateProjectionMatrix(); } }   // (at the wheel the pillar, the visor and the edge of the roof are closer to his eyes than 25 cm)
  p.human.mesh.material.visible = true;   // (first person: his own body is drawn too: the camera sits inside his head, whose inside faces away and is not drawn, and the near plane cuts the neck and shoulders, so what shows is his arms, his hands on the gun, and his chest and feet when he looks down)
  G.rig.update(dt, {
    fp: first, eye: first && car ? carEye(car) : null,
    x: P.x, z: P.z, ground: heli ? heli.y - 1.5 : ground.y(P.x, P.z), heading: P.heading, vF: P.vF, inCar: !!car || !!heli, len: car ? car.spec.len : heli ? 18 : 0, wid: car ? car.spec.wid : 0, air: !!heli,
    lift: car ? 0 : p.y, crouch: car ? 0 : p.crouch, aim: car ? G.combat.driveBy : heli ? false : G.combat.armed, zoom: heli ? false : G.combat.zoom,
    scope: G.combat.scopeFov, shoulder: car ? G.driveby.k : 0,
  }, grid);
  p.human.mesh.material.userData.first.value = first && car && camera.position.distanceToSquared(_eye) < 0.09 ? 1 : 0;   // (once the camera has come to his eyes: peopleshader.js)
  sane(p);
  G.combat.shoot(dt, I);
  G.screenfx.update(dt, G.combat.health, !!G.dying && !G.dying.thrown);
  G.sound.update(car, G.police.cops.reduce((m, c) => (c.car.siren ? Math.max(m, 1 - dist(c.car.x, c.car.z, P.x, P.z) / 120) : m), 0));
  G.sound.cars?.update(dt, G, camera); G.sound.impacts?.update(dt, G, camera); G.sound.weapons?.update(dt, G);
  if (car && I.hit('radio')) G.sound.cars?.play('Radio_Knob', { view: 'Int', gain: G.sound.cars.fp > 0.5 ? 1 : 0.5 });
  G.radio.update(I.hit('radio'), I.hit('song'));
  G.hud.update(G, dt);
  G.cues.update(dt);
}

// ---------------------------------------------------------------- loop
const _eye = new THREE.Vector3();
/** How far the driver's eyes are raised above where the seated figure's head is, so that he sees over the dashboard (m): more in the open cars, which have no roof over him. */
const eyeRise = (model) => (model === 'taxi' || model === 'cabrio' ? 0.07 : model === 'muscle' ? 0.07 : 0.06) + store.get('eyeCar') / 100;   // (the setting is in cm)
/** Where the driver's eyes are, in the world: the head of the figure in the seat (car.js: seat.children[0] is the figure, in the car body's frame). */
function carEye(car) {
  const m = car.seat?.children[0]; if (!m) return null;
  _eye.set(m.position.x, m.position.y + 1.6 * (m.scale.y || 1) + eyeRise(car.model), m.position.z + 0.08);   // (a little above the seated figure's head: he sees over the dashboard)
  car.seat.updateWorldMatrix(true, false);
  return car.seat.localToWorld(_eye);
}

// ---------------------------------------------------------------- parked cars asleep
// A car nobody drives, standing still, far from the player, is asleep: its physics is not stepped (most of the island's cars are parked,
// and each was stepped up to six times a frame, every step asking the ground for its slope), and two sleeping cars are not tested against
// each other. Anything that moves it wakes it: a car that runs into it pushes it (the pair is still tested), a blast or a shot gives it
// speed, and the player coming within SLEEP_FAR of it. Returns the cars that are awake (the same list each frame).
const SLEEP_FAR = 120, SLEEP_V = 0.05, AWAKE = [], ASLEEP = [], _worldPeds = [];
function sleepCars(P) {
  AWAKE.length = 0; ASLEEP.length = 0;
  for (const c of G.cars) {
    const still = !c.driver && c !== G.player.inCar && Math.abs(c.vx) + Math.abs(c.vz) < SLEEP_V && Math.abs(c.yaw) < 0.02;
    c.asleep = still && (Math.abs(c.x - P.x) > SLEEP_FAR || Math.abs(c.z - P.z) > SLEEP_FAR);
    if (c.asleep) { c.vx = c.vz = c.yaw = 0; ASLEEP.push(c); } else AWAKE.push(c);
  }
  return AWAKE;
}

// ---------------------------------------------------------------- out of view (viewcull.js)
// Each frame, once the camera is placed: a car out of the (widened) view is taken out of the scene (park: not drawn, no shadow, its ~60
// parts' matrices not worked out again), and the next frame's syncMesh keeps only what the game reads (car.js). It still drives, collides and is driven
// as before. A car whose shadow falls into the picture counts as seen (view.caster). Never out of view: the player's car, and a car on fire or
// burnt out (carfire.js puts its flames on the model). A car coming back into view is put in place before it is drawn.
/** A car comes down on its springs after leaving the ground, at `v` m/s. */
function landed(c, v) {
  const mine = c === G.player.inCar, P = G.playerPos(), k = mine ? 1 : Math.max(0, 1 - Math.hypot(c.x - P.x, c.z - P.z) / 40);
  if (k > 0) G.sound.thud(Math.min(1.5, v * 0.22) * k);
  if (mine) { G.rig.shake = Math.max(G.rig.shake || 0, Math.min(0.8, v / 9)); Input.rumble(Math.min(1, v / 8), Math.min(1, v / 12), 130); }
  if (v > 5) c.health = Math.max(0, c.health - (v - 5) * 3);
}
function cullCars() {
  for (const c of G.cars) {
    const r = c.spec.len * 0.6 + 0.5;
    const seen = c.driver === 'player' || c.health <= 0 || !!c._fire || view.caster(c.x, ground.y(c.x, c.z) + 0.8, c.z, r, 2);
    if (seen === !c.offView) continue;
    c.offView = !seen;
    if (seen) { unpark(c.group); c.syncMesh(0); } else park(c.group);
  }
}
// The helicopters (the airport's and the police's, response.js buildHeli: their parts are never culled by three.js) are hidden while
// neither they nor their shadows are in view; they fly on as before.
function cullHelis() {
  for (const list of [G.aircraft?.list, G.response?.helis]) for (const h of list || []) {
    const p = h.group.position;
    showIf(h.group, view.caster(p.x, p.y + 1, p.z, 8, p.y + 3 - ground.y(p.x, p.z)));
  }
}
function startGame(fresh) {
  if (fresh) { G.save = { done: 0, pesos: 0, cash: START_CASH }; G.combat.initArms(); G.clock.set(START_HOUR); writeSave(); }
  G.wanted.reset('new game');
  G.bank.reset();
  G.putOnFoot(SAFEHOUSE.x, SAFEHOUSE.z, Math.PI);
  for (let i = 0; i < 20; i++) spawnTraffic(SAFEHOUSE.x, SAFEHOUSE.z, 25, 160);
  for (let i = 0; i < 2; i++) spawnTraffic(SAFEHOUSE.x, SAFEHOUSE.z, 100, 230, true);
  setState('play');
  G.hud.toast('HAVANA · 1970', 'Find the gold star and press E to start', false);
}

let last = performance.now(), lastRun = last, owed = 0, titleT = 0;
let focused = document.hasFocus();
addEventListener('focus', () => { focused = true; }); addEventListener('blur', () => { focused = false; });
function frame(now) {
  requestAnimationFrame(frame);
  let cap = store.get('fpsLimit');
  if (!focused && store.get('bgThrottle')) cap = cap > 0 ? Math.min(cap, BG_FPS) : BG_FPS; // "save power in the background": a window that is open but not in use is drawn slowly
  if (cap > 0) { // the frame-rate limit: a frame is drawn once enough display frames have gone by (on average exactly the cap, whatever the display's rate)
    owed += now - last; last = now;
    const step = 1000 / cap;
    if (owed < step - 0.5) return;
    owed = Math.min(owed - step, step);
  } else { last = now; owed = 0; }
  if (now - lastRun < 1.5) return;          // (two frames at once, after a hitch: no time has gone by, and what is worked out per second would be divided by nothing)
  if (now - lastRun > 250) Input.dropLook(); // the game stood still (a hitch, a hidden tab): the mouse moves made meanwhile are not a turn of the camera
  const dt = Math.min(0.05, (now - lastRun) / 1000); lastRun = now;
  const t0 = performance.now();
  advance(dt);
  G.gfx.pm.cpu(performance.now() - t0); // (the JavaScript time of the frame, for the performance monitor)
}
/** The main menu and the pause menu from the arrow keys and the gamepad: up and down highlight a button, ENTER / A presses it. True if it pressed one. */
let navAt = -1, navIn = '';
function menuNav(id) {
  if (navIn !== id) { navIn = id; navAt = -1; }
  const btns = [...$(id).querySelectorAll('.mbtn')].filter((b) => b.offsetParent);
  const step = Input.menu('down') ? 1 : Input.menu('up') ? -1 : 0;
  if (step && btns.length) navAt = navAt < 0 ? (step > 0 ? 0 : btns.length - 1) : (navAt + step + btns.length) % btns.length;
  btns.forEach((b, i) => b.classList.toggle('nav', i === navAt));
  if (navAt >= 0 && btns[navAt] && Input.menu('ok')) { const b = btns[navAt]; navAt = -1; b.classList.remove('nav'); b.click(); return true; }
  return false;
}
function titleCam(dt) {
  titleT += dt * 0.05;
  camera.position.set(160 + Math.sin(titleT) * 140, 70, -80 + Math.cos(titleT) * 140); camera.lookAt(150, 0, -80);
}
function advance(dt) {
  const I = Input;
  I.poll(); // the gamepad, and the toggled actions
  switch (G.state) {
    case 'title': // (the living title scene and its panels: title/menu.js)
      if (G.title.keys(I)) break;
      if (menuNav('title')) break;
      if (G.title.sub !== 'main') break;
      if (I.menu('ok') || I.menu('start')) G.title.choose('play');
      else if (I.pressed('KeyN')) G.title.choose('new');
      else if (I.pressed('KeyS')) G.title.choose('settings');
      break;
    case 'play': play(dt); break;
    case 'shop': if (!G.places.shopKeys(I)) G.leaveShop(); break;
    case 'pause': {
      if (menuNav('pause')) break;
      const nav = $('pause').querySelector('.nav'); if (nav !== G.pauseNav) { G.pauseNav = nav; if (nav) G.menu.sfx('hover'); } // (the keyboard / controller highlight)
      G.gfx.menuKeys(I);
      if (I.hit('pause') || I.menu('back') || I.menu('start')) resume();
      else if (I.pressed('KeyS')) G.openSettings('pause');
      else if (I.pressed('KeyN')) deleteSave();
      break;
    }
    case 'settings':
      G.menu.update(I); // (opened from the main menu, the title scene goes on behind it: below)
      break;
    case 'bigmap':
      G.hud.mapKeys(I);
      if (I.hit('map') || I.pressed('Escape') || I.pressed('Pad1')) { setState('play'); G.lockMouse(); }
      break;
    case 'brief':
      if (I.menu('ok')) { setState('play'); G.missions.begin(G.pendingMission); }
      else if (I.menu('back')) setState('play');
      break;
    case 'result': if (I.menu('ok')) afterResult(false); else if (I.pressed('KeyR') || I.pressed('Pad3')) afterResult(true); break;
    case 'ending': if (I.menu('ok')) setState('play'); break;
  }
  // The main menu (and the full settings screen opened from it) shows the title scene, not the city: draw that and nothing else.
  if (G.title?.active && (G.state === 'title' || (G.state === 'settings' && G.settingsBack === 'title'))) {
    if (!G.title.warmed) { // once, under the loading screen: one frame of the city, so its shaders are built before PLAY
      G.title.warmed = true; titleCam(0); G.clock.update(0, G.playerPos()); G.gfx.light(G.playerPos()); city.update(0, camera); G.gfx.render(0);
    }
    G.title.frame(dt);
    Input.endFrame();
    return;
  }
  const P = G.playerPos(); G.sound.cars?.awake(G.state === 'play'); G.sound.outdoors();
  G.clock.update(G.state === 'play' ? G.dtPlay || 0 : 0, P); G.dtPlay = 0;
  G.gfx.light(P);
  if (G.debugCam) { const [x, y, z, tx, ty, tz] = G.debugCam; camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); } // fly-by for checking the island (set in the console)
  // the camera is placed for this frame: what it sees, and which way the shadows fall (viewcull.js; no shadows, nothing out of view casts into it)
  { const sh = G.gfx.shadows, on = renderer.shadowMap.enabled && sh?.csm && sh.sun.intensity > 0.01; sh?.place(G.clock.sunVec); view.set(camera).setLight(on ? sh.csm.lightDirection : null); } // (shadows.js: no sun, no shadow maps)
  city.update(dt, camera);
  { // the grass round the camera: what walks or drives through it presses it down (grass.js)
    const pushers = [], px = camera.position.x, pz = camera.position.z, me = G.player;
    if (me && !me.inCar) pushers.push([me.x, me.z, 0.45]);
    for (const c of G.cars) if (Math.abs(c.x - px) < 40 && Math.abs(c.z - pz) < 40) { const fx = Math.sin(c.heading), fz = Math.cos(c.heading), L = (c.spec?.len || 4.4) * 0.3; pushers.push([c.x + fx * L, c.z + fz * L, 1.15], [c.x - fx * L, c.z - fz * L, 1.15]); }
    city.grass.update(dt, camera, pushers);
  }
  island.update(camera, dt, scene.fog.far * 1.05, G.state === 'title' ? 12 : 5);
  G.signals.update(dt, G.cars, camera.position.x, camera.position.z); G.aidebug.update(dt);
  cullCars(); cullHelis(); G.peds.crowd.cull(); // what is out of the camera's view is left out (viewcull.js)
  G.gfx.render(dt);
  Input.endFrame();
}
await progress(0.97, 'The sun goes down over Havana');
installUiStyle(); // the windows in the menu's language (uistyles.js): last, when every piece of the interface is on the page
G.title = new TitleMenu(G, renderer, (fresh) => playGame(fresh)); // the main menu over its living scene (title/): PLAY and NEW GAME come back here
onGlass((level, x, z) => { const P = G.playerPos(), k = Math.max(0, 1 - Math.hypot(x - P.x, z - P.z) / 70); G.sound.glassBreak?.(level * k * k); });
G.damageStats = damageStats; loadCrash(); primeAhead(() => G.cars, () => G.state !== 'play');   // (0.9 MB, while the menu is up)
ready((o) => G.gfx.ahead(o)); fetchEngines(); readyCabins();   // (what is under the bonnets: in the graphics card before anybody crashes)
for (const c of G.cars) c.syncMesh(0); // every vehicle where it really is: play does this each frame, the main menu does not (unplaced bikes piled up at 0,0)
freezeStatics(scene); // the scenery that never moves keeps its matrices: they are not worked out again every frame (statics.js)
setState('title');
await Promise.race([lighthouseLoaded(), new Promise((r) => setTimeout(r, 4000))]); // (its shaders are built with the rest, under the loading screen)
G.soundsReady = preloadSounds([...G.combat.owned]);   // (audio.js: the recorded sounds. Not before: they would hold up the loading. The menu is up from here on, and PLAY waits for them if it must, title/menu.js)
weldShadows(renderer, scene, new Set([...G.cars.map((c) => c.group), G.player.mesh]), G.soundsReady);   // (the scenery's shadows, the same with half the work: shadowweld.js. Worked out after the sounds, which it would hold up)
requestAnimationFrame(frame);
window.G = G; // handy for debugging in the console
G.advance = (frames = 1, dt = 1 / 60) => { for (let i = 0; i < frames; i++) advance(dt); };
G.view = view; // (G.view.occ.enabled = false turns the occlusion culling off, G.view.occ.stats says what it did last frame)
G.title.hold(true); // the loading screen is up over the menu: the menu takes no keys and keeps its title back until it has gone
await finish({ onStart: () => G.title?.unlockSound(true), onGone: () => G.title?.hold(false) });
warmGunImages(); // the weapons' 3D pictures, drawn one by one on the title screen (gunicons.js)
