// The loading screen (index.html #loading, style.css "loading"): the main menu's key art, alive (searchlight, fog, police lights, gunfire,
// an old film print), the title, and at the bottom right what is being built and how far along it is.
// It is on screen from the first paint, before any script runs, and all its motion is CSS that the browser runs off the main thread, so it
// keeps moving while the city is built. main.js calls progress() between the heavy steps (each call lets the page repaint, the only moment
// the number can change) and finish() at the end: PRESS ANY KEY; the key (or a click) pulls the camera back to the menu's own view of the
// picture and the menu, already running underneath, takes over. That first key is also the browser's permission to start the sound.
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
let tipAt = (Math.random() * TIPS.length) | 0, tipTime = performance.now();
$('load-tip').textContent = TIPS[tipAt];
// a new tip every few seconds (when the page is free to change it: between the building steps)
function nextTip() {
  const now = performance.now();
  if (now - tipTime < 6500) return;
  tipTime = now;
  const el = $('load-tip');
  el.classList.add('swap');
  setTimeout(() => { tipAt = (tipAt + 1) % TIPS.length; el.textContent = TIPS[tipAt]; el.classList.remove('swap'); }, 500);
}
const tipTimer = setInterval(nextTip, 1000);

/** Fill the line up to `p` (0..1; it never goes back), say what is happening, and let the page repaint. */
export async function progress(p, text) {
  shown = Math.max(shown, Math.min(1, p));
  $('load-lit').style.transform = `scaleX(${shown.toFixed(3)})`;
  $('load-pct').textContent = String(Math.round(shown * 100));
  if (text) $('load-text').textContent = text.toUpperCase();
  nextTip();
  await tick();
}

/**
 * Everything is built: fill the line. Resolves at once (the menu runs underneath from now on). The screen stays until the opening
 * (intro.js: the star, the title, the picture coming in) has played out, which waits for the player's key; then `onStart` (the menu takes
 * the opening's sound over), the camera pulls back to the menu, and `onGone` once the screen has gone.
 */
export async function finish({ onStart, onGone } = {}) {
  await progress(1, 'Ready');
  clearInterval(tipTimer);
  const el = $('loading');
  (async () => {
    await (window.__intro?.done ?? Promise.resolve());
    await new Promise((r) => setTimeout(r, 400));
    onStart?.();
    pullBack(el, onGone);
  })();
}

// the camera eases from wherever its drift has got to back to the menu's view of the picture, the effects fade, then the screen goes
function pullBack(el, onGone) {
  const art = el.querySelector('.ld-art'), t = getComputedStyle(art).transform;
  art.style.animation = 'none'; art.style.opacity = '1'; art.style.transform = t;
  void art.offsetWidth;
  art.style.transition = 'transform 1.5s cubic-bezier(.45, 0, .2, 1)'; art.style.transform = 'none';
  el.classList.add('ld-go');
  setTimeout(() => el.classList.add('out'), 1250);
  setTimeout(() => { el.classList.add('hidden'); onGone?.(); }, 2200);
}
