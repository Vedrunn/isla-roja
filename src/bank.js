// The Banco Nacional in the city: its lot (nmworld.js findSite; tools/buildings/building24.py and export24.py make its mesh, a hero building
// herobuildings.js draws, and its plan, bankmodels.js), the people in it, the vault's door, the money and the bag it goes into, and the robbery
// (its rules: heist.js). What his body does there is bankacts.js, the moving things bankprops.js, moneybag.js, the sounds bankaudio.js.
// The tellers, the manager and the clients are passers-by who stay where they are put (ai.js `staff`: they can be struck, shot, and are
// witnesses like anyone else); the guards are officers on their posts (officers.js).
import * as THREE from 'three';
import { MODELS } from './herobuildings.js';
import { BANK, BANK_MODELS } from './bankmodels.js';
import { Heist, RULES, isDay } from './heist.js';
import { SAFEHOUSE } from './config.js';
import { CIVILIANS, LOOKS } from './looks.js';
import { view } from './viewcull.js';
import { occluders } from './occlusion.js';
import { Room } from './room.js';
import { AlarmBell } from './bankfx.js';
import { Acts, SWUNG } from './bankacts.js';
import { Drawer, Sack, Heap, AlarmLamp, slip, NOTE } from './bankprops.js';
import { MoneyBag } from './moneybag.js';
import { BankSounds } from './bankaudio.js';
import { Raid } from './bankraid.js';
import { buildVault } from './bankvault.js';

const H = BANK_MODELS[BANK.id];
const RISER = 0.04;                      // the ramps' steps (m): a car rolls up them
const INSIDE_LAMP = 0.2, DIM = [0.4, 0.4, 0.4];
const PEOPLE_IN = 34, PEOPLE_OUT = 40;   // the staff are there while he is this near the middle of the lot (m)
const GUARD_IN = 60, GUARD_OUT = 75;
const DOOR_VIEW = [-0.94, 0.34];          // the way the camera looks at the vault's door: along the passage, so the counter is not in the way
const HOME = 9;                          // the safehouse's doorstep (m)
const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const money = (v) => '$' + v.toLocaleString('en-US');

/** The bank on the lot `s` (cx, cz, a, c, s; local +z towards the street) at the ground heights `hAt`: { site, boxes, foot, decks, s } as planStation's. */
export function planBank(s, hAt) {
  if (!MODELS[BANK.id]) return null;
  const hx = BANK.LA / 2, hz = BANK.LB / 2, zWalk = hz + 1.58;                 // (zWalk: the pavement's outer edge)
  const toW = (lx, lz) => [s.cx + lx * s.c + lz * s.s, s.cz - lx * s.s + lz * s.c], P = (x, y) => toW(x - hx, hz - y);
  let lo = Infinity, hi = -Infinity;
  for (let lx = -hx; lx <= hx + 0.01; lx += 2) for (let lz = -hz; lz <= zWalk; lz += 2) { const y = hAt(...toW(lx, lz)); lo = Math.min(lo, y); if (lz <= hz) hi = Math.max(hi, y); }
  // the ways in (the portico's steps, the alley's gate): [from, to, the pavement's height there]
  const ways = BANK.WAYS.map(([a, b]) => [a - hx, b - hx, hAt(...toW((a + b) / 2 - hx, zWalk + 0.4)) + 0.18]);
  const top = Math.max(hi + 0.04, ...ways.map((w) => w[2] + 0.02)), boxes = [[-hx + 0.04, -hz + 0.04, hx - 0.04, hz, top - 0.12]], ramps = [];
  let from = -hx;
  for (const [x0, x1, walk] of ways) {
    boxes.push([from, hz, x0, zWalk, top]); from = x1;
    const n = Math.max(1, Math.ceil((top - walk) / RISER)), d = (zWalk - hz) / n;
    for (let i = 1; i <= n; i++) ramps.push([x0, zWalk - d * i, x1, zWalk - d * (i - 1), walk + ((top - walk) * i) / n]);
  }
  boxes.push([from, hz, hx, zWalk, top], ...ramps);
  const pad = ([x0, z0, x1, z1, y]) => { const [cx, cz] = toW((x0 + x1) / 2, (z0 + z1) / 2); return { pad: true, cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: s.a, c: s.c, s: s.s, y }; };
  const u = [s.c, -s.s], b = [-s.s, -s.c];
  s.y = top;
  s.bulbs = H.lights.map(([x, y, z]) => { const [X, Z] = P(x, y), inside = y > BANK.PY + 0.5 && x < BANK.W; return [X, Z, top + z, top, inside ? INSIDE_LAMP : 0.07, inside ? DIM : null]; });
  console.info('bank: at', s.cx.toFixed(1), s.cz.toFixed(1), 'height', top.toFixed(2), 'steps', ways.map((w) => (top - w[2]).toFixed(2)).join(' and '), 'm');
  return { s, top, boxes, foot: Math.min(lo, top - 1.2) - 0.5, site: { kind: 'hero', hero: { ...MODELS[BANK.id], id: BANK.id, look: 'cream' }, corner: P(0, 0), u, b, y: top, cx: s.cx, cz: s.cz },
    decks: [...ramps, [-hx, -hz, hx, hz + 0.01, top], ...boxes.filter((q) => q[1] >= hz && q[4] === top)].map(pad) };
}

