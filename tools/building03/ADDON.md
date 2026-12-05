# Havana Architecture Generator (Weathered Corner Building): Blender add-on

`havana_architecture_generator.py` is a single installable file of about 5,500 lines. It procedurally builds a weathered Havana colonial **corner building** from the reference photograph, as a complete 3D building with a rear, interior slabs and a roof. It also builds an optional street, city context, presentation cameras and sun-and-sky lighting, plus a 1950s sedan as a separate asset.

It was developed and tested on **Blender 5.3.0** (Windows, headless). It uses only `bpy`, `mathutils` and `numpy`, and no `bpy.ops` for geometry. `bl_info` declares a minimum of Blender 4.2.

Final Cycles renders are in `renders/`.

---

## 1. Photograph analysis and construction plan

**What the photo shows:** a three-storey, flat-roofed corner building of plastered brick, about 21 m by 12.6 m. Two street facades meet at a sharp, square corner pier.

**Ground floor (utilitarian):**
- Commercial openings with rolled-up metal shutters.
- Timber doors with fanlights, a barred window and an entrance.
- A heavy socle darkened by rising damp and dirt.

**Balcony slab:** a thick projecting concrete slab over the ground floor wraps the corner. It has:
- a moulded fascia and a chipped, eroded edge with exposed rebar;
- concrete brackets underneath, including a diagonal bracket at the corner;
- a continuous iron railing, partly missing or bent;
- tubular iron posts and timber props shoring it from below.

**Upper storeys:**
- Tall recessed timber openings, each with a frame, a transom fanlight and two leaves. The leaves are louvred persianas, panel-and-louvre or glazed casements, and they hang open, ajar, closed or missing.
- Pilasters and string courses divide the bays.
- Rusticated quoins wrap the corner, under a projecting crown cornice.

**Rooftop (partially ruined):** parapets with broken stepped brick tops, and the remains of a lost upper floor at the corner (ruined walls with empty openings, column stubs with rebar). It also has a stair hut, a rooftop room, water tanks, an antenna and laundry.

**Weathering (spatially believable):**
- Plaster is lost down to brick where water acts: at the base (rising damp), under every ledge, around openings, at the corner and in hotspots.
- Run-off streaks fall under every ledge.
- There are repair patches, cavity dirt, sun-faded paint, rust, plants growing out of the masonry, and debris.

**Construction plan (how the code builds it):**

1. Layout and opening plan:
   - `compute_layout` sets the levels (balcony top and fascia, string courses, cornice), the bays and the pilasters.
   - `plan_openings` sets the kind of every opening per facade and floor.
2. **Structure:** core masonry walls with real holes (brick exterior), slabs, interior partitions, the rear wall and the party wall.
3. **Facade skin:** a separate plaster layer cut by marching squares from a damage field. The field is multi-octave noise plus the attractors listed above. Where plaster is lost, the brick underneath shows, and the hole has a real plaster thickness at its edge.
4. Details:
   - window surrounds, pilasters, the socle and repair patches;
   - brick relief (Ultra only);
   - the corner pier, guard stone, enamel plates and lantern.
5. **Cornice system:** sweeps with an erosion callback for the balcony slab, string courses and crown cornice, plus brackets (linked duplicates), railings and shoring.
6. **Windows and doors:** a seeded variant pool for each size class. Each opening gets a linked duplicate of one variant, randomly mirrored.
7. **Rooftop:** parapets, the ruin, the stair hut, room, tanks, antenna and laundry.
8. **Weathering props:** debris, grime decals and vegetation.
9. **Environment (optional):**
   - the corner street with a tiled sidewalk and a rounded curb, a lamp, a sign, a utility pole and cables;
   - neighbouring buildings with real openings, shutters, balconies and brick patches;
   - a city grid of blocks around them;
   - the car;
   - cameras and lighting.

---

## 2. Installation

1. In Blender, go to **Edit → Preferences → Add-ons**, click **⌄** (top right), choose **Install from Disk…** and pick `havana_architecture_generator.py`.
2. Enable *Havana Architecture Generator (Weathered Corner Building)*.
3. In the 3D Viewport, press **N** and open the sidebar tab **HAVANA ARCHITECTURE GENERATOR**.
4. Click **Generate Building**. The corner is at the world origin, or at the 3D cursor if *Place at 3D Cursor* is on.

---

## 3. Usage

