// Deaths and crashes under the frame times of a real machine (uneven, with hitches and with two frames at once), which even test steps never show. On a freshly loaded page:
//   const R = await (await import('/tests/rough-frames.js')).boot(); await R.all()
import { boot as bootCrash } from './crash-game.js';
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
/** Kinds of frame times, in seconds. */
export const TIMES = {
  uneven: () => 0.004 + Math.random() * 0.03, hitches: () => (Math.random() < 0.06 ? 0.05 : Math.random() < 0.1 ? 0.0001 : 0.0166), slow: () => 0.03 + Math.random() * 0.02, fast: () => (Math.random() < 0.04 ? 0.00002 : 0.0069), growing: ((t) => () => (t = t > 0.05 ? 0.005 : t * 1.25))(0.005),
};
export async function boot() {
  const C = window.C?.G ? window.C : await bootCrash(), G = C.G, R = { C }, fin = (...a) => a.every(Number.isFinite), mid = C.road.l * 0.5;
  /** What has gone bad, or ''. */
  R.bad = () => {
    const p = G.player, h = p.human, cam = G.gfx.camera, out = []; if (!fin(...cam.position, ...cam.quaternion, cam.fov)) out.push('camera'); if (!fin(p.x, p.z, p.y, p.heading, p.speed)) out.push('player'); if (!fin(...h.group.position, ...h.group.quaternion) || !h.list.every((b) => fin(...b.position, ...b.quaternion))) out.push('figure');
    if (!fin(...Object.values(h.w))) out.push('gait'); for (const c of G.cars) if (!fin(c.x, c.z, c.vx, c.vz, c.yaw, c.heading, c.health, ...c.group.position, ...c.group.quaternion)) out.push(`car ${c.model}`); for (const b of G.bodies.list || []) if (b.mesh && !fin(...b.mesh.position, ...b.mesh.quaternion)) out.push('loose part'); return [...new Set(out)].join(' ');
  };
  const CASES = {
    'struck at 30': () => { C.car('sedan', mid - 12, 0.2, 0, 30); }, 'struck at 14': () => { C.car('jeep', mid - 7, 0.2, 0, 14); },
    'wall at 36': () => { C.wall(mid + 12); C.drive(C.car('sedan', mid - 6, 0, 0, 36), 36); }, 'head-on at 28': () => { C.car('volga', mid + 18, 0, Math.PI, 22, true); C.drive(C.car('muscle', mid - 12, 0, 0, 28), 28); },
  };
  /** One case under one kind of frame times: until he is up again or has died and woken up in the hospital. */
  R.one = async (name, kind) => {
    C.empty(); G.setState('play'); G.mends = 0; CASES[name](); G.player.sync(); const next = TIMES[kind], x0 = G.playerPos().x, z0 = G.playerPos().z; let bad = '', worst = 0, far = 0, t = 0, died = false, ms = 0, n = 0;
    while (t < 12 && G.state === 'play') { const dt = next(), a = performance.now(); G.advance(1, dt); const q = performance.now() - a; if (t > 0.3) { worst = Math.max(worst, q); ms += q; n++; } t += dt; bad ||= R.bad(); const P = G.playerPos(); far = Math.max(far, Math.hypot(P.x - x0, P.z - z0)); if (n % 40 === 0) await breathe(); if (worst > 1500) break; }
    if (G.state === 'result') { died = true; for (let i = 0; i < 6 && G.state === 'result'; i++) for (const e of ['keydown', 'keyup']) { dispatchEvent(new KeyboardEvent(e, { code: 'Enter', key: 'Enter' })); G.advance(1); } G.advance(40); bad ||= R.bad() && `after: ${R.bad()}`; const p = G.player, h = p.human.list[0].getWorldPosition(p.human.group.position.clone()); if (!p.mesh.visible || !p.human.mesh.visible || !p.human.mesh.material.visible || Math.hypot(h.x - p.x, h.z - p.z) > 0.6 || p.human.level !== 0) bad ||= 'not to be seen after waking up'; }
    return { name, kind, ok: !bad && worst < 120 && !G.mends && far < 160, text: `${name}, ${kind}: ${died ? 'died, woke up' : `lives (${G.combat.health.toFixed(0)} hp)`}, ${(ms / n).toFixed(1)} ms a frame, worst ${worst.toFixed(0)}, went ${far.toFixed(0)} m${bad ? `, BAD: ${bad}` : ''}${G.mends ? `, mended ${G.mends}×` : ''}` };
  };
  R.all = async (names = Object.keys(CASES), kinds = Object.keys(TIMES)) => { R.out = []; for (const n of names) for (const k of kinds) { R.out.push(await R.one(n, k)); await breathe(); } R.done = true; return R.out.map((r) => `${r.ok ? 'ok  ' : 'FAIL'} ${r.text}`).join('\n') + (C.T.errors.length ? `\nerrors: ${[...new Set(C.T.errors)].slice(0, 5).join(' ; ')}` : ''); };
  return (window.R = R);
}
/** With the picture drawn: what a crash, a death, a wreck and a broken hydrant make the graphics card fetch or build in the middle of the game (it should be nothing). */
export async function stalls(C) {
  const G = C.G, inf = G.renderer.info, gl = G.renderer.getContext(), mid = C.road.l * 0.5, off = G.gfx.render, out = [];
  const shot = (name, quiet) => { delete G.gfx.render; const old = new Set(inf.programs.map((p) => p.id)), tex = inf.memory.textures, a = performance.now(); G.advance(1); gl.finish(); const ms = performance.now() - a, made = inf.programs.filter((p) => !old.has(p.id)).map((p) => `${p.name || '?'}: …${p.cacheKey.slice(-0).split(',').filter((s) => /[a-z-]{6}/i.test(s)).pop()?.slice(-50)}`); G.gfx.render = off; if (!quiet && (made.length || ms > 150)) out.push(`${name}: ${ms.toFixed(0)} ms, ${inf.memory.textures - tex} textures, built ${made.length ? made.join(' + ') : 'nothing'}`); };
  const film = async (name, set, n = 26, every = 5) => { C.empty(); set(); G.advance(1); shot('', true); shot('', true); for (let i = 0; i < n && G.state === 'play'; i++) { G.advance(every); shot(`${name} at ${((i * (every + 1)) / 60).toFixed(1)} s`); await breathe(); } out.push(`${name}: done`); };
  await film('a drive', () => C.drive(C.car('sedan', mid - 20, 0, 0, 10), 10), 6);
  await film('wall at 34', () => { C.wall(mid + 12); C.drive(C.car('sedan', mid - 6, 0, 0, 34), 34); }); await film('struck at 26', () => C.car('volga', mid - 10, 0.2, 0, 26));
  await film('hydrant', () => { G.props.mend(); G.props.put('hydrant', ...C.at(mid + 6, 0), 0, 0, true); C.drive(C.car('muscle', mid - 6, 0, 0, 18), 18); }); await film('crate', () => { G.props.mend(); G.props.put('crate', ...C.at(mid + 6, 0), 0, 0, true); C.drive(C.car('jeep', mid - 6, 0, 0, 14), 14); });
  await film('blown up', () => { const c = C.drive(C.car('coupe', mid, 0, 0, 0), 0); c.health = 0; }, 60, 14); return out.join('\n');
}
