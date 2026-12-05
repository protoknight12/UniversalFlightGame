# Credits and asset sources

| Asset | File | Source | License |
|---|---|---|---|
| F-16C style fighter (placeholder) | `public/models/jet_f16style.glb` | Built for this project in Blender 5.3 with `tools/blender/build_models.py` | Original work, same license as this repo |
| Short-range IR missile (placeholder) | `public/models/missile_ir.glb` | Same script | Original work |
| Drop tank / bomb (placeholder) | `public/models/droptank.glb` | Same script | Original work |
| Terrain, sky, water, clouds, runway, hangars, ground vehicles | generated in code | This project | Original work |
| Sound effects | synthesised at runtime (Web Audio) | This project | Original work |
| three.js | npm `three` | https://threejs.org | MIT |
| Draco decoder | bundled with three.js | https://github.com/google/draco | Apache-2.0 |
| Vite | npm `vite` (build only) | https://vitejs.dev | MIT |

## Why the planes are home-made

The first version tried to download freely licensed aircraft models (Poly Pizza, Sketchfab, Kenney,
OpenGameArt and similar). Those sites could not be reached from the build environment, so the models
were made procedurally in Blender instead. When you add a downloaded or licensed model, list it here
with its source URL, author and license.

## Trademarks

Aircraft names (e.g. F-16) belong to their owners. The project owner states they have approval
from the manufacturers; keep written confirmation on file before publishing branded content.
