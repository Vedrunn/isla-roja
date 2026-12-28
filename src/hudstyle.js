// The HUD look: quiet, in the house colours (brass, parchment, dark leather brown). Nothing on the play screen sits in a box: the clock, the
// passage and cash, the stars, the weapon and the mission float as text on a soft shadow, with a faint shade behind the column at the top right
// and thin brass hairlines. The guns keep the cartridges: every round in the magazine is one, and the weapon wheel keeps its leather slots.
// It is one block of CSS under  body[data-hud]  (the attribute only makes it win over the base styles), injected once at start-up.
// Variables the weapon wheel reads:  --w-bg / --w-bd / --w-sh / --w-r / --w-fg / --w-on.
const CSS = `
body[data-hud] { --w-bg: linear-gradient(180deg, rgba(45,32,22,.94), rgba(27,19,12,.96)); --w-bd: 1px solid rgba(217,164,65,.55); --w-sh: 0 6px 16px rgba(0,0,0,.45); --w-r: 2px; --w-fg: #f0dcae; --w-on: linear-gradient(180deg, #6b4a1b, #3d2a10); }
body[data-hud] #wheel .slot { background: var(--w-bg); border: var(--w-bd); box-shadow: var(--w-sh); border-radius: var(--w-r); color: var(--w-fg); }
body[data-hud] #wheel .slot.on { background: var(--w-on); border-color: #f2c14e; }
body[data-hud] #wheel .hub { color: var(--w-fg); }

body[data-hud] .panel, body[data-hud] #heat, body[data-hud] #vitals, body[data-hud] #clock, body[data-hud] #route-info { background: none; border: 0; border-radius: 0; box-shadow: none; color: #f0dcae; }

body[data-hud] #cash { justify-content: flex-end; margin: 1px 0 0; font-size: 15px; color: #cfe8a0; } body[data-hud] #cash::before { font-size: 10px; color: #f0dcae; opacity: .7; }

/* the stars: right-aligned; faint when nobody is after you */
body[data-hud] #heat { padding: 0; grid-template-columns: 1fr auto; transition: opacity .4s; }
body[data-hud] #heat:not(:has(#stars span.on)) { opacity: .45; }
body[data-hud] #heat .lbl { color: #d9a441; opacity: .85; text-align: right; }
body[data-hud] #stars { font-size: 25px; gap: 3px; }
body[data-hud] #stars span { color: rgba(240,220,174,.1); -webkit-text-stroke: 1px rgba(240,220,174,.45); text-shadow: none; }
body[data-hud] #stars span.on { color: #f2c14e; -webkit-text-stroke: 0; text-shadow: 0 0 8px rgba(242,193,78,.45), 0 1px 2px #000; }
body[data-hud] #stars.war span.on { color: #ff6a4d; }

/* the weapon: its picture at the right, the rounds left of it, and a row of cartridges for the magazine */
body[data-hud] #vitals { padding: 0; gap: 4px; }
body[data-hud] #vitals .v-gun { grid-template-columns: 1fr 92px; }
body[data-hud] #vitals .v-ic { order: 2; height: 38px; color: #f0dcae; --gun-dark: #1b130c; filter: drop-shadow(0 1px 2px rgba(0,0,0,.9)); }
body[data-hud] #weapon-name { color: #d9a441; font-size: 12px; }
body[data-hud] #weapon-ammo { justify-content: flex-end; } body[data-hud] #weapon-ammo b { color: #f6e3b4; font-size: 24px; } body[data-hud] #weapon-ammo span { color: #f0dcae; }
body[data-hud] #vitals .v-mag { height: 11px; border: 0; background: none; } body[data-hud] #vitals .v-mag span { display: none; }
body[data-hud] #vitals .v-mag em { inset: 0; text-align: right; color: #f2c14e; font-size: 9px; letter-spacing: 4px; text-shadow: 0 1px 2px #000; }
body[data-hud] #vitals .v-bullets { display: flex; justify-content: flex-end; }
body[data-hud] #vitals .v-bullets u { background: rgba(240,220,174,.14); } body[data-hud] #vitals .v-bullets u.on { background: linear-gradient(90deg, #f2d68a, #b8862c 60%, #8a6120); }
body[data-hud] #vitals .v-hp { display: none; } /* the health is the arc round the minimap (hud.js) */
body[data-hud] #vitals .v-slots { gap: 2px; margin-top: 2px; }
body[data-hud] #vitals .v-slot { border: 1px solid transparent; color: rgba(240,220,174,.7); --gun-dark: #1b130c; opacity: .55; }
body[data-hud] #vitals .v-slot.on { opacity: 1; background: linear-gradient(180deg, rgba(107,74,27,.7), rgba(61,42,16,.7)); border-color: rgba(242,193,78,.7); color: #f6e3b4; }
body[data-hud] #vitals .v-slot i { color: #f2c14e; }
body[data-hud] #vitals .v-slot.locked { opacity: .18; } body[data-hud] #vitals .v-slot.nocar { opacity: .35; }

/* the clock: the little sun-and-moon dial, the time and the part of the day, with no box */
body[data-hud] #clock { padding: 4px 6px; text-shadow: 0 1px 2px rgba(0,0,0,.9), 0 0 10px rgba(0,0,0,.5); }
body[data-hud] #clock .time { color: #f6e3b4; text-shadow: inherit; } body[data-hud] #clock .phase b { color: #d9a441; }
body[data-hud] #clock .dial { filter: drop-shadow(0 1px 2px rgba(0,0,0,.7)); }
body[data-hud] #clock .dial .rim { fill: rgba(12,8,5,.6); stroke: rgba(217,164,65,.7); stroke-width: 1.5; }
body[data-hud] #clock .bar { height: 3px; border: 0; opacity: .8; box-shadow: 0 1px 2px rgba(0,0,0,.6); }
body[data-hud] #clock .bar .now { top: -2px; bottom: -2px; box-shadow: 0 0 2px #000; }
body[data-hud] #clock.night .dial .rim { stroke: #8aa4ff; }
`;

/** Put the HUD look on the page. */
export function installHudStyle() {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  document.body.dataset.hud = 'quiet';
}
