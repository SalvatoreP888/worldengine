# Verification report — handoff edition 1

**Prepared:** December 5, 2026  
**Scope:** Package recovery, source preservation, documentation, dependency recovery, examples, syntax, and handoff integrity. This report does not assert a new end-to-end WebGL playtest.

## Executed checks

| Check | Result | Evidence |
|---|---|---|
| Recover the supplied source ZIP and original standalone | Passed | Preserved files in `originals/` and `prototype/`; SHA-256 manifest |
| Recover supplied README and two extra index variants | Passed | Exact duplicate relationships and older variant documented in guide 08 |
| Match every canonical source file to the original ZIP | Passed, all 8 files identical | `ORIGINAL-SOURCE-COMPARISON.json` |
| Run original world-engine suite | Passed, 9 tests, 0 failed | `EXISTING-TESTS.txt` |
| JavaScript syntax: world module, game module, server | Passed | `node --check` on each canonical file |
| Obtain pinned dependency | Passed, `three@0.160.1` | `vendor/DEPENDENCY-METADATA.json` |
| Check dependency integrity | Passed against npm-reported SHA-512 | Archive metadata and retained tarball |
| Install supplied archive with network disabled by npm mode | Passed, one package installed | Documented `npm install --offline ...` in a separate scratch copy |
| Import renderer module in Node | Passed, revision 160 | Required exported constructors exist; `InstancedMesh.prototype.dispose` exists |
| Validate three example saves through runtime after JSON round-trip | Passed | `tools/check-examples.mjs`; examples retained |
| Validate examples against supplied structural schema | Passed in schema review | Schema and fixtures; runtime check remains required for vector norm |
| Generate offline combined HTML | Passed | `STANDALONE-BUILD-CHECKS.json`; same source logic with embedded dependency |
| Parse the combined offline module | Passed | `node --check` on the extracted inline module |
| Compare canonical world/game/CSS to original and rebuilt standalone forms | Passed | `STANDALONE-BUILD-CHECKS.json` |
| Package link, checksum, and archive checks | See final records | `PACKAGE-CHECKS.json`, `MANIFEST.json`, `tools/verify-handoff.mjs` |

## Environment recorded

- Node.js: `v24.22.3`
- npm: `11.19.1`
- Python used for assembly: `3.12.16`
- Runtime dependency: Three.js package `0.160.1`, exported revision `160`
- The runtime advertises Node 18+; only the recorded environment is evidenced here.

The npm environment printed an existing warning about an unknown `http-proxy` environment setting. The recorded commands still succeeded. This warning is environment-specific and is not a game dependency.

## Evidence limits

The earlier build could not obtain the renderer dependency and reported only a dependency-error-screen check plus CPU/syntax checks. The current handoff recovers and supplies that dependency, so the earlier download blocker is no longer a package limitation. It does not retroactively validate the earlier rendered game.

No new browser/GPU gameplay session, screenshot comparison, hardware performance benchmark, Windows/macOS desktop packaging test, storage-interruption test, or physics validation was performed as part of this documentation handoff. The offline HTML's loader and syntax are packaged and checked, but its browser startup and rendering still require a real browser run.

The user independently called the prototype solid. That is preserved as user feedback, not substituted for measured acceptance. Static findings in `docs/09-KNOWN-ISSUES.md` identify code behavior and reproduction targets; they are not all claimed to have been visually observed.

## Original test coverage

The nine tests cover the radius and sampled ocean canvas, land/height/biome/ocean editing, spherical locality, seeded terrain reconstruction, selected cube-face shared coordinates, one coarse/fine sample arrangement, face projection inverses, JSON round-trip with stable tree placement, and selected invalid-save cases. The testing guide explains each test's limits.

## First validation required from the next agent

Run the source with the supplied dependency on named hardware. Record blank/generated/edited globe views, close forest, and the complete paint → survey → save/export → restart → import flow. Test patch and face boundaries, poles, the editing reset path, picking at the limb, and the weakest biome strokes. Measure unclamped frame times and memory. Validate browser file operations and the offline HTML separately. Use the provided acceptance matrix and report actual outcomes.

