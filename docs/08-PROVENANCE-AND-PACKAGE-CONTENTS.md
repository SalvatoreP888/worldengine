# 08 — Source provenance, variants, and package contents

## Canonical project and its history

The repository began as a complete handoff of **v0.1.0** (`Living_Planet_Source_v0.1.zip`). Those original v0.1 project files remain available as historical evidence in Git, `originals/`, and `prototype/Living_Planet_v0.1.html`; they are no longer the current runtime. The baseline's original eight-file list and comparison record (`verification/ORIGINAL-SOURCE-COMPARISON.json`) are retained for provenance only.

The canonical, editable application is now the **v0.5.0 world generation v2 + bird flight** source under `project/`:

| File | Role |
|---|---|
| `project/package.json` | Version `0.5.0`, ES-module mode, `start`/`test` scripts, pinned `three@0.160.1` |
| `project/server.mjs` | Loopback HTTP development server |
| `project/index.html` | DOM: original/generator controls, inline SVG asset sprite (24 symbols incl. planet logo and 24px bird icon), top-bar `#bird`, flight HUD/help/stall banner, `#bird-pad`, loading overlay |
| `project/src/style.css` | Compact dark UI, generator/flight HUD/stall banner/touch-pad styles, responsive rules |
| `project/src/core.mjs` | Constants (`RADIUS=100000`, `VERSION=2`, `GENERATOR=2`), math, hash/noise/fbm, cube-face addressing, base64, `slerpDirection` |
| `project/src/v1.mjs` | Locked legacy generator 1 evaluator (original field, colour, trees) |
| `project/src/grid.mjs` | Cube-face grid topology, generator 2 terrain recipe, land calibration, thermal erosion, priority-flood hydrology, stream-power carving, lakes/rivers, `u16q` encode/decode, bilinear sampling |
| `project/src/gen2.mjs` | Generator 2 field, spatial stroke index, climate/continuous biome weights, blended colour, canopy density, climate tree species and per-cell detail scatter |
| `project/src/world.mjs` | Public world facade: constructors, `generateWorld`, `compileWorld`, `field`, `terrainColor`, `treeAt`, `scatterAt`, `validateWorld` |
| `project/src/terrain-core.mjs` | Pure tile geometry buffers, tile descriptors/bounds, dirty-cap intersection helpers |
| `project/src/terrain-material.mjs` | Terrain materials: legacy vertex-colour material and generator-2 per-fragment colour shader material |
| `project/src/terrain.worker.mjs` | Module worker: compiles world per revision, builds terrain tiles and tree/prop patch data, transfers buffers |
| `project/src/terrain.mjs` | `TerrainManager`: quadtree selection, worker pool, revision-tagged pending→active swap, dirty-cap reuse, fallback, stats |
| `project/src/tree-assets.mjs` | Procedural low-poly asset library: fir/pine/broadleaf tree geometries, bush and boulder prop geometries, shared vertex-colour flat-shaded material |
| `project/src/bird-flight.mjs` | Pure deterministic planet-centred bird-flight physics (SI gravity/lift/drag/thrust/stall, stability-augmented trim, surface callback contact, telemetry) |
| `project/src/bird-assets.mjs` | Procedural Three.js raptor geometry builders, cached materials and `createBird()` articulated rig (1,980 triangles) |
| `project/src/game.mjs` | Scene, lighting/atmosphere/star field, God/Explore/Bird modes, chase camera, bird HUD/crash relaunch/touch pad, input/editing, biome controls, per-species tree + prop instancing, saves/import/export, UI wiring, debug surface |
| `project/README.md` | Player/developer readme updated for v0.5.0 (includes bird controls) |

Tests under `project/tests/`: `world.test.mjs`, `gen2.test.mjs`, `grid.test.mjs`, `terrain.test.mjs`, `tree-assets.test.mjs`, `bird-flight.test.mjs` (14), `bird-assets.test.mjs` (5), `v1-golden.test.mjs`, plus the golden fixture `v1-golden.json` (generated from the pre-upgrade v0.1 implementation). Total 73 tests in 8 files. See [10-TESTING-AND-ACCEPTANCE.md](10-TESTING-AND-ACCEPTANCE.md) for counts and coverage.

