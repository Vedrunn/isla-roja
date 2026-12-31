// The police test area: open the game with ?policelab and press PLAY. A crossing in the old town with patrol cars and house corners to hide behind, four
// officers who are after you, and nobody else: no traffic, no reinforcements, no helicopter. F2 starts it again, F4 changes the stars, F9 shows what they think.
// Nothing done here is saved. In the console: G.policelab.
import { Car } from './car.js';
import { STAR_AT } from './wantedconfig.js';

const NODE = 1536;                                 // the crossing (world.js RoadGraph)
/** What F4 goes through: the stars, and whether the player has used violence (from two stars that is what lets them shoot). */
const MODES = [{ stars: 2, violent: true, text: '★★ they may shoot' }, { stars: 1, violent: false, text: '★ they only want to arrest you' }];
// [street of the crossing, metres along it, metres to its right, turned by (radians)]
const CARS = [[0, 13, -1.6, 1.1], [1, 14, 1.8, 1.2], [2, 9, -2, 0.9]], MEN = [[0, 24, 2.5], [0, 27, -3], [1, 24, -2.5], [1, 28, 3]];

Storage.prototype.setItem = () => {};              // (the player's own saved game and settings stay as they were)

export function start(G) {
  if (G.policelab) { G.policelab.restart(); return G.policelab; }
  const O = G.combat.officers, P = G.police, C = G.combat, q = G.graph.nodes[NODE], L = { mode: 0, men: [], cars: [] };
  O.spawnBeat = () => null; O.spawnBackup = () => {}; O.deploy = () => {};
  Object.defineProperty(P, 'cars', { get: () => 99 }); Object.defineProperty(G.gfx, 'traffic', { configurable: true, get: () => 0 });   // (enough of both, main.js thinks: none are sent)

  const at = ([way, along, side]) => { const m = G.graph.nodes[q.adj[way % q.adj.length].to], l = Math.hypot(m.x - q.x, m.z - q.z), dx = (m.x - q.x) / l, dz = (m.z - q.z) / l; return { x: q.x + dx * along - dz * side, z: q.z + dz * along + dx * side, h: Math.atan2(dx, dz) }; };
  L.restart = () => {
    const M = MODES[L.mode], W = G.wanted;
    W.reset('police test area'); G.putOnFoot(q.x, q.z, at(MEN[0]).h);
    for (const a of [...G.ais]) if (a.car !== G.player.inCar) G.removeAI(a.car);
    for (const c of L.cars) { c.remove(G.scene); G.cars = G.cars.filter((o) => o !== c); }
    L.cars = CARS.map((c) => { const p = at(c), car = new Car(G.scene, { model: 'police', x: p.x, z: p.z, heading: p.h + c[3] }); G.cars.push(car); return car; });
    if (!C.owned.has('pistol')) C.give(C.weaponIndex('pistol')); C.ammo[C.weaponIndex('pistol')] = { clip: 12, spare: 108 };
    L.men = MEN.map((m) => { const p = at(m); return O.add(p.x, p.z, { mode: 'chase', heading: Math.atan2(q.x - p.x, q.z - p.z) }); });
    W.points = STAR_AT[M.stars]; W.violent = M.violent; W.sighting(); W.raise(M.stars, 'POLICE TEST AREA');
    L.el.innerHTML = `POLICE TEST AREA · ${M.text}<br>F2 start again · F4 stars · F9 what they think`;
  };
  L.el = Object.assign(document.createElement('div'), { id: 'policelab' });
  L.el.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:60;padding:5px 12px;text-align:center;pointer-events:none;background:rgba(8,12,16,.78);color:#dfe7ea;font:12px/1.5 ui-monospace,Consolas,monospace;border-radius:6px';
  document.body.append(L.el);
  addEventListener('keydown', (e) => {
    if (e.repeat || (e.code !== 'F2' && e.code !== 'F4') || e.altKey || G.state !== 'play') return;
    e.preventDefault(); if (e.code === 'F4') L.mode = (L.mode + 1) % MODES.length; L.restart();
  });
  L.restart();
  G.wanted.on('reset', (e) => { if (e.reason === 'arrest' || e.reason === 'killed') setTimeout(() => { if (G.state === 'play') L.restart(); }); });   // (arrested or dead: back here, not at the hospital)
  return (G.policelab = L);
}
