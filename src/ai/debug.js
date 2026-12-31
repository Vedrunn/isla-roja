// What the AI is thinking: F9 while playing. A map of the streets round the player with every driver's way, what he waits for and in what mood he is, the people, the junctions and who goes first,
// the police and their jobs, what has just happened, and the last things anybody decided. In the console: G.aiw.log, G.aiw.counts.
const COLOR = { drive: '#7fd1ff', evade: '#ff4d4d', swerve: '#ff9e80', shaken: '#ffb347', aside: '#c9a0ff', chase: '#4d7dff', walk: '#b8e986', wait: '#ffe066', cross: '#ffffff', flee: '#ff7043', cower: '#ff1744', dodge: '#ff00aa', look: '#00e5ff', chat: '#9ccc65', stand: '#8d9a80' };
const SIZE = 460, M = 95;          // (pixels, and metres from the middle to the edge)

export class AIDebug {
  constructor(g) { this.g = g; this.on = false; this.t = 0; addEventListener('keydown', (e) => { if (e.code === 'F9' && !e.repeat) { e.preventDefault(); this.toggle(); } }); }
  toggle(on = !this.on) {
    this.on = on; this.g.aiw.debug = on ? this : null; if (!on) { this.el?.remove(); this.el = null; return; }
    const d = (this.el = document.createElement('div')); d.style.cssText = `position:fixed;right:12px;top:90px;z-index:60;width:${SIZE}px;pointer-events:none;background:rgba(8,12,16,.82);color:#dfe7ea;font:11px/1.35 ui-monospace,Consolas,monospace;border-radius:6px;overflow:hidden`;
    const c = (this.canvas = document.createElement('canvas')); c.width = c.height = SIZE; this.text = document.createElement('div'); this.text.style.cssText = 'padding:6px 8px;white-space:pre;max-height:180px;overflow:hidden'; d.append(c, this.text); document.body.append(d);
  }
  update(dt) {
    if (!this.on || (this.t -= dt) > 0) return; this.t = 0.1; const G = this.g, w = G.aiw, x = this.canvas.getContext('2d'), k = SIZE / 2 / M, X = (v) => SIZE / 2 + (v - w.px) * k, Z = (v) => SIZE / 2 + (v - w.pz) * k, near = (o, r = M * 1.1) => Math.abs(o.x - w.px) < r && Math.abs(o.z - w.pz) < r;
    x.clearRect(0, 0, SIZE, SIZE); x.font = '9px ui-monospace,Consolas,monospace';
    const line = (L, a, b) => { x.beginPath(); for (let i = Math.max(0, a); i < Math.min(L.n, b); i++) x[i === Math.max(0, a) ? 'moveTo' : 'lineTo'](X(L.x[i]), Z(L.z[i])); x.stroke(); };
    for (const r of w.net.roads) { const m = r.mid, i = m.n >> 1; if (Math.min(Math.hypot(m.x[0] - w.px, m.z[0] - w.pz), Math.hypot(m.x[i] - w.px, m.z[i] - w.pz)) > M * 1.6) continue; if (r.i < r.twin.i) { x.strokeStyle = w.net.isBlocked(r) ? '#7a2b2b' : '#2b343b'; x.lineWidth = r.w * k; line(m, 0, m.n); } }
    x.lineWidth = 1; for (const c of w.net.crossings) if (near(c)) { x.strokeStyle = c.zebra ? '#cfd8dc' : '#56626a'; x.beginPath(); x.moveTo(X(c.a[0]), Z(c.a[1])); x.lineTo(X(c.b[0]), Z(c.b[1])); x.stroke(); }
    for (const c of G.cars) {
      if (!near(c)) continue; const d = c.driver, ai = d && d !== 'player' ? d : null, fx = Math.sin(c.heading), fz = Math.cos(c.heading), l = c.spec.len / 2, h = c.spec.wid / 2; x.fillStyle = d === 'player' ? '#ffd23a' : !d ? '#5a5f63' : c.siren ? '#4d7dff' : COLOR[ai.mode] || '#fff';
      x.beginPath(); for (const [a, b] of [[l, h], [l, -h], [-l, -h], [-l, h]]) x.lineTo(X(c.x + fx * a - fz * b), Z(c.z + fz * a + fx * b)); x.fill(); if (!ai) continue;
      x.strokeStyle = x.fillStyle; x.globalAlpha = 0.55; ai.segs.forEach((g, i) => line(g.line, i ? Math.floor((g.a / g.line.len) * g.line.n) : ai.i, i > 2 ? 6 : g.line.n)); if (ai.chase) { x.beginPath(); x.moveTo(X(c.x), Z(c.z)); x.lineTo(X(ai.chase.x), Z(ai.chase.z)); x.stroke(); } x.globalAlpha = 1;
      x.fillText(`${ai.id} ${ai.mode === 'drive' ? '' : `${ai.mode} `}${ai.hold || ''}${ai.pass ? (ai.pass.inside ? ' IN' : ai.pass.go ? ' go' : ' ·') : ''} ${(c.vF * 3.6).toFixed(0)}`, X(c.x) + 7, Z(c.z) - 5);
    }
    for (const p of w.peds) if (near(p)) { x.fillStyle = p.down ? '#900' : COLOR[p.mode] || '#4d7dff'; x.fillRect(X(p.x) - 1.5, Z(p.z) - 1.5, 3, 3); }
    for (const e of w.events) if (near(e, M * 1.5)) { x.strokeStyle = '#ff5252'; x.beginPath(); x.arc(X(e.x), Z(e.z), 4 + (w.time - e.t) * 6, 0, 7); x.stroke(); x.fillStyle = '#ff8a80'; x.fillText(e.type, X(e.x) + 6, Z(e.z)); }
    for (const u of G.police.cops) if (u.cut) { x.strokeStyle = '#4d7dff'; x.strokeRect(X(u.cut.x) - 6, Z(u.cut.z) - 6, 12, 12); }
    if (w.playerOnFoot) { x.fillStyle = '#ffd23a'; x.beginPath(); x.arc(SIZE / 2, SIZE / 2, 3, 0, 7); x.fill(); }
    const cops = G.police.cops.map((u) => `${u.driver.id}:${u.state}${u.role ? `/${u.role}${u.rank ?? ''}` : ''}${u.task ? '/accident' : ''}${u.cut ? `/junction ${u.cut.j.i}` : ''}`).join('  ');
    const O = G.combat.officers, foot = O.list.some((o) => o.mode === 'chase' || o.mode === 'search') ? `officers ${O.list.filter((o) => o.mode !== 'down').map((o) => O.ai.say(o)).join(' · ')}  |  ${O.ai.fight ? `FIGHT (${O.ai.fight})` : O.ai.told < 0 ? 'not warned' : `warned ${O.ai.told.toFixed(1)} s ago${G.wanted.yielding ? ', he yields' : ''}`}  |  ${G.wanted.lethal ? 'may shoot' : 'only arrest'}\n` : '';
    this.text.textContent = `${G.ais.length} drivers  ${G.peds.list.length} people  ${w.events.length} events  |  police ${cops || '-'}\n${foot}${Object.entries(w.counts).map(([a, b]) => `${a} ${b}`).join('  ')}\n${w.log.slice(-8).join('\n')}`;
  }
}
