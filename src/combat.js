// Weapons, the Tab weapon wheel, shooting (on foot and from cars), player health and the combat HUD.
import * as THREE from 'three';
import { raycast, circleContacts } from './world.js';
import { ElbowRoom } from './elbowroom.js';
import { ground } from './ground.js';
import { surface } from './fx.js';
import { FAILS } from './missions.js';
import { Officers } from './officers.js';
import { trace, apply, hurtPed, harmed, popTyre, leakTyre } from './ballistics.js';
import { CarBlows } from './carblows.js';
import { clamp, dist } from './util.js';
import { now } from './deaths.js';
import { gunIcon, statBars, GUN_CSS } from './gunicons.js';
import { WeaponRigs } from './weaponrig.js';
import { MOVES } from './melee.js';
import { Takedown } from './takedown.js';
import { clip } from './clips.js';
import { store } from './prefs.js';
import { Input, keyName } from './input.js';
import { Recoil, RECOIL_DEFAULTS } from './recoil.js';
import { Tracers, TRACER_DEFAULTS } from './tracers.js';

const DAMAGE = { easy: 0.6, normal: 1, hard: 1.4 }; // damage taken at each difficulty

const TOUCH = [];
const COMBO = ['jab', 'cross', 'hook', 'hook_r'], FINISH = ['overhand', 'uppercut', 'kick', 'roundhouse'], BLADE = ['slash', 'backslash', 'slash', 'chop'];

FAILS.killed = ['WASTED', 'They took you to the hospital.'];

