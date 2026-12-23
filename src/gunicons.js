// Gun pictures for the HUD, the weapon wheel and the gun shop. The main pictures are renders of the 3D models in gunmodels.js
// (made once at start-up); if WebGL is not available the old flat drawings below are used instead.
// The drawings are side views, barrel to the right, on a 160 × 64 board. Three kinds of shapes: the steel (uses the text colour),
// the wood or grip (--gun-wood), and dark detail cut into the steel (--gun-dark).
import { gunImageJob } from './gunmodels.js';
const wood = (d) => `<path class="w" d="${d}"/>`;
const dark = (d) => `<path class="k" d="${d}"/>`;
const steel = (d) => `<path d="${d}"/>`;
const guard = (d) => `<path class="g" d="${d}"/>`;
const line = (d) => `<path class="l" d="${d}"/>`;
const ring = (x, y, r, cls = 'k') => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;

const ART = {
  fists: [
    dark('M60 52h40v10H60z'), steel('M66 46h28v8H66z'),
    steel('M52 14h56q8 0 8 8v20q0 8-8 8H52q-8 0-8-8V22q0-8 8-8z'),
    steel('M48 11a8 8 0 1 1 16 0v6H48zM65 9a8 8 0 1 1 16 0v8H65zM82 9a8 8 0 1 1 16 0v8H82zM99 11a8 8 0 1 1 16 0v6H99z'),
    line('M65 14v14M82 14v14M99 14v14'),
    wood('M36 32h46q8 0 8 7t-8 7H44q-8 0-8-7z'), line('M42 39h34'),
  ],
  machete: [
    steel('M50 25L136 21q10 0 20 3q-12 12-26 15L50 37z'), line('M50 34l78 1q10-2 18-6'),
    wood('M6 24l40 1v14q-6 3-11 0q-5 3-10 0L8 44z'), steel('M42 23h5v17h-5zM48 24h4v15h-4zM13 23h3v18h-3z'),
  ],
  pistol: [
    steel('M30 14h98l9 5v10H30z'), dark('M42 11h10v3H42zM124 11h6v3h-6z'), dark('M60 18h26v4H60z'), line('M34 18h22M92 24h30'),
    steel('M30 29h86v6H80l-4 4H58z'), dark('M137 21h6v6h-6z'),
    wood('M40 29h32l-9 32H27z'), line('M44 36l-7 22M52 36l-7 22M60 36l-7 22'),
    guard('M72 31v8q0 7 7 7h16q4 0 4-4v-7'), steel('M82 34h4v9h-4z'),
  ],
  revolver: [ // (the Mauser C96)
    steel('M72 17h82v6H72z'), steel('M148 11h6v7h-6z'), steel('M34 13h42l6 5v7H34z'), dark('M38 16h30v2H38z'), steel('M26 15h9v8h-9z'),
    steel('M28 25h56v6H28z'), steel('M30 30h54v23H62l-4-10H34z'), dark('M66 33h1.6v18H66z'), steel('M28 29l-14-9-4 6 14 11z'),
    wood('M34 42h16l-7 18q-10 4-17-2z'), line('M35 47h11M33 51h11M31 55h11'),
    dark('M50 41a7 6 0 1 1 13 0v5a7 6 0 1 1-13 0z'), steel('M54 37h4v9h-4z'),
  ],
  smg: [
    wood('M2 21l22-3 14 4v14l-14 3L2 38z'), line('M8 24l24 3M8 30l24 2'),
    steel('M38 17h54v16H38z'), dark('M44 21h30v3H44z'), dark('M80 21h8v8h-8z'), steel('M82 12h8v5h-8z'),
    steel('M92 21h46v8H92z'), steel('M98 17h3v16h-3zM106 17h3v16h-3zM114 17h3v16h-3zM122 17h3v16h-3z'),
    steel('M138 17h16v16h-16z'), dark('M142 20h2v10h-2zM147 20h2v10h-2z'),
    wood('M104 33h14v9h-3l-1 8h-7l-1-8h-4z'), wood('M48 33h12l-4 21H42z'),
    steel('M66 33h20v5H66z'), steel('M71 36h11v26H71z'), dark('M76 37h1.2v24H76z'), steel('M82 44h3v10h-3z'),
    guard('M60 33v6q0 5 6 5h8'),
  ],
  shotgun: [ // (the Remington 31)
    wood('M2 27l30-4 10 1 12-7v11l-9 13-8 1-3-4L4 50z'), dark('M2 27h2v23H2z'), line('M8 31l24-4M8 38l22-4'),
    steel('M54 17q8-3 32-3v16H54z'), dark('M70 17h12v5H70z'), guard('M57 30v4q0 5 5 5h7q4 0 4-4v-5'), steel('M61 31h2v6h-2z'),
    steel('M86 15h70v5H86z'), dark('M86 18h70v1H86z'), steel('M152 13h3v2h-3z'), steel('M86 22h46v5H86z'), steel('M129 20h3v9h-3z'),
    wood('M97 21h31v9H97z'), line('M103 22v7M108 22v7M113 22v7M118 22v7M123 22v7'),
  ],
  rifle: [
    wood('M2 20l30 2 8 5v14l-8 4L2 40z'), line('M8 24l24 3M8 33l24 3'),
    steel('M38 22h44v13H38z'), dark('M42 25h34v2H42z'), steel('M38 20h24v3H38z'),
    wood('M82 23h30v12H82z'), wood('M82 19h28v5H82z'), line('M90 23v12M98 23v12M106 23v12'),
    steel('M110 19h26v3h-26z'), steel('M112 25h40v4h-40z'), steel('M138 13h4v13h-4z'), steel('M148 22h8v10h-8z'),
    steel('M104 17h8v4h-8z'),
    steel('M58 35H80C81 46 92 54 106 59L102 64C80 60 59 50 58 35Z'), line('M66 40C70 50 82 56 94 60'),
    wood('M44 35h12l-4 20H38z'), guard('M54 35v6q0 5 5 5h6'),
  ],
  sniper: [
    steel('M46 3h8v13h-8z'), steel('M54 5h40v9H54z'), steel('M94 2h8v14h-8z'), dark('M99 5h2v8h-2z'), dark('M48 5h2v8h-2z'),
    steel('M60 14h5v6h-5zM82 14h5v6h-5z'), line('M58 8h34'),
    wood('M2 28l34-5 16 4v14l-16 6L2 46z'), line('M8 32l32-4M8 40l32-1'),
    steel('M50 20h42v13H50z'), dark('M56 24h28v2H56z'),
    steel('M62 18l-8-5-4 3 8 8z'), ring(52, 14, 3.4, 'm'),
    steel('M92 23h58v5H92z'), steel('M148 19h10v13h-10z'), dark('M151 22h2v7h-2zM155 22h2v7h-2z'),
    wood('M92 28h26v7H92z'), steel('M60 33h22v8H60z'),
    wood('M64 36h13l-3 20H60z'), guard('M62 33v7q0 5 5 5'),
    steel('M110 35l-6 22h4l6-18zM118 35l8 22h-4l-8-18z'),
  ],
};

