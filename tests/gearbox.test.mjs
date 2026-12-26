// Run: node tests/gearbox.test.mjs   (--table: how each car goes, from standstill with the foot down)
import assert from 'node:assert/strict';
import { BOXES, FITTED, Gearbox, fit } from '../src/gearbox.js';
import { DRIVE } from '../src/config.js';

// (car.js brings half the game with it, which wants a browser: enough of one to be loaded)
const any = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any()), apply: any, construct: any, set: () => true });
for (const k of ['window', 'document', 'localStorage']) globalThis[k] ??= any();
globalThis.addEventListener ??= () => {}; globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} }); globalThis.location ??= new URL('http://localhost/');
const { MODELS } = await import('../src/car.js');

const tests = [], test = (name, fn) => tests.push([name, fn]);
const DT = 1 / 120, curve = (x) => Math.min(1, Math.max(0.55, 1 - 2.2 * (x - 0.55) ** 2));

/** A car on a straight road: `drive(t, v)` gives { gas, brake }; every step goes to `see`. */
function run(model, box, secs, drive, { v = 0, gear = 1, slope = 0, auto = true, see } = {}) {
  const s = MODELS[model], g = new Gearbox(BOXES[box], s); g.gear = g.from = gear; if (v) g.rpm = g.rpmIn(gear, v);
  for (let t = 0; t < secs; t += DT) {
    const { gas = 0, brake = 0 } = drive(t, v, g);
    if (auto) g.auto(v, gas, brake, slope, true, DT);
    let a = g.step(DT, v, gas, curve, DRIVE.engineBrake); a = Math.max(-DRIVE.traction, Math.min(DRIVE.traction, a));
    v += (a - 9.81 * slope) * DT; const drag = (DRIVE.rolling + brake * s.brake + s.cda * 0.6 / s.mass * v * v) * DT; v = Math.abs(v) < drag ? 0 : v - Math.sign(v) * drag;
    assert.ok(Number.isFinite(v) && Number.isFinite(g.rpm), `${model}/${box}: ${v} m/s, ${g.rpm} rpm`);
    see?.({ t, v, a, g });
  }
  return { v, g };
}
const every = Object.entries(FITTED).flatMap(([model, list]) => list.map(([box]) => [model, box]));
/** The changes made: [[from, to, km/h, seconds the wheels got nothing]...]. */
function changes(model, box, secs, drive, o = {}) {
  const out = []; let gear = o.gear ?? 1;
  run(model, box, secs, drive, { ...o, see: ({ v, g }) => { if (g.gear !== gear) { out.push([gear, g.gear, v * 3.6, 0]); gear = g.gear; } else if (out.length && g.t > 0 && g.pull < 0.02) out.at(-1)[3] += DT; } });
  return out;
}

