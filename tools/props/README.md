# The street furniture that breaks

An ash can, a crate, an oil drum, a hydrant and a bench, modelled as the pieces they break into (27 of them, one shared set of maps). `src/physics/breakables.js` plants them along the kerbs and breaks them.

    blender -b --factory-startup -t 8 -P tools/props/build.py -- 2048 preview

Writes `assets/props/street.glb`. A piece is called `<kind>.<piece>`; its origin is the foot of the whole thing. To add a kind: build it here, and give it a line in `KINDS` (breakables.js): how fast a car
must be to break it, what that costs the car (joules), its box and its weight.
