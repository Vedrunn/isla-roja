// The money bag as a thing in the world: it lies where it was put, hangs from his left hand and swings as he walks, goes onto his back
// when he needs both hands, and shows what heist.js says is in it. bankacts.js moves his hand; the bag follows the hand.
import * as THREE from 'three';
import { BagMesh, BAG } from './bagmesh.js';
import { bundles } from './bankprops.js';
import { palmAt } from './bankrig.js';
import { B } from './rig.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _g = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
/** Where the shoulder strap lies on him, in his chest's frame (x to his left, z forward). */
const SLING = [[0.15, 0.07, -0.13], [0.115, 0.175, -0.03], [0.11, 0.165, 0.12], [0.02, 0.02, 0.19], [-0.12, -0.15, 0.175], [-0.205, -0.22, 0.04]];

export class MoneyBag {
  /** `scene`: where it is drawn. */
  constructor(scene) {
    this.mesh = new BagMesh((n) => bundles(n, 100));
    this.group = this.mesh.group; scene.add(this.group);
    this.at = new THREE.Vector3(); this.yaw = 0;                      // where it lies, or lay last
    this.state = 'floor';                                             // 'floor' | 'hand' | 'back' | 'gone'
    this.zip = 0; this.lift = 0; this.hang = 0; this.count = 0;
    this.swing = new THREE.Vector2(); this.swingV = new THREE.Vector2(); this.was = null; this.vel = new THREE.Vector3();
    this.floorAt = 0; this.from = null; this.blend = 1;
    this.side = 1;   // on his back: 1 its strap over the left shoulder, -1 over the right (the second bag, when both are there)
  }

  /** From his hand to his back or the other way: it goes over in a moment, not all at once. */
  turnTo(state, side = 1) { this.from = { p: this.group.position.clone(), q: this.group.quaternion.clone() }; this.blend = 0; this.state = state; this.side = side; this.was = null; }

  /** How far below the grip its bottom hangs (m). */
  get drop() { return this.mesh.height() + BAG.STRAP; }
  /** Lay it down at (x, y, z), its length along `yaw`. */
  place(x, y, z, yaw) {
    this.from = null; this.at.set(x, y, z); this.yaw = yaw; this.state = 'floor'; this.floorAt = y;
    this.swing.set(0, 0); this.swingV.set(0, 0); this.was = null; this.lift = 0; this.hang = 0;
    this.group.position.copy(this.at); this.group.quaternion.setFromAxisAngle(Y, yaw);
  }
  /** Where a hand takes hold of its two handles as it lies. */
  gripPoint(out) { return out.copy(this.group.position).addScaledVector(Y, this.mesh.height() + 0.055); }
  /** The zip's slider, and the mouth (the world's). */
  zipPoint(zip, out) { this.group.updateWorldMatrix(true, false); return this.mesh.zipAt(zip, out).applyMatrix4(this.group.matrixWorld); }
  mouth(out) { this.group.updateWorldMatrix(true, false); return this.mesh.mouth(out).applyMatrix4(this.group.matrixWorld); }
  /** Where a bundle comes to rest in it. */
  slot(i, out) {
    const a = i * 2.399, r = 0.5 + 0.5 * ((i * 0.618) % 1);
    this.group.updateWorldMatrix(true, false);
    return out.set(Math.cos(a) * 0.14 * r, this.mesh.height() - 0.06, Math.sin(a) * 0.05).applyMatrix4(this.group.matrixWorld);
  }

