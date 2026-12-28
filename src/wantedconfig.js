// Every number of the wanted system, in one place: what each crime is worth, who can report it, what each star brings, how the police look for you
// and how they give up. Nothing here has behaviour: wanted.js keeps the state, police.js / officers.js / response.js act on it, wantedhud.js shows it.

/** Points that earn each star. Points only ever come from crimes the police know about (wanted.js register). */
export const STAR_AT = [0, 1, 20, 60, 130, 250];
export const MAX_STARS = 5;
/** The top stars cannot be reached in one breath: at least this many seconds after the last star was added (stars 1-3 come at once). */
export const STAR_HOLD = [0, 0, 0, 0, 8, 14];

/**
 * The crimes. `points`: what it adds. `cap`: the most stars this kind of crime can lead to on its own, however often it is repeated.
 * `min`: at least this many stars, at once. `see`: how far off a witness can make it out (m, in line of sight). `hear`: how far off it is heard, sight or not.
 * `call`: seconds a bystander needs to phone it in (0: bystanders do not bother, only the police mind). `once`: counted once per victim.
 * `every`: with no victim, not counted again for this many seconds. `violent`: officers may shoot from two stars. `missed`: nobody saw it, but the man
 * is missed: his station sends somebody to look after this many seconds.
 */
export const CRIMES = {
  reckless:       { label: 'RECKLESS DRIVING',        points: 5,  cap: 1, see: 60, call: 0, every: 12 },
  crash:          { label: 'HIT ANOTHER CAR',         points: 5,  cap: 1, see: 40, call: 0, every: 8 },
  recognised:     { label: 'RECOGNISED',              points: 5,  cap: 1, see: 60, call: 0, every: 5 },
  breakIn:        { label: 'BROKE INTO A CAR',        points: 5,  cap: 1, see: 25, call: 8, once: true },
  carjack:        { label: 'CARJACKING',              points: 10, cap: 2, see: 32, call: 6, once: true },
  assault:        { label: 'ASSAULT',                 points: 4,  cap: 2, see: 28, call: 7, once: true },
  hitPed:         { label: 'HIT A PEDESTRIAN',        points: 5,  cap: 2, see: 35, call: 6, once: true },
  shots:          { label: 'SHOTS FIRED',             points: 6,  cap: 1, see: 45, hear: 70, call: 6, every: 6, violent: true },
  murder:         { label: 'MURDER',                  points: 10, cap: 4, see: 45, call: 5, once: true, violent: true },
  hitPoliceCar:   { label: 'RAMMED A POLICE CAR',     points: 8,  cap: 2, see: 60, call: 0, every: 4 },
  resisting:      { label: 'ARMED AND RESISTING',     points: 6,  cap: 2, min: 2, see: 60, call: 0, every: 10, violent: true },
  stealPolice:    { label: 'STOLE A POLICE CAR',      points: 14, cap: 3, min: 2, see: 60, call: 5, once: true },
  assaultPolice:  { label: 'ATTACKED AN OFFICER',     points: 8,  cap: 3, min: 2, see: 60, call: 5, once: true, violent: true },
  shotAtPolice:   { label: 'SHOT AT THE POLICE',      points: 10, cap: 3, min: 2, see: 60, hear: 70, call: 5, every: 8, violent: true },
  killPolice:     { label: 'KILLED AN OFFICER',       points: 28, cap: 5, min: 2, see: 60, call: 4, once: true, violent: true, missed: 14 },
  assaultArmy:    { label: 'ATTACKED A SOLDIER',      points: 8,  cap: 5, min: 3, see: 60, call: 0, once: true, violent: true },
  killArmy:       { label: 'KILLED A SOLDIER',        points: 28, cap: 5, min: 3, see: 60, call: 0, once: true, violent: true, missed: 14 },
  destroyPolice:  { label: 'DESTROYED A POLICE CAR',  points: 30, cap: 5, min: 3, see: 80, hear: 120, call: 4, once: true, violent: true, missed: 14 },
  shotAtHeli:     { label: 'SHOT AT A HELICOPTER',    points: 10, cap: 4, min: 3, see: 120, hear: 120, call: 0, every: 8, violent: true },
  downHeli:       { label: 'SHOT DOWN A HELICOPTER',  points: 45, cap: 5, min: 3, see: 200, hear: 250, call: 4, once: true, violent: true, missed: 6 },
  tankFire:       { label: 'TANK FIRE',               points: 25, cap: 5, min: 3, see: 120, hear: 200, call: 4, every: 4, violent: true },
  explosion:      { label: 'EXPLOSION',               points: 14, cap: 4, min: 2, see: 90, hear: 140, call: 5, every: 3, violent: true },
  alarm:          { label: 'ALARM RAISED',            points: 20, cap: 2, min: 2, see: 0, call: 0, every: 1 },
  bankRobbery:    { label: 'BANK ROBBERY',            points: 60, cap: 3, min: 3, see: 0, call: 0, every: 30 },
  vaultRobbery:   { label: 'THE PAYROLL VAULT',       points: 250, cap: 5, min: 5, see: 0, call: 0, every: 30, violent: true },
};

