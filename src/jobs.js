// Taxi fares: a reason to drive the whole city. In the taxi, T puts the LIBRE sign up. A fare waits on the kerb at one of the city's real
// places (the Capitolio, the Hotel Nacional, the university, Colón cemetery, the stadium, Coney Island...), stop beside them and they walk
// over and get in; drive them across town before the meter's time runs out. The quoted fare is paid on arrival, plus a tip that shrinks
// with every crash, slide, kerb and hard stop. A chase scares them out of the car. Pay goes into the pocket (G.save.cash): the gun
// shop and the hospital; the passage fund stays the story's.
import * as THREE from 'three';
import { ANCHORS } from './world.js';
import { findRoute } from './route.js';
import { dist } from './util.js';

/** The places a fare asks for: an anchor (moved onto its street by snapAnchors) and the name the passenger gives. */
const STOPS = [
  ['capitolio', 'CAPITOLIO'], ['catedral', 'PLAZA DE LA CATEDRAL'], ['plazaVieja', 'PLAZA VIEJA'], ['plazaArmas', 'PLAZA DE ARMAS'],
  ['punta', 'LA PUNTA'], ['parqueCentral', 'PARQUE CENTRAL'], ['fraternidad', 'PARQUE DE LA FRATERNIDAD'], ['chinatown', 'BARRIO CHINO'],
  ['neptuno', 'CALLE NEPTUNO'], ['muelle', 'MUELLE DE LUZ'], ['almacen', 'AVENIDA DEL PUERTO'], ['estacion', 'ESTACIÓN CENTRAL'],
  ['malecon1', 'EL MALECÓN'], ['nacional', 'HOTEL NACIONAL'], ['focsa', 'EDIFICIO FOCSA'], ['universidad', 'UNIVERSIDAD'],
  ['cementerio', 'CEMENTERIO DE COLÓN'], ['riviera', 'HOTEL RIVIERA'], ['revolucion', 'PLAZA DE LA REVOLUCIÓN'],
  ['estadio', 'ESTADIO LATINOAMERICANO'], ['miramar', 'MIRAMAR · QUINTA AVENIDA'], ['malecon0', 'LA PUNTILLA'], ['coney', 'CONEY ISLAND'],
];
/** What they say as they get in ("To the Hotel Nacional, please"), in turn. */
const ASK = ['%s, por favor.', 'Lléveme a %s, compañero.', '%s. Y rápido.', 'A %s, sin prisa.', '%s, por favor. Tengo una cita.'];
/** "PLAZA DE LA REVOLUCIÓN" → "Plaza de la Revolución" */
const nice = (s) => s.toLowerCase().replace(/(^|[\s·])(\p{L})/gu, (m, a, c) => a + c.toUpperCase()).replace(/ (De|La|Del|Las|Los|El)(?= )/g, (m) => m.toLowerCase());

const STAND_R = 12;   // metres from the fare at which the taxi counts as stopped for them
const DROP_R = 15;    // metres from the drop-off
const WALK = 1.6;     // m/s, the passenger's walk to and from the car
const LEAVE_T = 15;   // seconds a passenger waits in an empty taxi before giving up

function beam(color) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const col = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 40, 20, 1, true).translate(0, 20, 0), m);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 3, 32).rotateX(-Math.PI / 2).translate(0, 0.2, 0), m.clone());
  ring.material.opacity = 0.8;
  g.add(col, ring); g.visible = false; return g;
}

export class Jobs {
  constructor(g) {
    this.g = g; this.duty = false; this.fare = null; this.streak = 0; this.nextT = 0; this.walkers = [];
    // every stop: the point on its street, the street's heading, and a spot on the pavement beside it
    this.stops = STOPS.map(([key, name]) => { const a = ANCHORS[key]; return { key, name, x: a[0], z: a[1], h: a[2], kerb: this.kerb(a) }; });
    g.city.pois = [...(g.city.pois || []), ...this.stops.map((s) => ({ x: s.x, z: s.z, icon: 'taxi' }))]; // taxi stands on the map
    this.pickMark = beam('#f2c14e'); this.dropMark = beam('#ff3b3b');
    g.scene.add(this.pickMark, this.dropMark);
  }

