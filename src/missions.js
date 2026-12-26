// Eight missions built from a handful of step types: enterCar, goto, wait, follow, escape.
import { DRIVERS, vary } from './ai/personality.js';
import * as THREE from 'three';
import { SAFEHOUSE } from './config.js';
import { ANCHORS } from './world.js';
import { dist } from './util.js';

const S = SAFEHOUSE, A = ANCHORS; // A.name = [x, z, heading]: filled in when the street plan is built (world.js snapAnchors)
export const PASSAGE = 6500;

export const MISSIONS = [
  {
    title: 'THE DEAD MAN WALKS', sub: 'El muerto camina', reward: 400, start: A.safe,
    brief: ["Havana, July 1970. According to the papers, Calvin Hale drowned off the Malecón three days ago.",
      "A dead man can't draw attention. A dead man can't eat, either.",
      "Your contact has left a package at the monument in the Plaza Central. Pick it up and bring it to the Plaza de la Catedral without anyone noticing you."],
    setup: (g) => g.putOnFoot(S.x, S.z, Math.PI),
    steps: [
      { type: 'enterCar', text: 'Get in your car', hint: 'Walk to the car and press F' },
      { type: 'goto', at: A.capitolio, r: 7, car: true, text: 'Pick up the package at the monument', hint: 'Drive calmly — the police mind speeding and pavements' },
      { type: 'wait', at: A.capitolio, r: 8, time: 3, text: 'Collecting the package…', hint: 'Stay still' },
      { type: 'goto', at: A.catedral, r: 7, car: true, text: 'Leave it at the dead drop by the cathedral', hint: 'Follow the red star' },
    ],
  },
  {
    title: 'HARBOUR RUM', sub: 'Ron del puerto', reward: 700, start: A.plazaVieja,
    brief: ["Crates of unsealed rum are waiting in a warehouse in the port's industrial quarter.", "The bottles are fragile. The police have a good nose. The buyer in Chinatown won't wait."],
    setup: (g) => g.putInCar(...A.plazaVieja),
    steps: [
      { type: 'goto', at: A.almacen, r: 7, car: true, text: 'Drive to the harbour warehouse', hint: '' },
      { type: 'wait', at: A.almacen, r: 8, time: 5, text: 'Loading the crates…', hint: 'Stay still', done: (g, m) => m.loadCargo(170) },
      { type: 'goto', at: A.chinatown, r: 7, cargo: true, text: 'Deliver the rum in Chinatown', hint: 'Every crash breaks bottles' },
    ],
  },
  {
    title: 'THE SHADOW', sub: 'La sombra', reward: 600, start: A.plazaVieja,
    brief: ["A courier leaves the Plaza with an envelope that isn't his.", "Follow him to his destination. Get too close and he'll see you. Fall behind and you'll lose him."],
    setup: (g) => g.putInCar(...A.plazaVieja),
    steps: [
      { type: 'follow', from: A.catedral, to: A.plazaArmas, goals: [A.punta, A.capitolio, A.chinatown, A.neptuno], min: 10, max: 75,
        text: 'Tail the black car', hint: 'Not too close, not too far' },
    ],
  },
  {
    title: 'THE POSTMAN', sub: 'El cartero', reward: 700, start: A.plazaArmas, time: 160,
    brief: ["Three envelopes, three addresses, one clock.", "Nobody should remember your face. Nobody should remember your car."],
    setup: (g) => g.putInCar(...A.plazaArmas),
    steps: [
      { type: 'goto', at: A.catedral, r: 6, car: true, text: 'First drop: the cathedral', hint: '' },
      { type: 'wait', at: A.catedral, r: 7, time: 2, text: 'Delivering…', hint: 'Stay still' },
      { type: 'goto', at: A.muelle, r: 6, car: true, text: 'Second drop: by the harbour', hint: '' },
      { type: 'wait', at: A.muelle, r: 7, time: 2, text: 'Delivering…', hint: 'Stay still' },
      { type: 'goto', at: A.fraternidad, r: 6, car: true, text: 'Third drop: Parque de la Fraternidad', hint: '' },
      { type: 'wait', at: A.fraternidad, r: 7, time: 2, text: 'Delivering…', hint: 'Stay still' },
    ],
  },
  {
    title: 'SHIFT CHANGE', sub: 'Cambio de turno', reward: 1100, start: A.neptuno,
    brief: ["Warehouse No. 7 on the harbour changes guards at six.", "You have eight seconds to load. Then the alarm goes off: disappear and get home."],
    setup: (g) => g.putInCar(...A.neptuno),
    steps: [
      { type: 'goto', at: A.almacen, r: 7, car: true, text: 'Drive to warehouse No. 7 on the harbour', hint: '' },
      { type: 'wait', at: A.almacen, r: 8, time: 8, text: 'Loading during the shift change…', hint: 'Stay still',
        done: (g, m) => { m.loadCargo(240, false); g.wanted.crime('alarm', { told: true }); } },
      { type: 'escape', text: 'Lose the police', hint: 'Lose all your wanted stars' },
      { type: 'goto', at: A.safe, r: 7, cargo: true, text: 'Get back to the safehouse', hint: '' },
    ],
  },
  {
    title: 'PAPERS', sub: 'Papeles', reward: 800, start: A.malecon1, maxStars: 2,
    brief: ["A photographer in Chinatown makes passports that don't exist.", "Collect them and bring them to Plaza Vieja. If anyone gets suspicious, the deal is off."],
    setup: (g) => g.putInCar(...A.malecon1),
    steps: [
      { type: 'goto', at: A.chinatown, r: 7, car: true, text: 'Collect the papers in Chinatown', hint: 'Mission fails at 2 wanted stars' },
      { type: 'wait', at: A.chinatown, r: 8, time: 3, text: 'Waiting for the photographer…', hint: 'Stay still' },
      { type: 'goto', at: A.plazaVieja, r: 7, car: true, text: 'Deliver them to Plaza Vieja', hint: 'Mission fails at 2 wanted stars' },
    ],
  },
  {
    title: 'THE LAUNCH', sub: 'La lancha', reward: 900, start: A.malecon0,
    brief: ["At dusk, a launch leaves something on the Malecón rocks.", "Nobody asks what's in the crates. Get them to the harbour before somebody does."],
    setup: (g) => g.putInCar(...A.malecon0),
    steps: [
      { type: 'wait', at: A.malecon0, r: 8, time: 4, text: 'Loading from the boat…', hint: 'Stay still', done: (g, m) => m.loadCargo(180, false) },
      { type: 'goto', at: A.almacen, r: 7, cargo: true, text: 'Take the crates to the harbour', hint: 'Hot cargo: police notice you faster' },
    ],
  },
  {
    title: 'THE LAST BOAT', sub: 'El último barco', reward: 1300, start: A.safe, alert: true, final: true,
    brief: ["The whole city is looking for you without knowing your name.", "Collect your papers in Chinatown and reach the ferry before it casts off. There won't be another."],
    setup: (g) => g.putInCar(S.carX, S.carZ, S.carH),
    steps: [
      { type: 'goto', at: A.chinatown, r: 7, car: true, text: 'Collect your papers in Chinatown', hint: 'The city is on alert: any policeman who gets a good look will know you' },
      { type: 'wait', at: A.chinatown, r: 8, time: 3, text: 'Collecting…', hint: 'Stay still', done: (g, m) => m.startTimer(160) },
      { type: 'goto', at: A.ferry, r: 9, car: true, text: 'Reach the ferry at the pier', hint: 'The Terminal de Ferris, east side of the harbour' },
    ],
  },
];
export const FAILS = {
  arrest: ['ARRESTED', 'The police stopped you.'],
  time: ['OUT OF TIME', 'You were too slow.'],
  wrecked: ['CAR WRECKED', 'The car is finished.'],
  cargo: ['CARGO RUINED', 'Every bottle is broken.'],
  lost: ['YOU LOST HIM', 'The courier got away.'],
  spotted: ['YOU WERE SEEN', 'The courier spotted you.'],
  noticed: ['TOO MUCH ATTENTION', 'Too many eyes on you.'],
};

