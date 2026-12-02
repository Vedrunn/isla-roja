// The guns in Calvin's hands: each weapon is a detailed model (gunmodels.js) with named moving parts, animated the way a shooter game does it.
//   - Firing: the slide, bolt, pump, hammer, trigger, charging handle and revolver cylinder really move; the case flies out of the ejection port and
//     bounces on the ground; the gun kicks up and back about the grip; a muzzle flash blooms.
//   - Reloading: a timed choreography per gun. The gun comes in to the chest, the LEFT hand is put on the gun by two-bone IK (humans.js reachHand):
//     it takes the old magazine out (which falls to the ground), goes to the belt for a fresh one, seats it, slaps it home and racks the action; the
//     revolver swings its cylinder out, dumps the cases and loads six rounds; the shotgun takes shells one at a time; the bolt gun works its bolt.
//   - Carrying: pistols are held at the low ready, long guns across the body with the left hand under the forend.
// All hand paths are written in the gun's own space (centimetres), so they stay right however the gun is turned.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODELS, consolidate, cartridge, casing, gunEnvironment } from './gunmodels.js';
import { gunMaterials } from './guntex.js';
import { reachHand } from './humans.js';
import { ASSETS } from './people.js';

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const pulse = (x, a, b, c) => ss(a, b, x) - ss(b, c, x);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const POLE = V(1, -0.7, -0.35);          // the left elbow points out, down and back
const WRIST = 0.062;                     // how far the wrist stays short of the palm's target
const FLOOR = 0.03;

// Where the gun sits in the hand. People modelled in Blender have their fingers closed round the grip (handgrip.js), so the grip goes through the
// fist: the front strap of each grip (x in the gun's frame, cm) is where the fingers wrap, which fixes how far down the hand the gun goes.
// The built people (anatomy.js) keep the old open-hand placement.
const FRONT = { pistol: 5.05, revolver: 2.05, smg: 19.37, shotgun: 0.0, rifle: 21.02, sniper: -1.05 };
/** The palm group's position in the hand bone: where the gun's grip point is held. `closed`: a hand with the fingers closed (a Blender person). */
const palmAt = (id, grip, closed) => (closed ? [0.018, -0.09 + 0.01 * (FRONT[id] - grip[0]), -0.014] : [0, -0.06, 0.03]);
/** Is this person one of the Blender models (the ones whose hands close)? */
export const closedHands = (human) => !!ASSETS[human.look];

// What each gun does. kick: muzzle rise (radians) and push back (metres); eject: seconds after the shot that the case leaves (null: it stays in the gun).
const SPEC = {
  pistol:   { long: false, kick: [0.14, 0.032], eject: 0.02, brass: 'pistol', flash: 9, pouch: [-6, -40, -26] },
  revolver: { long: false, kick: [0.22, 0.04], eject: null, brass: 'revolver', flash: 13, pouch: [-6, -40, -26] },
  smg:      { long: true, kick: [0.05, 0.018], eject: 0.02, brass: 'pistol', flash: 12, pouch: [-8, -42, -26] },
  shotgun:  { long: true, kick: [0.26, 0.07], eject: 0.36, brass: 'shotgun', flash: 20, pouch: [-8, -42, -26] },
  rifle:    { long: true, kick: [0.075, 0.03], eject: 0.02, brass: 'rifle', flash: 15, pouch: [-8, -42, -26] },
  sniper:   { long: true, kick: [0.2, 0.055], eject: 0.55, brass: 'sniper', flash: 18, pouch: [-8, -42, -26] },
};