  /** A spot on the pavement beside a street point: the nearer side, a step in from the kerb. */
  kerb(a) {
    const sw = this.g.city.sidewalks, rx = -Math.cos(a[2]), rz = Math.sin(a[2]);
    for (let d = 2.5; d < 16; d += 0.5) for (const s of [1, -1]) {
      if (sw.pointIn(a[0] + rx * d * s, a[1] + rz * d * s)) return [a[0] + rx * (d + 1.1) * s, a[1] + rz * (d + 1.1) * s];
    }
    return [a[0] + rx * 6, a[1] + rz * 6];
  }

  get taxi() { const c = this.g.player.inCar; return c && c.model === 'taxi' ? c : null; }
  /** The minimap's star while on duty: the fare waiting, or where they are going. */
  get target() {
    if (!this.duty || !this.fare) return null;
    const s = this.fare.aboard ? this.fare.to : this.fare.from;
    return [s.x, s.z];
  }
  /** On the way to the drop-off (the star turns red). */
  get carrying() { return !!this.fare?.aboard; }

  toggle() {
    const g = this.g;
    if (this.duty) return this.stop('OFF DUTY', this.fare?.aboard ? 'The passenger gets out, unpaid' : 'The LIBRE sign comes down');
    if (g.missions.active) return g.hud.toast('NOT NOW', 'Finish the job first', true);
    if (!this.taxi) return g.hud.toast('YOU NEED A TAXI', 'Your own cab waits at the safehouse', true);
    this.duty = true; this.streak = 0; this.nextT = 1.2;
    g.hud.toast('TAXI · ON DUTY', 'Fares wait at the city’s landmarks · T to stop');
    g.hud.jobCard('LIBRE'); g.hud.objective('Wait for a call…', ''); g.hud.missionExtra('', null);
  }

  /** Ends the shift (a story mission, an arrest, the player's own choice). */
  stop(es, en, red = false) {
    if (!this.duty) return;
    this.dropFare(true);
    this.duty = false; this.pickMark.visible = this.dropMark.visible = false;
    if (!this.g.missions.active) this.g.hud.mission(-1);
    if (es) this.g.hud.toast(es, en, red);
  }

  /** Takes a pedestrian off the pavement to play the fare (one far from the player, so nobody sees them vanish). */
  borrow(x, z, heading) {
    const P = this.g.playerPos(); let best = null, bd = -1;
    for (const p of this.g.peds.list) {
      if (p.fare || p.down || !p.b) continue;
      const d = dist(p.x, p.z, P.x, P.z); if (d > bd) { bd = d; best = p; }
    }
    if (!best) return null;
    Object.assign(best, { fare: true, x, z, heading, ox: 0, oz: 0, fleeT: 0, pause: 0 });
    return best;
  }
  /** Back to the crowd: onto the walk round the nearest block, from where they stand (or out of sight if they got into the car). */
  release(p, gone) {
    p.fare = false;
    const peds = this.g.peds, P = this.g.playerPos();
    if (gone) { peds.respawn(p, P.x, P.z, 70, 115); return; }
    let b = null, bd = Infinity;
    for (const q of peds.blocks) { const d = (q.cx - p.x) ** 2 + (q.cz - p.z) ** 2; if (d < bd) { bd = d; b = q; } }
    if (!b) { p.b = null; return; }
    // into the block's frame (ring() turns (lx, lz) by c, s), then along its walk to the nearest point
    const dx = p.x - b.cx, dz = p.z - b.cz, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
    const x0 = -b.hw + 1.3, x1 = b.hw - 1.3, z0 = -b.hd + 1.3, z1 = b.hd - 1.3, w = x1 - x0, h = z1 - z0;
    const cx = Math.max(x0, Math.min(x1, lx)), cz = Math.max(z0, Math.min(z1, lz));
    const e = [[Math.abs(cz - z0), cx - x0], [Math.abs(cx - x1), w + cz - z0], [Math.abs(cz - z1), w + h + x1 - cx], [Math.abs(cx - x0), 2 * w + h + z1 - cz]];
    const s = e.reduce((m, q) => (q[0] < m[0] ? q : m))[1];
    const [rx, rz] = peds.ring(b, s);
    Object.assign(p, { b, s, ox: p.x - rx, oz: p.z - rz, dir: Math.random() < 0.5 ? 1 : -1, pause: 0 });
  }

