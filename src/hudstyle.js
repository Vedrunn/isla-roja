// The HUD look: "bullet belt", leather and brass. Every round in the magazine shows as a cartridge, and the clock, the status panel,
// the stars, the weapon panel, the mission card and the weapon wheel all share the same dark leather panels with a brass edge.
// It is one block of CSS under  body[data-hud]  (the attribute only makes it win over the base styles), injected once at start-up.
// Variables the weapon wheel reads:  --w-bg / --w-bd / --w-sh / --w-r / --w-fg / --w-on.
const CSS = `
body[data-hud] { --w-bg: linear-gradient(180deg, #2d2016, #1b130c); --w-bd: 2px solid #8a6a2e; --w-sh: inset 0 0 0 2px #1b130c, inset 0 0 0 3px rgba(217,164,65,.45); --w-r: 3px; --w-fg: #f0dcae; --w-on: linear-gradient(180deg, #6b4a1b, #3d2a10); }
body[data-hud] #wheel .slot { background: var(--w-bg); border: var(--w-bd); box-shadow: var(--w-sh); border-radius: var(--w-r); color: var(--w-fg); }
body[data-hud] #wheel .slot.on { background: var(--w-on); }
body[data-hud] #wheel .hub { color: var(--w-fg); }
body[data-hud] .panel, body[data-hud] #heat, body[data-hud] #vitals, body[data-hud] #clock, body[data-hud] #route-info { background: linear-gradient(180deg, #2d2016, #1b130c); border: 2px solid #8a6a2e; border-radius: 3px; color: #f0dcae; box-shadow: inset 0 0 0 2px #1b130c, inset 0 0 0 3px rgba(217,164,65,.4), 3px 3px 0 rgba(0,0,0,.45); }
body[data-hud] #status .date { background: #8a6a2e; color: #1b130c; letter-spacing: 3px; font-weight: 700; } body[data-hud] #status .passage b { color: #f2c14e; } body[data-hud] #status .pbar { border-color: #8a6a2e; background: #1b130c; } body[data-hud] #pass-fill { background: linear-gradient(180deg, #f2d68a, #b8862c); }
body[data-hud] #cash { color: #cfe8a0; } body[data-hud] #heat .lbl { color: #d9a441; opacity: 1; } body[data-hud] #stars span { color: #3a2a18; -webkit-text-stroke: 1px #6b4f22; } body[data-hud] #stars span.on { color: #f2c14e; -webkit-text-stroke: 1px #1b130c; text-shadow: 0 0 6px rgba(242,193,78,.5); }
body[data-hud] #weapon-name { color: #d9a441; } body[data-hud] #weapon-ammo b { color: #f2d68a; font-size: 22px; } body[data-hud] #weapon-ammo span { color: #f0dcae; }
body[data-hud] #vitals .v-mag { height: 12px; border: 0; background: none; } body[data-hud] #vitals .v-mag span { display: none; } body[data-hud] #vitals .v-mag em { inset: 0; color: #f2c14e; font-size: 9px; letter-spacing: 4px; }
body[data-hud] #vitals .v-bullets { display: flex; } body[data-hud] #vitals .hp { background: #1b130c; border: 1px solid #8a6a2e; } body[data-hud] #vitals .hp span { background: linear-gradient(180deg, #9ad06b, #4a8a3c); } body[data-hud] #vitals .hp.low span { background: #c8102e; }
body[data-hud] #vitals .v-slot { border: 1px solid #6b4f22; --gun-dark: #1b130c; } body[data-hud] #vitals .v-slot.on { background: linear-gradient(180deg, #6b4a1b, #3d2a10); border-color: #f2c14e; } body[data-hud] #vitals .v-slot i { color: #f2c14e; }
body[data-hud] #mission-card { background: linear-gradient(180deg, #2d2016, #1b130c); color: #f0dcae; border: 2px solid #8a6a2e; border-left: 7px solid #f2c14e; box-shadow: inset 0 0 0 2px #1b130c, inset 0 0 0 3px rgba(217,164,65,.4); border-radius: 3px; }
body[data-hud] #mission-card .mc-head, body[data-hud] #mc-timer { color: #d9a441; } body[data-hud] #mc-title { color: #f2d68a; } body[data-hud] #mc-extra .bar { border-color: #8a6a2e; background: #1b130c; } body[data-hud] #mc-extra .bar span { background: #f2c14e; }
body[data-hud] #clock .time { color: #f2d68a; } body[data-hud] #clock .phase b { color: #d9a441; } body[data-hud] #clock .dial .rim { fill: #1b130c; stroke: #8a6a2e; }
`;

/** Put the HUD look on the page. */
export function installHudStyle() {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  document.body.dataset.hud = 'belt';
}
