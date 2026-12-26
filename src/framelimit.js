// What a slow frame is waiting for. Fewer pixels (dynamic resolution, graphics.js) help only when it is the graphics card: with the card idle
// for much of each frame the time goes elsewhere (the game's own code, handing over the draws), and lowering the resolution only blurs.

/** 'gpu': the graphics card is the limit; 'other': it is not; 'between': neither can be said. gpuMs: its time for a frame (null where the
 *  browser cannot say: taken to be the limit, as before it was measured), frameMs: the whole frame's. */
export function limitedBy(gpuMs, frameMs) {
  if (gpuMs == null) return 'gpu';
  const busy = gpuMs / frameMs;
  return busy >= 0.72 ? 'gpu' : busy < 0.55 ? 'other' : 'between';
}

/**
 * Which frames say nothing about how fast the game runs. A frame longer than LONG_MS is a hitch, or the window was hidden: one of them, or two, are left
 * out of every measurement. But at 4 frames a second EVERY frame is that long, and leaving them all out left the game stuck there: neither the
 * resolution nor the quality was ever lowered on the very computers that needed it most. From the MANY-th in a row on they count.
 */
export const LONG_MS = 250, GAP_MS = 4000, MANY = 3;
export class Hitches {
  constructor() { this.run = 0; }
  /** Asked once a frame with its length: true if it is to be left out. */
  skip(ms) {
    if (ms < LONG_MS / 2) this.run = 0;                    // (a run of slow ones may have one just under the line in it)
    if (ms <= LONG_MS) return false;
    if (ms > GAP_MS) { this.run = 0; return true; }        // nobody was looking, or the computer slept
    return ++this.run < MANY;
  }
}
/** Below this many frames a second the game cannot be played: whatever level was chosen, help is offered at once (graphics.js rescue). */
export const UNPLAYABLE_FPS = 14;
