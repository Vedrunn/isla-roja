// Radio Sesenta's songs: five originals in the styles of the sixties, written out here (melody, chords, form) and played by radio.js on its
// synthesized instruments. No recordings.
//
// In a song's `form`, 'a:organ' is part a with the organ taking the tune. In a `break` the chords drop out: drums and bass.
// A melody bar is a line of tokens that share the bar equally: a note ('e5', 'f#4'), '-' holds the one before, '.' is a rest.
// songEvents(song, n) gives what sounds on the song's n-th step: [{ i: instrument, f: Hz, len: s, v: level, at: s after the step }].

const PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export const midi = (s) => { const m = /^([a-g])([#b]?)(\d)$/.exec(s); if (!m) throw new Error(`bad note ${s}`); return 12 * (+m[3] + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
export const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const SHAPES = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10] };
/** 'Am7' -> { root: its bass note (midi, C2..B2), notes: the chord around middle C }. */
export function chord(name) {
  const m = /^([A-G])([#b]?)(m7|m|7)?$/.exec(name); if (!m) throw new Error(`bad chord ${name}`);
  const root = 36 + PC[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return { root, notes: SHAPES[m[3] || ''].map((k) => root + 24 + k) };
}

/** A melody line -> [{ step, len (in steps), n (midi) }] for a bar of `steps` steps. */
export function line(text, steps) {
  const tok = text.trim().split(/\s+/), unit = steps / tok.length, out = [];
  if (!Number.isInteger(unit)) throw new Error(`${tok.length} tokens do not fit ${steps} steps: ${text}`);
  let last = null;
  tok.forEach((t, k) => {
    if (t === '-') { if (last) last.len += unit; } else if (t === '.') last = null; else out.push((last = { step: k * unit, len: unit, n: midi(t) }));
  });
  return out;
}

// ---------------------------------------------------------------- the bands: what goes on under the tune
const on = (s, ...list) => list.includes(s);

/** Surf: a driving beat, a picked bass in eighths, the rhythm guitar chopping on two and four. */
function surf({ step, c, fill, first }, out) {
  if (first) out.push({ i: 'crash', v: 0.3 });
  if (on(step, 0, 8, 10)) out.push({ i: 'kick', v: 0.8 });
  if (on(step, 4, 12) || (fill && step >= 8)) out.push({ i: 'snare', v: fill && step >= 8 ? 0.22 + 0.04 * (step - 8) : 0.5 });
  if (step % 2 === 0 && !fill) out.push({ i: 'hat', v: step % 4 ? 0.14 : 0.22 });
  if (step % 2 === 0) out.push({ i: 'ebass', m: c.root + (on(step, 6, 14) ? 7 : on(step, 10) ? 12 : 0), steps: 1.8, v: 0.6 });
  if (on(step, 4, 12)) c.notes.forEach((n, k) => out.push({ i: 'rhythm', m: n, steps: 1.6, v: 0.16, late: k * 0.008 }));
}

/** Twist: a walking boogie bass, piano on every eighth, hand claps on two and four. */
function twist({ step, c, fill, first }, out) {
  if (first) out.push({ i: 'crash', v: 0.25 });
  if (on(step, 0, 8, 10)) out.push({ i: 'kick', v: 0.75 });
  if (on(step, 4, 12)) out.push({ i: 'snare', v: 0.45 }, { i: 'clap', v: 0.35 });
  if (fill && step >= 12) out.push({ i: 'snare', v: 0.35 });
  if (step % 2 === 0) {
    out.push({ i: 'hat', v: 0.16 }, { i: 'ebass', m: c.root + [0, 4, 7, 9, 10, 9, 7, 4][step / 2], steps: 1.8, v: 0.6 });
    for (const n of c.notes) out.push({ i: 'piano', m: n, steps: 1.4, v: step % 4 ? 0.11 : 0.07 });
  }
}

/** The slow ballad, in triplets (twelve steps to the bar): piano triplets, brushes, voices holding the chord. */
function doowop({ step, c }, out) {
  if (on(step, 0, 6)) out.push({ i: 'kick', v: 0.45 }, { i: 'ebass', m: c.root + (step ? 7 : 0), steps: 5, v: 0.6 });
  if (on(step, 3, 9)) out.push({ i: 'snare', v: 0.22 });
  out.push({ i: 'hat', v: step % 3 ? 0.06 : 0.12 });
  for (const n of c.notes.slice(0, 3)) out.push({ i: 'piano', m: n, steps: 1.2, v: step % 3 ? 0.065 : 0.11 });
  if (step === 0) c.notes.slice(0, 3).forEach((n) => out.push({ i: 'ooh', m: n, steps: 11, v: 0.1 }));
}

/** Go-go: a stamping beat, the tambourine going, the guitar on the off beats. */
function gogo({ step, c, fill, first, part }, out) {
  if (first) out.push({ i: 'crash', v: 0.3 });
  if (on(step, 0, 6, 8)) out.push({ i: 'kick', v: 0.8 });
  if (on(step, 4, 12) || (fill && on(step, 10, 14, 15))) out.push({ i: 'snare', v: 0.5 });
  if (step % 2 === 0) out.push({ i: 'tamb', v: step % 4 ? 0.3 : 0.18 });
  const riff = { 0: 0, 3: 0, 6: 0, 8: 7, 10: 12, 14: 7 }[step];
  if (riff !== undefined) out.push({ i: 'ebass', m: c.root + riff, steps: 2, v: 0.65 });
  if (on(step, 2, 6, 10, 14)) c.notes.forEach((n, k) => out.push({ i: 'rhythm', m: n, steps: 1.2, v: 0.13, late: k * 0.006 }));
  if (part === 'b' && on(step, 12)) c.notes.slice(0, 2).forEach((n) => out.push({ i: 'ooh', m: n, steps: 3, v: 0.16 }));
}

/** Boogaloo: claps and cowbell, a bouncing bass, the piano's montuno. */
function boogaloo({ step, c, fill, first }, out) {
  if (first) out.push({ i: 'crash', v: 0.2 });
  if (on(step, 0, 7, 10)) out.push({ i: 'kick', v: 0.7 });
  if (on(step, 4, 12)) out.push({ i: 'clap', v: 0.45 }, { i: 'snare', v: 0.25 });
  if (step % 4 === 0) out.push({ i: 'cowbell', v: step % 8 ? 0.13 : 0.2 });
  if (step % 2 === 0) out.push({ i: 'maraca', v: 0.12 });
  if (on(step, 6, 7, 14) || (fill && step > 11)) out.push({ i: 'conga', m: step === 7 ? 58 : 55, steps: 1.4, v: 0.45 });
  const riff = { 0: 0, 3: 0, 6: 7, 8: 10, 10: 12, 14: 7 }[step];
  if (riff !== undefined) out.push({ i: 'ebass', m: c.root + riff, steps: 2, v: 0.65 });
  if (on(step, 0, 3, 4, 6, 7, 10, 11, 14)) { const k = [0, 3, 4, 6, 7, 10, 11, 14].indexOf(step); out.push({ i: 'piano', m: c.notes[[0, 1, 2, 1, 3, 2, 1, 2][k] % c.notes.length] + 12, steps: 1.3, v: 0.16 }); }
}

// ---------------------------------------------------------------- the songs
const bars = (s) => s.split(/\s+/);

export const SONGS = [
  { title: 'Malecón Surf', bpm: 164, div: 4, band: surf, lead: 'surf', form: 'intro a a b a a:organ b:organ break a a b b a a end',
    parts: {
      break: { chords: bars('Em Em Am Am Em Em B7 B7'), tune: ['. . . . . . . .'] },
      intro: { chords: bars('Em Em B7 B7'), tune: ['. . . . . . . .', '. . . . . . . .', 'b5 a5 g5 f#5 e5 d5 c5 b4', 'a4 g4 f#4 e4 d#4 - - .'] },
      a: { chords: bars('Em Em Am Am Em Em B7 B7'), tune: [
        'e4 e4 g4 e4 b4 - a4 g4', 'e4 - - . b3 d4 e4 g4', 'a4 a4 c5 a4 e5 - d5 c5', 'a4 - - . e4 g4 a4 c5',
        'b4 - e5 - g5 - f#5 e5', 'b4 - - . g4 a4 b4 d5', 'd#5 - c5 b4 a4 - f#4 a4', 'b4 - - - . . b3 d#4'] },
      b: { chords: bars('C D Em Em C D B7 B7'), tremolo: true, tune: [
        'e5 - - - c5 - e5 g5', 'f#5 - - - d5 - a4 d5', 'e5 - b4 - g4 - b4 e5', 'b4 - - - - - . .',
        'e5 - - g5 - - e5 c5', 'd5 - - f#5 - - d5 a4', 'b4 b4 d#5 d#5 f#5 f#5 a5 a5', 'b5 - - - . . . .'] },
      end: { chords: ['Em'], tune: ['e5 - - - - - . .'], tremolo: true },
    } },

  { title: 'Twist en Vedado', bpm: 150, div: 4, band: twist, lead: 'sax', form: 'intro a a b a a:organ break a b a a end',
    parts: {
      break: { chords: bars('A A A A D D E7 E7'), tune: ['. . . . . . . .'] },
      intro: { chords: bars('E7 E7 E7 E7'), tune: ['. . . . . . . .', '. . . . . . . .', 'e4 g#4 b4 d5 e5 - - .', 'e5 . e5 . e5 - g#4 b4'] },
      a: { chords: bars('A A A A D D A A E7 D A E7'), tune: [
        'a4 c#5 e5 f#5 g5 - f#5 e5', 'a4 - . . . . e4 g4', 'a4 c#5 e5 f#5 g5 - f#5 e5', 'c#5 - - - . . . .',
        'd5 f#5 a5 b5 c6 - b5 a5', 'f#5 - . . . . d5 f5', 'e5 - c#5 - a4 - c#5 e5', 'a4 - - - . . . .',
        'b4 b4 . b4 d5 - b4 g#4', 'a4 a4 . a4 c5 - a4 f#4', 'e4 g4 a4 - c#5 - a4 -', 'b4 - e5 - g#5 - . .'] },
      b: { chords: bars('A A A A D D A A E7 D A E7'), lead: 'surf', tune: [
        'a5 a5 g5 e5 a5 a5 g5 e5', 'c5 c#5 e5 c#5 a4 - . .', 'a5 a5 g5 e5 a5 a5 g5 e5', 'e5 - g5 - a5 - - -',
        'd6 d6 c6 a5 d6 d6 c6 a5', 'f5 f#5 a5 f#5 d5 - . .', 'a5 - e5 - c#5 - e5 -', 'a5 - - - - - . .',
        'g#5 - b5 - g#5 - e5 -', 'f#5 - a5 - f#5 - d5 -', 'c#5 e5 a5 c#6 a5 e5 c#5 a4', 'b4 - - - e5 - . .'] },
      end: { chords: ['A'], tune: ['a5 - - - . . . .'] },
    } },

  { title: 'Luna de Varadero', bpm: 72, div: 3, band: doowop, lead: 'croon', form: 'intro a a b a a:organ b a end',
    parts: {
      intro: { chords: bars('C Am F G7'), tune: ['. . . .', '. . . .', '. . . .', '. . d5 -'] },
      a: { chords: bars('C Am F G7 C Am F G7'), tune: ['e5 - g5 -', 'a5 - - e5', 'f5 - a5 c6', 'b5 - - -', 'g5 - e5 -', 'c5 - - e5', 'f5 - e5 d5', 'd5 - - -'] },
      b: { chords: bars('F Fm C Am F G7 C G7'), tune: ['a5 - - c6', 'g#5 - - f5', 'g5 - - e5', 'c5 - - -', 'f5 - a5 -', 'g5 - b4 d5', 'c5 - - -', '. . d5 -'] },
      end: { chords: ['C'], tune: ['c5 - - -'] },
    } },

  { title: 'Go-Go en La Rampa', bpm: 128, div: 4, band: gogo, lead: 'organ', form: 'intro a a b a b a:sax break a b a a end',
    parts: {
      break: { chords: bars('G C D C G C D D'), tune: ['. . . . . . . .'] },
      intro: { chords: bars('G C D C'), tune: ['. . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . d5 e5 f#5 g5'] },
      a: { chords: bars('G C D C G C D C'), tune: ['b4 . b4 d5 . b4 g4 .', 'c5 . c5 e5 . c5 g4 .', 'd5 . d5 f#5 . d5 a4 .', 'e5 - d5 - c5 - a4 .'] },
      b: { chords: bars('G Em C D G Em C D'), tune: ['g5 - - f#5 g5 - d5 -', 'e5 - - d5 e5 - b4 -', 'c5 - e5 - g5 - e5 -', 'f#5 - - - d5 - . .'] },
      end: { chords: ['G'], tune: ['g5 - - - - - . .'] },
    } },

  { title: 'Boogaloo del Puerto', bpm: 118, div: 4, band: boogaloo, lead: 'brass', form: 'intro a a b a b a:organ break a b a end',
    parts: {
      break: { chords: bars('C7 C7 C7 C7 F7 F7 G7 G7'), tune: ['. . . . . . . .'] },
      intro: { chords: bars('C7 C7 C7 C7'), tune: ['. . . . . . . .', '. . . . . . . .', '. . . . . . . .', 'g4 . a#4 . c5 - . .'] },
      a: { chords: bars('C7 C7 F7 C7 C7 C7 F7 C7'), tune: ['c5 . e5 . g5 a#5 - g5', '. . c6 - a#5 g5 - .', 'f5 . a5 . c6 d#6 - c6', '. g5 . a#5 - . . .'] },
      b: { chords: bars('F7 F7 C7 C7 F7 F7 G7 G7'), tune: [
        'a5 - . a5 c6 - a5 f5', '. . f5 a5 - . . .', 'g5 - . g5 a#5 - g5 e5', '. . e5 g5 - . . .',
        'a5 - . a5 c6 - d#6 -', 'c6 - a5 - f5 - . .', 'b5 - . b5 d6 - b5 g5', 'f6 - - . . . . .'] },
      end: { chords: ['C7'], tune: ['c6 - . . . . . .'] },
    } },
];

// the form laid out bar by bar, once per song
for (const song of SONGS) {
  song.steps = 4 * song.div; // to the bar
  song.bars = song.form.split(' ').flatMap((token) => {
    const [name, solo] = token.split(':'), p = song.parts[name];
    return p.chords.map((c, k) => ({ part: name, chord: chord(c), tune: line(p.tune[k % p.tune.length], song.steps), lead: solo || p.lead || song.lead, tremolo: !!p.tremolo, first: k === 0 && name !== 'intro', fill: k === p.chords.length - 1 && name !== 'end' }));
  });
  song.length = song.bars.length * song.steps; // in steps
}

const MIX = 0.5; // a whole band at once: brought down to sit level with the other stations

/** What sounds on the n-th step of `song`. */
export function songEvents(song, n) {
  const bar = song.bars[Math.floor(n / song.steps)]; if (!bar) return [];
  const step = n % song.steps, sec = 60 / song.bpm / song.div, raw = [], out = [];
  if (bar.part === 'end') { // one chord, held, and a crash
    if (step === 0) { raw.push({ i: 'crash', v: 0.35 }, { i: 'kick', v: 0.8 }, { i: 'ebass', m: bar.chord.root, steps: song.steps * 0.8, v: 0.6 }); bar.chord.notes.forEach((m, k) => raw.push({ i: 'rhythm', m, steps: song.steps * 0.8, v: 0.18, late: k * 0.02 })); }
  } else {
    song.band({ step, c: bar.chord, fill: bar.fill, first: bar.first && step === 0, part: bar.part }, raw);
    if (bar.part === 'break') for (let k = raw.length - 1; k >= 0; k--) if (['rhythm', 'piano', 'ooh'].includes(raw[k].i)) raw.splice(k, 1);
  }
  for (const t of bar.tune) {
    const tremolo = bar.tremolo && bar.lead === 'surf' && t.len > 2 && step >= t.step && step < t.step + t.len; // the surf guitarist's picking: a held note is struck on every step
    if (tremolo) raw.push({ i: 'surf', m: t.n, steps: 1.3, v: (step - t.step) % 2 ? 0.26 : 0.34 });
    else if (t.step === step) raw.push({ i: bar.lead, m: t.n, steps: t.len, v: bar.lead === 'croon' ? 0.3 : bar.lead === 'surf' ? 0.4 : 0.26 });
  }
  for (const e of raw) {
    const ev = { i: e.i, v: e.v * MIX };
    if (e.m !== undefined) { ev.f = hz(e.m); ev.len = e.steps * sec; }
    if (e.late) ev.at = e.late;
    out.push(ev);
  }
  return out;
}