// ------------------------------------------------------------------------------------------------------------- things that fall
/** Spent cases, dropped magazines and shells: thrown, tumbling, bouncing and then lying on the ground until they are cleared. */
class Props {
  constructor(scene) { this.scene = scene; this.list = []; }
  add(obj, v, w, { life = 6, bounce = 0.32, lie = 0, rad = 0.01 } = {}) {
    this.scene.add(obj);
    this.list.push({ obj, v, w, life, bounce, lie, rad, rest: false });
    if (this.list.length > 48) this.remove(this.list[0]);
  }
  remove(p) { this.scene.remove(p.obj); this.list.splice(this.list.indexOf(p), 1); }
  clear() { for (const p of [...this.list]) this.remove(p); }
  update(dt) {
    for (const p of [...this.list]) {
      p.life -= dt;
      if (p.life <= 0) { this.remove(p); continue; }
      if (p.rest) continue;
      p.v.y -= 9.8 * dt;
      p.obj.position.addScaledVector(p.v, dt);
      p.obj.rotateX(p.w.x * dt); p.obj.rotateY(p.w.y * dt); p.obj.rotateZ(p.w.z * dt);
      if (p.obj.position.y < FLOOR + p.rad) {
        p.obj.position.y = FLOOR + p.rad;
        if (Math.abs(p.v.y) < 0.9) { // it stops: lie flat
          p.rest = true; p.obj.rotation.set(0, p.obj.rotation.y, p.lie); p.obj.position.y = FLOOR + (p.lie ? p.rad : 0.004);
        } else { p.v.y *= -p.bounce; p.v.x *= 0.55; p.v.z *= 0.55; p.w.multiplyScalar(0.6); p.hit = true; }
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------------------- muzzle flash
function flashTextures() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.translate(44, 64); g.scale(2.4, 1);
  const r = g.createRadialGradient(0, 0, 0, 0, 0, 62);
  r.addColorStop(0, 'rgba(255,252,230,1)'); r.addColorStop(0.2, 'rgba(255,214,110,0.95)'); r.addColorStop(0.55, 'rgba(255,130,40,0.4)'); r.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = r; g.beginPath(); g.arc(0, 0, 62, 0, 7); g.fill();
  const streak = new THREE.CanvasTexture(c); streak.colorSpace = THREE.SRGBColorSpace;
  const s = document.createElement('canvas'); s.width = s.height = 128;
  const q = s.getContext('2d'), rr = q.createRadialGradient(64, 64, 0, 64, 64, 64);
  rr.addColorStop(0, 'rgba(255,255,235,1)'); rr.addColorStop(0.18, 'rgba(255,220,120,0.9)'); rr.addColorStop(0.5, 'rgba(255,140,50,0.35)'); rr.addColorStop(1, 'rgba(255,90,10,0)');
  q.fillStyle = rr; q.fillRect(0, 0, 128, 128);
  q.translate(64, 64); q.fillStyle = 'rgba(255,230,160,0.8)';
  for (let i = 0; i < 6; i++) { q.rotate(Math.PI / 3); q.beginPath(); q.moveTo(0, -3); q.lineTo(62, 0); q.lineTo(0, 3); q.fill(); }
  const glow = new THREE.CanvasTexture(s); glow.colorSpace = THREE.SRGBColorSpace;
  return { streak, glow };
}
function makeFlash(T, size) {
  const g = new THREE.Group(), mat = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false });
  const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0.42, 0, 0);
  const a = new THREE.Mesh(geo, mat(T.streak)), b = a.clone(); b.rotation.x = Math.PI / 2;
  for (const m of [a, b]) { m.scale.set(size * 1.6, size * 0.8, 1); g.add(m); }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, fog: false }));
  sp.scale.set(size * 1.5, size * 1.5, 1); sp.position.x = size * 0.18; g.add(sp);
  g.visible = false; return g;
}

