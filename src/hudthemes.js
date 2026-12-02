// Ten looks for the HUD. They all restyle the same pieces (the clock, the status panel, the stars, the weapon panel, the mission card, the weapon wheel),
// so switching is instant. Pick one with F4 (Shift+F4 goes back), from the pause menu (Esc), or with ?hud=1..10 in the address.
// A theme is a block of CSS under  body[data-hud="N"]  (written as "&" below). Style 4 is the game's own look and needs no extra CSS.
// Variables a theme can set:  --ic-filter (colours the gun pictures)  --w-bg / --w-bd / --w-sh / --w-r / --w-fg / --w-on (weapon wheel cards).
export const HUD_THEMES = [
  { id: 1, name: 'LOS SANTOS', note: 'Clean white type, no boxes. Big green cash, gold stars, a white gun silhouette.' },
  { id: 2, name: 'VICE NEON', note: 'Pink and cyan neon on dark purple glass, with a glow.' },
  { id: 3, name: 'SAN ANDREAS', note: 'Chunky outlined letters, a big coloured gun and a fat health bar.' },
  { id: 4, name: 'NOIR 1970', note: "The game's own paper-and-ink look, made compact." },
  { id: 5, name: 'TACTICAL', note: 'Military readout: angled glass, orange accents, segmented bars, monospaced digits.' },
  { id: 6, name: 'HOLOGRAM', note: 'See-through cyan panels with scan lines and a glowing wireframe-white gun.' },
  { id: 7, name: 'MINIMAL', note: 'Almost nothing: small white text, hairlines, the gun and the ammo and that is it.' },
  { id: 8, name: 'LCD', note: 'A green handheld screen: pixel-style digits, scan lines, a green gun.' },
  { id: 9, name: 'PROPAGANDA', note: 'Flat red, cream and black blocks with hard shadows, like a screen-printed poster.' },
  { id: 10, name: 'BULLET BELT', note: 'Leather and brass: every round in the magazine shows as a cartridge.' },
];
export const DEFAULT_HUD = 1;

const T = (n, css) => css.replaceAll('&', `body[data-hud="${n}"]`);
const SHADOW_OUTLINE = '-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0 2px 0 #000, 0 -2px 0 #000, 2px 0 0 #000, -2px 0 0 #000';

