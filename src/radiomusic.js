// The car radio's stations: played by radio.js on synthesized instruments (no recordings). Radio Sesenta plays the songs of radiosongs.js
// one after another; the others are patterns written here, and their play(step, bar) gives what sounds on that sixteenth:
// [{ i: instrument, f: Hz (pitched ones), len: s, v: level 0..1 }].
import { SONGS } from './radiosongs.js';
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const has = (list, step) => list.includes(step);
// a steady "random" number from whole numbers, so a tune is the same each time it comes round
const pick = (a, b, n) => Math.floor((Math.abs(Math.sin(a * 127.1 + b * 311.7) * 43758.5453) % 1) * n);
const SON_CLAVE = [[0, 6, 12], [4, 8]], RUMBA_CLAVE = [[0, 6, 14], [4, 8]]; // 3-2, a bar each

// chords: root (midi) and the thirds above it
const MAJ = (r) => [r, r + 4, r + 7], MIN = (r) => [r, r + 3, r + 7], DOM = (r) => [r, r + 4, r + 10];

function son(step, bar) {
  const chord = [MAJ(48), MAJ(53), DOM(55), MAJ(53)][bar % 4], next = [MAJ(48), MAJ(53), DOM(55), MAJ(53)][(bar + 1) % 4], out = [];
  if (has(SON_CLAVE[bar % 2], step)) out.push({ i: 'clave', v: 0.5 });
  if (step === 6) out.push({ i: 'bass', f: hz(chord[0] - 12 + 7), len: 0.34, v: 0.8 });   // the tumbao: the "and" of two,
  if (step === 12) out.push({ i: 'bass', f: hz(next[0] - 12), len: 0.6, v: 0.9 });        // and four, already on the next chord
  if (has([0, 2, 3, 5, 6, 8, 10, 11, 13, 14], step)) { // the tres
    const n = chord[pick(step, bar % 4, 3)] + (step % 8 < 4 ? 24 : 12);
    out.push({ i: 'tres', f: hz(n), len: 0.22, v: step % 4 ? 0.3 : 0.42 });
  }
  if (step % 2 === 0) out.push({ i: 'maraca', v: step % 8 === 0 ? 0.3 : 0.16 });
  if (step % 2 === 0) out.push({ i: 'bongo', f: has([6, 14], step) ? 190 : 420, len: 0.09, v: has([6, 14], step) ? 0.45 : 0.2 });
  if (bar % 8 >= 4 && has([0, 3, 6, 10, 12], step) && pick(bar % 8, step, 4)) out.push({ i: 'trumpet', f: hz(chord[pick(bar % 8, step + 5, 3)] + 24), len: step === 12 ? 0.55 : 0.24, v: 0.3 });
  return out;
}

function rumba(step, bar) {
  const out = [];
  if (has(RUMBA_CLAVE[bar % 2], step)) out.push({ i: 'clave', v: 0.6 });
  if (has([0, 2, 3, 5, 7, 8, 10, 12, 13, 15], step)) out.push({ i: 'stick', v: step % 4 === 0 ? 0.3 : 0.17 });
  if (has([4, 12], step)) out.push({ i: 'conga', f: 150, len: 0.22, v: 0.7 });
  if (has([6, 7, 14], step)) out.push({ i: 'conga', f: step === 7 ? 235 : 205, len: 0.16, v: 0.55 });
  if (has([1, 3, 9, 11, 15], step) && pick(bar, step, 3)) out.push({ i: 'conga', f: 300 + 40 * pick(step, bar, 3), len: 0.09, v: 0.3 }); // the quinto talks
  if (has([2, 10], step)) out.push({ i: 'slap', v: 0.35 });
  if (bar % 8 >= 4) { // the coro, four bars on and four off
    const line = [[0, 67], [3, 69], [6, 72], [10, 69], [12, 67]].find(([s]) => s === step);
    if (line) out.push({ i: 'voice', f: hz(line[1] - 12 - (bar % 2) * 2), len: step === 12 ? 0.6 : 0.3, v: 0.4 });
  }
  if (step === 0 || step === 10) out.push({ i: 'bass', f: hz(step ? 45 : 40), len: 0.3, v: 0.45 });
  return out;
}

function bolero(step, bar) {
  const chord = [MIN(57), MIN(50), DOM(52), MIN(57)][bar % 4], out = [];
  if (step % 2 === 0) out.push({ i: 'guitar', f: hz(chord[[0, 1, 2, 1, 2, 1, 0, 1][step / 2]] + (step === 0 ? 0 : 12)), len: 0.7, v: 0.34 });
  if (step === 0 || step === 8) out.push({ i: 'bass', f: hz(chord[step ? 2 : 0] - 24), len: 0.75, v: 0.6 });
  if (step % 2 === 0) out.push({ i: 'maraca', v: step % 8 === 4 ? 0.14 : 0.07 });
  if (has([4, 7, 12], step)) out.push({ i: 'bongo', f: step === 12 ? 260 : 380, len: 0.1, v: 0.18 });
  if (bar % 8 >= 2 && has([0, 6, 8], step)) out.push({ i: 'croon', f: hz(chord[pick(bar % 8, step, 3)] + 12), len: step === 8 ? 1.3 : 0.6, v: 0.34 });
  return out;
}

/** Radio Minuto: a clock ticking every second, a higher pip on each tenth. (60 bpm: a second is four steps.) */
function minuto(step, bar) {
  if (step % 4) return [];
  const second = bar * 4 + step / 4;
  return [second % 10 === 0 ? { i: 'pip', f: 1400, len: 0.12, v: 0.35 } : { i: 'tick', v: 0.3 }];
}

export const STATIONS = [
  { id: 'off', name: 'RADIO OFF', tag: '' },
  { id: 'sesenta', name: 'RADIO SESENTA', tag: '990 · surf, twist, go-go', songs: SONGS },
  { id: 'son', name: 'RADIO SON', tag: '850 · son montuno', bpm: 100, play: son },
  { id: 'rumba', name: 'RUMBA LIBRE', tag: '1010 · rumba', bpm: 106, play: rumba },
  { id: 'bolero', name: 'NOCHE DE BOLERO', tag: '1170 · boleros', bpm: 82, play: bolero },
  { id: 'news', name: 'RADIO MINUTO', tag: '950 · the time and the news', bpm: 60, play: minuto },
];
/** The next station round the dial (an unknown one counts as off). */
export const stationAfter = (id) => STATIONS[(Math.max(0, STATIONS.findIndex((s) => s.id === id)) + 1) % STATIONS.length].id;