  /** It hangs from `grip` (world), the floor under it at `floor`, its length along `yaw`. */
  hangFrom(dt, grip, floor, yaw, free = true) {
    const drop = this.drop, g = this.group;
    // a pendulum about the grip, driven by how the hand is shaken about
    if (this.was && dt > 0) {
      const vx = (grip.x - this.was.x) / dt, vz = (grip.z - this.was.z) / dt;
      const ax = clamp((vx - this.vel.x) / dt, -12, 12), az = clamp((vz - this.vel.z) / dt, -12, 12);
      this.vel.set(vx, 0, vz);
      const n = Math.min(8, Math.ceil(dt * 120)), h = dt / n, k = 9.8 / Math.max(0.3, drop - 0.1);
      for (let i = 0; i < n; i++) {
        this.swingV.x += (-k * this.swing.x - 4.2 * this.swingV.x - ax * 1.1) * h; this.swingV.y += (-k * this.swing.y - 4.2 * this.swingV.y - az * 1.1) * h;
        this.swing.addScaledVector(this.swingV, h);
      }
      this.swing.x = clamp(this.swing.x, -0.3, 0.3); this.swing.y = clamp(this.swing.y, -0.3, 0.3);
    } else this.vel.set(0, 0, 0);
    this.was = (this.was || new THREE.Vector3()).copy(grip);
    const clear = grip.y - drop - floor, k = free ? clamp(clear / 0.12, 0, 1) : 0;
    this.hang += (clamp(clear / 0.06 + 0.2, 0, 1) - this.hang) * ease(12, dt);
    this.lift += (1 - this.lift) * ease(14, dt);
    const sx = this.swing.x * k, sz = this.swing.y * k;
    g.position.set(grip.x + sx * drop, Math.max(floor, grip.y - drop * Math.cos(Math.hypot(sx, sz))), grip.z + sz * drop);
    const turned = this.yaw + Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) * ease(9, dt);   // (it comes round to his side of things)
    g.quaternion.setFromAxisAngle(Y, turned);
    _q.setFromAxisAngle(_v.set(sz, 0, -sx).normalize(), -Math.hypot(sx, sz));
    if (sx || sz) g.quaternion.premultiply(_q);
    g.updateMatrixWorld(true);
    this.floorAt = floor; this.at.copy(g.position); this.yaw = turned;
  }

  /** On his back, its strap over his left shoulder and down across his chest. */
  onBack(human) {
    const chest = human.list[B.Chest];
    chest.updateWorldMatrix(true, false); chest.getWorldQuaternion(_p);
    const s = this.side, low = s < 0 ? 0.17 : 0;   // (the second lies lower and further out, across the first)
    this.group.position.set(0.03 * s, -0.22 - this.mesh.height() / 2 - low, -0.24 - low * 0.45).applyMatrix4(chest.matrixWorld);
    // (its length across his back, tipped down to the right, its bottom against him)
    this.group.quaternion.copy(_p).multiply(_q.setFromEuler(_e.set(0.12, 0, 0.42 * s)));
    this.group.updateMatrixWorld(true);
    this.hang += (0.55 - this.hang) * 0.2; this.lift = 1;
  }

  /** From the bag's upper end over the shoulder, across the chest and round under the right arm to its lower end. */
  strapOn(human) {
    const chest = human.list[B.Chest], H = this.mesh.height(), g = this.group;
    const on = (x, y, z) => g.worldToLocal(new THREE.Vector3(x, y, z).applyMatrix4(chest.matrixWorld));
    g.updateMatrixWorld(true);
    const s = this.side, out = s < 0 ? 0.012 : 0;   // (over the other strap where they cross)
    this.mesh.core.copy(on(0, -0.03, 0.04));
    this.mesh.sling([new THREE.Vector3(0.25 * s, H * 0.85, 0.05), ...SLING.map(([x, y, z]) => on(x * s, y, z + Math.sign(z) * out)), new THREE.Vector3(-0.27 * s, H * 0.6, 0.07)]);
  }

  /** A frame: `count` bundles in it, `fill` how much of what it takes (0..1), `human` who has it (if anyone). */
  update(dt, count, human, fill = Math.min(1, count / 60)) {
    this.group.visible = this.state !== 'gone';
    if (this.state === 'gone') return;
    this.count = count;
    let grip = null;
    if (this.state === 'back' && human) this.onBack(human);
    if (this.from && this.state !== 'floor') {
      this.blend = Math.min(1, this.blend + dt / 0.4);
      const e = this.blend * this.blend * (3 - 2 * this.blend), g = this.group;
      g.position.lerpVectors(this.from.p, _v.copy(g.position), e); g.position.y += 0.22 * Math.sin(Math.PI * e);
      g.quaternion.slerpQuaternions(this.from.q, _q.copy(g.quaternion), e);
      g.updateMatrixWorld(true);
      if (this.blend >= 1) this.from = null;
    }
    if (this.state === 'floor') {
      this.lift += (0 - this.lift) * ease(9, dt); this.hang += (0 - this.hang) * ease(10, dt);
      this.group.position.copy(this.at); this.group.quaternion.setFromAxisAngle(Y, this.yaw); this.was = null;
      this.group.updateMatrixWorld(true);
    }
    // the cloth takes its new shape over a moment, so a bundle landing does not make it jump
    this.shown = this.shown === undefined ? fill : this.shown + (fill - this.shown) * ease(7, dt);
    this.mesh.shape(this.shown, this.zip, this.hang);
    if (this.mesh.n !== count) this.mesh.lay(count);
    this.mesh.money.count = this.zip > 0.02 ? Math.min(count, 36) : 0;
    // the handles, in his hand or lying; the strap when it is on his back
    if (this.state === 'hand') {
      grip = _g.copy(this.was || this.gripPoint(_a));
      _a.copy(grip); this.group.worldToLocal(_a);
      this.mesh.handles(_a, this.lift);
    } else this.mesh.handles(null, this.state === 'back' ? 0 : this.lift);
    if (this.state === 'back' && human && this.blend >= 0.5) this.strapOn(human); else this.mesh.sling(null);
  }

  /** In his left hand (the pose has been set): it hangs from the palm. */
  inHand(dt, human, floor) {
    palmAt(human, 1, _a);
    this.hangFrom(dt, _a, floor, human.group.rotation.y - Math.PI / 2);
  }
}
