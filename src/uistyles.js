// The game's windows in the main menu's own language: the HUD, minimap, speedometer, map (M), mission file, result (FAILED / COMPLETE), gun shop, weapon wheel and ending.
// No leather cards, no paper, no rubber stamps: floating ivory capitals, gold hairlines, small diamonds, Playball and Special Elite, over the paused city out of focus.
// What is painted on canvas (the speedometer, the minimap's rim, the map's colours, scale and north) is in uidials.js.
import { DIAL } from './uidials.js';

const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 .9 0 0 0 0 .75 0 0 0 1.4 -.35'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)'/%3E%3C/svg%3E")`;
// ---- the headline, three ways: the main menu's confirmation, its logo, its buttons
const GOLDEN = `font-family: var(--display); font-weight: 600; letter-spacing: .3em; margin-right: -.3em; text-transform: uppercase; color: transparent; background: linear-gradient(180deg, #fff3c4, #e8b95a 58%, #b8862c); -webkit-background-clip: text; background-clip: text; text-shadow: none; filter: drop-shadow(0 2px 0 rgba(30,18,6,.9)) drop-shadow(0 0 14px rgba(0,0,0,.4));`;
const SCRIPT = `font-family: Playball, cursive; font-weight: 400; letter-spacing: 0; margin-right: 0; text-transform: none; color: #f3e5c4; background: none; filter: none; text-shadow: 0 0 3px rgba(243,229,196,.6), 4px 5px 0 rgba(30,14,6,.7), 0 0 40px rgba(255,220,160,.22);`;
const LIT = `font-family: var(--display); font-weight: 600; letter-spacing: .3em; margin-right: -.3em; text-transform: uppercase; color: #fff6d6; background: none; filter: none; text-shadow: var(--glow);`;
const NIGHT = 'radial-gradient(ellipse 110% 85% at 50% 46%, rgba(0,0,0,0) 45%, rgba(0,0,0,.6) 100%)';

