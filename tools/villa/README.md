# Architectural Generator: Havana Loggia Villa (Blender add-on)

A single-file, installable Blender add-on (`architectural_generator.py`, ~3,700 lines) that builds a detailed, weathered two-storey classical villa from the reference photograph. The building has a raised podium, a double loggia with slender Tuscan columns, a balcony with a genuinely curved corner, turned stone balustrades, broad exterior stone stairs, a yellow-framed side entrance with an interior stair, arched timber doors, a heavy cornice with modillions, a parapet with an attic, and a fully procedural material and weathering library.

Developed and tested on **Blender 5.3.0** (Windows). It uses only stable `bpy`/`mathutils`/`numpy` APIs and `bl_info`, and declares a minimum of 4.2.

---

## 1. Installation

1. **Save** `architectural_generator.py` anywhere on disk (do not unzip or rename the inside, it is a plain `.py`).
2. In Blender: **Edit → Preferences → Add-ons**. Click the **⌄ dropdown** (top-right) → **Install from Disk…** and pick the file.
3. **Enable** it: tick *Architectural Generator (Havana Loggia Villa)* in the list (search "Architectural").
4. **Find the interface:** in the 3D Viewport press **N** to open the sidebar → tab **ARCHITECTURAL GENERATOR**.
5. **Generate:** click **Generate Building**. The asset appears at the world origin (or at the 3D cursor if *Place at 3D Cursor* is on). The scene camera is switched to `CAM_Hero_ThreeQuarter`.
6. **Adjust parameters** in the *Architecture*, *Detail & Weathering* and *Options* sub-panels.
7. **Regenerate:** click **Regenerate**. The previous result (objects, meshes, collections) is deleted first, so nothing is ever duplicated.

---

## 2. Controls

### Main buttons
| Button | What it does |
|---|---|
| **Generate Building** | Builds the asset with current settings (replaces an existing one). |
| **Regenerate** | Deletes and rebuilds from current parameters. |
| **Delete** | Removes every generated object, mesh, curve, camera, light and collection. |
| **Randomize Details** | New seed → new door/shutter states, block bond, damage, debris, plants, then regenerates. |
| **Reset Parameters** | Every slider/toggle back to its default. |
| **Create Preview** | Switches to the Preview preset and generates (about 1 s). |
| **Final Quality** | Switches to Ultra, generates, and configures Cycles (256 samples, denoise, AgX). |

The box under the buttons reports the last result (preset, object count, faces, time), or the failure reason.

### Architecture
Building width / depth / height (roof level), floor height (ground storey), wall thickness, column radius, **column height** (0 = fill the storey; smaller values raise the columns on stone pedestals), number of front columns, **balcony depth**, **balcony curvature** (corner radius, 0 = square corner), baluster spacing, stair width, **stair height** (podium height the stairs climb), doors per floor (loggia facade), windows per side facade, cornice size, parapet height, attic height.

If values conflict, the generator adjusts them safely and reports a warning, e.g. *"Stair width limited to 1.85 m by the column spacing"*, *"Building depth raised to fit the interior stair"*.

### Detail & Weathering
| Slider | Drives |
|---|---|
| Decorative Density | dentils, modillion spacing, pilasters, quoins, parapet panels, plants |
| Surface Damage | cornice/rail **edge erosion geometry**, missing & broken balusters, missing louvre slats, exposed-brick spalls, plaster cracks & loss in shaders, debris |
| Weathering | run-off streaks under ledges, discoloration patches, rising damp, rust |
| Material Variation | per-block colour/warmth variation (per-vertex `arch_rand` attribute), mottling |
| Wood Aging | sun bleaching and peeling paint revealing grey timber |
| Stone Irregularity | block/coping jitter, column lean, step wear and chipped nosings |
| Dirt Accumulation | AO cavity dirt, dust on upward faces, grimy glass, ground grime decals |

### Quality presets
| Preset | Geometry | Detail | Shaders | Typical result* |
|---|---|---|---|---|
| **Preview** | 6 seg/90° arcs, 8-seg balusters, 12-seg columns, simple profiles | no ashlar blocks, flat louvres, no bevels | no AO/bump/cracks | 106k faces, ~1 s |
| **Medium** | 10 seg arcs, 14-seg lathes | ashlar blocks, louvres, bevel ×1, weighted normals, erosion | AO, bump, cracks | 145k faces (587k tris evaluated) |
| **High** (default) | 16 seg arcs, 32-seg columns | + dentils, full profiles, bevel ×2 | full | 182k faces (1.0M tris) |
| **Ultra** | 24 seg arcs, 48-seg columns, 0.18 m sweep resampling | + densest erosion, 7-slice worn steps, bevel ×3 | full | 226k faces (1.7M tris), ~3.5 s |