---

# World generation v2 verification (2026-12-15)

**Scope:** Checks run in this workspace on the `feat/world-generation-v2` working tree after implementing format v2, generator 2, generator 1 compatibility, worker terrain/tree pipeline, generator UI, and QA tooling. Node is not on `PATH` here: `C:\Users\sal\.unsloth\node\node.exe` **v24.18.0** was used. Chrome was headless via `tools/browser/cdp.mjs` with **SwiftShader software WebGL** (`--enable-unsafe-swiftshader --use-angle=swiftshader`).

## Unit tests (CPU, no Three.js/GPU)

Command from `project/`: `node --test tests/*.test.mjs` (Node v24.18.0).

**Result: 6 test files, 54 tests, 54 passed, 0 failed** (observed twice during documentation, including after the terrain-material/normals/worker-tree changes). Counts by file:

| File | Tests | Main coverage |
|---|---:|---|
| `world.test.mjs` | 10 | Radius/blank gen2 world, painting, locality, seed determinism, face/LOD sample agreement, projection inverse, save/round-trip terrain/tree identity, invalid save rejection, generated-world round-trip |
| `gen2.test.mjs` | 11 | Land-fraction targets across styles/seeds, determinism/variation, spatial stroke index exactness (60 strokes), 1,600-stroke timing/correctness, single biome threshold + replacement, sea-relative Land/Ocean targets, normalized imported directions, lakes/rivers rendering & tree exclusion, smooth inland-water reconstruction, gen2 tree determinism/density/water exclusion, default-128 timing + payload size |
| `grid.test.mjs` | 9 | Constants/addressing, neighbour table symmetry/distinct slots, duplicate sync, seam/corner sampling continuity, land calibration, determinism/variation, hydrology presence/levels/range, u16q encode/decode + rejection, default-128 budget/stats |
| `terrain.test.mjs` | 15 | Tile layout (33×33 + 128-vertex skirt = 1217 vertices, 6912 indices), descriptors/roots, local positions, skirts, winding, analytic normals, gen2 attributes, gen2 shader injection, determinism/clone safety, tree-patch data, tile bounds/dirty caps, module `node --check`, TerrainManager validation |
| `v1-golden.test.mjs` | 3 | Exact v1 field/colour/tree golden output (generated seeds 17/2026, painted fixture, blank+strokes), v1→v2 canonical migration, blank v1 golden through `validateWorld` |

Observed test console timings (local Node, not browser hardware; tests assert generous ceilings): default 128 grid generation ~275–390 ms and serialized payload ~520 KB (assert <5 s, <700 KB); indexed compile/sampling fast (printed e.g. `indexed compile 2.6 ms, 500 samples 2.4 ms`; assertions <1500 ms / <500 ms). An earlier transient regression during concurrent terrain-engine edits (readiness-dependent close-range survey selection churn causing the playthrough to time out at "survey terrain settled" and starve trees) was fixed by the deterministic quadtree plan; subsequent runs passed.

## Example worlds

Command from repo root: `node tools/check-examples.mjs`.

**Result: passed** for all 3 fixtures through `validateWorld`, JSON round-trip and sampled determinism:
- `blank-ocean.planet.json` (v1 → v2 generator 1, seed 13428, 0 dabs, 142 bytes)
- `generated-world.planet.json` (v2 generator 2, seed 17, generated, continents 38%, grid `n=128 u16q`, 0 dabs, 532,877 bytes)
- `painted-island.planet.json` (v1 → v2 generator 1, seed 44, 5 dabs, 1,012 bytes)

## Browser playthrough (headless Chrome, SwiftShader software WebGL)

