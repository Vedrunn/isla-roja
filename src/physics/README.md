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
| `skin.js` | the drawn body on the ground: no part of the skin under it, hands flat, limbs turned at their joints to get there | Ragdoll Manager |
| `occupants.js` | what a crash does to the people in and in front of the cars (other drivers can be thrown out; Calvin never is: a crash hurts or kills him in his seat) | Character and Pedestrian Physics |
| `../traverse.js`, `../player.js` | jumping, vaulting, climbing, falling | Character Physics Manager |
| `../combat.js`, `../calvinacts.js`, `../calvinmove.js` | which clip plays, and how it is mixed with the physics | Animation Controller |
| `breakables.js` | street furniture (`tools/props`) | Environmental Destruction Manager |
| `poles.js`, `../postphysics.js` | lamp posts and signs that have been hit: rigid bodies that bend over at the foot or break off it, and roll over the car | Environmental Destruction Manager |
| `hull.js`, `carshapes.js` | the real outline of every car (measured with `tests/bake-shapes.js`), crushed as it is: what bodies, posts and loose pieces meet instead of going through it | Vehicle Collision Manager |
| `water.js` | a broken hydrant: the column, what falls back, the splashes, the wet road (`tools/water` makes the pictures) | Audio and Visual Damage Manager |
| `marks.js` | bullet holes, dents, cuts, scuffs and stars in the glass, drawn by the cars' own shaders | Vehicle Damage Manager |
| `hits.js` | where exactly a ray meets a car, as bent as it is | Vehicle Damage Manager |
| `../carhits.js` | what a bullet, a fist, a boot or a blade does to what it meets: material, angle, strength | Vehicle Damage Manager |
| `../carblows.js` | Calvin strikes a car: which blow, the step in, the hand or foot on the metal | Vehicle Damage Manager |
| `crashfx.js` | sparks, dust, glass, steam, clatter | Audio and Visual Damage Manager |

## From a blow to a dent

1. `contact.js` finds how deep the other thing reaches into each strip of the side it came in by.
2. Each strip pushes back like a stiff spring up to its yield; past that it is crushed, and stays so. The energy is the area under that curve (`structure.js`).
3. The pushes, where they act, slow and turn both cars: equal and opposite, so momentum is kept, spin included. `TUNE.rebound` is how much comes back.
4. All the energy a side has taken gives its stage: stage 13 is one blow at 9.4 m/s into a wall, or several softer ones that add up to it.
5. `deform.js` bends the mesh by the strips' crush, `stages.js` says which parts are loose or gone, `parts.js` throws them.

The metal is stiffer than a real car's of 1970 on purpose: below about 7 m/s a crash marks the paint and bends nothing, at 25 m/s the nose goes in some 16 cm. The stages still count the whole blow.

## Steering

A car that is driven answers the wheel as it did before this folder existed (`car.js`); only a car nobody drives, one that tips over, and one knocked out of its way (`slid`, 2.5 s at most) slides on the four tyres of `tyres.js`. `tests/same-drive.js` compares two versions of `car.js`: it must say the same for every manoeuvre unless the steering is meant to change.

## Weapons, fists and boots on a car

1. `ballistics.js` `trace()` asks `carhits.js` `aimAt()` what a round meets: `hits.js` tests the car's own triangles, so a round over the bonnet flies on. `carblows.js` does the same for a blow.
2. `carhits.js` `shoot()` or `strike()` decides by the material (paint, chrome, glass, lamp, rubber, armour), the angle and the strength, and tells `cardamage.js`: `mark()` for what is seen, `pane()`, `smash()` and `wear()` for the harm that adds up until a window falls in, a lamp breaks or a panel lets go. A worn panel comes off sooner in the next crash.
3. `marks.js` keeps a car's marks (254 at most) in one texture for all cars, 32 cars at a time; the one not seen for longest gives up its place and gets it back when it is seen. They are stored on the car as it was made, so they stay with the metal when it bends, swings or falls off. Nothing happens from frame to frame.
4. A tyre has air (`flat`, `flatTo`), holes (`airLoss`, of the whole a second) and rubber (`rag`): `car.js` `pierce()` and `tear()`. Driven flat, it is down to the rim in some 400 m.

The noise in the marks' shader is looked up three times a mark, not in every branch: written out in every branch it made each paint shader take twice as long to build.

Not there: marks on wheel rims and hubcaps; a damage shape for motorcycles (their tyres can be shot, their bodies are hit as a box); a sound for a leaking tyre (no approved recording).

## No waiting in a crash

Whatever a crash may bring is built before the menu is up: `engines.js` `prepare(geometry, material)` for one of each kind of material, `graphics.js` `ahead(object)` for a whole object. `finishing()` then asks every program for its inputs, which is the step that made the first crash stand still. `hush()` keeps the automatic resolution and quality from changing during a crash or a death. No light may be added in play: every shader would be built again.

## Limits

At most 70 loose bodies (`Bodies.max`); they sleep when still, fade after their time, and go sooner far from the player. Ragdolls, particles and drawn street furniture have limits of their own.

## Tests

- `/tests/run.html`: the `*.test.mjs` files, in the browser (no Node needed). `cardamage` checks momentum, energy and the stages.
- `/tests/crashlab.html`: an empty place for crashes, stages, rollovers and falls. `/tests/bounce.html`: how far cars bounce off a wall.
- `/tests/battery.js`: the next five, one after the other in one page load.
- `/tests/posts.js`: posts, signs and street furniture against cars, and how deep they get into them; pictures of the water. `/tests/sink.js`: how far a falling or lying body is under the ground, and joints bent the wrong way.
- `/tests/downed.js`: the same for people who are shot, struck, blown over or run down.
- `/tests/rough-frames.js`: crashes and deaths at uneven frame rates, and (`stalls`) with the picture drawn, for frames that take too long; `/tests/where.js` says where their time goes.
- `/tests/damagelab.js`: every weapon and blow on any car in the crash lab (`all`), what glass, lamps, doors and bumpers take (`limits`), what the marks cost the graphics card (`cost`).
- `/tests/damage-game.js`: the same in the running game: `checks()` for shots, tyres, driving on them, crash and weapon damage together, going away and coming back, many cars, leaks and load; `make()` for pictures of blows.
- `/tests/crash-game.js`: crashes, people, obstacles and street furniture in the running game.
