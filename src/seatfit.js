// Room for Calvin in a vehicle. The seats, floors and pedals of the cars are all at different heights, and the pose he sits in is one and the same: his shoes used
// to come out under the floor and his thighs lay deep in the cushion. This looks, once per model, where the cushion, the floor and the wall in front of his feet
// are (rays through the car's own mesh, in his own space: x left, y up, z forward, the figure as it stands in the seat), and says how far he has to be lifted
// and where his ankles go. holdBar() is the same for the grips of a motorbike: the bar goes through the closed hand, not through the wrist.
import * as THREE from 'three';
import { reachFoot, reachHand } from './humans.js';
import { RIM } from './wheelgrip.js';

/** Where he sits on a bike, from where its riders sit: up and forward (m). They sit on the frame in front of the saddle; he sits on the saddle. */
export const SADDLE = { chopper: [0.075, -0.1], roadster: [0.09, 0] };
/** And his feet on top of the pegs, not in them, a little further out (m). */
export const PEGS = { chopper: [0.04, 0.045, -0.06], roadster: [-0.01, 0.03, 0] };
/** Peg s (0 left, 1 right) of a bike for him, in the seat's space. */
export const peg = (car, s, out) => { const f = car.seat.userData.feet[s], p = PEGS[car.model] || [0, 0, 0]; return out.set(f[0] + p[0] * (s ? -1 : 1), f[1] + p[1], f[2] + p[2]); };
const SOLE = 0.085, HIPS = 0.96, UNDER = 0.1, SINK = 0.035;   // ankle over the ground; the hips in the seated pose, how far his seat is under them, and how far he sinks into a cushion (m)
const BACK = 0.19;                                            // his shoulder blades, behind the middle of his seat (m)
const LEG = 0.845, TOE = 0.2, SPREAD = [0.13, -0.15];         // the most a leg stretches; from the ankle to the tip of the shoe; where the left and the right foot stand
/** What seatFit finds in the cars there are. Looking takes half a second, too long in the middle of a game: after a change to a car's seat, floor, door or roof, delete its line, let seatFit(car) look, and write down here what it returns. (In the taxi and the convertible his feet are further up the toe board than it says, on the pedals: flat on the floor his thighs were in the wheel.) */
const KNOWN = {
  taxi: { up: 0.075, fwd: 0, slide: 0.12, feet: [[0.13, 0.841, 0.817], [-0.15, 0.846, 0.822]], top: 0.97, roof: Infinity, win: { sill: 1.31, x: 0.46, z: 0.24, top: 3, screen: 0.917 }, tip: 0.75 },
  sedan: { up: 0.099, fwd: 0, slide: 0.12, feet: [[0.13, 0.916, 0.738], [-0.15, 0.929, 0.712]], top: 1.076, roof: 1.929, win: { sill: 1.49, x: 0.46, z: 0.42, top: 1.85, screen: 0.986 }, tip: 0.3 },
  coupe: { up: 0.024, fwd: 0.001, slide: 0.12, feet: [[0.13, 0.916, 0.738], [-0.15, 0.922, 0.705]], top: 1.062, roof: 1.854, win: { sill: 1.43, x: 0.46, z: 0.24, top: 1.79, screen: 0.979 }, tip: 0.3 },
  cabrio: { up: 0.077, fwd: 0, slide: 0.12, feet: [[0.13, 0.841, 0.816], [-0.15, 0.849, 0.822]], top: 0.972, roof: Infinity, win: { sill: 1.31, x: 0.46, z: 0.24, top: 3, screen: 0.916 }, tip: 0.75 },
  muscle: { up: 0.023, fwd: 0.048, slide: 0, feet: [[0.13, 1.05, 0.6], [-0.15, 1.057, 0.601]], top: 1.162, roof: 1.853, win: { sill: 1.43, x: 0.46, z: 0.215, top: 1.81, screen: 0.939 }, tip: 0.5 },
  volga: { up: 0.022, fwd: 0, slide: 0.12, feet: [[0.13, 0.714, 0.491], [-0.15, 0.724, 0.47]], top: 0.917, roof: 1.931, win: { sill: 1.34, x: 0.46, z: 0.2, top: 1.76, screen: 0.655 }, tip: 0.5 },
  chevy: { up: 0, fwd: 0, slide: 0.12, feet: [[0.13, 0.847, 0.486], [-0.15, 0.849, 0.425]], top: 0.867, roof: 1.92, win: { sill: 1.43, x: 0.46, z: 0.2, top: 1.77, screen: 0.712 }, tip: 0.5 },
  police: { up: 0.099, fwd: 0, slide: 0.12, feet: [[0.13, 0.91, 0.732], [-0.15, 0.912, 0.694]], top: 1.073, roof: 1.929, win: { sill: 1.49, x: 0.46, z: 0.42, top: 1.85, screen: 0.986 }, tip: 0.3 },
  jeep: { up: 0.09, fwd: 0.067, slide: 0.014, feet: [[0.13, 0.769, 0.649], [-0.15, 0.769, 0.611]], top: 1.081, roof: 1.92, win: { sill: 1.46, x: 0.609, z: 0.2, top: 1.94, screen: 1.178 }, tip: 0.3 },
  truck: { up: 0.09, fwd: 0.067, slide: 0.014, feet: [[0.13, 0.769, 0.649], [-0.15, 0.769, 0.611]], top: 1.081, roof: 1.92, win: { sill: 1.46, x: 0.609, z: 0.2, top: 1.94, screen: 1.178 }, tip: 0.3 },
  armytruck: { up: 0.09, fwd: 0.067, slide: 0.014, feet: [[0.13, 0.769, 0.649], [-0.15, 0.769, 0.611]], top: 1.081, roof: 1.92, win: { sill: 1.46, x: 0.609, z: 0.2, top: 1.94, screen: 1.178 }, tip: 0.3 },
};
const fits = new Map(Object.entries(KNOWN)), rc = new THREE.Raycaster(), _o = new THREE.Vector3(), _d = new THREE.Vector3();