Command from repo root: `node tools/qa/worldgen-playthrough.mjs`. Environment: Windows, Chrome headless, CDP harness, 1280×800 viewport (mobile step 390×780), fresh temporary profile, server `project/server.mjs` on a loopback port, 4 worker slots (`hardwareConcurrency−1` clamped 1–4).

**Result (latest observed run on the frozen v2 source): SUMMARY 39 passed, 0 failed.** Earlier runs before the shader/normals/tree-worker follow-up and before the invalid-seed check also passed (38/38). Checks covered:

- **A. Fresh boot:** canonical v2 blank world (version 2, generator 2, generated false, seed 13428, 0 strokes); terrain visible with workers (`{tiles:111, workers:4, fallback:false}` in the latest run); no boot console errors.
- **B. Generate seed 17, continents, 38%:** baked grid settings (`landFraction 0.38`, `style continents`, `grid.n 128`, `encoding u16q`); sampled weighted land share **0.380** (within 0.31–0.45); biomes include forest/grass/ocean/lake (also desert/savanna/tundra/snow/shore); max height **4557 m**; `#world-state` shows `Generated terrain · seed 17 · 38% land` and 0 edits.
- **C. Zoom:** zero blank frames to that point (77 frames, minTiles 105, maxTiles 420).
- **D. Paint:** slow drag committed 11 interpolated dabs; undo enabled/unsaved; single-step fast drag added 3 dabs (11→14); Ctrl+Z/Ctrl+Shift+Z and Undo/Redo buttons restored dab counts.
- **E. Sea level:** +200 m applied and displayed (`200 m`).
- **F. Explore forest:** forest found at h=283 m; orbit centered; Alt-click entered survey; holding W moved the camera (128–200 m across runs); after descending with Q and looking down, tree patches built by workers appeared at forest-floor clearance (**41,193–42,919 trees**, 420 visible tiles across recent runs; earlier 11,266 trees with the prior selection cap).
- **G. Variations & no-blank monitor:** seed 42 archipelago 60% → land share **0.602** with lakes; seed 2026 highlands 30% → **0.300**; Random updated world seed/field keeping style/land; an out-of-range typed seed (`999999999999`) generated a valid random seed and synced the field; RAF monitor recorded **0 zero-tile frames**, minTiles 105, maxTiles 420 across 420–427 frames in recent runs (across edits/generations/zooms).
- **H. Save/reload:** Save wrote `living-planet-world-v2` with name `QA Realm`, status `Saved locally`; reload restored name, seed, generated flag, identical `grid.elevation`, and stroke count.
- **I. Legacy v1 load:** preloaded `living-planet-world-v1` with `painted-island`; loaded as canonical v2 generator 1, grid null, 5 strokes; terrain visible; sample has 6 keys (no `water`).
- **J. Import/undo:** generated v2 file seed 99 / highlands / grid 64 imported; invalid file (`version:99`) rejected with toast `Unsupported or damaged planet file.` and world preserved at seed 99; legacy v1 file imported as generator 1; Undo restored seed 99.
- **K. Export:** download `Imported-Test.planet.json` (135,550 bytes for n=64 fixture) parsed and passed `validateWorld`, seed 99/grid 64.
- **L. Corrupt-save recovery:** invalid JSON in `living-planet-world-v2` copied verbatim to `living-planet-world-v2-backup`; fresh blank world booted; toast `The saved world could not be read. A backup copy was kept.`
- **M. Responsive layout:** at 390×780 Tools toggle visible and clicking collapsed the panel; screenshot captured.
- **Errors:** zero console/page errors across the whole session.

