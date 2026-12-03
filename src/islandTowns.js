// Trinidad and Santiago de Cuba, as street-grid districts for the same generator that builds Havana.
import { EXTRA } from './world.js';
import { K } from './islandData.js';

const L = (p, w = 7) => ({ p, w });
const V = (p, w) => ({ p, w, virtual: true });
const lines = (a, b, step, ws) => { const out = []; let i = 0; for (let p = a; p <= b + 0.01; p += step, i++) out.push(L(p, ws[i % ws.length])); return out; };
const at = (c, pts) => pts.map(([x, z]) => [c[0] + x, c[1] + z]);

export function registerTowns() {
  EXTRA.length = 0; const n0 = EXTRA.length;
  const T = K(7.0, 2.75), S = K(10.05, 3.28);
  // Trinidad: cobbled colonial grid round the Plaza Mayor, red-tile roofs
  EXTRA.push({
    id: 'trinidad', name: 'TRINIDAD', style: 'vieja', low: true, origin: T, angle: 0.15,
    xs: [V(-340, 12), ...lines(-310, 310, 28, [7, 7, 8]), V(340, 12)], zs: [V(-270, 12), ...lines(-240, 240, 24, [7, 7, 8]), V(270, 12)],
    poly: at(T, [[-330, -70], [-210, -215], [0, -255], [205, -220], [330, -75], [305, 120], [125, 235], [-150, 230], [-300, 130]]), edgeW: [10, 10, 10, 10, 10, 10, 10, 10, 10],
    special: { at: [[at(T, [[0, 0]])[0], 'plaza'], [at(T, [[56, -24]])[0], 'park'], [at(T, [[-84, 48]])[0], 'park'], [at(T, [[120, 70]])[0], 'cathedral']] },
  });
  // Santiago: a bigger, hillier grid, turned to follow the bay
  EXTRA.push({
    id: 'santiago', name: 'SANTIAGO DE CUBA', style: 'habana', origin: S, angle: 0.5,
    xs: [V(-360, 14), ...lines(-330, 330, 32, [8, 8, 12]), V(360, 14)], zs: [V(-250, 14), ...lines(-220, 220, 28, [8, 12, 8]), V(250, 14)],
    poly: at(S, [[-350, -40], [-250, -190], [0, -235], [250, -190], [350, -30], [300, 140], [100, 235], [-180, 220], [-330, 120]]), edgeW: [12, 12, 12, 12, 12, 12, 12, 12, 12],
    special: { at: [[at(S, [[0, 0]])[0], 'plaza'], [at(S, [[-60, -70]])[0], 'park'], [at(S, [[80, 60]])[0], 'park'], [at(S, [[-150, 50]])[0], 'cathedral']] },
  });
  // (Havana itself, Vedado, Miramar, Cerro and the rest, is the city plan in world.js)
  for (const d of EXTRA) d.island = true; // streets and blocks keep to dry land
}
