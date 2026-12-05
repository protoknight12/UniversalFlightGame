# Universal Flight Game

A browser flight game built with three.js and Vite. Fly a fighter jet over procedurally generated
mountains, coastline and sea, with an arcade-leaning flight model (easy to fly, but energy, stalls and
G-limits still matter).

**Status: prototype v0.1.** One jet, four modes, placeholder models.

## Play locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
```

Needs a WebGL2 browser (any current Chrome, Edge, Firefox or Safari).

## Modes

| Mode | What you do |
|---|---|
| Free flight | Take off from the runway, explore, land again |
| Air race | 14 rings around the island, timed, best time saved |
| Dogfight (air-to-air) | Waves of enemy fighters; gun and lock-on missiles |
| Ground strike (air-to-ground) | Destroy an armour column 8 km north-west with bombs, missiles and gun |
| Planned | Recon, air-to-air refuelling, carrier landing, formation flying |

## Controls

| Key | Action |
|---|---|
| W / S or arrows | Pitch (S pulls up; invert in the menu) |
| A / D | Roll |
| Q / E | Yaw / nose-wheel steering |
| R / F | Throttle up / down (above 90 % is afterburner) |
| Space | Gun |
| V | Missile (fires guided when the diamond says LOCK) |
| X | Bomb |
| T | Next target |
| G | Landing gear |
| B | Air brake and wheel brakes |
| C | Camera: chase, cockpit, orbit, fly-by |
| Mouse drag / wheel | Look around / zoom (orbit camera) |
| K | Respawn |
| Esc | Pause menu |

Gamepad (standard layout): left stick flies, triggers throttle, bumpers yaw, A missile, X gun, B bomb,
Y camera, D-pad down gear, D-pad up brakes.

To take off: hold R until about 150 kt, then pull back with S. Press G to raise the gear.

## Code layout

```
src/
  core/      Game loop (fixed 120 Hz physics), asset loading
  aircraft/  defs.js (planes as data), FlightModel, Aircraft visuals, AI pilot
  world/     GPU clipmap terrain + shared noise, sky/sea/clouds, airbase
  weapons/   Guns, missiles, bombs, particle effects
  modes/     Game modes (one small interface; add a class to add a mode)
  camera/    Chase, cockpit, orbit and fly-by cameras
  ui/        Canvas HUD
  input/     Keyboard, gamepad, mouse (bindings in one table)
  audio/     Synthesised engine, gun and explosion sounds
tools/blender/build_models.py   Rebuilds the placeholder models
```

**Adding a plane:** export a glb (nose along Blender +Y; name hinge objects `StabL`, `StabR`,
`AileronL`, `AileronR`, `Rudder`), put it in `public/models/`, and add an entry in
`src/aircraft/defs.js`.

## Performance notes

- Terrain heights are computed in the vertex shader from a shared noise table, so there is no
  terrain streaming. 7 to 9 rings, about 35 draw calls per frame in total.
- Models are Draco-compressed glb (whole jet is 18 KB). Clouds, tracers, particles and hangars are
  each a single instanced draw call.
- Resolution adjusts itself to hold the frame rate. The Graphics setting caps it.
- No textures to download apart from small ones drawn on a canvas at startup.

## Known limitations / guesses

- Flight numbers in `defs.js` are tuned for feel, not real performance data.
- Models are simple placeholders (see `CREDITS.md`).
- The cockpit view shows the HUD only; there is no cockpit interior yet.
- Enemy fighters chase and shoot with guns but do not fire missiles yet.