export class Bank {
  /** `ctx`: { kn(action) the key's name, writeSave() }. */
  constructor(G, ctx) {
    this.G = G; this.ctx = ctx; this.heist = new Heist();
    this.lot = G.city.sites?.bank || null; if (!this.lot) return;
    const s = this.lot, hx = BANK.LA / 2, hz = BANK.LB / 2;
    this.top = s.y;
    this.W = (x, y) => [s.cx + (x - hx) * s.c + (hz - y) * s.s, s.cz - (x - hx) * s.s + (hz - y) * s.c];   // the building's frame → the world
    this.B = (X, Z) => { const dx = X - s.cx, dz = Z - s.cz; return [dx * s.c - dz * s.s + hx, hz - (dx * s.s + dz * s.c)]; };   // and back
    const u = [s.c, -s.s], b = [-s.s, -s.c];
    this.heading = (dx, dy) => Math.atan2(u[0] * dx + b[0] * dy, u[1] * dx + b[1] * dy);
    this.center = this.W(BANK.W / 2, BANK.LB / 2);
    this.held = 0; this.holding = null; this.swing = 0; this.gunSeen = false; this.present = false; this.guards = []; this.guardT = 0;
    this.doorBox = this.addDoorBox(); this.leafBox = this.addLeafBox();
    this.addJambs();
    this.sounds = new BankSounds(G.sound, (x, y, z) => this.zoneAt(x, y, z), () => this.heist.open);
    this.loops = []; this.wheelAngle = 0; this.dialAngle = 0; this.boltsDrawn = 0; this.opening = false; this.coast = 0; this.hauling = false; this.wired = false; this.dirty = false; this.saveT = 0;
    this.backT = 0; this.chatter = 3; this.framed = true;
    this.acts = new Acts(this); this.raid = new Raid(this);
    this.bells = new AlarmBell(this, [[12.6, BANK.PY - 0.15, 3.3, 'out'], [BANK.HINGE[0] + BANK.DOOR_W / 2, BANK.HINGE[1] - 0.01, 3.7, 'in']]);
    this.addWalls();
    this.addStaff();
    this.makeHud();
    this.loadProps();
  }

  // ---------------------------------------------------------------- what stands there
  addDoorBox() {
    const [hxw, hy] = BANK.HINGE, [cx, cz] = this.W(hxw + BANK.DOOR_W / 2, hy - 0.08);
    return this.G.grid.add({ cx, cz, hx: BANK.DOOR_W / 2, hz: 0.12, a: this.lot.a, h: this.top + 2.6, y0: 0 });
  }
  /** Where the door's leaf stands when it is open. */
  addLeafBox() {
    const [hxw, hy] = BANK.HINGE, [X, Z] = this.W(hxw, hy), a = this.lot.a - SWUNG, half = BANK.DOOR_W / 2;
    const b = this.G.grid.add({ cx: X + Math.cos(a) * half, cz: Z - Math.sin(a) * half, hx: half, hz: 0.13, a, h: this.top + 2.6, y0: 0 });
    this.solid(b, false);
    return b;
  }
  /** The round opening is narrower at its sides than the hole in the wall: nobody walks through the steel. */
  addJambs() {
    const [hxw, hy] = BANK.HINGE;
    for (const [x0, x1] of [[0, 0.3], [1.62, BANK.DOOR_W]]) {
      const [cx, cz] = this.W(hxw + (x0 + x1) / 2, hy + 0.1);
      this.G.grid.add({ cx, cz, hx: (x1 - x0) / 2, hz: 0.13, a: this.lot.a, h: this.top + 2.6, y0: 0 });
    }
  }
  solid(b, on) { b.air = !on; b.y0 = on ? 0 : -999; b.h = on ? this.top + 2.6 : -999; }   // (the grid keeps it in its cells: one switched off is one nothing meets)
  setDoorBox(shut) { this.solid(this.doorBox, shut); if (shut) this.solid(this.leafBox, false); }

  /** Which room a point of the world is in: the sounds' echo and what muffles them. */
  zoneAt(x, y, z) {
    const [px, py] = this.B(x, z);
    if (!this.within(px, py) || y > this.top + BANK.CEIL) return 'out';
    return py > BANK.HINGE[1] + 0.1 && px > BANK.VAULT[0] && px < BANK.VAULT[1] ? 'vault' : 'hall';
  }
  get indoors() { const p = this.G.player; return !!this.lot && !p.inCar && this.within(...this.B(p.x, p.z)); }
  /** A footstep of his (carsound.js): true if it was on the bank's marble and has been heard as that. */
  step(gain) {
    if (!this.indoors) return false;
    const p = this.G.player;
    this.sounds.play('step', { x: p.x, y: this.top + 0.05, z: p.z }, { gain: gain * 1.2 });
    return true;
  }

  /** What the walls hide (the walk-in buildings are left out of occlusion.js, herobuildings.js OCC_SKIP): from inside, all but what shows
   *  through a door or a window (room.js); from the street, what is behind the solid parts of them. */
  addWalls() {
    const T = BANK.T, floor = this.top, [x0, x1, y0, y1] = BANK.INSIDE;
    const at = (x, y, z) => { const [X, Z] = this.W(x, y); return [X, floor + z, Z]; };
    this.room = new Room({
      local: this.B, rect: [x0 + T, x1 - T, y0 + T, y1 - T], floor: floor - 0.1, ceil: floor + BANK.CEIL,
      openings: BANK.OPENINGS.map(([ax, ay, bx, by, z0, z1]) => [at(ax, ay, z0), at(bx, by, z0), at(bx, by, z1), at(ax, ay, z1)]),
    });
    view.rooms.push(this.room);
    const block = (ax, ay, bx, by, z0, z1) => { if (bx - ax > 0.4 && by - ay > 0.4 && z1 - z0 > 0.4) occluders.add([this.W(ax, ay), this.W(bx, ay), this.W(bx, by), this.W(ax, by)], floor + z0, floor + z1, 0.05); };
    block(x0, y1 - T, x1, y1, 0, BANK.CEIL);                                   // the back wall: no window low enough
    for (const wall of [x0 + T, x1 - T]) {                                     // the side walls: between their openings, under and over them
      const [ax, bx] = wall < BANK.W / 2 ? [x0, x0 + T] : [x1 - T, x1];
      let from = y0;
      for (const [, oy0, , oy1, z0, z1] of BANK.OPENINGS.filter((o) => o[0] === o[2] && Math.abs(o[0] - wall) < 0.01).sort((p, q) => p[1] - q[1])) {
        block(ax, from, bx, oy0, 0, BANK.CEIL); block(ax, oy0, bx, oy1, 0, z0); block(ax, oy0, bx, oy1, z1, BANK.CEIL);
        from = oy1;
      }
      block(ax, from, bx, y1, 0, BANK.CEIL);
    }
  }