function beam(color) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const col = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 40, 20, 1, true).translate(0, 20, 0), m);
  const ring = new THREE.Mesh(new THREE.RingGeometry(3, 3.6, 32).rotateX(-Math.PI / 2).translate(0, 0.2, 0), m.clone());
  ring.material.opacity = 0.8;
  g.add(col, ring); g.visible = false; return g;
}

export class MissionRunner {
  constructor(g) {
    this.g = g; this.active = null;
    this.objMarker = beam('#ff3b3b'); this.startMarker = beam('#f2c14e');
    g.scene.add(this.objMarker, this.startMarker);
  }
  get next() { return MISSIONS[this.g.save.done] || null; }
  get target() {
    if (this.active) { const s = this.active.steps[this.i]; if (s?.type === 'enterCar') return [this.g.playerCar.x, this.g.playerCar.z]; return s && s.at ? s.at : this.courier ? [this.courier.car.x, this.courier.car.z] : null; }
    return this.next ? this.next.start : null;
  }

  begin(m) {
    const g = this.g;
    this.cleanup();
    this.active = m; this.i = 0; this.timer = m.time ?? null; this.cargo = null; this.cargoCar = null; this.waitT = 0;
    g.wanted.reset('mission'); g.wanted.alert = !!m.alert;   // (one is only begun with no stars, or again after it failed)
    m.setup(g);
    g.hud.mission(MISSIONS.indexOf(m), m.title);
    this.enterStep();
  }
  enterStep() {
    const s = this.active.steps[this.i];
    this.waitT = 0; this.closeT = 0; this.farT = 0;
    if (s.type === 'follow') {
      const g = this.g, gr = g.graph;
      this.courier = g.spawnAI({ model: 'sedan', colors: ['#1c1c1c', '#2b2b2b'], cruise: 12, from: gr.nearest(s.from[0], s.from[1]), to: gr.nodes[gr.nearest(s.from[0], s.from[1])].adj[0].to, t: 0.3 });
      const ai = this.courier.ai; ai.goals = s.goals.slice(1).map((p) => gr.nearest(p[0], p[1])); ai.setGoal(gr.nearest(s.goals[0][0], s.goals[0][1])); ai.stopAtGoal = true; ai.waitT = 3; ai.P = ai.calmP = vary(DRIVERS, 'assertive'); ai.cruise = 14;   // (he has somewhere to be)
    }
    this.g.hud.objective(s.text, s.hint);
  }
  loadCargo(time, fragile = true) { this.cargo = fragile ? 100 : null; this.cargoCar = this.g.player.inCar; this.g.wanted.hot = true; this.startTimer(time); }
  startTimer(t) { this.timer = t; }

