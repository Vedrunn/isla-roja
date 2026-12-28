// The finishing touches on a person's pose, after humans.js has composed it from the walk, the run, the gun and the rest:
// - footing: the body stands on what is really underfoot (the raised paving of a block, the slope of a hill), and the feet are put on it
//   with two-bone IK; with one foot on the kerb and one in the gutter the hips drop so the lower leg can reach (all of it eased: no pops)
// - leaning: into a turn when running, forward when speeding up, back when stopping
// - looking: the head and neck (a little of the chest) turn towards something, within what a neck can do, and let go of it smoothly
// - sway: long hair and skirts lag behind the body when it speeds up, slows down or turns, and stir in the wind (a damped spring per
//   person; the people shader moves the free ends by it, so the 21-bone skeleton stays as it is)
import * as THREE from 'three';
import { legTo } from './footlock.js';
import { B } from './rig.js';
import { ground } from './ground.js';
import { surface } from './fx.js';
import { WIND } from './foliage.js';
import { reachFoot } from './humans.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (k, dt) => 1 - Math.exp(-k * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Height of what a foot stands on at (x, z): the road, the paving of a block or the land, where it is drawn. */
export function footing(x, z) { return surface.y(x, z); }

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion();
const POLE = new THREE.Vector3(0, 0, 1);  // knees bend forward
const FEET = [[1, B.LeftFoot], [-1, B.RightFoot]];

export class Motion {
  constructor() {
    this.lift = 0; this.pelvis = 0; this.ikW = 0; this.raise = [0, 0];
    this.yaw = 0; this.pitch = 0; this.lookW = 0;
    this.roll = 0; this.tilt = 0;
    this.vx = 0; this.vz = 0; this.ax = 0; this.az = 0; this.turn = 0;
    this.sway = new THREE.Vector3(); this.swayV = new THREE.Vector3();
    this.climb = 0; this.last = null; this.t = Math.random() * 10; this.own = true; this.lock = null;   // (lock: footlock.js, put there by humans.js for Calvin)
  }
  /** Forget the motion so far (after a jump in place: respawned, handed back from deaths.js; lift: what he stands on now lies this far over the ground, go on from there). */
  reset(lift) { if (lift !== undefined) { this.lift = lift; this.kept = true; } this.last = null; this.lock?.reset(); this.vx = this.vz = this.ax = this.az = this.turn = 0; this.sway.set(0, 0, 0); this.swayV.set(0, 0, 0); }