**Artifacts:** screenshots `00-blank.png`, `01-seed17.png`, `02-seed17-zoom.png`, `03-painted.png`, `04-sea200.png`, `05-survey.png`, `06-survey-forest.png`, `07-archipelago.png`, `08-highlands.png`, `09-reloaded.png`, `10-legacy-painted.png`, `11-imported.png`, `12-mobile.png`, plus `report.json` and imported/exported fixtures, written to `C:\Users\sal\AppData\Local\Temp\opencode\lp-qa\playthrough\`. These are temporary QA artifacts outside the repository.

**Screenshot/visual note:** screenshots were inspected during the session. Early views (before the terrain engineer's final shader/normals pass) showed blocky per-vertex colouring; the final material uses per-fragment colour and analytic normals as documented in `docs/05-RENDERING-AND-CAMERAS.md`. Automated brightness checks in `smoke.mjs` exist; the final documentation pass did not complete a human art review on hardware.

## Standalone HTML smoke (ad-hoc, headless Chrome)

Regenerated files present in `prototype/` (2026-12-15): `Living_Planet_Rebuilt.html` (CDN mode, 303,749 bytes) and `Living_Planet_Offline.html` (offline mode with embedded Three.js, 1,720,801 bytes). A temporary CDP smoke script loaded each in headless Chrome (SwiftShader, 1280×800) and waited for `#loading` hidden, `window.planetDebug` and visible tiles:

| File / access | Result |
|---|---|
| `Living_Planet_Rebuilt.html` via `file://` | v2 blank world boots; terrain tiles visible (`tiles: 51`, `pending: 68` at sample time); **`workers: 0`, `fallback: true`**; no console errors |
| `Living_Planet_Offline.html` via `file://` | v2 blank world boots; terrain tiles visible (`tiles: 45`); **`workers: 0`, `fallback: true`**; no console errors |
| `Living_Planet_Rebuilt.html` served over HTTP (temp loopback server) | v2 blank world boots; `tiles: 111`, `cache: 146`, **`workers: 4`, `fallback: false`, `pending: 0`, `resolved: true`** after settling; no console errors |
| `Living_Planet_Offline.html` served over HTTP (temp loopback server) | Same healthy state: `tiles: 111`, `workers: 4`, `fallback: false`, `pending: 0`, `resolved: true`, no console errors |

The Blob-URL module worker did not become healthy under `file://` in this headless environment; the bounded main-thread fallback still produced terrain. No full playthrough was run on the standalone files, and real browsers/`file://` localStorage behavior were not exhaustively tested. Documented in `docs/09-KNOWN-ISSUES.md` LP-14.

## Other checks / not run

- `tools/browser/smoke.mjs` and `--new-ui` were exercised during harness development (see `tools/browser/README.md`); the final verification pass centered on the full playthrough above.
- **Not run / not verified in this pass:** named-GPU hardware browser session, manual human playthrough, frame-time/memory/VRAM benchmarking, real-device touch/performance, automatic WebGL context-loss recovery, full standalone playthrough, desktop packaging, physics/collision. `MANIFEST.json` was refreshed for handoff edition 4 (game 0.4.0, 2026-12-15) and `tools/verify-handoff.mjs` passes against it.
- **Evidence limits:** the automated playthrough uses headless Chrome with SwiftShader software WebGL. It establishes module/worker loading, DOM control wiring, WebGL rendering presence, storage, file import/export, mobile layout, and the absence of whole-terrain blank frames in the monitored animation frames for that environment. It does **not** establish hardware frame rate, visual quality, or long-session stability. The design/implementation notes in `docs/09-KNOWN-ISSUES.md` list remaining limits (grid resolution ≈1.56 km, static hydrology, synchronous world bake, LP-03 collision, LP-10 polar heading, LP-11 LOD/tree pops, LP-12 atmosphere, LP-13 context loss/touch, single save slot without autosave/restore UI).
- **Final counts:** 6 unit-test files / 54 tests passing; `tools/qa/worldgen-playthrough.mjs` has 39 checks (39 passed in the final run on the frozen source); `MANIFEST.json` refreshed for handoff edition 4 and verified.


---

# Art, assets and relief pass verification — v0.4.0 (2026-12-15)

