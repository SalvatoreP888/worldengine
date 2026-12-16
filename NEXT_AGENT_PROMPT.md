# Paste this into the next agent

You are continuing **Living Planet**, a Three.js world-creation and exploration game for Sal, now at **v0.5.0 (world generation v2 + bird flight)**. The repository contains the canonical source, documentation, legacy v0.1 baseline artifacts, sample saves, a browser QA harness, and the pinned Three.js dependency. Read `START_HERE.md`, `AGENTS.md`, `docs/01-PRODUCT-VISION-AND-SCOPE.md`, `docs/03-ARCHITECTURE.md`, `docs/04-WORLD-GENERATION.md`, `docs/09-KNOWN-ISSUES.md`, `docs/12-EXTENSION-CONTRACTS.md`, and `verification/VERIFICATION-REPORT.md` before changing code. `AGENTS.md` and the individual docs describe v2.

## Confirmed direction

- Keep **Three.js 0.160.1** and a fixed **100 km radius** world (`RADIUS = 100000` metres). No engine migration, TypeScript, Vite, or physics engine unless deliberately chosen later.
- Eventual delivery target is a downloadable PC game; current artifact runs in a browser. Desktop packaging is pending.
- The player paints continents/oceans, sculpts terrain, generates seeded worlds (seed, land %, style) with lakes, rivers, mountains, and blended biomes, and explores the same geography from orbit and close to the ground.
- Long-term forms are God, bird, and walking animal, with saving and creative tools. Preserve the clear compact UI and the user's existing work.
- Keep **generator 1 locked** (`project/src/v1.mjs`, golden tests) so v1 files remain bit-compatible; generator 2 changes that alter saved-world appearance require a new generator/version and migration.

## Actual baseline (v0.5.0)

`project/` is canonical: vanilla ES modules + module workers, Three.js 0.160.1, tiny Node HTTP server, 8 test files (**73 tests**, currently passing). `src/` holds `core`, `v1`, `grid`, `gen2`, `world`, `terrain-core`, `terrain-material`, `terrain.worker`, `terrain`, `tree-assets`, `bird-flight`, `bird-assets`, `game`. Implemented: Bird mode (procedural Three.js raptor + pure deterministic force-based flight physics with lift/drag/stall/thrust/bank/tuck, chase camera, HUD, touch pad, crash/water auto-relaunch); format v2 saves with baked grid + legacy v1 migration + corrupt-save backup toast; generator 2 (n=128 grid, calibrated land fraction 0.05–0.9 contract / 10–80% UI, continents/archipelago/highlands, erosion, hydrology, lakes/rivers, climate + continuous biomes + per-fragment colour shader, density trees); generator controls (`#seed`, `#random-seed`, `#land`, `#style`, Generate with loading overlay, Blank ocean); 8 brushes with great-circle interpolation, single 0.05 biome threshold and sea-relative targets in gen2; worker terrain/tree engine with deterministic quadtree plan, analytic normals, pending→active swap, dirty-cap reuse, bounded fallback; terrain-first picking; unclamped FPS HUD; undo/redo (35); import/export 2.5 MB limit; CDP browser QA harness (`tools/browser/`, `tools/qa/`).

Recorded evidence: 73 unit tests pass (incl. 14 bird-flight physics tests and 5 bird-assets tests), example checker passes, `smoke.mjs --new-ui` passes, browser playthrough **50/50** on headless Chrome with **SwiftShader software WebGL** (not a hardware benchmark), visual review includes bird glide/flap/bank/close-up screenshots with zero console errors. No named-GPU performance run or manual human session yet.

## Still pending

Landing/perching and walking-animal bodies/controllers; tree/rigid-body collision beyond the bird's sampled terrain/water clearance (LP-03); optional wind/thermals; polar heading (LP-10); LOD/tree pop polish (LP-11); atmosphere polish (LP-12); context-loss recovery and touch/pinch input (LP-13); autosave/multi-slot/backup restore/slot management; dynamic hydrology from paint; runtime weather/erosion; caves; distant canopy proxies; desktop packaging. World generation still bakes synchronously on main thread behind the overlay. Grid resolution (≈1.56 km at n=128) limits lake/river detail. v2 standalone HTML (`prototype/Living_Planet_Rebuilt.html`, `Living_Planet_Offline.html`) was regenerated 2026-12-15 and smoke-checked in headless Chrome: over HTTP it boots with 4 workers and no console errors; direct `file://` renders via main-thread fallback (0 healthy workers). `MANIFEST.json` is refreshed for handoff edition 5 / game 0.5.0 (format v2 unchanged).

## Start work

1. From the repository root (Node may not be on PATH; here it is `C:\Users\sal\.unsloth\node\node.exe`, v24.18.0):
   ```sh
   cd project
   npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
   node --test tests/*.test.mjs
   npm start
   ```
2. Run `node tools/browser/smoke.mjs --new-ui`, `node tools/qa/worldgen-playthrough.mjs`, `node tools/qa/visual-review.mjs` and `node tools/check-examples.mjs`. Inspect actual rendering on named hardware, exercise Generate/seed/land/style/Random/Blank ocean, paint fast/slow, undo/redo, sea/sun, Explore forest, **Bird flight** (flap climb, bank, tuck dive, stall warning, splash/relaunch, HUD, touch pad), save/reload, legacy v1 load/import, export/import, corrupt-save recovery, mobile layout. Record browser, hardware, screenshots, console errors, and real frame times.
3. Preserve/export any user save before changes. Separate confirmed defects from static risks. Keep generator 1 golden tests and v1 migration intact.
4. Rebuild standalone HTML (`node tools/build-standalone.mjs --mode=cdn` and `--mode=offline`) whenever source changes. The edition-5 builds (CDN 382,339 bytes, offline 1,799,391 bytes) were smoke-checked over HTTP (4 workers, including Bird mode) and `file://` (main-thread fallback); a full standalone playthrough is still useful. `MANIFEST.json` was refreshed for handoff edition 5 / game 0.5.0 / 2026-12-15 (format v2 unchanged); update the historical v1 schema prose only if desired.
5. Prioritize: manual hardware verification/performance tuning (especially dense-forest Bird mode), landing/perching and optional thermals/wind, persistence hardening (import grid-decode error boundary, backup restore/autosave/slots), tree/rigid-body collision and LOD polish, then walking-animal journey. Make focused improvements to existing source, not a fresh scaffold. Do not silently upgrade Three.js or alter generator semantics without compatibility tests.
6. Return the working build, exact changes, evidence of testing, and material remaining limitations. Distinguish features coded from features verified and measured.

The first full gameplay milestone remains: **paint an island (or generate a world), raise a forested ridge, choose it from orbit, fly down, land and walk, change something, save, restart, and revisit the identical place.**
