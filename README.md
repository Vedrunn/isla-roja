# Isla Roja — Havana, 1970

Driving-first action game in a browser tab. This is the **base**: a playable skeleton with no characters yet.

**Play in your browser:** https://vedrunn.github.io/isla-roja/

## Run locally

No install or build step: three.js is bundled in `vendor/`.

```
node server.mjs
```

Then open http://localhost:5173 (add `?mute` for no sound). Any static file server works too, but ES modules won't load from `file://`.

## Edit

Everything is plain JavaScript in `src/`. Edit a file, refresh the browser. Good starting points:

- `src/car.js` → `MODELS`: each car's mass, torque, gearing, grip
- `src/config.js`: shared handling constants
- `src/missions.js` → `MISSIONS`: mission text, positions, steps
- `src/world.js` → `DISTRICTS`: the street grid of each district
- `src/city.js`: buildings, facades, street furniture

## Controls

| Key | Action |
|---|---|
| W A S D / arrows | drive / walk |
| Space | handbrake |
| Shift | run |
| F | get in / out (taking an occupied car is carjacking) |
| E / Q | shift up / down (manual gearbox) |
| T | switch manual / automatic |
| Enter | start a mission at the gold star |
| C | camera distance · M city map · R reset car · K mute · Esc pause |

## What's in the base

- **World**: 5 districts — Vedado (big leafy blocks, villas, modernist flats), Centro Habana (dense, arcaded streets), Habana Vieja (cobbled lanes, colonial houses), Cerro and the Harbour — plus the Malecón promenade and sea wall, the Prado boulevard, Capitolio, cathedral, Plaza de la Revolución, parks, the ferry pier and the Morro.
- **Buildings**: facade tiles whose alpha marks wall vs detail, so every pastel building gets real shutters, iron balconies, arched doorways, shop awnings, deco or 1950s fronts. Blank party walls, portales, tile roofs, water tanks, stair huts and shop signs.
- **Streets**: cobbles in Habana Vieja, worn asphalt elsewhere, kerbs, gutters, patches, manholes, lane lines, zebra crossings, streetlamps and traffic lights.
- **Cars**: 10 models (57 sedan, 55 coupé, 57 convertible, 69 muscle car, Soviet sedan, compact, pickup, jeep, guagua bus, cargo truck) plus the Havana taxi and the PNR police sedan, each with its own mass, torque, gearing, brakes and grip (`MODELS` in `src/car.js`).
- **Driving**: engine RPM and torque curve, clutch, rev limiter, engine braking, wheelspin, weight shift under braking, handbrake slides. Manual gearbox by default (E/Q), automatic on T. Shared constants are in `src/config.js`.
- **Street**: traffic that follows lanes, pedestrians on the sidewalks who scatter, police patrols.
- **Suspicion** instead of a wanted level: it rises when people or police *see* you doing something (speeding, crashing, driving on sidewalks, carjacking, hot cargo) and fades when nobody is watching. CALM → NOTICED → SUSPICIOUS (police tail you) → WANTED (police stop you) → REPORTED.
- **8 missions** with win and fail states (arrest, time, cargo ruined, car wrecked, courier lost or spotted, too much attention), then an ending.
- **Camera** raycasts against buildings so it never goes through walls.

## Code map

`src/main.js` loop and glue · `world.js` layout, roads, collisions · `city.js` buildings, landmarks, street furniture · `car.js` physics · `ai.js` traffic, pedestrians, police · `suspicion.js` · `missions.js` · `hud.js` HUD and minimap · `camera.js` · `player.js` · `audio.js`
