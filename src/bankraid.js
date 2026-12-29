// What the vault's alarm brings (bank.js): police cars drawn across the street on both sides of the bank, and men who come in
// after him, by the front door, round the counter and into the vault. The streets' graph knows nothing of the inside of a
// house, so while he is in there they find their way by a fine grid of the hall, spreading out from where he is.
import { circleContacts } from './world.js';
import { dist } from './util.js';

const CELL = 0.5, X0 = -26, X1 = 48, Y0 = -16, Y1 = 21;   // the part of the bank's frame the grid covers (m): the pavement, the hall, the vault
const NX = Math.ceil((X1 - X0) / CELL), NY = Math.ceil((Y1 - Y0) / CELL), ROOM = 0.4;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const CARS_AFTER = 3, MEN_AFTER = 10;                     // s after the bells
const BARRICADES = [-6, 28], MEN = [[-3, -3], [25, -3], [-5, -4], [27, -4], [-7, -3], [29, -3]];
const hits = [];

export class Raid {
  constructor(bank) {
    this.bank = bank; this.on = false; this.t = 0;
    this.field = new Float32Array(NX * NY); this.wall = new Int8Array(NX * NY);
  }
  start() { Object.assign(this, { on: true, t: 0, cars: false, men: false, inside: false, near: false, ping: 0, stale: 0, age: 0 }); this.wall.fill(0); }
  stop() { this.on = false; }

  update(dt, inside) {
    if (!this.on) return;
    const G = this.bank.G, W = G.wanted;
    if (!W.level) { this.on = false; return; }               // (he has shaken them off)
    this.t += dt; this.inside = inside;
    const P = G.playerPos(), [ci, cj] = this.cell(P.x, P.z); this.near = ci >= 0 && cj >= 0 && ci < NX && cj < NY;
    if (!this.cars && this.t > CARS_AFTER) { this.cars = true; this.cordon(); }
    if (!this.men && this.t > MEN_AFTER) { this.men = true; this.squad(); }
    if ((this.age -= dt) <= 0) { this.age = 2; this.wall.fill(0); }   // (the doors may have moved)
    if ((this.stale -= dt) <= 0) { this.stale = 0.4; this.spread(); }
    // while their men are on their feet in there with him, nobody has lost track of him
    if (inside && (this.ping -= dt) <= 0) { this.ping = 1; if (G.combat.officers.list.some((o) => o.raid && o.mode !== 'down')) W.sighting(); }
  }

  /** Is there a wall, a counter or a car where cell (i, j) is? */
  blocked(i, j) {
    if (i < 0 || j < 0 || i >= NX || j >= NY) return true;
    const k = j * NX + i;
    if (!this.wall[k]) { const [x, z] = this.bank.W(X0 + (i + 0.5) * CELL, Y0 + (j + 0.5) * CELL); this.wall[k] = circleContacts(this.bank.G.grid, x, z, ROOM, hits).length ? 2 : 1; }
    return this.wall[k] === 2;
  }
  cell(x, z) { const [px, py] = this.bank.B(x, z); return [Math.floor((px - X0) / CELL), Math.floor((py - Y0) / CELL)]; }

  /** How far every free cell is from him, going round what is in the way. */
  spread() {
    const P = this.bank.G.playerPos(), F = this.field.fill(Infinity), queue = [], [pi, pj] = this.cell(P.x, P.z);
    const ci = Math.max(0, Math.min(NX - 1, pi)), cj = Math.max(0, Math.min(NY - 1, pj));   // (gone off down the street: towards him as far as the grid goes)
    for (let r = 0; r < 4 && !queue.length; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) if (!this.blocked(ci + di, cj + dj)) { const k = (cj + dj) * NX + ci + di; if (F[k]) { F[k] = 0; queue.push(k); } }
    for (let h = 0; h < queue.length; h++) {
      const k = queue[h], i = k % NX, j = (k - i) / NX;
      for (const [di, dj] of STEPS) {
        const a = i + di, b = j + dj, n = b * NX + a, v = F[k] + (di && dj ? 1.414 : 1);
        if (this.blocked(a, b) || F[n] <= v || (di && dj && (this.blocked(i + di, j) || this.blocked(i, j + dj)))) continue;
        F[n] = v; queue.push(n);
      }
    }
  }