  addStaff() {
    const men = CIVILIANS.filter((k) => !LOOKS[k].female), women = CIVILIANS.filter((k) => LOOKS[k].female);
    const spots = [
      ['teller', BANK.TELLERS[0], women[0]], ['teller', BANK.TELLERS[1], men[0]], ['teller', BANK.TELLERS[2], women[1]],
      ['manager', BANK.MANAGER, men[2]],
      ...BANK.CLIENTS.map((c, i) => ['client', c, i % 2 ? women[2 + (i >> 1)] : men[3 + (i >> 1)]]),
    ];
    const list = this.G.peds.list;
    this.staff = spots.map(([role, [x, y, dx, dy], look]) => {
      const [X, Z] = this.W(x, y), h = this.heading(dx, dy);
      const p = { i: list.length, staff: true, role, look, home: [X, Z, h], x: X, z: Z, heading: h, s: 0, dir: 1, speed: 0, pause: 0, ox: 0, oz: 0, fvx: 0, fvz: 0, fleeT: 0, down: false, dead: false, downT: 0, hp: 100, life: 0, phase: Math.random() * 9, b: null, jit: 0, scale: 0.97 + Math.random() * 0.06, up: false, cower: false };
      list.push(p);
      return p;
    });
  }
  /** Puts them at their places (`day`: banking hours, the bank is open) or takes them away. */
  setStaff(on, day) {
    for (const p of this.staff) {
      const there = on && day;
      if (there && !p.b) { const [x, z, h] = p.home; Object.assign(p, { b: this, x, z, heading: h, down: false, dead: false, downT: 0, hp: 100, up: false, cower: false, life: p.life + 1 }); }
      else if (!there) p.b = null;
    }
    this.present = on;
  }

  /** The door of the vault (bankvault.js); the drawers, the sacks, the notes and the bag (bankprops.js, moneybag.js). */
  async loadProps() {
    const s = this.lot, scene = this.G.scene, [X, Z] = this.W(0, 0);
    // everything that moves hangs from one group in the bank's frame: (x, height, -y)
    const root = new THREE.Group(); root.name = 'bank props'; root.position.set(X, this.top, Z); root.rotation.y = s.a; scene.add(root);
    const vault = buildVault(this.G.renderer), hinge = new THREE.Vector3(BANK.HINGE[0], 0, -BANK.HINGE[1]);
    vault.leaf.position.copy(hinge); vault.frame.position.copy(hinge); root.add(vault.leaf, vault.frame);
    this.door = vault.leaf; this.wheel = vault.wheel; this.dial = vault.dial; this.bolts = vault.bolts;
    const front = BANK.VAULT[1] - BANK.CAB_D;
    const drawers = BANK.BOXES.map(([, y]) => new Drawer(root, { at: [front, BANK.DRAWER.Z, -y], width: BANK.DRAWER.W, height: BANK.DRAWER.H, depth: 0.42, travel: 0.38, value: RULES.UNIT.box }));
    const [dx, dy, dz, dw, dh] = BANK.DESK_DRAWER;
    const desk = new Drawer(root, { at: [dx, dz, -dy], turn: -Math.PI / 2, width: dw, height: dh, depth: 0.52, travel: 0.34, wood: true, plate: slip() });
    const sacks = BANK.SACKS.map(([x, y], i) => new Sack(root, x, y, (i - 1.5) * 0.3));
    const stacks = BANK.STACKS.map(([, y]) => {
      const slots = [];   // (on the table, four to a layer; the ones at his side of it are the first he takes)
      for (let layer = 0; layer < 2; layer++) for (const x of [8.46, 8.635]) for (const z of [-0.042, 0.042]) slots.push([x, 0.862 + NOTE.H / 2 + layer * (NOTE.H + 0.001), -y + z, ((slots.length * 7) % 5 - 2) * 0.025]);
      return new Heap(root, slots, RULES.UNIT.stack);
    });
    const lamps = [new AlarmLamp(root, BANK.HINGE[0] + 0.3, BANK.HINGE[1] - 0.01, 3.7), new AlarmLamp(root, 12.0, BANK.PY - 0.15, 3.3)];
    this.props = { root, drawers, desk, sacks, stacks, lamps };
    this.bags = Array.from({ length: RULES.BAGS }, () => new MoneyBag(scene));
    const at = (kind, i, p, reach, stand, face) => ({ kind, i, at: p, reach, stand, face });
    this.loot = [
      ...BANK.SACKS.map(([x, y], i) => at('sack', i, [x, y], 1.35, [x, y - 0.56], [0, 1])),
      ...BANK.STACKS.map(([, y], i) => at('stack', i, [8.55, y], 1.3, [9.15, y - 0.1], [-1, 0])),
      ...BANK.BOXES.map(([, y], i) => at('box', i, [front, y], 1.25, [13.56, y - 0.12], [1, 0])),
    ];
    this.furnish();
  }

