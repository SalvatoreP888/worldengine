# Living Planet — Agent Handoff (v0.5.0 · World Generation v2 + Bird Flight)

**Game version:** 0.5.0 (world generation v2 + bird flight) · **Save format:** 2 · **Generators:** 2 (default) and 1 (locked legacy) · **Updated:** 2026-12-15  
**Owner:** Sal · **Approved direction:** Three.js, one fixed 100 km-radius planet, eventual downloadable PC game.

The approved v0.1 prototype has been upgraded to **world generation v2 + bird flight**: controllable seeded generation with baked elevation/water grids, erosion/hydrology, lakes and rivers, climate-driven blended biomes, a worker terrain/tree engine with revision swap and dirty-cap reuse, analytic normals, a per-fragment gen2 colour shader, new generator controls, and save format version 2 with legacy v1 migration. v0.5.0 adds **Bird mode**: a procedural Three.js raptor (lofted body, hooked beak, layered feather wings, fanned banded tail, tucked talons) flown with a pure deterministic force model (gravity, lift/drag/stall, flap thrust, tuck dive, air brake, banking turns, altitude-thinned air), chase camera, glass flight HUD, touch pad and automatic crash/water relaunch. The original v0.1 source artifacts remain preserved under `originals/` and `prototype/`; the locked generator 1 evaluator (`project/src/v1.mjs`) keeps v1 worlds pixel-compatible (field, colours, trees verified by golden tests).

## What to open first

1. [NEXT_AGENT_PROMPT.md](NEXT_AGENT_PROMPT.md) — concise continuation brief.
2. [AGENTS.md](AGENTS.md) — updated project working guidance for v2.
3. [Current scope](docs/01-PRODUCT-VISION-AND-SCOPE.md) and [setup/QA](docs/02-SETUP-AND-OPERATIONS.md).
4. [Architecture](docs/03-ARCHITECTURE.md), [world generation](docs/04-WORLD-GENERATION.md), [rendering/cameras](docs/05-RENDERING-AND-CAMERAS.md), then actual files in `project/src/`.
5. [Known issues](docs/09-KNOWN-ISSUES.md), [testing/acceptance](docs/10-TESTING-AND-ACCEPTANCE.md), and [verification report](verification/VERIFICATION-REPORT.md) before promising features or performance.

The combined `Living-Planet-Handoff-Guide.md` is a **legacy v0.1 reading copy**; v2 changes are documented in the individual guides (00–12) and the design spec in `docs/superpowers/specs/`.

## Fastest local start

From this folder, with Node.js and npm on PATH (on this Windows machine Node is not on PATH — use `& 'C:\Users\sal\.unsloth\node\node.exe'`):

```sh
cd project
npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
npm start
```

Open `http://localhost:5173` in a desktop browser with WebGL + module worker support. The offline install uses the supplied official `three@0.160.1` package. The source declares Node 18+; recorded checks used Node **24.18.0**.

Run tests from `project/`:

```sh
node --test tests/*.test.mjs      # or npm test
```

From the repository root:

```sh
node tools/check-examples.mjs
node tools/browser/smoke.mjs                 # headless Chrome smoke (needs Chrome)
node tools/qa/worldgen-playthrough.mjs       # 50-check browser playthrough incl. bird flight (SwiftShader)
node tools/verify-handoff.mjs                # verifies the regenerated edition-5 MANIFEST.json
```

## What is actually here

| Folder or file | Purpose |
|---|---|
| `project/` | Canonical editable source: vanilla ES modules + module workers, Three.js 0.160.1 pinned; v0.5.0 |
| `project/src/` | `core`, `v1`, `grid`, `gen2`, `world`, `terrain-core`, `terrain-material`, `terrain.worker`, `terrain`, `tree-assets`, `bird-flight`, `bird-assets`, `game` + `style.css` |
| `project/tests/` | 8 test files (world, gen2, grid, terrain, tree-assets, bird-flight, bird-assets, v1-golden + fixture) — 73 tests observed passing |
| `prototype/Living_Planet_v0.1.html` | Preserved original v0.1 combined HTML (CDN Three.js) — historical |
| `prototype/Living_Planet_Rebuilt.html` | Regenerated v0.5.0 CDN single-file build (382,339 bytes); smoke-checked in headless Chrome |
| `prototype/Living_Planet_Offline.html` | Regenerated v0.5.0 offline single-file build with embedded Three.js (1,799,391 bytes); smoke-checked over HTTP (4 workers) incl. bird flight, and `file://` (fallback, 0 workers) |
| `vendor/three-0.160.1.tgz` | Official pinned Three.js distribution for offline installation |
| `docs/` | 12 guides (updated for v2), v2 and bird-flight design specs/plans under `superpowers/specs/` and `superpowers/plans/` |
| `schemas/` | `planet-v2.schema.json` (v2 + accepted v1 input); historical `planet-v1.schema.json` |
| `examples/` | `generated-world.planet.json` (canonical v2, seed 17, grid n=128, ~533 KB) + two legacy v1 fixtures (`blank-ocean`, `painted-island`) |
| `tools/` | Standalone builder (multi-module + worker), example/manifest checkers, `browser/` CDP harness, `qa/` playthrough + visual-review scripts |
| `verification/` | Historical records plus "World generation v2 verification" and "Bird flight verification — v0.5.0" sections |
| `references/` | Original planet image and historical planning document (superseded stack/radius) |
| `originals/` | Untouched v0.1 handoff inputs |
| `MANIFEST.json` | Handoff edition 5 snapshot (game 0.5.0, 2026-12-15), verified by `tools/verify-handoff.mjs` |