**Scope:** checks run after the v0.4.0 world-generation/art pass on the same branch and environment (Node v24.18.0 at `C:\Users\sal\.unsloth\node\node.exe`; headless Chrome via CDP with SwiftShader software WebGL; 1280×800, mobile 390×780). No save-format, schema or storage-key changes occurred in this pass (format 2, generator 2 tuned / generator 1 locked).

## Unit tests

Command from `project/`: `node --test tests/*.test.mjs`.

**Result: 6 test files, 54 tests, 54 passed, 0 failed.** New/changed coverage:

- `tree-assets.test.mjs` (3 tests, new): merged conifer/broadleaf geometries expose position/normal/color over >100 vertices, unit normals, finite vertex colours in linear `[0,1]`, height ≈1.0–1.2 units with trunk base near y=0 and compact width, foliage-dominant greens plus bark colour, cached shared flat-shaded vertex-colour material.
- `terrain.test.mjs` (15 tests, updated): gen2 tiles now expose `aSlope` over all top+skirt vertices with values in `[0,1]`; shader source check expects `attribute float aSlope;`, `vLpSlope = aSlope;`, the slope rock line and the water-roughness override; tree-patch records include `kind` (`conifer`/`broadleaf`).
- `world.test.mjs` (10), `gen2.test.mjs` (11), `grid.test.mjs` (9), `v1-golden.test.mjs` (3): unchanged and passing, including land-fraction targets and v1 golden field/colour/tree identity after the relief/palette/tree changes.

## Browser playthrough and smoke

- `node tools/browser/smoke.mjs --new-ui`: **ok: true**, zero console errors, v2 blank world, workers 4 / fallback false, all new generator controls present; shader with `aSlope` and roughness override compiles cleanly in WebGL2.
- `node tools/qa/worldgen-playthrough.mjs`: **SUMMARY 39 passed, 0 failed**, zero console/page errors; no blank terrain frames across monitored edits/generations; generator land shares (0.380 / 0.602 / 0.300), save/reload, legacy v1 load/import, v2 import/export, invalid import rejection, corrupt-save backup, out-of-range seed fallback and mobile Tools toggle all pass.
- Bug found and fixed during visual QA: a pending (null group) tree cache entry could reach `disposeTreeGroup` when evicted, raising `TypeError: Cannot read properties of null (reading 'children')`; `disposeTreeGroup` now returns early for missing groups, and the subsequent visual-review and playthrough runs recorded zero page errors.

## Visual review (headless Chrome, SwiftShader)

Command: `node tools/qa/visual-review.mjs`. It writes `QA_TMP_DIR\visual-review\{01-seed17-overview,02-seed17-sun215,03-seed17-zoom,04-archipelago,05-highlands,05b-highlands-zoom,06-forest-survey,07-forest-higher,08-mobile}.png` and `errors.json`. Runs ended with `errors []`; the lead inspected the screenshots and iterated:

1. First art pass produced a huge blown-out white specular disc on oceans/lakes from lowering water roughness to 0.24–0.34; retuned the roughness mix target to ≈0.58, leaving a soft sun sheen in overview and calm zoomed water.
2. First snow-line noise reuse of the detail signal produced aliased blocky snow patches; switched snow variation and rock strata to the smooth `treeDensity` field / smooth sine, giving blended snow caps and rock colours.
3. Night-side forest survey was nearly black; added a cool opposite-sun fill light (0.5) and selected a daylight forest for the review script, after which canopy species/tints read clearly.
4. Trees in the survey screenshot render as mixed broadleaf blobs and layered conifers with varied greens; the forest-coverage disc edge remains visible at higher survey altitudes (documented local 200-patch limit).

These captures confirm the new look is present and stable in the software-rendered browser; they are not a hardware GPU performance or art-quality sign-off.

## Standalone bundle smoke (v0.4.0)