const CSS = `
body[data-ui] { --ivory: #efe3c6; --gold-a: #f6d98e; --gold-b: #d9a441; --ease: cubic-bezier(.2,.7,.2,1); --dim: rgba(239,227,198,.72);
  --glow: 0 1px 2px rgba(0,0,0,.85), 0 0 14px rgba(246,200,110,.5), 0 0 34px rgba(242,170,70,.24); --out: 0 1px 2px rgba(0,0,0,.9), 0 0 9px rgba(0,0,0,.6);
  --rule: linear-gradient(90deg, rgba(217,164,65,0), var(--gold-b), rgba(217,164,65,0)); --rule-l: linear-gradient(90deg, var(--gold-b), rgba(217,164,65,0)); --rule-r: linear-gradient(270deg, var(--gold-b), rgba(217,164,65,0));
  --h1: clamp(40px, 5vw, 92px); --jx: center; --jy: center; --al: center; --fx: center; --veil: linear-gradient(rgba(6,4,3,.62), rgba(6,4,3,.62)), ${NIGHT}; }

/* ---- the screens: the city out of focus under a veil and fine grain, as behind the pause menu */
body[data-ui] :is(#result, #brief, #shop, #bigmap, #ending) { background: none; overflow: hidden; justify-content: var(--jx); align-items: var(--jy); padding: var(--pad, 0); color: var(--ivory); }
body[data-ui] :is(#result, #brief, #shop, #bigmap, #ending)::before { content: ''; position: absolute; inset: 0; background: var(--veil); -webkit-backdrop-filter: blur(9px) saturate(1.08); backdrop-filter: blur(9px) saturate(1.08); animation: ui-fade .5s ease both; }
body[data-ui] :is(#result, #brief, #shop, #ending)::after { content: ''; position: absolute; inset: 0; opacity: .06; pointer-events: none; background-image: ${GRAIN}; }
body[data-ui] :is(#result, #brief, #shop, #bigmap, #ending) > * { z-index: 1; }
@keyframes ui-fade { from { opacity: 0; } }
@keyframes ui-up { from { opacity: 0; transform: translateY(12px); } }
@keyframes ui-draw { from { transform: scaleX(0); } }
/* (what belongs to the street is not shown over a screen) */
body[data-ui]:not([data-state="play"]) :is(#district-banner, #lookhint, #flight, #cannon, #tankcross, #radio) { visibility: hidden; }

/* ---- keys: the prompt's round button with its thin gold rim */
body[data-ui] .keys { display: flex; flex-wrap: wrap; align-items: center; justify-content: var(--fx); gap: 10px 12px; margin-top: 30px; font: 500 clamp(11px, .8vw, 14px)/1 var(--display); letter-spacing: .28em; color: var(--dim); text-shadow: var(--out); text-transform: uppercase; }
body[data-ui] .keys b { display: inline-grid; place-items: center; min-width: 2.2em; height: 2.2em; padding: 0 .8em; box-sizing: border-box; border-radius: 99px; background: rgba(6,4,3,.35); box-shadow: inset 0 0 0 1px rgba(246,217,142,.6); color: var(--gold-a); font-weight: 600; font-size: .92em; letter-spacing: .1em; }

/* ---- how it ended: a small word for the verdict, a headline, a line of type */
body[data-ui] .result-card { display: flex; flex-direction: column; align-items: var(--fx); min-width: 0; width: min(900px, 86vw); padding: 0; text-align: var(--al); background: none; border: 0; border-radius: 0; box-shadow: none; color: var(--ivory); animation: ui-up .7s var(--ease) both; }
body[data-ui] .stamp { display: flex; align-items: center; gap: 1.1em; margin: 0 0 clamp(12px, 2vh, 22px); padding: 0; border: 0; transform: none; animation: none; font: 600 clamp(13px, 1vw, 18px)/1 var(--display); letter-spacing: .6em; color: #ff7d6e; text-shadow: var(--out); }
body[data-ui] .stamp.ok { color: var(--gold-a); }
body[data-ui] .stamp::before { content: ''; flex: none; width: 7px; height: 7px; border: 1px solid currentColor; transform: rotate(45deg); box-shadow: 0 0 10px currentColor; }
body[data-ui] :is(#res-title, #brief-title) { font-size: var(--h1); line-height: 1.12; ${GOLDEN} }
body[data-ui] .result-card h3 { font-size: var(--h1); }
body[data-ui] #res-reason { margin-top: clamp(12px, 2vh, 20px); font: clamp(14px, 1.15vw, 19px)/1.6 var(--type); color: var(--ivory); opacity: .88; text-shadow: var(--out); }
body[data-ui] #res-reward { margin-top: 16px; font: 500 clamp(12px, .95vw, 16px)/1.5 var(--display); letter-spacing: .26em; color: var(--gold-a); text-shadow: var(--out); } body[data-ui] #res-reward:empty { display: none; }

/* ---- the mission file: no paper, no rubber stamp */
body[data-ui] .dossier { display: flex; flex-direction: column; align-items: var(--fx); width: min(960px, 86vw); padding: 0; background: none; border: 0; box-shadow: none; transform: none; color: var(--ivory); text-align: var(--al); animation: ui-up .7s var(--ease) both; }
body[data-ui] .stamp-confid { position: static; order: -2; margin-bottom: 14px; padding: 0; border: 0; transform: none; opacity: 1; font: 600 clamp(11px, .8vw, 14px)/1 var(--display); letter-spacing: .6em; color: #ff7d6e; text-shadow: var(--out); }
body[data-ui] #brief-num { order: -1; margin-bottom: 14px; font: 500 clamp(11px, .8vw, 14px)/1 var(--display); letter-spacing: .4em; color: var(--dim); text-shadow: var(--out); }
body[data-ui] .stamp.ok ~ #res-title { font-size: calc(var(--h1) * .74); white-space: nowrap; }
body[data-ui] #brief-title { white-space: nowrap; margin-top: 0; font-size: calc(var(--h1) * .72); }
body[data-ui] #brief-en { margin: 8px 0 0; font: clamp(13px, 1vw, 16px)/1.4 var(--type); color: var(--gold-a); opacity: .85; text-shadow: var(--out); }
body[data-ui] #brief-en::after { content: ''; display: block; width: 120px; height: 1px; margin: 20px auto 20px; background: var(--rule); }
body[data-ui] #brief-text { max-width: 760px; } body[data-ui] #brief-text p { text-wrap: balance; font: clamp(14px, 1.05vw, 17px)/1.75 var(--type); color: rgba(239,227,198,.92); margin-bottom: 12px; text-shadow: var(--out); }
body[data-ui] #brief-reward { margin-top: 12px; font: 600 clamp(14px, 1.1vw, 18px)/1 var(--display); letter-spacing: .3em; color: var(--gold-a); text-shadow: var(--out); }
body[data-ui] .dossier .keys b { color: var(--gold-a); background: rgba(6,4,3,.35); box-shadow: inset 0 0 0 1px rgba(246,217,142,.6); }

/* ---- the gun shop: the settings screen's cards, each gun in a pool of lamplight */
body[data-ui] #shop { padding: 0 4.2vw; align-items: center; }
body[data-ui] .shop-card { width: min(1240px, calc(91vw / var(--menu-k, 1))); max-height: calc(96vh / var(--menu-k, 1)); padding: 0 4px; background: none; border: 0; box-shadow: none; color: var(--ivory); scrollbar-width: none; animation: ui-up .7s var(--ease) both; }
body[data-ui] .shop-head { position: relative; border: 0; padding-bottom: 16px; margin-bottom: 20px; }
body[data-ui] .shop-head::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 1px; background: linear-gradient(90deg, var(--gold-b), rgba(217,164,65,.18)); }
body[data-ui] .shop-card h3 { font-size: clamp(26px, 2.7vw, 46px); line-height: 1.1; padding-right: 8px; ${GOLDEN} letter-spacing: .2em; }
body[data-ui] .shop-card .sub { margin-top: 6px; font: clamp(12px, .9vw, 15px)/1.3 var(--type); color: var(--dim); opacity: 1; text-shadow: var(--out); }
body[data-ui] .shop-card .cash { font: 600 clamp(24px, 2.1vw, 36px)/1 var(--display); letter-spacing: .06em; color: var(--gold-a); text-align: right; text-shadow: var(--out); }
body[data-ui] .shop-card .cash small { margin-top: 7px; font: 500 10.5px var(--display); letter-spacing: .3em; margin-right: -.3em; color: var(--dim); opacity: 1; }
body[data-ui] .shop-grid { gap: clamp(12px, 2vh, 20px) clamp(16px, 1.8vw, 30px); }
body[data-ui] .gcard { padding: 12px 14px 12px; gap: 6px; background: linear-gradient(180deg, rgba(24,15,8,.55), rgba(24,15,8,.2)); border: 0; box-shadow: inset 0 1px 0 rgba(217,164,65,.38); transition: background .35s ease, box-shadow .35s ease; }
body[data-ui] .gcard:hover { background: linear-gradient(180deg, rgba(96,64,24,.45), rgba(24,15,8,.2)); box-shadow: inset 0 1px 0 var(--gold-a); }
body[data-ui] .gcard .n { background: none; color: var(--gold-a); font: 600 12px/20px var(--display); min-width: 20px; padding: 0 5px; text-align: center; border-radius: 99px; box-shadow: inset 0 0 0 1px rgba(246,217,142,.55); }
body[data-ui] .gcard .gname { font: 600 clamp(14px, 1.1vw, 18px)/1.1 var(--display); letter-spacing: .2em; color: #fff6d6; text-shadow: var(--out); }
body[data-ui] .gcard .tag { border: 0; padding: 0; opacity: 1; font: 600 clamp(12px, .85vw, 14px) var(--display); letter-spacing: .16em; color: var(--gold-a); white-space: nowrap; } body[data-ui] .gcard.owned .tag { color: #b9cf8e; }
body[data-ui] .gcard .pic { height: clamp(70px, 11vh, 110px); border: 0; color: #f0dcae; --gun-dark: #1b130c; --gun-wood: #a86f38; background: radial-gradient(ellipse 58% 62% at 50% 52%, rgba(255,214,146,.5), rgba(214,140,60,.16) 55%, rgba(214,140,60,0) 78%); }
body[data-ui] .gcard .desc { font-size: clamp(12px, .82vw, 13.5px); line-height: 1.45; opacity: 1; color: var(--dim); }
body[data-ui] .gcard .stats { color: var(--gold-a); } body[data-ui] .stats .st { letter-spacing: .18em; font-weight: 500; } body[data-ui] .stats .st i { height: 2px; background: rgba(239,227,198,.18); }
body[data-ui] .gcard .have { font-size: 12px; opacity: 1; color: var(--dim); }
body[data-ui] .gcard button, body[data-ui] .shop-card .keys .leave, body[data-ui] .map-tools button { position: relative; padding: 7px 2px 9px; background: none; border: 0; border-radius: 0; cursor: pointer; font: 600 clamp(12px, .85vw, 14px)/1.2 var(--display); letter-spacing: .24em; color: var(--ivory); text-shadow: var(--out); transition: color .3s ease, text-shadow .4s ease; }
body[data-ui] .gcard button { color: var(--gold-a); }
body[data-ui] :is(.gcard button, .leave, .map-tools button)::after { content: ''; position: absolute; left: 0; right: 0; bottom: 2px; height: 1px; background: var(--rule); transform: scaleX(.35); opacity: .6; transition: transform .5s var(--ease), opacity .3s ease; }
body[data-ui] :is(.gcard button:hover:not(:disabled), .shop-card .keys .leave:hover, .map-tools button:hover) { color: #fff6d6; background: none; border: 0; text-shadow: var(--glow); }
body[data-ui] :is(.gcard button:hover:not(:disabled), .leave:hover, .map-tools button:hover)::after { transform: none; opacity: 1; }
body[data-ui] .gcard button:disabled { opacity: .4; }
body[data-ui] #shop .keys { margin-top: 16px; } body[data-ui] #shop .keys b { color: var(--gold-a); } body[data-ui] .shop-card .keys .leave { margin-left: 14px; }

/* ---- the map: the whole window is the map; the type floats over its darkened edges */
body[data-ui] .map-frame { position: absolute; inset: 0; padding: 0; background: none; border: 0; box-shadow: none; border-radius: 0; text-align: left; animation: ui-fade .45s ease both; }
body[data-ui] .map-frame::before { content: ''; position: absolute; inset: 0; z-index: 1; pointer-events: none; background: var(--map-veil, linear-gradient(180deg, rgba(6,4,3,.86) 0%, rgba(6,4,3,0) 20%), linear-gradient(0deg, rgba(6,4,3,.9) 0%, rgba(6,4,3,0) 20%), radial-gradient(ellipse 80% 80% at 50% 50%, rgba(6,4,3,0) 60%, rgba(6,4,3,.5) 100%)); }
body[data-ui] #bigmap-canvas { position: absolute; left: 0; top: 0; z-index: 0; border: 0; }
body[data-ui] :is(.map-head, .map-tools, #bigmap .keys) { position: absolute; z-index: 2; margin: 0; pointer-events: none; } body[data-ui] .map-tools button { pointer-events: auto; }
body[data-ui] .map-head { left: 4.2vw; right: 4.2vw; top: 4vh; align-items: flex-start; }
body[data-ui] .map-title { display: flex; flex-direction: column; gap: 8px; letter-spacing: 0; color: var(--ivory); } body[data-ui] .map-title::before { content: none; }
body[data-ui] .map-title .mt-a { font-size: clamp(34px, 3.6vw, 66px); line-height: 1; ${SCRIPT} } body[data-ui] .map-title .mt-b { font: 500 clamp(10px, .76vw, 13px)/1 var(--display); letter-spacing: .5em; color: #cdbb93; text-shadow: var(--out); }
body[data-ui] #map-route { max-width: 46vw; padding-top: 12px; font: 500 clamp(11px, .85vw, 14.5px)/1.6 var(--display); letter-spacing: .2em; text-transform: uppercase; color: var(--ivory); text-shadow: var(--out); } body[data-ui] #map-route b { color: var(--gold-a); font-weight: 600; }
body[data-ui] .map-tools { left: 4.2vw; bottom: 8.4vh; gap: clamp(18px, 2vw, 36px); min-height: 0; } body[data-ui] #map-msg { font-size: 13px; color: var(--gold-a); text-shadow: var(--out); }
body[data-ui] #bigmap .keys { left: 4.2vw; right: 4.2vw; bottom: 3.2vh; justify-content: flex-start; font-size: clamp(9.5px, .68vw, 12px); letter-spacing: .2em; gap: 8px 10px; }
body[data-ui] .leg { font-size: 1.3em; letter-spacing: 0; } body[data-ui] .leg.gold { margin-left: auto; color: var(--gold-a); }

/* ---- the end */
body[data-ui] .ending { max-width: 760px; animation: ui-up 1.4s var(--ease) both; } body[data-ui] .ending p { font-size: clamp(15px, 1.15vw, 19px); line-height: 1.8; color: var(--ivory); text-shadow: var(--out); } body[data-ui] .ending .keys { justify-content: center; }
body[data-ui] .ending h1 { font-size: clamp(70px, 8vw, 150px); line-height: 1.1; ${SCRIPT} } body[data-ui] #ending { --jx: center; --jy: center; --pad: 0; --veil: radial-gradient(ellipse 80% 60% at 50% 110%, rgba(170,60,24,.4), rgba(6,4,3,0) 70%), linear-gradient(rgba(6,4,3,.72), rgba(6,4,3,.72)); }

/* ---- the play screen: the menu's tracked capitals and hairlines; nothing in a box */
body[data-ui] #hud { text-shadow: var(--out); }
body[data-ui] #topright { top: 24px; right: 30px; width: 262px; gap: 13px; } body[data-ui] #topright::before { top: -24px; right: -30px; width: 480px; height: calc(100% + 130px); background: radial-gradient(ellipse 100% 100% at 100% 22%, rgba(8,5,3,.84), rgba(8,5,3,.6) 40%, rgba(8,5,3,.2) 66%, rgba(8,5,3,0) 82%); }
body[data-ui] #status { opacity: 1; } body[data-ui] #status .date { font: 500 10.5px/1.5 var(--display); letter-spacing: .3em; margin-right: -.3em; color: var(--gold-a); }
body[data-ui] #status .passage { letter-spacing: .26em; font-weight: 500; font-size: 10.5px; color: var(--ivory); } body[data-ui] #status .passage b { font: 600 19px/1.3 var(--display); letter-spacing: .05em; color: #fff6d6; } body[data-ui] #status .passage i { letter-spacing: .06em; opacity: .75; }
body[data-ui] #status .pbar { height: 1px; width: 170px; background: rgba(239,227,198,.32); box-shadow: none; } body[data-ui] #pass-fill { position: relative; background: var(--gold-a); box-shadow: 0 0 8px rgba(242,193,78,.7); }
body[data-ui] #pass-fill::after { content: ''; position: absolute; right: -3px; top: -2.5px; width: 6px; height: 6px; transform: rotate(45deg); background: var(--gold-a); box-shadow: 0 0 8px rgba(242,193,78,.7); }
body[data-ui] #cash { font: 600 15px/1.5 var(--display); letter-spacing: .05em; color: var(--ivory); margin-top: 5px; } body[data-ui] #cash::before { font-weight: 500; font-size: 10.5px; letter-spacing: .26em; color: var(--ivory); opacity: 1; }
body[data-ui] #heat .lbl { font: 500 10.5px var(--display); letter-spacing: .3em; color: var(--gold-a); opacity: 1; } body[data-ui] #stars { font-size: 22px; gap: 5px; } body[data-ui] #stars span { color: rgba(8,5,3,.28); -webkit-text-stroke: 1px rgba(239,227,198,.5); }
body[data-ui] #stars span.on { color: var(--gold-a); -webkit-text-stroke: 0; text-shadow: 0 0 12px rgba(246,200,110,.75), 0 1px 2px #000; } body[data-ui] #stars.war span.on { color: #ff7d6e; text-shadow: 0 0 12px rgba(238,74,95,.7), 0 1px 2px #000; }
body[data-ui] #heat-clock { height: 1px; } body[data-ui] #response { font: 500 10.5px/1.4 var(--display); letter-spacing: .3em; margin-right: -.3em; margin-top: 4px; }
body[data-ui] #weapon-name { font: 600 13px/1 var(--display); letter-spacing: .24em; color: #fff6d6; } body[data-ui] #weapon-ammo b { font-size: 26px; font-weight: 600; color: #fff6d6; } body[data-ui] #weapon-ammo span { font: 500 13px var(--display); letter-spacing: .06em; opacity: .8; } body[data-ui] #weapon-ammo.low b { color: #ff7d6e; }
body[data-ui] #vitals .v-bullets u { background: rgba(239,227,198,.2); } body[data-ui] #vitals .v-bullets u.on { background: linear-gradient(90deg, #f6d98e, #c8963a 60%, #8a6120); }
body[data-ui] #vitals .v-slot { border: 0; background: none; color: var(--ivory); opacity: .8; } body[data-ui] #vitals .v-slot img { filter: brightness(1.5) drop-shadow(0 0 2px rgba(0,0,0,.8)); } body[data-ui] #vitals .v-slot.on { background: none; border: 0; opacity: 1; } body[data-ui] #vitals .v-slot.on::after { content: ''; position: absolute; left: 1px; right: 1px; bottom: -4px; height: 1px; background: var(--rule); box-shadow: 0 0 8px rgba(242,193,78,.6); }
body[data-ui] #vitals .v-slot.locked { opacity: .16; } body[data-ui] #vitals .v-slot.nocar { opacity: .3; }
body[data-ui] #mission-card { position: relative; border: 0; background: none; padding: 13px 0 0; } body[data-ui] #mission-card::before { content: ''; position: absolute; top: 0; right: 0; width: 100%; height: 1px; background: var(--rule-r); transform-origin: right; animation: ui-draw .8s var(--ease) both; }
body[data-ui] .mc-head { font-weight: 500; font-size: 10.5px; letter-spacing: .3em; color: var(--gold-a); } body[data-ui] #mc-title { font: 600 18px/1.25 var(--display); letter-spacing: .18em; margin: 4px -.18em 6px 0; color: #fff6d6; } body[data-ui] #mc-timer { font-weight: 600; font-size: 16px; letter-spacing: .06em; color: #fff6d6; } body[data-ui] #mc-timer.warn { color: #ff7d6e; }
body[data-ui] #mc-obj { font-size: 13.5px; line-height: 1.45; color: var(--ivory); } body[data-ui] #mc-obj-en { font-size: 12px; opacity: .78; } body[data-ui] #mc-extra .bar { height: 1px; }

body[data-ui] #clock { top: 24px; left: 30px; width: 160px; padding: 0; } body[data-ui] #clock::before { content: ''; position: absolute; z-index: -1; left: -30px; top: -24px; width: 300px; height: 150px; background: radial-gradient(ellipse 100% 100% at 0 0, rgba(8,5,3,.62), rgba(8,5,3,0) 72%); }
body[data-ui] #clock .time { font: 600 22px/1 var(--display); letter-spacing: .08em; color: #fff6d6; } body[data-ui] #clock .phase b { font: 500 10.5px/1.4 var(--display); letter-spacing: .28em; color: var(--gold-a); } body[data-ui] #clock .phase small { display: none; }
body[data-ui] #clock .dial .rim { fill: rgba(8,5,3,.4); stroke: rgba(246,217,142,.75); stroke-width: 1.2; } body[data-ui] #clock .dial .ground { fill: rgba(217,164,65,.22); }
body[data-ui] #clock .bar { height: 1px; margin-top: 10px; background: rgba(239,227,198,.3); opacity: 1; box-shadow: none; } body[data-ui] #clock .bar i:first-child { background: rgba(239,227,198,.32) !important; } body[data-ui] #clock .bar i { box-shadow: 0 0 5px rgba(217,164,65,.4); }
body[data-ui] #clock .bar .now { top: -3px; bottom: auto; width: 7px; height: 7px; margin-left: -3.5px; background: var(--gold-a); transform: rotate(45deg); box-shadow: 0 0 8px rgba(242,193,78,.8); }

body[data-ui] #minimap-wrap { left: 48px; bottom: 58px; } body[data-ui] #hp-ring path { stroke-width: 2.6; } body[data-ui] #hp-ring .bg { stroke: rgba(239,227,198,.26); } body[data-ui] #hp-ring .fg { stroke: var(--ivory); } body[data-ui] #hp-ring.low .fg { stroke: #ee4a5f; } body[data-ui] #hp-ring.full { opacity: .85; }
body[data-ui] #minimap-wrap .north { border: 0; border-radius: 0; background: none; font: 600 12px/16px var(--display); color: #fff6d6; text-shadow: 0 0 3px #000, 0 0 6px #000, 0 1px 2px #000; }
body[data-ui] #district { bottom: -32px; font: 500 11.5px/1 var(--display); letter-spacing: .36em; margin-left: .18em; color: var(--ivory); opacity: 1; }
body[data-ui] #route-info { left: 262px; bottom: 62px; padding: 0; gap: 9px; font: 600 16px/1 var(--display); letter-spacing: .1em; color: #fff6d6; } body[data-ui] #route-info :is(small, span) { font: 500 12px/1 var(--display); letter-spacing: .12em; opacity: .85; } body[data-ui] #route-info span { border-left: 1px solid rgba(217,164,65,.6); text-transform: uppercase; }
body[data-ui] #route-info b { position: relative; display: grid; place-items: center; width: 20px; height: 20px; padding: 0; margin: 0 5px 0 3px; background: none; font-size: 11px; letter-spacing: 0; color: #cfe0ff; z-index: 0; } body[data-ui] #route-info b::before { content: ''; position: absolute; z-index: -1; inset: 2px; transform: rotate(45deg); border: 1px solid #7fb0ff; background: rgba(20,44,90,.6); } body[data-ui] #route-info b.obj { background: none; color: var(--gold-a); } body[data-ui] #route-info b.obj::before { border-color: var(--gold-a); background: rgba(8,5,3,.5); }
body[data-ui] #gauge { width: var(--dw); height: var(--dh); border-radius: 0; right: 30px; bottom: 28px; }
body[data-ui] .toast { padding: 5px 60px 9px; font: 600 15px/1.4 var(--display); letter-spacing: .3em; color: #fff6d6; background: radial-gradient(ellipse 50% 60% at 50% 45%, rgba(6,4,3,.62), rgba(6,4,3,0)); position: relative; text-shadow: var(--out); } body[data-ui] .toast::after { content: ''; position: absolute; left: 18%; right: 18%; bottom: 0; height: 1px; background: var(--rule); opacity: .75; }
body[data-ui] .toast small { margin-top: 2px; font-size: 12.5px; color: var(--ivory); opacity: .92; } body[data-ui] .toast.red { color: #ff9a8c; } body[data-ui] .toast.red::after { background: linear-gradient(90deg, rgba(238,74,95,0), #ee4a5f, rgba(238,74,95,0)); }
body[data-ui]:has(#district-banner.on) #toasts { top: calc((13vh + var(--bh, min(4.4vw, 77px)) + 46px) / var(--menu-k, 1)); } body[data-ui] #toasts { transition: top .5s var(--ease); }
body[data-ui] #district-banner { top: 13%; font-size: clamp(40px, 4vw, 70px); line-height: 1.1; ${SCRIPT} } body[data-ui] #district-banner::first-letter, body[data-ui] #district-banner span::first-letter { text-transform: uppercase; }
body[data-ui] #district-banner span { display: block; text-transform: capitalize; } body[data-ui] #district-banner small { margin-top: 10px; font: 500 clamp(11px, .8vw, 14px)/1 var(--display); font-weight: 600; letter-spacing: .5em; color: #f6e6bd; text-shadow: 0 0 3px rgba(6,4,3,.95), 0 1px 3px rgba(6,4,3,.9), 0 0 14px rgba(6,4,3,.75); }
body[data-ui] :is(#flight, #cannon) { padding: 8px 40px 10px; border: 0; background: radial-gradient(ellipse 50% 70% at 50% 50%, rgba(6,4,3,.6), rgba(6,4,3,0)); color: var(--ivory); font: 600 14px/1.4 var(--display); letter-spacing: .14em; text-shadow: var(--out); white-space: nowrap; } body[data-ui] :is(#flight, #cannon) b { font-weight: 500; font-size: 11px; letter-spacing: .26em; color: var(--gold-a); } body[data-ui] #flight.warn, body[data-ui] #cannon.wait b { color: #ff9a8c; }
body[data-ui] #lookhint { font: 500 11.7px/1.4 var(--display); letter-spacing: .3em; color: var(--ivory); } body[data-ui] #radio { font: 15px/1.5 var(--type); } body[data-ui] #radio b { font: 600 12px/1.8 var(--display); letter-spacing: .3em; color: var(--gold-a); }
body[data-ui] #bank-hud .bar { height: 1px; background: rgba(239,227,198,.3); } body[data-ui] #bank-hud .bar i { background: var(--gold-a); box-shadow: 0 0 8px rgba(242,193,78,.7); }

/* the weapon wheel: the guns float; a diamond and a hairline mark the one in hand (the cartridges stay) */
body[data-ui] #wheel { background: radial-gradient(circle at center, rgba(8,5,3,.74) 0, rgba(8,5,3,.86) 100%); }
body[data-ui] #wheel .slot { background: none; border: 0; box-shadow: none; color: var(--ivory); opacity: .92; transition: transform .25s var(--ease), opacity .2s ease; } body[data-ui] #wheel .slot::before { content: ''; position: absolute; inset: -14px; z-index: -1; opacity: 0; background: radial-gradient(ellipse 50% 50% at 50% 45%, rgba(246,200,110,.34), rgba(217,140,60,0)); transition: opacity .25s ease; }
body[data-ui] #wheel .slot::after { content: ''; position: absolute; left: 10%; right: 10%; bottom: -5px; height: 1px; background: var(--rule); transform: scaleX(0); transition: transform .4s var(--ease); box-shadow: 0 0 8px rgba(242,193,78,.5); }
body[data-ui] #wheel .slot .num { left: 4px; top: 0; background: none; font: 600 11px/19px var(--display); width: 19px; border-radius: 99px; color: var(--gold-a); box-shadow: inset 0 0 0 1px rgba(246,217,142,.5); } body[data-ui] #wheel .slot b { letter-spacing: .22em; font-size: 13px; text-shadow: var(--out); } body[data-ui] #wheel .slot small { font: 500 12px/1 var(--display); letter-spacing: .1em; }
body[data-ui] #wheel .slot.on { background: none; opacity: 1; transform: scale(1.12); --gun-dark: #1b130c; } body[data-ui] #wheel .slot.on::before { opacity: 1; } body[data-ui] #wheel .slot.on::after { transform: none; } body[data-ui] #wheel .slot.on b { color: #fff6d6; text-shadow: var(--glow); } body[data-ui] #wheel .slot.on .num { background: var(--gold-a); color: #1b130c; } body[data-ui] #wheel .slot.locked { opacity: .5; } body[data-ui] #wheel .slot.off { opacity: .35; }
body[data-ui] #wheel .slot .pips u { background: rgba(239,227,198,.2); } body[data-ui] #wheel .slot .pips { height: 2px; } body[data-ui] #wheel .slot .pips u.on { background: var(--gold-a); }
body[data-ui] #wheel .hub b { font-weight: 600; letter-spacing: .24em; margin-right: -.24em; color: #fff6d6; text-shadow: var(--glow); } body[data-ui] #wheel .hub .stats { color: var(--gold-a); }
@media (prefers-reduced-motion: reduce) { body[data-ui] :is(#result, #brief, #shop, #bigmap, #ending), body[data-ui] :is(#result, #brief, #shop, #bigmap, #ending) * { animation-duration: .01ms !important; } }

/* ---- FAILED, COMPLETE and the mission file: a poster. Very large capitals at the bottom left, the street above them */
body[data-ui] :is(#result, #brief) { --jx: flex-start; --jy: flex-end; --al: left; --fx: flex-start; --pad: 0 0 7vh 4.6vw; --h1: clamp(100px, 19vw, 380px); --veil: linear-gradient(0deg, rgba(6,4,3,.95) 0%, rgba(6,4,3,.6) 48%, rgba(6,4,3,.24) 100%); }
body[data-ui] :is(.result-card, .dossier) { width: 90vw; } body[data-ui] :is(#result, #brief) .keys { margin-top: 24px; }
body[data-ui] #res-title { white-space: nowrap; font-weight: 700; letter-spacing: -.01em; line-height: .98; margin: 0 0 0 -.03em; background: linear-gradient(180deg, #fff3c4 10%, #e8b95a 55%, rgba(184,134,44,.55) 95%); -webkit-background-clip: text; background-clip: text; filter: drop-shadow(0 4px 24px rgba(0,0,0,.5)); }
body[data-ui] .stamp.ok ~ #res-title { font-size: clamp(56px, 8.4vw, 168px); }
body[data-ui] #brief-title { ${LIT} font-weight: 700; letter-spacing: .01em; font-size: clamp(54px, 7.4vw, 150px); line-height: 1; margin: 0; } body[data-ui] #brief-en::after { margin-left: 0; background: var(--rule-l); } body[data-ui] #brief-text { max-width: 820px; }

/* ---- the gun shop: its name in the logo's script, a warm lamp low in the middle */
body[data-ui] #shop { --veil: radial-gradient(ellipse 60% 46% at 50% 54%, rgba(255,150,64,.13), rgba(214,72,26,0) 70%), linear-gradient(180deg, rgba(6,4,3,.5) 0%, rgba(6,4,3,.74) 50%, rgba(6,4,3,.9) 100%), ${NIGHT}; } body[data-ui] .shop-card h3 { ${SCRIPT} font-size: clamp(36px, 3.8vw, 68px); }

/* ---- the map: the island in the dark, its name in light */
body[data-ui] .map-frame { --map-veil: radial-gradient(ellipse 62% 66% at 50% 50%, rgba(3,2,1,0) 55%, rgba(3,2,1,.72) 100%); } body[data-ui] .map-title .mt-a { ${LIT} font-size: clamp(22px, 2.2vw, 38px); }
`;

