// Weapons, the Tab weapon wheel, shooting (on foot and from cars), player health and the combat HUD.
import * as THREE from 'three';
import { raycast } from './world.js';
import { FAILS } from './missions.js';
import { Officers } from './officers.js';
import { trace, apply, hurtPed } from './ballistics.js';
import { clamp, dist } from './util.js';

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

// Side-view silhouettes for the wheel (viewBox 0 0 64 32).
const ICONS = {
  fists: 'M18 10h22q6 0 6 6v6q0 6-8 6H24q-8 0-8-8v-6q0-4 2-4zM22 10V6h5v4zm7 0V5h5v5zm7 0V6h5v4z',
  pistol: 'M10 9h40v8H34l-3 4h-5l-3 9h-9l4-13h-8z',
  revolver: 'M8 11h26V8h14v4h4v8H40l-4 4h-5l-2 7h-10l5-14H8z',
  smg: 'M2 13h12V9h28v4h20v4H42v3h-4v9h-6v-9h-3a8 8 0 1 1-15 0l-12 6z',
  shotgun: 'M2 20l14-8h46v4H40v4H28v-3h-8L6 28z',
  rifle: 'M2 14l14-2h6V9h18v4h22v3H44v3h-6q1 7 6 11l-7 2q-7-6-7-16h-8l-4 6h-6l2-6-12 6z',
  sniper: 'M2 18l14-4h6v-2h-2V6h22v6h-3v2h6v2h19v3H40v3h-8v7h-5v-7h-5l-5 4h-5l1-5-11 5zM24 8v2h14V8z',
};

