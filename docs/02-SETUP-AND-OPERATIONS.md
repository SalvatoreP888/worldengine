# 02 — Setup, launch, QA, and troubleshooting

## What the project requires

The canonical project uses vanilla JavaScript ES modules, one pinned runtime dependency (`three` version `0.160.1`), and a tiny Node HTTP server. There is no compile/transpile stage. `project/package.json` is version `0.5.0` and advertises Node.js 18 or newer; the Node version actually used for the December 2026 checks was Node **24.18.0** (see `verification/VERIFICATION-REPORT.md`). Compatibility with every advertised Node version has not been tested.

A renderer launch needs a desktop browser that supports ES modules, module Web Workers, and the WebGL used by this Three.js release. The browser QA harness also needs a Chrome-family browser and Node 24 built-ins (`WebSocket`, `fetch`, `child_process`) — no npm packages are needed for QA.

On the current Windows development machine, **Node is not on `PATH`**. Use the explicit executable:

```powershell
& 'C:\Users\sal\.unsloth\node\node.exe' --version      # v24.18.0
& 'C:\Users\sal\.unsloth\node\node.exe' --test tests/*.test.mjs   # from project/
```

The examples below show `node`; substitute the full executable path above when needed.

## Recommended start: offline package installation

The complete official Three.js 0.160.1 npm archive is included in `vendor/`. From the repository root:

```sh
cd project
npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
npm start
```

Open `http://localhost:5173` on that computer. Keep the terminal running while using the game. Stop the server with Ctrl+C.

The install command deliberately uses the supplied archive, suppresses lifecycle scripts and network audit/funding calls, and leaves `package.json` unchanged. It creates `node_modules/` on the destination computer (already installed in this workspace). The tarball has been checked against the integrity value reported by npm; metadata and license are in `vendor/`.

The server listens on `127.0.0.1`. This is a local development server, not a published website or an Electron executable. A remote agent must use its own environment's supported preview/tunnel mechanism if one is available; do not claim its localhost is accessible on someone else's PC.

## Normal online installation

From `project/`:

```sh
npm install
npm start
```

This resolves the exact dependency version declared in `package.json`. A normal installation may create a new `package-lock.json`.

## Windows and macOS/Linux commands

For a different port:

**PowerShell:**

```powershell
$env:PORT = '5180'
npm start
```

**macOS/Linux shell:**

```sh
PORT=5180 npm start
```

Changing the browser origin (including the port or using `127.0.0.1` instead of `localhost`) changes which localStorage save is visible. Export a world before changing launch origins and import it afterward.

## Tests and verification commands

From `project/` (all tests are CPU-only and need no GPU; the asset/rig test files import the installed pinned Three.js, so `project/node_modules/` must be installed):

```sh
node --test tests/*.test.mjs
```

This is the same command as `npm test`. At the time of writing there are 8 test files (`world.test.mjs`, `gen2.test.mjs`, `grid.test.mjs`, `terrain.test.mjs`, `tree-assets.test.mjs`, `bird-flight.test.mjs`, `bird-assets.test.mjs`, `v1-golden.test.mjs`) and **73 passing tests** (54 existing + 14 flight-physics + 5 raptor geometry/rig); see [10-TESTING-AND-ACCEPTANCE.md](10-TESTING-AND-ACCEPTANCE.md) for the inventory. The terrain engineer's follow-up may add tests.

From the repository root:

```sh
node tools/check-examples.mjs
node tools/verify-handoff.mjs
node tools/refresh-manifest.mjs       # only when deliberately preparing a new handoff release
```

- `tools/check-examples.mjs` validates the three example worlds through the actual importer, JSON round-trip, and sampled CPU reconstruction. The generated example is checked for a baked grid. It is not a browser or JSON Schema validator.
- `tools/verify-handoff.mjs` compares every file listed in `MANIFEST.json` against its recorded size and SHA-256. `MANIFEST.json` was refreshed for handoff edition 5 (game 0.5.0, 2026-12-15) after the v2 source, docs, examples and standalone builds were finalised. `tools/refresh-manifest.mjs` stamps that edition and should only be re-run when deliberately preparing a new release snapshot.
- Syntax checks for the modules:

