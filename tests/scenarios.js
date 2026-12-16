// Driving scenarios for tuning (not pass/fail): the worst body slip angle above 5 m/s in a set of manoeuvres, per handling line.
// In a page: (await import('/tests/scenarios.js')).scenarios()   — numbers past ~60° are spins.
import { initVehicle, stepVehicle, rpmIn, FIXED_DT } from '../src/vehphys.js';
import { HANDLING, SURFACES } from '../src/handling.js';

const BODY = { len: 5.2, wid: 1.95, wheelbase: 2.9, redline: 5000 };
export const BODIES = {
  LANDYACHT: { len: 5.4, wid: 2.0, wheelbase: 3.0, redline: 4800 }, MUSCLE: { len: 5.0, wid: 1.98, wheelbase: 2.85, redline: 5800 },
  POLICE: { len: 5.4, wid: 2.0, wheelbase: 3.0, redline: 4900 }, COMPACT: { len: 3.7, wid: 1.6, wheelbase: 2.22, redline: 5600 },
  CHOPPER: { len: 2.5, wid: 0.8, wheelbase: 1.9, redline: 6500, bike: true, steerRate: 1.15 }, BUS: { len: 10.5, wid: 2.5, wheelbase: 6.3, redline: 2800 },
};
export function scenarios(names = Object.keys(BODIES), driver = 'player') {
  const res = {};
  for (const n of names) {
    const mk = (speed, gear) => { const v = initVehicle({ driver, auto: true, health: 100 }, HANDLING[n], BODIES[n] || BODY); v.vz = speed; v.gear = Math.min(gear, v.d.n); v.rpmN = rpmIn(v, v.gear); return v; };
    const run = (v, ticks, ctl) => {
      const I = { throttle: 0, brake: 0, steer: 0, handbrake: false }; let beta = 0;
      for (let i = 0; i < ticks; i++) {
        ctl(I, i, v); stepVehicle(v, I, SURFACES.asphalt, FIXED_DT);
        if (Math.hypot(v.vx, v.vz) > 5) { const fx = Math.sin(v.heading), fz = Math.cos(v.heading); beta = Math.max(beta, Math.abs(Math.atan2(v.vx * fz - v.vz * fx, v.vx * fx + v.vz * fz))); }
      }
      return Math.round((beta * 180) / Math.PI);
    };
    res[n] = {
      coastFullLock20: run(mk(20, 3), 180, (I) => { I.steer = 1; }),
      holdSpeed14: run(mk(14, 2), 240, (I, i, v) => { I.steer = 0.75; I.throttle = Math.max(0, Math.min(1, (14 - v.vLong) * 0.6)); }),
      fullThrottle12: run(mk(12, 2), 150, (I) => { I.steer = 0.7; I.throttle = 1; }),
      laneChange35: run(mk(35, 4), 150, (I, i) => { I.steer = i < 24 ? 1 : i < 48 ? -1 : 0; }),
      brakeAndTurn25: run(mk(25, 3), 120, (I) => { I.steer = 1; I.brake = 1; }),
      handbrake20: run(mk(20, 3), 90, (I, i) => { I.steer = 1; I.handbrake = i < 40; }),
    };
  }
  return res;
}