const IMAGES = {};   // id -> { view: data URL }: what has been drawn so far
let warming = false;
/** The pictures drawn so far. */
export function prepareGunImages() { return IMAGES; }
/**
 * Draw the 3D models into pictures, one weapon at a time (HD: drawn at 1680 × 672, filtered down; all together it takes a couple of
 * seconds, so it runs on the title screen after the game is up instead of holding the loading screen). Until a weapon's picture is
 * ready its flat drawing stands in, and is swapped for the render the moment it is. Safe to call again.
 */
export function warmGunImages() {
  if (warming) return; warming = true;
  let job; try { job = gunImageJob(840, 336, 2); } catch { return; }
  const step = () => {
    let r; try { r = job.next(); } catch { return; }
    if (r.done) return;
    IMAGES[r.value.id] = r.value.views; swapGunIcons();
    setTimeout(step, 40);
  };
  setTimeout(step, 300);
}
/** Replace the flat drawings on the page by the renders that are ready. */
function swapGunIcons() {
  for (const el of document.querySelectorAll('[data-gun]')) {
    const [id, view] = el.dataset.gun.split('|');
    if (IMAGES[id]?.[view]) el.outerHTML = gunIcon(id, el.dataset.cls || '', view);
  }
}

/** The picture for a weapon id as an HTML string: a render of the 3D model, or a flat drawing when there is no WebGL.
 *  `cls` is added to the element; `view` is 'hero' (three quarters) or 'side' (flat on). */
export function gunIcon(id, cls = '', view = 'hero') {
  const img = IMAGES[id]?.[view];
  if (img) return `<img class="gun-ic gun-3d ${cls}" src="${img}" alt="" draggable="false">`;
  const art = ART[id] || ART.pistol;
  return `<svg class="gun-ic ${cls}" data-gun="${id}|${view}" data-cls="${cls}" viewBox="0 0 160 64" aria-hidden="true">${art.join('')}</svg>`;
}

/** Numbers for the stat bars, each 0 to 1: damage per shot (all pellets), rate of fire, range, magazine size. */
export function gunStats(w) {
  return {
    dmg: Math.min(1, (w.damage * (w.pellets || 1)) / 120), rate: Math.min(1, 1 / w.rate / 12),
    range: Math.min(1, w.range / 320), clip: w.clip ? Math.min(1, w.clip / 50) : 0,
  };
}
/** The four stat bars as HTML (needs GUN_CSS). */
export function statBars(w) {
  const s = gunStats(w), row = (name, v) => `<div class="st"><label>${name}</label><i><u style="width:${Math.max(3, Math.round(v * 100))}%"></u></i></div>`;
  return `<div class="stats">${row('DAMAGE', s.dmg)}${row('FIRE RATE', s.rate)}${row('RANGE', s.range)}${w.clip ? row('MAGAZINE', s.clip) : ''}</div>`;
}
/** Styles the pictures need (colours come from the surrounding text colour and two variables). */
export const GUN_CSS = `
.gun-ic { width: 100%; height: 100%; display: block; fill: currentColor; overflow: visible; }
img.gun-ic { object-fit: contain; object-position: center; pointer-events: none; user-select: none; }
.gun-ic.mono { filter: brightness(0) invert(1); }
.gun-ic .w { fill: var(--gun-wood, #c98a4a); }
.gun-ic .k { fill: var(--gun-dark, #1c1a16); }
.gun-ic .g { fill: none; stroke: currentColor; stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
.gun-ic .m { fill: currentColor; }
.gun-ic .l { fill: none; stroke: var(--gun-dark, #1c1a16); stroke-opacity: .55; stroke-width: 1.4; stroke-linecap: round; }
.stats { display: grid; gap: 3px; }
.stats .st { display: grid; grid-template-columns: 70px 1fr; align-items: center; gap: 6px; font: 600 10px var(--display); letter-spacing: 1.5px; }
.stats .st label { opacity: .75; }
.stats .st i { display: block; height: 6px; background: rgba(128,118,100,.35); }
.stats .st u { display: block; height: 100%; background: currentColor; text-decoration: none; }`;