  /** A new call: somebody waiting not too far from the player. */
  newFare() {
    const P = this.g.playerPos(), last = this.fare?.to;
    const pool = this.stops.filter((s) => s !== last && dist(s.x, s.z, P.x, P.z) > 140);
    const near = pool.filter((s) => dist(s.x, s.z, P.x, P.z) < 950);
    const list = near.length ? near : pool.sort((a, b) => dist(a.x, a.z, P.x, P.z) - dist(b.x, b.z, P.x, P.z)).slice(0, 3);
    const from = list[Math.floor(Math.random() * list.length)];
    const ped = this.borrow(from.kerb[0], from.kerb[1], Math.atan2(from.x - from.kerb[0], from.z - from.kerb[1]));
    this.fare = { from, to: null, ped, aboard: false, walking: false, comfort: 100, timer: null, quote: 0, outT: 0, chaseT: 0, scareT: 0, vF: 0 };
    this.g.hud.jobCard('LIBRE');
    this.g.hud.objective(`Pick up the fare at ${from.name}`, 'Stop beside them · they get in by themselves');
    this.g.hud.toast('A FARE IS WAITING', from.name); this.g.sound.ding();
  }

  /** Where they want to go: somewhere across town, and what the trip pays. */
  board() {
    const f = this.fare, g = this.g;
    const far = this.stops.filter((s) => s !== f.from && dist(s.x, s.z, f.from.x, f.from.z) > 450);
    const pick = far.filter((s) => dist(s.x, s.z, f.from.x, f.from.z) < 2600);
    const list = pick.length ? pick : far;
    f.to = list[Math.floor(Math.random() * list.length)];
    const r = findRoute(g.graph, f.from.x, f.from.z, f.to.x, f.to.z), len = r ? r.length : dist(f.from.x, f.from.z, f.to.x, f.to.z) * 1.3;
    f.quote = Math.round(6 + len * 0.016); f.len = len;
    f.timer = Math.round(30 + len / 9.5); f.limit = f.timer;
    f.aboard = true; f.walking = false; f.car = this.taxi;
    if (f.ped) { this.release(f.ped, true); f.ped = null; }
    const say = ASK[Math.floor(Math.random() * ASK.length)].replace('%s', nice(f.to.name));
    g.hud.jobCard('OCUPADO');
    g.hud.objective(`Take the fare to ${f.to.name}`, `“${say}” · $${f.quote} quoted · smooth driving earns a tip`);
    g.hud.toast('PASSENGER ABOARD', `${f.to.name} · ${(len / 1000).toFixed(1)} km`); g.sound.ding();
  }

  /** Arrived: they pay and climb out on the pavement side. */
  pay() {
    const f = this.fare, g = this.g, car = this.taxi || g.player.inCar;
    const late = f.timer <= 0, fare = late ? Math.round(f.quote * 0.7) : f.quote;
    const tip = late ? 0 : Math.round(f.quote * 0.45 * (f.comfort / 100) ** 1.5);
    this.streak++;
    const bonus = this.streak % 5 === 0 ? 40 : 0;
    g.save.cash = (g.save.cash || 0) + fare + tip + bonus;
    g.save.fares = (g.save.fares || 0) + 1; g.save.taxi = (g.save.taxi || 0) + fare + tip + bonus;
    g.writeSave?.();
    g.hud.toast(`+$${fare + tip + bonus}`, `FARE $${fare}${late ? ' (late)' : ''} · TIP $${tip}${bonus ? ` · 5 IN A ROW +$${bonus}` : ''}`);
    g.sound.ding();
    if (car) this.getOut(car, f.to.kerb);
    this.fare = null; this.dropMark.visible = false;
    this.nextT = 4;
    g.hud.jobCard('LIBRE'); g.hud.objective('Wait for a call…', `${this.streak} fare${this.streak > 1 ? 's' : ''} this shift`); g.hud.missionExtra('', null);
  }

