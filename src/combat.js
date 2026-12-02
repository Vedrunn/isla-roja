// Weapons, the Tab weapon wheel, shooting (on foot and from cars), player health and the combat HUD.
import * as THREE from 'three';
import { raycast } from './world.js';
import { FAILS } from './missions.js';
import { Officers } from './officers.js';
import { trace, apply, hurtPed } from './ballistics.js';
import { clamp, dist } from './util.js';
import { gunIcon, statBars, GUN_CSS } from './gunicons.js';

FAILS.killed = ['WASTED', 'They took you to the hospital.'];

export const WEAPONS = [
  { id: 'fists', name: 'FISTS', damage: 35, rate: 0.45, range: 1.9 },
  { id: 'pistol', name: 'PISTOL', damage: 34, rate: 0.28, range: 80, clip: 12, spare: 108, spread: 0.01, reload: 1.1, kick: 0.012, tone: 1500 },
  { id: 'revolver', name: 'REVOLVER', damage: 60, rate: 0.55, range: 90, clip: 6, spare: 48, spread: 0.007, reload: 1.8, kick: 0.03, tone: 1100 },
  { id: 'smg', name: 'TOMMY GUN', damage: 17, rate: 0.085, auto: true, range: 60, clip: 50, spare: 250, spread: 0.03, reload: 2.1, kick: 0.005, tone: 1800 },
  { id: 'shotgun', name: 'SHOTGUN', damage: 15, pellets: 8, rate: 0.85, range: 35, clip: 8, spare: 48, spread: 0.05, reload: 2.4, kick: 0.045, tone: 700 },
  { id: 'rifle', name: 'AK-47', damage: 30, rate: 0.11, auto: true, range: 130, clip: 30, spare: 180, spread: 0.013, reload: 1.9, kick: 0.008, tone: 1300 },
  { id: 'sniper', name: 'SNIPER', damage: 120, rate: 1.1, range: 320, clip: 5, spare: 35, spread: 0.06, reload: 2.6, kick: 0.025, tone: 800 },
];
const CAR_GUNS = new Set(['pistol', 'revolver', 'smg']); // what can be fired from the wheel
const SCOPE = [22, 11, 5.5];                             // scope fields of view, in degrees

