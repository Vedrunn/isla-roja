# Crashes, damage and bodies

How a crash goes through these files, and which of them is which manager.

| File | What it is | In the brief |
|---|---|---|
| `vehicles.js` | moves every car in steps of 1/120 s | Vehicle Physics Manager |
| `tyres.js`, `rollover.js` | grip, slip and load of each tyre; cars that go over | Vehicle Physics Manager |
| `contact.js` | two outlines that overlap push each other with the force it takes to crush them | Vehicle Collision Manager |
| `structure.js` | the metal: each side of a car in strips, each with its own crush so far | Vehicle Damage Manager |
| `stages.js` | 30 stages per side, and which part gives at which | Vehicle Damage Manager |
| `deform.js` | the crushed strips, turned into dents, creases and scraped paint on the mesh | Vehicle Deformation System |
| `parts.js`, `bodies.js` | what comes off, and how it falls, rolls and comes to rest | Component Detachment System |
| `../cardamage.js` | one car's damage as it is drawn: panels, lamps, glass, smoke | Glass and Window Destruction System |
| `engines.js` | the engine under a bonnet that is open or gone (`tools/engines`) | |
| `joints.js`, `ragdoll.js` | a falling body: joints that bend as far as a person's do, muscles that brace | Ragdoll Manager |
| `occupants.js` | what a crash does to the people in and in front of the cars | Character and Pedestrian Physics |
| `../traverse.js`, `../player.js` | jumping, vaulting, climbing, falling | Character Physics Manager |
| `../combat.js`, `../calvinacts.js`, `../calvinmove.js` | which clip plays, and how it is mixed with the physics | Animation Controller |
| `breakables.js` | street furniture (`tools/props`) | Environmental Destruction Manager |
| `crashfx.js` | sparks, dust, glass, steam, clatter | Audio and Visual Damage Manager |

## From a blow to a dent

1. `contact.js` finds how deep the other thing reaches into each strip of the side it came in by.
2. Each strip pushes back like a stiff spring up to its yield; past that it is crushed, and stays so. The energy is the area under that curve (`structure.js`).
3. The pushes, where they act, slow and turn both cars: equal and opposite, so momentum is kept, spin included. `TUNE.rebound` is how much comes back.
4. All the energy a side has taken gives its stage: stage 13 is one blow at 9.4 m/s into a wall, or several softer ones that add up to it.
5. `deform.js` bends the mesh by the strips' crush, `stages.js` says which parts are loose or gone, `parts.js` throws them.

The metal is stiffer than a real car's of 1970 on purpose: below about 7 m/s a crash marks the paint and bends nothing, at 25 m/s the nose goes in some 16 cm. The stages still count the whole blow.

## Limits

At most 70 loose bodies (`Bodies.max`); they sleep when still, fade after their time, and go sooner far from the player. Ragdolls, particles and drawn street furniture have limits of their own.

## Tests

- `/tests/run.html`: the `*.test.mjs` files, in the browser (no Node needed). `cardamage` checks momentum, energy and the stages.
- `/tests/crashlab.html`: an empty place for crashes, stages, rollovers and falls. `/tests/bounce.html`: how far cars bounce off a wall.
- `/tests/crash-game.js`: crashes, people, obstacles and street furniture in the running game.