test('every model in the game has a gearbox, and the draw keeps to the list', () => {
  for (const m of Object.keys(MODELS)) assert.ok(FITTED[m], m);
  for (const [m, list] of Object.entries(FITTED)) { assert.ok(MODELS[m], m); for (const r of [0, 0.3, 0.6, 0.999]) assert.ok(list.some(([id]) => BOXES[id] === fit(m, r)), m); }
  for (const [id, b] of Object.entries(BOXES)) { assert.deepEqual(b.ratios, [...b.ratios].sort((x, y) => y - x), id); assert.ok(b.up[0] >= b.up[1] && b.calm < b.hard, id); }
});
test('foot down, every car goes up through all its gears, never past the redline, and gets near its top speed', () => {
  for (const [m, box] of every) {
    let most = 0; const s = MODELS[m], r = run(m, box, 75, () => ({ gas: 1 }), { see: ({ g }) => { most = Math.max(most, g.rpm); } });
    assert.equal(r.g.gear, BOXES[box].ratios.length, `${m}/${box} ends in top`); assert.ok(most <= s.redline * 1.03, `${m}/${box} ${most}`);
    assert.ok(r.v > s.top * 0.72, `${m}/${box}: ${(r.v * 3.6).toFixed(0)} of ${(s.top * 3.6).toFixed(0)} km/h`);
  }
});
test('a manual lets go of the wheels while it changes, an automatic never does', () => {
  for (const [m, box] of every) for (const [a, b, , gap] of changes(m, box, 40, () => ({ gas: 1 })).filter((c) => c[0] > 0 && c[1] > c[0] && c[2] > 5)) {
    if (BOXES[box].kind === 'manual') assert.ok(gap > 0.1 && gap < 1.2, `${m}/${box} ${a}-${b}: ${gap.toFixed(2)} s`); else assert.equal(gap, 0, `${m}/${box}`);
  }
});
test('with a light foot it changes up early, with the foot down late', () => {
  for (const [m, box] of every) {
    const easy = changes(m, box, 90, (t, v) => ({ gas: v < 12 ? 0.35 : 0.2 })).filter((c) => c[1] > c[0]), hard = changes(m, box, 40, () => ({ gas: 1 })).filter((c) => c[1] > c[0]);
    const at = (list) => list.filter((c) => c[2] > 5)[0]; if (at(easy) && at(hard)) assert.ok(at(easy)[2] < at(hard)[2] * 0.85, `${m}/${box}: ${at(easy)[2]} ${at(hard)[2]}`);
  }
});
test('it does not hunt: at a steady speed, on the flat or uphill, it settles in a gear', () => {
  for (const [m, box] of every) for (const slope of [0, 0.05, 0.09]) for (const want of [4, 7, 11, 16, 22]) {
    if (want > MODELS[m].top * 0.8) continue;
    const late = []; let gear = 0;
    run(m, box, 60, (t, v) => ({ gas: Math.max(0, Math.min(1, (want - v) * 0.35)) }), { slope, see: ({ t, g }) => { if (t > 40 && gear && g.gear !== gear) late.push(g.gear); gear = g.gear; } });
    assert.ok(late.length <= 1, `${m}/${box} at ${want} m/s, slope ${slope}: ${late}`);
  }
});
test('the floor kicks an automatic down, and a driver drops a gear', () => {
  const kd = changes('sedan', 'powerglide', 3, () => ({ gas: 1 }), { v: 12, gear: 4 }); assert.deepEqual(kd[0].slice(0, 2), [4, 3]);
  assert.equal(changes('sedan', 'powerglide', 3, () => ({ gas: 1 }), { v: 32, gear: 5 }).length, 0);
  assert.deepEqual(changes('muscle', 'muncie', 3, () => ({ gas: 1 }), { v: 14, gear: 4 })[0].slice(0, 2), [4, 3]);
});
test('braked to a stop and off again, it is back in the gear it pulls away in, without hunting through the box', () => {
  for (const [m, box] of every) {
    const c = changes(m, box, 30, (t, v) => (t < 14 ? { gas: 0.6 } : t < 24 ? { brake: 0.6 } : { gas: 0.6 }));
    const down = c.filter((x) => x[1] < x[0]); assert.ok(down.length <= BOXES[box].ratios.length - 1 && c.slice(c.indexOf(down[0]), c.indexOf(down.at(-1)) + 1).every((x) => x[1] < x[0]), `${m}/${box}: ${JSON.stringify(c)}`);
    const r = run(m, box, 24, (t) => (t < 14 ? { gas: 0.6 } : { brake: 0.6 })); assert.equal(r.g.gear, BOXES[box].start ?? 1, `${m}/${box}`);
  }
});
test('truck boxes pull away in second on the flat, and in first up a steep hill', () => {
  assert.equal(new Gearbox(BOXES.t98, MODELS.jeep).first(0), 2); assert.equal(new Gearbox(BOXES.t98, MODELS.jeep).first(0.1), 1); assert.equal(new Gearbox(BOXES.muncie, MODELS.muscle).first(0), 1);
});
test('Q always goes down a gear, unless the engine would over-rev', () => {
  const g = new Gearbox(BOXES.column3, MODELS.sedan); g.gear = g.from = 2; assert.equal(g.down(6), null); assert.equal(g.gear, 1);
  const m = new Gearbox(BOXES.muncie, MODELS.muscle); m.gear = m.from = 2; assert.equal(m.down(35), 'over'); m.gear = m.from = 6; assert.equal(m.up(20), 'top');
});
test('nobody waits long for the next gear: second within 2.5 s, third within 5, and none of the town gears lasts over 5', () => {
  for (const [m, box] of every.filter(([m]) => !['jeep', 'truck', 'armytruck', 'pickup', 'bus', 'tank'].includes(m))) {
    const at = [0]; let gear = 1; run(m, box, 30, () => ({ gas: 1 }), { see: ({ t, g }) => { if (g.gear !== gear) { gear = g.gear; at.push(t); } } });
    assert.ok(at[1] < 2.5 && at[2] < 5 && at[3] - at[2] < 5, `${m}/${box}: ${at.map((x) => x.toFixed(1))}`);
  }
});
test('a change down without gas drags the car back, and with the revs brought up hardly at all', () => {
  const drop = (gas) => { const s = MODELS.muscle, g = new Gearbox(BOXES.muncie, s); let v = 18, least = 0; g.gear = g.from = 4; g.rpm = g.rpmIn(4, v); g.down(v, gas); while (g.t > 0) { const a = g.step(DT, v, g.pull > 0 ? 0 : gas, curve, 0); least = Math.min(least, a); v += a * DT; } return least; };
  assert.ok(drop(0) < -0.8, `${drop(0)}`); assert.ok(drop(1) > drop(0) * 0.6, `${drop(0)} ${drop(1)}`);
});
test('the kinds of car differ: the Triumph is quickest between gears, the truck slowest', () => {
  const t = (id) => BOXES[id].up[1]; assert.ok(t('triumph') < t('muncie') && t('muncie') < t('column3') && t('column3') < t('gaz21') && t('gaz21') < t('t98'));
});

