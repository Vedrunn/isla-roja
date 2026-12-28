// What the robbery looks and sounds like (bank.js): the hands on the vault's wheel and on the money, the things that move while he takes
// them, the notes on their way into the bag, the drawers pulled from the wall, the sack on his back, and the alarm bells.
// Places are given in the bank's own frame [x, y] with a height over its floor; a way of looking as [dx, dy] in the same frame.
import * as THREE from 'three';
import { reachHand } from './humans.js';
import { renderBell } from './alarmbell.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const span = (u, a, b) => smooth((u - a) / (b - a));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const POLE_L = new THREE.Vector3(0.7, -1, -0.4), POLE_R = new THREE.Vector3(-0.7, -1, -0.4);   // (the elbows: down and out)
const DRAWER_IN = 14.47, DRAWER_OUT = 14.08, DRAWER_Z = 1.15;
const SPIN = 2.4;                                          // rad/s the vault's wheel turns under his hands
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _l = new THREE.Vector3(), _r = new THREE.Vector3();

export class Acts {
  /** `bank`: its G, W (frame → world), heading(dx, dy), top (the floor's height) and lot. */
  constructor(bank) {
    this.bank = bank; this.act = null; this.k = 0; this.u = 0; this.t = 0; this.spin = 0; this.walk = null; this.beat = 0; this.note = 0;
    this.door = null; this.drawers = []; this.notes = []; this.back = null;
    const note = new THREE.BoxGeometry(0.17, 0.035, 0.08), paper = new THREE.MeshStandardMaterial({ color: 0x7fa878, roughness: 0.9 });
    for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(note, paper); m.visible = false; m.name = 'bank note'; bank.G.scene.add(m); this.notes.push({ m, t: 1, from: new THREE.Vector3(), to: new THREE.Vector3() }); }
  }

  get busy() { return !!(this.act && this.k > 0.05) || !!this.walk; }

  /** The models are in (bank.js loadProps): the wheel goes on the door, the drawers into the wall, a sack's twin on his back. */
  fit({ door, wheel, sack, mats, hub, boxes }) {
    this.door = door;
    this.wheel = new THREE.Mesh(wheel, mats); this.wheel.position.set(hub[0], hub[1], 0); door.add(this.wheel); this.hub = hub;
    const front = new THREE.BoxGeometry(0.42, 0.19, 0.3), steel = new THREE.MeshStandardMaterial({ color: 0x6a5a34, roughness: 0.55, metalness: 0.35 });
    const knob = new THREE.BoxGeometry(0.03, 0.035, 0.09), dark = new THREE.MeshStandardMaterial({ color: 0x22201c, roughness: 0.6 });
    this.drawers = boxes.map(([, y]) => {
      const m = new THREE.Mesh(front, steel), [X, Z] = this.bank.W(DRAWER_IN, y);
      m.position.set(X, this.bank.top + DRAWER_Z, Z); m.rotation.y = this.bank.lot.a; m.visible = false; m.userData.y = y;
      const h = new THREE.Mesh(knob, dark); h.position.set(-0.22, 0, 0); m.add(h);
      this.bank.G.scene.add(m); return m;
    });
    const chest = this.bank.G.player.human?.bones?.Chest || this.bank.G.player.mesh;
    this.back = new THREE.Mesh(sack, mats); this.back.position.set(0.04, -0.34, -0.3); this.back.rotation.x = -0.1; this.back.visible = false; chest.add(this.back);
  }

  drawer(i, out) {
    const m = this.drawers[i]; if (!m) return;
    const [X, Z] = this.bank.W(DRAWER_IN + (DRAWER_OUT - DRAWER_IN) * out, m.userData.y);
    m.position.x = X; m.position.z = Z; m.visible = out > 0.02;
  }
  /** Everything as on any morning. */
  restock() {
    this.stop(); this.spin = 0; this.walk = null;
    if (this.wheel) this.wheel.rotation.z = 0;
    for (let i = 0; i < this.drawers.length; i++) this.drawer(i, 0);
  }

  /** Puts back what the act in hand had moved (what he took stays taken). */
  stop() {
    const a = this.act; if (!a) return;
    const l = a.l;
    if (l?.mesh) { l.mesh.position.copy(l.home); l.mesh.scale.setScalar(1); }
    if (a.kind === 'box' && this.bank.heist.has('box', l.i)) this.drawer(l.i, 0);
    this.act = null; this.k = 0;
  }

  /** He steps clear of the door as it swings: to (x, y), looking (dx, dy), walking backwards. */
  stepBack(x, y, dx, dy) {
    const p = this.bank.G.player, [X, Z] = this.bank.W(x, y);
    this.walk = { x0: p.x, z0: p.z, x1: X, z1: Z, h: this.bank.heading(dx, dy), t: 0, len: Math.hypot(X - p.x, Z - p.z) / 1.4 };
  }

  /** A frame. `item`: the thing he has the use key on ({ key, kind, l, stand, face, view }) or null; `u`: how far along he is (0..1). */
  update(dt, item, u) {
    const G = this.bank.G, p = G.player;
    this.t += dt;
    for (const n of this.notes) {
      if (n.t >= 1) { n.m.visible = false; continue; }
      n.t += dt / 0.34;
      n.m.position.lerpVectors(n.from, n.to, smooth(n.t)); n.m.position.y += Math.sin(Math.PI * clamp(n.t)) * 0.18; n.m.rotation.y += dt * 9; n.m.rotation.x += dt * 5;
    }
    if (this.walk && (G.dying || p.inCar)) this.walk = null;   // (shot down, or gone: nothing walks him anywhere)
    if (this.walk) {
      const w = this.walk; w.t += dt;
      const k = clamp(w.t / Math.max(0.2, w.len));
      p.x = w.x0 + (w.x1 - w.x0) * k; p.z = w.z0 + (w.z1 - w.z0) * k; p.heading += turn(p.heading, w.h) * ease(8, dt);
      p.vx = p.vz = 0; p.speed = k < 1 ? 1.4 : 0; p.moveSign = -1; p.sync();
      if (k >= 1) this.walk = null;
      return;
    }
    if (item && this.act?.key !== item.key) { this.stop(); this.act = item; this.t = 0; this.beat = 0; this.note = 0; }
    const a = this.act; if (!a) return;
    if (item) { this.u = u; this.k += (1 - this.k) * ease(11, dt); } else { this.k -= this.k * ease(9, dt); if (this.k < 0.03) { this.stop(); return; } }
    if (!item) return;
    // ---- he stands to it
    const [X, Z] = this.bank.W(...a.stand), h = this.bank.heading(...a.face), m = ease(10, dt);
    p.x += (X - p.x) * m; p.z += (Z - p.z) * m; p.heading += turn(p.heading, h) * m; p.vx = p.vz = 0; p.speed = 0;
    p.crouch = this.k * (a.kind === 'sack' ? 1 - span(this.u, 0.45, 0.85) : a.kind === 'box' ? 0.15 : 0);
    p.sync();
    const rig = G.rig;
    if (rig.first) { rig.yaw += turn(rig.yaw, h) * ease(5, dt); rig.pitch += (0.3 - rig.pitch) * ease(5, dt); }
    else { rig.yaw += turn(rig.yaw, this.bank.heading(...a.view)) * ease(3.5, dt); rig.pitch += (0.2 - rig.pitch) * ease(3, dt); }   // (from the side, so that his hands show, and clear of the grille)
    this.move(a, dt);
  }

  /** What moves besides him, and what is heard. */
  move(a, dt) {
    const u = this.u, S = this.bank.G.sound, C = S.ctx;
    const tone = (o) => { if (C) S.tone(C.currentTime + 0.002, o); };
    const every = (s) => { if ((this.beat -= dt) > 0) return false; this.beat = s; return true; };
    if (a.kind === 'wheel') {
      this.spin += SPIN * dt; if (this.wheel) this.wheel.rotation.z = -this.spin;
      if (every(0.2)) { tone({ type: 'square', from: 1100, to: 420, level: 0.09, length: 0.045 }); tone({ type: 'sawtooth', from: 95, to: 70, level: 0.12, length: 0.2 }); }
    } else if (a.kind === 'sack') {
      const l = a.l; if (!l.mesh) return;
      // off the floor to his chest, then over the right shoulder
      const lift = span(u, 0.35, 0.68), over = span(u, 0.68, 1), h = this.bank.heading(...a.face), fx = Math.sin(h), fz = Math.cos(h), rx = -Math.cos(h), rz = Math.sin(h);
      const p = this.bank.G.player, chest = _a.set(p.x + fx * 0.36, this.bank.top + 0.72, p.z + fz * 0.36), shoulder = _b.set(p.x - fx * 0.24 + rx * 0.14, this.bank.top + 1.05, p.z - fz * 0.24 + rz * 0.14);
      l.mesh.position.lerpVectors(l.home, chest, lift).lerp(shoulder, over);
      l.mesh.position.y += Math.sin(Math.PI * over) * 0.35; l.mesh.scale.setScalar(1 - 0.28 * over);
      if (this.beat === 0 && u > 0.35) { this.beat = 1; tone({ type: 'triangle', from: 180, to: 60, level: 0.22, length: 0.18 }); }
    } else if (a.kind === 'stack') {
      if (a.l.mesh) a.l.mesh.scale.y = 1 - 0.85 * u;
      this.fly(a, dt, () => this.at(a.l.at[0] + 0.12, a.l.at[1], 1.02, _a));
    } else if (a.kind === 'box') {
      // two blows at the lock, the drawer out, what is in it
      this.drawer(a.l.i, span(u, 0.45, 0.66));
      const blows = u < 0.45 ? Math.floor((u + 0.11) / 0.22) : 3;
      if (blows > this.note && blows < 3) { this.note = blows; tone({ type: 'square', from: 640, to: 170, level: 0.3, length: 0.09 }); tone({ type: 'triangle', from: 2100, to: 1500, level: 0.14, length: 0.2 }); }
      if (u > 0.68) this.fly(a, dt, () => this.at(DRAWER_OUT + 0.05, a.l.at[1], DRAWER_Z + 0.12, _a));
    }
  }
  /** A bundle of notes into the bag every so often, from `from()`. */
  fly(a, dt, from) {
    if ((this.beat -= dt) > 0) return;
    this.beat = 0.15;
    const n = this.notes.find((q) => q.t >= 1); if (!n) return;
    const p = this.bank.G.player, h = this.bank.heading(...a.face);
    n.from.copy(from()); n.to.set(p.x + Math.sin(h) * 0.14, this.bank.top + 0.95, p.z + Math.cos(h) * 0.14); n.t = 0; n.m.visible = true;
    const S = this.bank.G.sound, C = S.ctx;
    if (C) S.tone(C.currentTime + 0.002, { type: 'triangle', from: 2400 + Math.random() * 900, to: 1700, level: 0.07, length: 0.05 });
  }
  at(x, y, z, out) { const [X, Z] = this.bank.W(x, y); return out.set(X, this.bank.top + z, Z); }

  /** His hands on what he is at (combat.js, once the animation has posed him). */
  hands(human) {
    const a = this.act; if (!a || this.k < 0.02 || this.walk) return;
    const p = this.bank.G.player, h = this.bank.heading(...a.face), fx = Math.sin(h), fz = Math.cos(h), rx = -Math.cos(h), rz = Math.sin(h), u = this.u, top = this.bank.top;
    const hip = (side, out) => out.set(p.x + fx * 0.2 + rx * side * 0.16, top + 0.98, p.z + fz * 0.2 + rz * side * 0.16);
    const put = (v, side, dr, df, dy) => v.set(v.x + rx * dr * side + fx * df, v.y + dy, v.z + rz * dr * side + fz * df);
    if (a.kind === 'wheel') {
      if (!this.door) return;
      this.door.updateMatrixWorld(true);
      // hand over hand round the rim: held and turned through 80°, then back for another hold, the two half a turn of that apart
      for (const [side, base, off, v] of [[1, 2.6, 0, _l], [-1, 0.55, 0.5, _r]]) {
        const ph = (this.t * 1.5 + off) % 1, held = ph < 0.68, q = held ? ph / 0.68 : smooth((ph - 0.68) / 0.32);
        const ang = base + (held ? 0.7 - 1.4 * q : -0.7 + 1.4 * q);
        v.set(this.hub[0] + Math.cos(ang) * 0.4, this.hub[1] + Math.sin(ang) * 0.4, 0.42 + (held ? 0 : Math.sin(Math.PI * q) * 0.09));
        this.door.localToWorld(v);
      }
    } else if (a.kind === 'sack') {
      if (!a.l.mesh) return;
      const s = a.l.mesh.scale.y;
      for (const [side, v] of [[-1, _l], [1, _r]]) { v.copy(a.l.mesh.position); put(v, side, 0.09, 0, 0.56 * s); }
    } else if (a.kind === 'stack') {
      for (const [side, v] of [[1, _l], [-1, _r]]) {
        const ph = (this.t * 1.7 + (side > 0 ? 0 : 0.5)) % 1, q = 0.5 - 0.5 * Math.cos(ph * Math.PI * 2);
        this.at(a.l.at[0] + 0.14, a.l.at[1], 1.0, v); put(v, -side, 0.13, 0, 0);
        v.lerp(hip(-side, _a), q); v.y += Math.sin(Math.PI * q) * 0.1;
      }
    } else if (a.kind === 'box') {
      const out = span(u, 0.45, 0.66), face = this.at(DRAWER_IN + (DRAWER_OUT - DRAWER_IN) * out - 0.25, a.l.at[1], DRAWER_Z, _b);
      _l.copy(face); _r.copy(face);
      if (u < 0.45) {   // (the left hand braced beside it, the right one striking)
        put(_l, -1, 0.24, -0.02, 0.16); put(_r, 1, 0.02, -0.2 * (1 - Math.abs(Math.sin((u / 0.22) * Math.PI))), 0);
      } else if (u < 0.68) { put(_l, -1, 0.12, -0.02, 0); put(_r, 1, 0.12, -0.02, 0); }
      else {
        for (const [side, v] of [[1, _l], [-1, _r]]) {
          const q = 0.5 - 0.5 * Math.cos((this.t * 2 + (side > 0 ? 0 : 0.5)) * Math.PI * 2);
          v.copy(face); put(v, -side, 0.1, 0.1, 0.1); v.lerp(hip(-side, _a), q);
        }
      }
    }
    reachHand(human, 1, _l, POLE_L, this.k);
    reachHand(human, -1, _r, POLE_R, this.k);
  }

  /** The sacks he carries. */
  carry(sacks) { if (!this.back) return; this.back.visible = sacks > 0; if (sacks > 0) this.back.scale.setScalar(0.68 + 0.09 * sacks); }
}