```sh
node --check project/src/core.mjs
node --check project/src/v1.mjs
node --check project/src/grid.mjs
node --check project/src/gen2.mjs
node --check project/src/world.mjs
node --check project/src/terrain-core.mjs
node --check project/src/terrain.worker.mjs
node --check project/src/terrain.mjs
node --check project/src/bird-flight.mjs
node --check project/src/bird-assets.mjs
node --check project/src/game.mjs
node --check project/server.mjs
```

## CI and GitHub Pages deployment

- `.github/workflows/ci.yml` runs on pushes to `main`, pull requests and manual dispatch: it syntax-checks every `project/src/*.mjs`, server and tool module, installs the bundled Three.js archive offline, runs `npm --prefix project test` and validates the example worlds.
- `.github/workflows/pages.yml` runs on pushes to `main` / manual dispatch. It installs the pinned Three.js archive, rebuilds the offline single-file HTML and compares it byte-for-byte with the committed `prototype/Living_Planet_Offline.html` (failing if source changed without rebuilding), then publishes it as `index.html` through GitHub Pages Actions at `https://salvatorep888.github.io/worldengine/`. After editing any bundled source, run `node tools/build-standalone.mjs --mode=offline` and commit the regenerated `prototype/Living_Planet_Offline.html` so the deployed site matches the code.

## Browser QA harness

`tools/browser/` contains a zero-dependency Chrome DevTools Protocol harness. See [tools/browser/README.md](../tools/browser/README.md) for the API. Requirements:

- Node 24 (for built-in `WebSocket` / `fetch`).
- Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe` by default (override with `LP_CHROME` or `{ chromePath }`).
- `project/node_modules/` installed (pinned Three.js).

Commands from the repository root (prefix with the explicit Node path on this machine):

```powershell
# Startup smoke test: starts project/server.mjs on a free loopback port, boots headless Chrome,
# checks terrain tiles, WebGL canvas, screenshot brightness, console errors, then cleans up.
& 'C:\Users\sal\.unsloth\node\node.exe' tools/browser/smoke.mjs

# Inspect/report the v2 generator control ids (report-only).
& 'C:\Users\sal\.unsloth\node\node.exe' tools/browser/smoke.mjs --new-ui

# Full playthrough (50 checks): generate, paint, undo/redo, sea level, explore forest, styles, random seed,
# save/reload, legacy v1 boot/import, import/export, corrupt-save backup, bird flight (flap climb, HUD, bank,
# tuck dive, ocean splash + auto relaunch, R relaunch, Escape handback), mobile layout and touch flight pad.
& 'C:\Users\sal\.unsloth\node\node.exe' tools/qa/worldgen-playthrough.mjs

# Art-review screenshots (headless Chrome, seed 17 overview/sun 215/zoom, archipelago, highlands peak zoom,
# forest survey, canopy-level asset close-up, higher forest view, bird glide/flap/bank/close-up, mobile layout)
# written to QA_TMP_DIR\visual-review.
& 'C:\Users\sal\.unsloth\node\node.exe' tools/qa/visual-review.mjs

```

`smoke.mjs` options include `--url http://localhost:5173/` (use a running server instead of spawning one), `--out <dir>`, `--timeout <ms>`, and `--new-ui`. Screenshots and reports default to `C:\Users\sal\AppData\Local\Temp\opencode\lp-qa\` (`QA_TMP_DIR`); the playthrough writes `playthrough\report.json` plus `00-blank.png` … `13-mobile-bird.png` there.

The QA scripts use headless Chrome with **software WebGL** (`--enable-unsafe-swiftshader --use-angle=swiftshader`). They prove real browser module loading, DOM input, WebGL rendering, storage, file download/upload, and absence of blank terrain frames in that configuration. Frame rates and timings from SwiftShader are **not** a hardware GPU benchmark. Each run uses a fresh temporary browser profile, so it never touches the user's real browser storage.

## Combined / standalone HTML options

### Original prototype

`prototype/Living_Planet_v0.1.html` is preserved exactly. It includes the old world/game logic and styles in one file, imports Three.js from jsDelivr and falls back to unpkg, and is not an offline artifact. Treat it as the historical v0.1 baseline.

### Offline and CDN single-file builds

