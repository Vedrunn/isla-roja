# Occlusion culling — design (short)

Approved by the user in chat on 2026-12-20 ("Yes, build it").

## Intent
Anything hidden behind a wall should not be drawn, nor have its picture-only updates (matrices, bones) worked out. The game is CPU-bound
(~17 ms/frame, see perf notes); in the street canyons of Havana about half of what is in the frustum is behind a facade.

## Goals / non-goals / anti-goals
- Goals: cut draw calls, shadow draws and per-part matrix work for cars, pedestrians, trees, grass tiles and buildings behind buildings.
- Non-goals: interiors (hangars, enterable buildings); the old maps (`oldmap/`, `map1972/`).
- Anti-goals: popping (something vanishing while still partly visible), missing shadows, a car or person that is simulated differently
  when hidden. Visual result must be identical; only cost changes.

## Approaches considered
1. **Software depth test on the CPU (chosen).** Each frame rasterise the nearest buildings' solid boxes into a ~160×90 depth buffer; test
   bounding spheres against it. Cheap, no latency, fits `view.sphere` / `view.caster`.
2. GPU occlusion queries: results a frame late (pop-in at corners), extra draw calls on a CPU-bound game. Rejected.
3. Precomputed per-block visibility: static only, needs a bake, cannot cover cars/people. Rejected.

## Design
- New `src/occlusion.js`: `Occluder` (low-res depth buffer, `begin(camera)`, `addBox(...)`, `visible(x,y,z,r)`), wired into `view` in
  `viewcull.js` so `view.sphere`/`view.caster` consult it.
- Occluders: the solid building boxes (footprint + height) of the herd items near the camera; each shrunk slightly so the test is
  conservative. Depth stored as the *farthest* depth of a box's covered texels (conservative), and a test uses the object's *nearest*
  depth over its screen rectangle: hidden only if every texel is covered by something nearer.
- Shadows: `caster()` already sweeps the shadow volume as spheres; an object stays drawn if any sweep sphere is not occluded.
- Never culled: the player's car, burning or burnt-out cars, anything within a few metres of the camera.
- Toggle (`view.occlusion`, console + settings if cheap) and a counter of culled things for measurement.

## Left to the builder
Resolution, near-radius for occluders, which consumers to wire first (cars, pedestrians, trees, hero buildings), measurement method
(time `G.advance(1,1/40)` as in the perf-baseline notes).
