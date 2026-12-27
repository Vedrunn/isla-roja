// The Vehicle Physics Manager: moves every car on by one frame. Fixed steps of 1/120 s: each car drives (car.js: engine, gearbox, tyres), then whatever has run into something is dealt with
// (contact.js: the crash itself takes smaller steps still), and the cars that are over on their side or roof tumble (rollover.js).
import { clock } from './contact.js';
import { collideCars } from '../car.js';

export const STEP = 1 / 120;
const pairs = { tested: 0 };
/** `awake`: the cars that move; `asleep`: those that only stand there, to be run into. */
export function stepVehicles(awake, asleep, dt, grid) {
  const n = Math.max(1, Math.ceil(dt / STEP)), h = dt / n; pairs.tested = 0;
  for (let s = 0; s < n; s++) {
    clock.t += h;
    for (const c of awake) c.step(h, grid);
    for (let i = 0; i < awake.length; i++) { const a = awake[i]; for (let j = i + 1; j < awake.length; j++) collideCars(a, awake[j], h); for (let j = 0; j < asleep.length; j++) collideCars(a, asleep[j], h); }
  }
}