`prototype/Living_Planet_Offline.html` is the regenerated **v2** offline build: it embeds the pinned renderer module and the bundled app/worker code, importing Three.js through a Blob URL. `prototype/Living_Planet_Rebuilt.html` is the v2 CDN mode build (loads Three.js from jsDelivr with unpkg fallback). Both were regenerated from current source on 2026-12-15 and smoke-checked in headless Chrome (see §Rebuild standalone HTML below for the HTTP vs `file://` worker results). Browser security policy and WebGL availability can still affect launch.

### Rebuild standalone HTML from current source

From the repository root:

```sh
node tools/build-standalone.mjs --mode=cdn
node tools/build-standalone.mjs --mode=offline
```

The builder now understands the full v2 multi-module source graph:

- It resolves relative imports between `project/src/*.mjs` modules into a small module registry (starting from `game.mjs`), maps the bare `three` import to a loader-provided namespace, and rewrites `export` declarations/lists.
- It bundles the terrain worker separately from `terrain.worker.mjs` and its imports, embedding it as `globalThis.__LP_WORKER_SOURCE__`; `TerrainManager`'s default worker factory reads that string and starts a Blob URL module worker when the page has no module URLs to resolve. It fails loudly on unknown import/export syntax or bare imports other than `three`.
- It inlines `project/index.html` and `project/src/style.css`, replacing only the stylesheet link and entry script block.

The offline mode expects the pinned module at `project/node_modules/three/build/three.module.js` (or `--three=/absolute/path/to/three.module.js`) and verifies revision 160. Default outputs are `prototype/Living_Planet_Rebuilt.html` (CDN) and `prototype/Living_Planet_Offline.html` (offline); the original `prototype/Living_Planet_v0.1.html` can never be overwritten. Current v0.5.0 builds exist (Rebuilt **382,339 bytes**, Offline **1,799,391 bytes** with embedded Three.js, both dated 2026-12-15; SHA-256 `281e1c5e…` / `41215322…`). The offline build includes the bird modules and the rebuilt inline SVG sprite; a fresh rebuild is byte-identical and matches `prototype/Living_Planet_Offline.html`. Headless-Chrome smoke checks showed both boot the v2 blank world and render terrain: served over HTTP they used 4 healthy workers (`fallback: false`, `resolved: true`) with no console errors; opened directly via `file://` they still rendered with no console errors but the Blob-URL module worker did not become healthy (`workers: 0`, `fallback: true`), so terrain was built by the bounded main-thread fallback. Serve standalone builds over HTTP when worker performance matters; `file://` localStorage behavior is browser-specific. Use `--out=/absolute/path/to/new-file.html` for a separate destination. A generated output is a snapshot: regenerate after source edits and verify it in a browser before calling it a working distribution. Neither HTML file is a native installer; direct `file://` launch may have browser-specific localStorage behavior, so prefer the HTTP-served project for predictable saves.

## First manual session

1. Launch the source project at a consistent local origin.
2. If a valid save exists it is restored: `living-planet-world-v2` first, otherwise a legacy `living-planet-world-v1` save is migrated to canonical v2 with generator 1. A corrupt save is copied to `…-backup` and a toast explains the fallback to a fresh blank world. If nothing exists, the game starts with a generator-2 blank ocean canvas (`version: 2`, `generator: 2`, `generated: false`).
3. Set a **Seed**, **Land %**, and **Style** (Continents / Archipelago / Highlands), then click **Generate**. A loading overlay appears for one painted frame while the grid bakes, then the new world replaces the canvas (undoable). **Random** picks a fresh seed and generates; **Blank ocean** creates a blank canvas using the seed field and current land/style settings.
4. Paint with the eight brushes. Slow and fast drags are interpolated along the sphere so gaps do not appear. Release to commit one undo step. **Undo/Redo** buttons and Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z work within the in-memory history (35 snapshots).
5. Rotate, zoom, change sea level or sun angle. Alt-click or **Explore** enters survey mode. Scroll/Q to descend, WASD/arrows to move, E/Q for altitude, Shift for boost. Inland lakes and rivers are visible as water; trees grow only on forest land above the water.
6. Click **Bird** in the top bar. Hold **Space** to flap and **W/S** to climb or dive; **A/D** bank, **Shift** tucks into a dive, **X** air brake, drag steers, wheel zooms the chase camera, **R** relaunches and **Esc** returns to God view. Fly low over forest to see trees stream around you; stalling shows a banner and diving into the sea splashes then auto-relaunches. Nothing about flight is saved.
7. Return to God view, name the world, click **Save** (writes `living-planet-world-v2`, including the baked grid), and **Export** a portable `.planet.json` copy. Import accepts files up to 2,500,000 bytes and validates them with `validateWorld`.

