// The PERFORMANCE tab's own parts of the settings screen (settingsmenu.js lists the options and handles the keys): the four preset cards, the live
// monitor (frame rate, frame times, CPU and GPU, draw calls, resolution, what the adaptive governor has lowered) and the line about this PC.
// The monitor is worked out only while the tab is on screen (a timer started by the menu); the game keeps one number per frame for it.
import { DEF } from './prefs.js';
import { PRESETS, PRESET_IDS, TIERS, LADDER } from './perfmode.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const optLabel = (id, v) => {
  const d = DEF[id];
  if (id === 'renderScale') return `${v}%`;
  if (id === 'dynTarget') return `${v} FPS`;
  if (typeof v === 'boolean') return v ? 'ON' : 'OFF';
  return String(d.options.find(([k]) => k === v)?.[1] ?? v).replace(/ \(.*$/, '');
};
/** Speed and detail, ranked among the three presets (a comparison between them, not a measurement). */
const RANK = { ultra: [3, 1], balanced: [2, 2], quality: [1, 3] };
export const pips = (n) => `<span class="pips">${[0, 1, 2].map((k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('')}</span>`;

export const PERF_CSS = `
.pf { margin: 14px 0 6px; display: grid; gap: 12px; }
.pf-cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.pf-card { position: relative; display: flex; flex-direction: column; gap: 5px; text-align: left; padding: 11px 12px 10px; cursor: pointer; border-radius: 2px; color: var(--parch);
  background: linear-gradient(180deg, rgba(217,164,65,.07), rgba(0,0,0,.18)); border: 1px solid rgba(217,164,65,.25); transition: border-color .15s, background .15s, transform .15s, box-shadow .15s; }
.pf-card:hover { border-color: var(--gold-hi); transform: translateY(-2px); background: linear-gradient(180deg, rgba(217,164,65,.14), rgba(0,0,0,.2)); }
.pf-card.on { border-color: var(--gold-hi); background: linear-gradient(180deg, rgba(217,164,65,.22), rgba(217,164,65,.05)); box-shadow: 0 0 0 1px rgba(242,193,78,.35), 0 6px 18px rgba(0,0,0,.4); }
.pf-card b { font: 600 13px var(--display); letter-spacing: 2.5px; color: #fff3c8; }
.pf-card em { font: 12px/1.35 var(--type); font-style: normal; color: rgba(240,220,174,.65); }
.pf-card ul { list-style: none; margin: 2px 0 0; padding: 6px 0 0; border-top: 1px solid rgba(217,164,65,.2); display: grid; gap: 2px; }
.pf-card li { font: 500 10px var(--display); letter-spacing: 1.3px; color: rgba(240,220,174,.78); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pf-card .pf-rk { display: flex; justify-content: space-between; gap: 8px; margin-top: 4px; font: 600 9px var(--display); letter-spacing: 1.5px; color: rgba(240,220,174,.5); }
.pips { display: inline-flex; gap: 3px; margin-left: 4px; vertical-align: middle; }
.pips i { width: 7px; height: 7px; border-radius: 50%; border: 1px solid var(--brass-hi); opacity: .55; }
.pips i.on { background: var(--brass-hi); opacity: 1; }
.pf-card .pf-flag { position: absolute; top: 8px; right: 8px; font: 600 9px var(--display); letter-spacing: 1.5px; padding: 1px 5px; border: 1px solid var(--gold-hi); color: var(--gold-hi); border-radius: 2px; opacity: 0; transition: opacity .15s; }
.pf-card.on .pf-flag { opacity: 1; }
.pf-card.rec::after { content: 'RECOMMENDED'; position: absolute; top: -7px; left: 10px; font: 600 8px var(--display); letter-spacing: 1.5px; padding: 1px 6px; background: var(--brass-hi); color: #1b130c; border-radius: 2px; }
.pf-mon { display: grid; grid-template-columns: auto 1fr; gap: 6px 18px; padding: 12px 14px; background: rgba(0,0,0,.22); border: 1px solid rgba(217,164,65,.22); }
.pf-big { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 96px; padding-right: 16px; border-right: 1px solid rgba(217,164,65,.2); }
.pf-big b { font: 600 44px/1 var(--display); letter-spacing: 1px; color: #8fe28f; transition: color .3s; }
.pf-big b.mid { color: #f2c14e; } .pf-big b.bad { color: #ff8a7a; }
.pf-big small { font: 600 10px var(--display); letter-spacing: 3px; color: rgba(240,220,174,.55); margin-top: 4px; }
.pf-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 6px 14px; align-content: start; }
.pf-tile { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.pf-tile small { font: 600 9px var(--display); letter-spacing: 2px; color: rgba(240,220,174,.5); }
.pf-tile span { font: 600 14px var(--display); letter-spacing: 1px; color: #fff3c8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pf-load { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr; gap: 4px; }
.pf-bar { position: relative; height: 6px; background: rgba(240,220,174,.12); border-radius: 3px; overflow: hidden; }
.pf-bar i { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: #8fe28f; transition: width .3s, background .3s; }
.pf-bar i.mid { background: #f2c14e; } .pf-bar i.bad { background: #ff8a7a; }
.pf-loadl { display: flex; justify-content: space-between; font: 600 9px var(--display); letter-spacing: 2px; color: rgba(240,220,174,.5); }
.pf-graph { width: 100%; height: 56px; display: block; background: rgba(0,0,0,.25); border: 1px solid rgba(217,164,65,.15); }
.pf-pc { font: 12.5px/1.5 var(--type); color: rgba(240,220,174,.7); padding: 0 2px; }
.pf-pc b { color: var(--parch); font-weight: 600; }
.pf-low { font: 12.5px/1.5 var(--type); color: #f2c14e; padding: 0 2px; display: none; }
.pf-low.on { display: block; }
.pf-cost { margin-left: auto; padding-left: 10px; font: 10px var(--display); letter-spacing: 2px; color: var(--brass-hi); opacity: .8; white-space: nowrap; }
.pf-cost.c3 { color: #ff9a6a; } .pf-cost.c1 { color: #8fe28f; }
.pf-legend { font: 12px/1.5 var(--type); color: rgba(240,220,174,.5); padding: 10px 10px 4px; }
.sm-row .sm-lab { flex-wrap: nowrap; }
@media (max-width: 1100px) { .pf-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 900px) { .pf-mon { grid-template-columns: 1fr; } .pf-big { flex-direction: row; gap: 12px; border-right: 0; padding: 0; justify-content: flex-start; } .pf-big b { font-size: 34px; } }
@media (max-width: 520px) { .pf-cards { grid-template-columns: 1fr; } }
html.hc .pf-card, html.hc .pf-mon { background: #000; border-color: #fff; }
html.hc .pf-card em, html.hc .pf-card li, html.hc .pf-pc, html.hc .pf-tile small { color: #fff; }
html.calm .pf-card, html.calm .pf-bar i, html.calm .pf-big b { transition: none; }
`;

