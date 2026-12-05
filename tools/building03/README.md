# Building 03 "El Balcón" (Blender)

A weathered Havana corner building made by a procedural Blender add-on and baked for the game (`src/building03.js` puts it up;
`src/nmworld.js` finds its corners). Nothing is hand-modelled: change the add-on or its settings and run the export again.

| file | what it is |
| --- | --- |
| `havana_architecture_generator.py` | the add-on (one file): structure, damaged plaster skin over brick, corner pier, balcony slab with brackets, railing and shoring, windows and doors as linked variants, the half-ruined roof, weathering, 15+ procedural materials, an optional street / city context, cameras and sun. Its own manual and test report: `ADDON.md` |
| `export_building03.py` | the game files: the Medium geometry without bevels, a 6 m masonry plinth, one baked colour atlas (materials + AO) and three detail levels |
| `renders/` | Cycles renders of the add-on's presentation scene |

## Running

Blender 4.2 or later (tested with 5.3). It installs the add-on into the profile it runs with, so point `BLENDER_USER_SCRIPTS` at a scratch
folder if you do not want it in your own:

    blender -b --factory-startup --python export_building03.py -- havana_architecture_generator.py ../../assets/building03 4096

The 4096 px atlas takes several minutes on the CPU. Add `meta` after the atlas size to rewrite only `building03.json`.

## In the game

`B03_COUNT` (4) copies, on square street corners near houses drawn with the seed `B03_SEED` (1955). The model's frame is `findCorner`'s:
the street corner at the origin, facade A (six bays) along the first street, facade B (three bays) along the second, mirrored where the
second street turns left; at least 90 m from any other hero building and 250 m from each other (`building03Spec` in
`src/building03.js`). The walls' block is solid; the balcony slab and its shoring stand over the pavement.
