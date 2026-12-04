// The settings screen: nine tabs built from the settings list in prefs.js, a key-binding editor, and the dialogs that go with them.
//
//   rows        a toggle is a switch, a slider a slider with its value, a choice ◄ VALUE ► (click the value for the full list). A dot marks a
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

const ICON = { display: '▣', graphics: '◈', performance: '▲', audio: '♫', controls: '✥', bindings: '⌨', gameplay: '★', camera: '◉', interface: '▤', access: '◎' };
const CTX = [['general', 'EVERYWHERE'], ['foot', 'ON FOOT'], ['both', 'ON FOOT AND IN A VEHICLE'], ['vehicle', 'IN A VEHICLE']];
const WHEN = { live: 'Takes effect at once.', confirm: 'Takes effect at once; you then have 15 seconds to keep it, or it goes back.', restart: 'Takes effect the next time the game starts.' };
const CONFIRM_S = 15;
const STICK = { 'ly-': 'L-STICK ↑', 'ly+': 'L-STICK ↓', 'lx-': 'L-STICK ←', 'lx+': 'L-STICK →' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const CSS = `
#settings .sm { --k: var(--menu-k, 1); zoom: var(--k); position: relative; width: min(1180px, 96vw); height: min(780px, 94vh); display: grid; grid-template-rows: auto 1fr auto;
  background: var(--card); border: 1px solid var(--hair); box-shadow: 0 30px 80px rgba(0,0,0,.6); text-align: left; }
.sm-top { display: flex; align-items: center; gap: 18px; padding: 16px 22px 0; border-bottom: 1px solid rgba(217,164,65,.22); flex-wrap: wrap; }
.sm-top h3 { font: 600 24px var(--display); letter-spacing: 9px; color: var(--gold-hi); margin-right: 8px; padding-bottom: 12px; }
.sm-tabs { display: flex; flex-wrap: wrap; gap: 2px; flex: 1; }
.sm-tab { display: flex; align-items: center; gap: 6px; background: none; border: 0; border-bottom: 2px solid transparent; color: rgba(240,220,174,.6); cursor: pointer;
  font: 600 12px var(--display); letter-spacing: 2px; padding: 8px 9px 10px; transition: color .12s, border-color .12s, background .12s; }
.sm-tab i { font-style: normal; font-size: 14px; color: var(--brass-hi); opacity: .75; }
.sm-tab:hover { color: #fff3c8; background: rgba(217,164,65,.08); }
.sm-tab.on { color: #fff3c8; border-bottom-color: var(--gold-hi); }
.sm-tab.on i { opacity: 1; }
.sm-lbrb { font: 600 10px var(--display); letter-spacing: 2px; color: rgba(240,220,174,.45); padding-bottom: 12px; }
.sm-main { display: grid; grid-template-columns: 1fr 320px; min-height: 0; }
.sm-list { overflow-y: auto; padding: 4px 18px 18px 22px; scrollbar-width: thin; scrollbar-color: rgba(217,164,65,.4) transparent; }
.sm-list h4 { display: flex; align-items: center; gap: 10px; font: 600 12px var(--display); letter-spacing: 4px; color: var(--brass-hi); margin: 18px 0 6px; padding-bottom: 5px;
  border-bottom: 1px solid rgba(217,164,65,.22); }
.sm-list h4::before { content: ''; width: 2px; height: 12px; background: var(--gold-hi); }
.sm-row { display: grid; grid-template-columns: minmax(180px, 1fr) minmax(250px, 330px); align-items: center; gap: 14px; min-height: 40px; padding: 3px 10px; position: relative;
  border-left: 2px solid transparent; transition: background .1s; }
.sm-row.cur { background: linear-gradient(90deg, rgba(217,164,65,.16), rgba(217,164,65,.03)); border-left-color: var(--gold-hi); }
.sm-row.off { opacity: .42; }
.sm-lab { font: 500 15px var(--display); letter-spacing: 1.5px; color: var(--parch); display: flex; align-items: center; gap: 8px; }
.sm-lab .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--gold-hi); box-shadow: 0 0 6px rgba(242,193,78,.6); visibility: hidden; flex: none; }
.sm-row.mod .sm-lab .dot { visibility: visible; }
.sm-badge { font: 600 9px var(--display); letter-spacing: 1.5px; padding: 1px 5px; border: 1px solid rgba(217,164,65,.5); color: var(--brass-hi); border-radius: 2px; }
.sm-badge.rs { border-color: rgba(238,74,95,.7); color: #ff8a7a; }
.sm-ctl { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.sm-ctl button { font: 600 13px var(--display); letter-spacing: 2px; color: var(--parch); background: rgba(0,0,0,.25); border: 1px solid rgba(217,164,65,.3); cursor: pointer; border-radius: 2px; }
.sm-ctl button:hover:not(:disabled) { border-color: var(--gold-hi); color: #fff3c8; }
.sm-ctl button:disabled { cursor: default; }
.sm-ch { display: grid; grid-template-columns: 28px 1fr 28px; width: 100%; gap: 4px; }
.sm-ch button { height: 30px; }
.sm-ch .sm-val { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 8px; }
.sm-ch .sm-arr { font-size: 11px; color: var(--brass-hi); }
.sm-sw { display: flex; align-items: center; gap: 10px; height: 30px; padding: 0 12px 0 6px; min-width: 96px; }
.sm-sw i { width: 34px; height: 16px; border-radius: 8px; background: rgba(240,220,174,.18); position: relative; transition: background .15s; }
.sm-sw i::after { content: ''; position: absolute; left: 2px; top: 2px; width: 12px; height: 12px; border-radius: 50%; background: var(--parch); transition: left .15s; }
.sm-sw.on i { background: var(--brass-hi); } .sm-sw.on i::after { left: 20px; background: #fff7dc; }
.sm-sl { display: flex; align-items: center; gap: 10px; width: 100%; }
.sm-sl input { flex: 1; -webkit-appearance: none; appearance: none; height: 4px; border-radius: 2px; cursor: pointer;
  background: linear-gradient(90deg, var(--brass-hi) var(--p, 50%), rgba(240,220,174,.18) var(--p, 50%)); outline: none; }
.sm-sl input::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #fff3c8; border: 2px solid var(--brass-hi); box-shadow: 0 0 6px rgba(0,0,0,.6); }
.sm-sl input::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%; background: #fff3c8; border: 2px solid var(--brass-hi); }
.sm-sl output { font: 600 13px var(--display); letter-spacing: 1px; min-width: 64px; text-align: right; color: #fff3c8; }
.sm-note { font: 14px/1.5 var(--type); color: rgba(240,220,174,.72); padding: 6px 10px 10px; }
.sm-drop { position: absolute; z-index: 5; right: 10px; top: 100%; min-width: 220px; max-height: 300px; overflow-y: auto; background: #1b130c; border: 1px solid var(--hair); box-shadow: 0 12px 30px rgba(0,0,0,.7); }
.sm-drop button { display: block; width: 100%; text-align: left; padding: 7px 12px; background: none; border: 0; border-radius: 0; font: 600 13px var(--display); letter-spacing: 2px; color: var(--parch); cursor: pointer; }
.sm-drop button.cur, .sm-drop button:hover { background: rgba(217,164,65,.18); color: #fff3c8; }
.sm-drop button.sel::before { content: '● '; color: var(--gold-hi); }
.sm-info { border-left: 1px solid rgba(217,164,65,.22); padding: 18px 20px; overflow-y: auto; background: rgba(0,0,0,.18); }
.sm-info h5 { font: 600 18px var(--display); letter-spacing: 3px; color: #fff3c8; margin-bottom: 10px; }
.sm-info p { font: 14px/1.55 var(--type); color: rgba(240,220,174,.85); margin-bottom: 10px; }
.sm-info .tip { color: var(--brass-hi); }
.sm-info .why { color: #ff8a7a; }
.sm-info dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin-top: 14px; font: 500 12px var(--display); letter-spacing: 1.5px; }
.sm-info dt { color: rgba(240,220,174,.5); } .sm-info dd { color: var(--parch); }
.sm-foot { display: flex; align-items: center; gap: 10px; padding: 10px 18px; border-top: 1px solid rgba(217,164,65,.22); flex-wrap: wrap; }
.sm-fb { font: 600 12px var(--display); letter-spacing: 2.5px; color: var(--parch); background: none; border: 1px solid rgba(217,164,65,.35); padding: 7px 12px; cursor: pointer; border-radius: 2px; }
.sm-fb:hover:not(:disabled), .sm-fb.cur { border-color: var(--gold-hi); color: #fff3c8; background: rgba(217,164,65,.12); }
.sm-fb:disabled { opacity: .35; cursor: default; }
.sm-fb.go { border-color: rgba(238,74,95,.7); color: #ffb0a6; }
.sm-foot .mbtn { margin-left: auto; font-size: 16px; letter-spacing: 4px; }
.sm-foot .mbtn.cur { color: #fff3c8; background: linear-gradient(90deg, rgba(217,164,65,.16), rgba(217,164,65,0)); }
.sm-hints { width: 100%; font: 600 10px var(--display); letter-spacing: 2px; color: rgba(240,220,174,.45); }
.sm-hints b { color: var(--brass-hi); font-weight: 600; }
.sm-msg { min-height: 18px; font: 13px var(--type); color: var(--brass-hi); padding: 0 6px; }
.sm-msg.bad { color: #ff8a7a; }
.sm-bind { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; width: 100%; }
.sm-bind button { height: 30px; padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sm-bind button.cur { border-color: var(--gold-hi); background: rgba(217,164,65,.2); color: #fff3c8; }
.sm-bind button.wait { animation: smwait 1s infinite; border-color: var(--gold-hi); color: var(--gold-hi); }
.sm-bind button.empty { color: rgba(240,220,174,.35); }
.sm-bind button.clash { border-color: #ee4a5f; color: #ff8a7a; }
.sm-bind button.fixed { opacity: .6; }
.sm-bhead { display: grid; grid-template-columns: minmax(180px, 1fr) minmax(250px, 330px); gap: 14px; padding: 8px 10px 0; font: 600 10px var(--display); letter-spacing: 2.5px; color: rgba(240,220,174,.45); }
.sm-bhead div:last-child { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; text-align: center; }
@keyframes smwait { 50% { background: rgba(217,164,65,.25); } }
.sm-modal { position: absolute; inset: 0; z-index: 10; display: flex; align-items: center; justify-content: center; background: rgba(8,5,3,.72); }
.sm-dlg { width: min(460px, 90%); background: var(--card); border: 1px solid var(--gold-hi); padding: 24px 28px; text-align: center; box-shadow: 0 20px 60px rgba(0,0,0,.7); }
.sm-dlg h4 { font: 600 20px var(--display); letter-spacing: 5px; color: var(--gold-hi); margin-bottom: 12px; }
.sm-dlg p { font: 14px/1.5 var(--type); color: var(--parch); margin-bottom: 8px; }
.sm-dlg .count { font: 600 40px var(--display); color: #fff3c8; margin: 6px 0 12px; }
.sm-dlg .btns { display: flex; gap: 12px; justify-content: center; margin-top: 14px; }
@media (max-width: 1100px) { .sm-main { grid-template-columns: 1fr 260px; } .sm-top h3 { font-size: 20px; letter-spacing: 6px; } .sm-tab { padding: 8px 8px 10px; letter-spacing: 1.5px; } }
@media (max-width: 900px) { .sm-main { grid-template-columns: 1fr; } .sm-info { display: none; } .sm-row { grid-template-columns: 1fr; gap: 4px; padding: 6px 10px; } .sm-ctl { justify-content: stretch; }
  .sm-top { flex-wrap: nowrap; gap: 10px; padding: 10px 12px 0; } .sm-top h3 { display: none; } .sm-lbrb { display: none; }
  .sm-tabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } .sm-tab { flex: none; } .sm-tab:not(.on) span { display: none; }
  .sm-foot { gap: 6px; } .sm-fb { padding: 6px 8px; letter-spacing: 1.5px; font-size: 11px; } .sm-bhead { display: none; } }
html.hc #settings .sm { background: #000; border-color: #fff; }
html.hc .sm-lab, html.hc .sm-info p, html.hc .sm-ctl button, html.hc .sm-tab { color: #fff; }
html.hc .sm-row.cur { background: #333; border-left-color: #ff0; }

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
      <div class="sm-top"><h3>SETTINGS</h3><div class="sm-tabs">${TABS.map((t) => `<button class="sm-tab" data-tab="${t.id}"><i>${ICON[t.id] || ''}</i><span>${t.label}</span></button>`).join('')}</div>
        <div class="sm-lbrb">◄ LB · RB ►</div></div>
      <div class="sm-main"><div class="sm-list"></div><aside class="sm-info"></aside></div>
      <div class="sm-foot" data-capture-ignore>
        <div class="sm-msg"></div>
        <div class="sm-hints"></div>
        <button class="sm-fb" data-f="tab">RESTORE TAB DEFAULTS</button><button class="sm-fb" data-f="all">RESTORE ALL DEFAULTS</button><button class="sm-fb" data-f="undo">UNDO CHANGES</button>
        <button class="sm-fb go hidden" data-f="restart">RESTART NOW</button>
        <button class="mbtn" data-go="back"><i class="mk"></i><span>BACK</span><kbd>ESC</kbd></button>
      </div>
      <div class="sm-modal hidden"></div></div>`;
    this.root = host.querySelector('.sm'); this.list = host.querySelector('.sm-list'); this.info = host.querySelector('.sm-info');
    this.msgEl = host.querySelector('.sm-msg'); this.hints = host.querySelector('.sm-hints'); this.modalEl = host.querySelector('.sm-modal');
    this.wire();
    // whatever changes a setting (this screen, a key in the game, the browser leaving fullscreen) shows here at once
    let queued = false;
    const later = () => { if (queued || !this.isOpen) return; queued = true; requestAnimationFrame(() => { queued = false; this.refresh(); }); };
    store.on('*', later);
    this.titleControls();
  }

  // ---------------------------------------------------------------- opening and closing
  open() {
    this.isOpen = true; this.snap = store.snapshot(); this.msg('');
    this.g.gfx?.pm.want('menu', true); // (the performance tab's monitor: the GPU timer runs while this screen is open)
    clearInterval(this.perfT); this.perfT = setInterval(() => { if (this.isOpen && this.tab === 'performance' && this.perfEl) perfUpdate(this.perfEl, this.g); }, 400);
    this.render();
    this.detectDevices();
    // monitors: listed at once if the browser already allows it (otherwise when the row is used: the browser asks)
    navigator.permissions?.query?.({ name: 'window-management' }).then((p) => { if (p.state === 'granted') this.detectScreens(); }).catch(() => {});
  }
  close() {
    Input.cancelCapture(); this.waiting = null; this.closeDrop();
    if (this.modal?.kind === 'confirm') this.endConfirm(false);
    this.hideModal(); this.isOpen = false;
    clearInterval(this.perfT); this.g.gfx?.pm.want('menu', false);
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
    else if (d.type === 'toggle') ctl = '<button class="sm-sw" data-a="toggle"><i></i><span></span></button>';
    else if (d.type === 'slider') ctl = `<div class="sm-sl"><input type="range" min="${d.min}" max="${d.max}" step="${d.step}" data-a="range" tabindex="-1"><output></output></div>`;
    else ctl = '<div class="sm-ch"><button class="sm-arr" data-a="prev" tabindex="-1">◄</button><button class="sm-val" data-a="list" tabindex="-1"></button><button class="sm-arr" data-a="next" tabindex="-1">►</button></div>';
    return `<div class="sm-row" data-i="${i}" data-id="${d.id}"><div class="sm-lab"><span class="dot"></span>${esc(d.label)}${badge}${adv}${cost}</div><div class="sm-ctl">${ctl}</div></div>`;
  }
  bindingsHTML() {
    const lay = LAYOUTS[store.layout] ? store.layout : 'custom';
    let html = '<h4>LAYOUT</h4>';
    html += `<div class="sm-row" data-i="0" data-kind="layout"><div class="sm-lab"><span class="dot"></span>Keyboard layout</div><div class="sm-ctl"><div class="sm-ch">
      <button class="sm-arr" data-a="prev" tabindex="-1">◄</button><button class="sm-val" data-a="list" tabindex="-1">${lay === 'custom' ? 'CUSTOM' : LAYOUTS[lay].label}</button><button class="sm-arr" data-a="next" tabindex="-1">►</button></div></div></div>`;
    this.rows.push({ kind: 'layout' });
    for (const [ctx, title] of CTX) {
      html += `<h4>${title}</h4><div class="sm-bhead"><div>ACTION</div><div><span>KEY</span><span>ALTERNATE</span><span>CONTROLLER</span></div></div>`;
      for (const a of ACTIONS.filter((x) => x.ctx === ctx)) {
        const i = this.rows.length;
        html += `<div class="sm-row" data-i="${i}" data-act="${a.id}"><div class="sm-lab"><span class="dot"></span>${esc(a.label)}</div><div class="sm-ctl"><div class="sm-bind">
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
        else if (d.type === 'toggle') { const b = el.querySelector('.sm-sw'); b.classList.toggle('on', !!v); b.lastChild.textContent = v ? 'ON' : 'OFF'; b.disabled = !!why; }
        else if (d.type === 'slider') {
          const inp = el.querySelector('input'); if (document.activeElement !== inp || !this.dragging) inp.value = v;
          inp.style.setProperty('--p', `${((v - d.min) / (d.max - d.min)) * 100}%`); inp.disabled = !!why;
          el.querySelector('output').textContent = this.label(d, v);
        } else {
          el.querySelector('.sm-val').textContent = this.label(d, v);
          for (const b of el.querySelectorAll('button')) b.disabled = !!why;
        }
      } else if (r.kind === 'layout') {
        const lay = LAYOUTS[store.layout] ? store.layout : 'custom';
        el.querySelector('.sm-val').textContent = lay === 'custom' ? 'CUSTOM' : LAYOUTS[lay].label;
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
    if (h !== this.infoHTML) { this.infoHTML = h; this.info.innerHTML = h; }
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
    clearTimeout(this.msgT); if (text) this.msgT = setTimeout(() => { this.msgText = ''; this.msgEl.textContent = ''; }, 6000);
  }

  // ---------------------------------------------------------------- changing things
  /** A performance preset (the card, or the list): its settings go in through the store like any other change. CUSTOM changes nothing: it is what any manual change makes. */
  pickPreset(key) {
    const pm = this.g.gfx.pm;
    if (!PRESETS[key]) { this.msg('CUSTOM is what any option you change below becomes: your own choices are kept as they are.'); return; }
    if (pm.current() === key) { this.msg(`${PRESETS[key].name} is already set.`); return; }
    const n = pm.applyPreset(key); this.analysis = '';
    this.msg(`${PRESETS[key].name}: ${n.length} option${n.length === 1 ? '' : 's'} changed. UNDO CHANGES puts everything back as it was when you opened this screen.`);
    this.g.hud?.toast?.('PERFORMANCE', PRESETS[key].name);
  }
  /** The buttons among the options. */
  runAction(id) {
    if (id !== 'perfAnalyse') return;
    const r = this.g.gfx.pm.analyse(), P = PRESETS[r.preset];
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
    } else store.set(d.id, v);
    if (d.id === 'gfxPreset' || d.gfx) this.g.hud?.toast?.('GRAPHICS', d.id === 'gfxPreset' ? this.label(d, v) : `${d.label}: ${this.label(d, v)}`);
  }
  step(r, dir) {
    if (r.kind === 'layout') { const names = Object.keys(LAYOUTS), i = names.indexOf(store.layout); this.setLayout(names[(i + dir + names.length) % names.length] || 'wasd'); return; }
    if (r.kind === 'bind') { r.col = Math.max(0, Math.min(2, r.col + dir)); this.refresh(); return; }
    if (r.kind === 'foot') { const n = this.footButtons().length; r.col = (r.col + dir + n) % n; this.refresh(); return; }
    const d = DEF[r.id];
    if (d.type === 'action') return;
    if (d.type === 'toggle') this.set(d, dir > 0);
    else if (d.type === 'slider') this.set(d, +(this.value(d) + dir * d.step).toFixed(4));
    else {
      const o = this.options(d), cur = d.gfx ? this.value(d) : store.get(d.id), i = o.findIndex(([k]) => k === cur);
      this.set(d, o[Math.max(0, Math.min(o.length - 1, (i < 0 ? 0 : i) + dir))][0]);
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
  setLayout(name) { store.setBindings(layoutBindings(name), name); this.msg(`Layout: ${LAYOUTS[name].label}.`); }

  // ---------------------------------------------------------------- key bindings
  capture(id, slot) {
    const a = ACTION[id]; if (slot === 0 && a.lock) return;
    this.waiting = { id, slot }; this.refresh();
    this.msg(slot === 'pad' ? `Press the controller button for “${a.label}”. ESC cancels.` : `Press the key or mouse button for “${a.label}”. ESC cancels.`);
    Input.captureNext((code) => {
      this.waiting = null;
      if (code === 'Escape') { this.msg('Cancelled.'); this.refresh(); return; }
      if (code === 'Delete') { if (slot === 0) { this.msg('The first key cannot be empty: bind another key to it instead.', true); this.refresh(); } else this.clear(id, slot); return; }
      const old = slot === 'pad' ? store.binds[id].pad : store.binds[id].keys[slot];
      const r = store.bind(id, slot, code);
      if (!r.ok) this.msg(`${keyName(code)}: ${r.reason}.`, true);
      else if (r.swapped) this.msg(`${keyName(code)} was used by “${ACTION[r.swapped].label}”, which now has ${old ? keyName(old) : 'no key there'} instead.`);
      else this.msg(`“${a.label}”: ${keyName(code)}.`);
      this.refresh();
    });
  }
  clear(id, slot) {
    const r = store.bind(id, slot, null);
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
    this.modalEl.classList.remove('hidden');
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
      this.showModal('confirm', `<h4>KEEP THESE DISPLAY SETTINGS?</h4><p>${[...this.pending].map((k) => esc(DEF[k].label)).join(', ')} changed.</p><div class="count">${CONFIRM_S}</div><p>They go back by themselves if you do nothing.</p>`,
        [['keep', 'KEEP'], ['revert', 'REVERT']], (k) => this.endConfirm(k === 'keep'));
      clearInterval(this.confirmT); this.confirmT = setInterval(draw, 200);
    } else this.modalEl.querySelector('p').textContent = `${[...this.pending].map((k) => DEF[k].label).join(', ')} changed.`;
  }
  endConfirm(keep) {
    clearInterval(this.confirmT); const ids = [...(this.pending || [])]; this.pending = null;
    for (const id of ids) if (keep) store.commit(id); else store.revert(id);
    if (this.modal?.kind === 'confirm') this.hideModal();
    this.msg(keep ? 'Display settings kept.' : 'Display settings went back.');
  }
  confirmResetAll() {
    this.showModal('ask', '<h4>RESTORE ALL DEFAULTS?</h4><p>Every setting on every tab, and every key binding, goes back to how the game comes. UNDO CHANGES can still bring your settings back until you leave this screen.</p>',
      [['no', 'CANCEL'], ['yes', 'RESTORE ALL']], (k) => { this.hideModal(); if (k === 'yes') { store.reset(); this.msg('Everything is back to the defaults.'); } });
  }

  // ---------------------------------------------------------------- mouse
  wire() {
    this.root.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      t.blur();
      if (t.dataset.tab) { this.tab = t.dataset.tab; this.render(); return; }
      if (t.dataset.p) { this.pickPreset(t.dataset.p); this.refresh(); return; }
      if (t.dataset.m && this.modal) { const f = this.modal.onPick; f(t.dataset.m); return; }
      if (t.dataset.f) {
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
      const r = this.rows[+inp.closest('.sm-row').dataset.i]; this.dragging = true;
      this.set(DEF[r.id], +inp.value);
    });
    this.list.addEventListener('change', (e) => { this.dragging = false; e.target.blur?.(); });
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
      if (I.menu('left') || I.menu('up')) this.modal.i = (this.modal.i + n - 1) % n;
      if (I.menu('right') || I.menu('down')) this.modal.i = (this.modal.i + 1) % n;
      this.modalEl.querySelectorAll('[data-m]').forEach((b, k) => b.classList.toggle('cur', k === this.modal.i));
      if (I.menu('ok')) this.modal.onPick(this.modal.buttons[this.modal.i][0]);
      else if (I.menu('back')) this.modal.onPick(this.modal.kind === 'confirm' ? 'revert' : 'no');
      return;
    }
    if (this.drop) {
      const D = this.drop, n = D.opts.length;
      if (I.menu('up')) D.i = (D.i + n - 1) % n;
      if (I.menu('down')) D.i = (D.i + 1) % n;
      [...D.box.children].forEach((b, k) => b.classList.toggle('cur', k === D.i));
      D.box.children[D.i]?.scrollIntoView({ block: 'nearest' });
      if (I.menu('ok')) this.pickDrop(D.i);
      else if (I.menu('back')) this.closeDrop();
      return;
    }
    if (I.menu('back')) { this.g.closeSettings(); return; }
    if (I.menu('prev') || I.menu('next')) {
      const i = TABS.findIndex((t) => t.id === this.tab), n = TABS.length;
      this.tab = TABS[(i + (I.menu('next') ? 1 : n - 1)) % n].id; this.render(); return;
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