  /**
   * Before the bones are set: track how the body moves, and add the lean and the look to the composed pose (`pose`: Euler x, y, z per bone).
   * s.look: a point (world) to look at, or nothing.
   */
  before(h, dt, s, pose) {
    const g = h.group, w = h.w;
    this.t += dt;
    // how it moves: velocity, acceleration and turn rate, eased (a jump of more than 3 m is a respawn, not a step)
    const x = g.position.x, z = g.position.z, head = g.rotation.y;
    const step = this.last ? Math.hypot(x - this.last.x, z - this.last.z) : 0;
    const fresh = !this.last || (dt > 0 && (step > 3 || step > 15 * dt)); // (nobody on foot does 15 m/s: a respawn, out of a car)
    this.fresh = fresh;
    if (fresh) { this.reset(); this.last = { x, z, head }; }
    else if (dt > 0) {
      const vx = (x - this.last.x) / dt, vz = (z - this.last.z) / dt, k = ease(10, dt);
      const ax = (vx - this.vx) / dt, az = (vz - this.vz) / dt;
      this.ax += (clamp(ax, -25, 25) - this.ax) * ease(8, dt); this.az += (clamp(az, -25, 25) - this.az) * ease(8, dt);
      this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k;
      this.turn += (clamp(wrap(head - this.last.head) / dt, -8, 8) - this.turn) * ease(8, dt);
      this.last.x = x; this.last.z = z; this.last.head = head;
    }
    const sn = Math.sin(head), cs = Math.cos(head);
    const speed = Math.hypot(this.vx, this.vz), fwdA = this.ax * sn + this.az * cs; // speeding up along the way he faces
    const still = 1 - w.down, upright = still * (1 - w.air) * (1 - 0.7 * w.fight);

    // leaning: into the turn (a runner leans, a walker hardly), forward when speeding up, back when stopping
    const most = 0.07 + 0.17 * w.run;
    const roll = clamp(-this.turn * speed * (0.012 + 0.025 * w.run), -most, most) * upright * (1 - 0.6 * w.aim);
    const tilt = clamp(fwdA * 0.022, -0.1, 0.13) * upright * (1 - w.aim);
    this.roll += (roll - this.roll) * ease(6, dt); this.tilt += (tilt - this.tilt) * ease(6, dt);
    pose[B.Hips][2] += this.roll * 0.35; pose[B.Spine][2] += this.roll * 0.4; pose[B.Chest][2] += this.roll * 0.25; pose[B.Head][2] -= this.roll * 0.45;
    pose[B.Spine][0] += this.tilt * 0.6; pose[B.Chest][0] += this.tilt * 0.4;

    // looking: yaw and pitch towards the point in his own frame, within the neck's reach; behind him he lets it go
    let want = 0, yaw = 0, pitch = 0;
    if (s.look) {
      const dx = s.look.x - x, dz = s.look.z - z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      const dy = s.look.y - (g.position.y + this.lift + 1.6 * (g.scale.y || 1));
      yaw = Math.atan2(lx, lz); pitch = Math.atan2(-dy, Math.hypot(lx, lz));
      want = (s.lookW ?? 1) * (1 - w.aim) * (1 - w.fight) * (1 - w.reload) * still * (1 - clamp((Math.abs(yaw) - 1.6) / 0.4, 0, 1));
      yaw = clamp(yaw, -1.25, 1.25); pitch = clamp(pitch, -0.45, 0.5);
    }
    const k = ease(5, dt);
    this.lookW += (want - this.lookW) * k;
    if (want > 0.01) { this.yaw += (yaw - this.yaw) * k; this.pitch += (pitch - this.pitch) * k; }
    const lw = this.lookW;
    if (lw > 0.001) {
      pose[B.Head][1] *= 1 - lw; // (the idle glance round gives way)
      pose[B.Chest][1] += this.yaw * 0.2 * lw; pose[B.Neck][1] += this.yaw * 0.3 * lw; pose[B.Head][1] += this.yaw * 0.5 * lw;
      pose[B.Neck][0] += this.pitch * 0.35 * lw; pose[B.Head][0] += this.pitch * 0.65 * lw;
    }

    // the raised paving under the body (stepping up onto it takes a moment; somebody who has just appeared is simply on it).
    // Only for a figure standing in the world itself: one carried by another object (ejected.js: thrown out of a car, inside a group of
    // its own) has its position in that object's frame, and that module puts it on the ground
    this.own = !g.parent || g.parent.isScene === true;
    const st = this.own && !s.floor ? surface.stair?.(x, z) : null, pace = Math.hypot(this.vx, this.vz);
    this.climb = st && pace > 0.3 ? (this.vx * st.ux + this.vz * st.uz) / pace : 0;   // up (1) or down (-1) a stair
    // (`s.floor`: he stands on a car, a crate, a wall: traverse.js says how high that is, not the lawn under it. Going along a stair the
    // body follows its slope and only the feet go from tread to tread; standing, he is on the tread he is on)
    const lift = !this.own ? 0 : s.floor ? s.floor(x, z) - g.position.y : (footing(x, z) - ground.y(x, z)) * (st ? 1 - clamp(pace / 0.6, 0, 1) : 1);
    this.lift += (lift - this.lift) * (fresh && !this.kept ? 1 : ease(14, dt)); this.kept = false;
    return this.lift + this.pelvis;
  }

