# Living Planet — Agent Handoff (v0.4.0 · World Generation v2)

**Game version:** 0.4.0 (world generation v2) · **Save format:** 2 · **Generators:** 2 (default) and 1 (locked legacy) · **Updated:** 2026-12-15  
**Owner:** Sal · **Approved direction:** Three.js, one fixed 100 km-radius planet, eventual downloadable PC game.

The approved v0.1 prototype has been upgraded to **world generation v2**: controllable seeded generation with baked elevation/water grids, erosion/hydrology, lakes and rivers, climate-driven blended biomes, a worker terrain/tree engine with revision swap and dirty-cap reuse, analytic normals, a per-fragment gen2 colour shader, new generator controls, and save format version 2 with legacy v1 migration. The original v0.1 source artifacts remain preserved under `originals/` and `prototype/`; the locked generator 1 evaluator (`project/src/v1.mjs`) keeps v1 worlds pixel-compatible (field, colours, trees verified by golden tests).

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
node tools/qa/worldgen-playthrough.mjs       # 39-check v2 browser playthrough (SwiftShader)
node tools/verify-handoff.mjs                # verifies the regenerated edition-4 MANIFEST.json
```

## What is actually here

| Folder or file | Purpose |
|---|---|
| `project/` | Canonical editable source: vanilla ES modules + module workers, Three.js 0.160.1 pinned; v0.4.0 |
| `project/src/` | `core`, `v1`, `grid`, `gen2`, `world`, `terrain-core`, `terrain-material`, `terrain.worker`, `terrain`, `game` + `style.css` |
| `project/tests/` | 6 test files (world, gen2, grid, terrain, tree-assets, v1-golden + fixture) — 54 tests observed passing |
| `prototype/Living_Planet_v0.1.html` | Preserved original v0.1 combined HTML (CDN Three.js) — historical |
| `prototype/Living_Planet_Rebuilt.html` | Regenerated v2 CDN single-file build (303,749 bytes); smoke-checked in headless Chrome |
| `prototype/Living_Planet_Offline.html` | Regenerated v2 offline single-file build with embedded Three.js (1,720,801 bytes); smoke-checked over HTTP (4 workers) and `file://` (fallback, 0 workers) |
| `vendor/three-0.160.1.tgz` | Official pinned Three.js distribution for offline installation |
| `docs/` | 12 guides (updated for v2), v2 design spec under `superpowers/specs/` |
| `schemas/` | `planet-v2.schema.json` (v2 + accepted v1 input); historical `planet-v1.schema.json` |
| `examples/` | `generated-world.planet.json` (canonical v2, seed 17, grid n=128, ~533 KB) + two legacy v1 fixtures (`blank-ocean`, `painted-island`) |
| `tools/` | Standalone builder (multi-module + worker), example/manifest checkers, `browser/` CDP harness, `qa/` playthrough + visual-review scripts |
| `verification/` | Edition-1 historical records plus the "World generation v2 verification (2026-12-15)" section |
| `references/` | Original planet image and historical planning document (superseded stack/radius) |
| `originals/` | Untouched v0.1 handoff inputs |
| `MANIFEST.json` | Handoff edition 4 snapshot (game 0.4.0, 2026-12-15), verified by `tools/verify-handoff.mjs` |

## Current functionality in one paragraph

Generator 2 creates seeded 100 km-radius planets with calibrated land fraction (UI 10–80%), three styles (Continents, Archipelago, Highlands), domain-warped continents, mountain belts, thermal erosion, priority-flood hydrology, stream-power carving, lakes/rivers baked into an n=128 u16q grid, climate bands with rain shadow, six continuous-weight land biomes (snow, tundra, desert, savanna, forest, grass) plus shore/ocean/lake, blended per-fragment colour, three climate-selected tree species (drooping-whorl firs, curved-trunk umbrella pines, forked clustered broadleaves) plus boulders and shrubs scattered on non-tree cells, rebuilt from scratch as multi-part low-poly assets with per-instance tint/roll variation; an inline SVG sprite supplies the planet logo, colour-coded brush pictograms and action icons; steep faces expose stratified rock and gentler high ground collects patchy snow in the gen2 fragment shader; water gets sun glints; the atmosphere has a warm sunlit terminator and the night side stays readable under a cool fill light. Eight brushes paint land, ocean, height, and biomes with great-circle drag interpolation and a single 0.05 biome threshold; generator 2 Land/Ocean targets follow sea level. Terrain tiles and tree patches are built in Web Workers with a deterministic quadtree plan, analytic normals, pending→active revision swap (old terrain stays visible), dirty-cap reuse, and bounded fallback. God view, height-following survey, Alt-click/Explore, terrain-first picking, sea/sun controls, undo/redo (35), save format v2 (`living-planet-world-v2`) with legacy v1 migration and corrupt-save backup toast, import/export (2.5 MB limit), and a headless-Chrome QA harness complete the package.

## Current boundaries

Still absent: bird avatar, walking-animal controller, physics/collision, autosave, world-slot library, backup restore UI, bookmarks/player-position persistence, dynamic hydrology from painted strokes, runtime weather/erosion, caves, distant canopy LOD/impostors, ecology, desktop installer, TypeScript/Vite/React/WebGPU/Rapier. Generator 1 worlds intentionally keep v0.1's look (no lakes/rivers/new biomes, vertex colours). World baking is still synchronous on the main thread behind the loading overlay. Grid resolution (~1.56 km at n=128) limits river/lake detail. Verify hardware performance; standalone v2 HTML builds exist and smoke-check over HTTP (workers active); direct `file://` opens fell back to main-thread terrain (0 healthy workers), so serve over HTTP and re-verify before distribution claims.

## Evidence snapshot

Recorded in this workspace: **54 unit tests pass** across 6 files; `tools/check-examples.mjs` passes; `tools/qa/worldgen-playthrough.mjs` passes **39/39 checks** in headless Chrome using **SwiftShader software WebGL** (not a hardware benchmark). Tests/QA cover generator controls, styles/land targets, paint interpolation, biome thresholds, sea-relative targets, lakes/rivers, trees, analytic normals, gen2 shader injection, save/reload/migration, corrupt-save backup, import/export, mobile layout, and no blank terrain frames. See `verification/VERIFICATION-REPORT.md` for exact scope and limits.

## Recommended first continuation task

Run the playthrough and a manual session on named GPU hardware; capture real frame times/memory and review the gen2 shader, lake/river shapes, and tree transitions. Full playthrough on the regenerated standalone HTML over HTTP is still worthwhile; fix the remaining stale v1 schema prose if desired. Then harden persistence (backup restore/autosave/slots, import grid-decode error handling) before adding bird flight and a walking animal on top of the canonical field/grid with proper collision and terrain-readiness gates.
