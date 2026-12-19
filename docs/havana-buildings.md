# Havana 1970: building inventory and district reorganization

What the city is built of, how every building was classified, and what was done to each quarter. The code is `src/districts.js` (the quarters,
their palettes and rules, the inventory), `src/reorganize.js` (the pass over the planned street fronts), `src/placeholders.js` (the new
buildings and the development markers) and `src/milbase.js` (the military base); `src/nmworld.js` runs them.

**Rule that governs everything: no existing building was resized, moved or replaced.** The modelled buildings keep the size, stretch and
position `streetfronts.js` gave them. A quarter was changed by repainting, by leaving some lots open, and by adding new buildings drawn at
the size of the ones already in the game (rows are 12-16 m deep, 17-32 m wide, 11-26 m high; the Villa del Vedado's lot is 16 x 21 m).

## 1. The game's engine and world

- three.js in the browser, no build step (`server.mjs` serves the folder). World in metres, +y up, the map's middle at the origin: 3.6 km x 2.0 km,
  one pixel of the traced drawing (`newmap/source/reference.webp`, 1672 x 941) = 2.1646 m (`src/nmdata.js`).
- Ground: baked heights (`newmap/data/terrain.bin`); roads: traced centre lines (`roads.json`, 825 roads, main 19 m / side 13 m wide, 3 m pavements);
  houses: footprints only (`houses.json`, 1713), which the street-front planner uses to know where the city was built up.
- Buildings: **there are no generic boxes.** Every street building is one of seven modelled "hero" buildings (Blender, `tools/buildings`, `tools/building03`),
  placed by `streetfronts.js` (corners first, then rows between them, each facade on the back of the pavement, rotation following the street),
  drawn instanced by `herobuildings.js`, each paint carried as per-instance attributes. Plus the Villa del Vedado (`villa.js`), the safehouse, the Capitolio
  and Gran Teatro (`nmcapitolio.js`), the El Morro castle and lighthouse (`nmlandmarks.js`, `lighthouse.js`), the harbour (`nmlandmarks.js`); the airport has been removed (its field is the military base).
- District system before this work: names only (`nmdata.js DISTRICTS`, nearest centre), plus a three-way zone for the planner (`zoneOf`: industrial / centro / vedado / town).

## 2. Inventory (every asset, from the models themselves)

| Asset | Category | Style | Use | Size | Colour | Quarters |
|---|---|---|---|---|---|---|
| building01 La Esquina | Commercial / mixed-use | neoclassical-eclectic corner block, chamfer, balconies | shops below, flats above | 17.0 x 13.4 m, 24.5 m | cream stone, repainted | Centro, Vedado, Miramar, Víbora, Cerro |
| building02 La Fila | Residential / mixed-use | neoclassical row of three town houses, one behind an arcade | flats over a portal | 29.4 x 14.0 m, 21.5 m | cream stucco, repainted | all urban |
| building03 El Balcón | Residential, traditional apartment | Spanish-colonial corner tenement, wrapping balcony, weathered | flats, shops | corner, 3 storeys | weathered cream (own herd, not repainted) | Centro, Víbora, Cerro, Vedado |
| building04 El Malecón | Residential / traditional apartment | seafront portico houses, Havana eclectic | flats, cafés under the portals | 32.4 x 14.0 m, 19.0 m | cream / grey / white, repainted | Centro, Vedado, Miramar, Víbora, Cerro |
| building05 La Celeste | Commercial / office-apartment | neoclassical palace, five-arch portal | offices, flats, shops | 22.0 x 16.0 m, 26.0 m | cream and celeste, repainted | Centro, Vedado, Miramar |
| building06 Los Arcos | Commercial (shop house) | colonial arcaded two-storey, golden sandstone | bodega, watchmaker | 16.8 x 12.0 m, 11.5 m | bare sandstone (washed paler in pale quarters) | Centro, Víbora, Cerro |
| building07 Calle de Colores | Residential, traditional Cuban houses | five narrow pastel houses, iron balconies | family houses | 29.4 x 12.0 m, 15.0 m | five pastels (kept in Víbora/Cerro, paled elsewhere) | Víbora, Cerro |
| Villa del Vedado | Residential, neoclassical villa | weathered two-storey, corner balcony, loggias, fence | detached house on a terrace | 15.5 x 19.8 m lot, 13.4 m | weathered cream | Vedado, Miramar, Monte Verde, Víbora, Cerro |
| Capitolio, Gran Teatro | Public / government (landmarks) | neoclassical | landmark | landmark | stone | El Capitolio (preserved) |
| building10-12 Las Columnas, La Baranda, La Derrumbada; La Quinta | Residential (ruined) | crumbling arcaded houses and a ruined eclectic villa | abandoned | 7.6-10.4 x 14 m | fallen render over brick | Zona Industrial (preserved) |
| Castillo and Faro del Morro | Public (landmarks) | fortress / riveted iron lighthouse | landmark | castle 56 x 40 m, lighthouse 65 m | stone, black and white | El Morro (preserved, as before the base) |
| Safehouse | Residential | plain two-storey house | the player's start | ~14 x 12 m | tan | Centro |
| Airport, harbour, hospital and gun-shop plots | Public / industrial | landmark kit | — | — | — | preserved / unchanged |

No asset was left unclassified (`unclassified: []` in the runtime report). There is **no** model for: hotel, resort, modernist villa, mansion, restaurant,
school, library, museum, church (the cathedral is a landmark), community centre, factory/warehouse as separate models (the industrial zone uses the same
hero buildings), or any military building. These are the placeholders below, or remain missing (section 7).

## 3. Quarters

`src/districts.js QUARTERS` outlines each quarter on the traced drawing (checked against the roads and coast); `quarterAt(x, z)` is the one question everything
asks, and the HUD's district name (`districtAt`) now follows the same outlines (El Capitolio's block reads as CENTRO there).

