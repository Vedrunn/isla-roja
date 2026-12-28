// Room round Calvin on foot, so that he does not go through anybody or anything: not only his feet's circle (player.js) but the people he meets, the bodies on the
// ground, the gun he holds out and the blow he throws. Two steps a frame:
//   brake()   before he moves: what he runs towards stops him in time, instead of leaving him running on the spot with his knees and arms in it;
//   settle()  after everybody has moved and before he is posed: out of people (who give way a little), off the bodies, and back from a wall, a car or a man as
//             far as his gun or his fist needs.
// Whatever happens at a car's door, in a silent kill or while he falls is choreographed (main.js, takedown.js, deaths.js) and left alone.
import { circleContacts, raycast } from './world.js';
import { carPush, HULL } from './player.js';
import { ground } from './ground.js';
import * as THREE from 'three';

const PERSON = 0.62, LOOK = 0.55, SOFT = 9;      // two people's middles are never closer than this (m); how far ahead he looks; how fast he may close on something, for each metre left to it
export const CAR_ROOM = 0.42, WALL_ROOM = 0.42;   // from his middle to a car's side or a wall: his arms swing out this far
const LIE = 0.36, BODY = [['Head', 'Hips'], ['Hips', 'LeftShin'], ['Hips', 'RightShin'], ['LeftShin', 'LeftFoot'], ['RightShin', 'RightFoot'], ['LeftForearm', 'LeftHand'], ['RightForearm', 'RightHand']];   // and to the middle of a limb of somebody lying there
// the cab of each car over its bonnet and boot: half its width, from where to where along the car, and how high (m)
const CAB = { sedan: [0.8, -1.3, 0.9, 1.7], coupe: [0.8, -1.2, 0.9, 1.7], police: [0.8, -1.3, 0.9, 1.85], cabrio: [0.8, 0.3, 0.9, 1.6], taxi: [0.8, 0.3, 0.9, 1.6], muscle: [0.8, -1.3, 0.7, 1.35], volga: [0.92, -1.45, 1, 1.85], chevy: [0.92, -1.6, 0.9, 1.65],
  truck: [1.35, -2.8, 1.2, 2.9], armytruck: [1.35, -2.8, 1.2, 2.9], jeep: [1.35, -2.8, 1.2, 2.9], compact: [0.7, -0.95, 0.7, 1.6], soviet: [0.85, -1.1, 0.8, 1.75], pickup: [0.9, -0.2, 1.4, 1.85], bus: [1.3, -5.3, 5.3, 3.1], tank: [1.6, -3.4, 3.4, 2.4] };
const LIMBS = [['LeftForearm', 0.08], ['RightForearm', 0.08], ['LeftHand', 0.09], ['RightHand', 0.09], ['LeftShin', 0.1], ['RightShin', 0.1], ['LeftFoot', 0.12], ['RightFoot', 0.12], ['LeftToeBase', 0.09], ['RightToeBase', 0.09]];   // and how thick each is (m)
const DOWN = { COMBAT_Knockdown: 1, COMBAT_Recovery: 2 }, ASIDE = 0.55, LYING = [...LIMBS, ['Head', 0.17], ['Chest', 0.2], ['LeftUpperArm', 0.12], ['RightUpperArm', 0.12]];   // (on his back: his whole length counts)
const inCab = (x, z, car, [w, b, f]) => { const sn = Math.sin(car.heading), cs = Math.cos(car.heading), dx = x - car.x, dz = z - car.z, fwd = dx * sn + dz * cs, lat = dx * cs - dz * sn; return Math.abs(lat) < w && fwd > b && fwd < f; };
const UPPER = [['Head', 0.13], ['Chest', 0.18], ['Hips', 0.17]], TRUNK = [['Hips', 'Chest', 0.17], ['Chest', 'Head', 0.14], ['LeftUpperArm', 'LeftForearm', 0.07], ['RightUpperArm', 'RightForearm', 0.07], ['LeftForearm', 'LeftHand', 0.05], ['RightForearm', 'RightHand', 0.05]];
const W = new THREE.Vector3();
const HOOD = 1.08, tc = [], M = new THREE.Vector3(), V = new THREE.Vector3();
const upright = (q) => (q.b !== null || q.mode !== undefined) && !q.down && !q.dead && !q.death && !q.gone && (q.state === undefined || q.state === 'run');      // (`b` null: nobody at the moment, but for an officer (he has a mode): one without a beat)