// ------------------------------------------------------------------------------------------------------------- one gun
class GunRig {
  constructor(id, M, hand, fx, closed = false) {
    this.id = id; this.fx = fx; this.spec = SPEC[id];
    const model = this.model = consolidate(MODELS[id](M), mergeGeometries);
    this.parts = model.userData.parts; this.anchors = model.userData.anchors;
    const [gx, gy] = model.userData.grip;
    // hand -> palm (gun frame: barrel +z, up +y, left +x) -> kick (turns about the grip) -> holder (model cm to metres, muzzle +x to +z) -> model
    this.palm = new THREE.Group(); this.palm.rotation.x = Math.PI / 2; this.palm.position.set(...palmAt(id, model.userData.grip, closed)); this.palm.visible = false; hand.add(this.palm);
    this.kick = new THREE.Group(); this.palm.add(this.kick);
    this.holder = new THREE.Group(); this.holder.rotation.y = -Math.PI / 2; this.holder.scale.setScalar(0.01); this.holder.position.set(0, -gy * 0.01, -gx * 0.01);
    this.kick.add(this.holder); this.holder.add(model);
    model.updateMatrixWorld(true); this.syncInverse();
    this.rest = {}; for (const k in this.anchors) this.rest[k] = this.local(this.anchors[k], V());
    this.axis = V(...(model.userData.magAxis || [0, 1, 0])).normalize();
    this.pouch = V(...this.spec.pouch);
    this.flash = makeFlash(fx.flashT, this.spec.flash); this.anchors.muzzle.add(this.flash);
    this.sinceShot = 9; this.drawT = 9; this.flashT = 0; this.ejected = true; this.reloading = false; this.ev = new Set(); this.spin = 0; this.spinTo = 0;
    this.cantPitch = this.cantRoll = this.dip = 0; this.handM = V(); this.live = {};
    if (id === 'revolver') { // six rounds in the cylinder, visible from behind
      const { x, y } = model.userData.cylinder, inner = this.parts.spin.children[0]; this.rounds = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 2, round = fx.proto('revolver').clone();
        round.position.set(x - 0.65, y + Math.sin(a) * 1.3, Math.cos(a) * 1.3); inner.add(round); this.rounds.push(round);
      }
    }
    if (id === 'shotgun' || id === 'sniper' || id === 'revolver') { // the loose ammunition the left hand carries
      this.ammo = id === 'revolver' ? new THREE.Group() : fx.proto(id === 'shotgun' ? 'shotgun' : 'sniper').clone();
      if (id === 'revolver') for (let i = 0; i < 6; i++) { const c = fx.proto('revolver').clone(); c.position.set(0, Math.sin(i * 1.05) * 0.9, Math.cos(i * 1.05) * 0.9); this.ammo.add(c); }
      this.ammo.visible = false; model.add(this.ammo);
    }
  }
  /** Position of an object in the gun's own space (cm). */
  local(o, out) { return out.setFromMatrixPosition(o.matrixWorld).applyMatrix4(this._inv ??= new THREE.Matrix4()); }
  syncInverse() { this._inv ??= new THREE.Matrix4(); this._inv.copy(this.model.matrixWorld).invert(); }
  pos(name, x = 0, y = 0, z = 0) { const p = this.parts[name]; if (p) p.position.set(p.userData.rest.x + x, p.userData.rest.y + y, p.userData.rest.z + z); }
  rot(name, x = 0, y = 0, z = 0) { const p = this.parts[name]; if (p) p.rotation.set(x, y, z); }
  vis(name, v) { const p = this.parts[name]; if (p) p.visible = v; }
  resetParts() { for (const k in this.parts) { const p = this.parts[k]; p.position.copy(p.userData.rest); p.rotation.set(0, 0, 0); } }
  /** Run `fn` once when `cond` first holds during a reload. */
  once(name, cond, fn) { if (cond && !this.ev.has(name)) { this.ev.add(name); fn(); } }
  /** Tip the gun for a reload: `k` ramps up over w[0..1] and down over w[2..3]. */
  cant(u, pitch, roll, w = [0, 0.1, 0.9, 1]) { const k = ss(w[0], w[1], u) - ss(w[2], w[3], u); this.cantPitch = pitch * k; this.cantRoll = roll * k; }
  /** A point of the gun by anchor name (live: it follows moving parts), array or vector, in gun space. */
  at(key, out) {
    if (typeof key === 'string') return key === 'P' ? out.copy(this.pouch) : this.local(this.anchors[key], out);
    return key.isVector3 ? out.copy(key) : out.set(key[0], key[1], key[2]);
  }
  /** Where the hand is at progress u, going through keys [[u, point], ...] (points as in at()), each leg eased. */
  track(keys, u, out) {
    if (u <= keys[0][0]) return this.at(keys[0][1], out);
    for (let i = 1; i < keys.length; i++) {
      if (u <= keys[i][0]) {
        const a = this.at(keys[i - 1][1], V()), b = this.at(keys[i][1], V()), span = keys[i][0] - keys[i - 1][0];
        return out.copy(a).lerp(b, span > 1e-6 ? ss(keys[i - 1][0], keys[i][0], u) : 1);
      }
    }
    return this.at(keys[keys.length - 1][1], out);
  }
  startReload() { this.ev.clear(); for (const k in this.parts) this.parts[k].visible = true; }
  endReload() {
    this.ev.clear(); for (const k in this.parts) this.parts[k].visible = true;
    if (this.ammo) this.ammo.visible = false;
  }

  /** The gun was fired (called on the frame of the shot). */
  fired(st) {
    this.sinceShot = 0; this.flashT = 0.05; this.ejected = this.spec.eject === null; if (this.id === 'revolver') this.spinTo += Math.PI / 3;
    this.last = st.clip <= 0;
  }
  draw() { this.drawT = 0; this.sinceShot = 9; this.flashT = 0; this.ejected = true; }

  /** One frame: pose the parts, kick the gun, and put the left hand where it belongs. */
  step(dt, st, human) {
    const spec = this.spec, fx = this.fx, A = ANIM[this.id], reloading = st.reloadU >= 0;
    this.sinceShot += dt; this.drawT += dt; this.dt = dt;
    if (reloading && !this.reloading) this.startReload();
    if (!reloading && this.reloading) this.endReload();
    this.reloading = reloading;
    this.palm.visible = true; this.live.pending = null;
    this.resetParts();
    const lock = this.id === 'pistol' && (reloading ? st.reloadEmpty && st.reloadU < 0.9 : st.clip <= 0);
    A.fire(this, this.sinceShot, lock, st);
    // a case leaves the gun
    if (!this.ejected && this.sinceShot >= spec.eject) { this.ejected = true; fx.eject(this); }
    // the gun as a whole: recoil, draw, the tilt of a reload
    const r = this.sinceShot < 0.03 ? this.sinceShot / 0.03 : Math.exp(-(this.sinceShot - 0.03) * 13), d = 1 - ss(0, 0.4, this.drawT);
    this.cantPitch = this.cantRoll = this.dip = 0;
    this.palm.updateMatrixWorld(true);
    if (reloading) A.reload(this, st.reloadU, st);
    this.kick.rotation.set(spec.kick[0] * -r + 0.85 * d + this.cantPitch + this.dip, 0, this.cantRoll);
    this.kick.position.set(0, -0.06 * d, -spec.kick[1] * r);
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0;
    if (this.flash.visible) { this.flash.rotation.x = Math.random() * 6.28; this.flash.scale.setScalar(0.8 + Math.random() * 0.5); }
    // the left hand: on the forend or under the grip, or wherever the reload has sent it
    this.palm.updateMatrixWorld(true);
    this.syncInverse();
    if (this.live.pending) this.live.pending(); else this.local(this.anchors.support, this.handM);
    const w = human.w, weight = Math.max(spec.long ? w.hold : w.aim, reloading ? w.reload : 0);
    if (weight > 0.002) {
      const target = this.model.localToWorld(V().copy(this.handM)), elbow = V().setFromMatrixPosition(human.bones.LeftForearm.matrixWorld);
      target.addScaledVector(elbow.sub(target).normalize(), WRIST);
      reachHand(human, 1, target, POLE, weight);
    }
  }
}