Rebuilt `prototype/Living_Planet_Rebuilt.html` (CDN, 303,749 bytes) and `prototype/Living_Planet_Offline.html` (offline with embedded Three.js, 1,720,801 bytes) using the module-registry bundler, which now also bundles `tree-assets.mjs` into the main bundle. Offline HTML served over loopback HTTP in headless Chrome: booted with `{tiles:15, workers:4, fallback:false}`, generated seed 17 with `{tiles:111, workers:4, fallback:false, resolved:true}`, zero console errors, UI eyebrow `World forge · 0.4`.

## Manifest

`tools/refresh-manifest.mjs` stamps the current release metadata (at that time `formatVersion: 3`, game baseline `0.3.0`, handoff edition 3; updated to edition 4 / 0.4.0 in the v0.4.0 pass below), prepared 2026-12-15. After regeneration, `tools/verify-handoff.mjs` is run and must report `status: passed` with zero failures (see final session report; run the command to re-verify any working-tree edits).

## Remaining limits / not run

Named-GPU hardware browser session, manual human playtest, frame-time/memory/VRAM benchmarking, desktop packaging, physics collision, full standalone playthrough and cloud/shadow/bloom systems remain out of scope for this pass. Documented v0.4.0 limits: slope-based rock/snow and water specular are shader-only (CPU `terrainColorV2` has no slope input), generator 2 detail/palette/tree-species were tuned in place without a generator-number bump (v1 goldens remain exact), forest coverage remains a local 200-patch disc with an abrupt 1,300 m clearance cutoff, hydrology stays baked at 1.56 km grid resolution, and world baking is still synchronous on the main thread.

---

# Asset rebuild verification — v0.4.0 (2026-12-15)

**Scope:** checks run after rebuilding the procedural tree/ground-prop assets and UI icon/logo assets from scratch (`feat/asset-rebuild`, merged to `main`). Environment unchanged: Node v24.18.0 at `C:\Users\sal\.unsloth\node\node.exe`; headless Chrome via CDP with SwiftShader software WebGL (1280×800; mobile 390×780). Save format v2 and all storage/import rules unchanged.

## Unit tests

Command from `project/`: `node --test tests/*.test.mjs`.

**Result: 6 test files, 54 tests, 54 passed, 0 failed.** New/changed coverage:

- `tree-assets.test.mjs` (5 tests, rewritten): fir (drooping whorls, spire, bark+foliage colours, deterministic rebuild), pine (curved stem, upper-crown vertex distribution, distinct geometry), broadleaf (forked trunk lobes, height/width bounds), bush + rock ground-prop meshes (bounds, vertex budgets, green/stone colour dominance, deterministic rock rebuild), and cached `getTreeAssets()` family (`fir`,`pine`,`broadleaf`,`bush`,`rock` geometries + shared flat-shaded vertex-colour material; legacy `buildConiferGeometry` alias).
- `terrain.test.mjs` (16 tests): tree-patch records carry species kinds `fir`/`pine`/`broadleaf` and generator-1 patches return empty prop arrays; new generator-2 scatter test verifies deterministic trees + boulders/shrubs from `scatterAt` with valid fields around a land+forest stroke fixture.
- `world.test.mjs` (10), `gen2.test.mjs` (11), `grid.test.mjs` (9), `v1-golden.test.mjs` (3): all passing; v1 golden field/colour/tree identity unchanged.

## Browser playthrough and smoke

- `node tools/browser/smoke.mjs --new-ui`: **ok: true**, zero console errors, workers 4 / fallback false, SVG icons/logo render (screenshot inspected), generator controls present.
- `node tools/qa/worldgen-playthrough.mjs`: **SUMMARY 39 passed, 0 failed**, zero console/page errors, no blank terrain frames; generator land shares (0.380 / 0.602 / 0.300), save/reload, legacy v1 boot/import, v2 import/export, invalid import rejection, corrupt-save backup, out-of-range seed fallback and mobile Tools toggle (now `display:flex`, 56.7×26 px) all pass.

## Visual review (headless Chrome, SwiftShader)