const CSS = GUN_CSS + `
/* the weapon panel, in the column at the top right */
#vitals { padding: 7px 9px 8px; display: flex; flex-direction: column; gap: 5px; }
#vitals .v-gun { display: grid; grid-template-columns: 96px 1fr; gap: 8px; align-items: center; }
#vitals .v-ic { height: 42px; color: var(--cream); }
#weapon-name { font-size: 13px; letter-spacing: 3px; line-height: 1; }
#weapon-ammo { display: flex; align-items: baseline; gap: 5px; margin-top: 3px; min-height: 26px; }
#weapon-ammo b { font-size: 26px; line-height: 1; letter-spacing: 1px; }
#weapon-ammo span { font: 12px var(--type); opacity: .75; }
#weapon-ammo.low b { color: #ff6a4d; }
#vitals .v-mag { position: relative; height: 7px; background: rgba(239,227,198,.12); border: 1px solid rgba(239,227,198,.55); }
#vitals .v-mag span { display: block; height: 100%; width: 0; background: var(--cream); }
#vitals .v-mag.reload span { background: var(--gold); }
#vitals .v-mag.empty span { background: var(--red); }
#vitals .v-mag em { position: absolute; inset: -2px 0 0 0; font: 700 8px/10px var(--display); font-style: normal; letter-spacing: 3px; text-align: center; color: var(--ink); }
#vitals .v-bullets { display: none; flex-wrap: wrap; gap: 2px; min-height: 14px; }
#vitals .v-bullets u { display: block; width: 4px; height: 13px; border-radius: 2px 2px 1px 1px; background: rgba(239,227,198,.18); text-decoration: none; }
#vitals .v-bullets u.on { background: linear-gradient(90deg, #f2d68a, #b8862c 60%, #8a6120); box-shadow: 0 0 0 1px rgba(0,0,0,.35); }
#vitals .v-hp { display: grid; grid-template-columns: 42px 1fr 26px; align-items: center; gap: 6px; font-size: 10px; letter-spacing: 2px; }
#vitals .v-hp label { opacity: .75; }
#vitals .v-hp b { text-align: right; font-size: 13px; letter-spacing: 0; }
#vitals .hp { height: 8px; background: rgba(239,227,198,.12); border: 1px solid rgba(239,227,198,.55); }
#vitals .hp span { display: block; height: 100%; background: #4fa557; transition: width .15s; }
#vitals .hp.low span { background: var(--red); animation: blink .7s steps(2) infinite; }
#vitals .v-slots { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
#vitals .v-slot { position: relative; height: 25px; padding: 4px 2px 1px; border: 1px solid rgba(239,227,198,.3); color: rgba(239,227,198,.85); --gun-dark: #1c1a16; }
#vitals .v-slot i { position: absolute; left: 2px; top: 0; font: 700 8px/9px var(--display); font-style: normal; color: var(--gold); }
#vitals .v-slot.on { background: var(--red); border-color: var(--cream); color: #fff; --gun-dark: #7a0c1e; }
#vitals .v-slot.on i { color: var(--cream); }
#vitals .v-slot.locked { opacity: .28; }
#vitals .v-slot.nocar { opacity: .5; }
#crosshair { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%;
  border: 2px solid rgba(239,227,198,.85); box-shadow: 0 0 2px #000; }
#crosshair::after { content: ''; position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: var(--cream); }
#crosshair.hit { border-color: var(--red); transform: scale(1.35); }
#crosshair.hit.head { border-width: 4px; transform: scale(1.8); }
#scope { position: absolute; inset: 0; background: radial-gradient(circle at center, transparent 0 38vmin, rgba(0,0,0,.6) 38.6vmin, #000 40vmin); }
#scope::before, #scope::after { content: ''; position: absolute; left: 50%; top: 50%; background: #000; }
#scope::before { width: 76vmin; height: 2px; margin: -1px 0 0 -38vmin; }
#scope::after { height: 76vmin; width: 2px; margin: -38vmin 0 0 -1px; }
#scope i { position: absolute; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px; border-radius: 50%; background: var(--red); z-index: 1; }
#scope.hit i { width: 18px; height: 18px; margin: -9px; }
#scope small { position: absolute; left: 50%; bottom: 8vmin; transform: translateX(-50%); font: 14px var(--type); color: var(--cream); }
#hurt { position: absolute; inset: 0; opacity: 0; background: radial-gradient(ellipse at center, transparent 40%, rgba(200,16,46,.85) 100%); }

/* the weapon wheel (hold TAB) */
#wheel { position: absolute; inset: 0; z-index: 3; background: radial-gradient(circle at center, rgba(20,14,10,.45) 0, rgba(20,14,10,.82) 100%); }
#wheel .ring { position: absolute; left: 50%; top: 50%; width: 0; height: 0; transform: scale(var(--k, 1)); }
#wheel .slot { position: absolute; width: 158px; height: 102px; margin: -51px 0 0 -79px; padding: 8px 8px 6px; pointer-events: auto; cursor: pointer;
  display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center;
  background: rgba(28,26,22,.94); border: 2px solid var(--cream); box-shadow: 4px 4px 0 rgba(0,0,0,.45); color: var(--cream); transition: transform .08s; }
#wheel .slot .num { position: absolute; left: -2px; top: -2px; background: var(--red); color: var(--cream); font: 700 14px/20px var(--display); width: 24px; text-align: center; }
#wheel .slot .ic { width: 122px; height: 48px; }
#wheel .slot b { font: 600 14px/1 var(--display); letter-spacing: 2px; }
#wheel .slot small { font: 12px/1 var(--type); opacity: .85; }
#wheel .slot .pips { display: flex; gap: 2px; height: 4px; width: 100%; }
#wheel .slot .pips u { flex: 1; background: rgba(239,227,198,.18); }
#wheel .slot .pips u.on { background: var(--cream); }
#wheel .slot.on { background: var(--red); transform: scale(1.1); z-index: 1; --gun-dark: #7a0c1e; }
#wheel .slot.on .num { background: var(--ink); }
#wheel .slot.locked .ic { opacity: .3; }
#wheel .slot.locked small { color: var(--gold); opacity: 1; letter-spacing: 2px; }
#wheel .slot.off { opacity: .4; }
#wheel .hub { position: absolute; left: -112px; top: -104px; width: 224px; height: 208px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; text-shadow: 2px 2px 0 #000; }
#wheel .hub .hub-ic { width: 176px; height: 70px; color: var(--cream); }
#wheel .hub b { display: block; font-size: 22px; letter-spacing: 3px; line-height: 1; }
#wheel .hub .stats { width: 190px; text-align: left; }
#wheel .hub span { font: 12px var(--type); opacity: .8; }
`;
export class Combat {
  constructor(g, camera) {
    this.g = g; this.camera = camera; this.tracers = []; this.wheelOpen = false;
    this.officers = new Officers(g, this);
    this.initArms();
    this.buildHUD(); this.buildArms(); this.listen();
    this.reset();
  }