// ------------------------------------------------------------------------------------------------------------- animations
/** The old magazine out, a fresh one from the belt, in, slapped home, and the action racked. c: the timeline (see each gun). */
function magReload(r, u, st, c) {
  const part = r.parts.mag, seat = r.rest.magGrab, axis = r.axis, fx = r.fx;
  r.cant(u, c.pitch, c.roll);
  const below = seat.clone().addScaledVector(axis, -c.lift);
  // the old magazine: rocked and pulled out, then dropped
  if (u < c.drop) { part.rotation.z = (c.rock || 0) * ss(c.out[0], c.out[1], u); part.position.copy(part.userData.rest).addScaledVector(axis, -(c.pull || 0) * ss(c.out[0], c.out[1], u)); }
  r.once('drop', u >= c.drop, () => { r.palm.updateMatrixWorld(true); fx.drop(part, r); part.visible = false; });
  let M = null;
  if (u >= c.grab) { // the new one: from the belt up to the well, hooked in and rocked home
    part.visible = true;
    let rock = 0;
    if (u < c.seat[0]) { M = r.pouch.clone().lerp(below, ss(c.grab, c.carry[1], u)); rock = c.rock || 0; }
    else { const t = ss(c.seat[0], c.seat[1], u); M = below.clone().lerp(seat, t); rock = (c.rock || 0) * (1 - t); }
    part.position.copy(part.userData.rest).add(M).sub(seat); part.rotation.z = rock;
  }
  r.dip = (c.slapDip ?? 0.05) * pulse(u, c.slap[0], c.slap[0] + 0.03, c.slap[1]);
  // the action
  const k = c.rack;
  if (k && (k.always || st.reloadEmpty)) {
    const [p0, p1] = k.pull; let off = k.lock && u < p0 ? k.lock : 0;
    if (u >= p0 && u < k.release) off = k.D * ss(p0, p1, u); else if (u >= k.release) off = k.D * (1 - ss(k.release, k.release + 0.035, u));
    r.pos(k.part, -off);
  }
  r.live.pending = () => {
    const H = r.handM;
    if (u >= c.grab && u < c.seat[1]) { H.copy(M); return; }
    const pre = [[0, 'support'], [c.grip[0], 'support'], [c.grip[1], 'magGrab'], [c.drop, 'magGrab'], [c.pouchT, 'P'], [c.grab, 'P']];
    const post = [[c.seat[1], seat], [c.slap[1], seat]];
    if (k && (k.always || st.reloadEmpty)) post.push([k.hand, k.name], [k.release, k.name], [k.back, 'support']); else post.push([1, 'support']);
    r.track(u < c.grab ? pre : post, u, H);
  };
}

