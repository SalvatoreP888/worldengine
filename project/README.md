# Living Planet — World Forge 0.5 (World Generation v2 + Bird Flight)

A Three.js planetary sandbox, not a finished game. One scene and one world-coordinate terrain definition, with a fixed 100,000 m radius at base sea level (125,663.7 km² surface, 628.3 km circumference). Source is vanilla ES modules; Three.js is pinned to 0.160.1 for reproducibility. No build/transpile step.

## Run on your PC or Mac

1. Install Node.js 18 or newer (checks here used Node 24.18.0; on the current Windows workspace Node is at `C:\Users\sal\.unsloth\node\node.exe`, not on PATH).
2. Open a terminal in this `project/` folder.
3. `npm install` once (requires internet), **or** use the bundled offline package from the repository root:
   `npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz`
4. Run `npm start` and open http://localhost:5173. A WebGL-capable desktop browser with module Web Worker support is required.

The preserved v0.1 single-file prototype (`../prototype/Living_Planet_v0.1.html`) imports Three.js from a public CDN and is kept as a historical baseline. `../prototype/Living_Planet_Rebuilt.html` (CDN, 382,339 bytes) and `../prototype/Living_Planet_Offline.html` (embedded Three.js, 1,799,391 bytes) are v0.5.0 single-file builds regenerated with `tools/build-standalone.mjs`; in headless-Chrome smoke checks both booted v2 worlds over HTTP with 4 workers and from `file://` via main-thread fallback (0 workers). None is an Electron installer.

## First play session

- The initial world is ocean-covered; on later launches a valid local save is restored (`living-planet-world-v2`, or legacy `living-planet-world-v1` migrated to generator 1).
- **Planet controls:** enter a **Seed** (0–4294967295), choose **Land %** (10–80), **Style** (Continents / Archipelago / Highlands), and click **Generate**. **Random** picks a fresh seed and generates; **Blank ocean** clears terrain to a generator-2 canvas. Generate bakes a cube-sphere elevation + water grid (n=128) with lakes, rivers, climate biomes, and calibrated land share; it briefly shows a loading overlay while baking and is undoable. Changing the sliders alone does not regenerate.
- **Paint:** select a brush, adjust radius and strength, and click or drag on the globe. Fast drags are interpolated along the sphere; release commits one undo step. Forest/Grass/Desert/Snow change exposed land biomes in generator 2 when local strength > 5% and terrain is above sea + 28 m (not water/lake). Land/Ocean targets follow sea level in generator 2. Legacy v1 worlds keep the original rules and appearance.
- **Camera:** scroll or use +/− to zoom. Right-drag, Shift-drag, or Rotate / pan turns the globe. Alt-click a point or click Explore to enter the height-following survey camera. In survey: drag to look, WASD/arrows move, Q/E descend/ascend, Shift boosts, scroll/+/− changes altitude. God view returns to orbit.
- **Bird flight:** click **Bird** in the top bar to launch a procedural Three.js raptor from God view or Explore. **W/↑** climb, **S/↓** dive, **A/D or ←/→** bank, **Space** flap (thrust; raises trim to level), hold **Shift** to tuck wings for a fast dive, **X** air brake, drag to steer, wheel/+/- to move the chase camera, **R** relaunch, **Esc** return to God view. Narrow screens show a touch flight pad. The HUD shows speed, AGL, climb rate, heading, wing mode/flap %, load-factor lift bar and a stall banner. Flight uses real SI forces (gravity, lift/drag/stall, flap thrust, altitude-thinned air, banked load factor); ocean/terrain contact splashes or crashes and auto-relaunches after 1.35 s. Flight state is never saved.
- **Save/export:** Save stores one named planet in browser local storage (including the baked grid). Export downloads portable `.planet.json` files; Import reopens v2 or legacy v1 files up to 2,500,000 bytes. A corrupt local save is copied to `living-planet-world-v2-backup` (or `-v1-backup`) and a toast explains the fresh fallback; there is no backup restore UI yet. Undo/redo keeps up to 35 in-memory snapshots (not persisted).

## Architecture