| Quarter | Rule | Result |
|---|---|---|
| **El Capitolio** | PRESERVED | untouched (verified, section 6) |
| **Zona Industrial** | PRESERVED | untouched (verified, section 6); the airport likewise |
| **El Morro** | military installation round the castle and lighthouse (section 5) | civilian buildings left open, base built; as it was before the base: castle, lighthouse, terrain, buildings |
| **Monte Verde** | luxury, low density: villas and mansions in white, ivory, cream, beige, pale sand, light grey | all but 3-8 % of the street fronts left open; ~40 new villas and mansions with gardens, plus real-model villas |
| **Vedado** | medium-high: apartment blocks on the avenues, villas on quiet streets; white to pale grey | 82 % of the buildings kept (all on avenues), a few modernist villas on freed lots |
| **Miramar** | like Vedado, more spacious and luxurious | half the fronts kept (85 % on avenues), villas and mansions with gardens on the freed lots |
| **Playa del Este** | resort: hotels, resort apartments, restaurants, beach villas; white, cream, beige, sand, pale blue | 30 % of the urban fronts kept; hotels and holiday apartments by the coast, beach villas, a restaurant |
| **Centro** | dense, pale, commercial and mixed-use | all buildings kept, repainted pale (Calle de Colores houses paled) |
| **La Víbora** | colourful, medium-high | all kept; 11 paints (blue, turquoise, pink, yellow, orange, green, lavender, terracotta, white...) with bright, faded and weathered versions, no neighbour alike |
| **Cerro** | like La Víbora, not a copy | different weights (more yellow, green, lavender, terracotta), more weathering |

Paints are multipliers on the model's stone, trim and joinery (`PAINT` in `districts.js`); the Calle de Colores houses lose their colours in the pale quarters
through a small shader paling (`herobuildings.js`, `iSide.w`), and keep them in Víbora and Cerro. All choices come from seeded hashes of positions, so the city
is the same in every game.

## 4. Placement

Nothing placed by the planner was moved: buildings keep the street alignment, rotation, stretch and floor height `streetfronts.js` gave them (facades on the back
of the pavement, along the street). New buildings (`reorganize.js`) are found along the streets of their quarter: a plot beside the pavement, facing the street,
on dry ground that is level enough, off every road and every other building, with front garden, side garden and back garden, a floor at its highest ground and a
foundation down to the lowest. Gardens get trees and palms. Shops: the ground floors of the commercial models carry development markers (SHOP, CAFÉ, RESTAURANT,
BAKERY, PHARMACY, SUPERMARKET, MARKET, BANK, BODEGA, OFFICE), spread over every quarter along the streets where those buildings already stand.