## Current functionality in one paragraph

Generator 2 creates seeded 100 km-radius planets with calibrated land fraction (UI 10–80%), three styles (Continents, Archipelago, Highlands), domain-warped continents, mountain belts, thermal erosion, priority-flood hydrology, stream-power carving, lakes/rivers baked into an n=128 u16q grid, climate bands with rain shadow, six continuous-weight land biomes (snow, tundra, desert, savanna, forest, grass) plus shore/ocean/lake, blended per-fragment colour, three climate-selected tree species (drooping-whorl firs, curved-trunk umbrella pines, forked clustered broadleaves) plus boulders and shrubs scattered on non-tree cells, rebuilt from scratch as multi-part low-poly assets with per-instance tint/roll variation; an inline SVG sprite supplies the planet logo, colour-coded brush pictograms and action icons; steep faces expose stratified rock and gentler high ground collects patchy snow in the gen2 fragment shader; water gets sun glints; the atmosphere has a warm sunlit terminator and the night side stays readable under a cool fill light. Eight brushes paint land, ocean, height, and biomes with great-circle drag interpolation and a single 0.05 biome threshold; generator 2 Land/Ocean targets follow sea level. Terrain tiles and tree patches are built in Web Workers with a deterministic quadtree plan, analytic normals, pending→active revision swap (old terrain stays visible), dirty-cap reuse, and bounded fallback. A **Bird** top-bar mode launches a procedural Three.js golden-eagle-style raptor from the current God/Explore view: real SI flight physics (3.6 kg, 2.1 m wingspan, 0.62 m² wing; gravity, lift `½ρV²SCL(α)` with a stalled-lift branch and induced/stall drag, flap thrust, tuck-dive/air-brake area+drag changes, 60° banked turns carrying 1/cosφ load, air density thinning with altitude); a stability-augmented lift trim tracks commanded flight path so holding climb without flapping bleeds speed and stalls. The chase camera keeps the bird large (aspect-aware distance, bank roll, speed FOV, terrain clearance); the flight HUD shows speed/AGL/climb/heading/flap + lift meter and a stall banner; keyboard (W/S/A/D/Space/Shift/X/R/Esc), drag steering, wheel zoom and a mobile touch pad drive it. Ocean/terrain contact splashes or crashes then auto-relaunches after 1.35 s; flight state is never saved and Escape restores God view/panel. God view, height-following survey, Alt-click/Explore, terrain-first picking, sea/sun controls, undo/redo (35), save format v2 (`living-planet-world-v2`) with legacy v1 migration and corrupt-save backup toast, import/export (2.5 MB limit), and a headless-Chrome QA harness complete the package.

## Current boundaries

Still absent: walking-animal controller and landing/perching, tree/rigid-body collision (bird only tests sampled terrain/water clearance), autosave, world-slot library, backup restore UI, bookmarks/player-position persistence, dynamic hydrology from painted strokes, runtime weather/erosion, caves, distant canopy LOD/impostors, ecology, desktop installer, TypeScript/Vite/React/WebGPU/Rapier. Generator 1 worlds intentionally keep v0.1's look (no lakes/rivers/new biomes, vertex colours). World baking is still synchronous on the main thread behind the loading overlay. Grid resolution (~1.56 km at n=128) limits river/lake detail. Verify hardware performance; standalone v2 HTML builds exist and smoke-check over HTTP (workers active); direct `file://` opens fell back to main-thread terrain (0 healthy workers), so serve over HTTP and re-verify before distribution claims.

## Evidence snapshot

Recorded in this workspace: **73 unit tests pass** across 8 files (including 14 `bird-flight` physics tests and 5 `bird-assets` geometry/rig tests); `tools/check-examples.mjs` passes; `tools/browser/smoke.mjs --new-ui` passes; `tools/qa/worldgen-playthrough.mjs` passes **50/50 checks** in headless Chrome using **SwiftShader software WebGL** (not a hardware benchmark); `tools/qa/visual-review.mjs` captures overview/sun/zoom/styles/forest plus bird glide/flap/bank/close-up views with zero console errors. Tests/QA cover generator controls, styles/land targets, paint interpolation, biome thresholds, sea-relative targets, lakes/rivers, trees, analytic normals, gen2 shader injection, bird flight physics and controls, ocean splash + auto relaunch, HUD/touch pad, save/reload/migration, corrupt-save backup, import/export, mobile layout, and no blank terrain frames. See `verification/VERIFICATION-REPORT.md` for exact scope and limits.

## Recommended first continuation task

Run a manual session on named GPU hardware (bird mode in dense forest under SwiftShader is ~1 fps; real frame times/memory are unmeasured) and review the gen2 shader, bird close-up silhouette, lake/river shapes and tree transitions. Then harden persistence (backup restore/autosave/slots, import grid-decode error handling) and add landing/perching, walking-animal movement, tree/rigid-body collision, and optional thermals/wind on top of the canonical field/grid.
