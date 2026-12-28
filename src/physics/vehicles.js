// The Vehicle Physics Manager: moves every car on by one frame. Fixed steps of 1/120 s: each car drives (car.js: engine, gearbox, tyres), then whatever has run into something is dealt with
// (contact.js: the crash itself takes smaller steps still), and the cars that are over on their side or roof tumble (rollover.js).
import { clock } from './contact.js';
import { collideCars } from '../car.js';

export const STEP = 1 / 120;
const A = [], B = []; // the pairs that could meet within this frame, in the order they are tried
/** Cars are far too far apart to meet, nearly all of them: the frame's steps try only the pairs that could close the gap in it. NEAR m to spare is what a crash in the
 *  middle of the frame would have to throw a car, over and above the speed it had, before a pair left out could touch (60 m/s and more). */
const NEAR = 3;
function couldMeet(a, b, dt) {
  const dx = a.x - b.x, dz = a.z - b.z, r = a.reach + b.reach + (Math.abs(a.vx - b.vx) + Math.abs(a.vz - b.vz)) * dt + NEAR;
  if (dx * dx + dz * dz <= r * r) { A.push(a); B.push(b); }
}
/** `awake`: the cars that move; `asleep`: those that only stand there, to be run into. */
export function stepVehicles(awake, asleep, dt, grid) {
  if (!(dt > 0)) return;   // (a frame in which no time has passed, two pictures on one tick of the display's clock: forces are worked out by dividing by the step, and nothing divided by nothing put cars nowhere, NaN, for good)
  const n = Math.max(1, Math.ceil(dt / STEP)), h = dt / n; A.length = B.length = 0;
  for (let i = 0; i < awake.length; i++) { const a = awake[i]; for (let j = i + 1; j < awake.length; j++) couldMeet(a, awake[j], dt); for (let j = 0; j < asleep.length; j++) couldMeet(a, asleep[j], dt); }
  for (let s = 0; s < n; s++) {
    clock.t += h;
    for (const c of awake) c.step(h, grid);
    for (let i = 0; i < A.length; i++) collideCars(A[i], B[i], h);
  }
}