  /** Where `o`, on foot and after him, should step next: null if the grid has nothing to tell him (the streets will do). */
  way(o) {
    if (!this.on) return null;
    let [i, j] = this.cell(o.x, o.z);
    // (for getting in after him, and, once in, for getting out again: the street graph would walk them into the walls)
    if (i < 0 || j < 0 || i >= NX || j >= NY || !(this.inside || this.bank.within(...this.bank.B(o.x, o.z)))) return null;
    const F = this.field, at = (a, b) => (a < 0 || b < 0 || a >= NX || b >= NY ? Infinity : F[b * NX + a]);
    for (let n = 0; n < 2; n++) {   // two cells downhill
      let bi = i, bj = j, bv = at(i, j);
      for (const [di, dj] of STEPS) { if (di && dj && (this.blocked(i + di, j) || this.blocked(i, j + dj))) continue; const v = at(i + di, j + dj); if (v < bv) { bv = v; bi = i + di; bj = j + dj; } }
      if (bi === i && bj === j) break;
      i = bi; j = bj;
    }
    if (at(i, j) === Infinity) return null;
    if (at(i, j) === 0) { if (!this.near) return null; const P = this.bank.G.playerPos(); return [P.x, P.z]; }
    return this.bank.W(X0 + (i + 0.5) * CELL, Y0 + (j + 0.5) * CELL);
  }

  /** The street in front at frame x `px`: the nearest stretch of road running along the facade there. */
  street(px) {
    const G = this.bank.G, N = G.graph.nodes, [cx, cz] = this.bank.W(px, -8);
    let best = null;
    for (const [a, b] of G.graph.edgesNear(cx, cz, 0, 90, [])) {
      const [ax, ay] = this.bank.B(N[a].x, N[a].z), [bx, by] = this.bank.B(N[b].x, N[b].z);
      if (Math.abs(bx - ax) < 0.9 * Math.hypot(bx - ax, by - ay)) continue;
      const t = (px - ax) / (bx - ax), y = ay + (by - ay) * t;
      if (t < -0.05 || t > 1.05 || y > 0 || y < -28 || (best && y < best.y)) continue;
      best = { a, b, y };
    }
    return best;
  }

  /** Two cars nose to tail across the street at each end of the bank, and two men behind each pair. */
  cordon() {
    const bank = this.bank, G = bank.G;
    for (const at of BARRICADES) {
      const out = Math.sign(at - 11);
      let x, z, road = null;
      for (const off of [0, 5, 10, -5, 15, 20, 25]) {   // (further out if traffic stands there)
        road = this.street(at + out * off); if (!road) continue;
        [x, z] = bank.W(at + out * off, road.y);
        if (!G.cars.some((c) => dist(c.x, c.z, x, z) < 8)) break;   // (not on top of the traffic)
        road = null;
      }
      if (!road) continue;
      const N = G.graph.nodes, A = N[road.a], B = N[road.b], len = Math.hypot(B.x - A.x, B.z - A.z) || 1, dx = (B.x - A.x) / len, dz = (B.z - A.z) / len, w = G.graph.width(road.a, road.b);
      const [ix, iz] = bank.W(at + out, road.y), far = Math.sign((ix - x) * dx + (iz - z) * dz) || 1;   // (which way along the road is away from the bank)
      for (const s of [-1, 1]) {
        const { car } = G.spawnAI({ model: 'police', cruise: 11, from: road.a, to: road.b, t: 0.5 }), u = G.police.cops.at(-1), side = Math.min(w * 0.25, 3.6) * s;
        const cx = x - dz * side + dx * s * 0.8, cz = z + dx * side + dz * s * 0.8;
        car.place(cx, cz, Math.atan2(dx, dz) + Math.PI / 2);
        car.traffic = true; u.role = 'cordon'; u.state = 'block'; u.driver.waitT = 1e6;
        const mx = cx + dx * far * 1.9, mz = cz + dz * far * 1.9, [doorX, doorZ] = bank.W(11, 0);
        if (!G.grid.pointIn(mx, mz)) G.combat.officers.add(mx, mz, { mode: 'chase', cordon: true, aware: 1, heading: Math.atan2(doorX - mx, doorZ - mz) });
      }
    }
  }

  /** The men who go in: up the pavement from both sides. */
  squad() {
    const bank = this.bank, G = bank.G, [doorX, doorZ] = bank.W(11, 0);
    for (const [px, py] of MEN) {
      const [x, z] = bank.W(px, py);
      if (!G.grid.pointIn(x, z)) G.combat.officers.add(x, z, { mode: 'chase', raid: true, aware: 1, heading: Math.atan2(doorX - x, doorZ - z) });
    }
  }
}