  // ---------------------------------------------------------------- what moves, as it stands
  /** Everything where the rules and the saved game have it. */
  furnish() {
    if (!this.props) return;
    const h = this.heist, d = this.saved;
    this.settle = null; this.setSwing(h.open ? 1 : 0); this.setDoorBox(!h.open); this.solid(this.leafBox, h.open); this.opening = false; this.setBolts(h.open ? 1 : 0); this.setDial(0); this.stopGroan();
    for (const q of [...this.props.drawers, this.props.desk]) q.set(0);
    this.props.sacks.forEach((k, i) => k.shape(h.left('sack', i), h.left('sack', i) < h.full('sack', i) ? 1 : 0));
    this.syncMoney();
    const places = d?.places || [d?.at];
    this.bags.forEach((bag, i) => {
      const at = places[i], good = Array.isArray(at) && at.length === 4 && at.every(Number.isFinite);
      // a bag with nothing in it is folded away on him, not to be seen
      if (!h.bags[i].bag) bag.stow();
      else if (h.bags[i].held) { bag.state = i === h.active ? 'hand' : 'back'; bag.side = 1; }
      else if (good) bag.place(...at);
      else bag.stow();
      bag.zip = 0; bag.shown = undefined; bag.unfold = 1;
    });
  }
  /** The bag he is at (heist.js `active`: the one in his hand). */
  get bag() { return this.bags?.[this.heist.active]; }
  /** The notes to be seen are the notes that are there. */
  syncMoney() {
    const P = this.props, h = this.heist; if (!P) return;
    P.stacks.forEach((k, i) => k.set(h.left('stack', i)));
    P.drawers.forEach((k, i) => k.heap.set(h.left('box', i)));
    P.sacks.forEach((k, i) => k.shape(h.left('sack', i), k.open));
    this.dirty = true;
  }
  /** Something that stays was changed: write it down soon. */
  changed() { this.dirty = true; this.saveT = 0; }
  keep() {
    if (!this.G.save || !this.bags) return;
    const d = this.heist.save();
    d.places = this.bags.map((b, i) => {
      d.bags[i].held = carried(b);
      return carried(b) || b.state === 'stowed' ? null : [b.at.x, b.floorAt, b.at.z, b.yaw];
    });
    this.saved = this.G.save.heist = d;
    this.ctx.writeSave();
    this.dirty = false;
  }
  setSwing(v) { this.swing = v; if (this.door) this.door.rotation.y = -v * SWUNG; }
  setWheel(a) { this.wheelAngle = a; if (this.wheel) this.wheel.rotation.z = a; }
  setDial(a) { this.dialAngle = a; if (this.dial) this.dial.rotation.z = a; }
  /** The bolts round the door's rim: 0 out into their strikes (locked), 1 drawn back into the door. */
  setBolts(k) { this.boltsDrawn = k; this.bolts?.set(k); }
  shutVault() { this.heist.open = false; this.settle = null; this.setSwing(0); this.setDoorBox(true); this.opening = false; this.changed(); }

  get acting() { return !!this.acts?.busy; }
  /** After the animation has posed him (combat.js): his hands on what he is at, and the bag in them. */
  hands(human, dt) {
    if (!this.lot || !this.bags) return;
    this.acts.apply(human, dt);
    this.bags.forEach((b, i) => {
      if (b.state === 'hand') b.inHand(dt, human, this.acts.floor());
      b.crowded = this.bags.some((o) => o !== b && o.state === 'back');
      b.update(dt, this.heist.bags[i].count, human, this.heist.bags[i].bag / RULES.LIMIT);
    });
  }

  makeHud() {
    if (typeof document === 'undefined') return;
    const css = document.createElement('style');
    css.textContent = `#bank-hud { position: absolute; bottom: 19vh; left: 50%; transform: translateX(-50%); text-align: center; font: 500 clamp(11px, .75vw, 16px)/1.7 var(--display); letter-spacing: .24em; text-transform: uppercase; color: #f3e9d0; text-shadow: 0 1px 3px rgba(0,0,0,.85), 0 0 10px rgba(0,0,0,.5); white-space: nowrap; }
#bank-hud[hidden] { display: none; }
#bank-hud .alarm { color: #ff6a55; }
#bank-hud .bar { width: 220px; height: 5px; margin: 6px auto 0; background: rgba(0,0,0,.45); }
#bank-hud .bar i { display: block; height: 100%; background: #e8c46a; }`;
    document.head.appendChild(css);
    this.hud = document.createElement('div'); this.hud.id = 'bank-hud'; this.hud.hidden = true;
    (document.getElementById('hud') || document.body).appendChild(this.hud);
    this.hudText = '';
  }
  show(lines, progress = null) {
    if (!this.hud) return;
    const pct = progress === null ? null : Math.round(progress * 100), key = JSON.stringify([lines, pct]);
    if (key === this.hudText) return;
    this.hudText = key;
    const div = (cls) => { const el = document.createElement('div'); if (cls) el.className = cls; return el; };
    const rows = lines.map(([text, cls]) => { const el = div(cls); el.textContent = text; return el; });
    if (pct !== null) { const bar = div('bar'), fill = document.createElement('i'); fill.style.width = pct + '%'; bar.appendChild(fill); rows.push(bar); }
    this.hud.replaceChildren(...rows); this.hud.hidden = !rows.length;
  }

  // ---------------------------------------------------------------- the robbery
  /** A shot (combat.js): in the bank it is the alarm. */
  shot() {
    if (!this.lot) return;
    const P = this.G.playerPos();
    if (this.within(...this.B(P.x, P.z)) && this.heist.trip()) this.alarm();
  }
  within(x, y) { const [x0, x1, y0, y1] = BANK.INSIDE; return x > x0 && x < x1 && y > y0 && y < y1; }

  alarm() {
    const G = this.G, P = G.playerPos();
    this.bells.ring(40);
    G.wanted.crime('bankRobbery', { x: P.x, z: P.z, told: true });
    G.hud.toast('¡ALARMA!', 'The police are on their way', true, true);
  }

  /** Arrested or killed: what he carries goes back to the bank. A bag left lying somewhere stays there. */
  lost() {
    if (!this.lot) return;
    this.acts.abort(); this.bells.stop(); this.raid.stop();
    const had = this.bags.map(carried);
    had.forEach((on, i) => (this.heist.bags[i].held = on));
    const v = this.heist.lose();
    had.forEach((on, i) => on && this.bags[i].stow());
    if (v) this.recovered = v;   // (said once he is up again: the result screen covers anything said now)
    this.syncMoney(); this.changed(); this.keep();
  }
  /** A new game, or one taken up again. */
  reset() {
    if (!this.lot) return;
    this.dropGuards();
    this.acts.abort(); this.bells.stop(); this.sounds.silence(); this.raid.stop();
    this.recovered = 0; this.heist = new Heist(); this.saved = this.G.save?.heist || null; this.heist.restore(this.saved);
    this.wired = this.heist.open; this.setWheel(0); this.setStaff(false, false);
    this.furnish();
  }