const THEMES = [
  // ------------------------------------------------------------------------------------------------------------ 1 LOS SANTOS
  T(1, `
& { --ic-filter: grayscale(1) brightness(2.2) contrast(.8) drop-shadow(0 1px 2px rgba(0,0,0,.9)); --w-bg: rgba(0,0,0,.5); --w-bd: 1px solid rgba(255,255,255,.4); --w-sh: none; --w-r: 4px; --w-fg: #fff; --w-on: rgba(255,255,255,.22); }
& #topright { align-items: stretch; text-align: right; gap: 3px; }
& #topright::before { content: ''; position: absolute; inset: -14px -14px -24px -70px; background: linear-gradient(270deg, rgba(0,0,0,.5), transparent); z-index: -1; pointer-events: none; }
& .panel, & #heat, & #vitals, & #clock, & #route-info { background: none; border: 0; box-shadow: none; border-radius: 0; text-shadow: 0 1px 2px #000, 0 0 8px rgba(0,0,0,.8); }
& #status .date { background: none; color: rgba(255,255,255,.75); text-align: right; padding: 0 2px; font-size: 11px; margin: 0; }
& #status .passage { justify-content: flex-end; padding: 0 2px; }
& #status .passage .lbl { opacity: .7; } & #status .passage b { font-size: 13px; } & #status .passage i { margin-left: 0; }
& #status .pbar { margin: 2px 0 0; height: 2px; border: 0; background: rgba(255,255,255,.25); } & #pass-fill { background: #fff; }
& #cash { justify-content: flex-end; margin: 0; font-size: 30px; line-height: 1.1; color: #8ed46d; letter-spacing: 1px; } & #cash::before { display: none; }
& #heat { grid-template-columns: 1fr; padding: 0; } & #heat .lbl { display: none; }
& #stars { font-size: 22px; } & #stars span { color: rgba(255,255,255,.22); -webkit-text-stroke: 0; } & #stars span.on { color: #ffe066; -webkit-text-stroke: 0; text-shadow: 0 1px 3px #000, 0 0 8px rgba(255,200,0,.6); }
& #response { color: #ffe066; }
& #vitals { padding: 0; gap: 3px; }
& #vitals .v-gun { grid-template-columns: 1fr 104px; } & #vitals .v-ic { order: 2; height: 48px; } & #weapon-name { font-size: 11px; opacity: .75; }
& #weapon-ammo { justify-content: flex-end; } & #weapon-ammo b { font-size: 32px; } & #weapon-ammo span { color: #fff; opacity: .6; font-size: 14px; }
& #vitals .v-mag { height: 2px; border: 0; margin-top: 10px; background: rgba(255,255,255,.25); } & #vitals .v-mag span { background: #fff; } & #vitals .v-mag em { inset: auto 0 4px 0; color: #fff; font-size: 9px; }
& #vitals .v-hp { grid-template-columns: 1fr 26px; } & #vitals .v-hp label { display: none; } & #vitals .hp { height: 4px; border: 0; background: rgba(255,255,255,.2); } & #vitals .v-slots { display: none; }
& #mission-card { background: rgba(0,0,0,.5); color: #fff; border-left: 3px solid #ffe066; box-shadow: none; text-align: left; } & #mission-card .mc-head, & #mc-timer { color: #ffe066; }
& #clock { color: #fff; }
`),
  // ------------------------------------------------------------------------------------------------------------ 2 VICE NEON
  T(2, `
& { --ic-filter: drop-shadow(0 0 6px rgba(32,227,255,.75)); --w-bg: linear-gradient(160deg, rgba(34,10,60,.92), rgba(14,6,36,.92)); --w-bd: 1px solid #ff2e93; --w-sh: 0 0 10px rgba(255,46,147,.55); --w-r: 3px; --w-fg: #fff; --w-on: linear-gradient(160deg, #6a1fb0, #c0176f); }
& .panel, & #heat, & #vitals, & #clock, & #route-info { background: linear-gradient(160deg, rgba(34,10,60,.92), rgba(14,6,36,.92)); border: 1px solid #ff2e93; border-radius: 3px; color: #fff; box-shadow: 0 0 10px rgba(255,46,147,.5), inset 0 0 12px rgba(255,46,147,.16); text-shadow: 0 0 6px rgba(255,46,147,.55); }
& #status .date { background: linear-gradient(90deg, #ff2e93, #7a2cff); font-style: italic; letter-spacing: 3px; }
& #status .passage b { color: #20e3ff; text-shadow: 0 0 8px rgba(32,227,255,.8); } & #status .pbar { background: #1a0d33; border-color: #7a2cff; } & #pass-fill { background: linear-gradient(90deg, #ff2e93, #20e3ff); }
& #cash { color: #21f2b0; text-shadow: 0 0 8px rgba(33,242,176,.7); }
& #heat .lbl { color: #20e3ff; opacity: 1; } & #stars span { color: transparent; -webkit-text-stroke: 1px rgba(255,255,255,.3); } & #stars span.on { color: #ff2e93; -webkit-text-stroke: 1px #ffb3dc; text-shadow: 0 0 10px #ff2e93; }
& #weapon-name { font-style: italic; color: #ff8fc8; } & #weapon-ammo b { color: #20e3ff; text-shadow: 0 0 10px rgba(32,227,255,.85); } & #weapon-ammo.low b { color: #ff2e93; text-shadow: 0 0 10px #ff2e93; }
& #vitals .v-mag, & #vitals .hp { background: #1a0d33; border: 1px solid #7a2cff; } & #vitals .v-mag span { background: linear-gradient(90deg, #ff2e93, #ffb347); } & #vitals .v-mag em { color: #fff; }
& #vitals .hp span { background: linear-gradient(90deg, #21f2b0, #20e3ff); } & #vitals .hp.low span { background: #ff2e93; }
& #vitals .v-slot { border: 1px solid rgba(255,46,147,.4); --gun-dark: #1a0d33; } & #vitals .v-slot.on { background: rgba(255,46,147,.28); border-color: #20e3ff; box-shadow: 0 0 8px rgba(32,227,255,.6); } & #vitals .v-slot i { color: #20e3ff; }
& #mission-card { background: linear-gradient(160deg, rgba(34,10,60,.94), rgba(14,6,36,.94)); color: #fff; border: 1px solid #20e3ff; border-left: 5px solid #20e3ff; box-shadow: 0 0 10px rgba(32,227,255,.4); }
& #mission-card .mc-head, & #mc-timer { color: #ff8fc8; } & #mc-title { color: #20e3ff; } & #mc-extra .bar { border-color: #7a2cff; background: #1a0d33; } & #mc-extra .bar span { background: #ff2e93; }
& #clock .time { color: #20e3ff; text-shadow: 0 0 10px rgba(32,227,255,.8); } & #clock .phase b { color: #ff8fc8; } & #clock .dial .rim { fill: #1a0d33; stroke: #ff2e93; }
`),
  // ------------------------------------------------------------------------------------------------------------ 3 SAN ANDREAS
  T(3, `
& { --ic-filter: drop-shadow(1.5px 0 0 #000) drop-shadow(-1.5px 0 0 #000) drop-shadow(0 1.5px 0 #000) drop-shadow(0 -1.5px 0 #000); --w-bg: rgba(0,0,0,.55); --w-bd: 3px solid #000; --w-sh: none; --w-r: 0; --w-fg: #fff; --w-on: rgba(245,197,24,.9); }
& #topright { text-align: right; gap: 2px; } & #topright::before { content: ''; position: absolute; inset: -14px -14px -24px -70px; background: linear-gradient(270deg, rgba(0,0,0,.35), transparent); z-index: -1; pointer-events: none; }
& .panel, & #heat, & #vitals, & #clock, & #route-info { background: none; border: 0; box-shadow: none; border-radius: 0; text-shadow: ${SHADOW_OUTLINE}; font-weight: 700; }
& #status .date { background: none; color: #fff; text-align: right; padding: 0 2px; font-size: 12px; margin: 0; }
& #status .passage { justify-content: flex-end; padding: 0 2px; } & #status .passage i { margin-left: 0; opacity: 1; } & #status .passage b { font-size: 15px; }
& #status .pbar { margin: 3px 0 0; height: 6px; border: 2px solid #000; background: rgba(0,0,0,.6); } & #pass-fill { background: #f5c518; }
& #cash { justify-content: flex-end; margin: 0; font-size: 32px; line-height: 1.05; color: #8fd36a; letter-spacing: 1px; } & #cash::before { display: none; }
& #heat { grid-template-columns: 1fr; padding: 0; } & #heat .lbl { display: none; }
& #stars { font-size: 26px; } & #stars span { color: rgba(0,0,0,.45); -webkit-text-stroke: 1.5px rgba(0,0,0,.75); text-shadow: none; } & #stars span.on { color: #f5c518; -webkit-text-stroke: 2px #000; text-shadow: none; }
& #vitals { padding: 0; gap: 4px; }
& #vitals .v-gun { grid-template-columns: 1fr 112px; } & #vitals .v-ic { order: 2; height: 52px; } & #weapon-name { font-size: 12px; }
& #weapon-ammo { justify-content: flex-end; } & #weapon-ammo b { font-size: 32px; } & #weapon-ammo span { font: 700 22px var(--display); opacity: 1; }
& #vitals .v-mag { height: 6px; border: 2px solid #000; background: rgba(0,0,0,.6); } & #vitals .v-mag span { background: #fff; } & #vitals .v-mag em { display: none; }
& #vitals .v-hp { grid-template-columns: 1fr 30px; } & #vitals .v-hp label { display: none; } & #vitals .hp { height: 12px; border: 2px solid #000; background: #2a0a0a; } & #vitals .hp span { background: #c0302b; } & #vitals .hp.low span { background: #ff3b30; }
& #vitals .v-slots { display: none; }
& #mission-card { background: rgba(0,0,0,.4); color: #fff; border-left: 4px solid #f5c518; box-shadow: none; text-align: left; text-shadow: ${SHADOW_OUTLINE}; } & #mission-card .mc-head, & #mc-timer { color: #f5c518; }
& #clock { color: #fff; }
`),
  // ------------------------------------------------------------------------------------------------------------ 4 NOIR 1970: the game's own look (nothing to add)
  '',
  // ------------------------------------------------------------------------------------------------------------ 5 TACTICAL
  T(5, `
& { --ic-filter: none; --w-bg: rgba(8,12,10,.82); --w-bd: 0; --w-sh: inset 3px 0 0 #ff8a1f; --w-r: 0; --w-fg: #e6e9df; --w-on: rgba(255,138,31,.35); }
& .panel, & #heat, & #vitals, & #clock, & #route-info { background: rgba(8,12,10,.8); border: 0; border-left: 3px solid #ff8a1f; border-radius: 0; color: #e6e9df; box-shadow: none; font-family: 'Courier New', monospace;
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px)); }
& #status .date { background: #ff8a1f; color: #0a0d0a; font-weight: 700; letter-spacing: 3px; } & #status .passage b { color: #ff8a1f; }
& #status .pbar { border: 1px solid #3a4338; background: none; } & #pass-fill { background: repeating-linear-gradient(90deg, #ff8a1f 0 5px, transparent 5px 7px); }
& #cash { color: #9bd37a; } & #heat .lbl { color: #ff8a1f; opacity: 1; font-family: 'Courier New', monospace; }
& #stars span { color: #2a312a; -webkit-text-stroke: 1px #4a554a; } & #stars span.on { color: #ff8a1f; -webkit-text-stroke: 1px #0a0d0a; }
& #weapon-name { color: #ff8a1f; font-family: 'Courier New', monospace; font-weight: 700; } & #weapon-ammo b { font: 700 30px 'Courier New', monospace; color: #fff; } & #weapon-ammo span { font: 700 13px 'Courier New', monospace; color: #ff8a1f; opacity: 1; }
& #vitals .v-mag, & #vitals .hp { border: 1px solid #3a4338; background: none; height: 8px; } & #vitals .v-mag span { background: repeating-linear-gradient(90deg, #ff8a1f 0 5px, transparent 5px 7px); }
& #vitals .v-mag.reload span { background: repeating-linear-gradient(90deg, #ffd24a 0 5px, transparent 5px 7px); } & #vitals .v-mag.empty span { background: repeating-linear-gradient(90deg, #ff3b30 0 5px, transparent 5px 7px); } & #vitals .v-mag em { color: #fff; font-family: 'Courier New', monospace; }
& #vitals .hp span { background: repeating-linear-gradient(90deg, #8fd36a 0 5px, transparent 5px 7px); } & #vitals .hp.low span { background: repeating-linear-gradient(90deg, #ff3b30 0 5px, transparent 5px 7px); } & #vitals .v-hp { font-family: 'Courier New', monospace; }
& #vitals .v-slot { border: 1px solid #3a4338; --gun-dark: #0a0d0a; } & #vitals .v-slot.on { background: rgba(255,138,31,.3); border-color: #ff8a1f; } & #vitals .v-slot i { color: #ff8a1f; }
& #mission-card { background: rgba(8,12,10,.84); color: #e6e9df; border-left: 3px solid #ff8a1f; box-shadow: none; clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px)); }
& #mission-card .mc-head, & #mc-timer { color: #ff8a1f; } & #mc-extra .bar { border-color: #3a4338; background: none; } & #mc-extra .bar span { background: #ff8a1f; }
& #clock .time { font-family: 'Courier New', monospace; color: #fff; } & #clock .phase b { color: #ff8a1f; } & #clock .dial .rim { fill: #0a0d0a; stroke: #ff8a1f; }
`),
  // ------------------------------------------------------------------------------------------------------------ 6 HOLOGRAM
  T(6, `
& { --ic-filter: grayscale(1) brightness(2) sepia(1) hue-rotate(165deg) saturate(3.5) drop-shadow(0 0 4px #38d6ff); --w-bg: linear-gradient(180deg, rgba(10,60,80,.5), rgba(4,24,36,.6)); --w-bd: 1px solid rgba(90,225,255,.7); --w-sh: 0 0 12px rgba(40,200,255,.3); --w-r: 6px; --w-fg: #bff4ff; --w-on: rgba(60,200,240,.4); }
& .panel, & #heat, & #vitals, & #clock, & #route-info { background: repeating-linear-gradient(0deg, rgba(255,255,255,.04) 0 1px, transparent 1px 3px), linear-gradient(180deg, rgba(10,60,80,.42), rgba(4,24,36,.55));
  border: 1px solid rgba(90,225,255,.75); border-radius: 6px; color: #bff4ff; box-shadow: 0 0 14px rgba(40,200,255,.3), inset 0 0 18px rgba(40,200,255,.12); backdrop-filter: blur(5px); text-shadow: 0 0 6px rgba(80,220,255,.6); font-weight: 300; }
& #status .date { background: rgba(60,200,240,.22); color: #e8fbff; border-bottom: 1px solid rgba(90,225,255,.6); font-weight: 400; letter-spacing: 4px; border-radius: 5px 5px 0 0; }
& #status .passage b { color: #fff; font-weight: 400; } & #status .pbar { background: rgba(60,200,240,.12); border-color: rgba(90,225,255,.6); } & #pass-fill { background: linear-gradient(90deg, #38d6ff, #b6f4ff); }
& #cash { color: #8ffcd0; } & #heat .lbl { color: #7ae7ff; opacity: 1; }
& #stars span { color: transparent; -webkit-text-stroke: 1px rgba(122,231,255,.45); } & #stars span.on { color: #7ae7ff; -webkit-text-stroke: 1px #e8fbff; text-shadow: 0 0 10px #38d6ff; }
& #weapon-name { color: #7ae7ff; letter-spacing: 5px; } & #weapon-ammo b { color: #fff; font-weight: 300; text-shadow: 0 0 12px #38d6ff; } & #weapon-ammo span { color: #7ae7ff; opacity: 1; }
& #vitals .v-mag, & #vitals .hp { background: rgba(60,200,240,.12); border: 1px solid rgba(90,225,255,.55); } & #vitals .v-mag span { background: linear-gradient(90deg, #38d6ff, #b6f4ff); } & #vitals .v-mag em { color: #04202c; }
& #vitals .hp span { background: linear-gradient(90deg, #38d6ff, #9ffbe0); } & #vitals .hp.low span { background: #ff5a6e; }
& #vitals .v-slot { border: 1px solid rgba(90,225,255,.3); --gun-dark: #062030; } & #vitals .v-slot.on { background: rgba(90,225,255,.28); border-color: #b6f4ff; } & #vitals .v-slot i { color: #7ae7ff; }
& #mission-card { background: linear-gradient(180deg, rgba(10,60,80,.5), rgba(4,24,36,.62)); color: #dff9ff; border: 1px solid rgba(90,225,255,.7); border-left: 4px solid #7ae7ff; border-radius: 6px; box-shadow: 0 0 14px rgba(40,200,255,.3); backdrop-filter: blur(5px); }
& #mission-card .mc-head, & #mc-timer { color: #7ae7ff; } & #mc-extra .bar { border-color: rgba(90,225,255,.6); background: rgba(60,200,240,.12); } & #mc-extra .bar span { background: #38d6ff; }
& #clock .time { color: #fff; font-weight: 300; text-shadow: 0 0 10px #38d6ff; } & #clock .phase b { color: #7ae7ff; } & #clock .dial .rim { fill: rgba(4,24,36,.8); stroke: #7ae7ff; }
`),
  // ------------------------------------------------------------------------------------------------------------ 7 MINIMAL
  T(7, `
& { --ic-filter: grayscale(1) brightness(2.2) contrast(.8) drop-shadow(0 1px 2px rgba(0,0,0,.9)); --w-bg: rgba(0,0,0,.5); --w-bd: 1px solid rgba(255,255,255,.3); --w-sh: none; --w-r: 2px; --w-fg: #fff; --w-on: rgba(255,255,255,.2); }
& #topright { width: 196px; gap: 5px; text-align: right; } & #topright::before { content: ''; position: absolute; inset: -12px -12px -20px -50px; background: linear-gradient(270deg, rgba(0,0,0,.38), transparent); z-index: -1; pointer-events: none; }
& .panel, & #heat, & #vitals, & #clock, & #route-info { background: none; border: 0; border-bottom: 1px solid rgba(255,255,255,.22); box-shadow: none; border-radius: 0; text-shadow: 0 1px 2px #000, 0 0 6px rgba(0,0,0,.7); }
& #status { padding: 0 0 4px; } & #status .date { background: none; color: rgba(255,255,255,.6); text-align: right; padding: 0 2px; font-size: 10px; margin: 0; }
& #status .passage { justify-content: flex-end; padding: 0 2px; font-size: 10px; } & #status .passage b { font-size: 12px; } & #status .passage i { margin-left: 0; }
& #status .pbar { display: none; } & #cash { justify-content: flex-end; margin: 0; font-size: 14px; } & #cash::before { opacity: .5; font-size: 9px; }
& #heat { grid-template-columns: 1fr; padding: 0 0 3px; } & #heat .lbl { display: none; } & #stars { font-size: 15px; } & #stars span { color: rgba(255,255,255,.2); -webkit-text-stroke: 0; } & #stars span.on { color: #fff; -webkit-text-stroke: 0; text-shadow: 0 1px 2px #000; }
& #vitals { padding: 0 0 5px; gap: 3px; } & #vitals .v-gun { grid-template-columns: 1fr 64px; } & #vitals .v-ic { order: 2; height: 26px; }
& #weapon-name { font-size: 10px; opacity: .7; } & #weapon-ammo { justify-content: flex-end; min-height: 20px; } & #weapon-ammo b { font-size: 20px; } & #weapon-ammo span { font-size: 11px; color: #fff; }
& #vitals .v-mag { height: 2px; border: 0; background: rgba(255,255,255,.2); } & #vitals .v-mag span { background: #fff; } & #vitals .v-mag em { inset: auto 0 3px 0; color: #fff; font-size: 8px; }
& #vitals .v-hp { grid-template-columns: 1fr 22px; } & #vitals .v-hp label { display: none; } & #vitals .v-hp b { font-size: 11px; } & #vitals .hp { height: 3px; border: 0; background: rgba(255,255,255,.2); } & #vitals .v-slots { display: none; }
& #mission-card { background: none; color: #fff; border: 0; border-left: 2px solid #fff; box-shadow: none; text-align: left; text-shadow: 0 1px 2px #000; padding: 2px 8px; } & #mission-card .mc-head, & #mc-timer { color: rgba(255,255,255,.7); }
& #mc-title { font-size: 14px; } & #mc-extra .bar { border-color: #fff; background: none; } & #mc-extra .bar span { background: #fff; }
& #clock { width: 118px; padding: 2px 4px 3px; grid-template-columns: 28px 1fr; } & #clock .dial { width: 28px; height: 28px; } & #clock .time { font-size: 17px; } & #clock .phase small { display: none; } & #clock .bar { display: none; }
`),
  // ------------------------------------------------------------------------------------------------------------ 8 LCD
  T(8, `
& { --ic-filter: grayscale(1) brightness(1.9) sepia(1) hue-rotate(50deg) saturate(4) drop-shadow(0 0 4px #45ff45); --w-bg: #0b140b; --w-bd: 2px solid #3f7a3f; --w-sh: inset 0 0 0 2px #0b140b, inset 0 0 0 3px #254425; --w-r: 2px; --w-fg: #8dff8d; --w-on: #1c4a1c; }
& .panel, & #heat, & #vitals, & #clock, & #route-info { background: repeating-linear-gradient(0deg, rgba(0,0,0,.28) 0 1px, transparent 1px 3px), #0b140b; border: 2px solid #3f7a3f; border-radius: 2px; color: #8dff8d;
  box-shadow: inset 0 0 0 2px #0b140b, inset 0 0 0 3px #254425, 0 0 12px rgba(80,255,80,.15); font-family: 'Courier New', monospace; text-shadow: 0 0 6px rgba(110,255,110,.6); }
& #status .date { background: #8dff8d; color: #0b140b; text-shadow: none; font-weight: 700; } & #status .passage b { color: #d6ff8d; } & #status .pbar { border-color: #3f7a3f; background: #0b140b; } & #pass-fill { background: repeating-linear-gradient(90deg, #8dff8d 0 4px, transparent 4px 5px); }
& #cash { color: #d6ff8d; } & #heat .lbl { color: #8dff8d; opacity: 1; font-family: 'Courier New', monospace; } & #stars span { color: #1c3a1c; -webkit-text-stroke: 1px #2f5a2f; } & #stars span.on { color: #d6ff8d; -webkit-text-stroke: 1px #0b140b; text-shadow: 0 0 8px #8dff8d; }
& #weapon-name { font-family: 'Courier New', monospace; font-weight: 700; } & #weapon-ammo b { font: 700 30px 'Courier New', monospace; color: #d6ff8d; text-shadow: 0 0 10px #8dff8d; } & #weapon-ammo span { font: 700 13px 'Courier New', monospace; color: #8dff8d; opacity: .8; }
& #vitals .v-mag, & #vitals .hp { border: 1px solid #3f7a3f; background: #0b140b; border-radius: 0; } & #vitals .v-mag span { background: repeating-linear-gradient(90deg, #8dff8d 0 4px, transparent 4px 5px); }
& #vitals .v-mag.reload span { background: repeating-linear-gradient(90deg, #ffe066 0 4px, transparent 4px 5px); } & #vitals .v-mag.empty span { background: repeating-linear-gradient(90deg, #ff5a4d 0 4px, transparent 4px 5px); } & #vitals .v-mag em { color: #d6ff8d; font-family: 'Courier New', monospace; text-shadow: none; mix-blend-mode: normal; }
& #vitals .hp span { background: repeating-linear-gradient(90deg, #8dff8d 0 4px, transparent 4px 5px); } & #vitals .hp.low span { background: repeating-linear-gradient(90deg, #ff5a4d 0 4px, transparent 4px 5px); } & #vitals .v-hp { font-family: 'Courier New', monospace; }
& #vitals .v-slot { border: 1px solid #2f5a2f; --gun-dark: #0b140b; border-radius: 0; } & #vitals .v-slot.on { background: #1c4a1c; border-color: #8dff8d; } & #vitals .v-slot i { color: #d6ff8d; }
& #mission-card { background: repeating-linear-gradient(0deg, rgba(0,0,0,.28) 0 1px, transparent 1px 3px), #0b140b; color: #8dff8d; border: 2px solid #3f7a3f; border-left: 6px solid #8dff8d; box-shadow: 0 0 12px rgba(80,255,80,.15); font-family: 'Courier New', monospace; border-radius: 2px; }
& #mission-card .mc-head, & #mc-timer { color: #d6ff8d; } & #mc-title { font-family: 'Courier New', monospace; } & #mc-obj, & #mc-obj-en { font-family: 'Courier New', monospace; } & #mc-extra .bar { border-color: #3f7a3f; background: #0b140b; } & #mc-extra .bar span { background: #8dff8d; }
& #clock .time { font-family: 'Courier New', monospace; color: #d6ff8d; text-shadow: 0 0 10px #8dff8d; } & #clock .phase b { color: #8dff8d; } & #clock .dial .rim { fill: #0b140b; stroke: #8dff8d; }
`),
  // ------------------------------------------------------------------------------------------------------------ 9 PROPAGANDA
  T(9, `
& { --ic-filter: drop-shadow(2px 2px 0 #1c1a16); --w-bg: #efe3c6; --w-bd: 3px solid #1c1a16; --w-sh: 4px 4px 0 #c8102e; --w-r: 0; --w-fg: #1c1a16; --w-on: #c8102e; }
& .panel, & #heat, & #clock, & #route-info { background: #efe3c6; color: #1c1a16; border: 3px solid #1c1a16; border-radius: 0; box-shadow: 5px 5px 0 #c8102e; font-weight: 700; }
& #vitals { background: repeating-linear-gradient(135deg, rgba(0,0,0,.08) 0 6px, transparent 6px 12px), #c8102e; color: #efe3c6; border: 3px solid #1c1a16; border-radius: 0; box-shadow: 5px 5px 0 #1c1a16; transform: rotate(.5deg); }
& #status { transform: rotate(-.4deg); } & #status .date { background: #1c1a16; color: #efe3c6; letter-spacing: 3px; } & #status .passage b { color: #c8102e; } & #status .pbar { border: 2px solid #1c1a16; background: #e9dcb9; } & #pass-fill { background: #c8102e; }
& #cash { color: #2d6b2d; } & #cash::before { color: #1c1a16; opacity: .8; } & #heat .lbl { color: #c8102e; opacity: 1; } & #stars span { color: transparent; -webkit-text-stroke: 1.5px #1c1a16; } & #stars span.on { color: #c8102e; -webkit-text-stroke: 1.5px #1c1a16; text-shadow: 2px 2px 0 #1c1a16; }
& #weapon-name { letter-spacing: 4px; font-weight: 700; } & #weapon-ammo b { color: #fff3d0; font-size: 30px; text-shadow: 2px 2px 0 #1c1a16; } & #weapon-ammo span { color: #efe3c6; opacity: .9; }
& #vitals .v-mag, & #vitals .hp { background: #7a0c1e; border: 2px solid #1c1a16; } & #vitals .v-mag span { background: #efe3c6; } & #vitals .v-mag em { color: #1c1a16; }
& #vitals .v-mag.reload span { background: #d9a441; } & #vitals .hp span { background: #efe3c6; } & #vitals .hp.low span { background: #1c1a16; }
& #vitals .v-slot { border: 2px solid #1c1a16; background: #e9dcb9; color: #1c1a16; --gun-dark: #e9dcb9; } & #vitals .v-slot.on { background: #1c1a16; color: #efe3c6; border-color: #1c1a16; --gun-dark: #1c1a16; } & #vitals .v-slot i { color: #c8102e; } & #vitals .v-slot.on i { color: #efe3c6; }
& #vitals .v-slot .gun-ic { filter: none; }
& #mission-card { background: #efe3c6; border: 3px solid #1c1a16; border-left: 10px solid #c8102e; box-shadow: 5px 5px 0 #1c1a16; transform: rotate(-.3deg); }
& #clock { transform: rotate(-.8deg); } & #clock .time { color: #c8102e; text-shadow: none; } & #clock .phase b { color: #1c1a16; } & #clock .dial .rim { fill: #efe3c6; stroke: #1c1a16; } & #clock .dial .ground { fill: #1c1a16; } & #clock.night { border-color: #1c1a16; }
& #route-info { color: #1c1a16; border-color: #1c1a16; box-shadow: 4px 4px 0 #2f6fd0; }
`),
  // ------------------------------------------------------------------------------------------------------------ 10 BULLET BELT
  T(10, `
& { --ic-filter: none; --w-bg: linear-gradient(180deg, #2d2016, #1b130c); --w-bd: 2px solid #8a6a2e; --w-sh: inset 0 0 0 2px #1b130c, inset 0 0 0 3px rgba(217,164,65,.45); --w-r: 3px; --w-fg: #f0dcae; --w-on: linear-gradient(180deg, #6b4a1b, #3d2a10); }
& .panel, & #heat, & #vitals, & #clock, & #route-info { background: linear-gradient(180deg, #2d2016, #1b130c); border: 2px solid #8a6a2e; border-radius: 3px; color: #f0dcae; box-shadow: inset 0 0 0 2px #1b130c, inset 0 0 0 3px rgba(217,164,65,.4), 3px 3px 0 rgba(0,0,0,.45); }
& #status .date { background: #8a6a2e; color: #1b130c; letter-spacing: 3px; font-weight: 700; } & #status .passage b { color: #f2c14e; } & #status .pbar { border-color: #8a6a2e; background: #1b130c; } & #pass-fill { background: linear-gradient(180deg, #f2d68a, #b8862c); }
& #cash { color: #cfe8a0; } & #heat .lbl { color: #d9a441; opacity: 1; } & #stars span { color: #3a2a18; -webkit-text-stroke: 1px #6b4f22; } & #stars span.on { color: #f2c14e; -webkit-text-stroke: 1px #1b130c; text-shadow: 0 0 6px rgba(242,193,78,.5); }
& #weapon-name { color: #d9a441; } & #weapon-ammo b { color: #f2d68a; font-size: 22px; } & #weapon-ammo span { color: #f0dcae; }
& #vitals .v-mag { height: 12px; border: 0; background: none; } & #vitals .v-mag span { display: none; } & #vitals .v-mag em { inset: 0; color: #f2c14e; font-size: 9px; letter-spacing: 4px; }
& #vitals .v-bullets { display: flex; } & #vitals .hp { background: #1b130c; border: 1px solid #8a6a2e; } & #vitals .hp span { background: linear-gradient(180deg, #9ad06b, #4a8a3c); } & #vitals .hp.low span { background: #c8102e; }
& #vitals .v-slot { border: 1px solid #6b4f22; --gun-dark: #1b130c; } & #vitals .v-slot.on { background: linear-gradient(180deg, #6b4a1b, #3d2a10); border-color: #f2c14e; } & #vitals .v-slot i { color: #f2c14e; }
& #mission-card { background: linear-gradient(180deg, #2d2016, #1b130c); color: #f0dcae; border: 2px solid #8a6a2e; border-left: 7px solid #f2c14e; box-shadow: inset 0 0 0 2px #1b130c, inset 0 0 0 3px rgba(217,164,65,.4); border-radius: 3px; }
& #mission-card .mc-head, & #mc-timer { color: #d9a441; } & #mc-title { color: #f2d68a; } & #mc-extra .bar { border-color: #8a6a2e; background: #1b130c; } & #mc-extra .bar span { background: #f2c14e; }
& #clock .time { color: #f2d68a; } & #clock .phase b { color: #d9a441; } & #clock .dial .rim { fill: #1b130c; stroke: #8a6a2e; }
`),
];