/** The cards, the monitor and the PC line (once per render of the tab; perfUpdate fills in the numbers). */
export function perfHeader(menu) {
  const pm = menu.g.gfx.pm, rec = pm.suggestion().preset;
  const cards = PRESET_IDS.map((k) => {
    const P = PRESETS[k], s = P.set, [sp, de] = RANK[k];
    const lines = [`RENDER ${optLabel('renderScale', s.renderScale)} · ${optLabel('dynTarget', s.dynTarget)}`, `SHADOWS ${optLabel('shadowQ', s.shadowQ)}${['off', 'low'].includes(s.shadowQ) ? '' : ` · ${optLabel('shadowDist', s.shadowDist)}`}`,
      `AO ${optLabel('aoQ', s.aoQ)} · REFLECTIONS ${optLabel('ssrQ', s.ssrQ)}`, `VIEW ${optLabel('viewDist', s.viewDist)} · TRAFFIC ${optLabel('trafficQ', s.trafficQ)}`];
    return `<button class="pf-card${k === rec ? ' rec' : ''}" data-p="${k}" tabindex="-1" title="${esc(P.tag)}"><span class="pf-flag">ACTIVE</span><b>${P.name}</b><em>${esc(P.tag)}</em>
      <ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul><div class="pf-rk"><div>SPEED ${pips(sp)}</div><div>DETAIL ${pips(de)}</div></div></button>`;
  }).join('');
  const custom = `<button class="pf-card" data-p="custom" tabindex="-1"><span class="pf-flag">ACTIVE</span><b>CUSTOM</b><em>Your own mix. Any option changed below makes the preset CUSTOM; nothing you set is touched.</em>
      <ul><li>EVERY OPTION BELOW IS YOURS</li><li>MANUAL SETTINGS ARE KEPT</li><li>SAVED WITH THE GAME</li></ul></button>`;
  const tile = (k, l) => `<div class="pf-tile"><small>${l}</small><span data-k="${k}">—</span></div>`;
  return `<div class="pf"><div class="pf-cards">${cards}${custom}</div>
    <div class="pf-mon"><div class="pf-big"><b data-k="fps">—</b><small>FPS</small></div>
      <div class="pf-tiles">${tile('avg', 'AVERAGE (5 S)')}${tile('low', '1% LOW')}${tile('ms', 'FRAME TIME')}${tile('cpu', 'CPU · SCRIPT')}${tile('gpu', 'GPU')}${tile('draws', 'DRAW CALLS')}${tile('tris', 'TRIANGLES')}
        ${tile('res', 'RENDER RESOLUTION')}${tile('level', 'GRAPHICS LEVEL')}${tile('mode', 'PRESET')}${tile('adapt', 'ADAPTIVE')}${tile('mem', 'MEMORY')}</div>
      <div class="pf-load"><div class="pf-bar"><i data-k="bar"></i></div><div class="pf-loadl"><span>FRAME TIME AGAINST THE TARGET</span><span data-k="budget">—</span></div>
        <canvas class="pf-graph" width="640" height="56" data-k="graph"></canvas></div></div>
    <div class="pf-low" data-k="lowered"></div>
    <div class="pf-pc" data-k="pc"></div></div>`;
}