  /** A guard on his feet has (X, Z) in view: near enough, before his eyes, and no wall or tall furniture of the bank between. */
  seen(X, Z) {
    return this.guards.some((g) => {
      const o = g.man; if (!o || o.gone || o.mode === 'down') return false;
      const d = dist(o.x, o.z, X, Z); if (d > 14) return false;
      if (d > 1.5 && ((X - o.x) * Math.sin(o.heading) + (Z - o.z) * Math.cos(o.heading)) / d < 0.25) return false;
      return this.sees(o, X, Z);
    });
  }

  /** A guard who sees the gun come up draws his own and tells him to drop it. Kept up at them, he shoots; put away, he lets it be. */
  confront(dt, P, inside, gun, threat) {
    const G = this.G, h = this.heist, raised = inside && gun && G.player.aiming;
    for (const { man: o } of this.guards) {
      if (o.gone || o.mode !== 'patrol' || G.wanted.level) { o.confront = null; continue; }   // (wanted: he is one of the police after him now)
      let c = o.confront;
      if (!c) {
        if (!raised || !threat || !this.sees(o, P.x, P.z)) continue;
        c = o.confront = { t: 0, held: 0, down: 0, warned: false, fire: false };
        o.aimT = 0; o.fireT = 0.3;
      }
      c.t += dt;
      c.held = raised ? c.held + dt : Math.max(0, c.held - dt * 0.5);
      c.down = gun && inside ? 0 : c.down + dt;
      if (!c.warned && c.t > 0.5) { c.warned = true; G.hud.toast('¡SUELTE EL ARMA!', 'The guard has you covered: put the gun away', true, true); }
      // (keeping it up after being told, or firing it)
      if (!c.fire && c.warned && (c.held > 3 || (G.combat.shotT < 0.2 && inside))) { c.fire = true; if (h.trip()) this.alarm(); }
      if (c.down > 3 && !c.fire) o.confront = null;
    }
  }

  /** Has `o` a clear look at (X, Z), whichever way he was facing? */
  sees(o, X, Z) {
    if (dist(o.x, o.z, X, Z) > 16) return false;
    const [gx, gy] = this.B(o.x, o.z), [px, py] = this.B(X, Z);
    return !H.boxes.some(([x0, x1, y0, y1, h]) => (h === null || h >= 2) && crosses(gx, gy, px, py, x0, x1, y0, y1)) && !(!this.heist.open && crosses(gx, gy, px, py, BANK.HINGE[0], BANK.HINGE[0] + BANK.DOOR_W, BANK.HINGE[1], BANK.HINGE[1] + 0.2));
  }

  /** The guards on their posts by day; by night one, going round the hall. */
  keepGuards(d, day, dt) {
    if ((this.guardT -= dt) > 0) return;
    this.guardT = 1;
    const G = this.G, O = G.combat.officers;
    this.guards = this.guards.filter((g) => !g.man.gone && O.list.includes(g.man));   // (arrests and new games clear them away)
    if (d > GUARD_OUT) { this.dropGuards(); return; }
    if (d > GUARD_IN || this.guards.length || G.wanted.level || this.heist.alarm || d < 26) return;   // (never put down in front of him)
    const [bx, by] = [BANK.W / 2, 6.25], [cx, cz] = this.W(bx, by);
    const beat = day ? null : { kind: 'walk', cx, cz, c: this.lot.c, s: this.lot.s, hw: 8.8 + 0.75, hd: 2.45 + 0.75 };
    this.guards = (day ? BANK.GUARDS : BANK.NIGHT_GUARD).map(([x, y, dx, dy]) => {
      const [X, Z] = this.W(x, y);
      const extra = { heading: this.heading(dx, dy), post: true, bank: true };
      if (beat) { const [sx, sz] = G.peds.ring(beat, 0); return { man: O.add(sx, sz, { ...extra, b: beat, s: 0, dir: 1 }) }; }
      return { man: O.add(X, Z, extra) };
    });
  }

  /** Takes the guards off their posts. One who has gone after him stays one of the police (officers.js sees to him). */
  dropGuards() {
    for (const g of this.guards) if (!g.man.gone && g.man.mode === 'patrol') this.G.combat.officers.remove(g.man);
    this.guards = [];
  }

  /** Is bag `i` where he can fill it: on him, or lying beside him (of his frame's px, py)? */
  bagAtHand(i, px, py) {
    const b = this.bags?.[i]; if (!b) return false;
    if (b.state !== 'floor') return true;   // (on him, folded away or not)
    const [x, y] = this.B(b.group.position.x, b.group.position.z);
    return Math.hypot(px - x, py - y) < 2.4;
  }

