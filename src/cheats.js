// Cheat codes: words typed while playing (no menu, no prompt). Only "poopy" so far.
//   poopy  GOD MODE: every gun in the game, each with a full magazine and 999 spare rounds, and you cannot be hurt (nor can the car you are in) while it lasts.
//          Typing it again turns the invulnerability off (the guns stay).
// The keys are watched on their own (a window listener, after the game's own): a typed word is the last letters pressed, so it works whatever else happens to
// be bound to them (P pauses the game: the first P of the word pauses it and the second one resumes, as it always did; if it is left paused, the code lifts it).
import { WEAPONS } from './combat.js';

const CODES = { poopy: 'god' };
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
    if (st !== 'play' && st !== 'pause') return;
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
    if (code === 'god') {
      g.combat.giveAll();
      this.god = !this.god;
      g.hud?.toast?.(this.god ? 'GOD MODE' : 'GOD MODE OFF', this.god ? 'Every gun, max ammo, and nothing can hurt you' : 'You can be hurt again (the guns are yours to keep)');
      g.sound?.ding?.();
    }
    if (from === 'play' && g.state === 'pause') g.resume?.();   // (the P of "poopy" paused it and nothing resumed it)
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
