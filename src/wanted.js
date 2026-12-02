// Wanted stars. What you do decides how hard the city hits back:
//   ★    shots fired, a pedestrian run over, a car stolen: patrol cars that see you give chase with their sirens on (and arrest you if you stop)
//   ★★   a policeman attacked, or a few people dead: patrols chase, officers draw if blood was spilled
//   ★★★  a real shootout (two officers down, or a massacre): helicopter, armed officers everywhere
//   ★★★★ the shootout goes on: the army arrives, with more helicopters
//   ★★★★★ all-out war: tanks, gunships and soldiers until you are dead or gone (hard, but a little thinner than it was: two gunships, fewer troops)
// "Heat" is the running score of violence. It only falls while nobody can see you.
export const HEAT_FOR = [0, 0.01, 2, 6, 12, 26]; // heat that earns each star (an officer killed is 3, a soldier 3.5, a civilian 1)
const SUSPICION = [0, 25, 50, 75, 100, 100];       // what the suspicion meter shows for each star
const MESSAGES = ['', 'NOTICED', 'POLICE CHASE', 'HELICOPTER INBOUND', 'THE ARMY IS COMING', 'ALL-OUT WAR'];

const CSS = `
#suspicion { display: none !important; }
#heat { display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 8px; padding: 2px 10px 3px; background: rgba(28,26,22,.88); border: 2px solid var(--cream); box-shadow: 3px 3px 0 rgba(0,0,0,.4); }
#heat .lbl { font-size: 10px; letter-spacing: 3px; opacity: .75; }
#stars { display: flex; justify-content: flex-end; gap: 2px; font-size: 21px; line-height: 1; }
#stars span { color: rgba(239,227,198,.16); -webkit-text-stroke: 1.5px rgba(239,227,198,.4); }
#stars span.on { color: #fff3d0; -webkit-text-stroke: 1.5px #1c1a16; text-shadow: 2px 2px 0 rgba(0,0,0,.6); }
#stars.searching span.on { animation: blink .5s steps(2) infinite; }
#stars.war span.on { color: #ff6a4d; }
#response { grid-column: 1 / span 2; text-align: right; font-size: 10px; letter-spacing: 3px; color: #fff3d0; text-shadow: 2px 2px 0 #000; }
#response:empty { display: none; }
#response.war { color: #ff6a4d; animation: blink 1s steps(2) infinite; }
`;

export class Wanted {
  constructor(g) {
    this.g = g; this.level = 0; this.heat = 0; this.chase = 1; this.unseen = 0; this.lastCar = null; this.quiet = 0;
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.el = document.createElement('div'); this.el.id = 'stars';
    this.el.innerHTML = '<span>★</span>'.repeat(5);
    this.note = document.createElement('div'); this.note.id = 'response';
    const label = Object.assign(document.createElement('span'), { className: 'lbl', textContent: 'WANTED' });
    document.getElementById('heat').append(label, this.el, this.note); // the stars have their own panel in the column at the top right
    this.stars = [...this.el.children];
  }

  /** Officers shoot when blood has been spilled, or whenever the city is at three stars or more. */
  get armed() { return this.level >= 3 || (this.level >= 2 && this.heat > 0); }
  get helicopters() { return this.level >= 3 ? (this.level >= 4 ? 2 : 1) : 0; }   // (two at four stars and at five: the fifth star brings tanks, not more gunships)
  get army() { return this.level >= 4; }

  addHeat(amount) { this.heat = Math.min(30, this.heat + amount); }
  /** The player killed someone: a civilian, an officer (true) or a soldier ('soldier'). */
  kill(who) { this.addHeat(who === 'soldier' ? 3.5 : who ? 3 : 1); this.g.comms?.betray(who); }
  /** Back to a clean sheet (a new life, a new day). */
  reset() { this.heat = 0; this.level = 0; this.chase++; this.unseen = 0; this.update(0); this.g.comms?.syncPrev(); }

  /** Would getting into `car` throw the police off? Only a different car, not yet used in this chase. */
  swapping(car) { return this.g.susp.value >= 25 && car !== this.lastCar && car.chaseId !== this.chase; }

  swap(car) {
    const g = this.g, s = g.susp, seen = g.copInfo.seeing > 0;
    car.chaseId = this.chase; this.lastCar = car;
    s.value = Math.max(s.floor, s.value - (seen ? 15 : 35)); s.rising = 0;
    this.heat = Math.max(0, this.heat - (seen ? 2 : 4));
    if (!seen) g.combat.officers.unseenT = 9; // nobody saw the change: they lose the trail
    g.hud.toast('NEW CAR', seen ? 'They saw you switch: awareness slightly lower' : 'Police awareness lowered');
  }

  update(dt) {
    const g = this.g, s = g.susp;
    // heat cools down only out of sight, and quickly in a hideout
    const seen = g.copInfo.seeing > 0;
    this.unseen = seen ? 0 : this.unseen + dt;
    if (g.hidden) this.heat = Math.max(0, this.heat - 2.5 * dt);
    else if (this.unseen > 8) this.heat = Math.max(0, this.heat - (0.25 + Math.min(0.5, (this.unseen - 8) * 0.03)) * dt);
    if (s.value < 25 && this.heat < 0.01) { this.heat = 0; if (this.level) this.chase++; }

    let heatLevel = 0;
    for (let i = 1; i <= 5; i++) if (this.heat >= HEAT_FOR[i]) heatLevel = i;
    const calm = s.value >= 50 ? 2 : s.value >= 25 ? 1 : 0; // quiet trouble never gets past two stars
    const level = Math.max(heatLevel, calm);
    if (level > this.level) {
      g.hud.toast('★'.repeat(level), MESSAGES[level], true); g.sound.ding();
      if (heatLevel > this.level) s.value = Math.max(s.value, SUSPICION[heatLevel]); // the police code reads the suspicion meter too
    }
    this.level = level;
    const car = g.player.inCar;
    if (car) { this.lastCar = car; if (level) car.chaseId = this.chase; }
    this.stars.forEach((star, i) => star.classList.toggle('on', i < level));
    const searching = level > 0 && this.unseen > 2;
    this.el.classList.toggle('searching', searching); // blinking: they have lost sight of you
    this.el.classList.toggle('war', level >= 4);
    const text = level >= 3 ? (level >= 4 ? 'MILITARY · AIR SUPPORT' : 'AIR SUPPORT') : '';
    if (this.note.textContent !== text) this.note.textContent = text;
    this.note.classList.toggle('war', level >= 4);
  }
}
