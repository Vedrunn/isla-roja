// What a slow frame is waiting for. Fewer pixels (dynamic resolution, graphics.js) help only when it is the graphics card: with the card idle
// for much of each frame the time goes elsewhere (the game's own code, handing over the draws), and lowering the resolution only blurs.

/** 'gpu': the graphics card is the limit; 'other': it is not; 'between': neither can be said. gpuMs: its time for a frame (null where the
 *  browser cannot say: taken to be the limit, as before it was measured), frameMs: the whole frame's. */
export function limitedBy(gpuMs, frameMs) {
  if (gpuMs == null) return 'gpu';
  const busy = gpuMs / frameMs;
  return busy >= 0.72 ? 'gpu' : busy < 0.55 ? 'other' : 'between';
}
