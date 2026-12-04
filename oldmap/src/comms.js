// Comms: everything people say in Isla Roja.
//
//   · a typewriter banner at the bottom of the screen, styled like a page of a spy dossier (speaker tag, CONFIDENTIAL stamp), that
//     types its line out one letter at a time with a soft key click and goes away by itself;
//   · police scanner callouts when the heat rises (they name the district and the vehicle), mission radio (start, steps, warnings,
//     endings), reactions when Calvin turns on the people who trust him, and the $6,500 passage milestone;
//   · barks: short shouts that float above officers and pedestrians in the world;
//   · the voices themselves (radio.js: the browser's real text-to-speech voices, one per speaker, with a radio squelch; morse beeps for
//     encrypted lines; recorded clips through a 1970s radio filter when a line has a `clip`).
//
// What people say is in lines.js. Keys: J subtitles on/off, V voice volume (OFF · LOW · MEDIUM · HIGH), K mutes everything as before.
import * as THREE from 'three';
import { Voice, STEPS, timeline } from './radio.js';
import { SPEAKERS, SCANNER, MISSIONS as MISSION_LINES, GENERIC, BARKS } from './lines.js';
import { PASSAGE } from './missions.js';
import { ground } from './ground.js';
import { clamp, dist } from './util.js';
import { store } from './prefs.js';

const MAX_QUEUE = 5, MAX_BARKS = 3;

const CSS = `
#comms { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); width: min(620px, max(260px, calc(100vw - 340px))); zoom: var(--ui, 1);
  z-index: 60; pointer-events: none; background: rgba(233,220,185,.97); color: var(--ink); border-left: 8px solid var(--c, var(--red));
  box-shadow: 4px 4px 0 rgba(0,0,0,.45); padding: 6px 16px 9px 12px; font-family: var(--type); transition: opacity .3s, transform .3s; }
#comms.off { opacity: 0; transform: translateX(-50%) translateY(10px); visibility: hidden; transition: opacity .3s, transform .3s, visibility 0s .3s; }
#comms .cm-head { display: flex; align-items: center; gap: 10px; margin-bottom: 3px; }
#comms .cm-tag { background: var(--ink); color: var(--c, var(--cream)); font: 600 12px var(--display); letter-spacing: 3px; padding: 1px 8px 0; }
#comms .cm-chan { font: 10px var(--type); letter-spacing: 1px; opacity: .55; }
#comms .cm-chan::before { content: '●'; color: var(--red); margin-right: 5px; animation: blink 1s steps(2) infinite; }
#comms .cm-stamp { position: absolute; right: 10px; top: 5px; font: 700 10px var(--display); letter-spacing: 4px; color: var(--red); border: 2px solid var(--red); padding: 0 5px 0 8px;
  opacity: .5; transform: rotate(3deg); font-style: normal; }
#comms .cm-txt { font-size: 15px; line-height: 1.32; min-height: 2.64em; }
#comms .cm-caret { opacity: .8; animation: blink .6s steps(2) infinite; margin-left: 1px; }
#comms.done .cm-caret { display: none; }
#comms.morse .cm-tag::after { content: ' · · —'; opacity: .7; }
#barks { position: fixed; inset: 0; z-index: 40; pointer-events: none; overflow: hidden; }
.bark { position: absolute; left: 0; top: 0; white-space: nowrap; font: 700 15px var(--display); letter-spacing: 1px; color: var(--c, var(--cream)); background: rgba(28,26,22,.78);
  border: 1px solid var(--c, var(--cream)); padding: 0 8px; will-change: transform, opacity; }
`;