  cleanup() {
    if (this.courier) { this.g.removeAI(this.courier.car); this.courier = null; }
    if (this.g.wanted) this.g.wanted.hot = this.g.wanted.alert = false;
    this.objMarker.visible = false; this.g.hud.mission(-1);
  }
  end(win, reason) {
    const m = this.active; this.cleanup(); this.active = null;
    this.g.missionEnded(m, win, reason);
  }

  /** Called by the game when the player car takes a hit. */
  onImpact(car, strength) {
    if (this.cargo !== null && car === this.cargoCar && strength > 4) this.cargo = Math.max(0, this.cargo - (strength - 3) * 3);
  }

  update(dt) {
    const g = this.g, P = g.playerPos(), t = performance.now() / 1000;
    for (const mk of [this.objMarker, this.startMarker]) mk.children[0].material.opacity = 0.25 + Math.sin(t * 3) * 0.1;

    if (!this.active) {
      const n = this.next; this.startMarker.visible = !!n;
      if (!n) return;
      this.startMarker.position.set(n.start[0], 0, n.start[1]);
      if (dist(P.x, P.z, ...n.start) < 5 && g.wanted.level) g.hud.prompt('!', 'LOSE THE POLICE FIRST');   // (a mission is no way out of a chase)
      else if (dist(P.x, P.z, ...n.start) < 5) { g.hud.prompt('ENTER', `START · ${n.title}`); if (g.input.pressed('Enter') || g.input.pressed('Pad0')) g.openBrief(n); }
      return;
    }
    this.startMarker.visible = false;
    const m = this.active, s = m.steps[this.i], inCar = g.player.inCar;

    if (this.timer !== null) { this.timer -= dt; if (this.timer <= 0) return this.end(false, 'time'); }
    if (this.cargo !== null && this.cargo <= 0) return this.end(false, 'cargo');
    if (this.cargoCar && this.cargoCar.health <= 0) return this.end(false, 'wrecked');
    if (m.maxStars && g.wanted.level >= m.maxStars) return this.end(false, 'noticed');

    let extra = '';
    if (s.at) { this.objMarker.visible = true; this.objMarker.position.set(s.at[0], 0, s.at[1]); } else this.objMarker.visible = false;
    const d = s.at ? dist(P.x, P.z, ...s.at) : 0;
    let done = false;
    switch (s.type) {
      case 'enterCar': done = !!inCar; break;
      case 'goto':
        if (d < s.r) {
          if (s.cargo && inCar !== this.cargoCar) extra = 'You need the loaded car';
          else if (s.car && !inCar) extra = 'You need a car';
          else done = true;
        }
        break;
      case 'wait': {
        const inside = d < s.r && P.speed < (g.player.inCar ? 2.5 : 1.8);   // (stopped: slower than he walks)
        if (inside) this.waitT += dt;
        else if (d >= s.r) extra = 'Return to the marker';
        else extra = 'Stop the car';
        extra = extra || `<span class="bar"><span style="width:${Math.min(100, (this.waitT / s.time) * 100)}%"></span></span>`;
        done = this.waitT >= s.time; break;
      }
      case 'escape': done = g.wanted.level === 0; break;
      case 'follow': {
        const c = this.courier.car, dd = dist(P.x, P.z, c.x, c.z);
        this.closeT = dd < s.min ? this.closeT + dt : Math.max(0, this.closeT - dt);
        this.farT = dd > s.max ? this.farT + dt : 0;
        if (this.closeT > 3) return this.end(false, 'spotted');
        if (this.farT > 7) return this.end(false, 'lost');
        const cls = dd < s.min ? 'warn' : dd > s.max ? 'warn' : 'ok';
        extra = `DISTANCE <b class="${cls}">${dd.toFixed(0)} m</b>`;
        done = this.courier.ai.finished && c.speed < 1; break;
      }
    }
    if (this.cargo !== null) extra += `<div>CARGO <b class="${this.cargo < 40 ? 'warn' : 'ok'}">${this.cargo.toFixed(0)}%</b></div>`;
    g.hud.missionExtra(extra, this.timer);
    if (done) {
      s.done?.(g, this);
      this.i++;
      if (this.i >= m.steps.length) return this.end(true);
      this.enterStep();
    }
  }
}
