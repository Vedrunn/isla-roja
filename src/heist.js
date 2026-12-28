// The rules of the bank robbery, with nothing of the game in them (tests/heist.test.mjs): what is known, what is open, where every bundle of
// notes is, what is in the bag, when the alarm goes. bank.js puts it into the city. Money is never made or lost on the way: a bundle is in
// its sack, stack or drawer, in his hand, or in the bag; only the bag set down at home, with the police shaken off, turns it into cash.
export const RULES = {
  OPEN: 8, SHUT: 18,          // banking hours: a hold-up by day, a quiet job by night
  SACKS: 4, STACKS: 3, BOXES: 3,
  SACK: 2500, STACK: 800, BOX: [200, 900],             // what each is worth ($): the deposit boxes hold what they hold
  UNIT: { sack: 250, stack: 100, box: 100 },           // what one bundle of each is worth ($)
  BAGS: 2,                    // the bags there are to be had
  LIMIT: 8000,                // what one bag takes ($): one is a passage home, two are the whole vault
  WAD: 2,                     // bundles a hand lifts at once
  HOLD: { combo: 2.5, wheel: 4.5 },                    // how long the use key is held (s): the rest is done by hand (bankacts.js)
  SLOW: 0.22, EMPTY: 0.3,     // a full bag takes this much off his speed, an empty one this part of it; two bags, twice
  DRAWN: 40,                  // by day, a gun drawn in the bank: so long until somebody reaches the alarm (s)
  TRESPASS: 3, SEEN: 2.5,     // behind the counter by day, or seen there (or with a gun) by the night guard: so long to get out of it
  RESTOCK: 900,               // the vault is filled again so long after it was first touched (s)
};

export const isDay = (hour) => hour >= RULES.OPEN && hour < RULES.SHUT;
const SOURCES = [['sack', RULES.SACKS], ['stack', RULES.STACKS], ['box', RULES.BOXES]];
const whole = (v) => Number.isInteger(v) && v >= 0;

export class Heist {
  constructor(rnd = Math.random) {
    this.rnd = rnd; this.hand = [];
    this.bags = Array.from({ length: RULES.BAGS }, () => ({ bag: 0, count: 0, held: false }));
    this.active = 0;   // the bag he fills: the one in his hand
    this.restock();
  }
  // ---- the bag he is at: its money, its bundles, whether it is on him
  get bag() { return this.bags[this.active].bag; }
  set bag(v) { this.bags[this.active].bag = v; }
  get count() { return this.bags[this.active].count; }
  set count(v) { this.bags[this.active].count = v; }
  get held() { return this.bags[this.active].held; }
  set held(v) { this.bags[this.active].held = v; }
  /** All the money in all the bags, and in those on him. */
  get total() { return this.bags.reduce((s, b) => s + b.bag, 0); }
  get carried() { return this.bags.reduce((s, b) => s + (b.held ? b.bag : 0), 0); }

  /** The bank as it is on any morning (the bag, and what is in it, is another matter). */
  restock() {
    this.combo = false; this.open = false; this.alarm = false; this.clock = null;
    this.drawn = 0; this.warn = 0; this.hand = [];
    const [lo, hi] = RULES.BOX, step = RULES.UNIT.box;
    this.boxes = Array.from({ length: RULES.BOXES }, () => Math.round((lo + this.rnd() * (hi - lo)) / step) * step);
    this.stock = {};
    for (const [kind, n] of SOURCES) for (let i = 0; i < n; i++) this.stock[kind + i] = this.full(kind, i);
  }
  /** How many bundles a sack, a stack or a drawer starts with. */
  full(kind, i) { return (kind === 'sack' ? RULES.SACK : kind === 'stack' ? RULES.STACK : this.boxes[i]) / RULES.UNIT[kind]; }
  /** How many are in it now. */
  left(kind, i) { return this.stock[kind + i] || 0; }
  has(kind, i) { return this.left(kind, i) > 0; }

  touched() { this.clock ??= 0; }
  learn() { this.combo = true; this.touched(); }
  /** The vault swings open: it is wired to the loudest alarm there is (bank.js: five stars). */
  openVault() { if (!this.combo || this.open) return false; this.open = true; this.trip(); return true; }