const rackOf = (name, part, D, lock = 0, always = false) => ({ name, part, D, lock, always });

const ANIM = {
  pistol: {
    fire(r, t, lock) {
      const k = t < 0.03 ? t / 0.03 : t < 0.12 ? 1 - ss(0.03, 0.12, t) : 0;
      r.pos('slide', -(lock && t > 0.05 ? 2.4 : 2.6 * k));
      r.rot('hammer', 0, 0, 0.22 + 0.5 * k);
      r.rot('trigger', 0, 0, -0.32 * (1 - ss(0, 0.12, t)));
      r.rot('slideStop', 0, 0, lock ? 0.22 : 0);
    },
    reload(r, u, st) {
      const rk = rackOf('slideGrab', 'slide', 4.5, 2.4); Object.assign(rk, { hand: 0.78, pull: [0.82, 0.9], release: 0.9, back: 1 });
      magReload(r, u, st, { pitch: -0.4, roll: -0.42, grip: [0.04, 0.14], out: [0.1, 0.15], drop: 0.16, pouchT: 0.32, grab: 0.34, carry: [0.34, 0.56], seat: [0.56, 0.68], slap: [0.68, 0.76], lift: 11, rack: rk });
    },
  },
  smg: {
    fire(r, t) { r.rot('trigger', 0, 0, -0.3 * (t < 0.12 ? 1 : 0)); r.pos('mag', 0, -0.12 * Math.exp(-t * 30), 0); },
    reload(r, u, st) {
      const rk = rackOf('knobGrab', 'knob', 8, 0, true); Object.assign(rk, { hand: 0.84, pull: [0.86, 0.92], release: 0.92, back: 1 });
      magReload(r, u, st, { pitch: -0.3, roll: -0.25, grip: [0.04, 0.16], out: [0.16, 0.26], pull: 10, drop: 0.26, pouchT: 0.44, grab: 0.45, carry: [0.45, 0.66], seat: [0.66, 0.76], slap: [0.76, 0.82], lift: 14, rack: rk });
    },
  },
  rifle: {
    fire(r, t) {
      const k = t < 0.025 ? t / 0.025 : t < 0.1 ? 1 - ss(0.025, 0.1, t) : 0;
      r.pos('charge', -4.5 * k); r.rot('trigger', 0, 0, -0.3 * (t < 0.1 ? 1 : 0));
    },
    reload(r, u, st) {
      const rk = rackOf('chargeGrab', 'charge', 6, 0, true); Object.assign(rk, { hand: 0.86, pull: [0.88, 0.94], release: 0.94, back: 1 });
      magReload(r, u, st, { pitch: -0.3, roll: -0.3, grip: [0.05, 0.16], out: [0.16, 0.3], rock: 0.62, pull: 2, drop: 0.3, pouchT: 0.46, grab: 0.47, carry: [0.47, 0.64], seat: [0.64, 0.78], slap: [0.78, 0.84], lift: 8, rack: rk });
    },
  },
  revolver: {
    fire(r, t, lock, st) {
      const cock = ss(0.18, 0.46, t), fall = t < 0.04 ? 1 - t / 0.04 : 0;
      r.rot('hammer', 0, 0, 0.12 * fall + 0.75 * cock * (t > 0.04 ? 1 : 0) + (t > 0.46 ? 0 : 0));
      r.rot('trigger', 0, 0, -0.35 * (t < 0.15 ? 1 : 0));
      r.spin += (r.spinTo - r.spin) * (1 - Math.exp(-14 * r.dt)); r.rot('spin', r.spin, 0, 0);
      const n = Math.min(6, st.clip); r.rounds.forEach((m, i) => { m.visible = i < n; });
    },
    reload(r, u, st) {
      r.cant(u, -0.65, 0.5, [0, 0.12, 0.88, 1]);
      const open = ss(0.14, 0.3, u) - ss(0.76, 0.88, u);
      r.rot('crane', -1.9 * open, 0, 0);
      r.pos('ejector', -3 * pulse(u, 0.32, 0.36, 0.42));
      r.rot('spin', r.spin + 6.283 * ss(0.86, 1, u), 0, 0);
      r.once('dump', u >= 0.34, () => { r.palm.updateMatrixWorld(true); r.fx.dump(r, 6); });
      const n = u < 0.34 ? Math.min(6, st.clip) : Math.floor(6.99 * ss(0.62, 0.78, u));
      r.rounds.forEach((m, i) => { m.visible = i < n; });
      r.ammo.visible = u > 0.5 && u < 0.7;
      r.live.pending = () => {
        const keys = [[0, 'support'], [0.06, 'support'], [0.16, 'cylinderGrab'], [0.34, 'cylinderGrab'], [0.46, 'P'], [0.52, 'P'], [0.64, 'cylinderGrab'], [0.88, 'cylinderGrab'], [1, 'support']];
        r.track(keys, u, r.handM); r.ammo.position.copy(r.handM).add(V(0, 0, -1.5));
      };
    },
  },
  shotgun: {
    fire(r, t) {
      const back = ss(0.2, 0.36, t) - ss(0.44, 0.62, t); r.pos('pump', -11 * back);
      r.rot('trigger', 0, 0, -0.3 * (t < 0.15 ? 1 : 0));
    },
    reload(r, u, st) {
      r.cant(u, -0.35, 1.0, [0, 0.1, 0.9, 1]);
      const N = 4, t0 = 0.1, span = 0.19, keys = [[0, 'support'], [0.08, [9, -7, -5]]];
      let shell = false;
      for (let i = 0; i < N; i++) {
        const b = t0 + i * span;
        keys.push([b, [9, -7, -5]], [b + 0.07, 'P'], [b + 0.075, 'P'], [b + 0.145, [9, -6, -4]], [b + 0.175, [8.5, -4.6, -2.2]]);
        if (u > b + 0.07 && u < b + 0.175) shell = true;
      }
      const e = t0 + N * span; // the pump is racked at the end
      keys.push([e + 0.02, 'pumpGrab'], [e + 0.1, 'pumpGrab'], [1, 'support']);
      const rk = ss(e + 0.04, e + 0.075, u) - ss(e + 0.075, e + 0.095, u);
      r.pos('pump', -11 * rk);
      r.ammo.visible = shell;
      r.live.pending = () => { r.track(keys, u, r.handM); r.ammo.position.copy(r.handM).add(V(0.5, 1.3, 2.0)); };
      r.once('rack', u >= e + 0.05, () => r.fx.eject(r));
    },
  },
  sniper: {
    fire(r, t) {
      const lift = ss(0.28, 0.42, t) - ss(0.84, 0.97, t), slide = ss(0.42, 0.56, t) - ss(0.64, 0.78, t);
      r.rot('boltTurn', -1.5 * lift, 0, 0); r.pos('bolt', -9 * slide); r.rot('trigger', 0, 0, -0.3 * (t < 0.15 ? 1 : 0));
    },
    reload(r, u, st) {
      r.cant(u, -0.3, 0.25, [0, 0.1, 0.9, 1]);
      const lift = ss(0.06, 0.16, u) - ss(0.88, 0.96, u), slide = ss(0.16, 0.28, u) - ss(0.78, 0.88, u);
      r.rot('boltTurn', -1.5 * lift, 0, 0); r.pos('bolt', -9 * slide);
      r.once('case', u >= 0.26, () => r.fx.eject(r));
      const keys = [[0, 'support'], [0.28, 'support']]; let round = false;
      for (let i = 0; i < 3; i++) {
        const b = 0.3 + i * 0.14;
        keys.push([b, 'P'], [b + 0.01, 'P'], [b + 0.08, [4, 1.5, -4]], [b + 0.12, [3.2, 3.0, 0.4]]);
        if (u > b + 0.01 && u < b + 0.12) round = true;
      }
      keys.push([0.78, [4, 1.5, -4]], [0.96, 'support']);
      r.ammo.visible = round;
      r.live.pending = () => { r.track(keys, u, r.handM); r.ammo.position.copy(r.handM).add(V(1.5, 0.2, 0.9)); };
    },
  },
};

