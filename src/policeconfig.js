// Every number of how the police officers on foot fight (policeai.js), in one place, as wantedconfig.js has those of the wanted level. Nothing here has behaviour.
// They are read afresh every frame: G.combat.officers.ai.cfg.WARNING.aim = 3 in the console changes the game that is running.
// Soldiers are not police: officers.js moves them as it always did, and none of this is about them.

/**
 * The warning. The first officer who makes him out shouts at him and holds his gun on him; nobody shoots until he gives them reason to: he fires, points his
 * gun at one of them, or runs. If he stands still with his gun down they come and arrest him, whatever the stars. (Whether they may shoot at all is still up
 * to the stars: wanted.js lethal.)
 */
export const WARNING = {
  on: true,            // false: no warning, they shoot as soon as the stars let them
  range: 32,           // no further off than this (m): from beyond it they come nearer first
  aim: 1.5,            // each of them stands and holds his gun on him this long when he first makes him out (s)
  again: 2.5,          // two shouts are never closer together than this (s): four officers are not four messages
  // running
  run: 3.2,            // faster than this on foot is running (m/s: he walks at 2, runs at 5.6)
  driveOff: 4.5,       // and in a car this is driving off
  runGrace: 1,         // he may still be running for this long after the first shout (s): time to take it in, and to stop
  bolt: 0.25,          // once he has stopped, this much running is enough (s)
  // aiming at them
  cone: 0.16,          // his gun points at an officer if it is no further off him than this (radians), or
  body: 0.8,           // passes this near him (m)
  aimRange: 45,        // (m)
  aimHold: 0.3,        // for this long (s): sweeping over him is not aiming at him
  // shooting
  hear: 70,            // a shot of his is reason enough for any policeman this near, whatever he fired at (m)
  react: [0.2, 0.6],   // seconds from the reason to an officer's first shot
  // standing still
  approach: 3,         // with their guns on him they come up to arrest him at this pace (m/s)
  giveUp: 1.5,         // after a fight: standing still this long with no gun in his hand (or stopped, off the throttle) is giving himself up (s)
};

/** Crimes that end the talking at once when the police see or hear them (wantedconfig.js CRIMES). */
export const PROVOKES = new Set(['shots', 'shotAtPolice', 'assaultPolice', 'killPolice', 'destroyPolice', 'assaultArmy', 'killArmy', 'shotAtHeli', 'downHeli', 'murder', 'explosion', 'tankFire']);
