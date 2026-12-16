# Living Planet · Worldengine

**Paint a planet. Generate living geography. Explore the places you create. Save your world.**

Living Planet is a Three.js prototype for creating and exploring a spherical world with a **100 km radius**. Start from an ocean canvas, generate seeded planets with continents, mountain belts, climate-biome bands, lakes and rivers, paint terrain and biomes, and descend from God view into the same geography. The long-term goal is a downloadable PC game with bird flight, walking animals, and creative tools. **Bird flight is now playable** (v0.5.0): a procedural Three.js golden-eagle-style raptor with force-based lift, drag, flap thrust, diving, banking turns and stall.

This repository contains **v0.5.0 — world generation v2 + bird flight** along with the preserved v0.1 baseline artifacts and verification records. Legacy v1 saves are migrated to canonical v2 records and still evaluate through the locked generator 1 recipe (`project/src/v1.mjs`).

**New developer or agent?** Start with [START_HERE.md](START_HERE.md), [NEXT_AGENT_PROMPT.md](NEXT_AGENT_PROMPT.md), and [AGENTS.md](AGENTS.md).

## Project at a glance

| | Current v0.5.0 |
|---|---|
| World | One sphere, **100,000 m radius**; metres are canonical units |
| Renderer | Three.js **0.160.1**, pinned for offline installation |
| Source | Vanilla JavaScript ES modules, HTML, CSS, module Web Workers; no build step |
| Generation | **Generator 2**: baked cube-sphere elevation + water grid (default n=128, u16q base64), calibrated land fraction, domain-warped continents, clustered mountain belts, thermal erosion, priority-flood hydrology, stream-power carving, lakes/rivers, six continuous-weight land biomes, climate bands + rain shadow; **Seed / Land % / Style** controls and Random. **Generator 1** preserves the original v1 recipe |
| Terrain engine | Worker-built cube-sphere tiles (33×33 + skirt), analytic normals, pending→active revision swap keeping old terrain visible, dirty-cap tile reuse, deterministic quadtree plan, per-fragment gen2 colour/relief shader (slope rock, patchy snow, water glints) vs v1 vertex colours, worker tree patches for firs, umbrella pines, broadleaves, boulders and shrubs, sunlit atmosphere limb + tinted star field + cool fill light, procedural articulated raptor (1,980 triangles, vertex-coloured feathers/keratin/eyes) rendered in a floating-origin chase camera |
| Exploration | God/orbit view, height-following survey camera, and **Bird mode**: a real-time Newtonian gliding raptor with gravity, aerodynamic lift/drag, flap thrust, tuck-dive, air brake, banked turns, stall, terrain/water impact + auto-relaunch, chase camera, flight HUD and mobile touch pad |
| Persistence | Format **version 2** JSON with baked grid; localStorage `living-planet-world-v2` with legacy `living-planet-world-v1` fallback migration; corrupt-save `-backup` copy + visible toast; one manual slot; JSON import/export (2.5 MB limit) |
| Future delivery | Downloadable PC game; desktop packaging, walking animals, landing/perching, weather/thermals, dynamic hydrology and broader collision are pending |

## Play online

GitHub Pages serves the latest single-file offline build at **https://salvatorep888.github.io/worldengine/** (deployed from `main` by `.github/workflows/pages.yml`, which verifies that `prototype/Living_Planet_Offline.html` matches a fresh rebuild of `project/` before publishing). The page is a self-contained HTTPS site with no external requests; saves use that origin's browser storage, so export world files for safekeeping.

## Run locally

Clone this repository using a GitHub account with access, then open a terminal in the repository root. Install Node.js and npm first. The source declares Node 18+; checks here used Node 24.18.0 (see the [verification report](verification/VERIFICATION-REPORT.md)). On the current Windows workspace Node is not on `PATH`: use `C:\Users\sal\.unsloth\node\node.exe`.

```sh
cd project
npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
npm start
```