  /** The thing at hand that the use key does, or a word about why not: { key, label, hold, done }, { key, label, tap } or { label }. */
  offer(px, py, day, gun, threat) {
    const h = this.heist, acts = this.acts, near = (x, y, r) => Math.hypot(px - x, py - y) < r, P = this.props;
    if (!h.open && near(...BANK.WHEEL, 1.3)) {
      const stand = [BANK.HINGE[0] + BANK.HUB[0], BANK.HINGE[1] - 0.86];
      return h.combo ? { key: 'wheel', label: 'HOLD · OPEN THE VAULT', hold: RULES.HOLD.wheel, stand, view: DOOR_VIEW, done: () => this.openVault() }
        : { label: day ? 'THE VAULT · THE MANAGER KNOWS THE COMBINATION' : 'THE VAULT · THE COMBINATION IS SOMEWHERE HERE' };
    }
    // the open door: from the hall side of it
    if (h.open && !this.opening && px > BANK.HINGE[0] - 0.2 && near(BANK.HINGE[0] + 0.55, BANK.HINGE[1] - 1.7, 0.95)) return { key: 'close', label: 'CLOSE THE VAULT', tap: () => { this.view = this.heading(...DOOR_VIEW); acts.run('closeVault', acts.closeVault()); } };
    const desk = P.desk, atDesk = near(desk.base.x, 18.1, 1.25);
    if (!h.combo) {
      const m = this.staff.find((p) => p.role === 'manager');
      if (day && m.b && !m.down) {   // (with nobody to make talk, the desk)
        const [mx, my] = this.B(m.x, m.z); if (!near(mx, my, 2.8)) return null;
        return threat ? { key: 'combo', label: 'HOLD · “THE COMBINATION!”', hold: RULES.HOLD.combo, done: () => this.learn('«Cuatro · dieciocho · sesenta y uno…»', 'The manager gives you the combination') }
          : { label: gun ? 'AIM YOUR GUN TO MAKE THE MANAGER TALK' : 'DRAW A GUN TO MAKE THE MANAGER TALK' };
      }
      return atDesk ? { key: 'desk', label: 'SEARCH THE DESK', tap: () => acts.run('desk', acts.searchDesk()) } : null;
    }
    if (atDesk && desk.out > 0.05) return { key: 'shutdesk', label: 'SHUT THE DRAWER', tap: () => acts.run('shut', acts.shutDrawer({ kind: 'desk', face: [0, -1] })) };
    let best = null, bd = Infinity, open = null, od = Infinity;
    for (const l of this.loot) {
      const d = Math.hypot(px - l.at[0], py - l.at[1]);
      if (d >= l.reach) continue;
      if (h.open && d < bd && h.has(l.kind, l.i)) { best = l; bd = d; }
      if (l.kind === 'box' && d < od && P.drawers[l.i].out > 0.05) { open = l; od = d; }
    }
    const shut = open && { key: 'shut' + open.i, label: 'SHUT THE DRAWER', tap: () => acts.run('shut', acts.shutDrawer(open)) };
    if (!best) return shut;
    const have = h.bags.map((_, i) => i).filter((i) => this.bagAtHand(i, px, py));
    if (!have.length) return shut || { label: 'YOUR BAGS LIE WHERE YOU LEFT THEM' };
    if (!have.some((i) => h.fits(best.kind, i))) return shut || { label: have.length < RULES.BAGS ? 'THE BAG IS FULL · THE OTHER LIES WHERE YOU LEFT IT' : 'BOTH BAGS ARE FULL' };
    const label = { sack: 'TAKE THE PAYROLL', stack: 'TAKE THE NOTES', box: 'EMPTY THE DRAWER' }[best.kind];
    return { key: best.kind + best.i, label, view: true, face: best.face, tap: () => acts.run('collect', acts.collect(best)) };
  }
  learn(es, en) { this.heist.learn(); this.G.hud.toast(es, en, false, true); this.changed(); }
  /** The bolts are drawn: he hauls the door open (bankacts.js), and its own weight takes it the rest of the way (swingDoor). */
  openVault() {
    if (!this.heist.openVault()) return;
    this.setDoorBox(false); this.setBolts(1); this.opening = true; this.coast = 0.32; this.changed();
    const w = this.acts.wheel; w.k = 0; w.loop?.stop(); w.loop = null;
    const [X, Z] = this.W(BANK.HINGE[0] + 1.1, BANK.HINGE[1] - 0.9), p = this.G.player;
    if (Math.hypot(p.x - X, p.z - Z) < 2.5) this.hauling = this.acts.run('vault', this.acts.haulDoor());   // (the door waits for his hands)
  }
  /** The vault is wired: the bells, four stars at once, the street shut and men coming in after him (bankraid.js). */
  vaultAlarm() {
    const G = this.G, P = G.playerPos();
    this.raid.start();
    this.bells.ring(150);
    G.wanted.crime('vaultRobbery', { x: P.x, z: P.z, told: true });
    G.hud.toast('¡ALARMA GENERAL!', 'The police are coming in for you', true, true);
  }

  /** The hinges' groan while the door moves at `w` rad/s. */
  groan(w) {
    if (!this.door) return;
    const at = this.door.localToWorld(new THREE.Vector3(1.4, 1.1, 0));
    if (!this.hinges) { this.hinges = this.sounds.loop('groan', at); this.loops.push(this.hinges); }
    this.hinges.drive(0.2 + w * 1.1, at);
  }
  stopGroan() { if (!this.hinges) return; this.hinges.stop(); const i = this.loops.indexOf(this.hinges); if (i >= 0) this.loops.splice(i, 1); this.hinges = null; }

  /** The door going on by itself once nobody has hold of it: it loses a little speed on the way and meets its stop. */
  swingDoor(dt) {
    // (the alarm's contact is at the door: it goes as the door leaves its frame)
    if (this.heist.open && !this.wired && this.swing > 0.03) { this.wired = true; this.vaultAlarm(); this.changed(); }
    if (this.settle) {   // (off its stop and back, less each time)
      const q = this.settle; q.t += dt;
      this.setSwing(1 - (q.v * 0.07 * Math.exp(-4.5 * q.t) * Math.abs(Math.sin(9 * q.t))) / SWUNG);
      if (q.t > 1.2) { this.settle = null; this.setSwing(1); }
    }
    if (!this.opening || !this.door || this.hauling) return;
    this.coast = Math.max(0.16, this.coast - 0.07 * dt);
    const a = Math.min(SWUNG, this.swing * SWUNG + this.coast * dt);
    this.setSwing(a / SWUNG); this.groan(this.coast);
    if (a >= SWUNG) {
      this.opening = false; this.stopGroan(); this.solid(this.leafBox, true); this.settle = { t: 0, v: this.coast };
      this.sounds.play('boom', this.door.localToWorld(new THREE.Vector3(1.6, 1.1, 0)), { gain: 0.45 + this.coast * 0.6 });
    }
  }