// recoil: how the gun throws the aim (recoil.js: radians, rad/s, seconds) and `body`, how hard it jolts his arms and chest (0..1.2);
// tracer: how its rounds look in the air (tracers.js: speed m/s, width m, alpha ...); bloom: how much a long burst opens the spread (automatics).
// Each is filled in from its defaults below.
export const WEAPONS = [
  { id: 'fists', name: 'FISTS', damage: 35, rate: 0.45, range: 1.9 },
  { id: 'pistol', name: 'PISTOL', damage: 34, rate: 0.28, range: 80, clip: 12, spare: 108, spread: 0.01, reload: 1.1, tone: 1500,
    recoil: { up: 0.016, side: 0.0045, lean: 0.2, climb: 0.2, peak: 3, sustain: 0.9, max: 0.085, punch: 0.006, attack: 48, recover: 7.5, delay: 0.06, body: 0.7 },
    tracer: { speed: 360, width: 0.011, alpha: 0.5, wake: 0.07 } },
  { id: 'revolver', name: 'MAUSER C96', damage: 60, rate: 0.55, range: 90, clip: 10, spare: 50, spread: 0.007, reload: 2.3, tone: 1100,
    recoil: { up: 0.034, side: 0.008, lean: 0.35, max: 0.11, punch: 0.012, attack: 36, recover: 5.2, delay: 0.1, body: 1 },
    tracer: { speed: 420, width: 0.013, alpha: 0.6, wake: 0.08 } },
  { id: 'smg', name: 'TOMMY GUN', damage: 17, rate: 0.085, auto: true, range: 60, clip: 50, spare: 250, spread: 0.03, reload: 2.1, tone: 1800, bloom: 0.45, // (a heavy gun on a fast bolt: a slow climb that wanders)
    recoil: { up: 0.0068, side: 0.0042, lean: -0.1, climb: 0.65, peak: 6, sustain: 0.55, wander: 0.9, max: 0.095, punch: 0.0028, attack: 30, recover: 5.2, delay: 0.08, body: 0.4 },
    tracer: { speed: 285, width: 0.011, alpha: 0.45, wake: 0.06 } },
  { id: 'shotgun', name: 'REMINGTON 31', damage: 15, pellets: 8, rate: 0.85, range: 35, clip: 8, spare: 48, spread: 0.05, reload: 2.4, tone: 700,
    recoil: { up: 0.05, side: 0.012, lean: 0.3, max: 0.13, punch: 0.018, attack: 30, recover: 4.4, delay: 0.14, body: 1.2 },
    tracer: { speed: 400, width: 0.007, alpha: 0.3, wake: 0, streak: 0.008 } },
  { id: 'rifle', name: 'AK-47', damage: 30, rate: 0.11, auto: true, range: 130, clip: 30, spare: 180, spread: 0.013, reload: 1.9, tone: 1300, bloom: 0.6, // (it climbs, and pulls to the right)
    recoil: { up: 0.0105, side: 0.0055, lean: 0.45, climb: 0.5, peak: 5, sustain: 0.6, wander: 0.8, max: 0.12, punch: 0.0038, attack: 34, recover: 4.8, delay: 0.09, body: 0.5 },
    tracer: { speed: 715, width: 0.014, alpha: 0.62, wake: 0.09, warm: 0.6 } },
  { id: 'sniper', name: 'KAR98K', damage: 120, rate: 1.1, range: 320, clip: 5, spare: 35, spread: 0.06, reload: 2.6, tone: 800,
    recoil: { up: 0.042, side: 0.009, lean: 0.2, max: 0.1, punch: 0.012, attack: 26, recover: 3.4, delay: 0.18, body: 1 },
    tracer: { speed: 850, width: 0.016, alpha: 0.75, wake: 0.14, wakeLife: 0.32 } },
  { id: 'machete', name: 'MACHETE', damage: 55, rate: 0.5, range: 2.4 }, // (last, so that on the wheel it lies next to the fists; key 1 changes between the two)
];
for (const w of WEAPONS) if (w.clip) { w.recoil = { ...RECOIL_DEFAULTS, body: 0.7, ...w.recoil }; w.tracer = { ...TRACER_DEFAULTS, ...w.tracer }; w.bloom ??= 0; }
/** How other people's rounds look (officers.js, response.js). */
export const TRACERS = {
  pistol: { ...TRACER_DEFAULTS, speed: 380, width: 0.011, alpha: 0.45, wake: 0.06 },
  rifle: { ...TRACER_DEFAULTS, speed: 715, width: 0.014, alpha: 0.55, wake: 0.08, warm: 0.6 },
  shell: { ...TRACER_DEFAULTS, speed: 900, width: 0.06, alpha: 0.85, streak: 0.01, wake: 0.16, wakeLife: 0.5, warm: 0.8 },
};
const BODY_W = 24; // how fast the recoil in his arms and chest rises and dies (rad/s: a critically damped spring, it peaks about 1/BODY_W s after the round)
const MACHETE = WEAPONS.length - 1;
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
#vitals .v-slots { display: grid; grid-template-columns: repeat(${WEAPONS.length}, 1fr); gap: 3px; }
#vitals .v-slot { position: relative; height: 25px; padding: 4px 2px 1px; border: 1px solid rgba(239,227,198,.3); color: rgba(239,227,198,.85); --gun-dark: #1c1a16; }
#vitals .v-slot i { position: absolute; left: 2px; top: 0; font: 700 8px/9px var(--display); font-style: normal; color: var(--gold); }
#vitals .v-slot.on { background: var(--red); border-color: var(--cream); color: #fff; --gun-dark: #7a0c1e; }
#vitals .v-slot.on i { color: var(--cream); }
#vitals .v-slot.locked { opacity: .28; }
#vitals .v-slot.nocar { opacity: .5; }
#crosshair { --open: 1; position: absolute; left: 50%; top: 50%; width: calc(22px * var(--open)); height: calc(22px * var(--open)); margin: calc(-11px * var(--open)) 0 0 calc(-11px * var(--open)); border-radius: 50%;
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
    this.g = g; this.camera = camera; this.wheelOpen = false;
    this.aimKick = new Recoil(); this.trails = new Tracers(g.scene); this.shots = []; this.bloomK = 1; // (the view's recoil, the bullet trails, this frame's rounds, the crosshair's size)
    this.officers = new Officers(g, this); this.takedown = new Takedown(this);   // (the silent kill: takedown.js)
    this.initArms();
    this.buildHUD(); this.buildArms(); this.listen();
    this.reset();
  }

  get weapons() { return WEAPONS; }
  weaponIndex(id) { return WEAPONS.findIndex((w) => w.id === id); }
  get weapon() { return WEAPONS[this.index]; }
  /** A gun in his hands (not his fists, not the machete). */
  get armed() { return !!this.weapon.clip; }
  get blade() { return this.index === MACHETE; }
  get lookScale() { return this.wheelOpen ? 0 : this.scopeFov ? this.scopeFov / 70 : this.zoom ? 0.6 : 1; }
  /** Fists and the machete are his; every gun has to be bought at the gun shop. */
  has(i) { return !WEAPONS[i].clip || this.owned.has(WEAPONS[i].id); }
  /** Can the weapon be used where the player is? */
  usable(i = this.index) { return this.has(i) && (!this.g.player.inCar || CAR_GUNS.has(WEAPONS[i].id)); }

  /** What the player owns, from the saved game. A new player has fists and a pistol. */
  initArms() {
    const saved = this.g.save.guns || { pistol: [12, 24] };
    this.owned = new Set(Object.keys(saved));
    this.ammo = WEAPONS.map((w) => { const s = saved[w.id]; return s ? { clip: s[0], spare: s[1] } : { clip: w.clip || 0, spare: 0 }; });
  }
  /** Every gun, each with a full magazine and `spare` rounds besides (the God Mode cheat, cheats.js). */
  giveAll(spare = 999) {
    for (const [i, w] of WEAPONS.entries()) { if (!w.clip) continue; this.owned.add(w.id); this.ammo[i] = { clip: w.clip || 0, spare }; }
    this.saveArms();
  }
  give(i) { const w = WEAPONS[i]; this.owned.add(w.id); this.ammo[i] = { clip: w.clip || 0, spare: Math.round((w.clip || 0) * 2) }; }
  saveArms() {
    const out = {};
    for (const [i, w] of WEAPONS.entries()) if (i && this.owned.has(w.id)) out[w.id] = [this.ammo[i].clip, this.ammo[i].spare];
    this.g.save.guns = out; this.g.writeSave?.();
  }

  reset() {
    this.takedown.stop(true);
    this.health = 100; this.hurtT = 99; this.flash = 0; this.hitT = 0; this.headshot = false; this.lastHit = null;
    this.melee = { id: null, t: 0, hitDone: false, combo: 0, queue: false, idle: 9, from: null, mix: 1, target: null, fightT: 0, block: false }; // the move that is going (see melee.js)
    this.react = null; this.burst = 0; this.burstT = 99; // a whole-body clip he is in (a dodge, a blow taken, a knockdown: see react()), and the damage of the last moment
    if (this.g?.screenfx) this.g.screenfx.splats.length = 0;
    this.recoil = 0; this.recoilV = 0; this.aimKick.reset(); this.trails.clear(); this.shots.length = 0;
    this.index = 0; this.cooldown = 0; this.reloadT = 0; this.aimT = 0; this.shotT = 99;
    this.zoom = false; this.driveBy = false; this.scopeFov = 0; this.scopeStep = 0;
    this.closeWheel(false);
    this.rigs?.clear();
    this.officers.clear();
    const p = this.g.player; p.aiming = false; p.crouching = false; p.y = 0; p.vy = 0; p.air = false; if (p.traverse) p.traverse.on = null; p.guard = false; p.busy = false;
  }

  // ---------------------------------------------------------------- input
  listen() {
    addEventListener('mousemove', (e) => {
      if (this.wheelOpen && !document.pointerLockElement) this.point(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2);
    });
    addEventListener('wheel', (e) => {
      if (this.g.state !== 'play' || !e.deltaY) return;
      if (this.scopeFov) { const at = this.scopeStep; this.scopeStep = clamp(at - Math.sign(e.deltaY), 0, SCOPE.length - 1); if (this.scopeStep !== at) this.g.sound.weapons?.scope(); return; }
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
    if (this.takedown.input(dt, I)) return 1;                               // (his hands are full)
    let opened = false;
    if (!this.wheelOpen && I.hit('wheel')) { this.openWheel(); opened = true; if (store.get('wheelMode') === 'toggle') this.sticky = true; } // (toggle: it stays open until picked)
    if (this.wheelOpen) {
      this.openT += dt;
      const m = I.mouse();
      if ((document.pointerLockElement || Input.padActive) && (m.x || m.y)) this.point(this.px + m.x, this.py + m.y);
      if (this.sticky && !opened && (I.hit('wheel') || I.pressed('Mouse0') || I.hit(car ? 'vehFire' : 'fire') || I.pressed('Pad0'))) this.closeWheel(true);
      else if (!this.sticky && !I.raw('wheel')) {
        if (this.openT < 0.25 && !this.moved) this.sticky = true; // a quick tap leaves the wheel open
        else this.closeWheel(true);
      }
    }
    for (let i = 0; i < WEAPONS.length; i++) {
      if (I.pressed(`Digit${i + 1}`)) { const n = i === 0 && this.index === 0 ? MACHETE : i; this.select(n); if (this.wheelOpen) this.hover = n; this.drawWheel(); } // (1 again: the machete)
    }
    if (I.hit('reload')) this.reload();   // (on foot and at the wheel)
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const a = this.ammo[this.index], n = Math.min(this.weapon.clip - a.clip, a.spare);
        a.clip += n; a.spare -= n;
      }
    }
    const aim = I.held(car ? 'vehAim' : 'aim'), fire = I.raw(car ? 'vehFire' : 'fire') || I.hit(car ? 'vehFire' : 'fire');
    if (car && !car.spec.tracked && !this.wheelOpen && (aim || fire) && !CAR_GUNS.has(this.weapon.id)) this.drawCarGun();   // (a tank has its own gun: tankfire.js)
    if (this.blade && !car) I.unlatch('aim');   // (there is nothing to aim with a machete, the button is its strong cut: with aiming set to toggle, the next gun must not come up aimed)
    const ready = this.armed && !this.wheelOpen && this.usable();
    this.zoom = ready && aim;
    this.aimT -= dt;
    if (ready && (aim || fire)) this.aimT = 1.2;
    p.aiming = !car && this.armed && this.aimT > 0;
    this.fistControls(I, p, car);
    this.driveBy = !!car && !car.spec.tracked && ready && aim; // out of a car or off a bike you can only shoot aiming down the sights (driveby.js shows him leaning out)
    this.scopeFov = !car && this.zoom && this.weapon.id === 'sniper' && this.reloadT <= 0 ? SCOPE[this.scopeStep] : 0;
    return this.wheelOpen && store.get('wheelSlow') ? 0.2 : 1;
  }

  /** Shooting from a car with the wrong thing in hand: pull out a gun that works there. */
  drawCarGun() {
    const i = ['smg', 'pistol', 'revolver'].map((id) => WEAPONS.findIndex((w) => w.id === id)).find((n) => this.has(n) && this.ammo[n].clip + this.ammo[n].spare > 0);
    if (i !== undefined) this.select(i);
  }

  select(i, own = false) {
    if (i === this.index || !this.has(i) || (this.takedown.on && !own)) return;
    const was = this.index ? this.weapon.id : null; this.index = i; this.reloadT = 0; this.aimT = 0; this.cooldown = 0.2;
    if (this.melee.id) { this.melee.id = null; this.melee.from = null; this.melee.mix = 1; this.g.player.faceLock = 0; } // (a blow that is going stops)
    this.melee.combo = 0; this.melee.queue = false;
    this.g.sound.swap(was, i ? WEAPONS[i].id : null); if (i) this.rigs.draw(WEAPONS[i].id);
    if (this.ammo[i].clip === 0) this.reload();
  }

  reload() {
    const w = this.weapon, a = this.ammo[this.index];
    if (!w.clip || this.reloadT > 0 || a.clip >= w.clip || a.spare <= 0) return;
    this.reloadT = w.reload; this.reloadLen = w.reload; this.reloadEmpty = a.clip === 0;
    this.g.sound.reload(w.id, w.reload, a.clip === 0, Math.min(w.clip - a.clip, a.spare));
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
    this.cooldown -= dt; this.frameDt = dt;
    if (this.g.dying) { if (this.g.player.inCar && this.g.driveby.sitter.dead) { this.g.player.mesh.visible = !this.g.player.inCar.fpv; this.g.driveby.update(dt, false, {}); this.rigs.update(dt, { show: false, id: this.weapon.id, index: this.index, clip: 0, reloadU: -1 }); } else if (this.g.dying.board) this.rigs.update(dt, { show: false, id: this.weapon.id, index: this.index, clip: 0, reloadU: -1 }); this.trailShots(dt); this.drawHUD(dt); return; } // he is dying: deaths.js poses him
    const w = this.weapon, car = this.g.player.inCar, db = this.g.driveby;
    // from a vehicle he fires only once he has turned and leaned out aiming down the sights (driveby.js)
    if (!this.wheelOpen && !this.takedown.on && !this.takedown.eat && this.reloadT <= 0 && this.cooldown <= 0 && (!car || (this.armed && this.usable() && this.driveBy && db.ready))) {
      const f = car ? 'vehFire' : 'fire';
      if (w.auto ? I.raw(f) : I.hit(f)) { if (w.clip) this.fire(I.hit(f)); else this.swing(); }
      if (this.blade && !car && I.hit('aim')) this.swing('heavy');   // (the aim button: the machete's strong cut)
    }
    this.hintT = Math.max(0, (this.hintT || 0) - dt);
    if (car && !car.spec.tracked && !this.driveBy && !this.wheelOpen && I.hit('vehFire') && this.hintT <= 0) { // (a click without aiming does nothing: say why, now and then)
      const b = Input.binding('vehAim'), key = keyName(Input.padActive && b?.pad ? b.pad : b?.keys[0]);
      this.hintT = 8; this.g.hud.toast('AIM TO SHOOT', `Hold ${key} to lean out and aim`, true);
    }
    this.pose(dt);
    this.trailShots(dt);
    this.drawHUD(dt);
  }

  fire(pulled = true) {
    const w = this.weapon, a = this.ammo[this.index], g = this.g, p = g.player, car = p.inCar;
    if (a.clip <= 0) { if (pulled) this.g.sound.click(w.id); return this.reload(); }   // (one click for each pull of the trigger, however long it is held)
    const late = Math.min(this.frameDt || 0, Math.max(0, -this.cooldown)); let met = null;   // (how long ago in this frame the round was due; where it, or the first of the pellets that did, met something that is no car and nobody)
    // the jolt in his arms (a blow to a spring: it rises over a few hundredths of a second, then dies away)
    this.recoilV += w.recoil.body * BODY_W * Math.E * (car ? 0.6 : 1);
    a.clip--; this.cooldown = w.rate + Math.max(this.cooldown, -(this.frameDt || 0)); // (what the last frame overran is carried over, so an automatic fires at its own rate at any frame rate)
    this.aimT = 1.2; this.shotT = 0;
    if (!car || g.driveby.on) this.rigs.fired(w.id, { clip: a.clip });
    if (!car) { p.aiming = true; p.heading = g.rig.yaw; p.sync(); }
    const from = car || p;
    const origin = this.camera.position, aim = this.camera.getWorldDirection(new THREE.Vector3());
    // Start the ray level with the player so nothing behind them can be hit.
    const skip = Math.max(0, (from.x - origin.x) * aim.x + (ground.y(from.x, from.z) + 1.4 - origin.y) * aim.y + (from.z - origin.z) * aim.z);
    const muzzle = this.muzzle(aim), chestY = muzzle.y;
    let spread = w.spread * (this.zoom ? 0.55 : 1) * (car ? (car.speed > 3 ? 1.7 : 1.15) : (p.crouching ? 0.7 : 1) * (p.speed ? 1.4 : 1)) * this.bloomOf(w);
    if (this.scopeFov) spread = 0; // a scoped rifle goes exactly where the cross is
    for (let n = 0; n < (w.pellets || 1); n++) {
      const d = aim.clone();
      d.x += (Math.random() - 0.5) * 2 * spread; d.y += (Math.random() - 0.5) * 2 * spread; d.z += (Math.random() - 0.5) * 2 * spread;
      d.normalize();
      const start = origin.clone().addScaledVector(d, skip);
      const hit = trace(g, this.officers, start, d, w.range);
      const end = start.clone().addScaledVector(d, hit.t);
      const open = raycast(g.grid, from.x, chestY, from.z, end.x, end.y, end.z);
      if (open < 0.97 || (!hit.kind && !hit.on && hit.t < w.range * 0.999)) met ??= end;
      if (open < 0.97) { end.set(from.x + (end.x - from.x) * open, chestY + (end.y - chestY) * open, from.z + (end.z - from.z) * open); hit.kind = null; }
      this.shots.push({ end, est: muzzle, dir: d }); // (its trail is drawn once the gun has been posed for this frame: see trailShots)
      apply(g, this, hit, w.damage, w.id);
    }
    // the gun throws the aim (recoil.js; the camera takes it from the next frame on: this round went where the crosshair was)
    const steady = car ? 0.55 : (p.crouching ? 0.78 : 1) * (this.zoom ? 0.9 : 1) * (p.speed ? 1.12 : 1);
    this.aimKick.fire(w.recoil, w.rate, !!w.auto, steady);
    this.g.sound.gunshot(w.id, 1, { own: { w, left: a.clip, reloads: a.clip === 0 && a.spare > 0, late, car: !!car } }); if (met) this.g.sound.weapons?.struck(w.id, met, muzzle); Input.rumble(0.15 + w.recoil.up * 2, 0.35, 70);
    this.alarm();
    if (a.clip === 0) this.reload();
  }

  // ---------------------------------------------------------------- fists and feet
  /** The nearest man within `reach` in front of the player: standing (a blow) or lying (a stomp), but none of `skip`. { q, kind: 'cop' | 'ped', lying, x, z, d } or null. */
  meleeTarget(reach = 1.9, lying = false, skip = null) {
    const g = this.g, p = g.player, fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    let best = null;
    const test = (q, kind, x, z, isLying) => {
      if (skip?.has(q)) return;
      const d = dist(p.x, p.z, x, z); if (d > reach) return;
      const dot = ((x - p.x) * fx + (z - p.z) * fz) / (d || 1);
      if (dot < (isLying ? -0.1 : 0.4)) return;
      if (!best || d < best.d) best = { q, kind, lying: isLying, x, z, d };
    };
    if (!lying) {
      for (const c of this.officers.list) if (c.mode !== 'down') test(c, 'cop', c.x, c.z, false);
      for (const q of g.peds.list) if (q.b && !q.down) test(q, 'ped', q.x, q.z, false);
      if (best) return best;
    }
    // nobody on his feet: somebody on the ground (a corpse too)
    for (const c of this.officers.list) if (c.mode === 'down' && c.death && !c.death.gone) test(c, 'cop', c.death.bx, c.death.bz, true);
    for (const q of g.peds.list) if (q.b && q.down && q.death && !q.death.gone) test(q, 'ped', q.death.bx, q.death.bz, true);
    return best;
  }
  /** Mouse 0 with the fists or the machete (or 'heavy', mouse 2 with the machete: the strong cut): start the next move of the combo, or ask for it as soon as the one that is going lets it. */
  swing(kind = 'light') {
    const m = this.melee;
    this.cooldown = 0.03;
    if (this.react?.lock) return;                                           // (staggering, on the ground, in a dodge: no blows)
    if (m.id) { m.queue = kind; return; }
    this.startMove(kind === 'heavy' ? kind : this.nextMove(this.meleeTarget(2.4)));
  }
  /** Jab, cross, hook, then a finisher; with the machete across, back, across and a chop; a man on the ground gets stamped on. */
  nextMove(target) {
    const m = this.melee;
    if (target?.lying) return 'stomp';
    const n = m.combo, last = this.blade ? BLADE.length - 1 : COMBO.length; m.combo = n >= last ? 0 : n + 1;
    if (this.blade) return BLADE[Math.min(n, last)];
    return n >= COMBO.length ? FINISH[(Math.random() * FINISH.length) | 0] : COMBO[n];
  }
  startMove(id) {
    { const T = this.meleeTarget(2.6, id === 'stomp'), C = T || id === 'stomp' || !this.cars ? null : this.cars.find(); if (this.cars) { if (C && id !== 'heavy') id = this.cars.move(C); this.cars.start(id, C); } }   // (nobody there, but a car: carblows.js)
    const m = this.melee, p = this.g.player, prev = m.id && MOVES[m.id];
    m.from = prev ? { id: m.id, u: Math.min(1, m.t / prev.len) } : null; m.mix = prev ? 0 : 1;
    m.id = id; m.t = (prev?.blade && MOVES[id].chain) || 0; m.stall = 0; m.hitDone = false;
    m.queue = false; m.fightT = 1.8; m.idle = 0;
    if (id === 'heavy') m.combo = 1;                       // (it ends low on his left: the next click cuts back from there)
    if (this.react && !this.react.lock) this.react = null;                  // (a blow cuts a flinch short)
    this.shotT = 0;
    const t = this.meleeTarget(2.6, id === 'stomp');
    m.target = t;
    if (t) p.heading = Math.atan2(t.x - p.x, t.z - p.z);   // he squares up to the man he is hitting
    else if (this.cars?.at) p.heading = this.cars.at.yaw;
    p.faceLock = (MOVES[id].len - m.t) * 0.85; p.sync();
    if (MOVES[id].blade) this.g.sound.swish(MOVES[id].hit * MOVES[id].len - m.t, id === 'heavy', id, !!prev?.blade);
  }
  /** Advance the move that is going: the lunge, the moment the blow lands, the next move in the combo. */
  stepMelee(dt) {
    const m = this.melee, p = this.g.player;
    m.fightT = Math.max(0, m.fightT - dt);
    if (m.mix < 1) m.mix = Math.min(1, m.mix + dt / 0.13);
    if (!m.id) { m.idle += dt; if (m.idle > 0.9) m.combo = 0; return; }
    const mv = MOVES[m.id];
    if (m.stall > 0) { m.stall -= dt; m.t += dt * 0.12; } else m.t += dt;       // (the blade bites: for a moment it hardly moves)
    const u = m.t / mv.len, [s0, s1] = mv.step || [0, mv.hit];
    if (mv.lunge && m.target && u >= s0 && u < s1) {         // a step in to the man
      const t = m.target, d = dist(p.x, p.z, t.x, t.z);
      const near = Math.max(mv.near || 0, 1.05);
      if (d > near) { const s = Math.min((mv.lunge / ((s1 - s0) * mv.len)) * dt, d - near), fx = Math.sin(p.heading), fz = Math.cos(p.heading); p.x += fx * s; p.z += fz * s; }
    }
    if (mv.near && m.target && !m.target.lying && u < mv.hit) {   // too close for this blow: half a step back while he winds up
      const t = m.target, q = t.q || t, d = dist(p.x, p.z, q.x, q.z); if (d < mv.near && d > 0.01) { const s = Math.min(mv.near - d, 3.4 * dt); p.x += ((p.x - q.x) / d) * s; p.z += ((p.z - q.z) / d) * s; }
    }
    if (!m.target) this.cars?.step(dt, m.id, u);
    if (!m.hitDone && u >= mv.hit) { m.hitDone = true; this.landBlow(m.id); }
    if (m.queue && u >= mv.cancel) this.startMove(m.queue === 'heavy' ? 'heavy' : this.nextMove(this.meleeTarget(2.4)));
    else if (u >= 1) { m.id = null; m.from = null; m.mix = 1; m.idle = 0; p.faceLock = 0; }
  }
  /** The room in front of him the blow that is going needs until it has landed, and is pulled back: { reach, y, fan } (elbowroom.js), or null. */
  blowRoom() {
    const m = this.melee, mv = m.id && MOVES[m.id]; if (!mv?.room || this.armed) return null;
    return m.t / mv.len < mv.hit + 0.18 ? (!m.target && this.cars?.room(m.id)) || mv.room : null;
  }
  /**
   * With the fists (or the machete) and on his feet: with bare fists the aim button holds the guard up as a cover (COMBAT_Block_Hold); the guard is up for a while after every
   * blow, and then he squares up to where the camera looks and moves with the boxer's step-and-drag (calvinmove.js); jump with a sideways push slips aside
   * instead (COMBAT_Dodge_Left / Right); and running drops the guard.
   */
  fistControls(I, p, car) {
    const m = this.melee, fists = !car && !this.armed && !this.wheelOpen && !this.g.dying;
    const side = I.axis('right', 'left'), fwd = I.axis('back', 'forward'), moving = Math.hypot(side, fwd) > 0.12;
    m.block = fists && !this.blade && I.held('aim') && !this.react?.lock;   // (with the machete the button is its strong cut)
    if (m.block) m.fightT = Math.max(m.fightT, 0.6);
    if (fists && moving && I.held('sprint') && !m.block) m.fightT = 0;                        // (he puts the guard down to run)
    const guard = fists && (m.block || m.fightT > 0 || !!m.id) && !p.crouching;
    p.guard = guard && !this.react;
    if (guard && !this.react && !m.id && p.y === 0 && Math.abs(side) > 0.3 && I.hit('jump')) this.startReact(side > 0 ? 'COMBAT_Dodge_Left' : 'COMBAT_Dodge_Right', { lock: true }); // (side: + is left)
    p.busy = !!this.react?.lock || this.takedown.on || !!p.traverse?.on;
  }
  /** Begin whole-body clip `id` (clips.js): o.t where in it to start, o.lock whether he is out of the player's hands while it plays. */
  startReact(id, o = {}) {
    const c = clip(id); if (!c) return false;
    const m = this.melee, p = this.g.player;
    if (o.lock) { m.id = null; m.from = null; m.mix = 1; m.queue = false; p.faceLock = 0; }
    const t = o.t || 0;
    if (id === 'COMBAT_Stagger') this.g.sound.impacts?.stagger(p.x, ground.y(p.x, p.z) + 0.2, p.z);
    this.react = { id, t, dur: c.dur, lock: !!o.lock, rx: c.curve('rootx', t), rz: c.curve('rootz', t) };
    p.busy = this.react.lock;
    return true;
  }
  /**
   * The clip he is in goes on: its root motion (curves rootx, rootz: metres, his left and forward) moves him over the ground, the knockdown runs on into the
   * getting up, and at the end he is back in the guard where the clip left him.
   */
  stepReact(dt) {
    const r = this.react; if (!r || r.held) return;                          // (held: it runs on takedown.js's clock)
    const p = this.g.player, c = clip(r.id);
    if (!c || p.inCar || this.g.dying) { this.react = null; p.busy = false; return; }
    const t0 = r.t; r.t = Math.min(r.dur, r.t + dt);
    if (r.id === 'COMBAT_Knockdown') for (const e of c.events) if (e.e === 'land' && e.t > t0 && e.t <= r.t) this.g.sound.impacts?.land(r, { x: p.x, y: ground.y(p.x, p.z), z: p.z, v: 3.5 * (e.s ?? 1), back: true, last: !c.events.some((q) => q.e === 'land' && q.t > e.t) });   // he hits the ground
    const rx = c.curve('rootx', r.t), rz = c.curve('rootz', r.t), dx = rx - r.rx, dz = rz - r.rz; r.rx = rx; r.rz = rz;
    if (dx || dz) {
      const s = Math.sin(p.heading), co = Math.cos(p.heading), nx = p.x + dx * co + dz * s, nz = p.z - dx * s + dz * co;
      if (!ground.blocked(nx, nz)) {                                                         // (walls push him back out: player.js)
        const vx = (nx - p.x) / Math.max(dt, 1e-3), vz = (nz - p.z) / Math.max(dt, 1e-3); p.x = nx; p.z = nz; p.sync();
        for (const q of circleContacts(this.g.grid, nx, nz, 0.35, TOUCH)) if (q.box.sign === undefined) this.g.sound.impacts?.wall(r, nx, ground.y(nx, nz), nz, -(vx * q.nx + vz * q.nz));   // (staggered into one: it is heard)
      }
    }
    if (r.t < r.dur) return;
    this.react = null; p.busy = false;
    if (r.id === 'COMBAT_Knockdown') { this.startReact('COMBAT_Recovery', { lock: true }); return; }
    if (r.id !== 'COMBAT_Stance_Exit') this.melee.fightT = Math.max(this.melee.fightT, 1.2);   // he comes out of it with his guard up
  }
  /**
   * He is hurt on his feet, with nothing in his hands but his fists or the machete: behind his guard he flinches inside the cover; otherwise a blow jolts
   * his head and shoulders, the hits of one moment (0.8 s) that add up to a hard one stagger him back three steps, and a very hard one knocks him down
   * (he gets up again, COMBAT_Recovery). Staggered or knocked down he goes away from where it came from.
   */
  flinch(amount, from) {
    const p = this.g.player;
    if (this.takedown.on) return this.takedown.hurt();
    if (this.g.dying || p.inCar || this.health <= 0 || this.armed || p.walk) return;
    this.burst = (this.burstT < 0.8 ? this.burst : 0) + amount; this.burstT = 0;
    const r = this.react, id = r?.id;
    if (id === 'COMBAT_Knockdown' || id === 'COMBAT_Recovery' || (id === 'COMBAT_Stagger' && r.t < 1)) return;   // (already going)
    if (this.melee.block && !r?.lock) { this.startReact('COMBAT_Block', { t: 0.3 }); return; }
    if (p.y > 0.05) return;
    const face = () => { if (from) { p.heading = Math.atan2(from.x - p.x, from.z - p.z); p.sync(); } };
    if (this.burst >= 30) { face(); this.startReact('COMBAT_Knockdown', { lock: true }); this.burst = 0; }
    else if (this.burst >= 14 && p.speed < 4) { face(); this.startReact('COMBAT_Stagger', { lock: true }); }
    else if (!r || (id === 'COMBAT_Hit_Reaction' && r.t > 0.25)) this.startReact('COMBAT_Hit_Reaction');
  }

  /** The blow arrives: whoever is there takes it (the strong cut goes through several, if they stand together). */
  landBlow(id) {
    const g = this.g, mv = MOVES[id], hit = new Set(); let t = this.meleeTarget(mv.reach, id === 'stomp');
    if (!t) { if (!this.cars?.land(id) && !mv.blade) g.sound.punch(false); return; }
    if (mv.blade) { g.sound.slash(id === 'heavy'); this.melee.stall = id === 'heavy' ? 0.075 : 0.035; }   // (a fist or a foot is heard in strike: how it sounds depends on what it does to him)
    g.rig.shake = Math.max(g.rig.shake, 0.08 + mv.power * 0.1); if (id === 'heavy') { g.rig.shake = Math.max(g.rig.shake, 0.3); Input.rumble(0.7, 0.4, 140); }
    for (let n = mv.sweep || 1; t && n > 0; n--) { this.strike(id, t); hit.add(t.q); t = n > 1 ? this.meleeTarget(mv.reach, false, hit) : null; if (t?.lying) t = null; }
  }
  /** The machete has been in tyre `i` of a car (`did`: carhits.js cutTyre). */
  tyreHurt(car, i, at, d, did) { if (did === 'burst') popTyre(this.g, car, i, d); else if (did) leakTyre(this.g, car, i, { x: at.x, y: at.y, z: at.z, d }, did); }
  /** One man (`t`, from meleeTarget) takes the blow `id`. */
  strike(id, t) {
    const g = this.g, p = g.player, mv = MOVES[id], fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const info = { kind: 'melee', power: mv.power, dx: fx, dz: fz, time: now.t, head: id === 'uppercut' || id === 'chop' };
    const y = id === 'stomp' || t.lying ? 0.25 : id === 'kick' ? 1.15 : 1.45;
    g.fx?.hit(t.x - fx * 0.2, y, t.z - fz * 0.2, { x: fx, y: 0.1, z: fz }, mv.blade ? 0.8 + mv.power * 0.4 : 0.3 + mv.power * 0.25, false);   // a split lip, or a cut
    const heard = (ko, up) => { if (!mv.blade && !g.sound.impacts?.blow({ x: t.x, y: ground.y(t.x, t.z) + y, z: t.z, id, power: mv.power, ko, up, info })) g.sound.punch(true); };
    info.heard = !mv.blade && !!g.sound.impacts;
    if (t.kind === 'cop') {
      const cop = t.q, ko = cop.mode !== 'down' && cop.hp <= mv.dmg; heard(ko, !ko && cop.mode !== 'down');
      if (cop.mode === 'down') { cop.death?.struck(info, true, mv.power); return; }                        // a body on the ground is only stamped on
      this.officers.damage(cop, mv.dmg, info);
      harmed(g, cop, cop.soldier ? 'army' : 'police', cop.mode === 'down', cop.x, cop.z);
      return;
    }
    const ped = t.q, was = ped.dead; heard(!was && !ped.down && (ped.hp ?? 100) <= mv.dmg, false);
    const dead = hurtPed(g, ped, mv.dmg, info);
    if (!was) harmed(g, ped, null, dead, ped.x, ped.z);
  }

  /** A gunshot: police who hear it know at once (wanted.js), bystanders and drivers take fright (ai/world.js). */
  alarm() {
    const g = this.g, p = g.player.inCar || g.player;
    g.wanted.crime('shots', { x: p.x, z: p.z }); g.aiw.emit('gunfire', p.x, p.z, p);
    this.officers.ai.shot(p.x, p.z);
    g.bank?.shot();
  }

  /** The player takes damage. `from` ({ x, z }, optional) is where it came from, so he falls the right way if it kills him. */
  hurt(amount, from = null) {
    amount *= DAMAGE[store.get('difficulty')] ?? 1; // the difficulty setting
    Input.rumble(Math.min(1, 0.35 + amount / 30), 0.6, 180);
    this.health = Math.max(0, this.health - amount); this.hurtT = 0; this.flash = 1;
    this.g.rig.shake = Math.max(this.g.rig.shake, 0.25);
    this.g.screenfx?.hit(amount, from); // (from: the blood is on the side the shot came from)
    if (from) { const P = this.g.playerPos(), d = Math.hypot(P.x - from.x, P.z - from.z) || 1; this.lastHit = { dx: (P.x - from.x) / d, dz: (P.z - from.z) / d, power: clamp(amount / 40, 0.4, 1.5) }; }
    this.flinch(amount, from);
  }

  /** Per-frame: officers and health recovery. */
  update(dt, P) {
    this.takedown.update(dt);
    this.officers.update(dt, P);
    this.hurtT += dt; this.shotT += dt; this.burstT += dt;
    if ((this.saveT = (this.saveT || 0) + dt) > 20) { this.saveT = 0; this.saveArms(); }
    if (this.g.hidden && this.health > 0) this.health = Math.min(100, this.health + 8 * dt); // rest in a hideout
    if (this.hurtT > 7 && this.health > 0 && this.health < 50) this.health = Math.min(50, this.health + 4 * dt);
  }

  /** Between the mouse and the camera (main.js): the view takes the recoil of the rounds fired so far (recoil.js). */
  recoilView(dt) { this.aimKick.step(dt, this.g.rig); }
  /** How much a burst has opened the spread (automatics): 1 for the first rounds, up to 1 + w.bloom deep into a long one. */
  bloomOf(w) { const h = this.aimKick.p === w.recoil ? this.aimKick.heat : 0, t = clamp((h - 2) / 10, 0, 1); return 1 + w.bloom * t * t * (3 - 2 * t); }

  // ---------------------------------------------------------------- effects
  muzzle(aim) {
    const p = this.g.player, car = p.inCar;
    if (car) { // out of the vehicle: from the gun in his hand (driveby.js), else from the roof line
      const db = this.g.driveby;
      return db.on && db.k > 0.5 ? db.muzzle(aim) : new THREE.Vector3(car.x + aim.x * 1.3, (car.group?.position.y || 0) + 1.35, car.z + aim.z * 1.3);
    }
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    return new THREE.Vector3(p.x + fx * 0.95 - fz * 0.12, surface.y(p.x, p.z) + 1.42 + p.y - p.crouch * 0.38, p.z + fz * 0.95 + fx * 0.12); // (p.y is his height above the terrain)
  }

  /** A round in the air from `from` to `to` (somebody else's shot; `look`: the name of one of TRACERS, or a tracer look). */
  tracer(from, to, look = 'pistol') { this.trails.add(from, to, typeof look === 'string' ? TRACERS[look] || TRACERS.pistol : look); }

  /**
   * The trails of the rounds the player fired this frame, from the muzzle of the gun in his hand as it is posed now (the anchor the flash
   * sits on, so the streak leaves the flash), then every trail is aged and built for this frame's camera. Without a gun in view (it is not
   * drawn), from the estimate fire() used.
   */
  trailShots(dt) {
    if (this.shots.length) {
      const w = this.weapon, r = this.rigs.rigs[w.id], m = r?.palm.visible && r.anchors.muzzle ? r.anchors.muzzle.getWorldPosition(this.muzzleW ??= new THREE.Vector3()) : null;
      for (const s of this.shots) {
        const from = m || s.est;
        // (a round that stops before it is clear of the gun, against a wall it is pressed to, leaves no trail)
        if ((s.end.x - from.x) * s.dir.x + (s.end.y - from.y) * s.dir.y + (s.end.z - from.z) * s.dir.z > 0.25) this.trails.add(from, s.end, w.tracer);
      }
      this.shots.length = 0;
    }
    this.trails.update(dt, this.camera, this.g.renderer?.domElement.height || innerHeight, this.g.scene.fog);
  }

  /** A shot somebody else fired (police, soldiers, helicopters, tank shells, explosions). `volume` already includes the distance. */
  bang(tone, volume, kind, x, z, y = null) {
    kind ||= tone < 400 ? 'boom' : tone >= 1650 ? 'rifle' : tone >= 1450 ? 'smg' : 'pistol';
    this.g.sound.gunshot(kind, volume, x !== undefined && kind !== 'boom' ? { at: { x, y: y ?? ground.y(x, z) + 1.4, z, sky: y !== null } } : undefined);
    if (x !== undefined) this.g.aiw.emit(kind === 'boom' ? 'explosion' : 'gunfire', x, z);   // (the people and the drivers hear it too)
    if (x !== undefined) this.g.cues?.add(x, z, kind === 'boom' ? 'boom' : 'gun'); // the visual sound cues (accessibility)
    if (kind === 'boom' && volume > 0.3) Input.rumble(volume, volume * 0.5, 400);
  }

  // ---------------------------------------------------------------- the player's guns and animation
  /** The guns in Calvin's hand: detailed models with moving parts, animated by weaponrig.js. */
  buildArms() { this.room = new ElbowRoom(this.g); this.cars = new CarBlows(this.g); this.rigs = new WeaponRigs(this.g, this.g.player.human); }

  /** Animate Calvin: walking, crouching, jumping and whatever the hands are doing. */
  pose(dt) {
    const p = this.g.player, w = this.weapon;
    { // the recoil in his arms and chest: a critically damped spring the rounds strike (no jump on the shot, no wobble after), in small steps
      const n = Math.min(20, Math.max(1, Math.ceil(dt * 240))), h = dt / n;
      for (let i = 0; i < n; i++) { this.recoilV -= (BODY_W * BODY_W * this.recoil + 2 * BODY_W * this.recoilV) * h; this.recoil += this.recoilV * h; }
      if (this.recoil < 1e-4 && Math.abs(this.recoilV) < 1e-3) this.recoil = this.recoilV = 0;
      this.recoil = clamp(this.recoil, 0, 1.4);
    }
    const hold = !this.armed || this.g.bank?.acting ? null : w.id === 'pistol' || w.id === 'revolver' ? 'pistol' : 'long';
    if (!this.armed) this.stepMelee(dt); else if (this.melee.id) { this.melee.id = null; this.melee.from = null; this.melee.mix = 1; p.faceLock = 0; } // (put the gun away mid-move: the move stops)
    this.stepReact(dt);
    this.room.settle(dt, this.blowRoom());          // out of people, walls and cars, as far as his arms, the gun or the blow need (elbowroom.js)
    const m = this.melee, fighting = !this.armed && !p.inCar && (!!m.id || m.fightT > 0 || m.block || (!!this.react && !this.react.held)), blade = this.blade && !p.inCar;
    const db = this.g.driveby, ride = !!p.inCar;
    if (!ride) {
      db.release();
      // he looks where the camera looks (anim.js turns the head within what a neck can do; aiming, the arms and the gun follow it instead)
      const rig = this.g.rig, cp = Math.cos(rig.pitch), look = (this.lookAt ??= new THREE.Vector3());
      look.set(p.x + Math.sin(rig.yaw) * cp * 20, p.mesh.position.y + 1.6 - Math.sin(rig.pitch) * 20, p.z + Math.cos(rig.yaw) * cp * 20);
      p.human.update(dt, {
        speed: p.speed * p.moveSign, back: p.placed && p.moveSign < 0, crouch: p.crouch, air: !!p.air && (p.y > 0.05 || p.vy > 0), trav: p.traverse, floor: p.traverse?.under(p), hold, aim: p.aiming, pitch: this.g.rig.pitch, vy: p.vy,
        fight: fighting, blade, cur: m.id ? { id: m.id, u: Math.min(1, m.t / MOVES[m.id].len) } : null, from: m.from, mix: m.mix, block: m.block && !this.react, react: this.react,
        reload: this.reloadT > 0, recoil: this.recoil * 0.5, look, stock: hold === 'long' && !!this.rigs.rigs[w.id]?.model.userData.butt, twist: this.rigs.rigs[w.id]?.model.userData.twist ?? 1,
      });
      if (m.id && !m.target) this.cars.pose(p.human, m.id, m.t / MOVES[m.id].len);
      p.traverse?.hands(p.human, p);
      this.g.bank?.hands(p.human, dt);   // (his hands on the vault's wheel or the money, and the bag in them: bank.js)
    } else db.update(dt, this.driveBy, { long: hold === 'long', recoil: this.recoil * 0.5, reloading: this.reloadT > 0 }); // leaning out of the window / turned round on the bike
    const out = ride && db.shown; // his own figure is out in the vehicle, with the gun
    p.mesh.visible = (!ride || (out && !(p.inCar.fpv && db.k < 0.004 && !p.inCar.helm) && !(p.inCar.seatHide > 0))) && !this.scopeFov;   // (first person at a steering wheel: his own arms, hands and lap are what the player sees of himself, atwheel.js; without one, nothing)
    if (ride || !p.mesh.visible) p.human.shade?.hide();
    // the gun in hand: its moving parts, the left hand and the things that fall
    this.rigs.update(dt, {
      show: (!ride || (out && db.k > 0.004)) && (this.armed || blade) && !this.g.bank?.acting, id: w.id, index: this.index, clip: this.ammo[this.index].clip,
      reloadU: this.reloadT > 0 ? Math.min(1, 1 - this.reloadT / (this.reloadLen || w.reload)) : -1, reloadEmpty: this.reloadEmpty,
    });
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
    const hurtK = store.get('reduceFlash') ? 0 : store.get('screenFx') / 100; // (the damage screen effects and reduce flashing settings)
    el.hurt.style.opacity = Math.min(0.9, this.flash * 0.6 * hurtK); // (low health is shown by screenfx.js)
    const hp = Math.round(this.health);
    el.bar.style.width = `${this.health}%`; el.hp.classList.toggle('low', this.health < 30);
    this.g.hud?.setHealth?.(this.health / 100); // the health arc round the minimap (hud.js)
    if (el.hpNum.textContent !== String(hp)) el.hpNum.textContent = hp;
    // the weapon: picture, name, rounds in the magazine / in the pocket, and the magazine bar (it fills up again while reloading)
    if (this.shownWeapon !== this.index) { this.shownWeapon = this.index; el.icon.innerHTML = gunIcon(w.id); el.name.textContent = w.name; }
    const reloading = this.reloadT > 0, empty = !!w.clip && a.clip === 0 && !reloading;
    el.clip.textContent = !w.clip ? '—' : String(a.clip); el.spare.textContent = w.clip ? `/ ${a.spare}` : 'MELEE';
    el.ammo.classList.toggle('low', !!w.clip && a.clip <= Math.max(1, Math.floor(w.clip * 0.25)));
    const fill = !w.clip ? 0 : reloading ? 1 - this.reloadT / (this.reloadLen || w.reload) : a.clip / w.clip;
    el.magFill.style.width = `${Math.round(fill * 100)}%`;
    el.mag.classList.toggle('reload', reloading); el.mag.classList.toggle('empty', empty);
    // a row of cartridges (one per round, up to 30; see hudstyle.js)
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
    { // the ring opens with each round and as a burst spreads the shots, and closes again with the aim's recovery (eased, so it never jumps)
      const open = this.armed ? 1 + 0.32 * Math.min(1, this.aimKick.amount) + 0.8 * (this.bloomOf(w) - 1) : 1;
      this.bloomK += (open - this.bloomK) * (1 - Math.exp(-16 * dt));
      const k = Math.round(this.bloomK * 100) / 100;
      if (k !== this.bloomShown) { this.bloomShown = k; el.cross.style.setProperty('--open', k); }
    }
    el.cross.classList.toggle('head', this.hitT > 0 && this.headshot);
  }
}