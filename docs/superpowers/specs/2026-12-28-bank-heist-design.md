# The Banco Nacional and the heist

Request (2026-12-28): "add a bank to the map which fits the Cuba 1970 environment, their interior to be accessible, with a way to rob the
bank - think of a system. Optimize the bank with the rendering and everything like the rest of the buildings. Make it fit with the
environment, and be accessible." The heist system below was left to Claude.

## The place

By 1970 every private bank in Cuba had been nationalised (October 1960) into the Banco Nacional de Cuba. So: a pre-revolutionary
neoclassical bank in pale limestone, now **BANCO NACIONAL DE CUBA** — a portico of columns, tall barred windows, bronze doors standing
open, a pediment with a clock, the flag, and a red banner for the year's harvest drive, "LOS DIEZ MILLONES VAN". In the vault: the
harvest payroll.

Inside, walk-in, one floor: the banking hall (public) with its teller counter and brass grilles; behind the counter (staff only) the
manager's office, the vault behind a round steel door, and a service passage with a back door to a side alley.

## The heist

Two ways in, chosen by the game clock and by what the player does.

| | By day (open 08:00-18:00): the hold-up | By night: the quiet job |
|-|-|-|
| People | tellers, clients, the manager, two guards | one guard, no staff |
| Combination | hold at gunpoint: take it from the manager | search the manager's desk |
| Alarm | a gun inside starts a countdown; a shot trips it at once | only if the guard sees you behind the counter or with a gun |

1. **Look around.** Unarmed in the hall, nothing happens. Behind the counter you are warned, then the alarm goes.
2. **The combination.** Manager (armed, by day) or desk drawer (hold the use key).
3. **The vault.** Hold the use key at the wheel; the door swings open.
4. **The money.** Payroll sacks, bundles of notes and deposit boxes, each taken by holding the use key. Sacks are heavy: each one slows
   you a little. Greed against time.
5. **The alarm.** Three stars; the existing police answer it.
6. **The getaway.** The money is in the bag, not yours yet: lose every star and reach the safehouse. Arrested or killed, it is gone.
7. **After.** The vault is restocked after 15 minutes of play.

## Approaches

- **Chosen: a system inside the open world**, built on the game's police, wanted level, clock and cash. Repeatable, two play styles.
- A scripted ninth mission: more story, but played once, and it would change the mission chain and the passage fund's balance.
- A hold-F-at-the-vault and run: a fraction of the work, but no decisions to make.

## The building, like the rest

Modelled by script (`tools/buildings/building24.py`), exported by `export24.py` at three detail levels with baked light, drawn by
`herobuildings.js` as a hero building: the same LOD distances, view culling, occlusion, shadows and map outline. Its lot is chosen on a
straight street as the police station's is, so that the rest of the city's houses do not change. A minimap pin and map label.

## Not included

No upper floors to walk into, no save of a half-done heist, no new voice recordings, no change to the eight missions.

## Constraints

- The uncommitted work in `main.js`, `car.js`, `ballistics.js`, `.gitignore`, `fiat.js` stays as it is. Nothing is committed unasked.
- Near-level triangles about as the police station's.
