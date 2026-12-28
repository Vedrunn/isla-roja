// What happens to the cabins in a crash and a fire, on the plate of tests/crashlab.html: const T = await import('/tests/cabinlab.js'); await T.burnt(LAB), await T.doors(LAB), T.cost(LAB).
import { burnOut } from '/src/wreck.js';
export const CARS = ['sedan', 'coupe', 'muscle', 'volga', 'chevy', 'police', 'cabrio', 'jeep'];
const save = async (name) => { const b = await new Promise((r) => document.querySelector('canvas').toBlob(r, 'image/jpeg', 0.92)); await fetch('/__save/' + name, { method: 'POST', body: b }); };
const view = (c, from, fov) => ({ at: [c.x, c.model === 'jeep' ? 1.4 : 0.95, c.z], from, fov });
const row = (L, models = CARS) => { L.clear(); return models.map((n, i) => L.car(n, i * 9, 0, 0, 0, { driver: null })); };
const shot = (L, A, from, fov, name) => { const v = A.map((c) => view(c, from, fov)); L.shot(v, 350, 290, 4); L.shot(v, 350, 290, 4); return save(name); };
export async function burnt(L) { const A = row(L); for (const c of A) burnOut(c, L.scene); L.run(0.6); await shot(L, A, [2.9, 1.1, 1.0], 38, 'd_burnt.jpg'); await shot(L, A, [-2.2, 1.6, 0.2], 40, 'd_burnt2.jpg'); return A.map((c) => !!c.interior?.burnt).join(); }
export async function doors(L) {
  const A = row(L); A.slice(0, 4).forEach((c) => L.stages.setStage(c.frame, L.stages.ZONES.indexOf('front'), 25)); L.run(0.2); L.shot(A.map((c) => view(c, [1.9, 1.2, 0.3], 34)), 350, 290, 4); L.run(0.2);
  for (const c of A) if (c.door) { const p = c.damage || L.Damage.of(c); p.part('doorL', 2); p.part('doorR', 2); } L.run(1); await shot(L, A, [2.8, 0.9, 0.4], 38, 'd_off_left.jpg'); await shot(L, A, [-2.8, 0.9, 0.4], 38, 'd_off_right.jpg'); return A.length;
}
/** What it costs to bend a car (ms), with its cabin and without: from beside it and from 14 m. */
export function cost(L) {
  const T = {}; for (const n of CARS) for (const near of [1, 0]) for (const cab of [0, 1, 1, 0]) {
    const [c] = row(L, [n]); L.shot([view(c, near ? [1.9, 1.2, 0.3] : [14, 4, 3], 34)], 200, 150, 1); const d = L.Damage.of(c); if (!cab) d.pieces = d.pieces.filter((p) => !p.cab);
    L.stages.setStage(c.frame, L.stages.ZONES.indexOf('front'), 12); const t = performance.now(); d.bend(true); (T[`${n}${near ? ' near' : ' far'}${cab ? ' cabin' : ' bare'}`] ??= []).push(+(performance.now() - t).toFixed(1));
  } L.clear(); return T;
}