const COMMON = `
/* the pieces every style shares */
body[data-hud] #vitals .gun-ic, body[data-hud] #wheel .gun-ic { filter: var(--ic-filter, none); }
body[data-hud] #wheel .slot { background: var(--w-bg); border: var(--w-bd); box-shadow: var(--w-sh); border-radius: var(--w-r); color: var(--w-fg); }
body[data-hud] #wheel .slot.on { background: var(--w-on); }
body[data-hud] #wheel .hub { color: var(--w-fg); }
#hud-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
#hud-buttons button { font: 600 13px var(--display); letter-spacing: 2px; padding: 4px 9px; background: var(--ink); color: var(--cream); border: 2px solid var(--ink); cursor: pointer; }
#hud-buttons button.on { background: var(--red); border-color: var(--red); }
#hud-note { font: 12px var(--type); opacity: .7; margin-top: 4px; }
`;

const attempt = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };

export class HudStyle {
  constructor(G) {
    this.g = G;
    const style = document.createElement('style'); style.textContent = COMMON + THEMES.join('\n'); document.head.append(style);
    const asked = Number(new URLSearchParams(location.search).get('hud')), saved = Number(attempt(() => localStorage.getItem('islaRoja.hud')));
    this.id = HUD_THEMES.some((t) => t.id === asked) ? asked : HUD_THEMES.some((t) => t.id === saved) ? saved : DEFAULT_HUD;
    this.buildMenu();
    this.set(this.id, false);
    addEventListener('keydown', (e) => {
      if (e.code !== 'F4') return;
      e.preventDefault(); this.step(e.shiftKey ? -1 : 1);
    });
  }