export class ElbowRoom {
  constructor(g) { this.g = g; this.fx = this.fz = 0; }
  /** Who is there: everybody on his feet but the man in a silent kill. */
  *people() {
    const g = this.g, held = g.combat.takedown.s?.q;
    for (const q of g.worldPeds || []) if (q !== held && upright(q)) yield q;
  }
  /** His speed towards what is ahead of him, no more than the room left lets him lose (`p`: the player, before he moves). */
  brake(p, grid, cars) {
    if (p.walk || p.busy || p.y > 0.3 || p.speed < 0.05) return;
    const cut = (nx, nz, gap, qx = 0, qz = 0) => { const into = -((p.vx - qx) * nx + (p.vz - qz) * nz), most = Math.max(0, gap) * SOFT; if (into > most) { p.vx += nx * (into - most); p.vz += nz * (into - most); } };
    const over = p.mesh.position.y + 0.35;      // (what is lower than this he steps on)
    for (const c of circleContacts(grid, p.x, p.z, 0.36 + LOOK, tc)) if (c.box.sign === undefined && !c.box.prop && !(c.box.h <= over)) cut(c.nx, c.nz, LOOK - c.pen);
    for (const car of cars) {
      if (car.speed > 1 || Math.abs(car.x - p.x) > car.spec.len || Math.abs(car.z - p.z) > car.spec.len) continue;
      const d = carPush(p.x, p.z, car, CAR_ROOM + LOOK); if (d) { const l = Math.hypot(d[0], d[1]) || 1; cut(d[0] / l, d[1] / l, LOOK - l); }
    }
    for (const q of this.people()) { const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d < PERSON + LOOK && d > 0.01) cut(dx / d, dz / d, d - PERSON, q.wx || 0, q.wz || 0); }
    p.speed = Math.hypot(p.vx, p.vz);
  }
  /** `front`: { reach (m from his middle), y (over the ground), r } of the blow that is going, or null. */
  settle(dt, front) {
    const g = this.g, p = g.player; if (!dt || p.inCar || g.aircraft.pilot || p.traverse?.on) return;      // (going over a wall his hands are on it: traverse.js)
    if (g.dying || g.combat.takedown.on) { // (busy at a car's door, or with a man: passers-by go round him)
      M.setFromMatrixPosition(p.human.bones.Hips.matrixWorld);
      for (const q of this.people()) { const dx = q.x - M.x, dz = q.z - M.z, d = Math.hypot(dx, dz); if (d >= PERSON || d < 0.01) continue; const s = Math.min(PERSON - d, 3 * dt) / d; if (!ground.blocked(q.x + dx * s, q.z + dz * s)) { q.x += dx * s; q.z += dz * s; } }
      return;
    }
    const was = [p.x, p.z];
    if (p.y < 0.5) for (const q of this.people()) {
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d >= PERSON) continue;
      const nx = d > 0.01 ? dx / d : -Math.sin(p.heading), nz = d > 0.01 ? dz / d : -Math.cos(p.heading), pen = PERSON - d, give = q.held > 0 || p.walk ? 0 : 0.35;
      p.x += nx * pen * (1 - give); p.z += nz * pen * (1 - give); q.x -= nx * pen * give; q.z -= nz * pen * give;
    }
    const down = DOWN[g.combat.react?.id]; if (down) this.fallen(p, dt, down);
    if (p.y < 0.25 && !p.walk) this.bodies(p, dt);
    if (!p.walk && !p.placed && p.y < 0.3) { this.ahead(p, dt, front); this.limbs(p, dt); }   // (`placed`: his hands are meant to be at the thing: bankacts.js)
    if (p.x === was[0] && p.z === was[1]) return;
    for (const c of circleContacts(g.grid, p.x, p.z, 0.35, tc)) if (!(c.box.h <= p.mesh.position.y + 0.35)) { p.x += c.nx * c.pen; p.z += c.nz * c.pen; }
    if (!p.walk && p.y < 0.3) for (const car of g.cars) if (Math.abs(car.x - p.x) < car.spec.len && Math.abs(car.z - p.z) < car.spec.len) { const d = carPush(p.x, p.z, car, 0.35); if (d) { p.x += d[0]; p.z += d[1]; } }
    if (ground.blocked(p.x, p.z)) { p.x = was[0]; p.z = was[1]; }
    p.sync();
  }
  /** Knocked off his feet he needs his whole length of ground: whoever stands where he comes down, or over him, steps aside. */
  fallen(p, dt, down) {
    const B = p.human.bones, sn = Math.sin(p.heading), cs = Math.cos(p.heading), t = this.g.combat.react.t; let hx, hz;
    M.setFromMatrixPosition(B.Head.matrixWorld); hx = M.x; hz = M.z; if (down === 1 && t < 0.7 && Math.hypot(hx - p.x, hz - p.z) < 1.5) { hx = p.x - sn * 2; hz = p.z - cs * 2; }   // (he goes down on his back)
    V.setFromMatrixPosition(B.LeftFoot.matrixWorld); const fx = V.x, fz = V.z, lx = hx - fx, lz = hz - fz, ll = lx * lx + lz * lz || 1;
    for (const q of this.people()) {
      const u = Math.min(1, Math.max(0, ((q.x - fx) * lx + (q.z - fz) * lz) / ll)); let dx = q.x - fx - lx * u, dz = q.z - fz - lz * u, d = Math.hypot(dx, dz); if (d >= ASIDE) continue;
      if (d < 0.05) { dx = lz; dz = -lx; d = Math.hypot(dx, dz) || 1; const s = Math.min(ASIDE, 2.8 * dt) / d; q.x += dx * s; q.z += dz * s; continue; }
      const s = Math.min(ASIDE - d, 2.8 * dt) / d; if (!ground.blocked(q.x + dx * s, q.z + dz * s)) { q.x += dx * s; q.z += dz * s; }
    }
  }
  /** Off whoever lies there: he stands beside them, not in them (over a moment: a man who falls at his feet does not make him jump). */
  bodies(p, dt) {
    let px = 0, pz = 0, n = 0, who = 0; if (this.g.combat.melee.id === 'stomp') return;
    for (const d of this.g.deaths.list) {
      const h = d.human; if (!h || h === p.human || Math.abs(d.px - p.x) > 2.2 || Math.abs(d.pz - p.z) > 2.2) continue; const n0 = n;
      // (falling towards him, not yet on the ground: back from his head and shoulders)
      for (const [mine, r] of UPPER) {
        W.setFromMatrixPosition(p.human.bones[mine].matrixWorld);
        for (const [b, c, thick] of TRUNK) {
          M.setFromMatrixPosition(h.bones[b].matrixWorld); V.setFromMatrixPosition(h.bones[c].matrixWorld).sub(M); const u = Math.min(1, Math.max(0, ((W.x - M.x) * V.x + (W.y - M.y) * V.y + (W.z - M.z) * V.z) / (V.lengthSq() || 1)));
          const dx = W.x - M.x - V.x * u, dy = W.y - M.y - V.y * u, dz = W.z - M.z - V.z * u, need = (r + thick) ** 2 - dy * dy, e = Math.hypot(dx, dz); if (need <= e * e) continue;
          const k = (Math.sqrt(need) - e) / (e || 1); px += (e > 1e-3 ? dx : -Math.sin(p.heading)) * k; pz += (e > 1e-3 ? dz : -Math.cos(p.heading)) * k; n++;
        }
      }
      for (const [b, c] of BODY) {
        M.setFromMatrixPosition(h.bones[b].matrixWorld); V.setFromMatrixPosition(h.bones[c].matrixWorld); if (Math.min(M.y, V.y) - p.mesh.position.y > 0.7) continue;
        V.sub(M); const u = Math.min(1, Math.max(0, ((p.x - M.x) * V.x + (p.z - M.z) * V.z) / (V.x * V.x + V.z * V.z || 1))), dx = p.x - M.x - V.x * u, dz = p.z - M.z - V.z * u, e = Math.hypot(dx, dz), r = LIE; if (e >= r) continue;
        const k = (r - e) / (e || 1); px += (e ? dx : 0.01) * k; pz += dz * k; n++;
      }
      if (n > n0) who++;
    }
    // (several of them round him must not hold him fast: when he walks and gets nowhere they let him over)
    const way = Math.hypot(p.x - (this.bx ?? p.x), p.z - (this.bz ?? p.z)), stuck = n && p.speed > 0.4 && way < p.speed * dt * 0.45; this.bx = p.x; this.bz = p.z;
    this.held = Math.min(1.2, Math.max(0, (this.held || 0) + (stuck ? dt : -dt * 0.5)));
    if (n) { const l = Math.hypot(px, pz) || 1, s = Math.min(l, Math.max(3.2, p.speed * 1.3) * dt) * (1 - Math.min(1, Math.max(0, this.held - (who > 1 ? 0.3 : 0.9)) / 0.3)); p.x += (px / l) * s; p.z += (pz / l) * s;
      // walking straight at it he goes round it, on the side he is nearer to
      if (p.speed > 0.4) { const tx = -pz / l, tz = px / l, along = p.vx * tx + p.vz * tz; if (!this.side) this.side = along >= 0 ? 1 : -1; if (Math.abs(along) < 1.2 && p.vx * px + p.vz * pz < 0) { p.x += tx * this.side * 1.5 * dt; p.z += tz * this.side * 1.5 * dt; } }
    } else this.side = 0;
  }
  /** His elbows, hands, knees and feet as they were a frame ago, against walls and cars: he moves over by as much as the one that is deepest in. */
  limbs(p, dt) {
    const g = this.g, B = p.human.bones, base = p.mesh.position.y, a = p.heading - (this.lh ?? p.heading), s = Math.sin(a), c = Math.cos(a), ox = this.lx ?? p.x, oz = this.lz ?? p.z; let px = 0, pz = 0;
    const add = (x, z) => { if (Math.abs(x) > Math.abs(px)) px = x; if (Math.abs(z) > Math.abs(pz)) pz = z; };
    if (Math.abs(p.x - ox) + Math.abs(p.z - oz) < 0.5) for (const [b, r] of DOWN[g.combat.react?.id] ? LYING : LIMBS) {
      M.setFromMatrixPosition(B[b].matrixWorld); const dx = M.x - ox, dz = M.z - oz, x = p.x + dx * c + dz * s, z = p.z - dx * s + dz * c, y = M.y;
      if (Math.abs(dx) + Math.abs(dz) > 2.6) continue;
      for (const q of circleContacts(g.grid, x, z, r, tc)) if (q.box.sign === undefined && !q.box.prop && y < q.box.h && y > (q.box.y0 || -1e9)) add(q.nx * q.pen, q.nz * q.pen);
      if (g.combat.cars?.striking(b)) continue;                                              // (the fist or boot that is meant to be at the car: carblows.js puts it on the metal, not in it)
      for (const car of g.cars) {
        if (car.speed > 1 || Math.abs(car.x - p.x) > car.spec.len || Math.abs(car.z - p.z) > car.spec.len) continue;
        const cab = CAB[car.model], h = y - base; if (car.spec.bike ? h < 0.9 : h < HOOD || (cab && h < cab[3] && inCab(x, z, car, cab))) { const d = carPush(x, z, car, r - (car.spec.bike ? 0.12 : 0)); if (d) add(d[0], d[1]); }
      }
    }
    this.lx = p.x; this.lz = p.z; this.lh = p.heading;
    const l = Math.hypot(px, pz); if (l < 0.002) return;
    const k = Math.min(l, 3 * dt) / l; p.x += px * k; p.z += pz * k; this.lx = p.x; this.lz = p.z;
  }
  /** Back from what is in front of his gun's muzzle, or of the blow. */
  ahead(p, dt, front) {
    const g = this.g, base = p.mesh.position.y; let back = 0, hx = Math.sin(p.heading), hz = Math.cos(p.heading);
    const rig = g.combat.armed && g.combat.rigs.rigs[g.combat.weapon.id];
    if (rig && rig.palm.visible && rig.anchors.muzzle) {        // the gun as he held it a frame ago
      rig.anchors.muzzle.getWorldPosition(M); const dx = M.x - (this.px ?? p.x), dz = M.z - (this.pz ?? p.z), l = Math.hypot(dx, dz);
      if (l > 0.3 && l < 2) { // (it turns with him: from his middle, the way it points now)
        const a = Math.atan2(dx, dz) + (p.heading - (this.ph ?? p.heading)); hx = Math.sin(a); hz = Math.cos(a);
        back = this.reach(p, hx, hz, M.y - (this.py ?? base) + base, l + 0.04, 0.05);
      }
    }
    this.px = p.x; this.pz = p.z; this.ph = p.heading; this.py = base;
    if (front) for (const a of front.fan || [0]) {
      const x = Math.sin(p.heading + a), z = Math.cos(p.heading + a), b = this.reach(p, x, z, base + front.y, front.reach, 0.04, true); if (b > back) { back = b; hx = x; hz = z; }
    }
    if (back > 0.002) { const s = Math.min(back, 5 * dt); p.x -= hx * s; p.z -= hz * s; this.px = p.x; this.pz = p.z; }
  }
  /** How much of a straight line of length `l` from his middle at height y (world) is inside a wall, a car or a man (`blow`: the man is hit, not kept off: combat.js). */
  reach(p, hx, hz, y, l, r, blow = false) {
    const g = this.g, x1 = p.x + hx * (l + r), z1 = p.z + hz * (l + r); let free = (l + r) * raycast(g.grid, p.x, y, p.z, x1, y, z1, true);
    const rel = y - p.mesh.position.y;
    for (const car of g.cars) {
      if (Math.abs(car.x - p.x) > car.spec.len || Math.abs(car.z - p.z) > car.spec.len) continue;
      const s = car.spec, sn = Math.sin(car.heading), cs = Math.cos(car.heading), cab = CAB[car.model];
      const f0 = (p.x - car.x) * sn + (p.z - car.z) * cs, l0 = (p.x - car.x) * cs - (p.z - car.z) * sn, df = hx * sn + hz * cs, dl = hx * cs - hz * sn, over = s.bike ? 0.85 : HOOD;
      const H = HULL[car.model], into = (hw, b, f) => { let t0 = 0, t1 = l + r; for (const [o, d, lo, hi] of [[l0, dl, -hw, hw], [f0, df, b, f]]) { if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) return; continue; } const a = (lo - o) / d, c = (hi - o) / d; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); } if (t0 < t1) free = Math.min(free, t0); };
      if (rel < over) into(H ? H[0] : s.wid / 2 + 0.03, -(H ? H[1] : s.len / 2), H ? H[1] : s.len / 2); else if (cab && rel < cab[3]) into(cab[0], cab[1], cab[2]);
    }
    if (!blow) for (const q of this.people()) { const dx = q.x - p.x, dz = q.z - p.z, a = dx * hx + dz * hz, b = Math.abs(dx * hz - dz * hx); if (a > 0 && b < 0.26) free = Math.min(free, a - Math.sqrt(0.0676 - b * b)); }
    return Math.max(0, l + r - free);
  }
}
