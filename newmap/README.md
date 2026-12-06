# newmap — the 1970 island map (reserve)

A standalone 3D preview of the new island map, kept here as a reserve: it does not touch the game.
It reuses the game's own modules (`../src`, `../assets`, `../vendor`) for its sky, sea, grass, asphalt,
sidewalks, street lamps, facades, trees and drivable cars. No traffic or people yet.

- Island 3.55 km across; main roads 19 m and side roads 13 m wide, with 3 m sidewalks. These numbers and the hills' height
  (`ELEV`) live in `tools/world.py`; `src/nmdata.js` SCALE and `src/nmroads.js` ROAD_WIDTH must match them.
- Terrain, roads and houses are baked from `source/` by the Python tools in `tools/` into `data/`.

## Run it

    cd newmap
    npm install
    npm start        # http://localhost:5190

Keys: 1 orbit, 2 float, 3 walk, 4 drive (WASD, Space handbrake, R reset), V next car.

## Rebake

    python tools/roads.py          # writes data/roads.traced.json
    python tools/bay.py            # data/roads.json, without the traced road under the Puente de la Bahía
    python tools/smooth.py         # data/roads.json: sharp bends rounded off, short streets joined to their road
    python tools/bake_terrain.py
    python tools/houses.py         # rows of houses facing the streets
