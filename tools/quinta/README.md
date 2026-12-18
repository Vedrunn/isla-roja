# La Quinta (Blender)

A big two-storey eclectic villa of about 1915 gone to ruin in a poor quarter, after the user's photo, with its whole lot: the game
puts three of them in the Zona Industrial among the ruins (`src/quinta.js`, placed by `src/nmworld.js` at `SITES.quintas` in
`src/nmdata.js`). Nothing is hand-modelled or scanned: change a script and run it again.

| file | what it does |
| --- | --- |
| `quinta.py` | the model: the main block (portico of six fluted columns, balcony with a broken balustrade mended with an iron pipe, pedimented windows, cornice, attic with pedestals and a scrolled crest), the one-storey left wing with the pale blue door, the two-storey right wing fallen to the brick, the concrete annex, the neighbour's plank shack, the block shed, the yard (half-fallen front wall, chain-link on concrete posts, broken path slabs, rubble, drums, blocks, the sedan on blocks, poles and cables, the tank, washing) |
| `mats_quinta.py` | the procedural materials (lime stucco with peel, brick, crust and damp; brick; concrete; rusting metal; painted boards; the yard's dirt; tiles; weeds; rubble) |
| `render_quinta.py` | preview renders (EEVEE) to `renders/` |
| `export_quinta.py` | the game files in `../../assets/quinta` |

It uses the shared helpers in `../buildings` (`geo.py`, `parts.py`, `ornament.py`, `materials*.py`).

## Running

Blender 5.x, nothing else needed.

    blender -b --factory-startup --python-exit-code 1 --python render_quinta.py      # SHOTS=photo,front,aerial,yard,back,portico SCALE=0.5 LEVEL=near|mid|far
    set PACK_SHAPE=CONCAVE
    blender -b --factory-startup --python-exit-code 1 --python export_quinta.py      # about 15 minutes on the CPU; META=1 rewrites only quinta.json;
    # NORMAL_ONLY=1 re-bakes only the normal map (half a minute) onto the same layout; NGAIN sets its depth (5 by default)

## What the export writes

- `quinta.bin`, `quinta_mid.bin`, `quinta_far.bin`: IRM1 (`src/meshbin.js`), group 0 opaque, 1 glass, 2 chain-link (its UVs are metres:
  the game draws its own wire pattern there). The levels are made by construction, not decimation: every part of `quinta.py` goes into
  a detail class (core: every level; near: near and mid; fine: near only; far: the far level's cheap stand-ins).
- `quinta.jpg` (4096): the materials baked with their own grime, under baked ambient occlusion. Ring-shaped islands (parapet tops,
  soffits) are cut into faces before packing, and the many small repeated parts (louvres, balusters, rubble, weeds, iron, glass) share
  one patch per material, baked from a lone card far below the lot, so the walls get about 68 texels a metre.
- `quinta_nor.jpg` (2048): the materials' relief as a tangent-space normal map.
- `quinta.json`: the lot's half-sizes and origin, the solids (`[x0, z0, x1, z1, top, on the map]`), the decks (the portico and its
  steps), the palms and bushes (the game plants its own), the gate (where the game builds steps down to the pavement).

Frame: metres, y up, the lot's middle at the origin, the street side on +z (Blender's -y).