  get theme() { return HUD_THEMES.find((t) => t.id === this.id); }

  set(id, announce = true) {
    this.id = id; document.body.dataset.hud = String(id);
    attempt(() => localStorage.setItem('islaRoja.hud', String(id)));
    this.buttons?.forEach((b) => b.classList.toggle('on', Number(b.dataset.id) === id));
    if (this.note) this.note.textContent = `${this.theme.id}/10 · ${this.theme.name}: ${this.theme.note}`;
    if (announce) this.g.hud?.toast(`HUD ${this.theme.id}/10 · ${this.theme.name}`, 'F4 next · Shift+F4 back');
    this.g.combat?.drawWheel?.();
  }
  step(d) { this.set(((this.id - 1 + d + HUD_THEMES.length) % HUD_THEMES.length) + 1); }

  /** The pause menu (Esc) gets a row of buttons for the ten styles. */
  buildMenu() {
    const box = document.getElementById('pause-extra'); if (!box) return;
    const sec = document.createElement('div');
    sec.innerHTML = `<h4>HUD STYLE · F4</h4><div id="hud-buttons">${HUD_THEMES.map((t) => `<button data-id="${t.id}">${t.id} ${t.name}</button>`).join('')}</div><div id="hud-note"></div>`;
    box.insertBefore(sec, box.querySelector('h4'));
    this.buttons = [...sec.querySelectorAll('button')]; this.note = sec.querySelector('#hud-note');
    this.buttons.forEach((b) => b.addEventListener('click', () => this.set(Number(b.dataset.id))));
  }
}