/** The bank's alarm, as of 1970: electric bells, red gongs on the walls with a hammer beating them, inside and over the street.
 *  The sound is one second of it (alarmbell.js) going round; it comes muffled through the walls and fades with distance. */
export class AlarmBell {
  /** `spots`: [x, y, height, 'in' | 'out'] on walls that face the street (-y). */
  constructor(bank, spots) {
    this.bank = bank; this.left = 0; this.flip = false; this.voices = null;
    const steel = new THREE.MeshStandardMaterial({ color: 0x2b2a27, roughness: 0.6, metalness: 0.4 });
    const enamel = new THREE.MeshStandardMaterial({ color: 0x8f1d14, roughness: 0.32, metalness: 0.45 });
    const brass = new THREE.MeshStandardMaterial({ color: 0x9a7a34, roughness: 0.35, metalness: 0.8 });
    const plate = new THREE.BoxGeometry(0.3, 0.42, 0.05), boss = new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10);
    const gong = new THREE.SphereGeometry(0.19, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2); gong.rotateX(Math.PI / 2); gong.scale(1, 1, 0.5); boss.rotateX(Math.PI / 2);
    const rod = new THREE.BoxGeometry(0.018, 0.13, 0.018); rod.translate(0, 0.065, 0);
    const knob = new THREE.SphereGeometry(0.03, 8, 6);
    this.hammers = [];
    this.bells = spots.map(([x, y, z]) => {
      const g = new THREE.Group(), [X, Z] = bank.W(x, y);
      const put = (geo, mat, px, py, pz, on = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.name = 'bank alarm bell'; on.add(m); return m; };
      put(plate, steel, 0, -0.06, 0.025); put(gong, enamel, 0, 0, 0.06); put(boss, brass, 0, 0, 0.16);
      const arm = new THREE.Group(); arm.position.set(0.06, -0.31, 0.09); g.add(arm);
      put(rod, steel, 0, 0, 0, arm); put(knob, brass, 0, 0.13, 0, arm);
      this.hammers.push(arm);
      g.position.set(X, bank.top + z, Z); g.rotation.y = bank.heading(0, -1);
      bank.G.scene.add(g); return g;
    });
    this.where = spots.map((s) => s[3]);
  }

  get on() { return this.left > 0; }
  /** Ring for `seconds` (or for what is left, if that is longer). */
  ring(seconds) { this.left = Math.max(this.left, seconds); }
  stop() {
    this.left = 0;
    for (const h of this.hammers) h.rotation.z = 0;
    for (const v of this.voices || []) { v.src.stop(); v.gain.disconnect(); }
    this.voices = null;
  }
  /** `d`: how far he is from the bank; `inside`: he is in it. */
  update(dt, d, inside) {
    for (const g of this.bells) g.visible = d < 80;
    if (!this.on) return;
    if ((this.left -= dt) <= 0 || d > 240) { this.stop(); return; }
    this.flip = !this.flip;
    for (const h of this.hammers) h.rotation.z = this.flip ? 0.2 : 0;
    const S = this.bank.G.sound, C = S.ctx; if (!C) return;
    const t = C.currentTime;
    if (!this.voices) {
      const loop = (this.loop ||= bellBuffer(C));
      this.voices = [['in', 1], ['out', 0.87]].map(([where, rate]) => {   // (two gongs, not of one pitch)
        const src = C.createBufferSource(), tone = C.createBiquadFilter(), gain = C.createGain();
        src.buffer = loop; src.loop = true; src.playbackRate.value = rate; tone.type = 'lowpass'; gain.gain.value = 0;
        src.connect(tone).connect(gain).connect(S.dst); src.start(t, Math.random());
        return { where, src, tone, gain };
      });
    }
    const near = clamp(1 - d / 170) / (1 + (d / 32) ** 2);
    for (const v of this.voices) {
      const own = v.where === (inside ? 'in' : 'out');   // (the one on his side of the wall, clear; the other through it)
      const level = own ? (inside ? 0.24 : 0.3 * near) : (inside ? 0.05 : 0.07 * near);
      v.tone.frequency.setTargetAtTime(own ? (inside ? 9000 : 1200 + 6500 / (1 + d / 30)) : 750, t, 0.08);
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(level, t, 0.03);
      v.gain.gain.setTargetAtTime(0, t + 0.3, 0.08);   // (no more frames, the game is paused or put away: it falls quiet by itself)
    }
  }
}

function bellBuffer(C) {
  const data = renderBell(C.sampleRate), b = C.createBuffer(1, data.length, C.sampleRate);
  b.copyToChannel(data, 0);
  return b;
}
