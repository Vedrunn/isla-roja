// The settings screen: ten tabs built from the settings list in prefs.js, a key-binding editor, and the dialogs that go with them.
// It is drawn in the main menu's own language over its living scene, blurred (or over the paused city): see docs/settings-concepts.md.
//
//   rows        a toggle is an OFF / ON switch, a slider a hairline with a diamond knob, a choice ‹ VALUE › with a diamond per option (click
//               the value for the full list). A diamond before the label marks a
//               value that is not the default; a setting the browser or the GPU cannot do is shown greyed out, with the reason.
//   info        the panel on the right explains the row under the mouse or the controller's cursor: what it does, what it costs,
//               when it takes effect (at once, after a 15-second confirmation, or after a restart) and its default.
//   confirm     display mode, monitor and render resolution apply at once and go back by themselves after 15 s unless KEEP is pressed.
//   undo        UNDO CHANGES puts everything back as it was when the screen was opened; RESTORE TAB / RESTORE ALL go to the defaults.
//   bindings    two keys (or mouse buttons) and one controller button per action. A key another action uses at the same time is swapped,
//               so nothing is ever left unbound or doubly bound; actions used in different places (on foot / in a car) may share one.
//   navigation  mouse, keyboard (arrows, ENTER, ESC, PG UP / PG DN for the tabs, DEL to restore one setting) or controller
//               (stick / D-pad, A, B, LB / RB for the tabs, Y to restore one setting).
// Everything is saved as it changes (prefs.js); there is nothing to "apply".
import { store, TABS, SETTINGS, DEF, LAYOUTS, layoutBindings, tabGroups } from './prefs.js';
import { PRESETS, TIERS } from './perfmode.js';
import { PERF_CSS, perfHeader, perfUpdate, perfCards, pips } from './perfui.js';
import { Input, ACTIONS, ACTION, keyName, conflicts } from './input.js';
import { RAW } from './settings.js';
import { uiTone } from './title/audio.js';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const REDUCED = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm');
const CTX = [['general', 'EVERYWHERE'], ['foot', 'ON FOOT'], ['both', 'ON FOOT AND IN A VEHICLE'], ['vehicle', 'IN A VEHICLE']];
const WHEN = { live: 'Takes effect at once.', confirm: 'Takes effect at once; you then have 15 seconds to keep it, or it goes back.', restart: 'Takes effect the next time the game starts.' };
const CONFIRM_S = 15;
const CHOICE = '<div class="sm-ch"><button class="sm-arr" data-a="prev" tabindex="-1" aria-label="Previous">‹</button><button class="sm-val" data-a="list" tabindex="-1"></button><button class="sm-arr" data-a="next" tabindex="-1" aria-label="Next">›</button><span class="sm-pips"></span></div>';
const STICK = { 'ly-': 'L-STICK ↑', 'ly+': 'L-STICK ↓', 'lx-': 'L-STICK ←', 'lx+': 'L-STICK →' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const CSS = `
/* The settings screen in the main menu's own language: no card and no boxes. Floating ivory capitals on the living key art (or the paused
   city) under a veil, the title in the logo's script, a gold diamond and hairline that glide to the chosen category, hairline sliders with the
   main menu's diamond knob, OFF / ON word switches, ‹ VALUE › selectors with position diamonds, typewritten notes on the right. */
#settings.screen { display: block; background: none; overflow: hidden; }
#settings.screen.hidden { display: none !important; }
#settings .sm { position: absolute; inset: 0; --ivory: #efe3c6; --gold-a: #f6d98e; --gold-b: #d9a441; --gold-c: #8a6a2e; --ease: cubic-bezier(.2,.7,.2,1);
  --glow: 0 1px 2px rgba(0,0,0,.85), 0 0 14px rgba(246,200,110,.5), 0 0 34px rgba(242,170,70,.24); --ctl-w: clamp(200px, 21vw, 340px); text-align: left; color: var(--ivory); }

/* ---- the atmosphere: the veil where the type is, a slow warm light, fine grain */
.sm-atmo { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
/* the scene behind goes out of focus as the screen opens (a lens racking focus onto the type) and comes back as it closes */
.sm-veil { position: absolute; inset: 0; -webkit-backdrop-filter: blur(var(--blur, 14px)) saturate(1.08); backdrop-filter: blur(var(--blur, 14px)) saturate(1.08);
  background:
    linear-gradient(90deg, rgba(6,4,3,.9) 0%, rgba(6,4,3,.8) 20%, rgba(6,4,3,.66) 46%, rgba(6,4,3,.6) 68%, rgba(6,4,3,.82) 100%),
    linear-gradient(0deg, rgba(5,3,2,.78) 0%, rgba(5,3,2,0) 24%),
    linear-gradient(180deg, rgba(5,3,2,.5) 0%, rgba(5,3,2,0) 18%),
    radial-gradient(ellipse 110% 85% at 50% 46%, rgba(0,0,0,0) 52%, rgba(0,0,0,.55) 100%); }
.sm-light { position: absolute; width: 90vmax; height: 90vmax; left: 30%; top: -48vmax; border-radius: 50%;
  background: radial-gradient(circle, rgba(255,150,64,.13) 0%, rgba(214,72,26,.06) 34%, rgba(214,72,26,0) 66%);
  transform: translate(calc(var(--mx, 0) * 2vw), calc(var(--my, 0) * 2vh)); transition: transform 1.6s var(--ease); }
.sm-light::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: inherit; animation: sm-drift 19s ease-in-out infinite alternate; }
.sm-grain { position: absolute; inset: -60px; opacity: .07; animation: sm-grain 1s steps(5) infinite;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 .9 0 0 0 0 .75 0 0 0 1.4 -.35'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)'/%3E%3C/svg%3E"); }
@keyframes sm-drift { 0% { transform: translate(-6%, 2%) scale(1); opacity: .7; } 100% { transform: translate(8%, 6%) scale(1.12); opacity: 1; } }
@keyframes sm-grain { 0% { transform: translate(0, 0); } 20% { transform: translate(-31px, 17px); } 40% { transform: translate(23px, -41px); } 60% { transform: translate(-13px, 37px); } 80% { transform: translate(41px, 9px); } }

/* ---- the frame: title and categories on the left, the options in the middle, the notes on the right, the buttons along the bottom */
.sm-frame { position: relative; zoom: var(--menu-k, 1); width: calc(100vw / var(--menu-k, 1)); height: calc(100vh / var(--menu-k, 1)); display: grid;
  grid-template-columns: clamp(210px, 18vw, 320px) minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; grid-template-areas: "head main" "tabs main" "foot foot";
  column-gap: clamp(24px, 3.4vw, 72px); padding: clamp(20px, 4.4vh, 58px) clamp(24px, 4.2vw, 96px) clamp(12px, 2.4vh, 28px); }
.sm-head { grid-area: head; padding-bottom: clamp(12px, 3.4vh, 40px); }
.sm-title { font: 400 clamp(50px, 4.9vw, 90px)/1 Playball, cursive; color: #f3e5c4; margin: 0 0 0 -4px; white-space: nowrap; letter-spacing: 0;
  text-shadow: 0 0 3px rgba(243,229,196,.6), 4px 5px 0 rgba(30,14,6,.7), 0 0 40px rgba(255,220,160,.22); }
.sm-head::after { content: ''; display: block; width: 84px; height: 1px; margin-top: clamp(10px, 1.6vh, 18px); background: linear-gradient(90deg, var(--gold-b), rgba(217,164,65,0)); }

/* the categories: the main menu's buttons, mirrored to the left; a diamond and a hairline glide to the chosen one */
.sm-tabs { grid-area: tabs; position: relative; display: flex; flex-direction: column; align-items: flex-start; align-self: start; }
.sm-tab { position: relative; display: flex; align-items: baseline; padding: clamp(5px, .95vh, 11px) 0 clamp(6px, 1.05vh, 12px) 24px; background: none; border: 0; cursor: pointer;
  font: 600 clamp(13px, 1vw, 17px) var(--display); letter-spacing: .3em; color: var(--ivory); text-shadow: 0 1px 2px rgba(0,0,0,.85); white-space: nowrap;
  transition: color .35s ease, text-shadow .45s ease, transform .5s var(--ease); }
.sm-tab i { font: 400 .66em var(--display); font-style: normal; letter-spacing: .1em; min-width: 3.4em; color: rgba(217,164,65,.6); transition: color .35s ease; }
.sm-tab span { opacity: .6; transition: opacity .35s ease; }
.sm-tab:hover, .sm-tab:focus-visible { color: #fff6d6; transform: translateX(6px); outline: none; }
.sm-tab:hover span { opacity: .92; }
.sm-tab:active { transform: translateX(7px) scale(.985); }
.sm-tab.on { color: #fff6d6; text-shadow: var(--glow); transform: translateX(4px); }
.sm-tab.on span { opacity: 1; } .sm-tab.on i { color: var(--gold-a); }
.sm-ind { position: absolute; left: 0; top: 0; height: var(--ih, 30px); width: var(--iw, 100px); transform: translate(var(--ix, 0), var(--iy, 0)); pointer-events: none; opacity: 0;
  transition: transform .55s var(--ease), width .55s var(--ease), height .55s var(--ease), opacity .4s ease; }
.sm-ind.on { opacity: 1; }
.sm-ind::before { content: ''; position: absolute; left: 3px; top: calc(50% - 4px); width: 6px; height: 6px; border: 1px solid var(--gold-a); background: rgba(246,217,142,.3);
  transform: rotate(45deg); box-shadow: 0 0 8px rgba(242,193,78,.7); }
.sm-ind::after { content: ''; position: absolute; left: 24px; right: -12px; bottom: 2px; height: 1px; box-shadow: 0 0 8px rgba(242,193,78,.45);
  background: linear-gradient(90deg, var(--gold-a) 0%, var(--gold-b) 45%, rgba(217,164,65,0) 100%); }

/* ---- the options */
.sm-main { grid-area: main; display: grid; grid-template-columns: minmax(0, 1fr) clamp(230px, 21vw, 360px); column-gap: clamp(22px, 3vw, 60px); min-height: 0; }
.sm-list { position: relative; overflow-y: auto; overflow-x: hidden; padding: clamp(10px, 2.4vh, 30px) 16px 30px 0;
  -webkit-mask-image: linear-gradient(180deg, transparent 0, #000 14px, #000 calc(100% - 30px), transparent); mask-image: linear-gradient(180deg, transparent 0, #000 14px, #000 calc(100% - 30px), transparent);
  transition: opacity .13s ease, transform .13s ease; }
.sm-list::-webkit-scrollbar, .sm-drop::-webkit-scrollbar { width: 3px; } .sm-list::-webkit-scrollbar-track, .sm-drop::-webkit-scrollbar-track { background: rgba(239,227,198,.05); }
.sm-list::-webkit-scrollbar-thumb, .sm-drop::-webkit-scrollbar-thumb { background: rgba(217,164,65,.42); } .sm-list::-webkit-scrollbar-thumb:hover { background: var(--gold-a); }
.sm-list.sm-leave { opacity: 0; transform: translateY(-6px); }
.sm-list h4 { display: flex; align-items: center; gap: 16px; font: 600 clamp(11px, .78vw, 13px) var(--display); letter-spacing: .55em; color: var(--gold-a); margin: 28px 0 4px 22px;
  text-shadow: 0 1px 2px #000; }
.sm-list h4:first-child { margin-top: 4px; }
.sm-list h4::after { content: ''; flex: 1; height: 1px; background: linear-gradient(90deg, rgba(217,164,65,.55), rgba(217,164,65,0)); }
.sm-row { position: relative; display: grid; grid-template-columns: minmax(170px, 1fr) var(--ctl-w); align-items: center; gap: 18px; min-height: 50px; padding: 3px 6px 3px 22px; }
.sm-row::before { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: 0; transform: scaleX(.94); transform-origin: left center;
  border-left: 1px solid rgba(246,217,142,.9); background: linear-gradient(90deg, rgba(217,164,65,.16), rgba(217,164,65,.05) 55%, rgba(217,164,65,0));
  transition: opacity .35s ease, transform .55s var(--ease); }
.sm-row::after { content: ''; position: absolute; left: 22px; right: 0; bottom: 0; height: 1px; pointer-events: none; background: linear-gradient(90deg, rgba(239,227,198,.09), rgba(239,227,198,.03) 70%, rgba(239,227,198,0)); }
.sm-row.cur::before { opacity: 1; transform: none; }
.sm-row.off { opacity: .36; }
#settings .sm-lab { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; min-width: 0; font: 500 clamp(13px, .96vw, 16px) var(--display); letter-spacing: .18em; text-transform: uppercase;
  color: var(--ivory); text-shadow: 0 1px 2px rgba(0,0,0,.9); transition: color .3s ease, text-shadow .4s ease, transform .45s var(--ease); }
.sm-lab .lt { opacity: .8; transition: opacity .3s ease; line-height: 1.3; }
.sm-row.cur .sm-lab { color: #fff6d6; text-shadow: 0 1px 2px rgba(0,0,0,.85), 0 0 14px rgba(246,200,110,.42); transform: translateX(4px); }
.sm-row.cur .sm-lab .lt { opacity: 1; }
.sm-lab .dot { position: absolute; left: -14px; top: calc(50% - 3px); width: 5px; height: 5px; background: var(--gold-a); box-shadow: 0 0 6px rgba(242,193,78,.75);
  transform: rotate(45deg) scale(0); transition: transform .4s var(--ease); }
.sm-row.mod .sm-lab .dot { transform: rotate(45deg) scale(1); }
.sm-badge { position: relative; flex: none; padding-left: 11px; font: 600 9px var(--display); letter-spacing: .26em; color: rgba(217,164,65,.72); text-shadow: none; white-space: nowrap; }
.sm-badge::before { content: ''; position: absolute; left: 0; top: calc(50% - 2.5px); width: 4px; height: 4px; border: 1px solid currentColor; transform: rotate(45deg); }
.sm-badge.rs { color: #e8806e; }
.sm-ctl { display: flex; align-items: center; justify-content: flex-end; gap: 10px; min-width: 0; }
.sm-ctl button { font: 600 clamp(12px, .9vw, 15px) var(--display); letter-spacing: .18em; color: var(--gold-a); background: none; border: 0; padding: 0; cursor: pointer; text-shadow: 0 1px 2px #000; }
.sm-ctl button:disabled { cursor: default; }

/* a choice: ‹ VALUE ›, with a diamond for each option under it */
.sm-ch { display: grid; grid-template-columns: 32px minmax(0, 1fr) 32px; grid-template-rows: 30px 7px; align-items: center; width: 100%; }
.sm-ch .sm-arr { grid-row: 1 / 3; height: 38px; font: 400 26px/1 var(--display); color: var(--gold-b); opacity: .45; transition: opacity .25s ease, color .25s ease, transform .3s var(--ease); }
.sm-row.cur .sm-arr { opacity: .95; }
.sm-arr:hover:not(:disabled) { color: #fff6d6; opacity: 1; text-shadow: var(--glow); }
.sm-arr[data-a="prev"]:hover:not(:disabled) { transform: translateX(-3px); } .sm-arr[data-a="next"]:hover:not(:disabled) { transform: translateX(3px); }
.sm-arr:active:not(:disabled) { transform: scale(.86) !important; }
.sm-arr.end { opacity: .14 !important; }
.sm-val { position: relative; height: 30px; overflow: hidden; white-space: nowrap; transition: color .3s ease, text-shadow .4s ease; }
.sm-val b { display: block; font-weight: 600; overflow: hidden; text-overflow: ellipsis; line-height: 30px; text-align: center; }
.sm-val b.in-r { animation: sm-from-r .34s var(--ease) both; } .sm-val b.in-l { animation: sm-from-l .34s var(--ease) both; }
.sm-row.cur .sm-val, .sm-val:hover:not(:disabled) { color: #fff6d6; text-shadow: var(--glow); }
@keyframes sm-from-r { from { opacity: 0; transform: translateX(16px); } } @keyframes sm-from-l { from { opacity: 0; transform: translateX(-16px); } }
.sm-pips { grid-column: 2; grid-row: 2; display: flex; justify-content: center; align-items: center; gap: 6px; height: 7px; pointer-events: none; }
.sm-pips i { width: 3px; height: 3px; background: rgba(239,227,198,.24); transform: rotate(45deg); transition: background .3s ease, transform .4s var(--ease), box-shadow .3s ease; }
.sm-pips i.on { background: var(--gold-a); transform: rotate(45deg) scale(1.6); box-shadow: 0 0 6px rgba(242,193,78,.8); }

/* a switch: OFF  ON, the hairline under the one that is set */
.sm-sw { position: relative; display: flex; height: 34px; align-items: center; }
.sm-sw span { width: 3.3em; text-align: center; color: rgba(239,227,198,.34); transition: color .3s ease, text-shadow .35s ease; }
.sm-sw:not(.on) .s0 { color: var(--ivory); } .sm-sw.on .s1 { color: var(--gold-a); }
.sm-row.cur .sm-sw:not(.on) .s0, .sm-row.cur .sm-sw.on .s1 { color: #fff6d6; text-shadow: var(--glow); }
.sm-sw:hover:not(:disabled) span { color: rgba(239,227,198,.6); }
.sm-sw i { position: absolute; left: 0; bottom: 3px; width: 3.3em; height: 1px; transition: transform .45s var(--ease), background .3s ease;
  background: linear-gradient(90deg, rgba(239,227,198,0), rgba(239,227,198,.7), rgba(239,227,198,0)); }
.sm-sw.on i { transform: translateX(100%); background: linear-gradient(90deg, rgba(217,164,65,0), var(--gold-a), rgba(217,164,65,0)); box-shadow: 0 0 8px rgba(242,193,78,.5); }
.sm-sw:active:not(:disabled) i { transform: translateX(50%) scaleX(.5); }

/* a slider: the main menu's hairline with its diamond knob; a faint mark follows the pointer along it */
.sm-sl { display: flex; align-items: center; gap: 16px; width: 100%; }
.sm-track { position: relative; flex: 1; display: flex; align-items: center; }
.sm-sl input { flex: 1; -webkit-appearance: none; appearance: none; height: 24px; margin: 0; cursor: ew-resize; outline: none;
  background: linear-gradient(90deg, rgba(217,164,65,.45), var(--gold-a)) 0 50% / var(--p, 50%) 1px no-repeat, linear-gradient(rgba(239,227,198,.2), rgba(239,227,198,.2)) 0 50% / 100% 1px no-repeat; }
.sm-row.cur .sm-sl input { filter: drop-shadow(0 0 3px rgba(242,193,78,.55)); }
.sm-sl input::-webkit-slider-thumb { -webkit-appearance: none; width: 9px; height: 9px; border: 0; background: var(--gold-a); transform: rotate(45deg);
  box-shadow: 0 0 8px rgba(242,193,78,.7); transition: transform .3s var(--ease), box-shadow .3s ease; }
.sm-sl input::-moz-range-thumb { width: 9px; height: 9px; border: 0; border-radius: 0; background: var(--gold-a); transform: rotate(45deg); box-shadow: 0 0 8px rgba(242,193,78,.7); }
.sm-row.cur .sm-sl input::-webkit-slider-thumb { transform: rotate(45deg) scale(1.3); }
.sm-sl input:active::-webkit-slider-thumb { transform: rotate(45deg) scale(1.6); box-shadow: 0 0 0 4px rgba(246,217,142,.14), 0 0 14px rgba(242,193,78,.95); }
.sm-sl input:disabled { cursor: default; }
.sm-ghost { position: absolute; top: calc(50% - 5px); left: var(--hx, 0); width: 1px; height: 10px; background: rgba(255,246,214,.7); pointer-events: none; opacity: 0; transition: opacity .25s ease; }
.sm-track:hover .sm-ghost { opacity: .55; }
.sm-sl output { min-width: 4.8em; text-align: right; font: 600 clamp(12px, .9vw, 15px) var(--display); letter-spacing: .12em; color: var(--gold-a); text-shadow: 0 1px 2px #000; transition: color .25s ease, text-shadow .3s ease; }
.sm-row.cur .sm-sl output { color: #fff6d6; }
.sm-sl.drag output { text-shadow: var(--glow); }

/* text buttons (in a row, along the bottom, in the dialogs): a hairline drawn in under them */
.sm-fb { position: relative; background: none; border: 0; padding: 8px 2px 10px; cursor: pointer; font: 600 clamp(11px, .8vw, 13px) var(--display); letter-spacing: .28em;
  color: var(--ivory); opacity: .66; text-shadow: 0 1px 2px rgba(0,0,0,.9); white-space: nowrap;
  transition: color .3s ease, opacity .3s ease, text-shadow .4s ease, transform .35s var(--ease); }
.sm-fb::after { content: ''; position: absolute; left: 0; right: .28em; bottom: 3px; height: 1px; transform: scaleX(0); transform-origin: left center; box-shadow: 0 0 8px rgba(242,193,78,.45);
  background: linear-gradient(90deg, var(--gold-a), var(--gold-b) 60%, rgba(217,164,65,0)); transition: transform .5s var(--ease); }
.sm-fb:hover:not(:disabled), .sm-fb.cur, .sm-fb:focus-visible { opacity: 1; color: #fff6d6; text-shadow: var(--glow); outline: none; }
.sm-fb:hover:not(:disabled)::after, .sm-fb.cur::after { transform: scaleX(1); }
.sm-fb:active:not(:disabled) { transform: translateY(1px) scale(.98); }
.sm-fb:disabled { opacity: .22; cursor: default; }
.sm-fb.go { color: #ffb0a6; opacity: .9; } .sm-fb.go::after { background: linear-gradient(90deg, #ee4a5f, rgba(200,16,46,0)); }
.sm-ctl .sm-fb { color: var(--gold-a); opacity: .9; }

/* ---- the notes on the right */
.sm-info { position: relative; overflow-y: auto; padding: clamp(14px, 2.8vh, 34px) 4px 20px 30px; scrollbar-width: none; }
.sm-info::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 1px;
  background: linear-gradient(180deg, rgba(217,164,65,0), rgba(217,164,65,.42) 18%, rgba(217,164,65,.14) 80%, rgba(217,164,65,0)); }
.sm-info .in { animation: sm-info .5s var(--ease) both; }
@keyframes sm-info { from { opacity: 0; transform: translateX(10px); } }
.sm-info h5 { font: 600 clamp(16px, 1.3vw, 22px)/1.3 var(--display); letter-spacing: .2em; text-transform: uppercase; color: #fff6d6; text-shadow: 0 1px 2px #000, 0 0 18px rgba(246,200,110,.25); }
.sm-info h5::after { content: ''; display: block; width: 46px; height: 1px; margin: 14px 0 16px; background: linear-gradient(90deg, var(--gold-b), rgba(217,164,65,0)); }
.sm-info p { font: clamp(12.5px, .9vw, 15px)/1.7 var(--type); color: rgba(239,227,198,.82); margin-bottom: 12px; text-shadow: 0 1px 2px #000; }
.sm-info p b { font: 600 .92em var(--display); letter-spacing: .2em; color: var(--gold-a); }
.sm-info .tip { color: var(--gold-a); } .sm-info .why { color: #ff9a8a; }
.sm-info dl { display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; margin-top: 20px; padding-top: 16px; position: relative; font: 500 clamp(11px, .76vw, 12.5px)/1.55 var(--display); letter-spacing: .12em; }
.sm-info dl::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 1px; background: linear-gradient(90deg, rgba(217,164,65,.3), rgba(217,164,65,0)); }
.sm-info dt { color: rgba(217,164,65,.7); letter-spacing: .28em; } .sm-info dd { color: var(--ivory); }

/* ---- the bottom: the message, the buttons, the keys; BACK as the main menu's own button */
.sm-foot { grid-area: foot; position: relative; display: flex; align-items: flex-end; gap: 24px; padding-top: clamp(10px, 1.8vh, 18px); }
.sm-foot::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 1px; background: linear-gradient(90deg, rgba(217,164,65,0), rgba(217,164,65,.4) 12%, rgba(217,164,65,.22) 70%, rgba(217,164,65,0)); }
.sm-fleft { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.sm-btns { display: flex; flex-wrap: wrap; align-items: center; gap: 4px clamp(16px, 2vw, 34px); }
.sm-msg { min-height: 20px; font: clamp(12px, .86vw, 14px)/1.4 var(--type); color: var(--gold-a); text-shadow: 0 1px 2px #000; }
.sm-msg.bad { color: #ff9a8a; }
.sm-msg.in { animation: sm-msg .4s var(--ease) both; } @keyframes sm-msg { from { opacity: 0; transform: translateY(4px); } }
.sm-hints { font: 600 clamp(9px, .66vw, 11px) var(--display); letter-spacing: .3em; color: rgba(239,227,198,.42); padding-top: 4px; }
.sm-hints b { color: rgba(246,217,142,.85); font-weight: 600; }
#settings .sm-foot .sm-back { flex: none; display: flex; align-items: center; gap: 16px; padding: 8px 0 10px 24px; margin: 0 0 2px; background: none; transform: none;
  font: 600 clamp(18px, 1.6vw, 28px) var(--display); letter-spacing: .34em; color: var(--ivory); text-shadow: 0 1px 2px rgba(0,0,0,.85), 0 0 18px rgba(0,0,0,.5);
  transition: color .35s ease, text-shadow .45s ease, transform .5s var(--ease); }
#settings .sm-back span { margin-right: -.34em; opacity: .85; transition: opacity .35s ease; }
#settings .sm-back kbd { margin: 0; font: 600 10px var(--display); letter-spacing: .2em; color: var(--gold-a); border: 0; padding: 0; opacity: .6; text-shadow: none; }
#settings .sm-back::before { content: ''; position: absolute; left: 4px; top: calc(50% - 4px); width: 6px; height: 6px; border: 1px solid var(--gold-a); transform: rotate(45deg) scale(.2); opacity: 0;
  transition: opacity .35s ease, transform .45s var(--ease); }
#settings .sm-back::after { content: ''; position: absolute; left: 24px; right: 0; bottom: 3px; height: 1px; transform: scaleX(0); transform-origin: right center; box-shadow: 0 0 8px rgba(242,193,78,.45);
  background: linear-gradient(270deg, var(--gold-a) 0%, var(--gold-b) 35%, rgba(217,164,65,0) 100%); transition: transform .55s var(--ease); }
#settings .sm-back:hover, #settings .sm-back.cur, #settings .sm-back:focus-visible { color: #fff6d6; transform: translateX(-10px); outline: none; background: none; text-shadow: var(--glow); }
#settings .sm-back:hover span, #settings .sm-back.cur span { opacity: 1; }
#settings .sm-back:hover::before, #settings .sm-back.cur::before { opacity: 1; transform: rotate(45deg) scale(1); }
#settings .sm-back:hover::after, #settings .sm-back.cur::after { transform: scaleX(1); }
#settings .sm-back:active { transform: translateX(-12px) scale(.985); }

/* ---- key bindings: keycaps with no box, a hairline under each */
.sm-bhead { display: grid; grid-template-columns: minmax(170px, 1fr) var(--ctl-w); gap: 18px; padding: 6px 6px 2px 22px; font: 600 9.5px var(--display); letter-spacing: .32em; color: rgba(217,164,65,.62); }
.sm-bhead div:last-child { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; text-align: center; }
.sm-bind { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; width: 100%; }
.sm-ctl .sm-bind button { height: 32px; padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: clamp(11px, .8vw, 13px); letter-spacing: .12em; color: var(--ivory);
  background: linear-gradient(180deg, rgba(239,227,198,0), rgba(239,227,198,.045)); box-shadow: inset 0 -1px 0 rgba(217,164,65,.32);
  transition: color .25s ease, background .3s ease, box-shadow .3s ease, text-shadow .3s ease, transform .25s var(--ease); }
.sm-bind button:hover:not(:disabled), .sm-bind button.cur { color: #fff6d6; text-shadow: var(--glow); background: linear-gradient(180deg, rgba(217,164,65,0), rgba(217,164,65,.16)); box-shadow: inset 0 -1px 0 var(--gold-a), 0 4px 12px -6px rgba(242,193,78,.5); }
.sm-bind button:active:not(:disabled) { transform: translateY(1px); }
.sm-bind button.wait { animation: sm-wait 1.1s ease-in-out infinite; color: var(--gold-a); box-shadow: inset 0 -1px 0 var(--gold-a); }
.sm-bind button.empty { color: rgba(239,227,198,.3); }
.sm-bind button.clash { color: #ff9a8a; box-shadow: inset 0 -1px 0 #ee4a5f; }
.sm-bind button.fixed { opacity: .55; }
@keyframes sm-wait { 50% { background: linear-gradient(180deg, rgba(217,164,65,.05), rgba(217,164,65,.28)); text-shadow: var(--glow); } }
.sm-note { font: clamp(12.5px, .9vw, 14.5px)/1.6 var(--type); color: rgba(239,227,198,.66); padding: 8px 6px 10px 22px; text-shadow: 0 1px 2px #000; }

/* ---- a choice's list: a dark band dropped from the value, opening down (or up, near the bottom) */
.sm-drop { position: absolute; z-index: 5; right: 6px; top: calc(100% - 6px); width: var(--ctl-w); max-height: 320px; overflow-y: auto; padding: 6px 0;
  background: linear-gradient(180deg, rgba(24,15,9,.97), rgba(9,6,4,.97)); border-top: 1px solid rgba(246,217,142,.75); box-shadow: 0 24px 50px rgba(0,0,0,.75), 0 0 0 1px rgba(217,164,65,.14);
  animation: sm-drop .3s var(--ease) both; }
.sm-drop.up { top: auto; bottom: calc(100% - 6px); border-top: 0; border-bottom: 1px solid rgba(246,217,142,.75); animation-name: sm-drop-up; }
@keyframes sm-drop { from { opacity: 0; clip-path: inset(0 0 100% 0); transform: translateY(-4px); } to { opacity: 1; clip-path: inset(0); transform: none; } }
@keyframes sm-drop-up { from { opacity: 0; clip-path: inset(100% 0 0 0); transform: translateY(4px); } to { opacity: 1; clip-path: inset(0); transform: none; } }
.sm-drop button { position: relative; display: block; width: 100%; text-align: left; padding: 8px 16px 8px 32px; background: none; border: 0; cursor: pointer;
  font: 600 clamp(12px, .86vw, 14px) var(--display); letter-spacing: .2em; color: rgba(239,227,198,.72); text-shadow: 0 1px 2px #000;
  transition: color .2s ease, background .25s ease, padding .35s var(--ease), text-shadow .3s ease; }
.sm-drop button.cur, .sm-drop button:hover { color: #fff6d6; padding-left: 38px; text-shadow: var(--glow); background: linear-gradient(90deg, rgba(217,164,65,.2), rgba(217,164,65,0)); }
.sm-drop button.sel { color: var(--gold-a); }
.sm-drop button.sel::before { content: ''; position: absolute; left: 15px; top: calc(50% - 3px); width: 5px; height: 5px; background: var(--gold-a); transform: rotate(45deg); box-shadow: 0 0 6px rgba(242,193,78,.8); }

/* ---- dialogs: the main menu's own, a dark band across the screen as a film's title card */
.sm-modal { position: absolute; inset: 0; z-index: 10; display: flex; align-items: center; justify-content: center; background: rgba(4,3,2,.5); animation: sm-fade .35s ease both; }
@keyframes sm-fade { from { opacity: 0; } }
.sm-dlg { position: relative; width: 100%; padding: clamp(30px, 6.5vh, 70px) 8vw; text-align: center; animation: sm-band .55s var(--ease) both;
  background: linear-gradient(180deg, rgba(5,3,2,0) 0%, rgba(5,3,2,.9) 18%, rgba(5,3,2,.93) 82%, rgba(5,3,2,0) 100%); }
@keyframes sm-band { from { opacity: 0; transform: scaleY(.8); } }
.sm-dlg::before, .sm-dlg::after { content: ''; position: absolute; left: 22%; right: 22%; height: 1px; background: linear-gradient(90deg, rgba(217,164,65,0), var(--gold-b), rgba(217,164,65,0)); }
.sm-dlg::before { top: 16%; } .sm-dlg::after { bottom: 16%; }
.sm-dlg h4 { font: 600 clamp(20px, 2.1vw, 36px) var(--display); letter-spacing: .4em; margin: 0 -.4em 12px 0; color: transparent;
  background: linear-gradient(180deg, #fff3c4, #e8b95a 55%, #b8862c); -webkit-background-clip: text; background-clip: text; filter: drop-shadow(0 2px 0 rgba(30,18,6,.9)); }
.sm-dlg p { max-width: 580px; margin: 8px auto 0; font: clamp(13px, 1vw, 15px)/1.6 var(--type); color: var(--ivory); opacity: .78; }
.sm-dlg .count { font: 600 clamp(46px, 4.6vw, 78px)/1 var(--display); margin: 18px 0 12px; color: transparent;
  background: linear-gradient(180deg, #fff3c4, #e8b95a 60%, #b8862c); -webkit-background-clip: text; background-clip: text; filter: drop-shadow(0 2px 0 rgba(30,18,6,.9)); }
.sm-dlg .bar { position: relative; width: min(320px, 50%); height: 1px; margin: 0 auto 10px; background: rgba(239,227,198,.14); }
.sm-dlg .bar i { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(217,164,65,.4), var(--gold-a), rgba(217,164,65,.4)); box-shadow: 0 0 8px rgba(242,193,78,.6); animation: sm-count var(--t, 15s) linear forwards; }
@keyframes sm-count { to { transform: scaleX(0); } }
.sm-dlg .btns { display: flex; justify-content: center; gap: clamp(26px, 4vw, 72px); margin-top: 24px; }
.sm-dlg .sm-fb { font-size: clamp(14px, 1.2vw, 20px); letter-spacing: .34em; opacity: .85; }
.sm-dlg .sm-fb::after { left: 0; right: .34em; transform-origin: center; background: linear-gradient(90deg, rgba(217,164,65,0), var(--gold-a), rgba(217,164,65,0)); }

/* ---- the performance tab's cards and monitor, without their boxes */
#settings .pf-card { background: linear-gradient(180deg, rgba(217,164,65,.06), rgba(217,164,65,0)); border: 0; border-top: 1px solid rgba(217,164,65,.3); border-radius: 0; }
#settings .pf-card:hover { background: linear-gradient(180deg, rgba(217,164,65,.13), rgba(217,164,65,0)); border-top-color: var(--gold-a); }
#settings .pf-card.on { background: linear-gradient(180deg, rgba(217,164,65,.2), rgba(217,164,65,.02)); border-top-color: var(--gold-a); box-shadow: 0 -6px 18px -10px rgba(242,193,78,.7); }
#settings .pf-card b { letter-spacing: .24em; color: #fff6d6; }
#settings .pf-card.rec::after { border-radius: 0; background: var(--gold-a); }
#settings .pf-mon { background: linear-gradient(90deg, rgba(0,0,0,.25), rgba(0,0,0,0)); border: 0; border-left: 1px solid rgba(217,164,65,.35); }
#settings .pf-graph { background: rgba(0,0,0,.2); border: 0; border-bottom: 1px solid rgba(217,164,65,.2); }
#settings .pf { margin-left: 22px; }

/* ---- coming in and going out */
/* (no opacity animation on .sm or .sm-atmo: a parent fading in or out would keep the veil's blur from reaching the scene behind) */
.sm.sm-open .sm-veil { animation: sm-focus-out .9s var(--ease) both, sm-fade .7s ease both; }
.sm.sm-open .sm-grain { animation: sm-grain 1s steps(5) infinite, sm-fade .7s ease both; }
@keyframes sm-focus-out { from { -webkit-backdrop-filter: blur(0) saturate(1); backdrop-filter: blur(0) saturate(1); } }
.sm.sm-out .sm-veil { animation: sm-focus-in .28s ease both, sm-out .28s ease both; }
@keyframes sm-focus-in { to { -webkit-backdrop-filter: blur(0) saturate(1); backdrop-filter: blur(0) saturate(1); } }
.sm.sm-open .sm-title { animation: t-projector 1.6s linear .1s both, sm-focus 1.3s var(--ease) .1s both; }
@keyframes sm-focus { from { filter: blur(6px) brightness(1.8); } to { filter: none; } }
.sm.sm-open .sm-head::after { animation: sm-line .9s var(--ease) .45s both; } @keyframes sm-line { from { transform: scaleX(0); transform-origin: left; } }
.sm.sm-open .sm-tab { animation: sm-tab .6s var(--ease) both; animation-delay: calc(var(--i) * 38ms + 160ms); }
@keyframes sm-tab { from { opacity: 0; transform: translateX(-16px); } }
.sm.sm-open .sm-main { animation: sm-up .6s var(--ease) .25s both; }
.sm.sm-open .sm-foot { animation: sm-fade .7s ease .45s both; }
@keyframes sm-up { from { opacity: 0; transform: translateY(10px); } }
.sm-list.sm-enter .sm-row, .sm-list.sm-enter h4, .sm-list.sm-enter .sm-bhead, .sm-list.sm-enter .sm-note, .sm-list.sm-enter .pf { animation: sm-row .46s var(--ease) both; animation-delay: calc(min(var(--i, 0), 14) * 24ms); }
@keyframes sm-row { from { opacity: 0; transform: translateY(9px); } }
.sm.sm-out .sm-frame, .sm.sm-out .sm-light, .sm.sm-out .sm-grain { animation: sm-out .28s ease both; } @keyframes sm-out { to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  #settings *, #settings *::before, #settings *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; }
  .sm-grain, .sm-light::after { animation: none !important; }
}
html.calm .sm-grain, html.calm .sm-light::after { animation: none !important; }

/* ---- smaller windows: the notes go first, then the categories become a line across the top */
@media (max-width: 1180px) { .sm-frame { grid-template-columns: clamp(190px, 20vw, 240px) minmax(0, 1fr); } .sm-tab { letter-spacing: .22em; } .sm-tab i { min-width: 3em; } }
@media (max-width: 1000px) { .sm-main { grid-template-columns: minmax(0, 1fr); } .sm-info { display: none; } }
@media (max-width: 760px), (max-height: 520px) {
  .sm-frame { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr) auto; grid-template-areas: "head" "tabs" "main" "foot"; padding: 12px 14px 10px; }
  .sm-head { padding-bottom: 6px; } .sm-head::after { display: none; } .sm-title { font-size: 40px; }
  .sm-tabs { flex-direction: row; overflow-x: auto; scrollbar-width: none; max-width: 100%; padding-bottom: 4px; }
  .sm-tab { padding: 8px 14px 10px 22px; } .sm-tab i { display: none; } .sm-tab:hover, .sm-tab.on { transform: none; }
  .sm-row { grid-template-columns: 1fr; gap: 2px; padding: 6px 6px 6px 22px; } .sm-ctl { justify-content: stretch; } .sm-bhead { display: none; }
  .sm-foot { flex-wrap: wrap; gap: 6px; } .sm-hints { display: none; } .sm-fb { letter-spacing: .18em; }
}
html.hc .sm-veil { background: rgba(0,0,0,.92); }
html.hc .sm-lab, html.hc .sm-info p, html.hc .sm-ctl button, html.hc .sm-tab, html.hc .sm-tab span { color: #fff; opacity: 1; }
html.hc .sm-row.cur::before { background: #333; border-left-color: #ff0; }

/* ---- what the interface settings change (settings.js sets these classes and variables on <html>) ---- */
html.hud-off #hud > :not(#lowhp):not(#bloodfx):not(#cues):not(#comms):not(#crosshair):not(#scope) { visibility: hidden !important; }
html.no-susp #suspicion, html.no-susp #heat { display: none !important; }
html.no-obj #mission-card { display: none !important; }
html.no-prompts #prompt { display: none !important; }
html.no-speedo #gauge { display: none !important; }
html.no-mini #minimap-wrap, html.no-mini #district, html.no-mini #route-info { display: none !important; }
html.no-gps #route-info { display: none !important; }
html.no-speaker #comms .cm-head { display: none !important; }
html.hud-dim #hud > :not(#lowhp):not(#bloodfx):not(#scope) { filter: opacity(var(--hud-a, 1)); }
#toasts, #prompt { zoom: var(--menu-k, 1); }
.screen > :not(#settings .sm):not(canvas):not(.map-frame) { zoom: var(--menu-k, 1); }
#comms .cm-txt { font-size: calc(15px * var(--sub-k, 1)) !important; }
#comms { background: rgba(233,220,185, var(--sub-bg, .97)) !important; }
html.sub-clear #comms { box-shadow: none !important; border-color: transparent !important; }
html.sub-clear #comms .cm-txt { color: #fff !important; text-shadow: 0 0 3px #000, 0 0 3px #000, 0 1px 2px #000 !important; }
html #crosshair { border-color: var(--xh, rgba(239,227,198,.85)); transform: scale(var(--xh-k, 1)); }
html #crosshair::after { background: var(--xh, var(--cream)); }
html #crosshair.hit { border-color: var(--red); transform: scale(calc(1.35 * var(--xh-k, 1))); }
html #crosshair.hit.head { transform: scale(calc(1.8 * var(--xh-k, 1))); }
html.xh-dot #crosshair { border-color: transparent; box-shadow: none; }
html.xh-dot #crosshair::after { width: 6px; height: 6px; margin: -3px; box-shadow: 0 0 2px #000; }
html.xh-cross #crosshair { border-color: transparent; border-radius: 0; box-shadow: none;
  background: linear-gradient(var(--xh, var(--cream)), var(--xh, var(--cream))) center / 2px 100% no-repeat, linear-gradient(var(--xh, var(--cream)), var(--xh, var(--cream))) center / 100% 2px no-repeat; }
html.xh-cross #crosshair::after { display: none; }
html.xh-cross #crosshair.hit { background: linear-gradient(var(--red), var(--red)) center / 2px 100% no-repeat, linear-gradient(var(--red), var(--red)) center / 100% 2px no-repeat; }
html.xh-off #crosshair { visibility: hidden; }
html.no-hitmark #crosshair.hit { border-color: var(--xh, rgba(239,227,198,.85)); border-width: 2px; transform: scale(var(--xh-k, 1)); }
html.xh-dot.no-hitmark #crosshair.hit, html.xh-cross.no-hitmark #crosshair.hit { border-color: transparent; }
html.xh-cross.no-hitmark #crosshair.hit { background: linear-gradient(var(--xh, var(--cream)), var(--xh, var(--cream))) center / 2px 100% no-repeat, linear-gradient(var(--xh, var(--cream)), var(--xh, var(--cream))) center / 100% 2px no-repeat; }
html.hc .toast, html.hc #prompt, html.hc #mission-card, html.hc #status, html.hc #route-info, html.hc #district { background: rgba(0,0,0,.92) !important; color: #fff !important; text-shadow: none !important; border-color: #fff !important; }
html.hc .toast small, html.hc #mc-obj-en { color: #ddd !important; }
html.hc .mbtn { color: #fff; } html.hc .mbtn .mk { background: #fff; }
html.calm *, html.calm *::before, html.calm *::after { animation: none !important; }
.mbtn.nav { color: #fff3c8; transform: translateX(4px); background: linear-gradient(90deg, rgba(217,164,65,.16), rgba(217,164,65,0)); }
.mbtn.nav .mk { background: var(--gold-hi); box-shadow: 0 0 8px rgba(242,193,78,.6); }
`;

export class SettingsMenu {
  constructor(G) {
    this.g = G; this.tab = 'display'; this.rows = []; this.at = 0; this.isOpen = false; this.snap = null;
    this.devices = []; this.boot = {}; this.modal = null; this.drop = null; this.waiting = null;
    for (const d of SETTINGS) if (d.apply === 'restart') this.boot[d.id] = store.get(d.id);
    const style = document.createElement('style'); style.textContent = CSS + PERF_CSS; document.head.append(style);
    const host = document.getElementById('settings');
    host.innerHTML = `<div class="sm">
      <div class="sm-atmo" aria-hidden="true"><i class="sm-veil"></i><i class="sm-light"></i><i class="sm-grain"></i></div>
      <div class="sm-frame">
      <header class="sm-head"><h3 class="sm-title">Settings</h3></header>
      <nav class="sm-tabs" aria-label="Settings categories"><i class="sm-ind"></i>${TABS.map((t, i) => `<button class="sm-tab" data-tab="${t.id}" style="--i:${i}"><i>${ROMAN[i] || ''}</i><span>${t.label}</span></button>`).join('')}</nav>
      <div class="sm-main"><div class="sm-list"></div><aside class="sm-info"></aside></div>
      <div class="sm-foot" data-capture-ignore>
        <div class="sm-fleft">
          <div class="sm-msg" role="status"></div>
          <div class="sm-btns"><button class="sm-fb" data-f="tab">RESTORE TAB DEFAULTS</button><button class="sm-fb" data-f="all">RESTORE ALL DEFAULTS</button><button class="sm-fb" data-f="undo">UNDO CHANGES</button>
            <button class="sm-fb go hidden" data-f="restart">RESTART NOW</button></div>
          <div class="sm-hints"></div>
        </div>
        <button class="mbtn sm-back" data-go="back"><span>BACK</span><kbd>ESC</kbd></button>
      </div>
      <div class="sm-modal hidden"></div></div></div>`;
    this.root = host.querySelector('.sm'); this.list = host.querySelector('.sm-list'); this.info = host.querySelector('.sm-info');
    this.msgEl = host.querySelector('.sm-msg'); this.hints = host.querySelector('.sm-hints'); this.modalEl = host.querySelector('.sm-modal');
    this.tabsEl = host.querySelector('.sm-tabs'); this.ind = host.querySelector('.sm-ind');
    this.wire();
    addEventListener('resize', () => { if (this.isOpen) this.placeIndicator(); });
    // whatever changes a setting (this screen, a key in the game, the browser leaving fullscreen) shows here at once
    let queued = false;
    const later = () => { if (queued || !this.isOpen) return; queued = true; requestAnimationFrame(() => { queued = false; this.refresh(); }); };
    store.on('*', later);
    this.titleControls();
  }

  // ---------------------------------------------------------------- opening and closing
  open() {
    this.isOpen = true; this.snap = store.snapshot(); this.msg('');
    clearTimeout(this.outT); clearTimeout(this.tabT); this.list.classList.remove('sm-leave');
    this.g.gfx?.pm.want('menu', true); // (the performance tab's monitor: the GPU timer runs while this screen is open)
    clearInterval(this.perfT); this.perfT = setInterval(() => { if (this.isOpen && this.tab === 'performance' && this.perfEl) perfUpdate(this.perfEl, this.g); }, 400);
    // coming in: the veil and the light, the title flickering on like the main menu's, the categories one after another, the options
    this.root.classList.remove('sm-out', 'sm-open'); void this.root.offsetWidth; this.root.classList.add('sm-open');
    this.renderedTab = null; this.render();
    requestAnimationFrame(() => this.placeIndicator());
    if (this.g.settingsBack !== 'title') this.sfx('select'); // (from the main menu, ALL SETTINGS has already sounded)
    this.detectDevices();
    // monitors: listed at once if the browser already allows it (otherwise when the row is used: the browser asks)
    navigator.permissions?.query?.({ name: 'window-management' }).then((p) => { if (p.state === 'granted') this.detectScreens(); }).catch(() => {});
  }
  close() {
    Input.cancelCapture(); this.waiting = null; this.closeDrop();
    if (this.modal?.kind === 'confirm') this.endConfirm(false);
    this.hideModal(); this.isOpen = false; clearTimeout(this.tabT);
    clearInterval(this.perfT); this.g.gfx?.pm.want('menu', false);
    this.sfx('back');
    this.root.classList.add('sm-out');
  }
  /** How long the screen takes to fade out (main.js waits for it before showing the menu it came from). */
  get outMs() { return REDUCED() ? 0 : 260; }

  // ---------------------------------------------------------------- sound: the main menu's own
  /**
   * 'hover' a new category, row or button under the mouse or the cursor; 'tick' a value that changes; 'select' a tab, a list, a dialog or an
   * action; 'back' leaving or cancelling. Opened from the main menu they come through its soundscape (its effects level, its fade), and
   * otherwise through the game's UI bus; either way the master volume, the mute and the background mute apply. Hovers and ticks that come
   * faster than the ear can tell apart (the mouse swept over a list, a slider dragged) are played once.
   */
  sfx(kind) {
    const now = performance.now(), gap = kind === 'hover' ? 55 : kind === 'tick' ? 35 : 90;
    if (now - (this.sfxAt?.[kind] || 0) < gap) return;
    (this.sfxAt ??= {})[kind] = now;
    const T = this.g.title;
    if (T?.active && T.audio?.on) { T.audio.ui(kind); return; }
    const S = this.g.sound; if (!S?.ctx || !S.bus?.ui) return;
    const C = S.ctx;
    if (!this.sfxOut) {
      this.sfxOut = C.createGain(); this.sfxOut.connect(S.bus.ui);
      const n = C.sampleRate, b = (this.sfxNoise = C.createBuffer(1, n, n)), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    this.sfxOut.gain.value = (store.get('menuFx') ?? 100) / 100;
    uiTone(C, this.sfxOut, kind, this.sfxNoise);
  }

  /** The diamond and hairline under the chosen category glide to it. */
  placeIndicator() {
    const b = this.tabsEl.querySelector('.sm-tab.on'); if (!b) return;
    const s = this.ind.style;
    s.setProperty('--ix', `${b.offsetLeft}px`); s.setProperty('--iy', `${b.offsetTop}px`);
    s.setProperty('--iw', `${b.offsetWidth}px`); s.setProperty('--ih', `${b.offsetHeight}px`);
    this.ind.classList.add('on');
    if (this.tabsEl.scrollWidth > this.tabsEl.clientWidth) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** Another category: the options go out quickly, the new ones come in row by row. */
  goTab(id) {
    if (id === this.tab && this.renderedTab === id) return;
    this.tab = id; this.closeDrop(); this.sfx('select');
    for (const b of this.root.querySelectorAll('.sm-tab')) b.classList.toggle('on', b.dataset.tab === id);
    this.placeIndicator();
    clearTimeout(this.tabT);
    if (REDUCED()) { this.render(); return; }
    this.list.classList.add('sm-leave');
    this.tabT = setTimeout(() => { this.list.classList.remove('sm-leave'); this.render(); }, 130);
  }
  async detectDevices() {
    if (!this.needs('sink') && this.g.settings?.detectDevices) {
      const d = await this.g.settings.detectDevices();
      if (JSON.stringify(d) !== JSON.stringify(this.devices)) { this.devices = d; if (this.isOpen && this.tab === 'audio') this.render(); }
    }
  }
  async detectScreens() {
    if (this.needs('monitors')) return;
    const before = JSON.stringify(this.g.settings.screens?.map((s) => s.id) || null);
    await this.g.settings.detectScreens();
    if (JSON.stringify(this.g.settings.screens?.map((s) => s.id) || null) !== before && this.isOpen && this.tab === 'display') this.render();
  }

  // ---------------------------------------------------------------- what a setting may be set to
  /** Why a setting cannot be used here, or '' if it can. */
  needs(what) {
    switch (what) {
      case 'post': return this.g.gfx?.fx ? '' : 'Needs the post-processing chain, which could not start on this browser and graphics card (WebGL 2 with float render targets).';
      case 'fullscreen': return document.fullscreenEnabled === false ? 'This browser does not let the page go fullscreen here (an embedded frame, or a browser setting). F11 still works.' : '';
      case 'monitors': return 'getScreenDetails' in window ? '' : 'Choosing the monitor needs the Window Management API (Chrome or Edge 100 and later). Fullscreen opens on the monitor the window is on.';
      case 'sink': return typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype ? '' : 'Choosing the output device needs Chrome or Edge 110 and later. The sound goes to the system\'s default device.';
      case 'csm': return this.g.gfx?.shadows ? '' : 'Needs the cascaded shadow maps, which could not start here (or were switched off with ?nocsm).';
      case 'raw': return RAW ? '' : 'Only Chromium-based browsers (Chrome, Edge, Opera) can switch off the system\'s mouse acceleration for a page. Turn off "Enhance pointer precision" (Windows) or set the acceleration in your mouse software instead.';
      default: return '';
    }
  }
  options(d) {
    const gfx = this.g.gfx;
    switch (d.dynamic) {
      case 'monitors': {
        const o = [['current', 'THIS MONITOR'], ...(this.g.settings.screens || []).map((s) => [s.id, s.label])], v = store.get(d.id);
        if (!o.some(([k]) => k === v)) o.push([v, 'SAVED MONITOR (NOT FOUND)']);
        return o;
      }
      case 'devices': {
        const o = [['default', 'SYSTEM DEFAULT'], ...this.devices.map((x) => [x.id, x.label])], v = store.get(d.id);
        if (!o.some(([k]) => k === v)) o.push([v, 'SAVED DEVICE (NOT CONNECTED)']);
        return o;
      }
      case 'resolution': {
        const w = innerWidth * Math.min(devicePixelRatio || 1, 2), h = innerHeight * Math.min(devicePixelRatio || 1, 2);
        return d.options.map(([v, l]) => [v, `${l} · ${Math.round((w * v) / 100)}×${Math.round((h * v) / 100)}`]);
      }
      case 'msaa': return d.options.filter(([v]) => !/^msaa/.test(v) || +v.slice(4) <= (gfx?.maxSamples || 4));
      case 'aniso': return d.options.filter(([v]) => v === 'native' || +v <= (gfx?.maxAniso || 16));
      default: return d.options;
    }
  }
  /** The value in use (a graphics option that follows the preset: the preset's). */
  value(d) { return d.special === 'perfmode' ? this.g.gfx.pm.current() : d.gfx ? store.eff(d.id, this.g.gfx?.name || 'medium') : store.get(d.id); }
  label(d, v) {
    if (d.special === 'perfmode') return v === 'default' ? 'GAME DEFAULT' : PRESETS[v]?.name || 'CUSTOM';
    if (d.type === 'toggle') return v ? 'ON' : 'OFF';
    if (d.type === 'slider') return d.fmt ? d.fmt(v) : String(v);
    if (d.id === 'gfxPreset') {
      const base = (this.options(d).find(([k]) => k === v)?.[1]) || String(v).toUpperCase();
      return store.custom ? `CUSTOM · ${(this.g.gfx?.name || '').toUpperCase()}` : v === 'auto' ? `AUTO · ${(this.g.gfx?.name || 'medium').toUpperCase()}` : base;
    }
    const o = this.options(d).find(([k]) => k === v);
    return o ? o[1] : String(v ?? '—').toUpperCase();
  }
  modified(d) {
    if (d.derived) return this.g.gfx.pm.current() !== 'default';
    if (d.type === 'action') return false;
    if (d.gfx) return store.get(d.id) !== null;
    if (d.id === 'gfxPreset') return store.get(d.id) !== d.def || store.custom;
    return store.get(d.id) !== d.def;
  }

  // ---------------------------------------------------------------- drawing
  render() {
    const host = this.list, keepScroll = host.scrollTop, sameTab = this.renderedTab === this.tab;
    this.closeDrop();
    for (const b of this.root.querySelectorAll('.sm-tab')) b.classList.toggle('on', b.dataset.tab === this.tab);
    this.rows = []; let html = '';
    if (this.tab === 'bindings') html = this.bindingsHTML();
    else {
      for (const [group, defs] of tabGroups(this.tab)) {
        html += `<h4>${esc(group)}</h4>`;
        for (const d of defs) {
          if (d.type === 'note') { html += `<div class="sm-note">${esc(d.label)}</div>`; continue; }
          html += this.rowHTML(d, this.rows.length);
          this.rows.push({ kind: 'set', id: d.id });
        }
      }
      if (this.tab === 'performance') html = perfHeader(this) + html + '<div class="pf-legend">● ● ● beside an option: how much it can cost at its most demanding value (a design estimate, not a measurement; the monitor above shows what really happens). Options marked RESTART or CONFIRM behave as on their own tabs.</div>';
    }
    host.innerHTML = html;
    if (!sameTab) { // the new tab's rows come in one after another
      [...host.children].forEach((el, i) => el.style.setProperty('--i', i));
      host.classList.remove('sm-enter'); void host.offsetWidth; host.classList.add('sm-enter');
      clearTimeout(this.enterT); this.enterT = setTimeout(() => host.classList.remove('sm-enter'), 1200);
      requestAnimationFrame(() => this.placeIndicator());
    }
    this.perfEl = this.tab === 'performance' ? host.querySelector('.pf') : null;
    if (this.perfEl) perfUpdate(this.perfEl, this.g);
    for (const r of this.rows) r.el = host.querySelector(`.sm-row[data-i="${this.rows.indexOf(r)}"]`);
    this.rows.push({ kind: 'foot', col: 0 }); // the buttons along the bottom, for the keyboard and the controller
    this.renderedTab = this.tab;
    if (!sameTab) { this.at = 0; host.scrollTop = 0; } else { host.scrollTop = keepScroll; this.at = Math.min(this.at, this.rows.length - 1); }
    this.refresh();
  }
  rowHTML(d, i) {
    const badge = d.apply === 'restart' ? '<span class="sm-badge rs">RESTART</span>' : d.apply === 'confirm' ? '<span class="sm-badge">CONFIRM</span>' : '';
    const adv = d.adv ? '<span class="sm-badge">ADVANCED</span>' : '';
    const cost = d.cost && this.tab === 'performance' ? `<span class="pf-cost c${d.cost}" title="Typical performance cost at its most demanding value: ${['', 'low', 'medium', 'high'][d.cost]} (an estimate)">${pips(d.cost)}</span>` : '';
    let ctl = '';
    if (d.type === 'action') ctl = `<button class="sm-fb" data-a="act" tabindex="-1">${esc(d.button || 'RUN')}</button>`;
    else if (d.type === 'toggle') ctl = `<button class="sm-sw" data-a="toggle" role="switch" aria-label="${esc(d.label)}"><span class="s0">OFF</span><span class="s1">ON</span><i></i></button>`;
    else if (d.type === 'slider') ctl = `<div class="sm-sl"><span class="sm-track"><input type="range" min="${d.min}" max="${d.max}" step="${d.step}" data-a="range" tabindex="-1" aria-label="${esc(d.label)}"><i class="sm-ghost"></i></span><output></output></div>`;
    else ctl = CHOICE;
    return `<div class="sm-row" data-i="${i}" data-id="${d.id}"><div class="sm-lab"><span class="dot"></span><span class="lt">${esc(d.label)}</span>${badge}${adv}${cost}</div><div class="sm-ctl">${ctl}</div></div>`;
  }
  bindingsHTML() {
    const lay = LAYOUTS[store.layout] ? store.layout : 'custom';
    let html = '<h4>LAYOUT</h4>';
    html += `<div class="sm-row" data-i="0" data-kind="layout"><div class="sm-lab"><span class="dot"></span><span class="lt">Keyboard layout</span></div><div class="sm-ctl">${CHOICE}</div></div>`;
    void lay;
    this.rows.push({ kind: 'layout' });
    for (const [ctx, title] of CTX) {
      html += `<h4>${title}</h4><div class="sm-bhead"><div>ACTION</div><div><span>KEY</span><span>ALTERNATE</span><span>CONTROLLER</span></div></div>`;
      for (const a of ACTIONS.filter((x) => x.ctx === ctx)) {
        const i = this.rows.length;
        html += `<div class="sm-row" data-i="${i}" data-act="${a.id}"><div class="sm-lab"><span class="dot"></span><span class="lt">${esc(a.label)}</span></div><div class="sm-ctl"><div class="sm-bind">
          <button data-slot="0" tabindex="-1"></button><button data-slot="1" tabindex="-1"></button><button data-slot="pad" tabindex="-1"></button></div></div></div>`;
        this.rows.push({ kind: 'bind', id: a.id, col: 0 });
      }
    }
    return html;
  }

  /** Every row shows what is set now (called whenever any setting changes). */
  refresh() {
    if (!this.isOpen) return;
    const clash = new Set(conflicts(store.binds).flatMap((c) => [`${c.a}:${c.code}`, `${c.b}:${c.code}`]));
    for (const r of this.rows) {
      const el = r.el; if (!el && r.kind !== 'foot') continue;
      if (r.kind === 'set') {
        const d = DEF[r.id], v = this.value(d), why = this.needs(d.needs);
        el.classList.toggle('off', !!why); el.classList.toggle('mod', this.modified(d));
        if (d.type === 'action') el.querySelector('button').disabled = !!why;
        else if (d.type === 'toggle') { const b = el.querySelector('.sm-sw'); b.classList.toggle('on', !!v); b.setAttribute('aria-checked', String(!!v)); b.disabled = !!why; }
        else if (d.type === 'slider') {
          const inp = el.querySelector('input'); if (document.activeElement !== inp || !this.dragging) inp.value = v;
          inp.style.setProperty('--p', `${((v - d.min) / (d.max - d.min)) * 100}%`); inp.disabled = !!why;
          el.querySelector('output').textContent = this.label(d, v);
        } else {
          const o = d.special === 'perfmode' ? null : this.options(d), cur = d.gfx ? v : store.get(d.id);
          this.showChoice(el, this.label(d, v), o, o ? o.findIndex(([k]) => k === cur) : -1, r);
          for (const b of el.querySelectorAll('button')) b.disabled = !!why;
        }
      } else if (r.kind === 'layout') {
        const lay = LAYOUTS[store.layout] ? store.layout : 'custom', names = Object.keys(LAYOUTS);
        this.showChoice(el, lay === 'custom' ? 'CUSTOM' : LAYOUTS[lay].label, names.map((k) => [k]), names.indexOf(lay), r, true);
        el.classList.toggle('mod', store.layout !== 'wasd');
      } else if (r.kind === 'bind') {
        const a = ACTION[r.id], b = store.binds[r.id], def = { keys: [a.keys[0] || null, a.keys[1] || null], pad: a.pad || null };
        el.classList.toggle('mod', JSON.stringify(b) !== JSON.stringify(def));
        el.querySelectorAll('.sm-bind button').forEach((btn, k) => {
          const slot = k === 2 ? 'pad' : k, code = slot === 'pad' ? b.pad : b.keys[slot];
          const wait = this.waiting && this.waiting.id === r.id && this.waiting.slot === slot;
          let text = wait ? (slot === 'pad' ? 'PRESS A BUTTON…' : 'PRESS A KEY…') : keyName(code);
          if (!wait && slot === 'pad' && !code && a.stick) text = STICK[a.stick];
          if (!wait && slot === 0 && a.lock) text = `${keyName(a.lock)} 🔒`;
          btn.textContent = text;
          btn.classList.toggle('wait', !!wait); btn.classList.toggle('empty', !code && !(slot === 'pad' && a.stick) && !wait);
          btn.classList.toggle('clash', !!code && clash.has(`${r.id}:${code}`));
          btn.classList.toggle('fixed', slot === 0 && !!a.lock); btn.disabled = slot === 0 && !!a.lock;
          btn.classList.toggle('cur', this.rows[this.at] === r && r.col === k);
        });
      }
    }
    // the cursor, the footer and the panel
    this.rows.forEach((r, i) => r.el?.classList.toggle('cur', i === this.at));
    const foot = this.rows[this.at]?.kind === 'foot', fb = this.footButtons();
    fb.forEach((b, k) => b.classList.toggle('cur', foot && this.rows[this.at].col === k));
    if (this.perfEl) perfCards(this.perfEl, this.g, this.analysis);
    const dirty = JSON.stringify(store.snapshot()) !== JSON.stringify(this.snap);
    this.root.querySelector('[data-f="undo"]').disabled = !dirty;
    const restart = SETTINGS.filter((d) => d.apply === 'restart' && store.get(d.id) !== this.boot[d.id]);
    this.root.querySelector('[data-f="restart"]').classList.toggle('hidden', !restart.length);
    if (restart.length && !this.msgText) this.msg(`${restart.map((d) => d.label).join(', ')}: takes effect after a restart (your saved progress is kept).`);
    this.hints.innerHTML = Input.padActive
      ? '<b>LB / RB</b> TABS · <b>D-PAD</b> MOVE · <b>← →</b> CHANGE · <b>A</b> SELECT · <b>Y</b> DEFAULT · <b>B</b> BACK'
      : '<b>PG UP / PG DN</b> TABS · <b>↑ ↓</b> MOVE · <b>← →</b> CHANGE · <b>ENTER</b> SELECT · <b>DEL</b> DEFAULT · <b>ESC</b> BACK';
    this.showInfo();
  }
  footButtons() { return [...this.root.querySelectorAll('.sm-foot .sm-fb:not(.hidden), .sm-foot .mbtn')]; }
  /** A choice's value (sliding in from the side it was stepped from), its arrows (dimmed at the ends of a list that does not wrap) and its diamonds. */
  showChoice(el, text, opts, at, r, wrap = false) {
    const val = el.querySelector('.sm-val');
    if (val.dataset.v !== text) {
      const dir = this.stepDir?.r === r ? this.stepDir.dir : 0;
      val.dataset.v = text; val.title = text;
      val.innerHTML = `<b class="${dir > 0 ? 'in-r' : dir < 0 ? 'in-l' : ''}">${esc(text)}</b>`;
    }
    const n = opts ? opts.length : 0, [prev, , next] = el.querySelectorAll('.sm-ch button');
    prev.classList.toggle('end', !wrap && n > 0 && at === 0); next.classList.toggle('end', !wrap && n > 0 && at === n - 1);
    const pips = el.querySelector('.sm-pips'), show = n >= 2 && n <= 12 ? n : 0;
    if (pips.childElementCount !== show) pips.innerHTML = '<i></i>'.repeat(show);
    [...pips.children].forEach((p, k) => p.classList.toggle('on', k === at));
  }

  showInfo() {
    const r = this.rows[this.at]; let h = '';
    if (r?.kind === 'set') {
      const d = DEF[r.id], why = this.needs(d.needs);
      let tip = d.tip || '';
      if (d.id === 'gfxPreset') { const gpu = this.gpu(); if (gpu) tip += `${tip ? ' ' : ''}Your graphics: ${gpu}.`; }
      const plain = d.derived || d.type === 'action';
      const def = plain ? '—' : d.gfx ? 'follows the preset' : d.id === 'gfxPreset' ? 'AUTO' : this.label(d, d.def);
      const presets = d.special === 'perfmode' ? Object.values(PRESETS).map((P) => `<p><b>${P.name}</b><br>${esc(P.tag)}</p>`).join('') : '';
      const gov = d.id === 'adaptive' && this.g.gfx.pm.lowered().length ? `<p class="tip">Holding down now: ${esc(this.g.gfx.pm.lowered().join(' · '))}.</p>` : '';
      h = `<h5>${esc(d.label)}</h5><p>${esc(d.desc || '')}</p>${presets}${gov}${tip ? `<p class="tip">${esc(tip)}</p>` : ''}${why ? `<p class="why">${esc(why)}</p>` : ''}
        <dl>${plain ? '' : `<dt>APPLIES</dt><dd>${WHEN[d.apply || 'live']}</dd><dt>DEFAULT</dt><dd>${esc(def)}</dd>`}${d.gfx ? `<dt>NOW</dt><dd>${store.get(d.id) === null ? 'FROM THE PRESET' : 'YOUR OWN CHOICE'}</dd>` : ''}${d.cost ? `<dt>COST</dt><dd>${['', 'LOW', 'MEDIUM', 'HIGH'][d.cost]} (ESTIMATE)</dd>` : ''}</dl>`;
    } else if (r?.kind === 'bind') {
      const a = ACTION[r.id];
      h = `<h5>${esc(a.label)}</h5><p>Click a box (or press ENTER / A on it) and then the key, mouse button or controller button to use. A key that another action uses at the same time is swapped with it.</p>
        <p class="tip">DEL or right-click clears the alternate key or the controller button. ESC cancels.${a.mode ? ` Hold or toggle: see Controls → ${a.mode === 'sprintMode' ? 'Run' : 'Aim'}.` : ''}${a.lock ? ' ESC always pauses: P is the key you can change.' : ''}</p>
        <dl><dt>USED</dt><dd>${CTX.find(([c]) => c === a.ctx)[1]}</dd><dt>DEFAULT</dt><dd>${a.keys.map(keyName).join(' / ')}${a.pad ? ` · ${keyName(a.pad)}` : ''}</dd></dl>`;
    } else if (r?.kind === 'layout') {
      h = '<h5>Keyboard layout</h5><p>Ready-made layouts. WASD is the default; ESDF moves the hand one key to the right (more keys round the fingers); ARROWS + RIGHT HAND puts everything round the arrow keys and the number pad, for left-handed mouse users.</p><p class="tip">Changing any single key makes the layout CUSTOM.</p>';
    } else {
      h = '<h5>Settings</h5><p>Every change is saved as you make it. UNDO CHANGES puts everything back as it was when you opened this screen; the RESTORE buttons go back to the defaults.</p>';
    }
    if (h !== this.infoHTML) {
      // the same setting re-described (its value changed): in place; another one: crossfaded in
      const same = this.infoKey === `${r?.kind}:${r?.id}`;
      this.infoHTML = h; this.infoKey = `${r?.kind}:${r?.id}`;
      this.info.innerHTML = `<div class="${same ? '' : 'in'}">${h}</div>`;
    }
  }
  gpu() {
    if (this.gpuName !== undefined) return this.gpuName;
    try {
      const gl = this.g.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      this.gpuName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)).replace(/^ANGLE \((.*)\)$/, '$1').replace(/ Direct3D.*$/, '').slice(0, 90) : '';
    } catch { this.gpuName = ''; }
    return this.gpuName;
  }
  msg(text, bad = false) {
    this.msgText = text; this.msgEl.textContent = text; this.msgEl.classList.toggle('bad', bad);
    this.msgEl.classList.remove('in'); if (text) { void this.msgEl.offsetWidth; this.msgEl.classList.add('in'); }
    clearTimeout(this.msgT); if (text) this.msgT = setTimeout(() => { this.msgText = ''; this.msgEl.textContent = ''; }, 6000);
  }

  // ---------------------------------------------------------------- changing things
  /** A performance preset (the card, or the list): its settings go in through the store like any other change. CUSTOM changes nothing: it is what any manual change makes. */
  pickPreset(key) {
    const pm = this.g.gfx.pm;
    if (!PRESETS[key]) { this.msg('CUSTOM is what any option you change below becomes: your own choices are kept as they are.'); return; }
    if (pm.current() === key) { this.msg(`${PRESETS[key].name} is already set.`); return; }
    const n = pm.applyPreset(key); this.analysis = ''; this.sfx('select');
    this.msg(`${PRESETS[key].name}: ${n.length} option${n.length === 1 ? '' : 's'} changed. UNDO CHANGES puts everything back as it was when you opened this screen.`);
    this.g.hud?.toast?.('PERFORMANCE', PRESETS[key].name);
  }
  /** The buttons among the options. */
  runAction(id) {
    if (id !== 'perfAnalyse') return;
    const r = this.g.gfx.pm.analyse(), P = PRESETS[r.preset]; this.sfx('select');
    this.analysis = `Last analysis: ${TIERS[r.tier]} PC → ${P.name} applied (${r.changed.length} option${r.changed.length === 1 ? '' : 's'} changed).`;
    this.msg(`${TIERS[r.tier]} PC estimated: ${P.name} applied. UNDO CHANGES puts everything back.`);
    this.g.hud?.toast?.('PERFORMANCE', `${P.name} for this PC`);
    this.refresh();
  }
  set(d, v) {
    if (d.special === 'perfmode') { this.pickPreset(v); return; }
    if (this.needs(d.needs)) return;
    if (d.dynamic === 'monitors' && !this.g.settings.screens) this.detectScreens();
    if (d.apply === 'confirm') {
      const old = store.get(d.id);
      if (old === v) return;
      store.set(d.id, v, { keep: false });
      this.startConfirm(d.id);
    } else { const was = this.value(d); store.set(d.id, v); if (this.value(d) !== was || v === null) this.sfx('tick'); }
    if (d.id === 'gfxPreset' || d.gfx) this.g.hud?.toast?.('GRAPHICS', d.id === 'gfxPreset' ? this.label(d, v) : `${d.label}: ${this.label(d, v)}`);
  }
  step(r, dir) {
    this.stepDir = { r, dir };
    if (r.kind === 'layout') { const names = Object.keys(LAYOUTS), i = names.indexOf(store.layout); this.setLayout(names[(i + dir + names.length) % names.length] || 'wasd'); return; }
    if (r.kind === 'bind') { const c = Math.max(0, Math.min(2, r.col + dir)); if (c !== r.col) this.sfx('hover'); r.col = c; this.refresh(); return; }
    if (r.kind === 'foot') { const n = this.footButtons().length; r.col = (r.col + dir + n) % n; this.sfx('hover'); this.refresh(); return; }
    const d = DEF[r.id];
    if (d.type === 'action') return;
    if (d.type === 'toggle') this.set(d, dir > 0);
    else if (d.type === 'slider') this.set(d, +(this.value(d) + dir * d.step).toFixed(4));
    else {
      const o = this.options(d), cur = d.gfx ? this.value(d) : store.get(d.id), i = o.findIndex(([k]) => k === cur);
      const j = Math.max(0, Math.min(o.length - 1, (i < 0 ? 0 : i) + dir)); if (j === i) return;
      this.set(d, o[j][0]);
    }
  }
  activate(r) {
    if (r.kind === 'foot') { this.footButtons()[r.col]?.click(); return; }
    if (r.kind === 'bind') { this.capture(r.id, r.col === 2 ? 'pad' : r.col); return; }
    if (r.kind === 'layout') { this.openDrop(r); return; }
    const d = DEF[r.id];
    if (d.type === 'action') { if (!this.needs(d.needs)) this.runAction(d.id); return; }
    if (d.type === 'toggle') this.set(d, !this.value(d));
    else if (d.type === 'choice') this.openDrop(r);
  }
  resetRow(r) {
    if (r.kind === 'set' && (DEF[r.id].derived || DEF[r.id].type === 'action')) { if (DEF[r.id].derived) { store.reset('performance'); this.analysis = ''; this.msg('Performance options: back to the defaults.'); } return; }
    if (r.kind === 'set') { const d = DEF[r.id]; if (d.id === 'gfxPreset') store.set(d.id, d.def); else this.set(d, d.gfx ? null : d.def); this.msg(`${d.label}: back to the default.`); }
    else if (r.kind === 'bind') {
      if (r.col === 0) { const a = ACTION[r.id], b = JSON.parse(JSON.stringify(store.binds)); b[r.id] = { keys: [a.keys[0] || null, a.keys[1] || null], pad: a.pad || null }; if (!conflicts(b).length) store.setBindings(b); else this.msg('The default keys are in use by another action: change that one first.', true); }
      else this.clear(r.id, r.col === 2 ? 'pad' : r.col);
    } else if (r.kind === 'layout') this.setLayout('wasd');
  }
  setLayout(name) { if (name !== store.layout) this.sfx('tick'); store.setBindings(layoutBindings(name), name); this.msg(`Layout: ${LAYOUTS[name].label}.`); }

  // ---------------------------------------------------------------- key bindings
  capture(id, slot) {
    const a = ACTION[id]; if (slot === 0 && a.lock) return;
    this.waiting = { id, slot }; this.refresh(); this.sfx('select');
    this.msg(slot === 'pad' ? `Press the controller button for “${a.label}”. ESC cancels.` : `Press the key or mouse button for “${a.label}”. ESC cancels.`);
    Input.captureNext((code) => {
      this.waiting = null;
      if (code === 'Escape') { this.msg('Cancelled.'); this.sfx('back'); this.refresh(); return; }
      if (code === 'Delete') { if (slot === 0) { this.msg('The first key cannot be empty: bind another key to it instead.', true); this.refresh(); } else this.clear(id, slot); return; }
      const old = slot === 'pad' ? store.binds[id].pad : store.binds[id].keys[slot];
      const r = store.bind(id, slot, code); this.sfx(r.ok ? 'tick' : 'back');
      if (!r.ok) this.msg(`${keyName(code)}: ${r.reason}.`, true);
      else if (r.swapped) this.msg(`${keyName(code)} was used by “${ACTION[r.swapped].label}”, which now has ${old ? keyName(old) : 'no key there'} instead.`);
      else this.msg(`“${a.label}”: ${keyName(code)}.`);
      this.refresh();
    });
  }
  clear(id, slot) {
    const r = store.bind(id, slot, null); if (r.ok) this.sfx('tick');
    this.msg(r.ok ? 'Cleared.' : `${r.reason}.`, !r.ok); this.refresh();
  }

  // ---------------------------------------------------------------- the list of a choice
  openDrop(r) {
    this.closeDrop();
    let opts, cur;
    if (r.kind === 'layout') { opts = Object.entries(LAYOUTS).map(([k, l]) => [k, l.label]); cur = store.layout; }
    else { const d = DEF[r.id]; if (this.needs(d.needs)) return; if (d.dynamic === 'monitors') this.detectScreens(); opts = this.options(d); cur = d.gfx ? this.value(d) : store.get(d.id); }
    const box = document.createElement('div'); box.className = 'sm-drop';
    box.innerHTML = opts.map(([k, l], i) => `<button data-o="${i}" class="${k === cur ? 'sel cur' : ''}" tabindex="-1">${esc(l)}</button>`).join('');
    r.el.append(box);
    const lr = this.list.getBoundingClientRect(), rr = r.el.getBoundingClientRect(), bh = box.getBoundingClientRect().height;
    if (rr.bottom + bh > lr.bottom && rr.top - bh > lr.top) box.classList.add('up');
    this.sfx('tick');
    const i = Math.max(0, opts.findIndex(([k]) => k === cur));
    this.drop = { r, opts, i, box };
    box.children[i]?.scrollIntoView({ block: 'nearest' });
  }
  pickDrop(i) {
    const { r, opts } = this.drop; this.closeDrop();
    if (r.kind === 'layout') this.setLayout(opts[i][0]); else this.set(DEF[r.id], opts[i][0]);
  }
  closeDrop() { this.drop?.box.remove(); this.drop = null; }

  // ---------------------------------------------------------------- dialogs
  showModal(kind, html, buttons, onPick) {
    this.modal = { kind, buttons, onPick, i: 0 };
    this.modalEl.innerHTML = `<div class="sm-dlg">${html}<div class="btns">${buttons.map(([k, l], i) => `<button class="sm-fb${i === 0 ? ' cur' : ''}" data-m="${k}">${l}</button>`).join('')}</div></div>`;
    this.modalEl.classList.remove('hidden'); this.sfx('select');
  }
  hideModal() { this.modal = null; this.modalEl.classList.add('hidden'); this.modalEl.innerHTML = ''; }
  startConfirm(id) {
    this.pending ??= new Set(); this.pending.add(id);
    this.until = performance.now() + CONFIRM_S * 1000;
    const draw = () => {
      if (!this.pending) return;
      const left = Math.max(0, Math.ceil((this.until - performance.now()) / 1000));
      const c = this.modalEl.querySelector('.count'); if (c) c.textContent = left;
      if (left <= 0) this.endConfirm(false);
    };
    if (this.modal?.kind !== 'confirm') {
      this.showModal('confirm', `<h4>KEEP THESE DISPLAY SETTINGS?</h4><p>${[...this.pending].map((k) => esc(DEF[k].label)).join(', ')} changed.</p><div class="count">${CONFIRM_S}</div><div class="bar"><i style="--t:${CONFIRM_S}s"></i></div><p>They go back by themselves if you do nothing.</p>`,
        [['keep', 'KEEP'], ['revert', 'REVERT']], (k) => this.endConfirm(k === 'keep'));
      clearInterval(this.confirmT); this.confirmT = setInterval(draw, 200);
    } else {
      this.modalEl.querySelector('p').textContent = `${[...this.pending].map((k) => DEF[k].label).join(', ')} changed.`;
      const bar = this.modalEl.querySelector('.bar'); if (bar) bar.innerHTML = `<i style="--t:${CONFIRM_S}s"></i>`; // (the 15 seconds start again)
    }
  }
  endConfirm(keep) {
    clearInterval(this.confirmT); const ids = [...(this.pending || [])]; this.pending = null;
    for (const id of ids) if (keep) store.commit(id); else store.revert(id);
    if (this.modal?.kind === 'confirm') this.hideModal();
    if (ids.length) this.sfx(keep ? 'select' : 'back');
    this.msg(keep ? 'Display settings kept.' : 'Display settings went back.');
  }
  confirmResetAll() {
    this.showModal('ask', '<h4>RESTORE ALL DEFAULTS?</h4><p>Every setting on every tab, and every key binding, goes back to how the game comes. UNDO CHANGES can still bring your settings back until you leave this screen.</p>',
      [['no', 'CANCEL'], ['yes', 'RESTORE ALL']], (k) => { this.hideModal(); if (k === 'yes') { store.reset(); this.sfx('select'); this.msg('Everything is back to the defaults.'); } else this.sfx('back'); });
  }

  // ---------------------------------------------------------------- mouse
  wire() {
    this.root.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      t.blur();
      if (t.dataset.tab) { this.goTab(t.dataset.tab); return; }
      if (t.dataset.p) { this.pickPreset(t.dataset.p); this.refresh(); return; }
      if (t.dataset.m && this.modal) { const f = this.modal.onPick; f(t.dataset.m); return; }
      if (t.dataset.f) {
        if (t.dataset.f !== 'all') this.sfx('select');
        if (t.dataset.f === 'tab') { if (this.tab === 'bindings') this.setLayout('wasd'); else store.reset(this.tab); this.msg(`${TABS.find((x) => x.id === this.tab).label}: back to the defaults.`); }
        else if (t.dataset.f === 'all') this.confirmResetAll();
        else if (t.dataset.f === 'undo') { store.restore(this.snap); this.msg('Every change made on this screen has been undone.'); }
        else if (t.dataset.f === 'restart') { store.write(); location.reload(); }
        return;
      }
      if (t.dataset.o !== undefined && this.drop) { this.pickDrop(+t.dataset.o); return; }
      const rowEl = t.closest('.sm-row'); if (!rowEl) return;
      const i = +rowEl.dataset.i, r = this.rows[i]; this.at = i;
      if (t.dataset.slot !== undefined) { r.col = t.dataset.slot === 'pad' ? 2 : +t.dataset.slot; this.capture(r.id, t.dataset.slot === 'pad' ? 'pad' : +t.dataset.slot); return; }
      const a = t.dataset.a;
      if (a === 'toggle' || a === 'act') this.activate(r);
      else if (a === 'prev') this.step(r, -1);
      else if (a === 'next') this.step(r, 1);
      else if (a === 'list') { if (this.drop?.r === r) this.closeDrop(); else this.openDrop(r); }
      this.refresh();
    });
    this.root.addEventListener('contextmenu', (e) => {
      const t = e.target.closest('[data-slot]'); if (!t) return;
      const r = this.rows[+t.closest('.sm-row').dataset.i]; if (!r) return;
      const slot = t.dataset.slot === 'pad' ? 'pad' : +t.dataset.slot;
      if (slot === 0) { this.msg('The first key cannot be empty: bind another key to it instead.', true); return; }
      this.clear(r.id, slot);
    });
    this.list.addEventListener('input', (e) => {
      const inp = e.target; if (inp.dataset.a !== 'range') return;
      const r = this.rows[+inp.closest('.sm-row').dataset.i]; this.dragging = true; inp.closest('.sm-sl').classList.add('drag');
      this.set(DEF[r.id], +inp.value);
    });
    this.list.addEventListener('change', (e) => { this.dragging = false; e.target.closest?.('.sm-sl')?.classList.remove('drag'); e.target.blur?.(); });
    this.list.addEventListener('pointermove', (e) => {
      const tr = e.target.closest?.('.sm-track'); if (!tr) return;
      const b = tr.getBoundingClientRect(); tr.style.setProperty('--hx', `${Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * tr.offsetWidth}px`);
    });
    // hover: the main menu's soft tick, once for each new category, row or button under the mouse
    this.root.addEventListener('pointerover', (e) => {
      const h = e.target.closest('.sm-tab, .sm-fb, .sm-back, .sm-drop button, .pf-card, .sm-row');
      if (h && h !== this.hovEl && !h.disabled && !Input.capturing) this.sfx('hover');
      this.hovEl = h;
    });
    // the warm light drifts a little after the mouse
    this.root.addEventListener('pointermove', (e) => {
      const L = this.root.querySelector('.sm-light'); if (!L || REDUCED()) return;
      L.style.setProperty('--mx', ((e.clientX / innerWidth) * 2 - 1).toFixed(3)); L.style.setProperty('--my', ((e.clientY / innerHeight) * 2 - 1).toFixed(3));
    });
    this.list.addEventListener('pointerover', (e) => {
      const el = e.target.closest('.sm-row'); if (!el || this.drop || Input.capturing) return;
      const i = +el.dataset.i; if (i !== this.at) { this.at = i; this.refresh(); }
    });
    document.addEventListener('pointerdown', (e) => { if (this.drop && !this.drop.box.contains(e.target) && !e.target.closest('[data-a="list"]')) this.closeDrop(); });
  }

  // ---------------------------------------------------------------- keyboard and controller (main.js calls this every frame)
  update(I) {
    if (!this.isOpen || Input.capturing) return;
    if (this.modal) {
      const n = this.modal.buttons.length;
      if (I.menu('left') || I.menu('up')) { this.modal.i = (this.modal.i + n - 1) % n; this.sfx('hover'); }
      if (I.menu('right') || I.menu('down')) { this.modal.i = (this.modal.i + 1) % n; this.sfx('hover'); }
      this.modalEl.querySelectorAll('[data-m]').forEach((b, k) => b.classList.toggle('cur', k === this.modal.i));
      if (I.menu('ok')) this.modal.onPick(this.modal.buttons[this.modal.i][0]);
      else if (I.menu('back')) this.modal.onPick(this.modal.kind === 'confirm' ? 'revert' : 'no');
      return;
    }
    if (this.drop) {
      const D = this.drop, n = D.opts.length;
      if (I.menu('up')) { D.i = (D.i + n - 1) % n; this.sfx('hover'); }
      if (I.menu('down')) { D.i = (D.i + 1) % n; this.sfx('hover'); }
      [...D.box.children].forEach((b, k) => b.classList.toggle('cur', k === D.i));
      D.box.children[D.i]?.scrollIntoView({ block: 'nearest' });
      if (I.menu('ok')) this.pickDrop(D.i);
      else if (I.menu('back')) { this.closeDrop(); this.sfx('back'); }
      return;
    }
    if (I.menu('back')) { this.g.closeSettings(); return; }
    if (I.menu('prev') || I.menu('next')) {
      const i = TABS.findIndex((t) => t.id === this.tab), n = TABS.length;
      this.goTab(TABS[(i + (I.menu('next') ? 1 : n - 1)) % n].id); return;
    }
    const n = this.rows.length;
    let moved = 0;
    if (I.menu('up')) moved = -1; else if (I.menu('down')) moved = 1;
    if (moved) {
      let j = this.at;
      for (let k = 0; k < n; k++) { // (rows the browser cannot do are skipped)
        j = (j + moved + n) % n;
        const r = this.rows[j]; if (r.kind !== 'set' || !this.needs(DEF[r.id].needs)) break;
      }
      const prevCol = this.rows[this.at]?.col ?? 0;
      this.at = j; if (this.rows[j].kind === 'bind') this.rows[j].col = Math.min(2, prevCol);
      this.rows[j].el?.scrollIntoView({ block: 'nearest' });
      this.sfx('hover');
      this.refresh();
    }
    const r = this.rows[this.at]; if (!r) return;
    if (I.menu('left')) this.step(r, -1);
    if (I.menu('right')) this.step(r, 1);
    if (I.menu('ok')) this.activate(r);
    if (I.menu('reset')) this.resetRow(r);
    // 1-5: the graphics quality, from any tab
    this.g.gfx?.menuKeys(I);
  }

  // ---------------------------------------------------------------- the controls list on the main menu
  titleControls() {
    const box = document.querySelector('#title .controls'); if (!box) return;
    const k = (id, n = 1) => { const b = store.binds[id]; return [b.keys[0], b.keys[1]].filter(Boolean).slice(0, n).map(keyName).join(' / ') || '—'; };
    const L = [
      [`${k('forward')} ${k('left')} ${k('back')} ${k('right')}`, 'drive / walk'], [`${k('jump')}`, 'jump · handbrake'], [k('crouch'), 'crouch'], [k('wheel'), 'weapons'],
      [`${k('aim')} · ${k('fire')}`, 'aim · shoot, also while driving'], [k('interact'), 'enter / exit car'], [`${k('shiftUp')} / ${k('shiftDown')}`, 'shift up / down'],
      ['ENTER', 'start mission'], [k('sprint'), 'run'], ['CLICK', 'mouse look'], [k('camera'), 'camera'], [k('map'), 'map'], [k('reload'), 'reload / reset car'],
      [k('mute'), 'mute'], ['ESC', 'pause'],
    ];
    box.innerHTML = L.map(([key, what]) => `<span><b>${esc(key)}</b> ${what}</span>`).join('') + (Input.padConnected ? '<span><b>CONTROLLER</b> connected</span>' : '');
  }
}
