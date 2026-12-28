// The guns in Calvin's hands: each weapon is a detailed model (gunmodels.js) with named moving parts, animated the way a shooter game does it.
//   - Firing: the slide, bolt, pump, hammer, trigger, charging handle and revolver cylinder really move; the case flies out of the ejection port and
//     bounces on the ground; the gun kicks up and back about the grip; a muzzle flash blooms.
//   - Reloading: a timed choreography per gun. The gun comes in to the chest, the LEFT hand is put on the gun by two-bone IK (humans.js reachHand):
//     it takes the old magazine out (which falls to the ground), goes to the belt for a fresh one, seats it, slaps it home and racks the action; the
//     Mauser is filled from above with a clip of ten; the shotgun takes shells one at a time; the bolt gun works its bolt.
//   - Carrying: pistols are held at the low ready, long guns across the body with the left hand under the forend.
// All hand paths are written in the gun's own space (centimetres), so they stay right however the gun is turned.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODELS, consolidate, cartridge, casing, gunEnvironment } from './gunmodels.js';
import { gunMaterials } from './guntex.js';
import { reachHand, STOCK_TWIST } from './humans.js';
import { ASSETS } from './people.js';
import { HERO_RIGS } from './herorig.js';
import { surface } from './fx.js';

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const pulse = (x, a, b, c) => ss(a, b, x) - ss(b, c, x);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const POLE = V(1, -0.7, -0.35);          // the left elbow points out, down and back
const WRIST = 0.062;                     // how far the wrist stays short of the palm's target
const POCKET = [0.04, -0.04, 0.09];      // the pocket of the right shoulder from the shoulder joint, along the chest (x left, y up, z forward; m)
const POCKET_AIM = [0.035, 0.05, 0.07];  // aimed, the butt goes up to the top of the shoulder so that the sights come up to the eye
const POCKET_RELOAD = [0.045, -0.092, 0.08]; // reloading, the butt drops in to the front of the shoulder, so the tilt of the gun does not lift the right hand and elbow
const R_POLE = V(-1, -0.9, -0.15);       // the right elbow, a gun in the shoulder: out and down
const BOLT_LEAN = 0.6;                     // working a bolt, how far the hand tips up (radians) so as not to fold at the wrist (aiming; less with the gun held low)
const BOLT_POLE = V(-0.6, -1, 0.1);        // and working a bolt: well down, so that in first person the forearm stays out of the eye
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _e = new THREE.Euler();
const _pr = V();
const _at = V(), _box = new THREE.Box3(), _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4();

// Where the gun sits in the hand. People modelled in Blender have their fingers closed round the grip (handgrip.js), so the grip goes through the
// fist: the front strap of each grip (x in the gun's frame, cm) is where the fingers wrap, which fixes how far down the hand the gun goes.
// The built people (anatomy.js) keep the old open-hand placement.
const FRONT = { pistol: 5.05, revolver: 2.05, smg: 19.37, shotgun: 0.0, rifle: 21.02, sniper: -1.05 }; // (a model can give its own: userData.front)
/** Where the right hand's closed fingers curl round, from the wrist (m, hand frame): handgrip.js; a hero's own hand says its own (herobones.js grip). */
const RIGHT_C = [0.018, -0.075, -0.014];
/**
 * The palm group's position in the hand bone: where the gun's grip point is held. `closed`: a hand with the fingers closed (a Blender person;
 * a hero's grip centres, { L, R }, for a hand of its own size). The grip's front strap sits 1.5 cm down the curl from its centre.
 */
const palmAt = (id, grip, closed, front = FRONT[id]) => {
  if (!closed) return [0, -0.06, 0.03];
  const c = closed.R || RIGHT_C;
  return [c[0], c[1] - 0.015 + 0.01 * (front - grip[0]), c[2]];
};
/** Is this person one of the Blender models (the ones whose hands close)? A hero answers with where its hands close (herorig.js). */
export const closedHands = (human) => HERO_RIGS[human.look]?.grip || !!ASSETS[human.look];

// What each gun does. kick: muzzle rise (radians) and push back (metres); eject: seconds after the shot that the case leaves (null: it stays in the gun).
// spring: the kick is a spring and damper instead of a fixed curve (shots in a burst stack into a climb that the spring holds, the gun shivers
// and settles): w is its stiffness (rad/s), z the damping ratio; jitter throws the muzzle a little sideways at random.
const SPEC = {
  pistol:   { long: false, kick: [0.14, 0.032], eject: 0.02, brass: 'acp32', flash: 9, pouch: [-6, -40, -26] },
  revolver: { long: false, kick: [0.22, 0.04], eject: null, brass: 'revolver', flash: 13, pouch: [-6, -40, -26] },
  mauser:   { long: false, kick: [0.17, 0.034], eject: 0.02, brass: 'mauser', flash: 12, pouch: [-6, -40, -26] },   // (in the revolver's place: a model says itself that it is of another kind, userData.kind)
  smg:      { long: true, kick: [0.05, 0.018], eject: 0.02, brass: 'pistol', flash: 12, pouch: [-8, -42, -26], spring: { w: 34, z: 0.66, wb: 44, zb: 0.8, jitter: 0.28 } },
  shotgun:  { long: true, kick: [0.26, 0.07], eject: 0.36, brass: 'shotgun', flash: 20, pouch: [-8, -42, -26] },
  rifle:    { long: true, kick: [0.07, 0.028], eject: 0.018, brass: 'rifle', flash: 15, pouch: [-8, -42, -26], spring: { w: 30, z: 0.68, wb: 42, zb: 0.8, jitter: 0.3 } },
  sniper:   { long: true, kick: [0.1, 0.05], eject: 0.55, brass: 'sniper', flash: 18, pouch: [-8, -42, -26] },
};

// ------------------------------------------------------------------------------------------------------------- smooth motion
/** Hermite blend of a, b (numbers) with slopes ma, mb over a span: no corners where legs meet. */
const herm = (a, b, ma, mb, s, span) => { const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * span * ma + (-2 * s3 + 3 * s2) * b + (s3 - s2) * span * mb; };
const easeIn = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x; };
const easeOut = (x) => { x = Math.min(1, Math.max(0, x)); return 1 - (1 - x) ** 3; };
const easeInOut = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (x * 6 - 15) + 10); }; // smootherstep: also no jerk at the ends
/** A quick knock that dies away smoothly: 0 before `at`, up to 1 over `rise`, back to 0 over `fall`. */
const knock = (u, at, rise, fall) => (u < at ? 0 : u < at + rise ? easeOut((u - at) / rise) : 1 - easeInOut((u - at - rise) / fall));
/** The blow (rad/s) that makes a spring of stiffness w (rad/s) and damping ratio z (< 1) swing out to exactly 1 at its peak. */
function peakImpulse(w, z) { const wd = w * Math.sqrt(1 - z * z), tp = Math.atan2(wd, z * w) / wd; return wd / (Math.exp(-z * w * tp) * Math.sin(wd * tp)); }
/**
 * Numbers keyed over u, [[u, v0, v1, ...], ...], passed through smoothly (Catmull-Rom slopes, flat at the first and last key and where a value holds).
 * Writes the values into `out` (an array) and returns it.
 */
