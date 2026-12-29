// The files of the recorded sounds (cars, blows and falls, weapons, the bank): fetched and decoded in one place, in the order they are needed, each of them once.
//
// They used to be asked for only when the sound was switched on, at PLAY, so for the first seconds of every session (longer on a slow line, and for good where a file did not come) the game
// made do with the old synthesized guns, blows and clangs. Nothing here needs the sound to be on: a file can be fetched and decoded while the menu is up, and is there when PLAY is pressed.
//   level 0   wanted now            1   what must be there before the game starts (audio.js preloadSounds)            2   all the rest, fetched but not decoded, once nothing else is going on
// A file that does not come is asked for again, a little later each time; only when it is really not there (a 404, or the line gone for minutes) is it given up, and that is said in the console.
const WORKERS = 24, IDLE_WORKERS = 2, TRIES = 40;   // (many at once: each file comes back to this thread several times on its way, and every time waits for the frame that is being drawn)
const jobs = new Map();                      // (absolute address -> { url, level, sr, bytes, buffer, state, wait, done, fail })
const lines = [[], [], []];                  // (what waits, by level)
let busy = 0, idling = 0, rate = 0;
const decoders = new Map(), full = (url) => new URL(url, document.baseURI).href;

/** The rate the game's sound runs at here (what a file is decoded to unless it asks for another). */
function deviceRate() {
  if (rate) return rate; const on = window.__intro?.ctx; if (on) return (rate = on.sampleRate);
  try { const C = new (window.AudioContext || window.webkitAudioContext)(); rate = C.sampleRate; C.close().catch(() => {}); } catch { rate = 48000; } return rate;
}
function decode(bytes, sr) { let D = decoders.get(sr); if (!D) decoders.set(sr, (D = new OfflineAudioContext(1, 1, sr))); return D.decodeAudioData(bytes); }

/** Fetch it; if the line drops or the server is busy, again and again. */
async function get(url, low) {
  for (let n = 0; ; n++) {
    let r = null; try { r = await fetch(url, low ? { priority: 'low' } : undefined); if (r.ok) return r; } catch { /* no connection: again */ }
    if (r && r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) throw new Error(r.status); if (n >= TRIES) throw new Error('no connection');
    await new Promise((f) => setTimeout(f, Math.min(5000, 250 * 2 ** n) * (0.7 + Math.random() * 0.6)));
  }
}
function job(url, sr) {
  const at = full(url); let j = jobs.get(at); if (j) { if (sr) j.sr ||= sr; return j; }
  j = { url: at, level: 3, sr, bytes: null, buffer: null, state: 'new', wait: null }; j.wait = new Promise((done, fail) => { j.done = done; j.fail = fail; }); j.wait.catch(() => {}); jobs.set(at, j); return j;
}
/** Put it in the line for `level` (or move it up into it). */
function ask(j, level) { if (j.state === 'gone' || j.buffer || level >= j.level) return; j.level = level; if (j.state === 'new' || j.state === 'bytes') { lines[level].push(j); pump(); } }
function next() {
  for (let l = 0; l < 3; l++) { if (l === 2 && (busy > 0 || idling >= IDLE_WORKERS)) return null; for (let j; (j = lines[l].shift());) if (j.level === l && !j.buffer && (j.state === 'new' || (j.state === 'bytes' && l < 2))) return j; }
  return null;
}
function pump() { while (busy + idling < WORKERS) { const j = next(); if (!j) return; run(j); } }
async function run(j) {
  const idle = j.level === 2; if (idle) idling++; else busy++; const had = j.state === 'bytes'; j.state = 'busy';
  try {
    const bytes = had ? j.bytes : await (await get(j.url, idle)).arrayBuffer(); j.bytes = null;
    if (j.level < 2) { j.buffer = await decode(bytes, j.sr || deviceRate()); j.state = 'ok'; j.done(j.buffer); } else { j.bytes = bytes; j.state = 'bytes'; }   // (level: it may have been asked for in earnest meanwhile)
  } catch (e) { j.state = 'gone'; j.fail(e); console.warn('sound file not there:', j.url, e?.message || e); }
  if (idle) idling--; else busy--; pump();
}

const lists = new Map();
export const soundFiles = {
  /** A list of sounds (json), once. */
  json(url) { const at = full(url); let p = lists.get(at); if (!p) { p = get(at).then((r) => r.json()); p.catch(() => lists.delete(at)); lists.set(at, p); } return p; },
  /** The sound in a file, if it is there; else null. */
  peek(url) { return jobs.get(full(url))?.buffer || null; },
  /** The sound in a file: a promise. `sr`: decoded at this rate (its own, to save memory); `level`: see above. Rejected if there is no such file. */
  buffer(url, { sr = 0, level = 0 } = {}) { const j = job(url, sr); ask(j, level); return j.wait; },
  /** Fetch these when there is nothing better to do, so that they only have to be decoded when they are wanted. */
  later(urls) { for (const u of urls) ask(job(u), 2); },
  /** How far it has got (tests/audio-load.js). */
  stats() { const n = { ok: 0, bytes: 0, busy: 0, gone: 0, new: 0 }; for (const j of jobs.values()) n[j.state]++; return n; },
};