const CSS = `
#vitals { position: absolute; top: 128px; right: 18px; width: 220px; text-align: right; text-shadow: 2px 2px 0 var(--ink); }
#vitals .hp { height: 12px; background: rgba(28,26,22,.7); border: 2px solid var(--cream); }
#vitals .hp span { display: block; height: 100%; background: #3f8a46; }
#vitals .hp.low span { background: var(--red); }
#weapon-name { margin-top: 6px; font-size: 20.7px; letter-spacing: 3px; }
#weapon-ammo { font-size: 25.3px; letter-spacing: 2px; min-height: 30px; }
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
#topright, #vitals { z-index: 2; } /* stars and ammo stay readable through the scope */
#hurt { position: absolute; inset: 0; opacity: 0; background: radial-gradient(ellipse at center, transparent 40%, rgba(200,16,46,.85) 100%); }
#wheel { position: absolute; inset: 0; background: rgba(20,14,10,.55); }
#wheel .ring { position: absolute; left: 50%; top: 50%; width: 0; height: 0; transform: scale(var(--k, 1)); }
#wheel .slot { position: absolute; width: 128px; height: 90px; margin: -45px 0 0 -64px; pointer-events: auto; cursor: pointer;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  background: rgba(28,26,22,.92); border: 2px solid var(--cream); color: var(--cream); font: 600 14px var(--display); letter-spacing: 2px; }
#wheel .slot svg { width: 64px; height: 32px; fill: currentColor; }
#wheel .slot small { font: 12px var(--type); letter-spacing: 0; opacity: .8; }
#wheel .slot.on { background: var(--red); transform: scale(1.12); }
#wheel .slot.off { opacity: .35; }
#wheel .hub { position: absolute; left: -80px; top: -34px; width: 160px; text-align: center; text-shadow: 2px 2px 0 #000; }
#wheel .hub b { display: block; font-size: 22px; letter-spacing: 3px; }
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
      if (this.g.state !== 'play' || !e.deltaY) return;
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
    if (this.ammo[i].clip === 0) this.reload();
  }

  reload() {
    const w = this.weapon, a = this.ammo[this.index];
    if (!w.clip || this.reloadT > 0 || a.clip >= w.clip || a.spare <= 0) return;
    this.reloadT = w.reload;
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
    this.el.wheel.style.setProperty('--k', Math.min(1, innerHeight / 540, innerWidth / 540));
    this.slots.forEach((s, i) => {
      s.classList.toggle('on', i === this.hover);
      s.classList.toggle('off', !this.usable(i));
      s.querySelector('small').textContent = !this.has(i) ? 'GUN SHOP' : WEAPONS[i].clip ? `${this.ammo[i].clip} / ${this.ammo[i].spare}` : '—';
    });
    this.el.hubName.textContent = WEAPONS[this.hover].name;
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
    this.bang(w.tone, 1);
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
      this.wanted(55, cop.soldier ? 'HIT A SOLDIER' : 'HIT A POLICE OFFICER'); g.wanted.addHeat(0.6); this.officers.damage(cop, WEAPONS[0].damage);
      if (cop.mode === 'down') g.wanted.kill(cop.soldier ? 'soldier' : true);
      return;
    }
    const ped = g.peds.list.find((q) => q.b && !q.down && inReach(q));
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

  bang(tone, volume) {
    const S = this.g.sound, C = S.ctx;
    if (!C || volume <= 0.02) return;
    const src = C.createBufferSource(), f = C.createBiquadFilter(), gain = C.createGain(), t = C.currentTime;
    src.buffer = S.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(tone * 3, t); f.frequency.exponentialRampToValueAtTime(tone * 0.25, t + 0.16);
    gain.gain.setValueAtTime(0.45 * volume, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    src.connect(f).connect(gain).connect(S.out); src.start(t, Math.random()); src.stop(t + 0.22);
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
    root.innerHTML = `
      <div id="hurt"></div>
      <div id="scope" class="hidden"><i></i><small>mouse wheel: zoom</small></div>
      <div id="vitals"><div class="hp"><span></span></div><div id="weapon-name"></div><div id="weapon-ammo"></div></div>
      <div id="crosshair" class="hidden"></div>
      <div id="wheel" class="hidden"><div class="ring">
        <div class="hub"><b></b><span>release TAB to equip</span></div>
        ${WEAPONS.map((w, i) => {
          const a = (i / WEAPONS.length) * Math.PI * 2;
          return `<div class="slot" style="left:${Math.round(Math.sin(a) * 185)}px;top:${Math.round(-Math.cos(a) * 185)}px">
            <svg viewBox="0 0 64 32"><path d="${ICONS[w.id]}"/></svg>${i + 1} ${w.name}<small></small></div>`;
        }).join('')}
      </div></div>`;
    document.getElementById('hud').append(root);
    const q = (s) => root.querySelector(s);
    this.el = { hurt: q('#hurt'), scope: q('#scope'), hp: q('#vitals .hp'), bar: q('#vitals .hp span'), name: q('#weapon-name'), ammo: q('#weapon-ammo'), cross: q('#crosshair'), wheel: q('#wheel'), hubName: q('.hub b') };
    this.slots = [...root.querySelectorAll('.slot')];
    this.slots.forEach((s, i) => s.addEventListener('click', () => { this.hover = i; this.closeWheel(true); }));
  }

  drawHUD(dt) {
    const el = this.el, w = this.weapon, a = this.ammo[this.index], car = this.g.player.inCar;
    this.flash = Math.max(0, this.flash - dt * 2.5); this.hitT = Math.max(0, this.hitT - dt);
    el.hurt.style.opacity = Math.min(0.9, this.flash * 0.6 + (this.health < 30 ? 0.3 : 0));
    el.bar.style.width = `${this.health}%`; el.hp.classList.toggle('low', this.health < 30);
    el.name.textContent = w.name;
    el.ammo.textContent = !w.clip ? '' : this.reloadT > 0 ? 'RELOADING' : `${a.clip} / ${a.spare}`;
    el.scope.classList.toggle('hidden', !this.scopeFov);
    el.scope.classList.toggle('hit', this.hitT > 0);
    el.cross.classList.toggle('hidden', !this.armed || (!!car && !this.driveBy) || this.wheelOpen || !!this.scopeFov);
    el.cross.classList.toggle('hit', this.hitT > 0);
    el.cross.classList.toggle('head', this.hitT > 0 && this.headshot);
  }
}