### Buttons (main panel)
| Button | Effect |
|---|---|
| Generate Building | Builds the building with the current settings and replaces any earlier result. |
| Regenerate | Deletes, then rebuilds; nothing is duplicated. |
| Delete | Removes every generated object, mesh, curve, camera, light, collection and unused `HV_` material, and restores the scene's previous world. |
| Randomize Details | Picks a new seed (new plaster losses, window states, shop uses, breaks and debris), then regenerates. |
| Reset Settings | Restores every property to its default. |
| Generate Preview | Switches to the Preview preset and generates (under 1 s). |
| Generate Final Quality | Switches to Ultra, generates, and sets Cycles (256 samples, denoise, AgX). |
| Generate Presentation Scene | Turns on props, car, cameras and sun; sets up Cycles and looks through the hero camera. |

The box under the buttons shows the last result: preset, object and face counts, time, and any notes.

### Panels
- **Quality & Seed:** Preview, Medium, High or Ultra; the seed; and *Geometry Detail* (0.4–2), which scales curve resolution and cell size within a preset.
- **Building Dimensions:** width (facade A), depth (facade B), height, floor height, number of floors, wall thickness, corner pier width, rooftop ruin height, parapet height, balcony projection, cornice projection and thickness, and orientation.
- **Facade:** window count on A and on B, window width, height and spacing, recess depth, frame thickness, glass divisions, and the shutter configuration (Mixed, Closed, Open or Glazed). It also sets the door and ground-opening sizes, and the facade divisions (none, pilasters, bands, or both).
- **Cornice & Balcony:**
  - projection and slab thickness, moulding complexity;
  - bracket count (0 = automatic), width and height;
  - **corner transition** (Square, Chamfer or Rounded) and its radius;
  - edge deterioration, railing extent, and the shoring on/off switch.
- **Rooftop:** parapet height, ruin height and wall length, raised structures (0–6), rooftop damage and roof irregularity.
- **Materials & Weathering:**
  - plaster colour and *Overall Aging*, which scales every control;
  - plaster damage, brick exposure, surface damage and dirt;
  - water stains, concrete aging, wood aging and metal rust;
  - edge chipping, surface irregularity, material variation and vegetation.
- **Scene & Options:** materials on/off, environmental props, the vintage car, sidewalk width, separate collections, cameras, lighting, atmospheric haze, and place at 3D cursor.

### Quality presets (real geometry, measured with defaults and the street context on)
| Preset | What changes | Faces | Time |
|---|---|---|---|
| Preview | 0.30 m damage cells, 4-segment arcs, flat shutters, solid railing panels, no bevels or interiors, simple shaders | 52,155 | 0.9 s |
| Medium | 0.19 m cells, louvred shutters, panelled leaves, hardware, modillions, rebar, edge erosion, interiors, sidewalk tiles, 1 bevel segment, AO/bump/crack shaders | 107,909 | 1.8 s |
| High (default) | 0.13 m cells, dentils, full profiles, 0.22 m sweep sampling, 5 window variants, 2 bevel segments | 142,032 | 2.3 s |
| Ultra | 0.085 m cells, 18-segment arcs, brick relief, lens-section louvre slats, glazing beads, jamb mouldings, 8 window variants, 3 bevel segments, 32-segment car | 331,696 | 4.6 s |

### Collections
All generated content goes under the root collection `HAVANA_CORNER_BUILDING`:

- `BUILDING_STRUCTURE`
- `FACADE`
- `CORNER_DETAILS`
- `CORNICES_AND_BALCONIES`
- `WINDOWS_AND_DOORS`
- `ROOFTOP`
- `STRUCTURAL_SUPPORTS`
- `MATERIAL_DETAILS`
- `WEATHERING`
- `ENVIRONMENTAL_PROPS`, which contains the car's own collection `PROP_VINTAGE_CAR`
- `LIGHTING_AND_CAMERAS`

Collections are found by a tag rather than by name, so they never clash with another add-on's collections.

### Materials
There are 15 required procedural materials, all prefixed `HV_`:

- Plaster: AgedCream, WeatheredBeige, DirtyGray, WaterStained
- Brick: ExposedRed, OldBrown
- Stone and concrete: Limestone_Weathered, Concrete_Aged, Masonry_Darkened
- Wood: OldBrown, FadedPaint
- Metal: Metal_Weathered, Metal_Rusted
- Other: Glass_Traditional, Dirt_Accumulated

They read per-vertex weathering masks from the plaster field: `hv_streak`, `hv_damp`, `hv_dirt`, `hv_edge` and `hv_rand`. Further materials cover the street, the neighbours, the distant city and the car.

### Cameras
- `CAM_Hero_FrontThreeQuarter`: the photo's viewpoint
- `CAM_Side_ThreeQuarter`
- `CAM_Front_Architectural`
- `CAM_Rooftop_Elevated`
- `CAM_Street_Level`
- `CAM_Detail_CornerBalcony`