  /** The passenger climbs out of the back door on the side towards (kx, kz) and walks off along the pavement. */
  getOut(car, [kx, kz]) {
    const rx = -Math.cos(car.heading), rz = Math.sin(car.heading), side = (kx - car.x) * rx + (kz - car.z) * rz >= 0 ? 1 : -1;
    const x = car.x + rx * side * 1.5 - Math.sin(car.heading) * 0.6, z = car.z + rz * side * 1.5 - Math.cos(car.heading) * 0.6;
    const p = this.borrow(x, z, Math.atan2(rx * side, rz * side));
    if (p) this.walkers.push({ p, to: [x + rx * side * 4 + Math.sin(car.heading) * 2, z + rz * side * 4 + Math.cos(car.heading) * 2], t: 5 });
  }

  /** The fare is off: in the car they get out where they are (unpaid); on the kerb they walk off. */
  dropFare(silent, es, en) {
    const f = this.fare; if (!f) return;
    if (f.ped) this.release(f.ped, false);
    const car = f.car;
    if (f.aboard && car && car.health > 0) { // out by the pavement side (the kerb of the nearest stop's street will do: the right-hand side)
      const rx = -Math.cos(car.heading), rz = Math.sin(car.heading); this.getOut(car, [car.x + rx * 5, car.z + rz * 5]);
    }
    this.fare = null; this.streak = 0; this.nextT = 6;
    this.pickMark.visible = this.dropMark.visible = false;
    if (!silent) { this.g.hud.toast(es, en, true); this.g.hud.jobCard('LIBRE'); this.g.hud.objective('Wait for a call…', ''); this.g.hud.missionExtra('', null); }
  }

  /** A pedestrian knocked down, a crash: the passenger's nerves (and the tip) suffer. */
  scare(n) { const f = this.fare; if (f?.aboard) { f.comfort = Math.max(0, f.comfort - n); if (f.scareT <= 0 && n > 6) { f.scareT = 4; this.g.hud.toast('¡CUIDADO!', 'The passenger grips the seat'); } } }
  onImpact(car, s) { if (car === this.fare?.car && s > 2) this.scare(Math.min(40, s * 3)); }

