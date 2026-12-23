// What the radio says: news flashes about fires and the weather (on any station), the bulletins of Radio Minuto, the stations' idents and
// the disc jockey's name for each record. Every line is recorded once with a neural voice (tools/radio/voices.py writes
// assets/audio/radio/<clipName>.mp3), so a line changed here needs the script run again.
const KEEP = 60; // s: breaking news older than this is not told any more

export const ITEMS = [ // Havana, July 1970
  'The sugar harvest closes at eight and a half million tons, short of the ten million goal.',
  'Carnival preparations continue along the Malecón.',
  'Long queues again at the Coppelia ice-cream parlour in Vedado.',
  'Households are reminded to bring the ration book for this week\'s rice and coffee.',
  'Baseball tonight at the Cerro stadium.',
  'The port authority asks all fishing boats to be in before dark.',
  'Your block committee asks you to report any face you do not know.',
  'In Mexico City, Brazil are champions of the world, after beating Italy four goals to one.',
  'Cuban doctors and volunteers are still at work in Peru, after the great earthquake.',
  'Water will be off in parts of Miramar tomorrow morning. Fill your tanks tonight.',
];

export const IDENTS = { // said by the station's own voice when the dial comes to it
  son: 'Radio Son, eight fifty on your dial.',
  rumba: 'This is Rumba Libre, ten ten.',
  bolero: 'Noche de Bolero, eleven seventy. Music for the night.',
  news: 'Radio Minuto, nine fifty. The time, and the news.',
};

/** The disc jockey, over a record's opening bars. */
export const songIntro = (title) => `Radio Sesenta! Here is ${title}.`;

const HOURS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
/** 'HH:MM' as an announcer says it, to the nearest quarter of an hour. */
export function timeLine(clock) {
  const [h, m] = clock.split(':').map(Number), q = Math.round((h * 60 + m) / 15) % 96, hour = Math.floor(q / 4), part = q % 4;
  const at = part === 3 ? (hour + 1) % 24 : hour; // the hour that is named
  const name = at === 0 ? 'midnight' : at === 12 ? 'noon' : HOURS[at % 12];
  const when = at === 0 || at === 12 ? '' : at < 12 ? ' in the morning' : at < 18 ? ' in the afternoon' : at < 21 ? ' in the evening' : ' at night';
  if (part === 0) return `It is ${at === 0 ? 'midnight' : at === 12 ? 'twelve noon' : `${name} o'clock${when}`}.`;
  return `It is ${['a quarter past', 'half past', 'a quarter to'][part - 1]} ${name}${when}.`;
}

/** 'LA VÍBORA' (as the HUD has it) -> 'La Víbora'. */
export const place = (name) => (name ? name.toLowerCase().replace(/(^|\s)(?!del\b)(\S)/g, (_, gap, c) => gap + c.toUpperCase()) : 'the city');
const fireLine = (q) => `A car is burning in ${q}.`;
const rainLine = (q) => `Heavy showers over ${q}. Drive with care.`;

/** A line's recording: its words, shortened, and a number made from all of it. */
export function clipName(line) {
  let h = 5381; for (const c of line) h = (h * 33 + c.codePointAt(0)) >>> 0;
  const words = line.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');
  return `${words}-${h.toString(36)}`;
}

/** Every line the radio can say, and who says it: 'news' the newsreader, 'dj' the stations' voice. */
export function allLines(districts, titles) {
  const out = [], news = (line) => out.push({ line, voice: 'news' }), dj = (line) => out.push({ line, voice: 'dj' });
  ITEMS.forEach(news);
  for (let m = 0; m < 24 * 60; m += 15) news(timeLine(`${Math.floor(m / 60)}:${m % 60}`));
  for (const q of [...districts.map(place), 'the city']) { news(fireLine(q)); news(rainLine(q)); }
  Object.values(IDENTS).forEach(dj);
  titles.forEach((t) => dj(songIntro(t)));
  return out;
}

export class Newsroom {
  constructor() { this.wet = false; this.queue = []; this.i = 0; this.seen = new WeakSet(); }

  /** Looks at the world: { rain 0..1, quarter (name), fire (a burning car near, or null) }; `now` in seconds. The radio carries no police news. */
  watch(s, now) {
    const add = (text) => this.queue.push({ text, at: now });
    const q = place(s.quarter);
    if (s.fire && !this.seen.has(s.fire)) { this.seen.add(s.fire); add(fireLine(q)); }
    const wet = s.rain > 0.25;
    if (wet && !this.wet) add(rainLine(q));
    this.wet = wet;
  }

  /** The newest breaking item still fresh (and drops the rest), or null. */
  breaking(now) {
    const n = this.queue.at(-1); this.queue.length = 0;
    return n && now - n.at <= KEEP ? n.text : null;
  }

  /** The next bulletin, as its lines: the time and one item. */
  bulletin(s) { return [timeLine(s.time), ITEMS[this.i++ % ITEMS.length]]; }
}