  /** After the bones are set: the feet on the ground under them (s.ik false skips it: far away), and the sway for the shader. */
  after(h, dt, s) {
    const g = h.group, w = h.w, list = h.list;
    // ---- feet. How far each foot's ground is above or below the body's own; the hips drop to the lower one, the higher foot is lifted
    const want = s.ik === false || dt <= 0 || !this.own ? 0 : (1 - w.air) * (1 - w.down);
    this.ikW += (want - this.ikW) * ease(10, dt);
    if (h.moves && this.lock && s.trav?.on) this.lock.reset();                       // (climbing: his feet are where traverse.js puts them)
    else if (h.moves && this.lock) this.lock.update(h, dt, this.ikW * (this.fresh ? 0 : 1), h.moves);   // (Calvin: a foot that is down stays where it is)
    if (this.ikW > 0.01) {
      // (from the ground under the body, not the group's own height: the crowd and the officers are placed at y 0)
      const at = s.floor || footing, base = (s.floor ? g.position.y : ground.y(g.position.x, g.position.z)) + this.lift, d = [0, 0];
      for (let i = 0; i < 2; i++) {
        const foot = list[FEET[i][1]];
        foot.updateWorldMatrix(true, false);
        _v.setFromMatrixPosition(foot.matrixWorld);
        let y = at(_v.x, _v.z);
        if (this.climb > 0.3 && h.moves && !h.moves.down[i]) { const k = 0.2 / Math.hypot(this.vx, this.vz); y = Math.max(y, at(_v.x + this.vx * k, _v.z + this.vz * k)); }   // (a foot on its way up a stair clears the next edge before it is over it)
        d[i] = clamp(y - base, -0.4, 0.4);
      }
      const low = Math.min(0, d[0], d[1]);
      this.pelvis += (low * this.ikW - this.pelvis) * ease(12, dt);
      // the hips are already down by `pelvis` (before() returned it for the hips bone): each foot goes up by what its ground needs on top
      let busy = false;
      for (let i = 0; i < 2; i++) { this.raise[i] += ((d[i] - this.pelvis) * this.ikW - this.raise[i]) * ease(18, dt); if (Math.abs(this.raise[i]) > 0.004) busy = true; }
      if (busy) {
        g.updateMatrixWorld(true);
        for (let i = 0; i < 2; i++) {
          if (Math.abs(this.raise[i]) < 0.002) continue;
          const [side, f] = FEET[i], foot = list[f];
          foot.matrixWorld.decompose(_t, _q, _a);                   // the foot keeps the way it faced in the animation
          _t.setFromMatrixPosition(foot.matrixWorld); _t.y += this.raise[i];
          if (this.lock) legTo(list, side, _t); else reachFoot(h, side, _t, POLE, 1);
          foot.parent.matrixWorld.decompose(_a, _p, _v);
          foot.quaternion.copy(_p.invert().multiply(_q));
          foot.updateMatrixWorld(true);
        }
      }
    } else this.pelvis += (0 - this.pelvis) * ease(12, dt);

    if (h.moves && this.lock && !this.fresh && this.own && dt > 0 && s.ik !== false) this.lock.sole(list, dt, 1 - w.down, s.floor || footing);   // (at once, also as he lands)
    h.shade?.update(this.own ? (1 - w.air * 0.5) * (1 - w.down) : 0);                              // (what each shoe darkens under it)

    // ---- sway: the free ends lag the body's acceleration (in his own frame), stream back with speed, and stir in the wind
    const mat = h.mesh.material, u = mat.userData.sway;
    if (!u) return;
    const head = g.rotation.y, sn = Math.sin(head), cs = Math.cos(head);
    const alx = this.ax * cs - this.az * sn, alz = this.ax * sn + this.az * cs;   // acceleration: left, forward
    const vlz = this.vx * sn + this.vz * cs;
    const wv = WIND.value, wlx = wv.z * cs - wv.w * sn, wlz = wv.z * sn + wv.w * cs, gust = wv.x * (0.6 + 0.4 * Math.sin(this.t * 2.3 + head * 3));
    _t.set(clamp(-alx * 0.008, -0.05, 0.05) + wlx * gust * 0.025, 0, clamp(-alz * 0.008 - vlz * 0.005, -0.06, 0.03) + wlz * gust * 0.025);
    _t.multiplyScalar(1 - w.down);
    if (dt > 0) {
      const step = Math.min(dt, 1 / 30), om = 11, zeta = 0.32;                    // a spring that overshoots a little and settles
      this.swayV.addScaledVector(_a.copy(_t).sub(this.sway), om * om * step).addScaledVector(this.swayV, -2 * zeta * om * step);
      this.sway.addScaledVector(this.swayV, step);
    }
    u.value.set(this.sway.x, this.sway.y, this.sway.z, 0);
  }
}
