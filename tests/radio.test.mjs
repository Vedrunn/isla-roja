// Run: node tests/radio.test.mjs
import assert from 'node:assert/strict';
import { STATIONS, stationAfter } from '../src/radiomusic.js';
import { SONGS, songEvents } from '../src/radiosongs.js';
import { Newsroom, timeLine, allLines, clipName } from '../src/radionews.js';
import { QUARTERS, hudName } from '../src/districts.js';
import { existsSync } from 'node:fs';
import { Radio } from '../src/radio.js';

const tests = [], test = (name, fn) => tests.push([name, fn]);
const calm = { level: 0, rain: 0, quarter: 'VEDADO', fire: null, time: '14:05' };
const bars = (st, n) => { const out = []; for (let bar = 0; bar < n; bar++) for (let step = 0; step < 16; step++) out.push(...st.play(step, bar).map((e) => ({ ...e, step, bar }))); return out; };

test('the dial goes round: off, the stations, off again', () => {
  let id = 'off'; const seen = [];
  for (let i = 0; i < STATIONS.length; i++) { id = stationAfter(id); seen.push(id); }
  assert.deepEqual(seen, ['sesenta', 'son', 'rumba', 'bolero', 'news', 'off']);
  assert.equal(stationAfter('nonsense'), 'sesenta');
});
test('every station plays notes with real numbers in them', () => {
  for (const st of STATIONS.filter((s) => s.play)) {
    const ev = bars(st, 16);
    assert.ok(ev.length > 40, st.id);
    for (const e of ev) { assert.ok(e.i, st.id); assert.ok(e.v > 0 && e.v <= 1, `${st.id} level ${e.v}`); if ('f' in e) assert.ok(e.f > 20 && e.f < 5000, `${st.id} ${e.i} ${e.f} Hz`); }
  }
});
test('every record is a whole song: notes in range, a minute or more long, played to the end', () => {
  assert.equal(SONGS.length, 5);
  for (const song of SONGS) {
    const secs = song.length * 60 / song.bpm / song.div;
    assert.ok(secs > 140 && secs < 240, `${song.title} ${secs.toFixed(0)} s`);
    let tune = 0;
    for (let n = 0; n < song.length; n++) for (const e of songEvents(song, n)) {
      assert.ok(e.v > 0 && e.v <= 1, `${song.title} level ${e.v}`);
      if ('f' in e) { assert.ok(e.f > 30 && e.f < 2000, `${song.title} ${e.i} ${e.f} Hz`); assert.ok(e.len > 0); }
      if (e.i === song.lead) tune++;
    }
    assert.ok(tune > 40, `${song.title} has a tune`);
    assert.deepEqual(songEvents(song, song.length), []);
  }
});
test('son plays the 3-2 son clave, rumba the rumba clave', () => {
  const clave = (id) => bars(STATIONS.find((s) => s.id === id), 2).filter((e) => e.i === 'clave').map((e) => e.bar * 16 + e.step);
  assert.deepEqual(clave('son'), [0, 6, 12, 20, 24]);
  assert.deepEqual(clave('rumba'), [0, 6, 14, 20, 24]);
});
test('the police are not on the radio, however hard they are looking', () => {
  const n = new Newsroom(); n.watch(calm, 0);
  for (let level = 1; level <= 5; level++) { n.watch({ ...calm, level }, level); assert.equal(n.breaking(level), null); }
  n.watch(calm, 9); assert.equal(n.breaking(9), null);
});
test('rain coming on is news, and old news is not told', () => {
  const n = new Newsroom(); n.watch(calm, 0); n.watch({ ...calm, rain: 0.6 }, 1); assert.match(n.breaking(2), /showers/i);
  n.watch(calm, 3); n.watch({ ...calm, rain: 0.6 }, 4); assert.equal(n.breaking(200), null);
});
test('a burning car is reported once', () => {
  const n = new Newsroom(), car = {}; n.watch(calm, 0); n.watch({ ...calm, fire: car }, 1);
  assert.match(n.breaking(2), /burning|fire/i);
  n.watch({ ...calm, fire: car }, 3); assert.equal(n.breaking(4), null);
});
test('the bulletin gives the time, then works through different items', () => {
  const n = new Newsroom(), a = n.bulletin(calm), b = n.bulletin(calm);
  assert.equal(a[0], "It is two o'clock in the afternoon."); assert.notEqual(a[1], b[1]);
});
test('the time is said to the nearest quarter of an hour', () => {
  assert.equal(timeLine('00:03'), 'It is midnight.');
  assert.equal(timeLine('09:16'), 'It is a quarter past nine in the morning.');
  assert.equal(timeLine('12:00'), 'It is twelve noon.');
  assert.equal(timeLine('18:31'), 'It is half past six in the evening.');
  assert.equal(timeLine('23:50'), 'It is a quarter to midnight.');
  assert.equal(timeLine('23:55'), 'It is midnight.');
});
test('every line the radio can say has been recorded', () => {
  const lines = allLines([...new Set(QUARTERS.map((q) => hudName(q.id)))], SONGS.map((s) => s.title));
  const missing = lines.filter((l) => !existsSync(new URL(`../assets/audio/radio/${clipName(l.line)}.mp3`, import.meta.url)));
  assert.deepEqual(missing.map((l) => l.line), []);
  const n = new Newsroom(); n.watch(calm, 0); n.watch({ ...calm, quarter: 'LA VÍBORA', rain: 1 }, 1);
  const flash = n.breaking(2);
  assert.ok(lines.some((l) => l.line === flash), 'a news flash is one of the recorded lines');
  for (let h = 0; h < 24 * 60; h += 7) assert.ok(lines.some((l) => l.line === timeLine(`${Math.floor(h / 60)}:${h % 60}`)));
});

test('the radio is off when you get in, until the dial is turned, and then stays as you left it', () => {
  const car = { spec: {}, model: 'sedan', health: 1 }, other = { ...car }, player = { inCar: null };
  const radio = new Radio({ player, sound: null, cars: [], clock: { text: '12:00' }, playerPos: () => ({ x: 0, z: 0 }) });
  radio.update(false, false); player.inCar = car; radio.update(false, false);
  assert.equal(radio.id, 'off'); assert.equal(radio.on, false);
  radio.update(true, false); assert.equal(radio.id, 'sesenta'); assert.equal(radio.on, true);
  player.inCar = null; radio.update(false, false); assert.equal(radio.on, false);
  player.inCar = other; radio.update(false, false); assert.equal(radio.on, true);
});

test('the next-song key puts the next record on, and only where there are records', () => {
  const car = { spec: {}, model: 'sedan', health: 1 };
  const radio = new Radio({ player: { inCar: car }, sound: null, cars: [], clock: { text: '12:00' }, playerPos: () => ({ x: 0, z: 0 }) });
  radio.update(true, false);   // (off until the dial is turned: the first station is the one with records)
  const first = radio.song;
  radio.update(false, true); assert.equal(radio.song, (first + 1) % SONGS.length); assert.equal(radio.step, 0);
  radio.update(true, false); const was = radio.song; radio.update(false, true); assert.equal(radio.song, was);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message.split('\n')[0]); }
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
