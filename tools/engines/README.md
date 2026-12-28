# The engines under the bonnets

Four models, built and baked by Blender, shown by `src/physics/engines.js` when a bonnet is open or gone:

| file | what | cars |
|---|---|---|
| `v8.glb` | American V8 | the big Americans, the muscle car |
| `i6.glb` | straight six | '53 Chevrolet |
| `i4.glb` | four in line | Volga |
| `bay.glb` | the bay: inner wings, bulkhead, battery, wiring | all of them |

    blender -b --factory-startup -t 8 -P tools/engines/build.py -- v8 2048 preview

`v8 | i6 | i4 | bay`, then the size of the maps; `preview` also renders pictures into `renders/`. It writes `assets/engines/<name>.glb` with colour, normal and occlusion/roughness/metal maps inside.
`kit.py` has the shapes and the materials (wear on the edges, oil in the hollows, rust, dust on top), which are worked out from the shape and then baked. `tools/props` uses the same kit.