  /** The bag: where it goes when he needs his hands, what the bag key does, and the money going to his account at home. */
  keepBag(dt, input, foot, prompted) {
    const G = this.G, h = this.heist, p = G.player, P = G.playerPos(), acts = this.acts;
    // both hands wanted: the wheel, the vault's door, a long gun, his fists, a climb; the bag in his hand goes on his back until they are free
    const c = G.combat, long = c.armed && !c.blade && c.weapon.id !== 'pistol' && c.weapon.id !== 'revolver', m = c.melee;
    const busy = acts.wheel.k > 0.01 || acts.name === 'vault' || acts.name === 'closeVault'
      || (!acts.busy && (long || (!c.armed && (!!m?.id || m?.fightT > 0 || m?.block)) || !!c.react || !!c.takedown?.on || !!p.traverse?.on));
    this.backT = busy ? 0.6 : this.backT - dt;
    // he has set the one in his hand down, and has the other: that is the one in his hand now
    if (!acts.busy && !carried(this.bag)) { const i = this.bags.findIndex(carried); if (i >= 0) h.active = i; }
    this.bags.forEach((bag, i) => {
      h.bags[i].held = carried(bag);
      if (!carried(bag)) return;
      if (i === h.active) {
        if (bag.state === 'hand' && busy) { bag.turnTo('back', this.bags.some((o, j) => j !== i && o.state === 'back') ? -1 : 1); this.sounds.play('cloth', bag.group.position); }
        else if (bag.state === 'back' && this.backT <= 0 && !acts.busy) { bag.turnTo('hand'); this.sounds.play('cloth', bag.group.position); }
      } else if (bag.state === 'hand' && !acts.gen) bag.turnTo('back', 1);
      bag.group.visible = !p.inCar && !G.aircraft?.pilot;
    });
    const home = dist(P.x, P.z, SAFEHOUSE.x, SAFEHOUSE.z) < HOME, mine = this.bags.some(carried);
    if (foot && !acts.busy) {
      let near = -1, nd = 1.4;
      this.bags.forEach((b, i) => { const d = dist(P.x, P.z, b.group.position.x, b.group.position.z); if (b.state === 'floor' && d < nd && Math.abs(b.floorAt - acts.floor()) < 0.6) { near = i; nd = d; } });
      if (home && mine) near = -1;   // (at home the key sets them down, one after the other)
      const can = near >= 0 || (mine && !p.air);
      if (can && !prompted && (near >= 0 || (home && h.total))) G.hud.prompt(this.ctx.kn('bag'), near >= 0 ? (mine ? 'TAKE THE OTHER BAG TOO' : 'PICK UP THE BAG') : G.wanted.level ? 'SET THE BAG DOWN · THE MONEY STAYS IN IT WHILE THEY ARE AFTER YOU' : 'SET THE BAG DOWN · THE MONEY GOES TO YOUR ACCOUNT');
      if (can && input.hit('bag')) acts.run(near >= 0 ? 'pickUp' : 'putDown', near >= 0 ? acts.pickUp(near) : acts.putDown());
    }
    const alive = !G.dying && G.combat.health > 0;
    this.bags.forEach((bag, i) => {
      if (bag.state === 'floor') {
        const held = h.bags[i];
        bag.update(dt, held.count, null, held.bag / RULES.LIMIT);
        // set down at home, with nobody after him: what is in it is his
        const there = dist(bag.group.position.x, bag.group.position.z, SAFEHOUSE.x, SAFEHOUSE.z) < HOME;
        bag.lie = there && held.bag && G.wanted.level === 0 && alive ? (bag.lie || 0) + dt : 0;
        if (bag.lie > 1.1) {
          const got = h.deliver(G.wanted.level, true, i);
          if (got) {
            G.save.cash = (G.save.cash || 0) + got;
            this.sounds.play('banked', bag.group.position);
            G.hud.toast('A SALVO', `${money(got)} is in your account`, false, true);
            bag.stow(); bag.lie = 0; this.changed(); this.keep();
          }
        }
        // an empty one left behind is folded and gone with him again
        if (bag.state === 'floor' && !held.bag && !held.count && !acts.gen && dist(P.x, P.z, bag.group.position.x, bag.group.position.z) > 30) { bag.stow(); this.changed(); }
      }
      if (p.inCar && carried(bag)) bag.group.visible = false;
    });
  }

  /** The bank at its work, and the lamps with the bells. */
  life(dt, day, d) {
    for (const l of this.props.lamps) l.update(dt, this.bells.on);
    if (this.bells.on && !this.rang) this.sounds.play('relay', { x: this.center[0], y: this.top + 3, z: this.center[1] });
    this.rang = this.bells.on;
    if (!day || d > 30 || this.heist.alarm || (this.chatter -= dt) > 0) return;
    this.chatter = 1.5 + Math.random() * 4.5;
    const at = this.staff.filter((p) => p.b && !p.down && !p.up && p.role !== 'client'), p = at[Math.floor(Math.random() * at.length)];
    if (p) this.sounds.play(['typing', 'typing', 'stamp', 'riffle'][Math.floor(Math.random() * 4)], { x: p.x, y: this.top + 1.1, z: p.z }, { gain: 0.8 });
  }

  /** While he is at something the camera comes round to where his hands show, unless the player turns it himself. */
  frame(dt) {
    const rig = this.G.rig;
    if (!this.acts.busy) { this.framed = true; this.left = null; }
    else if (this.left !== null && Math.abs(turn(this.left, rig.yaw)) > 0.025) this.framed = false;   // (he has moved the camera: it is his)
    if (!this.framed || this.view === null || this.view === undefined || !this.acts.busy) { this.left = null; return; }
    if (rig.first) { rig.pitch += (0.42 - rig.pitch) * (1 - Math.exp(-3 * dt)); rig.yaw += turn(rig.yaw, this.G.player.heading) * (1 - Math.exp(-3 * dt)); }
    else { rig.yaw += turn(rig.yaw, this.view) * (1 - Math.exp(-2.4 * dt)); rig.pitch += (0.34 - rig.pitch) * (1 - Math.exp(-2 * dt)); }
    this.left = rig.yaw;
  }