/** The gun shop is the one window taller than a small screen: it is scaled down until the last row and the keys are on it. */
function fitShop() {
  const card = document.querySelector('#shop .shop-card'); if (!card) return; card.style.zoom = card.style.maxHeight = '';
  if (!card.offsetParent) return;
  card.style.maxHeight = 'none'; const k = Number(getComputedStyle(card).zoom) || 1, need = card.getBoundingClientRect().height, room = innerHeight * 0.955;
  if (need > room) card.style.zoom = String(k * room / need); else card.style.maxHeight = '';
}
/** A headline stands on one line, as large as its style says or as the window allows: WASTED fills half of it, TOO MUCH ATTENTION all of it. */
function fitTitles() {
  for (const id of ['res-title', 'brief-title']) {
    const e = document.getElementById(id); e.style.fontSize = ''; if (!e.offsetParent) continue;
    const g = document.createRange(); g.selectNodeContents(e); const b = g.getBoundingClientRect(), room = innerWidth * 0.955 - b.left;
    if (b.width > room) e.style.fontSize = `${parseFloat(getComputedStyle(e).fontSize) * room / b.width}px`;
  }
}
/** At start-up, once every piece of the interface is on the page (last, so this wins over the pieces that bring their own CSS). */
export function installUiStyle() {
  const tag = document.createElement('style'), shop = document.getElementById('shop'), later = () => { fitTitles(); requestAnimationFrame(fitShop); }; tag.textContent = CSS; document.head.append(tag); document.body.dataset.ui = 'on';
  document.body.style.setProperty('--dw', `${DIAL.box[0]}px`); document.body.style.setProperty('--dh', `${DIAL.box[1]}px`);
  addEventListener('resize', later); new MutationObserver(later).observe(shop, { childList: true, attributes: true, attributeFilter: ['class'] });   // (opened, or restocked)
  for (const id of ['result', 'brief']) new MutationObserver(fitTitles).observe(document.getElementById(id), { attributes: true, attributeFilter: ['class'] });   // (before it is first painted)
  new MutationObserver(later).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });   // (the Menu & text size setting)
}