/**
 * What each star brings. `cars`: patrol cars kept in play; `after`: how many of them (the nearest) go after you, the rest stay on their beat.
 * `foot`: officers on foot at once; `backup`: seconds between reinforcements on foot, while they know where you are and you are not in a fast car (FOOT_SPEED); `backupMax`: how many of them near you before no more are sent.
 * `crew`: officers who get out of a patrol car that catches up. `helis`, and `fuel`: seconds one stays over you, and seconds with none, once they have all gone, before the next come (the gap in which they can be lost); `army` [trucks, jeeps, tanks], `soldiers` (most at once), `soldierEvery`: the heavier forces.
 * `speed`: how fast a patrol car goes after you (m/s). `intercept`: seconds of your road ahead that the cars behind the first ones cut off (0: everybody just follows).
 * `ram`: how many cars may push yours. `box`: cars try to get alongside and ahead. `block`: a roadblock is put on your road this often (s, 0: never).
 * `lose`: seconds out of everybody's sight before they admit they have lost you. `search`: seconds of searching before this star is dropped.
 * `radius`: how far from where you were last known they look (m), at first and at the end of the search. `tips`: calls from bystanders who spot you during a search.
 */
export const RESPONSE = [
  { name: '',                cars: 2, after: 0, foot: 6, backup: 0,   backupMax: 0, crew: 0, helis: 0, fuel: [0, 0], army: null,      soldiers: 0,  soldierEvery: 0,   speed: 11, intercept: 0, ram: 0, box: false, block: 0,  lose: 0,   search: 0,  radius: [0, 0],    tips: 0 },
  { name: 'POLICE ALERTED',  cars: 3, after: 2, foot: 6, backup: 0,   backupMax: 0, crew: 1, helis: 0, fuel: [0, 0], army: null,      soldiers: 0,  soldierEvery: 0,   speed: 23, intercept: 0, ram: 0, box: false, block: 0,  lose: 2,   search: 14, radius: [30, 60],  tips: 0 },
  { name: 'POLICE CHASE',    cars: 4, after: 4, foot: 6, backup: 9,   backupMax: 2, crew: 2, helis: 0, fuel: [0, 0], army: null,      soldiers: 0,  soldierEvery: 0,   speed: 27, intercept: 0, ram: 0, box: false, block: 0,  lose: 2.5, search: 17, radius: [40, 85],  tips: 0 },
  { name: 'AIR SUPPORT',     cars: 5, after: 5, foot: 7, backup: 6.5, backupMax: 4, crew: 2, helis: 1, fuel: [38, 30], army: null,      soldiers: 0,  soldierEvery: 0,   speed: 30, intercept: 5, ram: 1, box: false, block: 0,  lose: 3,   search: 20, radius: [50, 120], tips: 1 },
  { name: 'THE ARMY IS IN',  cars: 6, after: 6, foot: 8, backup: 5.5, backupMax: 5, crew: 2, helis: 2, fuel: [45, 24], army: [2, 1, 0], soldiers: 10, soldierEvery: 6,   speed: 32, intercept: 6, ram: 1, box: true,  block: 40, lose: 3.5, search: 23, radius: [60, 150], tips: 1 },
  { name: 'ALL-OUT WAR',     cars: 6, after: 6, foot: 9, backup: 4.8, backupMax: 5, crew: 2, helis: 2, fuel: [50, 18], army: [2, 2, 1], soldiers: 14, soldierEvery: 3.5, speed: 33, intercept: 7, ram: 2, box: true,  block: 28, lose: 4,   search: 26, radius: [70, 180], tips: 2 },
];

/** Nobody is sent on foot after a car faster than this (m/s): the cars and the helicopter deal with it. */
export const FOOT_SPEED = 8;

/** How they look for you. */
export const SEARCH = {
  stepDown: true,       // the search is wound down star by star; false: all the stars go at once when it is over (as in GTA V)
  farRate: 2,           // the clock runs this much faster while you are outside the area they search
  hideRate: 4,          // ... and in a hideout nobody saw you go into
  arrive: 45,           // a unit this near the reported place has arrived (m)
  arriveMax: 20,        // the clock of a reported crime starts once somebody has arrived, or after this long
  swapCut: 0.55,        // what is left of the clock after a change to a car they do not know, out of sight (once per search)
  tipRange: 14, tipLook: 3, tipCall: 5, tipBack: 6,   // a bystander who has you in sight this near, for this long, calls it in after this long; the clock goes back this much
};

/**
 * What a unit can make out. `range`: how far in a chase; `calm`: how far when nobody is wanted; `near`: this close it does not have to be looking your way; `cos`: half the width of its view.
 * `notice`: seconds a sighting takes to become certain, right beside it and at the edge of its range (a chase going on: `keep`).
 */
export const SIGHT = {
  car:     { range: 62, calm: 60,  near: 16, cos: 0.35 },
  army:    { range: 80, calm: 60,  near: 20, cos: 0.2 },
  officer: { range: 50, calm: 30,  near: 7,  cos: 0.35 },
  soldier: { range: 58, calm: 30,  near: 9,  cos: 0.3 },
  heli:    { range: 90, calm: 0,  near: 40, cos: -1 },
  every: 0.12,          // seconds between two looks of one unit (the ray through the city is the cost)
  notice: [0.2, 1.5], keep: 0.12, fade: 0.8,
  unknownCar: 2.4,      // times longer in a car they do not connect with you, and
  unknownRange: 0.45,   // this much of the range
  crouch: 0.7, pilot: 1.9,
  alert: 1.6, hot: 4,   // seconds in plain view before a man the city looks for (a mission's alert) or a hot cargo is recognised, with no stars
};

/** An arrest: how near an officer or a car has to be, how slow you are, and for how long. Only while nobody has permission to shoot. */
export const ARREST = { foot: 2.8, car: 7, speed: 2.5, walk: 1.8, time: 2.2, resist: 2.5 };
/** Reckless driving in front of the police: how fast is too fast (m/s), and how long they watch before they mind. */
export const TRAFFIC = { speed: 22, walk: 4, slip: 5, time: 2.4, crash: 5 };