## Documentation, schemas, tools, and evidence

| Path | Contents |
|---|---|
| `docs/01…12-*.md` | Updated v2 product, setup, architecture, world generation, rendering, saves, controls, provenance, known issues, testing, roadmap, extension contracts |
| `docs/superpowers/specs/2026-12-15-world-generation-v2-design.md` | Approved design and interface contract for world generation v2 (historical design record; code is authoritative where details differ) |
| `docs/superpowers/specs/2026-12-15-bird-flight-design.md`, `docs/superpowers/plans/2026-12-15-bird-flight.md` | Bird flight design and implementation plan (v0.5.0) |
| `schemas/planet-v2.schema.json` | Draft 2020-12 structural schema for canonical v2 files and accepted v1 input (runtime validator remains authoritative) |
| `schemas/planet-v1.schema.json` | Preserved legacy v1 schema (its prose still names the old 1.5 MB browser limit; current runtime limit is 2.5 MB) |
| `examples/` | `generated-world.planet.json` (canonical v2 generator 2, seed 17, grid n=128, 532,877 bytes); `blank-ocean.planet.json` and `painted-island.planet.json` (legacy v1 fixtures used for migration/compatibility checks); `README.md` |
| `tools/build-standalone.mjs` | Multi-module + worker bundler producing CDN or offline single-file HTML from current `project/` without editing source |
| `tools/check-examples.mjs` | Runtime validation, JSON round-trip, and CPU determinism checks for all example worlds |
| `tools/verify-handoff.mjs` | Verifies files listed in `MANIFEST.json` (refreshed for handoff edition 5, 2026-12-15) |
| `tools/refresh-manifest.mjs` | Regenerates `MANIFEST.json`; stamps formatVersion 4, game baseline `0.5.0`, handoff edition 5, prepared 2026-12-15 (run for this release) |
| `tools/browser/` | Zero-dependency CDP browser QA harness: `cdp.mjs`, `smoke.mjs`, `README.md` |
| `tools/qa/` | `worldgen-playthrough.mjs` (50-check end-to-end browser scenario incl. bird flight, ocean splash/relaunch, HUD, mobile bird pad) and `visual-review.mjs` (overview/zoom/sun/styles/forest/forest close-up/bird glide/flap/bank/close-up/mobile screenshots for art review) |
| `verification/` | `VERIFICATION-REPORT.md` (baseline edition 1 plus appended "World generation v2 verification" and "Bird flight verification — v0.5.0"), baseline comparison/test records, manifest metadata |
| `vendor/` | Official pinned `three-0.160.1.tgz`, dependency metadata, Three.js license |
| `originals/` | Untouched baseline handoff inputs: original source ZIP, older index variant, extra README copy |
| `prototype/` | `Living_Planet_v0.1.html` (preserved original v0.1 CDN prototype, 40,706 bytes), `Living_Planet_Rebuilt.html` (v0.5.0 CDN single-file build, 382,339 bytes) and `Living_Planet_Offline.html` (v0.5.0 offline single-file build with embedded Three.js, 1,799,391 bytes); rebuild with `tools/build-standalone.mjs` after source changes |
| `references/` | Original visual reference image and historical planning document (Unreal / 250–1,000 km proposals superseded) |

## Why there are multiple HTML files

The original v0.1 combined HTML (`prototype/Living_Planet_v0.1.html`) and the variants under `originals/` are preserved exactly as historical provenance. The v2 builder generated `prototype/Living_Planet_Rebuilt.html` (CDN mode) and `prototype/Living_Planet_Offline.html` (offline mode, embedding pinned Three.js rev 160) from current source on 2026-12-15, bundling the terrain worker through `globalThis.__LP_WORKER_SOURCE__`. Headless-Chrome smoke checks: over HTTP both booted the v2 blank world with 4 workers and no console errors; from `file://` both rendered via main-thread fallback with 0 healthy workers (no console errors). Neither HTML file is a native installer; direct `file://` launch may have browser-specific storage/worker behavior, so prefer HTTP serving for predictable saves and worker performance.

## Retained reference material

