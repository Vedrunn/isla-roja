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
  return (window.Q = Q);
}
