// The stars. This only shows what the wanted level is (wanted.js): every frame the panel is made to agree with it, so it cannot drift from it whatever was
// missed or was still moving; the events only add the flourishes (a star striking in, one going out, a chime, a line of text).
//   steady stars: they have you · the lit stars pulse: they have lost you and are searching · the line under them: how much of the search is left for this star
import { MAX_STARS, RESPONSE } from './wantedconfig.js';

const CSS = `
#heat { display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 8px; padding: 2px 10px 3px; background: rgba(28,26,22,.88); border: 2px solid var(--cream); box-shadow: 3px 3px 0 rgba(0,0,0,.4); }
#heat .lbl { font-size: 10px; letter-spacing: 3px; opacity: .75; }
#stars { display: flex; justify-content: flex-end; gap: 2px; font-size: 21px; line-height: 1; }
#stars span { position: relative; color: rgba(239,227,198,.16); -webkit-text-stroke: 1.5px rgba(239,227,198,.4); transition: color .35s ease, text-shadow .35s ease; }
#stars span.on { color: #fff3d0; -webkit-text-stroke: 1.5px #1c1a16; text-shadow: 2px 2px 0 rgba(0,0,0,.6); transition-duration: .08s; }
#stars.war span.on { color: #ff6a4d; }
#stars.search { animation: starSearch 1.1s ease-in-out infinite; }
@keyframes starSearch { 0%, 100% { opacity: 1; } 50% { opacity: .38; } }
#stars span.in { animation: starIn .5s cubic-bezier(.2,1.6,.4,1) backwards; animation-delay: var(--d, 0s); }
@keyframes starIn { from { transform: scale(2.3); opacity: 0; } 45% { opacity: 1; } to { transform: scale(1); } }
#stars span.out::after { content: '★'; position: absolute; left: 0; top: 0; color: #fff3d0; -webkit-text-stroke: 0; animation: starOut .7s ease-out forwards; }
@keyframes starOut { from { transform: scale(1); opacity: .9; } to { transform: scale(1.9); opacity: 0; } }
#heat-clock { grid-column: 1 / span 2; justify-self: end; width: 104px; height: 2px; margin-top: 3px; background: rgba(240,220,174,.16); opacity: 0; transition: opacity .3s; }
#heat-clock i { display: block; height: 100%; margin-left: auto; background: #f2c14e; }
#heat-clock.on { opacity: 1; }
#response { grid-column: 1 / span 2; min-height: 12px; text-align: right; font-size: 11px; font-weight: 700; letter-spacing: 3px; color: #f0dcae; text-shadow: 0 0 5px #000, 0 1px 2px #000; }
#response:empty { display: none; }
#response.war { color: #ffc4b0; }
html.calm #stars.search { animation: none; opacity: .6; } html.calm #stars span.in, html.calm #stars span.out::after { animation-duration: .01s; }
html.hc #stars span.on { color: #fff; } html.hc #heat-clock i { background: #fff; }
`;

export class WantedHud {
  constructor(g) {
    this.g = g; this.shown = 0; this.text = null; this.width = -1;
    const make = (tag, props) => Object.assign(document.createElement(tag), props);
    document.head.append(make('style', { textContent: CSS }));
    this.el = make('div', { id: 'stars', innerHTML: '<span>★</span>'.repeat(MAX_STARS) });
    this.bar = make('div', { id: 'heat-clock', innerHTML: '<i></i>' });
    this.note = make('div', { id: 'response' });
    document.getElementById('heat').append(make('span', { className: 'lbl', textContent: 'WANTED' }), this.el, this.bar, this.note);   // their own panel in the column at the top right
    this.stars = [...this.el.children];
    for (const s of this.stars) s.addEventListener('animationend', (e) => { s.classList.remove(e.animationName === 'starOut' ? 'out' : 'in'); });

    const W = g.wanted, toast = (a, b, red) => g.hud.toast(a, b, red);
    W.on('level', ({ from, to, reason }) => {
      if (to > from) { g.sound.wantedUp?.(to); toast('★'.repeat(to), from ? `${reason} · ${RESPONSE[to].name}` : reason, true); }
      else if (to) { g.sound.wantedDown?.(); toast('★'.repeat(to), 'The search is being scaled down'); }
      else if (reason === 'ESCAPED') { g.sound.wantedClear?.(); toast('YOU LOST THEM', 'The police have called off the search'); }
    });
    W.on('state', ({ from, to }) => { if (from === 'pursuit' && to === 'search' && W.level) g.sound.wantedLost?.(); });
    W.on('armed', () => toast('POLICE ARE ARMED', 'Lose them, or hide at a green REFUGIO', true));
    W.on('call', ({ label }) => toast('A WITNESS IS CALLING THE POLICE', label, true));
    W.on('silenced', () => toast('THE CALL WAS CUT OFF'));
    W.on('tip', () => toast('SOMEBODY REPORTED YOU', 'The search is moving this way', true));
    W.on('swap', ({ seen }) => (seen ? toast('THEY SAW YOU SWITCH', 'They know the new car') : toast('NEW CAR', 'They are looking for the old one')));
  }

  update() {
    const W = this.g.wanted, n = W.level;
    if (n !== this.shown) {
      this.stars.forEach((s, i) => {
        const on = i < n, was = i < this.shown;
        if (on !== was) { s.classList.remove('in', 'out'); void s.offsetWidth; s.style.setProperty('--d', on ? `${(i - this.shown) * 0.09}s` : '0s'); s.classList.add(on ? 'in' : 'out'); }
        s.classList.toggle('on', on);
      });
      this.shown = n; this.el.classList.toggle('war', n >= 4); this.note.classList.toggle('war', n >= 4);
    }
    const search = n > 0 && W.state === 'search';
    if (search !== this.search) { this.search = search; this.el.classList.toggle('search', search); this.bar.classList.toggle('on', search); }
    const width = search ? Math.round(100 * Math.max(0, W.clock / W.clockMax)) : 0;
    if (search && width !== this.width) { this.width = width; this.bar.firstChild.style.width = `${width}%`; }
    const text = !n ? '' : W.holdT > 0.3 ? 'UNDER ARREST: MOVE' : search ? (this.g.hidden ? 'HIDDEN' : W.arrived ? 'SEARCHING' : 'ON THEIR WAY') : RESPONSE[n].name;
    if (text !== this.text) { this.text = text; this.note.textContent = text; }
  }
}