function keyed(keys, u, out) {
  const n = keys.length, w = keys[0].length - 1;
  if (u <= keys[0][0]) { for (let k = 0; k < w; k++) out[k] = keys[0][k + 1]; return out; }
  if (u >= keys[n - 1][0]) { for (let k = 0; k < w; k++) out[k] = keys[n - 1][k + 1]; return out; }
  let i = 0; while (u > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], p = keys[i - 1], q = keys[i + 2], span = b[0] - a[0], s = (u - a[0]) / span;
  for (let k = 1; k <= w; k++) {
    const slope = (x, y, z) => (!x || !z || x[k] === y[k] || y[k] === z[k] || (y[k] - x[k]) * (z[k] - y[k]) < 0 ? 0 : (z[k] - x[k]) / (z[0] - x[0]));
    out[k - 1] = herm(a[k], b[k], slope(p, a, b), slope(a, b, q), s, span);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------- things that fall
/** Spent cases, dropped magazines and shells: thrown, tumbling, bouncing and then lying on the ground until they are cleared. */
class Props {
  constructor(scene) { this.scene = scene; this.list = []; this.onLand = null; }   // (onLand(what, at): a thing with a sound of its own, `snd`, comes down for the first time)
  /** A thing comes to rest on its broad side, whatever its shape: its box (turned straight) gives the thin way through it, the long way and its middle. */
  add(obj, v, w, { life = 6, bounce = 0.32, snd = null } = {}) {
    const p = obj.position.clone(), q = obj.quaternion.clone(); obj.position.set(0, 0, 0); obj.quaternion.identity();
    _box.setFromObject(obj, true); obj.position.copy(p); obj.quaternion.copy(q);
    const size = _box.getSize(V()).toArray(), thin = size.indexOf(Math.min(...size)); let long = (thin + 1) % 3; if (size[(thin + 2) % 3] > size[long]) long = (thin + 2) % 3;
    this.scene.add(obj);
    this.list.push({ obj, v, w, life, bounce, snd, half: size[thin] / 2, mid: _box.getCenter(V()), thin: V().setComponent(thin, 1), long: V().setComponent(long, 1), rest: false });
    if (this.list.length > 48) this.remove(this.list[0]);
  }
  remove(p) { this.scene.remove(p.obj); this.list.splice(this.list.indexOf(p), 1); }
  clear() { for (const p of [...this.list]) this.remove(p); }
  /** Lays it down flat, along the slope of the ground, pointing the way it did (in the air its middle is at `at`). */
  lay(p, at) {
    const q = p.obj.quaternion, h = surface.y(at.x, at.z), rise = (x, z) => { const a = surface.y(at.x + x, at.z + z) - h, b = h - surface.y(at.x - x, at.z - z); return (Math.abs(a) < Math.abs(b) ? a : b) / 0.2; };
    const up = V(-rise(0.2, 0), 1, -rise(0, 0.2)).normalize();   // (the gentler of the two sides: a kerb or the edge of a bridge beside it is no slope)
    const l = p.long.clone().applyQuaternion(q).projectOnPlane(up); if (l.lengthSq() < 1e-4) l.set(1, 0, 0).projectOnPlane(up); l.normalize();
    const n = up.clone().multiplyScalar(p.thin.clone().applyQuaternion(q).y < 0 ? -1 : 1);
    q.setFromRotationMatrix(_m0.makeBasis(l, n, l.clone().cross(n)).multiply(_m1.makeBasis(p.long, p.thin, p.long.clone().cross(p.thin)).transpose()));
    p.obj.position.copy(at).sub(_pr.copy(p.mid).applyQuaternion(q));
  }
  update(dt) {
    for (const p of [...this.list]) {
      p.life -= dt;
      if (p.life <= 0) { this.remove(p); continue; }
      if (p.rest) continue;
      p.v.y -= 9.8 * dt;
      const o = p.obj, at = _at.copy(p.mid).applyQuaternion(o.quaternion).add(o.position), { x, y, z } = at;   // (the middle of it)
      at.addScaledVector(p.v, dt);
      let floor = surface.y(at.x, at.z) + p.half;   // (the road, the pavement or the open land under it)
      if (y < floor - 0.05) { at.x = x; at.z = z; p.v.x *= -0.3; p.v.z *= -0.3; floor = surface.y(x, z) + p.half; }   // (against the side of a kerb: back off it)
      o.rotateX(p.w.x * dt); o.rotateY(p.w.y * dt); o.rotateZ(p.w.z * dt);
      if (at.y < floor) {
        at.y = floor; if (p.snd) { this.onLand?.(p.snd, at); p.snd = null; }
        if (Math.abs(p.v.y) < 0.9) { p.rest = true; this.lay(p, at); continue; }   // (it stops)
        p.v.y *= -p.bounce; p.v.x *= 0.55; p.v.z *= 0.55; p.w.multiplyScalar(0.6);
      }
      o.position.copy(at).sub(_pr.copy(p.mid).applyQuaternion(o.quaternion));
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
  const g = new THREE.Group(), mat = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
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
    this.id = id; this.fx = fx;
    const model = this.model = consolidate(MODELS[id](M), mergeGeometries), kind = this.kind = model.userData.kind || id; this.spec = SPEC[kind];
    this.parts = model.userData.parts; this.anchors = model.userData.anchors;
    const [gx, gy] = model.userData.grip;
    // hand -> palm (gun frame: barrel +z, up +y, left +x) -> kick (turns about the grip) -> holder (model cm to metres, muzzle +x to +z) -> model
    this.palm = new THREE.Group(); this.palm.rotation.x = Math.PI / 2; this.palm.position.set(...palmAt(id, model.userData.grip, closed, model.userData.front)); this.palm.visible = false; hand.add(this.palm);
    this.palm0 = this.palm.position.clone(); this.tune = { p: closed ? [...(model.userData.handAt || [0, 0, 0])] : [0, 0, 0], rake: model.userData.rake ?? 0 }; this.holdK = 0; this.holdLast = null; // (tune: shifts of the gun in the hand, cm, and how far it leans in it)
    this.kick = new THREE.Group(); this.palm.add(this.kick);
    this.holder = new THREE.Group(); this.holder.rotation.y = -Math.PI / 2; this.holder.scale.setScalar(0.01); this.holder.position.set(0, -gy * 0.01, -gx * 0.01);
    this.kick.add(this.holder); this.holder.add(model);
    model.updateMatrixWorld(true); this.syncInverse();
    this.rest = {}; for (const k in this.anchors) this.rest[k] = this.local(this.anchors[k], V());
    this.axis = V(...(model.userData.magAxis || [0, 1, 0])).normalize();
    this.pouch = V(...(model.userData.pouch || this.spec.pouch)); // the magazine pouch on the belt (gun cm; a model can give its own)
    this.flash = makeFlash(fx.flashT, this.spec.flash); this.anchors.muzzle.add(this.flash);
    this.sinceShot = 9; this.drawT = 9; this.flashT = 0; this.ejected = true; this.reloading = false; this.ev = new Set(); this.spin = 0; this.spinTo = 0;
    this.cantPitch = this.cantRoll = this.dip = 0; this.handM = V(); this.live = {};
    this.rk = { a: 0, va: 0, y: 0, vy: 0, r: 0, vr: 0, b: 0, vb: 0 }; // the spring kick (spec.spring): rise, yaw, roll (radians) and push back (metres)
    if (kind === 'revolver') { // six rounds in the cylinder, visible from behind
      const { x, y } = model.userData.cylinder, inner = this.parts.spin.children[0]; this.rounds = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 2, round = fx.proto('revolver').clone();
        round.position.set(x - 0.65, y + Math.sin(a) * 1.3, Math.cos(a) * 1.3); inner.add(round); this.rounds.push(round);
      }
    }
    if (model.userData.clip) { this.ammo = model.userData.clip(); this.ammo.visible = false; model.add(this.ammo); }   // (a clip of rounds)
    if (id === 'shotgun' || id === 'sniper' || kind === 'revolver') { // the loose ammunition the left hand carries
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
  /**
   * Like track(), but the hand flows through the keys instead of stopping at each: it slows to rest only where a key repeats (it holds something,
   * following it if it moves) and at the two ends. The speed at each key is that of the parabola through it and its neighbours.
   */
  path(keys, u, out) {
    const n = keys.length;
    if (u <= keys[0][0]) return this.at(keys[0][1], out);
    if (u >= keys[n - 1][0]) return this.at(keys[n - 1][1], out);
    let i = 0; while (u > keys[i + 1][0]) i++;
    const P = (j) => this.at(keys[j][1], V()), t = (j) => keys[j][0], same = (j, k) => keys[j][1] === keys[k][1];
    const slope = (j) => {
      if (j <= 0 || j >= n - 1 || same(j - 1, j) || same(j, j + 1)) return V();
      const h0 = t(j) - t(j - 1), h1 = t(j + 1) - t(j); if (h0 < 1e-6 || h1 < 1e-6) return V();
      const p = P(j - 1), c = P(j), q = P(j + 1);
      return c.clone().sub(p).multiplyScalar(h1 / (h0 * (h0 + h1))).add(q.sub(c).multiplyScalar(h0 / (h1 * (h0 + h1))));
    };
    const a = P(i), b = P(i + 1), span = t(i + 1) - t(i), s = span > 1e-6 ? (u - t(i)) / span : 1, ma = slope(i), mb = slope(i + 1);
    return out.set(herm(a.x, b.x, ma.x, mb.x, s, span), herm(a.y, b.y, ma.y, mb.y, s, span), herm(a.z, b.z, ma.z, mb.z, s, span));
  }
  /** Where the gun sits in the hand: moved by tune.p (cm, in the hand's frame), leaning tune.rake about the grip. */
  placePalm() { const t = this.tune, o = this.palm0; this.palm.position.set(o.x + t.p[0] * 0.01, o.y + t.p[1] * 0.01, o.z + t.p[2] * 0.01); this.palm.rotation.set(Math.PI / 2 + t.rake, 0, 0); }
  /**
   * The right hand leaves the grip to work the bolt (a gun whose userData.action says so: `hand`): it goes to the knob (anchor boltGrab) by IK and
   * rides with it, k 0..1 of the way, turning a little as the handle lifts; the gun stays where the shoulder and the left hand hold it.
   */
  workBolt(human, k) {
    const hand = human.bones.RightHand, palm = this.palm; human.group.updateMatrixWorld(true);
    const gun = palm.matrixWorld.clone(), wrist = V().setFromMatrixPosition(hand.matrixWorld), turn = hand.getWorldQuaternion(new THREE.Quaternion());
    const along = V(1, 0, 0).applyQuaternion(this.model.getWorldQuaternion(_qa)); turn.premultiply(_qb.setFromAxisAngle(along, this.parts.boltTurn.rotation.x * 0.45 * k)).multiply(_qb.setFromAxisAngle(AXIS_X, -BOLT_LEAN * (0.4 + 0.6 * human.w.aim) * k)); // (and the fingers lift in line with the forearm, which comes up from below: the wrist stays straight)
    const c = V(...(HERO_RIGS[human.look]?.grip.R || RIGHT_C)).applyQuaternion(turn);
    reachHand(human, -1, wrist.lerp(this.anchors.boltGrab.getWorldPosition(V()).sub(c), k), (this.model.userData.elbow ? V(...this.model.userData.elbow) : R_POLE.clone()).lerp(BOLT_POLE, k), 1);
    human.group.updateMatrixWorld(true);
    hand.quaternion.copy(hand.parent.getWorldQuaternion(_qa).invert().multiply(turn)); hand.updateMatrixWorld(true);
    gun.premultiply(new THREE.Matrix4().copy(hand.matrixWorld).invert()).decompose(palm.position, palm.quaternion, V()); // (it hangs on the hand's bone: held still in the world)
    human.group.updateMatrixWorld(true);
  }
  /**
   * A gun with a true-length stock (the AK: userData.butt) goes into the shoulder: the right arm is bent by IK so that the butt sits in the pocket
   * of the right shoulder, and the hand keeps its turn in the world, so the gun keeps the direction the animation gave it (carried at the low
   * ready, aimed, brought in for a reload). A reload's cant turns the hand too (about the grip), so the butt stays in the shoulder while the gun
   * tilts; the kick and the draw ride on top. weight 0 leaves the arm as animated.
   */
  shoulder(human, weight, st) {
    this.shouldered = false; this.placePalm();
    const { butt, reloadAt, reloadSeated } = this.model.userData; if (butt ? human.seated && reloadSeated : reloadAt) this.toChest(human);
    if (!butt || weight < 0.002) return;
    this.shouldered = true;
    this.kick.rotation.set(0, 0, 0); this.kick.position.set(0, 0, 0); this.palm.updateMatrixWorld(true);
    const A = ANIM[this.kind]; CANT[0] = CANT[1] = 0;
    if (st.reloadU >= 0 && A.cant) A.cant(this, st.reloadU, st, CANT);
    const up = this.model.userData.carry, w = human.w; if (up) CANT[0] -= (up[0] + up[1] * w.crouch + up[2] * w.run) * (1 - w.aim) * (1 - w.reload);
    toShoulder(human, this.model.localToWorld(V(butt[0], butt[1], 0)), weight, this.palm.quaternion, CANT, this.tune.rake, this.model.userData.elbow);
    const belt = this.model.userData.belt; if (belt && st.reloadU >= 0) this.pouch.copy(this.model.worldToLocal(human.bones.Hips.localToWorld(V(...belt)))); // (a pouch that stays on his belt)
  }
  /**
   * A pistol that says where it is reloaded (userData.reloadAt: the right wrist from the middle between the shoulders, along the chest: x left, y up,
   * z forward; m) is brought in there by IK, the hand keeping its turn, so that the left hand can really reach the magazine; and the fresh magazine
   * comes from a pouch that stays on his belt (userData.belt: from the hips, m) however the gun is held.  A long pistol has a place of its own for a man in a
   * seat (userData.reloadSeated), or his arm would go through the steering wheel; so has the Tommy gun, whose butt is not in the shoulder there: the left
   * hand could not reach its drum.
   */
  toChest(human) {
    const k = human.w.reload, U = this.model.userData, B = human.bones; if (k < 0.002) return;
    const hand = B.RightHand, turn = hand.getWorldQuaternion(new THREE.Quaternion());
    const to = V(...(human.seated && U.reloadSeated || U.reloadAt)).applyQuaternion(B.Chest.getWorldQuaternion(_qa)).add(V().setFromMatrixPosition(B.RightUpperArm.matrixWorld).add(V().setFromMatrixPosition(B.LeftUpperArm.matrixWorld)).multiplyScalar(0.5));
    reachHand(human, -1, to, R_POLE, k);
    human.group.updateMatrixWorld(true);
    hand.quaternion.copy(hand.parent.getWorldQuaternion(_qa).invert().multiply(turn));
    human.group.updateMatrixWorld(true);
    if (U.belt) this.pouch.copy(this.model.worldToLocal(B.Hips.localToWorld(V(...U.belt))));
  }
  /** The spring kick: integrate it over dt (in small steps, so it is the same at any frame rate). */
  spring(dt) {
    const S = this.spec.spring, k = this.rk, n = Math.min(40, Math.max(1, Math.ceil(dt * 240))), h = dt / n;
    const w2 = S.w * S.w, c = 2 * S.z * S.w, wb2 = S.wb * S.wb, cb = 2 * S.zb * S.wb;
    for (let i = 0; i < n; i++) {
      k.va -= (w2 * k.a + c * k.va) * h; k.a += k.va * h;
      k.vy -= (w2 * k.y + c * k.vy) * h; k.y += k.vy * h;
      k.vr -= (w2 * k.r + c * k.vr) * h; k.r += k.vr * h;
      k.vb -= (wb2 * k.b + cb * k.vb) * h; k.b += k.vb * h;
    }
  }
  startReload() { this.ev.clear(); for (const k in this.parts) this.parts[k].visible = true; }
  endReload() {
    this.ev.clear(); for (const k in this.parts) this.parts[k].visible = true;
    if (this.ammo) this.ammo.visible = false;
  }

  /** The gun was fired (called on the frame of the shot). */
  fired(st) {
    this.sinceShot = 0; this.flashT = 0.05; this.ejected = this.spec.eject === null; if (this.kind === 'revolver') this.spinTo += Math.PI / 3;
    this.last = st.clip <= 0;
    const S = this.spec.spring;
    if (S) { // a blow to the spring, sized so that one shot peaks at spec.kick; each round a little different, and a little to the side
      const k = this.rk, [ja, jb] = this.kickJ ??= [peakImpulse(S.w, S.z), peakImpulse(S.wb, S.zb)], J = this.spec.kick[0] * ja;
      k.va += J * (0.88 + Math.random() * 0.24); k.vb += this.spec.kick[1] * jb;
      k.vy += J * S.jitter * (Math.random() - 0.5); k.vr += J * S.jitter * 1.4 * (Math.random() - 0.5);
    }
  }
  draw() { this.drawT = 0; this.sinceShot = 9; this.flashT = 0; this.ejected = true; Object.keys(this.rk).forEach((key) => { this.rk[key] = 0; }); }

  /** One frame: pose the parts, kick the gun, and put the left hand where it belongs. */
  step(dt, st, human) {
    const spec = this.spec, fx = this.fx, A = ANIM[this.kind], reloading = st.reloadU >= 0;
    this.sinceShot += dt; this.drawT += dt; this.dt = dt;
    if (reloading && !this.reloading) this.startReload();
    if (!reloading && this.reloading) this.endReload();
    this.reloading = reloading;
    this.palm.visible = true; this.live.pending = null; this.live.hold = undefined; this.live.work = 0;
    this.resetParts();
    const lock = (this.kind === 'pistol' || this.kind === 'mauser') && (reloading ? st.reloadEmpty && st.reloadU < 0.9 : st.clip <= 0);
    A.fire(this, this.sinceShot, lock, st);
    // a case leaves the gun
    if (!this.ejected && this.sinceShot >= spec.eject) { this.ejected = true; fx.eject(this); }
    // the gun as a whole: recoil, draw, the tilt of a reload
    const r = this.sinceShot < 0.03 ? this.sinceShot / 0.03 : Math.exp(-(this.sinceShot - 0.03) * 13), d = 1 - ss(0, 0.4, this.drawT);
    this.cantPitch = this.cantRoll = this.dip = 0;
    this.palm.updateMatrixWorld(true);
    if (reloading) A.reload(this, st.reloadU, st);
    if (reloading && A.cant && !this.shouldered && A.cant(this, st.reloadU, st, CANT)) { this.cantPitch = CANT[0]; this.cantRoll = CANT[1]; } // (shouldered: in the hand)
    if (spec.spring) {
      this.spring(dt); const k = this.rk;
      this.kick.rotation.set(-k.a + 0.85 * d + this.cantPitch + this.dip, k.y, this.cantRoll + k.r);
      this.kick.position.set(0, -0.06 * d, -k.b);
    } else {
      this.kick.rotation.set(spec.kick[0] * -r + 0.85 * d + this.cantPitch + this.dip, 0, this.cantRoll);
      this.kick.position.set(0, -0.06 * d, -spec.kick[1] * r);
    }
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0;
    if (this.flash.visible) { this.flash.rotation.x = Math.random() * 6.28; this.flash.scale.setScalar(0.8 + Math.random() * 0.5); }
    // the left hand: on the forend or under the grip, or wherever the reload has sent it
    this.palm.updateMatrixWorld(true);
    this.syncInverse();
    if (this.live.pending) this.live.pending(); else this.local(this.anchors.support, this.handM);
    const w = human.w, weight = Math.max(spec.long ? w.hold : w.aim, reloading ? w.reload : 0);
    if (weight > 0.002) {
      // the way the fingers close on what the hand holds now (a model's userData.hold: support, mag, knob ...); none: the hand stays as animated
      const name = this.live.hold === undefined ? (reloading ? null : 'support') : this.live.hold, hs = name && this.model.userData.hold?.[name];
      this.holdK += ((hs ? 1 : 0) - this.holdK) * (1 - Math.exp(-dt * 16));
      const spec2 = hs || this.holdLast;
      leftHand(human, this.model, this.handM, spec2, this.holdK, weight, spec2?.at ? this.anchors[spec2.at] : this.model);
      if (hs) this.holdLast = hs;
    }
    if (this.live.work > 0.002 && this.shouldered && this.model.userData.action?.hand) this.workBolt(human, this.live.work * w.long * w.hold);
  }
}

// ------------------------------------------------------------------------------------------------------------- the left hand's grip
// A hold says how the fingers close on what the left hand has: f, the way the fingers first point, n, the way the palm faces (both in the gun's
// frame), d, where the hand sits from where its curl is centred (cm, in the hand's own frame). The curl's axis (the grip it wraps) goes through
// the anchor; the fingers go round it. Without a hold the hand is only put on the point, as animated.
const AXIS_X = V(1, 0, 0), AXIS_Z = V(0, 0, 1), _hs = new THREE.Quaternion();
const HAND_C = V(-0.018, -0.075, -0.014);   // where the left hand's fingers curl round, from the wrist (m, hand frame): see handgrip.js
const _hm = new THREE.Matrix4(), _hx = V(), _hy = V(), _hz = V(), _hq = new THREE.Quaternion(), _hr = new THREE.Quaternion(), _ht = new THREE.Quaternion(), _hu = new THREE.Quaternion();
const FORE_SHARE = 0.55;                    // how much of the hand's turn about the forearm the forearm itself takes
/** The turn of a left hand (hand frame -> gun frame) whose fingers point along f and whose palm faces n: fingers are -y, the palm normal -x, the thumb +z. */
function holdQuat(f, n, out) {
  _hy.copy(f).normalize().negate(); _hx.copy(n).normalize().negate(); _hz.crossVectors(_hx, _hy);
  return out.setFromRotationMatrix(_hm.makeBasis(_hx, _hy, _hz));
}
/** The left hand on the point `at` (gun cm) of `model`; hold: a spec as above or null; k how far it is held (0..1); weight how far the arm is put there. */
function leftHand(human, model, at, hold, k, weight, frame = model) {
  const B = human.bones, anchor = model.localToWorld(V().copy(at)), elbow = V().setFromMatrixPosition(B.LeftForearm.matrixWorld);
  const curl = HERO_RIGS[human.look] ? V(...HERO_RIGS[human.look].grip.L) : HAND_C;   // (a hero's hand is its own size)
  const target = anchor.clone().addScaledVector(elbow.sub(anchor).normalize(), WRIST);   // (as animated: the wrist stops short of the point)
  let held = false;
  if (hold && k > 0.002) {
    held = true;
    holdQuat(V(...hold.f), V(...hold.n), _hq);
    if (hold.spin) _hq.multiply(_hs.setFromAxisAngle(AXIS_Z, hold.spin));  // (turned about the knuckle line, round the grip)
    if (hold.tilt) _hq.multiply(_hs.setFromAxisAngle(AXIS_X, hold.tilt));  // (leant along the fingers, to follow a slanted grip)
    _hr.copy(frame.getWorldQuaternion(_hs)).multiply(_hq);                  // (a hold on a moving part, a magazine rocking home, turns with it)
    const c = curl.clone().add(V(...(hold.d || [0, 0, 0])).multiplyScalar(0.01)).applyQuaternion(_hr);
    target.lerp(anchor.sub(c), k);
  }
  reachHand(human, 1, target, POLE, weight);
  if (held) {
    human.group.updateMatrixWorld(true);
    const hand = B.LeftHand, fore = B.LeftForearm, f = k * weight, wantNow = () => hand.parent.getWorldQuaternion(_hq).invert().multiply(_hr);
    // the turn of the hand about the length of the forearm is shared with the forearm (its roll, as the radius does), so that it is not all wrung out at the wrist
    const w0 = wantNow(); _ht.set(0, w0.y, 0, w0.w);
    if (_ht.lengthSq() > 1e-8) {
      _ht.normalize(); if (_ht.w < 0) _ht.set(-_ht.x, -_ht.y, -_ht.z, -_ht.w);
      fore.quaternion.multiply(_hu.identity().slerp(_ht, FORE_SHARE * f));
      human.group.updateMatrixWorld(true);
    }
    hand.quaternion.slerp(wantNow(), f);
    human.group.updateMatrixWorld(true);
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

// The AK-47's reload (u is 0..1 over the reload). Moments: the hand is on the magazine, the old one falls, the new one is taken from the belt, its
// lug goes into the well, it clicks home; then (empty) the charging handle is pulled, held and let go.
const AKR = { grip: 0.12, press: 0.17, drop: 0.29, pouch: 0.43, grab: 0.47, hook: 0.62, lug: 0.66, seat: 0.76, leave: 0.8, pull: [0.88, 0.915], release: 0.94 };
const AK_ROCK = 0.36;                    // radians the magazine tips forward on its front lug to come off and to go on
// [u, pitch (muzzle up < 0), roll]: canted to the left hand for the magazine; for the charging handle rolled over so its right side comes up
const AK_CANT = {
  empty: [[0, 0, 0], [0.12, -0.2, -0.3], [0.3, -0.26, -0.36], [0.47, -0.17, -0.27], [0.62, -0.24, -0.34], [0.77, -0.22, -0.33], [0.86, -0.12, -0.62], [0.94, -0.1, -0.58], [1, 0, 0]],
  tac: [[0, 0, 0], [0.12, -0.2, -0.3], [0.3, -0.26, -0.36], [0.47, -0.17, -0.27], [0.62, -0.24, -0.34], [0.77, -0.22, -0.33], [1, 0, 0]],
};
// where the left hand passes on its way (gun space, cm): out from the handguard to the magazine; down to the belt; up from the belt with the new
// magazine; over the top of the receiver to the charging handle; and back round under the handguard
const AKP = { out: [28, -6, -8], down: [4, -27, -19], up: [2, -24, -14], over: [21, 8, 1.5], round: [29, 2, -7], back: [27, -5, -7] };
const CANT = [0, 0];
/**
 * The AK-47's magazine change, done the way soldiers are taught it (and timed after the reload that came with the model): the left hand leaves the
 * handguard for the magazine, the thumb presses the paddle behind it, the magazine is rocked forward off its front lug, drawn out and let fall; a
 * fresh one comes from the belt already tipped forward, its lug is hooked into the front of the well and it is rocked back until the catch clicks.
 * An empty gun is then cocked: the hand goes over the top to the charging handle, pulls it right back and lets it fly home. With rounds left that
 * is not needed and the hand goes straight back to the handguard. The hand flows along splines and only slows where it takes hold of something.
 */
function akReload(r, u, st) {
  const part = r.parts.mag, pivot = part.userData.rest, axis = r.axis, empty = st.reloadEmpty, D = r.model.userData.carrier || 6;
  // (the gun's cant is ANIM.rifle.cant, put into the hand by GunRig.shoulder)
  // small knocks of the gun: the paddle pressed, the magazine slapped home, the carrier slamming forward
  r.dip = -0.015 * knock(u, AKR.press, 0.01, 0.05) + 0.045 * knock(u, AKR.seat, 0.012, 0.08) + (empty ? 0.03 * knock(u, AKR.release + 0.012, 0.008, 0.06) : 0);
  // where the magazine's grab point is when it is tipped by `rock` about its lug and moved `off` cm along the well (gun space)
  const grabAt = (rock, off, out) => out.copy(r.rest.magGrab).sub(pivot).applyAxisAngle(Z_AXIS, rock).add(pivot).addScaledVector(axis, off);
  let rock = 0, off = 0, carry = null;
  if (u < AKR.drop) { // the old magazine: tipped forward off its lug, then drawn down out of the well
    rock = AK_ROCK * easeInOut((u - AKR.press) / 0.08); off = -5 * easeIn((u - 0.21) / 0.08);
  }
  r.once('drop', u >= AKR.drop, () => { r.palm.updateMatrixWorld(true); r.fx.drop(part, r); part.visible = false; });
  if (u >= AKR.grab) {
    part.visible = true;
    if (u < AKR.hook) { // in the hand, tipped, from the belt up to just under the well
      rock = AK_ROCK;
      const hookGrab = grabAt(AK_ROCK, -2.5, V());
      carry = r.path([[AKR.grab, 'P'], [0.55, AKP.up], [AKR.hook, hookGrab]], u, V());
      off = null; // (placed from the hand, below)
      part.position.copy(carry).sub(grabAt(AK_ROCK, 0, V())).add(pivot);
    } else { // the lug goes up into the well, then the magazine is rocked back until it clicks (it speeds up into the click)
      off = -2.5 * (1 - easeInOut((u - AKR.hook) / (AKR.lug - AKR.hook)));
      rock = AK_ROCK * (1 - easeIn((u - AKR.lug) / (AKR.seat - AKR.lug)));
    }
  }
  if (off !== null) part.position.copy(pivot).addScaledVector(axis, off);
  part.rotation.z = rock;
  // the charging handle (only when the gun ran dry): eased back by hand, held, then let go and driven home by the spring in a few hundredths
  if (empty) {
    const [p0, p1] = AKR.pull, c = u < AKR.release ? easeInOut((u - p0) / (p1 - p0)) : 1 - easeIn((u - AKR.release) / 0.012);
    r.pos('charge', -D * c);
  }
  // how the left hand's fingers close: round the handguard, round the magazine (taken from the left, the fingers forward), hooked over the handle
  r.live.hold = u < 0.04 ? 'support' : u < AKR.grip - 0.03 ? null : u < AKR.drop + 0.02 ? 'mag' : u < AKR.grab - 0.04 ? null : u < AKR.leave ? 'mag'
    : !empty ? (u < 0.88 ? null : 'support') : u < 0.845 ? null : u < AKR.release + 0.015 ? 'charge' : u < 0.96 ? null : 'support';
  // the left hand
  r.live.pending = () => {
    const H = r.handM;
    if (u < AKR.grab) return r.path([[0, 'support'], [0.025, 'support'], [0.075, AKP.out], [AKR.grip, 'magGrab'], [AKR.drop, 'magGrab'], [0.37, AKP.down], [AKR.pouch, 'P'], [AKR.grab, 'P']], u, H);
    if (carry) return H.copy(carry);
    if (u < AKR.leave) return r.at('magGrab', H);
    if (!empty) return r.path([[AKR.leave, 'magGrab'], [0.87, AKP.back], [0.95, 'support'], [1, 'support']], u, H);
    const back = r.rest.chargeGrab.clone(); back.x -= D; // where the handle is when it is right back
    return r.path([[AKR.leave, 'magGrab'], [0.845, AKP.over], [0.875, 'chargeGrab'], [AKR.pull[1] + 0.003, 'chargeGrab'], [AKR.release, back], [0.955, back], [0.98, AKP.round], [1, 'support']], u, H);
  };
}
const Z_AXIS = V(0, 0, 1);

// The Tommy gun's drum change (u is 0..1 over the reload). Moments: the left hand leaves the front grip for the drum, the catch is pressed, the old
// drum slides out of the well to the left and falls, the hand goes to the belt, takes a fresh one, brings it up beside the well, slides it home, slaps it; an
// empty gun is then cocked: the hand goes over the top to the knob, draws it back, lets it fly.
const KNOB_RUN = 7;                         // how far the bolt (and the knob) runs when firing, cm
const TR = { grip: 0.07, press: 0.16, out: [0.19, 0.29], drop: 0.29, pouch: 0.42, grab: 0.46, hook: 0.62, seat: [0.64, 0.76], slap: 0.79, leave: 0.84, over: 0.87, pull: [0.9, 0.935], release: 0.945 };
const TOM_CANT = {
  empty: [[0, 0, 0], [0.12, -0.16, -0.18], [0.3, -0.26, -0.26], [0.46, -0.18, -0.2], [0.64, -0.24, -0.26], [0.78, -0.2, -0.22], [0.87, -0.14, -0.42], [0.95, -0.1, -0.4], [1, 0, 0]],
  tac: [[0, 0, 0], [0.12, -0.16, -0.18], [0.3, -0.26, -0.26], [0.46, -0.18, -0.2], [0.64, -0.24, -0.26], [0.78, -0.2, -0.22], [0.9, -0.08, -0.1], [1, 0, 0]],
};
// where the left hand passes (gun space, cm): off the grip and in to the drum; down to the belt; up from the belt with the new drum; over the receiver
// to the knob; back round to the front grip
const TP = { in: [35, -16, -12], down: [21, -29, -19], up: [23, -27, -21], over: [33, 9, 2.5], round: [41, -3, -8] };
const DRUM_ROCK = 0.16;                     // the new drum is carried tipped a little in its own plane and is straight before its neck meets the well (rad)
const DRUM_OUT = 10;                        // how far the old one is drawn out to the left before it is let go: its neck clear of the receiver (cm)
function tommyReload(r, u, st) {
  const part = r.parts.mag, pivot = part.userData.rest, axis = r.axis, empty = st.reloadEmpty, D = 9, lift = 15;
  r.dip = -0.012 * knock(u, TR.press, 0.01, 0.05) + 0.05 * knock(u, TR.seat[1], 0.012, 0.08) + 0.02 * knock(u, TR.slap, 0.01, 0.05) + (empty ? 0.03 * knock(u, TR.release + 0.01, 0.008, 0.06) : 0);
  const grabAt = (rock, off, out) => out.copy(r.rest.magGrab).sub(pivot).applyAxisAngle(AXIS_X, rock).add(pivot).addScaledVector(axis, off);
  let rock = 0, off = 0, carry = null;
  if (u < TR.grab) off = -DRUM_OUT * easeIn((u - TR.out[0]) / (TR.out[1] - TR.out[0])); // the old drum slides out of the well to the left
  r.once('drop', u >= TR.drop, () => { r.palm.updateMatrixWorld(true); r.fx.drop(part, r); part.visible = false; });
  if (u >= TR.grab) {
    part.visible = true;
    if (u < TR.hook) { // in the hand, tipped, from the belt up to just left of the well
      rock = DRUM_ROCK;
      carry = r.path([[TR.grab, 'P'], [0.54, TP.up], [TR.hook, grabAt(DRUM_ROCK, -lift, V())]], u, V());
      off = null;
      part.position.copy(carry).sub(grabAt(DRUM_ROCK, 0, V())).add(pivot);
    } else { // straightened, and across into the well (slowing into the stop)
      const t = easeInOut((u - TR.hook) / (TR.seat[1] - TR.hook));
      off = -lift * (1 - t); rock = DRUM_ROCK * (1 - easeInOut((u - TR.hook) / 0.06));
    }
  }
  if (off !== null) part.position.copy(pivot).addScaledVector(axis, off);
  part.rotation.x = rock;
  if (empty) { // the knob: eased back by hand, held, let go and driven home by the spring
    const [p0, p1] = TR.pull, c = u < TR.release ? easeInOut((u - p0) / (p1 - p0)) : 1 - easeIn((u - TR.release) / 0.014);
    r.pos('knob', -D * c);
  }
  // the left hand: the way its fingers close, and where it goes
  r.live.hold = u < TR.grip ? 'support' : u < TR.pouch - 0.02 ? 'mag' : u < TR.grab ? null : u < TR.leave ? 'mag' : !empty ? (u < 0.88 ? null : 'support') : u < TR.over ? null : u < TR.release + 0.02 ? 'knob' : u < 0.95 ? null : 'support';
  r.live.pending = () => {
    const H = r.handM;
    if (u < TR.grab) return r.path([[0, 'support'], [0.03, 'support'], [TR.grip, TP.in], [TR.press, 'magGrab'], [TR.drop, 'magGrab'], [0.36, TP.down], [TR.pouch, 'P'], [TR.grab, 'P']], u, H);
    if (carry) return H.copy(carry);
    if (u < TR.leave) return r.at('magGrab', H);
    if (!empty) return r.path([[TR.leave, 'magGrab'], [0.9, TP.round], [0.95, 'support'], [1, 'support']], u, H);
    const back = r.rest.knobGrab.clone(); back.x -= D; back.y += 1.2; // (where the hand ends, a little above the knob's rest: it lets go of it there)
    return r.path([[TR.leave, 'magGrab'], [TR.over, TP.over], [TR.over + 0.02, 'knobGrab'], [TR.pull[1] + 0.003, 'knobGrab'], [TR.release, back], [0.96, back], [0.98, TP.round], [1, 'support']], u, H);
  };
}

// How far the pistol's parts move (a model can give its own: userData.action): cm the slide runs when fired, is held open on an empty magazine and is drawn
// by hand; radians of the hammer at rest (cocked) and pushed down by the slide, and of the trigger.
const PISTOL_ACTION = { run: 2.6, lock: 2.4, rack: 4.5, rest: 0.22, cock: 0.5, pull: 0.32 };
const pistolAction = (r) => r.model.userData.action || PISTOL_ACTION;
// The bolt rifle (a model can give its own: userData.action): cm its bolt runs, radians the handle lifts; in the gun's space (cm) where the left hand
// presses a round into the open action, where it comes in from, and where the round lies from the hand; hand: the right hand works the bolt.
const BOLT_ACTION = { run: 9, lift: 1.5, load: [3.2, 3.0, 0.4], over: [4, 1.5, -4], round: [1.5, 0.2, 0.9] };
const boltAction = (r) => r.model.userData.action || BOLT_ACTION;
const KAR_CANT = [[0, 0, 0], [0.12, -0.3, -0.25], [0.3, -0.45, -0.35], [0.74, -0.45, -0.35], [0.88, -0.25, -0.2], [1, 0, 0]];   // [u, pitch (muzzle up < 0), roll]
// The Mauser's reload (u is 0..1 over the reload; timed with the sound in audio.js). An empty gun waits with its bolt back; with rounds left the left hand
// draws it back first. Then the hand goes to the belt for a clip, stands it in the action, presses the rounds down into the magazine, and pulls the empty
// strip out: that lets the bolt fly shut. The strip is thrown away.
const MR = { bolt: 0.09, back: 0.17, pouch: 0.32, grab: 0.34, over: 0.45, set: 0.51, press: [0.54, 0.7], take: 0.755, out: 0.8, toss: 0.84 };
const MAU_CANT = [[0, 0, 0], [0.12, 0.05, -0.3], [0.32, 0.1, -0.2], [0.5, 0.2, -0.42], [0.78, 0.2, -0.42], [0.9, 0.05, -0.15], [1, 0, 0]];   // [u, pitch (muzzle up < 0), roll]
/**
 * The Remington 31's action, k 0 (shut) .. 1 (the pump right back): the pump moves a little before the bolt comes along, and the bolt sinks as it unlocks.
 * shell: the one in the action, which rides on the face of the bolt: 0 down on the lifter .. 1 up in line with the barrel; -1: none.
 */
function pumpAction(r, k, shell) {
  const A = r.model.userData.action, back = A.run * Math.min(1, Math.max(0, (k * A.pump - A.slack) / (A.pump - A.slack)));
  r.pos('pump', -A.pump * k); r.pos('bolt', -back, -A.sink * Math.min(1, back / 1.5));
  r.vis('round', shell >= 0 && back > 0.3);
  r.pos('round', -back, -3.4 * (1 - Math.max(0, shell)));
}
// The Remington's reload (u is 0..1 over the reload; timed with the sound in audio.js): the gun is rolled over so that the loading port underneath comes up
// to the left hand, which takes a handful of shells from the belt and thumbs them in one after the other (each home at `in`). After the last shot he first
// throws the hull out (the pump stroke of the shot itself, fire()), and at the end pumps a shell into the chamber.
const RR = {
  tac: { go: 0.02, pouch: 0.12, grab: 0.14, in: [0.29, 0.47, 0.65, 0.83], hand: 0.93 },
  empty: { go: 0.25, pouch: 0.32, grab: 0.335, in: [0.47, 0.585, 0.7, 0.815], hand: 0.875, back: 0.92, shut: 0.965 },
};
const REM_CANT = {   // [u, pitch (muzzle up < 0), roll]
  tac: [[0, 0, 0], [0.13, -0.12, 0.35], [0.27, -0.2, 0.55], [0.84, -0.2, 0.55], [0.93, -0.06, 0.1], [1, 0, 0]],
  empty: [[0, 0, 0], [0.25, -0.05, 0.05], [0.34, -0.12, 0.35], [0.46, -0.2, 0.55], [0.82, -0.2, 0.55], [0.89, -0.1, 0.12], [0.96, -0.06, 0.05], [1, 0, 0]],
};
function remingtonReload(r, u, st) {
  const A = r.model.userData.action, empty = st.reloadEmpty, R = empty ? RR.empty : RR.tac, port = V(...A.port), over = V(...A.over), tube = V(...A.tube), last = R.in[3], gap = 0.4 * (R.in[1] - R.in[0]);
  // which shell is on its way, and how far: up to the port in the hand (h), then under the thumb past the lifter and forward into the tube (p)
  let n = 0; while (n < 3 && u > R.in[n] + 0.02) n++;
  const at = R.in[n], from = n ? R.in[n - 1] + gap : R.grab, h = easeInOut((u - from) / (at - 0.045 - from)), p = easeInOut((u - at + 0.045) / 0.045);
  r.ammo.visible = u >= from && u < at;
  if (r.ammo.visible) { r.ammo.position.copy(port).lerp(tube, p); if (h < 1) r.ammo.position.set(0, 0, 0); }
  r.ammo.rotation.set(0, 0, 0.25 * (1 - p));
  r.rot('lifter', 0, 0, A.lift * knock(u, at - 0.05, 0.03, 0.05));
  r.dip = -0.02 * R.in.reduce((s, x) => s + knock(u, x - 0.012, 0.01, 0.05), 0) + (empty ? 0.04 * knock(u, R.shut - 0.01, 0.01, 0.04) : 0);
  // the pump
  if (empty && u > R.hand) pumpAction(r, easeInOut((u - R.hand - 0.005) / (R.back - R.hand - 0.005)) - easeInOut((u - R.back) / (R.shut - R.back)), u < R.back ? -1 : 1);
  // the left hand
  r.live.hold = u < R.go ? 'support' : u > R.grab - 0.02 && u < last + 0.005 ? 'shell' : u > R.hand - 0.02 ? 'support' : null;
  r.live.pending = () => {
    const H = r.handM, below = V(0, -0.9, 0), pin = port.clone().add(below), thumb = port.clone().add(V(2.2, -0.7, 0)), keys = [[0, 'support'], [R.go, 'support'], [R.pouch, 'P'], [R.grab, 'P']];
    R.in.forEach((x, i) => { if (i) keys.push([R.in[i - 1] + gap, over]); keys.push([x - 0.045, pin], [x - 0.04, pin], [x, thumb]); });
    keys.push([R.hand, 'support'], [1, 'support']);
    r.path(keys, u, H);
    if (r.ammo.visible && h < 1) r.ammo.position.copy(H).sub(below);   // (in the hand)
  };
}
const ANIM = {
  mauser: {
    fire(r, t, lock, st) {
      // the hammer falls and the bolt, thrown back at once, cocks it again; the bolt stays back on an empty magazine
      const A = r.model.userData.action, back = t < 0.02 ? easeOut(t / 0.02) : t < 0.035 || lock ? 1 : 1 - easeIn((t - 0.035) / 0.06), off = A.run * back;
      r.pos('bolt', -off); r.vis('round', off > 0.8 && st.clip > 0);
      r.rot('hammer', 0, 0, -A.fall * (t < 0.014 ? 1 - t / 0.014 : 0));
      r.rot('trigger', 0, 0, -A.pull * (1 - ss(0, 0.14, t)));
    },
    cant(r, u, st, out) { keyed(MAU_CANT, u, out); return true; },
    reload(r, u, st) {
      const run = r.model.userData.action.run, empty = st.reloadEmpty, clip = r.ammo, { strip, rounds, pitch } = clip.userData, n = Math.min(rounds.length, Math.max(1, rounds.length - st.clip));
      const open = u >= MR.out ? 1 - easeIn((u - MR.out) / 0.012) : empty ? 1 : easeInOut((u - MR.bolt - 0.01) / (MR.back - MR.bolt - 0.01));
      r.pos('bolt', -run * open);
      r.dip = 0.03 * knock(u, MR.set - 0.01, 0.012, 0.05) + 0.02 * knock(u, MR.press[1], 0.01, 0.05) - 0.035 * knock(u, MR.out + 0.008, 0.008, 0.06);
      // the clip: from the belt, over the action, down into its guides; the rounds go down out of it one after the other
      const port = r.rest.port, over = V(port.x, port.y + 5, port.z - 1.5), pushed = n * easeInOut((u - MR.press[0]) / (MR.press[1] - MR.press[0])), top = (k) => V(port.x - 0.3, port.y + Math.max(1.0, k * pitch + 0.3), port.z - 0.4);
      const grip = V(0, n * pitch * 0.72, -0.6);                                                       // where on the clip the hand has it
      clip.visible = u >= MR.grab && u < MR.toss; let hand = null;
      if (clip.visible) {
        if (u < MR.set) hand = r.path([[MR.grab, 'P'], [MR.over, over.clone().add(grip)], [MR.set, port.clone().add(grip)]], u, V());
        clip.position.copy(hand ? hand.clone().sub(grip) : port);
        if (u >= MR.take) clip.position.y = port.y + 9 * easeIn((u - MR.take) / (MR.toss - MR.take));
        clip.rotation.set(0, 0, -0.5 * (1 - easeInOut((u - MR.grab) / (MR.over - MR.grab))));
        rounds.forEach((m, i) => { const k = i - pushed; m.position.y = Math.max(0, k) * pitch; m.visible = i < n && k > -0.35; });
      }
      r.vis('round', open > 0.4 && (u >= MR.press[0] + 0.02 || st.clip > 0));
      r.once('toss', u >= MR.toss, () => r.fx.toss(strip, clip));
      r.live.hold = !empty && u > MR.bolt - 0.03 && u < MR.back + 0.01 ? 'bolt' : u > MR.grab - 0.02 && u < MR.toss ? 'clip' : null;
      r.live.pending = () => {
        const H = r.handM;
        if (hand) return H.copy(hand);
        if (u < MR.grab) return r.path(empty ? [[0, 'support'], [0.05, 'support'], [MR.pouch - 0.02, 'P'], [MR.grab, 'P']] : [[0, 'support'], [0.02, 'support'], [MR.bolt, 'boltGrab'], [MR.back, 'boltGrab'], [MR.pouch, 'P'], [MR.grab, 'P']], u, H);
        if (u < MR.press[0]) return H.copy(port).add(grip).lerp(top(n), easeInOut((u - MR.set) / (MR.press[0] - MR.set)));   // up to the last round
        if (u < MR.press[1]) return H.copy(top(n - pushed));                                                                  // the thumb presses them down
        const hold = V(port.x - 1.5, port.y + 6.5, port.z - 0.6);                                                             // then the strip itself, and out with it
        if (u < MR.take) return H.copy(top(0)).lerp(hold, easeInOut((u - MR.press[1]) / (MR.take - MR.press[1])));
        if (u < MR.toss) return H.copy(hold).add(V(0, clip.position.y - port.y, 0));
        return r.path([[MR.toss, hold.clone().add(V(0, 9, 0))], [0.9, [8, 1, -9]], [1, 'support']], u, H);
      };
    },
  },
  pistol: {
    fire(r, t, lock) {
      const k = t < 0.03 ? t / 0.03 : t < 0.12 ? 1 - ss(0.03, 0.12, t) : 0, A = pistolAction(r), held = lock && t > 0.05;
      r.pos('slide', -(held ? A.lock : A.run * k));
      r.rot('hammer', 0, 0, A.rest + A.cock * (held ? 1 : k));
      r.rot('trigger', 0, 0, -A.pull * (1 - ss(0, 0.12, t)));
      r.rot('slideStop', 0, 0, lock ? 0.22 : 0);
    },
    reload(r, u, st) {
      const A = pistolAction(r), rk = rackOf('slideGrab', 'slide', A.rack, A.lock); Object.assign(rk, { hand: 0.78, pull: [0.82, 0.9], release: 0.9, back: 1 });
      magReload(r, u, st, { pitch: A.tip?.[0] ?? -0.4, roll: A.tip?.[1] ?? -0.42, grip: [0.04, 0.14], out: [0.1, 0.15], drop: 0.16, pouchT: 0.32, grab: 0.34, carry: [0.34, 0.56], seat: [0.56, 0.68], slap: [0.68, 0.76], lift: 11, rack: rk });
      r.live.hold = u > 0.3 && u < 0.7 ? 'mag' : null;   // (if the model says how the hand holds its magazine)
    },
  },
  smg: {
    fire(r, t) {
      // the bolt, with the cocking knob on it: thrown back in 18 ms, a moment at the back, driven home by its spring (the whole cycle fits inside the
      // 85 ms between rounds); the trigger stays back through a burst; the drum shivers with each round
      const back = t < 0.018 ? easeOut(t / 0.018) : t < 0.03 ? 1 : 1 - easeIn((t - 0.03) / 0.055);
      r.pos('knob', -KNOB_RUN * back);
      r.rot('trigger', 0, 0, -0.3 * (1 - easeInOut((t - 0.1) / 0.06)));
      r.pos('mag', 0, -0.1 * Math.exp(-t * 28), 0);
    },
    reload(r, u, st) {
      if (r.model.userData.butt) return tommyReload(r, u, st);
      const rk = rackOf('knobGrab', 'knob', 8, 0, true); Object.assign(rk, { hand: 0.84, pull: [0.86, 0.92], release: 0.92, back: 1 });
      magReload(r, u, st, { pitch: -0.3, roll: -0.25, grip: [0.04, 0.16], out: [0.16, 0.26], pull: 10, drop: 0.26, pouchT: 0.44, grab: 0.45, carry: [0.45, 0.66], seat: [0.66, 0.76], slap: [0.76, 0.82], lift: 14, rack: rk });
    },
    // the scanned Tommy gun (with its stock, in the shoulder) tips like the AK: the butt stays where it is while the hand turns the gun about the grip
    cant(r, u, st, out) { if (!r.model.userData.butt) return false; keyed(st.reloadEmpty ? TOM_CANT.empty : TOM_CANT.tac, u, out); return true; },
  },
  rifle: {
    fire(r, t) {
      // the bolt carrier: thrown back by the gas in 16 ms, a moment against the back of the receiver, then driven home by its spring, gathering
      // speed as it goes (the whole cycle fits inside the 0.1 s between rounds at 600 a minute); the trigger stays back through a burst
      const back = t < 0.016 ? easeOut(t / 0.016) : t < 0.028 ? 1 : 1 - easeIn((t - 0.028) / 0.058);
      r.pos('charge', -(r.model.userData.carrier || 6) * back);
      r.rot('trigger', 0, 0, -0.3 * (1 - easeInOut((t - 0.13) / 0.08)));
    },
    // the scanned AK (with its stock) has its own magazine change; the built one, if the scan could not be loaded, the plain one
    reload(r, u, st) {
      if (r.model.userData.butt) return akReload(r, u, st);
      const rk = rackOf('chargeGrab', 'charge', 6, 0, true); Object.assign(rk, { hand: 0.86, pull: [0.88, 0.94], release: 0.94, back: 1 });
      magReload(r, u, st, { pitch: -0.3, roll: -0.3, grip: [0.05, 0.16], out: [0.16, 0.3], rock: 0.62, pull: 2, drop: 0.3, pouchT: 0.46, grab: 0.47, carry: [0.47, 0.64], seat: [0.64, 0.78], slap: [0.78, 0.84], lift: 8, rack: rk });
    },
    cant(r, u, st, out) { if (!r.model.userData.butt) return false; keyed(st.reloadEmpty ? AK_CANT.empty : AK_CANT.tac, u, out); return true; },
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
    fire(r, t, lock, st) {
      const A = r.model.userData.action;
      if (A) { // the Remington 31: the pump is drawn back (the bolt comes along, the hull on its face, and it flies out) and pushed forward again (the next shell goes in)
        const k = ss(0.2, 0.36, t) - ss(0.44, 0.62, t); pumpAction(r, k, t < 0.36 ? 1 : st.clip > 0 ? ss(0.36, 0.44, t) : -1);
        r.rot('trigger', 0, 0, -0.3 * (1 - ss(0.1, 0.2, t)));
        return;
      }
      const back = ss(0.2, 0.36, t) - ss(0.44, 0.62, t); r.pos('pump', -11 * back);
      r.rot('trigger', 0, 0, -0.3 * (t < 0.15 ? 1 : 0));
    },
    cant(r, u, st, out) { if (!r.model.userData.butt) return false; keyed(st.reloadEmpty ? REM_CANT.empty : REM_CANT.tac, u, out); return true; },
    reload(r, u, st) {
      if (r.model.userData.action) return remingtonReload(r, u, st);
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
    fire(r, t, lock, st) {
      const A = boltAction(r);
      r.vis('rounds', st.clip > 0);
      const lift = ss(0.28, 0.42, t) - ss(0.84, 0.97, t), slide = ss(0.42, 0.56, t) - ss(0.64, 0.78, t);
      r.rot('boltTurn', -A.lift * lift, 0, 0); r.pos('bolt', -A.run * slide); r.rot('trigger', 0, 0, -0.3 * (t < 0.15 ? 1 : 0));
      r.live.work = ss(0.13, 0.28, t) - ss(0.95, 1.09, t);                        // the right hand is on the knob meanwhile
    },
    // the Kar98k (with its stock, in the shoulder) tips like the AK, its open action turned to the left hand; the butt stays where it is
    cant(r, u, st, out) { if (!r.model.userData.butt) return false; keyed(KAR_CANT, u, out); return true; },
    reload(r, u, st) {
      const A = boltAction(r), over = A.over, load = A.load;
      if (!r.model.userData.butt) r.cant(u, -0.3, 0.25, [0, 0.1, 0.9, 1]);
      const lift = ss(0.06, 0.16, u) - ss(0.88, 0.96, u), slide = ss(0.16, 0.28, u) - ss(0.78, 0.88, u);
      r.rot('boltTurn', -A.lift * lift, 0, 0); r.pos('bolt', -A.run * slide);
      r.vis('rounds', u >= 0.42 || (u < 0.9 && st.clip > 0));
      r.once('case', u >= 0.26, () => { if (r.sinceShot > 1.2) r.fx.eject(r); });   // (straight after a shot its case is already on its way: step)
      r.live.work = ss(0, 0.06, u) - ss(0.27, 0.34, u) + ss(0.71, 0.78, u) - ss(0.95, 1, u);   // the right hand draws the bolt back, holds the gun, and shuts the bolt again
      r.live.hold = u < 0.24 || u > 0.8 ? 'support' : u > 0.3 && u < 0.74 ? 'round' : null;
      // the left hand: once to the pouch on the belt for a handful of rounds, then they are pressed into the open action one by one (timed with the sound)
      const keys = [[0, 'support'], [0.25, 'support'], [0.325, 'P'], [0.335, 'P'], [0.39, over], [0.42, load]]; let round = u > 0.335 && u < 0.42;
      for (let i = 1; i < 3; i++) {
        const b = 0.42 + i * 0.14;
        keys.push([b - 0.125, load], [b - 0.07, over], [b, load]);
        if (u > b - 0.07 && u < b) round = true;
      }
      keys.push([0.72, load], [0.83, 'support']);
      r.ammo.visible = round;
      r.live.pending = () => { r.track(keys, u, r.handM); r.ammo.position.copy(r.handM).add(V(...A.round)); };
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
  const key = closed ? id : id + ':open';   // (the built people's simple hands may hold it at another height: userData.gripOpen)
  if (!STATIC[key]) {
    const built = MODELS[id](M), { butt, front, rake, hold } = built.userData, grip = (!closed && built.userData.gripOpen) || built.userData.grip, s = built.userData.anchors?.support, twist = built.userData.twist ?? 1;
    built.updateMatrixWorld(true); const support = butt && s ? s.getWorldPosition(V()).toArray() : null; // (where the left hand goes, in gun cm)
    const model = consolidate(built, mergeGeometries);
    model.userData = {}; // (the parts and anchors are not needed, and cloning would copy them)
    STATIC[key] = { model, grip, butt, support, front, twist, rake: rake || 0, hold: hold?.support || null, at: built.userData.handAt || [0, 0, 0] };
  }
  const { model, grip, butt, support, front, twist, rake, hold, at } = STATIC[key], palm = new THREE.Group(), holder = new THREE.Group();
  palm.rotation.x = Math.PI / 2 + rake; palm.position.set(...palmAt(id, grip, closed, front).map((v, i) => v + (closed ? at[i] * 0.01 : 0)));
  holder.rotation.y = -Math.PI / 2; holder.scale.setScalar(0.01); holder.position.set(0, -grip[1] * 0.01, -grip[0] * 0.01);
  holder.add(model.clone(true)); palm.add(holder);
  if (butt) Object.assign(palm.userData, { butt, support, rake, hold, twist });
  return palm;
}
/**
 * A soldier's rifle (staticGun) into his shoulder, as the player's is (GunRig.shoulder), and his left hand onto the handguard: call after
 * human.update.
 */
export function shoulderGun(human, palm) {
  const { butt, support, rake, hold } = palm.userData, w = human.w, weight = w.long * w.hold * (1 - w.down);
  if (!butt || !palm.visible || weight < 0.002) return;
  human.group.updateMatrixWorld(true);
  const model = palm.children[0].children[0];
  toShoulder(human, model.localToWorld(V(butt[0], butt[1], 0)), weight, null, null, rake || 0);
  if (!support) return;
  leftHand(human, model, V(...support), hold, 1, weight);
  human.group.updateMatrixWorld(true);
}

/**
 * The right arm bent by IK so that the butt of a gun (world point `butt`, where it is now) goes into the pocket of the right shoulder, the hand
 * keeping its turn in the world less the bladed chest's (humans.js), so the gun points where the arms' pose would have it with the chest square.
 * `cant` ([pitch, roll], as the kick would turn the gun in the palm, whose turn in the hand is palmQ) is put into the hand too, about the grip.
 * `rake`: the gun sits turned that much about the grip in the hand (palm.rotation.x), to follow the slant of its pistol grip: the hand is turned back by it.
 */
function toShoulder(human, butt, weight, palmQ = null, cant = null, rake = 0, elbow = null) {
  const B = human.bones, hand = B.RightHand, w = human.w;
  const off = butt.sub(V().setFromMatrixPosition(hand.matrixWorld)); // hand -> butt
  const pocket = V(...POCKET).lerp(V(...POCKET_AIM), w.aim).lerp(_pr.set(...POCKET_RELOAD), w.reload * (1 - w.aim)).applyQuaternion(B.Chest.getWorldQuaternion(_qa)).add(V().setFromMatrixPosition(B.RightUpperArm.matrixWorld));
  const blade = STOCK_TWIST * w.stock * w.twist * w.long * w.hold, up = V(0, 1, 0).applyQuaternion(human.group.getWorldQuaternion(_qa));
  const now = hand.getWorldQuaternion(new THREE.Quaternion()), turn = now.clone().premultiply(_qb.setFromAxisAngle(up, -blade));
  if (rake) turn.multiply(_qb.setFromAxisAngle(AXIS_X, -rake));
  // hand' = hand . palm . cant . palm^-1
  if (cant && (cant[0] || cant[1])) turn.multiply(_qb.copy(palmQ)).multiply(_qc.setFromEuler(_e.set(cant[0], 0, cant[1]))).multiply(_qb.invert());
  off.applyQuaternion(_qc.copy(turn).multiply(now.invert())); // where the butt is from the hand once the hand has that turn
  reachHand(human, -1, pocket.sub(off), elbow ? _pr.set(...elbow) : R_POLE, weight);
  hand.quaternion.copy(hand.parent.getWorldQuaternion(_qa).invert().multiply(turn));
  human.group.updateMatrixWorld(true);
}

// ------------------------------------------------------------------------------------------------------------- the machete
/**
 * The machete in the fist: the handle goes through the curl of the fingers, the blade comes out on the thumb's side, the edge the way the knuckles
 * point. With the arm hanging it points ahead and a little down; with the forearm raised it stands up out of the hand. TILT: how far the blade
 * leans from square to the forearm towards the way the arm points (radians).
 */
const TILT = 0.42;
class BladeRig {
  constructor(M, hand, closed) {
    const model = this.model = consolidate(MODELS.machete(M), mergeGeometries), [gx, gy] = model.userData.grip, s = Math.sin(TILT), c = Math.cos(TILT);
    this.palm = new THREE.Group(); this.palm.position.set(...((closed && closed.R) || RIGHT_C)); this.palm.visible = false; hand.add(this.palm);
    this.lift = new THREE.Group(); this.palm.add(this.lift);          // (the draw: it swings up out of the belt)
    const holder = new THREE.Group(), m = new THREE.Matrix4().makeBasis(V(0, -s, c), V(0, c, s), V(-1, 0, 0)); // the blade, its spine, its side in the hand
    holder.quaternion.setFromRotationMatrix(m); holder.scale.setScalar(0.01);
    holder.position.set(gx, gy, 0).multiplyScalar(-0.01).applyQuaternion(holder.quaternion);
    holder.add(model); this.lift.add(holder); this.drawT = 9;
  }
  draw() { this.drawT = 0; }
  shoulder() {}
  fired() {}
  step(dt) { this.drawT += dt; this.lift.rotation.x = 1.5 * (1 - ss(0, 0.28, this.drawT)); }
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
    fx.toss = (strip, at) => this.toss(strip, at);
    fx.props.onLand = (snd, at) => this.g.sound?.weapons?.lands(snd, at.x, at.y, at.z);
    this.rigs = {};
    const hand = human.bones.RightHand;
    const closed = closedHands(human);
    for (const id of Object.keys(SPEC)) if (MODELS[id]) this.rigs[id] = new GunRig(id, this.M, hand, fx, closed);
    this.rigs.machete = new BladeRig(this.M, hand, closed);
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
      const o = this.fx.casing(kind).clone(); o.scale.setScalar(kind === 'shotgun' ? (r.model.userData.action ? 0.0102 : 0.013) : kind === 'sniper' ? 0.0115 : kind === 'mauser' ? 0.012 : 0.016);
      a.getWorldPosition(o.position); o.quaternion.copy(q);
      const right = V(0, 0, 1).applyQuaternion(q), up = V(0, 1, 0).applyQuaternion(q), fwd = V(1, 0, 0).applyQuaternion(q);
      const v = right.multiplyScalar(1.5 + Math.random() * 0.9).addScaledVector(up, 1.1 + Math.random() * 0.8).addScaledVector(fwd, -0.15 - Math.random() * 0.5);
      this.fx.props.add(o, v, V((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 20, 25 + Math.random() * 30), { life: 5, bounce: 0.35, snd: { what: 'case', id: r.id } });
    }
  }
  /** The revolver's cylinder is emptied: the cases fall out of the muzzle-up gun. */
  dump(r, n) {
    const a = r.anchors.cylinderGrab, q = r.model.getWorldQuaternion(new THREE.Quaternion());
    for (let i = 0; i < n; i++) {
      const o = this.fx.casing('revolver').clone(); o.scale.setScalar(0.017); a.getWorldPosition(o.position); o.quaternion.copy(q);
      o.position.add(V((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.04));
      this.fx.props.add(o, V((Math.random() - 0.5) * 0.6, -0.4, (Math.random() - 0.5) * 0.6), V((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, 10 + Math.random() * 20), { life: 5, bounce: 0.35 });
    }
  }
  /** The empty strip of a clip (it hangs in `at`) is thrown aside. */
  toss(strip, at) {
    const o = strip.clone(true); at.updateWorldMatrix(true, true); strip.matrixWorld.decompose(o.position, o.quaternion, o.scale);
    const q = this.human.group.getWorldQuaternion(new THREE.Quaternion());
    this.fx.props.add(o, V(0.9 + Math.random() * 0.5, 0.9, 0.3).applyQuaternion(q), V(4 + Math.random() * 6, (Math.random() - 0.5) * 6, 8 + Math.random() * 8), { life: 6, bounce: 0.35, snd: { what: 'strip', id: 'revolver' } });
  }
  /** The old magazine (or drum) falls to the ground. */
  drop(part, r) {
    const o = part.clone(true); part.updateWorldMatrix(true, false);
    part.matrixWorld.decompose(o.position, o.quaternion, o.scale); o.visible = true;
    this.fx.props.add(o, V((Math.random() - 0.5) * 0.4, -0.3, (Math.random() - 0.5) * 0.4 - 0.2), V((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 6), { life: 6, bounce: 0.3, snd: { what: 'mag', id: r.id, empty: this.empty } });
  }

  /**
   * Once per frame, after the person has been posed. st: { index, id, clip, reloadU (0..1 while reloading, else -1), reloadEmpty }.
   */
  update(dt, st) {
    this.setEnvironment(); this.empty = st.reloadEmpty;
    this.fx.props.update(dt);
    for (const id in this.rigs) if (id !== st.id || !st.show) this.rigs[id].palm.visible = false;
    if (!st.show || !this.rigs[st.id]) return;
    this.human.group.updateMatrixWorld(true);
    const rig = this.rigs[st.id], w = this.human.w;
    rig.palm.visible = true; rig.shoulder(this.human, w.long * w.hold, st);
    rig.step(dt, st, this.human);
  }
}