// ------------------------------------------------------------------------------------------------------------- guns for everybody else
let SHARED = null;
/** One set of weapon materials for the whole game. */
export const gunMats = () => (SHARED ??= gunMaterials());
const STATIC = {};
/**
 * The same detailed gun for people who never reload (police and soldiers): returns a group to hang on a hand bone, the gun held the way the player
 * holds it, standing still. All of them share one merged geometry per gun.
 */
export function staticGun(id, closed = false) {
  const M = gunMats();
  if (!STATIC[id]) {
    const model = consolidate(MODELS[id](M), mergeGeometries), grip = model.userData.grip;
    model.userData = {}; // (the parts and anchors are not needed, and cloning would copy them)
    STATIC[id] = { model, grip };
  }
  const { model, grip } = STATIC[id], palm = new THREE.Group(), holder = new THREE.Group();
  palm.rotation.x = Math.PI / 2; palm.position.set(...palmAt(id, grip, closed));
  holder.rotation.y = -Math.PI / 2; holder.scale.setScalar(0.01); holder.position.set(0, -grip[1] * 0.01, -grip[0] * 0.01);
  holder.add(model.clone(true)); palm.add(holder);
  return palm;
}

// ------------------------------------------------------------------------------------------------------------- the set of guns
export class WeaponRigs {
  constructor(g, human) {
    this.g = g; this.human = human; this.M = gunMats();
    const fx = this.fx = { flashT: flashTextures(), protos: {}, props: new Props(g.scene) };
    fx.proto = (kind) => (fx.protos[kind] ??= consolidate(cartridge(this.M, kind), mergeGeometries));
    fx.casing = (kind) => (fx.protos['c' + kind] ??= consolidate(casing(this.M, kind), mergeGeometries));
    fx.eject = (r) => this.eject(r);
    fx.drop = (part, r) => this.drop(part, r);
    fx.dump = (r, n) => this.dump(r, n);
    this.rigs = {};
    const hand = human.bones.RightHand;
    const closed = closedHands(human);
    for (const id of Object.keys(SPEC)) this.rigs[id] = new GunRig(id, this.M, hand, fx, closed);
    this.env = null;
  }
  /** Soft studio reflections on the metal (the game's scene has no environment map of its own). */
  setEnvironment() {
    if (this.env || !this.g.renderer) return;
    this.env = gunEnvironment(this.g.renderer);
    for (const m of new Set(Object.values(this.M))) if ('envMap' in m) { m.envMap = this.env; m.envMapIntensity = m.metalness > 0.5 ? 0.4 : 0.18; m.needsUpdate = true; }
  }
  fired(id, st) { this.rigs[id]?.fired(st); }
  draw(id) { this.rigs[id]?.draw(); }
  clear() { this.fx.props.clear(); }

