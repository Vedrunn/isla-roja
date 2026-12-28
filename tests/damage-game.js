// Weapons on cars in the running game (not in the laboratory of damagelab.js). On a freshly loaded page:
//   const C = await (await import('/tests/crash-game.js')).boot(), D = (await import('/tests/damage-game.js')).make(C); D.sheet(3); D.hit('sedan', { pitch: 0.1 });
import * as THREE from 'three';
import { flushMarks } from '/src/physics/marks.js';
import { MOVES } from '/src/melee.js';

export function make(C) {
  const G = C.G, D = { G }, R = G.gfx.r, at = (c, x, y, z) => { c.syncMesh(0, true); c.body.updateWorldMatrix(true, false); return new THREE.Vector3(x, y, z).applyMatrix4(c.body.matrixWorld); }; let cv = null, X = 0, W = 480, H = 360, cols = 3;
  D.sheet = (c = 3, rows = 2, w = 480, h = 360) => { cv ||= document.createElement('canvas'); cols = c; W = w; H = h; X = 0; cv.width = w * c; cv.height = h * rows; return cv; };
  /** One more picture on the sheet: from `eye` to `look` (world). */
  D.pic = (look, eye, fov = 40) => {
    const cam = G.gfx.camera, keep = [cam.position.clone(), cam.quaternion.clone(), cam.fov, cam.aspect, cam.far]; cam.position.copy(eye); cam.fov = fov; cam.aspect = W / H; cam.updateProjectionMatrix(); cam.lookAt(look); cam.updateMatrixWorld(true);
    for (const c of G.cars) { c.group.visible = true; c.syncMesh(0, true); } if (!D.lit) { G.gfx.light(G.playerPos()); D.lit = true; } cam.far = 70; cam.updateProjectionMatrix(); flushMarks(R); R.setPixelRatio(1); R.setSize(W, H, false); R.render(G.scene, cam); cv.getContext('2d').drawImage(R.domElement, (X % cols) * W, Math.floor(X / cols) * H, W, H); X++;
    cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); cam.fov = keep[2]; cam.aspect = keep[3]; cam.far = keep[4]; cam.updateProjectionMatrix();
  };
  D.save = async (name) => { const b = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9)); await fetch('/__save/' + name, { method: 'POST', body: b }); };
  D.weapon = (id) => { const K = G.combat, i = K.ammo.length && [...Array(K.ammo.length).keys()].find((n) => { K.index = n; return K.weapon.id === id; }); K.index = i ?? 0; return K.weapon.id; };
  /** An empty street, a car across it, and Calvin beside it: at (`x`, `z`) in the car's frame, looking at it. */
  D.place = (model, x = 1.75, z = 0, turn = 0) => {
    C.empty(); const c = C.car(model, 40, 0, 0, 0), p = G.player; G.advance(1); const q = at(c, x, 0, z); C.T.put(q.x, q.z); p.heading = Math.atan2(c.x - q.x, c.z - q.z); if (Math.abs(z) < c.spec.len / 2) p.heading = c.heading + (x > 0 ? -Math.PI / 2 : Math.PI / 2); p.heading += turn; p.sync(); G.rig.yaw = p.heading; G.rig.pitch = 0.1; G.advance(2); return c;
  };
  /** He throws one blow with the camera at `pitch`; `at` (0..1 of the move): when pictures are taken. */
  D.blow = (pitch = 0.1, shots = [], heavy = false, view = null) => {
    const K = G.combat, p = G.player, m = K.melee; G.rig.yaw = p.heading; G.rig.pitch = pitch; K.startMove(heavy ? 'heavy' : K.nextMove(null)); const id = m.id, mv = MOVES[id], want = [...shots]; let n = 0, far = null;
    while (m.id && n++ < 200) {
      G.rig.yaw = p.heading; G.rig.pitch = pitch; const t = K.cars.at; G.advance(1); const u = m.id ? m.t / mv.len : 1;
      if (want.length && u >= want[0]) { want.shift(); const base = p.mesh.position.y, s = Math.sin(p.heading), c = Math.cos(p.heading), [a, h, b] = view || [1.7, 1.35, 0.5]; D.pic(new THREE.Vector3(p.x + s * 0.55, base + 0.95, p.z + c * 0.55), new THREE.Vector3(p.x + s * b + c * a, base + h, p.z + c * b - s * a), 48); }
      if (u >= mv.hit && !far) { const b = p.human.bones[/kick|round/.test(id) ? 'RightFoot' : ['jab', 'hook'].includes(id) ? 'LeftHand' : 'RightHand'], v = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); far = K.cars.at || t ? +Math.hypot(v.x - (K.cars.at || t).x, v.y - (K.cars.at || t).y, v.z - (K.cars.at || t).z).toFixed(3) : 'no car'; }
    }
    return { id, far, d: K.cars.at && +K.cars.at.d.toFixed(2), h: K.cars.at && +K.cars.at.h.toFixed(2) };
  };
  D.look = (c, x, y, z, from, fov = 36) => D.pic(at(c, x, y, z), at(c, x + from[0], y + from[1], z + from[2]), fov);
  return D;
}