  get weapons() { return WEAPONS; }
  weaponIndex(id) { return WEAPONS.findIndex((w) => w.id === id); }
  get weapon() { return WEAPONS[this.index]; }
  get armed() { return this.index > 0; }
  get lookScale() { return this.wheelOpen ? 0 : this.scopeFov ? this.scopeFov / 70 : this.zoom ? 0.6 : 1; }
  /** Fists are free; every other weapon has to be bought at the gun shop. */
  has(i) { return i === 0 || this.owned.has(WEAPONS[i].id); }
  /** Can the weapon be used where the player is? */
  usable(i = this.index) { return this.has(i) && (!this.g.player.inCar || CAR_GUNS.has(WEAPONS[i].id)); }

  /** What the player owns, from the saved game. A new player has fists and a pistol. */
  initArms() {
    const saved = this.g.save.guns || { pistol: [12, 24] };
    this.owned = new Set(Object.keys(saved));
    this.ammo = WEAPONS.map((w) => { const s = saved[w.id]; return s ? { clip: s[0], spare: s[1] } : { clip: w.clip || 0, spare: 0 }; });
  }
  give(i) { const w = WEAPONS[i]; this.owned.add(w.id); this.ammo[i] = { clip: w.clip || 0, spare: Math.round((w.clip || 0) * 2) }; }
  saveArms() {
    const out = {};
    for (const [i, w] of WEAPONS.entries()) if (i && this.owned.has(w.id)) out[w.id] = [this.ammo[i].clip, this.ammo[i].spare];
    this.g.save.guns = out; this.g.writeSave?.();
  }

  reset() {
    this.health = 100; this.hurtT = 99; this.flash = 0; this.hitT = 0; this.headshot = false; this.punchT = 0;
    this.recoil = 0; this.index = 0; this.cooldown = 0; this.reloadT = 0; this.aimT = 0; this.shotT = 99;
    this.zoom = false; this.driveBy = false; this.scopeFov = 0; this.scopeStep = 0;
    this.closeWheel(false);
    this.officers.clear();
    const p = this.g.player; p.aiming = false; p.crouching = false; p.y = 0; p.vy = 0;
  }

  // ---------------------------------------------------------------- input
  listen() {
    addEventListener('mousemove', (e) => {
      if (this.wheelOpen && !document.pointerLockElement) this.point(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2);
    });
    addEventListener('wheel', (e) => {
      if (this.g.state !== 'play' || !e.deltaY || this.g.phone?.open) return; // the wheel scrolls the phone while it is out
      if (this.scopeFov) { this.scopeStep = clamp(this.scopeStep - Math.sign(e.deltaY), 0, SCOPE.length - 1); return; }
      let i = this.index;
      do i = (i + Math.sign(e.deltaY) + WEAPONS.length) % WEAPONS.length; while (i && !this.usable(i));
      this.select(i);
    }, { passive: true });
    // Ctrl is crouch, and the browser closes the tab on Ctrl+W without asking the page: make it ask.
    addEventListener('beforeunload', (e) => {
      if (this.g.state === 'play' || this.g.state === 'pause') { e.preventDefault(); e.returnValue = ''; }
    });
  }

