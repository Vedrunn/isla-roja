// Eight missions built from a handful of step types: enterCar, goto, wait, follow, escape.
import * as THREE from 'three';
import { SAFEHOUSE } from './config.js';
import { dist } from './util.js';

const S = SAFEHOUSE;
export const PASSAGE = 6500;

export const MISSIONS = [
  {
    title: 'THE DEAD MAN WALKS', sub: 'El muerto camina', reward: 400, start: [S.x, S.z],
    brief: ["Havana, July 1970. According to the papers, Calvin Hale drowned off the Malecón three days ago.",
      "A dead man can't draw attention. A dead man can't eat, either.",
      "Your contact has left a package in Vedado. Pick it up and bring it to Old Havana without anyone noticing you."],
    setup: (g) => g.putOnFoot(S.x, S.z, Math.PI),
    steps: [
      { type: 'enterCar', text: 'Get in your car', hint: 'Walk to the car and press F' },
      { type: 'goto', at: [-82, -40], r: 7, car: true, text: 'Pick up the package in Vedado', hint: 'Drive calmly — suspicion rises when people see you' },
      { type: 'wait', at: [-82, -40], r: 8, time: 3, text: 'Collecting the package…', hint: 'Stay still' },
      { type: 'goto', at: [226, -28], r: 7, car: true, text: 'Leave it at the dead drop in Habana Vieja', hint: 'Follow the red star' },
    ],
  },
  {
    title: 'HARBOUR RUM', sub: 'Ron del puerto', reward: 700, start: [227, 95],
    brief: ["Crates of unsealed rum are waiting in a harbour warehouse.", "The bottles are fragile. The police have a good nose. The buyer won't wait."],
    setup: (g) => g.putInCar(227, 95, 0),
    steps: [
      { type: 'goto', at: [227, 150], r: 7, car: true, text: 'Drive to the harbour warehouse', hint: '' },
      { type: 'wait', at: [227, 150], r: 8, time: 5, text: 'Loading the crates…', hint: 'Stay still', done: (g, m) => m.loadCargo(170) },
      { type: 'goto', at: [-238, 63], r: 7, cargo: true, text: 'Deliver the rum in Vedado', hint: 'Every crash breaks bottles' },
    ],
  },
  {
    title: 'THE SHADOW', sub: 'La sombra', reward: 600, start: [161, -75.5],
    brief: ["A courier leaves the Plaza with an envelope that isn't his.", "Follow him to his destination. Get too close and he'll see you. Fall behind and you'll lose him."],
    setup: (g) => g.putInCar(161, -75.5, Math.PI / 2),
    steps: [
      { type: 'follow', from: [174, -41], to: [174, -67], goals: [[174, -223], [-30, -223], [-30, 37], [-134, 37]], min: 10, max: 75,
        text: 'Tail the black car', hint: 'Not too close, not too far' },
    ],
  },
  {
    title: 'THE POSTMAN', sub: 'El cartero', reward: 700, start: [94.25, -125], time: 160,
    brief: ["Three envelopes, three addresses, one clock.", "Nobody should remember your face. Nobody should remember your car."],
    setup: (g) => g.putInCar(94.25, -125, 0),
    steps: [
      { type: 'goto', at: [122, -184], r: 6, car: true, text: 'First drop: north Habana Vieja', hint: '' },
      { type: 'wait', at: [122, -184], r: 7, time: 2, text: 'Delivering…', hint: 'Stay still' },
      { type: 'goto', at: [252, -106], r: 6, car: true, text: 'Second drop: by the harbour', hint: '' },
      { type: 'wait', at: [252, -106], r: 7, time: 2, text: 'Delivering…', hint: 'Stay still' },
      { type: 'goto', at: [104, 120], r: 6, car: true, text: 'Third drop: Cerro', hint: '' },
      { type: 'wait', at: [104, 120], r: 7, time: 2, text: 'Delivering…', hint: 'Stay still' },
    ],
  },
  {
    title: 'SHIFT CHANGE', sub: 'Cambio de turno', reward: 1100, start: [-32.75, 10],
    brief: ["Warehouse No. 7 in Cerro changes guards at six.", "You have eight seconds to load. Then the alarm goes off: disappear and get home."],
    setup: (g) => g.putInCar(-32.75, 10, 0),
    steps: [
      { type: 'goto', at: [140, 160], r: 7, car: true, text: 'Drive to warehouse No. 7 in Cerro', hint: '' },
      { type: 'wait', at: [140, 160], r: 8, time: 8, text: 'Loading during the shift change…', hint: 'Stay still',
        done: (g, m) => { m.loadCargo(240, false); g.susp.value = 85; g.hud.toast('ALARM!', 'The police are looking for you', true); } },
      { type: 'escape', below: 25, text: 'Lose the police', hint: 'Lose all your wanted stars' },
      { type: 'goto', at: [S.carX, S.carZ - 4], r: 7, cargo: true, text: 'Get back to the safehouse', hint: '' },
    ],
  },
  {
    title: 'PAPERS', sub: 'Papeles', reward: 800, start: [-60, -227], maxSuspicion: 50,
    brief: ["A photographer in Vedado makes passports that don't exist.", "Collect them and bring them to Habana Vieja. If anyone gets suspicious, the deal is off."],
    setup: (g) => g.putInCar(-60, -227, -Math.PI / 2),
    steps: [
      { type: 'goto', at: [-240.4, -150], r: 7, car: true, text: 'Collect the papers in Vedado', hint: 'Mission fails at 2 wanted stars' },
      { type: 'wait', at: [-240.4, -150], r: 8, time: 3, text: 'Waiting for the photographer…', hint: 'Stay still' },
      { type: 'goto', at: [198, 46], r: 7, car: true, text: 'Deliver them to Habana Vieja', hint: 'Mission fails at 2 wanted stars' },
    ],
  },
  {
    title: 'THE LAUNCH', sub: 'La lancha', reward: 900, start: [-287, -195],
    brief: ["At dusk, a launch leaves something on the western rocks.", "Nobody asks what's in the crates. Get them to the harbour before somebody does."],
    setup: (g) => g.putInCar(-287, -195, Math.PI),
    steps: [
      { type: 'wait', at: [-287, -205], r: 8, time: 4, text: 'Loading from the boat…', hint: 'Stay still', done: (g, m) => m.loadCargo(180, false) },
      { type: 'goto', at: [227, 215], r: 7, cargo: true, text: 'Take the crates to the harbour', hint: 'Hot cargo: police notice you faster' },
    ],
  },
  {
    title: 'THE LAST BOAT', sub: 'El último barco', reward: 1300, start: [S.x, S.z], floor: 30, final: true,
    brief: ["The whole city is looking for you without knowing your name.", "Collect your papers in Vedado and reach the ferry before it casts off. There won't be another."],
    setup: (g) => g.putInCar(S.carX, S.carZ, S.carH),
    steps: [
      { type: 'goto', at: [-187.75, -95], r: 7, car: true, text: 'Collect your papers in Vedado', hint: 'The city is on alert' },
      { type: 'wait', at: [-187.75, -95], r: 8, time: 3, text: 'Collecting…', hint: 'Stay still', done: (g, m) => m.startTimer(160) },
      { type: 'goto', at: [325, 150], r: 9, car: true, text: 'Reach the ferry at the pier', hint: 'East side of the harbour' },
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
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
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
    g.susp.reset(); g.wanted.heat = 0; g.susp.floor = m.floor || 0; g.susp.value = g.susp.floor;
    m.setup(g);
    g.hud.mission(MISSIONS.indexOf(m), m.title);
    this.enterStep();
  }
  enterStep() {
    const s = this.active.steps[this.i];
    this.waitT = 0; this.closeT = 0; this.farT = 0;
    if (s.type === 'follow') {
      const g = this.g, gr = g.graph;
      this.courier = g.spawnAI({ model: 'sedan', colors: ['#1c1c1c', '#2b2b2b'], cruise: 12, from: gr.nearest(...s.from), to: gr.nearest(...s.to), t: 0.3 });
      const ai = this.courier.ai; ai.goals = s.goals.slice(1).map((p) => gr.nearest(...p)); ai.setGoal(gr.nearest(...s.goals[0])); ai.stopAtGoal = true; ai.waitT = 3;
    }
    this.g.hud.objective(s.text, s.hint);
  }
  loadCargo(time, fragile = true) { this.cargo = fragile ? 100 : null; this.cargoCar = this.g.player.inCar; this.g.susp.hot = true; this.startTimer(time); }
  startTimer(t) { this.timer = t; }

  cleanup() {
    if (this.courier) { this.g.removeAI(this.courier.car); this.courier = null; }
    this.g.susp.hot = false; this.g.susp.floor = 0;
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
      if (dist(P.x, P.z, ...n.start) < 5) { g.hud.prompt('ENTER', `START · ${n.title}`); if (g.input.pressed('Enter')) g.openBrief(n); }
      return;
    }
    this.startMarker.visible = false;
    const m = this.active, s = m.steps[this.i], inCar = g.player.inCar;

    if (this.timer !== null) { this.timer -= dt; if (this.timer <= 0) return this.end(false, 'time'); }
    if (this.cargo !== null && this.cargo <= 0) return this.end(false, 'cargo');
    if (this.cargoCar && this.cargoCar.health <= 0) return this.end(false, 'wrecked');
    if (m.maxSuspicion && g.susp.value >= m.maxSuspicion) return this.end(false, 'noticed');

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
        const inside = d < s.r && P.speed < 2.5;
        if (inside) this.waitT += dt;
        else if (d >= s.r) extra = 'Return to the marker';
        else extra = 'Stop the car';
        extra = extra || `<span class="bar"><span style="width:${Math.min(100, (this.waitT / s.time) * 100)}%"></span></span>`;
        done = this.waitT >= s.time; break;
      }
      case 'escape': done = g.susp.value < s.below; break;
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