// Seconds from standstill to a speed, as published: Popular Mechanics' and Motor Life's 1955 V8 with Powerglide (0-60 mph in 12.9 and 13.9 s),
// Road & Track's 180 hp one with three speeds (9.7), the '53 six (15 to 19.6), Car Life's Camaros of 1967 and 1969 (11 to 6.8), the GAZ-21
// (0-100 km/h in 25 to 34 s), Moskvitch 408 (29), Harley FLH and Triumph T120 (standing quarter in 15.8 and 13.9 to 14.2 s), and the Leyland Royal
// Tiger (0-30 mph in 22.5 s). 60 mph is 97 km/h.
test('they are as quick as their kind was in the road tests of the day, no quicker', () => {
  const t = (m, box, kmh) => { let at = Infinity; run(m, box, 60, () => ({ gas: 1 }), { see: ({ t, v }) => { if (at === Infinity && v * 3.6 >= kmh) at = t; } }); return at; };
  for (const [m, box, kmh, least, most] of [['coupe', 'powerglide', 97, 12.5, 14.5], ['sedan', 'powerglide', 97, 11.5, 14.5], ['sedan', 'column3', 97, 9.7, 12], ['chevy', 'column3six', 97, 14.5, 19.6], ['chevy', 'powerglide53', 97, 15, 21.5],
    ['muscle', 'muncie', 97, 6.6, 8.2], ['police', 'column3', 97, 9.7, 11.5], ['volga', 'gaz21', 100, 25, 34], ['soviet', 'm408', 100, 26, 32], ['bus', 'pneumocyclic', 48, 19, 23], ['chopper', 'harley', 97, 6.8, 9], ['roadster', 'triumph', 97, 5.4, 7]]) {
    const s = t(m, box, kmh); assert.ok(s >= least && s <= most, `${m}/${box}: 0-${kmh} km/h in ${s.toFixed(1)} s, not ${least} to ${most}`);
  }
});
test('top speeds are those of the day', () => {
  for (const [m, box, least, most] of [['sedan', 'column3', 155, 175], ['chevy', 'column3six', 135, 150], ['muscle', 'muncie', 185, 205], ['volga', 'gaz21', 118, 132], ['jeep', 't98', 86, 94], ['tank', 'amx30', 62, 68], ['bus', 'pneumocyclic', 65, 80], ['chopper', 'harley', 140, 162], ['roadster', 'triumph', 160, 180]]) {
    const v = run(m, box, 110, () => ({ gas: 1 })).v * 3.6; assert.ok(v >= least && v <= most, `${m}/${box}: ${v.toFixed(0)} km/h`);
  }
});
test('every one gets up the city\'s hills from a standstill: 99 of 100 stretches are under 20%, the steepest is 32% (the bus is spared that one)', () => {
  for (const [m, box] of every) for (const slope of [0.1, 0.15, 0.2, 0.32]) {
    if (slope > 0.3 && !['taxi', 'sedan', 'coupe', 'cabrio', 'muscle', 'volga', 'chevy', 'police', 'jeep', 'truck', 'armytruck', 'chopper', 'roadster'].includes(m)) continue;
    const r = run(m, box, 30, () => ({ gas: 1 }), { slope }); assert.ok(r.v > 0.8, `${m}/${box}: ${(r.v * 3.6).toFixed(1)} km/h up ${slope * 100}%`);
  }
});

if (process.argv.includes('--table')) for (const [m, box] of every) {
  let t50 = 0, t100 = 0; const log = changes(m, box, 60, () => ({ gas: 1 })), r = run(m, box, 60, () => ({ gas: 1 }), { see: ({ t, v }) => { if (!t50 && v > 50 / 3.6) t50 = t; if (!t100 && v > 100 / 3.6) t100 = t; } });
  const easy = changes(m, box, 90, (t, v) => ({ gas: Math.min(0.4, Math.max(0, (15 - v) * 0.35)) }));
  console.log(`${m.padEnd(9)} ${box.padEnd(13)} 0-50 ${t50.toFixed(1)}  0-100 ${t100.toFixed(1)}  top ${(r.v * 3.6).toFixed(0)} | flat out: ${log.map((c) => `${c[1]}@${c[2].toFixed(0)} (${c[3].toFixed(2)})`).join(' ')} | gently: ${easy.map((c) => `${c[1]}@${c[2].toFixed(0)}`).join(' ')}`);
}
let failed = 0;
for (const [name, fn] of tests) { try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message.split('\n')[0]); } }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
