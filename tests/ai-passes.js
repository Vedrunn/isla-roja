// How the traffic takes it when the player drives past: he overtakes, meets or tails one car on a straight street, so many metres of air between them, at such a speed.
//   const A = await (await import('/tests/ai-harness.js')).boot();
//   await (await import('/tests/ai-passes.js')).passes(A)         every way of passing, one line each: what the driver did about it
import { stage } from './ai-scenarios.js';
const DT = 1 / 30;
export const KINDS = [{ way: 'over', air: 5.5, v: 20 }];   // (nowhere near: what he does by himself)
for (const way of ['over', 'meet']) for (const air of [2.2, 1.2, 0.5, 0.2]) for (const v of [13, 20, 30]) KINDS.push({ way, air, v });
for (const v of [10, 14]) KINDS.push({ way: 'tail', air: 0, v });
for (const v of [13, 20, 30]) KINDS.push({ way: 'cutin', air: 0.3, v });   // (he comes from a lane away, close by, and goes out again)

/** One pass. `air`: metres between their flanks at the closest; `sway`: how much he weaves about (m). Returns the most the driver moved over (m, + is away from the player), slowed down and sped up (m/s), his moods. */
export async function pass(A, S, r, { way, air, v, sway = 0.25, model = 'sedan' }, n = 0) {
  const G = A.G, m = r.mid, L = r.lanes[0]; S.clear(m.x[m.n >> 1], m.z[m.n >> 1]); S.hits = 0; const D = S.car(r, r.len - 60, 9, [], { model }), c0 = D.car;
  G.putInCar(L.x[1], L.z[1], c0.heading); const c = G.player.inCar; if (!G.ais.includes(D)) { G.ais.push(D); G.cars.push(c0); } c.place(L.x[0] + 400, L.z[0], c0.heading);
  const at = (s, o) => { let i = 0; while (i < L.n - 2 && L.s[i + 1] < s) i++; const f = (s - L.s[i]) / (L.s[i + 1] - L.s[i] || 1), dx = L.x[i + 1] - L.x[i], dz = L.z[i + 1] - L.z[i], q = Math.hypot(dx, dz); o.x = L.x[i] + dx * f; o.z = L.z[i] + dz * f; o.dx = dx / q; o.dz = dz / q; return o; }, P = {};
  await S.run(1.2); const v0 = c0.vF, lat0 = D.lat, seen = new Set(), need = (c.spec.wid + c0.spec.wid) / 2 + air, back = way === 'meet' ? -1 : 1; G.aiw.counts = {};
  let s = way === 'meet' ? D.pos + v * 2.6 + 25 : D.pos - (v - 9) * 1.8 - 8, over = 0, under = 0, slow = 0, fast = 0, was = null, brake = 0, wide = 0, t = 0, past = 0, gap = 9, vLater = null, hit = 0;
  while (t < 9 && past < 2.2) {
    const near = Math.exp(-(((s - D.pos) / 9) ** 2)); let lat = -(way === 'tail' ? 0 : way === 'cutin' ? need + 3 * (1 - near) : need) + Math.sin(t * 2.2 + n * 1.7) * sway * (air > 0.4 ? 1 : 0.4); const dv = way === 'tail' ? Math.min(v, D.car.vF + Math.max(0, D.pos - s - 6.5) * 0.8) : v; s += dv * DT * back;
    if (s < 2 || s > L.len - 3) break; at(s, P); const x = P.x - P.dz * lat, z = P.z + P.dx * lat, h = was ? Math.atan2(x - was.x, z - was.z) : c0.heading + (back < 0 ? Math.PI : 0); let dh = was ? h - was.h : 0; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    Object.assign(c, { x, z, heading: h, yaw: dh / DT, vx: Math.sin(h) * dv, vz: Math.cos(h) * dv }); was = { x, z, h };
    await S.run(DT * 0.99); t += DT; if (c0.impact > 1.2 && c0.impactWith === c) hit++;
    if (D.segs[0]?.road !== r) break; const e = D.lat - lat0; over = Math.max(over, e); under = Math.min(under, e); slow = Math.max(slow, v0 - c0.vF); fast = Math.max(fast, c0.vF - v0); brake = Math.max(brake, -D.acc); seen.add(D.mode); if (Math.abs(s - D.pos) < 4.5) gap = Math.min(gap, Math.abs(D.lat - lat) - need + air);
    if (way !== 'tail' && (s - D.pos) * back > 6) past += DT;
  }
  const k = Object.keys(G.aiw.counts).filter((q) => !/drive|danger/.test(q)).join(','); c.driver = null; G.player.inCar = null;
  return { over: +over.toFixed(1), under: +under.toFixed(1), slow: +slow.toFixed(1), fast: +fast.toFixed(1), brake: +brake.toFixed(1), end: +(c0.vF - v0).toFixed(1), gap: +gap.toFixed(1), hit, t: +t.toFixed(1), modes: [...seen].join('>'), k };
}
export async function passes(A, { seeds = [1, 2, 3], kinds = KINDS } = {}) {
  const S = stage(A), net = A.G.aiw.net, R = net.roads.filter((q) => q.len > 215 && !q.wrong && !q.twin.wrong && q.lanes.length === 1 && !q.st.bridge), out = []; window.PASS = out;
  for (const k of kinds) { const l = []; for (const s of seeds) { A.seed(s * 101); l.push(await pass(A, S, R[(s * 3) % R.length], k, s)); }
    out.push(`${k.way} air${k.air} v${k.v}: ` + l.map((q) => `[lat ${q.under}/${q.over} v-${q.slow}/+${q.fast} brk${q.brake} gap${q.gap}${q.hit ? ' HIT' : ''} ${q.modes.replace('drive', 'd')} ${q.k}]`).join(' ')); }
  S.somebody(); delete A.G.gfx.traffic; return out;
}