  update(dt, input) {
    if (!this.lot) return;
    const G = this.G, h = this.heist, P = G.playerPos(), foot = !G.player.inCar && !G.aircraft?.pilot && !G.dying;
    const d = dist(P.x, P.z, ...this.center), day = isDay(G.clock.hour), [px, py] = this.B(P.x, P.z), inside = foot && this.within(px, py);
    // ---- who is there
    if (!this.present && d < PEOPLE_IN) this.setStaff(true, day);
    else if (this.present && d > PEOPLE_OUT) this.setStaff(false, day);
    this.keepGuards(d, day, dt);
    if (h.tick(dt, d > GUARD_OUT)) {
      this.wired = false; this.setWheel(0); this.bells.stop();
      // (an empty bag left lying goes back to the alley with the money)
      if (this.bags) this.saved = { places: this.bags.map((b, i) => (b.state === 'floor' && h.bags[i].bag ? [b.at.x, b.floorAt, b.at.z, b.yaw] : null)) };
      this.furnish();
    }
    this.bells.update(dt, d, inside);
    if (this.recovered && !G.dying) { G.hud.toast('THE BANK MONEY IS GONE', `${money(this.recovered)} recovered by the police`, true, true); this.recovered = 0; }
    this.raid.update(dt, inside);
    this.sounds.update(G.rig.cam);
    if (!this.props) return;
    this.props.root.visible = d < 60;
    this.swingDoor(dt);
    this.life(dt, day, d);
    // ---- the alarm
    const gun = G.wanted.gunOut;
    // a gun in his hand is one thing; a gun brought up is another. Only that puts their hands in the air, and there they stay
    // while he has it out (or, once the bells are going, while he is in there at all)
    if (!inside || (!gun && !h.alarm)) this.threat = false;
    else if (gun && G.player.aiming) this.threat = true;
    const threat = this.threat;
    const behind = inside && BANK.RESTRICTED.some(([x0, x1, y0, y1]) => px > x0 && px < x1 && py > y0 && py < y1);
    const open = this.staff.some((p) => p.b) || this.guards.length > 0;
    if (open) {
      const by = day && this.staff.some((p) => p.b), armed = by ? threat : gun && inside;
      const e = h.watch(dt, { inside, behind, gun: armed, seen: inside && this.seen(P.x, P.z), day: by });
      if (e === 'alarm') this.alarm();
      else if (e === 'warn') G.hud.toast(armed ? '¡TIENE UN ARMA!' : '¡OIGA! ¡AHÍ NO SE PUEDE PASAR!', armed ? 'Somebody will reach the alarm' : 'Staff only', true, true);
      if (inside && !h.alarm && this.staff.some((p) => p.b && p.down)) { h.trip(); this.alarm(); }
    }
    this.confront(dt, P, inside, gun, threat);
    // ---- how they take it
    const shots = h.alarm;
    for (const p of this.staff) {
      if (!p.b || p.down) continue;
      p.upT = threat ? (p.upT || 0) + dt : 0; p.up = p.upT > (p.react ??= 0.25 + Math.random() * 0.7);   // (not all on the same frame)
      p.cower = shots && p.role === 'client';
      const look = p.up && !p.cower ? Math.atan2(P.x - p.x, P.z - p.z) : p.home[2];
      p.heading += turn(p.heading, look) * (1 - Math.exp(-4 * dt));
    }
    // ---- the use key
    const acts = this.acts;
    let prompt = null, holding = false;
    if (inside && this.loot && !acts.gen) {
      // (mid-hold the thing in hand stays the thing in hand, though he has been moved to stand to it)
      prompt = this.holding && this.pending?.key === this.holding && input.raw('interact') ? this.pending : this.offer(px, py, day, gun, threat);
      this.pending = prompt;
    }
    if (prompt?.hold) {
      const down = input.raw('interact');
      if (this.holding !== prompt.key) { this.holding = prompt.key; this.held = 0; }
      const turning = down && prompt.key === 'wheel';
      this.held = down && (!turning || acts.wheel.k > 0.85) ? this.held + dt : down ? this.held : 0;
      G.hud.prompt(this.ctx.kn('interact'), prompt.label, down);
      holding = turning;
      if (turning) this.view = this.heading(...prompt.view);
      if (this.held >= prompt.hold) { this.held = 0; this.holding = null; this.pending = null; holding = false; prompt.done(); }
    } else {
      this.holding = null; this.held = 0;
      if (prompt?.tap) {
        G.hud.prompt(this.ctx.kn('interact'), prompt.label);
        if (input.hit('interact')) {
          if (prompt.view) this.view = this.heading(prompt.face[0] * 0.55 + prompt.face[1] * 0.83, prompt.face[1] * 0.55 - prompt.face[0] * 0.83);
          else this.view = null;
          this.framed = true; prompt.tap();
        }
      } else if (prompt) G.hud.prompt('·', prompt.label);
    }
    acts.turnWheel(dt, holding, this.held);
    acts.update(dt, input);
    this.keepBag(dt, input, foot, !!prompt);
    this.frame(dt);
    G.player.load = h.load;
    if (this.dirty && (this.saveT -= dt) <= 0) { this.keep(); this.saveT = 2; }
    // ---- the bank's own corner of the screen
    const lines = [];
    if (acts.dialing !== null) lines.push([`Combination · ${['4', '18', '61'].map((n, i) => (i < acts.dialing ? `${n} ✓` : i === acts.dialing ? `‹ ${n} ›` : '··')).join('  ')}`]);
    if (h.countdown !== null && d < 60) lines.push([`Silent alarm in ${Math.ceil(h.countdown)} s`, 'alarm']);
    else if (h.alarm && inside) lines.push(['¡Alarma!', 'alarm']);
    h.bags.forEach((b) => { if (b.bag) lines.push([`Bag ${money(b.bag)}${b.bag >= RULES.LIMIT ? ' · full' : ` of ${money(RULES.LIMIT)}`} · ${!b.held ? 'it lies where you left it' : G.wanted.level ? 'lose the police' : 'set it down at the safehouse'}`]); });
    this.show(lines, this.holding && this.held > 0 ? Math.min(1, this.held / prompt.hold) : null);
  }
}

const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const carried = (b) => b.state === 'hand' || b.state === 'back';

/** Does the segment (ax, ay)-(bx, by) cross the box? */
function crosses(ax, ay, bx, by, x0, x1, y0, y1) {
  let t0 = 0, t1 = 1;
  for (const [a, d, lo, hi] of [[ax, bx - ax, x0, x1], [ay, by - ay, y0, y1]]) {
    if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return false; continue; }
    let a0 = (lo - a) / d, a1 = (hi - a) / d; if (a0 > a1) [a0, a1] = [a1, a0];
    t0 = Math.max(t0, a0); t1 = Math.min(t1, a1); if (t0 > t1) return false;
  }
  return true;
}
