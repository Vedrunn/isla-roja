// Weapons, the Tab weapon wheel, shooting, player health and the combat HUD.
import * as THREE from 'three';
import { raycast } from './world.js';
import { FAILS } from './missions.js';
import { Officers } from './officers.js';
import { clamp, damp, dist } from './util.js';

FAILS.killed = ['WASTED', 'The police shot you.'];

export const WEAPONS = [
  { id: 'fists', name: 'FISTS', damage: 35, rate: 0.45, range: 1.9 },
  { id: 'pistol', name: 'PISTOL', damage: 34, rate: 0.28, range: 80, clip: 12, spare: 108, spread: 0.01, reload: 1.1, kick: 0.012, tone: 1500 },
  { id: 'revolver', name: 'REVOLVER', damage: 60, rate: 0.55, range: 90, clip: 6, spare: 48, spread: 0.007, reload: 1.8, kick: 0.03, tone: 1100 },
  { id: 'smg', name: 'TOMMY GUN', damage: 17, rate: 0.085, auto: true, range: 60, clip: 50, spare: 250, spread: 0.03, reload: 2.1, kick: 0.005, tone: 1800 },
  { id: 'shotgun', name: 'SHOTGUN', damage: 15, pellets: 8, rate: 0.85, range: 35, clip: 8, spare: 48, spread: 0.05, reload: 2.4, kick: 0.045, tone: 700 },
  { id: 'rifle', name: 'AK-47', damage: 30, rate: 0.11, auto: true, range: 130, clip: 30, spare: 180, spread: 0.013, reload: 1.9, kick: 0.008, tone: 1300 },
];

// Side-view silhouettes for the wheel (viewBox 0 0 64 32).
const ICONS = {
  fists: 'M18 10h22q6 0 6 6v6q0 6-8 6H24q-8 0-8-8v-6q0-4 2-4zM22 10V6h5v4zm7 0V5h5v5zm7 0V6h5v4z',
  pistol: 'M10 9h40v8H34l-3 4h-5l-3 9h-9l4-13h-8z',
  revolver: 'M8 11h26V8h14v4h4v8H40l-4 4h-5l-2 7h-10l5-14H8z',
  smg: 'M2 13h12V9h28v4h20v4H42v3h-4v9h-6v-9h-3a8 8 0 1 1-15 0l-12 6z',
  shotgun: 'M2 20l14-8h46v4H40v4H28v-3h-8L6 28z',
  rifle: 'M2 14l14-2h6V9h18v4h22v3H44v3h-6q1 7 6 11l-7 2q-7-6-7-16h-8l-4 6h-6l2-6-12 6z',
};

const CSS = `
#vitals { position: absolute; top: 92px; right: 18px; width: 190px; text-align: right; text-shadow: 2px 2px 0 var(--ink); }
#vitals .hp { height: 12px; background: rgba(28,26,22,.7); border: 2px solid var(--cream); }
#vitals .hp span { display: block; height: 100%; background: #3f8a46; }
#vitals .hp.low span { background: var(--red); }
#weapon-name { margin-top: 6px; font-size: 18px; letter-spacing: 3px; }
#weapon-ammo { font-size: 22px; letter-spacing: 2px; min-height: 26px; }
#crosshair { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%;
  border: 2px solid rgba(239,227,198,.85); box-shadow: 0 0 2px #000; }
#crosshair::after { content: ''; position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: var(--cream); }
#crosshair.hit { border-color: var(--red); transform: scale(1.35); }
#hurt { position: absolute; inset: 0; opacity: 0; background: radial-gradient(ellipse at center, transparent 40%, rgba(200,16,46,.85) 100%); }
#wheel { position: absolute; inset: 0; background: rgba(20,14,10,.55); }
#wheel .ring { position: absolute; left: 50%; top: 50%; width: 0; height: 0; transform: scale(var(--k, 1)); }
#wheel .slot { position: absolute; width: 132px; height: 92px; margin: -46px 0 0 -66px; pointer-events: auto; cursor: pointer;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  background: rgba(28,26,22,.92); border: 2px solid var(--cream); color: var(--cream); font: 600 14px var(--display); letter-spacing: 2px; }
#wheel .slot svg { width: 64px; height: 32px; fill: currentColor; }
#wheel .slot small { font: 12px var(--type); letter-spacing: 0; opacity: .8; }
#wheel .slot.on { background: var(--red); transform: scale(1.12); }
#wheel .hub { position: absolute; left: -80px; top: -34px; width: 160px; text-align: center; text-shadow: 2px 2px 0 #000; }
#wheel .hub b { display: block; font-size: 22px; letter-spacing: 3px; }
#wheel .hub span { font: 12px var(--type); opacity: .8; }
`;