  /** Weapon wheel, selection, aiming and reload. Returns the game's time scale (the wheel slows time). */
  controls(dt, I) {
    const p = this.g.player, car = p.inCar;
    if (!this.wheelOpen && I.pressed('Tab')) this.openWheel();
    if (this.wheelOpen) {
      this.openT += dt;
      const m = I.mouse();
      if (document.pointerLockElement && (m.x || m.y)) this.point(this.px + m.x, this.py + m.y);
      if (this.sticky && (I.pressed('Tab') || I.pressed('Mouse0'))) this.closeWheel(true);
      else if (!this.sticky && !I.down('Tab')) {
        if (this.openT < 0.25 && !this.moved) this.sticky = true; // a quick tap leaves the wheel open
        else this.closeWheel(true);
      }
    }
    for (let i = 0; i < WEAPONS.length; i++) {
      if (I.pressed(`Digit${i + 1}`)) { this.select(i); if (this.wheelOpen) this.hover = i; this.drawWheel(); }
    }
    if (!car && I.pressed('KeyR')) this.reload();
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const a = this.ammo[this.index], n = Math.min(this.weapon.clip - a.clip, a.spare);
        a.clip += n; a.spare -= n;
      }
    }
    const aim = I.down('Mouse2'), fire = I.down('Mouse0') || I.pressed('Mouse0');
    if (car && !this.wheelOpen && (aim || fire) && !CAR_GUNS.has(this.weapon.id)) this.drawCarGun();
    const ready = this.armed && !this.wheelOpen && this.usable();
    this.zoom = ready && aim;
    this.aimT -= dt;
    if (ready && (aim || fire)) this.aimT = 1.2;
    p.aiming = !car && this.armed && this.aimT > 0;
    this.driveBy = !!car && ready && this.aimT > 0;
    this.scopeFov = !car && this.zoom && this.weapon.id === 'sniper' && this.reloadT <= 0 ? SCOPE[this.scopeStep] : 0;
    return this.wheelOpen ? 0.2 : 1;
  }

  /** Shooting from a car with the wrong thing in hand: pull out a gun that works there. */
  drawCarGun() {
    const i = ['smg', 'pistol', 'revolver'].map((id) => WEAPONS.findIndex((w) => w.id === id)).find((n) => this.has(n) && this.ammo[n].clip + this.ammo[n].spare > 0);
    if (i !== undefined) this.select(i);
  }

  select(i) {
    if (i === this.index || !this.has(i)) return;
    this.index = i; this.reloadT = 0; this.aimT = 0; this.cooldown = 0.2;
    if (i) this.g.sound.draw();
    if (this.ammo[i].clip === 0) this.reload();
  }

  reload() {
    const w = this.weapon, a = this.ammo[this.index];
    if (!w.clip || this.reloadT > 0 || a.clip >= w.clip || a.spare <= 0) return;
    this.reloadT = w.reload; this.reloadLen = w.reload;
    this.g.sound.reload(w.id, w.reload);
  }

  // ---------------------------------------------------------------- weapon wheel
  openWheel() {
    this.wheelOpen = true; this.openT = 0; this.sticky = false; this.moved = false; this.hover = this.index; this.px = 0; this.py = 0;
    this.el.wheel.classList.remove('hidden');
    this.drawWheel();
  }
  closeWheel(applyChoice) {
    if (applyChoice && this.wheelOpen && this.usable(this.hover)) this.select(this.hover);
    this.wheelOpen = false; this.el.wheel.classList.add('hidden');
  }
  /** Highlight the slot in the direction (x, y) from the middle of the wheel. */
  point(x, y) {
    const len = Math.hypot(x, y), k = len > 90 ? 90 / len : 1;
    this.px = x * k; this.py = y * k;
    if (len < 28) return;
    const n = WEAPONS.length, turn = Math.atan2(x, -y) / (Math.PI * 2);
    const i = (Math.round(turn * n) + n) % n;
    this.moved = true;
    if (i !== this.hover) { this.hover = i; this.drawWheel(); }
  }
  drawWheel() {
    if (!this.wheelOpen) return;
    this.el.wheel.style.setProperty('--k', Math.min(1, innerHeight / 650, innerWidth / 800));
    this.slots.forEach((s, i) => {
      const w = WEAPONS[i], a = this.ammo[i];
      s.classList.toggle('on', i === this.hover);
      s.classList.toggle('off', this.has(i) && !this.usable(i));
      s.classList.toggle('locked', !this.has(i));
      s.querySelector('small').textContent = !this.has(i) ? 'GUN SHOP' : w.clip ? `${a.clip} / ${a.spare}` : 'MELEE';
      const pips = s.querySelectorAll('.pips u'), full = w.clip && this.has(i) ? Math.round((a.clip / w.clip) * pips.length) : 0;
      pips.forEach((u, n) => u.classList.toggle('on', n < full));
    });
    const h = WEAPONS[this.hover];
    if (this.hubShown !== this.hover) { this.hubShown = this.hover; this.el.hubIcon.innerHTML = gunIcon(h.id); this.el.hubStats.innerHTML = statBars(h); }
    this.el.hubName.textContent = h.name;
  }

  // ---------------------------------------------------------------- shooting
  /** Called after the camera has moved, so shots go where the crosshair is. */
  shoot(dt, I) {
    this.cooldown -= dt;
    const w = this.weapon, car = this.g.player.inCar;
    if (!this.wheelOpen && this.reloadT <= 0 && this.cooldown <= 0 && (!car || (this.armed && this.usable()))) {
      if (w.auto ? I.down('Mouse0') : I.pressed('Mouse0')) { if (w.clip) this.fire(); else this.punch(); }
    }
    this.pose(dt);
    this.drawHUD(dt);
  }

  fire() {
    const w = this.weapon, a = this.ammo[this.index], g = this.g, p = g.player, car = p.inCar;
    if (a.clip <= 0) { this.g.sound.click(); return this.reload(); }
    this.recoil = 1;
    a.clip--; this.cooldown = w.rate; this.aimT = 1.2; this.shotT = 0;
    if (!car) { p.aiming = true; p.heading = g.rig.yaw; p.sync(); }
    const from = car || p;
    const origin = this.camera.position, aim = this.camera.getWorldDirection(new THREE.Vector3());
    // Start the ray level with the player so nothing behind them can be hit.
    const skip = Math.max(0, (from.x - origin.x) * aim.x + (1.4 - origin.y) * aim.y + (from.z - origin.z) * aim.z);
    const muzzle = this.muzzle(aim), chestY = muzzle.y;
    let spread = w.spread * (this.zoom ? 0.55 : 1) * (car ? (car.speed > 3 ? 1.7 : 1.15) : (p.crouching ? 0.7 : 1) * (p.speed ? 1.4 : 1));
    if (this.scopeFov) spread = 0; // a scoped rifle goes exactly where the cross is
    for (let n = 0; n < (w.pellets || 1); n++) {
      const d = aim.clone();
      d.x += (Math.random() - 0.5) * 2 * spread; d.y += (Math.random() - 0.5) * 2 * spread; d.z += (Math.random() - 0.5) * 2 * spread;
      d.normalize();
      const start = origin.clone().addScaledVector(d, skip);
      const hit = trace(g, this.officers, start, d, w.range);
      const end = start.clone().addScaledVector(d, hit.t);
      const open = raycast(g.grid, from.x, chestY, from.z, end.x, end.y, end.z);
      if (open < 0.97) { end.set(from.x + (end.x - from.x) * open, chestY + (end.y - chestY) * open, from.z + (end.z - from.z) * open); hit.kind = null; }
      this.tracer(muzzle, end);
      apply(g, this, hit, w.damage);
    }
    g.rig.pitch = clamp(g.rig.pitch - w.kick * (car ? 0.5 : 1), -0.5, 1);
    this.g.sound.gunshot(w.id, 1);
    this.alarm();
    if (a.clip === 0) this.reload();
  }

  punch() {
    const g = this.g, p = g.player;
    this.cooldown = this.weapon.rate || 0.45; this.punchT = 0.38; this.shotT = 0;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const inReach = (q) => { const d = dist(p.x, p.z, q.x, q.z); return d < WEAPONS[0].range && ((q.x - p.x) * fx + (q.z - p.z) * fz) / (d || 1) > 0.4; };
    const cop = this.officers.list.find((c) => c.mode !== 'down' && inReach(c));
    if (cop) {
      g.sound.punch(true);
      this.wanted(55, cop.soldier ? 'HIT A SOLDIER' : 'HIT A POLICE OFFICER'); g.wanted.addHeat(0.6); this.officers.damage(cop, WEAPONS[0].damage);
      if (cop.mode === 'down') g.wanted.kill(cop.soldier ? 'soldier' : true);
      return;
    }
    const ped = g.peds.list.find((q) => q.b && !q.down && inReach(q));
    g.sound.punch(!!ped);
    if (!ped) return;
    if (hurtPed(g, ped, WEAPONS[0].damage)) this.wanted(30, 'KILLED SOMEONE');
    else { g.susp.bump(30, 1); g.hud.toast('ASSAULT', '', true); }
  }

  /** Raise suspicion to at least `level`. */
  wanted(level, text) {
    const s = this.g.susp;
    if (s.value >= level) { s.quietT = 0; return; }
    s.bump(level - s.value, 1);
    if (text) this.g.hud.toast(text, '', true);
  }

  /** A gunshot: police nearby react at once, bystanders run. */
  alarm() {
    const g = this.g, p = g.player.inCar || g.player;
    const copNear = g.copInfo.nearest < 60;
    let heard = 0;
    for (const q of g.peds.list) {
      if (!q.b || q.down) continue;
      const d = dist(p.x, p.z, q.x, q.z);
      if (d > 35) continue;
      heard++; q.fleeT = 4; q.fvx = (q.x - p.x) / (d || 1); q.fvz = (q.z - p.z) / (d || 1);
      g.comms?.bark('flee', q);
    }
    if (copNear) this.wanted(30, 'SHOTS FIRED'); // shots alone are worth one star
    else if (heard && g.susp.value < 30) g.susp.bump(6, 1);
  }

  hurt(amount) {
    this.health = Math.max(0, this.health - amount); this.hurtT = 0; this.flash = 1;
    this.g.rig.shake = Math.max(this.g.rig.shake, 0.25);
  }

  /** Per-frame: officers, health recovery and tracer fade. */
  update(dt, P) {
    const cops = this.officers.update(dt, P), info = this.g.copInfo;
    info.seeing += cops.seeing; info.nearest = Math.min(info.nearest, cops.nearest);
    this.hurtT += dt; this.shotT += dt;
    if ((this.saveT = (this.saveT || 0) + dt) > 20) { this.saveT = 0; this.saveArms(); }
    if (this.g.hidden && this.health > 0) this.health = Math.min(100, this.health + 8 * dt); // rest in a hideout
    if (this.hurtT > 7 && this.health > 0 && this.health < 50) this.health = Math.min(50, this.health + 4 * dt);
    for (const t of this.tracers) { t.life -= dt; if (t.life <= 0) { this.g.scene.remove(t.line); t.line.geometry.dispose(); } }
    this.tracers = this.tracers.filter((t) => t.life > 0);
  }

  // ---------------------------------------------------------------- effects
  muzzle(aim) {
    const p = this.g.player, car = p.inCar;
    if (car) return new THREE.Vector3(car.x + aim.x * 1.3, 1.35, car.z + aim.z * 1.3);
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    return new THREE.Vector3(p.x + fx * 0.95 - fz * 0.12, 1.42 + p.y - p.crouch * 0.38, p.z + fz * 0.95 + fx * 0.12);
  }

  tracer(from, to) {
    this.tracerMat ??= new THREE.LineBasicMaterial({ color: '#fff0b0', transparent: true, opacity: 0.9 });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]), this.tracerMat);
    line.frustumCulled = false;
    this.g.scene.add(line);
    this.tracers.push({ line, life: 0.06 });
  }

  /** A shot somebody else fired (police, soldiers, helicopters, tank shells, explosions). `volume` already includes the distance. */
  bang(tone, volume, kind) {
    this.g.sound.gunshot(kind || (tone < 400 ? 'boom' : tone >= 1650 ? 'rifle' : tone >= 1450 ? 'smg' : 'pistol'), volume);
  }

  // ---------------------------------------------------------------- the player's guns and animation
  buildArms() {
    const hand = this.g.player.human.bones.RightHand;
    const M = (color, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: metal ? 0.35 : 0.8, metalness: metal });
    const box = (parent, w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
    };
    const steel = M('#2c2e33', 0.7), wood = M('#7a4a28');
    // where each gun is held, in the gun's own coordinates (barrel along +z)
    const grips = { pistol: [-0.08, -0.06], revolver: [-0.09, -0.1], smg: [-0.05, -0.2], shotgun: [-0.04, -0.24], rifle: [-0.06, -0.2], sniper: [-0.06, -0.22] };
    this.guns = WEAPONS.map((w) => {
      const g = new THREE.Group(), [gy, gz] = grips[w.id] || [0, 0];
      g.rotation.x = Math.PI / 2; g.position.set(0, -0.06 + gz, 0.03 - gy); g.visible = false; hand.add(g);
      if (w.id === 'pistol') { box(g, 0.05, 0.075, 0.26, 0, 0.0, 0.03, steel); box(g, 0.045, 0.13, 0.065, 0, -0.08, -0.06, steel); }
      if (w.id === 'revolver') { box(g, 0.04, 0.05, 0.3, 0, 0.02, 0.07, steel); box(g, 0.08, 0.08, 0.09, 0, -0.005, -0.03, steel); box(g, 0.045, 0.13, 0.065, 0, -0.09, -0.1, wood); }
      if (w.id === 'smg') { box(g, 0.07, 0.085, 0.45, 0, 0.0, 0.0, steel); box(g, 0.1, 0.17, 0.1, 0, -0.1, 0.03, steel); box(g, 0.05, 0.12, 0.06, 0, -0.07, -0.2, wood); box(g, 0.055, 0.1, 0.22, 0, -0.03, -0.33, wood); }
      if (w.id === 'shotgun') { box(g, 0.045, 0.05, 0.66, 0, 0.02, 0.17, steel); box(g, 0.065, 0.06, 0.2, 0, -0.035, 0.12, wood); box(g, 0.055, 0.1, 0.34, 0, -0.05, -0.32, wood); }
      if (w.id === 'rifle') {
        box(g, 0.055, 0.08, 0.44, 0, 0.0, -0.02, steel); box(g, 0.03, 0.03, 0.38, 0, 0.025, 0.38, steel); box(g, 0.065, 0.065, 0.2, 0, -0.005, 0.17, wood);
        box(g, 0.04, 0.2, 0.07, 0, -0.12, 0.03, steel).rotation.x = -0.45; box(g, 0.045, 0.1, 0.06, 0, -0.08, -0.2, wood); box(g, 0.05, 0.095, 0.3, 0, -0.03, -0.36, wood);
      }
      if (w.id === 'sniper') {
        box(g, 0.055, 0.075, 0.5, 0, 0.0, -0.02, wood); box(g, 0.026, 0.026, 0.72, 0, 0.025, 0.58, steel); box(g, 0.05, 0.1, 0.34, 0, -0.035, -0.42, wood);
        box(g, 0.045, 0.045, 0.34, 0, 0.1, 0.0, steel); box(g, 0.06, 0.06, 0.05, 0, 0.1, 0.17, steel); box(g, 0.02, 0.05, 0.02, 0, 0.065, -0.08, steel);
        box(g, 0.04, 0.09, 0.06, 0, -0.07, -0.22, wood);
      }
      return g;
    });
  }

  /** Animate Calvin: walking, crouching, jumping and whatever the hands are doing. */
  pose(dt) {
    const p = this.g.player, w = this.weapon;
    this.punchT = Math.max(0, this.punchT - dt); this.recoil = Math.max(0, this.recoil - dt * 7);
    const hold = !this.armed ? null : w.id === 'pistol' || w.id === 'revolver' ? 'pistol' : 'long';
    if (!p.inCar) {
      p.human.update(dt, {
        speed: p.speed * p.moveSign, crouch: p.crouch, air: p.y > 0.05, hold, aim: p.aiming, pitch: this.g.rig.pitch,
        punch: this.punchT > 0 ? 1 - this.punchT / 0.38 : 0, reload: this.reloadT > 0, recoil: this.recoil,
      });
    }
    p.mesh.visible = !p.inCar && !this.scopeFov;
    this.guns.forEach((m, i) => { m.visible = i === this.index; });
  }

  // ---------------------------------------------------------------- HUD
  buildHUD() {
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    const root = document.createElement('div');
    const R = 240; // radius of the wheel
    root.innerHTML = `
      <div id="hurt"></div>
      <div id="scope" class="hidden"><i></i><small>mouse wheel: zoom</small></div>
      <div id="crosshair" class="hidden"></div>
      <div id="wheel" class="hidden"><div class="ring">
        <div class="hub"><div class="hub-ic"></div><b></b><div class="hub-stats"></div><span>release TAB to equip</span></div>
        ${WEAPONS.map((w, i) => {
          const a = (i / WEAPONS.length) * Math.PI * 2, pips = w.clip ? Math.min(10, w.clip) : 0;
          return `<div class="slot" style="left:${Math.round(Math.sin(a) * R)}px;top:${Math.round(-Math.cos(a) * R)}px"><i class="num">${i + 1}</i>
            <div class="ic">${gunIcon(w.id)}</div><b>${w.name}</b><small></small>
            <div class="pips">${'<u></u>'.repeat(pips)}</div></div>`;
        }).join('')}
      </div></div>`;
    document.getElementById('hud').append(root);
    // the weapon panel goes into the column at the top right, under the stars
    const vitals = document.createElement('div'); vitals.id = 'vitals'; vitals.className = 'panel';
    vitals.innerHTML = `
      <div class="v-gun"><div class="v-ic"></div><div><div id="weapon-name"></div><div id="weapon-ammo"><b></b><span></span></div></div></div>
      <div class="v-mag"><span></span><em></em></div>
      <div class="v-bullets"></div>
      <div class="v-hp"><label>HEALTH</label><div class="hp"><span></span></div><b>100</b></div>
      <div class="v-slots">${WEAPONS.map((w, i) => `<div class="v-slot"><i>${i + 1}</i>${gunIcon(w.id, '', 'side')}</div>`).join('')}</div>`;
    document.getElementById('vitals-slot').replaceWith(vitals);
    const q = (s) => root.querySelector(s), v = (s) => vitals.querySelector(s);
    this.el = {
      hurt: q('#hurt'), scope: q('#scope'), cross: q('#crosshair'), wheel: q('#wheel'), hubName: q('.hub b'), hubIcon: q('.hub-ic'), hubStats: q('.hub-stats'),
      panel: vitals, icon: v('.v-ic'), name: v('#weapon-name'), ammo: v('#weapon-ammo'), clip: v('#weapon-ammo b'), spare: v('#weapon-ammo span'),
      mag: v('.v-mag'), magFill: v('.v-mag span'), magText: v('.v-mag em'), bullets: v('.v-bullets'), hp: v('.hp'), bar: v('.hp span'), hpNum: v('.v-hp b'),
    };
    this.vslots = [...vitals.querySelectorAll('.v-slot')];
    this.slots = [...root.querySelectorAll('.slot')];
    this.slots.forEach((s, i) => s.addEventListener('click', () => { this.hover = i; this.closeWheel(true); }));
    this.shownWeapon = -1;
  }

  drawHUD(dt) {
    const el = this.el, w = this.weapon, a = this.ammo[this.index], car = this.g.player.inCar;
    this.flash = Math.max(0, this.flash - dt * 2.5); this.hitT = Math.max(0, this.hitT - dt);
    el.hurt.style.opacity = Math.min(0.9, this.flash * 0.6 + (this.health < 30 ? 0.3 : 0));
    const hp = Math.round(this.health);
    el.bar.style.width = `${this.health}%`; el.hp.classList.toggle('low', this.health < 30);
    if (el.hpNum.textContent !== String(hp)) el.hpNum.textContent = hp;
    // the weapon: picture, name, rounds in the magazine / in the pocket, and the magazine bar (it fills up again while reloading)
    if (this.shownWeapon !== this.index) { this.shownWeapon = this.index; el.icon.innerHTML = gunIcon(w.id); el.name.textContent = w.name; }
    const reloading = this.reloadT > 0, empty = !!w.clip && a.clip === 0 && !reloading;
    el.clip.textContent = !w.clip ? '—' : String(a.clip); el.spare.textContent = w.clip ? `/ ${a.spare}` : 'MELEE';
    el.ammo.classList.toggle('low', !!w.clip && a.clip <= Math.max(1, Math.floor(w.clip * 0.25)));
    const fill = !w.clip ? 0 : reloading ? 1 - this.reloadT / (this.reloadLen || w.reload) : a.clip / w.clip;
    el.magFill.style.width = `${Math.round(fill * 100)}%`;
    el.mag.classList.toggle('reload', reloading); el.mag.classList.toggle('empty', empty);
    // a row of cartridges (one per round, up to 30; the bullet-belt HUD shows it, see hudstyle.js)
    const shown = w.clip ? Math.min(30, w.clip) : 0, lit = w.clip ? Math.ceil((fill * shown) - 1e-6) : 0;
    if (el.bullets.childElementCount !== shown) el.bullets.innerHTML = '<u></u>'.repeat(shown);
    if (this.litShown !== lit || this.litFor !== this.index) {
      this.litShown = lit; this.litFor = this.index;
      [...el.bullets.children].forEach((u, n) => u.classList.toggle('on', n < lit));
    }
    const text = reloading ? 'RELOADING' : empty ? (a.spare ? 'PRESS R' : 'NO AMMO') : '';
    if (el.magText.textContent !== text) el.magText.textContent = text;
    this.vslots.forEach((s, i) => {
      s.classList.toggle('on', i === this.index);
      s.classList.toggle('locked', !this.has(i));
      s.classList.toggle('nocar', this.has(i) && !this.usable(i));
    });
    el.scope.classList.toggle('hidden', !this.scopeFov);
    el.scope.classList.toggle('hit', this.hitT > 0);
    el.cross.classList.toggle('hidden', !this.armed || (!!car && !this.driveBy) || this.wheelOpen || !!this.scopeFov);
    el.cross.classList.toggle('hit', this.hitT > 0);
    el.cross.classList.toggle('head', this.hitT > 0 && this.headshot);
  }
}