  /** How many bundles the next hand would lift from there. */
  wad(kind, i) { return Math.max(0, Math.min(RULES.WAD, this.left(kind, i), Math.floor((RULES.LIMIT - this.bag - this.hand.reduce((s, b) => s + b.v, 0)) / RULES.UNIT[kind]))); }
  /** Is there room in bag `i` for one more bundle of that kind? */
  fits(kind, i = this.active) { return this.bags[i].bag + RULES.UNIT[kind] <= RULES.LIMIT; }
  /** Bundles (up to RULES.WAD) out of their place into his hand: their worth (0: not to be had). Two hands. */
  take(kind, i) {
    const n = this.wad(kind, i);
    if (!this.open || !n || this.hand.length >= 2) return 0;
    const v = RULES.UNIT[kind] * n;
    this.stock[kind + i] -= n; this.hand.push({ kind, i, v, n });
    return v;
  }
  /** What he has had longest in his hands is let go into the bag: its worth. */
  stow() {
    const b = this.hand.shift(); if (!b) return 0;
    this.bag += b.v; this.count += b.n;
    return b.v;
  }
  /** He breaks off: what is in his hands goes back where it was. */
  putBack() { for (const b of this.hand) this.stock[b.kind + b.i] += b.n; this.hand = []; }

  /** How full the bag is, 0..1. */
  get fill() { return Math.min(1, this.bag / RULES.LIMIT); }
  /** What he has on him weighs: 0 nothing, 1 one full bag, 2 two. */
  get weight() { return this.bags.reduce((s, b) => s + (b.held ? RULES.EMPTY + (1 - RULES.EMPTY) * Math.min(1, b.bag / RULES.LIMIT) : 0), 0); }
  /** How fast he goes with it (1: as ever). */
  get load() { return 1 - RULES.SLOW * this.weight; }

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

  /** Bag `i` has been set down at home with nobody after him: what is in it is his. */
  deliver(level, home, i = this.active) {
    const b = this.bags[i];
    if (!b.bag || b.held || level > 0 || !home) return 0;
    const v = b.bag; b.bag = 0; b.count = 0; return v;
  }
  /** Arrested or killed: what he has on him goes back (a bag left lying somewhere stays as it is). Returns what was lost. */
  lose() {
    this.putBack();
    let v = 0;
    for (const b of this.bags) if (b.held) { v += b.bag; b.bag = 0; b.count = 0; b.held = false; }
    return v;
  }

  /** Time passes. `away`: nobody there to see the vault being filled again. Returns true when it was. */
  tick(dt, away) {
    if (this.clock === null || (this.clock += dt) < RULES.RESTOCK || !away) return false;
    this.restock(); return true;
  }

  /** For the saved game (with what is in his hand back in its place). */
  save() {
    const stock = { ...this.stock };
    for (const b of this.hand) stock[b.kind + b.i] += b.n;
    return { bags: this.bags.map((b) => ({ ...b })), active: this.active, combo: this.combo, open: this.open, clock: this.clock, boxes: this.boxes, stock };
  }
  /** From a saved game; anything that does not read right is left as on any morning. */
  restore(d) {
    if (!d || typeof d !== 'object') return;
    const bags = Array.isArray(d.bags) ? d.bags : [d];   // (a game saved with the one bag)
    this.bags.forEach((b, i) => {
      const o = bags[i]; if (!o) return;
      if (whole(o.bag) && whole(o.count) && o.count <= o.bag) { b.bag = o.bag; b.count = o.count; }
      b.held = !!o.held;
    });
    this.active = whole(d.active) && d.active < RULES.BAGS ? d.active : 0;
    this.combo = !!d.combo; this.open = !!d.open && this.combo;
    this.clock = typeof d.clock === 'number' && d.clock >= 0 ? d.clock : null;
    if (Array.isArray(d.boxes) && d.boxes.length === RULES.BOXES && d.boxes.every(whole)) this.boxes = [...d.boxes];
    for (const [kind, n] of SOURCES) for (let i = 0; i < n; i++) {
      const v = d.stock?.[kind + i];
      this.stock[kind + i] = whole(v) && v <= this.full(kind, i) ? v : this.full(kind, i);
    }
  }
}
