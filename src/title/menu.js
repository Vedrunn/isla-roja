// The main menu: the living key art behind it (livingart.js), its soundscape (audio.js), and the menu itself on the right of the
// screen — PLAY, NEW GAME, SETTINGS — with the game's title at the bottom left, as on the poster: live text in an old film print's
// flicker (#t-film), set on the picture where its painted title was.
//
// PLAY and NEW GAME go into the game through main.js's own start (playGame): this only adds the fade. NEW GAME asks first when there is
// a saved game to lose. SETTINGS opens a short panel of the settings that matter here (volumes, fullscreen, graphics, the length of the
// evening), every one of them the game's own setting (prefs.js), and a way on to the full settings screen.
// Keyboard and gamepad work as they did: up / down and ENTER (main.js menuNav), N, S; left / right change a setting, ESC goes back.
import { LivingArt } from './livingart.js';
import { MenuAudio } from './audio.js';
import { store } from '../prefs.js';

const $ = (id) => document.getElementById(id);
const ROWS = [
  { id: 'volMaster', label: 'MASTER VOLUME', type: 'slider' },
  { id: 'menuAmb', label: 'AMBIENCE', type: 'slider' },
  { id: 'menuFx', label: 'EFFECTS', type: 'slider' },
  { id: 'displayMode', label: 'FULLSCREEN', type: 'toggle', on: 'fullscreen', off: 'windowed', when: () => document.fullscreenEnabled !== false },
  { id: 'gfxPreset', label: 'GRAPHICS QUALITY', type: 'choice', options: [['auto', 'AUTO'], ['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH'], ['ultra', 'ULTRA']] },
  { id: 'menuCycle', label: 'DAY & NIGHT', type: 'choice', options: [[4, '4 MIN'], [8, '8 MIN'], [12, '12 MIN'], [20, '20 MIN']] },
  { act: 'all', label: 'ALL SETTINGS' },
  { act: 'back', label: 'BACK' },
];