- `src/core.mjs`: shared constants (`RADIUS = 100000`, `VERSION = 2`, `GENERATOR = 2`), math, hash/value-noise/fbm, cube-face addressing, base64, great-circle interpolation, direction normalization.
- `src/v1.mjs`: locked legacy generator 1 evaluator (original field, colours, trees) so old saves stay pixel-compatible.
- `src/grid.mjs`: cube-face grid topology/neighbours/duplicate sync, generator-2 raw recipe, land calibration, thermal erosion, priority-flood hydrology + flow accumulation + stream-power carving, lakes/rivers, `u16q` encoding, bilinear sampling with smooth water reconstruction.
- `src/gen2.mjs`: generator-2 field (grid + detail + indexed strokes + climate + biome weights + water), blended colour, canopy density, climate-driven tree species (`fir`/`pine`/`broadleaf`) and per-cell ground props (rocks/bushes) via `cellScatterV2`.
- `src/world.mjs`: public facade — constructors, `generateWorld`, `compileWorld` (grid decode cache + spatial stroke buckets), dispatching `field`/`terrainColor`/`treeAt`, `validateWorld` (v1/v2, normalized directions, v2 settings/grid).
- `src/terrain-core.mjs`: pure tile geometry (32×32 quads + skirt, analytic normals, gen2 colour attributes), tree patch data, tile bounds, dirty-cap intersection.
- `src/terrain-material.mjs`: legacy vertex-colour material and per-fragment generator-2 colour shader material (palette synced from `gen2.mjs`).
- `src/terrain.worker.mjs`: module worker compiling world revisions and building tile/tree payloads with transferred buffers.
- `src/terrain.mjs`: `TerrainManager` — deterministic quadtree plan, worker pool, pending→active revision swap keeping old terrain visible, dirty-cap geometry reuse, per-revision materials, off-thread tree requests, bounded main-thread fallback, stats.
- `src/bird-flight.mjs`: pure deterministic bird-flight physics (planet-centred SI state; gravity, `½ρV²SCL(α)` lift with stall, induced/parasitic/stall drag, flap thrust, tuck/brake, stability-augmented lift trim, altitude-thinned air, surface callback contact/impact, telemetry).
- `src/bird-assets.mjs`: procedural Three.js golden-eagle-style raptor — lofted body/head, hooked beak, glossy eyes, tucked talons, fanned banded tail, layered covert/secondary/primary feathers, articulated shoulder/elbow/tail/head pivots; cached vertex-coloured materials and `createBird()` flap/glide/tuck/brake pose updater.
- `src/tree-assets.mjs`: rebuilt procedural low-poly asset library — fir (flared trunk + seven drooping jagged bough whorls), pine (curved stem + flat umbrella pads), broadleaf (forked trunk + clustered canopy lobes), bush and boulder geometries with a shared flat-shaded vertex-colour material and per-instance tint/roll/scale variation.
- `src/game.mjs`: scene (sun + cool fill light, sun-direction atmosphere shader, tinted star field), God/Explore/Bird modes, bird physics + chase camera + HUD + crash relaunch + touch pad, input/editing, generator controls, tree + rock + shrub instancing, saves/import/export, loading overlay, `window.planetDebug`.
- `src/style.css`, `index.html`: compact DOM HUD, editing panel with generator controls, inline SVG icon/logo asset sprite, responsive input surfaces (stacked narrow-screen header).
- `tests/`: `world.test.mjs`, `gen2.test.mjs`, `grid.test.mjs`, `terrain.test.mjs`, `tree-assets.test.mjs`, `v1-golden.test.mjs` (+ `v1-golden.json`) — 73 Node tests in 8 files (incl. `bird-flight.test.mjs` 14 tests and `bird-assets.test.mjs` 5 tests).
- `server.mjs`: minimal local HTTP development server.

## Verification and current limitations

Run `npm test` from `project/` (or `node --test tests/*.test.mjs`). At the time of writing **73 unit tests pass** in 8 files (including generator-1 golden comparisons, land calibration, hydrology, stroke index, biome thresholds, grid encoding, analytic normals, shader attributes, procedural tree-asset geometry, tree patch data, dirty-cap bounds, 14 bird-flight physics tests and 5 bird geometry/rig tests). `tools/check-examples.mjs` passes, `tools/browser/smoke.mjs --new-ui` passes, and the headless-Chrome playthrough (`tools/qa/worldgen-playthrough.mjs`) passes **50/50 checks** under software WebGL (SwiftShader): generator controls, land targets, paint interpolation, undo/redo, lakes/biomes, survey flight/trees, bird mode entry/HUD, flap climb, banked turn, tuck dive, ocean splash + auto relaunch, R relaunch, Escape handback with world untouched, mobile layout, mobile Bird HUD/pad + touch Flap, no blank terrain frames, save/reload, legacy v1 boot/import, import/export, corrupt-save backup, and no console errors. `tools/qa/visual-review.mjs` captured overview/sun/zoom/styles/forest/close-up plus bird glide/flap/bank/close-up screenshots with zero console errors. SwiftShader is not a hardware benchmark; no named-GPU performance run or manual human playthrough is recorded.

- Survey is still a free camera, not an animal. Bird mode is a flying raptor only: no landing/perching, walking animal, tree collision, weather or thermals; flight state is not saved and SwiftShader dense-forest frames are very slow (not a hardware benchmark). Terrain/water impact uses sampled `field.surface` clearance, not render-triangle collision.
- Terrain tiles (33×33 + 128-vertex skirt, analytic normals, optional gen2 colour attributes) and tree patches are built in Web Workers with revision checks, dirty-cap reuse, and atomic pending→active swap. World generation (grid bake + hydrology) is still synchronous on the main thread behind the loading overlay. Limits (`MAX_VISIBLE 420`, `MAX_CACHE 700`, `MAX_LEVEL 15`) and worker budgets have not been performance-tuned on real GPUs.
- Generator 2 samples a baked n=128 grid (nominal cell ≈ 1.56 km), so lakes/rivers are grid-limited and static: painting cannot create new rivers/lakes, and runtime weather/erosion edits are not simulated. Water is a surface level/colour, not a fluid simulation.
- LOD parent→child swaps and tree patch appearance are discrete; trees hide above 1,300 m clearance and while a terrain revision is pending. Forest colour uses the same canopy density as tree placement.
- Paint edits are capped at 1,600 dabs; imports at 2.5 MB. Save persists the world (seed, generator, settings, sea, name, strokes, baked grid); it does not persist camera, sunlight, UI settings, undo history, or character state. There is no autosave, multi-slot library, or backup restore UI. Browser local storage is origin-scoped; exported files are the durable backup.
- Generator 1 (legacy) worlds keep the old four-biome palette, threshold quirks, and vertex-colour rendering without lakes/rivers. The saved grid format v2 is documented in `../docs/06-SAVES-AND-FILE-FORMATS.md`.

## Next milestones

1. Run the browser QA and a manual session on named GPU hardware; measure frame times, worker throughput, and memory; review gen2 shader/lake/river/tree visuals; regenerate and verify standalone v2 HTML.
2. Harden persistence (backup restore, autosave/slots, import error boundary) and document/refresh the release manifest.
3. Tune Bird mode on real hardware, add landing/perching and optional thermals/wind, then build the walking animal on the canonical v2 world with collision and ground clearance.
