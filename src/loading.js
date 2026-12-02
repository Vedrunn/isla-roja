// The loading screen (index.html #loading): a belt of 36 cartridges that light up one by one as the world is built.
// It is on screen from the first paint, before any script runs; main.js calls progress() between the heavy steps (each call lets the page
// repaint, which is the only moment the belt can move, because building the city blocks the thread) and finish() at the end.
const CARTRIDGES = 36;
const TIPS = [
  'Stay out of sight of the police. Nobody is looking for a dead man.',
  'A different car throws the police off your trail.',
  'Press M for the map: click it to put down a mark and the shortest way appears.',
  'Green houses on the map are hideouts: the police lose you there.',
  'The gun shop sells what the hospital cannot fix.',
  'Press TAB for the weapon wheel. Time slows while you choose.',
  'Passage off the island costs $6500. You have one week.',
  'The faster the car, the further ahead the minimap looks.',
];
const $ = (id) => document.getElementById(id);
// let the page repaint between boot steps; the timer is a fallback so a tab loading in the background (no animation frames) still finishes
const tick = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 120); });

let shown = 0;
$('load-tip').textContent = TIPS[(Math.random() * TIPS.length) | 0];

/** Light the belt up to `p` (0..1), say what is happening, and let the page repaint. */
export async function progress(p, text) {
  const n = Math.max(shown, Math.min(CARTRIDGES, Math.round(p * CARTRIDGES)));
  shown = n;
  $('load-lit').style.width = `${(n / CARTRIDGES) * 100}%`;
  $('load-pct').textContent = `${Math.round(p * 100)}%`;
  if (text) $('load-text').textContent = text.toUpperCase();
  await tick();
}

/** Everything is built: fill the belt, then fade the screen away. */
export async function finish() {
  await progress(1, 'READY');
  await new Promise((r) => setTimeout(r, 350));
  const el = $('loading');
  el.classList.add('out');
  setTimeout(() => el.classList.add('hidden'), 750);
}