## 5. The military base (Aeropuerto quarter)

`src/milbase.js`. The airport is gone and the base stands on its field: the Aeropuerto quarter's flat, levelled ground. The base takes every dry cell of that quarter at least 10 m
from a street, in its biggest connected piece (about 23 ha). **El Morro is as it was before the base**: the original terrain, the castle, the lighthouse beside it, the planner's
buildings (the quarter is left exactly as planned, like the Capitolio and the Zona Industrial).

The perimeter is a **solid 3 m concrete wall** with pilasters, a coping and two strands of barbed wire, solid to walk or drive into, standing 1.2 m into the ground, running **12 m off
every street's edge, parallel to it** (a smooth contour of the distance to the streets and the shore, not the grid), so it follows the road's curves and rounds every corner; the **only openings are the two gates**, each with a vehicle checkpoint (barrier
arm) and two guard posts, on a concrete strip to the street. Watch towers stand on the wall about every 110 m.

Inside: a main road along the long axis of the ground, cross roads, and a road from each gate to them (each a ribbon laid on the finished ground, with a dashed centre line).
Buildings are packed along them in rows, each on its own pad (graded together with the road beds, so the ground between two is one smooth slope, then softened), level with
the road it fronts, 3 m clear of the wall and 9+ m clear of every public street. In order of priority: headquarters, parade ground, two-storey barracks, mess halls, a medical post,
tank parks (four AMX-30 each), helipads (Cheyenne helicopters, flyable), training grounds, a rifle range, a fuel depot, the motor pool (garages), warehouses and workshops,
**a big-truck park (army cargo trucks) and a small-truck park (Kaiser M715 jeeps), a truck in every bay**, ammunition bunkers, a radio and radar station, a flagpole; whatever ground
is left takes more barracks, garages, warehouses and bunkers. Colours: olive, military green, dark green, military grey, concrete, muted beige. No trees inside the wall.
`window.__havana.base` reports what was placed and what did not fit, `window.__basePlan` the plan.

## 6. Validation

- **El Capitolio, Zona Industrial, airport untouched.** A signature (`window.__sig`) of every planned building in those zones (model, position, stretch, floor,
  paint) is identical to the game before the reorganization (upstream `origin/main` run side by side from a clean checkout): capitolio `87:1843199554`,
  industrial `325:682672473`, aeropuerto `6:3016661520`. (The Zona Industrial is the poor quarter of ruins and La Quinta that main already had; it was kept as it is.)
- Villa logic, the hospital, gun-shop and safehouse sites, and the planner are unchanged and run before anything else, so no front anywhere is displaced.
- The castle and the lighthouse are built by the same code at the same position as before the base; El Morro's terrain is the original one.
- Sizes: no model scale, stretch or depth was changed.

## 7. Development markers (F8 or `?labels=1`)

Text label + post over every placeholder, shop, landmark and military building, built the first time they are asked for and hidden by default (F8 again hides
them). Colours: orange placeholders, teal shops, red landmarks, green military. `window.__havana` holds the full report (counts by model and quarter, removed,
repainted, placeholders, Morro layout).

## 7b. Cheat codes added

- `mnmnmn`: flying mode (the nearest helicopter, hovering 30 m up).
- `okokok`: an AMX-30 appears 8 m ahead and you drive it; a triangular crosshair marks the screen's middle and the 105 mm shell (left click) goes exactly where the
  camera's ray through the crosshair meets the world (`tankfire.js`).

## 8. Still missing (no model, no placeholder)

Schools, libraries, museums, churches (other than the cathedral landmark), community centres, department stores, a dedicated factory/warehouse model outside
the preserved industrial zone, a socialist-era housing block (the hero rows serve), art-deco and modernist apartment blocks as separate models (the neoclassical
rows stand in), hotels beyond five placeholders. Everything the placeholder kit can already make is in `KINDS` of `placeholders.js`.