const $ = (root, k) => root.querySelector(`[data-k="${k}"]`);
const set = (root, k, v) => { const e = $(root, k); if (e && e.textContent !== v) e.textContent = v; };
const grade = (ms, budget) => (ms <= budget * 1.05 ? '' : ms <= budget * 1.5 ? 'mid' : 'bad');

/** Fills in the monitor's numbers (a few hundred frames of arithmetic, a few times a second, only while the tab is shown). */
export function perfUpdate(root, G) {
  const gfx = G.gfx, pm = gfx.pm, s = pm.stats(), tgt = gfx.targetFps();
  const budget = 1000 / tgt;
  const fps = $(root, 'fps'); fps.textContent = s.fps ? Math.round(s.fps) : '—'; fps.className = s.fps ? grade(s.ms, budget) : '';
  set(root, 'avg', s.session ? `${Math.round(s.fps)} · SESSION ${Math.round(s.session)}` : s.fps ? `${Math.round(s.fps)}` : '—');
  set(root, 'low', s.low1 ? `${Math.round(s.low1)} FPS` : '—');
  set(root, 'ms', s.ms ? `${s.ms.toFixed(1)} MS` : '—');
  set(root, 'cpu', `${s.cpu.toFixed(1)} MS`);
  set(root, 'gpu', s.gpu === null ? (pm.timer ? 'MEASURING…' : 'NOT EXPOSED') : `${s.gpu.toFixed(1)} MS`);
  set(root, 'draws', String(s.calls)); set(root, 'tris', `${(s.tris / 1000).toFixed(0)}K`);
  set(root, 'res', `${s.scale}% · ${s.size[0]}×${s.size[1]}`);
  set(root, 'level', s.level);
  set(root, 'mode', s.mode === 'default' ? 'GAME DEFAULT' : s.mode === 'custom' ? 'CUSTOM' : PRESETS[s.mode].name.replace(' PERFORMANCE', ''));
  set(root, 'adapt', !pm.adaptive ? 'OFF' : s.lowered.length ? `RUNG ${pm.level}/${LADDER.length}` : 'ON · IDLE');
  set(root, 'mem', s.heap === null ? `${s.textures} TEXTURES` : `${Math.round(s.heap)} MB`);
  $(root, 'mem').title = `${s.textures} textures and ${s.geometries} geometries on the graphics card${s.heap === null ? '' : ' · script heap in use'}`;
  const bar = $(root, 'bar'); bar.style.width = `${Math.min(100, (s.ms / budget) * 100)}%`; bar.className = s.ms ? grade(s.ms, budget) : '';
  set(root, 'budget', `${budget.toFixed(1)} MS = ${tgt} FPS`);
  const low = $(root, 'lowered'); low.classList.toggle('on', s.lowered.length > 0);
  const text = s.lowered.length ? `Adaptive quality is holding down: ${s.lowered.join(' · ')}. Your own settings are unchanged; switch it off to put them back.` : '';
  if (low.textContent !== text) low.textContent = text;
  drawGraph($(root, 'graph'), pm.recent(160), budget);
}

function drawGraph(cv, frames, budget) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, top = Math.max(50, budget * 3);
  c.clearRect(0, 0, W, H);
  c.strokeStyle = 'rgba(240,220,174,.18)'; c.lineWidth = 1; c.beginPath();
  for (const ms of [budget, budget * 2]) { const y = H - (ms / top) * H; c.moveTo(0, y); c.lineTo(W, y); }
  c.stroke();
  if (!frames.length) return;
  const w = W / 160;
  for (let i = 0; i < frames.length; i++) {
    const ms = Math.min(top, frames[i]), h = (ms / top) * H, g = grade(ms, budget);
    c.fillStyle = g === 'bad' ? '#ff8a7a' : g === 'mid' ? '#f2c14e' : '#8fe28f';
    c.fillRect(W - (frames.length - i) * w, H - h, Math.max(1, w - 1), h);
  }
}

/** The card the current settings match is marked; the line about this PC is written. */
export function perfCards(root, G, note = '') {
  const pm = G.gfx.pm, mode = pm.current(), info = pm.info, sug = pm.suggestion();
  for (const b of root.querySelectorAll('.pf-card')) b.classList.toggle('on', b.dataset.p === mode || (b.dataset.p === 'custom' && mode === 'custom'));
  const pc = $(root, 'pc'); if (!pc) return;
  const mem = info.memory ? `${info.memory}${info.memory >= 8 ? '+' : ''} GB` : 'memory not reported';
  const html = `<b>THIS PC</b> · ${esc(info.gpu)} · ${info.cores || '?'} threads · ${mem} · screen ${info.screen} · GPU timer ${info.gpuTimer ? 'available' : 'not exposed by the browser'}<br>
    <b>ESTIMATE</b> · ${TIERS[sug.tier]} → ${PRESETS[sug.preset].name}${info.why.length ? ` (${esc(info.why.join(', '))})` : ''}${sug.measured ? ` · measured ${sug.measured.toFixed(1)} ms per frame so far` : ''}${note ? `<br>${esc(note)}` : ''}`;
  if (pc.innerHTML !== html) pc.innerHTML = html;
}