/** Distance along a ray to an upright cylinder standing on the ground, or Infinity. */
function hitCylinder(o, d, cx, cz, r, h, max) {
  const ox = o.x - cx, oz = o.z - cz, a = d.x * d.x + d.z * d.z;
  if (a < 1e-8) return Infinity;
  const b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, disc = b * b - a * c;
  if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0 || t > max) return Infinity;
  const y = o.y + d.y * t;
  return y >= 0 && y <= h ? t : Infinity;
}

export class Combat {
  constructor(g, camera) {
    this.g = g; this.camera = camera; this.tracers = []; this.wheelOpen = false;
    this.officers = new Officers(g, this);
    this.buildHUD(); this.buildArms(); this.listen();
    this.reset();
  }

  get weapon() { return WEAPONS[this.index]; }
  get armed() { return this.index > 0; }
  get lookScale() { return this.wheelOpen ? 0 : this.zoom ? 0.6 : 1; }

  reset() {
    this.health = 100; this.hurtT = 99; this.flash = 0; this.hitT = 0; this.punchT = 0;
    this.recoil = 0; this.index = 0; this.cooldown = 0; this.reloadT = 0; this.aimT = 0; this.zoom = false; this.shotT = 99;
    this.ammo = WEAPONS.map((w) => ({ clip: w.clip || 0, spare: w.spare || 0 }));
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
      if (this.g.state !== 'play' || this.g.player.inCar || !e.deltaY) return;
      this.select((this.index + Math.sign(e.deltaY) + WEAPONS.length) % WEAPONS.length);
    }, { passive: true });
    // Ctrl is crouch, and the browser closes the tab on Ctrl+W without asking the page: make it ask.
    addEventListener('beforeunload', (e) => {
      if (this.g.state === 'play' || this.g.state === 'pause') { e.preventDefault(); e.returnValue = ''; }
    });
  }

  /** Weapon wheel, selection and reload. Returns the game's time scale (the wheel slows time). */
  controls(dt, I) {
    const p = this.g.player;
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
    if (!p.inCar && I.pressed('KeyR')) this.reload();
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const a = this.ammo[this.index], n = Math.min(this.weapon.clip - a.clip, a.spare);
        a.clip += n; a.spare -= n;
      }
    }
    this.zoom = !p.inCar && this.armed && !this.wheelOpen && I.down('Mouse2');
    this.aimT -= dt;
    if (this.armed && !this.wheelOpen && (this.zoom || I.down('Mouse0'))) this.aimT = 1.2;
    p.aiming = !p.inCar && this.armed && this.aimT > 0;
    return this.wheelOpen ? 0.2 : 1;
  }

  select(i) {
    if (i === this.index) return;
    this.index = i; this.reloadT = 0; this.aimT = 0; this.cooldown = 0.2;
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
  closeWheel(apply) {
    if (apply && this.wheelOpen) this.select(this.hover);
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
    this.el.wheel.style.setProperty('--k', Math.min(1, innerHeight / 520, innerWidth / 520));
    this.slots.forEach((s, i) => {
      s.classList.toggle('on', i === this.hover);
      s.querySelector('small').textContent = WEAPONS[i].clip ? `${this.ammo[i].clip} / ${this.ammo[i].spare}` : '—';
    });
    this.el.hubName.textContent = WEAPONS[this.hover].name;
  }

  // ---------------------------------------------------------------- shooting
  /** Called after the camera has moved, so shots go where the crosshair is. */
  shoot(dt, I) {
    this.cooldown -= dt;
    const w = this.weapon;
    if (!this.g.player.inCar && !this.wheelOpen && this.reloadT <= 0 && this.cooldown <= 0) {
      if (w.auto ? I.down('Mouse0') : I.pressed('Mouse0')) { if (w.clip) this.fire(); else this.punch(); }
    }
    this.pose(dt);
    this.drawHUD(dt);
  }

  fire() {
    const w = this.weapon, a = this.ammo[this.index], g = this.g, p = g.player;
    if (a.clip <= 0) return this.reload();
    this.recoil = 1;
    a.clip--; this.cooldown = w.rate; this.aimT = 1.2; this.shotT = 0;
    p.aiming = true; p.heading = g.rig.yaw; p.sync();
    const origin = this.camera.position, aim = this.camera.getWorldDirection(new THREE.Vector3());
    // Start the ray level with the player so nothing behind them can be hit.
    const skip = Math.max(0, (p.x - origin.x) * aim.x + (1.4 - origin.y) * aim.y + (p.z - origin.z) * aim.z);
    const muzzle = this.muzzle(), chestY = muzzle.y;
    const spread = w.spread * (this.zoom ? 0.55 : 1) * (p.crouching ? 0.7 : 1) * (p.speed ? 1.4 : 1);
    for (let n = 0; n < (w.pellets || 1); n++) {
      const d = aim.clone();
      d.x += (Math.random() - 0.5) * 2 * spread; d.y += (Math.random() - 0.5) * 2 * spread; d.z += (Math.random() - 0.5) * 2 * spread;
      d.normalize();
      const start = origin.clone().addScaledVector(d, skip);
      const hit = this.trace(start, d, w.range);
      const end = start.clone().addScaledVector(d, hit.t);
      const open = raycast(g.grid, p.x, chestY, p.z, end.x, end.y, end.z);
      if (open < 0.97) { end.set(p.x + (end.x - p.x) * open, chestY + (end.y - chestY) * open, p.z + (end.z - p.z) * open); hit.kind = null; }
      this.tracer(muzzle, end);
      this.apply(hit, w.damage);
    }
    g.rig.pitch = clamp(g.rig.pitch - w.kick, -0.5, 1);
    this.bang(w.tone, 1);
    this.alarm();
    if (a.clip === 0) this.reload();
  }

  /** First thing a ray meets: wall, ground, officer, pedestrian or car. */
  trace(o, d, range) {
    const g = this.g;
    let t = range * raycast(g.grid, o.x, o.y, o.z, o.x + d.x * range, o.y + d.y * range, o.z + d.z * range);
    if (d.y < 0) t = Math.min(t, Math.max(0, -o.y / d.y));
    const hit = { t, kind: null, target: null };
    const test = (kind, target, x, z, r, h) => {
      const k = hitCylinder(o, d, x, z, r, h, hit.t);
      if (k < hit.t) Object.assign(hit, { t: k, kind, target });
    };
    for (const c of this.officers.list) if (c.mode !== 'down') test('officer', c, c.x, c.z, 0.42, 1.9);
    for (const q of g.peds.list) if (q.b && !q.down) test('ped', q, q.x, q.z, 0.38, 1.85);
    for (const c of g.cars) {
      if (Math.abs(c.x - o.x) > range + 8 || Math.abs(c.z - o.z) > range + 8) continue;
      const fx = Math.sin(c.heading), fz = Math.cos(c.heading), h = c.spec.len > 7 ? 2.9 : 1.55;
      for (const off of c.spec.offs) test('car', c, c.x + fx * off, c.z + fz * off, c.spec.r * 0.85, h);
    }
    return hit;
  }

  apply(hit, damage) {
    if (!hit.kind) return;
    const t = hit.target;
    this.hitT = 0.12;
    if (hit.kind === 'officer') { this.wanted(100, 'SHOT A POLICE OFFICER'); this.officers.damage(t, damage); }
    else if (hit.kind === 'ped') { t.down = true; t.downT = 40; this.wanted(100, 'SHOT SOMEONE'); }
    else {
      t.health = Math.max(0, t.health - (damage * 0.11) / Math.sqrt(t.mass));
      if (t.police) this.wanted(90, 'SHOT AT THE POLICE');
    }
  }

  punch() {
    const g = this.g, p = g.player;
    this.cooldown = this.weapon.rate || 0.45; this.punchT = 0.38; this.shotT = 0;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const inReach = (q) => { const d = dist(p.x, p.z, q.x, q.z); return d < WEAPONS[0].range && ((q.x - p.x) * fx + (q.z - p.z) * fz) / (d || 1) > 0.4; };
    const cop = this.officers.list.find((c) => c.mode !== 'down' && inReach(c));
    if (cop) { this.wanted(80, 'HIT A POLICE OFFICER'); this.officers.damage(cop, WEAPONS[0].damage); return; }
    const ped = g.peds.list.find((q) => q.b && !q.down && inReach(q));
    if (ped) { ped.down = true; ped.downT = 8; g.susp.bump(35, 1); g.hud.toast('ASSAULT', '', true); }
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
    const g = this.g, p = g.player;
    const copNear = g.copInfo.nearest < 60;
    let heard = 0;
    for (const q of g.peds.list) {
      if (!q.b || q.down) continue;
      const d = dist(p.x, p.z, q.x, q.z);
      if (d > 35) continue;
      heard++; q.fleeT = 4; q.fvx = (q.x - p.x) / (d || 1); q.fvz = (q.z - p.z) / (d || 1);
    }
    if (copNear) this.wanted(80, 'SHOTS FIRED');
    else if (heard && g.susp.value < 90) g.susp.bump(6, 1);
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
    if (this.g.hidden && this.health > 0) this.health = Math.min(100, this.health + 8 * dt); // rest in a hideout
    if (this.hurtT > 7 && this.health > 0 && this.health < 50) this.health = Math.min(50, this.health + 4 * dt);
    for (const t of this.tracers) { t.life -= dt; if (t.life <= 0) { this.g.scene.remove(t.line); t.line.geometry.dispose(); } }
    this.tracers = this.tracers.filter((t) => t.life > 0);
  }

  // ---------------------------------------------------------------- effects
  muzzle() {
    const p = this.g.player, fx = Math.sin(p.heading), fz = Math.cos(p.heading);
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

  // ---------------------------------------------------------------- the player's arms and guns
  buildArms() {
    const hand = this.g.player.human.bones.RightHand;
    const M = (color, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: metal ? 0.35 : 0.8, metalness: metal });
    const box = (parent, w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
    };
    const steel = M('#2c2e33', 0.7), wood = M('#7a4a28');
    // where each gun is held, in the gun's own coordinates (barrel along +z)
    const grips = { pistol: [-0.08, -0.06], revolver: [-0.09, -0.1], smg: [-0.05, -0.2], shotgun: [-0.04, -0.24], rifle: [-0.06, -0.2] };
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
    this.guns.forEach((m, i) => { m.visible = i === this.index; });
  }

  // ---------------------------------------------------------------- HUD
  buildHUD() {
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    const root = document.createElement('div');
    root.innerHTML = `
      <div id="hurt"></div>
      <div id="vitals"><div class="hp"><span></span></div><div id="weapon-name"></div><div id="weapon-ammo"></div></div>
      <div id="crosshair" class="hidden"></div>
      <div id="wheel" class="hidden"><div class="ring">
        <div class="hub"><b></b><span>release TAB to equip</span></div>
        ${WEAPONS.map((w, i) => {
          const a = (i / WEAPONS.length) * Math.PI * 2;
          return `<div class="slot" style="left:${Math.round(Math.sin(a) * 175)}px;top:${Math.round(-Math.cos(a) * 175)}px">
            <svg viewBox="0 0 64 32"><path d="${ICONS[w.id]}"/></svg>${i + 1} ${w.name}<small></small></div>`;
        }).join('')}
      </div></div>`;
    document.getElementById('hud').append(root);
    const q = (s) => root.querySelector(s);
    this.el = { hurt: q('#hurt'), hp: q('#vitals .hp'), bar: q('#vitals .hp span'), name: q('#weapon-name'), ammo: q('#weapon-ammo'), cross: q('#crosshair'), wheel: q('#wheel'), hubName: q('.hub b') };
    this.slots = [...root.querySelectorAll('.slot')];
    this.slots.forEach((s, i) => s.addEventListener('click', () => { this.hover = i; this.closeWheel(true); }));
  }

  drawHUD(dt) {
    const el = this.el, w = this.weapon, a = this.ammo[this.index];
    this.flash = Math.max(0, this.flash - dt * 2.5); this.hitT = Math.max(0, this.hitT - dt);
    el.hurt.style.opacity = Math.min(0.9, this.flash * 0.6 + (this.health < 30 ? 0.3 : 0));
    el.bar.style.width = `${this.health}%`; el.hp.classList.toggle('low', this.health < 30);
    el.name.textContent = w.name;
    el.ammo.textContent = !w.clip ? '' : this.reloadT > 0 ? 'RELOADING' : `${a.clip} / ${a.spare}`;
    el.cross.classList.toggle('hidden', !this.armed || !!this.g.player.inCar || this.wheelOpen);
    el.cross.classList.toggle('hit', this.hitT > 0);
  }
}