\*Measured on the test machine with default parameters. *Geometry Detail* (0.4–2.0) further scales curve resolution within a preset.

### Options
Facade orientation (live rotation of the whole asset via the `AG_ROOT` empty), place at 3D cursor, generate materials, environmental props, separate collections, cameras, lighting setup, atmospheric haze (world volume; slower in Cycles).

---

## 3. Scene organisation

Everything is parented to the empty **`AG_ROOT`** and stored under the collection `ARCHITECTURAL_GENERATOR`:

`BUILDING_STRUCTURE` (walls with real openings, slabs, podium, ceilings/joists, interior) · `FACADE_DETAILS` (ashlar, pilasters, quoins, surrounds, keystones, hoods, socle) · `COLUMNS` (linked duplicates of two shared meshes) · `BALCONIES` (entablature, beams, dentils, balustrades) · `STAIRCASES` (main, side, interior + raking balustrades) · `WINDOWS_AND_DOORS` (one editable object per opening, with custom props `ag_style`, `ag_open_angle`) · `ORNAMENTS` (crowning cornice, modillions, parapet, dies, attic) · `MATERIAL_DETAILS` (brick spalls, grime decals, debris) · `ENVIRONMENTAL_PROPS` (street, sidewalk, fence & gates, neighbours, utility pole, editable cable **curves**, tanks, roof hut, plants, laundry, equipment) · `LIGHTING_AND_CAMERAS` (sun, bounce, 4 cameras).