  update(dt) {
    const g = this.g, I = g.input;
    // passengers who got out walk off, then join the crowd
    for (const w of this.walkers) {
      const p = w.p, dx = w.to[0] - p.x, dz = w.to[1] - p.z, d = Math.hypot(dx, dz);
      w.t -= dt;
      if (d > 0.3) { const k = Math.min(1, (WALK * dt) / d); p.x += dx * k; p.z += dz * k; p.heading = Math.atan2(dx, dz); }
      if (w.t <= 0 || d <= 0.3) { this.release(p, false); w.done = true; }
    }
    if (this.walkers.some((w) => w.done)) this.walkers = this.walkers.filter((w) => !w.done);

    const taxi = this.taxi;
    if (g.state === 'play' && I.pressed('KeyT') && !g.dying) this.toggle();
    if (!this.duty) {
      if (taxi && !g.missions.active && Math.abs(taxi.vF) < 1 && !g.hud.promptSet) g.hud.prompt('T', 'TAXI DUTY'); // (a mission's START prompt comes first)
      return;
    }
    if (g.missions.active) return this.stop('OFF DUTY', 'A job came first');
    if (g.dying) return this.stop();

    let f = this.fare;
    if (!f) { this.nextT -= dt; if (this.nextT <= 0) this.newFare(); f = this.fare; if (!f) return; }
    const t = performance.now() / 1000;
    for (const mk of [this.pickMark, this.dropMark]) mk.children[0].material.opacity = 0.22 + Math.sin(t * 3) * 0.08;
    f.scareT -= dt;

    if (!f.aboard) {
      const s = f.from, p = f.ped;
      this.pickMark.visible = true; this.pickMark.position.set(s.kerb[0], 0, s.kerb[1]); this.dropMark.visible = false;
      if (!p) { if (taxi && dist(taxi.x, taxi.z, s.kerb[0], s.kerb[1]) < STAND_R && Math.abs(taxi.vF) < 1.5) this.board(); return; } // (nobody free to play them: they are simply in)
      const d = dist(taxi?.x ?? 1e9, taxi?.z ?? 1e9, p.x, p.z);
      if (taxi && d < STAND_R && Math.abs(taxi.vF) < 1.5) f.walking = true;
      else if (!taxi || d > STAND_R + 8) f.walking = false;
      if (f.walking) { // to the nearer side of the car, by the back door
        const rx = -Math.cos(taxi.heading), rz = Math.sin(taxi.heading), side = (p.x - taxi.x) * rx + (p.z - taxi.z) * rz >= 0 ? 1 : -1;
        const tx = taxi.x + rx * side * 1.35 - Math.sin(taxi.heading) * 0.7, tz = taxi.z + rz * side * 1.35 - Math.cos(taxi.heading) * 0.7;
        const dx = tx - p.x, dz = tz - p.z, dd = Math.hypot(dx, dz);
        if (dd < 0.45) { this.board(); return; }
        const k = Math.min(1, (WALK * 1.25 * dt) / dd); p.x += dx * k; p.z += dz * k; p.heading = Math.atan2(dx, dz);
        g.hud.missionExtra('<div>THE FARE IS GETTING IN…</div>', null);
      } else {
        p.heading = Math.atan2(s.x - p.x, s.z - p.z); // watching the street for a cab
        g.hud.missionExtra(taxi ? '' : '<div class="warn">GET BACK IN THE TAXI</div>', null);
      }
      return;
    }

    // a passenger aboard
    const s = f.to;
    this.pickMark.visible = false; this.dropMark.visible = true; this.dropMark.position.set(s.x, 0, s.z);
    f.timer -= dt;
    if (taxi !== f.car) {
      f.outT += dt;
      if (f.outT > LEAVE_T || g.player.inCar) return this.dropFare(false, 'THE FARE WALKED OFF', 'Never leave a passenger waiting');
      g.hud.missionExtra(`<div class="warn">GET BACK IN THE TAXI · ${Math.ceil(LEAVE_T - f.outT)}</div>`, f.timer);
      return;
    }
    f.outT = 0;
    if (taxi.health <= 0) return this.dropFare(false, 'THE FARE FLED', 'The taxi is wrecked');
    if (g.wanted.level > 0) { f.chaseT += dt; if (f.chaseT > 3) return this.dropFare(false, '“¡ME BAJO AQUÍ!”', 'The police scared the fare out of the car'); }
    else f.chaseT = 0;
    // the ride: slides, the pavement and hard stops all cost comfort
    const acc = Math.abs(taxi.vF - f.vF) / Math.max(dt, 1e-3); f.vF = taxi.vF;
    let lose = 0;
    if (taxi.slip > 2.5) lose += 10;
    if (acc > 7.5 && dt < 0.1) lose += 8;
    if (g.city.sidewalks.pointIn(taxi.x, taxi.z)) lose += 18;
    f.comfort = Math.max(0, f.comfort - lose * dt);

    const d = dist(taxi.x, taxi.z, s.x, s.z);
    if (d < DROP_R && Math.abs(taxi.vF) < 1.5) return this.pay();
    const c = Math.round(f.comfort), cls = c > 60 ? 'ok' : 'warn';
    g.hud.missionExtra(`<div>FARE <b>$${f.timer > 0 ? f.quote : Math.round(f.quote * 0.7)}</b> &nbsp; TIP <b class="${cls}">$${f.timer > 0 ? Math.round(f.quote * 0.45 * (f.comfort / 100) ** 1.5) : 0}</b></div>`
      + `<div>RIDE <span class="bar"><span style="width:${c}%"></span></span></div>${d < 60 ? '<div>STOP BY THE KERB</div>' : ''}`, Math.max(0, f.timer));
  }
}