/** { up: how far he is lifted, feet: [[x, y, z], ..] the ankles, tip: how far the toes point up } or null for a vehicle it does not work for. */
export function seatFit(car) {
  const key = car.model; if (fits.has(key)) return fits.get(key);
  const fig = car.seat?.children[0]; if (!fig || car.spec.bike || car.spec.tracked) { fits.set(key, null); return null; }
  car.group.updateMatrixWorld(true);
  const M = fig.matrixWorld, meshes = [], k = fig.scale.x || 1;
  const parts = (o) => { if (o === car.seat) return; if (o.levels?.length) return parts(o.levels[0].object); if (o.isMesh && !o.isSkinnedMesh) meshes.push(o); for (const c of o.children) parts(c); }; parts(car.group);   // (not the figure in the seat, nor the shells a car is drawn with far off or parked)
  const wheel = car.helm?.pivot, inWheel = (o) => { for (; o; o = o.parent) if (o === wheel) return true; return false; }, solid = meshes.filter((o) => !inWheel(o));
  // (a car's sides are single sheets seen from one side only: both sides count here)
  const sides = new Map(); for (const o of solid) for (const m of [].concat(o.material)) if (!sides.has(m)) { sides.set(m, m.side); m.side = THREE.DoubleSide; }
  const ray = (x, y, z, dx, dy, dz, far, among = solid) => { _o.set(x, y, z).applyMatrix4(M); _d.set(dx, dy, dz).transformDirection(M); rc.set(_o, _d); rc.near = 0; rc.far = far * k; const h = rc.intersectObjects(among, false)[0]; return h ? h.distance / k : null; };
  let top = 0; for (const x of [0.1, -0.1]) for (const z of [0, 0.1, 0.2]) { const d = ray(x, 1.36, z, 0, -1, 0, 0.6); if (d !== null) top = Math.max(top, 1.36 - d); }
  let roof = Infinity; for (const z of [-0.12, 0, 0.1]) { const d = ray(0, 1.55, z, 0, 1, 0, 0.9); if (d !== null) roof = Math.min(roof, 1.55 + d); }
  let up = top ? THREE.MathUtils.clamp(top + UNDER - SINK - HIPS, 0, 0.24) : 0; const room = roof - 0.03 - HEAD; up = Math.max(0, Math.min(up, room));
  // his back against the seat's, not in it
  let back = -1; for (const y of [1.2, 1.32, 1.42]) { const d = ray(0, y + up, 0.12, 0, 0, -1, 0.5); if (d !== null) back = Math.max(back, 0.12 - d); }
  const fwd = THREE.MathUtils.clamp(back + BACK - 0.03, 0, 0.09);
  // how far he can slide over to his right on it, before the side of a bucket seat or what is between the seats
  let slide = 0.12; for (const z of [0.05, 0.2, 0.35]) for (const y of [-0.04, 0.03]) { const d = ray(0, HIPS + up + y, z + fwd, -1, 0, 0, 0.5); if (d !== null) slide = Math.min(slide, d - 0.2); }
  slide = Math.max(0, slide);
  const feet = SPREAD.map((x) => {
    const y0 = Math.max(1, top - 0.04), hip = HIPS - 0.03 + up; let floor = null;
    for (const z of [0.5, 0.42, 0.6]) { const d = ray(x, y0, z, 0, -1, 0, 0.45); if (d !== null) { floor = y0 - d; break; } }
    if (floor === null) floor = Math.max(0.6, (top || 0.95) - 0.27);                      // (a car whose floor was never made: about where it would be)
    let wall = 1.4; for (const h of [0.06, 0.14, 0.22]) { const d = ray(x, floor + h, 0.58, 0, 0, 1, 0.9); if (d !== null) wall = Math.min(wall, 0.58 + d); }   // (from in front of the cushion)
    const y = floor + SOLE, far = Math.sqrt(Math.max(0.05, LEG * LEG - (hip - y) ** 2)), z = THREE.MathUtils.clamp(Math.min(far, wall - TOE), 0.36, 0.86);
    return [x, y + (wall - z < TOE + 0.03 ? 0.03 : 0), z];
  });
  // the window beside him: how high its sill is, where along the car the opening is and how far out the door reaches; and how far ahead the windscreen is
  const metal = solid.filter((o) => ![].concat(o.material)[0].transparent), side = (y, z) => { _o.set(0.18, y, z).applyMatrix4(M); _d.set(1, 0, 0).transformDirection(M); rc.set(_o, _d); rc.far = 0.6 * k; const h = rc.intersectObjects(metal, false)[0]; return h ? 0.18 + h.distance / k : null; };
  const open = [], win = { sill: 1.38, x: 0.46, z: 0.35 }; let sill = 0;
  const shut = (y) => { let n = 0; for (const z of [0, 0.1, 0.2, 0.3]) if (side(y, z) !== null) n++; return n > 1; };
  for (let y = 1.1; y < 1.6 && !sill; y += 0.03) if (shut(y) && !shut(y + 0.04) && !shut(y + 0.09)) sill = y;       // (up the door to where the window begins)
  if (sill) {
    win.sill = sill; for (const y of [sill - 0.02, sill - 0.12]) for (const z of [0.2, 0.3, 0.4]) win.x = Math.max(win.x, side(y, z) || 0);
    for (let z = -0.2; z < 0.75; z += 0.05) if (side(sill + 0.12, z) === null && side(sill + 0.2, z) === null) open.push(z); else if (open.length > 5) break; else open.length = 0;
    if (open.length) win.z = THREE.MathUtils.clamp((open[0] + open[open.length - 1]) / 2 + 0.04, 0.2, 0.42);
  }
  win.top = 3; for (let y = win.sill + 0.1; y < 2.2; y += 0.02) { let n = 0; for (const z of [0, 0.12, 0.25, 0.38]) if (side(y, z) !== null) n++; if (n > 1) { win.top = y; break; } }   // (the edge of the roof over the door)
  const ahead = ray(-0.1, 1.55, 0.2, 0, 0, 1, 1.5, solid.filter((o) => !o.userData.cabin));   // (not the sun visor)
  win.screen = ahead === null ? 1.1 : 0.2 + ahead;
  for (const [m, s] of sides) m.side = s;
  const fit = { up, fwd, slide, feet, top, roof, win, tip: feet[0][2] < 0.6 ? 0.5 : 0.3 }; fits.set(key, fit); return fit;
}
const HEAD = 1.8;                                               // the top of his hair in the seated pose (m)
const _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _g = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const KNEES = [new THREE.Vector3(0.42, 1, 0.25), new THREE.Vector3(-0.3, 1, 0.25)];   // up, and a little apart: the wheel comes down between them
/** His feet on the floor of the car: `M` is the seat's matrix (he may have slid about in it), `press` 0..1 how far the right foot is down. */
export function seatLegs(human, fit, M, settled = 1, press = 0, car = null) {
  if (!fit) return; const weight = 1, from = settled < 1 && LAST.car === car; const B = human.bones; _g.setFromRotationMatrix(_m.extractRotation(M));
  for (const s of [0, 1]) {
    _t.fromArray(fit.feet[s]); if (from) _t.lerp(LAST.feet[s], 1 - settled); reachFoot(human, s ? -1 : 1, _t.applyMatrix4(M), KNEES[s], weight);
    const f = s ? B.RightFoot : B.LeftFoot; f.parent.updateWorldMatrix(true, false); f.parent.matrixWorld.decompose(_p, _q, _s);
    _q.invert().multiply(_q2.copy(_g).multiply(_q3.setFromEuler(_e.set(-fit.tip + (s ? press * 0.16 : 0), s ? -0.12 : 0.12, 0)))); f.quaternion.slerp(_q, from ? settled : 1);
  }
}
const _m = new THREE.Matrix4(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _H = new THREE.Matrix4(), _c = new THREE.Vector3(), _f = new THREE.Vector3(), _ax = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3();
const HOLD = [1, -1].map((sd) => new THREE.Matrix4().makeBasis(new THREE.Vector3(sd, 0, 0), new THREE.Vector3().fromArray(RIM.reach), new THREE.Vector3().fromArray(RIM.along)).transpose());
/**
 * Hand s (0 left, 1 right) closed on a bar: `centre` the middle of the grip and `out` the way it points away from the bike's middle, both in the world. The hand
 * comes at it from behind and above, as the forearm does.
 */
export function holdBar(human, s, centre, out, pole, weight = 1, bend = 0.35) {
  if (weight < 0.002) return 0;
  const sd = s ? -1 : 1, B = human.bones, size = human.group.scale.x, hand = s ? B.RightHand : B.LeftHand, fore = hand.parent; let miss = 0;
  _ax.copy(out).normalize().negate();                            // along the bar, towards the thumb
  for (let i = 0; i < 3; i++) {
    fore.updateWorldMatrix(true, true); _f.setFromMatrixPosition(fore.matrixWorld); if (!i) _f.lerp(_n.setFromMatrixPosition((s ? B.RightUpperArm : B.LeftUpperArm).matrixWorld), 0.4);
    _f.subVectors(centre, _f); _f.addScaledVector(_ax, -_f.dot(_ax)).normalize();           // square to the bar, the way the forearm points
    _u.crossVectors(_f, _ax).multiplyScalar(-sd).normalize();                                // out of the back of the hand
    if (_u.y < 0 && Math.abs(_f.y) < 0.9) { _u.negate(); }
    _n.copy(_f); _f.multiplyScalar(Math.cos(bend)).addScaledVector(_u, -Math.sin(bend)); _u.multiplyScalar(Math.cos(bend)).addScaledVector(_n, Math.sin(bend));   // (the wrist a little over the bar, the knuckles down)
    _H.makeBasis(_u, _f, _ax).multiply(HOLD[s]);
    _c.fromArray(RIM.centre).multiplyScalar(size); _c.x *= sd; _t.copy(centre).sub(_c.applyMatrix4(_H));
    miss = reachHand(human, s ? -1 : 1, _t, pole, weight);
  }
  fore.updateWorldMatrix(true, false); fore.matrixWorld.decompose(_p, _q, _s); hand.quaternion.slerp(_q.invert().multiply(_q2.setFromRotationMatrix(_H)), weight); hand.updateWorldMatrix(false, true);
  return miss;
}
const _w = new THREE.Vector3(), _k = new THREE.Vector3(), _h = new THREE.Vector3(), _a = new THREE.Vector3(), _inv = new THREE.Matrix4(), _gi = new THREE.Quaternion(), _fq = [new THREE.Quaternion(), new THREE.Quaternion()], _ft = [new THREE.Vector3(), new THREE.Vector3()], _kn = [new THREE.Vector3(), new THREE.Vector3()], _pp = new THREE.Vector3();
const ramp = (x, a, b) => { const u = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
/**
 * On his way in or out through the door (deaths.js: the clips are made for one car, and this is another): his hips no lower than this car's cushion once they are
 * over it, his feet over its sill and on its floor and not through them, and his head under the edge of its roof.
 */
const LAST = { car: null, feet: [new THREE.Vector3(), new THREE.Vector3()] };   // (where his ankles were on his way in, for the moment he takes the wheel)
/** `tc` seconds into the clip `name` (carEnter, carExit or one of the carjacks), the door `open` (0..1) of the way. */
export function boardFit(human, car, name, tc, open) {
  const out = name === 'carExit', enter = name === 'carEnter';
  const fit = seatFit(car), fig = car.seat?.children[0]; if (!fit || !fig) return;
  const B = human.bones, W = fit.win, list = human.list; fig.updateWorldMatrix(true, false); const M = fig.matrixWorld; _inv.copy(M).invert(); human.group.updateMatrixWorld(true);
  const at = (b, out) => out.setFromMatrixPosition(b.matrixWorld);
  for (const s of [0, 1]) { const f = s ? B.RightFoot : B.LeftFoot; at(f, _ft[s]); f.getWorldQuaternion(_fq[s]); at(s ? B.RightShin : B.LeftShin, _kn[s]); }
  doorSide(human, car, fit, open, tc);
  // the hips over the cushion
  at(B.Hips, _h).applyMatrix4(_inv); const over = 1 - ramp(_h.x, 0.3, 0.62), low = HIPS + fit.up - 0.005 - _h.y;
  if (over > 0) { _w.set(0, Math.max(0, low), fit.fwd).multiplyScalar(over).transformDirection(M).multiplyScalar(Math.hypot(Math.max(0, low), fit.fwd) * over * M.getMaxScaleOnAxis()); human.group.position.add(_w); human.group.updateMatrixWorld(true); }
  // the head under the roof, or under the top of the door while it goes through: he sinks at the knees as far as there is room over the seat, and bends the rest
  at(B.Head, _a).applyMatrix4(_inv); at(B.Hips, _h).applyMatrix4(_inv);
  { const inside = 1 - ramp(_a.x, W.x + 0.22, W.x + 0.7), much = (_a.y + CROWN + 0.06 - Math.min(W.top, fit.roof, 3)) * inside, sink = Math.min(much * 0.6, 0.13, _h.y - (HIPS + fit.up) - 0.02);
    if (sink > 0) { human.group.position.y -= sink * M.getMaxScaleOnAxis(); human.group.updateMatrixWorld(true); } }
  for (let i = 0; i < 3; i++) {
    at(B.Head, _a).applyMatrix4(_inv); const inside = 1 - ramp(_a.x, W.x + 0.22, W.x + 0.55), door = ramp(_a.x, 0.12, 0.28); if (inside <= 0) break;
    const top = Math.min(fit.roof, 3) * (1 - door) + Math.min(W.top, fit.roof, 3) * door - 0.03 - 0.03 * door, much = (_a.y + CROWN - top) * inside; if (much < 0.004 || top > 2.6) break;
    // bent further the way he bends already: about the axis across his chest
    B.Spine.parent.getWorldQuaternion(_q); at(B.Spine, _p); at(B.Head, _w); _w.sub(_p); const lean = Math.max(0.15, Math.hypot(_w.x, _w.z)); B.Chest.getWorldQuaternion(_gi); _k.set(1, 0, 0).applyQuaternion(_gi); _k.y = 0; _k.normalize();
    _q3.setFromAxisAngle(_k, Math.min(0.35, much / Math.max(lean, 0.3))); B.Spine.getWorldQuaternion(_q2).premultiply(_q3); B.Spine.quaternion.copy(_q.invert().multiply(_q2)); human.group.updateMatrixWorld(true);
  }
  if (door.on) doorSide(human, car, fit, open);      // (bent further, he may be at the door with his head)
  // the feet, back where they were, but above what is under them there
  _gi.copy(human.group.getWorldQuaternion(_q)).invert();
  for (const s of [0, 1]) {
    _t.copy(_ft[s]).applyMatrix4(_inv); const floor = fit.feet[s][1], beside = ramp(_t.x, W.x + 0.06, W.x + 0.34), need = (floor + (_t.x > 0.27 ? 0.07 : 0.0)) * (1 - beside) - 10 * beside; if (_t.y < need) _t.y = need;
    if (_t.x < W.x) _t.z = Math.min(_t.z, fit.feet[s][2] + 0.02);
    if (out && tc < 0.4) _t.lerp(_w.fromArray(fit.feet[s]), 1 - ramp(tc, 0.05, 0.4));       // (from where they stood while he drove)
    LAST.car = car; LAST.feet[s].copy(_t); _t.applyMatrix4(M); off(_t, 0.15); off(_kn[s], 0.17); at(s ? B.RightThigh : B.LeftThigh, _h); _pp.copy(_kn[s]).sub(_h).addScaledVector(_w.copy(_ft[s]).sub(_h), -0.5); if (_pp.lengthSq() < 4e-4) _pp.set(0, 0.4, 0.4).applyQuaternion(human.group.quaternion); _pp.y += 0.05; _pp.applyQuaternion(_gi);
    reachFoot(human, s ? -1 : 1, _t, _pp.clone(), 1);
    const f = s ? B.RightFoot : B.LeftFoot; f.parent.updateWorldMatrix(true, false); f.parent.matrixWorld.decompose(_p, _q, _s); f.quaternion.copy(_q.invert().multiply(_fq[s]));
  }
  // his arms on the inner side of the door, once he is past its edge
  if (door.on) for (const s of [0, 1]) {
    const hand = s ? B.RightHand : B.LeftHand, el = at(s ? B.RightForearm : B.LeftForearm, _kn[s]); at(hand, _t); at(B.Hips, _h);
    const w = enter ? ramp(tc, 0.42, 0.62) : 1 - ramp(_h.applyMatrix4(_inv).x, W.x + 0.6, W.x + 0.95); if (w < 0.01) continue;
    _w.copy(_t); let a = off(_t, 0.21), b = off(el, 0.22); if (at(B.Hips, _h).applyMatrix4(_inv).x < W.x + 0.25) { a = inside(_t, 0.16) || a; b = inside(el, 0.1) || b; } if (!a && !b) continue;
    if (a && w < 0.999) { // (it goes round the edge of the door, not through it)
      const e = door.len + 0.34, u = 1 - w, y = (_w.y + _t.y) / 2; _t.set(_w.x * u * u + (door.x + door.ux * e) * 2 * u * w + _t.x * w * w, _w.y * u * u + y * 2 * u * w + _t.y * w * w, _w.z * u * u + (door.z + door.uz * e) * 2 * u * w + _t.z * w * w);
    }
    const hold = a ? 1 : w;
    at(s ? B.RightUpperArm : B.LeftUpperArm, _h); hand.getWorldQuaternion(_fq[s]); _pp.copy(el).sub(_h).addScaledVector(_w.copy(_t).sub(_h), -0.5); if (_pp.lengthSq() < 4e-4) _pp.set(0, -0.3, 0); _pp.normalize(); _pp.x += door.nx * 0.9; _pp.z += door.nz * 0.9; _pp.applyQuaternion(_gi);      // (the elbow in, too)
    reachHand(human, s ? -1 : 1, _t, _pp.clone(), hold);
    hand.parent.updateWorldMatrix(true, false); hand.parent.matrixWorld.decompose(_p, _q, _s); hand.quaternion.slerp(_q.invert().multiply(_fq[s]), hold);
    // and his fingers along the door, not pointing into it
    const tip = B[s ? 'finger3-3.R' : 'finger3-3.L']; if (!tip) continue; hand.updateWorldMatrix(false, true); at(hand, _p); at(tip, _w).sub(_p).normalize();
    const n = _w.x * door.nx + _w.z * door.nz; if (n > -0.05 || (_p.x - door.x) * door.nx + (_p.z - door.z) * door.nz < 0) continue;
    _pp.copy(_w); _pp.x -= n * door.nx; _pp.z -= n * door.nz; _pp.addScaledVector(_h.copy(_p).sub(at(hand.parent, _k)).normalize(), 0.4); { const m = _pp.x * door.nx + _pp.z * door.nz; if (m < 0) { _pp.x -= m * door.nx; _pp.z -= m * door.nz; } } _pp.normalize();
    _q3.setFromUnitVectors(_w, _pp); hand.getWorldQuaternion(_q2).premultiply(_q3); hand.parent.getWorldQuaternion(_q); hand.quaternion.slerp(_q.invert().multiply(_q2), hold);
  }
  human.group.updateMatrixWorld(true);
}
/** How far the door of this car (closed) leans in over the line of its hinge, in bands of 6 cm up from its foot: its window frame stands well inside its panel. */
const leans = new Map(), BAND = 0.06;
function lean(car, y) {
  let L = leans.get(car.model);
  if (!L) {
    L = []; leans.set(car.model, L); const P = car.door.pivot; car.group.updateMatrixWorld(true); _H.copy(P.matrixWorld).invert(); const g = _m.copy(car.group.matrixWorld).invert(), M = new THREE.Matrix4(), N = new THREE.Matrix4(), v = new THREE.Vector3();
    P.traverse((o) => { if (!o.isMesh) return; const A = o.geometry.attributes.position; M.multiplyMatrices(_H, o.matrixWorld); N.multiplyMatrices(g, o.matrixWorld);
      for (let i = 0; i < A.count; i++) { const h = Math.floor(v.fromBufferAttribute(A, i).applyMatrix4(N).y / BAND); v.fromBufferAttribute(A, i).applyMatrix4(M); if (h >= 0 && h < 40 && v.z > -car.door.len - 0.05) L[h] = Math.min(0.36, Math.max(L[h] || 0, -v.x)); } });
  }
  let m = 0; for (let h = Math.floor((y - 0.08) / BAND); h <= Math.floor((y + 0.12) / BAND); h++) m = Math.max(m, L[h] || 0); return m;
}
/** The open door as an upright panel: from its hinge (x, z) along (ux, uz) to its tip, (nx, nz) towards the seat's side of it; y0..y1 its height. */
const door = { on: false, x: 0, z: 0, ux: 0, uz: 0, nx: 0, nz: 0, sn: 0, cs: 1, len: 0, y0: 0, y1: 0 };
/** Point `p` (world) at least `gap` off the door: to the seat's side of it along the panel, and straight away from its edge beyond that. Returns whether it had to move. */
function off(p, gap) {
  if (!door.on || p.y > door.y1) return false; const dx = p.x - door.x, dz = p.z - door.z, a = dx * door.ux + dz * door.uz, d = dx * door.nx + dz * door.nz; if (a < 0.02 || d >= gap || d < -0.6) return false;
  if (a <= door.len) { p.x += door.nx * (gap - d); p.z += door.nz * (gap - d); return gap - d > 0.001; }
  const e = a - door.len, l = Math.hypot(e, d); if (l >= gap) return false; const k = gap / Math.max(l, 0.02) - 1; p.x += (door.ux * e + door.nx * d) * k; p.z += (door.uz * e + door.nz * d) * k; return true;
}
/** A hand not out through the gap at the hinge: ahead of it he keeps to the inner side of the car's own flank. */
function inside(p, gap) {
  if (!door.on || p.y > door.y1) return false; const dx = p.x - door.x, dz = p.z - door.z, f = dx * door.sn + dz * door.cs, l = dx * door.cs - dz * door.sn; if (f < -0.12 || f > 0.8 || l < -gap || l > 0.4) return false;
  p.x -= door.cs * (l + gap); p.z += door.sn * (l + gap); return true;
}
/** The door swings open towards him: he goes back from its edge, as long as he is still on the outer side of it and near enough to the end. */
function back(p, gap) {
  const dx = p.x - door.x, dz = p.z - door.z, a = dx * door.ux + dz * door.uz, d = dx * door.nx + dz * door.nz; if (d >= 0 || d < -0.6 || a > door.len || a < door.len - 0.45 - Math.max(0, -d)) return false;
  const k = door.len + gap * Math.max(0, 1 + d / 0.6) - a; p.x += door.ux * k; p.z += door.uz * k; return true;
}
const STEP = { car: null, tc: 0, x: 0, z: 0 };
const BODY = [['Hips', 0.3], ['Chest', 0.32], ['LeftUpperArm', 0.27], ['RightUpperArm', 0.24], ['Head', 0.29]];      // (how far the middle of each stays from it, m)
/** Where the door is now; and he keeps clear of it, a step further back beside a car whose door is hung further back than the clip's. */
function doorSide(human, car, fit, open, tc) {
  const d = car.door, angle = open * (d?.max || 0); door.on = angle > 0.02; if (!door.on) return;
  const sn = Math.sin(car.heading), cs = Math.cos(car.heading), ua = Math.sin(angle), ub = -Math.cos(angle), na = -Math.cos(angle), nb = -Math.sin(angle), y = car.group.position.y;
  door.x = car.x + cs * d.x + sn * d.z; door.z = car.z - sn * d.x + cs * d.z; door.ux = cs * ua + sn * ub; door.uz = -sn * ua + cs * ub; door.nx = cs * na + sn * nb; door.nz = -sn * na + cs * nb; door.len = d.len; door.sn = sn; door.cs = cs;
  door.y0 = y + d.y0; door.y1 = fit.roof < 3 ? y + 2 : y + d.top + 0.04;
  _t.setFromMatrixPosition(human.bones.Hips.matrixWorld); _h.copy(_t).applyMatrix4(_inv); const w = ramp(_h.x, fit.win.x - 0.25, fit.win.x + 0.05); if (w <= 0) return;
  let mx = 0, mz = 0;
  for (const [b, gap] of BODY) { _t.setFromMatrixPosition(human.bones[b].matrixWorld); _t.x += mx; _t.z += mz; const x = _t.x, z = _t.z; const r = b === 'Head' ? Math.max(gap, lean(car, _t.y + 0.08 - y) + 0.19) : gap; if (back(_t, gap) || off(_t, r)) { mx += (_t.x - x) * w; mz += (_t.z - z) * w; } }
  if (tc !== undefined) { // (over a moment: he steps, he does not jump)
    if (STEP.car !== car || tc < STEP.tc) { STEP.car = car; STEP.x = STEP.z = 0; STEP.tc = tc; }
    const k = 1 - Math.exp(-16 * (tc - STEP.tc)); STEP.tc = tc; mx = STEP.x += (mx - STEP.x) * k; mz = STEP.z += (mz - STEP.z) * k;
  }
  if (!mx && !mz) return; human.group.position.x += mx; human.group.position.z += mz; human.group.updateMatrixWorld(true);
  for (const s of [0, 1]) { _ft[s].x += mx; _ft[s].z += mz; _kn[s].x += mx; _kn[s].z += mz; }
}
/** The same for a motorbike: over the saddle where he sits on this one, and a little further back while he swings his leg over a bike whose bars stand at his face's height. */
export function mountFit(human, car, tc, end, on) {
  const s = SADDLE[car.model]; if (!s) return; const k = on ? ramp(tc, 0, 0.35) : 1 - ramp(tc, end - 0.7, end - 0.1), e = car.model === 'chopper' ? 0.16 * (on ? ramp(tc, 0, 0.3) * (1 - ramp(tc, 0.6, 0.95)) : ramp(tc, 0.15, 0.4) * (1 - ramp(tc, end - 0.5, end))) : 0;
  const z = s[1] * k - e, sn = Math.sin(car.heading), cs = Math.cos(car.heading), up = s[0] * (on ? ramp(tc, end * 0.45, end * 0.7) : 1 - ramp(tc, end * 0.3, end * 0.6));
  human.group.position.x += sn * z; human.group.position.z += cs * z; human.group.position.y += up;
  if (on && car.model === 'chopper') { const q = human.bones.Spine.quaternion; q.multiply(_q.setFromAxisAngle(_ax.set(1, 0, 0), -0.26 * ramp(tc, 0.5, 0.8))); }      // (his face behind the grip as he sits down: the bike still leans on its stand)
  human.group.updateMatrixWorld(true);
}
const CROWN = 0.17;                                              // from the joint of his head to the top of his hair (m)
