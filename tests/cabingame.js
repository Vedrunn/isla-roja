// The cars' cabins in the running game: Calvin at the wheel of every model, seen from his own eyes and from outside, by day and by night.
//   const Q = await (await import('/tests/cabingame.js')).boot(); await Q.sheet('fp_day', ['sedan', 'coupe'], ['fp', 'fpdown'], 12)
import { boot as bootCrash } from './crash-game.js';
import * as THREE from 'three';
export const CARS = ['taxi', 'sedan', 'coupe', 'cabrio', 'muscle', 'volga', 'chevy', 'police', 'jeep'];
// fp: by the player's own camera, turned (yaw, pitch); the others: from a spot in the car's frame at another, with the open door and the colour of the light as they are
const VIEWS = {
  fp: { fp: [0, 0] }, fpwheel: { fp: [0, 0.42] }, fpdown: { fp: [0, 0.95] }, fpright: { fp: [-1.25, 0.3] }, fpleft: { fp: [1.2, 0.3] }, fpback: { fp: [-2.6, 0.2] }, chase: { chase: 1 },
  side: { from: [2.6, 1.35, 0.6], at: [0.2, 0.95, 0.1], fov: 42 }, front: { from: [1.0, 1.75, 3.4], at: [0.1, 0.95, 0], fov: 34 }, off: { from: [-2.4, 1.6, 0.9], at: [0.2, 0.9, 0.1], fov: 42 }, rear: { from: [-0.9, 1.9, -3.4], at: [0, 0.95, 0], fov: 36 },
};
export async function boot() {
  const C = window.C?.G ? window.C : await bootCrash(), G = C.G, T = C.T, store = (await import('/src/prefs.js')).store, Q = { C, G, T, errors: T.errors }, cam = G.gfx.camera, r = G.gfx.r;
  const real = T.real.render.bind(G.gfx), first = (on) => { const g = store.get.bind(store); Q.get ??= g; store.get = (k) => (k === 'camFar' ? (on ? 'first' : false) : Q.get(k)); };
  G.gfx.forced = true; G.gfx.measure = () => {}; G.gfx.resolution = () => {};
  Q.hour = (h) => { G.clock.set(h); };
  Q.car = (model, o = {}) => { C.empty(); T.clear(); for (const p of G.peds?.list || []) void p; const c = C.car(model, C.road.l * 0.5, o.side || 0, 0, 0); if (o.sit !== false) C.drive(c, o.v || 0); return (Q.at = c); };
  Q.pose = (view) => { const c = Q.at, V = VIEWS[view], M = c.group.matrixWorld; if (V.fp || V.chase) return; cam.position.set(...V.from).applyMatrix4(M); cam.fov = V.fov; cam.updateProjectionMatrix(); cam.lookAt(new THREE.Vector3(...V.at).applyMatrix4(M)); cam.updateMatrixWorld(true); };
  Q.take = (view, steps = 40) => {
    const V = VIEWS[view], c = Q.at; first(!!V.fp); for (let i = 0; i < steps; i++) { G.rig.yaw = c.heading + (V.fp?.[0] || 0); G.rig.pitch = V.fp?.[1] || 0; G.rig.idle = 0; if (c.vF < 0.2 && !Q.go) { c.vx = c.vz = 0; } G.advance(1); }
    c.group.updateMatrixWorld(true); Q.pose(view); real(1 / 60); Q.pose(view); real(1 / 60);
  };
  /** A sheet of pictures, a row of views for each car, saved by tests' server as <name>.jpg. */
  Q.sheet = async (name, models, views, hour = 12, w = 640, cols = views.length, o = {}) => {
    Q.hour(hour); const h = Math.round(w * r.domElement.height / r.domElement.width), cv = document.createElement('canvas'), n = models.length * views.length; cv.width = w * cols; cv.height = h * Math.ceil(n / cols); const x = cv.getContext('2d'); let i = 0; const said = [];
    for (const m of models) { const c = Q.car(m, o); Q.take(views[0], 90); if (o.each) await o.each(c); for (const v of views) { Q.take(v, 30); x.drawImage(r.domElement, (i % cols) * w, Math.floor(i / cols) * h, w, h); i++; } said.push(`${m} level ${c.interior?.level}`); await new Promise((f) => setTimeout(f)); }
    const b = await new Promise((f) => cv.toBlob(f, 'image/jpeg', 0.9)); await fetch(`/__save/${name}.jpg`, { method: 'POST', body: b }); return said.join(', ') + (T.errors.length ? ` ERRORS ${[...new Set(T.errors)].join(' ; ')}` : '');
  };
  /** Calvin gets into each car and out of it again, by the F key: pictures at `ins` and `outs` seconds after the key, a row for each car; what became of him is returned. */
  Q.board = async (name, models, ins = [0.35, 0.7, 1.05, 1.6], outs = [0.35, 0.8], w = 420, from = [2.7, 1.75, 1.5]) => {
    Q.hour(11); const cols = ins.length + outs.length, h = Math.round(w * r.domElement.height / r.domElement.width), cv = document.createElement('canvas'), x = cv.getContext('2d'), said = []; cv.width = w * cols; cv.height = h * models.length; first(false);
    const key = (d) => dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: 'KeyF', key: 'f', bubbles: true })), step = (n) => { for (let i = 0; i < n; i++) { G.advance(1); } };
    for (const [row, m] of models.entries()) {
      const c = Q.car(m, { sit: false }), M = c.group.matrixWorld, put = new THREE.Vector3((c.spec.wid || 1.9) / 2 + 0.75, 0, 0.1); step(5); c.group.updateMatrixWorld(true); put.applyMatrix4(M); T.put(put.x, put.z); G.player.heading = c.heading + Math.PI; step(10); let col = 0;
      const film = (ts) => { key(1); step(2); key(0); let t = 2 / 60; for (const q of ts) { const n = Math.max(1, Math.round((q - t) * 60)); step(n); t += n / 60; c.group.updateMatrixWorld(true); for (let k = 0; k < 2; k++) { cam.position.set(...from).applyMatrix4(M); cam.fov = 40; cam.updateProjectionMatrix(); cam.lookAt(new THREE.Vector3(0.4, 1.0, 0.1).applyMatrix4(M)); real(1 / 60); } x.drawImage(r.domElement, col++ * w, row * h, w, h); } };
      film(ins); step(90); const inside = G.player.inCar === c; film(outs); step(150); said.push(`${m}: in ${inside}, out ${!G.player.inCar}, hp ${Math.round(G.combat.health)}`); await new Promise((f) => setTimeout(f, 0));
    }
    const b = await new Promise((f) => cv.toBlob(f, 'image/jpeg', 0.9)); await fetch(`/__save/${name}.jpg`, { method: 'POST', body: b }); return said.join('; ') + (T.errors.length ? ` ERRORS ${[...new Set(T.errors)].join(' ; ')}` : '');
  };
  /** He shoots out of each car while it stands: to his left, forwards and to his right; seen from outside and from the front. */
  Q.lean = async (name, models, ways = [1.25, 0.15, -1.3], w = 480) => {
    Q.hour(11); const cols = ways.length * 2, h = Math.round(w * r.domElement.height / r.domElement.width), cv = document.createElement('canvas'), x = cv.getContext('2d'), said = []; cv.width = w * cols; cv.height = h * models.length; const I = G.input, held = I.held; let on = false; I.held = (id) => (id === 'vehAim' ? on : held.call(I, id));
    G.combat.giveAll(); for (const [row, m] of models.entries()) {
      const c = Q.car(m), M = c.group.matrixWorld; first(false); let col = 0, ok = 0;
      for (const way of ways) { on = true; for (let i = 0; i < 70; i++) { G.rig.yaw = c.heading + way; G.rig.pitch = 0.05; G.rig.idle = 0; c.vx = c.vz = 0; G.advance(1); } ok += G.combat.driveBy ? 1 : 0; c.group.updateMatrixWorld(true);
        for (const [f, at] of [[[2.5, 1.7, 1.9], [0.3, 1.1, 0.1]], [[-0.6, 1.9, 2.9], [0.3, 1.1, 0]]]) { const up = m === 'jeep' ? 0.6 : 0; for (let k = 0; k < 2; k++) { cam.position.set(f[0], f[1] + up, f[2]).applyMatrix4(M); cam.fov = 36; cam.updateProjectionMatrix(); cam.lookAt(new THREE.Vector3(at[0], at[1] + up, at[2]).applyMatrix4(M)); real(1 / 60); } x.drawImage(r.domElement, col++ * w, row * h, w, h); }
        on = false; for (let i = 0; i < 20; i++) G.advance(1); }
      said.push(`${m} ${ok}/${ways.length}`); await new Promise((f) => setTimeout(f, 0));
    }
    I.held = held; const b = await new Promise((f) => cv.toBlob(f, 'image/jpeg', 0.9)); await fetch(`/__save/${name}.jpg`, { method: 'POST', body: b }); return said.join('; ') + (T.errors.length ? ` ERRORS ${[...new Set(T.errors)].join(' ; ')}` : '');
  };
  return (window.Q = Q);
}
