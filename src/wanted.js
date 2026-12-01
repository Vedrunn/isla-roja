// Wanted stars. The suspicion value drives them; killing while wanted pushes to five.
const MASSACRE = 6; // heat needed for the fifth star (a civilian counts 1, a policeman 2)

const CSS = `
#suspicion { display: none !important; }
#stars { display: flex; justify-content: flex-end; gap: 3px; margin-top: 4px; font-size: 34px; line-height: 1; }
#stars span { color: rgba(28,26,22,.45); -webkit-text-stroke: 1.5px rgba(239,227,198,.55); }
#stars span.on { color: #fff3d0; -webkit-text-stroke: 1.5px #1c1a16; text-shadow: 2px 2px 0 rgba(0,0,0,.6); }
#stars.searching span.on { animation: blink .5s steps(2) infinite; }
`;

export class Wanted {
  constructor(g) {
    this.g = g; this.level = 0; this.heat = 0; this.chase = 1; this.unseen = 0; this.lastCar = null;
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.el = document.createElement('div'); this.el.id = 'stars';
    this.el.innerHTML = '<span>★</span>'.repeat(5);
    document.getElementById('topright').append(this.el);
    this.stars = [...this.el.children];
  }

  /** The player killed someone. */
  kill(police) { this.heat += police ? 2 : 1; }

  /** Would getting into `car` throw the police off? Only a different car, not yet used in this chase. */
  swapping(car) { return this.g.susp.value >= 25 && car !== this.lastCar && car.chaseId !== this.chase; }

  swap(car) {
    const g = this.g, s = g.susp, seen = g.copInfo.seeing > 0;
    car.chaseId = this.chase; this.lastCar = car;
    s.value = Math.max(s.floor, s.value - (seen ? 15 : 35)); s.rising = 0;
    this.heat = Math.max(0, this.heat - 3);
    if (!seen) g.combat.officers.unseenT = 9; // nobody saw the change: they lose the trail
    g.hud.toast('NEW CAR', seen ? 'They saw you switch: awareness slightly lower' : 'Police awareness lowered');
  }

  update(dt) {
    const g = this.g, s = g.susp.value;
    if (s < 25) { this.heat = 0; if (this.level) this.chase++; }
    const level = s >= 100 ? (this.heat >= MASSACRE ? 5 : 4) : s >= 75 ? 3 : s >= 50 ? 2 : s >= 25 ? 1 : 0;
    if (level > this.level) { g.hud.toast('★'.repeat(level), 'WANTED', true); g.sound.ding(); }
    this.level = level;
    const car = g.player.inCar;
    if (car) { this.lastCar = car; if (level) car.chaseId = this.chase; }
    this.unseen = g.copInfo.seeing ? 0 : this.unseen + dt;
    this.stars.forEach((star, i) => star.classList.toggle('on', i < level));
    this.el.classList.toggle('searching', level > 0 && this.unseen > 2); // blinking: they have lost sight of you
  }
}