Observe actual render behavior and console errors. Do not substitute CPU tests or the HUD FPS number for visual and performance evidence.

## Troubleshooting

| Symptom | Check and next action |
|---|---|
| `node` or `npm` not found | On this machine Node is not on PATH; use `C:\Users\sal\.unsloth\node\node.exe`. Otherwise install a supported Node runtime. |
| Missing `three.module.js` | Run the documented offline install from `project/`. Verify `node_modules/three/build/three.module.js` exists. |
| Dependency download error | Use the included tarball command rather than a CDN or registry download. |
| Source HTML opened directly fails imports/workers | Start the local server and use HTTP, or use the standalone builder output. |
| Port already in use | Stop the previous server or choose another port. Export/import saves when changing origins. |
| No apparent saved world | Confirm browser profile, hostname, protocol, and port. localStorage is origin-scoped and only one slot exists (`living-planet-world-v2`). |
| “The saved world could not be read. A backup copy was kept.” | The raw stored text was copied to `living-planet-world-v2-backup` (or `living-planet-world-v1-backup`); the game booted a fresh blank world. Export the new world or inspect the backup in DevTools; a later Save overwrites the main key, not the backup. |
| Import says “World file is too large” | Browser import limit is 2,500,000 bytes (raised from 1.5 MB in v0.1). Default n=128 generated files are roughly 0.4–0.6 MB; gridN up to 192 approaches the limit. |
| Import says “Unsupported or damaged planet file.” or “Invalid terrain stroke.” | Check version/generator/settings/grid/base64 lengths, radius 100000, seed range, dab limits and direction length 0.9–1.1. Use the runtime validator. |
| Legacy v1 world opens with old geography | v1 files are canonicalized to `version: 2, generator: 1` and evaluated by the preserved legacy recipe. Use Generate (generator 2) for lakes/rivers, new biomes, and the new palette. |
| Biome painting does nothing | In generator 2, biome dabs need local strength `a > 0.05` and exposed land above `sea + 28` that is not ocean or lake; the 24–28 m shore band cannot be overridden. Generator 1 keeps its old 0.20/0.22 thresholds. |
| Land briefly disappears during edits | v2 keeps the active revision visible until the pending revision swaps. If you still see a flash, record it with `planetDebug.stats()` (workers/pending/fallback) and browser console output. |
| Terrain never refines / worker errors | Check `planetDebug.stats().workers` and `.fallback`. If module workers are blocked, TerrainManager falls back to bounded main-thread builds (2 tiles / ~6 ms per update). |
| HUD frame rate looks low | Browser QA runs software WebGL (SwiftShader); low FPS there is expected. The HUD now uses the real unclamped frame interval (capped at 2 s per frame) and is still only an indicator. |
| Survey moves through a tree | Obstacle collision is not implemented; the survey camera is a height-following free camera. Bird mode only tests sampled terrain/water clearance, not trees. |
| Bird mode feels slow in dense forest QA | Software SwiftShader rendering slows dense-forest frames; physics dt is capped at 50 ms per frame, so scripted flight advances in slow motion there. Ocean/blank-world flight and unit tests are fast; hardware GPU performance is unmeasured. |
| Bird stalls while holding W | Climbing without flapping bleeds speed until the wing loses lift. Hold **Space** to flap or press **S** to dive and recover, or **R** to relaunch. |
| Bird crashed or splashed | Ocean/terrain contact auto-relaunches after 1.35 s in a safe glide at 170 m AGL. Press **R** to relaunch immediately. |
| Graphics context lost | Save/export if available, refresh, and capture the failure conditions. Automatic full recovery is not implemented. |

## Operational boundaries

There are no accounts, database, API keys, cloud backend, hosted game endpoint, or paid services required by the current project. Its persistent world is local JSON data. Keep local development files and backups separate from public releases; do not add installed `node_modules/`, browser profiles, or QA screenshots to release packages. If desktop packaging is introduced, explicitly define save directories, migration from browser exports, installer/build targets, update behavior, and platform tests.