const later = () => new Promise((r) => setTimeout(r, 0));
/** The checks that need no picture. Each returns { ok, ... }. */
export async function checks(D, C, only = null, log = () => {}) {
  const G = D.G, B = await import('/src/ballistics.js'), H = await import('/src/carhits.js'), { Damage } = await import('/src/cardamage.js'), { markStats } = await import('/src/physics/marks.js'), out = {}, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const spot = (c, x, y, z) => { c.syncMesh(0, true); c.body.updateWorldMatrix(true, false); return V(x, y, z).applyMatrix4(c.body.matrixWorld); };
  const shot = (c, at, from, gun = 'pistol', dmg = 34) => { const a = spot(c, ...at), o = spot(c, at[0] + from[0], at[1] + from[1], at[2] + from[2]), d = a.clone().sub(o).normalize(), hit = B.trace(G, G.combat.officers, o, d, 80); B.apply(G, G.combat, hit, dmg, gun); return hit; };
  const T = {
    /** Shots at the door, over the bonnet, through a window at the driver, at a tyre. */
    shots() {
      const c = D.place('sedan', 6, 0), r = {}; const h0 = c.health; let t = performance.now(); r.door = shot(c, [0.95, 0.6, 0.1], [5, 0.4, 0]).kind; r.firstMs = +(performance.now() - t).toFixed(2); r.lost = +(h0 - c.health).toFixed(1); r.marks = c.damage?.marks?.list.length;
      const miss = shot(c, [0.95, 1.12, 2.1], [5, 0, 0]); r.over = miss.target === c ? 'hit' : 'past'; const w = shot(c, [0.7, 1.2, 0.45], [5, 0.1, 0]); r.window = [w.kind, [...(c.damage.gone || [])].map((q) => q.join(':')).join()];
      t = performance.now(); for (let i = 0; i < 40; i++) shot(c, [0.95, 0.5 + (i % 7) * 0.05, -0.6 + i * 0.03], [5, 0.3, 0], 'smg', 12); r.msEach = +((performance.now() - t) / 40).toFixed(3); r.marksAfter = c.damage.marks.list.length; r.ok = r.door === 'car' && r.over === 'past' && r.marks > 0; return r;
    },
    /** A pistol's hole in a tyre lets it down over seconds, a sniper's round at once. */
    tyres() {
      const c = D.place('sedan', 6, 0), r = {}, y = 0.12, z = c.spec.wheelbase / 2; r.first = shot(c, [0.95, y, z], [5, 0.2, 0]).kind; r.rate = +c.airLoss[0].toFixed(2); r.at = []; const p0 = c.body.position.y; for (let s = 0; s < 24; s++) { G.advance(30); r.at.push(+c.flat[0].toFixed(2)); } r.seconds = r.at.findIndex((v) => v > 0.95) / 2;
      for (let i = 0; i < 12; i++) shot(c, [0.95, 0.16, z + (i % 3 - 1) * 0.08], [5, 0.2, 0], 'rifle'); r.rag = +c.rag[0].toFixed(2); { const e = D.place('volga', 6, 0); r.sniper = shot(e, [0.95, y, -e.spec.wheelbase / 2], [5, 0.2, 0], 'sniper').kind; r.now = e.flatTo[2]; } r.ok = r.first === 'tyre' && r.seconds > 1 && r.now === 1 && r.rag > 0.1; void p0; return r;
    },
    /** He goes a kilometre away and comes back: the damage is still there. */
    away() {
      const c = D.place('volga', 6, 0), p = G.player; for (let i = 0; i < 8; i++) shot(c, [0.95, 0.6, -0.5 + i * 0.12], [5, 0.3, 0], 'rifle'); D.weapon('fists'); const n = c.damage.marks.list.length, was = [p.x, p.z]; C.T.put(was[0] + 700, was[1] + 300); G.advance(90); const slotAway = c.damage?.marks?.slot, alive = G.cars.includes(c); C.T.put(...was); G.advance(60);
      const r = { before: n, alive, slotAway, after: c.damage?.marks?.list.length, slot: c.damage?.marks?.slot }; r.ok = alive && r.after === n && r.slot >= 0; return r;
    },
    /** Forty damaged cars, more than there are slots for: the ones in view have theirs. */
    many() {
      const c0 = D.place('sedan', 6, 0), A = [c0]; for (let i = 0; i < 39; i++) A.push(C.car(['sedan', 'coupe', 'volga', 'chevy', 'muscle'][i % 5], 48 + (i % 20) * 6.5, i < 20 ? -4 : 4, 0, 0)); G.advance(1); const t = performance.now(); for (const c of A) for (let k = 0; k < 4; k++) shot(c, [0.95, 0.6, -0.4 + k * 0.2], [1.6, 0.2, 0]); const ms = (performance.now() - t) / 160;
      const m = A.filter((c) => c.damage?.marks?.list.length).length, a = performance.now(); G.advance(60); const frame = (performance.now() - a) / 60; const r = { marked: m, msEach: +ms.toFixed(2), frame: +frame.toFixed(2), stats: markStats() }; r.ok = m > 30 && r.stats.slots <= 32; return r;
    },
    /** Fifty cars damaged and mended or taken away: nothing is left behind. */
    leaks() {
      const g0 = { ...G.gfx.r.info.memory }, s0 = markStats().slots, c = D.place('sedan', 6, 0); for (let i = 0; i < 50; i++) { shot(c, [0.95, 0.6, 0.1], [5, 0.3, 0]); shot(c, [0.7, 1.2, 0.45], [5, 0.1, 0]); G.advance(1); c.mend(); } C.empty(); G.advance(5); const g1 = G.gfx.r.info.memory, r = { geometries: g1.geometries - g0.geometries, textures: g1.textures - g0.textures, slots: markStats().slots - s0 }; r.ok = r.geometries < 30 && r.textures < 5 && r.slots <= 0; return r;
    },
    /** The police shooting at his car leave real holes; a wreck takes no new damage; a tank shrugs. */
    others() {
      const c = D.place('police', 6, 0), r = {}; let n = 0; const o = spot(c, 9, 1.4, 3); for (let i = 0; i < 20; i++) if (H.strayRound(G, c, o.x, o.y, o.z)) n++; r.stray = n; r.marks = c.damage?.marks?.list.length; const t = C.car('tank', 60, 0, 0, 0); G.advance(1); r.tank = shot(t, [1.5, 1, 0], [5, 0.2, 0], 'rifle').kind; r.tankFlat = Math.max(...t.flatTo); const b = C.car('chopper', 75, 0, 0, 0); G.advance(1); r.bike = shot(b, [0, 0.5, 0.1], [5, 0.2, 0], 'rifle').kind; r.bikeTyre = shot(b, [0, 0.07, b.spec.wheelbase / 2], [5, 0.1, 0], 'rifle').kind; r.bikeLoss = [...b.airLoss, ...b.flatTo]; r.ok = n > 12 && r.marks > 5 && r.tankFlat === 0 && r.bikeTyre === 'tyre' && Math.max(...b.airLoss) > 0; return r;
    },
    /** Straight on, hands off the wheel, then flat out in a bend: sound tyres, one half down, flat, on its rim. */
    driving() {
      const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true })), r = {}; let bad = '';
      for (const [name, flat, rag] of [['sound', 0, 0], ['half', 0.5, 0], ['flat', 1, 0], ['rim', 1, 1]]) {
        C.empty(); const c = C.drive(C.car('sedan', 20, 0, 0, 16), 16); if (flat) c.prepTyre(0); c.flatTo[0] = c.flat[0] = flat; c.rag[0] = rag; G.advance(1); const h0 = c.heading, x0 = c.x, z0 = c.z; key('KeyW', true); G.advance(90); const side = (c.x - x0) * Math.cos(h0) - (c.z - z0) * Math.sin(h0), v = c.speed, y = c.body.rotation.z; key('KeyD', true); const h1 = c.heading; G.advance(60); key('KeyD', false); key('KeyW', false);
        r[name] = { pull: +side.toFixed(2), speed: +v.toFixed(1), lean: +(y * 57.3).toFixed(1), turned: +((c.heading - h1) * 57.3).toFixed(0), rag: +c.rag[0].toFixed(2) }; if (![c.x, c.z, c.heading, c.body.position.y].every(Number.isFinite)) bad = 'NaN';
      }
      r.bad = bad; r.ok = !bad && Math.abs(r.sound.pull) < Math.abs(r.half.pull) && Math.abs(r.half.pull) < Math.abs(r.flat.pull) && Math.abs(r.flat.turned) < Math.abs(r.half.turned) && Math.abs(r.half.turned) < Math.abs(r.sound.turned); return r;
    },
    /** Shot up, kicked, slashed, then crashed into a wall: the marks stay and the metal bends; and shot again after it. */
    both() {
      C.empty(); const s0 = C.road.l * 0.5, c = C.car('coupe', s0 - 6, 0, 0, 0), r = {}; G.advance(2); for (let i = 0; i < 10; i++) shot(c, [-0.6 + i * 0.12, 0.7, 2.4], [0, 0.3, 5], 'rifle'); c.pierce(0, 0.2); r.before = c.damage.marks.list.length; C.wall(s0 + 12); C.drive(c, 17); G.advance(150); const D0 = c.damage; r.stage = D0.depth ?? 0; r.state = { ...D0.state }; r.after = D0.marks.list.length; r.leaking = c.airLoss[0] > 0 || c.flatTo[0] > 0;
      C.empty(); const e = C.car('coupe', 60, 0, 0, 0); G.advance(1); shot(e, [0.95, 0.6, 0.1], [5, 0.3, 0]); r.fresh = e.damage.marks.list.length; r.ok = r.before >= 5 && r.after === r.before && r.leaking && Object.keys(r.state).length > 0; return r;
    },
    /** What a frame of the game costs with nobody hurt and with thirty damaged cars, eight of them leaking and shot at all the time (ms of the simulation). */
    load() {
      const run = (hurt) => { C.empty(); const A = []; for (let i = 0; i < 30; i++) A.push(C.car(['sedan', 'coupe', 'volga', 'chevy', 'muscle'][i % 5], 48 + (i % 15) * 6.5, i < 15 ? -4 : 4, 0, 0)); G.advance(30); if (hurt) for (const c of A) for (let k = 0; k < 6; k++) shot(c, [0.95, 0.6, -0.4 + k * 0.15], [1.6, 0.2, 0]); G.advance(30); let shots = 0; const t = performance.now(); for (let f = 0; f < 180; f++) { G.advance(1); if (hurt && f % 6 === 0) { const q = performance.now(); shot(A[(f / 6) % 8], [0.95, 0.5 + (f % 7) * 0.05, -0.5 + (f % 11) * 0.1], [1.6, 0.2, 0], 'smg', 1); shots += performance.now() - q; } } return [+((performance.now() - t - shots) / 180).toFixed(2), +(shots / 30).toFixed(2)]; };
      const a = run(false), b = run(true), c = run(true), d = run(false), r = { calm: [a[0], d[0]], hurt: [b[0], c[0]], perShot: [b[1], c[1]] }; r.ok = (b[0] + c[0]) / 2 < (a[0] + d[0]) / 2 + 2; return r;
    },

  };
  for (const k of only || Object.keys(T)) { await later(); try { out[k] = T[k](); } catch (e) { out[k] = { ok: false, error: e.stack.slice(0, 600) }; } log(k, out[k]); }
  return out;
}