`references/Original-Planet-Visual.png` remains the visual mood reference supplied by the user. `references/Original-Planning-Document.md` is historical; its Unreal recommendation and 250/1,000 km sizes were superseded by Three.js and the fixed 100 km radius. It also proposed features not implemented in v0.1 or v0.2 (caves, creature models, etc.).

## Dependency provenance

`vendor/three-0.160.1.tgz` is the official npm archive, checked against npm's reported SHA-512 integrity, installed offline in a scratch copy, and imported in Node to confirm revision 160 and required exports. `project/package.json` pins `"three": "0.160.1"` and `project/node_modules/` is installed in this workspace for local launch and browser QA; `node_modules/` must not be committed or packaged. Retain the license and notices (`THIRD-PARTY-NOTICES.md`, `vendor/THREE-LICENSE.txt`).

## What changed for bird flight (v0.5.0)

- New pure module `bird-flight.mjs` (planet-centred SI flight forces, stability-augmented trim, stall branch, surface callback contact, telemetry) and procedural Three.js asset/rig module `bird-assets.mjs` (golden-eagle-style raptor, 1,980 triangles, 3 cached materials + 12 cached geometries, flap/glide/tuck/brake pose updater).
- `game.mjs` adds mode `bird`, `#bird` entry/exit, chase camera with offset smoothing/aspect fit/terrain clamp/speed FOV/bank roll, bird HUD + stall banner + touch pad, keyboard/mouse/wheel/touch input, crash/water splash detection + 1.35 s auto-relaunch, R/Esc, world-replace exit, and `planetDebug.stats().bird` telemetry. Tree focus/height in Bird mode follow the bird; terrain.update receives `'survey'` while in Bird.
- `index.html`/`style.css`: 24-symbol inline SVG sprite (new soaring-bird icon), `#bird` button, `#flight-hud`, `#flight-help`, `#stall-banner`, `#bird-pad`, compact mobile flight layout, version label 0.5.
- New tests `bird-flight.test.mjs` (14) and `bird-assets.test.mjs` (5) → 73 tests in 8 files. Playthrough extended with section L2 + mobile Bird checks (39 → 50 checks); visual review adds 07b–07e bird screenshots. Standalone CDN/offline rebuilt (382,339 / 1,799,391 bytes), manifest refreshed to edition 5. Save format 2, generators 1/2 and v1 golden identity unchanged.

## What changed for world generation v2

Game source changes since v0.1.0:

- New pure modules `core.mjs`, `v1.mjs`, `grid.mjs`, `gen2.mjs`; rewritten `world.mjs` facade with dispatch, v2 validation, normalized imported directions, grid decoding cache, and settings.
- New terrain pipeline modules `terrain-core.mjs`, `terrain-material.mjs`, `terrain.worker.mjs`, `terrain.mjs`; `game.mjs` now uses `TerrainManager`, generator controls, interpolated strokes, dirty-cap edits, terrain-first picking, unclamped FPS, v2 storage key with legacy fallback and backup toast, loading overlay, worker-requested trees; `terrain-material.mjs` adds the per-fragment gen2 shader.
- Regenerated standalone HTML for v2 (`prototype/Living_Planet_Rebuilt.html`, `prototype/Living_Planet_Offline.html`), smoke-checked in headless Chrome.
- `index.html` / `style.css` gained the Planet generator controls; `package.json` version became `0.4.0`.
- `tests/` gained `gen2.test.mjs`, `grid.test.mjs`, `terrain.test.mjs`, `v1-golden.test.mjs` + `v1-golden.json`; `world.test.mjs` updated for the v2 default world.
- `examples/generated-world.planet.json` regenerated as a v2 baked world; blank-ocean and painted-island remain v1 fixtures.
- Documentation, schemas (`planet-v2.schema.json` added), QA tooling (`tools/browser/`, `tools/qa/`), standalone builder, and example/handoff checkers updated.

## Releasing a later version

Keep historical artifacts (original prototype, `originals/`, baseline verification records) intact. Commit game changes in `project/`, record app version and save/generator compatibility separately, regenerate standalone HTML and examples when behavior changes, run the relevant CPU/browser checks, and only then regenerate `MANIFEST.json` for the new handoff edition. Do not commit `node_modules/`, browser profiles, QA screenshots, credentials, or logs.