  /** A spent case flies out of the ejection port. */
  eject(r, n = 1) {
    const q = r.model.getWorldQuaternion(new THREE.Quaternion()), a = r.anchors.eject, kind = r.spec.brass;
    if (kind === 'revolver' || !a) return;
    for (let i = 0; i < n; i++) {
      const o = this.fx.casing(kind).clone(); o.scale.setScalar(kind === 'shotgun' ? 0.013 : 0.016);
      a.getWorldPosition(o.position); o.quaternion.copy(q);
      const right = V(0, 0, 1).applyQuaternion(q), up = V(0, 1, 0).applyQuaternion(q), fwd = V(1, 0, 0).applyQuaternion(q);
      const v = right.multiplyScalar(1.5 + Math.random() * 0.9).addScaledVector(up, 1.1 + Math.random() * 0.8).addScaledVector(fwd, -0.15 - Math.random() * 0.5);
      this.fx.props.add(o, v, V((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 20, 25 + Math.random() * 30), { life: 5, bounce: 0.35, lie: Math.PI / 2, rad: 0.006 });
    }
  }
  /** The revolver's cylinder is emptied: the cases fall out of the muzzle-up gun. */
  dump(r, n) {
    const a = r.anchors.cylinderGrab, q = r.model.getWorldQuaternion(new THREE.Quaternion());
    for (let i = 0; i < n; i++) {
      const o = this.fx.casing('revolver').clone(); o.scale.setScalar(0.017); a.getWorldPosition(o.position); o.quaternion.copy(q);
      o.position.add(V((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.04));
      this.fx.props.add(o, V((Math.random() - 0.5) * 0.6, -0.4, (Math.random() - 0.5) * 0.6), V((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, 10 + Math.random() * 20), { life: 5, bounce: 0.35, lie: Math.PI / 2, rad: 0.006 });
    }
  }
  /** The old magazine (or drum) falls to the ground. */
  drop(part, r) {
    const o = part.clone(true); part.updateWorldMatrix(true, false);
    part.matrixWorld.decompose(o.position, o.quaternion, o.scale); o.visible = true;
    this.fx.props.add(o, V((Math.random() - 0.5) * 0.4, -0.3, (Math.random() - 0.5) * 0.4 - 0.2), V((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 6), { life: 6, bounce: 0.3, lie: Math.PI / 2, rad: r.id === 'smg' ? 0.03 : 0.012 });
  }

  /**
   * Once per frame, after the person has been posed. st: { index, id, clip, reloadU (0..1 while reloading, else -1), reloadEmpty }.
   */
  update(dt, st) {
    this.setEnvironment();
    this.fx.props.update(dt);
    for (const id in this.rigs) if (id !== st.id || !st.show) this.rigs[id].palm.visible = false;
    if (!st.show || !this.rigs[st.id]) return;
    this.human.group.updateMatrixWorld(true);
    this.rigs[st.id].step(dt, st, this.human);
  }
}