Open **[http://localhost:5173](http://localhost:5173)** on the same computer. Keep the terminal running while playing; press Ctrl+C to stop. The install command uses the bundled official Three.js archive, so dependency installation needs no registry download. The game requires working WebGL and module Web Worker support. The server binds to `127.0.0.1`.

For other ports, normal online installation, browser QA commands, standalone builds, and troubleshooting, see [Setup and operations](docs/02-SETUP-AND-OPERATIONS.md).

### Try the loop

1. Begin with the blank ocean canvas, or set **Seed**, **Land %**, **Style** (Continents / Archipelago / Highlands) and click **Generate** (or **Random**). A loading overlay appears while the grid bakes; generation is undoable.
2. Inspect lakes/rivers, mountains, and biomes from God view. Paint with the eight brushes (Land, Ocean, Raise, Lower, Forest, Grass, Desert, Snow) — drags are interpolated along the sphere and committed on release.
3. Rotate and zoom in God view; use **Explore** or Alt-click to enter survey mode.
4. Click **Bird** to launch the procedural raptor from the current view: **W/S** climb/dive, **A/D** bank, **Space** flap, **Shift** tuck, **X** air brake, drag to steer, **R** relaunch, **Esc** back to God view. Chase the forest canopy, climb on flapping thrust, tuck into a dive, and watch the stall banner if you bleed too much speed.
5. Inspect the same terrain close to the surface, descend into forests, then return to God view.
6. Save locally (`living-planet-world-v2`) and export a JSON backup before closing or changing browser origins. Import accepts v2 files and legacy v1 worlds.

See [Controls and user flows](docs/07-CONTROLS-AND-USER-FLOWS.md) for the complete input reference. Browser-local saves depend on browser profile, hostname, and port. Export worlds before changing any of those.

## What is implemented

- Generator 2 seeded world baking: continents/archipelago/highlands styles, land-fraction target (UI 10–80%; contract 5–90%), exact 32-bit seed entry + Random, baked global elevation and water grid with erosion/hydrology, lakes and rivers.
- Climate-driven continuous biome weights blending snow, tundra, desert, savanna, forest, and grass plus shore/ocean/lake; ridged mountain crags and density-varied biome tints; smooth per-fragment terrain colours with steep-slope rock, noise-shifted snow line and water sun glints; canopy density shared by forest colour and tree placement.
- Rebuilt procedural asset library (`tree-assets.mjs`): three climate-selected tree species — drooping-whorl firs, curved-trunk umbrella pines and forked clustered broadleaves — plus scattered boulders and low shrubs on non-tree cells; merged vertex-coloured flat-shaded low-poly geometry with per-instance tint/roll variation and one instanced draw per asset per patch.
- **Bird flight (`bird-flight.mjs`, `bird-assets.mjs`):** pure deterministic force model for a 3.6 kg / 2.1 m wingspan raptor — gravity toward planet centre, `½ρV²SCL(α)` lift with a stalled-lift branch, induced + parasitic + stall drag, altitude-thinned air, flap thrust fading toward top speed, tuck wing area/drag reduction and air brake. A stability-augmented lift trim follows the commanded flight path (glide −5.7°, **W** climbs, **S** dives, **Space** raises trim to level, bank carries 1/cosφ load), so holding climb without flapping bleeds speed and stalls. Procedural Three.js raptor with lofted body/head, hooked beak, glossy eyes, tucked talons, fanned banded tail, layered wing coverts/secondaries and dark fingered primaries; shoulder/elbow pivots animate flap up/down stroke with lagging wrists, glide dihedral, tuck sweep/fold and brake tail fan. Third-person chase camera (aspect-aware distance, bank roll, speed FOV, terrain clearance), glass flight HUD, stall banner, keyboard/mouse/touch controls and crash/water splash auto-relaunch.
- Rebuilt inline SVG UI asset sprite: custom planet-with-ring logo (header and loading screen), colour-coded brush pictograms and action icons (God view, Explore, zoom, save/export/import, dice, sparkles, waves, undo/redo), self-contained in `index.html` with a stacked narrow-screen header layout.
- Eight brushes with great-circle stroke interpolation, single 0.05 biome threshold, and sea-relative Land/Ocean targets in generator 2 (legacy rules retained for generator 1).
- Deterministic cube-sphere terrain engine in module Web Workers: analytic normals, pending→active revision swap without blank terrain, dirty-cap tile reuse, bounded main-thread fallback, worker-tree-patch instanced conifers.
- Terrain-first picking, sea-level and sunlight controls, God/orbit camera, height-following survey camera, unclamped FPS HUD indicator.
- Undo/redo (35 in-memory snapshots), canonical v2 saves with legacy v1 migration, corrupt-save backup copy + toast, export/import, 2.5 MB import limit.
- Locked generator 1 compatibility for existing v1 worlds (field, colour, trees) verified by golden fixtures; legacy examples preserved.
- Zero-dependency headless-Chrome QA harness (`tools/browser/`, `tools/qa/`).

The central design contract is **one geographic source of truth across altitude**: a mountain, lake, or forest region seen from orbit must correspond to the place approached on the surface. Terrain continuity, camera clearance, and distant forest representation still have documented limits; see the [known issues](docs/09-KNOWN-ISSUES.md).

### Still planned / not implemented

Walking-animal avatars/controllers, landing/perching, tree or rigid-body collision, autosave/multiple slots, bookmarks, shared player/camera state, dynamic hydrology from painted terrain, runtime erosion/weather/thermals, distant canopy proxies, caves/overhangs, and desktop packaging. Generator 1 worlds keep their old appearance without lakes/rivers or new biomes; survey remains a free camera, not an animal. Flight state is ephemeral (not saved). Follow the [development roadmap](docs/11-DEVELOPMENT-ROADMAP.md) in dependency order.

## Visual direction

The supplied reference expresses the intended lush, atmospheric, stylized world. **It is visual inspiration supplied by the user, not a screenshot of this prototype or evidence of implemented graphics.**

<details>
<summary>View the original planet reference</summary>

![Original visual reference: green continents and forests on an atmospheric ocean planet](references/Original-Planet-Visual.png)

</details>

## Documentation

The handoff includes **12 focused guides** plus the consolidated [Living-Planet-Handoff-Guide.md](Living-Planet-Handoff-Guide.md) (a legacy v0.1 reading copy; v2 changes are documented in the individual guides) and the historical [design contract](docs/superpowers/specs/2026-12-15-world-generation-v2-design.md).

| Guide | What it covers |
|---|---|
| [01 · Product vision and scope](docs/01-PRODUCT-VISION-AND-SCOPE.md) | Confirmed decisions, scale, implemented v2 functionality, and future scope |
| [02 · Setup and operations](docs/02-SETUP-AND-OPERATIONS.md) | Launching, offline dependency install, tests, browser QA harness, standalone builds, troubleshooting |
| [03 · Architecture](docs/03-ARCHITECTURE.md) | Module map (core/v1/grid/gen2/world/terrain/bird/game), worker revision flow, bird physics pipeline, editing transactions, persistence, debug surface |
| [04 · World generation](docs/04-WORLD-GENERATION.md) | Generator 2 grid recipe, erosion/hydrology/lakes/rivers, climate/biomes, colour, trees, ground props, grid encoding, generator 1 compatibility |
| [05 · Rendering and cameras](docs/05-RENDERING-AND-CAMERAS.md) | TerrainManager worker pipeline, revision swap, dirty caps, analytic normals, gen2 fragment shader, tree patches, bird avatar/flight physics/chase camera, picking |
| [06 · Saves and file formats](docs/06-SAVES-AND-FILE-FORMATS.md) | Canonical v2 schema, grid encoding/validation, v1 migration, storage keys/backup, import/export, undo, what persists |
| [07 · Controls and user flows](docs/07-CONTROLS-AND-USER-FLOWS.md) | Seed/Land/Style/Random/Generate flows, painting, explore, bird flight keyboard/mouse/touch controls, save/reload/migration, import/export |
| [08 · Provenance and package contents](docs/08-PROVENANCE-AND-PACKAGE-CONTENTS.md) | Original artifacts, current files, schemas, QA tooling, dependency provenance, release practice |
| [09 · Known issues](docs/09-KNOWN-ISSUES.md) | v2 status for LP-01…LP-14, new grid/hydrology limits, additional notes, next tasks |
| [10 · Testing and acceptance](docs/10-TESTING-AND-ACCEPTANCE.md) | Unit test inventory (73 tests in 8 files), commands, 50-check browser playthrough, bird-flight acceptance matrix, manual journey |
| [11 · Development roadmap](docs/11-DEVELOPMENT-ROADMAP.md) | Phase progress after v0.5.0 (bird flight delivered; landing, walking animal, persistence, desktop remaining) |
| [12 · Extension contracts](docs/12-EXTENSION-CONTRACTS.md) | Generators/versions, grid/shader attributes, worker revision rules, bird flight API, save transactions, simulation scope |

Additional entry points: [Contribution guidance](CONTRIBUTING.md), [version notes](VERSION-NOTES.md), [verification evidence](verification/VERIFICATION-REPORT.md), and [sample worlds](examples/README.md).

## Repository map

| Path | Purpose |
|---|---|
| [`project/`](project/) | Canonical editable application; make gameplay changes here |
| [`project/src/`](project/src/) | `core`, `v1`, `grid`, `gen2`, `world`, `terrain-core`, `terrain-material`, `terrain.worker`, `terrain`, `tree-assets`, `bird-flight`, `bird-assets`, `game` ES modules + `style.css` |
| [`project/index.html`](project/index.html) / [`project/src/style.css`](project/src/style.css) | Interface markup and styling incl. generator controls, inline SVG asset sprite, flight HUD, stall banner, touch flight pad |
| [`project/server.mjs`](project/server.mjs) | Local development HTTP server |
| [`project/tests/`](project/tests/) | 8 Node test files, 73 tests (world, gen2, grid, terrain, tree-assets, bird-flight, bird-assets, v1-golden + fixture) |
| [`prototype/`](prototype/) | Preserved original v0.1 CDN HTML plus regenerated v2 single-file builds (`Living_Planet_Rebuilt.html` CDN, `Living_Planet_Offline.html` offline) |
| [`docs/`](docs/) | Focused engineering/product guides, v2 design spec under `superpowers/specs/` |
| [`schemas/`](schemas/) | `planet-v2.schema.json` (canonical v2 + accepted v1 input) and historical `planet-v1.schema.json` |
| [`examples/`](examples/) | One canonical v2 generated world (seed 17, grid n=128) and two legacy v1 fixtures |
| [`tools/`](tools/) | Standalone builder, example/manifest checkers, browser QA harness (`browser/`) and playthrough scripts (`qa/`) |
| [`vendor/`](vendor/) | Pinned Three.js archive, dependency metadata, license |
| [`verification/`](verification/) | Recorded verification results, evidence limits, and v2 checks |
| [`originals/`](originals/) / [`references/`](references/) | Preserved source inputs, visual reference, historical planning |

Files under `originals/` and `prototype/Living_Planet_v0.1.html` are historical baselines. Earlier Unreal and 250/1,000 km proposals are superseded by Three.js and the 100 km radius. Statements in the preserved handoff about no repository being configured describe the pre-upload snapshot; this `worldengine` repository is the continuation location.

## Tests and verification

From the repository root (prefix with `& 'C:\Users\sal\.unsloth\node\node.exe'` where Node is not on PATH):

```sh
npm --prefix project test          # 8 files, 73 tests observed passing
node tools/check-examples.mjs      # runtime validation + round-trip + CPU determinism
node tools/browser/smoke.mjs       # headless Chrome startup smoke (needs Chrome)
node tools/qa/worldgen-playthrough.mjs   # 50-check end-to-end browser scenario (incl. bird flight/crash relaunch/mobile pad)
node tools/qa/visual-review.mjs          # art-review screenshots: overview, sun angle, zoom, styles, forest, bird flight (glide/flap/bank/close), mobile
node tools/verify-handoff.mjs      # verifies the regenerated edition-5 MANIFEST.json
```

Recorded evidence for v0.5.0: **73 passing unit tests** across 8 files (including 14 flight-physics tests and procedural bird geometry/rig tests), example checker passed, **smoke** passed, and the browser playthrough **50/50 checks** on headless Chrome with **software WebGL (SwiftShader)** — including generator controls/land targets, paint interpolation, undo/redo, lakes/biomes, survey/trees, bird flight (flap climb, HUD, banked turn, tuck dive, ocean splash + auto relaunch, manual relaunch, Esc mode return, untouched world), mobile layout, mobile Bird HUD/touch pad without overlap, touch Flap input, and no blank terrain frames. Visual review captured and inspected new bird glide/flap/bank/close-up screenshots with zero console errors. SwiftShader is not a hardware benchmark; no named-GPU/hardware performance baseline or manual human playthrough is recorded. See the [verification report](verification/VERIFICATION-REPORT.md) for exact scope, environment, and limits.

`MANIFEST.json` was refreshed for handoff edition 5 / game 0.5.0 / 2026-12-15 (after v2 source, docs, examples and standalone builds were finalised). Run `node tools/verify-handoff.mjs` to check every listed file; run `tools/refresh-manifest.mjs` only when deliberately preparing a new release snapshot.

## Continue development

Read the [next-agent brief](NEXT_AGENT_PROMPT.md) and [project instructions](AGENTS.md) before editing. Preserve the approved prototype, meter-based world coordinates, deterministic geography, generator-1 golden compatibility, and saved-world compatibility. Close hardware verification, standalone distribution checks (v2 builds exist and booted over HTTP with workers; direct `file://` used main-thread fallback), and persistence hardening before extending movement.

The first complete gameplay milestone remains:

> Paint an island and forested ridge, choose it from orbit, fly down, land and walk, change something, save, restart, and revisit the identical place.

## Third-party material

See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and the [Three.js license](vendor/THREE-LICENSE.txt). These notices describe third-party materials; they do not establish a new license for this project's own code.