Command: `node tools/qa/visual-review.mjs`; artifacts under `QA_TMP_DIR\visual-review\`; run ended with `errors []`. Inspected screenshots:

- `06b-forest-close.png` (new canopy-level close-up, 126 m altitude): clearly distinct broadleaf trees with visible forked trunks/branches and clustered faceted canopy lobes, umbrella pine crowns, small shrubs and open grass clearings, with broad green tint variation between trees and no visual tearing; the previous uniform cone/dot forest is gone.
- `06-forest-survey.png` / `07-forest-higher.png`: dense mixed-species canopy with visible color/species variation; local coverage disc limit still visible at higher survey altitude.
- `01-seed17-overview.png`, `02-seed17-sun215.png`, `03-seed17-zoom.png`, `04-archipelago.png`, `05-highlands.png`, `05b-highlands-zoom.png`: v0.3.0 terrain/atmosphere art unchanged and passing.
- `08-mobile.png` plus a dedicated 390×780 capture: stacked brand row, wrapped action icon buttons, panel starting below the header and scrolling; no brand/action/panel overlap.

## Standalone bundle smoke (v0.4.0)

Rebuilt `prototype/Living_Planet_Rebuilt.html` (CDN, 303,749 bytes) and `prototype/Living_Planet_Offline.html` (embedded Three.js, 1,720,801 bytes); bundler now includes the rebuilt `tree-assets.mjs` and the inline SVG sprite in `index.html`. Verified deterministic: a fresh offline rebuild is byte-identical to the committed prototype (SHA-256 match), and the offline build booted over loopback HTTP with 4 workers, seed-17 generation and zero console errors (earlier v0.4 iteration check; final CI/Pages workflow re-checks byte equality on every deploy).

## Manifest

`tools/refresh-manifest.mjs` stamps `formatVersion: 4`, game baseline `0.4.0`, handoff edition 4, prepared 2026-12-15. After regeneration, `tools/verify-handoff.mjs` reports `status: passed` with zero failures for all listed files.

## Remaining limits / not run

Named-GPU hardware browser run, manual human playtest, real frame-time/memory benchmarking, desktop packaging, physics collision and a full standalone playthrough remain out of scope. Ground props add up to two more instanced draw calls per populated patch; software-rendered QA frame rates (~1–2 fps in close forest) are not hardware figures. Asset limits: no wind/animation, no impostor LOD, no species-specific collision or snow-capped tree variants; forest/prop coverage stays within the local 200-patch window and 1,300 m clearance cutoff.

---

# Bird flight verification — v0.5.0 (2026-12-15)

**Scope:** verification after adding Bird mode (procedural Three.js raptor + pure force-based flight physics, chase camera, flight HUD, touch pad, crash/relaunch) on branch `feat/bird-flight`, merged to `main`. Environment unchanged: Node v24.18.0 at `C:\Users\sal\.unsloth\node\node.exe`; headless Chrome via CDP with SwiftShader software WebGL (1280×800 desktop; 390×780 portrait). Save format v2, generators 1/2, storage keys, examples and v1 goldens unchanged.

## Unit tests

Command from `project/`: `node --test tests/*.test.mjs`.

**Result: 8 test files, 73 tests, 73 passed, 0 failed.**

- `bird-flight.test.mjs` (new, 14): gravity free-fall, stable neutral glide (L/D, sink, lift≈W cosγ), flap thrust + coast-down, climbing with flap, climb-without-flap stall + recovery, low-speed stall + dive recovery, banked turn + auto-level, dive/tuck speed & drag, aero coefficient/stall split, thin-air high-altitude stall, terrain snap/no-tunnel/crash, invalid input/callback atomicity, determinism/orthonormal orientation/frame-rate consistency/poles, reset relaunch.
- `bird-assets.test.mjs` (new, 5): cached 8-geometry family + feather/keratin/eye materials (1,980 triangles), lofted body/head/hooked beak geometry & determinism, mirrored 2.14 m wings with dark primaries/warm coverts, banded tail + talons/eyes, articulated rig glide/flap/wrist-lag/tuck/brake/head poses + dispose.
- Existing suites: `world` 10, `gen2` 11, `grid` 9, `terrain` 16, `tree-assets` 5, `v1-golden` 3 — all pass; generator-1 golden outputs and v2 save round-trips unchanged.

## Browser QA

- `node tools/browser/smoke.mjs --new-ui`: **ok: true**, consoleErrors [], 4 workers, fallback false, exceptions 0, tiles 111.
- `node tools/qa/worldgen-playthrough.mjs`: **SUMMARY 50 passed, 0 failed**, zero console/page errors, zero blank terrain frames (367 monitored frames). New section L2 + mobile Bird checks passed: Bird entry with HUD/visible 3D bird/panel hidden; Space+W climb (thrust 8.6 N, vario 4.2 m/s, +1.2 m); live HUD speed/vario/mode; D bank 60° and heading +9.8°; S+Shift tuck dive (speed 23.3 from 21.6, vario −12.3 m/s, path < −15°); ocean splash at 32.3 m/s with `Splash! Re-launching in a safe glide…` toast; auto relaunch at 170 m / 25.9 m/s clearing crash flags; R relaunch; Escape → God view, panel restored, mode label God, world JSON byte-identical; 390×780 Bird HUD (106–153 px), bird pad (539–658 px), status top 668 px — no overlaps; synthetic touch Flap pointerdown drove `flapPower` 0.70. Screenshots `12-bird-entry.png`, `12b-bird-flight.png`, `12c-bird-bank.png`, `12d-bird-splash.png`, `12e-bird-relaunched.png`, `13-mobile-bird.png` saved.
- Ad-hoc standalone/offline smoke (script run with the production offline HTML served over loopback HTTP): booted with 4 workers, generated seed 17, entered Bird mode, flap climbed, zero console errors; fresh offline rebuild is byte-identical to committed `prototype/Living_Planet_Offline.html` (SHA-256 `41215322c21d3590e1b5cfa2e30fd85707e5d99e3c82c0c54575e21804760820`).

## Visual review

`node tools/qa/visual-review.mjs` completed with `errors []`; new captures inspected:

- `07b-bird-glide.png`: golden-brown raptor ~300 px wingspan over dense 35k-tree forest and coastline; back/wing-tip/tail colour separation, fanned tail and flight HUD readable at 1280×800.
- `07c-bird-flap.png`: flapping pose while climbing with HUD Flapping 100% and +climb; forest/trees streamed around the chase camera.
- `07d-bird-bank.png`: 60° bank with rolled horizon, wing silhouette and banked turn; no console errors.
- `07e-bird-close.png`: 2.6 m close-up showing layered golden coverts/secondaries, dark fingered primaries, dark body, pale head/neck, banded tail and tucked talons.
- Prior `01`–`06b`, `08` captures remain unchanged (terrain/atmosphere/tree art). Mobile Bird HUD/pad screenshot `13-mobile-bird.png` inspected: full wingspan fits, no HUD/pad/status overlap.

## Manifest

`tools/refresh-manifest.mjs` stamps `formatVersion: 4`, game baseline `0.5.0`, handoff edition 5, prepared 2026-12-15. `tools/verify-handoff.mjs` reports `status: passed` after regeneration (all files listed, zero failures).

## Remaining limits / not run

Named-GPU hardware session, manual human playtest, real frame-time/memory/VRAM benchmarking, desktop packaging, landing/perching, tree/triangle collision, weather/thermals/wind, and a full standalone playthrough remain out of scope. Dense-forest Bird mode under SwiftShader can run near 1 fps and therefore in slow motion (dt clamp 0.05 s/frame); ocean/blank-world QA runs ~9–12 fps. Flight uses a stability-augmented flight-path trim rather than raw 6-DOF control-surface inertia; there is no sideslip/yaw model. Birds can pass through tree crowns; terrain/water contact samples `field.surface` once per frame. Flight state is ephemeral and never saved.
