# Isla Roja — Havana, 1970

A driving-first action game in a browser tab, set in Havana in July 1970. Calvin Hale is officially dead and has one week to stay unnoticed, earn his passage out and decide who he is willing to betray to get it.

**Play in your browser:** https://vedrunn.github.io/isla-roja/

## Controls

| Key | Action |
|---|---|
| W A S D | walk · drive. **S** brakes, then reverses once you stop |
| Mouse | look around (click the game once to capture it) · **right** aim · **left** shoot |
| Shift · Space · Ctrl | run · jump (handbrake in a car) · crouch (press once) |
| F | get in / out of a car |
| E (on foot) | use the gun shop or the hospital when standing in their marker |
| E / Q | shift up / down in a **manual** car (every car is either manual or automatic) |
| Tab (hold) or 1–7 | weapon wheel: fists, pistol, revolver, Tommy gun, shotgun, AK-47, sniper |
| R | reload on foot · reset the car |
| Enter | start a mission at the gold star |
| C · M · K · F3 · Esc | camera distance · city map · mute · show FPS · pause and settings |

Hold the right mouse button with the sniper rifle for the scope; scroll to zoom. From a car you can shoot with the pistol, revolver or Tommy gun: just click.

## The game

- **World:** Havana's districts (Vedado, Centro Habana, Habana Vieja, Cerro, the Harbour), the Malecón, the Prado, landmarks and parks, plus the open countryside west and south with long highways, farms and cane fields. The street plan is built from districts with their own street directions (Vedado along the coast, Centro Habana and Cayo Hueso turned off it), clipped to the shapes between the big avenues, with diagonal avenues (Carlos III, Calzada del Cerro, Ayestarán), boulevards with palm medians (the Prado, Línea, calle 23, G, Paseo) and the old town's cobbled grid. Laid out like the real city: the harbour with Casablanca, La Cabaña, Cristo and Regla on its far shore, the Castillo de la Punta where the Prado meets the sea, the University stairway, the Colón cemetery, and the Almendares river in the west with its bridges. The city plan (**M**) is turned the way the real plan of Havana is, with the Malecón running diagonally.
- **Places:** the **Calixto García hospital** in Vedado (die and you wake up there with a small bill; **E** at the green marker treats wounds for $25) and the **El Cazador gun shop** in Centro Habana (**E** at the gold marker). You start with fists and a pistol; the other weapons and all ammunition are bought with **cash**, which comes from missions and from your victims' pockets. Closed to you while you are wanted.
- **Cars:** the Havana taxi, '57 sedan, '55 coupé, '57 convertible, '69 muscle car and the PNR police sedan, each with its own engine, gearing, brakes and grip. Five gears for regular cars, six for the muscle car.
- **Traffic:** drivers follow rounded corners through each junction, slow down for them, give way at crossings (the car that would arrive first goes first), go round a stopped car, and no longer pile into walls. Parked cars sit against the kerb. Reverse tops out around 27 km/h. A wrecked car smokes and burns, then blows up nine seconds later: get out of it.
- **People:** animated characters for you, the police, pedestrians and drivers.
- **Wanted stars:** what you do decides how hard the city hits back. ★ shots fired, a pedestrian run over, a stolen car: the police follow you. ★★ an officer attacked or a few people dead: patrols chase and officers draw. ★★★ a real shootout (two officers down, or a massacre): a **police helicopter** and armed officers everywhere. ★★★★ the shootout goes on: the **army** arrives with trucks, jeeps, soldiers and a gunship. ★★★★★ all-out war: **tanks**, three helicopters and a stream of soldiers, almost impossible to survive. Stars blink when they have lost you; heat only cools down while nobody can see you. Lose them by breaking line of sight, hiding in a green **REFUGIO**, or switching to a car you have not used in the chase. Helicopters can be shot down.
- **Shooting:** headshots kill in one shot, bullets pass through car windows and hit the drivers, and everyone can be killed. The police shoot back.
- **Missions:** eight, with win and fail states, then an ending.

## Graphics

The pause menu (**Esc**) has a graphics setting; keys **1–5** pick **Auto, Low, Medium, High, Ultra** while paused. Auto starts on High and drops a level if the game runs slowly. High and Ultra add bloom, colour grading and smoother edges; Low turns shadows off. `F3` shows the frame rate, draw calls and triangles.

## Run locally

No install or build step: three.js is bundled in `vendor/`.

```
node server.mjs
```

Then open http://localhost:5173 (add `?mute` for no sound, or `?gfx=low|medium|high|ultra` to pin the graphics). Any static file server works too, but ES modules won't load from `file://`.

## Code map

Everything is plain JavaScript in `src/`. Edit a file, refresh the browser.

| File | What it does |
|---|---|
| `main.js` | game loop, states and glue |
| `world.js`, `city.js`, `outskirts.js` | the street plan (`DISTRICTS` and `AVENUES` in `world.js`: change a district's `angle`, its lines or its polygon and the roads, blocks and road graph follow), oriented collision boxes, Havana's buildings and the countryside |
| `car.js` | driving physics and the car list (`MODELS`); `carkit.js`, `taxi.js`, `classics.js`, `muscle.js`, `police.js` are the car models |
| `humans.js` | the animated people: one body on a 21-bone skeleton, posed in code |
| `player.js`, `camera.js`, `input.js` | on-foot movement, camera (chase, aim, scope), mouse and keys |
| `combat.js`, `ballistics.js` | weapons, the wheel, shooting, headshots and glass |
| `ai.js`, `officers.js`, `suspicion.js`, `wanted.js`, `hideouts.js` | traffic, pedestrians, police, suspicion and stars (`HEAT_FOR` in `wanted.js` sets what earns each star), hideouts |
| `response.js` | helicopters, the army (trucks, jeeps, tanks, soldiers), explosions and burning wrecks |
| `places.js`, `havana.js` | the hospital and the gun shop (stock and prices in `STOCK`); the far shore, river, cemetery, University, La Punta and street names |
| `missions.js`, `hud.js`, `audio.js` | missions, the 1970s HUD and map, synthesised sound |
| `graphics.js`, `post.js` | quality presets, post-processing, shadow framing, FPS overlay |

Good starting points: `MODELS` in `car.js` (mass, torque, gearing, grip), `config.js` (handling constants), `MISSIONS` in `missions.js`, `PRESETS` in `graphics.js`, `WEAPONS` in `combat.js`.