Cameras: `CAM_Hero_ThreeQuarter` (default, shows the curved corner), `CAM_Front_Elevation` (vertical lines kept parallel via lens shift), `CAM_Reference_Match` (approximates the photo's viewpoint), `CAM_Balcony_Detail`.

Materials (all procedural node graphs, no image files): `AG_Limestone`, `AG_Plaster`, `AG_StoneWeathered`, `AG_MasonryStained`, `AG_WoodPainted`, `AG_WoodDark`, `AG_PaintRed`, `AG_PaintYellow`, `AG_MetalWeathered`, `AG_Glass`, `AG_GlassStained`, `AG_Grime`, `AG_ConcreteMortar`, `AG_PlasterWaterStained`, plus brick, cement floor tile, roof, asphalt, sidewalk, soil, plant, tanks, cloth, cable, neighbour plaster and interior. Materials are rebuilt in place on regeneration, so you never get `.001` copies.

---

## 4. Reference analysis (Stage 1) → construction decisions

| Observed in the photo | How it is built |
|---|---|
| Raised ground floor reached by a broad central stair | Podium (rounded-rect prism) with banded-rustication socle sweep; stair bay widened ×1.5 so the stair fits between columns; individual lofted steps with worn bullnoses; cheek walls with coping and raking turned balustrades; newels with ball finials |
| Double loggia, slender columns (≈11:1) | Tuscan columns: square plinth, torus, apophyge, entasis shaft, astragal, annulets, ovolo echinus, square abacus; base sits exactly on the floor and abacus under the beam (verified in tests) |
| Projecting balcony that **curves** around the front-left corner, cornice curving above | All slab/cornice/parapet/balustrade paths are built from a true arc (6–24 segments per 90°); the corner column stands on the arc at 45° and its abacus follows the tangent |
| Stone balustrades with turned balusters | Vase-profile lathed balusters with square blocks, moulded base rail and handrail sweeps, pedestals at ends, gaps at stairs |
| Beamed loggia ceilings | Dark timber joists + boards under the roof slab (lengths follow the curve), plastered cross-beams under the balcony slab, coves at the wall |
| Heavy crowning cornice, layered roofline | Multi-member cornice sweep (fascias, bed mould, deep corona, cyma recta), S-scroll modillions, parapet with dies above every column, raised central attic with cartouche |
| Arched doors, dark red/brown paint, louvres | Real wall openings with reveals and arched soffits; frame, transom, radial fanlight (half plain, half muted stained glass), raised panels, angled louvre slats, hinges, lever handles; per-opening open angles |
| Yellow-framed entrance with stair visible behind | Wide yellow architrave + stone frame + yellow lintel cornice; leaves open; a real interior stair rises behind it to the upper floor (stairwell hole in the slab) |
| Rectangular ashlar, stains, cracks, dirt | Individually chamfered, jittered blocks in running bond, clipped around openings, with spandrel plates around arches; shaders add run-off streaks under each ledge, rising damp, AO dirt, cracks, plaster loss |
| Water tanks on the upper veranda, cables, weeds, laundry, gate, neighbours | Ribbed tanks (green/white striped and blue), catenary cable curves from a utility pole, weed tufts on ledges and stairs, laundry draped over the balustrade, iron fence with spear finials and gates, grey context buildings |

### Details inferred (not visible in the photo)
- **Plan depth, side and rear facades:** windows with iron grilles (lower) and French doors with balconettes (upper), quoins, downpipes, AC unit. Rear: simple windows.
- **The left end of the loggia** is open and returns to the facade wall. The **right end** is closed by a wall carrying the upper-floor window that is visible obliquely in the photo.
- **Side-entrance stair geometry** (parallel flight in a bay under the continuous balcony slab), the **interior stair**, room partitions, and the **roof** (flat azotea, access hut, tanks).
- **Exact dimensions:** derived from proportions (storey ≈ 4.6 m, podium ≈ 1.65 m, columns ≈ 3.96 m), not measured.
- **The gate plaque** is blank because the photo's text is not reliably legible.

---

## 5. Verification report (Stage 8)

### What was actually tested (automated, Blender 5.3.0, background mode)
The test script installed the add-on through `preferences.addon_install` (the same code path as *Install from Disk*), enabled it and drove every operator. Result: **61 / 61 checks passed** (last run after the final code changes):
- Install, enable and disable; Scene property and sidebar panel registered.
- Generation succeeds at **Preview, Medium, High and Ultra**: no empty meshes, 0 zero-area faces, every material slot filled.
- **Regeneration does not duplicate** objects, `.001` names or materials. **Delete** leaves no objects and no orphan meshes.
- **Randomize** changes the seed and builds. **Reset** restores defaults. **Preview** works. **Orientation** updates live.
- Parameter variants build without errors: wide building with a square corner, no props, no materials and a single collection; narrow building with a large curve, short columns on pedestals and an over-wide stair (it clamps and warns).
- All 10 collections exist and are populated. Columns are linked duplicates (2 meshes, 10 objects).
- **The curved balcony is genuinely curved** (48 distinct vertex angles around the arc centre at Preview).
- **Columns connect:** the lower column base is at podium level (1.650 m) and the top meets the beam underside (5.610 m).
- **The main stair spans ground to podium.**
- **Consistent face winding** (bmesh edge-direction test) on slabs, podium and stair.

### Visual review (renders, EEVEE and Cycles)
I rendered from the hero, reference-match, balcony close-up, stair, side-entrance, rear, roof and top views, and fixed what they revealed: a vector-dimension bug, a stair squeezed by the column spacing, a cold and grey look, cartoonish cracks, oversaturated stained glass, orange rust, too-blue neighbours, and a ground plane that was too small. Renders are in `renders/`.

### Known limitations (honest list)
- **Live-editable vs. procedural:** objects are plain meshes (editable), not a Geometry Nodes rig. Changing a parameter needs *Regenerate*, and manual edits are lost when you regenerate.
- **Per-opening configuration** is through seed and global settings plus each object's own transform/mesh. There is no per-opening UI list.
- **Chipped edges** come from profile erosion, block jitter and step-nosing wear, plus shader bump. There are no boolean chips.
- **Bevel node and edge wear** use AO and bump, which work in both engines. Cycles-only curvature masks were deliberately not used.
- **The roof and interior are simplified** (they are not hero surfaces).
- **The context buildings are simple massing** with openings.
- **Performance:** the first EEVEE render compiles ~30 shaders, which took about 2.5 minutes on the test machine's integrated GPU; later frames take about 6 s. Ultra evaluates to about 1.7M triangles.
- **Not tested:** Blender versions other than 5.3, macOS/Linux, interactive viewport frame rates, and GPU Cycles.

---

## In Isla Roja

The game's **Villa del Vedado** (`src/villa.js`) is this add-on's default building (seed 1924), baked by `export_villa_for_game.py`:

```
blender -b --factory-startup --python export_villa_for_game.py -- architectural_generator.py ../../assets/villa 4096
```

- **What goes in:** the Preview preset's geometry with the materials built at the High shader level, the house with its fence, tanks, plants and laundry. The street, the neighbouring buildings and the cables to the neighbours' poles are left out.
- **The texture:** everything is unwrapped into one 4096 atlas. The big surfaces get about 36 texels per metre and the small parts about a third of that. The materials' colour (with their streaks, damp and cavity dirt) is baked under baked ambient occlusion into `villa.jpg`.
- **The meshes:** three decimated levels in the game's `IRM1` format (`villa.bin`, `villa_mid.bin`, `villa_far.bin`). Group 0 is opaque and group 1 is glass.
- **The layout:** `villa.json` holds the lot's half-sizes, the export's origin and the solid parts (the house, the two stairs and the fence with its gateways open), in the game's frame: metres, y up, the street side on +z.
- **In the game:** the villa takes a level lot by a street near its spot in Vedado (`SITES.villa` in `nmdata.js`), the houses there make way, and up close the city's stone scans (`stone.js`) add grain, relief and roughness under the baked colour.
- **Layout only:** to rewrite only `villa.json` (the layout) after a change, add `meta` as the last argument.