export class TitleMenu {
  /** `start(fresh)`: the game's own way into play (main.js playGame). */
  constructor(G, renderer, start) {
    this.g = G; this.start = start; this.sub = 'main'; this.active = true; this.warmed = false;
    this.root = $('title'); this.film = $('t-film'); this.filmAt = '';
    this.scene = new LivingArt(renderer, G.gfx?.name || 'medium');
    this.gfxName = G.gfx?.name;
    this.audio = new MenuAudio(G.sound);
    this.audio.setLevels(store.get('menuAmb') / 100, store.get('menuFx') / 100);
    this.scene.ev.setSeconds((store.get('menuCycle') || 8) * 60);
    this.scene.onBoom = (at, dist) => this.audio.boom(at, dist);
    this.off = []; // listeners to take down when the menu goes
    const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); this.off.push(() => el.removeEventListener(ev, fn, o)); };

    this.buildPanel();
    this.saveInfo();
    // the buttons
    on(this.root, 'click', (e) => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      document.activeElement?.blur?.();
      this.choose(b.dataset.t, b);
    });
    // hover: a soft tick; the keyboard / gamepad highlight (menuNav's .nav) sounds the same
    on(this.root, 'pointerover', (e) => { const b = e.target.closest('.tbtn, .trow'); if (b && b !== this.hovered) { this.hovered = b; this.audio.ui('hover'); } });
    on(this.root, 'pointerout', (e) => { if (!e.relatedTarget || !this.root.contains(e.relatedTarget)) this.hovered = null; });
    // the camera leans after the mouse, a little
    on(window, 'pointermove', (e) => this.scene?.pointer((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1)));
    // sound: the browser lets it start only after the first click or key
    const unlock = () => this.unlockSound();
    on(window, 'pointerdown', unlock, true); on(window, 'keydown', unlock, true);
    on($('t-sound'), 'click', (e) => { e.stopPropagation(); this.toggleSound(); });
    this.soundUi();
    // settings that change elsewhere (the full settings screen, the K key) show here
    store.on(['menuAmb', 'menuFx'], () => this.audio.setLevels(store.get('menuAmb') / 100, store.get('menuFx') / 100));
    store.on('menuCycle', (id, v) => this.scene?.ev.setSeconds(v * 60));
    store.on('*', () => { if (this.sub === 'settings') this.refreshPanel(); });
    this.root.classList.add('t-in');
  }

  // ---------------------------------------------------------------- choices
  choose(what, el) {
    if (this.sub === 'leaving' || this.gated) return;
    switch (what) {
      case 'play': this.audio.ui('select'); this.go(false); break;
      case 'new':
        this.audio.ui('select');
        if (this.g.save.done || this.g.save.pesos) this.show('confirm'); else this.go(true);
        break;
      case 'confirm': this.audio.ui('select'); this.go(true); break;
      case 'cancel': this.audio.ui('back'); this.show('main'); break;
      case 'settings': this.audio.ui('select'); this.show('settings'); break;
      case 'all': this.audio.ui('select'); this.g.openSettings('title'); break;
      case 'back': this.audio.ui('back'); this.show('main'); break;
      case 'row': this.stepRow(el.closest('.trow'), 1); break;
      default: break;
    }
  }
  show(sub) {
    this.sub = sub;
    this.root.dataset.sub = sub;
    $('t-main').classList.toggle('t-gone', sub !== 'main');
    $('t-settings').classList.toggle('t-gone', sub !== 'settings');
    $('t-confirm').classList.toggle('t-gone', sub !== 'confirm');
    for (const id of ['t-main', 't-settings', 't-confirm']) $(id).inert = !$(id).classList.contains('t-gone') ? false : true;
    for (const b of this.root.querySelectorAll('.nav')) b.classList.remove('nav');
    if (sub === 'settings') this.refreshPanel();
    if (sub === 'confirm') this.saveInfo();
  }
  /** Into the game: the sound and the picture fade out, then main.js starts it and the title scene is thrown away. */
  go(fresh) {
    this.sub = 'leaving'; this.root.dataset.sub = 'leaving';
    this.unlockSound();
    this.audio.stop(1.1);
    window.__intro?.musicOff(1.1); window.__intro?.fadeOut?.(0.9);   // (and the opening's gunfire, if it was still fading: it is not to be heard in the street)
    this.scene.fadeTo = 0; this.scene.fadeRate = 1.2;
    this.root.classList.add('t-out');
    // (nobody is let into the street before its sounds are there. They nearly always are by now; a line that slow, and he goes in after a few seconds all the same: they come as they come)
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    Promise.all([wait(950), Promise.race([this.g.soundsReady, wait(6000)])]).then(() => {
      // a black card over the change, lifting off the street once the game has drawn its first frames
      const black = Object.assign(document.createElement('div'), { className: 't-black' }); document.body.append(black);
      this.start(fresh);
      this.dispose();
      this.root.classList.remove('t-out');
      setTimeout(() => { black.classList.add('t-lift'); setTimeout(() => black.remove(), 1600); }, 120);
    });
  }

  // ---------------------------------------------------------------- the frame (main.js, while the menu is up)
  frame(dt) {
    const s = this.scene; if (!s) return;
    if (this.g.gfx && this.g.gfx.name !== this.gfxName) { this.gfxName = this.g.gfx.name; s.setQuality(this.gfxName); }
    s.update(dt);
    s.render();
    // the title rides on the picture: the picture's pixels 20, 585 are the title block's corner
    const pl = s.place;
    if (pl) {
      const at = `translate(${(pl.x + 20 * pl.k).toFixed(1)}px, ${(pl.y + 585 * pl.k).toFixed(1)}px) scale(${pl.k.toFixed(4)})`;
      if (at !== this.filmAt) { this.filmAt = at; this.film.style.transform = at; }
    }
    this.audio.update(dt, s.sources);
  }
  /** The keys that belong to the panels (main.js asks first). True: used. */
  keys(I) {
    if (this.sub === 'leaving' || this.gated) return true;
    if (this.sub === 'settings') {
      if (I.menu('back')) { this.choose('back'); return true; }
      const row = this.root.querySelector('.trow.nav');
      if (row && (I.menu('left') || I.menu('right'))) { this.stepRow(row, I.menu('left') ? -1 : 1); return true; }
    }
    if (this.sub === 'confirm' && I.menu('back')) { this.choose('cancel'); return true; }
    // a highlight moved by the keyboard sounds like a hover
    const nav = this.root.querySelector('.nav');
    if (nav !== this.navEl) { this.navEl = nav; if (nav) this.audio.ui('hover'); }
    return false;
  }

  // ---------------------------------------------------------------- the settings panel
  buildPanel() {
    const box = $('t-settings').querySelector('.t-rows');
    box.innerHTML = ROWS.filter((r) => !r.when || r.when()).map((r) => {
      if (r.act) return `<button class="mbtn tbtn tlink ${r.act === 'back' ? 'tback' : ''}" data-t="${r.act}"><span class="t-l">${r.label}</span></button>`;
      const ctl = r.type === 'slider'
        ? `<span class="tslider"><i class="tfill"></i><b class="tknob"></b></span><em class="tval"></em>`
        : `<span class="tchoice"><i class="tarrow">‹</i><em class="tval"></em><i class="tarrow">›</i></span>`;
      return `<button class="mbtn trow" data-t="row" data-id="${r.id}"><span class="tlabel">${r.label}</span>${ctl}</button>`;
    }).join('');
    // sliders: drag along them; choices: the arrows step
    for (const row of box.querySelectorAll('.trow')) {
      const sl = row.querySelector('.tslider');
      if (sl) {
        const set = (e) => { const r = sl.getBoundingClientRect(), v = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 20) * 5; if (v !== store.get(row.dataset.id)) { store.set(row.dataset.id, v); this.audio.ui('tick'); } };
        sl.addEventListener('pointerdown', (e) => { e.stopPropagation(); sl.setPointerCapture(e.pointerId); set(e); sl.onpointermove = set; });
        sl.addEventListener('pointerup', (e) => { sl.onpointermove = null; try { sl.releasePointerCapture(e.pointerId); } catch { /* gone */ } });
        sl.addEventListener('click', (e) => e.stopPropagation());
      }
      const arrows = row.querySelectorAll('.tarrow');
      arrows.forEach((a, i) => a.addEventListener('click', (e) => { e.stopPropagation(); this.stepRow(row, i ? 1 : -1); }));
    }
  }
  stepRow(row, dir) {
    if (!row) return;
    const def = ROWS.find((r) => r.id === row.dataset.id); if (!def) return;
    const v = store.get(def.id);
    if (def.type === 'slider') store.set(def.id, Math.max(0, Math.min(100, v + dir * 5)));
    else if (def.type === 'toggle') store.set(def.id, v === def.on ? def.off : def.on);
    else { const o = def.options, i = o.findIndex(([k]) => k === v); store.set(def.id, o[(Math.max(0, i) + dir + o.length) % o.length][0]); }
    this.audio.ui('tick');
    this.refreshPanel();
  }
  refreshPanel() {
    for (const row of $('t-settings').querySelectorAll('.trow')) {
      const def = ROWS.find((r) => r.id === row.dataset.id), v = store.get(def.id);
      const val = row.querySelector('.tval');
      if (def.type === 'slider') { row.querySelector('.tfill').style.width = `${v}%`; row.querySelector('.tknob').style.left = `${v}%`; val.textContent = v ? `${v}` : 'OFF'; }
      else if (def.type === 'toggle') val.textContent = v === def.on ? 'ON' : 'OFF';
      else val.textContent = def.options.find(([k]) => k === v)?.[1] ?? String(v).toUpperCase();
    }
  }

  // ---------------------------------------------------------------- the saved game
  saveInfo() {
    const s = this.g.save, has = s.done || s.pesos;
    $('save-info').textContent = has ? `CONTINUE · OPERATION ${s.done}/8 · $${Number(s.pesos).toLocaleString('en-US')}` : '';
    $('t-confirm-what').textContent = has ? `Operation ${s.done} of 8 and $${Number(s.pesos).toLocaleString('en-US')} saved toward the passage will be lost.` : '';
  }

  /** While the loading screen is over the menu: no keys, and the title not shown yet; then the title comes in, like a projector starting. */
  hold(on) {
    this.gated = on;
    this.root.classList.toggle('t-hold', on);
    if (!on) this.root.classList.add('t-reveal');
  }

  // ---------------------------------------------------------------- sound
  unlockSound(now = false) {
    // the opening (intro.js) started this soundscape already, at its key: take it over as it is, once the menu is up (`now`)
    const I = window.__intro;
    if (I?.menuAudio && !I.adopted) { if (this.gated && !now) return; this.adoptIntro(I); return; }
    if (this.audio.on || this.mutedByUser || this.sub === 'leaving') return;
    this.g.sound.init();
    if (!this.g.sound.ctx) return; // (?mute: a silent test run)
    this.audio.start().then(() => this.soundUi());
    this.soundUi();
  }
  adoptIntro(I) {
    I.adopted = true;
    const S = this.g.sound, m = I.menuAudio;
    S.init(); if (!S.ctx) return;
    m.sound = S; I.gameOut = S.out;                                   // from now on through the game's mixer (volume, K, background mute)
    if (m.master) { try { m.master.disconnect(); } catch { /* not yet */ } m.master.connect(S.out); }
    I.toGame(S.out);                                                  // the music too, quieter under the menu
    m.setLevels(store.get('menuAmb') / 100, store.get('menuFx') / 100);
    this.audio = m;
    I.fadeOut(5);                                                     // the loading screen's own gunfire fades out
    this.soundUi();
  }
  toggleSound() {
    const S = this.g.sound;
    if (!this.audio.on) { this.mutedByUser = false; if (S.muted) S.toggleMute(); this.unlockSound(); }
    else { S.toggleMute(); this.mutedByUser = S.muted; }
    this.audio.ui('tick');
    this.soundUi();
  }
  soundUi() {
    const S = this.g.sound, on = this.audio.on && !S.muted && S.volume > 0;
    const b = $('t-sound'); b.classList.toggle('on', on); b.querySelector('span').textContent = on ? 'SOUND ON' : 'SOUND OFF';
    b.setAttribute('aria-pressed', String(on));
  }

  dispose() {
    this.active = false;
    for (const f of this.off) f();
    this.scene?.dispose(); this.scene = null;
  }
}
