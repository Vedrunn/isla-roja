// Does a car still answer the wheel as another version of car.js does? Both are given the same controls and compared: compare(Old, New) with the two Car classes, from `at` ({ x, z, h }), with no walls.
export function compare(Old, New, at, models = ['sedan', 'coupe', 'muscle', 'volga', 'chevy', 'jeep', 'compact', 'chopper']) {
  const none = { query: (a, b, c, d, out) => { out.length = 0; return out; }, near: () => [] }, scene = { add() {}, remove() {} }, out = [];
  const plans = {
    'full lock at full throttle': (t) => [1, 0, t > 2 ? 1 : 0, false], 'slalom': (t) => [0.7, 0, Math.sign(Math.sin(t * 2.4)), false], 'lift and turn': (t) => [t < 4 ? 1 : 0, 0, t > 4 ? -1 : 0, false], 'brake in the bend': (t) => [t < 5 ? 1 : 0, t > 6 ? 1 : 0, t > 5 ? 1 : 0, false], 'handbrake turn': (t) => [t < 4 ? 1 : 0, 0, t > 4 ? 1 : 0, t > 4.2 && t < 5.4],
  };
  for (const model of models) for (const [name, plan] of Object.entries(plans)) {
    const run = (Car) => { const chance = Math.random; let s = 7; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); try { const c = new Car(scene, { model, x: at.x, z: at.z, heading: at.h || 0 }); c.driver = 'player'; c.auto = true; const path = []; for (let i = 0; i < 60 * 9; i++) { const [th, br, st, hb] = plan(i / 60); c.setControls(th, br, st, hb, 1 / 60, false, true); c.step(1 / 60, none); path.push([c.x, c.z, c.heading, c.speed, c.steerAngle]); } return path; } finally { Math.random = chance; } };   // (the same luck for both: gear changes are not all alike)
    const a = run(Old), b = run(New); let gone = 0, off = 0, turn = 0, v = 0, wheel = 0; a.forEach((p, i) => { if (i) gone += Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]); off = Math.max(off, Math.hypot(p[0] - b[i][0], p[1] - b[i][1])); turn = Math.max(turn, Math.abs(p[2] - b[i][2])); v = Math.max(v, Math.abs(p[3] - b[i][3])); wheel = Math.max(wheel, Math.abs(p[4] - b[i][4])); });
    out.push({ model, name, ok: gone > 20 && off < 0.01 && turn < 0.001, text: `${model}, ${name}: ${gone.toFixed(0)} m driven, at most ${off.toFixed(3)} m, ${((turn * 180) / Math.PI).toFixed(2)}° and ${v.toFixed(3)} m/s apart` });
  }
  return out;
}