const title = (s) => String(s || '').toLowerCase().replace(/(^|[\s'-])([a-zñáéíóú])/g, (m, a, b) => a + b.toUpperCase());

export class Comms {
  constructor(G, camera) {
    this.g = G; this.camera = camera; this.voice = new Voice(G.sound);
    this.subs = store.get('subtitles');
    this.queue = []; this.cur = null; this.gap = 0; this.token = 0;
    this.cool = new Map(); this.lastPick = new WeakMap(); this.barks = []; this.barkCool = {};
    this.prev = { level: 0, searching: false, mission: null, step: -1, susp: 0, warned: {} };

    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.el = document.createElement('div'); this.el.id = 'comms'; this.el.className = 'off';
    this.el.innerHTML = '<div class="cm-head"><b class="cm-tag"></b><span class="cm-chan"></span></div><i class="cm-stamp">CONFIDENTIAL</i><div class="cm-txt"><span class="cm-typed"></span><span class="cm-caret">▌</span></div>';
    this.q = { tag: this.el.querySelector('.cm-tag'), chan: this.el.querySelector('.cm-chan'), typed: this.el.querySelector('.cm-typed') };
    this.layer = Object.assign(document.createElement('div'), { id: 'barks' });
    document.body.append(this.el, this.layer);
    this.v3 = new THREE.Vector3();
  }

  // ---------------------------------------------------------------- saying things
  /** What the player is in, for the {district}, {vehicle} and {a_vehicle} of a line. */
  vars() {
    const g = this.g, car = g.player.inCar, d = title(g.hud.districtName) || 'the city', v = car ? String(car.spec.label || 'car').toLowerCase() : 'car';
    return { district: d, vehicle: v, a_vehicle: `${/^[aeiou]/.test(v) ? 'an' : 'a'} ${v}` };
  }
  /** Pick one of the alternatives in a list (it may be a single line): fits the situation, is not the one before. */
  pick(list) {
    if (!list) return null;
    if (!Array.isArray(list)) return list;
    const car = !!this.g.player.inCar, ok = list.filter((l) => !l.when || (l.when === 'car') === car);
    if (!ok.length) return null;
    const last = this.lastPick.get(list); let i = (Math.random() * ok.length) | 0;
    if (ok.length > 1 && ok[i] === last) i = (i + 1) % ok.length;
    this.lastPick.set(list, ok[i]); return ok[i];
  }
  /**
   * Put a line (or a list of alternatives) in the queue. priority: 1 normal, 2 urgent (cuts in on what is playing).
   * key + cooldown: do not say this kind of thing again for `cooldown` seconds. all: say every line of a list, in order.
   */
  say(list, { priority = 1, key = '', cooldown = 0, all = false, group = '' } = {}) {
    const lines = all ? list : [this.pick(list)];
    if (!lines || !lines[0]) return false;
    if (key && (this.cool.get(key) || 0) > 0) return false;
    if (key && cooldown) this.cool.set(key, cooldown);
    if (group) this.queue = this.queue.filter((i) => i.group !== group); // a newer call of the same kind makes the waiting ones stale
    const v = this.vars();
    for (const line of lines) {
      const text = line.text.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
      this.queue.push({ line, text, priority, group });
    }
    this.queue.sort((a, b) => b.priority - a.priority); // stable: urgent first, otherwise in the order they were said
    while (this.queue.length > MAX_QUEUE) this.queue.pop();
    return true;
  }

  stop() {
    this.token++; this.queue.length = 0; this.cur = null; this.voice.cancel?.(); this.el.classList.add('off');
    for (const b of this.barks) b.el.remove();
    this.barks.length = 0;
  }

  start(item) {
    const { line, text } = item, sp = SPEAKERS[line.who] || SPEAKERS.HANDLER, token = ++this.token;
    this.cur = { ...item, sp, token, t: 0, shown: 0, times: null, duration: 0, phase: 'wait', hold: 0 };
    this.q.tag.textContent = `[${line.who}]`; this.q.chan.textContent = line.mode === 'morse' ? 'ENCRYPTED · MORSE' : sp.kind === 'radio' ? 'RADIO · 1970' : 'STREET';
    this.el.style.setProperty('--c', sp.color);
    this.el.classList.toggle('morse', line.mode === 'morse'); this.el.classList.remove('done');
    this.q.typed.textContent = '';
    const go = (clipLen) => {
      if (token !== this.token || !this.cur) return;
      const c = this.cur, tl = timeline(text, sp.cps);
      if (clipLen > 0) { const k = clipLen / tl.duration; tl.times = tl.times.map((t) => t * k); tl.duration = clipLen; } // a recording sets the pace
      c.times = tl.times; c.duration = tl.duration; c.phase = 'type';
      c.hold = line.hold ?? clamp(1.5 + text.length * 0.03, 2.3, 5.5);
      if (line.mode === 'morse') c.audio = this.voice.morse(text);
      else if (clipLen > 0) { c.speaking = true; this.voice.clip(line.clip).then((len) => { c.speaking = false; if (!len) this.voice.talk(text, sp); }); setTimeout(() => { c.speaking = false; }, clipLen * 1000 + 300); }
      else { // the real voice; the subtitle stays up until it has finished speaking
        c.speaking = this.voice.talk(text, { ...sp, onend: () => { c.speaking = false; } });
      }
    };
    if (line.clip && this.voice.on && this.voice.ctx) this.voice.preload(line.clip).then(go); else go(0);
  }

  // ---------------------------------------------------------------- the world: barks
  /** A shout above `ent` (anything with x and z): 'spot', 'cover', 'soldier', 'flee' or 'hit'. */
  bark(kind, ent) {
    if (ent?.soldier && kind === 'spot') kind = 'soldier';
    const def = BARKS[kind]; if (!def || !ent || this.g.state !== 'play') return;
    if ((this.barkCool[kind] || 0) > 0 || this.barks.length >= MAX_BARKS) return;
    if (!this.subs && !this.voice.on) return;
    const P = this.g.playerPos(), d = dist(P.x, P.z, ent.x, ent.z); if (d > 48) return;
    this.barkCool[kind] = kind === 'flee' ? 1.4 : 2.4;
    const sp = SPEAKERS[def.who], text = this.pick(def.lines.map((t) => ({ text: t }))).text;
    if (this.subs) {
      const el = Object.assign(document.createElement('div'), { className: 'bark', textContent: text });
      el.style.setProperty('--c', sp.color); el.style.opacity = '0'; this.layer.append(el);
      this.barks.push({ el, ent, t: 0, life: 1.9 + text.length * 0.03 });
    }
    this.voice.talk(text, { ...sp, pitch: sp.pitch * (0.9 + Math.random() * 0.25), gain: clamp(1.1 - d / 55, 0.15, 1) });
  }

  // ---------------------------------------------------------------- events from the game
  /** An operation has ended (called from main.js with the result). */
  missionEnded(m, win, reason) {
    const mine = m && MISSION_LINES[m.title];
    if (win) {
      this.say(mine?.win, { priority: 2 });
      const now = this.g.save.pesos, before = now - (m?.reward || 0);
      if (now >= PASSAGE && before < PASSAGE) this.say(GENERIC.passage, { all: true, priority: 2 });
      else if (now >= PASSAGE / 2 && before < PASSAGE / 2) this.say(GENERIC.halfway, { priority: 1 });
    } else this.say(mine?.fail?.[reason] || GENERIC.fail[reason], { priority: 2 });
  }
  /** Calvin killed somebody (called by Wanted.kill): in the middle of an operation that is a betrayal of the people he works with. */
  betray(who) {
    if (!this.g.missions.active || who === 'soldier') return;
    this.say(GENERIC.betray, { priority: 2, key: 'betray', cooldown: 45 });
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    const g = this.g, st = g.state, I = g.input;
    if (st === 'title' || st === 'pause') { if (this.cur || this.queue.length || this.barks.length) this.stop(); this.syncPrev(); return; }
    if (st === 'play') this.keys(I);
    if (this.voice.speaking && !this.voice.audible) this.voice.cancel(); // K was pressed (or the voice turned off) while somebody was talking
    for (const [k, v] of this.cool) { if (v - dt <= 0) this.cool.delete(k); else this.cool.set(k, v - dt); }
    for (const k in this.barkCool) this.barkCool[k] -= dt;
    if (st === 'play') this.watch(dt);
    this.run(dt);
    this.moveBarks(dt);
    this.el.classList.toggle('off', !(this.subs && this.cur && this.cur.phase !== 'wait' && this.cur.phase !== 'fade'));
  }

  /** Subtitles on or off (prefs 'subtitles': the settings screen, or J). */
  setSubs(on) {
    this.subs = !!on;
    if (!this.subs) { for (const b of this.barks) b.el.remove(); this.barks.length = 0; }
  }

  /** J and V (or whatever they are bound to): through the settings, so that the choice is kept and the settings screen shows it. */
  keys(I) {
    const g = this.g;
    if (I.hit('subtitles')) { store.set('subtitles', !this.subs); g.hud.toast(this.subs ? 'SUBTITLES ON' : 'SUBTITLES OFF', '', false, true); }
    if (I.hit('voice')) {
      const s = (this.voice.step + 1) % STEPS.length; store.set('volDialogue', [0, 40, 75, 100][s]);
      g.hud.toast(`VOICE · ${STEPS[s]}`, s ? 'subtitles and mute in the settings' : 'subtitles only', false, true);
    }
  }

  syncPrev() { const g = this.g, p = this.prev; p.level = g.wanted?.level || 0; p.searching = false; p.mission = g.missions?.active || null; p.step = g.missions?.i ?? -1; p.susp = g.susp?.value || 0; }

  /** Watch the heat and the operation, and say what is worth saying. */
  watch() {
    const g = this.g, w = g.wanted, p = this.prev, M = g.missions, act = M.active;
    // ---- the police scanner
    const level = w.level, searching = level > 0 && w.unseen > 2;
    if (level > p.level) {
      const set = [null, SCANNER.noticed, SCANNER.chase, SCANNER.heli, SCANNER.army, SCANNER.war][level];
      this.say(set, { priority: 2, key: `scanner${level}`, cooldown: 12, group: 'scanner' });
    } else if (level === 0 && p.level > 0) this.say(SCANNER.calm, { key: 'calm', cooldown: 20, group: 'scanner' });
    else if (searching && !p.searching && level < 4) this.say(SCANNER.searching, { key: 'searching', cooldown: 25, group: 'scanner' });
    p.level = level; p.searching = searching;
    // ---- the operation
    if (act !== p.mission) {
      p.mission = act; p.step = -1; p.warned = {}; p.level = 0; p.susp = g.susp.value;
      if (act) this.say(MISSION_LINES[act.title]?.start, { all: true, priority: 2 });
    }
    if (act) {
      const mine = MISSION_LINES[act.title];
      if (M.i !== p.step) { p.step = M.i; this.say(mine?.steps?.[M.i], { priority: 1 }); }
      const s = g.susp.value;
      if (s >= 25 && p.susp < 25) this.say(mine?.warn || GENERIC.suspicion, { key: 'warn', cooldown: 30 });
      if (s >= 60 && p.susp < 60) this.say(GENERIC.alarm, { priority: 2, key: 'alarm', cooldown: 30 });
      p.susp = s;
      if (M.timer !== null && M.timer !== undefined && M.timer < 30 && M.timer > 0 && !p.warned.time) { p.warned.time = true; this.say(GENERIC.time, { priority: 2 }); }
      if (M.cargo !== null && M.cargo !== undefined && M.cargo < 40 && !p.warned.cargo) { p.warned.cargo = true; this.say(GENERIC.cargo, { priority: 1 }); }
    }
  }

  /** Type the current line, hold it, fade it, start the next. */
  run(dt) {
    let c = this.cur;
    if (!c) {
      this.gap -= dt;
      if (this.queue.length && this.gap <= 0) this.start(this.queue.shift());
      return;
    }
    if (c.phase === 'wait') return; // a recording is loading
    if (c.phase === 'type') {
      c.t += dt;
      const n = c.times.findIndex((t) => t > c.t), upto = n < 0 ? c.times.length : n;
      if (upto !== c.shown) {
        const letter = c.text[upto - 1]; c.shown = upto;
        this.q.typed.textContent = c.text.slice(0, upto);
        if (letter && letter !== ' ') this.voice.click(c.speaking ? 0.5 : 1);
      }
      if (c.t >= c.duration) { c.phase = 'hold'; c.t = 0; this.el.classList.add('done'); }
    } else if (c.phase === 'hold') {
      c.t += dt;
      const urgent = this.queue.length && this.queue[0].priority > c.priority; // something more important is waiting
      if (c.speaking && !urgent) { c.waited = (c.waited || 0) + dt; if (c.waited < 12) { c.t = 0; return; } } // still talking: the subtitle stays
      if (c.t >= (urgent ? 0.4 : c.hold)) { c.phase = 'fade'; c.t = 0; }
    } else if (c.phase === 'fade') {
      c.t += dt;
      if (c.t >= 0.3) { this.cur = null; this.gap = 0.25; }
    }
    // a more urgent line cuts in at once while another is still being typed
    if (this.cur && this.cur.phase === 'type' && this.queue.length && this.queue[0].priority > this.cur.priority) { this.voice.cancel?.(); this.cur = null; this.token++; this.gap = 0; }
  }

  moveBarks(dt) {
    const cam = this.camera, v = this.v3;
    for (let i = this.barks.length - 1; i >= 0; i--) {
      const b = this.barks[i]; b.t += dt;
      if (b.t >= b.life) { b.el.remove(); this.barks.splice(i, 1); continue; }
      v.set(b.ent.x, ground.y(b.ent.x, b.ent.z) + 2.35, b.ent.z).project(cam);
      const rise = Math.min(1, b.t / b.life) * 22, a = clamp(Math.min(b.t / 0.12, (b.life - b.t) / 0.4), 0, 1);
      if (v.z > 1 || v.z < -1) { b.el.style.opacity = '0'; continue; }
      b.el.style.opacity = String(a);
      b.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight - rise}px) translate(-50%, -100%)`;
    }
  }
}
