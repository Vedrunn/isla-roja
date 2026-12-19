// Cheat codes: words typed while playing (no menu, no prompt). Only "poopy" so far.
//   poopy  GOD MODE: every gun in the game, each with a full magazine and 999 spare rounds, and you cannot be hurt (nor can the car you are in) while it lasts.
//          Typing it again turns the invulnerability off (the guns stay).
//   okokok A TANK: an AMX-30 appears 8 m ahead of you and you are at the wheel, its triangular crosshair on the screen; left click fires the 105 mm gun at what the cross is on (tankfire.js).
//   mnmnmn FLYING MODE: you are put at the controls of the nearest helicopter (none are placed in the world now that the airport and the military base are gone: it says so), hovering 30 m above where you stand, rotor
//          up to speed, on the helicopter's normal controls (accelerate/brake fly, steer turns, handbrake climbs, wheelie descends, F lands and gets out). The M of the word
//          opens the city map and the next M closes it; the code shuts it if it ends open.
// The keys are watched on their own (a window listener, after the game's own): a typed word is the last letters pressed, so it works whatever else happens to
// be bound to them (P pauses the game: the first P of the word pauses it and the second one resumes, as it always did; if it is left paused, the code lifts it).
import { WEAPONS } from './combat.js';

const CODES = { poopy: 'god', mnmnmn: 'fly', okokok: 'tank' };
const SPARE = 999;

export class Cheats {
  constructor(G) {
    this.g = G; this.god = false; this.prog = Object.fromEntries(Object.keys(CODES).map((k) => [k, 0])); this.startState = {};
    addEventListener('keydown', (e) => this.key(e));
  }

  key(e) {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target, st = this.g.state;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;   // (typing in a field)
    if (st !== 'play' && st !== 'pause' && st !== 'bigmap') return;   // (bigmap: the M of mnmnmn opens the map)
    const m = /^Key([A-Z])$/.exec(e.code); if (!m) { for (const w in this.prog) this.prog[w] = 0; return; }   // (a key that is not a letter breaks the word)
    const c = m[1].toLowerCase();
    for (const word in CODES) {
      let k = this.prog[word];
      if (c === word[k]) k++; else k = c === word[0] ? 1 : 0;
      if (k === 1) this.startState[word] = st;   // (where the word began: it may have paused the game on the way)
      this.prog[word] = k;
      if (k === word.length) { this.prog[word] = 0; this.run(CODES[word], this.startState[word]); }
    }
  }

  run(code, from) {
    const g = this.g;
    if (code === 'fly') { this.fly(); return; }
    if (code === 'tank') { g.sound?.toggleMute?.(); g.giveTank?.();   // (the three K's of the word each toggled the sound: one more toggle puts it back)
       if (from === 'play' && g.state === 'pause') g.resume?.(); return; }   // (the P of the word paused it)
    if (code === 'god') {
      g.combat.giveAll();
      this.god = !this.god;
      g.hud?.toast?.(this.god ? 'GOD MODE' : 'GOD MODE OFF', this.god ? 'Every gun, max ammo, and nothing can hurt you' : 'You can be hurt again (the guns are yours to keep)');
      g.sound?.ding?.();
    }
    if (from === 'play' && g.state === 'pause') g.resume?.();   // (the P of "poopy" paused it and nothing resumed it)
  }

  /** mnmnmn: into the nearest helicopter, hovering 30 m up (aircraft.js does the flying from there). */
  fly() {
    const g = this.g, A = g.aircraft, p = g.player;
    if (g.state === 'bigmap') { g.setState('play'); g.lockMouse?.(); }   // (the word's M opened the map)
    if (!A || g.dying) return;
    if (A.pilot) { g.hud?.toast?.('FLYING MODE', 'You are already at the controls'); return; }
    if (p.inCar) { g.hud?.toast?.('FLYING MODE', 'Get out of the car first', true); return; }
    let h = null, bd = Infinity;
    for (const m of A.list) if (m.mode !== 'wreck' && m.mode !== 'gone') { const d = Math.hypot(m.x - p.x, m.z - p.z); if (d < bd) { bd = d; h = m; } }
    if (!h) { g.hud?.toast?.('FLYING MODE', 'No helicopter is left to fly', true); return; }
    h.x = p.x; h.z = p.z; h.heading = p.heading || 0; h.vx = h.vy = h.vz = 0; h.pitch = h.roll = 0; h.yawRate = 0; h.rpm = 1; h.hp = Math.max(h.hp, 100);
    h.y = A.floor(h) + 30;
    A.board(h); h.rpm = 1;
    g.sound?.ding?.();
  }

  /** Every frame in play: while God Mode is on, health, the car's and the ammunition are kept full. */
  update() {
    if (!this.god) return;
    const g = this.g, c = g.combat;
    if (c.health > 0) c.health = 100;
    const car = g.player.inCar; if (car && car.health > 0) car.health = 100;
    for (const [i, w] of WEAPONS.entries()) if (i && w.clip && c.owned.has(w.id) && c.ammo[i].spare < SPARE) c.ammo[i].spare = SPARE;
  }
}

export { SPARE };