The lighting is a high tropical sun (facade A lit, facade B grazing) with a Multiple Scattering sky and AgX.

---

## 4. Verification report

Everything below was **actually run**, headless in Blender 5.3.0 (`tests.py`). The add-on was installed with `bpy.ops.preferences.addon_install` into a scratch `BLENDER_USER_SCRIPTS` folder, so the user's Blender configuration was not touched. **Result: 95 of 96 checks passed.**

| Area | Checks (all passed unless noted) |
|---|---|
| Install | `addon_install`, `addon_enable`, the file landed in the scratch user-scripts folder, and `addon_disable` unregisters every class and the scene property |
| UI | All 8 panels are registered in the tab "HAVANA ARCHITECTURE GENERATOR". Every panel's draw code was run against a recording layout: it draws only existing properties (70) and shows all 8 buttons. All 8 operators are registered. |
| Operators | generate, regenerate, randomize (new seed), preview, presentation (cameras, sun, car), final (Ultra + Cycles 256), reset (defaults restored), delete (0 objects left) |
| Presets | Face count rises strictly Preview < Medium < High < Ultra, and also within each of the facade, cornice and windows collections. Bevel and weighted-normal modifiers appear only above Preview. |
| Hygiene | Regenerating twice leaves identical datablock counts and no `.001` names, and the geometry is identical. Delete removes every tagged datablock, leaves no orphans, and the scene census returns to the empty start. |
| Seeds | The same seed gives identical geometry (hashed); a different seed changes it. |
| Parameters | width 21→30, 5 floors, 6→9 windows on A, balcony projection 1.05→1.8, all three corner transitions (each different), ruin height 0, plain facade, closed shutters, moulding complexity 0, 12 brackets, maximum plaster damage, aging 0 and 1, no vegetation, single collection |
| Collections and instancing | All 11 collections are populated. The car is alone in `PROP_VINTAGE_CAR`. The 31 windows share 17 variant meshes, and the brackets are linked duplicates. |
| Toggles | Props off, car off, materials off, cameras and lighting off, and place-at-cursor with orientation all behave as described. |
| Materials | All 15 required materials exist and are used. |
| Mesh validity (High, 142k faces) | No zero-area faces, no NaN coordinates, and `mesh.validate()` finds nothing to fix. 720 rays fired from the streets and the sky at facades A and B and the roof hit no back-facing surface. |
| **Not passed** | Face-winding consistency finds **1** shared edge, in the broken parapet top, walked the same way by two faces. It is invisible (it renders the same) and is left as a known minor issue. |

**Visual verification:** the following views were rendered at each round of fixes and compared with the photograph: front three-quarter, side three-quarter, frontal, elevated rooftop, street level and the corner-balcony detail.

**Problems found and fixed:**
- **Framing:** the hero camera was too far away.
- **Surroundings:**
  - The ground ended at an empty horizon, so a full city grid was added.
  - The neighbours were too clean, and their streaks read like wood grain.
  - The buildings across the street shaded facade A, so the sun was raised and the opposite rows kept lower.
- **Lighting:** both facades were lit the same, which looked flat.
- **Rooftop and props:** the ruin collapsed too soon and read as a chimney, and the shrub looked like an antenna.
- **Colour:** the enamel plates were too saturated a blue, and the brick was too saturated an orange.
- **Geometry bugs found by the tests:**
  - Chamfered boxes with heavy jitter were sometimes oriented wrongly.
  - `prim_beam_between` built mirrored frames, so balusters and shoring posts were inside out.
  - `prim_lathe` profiles drawn top to bottom (hubcap, lamp globes) were inside out; the lathe now orients itself.
  - Rear windows could get duplicate names.
  - Ultra had no extra window detail.
  - Delete left the generated world assigned to the scene.

**Limitations and assumptions:**
- The building is a plausible reconstruction, not a survey: dimensions were estimated from the photo (three storeys at 3.8 m, 6 by 3 bays).
- Shop signs and plates are blank (no text or branding).
- Interiors are simple rooms seen through the openings.
- The city context is built for presentation; distant blocks are boxes with a window shader.
- The add-on does not handle undo of its own UI state beyond Blender's operator undo.

---

## 5. In the Isla Roja game

The building is baked for the three.js game as **Building 03 "El Balcón"**. See `export_building03.py` next to this file. The game places 4 copies on square street corners drawn at random with a fixed seed: `B03_COUNT` and `B03_SEED` in `src/nmworld.js`, with the module in `src/building03.js`.
