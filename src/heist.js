// The rules of the bank robbery, with nothing of the game in them (tests/heist.test.mjs): what is known, what is open, what is in the bag, when
// the alarm goes. bank.js puts it into the city. The money is the player's only once he has shaken off the police and got home with it.
export const RULES = {
  OPEN: 8, SHUT: 18,          // banking hours: a hold-up by day, a quiet job by night
  SACKS: 4, STACKS: 3, BOXES: 3,
  SACK: 2500, STACK: 800, BOX: [150, 900],             // what each is worth ($): the deposit boxes hold what they hold
  HOLD: { combo: 2.5, desk: 3.5, wheel: 4.5, sack: 1.8, stack: 1.5, box: 2.6 },   // how long the use key is held (s)
  SLOW: 0.11,                 // each sack on his back takes this much off his speed
  DRAWN: 40,                  // by day, a gun drawn in the bank: so long until somebody reaches the alarm (s)
  TRESPASS: 3, SEEN: 2.5,     // behind the counter by day, or seen there (or with a gun) by the night guard: so long to get out of it
  RESTOCK: 900,               // the vault is filled again so long after it was first touched (s)
};

export const isDay = (hour) => hour >= RULES.OPEN && hour < RULES.SHUT;

export class Heist {
  constructor(rnd = Math.random) { this.rnd = rnd; this.bag = 0; this.sacks = 0; this.restock(); }

  /** The bank as it is on any morning (what he carries stays with him). */
  restock() {
    this.combo = false; this.open = false; this.alarm = false; this.taken = new Set(); this.clock = null;
    this.drawn = 0; this.warn = 0;
    const [lo, hi] = RULES.BOX;
    this.boxes = Array.from({ length: RULES.BOXES }, () => Math.round((lo + this.rnd() * (hi - lo)) / 10) * 10);
  }

  touched() { this.clock ??= 0; }
  learn() { this.combo = true; this.touched(); }
  /** The vault swings open: it is wired to the loudest alarm there is (bank.js: five stars). */
  openVault() { if (!this.combo || this.open) return false; this.open = true; this.trip(); return true; }

  has(kind, i) { return !this.taken.has(kind + i); }
  /** Into the bag: what it was worth (0: not to be had). */
  take(kind, i) {
    if (!this.open || !this.has(kind, i)) return 0;
    const v = kind === 'sack' ? RULES.SACK : kind === 'stack' ? RULES.STACK : this.boxes[i];
    if (!v) return 0;
    this.taken.add(kind + i); this.bag += v; if (kind === 'sack') this.sacks++;
    return v;
  }
  /** How fast he goes with what he carries (1: as ever). */
  get load() { return 1 - RULES.SLOW * Math.min(4, this.sacks); }

  /** The alarm goes (once). */
  trip() { if (this.alarm) return false; this.alarm = true; this.touched(); return true; }

  /**
   * A frame in the bank. `inside`: he is in the building; `behind`: where only the staff go; `gun`: a gun in his hand; `seen`: a guard has him
   * in view; `day`: banking hours. Returns 'warn' when he is first noticed doing what he should not, 'alarm' when it goes off, else null.
   */
  watch(dt, { inside, behind, gun, seen, day }) {
    if (this.alarm) return null;
    // by day everybody sees a gun, and one of them will reach the button
    if (day && inside && gun) {
      const first = this.drawn === 0;
      if ((this.drawn += dt) >= RULES.DRAWN) return this.trip() ? 'alarm' : null;
      return first ? 'warn' : null;
    }
    if (!inside) this.drawn = 0;
    const wrong = day ? behind : seen && (behind || gun);
    if (!wrong) { this.warn = Math.max(0, this.warn - dt); return null; }
    const first = this.warn === 0, limit = day ? RULES.TRESPASS : RULES.SEEN;
    if ((this.warn += dt) >= limit) return this.trip() ? 'alarm' : null;
    return first ? 'warn' : null;
  }
  /** Seconds left before somebody reaches the alarm, while a gun is out by day (null: nobody is counting). */
  get countdown() { return !this.alarm && this.drawn > 0 ? Math.max(0, RULES.DRAWN - this.drawn) : null; }

  /** He has shaken the police off and got home: the bag's contents are his. */
  deliver(level, home) {
    if (!this.bag || level > 0 || !home) return 0;
    const v = this.bag; this.bag = 0; this.sacks = 0; return v;
  }
  /** Arrested or killed: the money goes back. Returns what was lost. */
  lose() { const v = this.bag; this.bag = 0; this.sacks = 0; return v; }

  /** Time passes. `away`: nobody there to see the vault being filled again. Returns true when it was. */
  tick(dt, away) {
    if (this.clock === null || (this.clock += dt) < RULES.RESTOCK || !away || this.bag) return false;
    this.restock(); return true;
  }
}
